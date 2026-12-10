/* =====================================================================================================
   Cuentas por pagar de la planilla «Punto de equilibrio», con prioridades de pago numeradas.
   Se usa en Puntos de equilibrio, Administración (Cuentas por pagar) y Contabilidad (para que el contador vea el orden).
   - La lista sale de la planilla de Google Sheets enlazada en Puntos de equilibrio: cada fila de gasto con monto,
     en el orden de la planilla (sin totales ni resultados).
   - Dirección y Administración marcan «Prioritario» y ordenan con ↑ ↓: quedan numeradas 1, 2, 3…
   - Lo marcado se guarda en (py_)sede_costo/prioridad_pagos (lo leen Dirección, Administración y Contabilidad),
     junto con una copia de la lista, así el contador la ve aunque no tenga el enlace de la planilla.
   Bolivia y Paraguay: el mismo código; cada país con sus planillas y sus prioridades (?pais=paraguay).
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", P = window.PUNTOS;
    function db() { return firebase.firestore(); }
    function refPrio() { return db().collection((PY ? "py_" : "") + "sede_costo").doc("prioridad_pagos"); }
    function refCfg() { return db().collection((PY ? "py_" : "") + "pe_config").doc("archivos"); }
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function fecha(iso) { if (!iso) return ""; var d = new Date(iso); return d.toLocaleDateString("es-BO", { day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit" }); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario no tiene permiso para ver las prioridades de pago." : (e && e.message) || String(e); }

    (function css() {
        if (document.getElementById("pp-css")) return;
        var s = document.createElement("style"); s.id = "pp-css";
        s.textContent = [
            ".pp { display:flex; flex-direction:column; gap:12px; }",
            ".pp-cab { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:baseline; gap:6px 14px; }",
            ".pp-cab h3, .pp-cab h2 { margin:0; } .pp-nota { font-size:12px; color:var(--kt-A4A8AF); margin:0; }",
            ".pp-kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:10px; }",
            ".pp-kpi { border:1px solid var(--kl-2B2E33); padding:10px 12px; display:flex; flex-direction:column; gap:3px; }",
            ".pp-kpi span { font-size:11px; letter-spacing:.06em; text-transform:uppercase; color:var(--kt-A4A8AF); } .pp-kpi b { font-size:20px; font-variant-numeric:tabular-nums; }",
            ".pp-kpi.is-fuerte { border-color:#E30613; border-left-width:4px; }",
            ".pp-lista { list-style:none; margin:0; padding:0; border:1px solid var(--kl-2B2E33); }",
            ".pp-lista li { display:grid; grid-template-columns:44px 1fr auto auto; gap:10px; align-items:center; padding:8px 10px; border-bottom:1px solid var(--kl-25272B); }",
            ".pp-lista li:last-child { border-bottom:0; }",
            ".pp-n { width:32px; height:32px; display:flex; align-items:center; justify-content:center; background:#E30613; color:#fff; font-weight:800; font-size:15px; }",
            ".pp-con b { display:block; } .pp-con small { color:var(--kt-A4A8AF); font-size:12px; }",
            ".pp-monto { font-variant-numeric:tabular-nums; font-weight:700; white-space:nowrap; text-align:right; }",
            ".pp-mov { display:flex; gap:4px; } .pp-mov button { min-width:30px; height:30px; background:transparent; color:inherit; border:1px solid var(--kl-3A3D42); cursor:pointer; font-size:14px; }",
            ".pp-mov button:disabled { opacity:.3; cursor:default; } .pp-mov button:hover:not(:disabled) { border-color:#E30613; }",
            ".pp-scroll { overflow:auto; max-height:560px; border:1px solid var(--kl-25272B); }",
            ".pp-tabla { border-collapse:collapse; width:100%; font-size:13px; }",
            ".pp-tabla th, .pp-tabla td { padding:7px 10px; border-bottom:1px solid var(--kl-25272B); text-align:left; vertical-align:middle; }",
            ".pp-tabla th { color:var(--kt-A4A8AF); font-weight:600; font-size:12px; text-transform:uppercase; letter-spacing:.04em; position:sticky; top:0; background:var(--kb-131417); z-index:1; }",
            ".pp-tabla .is-num { text-align:right; white-space:nowrap; font-variant-numeric:tabular-nums; }",
            ".pp-tabla tr.is-prio td { background:rgba(227,6,19,.08); } .pp-tabla tr.is-prio td:first-child { box-shadow:inset 3px 0 0 #E30613; }",
            ".pp-tabla tr.is-total td { font-weight:700; border-top:2px solid var(--kl-2B2E33); } .pp-tabla tr.is-arr td:first-child span { font-weight:700; }",
            ".pp-btn { background:transparent; color:inherit; border:1px solid var(--kl-3A3D42); padding:5px 10px; cursor:pointer; font-size:12px; white-space:nowrap; } .pp-btn:hover { border-color:#E30613; }",
            ".pp-btn.is-pagar { border-color:#2F5D46; color:var(--kt-6FBF95); } .pp-btn.is-pagar:hover { border-color:#6FBF95; background:rgba(111,191,149,.08); }",
            ".pp-pagados summary { cursor:pointer; font-size:13px; color:var(--kt-A4A8AF); padding:6px 0; } .pp-pagados[open] summary { margin-bottom:8px; }",
            ".pp-tabla tr.is-grupo td { color:var(--kt-A4A8AF); font-size:11px; letter-spacing:.06em; text-transform:uppercase; font-weight:700; background:var(--kb-1B1D21); }",
            ".pp-chk { display:inline-flex; align-items:center; gap:6px; cursor:pointer; white-space:nowrap; } .pp-chk input { width:18px; height:18px; accent-color:#E30613; }",
            ".pp-nro { display:inline-block; min-width:24px; padding:2px 6px; background:#E30613; color:#fff; font-weight:800; text-align:center; }",
            ".pp-vacio { border:1px dashed var(--kl-3A3D42); padding:16px; text-align:center; color:var(--kt-A4A8AF); }",
            ".pp-msg { font-size:12px; margin:0; } .pp-msg.is-bad { color:var(--kt-E5736B); } .pp-msg.is-ok { color:var(--kt-6FBF95); }",
            "@media (max-width:600px) { .pp-lista li { grid-template-columns:36px 1fr; } .pp-lista li .pp-monto, .pp-lista li .pp-mov { grid-column:2; justify-self:start; } }"
        ].join("\n");
        document.head.appendChild(s);
    })();

    /* Las cuentas por pagar salen de dos planillas enlazadas en Puntos de equilibrio: «Punto de equilibrio» (lo que se debe
       mes a mes, hasta hoy) y «Crowdfunding» (lo que queda por debitar a los inversionistas). */
    var ORIGENES = [["equilibrio", "Punto de equilibrio"], ["crowdfunding", "Crowdfunding"]];
    function leerUna(u) {
        return fetch(P.urlCsv(u) + "&_=" + Date.now(), { cache: "no-store" }).then(function (r) {
            var tipo = r.headers.get("content-type") || "";
            return r.text().then(function (t) { if (!r.ok || /html/i.test(tipo) || /^\s*<(!doctype|html)/i.test(t)) throw new Error("privada"); return { url: u, hoja: P.ordenar(P.csv(t)) }; });
        }).catch(function () { return { url: u, error: "No se pudo leer una planilla: tiene que estar compartida como «Cualquier persona con el enlace · Lector»." }; });
    }
    function leerPlanilla() {
        return refCfg().get().then(function (d) {
            var cfg = d.exists ? d.data() : {}, por = {}, hay = false;
            return Promise.all(ORIGENES.map(function (o) {
                var l = P.enlaces(cfg[o[0]] || ""); if (l.length) hay = true;
                return Promise.all(l.map(leerUna)).then(function (hs) { por[o[0]] = hs; });
            })).then(function () {
                if (!hay) return { sinEnlace: true, items: [] };
                var todas = [].concat(por.equilibrio || [], por.crowdfunding || []), items = deHojas(por), e = todas.filter(function (r) { return r.error; })[0];
                return { items: items, error: e && !items.length ? e.error : null };
            });
        });
    }
    /* por: { equilibrio: [hojas], crowdfunding: [hojas] } → lista: primero lo más viejo, en el orden de la planilla. */
    function deHojas(por) {
        var out = [], hoy = new Date();
        ORIGENES.forEach(function (o) {
            var l = [];
            ((por && por[o[0]]) || []).forEach(function (r) { if (r && r.hoja) l = l.concat(P.pagos(r.hoja, o[0].slice(0, 2) + (P.gidDe(r.url) || "0"), { hoy: hoy, moneda: PY ? "Gs" : "Bs" })); });
            l.forEach(function (p, i) { p.origen = o[1]; p._i = i; });
            l.sort(function (a, b) { return (a.fecha || "9") < (b.fecha || "9") ? -1 : (a.fecha || "9") > (b.fecha || "9") ? 1 : a._i - b._i; });
            out = out.concat(l.map(function (p) { delete p._i; return p; }));
        });
        return out;
    }

    /* contenedor: dónde se pinta. opts.hojas: función que devuelve las hojas ya leídas (Puntos de equilibrio no lee dos veces).
       opts.titulo: «h2» o «h3» según el tablero. */
    function montar(cont, opts) {
        opts = opts || {};
        var editable = CMFB.tieneRolPais("direccion") || CMFB.tieneRolPais("administracion");
        /* «Pagado» lo marcan Dirección, Administración y el contador */
        var paga = editable || CMFB.tieneRolPais("contabilidad");
        var S = { cargado: false, items: null, orden: [], pagados: {}, guardado: null, error: null, sinEnlace: false, msg: "", tono: "" };
        var H = opts.titulo || "h3";

        function cargar() {
            var pPrio = refPrio().get().then(function (d) { var x = d.exists ? d.data() : {}; S.orden = x.orden || []; S.pagados = x.pagados || {}; S.guardado = x; }, function (e) { S.error = errTxt(e); });
            var pItems;
            if (!editable) pItems = Promise.resolve();
            else if (opts.hojas) pItems = Promise.resolve().then(function () { var hs = opts.hojas(); if (hs) S.items = deHojas(hs); S.sinEnlace = opts.sinEnlace ? opts.sinEnlace() : false; var e = hs && [].concat(hs.equilibrio || [], hs.crowdfunding || []).filter(function (r) { return r.error; })[0]; S.error = e && !(S.items || []).length ? e.error : null; });
            else pItems = leerPlanilla().then(function (r) { S.items = r.items; S.sinEnlace = !!r.sinEnlace; S.error = r.error || null; }, function (e) { S.error = errTxt(e); });
            return Promise.all([pPrio, pItems]).then(function () {
                S.cargado = true; pintar();
                /* Si la planilla cambió, se actualiza la copia que ve el contador (sin tocar el orden). */
                if (editable && S.items && S.items.length && !S.error) {
                    var a = JSON.stringify(S.items.map(function (p) { return [p.k, p.concepto, p.grupo || "", p.monto, p.periodo || "", p.moneda || ""]; })),
                        b = JSON.stringify(((S.guardado && S.guardado.items) || []).map(function (p) { return [p.k, p.concepto, p.grupo || "", p.monto, p.periodo || "", p.moneda || ""]; }));
                    if (a !== b) guardar(true);
                }
            });
        }
        function lista() {   // la lista que se muestra: la de la planilla (quien edita) o la copia guardada (contador)
            if (editable && S.items) return S.items;
            return (S.guardado && S.guardado.items) || [];
        }
        function guardar(callado) {
            var items = lista(), porK = {};
            items.forEach(function (p) { porK[p.k] = p; });
            var d = {
                orden: S.orden, fecha: new Date().toISOString(), por: (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "",
                items: items.map(function (p) { return { k: p.k, concepto: p.concepto, grupo: p.grupo || "", monto: p.monto, moneda: p.moneda || "", col: p.col || "", periodo: p.periodo || "", fecha: p.fecha || "", origen: p.origen || "" }; }),
                /* las prioritarias que ya no están en la planilla se guardan igual, para no perderlas */
                viejas: S.orden.filter(function (k) { return !porK[k]; }).map(function (k) { return viejaDe(k); }).filter(Boolean)
            };
            if (!callado) { S.msg = "Guardando…"; S.tono = ""; pintarMsg(); }
            refPrio().set(d, { merge: true }).then(function () { S.guardado = Object.assign({}, S.guardado, d); if (callado) return; S.msg = "Guardado · " + fecha(d.fecha) + " · el contador ya ve este orden"; S.tono = "ok"; pintarMsg(); },
                function (e) { S.msg = errTxt(e); S.tono = "bad"; pintarMsg(); });
        }
        function viejaDe(k) {
            var g = S.guardado || {}, l = (g.items || []).concat(g.viejas || []);
            for (var i = 0; i < l.length; i++) if (l[i].k === k) return l[i];
            return null;
        }
        function itemDe(k) { var l = lista(); for (var i = 0; i < l.length; i++) if (l[i].k === k) return l[i]; return viejaDe(k); }
        function marcar(k, si) {
            var i = S.orden.indexOf(k);
            if (si && i < 0) S.orden.push(k); else if (!si && i >= 0) S.orden.splice(i, 1);
            guardar(); pintar();
        }
        /* Pagado: sale de la lista (y de los totales y el arrastre); queda en «Pagado» para deshacerlo si fue un error. */
        function pagar(p) {
            var x = { fecha: new Date().toISOString(), por: (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "", concepto: p.concepto, periodo: p.periodo || "", monto: p.monto, moneda: p.moneda || "", origen: p.origen || "" };
            S.pagados[p.k] = x; pintar();
            var d = { pagados: {} }; d.pagados[p.k] = x;
            refPrio().set(d, { merge: true }).then(function () { S.msg = "Pagado: " + p.concepto + (p.periodo ? " · " + p.periodo : ""); S.tono = "ok"; pintarMsg(); },
                function (e) { delete S.pagados[p.k]; pintar(); S.msg = errTxt(e); S.tono = "bad"; pintarMsg(); });
        }
        function deshacer(k) {
            var x = S.pagados[k]; delete S.pagados[k]; pintar();
            refPrio().update(new firebase.firestore.FieldPath("pagados", k), firebase.firestore.FieldValue.delete()).then(function () { S.msg = "Volvió a la lista de cuentas por pagar."; S.tono = "ok"; pintarMsg(); },
                function (e) { S.pagados[k] = x; pintar(); S.msg = errTxt(e); S.tono = "bad"; pintarMsg(); });
        }
        function mover(k, d) {
            var i = S.orden.indexOf(k), j = i + d; if (i < 0 || j < 0 || j >= S.orden.length) return;
            S.orden.splice(i, 1); S.orden.splice(j, 0, k); guardar(); pintar();
        }

        var msgEl = el("p", { class: "pp-msg", role: "status", "aria-live": "polite" });
        function pintarMsg() { msgEl.textContent = S.msg; msgEl.className = "pp-msg" + (S.tono ? " is-" + S.tono : ""); }
        function plata(n, m) { return (m ? m + " " : "") + P.fmt(Math.round((n || 0) * 100) / 100); }
        var MON = PY ? "Gs" : "Bs";
        function pagadoBtn(p) { return paga ? el("button", { type: "button", class: "pp-btn is-pagar", title: "Marcar como pagado", "aria-label": "Pagado: " + p.concepto + (p.periodo ? " " + p.periodo : ""), text: "✓ Pagado", onclick: function () { pagar(p); } }) : null; }

        function pintar() {
            cont.textContent = "";
            var w = el("div", { class: "pp" });
            w.appendChild(el("div", { class: "pp-cab" }, [el(H, { class: H === "h3" ? "cb-h3" : "", text: "Prioridades de pago · cuentas por pagar hasta hoy" })]));
            w.appendChild(el("p", { class: "pp-nota", text: editable
                ? "Todo lo que se debe hasta hoy: de «Punto de equilibrio», cada número de los meses que ya llegaron; de «Crowdfunding», lo que queda por debitar. Primero lo más viejo. Marcá «Prioritario» en lo que hay que pagar primero y ordenalo con ↑ ↓: queda numerado para el contador. Cuando se paga, «✓ Pagado» lo saca de la lista."
                : "Orden de pago que marcó Dirección o Administración. Pagá primero la 1, después la 2, y así. Cuando pagues, tocá «✓ Pagado»." }));
            cont.appendChild(w);
            if (!S.cargado) { w.appendChild(el("p", { class: "pp-nota", text: "Cargando…" })); return; }
            if (S.error && !lista().length) { w.appendChild(el("p", { class: "pp-msg is-bad", text: S.error })); return; }
            if (editable && S.items === null) { w.appendChild(el("p", { class: "pp-nota", text: "Leyendo la planilla…" })); return; }
            var todas = lista(), items = todas.filter(function (p) { return !S.pagados[p.k]; });
            if (!todas.length) {
                w.appendChild(el("p", { class: "pp-vacio", text: editable
                    ? (S.sinEnlace ? "Todavía no están enlazadas las planillas «Punto de equilibrio» y «Crowdfunding». Enlazalas en Puntos de equilibrio → «Enlazar planillas»." : "Las planillas se leyeron y no hay nada por pagar hasta hoy.")
                    : "Todavía no hay prioridades de pago marcadas." }));
                return;
            }
            var mon = function (p) { return p.moneda || MON; };
            var prio = S.orden.map(itemDe).filter(function (p) { return p && !S.pagados[p.k]; });
            var resto = items.filter(function (p) { return S.orden.indexOf(p.k) < 0; });
            w.appendChild(el("div", { class: "pp-kpis" }, [
                el("div", { class: "pp-kpi is-fuerte" }, [el("span", { text: "Prioritarias" }), el("b", { text: P.textoMonedas(prio) }), el("small", { class: "pp-nota", text: prio.length + (prio.length === 1 ? " cuenta" : " cuentas") })]),
                el("div", { class: "pp-kpi" }, [el("span", { text: "Por pagar hasta hoy" }), el("b", { text: P.textoMonedas(items) }), el("small", { class: "pp-nota", text: items.length + " cuentas" })]),
                el("div", { class: "pp-kpi" }, [el("span", { text: "Resto" }), el("b", { text: P.textoMonedas(resto) }), el("small", { class: "pp-nota", text: resto.length + " sin prioridad" })])
            ]));
            /* 1) Las prioritarias, numeradas */
            if (!prio.length) w.appendChild(el("p", { class: "pp-vacio", text: editable ? "Ninguna marcada como prioritaria todavía. Marcalas en la lista de abajo." : "Todavía no hay prioridades de pago marcadas." }));
            else w.appendChild(el("ol", { class: "pp-lista", "aria-label": "Orden de pago" }, prio.map(function (p, i) {
                var falta = editable && S.items && !S.items.some(function (x) { return x.k === p.k; });
                return el("li", {}, [el("span", { class: "pp-n", text: String(i + 1) }),
                    el("span", { class: "pp-con" }, [el("b", { text: p.concepto }), el("small", { text: [p.periodo, p.grupo, p.origen, falta ? "ya no está en la planilla" : ""].filter(Boolean).join(" · ") })]),
                    el("span", { class: "pp-monto", text: plata(p.monto, mon(p)) }),
                    el("span", { class: "pp-mov" }, [pagadoBtn(p)].concat(editable ? [
                        el("button", { type: "button", title: "Subir", "aria-label": "Subir " + p.concepto, text: "↑", disabled: i === 0, onclick: function () { mover(p.k, -1); } }),
                        el("button", { type: "button", title: "Bajar", "aria-label": "Bajar " + p.concepto, text: "↓", disabled: i === prio.length - 1, onclick: function () { mover(p.k, 1); } }),
                        el("button", { type: "button", title: "Quitar de prioritarias", "aria-label": "Quitar " + p.concepto, text: "✕", onclick: function () { marcar(p.k, false); } })
                    ] : []))]);
            })));
            /* 2) Lo que venimos arrastrando: cada cuenta con la suma de todos los meses que se deben */
            var arr = {}, ordenA = [];
            items.forEach(function (p) {
                if (!p.periodo) return;
                var k = (p.origen || "") + "|" + P.norm(p.concepto) + "|" + mon(p);
                if (!arr[k]) { arr[k] = { concepto: p.concepto, grupo: p.grupo, origen: p.origen, moneda: mon(p), meses: [], total: 0, ks: [] }; ordenA.push(k); }
                arr[k].meses.push(p.periodo); arr[k].total += p.monto; arr[k].ks.push(p.k);
            });
            if (ordenA.length) {
                var filasA = ordenA.map(function (k) { return arr[k]; }).sort(function (a, b) { return b.meses.length - a.meses.length || b.total - a.total; });
                w.appendChild(el("div", { class: "pp-cab" }, [el(H === "h3" ? "h4" : "h3", { style: "margin:0;font-size:13px;letter-spacing:.06em;text-transform:uppercase", text: "Lo que venimos arrastrando" }), el("span", { class: "pp-nota", text: "Suma de todos los meses que se deben de cada cuenta" })]));
                w.appendChild(el("div", { class: "pp-scroll" }, [el("table", { class: "pp-tabla" }, [
                    el("thead", {}, [el("tr", {}, [el("th", { text: "Cuenta" }), el("th", { class: "is-num", text: "Meses" }), el("th", { text: "Desde" }), el("th", { class: "is-num", text: "Total acumulado" }), editable ? el("th", { text: "" }) : null])]),
                    el("tbody", {}, filasA.map(function (x) {
                        var todasP = x.ks.every(function (k) { return S.orden.indexOf(k) >= 0; });
                        return el("tr", { class: x.meses.length > 1 ? "is-arr" : "" }, [
                            el("td", {}, [el("span", { text: x.concepto }), el("small", { class: "pp-nota", style: "display:block", text: [x.grupo, x.origen].filter(Boolean).join(" · ") })]),
                            el("td", { class: "is-num", text: String(x.meses.length) }),
                            el("td", { text: x.meses[0] + (x.meses.length > 1 ? " → " + x.meses[x.meses.length - 1] : "") }),
                            el("td", { class: "is-num", text: plata(x.total, x.moneda) }),
                            editable ? el("td", {}, [el("button", { type: "button", class: "pp-btn", text: todasP ? "Quitar prioridad" : "Priorizar todos los meses", onclick: function () {
                                if (todasP) S.orden = S.orden.filter(function (k) { return x.ks.indexOf(k) < 0; }); else x.ks.forEach(function (k) { if (S.orden.indexOf(k) < 0) S.orden.push(k); });
                                guardar(); pintar(); } })]) : null]);
                    }).concat([el("tr", { class: "is-total" }, [el("td", { text: "Total" }), el("td"), el("td"), el("td", { class: "is-num", text: P.textoMonedas(filasA.map(function (x) { return { moneda: x.moneda, monto: x.total }; })) }), editable ? el("td") : null])]))])]));
            }
            /* 3) Todas las cuentas, por origen y mes, con su subtotal */
            var tb = el("tbody"), grupo = null, conMes = items.some(function (p) { return p.periodo; });
            var claveG = function (q) { return [q.origen, conMes ? q.periodo : q.grupo].filter(Boolean).join(" · "); };
            items.forEach(function (p) {
                var gr = claveG(p);
                if (gr !== grupo) { grupo = gr; if (grupo) tb.appendChild(el("tr", { class: "is-grupo" }, [el("td", { colspan: "2", text: grupo }), el("td", { class: "is-num", colspan: "2", text: P.textoMonedas(items.filter(function (q) { return claveG(q) === gr; })) })])); }
                var n = prio.indexOf(p);
                var chk = editable ? el("label", { class: "pp-chk" }, [el("input", { type: "checkbox", checked: n >= 0, onchange: function (e) { marcar(p.k, e.target.checked); } }), n >= 0 ? el("span", { class: "pp-nro", text: String(n + 1) }) : el("span", { class: "pp-nota", text: "Prioritario" })])
                    : (n >= 0 ? el("span", { class: "pp-nro", text: String(n + 1) }) : el("span", { class: "pp-nota", text: "—" }));
                tb.appendChild(el("tr", { class: n >= 0 ? "is-prio" : "" }, [el("td", {}, [chk]),
                    el("td", {}, [el("span", { text: p.concepto }), el("small", { class: "pp-nota", style: "display:block", text: [conMes ? p.grupo : "", conMes ? "" : p.periodo].filter(Boolean).join(" · ") || null })]),
                    el("td", { class: "is-num", text: plata(p.monto, mon(p)) }), el("td", {}, [pagadoBtn(p)])]));
            });
            if (items.length) w.appendChild(el("div", { class: "pp-scroll" }, [el("table", { class: "pp-tabla" }, [el("thead", {}, [el("tr", {}, [el("th", { text: editable ? "Prioridad" : "N°" }), el("th", { text: "Cuenta (detalle)" }), el("th", { class: "is-num", text: "Monto" }), el("th", { text: "" })])]), tb])]));
            else w.appendChild(el("p", { class: "pp-vacio", text: "Todo pagado hasta hoy." }));
            /* 4) Lo pagado (para deshacer si fue un error) */
            var pag = Object.keys(S.pagados).map(function (k) { return Object.assign({ k: k }, S.pagados[k]); }).sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
            if (pag.length) {
                var det = el("details", { class: "pp-pagados" }, [el("summary", { text: "Pagado (" + pag.length + ") · " + P.textoMonedas(pag.map(function (x) { return { moneda: x.moneda || MON, monto: x.monto }; })) })]);
                det.appendChild(el("div", { class: "pp-scroll", style: "max-height:320px" }, [el("table", { class: "pp-tabla" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Cuenta" }), el("th", { class: "is-num", text: "Monto" }), el("th", { text: "Pagado" }), el("th", { text: "" })])]),
                    el("tbody", {}, pag.slice(0, 60).map(function (x) { return el("tr", {}, [el("td", {}, [el("span", { text: x.concepto || "" }), el("small", { class: "pp-nota", style: "display:block", text: [x.periodo, x.origen].filter(Boolean).join(" · ") })]),
                        el("td", { class: "is-num", text: plata(x.monto, x.moneda || MON) }), el("td", { class: "pp-nota", text: fecha(x.fecha) + (x.por ? " · " + x.por : "") }),
                        el("td", {}, [paga ? el("button", { type: "button", class: "pp-btn", text: "Deshacer", onclick: function () { deshacer(x.k); } }) : null])]); }))])]));
                w.appendChild(det);
            }
            var g = S.guardado;
            if (!editable && g && g.fecha) w.appendChild(el("p", { class: "pp-nota", text: "Lista actualizada " + fecha(g.fecha) + (g.por ? " · " + g.por : "") }));
            w.appendChild(msgEl); pintarMsg();
        }

        pintar();
        return { recargar: cargar, ready: cargar() };
    }

    /* Para los tableros (Administración, Contabilidad): pinta en el bloque con ese id cuando hay sesión.
       Lo ven Dirección, Administración y Contabilidad; a los demás el bloque no les aparece. */
    function auto(id) {
        var c = document.getElementById(id); if (!c || !window.CMFB) return;
        CMFB.listo.then(function () {
            var ve = CMFB.sesionVigente() && ["direccion", "administracion", "contabilidad"].some(function (r) { return CMFB.tieneRolPais(r); });
            if (!ve) { c.innerHTML = '<h3 class="cb-h3">Prioridades de pago</h3><p class="cb-note">Para ver el orden de pago, entrá con tu usuario del ERP desde el centro de mando.</p>'; return; }
            montar(c, { titulo: "h3" });
        });
    }

    window.PE_PAGAR = { montar: montar, deHojas: deHojas, auto: auto };
})();
