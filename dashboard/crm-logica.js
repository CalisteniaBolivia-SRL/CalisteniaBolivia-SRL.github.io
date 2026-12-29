/* CRM · lógica pura (navegador y pruebas). Las secciones del CRM y los módulos que viven en cada una.
   Cada pestaña abre un módulo que ya existe, embebido: conserva su id, su página y sus permisos. Quién ve cada pestaña sale de
   modulos.js (permisos del ERP + checklist del país + roles), igual que en el portal: acá no se decide ningún permiso nuevo. */
(function (raiz) {
    "use strict";
    /* mod: id en modulos.js · src: página propia (sin módulo) · hash/vista: parte del módulo que se abre · datos: necesita la sesión de Calistenia en Bolivia. */
    var SECCIONES = [
        { id: "contactos", nombre: "Contactos", que: "Buscador y ficha única de cada cliente", fase: 2, tabs: [
            { id: "clientes", nombre: "Contactos", src: "crm-contactos.html", permisos: ["direccion", "administracion", "jefe_atc", "atc", "atencion"], con: ["jefe_atc", "atc", "ref_ventas"] }] },
        { id: "ventas", nombre: "Ventas", que: "Interesados y referidos, del primer contacto a la venta", tabs: [
            { id: "embudo", nombre: "Embudo", src: "crm-embudo.html", permisos: ["direccion", "administracion", "jefe_atc", "atc", "atencion", "marketing"], con: ["ref_ventas", "publicidad", "jefe_atc", "atc"] },
            { id: "referidos", nombre: "Referidos nuevos", mod: "ref_ventas", datos: true }] },
        { id: "marketing", nombre: "Marketing", que: "Campañas, publicidad, redes y piezas", tabs: [
            { id: "resumen", nombre: "Marketing", mod: "marketing", datos: true }, { id: "publicidad", nombre: "Publicidad", mod: "publicidad", datos: true }, { id: "promociones", nombre: "Promociones", mod: "promociones", datos: true },
            { id: "redes", nombre: "Redes sociales", mod: "redes" }, { id: "creativo", nombre: "Estudio creativo", mod: "creativo" }, { id: "virales", nombre: "Virales", mod: "virales" },
            { id: "correo", nombre: "Correo masivo", src: "crm-correo.html", llave: "correo", permisos: ["direccion", "marketing"], con: ["marketing", "publicidad", "promociones"] }] },
        { id: "atencion", nombre: "Atención al cliente", que: "Listas del día, renovaciones, clientes en riesgo y sugerencias", tabs: [
            { id: "jefa", nombre: "Jefe de ATC", mod: "jefe_atc", datos: true }, { id: "atc", nombre: "Lista de cada ATC", mod: "atc", datos: true }, { id: "sugerencias", nombre: "Sugerencias", mod: "sugerencias" },
            { id: "reclamos", nombre: "Reclamos", src: "crm-reclamos.html", llave: "reclamos", permisos: ["direccion", "administracion", "jefe_atc", "atc", "atencion"], con: ["jefe_atc", "atc", "sugerencias"] }] },
        { id: "conversaciones", nombre: "Conversaciones", que: "Los mensajes de Instagram, Facebook y WhatsApp", tabs: [
            { id: "chats", nombre: "Chats y comentarios", mod: "redes", hash: "atencion" }] },
        { id: "tareas", nombre: "Tareas y agenda", que: "Tu día y los pendientes del equipo", tabs: [
            { id: "mi-dia", nombre: "Mi día", src: "mi-dia.html", todos: true, con: ["jefe_atc", "atc", "tareas", "equipo"] },
            { id: "administracion", nombre: "Tareas de Administración", mod: "tareas" }, { id: "equipo", nombre: "Equipo", mod: "equipo", suelto: true }] },
        { id: "automatizaciones", nombre: "Automatizaciones", que: "Lo que el sistema hace solo", tabs: [
            { id: "reglas", nombre: "Automatizaciones", mod: "automatizaciones" }] },
        { id: "cobros", nombre: "Cotizaciones y cobros", que: "Planes en cuotas, QR de cobro y propuestas para empresas", tabs: [
            { id: "debito", nombre: "Débito automático", mod: "debito" }, { id: "qr", nombre: "Cobros QR", mod: "cobros_qr", datos: true },
            { id: "propuestas", nombre: "Propuestas para empresas", src: "crm-propuestas.html", llave: "propuestas", permisos: ["direccion", "administracion", "jefe_atc"], con: ["debito", "cobros_qr", "jefe_atc"] }] },
        { id: "reportes", nombre: "Reportes", que: "Resumen, meta del mes, ventas por ATC, retención y rendimiento", tabs: [
            { id: "resumen", nombre: "Resumen", src: "crm-resumen.html", libre: true, datos: true, permisos: ["direccion", "administracion", "jefe_atc"], con: ["jefe_atc", "meta", "m_ventas_atc", "m_retencion"] },
            { id: "meta", nombre: "Camino a la meta", mod: "meta", datos: true }, { id: "ventas-atc", nombre: "Ventas ATC", mod: "m_ventas_atc", datos: true }, { id: "retencion", nombre: "Retención", mod: "m_retencion", datos: true },
            { id: "rendimiento", nombre: "Rendimiento del personal", mod: "rendimiento", datos: true }] },
        { id: "permisos", nombre: "Usuarios y permisos", que: "Qué ve cada rol y qué módulos se muestran", tabs: [
            { id: "roles", nombre: "Roles", src: "roles.html", soloDireccion: true }, { id: "modulos", nombre: "Módulos visibles", src: "modulos.html", soloDireccion: true }] }
    ];
    /* La tarjeta suelta de estos módulos se guarda dentro del CRM (modulos.js, DENTRO). Equipo es el chat de todos y las pantallas del
       muro son del muro: se abren también acá, pero siguen donde estaban. */
    function guardados() {
        var l = [];
        SECCIONES.forEach(function (s) { s.tabs.forEach(function (t) { if (t.mod && !t.suelto && !/^m_/.test(t.mod) && l.indexOf(t.mod) < 0) l.push(t.mod); }); });
        return l;
    }
    /* Dirección de la página embebida: se conserva todo lo de la original y se suma embebido=1. */
    function embeber(href, hash) {
        var p = String(href).split("#"), base = p[0], h = hash || p[1] || "";
        if (!/[?&]embebido=1\b/.test(base)) base += (base.indexOf("?") >= 0 ? "&" : "?") + "embebido=1";
        return base + (h ? "#" + h : "");
    }
    /* Contactos y Embudo usan la función «crm» (publicada el 29/12/2026). Con servidor en false se esconden las dos pestañas. */
    /* Lo mismo para Correo masivo y su función «crmCorreo»: necesita además la clave de Bird. */
    /* Reclamos: necesita sus reglas publicadas (crm_reclamo). */
    var CONF = { servidor: true, correo: false, reclamos: true, propuestas: false };   // propuestas: encender cuando sus reglas (crm_propuesta) estén publicadas
    /* Páginas propias del CRM (src con permisos): no son módulos. Las ve quien tiene uno de esos permisos y además alguno de los módulos
       de «con»: así, si Dirección eligió los módulos de su rol, manda el rol. El servidor vuelve a revisar el permiso. */
    function propia(t, o, por) {
        if (t.soloDireccion) return !!o.direccion;
        if (t.todos) return t.con.some(function (id) { return !!por[id]; });   // lee con las reglas de cada lista: no depende del servidor
        return (t.libre || CONF[t.llave || "servidor"]) && t.permisos.concat("todo").some(function (x) { return (o.permisos || []).indexOf(x) >= 0; }) && t.con.some(function (id) { return !!por[id]; });
    }
    /* o: { pais, permisos: [los del país], modulos: [módulos que esta persona puede ver, de modulos.js], direccion: bool, sinDatos: fn(m) } → secciones con sus pestañas.
       Lo que en este país todavía no tiene sus datos va al final de su sección. «Sin pestañas» solo lo ve Dirección, como parte en preparación. */
    function armar(o) {
        var por = {}; (o.modulos || []).forEach(function (m) { por[m.id] = m; });
        return SECCIONES.map(function (s) {
            var tabs = s.tabs.map(function (t) {
                if (t.src) return !propia(t, o, por) ? null : { id: t.id, nombre: t.nombre, src: embeber(t.src + (o.pais === "paraguay" ? "?pais=paraguay" : "")), datos: !!t.datos && o.pais === "bolivia", falta: false };
                var m = por[t.mod]; if (!m) return null;
                return { id: t.id, nombre: t.nombre, mod: t.mod, src: embeber(m.href(o.pais), t.hash), datos: !!t.datos && o.pais === "bolivia", falta: !!(o.sinDatos && o.sinDatos(m)) };
            }).filter(Boolean);
            tabs = tabs.filter(function (t) { return !t.falta; }).concat(tabs.filter(function (t) { return t.falta; }));
            return { id: s.id, nombre: s.nombre, que: s.que, fase: s.fase || null, tabs: tabs };
        }).filter(function (s) { return s.tabs.length || (s.fase && o.direccion); });
    }
    /* A dónde entra: lo pedido en la dirección (#seccion/pestaña), lo último que usó o lo suyo de todos los días. */
    function destino(secs, hash, ultimo) {
        var con = secs.filter(function (s) { return s.tabs.length; }), busca = function (t) {
            var p = String(t || "").replace(/^#/, "").split("/"), s = secs.filter(function (x) { return x.id === p[0]; })[0];
            if (!s) return null;
            return { sec: s.id, tab: (s.tabs.filter(function (x) { return x.id === p[1]; })[0] || s.tabs[0] || { id: "" }).id };
        };
        return busca(hash) || busca(ultimo) || (con.some(function (s) { return s.id === "atencion" && s.tabs.some(function (t) { return t.mod === "atc" || t.mod === "jefe_atc"; }); }) && !con.some(function (s) { return s.id === "permisos"; }) ? busca("atencion") : null) || (con[0] ? busca(con[0].id) : null);
    }
    function partes(url) {
        var u = String(url), h = u.split("#"), q = {}, base = h[0].split("?");
        (base[1] || "").split("&").forEach(function (x) { if (!x) return; var i = x.indexOf("="); q[i < 0 ? x : x.slice(0, i)] = i < 0 ? "" : x.slice(i + 1); });
        return { archivo: base[0].split("/").pop() || "index.html", q: q, hash: h[1] || "" };
    }
    /* Un enlace de adentro de un módulo, ¿lleva a otra pestaña del CRM? Devuelve { sec, tab, src } o null (se abre fuera del CRM). */
    function resolver(secs, url, pais) {
        var u = partes(url), hall = null;
        if ((u.q.pais || "bolivia") !== pais) return null;
        secs.forEach(function (s) { s.tabs.forEach(function (t) {
            var x = partes(t.src); if (x.archivo !== u.archivo || (x.q.vista || "") !== (u.q.vista || "")) return;
            if (u.archivo === "muro.html" && x.hash !== u.hash) return;
            var exacto = !!x.hash && x.hash === u.hash; if (!hall || (exacto && !hall.exacto)) hall = { sec: s.id, tab: t.id, exacto: exacto };
        }); });
        if (!hall) return null;
        var extra = Object.keys(u.q).some(function (k) { return ["pais", "vista", "embebido"].indexOf(k) < 0; });
        return { sec: hall.sec, tab: hall.tab, src: embeber(String(url)), hash: u.hash, recargar: extra };
    }
    var api = { CONF: CONF, SECCIONES: SECCIONES, guardados: guardados, embeber: embeber, armar: armar, destino: destino, resolver: resolver };
    if (typeof module !== "undefined" && module.exports) module.exports = api; else raiz.CRM_LOG = api;
})(typeof window !== "undefined" ? window : this);
