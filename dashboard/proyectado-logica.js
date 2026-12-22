/* =====================================================================================================
   Proyectado · cálculo (sin pantalla; se prueba en pruebas/proyectado.test.js).
   Tres versiones a 12 años con la misma planilla del punto de equilibrio:
   - «limpio»: sin proveedores temporales, dietas o remuneración, créditos bancarios, préstamos por pagar ni finiquitos.
   - «normal»: todos los egresos de la planilla.
   - «crowdfunding»: el normal más los intereses del crowdfunding.
   Cada mes usa lo real si existe (ingresos del sistema; egresos de la planilla o del historial guardado) y, si no,
   la base mensual con su crecimiento anual. Lo real de los meses cerrados se guarda como historial (no se pierde
   cuando la planilla pasa al año siguiente).
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    var FUERA = /proveedor(es)?\s+temporal|dieta|remuneraci|renumeraci|credito|prestamo|finiquito/;
    var ESCENARIOS = [
        { id: "limpio", nombre: "Punto de equilibrio limpio", ayuda: "Sin proveedores temporales, dietas o remuneración, créditos bancarios, préstamos por pagar ni finiquitos." },
        { id: "normal", nombre: "Punto de equilibrio normal", ayuda: "Todos los egresos de la planilla, también los que se quitan en el limpio." },
        { id: "crowdfunding", nombre: "Normal + crowdfunding", ayuda: "Todos los egresos de la planilla más los intereses del crowdfunding." }
    ];
    var AJUSTES = { crec_ing: 5, crec_gas: 5, base_ing: "tres", base_gas: "ultimo", anios: 12, tipo_cambio: 0, interes_mes: 0 };

    function norm(s) { return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    function mesK(y, m) { return y + "-" + pad(m); }
    function r2(n) { return Math.round(n * 100) / 100; }
    /* «1.234,56», «  -   », «(500)» -> número (vacío o guion = 0) */
    function monto(v) {
        var t = String(v == null ? "" : v).trim(); if (!t || /^[-–—]+$/.test(t)) return 0;
        var neg = /^\(.*\)$/.test(t) || /^-/.test(t), d = t.replace(/[^\d.,]/g, ""); if (!d) return 0;
        var p = d.lastIndexOf("."), c = d.lastIndexOf(",");
        if (p >= 0 && c >= 0) d = p > c ? d.replace(/,/g, "") : d.replace(/\./g, "").replace(",", ".");
        else if (c >= 0) d = /^\d{1,3}(,\d{3})+$/.test(d) ? d.replace(/,/g, "") : d.replace(",", ".");
        else if (p >= 0 && /^\d{1,3}(\.\d{3})+$/.test(d)) d = d.replace(/\./g, "");
        var n = Number(d); return isFinite(n) ? (neg ? -n : n) : 0;
    }
    /* «Enero (2026)», «Ene-2026», «enero 26» -> «2026-01» (sin año: el año dado) */
    function mesDe(t, anioDef) {
        var x = norm(t); if (!x || /total/.test(x)) return null;
        var m = -1; MESES.forEach(function (n, i) { if (m < 0 && (x.indexOf(n) === 0 || x.indexOf(n.slice(0, 3)) === 0 || (n === "septiembre" && x.indexOf("set") === 0))) m = i + 1; });
        if (m < 0) return null;
        var y = /(20\d\d)/.exec(x); return mesK(y ? +y[1] : anioDef, m);
    }

    /* Grilla CSV de la pestaña resumen («DETALLE» + meses) -> { meses, rubros: [{nombre, fuera, porMes}] } o null. */
    function leerResumen(grilla, anioDef) {
        var g = (grilla || []).map(function (f) { return (f || []).map(function (x) { return String(x == null ? "" : x); }); });
        var i0 = -1; for (var i = 0; i < Math.min(g.length, 6); i++) if (/^(detalle|concepto|rubro|cuenta)s?$/.test(norm(g[i][0]))) { i0 = i; break; }
        if (i0 < 0) return null;
        var cols = [];
        g[i0].forEach(function (t, j) { if (!j) return; var k = mesDe(t, anioDef); if (k) cols.push({ j: j, k: k }); });
        if (cols.length < 2) return null;
        var rubros = [];
        for (var r = i0 + 1; r < g.length; r++) {
            var n = String(g[r][0] || "").replace(/\s+/g, " ").trim(), nn = norm(n);
            if (!nn || /^(sub)?total/.test(nn) || /^[-–—]+$/.test(nn)) continue;
            var pm = {}; cols.forEach(function (c) { pm[c.k] = r2((pm[c.k] || 0) + monto(g[r][c.j])); });
            rubros.push({ nombre: n, fuera: FUERA.test(nn), porMes: pm });
        }
        return rubros.length ? { meses: cols.map(function (c) { return c.k; }), rubros: rubros } : null;
    }
    /* Egresos por mes: «limpio» deja afuera las cinco categorías; «normal» suma todo. */
    function egresos(res, modo) {
        var m = {}; if (!res) return m;
        res.meses.forEach(function (k) { m[k] = 0; });
        res.rubros.forEach(function (r) { if (modo === "normal" || !r.fuera) Object.keys(r.porMes).forEach(function (k) { m[k] = r2((m[k] || 0) + r.porMes[k]); }); });
        return m;
    }
    /* Intereses del crowdfunding por mes, de las cifras clave «Interés al año · …» de la planilla (puntos-logica).
       Lo que está en dólares pasa a la moneda del país con el tipo de cambio de los ajustes (sin él no se suma). */
    function interesMes(claves, monedaDe, mon, tipoCambio) {
        var tot = 0, sinTC = 0, det = [];
        (claves || []).forEach(function (c) {
            if (!/^inter[eé]s al a[nñ]o/i.test(c.t || "") || !(c.n > 0)) return;
            var mo = monedaDe ? monedaDe(c.col, "", mon) : mon, v = c.n;
            if (mo === "USD") { if (!(tipoCambio > 0)) { sinTC += c.n; return; } v = c.n * tipoCambio; }
            else if (mo !== mon) return;
            tot += v; det.push({ t: c.t, anual: r2(v) });
        });
        return { mes: r2(tot / 12), anual: r2(tot), sinTipoCambioUSD: r2(sinTC), detalle: det };
    }
    function ajustes(a) {
        var o = {}; Object.keys(AJUSTES).forEach(function (k) { o[k] = a && a[k] != null && a[k] !== "" ? a[k] : AJUSTES[k]; });
        ["crec_ing", "crec_gas", "tipo_cambio", "interes_mes"].forEach(function (k) { o[k] = Number(o[k]); if (!isFinite(o[k])) o[k] = AJUSTES[k]; });
        if (["tres", "ultimo", "curso"].indexOf(o.base_ing) < 0) o.base_ing = AJUSTES.base_ing;
        if (["tres", "ultimo"].indexOf(o.base_gas) < 0) o.base_gas = AJUSTES.base_gas;
        o.anios = Math.max(1, Math.min(20, Math.round(Number(o.anios) || 12)));
        return o;
    }
    function prom(l) { return l.length ? l.reduce(function (s, x) { return s + x; }, 0) / l.length : 0; }

    /* Historial: lo real de los meses cerrados (ingresos y egresos de cada versión). Devuelve lo que hay que guardar
       y los datos completos (lo leído hoy manda; lo que ya no está en la planilla sale del historial). */
    function unirHistorial(hist, hoy, ingresos, egr) {
        hist = hist || {}; var mesHoy = hoy.slice(0, 7), nuevo = {}, cambio = false;
        Object.keys(hist).forEach(function (k) { nuevo[k] = Object.assign({}, hist[k]); });
        var meses = {}; Object.keys(ingresos || {}).concat(Object.keys(egr.limpio || {}), Object.keys(egr.normal || {})).forEach(function (k) { if (k < mesHoy) meses[k] = 1; });
        Object.keys(meses).forEach(function (k) {
            var h = nuevo[k] || {}, n = {};
            if (ingresos && ingresos[k] > 0) n.ing = Math.round(ingresos[k]);
            if (egr.limpio && k in egr.limpio) n.limpio = egr.limpio[k];
            if (egr.normal && k in egr.normal) n.normal = egr.normal[k];
            Object.keys(n).forEach(function (c) { if (h[c] !== n[c]) { h[c] = n[c]; cambio = true; } });
            if (Object.keys(h).length) nuevo[k] = h;
        });
        var ing = Object.assign({}, ingresos), lim = Object.assign({}, egr.limpio), nor = Object.assign({}, egr.normal);
        Object.keys(nuevo).forEach(function (k) {
            var h = nuevo[k];
            if (!(ing[k] > 0) && h.ing > 0) ing[k] = h.ing;
            if (!(k in lim) && h.limpio != null) lim[k] = h.limpio;
            if (!(k in nor) && h.normal != null) nor[k] = h.normal;
        });
        return { historial: nuevo, cambio: cambio, ingresos: ing, egresos: { limpio: lim, normal: nor } };
    }

    function baseIngresos(ing, mesHoy, estimadoHoy, modo) {
        var cerrados = Object.keys(ing).filter(function (k) { return k < mesHoy && ing[k] > 0; }).sort();
        if (modo === "curso" && estimadoHoy > 0) return { valor: estimadoHoy, texto: "el mes en curso estimado a fin de mes" };
        if (modo === "ultimo" && cerrados.length) { var u = cerrados[cerrados.length - 1]; return { valor: ing[u], texto: "el último mes cerrado (" + u + ")" }; }
        var t = cerrados.slice(-3); if (!t.length) return { valor: estimadoHoy || 0, texto: "el mes en curso estimado" };
        return { valor: prom(t.map(function (k) { return ing[k]; })), texto: "el promedio de " + t[0] + " a " + t[t.length - 1] };
    }
    function baseEgresos(gas, modo) {
        var con = Object.keys(gas).filter(function (k) { return gas[k] > 0; }).sort();
        if (!con.length) return { valor: 0, texto: "sin egresos en la planilla" };
        if (modo === "tres") { var t = con.slice(-3); return { valor: prom(t.map(function (k) { return gas[k]; })), texto: "el promedio de " + t[0] + " a " + t[t.length - 1] }; }
        var u = con[con.length - 1]; return { valor: gas[u], texto: "el último mes de la planilla (" + u + ")" };
    }

    /* Proyección mes a mes y por año. d = { ingresos, egresos (de la versión), extraMes (intereses), hoy, ajustes } */
    function proyectar(d) {
        var A = ajustes(d.ajustes), hoy = d.hoy, mesHoy = hoy.slice(0, 7), y0 = +hoy.slice(0, 4);
        var diasMes = new Date(Date.UTC(y0, +hoy.slice(5, 7), 0)).getUTCDate(), dia = +hoy.slice(8, 10);
        var ing = d.ingresos || {}, gas = d.egresos || {}, extra = d.extraMes || 0;
        var realHoy = ing[mesHoy] || 0, estHoy = dia > 0 ? realHoy / dia * diasMes : realHoy;
        var bi = baseIngresos(ing, mesHoy, estHoy, A.base_ing), bg = baseEgresos(gas, A.base_gas);
        var desde = Object.keys(ing).concat(Object.keys(gas)).filter(function (k) { return k < mesHoy; }).sort()[0], yIni = desde ? Math.min(y0, +desde.slice(0, 4)) : y0;
        var meses = [], anios = [], acum = 0;
        for (var y = yIni; y <= y0 + A.anios; y++) {
            var k0 = y - y0, fi = Math.pow(1 + A.crec_ing / 100, Math.max(0, k0)), fg = Math.pow(1 + A.crec_gas / 100, Math.max(0, k0));
            var Y = { anio: y, ingresos: 0, egresos: 0, realIng: 0, realGas: 0 };
            for (var m = 1; m <= 12; m++) {
                var k = mesK(y, m), o = { mes: k };
                if (k < mesHoy) { o.ingresos = ing[k] || 0; o.fuenteIng = "real"; }
                else if (k === mesHoy) { o.ingresos = Math.max(realHoy, estHoy); o.fuenteIng = "curso"; o.realHasta = realHoy; }
                else { o.ingresos = bi.valor * fi; o.fuenteIng = "proy"; }
                if (k in gas) { o.egresos = gas[k]; o.fuenteGas = "real"; } else { o.egresos = bg.valor * fg; o.fuenteGas = "proy"; }
                o.egresos += extra; o.extra = extra;
                o.resultado = o.ingresos - o.egresos;
                meses.push(o);
                Y.ingresos += o.ingresos; Y.egresos += o.egresos;
                if (o.fuenteIng !== "proy") Y.realIng++;
                if (o.fuenteGas !== "proy") Y.realGas++;
            }
            Y.resultado = Y.ingresos - Y.egresos; acum += Y.resultado; Y.acumulado = acum;
            Y.margen = Y.ingresos ? Y.resultado / Y.ingresos : null;
            Y.fuente = Y.realIng === 12 && Y.realGas === 12 ? "real" : Y.realIng || Y.realGas ? "mixto" : "proy";
            anios.push(Y);
        }
        var gMes = bg.valor + extra;
        return { ajustes: A, baseIng: bi, baseGas: bg, extraMes: extra, meses: meses, anios: anios, mesHoy: mesHoy, estimadoHoy: estHoy, realHoy: realHoy,
            equilibrio: { egresoMes: gMes, ingresoMes: bi.valor, cobertura: gMes ? bi.valor / gMes : null, margenMes: bi.valor - gMes } };
    }

    var API = { FUERA: FUERA, ESCENARIOS: ESCENARIOS, AJUSTES: AJUSTES, norm: norm, monto: monto, mesDe: mesDe, leerResumen: leerResumen, egresos: egresos, interesMes: interesMes, ajustes: ajustes, unirHistorial: unirHistorial, baseIngresos: baseIngresos, baseEgresos: baseEgresos, proyectar: proyectar };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    raiz.PROYECTADO = API;
})(typeof window !== "undefined" ? window : globalThis);
