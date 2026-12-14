@echo off
rem Registrar la huella de un cliente en esta computadora (busca por CI, teléfono o correo exacto).
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\huellero\huellero.ps1" -Registrar
pause
