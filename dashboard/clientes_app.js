/* Clientes de la app · estudio de mercado. Solo Dirección. Bolivia y Paraguay, el mismo módulo (cada uno ve solo su país).
   Datos: app_ubic (la app manda zona aproximada, una vez al día, con permiso). Aquí solo se muestra agrupado por zona. */
(function () {
    "use strict";
    var PAIS = window.CM_PAIS === "paraguay" ? "paraguay" : "bolivia", PY = PAIS === "paraguay";
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function km(a, b, c, d) { var R = 6371, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r, h = Math.sin(x / 2) * Math.sin(x / 2) + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) * Math.sin(y / 2); return 2 * R * Math.asin(Math.sqrt(h)); }
    function desde(dias) { return new Date(Date.now() - 4 * 3600 * 1000 - dias * 86400000).toISOString().slice(0, 10); }
    if (PY) $("ca-eyebrow").textContent = "Calistenia Company · Paraguay · Dirección";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    var sedes = [], mapa = null, capa = null;

    function pintar(docs, dias) {
        var v = $("ca-vista"); v.textContent = "";
        var disp = {}, zonas = {};
        docs.forEach(function (d) { disp[d.idh] = 1; var k = d.lat.toFixed(2) + "," + d.lon.toFixed(2); var z = zonas[k] || (zonas[k] = { lat: d.lat, lon: d.lon, n: 0, ids: {} }); z.n++; z.ids[d.idh] = 1; });
        var lista = Object.keys(zonas).map(function (k) { var z = zonas[k]; z.personas = Object.keys(z.ids).length; return z; }).sort(function (a, b) { return b.personas - a.personas || b.n - a.n; });
        var c = el("section", { class: "op-card" }, [el("h2", { text: "Últimos " + dias + " días" })]);
        var sel = el("select", { class: "op-select" }, [30, 90, 7].map(function (n) { return el("option", { value: String(n), text: "Últimos " + n + " días" }); }));
        sel.value = String(dias); sel.addEventListener("change", function () { cargar(+sel.value); });
        c.appendChild(sel);
        if (!docs.length) { c.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay datos. Se empiezan a juntar cuando los clientes actualicen la app y acepten compartir su zona." })); v.appendChild(c); return; }
        c.appendChild(el("p", { class: "op-muted", text: Object.keys(disp).length + " celulares distintos · " + lista.length + " zonas" }));
        var cont = el("div", { class: "rt-mapa", id: "ca-mapa" }); c.appendChild(cont); v.appendChild(c);
        if (window.L) {
            if (mapa) { mapa.remove(); mapa = null; }
            mapa = L.map(cont, { zoomControl: true }); L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(mapa);
            var max = lista[0].personas, pts = [];
            lista.forEach(function (z) { pts.push([z.lat, z.lon]); L.circleMarker([z.lat, z.lon], { radius: 6 + 18 * Math.sqrt(z.personas / max), color: "#E30613", weight: 1, fillColor: "#E30613", fillOpacity: .45 }).bindTooltip(z.personas + (z.personas === 1 ? " celular" : " celulares")).addTo(mapa); });
            sedes.forEach(function (s) { L.circleMarker([s.lat, s.lon], { radius: 4, color: "#1A1D21", weight: 2, fillColor: "#fff", fillOpacity: 1 }).bindTooltip(s.nombre).addTo(mapa); });
            mapa.fitBounds(pts, { padding: [30, 30], maxZoom: 13 });
        }
        var tb = el("tbody", {});
        lista.slice(0, 25).forEach(function (z) {
            var best = null; sedes.forEach(function (s) { var d = km(z.lat, z.lon, s.lat, s.lon); if (!best || d < best.d) best = { d: d, nombre: s.nombre }; });
            tb.appendChild(el("tr", {}, [el("td", { text: z.lat.toFixed(2) + ", " + z.lon.toFixed(2) }), el("td", { text: String(z.personas) }), el("td", { text: best ? best.nombre + " (" + best.d.toFixed(1) + " km)" : "—" })]));
        });
        var t = el("section", { class: "op-card" }, [el("h2", { text: "Zonas con más clientes" }), el("table", { class: "rt-tabla" }, [el("thead", {}, [el("tr", {}, ["Zona (aprox.)", "Celulares", "Sucursal más cercana"].map(function (x) { return el("th", { text: x }); }))]), tb])]);
        v.appendChild(t);
    }
    function cargar(dias) {
        msg("Cargando…");
        firebase.firestore().collection("app_ubic").where("dia", ">=", desde(dias)).limit(20000).get().then(function (q) {
            msg(""); pintar(q.docs.map(function (d) { return d.data(); }).filter(function (d) { return d.pais === PAIS; }), dias);
        }, function (e) { msg(e && e.code === "permission-denied" ? "Tu usuario no tiene permiso para esto." : "No se pudo cargar.", "bad"); });
    }
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP.", "bad"); return; }
        if (!CMFB.tieneRolPais("direccion")) { msg("Esta sección es solo para Dirección.", "bad"); return; }
        return firebase.firestore().collection("ub_sedes").doc(PAIS).get().then(function (d) {
            sedes = d.exists ? (d.data().lugares || []).map(function (x) { return { nombre: x.nombre, lat: x.lat, lon: x.lon }; }) : [];
        }, function () {}).then(function () { cargar(30); });
    });
})();
