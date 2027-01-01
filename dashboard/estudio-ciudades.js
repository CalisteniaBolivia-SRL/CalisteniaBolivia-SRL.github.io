/* Estudio de mercado · pestaña «Dónde abrir»: se elige país y ciudad y el mapa marca en qué zonas conviene abrir.
   El cálculo está en ciudades-logica.js. Los datos son públicos y se bajan al analizar (WorldPop y OpenStreetMap); quedan
   guardados 30 días en este navegador para no volver a pedirlos. No escribe nada en la base de datos. */
(function () {
    "use strict";
    var C = window.CIUDADES_LOGICA, LF = null, LISTA = null, raiz = null, mapa = null;
    var S = { pais: window.CM_PAIS === "paraguay" ? "PY" : "BO", ciudad: 0, radio: 0, modo: "equilibrado", capa: "nota", ver: { cadenas: false, gimnasios: false, propias: true }, A: null, nota: null, top: [], sel: null, prueba: null, ventas: null, corrida: 0 };
    var OSM = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"], CAJA = "cm-ciudades-v1", DIAS = 30;
    function el(t, a, h) {
        var e = document.createElement(t);
        Object.keys(a || {}).forEach(function (k) { var v = a[k]; if (v == null || v === false) return; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); });
        (h || []).forEach(function (x) { if (x != null) e.appendChild(typeof x === "string" ? document.createTextNode(x) : x); });
        return e;
    }
    var miles = function (n) { return Math.round(n).toLocaleString("es-BO"); };
    var dist = function (m) { return m < 950 ? Math.round(m / 10) * 10 + " m" : (m / 1000).toFixed(1).replace(".", ",") + " km"; };
    var $ = function (id) { return document.getElementById(id); };
    function aviso(t, tipo) { var m = $("ec-aviso"); if (m) { m.textContent = t || ""; m.className = "op-msg" + (tipo ? " is-" + tipo : ""); m.hidden = !t; } }

    /* ---------- datos ---------- */
    function leaflet() {
        if (window.L && L.map) { LF = L; return Promise.resolve(); }
        return new Promise(function (ok, mal) {
            var U = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min";
            document.head.appendChild(el("link", { rel: "stylesheet", href: U + ".css" }));
            document.head.appendChild(el("script", { src: U + ".js", onload: function () { LF = window.L; ok(); }, onerror: function () { mal(new Error("no se pudo cargar el mapa")); } }));
        });
    }
    /* Guarda la respuesta 30 días. Son datos públicos de la ciudad, sin nada nuestro. */
    function conCaja(clave, pedir) {
        var url = location.origin + "/_ciudades/" + encodeURIComponent(clave);
        var caja = window.caches ? caches.open(CAJA).catch(function () { return null; }) : Promise.resolve(null);
        return caja.then(function (c) {
            return (c ? c.match(url) : Promise.resolve(null)).then(function (r) {
                if (r && Date.now() - Number(r.headers.get("x-cuando")) < DIAS * 864e5) return r.arrayBuffer();
                return pedir().then(function (b) { if (c) c.put(url, new Response(b.slice(0), { headers: { "x-cuando": String(Date.now()) } })).catch(function () {}); return b; });
            });
        });
    }
    function traer(u, o, ms) {
        var a = new AbortController(), t = setTimeout(function () { a.abort(); }, ms);
        return fetch(u, Object.assign({ signal: a.signal }, o)).then(function (r) { if (!r.ok) throw new Error("respondió " + r.status); return r.arrayBuffer(); }).then(function (b) { clearTimeout(t); return b; }, function (e) { clearTimeout(t); throw e.name === "AbortError" ? new Error("tardó demasiado") : e; });
    }
    function calles(g) {
        var q = { method: "POST", body: new URLSearchParams({ data: C.pedidoOSM(g) }) };
        var bien = function (b) { var j = JSON.parse(new TextDecoder().decode(b)); if (j.remark && /error|timed out/i.test(j.remark)) throw new Error("respuesta incompleta"); return b; };
        var va = function (i) { return traer(OSM[i % 2], q, 90000).then(bien).catch(function (e) {
            if (i >= 3) throw e; /* Servidor público: a veces está ocupado. Dos vueltas por los dos servidores, con una pausa en el medio. */
            return new Promise(function (ok) { setTimeout(ok, i === 1 ? 8000 : 0); }).then(function () { if (i === 1) aviso("El mapa público está ocupado. Probando de nuevo…"); return va(i + 1); });
        }); };
        return va(0).catch(function (e) { throw new Error("el mapa de comercios (OpenStreetMap) " + e.message + ". Probá de nuevo en un minuto o con un radio más chico"); });
    }
    function sedes() {
        var db = firebase.firestore();
        return Promise.all(["bolivia", "paraguay"].map(function (p) { return db.collection("ub_sedes").doc(p).get().then(function (d) { return d.exists ? d.data().lugares || [] : []; }, function () { return []; }); }))
            .then(function (r) { return r[0].concat(r[1]).filter(function (x) { return x && isFinite(x.lat) && isFinite(x.lon) && !/oficina/i.test(x.nombre || ""); }).map(function (x) { return { n: String(x.nombre || "").trim(), lat: Number(x.lat), lon: Number(x.lon) }; }); });
    }
    /* Ventas de los últimos 6 meses cerrados por sucursal: solo para comprobar si la nota acierta con lo nuestro. */
    function ventas() {
        if (S.ventas) return Promise.resolve(S.ventas);
        if (window.CM_PAIS === "paraguay" || !window.CM || !CM.conSesion || !CM.conSesion()) return Promise.resolve(null);
        var h = new Date(), iso = function (d) { return d.toISOString().slice(0, 10); };
        return CM.llamar("reporte_ventas", { desde: iso(new Date(Date.UTC(h.getFullYear(), h.getMonth() - 6, 1))), hasta: iso(new Date(Date.UTC(h.getFullYear(), h.getMonth(), 0))), agrupar_por: "sucursal" }).then(function (r) {
            if (typeof r === "string") r = JSON.parse(r); var o = {}; (r.filas || []).forEach(function (f) { o[C.norm(f.grupo)] = Number(f.total) || 0; }); S.ventas = o; return o;
        }).catch(function () { return null; });
    }

    /* ---------- análisis ---------- */
    function ciudad() { return LISTA.paises[S.pais].c[S.ciudad]; }
    function radio() { return S.radio || (ciudad()[3] < 250000 ? 6 : 12); }
    /* Copia guardada en la página (Bolivia y Paraguay): salva el análisis si el servidor público está caído. */
    function guardado(c, rk) { return fetch("calles/indice.json").then(function (r) { return r.json(); }).then(function (I) { var x = I.ciudades.filter(function (q) { return Math.abs(q.c[0] - c[1]) < 1e-6 && Math.abs(q.c[1] - c[2]) < 1e-6 && q.c[2] === rk; })[0]; if (!x) throw new Error("sin copia"); return traer("calles/" + x.id + "-lugares.json?f=" + x.f, {}, 60000); }); }
    /* Baja y mide una ciudad. Lo usan esta pestaña y el GPS de zonas (rapido: primero la copia guardada). */
    function preparar(c, rk, rapido) {
        var g = C.malla(c[1], c[2], rk), k = [c[1], c[2], rk].join("_"), pob = function () { return traer(C.pedidoPoblacion(g), {}, 60000); };
        return Promise.all([
            conCaja("pob_" + k, function () { return pob().catch(pob).catch(function (e) { throw new Error("el mapa de población (WorldPop) " + e.message); }); }),
            conCaja("osm_" + k, function () { return rapido ? guardado(c, rk).catch(function () { return calles(g); }) : calles(g).catch(function (e) { return guardado(c, rk).catch(function () { throw e; }); }); }), sedes()
        ]).then(function (r) { return C.medir(g, C.leerTiff(r[0]), JSON.parse(new TextDecoder().decode(r[1])), r[2]); });
    }
    function analizar() {
        var c = ciudad(), yo = ++S.corrida, b = $("ec-ir");
        b.disabled = true; b.textContent = "Analizando…"; S.A = null; S.sel = null; $("ec-res").textContent = "";
        aviso("Bajando la población cada 100 metros y todos los comercios, cadenas, gimnasios y avenidas de " + c[0] + ". La primera vez tarda de 5 a 60 segundos según la ciudad.");
        Promise.all([preparar(c, radio()), ventas(), leaflet()]).then(function (r) {
            if (yo !== S.corrida) return;
            S.A = r[0]; S.titulo = c[0] + ", " + LISTA.paises[S.pais].n; S.hecho = { c: c[0], p: S.pais, r: radio() };
            aviso(""); calcular(); resultado();
        }).catch(function (e) { if (yo === S.corrida) aviso("No se pudo analizar: " + ((e && e.message) || e) + ".", "bad"); })
            .then(function () { if (yo === S.corrida && $("ec-ir")) { $("ec-ir").disabled = false; $("ec-ir").textContent = "Analizar ciudad"; } });
    }
    function calcular() { S.nota = C.puntuar(S.A, S.modo); S.top = C.mejores(S.A, S.nota, 10); S.prueba = S.A.propias.length ? C.probarPropias(S.A, S.modo, S.ventas) : null; }

    /* ---------- mapa ---------- */
    var capas = {};
    function lienzo() {
        var A = S.A, n = A.g.n, cv = document.createElement("canvas"), x, d; cv.width = cv.height = n; x = cv.getContext("2d"); d = x.createImageData(n, n);
        var max = 0; if (S.capa === "nota") A.urb.forEach(function (i) { max = Math.max(max, S.nota[i]); });
        A.urb.forEach(function (i) {
            var v = S.capa === "nota" ? S.nota[i] / (max || 1) : A.R[S.capa][i], a = Math.max(0, (v - 0.45) / 0.55);
            d.data[i * 4] = 227 - 90 * a * a; d.data[i * 4 + 1] = 6 + 120 * (1 - a) * (1 - a); d.data[i * 4 + 2] = 19 + 60 * (1 - a) * (1 - a); d.data[i * 4 + 3] = Math.round(210 * Math.pow(a, 1.15));
        });
        x.putImageData(d, 0, 0); return cv.toDataURL();
    }
    function limpiar(k) { if (capas[k]) { mapa.removeLayer(capas[k]); capas[k] = null; } }
    function globo(t, s) { return el("div", {}, [el("b", { text: t }), el("br"), s]); }
    function pintarMapa() {
        var g = S.A.g, b = [[g.sur, g.o0], [g.n0, g.este]];
        limpiar("calor"); capas.calor = LF.imageOverlay(lienzo(), b, { opacity: 0.85, interactive: false }).addTo(mapa);
        [["cadenas", S.A.L.cadenas.filter(function (x) { return x.p >= 0.8; }), "#1A1D21", 4, function (x) { return x.tipo; }], ["gimnasios", S.A.L.gimnasios, "#FFFFFF", 5, function () { return "Gimnasio"; }], ["propias", S.A.propias, "#E30613", 8, function () { return "Nuestra sucursal"; }]].forEach(function (q) {
            limpiar(q[0]); if (!S.ver[q[0]]) return;
            capas[q[0]] = LF.layerGroup(q[1].map(function (p) { return LF.circleMarker([p.lat, p.lon], { radius: q[3], color: q[2] === "#FFFFFF" ? "#1A1D21" : "#FFFFFF", weight: 1.5, fillColor: q[2], fillOpacity: 1 }).bindPopup(globo(p.n, q[4](p))); })).addTo(mapa);
        });
        limpiar("top"); capas.top = LF.layerGroup(S.top.map(function (t, i) {
            return LF.marker([t.lat, t.lon], { icon: LF.divIcon({ className: "ec-pin" + (S.sel === t ? " is-on" : ""), html: "<b>" + (i + 1) + "</b>", iconSize: [28, 28], iconAnchor: [14, 14] }), title: "Zona " + (i + 1), zIndexOffset: 1000 }).on("click", function () { elegir(t, true); });
        })).addTo(mapa);
        limpiar("sel"); if (S.sel) {
            var p = [S.sel.lat, S.sel.lon], l = [LF.circle(p, { radius: 600, color: "#E30613", weight: 2, fillOpacity: 0.06, interactive: false }), LF.circle(p, { radius: 1500, color: "#E30613", weight: 1, dashArray: "6 6", fillOpacity: 0, interactive: false })];
            if (S.top.indexOf(S.sel) < 0) l.push(LF.circleMarker(p, { radius: 7, color: "#FFFFFF", weight: 2, fillColor: "#E30613", fillOpacity: 1 })); capas.sel = LF.layerGroup(l).addTo(mapa);
        }
    }
    function elegir(t, quieto) { S.sel = t; pintarMapa(); fichaVista(); listaVista(); if (!quieto) mapa.setView([t.lat, t.lon], Math.max(mapa.getZoom(), 14)); }
    function punto(lat, lon) { var f = C.ficha(S.A, S.nota, { lat: lat, lon: lon }); if (!f) { aviso("Ese punto queda fuera de la zona analizada. Elegí la ciudad de ese lugar o un radio más grande.", "warn"); return false; } aviso(""); elegir(f, false); return true; }

    /* ---------- partes de la pantalla ---------- */
    function nombre(t) { return t.barrio || (t.avenida ? t.avenida.n : "Zona sin nombre"); }
    function sitio(t) { return t.avenida ? (t.avenida.m <= 200 ? "Sobre " : "Cerca de ") + t.avenida.n : "Sin avenida cerca"; }
    function unicos(l) { var v = {}, o = []; l.forEach(function (x) { var k = C.norm(x.n); if (!v[k]) { v[k] = 1; o.push(x); } }); return o; }
    function chips(ops, act, fn, et) { return el("div", { class: "em-filtros", role: "group", "aria-label": et }, ops.map(function (o) { return el("button", { type: "button", "aria-pressed": o[0] === act ? "true" : "false", class: o[0] === act ? "is-on" : "", text: o[1], onclick: function () { fn(o[0]); } }); })); }
    function listaVista() {
        var c = $("ec-lista"); if (!c) return; c.textContent = "";
        S.top.forEach(function (t, i) {
            c.appendChild(el("button", { type: "button", class: "ec-zona" + (S.sel === t ? " is-on" : ""), "aria-pressed": S.sel === t ? "true" : "false", onclick: function () { elegir(t); if (window.innerWidth <= 900) $("ec-ficha").scrollIntoView({ block: "start" }); } }, [el("b", { class: "ec-num", text: String(i + 1) }), el("span", {}, [el("b", { text: nombre(t) }), el("small", { text: sitio(t) + " · " + miles(t.gente) + " personas a 1,5 km" })]), el("strong", { text: String(t.nota) })]));
        });
    }
    function fichaVista() {
        var c = $("ec-ficha"), t = S.sel; if (!c) return; c.textContent = "";
        if (!t) { c.appendChild(el("p", { class: "op-muted", text: "Tocá una zona de la lista o cualquier punto del mapa." })); return; }
        var n = S.top.indexOf(t), u = t.lat.toFixed(6) + "," + t.lon.toFixed(6), gr = unicos(t.cadenas.filter(function (x) { return x.p >= 0.8; })).slice(0, 8), li = function (l, cl, s) { return el("ul", { class: "em-lista em-nov" }, l.map(function (x) { return el("li", {}, [el("span", { class: cl, "aria-hidden": "true", text: s }), el("span", { text: x })]); })); };
        [el("h2", { text: (n >= 0 ? n + 1 + ". " : "Punto elegido: ") + nombre(t) }), el("p", { class: "op-muted", text: sitio(t) + "." }),
            el("p", { class: "ec-nota" }, [el("strong", { text: String(t.nota) }), el("span", { text: t.habitado ? " de 100 · entre el " + t.arriba + " % mejor de la ciudad" : " · fuera de la zona habitada" })]),
            t.pro.length ? li(t.pro, "em-bien", "+") : null, t.contra.length ? li(t.contra, "em-mal", "−") : null,
            gr.length ? el("h3", { text: "Cadenas al lado" }) : null, gr.length ? el("ul", { class: "em-lista" }, gr.map(function (x) { return el("li", { text: x.n + " · " + x.tipo.toLowerCase() + " a " + dist(x.m) }); })) : null,
            t.gimnasios.length ? el("h3", { text: "Gimnasios cerca" }) : null, t.gimnasios.length ? el("ul", { class: "em-lista" }, t.gimnasios.slice(0, 6).map(function (x) { return el("li", { text: x.n + " a " + dist(x.m) }); })) : null,
            el("h3", { text: "De qué sale la nota" })].concat(Object.keys(C.PARTES).map(function (p) { return el("div", { class: "em-parte" }, [el("span", { text: C.PARTES[p] }), el("span", { class: "em-barra" }, [el("i", { style: "width:" + t.partes[p] + "%" })]), el("span", { text: C.MODOS[S.modo].p[p] + " %" })]); }), [
            el("p", { class: "em-chico", text: "La barra dice en qué puesto está dentro de la ciudad; el número, cuánto pesa." }),
            el("div", { class: "op-acc" }, [el("a", { class: "op-btn is-fuerte", target: "_blank", rel: "noopener", href: "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=" + u, text: "Ver la calle" }), el("a", { class: "op-btn", target: "_blank", rel: "noopener", href: "https://www.google.com/maps/search/?api=1&query=" + u, text: "Abrir en Google Maps" })])
        ]).forEach(function (x) { if (x) c.appendChild(x); });
    }
    function conclusion() {
        var A = S.A, o = A.ojo, l = [], t = S.top[0], q = A.confianza;
        if (t) l.push("Empezaría por " + nombre(t) + (t.avenida && t.avenida.n !== nombre(t) ? " (" + sitio(t).toLowerCase().replace(t.avenida.n.toLowerCase(), t.avenida.n) + ")" : "") + ", nota " + t.nota + ": " + t.pro.slice(0, 3).map(function (x) { return x.charAt(0).toLowerCase() + x.slice(1); }).join("; ") + ".");
        if (o.ok) { l.push("En esta ciudad, las cadenas grandes abren sobre todo donde hay " + o.pesos.filter(function (p) { return p.w > 0.4; }).slice(0, 3).map(function (p) { return p.t; }).join(", ") + ".");
            l.push("Prueba de acierto: se le escondieron cadenas y las ubicó mejor que un lugar al azar " + Math.round(o.acierto * 100) + " de cada 100 veces" + (o.acierto < 0.7 ? ". Es poco: tomá el mapa solo como orientación." : ".")); }
        else l.push("Hay pocas cadenas registradas en esta ciudad para aprender de ellas: pesa más la gente y el comercio.");
        l.push("Confianza de los datos: " + q.nivel + ". Hay " + miles(A.L.comercios.length) + " comercios, " + miles(A.L.cadenas.length) + " locales de cadenas y " + A.L.gimnasios.length + " gimnasios registrados" + (q.nivel === "alta" ? "." : "; faltan lugares en el mapa, así que hay que mirar la zona en persona."));
        return el("section", { class: "op-card is-rojo" }, [el("h2", { text: "Qué haría en " + S.titulo }), el("ul", { class: "em-lista" }, l.map(function (x) { return el("li", { text: x }); }))]);
    }
    function nuestras() {
        var p = S.prueba; if (!p) return null;
        var r = p.relacion, t = r == null ? "Sin ventas por sucursal para comparar." : "Relación entre la nota y lo que vende cada una (" + p.con + " sucursales, 6 meses): " + (r >= 0.4 ? (r >= 0.6 ? "fuerte" : "media") + ". Es una buena señal, pero son pocas sucursales para asegurarlo: no uses la nota como pronóstico de ventas." : "débil. La ubicación sola no explica las ventas: también pesan el equipo, el local y los años abiertos. No uses la nota como pronóstico de ventas.");
        return el("section", { class: "op-card" }, [el("h2", { text: "La prueba con nuestras sucursales" }), el("p", { class: "op-muted", text: t }), el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, [el("th", { scope: "col", text: "Sucursal" }), el("th", { scope: "col", class: "is-n", text: "Nota" }), el("th", { scope: "col", class: "is-n", text: "Mejor que" })])]),
            el("tbody", {}, p.lista.map(function (x) { return el("tr", {}, [el("td", { text: x.n }), el("td", { class: "is-n", text: String(x.nota) }), el("td", { class: "is-n", text: x.mejorQue + " % de la ciudad" })]); }))])])]);
    }
    function resultado() {
        var R = $("ec-res"); if (!R || !S.A) return; R.textContent = ""; if (mapa) { mapa.remove(); mapa = null; capas = {}; }
        var redo = function (k) { return function (v) { S[k] = v; if (k === "modo") { calcular(); S.sel = S.top[0] || null; } resultado(); }; }, caja = el("div", { id: "ec-mapa", role: "region", "aria-label": "Mapa de " + S.titulo });
        var lug = el("input", { type: "text", placeholder: "Pegá el link de Google Maps o «-17.78, -63.18»", maxlength: "500", "aria-label": "Lugar para evaluar" });
        var f = el("form", { class: "ec-lugar", onsubmit: function (e) { e.preventDefault(); var p = coord(lug.value); if (!p) aviso("No entiendo esa ubicación. En Google Maps mantené apretado el punto, copiá los números («-17.78, -63.18») y pegalos acá.", "warn"); else punto(p[0], p[1]); } }, [lug, el("button", { type: "submit", class: "op-btn", text: "Evaluar este local" })]);
        var tilde = function (k, t) { var i = el("input", { type: "checkbox", onchange: function () { S.ver[k] = i.checked; pintarMapa(); } }); i.checked = S.ver[k]; return el("label", { class: "ec-tilde" }, [i, t]); };
        [conclusion(), chips(Object.keys(C.MODOS).map(function (k) { return [k, C.MODOS[k].n]; }), S.modo, redo("modo"), "Qué buscamos"),
            el("div", { class: "ec-cuerpo" }, [
                el("section", { class: "op-card ec-izq" }, [chips([["nota", "Dónde abrir"], ["gente", "Gente"], ["comercio", "Comercio"], ["cadenas", "Cadenas"]], S.capa, redo("capa"), "Mapa de calor"), caja,
                    el("div", { class: "ec-pie" }, [el("span", { class: "ec-escala" }, ["Menos", el("i"), "Más"]), tilde("propias", "Nuestras sucursales"), tilde("cadenas", "Cadenas grandes"), tilde("gimnasios", "Gimnasios")]), f]),
                el("section", { class: "op-card", id: "ec-ficha" }), el("section", { class: "op-card ec-diez" }, [el("h2", { text: "Las 10 mejores zonas" }), el("div", { id: "ec-lista" }), el("div", { class: "op-acc" }, [el("a", { class: "op-btn is-rojo", href: "gps.html?" + new URLSearchParams(Object.assign(window.CM_PAIS === "paraguay" ? { pais: "paraguay" } : {}, { p: S.hecho.p, c: S.hecho.c, r: S.hecho.r, m: S.modo })), text: "Recorrerlas con el GPS" })])])]),
            nuestras(),
            el("section", { class: "op-card" }, [el("h2", { text: "Antes de firmar un alquiler" }), el("ul", { class: "em-lista" }, ["Precio del alquiler y metros: el mapa no los sabe.", "Poder de compra del barrio: no hay un dato público por zona. Mirá qué cadenas hay al lado y a qué precio venden.", "Pasar un día de semana a las 7, 13 y 19 y contar cuánta gente entrena en los gimnasios de al lado.", "Estacionamiento, seguridad de noche, altura del techo y permiso municipal."].map(function (x) { return el("li", { text: x }); })),
                el("p", { class: "em-chico", text: "Población: WorldPop, estimación 2020 cada 100 m (CC BY 4.0). Comercios, cadenas y calles: © colaboradores de OpenStreetMap, al día de hoy. Ciudades: GeoNames (CC BY 4.0). Los comercios que nadie cargó en OpenStreetMap no aparecen." })])
        ].forEach(function (x) { if (x) R.appendChild(x); });
        mapa = LF.map(caja, { scrollWheelZoom: false }); LF.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap · WorldPop" }).addTo(mapa);
        var g = S.A.g; if (S.vista && S.vista.g === g) mapa.setView(S.vista.c, S.vista.z); else { var ver = S.top.concat(S.A.propias).map(function (p) { return [p.lat, p.lon]; }); mapa.fitBounds(ver.length ? ver : [[g.sur, g.o0], [g.n0, g.este]], { padding: [32, 32], maxZoom: 14 }); }
        mapa.on("moveend", function () { S.vista = { g: g, c: mapa.getCenter(), z: mapa.getZoom() }; }); mapa.on("click", function (e) { punto(e.latlng.lat, e.latlng.lng); });
        if (!S.sel) S.sel = S.top[0] || null; pintarMapa(); fichaVista(); listaVista(); setTimeout(function () { if (mapa) mapa.invalidateSize(); }, 200);
    }
    function coord(t) {
        t = String(t || ""); try { t = decodeURIComponent(t); } catch (e) {}
        var m = /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(t) || /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.exec(t) || /[?&](?:q|ll|query|destination|center)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(t) || /^\s*\(?(-?\d{1,2}\.\d+)\s*[,;]\s*(-?\d{1,3}\.\d+)\)?\s*$/.exec(t);
        return m ? [Number(m[1]), Number(m[2])] : null;
    }
    function elegirCiudad() {
        var pa = el("select", { onchange: function () { S.pais = pa.value; S.ciudad = 0; llenar(); } }), ci = el("select", { onchange: function () { S.ciudad = Number(ci.value); } });
        var ra = el("select", { onchange: function () { S.radio = Number(ra.value); } }, [[0, "Automático"], [6, "6 km"], [12, "12 km"], [20, "20 km (tarda más)"]].map(function (r) { return el("option", { value: r[0], text: r[1] }); }));
        Object.keys(LISTA.paises).sort(function (a, b) { return LISTA.paises[a].n.localeCompare(LISTA.paises[b].n, "es"); }).forEach(function (k) { if (LISTA.paises[k].c.length) pa.appendChild(el("option", { value: k, text: LISTA.paises[k].n })); });
        function llenar() { ci.textContent = ""; LISTA.paises[S.pais].c.forEach(function (c, i) { ci.appendChild(el("option", { value: i, text: c[0] + " · " + miles(c[3]) + " hab." })); }); ci.value = S.ciudad; }
        pa.value = S.pais; ra.value = S.radio; llenar();
        var campo = function (t, x) { return el("label", { class: "op-campo" }, [el("span", { text: t }), x]); };
        return el("form", { class: "op-card ec-elegir", onsubmit: function (e) { e.preventDefault(); analizar(); } }, [campo("País", pa), campo("Ciudad", ci), campo("Hasta dónde mirar", ra), el("button", { type: "submit", id: "ec-ir", class: "op-btn is-fuerte", text: "Analizar ciudad" })]);
    }
    /* La pestaña: devuelve su caja; al volver a entrar muestra lo último analizado. */
    function vista() {
        if (mapa) { mapa.remove(); mapa = null; capas = {}; }
        raiz = el("div", { class: "ec" }, [el("div", { id: "ec-elegir" }), el("p", { id: "ec-aviso", class: "op-msg", role: "status", "aria-live": "polite", hidden: "" }), el("div", { id: "ec-res" })]);
        (LISTA ? Promise.resolve() : fetch("ciudades-america.json?v=1").then(function (r) { if (!r.ok) throw new Error("respondió " + r.status); return r.json(); }).then(function (j) { LISTA = j; }))
            .then(function () { var c = $("ec-elegir"); if (!c) return; c.textContent = ""; c.appendChild(elegirCiudad()); if (S.A) resultado(); }).catch(function (e) { aviso("No se pudo cargar la lista de ciudades: " + e.message + ".", "bad"); });
        return raiz;
    }
    window.ESTUDIO_CIUDADES = { vista: vista, preparar: preparar, conCaja: conCaja, traer: traer, leaflet: leaflet, coord: coord, servidores: OSM };
})();
