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

    var M = { yo: "", nombre: "", esDir: false, vista: "jornada", sucs: [], rol: { id: "equipo", nombre: "Equipo" } };
    function ctx() {
        return { el: el, col: col, msg: msg, errTxt: errTxt, PY: PY, M: M, pintar: pintar, sucursales: function () { return M.sucs; }, hora: hora, fechaCorta: fechaCorta, soloRol: null, conVisitas: false, rol: function () { return M.rol; } };
    }
    function tabs() {
        var t = $("ub-tabs"); t.textContent = "";
        [["jornada", "Mi jornada" + (window.RUTA_VIVO && RUTA_VIVO.activa() ? " ●" : "")], M.esDir ? ["mapa", "Mapa del equipo"] : null].filter(Boolean).forEach(function (x) {
            var b = el("button", { type: "button", role: "tab", class: M.vista === x[0] ? "is-on" : "", "aria-selected": M.vista === x[0] ? "true" : "false", text: x[1] });
            b.addEventListener("click", function () { M.vista = x[0]; pintar(); }); t.appendChild(b);
        });
    }
    function pintar() {
        tabs(); var v = $("ub-vista"); v.textContent = "";
        if (!window.RUTA_VIVO || !V) { v.appendChild(el("p", { class: "op-vacio", text: "No se pudo cargar. Recargá la página." })); return; }
        if (M.vista !== "mapa") RUTA_VIVO.parar();
        v.appendChild(M.vista === "mapa" ? RUTA_VIVO.vistaDonde(ctx()) : RUTA_VIVO.vistaJornada(ctx()));
    }
    if (PY) $("ub-eyebrow").textContent = "Calistenia Company · Paraguay · Todo el equipo";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP.", "bad"); return; }
        M.yo = CMFB.usuarioKey(); M.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        M.esDir = CMFB.tieneRolPais("direccion");
        M.rol = V.rolDe(function (r) { return CMFB.tieneRolPais(r); });
        var carga = M.esDir ? col("sup_config").doc("general").get().then(function (d) { M.sucs = ((d.exists && d.data().sucursales) || []).filter(function (s) { return s.activa !== false; }); }, function () {}) : Promise.resolve();
        return carga.then(function () { RUTA_VIVO.retomar(ctx()); M.vista = M.esDir && !RUTA_VIVO.activa() ? "mapa" : "jornada"; pintar(); });
    });
})();
