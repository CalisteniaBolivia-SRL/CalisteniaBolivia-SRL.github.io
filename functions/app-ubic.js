/* Estudio de mercado: la app de clientes manda, con permiso de la persona, su zona aproximada (una vez al día).
   Llega sin nombre ni datos personales: un id de instalación, la zona redondeada a ~1 km y el tipo de celular.
   Acá se guarda solo la huella del id (no el id), la zona y el día, en app_ubic. Solo Dirección lo lee (firestore.rules). */
const { onRequest } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const crypto = require("crypto");
if (!admin.apps.length) admin.initializeApp();

const num = (n) => (typeof n === "number" && isFinite(n) ? n : null);
const dentro = (lat, lon, c) => lat >= c.s && lat <= c.n && lon >= c.o && lon <= c.e;
const BOL = { s: -22.95, n: -9.6, o: -69.7, e: -57.4 }, PAR = { s: -27.65, n: -19.25, o: -62.75, e: -54.2 };

exports.appUbic = onRequest({ region: "southamerica-east1", maxInstances: 3, timeoutSeconds: 20, memory: "256MiB", cors: false }, async (req, res) => {
    if (req.method !== "POST") { res.status(405).json({ ok: false }); return; }
    const b = req.body || {};
    const id = typeof b.id === "string" ? b.id.trim() : "";
    const lat = num(b.lat), lon = num(b.lon);
    if (id.length < 8 || id.length > 120 || lat === null || lon === null) { res.status(400).json({ ok: false }); return; }
    if (b.ev === true) {
        /* Eventos mientras la app está abierta (mapa de calor y recorridos entre zonas). El identificador cambia cada día:
           se puede ver por dónde se movió un celular en el día, pero no seguirlo de un día a otro. */
        const e3 = (n) => Math.round(n * 1000) / 1000, a = e3(lat), o = e3(lon);
        const bolivia = dentro(a, o, BOL), paraguay = dentro(a, o, PAR);
        const pa = bolivia && paraguay ? "frontera" : bolivia ? "bolivia" : paraguay ? "paraguay" : "otro";
        const ahora = Date.now(), loc = new Date(ahora - 4 * 3600 * 1000), d = loc.toISOString().slice(0, 10);
        const h = crypto.createHash("sha256").update("app-ubic-ev:" + id + ":" + d).digest("hex").slice(0, 24);
        const cubo = Math.floor(ahora / 120000);   /* a lo sumo un registro cada 2 minutos por celular */
        const pl = ["android", "ios"].indexOf(String(b.plataforma)) >= 0 ? String(b.plataforma) : "otro";
        await admin.firestore().collection("app_ubic_ev").doc(h + "_" + cubo).set({ idh: h, dia: d, hora: loc.getUTCHours(), lat: a, lon: o, pais: pa, plataforma: pl, ts: admin.firestore.FieldValue.serverTimestamp() });
        res.json({ ok: true }); return;
    }
    const la = Math.round(lat * 100) / 100, lo = Math.round(lon * 100) / 100;   /* otra vez ~1 km, por si el celular mandó más */
    const enB = dentro(la, lo, BOL), enP = dentro(la, lo, PAR);
    const pais = enB && enP ? "frontera" : enB ? "bolivia" : enP ? "paraguay" : "otro";
    const plataforma = ["android", "ios"].indexOf(String(b.plataforma)) >= 0 ? String(b.plataforma) : "otro";
    const dia = new Date(Date.now() - 4 * 3600 * 1000).toISOString().slice(0, 10);   /* día de Bolivia/Paraguay (UTC-4) */
    const huella = crypto.createHash("sha256").update("app-ubic:" + id).digest("hex").slice(0, 24);
    await admin.firestore().collection("app_ubic").doc(huella + "_" + dia).set({ idh: huella, dia, lat: la, lon: lo, pais, plataforma, ts: admin.firestore.FieldValue.serverTimestamp() });
    res.json({ ok: true });
});
