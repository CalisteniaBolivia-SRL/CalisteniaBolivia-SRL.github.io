/* CRM · Propuestas para empresas ((py_)crm_propuesta, reglas propias). No escribe en el ERP ni manda nada: abre WhatsApp o el correo con el
   texto escrito, o la hoja para guardar en PDF, y la persona decide. */
(function () {
    "use strict";
    var D = window.CRMD, L = window.CRM_PROP, el = D.el, $ = D.$, TZ = D.PY ? "America/Asuncion" : "America/La_Paz", E = { l: [], v: "vivas", eq: [], yo: "", q: "" };
    var hoy = function () { return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); };
    var yoNombre = function () { return String(CMFB.nombre() || "Usuario").slice(0, 120); }, opera = function () { return !window.CRM_NIVEL || CRM_NIVEL.opera("cobros"); }, tot = function () { return !window.CRM_NIVEL || CRM_NIVEL.total("cobros"); };
    function col(n) { return firebase.firestore().collection((D.PY ? "py_" : "") + n); }
    function docs(q) { return q.get().then(function (s) { return s.docs.map(function (d) { return Object.assign({ key: d.id }, d.data()); }); }); }
    function cargar() {
        D.msg("Cargando…");
        return Promise.all([docs(col("crm_propuesta").orderBy("fecha_on", "desc").limit(500)), docs(col("com_ejecutiva")).catch(function () { return []; })]).then(function (x) {
            E.l = x[0]; E.eq = x[1].filter(function (e) { return Number(e.estado == null ? 1 : e.estado) > 0; }).map(function (e) { return { key: e.key, nombre: e.nombre || "ATC", suc: e.sucursales || [] }; });
            E.l.forEach(function (p) { if (!E.eq.some(function (e) { return e.key === p.responsable; })) E.eq.push({ key: p.responsable, nombre: p.responsable_nombre || "Sin nombre", suc: [] }); });
            if (!E.eq.some(function (e) { return e.key === E.yo; })) E.eq.push({ key: E.yo, nombre: yoNombre(), suc: [] });
            E.eq.sort(function (a, b) { return a.nombre.localeCompare(b.nombre); }); D.msg(""); pintar();
        }, function (e) { D.msg(e && e.code === "permission-denied" ? "Tu usuario no puede ver las propuestas." : "No se pudieron leer las propuestas. Probá de nuevo.", "bad"); });
    }
    function campo(t, x, ancho) { return el("label", { class: ancho ? "is-ancho" : "" }, [t, x]); }
    function txt(v, max, o) { return el("input", Object.assign({ type: "text", maxlength: String(max), value: v || "" }, o || {})); }
    function lista(ops, val) { return el("select", {}, ops.map(function (o) { return el("option", { value: o[0], text: o[1], selected: String(o[0]) === String(val) }); })); }
    function malo(f, t) { var m = f.querySelector(".op-msg"); m.textContent = t; m.className = "op-msg is-bad"; m.scrollIntoView({ block: "nearest" }); }
    function guardar(f, fn, bien, luego) {
        var b = f.querySelector("button[type=submit]"), m = f.querySelector(".op-msg"); b.disabled = true; m.textContent = "Guardando…"; m.className = "op-msg";
        return fn().then(function (r) { D.cerrar(); return cargar().then(function () { D.msg(bien, "ok"); if (luego) luego(r); }); }, function (e) { b.disabled = false; malo(f, e && e.nivel ? e.message : e && e.code === "permission-denied" ? "Tu usuario no puede hacer ese cambio." : "No se pudo guardar. Probá de nuevo."); });
    }
    function abrirKey(k) { var p = E.l.filter(function (x) { return x.key === k; })[0]; if (p) abrir(p); }
    function editar(p) {
        var h = hoy(), en15 = new Date(Date.parse(h + "T12:00:00Z") + 15 * 864e5).toISOString().slice(0, 10), sucs = [], planes = [], x = p || { vence: en15, lineas: [{}], responsable: E.yo };
        E.eq.forEach(function (e) { e.suc.forEach(function (s) { if (sucs.indexOf(s) < 0) sucs.push(s); }); }); if (x.sucursal && sucs.indexOf(x.sucursal) < 0) sucs.push(x.sucursal);
        E.l.forEach(function (y) { y.lineas.forEach(function (l) { if (planes.indexOf(l.plan) < 0) planes.push(l.plan); }); });
        var c = { empresa: txt(x.empresa, 120), nit: txt(x.nit, 30), contacto: txt(x.contacto, 120), cargo: txt(x.cargo, 80), telefono: txt(x.telefono, 40, { type: "tel" }), correo: txt(x.correo, 120, { type: "email" }), sucursal: lista([["", "Todas o a definir"]].concat(sucs.sort().map(function (s) { return [s, s]; })), x.sucursal || ""),
            vence: el("input", { type: "date", value: x.vence }), condiciones: el("textarea", { rows: "4", maxlength: "2000", value: x.condiciones || "" }), proxima: txt(x.proxima, 200), proxima_fecha: el("input", { type: "date", value: x.proxima_fecha || "" }) };
        var filas = [], caja = el("div", { class: "pp-lineas is-ancho" }), sum = el("p", { class: "pp-total is-ancho", "aria-live": "polite" });
        var leer = function () { return filas.map(function (r) { return { plan: r.plan.value, personas: r.personas.value, precio: r.precio.value, descuento: r.descuento.value, meses: r.meses.value }; }); };
        var sumar = function () { var t = 0; filas.forEach(function (r) { var l = { personas: +r.personas.value || 0, precio: +String(r.precio.value).replace(",", ".") || 0, descuento: +r.descuento.value || 0 }; if (l.personas && l.precio) t += L.linea(l).total; }); sum.textContent = "Total de la propuesta: " + (t ? D.plata(t) : "—"); };
        function agregar(l) {
            if (filas.length >= 12) return; l = l || {}; var num = function (v, o) { return el("input", Object.assign({ type: "number", inputmode: "decimal", min: "0", step: "any", value: v == null ? "" : String(v), oninput: sumar }, o || {})); };
            var r = { plan: txt(l.plan, 100, { list: "pp-planes" }), personas: num(l.personas, { step: "1", inputmode: "numeric" }), precio: num(l.precio), descuento: num(l.descuento || "", { max: "99" }), meses: lista(Object.keys(L.PERIODOS).map(function (k) { return [k, L.PERIODOS[k]]; }), l.meses || 1) };
            var caj = el("fieldset", {}, [el("legend", { text: "Plan" }), campo("Nombre del plan", r.plan, true), campo("Personas", r.personas), campo("Precio por persona (" + (D.PY ? "Gs" : "Bs") + ")", r.precio), campo("Descuento %", r.descuento), campo("Duración", r.meses), el("button", { type: "button", class: "cd-link", text: "Quitar este plan", onclick: function () { if (filas.length < 2) return; filas.splice(filas.indexOf(r), 1); caj.remove(); sumar(); } })]);
            filas.push(r); caja.appendChild(caj); sumar(); return r;
        }
        x.lineas.forEach(agregar);
        var f = el("form", { class: "cd-form", novalidate: true, onsubmit: function (e) {
            e.preventDefault(); var v = { lineas: leer() }; Object.keys(c).forEach(function (k) { v[k] = c[k].value; }); var r = L.revisar(v, h, !p); if (r.error) return malo(f, r.error);
            var a = new Date().toISOString(), d = r.datos;
            if (!p) return guardar(f, function () { var ref = col("crm_propuesta").doc(); return ref.set(Object.assign(d, { numero: h.replace(/-/g, "").slice(2) + "-" + ref.id.slice(0, 4).toUpperCase(), estado: "borrador", cierre: "", responsable: E.yo, responsable_nombre: yoNombre(), fecha_on: a, fecha_edicion: a, creado_por: E.yo, creado_nombre: yoNombre(), editado_por: E.yo, historial: [{ f: a, por: yoNombre(), que: "La armó por " + D.plata(d.total) }] })).then(function () { return ref.id; }); }, "Propuesta guardada como borrador. Todavía no se mandó a nadie.", abrirKey);
            var q = L.cambios(p, d, D.plata); if (!q.length) return abrir(p);
            guardar(f, function () { return col("crm_propuesta").doc(p.key).update(Object.assign(d, { fecha_edicion: a, editado_por: E.yo, historial: (p.historial || []).concat([{ f: a, por: yoNombre(), que: q.join(". ") }]).slice(-60) })); }, "Propuesta de " + d.empresa + " actualizada.", function () { abrirKey(p.key); });
        } }, [campo("Empresa", c.empresa, true), campo(D.PY ? "RUC (opcional)" : "NIT (opcional)", c.nit), campo("Sucursal", c.sucursal), campo("Con quién se habla", c.contacto), campo("Cargo", c.cargo), campo("Teléfono", c.telefono), campo("Correo", c.correo), el("datalist", { id: "pp-planes" }, planes.map(function (n) { return el("option", { value: n }); })), caja,
            el("button", { type: "button", class: "op-btn is-ancho", text: "Agregar otro plan", onclick: function () { var r = agregar({}); if (r) r.plan.focus(); } }), sum, campo("Vale hasta", c.vence), el("span", {}), campo("Condiciones: forma de pago, qué incluye (sale en la propuesta)", c.condiciones, true), campo("Qué hay que hacer después (no sale en la propuesta)", c.proxima), campo("Cuándo", c.proxima_fecha),
            el("p", { class: "op-msg", role: "status" }), el("button", { "data-op": "cobros", type: "submit", class: "op-btn is-rojo", text: p ? "Guardar cambios" : "Guardar borrador" })]);
        D.ventana(p ? "Cambiar propuesta" : "Nueva propuesta", [f]); c.empresa.focus();
    }
    function abrir(p) {
        var h = hoy(), viva = L.viva(p), puede = opera() && (viva || tot()), es = lista(Object.keys(L.ESTADOS).map(function (k) { return [k, L.ESTADOS[k]]; }), p.estado), ci = el("textarea", { rows: "3", maxlength: "600", value: p.cierre || "" }), re = lista(E.eq.map(function (e) { return [e.key, e.nombre]; }), p.responsable);
        var cl = campo("Con qué se cerró o por qué no salió", ci, true), ver = function () { cl.hidden = es.value !== "ganada" && es.value !== "perdida"; }; es.addEventListener("change", ver); ver();
        var f = el("form", { class: "cd-form", onsubmit: function (e) {
            e.preventDefault(); var no = es.value !== p.estado || !viva ? L.pasar(p, es.value, ci.value, h) : null; if (no) return malo(f, no);
            var a = new Date().toISOString(), q = [], fin = es.value === "ganada" || es.value === "perdida", c = { estado: es.value, cierre: fin ? ci.value.trim() : "", fecha_edicion: a, editado_por: E.yo };
            if (es.value !== p.estado) q.push("Pasó a «" + L.ESTADOS[es.value] + "»"); if (c.cierre && c.cierre !== p.cierre) q.push(c.cierre); if (fin && p.proxima) { c.proxima = ""; c.proxima_fecha = ""; }
            if (tot() && re.value !== p.responsable) { c.responsable = re.value; c.responsable_nombre = (E.eq.filter(function (z) { return z.key === re.value; })[0] || {}).nombre || ""; q.push("Ahora la lleva " + c.responsable_nombre); }
            if (!q.length) return D.cerrar();
            c.historial = (p.historial || []).concat([{ f: a, por: yoNombre(), que: q.join(". ") }]).slice(-60); guardar(f, function () { return col("crm_propuesta").doc(p.key).update(c); }, "Propuesta de " + p.empresa + " actualizada.");
        } }, [campo("Estado", es), tot() ? campo("Quién la lleva", re) : el("span", {}), cl, el("p", { class: "op-msg", role: "status" }), el("button", { "data-op": "cobros", type: "submit", class: "op-btn is-rojo", text: "Guardar" })]);
        var m = L.mensaje(p, D.plata), t = String(p.telefono || "").replace(/\D/g, ""); if (t && t.length <= (D.PY ? 10 : 8)) t = (D.PY ? "595" : "591") + t.replace(/^0+/, "");
        D.ventana(p.empresa, [el("p", { class: "cd-sub", text: ["N.º " + p.numero, L.ESTADOS[p.estado], "vale hasta el " + D.fecha(p.vence), "la lleva " + (p.responsable_nombre || "—")].join(" · ") }), p.contacto || p.cargo ? el("p", { class: "cd-sub", text: [p.contacto, p.cargo, p.correo].filter(Boolean).join(" · ") }) : null,
            p.proxima ? el("p", { class: "op-msg " + (p.proxima_fecha <= h ? "is-warn" : ""), text: "Próximo, " + D.fecha(p.proxima_fecha) + ": " + p.proxima }) : null, detalle(p),
            el("div", { class: "cd-acc pp-acc" }, [el("button", { type: "button", class: "op-btn", text: "Ver hoja o guardar PDF", onclick: function () { hoja(p); } }), viva && t ? el("a", { class: "op-btn", href: "https://wa.me/" + t + "?text=" + encodeURIComponent(m), target: "_blank", rel: "noopener", text: "Escribir por WhatsApp" }) : null,
                viva && p.correo ? el("a", { class: "op-btn", href: "mailto:" + encodeURIComponent(p.correo) + "?subject=" + encodeURIComponent("Propuesta de Calistenia Company para " + p.empresa) + "&body=" + encodeURIComponent(m), text: "Escribir correo" }) : null, puede && viva ? el("button", { "data-op": "cobros", type: "button", class: "op-btn", text: "Cambiar", onclick: function () { editar(p); } }) : null]),
            viva ? el("p", { class: "cd-sub", text: "El sistema no manda nada solo: abre el mensaje escrito y lo enviás vos. Después pasala a «Enviada»." }) : null, puede ? f : null, !viva && p.cierre ? el("blockquote", { text: p.cierre }) : null,
            el("section", { class: "cd-bloque" }, [el("h3", { text: "Historial" }), el("ul", { class: "cd-lineas" }, (p.historial || []).slice().reverse().map(function (y) { return el("li", {}, [el("time", { text: D.fecha(y.f) }), el("span", { text: y.que + (y.por ? " · " + y.por : "") })]); }))])]);
    }
    function detalle(p) {
        return el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla pp-tabla" }, [el("thead", {}, [el("tr", {}, ["Plan", "Personas", "Por persona", "Total"].map(function (t, i) { return el("th", { scope: "col", class: i ? "is-n" : "", text: t }); }))]),
            el("tbody", {}, p.lineas.map(function (l) { var c = L.linea(l); return el("tr", {}, [el("td", {}, [l.plan, el("small", { text: L.PERIODOS[l.meses] + (l.descuento ? " · " + l.descuento + " % de descuento sobre " + D.plata(l.precio) : "") })]), el("td", { class: "is-n", text: String(l.personas) }), el("td", { class: "is-n", text: D.plata(c.persona) }), el("td", { class: "is-n", text: D.plata(c.total) })]); })),
            el("tfoot", {}, [el("tr", {}, [el("th", { scope: "row", colspan: "3", text: "Total" }), el("td", { class: "is-n", text: D.plata(p.total) })])])])]);
    }
    /* La hoja para la empresa: siempre blanca, sin nada interno (ni historial, ni próxima acción, ni estado). */
    function hoja(p) {
        var h = $("pp-hoja"), cerrar = function () { h.hidden = true; h.textContent = ""; document.body.classList.remove("pp-imprime"); abrir(p); }; D.cerrar(); h.textContent = "";
        var dato = function (r, v) { return v ? el("p", {}, [el("b", { text: r + ": " }), v]) : null; };
        h.appendChild(el("div", { class: "pp-barra" }, [el("button", { type: "button", class: "op-btn", text: "Volver", onclick: cerrar }), el("button", { type: "button", class: "op-btn is-rojo", text: "Imprimir o guardar en PDF", onclick: function () { window.print(); } })]));
        h.appendChild(el("article", {}, [el("header", {}, [el("img", { src: "../images/calistenia-logo.webp", alt: "Calistenia Company" }), el("div", {}, [el("h1", { text: "Propuesta para empresas" }), el("p", { text: "N.º " + p.numero + " · " + D.fecha(p.fecha_edicion || p.fecha_on) })])]),
            el("section", {}, [dato("Empresa", p.empresa), dato(D.PY ? "RUC" : "NIT", p.nit), dato("Atención", [p.contacto, p.cargo].filter(Boolean).join(", ")), dato("Sucursal", p.sucursal)]), detalle(p),
            p.condiciones ? el("section", {}, [el("h2", { text: "Condiciones" }), el("p", { class: "pp-cond", text: p.condiciones })]) : null, el("footer", {}, [el("p", { text: "Propuesta válida hasta el " + D.fecha(p.vence) + "." }), el("p", { text: (p.responsable_nombre || "") + " · Calistenia Company " + (D.PY ? "Paraguay" : "Bolivia") })])]));
        h.hidden = false; document.body.classList.add("pp-imprime"); window.scrollTo(0, 0); h.querySelector("button").focus();
    }
    function pintar() {
        var h = hoy(), v = $("cd-vista"), r = L.resumen(E.l), l = L.ordenar(E.l, h), t = $("pp-tabs"); t.textContent = ""; v.textContent = "";
        [["vivas", "En curso (" + r.vivas + ")"], ["ganada", "Ganadas (" + r.ganadas + ")"], ["perdida", "Perdidas (" + r.perdidas + ")"]].forEach(function (x) { t.appendChild(el("button", { type: "button", class: E.v === x[0] ? "is-on" : "", "aria-pressed": String(E.v === x[0]), text: x[1], onclick: function () { E.v = x[0]; pintar(); } })); });
        if (E.l.length) { v.appendChild(el("div", { class: "cd-datos" }, [["Ofrecido, sin cerrar", D.plata(r.monto)], ["Ganado", D.plata(r.ganado)], ["De cada 10 cerradas, ganadas", r.ganadas + r.perdidas ? (r.ganadas / (r.ganadas + r.perdidas) * 10).toFixed(1).replace(".0", "").replace(".", ",") : "—"]].map(function (x) { return el("div", { class: "cd-dato" }, [el("span", { text: x[0] }), el("b", { text: x[1] })]); })));
            var q = el("input", { type: "search", value: E.q, oninput: function () { E.q = q.value; filas(); } }); v.appendChild(el("div", { class: "cd-buscar" }, [el("label", {}, ["Buscar empresa o contacto", q])])); }
        var caja = el("div", {}); v.appendChild(caja);
        function filas() {
            var b = E.q.trim().toLowerCase(), m = l.filter(function (p) { return (E.v === "vivas" ? L.viva(p) : p.estado === E.v) && (!b || (p.empresa + " " + p.contacto + " " + p.numero).toLowerCase().indexOf(b) >= 0); }); caja.textContent = "";
            caja.appendChild(m.length ? el("ul", { class: "cd-lista" }, m.map(function (p) { var s = L.situacion(p, h), q = L.personas(p.lineas); return el("li", {}, [el("button", { type: "button", onclick: function () { abrir(p); } }, [el("span", {}, [el("b", { text: p.empresa }), " " + q + (q === 1 ? " persona" : " personas") + " · " + D.plata(p.total)]),
                el("span", {}, [L.ESTADOS[p.estado] + " · " + (p.responsable_nombre || "") + " ", s === "hacer" ? el("em", { class: "rc-hoy", text: p.proxima }) : s === "vencida" ? el("em", { class: "rc-vencido", text: "Venció el " + D.fecha(p.vence) }) : ""])])]); })) : el("p", { class: "op-muted", text: b ? "Ninguna coincide con esa búsqueda." : E.v === "vivas" ? "No hay propuestas en curso." : "Todavía no hay ninguna acá." }));
        }
        filas();
    }
    /* Desde Mi día: #ver=clave. */
    function deEnlace() { var m = /^#ver=([\w-]+)$/.exec(location.hash); if (!m) return; history.replaceState(null, "", location.pathname + location.search); abrirKey(m[1]); }
    window.addEventListener("hashchange", function () { if (E.yo) deEnlace(); });
    $("pp-nuevo").addEventListener("click", function () { editar(null); });
    CMFB.listo.then(function () { if (!CMFB.sesionVigente()) { D.msg("Tu sesión venció. Volvé a entrar al centro de mando.", "bad"); return; } E.yo = CMFB.usuarioKey(); return cargar().then(deEnlace); });
})();
