/* Huellero sin molinete · tablero. Dirección activa el huellero de una sucursal y genera la clave de su computadora;
   Atención al Cliente ve quién entró hoy. Las huellas NO están acá: quedan en la computadora de la sucursal (programa en dashboard/kiosco/huellero/).
   Datos: hu_equipo/<sucursal> (estado), hu_asistencia (cada ingreso). Solo Bolivia por ahora: el ERP de Paraguay no entrega datos de clientes a este módulo. */
(function () {
    "use strict";
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tipo) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tipo ? " is-" + tipo : ""); m.hidden = !t; }
    var db = function () { return firebase.firestore(); };
    var M = { equipos: {}, asist: {}, todas: [], claves: {}, esDir: false, bajas: [], abiertas: {}, busca: {} };
    var T = (window.CM_USUARIO && window.CM_USUARIO.tableros || []).concat(window.CM_USUARIO && window.CM_USUARIO.tableros_py || []);
    M.esDir = T.indexOf("direccion") >= 0;
    function hoy() { return new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10); }
    function ms(t) { return t && t.toMillis ? t.toMillis() : 0; }
    function hace(t) {
        var s = Math.max(0, Math.round((Date.now() - t) / 1000));
        return s < 90 ? "hace un momento" : s < 3600 ? "hace " + Math.round(s / 60) + " min" : s < 86400 ? "hace " + Math.round(s / 3600) + " h" : "hace " + Math.round(s / 86400) + " días";
    }
    var ESTADO = { habilitado: "Habilitado", vencido: "Paquete vencido", sin_paquete: "Sin paquete", personal: "Personal" };
    /* Si la entrada quedó como asistencia en el ERP (hu_asistencia.erp_estado). Las entradas anteriores al cambio no tienen el dato. */
    var ERP = { ok: "Registrada", rechazado: "No la aceptó", error: "Error (se reintenta)", pendiente: "Enviando…", no_aplica: "No corresponde", apagado: "Apagado", molinete: "Por el lector (molinete)" };
    M.puedeBorrar = T.indexOf("direccion") >= 0 || T.indexOf("administracion") >= 0;

    /* Quitar la huella de una persona: el pedido queda pendiente y la computadora lo hace en su próximo latido (máximo ~1 minuto). */
    function quitarHuella(id, p) {
        if (!confirm("¿Quitar la huella de " + (p.nombre || "esta persona") + " de la computadora de esta sucursal? Tendrá que volver a registrarse para entrar con el dedo.")) return;
        msg("Pidiendo que se quite la huella…");
        var u = firebase.auth().currentUser;
        if (!u) { msg("Volvé a ingresar con tu usuario del ERP.", "warn"); return; }
        u.getIdToken().then(function (tok) {
            return fetch("https://southamerica-east1-" + (window.CM_FIREBASE_CONFIG ? window.CM_FIREBASE_CONFIG.projectId : "centro-de-comando-a57cf") + ".cloudfunctions.net/huelleroIngesta", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok }, body: JSON.stringify({ key_sucursal: id, accion: "borrar", key_usuario: p.key_usuario }) });
        }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (r) {
            if (!r.ok) { msg((r.j && r.j.error) || "No se pudo pedir el cambio.", "bad"); return; }
            msg("Listo: la computadora quita la huella de " + (p.nombre || "esa persona") + " en menos de un minuto. Si la computadora está apagada, se hace cuando vuelva a conectarse.");
        }).catch(function (e) { msg("No se pudo pedir el cambio: " + (e && e.message), "bad"); });
    }

    function pintar() {
        var v = $("hu-vista"); v.textContent = "";
        var ids = Object.keys(M.equipos).sort(function (a, b) { return String(M.equipos[a].nombre || a).localeCompare(String(M.equipos[b].nombre || b)); });
        if (!ids.length) v.appendChild(el("p", { class: "op-muted", text: M.esDir ? "Todavía no hay ningún huellero. Elegí la sucursal arriba y apretá «Activar huellero»." : "Todavía no hay ningún huellero activado. Pedile a Dirección que lo active." }));
        ids.forEach(function (id) {
            var e = M.equipos[id], visto = ms(e.visto), vivo = visto && Date.now() - visto < 3 * 60000;
            var lista = (M.asist[id] || []).slice().sort(function (a, b) { return String(b.fecha).localeCompare(String(a.fecha)); });
            var card = el("div", { class: "hu-card" }, [
                el("h2", { text: e.nombre || id }),
                el("div", { class: "hu-fila" }, [
                    el("span", {}, [el("span", { class: "hu-punto " + (vivo ? "ok" : "mal") }), vivo ? "Computadora conectada" : (visto ? "Sin señal · visto " + hace(visto) : "La computadora todavía no se conectó")]),
                    el("span", { text: "Lector: " + (visto ? (e.lector ? "conectado" : "NO detectado") : "—") }),
                    el("span", { text: "Huellas registradas: " + (visto ? (e.registradas || 0) : "—") }),
                    el("span", { text: "Entradas hoy: " + lista.length })
                ])
            ]);
            if (M.esDir) {
                var acc = el("div", { class: "hu-acc" }, [
                    el("button", { type: "button", class: "op-btn", onclick: function () { clave(id); } }, [e.clave_fecha ? "Generar clave nueva" : "Generar clave de la computadora"]),
                    el("button", { type: "button", class: "op-btn", onclick: function () { apagar(id, e.activo === false); } }, [e.activo === false ? "Volver a activar" : "Desactivar"])
                ]);
                card.appendChild(acc);
                if (M.claves[id]) card.appendChild(el("div", { class: "hu-clave" }, [el("b", { text: "Texto para C:\\huellero\\config.json de la computadora de esa sucursal (se muestra una sola vez; copialo ahora): " }), el("div", { text: M.claves[id] })]));
                else if (e.clave_fecha) card.appendChild(el("p", { class: "op-muted", text: "Clave creada el " + String(e.clave_fecha).slice(0, 10) + ". Si se perdió, generá una nueva (la anterior deja de servir)." }));
            }
            var gente = (Array.isArray(e.personas) ? e.personas : []).slice().sort(function (a, b) { return String(a.nombre || a.key_usuario).localeCompare(String(b.nombre || b.key_usuario), "es"); });
            if (visto) {
                /* Lista plegada: se abre con un toque. Se acuerda si estaba abierta (pintar() corre en cada latido). */
                var hu = el("details", { class: "hu-personas" }, [el("summary", { text: "Huellas registradas en esta computadora (" + gente.length + ")" })]);
                if (M.abiertas[id]) hu.open = true;
                hu.addEventListener("toggle", function () { M.abiertas[id] = hu.open; });
                if (!gente.length) hu.appendChild(el("p", { class: "op-muted", text: "Todavía no hay huellas registradas en esta computadora." }));
                else {
                    var cuerpo = el("div");
                    var busca = el("input", { type: "search", class: "hu-buscar", placeholder: "Buscar por nombre…", "aria-label": "Buscar persona" });
                    busca.value = M.busca[id] || "";
                    var filtrar = function () {
                        var q = busca.value.trim().toLowerCase(); M.busca[id] = busca.value;
                        cuerpo.textContent = "";
                        gente.filter(function (p) { return !q || String(p.nombre || p.key_usuario).toLowerCase().indexOf(q) >= 0; }).forEach(function (p) {
                            cuerpo.appendChild(el("div", { class: "hu-persona" }, [el("span", { text: p.nombre || p.key_usuario }),
                                M.puedeBorrar ? el("button", { type: "button", class: "op-btn", onclick: function () { quitarHuella(id, p); } }, ["Quitar huella"]) : null]));
                        });
                        if (!cuerpo.firstChild) cuerpo.appendChild(el("p", { class: "op-muted", text: "Nadie con ese nombre." }));
                    };
                    busca.addEventListener("input", filtrar);
                    hu.appendChild(busca); hu.appendChild(cuerpo); filtrar();
                }
                if (M.puedeBorrar) hu.appendChild(el("p", { class: "op-muted", text: "Para actualizar una huella: que la persona vuelva a registrarse en la computadora con el programa (reemplaza la anterior)." }));
                card.appendChild(hu);
            }
            if (lista.length) {
                /* Una fila por persona (no una por pasada): última hora, veces de hoy, estado y días. */
                var por = {};
                lista.forEach(function (a) {
                    var k = a.key_usuario || a.nombre || "";
                    if (!por[k]) por[k] = { nombre: a.nombre, veces: 0, ultima: a };
                    por[k].veces++;
                    if (String(a.fecha) > String(por[k].ultima.fecha)) por[k].ultima = a;
                });
                var filas = Object.keys(por).map(function (k) { return por[k]; }).sort(function (x, y) { return String(y.ultima.fecha).localeCompare(String(x.ultima.fecha)); });
                var t = el("table", { class: "hu-tabla" }, [el("thead", {}, [el("tr", {}, ["Última entrada", "Persona", "Veces hoy", "Estado", "Días", "En el ERP"].map(function (x) { return el("th", { text: x }); }))])]);
                var tb = el("tbody");
                filas.slice(0, 60).forEach(function (f) {
                    var a = f.ultima;
                    tb.appendChild(el("tr", {}, [el("td", { text: String(a.fecha).length > 15 ? new Date(a.fecha).toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit", timeZone: "America/La_Paz" }) : "" }),
                        el("td", { text: a.nombre || "" }), el("td", { text: String(f.veces) }), el("td", { class: "hu-est-" + a.estado, text: ESTADO[a.estado] || a.estado || "" }), el("td", { text: a.dias == null ? "" : String(a.dias) }),
                        el("td", { title: a.erp_detalle || "", text: ERP[a.erp_estado] || "—" })]));
                });
                t.appendChild(tb); card.appendChild(t);
            }
            v.appendChild(card);
        });
    }

    function pintarAlta() {
        var a = $("hu-alta"); a.textContent = "";
        if (!M.esDir) return;
        var libres = M.todas.filter(function (s) { return !M.equipos[s.key]; });
        if (!libres.length) { a.appendChild(el("p", { class: "op-muted", text: M.todas.length ? "Todas las sucursales ya tienen huellero activado." : "La lista de sucursales se carga sola en unos minutos (la prepara el servidor). Volvé a abrir esta página más tarde." })); return; }
        var sel = el("select", { id: "hu-sel" }, [el("option", { value: "", text: "Elegí la sucursal…" })].concat(libres.map(function (s) { return el("option", { value: s.key, text: s.nombre }); })));
        a.className = "hu-alta";
        a.appendChild(sel);
        a.appendChild(el("button", { type: "button", class: "op-btn", onclick: function () {
            var k = sel.value; if (!k) { msg("Elegí la sucursal primero.", "warn"); return; }
            var s = M.todas.filter(function (x) { return x.key === k; })[0];
            db().collection("hu_equipo").doc(k).set({ nombre: s.nombre, activo: true, creado: new Date().toISOString() }).then(function () { msg("Huellero activado en " + s.nombre + ". Ahora generá la clave de su computadora."); }, function (e) { msg("No se pudo activar: " + (e && e.message), "bad"); });
        } }, ["Activar huellero"]));
    }

    function clave(id) {
        msg("Generando la clave…");
        var u = firebase.auth().currentUser;
        if (!u) { msg("Volvé a ingresar con tu usuario del ERP.", "warn"); return; }
        u.getIdToken().then(function (tok) {
            return fetch("https://southamerica-east1-" + (window.CM_FIREBASE_CONFIG ? window.CM_FIREBASE_CONFIG.projectId : "centro-de-comando-a57cf") + ".cloudfunctions.net/huelleroClave", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok }, body: JSON.stringify({ key_sucursal: id }) });
        }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (r) {
            if (!r.ok || !r.j.clave) { msg((r.j && r.j.error) || "No se pudo generar la clave.", "bad"); return; }
            M.claves[id] = JSON.stringify({ sucursal: id, clave: r.j.clave }); msg("Clave lista. Copiala al programa de la computadora de la sucursal: no se vuelve a mostrar.", ""); pintar();
        }).catch(function (e) { msg("No se pudo generar la clave: " + (e && e.message), "bad"); });
    }
    function apagar(id, activar) {
        db().collection("hu_equipo").doc(id).update({ activo: !!activar }).then(function () { msg(activar ? "Huellero activado." : "Huellero desactivado: la computadora ya no puede avisar entradas."); }, function (e) { msg("No se pudo cambiar: " + (e && e.message), "bad"); });
    }

    /* ---------- Pestaña Historial: qué se hizo con el huellero (el detalle de cada paso está en la bitácora de desarrollo) ---------- */
    var HISTORIAL = [
        ["2026-12-16", "Cada entrada reconocida por el huellero queda como asistencia en el ERP.", "PR #489 · publicado"],
        ["2026-12-16", "Pedido a Servisofts: que el sistema entregue las huellas de los clientes.", "PR #491 · publicado"],
        ["2026-12-16", "Versión 1.4: las huellas se guardan cifradas en la computadora.", "PR #495 · publicado"],
        ["2026-12-17", "Versión 1.5: trae solas las huellas ya registradas en el sistema (Servisofts).", "PR #497 · publicado"],
        ["2026-12-17", "Versión 1.6: corre como servicio de Windows, arranca solo con la computadora.", "PR #498 · publicado"],
        ["2026-12-18", "Equipetrol: huellero instalado en la computadora de la caja, con el driver del lector. Funciona y marca entradas.", "En la sucursal"],
        ["2026-12-18", "Tarjeta «Huellero sin molinete» visible en el Centro de mando.", "PR #518 y #519 · publicado"],
        ["2026-12-18", "Tablero: pestaña Historial y lista de huellas que se abre y se cierra, con buscador.", "Este cambio"],
        ["2026-12-18", "Versión 1.7: registrar huellas desde calisteniabolivia.com con el mismo lector.", "PR #521 · esperando a Servisofts", true]
    ];
    var PENDIENTES = [
        "Servisofts: que pase la key del punto de venta de Equipetrol y confirme que el servidor responde al registro de huella.",
        "Con eso: publicar la versión 1.7, cargarla en la caja de Equipetrol y probar el registro desde la web con un cliente.",
        "Apagar el huellero de la computadora con usuario ADMIN, que usa la misma clave.",
        "Cambiar más adelante la llave de Servisofts y la clave de la computadora."
    ];
    function pintarHistorial() {
        var p = $("pan-hist"); p.textContent = "";
        p.appendChild(el("p", { class: "op-muted", text: "Lo que se fue haciendo con el huellero, de lo más viejo a lo más nuevo." }));
        p.appendChild(el("ol", {}, HISTORIAL.map(function (h) {
            return el("li", {}, [el("span", { class: "hu-fecha", text: h[0].split("-").reverse().join("/") }), el("span", { text: h[1] }), el("span", { class: "hu-pr" + (h[3] ? " pend" : ""), text: h[2] })]);
        })));
        p.appendChild(el("h3", { text: "Pendientes" }));
        p.appendChild(el("ul", {}, PENDIENTES.map(function (t) { return el("li", { text: t }); })));
    }
    function pestana(cual) {
        ["suc", "hist"].forEach(function (k) { $("tab-" + k).setAttribute("aria-selected", String(k === cual)); $("pan-" + k).hidden = k !== cual; });
        if (cual === "hist") pintarHistorial();
        try { history.replaceState(null, "", cual === "hist" ? "#historial" : location.pathname + location.search); } catch (e) {}
    }
    $("tab-suc").onclick = function () { pestana("suc"); };
    $("tab-hist").onclick = function () { pestana("hist"); };
    if (location.hash === "#historial") pestana("hist");

    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    var q = $("cm-quien"); if (q && window.CM_USUARIO) q.textContent = window.CM_USUARIO.nombre || "";

    if (window.CM_PAIS && window.CM_PAIS !== "bolivia") { msg("Todavía no disponible en Paraguay: el ERP de Paraguay no entrega a este módulo los datos de clientes (paquetes y días). El módulo ya está listo y se conecta cuando haya ese dato.", "warn"); return; }
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a ingresar con tu usuario del ERP.", "warn"); return; }
        msg("");
        db().collection("srv_molinetes").doc("catalogo").get().then(function (d) { M.todas = d.exists ? d.data().todas || [] : []; pintarAlta(); }, function () {});
        db().collection("hu_equipo").onSnapshot(function (s) {
            s.docChanges().forEach(function (c) {
                var id = c.doc.id;
                if (c.type === "removed") { delete M.equipos[id]; return; }
                M.equipos[id] = c.doc.data();
                if (c.type === "added" && !M.bajas[id]) M.bajas[id] = db().collection("hu_asistencia").where("key_sucursal", "==", id).where("dia", "==", hoy()).onSnapshot(function (r) { M.asist[id] = r.docs.map(function (x) { return x.data(); }); pintar(); }, function () {});
            });
            pintarAlta(); pintar();
        }, function (e) { msg(e && e.code === "permission-denied" ? "No tenés permiso para ver el huellero o falta publicar las reglas." : (e && e.message) || String(e), "bad"); });
    });
})();
