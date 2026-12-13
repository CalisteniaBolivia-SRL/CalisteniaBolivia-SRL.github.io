/* Vista previa de la app (Dirección).
   La app de clientes con los cambios que todavía no están en producción, publicada en ../app-prueba/ por el flujo
   «Vista previa web» del repositorio de la app (cada push a la rama prueba-apk) o a mano con scripts/vista-previa/.
   version.json = versión publicada; historial.json = últimas versiones. Todo se pinta con textContent.
   Paraguay: la app de clientes de Paraguay todavía no está en el repositorio (pais.js muestra el aviso). */
(function () {
    "use strict";
    var BASE = "../app-prueba/";
    var URL_PUBLICA = "https://calisteniabolivia-srl.github.io/app-prueba/";
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
    function msg(t, tono) { var m = $("ap-msg"); m.textContent = t || ""; m.className = "rp-msg" + (tono ? " is-" + tono : ""); }
    function p2(n) { return (n < 10 ? "0" : "") + n; }
    function fecha(iso, conHora) {
        var d = new Date(iso); if (isNaN(d)) return "—";
        return p2(d.getDate()) + "/" + p2(d.getMonth() + 1) + "/" + d.getFullYear() + (conHora === false ? "" : " " + p2(d.getHours()) + ":" + p2(d.getMinutes()));
    }
    function hace(iso) {
        var m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
        if (!(m >= 0)) return "";
        if (m < 2) return "recién";
        if (m < 60) return "hace " + m + " minutos";
        var h = Math.round(m / 60); if (h < 24) return "hace " + h + (h === 1 ? " hora" : " horas");
        var d = Math.round(h / 24); return "hace " + d + (d === 1 ? " día" : " días");
    }
    function json(nombre) {
        return fetch(BASE + nombre + "?t=" + Date.now(), { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    }
    function qr() {
        try {
            var q = qrcode(0, "M"); q.addData(URL_PUBLICA); q.make();
            $("ap-qr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
        } catch (e) { $("ap-qr").textContent = ""; }
    }
    function cargarApp() { $("ap-frame").src = BASE + "?t=" + Date.now(); }

    function pintarVersion(v) {
        $("ap-version").textContent = "Versión " + (v.version || "—");
        $("ap-cuando").textContent = "Publicada " + fecha(v.fecha) + " (" + hace(v.fecha) + ") · rama " + (v.rama || "—") + " · " + (v.commit || "");
        var ul = $("ap-cambios"); ul.textContent = "";
        /* Lo que cambió desde la última vez que esta persona abrió la vista previa se marca «Nuevo». Al abrir, queda como visto. */
        var ya = {}; try { ya = JSON.parse(localStorage.getItem("cm_app_vista") || "null") || {}; } catch (e) {}
        var nuevos = (v.cambios || []).filter(function (c) { return ya.fecha && Date.parse(c.fecha) > Date.parse(ya.fecha); }).length;
        if (ya.commit && ya.commit !== v.commit) $("ap-cuando").textContent += " · " + (nuevos > 1 ? nuevos + " cambios nuevos" : "1 cambio nuevo") + " desde tu última revisión";
        try { localStorage.setItem("cm_app_vista", JSON.stringify({ commit: v.commit, fecha: v.fecha })); } catch (e) {}
        (v.cambios || []).slice(0, 12).forEach(function (c) {
            var li = el("li", ya.fecha && Date.parse(c.fecha) > Date.parse(ya.fecha) ? "is-nuevo" : null, c.texto);
            if (ya.fecha && Date.parse(c.fecha) > Date.parse(ya.fecha)) li.insertBefore(el("b", "ap-nuevo", "Nuevo"), li.firstChild);
            li.appendChild(el("span", "ap-fecha", fecha(c.fecha, false)));
            ul.appendChild(li);
        });
        if (!ul.children.length) ul.appendChild(el("li", null, "Sin detalle de cambios."));
    }
    function pintarHistorial(h, actual) {
        var tb = $("ap-hist"); tb.textContent = "";
        (h || []).forEach(function (x) {
            var tr = el("tr", x.commit === actual ? "is-actual" : "");
            tr.appendChild(el("td", null, fecha(x.fecha)));
            tr.appendChild(el("td", null, (x.version || "—") + " · " + (x.commit || "")));
            tr.appendChild(el("td", null, x.mensaje || ""));
            tb.appendChild(tr);
        });
        if (!tb.children.length) { var tr = el("tr"); var td = el("td", null, "Todavía no hay versiones anteriores."); td.colSpan = 3; tr.appendChild(td); tb.appendChild(tr); }
    }
    function cargarDatos() {
        msg("Cargando…");
        json("version.json").then(function (v) {
            pintarVersion(v); msg("");
            return json("historial.json").then(function (h) { pintarHistorial(h, v.commit); }, function () { pintarHistorial([{ fecha: v.fecha, version: v.version, commit: v.commit, mensaje: v.mensaje }], v.commit); });
        }).catch(function () {
            $("ap-version").textContent = "Sin datos de versión";
            msg("No se encontró la información de la versión publicada. La app igual se puede ver al lado.", "warn");
            pintarHistorial([], "");
        });
    }

    if (window.CM_PAIS === "paraguay") return; // pais.js muestra el aviso de Paraguay
    qr();
    cargarApp();
    cargarDatos();
    $("ap-recargar").addEventListener("click", function () { cargarApp(); cargarDatos(); });
})();
