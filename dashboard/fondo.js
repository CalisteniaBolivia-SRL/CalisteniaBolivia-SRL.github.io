/* =====================================================================================================
   Fondo de inversión · pantalla. Bolivia y Paraguay (?pais=paraguay), el mismo módulo; cada país con su planilla.
   - Lee la planilla «Crowdfunding» enlazada en Puntos de equilibrio ((py_)pe_config/archivos), pestaña por pestaña.
   - Lo que decide Dirección por inversionista (mantener, renegociar, sustituir, devolver + nota) y los ajustes (tasa
     objetivo, dólar, meses) se guardan en (py_)pe_config/fondo, junto a los enlaces de las planillas (mismo permiso:
     Dirección y Administración). Nada de esto va al repositorio.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", PRE = PY ? "py_" : "", F = window.FONDO, P = window.PUNTOS;
    var MON = PY ? "Gs" : "Bs", TC_DEF = PY ? 7300 : 6.96;
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario del ERP no tiene permiso para esto en /centro_mando (Dirección o Administración)." : (e && e.message) || String(e); }
    function db() { return firebase.firestore(); }
    function fondoRef() { return db().collection(PRE + "pe_config").doc("fondo"); }
    function plata(n) { return n == null ? "—" : MON + " " + Math.round(n).toLocaleString("es-BO"); }
    function corto(n) { var a = Math.abs(n || 0); return MON + " " + (a >= 1e6 ? (n / 1e6).toFixed(2).replace(".", ",") + " M" : a >= 1e3 ? Math.round(n / 1e3).toLocaleString("es-BO") + " mil" : Math.round(n)); }
    function pct(n) { return n == null || !isFinite(n) ? "—" : (n * 100).toFixed(1).replace(".", ",") + " %"; }
    var MESC = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    function mesTxt(k) { return k ? MESC[+k.slice(5, 7) - 1] + " " + k.slice(2, 4) : "—"; }
    function fechaCorta(f) { var s = String(f || "").slice(0, 10).split("-"); return s.length === 3 ? s[2] + "/" + s[1] + "/" + s[0].slice(2) : "—"; }

    var S = { cfg: { objetivo: 0.15, tc: TC_DEF, horizonte: 12 }, links: [], hojas: [], datos: null, res: null, dec: {}, abiertos: {}, uid: "", nombre: "", leida: null };

    /* ---------- leer ---------- */
    function traer(u) {
        return fetch(u + "&_=" + Date.now(), { cache: "no-store" }).then(function (r) {
            if (!r.ok) throw new Error("La planilla respondió " + r.status);
            return r.text();
        }).then(function (t) {
            if (/^\s*<(!doctype|html)/i.test(t)) throw new Error("La planilla no está compartida como «Cualquier persona con el enlace · Lector».");
            return P.csv(t);
        });
    }
    function leerPlanilla() {
        if (!S.links.length) { S.datos = null; pintar(); msg("Todavía no está enlazada la planilla «Crowdfunding» de este país. Enlazala en Puntos de equilibrio → «Enlazar planillas».", "warn"); return Promise.resolve(); }
        msg("Leyendo la planilla…");
        var pedidos = [];
        S.links.forEach(function (u) { F.TABS.forEach(function (t) { pedidos.push({ tab: t.tab, tipo: t.tipo, url: P.urlTab(u, t.tab) }); }); });
        var fallo = null;
        return Promise.all(pedidos.map(function (p) { return traer(p.url).then(function (g) { p.grilla = g; return p; }, function (e) { fallo = e; p.grilla = []; return p; }); }))
            .then(function (hs) {
                S.hojas = hs; S.datos = F.juntar(hs, { tc: S.cfg.tc, hoy: new Date() }); S.leida = new Date();
                var ok = hs.filter(function (h) { return h.ok; }).map(function (h) { return h.tab; });
                if (!S.datos.inversiones.length) msg(fallo ? errTxt(fallo) : "La planilla enlazada no tiene las pestañas del crowdfunding (Interes Fijos, Interes por devolucion capital, Interes Compuestos, Inversionista Aislado).", "warn");
                else msg("Planilla leída: " + ok.filter(function (t, i) { return ok.indexOf(t) === i; }).join(", ") + ".", "ok");
                calcular(); pintar();
            });
    }
    function calcular() { S.res = S.datos ? F.resumen(S.datos.inversiones, { hoy: new Date(), meses: S.cfg.horizonte }) : null; }

    function guardarCfg() {
        S.cfg.objetivo = Math.max(0, Math.min(1, (Number($("fd-objetivo").value) || 0) / 100));
        S.cfg.tc = Number($("fd-tc").value) > 0 ? Number($("fd-tc").value) : TC_DEF;
        S.cfg.horizonte = Number($("fd-horiz").value) || 12;
        fondoRef().set({ ajustes: { objetivo: S.cfg.objetivo, tc: S.cfg.tc, horizonte: S.cfg.horizonte, mod_por: S.uid, fecha: firebase.firestore.FieldValue.serverTimestamp() } }, { merge: true })
            .catch(function (e) { msg(errTxt(e), "bad"); });
    }
    function decidir(p, campo, valor) {
        var d = S.dec[p.pkey] = S.dec[p.pkey] || {};
        d[campo] = valor;
        pintar();
        var dd = {}; dd[p.pkey] = { nombre: p.nombre.slice(0, 120), accion: d.accion || "", nota: (d.nota || "").slice(0, 500), por: S.uid, por_nombre: (S.nombre || "").slice(0, 80), fecha: firebase.firestore.FieldValue.serverTimestamp() };
        fondoRef().set({ decisiones: dd }, { merge: true })
            .then(function () { msg("Guardado: " + p.nombre + ".", "ok"); }, function (e) { msg(errTxt(e), "bad"); });
    }

    /* ---------- pintar ---------- */
    function kpi(t, v, s, cls) { return el("div", { class: "fd-kpi" + (cls ? " " + cls : "") }, [el("span", { text: t }), el("b", { text: v }), s ? el("small", { text: s }) : null]); }
    function card(titulo, hijos, extra) { return el("section", { class: "fd-card" }, [el("div", { class: "fd-cab" }, [el("h2", { text: titulo }), extra || null])].concat(hijos)); }
    function th(t, n) { return el("th", { class: n ? "n" : null, text: t }); }
    function td(t, cls, title) { return el("td", { class: cls || null, text: t, title: title || null }); }

    function pintar() {
        var v = $("fd-vista"); v.innerHTML = "";
        var r = S.res;
        if (!r) { if (!S.links.length) v.appendChild(el("div", { class: "fd-aviso" }, ["Falta enlazar la planilla «Crowdfunding»: ", el("a", { href: "puntos.html" + (PY ? "?pais=paraguay" : ""), text: "Puntos de equilibrio → Enlazar planillas" }), ". Es la misma que usa el Proyectado: con eso este módulo se llena solo."])); return; }
        if (!r.inversiones.length) { v.appendChild(el("div", { class: "fd-aviso", text: "La planilla no tiene inversiones para mostrar." })); return; }
        var marc = {}; Object.keys(S.dec).forEach(function (k) { if (S.dec[k].accion === "sustituir") marc[k] = 1; });
        var sim = F.sustitucion(r, S.cfg.objetivo, marc);

        /* KPIs */
        var nPer = r.personas.length;
        v.appendChild(el("div", { class: "fd-kpis" }, [
            kpi("Capital del fondo", corto(r.capital), nPer + " inversionistas · " + r.inversiones.length + " inversiones" + (r.usd ? " · incluye USD " + Math.round(r.usd).toLocaleString("es-BO") : ""), "is-fuerte"),
            kpi("Costo al año (intereses)", corto(r.interesAnio), plata(r.mensualProm) + " por mes en promedio", "is-fuerte"),
            kpi("Tasa promedio del fondo", pct(r.tasaProm), "Ponderada por capital · objetivo " + pct(S.cfg.objetivo), r.tasaProm > S.cfg.objetivo ? "is-warn" : "is-ok"),
            kpi("Le debés hoy", corto(r.deuda), "Capital " + corto(r.capital) + " + intereses que se deben " + corto(r.debeInteres), "is-fuerte"),
            kpi("Intereses que debés hoy", plata(r.debeInteres), "Interés fijo " + plata(fijoDebe(r)) + " · todo lo que la planilla tiene sin pagar hasta este mes (de meses pasados: " + plata(r.atrasado) + ")", r.debeInteres > 0 ? "is-bad" : "is-ok"),
            kpi("Capital vencido", plata(r.capVencido), "Lo que falta devolver y ya pasó su fecha (pestaña «Devolucion de capital»)", r.capVencido > 0 ? "is-bad" : "is-ok"),
            kpi("Próximos 3 meses", plata(r.prox90), "Este mes y los 2 que vienen (intereses + capital)", "is-warn"),
            kpi("Si sustituís a los marcados", sim.ahorro > 0 ? "− " + plata(sim.ahorro) + "/año" : "—", sim.ahorro > 0 ? "Tasa del fondo " + pct(sim.tasaAntes) + " → " + pct(sim.tasaDespues) : "Marcá «Sustituir» en la tabla de abajo", sim.ahorro > 0 ? "is-ok" : "")
        ]));

        /* Qué hacer */
        var rec = F.recomendaciones(r, { objetivo: S.cfg.objetivo, mon: MON });
        v.appendChild(card("Qué hacer", [el("div", { class: "fd-acciones" }, rec.map(function (x) {
            return el("div", { class: "fd-accion " + x.tipo }, [el("b", {}, [x.titulo, x.monto != null ? el("span", { class: "fd-monto", text: corto(x.monto) }) : null]), el("p", { text: x.texto })]);
        }))]));

        /* Calendario */
        v.appendChild(card("Pagos proyectados mes a mes", [grafico(r), tablaCalendario(r),
            el("p", { class: "fd-nota", text: "Hasta donde llega la planilla se toma lo que dice cada mes (0 o con fecha de pago = pagado). Después: capital × tasa ÷ 12 los mensuales y ÷ 4 los trimestrales (enero, abril, julio y octubre); los compuestos repiten su último pago. El capital de «devolución» sale en su fecha; si ya pasó, está en «Capital vencido». El inversionista aislado no paga hasta el final: su saldo crece." })]));

        /* Sustituir */
        v.appendChild(card("A quién sustituir", [
            el("div", { class: "fd-sim" }, [
                kpi("Costo hoy", plata(sim.costoAntes) + "/año", "Tasa " + pct(sim.tasaAntes)),
                kpi("Con los marcados sustituidos", plata(sim.costoDespues) + "/año", "Tasa " + pct(sim.tasaDespues)),
                kpi("Ahorro al año", plata(sim.ahorro), plata(sim.ahorro / 12) + " por mes", sim.ahorro > 0 ? "is-ok" : ""),
                kpi("Capital a reemplazar", plata(sim.capital), "Lo que hay que conseguir al " + pct(S.cfg.objetivo))
            ]),
            tablaSustituir(sim),
            sim.ranking.length > 15 ? el("button", { type: "button", class: "fd-btn", style: "margin-top:8px", onclick: function () { S.todos = !S.todos; pintar(); }, text: S.todos ? "Ver solo los 15 primeros" : "Ver los " + sim.ranking.length } ) : null,
            el("p", { class: "fd-nota", text: "Ordenado por lo que se ahorra al año si su capital se reemplaza por plata a la tasa objetivo (arriba). Elegí qué hacer con cada uno: lo que marcás como «Sustituir» entra en la simulación y queda guardado para Dirección y Administración." })
        ]));

        /* Inversionistas */
        v.appendChild(card("Inversionistas", [tablaPersonas(r), el("p", { class: "fd-nota", text: "Tocá una fila para ver cada inversión: hoja y fila de la planilla, inicio, capital, tasa, cuota y meses atrasados." })]));

        /* Por tipo */
        var tipos = Object.keys(r.porTipo).map(function (k) { return r.porTipo[k]; }).sort(function (a, b) { return b.capital - a.capital; });
        v.appendChild(card("Por tipo de inversión", [el("div", { class: "fd-wrap" }, [el("table", {}, [
            el("thead", {}, [el("tr", {}, [th("Tipo"), th("Inversiones", 1), th("Capital", 1), th("% del fondo", 1), th("Interés al año", 1), th("Tasa", 1), th("Debés hoy", 1)])]),
            el("tbody", {}, tipos.map(function (t) {
                return el("tr", { title: (F.TIPOS[t.tipo] || {}).ayuda || "" }, [td((F.TIPOS[t.tipo] || {}).nombre || t.tipo), td(String(t.n), "n"), td(plata(t.capital), "n"), td(pct(r.capital ? t.capital / r.capital : 0), "n"), td(plata(t.interesAnio), "n"), td(pct(t.capital ? t.interesAnio / t.capital : 0), "n"), td(plata(t.debeHoy || 0), t.debeHoy > 0 ? "n bad" : "n")]);
            }))
        ])])]));

        /* Devolución de capital (pestaña «Devolucion de capital») */
        var dvs = (S.datos.devoluciones || []).filter(function (d) { return d.saldoInicial > 0 || d.pendiente > 0; });
        if (dvs.length) {
            var hoyD = (function (d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); })(new Date());
            var estado = function (d) {
                if (!(d.pendiente > 0)) return ["Devuelto", "ok"];
                if (!d.venceCapital) return ["Sin fecha de devolución", "warn"];
                if (d.venceCapital < hoyD) return [d.reprogramado ? "Vencido (reprogramado)" : "Vencido", "bad"];
                return [d.reprogramado ? "Reprogramado" : "Por devolver", "warn"];
            };
            dvs.sort(function (a, b) { return (b.pendiente || 0) - (a.pendiente || 0) || (b.saldoInicial || 0) - (a.saldoInicial || 0); });
            var sI = 0, sD = 0, sP = 0, sV = 0;
            var filasD = dvs.map(function (d) {
                var e = estado(d); sI += d.saldoInicial || 0; sD += d.devueltoTotal || 0; sP += d.pendiente || 0; if (e[1] === "bad" || e[0] === "Sin fecha de devolución") sV += d.pendiente || 0;
                var meses = Object.keys(d.devuelto || {}).sort().map(function (k) { return mesTxt(k) + " " + plata(d.devuelto[k]); }).join(" · ");
                return el("tr", {}, [td(d.nombre), td(plata(d.saldoInicial), "n"), td(d.devueltoTotal ? plata(d.devueltoTotal) : "—", "n"), td(d.pendiente ? plata(d.pendiente) : "—", d.pendiente ? "n " + e[1] : "n"),
                    td(d.venceCapital ? fechaCorta(d.venceCapital) : "—", "n"), td(e[0], e[1]), td(meses || "—", "largo")]);
            });
            var anio = (dvs[0].desde || "").slice(0, 4);
            v.appendChild(card("Devolución de capital", [
                el("p", { class: "fd-nota", text: "De la pestaña «Devolucion de capital». Saldo al 31/12/" + (anio || "—") + ": " + plata(sI) + " · devuelto desde entonces: " + plata(sD) + " · falta devolver: " + plata(sP) + " (vencido o sin fecha: " + plata(sV) + "). El capital que falta devolver es el que cuenta en el fondo y en «Capital vencido»." }),
                el("div", { class: "fd-wrap" }, [el("table", {}, [
                    el("thead", {}, [el("tr", {}, [th("Inversionista"), th("Saldo al 31/12/" + (anio || ""), 1), th("Devuelto", 1), th("Falta devolver", 1), th("Fecha pactada", 1), th("Estado"), th("Devoluciones por mes")])]),
                    el("tbody", {}, filasD),
                    el("tfoot", {}, [el("tr", {}, [td("Total"), td(plata(sI), "n"), td(plata(sD), "n"), td(plata(sP), "n"), td(""), td(""), td("")])])
                ])])]));
        }

        /* Financiamientos en estudio */
        if (S.datos.estudio.length) {
            var est = S.datos.estudio, sumM = est.reduce(function (a, e) { return a + (e.mensual || 0); }, 0), sumC = est.reduce(function (a, e) { return a + e.capital; }, 0);
            v.appendChild(card("Financiamientos en estudio", [el("div", { class: "fd-wrap" }, [el("table", {}, [
                el("thead", {}, [el("tr", {}, [th("Para qué"), th("Capital", 1), th("Interés + capital", 1), th("Costo del dinero", 1), th("Cuotas", 1), th("Meses", 1), th("Por mes", 1)])]),
                el("tbody", {}, est.map(function (e) { return el("tr", {}, [td(e.nombre), td(plata(e.capital), "n"), td(plata(e.total), "n"), td(e.total ? pct(e.total / e.capital - 1) : "—", "n"), td(e.cuotas == null ? "—" : String(e.cuotas), "n"), td(e.meses == null ? "—" : String(e.meses), "n"), td(plata(e.mensual), "n")]); })),
                el("tfoot", {}, [el("tr", {}, [td("Si se toman todos"), td(plata(sumC), "n"), td(""), td(""), td(""), td(""), td(plata(sumM), "n")])])
            ])]), el("p", { class: "fd-nota", text: "Salen de las pestañas ocultas de la planilla (Hoja 21 y Hoja 22). No suman al fondo hasta que se tomen; si se toman todos, el fondo paga " + plata(sumM) + " más por mes." })]));
        }

        /* Datos para revisar */
        if (r.avisos.length) v.appendChild(card("Datos para revisar", [el("div", { class: "fd-wrap" }, [el("table", {}, [
            el("thead", {}, [el("tr", {}, [th("Inversión"), th("Pestaña"), th("Fila", 1), th("Qué revisar")])]),
            el("tbody", {}, r.avisos.map(function (a) { return el("tr", {}, [td(a.nombre.length > 60 ? a.nombre.slice(0, 60) + "…" : a.nombre, "largo"), td(a.hoja), td(String(a.fila), "n"), td(a.texto, "largo")]); }))
        ])])]));

        v.appendChild(el("p", { class: "fd-nota", text: "Leído de la planilla «Crowdfunding»" + (S.leida ? " a las " + S.leida.toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit" }) : "") + ". Montos en " + MON + "; lo que está en dólares se pasa con el tipo de cambio de su fila (o el de arriba si no tiene)." }));
    }

    function grafico(r) {
        var ms = r.calendario, W = Math.max(1000, ms.length * 46), H = 260, pad = { l: 64, r: 10, t: 12, b: 28 };
        var atr = r.atrasado, max = Math.max.apply(null, ms.map(function (m) { return m.total; }).concat([atr, 1]));
        var ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
        svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("class", "fd-graf"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Pagos por mes");
        function s(tag, a, txt) { var e = document.createElementNS(ns, tag); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); if (txt != null) e.textContent = txt; svg.appendChild(e); return e; }
        var n = ms.length + (atr > 0 ? 1 : 0), bw = (W - pad.l - pad.r) / n, y = function (x) { return H - pad.b - x / max * (H - pad.t - pad.b); };
        [0, 0.5, 1].forEach(function (f) { var yy = y(max * f); s("line", { x1: pad.l, x2: W - pad.r, y1: yy, y2: yy, class: "eje" }); s("text", { x: pad.l - 6, y: yy + 4, "text-anchor": "end" }, corto(max * f)); });
        var i = 0;
        if (atr > 0) { var x0 = pad.l + bw * 0.15; s("rect", { x: x0, y: y(atr), width: bw * 0.7, height: y(0) - y(atr), class: "atr" }).appendChild(titulo("Atrasado: " + plata(atr))); s("text", { x: x0 + bw * 0.35, y: H - 10, "text-anchor": "middle" }, "atras."); i = 1; }
        ms.forEach(function (m, j) {
            var x = pad.l + bw * (i + j) + bw * 0.15, w = bw * 0.7;
            if (m.interes > 0) s("rect", { x: x, y: y(m.interes), width: w, height: y(0) - y(m.interes), class: "int" }).appendChild(titulo(mesTxt(m.k) + " · intereses " + plata(m.interes)));
            if (m.capital > 0) s("rect", { x: x, y: y(m.interes + m.capital), width: w, height: y(m.interes) - y(m.interes + m.capital), class: "cap" }).appendChild(titulo(mesTxt(m.k) + " · capital " + plata(m.capital)));
            if (ms.length <= 24 || j % 2 === 0) s("text", { x: x + w / 2, y: H - 10, "text-anchor": "middle" }, mesTxt(m.k));
        });
        function titulo(t) { var e = document.createElementNS(ns, "title"); e.textContent = t; return e; }
        return el("div", {}, [el("div", { class: "fd-wrap" }, [svg]), el("div", { class: "fd-ley" }, [el("span", {}, [el("i", { style: "background:#D9A441" }), "Atrasado (ya debería estar pagado)"]), el("span", {}, [el("i", { style: "background:var(--kt-8D9299)" }), "Intereses"]), el("span", {}, [el("i", { style: "background:#E30613" }), "Capital a devolver"])])]);
    }
    function tablaCalendario(r) {
        var acu = r.atrasado, filas = [];
        if (r.atrasado > 0) filas.push(el("tr", {}, [td("Atrasado"), td(plata(r.atrasado), "n warn"), td("—", "n"), td(plata(r.atrasado), "n warn"), td(plata(acu), "n"), td("Meses pasados sin pagar", "largo")]));
        r.calendario.forEach(function (m) {
            acu += m.total;
            var quien = m.detalle.slice().sort(function (a, b) { return b.monto - a.monto; }), txt = quien.slice(0, 3).map(function (d) { return d.nombre.replace(/\s*\(.*$/, "") + " " + corto(d.monto); }).join(" · ") + (quien.length > 3 ? " · +" + (quien.length - 3) : "");
            filas.push(el("tr", {}, [td(mesTxt(m.k)), td(plata(m.interes), "n"), td(m.capital ? plata(m.capital) : "—", m.capital ? "n bad" : "n"), td(plata(m.total), "n"), td(plata(acu), "n"), td(txt, "largo")]));
        });
        return el("div", { class: "fd-wrap", style: "margin-top:8px" }, [el("table", {}, [el("thead", {}, [el("tr", {}, [th("Mes"), th("Intereses", 1), th("Capital", 1), th("Total", 1), th("Acumulado", 1), th("Los más grandes")])]), el("tbody", {}, filas)])]);
    }
    function selAccion(p) {
        var d = S.dec[p.pkey] || {};
        var s = el("select", { "aria-label": "Qué hacer con " + p.nombre, onchange: function () { decidir(p, "accion", s.value); }, onclick: function (e) { e.stopPropagation(); } },
            F.ACCIONES.map(function (a) { return el("option", { value: a.id, selected: (d.accion || "") === a.id, text: a.nombre }); }));
        return s;
    }
    function inpNota(p) {
        var d = S.dec[p.pkey] || {};
        var i = el("input", { type: "text", value: d.nota || "", placeholder: "Nota (ej. «propone 18 %»)", style: "width:200px", "aria-label": "Nota de " + p.nombre, onclick: function (e) { e.stopPropagation(); }, onchange: function () { decidir(p, "nota", i.value); } });
        return i;
    }
    function tablaSustituir(sim) {
        var maxA = Math.max.apply(null, sim.ranking.map(function (x) { return x.ahorro; }).concat([1]));
        var P = {}; S.res.personas.forEach(function (p) { P[p.pkey] = p; });
        return el("div", { class: "fd-wrap" }, [el("table", {}, [
            el("thead", {}, [el("tr", {}, [th("#"), th("Inversionista"), th("Capital", 1), th("Tasa", 1), th("Interés al año", 1), th("Ahorro si se sustituye", 1), th("Qué hacer"), th("Nota")])]),
            el("tbody", {}, sim.ranking.filter(function (x, i) { return S.todos || i < 15 || x.marcada; }).map(function (x, i) {
                var p = P[x.pkey];
                return el("tr", { class: x.marcada ? "fd-marcada" : null }, [td(String(sim.ranking.indexOf(x) + 1)), td(x.nombre), td(plata(x.capital), "n"), td(pct(x.tasa), x.tasa > S.cfg.objetivo + 0.0001 ? "n warn" : "n"), td(plata(x.interesAnio), "n"),
                    el("td", { class: "n" }, [plata(x.ahorro), el("span", { class: "fd-barrita", style: "width:" + Math.round(x.ahorro / maxA * 60) + "px" })]),
                    el("td", {}, [selAccion(p)]), el("td", {}, [inpNota(p)])]);
            }))
        ])]);
    }
    function fijoDebe(r) { return ["fijo", "prestamo"].reduce(function (a, k) { return a + ((r.porTipo[k] || {}).debeHoy || 0); }, 0); }
    function tablaPersonas(r) {
        var body = el("tbody");
        r.personas.forEach(function (p) {
            var d = S.dec[p.pkey] || {}, acc = F.ACCIONES.filter(function (a) { return a.id === d.accion; })[0];
            var tr = el("tr", { class: "fd-fila", onclick: function () { S.abiertos[p.pkey] = !S.abiertos[p.pkey]; pintar(); } }, [
                td((S.abiertos[p.pkey] ? "▾ " : "▸ ") + p.nombre),
                el("td", {}, Object.keys(p.tipos).map(function (t) { return el("span", { class: "fd-chip", text: (F.TIPOS[t] || {}).nombre || t }); }).concat(p.inversiones.some(function (x) { return x.reprogramado; }) ? [el("span", { class: "fd-chip warn", text: "Reprogramado" })] : [])),
                td(plata(p.capital), "n"), td(pct(p.peso), "n"), td(pct(p.tasaProm), p.tasaProm > S.cfg.objetivo + 0.0001 ? "n warn" : "n"), td(plata(p.interesAnio), "n"),
                td(p.atrasado ? plata(p.atrasado) : "—", p.atrasado ? "n bad" : "n"), td(p.capVencido ? plata(p.capVencido) : "—", p.capVencido ? "n bad" : "n"),
                td(p.prox ? mesTxt(p.prox.k) + " · " + plata(p.prox.monto) : "—", "n"), td(acc && acc.id ? acc.nombre : "—")
            ]);
            body.appendChild(tr);
            if (S.abiertos[p.pkey]) body.appendChild(el("tr", { class: "fd-det" }, [el("td", { colspan: "10" }, [detalle(p)])]));
        });
        var tot = el("tr", {}, [td("Total"), td(""), td(plata(r.capital), "n"), td("100 %", "n"), td(pct(r.tasaProm), "n"), td(plata(r.interesAnio), "n"), td(plata(r.atrasado), "n"), td(plata(r.capVencido), "n"), td(""), td("")]);
        return el("div", { class: "fd-wrap" }, [el("table", {}, [el("thead", {}, [el("tr", {}, [th("Inversionista"), th("Tipo"), th("Capital", 1), th("% fondo", 1), th("Tasa", 1), th("Interés al año", 1), th("Atrasado", 1), th("Capital vencido", 1), th("Próximo pago", 1), th("Decisión")])]), body, el("tfoot", {}, [tot])])]);
    }
    function detalle(p) {
        var filas = p.inversiones.map(function (x) {
            var c = x.calc, at = c.atrasos.map(function (a) { return mesTxt(a.k) + " " + corto(a.monto); }).join(" · ");
            return el("tr", {}, [
                td(x.hoja + " · fila " + x.fila), td((F.TIPOS[x.tipo] || {}).nombre || x.tipo), td(fechaCorta(x.inicio)),
                td(x.usd ? "USD " + Math.round(x.usd).toLocaleString("es-BO") + " × " + x.tc : "—", "n"), td(plata(c.base), "n"),
                td(pct(x.tasa) + (x.tasaEstimada ? " (est.)" : ""), "n"), td(x.frecuencia === "capitaliza" ? "Capitaliza" : x.frecuencia === "mensual" ? "Mensual" : "Trimestral"),
                td(c.cuota ? plata(c.cuota) : "—", "n"), td(x.venceCapital ? fechaCorta(x.venceCapital) + (x.reprogramado ? " (reprog.)" : "") : "—", c.capVencido ? "bad" : null),
                td(at || "—", at ? "largo bad" : "largo")
            ]);
        });
        return el("div", {}, [
            el("div", { class: "fd-wrap" }, [el("table", {}, [el("thead", {}, [el("tr", {}, [th("Dónde"), th("Tipo"), th("Inicio"), th("Dólares", 1), th("Capital", 1), th("Tasa", 1), th("Paga"), th("Cuota", 1), th("Devolver capital"), th("Atrasado")])]), el("tbody", {}, filas)])]),
            el("div", { style: "display:flex;gap:10px;align-items:center;margin-top:8px;flex-wrap:wrap" }, [el("span", { class: "op-muted", text: "Qué hacer:" }), selAccion(p), inpNota(p)])
        ]);
    }

    /* ---------- arranque ---------- */
    $("fd-eyebrow").textContent = "Calistenia Company · " + (PY ? "Paraguay" : "Bolivia") + " · Dirección";
    if (PY) $("fd-enlazar").href = "puntos.html?pais=paraguay";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    $("fd-leer").onclick = function () { leerPlanilla().catch(function (e) { msg(errTxt(e), "bad"); }); };
    ["fd-objetivo", "fd-tc", "fd-horiz"].forEach(function (id) {
        $(id).addEventListener("change", function () {
            var tcAntes = S.cfg.tc; guardarCfg();
            if (S.cfg.tc !== tcAntes && S.hojas.length) S.datos = F.juntar(S.hojas, { tc: S.cfg.tc, hoy: new Date() });
            calcular(); pintar();
        });
    });
    function ponerCfg() { $("fd-objetivo").value = Math.round(S.cfg.objetivo * 1000) / 10; $("fd-tc").value = S.cfg.tc; $("fd-horiz").value = String(S.cfg.horizonte); }
    ponerCfg();
    msg("Conectando…");
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente() || !(CMFB.tieneRolPais("direccion") || CMFB.tieneRolPais("administracion"))) { msg("Este tablero es para Dirección y Administración. Entrá con tu usuario del ERP desde el centro de mando.", "warn"); return; }
        S.uid = CMFB.usuarioKey(); S.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || "";
        return Promise.all([
            db().collection(PRE + "pe_config").doc("archivos").get().then(function (d) { S.links = P.enlaces(d.exists ? (d.data().crowdfunding || "") : ""); }),
            fondoRef().get().then(function (d) {
                var x = d.exists ? d.data() : {}, c = x.ajustes || {};
                if (c.objetivo >= 0) S.cfg.objetivo = c.objetivo; if (c.tc > 0) S.cfg.tc = c.tc; if (c.horizonte) S.cfg.horizonte = c.horizonte;
                S.dec = x.decisiones || {};
            }, function () {})
        ]).then(function () { ponerCfg(); return leerPlanilla(); });
    }).catch(function (e) { msg(errTxt(e), "bad"); });
})();
