/* Clientes de la app · estudio de mercado: mapa de calor y recorridos entre zonas. Solo Dirección.
   Bolivia y Paraguay, el mismo módulo (cada uno ve solo los clientes de su país).
   Datos: app_ubic_ev (posición ~100 m mientras la app está abierta; el id cambia cada día) y app_ubic (zona diaria, versión vieja). */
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
    var FRANJAS = { todo: [0, 23, "Todo el día"], man: [5, 11, "Mañana (5 a 11)"], tar: [12, 17, "Tarde (12 a 17)"], noc: [18, 23, "Noche (18 a 23)"] };
    if (PY) $("ca-eyebrow").textContent = "Calistenia Company · Paraguay · Dirección";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    var sedes = [], mapa = null, datos = { ev: [], viejos: [] }, filtro = { dias: 7, franja: "todo" };

    function cerca(lat, lon) {
        var b = null; sedes.forEach(function (s) { var d = km(lat, lon, s.lat, s.lon); if (!b || d < b.d) b = { d: d, nombre: s.nombre }; });
        return b && b.d <= 4 ? "Cerca de " + b.nombre : "Zona " + lat.toFixed(2) + ", " + lon.toFixed(2);
    }
    function pintar() {
        var v = $("ca-vista"); v.textContent = "";
        var f = FRANJAS[filtro.franja];
        var ev = datos.ev.filter(function (d) { return d.hora >= f[0] && d.hora <= f[1]; });
        var viejos = filtro.franja === "todo" ? datos.viejos : [];
        var c = el("section", { class: "op-card" }, [el("h2", { text: "Mapa de calor" })]);
        var sd = el("select", { class: "op-select" }, [1, 7, 30].map(function (n) { return el("option", { value: String(n), text: n === 1 ? "Hoy" : "Últimos " + n + " días" }); }));
        var sf = el("select", { class: "op-select" }, Object.keys(FRANJAS).map(function (k) { return el("option", { value: k, text: FRANJAS[k][2] }); }));
        sd.value = String(filtro.dias); sf.value = filtro.franja;
        sd.addEventListener("change", function () { filtro.dias = +sd.value; cargar(); });
        sf.addEventListener("change", function () { filtro.franja = sf.value; pintar(); });
        c.appendChild(el("div", { class: "op-fila" }, [sd, sf]));
        var ids = {}; ev.forEach(function (d) { ids[d.idh] = 1; });
        if (!ev.length && !viejos.length) { c.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay datos para este filtro. Se juntan cuando los clientes usan la versión nueva de la app y aceptan compartir su ubicación." })); v.appendChild(c); return; }
        c.appendChild(el("p", { class: "op-muted", text: ev.length + " registros de ubicación · " + Object.keys(ids).length + " celulares-día" + (viejos.length ? " · " + viejos.length + " zonas diarias de la versión anterior" : "") }));
        var cont = el("div", { class: "rt-mapa", id: "ca-mapa" }); c.appendChild(cont); v.appendChild(c);
        var pts = ev.map(function (d) { return [d.lat, d.lon, 1]; }).concat(viejos.map(function (d) { return [d.lat, d.lon, 1]; }));
        if (window.L) {
            if (mapa) { mapa.remove(); mapa = null; }
            mapa = L.map(cont); L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(mapa);
            if (L.heatLayer) L.heatLayer(pts, { radius: 22, blur: 18, maxZoom: 15 }).addTo(mapa);
            else { var celdas = {}; pts.forEach(function (p) { var k = p[0].toFixed(2) + "," + p[1].toFixed(2); (celdas[k] = celdas[k] || { lat: p[0], lon: p[1], n: 0 }).n++; }); Object.keys(celdas).forEach(function (k) { var z = celdas[k]; L.circleMarker([z.lat, z.lon], { radius: 5 + Math.min(20, z.n), color: "#E30613", weight: 1, fillColor: "#E30613", fillOpacity: .4 }).addTo(mapa); }); }
            sedes.forEach(function (s) { L.circleMarker([s.lat, s.lon], { radius: 4, color: "#1A1D21", weight: 2, fillColor: "#fff", fillOpacity: 1 }).bindTooltip(s.nombre).addTo(mapa); });
            mapa.fitBounds(pts.map(function (p) { return [p[0], p[1]]; }), { padding: [30, 30], maxZoom: 14 });
        }
        /* Recorridos: de qué zona a qué zona se movió un mismo celular en el día (zonas de ~1 km). */
        var porCel = {}; ev.forEach(function (d) { (porCel[d.idh] = porCel[d.idh] || []).push(d); });
        var flujos = {};
        Object.keys(porCel).forEach(function (k) {
            var l = porCel[k].sort(function (a, b) { return a.t - b.t; }), prev = null;
            l.forEach(function (d) {
                var cel = d.lat.toFixed(2) + "," + d.lon.toFixed(2);
                if (prev && prev !== cel) { var kk = prev + ">" + cel; flujos[kk] = (flujos[kk] || 0) + 1; }
                prev = cel;
            });
        });
        var lista = Object.keys(flujos).map(function (k) { var p = k.split(">"), a = p[0].split(",").map(Number), b = p[1].split(",").map(Number); return { de: cerca(a[0], a[1]), a: cerca(b[0], b[1]), n: flujos[k] }; });
        /* se juntan los que quedan "cerca de" la misma sucursal */
        var uni = {}; lista.forEach(function (x) { var k = x.de + ">" + x.a; if (x.de === x.a) return; (uni[k] = uni[k] || { de: x.de, a: x.a, n: 0 }).n += x.n; });
        var top = Object.keys(uni).map(function (k) { return uni[k]; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 15);
        var tb = el("tbody", {});
        top.forEach(function (x) { tb.appendChild(el("tr", {}, [el("td", { text: x.de }), el("td", { text: x.a }), el("td", { text: String(x.n) })])); });
        v.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "De dónde a dónde se mueven" }),
            top.length ? el("table", { class: "rt-tabla" }, [el("thead", {}, [el("tr", {}, ["Sale de", "Llega a", "Veces"].map(function (x) { return el("th", { text: x }); }))]), tb]) : el("p", { class: "op-vacio", text: "Todavía no hay movimientos entre zonas." }),
            el("p", { class: "op-muted", text: "Cuenta los cambios de zona de un mismo celular dentro del mismo día. No se puede seguir a una persona de un día a otro." })]));
    }
    function cargar() {
        msg("Cargando…"); var d0 = desde(filtro.dias), db = firebase.firestore();
        /* La base no deja pedir más de 10.000 registros de una vez (antes se pedían 20.000 y la consulta entera fallaba):
           se lee de a 10.000, hasta 3 tandas, siguiendo desde el último. */
        var tandas = function (col, max) {
            var todos = [], una = function (desdeDoc, n) {
                var q = db.collection(col).where("dia", ">=", d0).orderBy("dia").limit(10000); if (desdeDoc) q = q.startAfter(desdeDoc);
                return q.get().then(function (r) { todos = todos.concat(r.docs); return r.docs.length === 10000 && n < max ? una(r.docs[r.docs.length - 1], n + 1) : { docs: todos }; });
            };
            return una(null, 1);
        };
        Promise.all([tandas("app_ubic_ev", 3), tandas("app_ubic", 1)]).then(function (r) {
            msg(r[0].docs.length || r[1].docs.length ? "" : "Todavía no llegó ningún dato de ubicación en este período. Llegan con la app nueva abierta, con el permiso de ubicación aceptado.");
            datos.ev = r[0].docs.map(function (d) { var x = d.data(); x.t = x.ts && x.ts.toMillis ? x.ts.toMillis() : 0; return x; }).filter(function (d) { return d.pais === PAIS; });
            datos.viejos = r[1].docs.map(function (d) { return d.data(); }).filter(function (d) { return d.pais === PAIS; });
            pintar();
        }, function (e) { msg(e && e.code === "permission-denied" ? "Tu usuario no tiene permiso para esto (o falta publicar la regla de estos datos)." : "No se pudo cargar" + (e && e.code ? " (" + e.code + ")" : "") + ".", "bad"); });
    }
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP.", "bad"); return; }
        if (!CMFB.tieneRolPais("direccion")) { msg("Esta sección es solo para Dirección.", "bad"); return; }
        return firebase.firestore().collection("ub_sedes").doc(PAIS).get().then(function (d) {
            sedes = d.exists ? (d.data().lugares || []).map(function (x) { return { nombre: x.nombre, lat: x.lat, lon: x.lon }; }) : [];
        }, function () {}).then(cargar);
    });
})();
