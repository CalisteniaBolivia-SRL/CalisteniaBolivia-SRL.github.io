/* =====================================================================================================
   Construir y vender · pantalla. Usa la base de Proyectado (proyectado.js), que le pasa los datos ya leídos:
   precio, cuota y regalía de «Migración a franquicia», la tasa del crowdfunding y la venta por sucursal.
   Se guarda solo, por país, en (py_)pe_config/construir: { sup: {...}, obras: { id: {...} } }.
   ===================================================================================================== */
(function () {
    "use strict";
    var C = window.CONSTRUIR, D = { sup: {}, obras: {} }, X = null, abierta = null, err = "";
    var FUENTE = { crowd: "Crowdfunding", propio: "Ingresos propios", banco: "Banco" };
    function usd(n) { return (n < 0 ? "−" : "") + "USD " + X.fmt(Math.abs(n)); }
    function pc(n) { return String(Math.round(n * 10) / 10).replace(".", ",") + " %"; }
    function enLocal(n) { return "≈ " + X.plata(n * X.tc); }
    function nEtapa(id) { return C.ETAPAS.filter(function (e) { return e.id === id; })[0].nombre; }
    function cargar(ref) { return ref("construir").get().then(function (d) { var x = d.exists ? d.data() : {}; D = { sup: x.sup || {}, obras: x.obras || {} }; err = ""; }, function (e) { err = "No se pudo leer lo guardado de este módulo. No cargues nada hasta que se pueda: " + (e.message || e); }); }
    function guardar(parte) {
        parte = JSON.parse(JSON.stringify(parte)); parte.fecha = new Date().toISOString(); parte.por = (window.CM_USUARIO && CM_USUARIO.nombre) || "";
        X.msg("Guardando…");
        return X.ref("construir").set(parte, { merge: true }).then(function () { X.msg("Guardado.", "ok"); }, function (e) { X.msg("No se guardó: " + X.errTxt(e), "bad"); });
    }
    function sup() { return C.supuestos(D.sup, X.def); }
    function guardarObra(id) { var p = { obras: {} }; p.obras[id] = D.obras[id]; guardar(p); X.repintar(); }
    function kpi(t, v, s, cls) { return X.el("div", { class: "py-kpi" + (cls ? " " + cls : "") }, [X.el("span", { text: t }), X.el("b", { text: v }), s ? X.el("small", { text: s }) : null]); }
    function fila(t, n, nota, cls) { return X.el("tr", { class: cls || "" }, [X.el("td", {}, [t, nota ? X.el("small", { class: "py-nota", text: nota }) : null]), X.el("td", { class: n < 0 ? "neg" : "", text: usd(n) }), X.el("td", { text: X.fmt(n * X.tc) })]); }
    function tabla(cab, filas, cls) { return X.el("div", { class: "py-scroll" }, [X.el("table", { class: "py-tabla " + (cls || "") }, [X.el("thead", {}, [X.el("tr", {}, cab.map(function (t) { return X.el("th", { text: t }); }))]), X.el("tbody", {}, filas)])]); }
    function entrada(id, v, attrs, cambio) { var i = X.el("input", Object.assign({ id: id, value: v == null ? "" : v }, attrs)); i.addEventListener("change", function () { cambio(i.value); }); return i; }
    function n0(v) { return v === "" ? null : Math.max(0, Number(v) || 0); }
    function rotulo(t, i, ayuda) { return X.el("label", {}, [X.el("span", { text: t }), i, ayuda ? X.el("small", { text: ayuda }) : null]); }

    /* ---------- la sucursal tipo ---------- */
    function vistaTipo(w) {
        var s = sup(), R = C.cuenta(s), g = D.sup;
        var campo = function (k, t, ayuda, max) { return rotulo(t, entrada("cv-" + k, s[k], { type: "number", min: "0", step: "any", max: max }, function (v) { D.sup[k] = n0(v); var p = {}; p[k] = D.sup[k]; guardar({ sup: p }); X.repintar(); }), ayuda); };
        var de = function (k, t) { return g[k] == null ? t : "Puesto a mano. Borralo para volver al automático."; };
        var fijo = function (t, v, ayuda) { return X.el("div", { class: "py-fijo" }, [X.el("span", { text: t }), X.el("b", { text: v }), X.el("small", { text: ayuda })]); };
        var grupo = function (t, l) { return X.el("fieldset", { class: "py-grupo" }, [X.el("legend", { text: t })].concat(l)); };
        w.appendChild(X.bloque("Resultado de una sucursal", "Construirla, abrirla y venderla como franquicia, en " + R.meses + " meses.", [
            !s.precio ? X.el("p", { class: "op-msg is-warn", text: "Falta el precio de venta: cargalo en «Migración a franquicia»." }) : null,
            X.el("div", { class: "py-kpis" }, [
                kpi("Nos queda de ganancia", usd(R.gana), enLocal(R.gana) + (R.pct == null ? "" : " · " + pc(R.pct) + " de lo que costó"), "is-fuerte " + (R.gana >= 0 ? "is-ok" : "is-bad")),
                kpi("En mano después de devolver el crowdfunding", usd(R.libre), "Incluye los " + usd(R.propio) + " que pusimos nosotros"),
                kpi("Precio mínimo para no perder", usd(R.minimo), "Más la cuota de entrada")])]));
        w.appendChild(X.bloque("Con qué números se calcula", "Cambiá un dato y se recalcula y se guarda solo.", [X.el("div", { class: "py-grupos" }, [
            grupo("Construir", [campo("costo", "Costo de construir una sucursal (USD)", de("costo", "Sale de la inversión del módulo Franquicias. Confirmalo con lo que te cuesta a vos.")), campo("meses_obra", "Meses de obra", "")]),
            grupo("La plata", [campo("crowd_pct", "Cuánto se pone con crowdfunding (%)", "El resto, con ingresos propios.", "100"), campo("tasa", "Interés del crowdfunding (% por año)", de("tasa", X.tasaReal ? "Promedio de lo que se paga hoy, de la planilla Crowdfunding." : "La planilla no trae la tasa: escribila."))]),
            grupo("Vender", [fijo("Precio de venta", usd(s.precio), "Se cambia en «Migración a franquicia»."), fijo("Cuota de entrada", usd(s.cuota), "Se cambia en «Migración a franquicia»."), campo("meses_venta", "Meses abierta hasta venderla", ""), campo("deja", "Lo que deja por mes mientras es nuestra (USD)", "Lo que vende menos sus costos. En 0 no se cuenta.")])])]));
        w.appendChild(X.bloque("La cuenta, paso a paso", "", [tabla(["", "Dólares", X.MON], [
            fila("Construirla", -s.costo, usd(R.crowd) + " de crowdfunding y " + usd(R.propio) + " nuestros"),
            fila("Intereses del crowdfunding", -R.interes, pc(s.tasa) + " por año durante " + R.meses + " meses"),
            fila("Lo que deja mientras es nuestra", R.opera, s.meses_venta + " meses"),
            fila("Precio de venta", s.precio), fila("Cuota de entrada", s.cuota),
            fila("Nos queda", R.gana, "Sin contar impuestos ni comisiones", "is-total")], "py-grande"),
            X.el("p", { class: "op-muted", text: "Después de venderla, cada mes nos paga la regalía: " + pc(s.regalia) + " de lo que vende." + (s.venta_mes ? " Con el promedio de las sucursales de hoy son " + usd(R.regaliaMes) + " por mes (" + enLocal(R.regaliaMes) + ")." : "") })]));
    }

    /* ---------- las sucursales de verdad ---------- */
    function vistaObras(w) {
        var s = sup(), ids = Object.keys(D.obras);
        var L = ids.map(function (id) { return { id: id, o: D.obras[id], r: C.obra(D.obras[id], s, X.hoy) }; });
        var orden = function (x) { return C.ETAPAS.map(function (e) { return e.id; }).indexOf(x.r.etapa); };
        L.sort(function (a, b) { return orden(a) - orden(b) || (a.r.vende < b.r.vende ? -1 : a.r.vende > b.r.vende ? 1 : 0); });
        if (abierta && D.obras[abierta]) { ficha(w, abierta, s); return; }
        abierta = null; var T = C.total(L.map(function (x) { return x.r; }));
        var nombre = X.el("input", { type: "text", id: "cv-nueva", maxlength: "80", placeholder: "Nombre de la sucursal", "aria-label": "Nombre de la sucursal nueva" });
        var crear = function () {
            var n = nombre.value.trim(); if (!n) { nombre.focus(); return; }
            var id = "s" + Date.now().toString(36);
            D.obras[id] = { nombre: n, etapa: "plan", inicio: X.hoy.slice(0, 7), items: C.ITEMS.map(function (c) { return { c: c, plan: null, real: null }; }), fondos: [] };
            abierta = id; guardarObra(id);
        };
        nombre.addEventListener("keydown", function (e) { if (e.key === "Enter") crear(); });
        w.appendChild(X.bloque("Mis sucursales", L.length ? C.ETAPAS.filter(function (e) { return T.etapas[e.id]; }).map(function (e) { return e.nombre + ": " + T.etapas[e.id]; }).join(" · ") : "Todavía no hay ninguna. Agregá la primera que vayas a construir o que ya esté en obra.", [
            L.length ? X.el("div", { class: "py-kpis" }, [kpi("Esperamos ganar con las que faltan vender", usd(T.esperado), enLocal(T.esperado), "is-fuerte " + (T.esperado >= 0 ? "is-ok" : "is-bad")), kpi("Falta conseguir para terminarlas", usd(T.falta), "Ya gastado: " + usd(T.gastado)), kpi("Hay que devolver, con intereses", usd(T.devolver), T.etapas.vendida ? "Ganado con las vendidas: " + usd(T.ganado) : "Crowdfunding y bancos de estas sucursales")]) : null,
            L.length ? tabla(["Sucursal", "Etapa", "Costo", "Falta conseguir", "Se vende", "Nos queda"], L.map(function (x) {
                return X.el("tr", { class: "is-desp", onclick: function () { abierta = x.id; X.repintar(true); } }, [
                    X.el("td", {}, [X.el("button", { type: "button", class: "pe-abrir", text: x.o.nombre || "Sin nombre" })].concat(x.r.avisos.map(function (a) { return X.el("small", { class: "py-nota", text: a }); }))),
                    X.el("td", { text: nEtapa(x.r.etapa) }), X.el("td", { text: X.fmt(x.r.costo) + (x.r.tipo ? " *" : "") }), X.el("td", { text: x.r.etapa === "vendida" ? "—" : X.fmt(x.r.falta) }), X.el("td", { text: X.nomMes(x.r.vende) }), X.el("td", { class: x.r.gana < 0 ? "neg" : "pos", text: X.fmt(x.r.gana) })]);
            })) : null,
            L.length ? X.el("p", { class: "op-muted", text: "En dólares. Tocá una para abrir su ficha." + (L.some(function (x) { return x.r.tipo; }) ? " * Sin presupuesto cargado: usa el costo de «Una sucursal tipo»." : "") }) : null,
            err ? null : X.el("div", { class: "op-acc py-otras" }, [nombre, X.el("button", { type: "button", class: "op-btn is-fuerte", text: "Agregar sucursal", onclick: crear })])]));
    }
    function ficha(w, id, s) {
        var o = D.obras[id], r = C.obra(o, s, X.hoy), items = o.items || (o.items = []), fondos = o.fondos || (o.fondos = []);
        var pon = function (k, f) { return function (v) { o[k] = f ? f(v) : v; guardarObra(id); }; };
        var mes = function (k, t, auto) { return rotulo(t, entrada("cv-o-" + k, C.esMes(o[k]) ? o[k] : "", { type: "month" }, pon(k)), C.esMes(o[k]) ? "" : "Sin fecha: se calcula " + X.nomMes(auto) + "."); };
        var plata = function (k, t, ayuda, auto) { return rotulo(t, entrada("cv-o-" + k, o[k], { type: "number", min: "0", step: "any", placeholder: auto == null ? "0" : auto }, pon(k, n0)), ayuda); };
        var et = X.el("select", { id: "cv-o-etapa" }, C.ETAPAS.map(function (e) { return X.el("option", { value: e.id, text: e.nombre, selected: e.id === r.etapa }); })); et.addEventListener("change", function () { pon("etapa")(et.value); });
        w.appendChild(X.el("div", { class: "op-acc" }, [X.el("button", { type: "button", class: "op-btn", text: "← Mis sucursales", onclick: function () { abierta = null; X.repintar(true); } })]));
        w.appendChild(X.bloque(o.nombre || "Sin nombre", nEtapa(r.etapa) + ". Todo en dólares; cada cambio se guarda solo.", [
            r.avisos.length ? X.el("div", {}, r.avisos.map(function (a) { return X.el("p", { class: "op-msg is-warn", text: a }); })) : null,
            X.el("div", { class: "py-kpis" }, [kpi(r.etapa === "vendida" ? "Nos quedó" : "Nos va a quedar", usd(r.gana), enLocal(r.gana), "is-fuerte " + (r.gana >= 0 ? "is-ok" : "is-bad")), kpi("Costo de construirla", usd(r.costo), r.tipo ? "Sin presupuesto: usa la sucursal tipo" : "Gastado: " + usd(r.gastado) + " de " + usd(r.plan)), kpi("Precio mínimo para no perder", usd(r.minimo), "Más la cuota de entrada")]),
            X.el("div", { class: "py-form" }, [rotulo("Nombre", entrada("cv-o-nombre", o.nombre, { type: "text", maxlength: "80" }, pon("nombre")), ""), rotulo("Etapa", et, ""), mes("inicio", "Empieza la obra", r.inicio), mes("abre", "Abre", r.abre), mes("vende", "Se vende", r.vende)])]));
        /* costos */
        var celda = function (l, i, k, pre) { return X.el("td", {}, [entrada(pre + k + i, l[i][k], { type: "number", min: "0", step: "any", class: "py-monto", placeholder: "0", "aria-label": k }, function (v) { l[i][k] = n0(v); guardarObra(id); })]); };
        var quitar = function (l, i) { return X.el("td", {}, [X.el("button", { type: "button", class: "op-link", text: "Quitar", onclick: function () { l.splice(i, 1); guardarObra(id); } })]); };
        w.appendChild(X.bloque("Cuánto cuesta construirla", "Presupuesto y lo que se gastó de verdad, por rubro.", [tabla(["Rubro", "Presupuesto", "Gastado", ""], items.map(function (x, i) {
            return X.el("tr", { class: x.plan > 0 && x.real > x.plan ? "py-sinresp" : "" }, [X.el("td", {}, [entrada("cv-ic" + i, x.c, { type: "text", class: "py-nom", maxlength: "80", "aria-label": "Rubro" }, function (v) { x.c = v; guardarObra(id); })]), celda(items, i, "plan", "cv-i"), celda(items, i, "real", "cv-i"), quitar(items, i)]);
        }).concat([X.el("tr", { class: "is-total" }, [X.el("td", { text: "Total" }), X.el("td", { text: X.fmt(r.plan) }), X.el("td", { text: X.fmt(r.gastado) }), X.el("td", { text: "" })])]), "py-otras"),
            X.el("div", { class: "op-acc" }, [X.el("button", { type: "button", class: "op-btn", text: "Agregar rubro", onclick: function () { items.push({ c: "", plan: null, real: null }); guardarObra(id); } })])]));
        /* de dónde sale la plata */
        w.appendChild(X.bloque("De dónde sale la plata", r.falta >= 1 ? "Falta conseguir " + usd(r.falta) + "." : "Está cubierta.", [fondos.length ? tabla(["De dónde", "Quién", "Monto", "Interés % por año", "Desde", "Intereses hasta la venta", ""], fondos.map(function (f, i) {
            var t = X.el("select", { id: "cv-ft" + i, "aria-label": "De dónde" }, Object.keys(FUENTE).map(function (k) { return X.el("option", { value: k, text: FUENTE[k], selected: k === r.fondos[i].t }); })); t.addEventListener("change", function () { f.t = t.value; guardarObra(id); });
            return X.el("tr", {}, [X.el("td", {}, [t]), X.el("td", {}, [entrada("cv-fn" + i, f.n, { type: "text", class: "py-nom", maxlength: "80", "aria-label": "Quién" }, function (v) { f.n = v; guardarObra(id); })]), celda(fondos, i, "m", "cv-f"),
                f.t === "propio" ? X.el("td", { text: "—" }) : X.el("td", {}, [entrada("cv-ftasa" + i, f.tasa, { type: "number", min: "0", step: "any", class: "py-monto", placeholder: s.tasa, "aria-label": "Interés por año" }, function (v) { f.tasa = n0(v); guardarObra(id); })]),
                X.el("td", {}, [entrada("cv-fd" + i, C.esMes(f.desde) ? f.desde : r.fondos[i].desde, { type: "month", "aria-label": "Desde" }, function (v) { f.desde = v; guardarObra(id); })]), X.el("td", { text: X.fmt(r.fondos[i].interes) }), quitar(fondos, i)]);
        }), "py-otras") : null, X.el("div", { class: "op-acc" }, Object.keys(FUENTE).map(function (k) { return X.el("button", { type: "button", class: "op-btn", text: "+ " + FUENTE[k], onclick: function () { fondos.push({ t: k, n: "", m: r.falta >= 1 ? Math.round(r.falta) : null, tasa: null, desde: r.inicio }); guardarObra(id); } }); }))]));
        /* la venta */
        w.appendChild(X.bloque("La venta", "Vacío usa lo de «Migración a franquicia».", [X.el("div", { class: "py-form" }, [
            plata("precio", "Precio de venta (USD)", "", s.precio), plata("cuota", "Cuota de entrada (USD)", "", s.cuota), plata("deja", "Lo que deja por mes mientras es nuestra (USD)", "Lo que vende menos sus costos.", s.deja),
            plata("cobrado", "Ya cobrado de la venta (USD)", r.cobrado ? "Falta cobrar " + usd(r.porCobrar) : ""), plata("devuelto", "Ya devuelto del crowdfunding y bancos (USD)", "Falta devolver " + usd(r.devolver) + ", con intereses")]),
            tabla(["", "Dólares", X.MON], [fila("Construirla", -r.costo), fila("Intereses", -r.interes, "Hasta " + X.nomMes(r.vende)), fila("Lo que deja mientras es nuestra", r.opera, C.entre(r.abre, r.vende) + " meses abierta"), fila("Precio más cuota de entrada", r.entra), fila(r.etapa === "vendida" ? "Nos quedó" : "Nos va a quedar", r.gana, "Sin contar impuestos ni comisiones", "is-total")], "py-grande")]));
        var b = X.el("button", { type: "button", class: "op-link", text: "Borrar esta sucursal", onclick: function () {
            if (!window.confirm("¿Borrar «" + (o.nombre || "Sin nombre") + "» con todo lo cargado? No se puede deshacer.")) return;
            var p = {}; p["obras." + id] = firebase.firestore.FieldValue.delete(); b.disabled = true;
            X.ref("construir").update(p).then(function () { delete D.obras[id]; abierta = null; X.msg("Sucursal borrada.", "ok"); X.repintar(true); }, function (e) { b.disabled = false; X.msg("No se borró: " + X.errTxt(e), "bad"); });
        } });
        w.appendChild(X.el("div", { class: "op-acc" }, [b]));
    }
    window.CONSTRUIR_UI = {
        TABS: [["cv_tipo", "Una sucursal tipo"], ["cv_obras", "Mis sucursales"]], cargar: cargar,
        vista: function (cual, ctx) {
            X = ctx; var w = X.el("div", { style: "display:flex;flex-direction:column;gap:14px" });
            if (err) { w.appendChild(X.el("p", { class: "op-msg is-bad", text: err })); return w; }
            if (cual === "cv_obras") vistaObras(w); else vistaTipo(w);
            return w;
        }
    };
})();
