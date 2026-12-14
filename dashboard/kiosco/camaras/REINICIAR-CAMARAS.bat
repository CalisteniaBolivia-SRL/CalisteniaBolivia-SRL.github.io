@echo off
rem Reinicia el vigilante y los tuneles P2P.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq 'powershell.exe' -and $_.CommandLine -like '*vigilar-tunel.ps1*' -and $_.ProcessId -ne $PID) -or $_.Name -like 'dh-p2p*.exe' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
call "%~dp0iniciar-tuneles-p2p.bat"
