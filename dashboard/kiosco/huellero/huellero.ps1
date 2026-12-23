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
# Desde la v1.8, si config.json trae "punto_venta" (el punto de venta de la sucursal en el servidor ZKTeco, creado desde
#   calisteniabolivia.com con un dispositivo «Lector de huellas» de tipo Molinete), el servicio queda conectado a Servisofts como ese
#   punto de venta y recibe las huellas cuando se aprieta Sincronizar, igual que un molinete. No hace falta la llave de Servisofts.
#   v1.8.1: guarda los códigos de todos los usuarios cargados (con o sin huella) para que la sincronización mande solo la
#   diferencia, y no da el reporte por key (el lector no lo tiene), así la web no marca «faltan N» cuando la PC sincronizó bien.
#   v1.8.2: se actualiza solo. El servicio revisa la página oficial cada 6 h; si hay una versión mayor y sin errores, guarda la
#   actual como huellero.anterior.ps1, se reemplaza y se reinicia. Para apagarlo: "actualizar": false en config.json.
#   v1.11.1: la actualización automática queda APAGADA por defecto. Solo se actualiza sola la PC cuyo config.json
#   diga "actualizar": true. Un cambio en la página ya no se ejecuta solo en las computadoras de las sucursales.
#   v1.9: «Registrar huella» de calisteniabolivia.com usa este lector. Tres tomas seguidas de un dedo que el lector NO conoce se
#   unen en una plantilla y salen por la misma conexión del punto de venta (dispositivo/registro_huella, igual que JavaFP).
#   Si la web estaba esperando, Servisofts la guarda en la ficha del cliente: suenan dos pitidos y la huella queda en el lector.
#   v1.10: marca como un molinete. Las huellas que manda el servidor ZKTeco traen el código (Pin), no el cliente: se cargan igual
#   y, cuando el lector reconoce una, el enlace avisa al servidor (dispositivo/onEvent con el Pin), le entrega la marca cuando la
#   pide (sincronizarLog) y la borra cuando lo dice (limpiarLog). El servidor busca el cliente por el Pin y la pasa a asistencia,
#   igual que con los molinetes. Las marcas no entregadas quedan en datos\zk-marcas.json (no se pierden sin internet).
#   v1.10.1: faltaba declarar ZKFPM_DBMatch (lo usa el registro desde la web, desde la v1.9): un dedo desconocido apoyado dos
#   veces seguidas daba error y el lector se reiniciaba. Si la comparación falla, ahora solo se empieza de nuevo la cuenta de tomas.
#   v1.10.2: las huellas del servidor ZKTeco van en una memoria aparte del lector. El dedo se busca PRIMERO en las del sistema y
#   las registradas acá (entrada al centro de mando: sale en la tele, como antes de la 1.10) y solo si no está ahí, en las del
#   servidor ZKTeco (marca como molinete). En la 1.10 el lector elegía la copia del servidor ZKTeco y la tele no mostraba a nadie.
#   v1.11: una huella del servidor ZKTeco también sale en la tele: se le manda al centro de mando el código (Pin) y él busca en el ERP
#   de quién es (usuarios_en_molinete). La asistencia la sigue contando el servidor ZKTeco: el centro de mando no la manda al ERP.
#   Además: la huella registrada desde la web no se podía guardar en el lector («referencia circular al serializar»).
#   v1.10.3: en Equipetrol 105 de las 111 huellas del servidor ZKTeco son idénticas (byte a byte) a las del sistema y el lector
#   seguía eligiendo la copia ZKTeco (la tele no mostraba a nadie). Al cargar el lector, una huella ZKTeco idéntica a una del
#   sistema o de acá no se carga: entra por el sistema (tele y asistencia al ERP por el centro de mando). Tampoco se cargan dos
#   veces las ZKTeco repetidas (tenían el mismo número y el lector las rechazaba).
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
# Necesita: el programa del lector (ZKFinger SDK / driver ZK9500: instala libzkfp.dll) y config.json (ver config.ejemplo.json).
# =====================================================================================================
param([switch]$Probar, [switch]$Registrar, [switch]$Estado, [switch]$GuardarLlave, [switch]$Sincronizar, [switch]$Caja, [switch]$Instalar, [switch]$Desinstalar)
$ErrorActionPreference = 'Stop'
$VERSION = '1.11.1'
$Dir = 'C:\huellero'; $Datos = Join-Path $Dir 'datos'
$Url = 'https://southamerica-east1-centro-de-comando-a57cf.cloudfunctions.net/huelleroIngesta'
$UrlPrograma = 'https://calisteniabolivia-srl.github.io/dashboard/kiosco/huellero/huellero.ps1'
$UrlHuellasErp = 'https://calistenia.servisofts.com/mcp/huellas/sucursal/'
$ArchLlave = Join-Path $Datos 'llave.dat'; $ArchSync = Join-Path $Datos 'sync.json'
$ArchHuellas = Join-Path $Datos 'huellas.dat'; $ArchHuellasViejo = Join-Path $Datos 'huellas.json'; $ArchCola = Join-Path $Datos 'cola.json'; $ArchConfig = Join-Path $Datos 'config.json'; $Pausa = Join-Path $Datos 'pausa.flag'; $Log = Join-Path $Datos 'huellero.log'
$ServidorZk = 'servisofts.com'; $PuertoZk = 40032; $ArchZk = Join-Path $Datos 'zk-huellas.dat'; $ArchZkEstado = Join-Path $Datos 'zk-estado.json'
# v1.9: el servicio le pasa al enlace las huellas para registrar (cola) y el enlace le devuelve lo que contestó Servisofts.
$ColaZk = New-Object 'System.Collections.Concurrent.ConcurrentQueue[string]'; $RespZk = [hashtable]::Synchronized(@{})
# v1.10: el servicio le pasa al enlace las marcas de huellas del servidor ZKTeco (Pin + hora) para entregarlas como un molinete.
$MarcasZk = New-Object 'System.Collections.Concurrent.ConcurrentQueue[string]'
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
    return @{ Dev = $dev; Img = (New-Object byte[] ($w * $h)); Ancho = $w; Alto = $h; Db = [ZK]::ZKFPM_DBInit(); DbZk = [ZK]::ZKFPM_DBInit() }
}
function Cerrar-Lector($L) { if ($L) { try { [void][ZK]::ZKFPM_DBFree($L.Db); [void][ZK]::ZKFPM_DBFree($L.DbZk); [void][ZK]::ZKFPM_CloseDevice($L.Dev); [void][ZK]::ZKFPM_Terminate() } catch { } } }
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
$ArchivosDeDatos = @('config.json', 'huellas.dat', 'huellas.json', 'llave.dat', 'sync.json', 'cola.json', 'huellero.log', 'huellero.log.viejo', 'zk-huellas.dat', 'zk-estado.json')
function Preparar-Datos {
    if (-not (Test-Path $Datos)) { New-Item -ItemType Directory -Path $Datos | Out-Null }
    foreach ($n in $ArchivosDeDatos) { $v = Join-Path $Dir $n; $nv = Join-Path $Datos $n; if ((Test-Path $v) -and -not (Test-Path $nv)) { Move-Item $v $nv } }
    Migrar-Huellas
}
# v1.10.3: lo que se carga en el lector. Primero las del sistema y las de acá; después las del servidor ZKTeco que NO son
# idénticas a una de esas (ni repetidas entre sí, ni con un número ya usado). Así un cliente con las dos copias entra por el sistema.
function Quitar-Copias-Zk($lista) {
    $sis = @{}; $fids = @{}; $out = New-Object Collections.ArrayList; $copias = 0
    foreach ($h in @($lista)) { if ($h.origen -ne 'zk') { $sis[[string]$h.tpl] = 1; $fids[[int]$h.fid] = 1; [void]$out.Add($h) } }
    $vistas = @{}
    foreach ($h in @($lista)) {
        if ($h.origen -ne 'zk') { continue }
        $tp = [string]$h.tpl
        if ($sis.ContainsKey($tp) -or $vistas.ContainsKey($tp) -or $fids.ContainsKey([int]$h.fid)) { $copias++; continue }
        $vistas[$tp] = 1; $fids[[int]$h.fid] = 1; [void]$out.Add($h)
    }
    if ($copias -ne $script:CopiasZk) { $script:CopiasZk = $copias; if ($copias) { Registrar-Log ("huellas del servidor ZKTeco que ya están en el sistema o repetidas: {0} (no se cargan; entran por el sistema)" -f $copias) } }
    return @($out)
}
$script:CopiasZk = -1
# Carga las plantillas en el lector. Si el lector rechaza alguna (p. ej. una del sistema en un formato que no entiende), lo anota:
# es la señal de la prueba de compatibilidad con las huellas de los molinetes.
function Cargar-En-Memoria($L, $lista) {
    $mal = @{ local = 0; erp = 0 }
    # v1.10.2: las del servidor ZKTeco (origen zk) en su propia memoria; se buscan después de las del sistema y las locales.
    foreach ($h in $lista) { $b = [Convert]::FromBase64String($h.tpl); $db = if ($h.origen -eq 'zk') { $L.DbZk } else { $L.Db }; if ([ZK]::ZKFPM_DBAdd($db, [uint32]$h.fid, $b, [uint32]$b.Length) -ne 0) { if ($h.origen -eq 'erp') { $mal.erp++ } else { $mal.local++ } } }
    if ($mal.local -or $mal.erp) { Registrar-Log ("el lector rechazó plantillas: propias={0} del sistema={1}" -f $mal.local, $mal.erp) }
}

# ---------- llave de servicio de Servisofts (cifrada, nunca en texto) ----------
# La llave la entrega Servisofts en persona o por llamada; se escribe con -GuardarLlave y queda en llave.dat con DPAPI de la máquina.
# Nunca se escribe en el registro, en pantalla ni en config.json.
$EntropiaLlave = [Text.Encoding]::UTF8.GetBytes('calistenia-huellero-llave-v1')
function Guardar-Llave([string]$llave) { [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($llave), $EntropiaLlave, [Security.Cryptography.DataProtectionScope]::LocalMachine)) | Set-Content -Path $ArchLlave -Encoding ASCII }
function Leer-Llave { if (-not (Test-Path $ArchLlave)) { return $null }; [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String((Get-Content $ArchLlave -Raw -Encoding ASCII).Trim()), $EntropiaLlave, [Security.Cryptography.DataProtectionScope]::LocalMachine)) }
# Se sacan espacios, saltos de línea y caracteres invisibles (lo que mete un pegado que salió mal por escritorio remoto).
function Limpiar-Llave([string]$llave) { return ($llave -replace '[\s\p{C}]', '') }
# $null si la llave sirve; si no, el motivo para mostrar. Una llave de Servisofts son solo letras, números y algunos signos (ASCII visible).
function Revisar-Llave([string]$llave) {
    if ($llave.Length -lt 20) { return 'La llave es demasiado corta: no se guardó. Copiala de nuevo completa (o revisala con Servisofts).' }
    if ($llave -match '[^\x21-\x7E]') { return 'Lo pegado tiene letras o signos que no van en una llave (¿se copió otra cosa?): no se guardó.' }
    return $null
}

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

# ---------- punto de venta del servidor ZKTeco (v1.8) ----------
# Si config.json trae "punto_venta", el servicio queda conectado a servisofts.com:40032 como ese punto de venta, igual que el
# programa de las cajas con molinete (SZKTeko). En calisteniabolivia.com el punto de venta tiene un dispositivo de tipo Molinete
# («Lector de huellas»): al apretar Sincronizar, el sistema le manda los habilitados y sus huellas, y acá se cargan al lector.
# No hace falta la llave de Servisofts. Corre en un hilo aparte (runspace) y le pasa las huellas al servicio por zk-huellas.dat (cifrado).
# Del servidor se anota solo la FORMA de cada mensaje (campos y cantidades), nunca las plantillas.
# v1.9.1: se llamaba $EnlaceZk y chocaba con $enlaceZk (PowerShell no distingue mayúsculas): el servicio se caía al arrancar con punto_venta.
$GuionZk = {
    param($Datos, $PuntoVenta, $Servidor, [int]$Puerto, [byte[]]$Entropia, $Version, $Cola, $Resp, $Eventos)
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Security, System.Web.Extensions
    $Log = Join-Path $Datos 'huellero.log'; $ArchZk = Join-Path $Datos 'zk-huellas.dat'; $ArchEst = Join-Path $Datos 'zk-estado.json'; $ArchMarcas = Join-Path $Datos 'zk-marcas.json'
    $J = New-Object Web.Script.Serialization.JavaScriptSerializer; $J.MaxJsonLength = [int]::MaxValue; $J.RecursionLimit = 200
    function Log($t) { try { Add-Content -Path $Log -Value ((Get-Date -Format 's') + ' punto de venta: ' + $t) -Encoding UTF8 } catch { } }
    $est = [ordered]@{ conectado = $false; identificado = $false; desde = ''; ultima_sync = ''; personas = 0; huellas = 0; ultimo = ''; codigos = @(); key_dispositivo = ''; marcas_pendientes = 0; ultima_marca = '' }
    # Códigos de TODOS los usuarios habilitados que el servidor cargó en este lector (con o sin huella), como un molinete.
    try { if (Test-Path $ArchEst) { $prev = $J.DeserializeObject((Get-Content $ArchEst -Raw -Encoding UTF8)); if ($prev -and $prev['codigos']) { $est.codigos = @($prev['codigos'] | ForEach-Object { [string]$_ }) }; if ($prev -and $prev['key_dispositivo']) { $est.key_dispositivo = [string]$prev['key_dispositivo'] } } } catch { }
    function Guardar-Estado { try { $est.codigos = @(foreach ($x in @($est.codigos)) { [string]$x }); $J.Serialize($est) | Set-Content $ArchEst -Encoding UTF8 } catch { } }
    # v1.10 · marcas como un molinete: lista de @{ id; Pin; Fecha; Time_second; ... } que el servidor todavía no se llevó.
    $marcas = New-Object Collections.ArrayList; $entregadas = @(); $ultAviso = [datetime]::MinValue
    try { if (Test-Path $ArchMarcas) { foreach ($x in @($J.DeserializeObject((Get-Content $ArchMarcas -Raw -Encoding UTF8)))) { if ($x -is [Collections.IDictionary] -and $x['Pin']) { [void]$marcas.Add($x) } } } } catch { Log ('no se pudo leer zk-marcas.json: ' + $_.Exception.Message) }
    function Guardar-Marcas {
        $tmp = "$ArchMarcas.tmp"; $J.Serialize($marcas.ToArray()) | Set-Content $tmp -Encoding UTF8; Move-Item $tmp $ArchMarcas -Force
        $est.marcas_pendientes = $marcas.Count; Guardar-Estado
    }
    $est.marcas_pendientes = $marcas.Count
    function Es-Mapa($o) { return $o -is [Collections.IDictionary] }
    function Es-Lista($o) { return ($o -is [Collections.IList]) -and -not ($o -is [string]) }
    function Es-Plantilla($v) { return ($v -is [string]) -and $v.Length -ge 300 -and $v.Length -le 8000 -and $v -match '^[A-Za-z0-9+/=]+$' }
    # Forma de un mensaje: nombres de campos y tamaños, sin valores (salvo component/type/estado/error).
    function Forma($o, [int]$p, [string]$k = '') {
        if ($null -eq $o) { return 'null' }
        if ($o -is [string]) { if ($k -in 'component', 'type', 'estado', 'error' -and $o.Length -le 80) { return 's(' + $o + ')' } else { return 's' + $o.Length } }
        if ($o -is [bool]) { return 'b' }; if ($o -is [ValueType]) { return 'n' }
        if ($p -ge 4) { return '…' }
        if (Es-Lista $o) { if ($o.Count -eq 0) { return '[0]' }; return '[' + $o.Count + ']' + (Forma $o[0] ($p + 1)) }
        if (Es-Mapa $o) {
            $ks = @($o.Keys)
            if ($ks.Count -gt 6 -and @($ks | Where-Object { $_ -match '^[0-9a-f-]{36}$|^\d+$' }).Count -ge ($ks.Count / 2)) { return '{mapa ' + $ks.Count + ': ' + (Forma $o[$ks[0]] ($p + 1)) + '}' }
            return '{' + (($ks | ForEach-Object { $_ + ':' + (Forma $o[$_] ($p + 1) $_) }) -join ',') + '}'
        }
        return '?'
    }
    # Junta plantillas de cualquier forma de mensaje: objetos con key_usuario/codigo y una plantilla base64, o mapas código → {dedo: plantilla}.
    function Recorrer($o, $ctx, $res, $mapaCod, [int]$p) {
        if ($null -eq $o -or $p -gt 8) { return }
        if (Es-Lista $o) { foreach ($x in $o) { Recorrer $x $ctx $res $mapaCod ($p + 1) }; return }
        if (-not (Es-Mapa $o)) { return }
        $c2 = @{}; foreach ($k in $ctx.Keys) { $c2[$k] = $ctx[$k] }
        if ($p -gt 0) {
            foreach ($k in @($o.Keys)) {
                $v = $o[$k]; if ($v -is [Collections.IDictionary] -or (Es-Lista $v)) { continue }
                switch -regex ($k) { '^key_usuario$' { $c2.key_usuario = [string]$v } '^(codigo|pin|Pin|PIN)$' { $c2.codigo = [string]$v } '^(key_huella|key_usuario_dispositivo|key)$' { if (-not $c2.key -or $k -eq 'key_huella') { $c2.key = [string]$v } } }
            }
            if ($c2.key_usuario -and $c2.codigo) { $mapaCod[[string]$c2.codigo] = $c2.key_usuario }
        }
        foreach ($k in @($o.Keys)) {
            $v = $o[$k]
            if (Es-Plantilla $v) { [void]$res.Add(@{ key_usuario = $c2.key_usuario; codigo = $c2.codigo; key = $c2.key; tpl = $v }); continue }
            if ((Es-Mapa $v) -or (Es-Lista $v)) {
                $c3 = $c2; if ($k -match '^\d+$' -and -not $c2.codigo) { $c3 = @{}; foreach ($x in $c2.Keys) { $c3[$x] = $c2[$x] }; $c3.codigo = $k }
                if ($k -match '^[0-9a-f-]{36}$' -and -not $c2.key_usuario -and $k -ne $c2.key) { $c3 = @{}; foreach ($x in $c2.Keys) { $c3[$x] = $c2[$x] }; $c3.mapa_key = $k }
                Recorrer $v $c3 $res $mapaCod ($p + 1)
            }
        }
    }
    $script:actual = @()   # lo que tiene «el equipo» (este lector): lista de @{ key_usuario; codigo; key; tpl }
    if (Test-Path $ArchZk) { try { $b = [Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String((Get-Content $ArchZk -Raw -Encoding ASCII).Trim()), $Entropia, 'LocalMachine'); $script:actual = @($J.DeserializeObject([Text.Encoding]::UTF8.GetString($b))) } catch { Log ('no se pudo leer zk-huellas.dat: ' + $_.Exception.Message) } }
    function Guardar-Zk($lista) {
        # v1.10.2: copia limpia (solo textos). Lo que pasa por Where-Object puede venir envuelto (PSObject) y el serializador
        # se colgaba con «referencia circular» (pasaba al guardar la huella registrada desde la web).
        $limpia = @(foreach ($x in @($lista)) { if ($null -eq $x) { continue }; $o = if ($x -is [psobject]) { $x.PSObject.BaseObject } else { $x }; @{ key_usuario = [string]$o['key_usuario']; codigo = [string]$o['codigo']; key = [string]$o['key']; tpl = [string]$o['tpl'] } })
        $txt = $J.Serialize($limpia); $p = [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($txt), $Entropia, 'LocalMachine')
        $tmp = "$ArchZk.tmp"; [Convert]::ToBase64String($p) | Set-Content -Path $tmp -Encoding ASCII; Move-Item $tmp $ArchZk -Force
    }
    function Sincronizar($m) {
        $res = New-Object Collections.ArrayList; $mapaCod = @{}
        foreach ($k in @($m.Keys)) { if ($k -notin 'component', 'type', 'estado', 'key_usuario', 'key_punto_venta', 'key_dispositivo', 'key_sucursal', 'dispositivo', 'noSend') { Recorrer $m[$k] @{} $res $mapaCod 1 } }
        foreach ($h in $res) { if (-not $h.key_usuario -and $h.codigo -and $mapaCod.ContainsKey([string]$h.codigo)) { $h.key_usuario = $mapaCod[[string]$h.codigo] }; if (-not $h.key_usuario -and $h.mapa_key) { $h.key_usuario = $h.mapa_key } }
        $todo = ($m['delete_all'] -eq $true)
        # v1.10: el dispositivo «Lector de huellas» de este punto de venta (para avisar las marcas como un molinete).
        if ((Es-Mapa $m['dispositivo']) -and $m['dispositivo']['key']) { $est.key_dispositivo = [string]$m['dispositivo']['key'] } elseif ($m['key_dispositivo']) { $est.key_dispositivo = [string]$m['key_dispositivo'] }
        $base = if ($todo) { @() } else { @($script:actual) }
        $quitar = @{}; foreach ($x in @($m['dataRemove'])) { if ($null -ne $x) { $quitar[[string]$x] = 1 } }
        # v1.10: huellas_eliminadas (código/pin de quien se le borró la huella): se quitan sus huellas, el usuario sigue cargado.
        $quitarHuellas = @{}; foreach ($x in @($m['huellas_eliminadas'])) { if (Es-Mapa $x) { $cx = if ($null -ne $x['codigo']) { $x['codigo'] } else { $x['pin'] }; if ($null -ne $cx) { $quitarHuellas[[string]$cx] = 1 } } }
        # Quién es cada huella: el cliente si vino, si no el código (Pin) como en un molinete.
        $quien = { param($h) if ($h.key_usuario) { 'u:' + [string]$h.key_usuario } elseif ([string]$h.codigo -match '^\d+$') { 'c:' + [string]$h.codigo } else { '' } }
        $nuevas = @{}; foreach ($h in $res) { $q = & $quien $h; if ($q) { $nuevas[$q] = 1 } }
        $lista = New-Object Collections.ArrayList
        foreach ($h in $base) { if (-not $quitar.ContainsKey([string]$h.codigo) -and -not $quitarHuellas.ContainsKey([string]$h.codigo) -and -not $quitar.ContainsKey([string]$h.key_usuario) -and -not $nuevas.ContainsKey((& $quien $h))) { [void]$lista.Add($h) } }
        $vistas = @{}; $sinDuenio = 0
        foreach ($h in $res) { if (-not (& $quien $h)) { $sinDuenio++; continue }; if ($vistas.ContainsKey($h.tpl)) { continue }; $vistas[$h.tpl] = 1; [void]$lista.Add(@{ key_usuario = [string]$h.key_usuario; codigo = [string]$h.codigo; key = $h.key; tpl = $h.tpl }) }
        $script:actual = @($lista)
        if ($res.Count -gt 0 -or $todo -or $quitar.Count -gt 0 -or $quitarHuellas.Count -gt 0) { Guardar-Zk $script:actual }
        # Lista de códigos: lo que había, menos dataRemove, más los nuevos de data y los que trajeron huella.
        $cods = [ordered]@{}
        if (-not $todo) { foreach ($x in @($est.codigos)) { if (-not $quitar.ContainsKey([string]$x)) { $cods[[string]$x] = 1 } } }
        foreach ($x in @($m['data'])) { if ($null -ne $x -and -not ($x -is [Collections.IDictionary]) -and [string]$x -match '^\d+$') { $cods[[string]$x] = 1 } }
        foreach ($h in $script:actual) { if ($h.codigo -and [string]$h.codigo -match '^\d+$') { $cods[[string]$h.codigo] = 1 } }
        $est.codigos = @($cods.Keys)
        $est.ultima_sync = (Get-Date).ToString('s'); $est.huellas = $script:actual.Count; $est.personas = @($script:actual | ForEach-Object { & $quien $_ } | Where-Object { $_ } | Select-Object -Unique).Count; Guardar-Estado
        Log ("sincronización: llegaron {0} plantillas ({1} sin cliente ni código, descartadas; {6} huellas borradas); el lector queda con {2} huellas de {3} personas y {5} usuarios cargados{4}" -f $res.Count, $sinDuenio, $est.huellas, $est.personas, $(if ($todo) { ' (reemplazo completo)' } else { '' }), $est.codigos.Count, $quitarHuellas.Count)
    }
    # v1.9: huella registrada desde la web y confirmada por Servisofts → queda ya en este lector (sin esperar la próxima sincronización).
    function Agregar-Registrada($d, [string]$tpl) {
        if (-not (Es-Mapa $d) -or -not $d['key_usuario']) { return }
        $ku = [string]$d['key_usuario']; $cod = [string]$d['codigo']
        $script:actual = @(@($script:actual | Where-Object { [string]$_.key_usuario -ne $ku -or $_.tpl -ne $tpl }) + @(@{ key_usuario = $ku; codigo = $cod; key = [string]$d['key']; tpl = $tpl }))
        Guardar-Zk $script:actual
        if ($cod -match '^\d+$' -and @($est.codigos) -notcontains $cod) { $est.codigos = @(@($est.codigos) + $cod) }
        $est.huellas = $script:actual.Count; $est.personas = @($script:actual | ForEach-Object { $_.key_usuario } | Select-Object -Unique).Count; Guardar-Estado
    }
    $pendiente = $null   # plantilla mandada a registrar, esperando la respuesta de Servisofts
    $formas = @{}
    while ($true) {
        $cli = $null
        try {
            $cli = New-Object Net.Sockets.TcpClient; $ar = $cli.BeginConnect($Servidor, $Puerto, $null, $null)
            if (-not $ar.AsyncWaitHandle.WaitOne(10000)) { throw "sin conexión con $Servidor`:$Puerto" }
            $cli.EndConnect($ar); $cli.Client.SetSocketOption([Net.Sockets.SocketOptionLevel]::Socket, [Net.Sockets.SocketOptionName]::KeepAlive, $true)
            $st = $cli.GetStream(); $utf = New-Object Text.UTF8Encoding($false); $dec = $utf.GetDecoder()
            $enviar = { param($o) $s = $J.Serialize($o) + "`n"; $b = $utf.GetBytes($s); $st.Write($b, 0, $b.Length); $st.Flush() }
            $presentarse = { & $enviar @{ component = 'punto_venta'; type = 'identificarse'; estado = 'cargando'; key_punto_venta = $PuntoVenta } }
            & $presentarse
            $est.conectado = $true; $est.identificado = $false; $est.desde = (Get-Date).ToString('s'); Guardar-Estado; Log "conectado a $Servidor`:$Puerto (v$Version)"
            $buf = New-Object Text.StringBuilder; $bytes = New-Object byte[] 65536; $chars = New-Object char[] 65536
            while ($true) {
                # v1.9: entre mensaje y mensaje manda las huellas para registrar que dejó el servicio (como JavaFP: dispositivo/registro_huella).
                $tpl = $null
                while ($Cola -and $Cola.TryDequeue([ref]$tpl)) {
                    & $enviar @{ component = 'dispositivo'; type = 'registro_huella'; key_punto_venta = $PuntoVenta; key_tipo_dispositivo = '096acabc-3aca-41f3-86e3-d47b0e1add17'; data = $tpl }
                    $pendiente = @{ tpl = $tpl; desde = Get-Date }; Log 'registro desde la web: huella mandada a Servisofts'
                }
                # v1.10: marcas nuevas del servicio → se guardan y se avisa al servidor con el Pin (dispositivo/onEvent, como el molinete).
                # Si quedan marcas sin llevarse, se vuelve a avisar cada 2 min (el servidor las pide con sincronizarLog).
                $mx = $null; $hayNueva = $false
                while ($Eventos -and $Eventos.TryDequeue([ref]$mx)) { try { $o = $J.DeserializeObject($mx); if (Es-Mapa $o) { [void]$marcas.Add($o); $hayNueva = $true } } catch { } }
                if ($hayNueva) { Guardar-Marcas }
                if ($marcas.Count -gt 0 -and $est.identificado -and $est.key_dispositivo -and ($hayNueva -or ((Get-Date) - $ultAviso).TotalSeconds -gt 120)) {
                    $ult = $marcas[$marcas.Count - 1]; $ultAviso = Get-Date
                    $ev = @{ Fecha = $ult['Fecha']; Pin = $ult['Pin']; Cardno = '0'; DoorID = '1'; EventType = '0'; InOutState = '0' }
                    & $enviar @{ component = 'dispositivo'; type = 'onEvent'; estado = 'cargando'; key_punto_venta = $PuntoVenta; key_dispositivo = $est.key_dispositivo; data = $ev }
                    Log ('marca: aviso al servidor (' + $marcas.Count + ' por entregar)')
                }
                if ($pendiente -and ((Get-Date) - $pendiente.desde).TotalSeconds -gt 10) { $Resp['registro'] = @{ estado = 'sin_respuesta'; hora = Get-Date }; Log 'registro desde la web: Servisofts no contestó en 10 s'; $pendiente = $null }
                if (-not $cli.Client.Poll(200000, [Net.Sockets.SelectMode]::SelectRead)) { continue }   # 0,2 s sin nada: vuelve a mirar la cola
                $n = $st.Read($bytes, 0, $bytes.Length); if ($n -le 0) { throw 'el servidor cerró la conexión' }
                $nc = $dec.GetChars($bytes, 0, $n, $chars, 0); [void]$buf.Append($chars, 0, $nc)
                while ($true) {
                    $s = $buf.ToString(); $cands = @(); foreach ($d in '---SSkey---', '---SSofts---', "`n") { $i = $s.IndexOf($d); if ($i -ge 0) { $cands += , @($i, $d.Length) } }
                    if (-not $cands.Count) { break }
                    $c0 = $cands | Sort-Object { $_[0] } | Select-Object -First 1
                    $pieza = $s.Substring(0, $c0[0]).Trim(); [void]$buf.Remove(0, $c0[0] + $c0[1])
                    if (-not $pieza.StartsWith('{')) { continue }
                    try { $m = $J.DeserializeObject($pieza) } catch { Log ('mensaje ilegible (' + $pieza.Length + ' caracteres)'); continue }
                    if (-not (Es-Mapa $m)) { continue }
                    $comp = [string]$m['component']; $tipo = [string]$m['type']; $estado = [string]$m['estado']; $id = "$comp/$tipo/$estado"
                    $est.ultimo = (Get-Date).ToString('s') + ' ' + $id
                    if (-not $formas.ContainsKey($id) -or $tipo -match 'sincroniz') { $formas[$id] = 1; Log ('llegó ' + $id + ' ' + (Forma $m 0)) }
                    $responder = $false
                    if ($comp -eq 'servicio' -and $tipo -eq 'init') { & $presentarse; continue }
                    if ($comp -eq 'punto_venta' -and $tipo -eq 'identificarse') { $est.identificado = ($estado -eq 'exito'); Guardar-Estado; Log ('identificado: ' + $estado + $(if ($m['error']) { ' ' + [string]$m['error'] } else { '' })); continue }
                    if ($comp -eq 'dispositivo' -and $tipo -eq 'registro_huella' -and $estado -ne 'cargando') {
                        # Respuesta a la huella mandada: exito = la web estaba esperando y quedó en la ficha del cliente.
                        if ($estado -eq 'exito' -and $pendiente) { try { Agregar-Registrada $m['data'] $pendiente.tpl } catch { Log ('registro desde la web: no se pudo pasar al lector: ' + $_.Exception.Message) } }
                        $Resp['registro'] = @{ estado = $estado; hora = Get-Date }; $pendiente = $null
                        Log ('registro desde la web: ' + $(if ($estado -eq 'exito') { 'huella guardada en la ficha del cliente' } else { 'Servisofts no la tomó (la web no estaba esperando una huella)' }))
                        continue
                    }
                    if ($estado -ne 'cargando') { continue }   # respuestas a lo nuestro, avisos
                    if ($tipo -eq 'ping' -or $tipo -eq 'testConnection') { $m['estado'] = 'exito'; $responder = $true }
                    elseif ($tipo -eq 'sincronizarLog') {
                        # v1.10: el servidor se lleva las marcas (como el registro de un molinete). Se borran recién con limpiarLog.
                        $entregadas = @($marcas | ForEach-Object { [string]$_['id'] })
                        $m['data'] = $marcas.ToArray(); $m['estado'] = 'exito'; $responder = $true
                        Log ('marcas: el servidor se lleva ' + $marcas.Count)
                    }
                    elseif ($tipo -eq 'limpiarLog') {
                        $n0 = $marcas.Count
                        foreach ($x in @($marcas)) { if ($entregadas -contains [string]$x['id']) { $marcas.Remove($x) } }
                        $entregadas = @(); if ($marcas.Count -ne $n0) { Guardar-Marcas }
                        $est.ultima_marca = (Get-Date).ToString('s'); Guardar-Estado
                        $m['estado'] = 'exito'; $responder = $true
                        Log ('marcas: ' + ($n0 - $marcas.Count) + ' entregadas y borradas, quedan ' + $marcas.Count)
                    }
                    elseif ($tipo -match 'sincroniz') {
                        try { Sincronizar $m; $m['estado'] = 'exito' } catch { $m['estado'] = 'error'; $m['error'] = 'huellero: ' + $_.Exception.Message; Log ('sincronización con error: ' + $_.Exception.Message) }
                        foreach ($k in @('data', 'huellas', 'huellas_nuevos', 'huellas_encontrados', 'huellas_eliminadas', 'dataRemove')) { if ($m.ContainsKey($k)) { $m[$k] = $false } }
                        $responder = $true
                    }
                    elseif ($tipo -in 'getUsers', 'getUsuarios') {
                        # Todos los usuarios cargados (con o sin huella); el servidor compara con su lista y manda solo la diferencia.
                        $cods = @(@($est.codigos) + @($script:actual | ForEach-Object { $_.codigo }) | Where-Object { $_ -and [string]$_ -match '^\d+$' } | ForEach-Object { [string]$_ } | Select-Object -Unique | ForEach-Object { [int]$_ })
                        $m['data'] = $cods; $m['estado'] = 'exito'; $responder = $true
                    }
                    elseif ($tipo -eq 'reportedatosmolinete') {
                        # El lector recibe códigos, no las keys de todos los habilitados: no puede dar el reporte completo.
                        # Responder «no disponible» hace que el servidor no marque diferencias falsas («faltan N») y dé la sincronización por buena.
                        $m['estado'] = 'error'; $m['error'] = 'el huellero sin molinete no da el reporte de usuarios por key'; $responder = $true
                    }
                    else { $m['estado'] = 'error'; $m['error'] = 'el huellero sin molinete no hace ' + $tipo; $responder = $true }
                    if ($responder) { $m['noSend'] = $false; & $enviar $m }
                }
                if ($buf.Length -gt 64MB) { [void]$buf.Clear(); Log 'mensaje demasiado grande: descartado' }
            }
        } catch {
            $est.conectado = $false; $est.identificado = $false; Guardar-Estado
            Log ('desconectado: ' + $_.Exception.Message + ' (reintenta en 30 s)')
        } finally { if ($cli) { try { $cli.Close() } catch { } } }
        Start-Sleep -Seconds 30
    }
}
# El servicio pasa las huellas que llegaron por el punto de venta (zk-huellas.dat) al archivo del lector, con origen 'zk'.
# Reemplaza todas las 'zk' anteriores; las registradas acá y las de la llave de Servisofts no se tocan. Reusa el número de huella si no cambió.
function Importar-Zk {
    $txt = Descifrar (Get-Content $ArchZk -Raw -Encoding ASCII)
    $zk = @(); if ($txt) { $j = $txt | ConvertFrom-Json; if ($j) { $zk = @($j) } }
    $lista = @(Leer-Huellas); $otros = @($lista | Where-Object { $_.origen -ne 'zk' })
    $prev = @{}; foreach ($h in @($lista | Where-Object { $_.origen -eq 'zk' })) { $prev[[string]$h.tpl] = [int]$h.fid }
    $max = 0; foreach ($h in $lista) { if ([int]$h.fid -gt $max) { $max = [int]$h.fid } }
    # v1.10: también las que traen solo el código (Pin): al reconocerlas se marca como un molinete, por el servidor ZKTeco.
    $vistasTpl = @{}   # v1.10.3: la misma plantilla dos veces (registrada acá y después por sincronización) se guarda una sola vez
    $nuevas = foreach ($h in $zk) {
        $cod = [string]$h.codigo; if ($cod -notmatch '^\d+$') { $cod = '' }
        if ((-not $h.key_usuario -and -not $cod) -or -not $h.tpl) { continue }
        if ($vistasTpl.ContainsKey([string]$h.tpl)) { continue }; $vistasTpl[[string]$h.tpl] = 1
        try { $n = [Convert]::FromBase64String([string]$h.tpl).Length } catch { $n = 0 }
        if ($n -lt 200 -or $n -gt 4096) { continue }
        $fid = if ($prev.ContainsKey([string]$h.tpl)) { $prev[[string]$h.tpl] } else { $max++; $max }
        [pscustomobject]@{ fid = $fid; key_usuario = [string]$h.key_usuario; codigo = $cod; nombre = ''; tpl = [string]$h.tpl; fecha = (Get-Date).ToString('s'); origen = 'zk'; key_huella = [string]$h.key }
    }
    $nuevas = @($nuevas)
    Guardar-Huellas (@($otros) + $nuevas)
    Registrar-Log ("punto de venta: {0} huellas pasadas al lector ({1} personas)" -f $nuevas.Count, @($nuevas | ForEach-Object { if ($_.key_usuario) { 'u:' + $_.key_usuario } else { 'c:' + $_.codigo } } | Select-Object -Unique).Count)
}
function Estado-Zk { if (Test-Path $ArchZkEstado) { try { $e = Get-Content $ArchZkEstado -Raw -Encoding UTF8 | ConvertFrom-Json; $n = @($e.codigos).Count; $e.PSObject.Properties.Remove('codigos'); $e | Add-Member usuarios $n -Force; return $e } catch { } }; return $null }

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
            return @{ ok = $true; version = $VERSION; sucursal = [string]$c.sucursal; total = $todas.Count; sistema = $nErp; locales = $todas.Count - $nErp; lector = [bool]$L; llave = (Test-Path $ArchLlave); ultima = $ult; servidor = $srv; punto_venta = [bool]$c.punto_venta; zk = (Estado-Zk) }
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
            $llave = Limpiar-Llave ([string]$p.llave); $mal = Revisar-Llave $llave
            if ($mal) { return @{ ok = $false; texto = $mal } }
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
# Ventana con un cuadro de contraseña: acepta pegar (Ctrl+V o clic derecho > Pegar), también por escritorio remoto.
# La consola (Read-Host oculto) NO acepta pegar: cada Ctrl+V entraba como un carácter invisible. Queda solo si no hay ventanas.
function Leer-Llave-Oculta {
    try {
        Add-Type -AssemblyName System.Windows.Forms, System.Drawing
        $f = New-Object Windows.Forms.Form -Property @{ Text = 'Huellero · llave de Servisofts'; Width = 480; Height = 220; StartPosition = 'CenterScreen'; TopMost = $true; FormBorderStyle = 'FixedDialog'; MaximizeBox = $false; MinimizeBox = $false }
        $lb = New-Object Windows.Forms.Label -Property @{ Text = 'Pegá acá la llave de Servisofts (Ctrl+V o clic derecho > Pegar). No se ve mientras está oculta.'; Left = 12; Top = 12; Width = 440; Height = 36 }
        $tb = New-Object Windows.Forms.TextBox -Property @{ Left = 12; Top = 52; Width = 440; UseSystemPasswordChar = $true }
        $cu = New-Object Windows.Forms.Label -Property @{ Text = '0 caracteres'; Left = 12; Top = 80; Width = 300 }
        $ve = New-Object Windows.Forms.CheckBox -Property @{ Text = 'Mostrar'; Left = 370; Top = 78; Width = 80 }
        $ok = New-Object Windows.Forms.Button -Property @{ Text = 'Guardar'; Left = 270; Top = 130; Width = 85; DialogResult = 'OK' }
        $no = New-Object Windows.Forms.Button -Property @{ Text = 'Cancelar'; Left = 367; Top = 130; Width = 85; DialogResult = 'Cancel' }
        $tb.Add_TextChanged({ $n = (Limpiar-Llave $tb.Text).Length; $cu.Text = "$n caracteres" + $(if ($n -gt 0 -and (Revisar-Llave (Limpiar-Llave $tb.Text))) { '  (no parece una llave)' } else { '' }) })
        $ve.Add_CheckedChanged({ $tb.UseSystemPasswordChar = -not $ve.Checked })
        $f.Controls.AddRange(@($lb, $tb, $cu, $ve, $ok, $no)); $f.AcceptButton = $ok; $f.CancelButton = $no
        $f.Add_Shown({ $f.Activate(); $tb.Focus() })
        $res = $f.ShowDialog(); $txt = $tb.Text; $tb.Text = ''; $f.Dispose()
        if ($res -ne 'OK') { return '' }
        return Limpiar-Llave $txt
    } catch {
        $s = Read-Host 'Escribí la llave de servicio que te dictó Servisofts (no se ve mientras escribís)' -AsSecureString
        $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
        try { return Limpiar-Llave ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
    }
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
        if ($r.punto_venta) { $z = $r.zk; Write-Host ('Punto de venta (ZKTeco): ' + $(if (-not $z) { 'todavía sin datos' } elseif ($z.identificado) { "conectado desde $($z.desde)" } elseif ($z.conectado) { 'conectado, sin identificar' } else { 'desconectado' }) + $(if ($z -and $z.ultima_sync) { " · última sincronización $($z.ultima_sync): $($z.huellas) huellas de $($z.personas) personas" } else { '' })) }
        Write-Host ('Registrar huella desde calisteniabolivia.com: ' + $(if ($r.punto_venta) { 'activo (3 veces el mismo dedo en este lector)' } else { 'apagado (falta "punto_venta" en config.json)' }))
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
    if (Test-Path $ArchSync) { $s = Get-Content $ArchSync -Raw -Encoding UTF8 | ConvertFrom-Json; Write-Host "Última consulta de huellas del sistema: $($s.ultima)" }
    try { $r = Llamar $c @{ accion = 'latido'; version = $VERSION; registradas = $n; lector = $false }; Write-Host 'Servidor: responde y la clave es válida.' -ForegroundColor Green } catch { Write-Host ('Servidor: ' + $_.Exception.Message) -ForegroundColor Red }
    exit 0
}

# ---------- modo -GuardarLlave ----------
# La llave se pega (o escribe) oculta en una ventana y se guarda cifrada. No se prueba acá: cada consulta cuenta para el límite por hora.
if ($GuardarLlave) {
    $llave = Leer-Llave-Oculta; $mal = Revisar-Llave $llave
    if ($mal) { Write-Host $mal -ForegroundColor Red; exit 1 }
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
$L = $null; $ultimoCambio = [datetime]::MinValue; $ultimoLatido = [datetime]::MinValue; $ultFid = -1; $ultHora = [datetime]::MinValue; $mapa = @{}; $nombres = @{}; $codigosZk = @{}; $nHuellas = 0
$enCamino = New-Object System.Collections.ArrayList   # entradas enviadas sin esperar: se revisan en cada vuelta
# Huellas del sistema: al arrancar (completa) y cada 10 min (solo cambios); completa cada 6 h. Son 6-7 consultas por hora (límite: 12).
# Llave anulada o sucursal no permitida: se espera 1 h. Límite superado: 20 min.
$proximaSync = Get-Date; $ultimaCompleta = [datetime]::MinValue
$ultZk = [datetime]::MinValue; $enlaceZk = $null
$proximaAct = (Get-Date).AddMinutes(3)   # v1.8.2: primera revisión de versión a los 3 min de arrancar
if ($c.punto_venta) {   # v1.8: enlace con el servidor ZKTeco como punto de venta, en un hilo aparte
    $psZk = [powershell]::Create(); [void]$psZk.AddScript($GuionZk.ToString()).AddArgument($Datos).AddArgument([string]$c.punto_venta).AddArgument($ServidorZk).AddArgument($PuertoZk).AddArgument($Entropia).AddArgument($VERSION).AddArgument($ColaZk).AddArgument($RespZk).AddArgument($MarcasZk)
    $enlaceZk = $psZk.BeginInvoke(); Registrar-Log 'punto de venta: enlace iniciado'
}
# v1.9 · registro desde la web: tres tomas seguidas del mismo dedo desconocido (hasta 15 s entre una y otra) se unen en una
# plantilla, como en JavaFP de las cajas con molinete, y el enlace la manda a Servisofts. Solo dedos que el lector no conoce:
# un cliente que ya tiene huella sigue marcando su entrada.
$TomasWeb = New-Object System.Collections.ArrayList; $script:RegistroDesde = $null
function Juntar-Toma-Web($L, [byte[]]$t) {
    $ahora = Get-Date
    if ($TomasWeb.Count) {
        $ult = $TomasWeb[$TomasWeb.Count - 1]
        $sc = 0; try { $sc = [ZK]::ZKFPM_DBMatch($L.Db, $ult.T, [uint32]$ult.T.Length, $t, [uint32]$t.Length) } catch { $sc = 0 }
        if (($ahora - $ult.H).TotalSeconds -gt 15 -or $sc -lt [int]$c.umbral) { $TomasWeb.Clear() }
    }
    [void]$TomasWeb.Add(@{ T = $t; H = $ahora })
    if ($TomasWeb.Count -lt 3) { return }
    $m = @($TomasWeb | ForEach-Object { , $_.T }); $TomasWeb.Clear()
    $reg = New-Object byte[] 2048; [uint32]$cbReg = 2048
    if ([ZK]::ZKFPM_DBMerge($L.Db, [byte[]]$m[0], [byte[]]$m[1], [byte[]]$m[2], $reg, [ref]$cbReg) -ne 0) { Registrar-Log 'registro desde la web: las 3 tomas no se pudieron unir'; return }
    $plantilla = New-Object byte[] $cbReg; [Array]::Copy($reg, $plantilla, $cbReg)
    $RespZk.Remove('registro'); $ColaZk.Enqueue([Convert]::ToBase64String($plantilla)); $script:RegistroDesde = $ahora
    Registrar-Log 'registro desde la web: 3 tomas del mismo dedo, se manda a Servisofts'
}
# Lo que contestó Servisofts: exito = dos pitidos (el enlace ya dejó la huella para el lector).
function Revisar-Registro-Web {
    if (-not $script:RegistroDesde) { return }
    $r = $RespZk['registro']
    if (-not $r) { if (((Get-Date) - $script:RegistroDesde).TotalSeconds -gt 30) { $script:RegistroDesde = $null }; return }
    $RespZk.Remove('registro'); $script:RegistroDesde = $null
    if ($r.estado -eq 'exito') { Sonar $c 'ok'; Start-Sleep -Milliseconds 300; Sonar $c 'ok' }
}
# v1.8.2: actualización automática desde la página oficial (la misma de donde se instala a mano).
# Devuelve $true si dejó la versión nueva en su lugar (el que llama se reinicia).
function Buscar-Actualizacion {
    try {
        $req = [Net.HttpWebRequest]::Create($UrlPrograma + '?v=' + [DateTime]::UtcNow.Ticks); $req.Timeout = 30000; $req.ReadWriteTimeout = 30000
        $resp = $req.GetResponse(); $ms = New-Object IO.MemoryStream
        try { $resp.GetResponseStream().CopyTo($ms) } finally { $resp.Close() }
        $bytes = $ms.ToArray(); $txt = [Text.Encoding]::UTF8.GetString($bytes)
        if ($bytes.Length -lt 20000 -or $txt -notmatch '(?m)^\$VERSION = ''([0-9.]+)''' ) { Registrar-Log 'actualización: el archivo bajado no parece el programa'; return $false }
        $nueva = $Matches[1]
        if ([version]$nueva -le [version]$VERSION) { return $false }
        $err = $null; $tok = $null; [void][Management.Automation.Language.Parser]::ParseInput($txt, [ref]$tok, [ref]$err)
        if ($err.Count) { Registrar-Log "actualización: la v$nueva tiene errores de sintaxis; no se instala"; return $false }
        $prog = Join-Path $Dir 'huellero.ps1'; $tmp = Join-Path $Dir 'huellero.nuevo.ps1'
        [IO.File]::WriteAllBytes($tmp, $bytes)   # dentro de C:\huellero: hereda los permisos de la carpeta
        Copy-Item $prog (Join-Path $Dir 'huellero.anterior.ps1') -Force
        Move-Item $tmp $prog -Force
        Registrar-Log "actualización: v$VERSION -> v$nueva instalada (la anterior quedó en huellero.anterior.ps1); se reinicia"
        return $true
    } catch { Registrar-Log ('actualización: no se pudo revisar: ' + $_.Exception.Message); return $false }
}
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
        if ($e.Tipo -eq 'tele') {
            if ($e.T.IsFaulted -or $e.T.IsCanceled) { Registrar-Log 'tele: sin conexión (la asistencia igual queda por el servidor ZKTeco)'; continue }
            $cod = [int]$e.T.Result.StatusCode; $e.T.Result.Dispose()
            if ($cod -ge 200 -and $cod -lt 300) { Registrar-Log ("tele ok en {0} ms" -f [int]((Get-Date) - $e.Desde).TotalMilliseconds) } else { Registrar-Log "tele: el centro de mando no lo mostró ($cod)" }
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
            [void][ZK]::ZKFPM_DBFree($L.Db); $L.Db = [ZK]::ZKFPM_DBInit(); [void][ZK]::ZKFPM_DBFree($L.DbZk); $L.DbZk = [ZK]::ZKFPM_DBInit(); $lista = Quitar-Copias-Zk (Leer-Huellas); Cargar-En-Memoria $L $lista
            $mapa = @{}; $nombres = @{}; $codigosZk = @{}
            foreach ($h in $lista) { $mapa[[int]$h.fid] = [string]$h.key_usuario; $nombres[[int]$h.fid] = [string]$h.nombre; if (-not $h.key_usuario -and [string]$h.codigo -match '^\d+$') { $codigosZk[[int]$h.fid] = [string]$h.codigo } }
            $nHuellas = $lista.Count; $ultimoCambio = $mod
            $personas = @($lista | Where-Object { $_.key_usuario } | ForEach-Object { [pscustomobject]@{ key_usuario = [string]$_.key_usuario; nombre = [string]$_.nombre } })
            $ultimoLatido = [datetime]::MinValue   # huellas nuevas: latido ya, para que el servidor traiga sus datos del ERP antes de que entren
        }
        Revisar-Envios; Revisar-Registro-Web
        if ($EsSistema -and $c.actualizar -eq $true -and (Get-Date) -ge $proximaAct) {
            $proximaAct = (Get-Date).AddHours(6)
            if (Buscar-Actualizacion) {
                # Se reinicia la tarea desde un proceso aparte (esta termina primero; la tarea no admite dos a la vez).
                $ps = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
                Start-Process -FilePath $ps -ArgumentList ('-NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 8; schtasks /Run /TN ''' + $TareaServicio + '''"') -WindowStyle Hidden
                if ($enlaceZk) { try { $psZk.Stop() } catch { } }
                if ($L) { Cerrar-Lector $L; $L = $null }
                exit 0
            }
        }
        if ((Test-Path $ArchZk) -and (Get-Item $ArchZk).LastWriteTime -ne $ultZk) { $ultZk = (Get-Item $ArchZk).LastWriteTime; try { Importar-Zk } catch { Registrar-Log ('punto de venta: no se pudieron pasar las huellas: ' + $_.Exception.Message) } }
        if ($enlaceZk -and $enlaceZk.IsCompleted) { $err = ''; try { $psZk.EndInvoke($enlaceZk) } catch { $err = $_.Exception.Message }; Registrar-Log ('punto de venta: el enlace se detuvo ' + $err + ' (se reinicia)'); $psZk.Dispose(); $psZk = [powershell]::Create(); [void]$psZk.AddScript($GuionZk.ToString()).AddArgument($Datos).AddArgument([string]$c.punto_venta).AddArgument($ServidorZk).AddArgument($PuertoZk).AddArgument($Entropia).AddArgument($VERSION).AddArgument($ColaZk).AddArgument($RespZk).AddArgument($MarcasZk); $enlaceZk = $psZk.BeginInvoke() }
        if ((Get-Date) -ge $proximaSync) {
            $completa = ((Get-Date) - $ultimaCompleta).TotalHours -ge 6
            $rs = Sincronizar-Erp $c $completa
            if ($rs.ok -and $completa) { $ultimaCompleta = Get-Date }
            $proximaSync = if ($rs.ok -or $rs.codigo -eq 0) { (Get-Date).AddMinutes(10) } elseif ($rs.codigo -eq 429) { (Get-Date).AddMinutes(20) } elseif ($rs.codigo -in 401, 403) { (Get-Date).AddHours(1) } else { (Get-Date).AddMinutes(10) }
            if (-not $rs.ok -and $rs.codigo -eq 0 -and -not (Test-Path $ArchLlave)) { $proximaSync = (Get-Date).AddMinutes(5) }   # todavía no hay llave: se revisa cada 5 min, sin consultar
        }
        # latido sin esperar (cada minuto): manda quiénes tienen huella acá (solo sus keys, nunca la huella) para que el servidor tenga listos
        # sus datos del ERP; además mantiene despierto el servidor y abierta la conexión, para que la entrada llegue al toque
        if (((Get-Date) - $ultimoLatido).TotalSeconds -gt 60) { $ultimoLatido = Get-Date; try { $tarea = Enviar-Sin-Esperar $c @{ accion = 'latido'; version = $VERSION; registradas = $nHuellas; lector = $true; keys = @($mapa.Values | Where-Object { $_ }); personas = $personas }; [void]$enCamino.Add(@{ T = $tarea; Tipo = 'latido' }) } catch { Registrar-Log ('latido: ' + $_.Exception.Message) } }
        # entradas que quedaron sin enviar (sin internet)
        if ((Test-Path $ArchCola) -and ((Get-Date).Second % 15 -eq 0)) {
            $cola = @(Get-Content $ArchCola -Raw -Encoding UTF8 | ConvertFrom-Json); $quedan = @()
            foreach ($e in $cola) { try { [void](Llamar $c @{ accion = 'entrada'; key_usuario = $e.key_usuario; fecha = $e.fecha }) } catch { $quedan += $e } }
            if ($quedan.Count) { (ConvertTo-Json -InputObject @($quedan) -Compress) | Set-Content $ArchCola -Encoding UTF8 } else { Remove-Item $ArchCola -ErrorAction SilentlyContinue }
        }
        $t = Leer-Dedo $L 1   # 1 segundo: así un pedido de la caja espera como mucho eso
        if (-not $t) { continue }
        [uint32]$fid = 0; [uint32]$score = 0
        $rc = [ZK]::ZKFPM_DBIdentify($L.Db, $t, [uint32]$t.Length, [ref]$fid, [ref]$score)
        if ($rc -ne 0 -or $score -lt [int]$c.umbral -or -not $mapa.ContainsKey([int]$fid)) {
            # v1.10.2: no está entre las del sistema ni las locales → se busca en las del servidor ZKTeco.
            [uint32]$fid = 0; [uint32]$score = 0
            $rc = [ZK]::ZKFPM_DBIdentify($L.DbZk, $t, [uint32]$t.Length, [ref]$fid, [ref]$score)
        }
        if ($rc -ne 0 -or $score -lt [int]$c.umbral -or -not $mapa.ContainsKey([int]$fid)) {
            Sonar $c 'no'; Registrar-Log "no reconocida (rc=$rc score=$score)"
            if ($enlaceZk) { Juntar-Toma-Web $L $t }   # v1.9: puede ser la huella que espera «Registrar huella» de la web
            Start-Sleep -Milliseconds 800; continue
        }
        if ([int]$fid -eq $ultFid -and ((Get-Date) - $ultHora).TotalSeconds -lt 20) { continue }   # el mismo dedo apoyado de más
        $ultFid = [int]$fid; $ultHora = Get-Date
        $key = $mapa[[int]$fid]; $fecha = (Get-Date).ToUniversalTime().ToString('o')
        if (-not $key -and $codigosZk.ContainsKey([int]$fid)) {
            # v1.10: huella del servidor ZKTeco (sin cliente, con Pin): marca como un molinete. El enlace avisa y entrega la marca.
            # Time_second es el formato de los equipos ZK (hora local); el server lo pasa a la fecha de la asistencia.
            $ah = Get-Date
            $ts = ((($ah.Year - 2000) * 12 + ($ah.Month - 1)) * 31 + ($ah.Day - 1)) * 86400 + $ah.Hour * 3600 + $ah.Minute * 60 + $ah.Second
            $marca = @{ id = [guid]::NewGuid().ToString(); Pin = $codigosZk[[int]$fid]; Fecha = $ah.ToString('yyyy-MM-dd HH:mm:ss'); Time_second = $ts; Cardno = '0'; DoorID = '1'; EventType = '0'; InOutState = '0'; Verified = '1' }
            $MarcasZk.Enqueue(($marca | ConvertTo-Json -Compress))
            Registrar-Log 'entrada por el servidor ZKTeco (como molinete)'
            # v1.11: además avisa al centro de mando con el código, para que la tele muestre quién entró. La asistencia la cuenta el
            # servidor ZKTeco (arriba); si este aviso falla no se reintenta: la tele ya pasó.
            try { $tarea = Enviar-Sin-Esperar $c @{ accion = 'entrada'; pin = [string]$marca.Pin; fecha = $fecha }; [void]$enCamino.Add(@{ T = $tarea; Tipo = 'tele'; Desde = Get-Date }) }
            catch { Registrar-Log ('tele sin aviso: ' + $_.Exception.Message) }
            Sonar $c 'ok'; Start-Sleep -Milliseconds 400; continue
        }
        if (-not $key) { Sonar $c 'no'; Registrar-Log 'huella sin cliente ni código: no se marca'; Start-Sleep -Milliseconds 800; continue }
        # EN VIVO: avisa al servidor sin esperar la respuesta (con el nombre guardado, para que la tele lo muestre al instante) y suena enseguida.
        try { $tarea = Enviar-Sin-Esperar $c @{ accion = 'entrada'; key_usuario = $key; fecha = $fecha; nombre = $nombres[[int]$fid] }; [void]$enCamino.Add(@{ T = $tarea; Tipo = 'entrada'; Key = $key; Fecha = $fecha; Desde = Get-Date }) }
        catch { Registrar-Log ('entrada sin enviar: ' + $_.Exception.Message); A-La-Cola $key $fecha }
        Sonar $c 'ok'
        Start-Sleep -Milliseconds 400
    } catch {
        Registrar-Log ('error: ' + $_.Exception.Message); if ($L) { Cerrar-Lector $L; $L = $null }; Start-Sleep -Seconds 10
    }
}
