/* Muro · botón único + pantallas sueltas (todos los del muro) y, para Dirección, el video wall: cada pantalla (o tele) con su código y las pantallas del muro que muestra, como en Pantallas.
   Solo Dirección. Bolivia, Paraguay y Hybrid: el mismo módulo (cada país guarda sus computadoras en su checklist com_config/modulos_<pais>,
   campo muro_pcs). La computadora abre muro.html?pais=…&pc=CÓDIGO y gira sola (muro-gira.js). */
(function () {
    "use strict";
    var PAIS = window.CM_PAIS === "paraguay" ? "paraguay" : window.CM_PAIS === "hybrid" ? "hybrid" : "bolivia";
    var NOMBRE_PAIS = { bolivia: "Bolivia", paraguay: "Paraguay", hybrid: "Hybrid" }[PAIS];
    var PANTALLAS = [["p1", "Resumen"], ["p2", "Ventas"], ["p3", "Sucursales"], ["p4", "Paquetes y cajeros"], ["p5", "Asistencia hoy"], ["p6", "Asistencia 30 días"], ["p7", "Ventas ATC"], ["p8", "Retención"], ["p9", "Caja y molinetes"], ["p10", "Cámaras"]];
    var ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (v != null && v !== false) e.setAttribute(k, v); });
        (hijos || []).forEach(function (h) { if (h != null) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("mp-eyebrow").textContent = "Calistenia Company · " + NOMBRE_PAIS + " · Dirección";
    var pcs = {};
    function nuevoCodigo() { var a = new Uint32Array(4), t = ""; crypto.getRandomValues(a); for (var i = 0; i < 4; i++) t += ABC.charAt(a[i] % ABC.length); return t; }
    function enlace(c) { return new URL("muro.html?" + (PAIS === "bolivia" ? "" : "pais=" + PAIS + "&") + "pc=" + c, location.href).href; }
    function ref() { return firebase.firestore().collection("com_config").doc("modulos_" + PAIS); }
    function guardar() { msg("Guardando…"); return ref().set({ muro_pcs: pcs }, { merge: true }).then(function () { msg("Guardado. Las pantallas lo toman solas en unos segundos.", "ok"); }, function () { msg("No se pudo guardar.", "bad"); }); }

    function pintar() {
        var v = $("mp-vista"); v.textContent = "";
        var cods = Object.keys(pcs);
        if (!cods.length) v.appendChild(el("p", { class: "op-muted", text: "Todavía no hay pantallas de video wall. Agregá la primera." }));
        cods.forEach(function (c) {
            var m = pcs[c], card = el("section", { class: "op-card", style: "margin:12px 0;padding:14px;border:1px solid var(--kl-2B2E33)" });
            var nom = el("input", { type: "text", class: "op-select", value: m.nombre || "", placeholder: "Nombre (ej. Oficina, Sucursal Equipetrol)", style: "min-width:260px" });
            nom.addEventListener("change", function () { m.nombre = nom.value.trim().slice(0, 60); guardar(); });
            var seg = el("select", { class: "op-select" }); [10, 15, 20, 30, 45, 60, 120].forEach(function (s) { var o = el("option", { value: s, text: s + " segundos cada una" }); if ((m.seg || 20) === s) o.selected = true; seg.appendChild(o); });
            seg.addEventListener("change", function () { m.seg = Number(seg.value); guardar(); });
            var cab = el("div", { style: "display:flex;flex-wrap:wrap;gap:10px;align-items:center" }, [el("b", { text: "Código " + c.split("").join(" ") }), nom, seg]);
            var lista = el("div", { style: "display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:2px 16px;margin:10px 0" });
            PANTALLAS.forEach(function (p) {
                var chk = el("input", { type: "checkbox" }); chk.checked = (m.pantallas || []).indexOf(p[0]) >= 0;
                chk.addEventListener("change", function () {
                    var s = {}; (m.pantallas || []).forEach(function (x) { s[x] = 1; }); if (chk.checked) s[p[0]] = 1; else delete s[p[0]];
                    m.pantallas = PANTALLAS.map(function (x) { return x[0]; }).filter(function (x) { return s[x]; }); guardar();
                });
                lista.appendChild(el("label", { class: "rt-chk" }, [chk, " " + p[1]]));
            });
            var link = enlace(c);
            var abrir = el("a", { href: link, target: "_blank", rel: "noopener", class: "op-btn", text: "Abrir en esta pantalla" });
            var copiar = el("button", { type: "button", class: "op-btn", text: "Copiar el link" });
            copiar.addEventListener("click", function () { (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { msg("Link copiado. Abrilo en esa pantalla.", "ok"); }, function () { window.prompt("Copiá este link:", link); }); });
            var borrar = el("button", { type: "button", class: "op-btn", text: "Quitar" });
            borrar.addEventListener("click", function () { if (!confirm("¿Quitar esta pantalla del video wall?")) return; delete pcs[c]; pintar(); guardar(); });
            card.appendChild(cab); card.appendChild(lista);
            card.appendChild(el("div", { style: "display:flex;flex-wrap:wrap;gap:8px" }, [abrir, copiar, borrar]));
            v.appendChild(card);
        });
        var nuevo = el("button", { type: "button", class: "op-btn", text: "+ Agregar pantalla de video wall" });
        nuevo.addEventListener("click", function () { var c; do { c = nuevoCodigo(); } while (pcs[c]); pcs[c] = { nombre: "", seg: 20, pantallas: PANTALLAS.map(function (x) { return x[0]; }) }; pintar(); guardar(); });
        v.appendChild(nuevo);
    }
    /* El muro: botón único (gira solo las pantallas que le tocan a esta persona) y cada pantalla por separado. */
    function pintarMuro(cfgDoc) {
        var u = window.CM_USUARIO || {}, perms = (PAIS === "paraguay" ? u.tableros_py : u.tableros) || [], cfg = {}; cfg[PAIS] = cfgDoc || {};
        var M = window.CM_MODULOS, v = $("mp-muro"); v.textContent = "";
        var pant = M ? M.lista.filter(function (m) { return m.tipo === "pantalla" && M.tieneAlguno(m, perms) && M.visible(m, PAIS, cfg) && /#p\d+/.test(m.href(PAIS)); }) : [];
        if (!pant.length) { v.appendChild(el("p", { class: "op-muted", text: "Tu usuario no tiene pantallas del muro asignadas." })); return; }
        var ids = pant.map(function (m) { return /#(p\d+)/.exec(m.href(PAIS))[1]; });
        var go = el("a", { class: "mp-go", href: "muro.html?" + (PAIS === "bolivia" ? "" : "pais=" + PAIS + "&") + "gira=" + ids.join(",") + "&seg=20" }, [el("b", { text: "Pantalla de muro" }), el("small", { text: ids.length + (ids.length === 1 ? " pantalla" : " pantallas") + " pasando solas · tocá y listo" })]);
        v.appendChild(go);
        v.appendChild(el("p", { class: "op-muted", text: "Abrila en el monitor y tocá Pantalla completa. Se actualiza sola. O elegí una sola:" }));
        var ol = el("ol", { class: "mp-lista" });
        pant.forEach(function (m) { ol.appendChild(el("li", {}, [el("a", { href: m.href(PAIS) }, [el("b", { text: m.nombre }), el("small", { text: m.que })])])); });
        v.appendChild(ol);
    }
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP.", "bad"); return; }
        return ref().get().then(function (d) {
            pintarMuro(d.exists ? d.data() : null);
            if (CMFB.tieneRolPais("direccion")) { var vw = $("mp-vw"); if (vw && PAIS !== "bolivia") vw.href = "videowall.html?pais=" + PAIS; $("mp-dir").hidden = false; }
            msg("");
        }, function () { msg("No se pudo cargar.", "bad"); });
    });
})();
