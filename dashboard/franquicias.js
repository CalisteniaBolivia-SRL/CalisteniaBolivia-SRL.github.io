/* =====================================================================================================
   Franquicias · pantalla. Bolivia y Paraguay (?pais=paraguay), el mismo módulo (fr_* / py_fr_*).
   Todo en dólares (USD). No se leen datos del sistema: todos los números los escribe Dirección y quedan guardados.
   - «Modelo» (Dirección, Administración): cuota de entrada, regalías, paquete administrativo, fee de marketing e
     ingresos promedio de una sede (editables, en fr_franquicia/_modelo) → lo que paga el franquiciado por mes, año y primer año.
   - «Franquiciados»: alta y datos de cada franquicia (si toma el paquete administrativo y qué usuarios del ERP la ven).
   - «Liquidaciones»: por mes, ingresos brutos de cada franquicia (a mano) → regalías + fee de marketing + paquete
     administrativo = lo que se le cobra.
   - «Mi franquicia»: el tablero del inversionista (solo su franquicia).
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", F = window.FRANQ;
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario no tiene permiso para esto." : (e && e.message) || String(e); }
    function plata(n) { return F.usd(n); }
    function usd(n) { return F.usd(n); }
    function pct(n) { return String(n).replace(".", ",") + " %"; }
    function db() { return firebase.firestore(); }
    function col(n) { return db().collection((PY ? "py_" : "") + n); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: PY ? "America/Asuncion" : "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    function mesAnt(m) { var y = +m.slice(0, 4), mm = +m.slice(5, 7) - 1; if (mm < 1) { mm = 12; y--; } return y + "-" + String(mm).padStart(2, "0"); }
    function finMes(m) { return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10); }
    function nombreMes(m) { return ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"][+m.slice(5, 7) - 1] + " " + m.slice(0, 4); }
    function norm(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim(); }
    function kpi(t, v, s, tono) { return el("div", { class: "op-kpi" + (tono ? " is-" + tono : "") }, [el("span", { text: t }), el("b", { text: v }), s ? el("small", { text: s }) : null]); }

    var M = { yo: "", nombre: "", admin: false, vista: "mi", franq: [], liq: [], mes: mesAnt(hoy().slice(0, 7)), modelo: F.modelo() };

    /* ---------- datos ---------- */
    function cargar() {
        var f = M.admin ? col("fr_franquicia").get() : col("fr_franquicia").where("uids", "array-contains", M.yo).get();
        var l = M.admin ? col("fr_liquidacion").get() : col("fr_liquidacion").where("uids", "array-contains", M.yo).get();
        var c = M.admin ? col("fr_franquicia").doc("_modelo").get().then(function (d) { M.modelo = F.modelo(d.exists ? d.data() : null); }, function () {}) : null;
        return Promise.all([f, l, c]).then(function (a) {
            M.franq = a[0].docs.filter(function (d) { return d.id !== "_modelo"; }).map(function (d) { return Object.assign({ id: d.id }, d.data()); }).sort(function (x, y) { return String(x.nombre).localeCompare(String(y.nombre)); });
            M.liq = a[1].docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }).sort(function (x, y) { return String(y.mes).localeCompare(String(x.mes)); });
        });
    }
    /* ---------- modelo: campos editables (se guardan) y el resultado al instante ---------- */
    var guardarT = null;
    function guardarModelo() {
        clearTimeout(guardarT);
        guardarT = setTimeout(function () {
            var d = Object.assign({}, M.modelo, { fecha_mod: new Date().toISOString(), por: M.nombre });
            col("fr_franquicia").doc("_modelo").set(d).then(function () { msg("Guardado.", "ok"); }, function (e) { msg(errTxt(e), "bad"); });
        }, 600);
    }
    function vistaModelo() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" }), m = M.modelo, resF = el("div"), resC = el("div");
        function calc() { calcF(); calcC(); }
        function campo(k, label, pre, post, step, ayuda) {
            var i = el("input", { type: "number", min: "0", step: step, inputmode: "decimal", value: String(m[k]), "aria-label": label });
            var ver = pre === "USD" ? el("small", { class: "fr-ver", text: usd(m[k]) }) : null;
            i.addEventListener("input", function () { if (i.value === "") return; var v = Number(i.value); if (!isFinite(v) || v < 0) return; m[k] = v; if (ver) ver.textContent = usd(v); calc(); guardarModelo(); });
            i.addEventListener("blur", function () { if (i.value === "") { i.value = String(m[k]); } });
            return el("label", { class: "op-campo fr-campo" }, [el("span", { class: "fr-lbl", text: label }), el("span", { class: "fr-in" }, [pre ? el("span", { text: pre }) : null, i, post ? el("span", { text: post }) : null]), ver, ayuda ? el("small", { class: "op-muted", text: ayuda }) : null]);
        }
        function tarjeta(t, v, p1, nota, tono) {
            return el("div", { class: "fr-tar" + (tono ? " is-" + tono : "") }, [el("span", { text: t }), el("b", { text: v }), p1 ? el("p", { text: p1 }) : null, nota ? el("small", { text: nota }) : null]);
        }
        var bo = el("input", { type: "checkbox" }); bo.checked = !!m.backoffice_on;
        bo.addEventListener("change", function () { m.backoffice_on = bo.checked; calc(); guardarModelo(); });

        /* ===== 1. El negocio del franquiciado: payback y KPI ===== */
        w.appendChild(el("div", { class: "fr-parte" }, [el("span", { text: "1" }), el("div", {}, [el("h2", { text: "El negocio del franquiciado" }), el("p", { class: "op-muted", text: "Lo que le mostramos al que quiere comprar: cuánto pone, cuánto le queda por mes y en cuánto recupera su plata." })])]));
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Sus números" }),
            el("p", { class: "op-muted", text: "Todo en dólares. Escribí los valores: se guardan solos y todo se recalcula al instante." }),
            el("div", { class: "fr-form" }, [
                campo("ingresos", "Ingresos promedio por mes de una sede", "USD", "", "500"),
                campo("inversion", "Inversión del franquiciado", "USD", "", "1000", "Local, equipamiento, obra y capital de trabajo (además de la cuota de entrada)."),
                campo("costos", "Costos operativos por mes", "USD", "", "100", "Alquiler, sueldos, servicios, mantenimiento."),
                campo("admin_propia", "Administración propia por mes", "USD", "", "100", "Solo cuenta si NO toma el paquete administrativo.")
            ])]));
        function calcF() {
            var f = F.franquiciado(m); resF.textContent = "";
            var pb = f.paybackMeses;
            resF.appendChild(el("div", { class: "fr-tars" }, [
                tarjeta("Payback: recupera su inversión en", pb ? pb + " meses" : "No recupera", pb ? "≈ " + String(Math.round(pb / 12 * 10) / 10).replace(".", ",") + " años · inversión total " + usd(f.inversionTotal) : "Con estos números pierde plata cada mes", "Cuota de entrada " + usd(m.cuota) + " + inversión " + usd(m.inversion), pb ? (pb <= 36 ? "fuerte" : "fuerte is-warn") : "fuerte is-bad"),
                tarjeta("Le queda por mes", usd(f.utilidadMes), usd(f.utilidadAnio) + " por año", null, f.utilidadMes > 0 ? "ok" : "bad"),
                tarjeta("Margen neto", f.margen == null ? "—" : pct(Math.round(f.margen * 10) / 10), "de lo que factura"),
                tarjeta("Retorno anual (ROI)", f.roiAnual == null ? "—" : pct(Math.round(f.roiAnual * 10) / 10), "utilidad del año / inversión total"),
                tarjeta("Punto de equilibrio", f.equilibrio == null ? "—" : usd(f.equilibrio), "ingresos por mes para no perder")
            ]));
            /* De dónde sale lo que le queda */
            var filas = [["Ingresos brutos", f.ingresos], ["Paga a Calistenia Company (regalías, marketing" + (m.backoffice_on ? ", paquete administrativo" : "") + ")", -f.pagaCalistenia], ["Costos operativos", -f.costos]];
            if (!m.backoffice_on) filas.push(["Administración propia", -f.adminPropia]);
            filas.push(["Le queda", f.utilidadMes]);
            resF.appendChild(el("div", { class: "fr-dos" }, [
                el("div", {}, [el("h3", { class: "fr-h3", text: "Un mes típico" }), el("table", { class: "fr-tabla" }, [el("tbody", {}, filas.map(function (x, n) { return el("tr", { class: n === filas.length - 1 ? "fr-tot" : "" }, [el("td", { text: x[0] }), el("td", { class: x[1] < 0 ? "fr-mal" : "", text: usd(x[1]) })]); }))])]),
                el("div", {}, [el("h3", { class: "fr-h3", text: "Año por año (acumulado, descontada la inversión)" }), el("table", { class: "fr-tabla" }, [el("thead", {}, [el("tr", {}, ["Año", "Utilidad del año", "Acumulado"].map(function (t) { return el("th", { text: t }); }))]),
                    el("tbody", {}, f.anios.map(function (a) { return el("tr", {}, [el("td", { text: "Año " + a.anio }), el("td", { text: usd(a.utilidad) }), el("td", { class: a.acumulado >= 0 ? "fr-ok" : "fr-mal", text: usd(a.acumulado) + (a.acumulado >= 0 ? " ✓" : "") })]); }))])])
            ]));
            var n24 = f.ingresosPara(24), n36 = f.ingresosPara(36);
            resF.appendChild(el("p", { class: "op-muted", text: "Para recuperar todo en 2 años tiene que facturar " + usd(n24) + " por mes; en 3 años, " + usd(n36) + "." }));
        }
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Payback y KPI del franquiciado" }), resF]));

        /* ===== 2. Lo que paga a Calistenia Company ===== */
        w.appendChild(el("div", { class: "fr-parte" }, [el("span", { text: "2" }), el("div", {}, [el("h2", { text: "Lo que paga a Calistenia Company" }), el("p", { class: "op-muted", text: "Cuota de entrada, regalías, fee de marketing y paquete administrativo: nuestro resultado." })])]));
        var cBo = campo("backoffice", "Paquete administrativo (opcional)", "", "% de los ingresos brutos", "0.1");
        cBo.appendChild(el("span", { class: "fr-sw" }, [bo, " Activado"]));
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Modelo de franquicia" }),
            el("div", { class: "fr-form" }, [
                campo("cuota", "Cuota de entrada", "USD", "", "500", "Una vez, al firmar."),
                campo("regalia", "Regalías", "", "% de los ingresos brutos", "0.1"),
                cBo,
                campo("marketing", "Fee de marketing", "", "% de los ingresos brutos", "0.1")
            ])]));
        function calcC() {
            var c = F.calcular(m); resC.textContent = "";
            resC.appendChild(el("div", { class: "fr-tars" }, [
                tarjeta("Total que paga el franquiciado por mes", usd(c.totalMes), usd(c.totalAnio) + " por año (12 meses)", "Regalías + fee de marketing" + (m.backoffice_on ? " + paquete administrativo" : "") + " · " + pct(c.pct) + " de los ingresos", "fuerte"),
                tarjeta("Regalías · " + pct(m.regalia), usd(c.regalia), "por mes · " + usd(c.regaliaAnio) + " por año"),
                tarjeta("Fee de marketing · " + pct(m.marketing), usd(c.marketing), "por mes · " + usd(c.marketingAnio) + " por año"),
                tarjeta("Paquete administrativo · " + (m.backoffice_on ? pct(m.backoffice) : "no activado"), m.backoffice_on ? usd(c.backoffice) : "USD 0", m.backoffice_on ? "por mes · " + usd(c.backofficeAnio) + " por año" : "Activalo arriba si el franquiciado lo toma"),
                tarjeta("Primer año", usd(c.primerAnio), "Cuota de entrada " + usd(c.cuota) + " + 12 meses de " + usd(c.totalMes))
            ]));
            resC.appendChild(el("p", { class: "op-muted", text: "Calculado sobre ingresos de " + usd(c.ingresos) + " por mes de una sede." }));
        }
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Resultado para Calistenia Company" }), resC]));
        calc();
        return w;
    }

    /* ---------- franquiciados ---------- */
    function vistaFranquiciados() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" });
        var lista = el("section", { class: "op-card" }, [el("h2", { text: "Franquiciados" })]);
        if (!M.franq.length) lista.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay franquicias cargadas." }));
        else lista.appendChild(el("div", { style: "overflow-x:auto" }, [el("table", { class: "fr-tabla" }, [el("thead", {}, [el("tr", {}, ["Franquicia", "Ciudad", "Firma", "Cuota", "Paquete administrativo", "Estado", "Inversionistas"].map(function (t) { return el("th", { text: t }); }))]),
            el("tbody", {}, M.franq.map(function (f) {
                return el("tr", {}, [el("td", {}, [el("b", { text: f.nombre }), el("br"), el("small", { class: "op-muted", text: f.contacto || "" })]), el("td", { text: f.ciudad || "" }), el("td", { text: f.firma || "—" }),
                    el("td", { class: f.cuota_pagada >= M.modelo.cuota ? "fr-ok" : "fr-mal", text: usd(f.cuota_pagada || 0) + " / " + usd(M.modelo.cuota) }), el("td", { text: f.backoffice ? "Sí · " + pct(M.modelo.backoffice) : "No" }), el("td", { text: f.estado || "" }),
                    el("td", {}, [el("button", { type: "button", class: "op-link", text: (f.uids || []).length + " · editar", onclick: function () { M.editar = f; pintar(); } })])]);
            }))])]));
        w.appendChild(lista);
        /* alta / edición */
        var f = M.editar || {}, i = {};
        function c(k, label, attrs) { var x = el("input", Object.assign({ type: "text", maxlength: "120" }, attrs || {})); x.value = f[k] != null ? (Array.isArray(f[k]) ? f[k].join(", ") : String(f[k])) : ""; i[k] = x; return el("label", { class: "op-campo" }, [label, x]); }
        var bo = el("input", { type: "checkbox" }); bo.checked = !!f.backoffice;
        var est = el("select", {}, ["Firmada", "En obra", "Abierta", "Cerrada"].map(function (t) { return el("option", { value: t, text: t }); })); est.value = f.estado || "Firmada";
        var g = el("button", { type: "button", class: "op-btn is-fuerte", text: f.id ? "Guardar cambios" : "Agregar franquicia", onclick: function () {
            var nom = i.nombre.value.trim(); if (nom.length < 3) { msg("Escribí el nombre de la franquicia.", "warn"); return; }
            var doc = { nombre: nom, contacto: i.contacto.value.trim(), ciudad: i.ciudad.value.trim(), firma: i.firma.value || "", cuota_pagada: Number(i.cuota_pagada.value) || 0, backoffice: bo.checked, estado: est.value,
                uids: i.uids.value.split(/[,;\s]+/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 10), fecha_mod: new Date().toISOString(), por: M.nombre };
            g.disabled = true;
            (f.id ? col("fr_franquicia").doc(f.id).set(doc) : col("fr_franquicia").add(doc)).then(function () { M.editar = null; msg("Guardado.", "ok"); return cargar(); }).then(pintar, function (e) { msg(errTxt(e), "bad"); g.disabled = false; });
        } });
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: f.id ? "Editar " + f.nombre : "Nueva franquicia" }), el("div", { class: "fr-form" }, [
            c("nombre", "Nombre de la franquicia"), c("contacto", "Contacto (teléfono o correo)"), c("ciudad", "Ciudad"),
            c("firma", "Fecha de firma", { type: "date" }), c("cuota_pagada", "Cuota pagada (USD)", { type: "number", min: "0", step: "100" }),
            el("label", { class: "op-campo" }, ["Estado", est]), el("label", { class: "op-campo" }, ["Paquete administrativo", el("span", {}, [bo, " Sí, lo administramos nosotros (" + pct(M.modelo.backoffice) + ")"])]),
            el("div", { class: "is-todo" }, [c("uids", "Usuarios del ERP de los inversionistas (keys, separadas por coma): ven «Mi franquicia»")]),
            el("div", { class: "op-acc is-todo" }, [g, f.id ? el("button", { type: "button", class: "op-btn", text: "Cancelar", onclick: function () { M.editar = null; pintar(); } }) : null])])]));
        w.appendChild(el("p", { class: "op-muted", text: "Para que un inversionista vea su tablero, cargá la key de su usuario del ERP y mandale el link: calisteniabolivia-srl.github.io/dashboard/franquicias.html" + (PY ? "?pais=paraguay" : "") + "#mi" }));
        return w;
    }

    /* ---------- liquidaciones del mes ---------- */
    function vistaLiquidaciones() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" });
        var sel = el("input", { type: "month", value: M.mes, max: hoy().slice(0, 7) }); sel.addEventListener("change", function () { M.mes = sel.value || M.mes; pintar(); });
        var mo = M.modelo;
        var sec = el("section", { class: "op-card" }, [el("h2", { text: "Liquidación de " + nombreMes(M.mes) }), el("div", { class: "op-acc" }, [el("label", { class: "op-campo" }, ["Mes", sel])]),
            el("p", { class: "op-muted", text: "Escribí los ingresos brutos del mes de cada franquicia, en USD. Se cobra el " + pct(mo.regalia) + " de regalías, el " + pct(mo.marketing) + " de fee de marketing y el " + pct(mo.backoffice) + " a las que tienen el paquete administrativo (los porcentajes salen de la pestaña Modelo)." })]);
        if (!M.franq.length) { sec.appendChild(el("p", { class: "op-vacio", text: "Primero cargá las franquicias." })); w.appendChild(sec); return w; }
        var filas = [], tot = { ing: 0, reg: 0, bo: 0, total: 0 };
        var cuerpo = el("tbody");
        function fila(f) {
            var guardada = M.liq.filter(function (l) { return l.franquicia === f.id && l.mes === M.mes; })[0];
            var inp = el("input", { type: "number", min: "0", step: "100", value: String(guardada ? guardada.ingresos : "") });
            var tdReg = el("td"), tdMk = el("td"), tdBo = el("td"), tdTot = el("td");
            function calc() { var l = F.liquidacion(inp.value, f.backoffice, mo); tdReg.textContent = plata(l.regalia); tdMk.textContent = plata(l.marketing); tdBo.textContent = f.backoffice ? plata(l.backoffice) : "—"; tdTot.textContent = plata(l.total); return l; }
            inp.addEventListener("input", calc); calc();
            var pag = el("input", { type: "checkbox" }); pag.checked = !!(guardada && guardada.pagado);
            filas.push({ f: f, inp: inp, pag: pag, calc: calc });
            return el("tr", {}, [el("td", {}, [el("b", { text: f.nombre }), el("br"), el("small", { class: "op-muted", text: guardada ? "guardada" : "" })]), el("td", {}, [inp]), tdReg, tdMk, tdBo, tdTot, el("td", {}, [pag])]);
        }
        M.franq.filter(function (f) { return f.estado !== "Cerrada"; }).forEach(function (f) { cuerpo.appendChild(fila(f)); });
        sec.appendChild(el("div", { style: "overflow-x:auto" }, [el("table", { class: "fr-tabla" }, [el("thead", {}, [el("tr", {}, ["Franquicia", "Ingresos brutos (USD)", "Regalías " + pct(mo.regalia), "Marketing " + pct(mo.marketing), "Paquete adm. " + pct(mo.backoffice), "A cobrar", "Pagado"].map(function (t) { return el("th", { text: t }); }))]), cuerpo])]));
        var g = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar liquidación", onclick: function () {
            g.disabled = true;
            Promise.all(filas.map(function (x) {
                var l = x.calc(); if (!(l.ingresos > 0)) return null;
                return col("fr_liquidacion").doc(x.f.id + "_" + M.mes).set({ franquicia: x.f.id, nombre: x.f.nombre, mes: M.mes, ingresos: l.ingresos, regalia: l.regalia, marketing: l.marketing, backoffice: l.backoffice, total: l.total, moneda: "USD", pagado: x.pag.checked, uids: x.f.uids || [], fecha: new Date().toISOString(), por: M.nombre });
            })).then(function () { msg("Liquidación de " + nombreMes(M.mes) + " guardada.", "ok"); return cargar(); }).then(pintar, function (e) { msg(errTxt(e), "bad"); g.disabled = false; });
        } });
        sec.appendChild(el("div", { class: "op-acc" }, [g]));
        w.appendChild(sec);
        return w;
    }

    /* ---------- tablero del inversionista ---------- */
    function vistaMia() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" });
        var mias = M.admin ? M.franq : M.franq.filter(function (f) { return (f.uids || []).indexOf(M.yo) >= 0; });
        if (!mias.length) { w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Mi franquicia" }), el("p", { class: "op-muted", text: "Tu usuario todavía no está asociado a una franquicia. Pedile a Calistenia Company que te agregue como inversionista." })])); return w; }
        mias.forEach(function (f) {
            var ls = M.liq.filter(function (l) { return l.franquicia === f.id; }).sort(function (a, b) { return String(a.mes).localeCompare(String(b.mes)); });
            var ult = ls[ls.length - 1], prev = ls[ls.length - 2], suma = ls.reduce(function (t, l) { t.ing += l.ingresos; t.pag += l.total; return t; }, { ing: 0, pag: 0 });
            var sec = el("section", { class: "op-card" }, [el("h2", { text: f.nombre + (f.ciudad ? " · " + f.ciudad : "") })]);
            sec.appendChild(el("div", { class: "op-kpis" }, [
                kpi(ult ? "Ingresos de " + nombreMes(ult.mes) : "Ingresos", ult ? plata(ult.ingresos) : "—", ult && prev ? (ult.ingresos >= prev.ingresos ? "▲ " : "▼ ") + Math.round((ult.ingresos / prev.ingresos - 1) * 100) + " % contra el mes anterior" : "", ult && prev ? (ult.ingresos >= prev.ingresos ? "ok" : "bad") : ""),
                kpi("Le quedó (después de regalías, fee de marketing" + (f.backoffice ? " y paquete administrativo" : "") + ")", ult ? plata(ult.ingresos - ult.total) : "—", ult ? "pagó " + plata(ult.total) + (ult.pagado ? " · al día" : " · pendiente") : ""),
                kpi("Desde que abrió", plata(suma.ing), ls.length + (ls.length === 1 ? " mes" : " meses") + " · regalías, marketing y administración " + plata(suma.pag)),
                kpi("Paquete administrativo", f.backoffice ? "Activo" : "No", f.backoffice ? "Calistenia Company administra tu sede" : "La administra el franquiciado")
            ]));
            if (ls.length) sec.appendChild(el("div", { style: "overflow-x:auto" }, [el("table", { class: "fr-tabla" }, [el("thead", {}, [el("tr", {}, ["Mes", "Ingresos brutos", "Regalías", "Fee de marketing", "Paquete administrativo", "Total pagado", "Te quedó", "Estado"].map(function (t) { return el("th", { text: t }); }))]),
                el("tbody", {}, ls.slice().reverse().map(function (l) { return el("tr", {}, [el("td", { text: nombreMes(l.mes) }), el("td", { text: plata(l.ingresos) }), el("td", { text: plata(l.regalia) }), el("td", { text: l.marketing ? plata(l.marketing) : "—" }), el("td", { text: l.backoffice ? plata(l.backoffice) : "—" }), el("td", { text: plata(l.total) }), el("td", { text: plata(l.ingresos - l.total) }), el("td", { class: l.pagado ? "fr-ok" : "fr-mal", text: l.pagado ? "Pagado" : "Pendiente" })]); }))])]));
            else sec.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay meses liquidados." }));
            w.appendChild(sec);
        });
        return w;
    }

    function tabs() {
        var t = $("fr-tabs"); t.textContent = "";
        (M.admin ? [["modelo", "Modelo"], ["lista", "Franquiciados"], ["liq", "Liquidaciones"], ["mi", "Tablero del inversionista"]] : [["mi", "Mi franquicia"]]).forEach(function (x) {
            var b = el("button", { type: "button", role: "tab", class: M.vista === x[0] ? "is-on" : "", "aria-selected": M.vista === x[0] ? "true" : "false", text: x[1] });
            b.onclick = function () { M.vista = x[0]; pintar(); }; t.appendChild(b);
        });
    }
    function pintar() { tabs(); var v = $("fr-vista"); v.textContent = ""; v.appendChild(M.vista === "modelo" ? vistaModelo() : M.vista === "lista" ? vistaFranquiciados() : M.vista === "liq" ? vistaLiquidaciones() : vistaMia()); }

    if (PY) $("fr-eyebrow").textContent = "Calistenia Company · Paraguay · Franquicias";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    CMFB.listo.then(function () {
        var cl = (CMFB.estado && CMFB.estado.claims) || {}, personal = !!(CMFB.estado && CMFB.estado.usuario && Number(cl.vence) > Date.now());
        if (!CMFB.sesionVigente() && !personal) {
            msg("Entrá con tu usuario del ERP para ver tu franquicia.", "warn");
            $("fr-vista").appendChild(el("p", {}, [el("a", { class: "op-btn is-fuerte", href: "referidos.html" + (PY ? "?pais=paraguay" : ""), text: "Entrar con mi usuario del ERP" })]));
            return;
        }
        M.yo = CMFB.usuarioKey(); M.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        M.admin = CMFB.sesionVigente() && (CMFB.tieneRolPais("direccion") || CMFB.tieneRolPais("administracion"));
        M.vista = M.admin && !/#mi\b/.test(location.hash) ? "modelo" : "mi";
        msg("Cargando…");
        return cargar().then(function () { msg(""); pintar(); }, function (e) { msg(errTxt(e), "bad"); pintar(); });
    });
})();
