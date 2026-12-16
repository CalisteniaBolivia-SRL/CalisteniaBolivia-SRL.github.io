/* =====================================================================================================
   Extreme Nutrition · lógica del negocio (pura, sin pantalla ni base de datos), probada en pruebas/xn.test.js.
   Inventario por LOTES: cada lote es un producto en una sucursal con su vencimiento y su costo. El stock de una
   sucursal es la suma de sus lotes. Se vende y se traspasa sacando primero lo que vence antes (FEFO).
   - idLote, tomarFEFO, stockPor, prorratear (gastos del ingreso repartidos en el costo)
   - totalVenta (descuento % o Bs, costo, utilidad), puntosDe, estadoPuntos, proximaRecompra
   - alertasVencimiento (avisos configurables: 6, 3, 1 meses antes…)
   - tareasSeguimiento: lo que cada vendedor tiene que hacer HOY con sus clientes (después de la venta, recompra,
     premio, reintento si dejó en visto, cliente que no vuelve, mensaje semanal, promociones), con el mensaje listo.
   - resumenVentas (último mes, por sucursal, medio de pago, vendedor y producto), cierreDia (control del supervisor)
   - diferenciasConteo (conteo de inventario contra el sistema)
   Ninguna cifra ni dato de clientes vive en el repositorio: todo se guarda en Firestore (colecciones xn_*).
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var ALMACEN = "almacen";                     // id fijo del almacén central
    var PAGOS = { efectivo: "Efectivo", tarjeta: "Tarjeta", qr: "QR" };
    var ROLES = { admin: "Administración", supervisor: "Supervisor", vendedor: "Vendedor" };

    function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
    function dos(n) { return (n < 10 ? "0" : "") + n; }
    function iso(d) { return d.getUTCFullYear() + "-" + dos(d.getUTCMonth() + 1) + "-" + dos(d.getUTCDate()); }
    function fecha(s) { var m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null; }
    function sumarDias(s, n) { var d = fecha(s); if (!d) return ""; d.setUTCDate(d.getUTCDate() + n); return iso(d); }
    function dias(desde, hasta) { var a = fecha(desde), b = fecha(hasta); return a && b ? Math.round((b - a) / 86400000) : null; }
    function sumarMeses(s, n) { var d = fecha(s); if (!d) return ""; var dia = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); var u = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); d.setUTCDate(Math.min(dia, u)); return iso(d); }
    /* Día de hoy en Bolivia (UTC-4), como «AAAA-MM-DD». */
    function hoyBO(ahora) { var d = new Date((ahora == null ? Date.now() : +ahora) - 4 * 3600000); return iso(d); }

    function config(c) {
        c = c || {};
        var s = c.seguimiento || {}, p = c.puntos || {};
        return {
            sucursales: Array.isArray(c.sucursales) && c.sucursales.length ? c.sucursales : [{ id: ALMACEN, nombre: "Almacén central", tipo: "almacen" }],
            alerta_meses: (Array.isArray(c.alerta_meses) && c.alerta_meses.length ? c.alerta_meses : [6, 3, 1]).map(Number).filter(function (x) { return x > 0; }).sort(function (a, b) { return b - a; }),
            puntos: { por_bs: p.por_bs != null ? Number(p.por_bs) : 1, meta: Number(p.meta) || 10000, premio: p.premio || "un regalo" },
            seguimiento: {
                post_venta_dias: s.post_venta_dias != null ? Number(s.post_venta_dias) : 3,
                recompra_dias: Number(s.recompra_dias) || 30,               // si el producto no dice cuánto dura
                recompra_aviso_dias: s.recompra_aviso_dias != null ? Number(s.recompra_aviso_dias) : 3,
                reintento_dias: Number(s.reintento_dias) || 2,
                max_reintentos: s.max_reintentos != null ? Number(s.max_reintentos) : 2,
                inactivo_dias: Number(s.inactivo_dias) || 45,
                semanal: !!s.semanal,
                semanal_dias: Number(s.semanal_dias) || 7,
                vence_tarea_dias: Number(s.vence_tarea_dias) || 10             // una tarea vieja se descarta sola
            },
            plantillas: Object.assign({}, PLANTILLAS, c.plantillas || {}),
            prefijo_tel: c.prefijo_tel || "591"
        };
    }
    var PLANTILLAS = {
        post_venta: "Hola {nombre}, ¿cómo te va con {producto}? Cualquier duda de cómo tomarlo, escribime. {vendedor} · Extreme Nutrition {tienda}",
        recompra: "Hola {nombre}, tu {producto} ya debe estar por terminarse. ¿Te lo separo para que no cortes? Tenés {puntos} puntos acumulados.",
        reintento: "Hola {nombre}, ¿pudiste ver mi mensaje? Quedo atento para ayudarte. {vendedor} · Extreme Nutrition",
        premio: "¡{nombre}, llegaste a {puntos} puntos! Tenés {premio} esperándote en Extreme Nutrition {tienda}. ¿Cuándo pasás?",
        inactivo: "Hola {nombre}, hace rato no te vemos. Esta semana tenemos promociones en proteínas y vitaminas. ¿Te paso la lista?",
        semanal: "Hola {nombre}, ¿cómo vas con el entrenamiento esta semana? Si necesitás algo, acá estoy. {vendedor} · Extreme Nutrition",
        bienvenida: "Hola {nombre}, gracias por tu compra en Extreme Nutrition {tienda}. Ya sumaste {puntos} puntos: con {meta} te llevás {premio}."
    };
    var TIPOS_TAREA = { premio: "Premio por puntos", reintento: "Volver a escribir", recompra: "Le toca volver a comprar", post_venta: "¿Cómo le fue?",
        campana: "Promoción", inactivo: "No vuelve hace rato", semanal: "Mensaje semanal" };
    var ORDEN_TAREA = ["premio", "reintento", "recompra", "post_venta", "campana", "inactivo", "semanal"];

    /* ---------- inventario ---------- */
    function idLote(sucursal, producto, vence, costo) {
        return [sucursal, producto, vence || "sv", Math.round((Number(costo) || 0) * 100)].join("_").replace(/[^A-Za-z0-9_\-]/g, "-");
    }
    function ordenFEFO(a, b) { return (a.vence || "9999") < (b.vence || "9999") ? -1 : (a.vence || "9999") > (b.vence || "9999") ? 1 : String(a.id).localeCompare(String(b.id)); }
    /* De los lotes de UN producto en UNA sucursal, qué sacar para «cantidad» (primero lo que vence antes).
       { partes: [{ id, cantidad, costo, vence }], falta, costo } — falta > 0 si no alcanza. */
    function tomarFEFO(lotes, cantidad) {
        var quedan = Number(cantidad) || 0, partes = [], costo = 0;
        (lotes || []).filter(function (l) { return (Number(l.cantidad) || 0) > 0; }).slice().sort(ordenFEFO).forEach(function (l) {
            if (quedan <= 0) return;
            var t = Math.min(quedan, Number(l.cantidad));
            partes.push({ id: l.id, cantidad: t, costo: Number(l.costo) || 0, vence: l.vence || "" });
            costo += t * (Number(l.costo) || 0); quedan -= t;
        });
        return { partes: partes, falta: r2(quedan), costo: r2(costo) };
    }
    /* { "<sucursal>|<producto>": cantidad } y totales por producto. */
    function stockPor(lotes) {
        var s = {}, prod = {}, valor = {};
        (lotes || []).forEach(function (l) {
            var c = Number(l.cantidad) || 0; if (!c) return;
            var k = l.sucursal + "|" + l.producto;
            s[k] = (s[k] || 0) + c; prod[l.producto] = (prod[l.producto] || 0) + c;
            valor[l.sucursal] = r2((valor[l.sucursal] || 0) + c * (Number(l.costo) || 0));
        });
        return { por: s, producto: prod, valor: valor, de: function (suc, p) { return s[suc + "|" + p] || 0; } };
    }
    /* Ingreso de mercadería: reparte los gastos (flete, aduana, etc.) en proporción al valor de cada ítem.
       items: [{ cantidad, costo }] → mismos ítems con costo_final (unitario). */
    function prorratear(items, gastos) {
        var base = 0; (items || []).forEach(function (i) { base += (Number(i.cantidad) || 0) * (Number(i.costo) || 0); });
        var g = Number(gastos) || 0, unidades = 0;
        (items || []).forEach(function (i) { unidades += Number(i.cantidad) || 0; });
        return (items || []).map(function (i) {
            var c = Number(i.costo) || 0, q = Number(i.cantidad) || 0;
            var extra = base > 0 ? g * (c * q) / base / (q || 1) : (unidades ? g / unidades : 0);
            return Object.assign({}, i, { costo_final: r2(c + extra) });
        });
    }
    function diferenciasConteo(stockSistema, contado) {
        var out = [];
        Object.keys(Object.assign({}, stockSistema, contado)).forEach(function (p) {
            if (contado[p] == null || contado[p] === "") return;
            var s = Number(stockSistema[p]) || 0, c = Number(contado[p]) || 0;
            if (s !== c) out.push({ producto: p, sistema: s, contado: c, diferencia: c - s });
        });
        return out;
    }

    /* ---------- ventas ---------- */
    /* items: [{ cantidad, precio, costo? }]; descuento: { tipo: "%"|"bs", valor }. */
    function totalVenta(items, descuento) {
        var sub = 0, costo = 0;
        (items || []).forEach(function (i) { sub += (Number(i.cantidad) || 0) * (Number(i.precio) || 0); costo += Number(i.costo_total != null ? i.costo_total : (Number(i.cantidad) || 0) * (Number(i.costo) || 0)) || 0; });
        sub = r2(sub);
        var d = descuento || {}, v = Math.max(0, Number(d.valor) || 0);
        var desc = d.tipo === "%" ? r2(sub * Math.min(v, 100) / 100) : r2(Math.min(v, sub));
        var total = r2(sub - desc);
        return { subtotal: sub, descuento: desc, total: total, costo: r2(costo), utilidad: r2(total - costo), margen: total > 0 ? r2((total - costo) / total * 100) : 0 };
    }
    function puntosDe(total, cfg) { var c = config(cfg); return Math.max(0, Math.floor((Number(total) || 0) * c.puntos.por_bs)); }
    function estadoPuntos(puntos, cfg) {
        var c = config(cfg), p = Number(puntos) || 0;
        return { puntos: p, meta: c.puntos.meta, faltan: Math.max(0, c.puntos.meta - p), llego: p >= c.puntos.meta, avance: Math.min(100, Math.round(p / c.puntos.meta * 100)), premio: c.puntos.premio };
    }
    /* Cuándo le toca volver: lo que dure el producto que más dura (días por unidad × cantidad). */
    function proximaRecompra(dia, items, productos, cfg) {
        var c = config(cfg), mas = 0, idx = {};
        (productos || []).forEach(function (p) { idx[p.id] = p; });
        (items || []).forEach(function (i) {
            var p = idx[i.producto] || {}, d = Number(p.duracion_dias) || c.seguimiento.recompra_dias;
            mas = Math.max(mas, d * (Number(i.cantidad) || 1));
        });
        return mas ? sumarDias(dia, mas) : "";
    }

    /* ---------- vencimientos ---------- */
    /* Lotes con stock que vencen dentro del aviso más largo. nivel: 0 = vencido, luego el aviso de meses que le toca. */
    function alertasVencimiento(lotes, hoy, meses) {
        var m = (meses && meses.length ? meses : [6, 3, 1]).map(Number).sort(function (a, b) { return a - b; });
        var tope = sumarMeses(hoy, m[m.length - 1]), out = [];
        (lotes || []).forEach(function (l) {
            if (!(Number(l.cantidad) > 0) || !l.vence || l.vence > tope) return;
            var nivel = 0;
            if (l.vence >= hoy) { for (var k = 0; k < m.length; k++) if (l.vence <= sumarMeses(hoy, m[k])) { nivel = m[k]; break; } }
            out.push({ lote: l.id, producto: l.producto, sucursal: l.sucursal, cantidad: Number(l.cantidad), vence: l.vence, dias: dias(hoy, l.vence), nivel: nivel, valor: r2(Number(l.cantidad) * (Number(l.costo) || 0)) });
        });
        return out.sort(function (a, b) { return a.vence < b.vence ? -1 : a.vence > b.vence ? 1 : 0; });
    }

    /* ---------- mensajes ---------- */
    function mensaje(plantilla, datos) {
        return String(plantilla || "").replace(/\{(\w+)\}/g, function (_, k) { return datos && datos[k] != null && datos[k] !== "" ? String(datos[k]) : ""; })
            .replace(/\s+([,.!?])/g, "$1").replace(/([.!?])\s*·\s*/g, "$1 ").replace(/^\s*·\s*/, "").replace(/ {2,}/g, " ").replace(/\s·\s*$/, "").trim();
    }
    function telefono(t, prefijo) {
        var d = String(t || "").replace(/[^\d]/g, "");
        if (!d) return "";
        if (d.length === 8 && /^[67]/.test(d)) d = (prefijo || "591") + d;      // celular de Bolivia sin código de país
        return d.length >= 8 ? d : "";
    }
    function linkWhatsApp(tel, texto, prefijo) {
        var n = telefono(tel, prefijo);
        return n ? "https://wa.me/" + n + "?text=" + encodeURIComponent(texto || "") : "";
    }
    function semanaISO(dia) {
        var d = fecha(dia); if (!d) return "";
        var t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
        var n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n);
        var y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
        return t.getUTCFullYear() + "-S" + dos(Math.ceil(((t - y0) / 86400000 + 1) / 7));
    }

    /* ---------- seguimiento: las tareas del día ----------
       clientes: [{ id, nombre, telefono, vendedor, sucursal, puntos, ultima_compra, ultima_venta, ultimo_producto, proxima_recompra, no_molestar, canjes }]
       contactos: [{ clave, cliente, tipo, intento, resultado: enviado|visto|respondio|sin_whatsapp|no_molestar, dia }]
       campanas: [{ id, texto, desde, hasta, activa, sucursal?, categoria? }]
       quien: email del vendedor (solo sus clientes) o null (todos).
       Una tarea queda hecha cuando hay un contacto con su clave. Si se mandó y no respondió («enviado» o «visto»),
       vuelve como «Volver a escribir» a los N días, hasta el máximo de reintentos. */
    function tareasSeguimiento(clientes, contactos, cfg, hoy, quien, extra) {
        var c = config(cfg), s = c.seguimiento, ex = extra || {};
        var ultimo = {};      // por clave, el contacto más reciente
        var ultimoCliente = {};
        (contactos || []).forEach(function (k) {
            var u = ultimo[k.clave];
            if (!u || (k.dia || "") > (u.dia || "") || ((k.dia || "") === (u.dia || "") && (Number(k.intento) || 0) >= (Number(u.intento) || 0))) ultimo[k.clave] = k;
            if (!ultimoCliente[k.cliente] || (k.dia || "") > ultimoCliente[k.cliente]) ultimoCliente[k.cliente] = k.dia || "";
        });
        var tareas = [];
        function agregar(cl, tipo, clave, desde, datos) {
            var u = ultimo[clave], intento = 1, tipoReal = tipo;
            if (u) {
                if (["respondio", "sin_whatsapp", "no_molestar"].indexOf(u.resultado) >= 0) return;
                var hecho = Number(u.intento) || 1;
                if (hecho > s.max_reintentos) return;                     // ya se insistió lo suficiente
                desde = sumarDias(u.dia, s.reintento_dias);
                intento = hecho + 1; tipoReal = "reintento";
            } else if (dias(desde, hoy) > s.vence_tarea_dias && tipo !== "premio") return;   // se pasó: no se acumula
            if (desde > hoy) return;
            var d = Object.assign({ nombre: primerNombre(cl.nombre), producto: cl.ultimo_producto || "lo que llevaste", puntos: Number(cl.puntos) || 0,
                meta: c.puntos.meta, premio: c.puntos.premio, tienda: ex.tiendas && ex.tiendas[cl.sucursal] || "", vendedor: (ex.vendedores && ex.vendedores[cl.vendedor]) || ex.vendedor || "" }, datos || {});
            var texto = tipoReal === "reintento" ? c.plantillas.reintento : datos && datos.texto ? datos.texto : c.plantillas[tipo];
            var msg = mensaje(texto, d);
            tareas.push({ clave: clave, tipo: tipoReal, origen: tipo, titulo: TIPOS_TAREA[tipoReal], cliente: cl.id, nombre: cl.nombre || "", telefono: cl.telefono || "",
                vendedor: cl.vendedor || "", intento: intento, desde: desde, atraso: Math.max(0, dias(desde, hoy)), mensaje: msg, whatsapp: linkWhatsApp(cl.telefono, msg, c.prefijo_tel) });
        }
        (clientes || []).forEach(function (cl) {
            if (quien && cl.vendedor !== quien) return;
            if (cl.no_molestar || !telefono(cl.telefono, c.prefijo_tel)) return;
            var uv = cl.ultima_venta || "", uc = cl.ultima_compra || "";
            var e = estadoPuntos(cl.puntos, cfg);
            if (e.llego) agregar(cl, "premio", cl.id + "_pr_" + (Number(cl.canjes) || 0), hoy);
            if (uc && uv) {
                agregar(cl, "post_venta", cl.id + "_pv_" + uv, sumarDias(uc, s.post_venta_dias));
                if (cl.proxima_recompra) agregar(cl, "recompra", cl.id + "_rc_" + uv, sumarDias(cl.proxima_recompra, -s.recompra_aviso_dias));
                var sinVolver = cl.proxima_recompra ? sumarDias(cl.proxima_recompra, s.inactivo_dias) : sumarDias(uc, s.inactivo_dias);
                agregar(cl, "inactivo", cl.id + "_in_" + uv, sinVolver);
            }
            (ex.campanas || []).forEach(function (cp) {
                if (cp.activa === false || (cp.desde && cp.desde > hoy) || (cp.hasta && cp.hasta < hoy)) return;
                if (cp.sucursal && cp.sucursal !== cl.sucursal) return;
                agregar(cl, "campana", cl.id + "_cp_" + cp.id, cp.desde || hoy, { texto: cp.texto });
            });
            if (s.semanal && uc && dias(uc, hoy) <= 365) {
                var ult = ultimoCliente[cl.id] || uc;
                if (dias(ult, hoy) >= s.semanal_dias) agregar(cl, "semanal", cl.id + "_se_" + semanaISO(hoy), hoy);
            }
        });
        /* Una sola tarea por cliente (la más importante), para no mandarle tres mensajes el mismo día. */
        var porCliente = {};
        tareas.forEach(function (t) {
            var a = porCliente[t.cliente];
            if (!a || ORDEN_TAREA.indexOf(t.tipo) < ORDEN_TAREA.indexOf(a.tipo)) porCliente[t.cliente] = t;
        });
        return Object.keys(porCliente).map(function (k) { return porCliente[k]; }).sort(function (a, b) {
            return ORDEN_TAREA.indexOf(a.tipo) - ORDEN_TAREA.indexOf(b.tipo) || b.atraso - a.atraso || String(a.nombre).localeCompare(String(b.nombre));
        });
    }
    function primerNombre(n) { return String(n || "").trim().split(/\s+/)[0] || ""; }

    /* ---------- reportes ---------- */
    function resumenVentas(ventas, desde, hasta) {
        var r = { total: 0, costo: 0, utilidad: 0, descuentos: 0, cantidad: 0, porSucursal: {}, porPago: {}, porVendedor: {}, porDia: {}, porProducto: {} };
        (ventas || []).forEach(function (v) {
            if (v.anulada || (desde && v.dia < desde) || (hasta && v.dia > hasta)) return;
            var t = Number(v.total) || 0, c = Number(v.costo) || 0;
            r.total += t; r.costo += c; r.descuentos += Number(v.descuento) || 0; r.cantidad++;
            function sum(o, k) { o[k] = o[k] || { total: 0, costo: 0, utilidad: 0, ventas: 0 }; o[k].total = r2(o[k].total + t); o[k].costo = r2(o[k].costo + c); o[k].utilidad = r2(o[k].total - o[k].costo); o[k].ventas++; }
            sum(r.porSucursal, v.sucursal || "?"); sum(r.porPago, v.pago || "?"); sum(r.porVendedor, v.vendedor || "?"); sum(r.porDia, v.dia || "?");
            var factor = Number(v.subtotal) > 0 ? t / Number(v.subtotal) : 1;     // reparte el descuento
            (v.items || []).forEach(function (i) {
                var k = i.producto, o = r.porProducto[k] = r.porProducto[k] || { cantidad: 0, total: 0, costo: 0, etiqueta: i.etiqueta || "" };
                o.cantidad += Number(i.cantidad) || 0; o.total = r2(o.total + (Number(i.cantidad) || 0) * (Number(i.precio) || 0) * factor); o.costo = r2(o.costo + (Number(i.costo_total) || 0));
            });
        });
        r.total = r2(r.total); r.costo = r2(r.costo); r.utilidad = r2(r.total - r.costo); r.descuentos = r2(r.descuentos);
        r.ticket = r.cantidad ? r2(r.total / r.cantidad) : 0;
        r.margen = r.total ? r2(r.utilidad / r.total * 100) : 0;
        r.top = Object.keys(r.porProducto).map(function (k) { return Object.assign({ producto: k }, r.porProducto[k]); }).sort(function (a, b) { return b.total - a.total; });
        return r;
    }
    /* Control del supervisor: lo vendido en el día por medio de pago contra lo depositado en el banco. */
    function cierreDia(ventas, sucursal, dia, deposito) {
        var p = { efectivo: 0, tarjeta: 0, qr: 0 }, n = 0;
        (ventas || []).forEach(function (v) { if (v.anulada || v.sucursal !== sucursal || v.dia !== dia) return; p[v.pago] = r2((p[v.pago] || 0) + (Number(v.total) || 0)); n++; });
        var total = r2(p.efectivo + p.tarjeta + p.qr);
        var dep = deposito == null || deposito === "" ? null : Number(deposito);
        return { dia: dia, sucursal: sucursal, ventas: n, efectivo: p.efectivo, tarjeta: p.tarjeta, qr: p.qr, total: total, deposito: dep, diferencia: dep == null ? null : r2(dep - p.efectivo), ok: dep != null && Math.abs(dep - p.efectivo) < 0.5 };
    }

    var API = { ALMACEN: ALMACEN, PAGOS: PAGOS, ROLES: ROLES, PLANTILLAS: PLANTILLAS, TIPOS_TAREA: TIPOS_TAREA, r2: r2, hoyBO: hoyBO, sumarDias: sumarDias, sumarMeses: sumarMeses, dias: dias,
        config: config, idLote: idLote, tomarFEFO: tomarFEFO, stockPor: stockPor, prorratear: prorratear, diferenciasConteo: diferenciasConteo, totalVenta: totalVenta,
        puntosDe: puntosDe, estadoPuntos: estadoPuntos, proximaRecompra: proximaRecompra, alertasVencimiento: alertasVencimiento, mensaje: mensaje, telefono: telefono,
        linkWhatsApp: linkWhatsApp, semanaISO: semanaISO, tareasSeguimiento: tareasSeguimiento, resumenVentas: resumenVentas, cierreDia: cierreDia, primerNombre: primerNombre };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    raiz.XN = API;
})(typeof window !== "undefined" ? window : this);
