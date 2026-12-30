/* CRM · Reclamos con responsable, plazo y estado ((py_)crm_reclamo, reglas propias). Dirección, Administración y Jefe de ATC ven todos y
   asignan; cada ATC carga reclamos y ve los suyos (los que cargó o le tocan). No reemplaza a Sugerencias, que es de lo que escribe la gente. */
(function () {
    "use strict";
    var D = window.CRMD, L = window.CRM_REC, el = D.el, $ = D.$, TZ = D.PY ? "America/Asuncion" : "America/La_Paz", E = { l: [], v: "vivos", eq: [], yo: "", manda: false };
    var hoy = function () { return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); };
    function col(n) { return firebase.firestore().collection((D.PY ? "py_" : "") + n); }
    function docs(q) { return q.get().then(function (s) { return s.docs.map(function (d) { return Object.assign({ key: d.id }, d.data()); }); }); }
    function tiene(x) { var c = CMFB.estado.claims || {}, bo = c.tableros || []; return D.PY ? (c.tableros_py || []).indexOf(x) >= 0 || (x === "direccion" && bo.indexOf(x) >= 0) : bo.indexOf(x) >= 0; }
    function cargar() {
        D.msg("Cargando…"); var R = col("crm_reclamo");
        return Promise.all([E.manda ? docs(R.orderBy("fecha_on", "desc").limit(400)) : Promise.all([docs(R.where("responsable", "==", E.yo)), docs(R.where("creado_por", "==", E.yo))]).then(function (x) { var o = {}; x[0].concat(x[1]).forEach(function (r) { o[r.key] = r; }); return Object.keys(o).map(function (k) { return o[k]; }); }),
            docs(col("com_ejecutiva")).catch(function () { return []; })]).then(function (x) {
            E.l = x[0]; E.eq = x[1].filter(function (e) { return Number(e.estado == null ? 1 : e.estado) > 0; }).map(function (e) { return { key: e.key, nombre: e.nombre || "ATC", suc: e.sucursales || [] }; });
            if (!E.eq.some(function (e) { return e.key === E.yo; })) E.eq.push({ key: E.yo, nombre: CMFB.nombre() || "Yo", suc: [] });
            E.eq.sort(function (a, b) { return a.nombre.localeCompare(b.nombre); }); D.msg(""); pintar();
        }, function (e) { D.msg(e && e.code === "permission-denied" ? "Tu usuario no puede ver los reclamos." : "No se pudieron leer los reclamos. Probá de nuevo.", "bad"); });
    }
    function campo(t, x, ancho) { return el("label", { class: ancho ? "is-ancho" : "" }, [t, x]); }
    function lista(ops, val, vacio) { return el("select", {}, [vacio ? el("option", { value: "", text: vacio }) : null].concat(ops.map(function (o) { return el("option", { value: o[0], text: o[1], selected: o[0] === val }); }))); }
    function guardar(f, fn, bien) { var b = f.querySelector("button[type=submit]"), m = f.querySelector(".op-msg"); b.disabled = true; m.textContent = "Guardando…"; m.className = "op-msg"; return fn().then(function () { D.cerrar(); return cargar().then(function () { D.msg(bien, "ok"); }); }, function (e) { b.disabled = false; m.textContent = e && e.code === "permission-denied" ? "Tu usuario no puede hacer este cambio." : "No se pudo guardar. Revisá la conexión."; m.className = "op-msg is-bad"; }); }
    function malo(f, t) { var m = f.querySelector(".op-msg"); m.textContent = t; m.className = "op-msg is-bad"; }
    function nuevo(de) {
        de = de && de.cliente ? de : {};
        var h = hoy(), en3 = new Date(Date.parse(h + "T12:00:00Z") + 3 * 864e5).toISOString().slice(0, 10), sucs = []; E.eq.forEach(function (e) { e.suc.forEach(function (s) { if (sucs.indexOf(s) < 0) sucs.push(s); }); });
        var c = el("input", { type: "text", maxlength: "120", value: de.cliente || "" }), t = el("input", { type: "tel", maxlength: "40", value: de.telefono || "" }), s = lista(sucs.sort().map(function (x) { return [x, x]; }), "", "Sin sucursal"), k = lista(Object.keys(L.CANALES).map(function (x) { return [x, L.CANALES[x]]; }), "presencial"),
            d = el("textarea", { rows: "4", maxlength: "1500" }), r = lista(E.eq.map(function (e) { return [e.key, e.nombre]; }), E.yo), p = el("input", { type: "date", min: h, value: en3 });
        var f = el("form", { class: "cd-form", onsubmit: function (e) {
            e.preventDefault(); var q = E.eq.filter(function (x) { return x.key === r.value; })[0], v = L.revisar({ cliente: c.value, telefono: t.value, sucursal: s.value, canal: k.value, detalle: d.value, plazo: p.value, responsable: r.value, responsable_nombre: q && q.nombre }, h); if (v.error) return malo(f, v.error);
            var a = new Date().toISOString(); guardar(f, function () { return col("crm_reclamo").add(Object.assign(v.datos, { estado: "abierto", solucion: "", fecha_on: a, fecha_edicion: a, creado_por: E.yo, creado_nombre: String(CMFB.nombre() || "").slice(0, 120), editado_por: E.yo, historial: [{ f: a, por: String(CMFB.nombre() || "").slice(0, 120), que: "Cargó el reclamo" }] })); }, "Reclamo cargado para " + v.datos.responsable_nombre + ".");
        } }, [campo("Cliente", c), campo("Teléfono (opcional)", t), campo("Sucursal", s), campo("Por dónde llegó", k), campo("Qué pasó", d, true), campo("Lo resuelve", r), campo("Plazo", p), el("p", { class: "op-msg", role: "status" }), el("button", { "data-op": "atencion", type: "submit", class: "op-btn is-rojo", text: "Cargar reclamo" })]);
        D.ventana("Nuevo reclamo", [f]); (de.cliente ? d : c).focus();
    }
    function abrir(x) {
        var h = hoy(), es = lista(Object.keys(L.ESTADOS).map(function (k) { return [k, L.ESTADOS[k]]; }), x.estado), so = el("textarea", { rows: "3", maxlength: "1500", value: x.solucion || "" }), re = lista(E.eq.map(function (e) { return [e.key, e.nombre]; }).concat(E.eq.some(function (e) { return e.key === x.responsable; }) ? [] : [[x.responsable, x.responsable_nombre || "—"]]), x.responsable), pl = el("input", { type: "date", value: x.plazo || "" });
        var f = el("form", { class: "cd-form", onsubmit: function (e) {
            e.preventDefault(); var no = L.cierre(es.value, so.value); if (no) return malo(f, no);
            var q = E.eq.filter(function (z) { return z.key === re.value; })[0], a = new Date().toISOString(), que = [];
            if (es.value !== x.estado) que.push("Pasó a «" + L.ESTADOS[es.value] + "»"); if (so.value.trim() !== (x.solucion || "")) que.push("Anotó la solución");
            var c = { estado: es.value, solucion: so.value.trim(), fecha_edicion: a, editado_por: E.yo };
            if (E.reparte) { if (!pl.value) return malo(f, "Falta el plazo."); if (re.value !== x.responsable) { que.push("Se lo pasó a " + (q ? q.nombre : "")); c.responsable = re.value; c.responsable_nombre = q ? q.nombre : ""; } if (pl.value !== x.plazo) { que.push("Plazo: " + D.fecha(pl.value)); c.plazo = pl.value; } }
            if (!que.length) return D.cerrar();
            c.historial = (x.historial || []).concat([{ f: a, por: String(CMFB.nombre() || "").slice(0, 120), que: que.join(". ") }]).slice(-40);
            guardar(f, function () { return col("crm_reclamo").doc(x.key).update(c); }, "Reclamo de " + x.cliente + " actualizado.");
        } }, [campo("Estado", es)].concat(E.reparte ? [campo("Lo resuelve", re), campo("Plazo", pl)] : []).concat([campo("Solución", so, true), el("p", { class: "op-msg", role: "status" }), el("button", { "data-op": "atencion", type: "submit", class: "op-btn is-rojo", text: "Guardar" })]));
        D.ventana(x.cliente, [el("p", { class: "cd-sub", text: [x.sucursal, L.CANALES[x.canal], "cargado el " + D.fecha(x.fecha_on) + (x.creado_nombre ? " por " + x.creado_nombre : "")].filter(Boolean).join(" · ") }), D.contacto(x.telefono), el("blockquote", { text: x.detalle }), E.manda ? null : el("p", { class: "cd-sub", text: "Lo resuelve " + (x.responsable_nombre || "—") + ", hasta el " + D.fecha(x.plazo) + "." }), f,
            el("section", { class: "cd-bloque" }, [el("h3", { text: "Historial" }), el("ul", { class: "cd-lineas" }, (x.historial || []).slice().reverse().map(function (y) { return el("li", {}, [el("time", { text: D.fecha(y.f) }), el("span", { text: y.que + (y.por ? " · " + y.por : "") })]); }))])]);
    }
    function pintar() {
        var h = hoy(), v = $("cd-vista"), l = L.ordenar(E.l), vivos = l.filter(L.vivo), venc = vivos.filter(function (r) { return L.situacion(r, h) === "vencido"; }).length, t = $("rc-tabs"); t.textContent = "";
        [["vivos", "Sin resolver (" + vivos.length + ")"], ["cerrados", "Cerrados (" + (l.length - vivos.length) + ")"]].forEach(function (x) { t.appendChild(el("button", { type: "button", class: E.v === x[0] ? "is-on" : "", "aria-pressed": String(E.v === x[0]), text: x[1], onclick: function () { E.v = x[0]; pintar(); } })); });
        v.textContent = ""; l = E.v === "vivos" ? vivos : l.filter(function (r) { return !L.vivo(r); });
        if (E.v === "vivos" && venc) v.appendChild(el("p", { class: "op-msg is-bad", text: venc === 1 ? "Hay 1 reclamo con el plazo vencido." : "Hay " + venc + " reclamos con el plazo vencido." }));
        v.appendChild(l.length ? el("ul", { class: "cd-lista" }, l.map(function (r) { var s = L.situacion(r, h); return el("li", {}, [el("button", { type: "button", onclick: function () { abrir(r); } }, [el("span", {}, [el("b", { text: r.cliente }), " " + r.detalle.slice(0, 90) + (r.detalle.length > 90 ? "…" : "")]), el("span", {}, [[L.ESTADOS[r.estado], r.responsable_nombre, r.sucursal].filter(Boolean).join(" · ") + (L.vivo(r) ? " · " : ""), L.vivo(r) ? el("em", { class: "rc-" + s, text: s === "vencido" ? "Venció el " + D.fecha(r.plazo) : s === "hoy" ? "Vence hoy" : "Hasta el " + D.fecha(r.plazo) }) : null])])]); })) : el("p", { class: "op-muted", text: E.v === "vivos" ? "No hay reclamos sin resolver." : "Todavía no se cerró ningún reclamo." }));
    }
    /* Desde la ficha del cliente (#nuevo=nombre|teléfono) o desde Mi día (#ver=clave). */
    function deEnlace() {
        var m = /^#(nuevo|ver)=(.+)/.exec(location.hash), v; if (!m) return; try { v = decodeURIComponent(m[2]); } catch (e) { return; }
        history.replaceState(null, "", location.pathname + location.search);
        if (m[1] === "nuevo") { if (!window.CRM_NIVEL || CRM_NIVEL.opera("atencion")) nuevo({ cliente: v.split("|")[0].slice(0, 120), telefono: (v.split("|")[1] || "").slice(0, 40) }); return; }
        var r = E.l.filter(function (x) { return x.key === v; })[0]; if (r) abrir(r); else D.msg("Ese reclamo ya no está en tu lista.", "bad");
    }
    window.addEventListener("hashchange", function () { if (E.yo) deEnlace(); });
    $("rc-nuevo").addEventListener("click", function () { nuevo(); });
    CMFB.listo.then(function () { if (!CMFB.sesionVigente()) { D.msg("Tu sesión venció. Volvé a entrar al centro de mando.", "bad"); return; } E.yo = CMFB.usuarioKey(); E.manda = ["direccion", "administracion", "jefe_atc"].some(tiene); E.reparte = E.manda && (!window.CRM_NIVEL || CRM_NIVEL.total("atencion")); return cargar().then(deEnlace); });
})();
