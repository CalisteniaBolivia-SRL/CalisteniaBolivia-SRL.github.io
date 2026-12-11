/* =====================================================================================================
   Documentos por sucursal (Bolivia y Paraguay, el mismo módulo; cada país con lo suyo).
   - Una tarjeta por sucursal (más «General» para lo de toda la empresa). Adentro: carpetas y subcarpetas sin límite de
     niveles, y los archivos de cada carpeta (PDF, Word, Excel, PowerPoint, fotos, texto; hasta 5 MB cada uno).
   - Entran Dirección, Administración y Legal (permisos de /centro_mando). Nada de esto va al repositorio: vive en Firestore
     (Paraguay con prefijo py_): doc_sucursal, doc_carpeta, doc_archivo + datos/{n} (el archivo partido en partes).
   La lógica sin pantalla está en documentos-logica.js.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", D = window.DocumentosLogica;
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
    var pref = window.CM_PREF || "";
    function db() { return firebase.firestore(); }
    function col(n) { return db().collection(pref + n); }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario del ERP no tiene permiso para esto en /centro_mando (Dirección, Administración o Legal). Si te lo dieron hace poco, salí y volvé a entrar." : "No se pudo: " + ((e && e.message) || e); }
    function fecha(iso) { var s = String(iso || "").slice(0, 10).split("-"); return s.length === 3 ? s[2] + "/" + s[1] + "/" + s[0] : "—"; }

    var M = { carpetas: [], archivos: [], extra: [], suc: "", carpeta: "", q: "", uid: "", nombre: "", ocupado: false };

    function cargar() {
        msg("Cargando…");
        return Promise.all([col("doc_carpeta").get(), col("doc_archivo").get(), col("doc_sucursal").get()]).then(function (r) {
            var map = function (q) { return q.docs.map(function (d) { var o = d.data(); o.key = d.id; return o; }); };
            M.carpetas = map(r[0]); M.archivos = map(r[1]); M.extra = map(r[2]);
            msg(""); pintar();
        }).catch(function (e) { msg(errTxt(e), "bad"); });
    }
    function sucursales() {
        var base = [D.GENERAL].concat((D.SEDES[PY ? "paraguay" : window.CM_PAIS === "hybrid" ? "hybrid" : "bolivia"] || [])), vistos = {};
        M.extra.forEach(function (x) { base.push(x.nombre); });
        return base.filter(function (s) { var k = D.llano(s); if (vistos[k]) return false; vistos[k] = 1; return true; });
    }

    /* ---------- vistas ---------- */
    function pintar() {
        var v = $("dc-vista"); v.textContent = "";
        v.appendChild(M.suc ? vistaCarpeta() : vistaSucursales());
    }
    function vistaSucursales() {
        var tarjetas = sucursales().map(function (s) {
            var n = D.cuenta(M.archivos, s);
            return el("button", { type: "button", class: "dc-suc", onclick: function () { M.suc = s; M.carpeta = ""; M.q = ""; pintar(); window.scrollTo(0, 0); } }, [
                el("span", { class: "dc-ico", text: "🗂" }), el("b", { text: s }), el("small", { text: n ? n + (n === 1 ? " documento" : " documentos") : "Sin documentos" })]);
        });
        tarjetas.push(el("button", { type: "button", class: "dc-suc dc-mas", onclick: agregarSucursal }, [el("span", { class: "dc-ico", text: "＋" }), el("b", { text: "Agregar sucursal" })]));
        return el("section", { class: "op-card" }, [el("h2", { text: "Elegí la sucursal" }), el("div", { class: "dc-grid" }, tarjetas)]);
    }
    function agregarSucursal() {
        var n = D.nombreCarpeta(window.prompt("Nombre de la sucursal nueva:"));
        if (!n) return;
        if (sucursales().some(function (s) { return D.llano(s) === D.llano(n); })) { msg("Esa sucursal ya está en la lista.", "bad"); return; }
        col("doc_sucursal").doc(D.idSucursal(n)).set({ nombre: n, creado_por: M.uid }).then(cargar).catch(function (e) { msg(errTxt(e), "bad"); });
    }
    function vistaCarpeta() {
        var camino = D.ruta(M.carpetas, M.carpeta), q = M.q.trim();
        var migas = [el("button", { type: "button", class: "dc-miga", text: "Documentos", onclick: function () { M.suc = ""; M.carpeta = ""; M.q = ""; pintar(); } }),
            el("button", { type: "button", class: "dc-miga", text: M.suc, onclick: function () { M.carpeta = ""; M.q = ""; pintar(); } })];
        camino.forEach(function (c) { migas.push(el("button", { type: "button", class: "dc-miga", text: c.nombre, onclick: function () { M.carpeta = c.key; M.q = ""; pintar(); } })); });
        var sep = []; migas.forEach(function (m, i) { if (i) sep.push(el("span", { class: "dc-sep", text: "›" })); sep.push(m); });
        var buscador = el("input", { type: "search", class: "dc-buscar", placeholder: "Buscar un documento de " + M.suc, value: M.q, "aria-label": "Buscar documentos" });
        buscador.addEventListener("input", function () { M.q = buscador.value; pintarLista(); });
        var inputArch = el("input", { type: "file", multiple: true, hidden: true, accept: ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.jpg,.jpeg,.png" });
        inputArch.addEventListener("change", function () { subir(inputArch.files); inputArch.value = ""; });
        var cont = el("section", { class: "op-card" }, [
            el("div", { class: "dc-migas" }, sep),
            el("div", { class: "op-acc" }, [
                el("button", { type: "button", class: "op-btn is-fuerte", text: "＋ Nueva carpeta", onclick: nuevaCarpeta }),
                el("button", { type: "button", class: "op-btn", text: "⬆ Subir documentos", onclick: function () { inputArch.click(); } }), inputArch, buscador]),
            el("div", { id: "dc-lista" })]);
        setTimeout(pintarLista, 0);
        return cont;
    }
    function pintarLista() {
        var box = $("dc-lista"); if (!box) return; box.textContent = "";
        var q = M.q.trim(), filas = [];
        if (q) {
            D.buscar(M.archivos, M.suc, q).forEach(function (a) { filas.push(filaArchivo(a, true)); });
            if (!filas.length) { box.appendChild(el("p", { class: "op-muted", text: "No hay documentos con ese nombre en " + M.suc + "." })); return; }
        } else {
            D.hijas(M.carpetas, M.suc, M.carpeta).forEach(function (c) { filas.push(filaCarpeta(c)); });
            D.archivosDe(M.archivos, M.suc, M.carpeta).forEach(function (a) { filas.push(filaArchivo(a)); });
            if (!filas.length) { box.appendChild(el("p", { class: "op-muted", text: "Esta carpeta está vacía. Creá una subcarpeta o subí documentos." })); return; }
        }
        box.appendChild(el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, ["Nombre", "Tipo", "Tamaño", "Subido", "Quién", ""].map(function (t) { return el("th", { text: t }); }))]), el("tbody", {}, filas)]));
    }
    function filaCarpeta(c) {
        var vac = D.vacia(M.carpetas, M.archivos, c.key);
        var acc = [el("button", { type: "button", class: "op-btn", text: "Renombrar", onclick: function () { renombrar(c); } })];
        acc.push(el("button", { type: "button", class: "op-btn", text: "Borrar", disabled: !vac, title: vac ? "" : "Para borrarla, primero vaciala", onclick: function () { borrarCarpeta(c); } }));
        return el("tr", { class: "dc-carp" }, [
            el("td", {}, [el("button", { type: "button", class: "dc-abrir", onclick: function () { M.carpeta = c.key; M.q = ""; pintar(); } }, ["📁 ", c.nombre])]),
            el("td", { text: "Carpeta" }), el("td", { text: "—" }), el("td", { text: fecha(c.creado) }), el("td", { text: c.nombre_por || "" }), el("td", { class: "dc-acc" }, acc)]);
    }
    function filaArchivo(a, conCarpeta) {
        var ruta = conCarpeta && a.carpeta ? D.ruta(M.carpetas, a.carpeta).map(function (c) { return c.nombre; }).join(" / ") : "";
        return el("tr", {}, [
            el("td", {}, ["📄 " + a.nombre, ruta ? el("small", { class: "dc-ruta", text: "  en " + ruta }) : null]),
            el("td", { text: D.TIPOS[a.tipo] || "Archivo" }), el("td", { text: D.tamano(a.tamano) }), el("td", { text: fecha(a.fecha) }), el("td", { text: a.nombre_por || "" }),
            el("td", { class: "dc-acc" }, [
                el("button", { type: "button", class: "op-btn", text: "Abrir", onclick: function (ev) { abrir(a, ev.target, false); } }),
                el("button", { type: "button", class: "op-btn", text: "Descargar", onclick: function (ev) { abrir(a, ev.target, true); } }),
                el("button", { type: "button", class: "op-btn", text: "Borrar", onclick: function (ev) { borrarArchivo(a, ev.target); } })])]);
    }

    /* ---------- carpetas ---------- */
    function nuevaCarpeta() {
        var n = D.nombreCarpeta(window.prompt("Nombre de la carpeta nueva:"));
        if (!n) return;
        if (D.hijas(M.carpetas, M.suc, M.carpeta).some(function (c) { return D.llano(c.nombre) === D.llano(n); })) { msg("Ya hay una carpeta con ese nombre acá.", "bad"); return; }
        col("doc_carpeta").add({ sucursal: M.suc, padre: M.carpeta, nombre: n, creado: new Date().toISOString(), creado_por: M.uid, nombre_por: M.nombre.slice(0, 80) })
            .then(cargar).catch(function (e) { msg(errTxt(e), "bad"); });
    }
    function renombrar(c) {
        var n = D.nombreCarpeta(window.prompt("Nuevo nombre de la carpeta:", c.nombre));
        if (!n || n === c.nombre) return;
        col("doc_carpeta").doc(c.key).set({ sucursal: c.sucursal, padre: c.padre || "", nombre: n, creado: c.creado || new Date().toISOString(), creado_por: M.uid, nombre_por: c.nombre_por || M.nombre.slice(0, 80) })
            .then(cargar).catch(function (e) { msg(errTxt(e), "bad"); });
    }
    function borrarCarpeta(c) {
        if (!D.vacia(M.carpetas, M.archivos, c.key)) { msg("Para borrar la carpeta primero vaciala.", "bad"); return; }
        if (!window.confirm("¿Borrar la carpeta «" + c.nombre + "»?")) return;
        col("doc_carpeta").doc(c.key).delete().then(cargar).catch(function (e) { msg(errTxt(e), "bad"); });
    }

    /* ---------- archivos (partidos en partes dentro de Firestore) ---------- */
    function leerBase64(archivo) {
        return new Promise(function (ok, mal) {
            var fr = new FileReader();
            fr.onload = function () { var s = String(fr.result || ""); ok(s.slice(s.indexOf(",") + 1)); };
            fr.onerror = function () { mal(new Error("No se pudo leer el archivo.")); };
            fr.readAsDataURL(archivo);
        });
    }
    function subirUno(f) {
        return leerBase64(f).then(function (b64) {
            var partes = D.partir(b64), ref = col("doc_archivo").doc();
            return ref.set({ sucursal: M.suc, carpeta: M.carpeta, nombre: String(f.name || "documento").slice(0, 140), tipo: f.type, tamano: f.size, partes: partes.length,
                fecha: new Date().toISOString(), subido_por: M.uid, nombre_por: M.nombre.slice(0, 80) })
                .then(function () { return partes.reduce(function (p, datos, i) { return p.then(function () { return ref.collection("datos").doc(String(i)).set({ i: i, datos: datos }); }); }, Promise.resolve()); })
                .catch(function (e) { return ref.delete().catch(function () {}).then(function () { throw e; }); });
        });
    }
    function subir(lista) {
        var fs = Array.prototype.slice.call(lista || []); if (!fs.length || M.ocupado) return;
        var malos = fs.map(D.archivoValido).filter(Boolean);
        if (malos.length) { msg(malos[0], "bad"); return; }
        M.ocupado = true; var i = 0;
        (function sig() {
            if (i >= fs.length) { M.ocupado = false; msg("Listo: " + fs.length + (fs.length === 1 ? " documento guardado." : " documentos guardados."), "ok"); return cargar().then(function () { msg("Listo: " + fs.length + (fs.length === 1 ? " documento guardado." : " documentos guardados."), "ok"); }); }
            msg("Subiendo " + (i + 1) + " de " + fs.length + ": " + fs[i].name + "…");
            return subirUno(fs[i++]).then(sig);
        })().catch(function (e) { M.ocupado = false; msg(errTxt(e), "bad"); cargar(); });
    }
    function abrir(a, btn, descargar) {
        var antes = btn.textContent; btn.disabled = true; btn.textContent = "Abriendo…";
        col("doc_archivo").doc(a.key).collection("datos").get().then(function (r) {
            var partes = r.docs.map(function (d) { return d.data(); }).sort(function (x, y) { return x.i - y.i; });
            if (!partes.length) throw new Error("Este documento no tiene el archivo guardado.");
            var bin = atob(partes.map(function (p) { return p.datos; }).join("")), bytes = new Uint8Array(bin.length);
            for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            var url = URL.createObjectURL(new Blob([bytes], { type: a.tipo || "application/octet-stream" }));
            var l = el("a", { href: url, target: "_blank", rel: "noopener" });
            if (descargar || !/pdf|image|text\/plain/.test(a.tipo || "")) l.setAttribute("download", a.nombre || "documento");
            document.body.appendChild(l); l.click(); l.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        }).catch(function (e) { msg(errTxt(e), "bad"); }).then(function () { btn.disabled = false; btn.textContent = antes; });
    }
    function borrarArchivo(a, btn) {
        if (!window.confirm("¿Borrar «" + a.nombre + "»? No se puede deshacer.")) return;
        btn.disabled = true;
        var ref = col("doc_archivo").doc(a.key);
        ref.collection("datos").get().then(function (r) { return Promise.all(r.docs.map(function (d) { return d.ref.delete(); })); })
            .then(function () { return ref.delete(); }).then(cargar).catch(function (e) { btn.disabled = false; msg(errTxt(e), "bad"); });
    }

    /* ---------- arranque ---------- */
    $("op-eyebrow").textContent = (window.CM_PAIS === "hybrid" ? "Hybrid" : "Calistenia Company · " + (PY ? "Paraguay" : "Bolivia")) + " · Documentos";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    (window.CMFB ? CMFB.listo : Promise.resolve()).then(function () {
        if (!window.CMFB || !CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP para usar este módulo.", "bad"); return; }
        if (!["direccion", "administracion", "legal"].some(function (t) { return CMFB.tieneRolPais(t); })) { msg("Este módulo es de Dirección, Administración y Legal" + (PY ? " de Paraguay" : "") + ". Tu usuario del ERP no tiene ese permiso en /centro_mando.", "bad"); return; }
        M.uid = CMFB.usuarioKey(); M.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        cargar();
    });
})();
