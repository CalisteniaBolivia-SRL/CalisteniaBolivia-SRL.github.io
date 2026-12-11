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
    /* Cada computadora es una tarjeta: tocás «Ver pantalla» (solo mirar) o «Manejar» (mouse y teclado). */
    function abrirEquipo(e, modo) {
        var ec = { nombre: e.nombre, sucursal: e.sucursal, nodeid: e.nodeid };
        var w = window.open("", "_blank");
        db().collection("pc_registro").add({ pais: M.pais, equipo: String(e.nombre || "").slice(0, 60) + (modo === "ver" ? " (solo ver)" : " (manejar)"), sucursal: String(e.sucursal || "").slice(0, 80), uid: M.yo, quien: String(M.nombre || "").slice(0, 80), fecha: new Date().toISOString() })
            .then(function () { var u = enlace(ec) + "&autoconnect=1" + (modo === "ver" ? "&viewonly=1" : ""); if (w) w.location = u; else location.href = u; }, function (er) { if (w) w.close(); msg("No se pudo dejar el registro: " + errTxt(er), "bad"); });
    }
    function pintar() {
        var v = $("pc-vista"); v.textContent = "";
        /* Todas las computadoras: las registradas en el servidor + las que ya estaban cargadas a mano */
        var todas = [], vistos = {};
        M.nodos.forEach(function (n) {
            var asig = M.equipos.filter(function (e) { return e.nodeid === n.nodeid; })[0];
            var enOtro = Object.keys(M.otros).some(function (k) { return (M.otros[k] || []).some(function (e) { return e.nodeid === n.nodeid; }); });
            if (enOtro) return;
            vistos[n.nodeid] = 1;
            todas.push({ nombre: (asig && asig.nombre) || n.nombre || "(sin nombre)", sucursal: (asig && asig.sucursal) || n.grupo || "Sin sucursal", nodeid: n.nodeid, visto: n.visto, enlinea: n.enlinea !== false });
        });
        M.equipos.forEach(function (e) { if (!e.nodeid || !vistos[e.nodeid]) todas.push({ nombre: e.nombre, sucursal: e.sucursal || "Sin sucursal", nodeid: e.nodeid, visto: "" }); });
        var sec = el("section", { class: "op-card" }, [el("h2", { text: "Computadoras (" + todas.length + ")" })]);
        if (!todas.length) sec.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay computadoras registradas. Cuando se instale el agente en una PC, aparece sola acá." }));
        else sec.appendChild(el("p", { class: "op-muted", text: "Elegí «Ver pantalla» para mirar sin tocar, o «Manejar» para usar el mouse y el teclado. Queda registro de cada entrada." + (M.nodosAct ? " Lista al " + new Date(M.nodosAct).toLocaleString("es-BO") + "." : "") }));
        var grupos = {}, orden = [];
        todas.forEach(function (e) { if (!grupos[e.sucursal]) { grupos[e.sucursal] = []; orden.push(e.sucursal); } grupos[e.sucursal].push(e); });
        orden.forEach(function (s) {
            sec.appendChild(el("h3", { text: s + " (" + grupos[s].length + ")" }));
            var rej = el("div", { class: "pc-rejilla", style: "display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px" });
            grupos[s].forEach(function (e) {
                var vis = e.visto ? new Date(e.visto) : null;
                rej.appendChild(el("div", { class: "op-card", style: "margin:0" }, [
                    el("strong", { text: e.nombre }),
                    el("p", { class: "op-muted", text: (e.enlinea === false ? "Apagada o sin internet" : "En línea") + (vis && !isNaN(vis) ? " · último contacto " + vis.toLocaleString("es-BO") : "") }),
                    el("div", { class: "op-fila" }, [
                        el("button", { type: "button", class: "op-btn", text: "Ver pantalla", disabled: e.enlinea === false, title: e.enlinea === false ? "La computadora está apagada o sin internet" : "", onclick: function () { abrirEquipo(e, "ver"); } }),
                        el("button", { type: "button", class: "op-btn op-btn-sec", text: "Manejar", disabled: e.enlinea === false, title: e.enlinea === false ? "La computadora está apagada o sin internet" : "", onclick: function () { abrirEquipo(e, "manejar"); } })
                    ])
                ]));
            });
            sec.appendChild(rej);
        });
        sec.appendChild(el("p", { class: "op-muted" }, [el("a", { href: SERVIDOR + "/", target: "_blank", rel: "noopener", text: "Abrir el panel de control remoto" })]));
        v.appendChild(sec);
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
