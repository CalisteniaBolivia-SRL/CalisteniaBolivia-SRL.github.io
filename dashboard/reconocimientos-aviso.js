/* Franja «Reconocimientos para publicar» en Marketing (y Dirección): cuando RRHH o un jefe registra un
   reconocimiento en el Diamante del equipo, le llega acá a Marketing para publicarlo en el momento.
   Necesita cm-firebase.js en la página. Bolivia y Paraguay, cada uno con lo suyo (car_publicar / py_car_publicar). */
(function () {
    "use strict";
    if (!window.CMFB || !window.firebase) return;
    var PY = window.CM_PAIS === "paraguay";
    var franja = document.createElement("div");
    franja.className = "tk-aviso rc-aviso"; franja.hidden = true; franja.setAttribute("role", "status");
    var css = document.createElement("style");
    css.textContent = ".rc-aviso{display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center;padding:10px 16px;background:#121316;border-bottom:1px solid #2B2E33;font-size:13px;color:#D6D8DC}.rc-aviso[hidden]{display:none}.rc-aviso b{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#E30613}.rc-aviso .rc-item{display:inline-flex;gap:8px;align-items:center;border-left:1px solid #3A3E44;padding-left:10px}.rc-aviso .rc-item button{font:inherit;font-size:12px;color:#FFFFFF;background:none;border:1px solid #3A3E44;border-radius:0;padding:3px 8px;cursor:pointer}";
    document.head.appendChild(css);
    var ancla = document.getElementById("cm-sesion") || document.querySelector(".cm-barra");
    if (ancla && ancla.parentNode) ancla.parentNode.insertBefore(franja, ancla.nextSibling); else document.body.insertBefore(franja, document.body.firstChild);
    function col() { return firebase.firestore().collection((window.CM_PREF || "") + "car_publicar"); }
    function pintar(l) {
        franja.textContent = "";
        if (!l.length) { franja.hidden = true; return; }
        var b = document.createElement("b"); b.textContent = "Reconocimientos para publicar"; franja.appendChild(b);
        l.slice(0, 6).forEach(function (r) {
            var s = document.createElement("span"); s.className = "rc-item";
            s.textContent = r.nombre + (r.sucursal ? " (" + r.sucursal + ")" : "") + ": " + String(r.motivo || "").slice(0, 120);
            var btn = document.createElement("button"); btn.type = "button"; btn.textContent = "Publicado";
            btn.onclick = function () {
                btn.disabled = true;
                col().doc(r.id).update({ estado: "publicado", publicado_por: CMFB.usuarioKey(), fecha_pub: new Date().toISOString() }).then(leer, function () { btn.disabled = false; });
            };
            s.appendChild(btn); franja.appendChild(s);
        });
        franja.hidden = false;
    }
    function leer() { return col().where("estado", "==", "pendiente").get().then(function (q) { pintar(q.docs.map(function (x) { return Object.assign({ id: x.id }, x.data()); })); }, function () {}); }
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente() || !(CMFB.tieneRolPais("marketing") || CMFB.tieneRolPais("direccion"))) return;
        leer(); setInterval(function () { if (!document.hidden) leer(); }, 5 * 60000);
    });
})();
