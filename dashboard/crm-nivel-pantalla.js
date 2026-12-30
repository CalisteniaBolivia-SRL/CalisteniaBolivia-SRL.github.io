/* CRM · niveles en la pantalla de cada módulo (va después de crm-niveles.js y cm-firebase.js). Lo que manda son las reglas y el servidor:
   acá solo se avisa el nivel, se esconden los botones marcados (data-op / data-tot = sección) y se explica por qué algo no se guarda.
   Uso: <script src="crm-nivel-pantalla.js" data-secciones="atencion ventas"></script> */
(function () {
    "use strict";
    var N = window.CRM_NIV; if (!N) return;
    var yo = document.currentScript, MIAS = ((yo && yo.getAttribute("data-secciones")) || "").split(/\s+/).filter(function (x) { return N.por[x]; }), PAIS = window.CM_PAIS === "paraguay" ? "paraguay" : "bolivia";
    /* Colección (sin py_) → [sección, nivel mínimo para poder escribir algo ahí]. El detalle fino está en firestore.rules. */
    var TABLA = { com_gestion: ["atencion", 2], com_asignacion: ["atencion", 2], com_cola: ["atencion", 2], com_tarea: ["atencion", 2], com_campana: ["atencion", 3], com_guion: ["atencion", 3], com_fid_config: ["atencion", 3], com_fid_contacto: ["atencion", 2],
        com_config: ["atencion", 1], com_ejecutiva: ["atencion", 1], com_pago: ["atencion", 1], com_corte: ["atencion", 1], com_comision_anulada: ["atencion", 3], co_foto_lista: ["atencion", 2], crm_reclamo: ["atencion", 2], rh_sugerencia: ["atencion", 2],
        ref_inscripcion: ["ventas", 2], ref_pago: ["ventas", 2], ref_publico: ["ventas", 3], ref_config: ["ventas", 3], ads_lead: ["marketing", 2], ads_config: ["marketing", 3],
        rs_conversacion: ["conversaciones", 2], rs_mensaje: ["conversaciones", 2], rs_comentario: ["conversaciones", 2], rs_config: ["conversaciones", 3], rs_cuenta: ["conversaciones", 3], rs_token: ["conversaciones", 3], rs_vinculo: ["conversaciones", 3], mc_api: ["conversaciones", 3], mc_cfg: ["conversaciones", 3], mc_clave: ["conversaciones", 3],
        adm_tarea: ["tareas", 2], auto_renov: ["automatizaciones", 2], auto_tarea: ["automatizaciones", 2], cobro_qr: ["cobros", 3], crm_propuesta: ["cobros", 2], com_meta: ["reportes", 3] };
    var mapa = {};
    try { var r = JSON.parse(localStorage.getItem("cm_por_rol") || "null"), u = window.CM_USUARIO || JSON.parse(localStorage.getItem("cb_centro_mando") || "null"); if (r && u && u.key_usuario && String(r.uid) === String(u.key_usuario)) mapa = r.niveles || {}; } catch (e) {}
    function nivel(sec, pais) { return N.de({ niv: mapa.bolivia, niv_py: mapa.paraguay }, pais || PAIS, sec); }
    function texto(sec, pais) { var n = nivel(sec, pais); return n === 1 ? "Tu rol puede mirar «" + N.por[sec].nombre + "», pero no cambiar nada." : "Tu rol puede trabajar en «" + N.por[sec].nombre + "», pero ese cambio lo hace quien tiene el nivel Total."; }
    window.CRM_NIVEL = { nivel: nivel, opera: function (s) { return nivel(s) >= 2; }, total: function (s) { return nivel(s) >= 3; }, texto: texto };
    var bajas = N.SECCIONES.filter(function (s) { return nivel(s.id) < 3 || nivel(s.id, "bolivia") < 3 || nivel(s.id, "paraguay") < 3; });
    if (!bajas.length) return;
    var css = N.SECCIONES.map(function (s) { var n = nivel(s.id); return (n < 2 ? '[data-op="' + s.id + '"],' : "") + (n < 3 ? '[data-tot="' + s.id + '"],' : ""); }).join("").replace(/,$/, "");
    var st = document.createElement("style");
    st.textContent = (css ? css + "{display:none!important}" : "") + ".niv-aviso{margin:0 0 16px;padding:8px 16px;border:1px solid var(--kl-3A3E44);border-left:4px solid var(--kt-D9AE5B);background:var(--kb-16181B);color:var(--kt-FFFFFF);font-size:16px;line-height:1.45}";
    document.head.appendChild(st);
    document.addEventListener("DOMContentLoaded", function () {
        var l = MIAS.filter(function (x) { return nivel(x) < 3; }), donde = document.querySelector("main"); if (!l.length || !donde) return;
        var p = document.createElement("p"); p.className = "niv-aviso"; p.setAttribute("role", "note");
        p.textContent = l.map(function (x) { return N.por[x].nombre + ": " + (nivel(x) === 1 ? "solo lectura" : "podés trabajar, sin cambiar la configuración ni repartir") + "."; }).join(" ") + " Lo eligió Dirección para tu rol.";
        donde.insertBefore(p, donde.firstChild);
    });
    /* Lo que las reglas van a rechazar se explica en palabras, en el mismo lugar donde el módulo ya muestra sus errores. */
    function de(ref) { var c = String((ref && ref.path) || "").split("/")[0], py = c.indexOf("py_") === 0, d = TABLA[py ? c.slice(3) : c]; return d ? { sec: d[0], min: d[1], pais: py ? "paraguay" : /^(rs|mc)_|^com_meta$/.test(c) ? PAIS : "bolivia" } : null; }
    function no(d) { var e = new Error(texto(d.sec, d.pais)); e.nivel = true; return e; }
    function envolver(P, m, ref) {
        var f = P && P[m]; if (!f) return;
        P[m] = function () {
            var d = de(ref(this)); if (!d || nivel(d.sec, d.pais) > 2) return f.apply(this, arguments);
            if (nivel(d.sec, d.pais) < d.min) return Promise.reject(no(d));
            return f.apply(this, arguments).catch(function (e) { throw e && e.code === "permission-denied" ? no(d) : e; });
        };
    }
    try {
        var F = window.firebase && firebase.firestore; if (!F) return;
        ["set", "update", "delete"].forEach(function (m) { envolver(F.DocumentReference && F.DocumentReference.prototype, m, function (t) { return t; }); });
        envolver(F.CollectionReference && F.CollectionReference.prototype, "add", function (t) { return t; });
        /* Lotes: se recuerda la sección más limitada que tocan. */
        var B = F.WriteBatch && F.WriteBatch.prototype; if (!B) return;
        ["set", "update", "delete"].forEach(function (m) { var f = B[m]; B[m] = function (ref) { var d = de(ref); if (d && nivel(d.sec, d.pais) < 3 && (!this.__niv || nivel(d.sec, d.pais) < d.min)) this.__niv = d; return f.apply(this, arguments); }; });
        var c = B.commit; B.commit = function () { var d = this.__niv; if (!d) return c.apply(this, arguments); if (nivel(d.sec, d.pais) < d.min) return Promise.reject(no(d)); return c.apply(this, arguments).catch(function (e) { throw e && e.code === "permission-denied" ? no(d) : e; }); };
    } catch (e) { console.warn("niveles", e.message); }
})();
