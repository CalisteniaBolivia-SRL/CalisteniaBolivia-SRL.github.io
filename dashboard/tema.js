/* Tema blanco / oscuro del centro de mando. Blanco por defecto; cada persona lo cambia con el botón de abajo a la derecha. */
(function () {
    var K = "cm_tema", R = document.documentElement;
    function leer() { try { return localStorage.getItem(K) === "oscuro" ? "dark" : "light"; } catch (e) { return "light"; } }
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
/* Compuerta de ubicación del centro de mando (obligatoria para el equipo): se carga sola en todos los módulos. */
(function () {
    try {
        var cs = document.currentScript; if (!cs || !cs.src) return;
        var n = document.createElement("script"); n.src = cs.src.replace(/tema\.js.*$/, "compuerta-ubicacion.js?v=1"); n.defer = true;
        document.head.appendChild(n);
    } catch (e) {}
})();
