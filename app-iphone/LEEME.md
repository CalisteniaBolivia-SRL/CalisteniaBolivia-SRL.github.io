# App iPhone «Capitalcorp Equipo» (gemela de la de Android, `app-equipo/`)

El centro de mando dentro de la app (WKWebView) y la ubicación de la jornada con el celular bloqueado.
Mismo comportamiento que Android: la página llama a `window.CMApp.empezar(config)` / `terminar()` (jornada-global.js) y
la app escribe `ub_vivo` / `py_ub_vivo` (y `ub_rec` para supervisores) por la API REST de Firestore con la sesión de la persona.

- `Fuentes/Pantalla.swift`: WKWebView, puente `window.CMApp`, y `navigator.geolocation` / `navigator.permissions`
  servidos por la app (así la página no pregunta dos veces). Links de otros sitios se abren afuera.
- `Fuentes/Ubicacion.swift`: CoreLocation con modo de fondo `location` (marca azul arriba mientras dura la jornada), envíos
  supervisores cada 10–30 s / resto cada 2 min, corte a las 14 h, cambio de día o vencimiento de la sesión; si iOS cierra la
  app, un cambio de lugar grande la reabre y la jornada sigue (necesita permiso «Siempre»).
- `project.yml`: proyecto de Xcode con XcodeGen. Paquete `com.capitalcorp.equipo`, iOS 15 o más nuevo.
- `.github/workflows/app-iphone.yml` la compila en una Mac de GitHub en cada cambio (sin firmar).

## Publicar (pendiente)
Se distribuye por TestFlight (y después App Store «no listada»). Falta la cuenta de Apple Developer: la de Servisofts
(clave de API de App Store Connect con rol App Manager: archivo .p8, Key ID, Issuer ID) o una propia de la empresa.
Con eso se agrega al workflow el paso de firmar (`xcodebuild archive -allowProvisioningUpdates` con la clave de API) y subir.
La clave de API nunca va al repositorio.
