/* Cotizaciones de Servisofts dentro del centro de mando.
   El contenido (precios, plazos, detalle) NO está en el repositorio: vive en Firestore, colección `cotizaciones`, y solo
   lo leen Dirección y Administración (firestore.rules). Acá solo se dibuja. Cada cotización se abre en un cuadro aparte
   (iframe con srcdoc) con los estilos de dashboard/cotizaciones-recursos/. */
(function () {
    "use strict";
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tipo) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tipo ? " is-" + tipo : ""); m.hidden = !t; }
    var R = new URL("./cotizaciones-recursos/", location.href).href, ROOT = new URL("../", location.href).href;
    var docs = [];

    function lista() {
        $("cz-volver").hidden = true; $("cz-sub").hidden = false;
        var ul = el("ul", { class: "cz-lista" });
        docs.forEach(function (d) {
            ul.appendChild(el("li", {}, [el("button", { type: "button", onclick: function () { abrir(d); } }, [
                el("span", { class: "cz-num", text: d.numero || "" }),
                el("span", {}, [el("span", { class: "cz-tit", text: d.titulo || "" }), el("span", { class: "cz-desc", text: d.desc || "" })]),
                el("span", { class: "cz-meta", text: [d.estado, d.meta].filter(Boolean).join(" · ") })
            ])]));
        });
        var v = $("cz-vista"); v.textContent = ""; v.appendChild(docs.length ? ul : el("p", { class: "op-muted", text: "Todavía no hay cotizaciones cargadas." }));
    }
    function abrir(d) {
        $("cz-volver").hidden = false; $("cz-sub").hidden = true;
        var f = el("iframe", { class: "cz-visor", title: d.titulo || "Cotización", sandbox: "allow-scripts allow-modals allow-downloads allow-popups" });
        f.srcdoc = String(d.html || "").split("{{R}}").join(R).split("{{ROOT}}").join(ROOT);
        var v = $("cz-vista"); v.textContent = ""; v.appendChild(f);
        window.scrollTo(0, 0);
    }
    $("cz-volver").onclick = lista;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    var q = $("cm-quien"); if (q && window.CM_USUARIO) q.textContent = window.CM_USUARIO.nombre || "";

    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a ingresar con tu usuario del ERP para ver las cotizaciones.", "warn"); return; }
        return firebase.firestore().collection("cotizaciones").get().then(function (s) {
            docs = s.docs.map(function (x) { var o = x.data(); o.id = x.id; return o; }).sort(function (a, b) { return (a.orden || 0) - (b.orden || 0); });
            msg(""); lista();
        });
    }).catch(function (e) { msg(e && e.code === "permission-denied" ? "No tenés permiso para ver las cotizaciones (solo Dirección y Administración) o falta publicar las reglas." : (e && e.message) || String(e), "bad"); });
})();
