@echo off
rem Vuelve atras la instalacion del servicio: quita las tareas y abre la carpeta de datos. Clic derecho y "Ejecutar como administrador".
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\huellero\huellero.ps1" -Desinstalar
pause
