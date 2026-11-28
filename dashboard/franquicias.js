/* =====================================================================================================
   Franquicias · pantalla. Bolivia y Paraguay (?pais=paraguay), el mismo módulo (fr_* / py_fr_*).
   - «Modelo y simulador» (Dirección, Administración): el modelo y cuánto gana y en cuánto recupera un franquiciado,
     arrancando de lo que factura hoy una sede promedio de Calistenia.
   - «Franquiciados»: alta y datos de cada franquicia (si toma el paquete administrativo y qué usuarios del ERP la ven).
   - «Liquidaciones»: por mes, ingresos brutos de cada franquicia → regalías + back office = lo que se le cobra.
   - «Mi franquicia»: el tablero del inversionista (solo su franquicia).
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", F = window.FRANQ;
    var MON = PY ? "Gs" : "Bs", LOC = PY ? "es-PY" : "es-BO", TC_DEF = PY ? 7500 : 6.96;
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario no tiene permiso para esto." : (e && e.message) || String(e); }
    function plata(n) { return n == null || !isFinite(n) ? "—" : MON + " " + Math.round(n).toLocaleString(LOC); }
    function usd(n) { return "USD " + Math.round(n).toLocaleString(LOC); }
    function db() { return firebase.firestore(); }
    function col(n) { return db().collection((PY ? "py_" : "") + n); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: PY ? "America/Asuncion" : "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    function mesAnt(m) { var y = +m.slice(0, 4), mm = +m.slice(5, 7) - 1; if (mm < 1) { mm = 12; y--; } return y + "-" + String(mm).padStart(2, "0"); }
    function finMes(m) { return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10); }
    function nombreMes(m) { return ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"][+m.slice(5, 7) - 1] + " " + m.slice(0, 4); }
    function norm(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim(); }
    function kpi(t, v, s, tono) { return el("div", { class: "op-kpi" + (tono ? " is-" + tono : "") }, [el("span", { text: t }), el("b", { text: v }), s ? el("small", { text: s }) : null]); }

    var M = { yo: "", nombre: "", admin: false, vista: "mi", franq: [], liq: [], mes: mesAnt(hoy().slice(0, 7)), promSede: null, ventasMes: {} };

    /* ---------- datos ---------- */
    function cargar() {
        var f = M.admin ? col("fr_franquicia").get() : col("fr_franquicia").where("uids", "array-contains", M.yo).get();
        var l = M.admin ? col("fr_liquidacion").get() : col("fr_liquidacion").where("uids", "array-contains", M.yo).get();
        return Promise.all([f, l]).then(function (a) {
            M.franq = a[0].docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }).sort(function (x, y) { return String(x.nombre).localeCompare(String(y.nombre)); });
            M.liq = a[1].docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }).sort(function (x, y) { return String(y.mes).localeCompare(String(x.mes)); });
        });
    }
    /* Lo que factura hoy una sede promedio (para el simulador) y las ventas por sede de un mes (para liquidar). */
    function parse(r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } r = r || {}; return r.result && !r.filas ? r.result : r; }
    function ventasPorSede(desde, hasta) {
        if (!window.CM || !CM.llamar || (!PY && CM.conSesion && !CM.conSesion())) return Promise.resolve(null);
        return CM.llamar("reporte_ventas", { desde: desde, hasta: hasta, agrupar_por: "sucursal" }).then(function (r) { var o = {}; (parse(r).filas || []).forEach(function (x) { o[norm(x.grupo)] = Number(x.total) || 0; }); return o; }, function () { return null; });
    }
    function cargarPromedio() {
        var h = hoy(), d = new Date(h + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - 89);
        return ventasPorSede(d.toISOString().slice(0, 10), h).then(function (o) {
            if (!o) return; var v = Object.keys(o).map(function (k) { return o[k]; }).filter(function (x) { return x > 1000; });
            if (v.length) M.promSede = Math.round(v.reduce(function (a, b) { return a + b; }, 0) / v.length / 3);
        });
    }

    /* ---------- modelo y simulador ---------- */
    function vistaModelo() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" });
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "El modelo" }), el("div", { class: "fr-modelo" }, [
            el("div", {}, [el("span", { text: "Cuota de entrada" }), el("b", { text: usd(F.MODELO.cuota_usd) }), el("p", { text: "Una vez, al firmar. Incluye la marca, el sistema, el software y la capacitación inicial." })]),
            el("div", {}, [el("span", { text: "Regalías" }), el("b", { text: F.MODELO.regalia + " %" }), el("p", { text: "De los ingresos brutos de cada mes. Respaldo de marca, sistema y mejoras." })]),
            el("div", {}, [el("span", { text: "Paquete administrativo (opcional)" }), el("b", { text: F.MODELO.backoffice + " %" }), el("p", { text: "De los ingresos brutos. Nosotros administramos la sede (caja, cobros, personal, contabilidad) y el franquiciado ve todo en su tablero de inversionista." })]),
            el("div", {}, [el("span", { text: "Pone el franquiciado" }), el("b", { text: "La inversión" }), el("p", { text: "Local, equipamiento, obra y capital de trabajo hasta llegar al punto de equilibrio." })])
        ])]));
        /* Simulador */
        var d = { tc: TC_DEF, inversion_usd: 60000, ingresos_mes: M.promSede || (PY ? 55000000 : 45000), costos_mes: PY ? 30000000 : 25000, administracion_mes: PY ? 6000000 : 5000, backoffice: true };
        var res = el("div"), ent = {};
        function campo(k, label, step) { var i = el("input", { type: "number", min: "0", step: step || "100", value: String(d[k]) }); i.addEventListener("input", function () { d[k] = Number(i.value) || 0; calc(); }); ent[k] = i; return el("label", { class: "op-campo" }, [label, i]); }
        var bo = el("input", { type: "checkbox" }); bo.checked = true; bo.addEventListener("change", function () { d.backoffice = bo.checked; calc(); });
        function calc() {
            var s = F.simular(d), n24 = F.ingresosPara(24, d), n36 = F.ingresosPara(36, d);
            res.textContent = "";
            res.appendChild(el("div", { class: "op-kpis" }, [
                kpi("Inversión inicial total", plata(s.totalInicial), "cuota " + plata(s.cuota) + " + inversión " + plata(s.inversion)),
                kpi("Le queda por mes", plata(s.utilidadMes), s.margen != null ? s.margen + " % de lo que factura" : "", s.utilidadMes > 0 ? "ok" : "bad"),
                kpi("Recupera la inversión en", s.mesesRetorno ? s.mesesRetorno + " meses" : "no recupera", s.mesesRetorno ? "≈ " + Math.round(s.mesesRetorno / 12 * 10) / 10 + " años" : "con estos números pierde plata", s.mesesRetorno && s.mesesRetorno <= 36 ? "ok" : "warn"),
                kpi("Nos paga por mes", plata(s.regalia + s.backoffice), "regalías " + plata(s.regalia) + (d.backoffice ? " + back office " + plata(s.backoffice) : ""))
            ]));
            res.appendChild(el("p", { class: "op-muted", text: "Para recuperar todo en 2 años tiene que facturar " + plata(n24) + " por mes; en 3 años, " + plata(n36) + "." + (M.promSede ? " Hoy una sede promedio de Calistenia factura " + plata(M.promSede) + " por mes en paquetes." : "") }));
        }
        var sec = el("section", { class: "op-card" }, [el("h2", { text: "Simulador para el que quiere comprar una franquicia" }),
            el("p", { class: "op-muted", text: "Cambiá los números y mirá cuánto le queda y en cuánto recupera. Montos por mes en " + MON + "; la cuota se pasa a " + MON + " con el tipo de cambio." }),
            el("div", { class: "fr-form" }, [campo("tc", "Tipo de cambio (" + MON + " por USD)", "0.01"), campo("inversion_usd", "Inversión del franquiciado (USD)", "1000"), campo("ingresos_mes", "Ingresos brutos por mes"),
                campo("costos_mes", "Costos por mes (alquiler, sueldos, servicios)"), campo("administracion_mes", "Administración propia por mes (si no toma el paquete)"), el("label", { class: "rt-chk op-campo" }, [el("span", {}, [bo, " Toma el paquete administrativo (5,5 %)"])])]),
            res]);
        w.appendChild(sec); calc();
        return w;
    }

    /* ---------- franquiciados ---------- */
    function vistaFranquiciados() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" });
        var lista = el("section", { class: "op-card" }, [el("h2", { text: "Franquiciados" })]);
        if (!M.franq.length) lista.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay franquicias cargadas." }));
        else lista.appendChild(el("div", { style: "overflow-x:auto" }, [el("table", { class: "fr-tabla" }, [el("thead", {}, [el("tr", {}, ["Franquicia", "Ciudad", "Sede en el sistema", "Firma", "Cuota", "Paquete administrativo", "Estado", "Inversionistas"].map(function (t) { return el("th", { text: t }); }))]),
            el("tbody", {}, M.franq.map(function (f) {
                return el("tr", {}, [el("td", {}, [el("b", { text: f.nombre }), el("br"), el("small", { class: "op-muted", text: f.contacto || "" })]), el("td", { text: f.ciudad || "" }), el("td", { text: f.sede || "—" }), el("td", { text: f.firma || "—" }),
                    el("td", { class: f.cuota_pagada >= F.MODELO.cuota_usd ? "fr-ok" : "fr-mal", text: usd(f.cuota_pagada || 0) + " / " + usd(F.MODELO.cuota_usd) }), el("td", { text: f.backoffice ? "Sí · 5,5 %" : "No" }), el("td", { text: f.estado || "" }),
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
            var doc = { nombre: nom, contacto: i.contacto.value.trim(), ciudad: i.ciudad.value.trim(), sede: i.sede.value.trim(), firma: i.firma.value || "", cuota_pagada: Number(i.cuota_pagada.value) || 0, backoffice: bo.checked, estado: est.value,
                uids: i.uids.value.split(/[,;\s]+/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 10), fecha_mod: new Date().toISOString(), por: M.nombre };
            g.disabled = true;
            (f.id ? col("fr_franquicia").doc(f.id).set(doc) : col("fr_franquicia").add(doc)).then(function () { M.editar = null; msg("Guardado.", "ok"); return cargar(); }).then(pintar, function (e) { msg(errTxt(e), "bad"); g.disabled = false; });
        } });
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: f.id ? "Editar " + f.nombre : "Nueva franquicia" }), el("div", { class: "fr-form" }, [
            c("nombre", "Nombre de la franquicia"), c("contacto", "Contacto (teléfono o correo)"), c("ciudad", "Ciudad"),
            c("sede", "Nombre de la sede en el sistema (para leer sus ingresos)"), c("firma", "Fecha de firma", { type: "date" }), c("cuota_pagada", "Cuota pagada (USD)", { type: "number", min: "0", step: "100" }),
            el("label", { class: "op-campo" }, ["Estado", est]), el("label", { class: "op-campo" }, ["Paquete administrativo", el("span", {}, [bo, " Sí, lo administramos nosotros (5,5 %)"])]),
            el("div", { class: "is-todo" }, [c("uids", "Usuarios del ERP de los inversionistas (keys, separadas por coma): ven «Mi franquicia»")]),
            el("div", { class: "op-acc is-todo" }, [g, f.id ? el("button", { type: "button", class: "op-btn", text: "Cancelar", onclick: function () { M.editar = null; pintar(); } }) : null])])]));
        w.appendChild(el("p", { class: "op-muted", text: "Para que un inversionista vea su tablero, cargá la key de su usuario del ERP y mandale el link: calisteniabolivia-srl.github.io/dashboard/franquicias.html" + (PY ? "?pais=paraguay" : "") + "#mi" }));
        return w;
    }

    /* ---------- liquidaciones del mes ---------- */
    function vistaLiquidaciones() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" });
        var sel = el("input", { type: "month", value: M.mes, max: hoy().slice(0, 7) }); sel.addEventListener("change", function () { M.mes = sel.value || M.mes; M.ventasMes = {}; pintar(); });
        var sec = el("section", { class: "op-card" }, [el("h2", { text: "Liquidación de " + nombreMes(M.mes) }), el("div", { class: "op-acc" }, [el("label", { class: "op-campo" }, ["Mes", sel])]),
            el("p", { class: "op-muted", text: "Ingresos brutos del mes de cada franquicia: si su sede está en el sistema se traen solos; si no, se cargan a mano. Se cobra el 10 % de regalías más el 5,5 % a las que tienen el paquete administrativo." })]);
        if (!M.franq.length) { sec.appendChild(el("p", { class: "op-vacio", text: "Primero cargá las franquicias." })); w.appendChild(sec); return w; }
        var filas = [], tot = { ing: 0, reg: 0, bo: 0, total: 0 };
        var cuerpo = el("tbody");
        function fila(f) {
            var guardada = M.liq.filter(function (l) { return l.franquicia === f.id && l.mes === M.mes; })[0];
            var auto = f.sede && M.ventasMes[norm(f.sede)] != null ? M.ventasMes[norm(f.sede)] : null;
            var inp = el("input", { type: "number", min: "0", step: "100", value: String(guardada ? guardada.ingresos : (auto != null ? auto : "")) });
            var tdReg = el("td"), tdBo = el("td"), tdTot = el("td");
            function calc() { var l = F.liquidacion(inp.value, f.backoffice); tdReg.textContent = plata(l.regalia); tdBo.textContent = f.backoffice ? plata(l.backoffice) : "—"; tdTot.textContent = plata(l.total); return l; }
            inp.addEventListener("input", calc); calc();
            var pag = el("input", { type: "checkbox" }); pag.checked = !!(guardada && guardada.pagado);
            filas.push({ f: f, inp: inp, pag: pag, calc: calc });
            return el("tr", {}, [el("td", {}, [el("b", { text: f.nombre }), el("br"), el("small", { class: "op-muted", text: auto != null && !guardada ? "traído del sistema" : guardada ? "guardada" : "" })]), el("td", {}, [inp]), tdReg, tdBo, tdTot, el("td", {}, [pag])]);
        }
        M.franq.filter(function (f) { return f.estado !== "Cerrada"; }).forEach(function (f) { cuerpo.appendChild(fila(f)); });
        sec.appendChild(el("div", { style: "overflow-x:auto" }, [el("table", { class: "fr-tabla" }, [el("thead", {}, [el("tr", {}, ["Franquicia", "Ingresos brutos (" + MON + ")", "Regalías 10 %", "Back office 5,5 %", "A cobrar", "Pagado"].map(function (t) { return el("th", { text: t }); }))]), cuerpo])]));
        var g = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar liquidación", onclick: function () {
            g.disabled = true;
            Promise.all(filas.map(function (x) {
                var l = x.calc(); if (!(l.ingresos > 0)) return null;
                return col("fr_liquidacion").doc(x.f.id + "_" + M.mes).set({ franquicia: x.f.id, nombre: x.f.nombre, mes: M.mes, ingresos: l.ingresos, regalia: l.regalia, backoffice: l.backoffice, total: l.total, pagado: x.pag.checked, uids: x.f.uids || [], fecha: new Date().toISOString(), por: M.nombre });
            })).then(function () { msg("Liquidación de " + nombreMes(M.mes) + " guardada.", "ok"); return cargar(); }).then(pintar, function (e) { msg(errTxt(e), "bad"); g.disabled = false; });
        } });
        sec.appendChild(el("div", { class: "op-acc" }, [g]));
        w.appendChild(sec);
        /* Si alguna sede está en el sistema y todavía no se leyó, se trae el mes. */
        if (!Object.keys(M.ventasMes).length && M.franq.some(function (f) { return f.sede; })) ventasPorSede(M.mes + "-01", finMes(M.mes) > hoy() ? hoy() : finMes(M.mes)).then(function (o) { if (o && Object.keys(o).length) { M.ventasMes = o; pintar(); } });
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
                kpi("Le quedó (después de regalías" + (f.backoffice ? " y administración" : "") + ")", ult ? plata(ult.ingresos - ult.total) : "—", ult ? "pagó " + plata(ult.total) + (ult.pagado ? " · al día" : " · pendiente") : ""),
                kpi("Desde que abrió", plata(suma.ing), ls.length + (ls.length === 1 ? " mes" : " meses") + " · regalías y administración " + plata(suma.pag)),
                kpi("Paquete administrativo", f.backoffice ? "Activo" : "No", f.backoffice ? "Calistenia Company administra tu sede" : "La administra el franquiciado")
            ]));
            if (ls.length) sec.appendChild(el("div", { style: "overflow-x:auto" }, [el("table", { class: "fr-tabla" }, [el("thead", {}, [el("tr", {}, ["Mes", "Ingresos brutos", "Regalías", "Administración", "Total pagado", "Te quedó", "Estado"].map(function (t) { return el("th", { text: t }); }))]),
                el("tbody", {}, ls.slice().reverse().map(function (l) { return el("tr", {}, [el("td", { text: nombreMes(l.mes) }), el("td", { text: plata(l.ingresos) }), el("td", { text: plata(l.regalia) }), el("td", { text: l.backoffice ? plata(l.backoffice) : "—" }), el("td", { text: plata(l.total) }), el("td", { text: plata(l.ingresos - l.total) }), el("td", { class: l.pagado ? "fr-ok" : "fr-mal", text: l.pagado ? "Pagado" : "Pendiente" })]); }))])]));
            else sec.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay meses liquidados." }));
            w.appendChild(sec);
        });
        return w;
    }

    function tabs() {
        var t = $("fr-tabs"); t.textContent = "";
        (M.admin ? [["modelo", "Modelo y simulador"], ["lista", "Franquiciados"], ["liq", "Liquidaciones"], ["mi", "Tablero del inversionista"]] : [["mi", "Mi franquicia"]]).forEach(function (x) {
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
        return cargar().then(function () { msg(""); pintar(); if (M.admin) return cargarPromedio().then(function () { if (M.vista === "modelo") pintar(); }); }, function (e) { msg(errTxt(e), "bad"); pintar(); });
    });
})();
