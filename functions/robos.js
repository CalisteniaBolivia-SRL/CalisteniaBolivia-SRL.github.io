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

const antesDe = (dia, n) => new Date(Date.parse(dia + "T12:00:00Z") - n * 864e5).toISOString().slice(0, 10);
/* Cajas de esos días y de los 30 anteriores al último (así se ve quién abre cajas de paso en muchas sucursales: la jefatura). Si el ERP no las da, null: la alerta sale igual. */
const cajasDe = (mcp, desde, hasta) => mcp.todas("listar_cajas", { desde: [antesDe(desde, 1), antesDe(hasta, 30)].sort()[0], hasta }, 4000).catch((e) => { console.error("robos: sin cajas", e && e.message); return null; });

/* Quién es la jefatura de ATC: asignada en Administración, por su rol del ERP o por cómo usa las cajas. Lo que no se pueda leer no corta nada. */
async function jefatura(base, pais, cajas) {
    const nada = () => null, py = pais === "paraguay";
    const [cfg, per] = await Promise.all([
        Promise.resolve().then(() => base.collection((py ? "py_" : "") + "com_config").doc("atc_jefa").get()).then((d) => (d.exists ? d.data() : null)).catch(nada),
        Promise.resolve().then(() => base.collection("rh_personal").get()).then((q) => q.docs.map((d) => ({ nombre: d.data().nombre, roles: d.data()[py ? "roles_py" : "roles_bo"] || [] }))).catch(nada)
    ]);
    return L.jefas(cfg, per, cajas);
}

/* Alertas ya guardadas: les agrega quién estaba en turno, sin volver a bajar las asistencias ni tocar estado y nota. */
async function turnos(pais, desde, hasta, deps) {
    if (pais !== "bolivia") return { alertas: 0 };
    const D = deps || {}, cajas = await cajasDe(D.mcp || require("./auto")._internos.clienteMcp(), desde, hasta);
    if (!cajas) throw new Error("El sistema no devolvió las cajas. Probá de nuevo en unos minutos.");
    const base = D.db || db(), jefas = await jefatura(base, pais, cajas), docs = (await base.collection("rob_alerta").where("dia", ">=", desde).where("dia", "<=", hasta).get()).docs.filter((x) => (x.data().pais || "bolivia") === pais);
    for (let i = 0; i < docs.length; i += 400) { const b = base.batch(); docs.slice(i, i + 400).forEach((x) => b.update(x.ref, { registros: L.conTurno(x.data(), cajas, jefas).registros })); await b.commit(); }
    const est = base.collection("rob_estado").doc(pais), dias = ((await est.get()).data() || {}).dias || {}, listo = {};
    L.dias(desde, hasta).forEach((d) => { if (dias[d]) listo[d] = { turnos: 2 }; });
    if (Object.keys(listo).length) await est.set({ dias: listo, jefatura: jefas }, { merge: true });
    return { alertas: docs.length };
}

/* Revisa los días pedidos (uno por uno: un día son unos 2.000 registros). Devuelve cuántas alertas encontró. */
async function escanear(pais, desde, hasta, deps) {
    if (pais !== "bolivia") throw Object.assign(new Error("Por ahora solo Bolivia tiene el detalle de asistencias por sucursal."), { codigo: "sin_datos" });
    const D = deps || {}, mcp = D.mcp || require("./auto")._internos.clienteMcp();
    const dias = L.dias(desde, hasta); let alertas = 0, registros = 0, jefas = null;
    for (const dia of dias) {
        const filas = await mcp.todas("detalle_asistencias", { desde: dia, hasta: dia }, 8000);
        registros += filas.length;
        let lista = L.alertasDelDia(filas, pais);
        const cajas = lista.length ? await cajasDe(mcp, dia, dia) : [];
        if (cajas && lista.length) { jefas = await jefatura(D.db || db(), pais, cajas); lista = lista.map((a) => L.conTurno(a, cajas, jefas)); }
        alertas += lista.length;
        if (D.guardar) { await D.guardar(dia, lista); continue; }
        /* Se guarda con «merge» y sin tocar estado ni nota: lo que Dirección ya marcó se conserva. */
        for (let i = 0; i < lista.length; i += 400) {
            const b = db().batch();
            lista.slice(i, i + 400).forEach((a) => b.set(db().collection("rob_alerta").doc(L.id(a)), Object.assign({}, a, { actualizado: admin.firestore.FieldValue.serverTimestamp() }), { merge: true }));
            await b.commit();
        }
        await db().collection("rob_estado").doc(pais).set({ dias: { [dia]: { alertas: lista.length, registros: filas.length, turnos: cajas ? 2 : false } }, ...(jefas ? { jefatura: jefas } : {}), ultimo_dia: dia, corrida: new Date().toISOString() }, { merge: true });
    }
    return { dias: dias.length, registros, alertas };
}

/* Dirección pide revisar un período desde la pantalla: entra por la función «auto» (acción robos_revisar), que ya confirma que es Dirección. */
exports.robosDiario = onSchedule({ schedule: "0 6 * * *", timeZone: "America/La_Paz", region: REGION, timeoutSeconds: 540, memory: "512MiB", retryCount: 1, maxInstances: 2 }, async () => {
    const ayer = hoyBolivia(Date.now() - 864e5), antes = hoyBolivia(Date.now() - 2 * 864e5);
    await escanear("bolivia", antes, ayer);
});
exports._internos = { escanear, turnos, hoyBolivia };
