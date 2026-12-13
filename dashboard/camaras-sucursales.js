/* Cámaras por sucursal · alta y estado del grabador Dahua de cada sucursal (Bolivia y Paraguay en la misma lista, cada una con su país).
   - La ficha de cada sucursal (nombre, país, dirección del grabador, cámaras y pasos del técnico) se guarda en com_config/camaras,
     campo «sucursales». NO se guarda ni el usuario ni la contraseña del grabador.
   - «Ligar al puente»: con el usuario y la clave escritos en el momento, esta página le pide al puente de la oficina (go2rtc, por
     Tailscale) que agregue cada cámara: PUT /api/streams?name=…&src=rtsp://…  El puente lo guarda en su propio archivo.
   - El estado sale de preguntarle al puente qué cámaras tiene (GET /api/streams) y de pedirle una foto de cada una.
   Solo Dirección edita (regla de com_config/camaras). El Jefe de ATC puede mirar. */
(function () {
    "use strict";
    var L = window.CamarasSucursales, PAIS = window.CM_PAIS === "paraguay" ? "paraguay" : "bolivia";
    var PAISES = { bolivia: "Bolivia", paraguay: "Paraguay" };
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cs-eyebrow").textContent = "Calistenia Company · " + PAISES[PAIS] + " · Dirección";

    var M = { cfg: {}, suc: {}, enPuente: null, errorPuente: "", pruebas: {}, abierta: null, editando: null, verPais: PAIS, puedeEditar: false, yaml: {} };
    function ref() { return firebase.firestore().collection("com_config").doc("camaras"); }
    function base() { return String(M.cfg.puente || "").replace(/\/+$/, ""); }
    /* mergeFields: reemplaza el campo entero (con merge común, una sucursal borrada volvería a aparecer). */
    function guardar(aviso) { return ref().set({ sucursales: M.suc, fecha_edicion: new Date().toISOString() }, { mergeFields: ["sucursales", "fecha_edicion"] }).then(function () { msg(aviso || "Guardado.", "ok"); }, function () { msg("No se pudo guardar. Solo Dirección puede cambiar las cámaras.", "bad"); }); }
    function pedir(url, opts, ms) { var c = new AbortController(), t = setTimeout(function () { c.abort(); }, ms || 12000); return fetch(url, Object.assign({ cache: "no-store", signal: c.signal }, opts || {})).then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; }); }

    /* ---------- el puente ---------- */
    function leerPuente() {
        if (!base()) { M.enPuente = null; M.errorPuente = "falta"; pintar(); return Promise.resolve(); }
        return pedir(base() + "/api/streams").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
            .then(function (j) { M.enPuente = Object.keys(j || {}); M.errorPuente = ""; }, function () { M.enPuente = null; M.errorPuente = "caido"; })
            .then(pintar);
    }
    /* Una foto por cámara: si el grabador contesta, la cámara tiene imagen. De a 3 para no saturar la conexión de la sucursal. */
    function probar(id) {
        var s = M.suc[id], nombres = L.camaras(s).map(function (c) { return L.nombreCamara(s, c); }).filter(function (n) { return (M.enPuente || []).indexOf(n) >= 0; });
        if (!nombres.length) return Promise.resolve();
        var res = { ok: 0, total: nombres.length, det: {}, foto: "", hora: Date.now(), corriendo: true }; M.pruebas[id] = res; pintar();
        var i = 0, uno = function () {
            if (i >= nombres.length) return Promise.resolve();
            var n = nombres[i++];
            return pedir(base() + "/api/frame.jpeg?src=" + encodeURIComponent(n), {}, 20000).then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); })
                .then(function (b) { if (!b.size) throw new Error("vacía"); res.ok++; res.det[n] = true; if (!res.foto) res.foto = URL.createObjectURL(b); }, function () { res.det[n] = false; })
                .then(uno);
        };
        return Promise.all([uno(), uno(), uno()]).then(function () { res.corriendo = false; pintar(); });
    }
    function ligar(id, usuario, clave, btn, decir) {
        var s = M.suc[id], cams = L.camaras(s), hechas = 0, fallas = [];
        btn.disabled = true; decir("Cargando " + cams.length + (cams.length === 1 ? " cámara" : " cámaras") + " en el puente…");
        var i = 0, uno = function () {
            if (i >= cams.length) return Promise.resolve();
            var c = cams[i++], n = L.nombreCamara(s, c);
            return pedir(base() + "/api/streams?name=" + encodeURIComponent(n) + "&src=" + encodeURIComponent(L.rtsp(s, c, usuario, clave)), { method: "PUT" }, 15000)
                .then(function (r) { if (!r.ok) throw new Error(r.status); hechas++; }, function () { fallas.push(n); }).then(uno);
        };
        return uno().then(function () {
            btn.disabled = false;
            if (!hechas) {
                /* El puente no dejó cargarlas desde acá: se arman las líneas para pegarlas a mano en su archivo. No se guardan. */
                M.yaml[id] = L.lineasYaml(s, usuario, clave);
                decir("El puente no aceptó la carga desde esta pantalla. Abajo quedan las líneas para pegar en el archivo del puente (go2rtc.yaml) en la computadora de la oficina. Tienen la contraseña: no las mandes por chat.", "warn"); pintar(); return;
            }
            s.ligada = new Date().toISOString(); s.ligada_por = (window.CM_USUARIO && window.CM_USUARIO.nombre) || "";
            return guardar(hechas + " de " + cams.length + " cámaras de " + s.nombre + " cargadas en el puente." + (fallas.length ? " No entraron: " + fallas.join(", ") + "." : "")).then(leerPuente).then(function () { return probar(id); });
        });
    }
    function desligar(id) {
        var s = M.suc[id], nombres = L.camaras(s).map(function (c) { return L.nombreCamara(s, c); }).filter(function (n) { return (M.enPuente || []).indexOf(n) >= 0; });
        var i = 0, uno = function () { if (i >= nombres.length) return Promise.resolve(); var n = nombres[i++]; return pedir(base() + "/api/streams?src=" + encodeURIComponent(n), { method: "DELETE" }, 15000).then(function () {}, function () {}).then(uno); };
        return uno().then(function () { delete s.ligada; delete M.pruebas[id]; return guardar("Cámaras de " + s.nombre + " quitadas del puente."); }).then(leerPuente);
    }

    /* ---------- pantalla ---------- */
    function formulario(id) {
        var nuevo = !id, s = nuevo ? { nombre: "", pais: M.verPais, modo: "directo", direccion: "", puerto: 554, serie: "", camaras: L.conCantidad({}, 4), pasos: {} } : JSON.parse(JSON.stringify(M.suc[id]));
        var nom = el("input", { type: "text", maxlength: 40, value: s.nombre, placeholder: "Ej.: Berea" });
        var pais = el("select", {}, Object.keys(PAISES).map(function (k) { return el("option", { value: k, text: PAISES[k], selected: s.pais === k }); }));
        var dir = el("input", { type: "text", maxlength: 120, value: s.direccion, placeholder: "berea.dyndns.org o 200.87.10.20", autocapitalize: "none", spellcheck: "false" });
        var pto = el("input", { type: "number", min: 1, max: 65535, value: s.puerto || 554 });
        var modo = el("select", {}, [el("option", { value: "directo", text: "Directo: dirección fija (DDNS/IP) y puerto abierto en el módem", selected: !L.esP2P(s) }), el("option", { value: "p2p", text: "P2P: número de serie del grabador (sin tocar el módem)", selected: L.esP2P(s) })]);
        var serie = el("input", { type: "text", maxlength: 30, value: s.serie || "", placeholder: "Ej.: 7K0123ABCDEF45", autocapitalize: "characters", spellcheck: "false" });
        var lDir = el("label", { class: "is-2" }, ["Dirección del grabador (dominio o IP, sin http://) *", dir]), lPto = el("label", {}, ["Puerto de video", pto]);
        var lSerie = el("label", { class: "is-2" }, ["Número de serie P2P del grabador *", serie]);
        var lP2p = el("p", { class: "op-muted is-4", style: "margin:0", text: "P2P: el grabador sale solo a la nube de Dahua y la computadora de la oficina lo alcanza con su número de serie. No hace falta tocar el módem ni tener IP fija. Es una prueba: primero se comprueba con un grabador (probar-p2p.ps1) antes de usarlo en todas." });
        var verModo = function () { var p = modo.value === "p2p"; lDir.hidden = lPto.hidden = p; lSerie.hidden = lP2p.hidden = !p; };
        modo.addEventListener("change", verModo); verModo();
        var cant = el("input", { type: "number", min: 1, max: 64, value: L.camaras(s).length || 4 });
        var cams = el("div", { class: "cs-cams is-4" }), aviso = el("p", { class: "op-msg", role: "status" });
        var pintarCams = function () { cams.textContent = ""; s.camaras.forEach(function (c) { var i = el("input", { type: "text", maxlength: 40, value: c.nombre || "", placeholder: "Cámara " + c.n + " (ej.: Recepción)" }); i.addEventListener("input", function () { c.nombre = i.value; }); cams.appendChild(el("label", {}, ["Cámara " + c.n, i])); }); };
        cant.addEventListener("change", function () { s.camaras = L.conCantidad(s, cant.value); cant.value = s.camaras.length; pintarCams(); });
        pintarCams();
        return el("form", { class: "vw-card", novalidate: true, onsubmit: function (ev) {
            ev.preventDefault();
            s.nombre = L.limpiar(nom.value, 40); s.pais = pais.value; s.modo = modo.value; s.direccion = dir.value.trim().toLowerCase(); s.puerto = L.puerto(pto.value); s.serie = L.serie(serie.value);
            if (s.modo === "p2p") { s.puerto_local = L.puertoLocal(s.puerto_local) || L.siguientePuertoLocal(M.suc); s.pasos = s.pasos || {}; }
            s.camaras = s.camaras.map(function (c) { return { n: c.n, nombre: L.limpiar(c.nombre, 40) }; });
            var e = L.validar(s); if (e) { aviso.textContent = e; aviso.className = "op-msg is-bad"; return; }
            var otro = Object.keys(M.suc).filter(function (k) { return k !== id && L.limpiar(M.suc[k].nombre).toLowerCase() === s.nombre.toLowerCase(); })[0];
            if (otro) { aviso.textContent = "Ya hay una sucursal con ese nombre."; aviso.className = "op-msg is-bad"; return; }
            var k = id || L.id(); M.suc[k] = s; M.editando = null; M.abierta = k; pintar();
            guardar(nuevo ? "Sucursal " + s.nombre + " agregada. Ahora seguí los pasos del técnico y ligala al puente." : "Ficha de " + s.nombre + " guardada. Si cambiaste la dirección o las cámaras, volvé a ligarla al puente.");
        } }, [
            el("b", { text: nuevo ? "Agregar una sucursal" : "Editar " + s.nombre }),
            el("div", { class: "cs-form" }, [
                el("label", { class: "is-2" }, ["Sucursal *", nom]), el("label", {}, ["País", pais]), el("label", {}, ["Cantidad de cámaras *", cant]),
                el("label", { class: "is-2" }, ["Cómo llega el video *", modo]), lDir, lPto, lSerie, lP2p,
                el("p", { class: "op-muted is-4", style: "margin:0", text: "Nombre de cada cámara (opcional). Así se van a ver en el muro: «" + (nom.value || "Sucursal") + " - Recepción»." }), cams
            ]),
            aviso,
            el("div", { class: "vw-acc" }, [el("button", { type: "submit", class: "op-btn is-fuerte", text: nuevo ? "Agregar sucursal" : "Guardar ficha" }), el("button", { type: "button", class: "op-btn", text: "Cancelar", onclick: function () { M.editando = null; pintar(); } })])
        ]);
    }
    function detalle(id) {
        var s = M.suc[id], est = L.estado(s, M.enPuente, M.pruebas[id]), pr = M.pruebas[id], cont = el("div", { style: "display:flex;flex-direction:column;gap:12px" });
        /* Pasos del técnico en el grabador (se tildan a medida que se hacen). */
        var pasos = el("div", { class: "vw-lista" });
        L.pasos(s).forEach(function (p) {
            var chk = el("input", { type: "checkbox", disabled: !M.puedeEditar }); chk.checked = !!(s.pasos && s.pasos[p[0]]);
            chk.addEventListener("change", function () { s.pasos = s.pasos || {}; s.pasos[p[0]] = chk.checked; guardar(); pintar(); });
            pasos.appendChild(el("label", { class: "vw-chk" }, [chk, " " + p[1]]));
        });
        cont.appendChild(el("div", {}, [el("p", { class: "op-muted", style: "margin:0 0 4px", text: "1. En el grabador de la sucursal (lo hace el técnico, una sola vez):" }), pasos]));
        /* P2P: el archivo de túneles de la computadora de la oficina (lleva el número de serie: se arma acá y no se guarda en ningún archivo). */
        if (L.esP2P(s) && M.puedeEditar) {
            var tun = L.lineasTuneles(M.suc);
            cont.appendChild(el("div", {}, [
                el("p", { class: "op-muted", style: "margin:0 0 4px", text: "En la computadora de la oficina (una sola vez): guardá esto como C:\\camaras\\tuneles-p2p.txt y corré iniciar-tuneles-p2p.bat. Cada línea es «puerto serie»; el puente de esta sucursal mira el puerto " + s.puerto_local + ". Primero probá con probar-p2p.ps1." }),
                el("textarea", { class: "cs-yaml", readonly: true, "aria-label": "Archivo tuneles-p2p.txt" }, [tun])
            ]));
        }
        /* Ligar: usuario y clave del grabador, solo en este momento. */
        if (M.puedeEditar) {
            var usu = el("input", { type: "text", autocomplete: "off", maxlength: 60, placeholder: "Usuario de solo vista", autocapitalize: "none", spellcheck: "false" });
            var cla = el("input", { type: "password", autocomplete: "new-password", maxlength: 80, placeholder: "Contraseña de ese usuario" });
            var av = el("p", { class: "op-msg", role: "status" }), decir = function (t, tono) { av.textContent = t; av.className = "op-msg" + (tono ? " is-" + tono : ""); };
            var bl = el("button", { type: "button", class: "op-btn is-rojo", text: est.cargadas ? "Volver a ligar" : "Ligar al puente" });
            bl.addEventListener("click", function () {
                if (!base()) { decir("Falta la dirección del puente de la oficina (arriba).", "bad"); return; }
                if (!usu.value.trim() || !cla.value) { decir("Escribí el usuario y la contraseña del grabador.", "bad"); return; }
                if (M.enPuente == null) { decir("No llego al puente desde este equipo. Abrí Tailscale y revisá que la computadora de la oficina esté prendida.", "bad"); return; }
                var u = usu.value.trim(), c = cla.value; cla.value = "";
                ligar(id, u, c, bl, decir);
            });
            cont.appendChild(el("div", {}, [
                el("p", { class: "op-muted", style: "margin:0 0 6px", text: "2. Ligar al puente de la oficina. El usuario y la contraseña van directo al puente y no se guardan acá:" }),
                el("div", { class: "cs-clave" }, [el("label", {}, ["Usuario del grabador", usu]), el("label", {}, ["Contraseña", cla]), bl]), av,
                M.yaml[id] ? el("div", {}, [el("textarea", { class: "cs-yaml", readonly: true, "aria-label": "Líneas para el archivo del puente" }, [M.yaml[id]]),
                    el("div", { class: "vw-acc" }, [el("button", { type: "button", class: "op-btn", text: "Borrar estas líneas de la pantalla", onclick: function () { delete M.yaml[id]; pintar(); } })])]) : null
            ]));
        }
        /* Estado: qué cámaras tiene el puente y si dan imagen. */
        var lista = el("div", { class: "cs-cams" });
        L.camaras(s).forEach(function (c) {
            var n = L.nombreCamara(s, c), cargada = (M.enPuente || []).indexOf(n) >= 0, img = pr && pr.det[n];
            lista.appendChild(el("span", { class: "op-chip " + (!cargada ? "" : img === false ? "is-bad" : img ? "is-ok" : ""), text: (c.nombre || "Cámara " + c.n) + " · " + (!cargada ? "sin cargar" : img === false ? "sin imagen" : img ? "con imagen" : "cargada") }));
        });
        cont.appendChild(el("div", {}, [el("p", { class: "op-muted", style: "margin:0 0 6px", text: "3. Estado de cada cámara:" }), lista]));
        cont.appendChild(el("div", { class: "vw-acc" }, [
            pr && pr.foto ? el("img", { class: "cs-thumb", src: pr.foto, alt: "Imagen de una cámara de " + s.nombre }) : null,
            est.cargadas ? el("button", { type: "button", class: "op-btn", text: pr && pr.corriendo ? "Probando…" : "Probar imagen", disabled: !!(pr && pr.corriendo), onclick: function () { probar(id); } }) : null,
            M.puedeEditar ? el("button", { type: "button", class: "op-btn", text: "Editar ficha", onclick: function () { M.editando = id; pintar(); } }) : null,
            M.puedeEditar && est.cargadas ? el("button", { type: "button", class: "op-btn", text: "Quitar del puente", onclick: function () { if (window.confirm("¿Quitar las cámaras de " + s.nombre + " del puente? Dejan de verse en el muro.")) desligar(id); } }) : null,
            M.puedeEditar ? el("button", { type: "button", class: "op-btn", text: "Borrar sucursal", onclick: function () {
                if (est.cargadas) { msg("Primero quitá las cámaras de " + s.nombre + " del puente.", "warn"); return; }
                if (!window.confirm("¿Borrar la ficha de " + s.nombre + "?")) return; delete M.suc[id]; M.abierta = null; pintar(); guardar("Sucursal borrada.");
            } }) : null
        ]));
        return cont;
    }
    function pintarPuente() {
        var c = $("cs-puente"); c.textContent = "";
        var txt = M.errorPuente === "falta" ? "Falta cargar la dirección del puente de la oficina. Se configura en Muro → Cámaras → Configurar."
            : M.errorPuente === "caido" ? "No llego al puente de la oficina desde este equipo. Para ligar y ver el estado hace falta Tailscale abierto y la computadora de la oficina prendida."
            : "Puente de la oficina conectado · " + (M.enPuente || []).length + " cámaras cargadas en total.";
        c.appendChild(el("div", { class: "vw-card" }, [el("div", { class: "cs-resumen" }, [
            el("span", { class: "op-chip " + (M.errorPuente ? "is-bad" : "is-ok"), text: M.errorPuente ? "Puente sin conexión" : "Puente conectado" }), el("span", { class: "op-muted", text: txt }),
            el("button", { type: "button", class: "op-btn", text: "Volver a mirar", onclick: function () { msg("Mirando el puente…"); leerPuente().then(function () { msg(""); }); } }),
            el("a", { class: "op-btn", href: "muro.html" + (PAIS === "bolivia" ? "" : "?pais=" + PAIS) + "#p10", text: "Ver las cámaras en el muro" })
        ])]));
    }
    function pintar() {
        if (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && $("cs-vista").contains(document.activeElement) && !M.forzar) return;
        M.forzar = false; pintarPuente();
        var v = $("cs-vista"); v.textContent = "";
        var ids = Object.keys(M.suc).filter(function (k) { return (M.suc[k].pais || "bolivia") === M.verPais; }).sort(function (a, b) { return M.suc[a].nombre.localeCompare(M.suc[b].nombre); });
        var ligadas = ids.filter(function (k) { return L.estado(M.suc[k], M.enPuente).cargadas > 0; }).length;
        v.appendChild(el("div", { class: "vw-acc", style: "margin:14px 0 4px" }, Object.keys(PAISES).map(function (k) {
            var n = Object.keys(M.suc).filter(function (x) { return (M.suc[x].pais || "bolivia") === k; }).length;
            return el("button", { type: "button", class: "op-btn" + (M.verPais === k ? " is-fuerte" : ""), text: PAISES[k] + " (" + n + ")", onclick: function () { M.verPais = k; M.abierta = null; M.editando = null; M.forzar = true; pintar(); } });
        }).concat([el("span", { class: "op-muted", text: ids.length ? ligadas + " de " + ids.length + " sucursales ligadas" + (M.enPuente == null ? " (sin puente a la vista no se puede saber)" : "") : "" }),
            M.puedeEditar && M.editando !== "nueva" ? el("button", { type: "button", class: "op-btn is-rojo", text: "+ Agregar sucursal", onclick: function () { M.editando = "nueva"; M.forzar = true; pintar(); } }) : null])));
        if (M.editando === "nueva") v.appendChild(formulario(null));
        if (!ids.length && M.editando !== "nueva") v.appendChild(el("p", { class: "op-muted", text: "Todavía no hay sucursales de " + PAISES[M.verPais] + " cargadas." + (M.puedeEditar ? " Agregá la primera." : "") }));
        ids.forEach(function (id) {
            var s = M.suc[id], est = L.estado(s, M.enPuente, M.pruebas[id]), abierta = M.abierta === id;
            if (M.editando === id) { v.appendChild(formulario(id)); return; }
            v.appendChild(el("section", { class: "vw-card" }, [
                el("div", { class: "vw-cab" }, [
                    el("b", { style: "font-size:1.05rem", text: s.nombre }),
                    el("span", { class: "op-chip" + (est.tono ? " is-" + est.tono : ""), text: est.texto }),
                    el("span", { class: "op-muted", text: L.destino(s) + " · pasos del técnico " + L.pasosHechos(s) + " de " + L.pasos(s).length }),
                    el("button", { type: "button", class: "op-btn", style: "margin-left:auto", text: abierta ? "Cerrar" : "Abrir", "aria-expanded": abierta ? "true" : "false", onclick: function () { M.abierta = abierta ? null : id; M.forzar = true; pintar(); } })
                ]),
                abierta ? detalle(id) : null
            ]));
        });
    }

    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP.", "bad"); return; }
        M.puedeEditar = CMFB.tieneRol("direccion");
        if (!M.puedeEditar && !CMFB.tieneRol("jefe_atc")) { msg("Las cámaras por sucursal las ve Dirección.", "warn"); return; }
        msg("Cargando…");
        ref().onSnapshot(function (d) {
            var antes = base(); M.cfg = d.exists ? d.data() : {}; M.suc = M.cfg.sucursales || {}; msg("");
            if (M.enPuente === null && !M.errorPuente || antes !== base()) leerPuente(); else pintar();
        }, function () { msg("No se pudieron leer las cámaras. Revisá tu permiso.", "bad"); });
        setInterval(function () { if (!document.hidden) leerPuente(); }, 120000);
    });
})();
