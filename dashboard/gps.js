/* GPS de zonas · la pantalla (?pais=bolivia|paraguay, el mismo módulo). Cálculo en gps-logica.js; zonas, con el mismo estudio de «Dónde abrir».
   Tres partes: armar el recorrido, manejar (mapa que gira, voz y radio en vivo) y locales anotados.
   La ubicación se usa solo en el teléfono: no se manda a ningún lado, salvo la de un local cuando la persona lo guarda. */
(function () {
    "use strict";
    var L_ = window.GPS_LOGICA, C = window.CIUDADES_LOGICA, E = window.ESTUDIO_CIUDADES, B = window.GPS_LOCALES, PY = window.CM_PAIS === "paraguay", LF = null, LISTA = null;
    var q = new URLSearchParams(location.search), CLAVE = "cm_gps_" + (PY ? "paraguay" : "bolivia"), MON = PY ? "Gs" : "Bs";
    var S = { tab: "ruta", pais: q.get("p") || (PY ? "PY" : "BO"), ciudad: q.get("c") || "", radio: Number(q.get("r")) || 0, modo: q.get("m") || "equilibrado", A: null, top: [], zonas: [], largo: 1200, fijo: false, G: null, plan: null, pos: null, ocupado: false, locales: [], abierto: null };
    var N = null, mapaA = null;   // N: lo que pasa mientras se maneja
    function quitar(m) { m.stop(); setTimeout(function () { m.remove(); }, 400); }
    var $ = function (id) { return document.getElementById(id); };
    function el(t, a, h) {
        var e = document.createElement(t);
        Object.keys(a || {}).forEach(function (k) { var v = a[k]; if (v == null || v === false) return; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v); });
        (h || []).forEach(function (x) { if (x != null && x !== false) e.appendChild(typeof x === "string" ? document.createTextNode(x) : x); });
        return e;
    }
    var miles = function (n) { return Math.round(n).toLocaleString(PY ? "es-PY" : "es-BO"); };
    var dist = function (m) { return m < 950 ? Math.max(0, Math.round(m / 10) * 10) + " m" : (m / 1000).toFixed(1).replace(".", ",") + " km"; };
    function aviso(t, tipo) { var m = $("gp-estado"); m.textContent = t || ""; m.className = "op-msg" + (tipo ? " is-" + tipo : ""); }
    function nombre(z) { return z.barrio || (z.avenida ? z.avenida.n : "Zona sin nombre"); }
    function gmaps(z) { return "https://www.google.com/maps/dir/?api=1&destination=" + z.lat.toFixed(6) + "%2C" + z.lon.toFixed(6) + "&travelmode=driving"; }
    function boton(t, fn, cl) { return el("button", { type: "button", class: "op-btn" + (cl ? " " + cl : ""), text: t, onclick: fn }); }
    function campo(t, x) { return el("label", { class: "op-campo" }, [el("span", { text: t }), x]); }
    function opciones(l, v, fn) { var s = el("select", { onchange: function () { fn(s.value); } }, l.map(function (o) { return el("option", { value: o[0], text: o[1] }); })); s.value = String(v); return s; }

    /* ---------- memoria: si se cierra o se recarga, sigue donde estaba ---------- */
    function recordar(hechas) { try { localStorage.setItem(CLAVE, JSON.stringify({ pais: S.pais, ciudad: S.ciudad, radio: S.radio, modo: S.modo, largo: S.largo, zonas: S.zonas.filter(function (z) { return z.va; }).map(function (z) { return { lat: z.lat, lon: z.lon }; }), hechas: hechas || [], t: Date.now() })); } catch (e) {} }
    function memoria() { try { var m = JSON.parse(localStorage.getItem(CLAVE) || "null"); return m && Date.now() - m.t < 18 * 36e5 && m.zonas.length > m.hechas.length ? m : null; } catch (e) { return null; } }
    function olvidar() { try { localStorage.removeItem(CLAVE); } catch (e) {} }

    /* ---------- zonas ---------- */
    function laCiudad() { var l = LISTA.paises[S.pais].c; return l.filter(function (c) { return c[0] === S.ciudad; })[0] || l[0]; }
    function elRadio() { return S.radio || (laCiudad()[3] < 250000 ? 6 : 12); }
    function buscar() {
        if (S.ocupado) return Promise.resolve(); S.ocupado = true; S.A = S.G = S.plan = null; S.zonas = []; var c = laCiudad(); S.ciudad = c[0]; pintar();
        aviso("Buscando las mejores zonas de " + c[0] + "…");
        return Promise.all([E.preparar(c, elRadio(), true), E.leaflet()]).then(function (r) {
            LF = window.L; S.A = r[0]; S.nota = C.puntuar(S.A, S.modo); S.top = C.mejores(S.A, S.nota, 10); S.zonas = S.top.map(function (z, i) { return Object.assign(z, { va: true, num: i + 1 }); }); aviso("");
        }, function (e) { aviso("No se pudo preparar la ciudad: " + e.message + ". Probá de nuevo.", "bad"); throw e; }).then(function () { S.ocupado = false; pintar(); }, function () { S.ocupado = false; pintar(); });
    }
    function agregarPunto(t) {
        var p = E.coord(t); if (!p) { aviso("No entiendo esa ubicación. En Google Maps mantené apretado el punto, copiá los números y pegalos acá.", "warn"); return; }
        var f = C.ficha(S.A, S.nota, { lat: p[0], lon: p[1] }); if (!f) { aviso("Ese punto queda fuera de la ciudad elegida.", "warn"); return; }
        if (S.zonas.filter(function (z) { return z.va; }).length >= L_.MAX_ZONAS) { aviso("Entran hasta " + L_.MAX_ZONAS + " zonas por recorrido. Sacá alguna.", "warn"); return; }
        S.zonas.push(Object.assign(f, { va: true, num: S.zonas.length + 1, mia: true })); S.plan = null; aviso(""); pintar();
    }

    /* ---------- calles ---------- */
    function red() {
        var z = S.zonas.filter(function (x) { return x.va; }), m = 0.015, s = 90, o = 180, n = -90, e = -180; z.forEach(function (x) { s = Math.min(s, x.lat); n = Math.max(n, x.lat); o = Math.min(o, x.lon); e = Math.max(e, x.lon); });
        function cubre(b) { return b && b[0] <= s && b[1] <= o && b[2] >= n && b[3] >= e; }
        if (S.G && cubre(S.G.caja)) return Promise.resolve(S.G);
        return fetch("calles/indice.json").then(function (r) { return r.json(); }, function () { return { ciudades: [] }; }).then(function (I) {
            var x = I.ciudades.filter(function (k) { return cubre(k.b); })[0];
            if (x) return E.conCaja("calles_" + x.id + "_" + x.f, function () { return E.traer("calles/" + x.id + ".json?f=" + x.f, {}, 60000); }).then(function (b) { return JSON.parse(new TextDecoder().decode(b)); });
            /* Otra ciudad: se baja solo lo que rodea a las zonas elegidas. */
            var p = S.pos; if (p && p.lat > s - 0.05 && p.lat < n + 0.05 && p.lon > o - 0.05 && p.lon < e + 0.05) { s = Math.min(s, p.lat); n = Math.max(n, p.lat); o = Math.min(o, p.lon); e = Math.max(e, p.lon); }
            var b = [s - m, o - m, n + m, e + m], cuerpo = { method: "POST", body: new URLSearchParams({ data: L_.pedidoCalles(b[0], b[1], b[2], b[3]) }) };
            var va = function (i) { return E.traer(E.servidores[i % 2], cuerpo, 90000).then(function (a) { var j = JSON.parse(new TextDecoder().decode(a)); if (j.remark || !j.elements.length) throw new Error("incompleto"); return new TextEncoder().encode(JSON.stringify(L_.compactar(j, "", b))).buffer; }).catch(function (x) { if (i >= 3) throw new Error("el mapa de calles está ocupado"); return new Promise(function (ok) { setTimeout(ok, i === 1 ? 8000 : 0); }).then(function () { return va(i + 1); }); }); };
            return E.conCaja("calles_" + b.map(function (x) { return x.toFixed(3); }).join("_"), function () { return va(0); }).then(function (a) { return JSON.parse(new TextDecoder().decode(a)); });
        }).then(function (d) { S.G = L_.armarRed(d); return S.G; });
    }
    function ubicar() {
        return new Promise(function (ok) {
            if (!navigator.geolocation) return ok(null);
            navigator.geolocation.getCurrentPosition(function (p) { S.pos = { lat: p.coords.latitude, lon: p.coords.longitude, prec: p.coords.accuracy }; S.sinGps = ""; ok(S.pos); }, function (e) { S.sinGps = e.code === 1 ? "permiso" : "señal"; ok(null); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 });
        });
    }
    /* Puntos de la calle desde donde se sale. Si va andando, prefiere la calle que va en su sentido. */
    function salida(p) {
        var c = L_.cerca(S.G, p.lat, p.lon, 90); if (!c.length) c = L_.cerca(S.G, p.lat, p.lon, 400); if (!c.length) return null; var m = c[0].d;
        return c.filter(function (x) { return x.d < m + 25; }).slice(0, 8).map(function (x) { return { e: x.e, x: x.x, c: x.d / 3 + (p.rumbo != null && p.vel > 2.5 && Math.abs(L_.giro(p.rumbo, x.h)) > 100 ? 90 : 0) }; });
    }
    function trazar(zonas, p, fijo) {
        var z = zonas.map(function (x) { return { ref: x, t: L_.tramosDe(S.G, x, S.largo) }; }), sin = z.filter(function (x) { return !x.t.length; }); z = z.filter(function (x) { return x.t.length; }); if (!z.length) return null;
        var d = p ? salida(p) : null, pl = L_.planear(S.G, d, z, fijo); if (!pl) return null; var R = L_.ruta(S.G, pl, d); R.Z.forEach(function (q) { q.ref = z[q.z].ref; }); return { R: R, sin: sin.map(function (x) { return x.ref; }), desdeAca: !!d };
    }
    function armar() {
        var z = S.zonas.filter(function (x) { return x.va; }); if (!z.length) { aviso("Elegí al menos una zona.", "warn"); return Promise.resolve(false); } if (S.ocupado) return Promise.resolve(false);
        S.ocupado = true; aviso("Buscando tu ubicación y calculando el mejor recorrido…"); pintar();
        return ubicar().then(red).then(function () {
            var p = S.pos && !S.sinGps ? S.pos : null; S.plan = trazar(z, p, S.fijo); if (!S.plan && p) S.plan = trazar(z, null, S.fijo); if (!S.plan) throw new Error("no hay calles que unan esas zonas");
            S.orden = S.plan.R.Z.map(function (q) { return q.ref; }); recordar();
            aviso(S.sinGps === "permiso" ? "El teléfono no dio permiso de ubicación. Activala para este sitio y tocá «Armar recorrido» de nuevo." : S.sinGps ? "Todavía no hay señal de GPS. El recorrido arranca en la primera zona." : !S.plan.desdeAca ? "Estás fuera de la ciudad elegida: el recorrido arranca en la primera zona." : S.plan.sin.length ? "Sin calle cerca, quedan afuera: " + S.plan.sin.map(nombre).join(", ") + "." : "", S.sinGps || !S.plan.desdeAca ? "warn" : "");
            return true;
        }).catch(function (e) { aviso("No se pudo armar: " + e.message + ".", "bad"); return false; }).then(function (x) { S.ocupado = false; pintar(); return x; });
    }

    /* ---------- pantalla: armar ---------- */
    function pestanas() { var t = $("gp-tabs"); t.textContent = ""; [["ruta", "Recorrido"], ["locales", "Locales anotados" + (S.locales.length ? " (" + S.locales.length + ")" : "")]].forEach(function (x) { t.appendChild(el("button", { type: "button", role: "tab", "aria-selected": S.tab === x[0] ? "true" : "false", class: S.tab === x[0] ? "is-on" : "", text: x[1], onclick: function () { S.tab = x[0]; pintar(); if (x[0] === "locales") traerLocales(); } })); }); }
    function pintar() {
        pestanas(); if (mapaA) { quitar(mapaA); mapaA = null; } var v = $("gp-vista"); v.textContent = ""; if (!LISTA) return;
        (S.tab === "locales" ? vLocales() : vRuta()).forEach(function (x) { if (x) v.appendChild(x); }); if (S.tab === "ruta" && S.A) mapaArmar();
    }
    function vRuta() {
        var m = !N && !S.A ? memoria() : null, l = LISTA.paises, ps = Object.keys(l).filter(function (k) { return l[k].c.length; }).sort(function (a, b) { return l[a].n.localeCompare(l[b].n, "es"); });
        var f = el("form", { class: "op-card gp-ciudad", onsubmit: function (e) { e.preventDefault(); buscar(); } }, [
            campo("País", opciones(ps.map(function (k) { return [k, l[k].n]; }), S.pais, function (v) { S.pais = v; S.ciudad = ""; S.A = S.plan = null; pintar(); })),
            campo("Ciudad", opciones(l[S.pais].c.map(function (c) { return [c[0], c[0]]; }), laCiudad()[0], function (v) { S.ciudad = v; S.A = S.plan = null; pintar(); })),
            campo("Qué buscamos", opciones(Object.keys(C.MODOS).map(function (k) { return [k, C.MODOS[k].n]; }), S.modo, function (v) { S.modo = v; S.A = S.plan = null; pintar(); })),
            el("button", { type: "submit", class: "op-btn" + (S.A ? "" : " is-rojo"), disabled: S.ocupado, text: S.ocupado && !S.A ? "Buscando…" : "Buscar zonas" })]);
        var sigue = m ? el("section", { class: "op-card is-rojo" }, [el("h2", { text: "Tenés un recorrido sin terminar" }), el("p", { class: "op-muted", text: m.ciudad + " · te faltan " + (m.zonas.length - m.hechas.length) + " de " + m.zonas.length + " zonas." }), el("div", { class: "op-acc" }, [boton("Seguir", function () { seguir(m); }, "is-rojo"), boton("Descartar", function () { olvidar(); pintar(); })])]) : null;
        if (!S.A) return [sigue, f];
        var van = S.zonas.filter(function (z) { return z.va; }), R = S.plan && S.plan.R, lista = R ? S.orden.concat(S.zonas.filter(function (z) { return S.orden.indexOf(z) < 0; })) : S.zonas;
        var pega = el("input", { type: "text", maxlength: "500", placeholder: "Link de Google Maps o «-17.38, -66.16»", "aria-label": "Agregar un lugar" });
        return [f, el("div", { class: "gp-cuerpo" }, [
            el("section", { class: "op-card gp-izq" }, [el("div", { id: "gp-mapa", role: "region", "aria-label": "Mapa del recorrido" }),
                R ? el("p", { class: "gp-total" }, [el("strong", { text: dist(R.total) }), el("span", { text: "unos " + Math.round(R.s / 60) + " minutos manejando, sin contar tráfico ni paradas" })]) : null,
                el("div", { class: "op-acc gp-arranque" }, R ? [boton("Arrancar", function () { arrancar(false); }, "is-rojo gp-grande"), boton("Probar sin moverte", function () { arrancar(true); }), boton("Calcular de nuevo", armar), S.plan.desdeAca ? null : el("a", { class: "op-btn", target: "_blank", rel: "noopener", href: gmaps(S.orden[0]), text: "Ir a la primera con Google Maps" })] : [boton(S.ocupado ? "Calculando…" : "Armar recorrido", armar, "is-rojo gp-grande")])]),
            el("section", { class: "op-card" }, [el("h2", { text: R ? "En este orden" : "Zonas para recorrer (" + van.length + ")" }), el("div", { class: "gp-lista" }, lista.map(function (z, i) {
                var t = el("input", { type: "checkbox", "aria-label": "Recorrer " + nombre(z), onchange: function () { if (t.checked && S.zonas.filter(function (x) { return x.va; }).length >= L_.MAX_ZONAS) { t.checked = false; aviso("Entran hasta " + L_.MAX_ZONAS + " zonas por recorrido.", "warn"); return; } z.va = t.checked; S.plan = null; pintar(); } }); t.checked = z.va;
                return el("label", { class: "gp-zona" + (z.va ? "" : " is-no") }, [t, el("span", {}, [el("b", { text: (R && z.va && S.orden.indexOf(z) >= 0 ? i + 1 + ". " : "") + nombre(z) }), el("small", { text: (z.avenida ? z.avenida.n + " · " : "") + miles(z.gente) + " personas · " + (z.gimnasios.length || "ningún") + (z.gimnasios.length === 1 ? " gimnasio" : z.gimnasios.length ? " gimnasios" : " gimnasio") })]), el("strong", { text: String(z.nota) })]);
            })),
                el("form", { class: "gp-pega", onsubmit: function (e) { e.preventDefault(); agregarPunto(pega.value); } }, [pega, el("button", { type: "submit", class: "op-btn", text: "Agregar" })]),
                el("div", { class: "gp-opc" }, [campo("Cuánto recorrer de cada avenida", opciones([[0, "Solo llegar al punto"], [1200, "1,2 km"], [2000, "2 km"], [3000, "3 km"]], S.largo, function (v) { S.largo = Number(v); S.plan = null; pintar(); })), campo("Orden", opciones([["", "El más corto"], ["1", "El de la lista"]], S.fijo ? "1" : "", function (v) { S.fijo = !!v; S.plan = null; pintar(); }))])])]),
            el("p", { class: "op-muted", text: "Calles y comercios: © colaboradores de OpenStreetMap" + (S.G && S.G.fecha ? ", al " + S.G.fecha.split("-").reverse().join("/") : "") + ". Gente: WorldPop, estimación 2020. Sin tráfico en vivo: si hay una calle cortada, seguí manejando y el GPS rehace el camino. Siempre mandan los carteles." })];
    }
    var ROJO = "#E30613";
    function numero(n, cl) { return LF.divIcon({ className: "gp-pin" + (cl ? " " + cl : ""), html: "<b>" + n + "</b>", iconSize: [28, 28], iconAnchor: [14, 14] }); }
    function capaMapa(m) { LF.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap · WorldPop", className: "gp-calles" }).addTo(m); }
    function dibujarRuta(m, R) {
        var g = LF.layerGroup().addTo(m), li = function (a, b, c, w, o) { LF.polyline(L_.parte(R, a, b), { color: c, weight: w, opacity: o || 1, interactive: false, lineJoin: "round" }).addTo(g); };
        li(0, R.total, "#FFFFFF", 9); li(0, R.total, "#1E6FD9", 6); R.Z.forEach(function (z) { if (z.b - z.a > 5) { li(z.a, z.b, "#FFFFFF", 11); li(z.a, z.b, ROJO, 8); } }); return g;
    }
    function mapaArmar() {
        mapaA = LF.map($("gp-mapa"), { scrollWheelZoom: false }).setView([S.A.g.lat, S.A.g.lon], 12); capaMapa(mapaA); var pts = S.zonas.filter(function (z) { return z.va; }).map(function (z) { return [z.lat, z.lon]; });
        if (S.plan) { dibujarRuta(mapaA, S.plan.R); S.orden.forEach(function (z, i) { LF.marker([z.lat, z.lon], { icon: numero(i + 1), title: nombre(z) }).addTo(mapaA); }); if (S.plan.desdeAca && S.pos) { LF.circleMarker([S.pos.lat, S.pos.lon], { radius: 8, color: "#FFFFFF", weight: 3, fillColor: "#1E6FD9", fillOpacity: 1 }).bindTooltip("Estás acá").addTo(mapaA); pts.push([S.pos.lat, S.pos.lon]); } }
        else S.zonas.forEach(function (z) { if (z.va) LF.marker([z.lat, z.lon], { icon: numero(z.num), title: nombre(z) }).addTo(mapaA); });
        if (pts.length) mapaA.fitBounds(pts, { padding: [32, 32], maxZoom: 15 }); setTimeout(function () { if (mapaA) mapaA.invalidateSize(); }, 150);
    }
    function seguir(m) {
        S.pais = m.pais; S.ciudad = m.ciudad; S.radio = m.radio; S.modo = m.modo; S.largo = m.largo;
        buscar().then(function () {
            if (!S.A) return; var igual = function (a, b) { return Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lon - b.lon) < 1e-5; };
            m.zonas.forEach(function (p) { if (!S.zonas.some(function (z) { return igual(z, p); })) { var f = C.ficha(S.A, S.nota, p); if (f) S.zonas.push(Object.assign(f, { num: S.zonas.length + 1, mia: true })); } });
            S.zonas.forEach(function (z) { z.va = m.zonas.some(function (p) { return igual(z, p); }) && !m.hechas.some(function (p) { return igual(z, p); }); }); return armar();
        });
    }

    /* ---------- manejando ---------- */
    function flecha(x) {
        var t = x.t, r = { izq: -90, der: 90, "leve-izq": -35, "leve-der": 35, u: 180 }[t], d;
        if (t === "fin") d = '<path d="M14 44V6h22l-5 8 5 8H14"/>'; else if (t === "rotonda") { var a = (x.recto ? 0 : x.g) * Math.PI / 180, cx = 24, cy = 22; d = '<circle cx="24" cy="22" r="9"/><path d="M24 46V31"/><path d="M' + (cx + 9 * Math.sin(a)).toFixed(1) + " " + (cy - 9 * Math.cos(a)).toFixed(1) + "L" + (cx + 20 * Math.sin(a)).toFixed(1) + " " + (cy - 20 * Math.cos(a)).toFixed(1) + '"/>'; }
        else if (t === "u") d = '<path d="M34 44V18a10 10 0 0 0-20 0v16"/><path d="M6 27l8 9 8-9"/>'; else if (Math.abs(r) === 90) d = '<g' + (r < 0 ? ' transform="matrix(-1 0 0 1 48 0)"' : "") + '><path d="M14 44V24a6 6 0 0 1 6-6h20"/><path d="M31 8l10 10-10 10"/></g>'; else if (r) d = '<g' + (r < 0 ? ' transform="matrix(-1 0 0 1 48 0)"' : "") + '><path d="M18 44V28l16-16"/><path d="M22 10h13v13"/></g>'; else d = '<path d="M24 44V6"/><path d="M13 17 24 6l11 11"/>';
        return '<svg viewBox="0 0 48 48" aria-hidden="true">' + d + "</svg>";
    }
    function hablar(t) {
        if (!N || N.mudo || !t) return;
        try {
            if (window.CMApp && typeof CMApp.hablar === "function") { CMApp.hablar(t); return; }
            if (!window.speechSynthesis) return; var u = new SpeechSynthesisUtterance(t), v = speechSynthesis.getVoices(), es = v.filter(function (x) { return /^es[-_](419|MX|US|AR|BO|PY)/i.test(x.lang); })[0] || v.filter(function (x) { return /^es/i.test(x.lang); })[0]; u.lang = es ? es.lang : "es-MX"; if (es) u.voice = es; u.rate = 1.02;
            if (/^Ahora/.test(t)) speechSynthesis.cancel(); speechSynthesis.speak(u);
        } catch (e) {}
    }
    function pantallaPrendida() { if (!navigator.wakeLock || !N) return; navigator.wakeLock.request("screen").then(function (w) { if (!N) { w.release(); return; } N.luz = w; }, function () {}); }
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && N) pantallaPrendida(); });
    function arrancar(prueba) {
        if (!S.plan) return; if (mapaA) { quitar(mapaA); mapaA = null; }
        N = { prueba: prueba, zonas: S.orden.slice(), hechas: [], total: S.orden.length, mudo: false, sigue: true, norte: false, radioM: 600, t0: Date.now(), km: 0, ult: null, giro: 0, rehizo: 0, p: null, anotados: 0 };
        usar(S.plan.R); montar(); pantallaPrendida(); try { history.pushState({ gps: 1 }, ""); } catch (e) {} try { var x = document.documentElement; if (!prueba && x.requestFullscreen && window.innerWidth < 1100) x.requestFullscreen().catch(function () {}); } catch (e) {}
        hablar("Arrancamos. Son " + N.total + (N.total === 1 ? " zona" : " zonas") + ", " + L_.decir(S.plan.R.total) + ".");
        if (prueba) simular(); else if (!navigator.geolocation) cartel("Este teléfono no da la ubicación."); else { N.esp = setTimeout(function () { if (N && !N.p) cartel("Buscando señal de GPS… Ponete a cielo abierto."); }, 5000); N.reloj = navigator.geolocation.watchPosition(function (p) { var c = p.coords; llegaPos({ lat: c.latitude, lon: c.longitude, prec: c.accuracy, vel: c.speed, rumbo: c.heading, t: p.timestamp }); }, function (e) { cartel(e.code === 1 ? "El teléfono no dio permiso de ubicación. Activala para este sitio y volvé a arrancar." : "Sin señal de GPS. Sigo buscando…"); }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }); }
    }
    function usar(R) { N.R = R; N.V = L_.nuevoViaje(R); if (N.mapa) { if (N.cRuta) N.mapa.removeLayer(N.cRuta); N.cRuta = dibujarRuta(N.mapa, R); pines(); } }
    function pines() { if (N.cPin) N.mapa.removeLayer(N.cPin); N.cPin = LF.layerGroup(N.R.Z.map(function (z, i) { return LF.marker([z.ref.lat, z.ref.lon], { icon: numero(N.hechas.length + i + 1), interactive: false, zIndexOffset: 500 }); })).addTo(N.mapa); }
    function montar() {
        var n = $("gp-nav"), b = function (id, t, et, fn) { return el("button", { type: "button", id: id, class: "gp-b", "aria-label": et, title: et, onclick: fn, text: t }); }; n.textContent = ""; n.hidden = false; document.documentElement.classList.add("gp-manejando");
        [el("div", { id: "gp-giro" }, [el("div", { id: "gp-vivo" })]), el("div", { id: "gp-auto", "aria-hidden": "true" }),
            el("div", { id: "gp-arriba" }, [el("div", { id: "gp-man" }, [el("span", { id: "gp-fl" }), el("span", { class: "gp-man-t" }, [el("strong", { id: "gp-m" }), el("span", { id: "gp-t" })])]), el("div", { id: "gp-zn" }), el("div", { class: "gp-fila" }, [el("p", { id: "gp-cartel", role: "alert", hidden: true }),
            el("div", { class: "gp-lado" }, [b("gp-voz", "Voz", "Apagar la voz", function () { N.mudo = !N.mudo; if (N.mudo && window.speechSynthesis) speechSynthesis.cancel(); this.classList.toggle("is-off", N.mudo); this.textContent = N.mudo ? "Sin voz" : "Voz"; }), b("gp-nor", "Norte", "Dejar el norte arriba o girar el mapa", function () { N.norte = !N.norte; this.classList.toggle("is-on", N.norte); camara(true); }), b("gp-todo", "Ver todo", "Ver el recorrido completo", function () { libre(); N.mapa.fitBounds(L_.parte(N.R, N.V.m, N.R.total), { padding: [48, 48] }); })])])]),
            el("button", { type: "button", id: "gp-centrar", hidden: true, text: "Volver a mi posición", onclick: function () { N.sigue = true; camara(true); } }),
            el("div", { id: "gp-abajo" }, [el("div", { id: "gp-rad" }), el("div", { class: "gp-acc" }, [el("button", { type: "button", id: "gp-anotar", class: "op-btn is-rojo", text: "Anotar local", onclick: anotar }), el("button", { type: "button", class: "op-btn", text: "Saltear zona", onclick: saltear }), el("button", { type: "button", class: "op-btn", text: "Terminar", onclick: function () { preguntar("¿Terminar el recorrido?", "Terminar", function () { terminar(false); }); } })])])].forEach(function (x) { n.appendChild(x); });
        tamano(); N.mapa = LF.map($("gp-vivo"), { zoomControl: false, attributionControl: false, zoomSnap: 0, keyboard: false, maxZoom: 19 }); capaMapa(N.mapa); n.appendChild(el("span", { class: "gp-atri", text: "© OpenStreetMap" }));
        N.mapa.setView([N.R.la[0], N.R.lo[0]], 16); usar(N.R);
        N.cCosas = LF.layerGroup(S.A.L.gimnasios.map(function (g) { return LF.circleMarker([g.lat, g.lon], { radius: 6, color: "#1A1D21", weight: 2, fillColor: "#FFFFFF", fillOpacity: 1, interactive: false }); }).concat(S.A.L.cadenas.filter(function (g) { return g.p >= 0.8; }).map(function (g) { return LF.circleMarker([g.lat, g.lon], { radius: 4, color: "#FFFFFF", weight: 1.5, fillColor: "#1A1D21", fillOpacity: 1, interactive: false }); })));
N.cRad = LF.layerGroup(); N.cAnot = LF.layerGroup();
        N.auto = LF.marker([0, 0], { icon: LF.divIcon({ className: "gp-autom", html: AUTO, iconSize: [44, 44], iconAnchor: [22, 22] }), interactive: false, zIndexOffset: 2000, opacity: 0 }).addTo(N.mapa); $("gp-auto").innerHTML = AUTO;
        ["pointerdown", "wheel"].forEach(function (k) { $("gp-giro").addEventListener(k, function () { if (N && N.sigue) libre(); }, { passive: true }); });
        tablero({ m: 0, man: N.R.M[0], falta: N.R.M[0].m, zona: null, fuera: 0 }); pintarRadio(); zonaViva(null, null); camara(true);
    }
    var AUTO = '<svg viewBox="0 0 44 44"><path d="M22 4 36 38 22 30 8 38Z" fill="#1E6FD9" stroke="#FFFFFF" stroke-width="3" stroke-linejoin="round"/></svg>';
    /* El mapa va en un cuadrado más grande que la pantalla para que al girar no queden esquinas vacías. El auto queda fijo, abajo del centro. */
    function tamano() {
        if (!N) return; var g = $("gp-giro"), w = window.innerWidth, h = window.innerHeight, apa = w > h && h < 620; N.cx = apa ? w * 0.66 : w / 2; N.cy = h * (apa ? 0.66 : 0.56);
        if (N.sigue) { var D = Math.ceil(2 * Math.hypot(Math.max(N.cx, w - N.cx), Math.max(N.cy, h - N.cy))); g.style.width = g.style.height = D + "px"; g.style.left = N.cx - D / 2 + "px"; g.style.top = N.cy - D / 2 + "px"; } else { g.style.width = w + "px"; g.style.height = h + "px"; g.style.left = g.style.top = "0"; }
        var a = $("gp-auto"); a.style.left = N.cx + "px"; a.style.top = N.cy + "px"; if (N.mapa) N.mapa.invalidateSize({ pan: false });
    }
    window.addEventListener("resize", function () { if (N) { tamano(); camara(true); } });
    function libre() { N.sigue = false; tamano(); camara(true); }
    function camara(ya) {
        if (!N || !N.mapa) return; var g = $("gp-giro"), o = N.o, lat = o ? o.lat : N.R.la[0], lon = o ? o.lon : N.R.lo[0], h = N.h || 0;
        var gira = N.sigue && !N.norte ? -h : 0; N.giro += L_.giro(N.giro, gira); g.style.transform = "rotate(" + N.giro + "deg)"; g.style.setProperty("--contra", -N.giro + "deg"); g.classList.toggle("is-libre", !N.sigue);
        $("gp-centrar").hidden = N.sigue; $("gp-auto").hidden = !N.sigue; $("gp-auto").style.transform = "translate(-50%,-50%) rotate(" + (N.norte ? h : 0) + "deg)"; N.auto.setOpacity(N.sigue || !o ? 0 : 1); N.auto.setLatLng([lat, lon]); var ic = N.auto.getElement(); if (ic && ic.firstChild) ic.firstChild.style.transform = "rotate(" + h + "deg)";
        ["dragging", "touchZoom", "doubleClickZoom", "scrollWheelZoom"].forEach(function (k) { if (N.mapa[k]) N.mapa[k][N.sigue ? "disable" : "enable"](); });
        if (ya) { var t = N.sigue !== N._sig; N._sig = N.sigue; if (t) tamano(); } if (!N.sigue) return;
        var v = o ? o.vel || 0 : 0, z = o && o.falta < 130 ? 17.6 : v > 17 ? 15.4 : v > 10 ? 16.2 : 16.8; if (N.viva && N.radioM === 1500) z = 15; if (N.z && Math.abs(z - N.z) < 0.5 && !ya) z = N.z;
        /* Salto grande (volvió de otra app, salió de un túnel): se ubica de una, sin animación. */
        var ce = N.mapa.getCenter(); if (L_.metros(ce.lat, ce.lng, lat, lon) > 250) { N.mapa.stop(); ya = true; }
        if (ya || z !== N.z) { N.z = z; N.mapa.setView([lat, lon], z, { animate: !ya }); } else N.mapa.panTo([lat, lon], { animate: true, duration: N.paso || 1, easeLinearity: 1, noMoveStart: true });
    }
    function cartel(t) { var c = $("gp-cartel"); if (!c) return; c.textContent = t || ""; c.hidden = !t; }
    function llegaPos(p) {
        if (!N) return; var u = N.p, dt = u ? Math.max(0.2, (p.t - u.t) / 1000) : 1; if (u && p.t <= u.t) return; if (p.prec > 120 && u) { cartel("Señal de GPS débil."); return; }
        if (N.esp) { clearTimeout(N.esp); N.esp = null; } cartel(N.lejos); var d = u ? L_.metros(u.lat, u.lon, p.lat, p.lon) : 0;
        if (p.vel == null || isNaN(p.vel)) p.vel = u ? (d > Math.max(6, p.prec * 0.3) || d / dt > 3 ? d / dt : 0) : 0; if (p.rumbo == null || isNaN(p.rumbo) || p.vel < 1.5) p.rumbo = p.vel > 2 && d > 8 ? L_.rumbo(u.lat, u.lon, p.lat, p.lon) : p.vel >= 1.5 && u ? u.rumbo : null;
        if (u && p.vel > 1) N.km += d; N.p = p; S.pos = p; N.paso = Math.min(1.5, dt);
        var o = L_.avanzar(N.V, p); o.vel = p.vel; N.o = o; if (o.h != null) N.h = o.h;
        o.sale.forEach(function (z) { hecha(z.ref); }); zonaViva(p, o);
        o.voz.forEach(hablar); tablero(o); camara(false);
        if (!N.ult || L_.metros(N.ult.lat, N.ult.lon, p.lat, p.lon) > 40) { N.ult = p; pintarRadio(); }
        if (N.V.listo) { N.R.Z.forEach(function (z) { hecha(z.ref); }); terminar(true); return; }
        if (o.fuera >= 3 && (p.vel > 1.5 || !N.rehizo) && Date.now() - N.rehizo > (N.fallo ? 15000 : 7000)) rehacer();
    }
    function faltan() { return N.zonas.filter(function (z) { return N.hechas.indexOf(z) < 0; }); }
    function hecha(z) { if (N.hechas.indexOf(z) < 0) N.hechas.push(z); if (!N.prueba) recordar(N.hechas.map(function (x) { return { lat: x.lat, lon: x.lon }; })); }
    /* Se salió de la ruta: camino nuevo desde donde está, con las zonas que faltan en el mismo orden. Si ya recorrió casi toda la avenida, esa zona queda hecha. */
    function rehacer(libreOrden) {
        N.rehizo = Date.now(); var z = N.R.Z.filter(function (x) { return x.entro && !x.salio; })[0]; if (z && z.b > z.a && (N.V.m - z.a) / (z.b - z.a) > 0.6) hecha(z.ref);
        var f = faltan(); if (!f.length) { terminar(true); return; } var t = trazar(f, N.p, !libreOrden); N.fallo = !t || !t.desdeAca; if (!t) { cartel("No encuentro camino desde acá."); return; }
        if (!t.desdeAca) { var k = L_.metros(N.p.lat, N.p.lon, f[0].lat, f[0].lon); N.lejos = "Estás a " + dist(k) + " de la próxima zona, fuera de las calles cargadas. El camino aparece cuando te acerques."; cartel(N.lejos); tablero(N.o); return; }
        if (N.lejos) { N.lejos = ""; cartel(""); }
        if (libreOrden) { N.zonas = N.hechas.concat(t.R.Z.map(function (x) { return x.ref; })); } usar(t.R); hablar("Nuevo camino."); var o = L_.avanzar(N.V, N.p); o.vel = N.p.vel; N.o = o; o.voz.forEach(hablar); tablero(o);
    }
    function saltear() {
        var z = (N.o && N.o.zona) || N.R.Z.filter(function (x) { return !x.salio; })[0]; if (!z) return;
        preguntar("¿Saltear " + nombre(z.ref) + "?", "Saltear", function () { hecha(z.ref); if (!faltan().length) { terminar(true); return; } if (N.p) rehacer(); else { var t = trazar(faltan(), null, true); if (t) { usar(t.R); tablero({ m: 0, man: t.R.M[0], falta: t.R.M[0].m, zona: null, fuera: 0 }); } } });
    }
    function tablero(o) {
        var pr = N.R.Z.filter(function (z) { return !z.salio; })[0], z = o.zona || pr; $("gp-man").classList.toggle("is-fuera", o.fuera >= 3 && !N.lejos);
        if (N.lejos) { var f = faltan()[0], k = L_.metros(N.p.lat, N.p.lon, f.lat, f.lon); $("gp-fl").innerHTML = flecha({ t: "recto" }); $("gp-m").textContent = dist(k); $("gp-t").textContent = "En línea recta hasta " + nombre(f); $("gp-zn").textContent = ""; return; }
        if (o.fuera >= 3) { $("gp-fl").innerHTML = flecha({ t: "recto" }); $("gp-m").textContent = "Rehaciendo"; $("gp-t").textContent = "Seguí con cuidado, busco otro camino"; }
        else { var lejos = o.falta > 1200; $("gp-fl").innerHTML = flecha(lejos ? { t: "recto" } : o.man); $("gp-m").textContent = dist(o.falta); var t = lejos ? "Seguí derecho" : L_.texto(o.man); $("gp-t").textContent = t.charAt(0).toUpperCase() + t.slice(1); }
        var c = $("gp-zn"); c.textContent = ""; if (!z) return; var i = N.zonas.indexOf(z.ref) + 1, v = N.p ? Math.round((N.p.vel || 0) * 3.6) : 0;
        c.classList.toggle("is-en", !!o.zona); [el("b", { text: o.zona ? "Zona " + i + " de " + N.total + " · quedan " + dist(z.b - o.m) : "A la zona " + i + " de " + N.total + ": " + dist(Math.max(0, z.a - o.m)) }), el("span", { text: (z.n || nombre(z.ref)) + " · nota " + z.ref.nota }), el("em", { text: v + " km/h" })].forEach(function (x) { c.appendChild(x); });
    }
    /* El radio sale solo adentro de una zona viable (600 m de su punto, o sobre la avenida que se recorre). Entre zonas, la pantalla queda limpia. */
    function zonaViva(p, o) {
        var z = null, d = 1e9; if (p) N.zonas.forEach(function (q) { var k = L_.metros(q.lat, q.lon, p.lat, p.lon); if (k < (q === N.viva ? 700 : 600) && k < d) { d = k; z = q; } }); if (o && o.zona && o.fuera < 3) z = o.zona.ref;
        if (z === N.viva) return; N.viva = z; $("gp-nav").classList.toggle("en-zona", !!z); [N.cCosas, N.cRad, N.cAnot].forEach(function (c) { if (z) c.addTo(N.mapa); else N.mapa.removeLayer(c); });
        pintarRadio(); if (!z) return; N.avisadas = N.avisadas || []; if (N.avisadas.indexOf(z) >= 0) return; N.avisadas.push(z); try { if (navigator.vibrate) navigator.vibrate(200); } catch (e) {}
        hablar("Entraste a la zona " + (N.zonas.indexOf(z) + 1) + ". " + (z.avenida ? z.avenida.n : nombre(z)) + ". Nota " + z.nota + ". Viven " + miles(z.gente) + " personas cerca y " + (z.gimnasios.length ? "hay " + z.gimnasios.length + (z.gimnasios.length === 1 ? " gimnasio." : " gimnasios.") : "no hay gimnasios registrados.") + " Buscá locales y anotalos.");
    }
    function pintarRadio() {
        var c = $("gp-rad"), z = N.viva; c.textContent = ""; N.cRad.clearLayers(); N.cAnot.clearLayers(); if (!z) { N.r = null; return; }
        var p = N.p || z, r = L_.radio(C, S.A, z.lat, z.lon, N.radioM), i = C.celdaDe(S.A.g, p.lat, p.lon), nota = i >= 0 ? Math.round(S.nota[i]) : 0, hay = S.locales.concat(N.mios || []).filter(function (x) { return L_.metros(x.lat, x.lon, z.lat, z.lon) < N.radioM; }); N.r = r;
        LF.circle([z.lat, z.lon], { radius: N.radioM, color: ROJO, weight: 4, fillColor: ROJO, fillOpacity: 0.07, interactive: false }).addTo(N.cRad);
        hay.forEach(function (x) { LF.circleMarker([x.lat, x.lon], { radius: 9, color: "#FFFFFF", weight: 3, fillColor: "#1E7F4F", fillOpacity: 1, interactive: false }).addTo(N.cAnot); });
        c.appendChild(el("div", { class: "gp-rs", role: "group", "aria-label": "Radio" }, [[600, "600 m"], [1500, "1,5 km"]].map(function (x) { return el("button", { type: "button", class: N.radioM === x[0] ? "is-on" : "", "aria-pressed": N.radioM === x[0] ? "true" : "false", text: x[1], onclick: function () { N.radioM = x[0]; pintarRadio(); camara(true); } }); })));
        if (!r) return; c.appendChild(el("button", { type: "button", class: "gp-cifras", "aria-label": "Ver qué hay en el radio", onclick: verRadio }, [[miles(r.gente), "personas"], [r.cadenas.length, r.cadenas.length === 1 ? "cadena" : "cadenas"], [r.gimnasios.length, r.gimnasios.length === 1 ? "gimnasio" : "gimnasios"], [nota || "—", "nota acá"]].map(function (x) { return el("span", {}, [el("strong", { text: String(x[0]) }), el("small", { text: x[1] })]); })));
        $("gp-anotar").textContent = "Anotar local" + (hay.length ? " (" + hay.length + ")" : "");
    }
    function verRadio() {
        var r = N.r, li = function (t, l, f) { return [el("h3", { text: t }), l.length ? el("ul", { class: "gp-ul" }, l.slice(0, 15).map(function (x) { return el("li", {}, [el("span", { text: f(x) }), el("b", { text: dist(x.m) })]); })) : el("p", { class: "op-muted", text: "Ninguno registrado en el mapa." })]; };
        hoja("A " + (N.radioM === 600 ? "600 metros" : "1,5 km") + " del centro de la zona", [el("p", { class: "op-muted", text: "Viven unas " + miles(r.gente) + " personas." + (r.propia && r.propia.m < 5000 ? " Nuestra sucursal " + r.propia.n + " está a " + dist(r.propia.m) + "." : "") })].concat(li("Gimnasios", r.gimnasios, function (x) { return x.n; }), li("Cadenas grandes", r.cadenas, function (x) { return x.n + (x.tipo ? " · " + x.tipo.toLowerCase() : ""); })));
    }
    /* Prueba: recorre la ruta sola, a 4 veces la velocidad normal. */
    function simular() {
        var m = 0, t = Date.now(); cartel(""); N.sim = setInterval(function () { if (!N || N.pausa) return; var R = N.R, z = R.Z.some(function (q) { return m >= q.a && m < q.b; }), v = z ? 9 : 13; if (N._R !== R) { N._R = R; m = N.V.m; } m = Math.min(R.total, m + v * 2); t += 1000; var a = L_.parte(R, m, m)[0], b = L_.parte(R, Math.min(R.total - 1, m + 6), R.total)[0], h = L_.metros(a[0], a[1], b[0], b[1]) > 1 ? L_.rumbo(a[0], a[1], b[0], b[1]) : N.h; llegaPos({ lat: a[0], lon: a[1], prec: 8, vel: v, rumbo: h, t: t }); if (N) N.paso = 0.5; }, 500);
    }
    function terminar(completo) {
        var x = N; if (!x) return; N = null; if (history.state && history.state.gps) history.back(); if (x.reloj != null) navigator.geolocation.clearWatch(x.reloj); clearInterval(x.sim); clearTimeout(x.esp); if (x.luz) x.luz.release().catch(function () {}); if (x.mapa) quitar(x.mapa); if (window.speechSynthesis && !completo) speechSynthesis.cancel();
        try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {} $("gp-nav").hidden = true; $("gp-nav").textContent = ""; cerrarHoja(); document.documentElement.classList.remove("gp-manejando");
        if (!x.prueba) { if (completo) olvidar(); S.zonas.forEach(function (z) { if (x.hechas.indexOf(z) >= 0) z.va = false; }); } S.plan = null; pintar(); window.scrollTo(0, 0);
        aviso((completo ? "Recorrido terminado: " : "Recorrido cortado: ") + x.hechas.length + " de " + x.total + " zonas" + (x.prueba ? " (era una prueba)." : ", " + dist(x.km) + " y " + (Math.round((Date.now() - x.t0) / 60000) > 1 ? Math.round((Date.now() - x.t0) / 60000) + " minutos." : "un minuto.") + (x.anotados ? " Anotaste " + x.anotados + (x.anotados === 1 ? " local." : " locales.") : "")), completo ? "ok" : "");
    }

    /* ---------- hoja de abajo ---------- */
    var antes = null;
    function hoja(t, h, alCerrar) { var c = $("gp-hoja"); antes = document.activeElement; c.textContent = ""; c.hidden = false; var x = el("button", { type: "button", class: "gp-x", "aria-label": "Cerrar", text: "✕", onclick: cerrarHoja }); c.appendChild(el("div", { class: "gp-hoja-in", role: "dialog", "aria-modal": "true", "aria-label": t }, [el("div", { class: "gp-hoja-t" }, [el("h2", { text: t }), x])].concat(h))); c.cerrar = alCerrar; x.focus(); if (N) N.pausa = true; }
    function cerrarHoja() { var c = $("gp-hoja"); if (c.hidden) return; c.hidden = true; c.textContent = ""; var f = c.cerrar; c.cerrar = null; if (N) N.pausa = false; if (f) f(); if (antes && antes.isConnected) antes.focus(); }
    $("gp-hoja").addEventListener("click", function (e) { if (e.target === this) cerrarHoja(); }); document.addEventListener("keydown", function (e) { if (e.key === "Escape") cerrarHoja(); });
    function preguntar(t, si, fn) { hoja(t, [el("div", { class: "op-acc" }, [boton(si, function () { cerrarHoja(); fn(); }, "is-rojo gp-grande"), boton("No", cerrarHoja, "gp-grande")])]); }

    /* ---------- anotar un local ---------- */
    function calleDe(p) { if (!S.G) return ""; var c = L_.cerca(S.G, p.lat, p.lon, 60, function (e) { return S.G.nom[e.n]; })[0]; return c ? S.G.nom[S.G.A[c.e].n] : ""; }
    /* Andando: un toque guarda el lugar y se completa después. Parado: abre la ficha. */
    function anotar() {
        var p = N && N.p; if (!p) { cartel("Todavía no hay ubicación."); return; } var i = C.celdaDe(S.A.g, p.lat, p.lon), z = N.zonas.filter(function (q) { return L_.metros(q.lat, q.lon, p.lat, p.lon) < 1600; }).sort(function (a, b) { return L_.metros(a.lat, a.lon, p.lat, p.lon) - L_.metros(b.lat, b.lon, p.lat, p.lon); })[0];
        var x = { lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6), fecha: new Date().toISOString(), por: (window.CM_USUARIO && CM_USUARIO.nombre) || "", por_id: CMFB.usuarioKey(), ciudad: S.ciudad, zona: z ? nombre(z) : "", calle: calleDe(p), nota: i >= 0 ? Math.round(S.nota[i]) : null, moneda: MON, media: [] };
        if (N.prueba) { ficha(x, true); return; }
        B.guardar(x).then(function (y) { if (N) { N.anotados++; (N.mios = N.mios || []).push({ lat: y.lat, lon: y.lon }); pintarRadio(); } if (p.vel > 2.5) { cartel("Lugar guardado. Completalo cuando pares, en «Locales anotados»."); hablar("Lugar guardado."); setTimeout(function () { cartel(""); }, 5000); } else ficha(y); }, function (e) { cartel("No se pudo guardar: " + e.message); });
    }
    function achicar(f) {
        return new Promise(function (ok, mal) { var u = URL.createObjectURL(f), im = new Image(); im.onload = function () { var e = Math.min(1, 1280 / Math.max(im.width, im.height)), cv = document.createElement("canvas"), c = 0.72, d; cv.width = Math.round(im.width * e); cv.height = Math.round(im.height * e); cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u); do { d = cv.toDataURL("image/jpeg", c); c -= 0.12; } while (d.length > 700000 && c > 0.2); ok(d); }; im.onerror = function () { URL.revokeObjectURL(u); mal(new Error("no se pudo leer la foto")); }; im.src = u; });
    }
    function ficha(x, prueba) {
        var m = (x.media || []).slice(), caja = el("div", { class: "gp-fotos" }), msg = el("p", { class: "op-msg", role: "alert" }), rec = null, v = {};
        function inp(k, t, a) { v[k] = el("input", Object.assign({ type: t, value: x[k] == null ? "" : x[k] }, a || {})); return v[k]; }
        function num(s) { s = String(s).trim().replace(/[^\d.,]/g, ""); if (!s) return null; if (/[.,]\d{1,2}$/.test(s)) s = s.replace(/[.,](?=.*[.,])/g, "").replace(",", "."); else s = s.replace(/[.,]/g, ""); var n = Number(s); return n > 0 && isFinite(n) ? n : null; }
        function media() { caja.textContent = ""; m.forEach(function (q, i) { caja.appendChild(el("div", {}, [q.t === "foto" ? el("img", { src: q.d, alt: "Foto " + (i + 1) }) : el("audio", { src: q.d, controls: true }), el("button", { type: "button", class: "gp-x", "aria-label": "Quitar", text: "✕", onclick: function () { m.splice(i, 1); media(); } })])); }); }
        var cam = el("input", { type: "file", accept: "image/*", capture: "environment", multiple: true, hidden: true, onchange: function () { var l = Array.prototype.slice.call(cam.files); cam.value = ""; l.reduce(function (p, f) { return p.then(function () { if (m.filter(function (q) { return q.t === "foto"; }).length >= 5) { msg.textContent = "Entran hasta 5 fotos."; return; } return achicar(f).then(function (d) { m.push({ t: "foto", d: d }); media(); }); }); }, Promise.resolve()).catch(function (e) { msg.textContent = e.message; }); } });
        var voz = boton("Nota de voz", function () {
            if (rec) { rec.stop(); return; } if (!navigator.mediaDevices || !window.MediaRecorder) { msg.textContent = "Este teléfono no deja grabar desde acá."; return; }
            navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) { var t = [], fin; try { rec = new MediaRecorder(s, { audioBitsPerSecond: 24000 }); } catch (e) { rec = new MediaRecorder(s); } rec.ondataavailable = function (e) { if (e.data.size) t.push(e.data); }; rec.onstop = function () { clearTimeout(fin); s.getTracks().forEach(function (q) { q.stop(); }); var b = new Blob(t, { type: rec.mimeType || "audio/mp4" }), r = new FileReader(); rec = null; voz.textContent = "Nota de voz"; voz.classList.remove("is-rojo"); r.onload = function () { if (r.result.length > 950000) { msg.textContent = "La nota quedó muy larga. Grabala más corta."; return; } m = m.filter(function (q) { return q.t !== "audio"; }).concat({ t: "audio", d: r.result }); media(); }; r.readAsDataURL(b); }; rec.start(); voz.textContent = "Grabando… tocá para cortar"; voz.classList.add("is-rojo"); fin = setTimeout(function () { if (rec) rec.stop(); }, 60000); }, function () { msg.textContent = "El teléfono no dio permiso de micrófono."; });
        });
        var mon = opciones([[MON, PY ? "Guaraníes" : "Bolivianos"], ["USD", "Dólares"]], x.moneda || MON, function () {}), par = opciones([["", "Sin dato"], ["si", "Sí"], ["no", "No"]], x.parqueo || "", function () {}), txt = el("textarea", { rows: 3, maxlength: 1000, placeholder: "Qué viste: estado, vecinos, movimiento…" }, [x.texto || ""]);
        media(); hoja("Local en " + (x.calle || x.zona || "este punto"), [el("p", { class: "op-muted", text: [x.zona, x.nota ? "nota " + x.nota : "", new Date(x.fecha).toLocaleString("es-BO", { dateStyle: "short", timeStyle: "short" })].filter(Boolean).join(" · ") }),
            el("div", { class: "op-acc" }, [boton("Sacar foto", function () { cam.click(); }, "is-fuerte"), voz, cam]), caja,
            el("div", { class: "gp-form" }, [campo("Teléfono del cartel", inp("tel", "tel", { maxlength: 40, autocomplete: "off" })), campo("Alquiler por mes", inp("precio", "text", { inputmode: "decimal", maxlength: 16 })), campo("Moneda", mon), campo("Metros cuadrados", inp("m2", "text", { inputmode: "decimal", maxlength: 8 })), campo("Altura del techo (m)", inp("altura", "text", { inputmode: "decimal", maxlength: 5 })), campo("Estacionamiento", par), el("div", { class: "is-todo" }, [campo("Comentario", txt)])]), msg,
            el("div", { class: "op-acc" }, [boton(prueba ? "Cerrar (es una prueba)" : "Guardar", function () {
                if (rec) { msg.textContent = "Cortá la grabación antes de guardar."; return; } if (prueba) { cerrarHoja(); return; } var mal = ["precio", "m2", "altura"].filter(function (k) { return v[k].value.trim() && num(v[k].value) == null; }); if (mal.length) { msg.textContent = "Revisá los números."; msg.className = "op-msg is-bad"; return; }
                B.guardar(Object.assign({}, x, { lejos: undefined, antes: Math.max(x.antes || 0, (x.media || []).length), tel: v.tel.value.trim(), precio: num(v.precio.value), moneda: mon.value, m2: num(v.m2.value), altura: num(v.altura.value), parqueo: par.value, texto: txt.value.trim(), media: m })).then(function () { cerrarHoja(); traerLocales(); }, function (e) { msg.textContent = "No se pudo guardar: " + e.message; msg.className = "op-msg is-bad"; });
            }, "is-rojo gp-grande")])], function () { if (rec) { rec.onstop = null; try { rec.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} rec = null; } });
    }
    function traerLocales() { return Promise.all([B.leer(), B.pendientes()]).then(function (r) { S.locales = r[0]; S.porSubir = r[1]; pestanas(); if (S.tab === "locales" && !N) pintar(); }, function (e) { aviso("No se pudieron leer los locales: " + e.message + ".", "bad"); }); }
    function vLocales() {
        var l = L_.comparar(S.locales, 0); if (!l.length) return [el("section", { class: "op-card" }, [el("h2", { text: "Todavía no hay locales" }), el("p", { class: "op-muted", text: "Mientras manejás, tocá «Anotar local» cuando veas un cartel de alquiler. Queda guardado con su ubicación, aunque no tengas señal." })])];
        return [S.porSubir ? el("p", { class: "op-msg is-warn", text: (S.porSubir === 1 ? "1 local está" : S.porSubir + " locales están") + " solo en este teléfono" + (B.estado() === "permiso" ? ": falta habilitar el guardado en la nube. No borres los datos del navegador." : ". Se suben solos cuando haya señal.") }) : null, el("div", { class: "gp-locales" }, l.map(function (x) {
            var usa = [x.precio ? (x.moneda === "USD" ? "USD " : x.moneda + " ") + miles(x.precio) + " por mes" : "", x.m2 ? miles(x.m2) + " m²" : "", x.precio && x.m2 ? (x.moneda === "USD" ? "USD " : x.moneda + " ") + (x.precio / x.m2).toFixed(1).replace(".", ",") + " por m²" : "", x.altura ? "techo " + String(x.altura).replace(".", ",") + " m" : "", x.parqueo === "si" ? "con estacionamiento" : x.parqueo === "no" ? "sin estacionamiento" : ""].filter(Boolean), nf = x.media ? x.media.filter(function (q) { return q.t === "foto"; }).length : x.fotos || 0, fotos = el("div", { class: "gp-fotos" }), orig = S.locales.filter(function (y) { return y.id === x.id; })[0];
            function ver() { B.media(orig).then(function (m) { fotos.textContent = ""; m.forEach(function (q) { fotos.appendChild(el("div", {}, [q.t === "foto" ? el("img", { src: q.d, alt: "Foto del local" }) : el("audio", { src: q.d, controls: true })])); }); }, function () { fotos.textContent = "No se pudieron abrir."; }); } if (x.media && x.media.length) ver();
            return el("section", { class: "op-card" }, [el("div", { class: "gp-loc-t" }, [el("h2", { text: x.calle || x.zona || "Local" }), x.nota ? el("strong", { text: String(x.nota), title: "Nota de la zona" }) : null]), el("p", { class: "op-muted", text: [x.zona, x.ciudad, new Date(x.fecha).toLocaleDateString("es-BO"), x.por].filter(Boolean).join(" · ") }), el("p", { text: usa.length ? usa.join(" · ") : "Faltan los datos" }), x.texto ? el("p", { text: x.texto }) : null, fotos,
                el("div", { class: "op-acc" }, [x.tel ? el("a", { class: "op-btn", href: "tel:" + x.tel.replace(/[^\d+]/g, ""), text: "Llamar " + x.tel }) : null, el("a", { class: "op-btn", target: "_blank", rel: "noopener", href: gmaps(x), text: "Cómo llegar" }), !x.media && (nf || x.audio) ? boton("Ver fotos y voz", ver) : null, boton(usa.length ? "Editar" : "Completar", function () { B.media(orig).then(function (m) { ficha(Object.assign({}, orig, { media: m })); }, function () { aviso("No se pudieron abrir las fotos: probá con señal.", "bad"); }); }), boton("Borrar", function () { preguntar("¿Borrar este local?", "Borrar", function () { B.borrar(orig).then(traerLocales); }); })])]);
        }))];
    }

    /* ---------- arranque ---------- */
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    if (!window.isSecureContext) aviso("La ubicación solo funciona con https.", "bad");
    window.addEventListener("popstate", function () { if (!$("gp-hoja").hidden) { cerrarHoja(); if (N) history.pushState({ gps: 1 }, ""); return; } if (!N) return; history.pushState({ gps: 1 }, ""); preguntar("¿Terminar el recorrido?", "Terminar", function () { terminar(false); }); });
    window.addEventListener("beforeunload", function (e) { if (N && !N.prueba) { e.preventDefault(); e.returnValue = ""; } });
    B.alCambiar(function () { traerLocales(); });
    fetch("ciudades-america.json?v=1").then(function (r) { if (!r.ok) throw new Error("respondió " + r.status); return r.json(); }).then(function (j) {
        LISTA = j; if (!LISTA.paises[S.pais]) S.pais = PY ? "PY" : "BO"; var m = memoria(); if (!S.ciudad) S.ciudad = m && m.pais === S.pais ? m.ciudad : S.pais === "BO" ? "Santa Cruz de la Sierra" : ""; S.ciudad = laCiudad()[0]; pintar(); return CMFB.listo;
    }).then(function () { B.subir(); traerLocales(); if (q.get("c") && !memoria()) return buscar(); }).catch(function (e) { aviso("No se pudo abrir: " + e.message + ".", "bad"); });
    window.GPS = { S: S, viaje: function () { return N; }, posicion: llegaPos };
})();
