/* =====================================================================================================
   Legajos del personal · pantalla. Bolivia y Paraguay (?pais=paraguay), el mismo módulo; cada país con lo suyo.
   - Personas: rh_personal (todos los usuarios del ERP con sus roles; lo arma erpLogin cuando entra Dirección).
   - Documentos: rh_doc / py_rh_doc (+ datos/{n}, el archivo partido). Nada de esto va al repositorio.
   - Cargar, ver, descargar, verificar o rechazar, y borrar. Dirección, Administración y RRHH.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", L = window.LEGAJOS, D = window.DocumentosLogica;
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario del ERP no tiene permiso para esto en /centro_mando (Dirección, Administración o RRHH). Si te lo dieron hace poco, salí y volvé a entrar." : (e && e.message) || String(e); }
    function db() { return firebase.firestore(); }
    function col() { return db().collection((PY ? "py_" : "") + "rh_doc"); }
    function hoy() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
    function fecha(iso) { var s = String(iso || "").slice(0, 10).split("-"); return s.length === 3 ? s[2] + "/" + s[1] + "/" + s[0] : "—"; }
    var NOM_EST = { verificado: "Verificado", pendiente: "Por verificar", rechazado: "Rechazado", vencido: "Vencido", falta: "Falta" };

    var S = { personas: [], docs: [], porPersona: {}, q: "", filtro: "todos", abiertos: {}, uid: "", nombre: "", ocupado: false, listo: false };

    /* ---------- leer ---------- */
    function cargar() {
        return Promise.all([db().collection("rh_personal").get(), col().get()]).then(function (r) {
            S.personas = r[0].docs.map(function (d) { return Object.assign({ key: d.id }, d.data()); });
            S.docs = r[1].docs.map(function (d) { return Object.assign({ key: d.id }, d.data()); });
            S.porPersona = {}; S.docs.forEach(function (d) { (S.porPersona[d.persona] = S.porPersona[d.persona] || []).push(d); });
            S.listo = true; pintar();
        }, function (e) { msg(errTxt(e), "bad"); });
    }

    /* ---------- archivos ---------- */
    function leerBase64(f) { return new Promise(function (ok, mal) { var fr = new FileReader(); fr.onload = function () { var s = String(fr.result || ""); ok(s.slice(s.indexOf(",") + 1)); }; fr.onerror = function () { mal(new Error("No se pudo leer el archivo.")); }; fr.readAsDataURL(f); }); }
    function guardar(p, tipo, f, enlace, vence, nota) {
        var base = { persona: p.key, persona_nombre: String(p.nombre || "").slice(0, 120), tipo: tipo, fecha: new Date().toISOString(), subido_por: S.uid, nombre_por: S.nombre.slice(0, 80), estado: "pendiente" };
        if (vence) base.vence = vence; if (nota) base.nota = nota.slice(0, 300);
        var ref = col().doc();
        if (!f) return ref.set(Object.assign(base, { nombre: "Ubicación en el mapa", enlace: enlace, tamano: 0, partes: 0 }));
        return leerBase64(f).then(function (b64) {
            var partes = D.partir(b64);
            return ref.set(Object.assign(base, { nombre: String(f.name || "documento").slice(0, 140), mime: f.type, tamano: f.size, partes: partes.length }, enlace ? { enlace: enlace } : {}))
                .then(function () { return partes.reduce(function (pr, datos, i) { return pr.then(function () { return ref.collection("datos").doc(String(i)).set({ i: i, datos: datos }); }); }, Promise.resolve()); })
                .catch(function (e) { return ref.delete().catch(function () {}).then(function () { throw e; }); });
        });
    }
    function abrir(d, btn, bajar) {
        var antes = btn.textContent; btn.disabled = true; btn.textContent = "Abriendo…";
        col().doc(d.key).collection("datos").get().then(function (r) {
            var partes = r.docs.map(function (x) { return x.data(); }).sort(function (x, y) { return x.i - y.i; });
            if (!partes.length) throw new Error("Este documento no tiene el archivo guardado.");
            var bin = atob(partes.map(function (x) { return x.datos; }).join("")), bytes = new Uint8Array(bin.length);
            for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            var url = URL.createObjectURL(new Blob([bytes], { type: d.mime || "application/octet-stream" }));
            var a = el("a", { href: url, target: "_blank", rel: "noopener" }); if (bajar) a.download = d.nombre || "documento";
            document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        }).catch(function (e) { msg(errTxt(e), "bad"); }).then(function () { btn.disabled = false; btn.textContent = antes; });
    }
    function verificar(d, estado) {
        var nota = "";
        if (estado === "rechazado") { nota = window.prompt("¿Por qué se rechaza? (lo ve quien lo cargó)", "") ; if (nota === null) return; }
        col().doc(d.key).update({ estado: estado, verificado_por: S.uid, nombre_verif: S.nombre.slice(0, 80), fecha_verif: new Date().toISOString(), nota_verif: String(nota || "").slice(0, 300) })
            .then(function () { Object.assign(d, { estado: estado, nombre_verif: S.nombre, fecha_verif: new Date().toISOString(), nota_verif: nota }); msg(estado === "verificado" ? "Documento verificado." : estado === "rechazado" ? "Documento rechazado." : "Vuelve a estar por verificar.", "ok"); pintar(); }, function (e) { msg(errTxt(e), "bad"); });
    }
    function borrar(d) {
        if (!window.confirm("¿Borrar «" + d.nombre + "» del legajo de " + (d.persona_nombre || "esta persona") + "?")) return;
        var ref = col().doc(d.key);
        ref.collection("datos").get().then(function (r) { return Promise.all(r.docs.map(function (x) { return x.ref.delete(); })); }).then(function () { return ref.delete(); })
            .then(function () { S.docs = S.docs.filter(function (x) { return x !== d; }); var l = S.porPersona[d.persona] || []; S.porPersona[d.persona] = l.filter(function (x) { return x !== d; }); msg("Documento borrado.", "ok"); pintar(); }, function (e) { msg(errTxt(e), "bad"); });
    }

    /* ---------- pintar ---------- */
    function chipEst(e, txt) { return el("span", { class: "lg-chip " + e, text: txt || NOM_EST[e] || e }); }
    function vistaDoc(d) {
        var dd = L.docDe(d.tipo), venc = L.vencido(d, hoy()), est = venc ? "vencido" : (d.estado || "pendiente");
        var acc = el("div", { class: "lg-acc" });
        if (d.partes > 0) { var v = el("button", { type: "button", text: "Ver" }); v.onclick = function () { abrir(d, v, false); }; var b = el("button", { type: "button", text: "Descargar" }); b.onclick = function () { abrir(d, b, true); }; acc.appendChild(v); acc.appendChild(b); }
        if (d.enlace) acc.appendChild(el("a", { href: d.enlace, target: "_blank", rel: "noopener noreferrer", text: "Abrir mapa ↗" }));
        if (est !== "verificado") acc.appendChild(el("button", { type: "button", text: "✓ Verificar", onclick: function () { verificar(d, "verificado"); } }));
        if (est !== "rechazado") acc.appendChild(el("button", { type: "button", text: "Rechazar", onclick: function () { verificar(d, "rechazado"); } }));
        acc.appendChild(el("button", { type: "button", text: "Borrar", onclick: function () { borrar(d); } }));
        var det = "Cargado " + fecha(d.fecha) + (d.nombre_por ? " por " + d.nombre_por : "") + (d.tamano ? " · " + D.tamano(d.tamano) : "") + (d.vence ? " · vence " + fecha(d.vence) : "");
        var ver = d.estado === "verificado" || d.estado === "rechazado" ? (d.estado === "verificado" ? "Verificado" : "Rechazado") + (d.fecha_verif ? " " + fecha(d.fecha_verif) : "") + (d.nombre_verif ? " por " + d.nombre_verif : "") + (d.nota_verif ? ": " + d.nota_verif : "") : "";
        return el("div", { class: "lg-doc" }, [el("div", { class: "fila" }, [el("span", {}, [el("b", { text: dd ? dd.nombre : d.tipo }), " · " + d.nombre]), chipEst(est)]),
            el("small", { text: det }), d.nota ? el("small", { text: "Nota: " + d.nota }) : null, ver ? el("small", { text: ver }) : null, acc]);
    }
    function formSubir(p, grupo) {
        var tipos = L.DOCS.filter(function (d) { return d.grupo === grupo; });
        var sel = el("select", { "aria-label": "Tipo de documento" }, tipos.map(function (t) { return el("option", { value: t.id, text: t.nombre }); }));
        var arch = el("input", { type: "file", accept: ".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.txt" });
        var mapa = el("input", { type: "text", placeholder: "Enlace de Google Maps o -17.78, -63.18" });
        var vence = el("input", { type: "date" }), nota = el("input", { type: "text", maxlength: "300", placeholder: "Opcional" });
        var lMapa = el("label", { class: "ancho" }, ["Ubicación (enlace o coordenadas; o subí una captura del mapa)", mapa]);
        function verMapa() { lMapa.style.display = sel.value === "ubicacion" ? "" : "none"; }
        sel.onchange = verMapa; verMapa();
        var btn = el("button", { type: "button", text: "Cargar" });
        btn.onclick = function () {
            if (S.ocupado) return;
            var f = arch.files && arch.files[0], tipo = sel.value, enl = "";
            if (tipo === "ubicacion" && mapa.value.trim()) { enl = L.enlaceMapa(mapa.value); if (!enl) { msg("La ubicación tiene que ser un enlace de Google Maps (https://…) o coordenadas como -17.78, -63.18.", "bad"); return; } }
            if (!f && !enl) { msg("Elegí el archivo" + (tipo === "ubicacion" ? " o pegá la ubicación" : "") + ".", "bad"); return; }
            if (f) { var mal = D.archivoValido(f); if (mal) { msg(mal, "bad"); return; } }
            S.ocupado = true; btn.disabled = true; msg("Cargando…");
            guardar(p, tipo, f, enl, vence.value, nota.value.trim()).then(function () { msg("Cargado. Queda por verificar.", "ok"); return cargar(); }, function (e) { msg(errTxt(e), "bad"); })
                .then(function () { S.ocupado = false; btn.disabled = false; });
        };
        return el("div", { class: "lg-subir" }, [el("label", { class: tipos.length > 1 ? "" : "ancho" }, ["Documento", sel]), el("label", {}, ["Vence (opcional)", vence]), el("label", { class: "ancho" }, ["Archivo (PDF, Word, Excel, foto; hasta 5 MB)", arch]), lMapa,
            el("label", { class: "ancho" }, ["Nota", nota]), el("div", { class: "lg-acc ancho" }, [btn])]);
    }
    function ficha(p) {
        var docs = S.porPersona[p.key] || [], w = el("div", { class: "lg-ficha" });
        L.GRUPOS.forEach(function (g) {
            var ds = docs.filter(function (d) { var x = L.docDe(d.tipo); return x && x.grupo === g; }).sort(function (a, b) { return String(b.fecha).localeCompare(String(a.fecha)); });
            var caja = el("div", { class: "lg-grupo" }, [el("h4", { text: g })]);
            if (!ds.length) caja.appendChild(el("p", { class: "lg-vacio", text: g === "Garantía" ? "Sin boleta de pago ni pagaré." : "Sin cargar." }));
            ds.forEach(function (d) { caja.appendChild(vistaDoc(d)); });
            caja.appendChild(formSubir(p, g));
            w.appendChild(caja);
        });
        return w;
    }
    function filaPersona(p, rol) {
        var e = L.estadoPersona(S.porPersona[p.key] || [], hoy()), k = rol + "|" + p.key;
        var det = el("details", { class: "lg-per" }); if (S.abiertos[k]) det.open = true;
        var sub = [p.usuario ? "Usuario " + p.usuario : "", p.ci ? "CI " + p.ci : "", p.telefono ? "Tel. " + p.telefono : ""].filter(Boolean).join(" · ");
        det.appendChild(el("summary", {}, [el("span", { class: "lg-nom" }, [el("b", { text: p.nombre || p.usuario || p.key }), sub ? el("small", { text: sub }) : null]),
            el("span", { class: "lg-chips" }, e.requisitos.map(function (r) { return chipEst(r.estado, r.nombre.replace(/ \(.*\)$/, "")); })),
            el("span", { class: "lg-prog" + (e.completo ? " ok" : ""), text: e.ok + "/" + e.total, title: "Requisitos verificados" })]));
        var cuerpo = null;
        det.addEventListener("toggle", function () { S.abiertos[k] = det.open; if (det.open && !cuerpo) { cuerpo = ficha(p); det.appendChild(cuerpo); } });
        if (det.open) { cuerpo = ficha(p); det.appendChild(cuerpo); }
        return det;
    }
    function pasaFiltro(p) {
        if (S.filtro === "todos") return true;
        var e = L.estadoPersona(S.porPersona[p.key] || [], hoy());
        return S.filtro === "incompletos" ? !e.completo : S.filtro === "verificar" ? e.porVerificar > 0 : e.completo;
    }
    function pintar() {
        var v = $("lg-vista"); v.textContent = "";
        if (!S.listo) { v.appendChild(el("p", { class: "op-muted", text: "Leyendo el personal…" })); return; }
        var pais = PY ? "paraguay" : "bolivia", grupos = L.porRol(S.personas, pais);
        var gente = {}; grupos.forEach(function (g) { g.personas.forEach(function (p) { gente[p.key] = p; }); });
        var ks = Object.keys(gente), comp = 0, porV = 0, inc = 0;
        ks.forEach(function (k) { var e = L.estadoPersona(S.porPersona[k] || [], hoy()); if (e.completo) comp++; else inc++; porV += (S.porPersona[k] || []).filter(function (d) { return (d.estado || "pendiente") === "pendiente"; }).length; });
        v.appendChild(el("div", { class: "lg-kpis" }, [
            el("div", { class: "lg-kpi is-fuerte" }, [el("span", { text: "Trabajadores" }), el("b", { text: String(ks.length) })]),
            el("div", { class: "lg-kpi is-ok" }, [el("span", { text: "Legajos completos" }), el("b", { text: String(comp) })]),
            el("div", { class: "lg-kpi" + (inc ? " is-warn" : "") }, [el("span", { text: "Les falta algo" }), el("b", { text: String(inc) })]),
            el("div", { class: "lg-kpi" + (porV ? " is-warn" : "") }, [el("span", { text: "Documentos por verificar" }), el("b", { text: String(porV) })])
        ]));
        if (!ks.length) {
            v.appendChild(el("p", { class: "op-msg is-warn", text: "Todavía no está la lista del personal. Se arma sola con los usuarios del ERP y sus roles la próxima vez que alguien de Dirección entre al centro de mando con su usuario (salir y volver a entrar)." }));
            return;
        }
        var q = el("input", { type: "search", placeholder: "Buscar por nombre, usuario, CI o rol", value: S.q, "aria-label": "Buscar" });
        q.oninput = function () { S.q = q.value; pintarLista(); };
        var f = el("select", { "aria-label": "Filtro" }, [["todos", "Todos"], ["incompletos", "Les falta algo"], ["verificar", "Con documentos por verificar"], ["completos", "Legajo completo"]].map(function (o) { var op = el("option", { value: o[0], text: o[1] }); if (S.filtro === o[0]) op.selected = true; return op; }));
        f.onchange = function () { S.filtro = f.value; pintarLista(); };
        v.appendChild(el("div", { class: "lg-barra" }, [q, f, el("button", { type: "button", class: "op-link", text: "↻ Actualizar", onclick: function () { msg("Leyendo…"); cargar().then(function () { msg(""); }); } })]));
        var lista = el("div", { id: "lg-lista", style: "display:flex;flex-direction:column;gap:8px" }); v.appendChild(lista);
        pintarLista();
        function pintarLista() {
            lista.textContent = "";
            var gs = L.buscar(grupos, S.q).map(function (g) { return { rol: g.rol, personas: g.personas.filter(pasaFiltro) }; }).filter(function (g) { return g.personas.length; });
            if (!gs.length) { lista.appendChild(el("p", { class: "op-muted", text: "Nadie con ese filtro." })); return; }
            gs.forEach(function (g) {
                var listos = g.personas.filter(function (p) { return L.estadoPersona(S.porPersona[p.key] || [], hoy()).completo; }).length;
                var d = el("details", { class: "lg-rol" }); if (S.abiertos["rol|" + g.rol] || S.q) d.open = true;
                d.appendChild(el("summary", {}, [el("span", { text: g.rol }), el("small", { text: g.personas.length + (g.personas.length === 1 ? " persona" : " personas") + " · " + listos + " con legajo completo" })]));
                var cont = null;
                function llenar() { cont = el("div", { class: "lg-personas" }, g.personas.map(function (p) { return filaPersona(p, g.rol); })); d.appendChild(cont); }
                d.addEventListener("toggle", function () { S.abiertos["rol|" + g.rol] = d.open; if (d.open && !cont) llenar(); });
                if (d.open) llenar();
                lista.appendChild(d);
            });
        }
    }

    $("lg-eyebrow").textContent = "Calistenia Company · " + (PY ? "Paraguay" : "Bolivia") + " · Recursos humanos";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    pintar();
    CMFB.listo.then(function () {
        var ok = ["direccion", "administracion", "rrhh"].some(function (x) { return CMFB.tieneRolPais(x); });
        if (!CMFB.sesionVigente() || !ok) { msg("Este módulo es para Dirección, Administración y RRHH. Entrá con tu usuario del ERP desde el centro de mando.", "warn"); return; }
        S.uid = CMFB.usuarioKey();
        S.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        cargar();
    });
})();
