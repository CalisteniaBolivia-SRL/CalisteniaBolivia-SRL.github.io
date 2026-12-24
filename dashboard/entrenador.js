/* =====================================================================================================
   Mi entrenamiento · la pantalla de cada entrenador (celular primero). Bolivia y Paraguay (?pais=paraguay).
   - Hoy: la clase que armó el supervisor para hoy, ejercicio por ejercicio, y «Clase dada».
   - Mi semana: lunes a sábado, con las clases que ya marcó.
   - Premios y reconocimientos: qué se gana este mes, los trabajadores del mes y, si ganó, su arte para Instagram.
   - Mi foto: la que se usa en su arte (la sube él mismo).
   Entra con su usuario del ERP: la sesión del centro de mando o la del personal (la de «Mis referidos»).
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", C = window.CLASES, PAIS = PY ? "Paraguay" : "Bolivia", SUF = PY ? "?pais=paraguay" : "";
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
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu sesión venció o no tiene permiso: volvé a entrar con tu usuario del ERP." : (e && e.message) || String(e); }
    function db() { return firebase.firestore(); }
    function col(n) { return db().collection((PY ? "py_" : "") + n); }
    function ahora() { return new Date().toISOString(); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: PY ? "America/Asuncion" : "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    function fecha(iso) { var d = new Date(String(iso).slice(0, 10) + "T12:00:00"); return isNaN(d) ? "" : d.toLocaleDateString(PY ? "es-PY" : "es-BO", { weekday: "long", day: "numeric", month: "long" }); }
    function docs(q) { return q.get().then(function (s) { return s.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }); }); }
    function parse(t, def) { try { return JSON.parse(t); } catch (e) { return def; } }
    function mesAnterior(m) { var y = +m.slice(0, 4), mm = +m.slice(5, 7) - 1; if (mm < 1) { mm = 12; y--; } return y + "-" + String(mm).padStart(2, "0"); }

    var M = { vista: "hoy", yo: "", nombre: "", persona: null, plan: null, clases: {}, dadas: [], premio: null, ganadores: [], misPremios: [], foto: null, abierto: null };
    var TURNOS = ["Mañana", "Mediodía", "Tarde", "Noche"];

    function cargar() {
        var mes = hoy().slice(0, 7);
        return Promise.all([
            col("cl_plan").doc("actual").get().then(function (d) { M.plan = d.exists ? { inicio: d.data().inicio, semanas: parse(d.data().json, []) } : null; }),
            docs(col("cl_clase")).then(function (l) { l.forEach(function (c) { c.bloques = parse(c.json, []); M.clases[c.id] = c; }); }),
            docs(col("cl_dada").where("uid", "==", M.yo)).then(function (l) { M.dadas = l; }),
            docs(col("car_persona").where("uid", "==", M.yo)).then(function (l) { M.persona = l[0] || null; }, function () { M.persona = null; }),
            col("cl_premio").doc(mes).get().then(function (d) { M.premio = d.exists ? Object.assign({ items: parse(d.data().json, []) }, d.data()) : null; }),
            docs(col("cl_ganador").where("mes", "in", [mes, mesAnterior(mes)])).then(function (l) { M.ganadores = l; }),
            docs(col("cl_ganador").where("uid", "==", M.yo)).then(function (l) { M.misPremios = l.sort(function (a, b) { return b.mes.localeCompare(a.mes); }); }),
            col("cl_foto").doc(M.yo).get().then(function (d) { M.foto = d.exists ? d.data().img : null; }, function () { M.foto = null; })
        ]);
    }

    /* Récords de alumnos: el entrenador carga la marca desde el celular y sale en el Muro de récords de la sucursal. */
    function vistaRecords(v) {
        var R = window.RECORDS, sedes = R.SEDES[PY ? "paraguay" : "bolivia"], ult = M.ultRec || {};
        /* Alumno: se elige de la lista de la sucursal (la deja el Muro de récords al abrirse en la tele). Si no está, se escribe. */
        var elegido = null, alumno = el("input", { type: "search", maxlength: 80, placeholder: "Escribí para buscar al alumno", autocomplete: "off" }), sug = el("div", { class: "me-sug" }), nota = el("small", { class: "op-muted" });
        var lista = [], sedesBD = M.recSedes || [];
        var deSede = function () { var d = sedesBD.filter(function (x) { return R.mismaSede(x.nombre, suc.value); })[0]; lista = d ? parse(d.json, []) : []; nota.textContent = !suc.value.trim() ? "Elegí primero la sucursal." : lista.length ? lista.length + " alumnos de " + d.nombre + ". Elegilo de la lista: así sale con su foto." : "Todavía no hay lista de alumnos de esta sucursal (aparece cuando el Muro de récords se abre en su tele). Escribí nombre y apellido."; };
        var sugerir = function () {
            sug.textContent = ""; var q = R.norm(alumno.value).split(" ").filter(Boolean);
            if (elegido && elegido[1] !== alumno.value) elegido = null;
            if (!q.length || elegido || !lista.length) return;
            lista.filter(function (c) { var n = " " + R.norm(c[1]); return q.every(function (w) { return n.indexOf(" " + w) >= 0; }); }).slice(0, 8).forEach(function (c) {
                sug.appendChild(el("button", { type: "button", class: "op-btn", text: c[1], onclick: function () { elegido = c; alumno.value = c[1]; sug.textContent = ""; nota.textContent = "Elegido: " + c[1] + "."; } }));
            });
        };
        alumno.addEventListener("input", sugerir);
        var sexo = el("select", {}, [el("option", { value: "", text: "Elegí…" }), el("option", { value: "H", text: "Hombres" }), el("option", { value: "M", text: "Mujeres" })]);
        var ej = el("select", {}, R.EJERCICIOS.map(function (e) { return el("option", { value: e.id, text: e.nombre + (e.u === "seg" ? " (segundos)" : " (repeticiones)") }); }));
        var marca = el("input", { type: "number", inputmode: "numeric", min: "1", step: "1", placeholder: "Ej.: 15" });
        var suc = el("input", { type: "text", maxlength: 80, list: "me-sedes", value: ult.sucursal || (M.persona && M.persona.sucursal) || "", placeholder: "Sucursal" });
        if (ult.ejercicio) ej.value = ult.ejercicio;
        suc.addEventListener("change", function () { elegido = null; deSede(); sugerir(); }); suc.addEventListener("input", function () { deSede(); });
        if (M.recSedes) deSede();
        else col("rec_alumnos").get().then(function (q) { M.recSedes = sedesBD = q.docs.map(function (d) { return d.data(); }); var dl = $("me-sedes"); if (dl && sedesBD.length) { dl.textContent = ""; sedesBD.map(function (x) { return x.nombre; }).sort().forEach(function (n) { dl.appendChild(el("option", { value: n })); }); } deSede(); }, function () { M.recSedes = sedesBD = []; deSede(); });
        var b = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar marca" });
        b.onclick = function () {
            var d = { uid: M.yo, por: (M.nombre || "").slice(0, 120), alumno: alumno.value.trim().replace(/\s+/g, " ").slice(0, 80), sexo: sexo.value, ejercicio: ej.value, marca: Number(marca.value), sucursal: suc.value.trim().slice(0, 80), fecha: hoy(), ts: ahora() };
            if (elegido && elegido[1] === alumno.value) d.key = String(elegido[0]).slice(0, 64);
            else if (lista.length && !confirm("«" + d.alumno + "» no está elegido de la lista: va a salir sin foto. ¿Guardar igual?")) return;
            var mal = R.revisar(d); if (mal) { msg(mal, "warn"); return; }
            if (!confirm(d.alumno + " · " + R.ejercicio(d.ejercicio).nombre + ": " + R.formato(d.marca, d.ejercicio) + " en " + d.sucursal + ". Va a salir en la pantalla de la sucursal. ¿Está bien?")) return;
            b.disabled = true;
            col("rec_marca").add(d).then(function (ref) { M.ultRec = { sucursal: d.sucursal, ejercicio: d.ejercicio }; (M.recs = M.recs || []).unshift(Object.assign({ id: ref.id }, d)); msg("Marca guardada. Ya sale en el muro de " + d.sucursal + ".", "ok"); pintar(); },
                function (e) { msg(errTxt(e), "bad"); b.disabled = false; });
        };
        v.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Cargar una marca" }),
            el("p", { class: "op-muted", text: "Vos viste la marca, vos la cargás. Sale en el Muro de récords de la sucursal con el nombre y la foto del alumno: elegí la sucursal y después al alumno de la lista. Plancha, parada de manos y L-sit van en segundos (2 minutos = 120)." }),
            el("datalist", { id: "me-sedes" }, sedes.map(function (x) { return el("option", { value: x }); })),
            el("div", { class: "me-form" }, [el("label", {}, ["Sucursal", suc]), el("label", { style: "grid-column:1/-1" }, ["Alumno", alumno, sug, nota]), el("label", {}, ["Categoría", sexo]), el("label", {}, ["Ejercicio", ej]), el("label", {}, ["Marca", marca])]),
            el("div", { class: "op-acc" }, [b])]));
        var caja = el("section", { class: "op-card" }, [el("h2", { text: "Mis últimas marcas cargadas" })]);
        v.appendChild(caja);
        var pintarLista = function () {
            if (!M.recs.length) { caja.appendChild(el("p", { class: "op-vacio", text: "Todavía no cargaste ninguna." })); return; }
            M.recs.slice(0, 30).forEach(function (r) {
                var e = R.ejercicio(r.ejercicio);
                caja.appendChild(el("div", { class: "me-dia" }, [el("b", { text: String(r.fecha).slice(8, 10) + "/" + String(r.fecha).slice(5, 7) }), el("span", { text: r.alumno + " · " + (e ? e.nombre : r.ejercicio) + ": " + R.formato(r.marca, e) + " · " + r.sucursal }),
                    el("button", { type: "button", class: "op-btn", text: "Borrar", onclick: function () { if (!confirm("¿Borrar esta marca? Sale del muro.")) return; col("rec_marca").doc(r.id).delete().then(function () { M.recs = M.recs.filter(function (x) { return x.id !== r.id; }); msg("Marca borrada.", "ok"); pintar(); }, function (er) { msg(errTxt(er), "bad"); }); } })]));
            });
        };
        if (M.recs) pintarLista();
        else docs(col("rec_marca").where("uid", "==", M.yo)).then(function (l) { M.recs = l.sort(function (a, b) { return String(b.ts).localeCompare(String(a.ts)); }); pintarLista(); },
            function (e) { M.recs = null; caja.appendChild(el("p", { class: "op-msg is-warn", text: e && e.code === "permission-denied" ? "Todavía no está habilitado guardar marcas en la base (falta publicar el permiso). Avisale a Dirección." : errTxt(e) })); });
    }

    function tabs() {
        var t = $("me-tabs"); t.textContent = "";
        [["hoy", "Hoy"], ["semana", "Mi semana"], ["records", "Récords de alumnos"], ["premios", "Premios y reconocimientos"], ["foto", "Mi foto"]].forEach(function (x) {
            var on = M.vista === x[0], b = el("button", { type: "button", role: "tab", class: on ? "is-on" : "", "aria-selected": on ? "true" : "false", text: x[1] });
            b.onclick = function () { M.vista = x[0]; pintar(); }; t.appendChild(b);
        });
    }
    function pintar() {
        tabs(); var v = $("me-vista"); v.textContent = "";
        var gane = M.misPremios.filter(function (g) { return g.mes >= mesAnterior(hoy().slice(0, 7)); })[0];
        if (gane && M.vista !== "premios") v.appendChild(el("button", { type: "button", class: "op-msg is-ok", style: "text-align:left;cursor:pointer;border:0", onclick: function () { M.vista = "premios"; pintar(); } }, ["🏆 ¡Sos el trabajador del mes de " + gane.sucursal + "! Tocá acá para bajar tu arte."]));
        ({ hoy: vistaHoy, semana: vistaSemana, records: vistaRecords, premios: vistaPremios, foto: vistaFoto }[M.vista] || vistaHoy)(v);
        v.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "También tenés" }), el("div", { class: "me-links" }, [
            el("a", { class: "op-btn is-fuerte", href: "embajadores.html" + SUF + "#nivel", text: "Mi nivel y cuánto gano" }),
            el("a", { class: "op-btn", href: "denuncia.html" + SUF, text: "Denuncia anónima" })])]));
    }

    /* ---------- una clase, ejercicio por ejercicio ---------- */
    function detalleClase(c) {
        var box = el("div", {});
        if (c.objetivo) box.appendChild(el("p", { class: "op-muted", text: c.objetivo }));
        (c.bloques || []).forEach(function (b) {
            box.appendChild(el("div", { class: "me-bloque" }, [el("h3", { text: b.titulo })].concat((b.ejercicios || []).map(function (x) {
                var dosis = [x.series ? x.series + " ×" : "", x.reps].filter(Boolean).join(" ");
                return el("div", { class: "me-ej" }, [el("b", { text: x.nombre }), el("span", { class: "me-dosis", text: dosis || "" }),
                    (x.descanso || x.nota || x.video) ? el("small", {}, [x.descanso ? "Descanso " + x.descanso : "", x.descanso && x.nota ? " · " : "", x.nota || "", x.video ? " · " : "", x.video ? el("a", { href: x.video, target: "_blank", rel: "noopener", text: "Ver video ↗" }) : null]) : null]);
            }))));
        });
        return box;
    }
    function vistaHoy(v) {
        var h = hoy(), id = C.claseDelDia(M.plan, h), c = id ? M.clases[id] : null, w = C.diaSemana(h);
        if (!M.plan) { v.appendChild(el("p", { class: "op-vacio", text: "Tu supervisor todavía no publicó el plan de clases." })); return; }
        if (w === 0 || !c) { v.appendChild(el("section", { class: "me-hoy" }, [el("span", { class: "op-eyebrow", text: fecha(h) }), el("h2", { text: w === 0 ? "Hoy es domingo: a descansar" : "Hoy no hay clase en el plan" }), el("p", { class: "op-muted", text: "Mirá «Mi semana» para preparar las próximas." })])); return; }
        v.appendChild(el("section", { class: "me-hoy" }, [el("span", { class: "op-eyebrow", text: fecha(h) + " · semana " + C.semanaDelCiclo(M.plan, h) + " del plan" }), el("h2", { text: c.nombre }),
            el("div", {}, [el("span", { class: "op-chip", text: C.NIVELES[c.nivel] || "" }), " ", el("span", { class: "op-chip", text: (c.duracion || 60) + " min" })]), detalleClase(c)]));
        /* Clase dada */
        var mias = M.dadas.filter(function (d) { return d.fecha === h; });
        var suc = el("input", { type: "text", maxlength: 80, value: (M.persona && M.persona.sucursal) || "", placeholder: "Sucursal" });
        var tur = el("select", {}, TURNOS.map(function (t) { return el("option", { value: t, text: t }); }));
        var hh = +new Intl.DateTimeFormat("en-GB", { timeZone: PY ? "America/Asuncion" : "America/La_Paz", hour: "2-digit", hour12: false }).format(new Date());
        tur.value = hh < 11 ? "Mañana" : hh < 14 ? "Mediodía" : hh < 18 ? "Tarde" : "Noche";
        var alu = el("input", { type: "number", min: 0, max: 300, inputmode: "numeric", placeholder: "Ej.: 15" });
        var nota = el("input", { type: "text", maxlength: 300, placeholder: "Opcional: algo para tu supervisor (falta una barra, etc.)" });
        var btn = el("button", { type: "button", class: "op-btn is-fuerte", text: "✓ Clase dada" });
        btn.onclick = function () {
            if (suc.value.trim().length < 2) { msg("Escribí la sucursal.", "warn"); return; }
            var n = parseInt(alu.value, 10); if (!(n >= 0 && n <= 300)) { msg("Poné cuántos alumnos vinieron.", "warn"); return; }
            btn.disabled = true;
            var d = { uid: M.yo, nombre: M.nombre || (M.persona && M.persona.nombre) || "", fecha: h, clase: id, clase_nombre: c.nombre.slice(0, 80), sucursal: suc.value.trim().slice(0, 80), turno: tur.value, alumnos: n, nota: nota.value.trim() || null, ts: ahora() };
            col("cl_dada").add(d).then(function (ref) { M.dadas.push(Object.assign({ id: ref.id }, d)); msg("¡Clase registrada! " + (mias.length + 1) + " hoy. Suma para tu puntaje del mes.", "ok"); pintar(); }, function (e) { msg(errTxt(e), "bad"); btn.disabled = false; });
        };
        v.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "¿Diste la clase?" }),
            el("p", { class: "op-muted", text: "Marcala al terminar cada turno: cuenta para tu puntaje del mes y para el trabajador del mes." }),
            el("div", { class: "me-form" }, [el("label", {}, ["Sucursal", suc]), el("label", {}, ["Turno", tur]), el("label", {}, ["Alumnos", alu]), el("label", { style: "grid-column:1/-1" }, ["Nota", nota])]),
            el("div", { class: "op-acc", style: "margin-top:10px" }, [btn]),
            mias.length ? el("p", { class: "me-ok", text: "Hoy ya marcaste: " + mias.map(function (d) { return d.turno + " en " + d.sucursal + " (" + d.alumnos + " alumnos)"; }).join(" · ") }) : null]));
    }

    function vistaSemana(v) {
        if (!M.plan) { v.appendChild(el("p", { class: "op-vacio", text: "Tu supervisor todavía no publicó el plan de clases." })); return; }
        var h = hoy(), dadas = {}; M.dadas.forEach(function (d) { dadas[d.fecha] = (dadas[d.fecha] || 0) + 1; });
        var card = el("section", { class: "op-card" }, [el("h2", { text: "Mi semana" })]);
        C.semana(M.plan, h).forEach(function (d) {
            var c = d.clase ? M.clases[d.clase] : null, abierto = M.abierto === d.fecha;
            card.appendChild(el("div", { class: "me-dia" + (d.fecha === h ? " is-hoy" : "") }, [el("b", { text: d.dia + (d.fecha === h ? " (hoy)" : "") }), el("span", { text: c ? c.nombre + " · " + (C.NIVELES[c.nivel] || "") : "Sin clase" }),
                el("span", {}, [dadas[d.fecha] ? el("span", { class: "me-ok", text: "✓ " + dadas[d.fecha] + (dadas[d.fecha] > 1 ? " clases" : " clase") + " " }) : null,
                    c ? el("button", { type: "button", class: "op-link", text: abierto ? "Cerrar" : "Ver", onclick: function () { M.abierto = abierto ? null : d.fecha; pintar(); } }) : null])]));
            if (abierto && c) card.appendChild(detalleClase(c));
        });
        var mes = h.slice(0, 7), delMes = M.dadas.filter(function (d) { return d.fecha.slice(0, 7) === mes; });
        card.appendChild(el("p", { class: "op-muted", text: "Este mes marcaste " + delMes.length + " clase" + (delMes.length === 1 ? "" : "s") + " con " + delMes.reduce(function (t, d) { return t + (Number(d.alumnos) || 0); }, 0) + " alumnos en total." }));
        v.appendChild(card);
    }

    function vistaPremios(v) {
        var mes = hoy().slice(0, 7), ant = mesAnterior(mes);
        /* Si ganó: su arte. */
        var gane = M.misPremios.filter(function (g) { return g.mes >= ant; })[0];
        if (gane) {
            var caja = el("div", { class: "me-arte" });
            var sec = el("section", { class: "me-gano" }, [el("span", { class: "op-eyebrow", text: C.nombreMes(gane.mes) }), el("h2", { text: "¡Sos el trabajador del mes de " + gane.sucursal + "!" }),
                el("p", { class: "op-muted", text: gane.motivo || "" }),
                el("p", { class: "op-muted", text: M.foto ? "Bajá tu arte y subilo a tus historias y a tu feed. Etiquetá a la cuenta oficial: la vamos a compartir." : "Subí tu foto en «Mi foto» y tu arte aparece acá con tu cara." }), caja]);
            [["historia", "Historia"], ["post", "Post"]].forEach(function (f) {
                var cv = el("canvas", { "aria-label": f[1] });
                ARTE.dibujar(cv, { formato: f[0], foto: M.foto, nombre: gane.nombre, sucursal: gane.sucursal, mes: C.nombreMes(gane.mes), pais: PAIS });
                caja.appendChild(el("div", { style: "display:flex;flex-direction:column;gap:6px" }, [cv, el("button", { type: "button", class: "op-btn is-fuerte", text: "Bajar " + f[1], onclick: function () { ARTE.bajar(cv, "trabajador-del-mes-" + f[0]); } })]));
            });
            v.appendChild(sec);
        }
        /* Qué se gana este mes. */
        var pr = el("section", { class: "op-card" }, [el("h2", { text: "Este mes se gana · " + C.nombreMes(mes) })]);
        if (M.premio && M.premio.items.length) {
            var tit = {}; C.PREMIOS.forEach(function (p) { tit[p.tipo] = p.titulo; });
            pr.appendChild(el("p", { class: "op-muted", text: "El trabajador del mes de cada sucursal se lleva:" }));
            pr.appendChild(el("div", { class: "me-premios" }, M.premio.items.map(function (x) { return el("div", { class: "me-premio" }, [el("i", { text: tit[x.tipo] || "" }), x.texto]); })));
            if (M.premio.mayor) pr.appendChild(el("p", { class: "op-msg is-ok", text: "Premio mayor del trimestre para el mejor del país: " + M.premio.mayor }));
            if (M.premio.nota) pr.appendChild(el("p", { class: "op-muted", text: M.premio.nota }));
        } else pr.appendChild(el("p", { class: "op-muted", text: "Dirección todavía no cargó el premio de este mes. Igual cada clase que das ya suma." }));
        pr.appendChild(el("p", { class: "op-muted", text: "Cómo se gana: más alumnos y que vuelvan, dar las clases del plan y marcarlas, la calificación de tu supervisor y traer comunidad (referidos, eventos, capacitaciones)." }));
        v.appendChild(pr);
        /* Trabajadores del mes. */
        [mes, ant].forEach(function (m) {
            var l = M.ganadores.filter(function (g) { return g.mes === m; }).sort(function (a, b) { return a.sucursal.localeCompare(b.sucursal); });
            if (!l.length) return;
            v.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Trabajadores del mes · " + C.nombreMes(m) }), el("ul", { style: "margin:0;padding-left:18px;line-height:1.9" }, l.map(function (g) {
                return el("li", {}, [el("b", { text: g.sucursal + ": " }), g.nombre + (g.uid === M.yo ? " (¡vos!)" : "")]);
            }))]));
        });
        if (M.misPremios.length) v.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Mis reconocimientos" }), el("ul", { style: "margin:0;padding-left:18px;line-height:1.9" }, M.misPremios.map(function (g) {
            return el("li", { text: "Trabajador del mes · " + C.nombreMes(g.mes) + " · " + g.sucursal });
        }))]));
    }

    function vistaFoto(v) {
        var card = el("section", { class: "op-card" }, [el("h2", { text: "Mi foto" }),
            el("p", { class: "op-muted", text: "Es la foto de tu arte si salís trabajador del mes (Instagram y el cuadro impreso). Mejor: entrenando o en pose, cuerpo entero o de la cintura para arriba, con buena luz y la polera de Calistenia." })]);
        var prev = el("div", { class: "me-foto" }, [M.foto ? el("img", { src: M.foto, alt: "Tu foto" }) : el("p", { class: "op-muted", text: "Todavía no subiste tu foto." })]);
        var file = el("input", { type: "file", accept: "image/*", "aria-label": "Elegir foto" });
        var ok = el("input", { type: "checkbox" });
        var btn = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar mi foto" });
        var nueva = null;
        file.onchange = function () { if (!file.files[0]) return; msg("Preparando la foto…"); ARTE.achicarFoto(file.files[0]).then(function (d) { nueva = d; prev.textContent = ""; prev.appendChild(el("img", { src: d, alt: "Tu foto" })); msg(""); }, function (e) { msg(e.message, "bad"); }); };
        btn.onclick = function () {
            if (!nueva) { msg("Elegí una foto primero.", "warn"); return; }
            if (!ok.checked) { msg("Marcá que autorizás usar tu foto.", "warn"); return; }
            btn.disabled = true;
            col("cl_foto").doc(M.yo).set({ img: nueva, nombre: (M.nombre || "").slice(0, 120), fecha: ahora() }).then(function () { M.foto = nueva; msg("Foto guardada.", "ok"); pintar(); }, function (e) { msg(errTxt(e), "bad"); btn.disabled = false; });
        };
        card.appendChild(prev);
        card.appendChild(el("div", { class: "me-form", style: "margin-top:10px" }, [el("label", {}, ["Elegí o sacá una foto", file])]));
        card.appendChild(el("label", { style: "display:flex;gap:8px;align-items:flex-start;font-size:13px;color:var(--kt-D6D8DC);margin-top:8px" }, [ok, "Autorizo a Calistenia Company a usar esta foto en mis reconocimientos, en redes sociales y en el cuadro impreso."]));
        card.appendChild(el("div", { class: "op-acc", style: "margin-top:10px" }, [btn]));
        v.appendChild(card);
    }

    /* ---------- arranque ---------- */
    if (PY) $("me-eyebrow").textContent = "Calistenia Company · Paraguay · Entrenadores";
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    var h0 = (location.hash || "").replace("#", ""); if (["hoy", "semana", "records", "premios", "foto"].indexOf(h0) >= 0) M.vista = h0;
    CMFB.listo.then(function () {
        var cl = (CMFB.estado && CMFB.estado.claims) || {}, personal = !!(CMFB.estado && CMFB.estado.usuario && cl.ref === 1 && Number(cl.vence) > Date.now());
        if (!CMFB.sesionVigente() && !personal) {
            msg("Entrá con tu usuario del ERP para ver tu entrenamiento.", "warn");
            $("me-vista").appendChild(el("p", {}, [el("a", { class: "op-btn is-fuerte", href: "referidos.html" + SUF, text: "Entrar con mi usuario del ERP" })]));
            $("me-vista").appendChild(el("p", { class: "op-muted", text: "Después de entrar, volvé a esta página (guardala en el inicio de tu celular)." }));
            return;
        }
        M.yo = CMFB.usuarioKey(); M.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        var qn = $("cm-quien"); if (qn) qn.textContent = "Hola, " + (M.nombre || "").split(" ")[0];
        msg("Cargando…");
        return cargar().then(function () { msg(""); pintar(); }, function (e) { msg(errTxt(e), "bad"); });
    });
})();
