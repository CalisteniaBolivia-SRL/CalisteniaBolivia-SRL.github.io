# =====================================================================================================
# Prueba del acceso P2P (número de serie) a un grabador Dahua, SIN tocar el módem. Se corre una vez, antes de usarlo en las demás sucursales.
# Uso (PowerShell, en la computadora de la oficina):  powershell -ExecutionPolicy Bypass -File C:\camaras\probar-p2p.ps1 -Serie 7K0123ABCDEF45
# Necesita dh-p2p.exe en C:\camaras (https://github.com/khoanguyen-3fc/dh-p2p: es una prueba de concepto; hay que bajar o compilar su ejecutable).
# Hace: abre el túnel hacia el número de serie por el puerto 15999 de esta computadora, le pide al grabador por RTSP (OPTIONS) y dice si responde.
# No necesita usuario ni contraseña, no guarda nada y cierra el túnel al terminar.
# =====================================================================================================
param([Parameter(Mandatory = $true)][string]$Serie, [int]$Puerto = 15999, [int]$Espera = 12)
$ErrorActionPreference = 'Stop'
$exe = Join-Path $PSScriptRoot 'dh-p2p.exe'
if (-not (Test-Path $exe)) { Write-Host "Falta $exe. Bajá o compilá dh-p2p y copialo ahí." -ForegroundColor Red; exit 2 }
if ($Serie -notmatch '^[A-Za-z0-9]{8,24}$') { Write-Host 'El número de serie son letras y números, de 8 a 24 caracteres.' -ForegroundColor Red; exit 2 }
Write-Host "1) Abriendo el túnel P2P hacia $Serie (puerto $Puerto)..."
$p = Start-Process -FilePath $exe -ArgumentList @('-p', "127.0.0.1:${Puerto}:554", $Serie) -PassThru -WindowStyle Hidden
try {
    $ok = $false; $fin = (Get-Date).AddSeconds($Espera)
    Write-Host "2) Esperando que el túnel llegue al grabador (hasta $Espera s)..."
    while ((Get-Date) -lt $fin -and -not $ok) {
        Start-Sleep -Milliseconds 800
        if ($p.HasExited) { Write-Host 'dh-p2p se cerró solo: revisá el número de serie y que el grabador tenga P2P activado y conexión a internet.' -ForegroundColor Red; exit 1 }
        try {
            $c = New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1', $Puerto); $c.ReceiveTimeout = 5000; $c.SendTimeout = 5000
            $s = $c.GetStream(); $msg = [Text.Encoding]::ASCII.GetBytes("OPTIONS rtsp://127.0.0.1:$Puerto/ RTSP/1.0`r`nCSeq: 1`r`n`r`n"); $s.Write($msg, 0, $msg.Length)
            $buf = New-Object byte[] 512; $n = $s.Read($buf, 0, 512); $txt = [Text.Encoding]::ASCII.GetString($buf, 0, [Math]::Max($n, 0)); $c.Close()
            if ($txt -match '^RTSP/1\.0') { $ok = $true; Write-Host ('3) RTSP responde: ' + ($txt -split "`r?`n")[0]) -ForegroundColor Green }
        } catch { }
    }
    if (-not $ok) { Write-Host '3) El túnel abrió pero el grabador no respondió por RTSP. P2P puede estar apagado, bloqueado en la red de la sucursal o el puerto 554 distinto.' -ForegroundColor Yellow; exit 1 }
    Write-Host 'LISTO: este grabador se puede ver sin tocar el módem. Tildá «Prueba hecha» en la sucursal, en el centro de mando.' -ForegroundColor Green
} finally { if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } }
