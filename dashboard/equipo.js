/* =====================================================================================================
   Equipo (Bolivia y Paraguay, el mismo módulo; cada país con sus datos): chat y tareas entre usuarios.
   - Chat «General», privados y grupos, en vivo.
   - Tareas de una persona a otra; quedan también avisadas en el chat privado.
   - «Pasar a Claude»: abre claude.ai con el texto ya escrito, en la cuenta de Claude de cada persona.
     Nada se manda a Claude si la persona no toca el botón.
   Firestore: eq_persona, eq_chat/{id}/msg, eq_tarea (Paraguay: con prefijo py_).
   ===================================================================================================== */
(function () {
    "use strict";
    var P = window.CM_PREF || "";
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
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    function cuando(s) { var d = new Date(s); return isNaN(d) ? "" : pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); }
    function ahora() { return new Date().toISOString(); }
    function db() { return firebase.firestore(); }
    function col(n) { return db().collection(P + n); }
    function msg(t, tono) { var m = $("eq-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "la base todavía no te da permiso. Salí y volvé a entrar; si sigue, falta publicar las reglas de «Equipo»." : (e && e.message) || String(e); }
    function falla(que) { return function (e) { msg(que + ": " + errTxt(e), "bad"); }; }

    var E = { uid: "", nombre: "", personas: [], chats: [], actual: "general", mensajes: [], tareas: [], dejar: null };

    /* ---------- Claude ---------- */
    function aClaude(texto) {
        window.open("https://claude.ai/new?q=" + encodeURIComponent(texto.slice(0, 6000)), "_blank", "noopener");
    }

    /* ---------- chats ---------- */
    function nombreDe(uid) { var p = E.personas.filter(function (x) { return x.key === uid; })[0]; return p ? p.nombre : E.jefa && E.jefa.key === uid ? E.jefa.nombre : "Usuario"; }
    function titulo(c) {
        if (c.key === "general") return "General";
        if (c.tipo === "privado") return nombreDe((c.miembros || []).filter(function (u) { return u !== E.uid; })[0] || E.uid);
        return c.nombre || "Grupo";
    }
    function visto(id) { try { return localStorage.getItem("cm_eq_" + P + E.uid + "_" + id) || ""; } catch (e) { return ""; } }
    function marcarVisto(id) { try { localStorage.setItem("cm_eq_" + P + E.uid + "_" + id, ahora()); } catch (e) {} }
    /* Una ATC solo se escribe con la Jefa de ATC, no con las otras ATC (equipo-regla.js). */
    function visibles(l) { return E.soloATC ? l.filter(function (c) { return EQ_REGLA.chatPermitido(c, E.uid, E.jefa && E.jefa.key, E.atcs); }) : l; }
    function puedoEscribir() { return !E.soloATC || visibles([chatActual()]).length > 0; }
    function destinos() {
        if (!E.soloATC) return E.personas.filter(function (p) { return p.key !== E.uid; });
        return E.jefa && E.jefa.key && E.jefa.key !== E.uid ? [{ key: E.jefa.key, nombre: E.jefa.nombre + " (Jefa de ATC)" }] : [];
    }
    function abrirJefa() {
        if (!E.soloATC || !E.jefaLista || !E.chatsListos) return;
        $("eq-grupo").hidden = true; $("eq-persona").hidden = !destinos().length;
        if (!E.jefa || !E.jefa.key) { msg("Todavía no hay una Jefa de ATC asignada. La asigna Administración, y ahí vas a poder escribirle.", "warn"); $("eq-form").hidden = true; pintarLista(); return; }
        msg("Desde acá te escribís con la Jefa de ATC."); $("eq-form").hidden = false;
        var c = privadoCon(E.jefa.key); if (E.creando || E.actual && (E.actual !== c.key || E.dejar)) return;   // ya está en un chat
        if (E.chats.indexOf(c) >= 0) abrir(c.key); else { E.actual = c.key; E.creando = true; escribirA(E.jefa.key); }
    }
    function pintarLista() {
        var l = $("eq-lista"); l.textContent = "";
        var general = E.chats.filter(function (c) { return c.key === "general"; })[0] || { key: "general" };
        var otros = E.chats.filter(function (c) { return c.key !== "general"; }).sort(function (a, b) { return String(b.actualizado || "").localeCompare(String(a.actualizado || "")); });
        (E.soloATC ? visibles(otros) : [general].concat(otros)).forEach(function (c) {
            var nuevo = c.key !== E.actual && c.actualizado && c.ultimo_uid !== E.uid && c.actualizado > visto(c.key);
            l.appendChild(el("button", { type: "button", class: "eq-item" + (c.key === E.actual ? " is-on" : "") + (nuevo ? " is-nuevo" : ""), onclick: function () { abrir(c.key); } },
                [el("b", { text: titulo(c) }), el("small", { text: c.ultimo || "Sin mensajes" })]));
        });
        var actual = E.soloATC ? chatActual() : E.chats.filter(function (c) { return c.key === E.actual; })[0] || { key: E.actual };
        $("eq-titulo").textContent = E.soloATC && actual.tipo !== "privado" ? "Jefa de ATC" : titulo(actual);
    }
    function pintarMensajes() {
        var m = $("eq-msgs"); m.textContent = "";
        if (!E.mensajes.length) m.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay mensajes. Escribí el primero." }));
        E.mensajes.forEach(function (x) {
            m.appendChild(el("div", { class: "eq-msg" + (x.uid === E.uid ? " is-yo" : "") }, [
                el("span", { text: x.quien + " · " + cuando(x.fecha) }), el("p", { text: x.texto }),
                el("button", { type: "button", class: "op-link", text: "Pasar a Claude", onclick: function () { aClaude("Ayudame con este mensaje de " + x.quien + " en mi equipo:\n\n" + x.texto); } }),
                el("button", { type: "button", class: "op-link", text: "Hacer tarea", onclick: function () { aTarea(x.texto); } })
            ]));
        });
        m.scrollTop = m.scrollHeight;
    }
    function abrir(id) {
        E.actual = id; E.mensajes = []; marcarVisto(id); pintarLista(); pintarMensajes();
        if (E.dejar) E.dejar();
        E.dejar = col("eq_chat").doc(id).collection("msg").orderBy("fecha", "desc").limit(100).onSnapshot(function (q) {
            if (E.actual !== id) return;
            E.mensajes = q.docs.map(function (d) { return d.data(); }).reverse();
            marcarVisto(id); pintarMensajes();
        }, falla("No se pudo abrir el chat"));
    }
    /* El chat se crea (o actualiza) antes que el mensaje: las reglas miran sus miembros. */
    function publicar(chat, texto) {
        var t = ahora(), ref = col("eq_chat").doc(chat.key);
        var datos = { tipo: chat.tipo, nombre: chat.nombre || "", miembros: chat.miembros || [], ultimo: (E.nombre + ": " + texto).slice(0, 120), ultimo_uid: E.uid, actualizado: t };
        return ref.set(datos).then(function () { return ref.collection("msg").add({ uid: E.uid, quien: E.nombre, texto: texto.slice(0, 4000), fecha: t }); });
    }
    function chatActual() { return E.chats.filter(function (c) { return c.key === E.actual; })[0] || { key: "general", tipo: "general" }; }
    function privadoCon(uid) {
        var id = "p_" + [E.uid, uid].sort().join("_");
        return E.chats.filter(function (c) { return c.key === id; })[0] || { key: id, tipo: "privado", miembros: [E.uid, uid].sort() };
    }
    function escribirA(uid) {
        var c = privadoCon(uid);
        var listo = E.chats.indexOf(c) >= 0 ? Promise.resolve() : col("eq_chat").doc(c.key).set({ tipo: "privado", nombre: "", miembros: c.miembros, ultimo: "", ultimo_uid: E.uid, actualizado: ahora() });
        listo.then(function () { if (E.chats.every(function (x) { return x.key !== c.key; })) E.chats.push(c); E.creando = false; abrir(c.key); }, function (e) { E.creando = false; falla("No se pudo abrir el chat")(e); });
    }
    function formGrupo() {
        var f = $("eq-grupo-form"); f.textContent = ""; f.hidden = !f.hidden;
        if (f.hidden) return;
        var nombre = el("input", { maxlength: "60", placeholder: "Nombre del grupo", "aria-label": "Nombre del grupo" });
        var checks = E.personas.filter(function (p) { return p.key !== E.uid; }).map(function (p) { var c = el("input", { type: "checkbox", value: p.key }); return el("label", {}, [c, " " + p.nombre]); });
        f.appendChild(nombre); checks.forEach(function (c) { f.appendChild(c); });
        f.appendChild(el("button", { type: "button", class: "op-btn", text: "Crear grupo", onclick: function () {
            var uids = checks.map(function (c) { return c.firstChild; }).filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
            if (!nombre.value.trim() || !uids.length) { msg("Poné un nombre y elegí al menos una persona.", "warn"); return; }
            var c = { key: col("eq_chat").doc().id, tipo: "grupo", nombre: nombre.value.trim(), miembros: [E.uid].concat(uids) };
            publicar(c, "creó el grupo").then(function () { f.hidden = true; if (E.chats.every(function (x) { return x.key !== c.key; })) E.chats.push(c); abrir(c.key); }, falla("No se pudo crear"));
        } }));
    }

    /* ---------- tareas ---------- */
    function pestana(t) {
        ["chat", "tareas"].forEach(function (n) {
            $("eq-" + n).hidden = n !== t; $("eq-tab-" + n).classList.toggle("is-on", n === t); $("eq-tab-" + n).setAttribute("aria-selected", n === t ? "true" : "false");
        });
    }
    function aTarea(texto) { pestana("tareas"); $("eq-t-titulo").value = texto.slice(0, 160); $("eq-t-detalle").value = texto.length > 160 ? texto.slice(0, 2000) : ""; $("eq-t-para").focus(); }
    function tarjeta(t) {
        var mia = t.para === E.uid, hecha = t.estado === "hecha";
        var check = el("input", { type: "checkbox", "aria-label": "Hecha: " + t.titulo }); check.checked = hecha;
        check.addEventListener("change", function () {
            col("eq_tarea").doc(t.key).update({ estado: check.checked ? "hecha" : "pendiente", hecho: check.checked ? ahora() : null }).catch(falla("No se pudo guardar"));
        });
        return el("article", { class: "op-card eq-tarea" + (hecha ? " is-hecha" : "") }, [
            el("label", {}, [check, " ", el("b", { text: t.titulo })]),
            el("span", { class: "op-muted", text: (mia ? "De " + t.de_nombre : "Para " + t.para_nombre) + (t.vence ? " · para el " + t.vence.split("-").reverse().join("/") : "") + (hecha ? " · hecha " + cuando(t.hecho) : "") }),
            t.detalle ? el("p", { text: t.detalle }) : null,
            el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "Hacer con Claude", onclick: function () {
                aClaude("Ayudame a hacer esta tarea de " + (P === "py_" ? "Calistenia Paraguay" : P === "hy_" ? "Hybrid" : "Calistenia Bolivia") + ".\n\nTarea: " + t.titulo + (t.detalle ? "\nDetalle: " + t.detalle : "") + (t.vence ? "\nFecha límite: " + t.vence : "") + "\n\nSi te falta un dato, preguntame antes de empezar.");
            } })])
        ]);
    }
    function pintarTareas() {
        var orden = function (a, b) { return (a.estado === "hecha" ? 1 : 0) - (b.estado === "hecha" ? 1 : 0) || String(b.creado).localeCompare(String(a.creado)); };
        [["eq-para-mi", function (t) { return t.para === E.uid; }], ["eq-mandadas", function (t) { return t.de === E.uid && t.para !== E.uid; }]].forEach(function (x) {
            var c = $(x[0]), l = E.tareas.filter(x[1]).sort(orden); c.textContent = "";
            if (!l.length) c.appendChild(el("p", { class: "op-vacio", text: "Nada por ahora." }));
            l.forEach(function (t) { c.appendChild(tarjeta(t)); });
        });
        var n = E.tareas.filter(function (t) { return t.para === E.uid && t.estado !== "hecha"; }).length;
        var b = $("eq-tab-tareas"); b.textContent = "Tareas"; if (n) b.appendChild(el("b", { text: String(n) }));
    }
    function mandarTarea(ev) {
        ev.preventDefault();
        var para = $("eq-t-para").value, tit = $("eq-t-titulo").value.trim();
        if (!para || !tit) return;
        var t = { titulo: tit, detalle: $("eq-t-detalle").value.trim(), vence: $("eq-t-vence").value, de: E.uid, de_nombre: E.nombre, para: para, para_nombre: nombreDe(para), miembros: [E.uid, para], estado: "pendiente", creado: ahora(), hecho: null };
        col("eq_tarea").add(t).then(function () {
            $("eq-tarea-form").reset(); msg("Tarea mandada a " + t.para_nombre + ".", "ok");
            if (para !== E.uid) return publicar(privadoCon(para), "📌 Te mandé una tarea: " + tit + " (mirala en Tareas)");
        }).catch(falla("No se pudo mandar"));
    }

    /* ---------- personas ---------- */
    function pintarPersonas() {
        var otros = destinos();
        var s = $("eq-persona"); s.textContent = ""; s.appendChild(el("option", { value: "", text: "Escribirle a…" }));
        otros.forEach(function (p) { s.appendChild(el("option", { value: p.key, text: p.nombre })); });
        var t = $("eq-t-para"), antes = t.value; t.textContent = ""; t.appendChild(el("option", { value: "", text: "Elegir…" }));
        otros.forEach(function (p) { t.appendChild(el("option", { value: p.key, text: p.nombre })); });
        t.appendChild(el("option", { value: E.uid, text: "Para mí" })); t.value = antes;
    }

    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP.", "bad"); return; }
        E.uid = CMFB.usuarioKey(); E.nombre = CMFB.nombre() || "Usuario";
        $("cm-quien").textContent = E.nombre;
        msg("");
        col("eq_persona").doc(E.uid).set({ nombre: E.nombre, visto: ahora() }).catch(falla("No se pudo entrar"));
        col("eq_persona").onSnapshot(function (q) {
            E.personas = q.docs.map(function (d) { return Object.assign({ key: d.id }, d.data()); }).sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });
            pintarPersonas(); pintarLista(); pintarTareas();
        }, falla("No se pudo leer el equipo"));
        var mios = [], general = null;
        var juntar = function () { E.chats = (general ? [general] : []).concat(mios); pintarLista(); abrirJefa(); };
        E.soloATC = EQ_REGLA.soloATC(CMFB.tieneRolPais); E.atcs = {};
        if (E.soloATC) {
            $("eq-form").hidden = true; $("eq-grupo").hidden = true;
            col("com_ejecutiva").get().then(function (q) { q.docs.forEach(function (d) { E.atcs[d.id] = 1; }); }, function () {}).then(function () {
                col("com_config").doc("atc_jefa").onSnapshot(function (d) { E.jefa = d.exists ? d.data() : null; E.jefaLista = true; pintarPersonas(); pintarLista(); abrirJefa(); }, falla("No se pudo leer quién es la Jefa de ATC"));
            });
        }
        col("eq_chat").where("miembros", "array-contains", E.uid).onSnapshot(function (q) {
            mios = q.docs.map(function (d) { return Object.assign({ key: d.id }, d.data()); }); E.chatsListos = true; juntar();
        }, falla("No se pudieron leer los chats"));
        if (!E.soloATC) col("eq_chat").doc("general").onSnapshot(function (d) {
            general = d.exists ? Object.assign({ key: "general" }, d.data()) : null; juntar();
        }, falla("No se pudo leer el chat general"));
        col("eq_tarea").where("miembros", "array-contains", E.uid).onSnapshot(function (q) {
            E.tareas = q.docs.map(function (d) { return Object.assign({ key: d.id }, d.data()); }); pintarTareas();
        }, falla("No se pudieron leer las tareas"));
        if (E.soloATC) { E.actual = ""; pintarLista(); pintarMensajes(); } else abrir("general");

        $("eq-tab-chat").addEventListener("click", function () { pestana("chat"); });
        $("eq-tab-tareas").addEventListener("click", function () { pestana("tareas"); });
        $("eq-persona").addEventListener("change", function (e) { if (e.target.value) escribirA(e.target.value); e.target.value = ""; });
        $("eq-grupo").addEventListener("click", formGrupo);
        $("eq-tarea-form").addEventListener("submit", mandarTarea);
        $("eq-claude-chat").addEventListener("click", function () {
            if (!E.mensajes.length) { msg("No hay mensajes para pasar.", "warn"); return; }
            aClaude("Resumí esta conversación de mi equipo y decime qué tareas quedan, quién las hace y para cuándo:\n\n" + E.mensajes.slice(-30).map(function (x) { return x.quien + ": " + x.texto; }).join("\n"));
        });
        $("eq-form").addEventListener("submit", function (ev) {
            ev.preventDefault();
            var caja = $("eq-texto"), texto = caja.value.trim();
            if (!texto) return;
            if (!puedoEscribir()) { msg("Solo podés escribirle a la Jefa de ATC.", "warn"); return; }
            caja.value = "";
            publicar(chatActual(), texto).catch(function (e) { caja.value = texto; falla("No se envió")(e); });
        });
        $("eq-texto").addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("eq-form").requestSubmit(); } });
    });
})();
