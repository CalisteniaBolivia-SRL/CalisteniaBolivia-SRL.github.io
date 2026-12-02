/* =====================================================================================================
   Franquicias · lógica (sin pantalla; se prueba en pruebas/franquicias.test.js). Todo en dólares (USD).
   Modelo de Calistenia Company (valores por defecto; Dirección los cambia en el módulo y quedan guardados):
   cuota de entrada USD 25.000, regalías del 10 % de los ingresos brutos, fee de marketing del 2 % y, si toma el
   paquete administrativo (back office: lo administramos nosotros), 5,5 % más.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var MODELO = { cuota: 25000, regalia: 10, backoffice: 5.5, backoffice_on: true, marketing: 2, ingresos: 10000, inversion: 60000, costos: 5000, admin_propia: 1000 };
    function r2(n) { return Math.round(n * 100) / 100; }
    function num(v, d) { var t = String(v == null ? "" : v).trim().replace(",", "."); if (t === "" || typeof v === "boolean") return d; var n = Number(t); return isFinite(n) && n >= 0 ? n : d; }
    /* Junta lo guardado con los valores por defecto (lo que falte o no sea número, va por defecto). */
    function modelo(m) {
        m = m || {}; var o = {};
        Object.keys(MODELO).forEach(function (k) { o[k] = k === "backoffice_on" ? (m[k] == null ? MODELO[k] : !!m[k]) : num(m[k], MODELO[k]); });
        return o;
    }
    /* Lo que paga una franquicia por un mes, sobre sus ingresos brutos. */
    function liquidacion(ingresos, conBackoffice, m) {
        m = modelo(m); var b = num(ingresos, 0);
        var reg = r2(b * m.regalia / 100), bo = conBackoffice ? r2(b * m.backoffice / 100) : 0, mk = r2(b * m.marketing / 100);
        return { ingresos: b, regalia: reg, backoffice: bo, marketing: mk, total: r2(reg + bo + mk), queda: r2(b - reg - bo - mk), pct: r2(m.regalia + m.marketing + (conBackoffice ? m.backoffice : 0)) };
    }
    /* Resultado del modelo: por mes, por año y el primer año (cuota de entrada + 12 meses). */
    function calcular(m) {
        m = modelo(m);
        var l = liquidacion(m.ingresos, m.backoffice_on, m);
        return { ingresos: l.ingresos, regalia: l.regalia, backoffice: l.backoffice, marketing: l.marketing, totalMes: l.total,
            regaliaAnio: r2(l.regalia * 12), backofficeAnio: r2(l.backoffice * 12), marketingAnio: r2(l.marketing * 12), totalAnio: r2(l.total * 12),
            primerAnio: r2(m.cuota + l.total * 12), cuota: m.cuota, pct: l.pct };
    }
    /* Lo que gana el franquiciado: utilidad, margen, payback, retorno y los años 1 a 5. */
    function franquiciado(m) {
        m = modelo(m); var c = calcular(m);
        var adm = m.backoffice_on ? 0 : m.admin_propia, gastos = r2(m.costos + adm);
        var util = r2(m.ingresos - c.totalMes - gastos), inv = r2(m.cuota + m.inversion);
        var queda = 1 - c.pct / 100;
        var anios = [], acum = -inv;
        for (var a = 1; a <= 5; a++) { acum = r2(acum + util * 12); anios.push({ anio: a, utilidad: r2(util * 12), acumulado: acum }); }
        return { ingresos: m.ingresos, pagaCalistenia: c.totalMes, costos: m.costos, adminPropia: adm, gastos: gastos, utilidadMes: util, utilidadAnio: r2(util * 12),
            margen: m.ingresos ? r2(util / m.ingresos * 100) : null, inversionTotal: inv,
            paybackMeses: util > 0 ? Math.ceil(inv / util) : null, roiAnual: inv && util > 0 ? r2(util * 12 / inv * 100) : (inv ? r2(util * 12 / inv * 100) : null),
            equilibrio: queda > 0 ? Math.ceil(gastos / queda) : null,
            ingresosPara: function (meses) { return queda > 0 ? Math.ceil((inv / meses + gastos) / queda) : null; },
            anios: anios };
    }
    /* USD 10.000 (punto de miles, también en 4 cifras). */
    function usd(n) {
        if (n == null || !isFinite(n)) return "—";
        var neg = n < 0, v = Math.abs(n), ent = Math.floor(v + 1e-9), dec = Math.round((v - ent) * 100);
        if (dec === 100) { ent++; dec = 0; }
        return (neg ? "−" : "") + "USD " + String(ent).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (dec ? "," + String(dec).padStart(2, "0") : "");
    }
    var API = { MODELO: MODELO, modelo: modelo, liquidacion: liquidacion, calcular: calcular, franquiciado: franquiciado, usd: usd };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.FRANQ = API;
})(this);
