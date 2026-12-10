/* Aviso de versión nueva de la app Capitalcorp (Android). El contenido del centro de mando se actualiza solo; esto avisa
   cuando cambia el envoltorio (ícono, nombre, mejoras de la app) para instalar el APK nuevo encima (mismo ícono, sin perder nada).
   La app se abre con ?app=<versión instalada>; en el navegador común no hace nada. */
(function () {
    "use strict";
    var q = new URLSearchParams(location.search), K = "cm_app_v", inst = 0;
    try {
        if (q.has("app")) { inst = parseInt(q.get("app"), 10) || 1; localStorage.setItem(K, String(inst)); }
        else inst = parseInt(localStorage.getItem(K) || "0", 10) || 0;
        if (!inst && /^android-app:\/\//.test(document.referrer || "")) { inst = 1; localStorage.setItem(K, "1"); }   // versión 1 abría sin marca
    } catch (e) {}
    if (!inst) return;
    fetch("app/version.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (v) {
        if (!v || !(v.versionCode > inst)) return;
        try { if (sessionStorage.getItem("cm_app_aviso") === String(v.versionCode)) return; } catch (e) {}
        var b = document.createElement("div"); b.setAttribute("role", "status");
        b.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:99999;background:var(--kb-000000);color:var(--kt-FFFFFF);border-top:3px solid #E30613;padding:12px 16px;font:14px/1.4 'Segoe UI',Roboto,Arial,sans-serif;display:flex;gap:12px;align-items:center;justify-content:space-between";
        var t = document.createElement("span"); t.textContent = "Hay una versión nueva de la app Capitalcorp (" + v.versionName + ").";
        var a = document.createElement("a"); a.href = "app/" + v.apk; a.textContent = "Actualizar"; a.setAttribute("download", "");
        a.style.cssText = "background:#E30613;color:#fff;text-decoration:none;padding:8px 14px;font-weight:600;text-transform:uppercase;letter-spacing:.05em;font-size:12px";
        var x = document.createElement("button"); x.type = "button"; x.textContent = "Después"; x.style.cssText = "background:none;border:1px solid var(--kl-34373C);color:var(--kt-C4C8CE);padding:8px 10px;font-size:12px;cursor:pointer";
        x.onclick = function () { try { sessionStorage.setItem("cm_app_aviso", String(v.versionCode)); } catch (e) {} b.remove(); };
        var d = document.createElement("span"); d.style.cssText = "display:flex;gap:8px"; d.appendChild(a); d.appendChild(x);
        b.appendChild(t); b.appendChild(d); document.body.appendChild(b);
    }).catch(function () {});
})();
