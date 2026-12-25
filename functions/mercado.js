/* =====================================================================================================
   Estudio de mercado · el servidor lo rehace solo cada mañana (función mercadoDia, 06:40 de Bolivia).
   Fuentes públicas y gratis, sin clave:
     · monedas de hoy: ExchangeRate-API (open.er-api.com); historia de 12 meses: currency-api (jsDelivr)
     · dólar de la calle (Argentina, Bolivia, Venezuela): dolarapi.com
     · Bolivia antes del 27/06/2026: valor referencial del Banco Central (el oficial de 6,96 no era el real)
     · población, ingreso, precios y gobierno: Banco Mundial; inflación prevista: Fondo Monetario (FMI)
     · seguridad: Departamento de Estado de EE. UU.
   Guarda merc_estado/ultimo (el análisis completo), merc_estado/crudo (los datos tal como llegaron) y
   merc_hist/AAAA-MM → { dias: { DD: { foto, resumen, nov } } }. Si una fuente no responde, usa lo último guardado
   y lo avisa en pantalla. La sede tipo sale de fr_franquicia/_modelo (módulo Franquicias).
   ===================================================================================================== */
const admin = require("firebase-admin");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const L = require("./mercado-logica");
const { leerReferencialBo } = require("./cambio")._internos;

if (!admin.apps.length) admin.initializeApp();
const WB = ["NY.GDP.PCAP.CD", "NY.GDP.PCAP.PP.CD", "SP.POP.TOTL", "SP.URB.TOTL", "SP.POP.1564.TO.ZS", "PA.NUS.PPP", "GOV_WGI_PV.EST", "GOV_WGI_RL.EST"];
const FLOTA_BO = "2026-06-27";
const iso = (d) => d.toISOString().slice(0, 10);
const atras = (d, dias) => new Date(d.getTime() - dias * 864e5);

async function traer(url, fetchFn, texto) {
    let err;
    for (let i = 0; i < 2; i++) {
        const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 30000);
        try {
            const r = await (fetchFn || fetch)(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; estudio-mercado/1.0)" }, signal: ctl.signal });
            if (!r.ok) throw new Error("respondió " + r.status);
            return texto ? await r.text() : await r.json();
        } catch (e) { err = e; } finally { clearTimeout(t); }
    }
    throw err;
}
/* Banco Mundial: { ISO3: { v, a } } con el último dato de cada país. */
function leerWB(j) {
    const o = {}; if (!Array.isArray(j) || !Array.isArray(j[1])) throw new Error("sin datos");
    j[1].forEach((x) => { if (x && x.countryiso3code && Number.isFinite(x.value)) o[x.countryiso3code] = { v: x.value, a: String(x.date).slice(0, 4) }; });
    if (!Object.keys(o).length) throw new Error("sin datos");
    return o;
}
function leerFMI(j, anio) {
    const v = ((j || {}).values || {}).PCPIPCH, o = {}; if (!v) throw new Error("sin datos");
    L.PAISES.forEach((p) => { if (!v[p.i]) return; const q = {}; for (let a = anio - 3; a <= anio + 1; a++) if (Number.isFinite(v[p.i][a])) q[a] = v[p.i][a]; o[p.i] = q; });
    return o;
}
/* «Mexico Travel Advisory - Level 2: …» → { MX: { nivel: 2, fecha } } */
function leerRiesgo(j) {
    const o = {}; if (!Array.isArray(j)) throw new Error("sin datos");
    j.forEach((x) => {
        const m = /^(.*?)(?:\s+Travel Advisory)?\s*-\s*Level\s*([1-4])/i.exec(String((x || {}).Title || "")); if (!m) return;
        const p = L.PAISES.find((q) => q.en.toLowerCase() === m[1].trim().toLowerCase()); if (p) o[p.c] = { nivel: +m[2], fecha: String(x.Updated || x.Published || "").slice(0, 10) || null };
    });
    if (Object.keys(o).length < 10) throw new Error("formato distinto");
    return o;
}
/* Dólar de la calle: { v: calle, of: oficial } */
function leerCalle(l, casa) {
    const d = (n) => { const x = (l || []).find((q) => (q.casa || q.fuente) === n); if (!x) return null; return x.promedio || (x.compra && x.venta ? (x.compra + x.venta) / 2 : x.venta || x.compra) || null; };
    const v = d(casa), of = d("oficial"); if (!(v > 0 && of > 0)) throw new Error("sin datos");
    return { v, of };
}

async function juntar(ahora, previo, fetchFn) {
    const fallas = [], prev = previo || {}, hoy = iso(ahora), anio = ahora.getUTCFullYear();
    const con = (nombre, viejo, p) => p.then((v) => v, (e) => { fallas.push(nombre + ": " + ((e && e.message) || e) + (viejo ? " (se usó el último dato guardado)" : "")); return viejo || null; });
    const paises = L.PAISES.map((p) => p.i).join(";");
    const dias = [1, 7]; for (let i = 1; i <= 12; i++) dias.push(Math.round(i * 30.42));
    const histFecha = (d) => { const f = iso(atras(ahora, d)); return traer("https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@" + f + "/v1/currencies/usd.min.json", fetchFn).then((j) => ({ f, t: j.usd || {} }), () => null); };
    const [wb, inf, riesgo, hoyFx, refBo, ar, bo, ve, hist] = await Promise.all([
        Promise.all(WB.map((k) => con("Banco Mundial " + k, (prev.wb || {})[k], traer("https://api.worldbank.org/v2/country/" + paises + "/indicator/" + k + "?format=json&mrnev=1&per_page=100", fetchFn).then(leerWB)))),
        con("FMI, inflación", prev.inf, traer("https://www.imf.org/external/datamapper/api/v1/PCPIPCH", fetchFn).then((j) => leerFMI(j, anio))),
        con("Seguridad (Dpto. de Estado)", prev.riesgo, traer("https://cadataapi.state.gov/api/TravelAdvisories", fetchFn).then(leerRiesgo)),
        con("Monedas de hoy", null, traer("https://open.er-api.com/v6/latest/USD", fetchFn).then((j) => { if (!j.rates || !j.rates.BRL) throw new Error("sin datos"); return j.rates; })),
        con("Banco Central de Bolivia, referencial", null, traer("https://www.bcb.gob.bo/valor_referencial_venta_svg.php", fetchFn, true).then(leerReferencialBo)),
        con("Dólar de la calle, Argentina", (prev.par || {}).AR, traer("https://dolarapi.com/v1/dolares", fetchFn).then((l) => leerCalle(l, "blue"))),
        con("Dólar de la calle, Bolivia", (prev.par || {}).BO, traer("https://bo.dolarapi.com/v1/dolares", fetchFn).then((l) => leerCalle(l, "binance"))),
        con("Dólar de la calle, Venezuela", (prev.par || {}).VE, traer("https://ve.dolarapi.com/v1/dolares", fetchFn).then((l) => leerCalle(l, "paralelo"))),
        Promise.all(dias.map(histFecha))
    ]);
    if (hist.filter(Boolean).length < 8) fallas.push("Historia de monedas: llegaron " + hist.filter(Boolean).length + " de " + dias.length + " fechas" + (prev.fx ? " (se completó con lo guardado)" : ""));
    const fx = {};
    L.PAISES.forEach((p) => {
        if (p.m === "USD") return;
        const s = {}; ((prev.fx || {})[p.c] || []).forEach((x) => { if (x.f >= iso(atras(ahora, 375))) s[x.f] = x.v; });
        hist.filter(Boolean).forEach((h) => { const v = h.t[p.m.toLowerCase()]; if (v > 0) s[h.f] = v; });
        if (p.c === "BO") Object.keys(s).forEach((f) => { if (f >= FLOTA_BO) return; const v = refBo && refBo[f]; if (v) s[f] = v; else if (s[f] < 7.2) delete s[f]; });
        if (hoyFx && hoyFx[p.m] > 0) s[hoy] = hoyFx[p.m];
        /* para no crecer sin fin: los últimos 40 días enteros (de ahí sale «30 días»), y antes uno cada 25 días o más */
        const fs = Object.keys(s).sort().reverse(), q = []; let ult = null;
        fs.forEach((f) => { const vieja = (ahora - Date.parse(f)) / 864e5; if (vieja <= 40 || !ult || (Date.parse(ult) - Date.parse(f)) / 864e5 >= 25) { q.push({ f, v: Number(s[f].toPrecision(6)) }); ult = f; } });
        fx[p.c] = q.reverse();
    });
    const W = {}; WB.forEach((k, i) => { if (wb[i]) W[k] = wb[i]; });
    const par = {}; if (ar) par.AR = ar; if (bo) par.BO = bo; if (ve) par.VE = ve;
    return { crudo: { wb: W, inf: inf || {}, riesgo: riesgo || {}, fx, par }, fallas };
}

const hoyEn = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
async function analizar(ahora, fetchFn, db) {
    db = db || admin.firestore();
    const dia = hoyEn(ahora), mes = dia.slice(0, 7), ay = new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5) - 2, 1)).toISOString().slice(0, 7);
    const est = db.collection("merc_estado"), his = db.collection("merc_hist"), dat = (d) => (d.exists ? d.data() : null);
    const [cr, mo, h1, h0] = await Promise.all([est.doc("crudo").get(), db.collection("fr_franquicia").doc("_modelo").get(), his.doc(mes).get(), his.doc(ay).get()]);
    const { crudo, fallas } = await juntar(ahora, dat(cr), fetchFn);
    /* Sin precios o sin monedas no hay análisis: se deja el anterior y falla a la vista (Google reintenta). */
    const conFx = Object.keys(crudo.fx).filter((c) => crudo.fx[c].length).length;
    if (!crudo.wb["PA.NUS.PPP"] || !crudo.wb["SP.URB.TOTL"] || conFx < 15) throw new Error("mercadoDia sin datos suficientes: " + fallas.join(" · "));
    const base = dat(mo) || {}, lista = L.calcular(crudo, base, ahora);
    const previas = []; [[ay, dat(h0)], [mes, dat(h1)]].forEach(([m, d]) => { Object.keys((d || {}).dias || {}).sort().forEach((x) => previas.push([m + "-" + x, d.dias[x]])); });
    const ant = previas.filter((x) => x[0] < dia).pop();
    const nov = L.novedades(lista, ant ? ant[1].foto : null), res = L.resumen(lista), sede = {};
    Object.keys(L.BASE).forEach((k) => { sede[k] = base[k] === undefined ? L.BASE[k] : base[k]; });
    await Promise.all([
        est.doc("crudo").set(Object.assign({ actualizado: ahora.toISOString() }, crudo)),
        est.doc("ultimo").set({ dia, actualizado: ahora.toISOString(), contra: ant ? ant[0] : null, resumen: res, nov, paises: lista, pesos: L.PESOS, sede, fallas }),
        his.doc(mes).set({ dias: { [dia.slice(8)]: { foto: L.foto(lista), resumen: res, nov } } }, { merge: true })
    ]);
    if (fallas.length) console.warn("mercadoDia", fallas.join(" · "));
    console.log("mercadoDia " + dia + ": " + lista.length + " países, " + nov.length + " novedades");
    return { dia, lista, nov, resumen: res, fallas };
}

exports.mercadoDia = onSchedule({ schedule: "40 6 * * *", timeZone: "America/La_Paz", region: "southamerica-east1", timeoutSeconds: 240, memory: "256MiB", retryCount: 2, maxInstances: 1 }, async () => { await analizar(new Date()); });
exports._internos = { juntar, analizar, leerWB, leerFMI, leerRiesgo, leerCalle };
