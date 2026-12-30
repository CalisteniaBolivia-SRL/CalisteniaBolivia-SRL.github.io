/* =====================================================================================================
   Tracker en vivo de supervisores · Bolivia y Paraguay (?pais=paraguay), el mismo módulo.
   - Cada supervisor, mientras dura su jornada, manda su posición cada 10 s si se mueve y cada 30 s si está quieto
     (jornada-global.js) y deja el recorrido del día (ub_rec/<id>_<día>).
   - Acá Dirección y Administración los ven moverse en el mapa al instante (onSnapshot), con el recorrido de hoy,
     velocidad, kilómetros, sucursal en la que están y hace cuántos segundos llegó el último dato.
   - Un navegador no sigue la ubicación con la pantalla del celular bloqueada o la página cerrada: ahí sale «Sin señal».
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", V = window.RUTA_VIVO_LOGICA, LF = window.L;
    var $ = function (id) { return document.getElementById(id); };
    var COLORES = ["#E30613", "#4FA3E0", "#6FBF95", "#E0B04A", "#B07CE0", "#E07C4F", "#4FD1C5", "#E05FA3"];
    var T = { vista: "vivo", gente: {}, reg: { k: "", dias: [], hasta: "", sel: "", n: 0 }, vivos: {}, rec: {}, sucs: [], mapa: null, capas: {}, siguiendo: null, verRec: true, primera: true, color: {}, nColor: 0 };

    function col(n) { return firebase.firestore().collection((PY ? "py_" : "") + n); }
    function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
    function msg(t, tono) { var m = $("tk-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function hora(iso) { var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString(PY ? "es-PY" : "es-BO", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: PY ? "America/Asuncion" : "America/La_Paz" }); }
    function hoy() { return V.diaLocal(Date.now(), PY); }
    function colorDe(k) { if (!T.color[k]) T.color[k] = COLORES[T.nColor++ % COLORES.length]; return T.color[k]; }
    function pin(color, letra, mueve) {
        return LF.divIcon({ className: "tk-pin", iconSize: [30, 30], iconAnchor: [15, 15],
            html: '<span class="tk-pin-in' + (mueve ? " is-mueve" : "") + '" style="background:' + color + '">' + esc(letra) + "</span>" });
    }

    /* ---------- mapa ---------- */
    function armarMapa() {
        T.mapa = LF.map($("tk-mapa"), { zoomControl: true });
        LF.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(T.mapa);
        T.gVivo = LF.layerGroup().addTo(T.mapa); T.gReg = LF.layerGroup();
        var pts = [];
        T.sucs.forEach(function (s) {
            if (!V.posValida({ lat: s.lat, lon: s.lon })) return;
            var ll = [Number(s.lat), Number(s.lon)]; pts.push(ll);
            LF.circle(ll, { radius: V.EN_SUCURSAL_M, color: "#8D9299", weight: 1, fillOpacity: 0.06, interactive: false }).addTo(T.mapa);
            LF.circleMarker(ll, { radius: 5, color: "#8D9299", weight: 2, fillOpacity: 0.7 }).addTo(T.mapa).bindTooltip(esc(s.nombre));
        });
        if (pts.length) T.mapa.fitBounds(LF.latLngBounds(pts).pad(0.15)); else T.mapa.setView(PY ? [-25.3, -57.6] : [-17.78, -63.18], 12);
        T.mapa.on("dragstart", function () { if (T.siguiendo) { T.siguiendo = null; lista(); } });
    }
    /* El punto se desliza hasta la posición nueva (no salta). */
    function mover(m, a, b) {
        var t0 = performance.now(), dur = 900;
        function paso(t) { var f = Math.min(1, (t - t0) / dur); m.setLatLng([a.lat + (b.lat - a.lat) * f, a.lng + (b.lng - a.lng) * f]); if (f < 1) requestAnimationFrame(paso); }
        requestAnimationFrame(paso);
    }
    function puntos(k) { return (T.rec[k] && T.rec[k].p) || []; }
    function dibujarUno(k) {
        if (!T.mapa) return;
        var d = T.vivos[k], c = T.capas[k] || (T.capas[k] = {}), color = colorDe(k);
        var pts = puntos(k).slice().sort(function (x, y) { return x.t - y.t; });
        var linea = pts.filter(function (q) { return V.posValida({ lat: q.a, lon: q.o }); }).map(function (q) { return [q.a, q.o]; });
        if (!c.linea) c.linea = LF.polyline([], { color: color, weight: 4, opacity: 0.8 });
        c.linea.setLatLngs(linea);
        if (T.verRec && linea.length > 1) { if (!T.gVivo.hasLayer(c.linea)) c.linea.addTo(T.gVivo); } else if (T.gVivo.hasLayer(c.linea)) T.gVivo.removeLayer(c.linea);
        if (!d || !V.posValida({ lat: d.lat, lon: d.lon }) || Math.abs(Number(d.lat)) < 0.001) { if (c.m) { T.gVivo.removeLayer(c.m); c.m = null; } return; }
        var vel = V.velocidad(pts), e = V.estadoVivo(d, vel, Date.now()), ll = LF.latLng(Number(d.lat), Number(d.lon));
        var letra = String(d.nombre || "?").trim().charAt(0).toUpperCase(), colPin = e.clave === "terminada" || e.clave === "sin_senal" ? "#5A5F66" : color;
        if (!c.m) { c.m = LF.marker(ll, { icon: pin(colPin, letra, e.clave === "mueve"), zIndexOffset: 1000 }).addTo(T.gVivo); c.m.on("click", function () { seguir(k); }); c.ll = ll; }
        else { if (!c.ll || c.ll.lat !== ll.lat || c.ll.lng !== ll.lng) { mover(c.m, c.m.getLatLng(), ll); c.ll = ll; } c.m.setIcon(pin(colPin, letra, e.clave === "mueve")); }
        c.m.bindTooltip(esc(d.nombre) + " · " + esc(e.texto), { direction: "top", offset: [0, -14] });
        if (T.siguiendo === k && T.vista !== "registro") T.mapa.panTo(ll, { animate: true });
    }
    function encuadrar() {
        var pts = Object.keys(T.vivos).map(function (k) { var d = T.vivos[k]; return d.activo !== false && V.posValida({ lat: d.lat, lon: d.lon }) ? [Number(d.lat), Number(d.lon)] : null; }).filter(Boolean);
        if (pts.length && T.mapa) T.mapa.fitBounds(LF.latLngBounds(pts).pad(0.3), { maxZoom: 15 });
    }
    function seguir(k) {
        T.siguiendo = T.siguiendo === k ? null : k;
        var d = T.vivos[k];
        if (T.siguiendo && d && T.mapa) T.mapa.setView([Number(d.lat), Number(d.lon)], Math.max(T.mapa.getZoom(), 16));
        lista();
    }

    /* ---------- lista de supervisores (se repinta cada segundo) ---------- */
    function lista() {
        var ul = $("tk-lista"), ahora = Date.now(); ul.textContent = "";
        var ks = Object.keys(T.vivos).sort(function (a, b) {
            var ea = T.vivos[a].activo === false ? 1 : 0, eb = T.vivos[b].activo === false ? 1 : 0;
            return ea - eb || String(T.vivos[a].nombre).localeCompare(String(T.vivos[b].nombre));
        });
        var activos = ks.filter(function (k) { return T.vivos[k].activo !== false && V.estadoVivo(T.vivos[k], null, ahora).clave !== "sin_senal"; }).length;
        $("tk-cuenta").textContent = activos + " en vivo · " + ks.length + " con jornada hoy";
        if (!ks.length) { ul.appendChild(Object.assign(document.createElement("li"), { className: "tk-vacio", textContent: "Ningún supervisor empezó su jornada hoy. Aparecen acá apenas la empiecen en su celular." })); return; }
        ks.forEach(function (k) {
            var d = T.vivos[k], pts = puntos(k), vel = V.velocidad(pts), e = V.estadoVivo(d, vel, ahora);
            var cer = V.cercana({ lat: d.lat, lon: d.lon }, T.sucs);
            var donde = !cer ? "—" : cer.en_sucursal ? "En " + cer.nombre : "A " + (cer.dist_m >= 1000 ? (Math.round(cer.dist_m / 100) / 10) + " km" : cer.dist_m + " m") + " de " + cer.nombre;
            var li = document.createElement("li"); li.className = "tk-item" + (T.siguiendo === k ? " is-on" : "");
            li.innerHTML = '<span class="tk-color" style="background:' + colorDe(k) + '"></span>' +
                '<div class="tk-cuerpo"><b>' + esc(d.nombre || "—") + '</b>' +
                '<span class="tk-est" style="color:' + e.color + '">● ' + esc(e.texto) + (e.seg != null && e.clave !== "sin_senal" ? " · hace " + e.seg + " s" : "") + "</span>" +
                '<span class="tk-dato">' + esc(donde) + "</span>" +
                '<span class="tk-dato">Hoy: ' + V.kmRecorrido(pts) + " km · desde las " + esc(hora(d.inicio)) + (d.modulo ? " · viendo «" + esc(d.modulo) + "»" : "") + "</span></div>" +
                '<span class="tk-seguir">' + (T.siguiendo === k ? "Siguiendo" : "Seguir") + "</span>";
            li.addEventListener("click", function () { seguir(k); });
            ul.appendChild(li);
        });
    }

    /* ---------- datos en vivo ---------- */
    function escuchar() {
        col("ub_vivo").where("rol", "==", "supervision").onSnapshot(function (s) {
            var dia = hoy();
            s.docChanges().forEach(function (ch) {
                var d = ch.doc.data(), k = ch.doc.id; T.gente[k] = d.nombre || T.gente[k] || "Sin nombre";
                /* Solo las jornadas de hoy (una de ayer que quedó abierta no cuenta). */
                if (ch.type === "removed" || V.diaLocal(Date.parse(d.fecha || ""), PY) !== dia) { delete T.vivos[k]; if (T.capas[k] && T.capas[k].m) { T.gVivo.removeLayer(T.capas[k].m); T.capas[k].m = null; } return; }
                T.vivos[k] = d; dibujarUno(k);
            });
            if (T.primera && Object.keys(T.vivos).length) { T.primera = false; if (T.vista !== "registro") encuadrar(); }
            lista(); personas(); if (T.vista !== "registro") msg("");
        }, function (e) { msg(e && e.code === "permission-denied" ? "Tu usuario no tiene permiso para ver el tracker (Dirección o Administración)." : "No se pudo leer: " + ((e && e.message) || e), "bad"); });
        col("ub_rec").where("dia", "==", hoy()).onSnapshot(function (s) {
            s.docChanges().forEach(function (ch) { var d = ch.doc.data(), k = d.key_usuario; if (!k) return; if (ch.type === "removed") delete T.rec[k]; else T.rec[k] = d; dibujarUno(k); });
            lista();
        }, function () { /* sin recorridos (regla todavía no publicada): el tracker igual muestra la posición en vivo */ });
        setInterval(function () { lista(); Object.keys(T.vivos).forEach(dibujarUno); }, 1000);
    }

    /* ---------- registro: cada supervisor, día por día (sale de lo que su celular ya dejó guardado en ub_rec) ---------- */
    var DIAS = 14;
    function nodo(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
    function hs(seg) { return hora(new Date(seg * 1000).toISOString()); }
    function restar(dia, n) { return new Date(Date.parse(dia + "T12:00:00Z") - n * 864e5).toISOString().slice(0, 10); }
    function diaTxt(d) { var t = new Date(d + "T12:00:00Z").toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }); return t.charAt(0).toUpperCase() + t.slice(1); }
    function personas() {
        var s = $("tk-quien"), ks = Object.keys(T.gente).sort(function (a, b) { return T.gente[a].localeCompare(T.gente[b]); }), firma = ks.map(function (k) { return k + T.gente[k]; }).join("|");
        if (s.dataset.firma === firma) return; s.dataset.firma = firma; s.textContent = "";
        s.appendChild(new Option(ks.length ? "Elegí un supervisor" : "Todavía no hay supervisores", "")); ks.forEach(function (k) { s.appendChild(new Option(T.gente[k], k)); }); s.value = T.reg.k;
    }
    function vista(v) {
        T.vista = v; var r = v === "registro"; $("tk-vivo").hidden = r; $("tk-registro").hidden = !r;
        [["tk-v-vivo", !r], ["tk-v-reg", r]].forEach(function (x) { $(x[0]).className = x[1] ? "is-on" : ""; $(x[0]).setAttribute("aria-pressed", String(x[1])); });
        if (!T.mapa) return; T.mapa.removeLayer(r ? T.gVivo : T.gReg); T.mapa.addLayer(r ? T.gReg : T.gVivo); if (r) msg(""); else encuadrar();
    }
    function abrirPersona(k) { T.reg = { k: k, dias: [], hasta: hoy(), sel: "", n: T.reg.n + 1 }; T.gReg.clearLayers(); $("tk-dias").textContent = ""; $("tk-mas").hidden = true; msg(""); if (k) traerDias(); }
    /* Se lee por el nombre del registro (<supervisor>_<día>), de a dos semanas. */
    function traerDias() {
        var R = T.reg, n = R.n, desde = restar(R.hasta, DIAS - 1), id = firebase.firestore.FieldPath.documentId(); $("tk-mas").disabled = true; msg("Buscando el registro…");
        return col("ub_rec").where(id, ">=", R.k + "_" + desde).where(id, "<=", R.k + "_" + R.hasta).get().then(function (s) {
            if (T.reg.n !== n) return;
            s.docs.forEach(function (d) { var x = d.data(), r = V.registroDia(x.p, T.sucs); if (r) { r.dia = x.dia; R.dias.push(r); } });
            R.dias.sort(function (a, b) { return a.dia < b.dia ? 1 : -1; }); R.desde = desde; R.hasta = restar(desde, 1);
            if (!R.sel && R.dias.length) verDia(R.dias[0].dia); else pintarDias(); $("tk-mas").hidden = false; $("tk-mas").disabled = false; msg("");
        }, function (e) { if (T.reg.n !== n) return; $("tk-mas").hidden = false; $("tk-mas").disabled = false; msg(e && e.code === "permission-denied" ? "Tu usuario no puede ver el registro." : "No se pudo leer el registro. Probá de nuevo.", "bad"); });
    }
    function pintarDias() {
        var ul = $("tk-dias"), R = T.reg; ul.textContent = "";
        if (!R.dias.length) ul.appendChild(nodo("li", "tk-vacio", "Sin recorridos guardados desde el " + diaTxt(R.desde).toLowerCase() + ". El registro se guarda cuando empieza su jornada en el celular."));
        R.dias.forEach(function (d) {
            var li = nodo("li", R.sel === d.dia ? "is-on" : ""), b = nodo("button", "tk-dia"); b.type = "button"; b.setAttribute("aria-expanded", String(R.sel === d.dia)); b.addEventListener("click", function () { verDia(d.dia); });
            b.appendChild(nodo("b", "", diaTxt(d.dia))); b.appendChild(nodo("span", "tk-dato", hs(d.de) + " a " + hs(d.a) + " · " + String(d.km).replace(".", ",") + " km · " + d.paradas.length + (d.paradas.length === 1 ? " visita" : " visitas"))); li.appendChild(b);
            if (R.sel === d.dia) {
                var ol = nodo("ol", "tk-paradas"); d.paradas.map(function (p) { return { de: p.de, t: p.nombre, h: hs(p.de) + " a " + hs(p.a) + " · " + V.duracion(p.min) }; }).concat(d.huecos.map(function (h) { return { de: h.de, t: "Sin señal", h: hs(h.de) + " a " + hs(h.a) + " · " + V.duracion(h.min), mal: true }; })).sort(function (a, c) { return a.de - c.de; })
                    .forEach(function (x) { var i = nodo("li", x.mal ? "is-hueco" : ""); i.appendChild(nodo("b", "", x.t)); i.appendChild(nodo("span", "tk-dato", x.h)); ol.appendChild(i); });
                if (!ol.childNodes.length) ol.appendChild(nodo("li", "", "No paró en ninguna sucursal.")); li.appendChild(ol);
            }
            ul.appendChild(li);
        });
    }
    function verDia(dia) {
        var R = T.reg, d = R.dias.filter(function (x) { return x.dia === dia; })[0]; R.sel = dia; pintarDias(); T.gReg.clearLayers(); if (!d) return;
        var color = colorDe(R.k), tramos = [[]], prev = null; d.puntos.forEach(function (q) { if (prev && q.t - prev.t > 300) tramos.push([]); tramos[tramos.length - 1].push([q.a, q.o]); prev = q; });
        tramos.forEach(function (t, i) { if (i) LF.polyline([tramos[i - 1][tramos[i - 1].length - 1], t[0]], { color: "#8D9299", weight: 2, dashArray: "4 6" }).addTo(T.gReg); LF.polyline(t, { color: color, weight: 4, opacity: 0.85 }).addTo(T.gReg); });
        [[d.puntos[0], "Empezó " + hs(d.de), "#6FBF95"], [prev, "Último dato " + hs(d.a), "#E30613"]].forEach(function (x) { LF.circleMarker([x[0].a, x[0].o], { radius: 7, color: "#fff", weight: 2, fillColor: x[2], fillOpacity: 1 }).addTo(T.gReg).bindTooltip(x[1]); });
        T.mapa.fitBounds(LF.latLngBounds(d.puntos.map(function (q) { return [q.a, q.o]; })).pad(0.2), { maxZoom: 16 });
    }

    function iniciar() {
        $("tk-v-vivo").addEventListener("click", function () { vista("vivo"); }); $("tk-v-reg").addEventListener("click", function () { vista("registro"); });
        $("tk-quien").addEventListener("change", function (e) { abrirPersona(e.target.value); }); $("tk-mas").addEventListener("click", traerDias);
        $("tk-eyebrow").textContent = "Calistenia Company · " + (PY ? "Paraguay" : "Bolivia") + " · Dirección y Administración";
        $("tk-rec").addEventListener("change", function (e) { T.verRec = e.target.checked; Object.keys(T.capas).forEach(dibujarUno); });
        $("tk-todos").addEventListener("click", function () { T.siguiendo = null; encuadrar(); lista(); });
        if (!LF || !V) { msg("No se pudo cargar el mapa. Recargá la página.", "bad"); return; }
        msg("Conectando…");
        CMFB.listo.then(function () {
            if (!(CMFB.tieneRolPais("direccion") || CMFB.tieneRolPais("administracion"))) { msg("El tracker lo ven Dirección y Administración.", "bad"); return; }
            return col("sup_config").doc("general").get().then(function (d) {
                T.sucs = ((d.exists && d.data().sucursales) || []).filter(function (s) { return s.activa !== false; });
            }, function () { T.sucs = []; }).then(function () {
                armarMapa(); personas(); escuchar();
                /* También los que hoy no salieron o ya no están activos: su registro queda. */
                col("sup_supervisor").get().then(function (s) { s.docs.forEach(function (d) { if (!T.gente[d.id]) T.gente[d.id] = d.data().nombre || "Sin nombre"; }); personas(); }, function () {});
            });
        }).catch(function (e) { msg("No se pudo iniciar: " + ((e && e.message) || e), "bad"); });
    }
    iniciar();
})();
