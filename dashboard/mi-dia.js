/* CRM · «Mi día»: las tareas de hoy de cada persona, de las tres listas que ya existen. Lee y marca directo en cada colección, con las reglas
   de siempre; no crea datos nuevos. Las tareas con pago o con pasos pendientes se cierran en su módulo. */
(function () {
    "use strict";
    var D = window.CRMD, L = window.MIDIA, $ = D.$, el = D.el, PRE = D.PY ? "py_" : "", E = { l: [], solo: "mias", clase: "", uid: null, F: null, nombres: {}, fallas: [], hechas: {}, abierta: {}, ocupada: {} };
    var CLASE = { atc: "ATC", administracion: "Administración", equipo: "Equipo", reclamo: "Reclamos", propuesta: "Propuestas" };
    function col(n) { return firebase.firestore().collection(PRE + n); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: D.PY ? "America/Asuncion" : "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
    function enlace(clase, key) { var py = D.PY; if (clase === "reclamo" || clase === "propuesta") return "crm-" + clase + "s.html" + (py ? "?pais=paraguay" : "") + "#ver=" + encodeURIComponent(key); return clase === "administracion" ? "tareas.html" + (py ? "?pais=paraguay" : "") : clase === "equipo" ? "equipo.html" + (py ? "?pais=paraguay" : "") : "comercial.html?vista=" + (E.F.jefe ? "jefe" : "atc") + (py ? "&pais=paraguay" : ""); }
    /* El enlace a ATC es para quien trabaja ahí: Administración y Dirección solo miran esas tareas acá. */
    function abre(clase) { return clase !== "atc" || E.F.jefe || E.F.es_atc; }
    function cargar() {
        D.msg("Cargando tus tareas…"); E.fallas = [];
        var F = E.F, leer = function (nombre, q, pasar) { return q.get().then(function (s) { return s.docs.map(function (d) { return pasar(d.id, d.data()); }).filter(Boolean); }, function () { E.fallas.push(nombre); return []; }); };
        return Promise.all([
            F.atc ? leer("ATC", col("com_tarea").where("hecha", "==", false), function (k, t) { return L.deATC(k, t, F, E.uid); }) : [],
            F.administracion ? leer("Administración", col("adm_tarea").where("estado", "==", "pendiente"), function (k, t) { return L.deAdministracion(k, t, F); }) : [],
            leer("Equipo", col("eq_tarea").where("miembros", "array-contains", E.uid), function (k, t) { return L.deEquipo(k, t, E.uid); }),
            F.reclamos ? leer("Reclamos", col("crm_reclamo").where("responsable", "==", E.uid), L.deReclamo) : [],
            F.propuestas ? leer("Propuestas", col("crm_propuesta").where("responsable", "==", E.uid), L.dePropuesta) : [],
            F.atc && (F.jefe || F.dir || F.adm) ? col("com_ejecutiva").get().then(function (s) { s.docs.forEach(function (d) { E.nombres[d.id] = d.data().nombre || ""; }); }, function () {}) : null
        ]).then(function (r) {
            E.l = [].concat(r[0], r[1], r[2], r[3], r[4]); E.hechas = {};
            if (!E.l.some(function (t) { return t.mia; }) && E.l.length && E.solo === "mias" && !E.tocado) E.solo = "sigo";
            D.msg(E.fallas.length ? "No se pudieron leer las tareas de " + E.fallas.join(" y ") + ". Actualizá para probar de nuevo." : "", E.fallas.length ? "bad" : ""); pintar();
        });
    }
    function marcar(t, hecha) {
        var f = new Date().toISOString(), c = t.clase === "atc" ? { hecha: hecha, fecha_hecha: hecha ? f : null }
            : t.clase === "equipo" ? { estado: hecha ? "hecha" : "pendiente", hecho: hecha ? f : null }
                : Object.assign(hecha ? { estado: "hecha", fecha_hecha: f, hecha_por: E.uid, hecha_nombre: CMFB.nombre() } : { estado: "pendiente", fecha_hecha: null, hecha_por: null, hecha_nombre: null }, { fecha_edicion: f, editado_por: E.uid });
        E.ocupada[t.id] = true; pintar();
        return col({ atc: "com_tarea", equipo: "eq_tarea", administracion: "adm_tarea" }[t.clase]).doc(t.key).update(c).then(function () {
            if (hecha) E.hechas[t.id] = true; else delete E.hechas[t.id];
            D.msg(hecha ? "«" + t.titulo + "» quedó hecha." : "«" + t.titulo + "» volvió a pendiente.", "ok");
        }, function (e) { D.msg(e && e.code === "permission-denied" ? "Tu usuario no puede marcar esa tarea. Pedile a quien la creó que la cierre." : "No se pudo guardar. Revisá la conexión y probá de nuevo.", "bad"); }).then(function () { delete E.ocupada[t.id]; pintar(); });
    }
    function tarjeta(t, h) {
        var hecha = !!E.hechas[t.id], larga = t.detalle.length > 160, ab = !!E.abierta[t.id], v = !hecha && t.fecha && t.fecha < h;
        var quien = t.clase === "atc" ? (t.de_todos ? "Todo el equipo de ATC" : t.mia ? "" : E.nombres[t.para] ? "Para " + E.nombres[t.para] : "") : t.quien;
        var datos = [CLASE[t.clase], quien, t.sucursal, t.pasos, t.decide ? "Espera decisión de Dirección" : ""].filter(Boolean).join(" · ");
        var check = el("input", { type: "checkbox", "aria-label": "Marcar como hecha: " + t.titulo, onchange: function () { marcar(t, check.checked); } }); check.checked = hecha; check.disabled = !!E.ocupada[t.id];
        return el("li", { class: "md-tarea" + (hecha ? " is-hecha" : ""), "data-id": t.id }, [
            t.marcar ? el("label", { class: "md-check" }, [check]) : el("span", { class: "md-check" }),
            el("div", { class: "md-texto" }, [el("b", { text: t.titulo }),
                t.detalle ? el("p", { text: larga && !ab ? t.detalle.slice(0, 150).trim() + "…" : t.detalle }) : null,
                larga ? el("button", { type: "button", class: "cd-link", text: ab ? "Ver menos" : "Ver todo", "aria-expanded": String(ab), onclick: function () { E.abierta[t.id] = !ab; pintar(); } }) : null,
                el("span", { text: datos }),
                !t.marcar && abre(t.clase) ? el("a", { href: enlace(t.clase, t.key), text: t.clase === "reclamo" ? "Abrir el reclamo" : t.clase === "propuesta" ? "Abrir la propuesta" : t.pago ? "Tiene un pago: cerrala en Tareas de Administración" : t.pasos ? "Le faltan pasos: abrila en Tareas de Administración" : "Abrir" }) : null]),
            el("div", { class: "md-lado" }, [t.fecha ? el("time", { class: v ? "is-bad" : "", datetime: t.fecha, text: t.fecha === h ? "Hoy" : D.fecha(t.fecha) }) : null, t.prioridad === "urgente" || t.prioridad === "alta" ? el("em", { class: "is-" + t.prioridad, text: t.prioridad === "urgente" ? "Urgente" : "Alta" }) : null])]);
    }
    function pintar() {
        var h = hoy(), viva = function (t) { return !E.hechas[t.id]; }, mias = E.l.filter(function (t) { return t.mia; }), sigo = E.l.filter(function (t) { return !t.mia; }), l = (E.solo === "mias" ? mias : sigo), clases = [];
        l.forEach(function (t) { if (clases.indexOf(t.clase) < 0) clases.push(t.clase); }); if (clases.indexOf(E.clase) < 0) E.clase = "";
        if (E.clase) l = l.filter(function (t) { return t.clase === E.clase; });
        var r = L.resumen(mias.filter(viva), h), tab = $("md-tabs"), foco = document.activeElement && document.activeElement.closest && document.activeElement.closest("[data-id]"), fid = foco && foco.getAttribute("data-id");
        tab.hidden = !sigo.length; tab.textContent = "";
        [["mias", "Lo mío", mias], ["sigo", "Lo que sigo", sigo]].forEach(function (x) { tab.appendChild(el("button", { type: "button", class: E.solo === x[0] ? "is-on" : "", "aria-pressed": String(E.solo === x[0]), text: x[1] + " (" + x[2].filter(viva).length + ")", onclick: function () { E.tocado = true; E.solo = x[0]; pintar(); } })); });
        var v = $("cd-vista"); v.textContent = "";
        v.appendChild(el("p", { class: "md-resumen", text: !mias.length ? "No tenés tareas pendientes." : r.total ? [r.vencidas ? r.vencidas + (r.vencidas === 1 ? " vencida" : " vencidas") : "", r.hoy ? r.hoy + " para hoy" : "", r.total + (r.total === 1 ? " pendiente" : " pendientes") + " en total"].filter(Boolean).join(" · ") : "Terminaste todo lo tuyo." }));
        if (clases.length > 1) v.appendChild(el("div", { class: "md-filtro", role: "group", "aria-label": "De qué lista" }, [""].concat(clases).map(function (c) { return el("button", { type: "button", class: E.clase === c ? "is-on" : "", "aria-pressed": String(E.clase === c), text: c ? CLASE[c] : "Todas", onclick: function () { E.clase = c; pintar(); } }); })));
        L.agrupar(l, h).forEach(function (g) { v.appendChild(el("section", { class: "md-grupo is-" + g.id }, [el("h2", {}, [g.nombre + " ", el("span", { text: String(g.tareas.filter(viva).length) })]), el("ul", {}, g.tareas.map(function (t) { return tarjeta(t, h); }))])); });
        v.appendChild(el("p", { class: "md-pie" }, [el("button", { type: "button", class: "op-btn", text: "Actualizar", onclick: cargar }), el("a", { href: enlace("equipo"), text: "Pedir una tarea a alguien del equipo" }), E.F.administracion ? el("a", { href: enlace("administracion"), text: "Tareas de Administración" }) : null]));
        if (fid) { var x = v.querySelector('[data-id="' + fid + '"] input'); if (x) x.focus(); }
    }
    /* Roles propios de la persona en este país. En Paraguay, tieneRolPais da todos los roles a Dirección de Bolivia: sirve para entrar, no para decir qué tarea es suya. */
    function tiene(r) {
        var c = CMFB.estado.claims || {}, bo = c.tableros || [];
        return D.PY ? (c.tableros_py || []).indexOf(r) >= 0 || (r === "direccion" && bo.indexOf(r) >= 0) : bo.indexOf(r) >= 0;
    }
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { D.msg("Tu sesión venció. Volvé a entrar al centro de mando.", "bad"); return; }
        E.uid = CMFB.usuarioKey(); E.F = L.fuentes(tiene); return cargar();
    }).catch(function (e) { D.msg("No se pudo abrir Mi día: " + ((e && e.message) || e), "bad"); });
})();
