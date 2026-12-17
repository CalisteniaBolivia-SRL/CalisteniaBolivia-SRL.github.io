# =====================================================================================================
# Huellero sin molinete · programa de la computadora de atención al cliente (Windows). Lector USB ZKTeco ZK9500.
# El cliente pone el dedo → el programa lo reconoce → avisa al centro de mando → la tele muestra su nombre y los días que le quedan.
# Corre escondido, sin ventanas. Las huellas (plantillas) quedan SOLO en esta computadora (C:\huellero\huellas.dat): no se suben.
# Desde la v1.4 ese archivo está cifrado con DPAPI de Windows (alcance de la máquina): copiado a otra computadora no se puede leer.
# El huellas.json viejo (sin cifrar) se convierte solo la primera vez y se borra.
#
# Modos (PowerShell):
#   (sin nada)    funciona de fondo: reconoce y avisa.           powershell -WindowStyle Hidden -ExecutionPolicy Bypass -File C:\huellero\huellero.ps1
#   -Probar       prueba el lector (lo detecta y lee un dedo).    ...huellero.ps1 -Probar
#   -Registrar    registra la huella de un cliente (CI/teléfono). ...huellero.ps1 -Registrar
#   -Estado       cuántas huellas hay y si responde el servidor.   ...huellero.ps1 -Estado
#   -GuardarLlave guarda (cifrada) la llave de servicio de Servisofts para traer las huellas del sistema. Se escribe una sola vez.
#   -Sincronizar  trae ahora las huellas del sistema (Servisofts) y muestra cuántas llegaron. De fondo se hace solo cada 10 minutos.
# Necesita: el programa del lector (ZKFinger SDK / driver ZK9500: instala libzkfp.dll) y C:\huellero\config.json (ver config.ejemplo.json).
# =====================================================================================================
param([switch]$Probar, [switch]$Registrar, [switch]$Estado, [switch]$GuardarLlave, [switch]$Sincronizar)
$ErrorActionPreference = 'Stop'
$VERSION = '1.5'
$Dir = 'C:\huellero'
$Url = 'https://southamerica-east1-centro-de-comando-a57cf.cloudfunctions.net/huelleroIngesta'
$UrlHuellasErp = 'https://calistenia.servisofts.com/mcp/huellas/sucursal/'
$ArchLlave = Join-Path $Dir 'llave.dat'; $ArchSync = Join-Path $Dir 'sync.json'
$ArchHuellas = Join-Path $Dir 'huellas.dat'; $ArchHuellasViejo = Join-Path $Dir 'huellas.json'; $ArchCola = Join-Path $Dir 'cola.json'; $ArchConfig = Join-Path $Dir 'config.json'; $Pausa = Join-Path $Dir 'pausa.flag'; $Log = Join-Path $Dir 'huellero.log'
if (-not (Test-Path $Dir)) { New-Item -ItemType Directory -Path $Dir | Out-Null }
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
function Registrar-Log($t) { try { Add-Content -Path $Log -Value ((Get-Date -Format 's') + ' ' + $t) -Encoding UTF8; if ((Get-Item $Log).Length -gt 1MB) { Move-Item $Log "$Log.viejo" -Force } } catch { } }

# ---------- librería del lector (libzkfp.dll, del programa oficial de ZKTeco) ----------
if (-not (Get-Command 'ZK' -ErrorAction SilentlyContinue) -and -not ('ZK' -as [type])) {
    $buscar = @("$env:SystemRoot\System32\libzkfp.dll")
    if (-not (Test-Path $buscar[0])) {
        $otro = Get-ChildItem -Path 'C:\Program Files','C:\Program Files (x86)' -Filter 'libzkfp.dll' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($otro) { $env:PATH = $otro.DirectoryName + ';' + $env:PATH } else { Write-Host 'No encuentro libzkfp.dll: instalá el programa del lector ZK9500 (ZKFinger SDK) y probá de nuevo.' -ForegroundColor Red; Registrar-Log 'falta libzkfp.dll'; exit 2 }
    }
    Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class ZK {
    const string D = "libzkfp.dll";
    [DllImport(D)] public static extern int ZKFPM_Init();
    [DllImport(D)] public static extern int ZKFPM_Terminate();
    [DllImport(D)] public static extern int ZKFPM_GetDeviceCount();
    [DllImport(D)] public static extern IntPtr ZKFPM_OpenDevice(int index);
    [DllImport(D)] public static extern int ZKFPM_CloseDevice(IntPtr dev);
    [DllImport(D)] public static extern int ZKFPM_GetParameters(IntPtr dev, int code, byte[] val, ref int size);
    [DllImport(D)] public static extern int ZKFPM_AcquireFingerprint(IntPtr dev, byte[] img, uint cbImg, byte[] tmpl, ref uint cbTmpl);
    [DllImport(D)] public static extern IntPtr ZKFPM_DBInit();
    [DllImport(D)] public static extern int ZKFPM_DBFree(IntPtr db);
    [DllImport(D)] public static extern int ZKFPM_DBMerge(IntPtr db, byte[] t1, byte[] t2, byte[] t3, byte[] reg, ref uint cbReg);
    [DllImport(D)] public static extern int ZKFPM_DBAdd(IntPtr db, uint fid, byte[] tmpl, uint cb);
    [DllImport(D)] public static extern int ZKFPM_DBIdentify(IntPtr db, byte[] tmpl, uint cb, ref uint fid, ref uint score);
}
'@
}

function Abrir-Lector {
    if ([ZK]::ZKFPM_Init() -ne 0) { throw 'No se pudo iniciar el lector (ZKFPM_Init). ¿Está enchufado y con el driver instalado?' }
    if ([ZK]::ZKFPM_GetDeviceCount() -lt 1) { [void][ZK]::ZKFPM_Terminate(); throw 'Windows no ve ningún lector. Enchufalo al USB y revisá el driver.' }
    $dev = [ZK]::ZKFPM_OpenDevice(0)
    if ($dev -eq [IntPtr]::Zero) { [void][ZK]::ZKFPM_Terminate(); throw 'No se pudo abrir el lector (puede estar usándolo otro programa).' }
    $b = New-Object byte[] 4; $n = 4
    [void][ZK]::ZKFPM_GetParameters($dev, 1, $b, [ref]$n); $w = [BitConverter]::ToInt32($b, 0)
    $n = 4; [void][ZK]::ZKFPM_GetParameters($dev, 2, $b, [ref]$n); $h = [BitConverter]::ToInt32($b, 0)
    if ($w -le 0 -or $h -le 0 -or ($w * $h) -gt 4000000) { $w = 300; $h = 400 }
    return @{ Dev = $dev; Img = (New-Object byte[] ($w * $h)); Ancho = $w; Alto = $h; Db = [ZK]::ZKFPM_DBInit() }
}
function Cerrar-Lector($L) { if ($L) { try { [void][ZK]::ZKFPM_DBFree($L.Db); [void][ZK]::ZKFPM_CloseDevice($L.Dev); [void][ZK]::ZKFPM_Terminate() } catch { } } }
# Lee un dedo (espera hasta $seg). Devuelve la plantilla (bytes) o $null.
function Leer-Dedo($L, [int]$seg) {
    $fin = (Get-Date).AddSeconds($seg)
    while ((Get-Date) -lt $fin) {
        $t = New-Object byte[] 2048; [uint32]$cb = 2048
        if ([ZK]::ZKFPM_AcquireFingerprint($L.Dev, $L.Img, [uint32]$L.Img.Length, $t, [ref]$cb) -eq 0 -and $cb -gt 0) { $r = New-Object byte[] $cb; [Array]::Copy($t, $r, $cb); return , $r }
        Start-Sleep -Milliseconds 50
    }
    return $null
}

# ---------- configuración y huellas ----------
function Leer-Config {
    if (-not (Test-Path $ArchConfig)) { throw "Falta $ArchConfig. Generá la clave en el centro de mando (Huellero sin molinete) y pegá el texto en ese archivo." }
    $c = Get-Content $ArchConfig -Raw -Encoding UTF8 | ConvertFrom-Json
    if (-not $c.sucursal -or -not $c.clave) { throw "$ArchConfig no tiene sucursal y clave." }
    if (-not $c.umbral) { $c | Add-Member -NotePropertyName umbral -NotePropertyValue 50 -Force }
    if ($null -eq $c.sonido) { $c | Add-Member -NotePropertyName sonido -NotePropertyValue $true -Force }
    return $c
}
# ---------- huellas cifradas (DPAPI, alcance de la máquina) ----------
# Son datos biométricos: en disco solo van cifrados. DPAPI LocalMachine: solo esta computadora los descifra (no depende de la contraseña
# del usuario de Windows, que puede cambiar). Protege si se copia el archivo o un respaldo a otra máquina; no protege de quien ya
# entró a esta computadora con un usuario.
Add-Type -AssemblyName System.Security
$Entropia = [Text.Encoding]::UTF8.GetBytes('calistenia-huellero-v1')
function Cifrar([string]$texto) { [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($texto), $Entropia, [Security.Cryptography.DataProtectionScope]::LocalMachine)) }
function Descifrar([string]$b64) { [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($b64.Trim()), $Entropia, [Security.Cryptography.DataProtectionScope]::LocalMachine)) }
function Leer-Huellas { if (Test-Path $ArchHuellas) { $j = Descifrar (Get-Content $ArchHuellas -Raw -Encoding ASCII) | ConvertFrom-Json; if ($j) { return @($j) } } return @() }
function Guardar-Huellas($lista) { $tmp = "$ArchHuellas.tmp"; Cifrar (ConvertTo-Json -InputObject @($lista) -Depth 4 -Compress) | Set-Content -Path $tmp -Encoding ASCII; Move-Item $tmp $ArchHuellas -Force }
# Una sola vez: el huellas.json de las versiones anteriores (sin cifrar) pasa a huellas.dat y se borra. Si ya hay .dat, se respeta el .dat.
function Migrar-Huellas {
    if (-not (Test-Path $ArchHuellasViejo)) { return }
    if (-not (Test-Path $ArchHuellas)) {
        $j = Get-Content $ArchHuellasViejo -Raw -Encoding UTF8 | ConvertFrom-Json
        $lista = if ($j) { @($j) } else { @() }
        Guardar-Huellas $lista
        if ((Leer-Huellas).Count -ne $lista.Count) { throw 'No se pudo comprobar el archivo cifrado de huellas: no se borra el viejo.' }
        Registrar-Log ("huellas cifradas: {0} pasadas a huellas.dat" -f $lista.Count)
    }
    Remove-Item $ArchHuellasViejo -Force
}
try { Migrar-Huellas } catch { Registrar-Log ('no se pudieron cifrar las huellas: ' + $_.Exception.Message); Write-Host $_.Exception.Message -ForegroundColor Red; exit 3 }
# Carga las plantillas en el lector. Si el lector rechaza alguna (p. ej. una del sistema en un formato que no entiende), lo anota:
# es la señal de la prueba de compatibilidad con las huellas de los molinetes.
function Cargar-En-Memoria($L, $lista) {
    $mal = @{ local = 0; erp = 0 }
    foreach ($h in $lista) { $b = [Convert]::FromBase64String($h.tpl); if ([ZK]::ZKFPM_DBAdd($L.Db, [uint32]$h.fid, $b, [uint32]$b.Length) -ne 0) { if ($h.origen -eq 'erp') { $mal.erp++ } else { $mal.local++ } } }
    if ($mal.local -or $mal.erp) { Registrar-Log ("el lector rechazó plantillas: propias={0} del sistema={1}" -f $mal.local, $mal.erp) }
}

# ---------- llave de servicio de Servisofts (cifrada, nunca en texto) ----------
# La llave la entrega Servisofts en persona o por llamada; se escribe con -GuardarLlave y queda en llave.dat con DPAPI de la máquina.
# Nunca se escribe en el registro, en pantalla ni en config.json.
$EntropiaLlave = [Text.Encoding]::UTF8.GetBytes('calistenia-huellero-llave-v1')
function Guardar-Llave([string]$llave) { [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($llave), $EntropiaLlave, [Security.Cryptography.DataProtectionScope]::LocalMachine)) | Set-Content -Path $ArchLlave -Encoding ASCII }
function Leer-Llave { if (-not (Test-Path $ArchLlave)) { return $null }; [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String((Get-Content $ArchLlave -Raw -Encoding ASCII).Trim()), $EntropiaLlave, [Security.Cryptography.DataProtectionScope]::LocalMachine)) }

# ---------- huellas del sistema (Servisofts) ----------
# GET <UrlHuellasErp><sucursal> con la llave. Respuesta: formato, generado (se usa como «desde» la próxima vez), habilitados,
# huellas_vigentes y personas (cada una con sus huellas: key_huella, dedo, plantilla base64, tamano, formato_v10, actualizada).
# Las del sistema se guardan con origen 'erp' junto a las registradas acá (origen local), en el mismo archivo cifrado.
# Regla de Servisofts: se borra toda persona que no venga en «habilitados» y toda plantilla que no venga en «huellas_vigentes».
# Solo se aplica a las del sistema: las registradas en esta computadora no las toca (con la llave de prueba, «habilitados» trae una sola persona).
function Lista-De($x) { if ($null -eq $x) { return @() }; if ($x -is [array]) { return @($x) }; if ($x -is [string]) { return @($x) }; if ($x.PSObject.Properties.Name -contains 'key_usuario' -or $x.PSObject.Properties.Name -contains 'key_huella') { return @($x) }; return @($x.PSObject.Properties | ForEach-Object { $_.Value }) }
function Clave-De($x, $campo) { if ($x -is [string]) { return $x }; return [string]$x.$campo }
function Tiene($o, $campo) { return ($null -ne $o) -and ($o.PSObject.Properties.Name -contains $campo) }
function Reconciliar($lista, $resp) {
    $r = @{ agregadas = 0; actualizadas = 0; borradas = 0; descartadas = 0; cambio = $false }
    $locales = @($lista | Where-Object { $_.origen -ne 'erp' })
    $erp = [ordered]@{}; foreach ($h in @($lista | Where-Object { $_.origen -eq 'erp' -and $_.key_huella })) { $erp[[string]$h.key_huella] = $h }
    $max = 0; foreach ($h in $lista) { if ([int]$h.fid -gt $max) { $max = [int]$h.fid } }
    foreach ($p in (Lista-De $resp.personas)) {
        $ku = [string]$p.key_usuario; if (-not $ku) { continue }
        $nom = [string]$p.nombre; if (-not $nom) { $nom = ([string]$p.Nombres + ' ' + [string]$p.Apellidos).Trim() }
        foreach ($hu in (Lista-De $p.huellas)) {
            $kh = [string]$hu.key_huella; $tpl = [string]$hu.plantilla
            if (-not $kh -or -not $tpl -or $hu.formato_v10 -eq $false) { $r.descartadas++; continue }
            try { $n = [Convert]::FromBase64String($tpl).Length } catch { $n = 0 }
            if ($n -lt 200 -or $n -gt 4096) { $r.descartadas++; continue }
            if ($erp.Contains($kh)) {
                $v = $erp[$kh]
                if ($v.tpl -ne $tpl -or $v.key_usuario -ne $ku) { $erp[$kh] = [pscustomobject]@{ fid = [int]$v.fid; key_usuario = $ku; nombre = $nom; tpl = $tpl; fecha = [string]$hu.actualizada; origen = 'erp'; key_huella = $kh }; $r.actualizadas++ }
            } else { $max++; $erp[$kh] = [pscustomobject]@{ fid = $max; key_usuario = $ku; nombre = $nom; tpl = $tpl; fecha = [string]$hu.actualizada; origen = 'erp'; key_huella = $kh }; $r.agregadas++ }
        }
    }
    $fuera = @{}
    foreach ($b in (Lista-De $resp.huellas_borradas)) { $k = Clave-De $b 'key_huella'; if ($k) { $fuera[$k] = 1 } }
    $hab = $null; if (Tiene $resp 'habilitados') { $hab = @{}; foreach ($x in (Lista-De $resp.habilitados)) { $hab[(Clave-De $x 'key_usuario')] = 1 } }
    $vig = $null; if (Tiene $resp 'huellas_vigentes') { $vig = @{}; foreach ($x in (Lista-De $resp.huellas_vigentes)) { $vig[(Clave-De $x 'key_huella')] = 1 } }
    foreach ($kh in @($erp.Keys)) {
        $v = $erp[$kh]
        if ($fuera.ContainsKey($kh) -or ($hab -and -not $hab.ContainsKey([string]$v.key_usuario)) -or ($vig -and -not $vig.ContainsKey($kh))) { $erp.Remove($kh); $r.borradas++ }
    }
    $r.cambio = ($r.agregadas + $r.actualizadas + $r.borradas) -gt 0
    $r.lista = @($locales) + @($erp.Values)
    return $r
}
# Una consulta a Servisofts. completa = sin «desde» (se hace al arrancar y cada 6 horas). Devuelve @{ ok; codigo; texto }.
function Sincronizar-Erp($c, [bool]$completa) {
    $llave = Leer-Llave
    if (-not $llave) { return @{ ok = $false; codigo = 0; texto = 'no hay llave guardada (usar -GuardarLlave)' } }
    $estado = $null; if (Test-Path $ArchSync) { try { $estado = Get-Content $ArchSync -Raw -Encoding UTF8 | ConvertFrom-Json } catch { } }
    if (-not $estado -or -not $estado.generado) { $completa = $true }
    $u = $UrlHuellasErp + [uri]::EscapeDataString([string]$c.sucursal)
    if (-not $completa) { $u += '?desde=' + [uri]::EscapeDataString([string]$estado.generado) }
    try { $resp = Invoke-RestMethod -Uri $u -Method Get -Headers @{ Authorization = 'Bearer ' + $llave } -TimeoutSec 30 }
    catch {
        $cod = 0; try { $cod = [int]$_.Exception.Response.StatusCode } catch { }
        $txt = switch ($cod) { 401 { 'llave inválida o anulada' } 403 { 'sucursal no permitida para esta llave' } 429 { 'límite de consultas por hora (o IP bloqueada 15 min)' } default { 'sin respuesta: ' + $_.Exception.Message } }
        Registrar-Log "huellas del sistema: error $cod ($txt)"; return @{ ok = $false; codigo = $cod; texto = $txt }
    }
    if ($resp.formato -and [string]$resp.formato -ne 'ZKFinger 10.0') { Registrar-Log ('huellas del sistema: formato desconocido ' + [string]$resp.formato); return @{ ok = $false; codigo = 0; texto = 'formato desconocido' } }
    $r = Reconciliar (Leer-Huellas) $resp
    if ($r.cambio) { Guardar-Huellas $r.lista }
    $ahora = (Get-Date).ToString('s'); $ultCompleta = if ($completa) { $ahora } elseif ($estado) { [string]$estado.completa } else { '' }
    (ConvertTo-Json -InputObject ([pscustomobject]@{ generado = [string]$resp.generado; completa = $ultCompleta; ultima = $ahora }) -Compress) | Set-Content $ArchSync -Encoding UTF8
    $txt = "{0}: +{1} nuevas, {2} actualizadas, {3} borradas, {4} descartadas, {5} del sistema en total" -f ($(if ($completa) { 'completa' } else { 'cambios' })), $r.agregadas, $r.actualizadas, $r.borradas, $r.descartadas, @($r.lista | Where-Object { $_.origen -eq 'erp' }).Count
    Registrar-Log ('huellas del sistema ' + $txt)
    return @{ ok = $true; codigo = 200; texto = $txt }
}

function Llamar($c, $cuerpo) {
    $h = @{ 'x-huellero-sucursal' = [string]$c.sucursal; 'x-huellero-clave' = [string]$c.clave }
    $bytes = [Text.Encoding]::UTF8.GetBytes(($cuerpo | ConvertTo-Json -Compress))
    return Invoke-RestMethod -Uri $Url -Method Post -Headers $h -ContentType 'application/json; charset=utf-8' -Body $bytes -TimeoutSec 25
}
# Envío SIN ESPERAR (modo de fondo): la conexión queda abierta y se reusa, y el lector sigue leyendo mientras el servidor responde.
Add-Type -AssemblyName System.Net.Http
$script:Http = $null
function Enviar-Sin-Esperar($c, $cuerpo) {
    if (-not $script:Http) { $script:Http = New-Object System.Net.Http.HttpClient; $script:Http.Timeout = [TimeSpan]::FromSeconds(25) }
    $m = New-Object System.Net.Http.HttpRequestMessage([System.Net.Http.HttpMethod]::Post, $Url)
    [void]$m.Headers.TryAddWithoutValidation('x-huellero-sucursal', [string]$c.sucursal); [void]$m.Headers.TryAddWithoutValidation('x-huellero-clave', [string]$c.clave)
    $m.Content = New-Object System.Net.Http.StringContent(($cuerpo | ConvertTo-Json -Compress), [Text.Encoding]::UTF8, 'application/json')
    return $script:Http.SendAsync($m)
}
function Sonar($c, $tipo) { if (-not $c.sonido) { return }; try { if ($tipo -eq 'ok') { [Console]::Beep(1200, 120) } else { [Console]::Beep(400, 250); [Console]::Beep(400, 250) } } catch { } }

# ---------- modo -Probar ----------
if ($Probar) {
    try { $L = Abrir-Lector } catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }
    Write-Host "1) Lector detectado. Imagen $($L.Ancho)x$($L.Alto)." -ForegroundColor Green
    Write-Host '2) Poné un dedo en el lector (tenés 20 segundos)...'
    $t = Leer-Dedo $L 20
    if ($t) { Write-Host "3) LISTO: el lector lee huellas (plantilla de $($t.Length) bytes). Ya se puede registrar y usar." -ForegroundColor Green } else { Write-Host '3) No se leyó ningún dedo. Revisá que el vidrio esté limpio y probá de nuevo.' -ForegroundColor Yellow }
    Cerrar-Lector $L; exit 0
}

# ---------- modo -Estado ----------
if ($Estado) {
    $c = Leer-Config; $todas = @(Leer-Huellas); $n = $todas.Count; $nErp = @($todas | Where-Object { $_.origen -eq 'erp' }).Count
    Write-Host "Sucursal: $($c.sucursal)"; Write-Host "Huellas en esta computadora: $n (registradas acá: $($n - $nErp), traídas del sistema: $nErp)"
    Write-Host ('Llave de Servisofts: ' + $(if (Test-Path $ArchLlave) { 'guardada (cifrada)' } else { 'no guardada' }))
    if (Test-Path $ArchSync) { $s = Get-Content $ArchSync -Raw -Encoding UTF8 | ConvertFrom-Json; Write-Host "Última consulta de huellas del sistema: $($s.ultima)" }
    try { $r = Llamar $c @{ accion = 'latido'; version = $VERSION; registradas = $n; lector = $false }; Write-Host 'Servidor: responde y la clave es válida.' -ForegroundColor Green } catch { Write-Host ('Servidor: ' + $_.Exception.Message) -ForegroundColor Red }
    exit 0
}

# ---------- modo -GuardarLlave ----------
# La llave se escribe oculta (no se ve en pantalla) y se guarda cifrada. No se prueba acá: cada consulta cuenta para el límite por hora.
if ($GuardarLlave) {
    $s = Read-Host 'Escribí la llave de servicio que te dictó Servisofts (no se ve mientras escribís)' -AsSecureString
    $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
    try { $llave = ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)) -replace '\s', '' } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
    if ($llave.Length -lt 20) { Write-Host 'La llave es demasiado corta: no se guardó. Revisala con Servisofts.' -ForegroundColor Red; exit 1 }
    Guardar-Llave $llave; $llave = $null
    Registrar-Log 'llave de servicio guardada'
    Write-Host 'LISTO: llave guardada cifrada en C:\huellero\llave.dat. Ahora probá con sincronizar-huellas.bat.' -ForegroundColor Green
    exit 0
}

# ---------- modo -Sincronizar ----------
if ($Sincronizar) {
    $c = Leer-Config
    Set-Content -Path $Pausa -Value (Get-Date -Format 's')   # el programa de fondo espera mientras se escribe el archivo de huellas
    try { $r = Sincronizar-Erp $c $true } finally { Remove-Item $Pausa -ErrorAction SilentlyContinue }
    if ($r.ok) { Write-Host ('LISTO: ' + $r.texto) -ForegroundColor Green } else { Write-Host ('No se pudo: ' + $r.texto) -ForegroundColor Red }
    exit 0
}

# ---------- modo -Registrar ----------
if ($Registrar) {
    $c = Leer-Config
    Set-Content -Path $Pausa -Value (Get-Date -Format 's'); Start-Sleep -Seconds 3   # el programa de fondo suelta el lector
    $L = $null
    try {
        $L = Abrir-Lector
        while ($true) {
            Write-Host ''
            $q = Read-Host 'CI del cliente (o  t:TELÉFONO  /  c:CORREO). Enter vacío para terminar'
            if (-not $q.Trim()) { break }
            $cuerpo = @{ accion = 'buscar' }
            if ($q -like 't:*') { $cuerpo.telefono = $q.Substring(2).Trim() } elseif ($q -like 'c:*') { $cuerpo.correo = $q.Substring(2).Trim() } else { $cuerpo.ci = $q.Trim() }
            try { $r = Llamar $c $cuerpo } catch { Write-Host ('No se pudo buscar: ' + $_.Exception.Message) -ForegroundColor Red; continue }
            $lista = @($r.clientes | Where-Object { $_ }); if (-not $lista.Count -and $r.cliente) { $lista = @($r.cliente) }
            if (-not $lista.Count) { Write-Host 'No encontré a nadie con ese dato en el sistema (tiene que ser exacto).' -ForegroundColor Yellow; continue }
            if ($lista.Count -eq 1) {
                Write-Host ('Cliente: ' + $lista[0].nombre + '  (CI ' + $lista[0].ci + ')') -ForegroundColor Cyan
                if ((Read-Host '¿Es la persona? (s/n)') -notmatch '^[sSyY]') { continue }
                $elegido = $lista[0]
            } else {
                # El sistema tiene varias fichas con ese dato: se elige la que usa la persona (la del paquete vigente).
                Write-Host "El sistema tiene $($lista.Count) fichas con ese dato:" -ForegroundColor Cyan
                for ($i = 0; $i -lt $lista.Count; $i++) { $v = if ($null -eq $lista[$i].vigentes) { '' } elseif ($lista[$i].vigentes -gt 0) { '  · con paquete vigente' } else { '  · sin paquete vigente' }; Write-Host ("  {0}) {1}  (CI {2}){3}" -f ($i + 1), $lista[$i].nombre, $lista[$i].ci, $v) }
                $n = Read-Host 'Número de la ficha correcta (Enter vacío para cancelar)'
                if (-not ($n -match '^\d+$') -or [int]$n -lt 1 -or [int]$n -gt $lista.Count) { continue }
                $elegido = $lista[[int]$n - 1]
            }
            $r = @{ cliente = $elegido }
            $m = @()
            for ($i = 1; $i -le 3; $i++) {
                Write-Host "Toma $i de 3: poné el MISMO dedo en el lector..."
                $t = Leer-Dedo $L 20
                if (-not $t) { Write-Host 'No se leyó el dedo. Empezamos de nuevo.' -ForegroundColor Yellow; $m = $null; break }
                $m += , $t; Write-Host 'Bien. Retirá el dedo.'; Start-Sleep -Milliseconds 1500
            }
            if (-not $m) { continue }
            $reg = New-Object byte[] 2048; [uint32]$cbReg = 2048
            if ([ZK]::ZKFPM_DBMerge($L.Db, $m[0], $m[1], $m[2], $reg, [ref]$cbReg) -ne 0) { Write-Host 'Las 3 tomas no coinciden bien (¿cambió el dedo o la posición?). Repetí.' -ForegroundColor Yellow; continue }
            $reg = $reg[0..($cbReg - 1)]
            $lista = @(Leer-Huellas | Where-Object { $_.key_usuario -ne $r.cliente.key_usuario })
            $fid = 1; if ($lista.Count) { $fid = (($lista | ForEach-Object { [int]$_.fid } | Measure-Object -Maximum).Maximum) + 1 }
            $lista += [pscustomobject]@{ fid = $fid; key_usuario = $r.cliente.key_usuario; nombre = $r.cliente.nombre; tpl = [Convert]::ToBase64String([byte[]]$reg); fecha = (Get-Date -Format 's') }
            Guardar-Huellas $lista; Registrar-Log "registrada huella fid=$fid"
            Write-Host ('LISTO: huella de ' + $r.cliente.nombre + ' guardada. Ya puede entrar con el dedo.') -ForegroundColor Green
        }
    } catch { Write-Host $_.Exception.Message -ForegroundColor Red } finally { Cerrar-Lector $L; Remove-Item $Pausa -ErrorAction SilentlyContinue }
    exit 0
}

# ---------- modo normal: funciona de fondo ----------
$c = Leer-Config
Registrar-Log "inicio v$VERSION sucursal=$($c.sucursal)"
$L = $null; $ultimoCambio = [datetime]::MinValue; $ultimoLatido = [datetime]::MinValue; $ultFid = -1; $ultHora = [datetime]::MinValue; $mapa = @{}; $nombres = @{}; $nHuellas = 0
$enCamino = New-Object System.Collections.ArrayList   # entradas enviadas sin esperar: se revisan en cada vuelta
# Huellas del sistema: al arrancar (completa) y cada 10 min (solo cambios); completa cada 6 h. Son 6-7 consultas por hora (límite: 12).
# Llave anulada o sucursal no permitida: se espera 1 h. Límite superado: 20 min.
$proximaSync = Get-Date; $ultimaCompleta = [datetime]::MinValue
function A-La-Cola($key, $fecha) {
    $cola = @(); if (Test-Path $ArchCola) { $cola = @(Get-Content $ArchCola -Raw -Encoding UTF8 | ConvertFrom-Json) }
    $cola += [pscustomobject]@{ key_usuario = $key; fecha = $fecha }; (ConvertTo-Json -InputObject @($cola) -Compress) | Set-Content $ArchCola -Encoding UTF8
}
# Orden del centro de mando (llega en la respuesta del latido). Hoy: «borrar» = quitar la huella de una persona de este archivo.
# Después avisa el resultado al servidor (comando_hecho); si no llega, la orden queda pendiente y se reintenta en el próximo latido.
function Ejecutar-Comando($cmd) {
    $ok = $false; $txt = ''
    try {
        if ($cmd.accion -eq 'borrar') {
            $lista = Leer-Huellas; $nueva = @($lista | Where-Object { $_.key_usuario -ne $cmd.key_usuario })
            if ($nueva.Count -eq $lista.Count) { $txt = 'esa persona no tenía huella en esta computadora' } else { Guardar-Huellas $nueva; $txt = 'huella quitada' }
            $ok = $true
        } else { $txt = 'acción desconocida: ' + [string]$cmd.accion }
    } catch { $txt = 'error: ' + $_.Exception.Message }
    Registrar-Log ("orden " + [string]$cmd.accion + ": " + $txt)
    if ($ok) { try { $tarea = Enviar-Sin-Esperar $c @{ accion = 'comando_hecho'; id = [string]$cmd.id; ok = $true; resultado = $txt }; [void]$enCamino.Add(@{ T = $tarea; Tipo = 'otro' }) } catch { Registrar-Log ('comando_hecho: ' + $_.Exception.Message) } }
}
function Revisar-Envios {
    foreach ($e in @($enCamino)) {
        if (-not $e.T.IsCompleted) { continue }
        [void]$enCamino.Remove($e)
        if ($e.Tipo -eq 'latido') {
            if ($e.T.IsFaulted -or $e.T.IsCanceled) { continue }
            try {
                $resp = $e.T.Result.Content.ReadAsStringAsync().Result | ConvertFrom-Json
                if ($e.T.Result.IsSuccessStatusCode) { foreach ($cmd in @($resp.comandos)) { if ($cmd -and $cmd.id) { Ejecutar-Comando $cmd } } }
            } catch { Registrar-Log ('latido: respuesta no leída: ' + $_.Exception.Message) } finally { $e.T.Result.Dispose() }
            continue
        }
        if ($e.Tipo -eq 'otro') { if (-not $e.T.IsFaulted -and -not $e.T.IsCanceled) { $e.T.Result.Dispose() }; continue }
        if ($e.T.IsFaulted -or $e.T.IsCanceled) { Registrar-Log 'entrada sin enviar (sin conexión): queda en la cola'; A-La-Cola $e.Key $e.Fecha; continue }
        $cod = [int]$e.T.Result.StatusCode
        if ($cod -ge 200 -and $cod -lt 300) { Registrar-Log ("entrada ok en {0} ms" -f [int]((Get-Date) - $e.Desde).TotalMilliseconds) }
        elseif ($cod -ge 500) { Registrar-Log "entrada sin enviar (servidor $cod): queda en la cola"; A-La-Cola $e.Key $e.Fecha }
        else { Registrar-Log "entrada rechazada (servidor $cod)" }
        $e.T.Result.Dispose()
    }
}
while ($true) {
    try {
        if (Test-Path $Pausa) { if ($L) { Cerrar-Lector $L; $L = $null }; Start-Sleep -Seconds 2; continue }   # se está registrando una huella
        if (-not $L) { $L = Abrir-Lector; $ultimoCambio = [datetime]::MinValue; Registrar-Log 'lector abierto' }
        $mod = if (Test-Path $ArchHuellas) { (Get-Item $ArchHuellas).LastWriteTime } else { [datetime]::MinValue }
        if ($mod -ne $ultimoCambio) {   # huellas nuevas: se vuelven a cargar
            [void][ZK]::ZKFPM_DBFree($L.Db); $L.Db = [ZK]::ZKFPM_DBInit(); $lista = Leer-Huellas; Cargar-En-Memoria $L $lista
            $mapa = @{}; $nombres = @{}; foreach ($h in $lista) { $mapa[[int]$h.fid] = $h.key_usuario; $nombres[[int]$h.fid] = [string]$h.nombre }; $nHuellas = $lista.Count; $ultimoCambio = $mod
            $personas = @($lista | ForEach-Object { [pscustomobject]@{ key_usuario = [string]$_.key_usuario; nombre = [string]$_.nombre } })
            $ultimoLatido = [datetime]::MinValue   # huellas nuevas: latido ya, para que el servidor traiga sus datos del ERP antes de que entren
        }
        Revisar-Envios
        if ((Get-Date) -ge $proximaSync) {
            $completa = ((Get-Date) - $ultimaCompleta).TotalHours -ge 6
            $rs = Sincronizar-Erp $c $completa
            if ($rs.ok -and $completa) { $ultimaCompleta = Get-Date }
            $proximaSync = if ($rs.ok -or $rs.codigo -eq 0) { (Get-Date).AddMinutes(10) } elseif ($rs.codigo -eq 429) { (Get-Date).AddMinutes(20) } elseif ($rs.codigo -in 401, 403) { (Get-Date).AddHours(1) } else { (Get-Date).AddMinutes(10) }
            if (-not $rs.ok -and $rs.codigo -eq 0 -and -not (Test-Path $ArchLlave)) { $proximaSync = (Get-Date).AddMinutes(5) }   # todavía no hay llave: se revisa cada 5 min, sin consultar
        }
        # latido sin esperar (cada minuto): manda quiénes tienen huella acá (solo sus keys, nunca la huella) para que el servidor tenga listos
        # sus datos del ERP; además mantiene despierto el servidor y abierta la conexión, para que la entrada llegue al toque
        if (((Get-Date) - $ultimoLatido).TotalSeconds -gt 60) { $ultimoLatido = Get-Date; try { $tarea = Enviar-Sin-Esperar $c @{ accion = 'latido'; version = $VERSION; registradas = $nHuellas; lector = $true; keys = @($mapa.Values); personas = $personas }; [void]$enCamino.Add(@{ T = $tarea; Tipo = 'latido' }) } catch { Registrar-Log ('latido: ' + $_.Exception.Message) } }
        # entradas que quedaron sin enviar (sin internet)
        if ((Test-Path $ArchCola) -and ((Get-Date).Second % 15 -eq 0)) {
            $cola = @(Get-Content $ArchCola -Raw -Encoding UTF8 | ConvertFrom-Json); $quedan = @()
            foreach ($e in $cola) { try { [void](Llamar $c @{ accion = 'entrada'; key_usuario = $e.key_usuario; fecha = $e.fecha }) } catch { $quedan += $e } }
            if ($quedan.Count) { (ConvertTo-Json -InputObject @($quedan) -Compress) | Set-Content $ArchCola -Encoding UTF8 } else { Remove-Item $ArchCola -ErrorAction SilentlyContinue }
        }
        $t = Leer-Dedo $L 2
        if (-not $t) { continue }
        [uint32]$fid = 0; [uint32]$score = 0
        $rc = [ZK]::ZKFPM_DBIdentify($L.Db, $t, [uint32]$t.Length, [ref]$fid, [ref]$score)
        if ($rc -ne 0 -or $score -lt [int]$c.umbral -or -not $mapa.ContainsKey([int]$fid)) { Sonar $c 'no'; Registrar-Log "no reconocida (rc=$rc score=$score)"; Start-Sleep -Milliseconds 800; continue }
        if ([int]$fid -eq $ultFid -and ((Get-Date) - $ultHora).TotalSeconds -lt 20) { continue }   # el mismo dedo apoyado de más
        $ultFid = [int]$fid; $ultHora = Get-Date
        $key = $mapa[[int]$fid]; $fecha = (Get-Date).ToUniversalTime().ToString('o')
        # EN VIVO: avisa al servidor sin esperar la respuesta (con el nombre guardado, para que la tele lo muestre al instante) y suena enseguida.
        try { $tarea = Enviar-Sin-Esperar $c @{ accion = 'entrada'; key_usuario = $key; fecha = $fecha; nombre = $nombres[[int]$fid] }; [void]$enCamino.Add(@{ T = $tarea; Tipo = 'entrada'; Key = $key; Fecha = $fecha; Desde = Get-Date }) }
        catch { Registrar-Log ('entrada sin enviar: ' + $_.Exception.Message); A-La-Cola $key $fecha }
        Sonar $c 'ok'
        Start-Sleep -Milliseconds 400
    } catch {
        Registrar-Log ('error: ' + $_.Exception.Message); if ($L) { Cerrar-Lector $L; $L = $null }; Start-Sleep -Seconds 10
    }
}
