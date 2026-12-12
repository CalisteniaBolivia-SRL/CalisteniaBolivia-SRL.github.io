/* =====================================================================================================
   Ubicación del equipo · pantalla. Bolivia y Paraguay (?pais=paraguay), el mismo módulo.
   - «Mi jornada»: cualquier persona con sesión del ERP empieza y termina su jornada (ver ruta-vivo.js).
   - «Mapa del equipo»: Dirección ve a todos los que están en jornada, con filtro por cargo.
   Los datos: ub_vivo / py_ub_vivo, un documento por persona con su última posición.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", V = window.RUTA_VIVO_LOGICA;
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) {
            var v = attrs[k];
            if (k === "text") e.textContent = v; else if (k === "class") e.className = v;
            else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v);
            else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v);
        });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario no tiene permiso para esto." : (e && e.message) || String(e); }
    function col(n) { return firebase.firestore().collection((PY ? "py_" : "") + n); }
    function hora(iso) { var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString(PY ? "es-PY" : "es-BO", { hour: "2-digit", minute: "2-digit" }); }
    function fechaCorta(iso) { var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString(PY ? "es-PY" : "es-BO", { day: "numeric", month: "short" }); }

    /* Compuerta de ubicación: para usar esta sección el GPS tiene que estar abierto. Un solo botón para aceptar; no se guarda nada acá. */
    var G = { ok: false, motivo: "", probando: false };
    function leer(cb, viejo) {
        if (!navigator.geolocation) { cb(false, "Este celular o navegador no permite leer la ubicación."); return; }
        navigator.geolocation.getCurrentPosition(function () { cb(true, ""); }, function (e) {
            if (e && e.code === 1) cb(false, "denegado");
            else if (e && e.code === 2) cb(false, "apagado");
            else cb(true, "");   /* tardó de más: no se bloquea por eso */
        }, { enableHighAccuracy: false, maximumAge: viejo || 0, timeout: 15000 });
    }
    function verificar(luego) {
        if (G.probando) return; G.probando = true;
        leer(function (ok, motivo) { G.probando = false; var cambio = ok !== G.ok || motivo !== G.motivo; G.ok = ok; G.motivo = motivo; if (luego) luego(); else if (cambio) pintar(); }, 60000);
    }
    function vistaCompuerta() {
        var denegado = G.motivo === "denegado", apagado = G.motivo === "apagado";
        var c = el("section", { class: "op-card" }, [el("h2", { text: "Para entrar tenés que dar permiso de ubicación" })]);
        c.appendChild(el("p", { text: "Es obligatorio tener el GPS abierto para usar esta sección." }));
        if (denegado) c.appendChild(el("p", { class: "op-muted", text: "Tu navegador tiene la ubicación bloqueada para esta página. Tocá el candado de la barra de arriba, elegí «Permitir» en Ubicación y volvé a tocar el botón." }));
        else if (apagado) c.appendChild(el("p", { class: "op-muted", text: "El GPS del celular está apagado. Prendelo y volvé a tocar el botón." }));
        else if (G.motivo) c.appendChild(el("p", { class: "op-muted", text: G.motivo }));
        c.appendChild(el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn is-fuerte", text: "Dar permiso", onclick: function () { verificar(function () { pintar(); }); } })]));
        return c;
    }
    document.addEventListener("visibilitychange", function () { if (!document.hidden) verificar(); });
    try { if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: "geolocation" }).then(function (p) { p.onchange = function () { verificar(); }; }, function () {}); } catch (x) {}
    var M = { yo: "", nombre: "", esDir: false, vista: "jornada", sucs: [], rol: { id: "equipo", nombre: "Equipo" } };
    function ctx() {
        return { el: el, col: col, msg: msg, errTxt: errTxt, PY: PY, M: M, pintar: pintar, sucursales: function () { return M.sucs; }, hora: hora, fechaCorta: fechaCorta, soloRol: null, conVisitas: false, rol: function () { return M.rol; } };
    }
    function tabs() {
        var t = $("ub-tabs"); t.textContent = "";
        [["jornada", "Mi jornada" + (window.RUTA_VIVO && RUTA_VIVO.activa() ? " ●" : "")], M.esDir ? ["mapa", "Mapa del equipo"] : null, M.esDir ? ["ingresos", "Ingresos"] : null].filter(Boolean).forEach(function (x) {
            var b = el("button", { type: "button", role: "tab", class: M.vista === x[0] ? "is-on" : "", "aria-selected": M.vista === x[0] ? "true" : "false", text: x[1] });
            b.addEventListener("click", function () { M.vista = x[0]; pintar(); }); t.appendChild(b);
        });
    }
    function pintar() {
        var v = $("ub-vista"); v.textContent = "";
        if (!G.ok) { $("ub-tabs").textContent = ""; v.appendChild(vistaCompuerta()); return; }
        tabs();
        if (!window.RUTA_VIVO || !V) { v.appendChild(el("p", { class: "op-vacio", text: "No se pudo cargar. Recargá la página." })); return; }
        if (M.vista !== "mapa") RUTA_VIVO.parar();
        v.appendChild(M.vista === "mapa" ? RUTA_VIVO.vistaDonde(ctx()) : M.vista === "ingresos" ? vistaIngresos() : RUTA_VIVO.vistaJornada(ctx()));
    }
    /* Dirección: quién registró su ingreso en un día, a qué hora y desde dónde (sucursal más cercana). */
    function vistaIngresos() {
        var c = el("section", { class: "op-card" }, [el("h2", { text: "Ingresos del día" })]);
        var f = el("input", { type: "date", value: M.dia || V.diaLocal(Date.now(), PY) });
        var lista = el("div", {});
        c.appendChild(el("label", { class: "op-muted" }, ["Día: ", f])); c.appendChild(lista);
        function cargar() {
            M.dia = f.value; lista.textContent = "Cargando…";
            col("ub_ingreso").where("dia", "==", f.value).get().then(function (q) {
                var ds = q.docs.map(function (d) { return d.data(); }).sort(function (a, b) { return String(a.fecha).localeCompare(String(b.fecha)); });
                lista.textContent = "";
                if (!ds.length) { lista.appendChild(el("p", { class: "op-vacio", text: "Nadie registró su ingreso ese día." })); return; }
                lista.appendChild(el("p", { class: "op-muted", text: ds.length + (ds.length === 1 ? " persona registró" : " personas registraron") + " su ingreso." }));
                var tb = el("tbody", {});
                ds.forEach(function (d) {
                    var cer = V.cercana({ lat: d.lat, lon: d.lon }, M.sucs), donde = cer ? (cer.en_sucursal ? "En " : "Cerca de ") + cer.nombre + " (" + cer.dist_m + " m)" : "—";
                    tb.appendChild(el("tr", {}, [el("td", { text: d.nombre || "—" }), el("td", { text: d.rol_nombre || "Equipo" }), el("td", { text: hora(d.fecha) }), el("td", { text: donde })]));
                });
                lista.appendChild(el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, ["Persona", "Cargo", "Hora", "Dónde"].map(function (t) { return el("th", { text: t }); }))]), tb]));
            }, function (e) { lista.textContent = ""; lista.appendChild(el("p", { class: "op-msg is-bad", text: errTxt(e) })); });
        }
        f.addEventListener("change", cargar); cargar();
        return c;
    }
    if (PY) $("ub-eyebrow").textContent = "Calistenia Company · Paraguay · Todo el equipo";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP.", "bad"); return; }
        M.yo = CMFB.usuarioKey(); M.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        M.esDir = CMFB.tieneRolPais("direccion");
        M.rol = V.rolDe(function (r) { return CMFB.tieneRolPais(r); });
        /* Las ubicaciones salen del Mapa del grupo (ub_sedes), que configura Dirección; si todavía no está publicado, de la config de la ruta. */
        var carga = firebase.firestore().collection("ub_sedes").doc(PY ? "paraguay" : "bolivia").get().then(function (d) {
            M.sucs = d.exists ? (d.data().lugares || []).map(function (x) { return { nombre: x.nombre, lat: x.lat, lon: x.lon, key: x.ref || x.nombre }; }) : [];
        }, function () {}).then(function () {
            if (M.sucs.length || !M.esDir) return;
            return col("sup_config").doc("general").get().then(function (d) { M.sucs = ((d.exists && d.data().sucursales) || []).filter(function (s) { return s.activa !== false; }); }, function () {});
        });
        return carga.then(function () { M.vista = M.esDir && !RUTA_VIVO.activa() ? "mapa" : "jornada"; verificar(function () { if (G.ok) RUTA_VIVO.retomar(ctx()); pintar(); }); });
    });
})();
