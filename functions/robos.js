/* =====================================================================================================
   Alertas de posibles robos (solo Dirección). Bolivia; Paraguay queda con aviso (una sola sucursal y sin detalle de asistencias).
   Todos los días a las 6:00 revisa las asistencias de AYER y ANTEAYER (con la conexión del servidor a Calistenia,
   la de Automatizaciones) y guarda las alertas en rob_alerta. Dirección puede pedir que revise un período anterior
   (función «auto», acción robos_revisar).
   Lo que la persona marca en la pantalla (estado, nota) no se pisa al volver a revisar el mismo día.
   ===================================================================================================== */
const admin = require("firebase-admin");
const { onSchedule } = require("firebase-functions/v2/scheduler");
if (!admin.apps.length) admin.initializeApp();
const L = require("./robos-logica");

const REGION = "southamerica-east1";
const db = () => admin.firestore();
const hoyBolivia = (ms) => new Date((ms || Date.now()) - 4 * 3600000).toISOString().slice(0, 10);

/* Revisa los días pedidos (uno por uno: un día son unos 2.000 registros). Devuelve cuántas alertas encontró. */
async function escanear(pais, desde, hasta, deps) {
    if (pais !== "bolivia") throw Object.assign(new Error("Por ahora solo Bolivia tiene el detalle de asistencias por sucursal."), { codigo: "sin_datos" });
    const D = deps || {}, mcp = D.mcp || require("./auto")._internos.clienteMcp();
    const dias = L.dias(desde, hasta); let alertas = 0, registros = 0;
    for (const dia of dias) {
        const filas = await mcp.todas("detalle_asistencias", { desde: dia, hasta: dia }, 8000);
        registros += filas.length;
        const lista = L.alertasDelDia(filas, pais);
        alertas += lista.length;
        if (D.guardar) { await D.guardar(dia, lista); continue; }
        /* Se guarda con «merge» y sin tocar estado ni nota: lo que Dirección ya marcó se conserva. */
        for (let i = 0; i < lista.length; i += 400) {
            const b = db().batch();
            lista.slice(i, i + 400).forEach((a) => b.set(db().collection("rob_alerta").doc(L.id(a)), Object.assign({}, a, { actualizado: admin.firestore.FieldValue.serverTimestamp() }), { merge: true }));
            await b.commit();
        }
        await db().collection("rob_estado").doc(pais).set({ dias: { [dia]: { alertas: lista.length, registros: filas.length } }, ultimo_dia: dia, corrida: new Date().toISOString() }, { merge: true });
    }
    return { dias: dias.length, registros, alertas };
}

/* Dirección pide revisar un período desde la pantalla: entra por la función «auto» (acción robos_revisar), que ya confirma que es Dirección. */
exports.robosDiario = onSchedule({ schedule: "0 6 * * *", timeZone: "America/La_Paz", region: REGION, timeoutSeconds: 540, memory: "512MiB", retryCount: 1, maxInstances: 2 }, async () => {
    const ayer = hoyBolivia(Date.now() - 864e5), antes = hoyBolivia(Date.now() - 2 * 864e5);
    await escanear("bolivia", antes, ayer);
});
exports._internos = { escanear, hoyBolivia };
