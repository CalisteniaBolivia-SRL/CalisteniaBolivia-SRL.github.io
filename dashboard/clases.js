/* =====================================================================================================
   Plan de clases · pantalla de los supervisores (head coach), Dirección y RRHH. Bolivia y Paraguay (?pais=paraguay).
   - Biblioteca: cada clase con sus bloques y ejercicios (series, repeticiones, descanso, video).
   - Plan semanal: un ciclo de 1 a 4 semanas, lunes a sábado, igual para todas las sedes.
   - Cumplimiento: qué clases marcaron «dada» los entrenadores, con sus notas.
   - Trabajador del mes: uno por sucursal, con su arte (historia, post e impreso) y el aviso a Marketing.
   - Premios del mes: lo que se gana cada mes (Dirección y RRHH), con ideas para rotar.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", C = window.CLASES, PAIS = PY ? "Paraguay" : "Bolivia";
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
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario del ERP no tiene permiso para esto en /centro_mando" + (PY ? " de Paraguay" : "") + "." : (e && e.message) || String(e); }
    function db() { return firebase.firestore(); }
    function col(n) { return db().collection((PY ? "py_" : "") + n); }
    function ahora() { return new Date().toISOString(); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: PY ? "America/Asuncion" : "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    function fecha(iso) { var d = new Date(String(iso).slice(0, 10) + "T12:00:00"); return isNaN(d) ? "" : d.toLocaleDateString(PY ? "es-PY" : "es-BO", { weekday: "short", day: "numeric", month: "short" }); }
    function docs(q) { return q.get().then(function (s) { return s.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }); }); }
    function parse(t, def) { try { return JSON.parse(t); } catch (e) { return def; } }

    var M = { vista: "biblioteca", clases: [], plan: null, editar: null, personas: [], ganadores: [], premio: null, mes: hoy().slice(0, 7), periodo: "semana", dadas: [], arte: null,
        puedeArmar: false, puedePremios: false, yo: "", nombre: "" };

    /* ---------- datos ---------- */
    function cargar() {
        return Promise.all([
            docs(col("cl_clase")).then(function (l) { M.clases = l.map(function (c) { return Object.assign(c, { bloques: parse(c.json, []) }); }).sort(function (a, b) { return a.nombre.localeCompare(b.nombre); }); }),
            col("cl_plan").doc("actual").get().then(function (d) { M.plan = d.exists ? { inicio: d.data().inicio, semanas: parse(d.data().json, []), por: d.data().por, fecha: d.data().fecha } : null; }),
            docs(col("car_persona")).then(function (l) { M.personas = l.filter(function (p) { return p.activo !== false; }); }, function () { M.personas = []; })
        ]);
    }
    function clase(id) { return M.clases.filter(function (c) { return c.id === id; })[0] || null; }

    /* ---------- pestañas ---------- */
    function tabs() {
        var t = $("pc-tabs"); t.textContent = "";
        [["biblioteca", "Biblioteca de clases"], ["plan", "Plan semanal"], ["cumplimiento", "Cumplimiento"], ["ganador", "Trabajador del mes"], ["premios", "Premios del mes"]].forEach(function (x) {
            var on = M.vista === x[0], b = el("button", { type: "button", role: "tab", class: on ? "is-on" : "", "aria-selected": on ? "true" : "false", text: x[1] });
            b.onclick = function () { M.vista = x[0]; M.editar = null; try { history.replaceState(null, "", location.search + "#" + x[0]); } catch (e) {} pintar(); }; t.appendChild(b);
        });
    }
    function pintar() {
        tabs(); var v = $("pc-vista"); v.textContent = "";
        ({ biblioteca: M.editar ? vistaEditor : vistaBiblioteca, plan: vistaPlan, cumplimiento: vistaCumplimiento, ganador: vistaGanador, premios: vistaPremios }[M.vista] || vistaBiblioteca)(v);
    }

    /* ---------- biblioteca ---------- */
    function guardarClase(id, c, activo) {
        var d = { nombre: c.nombre, nivel: c.nivel, duracion: c.duracion, objetivo: c.objetivo || null, json: JSON.stringify(c.bloques), activo: activo !== false, por: M.nombre || M.yo, fecha: ahora() };
        var ref = id ? col("cl_clase").doc(id) : col("cl_clase").doc();
        return ref.set(d).then(function () { return ref.id; });
    }
    function vistaBiblioteca(v) {
        var cab = el("section", { class: "op-card" }, [el("h2", { text: "Biblioteca de clases" }),
            el("p", { class: "op-muted", text: "Cada clase se arma una vez y se usa en el plan de todas las sedes. Los entrenadores la ven en su celular con cada ejercicio, series, repeticiones y video." })]);
        var acc = el("div", { class: "op-acc" });
        if (M.puedeArmar) {
            acc.appendChild(el("button", { type: "button", class: "op-btn is-fuerte", text: "+ Nueva clase", onclick: function () { M.editar = { id: null, c: { nombre: "", nivel: "todos", duracion: 60, objetivo: "", bloques: [{ titulo: "Calentamiento", ejercicios: [{}] }, { titulo: "Principal", ejercicios: [{}] }, { titulo: "Final", ejercicios: [{}] }] } }; pintar(); } }));
            if (!M.clases.length) acc.appendChild(el("button", { type: "button", class: "op-btn", text: "Cargar 3 clases de ejemplo", onclick: function (e) {
                e.target.disabled = true;
                Promise.all(C.EJEMPLOS.map(function (x) { return guardarClase(null, C.limpiarClase(x)); })).then(cargar).then(function () { msg("Clases de ejemplo cargadas: editalas a gusto.", "ok"); pintar(); }, function (er) { msg(errTxt(er), "bad"); e.target.disabled = false; });
            } }));
        }
        cab.appendChild(acc); v.appendChild(cab);
        if (!M.clases.length) { v.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay clases." })); return; }
        var usadas = {}; ((M.plan && M.plan.semanas) || []).forEach(function (s) { Object.keys(s).forEach(function (k) { usadas[s[k]] = 1; }); });
        v.appendChild(el("div", { class: "pc-grid" }, M.clases.map(function (c) {
            var n = C.minutosEjercicios(c);
            return el("article", { class: "pc-clase" + (c.activo === false ? " is-off" : "") }, [
                el("div", {}, [el("span", { class: "pc-chip", text: C.NIVELES[c.nivel] || c.nivel }), el("span", { class: "pc-chip", text: (c.duracion || 60) + " min" }), usadas[c.id] ? el("span", { class: "pc-chip", text: "En el plan" }) : null]),
                el("h3", { text: c.nombre }), c.objetivo ? el("p", { class: "op-muted", text: c.objetivo }) : null,
                el("p", { class: "op-muted", text: c.bloques.map(function (b) { return b.titulo; }).join(" · ") + " · " + n + " ejercicio" + (n === 1 ? "" : "s") }),
                M.puedeArmar ? el("div", { class: "op-acc" }, [
                    el("button", { type: "button", class: "op-btn", text: "Editar", onclick: function () { M.editar = { id: c.id, c: JSON.parse(JSON.stringify(c)) }; pintar(); } }),
                    el("button", { type: "button", class: "op-btn", text: "Duplicar", onclick: function () { var x = JSON.parse(JSON.stringify(c)); x.nombre = c.nombre + " (copia)"; M.editar = { id: null, c: x }; pintar(); } }),
                    el("button", { type: "button", class: "op-btn", text: c.activo === false ? "Reactivar" : "Archivar", onclick: function () { guardarClase(c.id, c, c.activo === false).then(cargar).then(pintar, function (e) { msg(errTxt(e), "bad"); }); } })]) : null
            ]);
        })));
    }
    function vistaEditor(v) {
        var E = M.editar, c = E.c;
        var nom = el("input", { type: "text", maxlength: 80, value: c.nombre || "", placeholder: "Ej.: Empuje y tracción" });
        var niv = el("select", {}, Object.keys(C.NIVELES).map(function (k) { return el("option", { value: k, text: C.NIVELES[k] }); })); niv.value = c.nivel || "todos";
        var dur = el("input", { type: "number", min: 10, max: 180, step: 5, value: String(c.duracion || 60) });
        var obj = el("input", { type: "text", maxlength: 300, value: c.objetivo || "", placeholder: "Qué se trabaja en esta clase" });
        var leer = function () { c.nombre = nom.value; c.nivel = niv.value; c.duracion = dur.value; c.objetivo = obj.value; };
        var card = el("section", { class: "op-card" }, [el("h2", { text: E.id ? "Editar clase" : "Nueva clase" }),
            el("div", { class: "pc-form" }, [el("label", {}, ["Nombre", nom]), el("label", {}, ["Nivel", niv]), el("label", {}, ["Duración (min)", dur]), el("label", {}, ["Objetivo", obj])])]);
        c.bloques.forEach(function (b, bi) {
            var tit = el("input", { type: "text", maxlength: 60, value: b.titulo || "", "aria-label": "Nombre del bloque", style: "font-weight:700" });
            tit.oninput = function () { b.titulo = tit.value; };
            var bl = el("div", { class: "pc-bloque" }, [el("div", { class: "op-acc" }, [tit, el("button", { type: "button", class: "op-link", text: "Quitar bloque", onclick: function () { leer(); c.bloques.splice(bi, 1); pintar(); } })]),
                el("div", { class: "pc-ej op-muted", style: "font-size:11px" }, ["Ejercicio", "Series", "Reps / tiempo", "Descanso", "Video (link)", "Nota", ""].map(function (t) { return el("span", { text: t }); }))]);
            b.ejercicios.forEach(function (x, xi) {
                var campo = function (k, ph, max) { var i = el("input", { type: "text", maxlength: max || 80, value: x[k] || "", placeholder: ph, "aria-label": ph }); i.oninput = function () { x[k] = i.value; }; return i; };
                bl.appendChild(el("div", { class: "pc-ej" }, [campo("nombre", "Dominadas"), campo("series", "4", 10), campo("reps", "8", 20), campo("descanso", "90 s", 20), campo("video", "https://…", 300), campo("nota", "Escápulas activas", 200),
                    el("button", { type: "button", class: "op-link", text: "✕", "aria-label": "Quitar ejercicio", onclick: function () { leer(); b.ejercicios.splice(xi, 1); pintar(); } })]));
            });
            bl.appendChild(el("div", {}, [el("button", { type: "button", class: "op-btn", text: "+ Ejercicio", onclick: function () { leer(); b.ejercicios.push({}); pintar(); } })]));
            card.appendChild(bl);
        });
        card.appendChild(el("div", { class: "op-acc" }, [
            el("button", { type: "button", class: "op-btn", text: "+ Bloque", onclick: function () { leer(); c.bloques.push({ titulo: "Bloque", ejercicios: [{}] }); pintar(); } }),
            el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar clase", onclick: function (e) {
                leer(); var errs = C.validarClase(c); if (errs.length) { msg(errs[0], "warn"); return; }
                e.target.disabled = true;
                guardarClase(E.id, C.limpiarClase(c), c.activo !== false).then(cargar).then(function () { M.editar = null; msg("Clase guardada.", "ok"); pintar(); }, function (er) { msg(errTxt(er), "bad"); e.target.disabled = false; });
            } }),
            el("button", { type: "button", class: "op-btn", text: "Cancelar", onclick: function () { M.editar = null; pintar(); } })]));
        v.appendChild(card);
    }

    /* ---------- plan semanal ---------- */
    function vistaPlan(v) {
        var h = hoy(), plan = M.plan || { inicio: C.lunesDe(h), semanas: [{}] };
        var borrador = { inicio: plan.inicio || C.lunesDe(h), semanas: JSON.parse(JSON.stringify(plan.semanas && plan.semanas.length ? plan.semanas : [{}])) };
        var activas = M.clases.filter(function (c) { return c.activo !== false; });
        var card = el("section", { class: "op-card" }, [el("h2", { text: "Plan semanal · todas las sedes" }),
            el("p", { class: "op-muted", text: "Elegí la clase de cada día. Si armás varias semanas, el ciclo se repite solo desde la fecha de inicio. " + (M.plan ? "Hoy es la semana " + C.semanaDelCiclo(M.plan, h) + " del ciclo." : "Todavía no hay plan publicado.") })]);
        if (!activas.length) { card.appendChild(el("p", { class: "op-vacio", text: "Primero armá clases en la Biblioteca." })); v.appendChild(card); return; }
        var ini = el("input", { type: "date", value: borrador.inicio }), nSem = el("select", {}, [1, 2, 3, 4].map(function (n) { return el("option", { value: n, text: n + (n === 1 ? " semana" : " semanas") }); }));
        nSem.value = String(borrador.semanas.length);
        card.appendChild(el("div", { class: "pc-form" }, [el("label", {}, ["Inicio del ciclo (lunes)", ini]), el("label", {}, ["Largo del ciclo", nSem])]));
        var grilla = el("div", { style: "display:flex;flex-direction:column;gap:8px;margin-top:10px" });
        var dibujarGrilla = function () {
            grilla.textContent = "";
            var semHoy = M.plan ? C.semanaDelCiclo(M.plan, h) : 0, wHoy = C.diaSemana(h);
            grilla.appendChild(el("div", { class: "pc-sem" }, [el("span")].concat([1, 2, 3, 4, 5, 6].map(function (d) { return el("b", { text: C.DIAS[d] }); }))));
            borrador.semanas.forEach(function (s, si) {
                grilla.appendChild(el("div", { class: "pc-sem" }, [el("b", { text: "Semana " + (si + 1) })].concat([1, 2, 3, 4, 5, 6].map(function (d) {
                    var sel = el("select", { "aria-label": "Semana " + (si + 1) + " " + C.DIAS[d], class: semHoy === si + 1 && wHoy === d ? "is-hoy" : "" }, [el("option", { value: "", text: "— Sin clase —" })].concat(activas.map(function (c) { return el("option", { value: c.id, text: c.nombre + " · " + (C.NIVELES[c.nivel] || "") }); })));
                    sel.value = s[String(d)] || ""; sel.disabled = !M.puedeArmar;
                    sel.onchange = function () { if (sel.value) s[String(d)] = sel.value; else delete s[String(d)]; };
                    return sel;
                }))));
            });
        };
        nSem.onchange = function () { var n = +nSem.value; while (borrador.semanas.length < n) borrador.semanas.push(JSON.parse(JSON.stringify(borrador.semanas[borrador.semanas.length - 1] || {}))); borrador.semanas.length = n; dibujarGrilla(); };
        dibujarGrilla(); card.appendChild(grilla);
        if (M.puedeArmar) card.appendChild(el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn is-fuerte", text: "Publicar el plan", onclick: function (e) {
            borrador.inicio = C.lunesDe(ini.value || h); e.target.disabled = true;
            col("cl_plan").doc("actual").set({ json: JSON.stringify(borrador.semanas), inicio: borrador.inicio, por: M.nombre || M.yo, fecha: ahora() })
                .then(cargar).then(function () { msg("Plan publicado: los entrenadores ya ven su clase de hoy.", "ok"); pintar(); }, function (er) { msg(errTxt(er), "bad"); e.target.disabled = false; });
        } })]));
        if (M.plan && M.plan.por) card.appendChild(el("p", { class: "op-muted", text: "Último cambio: " + M.plan.por + " · " + fecha(M.plan.fecha) }));
        v.appendChild(card);
        /* Vista previa: la semana actual, como la ve el entrenador. */
        if (M.plan) v.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Esta semana" }), el("ul", { class: "op-muted", style: "margin:0;padding-left:18px;line-height:1.8" }, C.semana(M.plan, h).map(function (d) {
            var c = clase(d.clase); return el("li", {}, [el("b", { text: d.dia + " " + fecha(d.fecha).replace(/^\S+\s/, "") + ": " }), c ? c.nombre + " (" + (C.NIVELES[c.nivel] || "") + ")" : "sin clase"]);
        }))]));
    }

    /* ---------- cumplimiento ---------- */
    function rango() {
        var h = hoy();
        if (M.periodo === "semana") return [C.lunesDe(h), h, "esta semana"];
        if (M.periodo === "mes") return [h.slice(0, 8) + "01", h, "este mes"];
        var d = new Date(h.slice(0, 8) + "01T12:00:00Z"); d.setUTCDate(0); var fin = d.toISOString().slice(0, 10);
        return [fin.slice(0, 8) + "01", fin, "el mes anterior"];
    }
    function vistaCumplimiento(v) {
        var r = rango(), card = el("section", { class: "op-card" }, [el("h2", { text: "Clases dadas · " + r[2] })]);
        var sel = el("select", { "aria-label": "Período" }, [["semana", "Esta semana"], ["mes", "Este mes"], ["anterior", "Mes anterior"]].map(function (o) { return el("option", { value: o[0], text: o[1] }); }));
        sel.value = M.periodo; sel.onchange = function () { M.periodo = sel.value; M.dadas = null; pintar(); };
        card.appendChild(el("div", { class: "op-acc" }, [sel])); v.appendChild(card);
        if (!M.dadas) {
            card.appendChild(el("p", { class: "op-muted", text: "Cargando…" }));
            docs(col("cl_dada").where("fecha", ">=", r[0])).then(function (l) { M.dadas = l; pintar(); }, function (e) { msg(errTxt(e), "bad"); });
            return;
        }
        var cu = C.cumplimiento(M.dadas, r[0], r[1]);
        if (!cu.personas.length) { card.appendChild(el("p", { class: "op-vacio", text: "Nadie marcó «Clase dada» en " + r[2] + "." })); return; }
        var tabla = function (cols, filas) { return el("div", { style: "overflow-x:auto" }, [el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, cols.map(function (c) { return el("th", { text: c }); }))]), el("tbody", {}, filas)])]); };
        card.appendChild(tabla(["Entrenador", "Clases dadas", "Días", "Alumnos", "Promedio por clase", "Sucursales"], cu.personas.map(function (p) {
            return el("tr", {}, [el("td", {}, [el("b", { text: p.nombre })]), el("td", { text: String(p.clases) }), el("td", { text: String(p.diasDados) }), el("td", { text: String(p.alumnos) }), el("td", { text: String(p.promedio) }), el("td", { text: p.sucursales.join(", ") })]);
        })));
        v.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Por sucursal" }), tabla(["Sucursal", "Clases", "Alumnos", "Entrenadores"], cu.sucursales.map(function (s) {
            return el("tr", {}, [el("td", { text: s.sucursal }), el("td", { text: String(s.clases) }), el("td", { text: String(s.alumnos) }), el("td", { text: String(s.entrenadores) })]);
        }))]));
        var notas = []; cu.personas.forEach(function (p) { p.notas.forEach(function (n) { notas.push(Object.assign({ nombre: p.nombre }, n)); }); });
        if (notas.length) v.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Lo que avisaron los entrenadores" }), el("ul", { style: "margin:0;padding-left:18px;line-height:1.7" }, notas.sort(function (a, b) { return b.fecha.localeCompare(a.fecha); }).slice(0, 40).map(function (n) {
            return el("li", {}, [el("b", { text: n.nombre }), " · " + fecha(n.fecha) + (n.sucursal ? " · " + n.sucursal : "") + ": " + n.nota]);
        }))]));
    }

    /* ---------- trabajador del mes ---------- */
    function cargarMes() {
        /* Propuesta automática del mes (Automatizaciones · entrenador del mes): si no se puede leer, se sigue sin ella. */
        var prop = col("auto_entrenador").doc(M.mes).get().then(function (d) { return d.exists ? d.data() : null; }, function () { return null; });
        return Promise.all([docs(col("cl_ganador").where("mes", "==", M.mes)), col("cl_premio").doc(M.mes).get(), prop]).then(function (a) {
            M.ganadores = a[0]; M.premio = a[1].exists ? Object.assign({ items: parse(a[1].data().json, []) }, a[1].data()) : null; M.propuesta = a[2];
        });
    }
    function selectorMes(alCambiar) {
        var i = el("input", { type: "month", value: M.mes, "aria-label": "Mes" });
        i.onchange = function () { if (/^\d{4}-\d{2}$/.test(i.value)) { M.mes = i.value; M.ganadores = null; M.arte = null; alCambiar(); } };
        return i;
    }
    function vistaGanador(v) {
        var card = el("section", { class: "op-card" }, [el("h2", { text: "Trabajador del mes · " + C.nombreMes(M.mes) }),
            el("p", { class: "op-muted", text: "Uno por sucursal. Elegí a la persona y escribí por qué (lo ve en su pantalla). Al guardar queda como mérito en su historial del diamante y se avisa a Marketing para publicarlo." }),
            el("div", { class: "op-acc" }, [selectorMes(pintar)])]);
        v.appendChild(card);
        if (M.ganadores == null) { cargarMes().then(pintar, function (e) { msg(errTxt(e), "bad"); }); return; }
        if (M.premio && M.premio.items.length) card.appendChild(el("p", { class: "op-msg is-ok", text: "Este mes se gana: " + M.premio.items.map(function (x) { return x.texto; }).join(" · ") }));
        var sucs = M.personas.map(function (p) { return p.sucursal; }).concat(M.ganadores.map(function (g) { return g.sucursal; })).filter(function (s, i, a) { return s && a.indexOf(s) === i; }).sort();
        if (!sucs.length) { card.appendChild(el("p", { class: "op-vacio", text: "Cargá al personal con su sucursal en el Diamante del equipo (Configurar) para elegir al trabajador del mes de cada una." })); return; }
        sucs.forEach(function (s) {
            var g = M.ganadores.filter(function (x) { return x.sucursal === s; })[0], gente = M.personas.filter(function (p) { return p.sucursal === s; });
            var sel = el("select", { "aria-label": "Trabajador del mes de " + s }, [el("option", { value: "", text: "— Elegir —" })].concat(gente.map(function (p) { return el("option", { value: p.id, text: p.nombre + (p.cargo ? " · " + p.cargo : "") }); })));
            if (g) sel.value = g.persona;
            var mot = el("input", { type: "text", maxlength: 600, value: (g && g.motivo) || "", placeholder: "Por qué: ej. 30 % más alumnos y la mejor calificación" });
            var btn = el("button", { type: "button", class: "op-btn is-fuerte", text: g ? "Actualizar" : "Guardar", disabled: !M.puedeArmar });
            btn.onclick = function () {
                var p = M.personas.filter(function (x) { return x.id === sel.value; })[0];
                if (!p) { msg("Elegí a la persona de " + s + ".", "warn"); return; }
                if (mot.value.trim().length < 5) { msg("Escribí por qué lo eligieron: es lo que más motiva.", "warn"); return; }
                btn.disabled = true;
                var d = { mes: M.mes, sucursal: s, persona: p.id, uid: p.uid || "", nombre: p.nombre, motivo: mot.value.trim(), por: M.nombre || M.yo, fecha: ahora() };
                var nuevo = !g || g.persona !== p.id;
                col("cl_ganador").doc(M.mes + "_" + C.slug(s)).set(d).then(function () {
                    if (!nuevo) return;
                    var det = "Trabajador del mes de " + s + " · " + C.nombreMes(M.mes) + ": " + d.motivo;
                    return Promise.all([
                        col("car_evento").add({ persona: p.id, uid: p.uid || "", fecha: hoy(), tipo: "reconocimiento", detalle: det.slice(0, 600), por: M.yo, por_nombre: M.nombre, fecha_on: ahora() }).catch(function () {}),
                        col("car_publicar").add({ persona: p.id, nombre: p.nombre, cargo: p.cargo || "", sucursal: s, motivo: det.slice(0, 600), estado: "pendiente", por: M.yo, por_nombre: M.nombre, fecha_on: ahora() }).catch(function () {})
                    ]);
                }).then(cargarMes).then(function () { msg("Trabajador del mes de " + s + " guardado." + (nuevo ? " Quedó en su historial y Marketing ya tiene el aviso." : ""), "ok"); pintar(); }, function (e) { msg(errTxt(e), "bad"); btn.disabled = false; });
            };
            var ver = g ? el("button", { type: "button", class: "op-btn", text: "Ver el arte", onclick: function () { M.arte = g; pintar(); } }) : null;
            card.appendChild(el("div", { class: "pc-ganador" }, [el("b", { text: s }), sel, mot, el("div", { class: "op-acc" }, [btn, ver])]));
            var pr = propuestaDe(s);
            if (pr) {
                var quien = gente.filter(function (p) { return (p.key_entrenador && p.key_entrenador === pr.key_entrenador) || C.slug(p.nombre) === C.slug(pr.nombre); })[0];
                card.appendChild(el("div", { class: "op-acc" }, [el("span", { class: "op-muted", text: "Propuesta automática: " + pr.nombre + " · " + pr.motivo }),
                    quien && sel.value !== quien.id ? el("button", { type: "button", class: "op-btn", text: "Usar la propuesta", disabled: !M.puedeArmar, onclick: function () { sel.value = quien.id; if (!mot.value.trim()) mot.value = pr.motivo; mot.focus(); } }) : null,
                    quien ? null : el("span", { class: "op-muted", text: "(no está cargado en el Diamante con esta sucursal)" })]));
            }
        });
        if (M.arte) v.appendChild(seccionArte(M.arte));
    }
    function propuestaDe(suc) {
        var p = M.propuesta && M.propuesta.sucursales; if (!p) return null;
        var k = Object.keys(p).filter(function (x) { return C.slug(x) === C.slug(suc); })[0];
        return k ? p[k].propuesto : null;
    }
    function seccionArte(g) {
        var sec = el("section", { class: "op-card" }, [el("h2", { text: "Arte de " + g.nombre + " · " + g.sucursal })]);
        var caja = el("div", { class: "pc-arte" }); sec.appendChild(caja);
        var info = el("p", { class: "op-muted", text: "Cargando la foto…" }); sec.insertBefore(info, caja);
        (g.uid ? col("cl_foto").doc(g.uid).get().then(function (d) { return d.exists ? d.data().img : null; }, function () { return null; }) : Promise.resolve(null)).then(function (foto) {
            info.textContent = foto ? "Así lo ve el entrenador en su pantalla. Bajá el impreso para el cuadro que se entrega en la sucursal." : "Todavía no subió su foto: pedile que la suba en Mi entrenamiento → Mi foto" + (g.uid ? "." : " (y vinculá su usuario del ERP en el Diamante).");
            [["historia", "Historia"], ["post", "Post"], ["impreso", "Impreso A4"]].forEach(function (f) {
                var cv = el("canvas", { "aria-label": f[1] + " de " + g.nombre });
                ARTE.dibujar(cv, { formato: f[0], foto: foto, nombre: g.nombre, sucursal: g.sucursal, mes: C.nombreMes(g.mes), pais: PAIS });
                caja.appendChild(el("div", { style: "display:flex;flex-direction:column;gap:6px" }, [cv, el("button", { type: "button", class: "op-btn", text: "Bajar " + f[1], onclick: function () { ARTE.bajar(cv, "trabajador-del-mes-" + C.slug(g.nombre) + "-" + f[0]); } })]));
            });
        });
        return sec;
    }

    /* ---------- premios del mes ---------- */
    function vistaPremios(v) {
        var card = el("section", { class: "op-card" }, [el("h2", { text: "Premios de " + C.nombreMes(M.mes) }),
            el("p", { class: "op-muted", text: "Lo que gana el trabajador del mes de cada sucursal. Los entrenadores lo ven desde el día 1 en su pantalla: cambialo cada mes para que sorprenda. " + (M.puedePremios ? "" : "Lo cargan Dirección o RRHH.") }),
            el("div", { class: "op-acc" }, [selectorMes(pintar)])]);
        v.appendChild(card);
        if (M.ganadores == null) { cargarMes().then(pintar, function (e) { msg(errTxt(e), "bad"); }); return; }
        var elegidos = {}; ((M.premio && M.premio.items) || []).forEach(function (x) { elegidos[x.tipo + "|" + x.texto] = 1; });
        var otros = {}, cajas = [];
        var grid = el("div", { class: "pc-premios" }, C.PREMIOS.map(function (p) {
            var fs = el("fieldset", {}, [el("legend", { text: p.titulo })]);
            p.ideas.forEach(function (t) { var ch = el("input", { type: "checkbox", checked: !!elegidos[p.tipo + "|" + t], disabled: !M.puedePremios }); cajas.push([p.tipo, t, ch]); fs.appendChild(el("label", {}, [ch, t])); });
            var propio = ((M.premio && M.premio.items) || []).filter(function (x) { return x.tipo === p.tipo && p.ideas.indexOf(x.texto) < 0; }).map(function (x) { return x.texto; }).join("; ");
            otros[p.tipo] = el("input", { type: "text", maxlength: 200, value: propio, placeholder: "Otro (escribilo)", disabled: !M.puedePremios, style: "width:100%;margin-top:6px;font:inherit;font-size:13px;padding:6px 8px;background:var(--kb-0D0E10);color:var(--kt-FFFFFF);border:1px solid var(--kl-3A3E44)" });
            fs.appendChild(otros[p.tipo]); return fs;
        }));
        card.appendChild(grid);
        var mayor = el("input", { type: "text", maxlength: 300, value: (M.premio && M.premio.mayor) || "", placeholder: "Ej.: " + C.PREMIO_MAYOR.join(" · "), disabled: !M.puedePremios });
        var nota = el("input", { type: "text", maxlength: 500, value: (M.premio && M.premio.nota) || "", placeholder: "Ej.: se entrega el primer lunes del mes en la sucursal", disabled: !M.puedePremios });
        card.appendChild(el("div", { class: "pc-form", style: "margin-top:12px" }, [el("label", {}, ["Premio mayor del trimestre (" + C.trimestre(M.mes).replace("-T", " · trimestre ") + ", el mejor del país)", mayor]), el("label", {}, ["Nota para el equipo", nota])]));
        if (M.puedePremios) card.appendChild(el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar premios del mes", onclick: function (e) {
            var items = cajas.filter(function (x) { return x[2].checked; }).map(function (x) { return { tipo: x[0], texto: x[1] }; });
            Object.keys(otros).forEach(function (k) { otros[k].value.split(";").map(function (t) { return t.trim(); }).filter(Boolean).forEach(function (t) { items.push({ tipo: k, texto: t.slice(0, 120) }); }); });
            if (!items.length) { msg("Elegí al menos un premio.", "warn"); return; }
            e.target.disabled = true;
            col("cl_premio").doc(M.mes).set({ json: JSON.stringify(items), mayor: mayor.value.trim() || null, nota: nota.value.trim() || null, por: M.nombre || M.yo, fecha: ahora() })
                .then(cargarMes).then(function () { msg("Premios de " + C.nombreMes(M.mes) + " guardados: los entrenadores ya los ven.", "ok"); pintar(); }, function (er) { msg(errTxt(er), "bad"); e.target.disabled = false; });
        } })]));
    }

    /* ---------- arranque ---------- */
    if (PY) $("pc-eyebrow").textContent = "Calistenia Company · Paraguay · Supervisores";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    var h0 = (location.hash || "").replace("#", ""); if (["biblioteca", "plan", "cumplimiento", "ganador", "premios"].indexOf(h0) >= 0) M.vista = h0;
    msg("Cargando…");
    CMFB.listo.then(function () {
        var r = function (x) { return CMFB.sesionVigente() && CMFB.tieneRolPais(x); };
        M.yo = CMFB.usuarioKey(); M.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        M.puedeArmar = r("supervision") || r("direccion"); M.puedePremios = r("direccion") || r("rrhh");
        return cargar();
    }).then(function () { msg(""); pintar(); }, function (e) { msg(errTxt(e), "bad"); });
})();
