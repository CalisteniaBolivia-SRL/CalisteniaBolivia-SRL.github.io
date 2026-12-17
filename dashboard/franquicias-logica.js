/* =====================================================================================================
   Franquicias · lógica (sin pantalla; se prueba en pruebas/franquicias.test.js). Todo en dólares (USD).
   Modelo de Calistenia Company (valores por defecto; Dirección los cambia en el módulo y quedan guardados):
   cuota de entrada USD 25.000, regalías del 10 % de los ingresos brutos, fee de marketing del 2 % y, si toma el
   paquete administrativo (back office: lo administramos nosotros), 5,5 % más.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var MODELO = { cuota: 25000, regalia: 10, backoffice: 5.5, backoffice_on: true, marketing: 2, ingresos: 10000, inversion: 60000, costos: 5000, admin_propia: 1000, software: 0,
        /* Inmueble (modelo McDonald's): Calistenia Company compra el local y se lo alquila al franquiciado. */
        inm_precio: 150000, inm_obra: 20000, inm_financiado: 70, inm_tasa: 9, inm_plazo: 15, inm_gastos: 1.5,
        inm_compra: false, inm_renta_base: 10, inm_renta_pct: 12, inm_alquiler: 1500, inm_plusvalia: 3, inm_contrato: 20,
        /* Proyección a 5 años de la red: aperturas por año, cuántas con local nuestro, crecimiento y nuestro costo por sede. */
        proy_hoy: 0, proy_a1: 1, proy_a2: 2, proy_a3: 3, proy_a4: 4, proy_a5: 5, proy_inm: 50, proy_crec: 5, proy_costo: 500 };
    function r2(n) { return Math.round(n * 100) / 100; }
    function num(v, d) { var t = String(v == null ? "" : v).trim().replace(",", "."); if (t === "" || typeof v === "boolean") return d; var n = Number(t); return isFinite(n) && n >= 0 ? n : d; }
    /* Junta lo guardado con los valores por defecto (lo que falte o no sea número, va por defecto). */
    function modelo(m) {
        m = m || {}; var o = {};
        Object.keys(MODELO).forEach(function (k) { o[k] = (k === "backoffice_on" || k === "inm_compra") ? (m[k] == null ? MODELO[k] : !!m[k]) : num(m[k], MODELO[k]); });
        /* Moneda de la regla: "USD" (por defecto) o "LOCAL" (Bs en Bolivia, Gs en Paraguay). Los montos se guardan siempre en USD. */
        o.moneda = m.moneda === "LOCAL" ? "LOCAL" : "USD";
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
    /* Renta que nos pagaría el franquiciado si compramos el local (parte 3 del módulo). */
    function rentaLocal(m) {
        var inv = r2(m.inm_precio + m.inm_obra), base = r2(inv * m.inm_renta_base / 100 / 12);
        return renta(m.ingresos, base, m.inm_renta_pct);
    }
    /* Si compramos el local (inm_compra), la renta reemplaza el alquiler que paga hoy (dentro de sus costos). */
    function franquiciado(m) {
        m = modelo(m); var c = calcular(m);
        var adm = m.backoffice_on ? 0 : m.admin_propia;
        var rl = m.inm_compra ? rentaLocal(m).renta : 0, alq = m.inm_compra ? Math.min(m.inm_alquiler, m.costos) : 0;
        var gastos = r2(m.costos - alq + rl + adm + m.software);
        var util = r2(m.ingresos - c.totalMes - gastos), inv = r2(m.cuota + m.inversion);
        var queda = 1 - c.pct / 100;
        var anios = [], acum = -inv;
        for (var a = 1; a <= 5; a++) { acum = r2(acum + util * 12); anios.push({ anio: a, utilidad: r2(util * 12), acumulado: acum }); }
        return { ingresos: m.ingresos, pagaCalistenia: c.totalMes, costos: m.costos, adminPropia: adm, gastos: gastos, utilidadMes: util, utilidadAnio: r2(util * 12),
            conLocal: !!m.inm_compra, alquilerReemplazado: alq, rentaLocal: rl,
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
        var valorFinal = r2(inv * Math.pow(1 + m.inm_plusvalia / 100, m.inm_contrato)), saldo = saldoPrestamo(prestamo, m.inm_tasa, m.inm_plazo, mesesC);
        var rentaTotal = r2(rt.renta * mesesC), pagadoBanco = r2(cuota * mesesP), gastosTotal = r2(gastos * mesesC);
        /* el franquiciado: deja de pagar su alquiler de hoy (va dentro de sus costos) y paga la renta */
        /* Esta parte siempre muestra el caso con el local nuestro; «antes» es sin local. */
        var alq = Math.min(m.inm_alquiler, m.costos);
        var conLocal = franquiciado(Object.assign({}, m, { inm_compra: true })), util = conLocal.utilidadMes, invF = r2(m.cuota + m.inversion);
        var antes = franquiciado(Object.assign({}, m, { inm_compra: false }));
        return { inversion: inv, prestamo: prestamo, propio: propio, rentaBase: base, rentaPorcentual: rt.porcentual, renta: rt.renta, aplica: rt.aplica,
            ingresosQuiebre: m.inm_renta_pct > 0 ? r2(base / (m.inm_renta_pct / 100)) : null,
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
    /* ---------- Proyección financiera de Calistenia Company como franquiciante, año por año ----------
       Supuestos (se dicen en la pantalla):
       - Las sedes que abren en un año trabajan medio año ese año (abren, en promedio, a mitad de año).
       - Los ingresos por sede crecen proy_crec % por año desde los ingresos del modelo.
       - proy_inm % de las sedes nuevas van con local nuestro: se compra al abrir, con el préstamo del modelo.
       - Las franquicias que ya operan hoy (proy_hoy) pagan regalías todo el año y no tienen local nuestro.
       - proy_costo: lo que nos cuesta atender cada sede por mes (soporte, sistema, administración). */
    function proyeccion(m, anios) {
        m = modelo(m); var N = anios || 5, g = m.proy_crec / 100;
        var inv = r2(m.inm_precio + m.inm_obra), prestamo = r2(inv * Math.min(m.inm_financiado, 100) / 100), propio = r2(inv - prestamo);
        var base = r2(inv * m.inm_renta_base / 100 / 12), cuota = cuotaPrestamo(prestamo, m.inm_tasa, m.inm_plazo), gastoMes = r2(inv * m.inm_gastos / 100 / 12), nP = Math.round(m.inm_plazo * 12);
        var ap = [], inm = [], apAc = 0, inmAc = 0, y, a;
        for (y = 1; y <= N; y++) { var n = Math.round(m["proy_a" + y] || 0); apAc += n; var t = Math.round(apAc * Math.min(m.proy_inm, 100) / 100); ap.push(n); inm.push(t - inmAc); inmAc = t; }
        var filas = [], acum = 0, sedes = Math.round(m.proy_hoy), conLocal = 0, peor = 0;
        var tot = { ventas: 0, cuotas: 0, regalia: 0, backoffice: 0, marketing: 0, renta: 0, ingresos: 0, banco: 0, gastos: 0, costo: 0, resultado: 0, capital: 0, flujo: 0 };
        for (y = 1; y <= N; y++) {
            var ing = r2(m.ingresos * Math.pow(1 + g, y - 1)), sedeMeses = Math.round(m.proy_hoy) * 12, inmMeses = 0, banco = 0, deuda = 0, valor = 0;
            for (a = 1; a <= y; a++) {
                var meses = a < y ? 12 : 6, antes = a < y ? (y - a) * 12 - 6 : 0;
                sedeMeses += ap[a - 1] * meses; inmMeses += inm[a - 1] * meses;
                banco += inm[a - 1] * cuota * (Math.min(antes + meses, nP) - Math.min(antes, nP));
                deuda += inm[a - 1] * saldoPrestamo(prestamo, m.inm_tasa, m.inm_plazo, antes + meses);
                valor += inm[a - 1] * m.inm_precio * Math.pow(1 + m.inm_plusvalia / 100, y - a + 0.5);
            }
            sedes += ap[y - 1]; conLocal += inm[y - 1];
            var ventas = r2(ing * sedeMeses), rtMes = renta(ing, base, m.inm_renta_pct).renta;
            var f = { anio: y, aperturas: ap[y - 1], compras: inm[y - 1], sedes: sedes, conLocal: conLocal, ingresosSede: ing, ventas: ventas,
                cuotas: r2(ap[y - 1] * m.cuota), regalia: r2(ventas * m.regalia / 100), backoffice: m.backoffice_on ? r2(ventas * m.backoffice / 100) : 0, marketing: r2(ventas * m.marketing / 100),
                renta: r2(rtMes * inmMeses), banco: r2(banco), gastos: r2(gastoMes * inmMeses), costo: r2(m.proy_costo * sedeMeses), capital: r2(inm[y - 1] * propio),
                deuda: r2(deuda), valor: r2(valor), patrimonio: r2(valor - deuda) };
            f.ingresos = r2(f.cuotas + f.regalia + f.backoffice + f.marketing + f.renta);
            f.resultado = r2(f.ingresos - f.banco - f.gastos - f.costo);
            f.flujo = r2(f.resultado - f.capital); acum = r2(acum + f.flujo); f.acumulado = acum; if (acum < peor) peor = acum;
            Object.keys(tot).forEach(function (k) { tot[k] = r2(tot[k] + f[k]); });
            filas.push(f);
        }
        var ult = filas[N - 1];
        return { anios: filas, total: tot, acumulado: acum, cajaNecesaria: r2(-peor), sedes: ult.sedes, conLocal: ult.conLocal, patrimonio: ult.patrimonio, deuda: ult.deuda, valor: ult.valor,
            supuestos: { inversion: inv, propio: propio, prestamo: prestamo, cuotaBanco: cuota, rentaBase: base } };
    }
    /* USD 10.000 (punto de miles, también en 4 cifras). */
    function usd(n) {
        if (n == null || !isFinite(n)) return "—";
        var neg = n < 0, v = Math.abs(n), ent = Math.floor(v + 1e-9), dec = Math.round((v - ent) * 100);
        if (dec === 100) { ent++; dec = 0; }
        return (neg ? "−" : "") + "USD " + String(ent).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (dec ? "," + String(dec).padStart(2, "0") : "");
    }
    /* ---------- Escenario: vender una sede propia como franquicia (proyección a 12 meses) ----------
       Se pierde el ingreso de la sede y sus costos; entran la regalía y, si lo toma, el fee de administración.
       Con lo que entra por la venta se pagan los préstamos elegidos: esas cuotas dejan de salir.
       Todo en la moneda del país; los préstamos en USD se pasan con el tipo de cambio. */
    function nrm(t) { return String(t == null ? "" : t).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim(); }
    function nLibre(t) {
        var x = String(t == null ? "" : t).replace(/[^\d.,\-]/g, ""); if (!/\d/.test(x)) return null;
        var p = x.lastIndexOf("."), c = x.lastIndexOf(",");
        if (p >= 0 && c >= 0) x = p > c ? x.replace(/,/g, "") : x.replace(/\./g, "").replace(",", ".");
        else if (c >= 0) x = /,\d{3}(,|$)/.test(x) ? x.replace(/,/g, "") : x.replace(",", ".");
        else if (/^\-?\d{1,3}(\.\d{3})+$/.test(x)) x = x.replace(/\./g, "");
        var n = Number(x); return isFinite(n) ? n : null;
    }
    var MES_AB = { ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12 };
    /* «Nov-26», «ene-27», «Enero (2027)», «01/2027», «01/11/2026» → "2026-11" */
    function mesDe(t) {
        var x = nrm(t), r, k = function (y, m) { y = +y; if (y < 100) y += 2000; return m >= 1 && m <= 12 && y > 2000 && y < 2100 ? y + "-" + String(m).padStart(2, "0") : null; };
        if ((r = /(?:^|\s)([a-z]{3})[a-z]*\.?[\s\-\/(]+(\d{4}|\d{2})\)?$/.exec(x)) && MES_AB[r[1]]) return k(r[2], MES_AB[r[1]]);
        if ((r = /^(\d{4})-(\d{1,2})(-\d{1,2})?$/.exec(x))) return k(r[1], +r[2]);
        if ((r = /^(?:\d{1,2}[\/.-])?(\d{1,2})[\/.-](\d{4})$/.exec(x))) return k(r[2], +r[1]);
        return null;
    }
    /* Planilla de préstamos (una fila por préstamo, una columna por mes) → { lista, tc }.
       lista: [{ id, n, grupo, acreedor, moneda: "USD" | "LOCAL", saldo, atrasos, tasa, frecuencia, cuotas: { "2027-01": monto } }]
       tc: tipo de cambio que usa la planilla, si trae el total en las dos monedas y el total general. */
    function prestamos(grilla) {
        var g = (grilla || []).map(function (f) { return (f || []).map(function (x) { return String(x == null ? "" : x).trim(); }); }), cab = -1, c = {};
        for (var i = 0; i < g.length && cab < 0; i++) {
            var n = g[i].map(nrm);
            if (n.some(function (t) { return /saldo/.test(t); }) && n.some(function (t) { return /acreedor|inversor|detalle/.test(t); })) {
                cab = i; c.meses = [];
                n.forEach(function (t, j) {
                    /* la cabecera puede venir pegada al título de arriba: se mira cómo termina cada celda */
                    if (c.saldo == null && /saldo( capital)?$/.test(t)) c.saldo = j; else if (c.acre == null && /(acreedor|inversor)( \/ detalle)?$|detalle$/.test(t)) c.acre = j;
                    else if (c.grupo == null && /grupo$/.test(t)) c.grupo = j; else if (c.mon == null && /moneda$/.test(t)) c.mon = j;
                    else if (c.tasa == null && /tasa( anual)?$/.test(t)) c.tasa = j; else if (c.frec == null && /frecuencia$/.test(t)) c.frec = j;
                    else if (c.atr == null && /(^| )atrasos?$/.test(t)) c.atr = j; else { var m = mesDe(g[i][j]); if (m) c.meses.push({ j: j, m: m }); }
                });
            }
        }
        if (cab < 0 || c.saldo == null || c.acre == null) return { lista: [], tc: null };
        var lista = [], tot = {}, tc = null;
        for (var q = cab + 1; q < g.length; q++) {
            var f = g[q], num = nLibre(f[0]), acre = f[c.acre] || "", saldo = nLibre(f[c.saldo]) || 0;
            if (/^total\b/i.test(acre)) { tot[/usd|\$|dolar/i.test(acre + " " + (f[c.mon] || "")) ? "usd" : "loc"] = saldo; continue; }
            if (tot.usd > 0 && tot.loc > 0 && tc == null && !acre && saldo > tot.loc) { var x = (saldo - tot.loc) / tot.usd; if (x > 1) tc = r2(x); continue; }
            if (num == null || !/^\d+$/.test(f[0]) || !acre) continue;
            var cuotas = {}, atr = c.atr != null ? (nLibre(f[c.atr]) || 0) : 0, hay = false;
            c.meses.forEach(function (mm) { var v = nLibre(f[mm.j]); if (v > 0) { cuotas[mm.m] = r2((cuotas[mm.m] || 0) + v); hay = true; } });
            if (!(saldo > 0) && !(atr > 0) && !hay) continue;
            lista.push({ id: "p" + f[0] + "_" + nrm(acre).replace(/[^a-z0-9]+/g, "").slice(0, 24), n: num, grupo: c.grupo != null ? f[c.grupo] : "", acreedor: acre,
                moneda: /usd|\$|dolar/i.test(c.mon != null ? f[c.mon] : "") ? "USD" : "LOCAL", saldo: saldo, atrasos: atr,
                tasa: c.tasa != null ? nLibre(f[c.tasa]) : null, frecuencia: c.frec != null ? f[c.frec] : "", cuotas: cuotas });
        }
        return { lista: lista, tc: tc };
    }
    function mesesDesde(ini, n) { var y = +ini.slice(0, 4), m = +ini.slice(5, 7), o = []; for (var i = 0; i < n; i++) { o.push(y + "-" + String(m).padStart(2, "0")); if (++m > 12) { m = 1; y++; } } return o; }
    /* p: { inicio "AAAA-MM", n (12), tc, empresa: { ingresos, costos } por mes, sede: { ingresos, costos } por mes,
            franquicia: { ingresos, regalia %, fee %, conFee }, entra (lo que entra por la venta, moneda del país),
            prestamos: lista de prestamos(), pagar: { id: true } } */
    function escenario(p) {
        p = p || {}; var tc = Number(p.tc) > 0 ? Number(p.tc) : 1, ms = mesesDesde(p.inicio, p.n || 12), e = p.empresa || {}, s = p.sede || {}, fq = p.franquicia || {}, pagar = p.pagar || {};
        var cv = function (l, v) { return l.moneda === "USD" ? v * tc : v; }, L = (p.prestamos || []).map(function (l) {
            var c12 = 0; ms.forEach(function (m) { c12 += l.cuotas[m] || 0; });
            return { id: l.id, n: l.n, grupo: l.grupo, acreedor: l.acreedor, moneda: l.moneda, tasa: l.tasa, frecuencia: l.frecuencia, saldo: l.saldo, atrasos: l.atrasos, cuotas12: r2(c12),
                deuda: r2(cv(l, l.saldo + l.atrasos)), cuotas12Local: r2(cv(l, c12)), paga: !!pagar[l.id], src: l };
        });
        var reg = r2((Number(fq.ingresos) || 0) * (Number(fq.regalia) || 0) / 100), fee = fq.conFee ? r2((Number(fq.ingresos) || 0) * (Number(fq.fee) || 0) / 100) : 0;
        var pago = 0, deudaAntes = 0; L.forEach(function (l) { deudaAntes += l.deuda; if (l.paga) pago += l.deuda; });
        var entra = Number(p.entra) || 0, sobra = r2(entra - pago), acH = 0, acV = sobra, T = { hoy: { ingresos: 0, costos: 0, prestamos: 0, resultado: 0 }, venta: { ingresos: 0, regalia: 0, fee: 0, costos: 0, prestamos: 0, resultado: 0 } };
        var filas = ms.map(function (m) {
            var cH = 0, cV = 0; L.forEach(function (l) { var v = cv(l, l.src.cuotas[m] || 0); cH += v; if (!l.paga) cV += v; });
            var h = { ingresos: r2(Number(e.ingresos) || 0), costos: r2(Number(e.costos) || 0), prestamos: r2(cH) }; h.resultado = r2(h.ingresos - h.costos - h.prestamos); acH = r2(acH + h.resultado); h.acumulado = acH;
            var v = { ingresos: r2(h.ingresos - (Number(s.ingresos) || 0)), regalia: reg, fee: fee, costos: r2(h.costos - (Number(s.costos) || 0)), prestamos: r2(cV) };
            v.resultado = r2(v.ingresos + reg + fee - v.costos - v.prestamos); acV = r2(acV + v.resultado); v.acumulado = acV;
            Object.keys(T.hoy).forEach(function (k) { T.hoy[k] = r2(T.hoy[k] + h[k]); }); Object.keys(T.venta).forEach(function (k) { T.venta[k] = r2(T.venta[k] + v[k]); });
            return { mes: m, hoy: h, venta: v, diferencia: r2(v.resultado - h.resultado) };
        });
        L.forEach(function (l) { delete l.src; });
        return { meses: ms, filas: filas, total: T, diferencia12: r2(T.venta.resultado - T.hoy.resultado), regaliaMes: reg, feeMes: fee,
            /* lo que la sede dejaba por mes contra lo que deja como franquicia */
            sedeDejaba: r2((Number(s.ingresos) || 0) - (Number(s.costos) || 0)), franquiciaDeja: r2(reg + fee),
            entra: r2(entra), pagoPrestamos: r2(pago), sobra: sobra, cajaFinal: acV, acumuladoHoy: acH,
            deudaAntes: r2(deudaAntes), deudaDespues: r2(deudaAntes - pago), cuotasQueSeVan: r2(T.hoy.prestamos - T.venta.prestamos), prestamos: L };
    }

    /* ---------- El franquiciado que compra la sede: estado proyectado e indicadores ----------
       p: { inversion (precio + cuota de entrada), ingresos, regalia %, fee %, conFee, marketing %, costos (por mes),
            descuento (% anual, para el VAN), anios (horizonte de TIR y VAN), inicio "AAAA-MM" }
       Sin valor de reventa al final: TIR y VAN salen solo de lo que deja la operación. */
    /* Franquiciado de una sede (vender una sede). La tasa de crecimiento sube los INGRESOS cada año
       (ingresos del año n = ingresos de hoy × (1 + tasa)^(n − 1)); los costos se quedan como hoy. */
    function franquiciadoSede(p) {
        p = p || {};
        var ing = Number(p.ingresos) || 0, inv = Number(p.inversion) || 0, anios = Math.max(1, Math.round(Number(p.anios) || 5)), d = Number(p.descuento) || 0;
        var g = Math.max(0, Number(p.crec) || 0) / 100, rg = Number(p.regalia) || 0, fe = Number(p.fee) || 0, mkp = Number(p.marketing) || 0;
        var cos = r2(Number(p.costos) || 0), n = anios * 12;
        var fila = function (mes, y) {
            var i = r2(ing * Math.pow(1 + g, y - 1)), reg = r2(i * rg / 100), fee = p.conFee ? r2(i * fe / 100) : 0, mk = r2(i * mkp / 100);
            return { mes: mes, ingresos: i, regalia: reg, fee: fee, marketing: mk, costos: cos, utilidad: r2(i - reg - fee - mk - cos) };
        };
        var todos = mesesDesde(p.inicio || "2027-01", n).map(function (m, t) { return fila(m, Math.floor(t / 12) + 1); });
        var ac = -inv; todos.forEach(function (x) { ac = r2(ac + x.utilidad); x.acumulado = ac; });
        var flujos = todos.map(function (x) { return x.utilidad; }), total = r2(flujos.reduce(function (a, v) { return a + v; }, 0));
        var util = todos[0].utilidad;
        var van = function (tasaMes) { var v = -inv; for (var t = 1; t <= n; t++) v += flujos[t - 1] / Math.pow(1 + tasaMes, t); return v; };
        var tir = null;
        if (inv > 0 && total > inv) { var lo = 0, hi = 1; while (van(hi) > 0 && hi < 64) hi *= 2; for (var i = 0; i < 80; i++) { var mid = (lo + hi) / 2; if (van(mid) > 0) lo = mid; else hi = mid; } tir = r2((Math.pow(1 + lo, 12) - 1) * 100); }
        else if (inv > 0 && total > 0) { var a = -0.99, b = 0; for (var j = 0; j < 80; j++) { var m2 = (a + b) / 2; if (van(m2) > 0) a = m2; else b = m2; } tir = r2((Math.pow(1 + a, 12) - 1) * 100); }
        /* payback: primer mes en que lo acumulado cubre la inversión */
        var pb = null, cum = 0; if (inv <= 0) pb = 0; else for (var k = 0; k < n; k++) { cum += flujos[k]; if (cum >= inv) { pb = k + 1; break; } }
        var porAnio = [], ac2 = -inv;
        for (var y = 1; y <= anios; y++) { var u = r2(todos.slice((y - 1) * 12, y * 12).reduce(function (a, x) { return a + x.utilidad; }, 0)); ac2 = r2(ac2 + u); porAnio.push({ anio: y, utilidad: u, acumulado: ac2 }); }
        var utilAnio = porAnio[0].utilidad, ingAnio = r2(todos.slice(0, 12).reduce(function (a, x) { return a + x.ingresos; }, 0));
        return { inversion: r2(inv), ingresos: r2(ing), regalia: r2(ing * rg / 100), fee: p.conFee ? r2(ing * fe / 100) : 0, marketing: r2(ing * mkp / 100), costos: cos, pagaCalistenia: r2(ing * (rg + mkp + (p.conFee ? fe : 0)) / 100),
            utilidadMes: util, utilidadAnio: utilAnio,
            margen: ing ? r2(util / ing * 100) : null, paybackMeses: pb, roiAnual: inv > 0 ? r2(utilAnio / inv * 100) : null,
            tir: tir, van: r2(van(Math.pow(1 + d / 100, 1 / 12) - 1)), anios: anios, descuento: d, crec: g * 100,
            meses: todos.slice(0, 12), mesesAnios: todos, porAnio: porAnio };
    }
    var API = { renta: renta, cuotaPrestamo: cuotaPrestamo, saldoPrestamo: saldoPrestamo, inmueble: inmueble, proyeccion: proyeccion, MODELO: MODELO, modelo: modelo, liquidacion: liquidacion, calcular: calcular, franquiciado: franquiciado, usd: usd, prestamos: prestamos, escenario: escenario, franquiciadoSede: franquiciadoSede, mesDe: mesDe, mesesDesde: mesesDesde, nLibre: nLibre };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.FRANQ = API;
})(this);
