/* Direcciones desde las que el centro de mando puede llamar a las funciones: la página de siempre (GitHub Pages) y su copia de respaldo
   en Firebase Hosting. ORIGEN_EXTRA es solo para pruebas. */
"use strict";
module.exports = ["https://calisteniabolivia-srl.github.io", "https://centro-de-comando-a57cf.web.app"].concat(process.env.ORIGEN_EXTRA ? [process.env.ORIGEN_EXTRA] : []);
