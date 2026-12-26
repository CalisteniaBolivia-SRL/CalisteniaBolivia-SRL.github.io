/* =====================================================================================================
   Buscador de inmuebles (SIP) · pantalla. Hoy · Todos · Ficha (#a=<id>) · Configuración.
   Los números salen de buscador-logica.js. Los avisos los trae el servidor (functions/inmuebles-buscador.js) o se cargan acá.
   Todo se guarda en Firestore (inb_*), solo para Dirección General. Nada de avisos ni máximos en el repositorio.
   ===================================================================================================== */
(function () {
    "use strict";
    var B = window.INB, $ = function (id) { return document.getElementById(id); };
    var AVISOS = {}, CFG = null, REG = B.reglas({}), EST = null, USO = null, TC = null, HIST = null, TAB = "hoy", FORM = null, FIL = { orden: "ver" }, LISTO = false, PIDIENDO = null, BORRADOR = null;
    /* Botones para mirar a mano los sitios que no permiten la lectura automática. */
    var SITIOS = [["InfoCasas · terrenos en alquiler", "https://www.infocasas.com.py/alquiler/terrenos/asuncion"], ["InfoCasas · terrenos en venta", "https://www.infocasas.com.py/venta/terrenos/asuncion"], ["RE/MAX", "https://www.remax.com.py/"], ["Century 21", "https://century21.com.py/"], ["MercadoLibre", "https://inmuebles.mercadolibre.com.py/"]];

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
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
    function fecha(iso) { return iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "sin dato"; }
    function cuando(iso) { if (!iso) return "—"; return new Intl.DateTimeFormat("es-BO", { timeZone: "America/La_Paz", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso)); }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); m.hidden = !t; }
    function db() { return firebase.firestore(); }
    function quien() { return (window.CM_USUARIO && CM_USUARIO.nombre) || ""; }
    function boton(t, fn, cls) { return el("button", { type: "button", class: "op-btn" + (cls ? " " + cls : ""), text: t, onclick: fn }); }
    function chip(t, tono) { return el("span", { class: "op-chip" + (tono ? " is-" + tono : ""), text: t }); }
    function campo(rot, input, cls) { return el("label", { class: "op-campo" + (cls ? " " + cls : "") }, [rot, input]); }
    function inp(tipo, nombre, valor, extra) { return el("input", Object.assign({ type: tipo, name: nombre, value: valor == null ? "" : valor }, tipo === "number" ? { step: "any", min: 0, inputmode: "decimal" } : {}, extra || {})); }
    function sel(nombre, ops, valor, fn) { var s = el("select", { name: nombre, onchange: fn }, ops.map(function (o) { return el("option", { value: o[0], text: o[1] }); })); s.value = valor == null ? "" : valor; return s; }
    function card(t, hijos, cls) { return el("section", { class: "op-card" + (cls ? " " + cls : "") }, [t ? el("h2", { text: t }) : null].concat(hijos)); }
    function kpi(rot, valor, chico, tono) { return el("div", { class: "op-kpi" + (tono ? " is-" + tono : "") }, [el("span", { text: rot }), el("b", { text: valor, title: valor }), chico ? el("small", { text: chico }) : null]); }
    function valores(form) { var o = {}; Array.prototype.forEach.call(form.elements, function (x) { if (x.name) o[x.name] = x.type === "number" ? (x.value === "" ? null : Number(x.value)) : x.type === "checkbox" ? x.checked : x.value.trim(); }); return o; }
    function error(e) { return e && e.code === "permission-denied" ? "No se pudo guardar: tu sesión no tiene permiso. Salí y volvé a entrar con tu usuario del ERP." : "No se pudo guardar: " + ((e && e.message) || e); }
    function falla(e) { msg(error(e), "bad"); }
    var TONO = { "VA": "ok", "VA CON AJUSTES": "warn", "NO VA": "bad", "SIN DATOS": "" };
    function tcv() { return TC && TC.v; }
    function calc(a) { return B.calcular(a, REG, tcv()); }
    /* solo se abren links http(s): un aviso no puede meter otra cosa */
    function linkSeguro(u) { return /^https?:\/\//i.test(String(u || "")) ? u : null; }
    function guardarAviso(id, x) { return db().collection("inb_aviso").doc(id).set(x, { merge: true }); }
    function nota(a, t) { return (a.notas || []).concat([{ f: new Date().toISOString(), por: quien(), t: t }]).slice(-60); }

    /* ---------- lista ---------- */
    function vivos() { return Object.keys(AVISOS).map(function (k) { return AVISOS[k]; }).filter(function (a) { return !a.duplicadoDe; }); }
    function conCalculo(l) { return l.map(function (a) { return { a: a, c: calc(a) }; }); }
    function item(x) {
        var a = x.a, c = x.c, un = a.operacion === "alquiler" ? "/mes" : "", ch = [chip(c.veredicto, TONO[c.veredicto])];
        if (a.estado !== "Nuevo") ch.push(chip(a.estado));
        if (a.baja) ch.push(chip("Bajó de precio el " + fecha(a.baja.f).slice(0, 5), "ok"));
        (a.senales || []).forEach(function (s) { ch.push(chip(s)); });
        (a.riesgos || []).forEach(function (s) { ch.push(chip(s, "bad")); });
        if (B.vieja(a, hoy())) ch.push(chip("más de 6 meses publicado", "warn"));
        if ((a.confirmar || []).length) ch.push(chip("confirmar " + B.lista(a.confirmar), "warn"));
        return el("button", { type: "button", class: "bi-item", onclick: function () { location.hash = "a=" + a.id; } }, [
            el("b", { text: a.titulo || "Aviso sin título" }),
            el("span", { class: "bi-num" }, [el("strong", { text: c.pedido != null ? B.usd(c.pedido) + un : "sin precio" }), "máx. " + (c.maximo > 0 ? B.usd(c.maximo) + un : c.maximo === 0 ? "no cierra" : "sin dato")]),
            el("small", { text: [a.zona || "zona sin dato", a.m2 ? B.redondo(a.m2) + " m²" : "m² sin dato", a.operacion === "alquiler" ? "Alquiler" : a.operacion === "venta" ? "Venta" : "operación sin dato", a.tipo === "local" ? "Local" : "Terreno", a.fuente].join(" · ") }),
            el("div", { class: "bi-chips" }, ch)]);
    }
    function lista(l, vacio, tope) {
        if (!l.length) return el("p", { class: "op-vacio", text: vacio });
        var n = tope || 40, caja = el("div", { class: "bi-lista" }, l.slice(0, n).map(item));
        if (l.length <= n) return caja;
        return el("div", { class: "op-card", style: "padding:0;border:0;background:none" }, [caja, boton("Ver " + Math.min(40, l.length - n) + " más (quedan " + (l.length - n) + ")", function (ev) { ev.target.parentNode.replaceWith(lista(l, vacio, n + 40)); })]);
    }

    /* ---------- Hoy ---------- */
    function vistaHoy() {
        var h = hoy(), l = B.ordenar(conCalculo(vivos().filter(function (a) { return a.estado !== "Descartado" && a.estado !== "Cerrado"; })), h), b = EST && EST.busqueda, out = [];
        var nuevos = l.filter(function (x) { return x.a.visto1 === h; }), bajas = l.filter(function (x) { return x.a.baja && B.dias(x.a.baja.f, h) <= 7; });
        var va = l.filter(function (x) { return x.c.veredicto === "VA"; }).length, aj = l.filter(function (x) { return x.c.veredicto === "VA CON AJUSTES"; }).length;
        out.push(el("div", { class: "op-kpis" }, [
            kpi("Cierran", String(va), "con tus reglas, como están", va ? "ok" : ""), kpi("Con ajustes", String(aj), "si bajan hasta 30 %", aj ? "warn" : ""), kpi("Nuevos hoy", String(nuevos.length), "de " + l.length + " en la lista"),
            kpi("Última búsqueda", b ? cuando(b.fecha) : "ninguna", b ? (b.ok ? b.nuevos + " nuevos · " + b.bajas + " bajas" : "falló") : "todavía no corrió", b && !b.ok ? "bad" : "")]));
        out.push(card("Los 10 mejores", [el("p", { class: "op-muted", text: "Por veredicto y margen. La renta a inquilinos es un supuesto hasta que cargues la real." }), lista(l.filter(function (x) { return /^VA/.test(x.c.veredicto); }).slice(0, 10), "Ninguno cierra todavía con tus reglas. En «Todos» están los que no van y por qué.")], "is-rojo"));
        out.push(card("Bajaron de precio (7 días)", [lista(bajas, "Nadie bajó el precio esta semana.", 10)]));
        out.push(card("Nuevos de hoy", [lista(nuevos, "Hoy no hay avisos nuevos.", 10)]));
        out.push(card("Estado del buscador", [estadoBuscador()]));
        out.push(card("Sitios para mirar a mano", [el("p", { class: "op-muted", text: "Estos sitios prohíben o bloquean la lectura automática. Si ves algo, copiá el link y usá «Agregar aviso»." }), el("div", { class: "op-acc" }, SITIOS.map(function (s) { return el("a", { class: "op-btn", href: s[1], target: "_blank", rel: "noopener noreferrer", text: s[0] }); }))]));
        return out;
    }
    function estadoBuscador() {
        var b = EST && EST.busqueda, p = EST && EST.programada, c = EST && EST.correo, dl = [];
        function par(k, v, cls) { dl.push(el("dt", { text: k }), el("dd", { class: cls || "", text: v })); }
        par("Búsqueda diaria", REG.activo ? "todos los días a las " + REG.hora + " (hora de Bolivia)" : "apagada en Configuración");
        par("Última diaria", p ? cuando(p.fecha) + (p.ok ? "" : " · falló") : "todavía no corrió");
        par("Correo", c ? (c.ok ? "enviado y confirmado por Gmail, " + cuando(c.fecha) : "NO enviado: " + c.error) : "todavía no se mandó ninguno", c && !c.ok ? "bi-sin" : "");
        if (b) (b.fuentes || []).forEach(function (f) { par(f.nombre, f.ok ? "bien · " + f.nuevos + " nuevos, " + f.vistos + " ya vistos" : "falló: " + f.error); });
        if (b && b.pendientes) par("Quedaron para después", b.pendientes + " avisos, por el tope de lecturas");
        par("Tipo de cambio", TC ? "Gs " + B.redondo(TC.v) + " por dólar · " + TC.fuente + ", " + fecha(TC.fecha) : "sin dato");
        var mes = hoy().slice(0, 7), u = USO && USO.mes === mes ? USO : { lecturas: 0 };
        par("Gasto del mes", "USD " + ((u.lecturas || 0) * REG.costoLectura).toFixed(2).replace(".", ",") + " · " + (u.lecturas || 0) + " de " + REG.topeMes + " lecturas");
        var o = el("div", { class: "op-card", style: "padding:0;border:0;background:none" }, [el("dl", { class: "bi-datos" }, dl)]);
        if (b && b.fallas && b.fallas.length) o.appendChild(el("ul", { class: "bi-ul bi-sin" }, b.fallas.map(function (f) { return el("li", { text: f }); })));
        return o;
    }

    /* ---------- Todos ---------- */
    function vistaTodos() {
        var res = el("div", { class: "op-card", style: "padding:0;border:0;background:none" });
        function filtrar() {
            var l = B.ordenar(conCalculo(vivos()), hoy()).filter(function (x) {
                var a = x.a, c = x.c;
                if (FIL.estado ? a.estado !== FIL.estado : a.estado === "Descartado") return false;
                return (!FIL.zona || a.zona === FIL.zona) && (!FIL.op || a.operacion === FIL.op) && (!FIL.tipo || a.tipo === FIL.tipo) && (!FIL.ver || c.veredicto === FIL.ver) && (!(FIL.m2 > 0) || a.m2 >= FIL.m2) && (!(FIL.precio > 0) || (c.pedido != null && c.pedido <= FIL.precio));
            });
            res.replaceChildren(el("p", { class: "op-muted", text: l.length + (l.length === 1 ? " aviso" : " avisos") }), lista(l, "Ningún aviso con esos filtros."));
        }
        function f(k, num) { return function (ev) { FIL[k] = num ? Number(ev.target.value) || null : ev.target.value; filtrar(); }; }
        function todas(l) { return [["", "Todas"]].concat(l.map(function (x) { return [x, x]; })); }
        var zonas = REG.zonas.slice(); vivos().forEach(function (a) { if (a.zona && zonas.indexOf(a.zona) < 0) zonas.push(a.zona); });
        filtrar();
        return [card("", [el("div", { class: "bi-filtros" }, [
            campo("Zona", sel("zona", todas(zonas), FIL.zona, f("zona"))), campo("Operación", sel("op", [["", "Todas"], ["alquiler", "Alquiler"], ["venta", "Venta"]], FIL.op, f("op"))),
            campo("Veredicto", sel("ver", todas(B.VEREDICTOS).map(function (x) { return x[0] ? x : ["", "Todos"]; }), FIL.ver, f("ver"))), campo("Estado", sel("estado", [["", "Todos menos descartados"]].concat(B.ESTADOS.map(function (x) { return [x, x]; })), FIL.estado, f("estado"))),
            campo("Tipo", sel("tipo", [["", "Todos"], ["terreno", "Terreno"], ["local", "Local"]], FIL.tipo, f("tipo"))), campo("Desde m²", inp("number", "m2", FIL.m2, { oninput: f("m2", true) })), campo("Hasta USD", inp("number", "precio", FIL.precio, { oninput: f("precio", true) }))])]), res];
    }

    /* ---------- Ficha ---------- */
    function dato(v, f) { return v == null || v === "" ? el("dd", { class: "bi-sin", text: "sin dato" }) : el("dd", {}, [f ? f(v) : String(v)]); }
    function vistaFicha(id) {
        var a = AVISOS[id]; if (!a) return [card("", [el("p", { class: "op-vacio", text: "Ese aviso no está en la lista." }), boton("Volver", volver)])];
        var sup = Object.assign({}, a.sup || {}), numeros = el("div", { class: "op-card", style: "padding:0;border:0;background:none" }), aviso = el("p", { class: "op-msg", role: "status" }), guardarB, u = linkSeguro(a.link);
        if (BORRADOR && BORRADOR.id === id) sup = BORRADOR.sup;
        function conSup() { return Object.assign({}, a, { sup: sup }); }
        function recalcular() { numeros.replaceChildren.apply(numeros, bloqueNumeros(conSup(), calc(conSup()))); }
        function cambiar(k, chk) { return function (ev) { sup[k] = chk ? ev.target.checked : ev.target.value === "" ? null : Number(ev.target.value); BORRADOR = { id: id, sup: sup }; guardarB.disabled = false; aviso.textContent = "Cambios sin guardar."; aviso.className = "op-msg is-warn"; recalcular(); }; }
        var s0 = B.supuestos(Object.assign({}, a, { sup: {} }), REG), local = a.tipo === "local";
        guardarB = boton("Guardar supuestos", function () { guardarB.disabled = true; guardarAviso(id, { sup: sup }).then(function () { BORRADOR = null; aviso.textContent = "Guardado."; aviso.className = "op-msg is-ok"; }, function (e) { guardarB.disabled = false; aviso.textContent = error(e); aviso.className = "op-msg is-bad"; }); }, "is-fuerte"); guardarB.disabled = !(BORRADOR && BORRADOR.id === id);
        recalcular();
        var motivo = inp("text", "motivo", a.motivo, { maxlength: 200, placeholder: "Por qué se descarta" }), estS = sel("estado", B.ESTADOS.map(function (x) { return [x, x]; }), a.estado, function () { motC.hidden = estS.value !== "Descartado"; }), motC = campo("Motivo", motivo, "is-ancho"), estM = el("p", { class: "op-msg", role: "status" }); motC.hidden = a.estado !== "Descartado";
        var estado = card("Estado", [el("div", { class: "op-grid" }, [campo("En qué está", estS), motC]), el("div", { class: "op-acc" }, [boton("Guardar estado", function () {
            var m = motivo.value.trim(); if (estS.value === "Descartado" && !m) { estM.textContent = "Escribí el motivo para descartarlo."; estM.className = "op-msg is-bad"; motivo.focus(); return; }
            guardarAviso(id, { estado: estS.value, motivo: estS.value === "Descartado" ? m : null, notas: estS.value === a.estado ? a.notas || [] : nota(a, "Estado: " + a.estado + " → " + estS.value + (estS.value === "Descartado" ? " (" + m + ")" : "")) }).then(function () { msg("Estado guardado.", "ok"); }, falla);
        }, "is-fuerte")]), estM]);
        var supuestos = card("Supuestos de este inmueble", [el("p", { class: "op-muted", text: "Lo que dejes vacío usa la regla general. Los números cambian mientras escribís." }), el("div", { class: "op-grid" }, [
            campo("m² rentables", inp("number", "m2Rent", sup.m2Rent, { oninput: cambiar("m2Rent"), placeholder: s0.m2r != null ? B.redondo(s0.m2r) : "" })), campo("Renta USD/m² con IVA", inp("number", "renta", sup.renta, { oninput: cambiar("renta"), placeholder: String(s0.renta) })),
            local ? null : campo("Obra USD/m²", inp("number", "costoM2", sup.costoM2, { oninput: cambiar("costoM2"), placeholder: String(REG.obraM2) })), campo(local ? "Costo real de remodelación (USD)" : "Obra total (USD), si ya la cotizaste", inp("number", "obraTotal", sup.obraTotal, { oninput: cambiar("obraTotal") })),
            campo("Prima de opción (USD)", inp("number", "prima", sup.prima, { oninput: cambiar("prima"), placeholder: String(REG.prima) })), campo("Meses de obra", inp("number", "mesesObra", sup.mesesObra, { oninput: cambiar("mesesObra"), placeholder: String(REG.mesesObra) })),
            el("label", { class: "op-campo is-check is-ancho" }, [el("input", { type: "checkbox", checked: sup.rentaReal === true, onchange: cambiar("rentaReal", true) }), "La renta es real (la confirmé con inquilinos)"])]), el("div", { class: "op-acc" }, [guardarB, aviso])]);
        var dl = el("dl", { class: "bi-datos" }, [el("dt", { text: "Zona" }), dato(a.zona), el("dt", { text: "Dirección" }), dato(a.direccion), el("dt", { text: "Superficie" }), dato(a.m2, function (v) { return B.redondo(v) + " m²" + ((a.confirmar || []).indexOf("los m²") >= 0 ? " (confirmar)" : ""); }), el("dt", { text: "Operación" }), dato(a.operacion === "venta" ? "Venta" : a.operacion === "alquiler" ? "Alquiler" : null),
            el("dt", { text: "Precio publicado" }), dato(a.precio, function () { return (a.moneda ? B.precioTexto(a) : B.redondo(a.precio) + " (moneda sin dato)") + (a.precioDudoso ? " (confirmar)" : ""); }), el("dt", { text: "En dólares" }), dato(B.aUsd(a.precio, a.moneda, tcv()), B.usd), el("dt", { text: "Publicado" }), dato(a.publicado, fecha), el("dt", { text: "Contacto" }), dato(a.contacto), el("dt", { text: "Fuente" }), dato(a.fuente),
            el("dt", { text: "Visto" }), el("dd", { text: "desde el " + fecha(a.visto1) + " hasta el " + fecha(a.visto2) })]);
        var otros = Object.keys(AVISOS).map(function (k) { return AVISOS[k]; }).filter(function (x) { return x.duplicadoDe === id; });
        var datos = card("Datos del aviso", [dl, a.descripcion ? el("p", { class: "bi-desc", text: a.descripcion }) : null, el("div", { class: "op-acc" }, [u ? el("a", { class: "op-btn", href: u, target: "_blank", rel: "noopener noreferrer", text: "Ver el aviso" }) : null].concat((a.fotos || []).map(function (f, i) { var x = linkSeguro(f); return x ? el("a", { class: "bi-link", href: x, target: "_blank", rel: "noopener noreferrer", text: "Foto " + (i + 1) }) : null; })).concat([boton("Corregir datos", function () { FORM = { dato: a }; pintar(); })])),
            otros.length ? el("p", { class: "op-muted", text: "Publicado también en:" }) : null, otros.length ? el("ul", { class: "bi-ul" }, otros.map(function (x) { var y = linkSeguro(x.link); return el("li", {}, [y ? el("a", { class: "bi-link", href: y, target: "_blank", rel: "noopener noreferrer", text: x.fuente + ": " + x.titulo }) : x.titulo, " ", el("button", { type: "button", class: "op-link", text: "No es el mismo", onclick: function () { guardarAviso(x.id, { duplicadoDe: null, noDuplicado: true }).then(function () { msg("Listo: ahora figura aparte.", "ok"); }, falla); } })]); })) : null]);
        var hist = (a.historial || []).length > 1 ? card("Historial de precios", [el("ul", { class: "bi-ul" }, a.historial.slice().reverse().map(function (h) { return el("li", { text: fecha(h.f) + ": " + (h.moneda === "PYG" ? "Gs " : "USD ") + B.redondo(h.precio) }); }))]) : null;
        var rs = ["zona inundable", "papeles dudosos"], riesgos = card("Riesgos", [el("p", { class: "op-muted", text: "Marcá lo que confirmes. Un riesgo lo baja en la lista." })].concat(rs.map(function (r) { return el("label", { class: "op-campo is-check" }, [el("input", { type: "checkbox", checked: (a.riesgos || []).indexOf(r) >= 0, onchange: function (ev) { var l = (a.riesgos || []).filter(function (x) { return x !== r; }); if (ev.target.checked) l.push(r); guardarAviso(id, { riesgos: l }).then(null, falla); } }), r.charAt(0).toUpperCase() + r.slice(1)]); })).concat(B.vieja(a, hoy()) ? [el("p", { class: "op-msg is-warn", text: "Lleva más de 6 meses publicado: puede estar caro o tener un problema." })] : []));
        var tx = el("textarea", { rows: 3, maxlength: 1000, placeholder: "Qué hablaste, con quién, qué falta" }), notas = card("Notas", [tx, el("div", { class: "op-acc" }, [boton("Agregar nota", function () { var t = tx.value.trim(); if (!t) return; guardarAviso(id, { notas: nota(a, t) }).then(function () { tx.value = ""; pintar(true); }, falla); }, "is-fuerte")])].concat((a.notas || []).slice().reverse().map(function (n) { return el("div", { class: "bi-nota" }, [el("small", { text: cuando(n.f) + (n.por ? " · " + n.por : "") }), el("div", { text: n.t })]); })));
        return [el("div", { class: "op-acc" }, [boton("← Volver", volver)]), el("h2", { style: "margin:0;font-size:20px;line-height:1.3;overflow-wrap:anywhere", text: a.titulo || "Aviso sin título" }), el("div", { class: "bi-dos" }, [el("div", {}, [numeros, supuestos]), el("div", {}, [estado, datos, hist, riesgos, notas])])];
    }
    function bloqueNumeros(a, c) {
        var un = a.operacion === "alquiler" ? " por mes" : "", s = c.sup, pre = B.preguntas(a, c), out = [];
        out.push(card("Veredicto", [el("div", { class: "bi-ver" + (TONO[c.veredicto] ? " is-" + TONO[c.veredicto] : "") }, [el("b", { text: c.veredicto }), el("p", { text: c.razon }), c.cambiar ? el("p", { text: c.cambiar }) : null, c.nota ? el("p", { class: "bi-sin", text: c.nota }) : null]),
            c.oferta ? el("div", { class: "op-kpis" }, [kpi("Oferta de apertura", B.usd(c.oferta.canon), "canon por mes · " + REG.oferta + " % del máximo" + (a.operacion === "alquiler" && c.pedido != null && c.oferta.canon === c.pedido ? ", o lo que pide" : "")), kpi("Oferta de compra", B.usd(c.oferta.precio), "precio de la opción" + (a.operacion === "venta" && c.pedido != null && c.oferta.precio === c.pedido ? " · lo que pide" : ""))]) : null], "is-rojo"));
        if (pre.length) out.push(card("Qué preguntar", [el("ul", { class: "bi-ul" }, pre.map(function (p) { return el("li", { text: p }); }))]));
        if (c.max) {
            var m = c.max, p = c.conPedido, filas = [["m² rentables", s.m2r, 0, s.m2rPropio ? "cargado por vos" : s.pct + " % de " + B.redondo(a.m2) + " m²"], ["Renta a inquilinos por m², con IVA", s.renta, 0, s.rentaDe]].map(function (f) { return el("tr", {}, [el("td", {}, [f[0], el("br"), el("small", { class: "op-muted", text: f[3] })]), el("td", { class: "is-n", colspan: p ? 2 : 1, text: f[0].indexOf("Renta") === 0 ? "USD " + String(f[1]).replace(".", ",") : B.redondo(f[1]) })]); });
            function meses(x) { return x == null ? "no se recupera" : x.toFixed(1).replace(".", ",") + " meses"; }
            [["Canon al dueño por mes", "canon"], ["Ingreso por mes, sin IVA", "ingreso"], ["Después de caja y vacancia (N)", "N"], ["Obra", "obra"], ["Prima de opción", "prima"], ["Inversión inicial", "inversion", 1], ["Flujo neto por mes", "flujo", 1], ["Recupero desde la apertura", "recupero"], ["Caja a la escritura (mes " + REG.escritura + ")", "caja"], ["Crédito máximo del banco", "credito"], ["Cánones pagados", "canones"], ["Precio máximo de compra", "precioMax", 1]].forEach(function (f) {
                function v(x) { return f[1] === "recupero" ? meses(x.recupero) : B.usd(x[f[1]]); }
                filas.push(el("tr", { class: f[2] ? "is-total" : "" }, [el("td", { text: f[0] }), el("td", { class: "is-n", text: v(m) }), p ? el("td", { class: "is-n", text: v(p) }) : null]));
            });
            out.push(card("Cálculo completo", [c.canonMax <= 0 ? el("p", { class: "op-msg is-bad", text: "El canon máximo da " + B.usd(c.canonMax) + ": se muestra con canon cero." }) : null, el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla bi-tabla" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "" }), el("th", { class: "is-n", text: "Canon máximo" }), p ? el("th", { class: "is-n", text: "Canon pedido" }) : null])]), el("tbody", {}, filas)])]),
                el("p", { class: s.rentaReal ? "op-muted" : "op-msg is-warn", text: s.rentaReal ? "Con la renta real que cargaste." : "La renta de USD " + String(s.renta).replace(".", ",") + " por m² es un supuesto. Cargá la real cuando la tengas." })]));
        }
        return out;
    }
    function volver() { BORRADOR = null; history.replaceState(null, "", location.pathname + location.search); pintar(); window.scrollTo(0, 0); }

    /* ---------- Agregar o corregir ---------- */
    function vistaForm() {
        var a = FORM.dato || { tipo: "terreno", operacion: "alquiler", moneda: "USD" }, edita = !!FORM.dato, m = el("p", { class: "op-msg", role: "alert" }), link = inp("url", "link", a.link || FORM.link, { maxlength: 600, placeholder: "https://…", disabled: edita });
        var leer = edita ? null : boton("Leer el link", function () {
            var l = B.linkLimpio(link.value); if (!l) { m.textContent = "Pegá un link completo, que empiece con https://"; m.className = "op-msg is-bad"; return; }
            var ya = AVISOS[B.idDe(l)]; if (ya) { FORM = null; location.hash = "a=" + ya.id; return; }
            if (B.fuenteDe(l) !== "Clasipar") { m.textContent = B.fuenteDe(l) + " no se puede leer solo. Copiá los datos del aviso acá abajo; el link queda guardado."; m.className = "op-msg is-warn"; return; }
            leer.disabled = true; m.textContent = "Leyendo el aviso…"; m.className = "op-msg";
            pedir({ tipo: "leer", link: l }, function (o) { leer.disabled = false; if (o.estado === "listo") { FORM = null; location.hash = "a=" + o.aviso; } else { m.textContent = o.error; m.className = "op-msg is-bad"; } });
        }, "is-fuerte");
        var zonas = REG.zonas.slice(); if (a.zona && zonas.indexOf(a.zona) < 0) zonas.push(a.zona);
        var f = el("form", { class: "op-card is-rojo", novalidate: true }, [el("h2", { text: edita ? "Corregir datos" : "Agregar aviso" }), edita ? null : el("p", { class: "op-muted", text: "Un link de Clasipar se lee solo. Para InfoCasas, RE/MAX, Facebook o WhatsApp, pegá el link si hay y cargá los datos. Lo que no sepas, dejalo vacío." }),
            el("div", { class: "op-grid" }, [campo("Link del aviso", link, "is-todo"), leer ? el("div", { class: "op-acc is-todo" }, [leer]) : null, campo("Título", inp("text", "titulo", a.titulo, { maxlength: 160 }), "is-todo"),
                campo("Qué es", sel("tipo", [["terreno", "Terreno"], ["local", "Local o edificio para remodelar"]], a.tipo)), campo("Operación", sel("operacion", [["alquiler", "Alquiler"], ["venta", "Venta"], ["", "No sé"]], a.operacion || "")), campo("Zona", sel("zona", [["", "Sin dato"]].concat(zonas.map(function (z) { return [z, z]; })), a.zona || "")),
                campo("m²", inp("number", "m2", a.m2)), campo("Precio (por mes si es alquiler)", inp("number", "precio", a.precio)), campo("Moneda", sel("moneda", [["USD", "Dólares"], ["PYG", "Guaraníes"], ["", "No sé"]], a.moneda || "")), campo("Dirección", inp("text", "direccion", a.direccion, { maxlength: 200 }), "is-ancho"), campo("Contacto", inp("text", "contacto", a.contacto, { maxlength: 160 }), "is-ancho"), campo("Fecha de publicación", inp("date", "publicado", a.publicado)),
                campo("Qué dice el aviso", el("textarea", { name: "descripcion", rows: 4, maxlength: 1200 }, [a.descripcion || ""]), "is-todo")]), m,
            el("div", { class: "op-acc" }, [el("button", { type: "submit", class: "op-btn is-fuerte", text: "Guardar" }), boton("Cancelar", function () { FORM = null; pintar(); })])]);
        f.addEventListener("submit", function (ev) {
            ev.preventDefault(); var v = valores(f), h = hoy(), l = edita ? a.link : v.link ? B.linkLimpio(v.link) : null, id = edita ? a.id : l ? B.idDe(l) : db().collection("inb_aviso").doc().id;
            function mal(t) { m.textContent = t; m.className = "op-msg is-bad"; }
            if (!edita && v.link && !l) return mal("Ese link no es válido."); if (!v.titulo) return mal("Poné un título para reconocerlo."); if (!edita && AVISOS[id]) return mal("Ese aviso ya está cargado.");
            Object.keys(v).forEach(function (k) { if (v[k] === "") v[k] = null; }); delete v.link; if (v.precio === 0) v.precio = null; if (v.m2 === 0) v.m2 = null;
            var x = Object.assign({}, v, { confirmar: v.precio && !v.moneda ? ["la moneda"] : [], precioDudoso: false, por: quien(), actualizado: new Date().toISOString() });
            if (edita) { var cmp = B.compararPrecio(a, v.precio, v.moneda, h, tcv()); if (cmp) { x.historial = cmp.historial; if (cmp.baja && a.manual) x.baja = cmp.baja; } if (v.m2 >= REG.m2Prioridad !== ((a.senales || []).indexOf("700 m² o más") >= 0)) x.senales = B.leerSenales(v.titulo, (v.direccion || "") + " . " + (v.descripcion || ""), v.m2, REG); }
            else Object.assign(x, { link: l, fuente: l ? B.fuenteDe(l) : "Carga manual", fotos: [], senales: B.leerSenales(v.titulo, (v.direccion || "") + " . " + (v.descripcion || ""), v.m2, REG), riesgos: B.leerRiesgos(v.titulo, v.descripcion || ""), visto1: h, visto2: h, historial: v.precio ? [{ f: h, precio: v.precio, moneda: v.moneda }] : [], baja: null, duplicadoDe: null, estado: "Nuevo", motivo: null, notas: [], sup: {}, manual: true, avisadoNuevo: h, avisadoBaja: null });
            guardarAviso(id, x).then(function () { FORM = null; msg(""); if (location.hash === "#a=" + id) pintar(); else location.hash = "a=" + id; }, function (e) { mal(error(e)); });
        });
        return [f];
    }

    /* ---------- Configuración ---------- */
    function vistaConfig() {
        var c = CFG || {}, m = el("p", { class: "op-msg", role: "alert" }), horas = [], i; for (i = 5 * 60; i <= 22 * 60 + 50; i += 10) { var t = String(Math.floor(i / 60)).padStart(2, "0") + ":" + String(i % 60).padStart(2, "0"); horas.push([t, t]); }
        var f = el("form", { class: "op-card", novalidate: true }, [el("h2", { text: "Reglas" }), el("div", { class: "op-grid" }, B.CAMPOS.map(function (x) { return campo(x[1], inp("number", x[0], REG[x[0]], { min: x[2], max: x[3] })); })),
            el("h2", { text: "Zonas y renta por zona" }), el("p", { class: "op-muted", text: "USD por m² con IVA. Es un supuesto: vacío usa el general. Para sacar una zona, borrale el nombre." }),
            el("div", { class: "op-grid" }, REG.zonas.concat([""]).reduce(function (l, z, n) { return l.concat([campo(z ? "Zona" : "Agregar zona", inp("text", "zona_" + n, z, { maxlength: 60 })), campo("Renta USD/m²", inp("number", "renta_" + n, z ? REG.rentaZona[z] : null, { max: 500, placeholder: String(REG.renta) }))]); }, [])),
            el("h2", { text: "Búsqueda y correo" }), el("div", { class: "op-grid" }, [campo("Hora (Bolivia)", sel("hora", horas, REG.hora)), el("label", { class: "op-campo is-check" }, [el("input", { type: "checkbox", name: "activo", checked: REG.activo }), "Buscar todos los días"]),
                campo("Destinatarios (separados por coma)", inp("text", "destinatarios", REG.destinatarios.join(", "), { maxlength: 400 }), "is-ancho"), campo("Gmail que envía", inp("email", "remitente", c.remitente, { maxlength: 120 }), "is-ancho")]), m, el("div", { class: "op-acc" }, [el("button", { type: "submit", class: "op-btn is-fuerte", text: "Guardar configuración" })])]);
        f.addEventListener("submit", function (ev) {
            ev.preventDefault(); var v = valores(f), n = { zonas: [], rentaZona: {} }, mal = "";
            B.CAMPOS.forEach(function (x) { if (v[x[0]] == null || v[x[0]] < x[2] || v[x[0]] > x[3]) mal = mal || "«" + x[1] + "» va de " + x[2] + " a " + x[3] + "."; n[x[0]] = v[x[0]]; });
            for (var k = 0; ("zona_" + k) in v; k++) { var z = v["zona_" + k]; if (!z || n.zonas.indexOf(z) >= 0) continue; n.zonas.push(z); if (v["renta_" + k] != null) n.rentaZona[z] = v["renta_" + k]; }
            n.hora = v.hora; n.activo = v.activo; n.remitente = v.remitente; n.destinatarios = v.destinatarios.split(/[,;\s]+/).filter(Boolean);
            if (!n.zonas.length) mal = mal || "Dejá al menos una zona."; if (n.destinatarios.concat(n.remitente ? [n.remitente] : []).some(function (e) { return !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); })) mal = mal || "Hay un correo mal escrito.";
            if (mal) { m.textContent = mal; m.className = "op-msg is-bad"; return; }
            guardarConfig(n).then(function (q) { m.textContent = q ? "Guardado." : "No había cambios."; m.className = "op-msg is-ok"; HIST = null; }, function (e) { m.textContent = error(e); m.className = "op-msg is-bad"; });
        });
        var caja = el("div", {}, [el("p", { class: "op-vacio", text: "Cargando…" })]);
        (HIST ? Promise.resolve(HIST) : db().collection("inb_cfg_hist").orderBy("fecha", "desc").limit(30).get().then(function (q) { HIST = []; q.forEach(function (d) { HIST.push(d.data()); }); return HIST; })).then(function (l) {
            caja.replaceChildren(l.length ? el("ul", { class: "bi-ul" }, l.map(function (h) { return el("li", { text: cuando(h.fecha) + " · " + h.por + ": " + h.cambios.join("; ") }); })) : el("p", { class: "op-vacio", text: "Todavía no hubo cambios." }));
        }, function (e) { caja.replaceChildren(el("p", { class: "op-msg is-bad", text: "No se pudo leer el historial: " + e.message })); });
        return [f, card("Historial de cambios", [caja])];
    }
    function mostrar(v) { return v == null || v === "" ? "vacío" : Array.isArray(v) ? v.join(", ") : typeof v === "object" ? Object.keys(v).sort().map(function (k) { return k + " " + v[k]; }).join(", ") || "vacío" : v === true ? "sí" : v === false ? "no" : String(v); }
    function guardarConfig(n, primera) {
        var rot = { zonas: "Zonas", rentaZona: "Renta por zona", hora: "Hora", activo: "Buscar todos los días", destinatarios: "Destinatarios", remitente: "Gmail que envía" }; B.CAMPOS.forEach(function (x) { rot[x[0]] = x[1]; });
        var antes = Object.assign({}, REG, { remitente: (CFG && CFG.remitente) || "" }), cambios = primera ? ["Se cargaron las reglas de arranque"] : Object.keys(n).filter(function (k) { return mostrar(n[k]) !== mostrar(antes[k]); }).map(function (k) { return (rot[k] || k) + ": " + mostrar(antes[k]) + " → " + mostrar(n[k]); });
        if (!cambios.length) return Promise.resolve(0);
        var b = db().batch(), f = new Date().toISOString(); b.set(db().collection("inb_cfg").doc("reglas"), Object.assign({}, n, { actualizado: f, por: quien() })); b.set(db().collection("inb_cfg_hist").doc(), { fecha: f, por: quien() || "Dirección", cambios: cambios });
        return b.commit().then(function () { return cambios.length; });
    }

    /* ---------- pedidos al servidor ---------- */
    function pedir(o, fin) {
        var ref = db().collection("inb_orden").doc(), baja, t = setTimeout(function () { if (baja) baja(); fin({ estado: "error", error: "El servidor no contestó. Probá de nuevo en unos minutos." }); }, o.tipo === "leer" ? 60000 : 600000);
        ref.set(Object.assign({ fecha: new Date().toISOString(), por: quien(), estado: "pedido" }, o)).then(function () { baja = ref.onSnapshot(function (d) { var x = d.data(); if (!x || x.estado === "pedido") return; clearTimeout(t); baja(); fin(x); }); }, function (e) { clearTimeout(t); fin({ estado: "error", error: error(e) }); });
    }
    $("bi-buscar").onclick = function () {
        if (PIDIENDO) return; PIDIENDO = true; botonBuscar(); msg("Buscando avisos. Tarda unos 3 minutos; podés seguir usando el panel.");
        pedir({ tipo: "buscar" }, function (o) { PIDIENDO = null; botonBuscar(); if (o.estado === "listo") msg("Búsqueda terminada: " + o.nuevos + (o.nuevos === 1 ? " aviso nuevo." : " avisos nuevos."), "ok"); else msg(o.error, "bad"); });
    };
    $("bi-agregar").onclick = function () { FORM = {}; pintar(); window.scrollTo(0, 0); };
    function botonBuscar() { var c = PIDIENDO || (EST && EST.corriendo && Date.now() - Date.parse(EST.desde) < 25 * 60000), b = $("bi-buscar"); b.disabled = !!c || !LISTO; b.textContent = c ? "Buscando…" : "Buscar ahora"; }

    /* ---------- pintar ---------- */
    function alertas() {
        var l = [], c = EST && EST.correo, p = EST && EST.programada, b = EST && EST.busqueda, h = hoy();
        if (c && !c.ok) l.push(["El correo del " + cuando(c.fecha) + " NO se envió, después de " + (c.intentos || 0) + " intentos: " + c.error, 1]);
        if (b && !b.ok) l.push(["La última búsqueda falló: " + ((b.fallas || []).join(" · ") || "sin detalle"), 1]);
        if (p && REG.activo && B.dias(p.dia, h) > 1) l.push(["La búsqueda diaria no corre desde el " + fecha(p.dia) + ".", 1]);
        if (TC && B.dias(TC.fecha, h) > 5) l.push(["El tipo de cambio es del " + fecha(TC.fecha) + ": no llegó uno más nuevo.", 0]);
        if (CFG && (!REG.destinatarios.length || !CFG.remitente)) l.push(["Falta cargar en Configuración a quién va el correo y desde qué Gmail sale.", 0]);
        $("bi-alertas").replaceChildren.apply($("bi-alertas"), l.map(function (x) { return el("p", { class: "bi-alerta" + (x[1] ? " is-bad" : ""), role: x[1] ? "alert" : null, text: x[0] }); }));
    }
    function idFicha() { var m = /^#a=([A-Za-z0-9_-]+)$/.exec(location.hash); return m ? m[1] : null; }
    function pintar(forzar) {
        if (!LISTO) return; alertas(); botonBuscar();
        var v = $("bi-vista"), id = idFicha(), foco = document.activeElement;
        /* si está escribiendo, un dato que llega del servidor no le borra lo escrito */
        if (forzar === "datos" && (FORM || TAB === "config" && !id || foco && v.contains(foco) && /^(INPUT|TEXTAREA|SELECT)$/.test(foco.tagName) || id && BORRADOR || v.querySelector("textarea") && v.querySelector("textarea").value)) return;
        if (FORM) { v.replaceChildren.apply(v, vistaForm()); return; }
        if (id) { v.replaceChildren.apply(v, vistaFicha(id)); return; }
        var barra = el("div", { class: "op-tabs", role: "tablist" }, [["hoy", "Hoy"], ["todos", "Todos"], ["config", "Configuración"]].map(function (t) { return el("button", { type: "button", role: "tab", class: TAB === t[0] ? "is-on" : "", "aria-selected": TAB === t[0] ? "true" : "false", text: t[1], onclick: function () { TAB = t[0]; pintar(); } }); }));
        v.replaceChildren.apply(v, [barra].concat(TAB === "todos" ? vistaTodos() : TAB === "config" ? vistaConfig() : vistaHoy()));
    }
    window.addEventListener("hashchange", function () { FORM = null; BORRADOR = null; pintar(); window.scrollTo(0, 0); });

    /* ---------- arranque ---------- */
    function leerCambio() {
        var h = hoy(), ms = [0, 1, 2].map(function (i) { return new Date(Date.UTC(+h.slice(0, 4), +h.slice(5, 7) - 1 - i, 1)).toISOString().slice(0, 7); });
        return Promise.all(ms.map(function (k) { return db().collection("hold_tc").doc(k).get(); })).then(function (ds) {
            ds.some(function (d) { var x = (d.exists && d.data().dias) || {}, k = Object.keys(x).filter(function (q) { return x[q] && x[q].py > 0; }).sort().pop(); if (!k) return false; TC = { v: x[k].py, fecha: d.id + "-" + k, fuente: "Banco Central del Paraguay" }; return true; });
        });
    }
    function escuchar(ref, fn) { return new Promise(function (ok, no) { ref.onSnapshot(function (q) { fn(q); ok(); pintar("datos"); }, no); }); }
    function arrancar() {
        Promise.all([leerCambio(), escuchar(db().collection("inb_aviso"), function (q) { AVISOS = {}; q.forEach(function (d) { AVISOS[d.id] = Object.assign({ estado: "Nuevo" }, d.data(), { id: d.id }); }); }),
            escuchar(db().collection("inb_cfg").doc("reglas"), function (d) { CFG = d.exists ? d.data() : null; REG = B.reglas(CFG || {}); }), escuchar(db().collection("inb_estado").doc("ultima"), function (d) { EST = d.exists ? d.data() : null; }), escuchar(db().collection("inb_estado").doc("uso"), function (d) { USO = d.exists ? d.data() : null; })])
            .then(function () { LISTO = true; msg(""); pintar(); if (!CFG) return guardarConfig(Object.assign({}, B.REGLAS, { remitente: "" }), true).then(null, falla); },
                function (e) { msg(e && e.code === "permission-denied" ? "El sistema todavía no habilitó los datos del buscador, o tu sesión venció. Salí y volvé a entrar con tu usuario del ERP." : "No se pudieron leer los datos: " + ((e && e.message) || e), "bad"); });
    }
    (window.CMFB && CMFB.listo ? CMFB.listo : Promise.resolve()).then(function () {
        if (window.firebase && firebase.apps.length && firebase.auth().currentUser) arrancar(); else msg("Tu sesión de datos venció. Volvé al centro de mando y entrá de nuevo con tu usuario del ERP.", "bad");
    });
})();
