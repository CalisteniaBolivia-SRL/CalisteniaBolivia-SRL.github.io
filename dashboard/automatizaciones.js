/* =====================================================================================================
   Automatizaciones · pantalla (Bolivia y Paraguay, el mismo módulo; cada país con lo suyo en la base).
   Lo hace el servidor (functions/auto.js) solo, todos los días; acá se ve, se aprueba y se resuelve:
   - Estado de cada automatización, «Correr ahora» y pausar (Dirección). Bolivia: conectar el servidor con Calistenia.
   - Alertas abiertas (cajas y molinetes) · Cierre del día · Renovaciones por aprobar (nada sale sin un «sí») ·
     Vencidos en la cola de las ATC · Caja contra banco (tareas) · Entrenador del mes (propuesta).
   - Dic 2026 («que avise él»): mandato del asistente y avisos al teléfono, resumen de la mañana, vigía (sus alertas van
     con las demás), bitácora de decisiones (la memoria de Capital) y clientes en riesgo de no renovar.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", PAIS = PY ? "paraguay" : "bolivia", PRE = PY ? "py_" : "";
    var MON = PY ? "Gs" : "Bs", TZ = PY ? "America/Asuncion" : "America/La_Paz";
    var CFGF = window.CM_FIREBASE_CONFIG || {};
    var URL_FN = window.CM_AUTO_URL || ("https://southamerica-east1-" + (CFGF.projectId || "centro-de-comando-a57cf") + ".cloudfunctions.net/auto");
    var CAL = window.CM_AUTO_CAL || "https://calistenia.servisofts.com";
    var SCOPES = "calistenia:read clientes:read ventas:read caja:read reportes:read bancos:read facturacion:read molinetes:read asistencia:write";   // asistencia:write: el huellero registra la entrada como asistencia (22/12/2026)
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
        { id: "basicas", nombre: "Listas del día de cada ATC", cuando: "Cada hora, de 6:30 a 21:30", que: "Reparte solos entre las ATC de cada sucursal a los que vencen hoy, vencieron ayer, vencieron en la semana y vencen mañana o pasado. Quien renueva sale de los pendientes." },
        { id: "renovaciones", nombre: "Renovaciones y vencidos", cuando: "Todos los días, 07:30", que: "Arma los mensajes de renovación (esperan tu «sí») y pasa los vencidos de 30 días a la cola de cada sucursal para las ATC." },
        { id: "banco", nombre: "Caja contra banco", cuando: "Todos los días, 07:30 (el día anterior)", que: "Transferencias, QR y efectivo cobrados contra lo que entró al banco, por sucursal. Cada diferencia queda como tarea." },
        { id: "cierre", nombre: "Cierre del día", cuando: "Todos los días, 22:30", que: "Resumen del día para el director: ventas, asistencia, cajas, alertas y renovaciones." },
        { id: "entrenador", nombre: "Entrenador del mes", cuando: "El día 1, 08:30", que: "Puntaje de cada entrenador del mes anterior y la propuesta por sucursal (la usás en Plan de clases)." },
        { id: "vigia", nombre: "Vigía", cuando: "Cada hora, de 9:30 a 21:30", que: "Ventas del día muy por debajo de lo normal o sin cargar, ventas anuladas, cambios de fecha de 30 días o más, cajas cerradas en 0 y decisiones vencidas. Lo grave te llega al teléfono." },
        { id: "riesgo", nombre: "Clientes en riesgo", cuando: "Todos los días, 07:30", que: "Clientes con el plan vigente que no vienen hace 10 días o más: los que probablemente no renueven." },
        { id: "manana", nombre: "Resumen de la mañana", cuando: "Todos los días, 07:30", que: "Ayer, el mes y cómo va a cerrar, lo que hay que resolver hoy y los clientes en riesgo. Te llega al teléfono." }
    ];
    var ETIQ = { caja: "Caja", molinete: "Molinete" };

    /* ---------- conexión del servidor con Calistenia (Bolivia, una sola vez, Dirección) ---------- */
    /* Calistenia solo acepta volver a la portada del centro de mando (/dashboard/). La portada ve el «auto~» del
       state y reenvía la respuesta a esta página (index.html, primer script). En pruebas se cambia con CM_AUTO_VUELTA. */
    var REDIRECT = window.CM_AUTO_VUELTA || location.origin + "/dashboard/";
    function azar(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return b64(a); }
    function b64(bytes) { var s = ""; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
    function form(o) { return Object.keys(o).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(o[k]); }).join("&"); }
    function conectar() {
        var cli = null; try { cli = JSON.parse(localStorage.getItem("auto_cliente") || "null"); } catch (e) {}
        var reg = cli && cli.redirect === REDIRECT ? Promise.resolve(cli.id) : fetch(CAL + "/mcp/register", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ client_name: "Centro de mando · automatizaciones", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], scope: SCOPES }) })
            .then(function (r) { if (!r.ok) throw new Error("Calistenia no registró la conexión (" + r.status + ")."); return r.json(); })
            .then(function (d) { localStorage.setItem("auto_cliente", JSON.stringify({ id: d.client_id, redirect: REDIRECT })); return d.client_id; });
        return reg.then(function (id) {
            var v = azar(48), st = "auto~" + azar(24);
            return crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)).then(function (h) {
                localStorage.setItem("auto_pkce", JSON.stringify({ v: v, st: st, id: id }));
                location.href = CAL + "/mcp/authorize?" + form({ response_type: "code", client_id: id, redirect_uri: REDIRECT, scope: SCOPES, state: st, code_challenge: b64(new Uint8Array(h)), code_challenge_method: "S256", resource: "https://calistenia.servisofts.com/mcp" });
            });
        }).catch(function (e) { msg(e.message, "bad"); });
    }
    function llamar(cuerpo) {
        var u = firebase.auth().currentUser; if (!u) return Promise.reject(new Error("Tu sesión venció: volvé a entrar."));
        return u.getIdToken().then(function (t) { return fetch(URL_FN, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }, body: JSON.stringify(Object.assign({ pais: PAIS }, cuerpo)) }); })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || "Error " + r.status); return j; }); });
    }
    function vuelta() {
        var q = new URLSearchParams(location.search);
        if (!q.get("code") && !q.get("error")) return Promise.resolve();
        var p = null; try { p = JSON.parse(localStorage.getItem("auto_pkce") || "null"); } catch (e) {}
        history.replaceState(null, "", location.pathname + (PY ? "?pais=paraguay" : ""));
        if (q.get("error")) { msg("Calistenia no autorizó: " + (q.get("error_description") || q.get("error")), "bad"); return Promise.resolve(); }
        if (!p || p.st !== q.get("state")) { msg("La respuesta de Calistenia no coincide. Probá de nuevo.", "bad"); return Promise.resolve(); }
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
            lee(docs(col("com_cola").where("grupo", "==", "auto"))),
            lee(docs(col("auto_manana").orderBy("fecha", "desc").limit(7))),
            lee(docs(col("auto_riesgo").orderBy("fecha", "desc").limit(1))),
            lee(docs(col("cm_decision").orderBy("fecha", "desc").limit(200))),
            lee(docs(db().collection("cm_push").where("uid", "==", (firebase.auth().currentUser || {}).uid || "-"))),
            rol("direccion") ? lee(docs(col("auto_control").where("estado", "==", "abierta"))) : Promise.resolve(null)
        ]).then(function (a) {
            S.estado = a[0] || {}; S.cfg = a[1] || {}; S.alertas = a[2]; S.cierres = a[3]; S.renov = a[4]; S.tareas = a[5]; S.entrenador = a[6] && a[6][0]; S.cola = a[7];
            S.mananas = a[8]; S.riesgo = a[9] ? a[9][0] || null : undefined; S.decisiones = a[10]; S.push = a[11] || [];
            if (S.alertas && a[12]) S.alertas = S.alertas.concat(a[12]);
            pintar();
        });
    }

    /* ---------- pintar ---------- */
    function seccion(id, titulo, sub, rojo) { var s = el("section", { class: "op-card" + (rojo ? " is-rojo" : ""), id: "au-" + id }, [el("h2", { text: titulo })]); if (sub) s.appendChild(el("p", { class: "op-muted", text: sub })); return s; }
    function pintar() {
        var v = $("au-vista"); v.textContent = "";
        var dir = rol("direccion");
        if (dir) v.appendChild(vistaMandato());
        if (S.mananas) v.appendChild(vistaManana());
        if (S.alertas) v.appendChild(vistaAlertas());
        if (S.decisiones && dir) v.appendChild(vistaDecisiones());
        if (S.riesgo !== undefined) v.appendChild(vistaRiesgo());
        v.appendChild(vistaEstado(dir));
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

    /* Listas largas: se ven de a 10 y se sigue con «Ver 10 más», para que la página no quede eterna.
       Lo que ya se abrió queda abierto aunque la pantalla se actualice sola. */
    var VISTO = {}, TRAMO = 10;
    function deATramos(clave, items, donde) {
        var b = el("button", { type: "button", class: "op-btn au-mas" });
        function poner() {
            var n = Math.max(TRAMO, VISTO[clave] || 0), quedan = items.length - n;
            items.forEach(function (e, i) { e.hidden = i >= n; });
            b.hidden = quedan <= 0; b.textContent = "Ver " + Math.min(TRAMO, quedan) + " más · quedan " + quedan;
        }
        b.onclick = function () { VISTO[clave] = Math.max(TRAMO, VISTO[clave] || 0) + TRAMO; poner(); };
        poner(); if (items.length > TRAMO) donde.appendChild(b);
    }
    function hijos(s, clase) { return Array.prototype.slice.call(s.querySelectorAll(clase)); }

    function vistaAlertas() {
        var s = seccion("alertas", "Alertas abiertas · " + S.alertas.length, S.alertas.length ? "Se cierran solas cuando el problema se resuelve (la caja se cierra, el molinete vuelve a registrar, las ventas se cargan, la decisión se marca hecha)." : "Sin alertas: cajas, molinetes, ventas y decisiones en orden.", S.alertas.length > 0);
        S.alertas.sort(function (a, b) { return (a.nivel === "alta" ? 0 : 1) - (b.nivel === "alta" ? 0 : 1) || String(a.sucursal).localeCompare(String(b.sucursal)); }).forEach(function (a) {
            s.appendChild(el("div", { class: "au-alerta" }, [el("span", { class: "op-chip " + (a.nivel === "alta" ? "is-bad" : "is-warn"), text: (a.etiqueta || ETIQ[a.tipo] || "Alerta") + " · " + a.sucursal }), el("span", { text: a.texto }), el("span", { class: "op-muted", text: "desde " + cuando(a.primera) })]));
        });
        deATramos("alertas", hijos(s, ".au-alerta"), s);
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
                deATramos("tabla1" + (typeof sel !== "undefined" && sel ? ":" + sel.value : ""), hijos(tb, "tr"), caja);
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
        var s = seccion("renov", "Renovaciones · recordatorio automático · " + l.length + " en cola", "Clientes que vencen en los próximos días y todavía no renovaron. El recordatorio sale solo por WhatsApp (ManyChat), sin que nadie lo apruebe. Un solo mensaje por vencimiento.");
        var est = el("p", { class: "op-msg", role: "status" }); s.appendChild(est);
        if (window.MCENV) MCENV.config().then(function (cfg) {
            var a = cfg.auto || {}, f = (cfg.flujos || []).filter(function (x) { return x.ns === a.ns; })[0];
            if (!a.activo || !a.ns) {
                est.className = "op-msg is-warn"; est.textContent = "El envío automático está apagado: estos recordatorios no están saliendo. Se enciende una sola vez en Redes → Instagram y WhatsApp (elegís el mensaje aprobado de ManyChat y «Activar»). ";
                est.appendChild(el("a", { href: "redes.html" + (PAIS === "paraguay" ? "?pais=paraguay" : ""), text: "Abrir Redes" })); return;
            }
            est.className = "op-msg is-ok"; est.textContent = "Envío automático encendido" + (f ? " · mensaje «" + f.nombre + "»" : "") + ".";
            /* Lo que quedó en cola sale ahora, sin preguntar (una vez por visita). El servidor no repite a nadie en 7 días. */
            if (!puede || !conTel.length || S.renovSaliendo) return;
            S.renovSaliendo = true; est.textContent += " Mandando " + conTel.length + " en cola…";
            MCENV.enviar(conTel.map(function (r) { return { nombre: r.cliente, telefono: r.wa }; }), a.ns, "por-vencer", function (n, t) { est.textContent = "Enviando solo… " + n + " de " + t; })
                .then(function (res) {
                    var mal = {}, no = {}; (res.errores || []).forEach(function (e) { mal[e.nombre] = 1; }); (res.no_quieren || []).forEach(function (x) { no[x] = 1; });
                    var b = db().batch(), ahora = new Date().toISOString(), n = 0;
                    conTel.forEach(function (r) { if (mal[String(r.cliente || "").slice(0, 60)] || n >= 450) return; n++; var fuera = no[String(r.cliente || "").slice(0, 60)]; b.update(col("auto_renov").doc(r.id), { estado: fuera ? "descartado" : "enviado", canal: fuera ? null : "manychat-auto", enviado_por: CMFB.usuarioKey(), fecha_envio: ahora }); });
                    return b.commit().then(function () { msg("Recordatorios enviados solos: " + res.enviados + (res.repetidos ? " · ya lo tenían esta semana: " + res.repetidos : "") + ((res.no_quieren || []).length ? " · pidieron no recibir: " + res.no_quieren.length : "") + (res.errores.length ? " · con error: " + res.errores.length : "") + ".", res.errores.length ? "warn" : "ok"); return cargar(); });
                }, function (e) { est.className = "op-msg is-bad"; est.textContent = "No se pudo enviar: " + e.message; });
        });
        else { est.className = "op-msg is-warn"; est.textContent = "No cargó el envío de ManyChat."; }
        if (!l.length) { s.appendChild(el("p", { class: "op-vacio", text: "Nada en cola." })); return s; }
        var t = el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Cliente" }), el("th", { text: "Vence" }), el("th", { text: "Mensaje" }), el("th", { text: "" })])])]), tb = el("tbody");
        l.slice(0, 300).forEach(function (r) {
            var acc = el("div", { class: "op-acc" });
            if (puede) {
                if (r.wa) acc.appendChild(el("a", { class: "op-btn", href: "https://wa.me/" + r.wa + "?text=" + encodeURIComponent(r.mensaje || ""), target: "_blank", rel: "noopener", text: "WhatsApp", onclick: function () { marcar(r, "enviado", "whatsapp").then(cargar, function () {}); } }));
                acc.appendChild(el("button", { "data-op": "automatizaciones", type: "button", class: "op-btn", text: "Descartar", onclick: function () { marcar(r, "descartado").then(cargar, function (e) { msg(e.message, "bad"); }); } }));
            }
            tb.appendChild(el("tr", {}, [el("td", {}, [el("b", { text: r.cliente }), el("div", { class: "op-muted", text: (r.sucursal || "") + (r.paquete ? " · " + r.paquete : "") + (r.wa ? "" : " · sin teléfono") })]),
                el("td", { text: corta(r.fecha_fin) + " · " + (r.dias <= 0 ? "hoy" : r.dias === 1 ? "mañana" : "en " + r.dias + " días") }), el("td", { class: "op-muted", text: r.mensaje }), el("td", {}, [acc])]));
        });
        t.appendChild(tb); s.appendChild(el("div", { style: "overflow-x:auto" }, [t]));
        deATramos("tabla2" + (typeof sel !== "undefined" && sel ? ":" + sel.value : ""), hijos(tb, "tr"), s);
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
            var b = el("button", { "data-op": "automatizaciones", type: "button", class: "op-btn", text: "Resuelta", disabled: !puede });
            b.onclick = function () { b.disabled = true; col("auto_tarea").doc(x.id).update({ estado: "hecha", nota: nota.value.trim().slice(0, 300), hecho_por: CMFB.usuarioKey(), fecha_hecho: new Date().toISOString() }).then(cargar, function (e) { msg(e.message, "bad"); b.disabled = false; }); };
            s.appendChild(el("div", { class: "au-tarea" }, [el("span", { class: "op-chip " + (x.diferencia < 0 ? "is-bad" : "is-warn"), text: corta(x.fecha) + " · " + x.sucursal }), el("span", { text: x.texto }), el("div", { class: "op-acc" }, puede ? [nota, b] : [])]));
        });
        deATramos("banco", hijos(s, ".au-tarea"), s);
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
        deATramos("tabla3" + (typeof sel !== "undefined" && sel ? ":" + sel.value : ""), hijos(tb, "tr"), s);
        s.appendChild(el("div", { class: "op-acc" }, [el("a", { class: "op-btn", href: "clases.html" + (PY ? "?pais=paraguay" : "") + "#ganador", text: "Elegir en Plan de clases" })]));
        return s;
    }

    /* ---------- Mandato del asistente y avisos al teléfono (Dirección) ---------- */
    var MANDATO = [
        { que: "Leer los datos de los dos países (ventas, cajas, asistencia, clientes) y avisarte lo que ve", como: "Solo" },
        { id: "push_alertas", que: "Mandarte al teléfono las alertas graves apenas aparecen (ventas sin cargar, caja sin cerrar, molinete caído, anulaciones grandes)", como: "Solo" },
        { id: "push_manana", que: "Mandarte el resumen de la mañana (07:30)", como: "Solo" },
        { id: "push_cierre", que: "Mandarte el cierre del día (22:30)", como: "Solo" },
        { que: "Pasar los vencidos a la cola de las ATC y armar las listas de renovación y de clientes en riesgo", como: "Solo (se pausa en la tabla de abajo)" },
        { que: "Anotar en la bitácora lo que le decís a Capital («anotá que…», «recordame…»)", como: "Solo" },
        { que: "Mandar mensajes a clientes (renovaciones, vencidos, en riesgo)", como: "Siempre con tu «sí» o el de la Jefa de ATC" },
        { que: "Escribir en el ERP o en Calistenia (ventas, cajas, anulaciones, cambios de fecha) o abrir puertas", como: "Nunca" }
    ];
    var FALTA = PY ? ["Las ventas de Paraguay casi no se cargan en el ERP: el vigía avisa cada día que no haya ventas, pero sin ellas no hay comparación ni proyección confiable.",
        "La asistencia y los molinetes de Paraguay no están en el ERP: sin eso no hay clientes en riesgo ni alertas de molinete.",
        "Los movimientos de banco y los gastos de Paraguay no están en el ERP (caja contra banco y resultado del mes).",
        "Proverbios (Pavelcorp Paraguay): falta reconectar el ERP con esa empresa para que el asistente la vea."]
        : ["Los gastos no están cargados en el ERP: el asistente ve lo que entra, no lo que sale (no puede decir la utilidad del mes).",
        "Sueldos, publicidad (Meta) y préstamos: no están conectados.",
        "Proverbios (Pavelcorp Paraguay): falta reconectar el ERP con esa empresa para que el asistente la vea."];
    var FB_VER = "10.12.2";
    function cargarScript(src) { return new Promise(function (ok, mal) { if (document.querySelector('script[src="' + src + '"]')) return ok(); var e = document.createElement("script"); e.src = src; e.onload = ok; e.onerror = function () { mal(new Error("No se pudo cargar el módulo de avisos.")); }; document.head.appendChild(e); }); }
    function registro() {
        if (!("serviceWorker" in navigator) || !("Notification" in window) || !("PushManager" in window)) return Promise.reject(new Error("Este navegador no recibe avisos. En iPhone: primero «Compartir → Agregar a pantalla de inicio» y abrí el centro de mando desde ese ícono."));
        return navigator.serviceWorker.register("avisos-sw.js?v=1", { scope: "./" }).then(function () { return navigator.serviceWorker.ready; });
    }
    function activarAvisos() {
        return Notification.requestPermission().then(function (p) {
            if (p !== "granted") throw new Error("El navegador no dio permiso para avisos: activalo en el candado de la barra de direcciones y volvé a tocar.");
            return Promise.all([cargarScript("https://www.gstatic.com/firebasejs/" + FB_VER + "/firebase-messaging-compat.js"), registro()]);
        }).then(function (r) { return firebase.messaging().getToken({ serviceWorkerRegistration: r[1] }); })
          .then(function (token) {
            if (!token) throw new Error("No se pudo activar los avisos en este navegador.");
            return crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)).then(function (h) {
                var id = b64(new Uint8Array(h)).slice(0, 32) + "_" + PAIS;
                try { localStorage.setItem("cm_push_" + PAIS, id); } catch (e) {}
                return db().collection("cm_push").doc(id).set({ uid: firebase.auth().currentUser.uid, pais: PAIS, token: token, nombre: String((window.CM_USUARIO && CM_USUARIO.nombre) || "").slice(0, 80), ua: navigator.userAgent.slice(0, 300), fecha: new Date().toISOString() });
            });
        });
    }
    function probarAviso() {
        return registro().then(function (reg) { return reg.showNotification("Centro de mando · " + (PY ? "Paraguay" : "Bolivia"), { body: "Así te van a llegar los avisos del asistente.", icon: "app/icono-192.png", tag: "prueba" }); });
    }
    function equipo(ua) { ua = String(ua || ""); return (/iPhone|iPad/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /Mac OS/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Equipo") + (/Edg\//.test(ua) ? " · Edge" : /Chrome\//.test(ua) ? " · Chrome" : /Safari\//.test(ua) ? " · Safari" : /Firefox\//.test(ua) ? " · Firefox" : ""); }
    function vistaMandato() {
        var m = S.cfg.mandato || {}, s = seccion("mandato", "Mandato del asistente", "Qué hace solo y qué necesita tu «sí». Lo que apagás acá deja de llegarte al teléfono (sigue en esta pantalla).");
        var t = el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Qué" }), el("th", { text: "Cómo" }), el("th", { text: "" })])])]), tb = el("tbody");
        MANDATO.forEach(function (x) {
            var acc = el("div", { class: "op-acc" });
            if (x.id) {
                var on = m[x.id] !== false, b = el("button", { type: "button", class: "op-btn" + (on ? "" : " is-rojo"), text: on ? "Apagar" : "Encender" });
                b.onclick = function () { var n = Object.assign({}, m); n[x.id] = !on; b.disabled = true; db().collection("auto_cfg").doc(PAIS).set({ mandato: n, por: CMFB.usuarioKey(), fecha: new Date().toISOString() }, { merge: true }).then(cargar, function (er) { msg(er.message, "bad"); b.disabled = false; }); };
                acc.appendChild(b);
            }
            var como = x.id && m[x.id] === false ? "Apagado" : x.como;
            tb.appendChild(el("tr", {}, [el("td", { text: x.que }), el("td", {}, [el("span", { class: "op-chip " + (/^Nunca|Apagado/.test(como) ? "is-bad" : /sí/.test(como) ? "is-warn" : "is-ok"), text: como })]), el("td", {}, [acc])]));
        });
        t.appendChild(tb); s.appendChild(el("div", { style: "overflow-x:auto" }, [t]));
        deATramos("tabla4" + (typeof sel !== "undefined" && sel ? ":" + sel.value : ""), hijos(tb, "tr"), s);
        /* Avisos a este teléfono */
        var mio = null; try { mio = localStorage.getItem("cm_push_" + PAIS); } catch (e) {}
        var aqui = S.push.filter(function (p) { return p.id === mio && p.pais === PAIS; })[0], otros = S.push.filter(function (p) { return p.pais === PAIS && p !== aqui; });
        var est = el("p", { class: "op-msg", role: "status" }), zona = el("div", { class: "op-acc" });
        zona.appendChild(el("span", { class: "op-chip " + (aqui ? "is-ok" : ""), text: aqui ? "Este equipo recibe los avisos de " + (PY ? "Paraguay" : "Bolivia") : "Este equipo no recibe avisos" }));
        var bA = el("button", { type: "button", class: "op-btn" + (aqui ? "" : " is-rojo"), text: aqui ? "Volver a activar" : "Recibir avisos en este equipo" });
        bA.onclick = function () { bA.disabled = true; est.className = "op-msg"; est.textContent = "Activando…"; activarAvisos().then(function () { est.className = "op-msg is-ok"; est.textContent = "Listo: los avisos de " + (PY ? "Paraguay" : "Bolivia") + " te llegan a este equipo."; return cargar(); }, function (e) { est.className = "op-msg is-bad"; est.textContent = e.message; bA.disabled = false; }); };
        zona.appendChild(bA);
        if (aqui) {
            zona.appendChild(el("button", { type: "button", class: "op-btn", text: "Probar", onclick: function () { probarAviso().then(function () { est.className = "op-msg is-ok"; est.textContent = "Te mandé un aviso de prueba a este equipo."; }, function (e) { est.className = "op-msg is-bad"; est.textContent = e.message; }); } }));
            zona.appendChild(el("button", { type: "button", class: "op-btn", text: "Dejar de recibir", onclick: function () { db().collection("cm_push").doc(aqui.id).delete().then(function () { try { localStorage.removeItem("cm_push_" + PAIS); } catch (e) {} return cargar(); }, function (e) { msg(e.message, "bad"); }); } }));
        }
        s.appendChild(el("h3", { text: "Avisos a tu teléfono" }));
        s.appendChild(el("p", { class: "op-muted", text: "Activalo en cada teléfono o computadora donde quieras recibirlos (abrí esta pantalla ahí). Bolivia y Paraguay se activan por separado. En iPhone, primero agregá el centro de mando a la pantalla de inicio." }));
        s.appendChild(zona); s.appendChild(est);
        if (otros.length) s.appendChild(el("p", { class: "op-muted", text: "También recibís en: " + otros.map(function (p) { return equipo(p.ua) + " (desde " + corta(p.fecha) + ")"; }).join(" · ") + "." }));
        s.appendChild(el("h3", { text: "Lo que el asistente todavía no ve" }));
        s.appendChild(el("ul", { class: "op-muted" }, FALTA.map(function (x) { return el("li", { text: x }); })));
        return s;
    }

    /* ---------- Resumen de la mañana ---------- */
    function vistaManana() {
        var s = seccion("manana", "Resumen de la mañana", "Lo arma el sistema a las 07:30 y te llega al teléfono.");
        if (!S.mananas.length) { s.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay resúmenes. El primero sale mañana a las 07:30 (o tocá «Correr ahora» en «Resumen de la mañana»)." })); return s; }
        var sel = el("select", { "aria-label": "Día" }, S.mananas.map(function (c, i) { return el("option", { value: i, text: corta(c.fecha) + (c.fecha === hoy() ? " · hoy" : "") }); }));
        var caja = el("div");
        function uno() { var c = S.mananas[+sel.value]; caja.textContent = ""; caja.appendChild(el("pre", { class: "au-texto", text: c.texto || "" })); if ((c.errores || []).length) caja.appendChild(el("p", { class: "op-msg is-warn", text: "Datos que no se pudieron leer: " + c.errores.join(" · ") })); }
        sel.onchange = uno; s.appendChild(el("div", { class: "op-acc" }, [sel])); s.appendChild(caja); uno();
        return s;
    }

    /* ---------- Bitácora de decisiones (la memoria de Capital) ---------- */
    function vistaDecisiones() {
        var abiertas = S.decisiones.filter(function (d) { return d.estado === "abierta"; }).sort(function (a, b) { return String(a.vence || "9999").localeCompare(String(b.vence || "9999")); });
        var cerradas = S.decisiones.filter(function (d) { return d.estado !== "abierta"; }).slice(0, 15), h = hoy();
        var venc = abiertas.filter(function (d) { return d.vence && d.vence < h; }).length;
        var s = seccion("decisiones", "Decisiones y encargos · " + abiertas.length + " abiertas" + (venc ? " · " + venc + (venc === 1 ? " vencida" : " vencidas") : ""), "Lo que decidís o encargás, con quién y para cuándo. También se anota hablándole a Capital («anotá que…»). Si vence sin marcarse hecha, el vigía te avisa.", venc > 0);
        var tx = el("input", { type: "text", maxlength: 500, placeholder: "Qué se decidió o se encargó", "aria-label": "Decisión", style: "flex:1;min-width:240px" });
        var rs = el("input", { type: "text", maxlength: 80, placeholder: "A cargo de", "aria-label": "Responsable" }), vc = el("input", { type: "date", "aria-label": "Para cuándo" });
        var bt = el("button", { type: "button", class: "op-btn is-rojo", text: "Anotar" });
        bt.onclick = function () {
            var t = tx.value.trim(); if (!t) { tx.focus(); return; }
            bt.disabled = true;
            col("cm_decision").add({ texto: t.slice(0, 500), responsable: rs.value.trim().slice(0, 80) || null, vence: vc.value || null, estado: "abierta", origen: "pantalla", por: firebase.auth().currentUser.uid, por_nombre: String((window.CM_USUARIO && CM_USUARIO.nombre) || "").slice(0, 80), fecha: new Date().toISOString() })
                .then(cargar, function (e) { msg(e.message, "bad"); bt.disabled = false; });
        };
        [tx, rs, vc].forEach(function (x) { x.style.font = "inherit"; x.style.fontSize = "13px"; x.style.padding = "6px 8px"; x.style.background = "#0D0E10"; x.style.color = "#FFFFFF"; x.style.border = "1px solid #3A3E44"; x.style.borderRadius = "0"; });
        s.appendChild(el("div", { class: "op-acc" }, [tx, rs, vc, bt]));
        function cerrar(d, estado) { return col("cm_decision").doc(d.id).update({ estado: estado, hecho_por: CMFB.usuarioKey(), fecha_hecho: new Date().toISOString() }).then(cargar, function (e) { msg(e.message, "bad"); }); }
        if (!abiertas.length) s.appendChild(el("p", { class: "op-vacio", text: "Nada abierto." }));
        abiertas.forEach(function (d) {
            var v = d.vence && d.vence < h, chip = d.vence ? (v ? "Vencida · " + corta(d.vence) : d.vence === h ? "Vence hoy" : "Para el " + corta(d.vence)) : "Sin fecha";
            s.appendChild(el("div", { class: "au-alerta" }, [el("span", { class: "op-chip " + (v ? "is-bad" : d.vence === h ? "is-warn" : ""), text: chip }),
                el("span", {}, [el("b", { text: d.texto }), el("div", { class: "op-muted", text: (d.responsable ? "A cargo de " + d.responsable + " · " : "") + (d.origen === "capital" ? "dicho a Capital" : "anotado") + " el " + corta(d.fecha) + (d.por_nombre ? " por " + d.por_nombre : "") })]),
                el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "Hecha", onclick: function () { cerrar(d, "hecha"); } }), el("button", { type: "button", class: "op-btn", text: "Descartar", onclick: function () { cerrar(d, "descartada"); } })])]));
        });
        deATramos("decisiones", hijos(s, ".au-alerta"), s);
        if (cerradas.length) s.appendChild(el("p", { class: "op-muted", text: "Últimas cerradas: " + cerradas.map(function (d) { return (d.estado === "hecha" ? "✓ " : "✗ ") + d.texto.slice(0, 60); }).join(" · ") }));
        return s;
    }

    /* ---------- Clientes en riesgo de no renovar ---------- */
    function vistaRiesgo() {
        var r = S.riesgo, s = seccion("riesgo", "Clientes en riesgo" + (r && !r.sin_datos ? " · " + r.total : ""), "Tienen el plan vigente pero no vienen hace " + ((r && r.dias) || 10) + " días o más: son los que probablemente no renueven. Una llamada o un mensaje ahora vale más que recuperarlos vencidos.");
        if (!r) { s.appendChild(el("p", { class: "op-vacio", text: "Sale mañana a las 07:30 (o tocá «Correr ahora» en «Clientes en riesgo»)." })); return s; }
        if (r.sin_datos) { s.appendChild(el("p", { class: "op-msg is-warn", text: r.aviso })); return s; }
        var ks = Object.keys(r.por_sucursal || {}).sort(function (a, b) { return r.por_sucursal[b] - r.por_sucursal[a]; });
        s.appendChild(el("div", { class: "op-acc" }, ks.map(function (k) { return el("span", { class: "op-chip", text: k + " · " + r.por_sucursal[k] }); })));
        if (r.nunca_vinieron) s.appendChild(el("p", { class: "op-muted", text: r.nunca_vinieron + " compraron el plan y todavía no vinieron ni una vez con él." }));
        var sel = el("select", { "aria-label": "Sucursal" }, [el("option", { value: "", text: "Todas las sucursales" })].concat(ks.map(function (k) { return el("option", { value: k, text: k }); })));
        var caja = el("div"), puede = rol("jefe_atc") || rol("direccion") || rol("administracion");
        function lista() {
            caja.textContent = "";
            var l = (r.lista || []).filter(function (x) { return !sel.value || x.sucursal === sel.value; });
            var t = el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Cliente" }), el("th", { text: "Sin venir" }), el("th", { text: "Vence" }), el("th", { text: "" })])])]), tb = el("tbody");
            l.slice(0, 150).forEach(function (x) {
                tb.appendChild(el("tr", {}, [el("td", {}, [el("b", { text: x.cliente }), el("div", { class: "op-muted", text: x.sucursal + (x.paquete ? " · " + x.paquete : "") })]),
                    el("td", { text: x.nunca_vino ? "No vino con este plan" : x.dias_sin_venir + " días" }), el("td", { text: corta(x.fecha_fin) }),
                    el("td", {}, [puede && x.wa ? el("a", { class: "op-btn", href: "https://wa.me/" + x.wa + "?text=" + encodeURIComponent(mensajeRiesgo(x)), target: "_blank", rel: "noopener", text: "WhatsApp" }) : el("span", { class: "op-muted", text: x.wa ? "" : "sin teléfono" })])]));
            });
            t.appendChild(tb); caja.appendChild(el("div", { style: "overflow-x:auto" }, [t]));
            deATramos("tabla5" + (typeof sel !== "undefined" && sel ? ":" + sel.value : ""), hijos(tb, "tr"), caja);
            if (l.length > 150) caja.appendChild(el("p", { class: "op-muted", text: "Se muestran los primeros 150 (los que vencen antes)." }));
            if (r.total > (r.lista || []).length) caja.appendChild(el("p", { class: "op-muted", text: "La lista guarda los " + (r.lista || []).length + " que vencen antes de un total de " + r.total + "." }));
        }
        sel.onchange = lista; s.appendChild(el("div", { class: "op-acc" }, [sel])); s.appendChild(caja); lista();
        return s;
    }
    function mensajeRiesgo(c) {
        var n = String(c.cliente || "").split(" ")[0];
        return "Hola" + (n ? " " + n : "") + ", te escribimos de Calistenia" + (c.sucursal ? " " + c.sucursal : "") + ". Hace unos días que no te vemos y tu plan sigue activo" + (c.fecha_fin ? " hasta el " + corta(c.fecha_fin) : "") + ". ¿Todo bien? Te guardamos lugar en la clase que te quede mejor esta semana.";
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
