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

    /* montar(raiz, opts): arma las pestañas de financiamiento dentro de «raiz».
       opts.presentacion: versión para mostrarle al franquiciado (sin riesgos internos, en segunda persona).
       opts.modelo: el modelo de Franquicias ya leído; opts.moneda: { esLoc, codMon, conv, desconv } de quien lo monta;
       opts.guardar(cambios): guarda en el modelo (ej. la tasa de crecimiento). Lo usa la página propia y la pestaña de Franquicias. */
    function montar(raiz, opts) {
    opts = opts || {};
    var P = !!opts.presentacion, MO = opts.moneda;
    var codMonL = function () { return MO ? MO.codMon() : codMon(); }, convL = function (n) { return MO ? MO.conv(n) : conv(n); }, desconvL = function (v) { return MO ? MO.desconv(v) : desconv(v); };
    var usdL = function (n) { return n == null ? "—" : codMonL() + " " + Number(convL(n)).toLocaleString("es-BO", { maximumFractionDigits: 0 }); };
    var m0 = opts.modelo || F.modelo();
    var M = { vista: "opciones", modelo: m0,
        sim: { entrada: m0.cuota, obra: 30000, capital: 5000, aporte: 40, tasa: 12, plazo: 48, gracia: 3, ingresos: m0.ingresos, costos: m0.costos, regalia: m0.regalia, marketing: m0.marketing, crec: m0.crec_fq },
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
        ["6", "El inmueble lo compramos nosotros", "Calistenia Company compra el local y le cobra un alquiler fijo por mes. El franquiciado no pone el inmueble, que es lo más caro.",
            "Cuando la inversión pesada es el local.", "Nuestro capital y el banco quedan en el inmueble; el alquiler debe pagar la cuota con holgura.", "Mirar «Franquicias → Inmueble»."]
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
        var i = el("input", { type: "text", inputmode: "decimal", value: String(dinero ? Math.round(convL(o[clave]) * 100) / 100 : o[clave]) });
        i.oninput = function () { var v = L.num(i.value, 0); o[clave] = dinero ? desconvL(v) : v; vuelve(); };
        return el("label", {}, [el("span", { text: dinero ? etiqueta.replace("(USD)", "(" + codMonL() + ")") : etiqueta }), i, ayuda ? el("small", { text: ayuda }) : null]);
    }
    function vistaOpciones() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" });
        w.appendChild(el("p", { class: "fi-nota", text: P ? "Seis formas de juntar la inversión de tu franquicia. Se pueden combinar: primero el local (6) y la obra (2); después los equipos (3) y la cuota de entrada (1); la gracia en regalías (4) y un socio (5) como apoyo. Con el simulador ves si la cuota te cierra." : "Orden que recomendamos: primero resolver el local (6) y la obra (2); después los equipos (3) y la cuota de entrada (1); la gracia en regalías (4) y el socio (5) como apoyo. Mirá cada salida con el simulador." }));
        var g = el("div", { class: "fi-grid" });
        OPCIONES.forEach(function (o) {
            g.appendChild(el("div", { class: "fi-card" }, [el("span", { class: "fi-n", text: "Salida " + o[0] }), el("h3", { text: o[1] }), el("p", { text: o[2] }),
                el("dl", {}, [el("dt", { text: "Cuándo conviene" }), el("dd", { text: o[3] }), P ? null : el("dt", { text: "Riesgo y cómo se cuida" }), P ? null : el("dd", { text: o[4] }), el("dt", { text: P ? "Qué se necesita" : "Qué necesitamos" }), el("dd", { text: P ? o[5].replace("Mirar «Franquicias → Inmueble».", "Lo vemos juntos con el alquiler que te cobramos.").replace("Aprobación de Dirección, ", "Aprobación de Calistenia Company, ").replace("Decisión de Dirección", "Aprobación de Calistenia Company") : o[5] })])]));
        });
        w.appendChild(g); return w;
    }
    function vistaSim() {
        var w = el("div", { class: "fi-dos" }), res = el("div", { style: "display:flex;flex-direction:column;gap:10px" });
        function pintar() {
            var r = L.simular(M.sim); res.textContent = "";
            var tono = r.semaforo, t = tono === "ok" ? "La cuota le cierra" : tono === "warn" ? "Le cierra justo" : "No le cierra";
            var d = r.cobertura == null ? "No hay crédito: no hay cuota que pagar." : "Antes de la cuota le quedan " + usdL(r.antesCuota) + " por mes y la cuota es " + usdL(r.credito.cuota) + ": cubre " + x(r.cobertura) + ". Conviene 1,3 veces o más.";
            res.appendChild(el("div", { class: "fi-sem is-" + tono }, [el("b", { text: t }), el("span", { text: d })]));
            var k = el("div", { class: "fi-res" });
            [["Inversión total", usdL(r.inversion), "cuota de entrada + obra + capital"], ["Aporta él", usdL(r.propio), M.sim.aporte + " % de la inversión"], ["A financiar", usdL(r.financiar), ""],
                ["Cuota mensual", usdL(r.credito.cuota), r.credito.gracia ? "primeros " + r.credito.gracia + " meses paga solo interés: " + usdL(r.credito.cuotaGracia) : "fija"],
                ["Intereses totales", usdL(r.credito.intereses), "costo del crédito: " + usdL(r.credito.total) + " con el capital"], ["Le queda por mes", usdL(r.quedaMes), "después de costos, regalías, marketing y cuota", r.quedaMes < 0 ? "bad" : ""],
                ["Ingreso mínimo", usdL(r.ingresoMinimo), "para pagar costos, central y cuota"], ["Recupera su aporte en", meses(r.paybackCon), "pagando la cuota (sin crédito: " + meses(r.paybackSin) + " la inversión entera)"]
            ].forEach(function (a) { k.appendChild(kpi(a[0], a[1], a[2], a[3])); });
            res.appendChild(k);
        }
        var f = el("div", { class: "op-card", style: "padding:14px" }, [el("h3", { style: "margin:0 0 10px;font-size:16px", text: P ? "Tus números" : "Datos del franquiciado" }), el("div", { class: "fi-campos" }, [
            campo(M.sim, "entrada", "Cuota de entrada (USD)", "viene del Modelo de Franquicias", pintar), campo(M.sim, "obra", "Obra y equipos (USD)", "", pintar), campo(M.sim, "capital", "Capital de trabajo (USD)", "primeros meses", pintar),
            campo(M.sim, "aporte", "Aporte propio (%)", "lo que pone él", pintar), campo(M.sim, "tasa", "Tasa anual (%)", "", pintar), campo(M.sim, "plazo", "Plazo (meses)", "", pintar),
            campo(M.sim, "gracia", "Gracia (meses)", "solo paga interés", pintar), campo(M.sim, "ingresos", "Ingresos por mes de la sede (USD)", "promedio esperado", pintar), campo(M.sim, "costos", "Costos de la sede por mes (USD)", "Lo que gasta la sede por mes en su punto de equilibrio: sueldos, alquiler, servicios…", pintar),
            campo(M.sim, "regalia", "Regalías (%)", "", pintar), campo(M.sim, "marketing", "Fee de marketing (%)", "", pintar),
            campo(M.sim, "crec", "Crecimiento anual de sus ingresos (%)", "Por defecto 5 %. Año n = ingresos de hoy × (1 + tasa)^(n − 1). Es la misma del Negocio del franquiciado.", function () { pintar(); if (opts.guardar) opts.guardar({ crec_fq: M.sim.crec }); })]),
            el("p", { class: "fi-nota", text: P ? "Es una simulación, no una oferta de crédito. Los números finales los da la entidad que financia." : "Los números de arranque son de ejemplo; cambialos con los del caso real." })]);
        w.appendChild(f); w.appendChild(res); pintar(); return w;
    }
    function vistaComparar() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" }), tabla = el("div", { class: "fi-scroll" }), base = el("div", { class: "fi-grid" });
        function pintar() {
            var r = L.comparar(M.cmp, M.sim); tabla.textContent = "";
            var t = el("table", { class: "fi-tabla" }), h = el("tr", {}); ["Camino", "Monto", "Tasa", "Plazo", "Cuota/mes", "Intereses"].forEach(function (c) { h.appendChild(el("th", { text: c })); }); t.appendChild(h);
            r.filas.forEach(function (f) { var tr = el("tr", {}); [f.nombre, usdL(f.monto), String(f.tasa).replace(".", ",") + " %", f.plazo + " m", usdL(f.cuota), usdL(f.intereses)].forEach(function (c) { tr.appendChild(el("td", { text: c })); }); t.appendChild(tr); });
            var tot = el("tr", { class: "fi-tot" }); ["Los tres juntos", usdL(r.montoTotal), "", "", usdL(r.cuotaTotal), usdL(r.intereses)].forEach(function (c) { tot.appendChild(el("td", { text: c })); }); t.appendChild(tot);
            tabla.appendChild(t);
            var d = r.cobertura == null ? "" : "Con " + usdL(r.antesCuota) + " por mes antes de cuotas, las tres cuotas juntas (" + usdL(r.cuotaTotal) + ") se cubren " + x(r.cobertura) + ". Le quedan " + usdL(r.quedaMes) + " por mes.";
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
        w.appendChild(el("p", { class: "fi-nota", text: (P ? "Lo que casi siempre pide el banco. Te ayudamos a armarla con los números de nuestras sedes. " : "Lo que casi siempre pide una entidad financiera. ") + "Tildá lo que ya tenés; queda marcado en este navegador (no se guarda nada del franquiciado)." }));
        CARPETA.forEach(function (c, i) {
            var cb = el("input", { type: "checkbox" }); cb.checked = !!hechos[i]; var lab = el("label", { class: hechos[i] ? "fi-hecho" : "" }, [cb, el("span", { text: c })]);
            cb.onchange = function () { hechos[i] = cb.checked; lab.className = cb.checked ? "fi-hecho" : ""; try { localStorage.setItem(KEY, JSON.stringify(hechos)); } catch (e) {} };
            ul.appendChild(el("li", {}, [lab]));
        });
        w.appendChild(ul); return w;
    }

    var VISTAS = [["opciones", P ? "Seis formas de financiarla" : "Las seis salidas", vistaOpciones], ["sim", "Simulador", vistaSim], ["cmp", "Comparar caminos", vistaComparar], ["carpeta", "Carpeta para el banco", vistaCarpeta]];
    var nav = el("nav", { class: "op-tabs fi-subtabs", role: "tablist", "aria-label": "Financiamiento" }), vista = el("div", { style: "display:flex;flex-direction:column;gap:14px" });
    raiz.appendChild(nav); raiz.appendChild(vista);
    function pintar() {
        nav.textContent = "";
        VISTAS.forEach(function (v) { var b = el("button", { type: "button", role: "tab", class: M.vista === v[0] ? "is-on" : "", "aria-selected": M.vista === v[0] ? "true" : "false", text: v[1] }); b.onclick = function () { M.vista = v[0]; pintar(); }; nav.appendChild(b); });
        vista.textContent = ""; VISTAS.forEach(function (v) { if (v[0] === M.vista) vista.appendChild(v[2]()); });
    }
    pintar();
    return { pintar: pintar };
    }
    window.FINANC_UI = { montar: montar };
    if (!$("fi-vista")) return;   /* embebido (Franquicias): solo se usa FINANC_UI.montar */
    if (PY) $("fi-eyebrow").textContent = "Calistenia Company · Paraguay · Franquicias";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    function pagina(modelo) {
        /* Barra de moneda arriba; las pestañas se arman con montar(). */
        var t = $("fi-tabs"), bar = el("div", { id: "fi-moneda-bar", style: "margin:0 0 8px" }); t.parentNode.insertBefore(bar, t); t.remove();
        var sel = el("select", { "aria-label": "Moneda para trabajar" }, [el("option", { value: "USD", text: "Dólares (USD)" }), el("option", { value: "LOCAL", text: LOC === "Gs" ? "Guaraníes (Gs)" : "Bolivianos (Bs)" })]);
        sel.value = moneda;
        bar.appendChild(el("label", { class: "op-campo" }, ["Moneda para trabajar", sel]));
        var cont = $("fi-vista"), ui = null;
        var guardar = function (c) { if (COLM) COLM.doc("_modelo").set(c, { merge: true }).catch(function () {}); Object.assign(modelo, c); };
        var armar = function () { cont.textContent = ""; var mt = $("fi-moneda-txt"); if (mt) mt.textContent = "Todo en " + (esLoc() ? (LOC === "Gs" ? "guaraníes (Gs)" : "bolivianos (Bs)") : "dólares (USD)") + "."; ui = montar(cont, { modelo: modelo, guardar: guardar }); };
        sel.onchange = function () { moneda = sel.value; try { localStorage.setItem(KEYM, moneda); } catch (e) {} modelo.moneda = moneda; guardar({ moneda: moneda }); armar(); };
        armar();
    }
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Entrá con tu usuario del ERP.", "warn"); $("fi-vista").appendChild(el("p", {}, [el("a", { class: "op-btn is-fuerte", href: "./" + (PY ? "?pais=paraguay" : ""), text: "Entrar" })])); return; }
        if (!(CMFB.tieneRolPais("direccion") || CMFB.tieneRolPais("administracion"))) { msg("Este módulo es para Dirección y Administración.", "warn"); return; }
        msg("Cargando…");
        var col = firebase.firestore().collection((PY ? "py_" : "") + "fr_franquicia"); COLM = col; var modelo = F.modelo();
        col.doc("_modelo").get().then(function (d) {
            if (d.exists) { modelo = F.modelo(d.data()); moneda = modelo.moneda === "LOCAL" ? "LOCAL" : "USD"; try { localStorage.setItem(KEYM, moneda); } catch (e) {} }
        }, function () {}).then(function () { msg(""); pagina(modelo); });
    });
})();
