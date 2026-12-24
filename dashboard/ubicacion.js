/* =====================================================================================================
   Ubicación del equipo · pantalla. Bolivia y Paraguay (?pais=paraguay), el mismo módulo.
   - «Mi jornada»: cualquier persona con sesión del ERP empieza y termina su jornada (ver ruta-vivo.js).
   - «Mapa del equipo»: Dirección ve a todos los que están en jornada, con filtro por cargo.
   Los datos: ub_vivo / py_ub_vivo, un documento por persona con su última posición.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", V = window.RUTA_VIVO_LOGICA;
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) {
            var v = attrs[k];
            if (k === "text") e.textContent = v; else if (k === "class") e.className = v;
            else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v);
            else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v);
        });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario no tiene permiso para esto." : (e && e.message) || String(e); }
    function col(n) { return firebase.firestore().collection((PY ? "py_" : "") + n); }
    function hora(iso) { var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString(PY ? "es-PY" : "es-BO", { hour: "2-digit", minute: "2-digit" }); }
    function fechaCorta(iso) { var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString(PY ? "es-PY" : "es-BO", { day: "numeric", month: "short" }); }

    /* Compuerta de ubicación: para usar esta sección el GPS tiene que estar abierto. Un solo botón para aceptar; no se guarda nada acá. */
    var G = { ok: false, motivo: "", probando: false, intento: 0 };
    /* Igual en todos los celulares: error 1 = bloqueado; error 2 = GPS apagado o sin señal; error 3 (tardó) = se entra.
       Si el navegador no contesta nunca (navegador de Instagram/Facebook/TikTok, algunos Samsung), a los 12 s deja de esperar. */
    function leer(cb, viejo) {
        if (!navigator.geolocation) { cb(false, "Este navegador no permite leer la ubicación. Abrí el enlace en Chrome o Safari."); return; }
        var listo = false, colgado = false; function fin(ok, m) { if (listo && !(colgado && ok)) return; listo = true; colgado = m === "sin-respuesta"; cb(ok, m); }   /* si dio «Permitir» después de los 12 s, igual entra */
        try {
            navigator.geolocation.getCurrentPosition(function () { fin(true, ""); }, function (e) {
                if (e && e.code === 1) fin(false, "denegado");
                else if (e && e.code === 2) fin(false, "apagado");
                else fin(true, "");   /* tardó de más: no se bloquea por eso */
            }, { enableHighAccuracy: false, maximumAge: viejo || 0, timeout: 10000 });
        } catch (x) { fin(false, "Este navegador no permite leer la ubicación. Abrí el enlace en Chrome o Safari."); return; }
        setTimeout(function () { fin(false, "sin-respuesta"); }, 12000);
    }
    function verificar(luego, forzar) {
        if (G.probando && !forzar) return;   /* el botón siempre arranca un intento nuevo, aunque otro haya quedado colgado */
        var mio = ++G.intento; G.probando = true;
        leer(function (ok, motivo) { if (mio !== G.intento && !ok) return; G.probando = false; var cambio = ok !== G.ok || motivo !== G.motivo; G.ok = ok; G.motivo = motivo; if (luego) luego(); else if (cambio) pintar(); }, 60000);
    }
    var UA = navigator.userAgent || "", APP_INTERNA = !/CapitalcorpEquipo/.test(UA) && /FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|Line\/|Snapchat|; wv\)/i.test(UA);
    var IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    function ayuda(m) {
        if (APP_INTERNA) return "Estás dentro de otra app (Instagram, Facebook, TikTok…), que no deja dar la ubicación. Copiá el enlace y abrilo en Chrome o Safari.";
        if (m === "apagado") return IOS ? "La Localización del iPhone está apagada o sin señal: Ajustes → Privacidad y seguridad → Localización → activada. Después tocá el botón." : "El GPS del celular está apagado o sin señal. Prendé la Ubicación (bajá la barra de arriba) y tocá el botón.";
        if (m === "sin-respuesta") return "El celular no contestó. Si te apareció un aviso, elegí «Permitir» y tocá el botón otra vez. Si no aparece nada, abrí el enlace en Chrome o Safari.";
        if (IOS) return "En el iPhone: Ajustes → Privacidad y seguridad → Localización: activada, y en «Safari» (o «Chrome») elegí «Al usar la app». Después tocá el botón.";
        return "Tu navegador tiene la ubicación bloqueada. Tocá el candado o los ajustes al lado de la dirección de la página → Permisos → Ubicación → Permitir, y tocá el botón.";
    }
    function vistaCompuerta() {
        var denegado = G.motivo === "denegado", apagado = G.motivo === "apagado";
        var c = el("section", { class: "op-card" }, [el("h2", { text: "Para entrar tenés que dar permiso de ubicación" })]);
        c.appendChild(el("p", { text: "Es obligatorio tener el GPS abierto para usar esta sección." }));
        if (denegado || apagado || G.motivo === "sin-respuesta" || APP_INTERNA) c.appendChild(el("p", { class: "op-muted", text: ayuda(G.motivo) }));
        else if (G.motivo) c.appendChild(el("p", { class: "op-muted", text: G.motivo }));
        if (G.probando) c.appendChild(el("p", { class: "op-muted", text: "Si el celular te muestra un aviso, elegí «Permitir». Esperando…" }));
        var acc = el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn is-fuerte", text: G.probando ? "Esperando…" : "Dar permiso", onclick: function () { verificar(function () { pintar(); }, true); pintar(); } })]);
        if (APP_INTERNA || G.motivo === "sin-respuesta") {
            var k = el("button", { type: "button", class: "op-btn", text: "Copiar enlace" });
            k.addEventListener("click", function () { var u = location.href; try { navigator.clipboard.writeText(u).then(function () { k.textContent = "Copiado: pegalo en Chrome o Safari"; }, function () { k.textContent = u; }); } catch (x) { k.textContent = u; } });
            acc.appendChild(k);
        }
        c.appendChild(acc);
        return c;
    }
    document.addEventListener("visibilitychange", function () { if (!document.hidden) verificar(); });
    try { if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: "geolocation" }).then(function (p) { p.onchange = function () { verificar(); }; }, function () {}); } catch (x) {}
    var M = { yo: "", nombre: "", esDir: false, vista: "jornada", sucs: [], rol: { id: "equipo", nombre: "Equipo" } };
    function ctx() {
        return { el: el, col: col, msg: msg, errTxt: errTxt, PY: PY, M: M, pintar: pintar, sucursales: function () { return M.sucs; }, hora: hora, fechaCorta: fechaCorta, soloRol: null, conVisitas: false, rol: function () { return M.rol; } };
    }
    function tabs() {
        var t = $("ub-tabs"); t.textContent = "";
        [["jornada", "Mi jornada" + (window.RUTA_VIVO && RUTA_VIVO.activa() ? " ●" : "")], M.esDir ? ["mapa", "Mapa del equipo"] : null, M.esDir ? ["ingresos", "Ingresos"] : null].filter(Boolean).forEach(function (x) {
            var b = el("button", { type: "button", role: "tab", class: M.vista === x[0] ? "is-on" : "", "aria-selected": M.vista === x[0] ? "true" : "false", text: x[1] });
            b.addEventListener("click", function () { M.vista = x[0]; pintar(); }); t.appendChild(b);
        });
    }
    function pintar() {
        var v = $("ub-vista"); v.textContent = "";
        if (!G.ok) { $("ub-tabs").textContent = ""; v.appendChild(vistaCompuerta()); return; }
        tabs();
        if (!window.RUTA_VIVO || !V) { v.appendChild(el("p", { class: "op-vacio", text: "No se pudo cargar. Recargá la página." })); return; }
        if (M.vista !== "mapa") RUTA_VIVO.parar();
        v.appendChild(M.vista === "mapa" ? RUTA_VIVO.vistaDonde(ctx()) : M.vista === "ingresos" ? vistaIngresos() : RUTA_VIVO.vistaJornada(ctx()));
    }
    /* Dirección: quién registró su ingreso en un día, a qué hora y desde dónde (sucursal más cercana). */
    function vistaIngresos() {
        var c = el("section", { class: "op-card" }, [el("h2", { text: "Ingresos del día" })]);
        var f = el("input", { type: "date", value: M.dia || V.diaLocal(Date.now(), PY) });
        var lista = el("div", {});
        c.appendChild(el("label", { class: "op-muted" }, ["Día: ", f])); c.appendChild(lista);
        function cargar() {
            M.dia = f.value; lista.textContent = "Cargando…";
            col("ub_ingreso").where("dia", "==", f.value).get().then(function (q) {
                var ds = q.docs.map(function (d) { return d.data(); }).sort(function (a, b) { return String(a.fecha).localeCompare(String(b.fecha)); });
                lista.textContent = "";
                if (!ds.length) { lista.appendChild(el("p", { class: "op-vacio", text: "Nadie registró su ingreso ese día." })); return; }
                lista.appendChild(el("p", { class: "op-muted", text: ds.length + (ds.length === 1 ? " persona registró" : " personas registraron") + " su ingreso." }));
                var tb = el("tbody", {});
                ds.forEach(function (d) {
                    var SIN = { "sin-respuesta": "Sin ubicación: el celular no contestó", "sin-senal": "Sin ubicación: sin señal de GPS" };
                    var cer = d.sin_ubic ? null : V.cercana({ lat: d.lat, lon: d.lon }, M.sucs), donde = d.sin_ubic ? (SIN[d.sin_ubic] || "Sin ubicación") : cer ? (cer.en_sucursal ? "En " : "Cerca de ") + cer.nombre + " (" + cer.dist_m + " m)" : "—";
                    tb.appendChild(el("tr", {}, [el("td", { text: d.nombre || "—" }), el("td", { text: d.rol_nombre || "Equipo" }), el("td", { text: hora(d.fecha) }), el("td", { class: d.sin_ubic ? "op-muted" : "", text: donde }), el("td", { class: "op-muted", text: d.equipo || "—" })]));
                });
                lista.appendChild(el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, ["Persona", "Cargo", "Hora", "Dónde", "Celular"].map(function (t) { return el("th", { text: t }); }))]), tb]));
            }, function (e) { lista.textContent = ""; lista.appendChild(el("p", { class: "op-msg is-bad", text: errTxt(e) })); });
        }
        f.addEventListener("change", cargar); cargar();
        return c;
    }
    if (PY) $("ub-eyebrow").textContent = "Calistenia Company · Paraguay · Todo el equipo";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP.", "bad"); return; }
        M.yo = CMFB.usuarioKey(); M.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        M.esDir = CMFB.tieneRolPais("direccion");
        M.rol = V.rolDe(function (r) { return CMFB.tieneRolPais(r); });
        /* Las ubicaciones salen del Mapa del grupo (ub_sedes), que configura Dirección; si todavía no está publicado, de la config de la ruta. */
        var carga = firebase.firestore().collection("ub_sedes").doc(PY ? "paraguay" : "bolivia").get().then(function (d) {
            M.sucs = d.exists ? (d.data().lugares || []).map(function (x) { return { nombre: x.nombre, lat: x.lat, lon: x.lon, key: x.ref || x.nombre }; }) : [];
        }, function () {}).then(function () {
            if (M.sucs.length || !M.esDir) return;
            return col("sup_config").doc("general").get().then(function (d) { M.sucs = ((d.exists && d.data().sucursales) || []).filter(function (s) { return s.activa !== false; }); }, function () {});
        });
        return carga.then(function () { M.vista = M.esDir && !RUTA_VIVO.activa() ? "mapa" : "jornada"; verificar(function () { if (G.ok) RUTA_VIVO.retomar(ctx()); pintar(); }); });
    });
})();
