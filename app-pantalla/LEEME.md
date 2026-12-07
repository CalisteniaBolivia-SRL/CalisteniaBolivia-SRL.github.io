# App Android TV «Pantalla Calistenia»

La tele prende y abre sola `https://calisteniabolivia-srl.github.io/dashboard/pantalla.html` a pantalla completa.
Sirve igual para Bolivia y Paraguay: el país y el código se eligen una vez en la tele y quedan guardados.

- Paquete `bo.calistenia.pantalla`. Android 5 o más nuevo (Android TV, Google TV, TV Box, Fire TV).
- Qué hace: arranca al prender (`Arranque`), vuelve al frente cuando la tele sale del reposo (`Guardia` + `Oyente`),
  no deja salir con «Atrás», no navega a otros sitios (`Cliente`) y reintenta sola si no hay internet.
  En un TV Box se puede elegir como pantalla de inicio (botón Home).
- Todo cambio de contenido o de la página llega solo. Solo se rearma la app si cambia el nombre, el ícono o el
  comportamiento de arranque: subir `versionCode` en `AndroidManifest.xml` y correr `armar.sh`.
- No usar clases anónimas en el código: la versión de `d8` que se usa falla con ellas.
- La clave de firma NO está en el repositorio. Va en Secret Manager del proyecto `centro-de-comando-a57cf`
  (`TV_FIRMA_JKS` = .jks en base64, `TV_FIRMA_CLAVE` = contraseña). Si se pierde, una versión nueva obliga a
  desinstalar y volver a instalar en cada tele (el código de la pantalla se vuelve a escribir).
- En Android 10 o más nuevo, abrirse sola necesita el permiso «Mostrar sobre otras apps». La app lo pide la primera
  vez; si la tele no muestra esa pantalla: `adb shell appops set bo.calistenia.pantalla SYSTEM_ALERT_WINDOW allow`.
