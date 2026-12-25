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
   y lo avisa en pantalla. La sede tipo es el promedio real de las sucursales de Bolivia: ventas del ERP (12 meses
   cerrados) y costos de sede_costo/planilla (Tablero de sedes). Cuota, regalías e inversión: fr_franquicia/_modelo.
   Paraguay (snk_py) sirve de control: lo que el estudio estima contra lo que vende de verdad.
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
/* Los n meses cerrados antes de «mes», del más viejo al último. */
function mesesAntes(mes, n) { const o = []; for (let i = n; i >= 1; i--) o.push(new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5) - 1 - i, 1)).toISOString().slice(0, 7)); return o; }
const finMes = (m) => m + "-" + String(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate()).padStart(2, "0");
/* Ventas por sucursal de Bolivia, mes por mes. De a tres pedidos, para no cargar el ERP. */
async function ventasBolivia(mes, llamar) {
    if (!llamar) { const c = require("./auto")._internos.clienteMcp(); llamar = c.llamar; }
    const ms = mesesAntes(mes, 12), o = [], uno = async (m) => { const r = await llamar("reporte_ventas", { desde: m + "-01", hasta: finMes(m), agrupar_por: "sucursal" }); if (!r || !Array.isArray(r.filas)) throw new Error("sin datos de " + m); return { mes: m, filas: r.filas }; };
    o.push(await uno(ms[0])); for (let i = 1; i < ms.length; i += 3) o.push(...await Promise.all(ms.slice(i, i + 3).map(uno)));
    while (o.length && !o[0].filas.length) o.shift();
    return o;
}
/* Venta real por sucursal y por mes en Paraguay (guaraníes): últimos 6 meses cerrados que el centro de mando ya guarda. */
async function ventaParaguay(mes, db) {
    const lineas = require("./snacks-sync")._internos.lineas, ms = mesesAntes(mes, 6), docs = await Promise.all(ms.map((m) => db.collection("snk_py").doc(m).get()));
    let total = 0, n = 0; const suc = {};
    docs.forEach((d) => { const vs = (d.exists && d.data().ventas) || {}; let t = 0; Object.keys(vs).forEach((k) => { const v = vs[k]; if (v.a) return; let x = 0; lineas(v.it).forEach((l) => { x += l[1] * l[2]; }); t += x; if (v.s) suc[v.s] = (suc[v.s] || 0) + x; }); if (t > 0) { total += t; n++; } });
    if (n < 3) return null;
    const sedes = Math.max(1, Object.keys(suc).filter((k) => suc[k] >= total * 0.05).length);
    return { gs: total / n / sedes, meses: n, sedes, hasta: ms[5] };
}
const conTope = (p, ms, que) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(que + " tardó demasiado")), ms); })]).finally(() => clearTimeout(t)); };

async function analizar(ahora, fetchFn, db, llamar) {
    db = db || admin.firestore();
    const dia = hoyEn(ahora), mes = dia.slice(0, 7), ay = new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5) - 2, 1)).toISOString().slice(0, 7);
    const est = db.collection("merc_estado"), his = db.collection("merc_hist"), dat = (d) => (d.exists ? d.data() : null);
    const [cr, mo, h1, h0, pl, sr] = await Promise.all([est.doc("crudo").get(), db.collection("fr_franquicia").doc("_modelo").get(), his.doc(mes).get(), his.doc(ay).get(), db.collection("sede_costo").doc("planilla").get(), est.doc("sede").get()]);
    let fallaBo = null, fallaPy = null;
    const [{ crudo, fallas }, ventas, py] = await Promise.all([
        juntar(ahora, dat(cr), fetchFn),
        conTope(ventasBolivia(mes, llamar), 90000, "el ERP").catch((e) => { fallaBo = (e && e.message) || String(e); return null; }),
        ventaParaguay(mes, db).catch((e) => { fallaPy = (e && e.message) || String(e); return null; })
    ]);
    if (fallaBo) fallas.push("Ventas por sucursal, Bolivia: " + fallaBo + (dat(sr) ? " (se usó el último dato guardado)" : ""));
    if (fallaPy) fallas.push("Ventas de Paraguay: " + fallaPy);
    /* Sin precios o sin monedas no hay análisis: se deja el anterior y falla a la vista (Google reintenta). */
    const conFx = Object.keys(crudo.fx).filter((c) => crudo.fx[c].length).length;
    if (!crudo.wb["PA.NUS.PPP"] || !crudo.wb["SP.URB.TOTL"] || conFx < 15) throw new Error("mercadoDia sin datos suficientes: " + fallas.join(" · "));
    /* bolivianos y guaraníes a dólares: el de la calle si vale más que el oficial, como en el resto del estudio */
    const cambio = (c) => { const f = crudo.fx[c] || [], p = crudo.par[c]; return p && p.v > p.of ? p.v : f.length ? f[f.length - 1].v : null; };
    const real = L.sedeReal({ ventas, planilla: dat(pl), tc: cambio("BO"), modelo: L.modelo(dat(mo)), previo: dat(sr) }), sede = real.base;
    const lista = L.calcular(crudo, sede, ahora), tcPy = cambio("PY");
    const control = py && tcPy && real.origen.venta ? { real: Math.round(py.gs / tcPy), estima: lista.find((x) => x.c === "PY").neg.ingresos, meses: py.meses, sedes: py.sedes, hasta: py.hasta } : null;
    const previas = []; [[ay, dat(h0)], [mes, dat(h1)]].forEach(([m, d]) => { Object.keys((d || {}).dias || {}).sort().forEach((x) => previas.push([m + "-" + x, d.dias[x]])); });
    const ant = previas.filter((x) => x[0] < dia).pop();
    const nov = L.novedades(lista, ant ? ant[1].foto : null), res = L.resumen(lista);
    await Promise.all([
        est.doc("crudo").set(Object.assign({ actualizado: ahora.toISOString() }, crudo)),
        est.doc("ultimo").set({ dia, actualizado: ahora.toISOString(), contra: ant ? ant[0] : null, resumen: res, nov, paises: lista, pesos: L.PESOS, sede, origen: real.origen, control, fallas }),
        real.guardar ? est.doc("sede").set(real.guardar) : null,
        his.doc(mes).set({ dias: { [dia.slice(8)]: { foto: L.foto(lista), resumen: res, nov } } }, { merge: true })
    ]);
    if (fallas.length) console.warn("mercadoDia", fallas.join(" · "));
    console.log("mercadoDia " + dia + ": " + lista.length + " países, " + nov.length + " novedades");
    return { dia, lista, nov, resumen: res, fallas };
}

exports.mercadoDia = onSchedule({ schedule: "40 6 * * *", timeZone: "America/La_Paz", region: "southamerica-east1", timeoutSeconds: 240, memory: "256MiB", retryCount: 2, maxInstances: 1 }, async () => { await analizar(new Date()); });
exports._internos = { ventasBolivia, ventaParaguay, mesesAntes, juntar, analizar, leerWB, leerFMI, leerRiesgo, leerCalle };
