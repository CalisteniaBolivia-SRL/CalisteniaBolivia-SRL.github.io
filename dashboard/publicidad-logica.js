/* =====================================================================================================
   Retorno de la publicidad · cálculo (sin pantalla; se prueba en pruebas/publicidad.test.js).
   - Cruce de un lead con el sistema: ¿compró después de dejar sus datos? (conversión completa)
   - Resumen del período: inversión, leads, ventas reales, costo por lead, costo por venta y retorno (ROAS / ROI),
     en total y por campaña. La inversión se pasa a moneda local con el tipo de cambio de Dirección/Marketing.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var LOCAL = { bolivia: "BOB", paraguay: "PYG" };
    var SIMBOLO = { bolivia: "Bs", paraguay: "Gs" };
    var TC_DEFECTO = { bolivia: 6.96, paraguay: 7300 };
    var ESTADOS = {
        convertido: "Compró (conversión completa)", ya_cliente: "Ya era cliente, no volvió a comprar", registrado: "En el sistema, sin compra",
        sin_compra: "No está en el sistema", pendiente: "Sin cruzar"
    };
    var CRM = ["nuevo", "contactado", "interesado", "cerrado", "perdido"];
    var NOM_CRM = { nuevo: "Nuevo", contactado: "Contactado", interesado: "Interesado", cerrado: "Cerrado (compró)", perdido: "Perdido" };

    function dig(t) { return String(t == null ? "" : t).replace(/\D/g, ""); }
    /* Teléfonos a buscar en el sistema: número local primero (BO 8 dígitos sin 591, PY 9 sin 595 y con 0), después el completo. */
    function telefonos(t, pais) {
        var d = dig(t), out = [];
        if (d.length < 7) return out;
        if (pais === "paraguay") { var l = d.replace(/^595/, "").replace(/^0/, ""); out.push(l, "0" + l, "595" + l); }
        else { var b = d.replace(/^591/, ""); out.push(b.slice(-8), "591" + b.slice(-8)); }
        if (out.indexOf(d) < 0) out.push(d);
        return out.filter(function (x, i) { return x && out.indexOf(x) === i; });
    }
    function dia(f) { return String(f || "").slice(0, 10); }
    function menosDias(f, n) { var d = new Date(dia(f) + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); }
    function montoCompra(c) { return Number(c.precio != null ? c.precio : c.monto != null ? c.monto : c.total) || 0; }
    function fechaCompra(c) { return dia(c.fecha || c.fecha_on || c.fecha_inicio || c.fecha_venta); }

    /* Cruce: el lead, el cliente encontrado (o null) y sus compras de paquetes. Cuenta como compra desde el día anterior al lead. */
    function cruzar(lead, cliente, compras) {
        var base = { cruce: "sin_compra", cliente_key: "", cliente: "", compra_fecha: "", compra_paquete: "", compra_monto: 0, compra_sucursal: "", ingresos: 0, compras: 0 };
        if (!cliente) return base;
        base.cliente_key = String(cliente.key || cliente.key_usuario || ""); base.cliente = String(cliente.nombre || cliente.cliente || "").slice(0, 120);
        var validas = (compras || []).filter(function (c) { return c && !c.anulada && !c.anulado && montoCompra(c) > 0 && fechaCompra(c); });
        var desde = menosDias(lead.fecha, 1), despues = validas.filter(function (c) { return fechaCompra(c) >= desde; }).sort(function (a, b) { return fechaCompra(a).localeCompare(fechaCompra(b)); });
        if (despues.length) {
            var p = despues[0];
            return Object.assign(base, { cruce: "convertido", compra_fecha: fechaCompra(p), compra_paquete: String(p.paquete || p.descripcion || "Paquete").slice(0, 120), compra_monto: Math.round(montoCompra(p)),
                compra_sucursal: String(p.sucursal || "").slice(0, 80), ingresos: Math.round(despues.reduce(function (s, c) { return s + montoCompra(c); }, 0)), compras: despues.length });
        }
        return Object.assign(base, { cruce: validas.length ? "ya_cliente" : "registrado" });
    }
    /* Días desde el lead hasta la compra. */
    function diasHastaCompra(l) { if (!l.compra_fecha || !l.fecha) return null; return Math.max(0, Math.round((Date.parse(l.compra_fecha + "T12:00:00Z") - Date.parse(dia(l.fecha) + "T12:00:00Z")) / 86400000)); }

    function aLocal(monto, moneda, pais, tc) { return moneda === LOCAL[pais] ? monto : monto * (Number(tc) > 0 ? Number(tc) : TC_DEFECTO[pais]); }
    function div(a, b) { return b > 0 ? a / b : null; }

    /* dias: filas de ads_dia; leads: ads_lead. Período por fecha del día (inversión) y del lead. */
    function resumen(dias, leads, o) {
        var pais = o.pais || "bolivia", camp = {}, T = { inversion: 0, leads_meta: 0, mensajes: 0, clics: 0, impresiones: 0, leads: 0, cruzados: 0, convertidos: 0, ya_clientes: 0, ingresos: 0, ventas: 0, dias_compra: [] };
        function c(id, nombre) { var k = id || "sin"; return camp[k] || (camp[k] = { id: k, nombre: nombre || (id ? "Campaña " + id : "Sin campaña (orgánico)"), inversion: 0, leads_meta: 0, mensajes: 0, clics: 0, leads: 0, convertidos: 0, ingresos: 0 }); }
        (dias || []).forEach(function (d) {
            if (d.fecha < o.desde || d.fecha > o.hasta) return;
            var inv = aLocal(Number(d.gasto) || 0, d.moneda, pais, o.tc), x = c(d.campana_id, d.campana);
            x.inversion += inv; x.leads_meta += d.leads || 0; x.mensajes += d.mensajes || 0; x.clics += d.clics || 0;
            T.inversion += inv; T.leads_meta += d.leads || 0; T.mensajes += d.mensajes || 0; T.clics += d.clics || 0; T.impresiones += d.impresiones || 0;
        });
        (leads || []).forEach(function (l) {
            var f = dia(l.fecha); if (f < o.desde || f > o.hasta) return;
            var x = c(l.campana_id, l.campana); x.leads++; T.leads++;
            if (l.cruce && l.cruce !== "pendiente") T.cruzados++;
            if (l.cruce === "ya_cliente") T.ya_clientes++;
            if (l.cruce === "convertido") { x.convertidos++; T.convertidos++; x.ingresos += Number(l.ingresos) || 0; T.ingresos += Number(l.ingresos) || 0; T.ventas += Number(l.compra_monto) || 0; var dd = diasHastaCompra(l); if (dd != null) T.dias_compra.push(dd); }
        });
        function ind(x) {
            x.cpl = div(x.inversion, x.leads || x.leads_meta); x.cpa = div(x.inversion, x.convertidos); x.conversion = div(x.convertidos, x.leads);
            x.roas = div(x.ingresos, x.inversion); x.roi = x.inversion > 0 ? (x.ingresos - x.inversion) / x.inversion : null; return x;
        }
        ind(T);
        var ds = T.dias_compra.slice().sort(function (a, b) { return a - b; });
        T.mediana_dias = ds.length ? ds[Math.floor(ds.length / 2)] : null; delete T.dias_compra;
        var lista = Object.keys(camp).map(function (k) { return ind(camp[k]); }).sort(function (a, b) { return b.inversion - a.inversion || b.leads - a.leads; });
        return { total: T, campanas: lista };
    }
    /* Leads que conviene cruzar (o volver a cruzar): sin cruzar, o sin compra y de los últimos 60 días revisados hace más de 12 h. */
    function porCruzar(leads, ahoraMs) {
        var t = ahoraMs || Date.now();
        return (leads || []).filter(function (l) {
            if (!l.cruce || l.cruce === "pendiente") return true;
            if (l.cruce === "convertido") return false;
            var edad = t - Date.parse(l.fecha || 0), vez = t - Date.parse(l.cruce_fecha || 0);
            return edad < 60 * 86400000 && vez > 12 * 3600000;
        }).sort(function (a, b) { return String(b.fecha).localeCompare(String(a.fecha)); });
    }
    function csv(leads) {
        var cols = [["fecha", "Fecha"], ["nombre", "Nombre"], ["telefono", "Teléfono"], ["correo", "Correo"], ["ci", "CI"], ["campana", "Campaña"], ["conjunto", "Conjunto"], ["anuncio", "Anuncio"],
            ["plataforma", "Red"], ["formulario_nombre", "Formulario"], ["cruce", "Cruce"], ["cliente", "Cliente en el sistema"], ["compra_fecha", "Fecha de compra"], ["compra_paquete", "Paquete"],
            ["compra_monto", "Monto"], ["ingresos", "Ingresos desde el lead"], ["estado_crm", "Estado CRM"], ["nota_crm", "Nota"]];
        var q = function (v) { var s = String(v == null ? "" : v); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",;\n]/.test(s) ? "\"" + s.replace(/"/g, "\"\"") + "\"" : s; };
        return [cols.map(function (c) { return c[1]; }).join(";")].concat((leads || []).map(function (l) {
            return cols.map(function (c) { var v = l[c[0]]; if (c[0] === "fecha") v = dia(v); if (c[0] === "cruce") v = ESTADOS[v || "pendiente"] || v; return q(v); }).join(";");
        })).join("\n");
    }
    /* Estado del CRM: si compró, cerrado; si no, el que marcó el equipo (o nuevo). */
    function estadoCRM(l) { return l.cruce === "convertido" ? "cerrado" : (l.estado_crm && l.estado_crm !== "cerrado" ? l.estado_crm : l.estado_crm === "cerrado" ? "cerrado" : "nuevo"); }

    var API = { LOCAL: LOCAL, SIMBOLO: SIMBOLO, TC_DEFECTO: TC_DEFECTO, ESTADOS: ESTADOS, CRM: CRM, NOM_CRM: NOM_CRM, telefonos: telefonos, cruzar: cruzar, diasHastaCompra: diasHastaCompra,
        aLocal: aLocal, resumen: resumen, porCruzar: porCruzar, csv: csv, estadoCRM: estadoCRM, menosDias: menosDias };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    raiz.PUBLICIDAD = API;
})(typeof window !== "undefined" ? window : globalThis);
