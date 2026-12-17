/* =====================================================================================================
   Pagos y compromisos (Contabilidad · Bolivia y Paraguay, el mismo código).
   1. Lee los archivos de detalle del «Punto de equilibrio» (el enlace sale de (py_)pe_config/archivos) y la
      planilla de préstamos, y deja la lista de compromisos en (py_)pago_compromiso/actual.
   2. Cada mañana avisa al teléfono lo que vence hoy; los lunes, la semana (pagosAviso).
   3. Cuando Administración registra un pago, lo anota en la planilla de Google Sheets en la fila del mes
      (Importe Pagado, Estado, Fecha Pago y color), sin tocar fórmulas ni resúmenes, y guarda el registro en
      (py_)pago_registro: qué celdas cambió, cuánto había antes y quién lo hizo.
   El servidor entra a las planillas con su propia cuenta de Google: para escribir, cada archivo de detalle tiene
   que estar compartido con esa cuenta como Editor. Para leer alcanza con «cualquiera con el enlace».
   La planilla de préstamos solo se lee (calcula todo con fórmulas y no tiene dónde anotar pagos): sus pagos
   quedan en el registro del centro de mando.
   ===================================================================================================== */
"use strict";
const admin = require("firebase-admin");
const { onRequest } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
if (!admin.apps.length) admin.initializeApp();
const L = require("./pagos-logica");

const REGION = "southamerica-east1";
const ORIGENES = ["https://calisteniabolivia-srl.github.io"].concat(process.env.ORIGEN_EXTRA ? [process.env.ORIGEN_EXTRA] : []);
const API = process.env.SHEETS_BASE || "https://sheets.googleapis.com/v4/spreadsheets/";   // en pruebas: una API simulada
const PAISES = { bolivia: { pre: "", mon: "Bs", tz: "America/La_Paz" }, paraguay: { pre: "py_", mon: "Gs", tz: "America/Asuncion" } };
const SITIO = "https://calisteniabolivia-srl.github.io/dashboard/";
const RANGO = "A1:AD130", PUEDEN = ["direccion", "administracion", "contabilidad"];

const db = () => admin.firestore();
const col = (pais, n) => db().collection(PAISES[pais].pre + n);
const idDe = (u) => { const m = /\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/.exec(String(u || "")); return m ? m[1] : null; };
const hoyEn = (tz) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const rng = (titulo, r) => "'" + String(titulo).replace(/'/g, "''") + "'!" + r;

/* ---------- Google Sheets con la cuenta del servidor ---------- */
let _auth = null;
function auth() { if (!_auth) { const { GoogleAuth } = require("google-auth-library"); _auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/spreadsheets"] }); } return _auth; }
async function cuentaServidor() { if (process.env.SHEETS_BASE) return "servidor@prueba"; try { return (await auth().getCredentials()).client_email || ""; } catch (e) { return ""; } }
async function sheets(ruta, metodo, cuerpo) {
    const h = { "Content-Type": "application/json" };
    if (!process.env.SHEETS_BASE) h.Authorization = "Bearer " + (await auth().getAccessToken());
    const r = await fetch(API + ruta, { method: metodo || "GET", headers: h, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    if (!r.ok) { let m = ""; try { m = ((await r.json()).error || {}).message || ""; } catch (e) {} throw Object.assign(new Error(m || "Google Sheets respondió " + r.status), { status: r.status }); }
    return r.json();
}
async function hojasDe(id) { return ((await sheets(id + "?fields=sheets.properties(sheetId,title,hidden)")).sheets || []).map((s) => s.properties); }
async function valores(id, titulos, rango, modo) {
    if (!titulos.length) return [];
    const q = titulos.map((t) => "ranges=" + encodeURIComponent(rng(t, rango))).join("&") + "&valueRenderOption=" + modo + "&dateTimeRenderOption=SERIAL_NUMBER";
    return ((await sheets(id + "/values:batchGet?" + q)).valueRanges || []).map((v) => v.values || []);
}
async function leerArchivo(id, soloHoja) {
    const props = await hojasDe(id), usar = props.filter((p) => !soloHoja || p.title === soloHoja || /^lista/i.test(p.title.trim()));
    const t = usar.map((p) => p.title), v = await valores(id, t, RANGO, "UNFORMATTED_VALUE"), f = await valores(id, t, RANGO, "FORMULA");
    return usar.map((p, i) => ({ titulo: p.title, hojaId: p.sheetId, valores: v[i] || [], formulas: f[i] || [] }));
}
function csv(t) {
    const filas = []; let fila = [], c = "", q = false;
    for (let i = 0; i < t.length; i++) { const ch = t[i];
        if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
        else if (ch === '"') q = true; else if (ch === ",") { fila.push(c); c = ""; } else if (ch === "\n") { fila.push(c); filas.push(fila); fila = []; c = ""; } else if (ch !== "\r") c += ch; }
    if (c || fila.length) { fila.push(c); filas.push(fila); }
    return filas;
}
function motivo(e, cuenta) {
    if (e.status === 403) return "sin permiso" + (cuenta ? " (compartilo con " + cuenta + ")" : "");
    if (e.status === 404) return "no existe o no está compartido";
    if (/not supported for this document/i.test(e.message)) return "es un Excel (.xlsx): hay que guardarlo como Hoja de cálculo de Google";
    return String(e.message || e).slice(0, 140);
}

/* ---------- 1. Leer todo y guardar la lista ---------- */
async function leer(pais) {
    const P = PAISES[pais], hoy = hoyEn(P.tz), errores = [], cuenta = await cuentaServidor();
    const cfg = ((await col(pais, "pe_config").doc("archivos").get()).data()) || {}, idPE = idDe(cfg.equilibrio);
    let lista = [], archivos = [];
    const anexos = [];
    if (!idPE) errores.push("Falta enlazar la planilla de punto de equilibrio (Puntos de equilibrio → Archivos).");
    else {
        try {
            const tabs = (await hojasDe(idPE)).filter((p) => /^\d+\./.test(p.title)).map((p) => p.title), cab = await valores(idPE, tabs, "A1:P12", "FORMULA"), vistos = {}, pend = [];
            /* de cada pestaña: el archivo de donde trae los datos (IMPORTRANGE) y los anexos por área («Link Oficina»…) */
            tabs.forEach((t, i) => { const a = L.archivosDeTab(cab[i], idPE), rubro = t.replace(/^\d+\.\s*/, "");
                if (a.principal && !vistos[a.principal]) { vistos[a.principal] = 1; archivos.push({ id: a.principal, rubro: rubro }); }
                a.anexos.forEach((x) => pend.push({ id: x.id, rubro: rubro + " · " + x.nombre, anexo: true })); });
            pend.forEach((x) => { if (!vistos[x.id]) { vistos[x.id] = 1; anexos.push(x); } });
        } catch (e) { errores.push("Punto de equilibrio: " + motivo(e, cuenta) + "."); }
        for (const a of archivos) {
            try { lista = lista.concat(L.compromisosDetalle({ id: a.id, rubro: a.rubro, hojas: await leerArchivo(a.id) }, hoy)); a.ok = true; }
            catch (e) { a.ok = false; errores.push(a.rubro + ": " + motivo(e, cuenta) + "."); }
        }
        /* anexos (detalle por área): solo se comprueba que se puedan abrir; sus importes ya están en el archivo principal */
        for (const a of anexos) {
            try { a.hojas = (await hojasDe(a.id)).length; a.ok = true; }
            catch (e) { a.ok = false; errores.push(a.rubro + ": " + motivo(e, cuenta) + "."); }
        }
    }
    const idCr = idDe(cfg.crowdfunding);
    if (idCr) {
        try {
            const r = await fetch((process.env.GVIZ_BASE || "https://docs.google.com/spreadsheets/d/") + idCr + "/gviz/tq?tqx=out:csv"), t = await r.text();
            if (!r.ok || /^\s*<(!doctype|html)/i.test(t)) throw new Error("no está compartida con «cualquiera con el enlace»");
            lista = lista.concat(L.compromisosPrestamos(csv(t), hoy, idCr));
        } catch (e) { errores.push("Préstamos: " + String(e.message).slice(0, 140) + "."); }
    }
    lista.sort((a, b) => (a.vence < b.vence ? -1 : a.vence > b.vence ? 1 : 0));
    const doc = { fecha: new Date().toISOString(), hoy: hoy, lista: lista.map(limpio), errores: errores, cuenta: cuenta, archivos: archivos.concat(anexos).map((a) => (a.anexo ? { rubro: a.rubro, ok: !!a.ok, anexo: true } : { rubro: a.rubro, ok: !!a.ok })) };
    await col(pais, "pago_compromiso").doc("actual").set(doc);
    return doc;
}
function limpio(o) { const r = {}; Object.keys(o).forEach((k) => { if (o[k] != null) r[k] = o[k]; }); return r; }

/* ---------- 3. Registrar un pago y anotarlo en la planilla ---------- */
async function pagar(pais, b, t) {
    const ref = col(pais, "pago_compromiso").doc("actual"), act = ((await ref.get()).data()) || {}, x = (act.lista || []).filter((c) => c.id === b.id)[0];
    if (!x) return { status: 404, cuerpo: { error: "No encuentro ese compromiso. Volvé a leer las planillas." } };
    const reg = { fecha: new Date().toISOString(), por: t.nombre || t.uid, uid: t.uid, compromiso: x.id, origen: x.origen, rubro: x.rubro, concepto: x.concepto, mes: x.mesTxt || "", anio: x.anio || 0, vence: x.vence,
        monto: L.r2(b.monto), moneda: x.moneda, fechaPago: String(b.fecha || ""), nota: String(b.nota || "").slice(0, 300), antes: { debe: x.debe, pagado: x.pagado || 0, estado: x.estado } };
    if (!(reg.monto > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(reg.fechaPago)) return { status: 400, cuerpo: { error: "Falta el monto o la fecha del pago." } };
    let queda, estado;
    if (x.origen !== "pe") {
        /* préstamos: la planilla no tiene dónde anotarlo; queda en el registro y se descuenta de la lista */
        if (reg.monto - x.saldo > 0.005) return { status: 400, cuerpo: { error: "El pago supera lo que se debe." } };
        queda = L.r2(x.saldo - reg.monto); estado = queda <= 0.005 ? "pagado" : "pendiente"; reg.planilla = false;
    } else {
        const hojas = await leerArchivo(x.archivo, x.hoja), h = hojas.filter((s) => s.titulo === x.hoja)[0];
        if (!h) return { status: 409, cuerpo: { error: "La hoja «" + x.hoja + "» ya no está en la planilla. Volvé a leer." } };
        let q = null, cuadro = null;
        L.cuadros(h.valores, h.formulas).forEach((c) => { if (c.cols.estado !== x.cols.estado) return; c.filas.forEach((f) => { if (f.fila === x.fila) { q = Object.assign({ cols: c.cols }, f); cuadro = c; } }); });
        if (!q) return { status: 409, cuerpo: { error: "La planilla cambió de forma en esa hoja. Volvé a leer." } };
        const plan = L.planPago(q, { debe: x.debe, pagado: x.pagado || 0, mesTxt: x.mesTxt }, { monto: reg.monto, fecha: reg.fechaPago, importeReal: b.importeReal }, L.textosEstado(hojas));
        if (!plan.ok) return { status: plan.cambio ? 409 : 400, cuerpo: { error: plan.error } };
        /* formato de fecha: el que ya usa esa columna en la planilla */
        let patron = null; const cf = plan.celdas.filter((c) => c.que === "fecha")[0];
        if (cf) {
            const g = await sheets(x.archivo + "?ranges=" + encodeURIComponent(rng(x.hoja, L.a1(cf.col, cuadro.filas[0].fila) + ":" + L.a1(cf.col, cuadro.filas[cuadro.filas.length - 1].fila))) + "&fields=sheets.data.rowData.values.userEnteredFormat.numberFormat");
            const fs = ((((g.sheets || [])[0] || {}).data || [])[0] || {}).rowData || [], de = (i) => ((((fs[i] || {}).values || [])[0] || {}).userEnteredFormat || {}).numberFormat;
            const propio = de(cf.fila - cuadro.filas[0].fila);
            if (!(propio && /DATE/.test(propio.type || ""))) { patron = { type: "DATE", pattern: "dd/mm/yyyy" }; for (let i = 0; i < fs.length; i++) { const n = de(i); if (n && /DATE/.test(n.type || "")) { patron = n; break; } } }
        }
        const requests = plan.celdas.map((c) => {
            const range = { sheetId: h.hojaId, startRowIndex: c.fila, endRowIndex: c.fila + 1, startColumnIndex: c.col, endColumnIndex: c.col + 1 };
            if (c.negro) return { repeatCell: { range: range, cell: { userEnteredFormat: { textFormat: { foregroundColorStyle: { rgbColor: { red: 0, green: 0, blue: 0 } } } } }, fields: "userEnteredFormat.textFormat.foregroundColorStyle" } };
            if (c.serie != null) return { updateCells: { range: range, rows: [{ values: [Object.assign({ userEnteredValue: { numberValue: c.serie } }, patron ? { userEnteredFormat: { numberFormat: patron } } : {})] }], fields: "userEnteredValue" + (patron ? ",userEnteredFormat.numberFormat" : "") } };
            return { updateCells: { range: range, rows: [{ values: [{ userEnteredValue: c.formula ? { formulaValue: c.formula } : typeof c.valor === "number" ? { numberValue: c.valor } : { stringValue: c.valor } }] }], fields: "userEnteredValue" } };
        });
        try { await sheets(x.archivo + ":batchUpdate", "POST", { requests: requests }); }
        catch (e) {
            const cuenta = await cuentaServidor();
            return { status: e.status === 403 ? 403 : 502, cuerpo: { error: e.status === 403 ? "No tengo permiso para escribir en la planilla de " + x.rubro + ". Compartila como Editor con " + cuenta + " y repetí el pago. No se anotó nada." : "Google Sheets no aceptó el cambio: " + motivo(e) + ". No se anotó nada.", cuenta: cuenta } };
        }
        queda = plan.queda; estado = plan.estado; reg.planilla = true; reg.archivo = x.archivo; reg.hoja = x.hoja; reg.sinFecha = !!plan.sinFecha;
        reg.celdas = plan.celdas.map((c) => ({ celda: L.a1(c.col, c.fila), que: c.que, valor: c.formula || (c.serie != null ? reg.fechaPago : c.negro ? "negro" : c.valor) }));
        reg.despues = { debe: plan.debe, pagado: plan.pagado, estado: estado };
    }
    reg.queda = queda;
    await col(pais, "pago_registro").add(limpio(reg));
    /* la lista guardada se pone al día sin esperar la próxima lectura */
    const nueva = (act.lista || []).map((c) => (c.id !== x.id ? c : Object.assign({}, c, { pagado: L.r2((c.pagado || 0) + reg.monto), debe: (reg.despues && reg.despues.debe) || c.debe, saldo: queda, estado: c.estado === "aproximado" && queda > 0.005 ? "pendiente" : c.estado, fechas: (c.fechas || []).concat([reg.fechaPago]) }))).filter((c) => c.saldo > 0.005);
    await ref.set({ lista: nueva }, { merge: true });
    return { status: 200, cuerpo: { ok: true, planilla: reg.planilla, queda: queda, estado: estado, celdas: reg.celdas || [], sinFecha: !!reg.sinFecha } };
}

/* ---------- 2. Aviso de cada mañana ---------- */
async function aviso(pais) {
    const P = PAISES[pais], d = await leer(pais), r = L.resumenAviso(d.lista, d.hoy), t = L.textoAviso(r, d.hoy, P.mon);
    if (!t) return { enviado: 0, hoy: r.hoy.length };
    const n = await avisar(pais, t.titulo + " · " + (pais === "paraguay" ? "Paraguay" : "Bolivia"), t.cuerpo);
    return { enviado: n, hoy: r.hoy.length, atrasados: r.atrasados.length, semana: r.semana.length };
}

/* Avisos al teléfono: los reciben quienes tocaron «Recibir avisos de pagos» en la pantalla (cm_push_pagos). */
async function avisar(pais, titulo, cuerpo) {
    try {
        const q = await db().collection("cm_push_pagos").where("pais", "==", pais).get(), ds = q.docs.filter((d) => d.data().token);
        if (!ds.length) return 0;
        const link = SITIO + (pais === "paraguay" ? "puntos.html?pais=paraguay" : "administracion.html#c-pagos");   // Paraguay lo ve en Puntos de equilibrio → Cuentas por pagar
        const r = await admin.messaging().sendEach(ds.map((d) => ({ token: d.data().token, webpush: { notification: { title: String(titulo).slice(0, 120), body: String(cuerpo || "").slice(0, 900), icon: SITIO + "app/icono-192.png", tag: "pagos_" + pais }, fcmOptions: { link } } })));
        const b = db().batch(); let malos = 0;
        r.responses.forEach((x, i) => { const cod = (x.error && x.error.code) || ""; if (!x.success && /not-registered|invalid-registration-token|invalid-argument/.test(cod)) { b.delete(ds[i].ref); malos++; } });
        if (malos) await b.commit();
        return r.successCount;
    } catch (e) { console.error("pagos avisar", pais, e && e.message); return 0; }
}

async function quien(req, pais) {
    const m = /^Bearer\s+(.+)$/.exec(String((req.get && req.get("authorization")) || ""));
    if (!m) return null;
    try {
        const t = await admin.auth().verifyIdToken(m[1]);
        if (t.cm !== 1 || !(Number(t.vence) > Date.now())) return null;
        const tb = (pais === "paraguay" ? t.tableros_py : t.tableros) || [];
        return PUEDEN.some((p) => tb.indexOf(p) >= 0) ? t : null;
    } catch (e) { return null; }
}
async function atender(b, t) {
    const pais = b.pais === "paraguay" ? "paraguay" : "bolivia";
    if (b.accion === "leer") { const d = await leer(pais); return { status: 200, cuerpo: { ok: true, compromisos: d.lista.length, errores: d.errores, cuenta: d.cuenta } }; }
    if (b.accion === "pagar") return pagar(pais, b, t);
    return { status: 400, cuerpo: { error: "Acción desconocida." } };
}

exports.pagos = onRequest({ region: REGION, cors: ORIGENES, maxInstances: 2, timeoutSeconds: 120, memory: "512MiB" }, async (req, res) => {
    if (req.method !== "POST") return res.status(405).json({ error: "Usá POST." });
    const b = req.body || {}, t = await quien(req, b.pais);
    if (!t) return res.status(403).json({ error: "Solo Dirección, Administración y Contabilidad pueden usar los pagos." });
    try { const r = await atender(b, t); res.status(r.status).json(r.cuerpo); }
    catch (e) { console.error("pagos", e); res.status(500).json({ error: "Error interno: " + String(e.message || e).slice(0, 160) }); }
});
/* todos los días a las 8:00 (hora de Bolivia): lo de hoy; los lunes, la semana */
exports.pagosAviso = onSchedule({ schedule: "0 8 * * *", timeZone: "America/La_Paz", region: REGION, timeoutSeconds: 300, memory: "512MiB", retryCount: 1, maxInstances: 2 }, async () => {
    for (const p of Object.keys(PAISES)) { try { console.log("pagosAviso", p, JSON.stringify(await aviso(p))); } catch (e) { console.error("pagosAviso", p, e && e.message); } }
});
exports._internos = { leer, pagar, aviso, atender, csv };
