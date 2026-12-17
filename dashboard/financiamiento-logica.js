/* =====================================================================================================
   Financiamiento de franquiciados · lógica (sin pantalla; se prueba en pruebas/financiamiento.test.js).
   Todo en dólares (USD). Bolivia y Paraguay usan lo mismo. Los números son simulaciones, no ofertas.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    function r2(n) { return Math.round(n * 100) / 100; }
    function num(v, d) { var t = String(v == null ? "" : v).trim().replace(",", "."); if (t === "") return d; var n = Number(t); return isFinite(n) ? n : d; }
    /* Cuota mensual fija (sistema francés). tasa = % anual, meses = plazo total. */
    function cuota(monto, tasaAnual, meses) {
        monto = Math.max(0, num(monto, 0)); meses = Math.max(1, Math.round(num(meses, 1)));
        var i = Math.max(0, num(tasaAnual, 0)) / 100 / 12;
        if (monto === 0) return 0;
        if (i === 0) return r2(monto / meses);
        return r2(monto * i / (1 - Math.pow(1 + i, -meses)));
    }
    /* Crédito completo. gracia = meses iniciales en que solo paga el interés. */
    function credito(monto, tasaAnual, meses, gracia) {
        monto = Math.max(0, num(monto, 0)); meses = Math.max(1, Math.round(num(meses, 1)));
        gracia = Math.min(Math.max(0, Math.round(num(gracia, 0))), meses - 1);
        var i = Math.max(0, num(tasaAnual, 0)) / 100 / 12, c = cuota(monto, tasaAnual, meses - gracia), solo = r2(monto * i);
        var intereses = r2(solo * gracia + c * (meses - gracia) - monto);
        return { monto: r2(monto), cuota: c, cuotaGracia: solo, gracia: gracia, meses: meses, intereses: Math.max(0, intereses), total: r2(Math.max(0, intereses) + monto) };
    }
    /* Semáforo de cobertura: lo que le queda antes de la cuota ÷ la cuota. */
    function semaforo(cob) { return cob === null ? "ok" : cob >= 1.3 ? "ok" : cob >= 1 ? "warn" : "bad"; }
    /* Simulador. p: inversión (cuota de entrada + obra/equipos + capital de trabajo), aporte %, tasa, plazo, gracia,
       ingresos mensuales de la sede, costos operativos de la sede por mes (monto), % regalías, % fee de marketing. */
    /* Ingresos del año n = ingresos de hoy × (1 + tasa)^(n − 1). Sin crecimiento: aporte ÷ lo que queda por mes. */
    function paybackCon(propio, ing, costos, central, cuota, crec) {
        var g = Math.max(0, num(crec, 0)) / 100;
        var queda = ing - costos - central - cuota;
        if (propio <= 0) return 0;
        if (g === 0) return queda > 0 ? r2(propio / queda) : null;
        var acum = 0;
        for (var t = 1; t <= 600; t++) {
            var ingT = ing * Math.pow(1 + g, Math.floor((t - 1) / 12));
            var q = ingT - costos - ingT * (central / ing || 0) - cuota;
            if (acum + q >= propio) return r2(t - 1 + (propio - acum) / q);
            acum += q;
        }
        return null;
    }
    function simular(p) {
        p = p || {};
        var inv = Math.max(0, num(p.entrada, 0)) + Math.max(0, num(p.obra, 0)) + Math.max(0, num(p.capital, 0));
        var aporte = Math.min(100, Math.max(0, num(p.aporte, 30)));
        var propio = r2(inv * aporte / 100), financiar = r2(inv - propio);
        var cr = credito(financiar, p.tasa, p.plazo, p.gracia);
        var ing = Math.max(0, num(p.ingresos, 0));
        var costos = r2(Math.max(0, num(p.costos, 0)));           /* monto por mes: el punto de equilibrio de la sede */
        var central = r2(ing * (Math.max(0, num(p.regalia, 0)) + Math.max(0, num(p.marketing, 0))) / 100);
        var antes = r2(ing - costos - central);
        var cobertura = cr.cuota > 0 ? r2(antes / cr.cuota) : null;
        var queda = r2(antes - cr.cuota);
        var margenVar = Math.max(0, 100 - Math.max(0, num(p.regalia, 0)) - Math.max(0, num(p.marketing, 0)));
        var eq = margenVar > 0 ? r2((cr.cuota + costos) / (margenVar / 100)) : null; /* ingresos mínimos para pagar costos, central y cuota */
        return {
            inversion: r2(inv), propio: propio, financiar: financiar, credito: cr,
            ingresos: r2(ing), costos: costos, central: central, antesCuota: antes, cobertura: cobertura,
            quedaMes: queda, ingresoMinimo: eq, semaforo: semaforo(cobertura),
            paybackSin: antes > 0 ? r2(inv / antes) : null,           /* meses para recuperar si pagara todo de su bolsillo */
            paybackCon: paybackCon(propio, ing, costos, central, cr.cuota, num(p.crec, 0))   /* meses para recuperar su aporte, pagando la cuota (con la tasa de crecimiento) */
        };
    }
    /* Tres caminos a la vez. Cada escenario: { nombre, monto, tasa, plazo, gracia } → cuota y costo. */
    function comparar(escenarios, base) {
        base = base || {};
        var ing = Math.max(0, num(base.ingresos, 0));
        var antes = r2(ing - Math.max(0, num(base.costos, 0)) - ing * (Math.max(0, num(base.regalia, 0)) + Math.max(0, num(base.marketing, 0))) / 100);
        var cuotaTotal = 0, costoTotal = 0, montoTotal = 0;
        var filas = (escenarios || []).map(function (e) {
            var c = credito(e.monto, e.tasa, e.plazo, e.gracia);
            cuotaTotal += c.cuota; costoTotal += c.intereses; montoTotal += c.monto;
            return { nombre: e.nombre, monto: c.monto, cuota: c.cuota, intereses: c.intereses, plazo: c.meses, tasa: num(e.tasa, 0), gracia: c.gracia };
        });
        var cob = cuotaTotal > 0 ? r2(antes / cuotaTotal) : null;
        return { filas: filas, cuotaTotal: r2(cuotaTotal), intereses: r2(costoTotal), montoTotal: r2(montoTotal), antesCuota: antes, cobertura: cob, semaforo: semaforo(cob), quedaMes: r2(antes - cuotaTotal) };
    }
    var api = { cuota: cuota, credito: credito, simular: simular, comparar: comparar, semaforo: semaforo, num: num };
    if (typeof module !== "undefined" && module.exports) module.exports = api; else raiz.FINANC = api;
})(typeof window !== "undefined" ? window : this);
