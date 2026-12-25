/* =====================================================================================================
   Estudio de mercado · cálculo (sin red ni base; se prueba en pruebas/mercado.test.js).
   Los 35 países independientes de América: qué tan conveniente es cada uno para
     fr  vender una franquicia (cobramos cuota y regalías desde afuera),
     su  abrir una sucursal propia,
     mo  aprovechar el cambio (dónde rinde más un dólar).
   Cada objetivo es una nota de 0 a 100 hecha con las partes de PESOS. El negocio por país es una ESTIMACIÓN: parte de
   la sede tipo (el promedio real de las sucursales de Bolivia, sedeReal; lo comercial sale de Franquicias) y la lleva a
   cada país con su nivel de precios y de sueldos. No reemplaza un estudio en el lugar.
   ===================================================================================================== */
"use strict";
/* c: ISO2, i: ISO3, m: moneda, r: región (S sur, C centro, N norte, K Caribe), en: nombre en la fuente de riesgo.
   cit impuesto a la ganancia, reg retención a regalías que salen, div retención a dividendos que salen (% a no residentes,
   sin convenio). null = no se pudo confirmar (se calcula con 25 y se avisa). Fuente: PwC y Deloitte, tablas de 2026,
   revisadas el 24/12/2026; hay que releerlas una vez por año. seg: la tasa viene de una fuente secundaria. */
const PAISES = [
    { c: "AR", i: "ARG", n: "Argentina", m: "ARS", r: "S", en: "Argentina", id: "es", vec: 1, cit: 35, reg: 28, div: 7 },
    { c: "BO", i: "BOL", n: "Bolivia", m: "BOB", r: "S", en: "Bolivia", id: "es", vec: 1, cit: 25, reg: 12.5, div: 12.5, ya: 1 },
    { c: "BR", i: "BRA", n: "Brasil", m: "BRL", r: "S", en: "Brazil", id: "pt", vec: 1, ley: 1, cit: 34, reg: 15, div: 10, nota: "Quien paga la regalía puede tener además otros tributos (CIDE y contribuciones)." },
    { c: "CL", i: "CHL", n: "Chile", m: "CLP", r: "S", en: "Chile", id: "es", vec: 1, cit: 27, reg: 30, div: 23.9, nota: "Al sacar utilidades se descuenta parte de lo ya pagado; se calcula una carga total cercana al 44 %." },
    { c: "CO", i: "COL", n: "Colombia", m: "COP", r: "S", en: "Colombia", id: "es", cit: 35, reg: 20, div: 20 },
    { c: "EC", i: "ECU", n: "Ecuador", m: "USD", r: "S", en: "Ecuador", id: "es", cit: 25, reg: 25, div: 10 },
    { c: "GY", i: "GUY", n: "Guyana", m: "GYD", r: "S", en: "Guyana", id: "en", petro: 1, cit: 25, reg: 20, div: 20, nota: "Su ingreso por habitante está inflado por el petróleo: la gente gana bastante menos de lo que sugiere." },
    { c: "PY", i: "PRY", n: "Paraguay", m: "PYG", r: "S", en: "Paraguay", id: "es", vec: 1, cit: 10, reg: 15, div: 15, ya: 1 },
    { c: "PE", i: "PER", n: "Perú", m: "PEN", r: "S", en: "Peru", id: "es", vec: 1, cit: 29.5, reg: 30, div: 5 },
    { c: "SR", i: "SUR", n: "Surinam", m: "SRD", r: "S", en: "Suriname", id: "ot", cit: 36, reg: null, div: null, seg: 1 },
    { c: "UY", i: "URY", n: "Uruguay", m: "UYU", r: "S", en: "Uruguay", id: "es", cit: 25, reg: 12, div: 7 },
    { c: "VE", i: "VEN", n: "Venezuela", m: "VES", r: "S", en: "Venezuela", id: "es", cit: 34, reg: 30.6, div: 0, nota: "Revisar sanciones de Estados Unidos y permisos para sacar dinero antes de firmar algo." },
    { c: "BZ", i: "BLZ", n: "Belice", m: "BZD", r: "C", en: "Belize", id: "en", cit: 25, reg: null, div: null, seg: 1 },
    { c: "CR", i: "CRI", n: "Costa Rica", m: "CRC", r: "C", en: "Costa Rica", id: "es", cit: 30, reg: 25, div: 15 },
    { c: "SV", i: "SLV", n: "El Salvador", m: "USD", r: "C", en: "El Salvador", id: "es", cit: 30, reg: 20, div: 5 },
    { c: "GT", i: "GTM", n: "Guatemala", m: "GTQ", r: "C", en: "Guatemala", id: "es", cit: 25, reg: 15, div: 5 },
    { c: "HN", i: "HND", n: "Honduras", m: "HNL", r: "C", en: "Honduras", id: "es", cit: 30, reg: 25, div: 10 },
    { c: "NI", i: "NIC", n: "Nicaragua", m: "NIO", r: "C", en: "Nicaragua", id: "es", cit: 30, reg: 15, div: 15 },
    { c: "PA", i: "PAN", n: "Panamá", m: "USD", r: "C", en: "Panama", id: "es", cit: 25, reg: 12.5, div: 10 },
    { c: "CA", i: "CAN", n: "Canadá", m: "CAD", r: "N", en: "Canada", id: "en", ley: 1, cit: 26.5, reg: 25, div: 25, nota: "Impuesto federal más provincial (cambia por provincia). Varias provincias tienen ley de franquicias." },
    { c: "US", i: "USA", n: "Estados Unidos", m: "USD", r: "N", en: "United States", id: "en", ley: 1, cit: 25, reg: 30, div: 30, nota: "Impuesto federal más un promedio estatal. Vender franquicias exige un documento legal previo (FDD) y registro en algunos estados." },
    { c: "MX", i: "MEX", n: "México", m: "MXN", r: "N", en: "Mexico", id: "es", ley: 1, cit: 30, reg: 35, div: 10, nota: "La retención a regalías va de 5 a 35 % según el tipo; se usa la más alta." },
    { c: "AG", i: "ATG", n: "Antigua y Barbuda", m: "XCD", r: "K", en: "Antigua and Barbuda", id: "en", cit: 25, reg: 25, div: null },
    { c: "BS", i: "BHS", n: "Bahamas", m: "BSD", r: "K", en: "The Bahamas", id: "en", cit: 0, reg: 0, div: 0, nota: "Sin impuesto a la ganancia, pero con licencia comercial y costos muy altos." },
    { c: "BB", i: "BRB", n: "Barbados", m: "BBD", r: "K", en: "Barbados", id: "en", cit: 9, reg: 0, div: 5 },
    { c: "CU", i: "CUB", n: "Cuba", m: "CUP", r: "K", en: "Cuba", id: "es", cit: 35, reg: null, div: null, seg: 1, bloqueo: "Embargo de Estados Unidos, cambio oficial que no es el real y sin forma confiable de sacar dólares." },
    { c: "DM", i: "DMA", n: "Dominica", m: "XCD", r: "K", en: "Dominica", id: "en", cit: 25, reg: 15, div: 15 },
    { c: "DO", i: "DOM", n: "República Dominicana", m: "DOP", r: "K", en: "Dominican Republic", id: "es", cit: 30, reg: 15, div: 10 },
    { c: "GD", i: "GRD", n: "Granada", m: "XCD", r: "K", en: "Grenada", id: "en", cit: 28, reg: 15, div: 15 },
    { c: "HT", i: "HTI", n: "Haití", m: "HTG", r: "K", en: "Haiti", id: "ot", cit: 30, reg: null, div: null, seg: 1 },
    { c: "JM", i: "JAM", n: "Jamaica", m: "JMD", r: "K", en: "Jamaica", id: "en", cit: 25, reg: 33.3, div: 15 },
    { c: "KN", i: "KNA", n: "San Cristóbal y Nieves", m: "XCD", r: "K", en: "Saint Kitts and Nevis", id: "en", cit: 25, reg: 15, div: null },
    { c: "LC", i: "LCA", n: "Santa Lucía", m: "XCD", r: "K", en: "Saint Lucia", id: "en", cit: 30, reg: 25, div: 0 },
    { c: "VC", i: "VCT", n: "San Vicente y las Granadinas", m: "XCD", r: "K", en: "Saint Vincent and the Grenadines", id: "en", cit: 28, reg: 20, div: null },
    { c: "TT", i: "TTO", n: "Trinidad y Tobago", m: "TTD", r: "K", en: "Trinidad and Tobago", id: "en", cit: 30, reg: 15, div: 8 }
];
/* Cuánto pesa cada parte en cada objetivo (suman 100). */
const PESOS = {
    fr: { negocio: 25, mercado: 20, moneda: 15, estabilidad: 15, impuestos: 10, rapidez: 15 },
    su: { negocio: 30, mercado: 15, moneda: 15, estabilidad: 20, impuestos: 10, rapidez: 10 },
    mo: { barato: 35, abarato: 25, moneda: 25, estabilidad: 15 }
};
const BASE = { cuota: 25000, regalia: 10, backoffice: 5.5, backoffice_on: true, marketing: 2, ingresos: 10000, inversion: 60000, costos: 5000, admin_propia: 1000 };
const HAB_POR_SEDE = 300000;   // orden de magnitud: una sede cada 300.000 habitantes de ciudad
const URB_CHICO = 600000, TOPE_CHICO = 45;   // con menos gente de ciudad entran 1 o 2 sedes: no puede encabezar
const SIN_TASA = 25;

const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const lim = (v, a, b) => Math.max(a, Math.min(b, v));
const r1 = (v) => (v === null ? null : Math.round(v * 10) / 10);
const r0 = (v) => (v === null ? null : Math.round(v));
const esc = (v, a, b) => lim((v - a) / (b - a), 0, 1) * 100;                                   // a → 0, b → 100 (a puede ser mayor que b)
const escLog = (v, a, b) => (v > 0 ? esc(Math.log(v), Math.log(a), Math.log(b)) : 0);
const pct = (a, b) => (a > 0 && b > 0 ? (a / b - 1) * 100 : null);

/* Años enteros de inflación entre el promedio del año «desde» y hoy (previsión del FMI año por año). */
function subaPrecios(inf, desde, fecha) {
    const y = fecha.getUTCFullYear(), parte = (fecha - Date.UTC(y, 0, 1)) / (365.25 * 864e5), t = (k) => 1 + (num((inf || {})[k]) || 0) / 100;
    let f = 1;
    for (let k = desde + 1; k <= y; k++) f *= t(k);
    return parte >= 0.5 ? f * Math.pow(t(y + 1), parte - 0.5) : f / Math.pow(t(y), 0.5 - parte);
}
/* Meses hacia atrás → variación y sube-y-baja anual de la moneda. serie: [{ f, v }] de más vieja a hoy (moneda local por dólar). */
function moneda(serie, fecha) {
    const s = (serie || []).filter((x) => x.v > 0).sort((a, b) => (a.f < b.f ? -1 : 1));
    if (!s.length) return { hoy: null, d1: null, d30: null, d365: null, vol: null };
    const ult = s[s.length - 1], ref = (d) => { const f = new Date(fecha - d * 864e5).toISOString().slice(0, 10); let m = null; s.forEach((x) => { if (x !== ult && (!m || Math.abs(Date.parse(x.f) - Date.parse(f)) < Math.abs(Date.parse(m.f) - Date.parse(f)))) m = x; }); return m && Math.abs(Date.parse(m.f) - Date.parse(f)) <= Math.max(2, d * 0.1) * 864e5 ? m.v : null; };
    /* cambio del valor de la moneda local contra el dólar: negativo = perdió valor */
    const cae = (v) => (v ? (v / ult.v - 1) * 100 : null);
    const mens = []; let ant = null;
    s.forEach((x) => { if (!ant || Date.parse(x.f) - Date.parse(ant.f) >= 25 * 864e5) { if (ant) mens.push(Math.log(x.v / ant.v)); ant = x; } });
    let vol = null;
    if (mens.length >= 4) { const p = mens.reduce((a, b) => a + b, 0) / mens.length; vol = Math.sqrt(mens.reduce((a, b) => a + (b - p) * (b - p), 0) / (mens.length - 1)) * Math.sqrt(12) * 100; }
    return { hoy: ult.v, d1: cae(ref(1)), d30: cae(ref(30)), d365: cae(ref(365)), vol };
}
/* Recta ln(precios) = a + b·ln(ingreso): lo normal es que un país más rico sea más caro. */
function recta(pts) {
    const n = pts.length; if (n < 5) return null;
    const mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
    const b = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((s, p) => s + (p[0] - mx) * (p[0] - mx), 0);
    return { a: my - b * mx, b };
}
/* venta: cuánto sube o baja lo que factura la sede. Lo limita lo que la gente puede pagar, no solo los precios del país. */
function negocio(p, base, precio, sueldo, venta) {
    const T = (v) => 1 - (v === null || v === undefined ? SIN_TASA : v) / 100;
    const ing = base.ingresos * (venta || precio), cos = base.costos * (0.5 * sueldo + 0.5 * precio), adm = base.admin_propia * sueldo, inv = base.inversion * (0.6 + 0.4 * precio);
    const fee = (base.regalia + (base.backoffice_on ? base.backoffice : 0)) / 100, mk = base.marketing / 100;
    const queda = ing * (1 - fee - mk) - cos - (base.backoffice_on ? 0 : adm), porMes = ing * fee * T(p.reg), cuota = base.cuota * T(p.reg);
    const util = (ing * (1 - mk) - cos - adm), limpio = util > 0 ? util * T(p.cit) * T(p.div) : util;
    const rec = (x, g) => (g > 0 ? Math.min(999, x / g) : 999);
    return {
        ingresos: r0(ing), inversion: r0(inv),
        fr: { cuota: r0(cuota), mes: r0(porMes), anio1: r0(cuota + porMes * 12), anios5: r0(cuota + porMes * 60), quedaFranq: r0(queda), recupera: r1(rec(base.cuota + inv, queda)) },
        su: { mes: r0(limpio), anio: r0(limpio * 12), recupera: r1(rec(inv, limpio)), carga: r1((1 - T(p.cit) * T(p.div)) * 100) }
    };
}
const suma = (partes, pesos) => { let t = 0; Object.keys(pesos).forEach((k) => { t += (partes[k] || 0) * pesos[k] / 100; }); return t; };
/* rec: meses en recuperar lo invertido. Más de 5 años no se recomienda, por buena que sea la nota del país. */
const LENTO = 60;
const veredicto = (n, freno, rec) => (freno ? "no" : rec > LENTO && n >= 40 ? "mirar" : n >= 66 ? "ya" : n >= 52 ? "preparar" : n >= 40 ? "mirar" : "no");

/* crudo: { wb: { IND: { ISO3: { v, a } } }, inf: { ISO3: { "2026": 3.2 } }, fx: { ISO2: [{ f, v }] }, par: { ISO2: { v, of } }, riesgo: { ISO2: { nivel, fecha } } } */
function calcular(crudo, baseIn, fecha) {
    const base = modelo(baseIn);
    const wb = (k, p) => { const x = ((crudo.wb || {})[k] || {})[p.i]; return x && num(x.v) !== null ? x : null; };
    const usa = (crudo.inf || {}).USA, L = PAISES.map((p) => {
        const serie = p.m === "USD" ? [{ f: fecha.toISOString().slice(0, 10), v: 1 }] : ((crudo.fx || {})[p.c] || []);
        const mon = p.m === "USD" ? { hoy: 1, d1: 0, d30: 0, d365: 0, vol: 0 } : moneda(serie, fecha);
        const par = (crudo.par || {})[p.c], brecha = p.m === "USD" ? 0 : par && par.of > 0 ? pct(par.v, par.of) : null;
        const inf = (crudo.inf || {})[p.i], ppp = wb("PA.NUS.PPP", p), y = fecha.getUTCFullYear();
        let nivel = null;
        if (ppp && mon.hoy && +ppp.a >= y - 4 && inf) nivel = ppp.v * subaPrecios(inf, +ppp.a, fecha) / subaPrecios(usa, +ppp.a, fecha) / (brecha > 0 ? par.v : mon.hoy);
        const ip = wb("NY.GDP.PCAP.PP.CD", p), id = wb("NY.GDP.PCAP.CD", p);
        return { p, serie, mon, brecha, inf, nivel, ipp: ip && +ip.a >= y - 4 ? ip.v : null, ingDolar: id ? id.v : null };
    });
    const f = recta(L.filter((x) => x.nivel > 0 && x.ipp > 0 && !x.p.petro).map((x) => [Math.log(x.ipp), Math.log(x.nivel)]));
    const bo = L.find((x) => x.p.c === "BO"), nivBo = bo.nivel || 0.35;
    const ingHoy = (x) => (x.ipp && x.nivel ? x.ipp * x.nivel : x.ingDolar);
    const ingBo = ingHoy(bo) || 4000;
    return L.map((x) => {
        const p = x.p, faltan = [];
        let nivel = x.nivel, estimado = false;
        if (!nivel) { estimado = true; faltan.push("nivel de precios"); nivel = f && x.ingDolar ? lim(Math.exp((f.a + f.b * Math.log(x.ingDolar)) / (1 - f.b > 0.3 ? 1 - f.b : 0.3)), 0.2, 1.1) : nivBo; }
        const ing = ingHoy(x), precio = lim(nivel / nivBo, 0.4, 4), sueldo = lim(Math.pow((ing || ingBo) / ingBo, 0.5), 0.4, 10);
        const venta = Math.min(precio, lim(Math.pow((ing || ingBo) / ingBo, 0.6), 0.4, 4));
        const pob = (wb("SP.POP.TOTL", p) || {}).v || 0, urb = (wb("SP.URB.TOTL", p) || {}).v || 0, edad = ((wb("SP.POP.1564.TO.ZS", p) || {}).v || 65) / 100;
        const pv = (wb("GOV_WGI_PV.EST", p) || {}).v, rl = (wb("GOV_WGI_RL.EST", p) || {}).v, rg = (crudo.riesgo || {})[p.c] || {};
        const y = fecha.getUTCFullYear(), infl = x.inf ? num(x.inf[y + 1]) !== null ? num(x.inf[y + 1]) : num(x.inf[y]) : null, inflHoy = x.inf ? num(x.inf[y]) : null;
        if (infl === null) faltan.push("inflación"); if (x.mon.hoy === null) faltan.push("tipo de cambio");
        if (p.reg === null) faltan.push("retención a regalías"); if (p.div === null) faltan.push("retención a dividendos");
        const N = negocio(p, base, precio, sueldo, venta), m = x.mon, partes = {};
        const caida = m.d365 === null ? 10 : Math.max(0, -m.d365);
        partes.moneda = p.bloqueo && p.m !== "USD" ? 0 : Math.max(0, 100 - Math.min(40, Math.max(0, infl === null ? 20 : infl) * 1.8) - Math.min(25, (m.vol === null ? 10 : m.vol) * 1.2) - Math.min(25, Math.max(0, x.brecha || 0) * 1.5) - Math.min(30, caida * 0.7));
        partes.mercado = escLog(urb * edad * (ing || 0), 5e8, 5e12);
        const gob = pv === undefined || rl === undefined ? 50 : (esc(pv, -2, 1.3) + esc(rl, -2, 1.5)) / 2;
        partes.estabilidad = rg.nivel ? 0.65 * gob + 0.35 * [100, 70, 30, 0][rg.nivel - 1] : gob;
        partes.rapidez = lim(0.7 * ({ es: 100, pt: 70, en: 40 }[p.id] || 25) + 0.3 * (p.vec ? 100 : { S: 70, C: 50, N: 25, K: 25 }[p.r]) - (p.ley ? 15 : 0), 0, 100);
        const fr = Object.assign({}, partes, { negocio: 0.5 * escLog(N.fr.mes * 12, 8000, 60000) + 0.5 * esc(N.fr.recupera, 60, 12), impuestos: esc(p.reg === null ? SIN_TASA : p.reg, 35, 0) });
        const su = Object.assign({}, partes, { negocio: 0.5 * escLog(N.su.anio, 8000, 120000) + 0.5 * esc(N.su.recupera, 60, 12), impuestos: esc(N.su.carga, 60, 10) });
        const normal = f && x.ipp && !p.petro ? Math.exp(f.a + f.b * Math.log(x.ipp)) : null, caro = normal && x.nivel ? (x.nivel / normal - 1) * 100 : null;
        /* precios en dólares contra hace un año: moneda − (inflación de acá sobre la de EE. UU.) */
        const real = m.d365 === null || inflHoy === null ? null : ((1 + m.d365 / 100) * (1 + inflHoy / 100) / (1 + ((usa && num(usa[y])) || 0) / 100) - 1) * 100;
        const mo = { barato: caro === null ? 30 : esc(caro, 40, -40), abarato: real === null ? 40 : esc(real, 20, -20), moneda: partes.moneda, estabilidad: partes.estabilidad };
        const freno = p.bloqueo || (rg.nivel === 4 ? "Estados Unidos pide no viajar: seguridad en el nivel más grave (4 de 4)." : null);
        const chico = urb < URB_CHICO;
        const nota = (o, k) => { let v = suma(o, PESOS[k]); if (chico && k !== "mo") v = Math.min(TOPE_CHICO, v); return r1(freno ? Math.min(25, v) : v); };
        const nt = { fr: nota(fr, "fr"), su: nota(su, "su"), mo: nota(mo, "mo") };
        const red = (o) => { const q = {}; Object.keys(o).forEach((k) => { q[k] = r0(o[k]); }); return q; };
        const P = {
            c: p.c, n: p.n, r: p.r, m: p.m, ya: !!p.ya, freno: freno || null, estimado, faltan, aviso: p.nota || null, seg: !!p.seg,
            nota: nt, ver: { fr: veredicto(nt.fr, freno, N.fr.recupera), su: veredicto(nt.su, freno, N.su.recupera), mo: veredicto(nt.mo, freno) },
            partes: { fr: red(fr), su: red(su), mo: red(mo) }, neg: N,
            cambio: { hoy: m.hoy, d1: r1(m.d1), d30: r1(m.d30), d365: r1(m.d365), vol: r1(m.vol), brecha: r1(x.brecha), serie: p.m === "USD" ? [] : x.serie },
            eco: { pob: r0(pob), urb: r0(urb), ingreso: r0(ing), infl: r1(inflHoy), inflProx: r1(infl), nivel: r0(nivel * 100), precio: r1(precio * 100) , caro: r0(caro), real: r1(real), sedes: Math.max(1, Math.round(urb / HAB_POR_SEDE)), chico },
            imp: { cit: p.cit, reg: p.reg, div: p.div }, riesgo: { nivel: rg.nivel || null, fecha: rg.fecha || null }, idioma: p.id, ley: !!p.ley
        };
        P.pro = razones(P, true); P.contra = razones(P, false);
        return P;
    });
}
const usd = (v) => "USD " + String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const es = (v) => String(v).replace(".", ",");
/* Lo mejor y lo peor de cada país, en palabras. */
function razones(P, buenas) {
    const o = [], c = P.cambio, e = P.eco, ad = (ok, t) => { if (ok) o.push(t); };
    if (buenas) {
        ad(P.m === "USD", "Usa dólares: lo que se cobra no pierde valor por el cambio.");
        ad(P.idioma === "es" && !P.ya, "Se habla español: entran los mismos contratos, manuales y publicidad.");
        ad(e.urb >= 1e7, "Mercado grande: " + es(r1(e.urb / 1e6)) + " millones de personas en ciudades.");
        ad(e.caro !== null && e.caro <= -12, "Está " + Math.abs(e.caro) + " % más barato de lo normal para su ingreso: un dólar rinde más.");
        ad(e.real !== null && e.real <= -5, "En dólares se abarató " + es(Math.abs(e.real)) + " % en un año.");
        ad(P.imp.reg !== null && P.imp.reg <= 15, "Retiene poco a las regalías que salen: " + es(P.imp.reg) + " %.");
        ad(P.m !== "USD" && c.vol !== null && c.vol < 6 && e.inflProx !== null && e.inflProx < 5 && !P.freno, "Moneda tranquila e inflación baja (" + es(e.inflProx) + " %).");
        ad(P.riesgo.nivel === 1, "Riesgo de seguridad en el nivel más bajo.");
        ad(P.neg.su.recupera <= 24, "Una sucursal propia se pagaría en unos " + Math.round(P.neg.su.recupera) + " meses.");
    } else {
        ad(P.freno, P.freno);
        ad(e.inflProx !== null && e.inflProx >= 10, "Inflación alta: " + es(e.inflProx) + " % prevista.");
        ad(c.brecha !== null && c.brecha >= 5, "El dólar de la calle está " + es(c.brecha) + " % arriba del oficial.");
        ad(c.d365 !== null && c.d365 <= -10, "La moneda perdió " + es(Math.abs(c.d365)) + " % contra el dólar en un año.");
        ad(P.imp.reg !== null && P.imp.reg >= 25, "Se queda con el " + es(P.imp.reg) + " % de cada regalía que sale del país.");
        ad(P.riesgo.nivel === 3, "Seguridad: Estados Unidos pide reconsiderar el viaje (nivel 3 de 4).");
        ad(P.ley, "Tiene ley de franquicias: hay que preparar documentos legales antes de vender.");
        ad(P.idioma !== "es", P.idioma === "pt" ? "Hay que pasar todo al portugués." : "No se habla español: hay que traducir marca, contratos y manuales.");
        ad(e.urb < 1e6, e.chico ? "Mercado muy chico: entran 1 o 2 sedes. Por eso su nota tiene un tope." : "Mercado chico: entran pocas sedes.");
        ad(e.caro !== null && e.caro >= 15, "Está " + e.caro + " % más caro de lo normal para su ingreso.");
        ad(P.neg.su.recupera > 48 && !P.freno, P.neg.su.recupera >= 999 ? "Con la sede tipo de Bolivia, una sucursal propia no daría ganancia." : "Una sucursal propia tardaría " + plazo(P.neg.su.recupera) + " en pagarse.");
        ad(P.neg.fr.recupera > LENTO && !P.freno, "Quien compre la franquicia tardaría " + plazo(P.neg.fr.recupera) + " en recuperar lo que puso.");
        ad(P.faltan.length, "Faltan datos: " + P.faltan.join(", ") + ".");
    }
    return o.slice(0, 5);
}
const orden = (L, k, nuevos) => L.filter((x) => !nuevos || !x.ya).sort((a, b) => b.nota[k] - a.nota[k] || (a.n < b.n ? -1 : 1));
/* Foto chica del día, para comparar y para el gráfico de evolución. */
function foto(L) { const o = {}; L.forEach((x) => { o[x.c] = { fr: x.nota.fr, su: x.nota.su, mo: x.nota.mo, v: x.cambio.hoy, b: x.cambio.brecha, r: x.riesgo.nivel }; }); return o; }
const NOM = { fr: "vender franquicias", su: "abrir sucursal propia", mo: "aprovechar el cambio" };
/* Qué cambió contra el análisis anterior (ant: foto de otro día) y el resumen en palabras. */
function novedades(L, ant) {
    const o = [], de = {}; L.forEach((x) => { de[x.c] = x; });
    const ad = (peso, tipo, c, t) => o.push({ peso, tipo, c, t });
    if (ant) {
        ["fr", "su", "mo"].forEach((k) => {
            const hoy1 = orden(L, k, true)[0], ay = L.filter((x) => !x.ya && ant[x.c]).sort((a, b) => ant[b.c][k] - ant[a.c][k] || (a.n < b.n ? -1 : 1))[0];
            if (hoy1 && ay && hoy1.c !== ay.c) ad(100, "puesto", hoy1.c, hoy1.n + " pasó al primer lugar para " + NOM[k] + " (antes, " + ay.n + ").");
        });
        L.forEach((x) => {
            const a = ant[x.c]; if (!a) return;
            if (a.r && x.riesgo.nivel && a.r !== x.riesgo.nivel) ad(95, x.riesgo.nivel > a.r ? "mal" : "bien", x.c, x.n + ": el riesgo de seguridad " + (x.riesgo.nivel > a.r ? "subió" : "bajó") + " de nivel " + a.r + " a " + x.riesgo.nivel + ".");
            const mv = a.v > 0 && x.cambio.hoy > 0 && x.m !== "USD" ? (a.v / x.cambio.hoy - 1) * 100 : 0;
            if (Math.abs(mv) >= 1) ad(60 + Math.min(30, Math.abs(mv) * 3), mv < 0 ? "mal" : "bien", x.c, x.n + ": la moneda " + (mv < 0 ? "perdió" : "ganó") + " " + es(r1(Math.abs(mv))) + " % contra el dólar desde el análisis anterior.");
            const db = a.b === null || a.b === undefined || x.cambio.brecha === null ? 0 : x.cambio.brecha - a.b;
            if (Math.abs(db) >= 3) ad(70, db > 0 ? "mal" : "bien", x.c, x.n + ": la diferencia entre el dólar de la calle y el oficial pasó de " + es(a.b) + " % a " + es(x.cambio.brecha) + " %.");
            ["fr", "su"].forEach((k) => { const d = x.nota[k] - a[k]; if (Math.abs(d) >= 2) ad(50 + Math.abs(d), d > 0 ? "bien" : "mal", x.c, x.n + (d > 0 ? " sube " : " baja ") + es(r1(Math.abs(d))) + " puntos para " + NOM[k] + "."); });
        });
    }
    L.forEach((x) => { if (x.m !== "USD" && x.cambio.d30 !== null && Math.abs(x.cambio.d30) >= 3) ad(30 + Math.min(20, Math.abs(x.cambio.d30)), x.cambio.d30 < 0 ? "mal" : "bien", x.c, x.n + ": en 30 días la moneda " + (x.cambio.d30 < 0 ? "perdió" : "ganó") + " " + es(Math.abs(x.cambio.d30)) + " % contra el dólar."); });
    return o.sort((a, b) => b.peso - a.peso).slice(0, 12).map((x) => ({ tipo: x.tipo, c: x.c, t: x.t }));
}
const plazo = (v) => (v > 120 ? "más de 10 años" : Math.round(v) + " meses");
function resumen(L) {
    const a = orden(L, "fr", true), b = orden(L, "su", true), c = orden(L, "mo", true), tres = (l) => l.slice(0, 3).map((x) => x.n + " (" + Math.round(x.nota[l === a ? "fr" : l === b ? "su" : "mo"]) + ")").join(", ");
    const A = a[0], B = b[0], C = c[0];
    return [
        "Para vender franquicias, primero " + A.n + ": cada una nos dejaría unos " + usd(A.neg.fr.anio1) + " el primer año, ya descontada la retención. " + (A.neg.fr.recupera > LENTO ? "Pero quien la compra tardaría " + plazo(A.neg.fr.recupera) + " en recuperar lo que puso: así es difícil de vender. " : "Quien la compra recuperaría lo que puso en unos " + plazo(A.neg.fr.recupera) + ". ") + "Le siguen " + a.slice(1, 3).map((x) => x.n).join(" y ") + ".",
        "Para una sucursal propia, primero " + B.n + (B.neg.su.mes > 0 ? ": dejaría unos " + usd(B.neg.su.mes) + " por mes, limpios de impuestos, y se pagaría en " + plazo(B.neg.su.recupera) + "." : ", pero con nuestros números de hoy no daría ganancia.") + (B.neg.su.recupera > LENTO ? " Es demasiado lento: antes de abrir afuera hay que bajar la inversión o vender más por sede." : "") + " Le siguen " + b.slice(1, 3).map((x) => x.n).join(" y ") + ".",
        "Donde más rinde hoy un dólar: " + tres(c) + "." + (C.eco.caro !== null && C.eco.caro < 0 ? " " + C.n + " está " + Math.abs(C.eco.caro) + " % más barato de lo normal para su ingreso." : "")
    ];
}
/* ---------- La sede tipo real: el promedio de las sucursales de Bolivia ----------
   ventas: [{ mes, filas: [{ grupo, total }] }] de los meses cerrados, del más viejo al último (en Bs).
   planilla: sede_costo/planilla. tc: Bs por dólar. modelo: fr_franquicia/_modelo ya completado con BASE.
   previo: lo último bueno ({ venta, costo }) por si hoy falta una parte. Devuelve { base, origen, guardar }. */
const normS = (s) => String(s === null || s === undefined ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const mediana = (l) => { const s = l.slice().sort((a, b) => a - b), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : 0; };
function ventaPorSede(ventas) {
    const de = {}, n = (ventas || []).length; if (n < 3) return null;
    ventas.forEach((v, i) => (v.filas || []).forEach((f) => {
        const k = normS(f.grupo), t = num(f.total); if (!k || /oficina|alto las palmas/.test(k) || !(t > 0)) return;
        const x = de[k] = de[k] || { desde: i, total: 0, ultimo: 0 }; x.total += t; if (i === n - 1) x.ultimo = t;
    }));
    /* cuenta la que vendió en el último mes cerrado; una sede nueva se promedia desde que abrió */
    let l = Object.keys(de).filter((k) => de[k].ultimo > 0).map((k) => ({ k, mes: de[k].total / (n - de[k].desde) }));
    const med = mediana(l.map((x) => x.mes)); l = l.filter((x) => x.mes >= med * 0.2);
    return l.length ? { sedes: l, prom: l.reduce((a, x) => a + x.mes, 0) / l.length, desde: ventas[0].mes, hasta: ventas[n - 1].mes } : null;
}
function costoPorSede(planilla, V) {
    const S = (planilla || {}).sedes || {}, tiene = (s, rb) => (s.lineas || []).some((x) => x.rubro === rb && x.monto > 0);
    /* solo sedes con alquiler y sueldos leídos: con una parte sola el costo saldría más bajo de lo que es */
    const l = V.sedes.filter((x) => S[x.k] && S[x.k].directo > 0 && tiene(S[x.k], "Alquiler") && tiene(S[x.k], "Sueldos"));
    if (l.length < Math.max(1, Math.ceil(V.sedes.length / 3))) return null;
    const t = (f) => l.reduce((a, x) => a + f(x), 0);
    return { parte: t((x) => S[x.k].directo) / t((x) => x.mes), comun: t((x) => num(S[x.k].repartido) || 0) / l.length, n: l.length, mes: planilla.mes || null };
}
function sedeReal(o) {
    const m = o.modelo, prev = o.previo || {}, base = Object.assign({}, m), V = ventaPorSede(o.ventas);
    const venta = V ? { bs: V.prom, n: V.sedes.length, desde: V.desde, hasta: V.hasta } : prev.venta || null;
    if (!venta || !(o.tc > 0)) return { base, origen: { venta: null, costo: null }, guardar: null };
    const hoyC = V ? costoPorSede(o.planilla, V) : null, costo = hoyC || prev.costo || null;
    base.ingresos = venta.bs / o.tc;
    /* sin costos completos se mantiene la proporción de Franquicias: mezclar ventas reales con costos de otra sede daría cualquier cosa */
    base.costos = base.ingresos * (costo ? costo.parte : m.ingresos > 0 ? m.costos / m.ingresos : 0.5);
    base.admin_propia = m.ingresos > 0 ? base.ingresos * m.admin_propia / m.ingresos : m.admin_propia;
    ["ingresos", "costos", "admin_propia"].forEach((k) => { base[k] = Math.round(base[k]); });
    return {
        base, guardar: { venta, costo },
        origen: {
            venta: { n: venta.n, desde: venta.desde, hasta: venta.hasta, viejo: !V }, tc: r1(o.tc * 10) / 10,
            costo: costo ? { n: costo.n, mes: costo.mes, comun: r0(costo.comun / o.tc), viejo: !hoyC } : null
        }
    };
}
/* Lo que Franquicias tiene cargado, completado con lo de fábrica. */
function modelo(m) {
    const base = Object.assign({}, BASE);
    Object.keys(BASE).forEach((k) => { const v = (m || {})[k]; if (typeof BASE[k] === "boolean") { if (typeof v === "boolean") base[k] = v; } else if (num(v) !== null && num(v) >= 0) base[k] = num(v); });
    return base;
}
module.exports = { modelo, sedeReal, normS, PAISES, PESOS, BASE, HAB_POR_SEDE, calcular, novedades, resumen, foto, orden, moneda, subaPrecios, negocio, recta };
