/* =====================================================================================================
   Franquicias · lógica (sin pantalla; se prueba en pruebas/franquicias.test.js).
   Modelo de Calistenia Company: cuota de entrada USD 25.000, regalías del 10 % de los ingresos brutos y, si toma el
   paquete administrativo (back office: lo administramos nosotros), 5,5 % más. El franquiciado pone la inversión;
   nosotros, el sistema, el software y la marca (y con back office, el soporte administrativo).
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var MODELO = { cuota_usd: 25000, regalia: 10, backoffice: 5.5 };
    function r2(n) { return Math.round(n * 100) / 100; }
    /* Lo que paga una franquicia por un mes, sobre sus ingresos brutos. */
    function liquidacion(ingresos, conBackoffice, m) {
        m = m || MODELO; var b = Number(ingresos) || 0;
        var reg = r2(b * m.regalia / 100), bo = conBackoffice ? r2(b * m.backoffice / 100) : 0;
        return { ingresos: b, regalia: reg, backoffice: bo, total: r2(reg + bo), queda: r2(b - reg - bo), pct: r2(m.regalia + (conBackoffice ? m.backoffice : 0)) };
    }
    /* Simulador para quien evalúa comprar una franquicia (moneda local; la cuota se pasa con el tipo de cambio). */
    function simular(d, m) {
        m = m || MODELO;
        var tc = Number(d.tc) || 1, cuota = m.cuota_usd * tc, inversion = (Number(d.inversion_usd) || 0) * tc;
        var l = liquidacion(d.ingresos_mes, d.backoffice, m), costos = (Number(d.costos_mes) || 0) + (d.backoffice ? 0 : (Number(d.administracion_mes) || 0));
        var utilidad = r2(l.queda - costos), total = cuota + inversion;
        return { cuota: r2(cuota), inversion: r2(inversion), totalInicial: r2(total), regalia: l.regalia, backoffice: l.backoffice, costos: r2(costos), utilidadMes: utilidad,
            margen: l.ingresos ? Math.round(utilidad / l.ingresos * 100) : null, mesesRetorno: utilidad > 0 ? Math.ceil(total / utilidad) : null, utilidadAnio: r2(utilidad * 12) };
    }
    /* Ingresos que necesita por mes para recuperar todo en N meses. */
    function ingresosPara(meses, d, m) {
        m = m || MODELO; var tc = Number(d.tc) || 1, total = m.cuota_usd * tc + (Number(d.inversion_usd) || 0) * tc;
        var queda = 1 - (m.regalia + (d.backoffice ? m.backoffice : 0)) / 100, costos = (Number(d.costos_mes) || 0) + (d.backoffice ? 0 : (Number(d.administracion_mes) || 0));
        return Math.ceil((total / meses + costos) / queda);
    }
    var API = { MODELO: MODELO, liquidacion: liquidacion, simular: simular, ingresosPara: ingresosPara };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.FRANQ = API;
})(this);
