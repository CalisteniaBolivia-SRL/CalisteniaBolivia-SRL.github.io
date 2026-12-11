/* =====================================================================================================
   Embajadores de marca · lógica (sin pantalla; se prueba en pruebas/embajadores.test.js).
   El embajador firma un contrato, sube cada semana el contenido del calendario (con captura de pantalla)
   y a cambio tiene su código de referido, comisión por lo que vende (planes, productos, franquicias)
   y premios. Si no cumple, su código queda en pausa.
   Premios: el presupuesto de cada embajador es un % (5 por defecto) de todo lo que vendió.
   Semanas de lunes a domingo, identificadas por la fecha del lunes ("AAAA-MM-DD").
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
    var TIPOS = { historia: "Historia", reel: "Reel o video", post: "Publicación", estado: "Estado de WhatsApp" };

    /* Precios de referencia de tiendas en línea de cada país (diciembre 2026), redondeados. Dirección los ajusta en Configuración. */
    var PREMIOS = {
        bolivia: [
            { nombre: "Licuadora", linea: "blanca", precio: 350 }, { nombre: "Freidora de aire", linea: "blanca", precio: 700 }, { nombre: "Horno eléctrico", linea: "blanca", precio: 800 },
            { nombre: "Microondas 20 L", linea: "blanca", precio: 900 }, { nombre: "Cocina a gas 4 hornallas", linea: "blanca", precio: 2500 }, { nombre: "Aire acondicionado 12.000 BTU", linea: "blanca", precio: 4000 },
            { nombre: "Lavadora automática", linea: "blanca", precio: 4500 }, { nombre: "Refrigerador", linea: "blanca", precio: 5500 },
            { nombre: "Parlante o barra de sonido", linea: "negra", precio: 1500 }, { nombre: "Smart TV 43\"", linea: "negra", precio: 3000 }, { nombre: "Smart TV 55\"", linea: "negra", precio: 5600 },
            { nombre: "PlayStation 5", linea: "negra", precio: 6500 }, { nombre: "Smart TV 65\"", linea: "negra", precio: 8500 }, { nombre: "Viaje para dos", linea: "viaje", precio: 7000 }
        ],
        paraguay: [
            { nombre: "Licuadora", linea: "blanca", precio: 350000 }, { nombre: "Freidora de aire", linea: "blanca", precio: 600000 }, { nombre: "Horno eléctrico", linea: "blanca", precio: 700000 },
            { nombre: "Microondas 20 L", linea: "blanca", precio: 800000 }, { nombre: "Cocina a gas 4 hornallas", linea: "blanca", precio: 2000000 }, { nombre: "Aire acondicionado 12.000 BTU", linea: "blanca", precio: 2800000 },
            { nombre: "Lavarropas automático", linea: "blanca", precio: 3500000 }, { nombre: "Heladera", linea: "blanca", precio: 4500000 },
            { nombre: "Parlante o barra de sonido", linea: "negra", precio: 1200000 }, { nombre: "Smart TV 43\"", linea: "negra", precio: 2300000 }, { nombre: "Smart TV 55\"", linea: "negra", precio: 3600000 },
            { nombre: "PlayStation 5", linea: "negra", precio: 4800000 }, { nombre: "Smart TV 65\"", linea: "negra", precio: 4800000 }, { nombre: "Viaje para dos", linea: "viaje", precio: 6000000 }
        ]
    };
    var CONTRATO = "Como embajador de marca de Calistenia Company me comprometo a:\n" +
        "1. Subir a mis redes el contenido del calendario de cada semana, en el día que corresponde.\n" +
        "2. Cargar en este módulo la captura de pantalla de cada publicación, como comprobante.\n" +
        "3. Usar solo el material y los mensajes de la marca; no prometer precios ni beneficios que no estén publicados.\n" +
        "4. Cuidar la imagen de la marca en mis redes y en el trato con cada persona.\n\n" +
        "A cambio tengo mi código de referido, comisión por cada venta hecha con mi código (planes, productos y franquicias) y acceso a los premios.\n\n" +
        "Si no cumplo con el contenido de la semana, mi código queda en pausa y no genera comisión hasta que me ponga al día. La empresa puede dar de baja mi participación si no cumplo de forma repetida.";
    var PLAN = [
        { dia: 1, tipo: "historia", consigna: "Historia entrenando o llegando a la sede, con tu código." },
        { dia: 3, tipo: "reel", consigna: "Reel o video corto de un ejercicio o de tu progreso." },
        { dia: 5, tipo: "historia", consigna: "Historia con la promo de la semana y tu link." },
        { dia: 6, tipo: "estado", consigna: "Estado de WhatsApp con tu QR de referido." }
    ];
    var KIT = "Qué se vende: una franquicia de Calistenia Company (marca, método, sistema y acompañamiento).\n" +
        "A quién: personas con capital para invertir que buscan un negocio probado; dueños de gimnasios; deportistas con socios.\n" +
        "Cómo se presenta: primero el negocio (cuánto se invierte y en cuánto se recupera), después la marca y el respaldo.\n" +
        "Qué hace el embajador: consigue el interesado, lo registra acá y coordina la reunión. La negociación y el contrato los lleva Dirección.\n" +
        "Qué no se promete: ganancias aseguradas ni plazos de recuperación fijos. Se muestran los números del modelo como proyección.";
    /* Metas por acumulado vendido (planes + productos): al llegar a cada monto, el embajador gana ese premio. Dirección las cambia en Configuración. */
    var METAS = {
        bolivia: [{ nombre: "Licuadora", monto: 25000 }, { nombre: "Televisor de 32 pulgadas", monto: 65000 }, { nombre: "Pasaje", monto: 120000 }],
        paraguay: [{ nombre: "Licuadora", monto: 25000000 }, { nombre: "Televisor de 32 pulgadas", monto: 65000000 }, { nombre: "Pasaje", monto: 120000000 }]
    };
    /* Lo que gana el embajador por cada franquicia vendida (monto fijo, en la moneda del país). */
    var GANANCIA_FRANQ = { bolivia: 35000, paraguay: 38000000 };
    var DEFECTO = { tolerancia: 1, pct_premios: 5, pct_productos: 10, pct_franquicia: 5, cuota_franquicia: 25000 };

    function num(v, d) { var n = Number(v); return isFinite(n) && n >= 0 ? n : d; }
    function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
    function config(c, pais) {
        c = c || {}; var o = {};
        Object.keys(DEFECTO).forEach(function (k) { o[k] = num(c[k], DEFECTO[k]); });
        o.contrato = typeof c.contrato === "string" && c.contrato.trim() ? c.contrato : CONTRATO;
        o.contrato_v = num(c.contrato_v, 1);
        o.plan = (Array.isArray(c.plan) && c.plan.length ? c.plan : PLAN).filter(function (p) { return p && p.dia >= 1 && p.dia <= 7; }).map(function (p) { return { dia: +p.dia, tipo: TIPOS[p.tipo] ? p.tipo : "historia", consigna: String(p.consigna || "") }; })
            .sort(function (a, b) { return a.dia - b.dia; });
        o.premios = (Array.isArray(c.premios) && c.premios.length ? c.premios : PREMIOS[pais === "paraguay" ? "paraguay" : "bolivia"]).filter(function (p) { return p && p.nombre && num(p.precio, 0) > 0; })
            .map(function (p) { return { nombre: String(p.nombre), linea: p.linea || "blanca", precio: num(p.precio, 0) }; }).sort(function (a, b) { return a.precio - b.precio; });
        o.catalogo = (Array.isArray(c.catalogo) ? c.catalogo : []).filter(function (p) { return p && p.nombre && num(p.precio, 0) > 0; }).map(function (p) { return { nombre: String(p.nombre), precio: num(p.precio, 0) }; });
        var pa = pais === "paraguay" ? "paraguay" : "bolivia";
        o.ganancia_franquicia = num(c.ganancia_franquicia, GANANCIA_FRANQ[pa]);
        o.metas = (Array.isArray(c.metas) && c.metas.length ? c.metas : METAS[pa]).filter(function (m) { return m && m.nombre && num(m.monto, 0) > 0; })
            .map(function (m) { return { nombre: String(m.nombre), monto: num(m.monto, 0) }; }).sort(function (a, b) { return a.monto - b.monto; });
        o.kit = typeof c.kit === "string" && c.kit.trim() ? c.kit : KIT;
        o.kit_link = typeof c.kit_link === "string" ? c.kit_link : "";
        return o;
    }

    /* ---------- semanas ---------- */
    function iso(d) { return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0") + "-" + String(d.getUTCDate()).padStart(2, "0"); }
    function fecha(s) { return new Date(String(s).slice(0, 10) + "T00:00:00Z"); }
    function mas(s, dias) { var d = fecha(s); d.setUTCDate(d.getUTCDate() + dias); return iso(d); }
    /* Lunes de la semana de una fecha. */
    function semanaDe(s) { var d = fecha(s), n = (d.getUTCDay() + 6) % 7; return mas(iso(d), -n); }
    function idPrueba(uid, semana, n) { return uid + "_" + semana + "_" + n; }
    /* Calendario de una semana: cada pieza con su fecha y su estado según las capturas cargadas.
       pruebas: [{ semana, pieza, estado: "revision" | "aprobada" | "rechazada" }] del embajador. */
    function calendario(plan, semana, pruebas, hoy) {
        return plan.map(function (p, n) {
            var f = mas(semana, p.dia - 1), pr = (pruebas || []).filter(function (x) { return x.semana === semana && Number(x.pieza) === n; })[0];
            var estado = pr ? pr.estado : hoy > mas(semana, 6) ? "vencida" : f < hoy ? "atrasada" : f === hoy ? "hoy" : "pendiente";
            return { n: n, dia: p.dia, diaNombre: DIAS[p.dia - 1], fecha: f, tipo: p.tipo, tipoNombre: TIPOS[p.tipo], consigna: p.consigna, estado: estado, prueba: pr || null,
                cuenta: !!pr && pr.estado !== "rechazada" };
        });
    }
    /* ¿Cumplió la semana? Todas las piezas con captura cargada y ninguna rechazada. */
    function cumplio(plan, semana, pruebas) {
        if (!plan.length) return true;
        return calendario(plan, semana, pruebas, "9999-12-31").every(function (p) { return p.cuenta; });
    }
    /* Estado del compromiso. emb: { estado, contrato_fecha }. Mira las semanas completas desde que firmó (hasta 8 atrás).
       faltas = semanas seguidas sin cumplir, contando desde la última semana cerrada. */
    function compromiso(emb, plan, pruebas, hoy, tolerancia) {
        if (!emb || !emb.contrato_fecha) return { estado: "sin_contrato", faltas: 0, semanas: [], activo: false };
        var actual = semanaDe(hoy), desde = semanaDe(emb.contrato_fecha), semanas = [], s = mas(actual, -7), n = 0;
        /* la semana en que firmó no cuenta: empieza la siguiente */
        while (s > desde && n < 8) { semanas.push({ semana: s, cumplio: cumplio(plan, s, pruebas) }); s = mas(s, -7); n++; }
        var faltas = 0; for (var i = 0; i < semanas.length && !semanas[i].cumplio; i++) faltas++;
        var cal = calendario(plan, actual, pruebas, hoy), hechas = cal.filter(function (p) { return p.cuenta; }).length;
        var estado = emb.estado === "baja" ? "baja" : emb.estado === "suspendido" ? "suspendido" : faltas > tolerancia ? "pausa" : faltas > 0 ? "riesgo" : "al_dia";
        return { estado: estado, faltas: faltas, semanas: semanas, semana: actual, hechas: hechas, total: cal.length, pct: cal.length ? Math.round(hechas / cal.length * 100) : 100,
            activo: estado === "al_dia" || estado === "riesgo", cumplidas: semanas.filter(function (x) { return x.cumplio; }).length };
    }

    /* ---------- ventas, comisiones y premios ---------- */
    /* Todo lo que vendió: planes cobrados con su código (comisiones ganadas o pagadas) y productos confirmados. */
    function ventas(comisiones, productos) {
        var planes = (comisiones || []).filter(function (c) { return c.estado === "ganada" || c.estado === "pagada"; });
        var prod = (productos || []).filter(function (v) { return v.estado === "confirmada"; });
        var mp = planes.reduce(function (s, c) { return s + num(c.cobrado, 0); }, 0), mq = prod.reduce(function (s, v) { return s + num(v.total, 0); }, 0);
        return { cierres: planes.length, montoPlanes: r2(mp), ventasProductos: prod.length, montoProductos: r2(mq), cantidad: planes.length + prod.length, monto: r2(mp + mq) };
    }
    function comisionProducto(total, pct) { return r2(num(total, 0) * num(pct, 0) / 100); }
    function comisionFranquicia(cfg) { return cfg.ganancia_franquicia > 0 ? r2(cfg.ganancia_franquicia) : r2(cfg.cuota_franquicia * cfg.pct_franquicia / 100); }
    /* Metas por acumulado vendido. */
    function metas(cfg, acumulado) {
        var ac = r2(acumulado), lista = cfg.metas.map(function (m) { return { nombre: m.nombre, monto: m.monto, alcanzada: ac >= m.monto, falta: Math.max(0, r2(m.monto - ac)), avance: Math.max(0, Math.min(100, Math.round(ac / m.monto * 100))) }; });
        return { acumulado: ac, lista: lista, siguiente: lista.filter(function (m) { return !m.alcanzada; })[0] || null, alcanzadas: lista.filter(function (m) { return m.alcanzada; }).length };
    }
    /* Histórico por mes de lo que ganó: planes cobrados con su código, productos confirmados y franquicias firmadas.
       Devuelve los meses (más nuevo primero) con total ganado y vendido, más el resumen para motivar. */
    function historial(comisiones, productos, prospectos, cfg, hoy) {
        var m = {};
        function mes(f, campo, monto, vendido, tipo) {
            var k = String(f || "").slice(0, 7); if (!/^\d{4}-\d{2}$/.test(k)) return;
            var o = m[k] || (m[k] = { mes: k, planes: 0, productos: 0, franquicias: 0, total: 0, vendido: 0, ventas: 0 });
            o[campo] = r2(o[campo] + monto); o.total = r2(o.total + monto); o.vendido = r2(o.vendido + vendido); if (tipo) o.ventas++;
        }
        (comisiones || []).filter(function (c) { return c.estado === "ganada" || c.estado === "pagada"; }).forEach(function (c) { mes(c.fecha_ganada || c.fecha_pago || c.fecha_on, "planes", num(c.comision, 0), num(c.cobrado, 0), true); });
        (productos || []).filter(function (v) { return v.estado === "confirmada"; }).forEach(function (v) { mes(v.fecha_confirmada || v.fecha_on, "productos", num(v.comision, 0), num(v.total, 0), true); });
        (prospectos || []).filter(function (p) { return p.estado === "firmado"; }).forEach(function (p) { mes(p.fecha_firma || p.fecha_mod || p.fecha_on, "franquicias", p.comision != null ? num(p.comision, 0) : comisionFranquicia(cfg), 0, true); });
        var meses = Object.keys(m).sort().reverse().map(function (k) { return m[k]; });
        var actual = String(hoy || "").slice(0, 7), prev = (function () { var y = +actual.slice(0, 4), n = +actual.slice(5, 7) - 1; if (n < 1) { n = 12; y--; } return y + "-" + String(n).padStart(2, "0"); })();
        var total = r2(meses.reduce(function (s, x) { return s + x.total; }, 0)), mejor = meses.slice().sort(function (a, b) { return b.total - a.total; })[0] || null;
        return { meses: meses, total: total, vendido: r2(meses.reduce(function (s, x) { return s + x.vendido; }, 0)), mejor: mejor, esteMes: m[actual] ? m[actual].total : 0, mesAnterior: m[prev] ? m[prev].total : 0,
            promedio: meses.length ? r2(total / meses.length) : 0 };
    }
    /* Escalera de premios. presupuesto = % de lo vendido − lo ya canjeado (pedido o entregado).
       ticket = venta promedio: sirve para decir cuántas ventas faltan. */
    function premios(cfg, v, canjes) {
        var pct = cfg.pct_premios / 100, ganado = r2(v.monto * pct);
        var usado = r2((canjes || []).filter(function (c) { return c.estado !== "rechazado"; }).reduce(function (s, c) { return s + num(c.precio, 0); }, 0));
        var disp = r2(ganado - usado), ticket = v.cantidad ? v.monto / v.cantidad : 0;
        var lista = cfg.premios.map(function (p) {
            var necesita = pct > 0 ? r2(p.precio / pct) : null, falta = Math.max(0, r2(p.precio - disp)), faltaVenta = pct > 0 ? r2(falta / pct) : null;
            return { nombre: p.nombre, linea: p.linea, precio: p.precio, ventasNecesarias: necesita, alcanzado: disp >= p.precio, falta: falta, faltaVender: faltaVenta,
                faltanVentas: faltaVenta != null && ticket > 0 ? Math.ceil(faltaVenta / ticket) : null, avance: p.precio > 0 ? Math.max(0, Math.min(100, Math.round(disp / p.precio * 100))) : 0 };
        });
        var sig = lista.filter(function (p) { return !p.alcanzado; })[0] || null;
        return { ganado: ganado, usado: usado, disponible: disp, ticket: r2(ticket), lista: lista, siguiente: sig, alcanzados: lista.filter(function (p) { return p.alcanzado; }).length };
    }
    /* Resumen para Dirección: una fila por embajador con su cumplimiento. */
    function tablero(embajadores, pruebas, plan, hoy, tolerancia) {
        return (embajadores || []).map(function (e) {
            var mias = (pruebas || []).filter(function (p) { return p.key_usuario === e.key_usuario; }), c = compromiso(e, plan, mias, hoy, tolerancia);
            return { key_usuario: e.key_usuario, nombre: e.nombre, codigo: e.codigo, estado: c.estado, faltas: c.faltas, hechas: c.hechas, total: c.total, cumplidas: c.cumplidas, semanas: c.semanas.length,
                porRevisar: mias.filter(function (p) { return p.estado === "revision"; }).length };
        }).sort(function (a, b) { return b.faltas - a.faltas || String(a.nombre).localeCompare(String(b.nombre)); });
    }
    var ESTADOS = { al_dia: "Al día", riesgo: "En riesgo", pausa: "Código en pausa", suspendido: "Suspendido", baja: "De baja", sin_contrato: "Sin contrato" };

    var API = { DIAS: DIAS, TIPOS: TIPOS, PREMIOS: PREMIOS, CONTRATO: CONTRATO, PLAN: PLAN, KIT: KIT, ESTADOS: ESTADOS, config: config, semanaDe: semanaDe, mas: mas, idPrueba: idPrueba, calendario: calendario, cumplio: cumplio,
        compromiso: compromiso, ventas: ventas, comisionProducto: comisionProducto, comisionFranquicia: comisionFranquicia, metas: metas, historial: historial, METAS: METAS, GANANCIA_FRANQ: GANANCIA_FRANQ, premios: premios, tablero: tablero, r2: r2 };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.EMB = API;
})(typeof window !== "undefined" ? window : this);
