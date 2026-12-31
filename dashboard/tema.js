/* Tema oscuro / blanco del centro de mando. OSCURO (negro) por defecto, siempre; quien quiere blanco lo cambia con el botón de abajo a la derecha. */
(function () {
    var K = "cm_tema_v2", R = document.documentElement;
    function leer() { try { return localStorage.getItem(K) === "blanco" ? "light" : "dark"; } catch (e) { return "dark"; } }
    function poner(t) {
        R.setAttribute("data-theme", t);
        var m = document.querySelector('meta[name="theme-color"]');
        if (m) m.setAttribute("content", t === "light" ? "#F4F5F7" : "#09090A");
        var b = document.getElementById("tema-btn");
        if (b) { b.textContent = t === "light" ? "\u263E" : "\u2600"; b.title = t === "light" ? "Pasar a modo oscuro" : "Pasar a modo blanco"; b.setAttribute("aria-label", b.title); }
    }
    poner(leer());
    function boton() {
        if (document.getElementById("tema-btn") || !document.body) return;
        var b = document.createElement("button");
        b.id = "tema-btn"; b.type = "button"; b.className = "tema-btn";
        b.onclick = function () {
            var n = R.getAttribute("data-theme") === "light" ? "dark" : "light";
            try { localStorage.setItem(K, n === "dark" ? "oscuro" : "blanco"); } catch (e) {}
            poner(n);
        };
        document.body.appendChild(b); poner(R.getAttribute("data-theme"));
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boton); else boton();
    window.addEventListener("storage", function (e) { if (e.key === K) poner(leer()); });
})();
/* Velocidad: abre antes la conexión con la base de datos y, al acercar el mouse (o tocar) un enlace a otro módulo, baja esa página por adelantado. */
(function () {
    try {
        var l = document.createElement("link"); l.rel = "preconnect"; l.href = "https://firestore.googleapis.com"; l.crossOrigin = "anonymous"; document.head.appendChild(l);
        if (!window.HTMLScriptElement || !HTMLScriptElement.supports || !HTMLScriptElement.supports("speculationrules")) return;
        var s = document.createElement("script"); s.type = "speculationrules";
        s.textContent = JSON.stringify({ prefetch: [{ where: { and: [{ href_matches: "/dashboard/*" }, { not: { href_matches: "/dashboard/app/*" } }] }, eagerness: "moderate" }] });
        document.head.appendChild(s);
    } catch (e) {}
})();
/* Aviso de ubicación (franja que no bloquea; reemplaza a la compuerta que trabó a todos el 15/12/2026): se carga sola en todos los módulos. */
(function () {
    try {
        var cs = document.currentScript; if (!cs || !cs.src) return;
        var n = document.createElement("script"); n.src = cs.src.replace(/tema\.js.*$/, "compuerta-ubicacion.js?v=12"); n.defer = true;
        document.head.appendChild(n);
    } catch (e) {}
})();
