/* País del módulo (?pais=paraguay). Todos los módulos son los mismos para Bolivia y Paraguay (ver modulos.js);
   cada uno lee los datos de su país. Mientras un módulo no tenga conectados los datos de Paraguay, en Paraguay
   muestra el aviso en lugar de datos de otro país. Cuando se conecten, se agrega su página a LISTOS. */
(function () {
    "use strict";
    var pais = /[?&]pais=paraguay\b/.test(location.search) ? "paraguay" : /[?&]pais=hybrid\b/.test(location.search) ? "hybrid" : "bolivia";
    window.CM_PAIS = pais;
    window.CM_PREF = pais === "paraguay" ? "py_" : pais === "hybrid" ? "hy_" : "";   // prefijo de las colecciones propias de cada país
    window.CM_MONEDA = pais === "paraguay" ? "Gs" : "Bs";   // Hybrid es de Bolivia: bolivianos
    /* Comisión de Atención al Cliente por venta confirmada, en la moneda de cada país. */
    window.CM_COMISION = pais === "paraguay" ? 10000 : 5;
    /* «← Volver»: si se llegó desde otro tablero del centro de mando, un botón para volver ahí (a la misma pestaña). */
    var NOMBRES = { administracion: "Administración", contabilidad: "Contabilidad", direccion: "Dirección", rrhh: "Recursos Humanos", marketing: "Marketing",
        supervision: "Supervisores", calificaciones: "Supervisores", reemplazos: "Reemplazos", mantenimiento: "Mantenimiento", tareas: "Tareas", denuncias: "Denuncias", memos: "Memos", reclutamiento: "Reclutamiento", pantallas: "Pantallas",
        sugerencias: "Sugerencias", redes: "Redes sociales", creativo: "Estudio creativo", "referidos-ventas": "Referidos nuevos", referidos: "Embajadores", embajadores: "Embajadores de marca",
        legal: "Legal", reportes: "Reportes", muro: "Muro", manual: "Manual", modulos: "Módulos", jarvis: "Asistente", asistente: "Asistente" };
    function ponerVolver() {
        var barra = document.querySelector(".cm-barra"), r = document.referrer;
        if (!barra || !r || barra.querySelector(".cm-volver")) return;
        try {
            var u = new URL(r), de = (u.pathname.split("/").pop() || "").replace(".html", ""), yo = (location.pathname.split("/").pop() || "").replace(".html", "");
            if (u.origin !== location.origin || !/\/dashboard\//.test(u.pathname) || !de || de === "index" || de === yo) return;
            var n = de === "comercial" ? "Atención al Cliente" : NOMBRES[de];
            if (!n) return;
            var a = document.createElement("a"); a.className = "cm-volver"; a.href = r; a.textContent = "← " + n;
            var primero = barra.querySelector("a"); barra.insertBefore(a, primero ? primero.nextSibling : barra.firstChild);
        } catch (e) {}
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ponerVolver); else ponerVolver();
    if (pais !== "paraguay" && pais !== "hybrid") return;
    var HY = pais === "hybrid", NOM = HY ? "Hybrid" : "Paraguay";
    var LISTOS = ["crm.html", "marketing.html", "mercado-interno.html", "crm-contactos.html", "crm-embudo.html", "mi-dia.html", "crm-resumen.html", "crm-reclamos.html", "crm-propuestas.html", "crm-correo.html", "virales.html", "atc-como-gano.html", "ingresos-anio.html", "tracker.html", "publicidad.html", "legajos.html", "proyectado.html", "vender-franquicias.html", "migracion-franquicia.html", "construir-vender.html", "plan-expansion.html", "estudio-mercado.html", "gps.html", "rendimiento.html", "equipo.html", "ubicacion.html", "clientes_app.html", "muro_pcs.html", "camaras-sucursales.html", "robos.html", "app-prueba.html", "memos.html", "records.html", "automatizaciones.html", "legal.html", "redes.html", "reemplazos.html", "manual.html", "modulos.html", "muro.html", "comercial.html", "asistente.html", "referidos.html", "embajadores.html", "jarvis.html", "mantenimiento.html", "calificaciones.html", "tareas.html", "denuncia.html", "denuncias.html", "reclutamiento.html", "documentos.html", "cotizaciones.html", "huellero.html", "pantallas.html", "pantalla.html", "sugerencias.html", "creativo.html", "referidos-ventas.html", "cobros-qr.html", "conciliacion.html", "ruta.html", "snacks.html", "escuela.html", "ejecutiva.html", "carrera.html", "sedes.html", "franquicias.html", "financiamiento.html", "debito.html", "promociones.html", "puntos.html", "meta.html", "clases.html", "entrenador.html", "entrenando.html", "zona.html"];
    /* Hybrid: solo las páginas que no leen datos de ningún país. El resto muestra el aviso hasta conectar el ERP de Hybrid. */
    var LISTOS_HY = ["direccion.html", "ejecutiva.html", "reportes.html", "marketing.html", "equipo.html","manual.html", "modulos.html", "roles.html", "tareas.html", "pantallas.html", "pantalla.html", "documentos.html", "mantenimiento.html", "reclutamiento.html", "denuncias.html", "denuncia.html", "sugerencias.html"];
    var pag = location.pathname.split("/").pop() || "index.html";
    document.documentElement.classList.add("cm-py");
    function aplicar() {
        document.querySelectorAll('[class*="eyebrow"]').forEach(function (e) { if (/Bolivia|Santa Cruz/.test(e.textContent)) e.textContent = HY ? e.textContent.replace(/Calistenia Company · Bolivia/g, "Hybrid · Bolivia") : e.textContent.replace(/Bolivia/g, "Paraguay").replace(/Santa Cruz/g, "Asunción"); });
        if (!new RegExp(NOM).test(document.title)) document.title = document.title.replace(/ · Calistenia Company$/, " · " + NOM + " · Calistenia Company");
        if (!HY && LISTOS.indexOf(pag) >= 0) return;
        if (HY && LISTOS_HY.indexOf(pag) >= 0) return;
        var css = document.createElement("style");
        css.textContent = "body.cm-py-pendiente > *:not(.cm-barra):not(.cm-py-aviso):not(script):not(style){display:none!important}" +
            ".cm-py-aviso{max-width:720px;margin:48px auto;padding:24px 24px;background:var(--kb-16181B);border:1px solid var(--kl-2B2E33);border-top:2px solid #E30613;color:var(--kt-FFFFFF);font:16px/1.55 'Segoe UI',Roboto,Arial,sans-serif}" +
            ".cm-py-aviso h1{font-size:24px;margin:0 0 8px}.cm-py-aviso p{margin:0 0 8px;color:var(--kt-D6D8DC)}";
        document.head.appendChild(css);
        document.body.classList.add("cm-py-pendiente");
        var d = document.createElement("section"); d.className = "cm-py-aviso"; d.setAttribute("role", "status");
        d.innerHTML = HY ? "<h1>Hybrid: falta conectar los datos</h1><p>Este módulo es el mismo que el de Calistenia y ya está listo para Hybrid, pero todavía no lee los datos del ERP de Hybrid Bolivia. Para no mezclar empresas, no muestra datos de Calistenia.</p><p>Se habilita apenas se conecten los datos de Hybrid. Mientras tanto, Dirección puede ocultarlo desde «Módulos».</p>" : "<h1>Paraguay: falta conectar los datos</h1><p>Este módulo es el mismo que el de Bolivia y ya está listo para Paraguay, pero todavía no lee los datos del ERP de Calistenia Paraguay. Para no mezclar países, no muestra datos de Bolivia.</p><p>Se habilita apenas se conecten los datos de Paraguay. Mientras tanto, Dirección puede ocultarlo desde «Módulos».</p>";
        var barra = document.querySelector(".cm-barra");
        if (barra && barra.nextSibling) barra.parentNode.insertBefore(d, barra.nextSibling); else document.body.insertBefore(d, document.body.firstChild);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", aplicar); else aplicar();
})();

/* Candado: solo Dirección descarga listados (CSV / Excel). Los demás trabajan en pantalla. */
(function () {
    function esDireccion() {
        try {
            var s = JSON.parse(localStorage.getItem("cb_centro_mando") || "null") || {};
            var t = (window.CM_PAIS === "paraguay" ? s.tableros_py : s.tableros) || [];
            return t.indexOf("direccion") >= 0;
        } catch (e) { return false; }
    }
    function esListado(a) { return !!a && a.hasAttribute && a.hasAttribute("download") && /\.(csv|xlsx?)$/i.test(a.getAttribute("download") || ""); }
    function aviso() { alert("Solo Dirección puede descargar listados. Podés trabajar la lista en pantalla."); }
    window.CM_PUEDE_EXPORTAR = esDireccion;
    if (typeof HTMLAnchorElement === "undefined") return;
    var clic = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
        if (esListado(this) && !esDireccion()) { aviso(); return; }
        return clic.apply(this, arguments);
    };
    document.addEventListener("click", function (ev) {
        var a = ev.target && ev.target.closest && ev.target.closest("a[download]");
        if (ev.isTrusted && esListado(a) && !esDireccion()) { ev.preventDefault(); ev.stopPropagation(); aviso(); }
    }, true);
})();
