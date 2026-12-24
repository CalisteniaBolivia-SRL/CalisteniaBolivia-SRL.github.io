/* =====================================================================================================
   Sucursales del supervisor (las que le asignó Dirección en Hoja de ruta → Configurar).
   Se incluye en los módulos en vivo de Supervisores («Sucursales y entrenadores», «Quién entrena») para que cada
   supervisor vea solo SUS sucursales. Dirección y Administración siguen viendo todas.
   window.CM_ZONA = { esSup, listo (promesa → [nombres normalizados] o null), nombres, filtra(nombre) → bool, norm }
   Bolivia y Paraguay: (py_)sup_config/general. Necesita firebase + cm-firebase.js cargados antes.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay";
    function norm(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^sucursal\s+/, "").replace(/\s+/g, " ").trim(); }
    var s = window.CM_USUARIO; if (!s) { try { s = JSON.parse(localStorage.getItem("cb_centro_mando") || "null"); } catch (e) {} }
    var t = s ? (s.tableros || []).concat(PY ? (s.tableros_py || []) : []) : [];
    var ve = function (x) { return t.indexOf(x) >= 0; };
    var api = { esSup: ve("supervision") && !ve("direccion") && !ve("administracion"), nombres: null, norm: norm };
    api.filtra = function (n) { return !api.esSup || !api.nombres || api.nombres.indexOf(norm(n)) >= 0; };
    function sinFiltro() { api.esSup = false; api.nombres = null; return null; }
    if (!api.esSup || !window.firebase || !window.CMFB) { api.esSup = false; api.listo = Promise.resolve(null); }
    else api.listo = CMFB.listo.then(function () {
        if (!CMFB.tieneRolPais("supervision") || CMFB.tieneRolPais("direccion") || CMFB.tieneRolPais("administracion")) return sinFiltro();
        var yo = CMFB.usuarioKey();
        return firebase.firestore().collection((PY ? "py_" : "") + "sup_config").doc("general").get().then(function (d) {
            var c = d.exists ? d.data() : {}, as = c.asignacion || {}, l = [];
            (c.sucursales || []).forEach(function (x) { if (x.activa !== false && as[x.key] === yo) [x.nombre, x.nombre_erp].forEach(function (n) { if (n && l.indexOf(norm(n)) < 0) l.push(norm(n)); }); });
            api.nombres = l; return l;
        });
    }).catch(sinFiltro);
    window.CM_ZONA = api;
})();
