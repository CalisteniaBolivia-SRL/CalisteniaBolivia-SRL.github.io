# Abre los tuneles de tuneles-p2p.txt y reinicia el que no conteste (dh-p2p no reintenta solo).
Set-Location $PSScriptRoot
# dh-p2p-v2.exe = dh-p2p con dh-p2p-estable.patch (no se cuelga al perder paquetes). Si no está, usa el original.
$exe = Join-Path $PSScriptRoot 'dh-p2p-v2.exe'
if (-not (Test-Path $exe)) { $exe = Join-Path $PSScriptRoot 'dh-p2p.exe' }
$log = Join-Path $PSScriptRoot 'vigilante.log'
function Anotar($t) { Add-Content -Path $log -Value ((Get-Date -Format 'dd/MM HH:mm:ss') + ' ' + $t) -Encoding UTF8 }
function Responde($puerto) {
  try {
    $c = New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1', $puerto); $c.ReceiveTimeout = 10000; $c.SendTimeout = 10000
    $s = $c.GetStream(); $m = [Text.Encoding]::ASCII.GetBytes("OPTIONS rtsp://127.0.0.1:$puerto/ RTSP/1.0`r`nCSeq: 1`r`n`r`n"); $s.Write($m, 0, $m.Length)
    $b = New-Object byte[] 256; $n = $s.Read($b, 0, 256); $c.Close()
    return ([Text.Encoding]::ASCII.GetString($b, 0, $n) -match '^RTSP/1\.0')
  } catch { return $false }
}
$mutex = New-Object Threading.Mutex($false, 'VigilanteTunelesP2P')
if (-not $mutex.WaitOne(0)) { exit }
$t = @(Get-Content tuneles-p2p.txt | Where-Object { $_ -match '^\s*\d+\s+[A-Za-z0-9]{8,24}' } | ForEach-Object {
  $p = $_.Trim() -split '\s+'; @{ puerto = [int]$p[0]; serie = $p[1]; proc = $null; fallas = 0; desde = Get-Date } })
while ($true) {
  foreach ($x in $t) {
    if (-not $x.proc -or $x.proc.HasExited) {
      $x.proc = Start-Process -FilePath $exe -ArgumentList @('-p', "127.0.0.1:$($x.puerto):554", $x.serie) -PassThru -WindowStyle Hidden -RedirectStandardError (Join-Path $PSScriptRoot "tunel-$($x.puerto).err")
      $x.desde = Get-Date; $x.fallas = 0; $x.ok = $false; Anotar "abriendo puerto $($x.puerto)"
    } elseif (((Get-Date) - $x.desde).TotalSeconds -ge 12) {
      if (Responde $x.puerto) { if (-not $x.ok) { Anotar "puerto $($x.puerto) responde" }; $x.ok = $true; $x.fallas = 0 }
      else {
        $x.fallas++
        if (-not $x.ok -or $x.fallas -ge 3) { Anotar "puerto $($x.puerto) sin respuesta, reinicio"; Stop-Process -Id $x.proc.Id -Force -ErrorAction SilentlyContinue; Start-Sleep 2; $x.proc = $null }
      }
    }
  }
  Start-Sleep -Seconds 5
}
