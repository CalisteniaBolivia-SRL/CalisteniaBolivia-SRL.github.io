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
    var vivoUnsub = null, mapaVivo = null, mapaVisitas = null;
    var JG = function () { return window.JORNADA; };

    function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
    function hora(iso) { try { return new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso)); } catch (e) { return ""; } }
    /* La jornada vive en jornada-global.js (una sola para todas las pantallas); acá solo se muestra y se manejan los botones. */
    function retomar(ctx) { if (JG()) { JG().sucursales(ctx.sucursales); JG().retomar(); } }

    /* ---------- Mi jornada ---------- */
    function vistaJornada(ctx) {
        var el = ctx.el, G = JG();
        var c = el("section", { class: "op-card" }, [el("h2", { text: "Mi jornada" })]);
        if (!G) { c.appendChild(el("p", { class: "op-vacio", text: "No se pudo cargar. Recargá la página." })); return c; }
        G.sucursales(ctx.sucursales);
        G.alCambiar(function () { if (document.body.contains(c)) ctx.pintar(); });
        c.appendChild(el("p", { class: "op-muted", text: "Tu jornada empieza al registrar tu ingreso. Mientras dura, tu celular le manda tu ubicación a Dirección cada pocos minutos, y deja de hacerlo apenas la terminás. Solo se guarda tu última posición, no un historial de recorridos. Tiene que estar abierta alguna página del centro de mando: si bloqueás el celular o la cerrás, se corta." }));
        if (G.ingreso()) c.appendChild(el("p", { class: "op-muted", text: "Ingreso de hoy registrado a las " + hora(G.ingreso()) + "." }));
        if (G.activa()) {
            c.appendChild(el("p", { class: "rt-ok", text: "● Jornada en curso desde las " + hora(G.inicio()) + (G.enviadas() ? " · ubicación enviada " + G.enviadas() + (G.enviadas() === 1 ? " vez" : " veces") : " · buscando tu ubicación…") }));
            c.appendChild(el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn is-fuerte", text: "Terminar jornada", onclick: function () { G.terminar(false).then(function () { ctx.msg("Jornada terminada. Ya no se manda tu ubicación.", "ok"); ctx.pintar(); }); } })]));
            c.appendChild(el("p", { class: "op-muted", text: "Podés moverte entre pantallas del centro de mando: la jornada sigue. Al terminar, tocá «Terminar jornada»." }));
        } else {
            var chk = el("input", { type: "checkbox", id: "vv-acepto" });
            var b = el("button", { type: "button", class: "op-btn is-fuerte", text: "Registrar ingreso y empezar jornada", disabled: true });
            chk.addEventListener("change", function () { b.disabled = !chk.checked; });
            b.addEventListener("click", function () { if (chk.checked) { b.disabled = true; b.textContent = "Buscando tu ubicación… (hasta 15 s)"; G.empezar(function () { ctx.pintar(); }); } });
            c.appendChild(el("label", { class: "rt-chk" }, [chk, "Entiendo que se guarda la hora y el lugar de mi ingreso del día, y que mi ubicación se comparte con Dirección solo mientras dura mi jornada. Estoy de acuerdo."]));
            c.appendChild(el("div", { class: "op-acc" }, [b]));
        }
        if (G.error()) c.appendChild(el("p", { class: "op-msg is-bad", text: G.error() }));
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
        var tb = el("tbody"), tabla = el("div", { class: "op-scroll" }, [el("table", { class: "rt-tabla" }, [el("thead", {}, [el("tr", {}, [ctx.soloRol ? "Supervisor" : "Persona", "Estado", "Cerca de", "Último módulo que vio", "Hora", "", ""].map(function (x) { return el("th", { text: x }); }))]), tb])]);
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
        var docsUlt = null, tels = {}, pedidos = {};
        /* Teléfono de cada persona (guardado al ingresar con el ERP, en cm_usuario; solo lo lee Dirección). */
        function waLink(t) {
            var d = String(t || "").replace(/\D/g, "");
            if (ctx.PY) { if (d.indexOf("595") !== 0) { d = d.replace(/^0+/, ""); if (d.length === 9) d = "595" + d; } } else if (d.length === 8) d = "591" + d;
            return d.length >= 11 ? "https://wa.me/" + d : "";
        }
        function traerTel(docs) {
            docs.forEach(function (d) {
                var k = d.key_usuario; if (!k || pedidos[k] || !window.firebase) return; pedidos[k] = 1;
                try { firebase.firestore().collection("cm_telefonos").doc(k).get().then(function (x) { if (x.exists && x.data().telefono) { tels[k] = x.data().telefono; if (docsUlt) dibujar(docsUlt); } }, function () {}); } catch (e) {}
            });
        }
        function dibujar(docs) {
            docsUlt = docs; traerTel(docs); var ahora = Date.now(); tb.textContent = "";
            if (sel) { var roles = {}; docs.forEach(function (d) { roles[d.rol || "equipo"] = d.rol_nombre || "Equipo"; });
                var tiene = Array.prototype.map.call(sel.options, function (o) { return o.value; });
                Object.keys(roles).forEach(function (k) { if (tiene.indexOf(k) < 0) sel.appendChild(el("option", { value: k, text: roles[k] })); }); }
            var lista = docs.filter(function (d) { return !filtro || d.rol === filtro; }).sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });
            if (capa) capa.clearLayers(); var pts = [];
            if (!lista.length) tb.appendChild(el("tr", {}, [el("td", { colspan: "7", class: "op-muted", text: (filtro ? "Nadie de ese cargo empezó su jornada." : "Todavía nadie empezó su jornada.") })]));
            lista.forEach(function (d) {
                var e = V.estado(d, ahora, hora(d.fecha)), ll = [Number(d.lat), Number(d.lon)];
                if (!d.sucursal_cercana && sucs.length) { var cc = V.cercana({ lat: d.lat, lon: d.lon }, sucs); if (cc) { d.sucursal_cercana = cc.nombre; d.dist_m = cc.dist_m; } }
                var cerca = d.sucursal_cercana ? (d.dist_m <= V.EN_SUCURSAL_M ? "En " + d.sucursal_cercana : "A " + (d.dist_m >= 1000 ? (Math.round(d.dist_m / 100) / 10) + " km" : d.dist_m + " m") + " de " + d.sucursal_cercana) : "—";
                var conPos = V.posValida({ lat: d.lat, lon: d.lon }) && Math.abs(Number(d.lat)) > 0.001;
                tb.appendChild(el("tr", {}, [el("td", {}, [el("b", { text: d.nombre || "—" }), ctx.soloRol ? null : el("small", { class: "op-muted", text: " · " + (d.rol_nombre || "Equipo") })]), el("td", {}, [el("span", { style: "color:" + e.color, text: "● " }), e.texto]), el("td", { text: cerca }), el("td", { text: d.modulo ? d.modulo + (d.modulo_fecha ? " · " + hora(d.modulo_fecha) : "") : "—" }), el("td", { text: hora(d.fecha) }),
                    el("td", {}, [conPos ? el("a", { href: "https://www.google.com/maps?q=" + ll[0] + "," + ll[1], target: "_blank", rel: "noopener", text: "Ver en Maps" }) : null]),
                    el("td", {}, [waLink(tels[d.key_usuario]) ? el("a", { href: waLink(tels[d.key_usuario]), target: "_blank", rel: "noopener", text: "WhatsApp" }) : el("span", { class: "op-muted", text: "Sin teléfono" })])]));
                if (capa && conPos) { capa.addLayer(window.L.marker(ll, { icon: pinColor(e.color, String(d.nombre || "?").trim().charAt(0).toUpperCase()) }).bindPopup("<b>" + esc(d.nombre) + "</b>" + (ctx.soloRol ? "" : "<br>" + esc(d.rol_nombre || "")) + "<br>" + esc(e.texto) + "<br>" + esc(cerca) + "<br>Último módulo: " + esc(d.modulo || "—") + "<br>" + esc(hora(d.fecha)))); pts.push(ll); }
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

    window.RUTA_VIVO = { vistaJornada: vistaJornada, vistaDonde: vistaDonde, retomar: retomar, parar: pararVivo, activa: function () { return !!(JG() && JG().activa()); } };
})();
