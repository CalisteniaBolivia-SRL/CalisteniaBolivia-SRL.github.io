/* =====================================================================================================
   Memos de Recursos Humanos · pantalla. Bolivia y Paraguay (?pais=paraguay), el mismo módulo; cada país con lo
   suyo en la base (rh_memo / py_rh_memo). El personal es el mismo del «Diamante del equipo» (car_persona).
   - «Personal»: la lista de trabajadores con lo que tiene cada uno; un botón para hacerle un memo y otro para su file.
   - «Historial»: todos los memos, con filtros y la descarga de respaldo.
   - «File»: todo lo de una persona (memos + lo del Diamante), para imprimir o guardar.
   - «Mis memos»: cada trabajador ve los suyos con su usuario del ERP y confirma que los recibió.
   Los memos no se editan ni se borran: son el respaldo.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", PAIS = PY ? "paraguay" : "bolivia", L = window.MEMOS;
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
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); if (t && tono) m.scrollIntoView({ block: "nearest" }); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario del ERP no tiene permiso para esto en /centro_mando" + (PY ? " de Paraguay" : "") + "." : (e && e.message) || String(e); }
    function db() { return firebase.firestore(); }
    function col(n) { return db().collection((PY ? "py_" : "") + n); }
    function ahora() { return new Date().toISOString(); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: PY ? "America/Asuncion" : "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    function fecha(iso) { var d = new Date(String(iso).slice(0, 10) + "T12:00:00"); return isNaN(d) ? "" : d.toLocaleDateString(PY ? "es-PY" : "es-BO", { day: "numeric", month: "short", year: "numeric" }); }
    function norm(t) { return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
    function chip(t, tono) { return el("span", { class: "op-chip" + (tono ? " is-" + tono : ""), text: t }); }
    function campo(t, c) { return el("label", { class: "op-campo" }, [t, c]); }

    var M = { yo: "", nombre: "", puede: false, direccion: false, vista: "personal", personas: [], memos: [], eventos: [], sel: null, abierto: "", f: { q: "", suc: "", tipo: "", est: "" } };
    function memosDe(id) { return M.memos.filter(function (m) { return m.persona === id; }).sort(function (a, b) { return String(b.fecha_memo).localeCompare(String(a.fecha_memo)) || String(b.creado_iso || "").localeCompare(String(a.creado_iso || "")); }); }
    function persona(id) { return M.personas.filter(function (p) { return p.id === id; })[0] || null; }
    function sucursales() { var s = {}; M.personas.forEach(function (p) { if (p.sucursal) s[p.sucursal] = 1; }); return Object.keys(s).sort(); }

    /* ---------- datos ---------- */
    function fila(d) { return Object.assign({ id: d.id }, d.data()); }
    function cargar() {
        if (!M.puede) return col("rh_memo").where("uid", "==", M.yo).get().then(function (s) { M.memos = s.docs.map(fila); });
        return Promise.all([col("car_persona").get(), col("rh_memo").get(), col("car_evento").get().catch(function () { return { docs: [] }; })]).then(function (r) {
            M.personas = r[0].docs.map(fila).sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });
            M.memos = r[1].docs.map(fila); M.eventos = r[2].docs.map(fila);
            /* si a la persona le vincularon su usuario del ERP después, sus memos pasan a verse en «Mis memos» */
            M.memos.forEach(function (m) { var p = persona(m.persona); if (p && (p.uid || "") !== (m.uid || "")) { var u = p.uid || ""; col("rh_memo").doc(m.id).update({ uid: u }).then(function () { m.uid = u; }, function () {}); } });
        });
    }

    /* ---------- salidas: imprimir, descargar, WhatsApp ---------- */
    function imprimir(texto, titulo) {
        var w = window.open("", "_blank"); if (!w) { msg("El navegador bloqueó la ventana: permití ventanas emergentes para imprimir.", "warn"); return; }
        w.document.write("<!doctype html><meta charset='utf-8'><title></title><pre style='white-space:pre-wrap;font:14px/1.6 Arial,sans-serif;margin:40px'></pre>");
        w.document.title = titulo || "Memo"; w.document.querySelector("pre").textContent = texto; w.document.close(); w.focus(); w.print();
    }
    function bajar(nombre, contenido, tipo) {
        var a = el("a", { href: URL.createObjectURL(new Blob([contenido], { type: tipo })), download: nombre }); document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    }
    /* El candado del centro de mando: los listados en Excel los baja solo Dirección. El PDF del file lo baja también RRHH. */
    function excel() { return typeof window.CM_PUEDE_EXPORTAR === "function" && window.CM_PUEDE_EXPORTAR(); }
    function respaldo(memos, h) {
        var por = {}, orden = [];
        memos.forEach(function (m) { if (!por[m.persona]) { por[m.persona] = []; orden.push(m.persona); } por[m.persona].push(m); });
        return orden.map(function (id) { var p = persona(id) || { nombre: por[id][0].persona_nombre, cargo: por[id][0].cargo, sucursal: por[id][0].sucursal }; return L.fileTexto(p, por[id], [], PAIS, h); }).join("\n\n\n");
    }
    function copiar(t) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { msg("Texto copiado.", "ok"); }, function () { window.prompt("Copiá el texto:", t); }); }
    function enlaceMio() { return location.origin + location.pathname + (PY ? "?pais=paraguay" : "") + "#mio"; }
    function archivoDe(p) { return norm(p.nombre).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "trabajador"; }
    function eventosDe(id) { return M.eventos.filter(function (e) { return e.persona === id; }).map(function (e) { return Object.assign({}, e, { tipo_nombre: (window.CARRERA && CARRERA.TIPOS && CARRERA.TIPOS[e.tipo]) || e.tipo }); }); }
    function achicar(archivo) {
        return new Promise(function (ok, mal) {
            if (!archivo || !/^image\//.test(archivo.type)) { mal(new Error("Elegí una foto (JPG o PNG).")); return; }
            var u = URL.createObjectURL(archivo), img = new Image();
            img.onerror = function () { URL.revokeObjectURL(u); mal(new Error("No se pudo leer la foto.")); };
            img.onload = function () {
                URL.revokeObjectURL(u);
                var lado = 1600, cal = 0.82, out = "";
                for (var n = 0; n < 8; n++) {
                    var f = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
                    c.width = Math.max(1, Math.round(img.naturalWidth * f)); c.height = Math.max(1, Math.round(img.naturalHeight * f));
                    var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
                    out = c.toDataURL("image/jpeg", cal);
                    if (out.length <= 880000) { ok(out); return; }
                    if (cal > 0.6) cal -= 0.08; else lado = Math.round(lado * 0.82);
                }
                mal(new Error("La foto es demasiado pesada. Probá con una más liviana."));
            };
            img.src = u;
        });
    }

    /* ---------- pestañas ---------- */
    function tabs() {
        var t = $("mm-tabs"); t.textContent = "";
        if (!M.puede) return;
        var pend = M.memos.filter(function (m) { return !m.anulado && !L.recibido(m) && m.entrega !== "se_nego"; }).length;
        [["personal", "Personal", 0], ["historial", "Historial de memos", pend]].forEach(function (x) {
            var b = el("button", { type: "button", role: "tab", class: (M.vista === x[0] || (x[0] === "personal" && (M.vista === "file" || M.vista === "nuevo"))) ? "is-on" : "", text: x[1], onclick: function () { M.vista = x[0]; M.sel = null; msg(""); pintar(); } });
            if (x[2]) b.appendChild(el("b", { text: String(x[2]) })); t.appendChild(b);
        });
    }
    function pintar() {
        tabs(); var v = $("mm-vista"); v.textContent = "";
        v.appendChild(({ personal: vistaPersonal, historial: vistaHistorial, file: vistaFile, nuevo: vistaNuevo, mio: vistaMio }[M.vista] || vistaPersonal)());
    }
    function kpi(t, n, s, tono) { return el("div", { class: "op-kpi" + (tono ? " is-" + tono : "") }, [el("span", { text: t }), el("b", { text: n }), el("small", { text: s || "" })]); }

    /* ---------- Personal ---------- */
    function vistaPersonal() {
        var w = el("div", { class: "mm-wrap" }), h = hoy(), mes = h.slice(0, 7), vivos = M.memos.filter(function (m) { return !m.anulado; });
        var act = M.personas.filter(function (p) { return p.activo !== false; });
        w.appendChild(el("div", { class: "op-kpis" }, [kpi("Personal", String(act.length), "en la base"), kpi("Memos este mes", String(vivos.filter(function (m) { return String(m.fecha_memo).slice(0, 7) === mes; }).length), ""),
            kpi("Sin recibir", String(vivos.filter(function (m) { return !L.recibido(m) && m.entrega !== "se_nego"; }).length), "falta la firma o el recibido", "warn"),
            kpi("Faltas graves", String(vivos.filter(function (m) { return m.tipo === "grave" && String(m.fecha_memo) >= h.slice(0, 4) + "-01-01"; }).length), "en el año", "bad")]));
        var q = el("input", { type: "search", placeholder: "Buscar por nombre o cargo", value: M.f.q, autocomplete: "off" });
        var suc = el("select", {}, [el("option", { value: "", text: "Todas las sucursales" })].concat(sucursales().map(function (s) { return el("option", { value: s, text: s, selected: M.f.suc === s }); })));
        var cuerpo = el("div", {});
        function lista() {
            cuerpo.textContent = "";
            var n = norm(M.f.q), l = act.filter(function (p) { return (!M.f.suc || p.sucursal === M.f.suc) && (!n || norm(p.nombre + " " + (p.cargo || "")).indexOf(n) >= 0); });
            if (!act.length) { cuerpo.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay personal cargado. Agregá al primero acá abajo." })); return; }
            if (!l.length) { cuerpo.appendChild(el("p", { class: "op-vacio", text: "Nadie coincide con la búsqueda." })); return; }
            cuerpo.appendChild(el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla mm-tabla" }, [
                el("thead", {}, [el("tr", {}, ["Trabajador", "Sucursal", "Memos", "Último", ""].map(function (t) { return el("th", { text: t }); }))]),
                el("tbody", {}, l.map(function (p) {
                    var r = L.resumen(memosDe(p.id), h);
                    var chips = r.total ? [r.reflexion ? chip("Reflexión " + r.reflexion) : null, r.atencion ? chip("Atención " + r.atencion, "warn") : null, r.grave ? chip("Grave " + r.grave, "bad") : null] : [el("span", { class: "op-muted", text: "Sin memos" })];
                    return el("tr", {}, [el("td", {}, [el("b", { text: p.nombre }), el("span", { class: "rc-sub", text: p.cargo || "" })]), el("td", { text: p.sucursal || "" }),
                        el("td", {}, [el("div", { class: "mm-chips" }, chips)]), el("td", { text: r.ultimo ? fecha(r.ultimo) : "" }),
                        el("td", {}, [el("div", { class: "op-acc mm-acc" }, [el("button", { type: "button", class: "op-btn is-fuerte", text: "Hacer memo", onclick: function () { M.sel = p.id; M.vista = "nuevo"; msg(""); pintar(); } }),
                            el("button", { type: "button", class: "op-btn", text: "Ver file", onclick: function () { M.sel = p.id; M.vista = "file"; M.abierto = ""; msg(""); pintar(); } })])])]);
                }))])]));
        }
        q.addEventListener("input", function () { M.f.q = q.value; lista(); }); suc.addEventListener("change", function () { M.f.suc = suc.value; lista(); });
        lista();
        w.appendChild(el("section", { class: "op-card" }, [el("div", { class: "cr-form mm-filtros" }, [campo("Buscar", q), campo("Sucursal", suc)]), cuerpo]));
        /* alta rápida: el mismo personal del Diamante del equipo */
        var nom = el("input", { maxlength: "120", placeholder: "Nombre completo", autocomplete: "off" }), cargo = el("input", { maxlength: "80", placeholder: "Entrenador, ATC, cajero…", autocomplete: "off" }), s2 = el("input", { maxlength: "80", placeholder: "Sucursal", autocomplete: "off", list: "mm-suc" });
        var add = el("button", { type: "submit", class: "op-btn", text: "Agregar" });
        var f = el("form", { class: "cr-form" }, [campo("Nombre", nom), campo("Cargo", cargo), campo("Sucursal", s2), el("datalist", { id: "mm-suc" }, sucursales().map(function (s) { return el("option", { value: s }); })), el("div", { class: "op-acc is-todo" }, [add])]);
        f.addEventListener("submit", function (e) {
            e.preventDefault(); var n = nom.value.trim(); if (n.length < 3) { msg("Falta el nombre.", "warn"); return; }
            if (M.personas.some(function (p) { return p.activo !== false && norm(p.nombre) === norm(n); })) { msg(n + " ya está en la lista.", "warn"); return; }
            add.disabled = true;
            var doc = { nombre: n, cargo: cargo.value.trim(), sucursal: s2.value.trim(), uid: "", key_entrenador: "", nivel: "base", nivel_desde: hoy(), activo: true, por: M.yo, fecha_on: ahora() };
            col("car_persona").add(doc).then(function (ref) {
                M.personas.push(Object.assign({ id: ref.id }, doc)); M.personas.sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });
                return col("car_evento").add({ persona: ref.id, uid: "", fecha: hoy(), tipo: "alta", detalle: "Entra a la base del diamante" + (doc.cargo ? " como " + doc.cargo : ""), por: M.yo, por_nombre: M.nombre, fecha_on: ahora() }).catch(function () {});
            }).then(function () { msg(n + " quedó en la lista.", "ok"); pintar(); }, function (er) { msg(errTxt(er), "bad"); add.disabled = false; });
        });
        w.appendChild(el("details", { class: "op-card mm-alta" }, [el("summary", { text: "Agregar a un trabajador que no está en la lista" }),
            el("p", { class: "op-muted", text: "Es la misma lista del «Diamante del equipo»: lo que se agrega acá aparece allá, y al revés. Las bajas y el usuario del ERP de cada persona se manejan en el Diamante → Configurar." }), f]));
        return w;
    }

    /* ---------- Nuevo memo ---------- */
    function vistaNuevo() {
        var p = persona(M.sel), w = el("div", { class: "mm-wrap" }); if (!p) { M.vista = "personal"; return vistaPersonal(); }
        var prev = memosDe(p.id), h = hoy(), sug = L.sugerido(prev, h), r = L.resumen(prev, h), tipoSel = sug;
        var previosVivos = prev.filter(function (m) { return !m.anulado && L.resumen([m], h).recientes; });
        var motivo = el("select", {}, [el("option", { value: "", text: "Elegí el motivo" })].concat(L.MOTIVOS.map(function (m) { return el("option", { value: m, text: m }); })));
        var otro = el("input", { maxlength: "120", placeholder: "Escribí el motivo", autocomplete: "off", hidden: true });
        var fh = el("input", { type: "date", value: h, max: h }), hechos = el("textarea", { rows: "4", maxlength: "3000", placeholder: "Ej.: Llegó 40 minutos tarde al turno de las 7:00 en la sucursal Norte, sin avisar. La clase empezó sin entrenador." });
        var comp = el("textarea", { rows: "3", maxlength: "2000", placeholder: "Ej.: Llegar 10 minutos antes de cada turno y avisar al supervisor con una hora de anticipación si surge algo." });
        var tel = el("input", { type: "tel", maxlength: "30", value: p.telefono || "", placeholder: PY ? "0981 123 456" : "7 123 4567", autocomplete: "off" });
        var vista = el("pre", { class: "mm-carta" }), aviso = el("p", { class: "op-msg", role: "status" });
        var tipos = el("div", { class: "mm-tipos", role: "radiogroup", "aria-label": "Tipo de memo" });
        function datos() {
            return { pais: PAIS, persona: p.id, tipo: tipoSel, nombre: p.nombre, cargo: p.cargo || "", sucursal: p.sucursal || "", por_nombre: M.nombre, motivo: motivo.value === "Otro" ? otro.value.trim() : motivo.value,
                fecha_memo: h, fecha_hecho: fh.value, hechos: hechos.value.trim(), compromiso: comp.value.trim(), previos: tipoSel === "reflexion" ? [] : previosVivos.slice(0, 4), hoy: h };
        }
        function refrescar() {
            tipos.textContent = "";
            L.TIPOS.forEach(function (t) {
                tipos.appendChild(el("button", { type: "button", role: "radio", "aria-checked": tipoSel === t.id ? "true" : "false", class: "mm-tipo" + (tipoSel === t.id ? " is-on" : "") + (t.tono ? " is-" + t.tono : ""), onclick: function () { tipoSel = t.id; refrescar(); } },
                    [el("b", { text: t.nombre }), el("span", { text: t.ayuda }), sug === t.id ? el("em", { text: "Es el que corresponde por su historial" }) : null]));
            });
            aviso.textContent = ""; aviso.className = "op-msg";
            var d = datos(); vista.textContent = L.carta(Object.assign({}, d, { motivo: d.motivo || "…", hechos: d.hechos || "…", compromiso: d.compromiso || "…" }));
        }
        [fh, hechos, comp, otro].forEach(function (x) { x.addEventListener("input", refrescar); });
        motivo.addEventListener("change", function () { otro.hidden = motivo.value !== "Otro"; refrescar(); });
        var guardar = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar el memo", onclick: function () {
            var d = datos(), errs = L.validar(d); if (errs.length) { aviso.textContent = errs[0]; aviso.className = "op-msg is-warn"; return; }
            guardar.disabled = true; aviso.textContent = "Guardando…"; aviso.className = "op-msg";
            var doc = { persona: p.id, persona_nombre: p.nombre, cargo: d.cargo, sucursal: d.sucursal, uid: p.uid || "", tipo: d.tipo, motivo: d.motivo, fecha_hecho: d.fecha_hecho, hechos: d.hechos, compromiso: d.compromiso,
                texto: L.carta(d), fecha_memo: h, por: M.yo, por_nombre: M.nombre, creado: firebase.firestore.FieldValue.serverTimestamp(), creado_iso: ahora(), entrega: "pendiente", anulado: false };
            var t = tel.value.trim(), ref = col("rh_memo").doc();
            ref.set(doc).then(function () {
                M.memos.push(Object.assign({ id: ref.id }, doc));
                if (t !== (p.telefono || "")) return col("car_persona").doc(p.id).update({ telefono: t, fecha_mod: ahora() }).then(function () { p.telefono = t; }, function () {});
            }).then(function () { M.vista = "file"; M.abierto = ref.id; msg("Memo guardado en el file de " + p.nombre + ". Ahora entregáselo: por WhatsApp o impreso para que lo firme.", "ok"); pintar(); },
                function (er) { aviso.textContent = errTxt(er); aviso.className = "op-msg is-bad"; guardar.disabled = false; });
        } });
        refrescar();
        w.appendChild(el("section", { class: "op-card" }, [
            el("div", { class: "rc-cab" }, [el("h2", { text: "Memo para " + p.nombre }), el("button", { type: "button", class: "op-link", text: "← Volver a la lista", onclick: function () { M.vista = "personal"; pintar(); } })]),
            el("p", { class: "op-muted", text: (p.cargo || "Sin cargo") + (p.sucursal ? " · " + p.sucursal : "") + " · " + (r.total ? "Tiene " + r.total + " memo" + (r.total > 1 ? "s" : "") + " en su file (" + r.recientes + " en los últimos 6 meses)." : "No tiene memos en su file.") }),
            el("p", { class: "mm-guia", text: "Primero se habla con la persona, de frente y sin maltratar: qué pasó, por qué no puede repetirse y qué se espera. Después se deja por escrito acá." }),
            tipos,
            el("div", { class: "cr-form" }, [campo("Motivo", motivo), campo("Cuál", otro), campo("Fecha del hecho", fh), campo("WhatsApp del trabajador", tel)]),
            campo("Qué pasó (con hora y lugar si se puede)", hechos), campo("Qué se le pide de ahora en adelante", comp),
            el("h3", { class: "mm-h3", text: "Así queda el memo" }), vista, aviso, el("div", { class: "op-acc" }, [guardar])
        ]));
        otro.parentNode.hidden = true; motivo.addEventListener("change", function () { otro.parentNode.hidden = motivo.value !== "Otro"; });
        return w;
    }

    /* ---------- un memo, con sus acciones ---------- */
    function tarjetaMemo(m, p, abierto) {
        var t = L.tipo(m.tipo), e = L.estado(m);
        var cab = el("button", { type: "button", class: "mm-memo-cab", "aria-expanded": abierto ? "true" : "false", onclick: function () { M.abierto = abierto ? "" : m.id; pintar(); } },
            [el("span", { class: "mm-fecha", text: fecha(m.fecha_memo) }), chip(t.corto, t.tono), el("b", { text: m.motivo || "" }), chip(e.texto, e.tono), M.vista === "historial" ? el("span", { class: "op-muted", text: m.persona_nombre + (m.sucursal ? " · " + m.sucursal : "") }) : null]);
        var caja = el("article", { class: "mm-memo" + (m.anulado ? " is-anulado" : "") }, [cab]);
        if (!abierto) return caja;
        var cuerpo = el("div", { class: "mm-memo-cuerpo" }, [el("pre", { class: "mm-carta", text: m.texto || "" })]);
        if (m.descargo) cuerpo.appendChild(el("div", { class: "rc-bloque" }, [el("h3", { text: "Descargo del trabajador" }), el("p", { text: m.descargo })]));
        if (m.acuse_fecha) cuerpo.appendChild(el("p", { class: "op-msg is-ok", text: "Lo recibió con su usuario del ERP el " + m.acuse_fecha + "." }));
        if (m.entrega_nota || m.entrega_fecha) cuerpo.appendChild(el("p", { class: "op-muted", text: (L.ENTREGAS[m.entrega] || "") + (m.entrega_fecha ? " · registrado el " + fecha(m.entrega_fecha) : "") + (m.entrega_nota ? " · " + m.entrega_nota : "") }));
        if (m.anulado) cuerpo.appendChild(el("p", { class: "op-msg is-warn", text: "Anulado por Dirección: " + (m.anulado_motivo || "") }));
        var tel = L.telefonoWa(p && p.telefono, PAIS), acc = el("div", { class: "op-acc" });
        if (!m.anulado) acc.appendChild(el("a", { class: "op-btn is-fuerte", target: "_blank", rel: "noopener", href: "https://wa.me/" + tel + "?text=" + encodeURIComponent(L.mensajeWa(m, enlaceMio())), text: tel ? "Enviar por WhatsApp" : "Enviar por WhatsApp (elegir contacto)" }));
        acc.appendChild(el("button", { type: "button", class: "op-btn", text: "Imprimir para firmar", onclick: function () { imprimir(m.texto, "Memo · " + m.persona_nombre); } }));
        acc.appendChild(el("button", { type: "button", class: "op-btn", text: "Copiar el texto", onclick: function () { copiar(m.texto); } }));
        if (m.foto) acc.appendChild(el("button", { type: "button", class: "op-btn", text: "Ver la foto firmada", onclick: function () {
            col("rh_memo").doc(m.id).collection("foto").doc("0").get().then(function (d) { if (!d.exists) { msg("No se encontró la foto.", "warn"); return; } var w = window.open("", "_blank"); if (w) { w.document.write("<title>Memo firmado</title><img style='max-width:100%'>"); w.document.querySelector("img").src = d.data().datos; w.document.close(); } }, function (er) { msg(errTxt(er), "bad"); });
        } }));
        cuerpo.appendChild(acc);
        if (!m.anulado) {
            var sel = el("select", {}, Object.keys(L.ENTREGAS).map(function (k) { return el("option", { value: k, text: L.ENTREGAS[k], selected: (m.entrega || "pendiente") === k }); }));
            var nota = el("input", { maxlength: "600", value: m.entrega_nota || "", placeholder: "Ej.: firmó en la sucursal Norte; o: no quiso firmar, testigo Juan Pérez", autocomplete: "off" });
            var foto = el("input", { type: "file", accept: "image/*" });
            var g = el("button", { type: "button", class: "op-btn", text: "Guardar la entrega", onclick: function () {
                g.disabled = true;
                var cambio = { entrega: sel.value, entrega_nota: nota.value.trim(), entrega_fecha: hoy(), entrega_por: M.yo }, ref = col("rh_memo").doc(m.id);
                var sube = foto.files && foto.files[0] ? achicar(foto.files[0]).then(function (datos) { return ref.collection("foto").doc("0").set({ datos: datos, por: M.yo, fecha: ahora() }).then(function () { cambio.foto = true; }); }) : Promise.resolve();
                sube.then(function () { return ref.update(cambio); }).then(function () { Object.assign(m, cambio); msg("Entrega guardada.", "ok"); pintar(); }, function (er) { msg(errTxt(er), "bad"); g.disabled = false; });
            } });
            cuerpo.appendChild(el("div", { class: "mm-entrega" }, [el("h3", { class: "mm-h3", text: "Cómo se entregó" }),
                el("div", { class: "cr-form" }, [campo("Estado", sel), campo("Nota (quién, dónde, testigo)", nota), campo("Foto del memo firmado", foto)]), el("div", { class: "op-acc" }, [g]),
                el("p", { class: "op-muted", text: "El respaldo más fuerte es el memo impreso y firmado: sacale una foto y subila acá. Si no quiere firmar, anotá el nombre de un testigo." })]));
            if (M.direccion) cuerpo.appendChild(el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-link", text: "Anular este memo (solo Dirección)", onclick: function () {
                var mot = prompt("¿Por qué se anula? Queda guardado en el file."); if (mot == null) return; mot = mot.trim(); if (mot.length < 5) { msg("Escribí el motivo de la anulación.", "warn"); return; }
                var c = { anulado: true, anulado_motivo: mot.slice(0, 600), anulado_por: M.yo };
                col("rh_memo").doc(m.id).update(c).then(function () { Object.assign(m, c); msg("Memo anulado. Sigue en el file, marcado como anulado.", "ok"); pintar(); }, function (er) { msg(errTxt(er), "bad"); });
            } })]));
        }
        caja.appendChild(cuerpo); return caja;
    }

    /* ---------- File de una persona ---------- */
    function vistaFile() {
        var p = persona(M.sel), w = el("div", { class: "mm-wrap" }); if (!p) { M.vista = "personal"; return vistaPersonal(); }
        var ms = memosDe(p.id), h = hoy(), r = L.resumen(ms, h), evs = eventosDe(p.id);
        w.appendChild(el("section", { class: "op-card" }, [
            el("div", { class: "rc-cab" }, [el("h2", { text: "File de " + p.nombre }), el("button", { type: "button", class: "op-link", text: "← Volver a la lista", onclick: function () { M.vista = "personal"; pintar(); } })]),
            el("p", { class: "op-muted", text: (p.cargo || "Sin cargo") + (p.sucursal ? " · " + p.sucursal : "") + (p.telefono ? " · " + p.telefono : "") + (p.uid ? " · con usuario del ERP (puede confirmar que recibió)" : " · sin usuario del ERP vinculado") }),
            el("div", { class: "op-kpis" }, [kpi("Memos", String(r.total), r.recientes + " en 6 meses"), kpi("Reflexión", String(r.reflexion), ""), kpi("Llamadas de atención", String(r.atencion), "", r.atencion ? "warn" : ""), kpi("Faltas graves", String(r.grave), "", r.grave ? "bad" : "")]),
            el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn is-fuerte", text: "Hacer memo", onclick: function () { M.vista = "nuevo"; msg(""); pintar(); } }),
                el("button", { type: "button", class: "op-btn", text: "Descargar el file (PDF)", onclick: function () { imprimir(L.fileTexto(p, ms, evs, PAIS, h), "File · " + p.nombre); } }),
                excel() ? el("button", { type: "button", class: "op-btn", text: "Descargar en Excel", onclick: function () { bajar("file-" + archivoDe(p) + "-" + h + ".csv", L.csv(ms), "text/csv;charset=utf-8"); } }) : null]),
            el("p", { class: "op-muted", text: "«Descargar el file» abre todo listo para imprimir: en la ventana elegí «Guardar como PDF» y guardalo también fuera del sistema." })
        ]));
        var lista = el("section", { class: "op-card" }, [el("h2", { text: "Memos" })]);
        if (!ms.length) lista.appendChild(el("p", { class: "op-vacio", text: "No tiene memos." }));
        ms.forEach(function (m) { lista.appendChild(tarjetaMemo(m, p, M.abierto === m.id)); });
        w.appendChild(lista);
        if (evs.length) w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Del Diamante del equipo" }), el("p", { class: "op-muted", text: "Lo que ya estaba registrado ahí: llamadas, méritos, capacitación y cambios de escalón." }),
            el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, ["Fecha", "Qué", "Detalle", "Lo registró"].map(function (t) { return el("th", { text: t }); }))]),
                el("tbody", {}, evs.sort(function (a, b) { return String(b.fecha).localeCompare(String(a.fecha)); }).map(function (e) { return el("tr", {}, [el("td", { text: fecha(e.fecha) }), el("td", { text: e.tipo_nombre + (e.falta ? " · " + e.falta : "") }), el("td", { text: e.detalle || "" }), el("td", { text: e.por_nombre || "" })]); }))])])]));
        return w;
    }

    /* ---------- Historial ---------- */
    function vistaHistorial() {
        var w = el("div", { class: "mm-wrap" }), h = hoy();
        var q = el("input", { type: "search", placeholder: "Nombre o motivo", value: M.f.q, autocomplete: "off" });
        var tp = el("select", {}, [el("option", { value: "", text: "Todos los tipos" })].concat(L.TIPOS.map(function (t) { return el("option", { value: t.id, text: t.corto, selected: M.f.tipo === t.id }); })));
        var es = el("select", {}, [["", "Todos"], ["pend", "Sin recibir"], ["ok", "Recibidos o firmados"], ["nego", "No quiso firmar"], ["anul", "Anulados"]].map(function (x) { return el("option", { value: x[0], text: x[1], selected: M.f.est === x[0] }); }));
        var suc = el("select", {}, [el("option", { value: "", text: "Todas las sucursales" })].concat(sucursales().map(function (s) { return el("option", { value: s, text: s, selected: M.f.suc === s }); })));
        var cuerpo = el("div", {}), cuenta = el("p", { class: "op-muted rc-cuenta" }), visibles = [];
        function lista() {
            cuerpo.textContent = ""; var n = norm(M.f.q);
            visibles = M.memos.filter(function (m) {
                if (M.f.tipo && m.tipo !== M.f.tipo) return false; if (M.f.suc && m.sucursal !== M.f.suc) return false;
                if (M.f.est === "anul" ? !m.anulado : m.anulado && M.f.est) return false;
                if (M.f.est === "pend" && (L.recibido(m) || m.entrega === "se_nego")) return false; if (M.f.est === "ok" && !L.recibido(m)) return false; if (M.f.est === "nego" && m.entrega !== "se_nego") return false;
                return !n || norm(m.persona_nombre + " " + m.motivo).indexOf(n) >= 0;
            }).sort(function (a, b) { return String(b.fecha_memo).localeCompare(String(a.fecha_memo)) || String(b.creado_iso || "").localeCompare(String(a.creado_iso || "")); });
            cuenta.textContent = visibles.length + " memo" + (visibles.length === 1 ? "" : "s");
            if (!M.memos.length) cuerpo.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay memos. Se hacen desde «Personal»." }));
            else if (!visibles.length) cuerpo.appendChild(el("p", { class: "op-vacio", text: "Ningún memo coincide con los filtros." }));
            visibles.forEach(function (m) { cuerpo.appendChild(tarjetaMemo(m, persona(m.persona), M.abierto === m.id)); });
        }
        q.addEventListener("input", function () { M.f.q = q.value; lista(); });
        [[tp, "tipo"], [es, "est"], [suc, "suc"]].forEach(function (x) { x[0].addEventListener("change", function () { M.f[x[1]] = x[0].value; lista(); }); });
        lista();
        w.appendChild(el("section", { class: "op-card" }, [el("div", { class: "cr-form mm-filtros" }, [campo("Buscar", q), campo("Tipo", tp), campo("Estado", es), campo("Sucursal", suc)]),
            el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "Descargar respaldo (PDF)", onclick: function () { if (!visibles.length) { msg("No hay memos para descargar.", "warn"); return; } imprimir(respaldo(visibles, h), "Respaldo de memos · " + h); } }),
                excel() ? el("button", { type: "button", class: "op-btn", text: "Descargar respaldo (Excel)", onclick: function () { if (!visibles.length) { msg("No hay memos para descargar.", "warn"); return; } bajar("memos-" + PAIS + "-" + h + ".csv", L.csv(visibles), "text/csv;charset=utf-8"); } }) : null,
                el("span", { class: "op-muted", text: "Baja lo que se ve con los filtros, persona por persona, con el memo completo, el estado y el descargo. En la ventana elegí «Guardar como PDF»." + (excel() ? "" : " El Excel es solo para Dirección.") })]),
            cuenta, cuerpo]));
        return w;
    }

    /* ---------- Mis memos (cada trabajador) ---------- */
    function vistaMio() {
        var w = el("div", { class: "mm-wrap" }), ms = M.memos.filter(function (m) { return m.uid === M.yo && !m.anulado; }).sort(function (a, b) { return String(b.fecha_memo).localeCompare(String(a.fecha_memo)); });
        var sec = el("section", { class: "op-card" }, [el("h2", { text: "Mis memos" }), el("p", { class: "op-muted", text: "Lo que Recursos Humanos te dejó por escrito. Leelo y confirmá que lo recibiste. Confirmar no es darle la razón: si no estás de acuerdo, escribí tu versión y queda guardada junto al memo." })]);
        if (!ms.length) sec.appendChild(el("p", { class: "op-vacio", text: "No tenés memos." }));
        ms.forEach(function (m) {
            var t = L.tipo(m.tipo), caja = el("article", { class: "mm-memo" }, [el("div", { class: "mm-memo-cab is-fija" }, [el("span", { class: "mm-fecha", text: fecha(m.fecha_memo) }), chip(t.corto, t.tono), el("b", { text: m.motivo || "" })]),
                el("div", { class: "mm-memo-cuerpo" }, [el("pre", { class: "mm-carta", text: m.texto || "" })])]);
            var c = caja.lastChild;
            if (m.acuse) { c.appendChild(el("p", { class: "op-msg is-ok", text: "Confirmaste que lo recibiste" + (m.acuse_fecha ? " el " + m.acuse_fecha : "") + "." })); if (m.descargo) c.appendChild(el("div", { class: "rc-bloque" }, [el("h3", { text: "Tu versión" }), el("p", { text: m.descargo })])); }
            else {
                var d = el("textarea", { rows: "3", maxlength: "2000", placeholder: "Opcional: tu versión de lo que pasó" });
                var b = el("button", { type: "button", class: "op-btn is-fuerte", text: "Leí y recibí este memo", onclick: function () {
                    b.disabled = true;
                    var f = new Date().toLocaleString(PY ? "es-PY" : "es-BO", { timeZone: PY ? "America/Asuncion" : "America/La_Paz", dateStyle: "short", timeStyle: "short" });
                    var cambio = { acuse: true, acuse_fecha: f, acuse_on: firebase.firestore.FieldValue.serverTimestamp(), descargo: d.value.trim() };
                    col("rh_memo").doc(m.id).update(cambio).then(function () { Object.assign(m, cambio); msg("Listo, quedó registrado.", "ok"); pintar(); }, function (er) { msg(errTxt(er), "bad"); b.disabled = false; });
                } });
                c.appendChild(campo("Tu versión (opcional)", d)); c.appendChild(el("div", { class: "op-acc" }, [b]));
            }
            sec.appendChild(caja);
        });
        w.appendChild(sec); return w;
    }

    /* ---------- arranque ---------- */
    $("op-eyebrow").textContent = "Calistenia Company · " + (PY ? "Paraguay" : "Bolivia") + " · Recursos Humanos";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    (window.CMFB ? CMFB.listo : Promise.resolve()).then(function () {
        var cl = (window.CMFB && CMFB.estado && CMFB.estado.claims) || {}, personal = !!(window.CMFB && CMFB.estado && CMFB.estado.usuario && cl.ref === 1 && Number(cl.vence) > Date.now());
        if (!window.CMFB || (!CMFB.sesionVigente() && !personal)) {
            msg("Entrá con tu usuario del ERP para ver tus memos.", "warn");
            $("mm-vista").appendChild(el("p", {}, [el("a", { class: "op-btn is-fuerte", href: "referidos.html" + (PY ? "?pais=paraguay" : ""), text: "Entrar con mi usuario del ERP" })]));
            $("mm-vista").appendChild(el("p", { class: "op-muted", text: "Después de entrar, volvé a esta página." }));
            return;
        }
        var r = function (x) { return CMFB.sesionVigente() && CMFB.tieneRolPais(x); };
        M.yo = CMFB.usuarioKey(); M.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        M.direccion = r("direccion"); M.puede = M.direccion || r("rrhh");
        M.vista = M.puede && !/#mio\b/.test(location.hash) ? "personal" : "mio";
        if (!M.puede) { $("mm-titulo").textContent = "Mis memos"; $("mm-bajada").textContent = "Lo que Recursos Humanos te dejó por escrito."; }
        msg("Cargando…");
        return cargar().then(function () { msg(""); pintar(); }, function (e) { msg(errTxt(e), "bad"); pintar(); });
    });
})();
