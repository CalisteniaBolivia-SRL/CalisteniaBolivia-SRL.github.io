/* =====================================================================================================
   Clases en línea · portal de Dirección y Supervisión. Bolivia, Paraguay (?pais=paraguay) e Hybrid (?pais=hybrid).
   - Entrenadores: quién puede programar y transmitir desde la app (ol_entrenador/<key_usuario de la app>).
   - Clases: todas las clases de los últimos 30 días y las que vienen (ol_clase; la clave de transmisión no se ve).
   - Configuración: el texto del paquete del ERP que cuenta como abono (ol_config/general) y si la cuenta de video
     (Cloudflare Stream) ya está conectada, preguntándole a la función claseOnline.
   ===================================================================================================== */
(function () {
    "use strict";
    var PAIS = window.CM_PAIS === "paraguay" ? "paraguay" : window.CM_PAIS === "hybrid" ? "hybrid" : "bolivia";
    var PREF = { bolivia: "", paraguay: "py_", hybrid: "hy_" }[PAIS], NOMBRE = { bolivia: "Bolivia", paraguay: "Paraguay", hybrid: "Hybrid" }[PAIS];
    var TZ = PAIS === "paraguay" ? "America/Asuncion" : "America/La_Paz";
    var FUNCION = "https://southamerica-east1-centro-de-comando-a57cf.cloudfunctions.net/claseOnline";
    var KEY = /^[A-Za-z0-9_-]{6,64}$/;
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
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario del ERP no tiene permiso para esto en /centro_mando" + (PAIS === "bolivia" ? "" : " de " + NOMBRE) + "." : (e && e.message) || String(e); }
    function col(n) { return firebase.firestore().collection(PREF + n); }
    function ms(t) { return t && t.toMillis ? t.toMillis() : Number(t) || 0; }
    function cuando(m) { return m ? new Date(m).toLocaleString(PAIS === "paraguay" ? "es-PY" : "es-BO", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—"; }
    var ESTADO = { programada: ["Programada", ""], en_vivo: ["En vivo", "is-bad"], terminada: ["Terminada", "is-ok"], cancelada: ["Cancelada", "is-warn"] };

    var M = { vista: "entrenadores", entrenadores: [], clases: [], config: { texto_paquete: "online" }, video: null, buscando: false, resultados: null };

    /* ---------- datos ---------- */
    function cargar() {
        var desde = firebase.firestore.Timestamp.fromMillis(Date.now() - 30 * 86400000);
        return Promise.all([
            col("ol_entrenador").get().then(function (q) { M.entrenadores = q.docs.map(function (d) { return Object.assign({ key: d.id }, d.data()); }).sort(function (a, b) { return (b.habilitado - a.habilitado) || String(a.nombre).localeCompare(b.nombre); }); }),
            col("ol_clase").where("inicio", ">=", desde).orderBy("inicio", "desc").limit(300).get().then(function (q) { M.clases = q.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }); }),
            col("ol_config").doc("general").get().then(function (d) { if (d.exists && d.data().texto_paquete) M.config = d.data(); })
        ]);
    }
    function estadoVideo() {
        M.video = { cargando: true }; pintar();
        fetch(FUNCION, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: "catalogo", pais: PAIS }) })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || "La función respondió " + r.status + "."); return d; }); })
            .then(function (d) { M.video = { configurado: !!d.configurado, verifica: !!d.verifica_abono }; }, function () { M.video = { caida: true }; })
            .then(pintar);
    }

    /* ---------- pestañas ---------- */
    function tabs() {
        var t = $("ol-tabs"); t.textContent = "";
        [["entrenadores", "Entrenadores"], ["clases", "Clases"], ["config", "Configuración"]].forEach(function (x) {
            var on = M.vista === x[0], b = el("button", { type: "button", role: "tab", class: on ? "is-on" : "", "aria-selected": on ? "true" : "false", text: x[1] });
            b.onclick = function () { M.vista = x[0]; try { history.replaceState(null, "", location.search + "#" + x[0]); } catch (e) {} if (x[0] === "config" && !M.video) estadoVideo(); pintar(); };
            t.appendChild(b);
        });
    }
    function pintar() { tabs(); var v = $("ol-vista"); v.textContent = ""; ({ entrenadores: vistaEntrenadores, clases: vistaClases, config: vistaConfig }[M.vista] || vistaEntrenadores)(v); }

    /* ---------- entrenadores ---------- */
    function guardarEntrenador(key, nombre, habilitado) {
        key = String(key || "").trim(); nombre = String(nombre || "").trim().replace(/\s+/g, " ").slice(0, 80);
        if (!KEY.test(key)) { msg("El usuario de la app (key_usuario) no es válido.", "bad"); return Promise.resolve(); }
        if (!nombre) { msg("Falta el nombre.", "bad"); return Promise.resolve(); }
        msg("Guardando…");
        return col("ol_entrenador").doc(key).set({ nombre: nombre, habilitado: habilitado, fecha: new Date().toISOString(), por: CMFB.usuarioKey() })
            .then(cargar).then(function () { M.resultados = null; msg(habilitado ? nombre + " ya puede dar clases en línea." : nombre + " ya no puede dar clases en línea.", "ok"); pintar(); }, function (e) { msg(errTxt(e), "bad"); });
    }
    function buscarERP(texto) {
        if (!window.CM || !CM.conSesion()) { CM.iniciarSesion(location.pathname.split("/").pop() + location.search + "#entrenadores"); return; }
        M.buscando = true; msg("Buscando en el ERP…");
        CM.llamar("buscar_cliente", { texto: texto }).then(function (r) {
            if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) {} }
            var l = Array.isArray(r) ? r : (r && (r.clientes || r.filas)) || [];
            M.resultados = l.map(function (x) { return { key: String(x.key_usuario || x.key || ""), nombre: String(x.nombre || x.cliente || ((x.Nombres || "") + " " + (x.Apellidos || ""))).trim(), ci: String(x.ci || x.CI || "") }; })
                .filter(function (x) { return KEY.test(x.key) && x.nombre; }).slice(0, 10);
            msg(M.resultados.length ? "" : "No encontramos a nadie con ese nombre o CI.", M.resultados.length ? "" : "warn");
        }, function (e) { M.resultados = null; msg(errTxt(e), "bad"); }).then(function () { M.buscando = false; pintar(); });
    }
    function vistaEntrenadores(v) {
        var buscar = el("input", { type: "search", placeholder: "Nombre o CI", "aria-label": "Buscar entrenador en el ERP" });
        var nombre = el("input", { type: "text", maxlength: "80", placeholder: "Nombre y apellido" }), key = el("input", { type: "text", maxlength: "64", placeholder: "key_usuario de la app" });
        var tarjeta = el("section", { class: "op-card is-rojo" }, [el("h2", { text: "Habilitar un entrenador" })]);
        if (PAIS === "bolivia") {
            tarjeta.appendChild(el("form", { class: "ol-form", onsubmit: function (e) { e.preventDefault(); if (buscar.value.trim().length >= 3) buscarERP(buscar.value.trim()); else msg("Escribí al menos 3 letras o el CI.", "warn"); } }, [
                el("label", {}, ["Buscar en el ERP (su usuario de la app)", buscar]),
                el("div", { class: "op-acc" }, [el("button", { type: "submit", class: "op-btn is-fuerte", text: window.CM && CM.conSesion() ? "Buscar" : "Conectar y buscar", disabled: M.buscando })])
            ]));
            if (M.resultados && M.resultados.length) tarjeta.appendChild(el("div", { class: "ol-res" }, M.resultados.map(function (r) {
                return el("button", { type: "button", onclick: function () { guardarEntrenador(r.key, r.nombre, true); } }, [el("b", { text: r.nombre }), r.ci ? el("small", { text: "CI " + r.ci }) : null, el("small", { text: "Habilitar" })]);
            })));
            tarjeta.appendChild(el("p", { class: "op-vacio", text: "¿No aparece? Cargalo a mano con su nombre y su key_usuario de la app:" }));
        } else tarjeta.appendChild(el("p", { class: "op-vacio", text: "Cargá su nombre y su key_usuario de la app (" + NOMBRE + " todavía no tiene el buscador de clientes del ERP acá)." }));
        tarjeta.appendChild(el("form", { class: "ol-form", onsubmit: function (e) { e.preventDefault(); guardarEntrenador(key.value, nombre.value, true); } }, [
            el("label", {}, ["Nombre", nombre]), el("label", {}, ["Usuario de la app (key_usuario)", key]),
            el("div", { class: "op-acc" }, [el("button", { type: "submit", class: "op-btn", text: "Habilitar" })])
        ]));
        v.appendChild(tarjeta);

        var lista = el("section", { class: "op-card" }, [el("h2", { text: "Entrenadores (" + M.entrenadores.filter(function (x) { return x.habilitado; }).length + " habilitados)" })]);
        if (!M.entrenadores.length) lista.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay entrenadores. Habilitá al primero arriba." }));
        else lista.appendChild(el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [
            el("thead", {}, [el("tr", {}, [el("th", { text: "Entrenador" }), el("th", { text: "Estado" }), el("th", { class: "ol-ocultar", text: "Desde" }), el("th", { text: "" })])]),
            el("tbody", {}, M.entrenadores.map(function (x) {
                return el("tr", {}, [
                    el("td", {}, [el("b", { text: x.nombre || "—" }), el("br"), el("span", { class: "ol-key", text: x.key })]),
                    el("td", {}, [el("span", { class: "op-chip " + (x.habilitado ? "is-ok" : "is-warn"), text: x.habilitado ? "Habilitado" : "Sin permiso" })]),
                    el("td", { class: "ol-ocultar", text: x.fecha ? cuando(Date.parse(x.fecha)) : "—" }),
                    el("td", {}, [el("div", { class: "op-acc" }, [
                        el("button", { type: "button", class: "op-btn", text: x.habilitado ? "Quitar permiso" : "Habilitar", onclick: function () { guardarEntrenador(x.key, x.nombre, !x.habilitado); } }),
                        el("button", { type: "button", class: "op-btn", text: "Borrar", onclick: function () {
                            if (!confirm("¿Borrar a " + x.nombre + " de la lista? Sus clases quedan.")) return;
                            col("ol_entrenador").doc(x.key).delete().then(cargar).then(function () { msg("Listo.", "ok"); pintar(); }, function (e) { msg(errTxt(e), "bad"); });
                        } })
                    ])])
                ]);
            }))
        ])]));
        v.appendChild(lista);
    }

    /* ---------- clases ---------- */
    function vistaClases(v) {
        var ahora = Date.now(), vivas = M.clases.filter(function (c) { return c.estado === "en_vivo"; }).length;
        var prox = M.clases.filter(function (c) { return c.estado === "programada" && ms(c.inicio) > ahora; }).length;
        var grab = M.clases.filter(function (c) { return c.video_uid; }).length;
        v.appendChild(el("div", { class: "op-kpis", style: "display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px" }, [
            el("div", { class: "op-kpi" + (vivas ? " is-bad" : "") }, [el("span", { text: "En vivo ahora" }), el("b", { text: String(vivas) })]),
            el("div", { class: "op-kpi" }, [el("span", { text: "Programadas" }), el("b", { text: String(prox) })]),
            el("div", { class: "op-kpi is-ok" }, [el("span", { text: "Grabadas (30 días)" }), el("b", { text: String(grab) })])
        ]));
        var c = el("section", { class: "op-card" }, [el("div", { class: "op-acc" }, [el("h2", { text: "Clases de los últimos 30 días y las que vienen" }),
            el("button", { type: "button", class: "op-btn", text: "Actualizar", onclick: function () { msg("Cargando…"); cargar().then(function () { msg(""); pintar(); }, function (e) { msg(errTxt(e), "bad"); }); } })])]);
        if (!M.clases.length) c.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay clases. Las programan los entrenadores habilitados desde la app." }));
        else c.appendChild(el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [
            el("thead", {}, [el("tr", {}, [el("th", { text: "Cuándo" }), el("th", { text: "Clase" }), el("th", { class: "ol-ocultar", text: "Entrenador" }), el("th", { text: "Estado" }), el("th", { class: "ol-ocultar", text: "Grabación" })])]),
            el("tbody", {}, M.clases.map(function (x) {
                var e = ESTADO[x.estado] || [x.estado || "—", ""];
                return el("tr", {}, [
                    el("td", { text: cuando(ms(x.inicio)) + " · " + (x.duracion_min || "?") + " min" }),
                    el("td", {}, [el("b", { text: x.titulo || "—" }), x.nivel ? el("span", { class: "op-chip", style: "margin-left:6px", text: x.nivel }) : null]),
                    el("td", { class: "ol-ocultar", text: (x.entrenador && x.entrenador.nombre) || "—" }),
                    el("td", {}, [el("span", { class: "op-chip " + e[1], text: e[0] })]),
                    el("td", { class: "ol-ocultar", text: x.video_uid ? "Lista" : x.estado === "terminada" ? "Preparándose" : "—" })
                ]);
            }))
        ])]));
        v.appendChild(c);
    }

    /* ---------- configuración ---------- */
    function vistaConfig(v) {
        var texto = el("input", { type: "text", maxlength: "40", value: M.config.texto_paquete || "online" });
        v.appendChild(el("section", { class: "op-card is-rojo" }, [el("h2", { text: "Paquete del abono" }),
            el("p", { class: "op-vacio", text: "El abono se vende en la tienda con el pago de siempre. Cuenta como abono vigente cualquier paquete vigente del alumno en el ERP cuyo nombre contenga este texto (sin importar mayúsculas ni tildes)." }),
            el("form", { class: "ol-form", onsubmit: function (e) {
                e.preventDefault(); var t = texto.value.trim();
                if (t.length < 2) { msg("Poné al menos 2 letras.", "warn"); return; }
                msg("Guardando…");
                col("ol_config").doc("general").set({ texto_paquete: t, por: CMFB.usuarioKey(), fecha: new Date().toISOString() })
                    .then(function () { M.config.texto_paquete = t; msg("Guardado. Los alumnos lo ven en hasta 5 minutos.", "ok"); }, function (e2) { msg(errTxt(e2), "bad"); });
            } }, [el("label", {}, ["Texto del paquete", texto]), el("div", { class: "op-acc" }, [el("button", { type: "submit", class: "op-btn is-fuerte", text: "Guardar" })])])
        ]));
        var vd = M.video || {}, linea;
        if (vd.cargando) linea = el("div", { class: "ol-video" }, [el("i"), "Consultando…"]);
        else if (vd.caida) linea = el("div", { class: "ol-video is-bad" }, [el("i"), "La función claseOnline todavía no está publicada o no respondió."]);
        else if (vd.configurado) linea = el("div", { class: "ol-video is-ok" }, [el("i"), "Cuenta de video conectada: los entrenadores pueden transmitir."]);
        else linea = el("div", { class: "ol-video is-bad" }, [el("i"), "Falta conectar la cuenta de video (Cloudflare Stream). Se puede programar, pero no transmitir ni ver."]);
        v.appendChild(el("section", { class: "op-card" }, [el("div", { class: "op-acc" }, [el("h2", { text: "Cuenta de video" }), el("button", { type: "button", class: "op-btn", text: "Volver a consultar", onclick: estadoVideo })]), linea,
            formCuenta(),
            vd.verifica === false && !vd.caida && !vd.cargando ? el("p", { class: "op-vacio", text: NOMBRE + ": todavía no podemos verificar el abono con el ERP. La app avisa «Avisá a Dirección» al intentar ver una clase." }) : null,
            el("ol", { class: "ol-pasos" }, [
                el("li", { text: "El entrenador habilitado programa la clase en la app (título, nivel, día y hora, duración)." }),
                el("li", { text: "A la hora, toca «Transmitir»: se abre Larix Broadcaster con todo cargado y empieza a transmitir con el celular." }),
                el("li", { text: "Los alumnos con el abono vigente la ven en vivo; al terminar queda grabada 30 días en la app." })
            ])
        ]));
    }

    /* Cuenta de Cloudflare Stream (una sola para todos los países): solo Dirección de Bolivia la carga. Se escriben los 3
       datos juntos; nadie los puede leer después (solo la función), así el token nunca se muestra. */
    function formCuenta() {
        var dir = window.CMFB && typeof CMFB.tieneRol === "function" && CMFB.tieneRol("direccion");
        if (!dir) return el("p", { class: "op-vacio", text: "La cuenta de video la carga Dirección General." });
        var cuenta = el("input", { type: "text", maxlength: "32", placeholder: "Account ID (32 letras y números)", autocomplete: "off", spellcheck: "false" });
        var dominio = el("input", { type: "text", maxlength: "80", placeholder: "customer-xxxx.cloudflarestream.com", autocomplete: "off", spellcheck: "false" });
        var token = el("input", { type: "password", maxlength: "200", placeholder: "Token de la API (Stream:Edit)", autocomplete: "new-password" });
        return el("details", {}, [el("summary", { text: "Cargar o cambiar la cuenta de video" }),
            el("p", { class: "op-vacio", text: "En Cloudflare: Account ID (columna derecha del panel), dominio del cliente (Stream → un video → Embed: customer-xxxx.cloudflarestream.com) y un token de API con permiso Stream:Edit. Se cargan los 3 juntos; después no se pueden ver, solo reemplazar. La función los toma en hasta 5 minutos." }),
            el("form", { class: "ol-form", onsubmit: function (e) {
                e.preventDefault();
                var c = cuenta.value.trim().toLowerCase(), d = dominio.value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, ""), t = token.value.trim();
                if (!/^[a-f0-9]{32}$/.test(c)) { msg("El Account ID tiene 32 letras (a-f) y números.", "warn"); return; }
                if (!/^customer-[a-z0-9]+\.cloudflarestream\.com$/.test(d)) { msg("El dominio es como customer-xxxx.cloudflarestream.com.", "warn"); return; }
                if (t.length < 20) { msg("Falta el token de la API.", "warn"); return; }
                msg("Guardando…");
                firebase.firestore().collection("ol_config").doc("cloudflare").set({ cuenta: c, token: t, dominio: d, por: CMFB.usuarioKey(), fecha: new Date().toISOString() })
                    .then(function () { token.value = ""; cuenta.value = ""; dominio.value = ""; msg("Cuenta de video guardada. En unos minutos tocá «Volver a consultar».", "ok"); }, function (e2) { msg(errTxt(e2), "bad"); });
            } }, [el("label", {}, ["Account ID", cuenta]), el("label", {}, ["Dominio del cliente", dominio]), el("label", {}, ["Token de la API", token]),
                el("div", { class: "op-acc" }, [el("button", { type: "submit", class: "op-btn is-fuerte", text: "Guardar cuenta" })])])
        ]);
    }

    /* ---------- arranque ---------- */
    $("ol-eyebrow").textContent = "Calistenia Company · " + NOMBRE + " · Clases en línea";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    var h0 = (location.hash || "").replace("#", ""); if (["entrenadores", "clases", "config"].indexOf(h0) >= 0) M.vista = h0;
    msg("Cargando…");
    CMFB.listo.then(cargar).then(function () { msg(""); if (M.vista === "config") estadoVideo(); else pintar(); }, function (e) { msg(errTxt(e), "bad"); pintar(); });
})();
