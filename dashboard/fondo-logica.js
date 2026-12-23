/* =====================================================================================================
   Fondo de inversión · lógica (sin pantalla; se prueba en pruebas/fondo.test.js).
   Lee la planilla «Crowdfunding» (la misma que está enlazada en Puntos de equilibrio), pestaña por pestaña:
     - «Interes Fijos»: una fila por inversión, con interés mensual o trimestral y una columna por mes.
     - «Interes por devolucion capital»: inversiones cuyo capital hay que devolver (fecha de devolución) y sus intereses.
     - «Devolucion de capital»: de acá solo sale la marca «REPROGRAMADO».
     - «Interes Compuestos»: interés trimestral.
     - «Inversionista Aislado»: el saldo crece cada trimestre (se capitaliza) y no se paga hasta el final.
     - «Hoja 21» / «Hoja 22»: financiamientos en estudio (capital, interés + capital, cuotas, mensual). No suman al fondo.
   En los meses, un monto es lo que falta pagar; 0 es pagado. La «Fecha de pago de interes» al lado es la del último
   pago: si el mes sigue con monto, se pagó una parte y el resto se debe (así suma la planilla su «Total»).
   Una fila con montos que la planilla no suma en su «Total» (ej. una garantía en revisión) queda fuera y se avisa.
   Ningún dato de inversionistas va en el repositorio: todo se lee de la planilla en vivo.
   ===================================================================================================== */
(function (raiz) {
    "use strict";

    var TABS = [
        { tab: "Interes Fijos", tipo: "fijo" },
        { tab: "Interes por devolucion capital", tipo: "devolucion" },
        { tab: "Devolucion de capital", tipo: "devolucion_detalle" },
        { tab: "Interes Compuestos", tipo: "compuesto" },
        { tab: "Inversionista Aislado", tipo: "aislado" },
        { tab: "Hoja 21", tipo: "estudio" },
        { tab: "Hoja 22", tipo: "estudio" }
    ];
    var TIPOS = {
        fijo: { nombre: "Interés fijo", ayuda: "Paga intereses cada mes o cada trimestre; el capital se queda." },
        prestamo: { nombre: "Préstamo de empresa", ayuda: "Préstamos de empresas con interés fijo." },
        devolucion: { nombre: "Devolución de capital", ayuda: "Hay que devolver el capital en una fecha; mientras tanto paga intereses." },
        compuesto: { nombre: "Interés compuesto", ayuda: "Interés trimestral sobre el capital." },
        aislado: { nombre: "Inversionista aislado", ayuda: "El saldo crece cada trimestre y se paga al final." }
    };
    var ACCIONES = [
        { id: "", nombre: "Sin decidir" },
        { id: "mantener", nombre: "Mantener" },
        { id: "renegociar", nombre: "Renegociar tasa" },
        { id: "sustituir", nombre: "Sustituir" },
        { id: "devolver", nombre: "Devolver capital" }
    ];
    var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

    /* ---------- texto ---------- */
    function sinTildes(t) { return String(t == null ? "" : t).normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
    function norm(t) { return sinTildes(t).toLowerCase().replace(/[^a-z0-9ñ ]+/g, " ").replace(/\s+/g, " ").trim(); }
    function limpio(t) { return String(t == null ? "" : t).replace(/\s+/g, " ").trim(); }

    /* ---------- números: 350000 · 350,000.00 · 350.000,00 · Bs 1.234 · 12% · (500) · - ---------- */
    function numero(v) {
        if (typeof v === "number") return isFinite(v) ? { n: v, pct: false } : null;
        var t = String(v == null ? "" : v).trim(); if (!t || /^[-–—]+$/.test(t)) return null;
        if (/^[-+]?\d+(\.\d+)?e[-+]?\d+$/i.test(t)) { var ex = Number(t); return isFinite(ex) ? { n: ex, pct: false } : null; }   // 1e-05 (restos de fórmulas)
        if (/^\d{4}-\d{1,2}-\d{1,2}|^\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4}/.test(t)) return null;   // fechas
        if (/[a-zA-Z]{3,}/.test(t.replace(/(usd|bs|gs|pyg|bob|us\$|\$u\$?)/gi, ""))) return null;
        var pct = /%\s*$/.test(t), neg = /^\(.*\)$/.test(t) || /^[^\d]*[-−]/.test(t);
        var d = t.replace(/[^\d.,]/g, ""); if (!/\d/.test(d)) return null;
        var p = d.lastIndexOf("."), c = d.lastIndexOf(",");
        if (p >= 0 && c >= 0) d = p > c ? d.replace(/,/g, "") : d.replace(/\./g, "").replace(",", ".");
        else if (c >= 0) d = /^\d{1,3}(,\d{3})+$/.test(d) ? d.replace(/,/g, "") : d.replace(/,/g, ".");
        else if (p >= 0 && /^\d{1,3}(\.\d{3})+$/.test(d)) d = d.replace(/\./g, "");
        var n = Number(d); if (!isFinite(n)) return null;
        return { n: neg ? -n : n, pct: pct };
    }
    function n(v) { var x = numero(v); return x ? x.n : null; }
    /* tasa anual como fracción: 0.24 · 24% · 24 → 0.24 */
    function tasa(v) { var x = numero(v); if (!x) return null; var t = x.pct || x.n > 1.5 ? x.n / 100 : x.n; return t > 0 ? t : null; }

    /* ---------- fechas → "YYYY-MM-DD" ---------- */
    function p2(x) { return (x < 10 ? "0" : "") + x; }
    function fecha(v) {
        if (v instanceof Date && !isNaN(v)) return v.getFullYear() + "-" + p2(v.getMonth() + 1) + "-" + p2(v.getDate());
        var t = String(v == null ? "" : v).trim(), m;
        if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t))) return valida(+m[1], +m[2], +m[3]);
        if ((m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/.exec(t))) {
            var a = +m[1], b = +m[2], y = +m[3]; if (y < 100) y += 2000;
            /* día primero (como se escribe acá); si el segundo pasa de 12, era mes/día */
            return b > 12 && a <= 12 ? valida(y, a, b) : valida(y, b, a);
        }
        return null;
    }
    function valida(y, mo, d) {
        if (y < 1990 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
        var dm = new Date(y, mo, 0).getDate(); if (d > dm) d = dm;   // «30/02/2025» → 28/02/2025
        return y + "-" + p2(mo) + "-" + p2(d);
    }
    function mesK(d) { return d.getFullYear() + "-" + p2(d.getMonth() + 1); }
    function sumarMes(k, x) { var y = +k.slice(0, 4), m = +k.slice(5, 7) - 1 + x; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + "-" + p2(m + 1); }
    function difMeses(a, b) { return (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7)); }

    /* encabezado de un mes: «Julio (2025)», «noviembre(2025)», «Abril-2023», «Enero» (con el año de la «Gestion-2025» de arriba) */
    function mesDe(txt, anioArriba) {
        var t = norm(txt).replace(/\bsetiembre\b/, "septiembre");
        var i = -1; MESES.forEach(function (m, j) { if (i < 0 && new RegExp("^" + m + "\\b").test(t)) i = j; });
        if (i < 0) return null;
        var y = /(20\d\d)/.exec(t); y = y ? +y[1] : anioArriba;
        if (!y) return null;
        if (/total/.test(t)) return null;
        return y + "-" + p2(i + 1);
    }

    /* ---------- grilla: filas de texto, sin filas vacías ---------- */
    function grilla(g) {
        return (g || []).map(function (f) { return (f || []).map(function (x) { return x instanceof Date ? x : limpio(x); }); });
    }
    function fila0(g, re) { for (var i = 0; i < Math.min(g.length, 15); i++) if ((g[i] || []).some(function (x) { return re.test(norm(x)); })) return i; return -1; }

    /* columnas de una hoja con encabezado de una o dos filas */
    function columnas(g, h) {
        var c1 = g[h] || [], c2 = g[h + 1] || [], ancho = Math.max(c1.length, c2.length), col = [];
        var segunda = c2.some(function (x) { return mesDe(x, 2000); }) && !c2.some(function (x) { return /nombre/.test(norm(x)); });
        var anio = null;
        for (var j = 0; j < ancho; j++) {
            var a = limpio(c1[j]), b = segunda ? limpio(c2[j]) : "", gy = /gesti[oó]n\s*-?\s*(20\d\d)/i.exec(sinTildes(a));
            if (gy) anio = +gy[1];
            var t = b || a, mk = mesDe(b, anio) || mesDe(a, anio);
            col.push({ j: j, t: t, n: norm(t), mes: mk });
        }
        return { col: col, desde: h + (segunda ? 2 : 1) };
    }
    function buscar(col, re, no) { for (var i = 0; i < col.length; i++) if (!col[i].mes && re.test(col[i].n) && !(no && no.test(col[i].n))) return col[i].j; return -1; }

    /* persona: el nombre sin lo que va entre paréntesis; «Prestamos Nº2 (Empresa Srl-Proyecto)» → «Empresa Srl» */
    function personaDe(nombre) {
        var t = limpio(nombre), base = limpio(t.replace(/\(.*$/, ""));
        if (/^pr[eé]stamos?\b/i.test(sinTildes(base))) {
            var m = /\(([^()\-]+)/.exec(t); if (m) return { nombre: limpio(m[1]), empresa: true };
        }
        return { nombre: base || t, empresa: false };
    }
    function clave(t) { var s = norm(t), h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return "p" + h.toString(36); }
    /* capital escrito dentro del nombre: «Garantía (… (1.000.000 ) … (500.000)» */
    function capitalDelNombre(t) {
        var s = 0, m, re = /\(\s*(\d{1,3}(?:[.,]\d{3})+|\d{4,})\s*\)/g;
        while ((m = re.exec(String(t || "")))) { var x = n(m[1]); if (x && x >= 1000) s += x; }
        return s || null;
    }

    /* ---------- leer una pestaña ---------- */
    function leerHoja(g, tipo, opt) {
        opt = opt || {};
        g = grilla(g);
        if (tipo === "estudio") return leerEstudio(g);
        var h = fila0(g, /nombre y apellido/); if (h < 0) return [];
        var cs = columnas(g, h), col = cs.col;
        var cNom = buscar(col, /nombre y apellido/), cIni = buscar(col, /fecha de inicio/);
        var cUsd = buscar(col, /(inversion|saldo capital).*(\$|usd|dolar|u)\b|^inversion u$|saldo capital dolar/, /bs/);
        if (cUsd < 0) cUsd = buscar(col, /inversion.*(usd|u)/, /bs/);
        var cBs = buscar(col, /(inversion|saldo capital).*\bbs\b|saldo capital diciembre|saldo capital \d|^saldo capital$/);
        if (cBs < 0) cBs = buscar(col, /saldo capital/, /dolar/);
        var cTc = buscar(col, /^t c$|tipo de cambio/), cTasa = buscar(col, /interes anual/), cDet = buscar(col, /detalle interes/);
        var cDia = buscar(col, /^fecha de pagos?$/), cDev = tipo === "devolucion" ? buscar(col, /^fecha$/) : -1;
        if (tipo === "devolucion_detalle") cDev = buscar(col, /^fecha de pago$/);
        var cTot = -1; col.forEach(function (c) { if (!c.mes && /^total$/.test(c.n)) cTot = c.j; });
        var cTri = buscar(col, /interes trimestral/), cMen = buscar(col, /interes mensual/);
        var meses = col.filter(function (c) { return c.mes; });
        var out = [];
        for (var i = cs.desde; i < g.length; i++) {
            var f = g[i] || [], nom = limpio(f[cNom]);
            if (!nom || !/[a-zA-Z]{2,}/.test(sinTildes(nom)) || /^total\b/i.test(nom) || /^(interes|revisar)/i.test(sinTildes(nom))) continue;
            if (tipo === "devolucion_detalle") {
                /* «Saldo Capital 31/12/AAAA» = lo que se debía al cerrar el año; cada mes después = capital devuelto ese mes;
                   «Total» = capital que falta devolver (saldo − lo devuelto). */
                var dv = {}, sumDv = 0, ultSaldo = -1, ultK = "";
                col.forEach(function (c) { if (!c.mes && /^saldo capital/.test(c.n)) ultSaldo = c.j; });
                var mSal = ultSaldo >= 0 ? /(\d{4})\s*$/.exec(col.filter(function (c) { return c.j === ultSaldo; })[0].n) : null;
                if (mSal) ultK = mSal[1] + "-12";
                meses.forEach(function (c) { if (c.j > ultSaldo && (!ultK || c.mes > ultK)) { var v = n(f[c.j]); if (v > 0) { dv[c.mes] = (dv[c.mes] || 0) + v; sumDv += v; } } });
                var saldo = ultSaldo >= 0 ? n(f[ultSaldo]) : null, tot = cTot >= 0 ? n(f[cTot]) : null;
                var pend = tot != null ? Math.max(0, tot) : saldo != null ? Math.max(0, saldo - sumDv) : null;
                out.push({ pkey: clave(personaDe(nom).nombre), nombre: nom, fila: i + 1, reprogramado: /reprog/i.test(f[0] || ""), venceCapital: fecha(f[cDev]),
                    saldoInicial: saldo, desde: ultK, devuelto: dv, devueltoTotal: sumDv, pendiente: pend });
                continue;
            }
            var per = personaDe(nom), avisos = [];
            var usd = cUsd >= 0 ? n(f[cUsd]) : null, bs = cBs >= 0 ? n(f[cBs]) : null, tc = cTc >= 0 ? n(f[cTc]) : null;
            if (!(tc > 1)) tc = null;
            var t = cTasa >= 0 ? tasa(f[cTasa]) : null;
            var det = cDet >= 0 ? norm(f[cDet]) : "";
            var frec = tipo === "aislado" ? "capitaliza" : /mensual/.test(det) ? "mensual" : /trimestral/.test(det) ? "trimestral" : tipo === "fijo" ? "mensual" : "trimestral";
            if (tipo === "fijo" && !det && cTri >= 0 && cMen >= 0) frec = "trimestral";
            var m = {}, hayMonto = false, ultimo = null;
            meses.forEach(function (c) {
                var v = n(f[c.j]), prev = col[c.j - 1], fp = prev && /fecha de pago/.test(prev.n) ? fecha(f[c.j - 1]) : null;
                if (v == null && !fp) return;
                v = v && Math.abs(v) >= 0.5 ? Math.round(v * 100) / 100 : 0;
                m[c.mes] = { monto: v, pago: fp };
                if (v > 0) { hayMonto = true; ultimo = c.mes; }
            });
            /* capital en bolivianos: el de la columna (Bs); si solo está en dólares, × tipo de cambio */
            var tcUsado = tc || opt.tc || 6.96, capital = bs > 0 ? bs : usd > 0 ? Math.round(usd * tcUsado * 100) / 100 : null;
            if (!(bs > 0) && usd > 0 && !tc) avisos.push("Dólares sin tipo de cambio: se usó " + tcUsado);
            if (!capital) { var cn = capitalDelNombre(nom); if (cn) { capital = cn; avisos.push("Capital leído del nombre (" + cn.toLocaleString("es-BO") + "): conviene ponerlo en su columna"); } }
            var saldo = null;
            if (tipo === "aislado") {
                var hoyK = opt.hoy ? mesK(opt.hoy) : null, ks = Object.keys(m).sort(), ult = null;
                ks.forEach(function (k) { if (m[k].monto > 0 && (!hoyK || k <= hoyK)) ult = k; });
                saldo = ult ? m[ult].monto : capital; m = {};   // en el aislado los meses son el saldo, no pagos
                if (ult) avisos.push("Saldo a " + ult + " (capital + intereses capitalizados)");
            }
            /* sin tasa pero con pagos: se estima con lo que se paga (monto típico × pagos por año / capital) */
            var est = false;
            if (!t && capital > 0 && hayMonto) {
                var vals = Object.keys(m).map(function (k) { return m[k].monto; }).filter(function (x) { return x > 0; }).sort(function (a, b) { return a - b; });
                var med = vals[Math.floor(vals.length / 2)];
                t = Math.round(med * (frec === "mensual" ? 12 : 4) / capital * 10000) / 10000; est = true;
                avisos.push("Tasa estimada con lo que se paga (" + Math.round(t * 1000) / 10 + " % al año)");
            }
            var fuera = tipo === "fijo" && cTot >= 0 && hayMonto && !(n(f[cTot]) > 0);
            if (fuera) avisos.push("Tiene montos por pagar pero la planilla no los suma en su «Total»: su capital cuenta en el fondo, pero esos intereses no se suman a lo que se debe hasta que se aclare");
            if (!capital && hayMonto) avisos.push("Tiene pagos pero no tiene capital en la planilla");
            if (capital > 0 && !t) avisos.push("Falta la tasa de interés");
            out.push({
                id: tipo + ":" + (i + 1), tipo: tipo === "fijo" && per.empresa ? "prestamo" : tipo, hoja: opt.tab || tipo, fila: i + 1,
                nombre: nom, persona: per.nombre, pkey: clave(per.nombre), empresa: per.empresa,
                inicio: cIni >= 0 ? fecha(f[cIni]) : null, dia: cDia >= 0 && n(f[cDia]) >= 1 && n(f[cDia]) <= 31 ? Math.round(n(f[cDia])) : null,
                frecuencia: frec, usd: usd > 0 ? usd : null, tc: usd > 0 ? tcUsado : null, capital: capital || null, saldo: saldo,
                tasa: t || null, tasaEstimada: est, venceCapital: cDev >= 0 ? fecha(f[cDev]) : null, reprogramado: false,
                meses: m, ultimoMonto: ultimo, fuera: fuera, totalHoja: cTot >= 0 ? n(f[cTot]) : null, mesesHoja: meses.map(function (c) { return c.mes; }), avisos: avisos
            });
        }
        return out;
    }

    /* «Hoja 21»: bloques con CAPITAL / INTERES +CAPITAL / CUOTAS / TIEMPO / MENSUAL, con el nombre arriba */
    function leerEstudio(g) {
        var out = [];
        g.forEach(function (f, i) {
            (f || []).forEach(function (x, j) {
                if (norm(x) !== "capital") return;
                var cap = n(f[j + 1]); if (!(cap > 0)) return;
                var nom = limpio((g[i - 1] || [])[j]) || limpio((g[i - 1] || [])[j + 1]) || "Financiamiento";
                var o = { nombre: nom, capital: cap, total: null, cuotas: null, meses: null, mensual: null };
                for (var k = i + 1; k < Math.min(g.length, i + 8); k++) {
                    var r = g[k] || [], et = norm(r[j]), v = n(r[j + 1]);
                    if (/interes.*capital/.test(et)) o.total = v; else if (et === "cuotas") o.cuotas = v; else if (et === "tiempo") o.meses = v; else if (et === "mensual") o.mensual = v;
                }
                if (o.total && !o.mensual && o.meses) o.mensual = Math.round(o.total / o.meses);
                out.push(o);
            });
        });
        return out;
    }

    /* ¿La pestaña es la que se pidió? (Si el nombre no existe, Google devuelve la primera pestaña: no se toma.) */
    function esDeTipo(g, tipo) {
        g = grilla(g); if (tipo === "estudio") return leerEstudio(g).length > 0;
        var h = fila0(g, /nombre y apellido/); if (h < 0) return false;
        var t = (g[h] || []).concat(g[h + 1] || []).map(norm).join("|");
        if (tipo === "fijo") return /detalle interes/.test(t);
        if (tipo === "devolucion") return /saldo capital/.test(t) && /(^|\|)fecha(\||$)/.test(t);
        if (tipo === "devolucion_detalle") return /saldo capital/.test(t) && /(^|\|)fecha de pago(\||$)/.test(t);
        if (tipo === "compuesto" || tipo === "aislado") return /interes trimestral/.test(t) && !/interes mensual|detalle interes|saldo capital/.test(t);
        return false;
    }

    /* ---------- juntar todas las pestañas ---------- */
    function juntar(hojas, opt) {
        opt = opt || {};
        var inv = [], det = [], est = [];
        var firmas = {};
        (hojas || []).forEach(function (h) {
            if (!h.grilla || !h.grilla.length || !esDeTipo(h.grilla, h.tipo)) { h.ok = false; return; }
            var fm = JSON.stringify(h.grilla.slice(0, 6)); if (firmas[fm]) { h.ok = false; return; } firmas[fm] = 1; h.ok = true;
            var l = leerHoja(h.grilla, h.tipo, { tc: opt.tc, hoy: opt.hoy, tab: h.tab });
            if (h.tipo === "devolucion_detalle") det = det.concat(l); else if (h.tipo === "estudio") est = est.concat(l); else inv = inv.concat(l);
        });
        var dk = {}; det.forEach(function (d) { dk[d.pkey] = d; });
        inv.forEach(function (x) {
            var d = x.tipo === "devolucion" ? dk[x.pkey] : null; if (!d) return;
            if (d.reprogramado) x.reprogramado = true;
            if (!x.venceCapital && d.venceCapital) x.venceCapital = d.venceCapital;
            /* el capital que cuenta es el que falta devolver según «Devolucion de capital» */
            if (d.pendiente != null) {
                x.capitalHoja = x.capital; x.capital = d.pendiente; x.devuelto = d.devuelto; x.devueltoTotal = d.devueltoTotal; x.saldoInicial = d.saldoInicial;
                if (d.pendiente === 0) x.avisos = x.avisos.filter(function (a) { return !/capital/i.test(a); });
            }
            d.usado = true;
        });
        det.forEach(function (d) { if (!d.usado && d.pendiente > 0) d.sinInteres = true; });
        /* financiamientos repetidos (dos pestañas iguales) fuera */
        var vistos = {}; est = est.filter(function (e) { var k = norm(e.nombre) + "|" + e.capital; if (vistos[k]) return false; vistos[k] = 1; return true; });
        return { inversiones: inv, estudio: est, devoluciones: det };
    }

    /* activa: tiene capital, saldo o algo por pagar */
    function activa(x) { return (x.capital > 0 || x.saldo > 0) && x.tasa !== 0 || Object.keys(x.meses).some(function (k) { return x.meses[k].monto > 0; }); }
    function base(x) { return x.tipo === "aislado" ? (x.saldo || x.capital || 0) : (x.capital || 0); }
    function interesAnio(x) { return x.tipo === "compuesto" && x.ultimoMonto ? cuota(x) * 4 : base(x) * (x.tasa || 0); }
    /* el compuesto paga lo que dice su planilla (no siempre capital × tasa ÷ 4): se proyecta su último pago */
    function cuota(x) { if (x.tipo === "compuesto" && x.ultimoMonto && x.meses[x.ultimoMonto]) return x.meses[x.ultimoMonto].monto; return x.frecuencia === "mensual" ? base(x) * (x.tasa || 0) / 12 : x.frecuencia === "trimestral" ? base(x) * (x.tasa || 0) / 4 : 0; }
    var TRIM = { "01": 1, "04": 1, "07": 1, "10": 1 };

    /* Lo que sale cada mes: el monto de la planilla en los meses que tiene; después, la cuota del contrato
       (mensual: todos los meses; trimestral: enero, abril, julio y octubre). El capital a devolver, en su fecha. */
    function pagoDelMes(x, k) {
        if (x.tipo === "aislado") return 0;
        var ult = x.mesesHoja.length ? x.mesesHoja.slice().sort().pop() : null;
        if (ult && k <= ult) { var c = x.meses[k]; return c && c.monto > 0 ? c.monto : 0; }   // monto = lo que falta pagar (la fecha al lado es de un pago parcial)
        if (x.frecuencia === "mensual") return cuota(x);
        if (x.frecuencia === "trimestral") return TRIM[k.slice(5, 7)] ? cuota(x) : 0;
        return 0;
    }
    function atrasos(x, hoyK) {
        var l = [];
        Object.keys(x.meses).sort().forEach(function (k) { var c = x.meses[k]; if (k < hoyK && c.monto > 0) l.push({ k: k, monto: c.monto }); });
        return l;
    }

    function resumen(invs, opt) {
        opt = opt || {};
        var hoy = opt.hoy || new Date(), hoyK = mesK(hoy), hoyD = fecha(hoy), horiz = opt.meses || 12;
        var act = invs.filter(activa), r = {
            hoyK: hoyK, inversiones: act, capital: 0, interesAnio: 0, conTasa: 0, atrasado: 0, capVencido: 0, aislado: 0, debeInteres: 0,
            prox90: 0, porTipo: {}, personas: [], calendario: [], avisos: [], usd: 0
        };
        var P = {};
        act.forEach(function (x) {
            var b = base(x), ia = interesAnio(x), at = x.fuera ? [] : atrasos(x, hoyK), atS = at.reduce(function (a, o) { return a + o.monto; }, 0);
            var venc = x.tipo === "devolucion" && x.venceCapital && x.venceCapital < hoyD && x.capital > 0 ? x.capital : 0;
            x.calc = { base: b, interesAnio: ia, cuota: cuota(x), atrasos: at, atrasado: atS, capVencido: venc, prox: null };
            for (var i = 0; i < 24 && !x.calc.prox; i++) { var k = sumarMes(hoyK, i), v = pagoDelMes(x, k); if (v > 0) x.calc.prox = { k: k, monto: v }; }
            var esteMes = !x.fuera && x.tipo !== "aislado" && x.meses[hoyK] && x.meses[hoyK].monto > 0 ? x.meses[hoyK].monto : 0;
            x.calc.debeHoy = atS + esteMes; r.debeInteres += atS + esteMes;
            r.capital += b; r.interesAnio += ia; if (x.tasa) r.conTasa += b; r.atrasado += atS; r.capVencido += venc;
            if (x.tipo === "aislado") r.aislado += b;
            if (x.usd) r.usd += x.usd;
            var t = r.porTipo[x.tipo] = r.porTipo[x.tipo] || { tipo: x.tipo, n: 0, capital: 0, interesAnio: 0, atrasado: 0 };
            t.n++; t.capital += b; t.interesAnio += ia; t.atrasado += atS; t.debeHoy = (t.debeHoy || 0) + atS + esteMes;
            var p = P[x.pkey] = P[x.pkey] || { pkey: x.pkey, nombre: x.persona, empresa: x.empresa, inversiones: [], capital: 0, interesAnio: 0, conTasa: 0, atrasado: 0, capVencido: 0, prox: null, tipos: {} };
            p.inversiones.push(x); p.capital += b; p.interesAnio += ia; if (x.tasa) p.conTasa += b; p.atrasado += atS; p.debeHoy = (p.debeHoy || 0) + atS + esteMes; p.capVencido += venc; p.tipos[x.tipo] = 1;
            if (x.calc.prox && (!p.prox || x.calc.prox.k < p.prox.k)) p.prox = { k: x.calc.prox.k, monto: x.calc.prox.monto };
            else if (x.calc.prox && p.prox && x.calc.prox.k === p.prox.k) p.prox.monto += x.calc.prox.monto;
            x.avisos.forEach(function (a) { r.avisos.push({ nombre: x.nombre, hoja: x.hoja, fila: x.fila, texto: a }); });
        });
        r.tasaProm = r.conTasa ? r.interesAnio / r.conTasa : 0;
        r.personas = Object.keys(P).map(function (k) { var p = P[k]; p.tasaProm = p.conTasa ? p.interesAnio / p.conTasa : 0; p.peso = r.capital ? p.capital / r.capital : 0; return p; })
            .sort(function (a, b) { return b.capital - a.capital; });
        /* calendario: desde este mes, horiz meses */
        for (var i = 0; i < horiz; i++) {
            var k = sumarMes(hoyK, i), mes = { k: k, interes: 0, capital: 0, detalle: [] };
            act.forEach(function (x) {
                var v = pagoDelMes(x, k); if (v > 0) { mes.interes += v; mes.detalle.push({ id: x.id, nombre: x.nombre, pkey: x.pkey, monto: v, que: "interés" }); }
                if (x.tipo === "devolucion" && x.capital > 0 && x.venceCapital && x.venceCapital.slice(0, 7) === k && x.venceCapital >= hoyD) {
                    mes.capital += x.capital; mes.detalle.push({ id: x.id, nombre: x.nombre, pkey: x.pkey, monto: x.capital, que: "capital" });
                }
            });
            mes.total = mes.interes + mes.capital;
            if (i < 3) r.prox90 += mes.total;
            r.calendario.push(mes);
        }
        r.deuda = r.capital + r.debeInteres;
        r.mensualProm = r.interesAnio / 12;
        return r;
    }

    /* Simulación: las personas marcadas se reemplazan por capital a la tasa objetivo. */
    function sustitucion(res, objetivo, marcadas) {
        var o = objetivo || 0, ahorro = 0, cap = 0;
        var ranking = res.personas.filter(function (p) { return p.capital > 0 && p.tasaProm > 0; }).map(function (p) {
            var a = Math.max(0, p.interesAnio - p.capital * o);
            return { pkey: p.pkey, nombre: p.nombre, capital: p.capital, tasa: p.tasaProm, interesAnio: p.interesAnio, ahorro: a, marcada: !!(marcadas && marcadas[p.pkey]) };
        }).sort(function (a, b) { return b.ahorro - a.ahorro || b.tasa - a.tasa; });
        ranking.forEach(function (x) { if (x.marcada) { ahorro += x.ahorro; cap += x.capital; } });
        var nuevo = res.interesAnio - ahorro;
        return { ranking: ranking, ahorro: ahorro, capital: cap, costoAntes: res.interesAnio, costoDespues: nuevo, tasaAntes: res.tasaProm, tasaDespues: res.conTasa ? nuevo / res.conTasa : 0 };
    }

    /* Qué hacer: lo más importante primero. */
    function recomendaciones(res, opt) {
        opt = opt || {}; var o = opt.objetivo || 0.15, out = [], mon = opt.mon || "Bs";
        function plata(x) { return mon + " " + Math.round(x).toLocaleString("es-BO"); }
        function pc(x) { return (Math.round(x * 1000) / 10).toLocaleString("es-BO") + " %"; }
        if (res.atrasado > 0) {
            var top = res.personas.filter(function (p) { return p.atrasado > 0; }).sort(function (a, b) { return b.atrasado - a.atrasado; });
            out.push({ tipo: "bad", titulo: "Ponerse al día con los intereses atrasados", monto: res.atrasado,
                texto: "Hay " + plata(res.atrasado) + " de intereses de meses pasados sin fecha de pago en la planilla (" + top.length + " inversionista" + (top.length === 1 ? "" : "s") + "). Los más grandes: " + top.slice(0, 3).map(function (p) { return p.nombre + " " + plata(p.atrasado); }).join(", ") + ". Si ya se pagaron, poné la fecha de pago en la planilla." });
        }
        if (res.capVencido > 0) {
            var v = res.personas.filter(function (p) { return p.capVencido > 0; }).sort(function (a, b) { return b.capVencido - a.capVencido; });
            out.push({ tipo: "bad", titulo: "Capital vencido para devolver", monto: res.capVencido,
                texto: plata(res.capVencido) + " de capital ya pasó su fecha de devolución (" + v.length + " inversionista" + (v.length === 1 ? "" : "s") + "). Armá un plan de devolución por escrito o reprogramá con fecha nueva: " + v.slice(0, 4).map(function (p) { return p.nombre + " " + plata(p.capVencido); }).join(", ") + "." });
        }
        var caros = res.personas.filter(function (p) { return p.tasaProm > o + 0.0001 && p.capital > 0; }).map(function (p) { return { p: p, a: p.interesAnio - p.capital * o }; }).sort(function (a, b) { return b.a - a.a; });
        if (caros.length) {
            var tot = caros.reduce(function (a, x) { return a + x.a; }, 0);
            out.push({ tipo: "warn", titulo: "Sustituir el capital más caro", monto: tot,
                texto: caros.length + " inversionista" + (caros.length === 1 ? " cobra" : "s cobran") + " más del " + pc(o) + " al año. Reemplazarlos por capital al " + pc(o) + " ahorra " + plata(tot) + " al año. Primero: " + caros.slice(0, 3).map(function (x) { return x.p.nombre + " (" + pc(x.p.tasaProm) + ", ahorra " + plata(x.a) + ")"; }).join("; ") + "." });
        }
        var grande = res.personas[0];
        if (grande && grande.peso >= 0.2) out.push({ tipo: "warn", titulo: "Mucho capital en una sola persona", monto: grande.capital,
            texto: grande.nombre + " tiene el " + pc(grande.peso) + " del fondo (" + plata(grande.capital) + "). Si pide su plata de golpe, la caja no aguanta: pactá un preaviso o escalonado." });
        if (res.prox90 > 0) out.push({ tipo: "info", titulo: "Preparar la caja de los próximos 3 meses", monto: res.prox90,
            texto: "Entre este mes y los 2 que vienen salen " + plata(res.prox90) + " (intereses y capital que vence). Por mes: " + res.calendario.slice(0, 3).map(function (m) { return m.k + " " + plata(m.total); }).join(" · ") + "." });
        if (res.tasaProm > o) out.push({ tipo: "info", titulo: "El fondo cuesta más que la tasa objetivo", monto: res.interesAnio,
            texto: "Tasa promedio del fondo: " + pc(res.tasaProm) + " (objetivo " + pc(o) + "). Al año se pagan " + plata(res.interesAnio) + " de intereses, " + plata(res.mensualProm) + " por mes en promedio." });
        if (res.avisos.length) out.push({ tipo: "info", titulo: "Completar la planilla", monto: null,
            texto: res.avisos.length + " dato" + (res.avisos.length === 1 ? "" : "s") + " para revisar (tasa, capital o tipo de cambio). Están abajo, en «Datos para revisar»." });
        return out;
    }

    var API = { TABS: TABS, TIPOS: TIPOS, ACCIONES: ACCIONES, numero: numero, tasa: tasa, fecha: fecha, mesDe: mesDe, personaDe: personaDe, clave: clave,
        capitalDelNombre: capitalDelNombre, esDeTipo: esDeTipo, leerHoja: leerHoja, leerEstudio: leerEstudio, juntar: juntar, activa: activa, pagoDelMes: pagoDelMes,
        resumen: resumen, sustitucion: sustitucion, recomendaciones: recomendaciones, sumarMes: sumarMes, difMeses: difMeses, mesK: mesK };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.FONDO = API;
})(typeof window !== "undefined" ? window : this);
