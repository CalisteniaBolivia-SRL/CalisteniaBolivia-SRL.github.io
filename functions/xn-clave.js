/* Extreme Nutrition · cambiar la contraseña de otra persona (Configuración → Usuarios).
   Solo lo puede hacer una cuenta de Administración de Extreme (o Dirección General). La clave nueva viaja una sola vez por
   HTTPS, no se guarda en ningún lado. Usa el Admin SDK de Firebase, que el navegador no puede usar. */
const { onRequest } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
if (!admin.apps.length) admin.initializeApp();

const DUENO = "8f44fa04-0d56-453d-98a9-7af3fc13862d";
const ORIGENES = [/^https:\/\/capitalcorp-holdings\.github\.io$/, /^https:\/\/calisteniabolivia-srl\.github\.io$/, "http://localhost:5000"];

exports.xnClave = onRequest({ region: "southamerica-east1", cors: ORIGENES, maxInstances: 2, timeoutSeconds: 30, memory: "256MiB" }, async (req, res) => {
    if (req.method !== "POST") { res.status(405).json({ error: "Solo POST." }); return; }
    const m = /^Bearer (.+)$/.exec(String(req.headers.authorization || ""));
    if (!m) { res.status(401).json({ error: "Falta la sesión." }); return; }
    let t;
    try { t = await admin.auth().verifyIdToken(m[1]); } catch (e) { res.status(401).json({ error: "Sesión no válida. Volvé a entrar." }); return; }
    const yo = String(t.email || "").toLowerCase();
    try {
        const fichaYo = yo ? await admin.firestore().collection("xn_usuario").doc(yo).get() : null;
        const esAdmin = t.uid === DUENO || (fichaYo && fichaYo.exists && fichaYo.data().activo !== false && fichaYo.data().rol === "admin");
        if (!esAdmin) { res.status(403).json({ error: "Solo Administración puede cambiar contraseñas." }); return; }
        const email = String((req.body && req.body.email) || "").trim().toLowerCase();
        const clave = String((req.body && req.body.password) || "");
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120) { res.status(400).json({ error: "Correo no válido." }); return; }
        if (clave.length < 6 || clave.length > 128) { res.status(400).json({ error: "La contraseña necesita entre 6 y 128 caracteres." }); return; }
        let u;
        try { u = await admin.auth().getUserByEmail(email); } catch (e) { res.status(404).json({ error: "Esa persona todavía no tiene cuenta: creala primero." }); return; }
        if (u.uid === DUENO && t.uid !== DUENO) { res.status(403).json({ error: "La contraseña de Dirección General solo la cambia Dirección General." }); return; }
        await admin.auth().updateUser(u.uid, { password: clave });
        res.json({ ok: true });
    } catch (e) {
        console.warn("xnClave:", e.message);
        res.status(500).json({ error: "No se pudo cambiar la contraseña. Probá de nuevo." });
    }
});
