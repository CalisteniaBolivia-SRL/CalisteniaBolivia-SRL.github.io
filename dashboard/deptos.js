/* =====================================================================================================
   Departamentos con compromiso de compra · pantalla (deptos.html?e=pavel-bo | pavel-py). La cuenta está en deptos-logica.js.
   Los avisos los trae el servidor una vez por día (functions/deptos-buscador.js). Las operaciones y los supuestos se guardan en
   inm/<empresa>/propiedad (las mismas reglas de los inmuebles), marcados con su etapa. Nada se manda solo: el mensaje al dueño lo envía la persona.
   ===================================================================================================== */
(function () {
    "use strict";
    var L = window.DEPTOS, $ = function (id) { return document.getElementById(id); }, E = new URLSearchParams(location.search).get("e"), P = L.PAISES[E === "pavel-py" ? "py" : "bo"];
    var META = null, AVISOS = [], OPS = [], GUARDADO = {}, S = L.supuestos({}, P.id), LISTA = null, TAB = "oportunidades", VER = 24, ABIERTA = null, PIDIENDO = false, FILTRO = { v: "", d: "", z: "", max: "", q: "" }, CALC = null;
    var NUEVA = { x: { precio: null, renta: null, dorm: 1, m2: null }, s: {} };

    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); }); return e;
    }
    function hoy() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
    function fecha(iso) { return iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "—"; }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); m.hidden = !t; }
    function quien() { return (window.CM_USUARIO && CM_USUARIO.nombre) || "Dirección"; }
    function error(e) { return e && e.code === "permission-denied" ? "No hay permiso para guardar. Volvé a entrar al centro de mando." : "No se pudo: " + ((e && e.message) || e); }
    function boton(t, fn, cls) { return el("button", { type: "button", class: "op-btn" + (cls ? " " + cls : ""), text: t, onclick: fn }); }
    function kpi(rot, valor, chico, tono) { return el("div", { class: "op-kpi" + (tono ? " is-" + tono : "") }, [el("span", { text: rot }), el("b", { text: valor }), chico ? el("small", { text: chico }) : null]); }
    function chip(t, tono) { return el("span", { class: "op-chip" + (tono ? " is-" + tono : ""), text: t }); }
    function campo(rot, x, cls) { return el("label", { class: "op-campo" + (cls ? " " + cls : "") }, [rot, x]); }
    function inp(tipo, nombre, v, extra) { return el("input", Object.assign({ type: tipo, name: nombre, value: v == null ? "" : v }, tipo === "number" ? { step: "any", min: 0, inputmode: "decimal" } : {}, extra || {})); }
    function sel(nombre, op, v, fn) { var s = el("select", { name: nombre, onchange: fn }, op.map(function (o) { return el("option", { value: o[0], text: o[1] }); })); s.value = v == null ? "" : v; return s; }
    function tabla(cab, filas, vacio) { if (!filas.length) return el("p", { class: "op-vacio", text: vacio || "Nada todavía." }); return el("div", { class: "op-scroll", tabindex: 0 }, [el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, cab.map(function (c) { return el("th", { text: c }); }))]), el("tbody", {}, filas.map(function (f) { return el("tr", {}, f.map(function (c) { return c && c.nodeType ? (c.tagName === "TD" ? c : el("td", {}, [c])) : el("td", { text: c == null ? "" : String(c) }); })); }))])]); }
    function celda(n) { return el("td", { class: n < 0 ? "is-neg" : "is-pos", text: (n > 0 ? "+" : "") + L.usd(n) }); }
    function card(t, hijos, cls) { return el("div", { class: "op-card" + (cls ? " " + cls : "") }, [t ? el("h2", { text: t }) : null].concat(hijos)); }
    function texto(t) { return el("p", { class: "op-muted", text: t }); }
    function sup(op) { return Object.assign({}, S, op && op.s); }

    /* ---------- leer y guardar ---------- */
    function est() { return firebase.firestore().collection(P.pre + "estado"); }
    function props() { return firebase.firestore().collection("inm").doc(P.empresa).collection("propiedad"); }
    function leerAvisos() {
        return est().doc("deptos").get().then(function (d) { META = d.exists ? d.data() : null; var n = (META && META.partes) || 0, t = []; for (var i = 0; i < n; i++) t.push(est().doc("deptos_" + i).get()); return Promise.all(t); })
            .then(function (l) { AVISOS = []; l.forEach(function (d) { try { AVISOS = AVISOS.concat(JSON.parse((d.exists && d.data().t) || "[]")); } catch (e) { msg("Una parte de los avisos no se pudo leer.", "warn"); } }); LISTA = null; });
    }
    function leerOps() { return props().get().then(function (q) { OPS = []; q.forEach(function (d) { var x = d.data(); if (x.etapa === "supuestos") { try { GUARDADO = JSON.parse(x.supuestos || "{}"); } catch (e) { GUARDADO = {}; } } else if (x.etapa) OPS.push(L.deDoc(d.id, x)); }); S = L.supuestos(GUARDADO, P.id); LISTA = null; }); }
    function guardarOp(op) { var ref = op.id ? props().doc(op.id) : props().doc(), d = Object.assign(L.aPropiedad(op), { actualizado: new Date().toISOString(), por: quien() }); return ref.set(d).then(function () { op.id = ref.id; op.actualizado = d.actualizado; if (OPS.indexOf(op) < 0) OPS.push(op); return op; }); }
    function opDe(a) { return OPS.filter(function (o) { return o.link && o.link === a.l; })[0]; }
    function deAviso(x) { var a = x.a; return { nombre: a.t, zona: a.b || "", ciudad: a.z, link: a.l, foto: a.f || "", contacto: a.k || "", tel: a.w || "", etapa: "elegido", x: { precio: Math.round(a.u) || null, renta: x.renta ? x.renta.v : null, dorm: a.d || null, m2: a.m || null, fuera: L.sinTildes(a.z) !== L.sinTildes(P.ciudad) }, s: {}, pagos: [], ingresos: [] }; }
    function elegir(op, b) { b.disabled = true; op.s = sup(op); return guardarOp(op).then(function () { ABIERTA = op.id; TAB = "operaciones"; msg("Guardado en Operaciones.", "ok"); pintar(); window.scrollTo(0, 0); }, function (e) { b.disabled = false; msg(error(e), "bad"); }); }

    /* ---------- oportunidades ---------- */
    function lista() { if (!LISTA) LISTA = L.evaluar(AVISOS, S, P.id); return LISTA; }
    function filtrar() {
        var q = L.sinTildes(FILTRO.q); return lista().filter(function (x) { var a = x.a; return (!FILTRO.v || x.c.veredicto === FILTRO.v) && (!FILTRO.d || (FILTRO.d === "3" ? a.d >= 3 : a.d === +FILTRO.d)) && (!FILTRO.z || a.z === FILTRO.z) && (!FILTRO.max || (a.u && a.u <= +FILTRO.max)) && (!q || L.sinTildes([a.t, a.b, a.z].join(" ")).indexOf(q) >= 0); });
    }
    function vistaOportunidades() {
        if (!META || !META.fecha) return [card("Todavía no hay avisos", [texto("El sistema busca solo todos los días después de las 5:10. Para traerlos ya, tocá «Buscar ahora». Mientras tanto podés usar la calculadora.")])];
        var t = lista(), n = function (v) { return t.filter(function (x) { return x.c.veredicto === v; }).length; }, M = L.mercado(AVISOS), con = t.filter(function (x) { return x.c.precio; }), med = function (f) { return L.mediana(con.map(f)); };
        var c = [el("div", { class: "op-kpis" }, [kpi("Se pagan solos", String(n("cierra")), "Airbnb cubre el pago y después la cuota", n("cierra") ? "ok" : ""), kpi("Sirven, poniendo plata", String(n("aporte")), "ponemos menos de lo que ya es nuestro", n("aporte") ? "warn" : ""), kpi("No cierran", String(n("no")), "con los supuestos de hoy"), kpi("Ya nuestro al mes " + S.meses, L.pct(med(function (x) { return x.c.propioPct; })), "del precio, en un departamento del medio"), kpi("Airbnb aguanta", String(Math.round((med(function (x) { return x.c.aguanta; }) || 0) * 10) / 10).replace(".", ",") + " alquileres", "y la fórmula paga " + String(S.veces).replace(".", ","), med(function (x) { return x.c.aguanta; }) >= S.veces ? "ok" : "bad")])];
        var filasM = []; P.zonas.forEach(function (z) { [1, 2, 3].forEach(function (d) { var m = M[L.sinTildes(z) + "|" + d]; if (m) filasM.push([z, d === 3 ? "3 dormitorios" : d + (d === 1 ? " dormitorio" : " dormitorios"), L.usd(m.v), m.n + " avisos", L.usd(m.venta), m.venta ? L.pct(m.v * 12 / m.venta * 100) : "—"]); }); });
        c.push(card("", [el("details", {}, [el("summary", { text: "A cuánto se alquilan y se venden en cada zona" }), texto("Lo que se pide en los avisos, no lo que se cierra. El valor del medio."), tabla(["Ciudad", "Tipo", "Alquiler por mes", "Medido con", "Precio de venta", "Alquiler de un año sobre el precio"], filasM, "Faltan avisos para calcularlo.")])]));
        var caja = el("div", { class: "op-card" }), cont = el("div", { class: "dp-lista" }), pie = el("div", { class: "op-acc" }), cuenta = el("p", { class: "op-muted" });
        function repintar() { var l = filtrar(); cuenta.textContent = l.length + (l.length === 1 ? " departamento" : " departamentos") + " · última búsqueda " + fecha(META.dia || META.fecha) + " · " + P.sitios + (META.fallas && META.fallas.length ? " · con avisos del servidor: " + META.fallas[0] : ""); cont.replaceChildren.apply(cont, l.slice(0, VER).map(tarjeta)); pie.replaceChildren(); if (l.length > VER) pie.appendChild(boton("Ver más (" + (l.length - VER) + ")", function () { VER += 24; repintar(); })); }
        function f(k) { return function (ev) { FILTRO[k] = ev.target.value; VER = 24; repintar(); }; }
        caja.appendChild(el("div", { class: "op-herr" }, [campo("Resultado", sel("v", [["", "Todos"]].concat(Object.keys(L.VER).map(function (k) { return [k, L.VER[k][0]]; })), FILTRO.v, f("v"))), campo("Dormitorios", sel("d", [["", "Todos"], ["1", "1"], ["2", "2"], ["3", "3 o más"]], FILTRO.d, f("d"))), P.zonas.length > 1 ? campo("Ciudad", sel("z", [["", "Todas"]].concat(P.zonas.map(function (z) { return [z, z]; })), FILTRO.z, f("z"))) : null, campo("Precio hasta (USD)", inp("number", "max", FILTRO.max, { oninput: f("max") })), campo("Buscar", inp("search", "q", FILTRO.q, { placeholder: "barrio o edificio", oninput: f("q") }))]));
        caja.appendChild(cuenta); c.push(caja, cont, pie); repintar(); return c;
    }
    function tarjeta(x) {
        var a = x.a, c = x.c, v = L.VER[c.veredicto], op = opDe(a), p = L.pistas(a, hoy()), cu = [];
        cu.push(el("div", { class: "op-acc" }, [chip(v[0], v[1]), op ? chip(L.etapa(op.etapa)) : null]), el("h3", { text: a.t }), el("span", { class: "dp-precio", text: a.u ? L.usd(a.u) : "Sin precio" }), texto([a.b && a.b !== a.z ? a.b : "", a.z, a.d ? a.d + " dorm." : "", a.m ? Math.round(a.m) + " m²" : "", a.s].filter(Boolean).join(" · ")));
        if (c.precio) cu.push(el("dl", { class: "dp-num" }, [].concat.apply([], [["Alquiler normal (estimado)", L.usd(x.renta.v)], ["Pagamos al dueño por mes", L.usd(c.pago)], ["Airbnb deja por mes", L.usd(c.airbnb.neto)], [c.flujo < 0 ? "Hay que poner por mes" : "Sobra por mes", L.usd(Math.abs(c.flujo)), c.flujo < 0 ? "is-neg" : "is-pos"], ["Ya nuestro al mes " + S.meses, L.usd(c.propio) + " (" + L.pct(c.propioPct) + ")"], ["Saldo que paga el banco", L.usd(c.presta)], ["Después, Airbnb menos cuota", L.usd(c.despues), c.despues < 0 ? "is-neg" : "is-pos"]].map(function (r) { return [el("dt", { text: r[0] }), el("dd", { class: r[2] || "", text: r[1] })]; }))));
        else cu.push(texto(c.motivos[0]));
        if (p.length) cu.push(texto("Para negociar: " + p.join(" · ") + "."));
        if (a.rep > 1) cu.push(texto("Hay " + a.rep + " avisos iguales."));
        cu.push(el("div", { class: "op-acc" }, [boton("Ver la cuenta", function () { CALC = op || deAviso(x); TAB = "calculadora"; pintar(); window.scrollTo(0, 0); }, "is-fuerte"), /^https:\/\//.test(a.l || "") ? el("a", { class: "op-btn", href: a.l, target: "_blank", rel: "noopener noreferrer", text: "Abrir aviso" }) : null, op ? null : boton("Elegir", function (ev) { elegir(deAviso(x), ev.target); })]));
        return el("article", { class: "op-card dp-av" }, [/^https:\/\//.test(a.f || "") ? el("img", { class: "dp-foto", src: a.f, alt: "", loading: "lazy", referrerpolicy: "no-referrer", onerror: function () { this.remove(); } }) : null, el("div", { class: "dp-cuerpo" }, cu)]);
    }

    /* ---------- calculadora ---------- */
    function resultado(x, s) {
        var c = L.calcular(x, s), v = L.VER[c.veredicto], o = [card(v[0], [el("ul", { class: "dp-mot" }, c.motivos.map(function (m) { return el("li", { text: m }); }))], "is-rojo")]; if (!c.precio) return o;
        o.push(el("div", { class: "op-kpis" }, [kpi("Pagamos al dueño", L.usd(c.pago), "por mes, " + c.mesesPago + " meses"), kpi("Airbnb deja", L.usd(c.airbnb.neto), "por mes, ya sin comisión, impuestos, limpieza, servicios y expensas"), kpi(c.flujo < 0 ? "Hay que poner" : "Sobra", L.usd(Math.abs(c.flujo)), "por mes", c.flujo < 0 ? "bad" : "ok"), kpi("Ya es nuestro", L.pct(c.propioPct), L.usd(c.propio) + " al mes " + s.meses), kpi("Saldo", L.usd(c.saldo), c.falta > 1 ? "el banco cubre " + L.usd(c.presta) + "; faltan " + L.usd(c.falta) : "lo cubre el banco", c.falta > 1 ? "bad" : "ok"), kpi("Cuota del banco", L.usd(c.cuotaBanco), "por mes, " + s.anios + " años al " + L.pct(s.tasa))]));
        o.push(card("Cuánta plata nuestra hace falta", [tabla(["Para qué", "USD"], [["Amoblar y equipar", L.usd(c.amoblar)], ["Pago inicial al dueño", L.usd(c.inicial)], ["Lo que Airbnb no cubre en " + c.mesesPago + " meses", L.usd(c.aporteMes * c.mesesPago)], ["Lo que no presta el banco", L.usd(c.falta)], ["Impuesto de compra, escritura y gastos", L.usd(c.gastos)], [el("b", { text: "Total" }), el("b", { text: L.usd(c.total) })]]), texto("Si al final no se compra y el contrato no obliga a devolver, se pierde lo pagado de más sobre un alquiler normal: " + L.usd(c.riesgo) + ".")]));
        var oc = [s.ocupacion, 30, 40, 50, 60, 70, 80, 90].filter(function (n, i, l) { return l.indexOf(n) === i; }).sort(function (a, b) { return a - b; });
        o.push(card("Según cuántas noches se ocupa", [tabla(["Noches ocupadas de cada 100", "Airbnb deja", "Durante el acuerdo, por mes", "Con el banco, por mes"], oc.map(function (n) { var a = L.airbnb(x, s, n).neto; return [n + (n === s.ocupacion ? " (la de la cuenta)" : ""), L.usd(a), celda(a - c.pago), celda(a - c.cuotaBanco)]; })), texto((c.ocupPago == null ? "Ni lleno todo el mes cubre el pago al dueño." : "Cubre el pago al dueño con " + Math.ceil(c.ocupPago) + " noches de cada 100.") + " " + (c.ocupBanco == null ? "Ni lleno cubre la cuota del banco." : "Cubre la cuota del banco con " + Math.ceil(c.ocupBanco) + " de cada 100."))]));
        o.push(card("Según cuántas veces el alquiler pagamos", [tabla(["Se paga", "Por mes", "Ya nuestro al mes " + s.meses, "Saldo", "Sobra o falta por mes"], [1, 1.5, 2, 2.5, 3].map(function (n) { var k = L.calcular(x, Object.assign({}, s, { veces: n })); return [String(n).replace(".", ",") + " veces", L.usd(k.pago), L.pct(k.propioPct), L.usd(k.saldo), celda(k.flujo)]; })), texto("Supone que todo lo pagado descuenta del precio.")]));
        o.push(card("", [el("details", {}, [el("summary", { text: "Ver mes por mes" }), tabla(["Mes", "Pagamos", "Airbnb deja", "Saldo con el dueño", "Plata nuestra puesta"], L.planPagos(c).map(function (f) { return [f.mes, L.usd(f.pago), L.usd(f.airbnb), L.usd(f.saldo), L.usd(f.puesto)]; }))])])); return o;
    }
    function vistaCalculadora() {
        var op = CALC || (CALC = JSON.parse(JSON.stringify(NUEVA))), x = op.x, s = sup(op), res = el("div", { class: "dp-res", "aria-live": "off" }), CX = ["precio", "renta", "dorm", "m2", "tarifa", "expensas", "amoblar", "inicial"];
        function cambio(ev) { var k = ev.target.name, v = ev.target.type === "checkbox" ? ev.target.checked : L.num(ev.target.value); if (k === "fuera" || CX.indexOf(k) >= 0) x[k] = v; else { op.s = Object.assign({}, op.s); var c = L.CAMPOS.filter(function (y) { return y[0] === k; })[0]; if (v == null || v < c[2] || v > c[3]) delete op.s[k]; else op.s[k] = v; } s = sup(op); res.replaceChildren.apply(res, resultado(x, s)); }
        function n(rot, k, v, ph) { return campo(rot, inp("number", k, v, { placeholder: ph == null ? "" : Math.round(ph) })); }
        var chk = el("input", { type: "checkbox", name: "fuera" }); chk.checked = !!x.fuera; var f = el("form", { class: "op-card", oninput: cambio, onsubmit: function (ev) { ev.preventDefault(); } }, [el("h2", { text: op.nombre || "Un departamento cualquiera" }), texto("En dólares. Lo que dejes vacío usa los supuestos."), el("div", { class: "op-grid" }, [
            n("Precio de venta", "precio", x.precio), n("Alquiler normal por mes", "renta", x.renta), n("Dormitorios", "dorm", x.dorm), n("Metros cuadrados", "m2", x.m2), n("Veces el alquiler", "veces", s.veces), n("Meses", "meses", s.meses), n("Pago inicial", "inicial", x.inicial, s.inicial), n("Rebaja del precio (%)", "rebaja", s.rebaja), n("Precio por noche", "tarifa", x.tarifa, L.tarifaDe(x.dorm || 1, s, x.fuera)), n("Noches ocupadas de cada 100", "ocupacion", s.ocupacion), n("Expensas por mes", "expensas", x.expensas, (x.m2 || 50) * s.expensaM2), n("Amoblar", "amoblar", x.amoblar, s.amoblarBase + s.amoblarDorm * (x.dorm || 1)), n("El banco presta hasta (%)", "financia", s.financia), n("Interés por año (%)", "tasa", s.tasa)]),
            el("label", { class: "op-campo", style: "flex-direction:row;align-items:center;gap:8px" }, [chk, "Está fuera de " + P.ciudad]),
            el("div", { class: "op-acc" }, [boton(op.id ? "Guardar en la operación" : "Guardar en Operaciones", function (ev) { if (!x.precio || !x.renta) { msg("Falta el precio o el alquiler.", "bad"); return; } var b = ev.target; if (!op.nombre) op.nombre = "Departamento de " + (x.dorm || 1) + " dorm."; if (!op.etapa) op.etapa = "elegido"; elegir(op, b); }, "is-fuerte"), boton("Empezar de cero", function () { CALC = null; pintar(); })])]);
        res.replaceChildren.apply(res, resultado(x, s)); return [el("div", { class: "dp-calc" }, [f, res])];
    }

    /* ---------- operaciones ---------- */
    function vistaOperaciones() {
        var op = OPS.filter(function (o) { return o.id === ABIERTA; })[0]; if (op) return detalle(op);
        var orden = L.ETAPAS.map(function (e) { return e[0]; }), l = OPS.slice().sort(function (a, b) { return orden.indexOf(a.etapa) - orden.indexOf(b.etapa); });
        return [card("Departamentos elegidos", [tabla(["Departamento", "Etapa", "Precio", "Pagado", "Saldo", "Aviso", ""], l.map(function (o) { var a = L.avance(o, hoy()), fir = o.etapa === "firmado" || o.etapa === "banco"; return [o.nombre, chip(L.etapa(o.etapa), o.etapa === "comprado" ? "ok" : ""), L.usd(a.c.precio), L.usd(a.pagado), L.usd(a.saldo), fir && a.atraso > 1 ? chip("Falta registrar o pagar " + L.usd(a.atraso), "bad") : a.avisoBanco ? chip(a.faltan < 0 ? "Venció el plazo" : "Banco: faltan " + a.faltan + " días", "warn") : fir && !o.firma ? chip("Falta la fecha de firma", "warn") : "", boton("Abrir", function () { ABIERTA = o.id; pintar(); window.scrollTo(0, 0); })]; }), "Todavía no elegiste ninguno. En Oportunidades tocá «Elegir».")])];
    }
    function detalle(op) {
        var s = op.s = sup(op), a = L.avance(op, hoy()), c = a.c, firmado = ["firmado", "banco", "comprado"].indexOf(op.etapa) >= 0;
        function graba(b, t) { b.disabled = true; guardarOp(op).then(function () { msg(t || "Guardado.", "ok"); pintar(); }, function (e) { b.disabled = false; msg(error(e), "bad"); }); }
        var f = el("form", { class: "op-card", onsubmit: function (ev) { ev.preventDefault(); var g = f.elements, et = g.etapa.value; if (["firmado", "banco"].indexOf(et) >= 0 && !g.firma.value) { msg("Poné la fecha de firma del contrato.", "bad"); return; } op.nombre = g.nombre.value.trim() || op.nombre; op.etapa = et; op.firma = g.firma.value; op.contacto = g.contacto.value.trim(); op.tel = g.tel.value.trim(); op.nota = g.nota.value.trim(); graba(g.ok); } }, [el("h2", { text: "Datos" }), el("div", { class: "op-grid" }, [campo("Nombre", inp("text", "nombre", op.nombre, { maxlength: 80 }), "is-ancho"), campo("Etapa", sel("etapa", L.ETAPAS, op.etapa)), campo("Firma del contrato", inp("date", "firma", op.firma)), campo("Dueño o agente", inp("text", "contacto", op.contacto, { maxlength: 80 })), campo("WhatsApp", inp("tel", "tel", op.tel, { maxlength: 30 })), campo("Nota", inp("text", "nota", op.nota, { maxlength: 400 }), "is-ancho")]), el("div", { class: "op-acc" }, [el("button", { type: "submit", name: "ok", class: "op-btn is-fuerte", text: "Guardar" }), boton("Ver la cuenta", function () { CALC = op; TAB = "calculadora"; pintar(); window.scrollTo(0, 0); }), /^https:\/\//.test(op.link || "") ? el("a", { class: "op-btn", href: op.link, target: "_blank", rel: "noopener noreferrer", text: "Abrir aviso" }) : null, boton("Quitar", function () { if (confirm("¿Quitar «" + op.nombre + "» de Operaciones? Se borran también sus pagos anotados.")) props().doc(op.id).delete().then(function () { OPS = OPS.filter(function (o) { return o !== op; }); if (CALC === op) CALC = null; ABIERTA = null; msg(""); pintar(); }, function (e) { msg(error(e), "bad"); }); })])]);
        var o = [el("div", { class: "op-acc" }, [boton("← Todas", function () { ABIERTA = null; pintar(); }), el("h2", { style: "margin:0", text: op.nombre }), chip(L.etapa(op.etapa))]), el("div", { class: "op-kpis" }, [kpi("Precio acordado", L.usd(c.precio)), kpi("Pagado al dueño", L.usd(a.pagado), c.precio ? L.pct(a.pagado / c.precio * 100) + " del precio" : ""), kpi("Saldo", L.usd(a.saldo)), kpi("Entró por Airbnb", L.usd(a.entro), a.nIngresos ? "promedio " + L.usd(a.entro / a.nIngresos) + "; la cuenta esperaba " + L.usd(c.airbnb && c.airbnb.neto) : "todavía nada"), op.firma ? kpi("Entra el banco", fecha(a.fin), a.faltan >= 0 ? "faltan " + a.faltan + " días" : "venció hace " + -a.faltan + " días", a.avisoBanco ? "warn" : "") : null]), f];
        if (firmado) {
            if (a.atraso > 1) o.push(card("Falta " + L.usd(a.atraso), [texto("Según lo pactado, a hoy tendrían que estar pagados " + L.usd(a.debia) + ".")], "is-rojo"));
            if (a.avisoBanco) o.push(card("Es momento de mover el banco", [texto("Presentá la carpeta ahora: hay que llegar al " + fecha(a.fin) + " con el crédito aprobado por " + L.usd(a.saldo) + ".")], "is-rojo"));
            o.push(registro(op, "pagos", "Pagos al dueño", c.pago, graba), registro(op, "ingresos", "Lo que dejó Airbnb (neto del mes)", null, graba));
        } else if (c.precio) {
            var t = el("textarea", { class: "dp-texto", "aria-label": "Mensaje para el dueño" }); t.value = L.propuesta(op, P.id === "py" ? "Proverbios EAS" : "Pavelcorp SRL"); var w = L.telWa(op.tel, P.id);
            o.push(card("Propuesta para el dueño", [texto("Revisala y cambiá lo que quieras. No se manda sola: se abre tu WhatsApp con el texto y lo enviás vos."), t, el("div", { class: "op-acc" }, [w ? boton("Abrir en WhatsApp", function () { window.open("https://wa.me/" + w + "?text=" + encodeURIComponent(t.value), "_blank", "noopener"); }, "is-fuerte") : null, boton("Copiar", function () { navigator.clipboard.writeText(t.value).then(function () { msg("Copiado.", "ok"); }, function () { t.select(); msg("Seleccionado: copialo con el menú.", "warn"); }); }), w ? null : chip("Sin WhatsApp cargado")])]));
        }
        if (op.etapa !== "comprado") o.push(vistaContrato()[0]); return o;
    }
    function registro(op, k, titulo, sugerido, graba) {
        var m = inp("number", "m", sugerido ? Math.round(sugerido) : ""), f = inp("date", "f", hoy());
        return card(titulo, [el("div", { class: "op-herr" }, [campo("Fecha", f), campo("Monto (USD)", m), boton("Anotar", function (ev) { var v = L.num(m.value); if (!(v > 0 || (k === "ingresos" && v != null && v !== 0)) || !f.value) { msg("Poné la fecha y el monto.", "bad"); return; } op[k] = (op[k] || []).concat([{ f: f.value, m: v }]).sort(function (a, b) { return a.f < b.f ? 1 : -1; }); graba(ev.target, "Anotado."); }, "is-fuerte")]), tabla(["Fecha", "USD", ""], (op[k] || []).map(function (p, i) { return [fecha(p.f), L.usd(p.m), boton("Quitar", function (ev) { if (!confirm("¿Quitar este registro?")) return; op[k] = op[k].filter(function (_, j) { return j !== i; }); graba(ev.target, "Quitado."); })]; }), "Todavía no hay nada anotado.")]);
    }

    /* ---------- supuestos y contrato ---------- */
    function vistaSupuestos() {
        var grupos = {}; L.CAMPOS.forEach(function (c) { (grupos[c[4]] = grupos[c[4]] || []).push(c); });
        var base = L.supuestos({}, P.id), aviso = el("p", { class: "op-msg", role: "alert" }), f = el("form", { class: "dp-res", novalidate: true, onsubmit: function (ev) {
            ev.preventDefault(); var n = {}, mal = null; L.CAMPOS.forEach(function (c) { var v = L.num(f.elements[c[0]].value); if (v == null || v < c[2] || v > c[3]) mal = mal || "«" + c[1] + "» tiene que estar entre " + c[2] + " y " + c[3] + "."; else if (v !== base[c[0]]) n[c[0]] = v; }); aviso.textContent = mal || ""; aviso.className = "op-msg is-bad"; if (mal) return;
            f.elements.ok.disabled = true; props().doc("supuestos").set({ nombre: "Supuestos", etapa: "supuestos", tenencia: "compromiso", supuestos: JSON.stringify(n), actualizado: new Date().toISOString(), por: quien() }).then(function () { GUARDADO = n; S = L.supuestos(n, P.id); LISTA = null; msg("Guardado. Se recalcularon todos los avisos.", "ok"); pintar(); }, function (e) { f.elements.ok.disabled = false; aviso.textContent = error(e); });
        } }, Object.keys(grupos).map(function (g) { return card(g, [el("div", { class: "op-grid" }, grupos[g].map(function (c) { return campo(c[1], inp("number", c[0], S[c[0]])); }))]); }).concat([aviso, el("div", { class: "op-acc" }, [el("button", { type: "submit", name: "ok", class: "op-btn is-fuerte", text: "Guardar" })])]));
        return [card("De dónde salen", [texto("El precio por noche y la ocupación parten de promedios publicados de Airbnb en " + P.ciudad + " (AirROI, AirDNA, Airbtics y BnbCalc, 31/12/2026), que entre sí difieren bastante. Lo del banco, los impuestos, las expensas y amoblar son estimaciones: hay que confirmarlas con el banco, el contador y el edificio. Las operaciones ya elegidas conservan los supuestos con los que se guardaron.")]), f];
    }
    function vistaContrato() { return [card("Lo que tiene que decir el contrato", [texto("Lista para el abogado. Sin estos puntos, la plata que se paga de más queda en riesgo."), el("ol", { class: "dp-mot" }, L.CONTRATO.map(function (t) { return el("li", { text: t }); }))])]; }

    /* ---------- pintar y arranque ---------- */
    function pintar() {
        var v = $("dp-vista"), ab = OPS.filter(function (o) { return o.etapa !== "descartado" && o.etapa !== "comprado"; }).length, T = [["oportunidades", "Oportunidades"], ["calculadora", "Calculadora"], ["operaciones", "Operaciones", ab], ["supuestos", "Supuestos"], ["contrato", "Contrato"]];
        var barra = el("div", { class: "op-tabs", role: "tablist" }, T.map(function (t) { return el("button", { type: "button", role: "tab", class: TAB === t[0] ? "is-on" : "", "aria-selected": TAB === t[0] ? "true" : "false", onclick: function () { if (TAB === t[0] && t[0] === "operaciones") ABIERTA = null; TAB = t[0]; pintar(); } }, [t[1], t[2] ? el("b", { text: String(t[2]) }) : null]); }));
        var c = { calculadora: vistaCalculadora, operaciones: vistaOperaciones, supuestos: vistaSupuestos, contrato: vistaContrato }[TAB] || vistaOportunidades; v.replaceChildren.apply(v, [barra].concat(c()));
        var b = $("dp-buscar"), co = PIDIENDO || (META && META.corriendo && Date.now() - Date.parse(META.corriendo) < 15 * 60000); b.disabled = !!co; b.textContent = co ? "Buscando…" : "Buscar ahora";
    }
    $("dp-buscar").onclick = function () {
        if (PIDIENDO) return; PIDIENDO = true; pintar(); msg("Buscando avisos. Tarda unos minutos; podés seguir usando la pantalla.");
        var ref = firebase.firestore().collection("inb_orden").doc(), baja = null, t = setTimeout(function () { fin({ estado: "error", error: "El servidor no contestó. Probá de nuevo en unos minutos." }); }, 600000);
        function fin(o) { clearTimeout(t); if (baja) baja(); PIDIENDO = false; if (o.estado !== "listo") { pintar(); msg(o.error || "No se pudo buscar.", "bad"); return; } leerAvisos().then(function () { pintar(); msg("Búsqueda terminada: " + (o.nuevos || 0) + " departamentos nuevos.", "ok"); }, function (e) { pintar(); msg(error(e), "bad"); }); }
        ref.set({ tipo: "buscar", para: "deptos", pais: P.id, fecha: new Date().toISOString(), por: quien(), estado: "pedido" }).then(function () { baja = ref.onSnapshot(function (d) { var x = d.data(); if (x && x.estado !== "pedido") fin(x); }); }, function (e) { fin({ estado: "error", error: error(e) }); });
    };
    $("dp-volver").href = "inmuebles.html?e=" + P.empresa; $("dp-eyebrow").textContent = "Pavel Corp · " + P.nombre + " · " + (P.id === "py" ? "Proverbios EAS" : "Pavelcorp SRL"); document.title = "Departamentos · Pavel Corp " + P.nombre;
    $("dp-sub").textContent = "Le alquilamos al dueño con compromiso de compra, pagamos más que el alquiler y todo descuenta del precio. Mientras, va en Airbnb. Al final, el banco paga el saldo. Montos en dólares.";
    (window.CMFB && CMFB.listo ? CMFB.listo : Promise.resolve()).then(function () {
        var u = window.firebase && firebase.apps.length && firebase.auth().currentUser; if (!u) { msg("Tu sesión del centro de mando venció: volvé a entrar.", "bad"); return; } if (!HOLD.esDueno(u.uid)) { location.replace("./?sin=holding"); return; }
        Promise.all([leerAvisos(), leerOps()]).then(function () { msg(""); pintar(); }, function (e) { msg("No se pudieron leer los datos: " + ((e && e.message) || e), "bad"); pintar(); });
    });
})();
