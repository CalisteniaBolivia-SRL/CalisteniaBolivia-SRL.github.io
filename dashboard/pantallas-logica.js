/* Pantallas (cartelería digital) · lógica pura, sin navegador ni Firestore: códigos, qué se muestra en cada momento,
   si una pantalla está en línea y validación del contenido. La usan pantallas.js (panel), pantalla.js (lo que corre
   en la tele de la sucursal) y las pruebas (pruebas/pantallas.test.js). */
(function (raiz) {
    "use strict";

    var TIPOS = { imagen: "Imagen", video: "Video", texto: "Aviso con texto", web: "Página web", records: "Muro Calistenia (cumpleaños, constancia y récords)", cumples: "Cumpleaños de hoy", vencer: "Packs por vencer (próximos 7 días)", muro: "Pantalla del muro (Resumen, Ventas… o todas girando)" };
    /* Pantallas del muro que una tele puede mostrar: cada una sola, o «gira» = todas, pasando solas. */
    var MUROS = { p1: "Resumen", p2: "Ventas", p3: "Sucursales", p4: "Paquetes y cajeros", p5: "Asistencia hoy", p6: "Asistencia 30 días", p7: "Ventas ATC", p8: "Retención", p9: "Caja y molinetes", p10: "Cámaras", gira: "Todas, girando solas" };
    var SEG_DEFECTO = 12, SEG_MIN = 4, SEG_MAX = 600;
    var EN_LINEA_MS = 3 * 60000;        // la tele avisa cada minuto; si pasan 3 sin aviso, se la da por apagada
    var MAX_IMAGEN = 900000;            // letras de la imagen ya achicada (entra en un documento de Firestore)
    var MAX_ITEMS = 40;

    /* «scz 1» → «SCZ1». Códigos cortos para escribir con el control remoto: letras y números, de 3 a 12. */
    function normCodigo(s) { return String(s == null ? "" : s).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12); }
    function codigoValido(s) { return /^[A-Z0-9]{3,12}$/.test(String(s || "")); }
    function segundos(v) { var n = Math.round(Number(v)); return n >= SEG_MIN ? Math.min(n, SEG_MAX) : SEG_DEFECTO; }
    function urlValida(u) { return /^https:\/\/[^\s"'<>]{4,600}$/.test(String(u || "")); }
    function hm(d) { return d.getHours() * 60 + d.getMinutes(); }
    function minutos(t) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(t || "")); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }

    /* Devuelve "" si el contenido está bien, o qué le falta. */
    function itemValido(it) {
        if (!it || !TIPOS[it.tipo]) return "Elegí qué tipo de contenido es.";
        if (it.tipo === "imagen" && !it.medio && !urlValida(it.url)) return "Subí la imagen o pegá su enlace (https).";
        if (it.tipo === "video" && !urlValida(it.url)) return "Pegá el enlace del video (https, archivo .mp4).";
        if (it.tipo === "web" && !urlValida(it.url)) return "Pegá el enlace de la página (https).";
        if (it.tipo === "muro" && !MUROS[it.muro]) return "Elegí qué pantalla del muro va.";
        if (it.tipo === "texto" && !String(it.titulo || "").trim()) return "Escribí el título del aviso.";
        return "";
    }
    /* ¿Este contenido va ahora? Sin horario va siempre. Con «desde»/«hasta» (HH:MM) va solo en esa franja (puede cruzar
       la medianoche) y, si tiene «dias» (0 domingo … 6 sábado), solo esos días. */
    function tocaAhora(it, fecha) {
        var d = fecha || new Date();
        if (Array.isArray(it.dias) && it.dias.length && it.dias.indexOf(d.getDay()) < 0) return false;
        var a = minutos(it.desde), b = minutos(it.hasta);
        if (a == null || b == null || a === b) return true;
        var n = hm(d);
        return a < b ? (n >= a && n < b) : (n >= a || n < b);
    }
    /* Lo que la tele tiene que pasar ahora: si le mandaron algo «ahora» y no venció, solo eso; si no, su lista. */
    function programa(pantalla, lista, ahoraMs, fecha) {
        var p = pantalla || {}, u = p.ahora;
        if (u && u.item && Number(u.hasta) > ahoraMs && !itemValido(u.item)) return { urgente: true, hasta: Number(u.hasta), items: [u.item] };
        if (p.pausada) return { urgente: false, pausada: true, items: [] };
        var items = ((lista && lista.items) || []).filter(function (it) { return !itemValido(it) && tocaAhora(it, fecha); });
        return { urgente: false, items: items };
    }
    /* Horario de la pantalla: «abre» y «cierra» (HH:MM). Fuera de esa franja la tele queda en negro. Sin horario, siempre encendida.
       Puede cruzar la medianoche. Un aviso urgente «ahora» igual se muestra. */
    function dormida(pantalla, ahoraMs, fecha) {
        var p = pantalla || {}, h = p.horario || {}, d = fecha || new Date();
        if (p.ahora && p.ahora.item && Number(p.ahora.hasta) > ahoraMs) return false;
        var a = minutos(h.abre), b = minutos(h.cierra);
        if (a == null || b == null || a === b) return false;
        var n = hm(d);
        return !(a < b ? (n >= a && n < b) : (n >= a || n < b));
    }
    function siguiente(i, n) { return n > 0 ? (i + 1) % n : 0; }
    function enLinea(vistoMs, ahoraMs) { return !!vistoMs && ahoraMs - vistoMs < EN_LINEA_MS; }
    function haceCuanto(vistoMs, ahoraMs) {
        if (!vistoMs) return "Nunca se conectó";
        var m = Math.round((ahoraMs - vistoMs) / 60000);
        if (m < 3) return "En línea"; if (m < 60) return "Apagada hace " + m + " min";
        var h = Math.round(m / 60); return h < 48 ? "Apagada hace " + h + " h" : "Apagada hace " + Math.round(h / 24) + " días";
    }
    /* Una firma corta del programa: si no cambió, la tele no reinicia lo que está pasando. */
    function firma(prog) { return JSON.stringify([prog.urgente ? prog.hasta : 0, prog.items.map(function (it) { return [it.id, it.tipo, it.medio, it.url, it.titulo, it.texto, it.seg, it.muro]; })]); }

    /* Permiso de una pantalla para mostrar lo de su sucursal (molinete, cumpleaños, constancia, packs por vencer).
       p = tv_pantalla, per = tv_permiso. «listo» lo confirma la propia tele, con su sesión, en «info». */
    var PIDE_MS = 10 * 60000;
    function piden(per, ahoraMs) {
        var ll = (per && per.llaves) || [];
        return ((per && per.pide) || []).filter(function (x) { return x && x.huella && ll.indexOf(x.huella) < 0 && ahoraMs - x.ms < PIDE_MS; });
    }
    function estadoPermiso(p, per) {
        if (!p || !p.acceso_sucursal) return "no";
        if (!((per && per.llaves) || []).length) return "falta";
        return / permiso ok/.test(p.info || "") ? "listo" : "comprobar";
    }

    var API = { TIPOS: TIPOS, MUROS: MUROS, SEG_DEFECTO: SEG_DEFECTO, MAX_IMAGEN: MAX_IMAGEN, MAX_ITEMS: MAX_ITEMS, EN_LINEA_MS: EN_LINEA_MS, normCodigo: normCodigo, codigoValido: codigoValido,
        segundos: segundos, urlValida: urlValida, itemValido: itemValido, tocaAhora: tocaAhora, programa: programa, dormida: dormida, siguiente: siguiente, enLinea: enLinea, haceCuanto: haceCuanto, firma: firma, piden: piden, estadoPermiso: estadoPermiso };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.PantallasLogica = API;
})(typeof window !== "undefined" ? window : this);
