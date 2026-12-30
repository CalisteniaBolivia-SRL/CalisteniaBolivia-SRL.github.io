/* =====================================================================================================
   WhatsApp automático por ManyChat (Bolivia y Paraguay; un ManyChat por país).
   - MCENV.boton(lista): en el CRM, «Enviar WhatsApp a estos N» con el flujo elegido (una plantilla aprobada).
   - MCENV.auto(): una vez por día, el recordatorio a los que vencen en los próximos días (si está activado).
   - La configuración (clave de la API, flujos y envío automático) se hace en Redes → Instagram y WhatsApp.
   El envío lo hace el servidor (función manychatEnviar): no repite la misma campaña a una persona en 7 días.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", PAIS = PY ? "paraguay" : "bolivia", LOTE = 300;
    var URL_FN = window.CM_MC_ENVIAR || ("https://southamerica-east1-" + ((window.CM_FIREBASE_CONFIG && window.CM_FIREBASE_CONFIG.projectId) || "centro-de-comando-a57cf") + ".cloudfunctions.net/manychatEnviar");
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function db() { return firebase.firestore(); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: PY ? "America/Asuncion" : "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    function parse(t, d) { try { return JSON.parse(t); } catch (e) { return d; } }
    var cfgP = null;
    function config() {
        if (!cfgP) cfgP = db().collection("mc_cfg").doc(PAIS).get().then(function (d) { var x = d.exists ? d.data() : {}; return { flujos: parse(x.flujos, []), auto: parse(x.auto, {}) }; }, function () { return { flujos: [], auto: {} }; });
        return cfgP;
    }
    /* Envía en tandas de 300 y suma los resultados. */
    function enviar(contactos, flow, campana, progreso) {
        var u = firebase.auth().currentUser; if (!u) return Promise.reject(new Error("Tu sesión venció: volvé a entrar."));
        var tot = { enviados: 0, repetidos: 0, sin_telefono: 0, no_quieren: [], errores: [] }, partes = [];
        for (var i = 0; i < contactos.length; i += LOTE) partes.push(contactos.slice(i, i + LOTE));
        return partes.reduce(function (p, parte, n) {
            return p.then(function () {
                if (progreso) progreso(n * LOTE, contactos.length);
                return u.getIdToken().then(function (t) { return fetch(URL_FN, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }, body: JSON.stringify({ pais: PAIS, flow_ns: flow, campana: campana, contactos: parte }) }); })
                    .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Error " + r.status); return j; }); })
                    .then(function (j) { tot.enviados += j.enviados || 0; tot.repetidos += j.repetidos || 0; tot.sin_telefono += j.sin_telefono || 0; tot.no_quieren = tot.no_quieren.concat(j.no_quieren || []); tot.errores = tot.errores.concat(j.errores || []); });
            });
        }, Promise.resolve()).then(function () { return tot; });
    }
    function resumen(r) {
        return r.enviados + " enviado" + (r.enviados === 1 ? "" : "s") + (r.repetidos ? " · " + r.repetidos + " ya lo habían recibido esta semana" : "") + (r.sin_telefono ? " · " + r.sin_telefono + " sin teléfono válido" : "") + ((r.no_quieren || []).length ? " · " + r.no_quieren.length + " pidieron no recibir WhatsApp" : "") + (r.errores.length ? " · " + r.errores.length + " con error (" + r.errores[0].error + ")" : "");
    }

    /* Botón para una lista del CRM: lista = [{ cliente|nombre, telefono }] */
    function boton(lista) {
        var caja = el("div", { class: "mc-envio" }), contactos = (lista || []).map(function (c) { return { nombre: c.cliente || c.nombre || "", telefono: c.telefono || "" }; }).filter(function (c) { return c.telefono; });
        if (!contactos.length) return caja;
        var b = el("button", { type: "button", class: "co-btn co-wa", text: "WhatsApp automático a estos " + contactos.length + " (ManyChat)" });
        b.onclick = function () {
            b.disabled = true;
            config().then(function (cfg) {
                caja.textContent = "";
                if (!cfg.flujos.length) { caja.appendChild(el("p", { class: "co-muted", text: "Falta cargar los mensajes (flujos) de ManyChat en Redes → Instagram y WhatsApp." })); b.disabled = false; caja.appendChild(b); return; }
                var sel = el("select", { class: "dash-select", "aria-label": "Mensaje" }, cfg.flujos.map(function (f) { return el("option", { value: f.ns, text: f.nombre }); }));
                var ir = el("button", { type: "button", class: "co-primario", text: "Enviar ahora" }), est = el("p", { class: "co-muted", role: "status" });
                ir.onclick = function () {
                    var f = cfg.flujos.filter(function (x) { return x.ns === sel.value; })[0];
                    if (!confirm("Se le manda «" + f.nombre + "» por WhatsApp a " + contactos.length + " clientes. ¿Seguro?")) return;
                    ir.disabled = true; sel.disabled = true;
                    enviar(contactos, f.ns, f.nombre, function (n, t) { est.textContent = "Enviando… " + n + " de " + t; })
                        .then(function (r) { est.textContent = "Listo: " + resumen(r) + "."; }, function (e) { est.textContent = "No se pudo: " + e.message; ir.disabled = false; sel.disabled = false; });
                };
                caja.appendChild(el("div", { class: "co-acciones" }, [el("label", {}, ["Mensaje ", sel]), ir, el("button", { type: "button", class: "co-btn", text: "Cancelar", onclick: function () { caja.textContent = ""; b.disabled = false; caja.appendChild(b); } })]));
                caja.appendChild(est);
            });
        };
        caja.appendChild(b);
        return caja;
    }

    /* Recordatorio automático a los que vencen pronto: una vez por día y por país (el primero que abre el CRM lo dispara). */
    function auto() {
        /* Con «Lectura» no se dispara: gastaría la única corrida del día sin enviar nada. */
        if (window.CRM_NIVEL && (!CRM_NIVEL.opera("atencion") || !CRM_NIVEL.opera("automatizaciones") || !CRM_NIVEL.opera("conversaciones"))) return Promise.resolve(null);
        return config().then(function (cfg) {
            var a = cfg.auto || {}; if (!a.activo || !a.ns) return null;
            var ref = db().collection("mc_corrida").doc(PAIS + "_" + hoy());
            return ref.get().then(function (d) {
                if (d.exists) return d.data();
                return ref.set({ estado: "enviando", fecha: new Date().toISOString() }).then(function () {
                    var dias = Math.max(1, Math.min(7, Number(a.dias) || 3)), acc = [];
                    var pag = function (off) {
                        return window.CM.llamar("clientes_por_vencer", { dias: dias, limite: 200, offset: off }).then(function (r) {
                            if (typeof r === "string") r = parse(r, {}); r = (r && r.result && !r.filas) ? r.result : (r || {});
                            acc = acc.concat(r.filas || []); return r.siguiente_offset && acc.length < 2000 ? pag(r.siguiente_offset) : acc;
                        });
                    };
                    return pag(0).then(function (l) {
                        var c = l.map(function (f) { return { nombre: f.cliente || f.nombre || "", telefono: f.telefono || "" }; }).filter(function (x) { return x.telefono; });
                        return c.length ? enviar(c, a.ns, "por-vencer") : { enviados: 0, repetidos: 0, sin_telefono: 0, errores: [] };
                    }).then(function (r) {
                        var d2 = { estado: "listo", fecha: new Date().toISOString(), enviados: r.enviados, repetidos: r.repetidos, errores: r.errores.length, texto: resumen(r) };
                        return ref.set(d2).then(function () { return d2; });
                    }, function (e) { var d3 = { estado: "error", fecha: new Date().toISOString(), texto: String(e.message).slice(0, 200) }; return ref.set(d3).then(function () { return d3; }); });
                });
            });
        }).catch(function () { return null; });
    }
    /* Aviso arriba del CRM con lo que salió hoy. */
    function avisoAuto(destino) {
        return auto().then(function (d) {
            if (!d || !destino) return;
            destino.prepend(el("p", { class: "co-msg" + (d.estado === "error" ? " is-bad" : " is-ok"), role: "status", text: d.estado === "enviando" ? "WhatsApp automático: se están mandando los recordatorios de hoy." : d.estado === "error" ? "WhatsApp automático de hoy: no se pudo (" + d.texto + "). Revisá Redes → Instagram y WhatsApp." : "WhatsApp automático de hoy (vencen pronto): " + d.texto + "." }));
        });
    }
    window.MCENV = { boton: boton, auto: auto, avisoAuto: avisoAuto, config: config, enviar: enviar, PAIS: PAIS };
})();
