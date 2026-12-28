/* Portal: cuando un módulo no abre por falta de permiso vuelve acá con ?sin=<permiso>. Antes volvía sin decir nada y parecía
   que el botón no andaba; ahora se explica qué falta y quién lo resuelve. Bolivia y Paraguay (y Hybrid). */
(function () {
    "use strict";
    var q = new URLSearchParams(location.search), sin = q.get("sin");
    if (!sin || !/^[a-z_]{2,30}$/.test(sin)) return;
    var NOMBRES = { direccion: "Dirección", administracion: "Administración", contabilidad: "Contabilidad", supervision: "Supervisión", marketing: "Marketing", rrhh: "Recursos Humanos", atencion: "Atención al Cliente", atc: "Atención al Cliente", jefe_atc: "Jefatura de ATC", mantenimiento: "Mantenimiento", legal: "Legal", reportes: "Reportes", muro: "Torre de control", plan_clases: "Supervisión", rendimiento: "Supervisión o RRHH", meta: "Marketing o Supervisión" };
    q.delete("sin");
    try { history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash); } catch (e) {}
    function poner() {
        ["portal", "portal-py", "portal-hy"].forEach(function (id) {
            var p = document.getElementById(id); if (!p) return;
            var d = document.createElement("div"); d.className = "cm-sin-permiso"; d.setAttribute("role", "alert");
            d.style.cssText = "display:flex;gap:12px;align-items:flex-start;justify-content:space-between;margin:0 0 18px;padding:12px 14px;font-size:14px;line-height:1.45;color:var(--kt-FFFFFF,#fff);background:var(--kb-16181B,#16181b);border:1px solid var(--kl-2B2E33,#2b2e33);border-left:3px solid #E30613";
            var t = document.createElement("span");
            t.textContent = "Ese módulo no se abrió: a tu usuario le falta el permiso de " + (NOMBRES[sin] || "ese módulo") + ". Salí y volvé a entrar; si sigue igual, avisale a Dirección (se da en Roles).";
            var b = document.createElement("button"); b.type = "button"; b.textContent = "Cerrar";
            b.style.cssText = "font:inherit;font-size:13px;flex:none;cursor:pointer;padding:4px 10px;color:inherit;background:transparent;border:1px solid var(--kl-3A3E44,#3a3e44)";
            b.onclick = function () { document.querySelectorAll(".cm-sin-permiso").forEach(function (x) { x.remove(); }); };
            d.appendChild(t); d.appendChild(b); p.insertBefore(d, p.firstChild);
        });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", poner); else poner();
})();
