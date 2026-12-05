/* =====================================================================================================
   Avisos del centro de mando al teléfono (Firebase Cloud Messaging). Lo registra Automatizaciones → «Recibir
   avisos en este equipo». Con la pantalla cerrada, el aviso lo muestra el navegador; al tocarlo abre el
   centro de mando en la sección del aviso. No guarda nada.
   ===================================================================================================== */
self.window = self;   // firebase-config.js deja la configuración en window
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js", "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js", "firebase-config.js?v=2");
firebase.initializeApp(self.CM_FIREBASE_CONFIG);
firebase.messaging();
/* El aviso de prueba (lo muestra la pantalla, no Firebase): al tocarlo abre Automatizaciones. */
self.addEventListener("notificationclick", function (e) {
    if (e.notification && e.notification.tag === "prueba") { e.notification.close(); e.waitUntil(clients.openWindow("automatizaciones.html")); }
});
