/* Hybrid y Xtreme: recibe los totales que empuja la computadora de Hybrid (agente-hybrid/) y los guarda en Firestore.
   Solo totales por mes, por día y saldo por cobrar: nunca nombres de clientes. Se autentica con un token que solo conoce
   esa computadora; acá se guarda únicamente su huella (HX_TOKEN_SHA256). Los datos los lee solo Dirección General (reglas). */
const { onRequest } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const crypto = require("crypto");
if (!admin.apps.length) admin.initializeApp();

const llano = (s) => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const slug = (s) => llano(s).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
const empresaDe = (s) => (/xtrem|xptrem|paragu/.test(llano(s)) ? "xtreme" : "hybrid");
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n * 100) / 100 : null; };
const iguales = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/* Valida y arma los documentos. Devuelve { mensual:[], diario:[], saldos:{}, errores:[] }. */
function armar(cuerpo) {
    const o = { mensual: [], diario: [], saldos: {}, errores: [] };
    const suc = (x) => { const s = String(x || "").trim().slice(0, 40); return s || null; };
    (Array.isArray(cuerpo.meses) ? cuerpo.meses : []).slice(0, 400).forEach((m, i) => {
        const s = suc(m.sucursal), ing = num(m.ingresos), egr = num(m.egresos == null ? 0 : m.egresos);
        if (!s || !/^\d{4}-\d{2}$/.test(m.mes || "") || ing == null || egr == null) { o.errores.push("meses[" + i + "]"); return; }
        o.mensual.push({ id: m.mes + "_" + slug(s), data: { mes: m.mes, sucursal: s, empresa: empresaDe(s), ingresos: ing, egresos: egr } });
    });
    (Array.isArray(cuerpo.dias) ? cuerpo.dias : []).slice(0, 400).forEach((d, i) => {
        const s = suc(d.sucursal), ing = num(d.ingresos), egr = num(d.egresos == null ? 0 : d.egresos);
        if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(d.fecha || "") || ing == null || egr == null) { o.errores.push("dias[" + i + "]"); return; }
        o.diario.push({ id: d.fecha + "_" + slug(s), data: { fecha: d.fecha, sucursal: s, empresa: empresaDe(s), ingresos: ing, egresos: egr, ventas: Math.max(0, Math.floor(Number(d.ventas) || 0)) } });
    });
    const sd = cuerpo.saldos && typeof cuerpo.saldos === "object" ? cuerpo.saldos : {};
    Object.keys(sd).slice(0, 10).forEach((k) => { const v = num(sd[k]); if (v != null) o.saldos[suc(k) || "?"] = v; });
    return o;
}

/* Detalle completo de un mes (v2 del agente): filas de ventas o movimientos tal como las exporta Xperto. Lleva nombres
   de clientes: se guarda en hy_xperto, que solo lee Dirección General. Cada fila va como texto JSON (Firestore no
   admite listas dentro de listas). Devuelve { id, data } o { error }. */
function armarDetalle(d) {
    if (!d || typeof d !== "object") return { error: "detalle vacío" };
    const tipo = d.tipo === "ventas" || d.tipo === "transacciones" ? d.tipo : null;
    const s = String(d.sucursal || "").trim().slice(0, 40), mes = String(d.mes || "");
    const parte = Math.floor(Number(d.parte) || 0), partes = Math.floor(Number(d.partes) || 1);
    if (!tipo || !s || !/^\d{4}-\d{2}$/.test(mes) || parte < 0 || parte > 50 || partes < 1 || partes > 51 || parte >= partes) return { error: "detalle inválido" };
    if (!Array.isArray(d.filas) || d.filas.length > 2000) return { error: "filas inválidas" };
    const celda = (x) => String(x == null ? "" : x).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 200);
    const cabecera = (Array.isArray(d.cabecera) ? d.cabecera : []).slice(0, 60).map(celda);
    const filas = d.filas.filter(Array.isArray).map((f) => JSON.stringify(f.slice(0, 60).map(celda)));
    const peso = filas.reduce((n, f) => n + f.length, 0);
    if (peso > 900000) return { error: "parte demasiado grande (" + peso + " bytes): mandar menos filas por parte" };
    return { id: tipo + "_" + slug(s) + "_" + mes + "_p" + parte, data: { tipo, sucursal: s, empresa: empresaDe(s), mes, parte, partes, cabecera, filas, n: filas.length } };
}

exports.hxIngesta = onRequest({ region: "southamerica-east1", maxInstances: 3, timeoutSeconds: 120, memory: "256MiB", cors: false }, async (req, res) => {
    if (req.method !== "POST") { res.status(405).json({ ok: false, error: "Método no permitido" }); return; }
    const esperado = String(process.env.HX_TOKEN_SHA256 || "");
    const token = String(req.get("x-hx-token") || "");
    const huella = crypto.createHash("sha256").update(token).digest("hex");
    if (!esperado || !token || !iguales(huella, esperado)) { res.status(401).json({ ok: false, error: "Token inválido" }); return; }
    const c = typeof req.body === "object" && req.body ? req.body : {};
    if (c.detalle) {
        const x = armarDetalle(c.detalle);
        if (x.error) { res.status(400).json({ ok: false, error: x.error }); return; }
        const db = admin.firestore(), col = db.collection("hy_xperto");
        await col.doc(x.id).set(Object.assign({}, x.data, { fecha_carga: new Date().toISOString(), version: String(req.get("x-hx-version") || "").slice(0, 10) }));
        /* Si el mes ahora tiene menos partes, se borran las que sobran. */
        for (let p = x.data.partes; p < x.data.partes + 5; p++) await col.doc(x.id.replace(/_p\d+$/, "_p" + p)).delete();
        res.json({ ok: true, detalle: x.id, filas: x.data.n });
        return;
    }
    const o = armar(c);
    if (o.errores.length) { res.status(400).json({ ok: false, error: "Datos inválidos: " + o.errores.slice(0, 5).join(", ") }); return; }
    const db = admin.firestore(), ahora = new Date().toISOString();
    const lista = o.mensual.map((x) => ["hx_mensual", x]).concat(o.diario.map((x) => ["hx_diario", x]));
    for (let i = 0; i < lista.length; i += 400) {
        const b = db.batch();
        lista.slice(i, i + 400).forEach((p) => b.set(db.collection(p[0]).doc(p[1].id), Object.assign({}, p[1].data, { fecha_carga: ahora, por: "agente" }), { merge: false }));
        await b.commit();
    }
    const ultimo = o.mensual.reduce((m, x) => (x.data.mes > m ? x.data.mes : m), "");
    const est = { fecha: ahora, por: "agente", filas: o.mensual.length, dias: o.diario.length, datos_hasta: String(c.datos_hasta || "").slice(0, 10) };
    if (ultimo) est.ultimo_mes = ultimo;
    if (Object.keys(o.saldos).length) est.saldos = o.saldos;
    await db.collection("hx_estado").doc("ultimo").set(est, { merge: true });
    res.json({ ok: true, meses: o.mensual.length, dias: o.diario.length });
});
exports._armar = armar;
exports._armarDetalle = armarDetalle;
