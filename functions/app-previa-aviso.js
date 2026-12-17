/* Aviso al teléfono de Dirección cuando se publica una versión nueva en la «Vista previa de la app».
   Cada 10 minutos mira ../app-prueba/version.json del sitio; si cambió el identificador de la versión, guarda el nuevo
   y avisa (mismo mecanismo de Automatizaciones: llega a quien tocó «Recibir avisos en este teléfono»). Bolivia y Paraguay. */
const admin = require("firebase-admin");
const { onSchedule } = require("firebase-functions/v2/scheduler");
if (!admin.apps.length) admin.initializeApp();
const URL_VERSION = "https://calisteniabolivia-srl.github.io/app-prueba/version.json";

async function revisar(deps) {
    const D = deps || {};
    const r = await (D.traer || fetch)(URL_VERSION + "?t=" + Date.now(), { signal: AbortSignal.timeout(20000) });
    if (!r.ok) return { cambio: false, motivo: "sin_version" };
    const v = await r.json();
    if (!v || !/^[a-f0-9]{6,40}$/.test(String(v.commit || ""))) return { cambio: false, motivo: "sin_version" };
    const ref = D.estado || admin.firestore().collection("app_previa").doc("estado");
    const ant = await ref.get(), antes = ant.exists ? ant.data() : null;
    if (antes && antes.commit === v.commit) return { cambio: false };
    await ref.set({ commit: v.commit, version: String(v.version || "").slice(0, 20), fecha: String(v.fecha || "").slice(0, 40), mensaje: String(v.mensaje || "").slice(0, 300), visto: new Date().toISOString() });
    if (!antes) return { cambio: false, motivo: "primera_vez" };   /* la primera corrida solo toma nota: no avisa de algo viejo */
    const avisar = D.avisar || require("./auto")._internos.avisar;
    const cuerpo = String(v.mensaje || "Hay una versión nueva para revisar.").slice(0, 300);
    let enviados = 0;
    for (const pais of ["bolivia", "paraguay"]) enviados += (await avisar(pais, "app", "La app se actualizó · " + (v.version || ""), cuerpo, "app-prueba.html")) || 0;
    return { cambio: true, commit: v.commit, enviados };
}
exports.appPreviaAviso = onSchedule({ schedule: "*/10 * * * *", timeZone: "America/La_Paz", region: "southamerica-east1", timeoutSeconds: 60, memory: "256MiB", retryCount: 0, maxInstances: 2 }, async () => { await revisar(); });
exports._internos = { revisar };
