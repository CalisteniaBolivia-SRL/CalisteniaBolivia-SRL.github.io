/* =====================================================================================================
   Buscador de inmuebles (SIP) · lógica: cálculo, veredicto, orden, duplicados y lectura de textos.
   Sin pantalla y sin IA. La MISMA lógica corre en el panel (dashboard/buscador-inmuebles.js) y en el servidor
   (functions/buscador-logica.js es copia exacta; lo verifica pruebas/buscador-inmuebles.test.js).
   Negocio: alquilar a 10 años con opción de compra, construir o remodelar, subalquilar y pagar el inmueble con
   el flujo del proyecto. Todo en dólares.
   Aviso (inb_aviso/<id>):
     { link, fuente, titulo, tipo: "terreno"|"local", operacion: "alquiler"|"venta", zona, direccion, m2,
       precio, moneda: "USD"|"PYG"|"BOB", publicado, contacto, fotos: [], descripcion, confirmar: [], senales: [], riesgos: [],
       visto1, visto2, historial: [{ f, precio, moneda }], baja: { f, de, a, moneda } | null, duplicadoDe,
       ubic: { lat, lng, de }, entorno: { comercios, avenida: { m, nombre }, f }, ubicOk: true|false|null (lo que dice el director),
       decision: "si"|"no"|null, tel, correo, propuestas: [{ f, medio, para, por, asunto, texto }],
       estado, motivo, notas: [], sup: { m2Rent, renta, rentaReal, costoM2, obraTotal, prima, mesesObra; en urbanización: precioLote, vend, urbM2, fijos } }
   Lo que no figura en el aviso queda null («sin dato»): nunca se completa con un valor inventado.
   ===================================================================================================== */
(function (raiz) {
    "use strict";

    /* Reglas del director (25/12/2026). Se cambian en Configuración; acá quedan los valores de arranque. */
    var REGLAS = {
        obraM2: 250, pctRent: 50, pctRentGrande: 35, loteGrande: 3000, pctRentLocal: 100, iva: 10, caja: 10, prima: 20000,
        fondoMeses: 6, comision: 0.55, recupero: 36, mesesObra: 6, escritura: 60, creditoAnios: 10, creditoTasa: 9, cuotaMax: 70,
        oferta: 90, renta: 12, rentaZona: {}, zonas: ["Asunción", "Lambaré", "Fernando de la Mora", "San Lorenzo", "Luque", "Mariano Roque Alonso"],
        m2Prioridad: 700, hora: "07:40", activo: true, razon: "S&P Desarrolladora", ubicBuena: 30, ubicMala: 10, ubicAvenida: 200, ubicLejos: 500, maxLecturas: 120, topeMes: 4000, costoLectura: 0, it: 0, m2Min: 0, m2MinLocal: 0
    };
    /* Lo que cambia de un país a otro. Para sumar uno: agregarlo acá, darle una fuente permitida en el servidor y habilitar sus datos
       en firestore.rules. Los datos de cada país van en colecciones aparte (pre) y nunca se mezclan.
       ivaDentro: el impuesto se calcula sobre el precio final (Bolivia: 13 % de IVA y 3 % de IT); si no, va sumado encima. */
    var PAISES = {
        py: { id: "py", pre: "inb_", nombre: "Paraguay", empresa: "sp-py", ciudad: "Asunción", area: "Asunción y Gran Asunción", moneda: "PYG", monedaNombre: "Guaraníes", simbolo: "Gs", tc: "py", banco: "Banco Central del Paraguay", fuentes: ["Clasipar", "UbicaProp"],
            tel: "595", telLocal: /^0?(9\d{8})$/, telEj: "0981 123 456", coordEj: "-25.28, -57.63", limites: [-28, -19, -63, -54], ivaDentro: false, reglas: {},
            /* Ley 3966/10: lote de 360 m² (art. 227); para plazas y edificios públicos 5 % desde 2 ha y 7 % desde 3 ha (art. 247). Lo demás son supuestos. */
            urb: { loteMin: 360, cesion: [[2, 5], [3, 7]], reglas: { calles: 30, loteM2: 360, urbM2: 8, fijos: 25000, comer: 8, admin: 5, impVenta: 1.5, impRenta: 10, margen: 20, tramite: 8, ritmo: 15, ventaMax: 60, lecturas: 40, entrega: 10, cuotas: 60, etapa1: 30, opcion: 3, pagoTierra: 36, oferta: 90, precioLote: {}, zonas: ["Limpio", "Capiatá", "Itauguá", "Areguá", "Ñemby", "Villa Elisa", "San Antonio", "Ypané", "Guarambaré", "J. Augusto Saldívar", "Itá", "Ypacaraí", "Villa Hayes", "Benjamín Aceval"] } } },
        bo: { id: "bo", pre: "inb_bo_", nombre: "Bolivia", empresa: "sp-bo", ciudad: "Santa Cruz de la Sierra", area: "Santa Cruz de la Sierra y su área metropolitana", moneda: "BOB", monedaNombre: "Bolivianos", simbolo: "Bs", tc: "bo", banco: "Banco Central de Bolivia", fuentes: ["RE/MAX Bolivia"],
            tel: "591", telLocal: /^0?([67]\d{7})$/, telEj: "712 34567", coordEj: "-17.78, -63.18", limites: [-23, -9.6, -69.7, -57.4], ivaDentro: true,
            reglas: { iva: 13, it: 3, zonas: ["Santa Cruz de la Sierra", "Warnes", "Cotoca", "La Guardia", "Porongo", "Montero"], m2Min: 400, m2MinLocal: 100, maxLecturas: 150, topeMes: 6000 },
            /* Santa Cruz, Código de Urbanismo: hasta 40 % entre vías y áreas públicas, 17 % de ellas para áreas verdes y equipamiento; lote de 150 m² (Z4.1) o 300 m² (Z4.2). Lo demás son supuestos. */
            urb: { loteMin: 150, cesion: [[0, 17]], reglas: { calles: 23, loteM2: 300, urbM2: 15, fijos: 25000, comer: 8, admin: 5, impVenta: 3, impRenta: 25, margen: 20, tramite: 12, ritmo: 15, ventaMax: 60, lecturas: 10, entrega: 10, cuotas: 60, etapa1: 30, opcion: 3, pagoTierra: 36, oferta: 90, precioLote: {}, zonas: ["El Torno", "Portachuelo"] } } }
    };
    function pais(id) { return PAISES[id] || PAISES.py; }
    var SIMBOLO = { PYG: "Gs ", BOB: "Bs ", USD: "USD " };
    /* [clave, rótulo, mínimo, máximo, solo en ese país] de lo que se edita como número. */
    var CAMPOS = [
        ["obraM2", "Obra: USD por m²", 0, 5000], ["pctRent", "m² rentables: % del terreno", 1, 400], ["loteGrande", "Lote grande: desde cuántos m²", 1, 1e6],
        ["pctRentGrande", "m² rentables en lote grande: %", 1, 400], ["pctRentLocal", "m² rentables de un local ya construido: %", 1, 100], ["iva", "IVA %", 0, 50], ["it", "Impuesto a las transacciones (IT) %", 0, 20, "bo"],
        ["caja", "Caja de mantenimiento y vacancia %", 0, 90], ["prima", "Prima de opción (USD)", 0, 1e7], ["fondoMeses", "Fondo de arranque (meses de canon)", 0, 36],
        ["comision", "Comisión inmobiliaria (cánones)", 0, 12], ["recupero", "Recupero máximo (meses desde la apertura)", 1, 240], ["mesesObra", "Meses de obra", 0, 48],
        ["escritura", "Escritura: mes desde la firma", 1, 240], ["creditoAnios", "Crédito: años", 1, 40], ["creditoTasa", "Crédito: % anual en USD", 0, 60],
        ["cuotaMax", "Cuota máxima: % del flujo", 1, 100], ["oferta", "Oferta de apertura: % del máximo", 1, 100], ["renta", "Renta a inquilinos por defecto (USD/m² con IVA)", 0, 500],
        ["m2Prioridad", "Prioridad: desde cuántos m²", 0, 1e6], ["m2Min", "No traer terrenos de menos de (m²)", 0, 1e5, "bo"], ["m2MinLocal", "No traer locales de menos de (m²)", 0, 1e5, "bo"],
        ["ubicBuena", "Ubicación buena: desde cuántos comercios a 600 m", 1, 2000], ["ubicMala", "Ubicación que no entra: menos de cuántos comercios a 600 m", 0, 2000], ["ubicAvenida", "Ubicación buena: avenida o ruta a menos de (metros)", 10, 1000], ["ubicLejos", "Ubicación que no entra: avenida o ruta a más de (metros)", 50, 1000], ["maxLecturas", "Lecturas por corrida (tope)", 5, 200], ["topeMes", "Lecturas por mes (tope)", 100, 10000], ["costoLectura", "Costo por lectura (USD)", 0, 1]
    ];
    var ESTADOS = ["Nuevo", "Contactado", "Visitado", "Carta enviada", "Negociando", "Cerrado", "Descartado"];
    var VEREDICTOS = ["VA", "VA CON AJUSTES", "SIN DATOS", "NO VA"];

    function esNum(v) { return typeof v === "number" && isFinite(v); }
    function num(v) { if (v === "" || v == null) return null; var n = Number(v); return isFinite(n) ? n : null; }
    function sinTildes(t) { return String(t == null ? "" : t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
    function dias(a, b) { return Math.round((Date.parse(String(b).slice(0, 10) + "T00:00:00Z") - Date.parse(String(a).slice(0, 10) + "T00:00:00Z")) / 864e5); }

    function reglas(g) {
        var p = pais(g && g.pais), D = Object.assign({}, REGLAS, p.reglas), r = Object.assign({}, D, g || {}, { pais: p.id });
        CAMPOS.forEach(function (c) { var v = num(r[c[0]]); r[c[0]] = v == null || v < c[2] || v > c[3] ? D[c[0]] : v; });
        r.rentaZona = Object.assign({}, (g && g.rentaZona) || {});
        r.zonas = Array.isArray(r.zonas) && r.zonas.length ? r.zonas.slice() : D.zonas.slice();
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(r.hora))) r.hora = D.hora;
        r.urb = reglasUrb(g && g.urb, p); return r;
    }
    function campos(id) { return CAMPOS.filter(function (c) { return !c[4] || c[4] === pais(id).id; }); }
    /* De lo que paga el inquilino, cuánto queda sin impuestos. */
    function sinImpuestos(r) { return pais(r.pais).ivaDentro ? 1 - (r.iva + r.it) / 100 : 1 / (1 + r.iva / 100); }

    /* ---------- cálculo ---------- */
    /* Valor presente de n cuotas iguales a la tasa mensual i. */
    function valorPresente(cuota, i, n) { return i > 0 ? cuota * (1 - Math.pow(1 + i, -n)) / i : cuota * n; }

    /* Números del proyecto. e: { m2r, renta, obra, prima, mesesObra } · canon: el que se quiere probar. */
    function base(e, r) {
        var ingreso = e.m2r * e.renta * sinImpuestos(r), N = ingreso * (1 - r.caja / 100), K = r.fondoMeses + r.comision;
        return { ingreso: ingreso, N: N, K: K, canonMax: (r.recupero * N - e.obra - e.prima) / (r.recupero + K),
            credito: valorPresente(r.cuotaMax / 100 * N, r.creditoTasa / 1200, r.creditoAnios * 12), abiertos: Math.max(0, r.escritura - e.mesesObra) };
    }
    function conCanon(e, r, canon) {
        var b = base(e, r), inversion = e.obra + e.prima + b.K * canon, flujo = b.N - canon, cajaEsc = b.abiertos * flujo - inversion, pagados = b.abiertos * canon;
        return { canon: canon, ingreso: b.ingreso, N: b.N, obra: e.obra, prima: e.prima, inversion: inversion, flujo: flujo, recupero: flujo > 0 ? inversion / flujo : null,
            abiertos: b.abiertos, caja: cajaEsc, credito: b.credito, canones: pagados, precioMax: b.credito + cajaEsc + pagados + e.prima };
    }

    function aUsd(precio, moneda, tc) {
        if (!esNum(precio)) return null;
        if (moneda === "USD") return precio;
        return (moneda === "PYG" || moneda === "BOB") && tc > 0 ? precio / tc : null;
    }
    function zonaRegla(zona, r) { var z = sinTildes(zona); return r.zonas.filter(function (x) { return sinTildes(x) === z; })[0] || null; }

    /* Supuestos de un aviso: primero lo que cargó el director en la ficha, después la zona y al final la regla general. */
    function supuestos(a, r) {
        var s = a.sup || {}, local = a.tipo === "local", m2 = num(a.m2), z = zonaRegla(a.zona, r), rz = z ? num(r.rentaZona[z]) : null;
        var pct = local ? r.pctRentLocal : m2 > r.loteGrande ? r.pctRentGrande : r.pctRent;
        var m2r = num(s.m2Rent), renta = num(s.renta), costo = num(s.costoM2), total = num(s.obraTotal);
        if (m2r == null && m2 > 0) m2r = m2 * pct / 100;
        var obra = total != null ? total : costo != null && m2r != null ? costo * m2r : !local && m2r != null ? r.obraM2 * m2r : null;
        return { m2r: m2r, m2rPropio: num(s.m2Rent) != null, pct: pct, renta: renta != null ? renta : rz != null ? rz : r.renta, rentaReal: renta != null && s.rentaReal === true,
            rentaDe: renta != null ? (s.rentaReal === true ? "renta real cargada" : "supuesto de esta ficha") : rz != null ? "supuesto de la zona" : "supuesto general",
            obra: obra, obraReal: total != null || costo != null, prima: num(s.prima) != null ? num(s.prima) : r.prima, mesesObra: num(s.mesesObra) != null ? num(s.mesesObra) : r.mesesObra };
    }

    function redondo(n) { return Math.round(n).toLocaleString("es-PY").replace(/,/g, "."); }
    function usd(n) { return esNum(n) ? (n < 0 ? "−" : "") + "USD " + redondo(Math.abs(n)) : "sin dato"; }

    /* Renta por m² con la que el pedido entraría justo. En venta, el precio máximo sube con la renta: se busca por mitades. */
    function rentaNecesaria(e, r, pedido, venta) {
        if (!(e.m2r > 0)) return null;
        function max(x) { var y = Object.assign({}, e, { renta: x }), c = base(y, r).canonMax; return c <= 0 ? 0 : venta ? conCanon(y, r, c).precioMax : c; }
        var a = 0, b = 500; if (max(b) < pedido) return null;
        for (var i = 0; i < 60; i++) { var m = (a + b) / 2; if (max(m) >= pedido) b = m; else a = m; }
        return b;
    }

    /* A veces el portal pone el aviso en una ciudad y el título dice otra («terreno en Ypacaraí» cargado en Asunción). Devuelve esa otra ciudad o null.
       No cuentan las calles, rutas ni barrios que se llaman como una ciudad; si el título nombra la ciudad del portal, vale esa. */
    var CIUDADES = ["Asunción", "Lambaré", "Fernando de la Mora", "San Lorenzo", "Luque", "Capiatá", "Mariano Roque Alonso", "Ñemby", "Villa Elisa", "Limpio", "Areguá", "Itauguá", "Ypacaraí", "Ypané", "San Bernardino", "Altos", "Caacupé", "Villeta", "Guarambaré", "Nueva Italia", "Emboscada", "Benjamín Aceval", "Villa Hayes", "Paraguarí", "Encarnación", "Ciudad del Este",
        "Santa Cruz de la Sierra", "Warnes", "Cotoca", "Porongo", "Montero", "La Guardia", "El Torno", "Samaipata", "Buena Vista", "Portachuelo", "Pailón", "Cochabamba"];
    var COMUNES = ["limpio", "altos", "emboscada", "buena vista"];
    function otraCiudad(a) {
        var z = sinTildes(a.zona).trim(), t = sinTildes(a.titulo), dir = sinTildes(a.direccion).trim();
        if (!z || a.manual || a.ubicOk === true) return null;
        function enTitulo(c) {
            var re = new RegExp("(^|[^a-z])" + c + "(?![a-z])", "g"), m;
            while ((m = re.exec(t))) { var antes = t.slice(0, m.index + m[1].length);
                if (!/(\b(avda?|av|avenida|calle|ruta|via|canal|carretera|barrio|bo|dr|doctor|gral|general|mcal|mariscal|la|virgen|camino|hacia|cerca|minutos?|min|km|kms|metros|mts|limite|esq|esquina|casi|sobre|s)\b[\s./°]*(a |de |con |al )?|\by )$/.test(antes) && (COMUNES.indexOf(c) < 0 || /\b(en|ciudad de)\s+$/.test(antes))) return true; }
            return false;
        }
        var enZona = enTitulo(z);
        return CIUDADES.filter(function (n) { var c = sinTildes(n); return c !== z && (enZona ? t.indexOf(", " + c + ", " + z) >= 0 : dir === c || enTitulo(c)); })[0] || null;
    }
    /* Todo sobre un aviso: supuestos, números con el canon máximo, con el pedido, máximo, veredicto y oferta. */
    function calcular(a, reglasG, tc) {
        var urb = modulo(a) === "urb", c = urb ? numerosUrb(a, reglasG, tc) : numeros(a, reglasG, tc), otra; c.ubic = ubicacion(a, reglasG); if (!/^VA/.test(c.veredicto)) return c;
        /* los números no alcanzan: si la ubicación no entra en el negocio, no va aunque cierre la cuenta */
        if (c.ubic.nivel === "no") { c.porUbicacion = true; c.veredicto = "NO VA"; c.razon = "Los números cierran, pero " + (urb ? "" : "la ubicación no entra en el negocio: ") + c.ubic.texto; if (!urb) c.cambiar = "Si conocés el lugar y te sirve, marcalo en «Ubicación»."; }
        /* con la ciudad equivocada, la cuenta usa los precios de otro lugar */
        else if ((otra = otraCiudad(a))) { c.otraCiudad = otra; c.veredicto = "SIN DATOS"; c.oferta = null; c.razon = "El portal lo puso en " + a.zona + ", pero el aviso dice " + otra + ": la cuenta usa precios de otro lugar."; c.cambiar = "Corregí la zona en «Corregir datos» o, si está bien, marcá «Lo conozco: sirve» en «Ubicación»."; }
        return c;
    }
    /* ¿Dónde está? Con el punto GPS se cuentan los comercios y la avenida más cercana (OpenStreetMap). Manda lo que diga el director. */
    function ubicacion(a, reglasG) {
        if (modulo(a) === "urb") return ubicacionUrb(a);
        var r = reglas(reglasG), e = a.entorno, t = e ? e.comercios + (e.comercios === 1 ? " comercio" : " comercios") + " a menos de 600 m y " + (e.avenida ? "avenida o ruta a " + redondo(e.avenida.m) + " m" + (e.avenida.nombre ? " (" + e.avenida.nombre + ")" : "") : "ninguna avenida a menos de 1 km") + "." : "";
        if (a.ubicOk === true) return { nivel: "buena", texto: "La confirmaste vos." + (t ? " Alrededor: " + t : "") };
        if (a.ubicOk === false) return { nivel: "no", texto: "dijiste que el lugar no sirve." };
        /* pista: el aviso dice avenida, esquina o zona comercial; vale para pedir el punto, no para ofertar */
        var pista = (a.senales || []).some(function (s) { return /avenida|esquina|comercial/.test(s); });
        if (!a.ubic) return fueraDeUso(a) ? { nivel: "no", texto: "el aviso dice que es " + fueraDeUso(a) + "." } : { nivel: "falta", pista: pista, texto: "El aviso no trae el punto GPS: no sabemos si el lugar sirve." };
        if (!e) return { nivel: "falta", medir: true, pista: pista, texto: "Está el punto GPS, pero todavía no se midió qué hay alrededor." };
        if (e.comercios < r.ubicMala || !e.avenida || e.avenida.m > r.ubicLejos) return { nivel: "no", texto: "poco movimiento. " + t };
        return { nivel: e.comercios >= r.ubicBuena && e.avenida && e.avenida.m <= r.ubicAvenida ? "buena" : "dudosa", texto: t };
    }
    /* El modelo es para la mancha urbana con mucho tráfico: esto lo dice el propio aviso. */
    function fueraDeUso(a) {
        var s = sinTildes([a.titulo, a.direccion, a.descripcion].join(" . "));
        return /(zona rural|area rural|terreno rural|granja|chacra|estancia|ganader|agricol|casa ?quinta|casa de campo|tranquera)/.test(s) ? "rural" : /(barrio|condominio|urbanizacion) (cerrad|privad)[oa]/.test(s) ? "un barrio cerrado" : null;
    }
    var NIVELES = { buena: ["ubicación buena", "ok"], dudosa: ["ubicación dudosa", "warn"], falta: ["falta la ubicación", "warn"], no: ["la ubicación no entra", "bad"] };
    /* Link de Google Maps o «-25.28, -57.63» → { lat, lng }, solo dentro del país (sin país, Paraguay). */
    function leerCoord(t, id) {
        t = String(t || ""); try { t = decodeURIComponent(t); } catch (e) {}
        var m = /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(t) || /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.exec(t) || /[?&](?:q|ll|query|destination|center)=(-?\d{1,2}\.\d+),\s*\+?(-?\d{1,3}\.\d+)/.exec(t) || /\/(?:search|place)\/(-?\d{1,2}\.\d+),\s*\+?(-?\d{1,3}\.\d+)/.exec(t) || /^\s*(-?\d{1,2}\.\d+)\s*[,;]\s*(-?\d{1,3}\.\d+)\s*$/.exec(t);
        if (!m) return null; var la = Number(m[1]), lo = Number(m[2]), q = pais(id).limites;
        return la > q[0] && la < q[1] && lo > q[2] && lo < q[3] ? { lat: la, lng: lo } : null;
    }

    /* ---------- propuesta al dueño ---------- */
    /* Lleva la oferta de apertura, nunca el máximo. En alquiler el precio de compra se deja a acordar: el dueño no publicó uno. */
    function propuesta(a, c, reglasG, firma, hoy) {
        var r = reglas(reglasG), f = firma || {}, emp = f.razon || r.razon, MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
        if (modulo(a) === "urb") return propuestaUrb(a, c, r, f, hoy, MES);
        var lugar = [a.direccion, a.zona].filter(Boolean).join(", "), o = c.oferta, canon = o && Math.floor(o.canon / 10) * 10, precio = o && a.operacion === "venta" ? Math.floor(o.precio / 1000) * 1000 : 0, n = 0, pie = [f.nombre, f.cargo, emp, f.tel].filter(Boolean);
        function p(t) { return ++n + ". " + t; }
        var cond = [p("Alquiler por 10 años, con opción de compra a favor de " + emp + ".")];
        if (canon > 0) {
            cond.push(p("Canon mensual: " + usd(canon) + "."), p("Prima por la opción: " + usd(c.sup.prima) + ", a la firma del contrato."));
            cond.push(p((precio > 0 ? "Precio de compra: " + usd(precio) : "Precio de compra: a acordar antes de la firma") + ", con escritura en el mes " + r.escritura + ". La prima y los cánones pagados desde la apertura se descuentan de ese precio."));
        } else cond.push(p("Canon, prima y precio de compra: a conversar después de una visita."));
        cond.push(p((a.tipo === "local" ? "La remodelación" : "La construcción") + " corre por cuenta de " + emp + "."));
        var carta = pais(r.pais).ciudad + ", " + Number(hoy.slice(8, 10)) + " de " + MES[Number(hoy.slice(5, 7)) - 1] + " de " + hoy.slice(0, 4) + "\n\nA: " + (a.contacto || "Propietario/a del inmueble") + "\nRef.: " + (a.titulo || "Inmueble") + (lugar ? " (" + lugar + ")" : "")
            + "\n\nDe nuestra consideración:\n\nEn " + emp + " desarrollamos y alquilamos locales comerciales. Nos interesa su inmueble y le hacemos llegar esta propuesta:\n\n" + cond.join("\n")
            + (f.presentacion ? "\n\nQuiénes somos y qué proyectos hicimos: " + f.presentacion : "") + "\n\nEsta propuesta es una carta de intención, no obliga a ninguna de las partes y queda sujeta a la visita, a la revisión de los títulos y a la firma del contrato.\n\nQuedamos a disposición para coordinar una visita y conversar los detalles.\n\nAtentamente,\n" + pie.join("\n");
        var hola = "Hola" + (a.contacto ? ", " + a.contacto : "") + ". Le escribo de " + emp + " por su aviso «" + (a.titulo || "inmueble") + "»" + (lugar ? ", en " + lugar : "") + (a.link ? ": " + a.link : ".");
        return { asunto: "Propuesta por su inmueble" + (a.zona ? " en " + a.zona : "") + " - " + emp, carta: carta,
            corto: hola + "\n\nNos interesa alquilarlo por 10 años con opción de compra, y la obra corre por nuestra cuenta." + (canon > 0 ? " Le proponemos " + usd(canon) + " por mes y " + usd(c.sup.prima) + " de prima a la firma" + (precio > 0 ? ", con un precio de compra de " + usd(precio) + " al mes " + r.escritura + ". La prima y los cánones pagados desde la apertura se descuentan de ese precio" : "") + "." : "") + " Es una propuesta inicial, sujeta a la visita y a la revisión de los títulos." + (f.presentacion ? "\n\nQuiénes somos: " + f.presentacion : "") + "\n\n¿Podemos coordinar una visita?" + (pie.length ? "\n" + pie.join(" · ") : ""),
            ubicacion: hola + "\n\n¿Me pasa la ubicación exacta por Google Maps? Nos interesa para locales comerciales y con eso le hacemos una propuesta." + (pie.length ? "\n" + pie.join(" · ") : "") };
    }
    /* Teléfono del país (o con código de país) → número para wa.me. */
    function telWa(t, id) { var p = pais(id), d = String(t || "").replace(/\D/g, "").replace(/^00/, ""), m = p.telLocal.exec(d); if (m) d = p.tel + m[1]; return /^\d{10,15}$/.test(d) && d[0] !== "0" ? d : null; }

    function numeros(a, reglasG, tc) {
        var r = reglas(reglasG), s = supuestos(a, r), pedido = aUsd(num(a.precio), a.moneda, tc), venta = a.operacion === "venta", falta = [];
        if (a.precioDudoso) { pedido = null; falta.push("un precio creíble (publicaron " + precioTexto(a) + ")"); }
        else if (!(pedido > 0)) { pedido = null; falta.push(a.precio > 0 && a.moneda && a.moneda !== "USD" ? "tipo de cambio del día" : venta ? "precio de venta" : a.operacion === "alquiler" ? "alquiler mensual" : "precio"); }
        if (!(s.m2r > 0)) falta.push("m²");
        if (!a.operacion) falta.push("si es venta o alquiler");
        if (s.m2r > 0 && s.obra == null) falta.push("costo de la remodelación");
        var o = { sup: s, pedido: pedido, falta: falta, maximo: null, margen: null, max: null, conPedido: null, oferta: null, baja: null, veredicto: "SIN DATOS", razon: "", cambiar: "", nota: "" };
        if (venta) o.nota = "Está en venta: falta saber si el dueño acepta alquilar con opción de compra.";
        if (!(s.m2r > 0) || s.obra == null) {
            if (s.m2r > 0) {
                /* local para remodelar sin costo cargado: cuánto se puede gastar como mucho */
                var b0 = base({ m2r: s.m2r, renta: s.renta, obra: 0, prima: s.prima, mesesObra: s.mesesObra }, r), tope = r.recupero * b0.N - s.prima - (venta || pedido == null ? 0 : (r.recupero + b0.K) * pedido);
                o.obraTope = tope;
                o.cambiar = tope > 0 ? (venta || pedido == null ? "La remodelación tiene que costar menos de " + usd(tope) + " para que pueda cerrar." : "Con el alquiler pedido, la remodelación puede costar hasta " + usd(tope) + ".") : "Con la renta supuesta no cierra ni sin gastar en remodelación.";
            }
            o.razon = "Falta " + lista(falta) + "."; return o;
        }
        var e = { m2r: s.m2r, renta: s.renta, obra: s.obra, prima: s.prima, mesesObra: s.mesesObra }, cm = base(e, r).canonMax;
        o.max = conCanon(e, r, Math.max(0, cm)); o.canonMax = cm;
        if (pedido != null && a.operacion === "alquiler") o.conPedido = conCanon(e, r, pedido);
        if (cm > 0) {
            o.oferta = { canon: r.oferta / 100 * cm, precio: r.oferta / 100 * o.max.precioMax };
            if (pedido != null) { if (venta) o.oferta.precio = Math.min(o.oferta.precio, pedido); else if (a.operacion === "alquiler") o.oferta.canon = Math.min(o.oferta.canon, pedido); }
            o.maximo = venta ? o.max.precioMax : a.operacion === "alquiler" ? cm : null;
        } else {
            o.maximo = 0; o.margen = 0; o.veredicto = "NO VA";
            var rn = rentaNecesaria(e, r, 0.01, false);
            o.razon = "La obra y la prima no se recuperan en " + r.recupero + " meses ni con alquiler cero.";
            o.cambiar = (rn != null ? "Haría falta una renta de más de USD " + uno(rn) + " por m²" : "Haría falta mucha más renta") + ", más m² rentables o una obra más barata.";
            return o;
        }
        if (falta.length) { o.razon = "Falta " + lista(falta) + "."; return o; }
        o.margen = o.maximo / pedido;
        if (pedido <= o.maximo) { o.veredicto = "VA"; o.razon = "Piden " + usd(pedido) + " y podemos pagar hasta " + usd(o.maximo) + "."; return o; }
        o.baja = { usd: pedido - o.maximo, pct: (1 - o.margen) * 100 };
        var rj = rentaNecesaria(e, r, pedido, venta), alt = rj != null ? ", o alquilar a los inquilinos a USD " + uno(rj) + " por m² en vez de " + uno(s.renta) : "";
        o.cambiar = "Tiene que bajar " + usd(o.baja.usd) + " (" + Math.ceil(o.baja.pct) + " %), a " + usd(o.maximo) + alt + ".";
        if (o.margen >= 0.7) { o.veredicto = "VA CON AJUSTES"; o.razon = "Piden " + usd(pedido) + " y el máximo es " + usd(o.maximo) + "."; }
        else { o.veredicto = "NO VA"; o.razon = "El máximo (" + usd(o.maximo) + ") cubre solo el " + Math.floor(o.margen * 100) + " % de lo que piden (" + usd(pedido) + ")."; }
        return o;
    }
    function uno(n) { return (Math.ceil(n * 10 - 1e-9) / 10).toFixed(1).replace(".0", "").replace(".", ","); }
    function lista(l) { return l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " y " + l[l.length - 1]; }

    /* Preguntas para el dueño o la inmobiliaria. */
    function preguntas(a, c) {
        if (modulo(a) === "urb") return preguntasUrb(a, c);
        var p = [];
        c.falta.forEach(function (f) {
            p.push(f === "m²" ? (a.tipo === "local" ? "¿Cuántos m² construidos tiene?" : "¿Cuántos m² tiene el terreno?") : f === "costo de la remodelación" ? "¿Qué arreglos necesita? (con eso se cotiza la remodelación)"
                : f === "si es venta o alquiler" ? "¿Se vende o se alquila?" : f === "tipo de cambio del día" ? "Falta el tipo de cambio para pasar el precio a dólares." : /^un precio/.test(f) ? "¿Cuál es el precio real? Publicaron " + precioTexto(a) + "." : "¿Cuál es el " + f + "?");
        });
        if (a.operacion === "venta") p.push("¿Acepta alquilar a 10 años con opción de compra?");
        if (!a.ubic && a.ubicOk == null) p.push("¿Cuál es la ubicación exacta? Pedir el punto de Google Maps.");
        (a.confirmar || []).forEach(function (x) { p.push("Confirmar " + x + "."); });
        if ((a.riesgos || []).indexOf("zona inundable") >= 0) p.push("¿Se inunda? ¿Hasta dónde llegó el agua la última vez?");
        if ((a.riesgos || []).indexOf("papeles dudosos") >= 0) p.push("¿Tiene título de propiedad al día y a nombre de quién?");
        return p;
    }

    /* =================================================================================================
       DOS NEGOCIOS (pedido del 26/12/2026). modulo(aviso) decide a cuál va:
       · Plazas comerciales: terrenos de MENOS de 10.000 m² (y locales), en mancha urbana.
       · Urbanización: terrenos de 1 hectárea o más, solo para lotear.
       ================================================================================================= */
    var HECTAREA = 10000, MODULOS = { plaza: "Plazas comerciales", urb: "Urbanización" };
    function modulo(a) { return a && a.tipo !== "local" && num(a.m2) >= HECTAREA ? "urb" : "plaza"; }

    /* Supuestos de arranque de la urbanización: se cambian en Configuración. Van dentro de reglas.urb.
       [clave, rótulo, mínimo, máximo]. El lote nunca puede ser menor al mínimo legal del país (urb.loteMin). */
    var CAMPOS_URB = [["calles", "Calles y avenidas: % del terreno", 5, 60], ["loteM2", "Tamaño del lote (m²)", 100, 5000], ["urbM2", "Obra de urbanización: USD por m² vendible", 0, 500], ["fijos", "Gastos fijos: plano, estudio ambiental, trámites, abogado (USD)", 0, 1e7],
        ["comer", "Venta y comisiones: % de las ventas", 0, 40], ["admin", "Administración y cobranza: % de las ventas", 0, 40], ["impVenta", "Impuesto sobre la venta: %", 0, 30], ["impRenta", "Impuesto a la ganancia: %", 0, 60], ["margen", "Ganancia mínima, ya con impuestos: % de las ventas", 0, 80],
        ["tramite", "Meses hasta la aprobación", 0, 60], ["ritmo", "Lotes que se venden por mes", 1, 500], ["ventaMax", "Plazo máximo para vender todo (meses)", 6, 240], ["entrega", "Entrega del comprador: % del lote", 0, 100], ["cuotas", "Cuotas del comprador (meses)", 1, 240], ["etapa1", "Primera etapa de obra: % del total", 1, 100],
        ["opcion", "Opción al dueño: % del precio a la firma", 0, 100], ["pagoTierra", "Pago del terreno por etapas (meses)", 1, 240], ["oferta", "Oferta de apertura: % del máximo", 1, 100], ["lecturas", "Lecturas de más por corrida, para urbanización", 0, 100]];
    function reglasUrb(g, p) {
        var D = p.urb.reglas, r = Object.assign({}, D, g || {});
        CAMPOS_URB.forEach(function (c) { var v = num(r[c[0]]); r[c[0]] = v == null || v < c[2] || v > c[3] ? D[c[0]] : v; });
        r.loteM2 = Math.max(r.loteM2, p.urb.loteMin);
        r.zonas = Array.isArray(r.zonas) ? r.zonas.slice() : D.zonas.slice(); r.precioLote = Object.assign({}, r.precioLote || {}); return r;
    }

    /* ---------- mercado: lo que piden los avisos ya leídos, por zona ---------- */
    /* lote: terrenos de 250 a 1.000 m² en venta · tierra: de 1 hectárea o más · suelo: menos de 1 hectárea, para plaza · local: alquiler por mes. USD por m². */
    function muestras(a, tc) {
        var m2 = num(a.m2), p = aUsd(num(a.precio), a.moneda, tc), o = []; if (!(p > 0 && m2 > 0) || !a.zona || otraCiudad(a) || precioRaro(p, a.operacion, m2)) return o; var v = Math.round(p / m2 * 100) / 100;
        if (a.tipo === "terreno" && a.operacion === "venta") { if (m2 >= HECTAREA) o.push({ k: "tierra", v: v }); else { if (m2 >= 250 && m2 <= 1000) o.push({ k: "lote", v: v }); if (m2 >= 400) o.push({ k: "suelo", v: v }); } }
        else if (a.tipo === "local" && a.operacion === "alquiler" && m2 >= 20 && m2 <= 500 && v >= 1 && v <= 100 && !/(deposito|galpon|tinglado|oficina)/.test(sinTildes([a.seccion, a.link, a.titulo].join(" ")))) o.push({ k: "local", v: v });
        return o;
    }
    function percentil(l, q) { var s = l.slice().sort(function (a, b) { return a - b; }), i = (s.length - 1) * q, b = Math.floor(i); return s.length ? s[b] + ((s[b + 1] == null ? s[b] : s[b + 1]) - s[b]) * (i - b) : null; }
    var MIN_MUESTRAS = 5;
    /* { "id·k": { z, k, v, f } } → { zona: { nombre, lote: { p25, med, n }, … } } */
    function resumirMercado(m) {
        var g = {}, o = {}; Object.keys(m).forEach(function (i) { var x = m[i], z = sinTildes(x.z); if (!g[z]) { g[z] = {}; o[z] = { nombre: x.z }; } (g[z][x.k] || (g[z][x.k] = [])).push(x.v); });
        Object.keys(g).forEach(function (z) { Object.keys(g[z]).forEach(function (k) { var l = g[z][k]; o[z][k] = { p25: Math.round(percentil(l, 0.25) * 100) / 100, med: Math.round(percentil(l, 0.5) * 100) / 100, n: l.length }; }); }); return o;
    }
    function mercado(zona, k, r) { var z = r.mercado && r.mercado[sinTildes(zona)], x = z && z[k]; return x && x.n >= MIN_MUESTRAS ? x : null; }

    /* ---------- cálculo de una urbanización ---------- */
    /* De cada m² de terreno, cuánto se puede vender: se restan las calles y lo que la ley obliga a ceder. */
    function vendible(m2, r) { var ha = m2 / HECTAREA, ces = 0; pais(r.pais).urb.cesion.forEach(function (c) { if (ha >= c[0]) ces = c[1]; }); return { calles: r.urb.calles, cesion: ces, pct: Math.max(0, 100 - r.urb.calles - ces) }; }
    /* Precio del lote por m²: ficha, después zona cargada, después los avisos de la zona (el 25 % más barato). */
    function precioLote(a, r) {
        var s = num((a.sup || {}).precioLote), z = Object.keys(r.urb.precioLote).filter(function (x) { return sinTildes(x) === sinTildes(a.zona); })[0], v = z ? num(r.urb.precioLote[z]) : null, m = mercado(a.zona, "lote", r);
        return s > 0 ? { v: s, de: "cargado en esta ficha" } : v > 0 ? { v: v, de: "cargado para la zona" } : m ? { v: m.p25, de: "avisos de la zona: el 25 % más barato de " + m.n } : { v: null, de: "" };
    }
    /* e: { m2, precio, vend (m² vendibles, opcional), urbM2 (opcional), fijos (opcional) } */
    function economia(e, r) {
        var u = r.urb, q = vendible(e.m2, r), v = e.vend > 0 ? e.vend : e.m2 * q.pct / 100, ventas = v * e.precio, obra = v * (e.urbM2 != null ? e.urbM2 : u.urbM2), fijos = e.fijos != null ? e.fijos : u.fijos, gasto = (u.comer + u.admin + u.impVenta) / 100;
        /* la ganancia pedida es después del impuesto: antes de pagarlo tiene que ser mayor */
        return { q: q, vend: v, lotes: Math.floor(v / u.loteM2 + 1e-9), ventas: ventas, obra: obra, fijos: fijos, comer: ventas * u.comer / 100, admin: ventas * u.admin / 100, impVenta: ventas * u.impVenta / 100, maximo: ventas * (1 - gasto - u.margen / (100 - u.impRenta)) - obra - fijos };
    }
    function ganancia(x, tierra, r) { var g = x.ventas - x.comer - x.admin - x.impVenta - x.obra - x.fijos - tierra; return g > 0 ? g * (1 - r.urb.impRenta / 100) : g; }
    /* Desde cuántas hectáreas cierra, pagando la tierra a ese precio por m². null = con ningún tamaño (hasta 100 ha). */
    function minimoHa(tierraM2, precio, r) { if (!(precio > 0)) return null; for (var i = 10; i <= 1000; i++) { var m2 = i * 1000; if (economia({ m2: m2, precio: precio }, r).maximo >= tierraM2 * m2) return i / 10; } return null; }
    function mesesVenta(x, r) { return Math.max(6, Math.ceil(x.lotes / r.urb.ritmo)); }
    /* Mes a mes: cuánta plata propia hay que poner (el pozo más hondo) y en qué mes vuelve. forma: contado | etapas | sociedad. */
    function caja(x, tierra, forma, r) {
        var u = r.urb, T = Math.round(u.tramite), V = mesesVenta(x, r), C = Math.round(u.cuotas), fin = T + V + C, cob = [], i, j, porMes = x.ventas / V, imp = Math.max(0, x.ventas - x.comer - x.admin - x.impVenta - x.obra - x.fijos - tierra) * u.impRenta / 100;
        for (i = 0; i <= fin; i++) cob[i] = 0;
        for (i = 0; i < V; i++) { cob[T + i] += porMes * u.entrega / 100; for (j = 1; j <= C; j++) cob[T + i + j] += porMes * (1 - u.entrega / 100) / C; }
        var saldo = 0, pozo = 0, vuelve = 0, E1 = Math.min(6, V), resto = V - E1, prima = tierra * u.opcion / 100, PT = Math.round(u.pagoTierra), ultimo = Math.max(fin, T + PT);
        for (i = 0; i <= ultimo; i++) {
            var c = cob[i] || 0, f = x.ventas > 0 ? c / x.ventas : 0, s = c - f * (x.admin + x.impVenta + imp);
            if (T ? i < T : i === 0) s -= x.fijos / (T || 1);
            if (i >= T && i < T + V) s -= x.comer / V;
            if (i >= T && i < T + E1) s -= x.obra * (resto ? u.etapa1 / 100 : 1) / E1; else if (i >= T + E1 && i < T + V) s -= x.obra * (1 - u.etapa1 / 100) / resto;
            if (forma === "contado") s -= i === 0 ? tierra : 0; else if (forma === "sociedad") s -= f * tierra; else s -= i === 0 ? prima : i >= T && i < T + PT ? (tierra - prima) / PT : 0;
            saldo += s; if (saldo < pozo) pozo = saldo; if (saldo < -0.5) vuelve = i + 1;
        }
        return { capital: -pozo, vuelve: vuelve };
    }
    var FORMAS = [["sociedad", "Sociedad con el dueño", "El dueño pone el terreno y cobra un % de cada cuota."], ["etapas", "Opción y pago por etapas", "Una parte chica a la firma y el resto mientras se venden los lotes."], ["contado", "Compra al contado", "Se paga todo el terreno al principio."]];
    function numerosUrb(a, reglasG, tc) {
        var r = reglas(reglasG), s = a.sup || {}, m2 = num(a.m2), pl = precioLote(a, r), pedido = a.operacion === "alquiler" ? null : aUsd(num(a.precio), a.moneda, tc), falta = [];
        if (a.operacion === "alquiler") falta.push("saber si el dueño vende o se asocia"); else if (a.precioDudoso) { pedido = null; falta.push("un precio creíble (publicaron " + precioTexto(a) + ")"); }
        else if (!(pedido > 0)) { pedido = null; falta.push(a.precio > 0 && a.moneda && a.moneda !== "USD" ? "tipo de cambio del día" : "precio de venta"); }
        if (!(pl.v > 0)) falta.push("precio de los lotes en la zona");
        var o = { modulo: "urb", sup: { precioLote: pl.v, precioDe: pl.de }, pedido: pedido, falta: falta, maximo: null, margen: null, max: null, conPedido: null, oferta: null, baja: null, veredicto: "SIN DATOS", razon: "", cambiar: "", nota: a.operacion === "alquiler" ? "Está en alquiler: para lotear hay que comprarlo o asociarse con el dueño." : "", urb: null };
        if (!(pl.v > 0)) { o.razon = "Falta " + lista(falta) + "."; o.cambiar = "Cargá a cuánto se venden los lotes de esa zona, por m²."; return o; }
        var x = economia({ m2: m2, precio: pl.v, vend: num(s.vend), urbM2: num(s.urbM2), fijos: num(s.fijos) }, r); o.urb = x; o.maximo = Math.max(0, x.maximo); x.porM2 = o.maximo / m2;
        if (x.maximo <= 0) { o.margen = 0; o.veredicto = "NO VA"; o.razon = "A USD " + uno(pl.v) + " por m² de lote, no cierra ni con el terreno gratis."; o.cambiar = "Harían falta lotes más caros o una obra más barata."; return o; }
        var of = r.urb.oferta / 100 * x.maximo, tierra; if (pedido != null) of = Math.min(of, pedido); tierra = pedido != null && pedido <= x.maximo ? pedido : of;
        o.oferta = { precio: of, pct: Math.floor(of / x.ventas * 100) }; x.tierra = tierra; x.pctMax = x.maximo / x.ventas * 100; x.meses = mesesVenta(x, r); x.ganancia = ganancia(x, tierra, r);
        x.formas = FORMAS.map(function (f) { var c = caja(x, tierra, f[0], r); return { id: f[0], nombre: f[1], que: f[2], capital: c.capital, vuelve: c.vuelve, veces: c.capital > 0 ? x.ganancia / c.capital : null }; });
        if (falta.length) { o.razon = "Falta " + lista(falta) + ". Se puede pagar hasta " + usd(x.maximo) + "."; return o; }
        x.minimo = minimoHa(pedido / m2, pl.v, r); o.margen = x.maximo / pedido;
        if (pedido <= x.maximo) {
            o.veredicto = "VA"; o.razon = "Piden " + usd(pedido) + " y podemos pagar hasta " + usd(x.maximo) + ".";
            /* tierra muy barata para lo que valen los lotes: casi siempre está lejos, y ahí los lotes valen menos. Hasta cargar el precio real del lugar, no es un VA */
            if (!/^cargado/.test(pl.de) && pedido / m2 < pl.v * 0.1) { o.veredicto = "VA CON AJUSTES"; o.razon += " Pero la tierra sale USD " + uno(pedido / m2) + " por m² donde los lotes se piden a USD " + uno(pl.v) + ": puede estar lejos, o el precio ser por hectárea."; o.cambiar = "Averiguá a cuánto se venden los lotes justo ahí y cargalo abajo."; }
            if (x.meses > r.urb.ventaMax) { o.veredicto = "VA CON AJUSTES"; o.cambiar = (o.cambiar ? o.cambiar + " " : "") + "Son " + redondo(x.lotes) + " lotes: a " + r.urb.ritmo + " por mes tardan " + redondo(x.meses / 12) + " años en venderse. Conviene negociar una parte, por etapas."; }
            return o;
        }
        o.baja = { usd: pedido - x.maximo, pct: (1 - o.margen) * 100 };
        var nec = pl.v * (pedido + x.obra + x.fijos) / (x.maximo + x.obra + x.fijos);
        o.cambiar = "Tiene que bajar " + usd(o.baja.usd) + " (" + Math.ceil(o.baja.pct) + " %), a " + usd(x.maximo) + ", o vender los lotes a USD " + uno(nec) + " por m² en vez de " + uno(pl.v) + ".";
        if (o.margen >= 0.7) { o.veredicto = "VA CON AJUSTES"; o.razon = "Piden " + usd(pedido) + " y el máximo es " + usd(x.maximo) + "."; }
        else { o.veredicto = "NO VA"; o.razon = "El máximo (" + usd(x.maximo) + ") cubre solo el " + Math.floor(o.margen * 100) + " % de lo que piden (" + usd(pedido) + ")."; }
        return o;
    }
    /* Para lotear no hace falta tráfico, sino llegar por una ruta o avenida y tener algo de ciudad cerca. */
    function ubicacionUrb(a) {
        var e = a.entorno, t = e ? (e.avenida ? "Avenida o ruta a " + redondo(e.avenida.m) + " m" + (e.avenida.nombre ? " (" + e.avenida.nombre + ")" : "") : "Ninguna avenida ni ruta a menos de 1 km") + " y " + e.comercios + (e.comercios === 1 ? " comercio" : " comercios") + " a menos de 600 m." : "";
        if (a.ubicOk === true) return { nivel: "buena", texto: "La confirmaste vos." + (t ? " " + t : "") };
        if (a.ubicOk === false) return { nivel: "no", texto: "dijiste que el lugar no sirve." };
        if (!a.ubic) return { nivel: "falta", pista: true, texto: "El aviso no trae el punto GPS: no sabemos si se llega bien ni si está en área urbanizable." };
        if (!e) return { nivel: "falta", medir: true, pista: true, texto: "Está el punto GPS, pero todavía no se midió qué hay alrededor." };
        return e.avenida && e.comercios >= 3 ? { nivel: "buena", texto: t } : { nivel: "dudosa", texto: t + " Puede quedar lejos de los servicios." };
    }

    /* Medio estudio de mercado de una plaza → { filas: [[qué, dato, tono, detalle]], favor, total, resumen }. Lo que no se sabe no suma ni resta. */
    function estudio(a, c, reglasG, tc) {
        var r = reglas(reglasG), e = a.entorno, t = e && e.tipos, f = [], loc = mercado(a.zona, "local", r), suelo = mercado(a.zona, "suelo", r);
        f.push(e ? ["Paso de gente", e.avenida ? "avenida o ruta a " + redondo(e.avenida.m) + " m" : "sin avenida cerca", e.avenida && e.avenida.m <= r.ubicAvenida ? "ok" : e.avenida && e.avenida.m <= r.ubicLejos ? "warn" : "bad", e.avenida && e.avenida.nombre || ""] : ["Paso de gente", "sin dato", "", "falta medir la ubicación"]);
        f.push(e ? ["Zona comercial", e.comercios + " comercios a 600 m", e.comercios >= r.ubicBuena ? "ok" : e.comercios >= r.ubicMala ? "warn" : "bad", ""] : ["Zona comercial", "sin dato", "", ""]);
        var anclas = t ? [[t.supermercados, "supermercado", "supermercados"], [t.bancos, "banco", "bancos"], [t.farmacias, "farmacia", "farmacias"], [t.colegios, "colegio o universidad", "colegios o universidades"], [t.comida, "local de comida", "locales de comida"]].filter(function (x) { return x[0] > 0; }) : [];
        f.push(t ? ["Qué atrae gente", anclas.length ? anclas.map(function (x) { return x[0] + " " + (x[0] === 1 ? x[1] : x[2]); }).join(", ") : "nada importante a 600 m", anclas.length >= 3 ? "ok" : anclas.length ? "warn" : "bad", ""] : ["Qué atrae gente", "sin dato", "", ""]);
        f.push(t ? ["Competencia", t.plazas ? t.plazas + (t.plazas === 1 ? " centro comercial" : " centros comerciales") + " a 600 m" : "ningún centro comercial a 600 m", t.plazas > 2 ? "warn" : "ok", ""] : ["Competencia", "sin dato", "", ""]);
        var o = { filas: f };
        if (loc) {
            f.push(["Alquiler que se pide", "USD " + uno(loc.med) + " por m²", loc.med >= c.sup.renta ? "ok" : loc.med >= c.sup.renta * 0.8 ? "warn" : "bad", "mitad de " + loc.n + " avisos de la zona; el cálculo usa USD " + uno(c.sup.renta)]);
            if (!(a.sup && a.sup.rentaReal)) { var q = calcular(Object.assign({}, a, { sup: Object.assign({}, a.sup, { renta: loc.med }) }), r, tc); o.conZona = { renta: loc.med, maximo: q.maximo, veredicto: q.veredicto }; }
        } else f.push(["Alquiler que se pide", "sin dato", "", "todavía no hay " + MIN_MUESTRAS + " avisos de locales en la zona"]);
        var pm2 = a.operacion === "venta" && c.pedido > 0 && a.m2 > 0 && a.tipo !== "local" ? c.pedido / a.m2 : null;
        if (pm2 != null) f.push(suelo ? ["Precio del terreno", "USD " + redondo(pm2) + " por m²", pm2 <= suelo.med ? "ok" : pm2 <= suelo.med * 1.3 ? "warn" : "bad", "en la zona la mitad pide menos de USD " + redondo(suelo.med) + " (" + suelo.n + " avisos)"] : ["Precio del terreno", "USD " + redondo(pm2) + " por m²", "", "todavía no hay con qué comparar en la zona"]);
        var con = f.filter(function (x) { return x[2]; }); o.favor = con.filter(function (x) { return x[2] === "ok"; }).length; o.total = con.length;
        o.resumen = con.length < 3 ? "Faltan datos para opinar." : o.favor / con.length >= 0.7 ? "La zona acompaña." : con.filter(function (x) { return x[2] === "bad"; }).length >= 2 ? "La zona es floja." : "Zona intermedia.";
        return o;
    }

    /* Propuesta para lotear: sociedad (sin comprar) o pago por etapas. Lleva la oferta de apertura, nunca el máximo. */
    function propuestaUrb(a, c, r, f, hoy, MES) {
        var emp = f.razon || r.razon, lugar = [a.direccion, a.zona].filter(Boolean).join(", "), o = c.oferta, precio = o ? Math.floor(o.precio / 1000) * 1000 : 0, pie = [f.nombre, f.cargo, emp, f.tel].filter(Boolean), ha = uno(a.m2 / HECTAREA) + " ha", soc = o && o.pct > 0, u = r.urb;
        var A = "Opción A. Sociedad. Usted aporta el terreno y " + emp + " pone el proyecto, los trámites, la obra y la venta de los lotes. " + (soc ? "Usted recibe el " + o.pct + " % de cada pago que hagan los compradores, a medida que se cobra." : "Usted recibe un porcentaje de cada pago que hagan los compradores.");
        var B = "Opción B. Compra con pago por etapas. " + (precio > 0 ? "Precio: " + usd(precio) + ". Se paga el " + uno(u.opcion) + " % a la firma y el saldo en " + u.pagoTierra + " cuotas mensuales desde que se aprueba el loteamiento." : "Una parte a la firma y el saldo en cuotas desde que se aprueba el loteamiento.");
        var hola = "Hola" + (a.contacto ? ", " + a.contacto : "") + ". Le escribo de " + emp + " por su aviso «" + (a.titulo || "terreno") + "»" + (lugar ? ", en " + lugar : "") + (a.link ? ": " + a.link : "."), fin = pie.length ? "\n" + pie.join(" · ") : "";
        return { asunto: "Propuesta para urbanizar su terreno" + (a.zona ? " en " + a.zona : "") + " - " + emp,
            carta: pais(r.pais).ciudad + ", " + Number(hoy.slice(8, 10)) + " de " + MES[Number(hoy.slice(5, 7)) - 1] + " de " + hoy.slice(0, 4) + "\n\nA: " + (a.contacto || "Propietario/a del terreno") + "\nRef.: " + (a.titulo || "Terreno") + " (" + ha + (lugar ? ", " + lugar : "") + ")\n\nDe nuestra consideración:\n\nEn " + emp + " desarrollamos proyectos inmobiliarios. Nos interesa urbanizar su terreno y venderlo en lotes, y le proponemos dos formas de hacerlo:\n\n" + A + "\n\n" + B
                + "\n\nEn las dos opciones, los trámites y la obra corren por cuenta de " + emp + ". La figura legal y las garantías se acuerdan entre los abogados de ambas partes." + (f.presentacion ? "\n\nQuiénes somos y qué proyectos hicimos: " + f.presentacion : "") + "\n\nEsta propuesta es una carta de intención, no obliga a ninguna de las partes y queda sujeta a la visita, a la revisión de los títulos, a que la municipalidad permita lotear y a la firma del contrato.\n\nQuedamos a disposición para coordinar una reunión.\n\nAtentamente,\n" + pie.join("\n"),
            corto: hola + "\n\nNos interesa urbanizarlo y venderlo en lotes. Hay dos formas:\n\nA) Sociedad: usted pone el terreno y nosotros el proyecto, los trámites, la obra y la venta. " + (soc ? "Usted recibe el " + o.pct + " % de lo que se cobra por los lotes." : "Usted recibe un porcentaje de lo que se cobra por los lotes.") + "\nB) Compra por etapas" + (precio > 0 ? ": " + usd(precio) + ", con " + uno(u.opcion) + " % a la firma y el resto en " + u.pagoTierra + " cuotas desde la aprobación." : ", con una parte a la firma y el resto en cuotas.") + "\n\nEs una propuesta inicial, sujeta a la visita, a los títulos y a que la municipalidad permita lotear." + (f.presentacion ? "\n\nQuiénes somos: " + f.presentacion : "") + "\n\n¿Podemos coordinar una reunión?" + fin,
            ubicacion: hola + "\n\n¿Me pasa la ubicación exacta por Google Maps? Nos interesa para urbanizar, y con eso le hacemos una propuesta." + fin };
    }
    function preguntasUrb(a, c) {
        var p = []; if (a.operacion === "alquiler" || !a.operacion) p.push("¿Vende el terreno o se asociaría para lotearlo?"); else p.push("¿Aceptaría asociarse o cobrar por etapas en vez de todo al contado?");
        c.falta.forEach(function (f) { if (f === "precio de venta") p.push("¿Cuál es el precio, total o por hectárea?"); else if (/^un precio/.test(f)) p.push("¿Cuál es el precio real? Publicaron " + precioTexto(a) + ". Puede ser por m² o por hectárea."); });
        p.push("¿El título está a nombre del que vende, sin hipotecas ni juicios?", "¿Está dentro del área urbana? ¿Qué uso de suelo permite la municipalidad?", "¿Tiene calle o ruta de acceso legal, y llegan luz y agua?", "¿Se inunda o tiene un arroyo?"); if (!a.ubic && a.ubicOk == null) p.push("¿Cuál es la ubicación exacta? Pedir el punto de Google Maps y el plano.");
        (a.confirmar || []).forEach(function (x) { p.push("Confirmar " + x + "."); }); return p;
    }

    /* ---------- pegar un aviso ---------- */
    /* Texto copiado de Facebook, InfoCasas, WhatsApp… → los datos que se reconocen. Lo que no figura queda null; el director revisa antes de guardar. */
    function leerPegado(t, reglasG) {
        t = String(t || "").replace(/\u00a0/g, " ").slice(0, 8000); var r = reglas(reglasG), P = pais(r.pais), s = sinTildes(t), l = t.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean), m, o = { link: null, titulo: null, tipo: null, operacion: null, precio: null, moneda: null, m2: null, zona: null, tel: null, correo: null, ubic: null, confirmar: [], descripcion: null };
        var links = t.match(/https?:\/\/[^\s<>"')]+/g) || [], mapa = links.filter(function (u) { return /google\.[a-z.]+\/maps|maps\.google|goo\.gl/.test(u); }); o.link = links.filter(function (u) { return mapa.indexOf(u) < 0; })[0] || null;
        mapa.concat(t.match(/-\d{2}\.\d{3,}\s*,\s*-\d{2}\.\d{3,}/g) || []).some(function (x) { var c = leerCoord(x, P.id); if (c) o.ubic = { lat: c.lat, lng: c.lng, de: "aviso" }; return !!c; });
        m = /[^\s@,;<>"()]+@[^\s@,;<>"()]+\.[a-z]{2,}/i.exec(t); if (m) o.correo = m[0].replace(/\.$/, "");
        var sinLinks = t.replace(/https?:\/\/\S+/g, " "); (sinLinks.match(/\+?\d[\d\s().-]{6,18}\d/g) || []).some(function (x) { if (telWa(x, P.id) && telWa(x, P.id).indexOf(P.tel) === 0) { o.tel = x.trim(); return true; } return false; });
        /* precio: moneda y número, en cualquier orden; «por m²» se multiplica */
        var N = "(\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d+)?)", MON = "(us\\$|u\\$s|u\\$d|\\$us|usd|dolares|gs\\.?|₲|guaranies|bs\\.?|bolivianos)", MIL = "\\s*(millones|millon|mil|k)?", x = sinTildes(sinLinks).replace(/\s*\n\s*/g, " ¦ "), cand = [];
        [[new RegExp("(?:^|[^a-z])" + MON + "\\s*" + N + MIL + "(?![a-z0-9])(.{0,16})", "g"), 1, 2, 3, 4], [new RegExp("(?:^|[^\\d.,])" + N + MIL + "\\s*(?:de\\s+)?" + MON + "(?![a-z]|\\s*\\d)(.{0,16})", "g"), 3, 1, 2, 4]].forEach(function (q) {
            while ((m = q[0].exec(x))) { var v = numEs(m[q[2]]), k = m[q[3]] || ""; if (!(v > 0)) continue; v *= /^millon/.test(k) ? 1e6 : k ? 1e3 : 1; cand.push({ v: v, mon: /gs|₲|guaran/.test(m[q[1]]) ? "PYG" : /^bs|boliv/.test(m[q[1]]) ? "BOB" : "USD", por: /^\s*(\/|por|x|el|c\/)?\s*(m2|m²|metro|mt2|mts2)/.test(m[q[4]]) ? "m2" : /^\s*(\/|por|x|la|c\/)?\s*(ha\b|hectarea)/.test(m[q[4]]) ? "ha" : null, i: m.index }); }
        }); cand.sort(function (a, b) { return a.i - b.i; });
        o.tipo = /(terreno|lote|parcela|hectarea|fraccion|\bha\b)/.test(s) ? "terreno" : /(local|salon|deposito|galpon|tinglado|edificio|oficina)/.test(s) ? "local" : null;
        var al = /(alquil|arriendo|renta\b)/.test(s), ve = /(vendo|venta|vende)/.test(s); o.operacion = al && !ve ? "alquiler" : ve && !al ? "venta" : null; if (al && ve) o.confirmar.push("si es venta o alquiler");
        var g = leerM2(l[0] || "", l.slice(1).join(" . "), o.tipo || "terreno"); o.m2 = g.m2; if (g.dudoso) o.confirmar.push("los m²");
        var c = cand.filter(function (y) { return !y.por; })[0] || cand[0]; if (c) { o.moneda = c.mon; o.precio = !c.por ? c.v : o.m2 ? Math.round(c.v * (c.por === "ha" ? o.m2 / HECTAREA : o.m2)) : null; if (c.por) o.confirmar.push("el precio"); if (!o.precio) o.moneda = null; }
        var zs = r.zonas.concat(r.urb.zonas).sort(function (a, b) { return b.length - a.length; }); o.zona = zs.filter(function (z) { return new RegExp("(^|[^a-z])" + sinTildes(z).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "($|[^a-z])").test(s); })[0] || (P.id === "bo" && /santa cruz/.test(s) ? r.zonas[0] : null);
        o.titulo = (l.filter(function (y) { return y.length > 8 && !/^https?:|^marketplace|^publicado|^hace |^listed/i.test(y) && /[a-z]{4}/i.test(y) && !/^[^a-z]*(us\$|usd|gs|bs|₲)\.?\s*[\d.,]+\s*$/i.test(y); })[0] || "").slice(0, 160) || null; o.descripcion = t.trim().slice(0, 1200) || null; return o;
    }

    /* ---------- orden ---------- */
    function vieja(a, hoy) { return !!(a.publicado && hoy && dias(a.publicado, hoy) > 183); }
    function restas(a, hoy) { return (vieja(a, hoy) ? 1 : 0) + ((a.riesgos || []).length); }
    var PESO = { buena: 0, dudosa: 1, falta: 2, no: 3 };
    /* Por veredicto; los que tienen riesgos o más de 6 meses, después; luego por margen y por señales de prioridad. */
    function ordenar(l, hoy) {
        return l.slice().sort(function (x, y) {
            return VEREDICTOS.indexOf(x.c.veredicto) - VEREDICTOS.indexOf(y.c.veredicto) || PESO[x.c.ubic.nivel] - PESO[y.c.ubic.nivel] || restas(x.a, hoy) - restas(y.a, hoy) || (y.c.margen || 0) - (x.c.margen || 0)
                || (y.a.senales || []).length - (x.a.senales || []).length || String(y.a.visto1 || "").localeCompare(String(x.a.visto1 || ""));
        });
    }

    /* ---------- lectura de textos (el texto del aviso es dato: acá solo se buscan números y palabras) ---------- */
    function numEs(t) {
        t = String(t).trim().replace(/\s/g, "");
        if (/^\d{1,3}([.,]\d{3})+$/.test(t)) return Number(t.replace(/[.,]/g, ""));
        if (/^\d{1,3}(\.\d{3})+,\d+$/.test(t)) return Number(t.replace(/\./g, "").replace(",", "."));
        if (/^\d{1,3}(,\d{3})+\.\d+$/.test(t)) return Number(t.replace(/,/g, ""));
        if (/^\d+([.,]\d+)?$/.test(t)) return Number(t.replace(",", "."));
        return null;
    }
    /* Metros cuadrados que dice el texto → { m2, dudoso }. Con varios valores distintos elige el rotulado y lo marca dudoso. */
    function leerM2(titulo, texto, tipo) {
        var un = "(?:m2|m²|mts2|mts²|mt2|mtrs2|mts\\.?\\s*2|mts?\\.?\\s*cuadrados|metros\\s*cuadrados|metros2)", N = "(\\d{1,3}(?:[.,]\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?)";
        function buscar(t) {
            var o = [], s = " " + sinTildes(t).replace(/²/g, "2"), re = new RegExp("(.{0,34}?)" + "(^|[^\\d.,])" + N + "\\s*" + un.replace(/²/g, "2") + "(?![a-z0-9])", "g"), m;
            while ((m = re.exec(s))) {
                var v = numEs(m[3]), antes = m[1] + m[2];
                if (/(us\$?|u\$s|usd|gs\.?|\$|₲)\s*\.?\s*$/.test(antes)) continue;   // «USD 300 m2» es precio por metro
                var con = /(construi|construcc|cubiert|edificad|salon|local|deposito|tinglado|galpon|oficina|entrepiso)[^\d]{0,24}$/.test(antes);
                if (v >= 20 && v <= 2e6) o.push({ v: v, terreno: !con && /(terreno|lote|superficie|total|propiedad)[^\d]{0,24}$/.test(antes), construido: con });
            }
            var h = /(\d+(?:[.,]\d+)?)\s*(?:has?|hectareas?)(?![a-z0-9])/.exec(s); if (h) { var x = numEs(h[1]); if (x > 0 && x <= 200) o.push({ v: x * 10000, terreno: true }); }
            return o;
        }
        var ti = buscar(titulo), te = buscar(texto), todos = ti.concat(te);
        if (!todos.length) {
            var d = /(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:m|mts?|metros)?\.?\s*(?:x|por)\s*(\d{1,3}(?:[.,]\d{1,2})?)(?![\d%])/.exec(sinTildes(titulo + " . " + texto));
            if (d) { var p = numEs(d[1]) * numEs(d[2]); if (p >= 100 && p <= 1e5) return { m2: Math.round(p), dudoso: true }; }
            return { m2: null, dudoso: false };
        }
        var clave = tipo === "local" ? "construido" : "terreno", rot = todos.filter(function (x) { return x[clave]; });
        /* en un local vale lo construido, aunque el título diga los m² del terreno */
        var elegido = ti.length === 1 && (tipo !== "local" || !rot.length || ti[0][clave]) ? ti[0].v : rot.length ? rot[0].v : ti.length ? ti[0].v : Math.max.apply(null, todos.map(function (x) { return x.v; }));
        return { m2: elegido, dudoso: (rot.length ? rot : todos).some(function (x) { return Math.abs(x.v - elegido) / elegido > 0.02; }) };
    }
    /* «US$. 190.000,00» · «Gs. 130.000.000» → { precio, moneda, dudoso } */
    function leerPrecio(t) {
        var s = String(t || "").trim(), m = /(\d[\d.,]*\d|\d)/.exec(s), v = m ? numEs(m[1]) : null, mon = /us\$|u\$s|usd|d[oó]lar/i.test(s) ? "USD" : /gs|₲|guaran/i.test(s) ? "PYG" : null;
        if (!(v > 0)) return { precio: null, moneda: null, dudoso: false };
        return { precio: v, moneda: mon, dudoso: !mon };
    }
    /* ¿El precio tiene sentido? Uno que no puede ser (Gs. 70.000 por mes, USD 90 por un terreno) suele ser por m² o un número de relleno. */
    function precioRaro(usdP, operacion, m2) {
        if (!(usdP > 0)) return false;
        if (operacion === "alquiler") return usdP < 80 || usdP > 200000 || (m2 > 0 && usdP / m2 > 150);
        return usdP < 5000 || (m2 > 0 && (usdP / m2 < (m2 >= HECTAREA ? 1 : 5) || usdP / m2 > 15000));
    }
    function leerSenales(titulo, texto, m2, r) {
        var s = sinTildes(titulo + " . " + texto), o = [];
        if (/(sobre|frente a|s\/)\s*(la\s+|una\s+|gran\s+|doble\s+)?(avda?\b|av\b|avenida|ruta)/.test(s) || /(^|\W)(avda?\.?|avenida)\s/.test(sinTildes(titulo)) && !/(cuadras?|metros|mts?|cerca|pasos)\s+(de|a)\s/.test(sinTildes(titulo))) o.push("avenida");
        if (/\besquina\b/.test(s.replace(/(cuadras?|metros|mts?|cerca)\s+(de|a)\s+(la\s+)?esquina/g, ""))) o.push("esquina");
        if (/(zona|uso|corredor|polo|eje|area)\s+(muy\s+|altamente\s+)?comercial/.test(s)) o.push("zona comercial");
        if (m2 >= (r ? r.m2Prioridad : 700)) o.push("700 m² o más");
        return o;
    }
    function leerRiesgos(titulo, texto) {
        var s = sinTildes(titulo + " . " + texto).replace(/(no\s+(es\s+|se\s+)?(zona\s+)?inunda(ble)?s?|zona\s+no\s+inundable|sin\s+inundacion(es)?)/g, " "), o = [];
        if (/(inunda|banado|zona baja|humedal|anegadi)/.test(s)) o.push("zona inundable");
        if (/(sin titulo|derechera|derechos? posesori|posesion precaria|ocupacion precaria|titulo en tramite|en sucesion|sucesion en|judicializ|sin papeles|titulo municipal|terreno municipal|usufructo)/.test(s)) o.push("papeles dudosos");
        return o;
    }

    /* ---------- identidad y duplicados ---------- */
    /* El mismo link siempre queda igual: sin parámetros de seguimiento, sin barra final, en minúsculas el dominio. */
    function linkLimpio(u) {
        try { var x = new URL(String(u).trim()); if (!/^https?:$/.test(x.protocol)) return null;
            var q = []; x.searchParams.forEach(function (v, k) { if (!/^(utm_|fbclid|gclid|ref$|ref_|mibextid|igsh|share|__)/i.test(k)) q.push(k + "=" + v); });
            return "https://" + x.hostname.toLowerCase().replace(/^(www|m)\./, "") + x.pathname.replace(/\/+$/, "") + (q.length ? "?" + q.sort().join("&") : "");
        } catch (e) { return null; }
    }
    function idDe(link) { var l = linkLimpio(link) || String(link), a = 2166136261, b = 5381; for (var i = 0; i < l.length; i++) { a = Math.imul(a ^ l.charCodeAt(i), 16777619) >>> 0; b = (Math.imul(b, 33) + l.charCodeAt(i)) >>> 0; } return a.toString(36) + b.toString(36); }
    var FUENTES = { "clasipar.paraguay.com": "Clasipar", "ubicaprop.com.py": "UbicaProp", "infocasas.com.py": "InfoCasas", "remax.com.py": "RE/MAX", "century21.com.py": "Century 21", "mercadolibre.com.py": "MercadoLibre", "remax.bo": "RE/MAX Bolivia", "infocasas.com.bo": "InfoCasas", "c21.com.bo": "Century 21", "mercadolibre.com.bo": "MercadoLibre", "clasificados.eldeber.com.bo": "El Deber", "bieninmuebles.com.bo": "Bien Inmuebles", "ultracasas.com": "UltraCasas", "facebook.com": "Facebook", "fb.com": "Facebook", "instagram.com": "Instagram", "wa.me": "WhatsApp" };
    function fuenteDe(link) { var l = linkLimpio(link); if (!l) return "Carga manual"; var h = l.slice(8).split("/")[0], k = Object.keys(FUENTES).filter(function (d) { return h === d || h.slice(-d.length - 1) === "." + d; })[0]; return k ? FUENTES[k] : h; }

    function palabras(t) { var o = {}; sinTildes(t).split(/[^a-z0-9]+/).forEach(function (p) { if (p.length > 3 && !/^(vendo|venta|alquilo|alquiler|terreno|terrenos|local|locales|zona|sobre|para|oportunidad|lote|excelente|hermoso|metros)$/.test(p)) o[p] = 1; }); return Object.keys(o); }
    function parecido(a, b) { var x = palabras(a), y = palabras(b); if (!x.length || !y.length) return 0; var c = x.filter(function (p) { return y.indexOf(p) >= 0; }).length; return c / Math.min(x.length, y.length); }
    /* Mismo inmueble publicado dos veces: misma operación, tipo y zona, m² y precio casi iguales, y además texto parecido o el mismo contacto. */
    function mismo(a, b, tc) {
        if (a.id === b.id || a.operacion !== b.operacion || a.tipo !== b.tipo || !a.zona || sinTildes(a.zona) !== sinTildes(b.zona)) return false;
        if (!(a.m2 > 0 && b.m2 > 0) || Math.abs(a.m2 - b.m2) / Math.max(a.m2, b.m2) > 0.01) return false;
        var pa = aUsd(a.precio, a.moneda, tc), pb = aUsd(b.precio, b.moneda, tc);
        if (!(pa > 0 && pb > 0) || Math.abs(pa - pb) / Math.max(pa, pb) > 0.03) return false;
        var ta = (a.titulo || "") + " " + (a.direccion || ""), tb = (b.titulo || "") + " " + (b.direccion || "");
        return parecido(ta, tb) >= 0.5 || !!(a.contacto && a.contacto === b.contacto && parecido(ta, tb) >= 0.25);
    }
    /* Marca duplicadoDe en los más nuevos; el primero que se vio queda como principal. Devuelve { id: idPrincipal | null } de lo que cambió. */
    function duplicados(l, tc) {
        var orden = l.slice().sort(function (a, b) { return String(a.visto1 || "").localeCompare(String(b.visto1 || "")) || String(a.id).localeCompare(String(b.id)); }), prin = [], out = {};
        orden.forEach(function (a) {
            var p = a.noDuplicado ? null : prin.filter(function (b) { return mismo(b, a, tc); })[0], d = p ? p.id : null;
            if (!p) prin.push(a);
            if ((a.duplicadoDe || null) !== d) out[a.id] = d;
        });
        return out;
    }

    /* Compara el precio que se ve hoy con el guardado. → { cambio, baja } */
    function compararPrecio(previo, precio, moneda, hoy, tc) {
        if (!(precio > 0) || !moneda || (precio === previo.precio && moneda === previo.moneda)) return null;
        var o = { precio: precio, moneda: moneda, historial: (previo.historial || []).concat([{ f: hoy, precio: precio, moneda: moneda }]).slice(-40), baja: null };
        if (previo.precio > 0) {
            /* en la misma moneda se comparan los números; si cambió la moneda, en dólares y con 2 % de tolerancia por el cambio */
            var bajo = moneda === previo.moneda ? precio < previo.precio : aUsd(precio, moneda, tc) < aUsd(previo.precio, previo.moneda, tc) * 0.98;
            if (bajo) o.baja = { f: hoy, de: previo.precio, deMoneda: previo.moneda, a: precio, moneda: moneda };
        }
        return o;
    }

    function precioTexto(a) { return a.precio > 0 && a.moneda ? SIMBOLO[a.moneda] + redondo(a.precio) + (a.operacion === "alquiler" ? " por mes" : "") : "sin dato"; }

    var API = { PAISES: PAISES, pais: pais, campos: campos, SIMBOLO: SIMBOLO, REGLAS: REGLAS, CAMPOS: CAMPOS, ESTADOS: ESTADOS, VEREDICTOS: VEREDICTOS, reglas: reglas, base: base, conCanon: conCanon, valorPresente: valorPresente, supuestos: supuestos, calcular: calcular, preguntas: preguntas,
        ordenar: ordenar, vieja: vieja, restas: restas, aUsd: aUsd, usd: usd, redondo: redondo, uno: uno, sinTildes: sinTildes, dias: dias, zonaRegla: zonaRegla, otraCiudad: otraCiudad, numEs: numEs, leerM2: leerM2, leerPrecio: leerPrecio, precioRaro: precioRaro,
        leerSenales: leerSenales, leerRiesgos: leerRiesgos, linkLimpio: linkLimpio, idDe: idDe, fuenteDe: fuenteDe, mismo: mismo, duplicados: duplicados, compararPrecio: compararPrecio, precioTexto: precioTexto, lista: lista, ubicacion: ubicacion, NIVELES: NIVELES, leerCoord: leerCoord, propuesta: propuesta, telWa: telWa,
        HECTAREA: HECTAREA, MODULOS: MODULOS, modulo: modulo, CAMPOS_URB: CAMPOS_URB, FORMAS: FORMAS, muestras: muestras, resumirMercado: resumirMercado, mercado: mercado, vendible: vendible, precioLote: precioLote, economia: economia, mesesVenta: mesesVenta, ganancia: ganancia, minimoHa: minimoHa, caja: caja, estudio: estudio, leerPegado: leerPegado };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.INB = API;
})(this);
