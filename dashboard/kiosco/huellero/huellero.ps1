# =====================================================================================================
# Huellero sin molinete · programa de la computadora de atención al cliente (Windows). Lector USB ZKTeco ZK9500.
# El cliente pone el dedo → el programa lo reconoce → avisa al centro de mando → la tele muestra su nombre y los días que le quedan.
# Las huellas (plantillas) quedan SOLO en esta computadora (C:\huellero\datos\huellas.dat, cifrado con DPAPI de la máquina): no se suben.
#
# Desde la v1.6 corre como SERVICIO DEL SISTEMA (tarea programada con la cuenta SYSTEM, se instala con instalar-servicio.bat):
#   - El servicio es el único que abre el lector y la carpeta C:\huellero\datos (cerrada para los usuarios de Windows).
#   - El «ayudante de caja» (-Caja) corre en la sesión de la cajera: solo hace el pitido. No ve ningún archivo.
#   - registrar-huella.bat, sincronizar-huellas.bat, guardar-llave.bat y -Estado le piden las cosas al servicio por un canal
#     interno de la computadora (no se puede usar desde la red). No hace falta la clave de administrador.
#   - El canal nunca entrega plantillas: solo nombres, cantidades y resultados.
# Sin el servicio instalado funciona como antes (todo en un solo programa, con el usuario de Windows).
#
# Modos (PowerShell):
#   (sin nada)    funciona de fondo: reconoce y avisa.           powershell -WindowStyle Hidden -ExecutionPolicy Bypass -File C:\huellero\huellero.ps1
#   -Probar       prueba el lector (lo detecta y lee un dedo).    ...huellero.ps1 -Probar
#   -Registrar    registra la huella de un cliente (CI/teléfono). ...huellero.ps1 -Registrar
#   -Estado       cuántas huellas hay y si responde el servidor.   ...huellero.ps1 -Estado
#   -GuardarLlave guarda (cifrada) la llave de servicio de Servisofts para traer las huellas del sistema. Se escribe una sola vez.
#   -Sincronizar  trae ahora las huellas del sistema (Servisofts) y muestra cuántas llegaron. De fondo se hace solo cada 10 minutos.
#   -Caja         ayudante de caja: hace el pitido cuando el servicio reconoce (o no) un dedo. Lo arranca Windows al entrar.
#   -Instalar     (como administrador) instala el servicio, el ayudante y cierra la carpeta de datos.
#   -Desinstalar  (como administrador) vuelve atrás: quita las tareas y abre la carpeta.
# Registro desde la web (v1.7): si config.json trae "punto_venta" (el punto de venta de la sucursal en el servidor ZKTeco de Servisofts),
#   el mismo lector sirve para «Registrar huella» en calisteniabolivia.com: la cajera abre el registro en la web y el cliente apoya
#   el MISMO dedo 3 veces seguidas. El programa une las 3 tomas y se las manda a Servisofts (igual que el programa de las cajas con
#   molinete). Si la web estaba esperando, la huella queda en la ficha del cliente y suenan dos pitidos; si no, Servisofts la descarta.
#   Las entradas se siguen marcando igual.
# Necesita: el programa del lector (ZKFinger SDK / driver ZK9500: instala libzkfp.dll) y config.json (ver config.ejemplo.json).
# =====================================================================================================
param([switch]$Probar, [switch]$Registrar, [switch]$Estado, [switch]$GuardarLlave, [switch]$Sincronizar, [switch]$Caja, [switch]$Instalar, [switch]$Desinstalar)
$ErrorActionPreference = 'Stop'
$VERSION = '1.7'
$Dir = 'C:\huellero'; $Datos = Join-Path $Dir 'datos'
$Url = 'https://southamerica-east1-centro-de-comando-a57cf.cloudfunctions.net/huelleroIngesta'
$UrlHuellasErp = 'https://calistenia.servisofts.com/mcp/huellas/sucursal/'
# Servidor ZKTeco de Servisofts (el mismo que usan las cajas con molinete) y tipo de dispositivo «lector de huella USB».
$ServidorZk = 'servisofts.com'; $PuertoZk = 40032; $TipoLectorZk = '096acabc-3aca-41f3-86e3-d47b0e1add17'
$ArchLlave = Join-Path $Datos 'llave.dat'; $ArchSync = Join-Path $Datos 'sync.json'
$ArchHuellas = Join-Path $Datos 'huellas.dat'; $ArchHuellasViejo = Join-Path $Datos 'huellas.json'; $ArchCola = Join-Path $Datos 'cola.json'; $ArchConfig = Join-Path $Datos 'config.json'; $Pausa = Join-Path $Datos 'pausa.flag'; $Log = Join-Path $Datos 'huellero.log'
# Canal interno con la caja y avisos de sonido. Global\ = visibles desde la sesión de la cajera (el servicio corre en otra sesión).
$NombreCanal = 'calistenia-huellero'; $PrefijoEvento = 'Global\'
$TareaServicio = 'Huellero Calistenia'; $TareaCaja = 'Huellero Calistenia - caja'
$EsSistema = [Security.Principal.WindowsIdentity]::GetCurrent().IsSystem
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
function Registrar-Log($t) { try { Add-Content -Path $Log -Value ((Get-Date -Format 's') + ' ' + $t) -Encoding UTF8; if ((Get-Item $Log).Length -gt 1MB) { Move-Item $Log "$Log.viejo" -Force } } catch { } }
function Sid($s) { New-Object System.Security.Principal.SecurityIdentifier($s) }
$SidSistema = 'S-1-5-18'; $SidAdmins = 'S-1-5-32-544'; $SidUsuarios = 'S-1-5-32-545'; $SidAutenticados = 'S-1-5-11'; $SidRed = 'S-1-5-2'

# ---------- librería del lector (libzkfp.dll, del programa oficial de ZKTeco) ----------
function Cargar-ZK {
    if ('ZK' -as [type]) { return }
    if (-not (Test-Path "$env:SystemRoot\System32\libzkfp.dll")) {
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
    [DllImport(D)] public static extern int ZKFPM_DBMatch(IntPtr db, byte[] t1, uint cb1, byte[] t2, uint cb2);
}
'@
}

function Abrir-Lector {
    Cargar-ZK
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
    if (-not (Test-Path $ArchConfig)) { throw "Falta $ArchConfig. Generá la clave en el centro de mando (Huellero sin molinete) y pegá el texto en C:\huellero\config.json." }
    $c = Get-Content $ArchConfig -Raw -Encoding UTF8 | ConvertFrom-Json
    if (-not $c.sucursal -or -not $c.clave) { throw "$ArchConfig no tiene sucursal y clave." }
    if (-not $c.umbral) { $c | Add-Member -NotePropertyName umbral -NotePropertyValue 50 -Force }
    if ($null -eq $c.sonido) { $c | Add-Member -NotePropertyName sonido -NotePropertyValue $true -Force }
    return $c
}
# ---------- huellas cifradas (DPAPI, alcance de la máquina) ----------
# Son datos biométricos: en disco solo van cifrados. DPAPI LocalMachine: solo esta computadora los descifra (no depende de la contraseña
# del usuario de Windows, que puede cambiar). Protege si se copia el archivo o un respaldo a otra máquina. Con el servicio instalado,
# además, la carpeta datos queda cerrada: un usuario de Windows común no puede abrir ni copiar el archivo.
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
# Desde la v1.6 los datos viven en C:\huellero\datos (la carpeta que se cierra). Los archivos de versiones anteriores se mudan solos.
$ArchivosDeDatos = @('config.json', 'huellas.dat', 'huellas.json', 'llave.dat', 'sync.json', 'cola.json', 'huellero.log', 'huellero.log.viejo')
function Preparar-Datos {
    if (-not (Test-Path $Datos)) { New-Item -ItemType Directory -Path $Datos | Out-Null }
    foreach ($n in $ArchivosDeDatos) { $v = Join-Path $Dir $n; $nv = Join-Path $Datos $n; if ((Test-Path $v) -and -not (Test-Path $nv)) { Move-Item $v $nv } }
    Migrar-Huellas
}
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
function Limpiar-Llave([string]$llave) { return ($llave -replace '\s', '') }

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
    if (-not $llave) { return @{ ok = $false; codigo = 0; texto = 'no hay llave guardada (usar guardar-llave.bat)' } }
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

# ---------- sonido ----------
# El servicio corre en otra sesión de Windows y no tiene parlante: avisa con dos eventos (ok / no) y el ayudante de caja hace el pitido.
function Pitar($tipo) { try { if ($tipo -eq 'ok') { [Console]::Beep(1200, 120) } else { [Console]::Beep(400, 250); [Console]::Beep(400, 250) } } catch { } }
function Crear-Evento($nombre) {
    try {
        $sec = New-Object System.Security.AccessControl.EventWaitHandleSecurity
        $sec.AddAccessRule((New-Object System.Security.AccessControl.EventWaitHandleAccessRule((Sid $SidSistema), [System.Security.AccessControl.EventWaitHandleRights]::FullControl, 'Allow')))
        $sec.AddAccessRule((New-Object System.Security.AccessControl.EventWaitHandleAccessRule((Sid $SidAutenticados), [System.Security.AccessControl.EventWaitHandleRights]::Synchronize, 'Allow')))
        $creado = $false
        return [System.Threading.EventWaitHandle]::new($false, [System.Threading.EventResetMode]::AutoReset, $nombre, [ref]$creado, $sec)
    } catch { Registrar-Log ('aviso de sonido no disponible: ' + $_.Exception.Message); return $null }
}
$script:EvOk = $null; $script:EvNo = $null
function Sonar($c, $tipo) {
    if (-not $c.sonido) { return }
    $ev = if ($tipo -eq 'ok') { $script:EvOk } else { $script:EvNo }
    if ($ev) { try { [void]$ev.Set() } catch { } }
    if (-not $EsSistema) { Pitar $tipo }   # sin servicio (programa con el usuario de Windows): suena directo, como antes
}

# ---------- registrar una huella (lo usa el servicio por el canal y el modo directo) ----------
# Busca en el sistema por CI, teléfono o correo exacto. Devuelve @{ ok; texto; clientes = [key_usuario, nombre, ci, vigentes] }.
function Buscar-Cliente($c, $q) {
    $cuerpo = @{ accion = 'buscar' }
    if ($q -like 't:*') { $cuerpo.telefono = $q.Substring(2).Trim() } elseif ($q -like 'c:*') { $cuerpo.correo = $q.Substring(2).Trim() } else { $cuerpo.ci = $q.Trim() }
    try { $r = Llamar $c $cuerpo } catch { return @{ ok = $false; texto = 'No se pudo buscar: ' + $_.Exception.Message } }
    $lista = @($r.clientes | Where-Object { $_ }); if (-not $lista.Count -and $r.cliente) { $lista = @($r.cliente) }
    if (-not $lista.Count) { return @{ ok = $false; texto = 'No encontré a nadie con ese dato en el sistema (tiene que ser exacto).' } }
    return @{ ok = $true; clientes = @($lista | ForEach-Object { [pscustomobject]@{ key_usuario = [string]$_.key_usuario; nombre = [string]$_.nombre; ci = [string]$_.ci; vigentes = $_.vigentes } }) }
}
# Tres tomas del mismo dedo, una plantilla, se guarda (cifrada). $avisar recibe los mensajes para la cajera.
function Capturar-Huella($L, $cliente, [scriptblock]$avisar) {
    $m = @()
    for ($i = 1; $i -le 3; $i++) {
        & $avisar "Toma $i de 3: poné el MISMO dedo en el lector..."
        $t = Leer-Dedo $L 20
        if (-not $t) { return @{ ok = $false; texto = 'No se leyó el dedo. Empezamos de nuevo.' } }
        $m += , $t; & $avisar 'Bien. Retirá el dedo.'; Start-Sleep -Milliseconds 1500
    }
    $reg = New-Object byte[] 2048; [uint32]$cbReg = 2048
    if ([ZK]::ZKFPM_DBMerge($L.Db, $m[0], $m[1], $m[2], $reg, [ref]$cbReg) -ne 0) { return @{ ok = $false; texto = 'Las 3 tomas no coinciden bien (¿cambió el dedo o la posición?). Repetí.' } }
    $reg = $reg[0..($cbReg - 1)]
    $lista = @(Leer-Huellas | Where-Object { $_.key_usuario -ne $cliente.key_usuario })
    $fid = 1; if ($lista.Count) { $fid = (($lista | ForEach-Object { [int]$_.fid } | Measure-Object -Maximum).Maximum) + 1 }
    $lista += [pscustomobject]@{ fid = $fid; key_usuario = [string]$cliente.key_usuario; nombre = [string]$cliente.nombre; tpl = [Convert]::ToBase64String([byte[]]$reg); fecha = (Get-Date -Format 's'); origen = 'local' }
    Guardar-Huellas $lista; Registrar-Log "registrada huella fid=$fid"
    return @{ ok = $true; texto = 'LISTO: huella de ' + $cliente.nombre + ' guardada. Ya puede entrar con el dedo.' }
}
# ---------- registro desde la web (calisteniabolivia.com) ----------
# Manda la plantilla a Servisofts como el punto de venta de la sucursal. Devuelve $true si la web estaba esperando y la guardó.
function Enviar-Huella-Web($c, [byte[]]$plantilla) {
    $msg = ConvertTo-Json -Compress -InputObject @{ component = 'dispositivo'; type = 'registro_huella'; key_punto_venta = [string]$c.punto_venta; key_tipo_dispositivo = $TipoLectorZk; data = [Convert]::ToBase64String($plantilla) }
    $cli = New-Object Net.Sockets.TcpClient
    try {
        $ar = $cli.BeginConnect($ServidorZk, $PuertoZk, $null, $null)
        if (-not $ar.AsyncWaitHandle.WaitOne(5000)) { throw 'sin conexión con el servidor ZKTeco de Servisofts' }
        $cli.EndConnect($ar); $cli.ReceiveTimeout = 6000
        $st = $cli.GetStream()
        $w = New-Object IO.StreamWriter($st, (New-Object Text.UTF8Encoding($false))); $w.NewLine = "`n"; $w.AutoFlush = $true
        $rd = New-Object IO.StreamReader($st, [Text.Encoding]::UTF8)
        $w.WriteLine($msg)
        $fin = (Get-Date).AddSeconds(6)
        while ((Get-Date) -lt $fin) {
            $l = $rd.ReadLine(); if ($null -eq $l) { break }
            try { $o = $l | ConvertFrom-Json } catch { continue }
            if ($o.type -eq 'registro_huella') { return ($o.estado -eq 'exito') }
        }
        return $false
    } finally { $cli.Close() }
}
# Junta tomas seguidas del mismo dedo (hasta 15 s entre una y otra). A la tercera las une y las manda. $true = quedó registrada en la web.
$TomasWeb = New-Object System.Collections.ArrayList
function Revisar-Registro-Web($c, $L, [byte[]]$t) {
    $ahora = Get-Date
    if ($TomasWeb.Count) {
        $ult = $TomasWeb[$TomasWeb.Count - 1]
        $sc = [ZK]::ZKFPM_DBMatch($L.Db, $ult.T, [uint32]$ult.T.Length, $t, [uint32]$t.Length)
        if (($ahora - $ult.H).TotalSeconds -gt 15 -or $sc -lt [int]$c.umbral) { $TomasWeb.Clear() }
    }
    [void]$TomasWeb.Add(@{ T = $t; H = $ahora })
    if ($TomasWeb.Count -lt 3) { return $false }
    $m = @($TomasWeb | ForEach-Object { , $_.T }); $TomasWeb.Clear()
    $reg = New-Object byte[] 2048; [uint32]$cbReg = 2048
    if ([ZK]::ZKFPM_DBMerge($L.Db, [byte[]]$m[0], [byte[]]$m[1], [byte[]]$m[2], $reg, [ref]$cbReg) -ne 0) { return $false }
    $plantilla = New-Object byte[] $cbReg; [Array]::Copy($reg, $plantilla, $cbReg)
    try {
        if (Enviar-Huella-Web $c $plantilla) {
            Registrar-Log 'registro desde la web: huella guardada en la ficha del cliente'
            if ($script:proximaSync -gt (Get-Date).AddMinutes(1)) { $script:proximaSync = (Get-Date).AddMinutes(1) }   # trae la huella nueva enseguida
            return $true
        }
        Registrar-Log 'registro desde la web: 3 tomas iguales sin confirmación de Servisofts (la web no estaba esperando una huella, o no respondió)'
    } catch { Registrar-Log ('registro desde la web: ' + $_.Exception.Message) }
    return $false
}
# Lo que ve la cajera al registrar (igual con o sin servicio). $buscar: { param($q) } da el resultado de Buscar-Cliente; $capturar: { param($cliente) } da @{ ok; texto }.
function Flujo-Registrar([scriptblock]$buscar, [scriptblock]$capturar) {
    while ($true) {
        Write-Host ''
        $q = Read-Host 'CI del cliente (o  t:TELÉFONO  /  c:CORREO). Enter vacío para terminar'
        if (-not $q.Trim()) { break }
        $r = & $buscar $q
        if (-not $r) { Write-Host 'El huellero no responde. Reiniciá la computadora y probá de nuevo.' -ForegroundColor Red; break }
        if (-not $r.ok) { Write-Host $r.texto -ForegroundColor Yellow; continue }
        $lista = @($r.clientes | Where-Object { $_ })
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
        $res = & $capturar $elegido
        if (-not $res) { Write-Host 'El huellero no responde. Reiniciá la computadora y probá de nuevo.' -ForegroundColor Red; break }
        Write-Host $res.texto -ForegroundColor $(if ($res.ok) { 'Green' } else { 'Yellow' })
    }
}

# ---------- canal interno con la caja (servicio y registrar/estado/sincronizar/llave) ----------
# Pipe con nombre, solo local: se niega a la red; los usuarios de Windows de esta computadora solo pueden leer y escribir mensajes
# (no crear otra instancia del canal). Un pedido por conexión: el cliente manda una línea JSON y el servicio responde con líneas
# {tipo:'msg'} (avisos para la cajera) y una final {tipo:'fin', ok, ...}. Nunca se mandan plantillas por acá.
$DerechosCliente = [System.IO.Pipes.PipeAccessRights]::ReadData -bor [System.IO.Pipes.PipeAccessRights]::WriteData -bor [System.IO.Pipes.PipeAccessRights]::ReadAttributes -bor [System.IO.Pipes.PipeAccessRights]::Synchronize
$Utf8 = New-Object System.Text.UTF8Encoding($false)
$script:Canal = $null; $script:Espera = $null; $script:AvisoCanal = $false
$script:Buscados = @{}; $script:UltSyncPedida = [datetime]::MinValue
function Abrir-Canal {
    try {
        $ps = New-Object System.IO.Pipes.PipeSecurity
        $ps.AddAccessRule((New-Object System.IO.Pipes.PipeAccessRule((Sid $SidRed), [System.IO.Pipes.PipeAccessRights]::FullControl, 'Deny')))
        $ps.AddAccessRule((New-Object System.IO.Pipes.PipeAccessRule((Sid $SidSistema), [System.IO.Pipes.PipeAccessRights]::FullControl, 'Allow')))
        $ps.AddAccessRule((New-Object System.IO.Pipes.PipeAccessRule((Sid $SidAutenticados), $DerechosCliente, 'Allow')))
        $op = [System.IO.Pipes.PipeOptions]::Asynchronous   # una sola instancia (máximo 1) y nunca se suelta entre pedidos: otro programa no puede tomar el nombre mientras el servicio corre
        $script:Canal = [System.IO.Pipes.NamedPipeServerStream]::new($NombreCanal, [System.IO.Pipes.PipeDirection]::InOut, 1, [System.IO.Pipes.PipeTransmissionMode]::Byte, $op, 4096, 4096, $ps)
        $script:Espera = $script:Canal.WaitForConnectionAsync()
        if ($script:AvisoCanal) { Registrar-Log 'canal de la caja abierto' }; $script:AvisoCanal = $false
    } catch {
        if (-not $script:AvisoCanal) { Registrar-Log ('no se pudo abrir el canal de la caja: ' + $_.Exception.Message); $script:AvisoCanal = $true }
        $script:Canal = $null
    }
}
function Responder($w, $o) { $w.WriteLine((ConvertTo-Json -InputObject $o -Compress -Depth 5)) }
# Atiende un pedido. Lo llama el bucle de fondo entre lectura y lectura del lector (el lector espera mientras tanto).
function Atender-Pedido($c, $L, $p, $w) {
    switch ([string]$p.op) {
        'estado' {
            $todas = @(Leer-Huellas); $nErp = @($todas | Where-Object { $_.origen -eq 'erp' }).Count
            $ult = ''; if (Test-Path $ArchSync) { try { $ult = [string](Get-Content $ArchSync -Raw -Encoding UTF8 | ConvertFrom-Json).ultima } catch { } }
            $srv = try { [void](Llamar $c @{ accion = 'latido'; version = $VERSION; registradas = $todas.Count; lector = [bool]$L }); 'responde y la clave es válida' } catch { 'no responde: ' + $_.Exception.Message }
            return @{ ok = $true; version = $VERSION; sucursal = [string]$c.sucursal; total = $todas.Count; sistema = $nErp; locales = $todas.Count - $nErp; lector = [bool]$L; llave = (Test-Path $ArchLlave); ultima = $ult; servidor = $srv; web = [bool]$c.punto_venta }
        }
        'buscar' {
            $r = Buscar-Cliente $c ([string]$p.q)
            if ($r.ok) { foreach ($x in $r.clientes) { $script:Buscados[$x.key_usuario] = @{ cliente = $x; hora = Get-Date } } }
            return $r
        }
        'capturar' {
            # Solo se registra a alguien que se buscó recién en el sistema desde la caja (no a cualquier key que llegue por el canal).
            $b = $script:Buscados[[string]$p.key_usuario]
            if (-not $b -or ((Get-Date) - $b.hora).TotalMinutes -gt 10) { return @{ ok = $false; texto = 'Buscá al cliente de nuevo y repetí.' } }
            if (-not $L) { return @{ ok = $false; texto = 'El lector no está disponible en este momento (¿desenchufado?). Probá en un minuto.' } }
            $avisar = { param($x) Responder $w @{ tipo = 'msg'; texto = $x } }   # $w se ve desde Capturar-Huella (la llama esta función)
            $r = Capturar-Huella $L $b.cliente $avisar
            if ($r.ok) { $script:Buscados.Remove([string]$p.key_usuario) }
            return $r
        }
        'probar' {
            if (-not $L) { return @{ ok = $false; texto = 'El servicio no pudo abrir el lector: revisá que esté enchufado y mirá huellero.log.' } }
            Responder $w @{ tipo = 'msg'; texto = 'Lector abierto por el servicio. Poné un dedo (tenés 20 segundos)...' }
            $t = Leer-Dedo $L 20
            if ($t) { return @{ ok = $true; texto = "LISTO: el lector lee huellas (plantilla de $($t.Length) bytes)." } } else { return @{ ok = $false; texto = 'No se leyó ningún dedo. Revisá que el vidrio esté limpio y probá de nuevo.' } }
        }
        'sincronizar' {
            $falta = 120 - ((Get-Date) - $script:UltSyncPedida).TotalSeconds
            if ($falta -gt 0) { return @{ ok = $false; texto = ('Recién se consultó. Esperá {0} segundos (Servisofts permite 12 consultas por hora).' -f [int]$falta) } }
            $script:UltSyncPedida = Get-Date
            $r = Sincronizar-Erp $c $true
            if ($r.ok) { $script:ultimaCompleta = Get-Date; $script:proximaSync = (Get-Date).AddMinutes(10) }
            return @{ ok = $r.ok; texto = $(if ($r.ok) { 'LISTO: ' + $r.texto } else { 'No se pudo: ' + $r.texto }) }
        }
        'guardar_llave' {
            $llave = Limpiar-Llave ([string]$p.llave)
            if ($llave.Length -lt 20) { return @{ ok = $false; texto = 'La llave es demasiado corta: no se guardó. Revisala con Servisofts.' } }
            Guardar-Llave $llave; $llave = $null; Registrar-Log 'llave de servicio guardada'
            $script:proximaSync = Get-Date
            return @{ ok = $true; texto = 'LISTO: llave guardada cifrada. Ahora probá con sincronizar-huellas.bat.' }
        }
        default { return @{ ok = $false; texto = 'pedido desconocido' } }
    }
}
function Atender-Canal($c, $L) {
    $sr = New-Object System.IO.StreamReader($script:Canal, $Utf8, $false, 4096, $true)
    $w = New-Object System.IO.StreamWriter($script:Canal, $Utf8, 4096, $true); $w.AutoFlush = $true
    try {
        $tr = $sr.ReadLineAsync()
        if (-not $tr.Wait(10000) -or -not $tr.Result) { return }
        $p = $tr.Result | ConvertFrom-Json
        try { $r = Atender-Pedido $c $L $p $w } catch { $r = @{ ok = $false; texto = 'error: ' + $_.Exception.Message }; Registrar-Log ('canal: ' + $_.Exception.Message) }
        $r.tipo = 'fin'; Responder $w $r
        if ($p.op -ne 'estado') { Registrar-Log ('caja pidió ' + [string]$p.op + ': ' + $(if ($r.ok) { 'ok' } else { [string]$r.texto })) }
    } finally { try { $w.Dispose() } catch { }; try { $sr.Dispose() } catch { } }
}
function Revisar-Canal($c, $L) {
    if (-not $script:Canal) { Abrir-Canal; if (-not $script:Canal) { return } }
    if (-not $script:Espera.IsCompleted) { return }
    try { if (-not $script:Espera.IsFaulted) { Atender-Canal $c $L } } catch { Registrar-Log ('canal: ' + $_.Exception.Message) }
    # Misma instancia del canal para el próximo pedido: no queda ningún momento sin canal en que otro programa pueda tomar el nombre.
    try { try { $script:Canal.Disconnect() } catch { }; $script:Espera = $script:Canal.WaitForConnectionAsync() }
    catch { try { $script:Canal.Dispose() } catch { }; $script:Canal = $null }
}
# Lado de la caja: ¿está el servicio? (existe el canal). Pedir: manda un pedido y muestra los avisos; devuelve la respuesta final o $null.
function Hay-Servicio { try { return @([IO.Directory]::GetFiles('\\.\pipe\') | Where-Object { $_ -ieq "\\.\pipe\$NombreCanal" }).Count -gt 0 } catch { return $false } }
function Pedir($pedido) {
    $p = $null
    try {
        $p = New-Object System.IO.Pipes.NamedPipeClientStream('.', $NombreCanal, $DerechosCliente, [System.IO.Pipes.PipeOptions]::None, [System.Security.Principal.TokenImpersonationLevel]::Identification, [System.IO.HandleInheritability]::None)
        $p.Connect(30000)
    } catch { if ($p) { $p.Dispose() }; return $null }
    try {
        $w = New-Object System.IO.StreamWriter($p, $Utf8, 4096, $true); $w.AutoFlush = $true
        $sr = New-Object System.IO.StreamReader($p, $Utf8, $false, 4096, $true)
        $w.WriteLine((ConvertTo-Json -InputObject $pedido -Compress))
        while ($true) {
            $l = $sr.ReadLine()
            if ($null -eq $l) { return [pscustomobject]@{ ok = $false; texto = 'El huellero cortó la comunicación. Probá de nuevo.' } }
            $o = $l | ConvertFrom-Json
            if ($o.tipo -eq 'msg') { Write-Host $o.texto } else { return $o }
        }
    } catch { return $null } finally { $p.Dispose() }
}
function Leer-Llave-Oculta {
    $s = Read-Host 'Escribí la llave de servicio que te dictó Servisofts (no se ve mientras escribís)' -AsSecureString
    $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
    try { return Limpiar-Llave ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
}

# ---------- modo -Caja (ayudante en la sesión de la cajera: solo pitidos) ----------
if ($Caja) {
    $unico = New-Object System.Threading.Mutex($false, 'Local\CalisteniaHuelleroCaja')
    if (-not $unico.WaitOne(0)) { exit 0 }   # ya hay uno en esta sesión
    while ($true) {
        $ok = $null; $no = $null
        try {
            $ok = [System.Threading.EventWaitHandle]::OpenExisting($PrefijoEvento + 'CalisteniaHuelleroOk', [System.Security.AccessControl.EventWaitHandleRights]::Synchronize)
            $no = [System.Threading.EventWaitHandle]::OpenExisting($PrefijoEvento + 'CalisteniaHuelleroNo', [System.Security.AccessControl.EventWaitHandleRights]::Synchronize)
            while ($true) { $i = [System.Threading.WaitHandle]::WaitAny([System.Threading.WaitHandle[]]@($ok, $no)); if ($i -eq 0) { Pitar 'ok' } elseif ($i -eq 1) { Pitar 'no' } }
        } catch { Start-Sleep -Seconds 15 }   # el servicio todavía no arrancó: se reintenta
        finally { if ($ok) { $ok.Dispose() }; if ($no) { $no.Dispose() } }
    }
}

# ---------- modos -Instalar / -Desinstalar (como administrador) ----------
function Es-Admin { return (New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) }
function Parar-Programas { Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*huellero.ps1*' } | ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force } catch { } } }
if ($Instalar) {
    if (-not (Es-Admin)) { Write-Host 'Hace falta abrir instalar-servicio.bat con clic derecho y «Ejecutar como administrador».' -ForegroundColor Red; exit 1 }
    Write-Host '1) Parando el programa de fondo anterior...'; Unregister-ScheduledTask -TaskName $TareaServicio -Confirm:$false -ErrorAction SilentlyContinue; Parar-Programas; Start-Sleep -Seconds 2
    # el acceso directo de shell:startup (versiones anteriores) ya no hace falta: lo arranca Windows como servicio
    $sh = New-Object -ComObject WScript.Shell
    $lnk = @(Get-ChildItem -Path 'C:\Users\*\AppData\Roaming\Microsoft\Windows\Start Menu\Programs\Startup\*.lnk', "$env:ProgramData\Microsoft\Windows\Start Menu\Programs\StartUp\*.lnk" -ErrorAction SilentlyContinue)
    foreach ($f in $lnk) { try { if ($sh.CreateShortcut($f.FullName).TargetPath -like '*huellero*') { Remove-Item $f.FullName -Force; Write-Host "   quitado el acceso directo viejo: $($f.Name)" } } catch { } }
    Write-Host '2) Pasando los datos a C:\huellero\datos...'; Preparar-Datos
    if (-not (Test-Path $ArchConfig)) { Write-Host "   OJO: falta config.json. Pegalo en C:\huellero\config.json y volvé a instalar." -ForegroundColor Yellow }
    Write-Host '3) Cerrando la carpeta de datos (solo el servicio y los administradores)...'
    # Programa: los usuarios solo lo pueden leer y ejecutar (así nadie cambia lo que corre como SYSTEM). Datos: solo SYSTEM y administradores.
    & icacls $Dir /reset /T /C /Q | Out-Null
    & icacls $Dir /inheritance:r /grant:r "*${SidSistema}:(OI)(CI)F" "*${SidAdmins}:(OI)(CI)F" "*${SidUsuarios}:(OI)(CI)RX" /C /Q | Out-Null
    & icacls $Datos /inheritance:r /grant:r "*${SidSistema}:(OI)(CI)F" "*${SidAdmins}:(OI)(CI)F" /remove:g "*$SidUsuarios" "*$SidAutenticados" /C /Q | Out-Null
    & icacls "$Datos\*" /reset /C /Q | Out-Null
    Write-Host '4) Creando el servicio y el ayudante de caja...'
    $ps = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
    $set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -StartWhenAvailable -MultipleInstances IgnoreNew
    $a1 = New-ScheduledTaskAction -Execute $ps -Argument ('-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + (Join-Path $Dir 'huellero.ps1') + '"')
    Register-ScheduledTask -TaskName $TareaServicio -Action $a1 -Trigger (New-ScheduledTaskTrigger -AtStartup) -Settings $set -Principal (New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest) -Force | Out-Null
    $grupo = (Sid $SidUsuarios).Translate([Security.Principal.NTAccount]).Value
    $a2 = New-ScheduledTaskAction -Execute $ps -Argument ('-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + (Join-Path $Dir 'huellero.ps1') + '" -Caja')
    Register-ScheduledTask -TaskName $TareaCaja -Action $a2 -Trigger (New-ScheduledTaskTrigger -AtLogOn) -Settings $set -Principal (New-ScheduledTaskPrincipal -GroupId $grupo -RunLevel Limited) -Force | Out-Null
    Start-ScheduledTask -TaskName $TareaServicio
    Start-Sleep -Seconds 8
    if (Hay-Servicio) { Write-Host 'LISTO: el servicio del huellero está funcionando.' -ForegroundColor Green } else { Write-Host 'El servicio no respondió todavía: mirá C:\huellero\datos\huellero.log (como administrador).' -ForegroundColor Yellow }
    Write-Host 'Reiniciá la computadora para que arranque también el pitido en la sesión de la cajera.'
    Write-Host 'Importante: el usuario de Windows de la cajera NO tiene que ser administrador (los administradores sí pueden abrir la carpeta de datos).' -ForegroundColor Yellow
    exit 0
}
if ($Desinstalar) {
    if (-not (Es-Admin)) { Write-Host 'Hace falta abrir desinstalar-servicio.bat con clic derecho y «Ejecutar como administrador».' -ForegroundColor Red; exit 1 }
    Unregister-ScheduledTask -TaskName $TareaServicio -Confirm:$false -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $TareaCaja -Confirm:$false -ErrorAction SilentlyContinue
    Parar-Programas
    & icacls $Dir /reset /T /C /Q | Out-Null
    Write-Host 'LISTO: servicio quitado y carpeta abierta de nuevo. Para que arranque como antes, pegá un acceso directo de iniciar-huellero.bat en shell:startup.' -ForegroundColor Green
    exit 0
}

# ---------- con el servicio instalado: la caja le pide las cosas al servicio ----------
if (($Registrar -or $Estado -or $Sincronizar -or $GuardarLlave -or $Probar) -and -not $EsSistema -and (Hay-Servicio)) {
    $noResponde = 'El huellero no responde (puede estar ocupado registrando otra huella). Esperá un minuto y probá de nuevo.'
    if ($Estado) {
        $r = Pedir @{ op = 'estado' }
        if (-not $r) { Write-Host $noResponde -ForegroundColor Red; exit 1 }
        Write-Host "Huellero v$($r.version) (servicio del sistema) · sucursal: $($r.sucursal)"
        Write-Host "Huellas en esta computadora: $($r.total) (registradas acá: $($r.locales), traídas del sistema: $($r.sistema))"
        Write-Host ('Lector: ' + $(if ($r.lector) { 'abierto' } else { 'NO disponible' }))
        Write-Host ('Llave de Servisofts: ' + $(if ($r.llave) { 'guardada (cifrada)' } else { 'no guardada' }))
        if ($r.ultima) { Write-Host "Última consulta de huellas del sistema: $($r.ultima)" }
        Write-Host ('Servidor: ' + $r.servidor)
        Write-Host ('Registro desde la web (calisteniabolivia.com): ' + $(if ($r.web) { 'activo' } else { 'apagado (falta "punto_venta" en config.json)' }))
        exit 0
    }
    if ($Registrar) {
        Flujo-Registrar { param($q) Pedir @{ op = 'buscar'; q = [string]$q } } { param($cli) Pedir @{ op = 'capturar'; key_usuario = [string]$cli.key_usuario } }
        exit 0
    }
    if ($GuardarLlave) { $llave = Leer-Llave-Oculta; $r = Pedir @{ op = 'guardar_llave'; llave = $llave }; $llave = $null }
    elseif ($Sincronizar) { $r = Pedir @{ op = 'sincronizar' } }
    else { $r = Pedir @{ op = 'probar' } }
    if (-not $r) { Write-Host $noResponde -ForegroundColor Red; exit 1 }
    Write-Host $r.texto -ForegroundColor $(if ($r.ok) { 'Green' } else { 'Red' })
    exit 0
}

# ---------- sin servicio (o el propio servicio): se trabaja directo con los archivos ----------
if (-not $EsSistema -and (Hay-Servicio)) { exit 0 }   # iniciar-huellero.bat con el servicio ya instalado: no hace falta un segundo programa
try { Preparar-Datos } catch {
    $m = if ($_.Exception -is [UnauthorizedAccessException]) { 'Esta cuenta de Windows no puede abrir C:\huellero\datos y el servicio del huellero no está funcionando. Reiniciá la computadora; si sigue igual, avisá al encargado.' } else { 'no se pudieron preparar los datos: ' + $_.Exception.Message }
    Registrar-Log $m; Write-Host $m -ForegroundColor Red; exit 3
}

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
    Write-Host ('Registro desde la web (calisteniabolivia.com): ' + $(if ($c.punto_venta) { 'activo' } else { 'apagado (falta "punto_venta" en config.json)' }))
    if (Test-Path $ArchSync) { $s = Get-Content $ArchSync -Raw -Encoding UTF8 | ConvertFrom-Json; Write-Host "Última consulta de huellas del sistema: $($s.ultima)" }
    try { $r = Llamar $c @{ accion = 'latido'; version = $VERSION; registradas = $n; lector = $false }; Write-Host 'Servidor: responde y la clave es válida.' -ForegroundColor Green } catch { Write-Host ('Servidor: ' + $_.Exception.Message) -ForegroundColor Red }
    exit 0
}

# ---------- modo -GuardarLlave ----------
# La llave se escribe oculta (no se ve en pantalla) y se guarda cifrada. No se prueba acá: cada consulta cuenta para el límite por hora.
if ($GuardarLlave) {
    $llave = Leer-Llave-Oculta
    if ($llave.Length -lt 20) { Write-Host 'La llave es demasiado corta: no se guardó. Revisala con Servisofts.' -ForegroundColor Red; exit 1 }
    Guardar-Llave $llave; $llave = $null
    Registrar-Log 'llave de servicio guardada'
    Write-Host 'LISTO: llave guardada cifrada en C:\huellero\datos\llave.dat. Ahora probá con sincronizar-huellas.bat.' -ForegroundColor Green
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
        Flujo-Registrar { param($q) Buscar-Cliente $c $q } { param($cli) Capturar-Huella $L $cli { param($x) Write-Host $x } }
    } catch { Write-Host $_.Exception.Message -ForegroundColor Red } finally { Cerrar-Lector $L; Remove-Item $Pausa -ErrorAction SilentlyContinue }
    exit 0
}

# ---------- modo normal: funciona de fondo (como servicio del sistema o con el usuario de Windows) ----------
$c = Leer-Config
Registrar-Log ("inicio v$VERSION sucursal=$($c.sucursal) " + $(if ($EsSistema) { '(servicio del sistema)' } else { '(usuario de Windows)' }))
if ($EsSistema) { $script:EvOk = Crear-Evento ($PrefijoEvento + 'CalisteniaHuelleroOk'); $script:EvNo = Crear-Evento ($PrefijoEvento + 'CalisteniaHuelleroNo') }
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
        Revisar-Canal $c $L   # pedidos de la caja (registrar, estado, sincronizar, llave); el lector espera mientras tanto
        if (Test-Path $Pausa) { if ($L) { Cerrar-Lector $L; $L = $null }; Start-Sleep -Seconds 2; continue }   # un administrador está registrando directo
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
        $t = Leer-Dedo $L 1   # 1 segundo: así un pedido de la caja espera como mucho eso
        if (-not $t) { continue }
        if ($c.punto_venta -and (Revisar-Registro-Web $c $L $t)) { Sonar $c 'ok'; Start-Sleep -Milliseconds 300; Sonar $c 'ok'; Start-Sleep -Milliseconds 800; continue }   # registro desde la web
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
