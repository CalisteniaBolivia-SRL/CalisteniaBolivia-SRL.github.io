/* =====================================================================================================
   Financiar franquiciados · pantalla. Bolivia y Paraguay (?pais=paraguay): el mismo módulo, todo en USD.
   No guarda datos de franquiciados: son calculadoras y guías. Solo lee el modelo (fr_franquicia/_modelo) para
   proponer la cuota de entrada, regalías y marketing; si no se puede leer, usa los valores por defecto.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", F = window.FRANQ, L = window.FINANC;
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e[k] = v; else e.setAttribute(k, v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    /* Moneda para trabajar: USD o moneda local (Bs / Gs). Se recuerda en este navegador. Tipo de cambio de referencia (sin campo para cambiarlo). */
    var LOC = PY ? "Gs" : "Bs", KEYM = "fi_moneda_v1", moneda = "USD", COLM = null;
    try { moneda = localStorage.getItem(KEYM) === "LOCAL" ? "LOCAL" : "USD"; } catch (e) {}
    function esLoc() { return moneda === "LOCAL"; }
    function codMon() { return esLoc() ? LOC : "USD"; }
    function tcv() { return PY ? 7500 : 6.96; }
    function conv(n) { return esLoc() ? n * tcv() : n; }          /* USD → moneda elegida */
    function desconv(v) { return esLoc() ? v / tcv() : v; }       /* moneda elegida → USD */
    function usd(n) { return n == null ? "—" : codMon() + " " + Number(conv(n)).toLocaleString("es-BO", { maximumFractionDigits: 0 }); }
    function x(n) { return n == null ? "—" : String(n).replace(".", ",") + " veces"; }
    function meses(n) { return n == null ? "no se recupera" : (Math.round(n * 10) / 10 + "").replace(".", ",") + " meses"; }
    function kpi(t, v, s, tono) { return el("div", { class: "op-kpi" + (tono ? " is-" + tono : "") }, [el("span", { text: t }), el("b", { text: v }), s ? el("small", { text: s }) : null]); }

    var m0 = F.modelo();
    var M = { vista: "opciones", modelo: m0,
        sim: { entrada: m0.cuota, obra: 30000, capital: 5000, aporte: 40, tasa: 12, plazo: 48, gracia: 3, ingresos: m0.ingresos, costos: 5000, regalia: m0.regalia, marketing: m0.marketing },
        cmp: [
            { nombre: "A · Calistenia financia la cuota de entrada", monto: m0.cuota, tasa: 0, plazo: 12, gracia: 0 },
            { nombre: "B · Banco o cooperativa aliada (obra y capital)", monto: 24000, tasa: 14, plazo: 48, gracia: 3 },
            { nombre: "C · Equipos a plazos o leasing", monto: 12000, tasa: 10, plazo: 24, gracia: 0 }
        ] };

    var OPCIONES = [
        ["1", "La cuota de entrada, en cuotas (la financiamos nosotros)", "Paga una parte al firmar y el resto en 6 a 12 meses, sin interés o con uno bajo.",
            "Cuando el franquiciado es bueno pero no tiene todo el efectivo junto.", "Nuestro capital queda parado. Se cuida con contrato de pago, pagaré firmado y sin entrega de la apertura si deja de pagar.", "Aprobación de Dirección, contrato de pago y pagaré."],
        ["2", "Banco o cooperativa aliada", "Convenio con una entidad para un crédito de inversión (obra, equipos, capital de trabajo) con nuestro modelo como respaldo.",
            "Para la parte grande: obra y equipamiento.", "La entidad puede pedir garantía o codeudor. Hay que tener la carpeta lista (pestaña «Carpeta para el banco»).", "Carpeta del negocio, carta de la marca y el historial de las sedes propias."],
        ["3", "Equipos a plazos o en leasing", "El proveedor o la central financia los equipos y el franquiciado los paga mes a mes. Los equipos quedan de garantía.",
            "Cuando lo que más pesa es el equipamiento de la sala.", "Si no paga, hay que recuperar los equipos. Conviene plazo parecido a la vida útil.", "Lista de equipos con precio, plazo y la tasa del proveedor."],
        ["4", "Regalías con gracia", "Los primeros meses se cobra una regalía menor (o se difiere) a cambio de un plazo mayor de pago.",
            "Para ayudar al arranque, cuando la sede todavía no llena.", "Entra menos plata a la central en esos meses. Se pone por escrito hasta cuándo y cómo se recupera.", "Decisión de Dirección y el anexo del contrato."],
        ["5", "Un socio inversionista", "El franquiciado suma un inversionista que pone parte del capital y ve su tablero en «Franquicias → Tablero del inversionista».",
            "Para quien tiene el conocimiento pero no el capital.", "Más gente en el negocio. Hay que dejar claro quién opera y cómo se reparte.", "Acuerdo entre ellos y el alta del inversionista en Franquicias."],
        ["6", "Local nuestro con renta (formato McDonald's)", "Calistenia Company compra el local y se lo alquila. El franquiciado no pone el inmueble, que es lo más caro.",
            "Cuando la inversión pesada es el local.", "Nuestro capital y el banco quedan en el inmueble; la renta debe pagar la cuota con holgura.", "Mirar «Franquicias → Modelo → 3. El inmueble»."]
    ];
    var CARPETA = [
        "Plan de negocio de la sede (qué clientes, qué precios, qué horario)", "Proyección a 3 años: ingresos, costos y lo que le queda por mes", "Ingresos y resultados reales de nuestras sedes propias de referencia (sin nombres de clientes)",
        "Contrato de franquicia firmado o borrador y la carta de respaldo de la marca", "Cuadro de la inversión: cuota de entrada, obra, equipos y capital de trabajo", "Lista de equipos con proformas",
        "Documentos del franquiciado: carnet, NIT/RUC, antecedentes y referencias", "Estados de cuenta de los últimos meses y otras deudas que tiene", "Si hay local: contrato de alquiler o título, y planos",
        "Garantía ofrecida (inmueble, vehículo, codeudor) y qué parte aporta él"
    ];

    /* ---------- campos ---------- */
    function campo(o, clave, etiqueta, ayuda, vuelve) {
        /* Los campos en (USD) se muestran y se escriben en la moneda elegida; se guardan en USD. */
        var dinero = etiqueta.indexOf("(USD)") >= 0;
        var i = el("input", { type: "text", inputmode: "decimal", value: String(dinero ? Math.round(conv(o[clave]) * 100) / 100 : o[clave]) });
        i.oninput = function () { var v = L.num(i.value, 0); o[clave] = dinero ? desconv(v) : v; vuelve(); };
        return el("label", {}, [el("span", { text: dinero ? etiqueta.replace("(USD)", "(" + codMon() + ")") : etiqueta }), i, ayuda ? el("small", { text: ayuda }) : null]);
    }
    function vistaOpciones() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" });
        w.appendChild(el("p", { class: "fi-nota", text: "Orden que recomendamos: primero resolver el local (6) y la obra (2); después los equipos (3) y la cuota de entrada (1); la gracia en regalías (4) y el socio (5) como apoyo. Mirá cada salida con el simulador." }));
        var g = el("div", { class: "fi-grid" });
        OPCIONES.forEach(function (o) {
            g.appendChild(el("div", { class: "fi-card" }, [el("span", { class: "fi-n", text: "Salida " + o[0] }), el("h3", { text: o[1] }), el("p", { text: o[2] }),
                el("dl", {}, [el("dt", { text: "Cuándo conviene" }), el("dd", { text: o[3] }), el("dt", { text: "Riesgo y cómo se cuida" }), el("dd", { text: o[4] }), el("dt", { text: "Qué necesitamos" }), el("dd", { text: o[5] })])]));
        });
        w.appendChild(g); return w;
    }
    function vistaSim() {
        var w = el("div", { class: "fi-dos" }), res = el("div", { style: "display:flex;flex-direction:column;gap:10px" });
        function pintar() {
            var r = L.simular(Object.assign({}, M.sim, { crec: M.modelo && M.modelo.proy_crec != null ? M.modelo.proy_crec : 5 })); res.textContent = "";
            var tono = r.semaforo, t = tono === "ok" ? "La cuota le cierra" : tono === "warn" ? "Le cierra justo" : "No le cierra";
            var d = r.cobertura == null ? "No hay crédito: no hay cuota que pagar." : "Antes de la cuota le quedan " + usd(r.antesCuota) + " por mes y la cuota es " + usd(r.credito.cuota) + ": cubre " + x(r.cobertura) + ". Conviene 1,3 veces o más.";
            res.appendChild(el("div", { class: "fi-sem is-" + tono }, [el("b", { text: t }), el("span", { text: d })]));
            var k = el("div", { class: "fi-res" });
            [["Inversión total", usd(r.inversion), "cuota de entrada + obra + capital"], ["Aporta él", usd(r.propio), M.sim.aporte + " % de la inversión"], ["A financiar", usd(r.financiar), ""],
                ["Cuota mensual", usd(r.credito.cuota), r.credito.gracia ? "primeros " + r.credito.gracia + " meses paga solo interés: " + usd(r.credito.cuotaGracia) : "fija"],
                ["Intereses totales", usd(r.credito.intereses), "costo del crédito: " + usd(r.credito.total) + " con el capital"], ["Le queda por mes", usd(r.quedaMes), "después de costos, regalías, marketing y cuota", r.quedaMes < 0 ? "bad" : ""],
                ["Ingreso mínimo", usd(r.ingresoMinimo), "para pagar costos, central y cuota"], ["Recupera su aporte en", meses(r.paybackCon), "pagando la cuota (sin crédito: " + meses(r.paybackSin) + " la inversión entera)"]
            ].forEach(function (a) { k.appendChild(kpi(a[0], a[1], a[2], a[3])); });
            res.appendChild(k);
        }
        var f = el("div", { class: "op-card", style: "padding:14px" }, [el("h3", { style: "margin:0 0 10px;font-size:16px", text: "Datos del franquiciado" }), el("div", { class: "fi-campos" }, [
            campo(M.sim, "entrada", "Cuota de entrada (USD)", "viene del Modelo de Franquicias", pintar), campo(M.sim, "obra", "Obra y equipos (USD)", "", pintar), campo(M.sim, "capital", "Capital de trabajo (USD)", "primeros meses", pintar),
            campo(M.sim, "aporte", "Aporte propio (%)", "lo que pone él", pintar), campo(M.sim, "tasa", "Tasa anual (%)", "", pintar), campo(M.sim, "plazo", "Plazo (meses)", "", pintar),
            campo(M.sim, "gracia", "Gracia (meses)", "solo paga interés", pintar), campo(M.sim, "ingresos", "Ingresos por mes de la sede (USD)", "promedio esperado", pintar), campo(M.sim, "costos", "Costos de la sede por mes (USD)", "Lo que gasta la sede por mes en su punto de equilibrio: sueldos, alquiler, servicios…", pintar),
            campo(M.sim, "regalia", "Regalías (%)", "", pintar), campo(M.sim, "marketing", "Fee de marketing (%)", "", pintar)]),
            el("p", { class: "fi-nota", text: "Los números de arranque son de ejemplo; cambialos con los del caso real." })]);
        w.appendChild(f); w.appendChild(res); pintar(); return w;
    }
    function vistaComparar() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" }), tabla = el("div", { class: "fi-scroll" }), base = el("div", { class: "fi-grid" });
        function pintar() {
            var r = L.comparar(M.cmp, M.sim); tabla.textContent = "";
            var t = el("table", { class: "fi-tabla" }), h = el("tr", {}); ["Camino", "Monto", "Tasa", "Plazo", "Cuota/mes", "Intereses"].forEach(function (c) { h.appendChild(el("th", { text: c })); }); t.appendChild(h);
            r.filas.forEach(function (f) { var tr = el("tr", {}); [f.nombre, usd(f.monto), String(f.tasa).replace(".", ",") + " %", f.plazo + " m", usd(f.cuota), usd(f.intereses)].forEach(function (c) { tr.appendChild(el("td", { text: c })); }); t.appendChild(tr); });
            var tot = el("tr", { class: "fi-tot" }); ["Los tres juntos", usd(r.montoTotal), "", "", usd(r.cuotaTotal), usd(r.intereses)].forEach(function (c) { tot.appendChild(el("td", { text: c })); }); t.appendChild(tot);
            tabla.appendChild(t);
            var d = r.cobertura == null ? "" : "Con " + usd(r.antesCuota) + " por mes antes de cuotas, las tres cuotas juntas (" + usd(r.cuotaTotal) + ") se cubren " + x(r.cobertura) + ". Le quedan " + usd(r.quedaMes) + " por mes.";
            tabla.appendChild(el("div", { class: "fi-sem is-" + r.semaforo, style: "margin-top:10px" }, [el("b", { text: r.semaforo === "ok" ? "Los tres caminos juntos le cierran" : r.semaforo === "warn" ? "Le cierra justo" : "Juntos le pesan demasiado" }), el("span", { text: d })]));
        }
        M.cmp.forEach(function (e) {
            base.appendChild(el("div", { class: "fi-card" }, [el("h3", { text: e.nombre }), el("div", { class: "fi-campos" }, [
                campo(e, "monto", "Monto (USD)", "", pintar), campo(e, "tasa", "Tasa anual (%)", "", pintar), campo(e, "plazo", "Plazo (meses)", "", pintar), campo(e, "gracia", "Gracia (meses)", "", pintar)])]));
        });
        w.appendChild(el("p", { class: "fi-nota", text: "Ingresos, costos, regalías y marketing salen del Simulador. Cambiá montos, tasas y plazos de cada camino y mirá cuánto pesa en total." }));
        w.appendChild(base); w.appendChild(tabla); pintar(); return w;
    }
    function vistaCarpeta() {
        var KEY = "cm_fin_carpeta_" + (PY ? "py" : "bo"), hechos = {};
        try { hechos = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
        var w = el("div", { style: "display:flex;flex-direction:column;gap:10px" }), ul = el("ul", { class: "fi-lista" });
        w.appendChild(el("p", { class: "fi-nota", text: "Lo que casi siempre pide una entidad financiera. Tildá lo que ya tenés; queda marcado en este navegador (no se guarda nada del franquiciado)." }));
        CARPETA.forEach(function (c, i) {
            var cb = el("input", { type: "checkbox" }); cb.checked = !!hechos[i]; var lab = el("label", { class: hechos[i] ? "fi-hecho" : "" }, [cb, el("span", { text: c })]);
            cb.onchange = function () { hechos[i] = cb.checked; lab.className = cb.checked ? "fi-hecho" : ""; try { localStorage.setItem(KEY, JSON.stringify(hechos)); } catch (e) {} };
            ul.appendChild(el("li", {}, [lab]));
        });
        w.appendChild(ul); return w;
    }

    var VISTAS = [["opciones", "Las seis salidas", vistaOpciones], ["sim", "Simulador", vistaSim], ["cmp", "Comparar caminos", vistaComparar], ["carpeta", "Carpeta para el banco", vistaCarpeta]];
    function pintar() {
        var t = $("fi-tabs"); t.textContent = "";
        /* Barra de moneda: arriba de las pestañas. */
        var bar = $("fi-moneda-bar");
        if (!bar) { bar = el("div", { id: "fi-moneda-bar", style: "margin:0 0 8px" }); t.parentNode.insertBefore(bar, t); }
        bar.textContent = "";
        var sel = el("select", { "aria-label": "Moneda para trabajar" }, [el("option", { value: "USD", text: "Dólares (USD)" }), el("option", { value: "LOCAL", text: LOC === "Gs" ? "Guaraníes (Gs)" : "Bolivianos (Bs)" })]);
        sel.value = moneda;
        sel.onchange = function () { moneda = sel.value; try { localStorage.setItem(KEYM, moneda); } catch (e) {} if (M.modelo) M.modelo.moneda = moneda; if (COLM) COLM.doc("_modelo").set({ moneda: moneda }, { merge: true }).catch(function () {}); pintar(); };
        bar.appendChild(el("label", { class: "op-campo" }, ["Moneda para trabajar", sel]));
        var crec = el("input", { type: "number", min: "0", step: "0.5", inputmode: "decimal", "aria-label": "Crecimiento anual de los ingresos (%)", value: String(M.modelo && M.modelo.proy_crec != null ? M.modelo.proy_crec : 5) });
        crec.onchange = function () { var v = Math.max(0, Number(String(crec.value).replace(",", ".")) || 0); if (M.modelo) M.modelo.proy_crec = v; if (COLM) COLM.doc("_modelo").set({ proy_crec: v }, { merge: true }).catch(function () {}); pintar(); };
        bar.appendChild(el("label", { class: "op-campo" }, ["Crecimiento anual de los ingresos (%)", crec]));
        bar.appendChild(el("small", { class: "op-muted", text: "Fórmula: ingresos del año n = ingresos de hoy × (1 + tasa)^(n − 1). Es la misma tasa que en Franquicias." }));
        var mt = $("fi-moneda-txt"); if (mt) mt.textContent = "Todo en " + (esLoc() ? (LOC === "Gs" ? "guaraníes (Gs)" : "bolivianos (Bs)") : "dólares (USD)") + ".";
        VISTAS.forEach(function (v) { var b = el("button", { type: "button", role: "tab", class: M.vista === v[0] ? "is-on" : "", "aria-selected": M.vista === v[0] ? "true" : "false", text: v[1] }); b.onclick = function () { M.vista = v[0]; pintar(); }; t.appendChild(b); });
        var c = $("fi-vista"); c.textContent = ""; VISTAS.forEach(function (v) { if (v[0] === M.vista) c.appendChild(v[2]()); });
    }

    if (PY) $("fi-eyebrow").textContent = "Calistenia Company · Paraguay · Franquicias";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Entrá con tu usuario del ERP.", "warn"); $("fi-vista").appendChild(el("p", {}, [el("a", { class: "op-btn is-fuerte", href: "./" + (PY ? "?pais=paraguay" : ""), text: "Entrar" })])); return; }
        if (!(CMFB.tieneRolPais("direccion") || CMFB.tieneRolPais("administracion"))) { msg("Este módulo es para Dirección y Administración.", "warn"); return; }
        msg("Cargando…");
        var col = firebase.firestore().collection((PY ? "py_" : "") + "fr_franquicia"); COLM = col;
        col.doc("_modelo").get().then(function (d) {
            if (d.exists) { var m = F.modelo(d.data()); M.modelo = m; moneda = m.moneda === "LOCAL" ? "LOCAL" : "USD"; try { localStorage.setItem(KEYM, moneda); } catch (e) {}; M.sim.entrada = m.cuota; M.sim.ingresos = m.ingresos; M.sim.regalia = m.regalia; M.sim.marketing = m.marketing; M.cmp[0].monto = m.cuota; }
        }, function () {}).then(function () { msg(""); pintar(); });
    });
})();
