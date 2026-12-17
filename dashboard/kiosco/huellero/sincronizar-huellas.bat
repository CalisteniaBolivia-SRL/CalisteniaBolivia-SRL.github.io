@echo off
rem Trae ahora las huellas del sistema (Servisofts) y muestra cuantas llegaron. De fondo se hace solo cada 10 minutos.
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\huellero\huellero.ps1" -Sincronizar
pause
