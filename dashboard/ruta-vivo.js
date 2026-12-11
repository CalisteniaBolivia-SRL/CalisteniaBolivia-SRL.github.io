/* =====================================================================================================
   Ubicación de supervisores · pantallas (se usan desde ruta.js). Bolivia y Paraguay, el mismo módulo.
   - Supervisor: «Mi jornada». Empieza y termina él; mientras dura, el celular manda su posición cada ~2 minutos.
   - Dirección y Administración: «Dónde están» (mapa en vivo) y las visitas marcadas de la semana en el mapa
     (verde = marcada en la sucursal, rojo = marcada lejos).
   Solo se guarda la última posición de cada uno (sup_vivo/<id>), nunca un historial de recorridos.
   La página tiene que estar abierta: un navegador no sigue la ubicación con la pantalla bloqueada o la página cerrada.
   ===================================================================================================== */
(function () {
    "use strict";
    var V = window.RUTA_VIVO_LOGICA;
    var J = { activa: false, watch: null, ult: null, ultPos: null, inicio: "", acepto: "", lock: null, error: "", enviadas: 0, ctx: null, repintar: null };
    var vivoUnsub = null, mapaVivo = null, mapaVisitas = null;

    function clave(ctx) { return "cm_jornada_" + (ctx.PY ? "py" : "bo") + "_" + ctx.M.yo; }
    function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
    function guardarLocal(ctx) { try { if (J.activa) localStorage.setItem(clave(ctx), JSON.stringify({ inicio: J.inicio, acepto: J.acepto })); else localStorage.removeItem(clave(ctx)); } catch (e) {} }
    function leerLocal(ctx) { try { return JSON.parse(localStorage.getItem(clave(ctx)) || "null"); } catch (e) { return null; } }

    function enviar(ctx, pos, activo) {
        var d = V.armarDoc({ key: ctx.M.yo, nombre: ctx.M.nombre, rol: ctx.rol ? ctx.rol() : null, pos: pos, ahoraMs: Date.now(), activo: activo, inicio: J.inicio, acepto: J.acepto, sucursales: ctx.sucursales ? ctx.sucursales() : [] });
        return ctx.col("ub_vivo").doc(ctx.M.yo).set(d).then(function () {
            J.ult = { lat: pos.lat, lon: pos.lon, t: Date.now() }; J.enviadas++; J.error = "";
        }, function (e) { J.error = ctx.errTxt(e); });
    }
    function alPosicion(p) {
        var ctx = J.ctx; if (!ctx || !J.activa) return;
        var pos = { lat: p.coords.latitude, lon: p.coords.longitude, prec: p.coords.accuracy };
        J.ultPos = pos;
        if (V.jornadaVencida(J.inicio, Date.now())) { terminar(ctx, true); return; }
        if (V.debeEnviar(J.ult, pos, Date.now())) enviar(ctx, pos, true).then(function () { if (J.repintar) J.repintar(); });
    }
    function alError(e) {
        J.error = e && e.code === 1 ? "No diste permiso de ubicación. Activalo en los ajustes del navegador para esta página." : "No se pudo leer la ubicación (probá con el GPS prendido y al aire libre).";
        if (J.repintar) J.repintar();
    }
    function pedirPantalla() {
        try { if (navigator.wakeLock && navigator.wakeLock.request) navigator.wakeLock.request("screen").then(function (l) { J.lock = l; }, function () {}); } catch (e) {}
    }
    function seguir(ctx) {
        J.ctx = ctx;
        if (J.watch != null) navigator.geolocation.clearWatch(J.watch);
        J.watch = navigator.geolocation.watchPosition(alPosicion, alError, { enableHighAccuracy: true, maximumAge: 30000, timeout: 30000 });
        pedirPantalla();
    }
    document.addEventListener("visibilitychange", function () { if (J.activa && document.visibilityState === "visible") pedirPantalla(); });
    function empezar(ctx) {
        if (!navigator.geolocation) { J.error = "Este celular o navegador no permite leer la ubicación."; ctx.pintar(); return; }
        J.error = "";
        navigator.geolocation.getCurrentPosition(function (p) {
            J.activa = true; J.inicio = new Date().toISOString(); J.acepto = J.inicio; J.ult = null; J.enviadas = 0; guardarLocal(ctx);
            seguir(ctx); alPosicion(p); ctx.pintar();
        }, function (e) { alError(e); ctx.pintar(); }, { enableHighAccuracy: true, timeout: 20000 });
    }
    function terminar(ctx, auto) {
        if (J.watch != null && navigator.geolocation) navigator.geolocation.clearWatch(J.watch);
        J.watch = null; var pos = J.ultPos; J.activa = false; guardarLocal(ctx);
        try { if (J.lock && J.lock.release) J.lock.release(); } catch (e) {} J.lock = null;
        var fin = pos ? enviar(ctx, pos, false) : ctx.col("ub_vivo").doc(ctx.M.yo).set({ key_usuario: ctx.M.yo, nombre: String(ctx.M.nombre || "").slice(0, 80), rol: ctx.rol ? ctx.rol().id : "equipo", rol_nombre: ctx.rol ? ctx.rol().nombre : "Equipo", lat: 0.00001, lon: 0.00001, prec: null, fecha: new Date().toISOString(), activo: false, inicio: J.inicio, acepto: J.acepto }).catch(function () {});
        Promise.resolve(fin).then(function () { ctx.msg(auto ? "La jornada se cerró sola (pasaron más de " + V.HORAS_MAX + " horas)." : "Jornada terminada. Ya no se manda tu ubicación.", "ok"); ctx.pintar(); });
    }
    /* Si el supervisor ya había empezado su jornada hoy y recarga la página, sigue sola. */
    function retomar(ctx) {
        if (!ctx.M.yo || J.activa || !navigator.geolocation) return;
        var g = leerLocal(ctx); if (!g || V.jornadaVencida(g.inicio, Date.now())) { try { localStorage.removeItem(clave(ctx)); } catch (e) {} return; }
        J.activa = true; J.inicio = g.inicio; J.acepto = g.acepto || g.inicio; J.ctx = ctx; seguir(ctx);
    }
    function hora(iso) { try { return new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso)); } catch (e) { return ""; } }

    /* ---------- supervisor: Mi jornada ---------- */
    function vistaJornada(ctx) {
        var el = ctx.el; J.repintar = ctx.pintar;
        var c = el("section", { class: "op-card" }, [el("h2", { text: "Mi jornada" })]);
        c.appendChild(el("p", { class: "op-muted", text: "Cuando empezás tu jornada, tu celular le manda tu ubicación a Dirección cada pocos minutos, y deja de hacerlo apenas la terminás. Solo se guarda tu última posición, no un historial de recorridos. Tiene que estar abierta esta página: si bloqueás el celular o la cerrás, se corta." }));
        if (J.activa) {
            var q = el("p", { class: "rt-ok", text: "● Jornada en curso desde las " + hora(J.inicio) + (J.enviadas ? " · ubicación enviada " + J.enviadas + (J.enviadas === 1 ? " vez" : " veces") : " · buscando tu ubicación…") });
            c.appendChild(q);
            c.appendChild(el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn is-fuerte", text: "Terminar jornada", onclick: function () { terminar(ctx, false); } })]));
            c.appendChild(el("p", { class: "op-muted", text: "Dejá esta página abierta mientras recorrés las sucursales. Al terminar, tocá «Terminar jornada»." }));
        } else {
            var chk = el("input", { type: "checkbox", id: "vv-acepto" });
            var b = el("button", { type: "button", class: "op-btn is-fuerte", text: "Empezar jornada", disabled: true });
            chk.addEventListener("change", function () { b.disabled = !chk.checked; });
            b.addEventListener("click", function () { if (chk.checked) empezar(ctx); });
            c.appendChild(el("label", { class: "rt-chk" }, [chk, "Entiendo que mi ubicación se comparte con Dirección solo mientras dura mi jornada, y estoy de acuerdo."]));
            c.appendChild(el("div", { class: "op-acc" }, [b]));
        }
        if (J.error) c.appendChild(el("p", { class: "op-msg is-bad", text: J.error }));
        return c;
    }

    /* ---------- Dirección: dónde están ---------- */
    function mapaBase(div) {
        var LF = window.L, m = LF.map(div, { scrollWheelZoom: false });
        LF.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(m);
        return m;
    }
    function pinColor(color, texto) {
        return window.L.divIcon({ className: "rt-pin", html: '<span style="display:block;background:' + color + ';color:#fff;border-radius:50%;width:26px;height:26px;font:700 12px/26px Arial,sans-serif;text-align:center;border:2px solid #fff">' + esc(texto) + "</span>", iconSize: [26, 26] });
    }
    function pararVivo() { if (vivoUnsub) { try { vivoUnsub(); } catch (e) {} vivoUnsub = null; } mapaVivo = null; mapaVisitas = null; }
    function vistaDonde(ctx) {
        pararVivo();
        var el = ctx.el, w = el("div", {}), filtro = "";
        var c = el("section", { class: "op-card" }, [el("h2", { text: ctx.soloRol ? "Dónde están ahora" : "Dónde está el equipo ahora" }),
            el("p", { class: "op-muted", text: "Se actualiza sola. Verde: manda ubicación ahora. Amarillo: hace unos minutos. Rojo: sin señal. Gris: ya terminó su jornada. Solo se ve a quien empezó su jornada." })]);
        var sel = null;
        if (!ctx.soloRol) { sel = el("select", { class: "op-select", "aria-label": "Filtrar por cargo" }, [el("option", { value: "", text: "Todos los cargos" })]); sel.addEventListener("change", function () { filtro = sel.value; if (docsUlt) dibujar(docsUlt); }); c.appendChild(sel); }
        var div = el("div", { class: "rt-mapa", role: "img", "aria-label": "Mapa con la última ubicación de cada supervisor" });
        var tb = el("tbody"), tabla = el("div", { class: "op-scroll" }, [el("table", { class: "rt-tabla" }, [el("thead", {}, [el("tr", {}, [ctx.soloRol ? "Supervisor" : "Persona", "Estado", "Cerca de", "Hora", ""].map(function (x) { return el("th", { text: x }); }))]), tb])]);
        c.appendChild(div); c.appendChild(tabla); w.appendChild(c);
        var capa = null, sucs = (ctx.sucursales ? ctx.sucursales() : []).filter(function (s) { return s.lat != null && s.lon != null; }), primera = true;
        if (window.L && window.L.map) {
            setTimeout(function () {
                try {
                    mapaVivo = mapaBase(div);
                    sucs.forEach(function (s) { window.L.circleMarker([Number(s.lat), Number(s.lon)], { radius: 5, color: "#8D9299", weight: 2, fillOpacity: .6 }).addTo(mapaVivo).bindTooltip(esc(s.nombre)); });
                    capa = window.L.layerGroup().addTo(mapaVivo);
                    var pts = sucs.map(function (s) { return [Number(s.lat), Number(s.lon)]; });
                    if (pts.length) mapaVivo.fitBounds(window.L.latLngBounds(pts).pad(0.2)); else mapaVivo.setView([-16.5, -64.7], 5);
                    if (docsUlt) dibujar(docsUlt);
                } catch (e) { div.remove(); }
            }, 0);
        } else div.remove();
        var docsUlt = null;
        function dibujar(docs) {
            docsUlt = docs; var ahora = Date.now(); tb.textContent = "";
            if (sel) { var roles = {}; docs.forEach(function (d) { roles[d.rol || "equipo"] = d.rol_nombre || "Equipo"; });
                var tiene = Array.prototype.map.call(sel.options, function (o) { return o.value; });
                Object.keys(roles).forEach(function (k) { if (tiene.indexOf(k) < 0) sel.appendChild(el("option", { value: k, text: roles[k] })); }); }
            var lista = docs.filter(function (d) { return !filtro || d.rol === filtro; }).sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });
            if (capa) capa.clearLayers(); var pts = [];
            if (!lista.length) tb.appendChild(el("tr", {}, [el("td", { colspan: "5", class: "op-muted", text: (filtro ? "Nadie de ese cargo empezó su jornada." : "Todavía nadie empezó su jornada.") })]));
            lista.forEach(function (d) {
                var e = V.estado(d, ahora, hora(d.fecha)), ll = [Number(d.lat), Number(d.lon)];
                if (!d.sucursal_cercana && sucs.length) { var cc = V.cercana({ lat: d.lat, lon: d.lon }, sucs); if (cc) { d.sucursal_cercana = cc.nombre; d.dist_m = cc.dist_m; } }
                var cerca = d.sucursal_cercana ? (d.dist_m <= V.EN_SUCURSAL_M ? "En " + d.sucursal_cercana : "A " + (d.dist_m >= 1000 ? (Math.round(d.dist_m / 100) / 10) + " km" : d.dist_m + " m") + " de " + d.sucursal_cercana) : "—";
                var conPos = V.posValida({ lat: d.lat, lon: d.lon }) && Math.abs(Number(d.lat)) > 0.001;
                tb.appendChild(el("tr", {}, [el("td", {}, [el("b", { text: d.nombre || "—" }), ctx.soloRol ? null : el("small", { class: "op-muted", text: " · " + (d.rol_nombre || "Equipo") })]), el("td", {}, [el("span", { style: "color:" + e.color, text: "● " }), e.texto]), el("td", { text: cerca }), el("td", { text: hora(d.fecha) }),
                    el("td", {}, [conPos ? el("a", { href: "https://www.google.com/maps?q=" + ll[0] + "," + ll[1], target: "_blank", rel: "noopener", text: "Ver en Maps" }) : null])]));
                if (capa && conPos) { capa.addLayer(window.L.marker(ll, { icon: pinColor(e.color, String(d.nombre || "?").trim().charAt(0).toUpperCase()) }).bindPopup("<b>" + esc(d.nombre) + "</b>" + (ctx.soloRol ? "" : "<br>" + esc(d.rol_nombre || "")) + "<br>" + esc(e.texto) + "<br>" + esc(cerca) + "<br>" + esc(hora(d.fecha)))); pts.push(ll); }
            });
            if (primera && pts.length && mapaVivo) { primera = false; try { mapaVivo.fitBounds(window.L.latLngBounds(pts).pad(0.3), { maxZoom: 16 }); } catch (e) {} }
        }
        var qv = ctx.soloRol ? ctx.col("ub_vivo").where("rol", "==", ctx.soloRol) : ctx.col("ub_vivo");
        vivoUnsub = qv.onSnapshot(function (s) { dibujar(s.docs.map(function (d) { return d.data(); })); }, function (e) { ctx.msg(ctx.errTxt(e), "bad"); });
        /* Refresca los textos «hace N min» sin esperar un cambio. */
        var rel = setInterval(function () { if (!vivoUnsub) { clearInterval(rel); return; } if (docsUlt) dibujar(docsUlt); }, 60000);
        if (ctx.conVisitas) w.appendChild(visitasMapa(ctx));
        return w;
    }

    /* ---------- visitas de la semana en el mapa ---------- */
    function visitasMapa(ctx) {
        var el = ctx.el, M = ctx.M;
        var c = el("section", { class: "op-card", style: "margin-top:12px" }, [el("h2", { text: "Visitas marcadas esta semana" }),
            el("p", { class: "op-muted", text: "Cada punto es una visita que el supervisor marcó. Verde: la marcó en la sucursal (a menos de 500 m). Rojo: la marcó lejos. Gris: sin ubicación." })]);
        var vs = (M.visitas || []).slice().sort(function (a, b) { return String(a.fecha).localeCompare(String(b.fecha)); });
        if (!vs.length) { c.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay visitas marcadas esta semana." })); return c; }
        var div = el("div", { class: "rt-mapa", role: "img", "aria-label": "Mapa de las visitas marcadas" });
        var lista = el("ul", { class: "rt-mapa-lista", style: "list-style:none;padding-left:0" }, vs.map(function (v) {
            var t = V.visitaTono(v);
            return el("li", {}, [el("span", { style: "color:" + t.color, text: "● " }), el("b", { text: (v.supervisor || "—") + " · " + (v.sucursal || "") }), " · " + ctx.fechaCorta(v.fecha) + " " + ctx.hora(v.fecha) + " · " + t.texto]);
        }));
        c.appendChild(div); c.appendChild(lista);
        if (window.L && window.L.map) setTimeout(function () {
            try {
                var m = mapaBase(div), pts = [];
                ctx.sucursales().forEach(function (s) { if (s.lat != null && s.lon != null) { window.L.circleMarker([Number(s.lat), Number(s.lon)], { radius: 5, color: "#8D9299", weight: 2, fillOpacity: .5 }).addTo(m).bindTooltip(esc(s.nombre)); pts.push([Number(s.lat), Number(s.lon)]); } });
                vs.forEach(function (v) {
                    if (!V.posValida({ lat: v.lat, lon: v.lon })) return; var t = V.visitaTono(v), ll = [Number(v.lat), Number(v.lon)]; pts.push(ll);
                    window.L.marker(ll, { icon: pinColor(t.color, String(v.supervisor || "?").trim().charAt(0).toUpperCase()) }).addTo(m).bindPopup("<b>" + esc(v.supervisor) + "</b><br>" + esc(v.sucursal) + "<br>" + esc(ctx.fechaCorta(v.fecha) + " " + ctx.hora(v.fecha)) + "<br>" + esc(t.texto));
                });
                if (pts.length) m.fitBounds(window.L.latLngBounds(pts).pad(0.2)); else m.setView([-16.5, -64.7], 5);
            } catch (e) { div.remove(); }
        }, 0); else div.remove();
        return c;
    }

    window.RUTA_VIVO = { vistaJornada: vistaJornada, vistaDonde: vistaDonde, retomar: retomar, parar: pararVivo, activa: function () { return J.activa; } };
})();
