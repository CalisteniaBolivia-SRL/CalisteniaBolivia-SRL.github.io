# App Android «Capitalcorp Equipo» (centro de mando + ubicación con la pantalla apagada)

Abre `https://calisteniabolivia-srl.github.io/dashboard/?app=equipo` dentro de la app (WebView) y agrega lo que un navegador
no puede: **seguir mandando la ubicación con la pantalla bloqueada o la app cerrada** mientras dura la jornada.
Sirve igual para Bolivia y Paraguay (el país lo dice la página).

- Paquete `com.capitalcorp.equipo`. Android 7 o más nuevo. Sin librerías externas: solo Android (armado sin Gradle).
- Cómo funciona: la página (jornada-global.js) llama a `window.CMApp.empezar(config)` cuando empieza o retoma la jornada, y a
  `CMApp.terminar()` al terminarla. La config lleva la sesión de Firebase de la persona (la misma de la web). El servicio
  `Jornada` (aviso fijo «Jornada en curso») lee el GPS y escribe `ub_vivo` / `py_ub_vivo` por la API REST de Firestore,
  con las mismas reglas que la web: supervisores cada 10 s si se mueven y cada 30 s quietos (más `ub_rec`), el resto cada
  2 minutos. Se corta al terminar en la página, a las 14 horas, al cambiar el día o al vencer la sesión del centro de mando.
- Al abrirla pide: ubicación, notificaciones y «sin restricción de batería» (para que el celular no corte el envío).
- Todo cambio de la página llega solo. Solo se rearma si cambia el comportamiento de la app: subir `versionCode` y
  `versionName` en `AndroidManifest.xml`, correr `armar.sh` y subir `dashboard/app/capitalcorp-equipo.apk`.
- No usar clases anónimas en el código (misma regla que `app-pantalla`).
- La clave de firma NO está en el repositorio: está en el Drive del director («Firma app Capitalcorp Equipo (NO COMPARTIR).zip», con su contraseña y un LEEME). Si se pierde, una versión nueva obliga a desinstalar y volver a instalar.
