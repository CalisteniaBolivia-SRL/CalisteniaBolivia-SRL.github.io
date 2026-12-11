/* =====================================================================================================
   Computadoras · control remoto de las PC de cada sucursal (MeshCentral propio). Bolivia y Paraguay, el mismo módulo.
   Solo Dirección. La lista de computadoras por sucursal se guarda en Firestore (pc_lista/<pais>); el control
   remoto en sí se hace en el servidor de MeshCentral, con su propio usuario y verificación en dos pasos.
   Cada vez que Dirección toca «Ver y controlar» queda un registro (pc_registro).
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", HY = window.CM_PAIS === "hybrid";
    var SERVIDOR = "https://34-69-126-63.sslip.io";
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
    var M = { pais: PY ? "paraguay" : HY ? "hybrid" : "bolivia", equipos: [], nodos: [], nodosAct: "", otros: {}, sucs: [], yo: "", nombre: "" };
    function db() { return firebase.firestore(); }
    function guardar() {
        return db().collection("pc_lista").doc(M.pais).set({ equipos: M.equipos, actualizado: new Date().toISOString() }).then(function () { msg("Guardado.", "ok"); }, function (e) { msg(errTxt(e), "bad"); });
    }
    /* El id del equipo sale de la dirección que muestra MeshCentral al abrirlo (…?gotonode=ABC…). Se acepta pegado el link entero. */
    function idDeLink(t) {
        t = String(t || "").trim(); var m = t.match(/gotonode=([^&#\s]+)/i);
        return decodeURIComponent(m ? m[1] : t).replace(/[^A-Za-z0-9$@%_\-]/g, "").slice(0, 120);
    }
    function enlace(e) {
        return e.nodeid ? SERVIDOR + "/?viewmode=11&gotonode=" + encodeURIComponent(e.nodeid) : SERVIDOR + "/";
    }
    function controlar(e) {
        /* Primero el registro (quién, cuándo, qué equipo); recién después se abre el control. */
        var w = window.open("", "_blank");
        db().collection("pc_registro").add({ pais: M.pais, equipo: String(e.nombre || "").slice(0, 80), sucursal: String(e.sucursal || "").slice(0, 80), uid: M.yo, quien: String(M.nombre || "").slice(0, 80), fecha: new Date().toISOString() })
            .then(function () { if (w) w.location = enlace(e); else location.href = enlace(e); }, function (er) { if (w) w.close(); msg("No se pudo dejar el registro: " + errTxt(er), "bad"); });
    }
    function vistaPasos() {
        var c = el("section", { class: "op-card" }, [el("h2", { text: "Instalar en una computadora nueva" })]);
        var ol = el("ol", {});
        ["Entrá al panel de control remoto con el botón de arriba (usuario y contraseña de Dirección).",
         "La primera vez, creá un grupo de equipos (por ejemplo «Calistenia») y elegí el aviso «Mostrar una barra con aviso» o «Pedir permiso» para que en la PC se vea cuando alguien la controla.",
         "En ese grupo tocá «Agregar agente», elegí el sistema de la computadora (Windows, Linux o Mac) y descargá el instalador.",
         "Ejecutá el instalador en la computadora de la sucursal. A los segundos aparece en el panel como un equipo en línea.",
         "Abrí ese equipo en el panel, copiá la dirección del navegador y pegala acá abajo en «Agregar computadora»: así queda en su sucursal con el botón «Ver y controlar»."
        ].forEach(function (t) { ol.appendChild(el("li", { text: t })); });
        c.appendChild(ol); return c;
    }
    function pintar() {
        var v = $("pc-vista"); v.textContent = "";
        v.appendChild(el("section", { class: "op-card" }, [
            el("h2", { text: "Panel de control remoto" }),
            el("p", { class: "op-muted", text: "Entrás con tu usuario del panel (no es el del ERP) y activás la verificación en dos pasos." }),
            el("div", { class: "op-fila" }, [el("a", { class: "op-btn", href: SERVIDOR + "/?viewmode=1", target: "_blank", rel: "noopener", text: "Ver quién está registrado" }), el("a", { class: "op-btn op-btn-sec", href: SERVIDOR + "/", target: "_blank", rel: "noopener", text: "Abrir el panel" })])
        ]));
        /* Registradas en el servidor (se actualiza sola cada 5 minutos) */
        var usados = {}; M.equipos.forEach(function (e) { if (e.nodeid) usados[e.nodeid] = 1; });
        Object.keys(M.otros).forEach(function (k) { (M.otros[k] || []).forEach(function (e) { if (e.nodeid) usados[e.nodeid] = 1; }); });
        var libres = M.nodos.filter(function (n) { return !usados[n.nodeid]; });
        var reg2 = el("section", { class: "op-card" }, [el("h2", { text: "Computadoras registradas (" + M.nodos.length + ")" })]);
        if (!M.nodos.length) reg2.appendChild(el("p", { class: "op-vacio", text: "Todavía no se registró ninguna. Cuando instales el agente en una PC, aparece acá sola en unos minutos." }));
        else {
            reg2.appendChild(el("p", { class: "op-muted", text: "Tocá el nombre para ver su pantalla. Lista al " + (M.nodosAct ? new Date(M.nodosAct).toLocaleString("es-BO") : "—") + "." }));
            var tbn = el("tbody", {});
            M.nodos.forEach(function (n) {
                var asig = M.equipos.filter(function (e) { return e.nodeid === n.nodeid; })[0];
                var ec = { nombre: n.nombre, sucursal: asig ? asig.sucursal : (n.grupo || ""), nodeid: n.nodeid };
                var vis = n.visto ? new Date(n.visto) : null;
                var celda = el("td", {});
                if (asig) celda.appendChild(document.createTextNode(asig.sucursal));
                else if (!usados[n.nodeid]) {
                    var sel = M.sucs.length ? el("select", { class: "op-select" }, [el("option", { value: "", text: "— Sucursal —" })].concat(M.sucs.map(function (s) { return el("option", { value: s, text: s }); }))) : el("input", { type: "text", maxlength: "60", placeholder: "Sucursal o sede", class: "op-input" });
                    celda.appendChild(sel);
                    celda.appendChild(el("button", { type: "button", class: "op-btn op-btn-sec", text: "Asignar", onclick: function () {
                        if (!sel.value.trim()) { msg("Elegí la sucursal.", "bad"); return; }
                        if (M.equipos.length >= 80) { msg("Ya hay 80 computadoras: es el máximo.", "bad"); return; }
                        M.equipos.push({ nombre: String(n.nombre || "").slice(0, 60), sucursal: sel.value.trim(), nodeid: n.nodeid, nota: "" });
                        guardar().then(pintar);
                    } }));
                } else celda.appendChild(document.createTextNode("En otro país"));
                tbn.appendChild(el("tr", {}, [
                    el("td", {}, [el("a", { href: enlace(ec), target: "_blank", rel: "noopener", text: n.nombre || "(sin nombre)", title: "Ver la pantalla", onclick: function (ev) { ev.preventDefault(); controlar(ec); } })]),
                    el("td", { text: n.grupo || "" }),
                    el("td", { text: vis && !isNaN(vis) ? "Último contacto " + vis.toLocaleString("es-BO") : "" }),
                    celda
                ]));
            });
            reg2.appendChild(el("table", { class: "op-tabla" }, [tbn]));
        }
        v.appendChild(reg2);
        /* Lista por sucursal */
        var grupos = {}, orden = [];
        M.equipos.forEach(function (e, i) { var s = e.sucursal || "Sin sucursal"; if (!grupos[s]) { grupos[s] = []; orden.push(s); } grupos[s].push(i); });
        M.sucs.forEach(function (s) { if (!grupos[s]) { grupos[s] = []; orden.push(s); } });
        var lista = el("section", { class: "op-card" }, [el("h2", { text: "Computadoras por sucursal" })]);
        if (!M.equipos.length) lista.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay computadoras cargadas. Instalá una y agregala abajo." }));
        orden.forEach(function (s) {
            var idx = grupos[s]; if (!idx.length) return;
            lista.appendChild(el("h3", { text: s + " (" + idx.length + ")" }));
            var tb = el("tbody", {});
            idx.forEach(function (i) {
                var e = M.equipos[i];
                tb.appendChild(el("tr", {}, [
                    el("td", {}, [el("a", { href: enlace(e), target: "_blank", rel: "noopener", text: e.nombre, title: "Ver la pantalla", onclick: function (ev) { ev.preventDefault(); controlar(e); } })]),
                    el("td", { text: e.nota || "" }),
                    el("td", {}, [el("button", { type: "button", class: "op-btn", text: "Ver y controlar", onclick: function () { controlar(e); } })]),
                    el("td", {}, [el("button", { type: "button", class: "op-btn op-btn-sec", text: "Quitar", onclick: function () { if (confirm("¿Quitar «" + e.nombre + "» de la lista? No la desinstala de la computadora.")) { M.equipos.splice(i, 1); guardar().then(pintar); } } })])
                ]));
            });
            lista.appendChild(el("table", { class: "op-tabla" }, [tb]));
        });
        v.appendChild(lista);
        /* Agregar */
        var nom = el("input", { type: "text", maxlength: "60", placeholder: "Nombre (ej. Recepción)", class: "op-input" });
        var suc = M.sucs.length ? el("select", { class: "op-select" }, [el("option", { value: "", text: "— Sucursal —" })].concat(M.sucs.map(function (s) { return el("option", { value: s, text: s }); }))) : el("input", { type: "text", maxlength: "60", placeholder: "Sucursal o sede", class: "op-input" });
        var lnk = el("input", { type: "text", placeholder: "Dirección del navegador del equipo en el panel", class: "op-input" });
        var nota = el("input", { type: "text", maxlength: "80", placeholder: "Nota (opcional)", class: "op-input" });
        v.appendChild(el("section", { class: "op-card" }, [
            el("h2", { text: "Agregar computadora" }),
            el("div", { class: "op-fila" }, [nom, suc]), el("div", { class: "op-fila" }, [lnk, nota]),
            el("button", { type: "button", class: "op-btn", text: "Agregar", onclick: function () {
                if (!nom.value.trim() || !suc.value.trim()) { msg("Poné el nombre y elegí la sucursal.", "bad"); return; }
                if (M.equipos.length >= 80) { msg("Ya hay 80 computadoras: es el máximo.", "bad"); return; }
                M.equipos.push({ nombre: nom.value.trim().slice(0, 60), sucursal: suc.value.trim(), nodeid: idDeLink(lnk.value), nota: nota.value.trim().slice(0, 80) });
                guardar().then(pintar);
            } })
        ]));
        v.appendChild(vistaPasos());
        /* Registro de uso */
        var reg = el("section", { class: "op-card" }, [el("h2", { text: "Últimos controles" })]);
        v.appendChild(reg);
        db().collection("pc_registro").where("pais", "==", M.pais).get().then(function (q0) {
            var q = { empty: q0.empty, docs: q0.docs.sort(function (a, b) { return String(b.data().fecha).localeCompare(String(a.data().fecha)); }).slice(0, 15) };
            if (q.empty) { reg.appendChild(el("p", { class: "op-vacio", text: "Todavía nadie controló una computadora desde acá." })); return; }
            var tb = el("tbody", {});
            q.docs.forEach(function (d) { var x = d.data(), f = new Date(x.fecha); tb.appendChild(el("tr", {}, [el("td", { text: isNaN(f) ? "" : f.toLocaleString(PY ? "es-PY" : "es-BO") }), el("td", { text: x.quien || "" }), el("td", { text: (x.equipo || "") + " · " + (x.sucursal || "") })])); });
            reg.appendChild(el("table", { class: "op-tabla" }, [tb]));
        }, function (e) { reg.appendChild(el("p", { class: "op-msg is-bad", text: errTxt(e) })); });
    }
    if (PY) $("pc-eyebrow").textContent = "Calistenia Company · Paraguay · Solo Dirección";
    if (HY) $("pc-eyebrow").textContent = "Hybrid · Solo Dirección";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP.", "bad"); return; }
        if (!CMFB.tieneRolPais("direccion")) { msg("Este módulo es solo para Dirección.", "bad"); return; }
        M.yo = CMFB.usuarioKey(); M.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        return Promise.all([
            db().collection("pc_nodos").doc("mesh").get().then(function (d) { if (d.exists) { M.nodos = d.data().equipos || []; M.nodosAct = d.data().actualizado || ""; } }, function () {}),
            Promise.all(["bolivia", "paraguay", "hybrid"].filter(function (p) { return p !== M.pais; }).map(function (p) { return db().collection("pc_lista").doc(p).get().then(function (d) { M.otros[p] = d.exists ? (d.data().equipos || []) : []; }, function () {}); })),
            db().collection("pc_lista").doc(M.pais).get().then(function (d) { M.equipos = d.exists ? (d.data().equipos || []) : []; }, function (e) { msg(errTxt(e), "bad"); }),
            (HY ? Promise.resolve({ exists: false }) : db().collection("ub_sedes").doc(M.pais).get()).then(function (d) { M.sucs = d.exists ? (d.data().lugares || []).map(function (x) { return x.nombre; }) : []; }, function () {})
        ]).then(pintar);
    });
})();
