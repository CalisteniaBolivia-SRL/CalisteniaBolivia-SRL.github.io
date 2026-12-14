@echo off
rem Huellero sin molinete: arranca el programa de fondo, sin ventanas. Pegue un acceso directo de este archivo en shell:startup (Windows + R) para que arranque solo al prender la computadora.
powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "C:\huellero\huellero.ps1"
