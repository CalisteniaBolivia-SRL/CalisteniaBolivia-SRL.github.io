/* =====================================================================================================
   Capital Corp · tipos de cambio de cada día, del banco central de cada país.
   Tres veces por día el servidor lee:
     · Bolivia: Banco Central de Bolivia. Tipo de cambio oficial (desde el 27/06/2026 se publica cada día según las
       operaciones de los bancos; antes era 6,96 fijo) y, para la historia, el valor referencial de venta
       (1/12/2025 al 26/06/2026).
     · Paraguay: Banco Central del Paraguay. Cotización referencial diaria del dólar.
   y lo guarda en hold_tc/AAAA-MM → { dias: { "DD": { bo, br, py } }, actualizado }. La Vista del grupo (holding.html)
   pasa cada venta a dólares con el cambio de su día. Un día ya guardado no se vuelve a tocar salvo que el banco
   lo corrija. Si un banco no responde, queda lo último guardado y se reintenta en la próxima pasada.
   ===================================================================================================== */
const admin = require("firebase-admin");
const { onSchedule } = require("firebase-functions/v2/scheduler");

if (!admin.apps.length) admin.initializeApp();
const BCB = "https://www.bcb.gob.bo/";
const BCP = "https://www.bcp.gov.py/webapps/web/cotizacion/";
const UA = { "User-Agent": "Mozilla/5.0 (compatible; tipo-de-cambio/1.0)", "Accept": "text/html,*/*" };
const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
const FLOTA_DESDE = "2026-06-27";   // primer día del tipo de cambio oficial flexible de Bolivia
const FIJO = 6.96;
const MESES_ATRAS = 8;

const n2 = (x) => String(x).padStart(2, "0");
const numero = (t) => { const v = Number(String(t).trim().replace(/\./g, "").replace(",", ".")); return v > 0 ? v : null; };
const fechaEs = (d, mes, a) => { const m = MESES[String(mes).toLowerCase()]; return m ? a + "-" + n2(m) + "-" + n2(d) : null; };

/* Bolivia, oficial: una fila por día → { "AAAA-MM-DD": 11.91 } */
function leerOficialBo(html) {
    const o = {}, re = /<tr>\s*<td>\s*(?:[a-záéíóúñ]+\s+)?(\d{1,2}) de ([a-záéíóúñ]+) de (\d{4})\s*<\/td>\s*<td>\s*(\d+(?:[.,]\d+)?)\s*<\/td>\s*<\/tr>/gi;
    let m; while ((m = re.exec(html))) { const f = fechaEs(m[1], m[2], m[3]), v = numero(m[4]); if (f && v && v > 1 && v < 1000) o[f] = v; }
    return o;
}
/* Bolivia, valor referencial de venta (serie cerrada): { fecha: 9.32 } */
function leerReferencialBo(svg) {
    const o = {}, re = /class="cell-text(?:--highlight)?">\s*(\d{1,2}) de ([a-záéíóúñ]+) de (\d{4})\s*<\/text>\s*<text[^>]*class="cell-value(?:--highlight)?">\s*([\d.,]+)\s*</gi;
    let m; while ((m = re.exec(svg))) { const f = fechaEs(m[1], m[2], m[3]), v = numero(m[4]); if (f && v && v > 1 && v < 1000) o[f] = v; }
    return o;
}
/* Paraguay: grilla del año (31 filas de día × 12 meses, «ND» sin dato) → { fecha: 6321.18 } */
function leerAnioPy(html, anio) {
    const o = {}, filas = String(html).split(/<tr[\s>]/i);
    filas.forEach((tr) => {
        const d = /<th[^>]*>\s*(\d{1,2})\s*<\/th>/i.exec(tr); if (!d) return;
        const tds = []; const re = /<td[^>]*>([^<]*)<\/td>/gi; let m; while ((m = re.exec(tr))) tds.push(m[1]);
        if (tds.length !== 12) return;
        tds.forEach((t, i) => { const v = numero(t); if (v && v > 1000 && v < 100000) o[anio + "-" + n2(i + 1) + "-" + n2(d[1])] = v; });
    });
    return o;
}
/* Junta todo por mes: { "AAAA-MM": { "DD": { bo, br, py } } }, solo desde «desde» y hasta «hoy». */
function armar(oficialBo, refBo, py, desde, hoy) {
    const meses = {}, pon = (f, k, v) => { if (f < desde || f > hoy) return; const m = meses[f.slice(0, 7)] || (meses[f.slice(0, 7)] = {}); (m[f.slice(8)] || (m[f.slice(8)] = {}))[k] = v; };
    Object.keys(oficialBo || {}).forEach((f) => { if (f >= FLOTA_DESDE) pon(f, "bo", oficialBo[f]); });
    Object.keys(refBo || {}).forEach((f) => { if (f < FLOTA_DESDE) { pon(f, "br", refBo[f]); pon(f, "bo", FIJO); } });
    Object.keys(py || {}).forEach((f) => pon(f, "py", py[f]));
    return meses;
}

async function traer(url, opciones, fetchFn) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 25000);
    try {
        const r = await (fetchFn || fetch)(url, Object.assign({ headers: UA, signal: ctl.signal }, opciones || {}));
        if (!r.ok) throw new Error(url.split("/").pop().split("?")[0] + " " + r.status);
        return await r.text();
    } finally { clearTimeout(t); }
}
const hoyEn = (tz, d) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d || new Date());

async function actualizar(ahora, fetchFn, db) {
    db = db || admin.firestore();
    const hoy = hoyEn("America/La_Paz", ahora), y = +hoy.slice(0, 4), m = +hoy.slice(5, 7);
    const d0 = new Date(Date.UTC(y, m - 1 - MESES_ATRAS, 1)), desde = d0.toISOString().slice(0, 10);
    const fallas = [], intento = (nombre, p) => p.then(null, (e) => { fallas.push(nombre + ": " + e.message); return null; });
    const anios = y === +desde.slice(0, 4) ? [y] : [+desde.slice(0, 4), y];
    const [ofi, ref, ...pys] = await Promise.all([
        intento("BCB oficial", traer(BCB + "bcb_tco_publico_ultima_cotizacion.php", null, fetchFn).then(leerOficialBo)),
        desde < FLOTA_DESDE ? intento("BCB referencial", traer(BCB + "valor_referencial_venta_svg.php", null, fetchFn).then(leerReferencialBo)) : Promise.resolve({}),
        ...anios.map((a) => intento("BCP " + a, traer(BCP + "monedas-historica", { method: "POST", headers: Object.assign({ "Content-Type": "application/x-www-form-urlencoded" }, UA), body: "anho=" + a + "&moneda=USD" }, fetchFn).then((h) => leerAnioPy(h, a))))]);
    if (ofi && !Object.keys(ofi).length) fallas.push("BCB oficial: la página no trajo ninguna fila");
    pys.forEach((p, i) => { if (p && !Object.keys(p).length && anios[i] === y) fallas.push("BCP: la página no trajo ningún día"); });
    const meses = armar(ofi, ref, Object.assign({}, ...pys.filter(Boolean)), desde, hoy), claves = Object.keys(meses);
    await Promise.all(claves.map((k) => db.collection("hold_tc").doc(k).set({ dias: meses[k], actualizado: (ahora || new Date()).toISOString() }, { merge: true })));
    const dias = claves.reduce((s, k) => s + Object.keys(meses[k]).length, 0);
    await db.collection("hold_tc_estado").doc("ultimo").set({ fecha: (ahora || new Date()).toISOString(), meses: claves.length, dias, fallas });
    if (fallas.length) console.error("cambioDia", fallas.join(" · "));
    return { meses: claves.length, dias, fallas };
}

exports.cambioDia = onSchedule({ schedule: "10 9,14,20 * * *", timeZone: "America/La_Paz", region: "southamerica-east1", timeoutSeconds: 120, memory: "256MiB", retryCount: 1, maxInstances: 2 }, async () => { await actualizar(new Date()); });
exports._internos = { leerOficialBo, leerReferencialBo, leerAnioPy, armar, actualizar };
