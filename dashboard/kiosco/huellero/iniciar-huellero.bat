@echo off
rem Huellero sin molinete SIN servicio instalado: arranca el programa de fondo, sin ventanas. Con instalar-servicio.bat ya no hace falta (arranca solo con Windows).
powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "C:\huellero\huellero.ps1"
