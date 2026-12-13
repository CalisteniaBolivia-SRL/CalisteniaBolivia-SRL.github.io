@echo off
rem Túneles P2P de los grabadores Dahua (sin tocar los módems de las sucursales). PRUEBA: primero use probar-p2p.ps1.
rem Copie dh-p2p.exe a C:\camaras. El archivo C:\camaras\tuneles-p2p.txt lo arma el centro de mando
rem (Cámaras por sucursal -> sucursal en P2P): una línea «puerto serie» por sucursal. Tiene números de serie: no lo suba a internet.
rem Para que arranque solo: Windows + R, escriba shell:startup y pegue un acceso directo a este archivo.
cd /d C:\camaras
for /f "usebackq eol=# tokens=1,2" %%a in ("C:\camaras\tuneles-p2p.txt") do start "P2P %%a" /min dh-p2p.exe -p 127.0.0.1:%%a:554 %%b
