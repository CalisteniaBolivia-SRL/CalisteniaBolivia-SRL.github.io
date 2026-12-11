/* =====================================================================================================
   Reclutamiento · banco de currículums de Recursos Humanos (Bolivia y Paraguay, el mismo módulo; cada país con lo suyo).
   - RRHH y Dirección (permisos «rrhh» / «direccion» de /centro_mando) cargan perfiles con su currículum, los buscan por
     palabra y los filtran por cargo, estado, ciudad, colegio, universidad, experiencia, estudios, disponibilidad y calificación.
   - Por perfil: datos, habilidades, estado del proceso (nuevo → preseleccionado → entrevista → oferta → contratado /
     reserva / descartado), calificación, notas y el archivo del currículum para verlo o descargarlo.
   Firestore (Paraguay con prefijo py_): rh_candidato/{id} + cv/{n} (el archivo, partido en partes; nunca en el repositorio).
   La lógica de búsqueda está en reclutamiento-logica.js.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", R = window.ReclutamientoLogica, MONEDA = window.CM_MONEDA || (PY ? "Gs" : "Bs");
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
    function col() { return db().collection((window.CM_PREF || "") + "rh_candidato"); }
    var ahora = function () { return firebase.firestore.FieldValue.serverTimestamp(); };
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario del ERP no tiene permiso para esto en /centro_mando (Recursos Humanos o Dirección). Si te lo dieron hace poco, salí y volvé a entrar." : (e && e.message) || String(e); }
    function chip(t, tono) { return el("span", { class: "op-chip" + (tono ? " is-" + tono : ""), text: t }); }
    function fecha(msv) { if (!msv) return "—"; var d = new Date(msv), p = function (n) { return (n < 10 ? "0" : "") + n; }; return p(d.getDate()) + "/" + p(d.getMonth() + 1) + "/" + d.getFullYear(); }
    function estrellas(n) { n = Math.round(R.num(n)); return n ? "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n) : "—"; }
    function opciones(mapa, vacio, valor) {
        var o = vacio != null ? [el("option", { value: "", text: vacio })] : [];
        Object.keys(mapa).forEach(function (k) { var t = Array.isArray(mapa[k]) ? mapa[k][0] : mapa[k]; o.push(el("option", { value: k, text: t, selected: valor === k })); });
        return o;
    }
    function campo(etq, control, clase) { return el("label", { class: "op-campo" + (clase ? " " + clase : "") }, [etq, control]); }

    var M = { vista: "buscar", lista: [], abierta: null, editando: null, uid: "", nombre: "",
        f: { texto: "", cargo: "", estado: "proceso", ciudad: "", colegio: "", universidad: "", exp_min: "", estudios_min: "", disponibilidad: "", calif_min: "", con_cv: false, orden: "reciente" } };

    function cargar() {
        msg("Cargando…");
        return col().get().then(function (r) {
            M.lista = r.docs.map(function (d) { var x = d.data(); return Object.assign({ key: d.id, _ms: x.fecha && x.fecha.toMillis ? x.fecha.toMillis() : 0 }, x); });
            if (M.abierta) M.abierta = M.lista.filter(function (c) { return c.key === M.abierta.key; })[0] || null;
            msg(""); pintar();
        }, function (e) { msg(errTxt(e), "bad"); });
    }

    /* ---------- pestañas ---------- */
    function tabs() {
        var nuevos = M.lista.filter(function (c) { return c.estado === "nuevo"; }).length;
        var t = $("rc-tabs"); t.textContent = "";
        [["buscar", "Buscar perfiles", nuevos], ["nuevo", M.editando ? "Editar perfil" : "Cargar currículum", 0]].forEach(function (x) {
            var b = el("button", { type: "button", role: "tab", class: M.vista === x[0] ? "is-on" : "", "aria-selected": M.vista === x[0] ? "true" : "false" }, [x[1], x[2] ? el("b", { text: String(x[2]), title: "Nuevos sin revisar" }) : null]);
            b.addEventListener("click", function () { M.vista = x[0]; M.abierta = null; if (x[0] === "buscar") M.editando = null; pintar(); });
            t.appendChild(b);
        });
    }
    function pintar() {
        tabs();
        var v = $("rc-vista"); v.textContent = "";
        if (M.vista === "nuevo") { v.appendChild(formulario(M.editando)); return; }
        if (M.abierta) { v.appendChild(detalle(M.abierta)); return; }
        v.appendChild(buscador());
    }

    /* ---------- buscar y filtrar ---------- */
    function buscador() {
        var wrap = el("div", { class: "rc-buscar" }), res = R.resumen(M.lista, Date.now(), 7), f = M.f;
        var embudo = function (k, tono) { return el("button", { type: "button", class: "op-kpi rc-kpi" + (tono ? " is-" + tono : "") + (f.estado === k ? " is-sel" : ""), onclick: function () { f.estado = f.estado === k ? "" : k; pintar(); } },
            [el("span", { text: k === "proceso" ? "En proceso" : R.ESTADOS[k][0] }), el("b", { text: String(k === "proceso" ? res.proceso : res.por[k]) })]); };
        wrap.appendChild(el("div", { class: "op-kpis" }, [
            el("div", { class: "op-kpi" }, [el("span", { text: "Perfiles guardados" }), el("b", { text: String(res.total) }), el("small", { text: res.nuevos + (res.nuevos === 1 ? " entró" : " entraron") + " en los últimos 7 días" })]),
            embudo("proceso"), embudo("nuevo", res.por.nuevo ? "warn" : ""), embudo("entrevista"), embudo("contratado", "ok"), embudo("reserva")
        ]));

        var tabla = el("div", {});
        var refrescar = function () { tabla.textContent = ""; tabla.appendChild(resultados()); };
        var inp = function (k, attrs) { var i = el("input", Object.assign({ value: f[k] || "" }, attrs)); i.addEventListener("input", function () { f[k] = i.value; refrescar(); }); return i; };
        var sel = function (k, mapa, vacio) { var s = el("select", {}, opciones(mapa, vacio, f[k])); s.addEventListener("change", function () { f[k] = s.value; if (k === "estado") pintar(); else refrescar(); }); return s; };
        var conCv = el("input", { type: "checkbox", checked: f.con_cv }); conCv.addEventListener("change", function () { f.con_cv = conCv.checked; refrescar(); });
        var estados = Object.assign({ proceso: "En proceso (sin contratados ni descartados)" }, R.ESTADOS);
        wrap.appendChild(el("section", { class: "op-card" }, [
            el("h2", { text: "Buscar" }),
            el("div", { class: "op-grid" }, [
                campo("Palabra (nombre, habilidad, teléfono, nota…)", inp("texto", { type: "search", placeholder: "ej.: muscle-up, Excel, María", autocomplete: "off" }), "is-ancho"),
                campo("Cargo", sel("cargo", R.CARGOS, "Todos")),
                campo("Estado", sel("estado", estados, "Todos")),
                campo("Ciudad", inp("ciudad", { type: "text", placeholder: PY ? "Asunción" : "Santa Cruz" })),
                campo("Colegio", inp("colegio", { type: "text", placeholder: "Nombre o parte del nombre", list: "rc-colegios", autocomplete: "off" })),
                campo("Universidad", inp("universidad", { type: "text", placeholder: "Nombre o sigla", list: "rc-universidades", autocomplete: "off" })),
                campo("Experiencia mínima (años)", inp("exp_min", { type: "number", min: "0", step: "1", inputmode: "numeric" })),
                campo("Estudios, desde", sel("estudios_min", R.ESTUDIOS, "Cualquiera")),
                campo("Disponibilidad", sel("disponibilidad", R.DISPONIBILIDAD, "Cualquiera")),
                campo("Calificación mínima", sel("calif_min", { 3: "3 estrellas o más", 4: "4 o más", 5: "Solo 5" }, "Cualquiera")),
                campo("Ordenar por", sel("orden", { reciente: "Más recientes", calificacion: "Mejor calificados", experiencia: "Más experiencia", nombre: "Nombre" })),
                el("label", { class: "rc-check" }, [conCv, "Solo con currículum cargado"]),
                el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "Limpiar filtros", onclick: function () {
                    M.f = { texto: "", cargo: "", estado: "", ciudad: "", colegio: "", universidad: "", exp_min: "", estudios_min: "", disponibilidad: "", calif_min: "", con_cv: false, orden: "reciente" }; pintar(); } })])
            ])
        ]));
        wrap.appendChild(sugerencias()); wrap.appendChild(tabla); refrescar();
        return wrap;
    }
    /* Colegios y universidades ya cargados: se sugieren al escribir, así todos los nombran igual y el filtro los encuentra. */
    function sugerencias() {
        var lista = function (id, campo) { return el("datalist", { id: id }, R.distintos(M.lista, campo).map(function (x) { return el("option", { value: x }); })); };
        return el("div", { hidden: true }, [lista("rc-colegios", "colegio"), lista("rc-universidades", "universidad")]);
    }
    function resultados() {
        var l = R.filtrar(M.lista, M.f), wrap = el("div", {});
        wrap.appendChild(el("p", { class: "op-muted rc-cuenta", text: l.length + (l.length === 1 ? " perfil" : " perfiles") + (l.length !== M.lista.length ? " de " + M.lista.length : "") }));
        if (!M.lista.length) { wrap.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay currículums guardados. Empezá por «Cargar currículum»." })); return wrap; }
        if (!l.length) { wrap.appendChild(el("p", { class: "op-vacio", text: "Ningún perfil cumple con esos filtros. Probá sacando alguno." })); return wrap; }
        wrap.appendChild(el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [
            el("thead", {}, [el("tr", {}, ["Nombre", "Cargo", "Experiencia", "Ciudad", "Estudió en", "Habilidades", "Calificación", "Estado", "Entró", "CV"].map(function (t) { return el("th", { text: t }); }))]),
            el("tbody", {}, l.map(function (c) {
                var e = R.ESTADOS[c.estado] || [c.estado, ""], hab = (c.habilidades || []);
                return el("tr", { class: "is-clic", onclick: function () { M.abierta = c; pintar(); window.scrollTo(0, 0); } }, [
                    el("td", {}, [el("b", { text: c.nombre || "—" }), c.telefono ? el("small", { class: "rc-sub", text: c.telefono }) : null]),
                    el("td", { text: c.cargo === "otro" && c.cargo_otro ? c.cargo_otro : (R.CARGOS[c.cargo] || "—") }),
                    el("td", { text: c.experiencia_anios ? c.experiencia_anios + (c.experiencia_anios === 1 ? " año" : " años") : "Sin experiencia" }),
                    el("td", { text: c.ciudad || "—" }),
                    el("td", {}, [c.universidad || c.colegio || "—", c.universidad && c.colegio ? el("small", { class: "rc-sub", text: c.colegio }) : null]),
                    el("td", { class: "rc-hab" }, hab.slice(0, 4).map(function (h) { return chip(h); }).concat(hab.length > 4 ? [el("small", { text: " +" + (hab.length - 4) })] : [])),
                    el("td", { class: "rc-estrellas", text: estrellas(c.calificacion) }),
                    el("td", {}, [chip(e[0], e[1])]),
                    el("td", { text: fecha(c._ms) }),
                    el("td", { text: c.cv && c.cv.partes ? "Sí" : "—" })
                ]);
            }))
        ])]));
        return wrap;
    }

    /* ---------- archivo del currículum (partido en partes dentro de Firestore) ---------- */
    function leerBase64(archivo) {
        return new Promise(function (ok, mal) {
            var fr = new FileReader();
            fr.onload = function () { var s = String(fr.result || ""); ok(s.slice(s.indexOf(",") + 1)); };
            fr.onerror = function () { mal(new Error("No se pudo leer el archivo.")); };
            fr.readAsDataURL(archivo);
        });
    }
    function borrarPartes(ref) { return ref.collection("cv").get().then(function (r) { return Promise.all(r.docs.map(function (d) { return d.ref.delete(); })); }); }
    function subirCV(ref, archivo, avance) {
        return leerBase64(archivo).then(function (b64) {
            var partes = R.partir(b64);
            return borrarPartes(ref).then(function () {
                return partes.reduce(function (p, datos, i) {
                    return p.then(function () { if (avance) avance(i + 1, partes.length); return ref.collection("cv").doc(String(i)).set({ i: i, datos: datos }); });
                }, Promise.resolve());
            }).then(function () { return { nombre: String(archivo.name || "curriculum").slice(0, 120), tipo: archivo.type, tamano: archivo.size, partes: partes.length }; });
        });
    }
    function abrirCV(c, btn, descargar) {
        var antes = btn.textContent; btn.disabled = true; btn.textContent = "Abriendo…";
        col().doc(c.key).collection("cv").get().then(function (r) {
            var partes = r.docs.map(function (d) { return d.data(); }).sort(function (a, b) { return a.i - b.i; });
            if (!partes.length) throw new Error("Este perfil no tiene el archivo guardado.");
            var bin = atob(partes.map(function (p) { return p.datos; }).join("")), bytes = new Uint8Array(bin.length);
            for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            var url = URL.createObjectURL(new Blob([bytes], { type: c.cv.tipo || "application/octet-stream" }));
            var a = el("a", { href: url, target: "_blank", rel: "noopener" });
            if (descargar || !/pdf|image/.test(c.cv.tipo || "")) a.setAttribute("download", c.cv.nombre || "curriculum");
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        }).catch(function (e) { msg(errTxt(e), "bad"); }).then(function () { btn.disabled = false; btn.textContent = antes; });
    }

    /* ---------- cargar / editar un perfil ---------- */
    function formulario(c) {
        c = c || {};
        var v = function (k) { return c[k] == null ? "" : c[k]; };
        var I = {
            nombre: el("input", { type: "text", maxlength: "120", value: v("nombre"), required: true, autocomplete: "off" }),
            telefono: el("input", { type: "tel", maxlength: "40", value: v("telefono"), placeholder: PY ? "+595 9…" : "+591 7…" }),
            correo: el("input", { type: "email", maxlength: "120", value: v("correo") }),
            ciudad: el("input", { type: "text", maxlength: "80", value: v("ciudad") || (c.key ? "" : PY ? "Asunción" : "Santa Cruz de la Sierra") }),
            cargo: el("select", {}, opciones(R.CARGOS, "Elegí el cargo", c.cargo)),
            cargo_otro: el("input", { type: "text", maxlength: "80", value: v("cargo_otro"), placeholder: "Solo si elegiste «Otro»" }),
            experiencia_anios: el("input", { type: "number", min: "0", max: "60", step: "1", inputmode: "numeric", value: v("experiencia_anios") }),
            experiencia: el("textarea", { rows: "3", maxlength: "2000", placeholder: "Dónde trabajó, en qué puesto y cuánto tiempo" }),
            estudios: el("select", {}, opciones(R.ESTUDIOS, "Sin dato", c.estudios)),
            carrera: el("input", { type: "text", maxlength: "120", value: v("carrera"), placeholder: "Carrera, curso o certificación" }),
            colegio: el("input", { type: "text", maxlength: "120", value: v("colegio"), placeholder: "Colegio donde salió bachiller", list: "rc-colegios", autocomplete: "off" }),
            universidad: el("input", { type: "text", maxlength: "120", value: v("universidad"), placeholder: "Universidad o instituto", list: "rc-universidades", autocomplete: "off" }),
            habilidades: el("input", { type: "text", maxlength: "600", value: (c.habilidades || []).join(", "), placeholder: "Separadas por coma: muscle-up, primeros auxilios, Excel" }),
            pretension: el("input", { type: "number", min: "0", step: "1", inputmode: "numeric", value: v("pretension") }),
            fuente: el("select", {}, opciones(R.FUENTES, "Sin dato", c.fuente)),
            referido_por: el("input", { type: "text", maxlength: "120", value: v("referido_por"), placeholder: "Quién lo recomendó" }),
            sucursal: el("input", { type: "text", maxlength: "80", value: v("sucursal"), placeholder: "Sucursal que le queda cerca o prefiere" }),
            estado: el("select", {}, opciones(R.ESTADOS, null, c.estado || "nuevo")),
            calificacion: el("select", {}, opciones({ 1: "1 ★", 2: "2 ★★", 3: "3 ★★★", 4: "4 ★★★★", 5: "5 ★★★★★" }, "Sin calificar", String(c.calificacion || ""))),
            notas: el("textarea", { rows: "3", maxlength: "3000", placeholder: "Impresión de la entrevista, referencias, lo que haga falta recordar" }),
            archivo: el("input", { type: "file", accept: ".pdf,.doc,.docx,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" })
        };
        I.experiencia.value = v("experiencia"); I.notas.value = v("notas");
        var disp = Object.keys(R.DISPONIBILIDAD).map(function (k) {
            var ch = el("input", { type: "checkbox", value: k, checked: (c.disponibilidad || []).indexOf(k) >= 0 });
            return { k: k, ch: ch, nodo: el("label", { class: "rc-check" }, [ch, R.DISPONIBILIDAD[k]]) };
        });
        var aviso = el("p", { class: "op-msg", role: "status" });
        var guardar = el("button", { type: "submit", class: "op-btn is-fuerte", text: c.key ? "Guardar cambios" : "Guardar perfil" });
        var form = el("form", { class: "op-card rc-form", novalidate: true }, [
            el("h2", { text: c.key ? "Editar a " + (c.nombre || "") : "Cargar un currículum" }),
            el("p", { class: "op-muted", text: "Con nombre y cargo alcanza para guardar; lo demás sirve para encontrarlo después con los filtros." }),
            el("div", { class: "op-grid" }, [
                campo("Nombre y apellido *", I.nombre, "is-ancho"), campo("Teléfono / WhatsApp", I.telefono), campo("Correo", I.correo),
                campo("Cargo al que aplica *", I.cargo), campo("Otro cargo", I.cargo_otro), campo("Ciudad", I.ciudad), campo("Sucursal de interés", I.sucursal),
                campo("Años de experiencia", I.experiencia_anios), campo("Estudios", I.estudios), campo("Carrera o certificación", I.carrera, "is-ancho"),
                campo("Colegio", I.colegio, "is-ancho"), campo("Universidad o instituto", I.universidad, "is-ancho"),
                campo("Experiencia (resumen)", I.experiencia, "is-todo"),
                campo("Habilidades", I.habilidades, "is-todo"),
                el("fieldset", { class: "rc-disp is-todo" }, [el("legend", { text: "Disponibilidad" })].concat(disp.map(function (d) { return d.nodo; }))),
                campo("Pretensión salarial (" + MONEDA + " por mes)", I.pretension), campo("Cómo llegó", I.fuente), campo("Referido por", I.referido_por, "is-ancho"),
                campo("Estado", I.estado), campo("Calificación", I.calificacion),
                campo("Notas internas", I.notas, "is-todo"),
                campo(c.cv && c.cv.partes ? "Reemplazar el currículum (hoy: " + c.cv.nombre + ")" : "Archivo del currículum (PDF, Word o foto; hasta 5 MB)", I.archivo, "is-todo")
            ]),
            aviso, sugerencias(),
            el("div", { class: "op-acc" }, [guardar, c.key ? el("button", { type: "button", class: "op-btn", text: "Cancelar", onclick: function () { M.editando = null; M.vista = "buscar"; pintar(); } }) : null])
        ]);
        form.addEventListener("submit", function (ev) {
            ev.preventDefault();
            var decir = function (t, tono) { aviso.textContent = t; aviso.className = "op-msg" + (tono ? " is-" + tono : ""); };
            var nombre = I.nombre.value.replace(/\s+/g, " ").trim();
            if (nombre.length < 3) { decir("Escribí el nombre y apellido.", "bad"); I.nombre.focus(); return; }
            if (!I.cargo.value) { decir("Elegí el cargo al que aplica.", "bad"); I.cargo.focus(); return; }
            var archivo = I.archivo.files && I.archivo.files[0];
            if (archivo) { var mal = R.archivoValido(archivo); if (mal) { decir(mal, "bad"); return; } }
            var d = {
                nombre: nombre, telefono: I.telefono.value.trim(), correo: I.correo.value.trim().toLowerCase(), ciudad: I.ciudad.value.trim(),
                cargo: I.cargo.value, cargo_otro: I.cargo.value === "otro" ? I.cargo_otro.value.trim() : "",
                experiencia_anios: Math.max(0, Math.min(60, Math.round(R.num(I.experiencia_anios.value)))), experiencia: I.experiencia.value.trim(),
                estudios: I.estudios.value, carrera: I.carrera.value.trim(), colegio: I.colegio.value.replace(/\s+/g, " ").trim(), universidad: I.universidad.value.replace(/\s+/g, " ").trim(), habilidades: R.etiquetas(I.habilidades.value),
                disponibilidad: disp.filter(function (x) { return x.ch.checked; }).map(function (x) { return x.k; }),
                pretension: Math.max(0, Math.round(R.num(I.pretension.value))), fuente: I.fuente.value, referido_por: I.referido_por.value.trim(), sucursal: I.sucursal.value.trim(),
                estado: I.estado.value || "nuevo", calificacion: Math.round(R.num(I.calificacion.value)), notas: I.notas.value.trim(),
                actualizado: ahora(), actualizado_por: M.uid
            };
            ["colegio", "universidad"].forEach(function (k) { if (!d[k] && !c[k]) delete d[k]; });   // vacío y sin dato previo: no se guarda el campo
            var dup = R.duplicado(M.lista, d, c.key);
            if (dup && !form._avisado) { form._avisado = true; decir("Ya hay un perfil con ese teléfono o correo: " + dup.nombre + ". Si igual querés guardarlo, tocá de nuevo «" + guardar.textContent + "».", "warn"); return; }
            guardar.disabled = true; decir("Guardando…");
            var ref = c.key ? col().doc(c.key) : col().doc();
            if (!c.key) { d.fecha = ahora(); d.creado_por = M.uid; d.creado_nombre = M.nombre; d.cv = null; }
            var paso = c.key ? ref.update(d) : ref.set(d);
            paso.then(function () {
                if (!archivo) return null;
                return subirCV(ref, archivo, function (i, n) { decir("Subiendo el currículum… parte " + i + " de " + n); }).then(function (cv) { return ref.update({ cv: cv, actualizado: ahora(), actualizado_por: M.uid }); });
            }).then(function () {
                M.editando = null; M.vista = "buscar"; M.abierta = { key: ref.id };
                return cargar().then(function () { msg("Perfil guardado.", "ok"); });
            }, function (e) { guardar.disabled = false; decir(errTxt(e), "bad"); });
        });
        return form;
    }

    /* ---------- un perfil ---------- */
    function detalle(c) {
        var e = R.ESTADOS[c.estado] || [c.estado, ""];
        var dato = function (t, val) { return val ? el("div", { class: "rc-dato" }, [el("span", { text: t }), el("b", { text: String(val) })]) : null; };
        var tel = String(c.telefono || "").replace(/\D/g, "");
        var estado = el("select", {}, opciones(R.ESTADOS, null, c.estado));
        var calif = el("select", {}, opciones({ 1: "1 ★", 2: "2 ★★", 3: "3 ★★★", 4: "4 ★★★★", 5: "5 ★★★★★" }, "Sin calificar", String(c.calificacion || "")));
        var notas = el("textarea", { rows: "4", maxlength: "3000", placeholder: "Impresión de la entrevista, referencias, próximos pasos" }); notas.value = c.notas || "";
        var guardar = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar", onclick: function () {
            guardar.disabled = true;
            col().doc(c.key).update({ estado: estado.value, calificacion: Math.round(R.num(calif.value)), notas: notas.value.trim(), actualizado: ahora(), actualizado_por: M.uid })
                .then(function () { return cargar(); }).then(function () { msg("Guardado.", "ok"); }, function (er) { guardar.disabled = false; msg(errTxt(er), "bad"); });
        } });
        var borrar = el("button", { type: "button", class: "op-btn", text: "Borrar perfil", onclick: function () {
            if (!window.confirm("¿Borrar el perfil de " + c.nombre + " y su currículum? No se puede deshacer.")) return;
            borrar.disabled = true;
            var ref = col().doc(c.key);
            borrarPartes(ref).then(function () { return ref.delete(); }).then(function () { M.abierta = null; return cargar(); }).then(function () { msg("Perfil borrado.", "ok"); }, function (er) { borrar.disabled = false; msg(errTxt(er), "bad"); });
        } });
        var cv = c.cv && c.cv.partes
            ? el("div", { class: "op-acc" }, [
                el("button", { type: "button", class: "op-btn is-fuerte", text: "Ver currículum", onclick: function (ev) { abrirCV(c, ev.currentTarget, false); } }),
                el("button", { type: "button", class: "op-btn", text: "Descargar", onclick: function (ev) { abrirCV(c, ev.currentTarget, true); } }),
                el("small", { class: "op-muted", text: c.cv.nombre + " · " + (c.cv.tamano / 1024 / 1024).toFixed(1).replace(".", ",") + " MB" })])
            : el("p", { class: "op-muted", text: "Este perfil no tiene el archivo del currículum. Se agrega desde «Editar datos»." });
        return el("div", { class: "rc-detalle" }, [
            el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "← Volver a la búsqueda", onclick: function () { M.abierta = null; pintar(); } })]),
            el("section", { class: "op-card" }, [
                el("div", { class: "rc-cab" }, [el("h2", { text: c.nombre || "—" }), chip(e[0], e[1]), el("span", { class: "rc-estrellas", text: estrellas(c.calificacion) })]),
                el("p", { class: "op-muted", text: (c.cargo === "otro" && c.cargo_otro ? c.cargo_otro : (R.CARGOS[c.cargo] || "—")) + " · cargado el " + fecha(c._ms) + (c.creado_nombre ? " por " + c.creado_nombre : "") }),
                el("div", { class: "rc-datos" }, [
                    dato("Teléfono", c.telefono), dato("Correo", c.correo), dato("Ciudad", c.ciudad), dato("Sucursal de interés", c.sucursal),
                    dato("Experiencia", c.experiencia_anios ? c.experiencia_anios + (c.experiencia_anios === 1 ? " año" : " años") : "Sin experiencia"),
                    dato("Estudios", [R.ESTUDIOS[c.estudios], c.carrera].filter(Boolean).join(" · ")),
                    dato("Universidad o instituto", c.universidad), dato("Colegio", c.colegio),
                    dato("Disponibilidad", (c.disponibilidad || []).map(function (k) { return R.DISPONIBILIDAD[k] || k; }).join(", ")),
                    dato("Pretensión salarial", c.pretension ? MONEDA + " " + Number(c.pretension).toLocaleString("es") : ""),
                    dato("Cómo llegó", [R.FUENTES[c.fuente], c.referido_por ? "referido por " + c.referido_por : ""].filter(Boolean).join(" · "))
                ]),
                c.experiencia ? el("div", { class: "rc-bloque" }, [el("h3", { text: "Experiencia" }), el("p", { text: c.experiencia })]) : null,
                (c.habilidades || []).length ? el("div", { class: "rc-bloque" }, [el("h3", { text: "Habilidades" }), el("div", { class: "rc-hab" }, c.habilidades.map(function (h) { return chip(h); }))]) : null,
                el("div", { class: "rc-bloque" }, [el("h3", { text: "Currículum" }), cv]),
                el("div", { class: "op-acc" }, [
                    tel.length >= 7 ? el("a", { class: "op-btn", href: "https://wa.me/" + tel, target: "_blank", rel: "noopener", text: "Escribirle por WhatsApp" }) : null,
                    el("button", { type: "button", class: "op-btn", text: "Editar datos", onclick: function () { M.editando = c; M.vista = "nuevo"; pintar(); window.scrollTo(0, 0); } }),
                    borrar])
            ]),
            el("section", { class: "op-card" }, [
                el("h2", { text: "Proceso" }),
                el("div", { class: "op-grid" }, [campo("Estado", estado), campo("Calificación", calif), campo("Notas internas", notas, "is-todo")]),
                el("div", { class: "op-acc" }, [guardar])
            ])
        ]);
    }

    /* ---------- arranque ---------- */
    $("op-eyebrow").textContent = (window.CM_PAIS === "hybrid" ? "Hybrid" : "Calistenia Company · " + (PY ? "Paraguay" : "Bolivia")) + " · Recursos Humanos";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    (window.CMFB ? CMFB.listo : Promise.resolve()).then(function () {
        if (!window.CMFB || !CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP para usar este módulo.", "bad"); return; }
        if (!CMFB.tieneRolPais("direccion") && !CMFB.tieneRolPais("rrhh")) { msg("Este módulo es de Recursos Humanos y Dirección" + (PY ? " de Paraguay" : "") + ". Tu usuario del ERP no tiene ese permiso en /centro_mando.", "bad"); return; }
        M.uid = CMFB.usuarioKey(); M.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        cargar();
    });
})();
