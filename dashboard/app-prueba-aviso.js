/* Aviso «La app se actualizó» en el portal (solo Dirección; Bolivia y Paraguay, el mismo aviso).
   Cada vez que se publica una versión nueva en la «Vista previa de la app» (../app-prueba/version.json), aparece una franja
   arriba hasta que la persona entra a revisarla (o toca «Ya la vi»). Lo ya visto se recuerda en este navegador.
   El aviso al teléfono lo manda el servidor (functions/app-previa-aviso.js) a quien activó los avisos en Automatizaciones. */
(function () {
    "use strict";
    var K = "cm_app_vista", s = null;
    try { s = JSON.parse(localStorage.getItem("cb_centro_mando") || "null"); } catch (e) {}
    function esDireccion() { try { var x = JSON.parse(localStorage.getItem("cb_centro_mando") || "null"); return !!(x && x.vence > Date.now() && (x.tableros || []).indexOf("direccion") >= 0); } catch (e) { return false; } }
    var franja = document.createElement("div"); franja.className = "apv-aviso"; franja.hidden = true; franja.setAttribute("role", "status");
    var css = document.createElement("style");
    css.textContent = ".apv-aviso{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;padding:10px 16px;background:#121316;color:#E6E7E9;border-bottom:1px solid #2B2E33;border-left:3px solid #E30613;font-size:13px;position:relative;z-index:5}"
        + ".apv-aviso[hidden]{display:none}.apv-aviso b{color:#FFFFFF}.apv-aviso a,.apv-aviso button{font:inherit;font-size:12px;font-weight:600;padding:5px 12px;border:1px solid #5A5F66;background:none;color:#FFFFFF;cursor:pointer;text-decoration:none;border-radius:0}"
        + ".apv-aviso a{background:#E30613;border-color:#E30613}.apv-aviso small{color:#9AA0A6}"
        + "html[data-theme=light] .apv-aviso{background:#FFFFFF;color:#1A1D21;border-bottom-color:#D9DCE1}html[data-theme=light] .apv-aviso b{color:#1A1D21}html[data-theme=light] .apv-aviso button{color:#1A1D21;border-color:#B8BDC5}html[data-theme=light] .apv-aviso small{color:#5A6068}";
    document.head.appendChild(css);
    function colocar() { if (franja.parentNode) return; var a = document.querySelector(".cm-barra"); if (a && a.parentNode) a.parentNode.insertBefore(franja, a.nextSibling); else document.body.insertBefore(franja, document.body.firstChild); }
    function visto() { try { return JSON.parse(localStorage.getItem(K) || "null") || {}; } catch (e) { return {}; } }
    function hace(iso) { var m = Math.round((Date.now() - new Date(iso).getTime()) / 60000); if (!(m >= 0)) return ""; if (m < 2) return "recién"; if (m < 60) return "hace " + m + " min"; var h = Math.round(m / 60); if (h < 24) return "hace " + h + " h"; var d = Math.round(h / 24); return "hace " + d + (d === 1 ? " día" : " días"); }
    function pintar(v) {
        var ya = visto();
        if (!v || !v.commit || ya.commit === v.commit || !esDireccion()) { franja.hidden = true; return; }
        var nuevos = (v.cambios || []).filter(function (c) { return !ya.fecha || Date.parse(c.fecha) > Date.parse(ya.fecha); });
        colocar(); franja.textContent = "";
        var b = document.createElement("b"); b.textContent = "La app se actualizó"; franja.appendChild(b);
        var t = document.createElement("span"); t.textContent = (nuevos.length > 1 ? nuevos.length + " cambios nuevos. Último: " : "") + String(v.mensaje || "").slice(0, 160); franja.appendChild(t);
        var sm = document.createElement("small"); sm.textContent = "versión " + (v.version || "") + " · " + hace(v.fecha); franja.appendChild(sm);
        var a = document.createElement("a"); a.href = "app-prueba.html"; a.textContent = "Revisar ahora"; franja.appendChild(a);
        var x = document.createElement("button"); x.type = "button"; x.textContent = "Ya la vi";
        x.onclick = function () { try { localStorage.setItem(K, JSON.stringify({ commit: v.commit, fecha: v.fecha })); } catch (e) {} franja.hidden = true; };
        franja.appendChild(x); franja.hidden = false;
    }
    function leer() {
        if (!esDireccion()) { franja.hidden = true; return; }
        fetch("../app-prueba/version.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(pintar, function () {});
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", leer); else leer();
    setInterval(function () { if (!document.hidden) leer(); }, 3 * 60000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) leer(); });
})();
