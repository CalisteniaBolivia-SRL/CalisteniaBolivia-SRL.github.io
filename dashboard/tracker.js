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
    var T = { vivos: {}, rec: {}, sucs: [], mapa: null, capas: {}, siguiendo: null, verRec: true, primera: true, color: {}, nColor: 0 };

    function col(n) { return firebase.firestore().collection((PY ? "py_" : "") + n); }
    function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
    function msg(t, tono) { var m = $("tk-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function hora(iso) { var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString(PY ? "es-PY" : "es-BO", { hour: "2-digit", minute: "2-digit" }); }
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
        if (T.verRec && linea.length > 1) { if (!T.mapa.hasLayer(c.linea)) c.linea.addTo(T.mapa); } else if (T.mapa.hasLayer(c.linea)) T.mapa.removeLayer(c.linea);
        if (!d || !V.posValida({ lat: d.lat, lon: d.lon }) || Math.abs(Number(d.lat)) < 0.001) { if (c.m) { T.mapa.removeLayer(c.m); c.m = null; } return; }
        var vel = V.velocidad(pts), e = V.estadoVivo(d, vel, Date.now()), ll = LF.latLng(Number(d.lat), Number(d.lon));
        var letra = String(d.nombre || "?").trim().charAt(0).toUpperCase(), colPin = e.clave === "terminada" || e.clave === "sin_senal" ? "#5A5F66" : color;
        if (!c.m) { c.m = LF.marker(ll, { icon: pin(colPin, letra, e.clave === "mueve"), zIndexOffset: 1000 }).addTo(T.mapa); c.m.on("click", function () { seguir(k); }); c.ll = ll; }
        else { if (!c.ll || c.ll.lat !== ll.lat || c.ll.lng !== ll.lng) { mover(c.m, c.m.getLatLng(), ll); c.ll = ll; } c.m.setIcon(pin(colPin, letra, e.clave === "mueve")); }
        c.m.bindTooltip(esc(d.nombre) + " · " + esc(e.texto), { direction: "top", offset: [0, -14] });
        if (T.siguiendo === k) T.mapa.panTo(ll, { animate: true });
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
                var d = ch.doc.data(), k = ch.doc.id;
                /* Solo las jornadas de hoy (una de ayer que quedó abierta no cuenta). */
                if (ch.type === "removed" || V.diaLocal(Date.parse(d.fecha || ""), PY) !== dia) { delete T.vivos[k]; if (T.capas[k] && T.capas[k].m) { T.mapa.removeLayer(T.capas[k].m); T.capas[k].m = null; } return; }
                T.vivos[k] = d; dibujarUno(k);
            });
            if (T.primera && Object.keys(T.vivos).length) { T.primera = false; encuadrar(); }
            lista(); msg("");
        }, function (e) { msg(e && e.code === "permission-denied" ? "Tu usuario no tiene permiso para ver el tracker (Dirección o Administración)." : "No se pudo leer: " + ((e && e.message) || e), "bad"); });
        col("ub_rec").where("dia", "==", hoy()).onSnapshot(function (s) {
            s.docChanges().forEach(function (ch) { var d = ch.doc.data(), k = d.key_usuario; if (!k) return; if (ch.type === "removed") delete T.rec[k]; else T.rec[k] = d; dibujarUno(k); });
            lista();
        }, function () { /* sin recorridos (regla todavía no publicada): el tracker igual muestra la posición en vivo */ });
        setInterval(function () { lista(); Object.keys(T.vivos).forEach(dibujarUno); }, 1000);
    }

    function iniciar() {
        $("tk-eyebrow").textContent = "Calistenia Company · " + (PY ? "Paraguay" : "Bolivia") + " · Dirección y Administración";
        $("tk-rec").addEventListener("change", function (e) { T.verRec = e.target.checked; Object.keys(T.capas).forEach(dibujarUno); });
        $("tk-todos").addEventListener("click", function () { T.siguiendo = null; encuadrar(); lista(); });
        if (!LF || !V) { msg("No se pudo cargar el mapa. Recargá la página.", "bad"); return; }
        msg("Conectando…");
        CMFB.listo.then(function () {
            if (!(CMFB.tieneRolPais("direccion") || CMFB.tieneRolPais("administracion"))) { msg("El tracker lo ven Dirección y Administración.", "bad"); return; }
            return col("sup_config").doc("general").get().then(function (d) {
                T.sucs = ((d.exists && d.data().sucursales) || []).filter(function (s) { return s.activa !== false; });
            }, function () { T.sucs = []; }).then(function () { armarMapa(); escuchar(); });
        }).catch(function (e) { msg("No se pudo iniciar: " + ((e && e.message) || e), "bad"); });
    }
    iniciar();
})();
