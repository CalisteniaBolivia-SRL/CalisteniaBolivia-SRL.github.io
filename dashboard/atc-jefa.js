/* Administración · quién es la Jefa de Atención al Cliente (com_config/atc_jefa; Paraguay: py_com_config). Es la única persona con la
   que las ATC se escriben en «Equipo». El permiso para entrar a «Jefe de ATC» sigue saliendo de su rol del ERP. */
(function () {
    "use strict";
    var caja = document.getElementById("atc-jefa");
    if (!caja || !window.CMFB || window.CM_PAIS === "hybrid") return;
    var pre = window.CM_PAIS === "paraguay" ? "py_" : "";
    function el(t, x, c) { var e = document.createElement(t); if (x != null) e.textContent = x; if (c) e.className = c; return e; }
    var est = el("p", "Cargando…", "cb-note"); est.setAttribute("role", "status");
    var sel = el("select", null, "dash-select"), b = el("button", "Asignar", "cb-btn"); b.type = "button"; sel.setAttribute("aria-label", "Jefa de Atención al Cliente");
    var fila = el("div"); fila.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px"; fila.appendChild(sel); fila.appendChild(b); sel.style.maxWidth = "100%";
    caja.appendChild(el("h2", "Jefa de Atención al Cliente", "cb-h2"));
    caja.appendChild(el("p", "Las ATC solo pueden escribirle a esta persona en «Equipo», no entre ellas.", "cb-note"));
    caja.appendChild(fila); caja.appendChild(est);
    var actual = null;
    CMFB.listo.then(function () {
        /* En Paraguay los otros tableros de Administración todavía muestran el aviso: esto igual se puede usar. */
        var aviso = document.querySelector(".cm-py-aviso"); if (aviso) { caja.style.marginTop = "18px"; aviso.appendChild(caja); }
        if (!CMFB.sesionVigente()) { est.textContent = "Tu sesión venció. Volvé a entrar."; return; }
        var db = firebase.firestore(), gente = {}, campo = pre ? "py" : "bo";
        var leer = function (c, f) { return db.collection(c).get().then(function (q) { q.docs.forEach(function (d) { f(d.id, d.data()); }); }, function () {}); };
        Promise.all([
            leer(pre + "eq_persona", function (k, d) { if (d.nombre) gente[k] = d.nombre; }),
            leer(pre + "com_ejecutiva", function (k, d) { if (d.nombre && Number(d.estado == null ? 1 : d.estado) > 0) gente[k] = d.nombre; }),
            CMFB.tieneRol("direccion") ? leer("cm_usuario", function (k, d) { if (d.nombre && ((d["erp_" + campo] || []).length || d["base_" + campo])) gente[k] = d.nombre; }) : null,
            db.collection(pre + "com_config").doc("atc_jefa").get().then(function (d) { actual = d.exists ? d.data() : null; }, function () {})
        ]).then(function () {
            if (actual && actual.key && !gente[actual.key]) gente[actual.key] = actual.nombre || "Usuario";
            var o = el("option", "Elegir persona…"); o.value = ""; sel.appendChild(o);
            Object.keys(gente).sort(function (x, y) { return gente[x].localeCompare(gente[y]); }).forEach(function (k) { var p = el("option", gente[k]); p.value = k; sel.appendChild(p); });
            sel.value = (actual && actual.key) || ""; decir();
        });
        function decir() { est.textContent = actual && actual.key ? "Hoy es " + (actual.nombre || gente[actual.key]) + "." : "Todavía no hay nadie asignado: las ATC no tienen a quién escribirle. Si no está en la lista, que entre una vez a «Equipo»."; }
        b.addEventListener("click", function () {
            var k = sel.value; if (!k) { est.textContent = "Elegí a una persona."; return; }
            b.disabled = true; est.textContent = "Guardando…";
            var d = { key: k, nombre: gente[k], por: CMFB.usuarioKey(), fecha: CMFB.util.ahora() };
            db.collection(pre + "com_config").doc("atc_jefa").set(d).then(function () { actual = d; decir(); }, function (e) {
                est.textContent = e && e.code === "permission-denied" ? "No se guardó: falta publicar el permiso de Administración para este dato. Mientras tanto lo puede asignar quien tenga el permiso de Jefe de ATC." : "No se guardó: " + ((e && e.message) || e);
            }).then(function () { b.disabled = false; });
        });
    });
})();
