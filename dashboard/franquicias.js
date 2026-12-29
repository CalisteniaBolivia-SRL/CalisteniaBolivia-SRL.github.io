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
    /* Moneda de la regla (Dirección la elige en Modelo): los montos se guardan en USD; acá solo cambia cómo se muestran y se escriben. */
    var LOC = PY ? "Gs" : "Bs";
    function esLoc() { return !!(M.modelo && M.modelo.moneda === "LOCAL"); }
    /* Tipo de cambio para pasar USD ↔ moneda local: el de la planilla de préstamos si lo trae; si no, el del día del banco central (el mismo de Puntos de equilibrio). No se edita acá. */
    function tcv() { return E.tcPlanilla > 0 ? E.tcPlanilla : window.PUNTOS && PUNTOS.TC.v > 0 ? PUNTOS.TC.v : (PY ? 7500 : 6.96); }
    function codMon() { return esLoc() ? LOC : "USD"; }
    function conv(n) { return esLoc() ? n * tcv() : n; }          /* USD → moneda elegida */
    function desconv(v) { return esLoc() ? v / tcv() : v; }       /* moneda elegida → USD (para guardar) */
    function r2(n) { return Math.round(n * 100) / 100; }          /* redondeo a centavos (la lógica lo tiene privado) */
    function enCampo(n) { return String(Math.round(conv(n) * 100) / 100); }
    function usd(n) { return n == null || !isFinite(n) ? "—" : F.usd(conv(n)).replace("USD ", codMon() + " "); }
    function plata(n) { return usd(n); }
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
        /* La regla (incluida la moneda) la lee todo el mundo; si las reglas de Firestore no dejan leerla, queda el valor por defecto. */
        var c = col("fr_franquicia").doc("_modelo").get().then(function (d) { var dd = d.exists ? d.data() : {}; M.modelo = F.modelo(dd); }, function () {});
        return Promise.all([f, l, c, leerTC(), window.PUNTOS ? PUNTOS.leerTc(db(), PY).catch(function () {}) : null]).then(function (a) {
            M.franq = a[0].docs.filter(function (d) { return d.id.charAt(0) !== "_"; }).map(function (d) { return Object.assign({ id: d.id }, d.data()); }).sort(function (x, y) { return String(x.nombre).localeCompare(String(y.nombre)); });
            M.liq = a[1].docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }).sort(function (x, y) { return String(y.mes).localeCompare(String(x.mes)); });
        });
    }
    /* Tipo de cambio de la planilla de préstamos: se lee al entrar, así todas las pestañas usan el mismo. */
    function leerTC() {
        var P = window.PUNTOS;
        return col("pe_config").doc("archivos").get().then(function (d) {
            var l = P ? P.enlaces((d.exists && d.data().crowdfunding) || "") : [];
            if (!l.length) return;
            return Promise.all(l.map(function (u) { return fetch(P.urlCsv(u) + "&_=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) { return /^\s*<(!doctype|html)/i.test(t) ? { tc: null } : F.prestamos(P.csv(t)); }, function () { return { tc: null }; }); })).then(function (rs) {
                rs.forEach(function (r) { if (r.tc && !E.tcPlanilla) E.tcPlanilla = r.tc; });
            });
        }, function () {});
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
    /* ---------- Módulos del modelo: cada uno en su pestaña, con su resultado y su proyección a 10 años ----------
       Los números se comparten (un solo modelo guardado), pero cada módulo tiene su propia tasa de crecimiento anual. */
    function campoM(k, label, pre, post, step, ayuda, alCambiar) {
        /* Los campos en USD se escriben y se muestran en la moneda de la regla; se guardan en USD. */
        var m = M.modelo, enUSD = pre === "USD";
        var i = el("input", { type: "number", min: "0", step: enUSD && esLoc() ? String(Math.max(1, Math.round(Number(step) * tcv()))) : step, inputmode: "decimal", value: enUSD ? enCampo(m[k]) : String(m[k]), "aria-label": label });
        var ver = enUSD ? el("small", { class: "fr-ver", text: usd(m[k]) }) : null;
        i.addEventListener("input", function () { if (i.value === "") return; var v = Number(String(i.value).replace(",", ".")); if (!isFinite(v) || v < 0) return; m[k] = enUSD ? desconv(v) : v; if (ver) ver.textContent = usd(m[k]); alCambiar(); guardarModelo(); });
        i.addEventListener("blur", function () { if (i.value === "") { i.value = enUSD ? enCampo(m[k]) : String(m[k]); } });
        return el("label", { class: "op-campo fr-campo" }, [el("span", { class: "fr-lbl", text: label }), el("span", { class: "fr-in" }, [pre ? el("span", { text: enUSD ? codMon() : pre }) : null, i, post ? el("span", { text: post }) : null]), ver, ayuda ? el("small", { class: "op-muted", text: ayuda }) : null]);
    }
    /* La tasa de crecimiento de cada módulo: 5 % por defecto, se cambia acá mismo. */
    function crecM(k, label, ayuda, alCambiar) {
        var c = campoM(k, label, "", "% por año", "0.5", (ayuda ? ayuda + " " : "") + "Por defecto 5 %. Año n = año 1 × (1 + tasa)^(n − 1).", alCambiar);
        c.classList.add("fr-crec"); return c;
    }
    function tarjeta(t, v, p1, nota, tono) {
        return el("div", { class: "fr-tar" + (tono ? " is-" + tono : "") }, [el("span", { text: t }), el("b", { text: v }), p1 ? el("p", { text: p1 }) : null, nota ? el("small", { text: nota }) : null]);
    }
    function parte(titulo, texto) { return el("div", { class: "fr-parte" }, [el("div", {}, [el("h2", { text: titulo }), el("p", { class: "op-muted fr-solo-dir", text: texto })])]); }
    function u0(n) { return usd(Math.round(n)); }
    function p1(n) { return n == null ? "—" : pct(Math.round(n * 10) / 10); }
    /* Tabla de 10 años: filas [rótulo, clave, tipo] (tipo 0 número, 1 plata, -1 plata que sale, 2 total), con columna de total. */
    function tabla10(filas, anios, sinTotal) {
        var a0 = +hoy().slice(0, 4); sinTotal = sinTotal || {};
        function celda(k, tipo, o) { var v = o[k]; if (v == null) return el("td", { text: "" }); if (tipo === 0) return el("td", { text: String(v) }); var n = tipo === -1 ? -v : v; return el("td", { class: n < 0 ? "fr-mal" : "", text: u0(n) }); }
        var tot = {}; filas.forEach(function (r) { if (!sinTotal[r[1]]) tot[r[1]] = anios.reduce(function (s, x) { return s + (Number(x[r[1]]) || 0); }, 0); });
        return el("div", { style: "overflow-x:auto;margin-top:14px" }, [el("table", { class: "fr-tabla fr-esc" }, [
            el("thead", {}, [el("tr", {}, [el("th", { text: "En " + codMon() })].concat(anios.map(function (x) { return el("th", { text: "Año " + x.anio + " · " + (a0 + x.anio) }); })).concat([el("th", { text: anios.length + " años" })]))]),
            el("tbody", {}, filas.map(function (r) {
                return el("tr", { class: r[2] === 2 ? "fr-tot" : "" }, [el("td", { text: r[0] })].concat(anios.map(function (x) { return celda(r[1], r[2], x); })).concat([sinTotal[r[1]] ? el("td", { text: "" }) : celda(r[1], r[2], tot)]));
            }))])]);
    }
    function caja() { return el("div", { style: "display:flex;flex-direction:column;gap:14px" }); }
    /* Lo que de verdad vende una sucursal por mes (promedio de los últimos 3 meses cerrados, del ERP), en USD. Se lee una vez. */
    function leerReal() {
        if (M.real != null) return Promise.resolve(M.real);
        var fin = mesAnt(hoy().slice(0, 7)), ini = mesAnt(mesAnt(fin));
        return (window.CM && CM.llamar ? CM.llamar("reporte_ventas", { desde: ini + "-01", hasta: finMes(fin), agrupar_por: "sucursal" }).then(resp) : Promise.reject()).then(function (r) {
            var l = (r.filas || []).filter(function (f) { return f.grupo && !/oficina|alto las palmas/i.test(f.grupo) && Number(f.total) > 0; });
            M.real = l.length ? l.reduce(function (a, f) { return a + Number(f.total); }, 0) / l.length / 3 / tcv() : 0; return M.real;
        }, function () { return 0; });
    }
    function infla() { return M.real > 0 && M.modelo.ingresos > M.real * 1.15; }
    /* Botón «Presentar al franquiciado»: deja solo los resultados, grandes y sin el menú. */
    function botonPresentar() {
        return el("div", { class: "op-acc fr-solo-dir" }, [el("button", { type: "button", class: "op-btn is-fuerte", text: "Presentar al franquiciado", onclick: function () { if (infla() && !window.confirm("Vas a mostrar ventas de " + usd(M.modelo.ingresos) + " por mes y el promedio real de las sucursales es " + usd(M.real) + ". ¿Presentar igual?")) return; document.body.classList.add("fr-presenta"); window.scrollTo(0, 0); } })]);
    }

    /* ===== Negocio del franquiciado: lo que ve el que quiere comprar (nada interno nuestro) ===== */
    function vistaNegocio() {
        var w = caja(), m = M.modelo, res = el("div");
        w.appendChild(parte("El negocio del franquiciado", "Lo que le mostramos al que quiere comprar: cuánto pone, cuánto le queda por mes, en cuánto recupera su plata y cómo le va en 10 años. No muestra nada interno nuestro (banco, nuestro margen del inmueble)."));
        w.appendChild(botonPresentar());
        var ojo = el("p", { class: "fr-aviso fr-solo-dir", style: "display:none" }); w.appendChild(ojo);
        function verReal() { ojo.style.display = infla() ? "" : "none"; if (infla()) { ojo.textContent = "Ojo: acá dice que una sede vende " + usd(m.ingresos) + " por mes. El promedio real de los últimos 3 meses es " + usd(M.real) + ". No lo muestres así: el que compra después lo puede reclamar. "; ojo.appendChild(el("a", { href: "plan-expansion.html" + (PY ? "?pais=paraguay" : "") + "#pl_numeros", text: "Corregirlo en Plan › Los números" })); } }
        leerReal().then(verReal);
        var inmChk = el("input", { type: "checkbox" }); inmChk.checked = !!m.inm_compra;
        var alqBox = el("div", { class: "fr-form", style: "grid-column:1/-1" });
        function pintarAlq() {
            alqBox.textContent = "";
            alqBox.appendChild(m.inm_compra ? campoM("inm_cobro", "Alquiler que le cobramos por mes", "USD", "", "100", "Lo ponemos nosotros. Reemplaza el alquiler que pagaría a un tercero.", calc)
                : campoM("inm_alquiler", "Alquiler que paga hoy por el local", "USD", "", "100", "Ya está dentro de sus costos operativos.", calc));
        }
        inmChk.addEventListener("change", function () { m.inm_compra = inmChk.checked; pintarAlq(); calc(); guardarModelo(); });
        pintarAlq();
        w.appendChild(el("section", { class: "op-card fr-solo-dir" }, [el("h2", { text: "Sus números" }),
            el("p", { class: "op-muted", text: "Escribí los valores en la moneda de arriba: se guardan solos y todo se recalcula al instante." }),
            el("div", { class: "fr-form" }, [
                campoM("ingresos", "Ingresos promedio por mes de una sede", "USD", "", "500", null, calc),
                campoM("inversion", "Inversión del franquiciado", "USD", "", "1000", "Local, equipamiento, obra y capital de trabajo (además de la cuota de entrada).", calc),
                campoM("costos", "Costos operativos por mes", "USD", "", "100", "Alquiler, sueldos, servicios, mantenimiento.", calc),
                campoM("admin_propia", "Administración propia por mes", "USD", "", "100", "Solo cuenta si NO toma el paquete administrativo.", calc),
                campoM("software", "Costo de software por mes", "USD", "", "50", "Monto fijo por mes, se suma a sus costos.", calc),
                crecM("crec_fq", "Crecimiento anual de sus ingresos", "Lo que nos paga sube con sus ingresos; sus costos quedan como hoy.", calc),
                el("label", { class: "op-campo fr-campo", style: "grid-column:1/-1;flex-direction:row;align-items:center;gap:8px" }, [inmChk, el("span", { class: "fr-lbl", text: "El inmueble lo compramos nosotros" })]),
                alqBox])]));
        function calc() {
            var f = F.franquiciado(m); res.textContent = ""; verReal();
            var pb = f.paybackMeses, u = f.anios[f.anios.length - 1];
            res.appendChild(el("div", { class: "fr-tars" }, [
                tarjeta("Payback: recupera su inversión en", pb ? pb + " meses" : "No recupera", pb ? "≈ " + String(Math.round(pb / 12 * 10) / 10).replace(".", ",") + " años · inversión total " + usd(f.inversionTotal) : "Con estos números pierde plata cada mes", "Cuota de entrada " + usd(m.cuota) + " + " + (m.kit > 0 && m.kit < m.inversion ? "kit de gimnasio " + usd(m.kit) + " + obra civil " + usd(m.inversion - m.kit) + " (depende del punto)" : "inversión " + usd(m.inversion)) + " · con sus ingresos creciendo " + pct(m.crec_fq) + " por año", pb ? (pb <= F.META ? "fuerte" : "fuerte is-warn") : "fuerte is-bad"),
                tarjeta("Le queda por mes (año 1)", usd(f.utilidadMes), usd(f.utilidadAnio) + " por año", null, f.utilidadMes > 0 ? "ok" : "bad"),
                tarjeta("Margen neto", p1(f.margen), "de lo que factura"),
                tarjeta("Retorno anual (ROI)", p1(f.roiAnual), "utilidad del año 1 / inversión total"),
                tarjeta("Ganancia neta en 10 años", u0(u.acumulado), "Lo que juntó menos lo que puso", null, u.acumulado >= 0 ? "ok" : "bad")
            ]));
            var filas = [["Ingresos brutos", f.ingresos], ["Paga a Calistenia Company (regalías, marketing" + (m.backoffice_on ? ", paquete administrativo" : "") + ")", -f.pagaCalistenia], ["Costos operativos" + (f.conLocal ? " (con el alquiler que le cobramos)" : ""), -(f.gastos - f.adminPropia)]];
            if (!m.backoffice_on) filas.push(["Administración propia", -f.adminPropia]);
            filas.push(["Le queda", f.utilidadMes]);
            res.appendChild(el("div", { class: "fr-dos" }, [
                el("div", {}, [el("h3", { class: "fr-h3", text: "Un mes típico (año 1)" }), el("table", { class: "fr-tabla" }, [el("tbody", {}, filas.map(function (x, n) { return el("tr", { class: n === filas.length - 1 ? "fr-tot" : "" }, [el("td", { text: x[0] }), el("td", { class: x[1] < 0 ? "fr-mal" : "", text: usd(x[1]) })]); }))])]),
                el("div", {}, [el("h3", { class: "fr-h3", text: "Punto de equilibrio" }), el("p", { style: "font-size:24px;font-weight:700;margin:4px 0", text: f.equilibrio == null ? "—" : usd(f.equilibrio) }), el("p", { class: "op-muted", text: "Ingresos por mes para no perder. Para recuperar todo en " + F.META / 12 + " años tiene que facturar " + usd(f.ingresosPara(F.META)) + " por mes (sin contar el crecimiento)." })])
            ]));
            res.appendChild(el("h3", { class: "fr-h3", style: "margin-top:16px", text: "Proyección financiera a 10 años" }));
            res.appendChild(tabla10([["Ingresos del año", "ingresos", 1], ["Paga a Calistenia Company", "paga", -1], ["Costos", "gastos", -1], ["LE QUEDA EN EL AÑO", "utilidad", 2], ["Acumulado (arranca debiendo la inversión)", "acumulado", 1]], f.anios, { acumulado: 1 }));
            res.appendChild(el("p", { class: "op-muted", text: "Sus ingresos crecen " + pct(m.crec_fq) + " por año; sus costos quedan como hoy. No incluye impuestos sobre su ganancia ni lo que valdría la sede si la revende. Es una proyección, no una promesa de ventas." }));
        }
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Payback, KPI y proyección del franquiciado" }), res]));
        calc();
        return w;
    }

    /* ===== Financiar al franquiciado: el camino de financiamiento, armado como presentación para él ===== */
    function vistaFinanciar() {
        var w = caja();
        w.appendChild(parte("Cómo financiar tu franquicia", "Las formas de juntar la inversión, el simulador para ver si la cuota cierra, la comparación de caminos y la carpeta que pide el banco. Es para mostrárselo al franquiciado: no tiene datos internos nuestros."));
        w.appendChild(botonPresentar());
        var cont = el("section", { class: "op-card" });
        w.appendChild(cont);
        if (!window.FINANC_UI) { cont.appendChild(el("p", { class: "op-muted", text: "No se pudo cargar el financiamiento. Recargá la página." })); return w; }
        FINANC_UI.montar(cont, { presentacion: true, modelo: M.modelo, moneda: { esLoc: esLoc, codMon: codMon, conv: conv, desconv: desconv }, guardar: function (c) { Object.assign(M.modelo, c); guardarModelo(); } });
        return w;
    }

    /* ===== Lo que nos paga: cuota de entrada, regalías, marketing y paquete administrativo ===== */
    function vistaPaga() {
        var w = caja(), m = M.modelo, res = el("div");
        w.appendChild(parte("Lo que paga a Calistenia Company", "Cuota de entrada, regalías, fee de marketing y paquete administrativo de una sede: nuestro resultado por mes y a 10 años."));
        var bo = el("input", { type: "checkbox" }); bo.checked = !!m.backoffice_on;
        bo.addEventListener("change", function () { m.backoffice_on = bo.checked; calc(); guardarModelo(); });
        var cBo = campoM("backoffice", "Paquete administrativo (opcional)", "", "% de los ingresos brutos", "0.1", null, calc);
        cBo.appendChild(el("span", { class: "fr-sw" }, [bo, " Activado"]));
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Modelo de franquicia" }),
            el("div", { class: "fr-form" }, [
                campoM("cuota", "Cuota de entrada", "USD", "", "500", "Una vez, al firmar.", calc),
                campoM("regalia", "Regalías", "", "% de los ingresos brutos", "0.1", null, calc),
                cBo,
                campoM("marketing", "Fee de marketing", "", "% de los ingresos brutos", "0.1", null, calc),
                crecM("crec_cc", "Crecimiento anual de los ingresos de la sede", "Lo que cobramos es un % de eso: sube igual.", calc)
            ])]));
        function calc() {
            var c = F.calcular(m); res.textContent = "";
            res.appendChild(el("div", { class: "fr-tars" }, [
                tarjeta("Total que paga el franquiciado por mes", usd(c.totalMes), usd(c.totalAnio) + " por año (12 meses)", "Regalías + fee de marketing" + (m.backoffice_on ? " + paquete administrativo" : "") + " · " + pct(c.pct) + " de los ingresos", "fuerte"),
                tarjeta("Regalías · " + pct(m.regalia), usd(c.regalia), "por mes · " + usd(c.regaliaAnio) + " por año"),
                tarjeta("Fee de marketing · " + pct(m.marketing), usd(c.marketing), "por mes · " + usd(c.marketingAnio) + " por año"),
                tarjeta("Paquete administrativo · " + (m.backoffice_on ? pct(m.backoffice) : "no activado"), m.backoffice_on ? usd(c.backoffice) : usd(0), m.backoffice_on ? "por mes · " + usd(c.backofficeAnio) + " por año" : "Activalo arriba si el franquiciado lo toma"),
                tarjeta("Una sede en 10 años", u0(c.total10), "Primer año " + usd(c.primerAnio) + " (cuota de entrada + 12 meses)", null, "ok")
            ]));
            res.appendChild(el("h3", { class: "fr-h3", style: "margin-top:16px", text: "Proyección financiera a 10 años (una sede)" }));
            res.appendChild(tabla10([["Ingresos de la sede", "ingresos", 1], ["Cuota de entrada", "cuota", 1], ["Regalías", "regalia", 1], ["Paquete administrativo", "backoffice", 1], ["Fee de marketing", "marketing", 1], ["NOS PAGA EN EL AÑO", "total", 2], ["Acumulado", "acumulado", 1]], c.anios, { acumulado: 1 }));
            res.appendChild(el("p", { class: "op-muted", text: "Calculado sobre ingresos de " + usd(c.ingresos) + " por mes de una sede (se cambian en «Negocio del franquiciado»), creciendo " + pct(m.crec_cc) + " por año. El fee de marketing es un fondo para publicidad de la red." }));
        }
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Resultado para Calistenia Company" }), res]));
        calc();
        return w;
    }

    /* ===== Inmueble: lo compramos nosotros y le cobramos el alquiler que fijamos ===== */
    function vistaInmueble() {
        var w = caja(), m = M.modelo, res = el("div");
        w.appendChild(parte("El inmueble lo compramos nosotros", "Calistenia Company compra el local y le cobra al franquiciado el alquiler que ponemos acá. El banco se paga con ese alquiler y el inmueble queda para nosotros."));
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Compra del inmueble" }),
            el("div", { class: "fr-form" }, [
                campoM("inm_precio", "Precio de compra (terreno + local)", "USD", "", "1000", null, calc),
                campoM("inm_obra", "Obra y adecuación a cargo nuestro", "USD", "", "1000", null, calc),
                campoM("inm_financiado", "Parte financiada con banco", "", "% de la inversión", "5", null, calc),
                campoM("inm_tasa", "Tasa del banco", "", "% anual", "0.25", null, calc),
                campoM("inm_plazo", "Plazo del préstamo", "", "años", "1", null, calc),
                campoM("inm_gastos", "Impuestos, seguro y mantenimiento del dueño", "", "% anual del inmueble", "0.1", null, calc)
            ]),
            el("h3", { class: "fr-h3", style: "margin-top:14px", text: "Alquiler al franquiciado" }),
            el("div", { class: "fr-form" }, [
                campoM("inm_cobro", "Alquiler que le cobramos por mes", "USD", "", "100", "Lo ponemos nosotros. Es el mismo que ve el franquiciado.", calc),
                crecM("crec_inm", "Aumento anual del alquiler", null, calc),
                campoM("inm_plusvalia", "Plusvalía del inmueble", "", "% anual", "0.5", null, calc),
                campoM("inm_contrato", "Duración del contrato de franquicia", "", "años", "1", null, calc)
            ])]));
        function calc() {
            var i = F.inmueble(m), ct = i.contrato, fq = i.franquiciado, u = i.anios[i.anios.length - 1]; res.textContent = "";
            res.appendChild(el("div", { class: "fr-tars" }, [
                tarjeta("Alquiler que cobramos por mes", usd(i.renta), "Sube " + pct(m.crec_inm) + " por año", "Es el " + p1(i.ocupacion) + " de lo que factura la sede", "fuerte"),
                tarjeta("Nos queda del inmueble por mes (año 1)", usd(i.flujoMes), "Alquiler " + usd(i.renta) + " − banco " + usd(i.cuotaBanco) + " − gastos " + usd(i.gastos), usd(i.flujoAnio) + " por año", i.flujoMes > 0 ? "ok" : "bad"),
                tarjeta("Cobertura del banco", i.cobertura == null ? "Sin deuda" : String(i.cobertura).replace(".", ",") + " veces", i.cobertura == null ? "Compra con capital propio" : "alquiler / cuota del banco", i.cobertura != null && i.cobertura < 1.25 ? "Ajustada: conviene 1,25 o más" : null, i.cobertura != null && i.cobertura < 1 ? "bad" : null),
                tarjeta("Retorno sobre nuestro capital", p1(i.retornoPropio), "Ponemos " + usd(i.propio) + " · el banco " + usd(i.prestamo), "Rendimiento del inmueble " + p1(i.rendimiento) + " anual"),
                tarjeta("Patrimonio en el año 10", u0(u.patrimonio), "Vale " + u0(u.valor) + " · se debe " + u0(u.deuda), "Caja acumulada (descontado nuestro capital): " + u0(u.acumulado), "ok")
            ]));
            var fa = [["Inversión total (compra + obra)", i.inversion], ["Préstamo del banco", i.prestamo], ["Capital propio", i.propio], ["Alquiler cobrado en " + ct.anios + " años", ct.rentaTotal], ["Pagado al banco", -ct.pagadoBanco], ["Impuestos, seguro y mantenimiento", -ct.gastosTotal], ["Valor del inmueble al final", ct.valorInmueble], ["Deuda que queda", -ct.saldoDeuda], ["Ganancia total del inmueble", ct.ganancia]];
            var ff = [["Alquiler que paga hoy a un tercero", fq.alquilerHoy], ["Alquiler que nos paga", fq.renta], ["Diferencia por mes", fq.diferencia], ["Le quedaba por mes", fq.utilidadAntes], ["Le queda por mes", fq.utilidadMes]];
            function tabla(filas) { return el("table", { class: "fr-tabla" }, [el("tbody", {}, filas.map(function (x, n) { return el("tr", { class: n === filas.length - 1 ? "fr-tot" : "" }, [el("td", { text: x[0] }), el("td", { class: x[1] < 0 ? "fr-mal" : "", text: usd(x[1]) })]); }))]); }
            res.appendChild(el("div", { class: "fr-dos" }, [
                el("div", {}, [el("h3", { class: "fr-h3", text: "Calistenia Company como dueña · contrato de " + ct.anios + " años" }), tabla(fa)]),
                el("div", {}, [el("h3", { class: "fr-h3", text: "Cómo le cambia al franquiciado (interno)" }), tabla(ff),
                    el("p", { class: "op-muted", text: "Payback: " + (fq.paybackMeses ? fq.paybackMeses + " meses" : "no recupera") + (fq.paybackAntes ? " (alquilando a un tercero: " + fq.paybackAntes + " meses)" : "") + "." })])
            ]));
            res.appendChild(el("h3", { class: "fr-h3", style: "margin-top:16px", text: "Proyección financiera a 10 años (un inmueble)" }));
            res.appendChild(tabla10([["Alquiler cobrado", "renta", 1], ["Cuotas al banco", "banco", -1], ["Impuestos, seguro y mantenimiento", "gastos", -1], ["NOS QUEDA EN EL AÑO", "flujo", 2], ["Caja acumulada (descontado nuestro capital)", "acumulado", 1], ["Valor del inmueble", "valor", 1], ["Deuda con el banco", "deuda", -1], ["Patrimonio en el inmueble", "patrimonio", 1]], i.anios, { acumulado: 1, valor: 1, deuda: 1, patrimonio: 1 }));
            var av = [];
            if (i.flujoMes < 0) av.push("Con este alquiler no se cubren banco y gastos: faltan " + usd(-i.flujoMes) + " por mes.");
            if (i.ocupacion != null && i.ocupacion > 15) av.push("El alquiler pasa el 15 % de los ingresos del franquiciado: es pesado para un gimnasio.");
            if (fq.utilidadMes <= 0) av.push("Con este alquiler el franquiciado no gana: nadie firma así.");
            av.forEach(function (t) { res.appendChild(el("p", { class: "fr-aviso", text: "⚠ " + t })); });
        }
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Resultado del inmueble" }), res]));
        calc();
        return w;
    }

    /* ===== Proyección de la red: todas las franquicias juntas, 10 años ===== */
    function vistaRed() {
        var w = caja(), m = M.modelo, res = el("div"), a0 = +hoy().slice(0, 4), aps = [];
        w.appendChild(parte("Red con inmuebles propios · 10 años", "Sirve para ver qué pasa si además compramos los locales. La proyección que vale, con las ventas reales y nuestros gastos, es «Vender franquicias nuevas»."));
        for (var y = 1; y <= F.ANIOS; y++) aps.push(campoM("proy_a" + y, "Aperturas " + (a0 + y), "", "sedes", "1", null, calc));
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Plan de la red" }),
            el("div", { class: "fr-form" }, [
                campoM("proy_hoy", "Franquicias que ya operan hoy", "", "sedes", "1", "Pagan regalías todo el año; sin local nuestro.", calc),
                campoM("proy_inm", "Sedes nuevas con local nuestro", "", "% de las aperturas", "5", "Las demás alquilan a un tercero: solo regalías.", calc),
                campoM("proy_costo", "Nuestro costo por sede por mes", "USD", "", "50", "Soporte, sistema y administración de la red.", calc),
                crecM("proy_crec", "Crecimiento anual de los ingresos por sede", "Es la misma que usa «Vender una sede» si no se cambia allá.", calc)
            ].concat(aps))]));
        function calc() {
            var p = F.proyeccion(m), u = p.anios[p.anios.length - 1], N = p.anios.length; res.textContent = "";
            res.appendChild(el("div", { class: "fr-tars" }, [
                tarjeta("Caja acumulada en " + N + " años", u0(p.acumulado), "Lo que queda después de pagar banco, gastos, nuestro costo y el capital de las compras", "Resultado de los " + N + " años antes de comprar locales: " + u0(p.total.resultado), "fuerte" + (p.acumulado < 0 ? " is-bad" : "")),
                tarjeta("Sedes en " + (a0 + N), String(p.sedes), p.conLocal + " con local nuestro"),
                tarjeta("Ingresos del año " + (a0 + N), u0(u.ingresos), "Resultado del año " + u0(u.resultado)),
                tarjeta("Capital propio a poner", u0(p.total.capital), "Para comprar " + p.conLocal + " locales · " + u0(p.supuestos.propio) + " cada uno", p.cajaNecesaria > 0 ? "Caja que hay que tener en el peor momento: " + u0(p.cajaNecesaria) : "La red lo paga con su propia caja"),
                tarjeta("Patrimonio en inmuebles en " + (a0 + N), u0(p.patrimonio), "Valen " + u0(p.valor) + " · se debe " + u0(p.deuda), null, "ok")
            ]));
            var filas = [["Aperturas del año", "aperturas", 0], ["Sedes operando al cierre", "sedes", 0], ["Con local nuestro", "conLocal", 0], ["Ingresos por sede por mes", "ingresosSede", 1], ["Ventas de toda la red", "ventas", 1],
                ["Cuotas de entrada", "cuotas", 1], ["Regalías", "regalia", 1], ["Paquete administrativo", "backoffice", 1], ["Fee de marketing", "marketing", 1], ["Alquiler de los locales", "renta", 1], ["INGRESOS DEL AÑO", "ingresos", 2],
                ["Cuotas al banco", "banco", -1], ["Impuestos, seguro y mantenimiento", "gastos", -1], ["Nuestro costo de atender la red", "costo", -1], ["RESULTADO DEL AÑO", "resultado", 2],
                ["Capital propio en compras de locales", "capital", -1], ["CAJA DEL AÑO", "flujo", 2], ["Caja acumulada", "acumulado", 1], ["Valor de los inmuebles", "valor", 1], ["Deuda con el banco", "deuda", -1], ["Patrimonio en inmuebles", "patrimonio", 1]];
            res.appendChild(tabla10(filas, p.anios, { sedes: 1, conLocal: 1, ingresosSede: 1, acumulado: 1, valor: 1, deuda: 1, patrimonio: 1 }));
            res.appendChild(el("p", { class: "op-muted", text: "Supuestos: las sedes que abren en un año trabajan medio año ese año; los locales se compran al abrir, con el préstamo y el alquiler del módulo «Inmueble» (que sube " + pct(m.crec_inm) + " por año); los ingresos por sede crecen " + pct(m.proy_crec) + " por año; todas las sedes nuevas toman " + (m.backoffice_on ? "el paquete administrativo" : "solo regalías y marketing") + ". El fee de marketing figura como ingreso, pero es un fondo para publicidad de la red. No incluye impuestos sobre la ganancia. Es una proyección: no son datos reales de ventas." }));
            if (u.resultado < 0) res.appendChild(el("p", { class: "fr-aviso", text: "⚠ En " + (a0 + N) + " el resultado del año sigue negativo: con estos números la red no se paga sola." }));
        }
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Proyección año por año" }), res]));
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
        function c(k, label, attrs) { var x = el("input", Object.assign({ type: "text", maxlength: "120" }, attrs || {})); x.value = f[k] != null ? (Array.isArray(f[k]) ? f[k].join(", ") : String(f[k])) : ""; if (k === "cuota_pagada" && f[k] != null) x.value = enCampo(f[k]); i[k] = x; return el("label", { class: "op-campo" }, [label, x]); }
        var bo = el("input", { type: "checkbox" }); bo.checked = !!f.backoffice;
        var est = el("select", {}, ["Firmada", "En obra", "Abierta", "Cerrada"].map(function (t) { return el("option", { value: t, text: t }); })); est.value = f.estado || "Firmada";
        var g = el("button", { type: "button", class: "op-btn is-fuerte", text: f.id ? "Guardar cambios" : "Agregar franquicia", onclick: function () {
            var nom = i.nombre.value.trim(); if (nom.length < 3) { msg("Escribí el nombre de la franquicia.", "warn"); return; }
            var doc = { nombre: nom, contacto: i.contacto.value.trim(), ciudad: i.ciudad.value.trim(), firma: i.firma.value || "", cuota_pagada: Math.round(desconv(Number(i.cuota_pagada.value) || 0) * 100) / 100, backoffice: bo.checked, estado: est.value,
                uids: i.uids.value.split(/[,;\s]+/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 10), fecha_mod: new Date().toISOString(), por: M.nombre };
            g.disabled = true;
            (f.id ? col("fr_franquicia").doc(f.id).set(doc) : col("fr_franquicia").add(doc)).then(function () { M.editar = null; msg("Guardado.", "ok"); return cargar(); }).then(pintar, function (e) { msg(errTxt(e), "bad"); g.disabled = false; });
        } });
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: f.id ? "Editar " + f.nombre : "Nueva franquicia" }), el("div", { class: "fr-form" }, [
            c("nombre", "Nombre de la franquicia"), c("contacto", "Contacto (teléfono o correo)"), c("ciudad", "Ciudad"),
            c("firma", "Fecha de firma", { type: "date" }), c("cuota_pagada", "Cuota pagada (" + codMon() + ")", { type: "number", min: "0", step: esLoc() ? String(Math.round(100 * tcv())) : "100" }),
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
            el("p", { class: "op-muted", text: "Escribí los ingresos brutos del mes de cada franquicia, en " + (esLoc() ? LOC === "Gs" ? "guaraníes" : "bolivianos" : "USD") + ". Se cobra el " + pct(mo.regalia) + " de regalías, el " + pct(mo.marketing) + " de fee de marketing y el " + pct(mo.backoffice) + " a las que tienen el paquete administrativo (los porcentajes salen de la pestaña Modelo)." })]);
        if (!M.franq.length) { sec.appendChild(el("p", { class: "op-vacio", text: "Primero cargá las franquicias." })); w.appendChild(sec); return w; }
        var filas = [], tot = { ing: 0, reg: 0, bo: 0, total: 0 };
        var cuerpo = el("tbody");
        function fila(f) {
            var guardada = M.liq.filter(function (l) { return l.franquicia === f.id && l.mes === M.mes; })[0];
            var inp = el("input", { type: "number", min: "0", step: esLoc() ? String(Math.round(100 * tcv())) : "100", value: guardada ? enCampo(guardada.ingresos) : "" });
            var tdReg = el("td"), tdMk = el("td"), tdBo = el("td"), tdTot = el("td");
            function calc() { var l = F.liquidacion(desconv(Number(inp.value) || 0), f.backoffice, mo); tdReg.textContent = plata(l.regalia); tdMk.textContent = plata(l.marketing); tdBo.textContent = f.backoffice ? plata(l.backoffice) : "—"; tdTot.textContent = plata(l.total); return l; }
            inp.addEventListener("input", calc); calc();
            var pag = el("input", { type: "checkbox" }); pag.checked = !!(guardada && guardada.pagado);
            filas.push({ f: f, inp: inp, pag: pag, calc: calc });
            return el("tr", {}, [el("td", {}, [el("b", { text: f.nombre }), el("br"), el("small", { class: "op-muted", text: guardada ? "guardada" : "" })]), el("td", {}, [inp]), tdReg, tdMk, tdBo, tdTot, el("td", {}, [pag])]);
        }
        M.franq.filter(function (f) { return f.estado !== "Cerrada"; }).forEach(function (f) { cuerpo.appendChild(fila(f)); });
        sec.appendChild(el("div", { style: "overflow-x:auto" }, [el("table", { class: "fr-tabla" }, [el("thead", {}, [el("tr", {}, ["Franquicia", "Ingresos brutos (" + codMon() + ")", "Regalías " + pct(mo.regalia), "Marketing " + pct(mo.marketing), "Paquete adm. " + pct(mo.backoffice), "A cobrar", "Pagado"].map(function (t) { return el("th", { text: t }); }))]), cuerpo])]));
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

    /* ---------- Escenario: vender una sede propia como franquicia ----------
       Arriba el consolidado de la empresa a 12 meses (hoy contra «con la venta»); abajo los préstamos de la planilla
       «Crowdfunding» de Puntos de equilibrio: se marca cuáles se pagan con la venta y el proyectado cambia solo.
       Lo que se elige queda guardado en (py_)fr_franquicia/_escenario. Montos en la moneda del país. */
    var MON = PY ? "Gs" : "Bs", E = { estado: "", sedes: [], pl: null, prest: [], tcPlanilla: null, avisos: [], cfg: {} }, escT = null;
    function local(n) { return usd(n); }
    /* Todo el escenario se calcula en USD (lo que guardamos); acá se muestra en la moneda elegida. */
    function aUSD(l, v) { return l.moneda === "USD" ? v : v / tcv(); }
    function prestUSD() { return E.prest.map(function (l) { var f = function (v) { return aUSD(l, v); }, cu = {}; Object.keys(l.cuotas || {}).forEach(function (k) { cu[k] = f(l.cuotas[k]); }); return Object.assign({}, l, { moneda: "USD", saldo: f(l.saldo), atrasos: f(l.atrasos), cuotas: cu }); }); }
    /* Datos guardados antes (en moneda local): se pasan a USD una sola vez. */
    function migrarEscenario() {
        if (E.cfg.v === 2) return;
        var t = tcv(), K = ["ingSede", "cosSede", "otrosSede", "ingFranq", "cosFranq", "ingEmp", "cosEmp"];
        K.forEach(function (k) { if (E.cfg[k] != null && E.cfg[k] !== "" && isFinite(Number(E.cfg[k]))) E.cfg[k] = Number(E.cfg[k]) / t; });
        if (E.cfg.porSede) Object.keys(E.cfg.porSede).forEach(function (sd) { var o = E.cfg.porSede[sd] || {}; K.forEach(function (k) { if (o[k] != null && isFinite(Number(o[k]))) o[k] = Number(o[k]) / t; }); });
        E.cfg.v = 2; guardarEscenario();
    }
    function resp(r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } r = r || {}; return r.result && !r.filas ? r.result : r; }
    function leerHoja(P, g) { var r = F.prestamos(g); if (!r.lista.length) r.inv = P.inversionistas(g); return r; }
    function cargarEscenario() {
        E.estado = "cargando"; E.avisos = [];
        var h = hoy().slice(0, 7), fin = mesAnt(h), ini = mesAnt(mesAnt(fin));
        var ventas = (window.CM && CM.llamar ? CM.llamar("reporte_ventas", { desde: ini + "-01", hasta: finMes(fin), agrupar_por: "sucursal" }).then(resp) : Promise.reject()).then(function (r) {
            E.sedes = (r.filas || []).filter(function (f) { return f.grupo && !/oficina|alto las palmas/i.test(f.grupo) && Number(f.total) > 0; }).map(function (f) { return { clave: norm(f.grupo), nombre: String(f.grupo).trim(), ingresos: Math.round(Number(f.total) / 3) }; }).sort(function (a, b) { return a.nombre.localeCompare(b.nombre); });
            if (!E.sedes.length) E.avisos.push("El ERP no devolvió ventas por sede: cargá los ingresos a mano.");
        }, function () { E.sedes = []; E.avisos.push("No se pudieron leer las ventas por sede del ERP: cargá los ingresos a mano."); });
        var costos = col("sede_costo").doc("planilla").get().then(function (d) { E.pl = d.exists ? d.data() : null; if (!E.pl) E.avisos.push("Todavía no hay costos por sede leídos: abrí una vez el Tablero de sedes, o cargá los costos a mano."); }, function () { E.pl = null; });
        var prest = col("pe_config").doc("archivos").get().then(function (d) {
            var P = window.PUNTOS, l = P ? P.enlaces((d.exists && d.data().crowdfunding) || "") : [];
            if (!l.length) { E.avisos.push("Falta enlazar la planilla «Crowdfunding» en Puntos de equilibrio: sin ella no hay préstamos para elegir."); return; }
            return Promise.all(l.map(function (u) { return fetch(P.urlCsv(u) + "&_=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) { return /^\s*<(!doctype|html)/i.test(t) ? { lista: [], tc: null } : leerHoja(P, P.csv(t)); }, function () { return { lista: [], tc: null }; }); })).then(function (rs) {
                E.prest = []; E.tcPlanilla = null; E.soloInteres = false; var vistos = {};
                rs.forEach(function (r) { if (r.tc && !E.tcPlanilla) E.tcPlanilla = r.tc; r.lista.forEach(function (x) { if (!vistos[x.id]) { vistos[x.id] = 1; E.prest.push(x); } }); });
                /* la planilla de inversionistas (nombre, invertido, interés anual), la misma lista que muestra Puntos de equilibrio */
                if (!E.prest.length) { E.prest = P.cuotasInteres(P.unirInversionistas(rs.map(function (r) { return r.inv || []; })), hoy().slice(0, 7), 24); E.soloInteres = E.prest.length > 0; }
                if (!E.prest.length) E.avisos.push("Leí la planilla «Crowdfunding» pero no encontré la lista de préstamos (una fila por préstamo, con el nombre, lo invertido y el interés anual). Tiene que estar compartida como «Cualquier persona con el enlace · Lector».");
            });
        }, function () { E.avisos.push("No se pudo leer el enlace de la planilla «Crowdfunding»."); });
        var cfg = col("fr_franquicia").doc("_escenario").get().then(function (d) { E.cfg = d.exists ? d.data() : {}; }, function () { E.cfg = {}; });
        /* un solo precio de venta: el de «Migración a franquicia» */
        var pv = col("pe_config").doc("proyectado").get().then(function (d) { E.precio = Number(((d.exists && d.data().migracion) || {}).precio_usd) || 0; }, function () { E.precio = 0; });
        return Promise.all([ventas, costos, prest, cfg, pv]).then(function () { migrarEscenario(); E.estado = "listo"; });
    }
    function guardarEscenario() {
        clearTimeout(escT);
        escT = setTimeout(function () { col("fr_franquicia").doc("_escenario").set(Object.assign({}, E.cfg, { uids: [], fecha_mod: new Date().toISOString(), por: M.nombre })).then(function () { msg("Escenario guardado.", "ok"); }, function (e) { msg(errTxt(e), "bad"); }); }, 700);
    }
    function vistaEscenario() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" });
        if (E.estado !== "listo") {
            w.appendChild(el("section", { class: "op-card" }, [el("p", { class: "op-muted", text: "Leyendo ventas por sede, costos y préstamos…" })]));
            if (E.estado !== "cargando") cargarEscenario().then(function () { if (M.vista === "esc") pintar(); });
            return w;
        }
        var c = E.cfg, m = M.modelo, plS = (E.pl && E.pl.sedes) || {};
        if (!c.sede || !E.sedes.some(function (x) { return x.clave === c.sede; })) c.sede = E.sedes.length ? E.sedes[0].clave : (c.sede || "");
        var sd = E.sedes.filter(function (x) { return x.clave === c.sede; })[0] || { clave: c.sede, nombre: "la sede", ingresos: 0 };
        /* lo automático (ERP y planilla) y lo que Dirección escribió encima */
        var TCs = tcv(), auto = { ingSede: sd.ingresos / TCs, cosSede: ((plS[sd.clave] && plS[sd.clave].directo) || 0) / TCs, otrosSede: 0, ingEmp: E.sedes.reduce(function (a, x) { return a + x.ingresos; }, 0) / TCs, cosEmp: ((E.pl && E.pl.total) || 0) / TCs,
            precio: E.precio || 0, cuota: m.cuota, regalia: m.regalia, fee: m.backoffice };
        auto.ingFranq = null; auto.cosFranq = null; auto.descuento = 12; auto.anios = F.ANIOS; auto.crec = m.proy_crec;
        var porSede = (c.porSede && c.porSede[sd.clave]) || {};
        var deriv = function (k) { return k === "ingFranq" ? val("ingSede") : k === "cosFranq" ? val("cosSede") + val("otrosSede") : auto[k]; };
        var val = function (k) { var o = k === "ingSede" || k === "cosSede" || k === "otrosSede" || k === "ingFranq" || k === "cosFranq" ? porSede[k] : c[k]; return o != null && o !== "" && isFinite(Number(o)) && !((k === "ingEmp" || k === "cosEmp") && Number(o) === 0 && auto[k] > 0) ? Number(o) : deriv(k); };   // la empresa entera no puede vender ni gastar 0: vale lo automático
        var conFee = c.conFee == null ? !!m.backoffice_on : !!c.conFee, tc = 1, pagar = c.pagar || {};
        var R = F.escenario({ inicio: (function () { var h = hoy().slice(0, 7), y = +h.slice(0, 4), mm = +h.slice(5, 7) + 1; if (mm > 12) { mm = 1; y++; } return y + "-" + String(mm).padStart(2, "0"); })(), n: 12, tc: tc,
            empresa: { ingresos: val("ingEmp"), costos: val("cosEmp") }, sede: { ingresos: val("ingSede"), costos: val("cosSede") + val("otrosSede") },
            franquicia: { ingresos: val("ingFranq"), regalia: val("regalia"), fee: val("fee"), conFee: conFee }, entra: (val("precio") + val("cuota")) * tc, prestamos: prestUSD(), pagar: pagar });
        var cambiar = function () { guardarEscenario(); pintar(); };
        var campo = function (k, rotulo, unidad, ayuda, deSede) {
            var dinero = unidad === MON || unidad === "USD", guardado = deSede ? porSede[k] : c[k], a = deriv(k); if ((k === "ingEmp" || k === "cosEmp") && Number(guardado) === 0) guardado = null;
            var vis = function (x) { return dinero && x != null && x !== "" && isFinite(Number(x)) ? String(Math.round(conv(Number(x)) * 100) / 100) : (x == null ? "" : String(x)); };
            var i = el("input", { type: "number", min: "0", step: "any", inputmode: "decimal", value: vis(guardado), placeholder: a ? vis(a) : "0", "aria-label": rotulo });
            i.onchange = function () {
                var v = i.value.trim() === "" ? null : Math.max(0, Number(i.value) || 0); if (v != null && dinero) v = desconv(v);
                if (deSede) { c.porSede = c.porSede || {}; c.porSede[sd.clave] = c.porSede[sd.clave] || {}; if (v == null) delete c.porSede[sd.clave][k]; else c.porSede[sd.clave][k] = v; } else if (v == null) delete c[k]; else c[k] = v;
                cambiar();
            };
            return el("label", { class: "op-campo fr-campo" }, [el("span", { class: "fr-lbl", text: rotulo }), el("div", { class: "fr-in" }, [i, el("span", { text: dinero ? codMon() : unidad })]), el("small", { class: "op-muted", text: ayuda + (guardado != null && guardado !== "" ? " Escrito a mano; borralo para volver al automático." : "") })]);
        };
        /* 1. qué se vende y en qué condiciones */
        var sel = el("select", { "aria-label": "Sede que se vende" }, E.sedes.map(function (x) { return el("option", { value: x.clave, text: x.nombre, selected: x.clave === c.sede }); }));
        sel.onchange = function () { c.sede = sel.value; cambiar(); };
        var chk = el("input", { type: "checkbox", checked: conFee }); chk.onchange = function () { c.conFee = chk.checked; cambiar(); };
        var s1 = el("section", { class: "op-card" }, [el("h2", { text: "1. Qué sede se vende y en qué condiciones" }),
            el("p", { class: "op-muted", text: "Elegí la sede. Los números salen solos (ventas del ERP: promedio de los últimos 3 meses; costos: planilla de punto de equilibrio) y podés escribir encima cualquiera. La regalía y el fee de administración arrancan con los del «Modelo» y los podés cambiar acá para este escenario." })]);
        E.avisos.forEach(function (a) { s1.appendChild(el("p", { class: "fr-aviso", text: a })); });
        s1.appendChild(el("div", { class: "fr-form", style: "margin-top:10px" }, [
            E.sedes.length ? el("label", { class: "op-campo fr-campo" }, [el("span", { class: "fr-lbl", text: "Sede que se vende" }), sel, el("small", { class: "op-muted", text: "Pasa a ser franquicia: deja de ser ingreso propio." })]) : null,
            campo("ingSede", "Ingresos de la sede por mes", MON, "Lo que hoy vende la sede y se deja de cobrar.", true),
            campo("cosSede", "Costos propios de la sede por mes", MON, "Alquiler, agua, luz, internet: pasan al franquiciado.", true),
            campo("otrosSede", "Otros costos que se van con la sede", MON, "Sueldos de sus entrenadores, ATC y limpieza, si los toma el franquiciado.", true),
            campo("ingFranq", "Ingresos esperados de la franquicia", MON, "Sobre esto se cobra la regalía. Si no escribís nada, lo mismo que vende hoy.", true),
            campo("regalia", "Regalía (royalty)", "% de los ingresos", "Lo que paga la franquicia cada mes sobre sus ingresos. Por defecto, la del modelo: " + pct(m.regalia) + "."),
            campo("fee", "Fee de administración", "% de los ingresos", "Se cobra solo si la franquicia lo toma (casilla de abajo). Por defecto, el del modelo: " + pct(m.backoffice) + "."),
            campo("precio", "Precio de venta de la sede", "USD", "Lo que paga el comprador por la sede armada. Por defecto, el de «Migración a franquicia»."),
            campo("cuota", "Cuota de entrada de la franquicia", "USD", "Se suma al precio. Por defecto, la del modelo."),
            campo("ingEmp", "Ingresos de toda la empresa por mes", MON, "Suma de todas las sedes."),
            campo("cosEmp", "Costos de toda la empresa por mes", MON, "Total de la planilla de punto de equilibrio, sin préstamos."),
            el("label", { class: "fr-sw is-todo" }, [chk, " La franquicia toma el fee de administración (la administramos nosotros)"])]));
        w.appendChild(s1);
        /* 2. resumen */
        var tono = function (n) { return n > 0 ? "ok" : n < 0 ? "bad" : ""; };
        var s2 = el("section", { class: "op-card" }, [el("h2", { text: "2. Cómo queda la empresa en 12 meses" }), el("div", { class: "fr-tars" }, [
            el("div", { class: "fr-tar is-fuerte is-" + (tono(R.diferencia12) || "warn") }, [el("span", { text: "Diferencia en 12 meses por vender " + sd.nombre }), el("b", { text: local(R.diferencia12) }), el("p", { text: "Resultado hoy: " + local(R.total.hoy.resultado) + " · Con la venta: " + local(R.total.venta.resultado) + ". No incluye lo que entra por la venta." })]),
            el("div", { class: "fr-tar" }, [el("span", { text: "La sede dejaba por mes" }), el("b", { text: local(R.sedeDejaba) }), el("small", { text: "Ingresos menos sus costos" })]),
            el("div", { class: "fr-tar" }, [el("span", { text: "Como franquicia deja por mes" }), el("b", { text: local(R.franquiciaDeja) }), el("small", { text: "Regalía " + pct(val("regalia")) + ": " + local(R.regaliaMes) + (conFee ? " + fee " + pct(val("fee")) + ": " + local(R.feeMes) : " · sin fee de administración") })]),
            el("div", { class: "fr-tar" }, [el("span", { text: "Entra por la venta" }), el("b", { text: local(R.entra) }), el("small", { text: "Precio de la sede más cuota de entrada" })]),
            el("div", { class: "fr-tar is-" + tono(R.sobra) }, [el("span", { text: R.sobra < 0 ? "Falta para pagar lo marcado" : "Sobra después de pagar préstamos" }), el("b", { text: local(Math.abs(R.sobra)) }), el("small", { text: "Préstamos marcados: " + local(R.pagoPrestamos) })]),
            el("div", { class: "fr-tar" }, [el("span", { text: "Deuda hoy" }), el("b", { text: local(R.deudaAntes) }), el("small", { text: (E.soloInteres ? "Capital invertido" : "Capital más atrasos") + (E.prest.some(function (l) { return l.moneda === "USD"; }) ? ", dólar a " + tcv() : "") })]),
            el("div", { class: "fr-tar is-ok" }, [el("span", { text: "Deuda después" }), el("b", { text: local(R.deudaDespues) }), el("small", { text: "Cuotas que dejan de salir en 12 meses: " + local(R.cuotasQueSeVan) })]),
            el("div", { class: "fr-tar is-" + tono(R.acumuladoHoy) }, [el("span", { text: "Caja acumulada a 12 meses, hoy" }), el("b", { text: local(R.acumuladoHoy) }), el("small", { text: "Sin vender nada" })]),
            el("div", { class: "fr-tar is-" + tono(R.cajaFinal) }, [el("span", { text: "Caja acumulada a 12 meses, con la venta" }), el("b", { text: local(R.cajaFinal) }), el("small", { text: "Arranca con lo que sobra de la venta" })])])]);
        w.appendChild(s2);
        /* 3. consolidado mes a mes */
        var MC = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"], cabM = R.meses.map(function (x) { return MC[+x.slice(5) - 1] + " " + x.slice(2, 4); });
        var fila = function (rot, f, tot, cls) { return el("tr", { class: cls || "" }, [el("td", { text: rot })].concat(R.filas.map(function (x) { var v = f(x); return el("td", { class: cls && v < 0 ? "fr-mal" : "", text: local(v).replace(codMon() + " ", "") }); })).concat([el("td", { text: tot == null ? "" : local(tot).replace(codMon() + " ", "") })])); };
        var sep = function (t) { return el("tr", {}, [el("th", { colspan: String(R.meses.length + 2), style: "text-align:left;color:var(--kt-FFFFFF);padding-top:14px", text: t })]); };
        var s3 = el("section", { class: "op-card" }, [el("h2", { text: "3. Consolidado mes a mes (" + codMon() + ")" }), el("div", { style: "overflow-x:auto" }, [el("table", { class: "fr-tabla fr-esc" }, [
            el("thead", {}, [el("tr", {}, [el("th", { text: "" })].concat(cabM.map(function (t) { return el("th", { text: t }); })).concat([el("th", { text: "12 meses" })]))]),
            el("tbody", {}, [sep("Hoy, sin vender"),
                fila("Ingresos", function (x) { return x.hoy.ingresos; }, R.total.hoy.ingresos), fila("Costos", function (x) { return -x.hoy.costos; }, -R.total.hoy.costos), fila("Préstamos (cuotas)", function (x) { return -x.hoy.prestamos; }, -R.total.hoy.prestamos),
                fila("Resultado", function (x) { return x.hoy.resultado; }, R.total.hoy.resultado, "fr-tot"),
                sep("Con " + sd.nombre + " vendida como franquicia"),
                fila("Ingresos (sin la sede)", function (x) { return x.venta.ingresos; }, R.total.venta.ingresos), fila("Regalía", function (x) { return x.venta.regalia; }, R.total.venta.regalia),
                conFee ? fila("Fee de administración", function (x) { return x.venta.fee; }, R.total.venta.fee) : null,
                fila("Costos (sin la sede)", function (x) { return -x.venta.costos; }, -R.total.venta.costos), fila("Préstamos que quedan", function (x) { return -x.venta.prestamos; }, -R.total.venta.prestamos),
                fila("Resultado", function (x) { return x.venta.resultado; }, R.total.venta.resultado, "fr-tot"),
                fila("Diferencia contra hoy", function (x) { return x.diferencia; }, R.diferencia12, "fr-tot"),
                fila("Caja acumulada (con lo que sobra de la venta)", function (x) { return x.venta.acumulado; }, null, "fr-tot")])])]),
            el("p", { class: "op-muted", text: "Ingresos y costos se repiten cada mes con el promedio de hoy; " + (E.soloInteres ? "de los préstamos va el interés de cada mes (capital × tasa anual ÷ 12; sin los préstamos que no tienen ningún pago anotado): la planilla no dice cuándo se devuelve el capital." : "las cuotas de préstamos son las de cada mes en la planilla (incluye devoluciones de capital). Los atrasos no entran mes a mes: están en «Deuda hoy» y se pagan si marcás el préstamo.") })]);
        w.appendChild(s3);
        /* 4. préstamos */
        var s4 = el("section", { class: "op-card" }, [el("h2", { text: "4. Préstamos: cuáles se pagan con la venta" }),
            el("p", { class: "op-muted", text: "Salen de la planilla «Crowdfunding» de Puntos de equilibrio. Marcá los que se pagan: se descuenta " + (E.soloInteres ? "su capital de lo que entra y su interés sale del proyectado. El total da igual que el «Total invertido» de ahí." : "capital más atrasos de lo que entra y sus cuotas salen del proyectado.") })]);
        if (R.prestamos.length) {
            var grupos = [], gi = {}; R.prestamos.forEach(function (l) { var g = l.grupo || "Préstamos"; if (gi[g] == null) { gi[g] = grupos.length; grupos.push({ g: g, l: [] }); } grupos[gi[g]].l.push(l); });
            var cuerpo = [];
            grupos.forEach(function (G) {
                var todos = G.l.every(function (l) { return l.paga; }), cg = el("input", { type: "checkbox", checked: todos, "aria-label": "Marcar todo " + G.g });
                cg.onchange = function () { c.pagar = c.pagar || {}; G.l.forEach(function (l) { if (cg.checked) c.pagar[l.id] = true; else delete c.pagar[l.id]; }); cambiar(); };
                cuerpo.push(el("tr", {}, [el("th", { colspan: "8", style: "text-align:left;color:var(--kt-FFFFFF);padding-top:14px" }, [el("label", { class: "fr-sw" }, [cg, " " + G.g + " · " + G.l.length])])]));
                G.l.forEach(function (l) {
                    var ck = el("input", { type: "checkbox", checked: l.paga, "aria-label": "Pagar " + l.acreedor });
                    ck.onchange = function () { c.pagar = c.pagar || {}; if (ck.checked) c.pagar[l.id] = true; else delete c.pagar[l.id]; cambiar(); };
                    var f = function (v) { return v ? usd(v) : "—"; };
                    cuerpo.push(el("tr", { class: l.paga ? "fr-pagado" : "" }, [el("td", {}, [el("label", { class: "fr-sw" }, [ck, " " + l.acreedor])]), el("td", { text: f(l.saldo) }), el("td", { class: l.atrasos ? "fr-mal" : "", text: f(l.atrasos) }), el("td", { text: l.tasa != null ? pct(l.tasa) : "—" }), el("td", { text: l.frecuencia || "—" }), el("td", { text: f(l.cuotas12) }), el("td", { text: local(l.deuda) }), el("td", { text: l.paga ? "Se paga" : "Queda" })]));
                });
            });
            cuerpo.push(el("tr", { class: "fr-tot" }, [el("td", { text: "Deuda hoy" }), el("td", { text: "" }), el("td", { text: "" }), el("td", { text: "" }), el("td", { text: "" }), el("td", { text: "" }), el("td", { text: local(R.deudaAntes) }), el("td", { text: "" })]));
            cuerpo.push(el("tr", { class: "fr-tot" }, [el("td", { text: "Se paga con la venta" }), el("td", { text: "" }), el("td", { text: "" }), el("td", { text: "" }), el("td", { text: "" }), el("td", { text: "" }), el("td", { text: local(R.pagoPrestamos) }), el("td", { text: "" })]));
            cuerpo.push(el("tr", { class: "fr-tot" }, [el("td", { text: "Deuda después" }), el("td", { text: "" }), el("td", { text: "" }), el("td", { text: "" }), el("td", { text: "" }), el("td", { text: "" }), el("td", { text: local(R.deudaDespues) }), el("td", { text: "" })]));
            s4.appendChild(el("div", { style: "overflow-x:auto" }, [el("table", { class: "fr-tabla fr-esc" }, [el("thead", {}, [el("tr", {}, ["Acreedor", "Saldo capital", "Atrasos", "Tasa anual", "Paga", E.soloInteres ? "Interés en 12 meses" : "Cuotas en 12 meses", "Deuda en " + codMon(), ""].map(function (t) { return el("th", { text: t }); }))]), el("tbody", {}, cuerpo)])]));
        } else s4.appendChild(el("p", { class: "op-muted", text: "No hay préstamos leídos todavía." }));
        s4.appendChild(el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "Volver a leer ventas, costos y préstamos", onclick: function () { E.estado = ""; pintar(); } })]));
        w.appendChild(s4);
        /* 5. cómo le queda al franquiciado que compra la sede */
        var Q = F.franquiciadoSede({ crec: val("crec"), inicio: R.meses[0], inversion: (val("precio") + val("cuota")) * tc, ingresos: val("ingFranq"), regalia: val("regalia"), fee: val("fee"), conFee: conFee, marketing: m.marketing, costos: val("cosFranq"), descuento: val("descuento"), anios: val("anios") });
        var tiempo = function (n) { if (n == null) return "No recupera"; var a = Math.floor(n / 12), r = n % 12; return n + (n === 1 ? " mes" : " meses") + (a ? " (" + a + (a === 1 ? " año" : " años") + (r ? " y " + r + (r === 1 ? " mes" : " meses") : "") + ")" : ""); };
        var pc = function (n) { return n == null ? "—" : (n < 0 ? "−" : "") + pct(Math.abs(n)); };
        var dentro = Q.paybackMeses != null && Q.paybackMeses <= Q.anios * 12;
        var s5 = el("section", { class: "op-card" }, [el("h2", { text: "5. Cómo le queda al franquiciado" }),
            el("p", { class: "op-muted", text: "El negocio visto desde quien compra " + sd.nombre + ": pone el precio de la sede más la cuota de entrada y cada mes le queda lo que vende menos lo que nos paga (regalía" + (conFee ? ", fee de administración" : "") + " y fee de marketing " + pct(m.marketing) + ") y menos sus costos. Usa los mismos números de arriba." }),
            el("div", { class: "fr-form", style: "margin-top:10px" }, [
                campo("cosFranq", "Costos del franquiciado por mes", MON, "Todo lo que paga para operar: alquiler, servicios, sueldos. Si no escribís nada, los costos propios de la sede más los otros que se van con ella.", true),
                campo("descuento", "Tasa de descuento", "% por año", "Lo que el inversionista podría ganar en otro lado. Se usa para el VAN."),
                campo("anios", "Años que se miran", "años", "Plazo para calcular la TIR y el VAN. Por defecto 10."),
                campo("crec", "Crecimiento anual de los ingresos", "% por año", "Por defecto el de la red (" + pct(m.proy_crec) + "). Año n = año 1 × (1 + tasa)^(n − 1).")]),
            el("div", { class: "fr-tars", style: "margin-top:12px" }, [
                el("div", { class: "fr-tar is-fuerte is-" + (Q.inversion > 0 ? (dentro ? "ok" : "bad") : "warn") }, [el("span", { text: "Recupera lo que puso en (payback)" }), el("b", { text: Q.inversion > 0 ? tiempo(Q.paybackMeses) : "Falta el precio de venta" }),
                    el("p", { text: Q.inversion > 0 ? "Pone " + local(Q.inversion) + " y le quedan " + local(Q.utilidadMes) + " por mes." + (Q.paybackMeses != null && !dentro ? " No llega a recuperar en los " + Q.anios + " años que se miran." : "") : "Escribí arriba el precio de venta de la sede para ver los indicadores." })]),
                el("div", { class: "fr-tar" }, [el("span", { text: "Inversión" }), el("b", { text: local(Q.inversion) }), el("small", { text: "Precio de la sede más cuota de entrada" })]),
                el("div", { class: "fr-tar is-" + tono(Q.utilidadMes) }, [el("span", { text: "Le queda por mes" }), el("b", { text: local(Q.utilidadMes) }), el("small", { text: local(Q.utilidadAnio) + " por año" })]),
                el("div", { class: "fr-tar is-" + tono(Q.margen) }, [el("span", { text: "Margen" }), el("b", { text: pc(Q.margen) }), el("small", { text: "De cada 100 que vende, lo que le queda" })]),
                el("div", { class: "fr-tar" }, [el("span", { text: "Nos paga por mes" }), el("b", { text: local(Q.pagaCalistenia) }), el("small", { text: "Regalía " + local(Q.regalia) + (conFee ? " · fee " + local(Q.fee) : "") + " · marketing " + local(Q.marketing) })]),
                el("div", { class: "fr-tar is-" + tono(Q.roiAnual) }, [el("span", { text: "ROI por año" }), el("b", { text: pc(Q.roiAnual) }), el("small", { text: "Lo que gana en un año sobre lo que puso" })]),
                el("div", { class: "fr-tar is-" + tono(Q.tir) }, [el("span", { text: "TIR a " + Q.anios + " años" }), el("b", { text: Q.tir == null ? "—" : pc(Q.tir) }), el("small", { text: Q.tir == null ? "No hay ganancia para calcularla" : "Rendimiento anual de la plata puesta" })]),
                el("div", { class: "fr-tar is-" + tono(Q.van) }, [el("span", { text: "VAN a " + Q.anios + " años" }), el("b", { text: local(Q.van) }), el("small", { text: "Con descuento del " + pct(Q.descuento) + " por año. " + (Q.van > 0 ? "Positivo: le conviene." : "Negativo: no le conviene a esa tasa.") })]),
                el("div", { class: "fr-tar is-" + tono(Q.porAnio[Q.porAnio.length - 1].acumulado) }, [el("span", { text: "Ganancia neta a " + Q.anios + " años" }), el("b", { text: local(Q.porAnio[Q.porAnio.length - 1].acumulado) }), el("small", { text: "Lo que juntó menos lo que puso" })])])]);
        /* Mes a mes, cada año plegable: el resumen del año se ve y al abrirlo salen sus 12 meses. */
        var MCL = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
        var etiMes = function (ym) { return MCL[+ym.slice(5) - 1] + " " + ym.slice(2, 4); };
        var sumaAnio = function (ms, k) { return r2(ms.reduce(function (a, x) { return a + x[k]; }, 0)); };
        var filaY = function (ms, rot, f, tot, cls) { return el("tr", { class: cls || "" }, [el("td", { text: rot })].concat(ms.map(function (x) { var v = f(x); return el("td", { class: cls && v < 0 ? "fr-mal" : "", text: local(v).replace(codMon() + " ", "") }); })).concat([el("td", { text: tot == null ? "" : local(tot).replace(codMon() + " ", "") })])); };
        s5.appendChild(el("h3", { style: "margin:16px 0 6px", text: "Estado proyectado, mes a mes por año (" + codMon() + ")" }));
        for (var yy = 1; yy <= Q.anios; yy++) {
            (function (y) {
                var ms = Q.mesesAnios.slice((y - 1) * 12, y * 12), primero = ms[0].mes, ultimo = ms[ms.length - 1];
                var resumen = "Año " + y + " · " + etiMes(primero) + " – " + etiMes(ultimo.mes) + " · le queda " + local(sumaAnio(ms, "utilidad")) + " · acumulado " + local(ultimo.acumulado);
                var tabla = el("table", { class: "fr-tabla fr-esc" }, [
                    el("thead", {}, [el("tr", {}, [el("th", { text: "" })].concat(ms.map(function (x) { return el("th", { text: etiMes(x.mes) }); })).concat([el("th", { text: "Año " + y })]))]),
                    el("tbody", {}, [filaY(ms, "Ingresos", function (x) { return x.ingresos; }, sumaAnio(ms, "ingresos")), filaY(ms, "Regalía " + pct(val("regalia")), function (x) { return -x.regalia; }, -sumaAnio(ms, "regalia")),
                        conFee ? filaY(ms, "Fee de administración " + pct(val("fee")), function (x) { return -x.fee; }, -sumaAnio(ms, "fee")) : null,
                        filaY(ms, "Fee de marketing " + pct(m.marketing), function (x) { return -x.marketing; }, -sumaAnio(ms, "marketing")), filaY(ms, "Costos", function (x) { return -x.costos; }, -sumaAnio(ms, "costos")),
                        filaY(ms, "Le queda", function (x) { return x.utilidad; }, sumaAnio(ms, "utilidad"), "fr-tot"),
                        filaY(ms, "Acumulado (arranca debiendo la inversión)", function (x) { return x.acumulado; }, null, "fr-tot")])]);
                s5.appendChild(el("details", { class: "fr-anio", open: y === 1 }, [el("summary", { style: "cursor:pointer;padding:8px 0;font-weight:600", text: resumen }), el("div", { style: "overflow-x:auto" }, [tabla])]));
            })(yy);
        }
        s5.appendChild(el("h3", { style: "margin:16px 0 6px", text: "Año por año" }));
        s5.appendChild(el("div", { style: "overflow-x:auto" }, [el("table", { class: "fr-tabla fr-esc" }, [
            el("thead", {}, [el("tr", {}, ["", "Le queda en el año", "Acumulado"].map(function (t) { return el("th", { text: t }); }))]),
            el("tbody", {}, [el("tr", {}, [el("td", { text: "Inversión inicial" }), el("td", { class: "fr-mal", text: local(-Q.inversion) }), el("td", { class: "fr-mal", text: local(-Q.inversion) })])].concat(Q.porAnio.map(function (y) { return el("tr", {}, [el("td", { text: "Año " + y.anio }), el("td", { text: local(y.utilidad) }), el("td", { class: y.acumulado < 0 ? "fr-mal" : "", text: local(y.acumulado) })]); })))])]));
        s5.appendChild(el("p", { class: "op-muted", text: "Los ingresos crecen " + pct(val("crec")) + " por año y los costos se repiten iguales cada mes. La TIR y el VAN no cuentan lo que valdría la sede si la revende al final, ni impuestos sobre su ganancia: son solo lo que deja la operación." }));
        w.appendChild(s5);
        return w;
    }

    /* ---------- Paquete franquiciado: lo que los embajadores de marca usan para vender la franquicia ---------- */
    function vistaPaquete() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" }), E = window.EMB;
        var caja = el("section", { class: "op-card" }, [el("h2", { text: "Paquete franquiciado" }),
            el("p", { class: "op-muted", text: "Lo que cargás acá es lo que ven los embajadores de marca en «Vender franquicias»: cómo se ofrece, el material y cuánto ganan. Ellos registran al interesado; Dirección lleva la negociación." })]);
        w.appendChild(caja);
        var lista = el("section", { class: "op-card" }, [el("h2", { text: "Interesados que trajeron los embajadores" }), el("p", { class: "op-muted", text: "Cargando…" })]);
        w.appendChild(lista);
        Promise.all([col("emb_config").doc("programa").get().then(function (d) { return d.exists ? d.data() : null; }), col("emb_prospecto").get().then(function (s) { return s.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }); })]).then(function (a) {
            var c = E.config(a[0], PY ? "paraguay" : "bolivia"), kit = el("textarea", { rows: "10", maxlength: "6000", style: "width:100%;background:var(--kb-0B0C0D);color:var(--kt-FFFFFF);border:1px solid var(--kl-3A3E44);padding:10px;font:inherit;font-size:14px" }); kit.value = c.kit;
            var link = el("input", { type: "url", maxlength: "300", placeholder: "https://…" }); link.value = c.kit_link;
            /* el embajador gana un monto fijo, el mismo que ve en su pantalla */
            var gan = el("input", { type: "number", min: "0", step: "any" }); gan.value = c.ganancia_franquicia;
            caja.appendChild(el("div", { class: "op-grid" }, [el("label", { class: "op-campo" }, ["Lo que gana el embajador por cada franquicia firmada y pagada (" + MON + ")", gan]), el("label", { class: "op-campo is-ancho" }, ["Link al material de venta (presentación, números)", link])]));
            caja.appendChild(el("label", { class: "op-campo" }, ["Cómo se vende (guion y pasos para el embajador)", kit]));
            caja.appendChild(el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar", onclick: function () {
                msg("Guardando…");
                col("emb_config").doc("programa").set({ kit: kit.value.trim(), kit_link: link.value.trim(), ganancia_franquicia: Math.max(0, Number(gan.value) || 0), fecha_mod: new Date().toISOString(), por: M.nombre }, { merge: true })
                    .then(function () { c.ganancia_franquicia = Math.max(0, Number(gan.value) || 0); msg("Guardado. Los embajadores ya lo ven.", "ok"); }, function (e) { msg(errTxt(e), "bad"); });
            } }), el("a", { class: "op-btn", href: "embajadores.html" + (PY ? "?pais=paraguay" : ""), text: "Abrir Embajadores de marca" })]));
            var EST = { nuevo: "Nuevo", contactado: "Contactado", reunion: "En reunión", firmado: "Firmó", descartado: "Descartado" }, pros = a[1].sort(function (x, y) { return x.fecha_on < y.fecha_on ? 1 : -1; });
            lista.lastChild.remove();
            if (!pros.length) { lista.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay interesados." })); return; }
            lista.appendChild(el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, ["Fecha", "Interesado", "Celular", "Ciudad", "Lo trajo", "Nota", "Estado"].map(function (t) { return el("th", { text: t }); }))]),
                el("tbody", {}, pros.map(function (p) {
                    var s = el("select", {}, Object.keys(EST).map(function (k) { return el("option", { value: k, text: EST[k] }); })); s.value = p.estado;
                    s.onchange = function () { var d = { estado: s.value, fecha_edicion: new Date().toISOString() }; if (s.value === "firmado") d.comision = E.comisionFranquicia(c);
                        col("emb_prospecto").doc(p.id).update(d).then(function () { msg("Guardado.", "ok"); }, function (e) { msg(errTxt(e), "bad"); }); };
                    return el("tr", {}, [String(p.fecha_on || "").slice(8, 10) + "/" + String(p.fecha_on || "").slice(5, 7), p.prospecto, p.telefono, p.ciudad || "—", p.nombre, p.nota || ""].map(function (t) { return el("td", { text: t }); }).concat([el("td", {}, [s])]));
                }))])]));
        }).catch(function (e) {
            lista.lastChild.textContent = e && e.code === "permission-denied" ? "Todavía no está habilitado para guardar (falta publicar las reglas del sistema)." : errTxt(e);
        });
        return w;
    }

    var GRUPOS = [
        ["Para el que compra", [["neg", "Su negocio"], ["fin", "Cómo financiarla"]]],
        ["Lo que ganamos", [["paga", "Lo que nos paga"], ["inm", "Si compramos el inmueble"]]],
        ["Franquiciados", [["lista", "Franquiciados"], ["liq", "Liquidaciones"], ["mi", "Lo que ve el inversionista"]]],
        ["Embajadores", [["paquete", "Paquete franquiciado"]]],
        ["Otras simulaciones", [["esc", "Vender una sede"], ["red", "Red con inmuebles propios"]]]];
    function tabs() {
        var t = $("fr-tabs"), t2 = $("fr-tabs2"); t.textContent = "";
        /* Dirección: cinco grupos arriba y, abajo, las partes del grupo elegido. Los enlaces #neg, #liq, … siguen valiendo. */
        if (M.admin) {
            if (!t2) { t2 = el("nav", { class: "op-tabs", id: "fr-tabs2", role: "tablist", "aria-label": "Partes" }); t.parentNode.insertBefore(t2, t.nextSibling); }
            var G = GRUPOS.filter(function (g) { return g[1].some(function (x) { return x[0] === M.vista; }); })[0] || GRUPOS[0]; t2.textContent = ""; t2.style.display = G[1].length > 1 ? "" : "none";
            GRUPOS.forEach(function (g) { t.appendChild(boton(g[1][0][0], g[0], g === G)); }); G[1].forEach(function (x) { t2.appendChild(boton(x[0], x[1], M.vista === x[0])); });
            return;
        }
        t.appendChild(boton("mi", "Mi franquicia", true));
        function boton(id, nombre, on) {
            var b = el("button", { type: "button", role: "tab", class: on ? "is-on" : "", "aria-selected": on ? "true" : "false", text: nombre });
            b.onclick = function () { M.vista = id; try { history.replaceState(null, "", "#" + id); } catch (e) {} document.body.classList.remove("fr-presenta"); pintar(); window.scrollTo(0, 0); }; return b;
        }
    }
    /* Moneda del módulo: una sola elección para todas las pestañas (se guarda en la regla). */
    function barraMoneda() {
        var t = $("fr-tabs"), bar = $("fr-moneda-bar");
        if (!bar) { bar = el("div", { id: "fr-moneda-bar", style: "margin:0 0 8px" }); t.parentNode.insertBefore(bar, t); }
        bar.textContent = "";
        var sel = el("select", { "aria-label": "Moneda para trabajar" }, [el("option", { value: "USD", text: "Dólares (USD)" }), el("option", { value: "LOCAL", text: LOC === "Gs" ? "Guaraníes (Gs)" : "Bolivianos (Bs)" })]);
        sel.value = esLoc() ? "LOCAL" : "USD";
        sel.onchange = function () { if (M.modelo) M.modelo.moneda = sel.value; guardarModelo(); pintar(); };
        bar.appendChild(el("label", { class: "op-campo" }, ["Trabajar en", sel]));
    }
    function pintar() { barraMoneda(); tabs(); var mt = $("fr-moneda"); if (mt) mt.textContent = "Todo en " + (esLoc() ? (LOC === "Gs" ? "guaraníes (Gs)" : "bolivianos (Bs)") : "dólares (USD)") + "."; var v = $("fr-vista"); v.textContent = ""; var VM = { neg: vistaNegocio, fin: vistaFinanciar, paga: vistaPaga, inm: vistaInmueble, red: vistaRed };
        v.appendChild(VM[M.vista] ? VM[M.vista]() : M.vista === "esc" ? vistaEscenario() : M.vista === "paquete" ? vistaPaquete() : M.vista === "lista" ? vistaFranquiciados() : M.vista === "liq" ? vistaLiquidaciones() : vistaMia()); }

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
        var hv = (location.hash || "").slice(1);
        M.vista = M.admin ? (/^(neg|fin|paga|inm|red|esc|paquete|lista|liq|mi)$/.test(hv) ? hv : "neg") : "mi";
        msg("Cargando…");
        return cargar().then(function () { msg(""); pintar(); }, function (e) { msg(errTxt(e), "bad"); pintar(); });
    });
})();
