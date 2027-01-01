/* =====================================================================================================
   Inmobiliarias del grupo · pantalla (inmuebles.html?e=pavel-bo | pavel-py | sp-py | sp-bo).
   Pavel Corp (Bolivia y Paraguay) y S&P (Paraguay y Bolivia). Módulos básicos del rubro:
   Resumen · Inmuebles o Plazas y locales · Contratos · Cobranza · Vencimientos.
   Los datos se cargan acá y se guardan en Firestore, separados por empresa (inm/<empresa>/…).
   Por ahora entra solo Dirección General; cuando cada empresa tenga sus roles en el ERP, se abre por rol.
   Nada de nombres ni montos en el repositorio.
   ===================================================================================================== */
(function () {
    "use strict";
    var I = window.INM, $ = function (id) { return document.getElementById(id); };
    var E = I.empresa(new URLSearchParams(location.search).get("e")), T = I.textos(E), MON = E ? E.moneda : "";
    var D = { propiedades: [], unidades: [], contratos: [], cobros: [] }, DEPTOS = [], TAB = "resumen", MES = "", FORM = null;
    var COLS = { propiedades: "propiedad", unidades: "unidad", contratos: "contrato", cobros: "cobro" };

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
    function hoy() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
    function fecha(iso) { return iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "—"; }
    function plata(n, m) { return I.plata(n, m === "USD" ? "USD" : MON); }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); m.hidden = !t; }
    function base() { return firebase.firestore().collection("inm").doc(E.id); }
    function quien() { return (window.CM_USUARIO && CM_USUARIO.nombre) || ""; }
    function errorTexto(e) {
        if (e && e.code === "permission-denied") return "El sistema todavía no tiene habilitado guardar datos de esta empresa (falta publicar las reglas). Avisale a quien administra el centro de mando.";
        return "No se pudo guardar: " + ((e && e.message) || e);
    }

    /* ---------- leer y guardar ---------- */
    function leer() {
        return Promise.all(Object.keys(COLS).map(function (k) {
            return base().collection(COLS[k]).get().then(function (q) { var l = []; q.forEach(function (x) { l.push(Object.assign({ id: x.id }, x.data())); });
                /* los departamentos con compromiso de compra viven en deptos.html: no se mezclan con los alquilados a terceros */
                if (k === "propiedades") { DEPTOS = l.filter(function (p) { return p.etapa; }); l = l.filter(function (p) { return !p.etapa; }); } D[k] = l; });
        }));
    }
    function guardar(grupo, x) {
        var ref = x.id ? base().collection(COLS[grupo]).doc(x.id) : base().collection(COLS[grupo]).doc(), dato = Object.assign({}, x); delete dato.id;
        dato.actualizado = new Date().toISOString(); dato.por = quien();
        return ref.set(dato).then(function () { var i = D[grupo].findIndex(function (y) { return y.id === ref.id; }), n = Object.assign({ id: ref.id }, dato); if (i >= 0) D[grupo][i] = n; else D[grupo].push(n); return n; });
    }
    function borrar(grupo, id) { return base().collection(COLS[grupo]).doc(id).delete().then(function () { D[grupo] = D[grupo].filter(function (y) { return y.id !== id; }); }); }

    /* ---------- piezas ---------- */
    function kpi(rot, valor, chico, tono) { return el("div", { class: "op-kpi" + (tono ? " is-" + tono : "") }, [el("span", { text: rot }), el("b", { text: valor, title: valor }), chico ? el("small", { text: chico }) : null]); }
    function tabla(cab, filas, vacio) {
        if (!filas.length) return el("p", { class: "op-vacio", text: vacio || "Todavía no hay nada cargado." });
        return el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, cab.map(function (c) { return el("th", { text: c }); }))]), el("tbody", {}, filas)])]);
    }
    function fila(celdas, cls) { return el("tr", { class: cls || "" }, celdas.map(function (c) { return c && c.nodeType ? (c.tagName === "TD" ? c : el("td", {}, [c])) : el("td", { text: c == null ? "" : String(c) }); })); }
    function chip(t, tono) { return el("span", { class: "op-chip" + (tono ? " is-" + tono : ""), text: t }); }
    function boton(t, fn, cls) { return el("button", { type: "button", class: "op-btn" + (cls ? " " + cls : ""), text: t, onclick: fn }); }
    function campo(rot, input, cls) { return el("label", { class: "op-campo" + (cls ? " " + cls : "") }, [rot, input]); }
    function inp(tipo, nombre, valor, extra) { return el("input", Object.assign({ type: tipo, name: nombre, value: valor == null ? "" : valor }, extra || {})); }
    function sel(nombre, opciones, valor) {
        var s = el("select", { name: nombre }, opciones.map(function (o) { return el("option", { value: o[0], text: o[1] }); })); s.value = valor == null ? "" : valor; return s;
    }
    function valores(form) { var o = {}; Array.prototype.forEach.call(form.elements, function (x) { if (x.name) o[x.name] = x.type === "number" ? (x.value === "" ? null : Number(x.value)) : x.value.trim(); }); return o; }

    /* Formulario genérico: arma los campos, valida con la lógica y guarda. */
    function formulario(titulo, grupo, tipo, campos, previo, alGuardar) {
        var aviso = el("p", { class: "op-msg", role: "alert" }), f = el("form", { class: "op-card is-rojo", novalidate: true }, [el("h2", { text: titulo }), el("div", { class: "op-grid" }, campos), aviso]);
        var guardarB = el("button", { type: "submit", class: "op-btn is-fuerte", text: "Guardar" });
        var acc = el("div", { class: "op-acc" }, [guardarB, boton("Cancelar", function () { FORM = null; pintar(); })]);
        f.appendChild(acc);
        f.addEventListener("submit", function (ev) {
            ev.preventDefault();
            var x = Object.assign({}, previo || {}, valores(f)), mal = I.validar(tipo, x, D);
            if (mal) { aviso.textContent = mal; aviso.className = "op-msg is-bad"; return; }
            guardarB.disabled = true; aviso.textContent = "Guardando…"; aviso.className = "op-msg";
            guardar(grupo, x).then(function (n) { FORM = null; if (alGuardar) return alGuardar(n); }).then(function () { pintar(); }, function (e) { guardarB.disabled = false; aviso.textContent = errorTexto(e); aviso.className = "op-msg is-bad"; });
        });
        return f;
    }

    /* ---------- formularios ---------- */
    function formPropiedad(p) {
        p = p || { tenencia: "propia" };
        var enteroChk = !p.id && E.rubro === "inmuebles" ? el("input", { type: "checkbox", name: "_entero", checked: true }) : null;
        var campos = [
            campo("Nombre", inp("text", "nombre", p.nombre, { maxlength: 80, required: true }), "is-ancho"),
            campo("Dirección", inp("text", "direccion", p.direccion, { maxlength: 160 }), "is-ancho"),
            campo("Ciudad", inp("text", "ciudad", p.ciudad, { maxlength: 60 })),
            campo("¿De quién es?", sel("tenencia", [["propia", "Propia"], ["alquilada", "Alquilada a un dueño"]], p.tenencia)),
            campo("Alquiler que pagamos por mes (" + MON + ")", inp("number", "costoAlquiler", p.costoAlquiler, { min: 0, step: "any" })),
            campo("Fin de nuestro contrato con el dueño", inp("date", "finTenencia", p.finTenencia)),
            campo("Gastos fijos por mes (" + MON + "): impuestos, expensas, seguridad, limpieza", inp("number", "costoFijo", p.costoFijo, { min: 0, step: "any" }), "is-ancho")
        ];
        if (enteroChk) campos.push(el("label", { class: "op-campo is-todo", style: "flex-direction:row;align-items:center;gap:8px" }, [enteroChk, "Se alquila entero (crea la unidad con el mismo nombre)"]));
        return formulario((p.id ? "Editar " : "Agregar ") + T.propiedad.toLowerCase(), "propiedades", "propiedad", campos, p.id ? { id: p.id } : null, function (n) {
            /* un inmueble que se alquila entero: se le crea su unidad para poder hacerle contrato */
            if (enteroChk && enteroChk.checked) return guardar("unidades", { propiedad: n.id, nombre: n.nombre, tipo: "", m2: null, rentaLista: null });
        });
    }
    function formUnidad(u) {
        u = u || {};
        return formulario((u.id ? "Editar " : "Agregar ") + T.unidad.toLowerCase(), "unidades", "unidad", [
            campo(T.propiedad, sel("propiedad", [["", "Elegir…"]].concat(D.propiedades.map(function (p) { return [p.id, p.nombre]; })), u.propiedad), "is-ancho"),
            campo("Nombre o número", inp("text", "nombre", u.nombre, { maxlength: 80, required: true })),
            campo("Tipo", sel("tipo", [["", "—"]].concat(T.tipos.map(function (t) { return [t, t]; })), u.tipo)),
            campo("Metros cuadrados", inp("number", "m2", u.m2, { min: 0, step: "any" })),
            campo("Alquiler que se pide (" + MON + ")", inp("number", "rentaLista", u.rentaLista, { min: 0, step: "any" }))
        ], u.id ? { id: u.id } : null);
    }
    function nombreUnidad(u) { var p = D.propiedades.filter(function (x) { return x.id === u.propiedad; })[0]; return p && p.nombre !== u.nombre ? p.nombre + " · " + u.nombre : u.nombre; }
    function formContrato(c) {
        c = c || { moneda: "local", diaPago: 5, inicio: hoy() };
        return formulario(c.id ? "Editar contrato" : "Nuevo contrato de alquiler", "contratos", "contrato", [
            campo("Qué se alquila", sel("unidad", [["", "Elegir…"]].concat(D.unidades.map(function (u) { return [u.id, nombreUnidad(u)]; })), c.unidad), "is-ancho"),
            campo("Inquilino", inp("text", "inquilino", c.inquilino, { maxlength: 120, required: true }), "is-ancho"),
            campo("Teléfono", inp("tel", "telefono", c.telefono, { maxlength: 30 })),
            campo("Alquiler por mes", inp("number", "monto", c.monto, { min: 0, step: "any", required: true })),
            campo("Moneda", sel("moneda", [["local", MON], ["USD", "Dólares (USD)"]], c.moneda)),
            campo("Día de pago", inp("number", "diaPago", c.diaPago, { min: 1, max: 31, step: 1 })),
            campo("Inicio", inp("date", "inicio", c.inicio, { required: true })),
            campo("Fin (vacío = sin fecha)", inp("date", "fin", c.fin)),
            campo("Garantía recibida", inp("number", "garantia", c.garantia, { min: 0, step: "any" })),
            campo("Ajuste pactado (ej.: 5 % por año)", inp("text", "ajuste", c.ajuste, { maxlength: 80 })),
            campo("Nota", inp("text", "nota", c.nota, { maxlength: 200 }), "is-todo")
        ], c.id ? { id: c.id, estado: c.estado || "" } : null);
    }
    function formCobro(q, mes) {
        return formulario("Registrar cobro · " + q.inquilino + " · " + I.mesTexto(mes), "cobros", "cobro", [
            campo("Monto cobrado (" + (q.moneda === "USD" ? "USD" : MON) + ")", inp("number", "monto", q.saldo, { min: 0, step: "any", required: true })),
            campo("Fecha del cobro", inp("date", "fecha", hoy(), { required: true })),
            campo("Forma de pago", sel("forma", [["", "—"], ["efectivo", "Efectivo"], ["transferencia", "Transferencia"], ["qr", "QR"], ["cheque", "Cheque"], ["otro", "Otro"]], "")),
            campo("Nota", inp("text", "nota", "", { maxlength: 200 }))
        ], { contrato: q.contrato, mes: mes, moneda: q.moneda });
    }

    /* ---------- vistas ---------- */
    function vistaResumen(r) {
        var oc = r.ocupacion, cont = [];
        if (!D.propiedades.length) cont.push(el("div", { class: "op-card is-rojo" }, [el("h2", { text: "Para empezar" }),
            el("p", { class: "op-muted", text: "1. Cargá " + (E.rubro === "plazas" ? "las plazas y sus locales" : "los inmuebles") + " en «" + T.propiedades + "». 2. Cargá los contratos de alquiler. 3. Cada mes, registrá los cobros en «Cobranza». Con eso este resumen se arma solo." }),
            el("div", { class: "op-acc" }, [boton("Agregar " + T.propiedad.toLowerCase(), function () { TAB = "propiedades"; FORM = { tipo: "propiedad" }; pintar(); }, "is-fuerte")])]));
        cont.push(el("div", { class: "op-kpis" }, [
            kpi("Ocupación", oc.pct == null ? "—" : oc.pct + " %", oc.ocupadas + " de " + oc.total + " " + T.unidades.toLowerCase() + (oc.vacias ? " · " + oc.vacias + " sin alquilar" : ""), oc.pct == null ? "" : oc.pct >= 90 ? "ok" : oc.pct >= 70 ? "warn" : "bad"),
            kpi("Alquileres del mes", I.bolsaTexto(r.contratado, MON), r.cuotas.length + (r.cuotas.length === 1 ? " contrato · " : " contratos · ") + I.mesTexto(r.mes)),
            kpi("Cobrado", I.bolsaTexto(r.cobrado, MON), r.pctCobrado == null ? "" : r.pctCobrado + " % de lo del mes", r.pctCobrado == null ? "" : r.pctCobrado >= 90 ? "ok" : ""),
            kpi("Falta cobrar del mes", I.bolsaTexto(r.porCobrar, MON), ""),
            kpi("Vencido sin cobrar", I.bolsaTexto(r.vencido, MON), r.morosos ? r.morosos + (r.morosos === 1 ? " inquilino atrasado" : " inquilinos atrasados") : "nadie atrasado", r.morosos ? "bad" : "ok"),
            kpi("Lo que queda", plata(r.margen), "alquileres − lo que cuesta tener " + (E.rubro === "plazas" ? "las plazas" : "los inmuebles") + " (" + plata(r.costo) + ")", r.margen < 0 ? "bad" : "")
        ]));
        if (oc.vacias) cont.push(el("div", { class: "op-card" }, [el("h2", { text: T.unidades + " sin alquilar" }),
            el("p", { class: "op-muted", text: "Cada mes vacío es plata que no entra" + (oc.rentaPerdida ? ": " + plata(oc.rentaPerdida) + " por mes según lo que se pide." : ".") }),
            tabla([T.unidad, T.propiedad, "m²", "Se pide"], oc.unidades.filter(function (u) { return !u.ocupada; }).map(function (u) { return fila([u.nombre, u.propiedad, u.m2 || "—", u.rentaLista ? plata(u.rentaLista) : "—"]); }))]));
        cont.push(el("div", { class: "op-card" }, [el("h2", { text: "Resultado por " + T.propiedad.toLowerCase() }),
            el("p", { class: "op-muted", text: "Lo que tiene alquilado por mes contra lo que cuesta tenerla" + (E.rubro === "plazas" ? " (el alquiler que pagamos al dueño, si es alquilada, más los gastos fijos)." : " (gastos fijos).") }),
            tabla([T.propiedad, "Tenencia", "Ocupación", "Alquileres por mes", "Costo por mes", "Queda"], r.propiedades.map(function (p) {
                return fila([p.nombre, chip(p.tenencia === "alquilada" ? "Alquilada" : "Propia"), p.pct == null ? "—" : p.pct + " % (" + p.ocupadas + "/" + p.unidades + ")", plata(p.renta) + (p.rentaUsd ? " + " + plata(p.rentaUsd, "USD") : ""), plata(p.costo), el("td", { class: p.margen < 0 ? "is-neg" : "", text: plata(p.margen) })]);
            }))]));
        if (E.deptos) { var nd = function (l) { return DEPTOS.filter(function (p) { return l.indexOf(p.etapa) >= 0; }).length; };
            cont.push(el("div", { class: "op-card" }, [el("h2", { text: "Departamentos con compromiso de compra" }), el("p", { class: "op-muted", text: nd(["elegido", "contactado", "visitado", "negociando"]) + " en negociación · " + nd(["firmado", "banco"]) + " con contrato firmado · " + nd(["comprado"]) + " comprados." }), el("div", { class: "op-acc" }, [el("a", { class: "op-btn", href: "deptos.html?e=" + E.id, text: "Abrir departamentos" })])])); }
        if (r.porVencer.length) cont.push(el("div", { class: "op-card" }, [el("h2", { text: "Vence pronto" }), listaVencimientos(r.porVencer.slice(0, 6))]));
        return cont;
    }
    function listaVencimientos(l) {
        return tabla(["Qué", T.propiedad, "Termina", "Faltan"], l.map(function (v) {
            return fila([v.que, v.propiedad, fecha(v.fin), chip(v.vencido ? "Venció hace " + (-v.faltan) + " días" : v.faltan + " días", v.vencido ? "bad" : v.faltan <= 30 ? "warn" : "")]);
        }), "Nada vence en los próximos 90 días.");
    }
    function vistaPropiedades(r) {
        var cont = [];
        if (FORM && FORM.tipo === "propiedad") cont.push(formPropiedad(FORM.dato));
        if (FORM && FORM.tipo === "unidad") cont.push(formUnidad(FORM.dato));
        cont.push(el("div", { class: "op-card" }, [el("div", { class: "op-acc" }, [el("h2", { text: T.propiedades }), boton("Agregar " + T.propiedad.toLowerCase(), function () { FORM = { tipo: "propiedad" }; pintar(); }, "is-fuerte")]),
            tabla(["Nombre", "Ciudad", "Tenencia", "Pagamos por mes", "Gastos fijos", ""], D.propiedades.slice().sort(function (a, b) { return String(a.nombre).localeCompare(b.nombre); }).map(function (p) {
                var usa = D.unidades.some(function (u) { return u.propiedad === p.id; });
                return fila([p.nombre, p.ciudad || "—", chip(p.tenencia === "alquilada" ? "Alquilada" : "Propia"), p.tenencia === "alquilada" ? plata(p.costoAlquiler) : "—", p.costoFijo ? plata(p.costoFijo) : "—",
                    el("div", { class: "op-acc" }, [boton("Editar", function () { FORM = { tipo: "propiedad", dato: p }; pintar(); }), usa ? null : boton("Quitar", function () { if (confirm("¿Quitar «" + p.nombre + "»?")) borrar("propiedades", p.id).then(pintar, function (e) { msg(errorTexto(e), "bad"); }); })])]);
            }))]));
        cont.push(el("div", { class: "op-card" }, [el("div", { class: "op-acc" }, [el("h2", { text: T.unidades }), D.propiedades.length ? boton("Agregar " + T.unidad.toLowerCase(), function () { FORM = { tipo: "unidad" }; pintar(); }, "is-fuerte") : null]),
            tabla([T.unidad, T.propiedad, "Tipo", "m²", "Se pide", "Estado", ""], r.ocupacion.unidades.slice().sort(function (a, b) { return (a.propiedad + a.nombre).localeCompare(b.propiedad + b.nombre); }).map(function (u) {
                var dato = D.unidades.filter(function (x) { return x.id === u.id; })[0], usa = D.contratos.some(function (c) { return c.unidad === u.id; });
                return fila([u.nombre, u.propiedad, u.tipo || "—", u.m2 || "—", u.rentaLista ? plata(u.rentaLista) : "—", u.ocupada ? chip("Alquilado · " + u.inquilino, "ok") : chip("Sin alquilar", "warn"),
                    el("div", { class: "op-acc" }, [boton("Editar", function () { FORM = { tipo: "unidad", dato: dato }; pintar(); }), usa ? null : boton("Quitar", function () { if (confirm("¿Quitar «" + u.nombre + "»?")) borrar("unidades", u.id).then(pintar, function (e) { msg(errorTexto(e), "bad"); }); })])]);
            }), D.propiedades.length ? "Todavía no hay " + T.unidades.toLowerCase() + " cargados." : "Primero agregá " + (E.rubro === "plazas" ? "una plaza." : "un inmueble."))]));
        return cont;
    }
    function vistaContratos() {
        var cont = [], h = hoy(), un = {}; D.unidades.forEach(function (u) { un[u.id] = u; });
        if (FORM && FORM.tipo === "contrato") cont.push(formContrato(FORM.dato));
        var orden = D.contratos.slice().sort(function (a, b) { return (a.estado === "terminado") - (b.estado === "terminado") || String(a.inquilino).localeCompare(b.inquilino); });
        cont.push(el("div", { class: "op-card" }, [el("div", { class: "op-acc" }, [el("h2", { text: "Contratos de alquiler" }), D.unidades.length ? boton("Nuevo contrato", function () { FORM = { tipo: "contrato" }; pintar(); }, "is-fuerte") : null]),
            tabla(["Inquilino", "Qué alquila", "Por mes", "Día de pago", "Desde", "Hasta", "Estado", ""], orden.map(function (c) {
                var u = un[c.unidad], vig = I.vigenteHoy(c, h), est = c.estado === "terminado" ? chip("Terminado") : vig ? chip("Vigente", "ok") : c.inicio > h ? chip("Empieza el " + fecha(c.inicio)) : chip("Venció: renovar o terminar", "bad");
                return fila([c.inquilino + (c.telefono ? " · " + c.telefono : ""), u ? nombreUnidad(u) : "—", plata(c.monto, c.moneda), c.diaPago || "—", fecha(c.inicio), c.fin ? fecha(c.fin) : "sin fecha", est,
                    el("div", { class: "op-acc" }, [boton("Editar", function () { FORM = { tipo: "contrato", dato: c }; pintar(); }),
                        c.estado === "terminado" ? null : boton("Terminar", function () { if (!confirm("¿Terminar el contrato de " + c.inquilino + "? La unidad queda sin alquilar desde hoy.")) return;
                            guardar("contratos", Object.assign({}, c, { estado: "terminado", terminado: hoy() })).then(pintar, function (e) { msg(errorTexto(e), "bad"); }); })])]);
            }), D.unidades.length ? "Todavía no hay contratos cargados." : "Primero cargá " + (E.rubro === "plazas" ? "las plazas y sus locales." : "los inmuebles."))]));
        return cont;
    }
    function vistaCobranza() {
        var h = hoy(), mes = MES || I.mesDe(h), cuotas = I.cuotasMes(D, mes, h), cont = [];
        if (FORM && FORM.tipo === "cobro") cont.push(formCobro(FORM.dato, FORM.mes));
        var cobr = { local: 0, usd: 0 }, falta = { local: 0, usd: 0 };
        cuotas.forEach(function (q) { var k = q.moneda === "USD" ? "usd" : "local"; cobr[k] += Math.min(q.cobrado, q.debe); falta[k] += q.saldo; });
        var tono = { pagado: "ok", atrasado: "bad", parcial: "warn", pendiente: "" }, rot = { pagado: "Pagado", atrasado: "Atrasado", parcial: "Pagó una parte", pendiente: "Pendiente" };
        cont.push(el("div", { class: "op-card" }, [
            el("div", { class: "op-acc" }, [el("h2", { text: "Cobranza de " + I.mesTexto(mes) }), boton("← Mes anterior", function () { MES = I.mesMas(mes, -1); FORM = null; pintar(); }),
                mes < I.mesMas(I.mesDe(h), 1) ? boton("Mes siguiente →", function () { MES = I.mesMas(mes, 1); FORM = null; pintar(); }) : null, mes !== I.mesDe(h) ? boton("Este mes", function () { MES = ""; FORM = null; pintar(); }) : null]),
            el("p", { class: "op-muted", text: "Cobrado " + I.bolsaTexto(cobr, MON) + " · falta " + I.bolsaTexto(falta, MON) + "." }),
            tabla(["Inquilino", "Qué alquila", "Vence", "Alquiler", "Cobrado", "Falta", "Estado", ""], cuotas.map(function (q) {
                return fila([q.inquilino + (q.telefono ? " · " + q.telefono : ""), q.propiedad && q.propiedad !== q.unidad ? q.propiedad + " · " + q.unidad : q.unidad, fecha(q.vence), plata(q.debe, q.moneda), plata(q.cobrado, q.moneda), plata(q.saldo, q.moneda),
                    chip(rot[q.estado] + (q.diasAtraso ? " · " + q.diasAtraso + " días" : ""), tono[q.estado]), q.saldo > 0.005 ? boton("Registrar cobro", function () { FORM = { tipo: "cobro", dato: q, mes: mes }; pintar(); }, "is-rojo") : ""]);
            }), "Ese mes no hay contratos vigentes.")]));
        var atr = I.atrasados(D, h);
        if (atr.length && mes === I.mesDe(h)) cont.push(el("div", { class: "op-card is-rojo" }, [el("h2", { text: "Quedó sin cobrar de meses anteriores" }),
            tabla(["Mes", "Inquilino", "Qué alquila", "Falta", "Atraso", ""], atr.map(function (q) {
                return fila([I.mesTexto(q.mes), q.inquilino + (q.telefono ? " · " + q.telefono : ""), q.unidad, plata(q.saldo, q.moneda), chip(q.diasAtraso + " días", "bad"), boton("Registrar cobro", function () { FORM = { tipo: "cobro", dato: q, mes: q.mes }; pintar(); }, "is-rojo")]);
            }))]));
        var cobros = D.cobros.filter(function (x) { return x.mes === mes; }).sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; }), ct = {}; D.contratos.forEach(function (c) { ct[c.id] = c; });
        cont.push(el("div", { class: "op-card" }, [el("h2", { text: "Cobros registrados de " + I.mesTexto(mes) }),
            tabla(["Fecha", "Inquilino", "Monto", "Forma", "Nota", "Cargó", ""], cobros.map(function (x) { var c = ct[x.contrato] || {};
                return fila([fecha(x.fecha), c.inquilino || "—", plata(x.monto, c.moneda), x.forma || "—", x.nota || "", x.por || "", boton("Quitar", function () { if (confirm("¿Quitar este cobro?")) borrar("cobros", x.id).then(pintar, function (e) { msg(errorTexto(e), "bad"); }); })]);
            }), "Todavía no se registró ningún cobro de este mes.")]));
        return cont;
    }
    function vistaVencimientos() {
        return [el("div", { class: "op-card" }, [el("h2", { text: "Contratos que terminan" }),
            el("p", { class: "op-muted", text: "Los contratos de alquiler que terminan en los próximos 90 días o que ya vencieron y siguen activos" + (E.rubro === "plazas" ? ", y nuestros contratos con los dueños de las plazas alquiladas (se avisan con 180 días)." : ".") + " Renovar antes de que venza evita que quede vacío." }),
            listaVencimientos(I.porVencer(D, hoy(), 90))])];
    }

    function pintar() {
        var r = I.resumen(D, hoy()), v = $("in-vista"), nAtr = r.morosos, nVen = r.porVencer.length;
        var tabs = [["resumen", "Resumen"], ["propiedades", E.rubro === "plazas" ? "Plazas y locales" : "Inmuebles"], ["contratos", "Contratos"], ["cobranza", "Cobranza", nAtr], ["vencimientos", "Vencimientos", nVen]];
        var barra = el("div", { class: "op-tabs", role: "tablist" }, tabs.map(function (t) {
            return el("button", { type: "button", role: "tab", class: TAB === t[0] ? "is-on" : "", "aria-selected": TAB === t[0] ? "true" : "false", onclick: function () { TAB = t[0]; FORM = null; pintar(); } }, [t[1], t[2] ? el("b", { text: String(t[2]) }) : null]);
        }));
        var cuerpo = TAB === "propiedades" ? vistaPropiedades(r) : TAB === "contratos" ? vistaContratos() : TAB === "cobranza" ? vistaCobranza() : TAB === "vencimientos" ? vistaVencimientos() : vistaResumen(r);
        v.replaceChildren.apply(v, [barra].concat(cuerpo));
        if (FORM) { var f = v.querySelector("form"); if (f) { f.scrollIntoView({ block: "nearest" }); var p = f.querySelector("input,select"); if (p) p.focus(); } }
    }

    /* ---------- arranque ---------- */
    function arrancar() {
        msg("Cargando…");
        leer().then(function () { msg(""); pintar(); }, function (e) {
            if (e && e.code === "permission-denied") { msg("Esta empresa todavía no está habilitada para guardar datos (falta publicar las reglas del sistema). La pantalla ya está lista: se puede recorrer, pero no guarda hasta que se habilite.", "warn"); pintar(); }
            else msg("No se pudieron leer los datos: " + ((e && e.message) || e), "bad");
        });
    }
    if (!E) { msg("No se indicó la empresa. Volvé al centro de mando y entrá desde la tarjeta.", "bad"); return; }
    document.title = E.nombre + " · Capital Corp";
    if (E.buscador) { $("in-buscador").hidden = false; $("in-buscador").querySelectorAll("a").forEach(function (a, i) { a.href = "buscador-inmuebles.html?p=" + E.buscador + (i ? "&m=urb" : ""); }); }
    if (E.deptos) { $("in-buscador").hidden = false; $("in-buscador").replaceChildren(el("a", { class: "op-btn is-rojo", href: "deptos.html?e=" + E.id, text: "Departamentos: alquilar y comprar" })); }
    if (E.logo) { var lg = $("in-logo"); lg.src = "../images/" + E.logo; lg.alt = E.razon; lg.hidden = false; }
    $("in-eyebrow").textContent = E.grupo + " · " + (E.pais === "paraguay" ? "Paraguay" : "Bolivia") + (E.razon && E.razon !== E.grupo ? " · " + E.razon : "");
    $("in-titulo").textContent = E.rubro === "plazas" ? "Plazas comerciales" : "Inmuebles en alquiler";
    $("in-sub").textContent = E.rubro === "plazas" ? "Plazas propias o alquiladas que desarrollamos y alquilamos por local: ocupación, contratos, cobranza y lo que deja cada plaza. Montos en " + MON + "."
        : "Inmuebles propios alquilados a terceros: ocupación, contratos, cobranza y vencimientos. Montos en " + MON + ".";
    var listo = window.CMFB && CMFB.listo ? CMFB.listo : Promise.resolve();
    listo.then(function () {
        var u = window.firebase && firebase.apps.length && firebase.auth().currentUser;
        if (!u) { msg("Tu sesión del centro de mando venció: volvé a entrar.", "bad"); return; }
        if (!window.HOLD || !HOLD.esDueno(u.uid)) { location.replace("./?sin=holding"); return; }
        arrancar();
    });
})();
