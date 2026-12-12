/* Muro que gira solo (Bolivia, Paraguay y Hybrid, el mismo código).
   - ?gira=p1,p2,p4&seg=20  → pasa esas pantallas en bucle (así abre el botón «Pantalla de muro» del portal: las que le tocan a cada persona).
   - ?pc=ABCD               → lo que Dirección eligió para ESA computadora (muro_pcs.html): se lee en vivo, si Dirección lo cambia
                              la computadora lo toma sola, sin tocarla. La computadora tiene que haber entrado una vez con su usuario del ERP.
   Sin ninguno de los dos, el muro queda como siempre (se elige la pantalla a mano). */
(function () {
    "use strict";
    var IDS = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9", "p10"];
    var q = new URLSearchParams(location.search);
    var pc = String(q.get("pc") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12), gira = q.get("gira");
    /* ?kiosco=1 (la tele lo usa): sin barras ni botones, solo la pantalla. */
    if (q.get("kiosco")) { var st = document.createElement("style"); st.textContent = ".cm-barra, .cb-nav, .cb-btn, #pantalla-completa { display: none !important; }"; document.head.appendChild(st); }
    if (!pc && !gira) return;
    var pais = window.CM_PAIS === "paraguay" ? "paraguay" : window.CM_PAIS === "hybrid" ? "hybrid" : "bolivia";
    var lista = [], i = -1, t = null;
    function pasar() { if (!lista.length) return; i = (i + 1) % lista.length; if (location.hash.slice(1) !== lista[i]) location.hash = lista[i]; }
    function arrancar(ids, seg) {
        var nueva = (ids || []).filter(function (x) { return IDS.indexOf(x) >= 0; });
        var s = Math.max(5, Math.min(300, Math.round(Number(seg)) || 20));
        if (JSON.stringify(nueva) === JSON.stringify(lista) && t) return;   /* no cambió: que no reinicie lo que está mostrando */
        lista = nueva; clearInterval(t); t = null; i = -1;
        if (lista.length) { pasar(); t = setInterval(pasar, s * 1000); }
    }
    if (gira) { arrancar(gira.split(","), q.get("seg")); return; }
    function leer() {
        if (!window.CMFB || !window.firebase) return;
        window.CMFB.listo.then(function () {
            firebase.firestore().collection("com_config").doc("modulos_" + pais).onSnapshot(function (d) {
                var m = ((d.exists && d.data().muro_pcs) || {})[pc];
                if (m && Array.isArray(m.pantallas)) arrancar(m.pantallas, m.seg);
            }, function () {});
        });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", leer); else leer();
})();
