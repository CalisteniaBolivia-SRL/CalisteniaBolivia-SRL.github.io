@echo off
rem Guarda (cifrada) la llave de servicio que dicta Servisofts por llamada o en persona. Se hace UNA vez. La llave no se ve mientras se escribe.
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\huellero\huellero.ps1" -GuardarLlave
pause
