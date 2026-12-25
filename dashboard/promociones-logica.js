/* =====================================================================================================
   Rendimiento de promociones · lógica pura (sin pantalla), probada en pruebas/promociones.test.js.
   Entrada: las ventas de paquetes del ERP (filas de listar_ventas, de 12 meses antes del período hasta hoy) y los
   paquetes (listar_paquetes, para saber días y personas). Para cada paquete vendido en el período calcula:
   - precio real por persona y por mes, comparado con el plan de precio normal (Plan Mensual);
   - quién lo compró: NUEVO (sin compras en los 12 meses anteriores), RECUPERADO (su último plan había vencido hace
     más de 30 días) o YA CLIENTE (tenía un plan vigente o vencido hace 30 días o menos: igual iba a renovar);
   - el descuento que se les dio a los que ya eran clientes (plata que se regaló, estimada contra el precio normal);
   - cuántos renovaron cuando terminó (dentro de los 30 días) y si fue a precio normal o con otra promo;
   - un semáforo: repetir, ajustar o cortar.
   Nada de esto se guarda en el repositorio: todo se calcula en el navegador con los datos del ERP de cada país.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var GRACIA = 30;          // días después del vencimiento en los que todavía cuenta como «ya cliente» / «renovó»
    var HISTORIA = 365;       // días hacia atrás para decir que alguien es nuevo
    var NORMAL = 0.97;        // desde el 97% del precio normal por persona-mes, el paquete se considera de precio normal
    var MINIMO = 10;          // personas necesarias para dar un semáforo
    var REGLAS = { verdeTraen: 0.5, verdeRenuevan: 0.4, rojoYaClientes: 0.7, rojoRenuevan: 0.2, minimoRenovacion: 10 };

    function sinTildes(s) { return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
    function dia(f) { return String(f || "").slice(0, 10); }
    function sumar(f, n) { var d = new Date(dia(f) + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
    function entreDias(a, b) { return Math.round((Date.parse(dia(b) + "T12:00:00Z") - Date.parse(dia(a) + "T12:00:00Z")) / 86400000); }

    /* Días y personas según el nombre, cuando el paquete ya no figura en listar_paquetes. */
    function duracion(nombre) {
        var n = sinTildes(nombre);
        if (/anual|12 meses/.test(n)) return 365;
        if (/semestral|6 meses/.test(n)) return 180;
        if (/trimestral|3 meses/.test(n)) return 90;
        if (/2 meses|dos meses|bimestral/.test(n)) return 60;
        if (/2 semanas/.test(n)) return 14;
        if (/10 dias/.test(n)) return 10;
        if (/semanal|semana/.test(n)) return 7;
        if (/diario|\bdia\b/.test(n)) return 1;
        return 30;
    }
    function personas(nombre) {
        var n = sinTildes(nombre);
        if (/(3|tres) personas|x ?3\b/.test(n)) return 3;
        if (/(2|dos) personas|x ?2\b|pareja/.test(n)) return 2;
        return 1;
    }
    function esBeca(nombre, precio) { return /beca|cortesia|canje/.test(sinTildes(nombre)) || !(Number(precio) > 0); }

    /* Catálogo: nombre normalizado → { dias, personas }. */
    function catalogo(paquetes) {
        var c = {};
        (paquetes || []).forEach(function (p) {
            if (!p || !p.descripcion) return;
            var d = Number(p.dias) || duracion(p.descripcion), pe = Number(p.participantes) || personas(p.descripcion);
            c[sinTildes(p.descripcion)] = { dias: d, personas: pe };
        });
        return c;
    }
    function datosPaquete(cat, nombre) { return cat[sinTildes(nombre)] || { dias: duracion(nombre), personas: personas(nombre) }; }

    /* Precio por persona y por mes de 30 días. */
    function precioPersonaMes(precio, dias, pers) { var m = Math.max(dias, 1) / 30; return (Number(precio) || 0) / Math.max(pers, 1) / m; }

    /* El precio normal: el del Plan Mensual (o «Paquete Mensual», «Mensualidad»). Si hay varios, el más vendido. */
    function precioNormal(ventas, paquetes) {
        var cuenta = {};
        (ventas || []).forEach(function (v) {
            var n = sinTildes(v.paquete);
            if (/^(plan|paquete) mensual$|^mensual(idad)?$/.test(n) && Number(v.precio) > 0) { var k = String(Math.round(v.precio)); cuenta[k] = (cuenta[k] || 0) + 1; }
        });
        var mejor = Object.keys(cuenta).sort(function (a, b) { return cuenta[b] - cuenta[a]; })[0];
        if (mejor) return Number(mejor);
        var p = (paquetes || []).filter(function (x) { return /^(plan|paquete) mensual$|^mensual(idad)?$/.test(sinTildes(x.descripcion)) && Number(x.precio) > 0; })[0];
        return p ? Number(p.precio) : 0;
    }

    /* Ventas → compras por persona (una por cada cliente de la venta), ordenadas por fecha. */
    function compras(ventas, cat) {
        var out = [];
        (ventas || []).forEach(function (v) {
            var f = dia(v.fecha); if (!f) return;
            var dp = datosPaquete(cat, v.paquete), cls = [];
            (v.clientes || []).forEach(function (c) { var k = c && typeof c === "object" ? (c.key_usuario || c.key) : c; if (k) cls.push(String(k)); });
            if (!cls.length && v.key_usuario) cls.push(String(v.key_usuario));
            var ppm = precioPersonaMes(v.precio, dp.dias, dp.personas);
            cls.forEach(function (k) {
                out.push({ venta: v.key_paquete_venta || "", cliente: k, f: f, fin: sumar(f, dp.dias), paquete: String(v.paquete || "Paquete").trim(), sucursal: v.sucursal || "",
                    precio: Number(v.precio) || 0, dias: dp.dias, personas: dp.personas, ppm: ppm });
            });
        });
        return out.sort(function (a, b) { return a.f < b.f ? -1 : a.f > b.f ? 1 : 0; });
    }

    /* Tipo de comprador: lo que compró antes esa persona (dentro de los 365 días anteriores). */
    function tipoComprador(previas, c) {
        var lim = sumar(c.f, -HISTORIA), maxFin = null;
        previas.forEach(function (p) { if (p.f >= lim && p.venta !== c.venta && (p.f < c.f || (p.f === c.f && p.venta < c.venta)) && (!maxFin || p.fin > maxFin)) maxFin = p.fin; });
        if (!maxFin) return "nuevo";
        return entreDias(maxFin, c.f) <= GRACIA ? "ya_cliente" : "recuperado";
    }
    /* Qué pasó cuando terminó: «vigente» (todavía no terminó o no pasaron los 30 días), «renovo_normal», «renovo_promo» o «no_renovo». */
    function renovacion(siguientes, c, hoy, ref) {
        var limite = sumar(c.fin, GRACIA);
        var sig = siguientes.filter(function (p) { return p.venta !== c.venta && (p.f > c.f || (p.f === c.f && p.venta > c.venta)); })[0];
        if (sig && sig.f <= limite) return sig.ppm >= ref * NORMAL || !ref ? "renovo_normal" : "renovo_promo";
        if (limite > hoy) return "vigente";
        return "no_renovo";
    }

    /* Análisis completo. opciones: { desde, hasta, hoy, sucursal }. */
    function analizar(ventas, paquetes, op) {
        op = op || {};
        var cat = catalogo(paquetes), ref = op.precioNormal || precioNormal(ventas, paquetes), hoy = op.hoy || new Date().toISOString().slice(0, 10);
        var todas = compras(ventas, cat), porCliente = {};
        todas.forEach(function (c) { (porCliente[c.cliente] = porCliente[c.cliente] || []).push(c); });
        var enPeriodo = todas.filter(function (c) { return c.f >= op.desde && c.f <= op.hasta && (!op.sucursal || c.sucursal === op.sucursal); });
        var porPaq = {}, ventasVistas = {};
        enPeriodo.forEach(function (c) {
            var g = porPaq[c.paquete] || (porPaq[c.paquete] = { paquete: c.paquete, ventas: 0, personas: 0, vendido: 0, dias: c.dias, pers: c.personas, precios: {},
                nuevo: 0, recuperado: 0, ya_cliente: 0, regalado: 0, renovo_normal: 0, renovo_promo: 0, no_renovo: 0, vigente: 0 });
            if (!ventasVistas[c.venta + "|" + c.paquete]) { ventasVistas[c.venta + "|" + c.paquete] = 1; g.ventas++; g.vendido += c.precio; g.precios[Math.round(c.precio)] = (g.precios[Math.round(c.precio)] || 0) + 1; }
            g.personas++;
            var hist = porCliente[c.cliente] || [], tipo = tipoComprador(hist, c);
            g[tipo]++;
            if (tipo === "ya_cliente" && ref && c.ppm < ref) g.regalado += (ref - c.ppm) * (c.dias / 30);
            g[renovacion(hist, c, hoy, ref)]++;
        });
        var filas = Object.keys(porPaq).map(function (k) {
            var g = porPaq[k], precio = Number(Object.keys(g.precios).sort(function (a, b) { return g.precios[b] - g.precios[a]; })[0]) || 0;
            g.precio = precio;
            g.ppm = precioPersonaMes(precio, g.dias, g.pers);
            g.descuento = ref ? Math.max(0, 1 - g.ppm / ref) : 0;
            g.beca = esBeca(g.paquete, precio);
            g.promo = !g.beca && !!ref && g.ppm < ref * NORMAL;
            g.medibles = g.renovo_normal + g.renovo_promo + g.no_renovo;
            g.semaforo = semaforo(g);
            delete g.precios;
            return g;
        }).sort(function (a, b) { return b.vendido - a.vendido; });
        return { precioNormal: ref, filas: filas, totales: totales(filas), sucursales: Object.keys(todas.reduce(function (o, c) { if (c.sucursal && c.f >= op.desde && c.f <= op.hasta) o[c.sucursal] = 1; return o; }, {})).sort() };
    }

    /* Semáforo de una promo. */
    function semaforo(g) {
        if (g.beca) return { color: "gris", texto: "Beca o cortesía" };
        if (!g.promo) return { color: "gris", texto: "Precio normal" };
        if (g.personas < MINIMO) return { color: "gris", texto: "Pocos datos" };
        var traen = (g.nuevo + g.recuperado) / g.personas, ya = g.ya_cliente / g.personas;
        var renuevan = g.medibles >= REGLAS.minimoRenovacion ? (g.renovo_normal + g.renovo_promo) / g.medibles : null;
        if (ya >= REGLAS.rojoYaClientes || (renuevan != null && renuevan < REGLAS.rojoRenuevan)) return { color: "rojo", texto: "Cortar o cambiar" };
        if (traen >= REGLAS.verdeTraen && (renuevan == null || renuevan >= REGLAS.verdeRenuevan)) return { color: "verde", texto: "Repetir" };
        return { color: "amarillo", texto: "Ajustar" };
    }

    function totales(filas) {
        var t = { vendido: 0, vendidoPromo: 0, personas: 0, personasPromo: 0, nuevo: 0, recuperado: 0, ya_cliente: 0, regalado: 0,
            promo: { renovo: 0, normal: 0, medibles: 0 }, normal: { renovo: 0, normal: 0, medibles: 0 }, ppmPromo: 0 };
        var sumaPpm = 0;
        filas.forEach(function (g) {
            t.vendido += g.vendido; t.personas += g.personas;
            var dest = g.promo ? t.promo : g.beca ? null : t.normal;
            if (dest) { dest.renovo += g.renovo_normal + g.renovo_promo; dest.normal += g.renovo_normal; dest.medibles += g.medibles; }
            if (!g.promo) return;
            t.vendidoPromo += g.vendido; t.personasPromo += g.personas; t.nuevo += g.nuevo; t.recuperado += g.recuperado; t.ya_cliente += g.ya_cliente; t.regalado += g.regalado;
            sumaPpm += g.ppm * g.personas;
        });
        t.ppmPromo = t.personasPromo ? sumaPpm / t.personasPromo : 0;
        return t;
    }

    /* ---------- Qué se vende hoy en caja (control de precios) ---------- */
    /* Promos de una fecha: meses del año en los que tiene sentido venderlas. */
    var TEMPORADAS = [[/navid/, [11, 12]], [/carnaval/, [1, 2, 3]], [/halloween/, [10]], [/black friday/, [11]], [/dia del? (la )?madre/, [5]], [/dia del? padre/, [3, 6]],
        [/dia de la mujer/, [3, 10]], [/patria/, [8]], [/primavera/, [9, 10]], [/verano/, [12, 1, 2, 3]]];
    function fueraDeFecha(nombre, hoy) {
        var n = sinTildes(nombre), m = Number(dia(hoy).slice(5, 7));
        return TEMPORADAS.some(function (t) { return t[0].test(n) && t[1].indexOf(m) < 0; });
    }
    function esMensual(nombre) { return /^(plan|paquete) mensual$|^mensual(idad)?$/.test(sinTildes(nombre)); }
    /* Lista de lo vendible en caja con su precio por persona y mes, y los avisos. opciones: { hoy, precioNormal }.
       «necesita» = cuánta gente más tiene que comprar a ese precio para juntar lo mismo que a precio normal. */
    function enCaja(paquetes, ventas, op) {
        op = op || {};
        var hoy = op.hoy || new Date().toISOString().slice(0, 10), ref = op.precioNormal || precioNormal(ventas, paquetes), hace30 = sumar(hoy, -29), v30 = {}, ult = {};
        (ventas || []).forEach(function (v) {
            var k = sinTildes(v.paquete), f = dia(v.fecha); if (!f || f > hoy) return;
            if (f >= hace30) v30[k] = (v30[k] || 0) + 1;
            if (!ult[k] || f > ult[k]) ult[k] = f;
        });
        var vistos = {}, filas = [];
        (paquetes || []).forEach(function (p) {
            if (!p || p.vendible_en_caja !== true || !p.descripcion || esBeca(p.descripcion, p.precio)) return;
            var k = sinTildes(p.descripcion), id = k + "|" + Number(p.precio); if (vistos[id]) return; vistos[id] = 1;
            var d = Number(p.dias) || duracion(p.descripcion), pe = Number(p.participantes) || personas(p.descripcion), ppm = precioPersonaMes(p.precio, d, pe);
            var corto = d < 25, promo = !corto && !!ref && ppm < ref * NORMAL;
            filas.push({ paquete: String(p.descripcion).replace(/\s+/g, " ").trim(), precio: Number(p.precio), dias: d, personas: pe, ppm: ppm, corto: corto, promo: promo,
                mensual: esMensual(p.descripcion), descuento: promo ? 1 - ppm / ref : 0, necesita: promo ? ref / ppm - 1 : 0, ventas30: v30[k] || 0, ultima: ult[k] || "",
                fueraDeFecha: fueraDeFecha(p.descripcion, hoy) });
        });
        filas.sort(function (a, b) { return a.corto !== b.corto ? (a.corto ? 1 : -1) : a.ppm - b.ppm || (a.paquete < b.paquete ? -1 : 1); });
        /* Casi iguales: mismos días y personas, y hasta 3 % de diferencia con el más barato del grupo. */
        var grupos = [];
        filas.forEach(function (f) {
            if (f.corto) return;
            var g = grupos.filter(function (x) { return x[0].dias === f.dias && x[0].personas === f.personas && f.precio <= x[0].precio * 1.03; })[0];
            if (g) g.push(f); else grupos.push([f]);
        });
        return { precioNormal: ref, filas: filas, promos: filas.filter(function (f) { return f.promo; }).length, sinMensual: filas.length > 0 && !filas.some(function (f) { return f.mensual; }),
            repetidos: grupos.filter(function (g) { return g.length > 1; }).map(function (g) { return g.map(function (f) { return f.paquete; }); }),
            vencidas: filas.filter(function (f) { return f.fueraDeFecha; }).map(function (f) { return f.paquete; }) };
    }

    /* Meses (AAAA-MM) que hay que leer para un período: desde 12 meses antes del inicio hasta el mes de hoy. */
    function mesesNecesarios(desde, hoy) {
        var a = sumar(desde, -HISTORIA).slice(0, 7), b = dia(hoy).slice(0, 7), out = [];
        var y = Number(a.slice(0, 4)), m = Number(a.slice(5, 7));
        while (true) { var k = y + "-" + (m < 10 ? "0" : "") + m; out.push(k); if (k >= b) break; m++; if (m > 12) { m = 1; y++; } }
        return out;
    }
    function finDeMes(mes) { var y = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7)); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); }

    var API = { GRACIA: GRACIA, HISTORIA: HISTORIA, NORMAL: NORMAL, MINIMO: MINIMO, REGLAS: REGLAS, sinTildes: sinTildes, sumar: sumar, entreDias: entreDias,
        duracion: duracion, personas: personas, esBeca: esBeca, catalogo: catalogo, precioPersonaMes: precioPersonaMes, precioNormal: precioNormal,
        compras: compras, tipoComprador: tipoComprador, renovacion: renovacion, analizar: analizar, semaforo: semaforo, mesesNecesarios: mesesNecesarios, finDeMes: finDeMes, enCaja: enCaja, fueraDeFecha: fueraDeFecha };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    raiz.PROMO_LOGICA = API;
})(typeof window !== "undefined" ? window : this);
