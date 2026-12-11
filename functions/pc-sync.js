/* Computadoras: recibe de cada vuelta del servidor de control remoto (MeshCentral) la lista de equipos registrados
   y la guarda en Firestore (pc_nodos/mesh). Solo nombre, grupo y último contacto: nada de datos de personas.
   Se autentica con un token que solo conoce el servidor; acá se guarda únicamente su huella (PC_TOKEN_SHA256). */
const { onRequest } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const crypto = require("crypto");
if (!admin.apps.length) admin.initializeApp();
const iguales = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const txt = (s, n) => String(s == null ? "" : s).slice(0, n);

exports.pcSync = onRequest({ region: "southamerica-east1", maxInstances: 2, timeoutSeconds: 30, memory: "256MiB", cors: false }, async (req, res) => {
    if (req.method !== "POST") { res.status(405).json({ ok: false }); return; }
    const esperado = String(process.env.PC_TOKEN_SHA256 || "");
    const token = String(req.get("x-pc-token") || "");
    const huella = crypto.createHash("sha256").update(token).digest("hex");
    if (!esperado || !token || !iguales(huella, esperado)) { res.status(401).json({ ok: false }); return; }
    const lista = Array.isArray(req.body && req.body.equipos) ? req.body.equipos : [];
    const equipos = lista.slice(0, 200).map((e) => ({
        nodeid: txt(e.nodeid, 120).replace(/[^A-Za-z0-9$@%_\-]/g, ""),
        nombre: txt(e.nombre, 80), grupo: txt(e.grupo, 60), visto: txt(e.visto, 40), enlinea: e.enlinea === true
    })).filter((e) => e.nodeid);
    await admin.firestore().collection("pc_nodos").doc("mesh").set({ equipos, actualizado: new Date().toISOString() });
    res.json({ ok: true, equipos: equipos.length });
});
