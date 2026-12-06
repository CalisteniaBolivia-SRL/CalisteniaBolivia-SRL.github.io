/* =====================================================================================================
   Franquicias · lógica (sin pantalla; se prueba en pruebas/franquicias.test.js). Todo en dólares (USD).
   Modelo de Calistenia Company (valores por defecto; Dirección los cambia en el módulo y quedan guardados):
   cuota de entrada USD 25.000, regalías del 10 % de los ingresos brutos, fee de marketing del 2 % y, si toma el
   paquete administrativo (back office: lo administramos nosotros), 5,5 % más.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var MODELO = { cuota: 25000, regalia: 10, backoffice: 5.5, backoffice_on: true, marketing: 2, ingresos: 10000, inversion: 60000, costos: 5000, admin_propia: 1000,
        /* Inmueble (modelo McDonald's): Calistenia Company compra el local y se lo alquila al franquiciado. */
        inm_precio: 150000, inm_obra: 20000, inm_financiado: 70, inm_tasa: 9, inm_plazo: 15, inm_gastos: 1.5,
        inm_renta_base: 10, inm_renta_pct: 12, inm_alquiler: 1500, inm_plusvalia: 3, inm_contrato: 20 };
    function r2(n) { return Math.round(n * 100) / 100; }
    function num(v, d) { var t = String(v == null ? "" : v).trim().replace(",", "."); if (t === "" || typeof v === "boolean") return d; var n = Number(t); return isFinite(n) && n >= 0 ? n : d; }
    /* Junta lo guardado con los valores por defecto (lo que falte o no sea número, va por defecto). */
    function modelo(m) {
        m = m || {}; var o = {};
        Object.keys(MODELO).forEach(function (k) { o[k] = k === "backoffice_on" ? (m[k] == null ? MODELO[k] : !!m[k]) : num(m[k], MODELO[k]); });
        return o;
    }
    /* Lo que paga una franquicia por un mes, sobre sus ingresos brutos. */
    /* inm (opcional): { base, pct } si el local es de Calistenia Company → se suma la renta (el mayor entre base y %). */
    function liquidacion(ingresos, conBackoffice, m, inm) {
        m = modelo(m); var b = num(ingresos, 0);
        var reg = r2(b * m.regalia / 100), bo = conBackoffice ? r2(b * m.backoffice / 100) : 0, mk = r2(b * m.marketing / 100);
        if (inm && b > 0) { var rt = renta(b, inm.base, inm.pct); return { ingresos: b, regalia: reg, backoffice: bo, marketing: mk, renta: rt.renta, rentaAplica: rt.aplica, total: r2(reg + bo + mk + rt.renta), queda: r2(b - reg - bo - mk - rt.renta), pct: r2(m.regalia + m.marketing + (conBackoffice ? m.backoffice : 0)) }; }
        return { ingresos: b, regalia: reg, backoffice: bo, marketing: mk, renta: 0, total: r2(reg + bo + mk), queda: r2(b - reg - bo - mk), pct: r2(m.regalia + m.marketing + (conBackoffice ? m.backoffice : 0)) };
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
    /* ---------- Inmueble: compra y renta al franquiciado (formato McDonald's) ----------
       La casa matriz compra el local (con banco) y el franquiciado paga, además de regalías, una RENTA:
           renta del mes = el MAYOR entre la renta base y el % de renta sobre sus ingresos brutos
       La renta base sale del costo del inmueble: inversión × rendimiento anual exigido ÷ 12. */
    function renta(ingresos, base, pctRenta) {
        var b = num(ingresos, 0), bs = num(base, 0), p = r2(b * num(pctRenta, 0) / 100);
        return { base: bs, porcentual: p, renta: Math.max(bs, p), aplica: p > bs ? "porcentual" : "base" };
    }
    /* Cuota fija mensual de un préstamo (sistema francés). */
    function cuotaPrestamo(monto, tasaAnual, anios) {
        var n = Math.round(anios * 12), i = tasaAnual / 1200; if (!(monto > 0) || !(n > 0)) return 0;
        return r2(i > 0 ? monto * i / (1 - Math.pow(1 + i, -n)) : monto / n);
    }
    function saldoPrestamo(monto, tasaAnual, anios, mesesPagados) {
        var n = Math.round(anios * 12), i = tasaAnual / 1200, k = Math.min(mesesPagados, n); if (!(monto > 0) || k >= n) return 0;
        if (!(i > 0)) return r2(monto * (1 - k / n));
        return r2(monto * (Math.pow(1 + i, n) - Math.pow(1 + i, k)) / (Math.pow(1 + i, n) - 1));
    }
    function inmueble(m) {
        m = modelo(m); var c = calcular(m);
        var inv = r2(m.inm_precio + m.inm_obra), prestamo = r2(inv * Math.min(m.inm_financiado, 100) / 100), propio = r2(inv - prestamo);
        var base = r2(inv * m.inm_renta_base / 100 / 12), rt = renta(m.ingresos, base, m.inm_renta_pct);
        var cuota = cuotaPrestamo(prestamo, m.inm_tasa, m.inm_plazo), gastos = r2(inv * m.inm_gastos / 100 / 12), flujo = r2(rt.renta - cuota - gastos);
        var mesesC = Math.round(m.inm_contrato * 12), mesesP = Math.min(Math.round(m.inm_plazo * 12), mesesC);
        var valorFinal = r2(m.inm_precio * Math.pow(1 + m.inm_plusvalia / 100, m.inm_contrato)), saldo = saldoPrestamo(prestamo, m.inm_tasa, m.inm_plazo, mesesC);
        var rentaTotal = r2(rt.renta * mesesC), pagadoBanco = r2(cuota * mesesP), gastosTotal = r2(gastos * mesesC);
        /* el franquiciado: deja de pagar su alquiler de hoy (va dentro de sus costos) y paga la renta */
        var adm = m.backoffice_on ? 0 : m.admin_propia, alq = Math.min(m.inm_alquiler, m.costos);
        var gastosF = r2(m.costos - alq + rt.renta + adm), util = r2(m.ingresos - c.totalMes - gastosF), invF = r2(m.cuota + m.inversion);
        var antes = franquiciado(m);
        return { inversion: inv, prestamo: prestamo, propio: propio, rentaBase: base, rentaPorcentual: rt.porcentual, renta: rt.renta, aplica: rt.aplica,
            ingresosQuiebre: m.inm_renta_pct > 0 ? Math.ceil(base / (m.inm_renta_pct / 100)) : null,
            cuotaBanco: cuota, gastos: gastos, flujoMes: flujo, flujoAnio: r2(flujo * 12),
            cobertura: cuota > 0 ? r2(rt.renta / cuota) : null,
            rendimiento: inv > 0 ? r2((rt.renta - gastos) * 12 / inv * 100) : null,
            retornoPropio: propio > 0 ? r2(flujo * 12 / propio * 100) : null,
            ocupacion: m.ingresos > 0 ? r2(rt.renta / m.ingresos * 100) : null,
            porSedeMes: r2(c.totalMes + flujo), regaliasMes: c.totalMes,
            contrato: { anios: m.inm_contrato, rentaTotal: rentaTotal, pagadoBanco: pagadoBanco, gastosTotal: gastosTotal, saldoDeuda: saldo, valorInmueble: valorFinal,
                patrimonio: r2(valorFinal - saldo), ganancia: r2(rentaTotal - pagadoBanco - gastosTotal - propio + valorFinal - saldo) },
            franquiciado: { alquilerHoy: alq, renta: rt.renta, diferencia: r2(rt.renta - alq), utilidadMes: util, utilidadAntes: antes.utilidadMes, margen: m.ingresos ? r2(util / m.ingresos * 100) : null,
                paybackMeses: util > 0 ? Math.ceil(invF / util) : null, paybackAntes: antes.paybackMeses } };
    }
    /* USD 10.000 (punto de miles, también en 4 cifras). */
    function usd(n) {
        if (n == null || !isFinite(n)) return "—";
        var neg = n < 0, v = Math.abs(n), ent = Math.floor(v + 1e-9), dec = Math.round((v - ent) * 100);
        if (dec === 100) { ent++; dec = 0; }
        return (neg ? "−" : "") + "USD " + String(ent).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (dec ? "," + String(dec).padStart(2, "0") : "");
    }
    var API = { renta: renta, cuotaPrestamo: cuotaPrestamo, saldoPrestamo: saldoPrestamo, inmueble: inmueble, MODELO: MODELO, modelo: modelo, liquidacion: liquidacion, calcular: calcular, franquiciado: franquiciado, usd: usd };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.FRANQ = API;
})(this);
