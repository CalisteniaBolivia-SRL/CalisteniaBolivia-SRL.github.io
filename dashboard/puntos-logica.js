/* =====================================================================================================
   Puntos de equilibrio · lógica (sin pantalla; se prueba en pruebas/puntos.test.js).
   Lee una planilla de Google Sheets (CSV), la limpia y la ordena: encabezados, filas sin vacíos, columnas con números,
   totales y las cifras clave (punto de equilibrio, costos fijos, préstamos, intereses…).
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    /* ---------- enlace de Google Sheets → dirección del CSV ---------- */
    function idDe(url) { var m = /\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/.exec(String(url || "")); return m ? m[1] : null; }
    function gidDe(url) { var m = /[#?&]gid=(\d+)/.exec(String(url || "")); return m ? m[1] : null; }
    function urlCsv(url) {
        var id = idDe(url); if (!id) return null; var gid = gidDe(url);
        return "https://docs.google.com/spreadsheets/d/" + id + "/gviz/tq?tqx=out:csv" + (gid ? "&gid=" + gid : "");
    }
    /* Uno o varios enlaces (uno por línea: cada pestaña de la planilla tiene su propio enlace con #gid=). */
    function enlaces(txt) {
        var vistos = {};
        return String(txt || "").split(/[\s,]+/).map(function (x) { return x.trim(); }).filter(function (x) {
            var k = idDe(x) && (idDe(x) + "|" + (gidDe(x) || "")); if (!k || vistos[k]) return false; vistos[k] = 1; return true;
        });
    }

    /* ---------- CSV ---------- */
    function csv(t) {
        var filas = [], fila = [], c = "", q = false, s = String(t || "");
        for (var i = 0; i < s.length; i++) {
            var ch = s[i];
            if (q) { if (ch === '"') { if (s[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
            else if (ch === '"') q = true;
            else if (ch === ",") { fila.push(c); c = ""; }
            else if (ch === "\n" || ch === "\r") { if (ch === "\r" && s[i + 1] === "\n") i++; fila.push(c); filas.push(fila); fila = []; c = ""; }
            else c += ch;
        }
        if (c !== "" || fila.length) { fila.push(c); filas.push(fila); }
        return filas;
    }

    /* ---------- números: "Bs 1.234,56", "$1,234.56", "12%", "(500)", "-1.200" ---------- */
    function numero(v) {
        var t = String(v == null ? "" : v).trim(); if (!t) return null;
        if (/^\d{4}-\d{1,2}-\d{1,2}|^\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}$/.test(t)) return null;   // fechas
        var pct = /%\s*$/.test(t), neg = /^\(.*\)$/.test(t) || /^-|^−/.test(t.replace(/^[^\d(−-]*/, ""));
        var d = t.replace(/[^\d.,]/g, "");
        if (!/\d/.test(d)) return null;
        if (/[a-zA-Z]{4,}/.test(t.replace(/(usd|bs|gs|pyg|bob|us\$)/gi, ""))) return null;   // texto con algún número adentro
        var p = d.lastIndexOf("."), c = d.lastIndexOf(",");
        if (p >= 0 && c >= 0) d = p > c ? d.replace(/,/g, "") : d.replace(/\./g, "").replace(",", ".");
        else if (c >= 0) d = /^\d{1,3}(,\d{3})+$/.test(d) ? d.replace(/,/g, "") : d.replace(/,/g, ".");
        else if (p >= 0 && /^\d{1,3}(\.\d{3})+$/.test(d)) d = d.replace(/\./g, "");
        var n = Number(d); if (!isFinite(n)) return null;
        n = neg ? -n : n;
        return { n: n, pct: pct };
    }

    /* ---------- ordenar una hoja ---------- */
    function ordenar(filas) {
        filas = (filas || []).map(function (f) { return f.map(function (x) { return String(x == null ? "" : x).trim(); }); })
            .filter(function (f) { return f.some(function (x) { return x !== ""; }); });
        if (!filas.length) return { titulo: "", cab: [], filas: [], num: [], totales: [], claves: [] };
        var ancho = Math.max.apply(null, filas.map(function (f) { return f.length; }));
        filas = filas.map(function (f) { while (f.length < ancho) f.push(""); return f; });
        /* columnas vacías fuera */
        var usar = []; for (var j = 0; j < ancho; j++) if (filas.some(function (f) { return f[j] !== ""; })) usar.push(j);
        filas = filas.map(function (f) { return usar.map(function (j) { return f[j]; }); });
        /* título: una primera fila con un solo texto */
        var titulo = "";
        if (filas.length > 2 && filas[0].filter(function (x) { return x; }).length === 1 && !numero(filas[0].filter(function (x) { return x; })[0])) titulo = filas.shift().filter(function (x) { return x; })[0];
        /* encabezado: la primera fila que es casi toda texto */
        var cab = filas[0], esCab = cab.filter(function (x) { return x && !numero(x); }).length >= Math.max(1, Math.ceil(cab.filter(function (x) { return x; }).length * 0.6));
        if (esCab && filas.length > 1) filas = filas.slice(1); else cab = cab.map(function (x, i) { return i === 0 ? "Concepto" : "Columna " + (i + 1); });
        cab = cab.map(function (x, i) { return x || (i === 0 ? "Concepto" : "Columna " + (i + 1)); });
        /* columnas numéricas: más de la mitad de sus celdas con valor son números */
        var num = cab.map(function (_, j) {
            var con = filas.filter(function (f) { return f[j] !== ""; }); if (!con.length) return false;
            if (SIN_SUMA.test(cab[j])) return false;   // teléfonos, NIT, C.I., N° de fila: no son montos
            return con.filter(function (f) { return numero(f[j]); }).length / con.length >= 0.6;
        });
        /* las filas que ya son «Total» no se suman otra vez */
        var esTotal = function (f) { return /^\s*(sub)?total/i.test(f[0] || ""); };
        /* Solo se suma una lista de cosas parecidas (préstamos, gastos); no una hoja de conceptos (ingresos, costos, equilibrio). */
        var lista = !filas.some(function (f) { return !esTotal(f) && CLAVE_FILA.test(f[0] || ""); });
        var totales = cab.map(function (_, j) {
            if (!lista || !num[j] || j === 0) return null;
            var l = filas.filter(function (f) { return !esTotal(f); }).map(function (f) { return numero(f[j]); }).filter(Boolean);
            if (!l.length || l.every(function (x) { return x.pct; })) return null;
            return Math.round(l.reduce(function (a, x) { return a + x.n; }, 0) * 100) / 100;
        });
        return { titulo: titulo, cab: cab, filas: filas, num: num, totales: totales, claves: claves(cab, filas, num) };
    }

    var SIN_SUMA = /contacto|tel[eé]fono|celular|whatsapp|\bnit\b|\bc\.?i\.?\b|carnet|c[oó]digo|^n[°ºo]\.?$|^#$|n[uú]mero de|nro|cuenta bancaria|^a[nñ]o$/i;
    /* Cifras clave: filas cuyo concepto es importante (primera columna) y columnas importantes (sumadas). */
    var CLAVE_FILA = /punto de equilibrio|equilibrio|costos? fijos?|gastos? fijos?|costos? variables?|margen|contribuci[oó]n|ventas|ingresos|utilidad|resultado|p[eé]rdida|ganancia|total/i;
    var CLAVE_COL = /saldo|capital|monto|pr[eé]stamo|inter[eé]s|intereses|cuota|deuda|aporte|invers/i;
    function claves(cab, filas, num) {
        var out = [];
        filas.forEach(function (f) {
            if (!CLAVE_FILA.test(f[0] || "") || out.length >= 8) return;
            for (var j = 1; j < f.length; j++) { var x = numero(f[j]); if (x) { out.push({ t: f[0], n: x.n, pct: x.pct, col: cab[j] }); break; } }
        });
        cab.forEach(function (h, j) {
            if (j === 0 || !num[j] || !CLAVE_COL.test(h) || /tasa|%/i.test(h)) return;
            var l = filas.filter(function (f) { return !/^\s*(sub)?total/i.test(f[0] || ""); }).map(function (f) { return numero(f[j]); }).filter(Boolean);
            if (l.length && !l.every(function (x) { return x.pct; })) out.push({ t: "Total " + h.toLowerCase(), n: Math.round(l.reduce(function (a, x) { return a + x.n; }, 0) * 100) / 100, col: h, suma: true });
        });
        return out;
    }


    /* ---------- columna del detalle (la que queda fija al recorrer la tabla) ---------- */
    var DETALLE = /detalle|concepto|descripci|motivo|glosa|raz[oó]n|inversor|inversionista|acreedor|prestamista|proveedor|nombre|gasto|cuenta|[ií]tem/i;
    function fija(cab) {
        for (var j = 0; j < (cab || []).length; j++) if (/detalle|concepto|descripci|motivo|glosa/i.test(cab[j])) return j;
        for (j = 0; j < (cab || []).length; j++) if (DETALLE.test(cab[j])) return j;
        return 0;
    }

    /* ---------- cuentas por pagar de la planilla del punto de equilibrio ----------
       Cada fila de gasto con monto (alquiler, sueldos, servicios, préstamos…), en el orden de la planilla.
       No entran los totales ni los resultados (punto de equilibrio, margen, ventas, utilidad). */
    var NO_PAGO = /punto de equilibrio|equilibrio|margen|contribuci[oó]n|ventas|ingresos|utilidad|resultado|ganancia|p[eé]rdida|rentabilidad/i;
    var RESUMEN = /^\s*(total\s+)?(costos?|gastos?|egresos?)(\s+(fijos?|variables?|totales?|mensual(es)?))*\s*$/i;
    function norm(s) { return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
    function pagos(h, hoja, opts) {
        if (!h || !h.cab || !h.filas.length) return [];
        var cab = h.cab, c = fija(cab), m = -1, g = -1;
        cab.forEach(function (t, j) { if (g < 0 && j !== c && /categor|rubro|grupo|tipo|clasif/i.test(t) && !h.num[j]) g = j; });
        var cand = cab.map(function (_, j) { return j; }).filter(function (j) { return j !== c && h.num[j] && !/tasa|%|fecha|d[ií]a|n[°ºo]\.?$|^#$|cantidad/i.test(cab[j]); });
        /* Planilla con un mes por columna: se toma el mes actual (si no está, el primero). */
        var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
        var esMes = function (t) { return MESES.some(function (x) { return norm(t).indexOf(x) >= 0 || norm(t).indexOf(x.slice(0, 3) + " ") === 0 || norm(t) === x.slice(0, 3); }); };
        var mesHoy = MESES[(opts && opts.mes != null ? opts.mes : new Date().getMonth())];
        var deMes = cand.filter(function (j) { return esMes(cab[j]); });
        if (deMes.length) { deMes.forEach(function (j) { if (m < 0 && (norm(cab[j]).indexOf(mesHoy) >= 0 || norm(cab[j]).slice(0, 3) === mesHoy.slice(0, 3))) m = j; }); if (m < 0) m = deMes[0]; }
        cand.forEach(function (j) { if (m < 0 && /monto|importe|total|mensual|costo|valor|pagar|saldo|cuota|bs|usd|gs|\$/i.test(cab[j])) m = j; });
        if (m < 0) m = cand[0] == null ? -1 : cand[0];
        if (m < 0) return [];
        var out = [], grupo = "", vistos = {};
        h.filas.forEach(function (f) {
            var t = (f[c] || "").trim(), x = numero(f[m]);
            var sinNumeros = !f.some(function (v, j) { return j !== c && numero(v); });
            if (t && sinNumeros && !numero(t)) { grupo = t; return; }   // fila título de un grupo («Costos fijos»)
            if (!t || !x || x.pct || x.n <= 0 || /^\s*(sub)?total/i.test(t) || NO_PAGO.test(t)) return;
            var k = (hoja || "0") + "|" + norm(t); if (vistos[k]) k += "#" + (++vistos[k]); else vistos[k] = 1;
            out.push({ k: k, concepto: t, grupo: g >= 0 && f[g] ? f[g] : grupo, monto: x.n, col: cab[m], resumen: RESUMEN.test(t) });
        });
        /* Si hay filas de detalle, las de resumen («Costos fijos 45.000») sobran: ya están sumadas en el detalle. */
        if (out.some(function (p) { return !p.resumen; })) out = out.filter(function (p) { return !p.resumen; });
        return out.map(function (p) { delete p.resumen; return p; });
    }

    function fmt(n, pct) {
        if (n == null || !isFinite(n)) return "—";
        var neg = n < 0, v = Math.abs(n), dec = pct || (v < 100 && v % 1) ? 2 : 0;
        var s = v.toFixed(dec).split("."), ent = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
        var t = ent + (s[1] && Number(s[1]) ? "," + s[1].replace(/0+$/, "") : "");
        return (neg ? "−" : "") + t + (pct ? " %" : "");
    }

    var API = { idDe: idDe, gidDe: gidDe, urlCsv: urlCsv, enlaces: enlaces, csv: csv, numero: numero, ordenar: ordenar, fmt: fmt, fija: fija, pagos: pagos, norm: norm };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.PUNTOS = API;
})(this);
