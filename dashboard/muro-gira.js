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
    /* ?tv=1: es una tele con la app (llegó desde pantalla.html). Avisa cada minuto que está encendida, se recarga si se lo piden
       desde el módulo y, si la quitan del video wall o la borran, vuelve a pantalla.html (que la desenlaza o le pasa su lista). */
    function tele() {
        var pref = pais === "paraguay" ? "py_" : pais === "hybrid" ? "hy_" : "", doc = firebase.firestore().collection(pref + "tv_pantalla").doc(pc);
        var volver = function () { location.replace("pantalla.html?" + (pais === "bolivia" ? "" : "pais=" + pais + "&") + "c=" + pc); };
        var latido = function () { doc.update({ visto: firebase.firestore.FieldValue.serverTimestamp() }).catch(function () {}); };   /* «info» no se toca: guarda la huella del aparato */
        var recarga = null, primera = true, dudas = 0;
        doc.onSnapshot({ includeMetadataChanges: true }, function (d) {
            if (d.metadata.fromCache) return;                       /* sin internet no se decide nada */
            if (!d.exists || !d.data().videowall) { if (++dudas >= 2 || (d.exists && !d.data().videowall)) volver(); else setTimeout(function () { doc.get({ source: "server" }).then(function (r) { if (!r.exists || !r.data().videowall) volver(); else dudas = 0; }, function () {}); }, 20000); return; }
            dudas = 0;
            var r = d.data().recargar || null;
            if (!primera && r && r !== recarga) { location.reload(); return; }
            recarga = r;
            if (primera) { primera = false; latido(); setInterval(latido, 60000); }
        }, function () {});
        /* La sesión solo-muro de la tele dura 12 horas: cada 3 se pide otra, así no se corta nunca mientras esté prendida. */
        var renovar = function () {
            var s = ""; try { s = localStorage.getItem("cm_tv_s") || ""; } catch (e) {}
            if (!s || !firebase.auth) return;
            fetch("https://southamerica-east1-centro-de-comando-a57cf.cloudfunctions.net/muroTv", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: "entrar", pais: pais, codigo: pc, secreto: s }) })
                .then(function (r) { return r.json().then(function (d) { if (r.status === 403) { volver(); return; } if (!r.ok || !d.token) return;
                    return firebase.auth().signInWithCustomToken(d.token).then(function () { try { var v = JSON.parse(localStorage.getItem("cb_centro_mando") || "null"); if (v && v.tv) { v.vence = d.vence; localStorage.setItem("cb_centro_mando", JSON.stringify(v)); } } catch (e) {} }); }); })
                .catch(function () {});
        };
        setInterval(renovar, 3 * 3600000);
    }
    function leer() {
        if (!window.CMFB || !window.firebase) return;
        if (q.get("tv")) { try { tele(); } catch (e) {} }
        window.CMFB.listo.then(function () {
            firebase.firestore().collection("com_config").doc("modulos_" + pais).onSnapshot(function (d) {
                var m = ((d.exists && d.data().muro_pcs) || {})[pc];
                if (m && Array.isArray(m.pantallas)) arrancar(m.pantallas, m.seg);
            }, function () {});
        });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", leer); else leer();
})();
