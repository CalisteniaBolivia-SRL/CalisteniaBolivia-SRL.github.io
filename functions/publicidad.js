/* =====================================================================================================
   Publicidad de Meta (tablero de retorno): baja la inversión por campaña y los leads de los formularios de
   anuncios de cada país. Solo lee de Meta; nunca cambia campañas.
   - Acceso: «Conectar publicidad» en el tablero → igConectar (redes-ig.js) con ads_read + leads_retrieval.
     ads_token/<pais> guarda el acceso de usuario (60 días) y las cuentas publicitarias. Solo el servidor lo lee.
   - Leads: con el acceso de cada página del país (rs_token, el mismo de Redes).
   - Guarda (Bolivia / Paraguay con py_): ads_dia (campaña × día), ads_lead (un lead), ads_estado/<pais>.
   - Corre cada hora (adsSync) y cuando se toca «Actualizar ahora» (igConectar, accion publicidad_sync).
   ===================================================================================================== */
"use strict";
const admin = require("firebase-admin");
const L = require("./publicidad-logica");
if (!admin.apps.length) admin.initializeApp();

const FB_GRAPH = "https://graph.facebook.com/v21.0";
const PERMISOS_ADS = "ads_read,leads_retrieval,pages_manage_ads";
const pref = (pais) => (pais === "paraguay" ? "py_" : "");
const TZ = { bolivia: "America/La_Paz", paraguay: "America/Asuncion" };
const hoyEn = (pais) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ[pais] || TZ.bolivia, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

async function pedirFB(url) {
    const r = await fetch(url), j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw Object.assign(new Error(String((j.error && j.error.message) || "Meta " + r.status).slice(0, 300)), { status: r.status, code: j.error && j.error.code });
    return j;
}
/* Todas las páginas de un listado de la API (hasta un tope). */
async function todo(url, p, tope) {
    let out = [], u = url, n = 0;
    while (u && n++ < (tope || 40)) { const j = await p(u); out = out.concat(j.data || []); u = j.paging && j.paging.next; }
    return out;
}

/* Después de «Conectar publicidad»: acceso largo + cuentas publicitarias del país. */
async function guardarAcceso(db, tokenCorto, pais, uid, deps) {
    const p = (deps && deps.pedir) || pedirFB;
    const largo = await p(FB_GRAPH + "/oauth/access_token?" + new URLSearchParams({ grant_type: "fb_exchange_token", client_id: deps.appId, client_secret: deps.appSecret, fb_exchange_token: tokenCorto }).toString());
    const token = largo.access_token || tokenCorto;
    let cuentas = [];
    try { cuentas = (await todo(FB_GRAPH + "/me/adaccounts?fields=account_id,name,currency,account_status&limit=100&access_token=" + encodeURIComponent(token), p, 5))
        .map((c) => ({ id: String(c.account_id || "").replace(/^act_/, ""), nombre: String(c.name || "").slice(0, 120), moneda: String(c.currency || "USD").slice(0, 5), activa: Number(c.account_status) === 1 })); }
    catch (e) { console.warn("publicidad: cuentas", e.message); }
    const f = new Date().toISOString();
    await db.collection("ads_token").doc(pais).set({ token, vence: new Date(Date.now() + (Number(largo.expires_in) || 5184000) * 1000).toISOString(), cuentas, fecha: f, mod_por: uid || null });
    await db.collection(pref(pais) + "ads_estado").doc(pais).set({ conectado: true, cuentas, fecha_conexion: f, vence: new Date(Date.now() + (Number(largo.expires_in) || 5184000) * 1000).toISOString() }, { merge: true });
    return cuentas;
}

/* Baja inversión y leads de un país. Devuelve un resumen para el panel. */
async function sincronizar(db, pais, deps) {
    const p = (deps && deps.pedir) || pedirFB, P = pref(pais), hoy = (deps && deps.hoy) || hoyEn(pais);
    const estRef = db.collection(P + "ads_estado").doc(pais), est = (await estRef.get()).data() || {};
    const tk = (await db.collection("ads_token").doc(pais).get()).data();
    const errores = [], res = { dias: 0, leads: 0, campanas: 0 };
    if (tk && tk.token) {
        const cfg = (await db.collection(P + "ads_config").doc(pais).get()).data() || {};
        const elegidas = Array.isArray(cfg.cuentas) && cfg.cuentas.length ? cfg.cuentas : (tk.cuentas || []).filter((c) => c.activa !== false).map((c) => c.id);
        const r = L.rango(hoy, !est.historico);
        const camp = new Set();
        for (const id of elegidas) {
            const c = (tk.cuentas || []).filter((x) => x.id === id)[0] || { id, moneda: "USD" };
            try {
                const filas = await todo(FB_GRAPH + "/act_" + encodeURIComponent(id) + "/insights?" + new URLSearchParams({ level: "campaign", time_increment: "1", limit: "500",
                    fields: "campaign_id,campaign_name,spend,impressions,reach,clicks,actions", time_range: JSON.stringify(r), access_token: tk.token }).toString(), p, 30);
                for (let i = 0; i < filas.length; i += 400) {
                    const b = db.batch();
                    filas.slice(i, i + 400).forEach((f) => { const d = L.docDia(f, pais, id, c.moneda); camp.add(d.campana_id); b.set(db.collection(P + "ads_dia").doc(L.idDia(d)), d); });
                    await b.commit();
                }
                res.dias += filas.length;
            } catch (e) { errores.push("Cuenta " + id + ": " + e.message); }
        }
        res.campanas = camp.size;
    } else errores.push("Falta conectar la publicidad (botón «Conectar publicidad de Meta»).");

    /* Leads: formularios de cada página de Facebook del país. */
    const desde = est.leads_hasta ? Math.floor(Date.parse(est.leads_hasta) / 1000) - 3600 : 0;
    const pags = (await db.collection("rs_cuenta").where("pais", "==", pais).get()).docs.filter((d) => d.data().plataforma === "facebook");
    let ultimo = est.leads_hasta || "";
    for (const pg of pags) {
        const t = (await db.collection("rs_token").doc(pg.id).get()).data();
        if (!t || !t.token) continue;
        try {
            const forms = await todo(FB_GRAPH + "/" + pg.id + "/leadgen_forms?fields=id,name,status&limit=100&access_token=" + encodeURIComponent(t.token), p, 10);
            for (const fm of forms) {
                const q = { fields: "id,created_time,field_data,ad_id,ad_name,adset_name,campaign_id,campaign_name,form_id,platform,is_organic", limit: "500", access_token: t.token };
                if (desde) q.filtering = JSON.stringify([{ field: "time_created", operator: "GREATER_THAN", value: desde }]);
                const leads = await todo(FB_GRAPH + "/" + fm.id + "/leads?" + new URLSearchParams(q).toString(), p, 20);
                for (let i = 0; i < leads.length; i += 400) {
                    const b = db.batch();
                    leads.slice(i, i + 400).forEach((l) => {
                        const d = L.docLead(l, pais, pg.id); d.formulario_nombre = String(fm.name || "").slice(0, 120);
                        if (d.fecha > ultimo) ultimo = d.fecha;
                        b.set(db.collection(P + "ads_lead").doc(String(l.id)), d, { merge: true });
                    });
                    await b.commit();
                }
                res.leads += leads.length;
            }
        } catch (e) { errores.push("Página " + (pg.data().nombre || pg.id) + ": " + e.message); }
    }
    const f = new Date().toISOString();
    await estRef.set({ ultima: f, leads_hasta: ultimo || null, historico: est.historico || !!(tk && tk.token && !errores.length), errores: errores.slice(0, 8), resumen: res }, { merge: true });
    return Object.assign({ errores }, res);
}

async function sincronizarTodo(db, deps) {
    const out = {};
    for (const pais of ["bolivia", "paraguay"]) {
        try { out[pais] = await sincronizar(db, pais, deps); } catch (e) { out[pais] = { errores: [e.message] }; console.error("publicidad", pais, e.message); }
    }
    return out;
}

module.exports = { guardarAcceso, sincronizar, sincronizarTodo, PERMISOS_ADS };
/* Cada hora (se carga aparte para que los cálculos se puedan probar sin firebase-functions). */
try {
    const { onSchedule } = require("firebase-functions/v2/scheduler");
    module.exports.adsSync = onSchedule({ schedule: "17 * * * *", timeZone: "America/La_Paz", region: "southamerica-east1", timeoutSeconds: 300, memory: "256MiB", cpu: "gcf_gen1", retryCount: 0, maxInstances: 1 },
        async () => { await sincronizarTodo(admin.firestore()); });
} catch (e) { /* en pruebas sin firebase-functions */ }
