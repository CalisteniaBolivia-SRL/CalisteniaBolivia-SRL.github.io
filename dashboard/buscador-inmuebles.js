/* =====================================================================================================
   Buscador de inmuebles (SIP) · pantalla. Dos módulos: plazas comerciales (?m= vacío) y urbanización (?m=urb). Hoy · Todos · Ficha (#a=<id>) · Configuración.
   Los números salen de buscador-logica.js. Los avisos los trae el servidor (functions/inmuebles-buscador.js) o se cargan acá.
   Todo se guarda en Firestore (inb_*), solo para Dirección General. Nada de avisos ni máximos en el repositorio.
   ===================================================================================================== */
(function () {
    "use strict";
    var B = window.INB, QS = new URLSearchParams(location.search), P = B.pais(QS.get("p")), U = QS.get("m") === "urb", M = U ? "urb" : "plaza", $ = function (id) { return document.getElementById(id); };
    var AVISOS = {}, CFG = null, MERC = null, REG = B.reglas({ pais: P.id }), EST = null, USO = null, TC = null, HIST = null, TAB = "hoy", FORM = null, FIL = {}, LISTO = false, PIDIENDO = null, BORRADOR = null;
    /* Botones para mirar a mano los sitios que no permiten la lectura automática. */
    var SITIOS = P.id === "bo" ? [["InfoCasas · terrenos en venta", "https://www.infocasas.com.bo/venta/terrenos/santa-cruz"], ["InfoCasas · alquiler", "https://www.infocasas.com.bo/alquiler/inmuebles/santa-cruz"], ["Century 21", "https://c21.com.bo/"], ["El Deber · clasificados", "https://clasificados.eldeber.com.bo/category/inmuebles"], ["Bien Inmuebles", "https://bieninmuebles.com.bo/"], ["MercadoLibre", "https://inmuebles.mercadolibre.com.bo/"]]
        : [["InfoCasas · terrenos en alquiler", "https://www.infocasas.com.py/alquiler/terrenos/asuncion"], ["InfoCasas · terrenos en venta", "https://www.infocasas.com.py/venta/terrenos/asuncion"], ["Facebook Marketplace", "https://www.facebook.com/marketplace/asuncion/propertyrentals"], ["RE/MAX", "https://www.remax.com.py/"], ["Century 21", "https://century21.com.py/"], ["MercadoLibre", "https://inmuebles.mercadolibre.com.py/"]];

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
    /* cada país tiene sus colecciones (inb_… en Paraguay, inb_bo_… en Bolivia); los pedidos al servidor van juntos */
    function db() { var f = firebase.firestore(); return { collection: function (c) { return f.collection(c === "inb_orden" ? c : c.replace(/^inb_/, P.pre)); }, batch: function () { return f.batch(); } }; }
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
    function sirve(x) { return x.c.ubic.nivel === "buena"; }
    function abierto(a) { return a.estado !== "Descartado" && a.estado !== "Cerrado"; }
    function porDecidir() { return B.ordenar(conCalculo(vivos().filter(function (a) { return abierto(a) && !a.decision; })), hoy()).filter(function (x) { return /^VA/.test(x.c.veredicto) && (sirve(x) || x.c.ubic.nivel === "dudosa" || x.c.ubic.pista); }); }
    function guardarAviso(id, x) { return db().collection("inb_aviso").doc(id).set(x, { merge: true }); }
    function nota(a, t) { return (a.notas || []).concat([{ f: new Date().toISOString(), por: quien(), t: t }]).slice(-60); }

    /* ---------- lista ---------- */
    function vivos() { return Object.keys(AVISOS).map(function (k) { return AVISOS[k]; }).filter(function (a) { return !a.duplicadoDe && B.modulo(a) === M; }); }
    function conCalculo(l) { return l.map(function (a) { return { a: a, c: calc(a) }; }); }
    function item(x) {
        var a = x.a, c = x.c, un = a.operacion === "alquiler" ? "/mes" : "", ch = [chip(c.veredicto, TONO[c.veredicto])];
        ch.push(chip(c.ubic.medir ? "ubicación por medir" : B.NIVELES[c.ubic.nivel][0], B.NIVELES[c.ubic.nivel][1]));
        if (a.decision === "si") ch.push(chip("Sí va", "ok"));
        if (a.estado !== "Nuevo") ch.push(chip(a.estado));
        if (a.baja) ch.push(chip("Bajó de precio el " + fecha(a.baja.f).slice(0, 5), "ok"));
        (a.senales || []).forEach(function (s) { if (!U || s !== "700 m² o más") ch.push(chip(s)); });
        (a.riesgos || []).forEach(function (s) { ch.push(chip(s, "bad")); });
        if (B.vieja(a, hoy())) ch.push(chip("más de 6 meses publicado", "warn"));
        if ((a.confirmar || []).length) ch.push(chip("confirmar " + B.lista(a.confirmar), "warn"));
        return el("button", { type: "button", class: "bi-item", onclick: function () { location.hash = "a=" + a.id; } }, [
            el("b", { text: a.titulo || "Aviso sin título" }),
            el("span", { class: "bi-num" }, [el("strong", { text: c.pedido != null ? B.usd(c.pedido) + un : "sin precio" }), "máx. " + (c.maximo > 0 ? B.usd(c.maximo) + un : c.maximo === 0 ? "no cierra" : "sin dato")]),
            el("small", { text: [a.zona || "zona sin dato", a.m2 ? superficie(a) : "m² sin dato", a.operacion === "alquiler" ? "Alquiler" : a.operacion === "venta" ? "Venta" : "operación sin dato", a.tipo === "local" ? "Local" : "Terreno", a.fuente].join(" · ") }),
            el("div", { class: "bi-chips" }, ch)]);
    }
    function superficie(a) { return B.modulo(a) === "urb" ? B.uno(a.m2 / B.HECTAREA) + " ha" : B.redondo(a.m2) + " m²"; }
    function lista(l, vacio, tope) {
        if (!l.length) return el("p", { class: "op-vacio", text: vacio });
        var n = tope || 40, caja = el("div", { class: "bi-lista" }, l.slice(0, n).map(item));
        if (l.length <= n) return caja;
        return el("div", { class: "op-card", style: "padding:0;border:0;background:none" }, [caja, boton("Ver " + Math.min(40, l.length - n) + " más (quedan " + (l.length - n) + ")", function (ev) { ev.target.parentNode.replaceWith(lista(l, vacio, n + 40)); })]);
    }

    /* ---------- Hoy ---------- */
    function vistaHoy() {
        var h = hoy(), l = B.ordenar(conCalculo(vivos().filter(abierto)), h), b = EST && EST.busqueda, out = [];
        /* lo que no entra por ubicación no se muestra acá; está en «Todos» */
        var u = l.filter(function (x) { return x.c.ubic.nivel !== "no"; }), va = u.filter(function (x) { return /^VA/.test(x.c.veredicto) && !x.a.decision; });
        var listos = va.filter(sirve), dudosos = va.filter(function (x) { return x.c.ubic.nivel === "dudosa"; }), pista = va.filter(function (x) { return x.c.ubic.pista && !x.c.ubic.medir; }), sinPunto = va.filter(function (x) { return x.c.ubic.nivel === "falta" && !x.c.ubic.pista && !x.c.ubic.medir; }), midiendo = va.filter(function (x) { return x.c.ubic.medir; }).length;
        var bajas = u.filter(function (x) { return x.a.baja && B.dias(x.a.baja.f, h) <= 7 && (sirve(x) || x.c.ubic.nivel === "dudosa" || x.c.ubic.pista); }), nuevos = va.filter(function (x) { return x.a.visto1 >= VISITA && x.c.ubic.nivel !== "falta" || x.a.visto1 >= VISITA && x.c.ubic.pista; });
        out.push(el("div", { class: "op-kpis" }, [
            kpi("Para decidir", String(listos.length), U ? "cierran y se llega bien" : "cierran y están en zona de tráfico", listos.length ? "ok" : ""), kpi("Nuevos", String(nuevos.length), "desde tu última visita (" + fecha(VISITA).slice(0, 5) + ")"), kpi("Fuera", String(l.length - u.length), U ? "lugares que descartaste" : "rurales o sin tráfico: no se muestran"),
            kpi("Última búsqueda", b ? cuando(b.fecha) : "ninguna", b ? (b.ok ? b.nuevos + " leídos · " + b.bajas + " bajas" : "falló") : "todavía no corrió", b && !b.ok ? "bad" : "")]));
        out.push(card("Para decidir", [el("p", { class: "op-muted", text: U ? "Terrenos de 1 hectárea o más que cierran para lotear y tienen ruta o avenida cerca. Entrá y tocá «Sí va» o «No va»." : "Cierran con tus reglas y están en zona urbana con comercios y avenida cerca. Entrá y tocá «Sí va» o «No va»." }), lista(listos.slice(0, 10), "Ninguno todavía."), midiendo ? el("p", { class: "op-muted", text: (midiendo === 1 ? "Hay 1 más que cierra en los números y espera" : "Hay " + midiendo + " más que cierran en los números y esperan") + " que se mida la ubicación. Si el lugar sirve, aparece acá solo." }) : null], "is-rojo"));
        if (dudosos.length) out.push(card("Zona intermedia", [el("p", { class: "op-muted", text: U ? "Cierran en los números, pero quedan lejos de una ruta o de los servicios. Miralos en el mapa." : "Cierran en los números, pero hay pocos comercios o la avenida no está tan cerca. Miralos en el mapa." }), lista(dudosos, "", 10)]));
        out.push(card("Falta el punto exacto", [el("p", { class: "op-muted", text: (U ? "Cierran en los números, pero el aviso no dice dónde queda." : "Cierran en los números y el aviso habla de avenida, esquina o zona comercial, pero todavía no hay ubicación.") + " No se puede ofertar hasta confirmarla." + (P.id === "py" ? " A los de UbicaProp se les busca sola, de a unas 20 fichas por día." : "") }), lista(pista, "Ninguno.", 10), sinPunto.length ? el("p", { class: "op-muted", text: "Hay " + sinPunto.length + " más que cierran, pero no dicen nada de la ubicación. Están en «Todos»." }) : null]));
        if (U) { var sp = {}; l.forEach(function (x) { if (!(x.c.sup.precioLote > 0)) sp[x.a.zona || "zona sin dato"] = 1; }); sp = Object.keys(sp); if (sp.length) out.push(card("Falta saber a cuánto se venden los lotes", [el("p", { class: "op-muted", text: "En " + B.lista(sp) + " todavía no hay 5 avisos de lotes para comparar. Si sabés el precio por m², cargalo en Configuración y se calculan solos." })])); }
        out.push(card("Bajaron de precio (7 días)", [lista(bajas, "Nadie bajó el precio esta semana.", 10)]));
        out.push(card("Estado del buscador", [estadoBuscador()]));
        out.push(card("Sitios para mirar a mano", [el("p", { class: "op-muted", text: (P.id === "bo" ? "Estos sitios no se leen solos." : "Estos sitios prohíben o bloquean la lectura automática.") + " Si ves algo, copiá todo el texto del aviso y pegalo en «Agregar aviso»: los datos se completan solos." }), el("div", { class: "op-acc" }, SITIOS.map(function (s) { return el("a", { class: "op-btn", href: s[1], target: "_blank", rel: "noopener noreferrer", text: s[0] }); }))]));
        return out;
    }
    function estadoBuscador() {
        var b = EST && EST.busqueda, p = EST && EST.programada, dl = [];
        function par(k, v, cls) { dl.push(el("dt", { text: k }), el("dd", { class: cls || "", text: v })); }
        par("Búsqueda diaria", REG.activo ? "todos los días a las " + REG.hora + " (hora de Bolivia)" : "apagada en Configuración");
        par("Última diaria", p ? cuando(p.fecha) + (p.ok ? "" : " · falló") : "todavía no corrió");
        par("Avisos", "solo en este panel: no se te manda ningún correo");
        if (b) (b.fuentes || []).forEach(function (f) { par(f.nombre, f.ok ? "bien · " + f.nuevos + " nuevos, " + f.vistos + " ya vistos" : "falló: " + f.error); });
        if (b && b.pendientes) par("Quedaron para después", b.pendientes + " avisos, por el tope de lecturas");
        var pm = vivos().filter(function (a) { return a.ubic && !a.entorno && a.porMedir && abierto(a); }).length; if (pm) par("Ubicaciones por medir", pm + " · se miden solas, de a pocas, cada 10 minutos");
        par("Tipo de cambio", TC ? P.simbolo + " " + (TC.v < 100 ? TC.v.toFixed(2).replace(".", ",") : B.redondo(TC.v)) + " por dólar · " + TC.fuente + ", " + fecha(TC.fecha) : "sin dato");
        var mes = hoy().slice(0, 7), u = USO && USO.mes === mes ? USO : { lecturas: 0 };
        par("Gasto del mes", "USD " + ((u.lecturas || 0) * REG.costoLectura).toFixed(2).replace(".", ",") + " · " + (u.lecturas || 0) + " de " + (REG.topeMes + REG.urb.lecturas * 31) + " lecturas");
        var o = el("div", { class: "op-card", style: "padding:0;border:0;background:none" }, [el("dl", { class: "bi-datos" }, dl)]);
        if (b && b.fallas && b.fallas.length) o.appendChild(el("ul", { class: "bi-ul bi-sin" }, b.fallas.map(function (f) { return el("li", { text: f }); })));
        return o;
    }

    function zonasDe() { return REG.zonas.concat(REG.urb.zonas.filter(function (z) { return U && REG.zonas.indexOf(z) < 0; })); }

    /* ---------- Todos ---------- */
    function vistaTodos() {
        var res = el("div", { class: "op-card", style: "padding:0;border:0;background:none" });
        function filtrar() {
            var l = B.ordenar(conCalculo(vivos()), hoy()).filter(function (x) {
                var a = x.a, c = x.c;
                if (FIL.estado ? a.estado !== FIL.estado : a.estado === "Descartado") return false;
                if (FIL.ubic ? c.ubic.nivel !== FIL.ubic : c.ubic.nivel === "no") return false;
                return (!FIL.zona || a.zona === FIL.zona) && (!FIL.op || a.operacion === FIL.op) && (!FIL.tipo || a.tipo === FIL.tipo) && (!FIL.ver || c.veredicto === FIL.ver) && (!(FIL.m2 > 0) || a.m2 >= FIL.m2) && (!(FIL.precio > 0) || (c.pedido != null && c.pedido <= FIL.precio));
            });
            res.replaceChildren(el("p", { class: "op-muted", text: l.length + (l.length === 1 ? " aviso" : " avisos") }), lista(l, "Ningún aviso con esos filtros."));
        }
        function f(k, num) { return function (ev) { FIL[k] = num ? Number(ev.target.value) || null : ev.target.value; filtrar(); }; }
        function todas(l) { return [["", "Todas"]].concat(l.map(function (x) { return [x, x]; })); }
        var zonas = zonasDe(); vivos().forEach(function (a) { if (a.zona && zonas.indexOf(a.zona) < 0) zonas.push(a.zona); });
        filtrar();
        return [card("", [el("div", { class: "bi-filtros" }, [
            campo("Zona", sel("zona", todas(zonas), FIL.zona, f("zona"))), campo("Operación", sel("op", [["", "Todas"], ["alquiler", "Alquiler"], ["venta", "Venta"]], FIL.op, f("op"))),
            campo("Veredicto", sel("ver", todas(B.VEREDICTOS).map(function (x) { return x[0] ? x : ["", "Todos"]; }), FIL.ver, f("ver"))), campo("Estado", sel("estado", [["", "Todos menos descartados"]].concat(B.ESTADOS.map(function (x) { return [x, x]; })), FIL.estado, f("estado"))),
            campo("Ubicación", sel("ubic", [["", "Todas menos las que no entran"], ["buena", "Buena"], ["dudosa", "Dudosa"], ["falta", "Falta confirmar"], ["no", "No entra"]], FIL.ubic, f("ubic"))), campo("Tipo", sel("tipo", [["", "Todos"], ["terreno", "Terreno"], ["local", "Local"]], FIL.tipo, f("tipo"))), campo("Desde m²", inp("number", "m2", FIL.m2, { oninput: f("m2", true) })), campo("Hasta USD", inp("number", "precio", FIL.precio, { oninput: f("precio", true) }))])]), res];
    }

    /* ---------- Propuestas ---------- */
    function vistaPropuestas() {
        var l = conCalculo(vivos().filter(function (a) { return a.decision === "si" && abierto(a); })), falta = l.filter(function (x) { return !(x.a.propuestas || []).length; }), hechas = l.filter(function (x) { return (x.a.propuestas || []).length; });
        return [card("Dijiste que sí: falta mandar la propuesta", [lista(B.ordenar(falta, hoy()), "Nada pendiente.")], "is-rojo"), card("Propuestas mandadas", [lista(hechas.sort(function (x, y) { return y.a.propuestas[y.a.propuestas.length - 1].f.localeCompare(x.a.propuestas[x.a.propuestas.length - 1].f); }), "Todavía no se mandó ninguna.")])];
    }
    function cardUbicacion(a, c) {
        var m = el("p", { class: "op-msg", role: "status" }), link = inp("text", "ubicLink", "", { maxlength: 600, placeholder: "Link de Google Maps o " + P.coordEj }), n = B.NIVELES[c.ubic.nivel], mapa = a.ubic ? "https://www.google.com/maps/search/?api=1&query=" + a.ubic.lat + "," + a.ubic.lng : null;
        var medir = boton("Medir ubicación", function () {
            if (!link.value.trim()) { link.focus(); return; } medir.disabled = true; m.textContent = "Midiendo qué hay alrededor…"; m.className = "op-msg";
            pedir({ tipo: "ubicar", aviso: a.id, link: link.value.trim() }, function (o) { if (o.estado === "listo") { msg("Ubicación medida.", "ok"); pintar(); } else { medir.disabled = false; m.textContent = o.error; m.className = "op-msg is-bad"; } });
        }, "is-fuerte");
        function ok(v, t) { return boton(t, function () { guardarAviso(a.id, { ubicOk: v, notas: nota(a, v ? "Ubicación confirmada: sirve." : "La ubicación no sirve.") }).then(function () { pintar(); }, falla); }); }
        return card("Ubicación", [el("div", { class: "bi-ver is-" + n[1] }, [el("b", { text: c.ubic.medir ? "Ubicación por medir" : n[0].charAt(0).toUpperCase() + n[0].slice(1) }), el("p", { text: c.ubic.texto })]), a.ubic && a.ubic.de === "aviso" ? el("p", { class: "op-muted", text: "El punto lo puso el anunciante: verificalo en el mapa. Datos de alrededor: © OpenStreetMap." }) : a.entorno ? el("p", { class: "op-muted", text: "Datos de alrededor: © OpenStreetMap." }) : null,
            campo(a.ubic ? "Corregir el punto" : "Punto exacto", link), el("div", { class: "op-acc" }, [medir, mapa ? el("a", { class: "op-btn", href: mapa, target: "_blank", rel: "noopener noreferrer", text: "Ver en el mapa" }) : null, a.ubicOk === true ? null : ok(true, "Lo conozco: sirve"), a.ubicOk === false ? null : ok(false, "No sirve")]), m]);
    }
    function cardDecision(a) {
        var resto = porDecidir().filter(function (x) { return x.a.id !== a.id; }), sig = resto.length ? boton("Siguiente para decidir →", function () { location.hash = "a=" + resto[0].a.id; }) : null;
        function decidir(v) { return function () { guardarAviso(a.id, v === "si" ? { decision: "si", estado: a.estado === "Descartado" ? "Nuevo" : a.estado, motivo: null, notas: nota(a, "Decisión: sí va.") } : { decision: "no", estado: "Descartado", motivo: "No va (decisión de Dirección)", notas: nota(a, "Decisión: no va.") }).then(function () { if (v === "no" && resto.length) location.hash = "a=" + resto[0].a.id; else pintar(); }, falla); }; }
        return card("¿Va o no va?", [el("p", { class: "op-muted", text: a.decision === "si" ? "Dijiste que sí. La propuesta está acá abajo." : a.decision === "no" ? "Dijiste que no. No vuelve a la lista, salvo que baje de precio." : "Con «Sí va» se arma la propuesta para el dueño. No se manda nada hasta que toques «Enviar»." }),
            el("div", { class: "op-acc" }, [a.decision === "si" ? null : boton("Sí va", decidir("si"), "is-rojo"), a.decision === "no" ? null : boton("No va", decidir("no")), sig])], "is-rojo");
    }
    function copiar(t, m) { navigator.clipboard.writeText(t).then(function () { m.textContent = "Copiado. Pegalo donde quieras mandarlo."; m.className = "op-msg is-ok"; }, function () { m.textContent = "No se pudo copiar. Seleccioná el texto y copialo."; m.className = "op-msg is-bad"; }); }
    function cardPropuesta(a, c) {
        var firma = { nombre: CFG && CFG.firma || quien(), cargo: CFG && CFG.cargo, tel: CFG && CFG.telFirma, razon: REG.razon, presentacion: linkSeguro(CFG && CFG.presentacion) }, p = B.propuesta(a, c, REG, firma, hoy()), m = el("p", { class: "op-msg", role: "status" }), nivel = c.ubic.nivel, bloqueada = nivel === "falta" || nivel === "no";
        var tel = inp("tel", "tel", a.tel, { maxlength: 40, placeholder: P.telEj }), mail = inp("email", "correo", a.correo, { maxlength: 120 }), hist = (a.propuestas || []).length ? el("ul", { class: "bi-ul" }, a.propuestas.slice().reverse().map(function (x) { return el("li", { text: cuando(x.f) + " · " + x.medio + (x.para ? " a " + x.para : "") }); })) : null;
        function mal(t) { m.textContent = t; m.className = "op-msg is-bad"; }
        function anotar(medio, para, texto, asunto) { var x = { propuestas: (a.propuestas || []).concat([{ f: new Date().toISOString(), medio: medio, para: para || null, por: quien(), asunto: asunto || null, texto: texto }]).slice(-20), notas: nota(a, "Propuesta enviada por " + medio + (para ? " a " + para : "") + ".") }; if (["Nuevo", "Contactado", "Visitado"].indexOf(a.estado) >= 0) x.estado = "Carta enviada"; if (para) x.tel = para; return guardarAviso(a.id, x).then(function () { msg("Anotado.", "ok"); pintar(); }, falla); }
        var contacto = el("div", { class: "op-grid" }, [campo("WhatsApp del dueño o asesor", tel, "is-ancho"), campo("Correo del dueño o asesor", mail, "is-ancho")]), aviso = a.fuente !== "Clasipar" ? (P.fuentes.indexOf(a.fuente) >= 0 && (a.tel || a.correo) ? el("p", { class: "op-muted", text: "El contacto es el del asesor que publica el aviso, no el del dueño." }) : null) : linkSeguro(a.link) ? el("p", { class: "op-muted", text: "Clasipar no muestra el teléfono al buscador: tocá «Ver el aviso», copialo y pegalo acá." }) : null;
        function whats(tx) { var n = B.telWa(tel.value, P.id); if (!n) { mal("Cargá el WhatsApp del dueño, por ejemplo " + P.telEj + "."); tel.focus(); return false; } window.open("https://wa.me/" + n + "?text=" + encodeURIComponent(tx), "_blank", "noopener"); if (tel.value.trim() !== a.tel) guardarAviso(a.id, { tel: tel.value.trim() }); return true; }
        if (bloqueada) {
            var tu = el("textarea", { rows: 7, maxlength: 2000 }, [p.ubicacion]);
            return card("Propuesta", [el("p", { class: "op-msg is-warn", text: nivel === "no" ? "La ubicación no entra en el negocio, así que no se manda propuesta. Si conocés el lugar y te sirve, marcalo en «Ubicación»." : "Antes de ofertar hay que saber dónde está. Pedile el punto exacto al dueño:" }), nivel === "no" ? null : contacto, nivel === "no" ? null : aviso, nivel === "no" ? null : campo("Mensaje", tu), nivel === "no" ? null : el("div", { class: "op-acc" }, [boton("Pedir por WhatsApp", function () { whats(tu.value); }, "is-fuerte"), boton("Copiar mensaje", function () { copiar(tu.value, m); })]), m, hist]);
        }
        var asunto = inp("text", "asunto", p.asunto, { maxlength: 200 }), carta = el("textarea", { rows: 18, maxlength: 6000 }, [p.carta]), corto = el("textarea", { rows: 9, maxlength: 2000 }, [p.corto]), yaWa = boton("Ya lo mandé por WhatsApp", function () { anotar("WhatsApp", tel.value.trim(), corto.value); });
        var enviar = boton("Enviar por correo", function () {
            var para = mail.value.trim(); if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(para)) { mal("Cargá el correo del dueño."); mail.focus(); return; }
            if (!CFG || !CFG.remitente) { mal("Falta cargar en Configuración el Gmail que envía."); return; }
            enviar.disabled = true; m.textContent = "Enviando a " + para + "…"; m.className = "op-msg";
            pedir({ tipo: "propuesta", aviso: a.id, para: para, asunto: asunto.value.trim(), texto: carta.value.trim() }, function (o) { if (o.estado === "listo") { msg("Propuesta enviada a " + para + ". Gmail la confirmó.", "ok"); pintar(); } else { enviar.disabled = false; mal(o.error); } });
        }, "is-rojo");
        return card("Propuesta", [nivel === "dudosa" ? el("p", { class: "op-msg is-warn", text: "La ubicación es dudosa: mirala en el mapa antes de mandar." }) : null, (a.confirmar || []).length || a.precioDudoso ? el("p", { class: "op-msg is-warn", text: "Falta confirmar " + (B.lista(a.confirmar || []) || "el precio") + "." }) : null, c.porUbicacion || /^VA/.test(c.veredicto) ? null : el("p", { class: "op-msg is-warn", text: "El veredicto es " + c.veredicto + ": revisá los números antes de ofertar." }),
            el("p", { class: "op-muted", text: "Lleva la oferta de apertura, nunca el máximo. Podés cambiar el texto antes de mandarlo." }), contacto, aviso, el("h3", { class: "bi-h3", text: "Por correo: carta formal, con PDF adjunto" }), campo("Asunto", asunto), campo("Carta", carta), el("div", { class: "op-acc" }, [enviar, boton("Copiar carta", function () { copiar(carta.value, m); })]),
            el("h3", { class: "bi-h3", text: "Por WhatsApp u otro medio" }), campo("Mensaje", corto), el("div", { class: "op-acc" }, [boton("Abrir WhatsApp", function () { whats(corto.value); }, "is-fuerte"), yaWa, boton("Copiar mensaje", function () { copiar(corto.value, m); }), boton("Ya lo mandé por otro medio", function () { anotar("otro medio", null, corto.value); })]), m, hist]);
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
        var urb = B.modulo(a) === "urb"; recalcular();
        var motivo = inp("text", "motivo", a.motivo, { maxlength: 200, placeholder: "Por qué se descarta" }), estS = sel("estado", B.ESTADOS.map(function (x) { return [x, x]; }), a.estado, function () { motC.hidden = estS.value !== "Descartado"; }), motC = campo("Motivo", motivo, "is-ancho"), estM = el("p", { class: "op-msg", role: "status" }); motC.hidden = a.estado !== "Descartado";
        var estado = card("Estado", [el("div", { class: "op-grid" }, [campo("En qué está", estS), motC]), el("div", { class: "op-acc" }, [boton("Guardar estado", function () {
            var m = motivo.value.trim(); if (estS.value === "Descartado" && !m) { estM.textContent = "Escribí el motivo para descartarlo."; estM.className = "op-msg is-bad"; motivo.focus(); return; }
            guardarAviso(id, { estado: estS.value, motivo: estS.value === "Descartado" ? m : null, notas: estS.value === a.estado ? a.notas || [] : nota(a, "Estado: " + a.estado + " → " + estS.value + (estS.value === "Descartado" ? " (" + m + ")" : "")) }).then(function () { msg("Estado guardado.", "ok"); }, falla);
        }, "is-fuerte")]), estM]);
        var supuestos = urb ? supuestosUrb(a, sup, cambiar, guardarB, aviso) : card("Supuestos de este inmueble", [el("p", { class: "op-muted", text: "Lo que dejes vacío usa la regla general. Los números cambian mientras escribís." }), el("div", { class: "op-grid" }, [
            campo("m² rentables", inp("number", "m2Rent", sup.m2Rent, { oninput: cambiar("m2Rent"), placeholder: s0.m2r != null ? B.redondo(s0.m2r) : "" })), campo("Renta USD/m² con IVA", inp("number", "renta", sup.renta, { oninput: cambiar("renta"), placeholder: String(s0.renta) })),
            local ? null : campo("Obra USD/m²", inp("number", "costoM2", sup.costoM2, { oninput: cambiar("costoM2"), placeholder: String(REG.obraM2) })), campo(local ? "Costo real de remodelación (USD)" : "Obra total (USD), si ya la cotizaste", inp("number", "obraTotal", sup.obraTotal, { oninput: cambiar("obraTotal") })),
            campo("Prima de opción (USD)", inp("number", "prima", sup.prima, { oninput: cambiar("prima"), placeholder: String(REG.prima) })), campo("Meses de obra", inp("number", "mesesObra", sup.mesesObra, { oninput: cambiar("mesesObra"), placeholder: String(REG.mesesObra) })),
            el("label", { class: "op-campo is-check is-ancho" }, [el("input", { type: "checkbox", checked: sup.rentaReal === true, onchange: cambiar("rentaReal", true) }), "La renta es real (la confirmé con inquilinos)"])]), el("div", { class: "op-acc" }, [guardarB, aviso])]);
        var dl = el("dl", { class: "bi-datos" }, [el("dt", { text: "Zona" }), dato(a.zona), el("dt", { text: "Dirección" }), dato(a.direccion), el("dt", { text: "Superficie" }), dato(a.m2, function (v) { return superficie(a) + (urb ? " (" + B.redondo(v) + " m²)" : "") + ((a.confirmar || []).indexOf("los m²") >= 0 ? " (confirmar)" : ""); }), el("dt", { text: "Operación" }), dato(a.operacion === "venta" ? "Venta" : a.operacion === "alquiler" ? "Alquiler" : null),
            el("dt", { text: "Precio publicado" }), dato(a.precio, function () { return (a.moneda ? B.precioTexto(a) : B.redondo(a.precio) + " (moneda sin dato)") + (a.precioDudoso ? " (confirmar)" : ""); }), el("dt", { text: "En dólares" }), dato(B.aUsd(a.precio, a.moneda, tcv()), B.usd), el("dt", { text: "Publicado" }), dato(a.publicado, fecha), el("dt", { text: "Contacto" }), dato(a.contacto), el("dt", { text: "Fuente" }), dato(a.fuente),
            el("dt", { text: "Visto" }), el("dd", { text: "desde el " + fecha(a.visto1) + " hasta el " + fecha(a.visto2) })]);
        var otros = Object.keys(AVISOS).map(function (k) { return AVISOS[k]; }).filter(function (x) { return x.duplicadoDe === id; });
        var datos = card("Datos del aviso", [dl, a.descripcion ? el("p", { class: "bi-desc", text: a.descripcion }) : null, el("div", { class: "op-acc" }, [u ? el("a", { class: "op-btn", href: u, target: "_blank", rel: "noopener noreferrer", text: "Ver el aviso" }) : null].concat((a.fotos || []).map(function (f, i) { var x = linkSeguro(f); return x ? el("a", { class: "bi-link", href: x, target: "_blank", rel: "noopener noreferrer", text: "Foto " + (i + 1) }) : null; })).concat([boton("Corregir datos", function () { FORM = { dato: a }; pintar(); })])),
            otros.length ? el("p", { class: "op-muted", text: "Publicado también en:" }) : null, otros.length ? el("ul", { class: "bi-ul" }, otros.map(function (x) { var y = linkSeguro(x.link); return el("li", {}, [y ? el("a", { class: "bi-link", href: y, target: "_blank", rel: "noopener noreferrer", text: x.fuente + ": " + x.titulo }) : x.titulo, " ", el("button", { type: "button", class: "op-link", text: "No es el mismo", onclick: function () { guardarAviso(x.id, { duplicadoDe: null, noDuplicado: true }).then(function () { msg("Listo: ahora figura aparte.", "ok"); }, falla); } })]); })) : null]);
        var hist = (a.historial || []).length > 1 ? card("Historial de precios", [el("ul", { class: "bi-ul" }, a.historial.slice().reverse().map(function (h) { return el("li", { text: fecha(h.f) + ": " + (B.SIMBOLO[h.moneda] || "") + B.redondo(h.precio) }); }))]) : null;
        var rs = ["zona inundable", "papeles dudosos"], riesgos = card("Riesgos", [el("p", { class: "op-muted", text: "Marcá lo que confirmes. Un riesgo lo baja en la lista." })].concat(rs.map(function (r) { return el("label", { class: "op-campo is-check" }, [el("input", { type: "checkbox", checked: (a.riesgos || []).indexOf(r) >= 0, onchange: function (ev) { var l = (a.riesgos || []).filter(function (x) { return x !== r; }); if (ev.target.checked) l.push(r); guardarAviso(id, { riesgos: l }).then(null, falla); } }), r.charAt(0).toUpperCase() + r.slice(1)]); })).concat(B.vieja(a, hoy()) ? [el("p", { class: "op-msg is-warn", text: "Lleva más de 6 meses publicado: puede estar caro o tener un problema." })] : []));
        var tx = el("textarea", { rows: 3, maxlength: 1000, placeholder: "Qué hablaste, con quién, qué falta" }), notas = card("Notas", [tx, el("div", { class: "op-acc" }, [boton("Agregar nota", function () { var t = tx.value.trim(); if (!t) return; guardarAviso(id, { notas: nota(a, t) }).then(function () { tx.value = ""; pintar(true); }, falla); }, "is-fuerte")])].concat((a.notas || []).slice().reverse().map(function (n) { return el("div", { class: "bi-nota" }, [el("small", { text: cuando(n.f) + (n.por ? " · " + n.por : "") }), el("div", { text: n.t })]); })));
        return [el("div", { class: "op-acc" }, [boton("← Volver", volver)]), el("h2", { style: "margin:0;font-size:20px;line-height:1.3;overflow-wrap:anywhere", text: a.titulo || "Aviso sin título" }), el("div", { class: "bi-dos" }, [el("div", {}, [cardDecision(a), a.decision === "si" ? cardPropuesta(a, calc(a)) : null, numeros, supuestos]), el("div", {}, [cardUbicacion(a, calc(a)), urb ? null : cardEstudio(a, calc(a)), estado, datos, hist, riesgos, notas])])];
    }
    /* ---------- estudio de mercado de la plaza ---------- */
    function cardEstudio(a, c) {
        var e = B.estudio(a, c, REG, tcv()), z = e.conZona, un = a.operacion === "alquiler" ? " por mes" : "";
        return card("Estudio de mercado", [el("div", { class: "bi-ver" + (e.total < 3 ? "" : /acompaña/.test(e.resumen) ? " is-ok" : /floja/.test(e.resumen) ? " is-bad" : " is-warn") }, [el("b", { text: e.resumen }), e.total ? el("p", { text: e.favor + " de " + e.total + " puntos a favor." }) : null]),
            el("div", { class: "bi-lista" }, e.filas.map(function (f) { return el("div", { class: "bi-item" }, [el("span", { text: f[0] }), el("span", { class: "bi-num" + (f[1] === "sin dato" ? " bi-sin" : "") }, [f[2] ? chip(f[1], f[2]) : f[1]]), f[3] ? el("small", { text: f[3] }) : null]); })),
            z ? el("p", { class: "op-msg " + (/^VA/.test(z.veredicto) ? "is-ok" : "is-warn"), text: "Con el alquiler que se pide en la zona (USD " + B.uno(z.renta) + " por m²), el máximo sería " + (z.maximo > 0 ? B.usd(z.maximo) + un : "cero: no cierra") + ". Veredicto: " + z.veredicto + "." }) : null,
            el("p", { class: "op-muted", text: "Son precios pedidos en avisos, no alquileres cerrados. No reemplaza visitar la zona y contar autos y gente." })]);
    }
    /* ---------- urbanización: ficha ---------- */
    function supuestosUrb(a, sup, cambiar, guardarB, aviso) {
        var s0 = B.calcular(Object.assign({}, a, { sup: {} }), REG, tcv()), u = REG.urb;
        return card("Datos de este terreno", [el("p", { class: "op-muted", text: "Lo que dejes vacío usa la regla general. El más importante es a cuánto se venden los lotes justo ahí." }), el("div", { class: "op-grid" }, [
            campo("Precio de venta del lote (USD por m²)", inp("number", "precioLote", sup.precioLote, { oninput: cambiar("precioLote"), placeholder: s0.sup.precioLote ? B.uno(s0.sup.precioLote) : "sin dato" })), campo("m² vendibles, si ya hay plano", inp("number", "vend", sup.vend, { oninput: cambiar("vend"), placeholder: B.redondo(a.m2 * B.vendible(a.m2, REG).pct / 100) })),
            campo("Obra: USD por m² vendible", inp("number", "urbM2", sup.urbM2, { oninput: cambiar("urbM2"), placeholder: String(u.urbM2) })), campo("Gastos fijos (USD)", inp("number", "fijos", sup.fijos, { oninput: cambiar("fijos"), placeholder: String(u.fijos) }))]), el("div", { class: "op-acc" }, [guardarB, aviso])]);
    }
    function meses(n) { return n ? "mes " + n : "desde el principio"; }
    function bloqueUrb(a, c) {
        var x = c.urb, u = REG.urb, pre = B.preguntas(a, c), out = [];
        out.push(card("Veredicto", [el("div", { class: "bi-ver" + (TONO[c.veredicto] ? " is-" + TONO[c.veredicto] : "") }, [el("b", { text: c.veredicto }), el("p", { text: c.razon }), c.cambiar ? el("p", { text: c.cambiar }) : null, c.nota ? el("p", { class: "bi-sin", text: c.nota }) : null]),
            c.oferta ? el("div", { class: "op-kpis" }, [kpi("Oferta de apertura", B.usd(c.oferta.precio), c.pedido != null && c.oferta.precio === c.pedido ? "lo que pide" : u.oferta + " % del máximo"), kpi("O en sociedad", c.oferta.pct + " %", "de lo que se cobra, para el dueño"), kpi("Lotes", B.redondo(x.lotes), "de " + u.loteM2 + " m² · " + x.meses + " meses para venderlos")]) : null], "is-rojo"));
        if (x && x.formas) {
            out.push(card("Cómo hacerlo con poca plata", [el("p", { class: "op-muted", text: "Con el terreno a " + B.usd(x.tierra) + ". La ganancia es la misma en las tres: cambia cuánta plata propia hay que poner antes de que las ventas alcancen." }),
                el("div", { class: "bi-lista" }, x.formas.map(function (f, i) { return el("div", { class: "bi-item" }, [el("b", { text: f.nombre }), el("span", { class: "bi-num" }, [el("strong", { text: B.usd(f.capital) }), "plata propia"]), el("small", { text: f.que + " Se recupera en el " + meses(f.vuelve) + "." + (f.veces > 0 ? " Por cada dólar puesto, quedan " + f.veces.toFixed(2).replace(".", ",") + " de ganancia." : "") }), i ? null : el("div", { class: "bi-chips" }, [chip("la que pide menos plata", "ok")])]); })), el("p", { class: "op-muted", text: "Sin comprar el terreno, lo que más pesa es la obra (" + B.usd(x.obra) + "). Se baja más haciéndola por etapas o pagándole una parte a la constructora con lotes." })]));
            if (c.pedido != null) out.push(card("Tamaño mínimo", [el("p", { style: "margin:0", text: x.minimo ? "Pagando la tierra a USD " + B.uno(c.pedido / a.m2) + " por m², en esta zona cierra desde " + B.uno(x.minimo) + (x.minimo === 1 ? " hectárea." : " hectáreas.") : "A USD " + B.uno(c.pedido / a.m2) + " por m² la tierra es cara para esta zona: no cierra con ningún tamaño." })]));
        }
        if (pre.length) out.push(card("Qué preguntar", [el("ul", { class: "bi-ul" }, pre.map(function (p) { return el("li", { text: p }); }))]));
        if (x) {
            var gan = x.formas ? x.ganancia : null, filas = [["Terreno", B.redondo(a.m2) + " m²"], ["Calles", x.q.calles + " %"], ["Áreas que se ceden por ley", x.q.cesion + " %"], ["m² para vender", B.redondo(x.vend), 1], ["Precio del lote por m²", "USD " + B.uno(c.sup.precioLote), 0, c.sup.precioDe], ["Ventas totales", B.usd(x.ventas), 1], ["Obra de urbanización", B.usd(x.obra)], ["Plano, estudio ambiental y trámites", B.usd(x.fijos)], ["Venta y comisiones", B.usd(x.comer)], ["Administración y cobranza", B.usd(x.admin)], ["Impuesto sobre la venta", B.usd(x.impVenta)], ["Precio máximo del terreno", B.usd(c.maximo), 1, "USD " + B.uno(x.porM2) + " por m² · deja " + u.margen + " % de ganancia"]];
            if (gan != null) filas.push(["Ganancia, ya con impuestos", B.usd(gan), 1, "con el terreno a " + B.usd(x.tierra)]);
            out.push(card("Cálculo completo", [el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla bi-tabla" }, [el("tbody", {}, filas.map(function (f) { return el("tr", { class: f[2] ? "is-total" : "" }, [el("td", {}, [f[0], f[3] ? el("br") : null, f[3] ? el("small", { class: "op-muted", text: f[3] }) : null]), el("td", { class: "is-n", text: f[1] })]); }))])]),
                el("p", { class: "op-msg is-warn", text: "La obra (USD " + B.uno(u.urbM2) + " por m²), los trámites y el ritmo de venta (" + u.ritmo + " lotes por mes) son supuestos. Cambialos en Configuración cuando tengas una cotización." })]));
        }
        return out;
    }
    /* ---------- mercado y reglas ---------- */
    function usdM(m, n) { return m ? "USD " + B.uno(m[n || "med"]) + " (" + m.n + ")" : "sin dato"; }
    function vistaMercado() {
        var Z = zonasDe(), filas = Z.map(function (z) {
            if (!U) { var loc = B.mercado(z, "local", REG), suelo = B.mercado(z, "suelo", REG), rz = REG.rentaZona[z]; return [z, usdM(loc), "USD " + B.uno(rz != null ? rz : REG.renta), suelo ? "USD " + B.redondo(suelo.med) + " (" + suelo.n + ")" : "sin dato"]; }
            var pl = B.precioLote({ zona: z }, REG), t = B.mercado(z, "tierra", REG), por = function (ha) { return Math.max(0, B.economia({ m2: ha * B.HECTAREA, precio: pl.v }, REG).maximo / ha / B.HECTAREA); }, min = pl.v && t ? B.minimoHa(t.med, pl.v, REG) : null;
            return [z, pl.v ? "USD " + B.uno(pl.v) : "sin dato", pl.v ? "USD " + B.uno(por(1)) : "—", pl.v ? "USD " + B.uno(por(10)) : "—", usdM(t), !pl.v || !t ? "sin dato" : min ? B.uno(min) + " ha" : "no cierra"];
        }), cab = U ? ["Zona", "Lote por m²", "Máximo por la tierra: 1 ha", "Máximo: 10 ha", "Lo que piden por la tierra", "Mínimo para que cierre"] : ["Zona", "Alquiler pedido por m²", "El que usa tu cuenta", "Terreno por m²"];
        return card(U ? "Desde qué tamaño es rentable" : "Mercado por zona", [el("p", { class: "op-muted", text: U ? "Precios por m². El lote sale de los avisos de la zona (el 25 % más barato). El mínimo es cuántas hectáreas hacen falta para cubrir los gastos fijos, pagando la tierra a lo que piden hoy. Entre paréntesis, cuántos avisos hay." : "La mitad de los avisos pide menos que estos valores. Entre paréntesis, cuántos avisos hay. No cuentan depósitos ni locales de más de 500 m²." }),
            el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla bi-tabla" }, [el("thead", {}, [el("tr", {}, cab.map(function (t, i) { return el("th", { class: i ? "is-n" : "", text: t }); }))]), el("tbody", {}, filas.map(function (f) { return el("tr", {}, f.map(function (t, i) { return el("td", { class: (i ? "is-n" : "") + (t === "sin dato" ? " bi-sin" : ""), text: t }); })); }))])]),
            el("p", { class: "op-muted", text: MERC ? "Actualizado el " + fecha(MERC.f) + ". Son precios pedidos, no de cierre. Hacen falta 5 avisos por zona." : "Se llena solo con la próxima búsqueda." })], "is-rojo");
    }
    function vistaReglas() {
        var y = window.URB_LEYES[P.id];
        return [vistaMercado(), card("Reglamentación · " + P.nombre, [el("p", { class: "op-muted", text: y.ambito }), el("div", { class: "bi-lista" }, y.reglas.map(function (g) { return el("div", { class: "bi-item" }, [el("b", { text: g[0] }), el("span", { class: "bi-num" }, [chip(g[4] ? "en la norma" : "por confirmar", g[4] ? "ok" : "warn")]), el("small", { class: "bi-regla", text: g[1] }), el("small", {}, [g[3] ? el("a", { class: "bi-link", href: g[3], target: "_blank", rel: "noopener noreferrer", text: g[2] }) : g[2]])]); })),
            el("p", { class: "op-muted", text: "La cuenta ya respeta el lote mínimo y lo que se cede. Leído el 26/12/2026: antes de firmar, que lo revise un abogado del país." })])];
    }
    function bloqueNumeros(a, c) {
        if (B.modulo(a) === "urb") return bloqueUrb(a, c);
        var un = a.operacion === "alquiler" ? " por mes" : "", s = c.sup, pre = B.preguntas(a, c), out = [];
        out.push(card("Veredicto", [el("div", { class: "bi-ver" + (TONO[c.veredicto] ? " is-" + TONO[c.veredicto] : "") }, [el("b", { text: c.veredicto }), el("p", { text: c.razon }), c.cambiar ? el("p", { text: c.cambiar }) : null, c.nota ? el("p", { class: "bi-sin", text: c.nota }) : null]),
            c.oferta ? el("div", { class: "op-kpis" }, [kpi("Oferta de apertura", B.usd(c.oferta.canon), "canon por mes · " + REG.oferta + " % del máximo" + (a.operacion === "alquiler" && c.pedido != null && c.oferta.canon === c.pedido ? ", o lo que pide" : "")), kpi("Oferta de compra", B.usd(c.oferta.precio), "precio de la opción" + (a.operacion === "venta" && c.pedido != null && c.oferta.precio === c.pedido ? " · lo que pide" : ""))]) : null], "is-rojo"));
        if (pre.length) out.push(card("Qué preguntar", [el("ul", { class: "bi-ul" }, pre.map(function (p) { return el("li", { text: p }); }))]));
        if (c.max) {
            var m = c.max, p = c.conPedido, filas = [["m² rentables", s.m2r, 0, s.m2rPropio ? "cargado por vos" : s.pct + " % de " + B.redondo(a.m2) + " m²"], ["Renta a inquilinos por m², con IVA", s.renta, 0, s.rentaDe]].map(function (f) { return el("tr", {}, [el("td", {}, [f[0], el("br"), el("small", { class: "op-muted", text: f[3] })]), el("td", { class: "is-n", colspan: p ? 2 : 1, text: f[0].indexOf("Renta") === 0 ? "USD " + String(f[1]).replace(".", ",") : B.redondo(f[1]) })]); });
            function meses(x) { return x == null ? "no se recupera" : x.toFixed(1).replace(".", ",") + " meses"; }
            [["Canon al dueño por mes", "canon"], [P.ivaDentro ? "Ingreso por mes, sin impuestos" : "Ingreso por mes, sin IVA", "ingreso"], ["Después de caja y vacancia (N)", "N"], ["Obra", "obra"], ["Prima de opción", "prima"], ["Inversión inicial", "inversion", 1], ["Flujo neto por mes", "flujo", 1], ["Recupero desde la apertura", "recupero"], ["Caja a la escritura (mes " + REG.escritura + ")", "caja"], ["Crédito máximo del banco", "credito"], ["Cánones pagados", "canones"], ["Precio máximo de compra", "precioMax", 1]].forEach(function (f) {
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
        var a = FORM.dato || FORM.previo || { tipo: "terreno", operacion: U ? "venta" : "alquiler", moneda: "USD" }, edita = !!FORM.dato, m = el("p", { class: "op-msg", role: "alert" }), link = inp("url", "link", a.link || FORM.link, { maxlength: 600, placeholder: "https://…", disabled: edita });
        var leer = edita ? null : boton("Leer el link", function () {
            var l = B.linkLimpio(link.value); if (!l) { m.textContent = "Pegá un link completo, que empiece con https://"; m.className = "op-msg is-bad"; return; }
            var ya = AVISOS[B.idDe(l)]; if (ya) { FORM = null; location.hash = "a=" + ya.id; return; }
            if (P.fuentes.indexOf(B.fuenteDe(l)) < 0) { m.textContent = B.fuenteDe(l) + " no se puede leer solo. Copiá los datos del aviso acá abajo; el link queda guardado."; m.className = "op-msg is-warn"; return; }
            leer.disabled = true; m.textContent = "Leyendo el aviso…"; m.className = "op-msg";
            pedir({ tipo: "leer", link: l }, function (o) { leer.disabled = false; if (o.estado === "listo") { FORM = null; location.hash = "a=" + o.aviso; } else { m.textContent = o.error; m.className = "op-msg is-bad"; } });
        }, "is-fuerte");
        var pega = el("textarea", { rows: 5, maxlength: 8000, placeholder: "Copiá todo el texto del aviso y pegalo acá" }), pegar = boton("Completar con el texto", function () {
            if (!pega.value.trim()) { pega.focus(); return; } var x = B.leerPegado(pega.value, REG); if (link.value.trim()) x.link = link.value.trim(); var hay = [["precio", "precio"], ["m2", "m²"], ["zona", "zona"], ["tel", "teléfono"], ["ubic", "ubicación"]], no = hay.filter(function (k) { return !x[k[0]]; }).map(function (k) { return k[1]; });
            FORM = { previo: x, link: x.link, aviso: "Revisá los datos antes de guardar." + (no.length ? " No encontré: " + no.join(", ") + "." : "") + (x.confirmar.length ? " Mirá bien " + B.lista(x.confirmar) + "." : "") }; pintar();
        }, "is-fuerte");
        if (FORM.aviso) { m.textContent = FORM.aviso; m.className = "op-msg is-warn"; }
        var zonas = REG.zonas.concat(REG.urb.zonas.filter(function (z) { return REG.zonas.indexOf(z) < 0; })); if (a.zona && zonas.indexOf(a.zona) < 0) zonas.push(a.zona);
        var f = el("form", { class: "op-card is-rojo", novalidate: true }, [el("h2", { text: edita ? "Corregir datos" : "Agregar aviso" }), edita ? null : el("p", { class: "op-muted", text: "Un link de " + P.fuentes.join(" o ") + " se lee solo. Para " + (P.id === "bo" ? "InfoCasas, Century 21" : "InfoCasas, RE/MAX") + ", MercadoLibre, Facebook o WhatsApp, copiá el texto del aviso y pegalo abajo: los datos se completan solos. Un terreno de 1 hectárea o más va a Urbanización; uno menor, a Plazas." }), edita || FORM.previo ? null : el("div", { class: "op-grid" }, [campo("Texto del aviso", pega, "is-todo"), el("div", { class: "op-acc is-todo" }, [pegar])]), FORM.previo ? m : null,
            el("div", { class: "op-grid" }, [campo("Link del aviso", link, "is-todo"), leer ? el("div", { class: "op-acc is-todo" }, [leer]) : null, campo("Título", inp("text", "titulo", a.titulo, { maxlength: 160 }), "is-todo"),
                campo("Qué es", sel("tipo", [["terreno", "Terreno"], ["local", "Local o edificio para remodelar"]], a.tipo)), campo("Operación", sel("operacion", [["alquiler", "Alquiler"], ["venta", "Venta"], ["", "No sé"]], a.operacion || "")), campo("Zona", sel("zona", [["", "Sin dato"]].concat(zonas.map(function (z) { return [z, z]; })), a.zona || "")),
                campo("m²", inp("number", "m2", a.m2)), campo("Precio (por mes si es alquiler)", inp("number", "precio", a.precio)), campo("Moneda", sel("moneda", [["USD", "Dólares"], [P.moneda, P.monedaNombre], ["", "No sé"]], a.moneda || "")), campo("Dirección", inp("text", "direccion", a.direccion, { maxlength: 200 }), "is-ancho"), campo("Contacto", inp("text", "contacto", a.contacto, { maxlength: 160 }), "is-ancho"), campo("WhatsApp", inp("tel", "tel", a.tel, { maxlength: 40 })), campo("Correo", inp("email", "correo", a.correo, { maxlength: 120 })), campo("Fecha de publicación", inp("date", "publicado", a.publicado)),
                campo("Qué dice el aviso", el("textarea", { name: "descripcion", rows: 4, maxlength: 1200 }, [a.descripcion || ""]), "is-todo")]), FORM.previo ? null : m,
            el("div", { class: "op-acc" }, [el("button", { type: "submit", class: "op-btn is-fuerte", text: "Guardar" }), boton("Cancelar", function () { FORM = null; pintar(); })])]);
        f.addEventListener("submit", function (ev) {
            ev.preventDefault(); var v = valores(f), h = hoy(), l = edita ? a.link : v.link ? B.linkLimpio(v.link) : null, id = edita ? a.id : l ? B.idDe(l) : db().collection("inb_aviso").doc().id;
            function mal(t) { m.textContent = t; m.className = "op-msg is-bad"; }
            if (!edita && v.link && !l) return mal("Ese link no es válido."); if (!v.titulo) return mal("Poné un título para reconocerlo."); if (!edita && AVISOS[id]) return mal("Ese aviso ya está cargado.");
            Object.keys(v).forEach(function (k) { if (v[k] === "") v[k] = null; }); delete v.link; if (v.precio === 0) v.precio = null; if (v.m2 === 0) v.m2 = null;
            ["tel", "correo"].forEach(function (k) { if (v[k] === undefined) delete v[k]; });
            var x = Object.assign({}, v, { confirmar: v.precio && !v.moneda ? ["la moneda"] : [], precioDudoso: B.precioRaro(B.aUsd(v.precio, v.moneda, tcv()), v.operacion, v.m2), por: quien(), actualizado: new Date().toISOString() });
            if (edita) { var cmp = B.compararPrecio(a, v.precio, v.moneda, h, tcv()); if (cmp) { x.historial = cmp.historial; if (cmp.baja && a.manual) x.baja = cmp.baja; } if (v.m2 >= REG.m2Prioridad !== ((a.senales || []).indexOf("700 m² o más") >= 0)) x.senales = B.leerSenales(v.titulo, (v.direccion || "") + " . " + (v.descripcion || ""), v.m2, REG); }
            else Object.assign(x, { link: l, fuente: l ? B.fuenteDe(l) : "Carga manual", fotos: [], senales: B.leerSenales(v.titulo, (v.direccion || "") + " . " + (v.descripcion || ""), v.m2, REG), riesgos: B.leerRiesgos(v.titulo, v.descripcion || ""), visto1: h, visto2: h, historial: v.precio ? [{ f: h, precio: v.precio, moneda: v.moneda }] : [], baja: null, duplicadoDe: null, estado: "Nuevo", motivo: null, notas: [], sup: {}, manual: true, ubic: (FORM.previo && FORM.previo.ubic) || null, porMedir: !!(FORM.previo && FORM.previo.ubic), entorno: null, ubicOk: null, ubicLeida: true, decision: null, propuestas: [] });
            guardarAviso(id, x).then(function () { FORM = null; msg(""); if (location.hash === "#a=" + id) pintar(); else location.hash = "a=" + id; }, function (e) { mal(error(e)); });
        });
        return [f];
    }

    /* ---------- Configuración ---------- */
    /* Todo lo que hay en la configuración, para cambiar una parte sin perder el resto. */
    function cfgEntera() { var n = {}, c = CFG || {}; B.campos(P.id).forEach(function (x) { n[x[0]] = REG[x[0]]; }); ["zonas", "rentaZona", "hora", "activo", "razon", "urb"].forEach(function (k) { n[k] = REG[k]; }); ["remitente", "firma", "cargo", "telFirma", "presentacion"].forEach(function (k) { n[k] = c[k] || ""; }); return n; }
    function vistaConfigUrb() {
        var u = REG.urb, m = el("p", { class: "op-msg", role: "alert" }), Z = zonasDe(), min = P.urb.loteMin;
        var f = el("form", { class: "op-card", novalidate: true }, [el("h2", { text: "Reglas de urbanización" }), el("p", { class: "op-msg is-warn", text: "Lo que se cede y el lote mínimo salen de la norma de " + P.nombre + ". Los impuestos, confirmalos con el contador. La obra, los trámites, las comisiones y el ritmo de venta son supuestos: cambialos cuando tengas números reales." }),
            el("div", { class: "op-grid" }, B.CAMPOS_URB.map(function (x) { return campo(x[1] + (x[0] === "loteM2" ? " · mínimo legal " + min : ""), inp("number", x[0], u[x[0]], { min: x[0] === "loteM2" ? min : x[2], max: x[3] })); })),
            el("h2", { text: "Precio de los lotes por zona" }), el("p", { class: "op-muted", text: "USD por m². Si lo dejás vacío, sale de los avisos de la zona." }), el("div", { class: "op-grid" }, Z.map(function (z, n) { return campo(z, inp("number", "lote_" + n, u.precioLote[z], { max: 5000, placeholder: B.mercado(z, "lote", REG) ? B.uno(B.mercado(z, "lote", REG).p25) + " (avisos)" : "sin dato" })); })),
            el("h2", { text: "Zonas que se leen solo para urbanizar" }), el("p", { class: "op-muted", text: "Se suman a las zonas de plazas (" + REG.zonas.join(", ") + ")." }), campo("Separadas por coma", el("textarea", { name: "zonasUrb", rows: 3, maxlength: 800 }, [u.zonas.join(", ")])), m, el("div", { class: "op-acc" }, [el("button", { type: "submit", class: "op-btn is-fuerte", text: "Guardar configuración" })]), el("p", { class: "op-muted", text: "La hora de búsqueda, la firma y el Gmail son los mismos que en Plazas comerciales." })]);
        f.addEventListener("submit", function (ev) {
            ev.preventDefault(); var v = valores(f), n = { precioLote: {}, zonas: [] }, mal = "";
            B.CAMPOS_URB.forEach(function (x) { var a = x[0] === "loteM2" ? min : x[2]; if (v[x[0]] == null || v[x[0]] < a || v[x[0]] > x[3]) mal = mal || "«" + x[1] + "» va de " + a + " a " + x[3] + "."; n[x[0]] = v[x[0]]; });
            Z.forEach(function (z, i) { if (v["lote_" + i] > 0) n.precioLote[z] = v["lote_" + i]; }); v.zonasUrb.split(",").forEach(function (z) { z = z.trim().slice(0, 60); if (z && n.zonas.indexOf(z) < 0) n.zonas.push(z); });
            if (mal) { m.textContent = mal; m.className = "op-msg is-bad"; return; }
            guardarConfig(Object.assign(cfgEntera(), { urb: n })).then(function (q) { m.textContent = q ? "Guardado." : "No había cambios."; m.className = "op-msg is-ok"; HIST = null; }, function (e) { m.textContent = error(e); m.className = "op-msg is-bad"; });
        });
        return [f, cardHistorial()];
    }
    function vistaConfig() {
        if (U) return vistaConfigUrb();
        var c = CFG || {}, m = el("p", { class: "op-msg", role: "alert" }), horas = [], i; for (i = 5 * 60; i <= 22 * 60 + 50; i += 10) { var t = String(Math.floor(i / 60)).padStart(2, "0") + ":" + String(i % 60).padStart(2, "0"); horas.push([t, t]); }
        var f = el("form", { class: "op-card", novalidate: true }, [el("h2", { text: "Reglas" }), P.id === "bo" ? el("p", { class: "op-msg is-warn", text: "Los impuestos y las zonas son de Bolivia. La renta, el costo de obra, la prima y el crédito arrancan con los valores de Paraguay: cambialos por los de Bolivia." }) : null, el("div", { class: "op-grid" }, B.campos(P.id).map(function (x) { return campo(x[1], inp("number", x[0], REG[x[0]], { min: x[2], max: x[3] })); })),
            el("h2", { text: "Zonas y renta por zona" }), el("p", { class: "op-muted", text: "USD por m² con IVA. Es un supuesto: vacío usa el general. Para sacar una zona, borrale el nombre." }),
            el("div", { class: "op-grid" }, REG.zonas.concat([""]).reduce(function (l, z, n) { return l.concat([campo(z ? "Zona" : "Agregar zona", inp("text", "zona_" + n, z, { maxlength: 60 })), campo("Renta USD/m²", inp("number", "renta_" + n, z ? REG.rentaZona[z] : null, { max: 500, placeholder: String(REG.renta) }))]); }, [])),
            el("h2", { text: "Búsqueda" }), el("div", { class: "op-grid" }, [campo("Hora (Bolivia)", sel("hora", horas, REG.hora)), el("label", { class: "op-campo is-check" }, [el("input", { type: "checkbox", name: "activo", checked: REG.activo }), "Buscar todos los días"]),
                ]), el("h2", { text: "Propuestas a los dueños" }), el("p", { class: "op-muted", text: "Con esto se firma la carta. El Gmail se usa solo para mandar las propuestas que vos aprobás." }), el("div", { class: "op-grid" }, [campo("Empresa", inp("text", "razon", REG.razon, { maxlength: 80 })), campo("Quién firma", inp("text", "firma", c.firma || quien(), { maxlength: 80 })), campo("Cargo", inp("text", "cargo", c.cargo, { maxlength: 80 })), campo("Teléfono de contacto", inp("tel", "telFirma", c.telFirma, { maxlength: 40 })), campo("Gmail que envía", inp("email", "remitente", c.remitente, { maxlength: 120 }), "is-ancho"), campo("Link de la presentación del grupo (va en cada propuesta)", inp("url", "presentacion", c.presentacion, { maxlength: 300, placeholder: "https://…" }), "is-todo")]), m, el("div", { class: "op-acc" }, [el("button", { type: "submit", class: "op-btn is-fuerte", text: "Guardar configuración" })])]);
        f.addEventListener("submit", function (ev) {
            ev.preventDefault(); var v = valores(f), n = { zonas: [], rentaZona: {}, urb: REG.urb }, mal = "";
            B.campos(P.id).forEach(function (x) { if (v[x[0]] == null || v[x[0]] < x[2] || v[x[0]] > x[3]) mal = mal || "«" + x[1] + "» va de " + x[2] + " a " + x[3] + "."; n[x[0]] = v[x[0]]; });
            for (var k = 0; ("zona_" + k) in v; k++) { var z = v["zona_" + k]; if (!z || n.zonas.indexOf(z) >= 0) continue; n.zonas.push(z); if (v["renta_" + k] != null) n.rentaZona[z] = v["renta_" + k]; }
            n.hora = v.hora; n.activo = v.activo; n.remitente = v.remitente; n.razon = v.razon || B.REGLAS.razon; n.firma = v.firma; n.cargo = v.cargo; n.telFirma = v.telFirma; n.presentacion = v.presentacion; if (n.presentacion && !/^https:\/\//.test(n.presentacion)) mal = mal || "El link de la presentación tiene que empezar con https://";
            if (!n.zonas.length) mal = mal || "Dejá al menos una zona."; if (n.remitente && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(n.remitente)) mal = mal || "El Gmail está mal escrito."; if (n.ubicMala > n.ubicBuena) mal = mal || "La ubicación buena tiene que pedir más comercios que la que no entra.";
            if (mal) { m.textContent = mal; m.className = "op-msg is-bad"; return; }
            guardarConfig(n).then(function (q) { m.textContent = q ? "Guardado." : "No había cambios."; m.className = "op-msg is-ok"; HIST = null; }, function (e) { m.textContent = error(e); m.className = "op-msg is-bad"; });
        });
        return [f, cardHistorial()];
    }
    function cardHistorial() {
        var caja = el("div", {}, [el("p", { class: "op-vacio", text: "Cargando…" })]);
        (HIST ? Promise.resolve(HIST) : db().collection("inb_cfg_hist").orderBy("fecha", "desc").limit(30).get().then(function (q) { HIST = []; q.forEach(function (d) { HIST.push(d.data()); }); return HIST; })).then(function (l) {
            caja.replaceChildren(l.length ? el("ul", { class: "bi-ul" }, l.map(function (h) { return el("li", { text: cuando(h.fecha) + " · " + h.por + ": " + h.cambios.join("; ") }); })) : el("p", { class: "op-vacio", text: "Todavía no hubo cambios." }));
        }, function (e) { caja.replaceChildren(el("p", { class: "op-msg is-bad", text: "No se pudo leer el historial: " + e.message })); });
        return card("Historial de cambios", [caja]);
    }
    function mostrar(v) { return v == null || v === "" ? "vacío" : Array.isArray(v) ? v.join(", ") : typeof v === "object" ? Object.keys(v).sort().map(function (k) { return k + " " + v[k]; }).join(", ") || "vacío" : v === true ? "sí" : v === false ? "no" : String(v); }
    function guardarConfig(n, primera) {
        var rot = { zonas: "Zonas", rentaZona: "Renta por zona", hora: "Hora", activo: "Buscar todos los días", remitente: "Gmail que envía", razon: "Empresa", firma: "Quién firma", cargo: "Cargo", telFirma: "Teléfono de contacto", presentacion: "Link de la presentación" }; B.CAMPOS.forEach(function (x) { rot[x[0]] = x[1]; });
        B.CAMPOS_URB.forEach(function (x) { rot["urb." + x[0]] = "Urbanización, " + x[1]; }); rot["urb.zonas"] = "Zonas de urbanización"; rot["urb.precioLote"] = "Precio del lote por zona";
        function plano(o) { var x = Object.assign({}, o); delete x.urb; Object.keys(o.urb || {}).forEach(function (k) { x["urb." + k] = o.urb[k]; }); return x; }
        var nuevo = plano(n), antes = plano(Object.assign({}, REG, { remitente: (CFG && CFG.remitente) || "", firma: (CFG && CFG.firma) || "", cargo: (CFG && CFG.cargo) || "", telFirma: (CFG && CFG.telFirma) || "", presentacion: (CFG && CFG.presentacion) || "" })), cambios = primera ? ["Se cargaron las reglas de arranque"] : Object.keys(nuevo).filter(function (k) { return mostrar(nuevo[k]) !== mostrar(antes[k]); }).map(function (k) { return (rot[k] || k) + ": " + mostrar(antes[k]) + " → " + mostrar(nuevo[k]); });
        if (!cambios.length) return Promise.resolve(0);
        var b = db().batch(), f = new Date().toISOString(); b.set(db().collection("inb_cfg").doc("reglas"), Object.assign({}, n, { actualizado: f, por: quien() })); b.set(db().collection("inb_cfg_hist").doc(), { fecha: f, por: quien() || "Dirección", cambios: cambios });
        return b.commit().then(function () { return cambios.length; });
    }

    /* ---------- pedidos al servidor ---------- */
    function pedir(o, fin) {
        var ref = db().collection("inb_orden").doc(), baja, t = setTimeout(function () { if (baja) baja(); fin({ estado: "error", error: o.tipo === "propuesta" ? "El servidor no confirmó el envío. Mirá en «Enviados» de tu Gmail antes de repetir." : "El servidor no contestó. Probá de nuevo en unos minutos." }); }, o.tipo === "buscar" ? 600000 : 90000);
        ref.set(Object.assign({ fecha: new Date().toISOString(), por: quien(), estado: "pedido" }, P.id === "py" ? {} : { pais: P.id }, o)).then(function () { baja = ref.onSnapshot(function (d) { var x = d.data(); if (!x || x.estado === "pedido" || x.estado === "enviando") return; clearTimeout(t); baja(); fin(x); }); }, function (e) { clearTimeout(t); fin({ estado: "error", error: error(e) }); });
    }
    $("bi-buscar").onclick = function () {
        if (PIDIENDO) return; PIDIENDO = true; botonBuscar(); msg("Buscando avisos. Tarda entre 5 y 9 minutos; podés seguir usando el panel.");
        pedir({ tipo: "buscar" }, function (o) { PIDIENDO = null; botonBuscar(); if (o.estado === "listo") msg("Búsqueda terminada: " + o.nuevos + (o.nuevos === 1 ? " aviso nuevo." : " avisos nuevos."), "ok"); else msg(o.error, "bad"); });
    };
    $("bi-agregar").onclick = function () { FORM = {}; pintar(); window.scrollTo(0, 0); };
    function botonBuscar() { var c = PIDIENDO || (EST && EST.corriendo && Date.now() - Date.parse(EST.desde) < 25 * 60000), b = $("bi-buscar"); b.disabled = !!c || !LISTO; b.textContent = c ? "Buscando…" : "Buscar ahora"; }

    /* ---------- pintar ---------- */
    function alertas() {
        var l = [], p = EST && EST.programada, b = EST && EST.busqueda, h = hoy();
        if (b && !b.ok) l.push(["La última búsqueda falló: " + ((b.fallas || []).join(" · ") || "sin detalle"), 1]);
        if (p && REG.activo && B.dias(p.dia, h) > 1) l.push(["La búsqueda diaria no corre desde el " + fecha(p.dia) + ".", 1]);
        if (TC && B.dias(TC.fecha, h) > 5) l.push(["El tipo de cambio es del " + fecha(TC.fecha) + ": no llegó uno más nuevo.", 0]);
        $("bi-alertas").replaceChildren.apply($("bi-alertas"), l.map(function (x) { return el("p", { class: "bi-alerta" + (x[1] ? " is-bad" : ""), role: x[1] ? "alert" : null, text: x[0] }); }));
    }
    function idFicha() { var m = /^#a=([A-Za-z0-9_-]+)$/.exec(location.hash); return m ? m[1] : null; }
    function pintar(forzar) {
        if (!LISTO) return; alertas(); botonBuscar();
        var v = $("bi-vista"), id = idFicha(), foco = document.activeElement;
        /* si está escribiendo, un dato que llega del servidor no le borra lo escrito */
        if (forzar === "datos" && (FORM || TAB === "config" && !id || foco && v.contains(foco) && /^(INPUT|TEXTAREA|SELECT)$/.test(foco.tagName) || id && BORRADOR || Array.prototype.some.call(v.querySelectorAll("textarea"), function (t) { return t.value !== t.defaultValue; }))) return;
        if (FORM) { v.replaceChildren.apply(v, vistaForm()); return; }
        if (id) { v.replaceChildren.apply(v, vistaFicha(id)); return; }
        var barra = el("div", { class: "op-tabs", role: "tablist" }, [["hoy", "Hoy"], ["todos", "Todos"], ["prop", "Propuestas"], ["merc", U ? "Reglas y mínimos" : "Mercado"], ["config", "Configuración"]].map(function (t) { return el("button", { type: "button", role: "tab", class: TAB === t[0] ? "is-on" : "", "aria-selected": TAB === t[0] ? "true" : "false", text: t[1], onclick: function () { TAB = t[0]; pintar(); } }); }));
        v.replaceChildren.apply(v, [barra].concat(TAB === "todos" ? vistaTodos() : TAB === "prop" ? vistaPropuestas() : TAB === "merc" ? (U ? vistaReglas() : [vistaMercado()]) : TAB === "config" ? vistaConfig() : vistaHoy()));
    }
    /* última visita: sirve para decir qué entró desde entonces */
    var VISITA = hoy(); try { VISITA = (localStorage.getItem(P.pre + (U ? "urb_" : "") + "visita") || VISITA).slice(0, 10); localStorage.setItem(P.pre + (U ? "urb_" : "") + "visita", new Date().toISOString()); } catch (e) {}
    window.addEventListener("hashchange", function () { FORM = null; BORRADOR = null; pintar(); window.scrollTo(0, 0); });

    /* ---------- arranque ---------- */
    function leerCambio() {
        var h = hoy(), ms = [0, 1, 2].map(function (i) { return new Date(Date.UTC(+h.slice(0, 4), +h.slice(5, 7) - 1 - i, 1)).toISOString().slice(0, 7); });
        return Promise.all(ms.map(function (k) { return db().collection("hold_tc").doc(k).get(); })).then(function (ds) {
            ds.some(function (d) { var x = (d.exists && d.data().dias) || {}, k = Object.keys(x).filter(function (q) { return x[q] && x[q][P.tc] > 0; }).sort().pop(); if (!k) return false; TC = { v: x[k][P.tc], fecha: d.id + "-" + k, fuente: P.banco }; return true; });
        });
    }
    function escuchar(ref, fn) { return new Promise(function (ok, no) { ref.onSnapshot(function (q) { fn(q); ok(); pintar("datos"); }, no); }); }
    function rearmar() { REG = B.reglas(Object.assign({}, CFG, { pais: P.id, mercado: MERC && MERC.zonas })); }
    function arrancar() {
        Promise.all([leerCambio(), escuchar(db().collection("inb_aviso"), function (q) { AVISOS = {}; q.forEach(function (d) { AVISOS[d.id] = Object.assign({ estado: "Nuevo" }, d.data(), { id: d.id }); }); }),
            escuchar(db().collection("inb_cfg").doc("reglas"), function (d) { CFG = d.exists ? d.data() : null; rearmar(); }), escuchar(db().collection("inb_estado").doc("mercado"), function (d) { MERC = d.exists ? d.data() : null; rearmar(); }), escuchar(db().collection("inb_estado").doc("ultima"), function (d) { EST = d.exists ? d.data() : null; }), escuchar(db().collection("inb_estado").doc("uso"), function (d) { USO = d.exists ? d.data() : null; })])
            .then(function () { LISTO = true; msg(""); pintar(); if (!CFG && P.id === "py") return guardarConfig(Object.assign({}, B.REGLAS, { remitente: "" }), true).then(null, falla); },
                function (e) { msg(e && e.code === "permission-denied" ? "El sistema todavía no habilitó los datos del buscador, o tu sesión venció. Salí y volvé a entrar con tu usuario del ERP." : "No se pudieron leer los datos: " + ((e && e.message) || e), "bad"); });
    }
    $("bi-eyebrow").textContent = "S&P Desarrolladora · " + P.nombre; $("bi-volver").href = "inmuebles.html?e=" + P.empresa; $("bi-volver").textContent = "← S&P " + P.nombre; document.title = B.MODULOS[M] + " · S&P " + P.nombre;
    $("bi-titulo").textContent = U ? "Urbanización" : "Buscador de plazas comerciales"; $("bi-sub").textContent = U ? "Terrenos de 1 hectárea o más en " + P.area + " para lotear y vender, solos o en sociedad con el dueño. Montos en dólares." : "Terrenos de menos de 10.000 m² y locales, en zonas urbanas de mucho tráfico de " + P.area + ", para alquilar a 10 años con opción de compra. Montos en dólares.";
    $("bi-modulos").replaceChildren.apply($("bi-modulos"), ["plaza", "urb"].map(function (k) { return el("a", { class: "op-btn" + (k === M ? " is-fuerte" : ""), "aria-current": k === M ? "page" : null, href: "?p=" + P.id + (k === "urb" ? "&m=urb" : ""), text: B.MODULOS[k] }); }));
    (window.CMFB && CMFB.listo ? CMFB.listo : Promise.resolve()).then(function () {
        if (window.firebase && firebase.apps.length && firebase.auth().currentUser) arrancar(); else msg("Tu sesión de datos venció. Volvé al centro de mando y entrá de nuevo con tu usuario del ERP.", "bad");
    });
})();
