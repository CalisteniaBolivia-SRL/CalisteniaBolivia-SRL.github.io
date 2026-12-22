/* =====================================================================================================
   Proyectado · pantalla. Bolivia y Paraguay (?pais=paraguay), el mismo módulo; cada país con sus planillas
   ((py_)pe_config/archivos, las mismas de «Puntos de equilibrio») y su historial ((py_)pe_config/proyectado).
   - Egresos: la pestaña resumen de la planilla «Punto de equilibrio» (DETALLE + meses).
   - Ingresos: lo cobrado por mes según el sistema (Bolivia: ERP de Calistenia; Paraguay: ventas del ERP de Paraguay).
   - Intereses: las cifras «Interés al año» de la planilla «Crowdfunding».
   - Historial: lo real de cada mes cerrado se guarda; cuando la planilla pasa al año siguiente, lo anterior sigue acá.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", P = window.PUNTOS, E = window.PROYECTADO, MON = PY ? "Gs" : "Bs";
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario no tiene permiso para esto." : (e && e.message) || String(e); }
    function db() { return firebase.firestore(); }
    function ref(doc) { return db().collection((PY ? "py_" : "") + "pe_config").doc(doc); }
    function fmt(n) { return Math.round(n || 0).toLocaleString("es-BO"); }
    function plata(n) { return MON + " " + fmt(n); }
    function corto(n) { var a = Math.abs(n); return (n < 0 ? "−" : "") + (a >= 1e9 ? (a / 1e9).toFixed(1) + " mil M" : a >= 1e6 ? (a / 1e6).toFixed(1) + " M" : a >= 1e3 ? Math.round(a / 1e3) + " mil" : Math.round(a)); }
    function pct(x) { return x == null ? "—" : Math.round(x * 100) + " %"; }
    var MESN = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
    function nomMes(k) { return MESN[+k.slice(5, 7) - 1] + " " + k.slice(0, 4); }
    function hoyISO() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }

    var S = { vista: "limpio", cfg: {}, res: null, resErr: null, cf: null, cfErr: null, ing: null, ingErr: null, hist: {}, aj: E.ajustes({}), anio: null, listo: false };

    /* ---------- leer ---------- */
    function traer(u) {
        return fetch(u + "&_=" + Date.now(), { cache: "no-store" }).then(function (r) {
            if (!r.ok) throw new Error("La planilla respondió " + r.status);
            return r.text();
        }).then(function (t) { if (/^\s*<(!doctype|html)/i.test(t)) throw new Error("La planilla no está compartida como «Cualquier persona con el enlace · Lector»."); return P.csv(t); });
    }
    /* La pestaña resumen: la del enlace si es el «DETALLE» con meses; si no, la pestaña «Mancomunado». */
    function leerResumen() {
        var l = P.enlaces(S.cfg.equilibrio || ""), y = new Date().getFullYear();
        if (!l.length) { S.res = null; S.resErr = "Todavía no está enlazada la planilla «Punto de equilibrio». Enlazala en Puntos de equilibrio → «Enlazar planillas»."; return Promise.resolve(); }
        var i = 0;
        function prox() {
            if (i >= l.length) return Promise.reject(new Error("No encontré la pestaña resumen (la que empieza con «DETALLE» y tiene los meses) en la planilla «Punto de equilibrio»."));
            var u = l[i++];
            return traer(P.urlCsv(u)).then(function (g) { return E.leerResumen(g, y) || traer(P.urlTab(u, "Mancomunado")).then(function (g2) { return E.leerResumen(g2, y); }, function () { return null; }); })
                .then(function (r) { return r || prox(); });
        }
        return prox().then(function (r) { S.res = r; S.resErr = null; }, function (e) { S.res = null; S.resErr = e.message; });
    }
    function leerCrowd() {
        var l = P.enlaces(S.cfg.crowdfunding || "");
        if (!l.length) { S.cf = []; S.cfErr = "Sin planilla «Crowdfunding» enlazada."; return Promise.resolve(); }
        return Promise.all(l.map(function (u) { return traer(P.urlCsv(u)).then(function (g) { return P.ordenar(g).claves; }, function (e) { S.cfErr = e.message; return []; }); }))
            .then(function (r) { S.cf = [].concat.apply([], r); if (S.cf.length) S.cfErr = null; });
    }
    function leerIngresos() {
        if (!window.CM || !CM.llamar) { S.ingErr = "No hay conexión con el sistema."; return Promise.resolve(); }
        var y = new Date().getFullYear();
        return CM.llamar("reporte_ventas", { desde: (y - 1) + "-01-01", hasta: hoyISO(), agrupar_por: "mes" }).then(function (r) {
            var m = {}; ((r && r.filas) || []).forEach(function (f) { if (/^\d{4}-\d{2}$/.test(f.grupo)) m[f.grupo] = Number(f.total) || 0; });
            S.ing = m; S.ingErr = Object.keys(m).length ? null : (PY ? "Todavía no llegan las ventas de Paraguay." : "El sistema no devolvió ventas.");
        }, function (e) { S.ing = {}; S.ingErr = errTxt(e); });
    }
    function leerGuardado() { return ref("proyectado").get().then(function (d) { var x = d.exists ? d.data() : {}; S.hist = x.historial || {}; S.aj = E.ajustes(x.ajustes || {}); }, function () {}); }

    /* ---------- armar las tres versiones ---------- */
    function armar() {
        var hoy = hoyISO();
        var u = E.unirHistorial(S.hist, hoy, S.ing || {}, { limpio: E.egresos(S.res, "limpio"), normal: E.egresos(S.res, "normal") });
        if (u.cambio) { S.hist = u.historial; ref("proyectado").set({ historial: u.historial, fecha_hist: new Date().toISOString() }, { merge: true }).catch(function () {}); }
        var it = E.interesMes(S.cf || [], P.monedaDe, MON, S.aj.tipo_cambio);
        var extra = S.aj.interes_mes > 0 ? S.aj.interes_mes : it.mes;
        var base = { ingresos: u.ingresos, hoy: hoy, ajustes: S.aj };
        return {
            interes: it, extra: extra, manual: S.aj.interes_mes > 0,
            limpio: E.proyectar(Object.assign({ egresos: u.egresos.limpio }, base)),
            normal: E.proyectar(Object.assign({ egresos: u.egresos.normal }, base)),
            crowdfunding: E.proyectar(Object.assign({ egresos: u.egresos.normal, extraMes: extra }, base))
        };
    }

    /* ---------- gráfico por año ---------- */
    function grafico(p) {
        var svg = d3.create("svg").attr("class", "py-graf"), cont = el("div");
        cont.appendChild(svg.node());
        requestAnimationFrame(function () {
            var W = cont.clientWidth || 800, H = 300, m = { t: 14, r: 12, b: 26, l: 62 };
            svg.attr("viewBox", "0 0 " + W + " " + H);
            var A = p.anios, x = d3.scaleBand().domain(A.map(function (a) { return a.anio; })).range([m.l, W - m.r]).padding(0.22);
            var vals = [0]; A.forEach(function (a) { vals.push(a.ingresos, a.egresos, a.acumulado); });
            var y = d3.scaleLinear().domain(d3.extent(vals)).nice().range([H - m.b, m.t]);
            svg.append("g").attr("class", "eje").attr("transform", "translate(0," + (H - m.b) + ")").call(d3.axisBottom(x).tickValues(x.domain().filter(function (d, i) { return W > 560 || i % 2 === 0; })).tickSizeOuter(0));
            svg.append("g").attr("class", "eje").attr("transform", "translate(" + m.l + ",0)").call(d3.axisLeft(y).ticks(5).tickFormat(corto));
            svg.append("line").attr("class", "cero").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(0)).attr("y2", y(0));
            var bw = x.bandwidth() / 2;
            A.forEach(function (a) {
                var c = a.fuente === "proy" ? " proy" : "";
                svg.append("rect").attr("class", "ing" + c).attr("x", x(a.anio)).attr("width", bw).attr("y", y(Math.max(0, a.ingresos))).attr("height", Math.abs(y(a.ingresos) - y(0))).append("title").text(a.anio + " · ingresos " + plata(a.ingresos));
                svg.append("rect").attr("class", "gas" + c).attr("x", x(a.anio) + bw).attr("width", bw).attr("y", y(Math.max(0, a.egresos))).attr("height", Math.abs(y(a.egresos) - y(0))).append("title").text(a.anio + " · egresos " + plata(a.egresos));
            });
            svg.append("path").attr("class", "acu").attr("d", d3.line().x(function (a) { return x(a.anio) + x.bandwidth() / 2; }).y(function (a) { return y(a.acumulado); })(A));
        });
        cont.appendChild(el("div", { class: "py-ley" }, [el("span", {}, [el("i", { style: "background:#6FBF95" }), "Ingresos"]), el("span", {}, [el("i", { style: "background:var(--kt-8D9299)" }), "Egresos"]), el("span", {}, [el("i", { style: "background:#E30613;height:3px" }), "Resultado acumulado"]), el("span", {}, ["Más claro: proyectado"])]));
        return cont;
    }

    function celdaRes(n) { return el("td", { class: n < 0 ? "neg" : "pos", text: fmt(n) }); }
    function tag(f) { return f === "real" ? el("span", { class: "py-tag real", text: "real" }) : f === "mixto" ? el("span", { class: "py-tag mixto", text: "real + proyectado" }) : f === "curso" ? el("span", { class: "py-tag curso", text: "en curso" }) : el("span", { class: "py-tag", text: "proyectado" }); }

    function vistaEscenario(id, T) {
        var p = T[id], esc = E.ESCENARIOS.filter(function (e) { return e.id === id; })[0], w = el("div", { style: "display:flex;flex-direction:column;gap:14px" });
        var eq = p.equilibrio, ult = p.anios[p.anios.length - 1], doce = p.anios.filter(function (a) { return a.anio > +p.mesHoy.slice(0, 4); }).reduce(function (s, a) { return s + a.resultado; }, 0);
        var anioHoy = p.anios.filter(function (a) { return a.anio === +p.mesHoy.slice(0, 4); })[0];
        var s1 = el("section", { class: "op-card" }, [el("div", { class: "py-cab" }, [el("h2", { text: esc.nombre }), el("span", { class: "op-muted", text: esc.ayuda })])]);
        s1.appendChild(el("div", { class: "py-kpis", style: "margin-top:12px" }, [
            el("div", { class: "py-kpi is-fuerte" }, [el("span", { text: "Punto de equilibrio (egreso por mes)" }), el("b", { text: plata(eq.egresoMes) }), el("small", { text: "Base: " + p.baseGas.texto + (p.extraMes ? " + intereses " + plata(p.extraMes) : "") })]),
            el("div", { class: "py-kpi" }, [el("span", { text: "Ingreso por mes" }), el("b", { text: plata(eq.ingresoMes) }), el("small", { text: "Base: " + p.baseIng.texto })]),
            el("div", { class: "py-kpi " + (eq.margenMes >= 0 ? "is-ok" : "is-bad") }, [el("span", { text: "Resultado por mes" }), el("b", { text: plata(eq.margenMes) }), el("small", { text: "Cubre " + pct(eq.cobertura) + " del equilibrio" })]),
            el("div", { class: "py-kpi " + (anioHoy && anioHoy.resultado >= 0 ? "is-ok" : "is-bad") }, [el("span", { text: "Resultado " + (anioHoy ? anioHoy.anio : "") }), el("b", { text: anioHoy ? plata(anioHoy.resultado) : "—" }), el("small", { text: "Lo real del año + lo que falta proyectado" })]),
            el("div", { class: "py-kpi " + (doce >= 0 ? "is-ok" : "is-bad") }, [el("span", { text: "Resultado próximos " + S.aj.anios + " años" }), el("b", { text: plata(doce) }), el("small", { text: "Acumulado a " + ult.anio + ": " + plata(ult.acumulado) })])
        ]));
        s1.appendChild(grafico(p));
        w.appendChild(s1);

        /* por año: ingresos − egresos = resultado; un toque abre los meses */
        var tb = el("tbody");
        p.anios.forEach(function (a) {
            var tr = el("tr", { "data-anio": a.anio, class: a.anio === +p.mesHoy.slice(0, 4) ? "is-hoy" : "", title: "Ver los meses de " + a.anio }, [el("td", {}, [(S.anio === a.anio ? "▾ " : "▸ ") + a.anio, tag(a.fuente)]), el("td", { text: fmt(a.ingresos) }), el("td", { text: fmt(a.egresos) }), celdaRes(a.resultado), el("td", { text: pct(a.margen) }), celdaRes(a.acumulado)]);
            tr.onclick = function () { S.anio = S.anio === a.anio ? null : a.anio; pintar(); };
            tb.appendChild(tr);
            if (S.anio === a.anio) p.meses.filter(function (m) { return m.mes.slice(0, 4) === String(a.anio); }).forEach(function (m) {
                tb.appendChild(el("tr", { class: m.mes === p.mesHoy ? "is-hoy" : "" }, [el("td", { style: "padding-left:26px" }, [nomMes(m.mes), tag(m.fuenteIng === "proy" && m.fuenteGas === "proy" ? "proy" : m.fuenteIng === "curso" ? "curso" : m.fuenteIng === "real" && m.fuenteGas === "real" ? "real" : "mixto")]),
                    el("td", { text: fmt(m.ingresos), title: m.fuenteIng === "curso" ? "Cobrado hasta hoy " + plata(m.realHasta) + "; estimado a fin de mes" : m.fuenteIng === "real" ? "Ingreso real del sistema" : "Proyectado" }),
                    el("td", { text: fmt(m.egresos), title: (m.fuenteGas === "real" ? "Egreso de la planilla" : "Proyectado") + (m.extra ? " + intereses " + plata(m.extra) : "") }), celdaRes(m.resultado), el("td", { text: m.ingresos ? pct(m.resultado / m.ingresos) : "—" }), el("td", { text: "" })]));
            });
        });
        w.appendChild(el("section", { class: "op-card" }, [el("div", { class: "py-cab" }, [el("h2", { text: "Año por año" }), el("span", { class: "op-muted", text: "Ingresos − egresos = resultado. Tocá un año para ver sus meses." })]),
            el("div", { class: "py-scroll", style: "margin-top:10px" }, [el("table", { class: "py-tabla" }, [el("thead", {}, [el("tr", {}, ["Año", "Ingresos", "Egresos", "Resultado", "Margen", "Acumulado"].map(function (t) { return el("th", { text: t }); }))]), tb])])]));

        /* lo que cambia en cada versión */
        if (S.res && id !== "crowdfunding") {
            var ultMes = S.res.meses[S.res.meses.length - 1], fuera = S.res.rubros.filter(function (r) { return r.fuera; }), dentro = S.res.rubros.filter(function (r) { return !r.fuera; });
            var lista = function (rs) { return el("ul", { class: "py-lista" }, rs.map(function (r) { return el("li", {}, [el("span", { text: r.nombre }), el("b", { text: plata(r.porMes[ultMes]) })]); })); };
            w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: id === "limpio" ? "Qué entra y qué se quitó · " + nomMes(ultMes) : "Egresos que entran · " + nomMes(ultMes) }),
                el("div", { style: "display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:18px" }, [
                    el("div", {}, [el("b", { text: "Entran" }), lista(id === "limpio" ? dentro : S.res.rubros)]),
                    id === "limpio" ? el("div", {}, [el("b", { text: "Se quitaron" }), lista(fuera)]) : null])]));
        }
        if (id === "crowdfunding") {
            var it = T.interes, s3 = el("section", { class: "op-card" }, [el("h2", { text: "Intereses del crowdfunding" })]);
            if (T.manual) s3.appendChild(el("p", { text: "Se usa el interés por mes cargado a mano en Ajustes: " + plata(T.extra) + "." }));
            else if (it.detalle.length) s3.appendChild(el("ul", { class: "py-lista" }, it.detalle.map(function (d) { return el("li", {}, [el("span", { text: d.t }), el("b", { text: plata(d.anual) + " al año" })]); }).concat([el("li", {}, [el("span", { text: "Por mes" }), el("b", { text: plata(it.mes) })])])));
            else s3.appendChild(el("p", { class: "op-muted", text: S.cfErr || "La planilla «Crowdfunding» no trae columnas de capital y tasa para calcular los intereses. Podés cargar el interés por mes en Ajustes." }));
            if (it.sinTipoCambioUSD > 0 && !T.manual) s3.appendChild(el("p", { class: "op-msg is-warn", text: "Hay USD " + fmt(it.sinTipoCambioUSD) + " de intereses al año en dólares que no se suman: cargá el tipo de cambio en Ajustes." }));
            w.appendChild(s3);
        }
        return w;
    }

    /* ---------- ajustes ---------- */
    function vistaAjustes() {
        var A = S.aj, ent = {};
        function campo(k, txt, ayuda, attrs) { var i = el("input", Object.assign({ type: "number", step: "any", value: A[k] }, attrs || {})); ent[k] = i; return el("label", {}, [txt, i, el("small", { text: ayuda })]); }
        function sel(k, txt, ops, ayuda) { var s = el("select", {}, ops.map(function (o) { var op = el("option", { value: o[0], text: o[1] }); if (A[k] === o[0]) op.selected = true; return op; })); ent[k] = s; return el("label", {}, [txt, s, el("small", { text: ayuda })]); }
        var g = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar ajustes", onclick: function () {
            var a = {}; Object.keys(ent).forEach(function (k) { a[k] = ent[k].value; }); a = E.ajustes(a);
            g.disabled = true; msg("Guardando…");
            ref("proyectado").set({ ajustes: a, fecha_aj: new Date().toISOString(), por: (window.CM_USUARIO && CM_USUARIO.nombre) || "" }, { merge: true })
                .then(function () { S.aj = a; msg("Ajustes guardados para este país.", "ok"); S.vista = "limpio"; pintar(); }, function (e) { msg(errTxt(e), "bad"); g.disabled = false; });
        } });
        return el("section", { class: "op-card" }, [el("h2", { text: "Ajustes de la proyección" }), el("p", { class: "op-muted", text: "Se guardan para este país y valen para las tres versiones. Los meses que ya pasaron siempre usan lo real." }),
            el("div", { class: "py-form", style: "margin-top:10px" }, [
                campo("crec_ing", "Crecimiento de ingresos por año (%)", "Cuánto suben los ingresos cada año desde el próximo."),
                campo("crec_gas", "Crecimiento de egresos por año (%)", "Inflación de alquileres, sueldos y servicios."),
                sel("base_ing", "Ingreso por mes de partida", [["tres", "Promedio de los 3 últimos meses cerrados"], ["ultimo", "Último mes cerrado"], ["curso", "Mes en curso estimado a fin de mes"]], "Desde dónde arranca la proyección de ingresos."),
                sel("base_gas", "Egreso por mes de partida", [["tres", "Promedio de los 3 últimos meses de la planilla"], ["ultimo", "Último mes de la planilla"]], "Desde dónde arrancan los egresos proyectados."),
                campo("anios", "Años a proyectar", "De 1 a 20.", { step: "1", min: "1", max: "20" }),
                campo("tipo_cambio", "Tipo de cambio (" + MON + " por dólar)", "Para pasar a " + MON + " los intereses del crowdfunding que están en dólares. 0 = no se suman."),
                campo("interes_mes", "Interés de crowdfunding por mes (" + MON + ")", "Opcional. Si ponés un número, se usa este en lugar del que sale de la planilla.")
            ]), el("div", { class: "op-acc", style: "margin-top:12px" }, [g])]);
    }

    function avisos() {
        var l = [];
        if (S.resErr) l.push(el("p", { class: "op-msg is-warn", text: "Egresos: " + S.resErr + (Object.keys(S.hist).length ? " Se usa el historial guardado." : "") }));
        if (S.ingErr) l.push(el("p", { class: "op-msg is-warn", text: "Ingresos: " + S.ingErr + (Object.keys(S.hist).length ? " Se usa el historial guardado." : "") }));
        if (!PY) l.push(el("p", { class: "op-muted", style: "margin:0", text: "Ingresos reales: lo cobrado por mes en el sistema (venta de paquetes). Egresos reales: lo cargado mes a mes en la planilla «Punto de equilibrio»." }));
        else l.push(el("p", { class: "op-muted", style: "margin:0", text: "Ingresos reales: las ventas del ERP de Calistenia Paraguay por mes. Egresos reales: lo cargado mes a mes en la planilla «Punto de equilibrio» de Paraguay." }));
        return l;
    }

    function tabs() {
        var t = $("py-tabs"); t.textContent = "";
        E.ESCENARIOS.map(function (e) { return [e.id, e.nombre]; }).concat([["ajustes", "Ajustes"]]).forEach(function (x) {
            var b = el("button", { type: "button", role: "tab", class: S.vista === x[0] ? "is-on" : "", "aria-selected": S.vista === x[0] ? "true" : "false", text: x[1] });
            b.onclick = function () { S.vista = x[0]; pintar(); }; t.appendChild(b);
        });
        t.appendChild(el("button", { type: "button", class: "op-link", style: "margin-left:auto", text: "↻ Actualizar", onclick: function () { cargar(); } }));
    }
    function pintar() {
        tabs(); var v = $("py-vista"); v.textContent = "";
        if (S.vista === "ajustes") { v.appendChild(vistaAjustes()); return; }
        if (!S.listo) { v.appendChild(el("p", { class: "op-muted", text: "Leyendo la planilla y los ingresos del sistema…" })); return; }
        if (!S.res && !Object.keys(S.hist).length && !Object.keys(S.ing || {}).length) { avisos().forEach(function (a) { v.appendChild(a); }); return; }
        var T = armar();
        avisos().forEach(function (a) { v.appendChild(a); });
        v.appendChild(vistaEscenario(S.vista, T));
    }
    function cargar() {
        msg("Leyendo…");
        return ref("archivos").get().then(function (d) { S.cfg = d.exists ? d.data() : {}; }, function (e) { msg(errTxt(e), "bad"); })
            .then(function () { return Promise.all([leerResumen(), leerCrowd(), leerIngresos(), leerGuardado()]); })
            .then(function () { S.listo = true; msg(""); pintar(); });
    }

    $("py-eyebrow").textContent = "Calistenia Company · " + (PY ? "Paraguay" : "Bolivia") + " · Dirección";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    pintar();
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente() || !(CMFB.tieneRolPais("direccion") || CMFB.tieneRolPais("administracion"))) {
            msg("Este módulo es para Dirección y Administración. Entrá con tu usuario del ERP desde el centro de mando.", "warn"); return;
        }
        cargar();
    });
})();
