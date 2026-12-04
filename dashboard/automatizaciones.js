/* =====================================================================================================
   Automatizaciones · pantalla (Bolivia y Paraguay, el mismo módulo; cada país con lo suyo en la base).
   Lo hace el servidor (functions/auto.js) solo, todos los días; acá se ve, se aprueba y se resuelve:
   - Estado de cada automatización, «Correr ahora» y pausar (Dirección). Bolivia: conectar el servidor con Calistenia.
   - Alertas abiertas (cajas y molinetes) · Cierre del día · Renovaciones por aprobar (nada sale sin un «sí») ·
     Vencidos en la cola de las ATC · Caja contra banco (tareas) · Entrenador del mes (propuesta).
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", PAIS = PY ? "paraguay" : "bolivia", PRE = PY ? "py_" : "";
    var MON = PY ? "Gs" : "Bs", TZ = PY ? "America/Asuncion" : "America/La_Paz";
    var CFGF = window.CM_FIREBASE_CONFIG || {};
    var URL_FN = window.CM_AUTO_URL || ("https://southamerica-east1-" + (CFGF.projectId || "centro-de-comando-a57cf") + ".cloudfunctions.net/auto");
    var CAL = window.CM_AUTO_CAL || "https://calistenia.servisofts.com";
    var SCOPES = "calistenia:read clientes:read ventas:read caja:read reportes:read bancos:read facturacion:read molinetes:read";
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) {
            var v = attrs[k];
            if (k === "text") e.textContent = v; else if (k === "class") e.className = v;
            else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v);
            else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v);
        });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" || typeof h === "number" ? document.createTextNode(String(h)) : h); });
        return e;
    }
    function db() { return firebase.firestore(); }
    function col(n) { return db().collection(PRE + n); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    function corta(s) { var p = String(s || "").slice(0, 10).split("-"); return p.length === 3 ? p[2] + "/" + p[1] : "—"; }
    function cuando(iso) { if (!iso) return "nunca"; var d = new Date(iso); return isNaN(d) ? "—" : d.toLocaleString("es-BO", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); }
    function plata(n) { return MON + " " + Math.round(Number(n) || 0).toLocaleString(PY ? "es-PY" : "es-BO"); }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function docs(q) { return q.get().then(function (s) { return s.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }); }); }
    function rol(r) { return window.CMFB && (CMFB.tieneRolPais ? CMFB.tieneRolPais(r) : CMFB.tieneRol(r)); }
    var S = {};

    var TAREAS = [
        { id: "alertas", nombre: "Alertas de caja y molinete", cuando: "Cada 15 minutos, en horario", que: "Cajas abiertas de más o sin cerrar y molinetes caídos o sin entradas." },
        { id: "renovaciones", nombre: "Renovaciones y vencidos", cuando: "Todos los días, 07:30", que: "Arma los mensajes de renovación (esperan tu «sí») y pasa los vencidos de 30 días a la cola de cada sucursal para las ATC." },
        { id: "banco", nombre: "Caja contra banco", cuando: "Todos los días, 07:30 (el día anterior)", que: "Transferencias, QR y efectivo cobrados contra lo que entró al banco, por sucursal. Cada diferencia queda como tarea." },
        { id: "cierre", nombre: "Cierre del día", cuando: "Todos los días, 22:30", que: "Resumen del día para el director: ventas, asistencia, cajas, alertas y renovaciones." },
        { id: "entrenador", nombre: "Entrenador del mes", cuando: "El día 1, 08:30", que: "Puntaje de cada entrenador del mes anterior y la propuesta por sucursal (la usás en Plan de clases)." }
    ];

    /* ---------- conexión del servidor con Calistenia (Bolivia, una sola vez, Dirección) ---------- */
    /* Calistenia solo acepta volver a una dirección local: el navegador termina en 127.0.0.1 («no se puede acceder»)
       y el director pega esa dirección acá. Nada corre en su computadora. */
    var REDIRECT = window.CM_AUTO_VUELTA || "http://127.0.0.1:8765/centro-de-mando";
    function azar(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return b64(a); }
    function b64(bytes) { var s = ""; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
    function form(o) { return Object.keys(o).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(o[k]); }).join("&"); }
    function conectar() {
        var ventana = null; try { ventana = window.open("about:blank", "_blank"); } catch (e) {}
        var cli = null; try { cli = JSON.parse(localStorage.getItem("auto_cliente") || "null"); } catch (e) {}
        var reg = cli && cli.redirect === REDIRECT ? Promise.resolve(cli.id) : fetch(CAL + "/mcp/register", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ client_name: "Centro de mando · automatizaciones", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], scope: SCOPES }) })
            .then(function (r) { if (!r.ok) throw new Error("Calistenia no registró la conexión (" + r.status + ")."); return r.json(); })
            .then(function (d) { localStorage.setItem("auto_cliente", JSON.stringify({ id: d.client_id, redirect: REDIRECT })); return d.client_id; });
        return reg.then(function (id) {
            var v = azar(48), st = azar(24);
            return crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)).then(function (h) {
                localStorage.setItem("auto_pkce", JSON.stringify({ v: v, st: st, id: id }));
                var u = CAL + "/mcp/authorize?" + form({ response_type: "code", client_id: id, redirect_uri: REDIRECT, scope: SCOPES, state: st, code_challenge: b64(new Uint8Array(h)), code_challenge_method: "S256", resource: "https://calistenia.servisofts.com/mcp" });
                if (ventana && !ventana.closed) ventana.location.href = u; else location.href = u;
                pintar();
                msg("Se abrió Calistenia en otra pestaña. Entrá, autorizá y después pegá abajo la dirección donde terminó.", "warn");
            });
        }).catch(function (e) { if (ventana && !ventana.closed) ventana.close(); msg(e.message, "bad"); });
    }
    /* Lo que el director pega: la dirección completa de la pestaña donde terminó Calistenia (o solo el código). */
    function pegado(texto) {
        texto = String(texto || "").trim();
        var q = null;
        try { q = new URL(texto).searchParams; } catch (e) { q = new URLSearchParams(texto.indexOf("?") >= 0 ? texto.slice(texto.indexOf("?") + 1) : texto.indexOf("=") >= 0 ? texto : "code=" + texto); }
        return terminar(q, true);
    }
    function cajaPegar() {
        var p = null; try { p = JSON.parse(localStorage.getItem("auto_pkce") || "null"); } catch (e) {}
        if (!p) return null;
        var inp = el("input", { type: "text", placeholder: "http://127.0.0.1:8765/centro-de-mando?code=…", "aria-label": "Dirección donde terminó Calistenia" });
        inp.style.cssText = "flex:1;min-width:220px;font:inherit;font-size:13px;padding:6px 8px;background:#0D0E10;color:#FFFFFF;border:1px solid #3A3E44;border-radius:0";
        var b = el("button", { type: "button", class: "op-btn is-rojo", text: "Terminar conexión", onclick: function () { if (!inp.value.trim()) { inp.focus(); return; } b.disabled = true; pegado(inp.value).then(cargar); } });
        return el("div", {}, [
            el("p", { class: "op-muted", text: "Paso final: después de autorizar, la pestaña de Calistenia muestra «No se puede acceder a este sitio» (127.0.0.1). Es normal. Copiá la dirección completa de esa pestaña (la barra de arriba) y pegala acá." }),
            el("div", { class: "op-acc" }, [inp, b])]);
    }
    function llamar(cuerpo) {
        var u = firebase.auth().currentUser; if (!u) return Promise.reject(new Error("Tu sesión venció: volvé a entrar."));
        return u.getIdToken().then(function (t) { return fetch(URL_FN, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }, body: JSON.stringify(Object.assign({ pais: PAIS }, cuerpo)) }); })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || "Error " + r.status); return j; }); });
    }
    function vuelta() {
        var q = new URLSearchParams(location.search);
        if (!q.get("code") && !q.get("error")) return Promise.resolve();
        history.replaceState(null, "", location.pathname + (PY ? "?pais=paraguay" : ""));
        return terminar(q, false);
    }
    function terminar(q, pegada) {
        var p = null; try { p = JSON.parse(localStorage.getItem("auto_pkce") || "null"); } catch (e) {}
        if ((!q.get("code") || /\s/.test(q.get("code"))) && !q.get("error")) { msg("En lo que pegaste no está el código de Calistenia. Copiá la dirección completa de la pestaña.", "bad"); return Promise.resolve(); }
        if (q.get("error")) { msg("Calistenia no autorizó: " + (q.get("error_description") || q.get("error")), "bad"); return Promise.resolve(); }
        if (!p || (q.get("state") ? p.st !== q.get("state") : !pegada)) { msg("La respuesta de Calistenia no coincide. Probá de nuevo.", "bad"); return Promise.resolve(); }
        msg("Conectando el servidor con Calistenia…");
        return llamar({ pais: "bolivia", accion: "conectar", code: q.get("code"), verifier: p.v, client_id: p.id, redirect_uri: REDIRECT })
            .then(function () { localStorage.removeItem("auto_pkce"); msg("Listo: el servidor quedó conectado con Calistenia. Las automatizaciones ya corren solas.", "ok"); }, function (e) { msg(e.message, "bad"); });
    }

    /* ---------- carga ---------- */
    function cargar() {
        var lee = function (p) { return p.then(null, function () { return null; }); };
        return Promise.all([
            lee(db().collection("auto_estado").doc(PAIS).get().then(function (d) { return d.exists ? d.data() : {}; })),
            lee(db().collection("auto_cfg").doc(PAIS).get().then(function (d) { return d.exists ? d.data() : {}; })),
            lee(docs(col("auto_alerta").where("estado", "==", "abierta"))),
            lee(docs(col("auto_cierre").orderBy("fecha", "desc").limit(7))),
            lee(docs(col("auto_renov").where("estado", "==", "pendiente"))),
            lee(docs(col("auto_tarea").where("estado", "==", "pendiente"))),
            lee(docs(col("auto_entrenador").orderBy("mes", "desc").limit(1))),
            lee(docs(col("com_cola").where("grupo", "==", "auto")))
        ]).then(function (a) {
            S.estado = a[0] || {}; S.cfg = a[1] || {}; S.alertas = a[2]; S.cierres = a[3]; S.renov = a[4]; S.tareas = a[5]; S.entrenador = a[6] && a[6][0]; S.cola = a[7];
            pintar();
        });
    }

    /* ---------- pintar ---------- */
    function seccion(id, titulo, sub, rojo) { var s = el("section", { class: "op-card" + (rojo ? " is-rojo" : ""), id: "au-" + id }, [el("h2", { text: titulo })]); if (sub) s.appendChild(el("p", { class: "op-muted", text: sub })); return s; }
    function pintar() {
        var v = $("au-vista"); v.textContent = "";
        var dir = rol("direccion");
        v.appendChild(vistaEstado(dir));
        if (S.alertas) v.appendChild(vistaAlertas());
        if (S.cierres) v.appendChild(vistaCierre());
        if (S.renov) v.appendChild(vistaRenov());
        if (S.cola) v.appendChild(vistaCola());
        if (S.tareas) v.appendChild(vistaBanco());
        if (S.entrenador !== undefined && (S.entrenador || dir)) v.appendChild(vistaEntrenador());
    }

    function vistaEstado(dir) {
        var s = seccion("estado", "Qué hace el sistema solo", "Nada que le llegue a un cliente sale sin el «sí» de Dirección o de la Jefa de ATC. Lo demás (alertas, listas, tareas, resúmenes) corre solo.");
        if (!PY) {
            var cx = S.estado.conexion || {};
            var linea = el("div", { class: "op-acc" }, [el("span", { class: "op-chip " + (cx.conectado ? "is-ok" : "is-bad"), text: cx.conectado ? "Conectado con Calistenia" : "Sin conexión con Calistenia" }),
                el("span", { class: "op-muted", text: cx.conectado ? "Desde " + cuando(cx.fecha) + (cx.por ? " · " + cx.por : "") : (cx.caida ? "Se cortó el " + cuando(cx.caida) + ". " : "") + "Sin esta conexión, en Bolivia las automatizaciones no pueden leer los datos." })]);
            if (dir) linea.appendChild(el("button", { type: "button", class: "op-btn" + (cx.conectado ? "" : " is-rojo"), text: cx.conectado ? "Volver a conectar" : "Conectar con Calistenia", onclick: conectar }));
            s.appendChild(linea);
            var cp = dir && cajaPegar(); if (cp) s.appendChild(cp);
        }
        var pausa = S.cfg.pausa || {}, t = el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Automatización" }), el("th", { text: "Cuándo" }), el("th", { text: "Última vez" }), el("th", { text: "" })])])]), tb = el("tbody");
        TAREAS.forEach(function (x) {
            var e = S.estado[x.id] || {};
            var est = pausa[x.id] ? el("span", { class: "op-chip is-warn", text: "En pausa" }) : !e.ultima ? el("span", { class: "op-chip", text: "Todavía no corrió" }) : el("span", { class: "op-chip " + (e.ok ? "is-ok" : "is-bad"), text: e.ok ? "Bien · " + cuando(e.ultima) : "Falló · " + cuando(e.ultima) });
            var acc = el("div", { class: "op-acc" });
            if (dir) {
                var b = el("button", { type: "button", class: "op-btn", text: "Correr ahora" });
                b.onclick = function () { b.disabled = true; msg("Corriendo «" + x.nombre + "»…"); llamar({ accion: "correr", tarea: x.id }).then(function () { msg("«" + x.nombre + "» corrió bien.", "ok"); return cargar(); }, function (er) { msg(x.nombre + ": " + er.message, "bad"); b.disabled = false; return cargar(); }); };
                var p = el("button", { type: "button", class: "op-btn", text: pausa[x.id] ? "Reanudar" : "Pausar" });
                p.onclick = function () { var n = Object.assign({}, pausa); n[x.id] = !pausa[x.id]; db().collection("auto_cfg").doc(PAIS).set({ pausa: n, por: CMFB.usuarioKey(), fecha: new Date().toISOString() }, { merge: true }).then(cargar, function (er) { msg(er.message, "bad"); }); };
                acc.appendChild(b); acc.appendChild(p);
            }
            tb.appendChild(el("tr", {}, [el("td", {}, [el("b", { text: x.nombre }), el("div", { class: "op-muted", text: x.que }), e.error && !e.ok ? el("div", { class: "op-msg is-bad", text: e.error }) : null]), el("td", { text: x.cuando }), el("td", {}, [est]), el("td", {}, [acc])]));
        });
        t.appendChild(tb); s.appendChild(el("div", { class: "op-tablewrap", style: "overflow-x:auto" }, [t]));
        if (PY) s.appendChild(el("p", { class: "op-muted", text: "Paraguay: las alertas de molinete, la caja contra banco y el entrenador del mes quedan listas y se activan solas cuando el ERP de Paraguay tenga la asistencia y los movimientos de banco." }));
        return s;
    }

    function vistaAlertas() {
        var s = seccion("alertas", "Alertas abiertas · " + S.alertas.length, S.alertas.length ? "Se cierran solas cuando el problema se resuelve (la caja se cierra, el molinete vuelve a registrar)." : "Sin alertas: cajas y molinetes en orden.", S.alertas.length > 0);
        S.alertas.sort(function (a, b) { return (a.nivel === "alta" ? 0 : 1) - (b.nivel === "alta" ? 0 : 1) || String(a.sucursal).localeCompare(String(b.sucursal)); }).forEach(function (a) {
            s.appendChild(el("div", { class: "au-alerta" }, [el("span", { class: "op-chip " + (a.nivel === "alta" ? "is-bad" : "is-warn"), text: (a.tipo === "caja" ? "Caja" : "Molinete") + " · " + a.sucursal }), el("span", { text: a.texto }), el("span", { class: "op-muted", text: "desde " + cuando(a.primera) })]));
        });
        return s;
    }

    function vistaCierre() {
        var s = seccion("cierre", "Cierre del día", "Lo arma el sistema a las 22:30.");
        if (!S.cierres.length) { s.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay cierres. El primero sale hoy a las 22:30 (o tocá «Correr ahora»)." })); return s; }
        var sel = el("select", { "aria-label": "Día" }, S.cierres.map(function (c, i) { return el("option", { value: i, text: corta(c.fecha) + (c.fecha === hoy() ? " · hoy" : "") }); }));
        var caja = el("div");
        function uno() {
            var c = S.cierres[+sel.value]; caja.textContent = "";
            caja.appendChild(el("pre", { class: "au-texto", text: c.texto || "" }));
            if ((c.sucursales || []).length > 1) {
                var t = el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Sucursal" }), el("th", { class: "is-n", text: "Ventas" }), el("th", { class: "is-n", text: MON })])])]), tb = el("tbody");
                c.sucursales.forEach(function (x) { tb.appendChild(el("tr", {}, [el("td", { text: x.nombre }), el("td", { class: "is-n", text: x.ventas }), el("td", { class: "is-n", text: plata(x.total) })])); });
                t.appendChild(tb); caja.appendChild(el("div", { style: "overflow-x:auto" }, [t]));
            }
            if ((c.errores || []).length) caja.appendChild(el("p", { class: "op-msg is-warn", text: "Datos que no se pudieron leer: " + c.errores.join(" · ") }));
        }
        sel.onchange = uno; s.appendChild(el("div", { class: "op-acc" }, [sel])); s.appendChild(caja); uno();
        return s;
    }

    function marcar(r, estado, canal) { return col("auto_renov").doc(r.id).update({ estado: estado, canal: canal || null, enviado_por: CMFB.usuarioKey(), fecha_envio: new Date().toISOString() }); }
    function vistaRenov() {
        var puede = rol("jefe_atc") || rol("direccion") || rol("administracion");
        var l = S.renov.slice().sort(function (a, b) { return String(a.fecha_fin).localeCompare(String(b.fecha_fin)) || String(a.cliente).localeCompare(String(b.cliente)); });
        var conTel = l.filter(function (r) { return r.wa; });
        var s = seccion("renov", "Renovaciones por aprobar · " + l.length, "Clientes que vencen en los próximos días y todavía no renovaron. El mensaje ya está escrito: aprobá y sale por WhatsApp. Un solo mensaje por vencimiento.");
        if (!l.length) { s.appendChild(el("p", { class: "op-vacio", text: "Nada pendiente." })); return s; }
        if (puede && conTel.length) {
            var zona = el("div", { class: "op-acc" }), est = el("p", { class: "op-msg", role: "status" });
            var bMc = el("button", { type: "button", class: "op-btn is-rojo", text: "Aprobar y enviar a los " + conTel.length + " por ManyChat" });
            bMc.onclick = function () {
                if (!window.MCENV) { msg("No cargó el envío de ManyChat.", "bad"); return; }
                bMc.disabled = true;
                MCENV.config().then(function (cfg) {
                    if (!cfg.flujos.length) { est.className = "op-msg is-warn"; est.textContent = "ManyChat todavía no tiene mensajes cargados (Redes → Instagram y WhatsApp). Mientras tanto, mandalos uno por uno con el botón WhatsApp de cada cliente."; bMc.disabled = false; return; }
                    var selF = el("select", { "aria-label": "Mensaje de ManyChat" }, cfg.flujos.map(function (f) { return el("option", { value: f.ns, text: f.nombre }); }));
                    var ir = el("button", { type: "button", class: "op-btn is-fuerte", text: "Sí, enviar" });
                    ir.onclick = function () {
                        var f = cfg.flujos.filter(function (x) { return x.ns === selF.value; })[0];
                        if (!confirm("Sale «" + f.nombre + "» por WhatsApp a " + conTel.length + " clientes. ¿Seguro?")) return;
                        ir.disabled = true;
                        MCENV.enviar(conTel.map(function (r) { return { nombre: r.cliente, telefono: r.wa }; }), f.ns, "renovacion-auto", function (n, t) { est.textContent = "Enviando… " + n + " de " + t; })
                            .then(function (res) {
                                var b = db().batch(), ahora = new Date().toISOString();
                                conTel.forEach(function (r) { b.update(col("auto_renov").doc(r.id), { estado: "enviado", canal: "manychat", enviado_por: CMFB.usuarioKey(), fecha_envio: ahora }); });
                                return b.commit().then(function () { msg("Enviados: " + res.enviados + (res.repetidos ? " · ya lo tenían esta semana: " + res.repetidos : "") + (res.errores.length ? " · con error: " + res.errores.length : "") + ".", res.errores.length ? "warn" : "ok"); return cargar(); });
                            }, function (e) { est.className = "op-msg is-bad"; est.textContent = e.message; ir.disabled = false; });
                    };
                    zona.appendChild(selF); zona.appendChild(ir);
                });
            };
            zona.appendChild(bMc); s.appendChild(zona); s.appendChild(est);
        }
        var t = el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Cliente" }), el("th", { text: "Vence" }), el("th", { text: "Mensaje" }), el("th", { text: "" })])])]), tb = el("tbody");
        l.slice(0, 300).forEach(function (r) {
            var acc = el("div", { class: "op-acc" });
            if (puede) {
                if (r.wa) acc.appendChild(el("a", { class: "op-btn", href: "https://wa.me/" + r.wa + "?text=" + encodeURIComponent(r.mensaje || ""), target: "_blank", rel: "noopener", text: "WhatsApp", onclick: function () { marcar(r, "enviado", "whatsapp").then(cargar, function () {}); } }));
                acc.appendChild(el("button", { type: "button", class: "op-btn", text: "Descartar", onclick: function () { marcar(r, "descartado").then(cargar, function (e) { msg(e.message, "bad"); }); } }));
            }
            tb.appendChild(el("tr", {}, [el("td", {}, [el("b", { text: r.cliente }), el("div", { class: "op-muted", text: (r.sucursal || "") + (r.paquete ? " · " + r.paquete : "") + (r.wa ? "" : " · sin teléfono") })]),
                el("td", { text: corta(r.fecha_fin) + " · " + (r.dias <= 0 ? "hoy" : r.dias === 1 ? "mañana" : "en " + r.dias + " días") }), el("td", { class: "op-muted", text: r.mensaje }), el("td", {}, [acc])]));
        });
        t.appendChild(tb); s.appendChild(el("div", { style: "overflow-x:auto" }, [t]));
        if (l.length > 300) s.appendChild(el("p", { class: "op-muted", text: "Se muestran los primeros 300 (los que vencen antes)." }));
        return s;
    }

    function vistaCola() {
        var libres = S.cola.filter(function (c) { return Number(c.estado) === 1; }), por = {};
        libres.forEach(function (c) { por[c.sucursal] = (por[c.sucursal] || 0) + 1; });
        var tomados = S.cola.filter(function (c) { return c.tomado_por; }).length;
        var s = seccion("cola", "Vencidos en la cola de las ATC · " + libres.length, "Cada mañana los clientes que vencieron en los últimos 30 días entran a la cola de su sucursal, con su mensaje y el guion. Cada ATC los toma desde «Mi lista» cuando termina la suya. No se repite a nadie que ya esté en una lista o que se trabajó en el último mes." + (tomados ? " Ya tomados por las ATC: " + tomados + "." : ""));
        var ks = Object.keys(por).sort();
        if (ks.length) s.appendChild(el("div", { class: "op-acc" }, ks.map(function (k) { return el("span", { class: "op-chip", text: k + " · " + por[k] }); })));
        else s.appendChild(el("p", { class: "op-vacio", text: "La cola automática está vacía." }));
        return s;
    }

    function vistaBanco() {
        var puede = rol("contabilidad") || rol("administracion") || rol("direccion");
        var s = seccion("banco", "Caja contra banco · " + S.tareas.length + " por resolver", PY ? "Paraguay: se activa cuando el ERP tenga los movimientos de banco." : "Lo cobrado cada día en caja (transferencias, QR y efectivo) contra lo que entró al banco, por sucursal. Cada diferencia es una tarea hasta que alguien la explique.", S.tareas.length > 0);
        if (!S.tareas.length) { s.appendChild(el("p", { class: "op-vacio", text: "Sin diferencias pendientes." })); return s; }
        S.tareas.sort(function (a, b) { return String(b.fecha).localeCompare(String(a.fecha)); }).forEach(function (x) {
            var nota = el("input", { type: "text", maxlength: 300, placeholder: "Qué pasó (ej. depósito del lunes)", "aria-label": "Nota" });
            var b = el("button", { type: "button", class: "op-btn", text: "Resuelta", disabled: !puede });
            b.onclick = function () { b.disabled = true; col("auto_tarea").doc(x.id).update({ estado: "hecha", nota: nota.value.trim().slice(0, 300), hecho_por: CMFB.usuarioKey(), fecha_hecho: new Date().toISOString() }).then(cargar, function (e) { msg(e.message, "bad"); b.disabled = false; }); };
            s.appendChild(el("div", { class: "au-tarea" }, [el("span", { class: "op-chip " + (x.diferencia < 0 ? "is-bad" : "is-warn"), text: corta(x.fecha) + " · " + x.sucursal }), el("span", { text: x.texto }), el("div", { class: "op-acc" }, puede ? [nota, b] : [])]));
        });
        return s;
    }

    function vistaEntrenador() {
        var e = S.entrenador, s = seccion("entrenador", "Entrenador del mes" + (e ? " · " + e.mes : ""), "Puntaje de 0 a 100: alumnos distintos 40 · promedio por clase 30 · crecimiento contra el mes anterior 20 · clases con alumnos 10, comparando con los de su sucursal. Es una propuesta: el que decide sos vos en Plan de clases.");
        if (!e) { s.appendChild(el("p", { class: "op-vacio", text: "Sale el día 1 con el mes anterior (o tocá «Correr ahora»)." })); return s; }
        if (e.sin_datos) { s.appendChild(el("p", { class: "op-msg is-warn", text: e.aviso })); return s; }
        var t = el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Sucursal" }), el("th", { text: "Propuesto" }), el("th", { text: "Por qué" }), el("th", { text: "Le siguen" })])])]), tb = el("tbody");
        Object.keys(e.sucursales || {}).sort().forEach(function (k) {
            var x = e.sucursales[k], p = x.propuesto;
            tb.appendChild(el("tr", {}, [el("td", { text: k }), el("td", {}, [el("b", { text: p.nombre }), " ", el("span", { class: "op-chip is-ok", text: p.puntaje + " pts" })]), el("td", { class: "op-muted", text: p.motivo }),
                el("td", { class: "op-muted", text: (x.ranking || []).slice(1, 3).map(function (r) { return r.nombre + " (" + r.puntaje + ")"; }).join(" · ") || "—" })]));
        });
        t.appendChild(tb); s.appendChild(el("div", { style: "overflow-x:auto" }, [t]));
        s.appendChild(el("div", { class: "op-acc" }, [el("a", { class: "op-btn", href: "clases.html" + (PY ? "?pais=paraguay" : "") + "#ganador", text: "Elegir en Plan de clases" })]));
        return s;
    }

    /* ---------- arranque ---------- */
    function iniciar() {
        if (!window.CMFB) { msg("No se pudo cargar la base de datos.", "bad"); return; }
        CMFB.listo.then(function () {
            if (!firebase.auth().currentUser) { msg("Tu sesión del centro de mando venció: volvé a entrar.", "bad"); return; }
            msg("");
            return vuelta().then(cargar);
        }).catch(function (e) { msg(e.message || String(e), "bad"); });
    }
    window.AUTOMATIZACIONES = { iniciar: iniciar, cargar: cargar };
    iniciar();
})();
