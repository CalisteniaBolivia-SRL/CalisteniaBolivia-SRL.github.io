@echo off
rem Túneles P2P de los grabadores Dahua (sin tocar los módems de las sucursales). PRUEBA: primero use probar-p2p.ps1.
rem Copie dh-p2p.exe a C:\camaras. El archivo C:\camaras\tuneles-p2p.txt lo arma el centro de mando
rem (Cámaras por sucursal -> sucursal en P2P): una línea «puerto serie» por sucursal. Tiene números de serie: no lo suba a internet.
rem Para que arranque solo: Windows + R, escriba shell:startup y pegue un acceso directo a este archivo.
rem El vigilante (vigilar-tunel.ps1) reinicia el túnel que se cuelga: dh-p2p no reintenta solo.
cd /d "%~dp0"
start "Vigilante P2P" /min powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%~dp0vigilar-tunel.ps1"
