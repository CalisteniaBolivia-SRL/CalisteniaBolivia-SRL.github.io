/* Franja «Propuestas de propaganda» en Marketing (y Dirección): lo que proponen los supervisores para sus sucursales
   (Hoja de ruta → Propuestas). Se aprueba o se descarta acá mismo. Bolivia y Paraguay (sup_propuesta / py_sup_propuesta). */
(function () {
    "use strict";
    if (!window.CMFB || !window.firebase) return;
    var PY = window.CM_PAIS === "paraguay";
    var franja = document.createElement("div");
    franja.className = "pp-aviso"; franja.hidden = true; franja.setAttribute("role", "status");
    var css = document.createElement("style");
    css.textContent = ".pp-aviso{display:flex;flex-direction:column;gap:6px;padding:10px 16px;background:#121316;border-bottom:1px solid #2B2E33;font-size:13px;color:#D6D8DC}.pp-aviso[hidden]{display:none}.pp-aviso b.pp-t{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#E30613}.pp-item{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.pp-item button{font:inherit;font-size:12px;color:#FFFFFF;background:none;border:1px solid #3A3E44;border-radius:0;padding:3px 8px;cursor:pointer}.pp-item small{color:#A4A8AF}";
    document.head.appendChild(css);
    var ancla = document.getElementById("cm-sesion") || document.querySelector(".cm-barra");
    if (ancla && ancla.parentNode) ancla.parentNode.insertBefore(franja, ancla.nextSibling); else document.body.insertBefore(franja, document.body.firstChild);
    function col() { return firebase.firestore().collection((window.CM_PREF || "") + "sup_propuesta"); }
    function responder(p, estado, btns) {
        var r = estado === "rechazada" ? prompt("¿Por qué no va? (le llega al supervisor)", "") : "";
        if (r === null) return;
        btns.forEach(function (b) { b.disabled = true; });
        col().doc(p.id).update({ estado: estado, respuesta: String(r || "").slice(0, 300), respondio: CMFB.nombre() || "", fecha_resp: new Date().toISOString() }).then(leer, function () { btns.forEach(function (b) { b.disabled = false; }); });
    }
    function pintar(l) {
        franja.textContent = "";
        if (!l.length) { franja.hidden = true; return; }
        var t = document.createElement("b"); t.className = "pp-t"; t.textContent = "Propuestas de propaganda de los supervisores (" + l.length + ")"; franja.appendChild(t);
        l.slice(0, 5).forEach(function (p) {
            var d = document.createElement("div"); d.className = "pp-item";
            var s = document.createElement("span"); s.textContent = p.sucursal + " · " + p.titulo; d.appendChild(s);
            var sm = document.createElement("small"); sm.textContent = (p.supervisor || "") + (p.presupuesto ? " · presupuesto " + p.presupuesto : "") + " · " + String(p.idea || "").slice(0, 140); d.appendChild(sm);
            var a = document.createElement("button"); a.type = "button"; a.textContent = "Aprobar";
            var n = document.createElement("button"); n.type = "button"; n.textContent = "No va";
            a.onclick = function () { responder(p, "aprobada", [a, n]); }; n.onclick = function () { responder(p, "rechazada", [a, n]); };
            d.appendChild(a); d.appendChild(n); franja.appendChild(d);
        });
        franja.hidden = false;
    }
    function leer() { return col().where("estado", "==", "propuesta").get().then(function (q) { pintar(q.docs.map(function (x) { return Object.assign({ id: x.id }, x.data()); })); }, function () {}); }
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente() || !(CMFB.tieneRolPais("marketing") || CMFB.tieneRolPais("direccion"))) return;
        leer(); setInterval(function () { if (!document.hidden) leer(); }, 5 * 60000);
    });
})();
