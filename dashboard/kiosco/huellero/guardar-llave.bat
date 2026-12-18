@echo off
rem Guarda (cifrada) la llave de servicio de Servisofts. Se hace UNA vez. Abre una ventana donde la llave se PEGA (Ctrl+V o clic derecho > Pegar) y no se ve.
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\huellero\huellero.ps1" -GuardarLlave
pause
