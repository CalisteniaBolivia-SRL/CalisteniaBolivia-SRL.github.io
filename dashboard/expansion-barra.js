/* La barra de pasos de la carpeta «Expansión y franquicias»: la misma en las seis pantallas, para ir de una a otra.
   Solo la ven Dirección y Administración (el franquiciado que entra a «Mi franquicia» no). */
(function () {
    "use strict";
    var s = window.CM_USUARIO, py = window.CM_PAIS === "paraguay", dir = s && (s.tableros || []).indexOf("direccion") >= 0, t = s ? (py ? s.tableros_py || [] : s.tableros || []) : [];
    if (!dir && t.indexOf("direccion") < 0 && t.indexOf("administracion") < 0) return;
    if (document.documentElement.classList.contains("embebido")) return;
    var P = [["plan-expansion.html", "Plan"], ["proyectado.html", "1 · Proyectado"], ["migracion-franquicia.html", "2 · Migración"], ["construir-vender.html", "3 · Construir y vender"], ["vender-franquicias.html", "4 · Franquicias nuevas"], ["franquicias.html", "5 · Franquicias"]];
    var cab = document.querySelector(".op-top"), yo = location.pathname.split("/").pop(); if (!cab) return;
    var st = document.createElement("style"); st.textContent = ".xp-barra{display:flex;gap:0;overflow-x:auto;border:1px solid var(--kl-2A2D31);margin:0 0 12px}.xp-barra a{flex:1 0 auto;text-align:center;padding:9px 12px;font-size:13px;color:var(--kt-A4A8AF);text-decoration:none;white-space:nowrap;border-right:1px solid var(--kl-2A2D31)}.xp-barra a:last-child{border-right:0}.xp-barra a:hover{color:var(--kt-FFFFFF)}.xp-barra a[aria-current]{color:var(--kt-FFFFFF);font-weight:700;box-shadow:inset 0 -2px 0 #E30613}body.fr-presenta .xp-barra{display:none}";
    document.head.appendChild(st);
    var n = document.createElement("nav"); n.className = "xp-barra"; n.setAttribute("aria-label", "Pasos de la expansión");
    P.forEach(function (x) { var a = document.createElement("a"); a.href = x[0] + (py ? "?pais=paraguay" : ""); a.textContent = x[1]; if (x[0] === yo) a.setAttribute("aria-current", "page"); n.appendChild(a); });
    cab.parentNode.insertBefore(n, cab);
    var on = n.querySelector("[aria-current]"); if (on && n.scrollWidth > n.clientWidth) n.scrollLeft = on.offsetLeft - n.offsetLeft - 20;
})();
