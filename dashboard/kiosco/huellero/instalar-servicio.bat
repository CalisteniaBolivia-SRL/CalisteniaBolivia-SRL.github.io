@echo off
rem Instala el huellero como servicio del sistema (arranca solo con Windows, carpeta de datos cerrada) y el pitido de la caja.
rem Abrir con clic derecho y "Ejecutar como administrador". Se hace UNA vez; despues reiniciar la computadora.
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\huellero\huellero.ps1" -Instalar
pause
