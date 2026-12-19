/* =====================================================================================================
   Débito automático · cálculo (sin red: se prueba aparte en pruebas/debito.test.js).
   De dónde salen los datos (ERP S-ERP, Calistenia Bolivia):
   - La tienda web tiene su propia caja. Ahí quedan:
       · el contrato: movimiento «venta» con tipo de pago crédito («Contrato tienda web: 12 cuotas mensuales con
         débito automático»), por el valor ENTERO del plan (p. ej. Bs 2.199);
       · cada cobro con tarjeta: movimiento «amortizacion_compra» con la referencia de Cybersource, la autorización,
         los 4 últimos dígitos de la tarjeta y «cuota N/12»;
       · las anulaciones: «anulacion_venta» con el motivo («Compra duplicada», «Pago de prueba (sandbox)»…).
   - Cada contrato es una venta a crédito con sus 12 cuotas (getJson): vencimiento, monto y cuánto se pagó.
     Lo que dice si una cuota está pagada es la venta (total_amortizado), no la caja.
   Débito = cuota 2 en adelante (la cuota 1 es la entrada que se paga al comprar).
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var TOL = 0.01;
    function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
    function dia(f) { return String(f || "").slice(0, 10); }
    function mes(f) { return String(f || "").slice(0, 7); }
    function diasEntre(a, b) { return Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000); }
    function lista(d) { if (!d) return []; return Array.isArray(d) ? d : Object.keys(d).map(function (k) { return d[k]; }); }

    /* «… · •••• 2701 · cuota 1/12» → "2701" */
    function tarjeta(desc) { var m = /•{2,}\s*(\d{4})/.exec(String(desc || "")); return m ? m[1] : ""; }
    /* «… · cuota 3/12» → {n:3, de:12} */
    function cuotaDe(desc) { var m = /cuota\s+(\d+)\s*\/\s*(\d+)/i.exec(String(desc || "")); return m ? { n: +m[1], de: +m[2] } : null; }
    function autorizacion(desc) { var m = /Aut\s+(\w+)/.exec(String(desc || "")); return m ? m[1] : ""; }
    /* «Plan Fidelidad Web (cuota 1 de 10.00 y 11 cuotas de 199.00)» → «Plan Fidelidad Web» */
    function nombrePlan(v) {
        var d = (lista(v && (v.detalle || v.detalles)).filter(function (x) { return x && x.estado !== 0; })[0] || {}).descripcion;
        if (d) return String(d).replace(/\s*\(.*\)\s*$/, "").trim();
        var o = /Plan\s+[^·]+/.exec(String((v && v.observacion) || ""));
        return o ? o[0].trim() : "Plan web";
    }
    function esPrueba(motivo) { return /prueba|sandbox|test/i.test(String(motivo || "")); }
    function esContrato(m) { return m && m.tipo === "venta" && m.key_tipo_pago === "credito" && m.estado !== 0; }

    /* Cuotas de la venta, ordenadas: {n, vence, monto, pagado, saldo, fechaPago}. */
    function cuotas(v) {
        return lista(v && v.cuotas).filter(function (c) { return c && c.estado !== 0; }).map(function (c) {
            var monto = r2(c.monto_base != null ? c.monto_base : c.monto), pagado = r2(c.total_amortizado_base != null ? c.total_amortizado_base : c.total_amortizado);
            var n = parseInt(c.codigo, 10); if (!n) { var q = cuotaDe(c.descripcion); n = q ? q.n : 0; }
            return { n: n, vence: dia(c.fecha), monto: monto, pagado: pagado, saldo: r2(Math.max(0, monto - pagado)), fechaPago: dia(c.fecha_pago) };
        }).sort(function (a, b) { return a.n - b.n || (a.vence < b.vence ? -1 : 1); });
    }

    /* movs: movimientos de la(s) caja(s) de la tienda web. ventas: { key_compra_venta: venta getJson }. hoy: AAAA-MM-DD. */
    function analizar(movs, ventas, hoy) {
        movs = lista(movs); ventas = ventas || {};
        var anulContrato = {}, anulCobro = {}, contratos = [], porKey = {};
        movs.forEach(function (m) {
            if (!m || m.tipo !== "anulacion_venta") return;
            var motivo = (m.datos_anulacion && (m.datos_anulacion.motivo || m.datos_anulacion.motivo_anulacion)) || "";
            if (m.key_tipo_pago === "credito") anulContrato[m.key_compra_venta] = { motivo: motivo, fecha: dia(m.fecha_on || m.fecha) };
            else {
                var pt = m.data && m.data.pago_tarjeta;
                anulCobro[pt ? "pt:" + pt : "d:" + String(m.descripcion || "").replace(/^ANULACION:\s*/, "")] = true;
            }
        });
        movs.filter(esContrato).forEach(function (m) {
            var k = m.key_compra_venta; if (!k || porKey[k]) return;
            var v = ventas[k], an = anulContrato[k] || (v && (v.estado === 0 || (v.state && v.state !== "vendido")) ? { motivo: (v.datos_anulacion && v.datos_anulacion.motivo) || "Anulada en el ERP", fecha: "" } : null);
            var cs = v ? cuotas(v) : [];
            var c = {
                key: k, alta: dia(m.fecha), comprobante: m.codigo_comprobante || "", contrato: r2(m.monto),
                cliente: (v && v.cliente && (v.cliente.razon_social || v.cliente.nombre)) || "", nit: (v && v.cliente && v.cliente.nit) || "",
                plan: v ? nombrePlan(v) : "", cuotas: cs, conDetalle: !!v, tarjeta: "",
                anulado: !!an, motivo: an ? an.motivo : "", prueba: !!an && esPrueba(an.motivo), cobros: []
            };
            porKey[k] = c; contratos.push(c);
        });
        /* Cobros con tarjeta (válidos): de los contratos de arriba. */
        var cobros = [];
        movs.forEach(function (m) {
            if (!m || m.estado === 0 || m.tipo !== "amortizacion_compra" || !porKey[m.key_compra_venta]) return;
            var pt = m.data && m.data.pago_tarjeta;
            if (anulCobro[pt ? "pt:" + pt : "d:" + String(m.descripcion || "")]) return;
            var c = porKey[m.key_compra_venta], q = cuotaDe(m.descripcion);
            var x = { key: m.key, contrato: c.key, cliente: c.cliente, plan: c.plan, fecha: dia(m.fecha), hora: String(m.fecha || "").slice(11, 16), monto: r2(m.monto), cuota: q ? q.n : 0, de: q ? q.de : 0, tarjeta: tarjeta(m.descripcion), aut: autorizacion(m.descripcion), comprobante: m.codigo_comprobante || "" };
            if (!c.tarjeta && x.tarjeta) c.tarjeta = x.tarjeta;
            c.cobros.push(x); if (!c.anulado) cobros.push(x);
        });
        cobros.sort(function (a, b) { return (b.fecha + b.hora) < (a.fecha + a.hora) ? -1 : 1; });

        /* Estado de cada contrato. */
        contratos.forEach(function (c) {
            var pend = c.cuotas.filter(function (q) { return q.saldo > TOL; });
            var vencidas = pend.filter(function (q) { return q.vence < hoy; });
            c.pagadas = c.cuotas.filter(function (q) { return q.saldo <= TOL; }).length;
            c.total = c.cuotas.length;
            c.saldo = r2(pend.reduce(function (s, q) { return s + q.saldo; }, 0));
            c.vencido = r2(vencidas.reduce(function (s, q) { return s + q.saldo; }, 0));
            c.proxima = pend[0] || null;
            c.mensual = r2((c.cuotas.filter(function (q) { return q.n >= 2; })[0] || {}).monto || 0);
            if (c.anulado) c.estado = "anulado";
            else if (!c.conDetalle) c.estado = "sin_detalle";
            else if (vencidas.length) { c.estado = "atrasado"; c.diasAtraso = diasEntre(vencidas[0].vence, hoy); c.cuotasAtrasadas = vencidas.length; }
            else if (!pend.length) c.estado = "terminado";
            else if (pend[0].vence === hoy) c.estado = "hoy";
            else c.estado = "al_dia";
        });

        var validos = contratos.filter(function (c) { return !c.anulado; });
        var activos = validos.filter(function (c) { return c.estado !== "terminado"; });
        var mesHoy = mes(hoy);
        var t = {
            contratos: validos.length, activos: activos.length, terminados: validos.length - activos.length,
            anulados: contratos.filter(function (c) { return c.anulado && !c.prueba; }).length,
            pruebas: contratos.filter(function (c) { return c.prueba; }).length,
            atrasados: validos.filter(function (c) { return c.estado === "atrasado"; }).length,
            vencido: 0, porCobrar: 0, contratado: 0, cobrado: 0, entradas: 0, debitosCobrados: 0, mensual: 0,
            mes: { mes: mesHoy, esperado: 0, cobrado: 0, pendiente: 0, cuotas: 0, cuotasCobradas: 0 },
            debitosVencidos: 0, debitosOk: 0, exito: null, proximoDebito: null
        };
        validos.forEach(function (c) {
            t.contratado += c.contrato; t.porCobrar += c.saldo; t.vencido += c.vencido;
            if (c.estado !== "terminado") t.mensual += c.mensual;
            c.cuotas.forEach(function (q) {
                var pagado = Math.min(q.pagado, q.monto);
                if (q.n === 1) t.entradas += pagado; else t.debitosCobrados += pagado;
                t.cobrado += pagado;
                if (q.n < 2) return;
                if (q.vence <= hoy) { t.debitosVencidos++; if (q.saldo <= TOL) t.debitosOk++; }
                if (mes(q.vence) === mesHoy) { t.mes.cuotas++; t.mes.esperado += q.monto; t.mes.cobrado += pagado; if (q.saldo <= TOL) t.mes.cuotasCobradas++; }
                if (q.saldo > TOL && q.vence >= hoy && (!t.proximoDebito || q.vence < t.proximoDebito)) t.proximoDebito = q.vence;
            });
        });
        ["vencido", "porCobrar", "contratado", "cobrado", "entradas", "debitosCobrados", "mensual"].forEach(function (k) { t[k] = r2(t[k]); });
        t.mes.esperado = r2(t.mes.esperado); t.mes.cobrado = r2(t.mes.cobrado); t.mes.pendiente = r2(t.mes.esperado - t.mes.cobrado);
        t.exito = t.debitosVencidos ? t.debitosOk / t.debitosVencidos : null;
        /* Lo que el ERP anotó como venta (el contrato entero) contra lo que de verdad entró. */
        t.erpVenta = t.contratado; t.sinCobrar = r2(t.contratado - t.cobrado);

        return { contratos: contratos, cobros: cobros, totales: t, calendario: calendario(validos, hoy), proximos: proximos(activos, hoy, 30), atrasos: atrasos(validos, hoy) };
    }

    /* Por mes de vencimiento: cuántas cuotas, cuánto se espera y cuánto se cobró (débitos, cuota 2 en adelante). */
    function calendario(validos, hoy) {
        var m = {};
        validos.forEach(function (c) {
            c.cuotas.forEach(function (q) {
                if (q.n < 2) return;
                var k = mes(q.vence), x = m[k] = m[k] || { mes: k, cuotas: 0, esperado: 0, cobrado: 0, pendiente: 0, vencido: 0 };
                x.cuotas++; x.esperado += q.monto; x.cobrado += Math.min(q.pagado, q.monto); x.pendiente += q.saldo;
                if (q.vence < hoy) x.vencido += q.saldo;
            });
        });
        return Object.keys(m).sort().map(function (k) { var x = m[k]; ["esperado", "cobrado", "pendiente", "vencido"].forEach(function (p) { x[p] = r2(x[p]); }); return x; });
    }
    /* Débitos que vienen en los próximos N días (incluido hoy). */
    function proximos(activos, hoy, n) {
        var out = [];
        activos.forEach(function (c) {
            c.cuotas.forEach(function (q) {
                if (q.n < 2 || q.saldo <= TOL) return;
                var d = diasEntre(hoy, q.vence);
                if (d >= 0 && d <= n) out.push({ contrato: c.key, cliente: c.cliente, plan: c.plan, tarjeta: c.tarjeta, n: q.n, de: c.total, vence: q.vence, monto: q.saldo, enDias: d });
            });
        });
        return out.sort(function (a, b) { return a.vence < b.vence ? -1 : a.vence > b.vence ? 1 : (a.cliente < b.cliente ? -1 : 1); });
    }
    /* Débitos que vencieron y no se cobraron (rechazados o no intentados). */
    function atrasos(validos, hoy) {
        var out = [];
        validos.forEach(function (c) {
            c.cuotas.forEach(function (q) {
                if (q.saldo <= TOL || q.vence >= hoy) return;
                out.push({ contrato: c.key, cliente: c.cliente, nit: c.nit, plan: c.plan, tarjeta: c.tarjeta, n: q.n, de: c.total, vence: q.vence, monto: q.saldo, dias: diasEntre(q.vence, hoy) });
            });
        });
        return out.sort(function (a, b) { return b.dias - a.dias; });
    }

    var API = { analizar: analizar, cuotas: cuotas, tarjeta: tarjeta, cuotaDe: cuotaDe, nombrePlan: nombrePlan, esPrueba: esPrueba, diasEntre: diasEntre };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    raiz.DEB_LOGICA = API;
})(typeof window !== "undefined" ? window : globalThis);
