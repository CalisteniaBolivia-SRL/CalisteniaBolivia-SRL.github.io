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

    var NUEVAS = window.PY_SOLO === "nuevas";   // el módulo «Vender franquicias nuevas» usa esta misma base
    var MIGRA = window.PY_SOLO === "migracion";   // y también el módulo «Migración a franquicia»
    var CONSTR = (window.PY_SOLO === "construir" || window.PY_SOLO === "plan") && window.CONSTRUIR_UI;   // y «Construir y vender» (construir.js) y «Plan de expansión» (plan-expansion.js)
    var VER = (location.hash || "").slice(1);   // construir-vender.html#cv_ritmo abre esa pestaña
    var S = { vista: CONSTR ? (CONSTR.TABS.filter(function (x) { return x[0] === VER; })[0] || CONSTR.TABS[0])[0] : NUEVAS ? "crecer" : MIGRA ? "migracion" : "limpio", cfg: {}, res: null, resErr: null, cf: null, cfErr: null, ing: null, ingErr: null, hist: {}, aj: E.ajustes({}), anio: null, detA: {}, cxA: {}, grA: {}, listo: false, paq: {}, snk: {}, suc: null, costoSede: null, cosTab: null, fuentes: {}, abre: {}, mesA: {}, planA: {} };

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
        var FR = window.FRANQ, vistos = {}, inv = []; S.prest = []; S.inv = null;
        return Promise.all(l.map(function (u) { return traer(P.urlCsv(u)).then(function (g) {
                /* la lista de préstamos (una fila por préstamo), para simular qué se paga con la venta de las sucursales */
                if (FR && FR.prestamos) { var pr = FR.prestamos(g); pr.lista.forEach(function (x) { if (!vistos[x.id]) { vistos[x.id] = 1; S.prest.push(x); } });
                    /* la planilla de inversionistas (la misma lista que muestra Puntos de equilibrio) */
                    if (!pr.lista.length) inv.push(P.inversionistas(g)); }
                /* «Total invertido» tal cual lo muestra Puntos de equilibrio (con varias pestañas, la más completa) */
                var cl = P.ordenar(g).claves, ti = cl.filter(function (x) { return x.t === "Total invertido"; })[0]; if (ti && !(S.inv && S.inv.n >= ti.n)) S.inv = ti;
                return cl;
            }, function (e) { S.cfErr = e.message; return []; }); }))
            .then(function (r) { if (!S.prest.length) S.prest = P.unirInversionistas(inv); S.cf = [].concat.apply([], r); if (S.cf.length) S.cfErr = null; });
    }
    /* Ingresos reales desde que arrancó el sistema: un año por consulta (el sistema no da más de 366 días); los años
       cerrados quedan guardados en este navegador. Bolivia suma snacks y alquileres del ERP (bo_snack_mes); Paraguay ya
       los trae en sus ventas. También: lo cobrado por sucursal este mes y el anterior, y el costo de cada sede. */
    var INI = PY ? ((window.PY_VENTAS && PY_VENTAS.INICIO) || "2026-04-01") : "2021-08-01";
    function p2(n) { return (n < 10 ? "0" : "") + n; }
    function diasMes(k) { return new Date(+k.slice(0, 4), +k.slice(5, 7), 0).getDate(); }
    function conTiempo(p, ms) { return Promise.race([p, new Promise(function (_, no) { setTimeout(function () { no(new Error("el sistema tardó demasiado")); }, ms); })]); }
    function ventas(a) { return conTiempo(CM.llamar("reporte_ventas", a), 90000).then(function (r) { if (typeof r === "string") r = JSON.parse(r); return r && r.result && !r.filas ? r.result : r; }); }
    function leerIngresos() {
        if (!window.CM || !CM.llamar) { S.ingErr = "No hay conexión con el sistema."; return Promise.resolve(); }
        if (!PY && CM.conSesion && !CM.conSesion()) { S.ingErr = "Falta conectar Calistenia en este navegador: entrá una vez a Calistenia Company › Bolivia desde el portal."; return Promise.resolve(); }
        var hoy = hoyISO(), mk = hoy.slice(0, 7), yH = +hoy.slice(0, 4), y0 = +INI.slice(0, 4), ck = "py_ing_v1_" + (PY ? "py" : "bo"), cache = {};
        try { cache = JSON.parse(localStorage.getItem(ck) || "{}") || {}; } catch (e) {}
        var anios = []; for (var y = y0; y <= yH; y++) anios.push(y);
        var porAnio = Promise.all(anios.map(function (y) {
            if (y < yH && cache[y]) return Promise.resolve(cache[y]);
            return ventas({ desde: y === y0 ? INI : y + "-01-01", hasta: y === yH ? hoy : y + "-12-31", agrupar_por: "mes" }).then(P.ingresosDe);
        }));
        var ak = P.sumarMes(mk, -1);
        var suc = Promise.all([ventas({ desde: mk + "-01", hasta: hoy, agrupar_por: "sucursal" }), ventas({ desde: ak + "-01", hasta: ak + "-" + p2(diasMes(ak)), agrupar_por: "sucursal" })])
            .then(function (a) { return { mes: (a[0] && a[0].filas) || [], ant: (a[1] && a[1].filas) || [] }; }, function () { return null; });
        /* lo cobrado por sucursal en cada uno de los últimos 12 meses cerrados (misma memoria que el tablero «Sedes») */
        var ck12 = "sedes_m12_" + (PY ? "py" : "bo"), c12 = {}; try { c12 = JSON.parse(localStorage.getItem(ck12) || "{}") || {}; } catch (e) {}
        var m12 = []; for (var i = 1; i <= 12; i++) m12.push(P.sumarMes(mk, -i));
        var suc12 = Promise.all(m12.map(function (k) {
            if (c12[k]) return Promise.resolve(c12[k]);
            return ventas({ desde: k + "-01", hasta: k + "-" + p2(diasMes(k)), agrupar_por: "sucursal" }).then(function (r) {
                if (!r || !r.filas) return null; var f = r.filas.map(function (x) { return { grupo: x.grupo, total: Number(x.total) || 0 }; }); c12[k] = f; return f;
            }, function () { return null; });
        })).then(function (l) {
            var g = {}; m12.forEach(function (k) { if (c12[k]) g[k] = c12[k]; }); try { localStorage.setItem(ck12, JSON.stringify(g)); } catch (e) {}
            var o = {}; l.forEach(function (fs) { (fs || []).forEach(function (f) { var k = P.norm(f.grupo), v = Number(f.total) || 0; if (!k || !(v > 0)) return; var x = o[k] || (o[k] = { suma: 0, n: 0, nombre: String(f.grupo).trim() }); x.suma += v; x.n++; }); });
            Object.keys(o).forEach(function (k) { o[k].prom = Math.round(o[k].suma / o[k].n); });
            return { prom: o, desde: m12[11], hasta: m12[0] };
        }, function () { return null; });
        var snk = PY ? Promise.resolve({}) : db().collection("bo_snack_mes").get().then(function (q) { var o = {}; q.forEach(function (d) { var x = d.data() || {}; o[d.id] = (Number(x.snacks) || 0) + (Number(x.alquileres) || 0); }); return o; }, function () { return {}; });
        var costo = db().collection((PY ? "py_" : "") + "sede_costo").doc("planilla").get().then(function (d) { return d.exists ? d.data() : null; }, function () { return null; });
        return Promise.all([porAnio, snk, suc, costo, suc12]).then(function (a) {
            var m = {}, paq = {};
            a[0].forEach(function (o, i) { if (anios[i] < yH) cache[anios[i]] = o; Object.keys(o).forEach(function (k) { paq[k] = o[k]; m[k] = (m[k] || 0) + o[k]; }); });
            Object.keys(a[1]).forEach(function (k) { if (k <= mk && k >= INI.slice(0, 7)) m[k] = (m[k] || 0) + a[1][k]; });
            try { localStorage.setItem(ck, JSON.stringify(cache)); } catch (e) {}
            S.ing = m; S.paq = paq; S.snk = a[1]; S.suc = a[2]; S.costoSede = a[3]; if (S.suc) S.suc.p12 = a[4];
            S.ingErr = Object.keys(m).length ? null : (PY ? "Todavía no llegan las ventas de Paraguay." : "El sistema no devolvió ventas.");
        }, function (e) { S.ing = {}; S.ingErr = errTxt(e); });
    }
    /* Costo real de cada mes: de cada pestaña (1.Alquileres … 9.Finiquito) y de su «Historial», lo más alto que se vio
       (la planilla pone en 0 lo que ya se pagó). Se guarda en (py_)pe_config/meses hasta el mes de hoy. */
    function grilla(u) { return fetch(u + "&_=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) { return /^\s*<(!doctype|html)/i.test(t) ? [] : P.csv(t); }, function () { return []; }); }
    function esResumen(g) { return /^detalle$/i.test(String(((g || [])[0] || [])[0] || "").trim()); }
    /* igual que grilla, pero avisa si el archivo no abre con el enlace (privado) */
    function hojaDe(u) { return fetch(u + "&_=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : null; }).then(function (t) { return t == null || /^\s*<(!doctype|html)/i.test(t) ? { g: [], cerrada: true } : { g: P.csv(t) }; }, function () { return { g: [], cerrada: true }; }); }
    function leerCostosTab() {
        var l = P.enlaces(S.cfg.equilibrio || ""); if (!l.length) { S.cosTab = null; return Promise.resolve(); }
        var hoy = new Date(), mk = hoyISO().slice(0, 7); S.fuentes = {}; S.cerradas = {};
        var guardado = ref("historiales").get().then(function (d) { var t = (d.exists && d.data().tabs) || {}, o = {}; Object.keys(t).forEach(function (k) { try { o[k] = { g: JSON.parse(t[k].g), fecha: t[k].fecha || "" }; } catch (e) {} }); return o; }, function () { return {}; });
        var tabs = guardado.then(function (carg) { S.cargado = carg; return Promise.all(P.TABS_PE.map(function (t) {
            return grilla(P.urlTab(l[0], t)).then(function (g) {
                var out = [], fu = S.fuentes[t] = [], sumar = function (x, dat) { out.push({ tab: t, meses: P.costosTab(x, hoy) }); fu.push(Object.assign({ g: x }, dat || {})); };
                var hay = g.length && !esResumen(g); if (hay) sumar(g);
                if (carg[t]) sumar(carg[t].g, { hist: true, cargado: true });
                if (!hay) return out;
                var ar = /sueldo/i.test(t) ? P.areasDe(g).filter(function (a) { return !/^detalle$/i.test(a.area); }) : [];
                /* sueldos: el «Resumen» de cada área; lo demás: el «Historial» del archivo de detalle */
                var sueldos = !ar.length ? null : Promise.all(ar.map(function (a) { return hojaDe(P.urlTab(a.url, "Resumen")).then(function (h) { if (h.cerrada) (S.cerradas[t] = S.cerradas[t] || []).push({ url: a.url, n: a.area }); return { area: a.area, g: h.g }; }); }))
                    .then(function (as) { var x = P.sueldosHistorial(g, as, hoy); if (x) sumar(x, { hist: true }); });
                var urls = ar.length ? [] : P.detallesDe(g);
                return Promise.all([sueldos].concat(urls.map(function (u) { return Promise.all(P.HIST_PE.map(function (h) { return hojaDe(P.urlTab(u, h)); })).then(function (hs) {
                    if (hs.every(function (h) { return h.cerrada; })) { (S.cerradas[t] = S.cerradas[t] || []).push({ url: u, n: "" }); return; }
                    hs.forEach(function (h) { if (h.g.length && !esResumen(h.g) && E.mismaLista(P, g, h.g, mk, hoy)) sumar(h.g, { hist: true }); });
                }); }))).then(function () { return out; });
            });
        })); });
        return Promise.all([tabs, ref("meses").get().then(function (d) { return d.exists ? (d.data().meses || {}) : {}; }, function () { return {}; })]).then(function (a) {
            var u = P.unirCostos([].concat.apply([], a[0]), a[1]); S.cosTab = u;
            var g = {}; Object.keys(u).forEach(function (k) { if (k <= mk) g[k] = u[k]; });
            if (Object.keys(g).length && JSON.stringify(g) !== JSON.stringify(a[1])) ref("meses").set({ meses: g, fecha_mod: new Date().toISOString(), por: (window.CM_USUARIO && CM_USUARIO.nombre) || "" }).catch(function () {});
        }, function () { S.cosTab = null; });
    }
    /* ---------- historial de egresos, rubro por rubro y mes por mes: para controlar de dónde sale el proyectado ---------- */
    function guardarHistorial(texto, tab, aviso) {
        var decir = function (t, c) { aviso.textContent = t; aviso.className = "op-msg " + (c || ""); }, r = P.leerHistoriales(texto, tab, new Date()), ks = Object.keys(r.tabs);
        if (!ks.length) { decir("No encontré una tabla con los meses en la primera fila. Copiá la hoja «Historial» completa, con sus títulos.", "is-warn"); return; }
        var otra = ks.filter(function (t) { var f = (S.fuentes && S.fuentes[t] || []).filter(function (x) { return !x.hist; })[0]; return f && !E.mismaLista(P, f.g, r.tabs[t], hoyISO().slice(0, 7), new Date()); });
        if (otra.length) { decir("Esa hoja no parece ser la de «" + otra.map(nomTab).join("», «") + "»: los renglones no coinciden con los de la planilla. No se guardó nada.", "is-warn"); return; }
        var d = {}; ks.forEach(function (t) { d[t] = { g: JSON.stringify(r.tabs[t]), fecha: new Date().toISOString(), por: (window.CM_USUARIO && CM_USUARIO.nombre) || "" }; });
        decir("Guardando…");
        ref("historiales").set({ tabs: d }, { merge: true }).then(leerCostosTab).then(function () { var y = window.scrollY; pintar(); window.scrollTo(0, y); msg("Historial cargado: " + ks.map(nomTab).join(", ") + "." + (r.mal.length ? " No se pudo leer: " + r.mal.join(", ") + "." : ""), r.mal.length ? "warn" : "ok"); }, function (e) { decir(errTxt(e), "is-bad"); });
    }
    function vistaHistorial(mk) {
        var ks = []; for (var i = 11; i >= 0; i--) ks.push(P.sumarMes(mk, -i));
        var R = {}; ks.forEach(function (k) { R[k] = rubrosMes(k); });
        var filas = P.TABS_PE.filter(function (t) { return ks.some(function (k) { return R[k][t] > 0; }); }), total = function (k, f) { return P.TABS_PE.filter(f).reduce(function (s, t) { return s + (R[k][t] || 0); }, 0); };
        var falta = P.TABS_PE.filter(function (t) { return (S.cerradas || {})[t] && !(S.cargado || {})[t]; });
        var tr = function (n, val, cls, nota) { return el("tr", { class: cls || "" }, [el("td", {}, [n, nota ? el("small", { class: "py-soloFalta", text: nota }) : null])].concat(ks.map(function (k) { var v = val(k); return el("td", { text: v > 0 ? fmt(v) : "—" }); }))); };
        var w = el("section", { class: "op-card", id: "py-historial" }, [el("div", { class: "py-cab" }, [el("h2", { text: "Historial de egresos · mes por mes" }), el("span", { class: "op-muted", text: "El costo completo de cada mes, también lo que ya se pagó. Con esto se arma el proyectado." })]),
            el("div", { class: "py-scroll", style: "margin-top:10px" }, [el("table", { class: "py-tabla" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Egreso" })].concat(ks.map(function (k) { return el("th", { text: nomMes(k) }); })))]),
                el("tbody", {}, filas.map(function (t) { return tr(nomTab(t), function (k) { return R[k][t]; }, "", falta.indexOf(t) >= 0 ? "Solo lo pendiente" : (S.cargado || {})[t] ? "Cargado el " + String(S.cargado[t].fecha).slice(0, 10).split("-").reverse().join("/") : ""); })
                    .concat([tr("Total de sucursales", function (k) { return total(k, function (t) { return P.PISO_SUC.indexOf(t) >= 0; }); }, "is-total"), tr("Total con responsabilidades", function (k) { return total(k, function () { return true; }); }, "is-total")]))])])]);
        if (falta.length) w.setAttribute("data-res", falta.length === 1 ? "Falta 1 archivo" : "Faltan " + falta.length + " archivos");
        if (falta.length) w.appendChild(el("div", { class: "op-msg is-warn", style: "margin-top:10px" }, [el("p", { style: "margin:0 0 6px", text: "Estos archivos son privados y el tablero no puede abrir su «Historial». De ellos solo se ve lo que falta pagar, así que sus meses quedan incompletos:" }),
            el("ul", { style: "margin:0;padding-left:18px" }, falta.map(function (t) { return el("li", {}, [nomTab(t) + " "].concat(S.cerradas[t].map(function (x) { return el("a", { href: x.url, target: "_blank", rel: "noopener", text: (x.n || "Abrir") + " ↗ " }); }))); }))]));
        var av = el("p", { class: "op-msg", role: "status" }), ar = el("input", { type: "file", accept: ".csv,.txt", id: "py-hist-arch" }), sl = el("select", { id: "py-hist-tab" }, P.TABS_PE.map(function (t) { return el("option", { value: t, text: nomTab(t), selected: t === (falta[0] || P.TABS_PE[0]) ? "selected" : null }); })), tx = el("textarea", { id: "py-hist-txt", rows: "4", placeholder: "Pegá acá la hoja «Historial» copiada de Google Sheets (con los títulos de los meses)" });
        ar.addEventListener("change", function () { var f = ar.files && ar.files[0]; if (!f) return; var fr = new FileReader(); fr.onload = function () { guardarHistorial(fr.result, null, av); ar.value = ""; }; fr.readAsText(f); });
        w.appendChild(el("details", { class: "py-hist-carga" }, [el("summary", { text: "Cargar historial" }), el("label", {}, [el("span", { text: "Un archivo con todos los historiales" }), ar]),
            el("label", {}, [el("span", { text: "O una sola hoja, copiada y pegada" }), sl]), tx, el("button", { type: "button", class: "op-btn is-fuerte", id: "py-hist-ok", text: "Guardar esta hoja", onclick: function () { guardarHistorial(tx.value, sl.value, av); } }), av,
            el("small", { class: "op-muted", text: "Queda guardado solo para este país y lo ven Dirección y Administración. Si se vuelve a cargar una hoja, reemplaza a la anterior." })]));
        return w;
    }
    /* Egresos de cada versión: de cada mes, lo más alto entre la pestaña resumen y lo leído de las pestañas. */
    function egresosDe(modo) {
        var m = E.egresos(S.res, modo), ps = S.cosTab ? P.pisos(S.cosTab) : {}, mk = hoyISO().slice(0, 7);
        Object.keys(ps).forEach(function (k) { if (k > mk) return; var v = Math.round((ps[k].suc + (modo === "normal" ? ps[k].resp : 0)) * 100) / 100; if (!(m[k] >= v)) m[k] = v; });
        return m;
    }
    /* Lo que termina (préstamos por pagar y finiquitos; proveedores temporales), por mes: no se proyecta para siempre. */
    function cuotasDe(re) {
        var m = {};
        ((S.res && S.res.rubros) || []).forEach(function (r) { if (re.test(E.norm(r.nombre))) Object.keys(r.porMes).forEach(function (k) { m[k] = (m[k] || 0) + r.porMes[k]; }); });
        Object.keys(S.cosTab || {}).forEach(function (k) { var v = 0; Object.keys(S.cosTab[k]).forEach(function (t) { if (re.test(E.norm(t))) v += S.cosTab[k][t]; }); if (v > (m[k] || 0)) m[k] = v; });
        return m;
    }
    /* Proveedores temporales: lo que trae la planilla de cada mes y, en los que vienen, cada proveedor hasta su último mes. */
    function temporalesDe(mk) {
        var m = cuotasDe(/temporal/), t = P.TABS_PE.filter(function (x) { return /temporal/i.test(x); })[0], fu = (S.fuentes && S.fuentes[t]) || [], ms = [];
        fu.forEach(function (f) { for (var i = 0; i < 3; i++) ms.push(E.renglones(P, f.g, P.sumarMes(mk, -i), new Date())); });
        S.temps = E.listaTemporales(ms, S.tempG, S.aj.fin_prov, mk);
        if (fu.length && JSON.stringify(S.temps) !== JSON.stringify(S.tempG || [])) { S.tempG = S.temps; ref("proyectado").set({ temporales: S.temps }, { merge: true }).catch(function () {}); }
        var plan = E.planTemporales(S.temps, S.aj.fin_prov, mk); Object.keys(plan).forEach(function (k) { if (!(m[k] >= plan[k])) m[k] = plan[k]; });
        return m;
    }
    function leerGuardado() {
        var fr = db().collection((PY ? "py_" : "") + "fr_franquicia").doc("_modelo").get().then(function (d) { S.frModelo = d.exists ? d.data() : null; }, function () { S.frModelo = null; });
        return Promise.all([fr, ref("proyectado").get().then(function (d) { var x = d.exists ? d.data() : {}; S.hist = x.historial || {}; S.aj = E.ajustes(x.ajustes || {}); S.mig = conNuevas(x.migracion || {}, x.nuevas); S.tempG = x.temporales || []; }, function () {})]);
    }
    /* Cuántas sucursales pasan a franquicia: las que venden (sin la oficina). */
    /* La planilla de egresos para administrar las franquicias: los renglones salen solos de la planilla «Punto de equilibrio»
       (E.central); lo que Dirección cambia (aj) y lo que agrega (extra) se guarda con la simulación. */
    var SUGERIDOS = ["Supervisión y visitas a las sucursales", "Contador y abogado", "Marketing de la marca", "Movilidad"];
    function planillaCentral() {
        var g = S.mig || {}, aj = {}, num = function (v) { v = Number(v); return isFinite(v) && v > 0 ? v : 0; }; (g.planilla_aj || []).forEach(function (x) { aj[x.k] = num(x.m); });
        var auto = E.central(P, S.fuentes, hoyISO().slice(0, 7), new Date()).map(function (x) { return Object.assign({}, x, { de: x.m, m: aj[x.k] != null ? aj[x.k] : x.m }); });
        var extra = (g.planilla_extra || SUGERIDOS.map(function (c) { return { c: c, m: 0 }; })).map(function (x) { return { c: String(x.c || ""), m: num(x.m) }; });
        return { auto: auto, extra: extra, total: Math.round(auto.concat(extra).reduce(function (s, x) { return s + x.m; }, 0) * 100) / 100 };
    }
    function contarSedes() {
        var p12 = S.suc && S.suc.p12 && S.suc.p12.prom;
        /* solo las que siguen vendiendo (este mes o el anterior): una sucursal cerrada no se vende */
        var act = {}; ((S.suc && S.suc.mes) || []).concat((S.suc && S.suc.ant) || []).forEach(function (f) { if (Number(f.total) > 0) act[P.norm(f.grupo)] = 1; });
        if (p12) { var n = Object.keys(p12).filter(function (k) { return !/oficina/.test(k) && p12[k].prom > 0 && (act[k] || !Object.keys(act).length); }).length; if (n) return n; }
        if (S.suc && S.suc.mes) { var m = S.suc.mes.filter(function (f) { return !/oficina/i.test(f.grupo || "") && Number(f.total) > 0; }).length; if (m) return m; }
        return S.costoSede && S.costoSede.sedes ? Object.keys(S.costoSede.sedes).filter(function (k) { return !/oficina/.test(k); }).length : 0;
    }
    /* El mismo dólar que Crowdfunding en Puntos de equilibrio (P.TC, banco central), siempre: ni de Ajustes ni de la planilla. */
    function tcHoy() { return P.TC.v > 0 ? P.TC.v : (PY ? 7300 : 6.96); }
    /* Bancos y terceros: de la planilla, con el saldo que Dirección corrige (otras_aj) y las deudas que agrega (otras_extra). */
    function otrasDe(c) {
        var g = S.mig || {}, aj = {}, mk = hoyISO().slice(0, 7), desde = c.mes && c.mes >= mk ? c.mes : P.sumarMes(mk, 1); (g.otras_aj || []).forEach(function (x) { aj[x.k] = Number(x.m) || 0; });
        var l = E.otrasDeudas(P, S.fuentes, mk, desde, new Date(), S.temps, S.aj.fin_prov);
        /* si la planilla de equilibrio no trae bancos, los que figuren en la de crowdfunding */
        if (!l.some(function (x) { return x.tipo === "banco"; })) E.pagoDeuda(S.prest || [], 0, c.tc, 0).lista.forEach(function (x) { if (x.enPE) l.unshift({ k: "c_" + E.norm(x.acreedor), tipo: "banco", n: x.acreedor, saldo: x.deuda, fecha: "", cuota: 0 }); });
        var no = g.otras_no || [];
        l.forEach(function (x) { x.no = no.indexOf(x.k) >= 0; x.de = x.saldo; if (x.tipo === "banco" && aj[x.k] != null) x.saldo = aj[x.k]; });
        return l.concat((g.otras_extra || []).map(function (x, i) { return { k: "x" + i, i: i, tipo: "tercero", extra: true, no: !!x.no, n: String(x.c || ""), saldo: Number(x.m) > 0 ? Number(x.m) : 0 }; }));
    }
    function migCfg() {
        var c = E.migracionCfg(S.mig || {}, S.frModelo || {});
        if (!(Number((S.mig || {}).sedes) > 0)) c.sedes = contarSedes();
        c.tc = tcHoy(); c.central_mes = planillaCentral().total; c.otras = otrasDe(c);
        return c;
    }

    /* ---------- armar las tres versiones ---------- */
    function armar() {
        var hoy = hoyISO();
        var u = E.unirHistorial(S.hist, hoy, S.ing || {}, { limpio: egresosDe("limpio"), normal: egresosDe("normal") });
        if (u.cambio) { S.hist = u.historial; ref("proyectado").set({ historial: u.historial, fecha_hist: new Date().toISOString() }, { merge: true }).catch(function () {}); }
        var it = E.interesMes(S.cf || [], P.monedaDe, MON, tcHoy());
        /* si la planilla trae la lista de préstamos, el interés sale de ahí: cada uno con su tasa */
        var ip = E.interesPrest(S.prest || [], tcHoy()); if (ip.mes > 0 || ip.aparte.mes > 0 || ip.sinTipoCambioUSD > 0) it = ip;
        /* manda la planilla; lo puesto a mano en Ajustes solo vale si ella no trae el interés */
        var manual = !(it.mes > 0) && S.aj.interes_mes > 0, extra = manual ? S.aj.interes_mes : it.mes;
        var cuotas = cuotasDe(/prestamo|finiquito/), temporales = temporalesDe(hoy.slice(0, 7)), base = { ingresos: u.ingresos, hoy: hoy, ajustes: S.aj };
        var T = {
            interes: it, extra: extra, manual: manual,
            limpio: E.proyectar(Object.assign({ egresos: u.egresos.limpio }, base)),
            normal: E.proyectar(Object.assign({ cuotas: cuotas, temporales: temporales, egresos: u.egresos.normal }, base)),
            crowdfunding: E.proyectar(Object.assign({ cuotas: cuotas, temporales: temporales, egresos: u.egresos.normal, extraMes: extra }, base))
        };
        /* siguiendo como hoy solo se pagan intereses: la deuda no baja */
        if ((S.prest || []).length) {
            var dh = E.pagoDeuda(S.prest, 0, tcHoy(), extra).lista.reduce(function (s, l) { return s + (l.enPE ? 0 : l.deuda); }, 0), mh = T.crowdfunding.mesHoy;
            T.crowdfunding.meses.forEach(function (m) { if (m.mes >= mh) m.deudaCrowd = dh; });
            T.crowdfunding.anios.forEach(function (a) { if (a.anio >= +mh.slice(0, 4)) a.deudaCrowd = dh; a.extra = T.crowdfunding.meses.reduce(function (s, m) { return s + (m.mes.slice(0, 4) === String(a.anio) ? m.extra || 0 : 0); }, 0); });
        }
        var cm = migCfg(), km = moldeDe(T.crowdfunding, RESP), mx = km ? mezcla(km, RESP) : {}; if (km) cm.banco_parte = Object.keys(mx).reduce(function (a, k) { return a + (/banc/i.test(k) ? mx[k] : 0); }, 0) / sumaObj(mx);
        T.migracion = E.migracion(T.limpio, T.crowdfunding, cm, S.prest || []);
        return T;
    }

    /* ---------- gráfico por año ---------- */
    /* ---------- detalle de un año al pasar por las barras: de qué es el ingreso y de qué es el egreso ---------- */
    var SIGUE = function (t) { return !E.TERMINA.test(E.norm(t)); };
    /* responsabilidades que quedan: créditos bancarios y dieta o remuneración (lo que termina va aparte, con su monto) */
    var RESP = function (t) { return P.PISO_SUC.indexOf(t) < 0 && SIGUE(t); };
    /* Composición de los egresos de un mes de la planilla (rubro → monto), con el filtro de la versión. */
    function mezcla(k, filtro) { var o = rubrosMes(k), r = {}; Object.keys(o).forEach(function (t) { if (o[t] > 0 && (!filtro || filtro(t))) r[t] = o[t]; }); return r; }
    function sumaObj(o) { return Object.keys(o).reduce(function (s2, k) { return s2 + o[k]; }, 0); }
    /* El mes de la planilla que se usa de molde para repartir lo proyectado: el de partida, o el último con rubros. */
    function moldeDe(p, filtro) {
        var cand = [p.baseGas && p.baseGas.mes].concat(Object.keys(S.cosTab || {}).concat((S.res && S.res.meses) || []).filter(function (k) { return k <= p.mesHoy; }).sort().reverse()).filter(Boolean);
        for (var i = 0; i < cand.length; i++) if (sumaObj(mezcla(cand[i], filtro)) > 0) return cand[i];
        return null;
    }
    function repartir(dest, mix, monto) { var t = sumaObj(mix); if (!(t > 0) || !(monto > 0)) return false; Object.keys(mix).forEach(function (k) { dest[k] = (dest[k] || 0) + monto * mix[k] / t; }); return true; }
    function desgloseAnio(p, id, a) {
        var ing = {}, gas = {}, filtroBase = id === "limpio" ? function (t) { return P.PISO_SUC.indexOf(t) >= 0; } : null;
        var filtroProy = filtroBase || SIGUE, molde = moldeDe(p, filtroProy), moldeR = moldeDe(p, RESP), nReal = 0, nProy = 0, nIng = 0;
        p.meses.filter(function (m) { return m.mes.slice(0, 4) === String(a.anio); }).forEach(function (m) {
            /* ingresos */
            if (m.migrado) { ing["Regalía y fee de las franquicias"] = (ing["Regalía y fee de las franquicias"] || 0) + (m.cobro || 0); if (m.entra) ing["Lo que queda libre de la venta (ya sin deudas pagadas)"] = (ing["Lo que queda libre de la venta (ya sin deudas pagadas)"] || 0) + m.entra; }
            else if (m.fuenteIng === "real") {
                var sn = PY ? 0 : ((S.snk || {})[m.mes] || 0), pq = Math.max(0, m.ingresos - sn);
                ing[PY ? "Ventas (paquetes, snacks y alquileres)" : "Paquetes"] = (ing[PY ? "Ventas (paquetes, snacks y alquileres)" : "Paquetes"] || 0) + pq;
                if (sn) ing["Snacks y alquileres"] = (ing["Snacks y alquileres"] || 0) + sn;
            } else if (m.fuenteIng === "curso") ing["Este mes (estimado al cierre)"] = (ing["Este mes (estimado al cierre)"] || 0) + m.ingresos;
            else { ing["Ventas proyectadas"] = (ing["Ventas proyectadas"] || 0) + m.ingresos; nIng++; }
            /* egresos */
            if (m.egresos == null) return;
            var extra = m.extra || 0, resto = m.egresos - extra;
            if (m.fuenteGas !== "real") {
                if (m.cuotas) { gas["Préstamos por pagar y finiquitos (se terminan)"] = (gas["Préstamos por pagar y finiquitos (se terminan)"] || 0) + m.cuotas; resto -= m.cuotas; }
                if (m.temporales) { gas["Proveedores temporales (se terminan)"] = (gas["Proveedores temporales (se terminan)"] || 0) + m.temporales; resto -= m.temporales; }
            }
            if (m.migrado) {
                if (m.capital) { gas["Capital del crowdfunding"] = (gas["Capital del crowdfunding"] || 0) + m.capital; resto -= m.capital; }
                if (m.central) { gas["Central (atención a las franquicias)"] = (gas["Central (atención a las franquicias)"] || 0) + m.central; resto -= m.central; }
                var ro = respDe(p, Math.max(0, resto), m.menosBanco); Object.keys(ro).forEach(function (k) { gas[k] = (gas[k] || 0) + ro[k]; });
                nProy++;
            } else if (m.fuenteGas === "real") {
                if (!repartir(gas, mezcla(m.mes, filtroBase), resto)) gas["Sin rubro (historial)"] = (gas["Sin rubro (historial)"] || 0) + resto;
                nReal++;
            } else {
                if (!repartir(gas, molde ? mezcla(molde, filtroProy) : {}, resto)) gas["Proyectado"] = (gas["Proyectado"] || 0) + resto;
                nProy++;
            }
            if (extra) gas["Intereses del crowdfunding"] = (gas["Intereses del crowdfunding"] || 0) + extra;
        });
        var lista = function (o) { return Object.keys(o).map(function (k) { return { n: /^\d\./.test(k) ? nomTab(k) : k, v: o[k] }; }).filter(function (x) { return Math.round(x.v); }).sort(function (x, y) { return y.v - x.v; }); };
        return { ing: lista(ing), gas: lista(gas), nReal: nReal, nProy: nProy, nIng: nIng, molde: molde || moldeR };
    }
    function tarjetaAnio(p, id, a) {
        var d = desgloseAnio(p, id, a), filas = function (l, tot) { return l.map(function (x) { return el("tr", {}, [el("td", { text: x.n }), el("td", { text: corto(x.v) }), el("td", { class: "op-muted", text: tot ? Math.round(x.v / tot * 100) + " %" : "" })]); }); };
        var gt = a.egresos || 0, nota = [];
        if (d.nIng) nota.push("Ventas proyectadas: " + p.baseIng.texto.split(";")[0] + ".");
        if (d.nProy && d.molde) nota.push("Egresos proyectados: repartidos con la misma composición que " + mesLargo(d.molde) + " de la planilla, con el crecimiento de los ajustes" + (id === "limpio" ? "" : "; préstamos por pagar y proveedores temporales, solo hasta que se terminan") + ".");
        if (a.fuente !== "real") nota.push(a.fuente === "proy" ? "Año proyectado." : "Año con meses reales y proyectados.");
        return el("div", {}, [
            el("b", { class: "py-tip-t", text: a.anio + (a.fuente === "real" ? " · real" : a.fuente === "proy" ? " · proyectado" : " · real + proyectado") }),
            el("table", {}, [el("tbody", {}, [el("tr", { class: "py-tip-h" }, [el("td", { text: "Ingresos" }), el("td", { text: corto(a.ingresos) }), el("td")])].concat(filas(d.ing, a.ingresos))
                .concat(a.egresos != null ? [el("tr", { class: "py-tip-h" }, [el("td", { text: "Egresos" }), el("td", { text: corto(gt) }), el("td")])].concat(filas(d.gas, gt)) : [el("tr", {}, [el("td", { colspan: "3", class: "op-muted", text: "Sin egresos: antes de la planilla" })])])
                .concat(a.resultado != null ? [el("tr", { class: "py-tip-h" }, [el("td", { text: "Resultado" }), el("td", { class: a.resultado < 0 ? "neg" : "pos", text: corto(a.resultado) }), el("td")])] : []))]),
            nota.length ? el("small", { class: "op-muted", text: nota.join(" ") }) : null]);
    }

    function grafico(p, id) {
        var svg = d3.create("svg").attr("class", "py-graf"), cont = el("div", { style: "position:relative" });
        var tip = el("div", { class: "py-tip", hidden: "" }); cont.appendChild(tip);
        cont.appendChild(svg.node());
        requestAnimationFrame(function dibujar() {
            /* dentro de un punto cerrado no hay ancho: se dibuja recién al abrirlo */
            if (cont.isConnected && !cont.clientWidth && window.ResizeObserver) { var ro = new ResizeObserver(function () { if (cont.clientWidth) { ro.disconnect(); dibujar(); } }); ro.observe(cont); return; }
            var W = cont.clientWidth || 800, H = 300, m = { t: 14, r: 12, b: 26, l: 62 };
            svg.attr("viewBox", "0 0 " + W + " " + H);
            var A = p.anios, x = d3.scaleBand().domain(A.map(function (a) { return a.anio; })).range([m.l, W - m.r]).padding(0.22);
            var vals = [0]; A.forEach(function (a) { vals.push(a.ingresos); if (a.egresos != null) vals.push(a.egresos); if (a.acumulado != null) vals.push(a.acumulado); });
            var y = d3.scaleLinear().domain(d3.extent(vals)).nice().range([H - m.b, m.t]);
            svg.append("g").attr("class", "eje").attr("transform", "translate(0," + (H - m.b) + ")").call(d3.axisBottom(x).tickValues(x.domain().filter(function (d, i) { return W > 560 || i % 2 === 0; })).tickSizeOuter(0));
            svg.append("g").attr("class", "eje").attr("transform", "translate(" + m.l + ",0)").call(d3.axisLeft(y).ticks(5).tickFormat(corto));
            svg.append("line").attr("class", "cero").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(0)).attr("y2", y(0));
            var bw = x.bandwidth() / 2;
            A.forEach(function (a) {
                var c = a.fuente === "proy" ? " proy" : "";
                svg.append("rect").attr("class", "ing" + c).attr("x", x(a.anio)).attr("width", bw).attr("y", y(Math.max(0, a.ingresos))).attr("height", Math.abs(y(a.ingresos) - y(0)));
                if (a.egresos != null) svg.append("rect").attr("class", "gas" + c).attr("x", x(a.anio) + bw).attr("width", bw).attr("y", y(Math.max(0, a.egresos))).attr("height", Math.abs(y(a.egresos) - y(0))).append("title").text(a.anio + " · egresos " + plata(a.egresos));
            });
            /* una franja invisible por año: al pasar (o tocar) muestra el detalle */
            A.forEach(function (a) {
                svg.append("rect").attr("class", "zona").attr("x", x(a.anio) - x.step() * x.paddingInner() / 2).attr("width", x.step()).attr("y", m.t).attr("height", H - m.t - m.b)
                    .on("mouseenter click", function (ev) {
                        tip.innerHTML = ""; tip.appendChild(tarjetaAnio(p, id, a)); tip.hidden = false;
                        svg.selectAll(".zona").classed("is-on", false); d3.select(this).classed("is-on", true);
                        var r = cont.getBoundingClientRect(), bx = (x(a.anio) + x.bandwidth() / 2) / W * r.width, tw = tip.offsetWidth || 300;
                        tip.style.left = Math.max(0, Math.min(r.width - tw, bx + 14 > r.width - tw ? bx - tw - 14 : bx + 14)) + "px"; tip.style.top = "8px";
                    });
            });
            svg.on("mouseleave", function () { tip.hidden = true; svg.selectAll(".zona").classed("is-on", false); });
            svg.append("path").attr("class", "acu").attr("d", d3.line().defined(function (a) { return a.acumulado != null; }).x(function (a) { return x(a.anio) + x.bandwidth() / 2; }).y(function (a) { return y(a.acumulado); })(A));
        });
        cont.appendChild(el("div", { class: "py-ley" }, [el("span", {}, [el("i", { style: "background:#6FBF95" }), "Ingresos"]), el("span", {}, [el("i", { style: "background:var(--kt-8D9299)" }), "Egresos"]), el("span", {}, [el("i", { style: "background:#E30613;height:3px" }), "Resultado acumulado"]), el("span", {}, ["Más claro: proyectado"])]));
        return cont;
    }

    function celdaRes(n) { return n == null ? el("td", { text: "—", title: "Sin egresos: es de antes de la planilla" }) : el("td", { class: n < 0 ? "neg" : "pos", text: fmt(n) }); }
    function fmtN(n) { return n == null ? "—" : fmt(n); }
    var MESL = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    function mesLargo(k) { var m = MESL[+k.slice(5, 7) - 1]; return m.charAt(0).toUpperCase() + m.slice(1) + " " + k.slice(0, 4); }
    /* ---------- por sucursal: lo que cobra cada sede este mes contra lo que cuesta (el costo del tablero Sedes) ---------- */
    function vistaSucursales(mk) {
        var w = el("section", { class: "op-card py-suc" }, [el("div", { class: "py-cab" }, [el("h2", { text: "Por sucursal · " + mesLargo(mk) }), el("span", { class: "op-muted", text: "Lo que cobra cada sede (lo mismo que el tablero «Sedes») contra lo que cuesta." })])]);
        var hoy = hoyISO(), dia = +hoy.slice(8, 10), dm = diasMes(mk), cs = (S.costoSede && S.costoSede.sedes) || {}, nom = {}, mes = {}, ant = {};
        S.suc.mes.forEach(function (f) { var k = P.norm(f.grupo); if (k) { mes[k] = Number(f.total) || 0; nom[k] = String(f.grupo).trim(); } });
        S.suc.ant.forEach(function (f) { var k = P.norm(f.grupo); if (k) { ant[k] = Number(f.total) || 0; if (!nom[k]) nom[k] = String(f.grupo).trim(); } });
        var ks = Object.keys(nom).filter(function (k) { return (mes[k] || ant[k] || cs[k]) && !/oficina/.test(k); });
        if (!ks.length) { w.appendChild(el("p", { class: "op-muted", text: "El sistema no trae ventas por sucursal." })); return w; }
        /* el mes se proyecta con el promedio de los últimos 12 meses cerrados de cada sede (no con lo cobrado hasta hoy);
           lo cobrado en vivo se muestra al lado y manda recién cuando el mes cierra */
        var p12 = (S.suc.p12 && S.suc.p12.prom) || null;
        var rows = ks.map(function (k) { var c = mes[k] || 0, x = cs[k], pr = p12 && p12[k] ? p12[k].prom : null; return { n: nom[k], ant: ant[k] || 0, real: c, cierre: pr != null ? pr : (dia < dm && dia > 0 ? Math.round(c / dia * dm) : c), nP: p12 && p12[k] ? p12[k].n : 0, dir: x ? Math.round(x.directo || 0) : null, rep: x ? Math.round(x.repartido || 0) : null }; })
            .sort(function (a, b) { return b.cierre - a.cierre; });
        rows.forEach(function (r) { r.res = r.dir != null ? r.cierre - r.dir : null; r.res2 = r.dir != null ? r.cierre - r.dir - r.rep : null; });
        var tot = { n: "Total", ant: 0, real: 0, cierre: 0, dir: 0, rep: 0, res: 0, res2: 0 }, hayC = rows.some(function (r) { return r.dir != null; });
        rows.forEach(function (r) { tot.ant += r.ant; tot.real += r.real; tot.cierre += r.cierre; if (r.dir != null) { tot.dir += r.dir; tot.rep += r.rep; tot.res += r.res; tot.res2 += r.res2; } });
        var c = function (v, res) { return el("td", { class: (res && v != null ? (v >= 0 ? "pos" : "neg") : ""), text: v == null ? "—" : (res && v > 0 ? "+" : "") + P.fmt(v) }); };
        var fila = function (r, cls) { return el("tr", { class: cls || "" }, [el("td", { text: r.n }), c(r.ant), el("td", { class: "op-muted", text: P.fmt(r.real), title: "En vivo: lo cobrado desde el 1 hasta hoy" }), el("td", { text: P.fmt(r.cierre), title: p12 ? (r.nP ? "Promedio de " + r.nP + " meses con ventas (" + S.suc.p12.desde + " a " + S.suc.p12.hasta + ")" : null) : "Sin el promedio de 12 meses: estimado con lo cobrado hasta hoy" }), c(r.dir), c(r.res, true), c(r.rep), c(r.res2, true)]); };
        w.appendChild(el("div", { class: "py-scroll", style: "max-height:none" }, [el("table", { class: "py-tabla" }, [
            el("thead", {}, [el("tr", {}, ["Sucursal", mesLargo(P.sumarMes(mk, -1)), "Cobrado hasta hoy", p12 ? "Este mes proyectado (promedio 12 meses)" : "Este mes (cierre estimado)", "Costo de la sucursal", "Resultado de la sucursal", "Parte de lo común", "Resultado con lo común"].map(function (t, i) { return el("th", { text: t }); }))]),
            el("tbody", {}, rows.map(function (r) { return fila(r); }).concat(hayC ? [fila(tot, "is-total")] : []))])]));
        w.appendChild(el("p", { class: "op-muted", style: "margin:0", text: !S.costoSede ? "Todavía no están leídos los costos por sucursal: abrí una vez el tablero «Sedes» (los lee de esta misma planilla)." :
            "Este mes proyectado: el promedio de lo cobrado por la sede en los últimos 12 meses cerrados; lo cobrado hasta hoy es en vivo y entra como real cuando cierra el mes. Costo de la sucursal: lo que la planilla pone a nombre de esa sede (alquiler, servicios, sueldos de la sede), el mismo que usa el tablero «Sedes»" + (S.costoSede.mes && S.costoSede.mes !== mk ? ", leído en " + mesLargo(S.costoSede.mes) : "") + ". Parte de lo común: lo que no es de una sede (oficina, proveedores, créditos, préstamos…), en partes iguales." }));
        return w;
    }


    /* ---------- respaldo de los egresos: tocar un rubro despliega sus renglones de la planilla (igual que Puntos de equilibrio) ---------- */
    function fmt2(n) { var s = Math.abs(n).toFixed(2).split("."); return (n < 0 ? "−" : "") + s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + s[1]; }
    function nomTab(t) { return t.replace(/^\d+\.\s*/, ""); }
    /* costo de cada rubro en un mes: lo más alto que se vio; si no se leyó la pestaña, lo del resumen */
    function rubrosMes(k) {
        var ct = (S.cosTab && S.cosTab[k]) || {}, o = {};
        ((S.res && S.res.rubros) || []).forEach(function (r) { var t = P.tabDeFila(r.nombre); if (t && r.porMes[k] > 0) o[t] = Math.max(o[t] || 0, r.porMes[k]); });
        Object.keys(ct).forEach(function (t) { o[t] = Math.max(o[t] || 0, ct[t]); });
        return o;
    }
    /* Todo lo que se abre son renglones de la MISMA tabla (un solo encabezado y una sola barra; pedido del director,
       29/12/2026). col = { n: cuántas columnas tiene la tabla, ing/eg: en cuál va el monto, f: cómo se escribe, niv: sangría } */
    function renglonDet(col, donde, nombre, monto, cls, niv, nota) {
        var tds = [el("td", { class: "py-n" + (niv || 0) }, [].concat(nombre, nota ? [el("small", { class: "py-nota", text: nota })] : []))];
        for (var i = 1; i < col.n; i++) tds.push(el("td", i === donde ? { text: col.f(monto), title: col.f === fmt2 ? null : MON + " " + fmt2(monto) } : {}));
        return el("tr", { class: "py-d " + (cls || "") }, tds);
    }
    function renglonTexto(col, hijos, niv) { return el("tr", { class: "py-d is-texto" }, [el("td", { class: "py-n" + (niv || 0), colspan: String(col.n) }, [el("div", { class: "py-dt" }, hijos)])]); }
    function detalleRubro(k, t, costo, col) {
        var r = E.respaldo(P, S.fuentes[t], k, costo, new Date()), url = P.enlaces(S.cfg.equilibrio || "")[0], niv = col.niv + 1;
        /* el total no se repite: ya está en el renglón del egreso */
        return r.filas.map(function (x) { return renglonDet(col, col.eg, [x.n], x.monto, "", niv); })
            .concat(r.sinRespaldo ? [renglonDet(col, col.eg, [r.sinRespaldo > 0 ? "Figuró antes en la planilla y hoy ya no está (sin respaldo)" : "Diferencia con el TOTAL que trae la planilla"], r.sinRespaldo, "py-sinresp", niv)] : [])
            .concat([renglonTexto(col, [url ? el("a", { href: url, target: "_blank", rel: "noopener", text: "Abrir en Google Sheets ↗" }) : null,
                r.filas.length ? el("small", { class: "op-muted", text: r.cargado ? "Sale del historial cargado en Proyectado: el costo completo del mes, también lo que ya se pagó." : r.hist ? "Sale del «Historial» de la planilla: el costo completo del mes, también lo que ya se pagó." : "Sale de la pestaña «" + t + "» de la planilla." }) : null], niv)]);
    }
    /* Los egresos de un mes, uno por renglón. total: el egreso del mes en esa versión; extra: intereses del crowdfunding. */
    function filasRubros(k, id, total, extra, col) {
        var o = rubrosMes(k), out = [], suma = 0;
        P.TABS_PE.filter(function (t) { return o[t] > 0 && (id !== "limpio" || P.PISO_SUC.indexOf(t) >= 0); }).forEach(function (t) {
            suma += o[t]; var ka = k + "|" + t, abiertas = [];
            var b = el("button", { type: "button", class: "pe-abrir", title: "Ver el detalle de " + nomTab(t) + ", uno por uno" }), tr = renglonDet(col, col.eg, [b], o[t], "is-desp", col.niv);
            var rotular = function () { var ab = !!S.abre[ka]; tr.classList.toggle("is-abierta", ab); b.textContent = (ab ? "▾ " : "▸ ") + nomTab(t); b.setAttribute("aria-expanded", ab ? "true" : "false"); abiertas = ab ? detalleRubro(k, t, o[t], col) : []; };
            tr.addEventListener("click", function () {
                abiertas.forEach(function (x) { x.remove(); });
                if (S.abre[ka]) delete S.abre[ka]; else S.abre[ka] = true;
                rotular(); var sig = tr.nextSibling; abiertas.forEach(function (x) { tr.parentNode.insertBefore(x, sig); });
            });
            rotular(); out.push(tr); out = out.concat(abiertas);
        });
        if (extra) { suma += extra; out.push(renglonDet(col, col.eg, ["Intereses del crowdfunding"], extra, "", col.niv)); }
        var dif = total - suma; if (Math.abs(dif) >= 1) out.push(renglonDet(col, col.eg, ["Guardado en el historial, sin el rubro"], dif, "py-sinresp", col.niv));
        return out;
    }
    function tablaRubros(k, id, total, extra) {
        var col = { n: 2, eg: 1, f: fmt2, niv: 0 }, t = el("table", { class: "py-tabla py-rub" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Egreso" }), el("th", { text: MON })])]),
            el("tbody", {}, filasRubros(k, id, total, extra, col).concat([el("tr", { class: "is-total" }, [el("td", { text: "Total de egresos" }), el("td", { text: fmt2(total) })])]))]);
        seguirEncabezado(t);
        return el("div", { class: "py-scroll" }, [t]);
    }
    /* Al bajar por un detalle largo, el encabezado de la tabla acompaña. */
    var seguidas = [], siguiendo = false;
    function seguirEncabezado(t) {
        t.setAttribute("data-sigue", ""); seguidas.push(t); if (siguiendo) return; siguiendo = true;
        var mover = function () {
            seguidas = seguidas.filter(function (x) { return x.isConnected; });
            seguidas.forEach(function (x) { var r = x.getBoundingClientRect(), th = x.tHead.getBoundingClientRect().height; if (r.height) x.style.setProperty("--py-baja", Math.round(Math.max(0, Math.min(-r.top, r.height - th * 2))) + "px"); });
        };
        window.addEventListener("scroll", mover, { passive: true }); window.addEventListener("resize", mover);
    }
    /* Lo que se abre al tocar un mes de «Año por año»: ingresos bajo «Ingresos» y egresos bajo «Egresos». Los totales y
       el resultado no se repiten: están en el renglón del mes. */
    function detalleMes(m, id, p, col) {
        if (m.migrado) {
            var out = [], F = function (donde, n, v, nota) { if (Math.abs(v) >= 0.5) out.push(renglonDet(col, donde, [n], v, "", col.niv, nota)); };
            if (m.pagoDeuda) out.push(renglonTexto(col, [el("span", { class: "op-muted", text: "Este mes entra la venta y se pagan " + plata(m.pagoDeuda) + " de deuda." })], col.niv));
            F(col.ing, "Regalía y fee de las franquicias", m.cobro || 0, (Math.round(p.pct * 10) / 10) + " % de " + plata(m.red) + " que venden"); F(col.ing, "Lo que queda libre de la venta", m.entra || 0, p.otras ? "Después de pagar crowdfunding, bancos y terceros" : "Después de pagar el crowdfunding");
            if (m.egresos == null) return out;
            F(col.eg, "Administrar las franquicias", m.central || 0, p.cfg.central_mes > 0 ? "Mi planilla de egresos (punto 5)" : "USD " + fmt(p.cfg.central_usd) + " por sucursal");
            var resto = Math.max(0, m.egresos - (m.central || 0) - (m.extra || 0) - (m.capital || 0) - (m.cuotas || 0) - (m.temporales || 0)), o = respDe(p, resto, m.menosBanco);
            Object.keys(o).sort().forEach(function (r) { F(col.eg, r.replace(/^\d+\.\s*/, ""), o[r]); });
            F(col.eg, "Préstamos por pagar y finiquitos", m.cuotas || 0, "Se terminan"); F(col.eg, "Proveedores temporales", m.temporales || 0, "Se terminan");
            F(col.eg, "Intereses del crowdfunding", m.extra || 0, m.deudaCrowd != null ? "Sobre " + plata(m.deudaCrowd + (m.capital || 0)) + " que se debían" : ""); F(col.eg, "Capital del crowdfunding", m.capital || 0, "Queda debiendo " + plata(m.deudaCrowd || 0));
            return out;
        }
        if (m.fuenteGas === "real") return filasRubros(m.mes, id, m.egresos, m.extra, col);
        return [renglonTexto(col, [el("span", { class: "op-muted", text: m.fuenteGas === "sin" ? "Antes de la planilla: no hay egresos cargados." :
            "Mes proyectado: parte de " + plata(p.baseGas.valor) + " (" + p.baseGas.texto + "), sube " + S.aj.crec_gas + " % por año" + (id === "limpio" ? "" : " y suma los préstamos y finiquitos que la planilla ya trae para ese mes" + (m.temporales ? ", más " + plata(m.temporales) + " de proveedores temporales" : "")) + (m.extra ? ", más " + plata(m.extra) + " de intereses" : "") + "." })], col.niv)];
    }

    function tag(f) { return f === "real" ? el("span", { class: "py-tag real", text: "real" }) : f === "mixto" ? el("span", { class: "py-tag mixto", text: "real + proyectado" }) : f === "curso" ? el("span", { class: "py-tag curso", text: "en curso" }) : el("span", { class: "py-tag", text: "proyectado" }); }

    /* ---------- Migración a franquicia: supuestos (se guardan por país) y la comparación con hoy ---------- */
    /* Qué préstamos del crowdfunding se pagan con la venta, en el orden más conveniente. */
    function tablaDeuda(p) {
        var D = p.deuda;
        if (!D) return el("p", { class: "op-msg is-warn", style: "margin-top:10px", text: (S.prest && S.prest.length === 0 && (S.cf || []).length ? "Leí la planilla «Crowdfunding» pero no encontré la lista de préstamos (una fila por préstamo, con el nombre, lo invertido y el interés anual)." : "Sin la planilla «Crowdfunding» enlazada no se puede simular qué deuda se paga con la venta.") + " Por ahora la venta entra completa a la caja." });
        var t = D.lista.reduce(function (a, l) { a.cap += l.saldo; a.i += l.interesMes; a.q += l.interesQueda; return a; }, { cap: 0, i: 0, q: 0 });
        var filas = D.lista.map(function (l) {
            return el("tr", { class: l.completo ? "op-muted" : "" }, [el("td", {}, [l.acreedor, l.grupo ? el("small", { class: "py-nota", text: l.grupo }) : null]), el("td", { text: l.tasa != null ? (Math.round(l.tasa * 100) / 100) + " %" : "—" }),
                el("td", {}, [fmt(l.saldo), l.moneda === "USD" ? el("small", { class: "py-nota", text: "USD " + fmt(l.capital) }) : null]), el("td", { text: l.enPE ? "En el equilibrio" : l.interesAparte ? "Aparte: " + fmt(l.interesAparte) : l.interesMes ? fmt(l.interesMes) : "—" }),
                el("td", {}, [l.paga ? fmt(l.paga) : "—", l.paga && l.deuda > l.saldo + 0.5 ? el("small", { class: "py-nota", text: "con " + fmt(Math.min(l.paga, l.deuda - l.saldo)) + " de atrasos" }) : null]),
                el("td", { class: l.completo ? "pos" : "", text: l.completo ? "Eliminado" : fmt(l.resta) }), el("td", { class: l.interesQueda < l.interesMes ? "pos" : "", text: l.enPE ? "En el equilibrio" : l.interesAparte ? (l.completo ? "—" : "Aparte") : fmt(l.interesQueda) })]);
        });
        return el("details", { class: "py-mas" }, [el("summary", { text: "Ver préstamo por préstamo (" + D.lista.filter(function (l) { return l.completo; }).length + " de " + D.lista.length + " quedan eliminados)" }),
            el("p", { class: "op-muted", style: "margin:8px 0", text: "Pago por mes = capital × tasa anual ÷ 12" + (D.conTasa ? "" : " (la planilla no trae tasas: el interés se reparte por saldo)") + ". «Aparte» = sin ningún pago anotado en la planilla: se acumula y no se suma. La venta elimina primero las tasas más altas; los bancos y préstamos sueltos van al final." }),
            el("div", { class: "py-scroll py-alto" }, [el("table", { class: "py-tabla" }, [el("thead", {}, [el("tr", {}, ["Préstamo", "Tasa anual", "Capital (" + MON + ")", "Pago por mes hoy", "Se paga con la venta", "Queda debiendo", "Pago por mes después"].map(function (x) { return el("th", { text: x }); }))]),
                el("tbody", {}, filas), el("tfoot", {}, [el("tr", { class: "is-total" }, [el("td", { text: "Total" }), el("td"), el("td", { text: fmt(t.cap) }), el("td", { text: fmt(t.i) }), el("td", { text: fmt(D.pagado) }), el("td", { text: fmt(D.deudaDespues) }), el("td", { text: fmt(t.q) })])])])])]);
    }
    function th(l) { return el("thead", {}, [el("tr", {}, l.map(function (x) { return el("th", { text: x }); }))]); }
    function bloque(titulo, sub, hijos) { return el("section", { class: "op-card py-bloque" }, [el("div", {}, [el("h2", { text: titulo }), sub ? el("p", { class: "op-muted", text: sub }) : null])].concat(hijos)); }
    function tcTexto() { var d = P.TC; return MON + " " + P.fmt(tcHoy()) + " por dólar · " + (d.v > 0 ? (d.fuente || "banco central") + (d.fecha ? " del " + d.fecha.split("-").reverse().join("/") : "") : "valor fijo, todavía sin el dato del día"); }

    /* ---------- ajustes de la simulación: arriba del módulo «Migración a franquicia» ----------
       vivo: al cambiar un dato se recalcula al instante; queda guardado recién con el botón. */
    /* lo de las franquicias nuevas (nv_ y cx_) se guarda aparte, en «nuevas»: así ese módulo y Proyectado no se pisan */
    function deNuevas(m) { var o = {}; Object.keys(m || {}).forEach(function (k) { if (/^(nv|cx)_/.test(k)) o[k] = m[k]; }); return o; }
    function conNuevas(m, nv) { if (!nv) return m; var o = {}; Object.keys(m).forEach(function (k) { if (!/^(nv|cx)_/.test(k)) o[k] = m[k]; }); return Object.assign(o, deNuevas(nv)); }
    function guardarMig(m, b) {
        b.disabled = true; msg("Guardando…");
        var campo = NUEVAS ? "nuevas" : "migracion", d = { fecha_mig: new Date().toISOString(), por: (window.CM_USUARIO && CM_USUARIO.nombre) || "" }; d[campo] = NUEVAS ? deNuevas(m) : m;
        ref("proyectado").set(d, { mergeFields: [campo, "fecha_mig", "por"] })
            .then(function () { S.mig = m; S.migSucio = false; msg("Simulación guardada para este país.", "ok"); var y = window.scrollY; pintar(); window.scrollTo(0, y); }, function (e) { msg(errTxt(e), "bad"); b.disabled = false; });
    }
    function formMigracion(vivo) {
        var c = migCfg(), ent = {}, mk = hoyISO().slice(0, 7), desde = c.mes && c.mes >= mk ? c.mes : P.sumarMes(mk, 1);
        var leer = function () { var m = Object.assign({}, S.mig || {}); Object.keys(ent).forEach(function (k) { m[k] = k === "backoffice_on" ? ent[k].checked : ent[k].value; }); return m; };
        var cambio = function (ev) { if (!vivo) return; S.mig = leer(); S.migSucio = true; var id = ev.target.id, y = window.scrollY; pintar(); window.scrollTo(0, y); var i = $(id); if (i) i.focus({ preventScroll: true }); };
        var campo = function (k, txt, ayuda, attrs) { var i = el("input", Object.assign({ type: "number", step: "any", min: "0", value: c[k], id: "mig-" + k }, attrs || {})); i.addEventListener("change", cambio); ent[k] = i; return el("label", {}, [el("span", { text: txt }), i, ayuda ? el("small", { text: ayuda }) : null]); };
        var meses = []; for (var n = 1; n <= 24; n++) meses.push(P.sumarMes(mk, n)); if (meses.indexOf(desde) < 0) meses.unshift(desde);
        var sel = el("select", { id: "mig-mes" }, meses.map(function (k) { var o = el("option", { value: k, text: mesLargo(k) }); if (k === desde) o.selected = true; return o; })); sel.addEventListener("change", cambio); ent.mes = sel;
        var chk = el("input", { type: "checkbox", id: "mig-backoffice_on" }); chk.checked = !!c.backoffice_on; chk.addEventListener("change", cambio); ent.backoffice_on = chk;
        var g = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar ajustes de la simulación", onclick: function () {
            guardarMig(leer(), g);
        } });
        var grupo = function (t, l) { return el("fieldset", { class: "py-grupo" }, [el("legend", { text: t })].concat(l)); };
        return bloque("Ajustes de la simulación", vivo ? "Cambiá un dato y todo lo de abajo se recalcula al instante." : "Los mismos que están arriba de «Migración a franquicia».", [
            el("div", { class: "py-grupos" }, [
                grupo("La venta", [
                    campo("sedes", "Sucursales que se venden", "", { step: "1" }),
                    campo("precio_usd", "Precio de cada sucursal (USD)", ""),
                    campo("cuota_usd", "Cuota de entrada de cada una (USD)", ""),
                    el("label", {}, [el("span", { text: "Mes de la migración" }), sel])]),
                grupo("Lo que cobramos después", [
                    campo("regalia", "Regalía (% de sus ventas)", ""),
                    campo("backoffice", "Fee de administración (%)", ""),
                    el("label", { class: "py-chk" }, [chk, el("span", { text: "Cobrar el fee (las administramos nosotros)" })])]),
                grupo("La deuda y la central", [
                    campo("anios_deuda", "Años para terminar de pagar el crowdfunding", "Lo que queda después de la venta, en cuotas iguales de capital. 0 = pagar solo intereses.", { max: "30" }),
                    c.central_mes > 0 ? el("div", { class: "py-fijo" }, [el("span", { text: "Administrar las franquicias, por mes" }), el("b", { text: plata(c.central_mes) }), el("small", { text: "Sale de «Mi planilla de egresos», más abajo en Migración a franquicia." })])
                        : campo("central_usd", "Central, por sucursal y por mes (USD)", "Hasta que cargues «Mi planilla de egresos», más abajo."),
                    el("div", { class: "py-fijo" }, [el("span", { text: "Tipo de cambio" }), el("b", { text: tcTexto() }), el("small", { text: "El mismo que usa Crowdfunding en Puntos de equilibrio. Se actualiza solo." })])])]),
            el("div", { class: "op-acc" }, [g, S.migSucio && vivo ? el("span", { class: "op-msg is-warn", text: "Hay cambios sin guardar" }) : null])]);
    }

    /* 1 · La deuda, copiada de Crowdfunding en Puntos de equilibrio (mismos montos y mismo dólar). */
    function pasoTotal(p) {
        var D = p.deuda; if (!D) return bloque("1 · Deuda total del crowdfunding", "", [tablaDeuda(p)]);
        var G = E.porGrupo(D.lista), s2 = function (l, k) { return l.reduce(function (a, g) { return a + g[k]; }, 0); }, A = G.filter(function (g) { return !g.enPE; }), Z = G.filter(function (g) { return g.enPE; });
        var ven = s2(A, "vencido") >= 1, fila = function (n, l, cls) { var cap = s2(l, "capital"), i = s2(l, "interes"), solo = l.length && l.every(function (g) { return g.enPE; }), u = s2(l, "usd");
            return el("tr", { class: cls || "" }, [el("td", {}, [n, el("small", { class: "py-nota", text: s2(l, "n") + (s2(l, "n") === 1 ? " préstamo" : " préstamos") })]), el("td", { text: fmt(s2(l, "local")) }), el("td", { text: u ? fmt(u) : "—" }), el("td", { text: fmt(cap) })]
                .concat(ven ? [el("td", { text: s2(l, "vencido") >= 1 ? fmt(s2(l, "vencido")) : "—" })] : []).concat([el("td", { text: !solo && cap && i ? (Math.round(i * 12 / cap * 1000) / 10) + " %" : "—" }), el("td", { text: solo ? "En el equilibrio" : fmt(i) })])); };
        var f = A.map(function (g) { return fila(g.grupo, [g]); }); if (A.length) f.push(fila("Total del crowdfunding", A, "is-total")); Z.forEach(function (g) { f.push(fila(g.grupo + " (aparte)", [g])); });
        var cap = s2(G, "capital"), inv = S.inv, dif = inv ? cap - inv.n : 0;
        return bloque("1 · Deuda total del crowdfunding", "Copiada de Crowdfunding en Puntos de equilibrio, con el dólar a " + tcTexto() + ".", [
            el("div", { class: "py-copia" }, [el("span", { text: "Total invertido" }), el("b", { text: plata(inv ? inv.n : cap) }), el("b", { class: "py-usd", text: "USD " + fmt((inv ? inv.n : cap) / tcHoy()) }),
                inv ? el("small", { class: Math.abs(dif) < 1 ? "pos" : "py-ojo", text: Math.abs(dif) < 1 ? "✓ Igual que en Puntos de equilibrio" : "La lista de préstamos suma " + plata(cap) + ": hay " + plata(Math.abs(dif)) + " de diferencia. Revisá si a algún inversionista le falta el número o el nombre en la planilla." }) : null]),
            el("div", { class: "py-scroll" }, [el("table", { class: "py-tabla" }, [th(["Grupo", PY ? "En guaraníes" : "En bolivianos", "En dólares", "Total en " + MON].concat(ven ? ["Atrasos aparte"] : []).concat(["Tasa anual", "Interés por mes"])), el("tbody", {}, f)])])]);
    }
    /* 2 · Cómo se liquida: hoy − lo que paga la venta = lo que queda, para la deuda y para el interés. */
    /* Lo que queda, año por año, hasta terminar. */
    function planCrowd(p) {
        if (!p.plan.length) return p.crowdDespues >= 1 ? el("p", { class: "op-msg is-warn", text: "Con 0 años se pagan solo intereses: los " + plata(p.crowdDespues) + " se siguen debiendo siempre." }) : null;
        var o = {}, ks = []; p.plan.forEach(function (x, i) { var y = P.sumarMes(p.desde, i + 1).slice(0, 4), a = o[y]; if (!a) { a = o[y] = { c: 0, i: 0, n: 0, l: [] }; ks.push(y); } a.l.push({ k: P.sumarMes(p.desde, i + 1), c: x.capital, i: x.interes, q: x.queda }); a.c += x.capital; a.i += x.interes; a.n++; a.q = x.queda; });
        var tc = p.plan.reduce(function (s, x) { return s + x.capital; }, 0), ti = p.plan.reduce(function (s, x) { return s + x.interes; }, 0), x0 = p.plan[0];
        return el("div", {}, [el("h3", { class: "py-h3", text: "Cómo termino de pagar lo que queda" }), el("p", { class: "op-muted", text: "Capital de " + plata(x0.capital) + " por mes más el interés, que va bajando. Primera cuota: " + plata(x0.capital + x0.interes) + ". Última: " + mesLargo(p.finPlan) + ". Tocá un año para verlo mes a mes." }),
            el("div", { class: "py-scroll" }, [el("table", { class: "py-tabla" }, [th(["Año", "Capital", "Intereses", "Total del año", "Queda debiendo"]), el("tbody", {}, [].concat.apply([], ks.map(function (y) {
                    var a = o[y], ab = !!S.planA[y], tr = el("tr", { class: "is-desp" + (ab ? " is-abierta" : ""), "data-plan": y, title: "Ver los meses de " + y }, [el("td", {}, [el("button", { type: "button", class: "pe-abrir", id: "plan-" + y, "aria-expanded": ab ? "true" : "false", text: (ab ? "▾ " : "▸ ") + y }), a.n < 12 ? el("small", { class: "py-nota", text: a.n + (a.n === 1 ? " mes" : " meses") }) : null]), el("td", { text: fmt(a.c) }), el("td", { text: fmt(a.i) }), el("td", { text: fmt(a.c + a.i) }), el("td", { class: a.q < 1 ? "pos" : "", text: fmt(a.q) })]);
                    tr.onclick = function () { S.planA[y] = !ab; var y0 = window.scrollY; pintar(); window.scrollTo(0, y0); var b = $("plan-" + y); if (b) b.focus({ preventScroll: true }); };
                    return [tr].concat(ab ? a.l.map(function (m) { return el("tr", { class: "py-mes" }, [el("td", { text: nomMes(m.k) }), el("td", { text: fmt(m.c) }), el("td", { text: fmt(m.i) }), el("td", { text: fmt(m.c + m.i) }), el("td", { class: m.q < 1 ? "pos" : "", text: fmt(m.q) })]); }) : []);
                }))
                .concat([el("tr", { class: "is-total" }, [el("td", { text: "Total" }), el("td", { text: fmt(tc) }), el("td", { text: fmt(ti) }), el("td", { text: fmt(tc + ti) }), el("td", { text: "0" })])]))])])]);
    }
    /* La planilla de egresos de la franquiciante: qué tengo que pagar por mes para administrar las franquicias. */
    function cambiar(f) { var m = Object.assign({}, S.mig || {}); f(m); S.mig = m; S.migSucio = true; var y0 = window.scrollY, id = document.activeElement && document.activeElement.id; pintar(); window.scrollTo(0, y0); var e = id && $(id); if (e) e.focus({ preventScroll: true }); }
    /* Los compromisos propios de un mes por rubro; lo que ya no se paga de cuotas (menos) sale de los bancos. */
    function respDe(p, monto, menos) {
        var o = {}, k = moldeDe(p, RESP); menos = menos || 0; if (!(k && repartir(o, mezcla(k, RESP), monto + menos))) o["Responsabilidades"] = monto + menos;
        if (menos) { var ks = Object.keys(o), b = ks.filter(function (x) { return /banc/i.test(x); })[0] || ks[0]; o[b] = Math.max(0, o[b] - menos); }
        return o;
    }
    /* 3 · Lo que sobra de la venta, menos bancos y terceros = lo que queda libre. */
    function pasoLibre(p) {
        var X = p.otras, D = p.deuda, c = p.cfg; if (!X || !D) return null;
        var usd = function (n) { return "USD " + fmt(n / c.tc); }, crowd = p.crowdAntes - p.crowdDespues, falta = p.crowdDespues + X.queda, porSuc = p.metas && p.metas.usdLibre, ori = X.lista.filter(function (x) { return x.original && x.saldo === x.de; }).length;
        var fila = function (n, v, cls, nota) { return el("tr", { class: cls || "" }, [el("td", {}, [n, nota ? el("small", { class: "py-nota", text: nota }) : null]), el("td", { text: v < 0 ? "−" + fmt(-v) : fmt(v) }), el("td", { class: "py-de", text: usd(Math.abs(v)) })]); };
        /* elegir qué se paga: una por una o todo el grupo */
        var elegir = function (l, si) { cambiar(function (m) {
            var ks = l.filter(function (x) { return !x.extra; }).map(function (x) { return x.k; }), ix = l.filter(function (x) { return x.extra; }).map(function (x) { return x.i; });
            m.otras_no = (m.otras_no || []).filter(function (k) { return ks.indexOf(k) < 0; }).concat(si ? [] : ks);
            if (ix.length) m.otras_extra = (m.otras_extra || []).map(function (z, j) { return ix.indexOf(j) >= 0 ? Object.assign({}, z, { no: !si }) : z; }); }); };
        var marca = function (id, on, txt, f) { var i = el("input", { type: "checkbox", id: id, "aria-label": txt }); i.checked = on; i.addEventListener("click", function (ev) { ev.stopPropagation(); }); i.addEventListener("change", function () { f(i.checked); }); return i; };
        var abrirGr = function (t, si) { S.grA[t] = si; var y = window.scrollY; pintar(); window.scrollTo(0, y); var e = $("gr-" + t); if (e) e.focus({ preventScroll: true }); };
        var tb = el("tbody"), tipo = function (t, tit) {
            var l = X.lista.filter(function (x) { return x.tipo === t; }); if (!l.length) return; var s0 = 0, s1 = 0, s2 = 0, ab = !!S.grA[t], van = l.filter(function (x) { return !x.no; }).length;
            var todos = marca("grm-" + t, van === l.length, "Pagar todos: " + tit, function (si) { elegir(l, si); }); todos.indeterminate = van > 0 && van < l.length;
            l.forEach(function (x) { s0 += x.saldo || 0; s1 += x.paga || 0; s2 += x.resta || 0; });
            var cab = el("tr", { class: "is-total py-gr" + (ab ? " is-abierta" : "") }, [el("td", {}, [el("div", { class: "py-elige" }, [todos, el("div", {}, [el("button", { type: "button", class: "pe-abrir", id: "gr-" + t, "aria-expanded": ab ? "true" : "false", text: (ab ? "▾ " : "▸ ") + tit }), el("small", { class: "py-nota", text: van + " de " + l.length + " elegidos para pagar" + (ab ? "" : ". Tocá para escoger") })])])]), el("td", { text: fmt(s0) }), el("td", { text: s1 ? fmt(s1) : "—" }), el("td", { class: s2 < 1 && s0 ? "pos" : "", text: s2 < 1 && s0 ? "Eliminado" : fmt(s2) })]);
            cab.onclick = function () { abrirGr(t, !ab); }; tb.appendChild(cab); if (!ab) return;
            l.forEach(function (x, i) {
                var saldo, n = x.n.replace(/\s+/g, " "), corto = n.length > 72 ? n.slice(0, 70) + "…" : n, nota = "", nom = corto;
                if (x.tipo === "banco" || x.extra) {
                    var id = "ot-" + x.k; saldo = el("input", { type: "number", min: "0", step: "any", id: id, value: x.saldo == null ? "" : x.saldo, placeholder: "Falta", class: "py-monto", "aria-label": "Saldo de " + corto });
                    saldo.addEventListener("change", function () { var v = saldo.value === "" ? null : Math.max(0, Number(saldo.value) || 0); cambiar(function (m) {
                        if (x.extra) { m.otras_extra = (m.otras_extra || []).map(function (z, j) { return j === x.i ? Object.assign({}, z, { m: v || 0 }) : z; }); return; }
                        m.otras_aj = (m.otras_aj || []).filter(function (z) { return z.k !== x.k; }); if (v != null && v !== x.de) m.otras_aj.push({ k: x.k, m: v }); }); });
                } else saldo = fmt(x.saldo);
                if (x.extra) { nom = el("input", { type: "text", maxlength: "80", id: "otn-" + x.i, class: "py-nom", value: x.n, placeholder: "A quién se le debe", "aria-label": "A quién se le debe" }); nom.addEventListener("change", function () { cambiar(function (m) { m.otras_extra = (m.otras_extra || []).map(function (z, j) { return j === x.i ? Object.assign({}, z, { c: nom.value }) : z; }); }); });
                    nota = el("button", { type: "button", class: "op-link", text: "Quitar", "aria-label": "Quitar " + (x.n || "deuda"), onclick: function () { cambiar(function (m) { m.otras_extra = (m.otras_extra || []).filter(function (z, j) { return j !== x.i; }); }); } }); }
                else nota = x.no ? "No se paga con la venta: se sigue debiendo" : x.saldo == null ? "Falta el saldo: la planilla no lo dice" : x.original && x.saldo === x.de ? "Es el monto original: hoy debés menos. Poné el saldo" : x.saldo !== x.de ? "Puesto a mano" + (x.de != null ? " (planilla: " + fmt(x.de) + ")" : "") : x.tipo === "banco" ? "Saldo de la planilla" + (x.fecha ? ", al " + x.fecha : "") : "Cuotas que faltan hasta " + mesLargo(Object.keys(x.porMes).sort().pop());
                tb.appendChild(el("tr", { class: x.no ? "py-no" : "" }, [el("td", { title: n }, [el("div", { class: "py-elige py-hijo" }, [marca("no-" + x.k, !x.no, "Pagar " + (corto || "esta deuda") + " con la venta", function (si) { elegir([x], si); }), el("div", {}, [nom, typeof nota === "string" ? el("small", { class: "py-nota" + (!x.no && (x.saldo == null || (x.original && x.saldo === x.de)) ? " py-ojo" : ""), text: nota }) : nota])])]), el("td", {}, [saldo]), el("td", { text: x.paga ? fmt(x.paga) : "—" }), el("td", { class: x.completo && x.saldo ? "pos" : "", text: x.resta == null ? "?" : x.completo && x.saldo ? "Eliminado" : fmt(x.resta) })]));
            });
        };
        /* el renglón de arriba dice cuántos se pagan y cuánto queda */
        var res = function (t) { var l = X.lista.filter(function (x) { return x.tipo === t; }), q = l.reduce(function (a, x) { return a + (x.resta || 0); }, 0); return !l.length ? "No hay ninguno cargado" : q < 1 ? "Quedan todos pagados (" + l.length + ")" : "Se siguen debiendo " + plata(q); };
        tipo("banco", "Total de bancos"); tipo("tercero", "Total de terceros");
        var g = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar mis deudas", onclick: function () { guardarMig(Object.assign({}, S.mig || {}), g); } }), n = ((S.mig || {}).otras_extra || []).length;
        return bloque("3 · Cuánto me queda después de vender", "Lo que entra paga primero el crowdfunding. Lo que sobra va directo a los bancos y después a las deudas con terceros.", [
            el("div", { class: "py-scroll" }, [el("table", { class: "py-tabla py-grande py-libre" }, [el("tbody", {}, [
                fila("Entra por la venta", p.entra), fila("Se paga de crowdfunding", -crowd, "", p.crowdDespues >= 1 ? "Quedan debiendo " + plata(p.crowdDespues) : "Queda pagado todo"), fila("Sobra de la venta", D.sobra, "is-total"),
                fila("Se paga a bancos", -X.banco, "", res("banco")), fila("Se paga a terceros", -X.tercero, "", res("tercero")), fila("Me queda libre", X.libre, "is-total py-gran"), fila("Deuda que queda en total", falta, "", "Crowdfunding, bancos y terceros")])])]),
            el("p", { class: "op-msg " + (falta < 1 && !X.sinSaldo ? "is-ok" : "is-warn"), text: X.dejada >= 1 && falta - X.dejada < 1 ? "Pagás todo lo que elegiste y te quedan libres " + plata(X.libre) + ". Siguen debiéndose " + plata(X.dejada) + " que dejaste sin marcar." : falta < 1 ? "Con esta venta quedás sin deudas" + (X.sinSaldo || !X.lista.some(function (x) { return x.tipo === "banco"; }) ? " de las que están cargadas" : "") + " y te quedan libres " + plata(X.libre) + "."
                : (D.sobra < 1 ? "Con este precio no sobra nada: " : "No alcanza para todo: ") + "quedan debiendo " + plata(falta) + (p.crowdDespues >= 1 ? " (" + plata(p.crowdDespues) + " de crowdfunding y " + plata(X.queda) + " de bancos y terceros)" : " de bancos y terceros") + "." + (porSuc ? " Para quedar sin deudas hay que cobrar USD " + fmt(Math.ceil(porSuc / 100) * 100) + " por sucursal; lo que pase de ahí te queda libre." : "") }),
            X.sinSaldo ? el("p", { class: "op-msg is-warn", text: X.sinSaldo === 1 ? "A 1 crédito le falta el saldo y no está descontado: cargalo abajo." : "A " + X.sinSaldo + " créditos les falta el saldo y no están descontados: cargalos abajo." }) : null,
            ori ? el("p", { class: "op-msg is-warn", text: (ori === 1 ? "De 1 crédito" : "De " + ori + " créditos") + " la planilla no dice el saldo: se descuenta el monto original del préstamo, que es lo máximo. Con el saldo real te queda más libre." }) : null,
            !X.lista.some(function (x) { return x.tipo === "banco"; }) ? el("p", { class: "op-msg is-warn", text: "No hay ningún banco cargado en la planilla de este país: si se debe alguno, agregalo abajo para que se descuente." }) : null,
            el("h3", { class: "py-h3", text: "Elegí qué se paga con la venta" }), el("p", { class: "op-muted", text: "Abrí bancos o terceros y marcá los que querés eliminar. Lo que dejes sin marcar se sigue debiendo y pagando por mes." }),
            X.lista.length ? el("div", { class: "py-scroll" }, [el("table", { class: "py-tabla py-otras" }, [th(["A quién", "Se debe", "Se paga con la venta", "Queda debiendo"]), tb])]) : el("p", { class: "op-muted", text: "La planilla de este país no trae créditos bancarios ni préstamos por pagar. Agregalos acá." }),
            el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "+ Agregar una deuda", onclick: function () { S.grA.tercero = true; cambiar(function (m) { m.otras_extra = (m.otras_extra || []).concat([{ c: "", m: 0 }]); }); var e = $("otn-" + n); if (e) e.focus(); } }), g, S.migSucio ? el("span", { class: "op-msg is-warn", text: "Hay cambios sin guardar" }) : null]),
            p.tipo.menosBanco ? el("p", { class: "op-muted", text: (X.sinBancos ? "Sin bancos dejás" : "Al eliminar créditos dejás") + " de pagar " + plata(p.tipo.menosBanco) + " por mes de cuotas. Ya está descontado en los puntos que siguen." }) : null]);
    }
    function pasoPlanilla(p) {
        var Q = planillaCentral(), t = p.tipo, tb = el("tbody"), y = p.desde.slice(0, 4);
        var extras = function () { return Q.extra.map(function (x) { return { c: x.c, m: x.m }; }); };
        var tit = function (x) { tb.appendChild(el("tr", { class: "is-total" }, [el("td", { colspan: "3", text: x })])); };
        var monto = function (id, v, et, f) { var i = el("input", { type: "number", min: "0", step: "any", id: id, value: v, class: "py-monto", "aria-label": et }); i.addEventListener("change", function () { f(Number(i.value) || 0); }); return i; };
        var fila = function (n, de, v, cls) { tb.appendChild(el("tr", { class: cls || "" }, [el("td", {}, [n]), el("td", { class: "py-de", text: de || "" }), el("td", {}, [typeof v === "number" ? fmt(v) : v])])); };
        tit("Administrar las franquicias");
        Q.auto.forEach(function (x, i) { fila((x.tab[0] === "3" ? "Sueldos · " : x.tab[0] === "1" ? "Alquiler · " : "") + x.c, x.m === x.de ? "De tu planilla · " + nomTab(x.tab) : "Cambiado a mano (tu planilla: " + fmt(x.de) + ")",
            monto("pl-a" + i, x.m, x.c, function (v) { cambiar(function (m) { m.planilla_aj = (m.planilla_aj || []).filter(function (z) { return z.k !== x.k; }); if (v !== x.de) m.planilla_aj.push({ k: x.k, m: v }); }); })); });
        Q.extra.forEach(function (x, i) {
            var n = el("input", { type: "text", maxlength: "80", value: x.c, id: "pl-n" + i, class: "py-nom", "aria-label": "Nombre del gasto", placeholder: "Nombre del gasto" }); n.addEventListener("change", function () { cambiar(function (m) { var l = extras(); l[i].c = n.value; m.planilla_extra = l; }); });
            var del = el("button", { type: "button", class: "op-link", text: "Quitar", "aria-label": "Quitar " + (x.c || "gasto"), onclick: function () { cambiar(function (m) { var l = extras(); l.splice(i, 1); m.planilla_extra = l; }); } });
            tb.appendChild(el("tr", {}, [el("td", {}, [n]), el("td", { class: "py-de" }, [x.m ? "" : "A completar · ", del]), el("td", {}, [monto("pl-e" + i, x.m, x.c || "Gasto nuevo", function (v) { cambiar(function (m) { var l = extras(); l[i].m = v; m.planilla_extra = l; }); })])]));
        });
        fila("Total de administrar las franquicias", "", Q.total, "is-total");
        if (!Q.total) fila("Mientras tanto se usa", "USD " + fmt(p.cfg.central_usd) + " por sucursal", t.central || 0); else if (Math.abs((t.central || 0) - Q.total) >= 1) fila("Aumento previsto para " + y, S.aj.crec_gas + " % por año, de Ajustes", t.central - Q.total);
        tit("Mis compromisos");
        var resto = Math.max(0, (t.egresos || 0) - (t.central || 0) - (t.extra || 0) - (t.capital || 0)), o = respDe(p, resto, t.menosBanco);
        Object.keys(o).sort().forEach(function (r) { if (o[r] >= 0.5) fila(r.replace(/^\d+\.\s*/, ""), "De tu planilla, a " + y, o[r]); });
        if (t.extra) fila("Intereses del crowdfunding", "Bajan cada mes", t.extra); if (t.capital) fila("Capital del crowdfunding", "Hasta " + mesLargo(p.finPlan), t.capital);
        fila("Total de egresos por mes", "", t.egresos || 0, "is-total py-gran");
        fila("Lo que cobramos a las franquicias", (Math.round(p.pct * 10) / 10) + " % de sus ventas", t.cobro || 0);
        var res = (t.cobro || 0) - (t.egresos || 0); tb.appendChild(el("tr", { class: "is-total" }, [el("td", { text: "Resultado del mes" }), el("td"), celdaRes(res)]));
        var g = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar mi planilla", onclick: function () { guardarMig(Object.assign({}, S.mig || {}), g); } });
        return bloque("5 · Mi planilla de egresos como franquiciante", "Lo que tengo que pagar por mes para administrar las franquicias. Cambiá un monto, agregá o quitá gastos: se recalcula todo.", [
            Q.auto.length ? null : el("p", { class: "op-msg is-warn", text: "La planilla «Punto de equilibrio» de este país no trae gastos de oficina: cargalos acá a mano." }),
            el("div", { class: "py-scroll" }, [el("table", { class: "py-tabla py-plan" }, [th(["Gasto", "De dónde sale", MON + " por mes"]), tb])]),
            el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "+ Agregar un gasto", onclick: function () { cambiar(function (m) { m.planilla_extra = extras().concat([{ c: "", m: 0 }]); }); var e = $("pl-n" + Q.extra.length); if (e) e.focus(); } }), g, S.migSucio ? el("span", { class: "op-msg is-warn", text: "Hay cambios sin guardar" }) : null]),
            t.extra || t.capital ? el("p", { class: "op-muted", text: "Cuando termines el crowdfunding" + (p.finPlan ? " (" + mesLargo(p.finPlan) + ")" : "") + ", tus egresos bajan a " + plata(t.egresos - (t.extra || 0) - (t.capital || 0)) + " y el resultado queda en " + plata(res + (t.extra || 0) + (t.capital || 0)) + " por mes, a valores de " + y + "." }) : null]);
    }
    function pasoLiquida(p) {
        var D = p.deuda, c = p.cfg, t = p.tipo; if (!D) return null;
        var u = c.sedes * (c.precio_usd + c.cuota_usd), d0 = p.crowdAntes, d1 = p.crowdDespues, i0 = (t.hoy || {}).extra || 0, i1 = t.extra || 0, usd = function (n) { return fmt(n / c.tc); };
        var fila = function (n, a, b, z, cls) { return el("tr", { class: cls || "" }, [el("td", { text: n }), el("td", { text: a }), el("td", { text: b }), el("td", { class: "py-queda", text: z })]); };
        var ven = p.vencen.reduce(function (a, v) { return a + v.monto; }, 0), otros = D.pagado - (d0 - d1);
        return bloque("2 · Cómo se liquida con la venta", c.sedes + " sucursales × USD " + fmt(c.precio_usd + c.cuota_usd) + " = USD " + fmt(u) + " = " + plata(p.entra) + ". Se eliminan primero los préstamos con la tasa más alta.", [
            el("div", { class: "py-scroll" }, [el("table", { class: "py-tabla py-grande" }, [th(["", "Hoy", "Se paga con la venta", "Queda"]), el("tbody", {}, [
                fila("Deuda en " + MON, fmt(d0), "−" + fmt(d0 - d1), fmt(d1), "is-total"), fila("Deuda en USD", usd(d0), "−" + usd(d0 - d1), usd(d1)),
                fila("Interés por mes en " + MON, fmt(i0), "−" + fmt(i0 - i1), fmt(i1), "is-total")])])]),
            el("p", { class: "op-msg " + (d1 < 1 ? "is-ok" : "is-warn"), text: d1 < 1 ? "La venta paga todo el crowdfunding" + (D.sobra ? " y sobran " + plata(D.sobra) + ". En el punto 3 está qué se hace con esa plata." : ".") : "Falta " + plata(d1) + " (USD " + usd(d1) + ") para terminar el crowdfunding: USD " + fmt(Math.ceil(d1 / c.tc / Math.max(1, c.sedes))) + " más por sucursal." }),
            otros >= 1 ? el("p", { class: "op-muted", text: "Con lo que sobra se pagan además " + plata(otros) + " de bancos y préstamos sueltos." }) : null,
            D.sinTC ? el("p", { class: "op-msg is-warn", text: "Hay USD " + fmt(D.sinTC) + " de deuda en dólares sin sumar: falta el tipo de cambio." }) : null,
            ven ? el("p", { class: "op-msg is-warn", text: "En los 12 meses desde " + mesLargo(p.desde) + " vence capital por " + plata(ven) + " de lo que queda. No está en el egreso por mes: hay que pagarlo o renegociarlo." }) : null,
            tablaDeuda(p), planCrowd(p)]);
    }
    /* 3 · Todos los egresos del mes, uno por uno: hoy, lo que se va y lo que queda; contra lo que cobramos como franquicia. */
    function pasoMes(p) {
        var t = p.tipo, h = t.hoy; if (!h || h.egresos == null) return null;
        var filas = [], enSuc = function (r) { return P.PISO_SUC.indexOf(r) >= 0; };
        var add = function (n, hoy, queda, nota) { if (!(Math.abs(hoy) >= 0.5 || Math.abs(queda) >= 0.5)) return; filas.push(el("tr", {}, [el("td", {}, [n, nota ? el("small", { class: "py-nota", text: nota }) : null]), el("td", { text: fmt(hoy) }), el("td", { class: queda < hoy - 0.5 ? "pos" : "", text: Math.abs(queda - hoy) < 0.5 ? "—" : (queda > hoy ? "+" : "−") + fmt(Math.abs(queda - hoy)) }), el("td", { text: fmt(queda) })])); };
        var partes = function (monto, filtro, seVa, otro) { var o = {}, k = moldeDe(p, filtro); if (!(k && repartir(o, mezcla(k, filtro), monto))) o[otro] = monto; Object.keys(o).sort().forEach(function (r) { add(r.replace(/^\d+\.\s*/, ""), o[r], seVa ? 0 : o[r], ""); }); };
        /* si las sucursales costaran más que el total, no puede quedar menos que cero */
        var suc = Math.min(t.sucursales, h.egresos - h.extra), cuo = h.cuotas || 0, tem = h.temporales || 0, resp = Math.max(0, h.egresos - h.extra - suc - cuo - tem), F = p.terminan || {};
        partes(suc, enSuc, true, "Costos de las sucursales"); var oa = respDe(p, resp, 0), ob = respDe(p, Math.max(0, resp - (t.menosBanco || 0)), t.menosBanco); Object.keys(oa).sort().forEach(function (r) { add(r.replace(/^\d+\.\s*/, ""), oa[r], ob[r], ob[r] < oa[r] - 0.5 ? "La venta paga créditos" : ""); });
        add("Préstamos por pagar y finiquitos", cuo, 0, F.cuotas ? "Se terminan: última cuota en " + mesLargo(F.cuotas.hasta) : cuo ? "Se pagan con lo que sobra de la venta" : ""); add("Proveedores temporales", tem, 0, F.temporales ? "Se terminan: último pago en " + mesLargo(F.temporales.hasta) : tem ? "Se pagan con lo que sobra de la venta" : "");
        add("Intereses del crowdfunding", h.extra, t.extra, p.crowdDespues == null ? "" : p.crowdDespues < 1 ? "La venta paga toda la deuda: no queda interés" : "Por los " + plata(p.crowdDespues) + " que se siguen debiendo"); if (t.capital) add("Capital del crowdfunding", 0, t.capital, "Se termina de pagar en " + mesLargo(p.finPlan)); add("Administrar las franquicias", 0, t.central, p.cfg.central_mes > 0 ? "Detalle en el punto 5, «Mi planilla de egresos»" : "USD " + fmt(p.cfg.central_usd) + " × " + p.cfg.sedes + " sucursales");
        var tot = function (n, a, b, cls) { var d = b - a; return el("tr", { class: "is-total" }, [el("td", { text: n }), el("td", { class: cls && a < 0 ? "neg" : "", text: fmt(a) }), el("td", { text: (d >= 0 ? "+" : "−") + fmt(Math.abs(d)) }), el("td", { class: cls ? (b < 0 ? "neg" : "pos") : "", text: fmt(b) })]); };
        var gQ = t.egresos, r0 = h.ingresos - h.egresos, r1 = t.cobro - gQ;
        return bloque("4 · Cada mes: antes y después", "Un mes ya como franquicia, sin lo que se termina de pagar. Lo que cobramos cubre el " + pct(gQ ? t.cobro / gQ : null) + " de los egresos que quedan.", [el("div", { class: "py-scroll" }, [el("table", { class: "py-tabla" }, [
            el("thead", {}, [el("tr", {}, [mesLargo(t.mes), "Como hoy", "Cambia", "Como franquicia"].map(function (x) { return el("th", { text: x }); }))]),
            el("tbody", {}, filas.concat([tot("Total de egresos", h.egresos, gQ), tot("Ingresos (" + (Math.round(p.pct * 10) / 10) + " % de " + fmt(t.red) + ")", h.ingresos, t.cobro), tot("Resultado del mes", r0, r1, true)]))])]),
            F.cuotas || F.temporales ? el("p", { class: "op-msg is-warn", text: "Mientras se liquidan, además hay que pagar " + [F.cuotas ? "préstamos por pagar y finiquitos por " + plata(F.cuotas.total) + " hasta " + mesLargo(F.cuotas.hasta) : "", F.temporales ? "proveedores temporales por " + plata(F.temporales.total) + " hasta " + mesLargo(F.temporales.hasta) : ""].filter(Boolean).join(" y ") + ". Ya está sumado en «Año por año»." }) : null,
            el("p", { class: "op-muted", text: "Se supone que se van todos los sueldos de la planilla. Los que sigan con nosotros (oficina, supervisión) tienen que estar en «Mi planilla de egresos». El fondo de marketing (2 %) no se cuenta: entra y se gasta en publicidad." })]);
    }
    /* 5 · Qué tendría que pasar para que cierre: a qué precio, con cuánto porcentaje o con cuántas ventas. */
    function pasoMetas(p) {
        var m = p.metas, c = p.cfg, t = p.tipo; if (!m || !(c.sedes > 0 && c.tc > 0)) return null;
        var act = c.precio_usd + c.cuota_usd, red = function (v) { return Math.ceil(v / 100) * 100; }, l = [act, 25000, 50000, 75000, 100000, 150000];
        if (m.usdEquilibrio > 0) l.push(red(m.usdEquilibrio)); if (m.usdTodo > 0) l.push(red(m.usdTodo)); if (m.usdLibre > 0) l.push(red(m.usdLibre));
        l = l.filter(function (v, i) { return v > 0 && l.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
        var li = function (a, b) { return el("li", {}, [el("span", { text: a }), el("b", { text: b })]); };
        return bloque("6 · A cuánto hay que vender", "Con " + c.sedes + " sucursales. Precio + cuota de entrada, por cada una." + (p.plan.length ? " El egreso incluye terminar el crowdfunding en " + c.anios_deuda + (c.anios_deuda === 1 ? " año." : " años.") : ""), [el("ul", { class: "py-lista" }, [
            li("Cobrar por sucursal (precio + cuota) para no perder por mes", m.usdEquilibrio == null ? "No alcanza ni sin deuda" : m.usdEquilibrio === 0 ? "Ya cierra" : "USD " + fmt(red(m.usdEquilibrio))),
            li("Cobrar por sucursal para terminar todo el crowdfunding (sin los bancos)", m.usdTodo ? "USD " + fmt(red(m.usdTodo)) : "—"),
            m.usdLibre ? li("Cobrar por sucursal para quedar sin crowdfunding, bancos ni terceros" + (p.otras && p.otras.sinSaldo ? " (sin contar los créditos a los que les falta el saldo)" : ""), "USD " + fmt(red(m.usdLibre))) : null,
            li("Resultado por mes sin ninguna deuda de crowdfunding", plata(m.sinDeuda)),
            li("O, con el precio de hoy: porcentaje a cobrar de las ventas", t.red ? (Math.ceil(t.egresos / t.red * 1000) / 10) + " %" : "—"),
            li("O, con el precio de hoy: ventas de la red por mes", p.pct ? plata(t.egresos / p.pct * 100) : "—")]),
            el("div", { class: "py-scroll" }, [el("table", { class: "py-tabla" }, [el("thead", {}, [el("tr", {}, ["Por sucursal (USD)", "Entra", "Queda de crowdfunding", "Te queda libre", "Egreso por mes", "Ingreso por mes", "Resultado por mes"].map(function (x) { return el("th", { text: x }); }))]),
                el("tbody", {}, l.map(function (v) { var f = m.fila(v); return el("tr", { class: v === act ? "is-hoy" : "" }, [el("td", { text: fmt(v) + (v === act ? " · lo simulado" : "") }), el("td", { text: fmt(f.entra) }), el("td", { text: fmt(f.queda) }), el("td", { class: f.libre >= 1 ? "pos" : "", text: fmt(f.libre) }), el("td", { text: fmt(f.egreso) }), el("td", { text: fmt(f.ingreso) }), celdaRes(f.resultado)]); }))])])]);
    }
    /* Lo que vende por mes cada sucursal de hoy (12 meses cerrados); sin las cerradas ni la oficina, igual que contarSedes. */
    function promSedes() {
        var o = S.suc && S.suc.p12 && S.suc.p12.prom, act = {}; if (!o) return null;
        ((S.suc.mes) || []).concat(S.suc.ant || []).forEach(function (f) { if (Number(f.total) > 0) act[P.norm(f.grupo)] = 1; });
        return E.promedios(Object.keys(o).filter(function (k) { return !/oficina/.test(k) && (act[k] || !Object.keys(act).length); }).map(function (k) { return { k: k, n: o[k].nombre || k, prom: o[k].prom, meses: o[k].n }; }));
    }
    /* Cada sucursal en dólares por mes: lo que vende (12 meses) y lo que cuesta (la planilla). Sin costo leído, null. */
    function sedesUSD(tc) {
        var R = promSedes(), cs = (S.costoSede && S.costoSede.sedes) || {};
        return R && tc > 0 ? R.lista.map(function (s) { var d = cs[s.k] && Number(cs[s.k].directo); return { n: s.n, meses12: s.meses, venta: s.prom / tc, costo: d > 0 ? d / tc : null }; }) : [];
    }
    /* ¿Un comprador puede pagar ese precio con lo que las sucursales ganan hoy? Si no, se avisa arriba de la simulación. */
    function avisoPrecio(c) {
        var L = window.PLANEXP; if (!L || !(c.precio_usd > 0)) return null;
        var v = L.valor(sedesUSD(c.tc), { precio: c.precio_usd, cuota: c.cuota_usd, regalia: c.regalia, marketing: window.FRANQ.modelo(S.frModelo || {}).marketing }); if (!v.promedio || v.promedio.cumple) return null;
        return el("p", { class: "op-msg is-warn" }, ["Ojo con el precio: con lo que ganan hoy, " + (v.cumplen ? "solo " + v.cumplen + " de " : "ninguna de ") + v.conCosto + " sucursales le devuelve su plata al comprador en " + L.META / 12 + " años. ", el("a", { href: "plan-expansion.html" + (PY ? "?pais=paraguay" : "") + "#pl_valor", text: "Ver cuánto vale cada una" })]);
    }
    /* Vender franquicias nuevas, una por una: cuánto venderían (el promedio de hoy u otro) y cuánto nos dejan. */
    function pasoNuevas(p) {
        var c = p.cfg, t = p.tipo, g = S.mig || {}, R = promSedes(), num = function (k, d) { var v = g[k]; v = v == null || v === "" ? d : Number(v); return isFinite(v) && v >= 0 ? v : d; };
        var auto = R ? R.promedio : c.sedes ? Math.round((t.red || 0) / c.sedes) : 0, venta = num("nv_venta", auto), n = Math.min(60, Math.round(num("nv_n", 5))), cada = Math.round(num("nv_cada", 3)), sube = Math.round(num("nv_sube", 6)), costo = num("nv_costo", 0), cuota = num("nv_cuota", c.cuota_usd);
        var X = E.nuevas({ n: n, cada: cada, venta: venta, pct: p.pct / 100, cuota: cuota * c.tc, costo: costo, sube: sube, desde: P.sumarMes(p.desde, 1), hasta: p.anios[p.anios.length - 1].anio, crec_ing: S.aj.crec_ing, crec_gas: S.aj.crec_gas });
        var campo = function (k, txt, v, ayuda, st) { var i = el("input", { type: "number", min: "0", step: st || "any", id: "nv-" + k, value: v }); i.addEventListener("change", function () { cambiar(function (m) { if (i.value === "") delete m["nv_" + k]; else m["nv_" + k] = Math.max(0, Number(i.value) || 0); }); }); return el("label", {}, [el("span", { text: txt }), i, ayuda ? el("small", { text: ayuda }) : null]); };
        var op = function (txt, v, id) { return el("button", { type: "button", class: "op-btn" + (venta === v ? " is-fuerte" : ""), id: "nv-op-" + id, "aria-pressed": venta === v ? "true" : "false", text: txt + " · " + fmt(v), onclick: function () { cambiar(function (m) { if (id === "prom") delete m.nv_venta; else m.nv_venta = v; }); } }); };
        var base = (t.cobro || 0) - (t.egresos || 0), sinC = base + (t.extra || 0) + (t.capital || 0), hacen = function (r) { return r >= 0 ? "Ya cierra sin sumar ninguna" : X.porMes > 0 ? Math.ceil(-r / X.porMes) + (Math.ceil(-r / X.porMes) === 1 ? " franquicia nueva" : " franquicias nuevas") : "No alcanza: cada una cuesta más de lo que deja"; };
        var li = function (a, b) { return el("li", {}, [el("span", { text: a }), el("b", { text: b })]); }, conC = (t.extra || 0) + (t.capital || 0) >= 1;
        var guardar = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar esta simulación", onclick: function () { guardarMig(Object.assign({}, S.mig || {}), guardar); } });
        return bloque("Franquicias nuevas, una por una", "Además de las " + c.sedes + " de hoy: cuánto vendería cada una y cuánto nos deja.", [
            el("h3", { class: "py-h3", text: "Cuánto vende por mes cada sucursal de hoy" }),
            R ? el("details", { class: "py-mas" }, [el("summary", { text: "Promedio " + plata(R.promedio) + " · la que más, " + fmt(R.mas) + " · la que menos, " + fmt(R.menos) + ". Ver una por una" }), el("div", { class: "py-scroll" }, [el("table", { class: "py-tabla py-proms" }, [th(["Sucursal", "Vende por mes", "Nos pagaría por mes", "Nos pagaría por año"]), el("tbody", {}, R.lista.map(function (x) { return el("tr", {}, [el("td", {}, [x.n, x.meses < 12 ? el("small", { class: "py-nota", text: "Con " + x.meses + (x.meses === 1 ? " mes" : " meses") + " de ventas" }) : null]), el("td", { text: fmt(x.prom) }), el("td", { text: fmt(x.prom * p.pct / 100) }), el("td", { text: fmt(x.prom * p.pct / 100 * 12) })]); })
                .concat([el("tr", { class: "is-total" }, [el("td", { text: "Promedio" }), el("td", { text: fmt(R.promedio) }), el("td", { text: fmt(R.promedio * p.pct / 100) }), el("td", { text: fmt(R.promedio * p.pct / 100 * 12) })])]))])]), el("small", { class: "op-muted", text: "Lo cobrado por sucursal en el sistema, de los últimos 12 meses cerrados. No incluye snacks ni alquileres que se cargan aparte." })])
                : el("p", { class: "op-msg is-warn", text: "Todavía no llegó la venta por sucursal: se usa el total de la red dividido entre las sucursales." }),
            el("h3", { class: "py-h3", text: "Cuánto vendería cada franquicia nueva" }),
            R ? el("div", { class: "op-acc" }, [op("Promedio", R.promedio, "prom"), op("La del medio", R.medio, "medio"), op("La que menos", R.menos, "menos"), op("La que más", R.mas, "mas")]) : null,
            el("div", { class: "py-form" }, [campo("venta", "Venta por mes de cada una (" + MON + ")", venta, "Elegí un promedio de arriba o poné el tuyo."), campo("n", "Cuántas franquicias nuevas", n, "", "1"), campo("cada", "Una nueva cada (meses)", cada, "La primera, el mes siguiente a la migración.", "1"),
                campo("sube", "Meses hasta llegar a esa venta", sube, "Arranca de a poco. 0 = vende todo desde el primer mes.", "1"), campo("cuota", "Cuota de entrada (USD)", cuota, "Se cobra una sola vez."), campo("costo", "Gasto nuestro por cada una, por mes (" + MON + ")", costo, "Si por cada franquicia nueva gastás algo más.")]),
            el("ul", { class: "py-lista" }, [
                li("Cada franquicia nueva vende por mes", plata(venta)), li("Nos deja por mes (" + (Math.round(p.pct * 10) / 10) + " %" + (costo ? ", menos nuestro gasto" : "") + ")", plata(X.porMes)), li("Nos deja por año, ya vendiendo eso", plata(X.porMes * 12)), li("Más la cuota de entrada, una sola vez", plata(cuota * c.tc)),
                li("Cuántas hacen falta para no perder por mes" + (conC ? ", pagando el crowdfunding" : ""), hacen(base))].concat(conC ? [li("Cuántas hacen falta ya sin crowdfunding", hacen(sinC))] : [])),
            n ? el("div", { class: "py-scroll" }, [el("table", { class: "py-tabla py-nuevas" }, [th(["Franquicia nueva", "Vende el primer año", "Nos deja el primer año, con la cuota", "Entre todas, por mes", "Nuestro resultado por mes"].concat(conC ? ["Ya sin crowdfunding"] : [])), el("tbody", {}, [el("tr", { class: "is-hoy" }, [el("td", { text: "Solo las " + c.sedes + " de hoy" }), el("td", { text: "—" }), el("td", { text: "—" }), el("td", { text: "—" }), celdaRes(base)].concat(conC ? [celdaRes(sinC)] : []))]
                .concat(X.lista.map(function (z) { return el("tr", {}, [el("td", {}, ["+" + z.i, el("small", { class: "py-nota", text: "Abre en " + mesLargo(z.abre) })]), el("td", { text: fmt(z.ventas1) }), el("td", { text: fmt(z.gana1) }), el("td", { text: fmt(z.mesTodas) }), celdaRes(base + z.mesTodas)].concat(conC ? [celdaRes(sinC + z.mesTodas)] : [])); })))])]) : null,
            n ? el("details", { class: "py-mas" }, [el("summary", { text: "Año por año: " + plata(X.total) + " más hasta " + X.anios[X.anios.length - 1].anio }), el("div", { class: "py-scroll" }, [el("table", { class: "py-tabla" }, [th(["Año", "Nuevas abiertas", "Venden", "Regalía y fee", "Cuotas de entrada", "Nuestro gasto", "Ganamos"]), el("tbody", {}, X.anios.map(function (a) { return el("tr", {}, [el("td", { text: String(a.anio) }), el("td", { text: fmt(a.abiertas) }), el("td", { text: fmt(a.ventas) }), el("td", { text: fmt(a.cobro) }), el("td", { text: fmt(a.cuotas) }), el("td", { text: fmt(a.costo) }), celdaRes(a.gana)]); }))])])]) : null,
            el("div", { class: "op-acc" }, [guardar, S.migSucio ? el("span", { class: "op-msg is-warn", text: "Hay cambios sin guardar" }) : null])]);
    }
    function resumenMigracion(p) {
        var c = p.cfg, t = p.tipo, eq = p.equilibrio, h = t.hoy || {};
        var kp = function (a, b, s, cls) { return el("div", { class: "py-kpi " + (cls || "") }, [el("span", { text: a }), el("b", { text: b }), s ? el("small", { text: s }) : null]); };
        return bloque("Resultado", c.sedes + " sucursales pasan a franquicia en " + mesLargo(p.desde) + ".", [el("div", { class: "py-kpis" }, [
            kp("Deuda de crowdfunding hoy", p.deuda ? plata(p.crowdAntes) : "—", p.deuda ? "USD " + fmt(p.crowdAntes / c.tc) : ""),
            kp("Entra por la venta", plata(p.entra), "USD " + fmt(p.entra / c.tc)),
            kp("Deuda que queda", p.deuda ? plata(p.crowdDespues) : "—", p.deuda ? (t.capital ? "Se termina en " + mesLargo(p.finPlan) + ": " + plata(t.capital + t.extra) + " por mes al empezar" : "Interés por mes: " + plata(t.extra || 0)) : "", p.deuda ? (p.crowdDespues < 1 ? "is-ok" : "is-bad") : ""),
            p.otras ? kp("Te queda libre de la venta", plata(p.otras.libre), p.deuda.sobra >= 1 ? "Sobran " + plata(p.deuda.sobra) + ", menos bancos y terceros" : "No sobra nada con este precio", p.otras.libre >= 1 ? "is-ok" : "is-bad") : null,
            kp("Resultado por mes hoy", plata((h.ingresos || 0) - (h.egresos || 0)), "Siguiendo como estamos", (h.ingresos || 0) >= (h.egresos || 0) ? "is-ok" : "is-bad"),
            kp("Resultado por mes como franquicia", plata(eq.margenMes), "Cobramos " + plata(eq.ingresoMes) + ", gastamos " + plata(eq.egresoMes), "is-fuerte " + (eq.margenMes >= 0 ? "is-ok" : "is-bad"))])]);
    }
    /* Toda la pestaña, en orden: ajustes, resultado, deuda, cómo se liquida, el mes, a cuánto vender y los años. */
    function vistaMigracion(p, T) {
        var suma = function (q) { return q.anios.filter(function (a) { return a.anio > +q.mesHoy.slice(0, 4); }).reduce(function (s2, a) { return s2 + (a.resultado || 0); }, 0); }, a = suma(p), b = suma(T.crowdfunding);
        /* el dato principal de cada punto, para leerlo sin abrirlo */
        var t = p.tipo, con = function (b, x) { if (b && x) b.setAttribute("data-res", x); return b; };
        return [avisoPrecio(p.cfg), formMigracion(true), resumenMigracion(p), con(pasoTotal(p), p.deuda ? plata(p.crowdAntes) : ""), con(pasoLiquida(p), !p.deuda ? "" : p.crowdDespues < 1 ? "Queda pagado todo" : "Quedan debiendo " + plata(p.crowdDespues)), con(pasoLibre(p), p.otras ? "Te quedan " + plata(p.otras.libre) : ""),
            con(pasoMes(p), "Resultado " + plata(t.cobro - t.egresos)), con(pasoPlanilla(p), "Gastás " + plata(t.egresos)), pasoMetas(p),
            bloque("7 · Los próximos " + S.aj.anios + " años", "Con la migración: " + plata(a) + ". Siguiendo como hoy: " + plata(b) + ". Diferencia: " + (a >= b ? "+" : "") + plata(a - b) + "." + (p.crowdAntes ? " Al final, con la migración debés " + plata(p.anios[p.anios.length - 1].deudaCrowd || 0) + " de crowdfunding; siguiendo como hoy, " + plata(p.crowdAntes) + ", porque hoy solo se pagan intereses." : ""), [grafico(p, "migracion")])].filter(Boolean);
    }

    function anioPorAnio(p, id, w) {
        /* por año: ingresos − egresos = resultado; un toque abre los meses */
        var tb = el("tbody");
        var conD = p.anios.some(function (a) { return a.deudaCrowd != null; }), conK = p.anios.some(function (a) { return a.capital > 0; }), celD = function (x) { return conD ? (conK ? [el("td", { text: x.capital ? fmt(x.capital) : x.deudaCrowd != null ? "0" : "—" })] : []).concat([el("td", { text: x.extra ? fmt(x.extra) : x.deudaCrowd != null ? "0" : "—" }), el("td", { class: x.deudaCrowd === 0 ? "pos" : "", text: x.deudaCrowd == null ? "—" : fmt(x.deudaCrowd) })]) : []; };
        p.anios.forEach(function (a) {
            var tr = el("tr", { "data-anio": a.anio, class: a.anio === +p.mesHoy.slice(0, 4) ? "is-hoy" : "", title: "Ver los meses de " + a.anio }, [el("td", {}, [(S.anio === a.anio ? "▾ " : "▸ ") + a.anio, tag(a.fuente)]), el("td", { text: fmt(a.ingresos) }), el("td", { text: fmtN(a.egresos), title: a.egresos != null && a.ingConGas !== a.ingresos ? "Egresos de los meses que tiene la planilla; el resultado cuenta solo esos meses." : null }), celdaRes(a.resultado), el("td", { text: pct(a.margen) }), celdaRes(a.acumulado)].concat(celD(a)));
            tr.onclick = function () { S.anio = S.anio === a.anio ? null : a.anio; pintar(); };
            tb.appendChild(tr);
            if (S.anio === a.anio) p.meses.filter(function (m) { return m.mes.slice(0, 4) === String(a.anio); }).forEach(function (m) {
                var ab = !!S.mesA[m.mes], trM = el("tr", { "data-mes": m.mes, class: m.mes === p.mesHoy ? "is-hoy" : "", title: "Ver los egresos de " + nomMes(m.mes) }, [el("td", { style: "padding-left:26px" }, [el("button", { type: "button", class: "pe-abrir", "aria-expanded": ab ? "true" : "false", text: (ab ? "▾ " : "▸ ") + nomMes(m.mes) }), tag(m.migrado || (m.fuenteIng === "proy" && m.fuenteGas === "proy") ? "proy" : m.fuenteIng === "curso" ? "curso" : m.fuenteIng === "real" && (m.fuenteGas === "real" || m.fuenteGas === "sin") ? "real" : "mixto")]),
                    el("td", { text: fmt(m.ingresos), title: m.fuenteIng === "curso" ? "Proyectado (" + p.baseIng.texto + "). Cobrado hasta hoy: " + plata(m.realHasta) + "; lo real entra cuando cierra el mes" : m.fuenteIng === "real" ? "Ingreso real del sistema" : "Proyectado" }),
                    el("td", { text: fmtN(m.egresos), title: m.fuenteGas === "sin" ? "Antes de la planilla: sin egresos" : (m.fuenteGas === "real" ? "Egreso de la planilla" : "Proyectado") + (m.extra ? " + intereses " + plata(m.extra) : "") }), celdaRes(m.resultado), el("td", { text: m.ingresos && m.resultado != null ? pct(m.resultado / m.ingresos) : "—" }), el("td", { text: "" })].concat(celD(m)));
                trM.onclick = function () { if (S.mesA[m.mes]) delete S.mesA[m.mes]; else S.mesA[m.mes] = true; pintar(); };
                tb.appendChild(trM); if (ab) detalleMes(m, id, p, { n: 6 + (conD ? 2 : 0) + (conK ? 1 : 0), ing: 1, eg: 2, f: fmt, niv: 2 }).forEach(function (x) { tb.appendChild(x); });
            });
        });
        w.appendChild(el("section", { class: "op-card" }, [el("div", { class: "py-cab" }, [el("h2", { text: "Año por año" }), el("span", { class: "op-muted", text: "Ingresos − egresos = resultado. Tocá un año para ver sus meses y un mes para ver sus egresos." + (conD ? " Deuda de crowdfunding: lo que se debe al cerrar cada año; mientras haya deuda se pagan intereses" + (id === "migracion" && p.crowdDespues < 1 ? ", y con la venta queda en cero." : ".") : "") })]),
            el("div", { class: "py-scroll", style: "margin-top:10px" }, [el("table", { class: "py-tabla" }, [el("thead", {}, [el("tr", {}, ["Año", "Ingresos", "Egresos", "Resultado", "Margen", "Acumulado"].concat(conK ? ["Capital de crowdfunding que se paga"] : []).concat(conD ? ["Intereses de crowdfunding", "Deuda de crowdfunding que queda"] : []).map(function (t) { return el("th", { text: t }); }))]), tb])])]));
        seguirEncabezado(tb.parentNode);
    }
    /* Intereses de los préstamos sin ningún pago anotado: no están en el gasto mensual, se acumulan. */
    function vistaAparte(a) {
        var f = function (x) { return el("tr", {}, [el("td", { text: x.n }), el("td", { text: (x.moneda === "USD" ? "USD " : MON + " ") + fmt(x.capital) }), el("td", { text: x.tasa + " %" }), el("td", { text: fmt(x.mes) }), el("td", { text: fmt(x.mes * 12) })]); };
        return el("section", { class: "op-card", id: "py-aparte", "data-res": plata(a.mes) + " por mes" }, [el("h2", { text: "Intereses que se acumulan, aparte del gasto mensual" }),
            el("p", { class: "op-muted", text: (a.lista.length === 1 ? "Este préstamo no tiene" : "Estos " + a.lista.length + " préstamos no tienen") + " ningún pago anotado en los meses de la planilla «Crowdfunding». Su interés no está sumado en el egreso ni en el resultado, pero se sigue debiendo. Si se empieza a pagar uno, anotá el pago en su mes y vuelve solo al gasto mensual." }),
            el("div", { class: "py-scroll" }, [el("table", { class: "py-tabla" }, [th(["Préstamo", "Capital", "Tasa anual", "Por mes (" + MON + ")", "En un año (" + MON + ")"]), el("tbody", {}, a.lista.map(f)),
                el("tfoot", {}, [el("tr", { class: "is-total" }, [el("td", { text: "Total aparte" }), el("td"), el("td"), el("td", { text: fmt(a.mes) }), el("td", { text: fmt(a.mes * 12) })])])])])]);
    }
    function vistaEscenario(id, T) {
        var p = T[id], esc = E.ESCENARIOS.filter(function (e) { return e.id === id; })[0], w = el("div", { style: "display:flex;flex-direction:column;gap:14px" });
        if (id === "migracion") { vistaMigracion(p, T).forEach(function (x) { w.appendChild(x); }); anioPorAnio(p, id, w); return w; }
        var eq = p.equilibrio, ult = p.anios[p.anios.length - 1], doce = p.anios.filter(function (a) { return a.anio > +p.mesHoy.slice(0, 4); }).reduce(function (s, a) { return s + a.resultado; }, 0);
        var anioHoy = p.anios.filter(function (a) { return a.anio === +p.mesHoy.slice(0, 4); })[0];
        /* meses ya cerrados de este año en los que la planilla guarda muchos menos egresos que un mes normal: el resultado sale inflado */
        var flojos = E.egresosIncompletos(p);
        var s1 = el("section", { class: "op-card" }, [el("div", { class: "py-cab" }, [el("h2", { text: esc.nombre }), el("span", { class: "op-muted", text: esc.ayuda })])]);
        /* sin planilla (ni historial) no hay egresos: no se muestra un resultado como si costara 0 */
        var sinGas = !(eq.egresoMes > 0), falta = "Falta enlazar la planilla «Punto de equilibrio» de este país";
        if (sinGas) { s1.appendChild(el("div", { class: "py-kpis", style: "margin-top:12px" }, [
            el("div", { class: "py-kpi is-fuerte" }, [el("span", { text: "Punto de equilibrio (egreso por mes)" }), el("b", { text: "—" }), el("small", { text: falta + " (Puntos de equilibrio → «Enlazar planillas»)." })]),
            el("div", { class: "py-kpi" }, [el("span", { text: "Ingreso por mes" }), el("b", { text: plata(eq.ingresoMes) }), el("small", { text: "Base: " + p.baseIng.texto })]),
            el("div", { class: "py-kpi" }, [el("span", { text: "Ingresos " + (anioHoy ? anioHoy.anio : "") }), el("b", { text: anioHoy ? plata(anioHoy.ingresos) : "—" }), el("small", { text: "Lo real del año + lo que falta proyectado" })])])); }
        else s1.appendChild(el("div", { class: "py-kpis", style: "margin-top:12px" }, [
            el("div", { class: "py-kpi is-fuerte" }, [el("span", { text: "Punto de equilibrio (egreso por mes)" }), el("b", { text: plata(eq.egresoMes) }), el("small", { text: "Base: " + p.baseGas.texto + (p.cuotaMes ? " + préstamos y finiquitos de este mes " + plata(p.cuotaMes) + " (después, solo lo que trae la planilla)" : "") + (p.tempMes ? " + proveedores temporales " + plata(p.tempMes) + " (cada uno hasta su último mes)" : "") + (p.extraMes ? " + intereses " + plata(p.extraMes) : "") + (id === "crowdfunding" && !T.manual && T.interes.aparte && T.interes.aparte.mes ? ". Aparte, sin sumar: " + plata(T.interes.aparte.mes) + " de intereses que se acumulan" : "") })]),
            el("div", { class: "py-kpi" }, [el("span", { text: "Ingreso por mes" }), el("b", { text: plata(eq.ingresoMes) }), el("small", { text: "Base: " + p.baseIng.texto })]),
            el("div", { class: "py-kpi " + (eq.margenMes >= 0 ? "is-ok" : "is-bad") }, [el("span", { text: "Resultado por mes" }), el("b", { text: plata(eq.margenMes) }), el("small", { text: "Cubre " + pct(eq.cobertura) + " del equilibrio" })]),
            flojos ? el("div", { class: "py-kpi" }, [el("span", { text: "Resultado " + anioHoy.anio }), el("b", { text: "Incompleto" }), el("small", { text: "En " + flojos + (flojos === 1 ? " mes" : " meses") + " de este año la planilla no guardó todos los egresos. Con lo que hay daría " + plata(anioHoy.resultado) + ", pero está inflado." })])
                : el("div", { class: "py-kpi " + (anioHoy && anioHoy.resultado >= 0 ? "is-ok" : "is-bad") }, [el("span", { text: "Resultado " + (anioHoy ? anioHoy.anio : "") }), el("b", { text: anioHoy ? plata(anioHoy.resultado) : "—" }), el("small", { text: "Lo real del año + lo que falta proyectado" })]),
            el("div", { class: "py-kpi " + (doce >= 0 ? "is-ok" : "is-bad") }, [el("span", { text: "Resultado próximos " + S.aj.anios + " años" }), el("b", { text: plata(doce) }), el("small", { text: flojos ? "Desde " + (+p.mesHoy.slice(0, 4) + 1) + ", sin contar este año" : "Acumulado a " + ult.anio + ": " + plata(ult.acumulado) })])
        ]));
        s1.appendChild(grafico(p, id));
        w.appendChild(s1);
        /* respaldo: de qué renglones de la planilla sale el egreso por mes */
        if (!sinGas && p.baseGas.mes && S.aj.base_gas !== "tres") {
            var kb = p.baseGas.mes, sr = el("section", { class: "op-card", id: "py-respaldo" }, [el("div", { class: "py-cab" }, [el("h2", { text: "De dónde salen los egresos · " + mesLargo(kb) }), el("span", { class: "op-muted", text: "Tocá un egreso para ver su detalle, uno por uno." })])]);
            var mb = p.meses.filter(function (m) { return m.mes === kb; })[0]; sr.appendChild(tablaRubros(kb, id, mb.egresos, mb.extra)); w.appendChild(sr);
            var kp = s1.querySelector(".py-kpi.is-fuerte"); kp.classList.add("is-toca"); kp.title = "Ver de dónde sale"; kp.appendChild(el("button", { type: "button", class: "pe-abrir", text: "▸ Ver de dónde sale" }));
            kp.onclick = function () { abrir(sr, true, true); sr.scrollIntoView({ behavior: "smooth", block: "start" }); };
        }
        if (P.enlaces(S.cfg.equilibrio || "").length && S.cosTab) w.appendChild(vistaHistorial(p.mesHoy));
        if (id === "limpio" && S.suc) w.appendChild(vistaSucursales(p.mesHoy));
        

        anioPorAnio(p, id, w);

        if (id === "crowdfunding") {
            var it = T.interes, s3 = el("section", { class: "op-card" }, [el("h2", { text: "Intereses del crowdfunding" })]);
            if (T.manual) s3.appendChild(el("p", { text: "Se usa el interés por mes cargado a mano en Ajustes: " + plata(T.extra) + "." }));
            else if (it.detalle.length) s3.appendChild(el("ul", { class: "py-lista" }, it.detalle.map(function (d) { return el("li", {}, [el("span", { text: d.t }), el("b", { text: plata(d.anual) + " al año" })]); }).concat([el("li", {}, [el("span", { text: "Por mes" }), el("b", { text: plata(it.mes) })])])));
            else s3.appendChild(el("p", { class: "op-muted", text: S.cfErr || "La planilla «Crowdfunding» no trae columnas de capital y tasa para calcular los intereses. Podés cargar el interés por mes en Ajustes." }));
            if (it.sinTipoCambioUSD > 0 && !T.manual) s3.appendChild(el("p", { class: "op-msg is-warn", text: "Hay USD " + fmt(it.sinTipoCambioUSD) + " de intereses al año en dólares que no se suman: cargá el tipo de cambio en Ajustes." }));
            w.appendChild(s3);
            if (!T.manual && it.aparte && it.aparte.mes > 0) w.appendChild(vistaAparte(it.aparte));
        }
        return w;
    }

    /* ---------- crecimiento a 10 años: las de hoy como franquicia más las que se van abriendo, cada año más rápido ---------- */
    var RITMOS = [["Tranquilo", 10], ["Medio", 20], ["Rápido", 35]], CX = 10;
    function graficoCrecer(X) {
        var svg = d3.create("svg").attr("class", "py-graf"), cont = el("div", { style: "position:relative" }, [svg.node()]);
        requestAnimationFrame(function dibujar() {
            if (cont.isConnected && !cont.clientWidth && window.ResizeObserver) { var ro = new ResizeObserver(function () { if (cont.clientWidth) { ro.disconnect(); dibujar(); } }); ro.observe(cont); return; }
            var W = cont.clientWidth || 800, H = 300, m = { t: 26, r: 12, b: 26, l: 62 }, A = X.anios, x = d3.scaleBand().domain(A.map(function (a) { return a.anio; })).range([m.l, W - m.r]).padding(0.25), y = d3.scaleLinear().domain(d3.extent([0].concat(A.map(function (a) { return a.gana; })))).nice().range([H - m.b, m.t]);
            svg.attr("viewBox", "0 0 " + W + " " + H).attr("role", "img").attr("aria-label", "Lo que ganamos por año y cuántas franquicias hay abiertas");
            svg.append("g").attr("class", "eje").attr("transform", "translate(0," + (H - m.b) + ")").call(d3.axisBottom(x).tickSizeOuter(0).tickFormat(function (d) { return W > 560 ? d : "’" + String(d).slice(2); }));
            svg.append("g").attr("class", "eje").attr("transform", "translate(" + m.l + ",0)").call(d3.axisLeft(y).ticks(5).tickFormat(corto));
            svg.append("line").attr("class", "cero").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(0)).attr("y2", y(0));
            A.forEach(function (a) {
                svg.append("rect").attr("class", a.gana >= 0 ? "ing" : "gas").attr("x", x(a.anio)).attr("width", x.bandwidth()).attr("y", y(Math.max(0, a.gana))).attr("height", Math.abs(y(a.gana) - y(0))).append("title").text(a.anio + " · ganamos " + plata(a.gana) + " · " + a.abiertas + " abiertas");
                svg.append("text").attr("class", "py-cx-n").attr("text-anchor", "middle").attr("x", x(a.anio) + x.bandwidth() / 2).attr("y", y(Math.max(0, a.gana)) - 6).text(a.abiertas + (W > 760 ? " abiertas" : ""));
            });
        });
        cont.appendChild(el("p", { class: "op-muted", style: "margin:6px 0 0", text: "La barra es lo que ganamos ese año; el número de arriba, cuántas franquicias hay abiertas al terminarlo." }));
        return cont;
    }
    function vistaCrecer(p) {
        var c = p.cfg, g = S.mig || {}, R = promSedes(), num = function (k, d, max) { var v = g[k]; v = v == null || v === "" ? d : Number(v); return isFinite(v) && v >= 0 ? Math.min(v, max || Infinity) : d; };
        var auto = R ? R.promedio : c.sedes ? Math.round((p.tipo.red || 0) / c.sedes) : 0, venta = num("nv_venta", auto), sube = Math.round(num("nv_sube", 6)), cuota = num("nv_cuota", c.cuota_usd), ritmo = num("cx_ritmo", 20, 100);
        /* si no se cargó: un cuarto de lo que hoy cuesta la oficina por sucursal; sin planilla de oficina, los USD por sucursal de Franquicias */
        var cAuto = c.central_mes > 0 && c.sedes ? Math.round(c.central_mes / c.sedes / 4) : Math.round((c.central_usd || 0) * c.tc), costo = num("cx_costo", cAuto), sinGas = !(p.tipo.egresos != null), mano = g.cx_mano || {}, hayMano = Object.keys(mano).length > 0;
        var base = p.meses.filter(function (m) { return m.migrado; }).map(function (m) { var d = (m.extra || 0) + (m.capital || 0); return { mes: m.mes, red: m.red || 0, cobro: m.cobro || 0, deuda: d, gasto: Math.max(0, (m.egresos || 0) - d) }; });
        var calc = function (rt, mn) { return E.expansion({ base: base, sedes: c.sedes, desde: p.desde, anios: CX, ritmo: rt, mano: mn, venta: venta, pct: p.pct / 100, cuota: cuota * c.tc, costo: costo, sube: sube, crec_ing: S.aj.crec_ing, crec_gas: S.aj.crec_gas }); };
        var X = calc(ritmo, mano), X0 = calc(0, null), u = X.ultimo, conD = X.anios.some(function (a) { return a.deuda >= 1; });
        var campo = function (k, txt, v, ayuda, at) { var i = el("input", Object.assign({ type: "number", min: "0", step: "any", id: "cx-" + k, value: v }, at || {})); i.addEventListener("change", function () { cambiar(function (m) { if (i.value === "") delete m[k]; else m[k] = Math.max(0, Number(i.value) || 0); }); }); return el("label", {}, [el("span", { text: txt }), i, el("small", { text: ayuda })]); };
        var kp = function (a, b, s2, cls) { return el("div", { class: "py-kpi " + (cls || "") }, [el("span", { text: a }), el("b", { text: b }), el("small", { text: s2 })]); };
        var guardar = function () { var b = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar mi plan", onclick: function () { guardarMig(Object.assign({}, S.mig || {}), b); } }); return b; }, sucio = function () { return S.migSucio ? el("span", { class: "op-msg is-warn", text: "Hay cambios sin guardar" }) : null; };
        var botones = el("div", { class: "op-acc" }, RITMOS.map(function (q) { var on = !hayMano && ritmo === q[1]; return el("button", { type: "button", id: "cx-r" + q[1], class: "op-btn" + (on ? " is-fuerte" : ""), "aria-pressed": on ? "true" : "false", text: q[0] + " · " + q[1] + " % por año", onclick: function () { cambiar(function (m) { m.cx_ritmo = q[1]; delete m.cx_mano; }); } }); })
            .concat(hayMano ? [el("button", { type: "button", id: "cx-auto", class: "op-btn", text: "Borrar lo puesto a mano", onclick: function () { cambiar(function (m) { delete m.cx_mano; }); } })] : []));
        /* la tabla: un renglón por año (se toca y salen los meses); «Abrimos» se escribe ahí mismo */
        var tb = el("tbody"), cel = function (v) { return el("td", { text: fmt(v) }); };
        var fila = function (z) { return [cel(z.ventas), cel(z.cobro), cel(z.cuotas), cel(z.gasto)].concat(conD ? [cel(z.deuda)] : []).concat([celdaRes(z.gana), celdaRes(z.acum)]); };
        X.anios.forEach(function (a) {
            var ab = !!S.cxA[a.anio], i = el("input", { type: "number", min: "0", max: "500", step: "1", id: "cx-n" + a.anio, class: "py-cx-in" + (a.manual ? " is-mano" : ""), value: a.abre, "aria-label": "Cuántas abrimos en " + a.anio });
            i.addEventListener("click", function (ev) { ev.stopPropagation(); });
            i.addEventListener("change", function () { cambiar(function (m) { var o = Object.assign({}, m.cx_mano || {}); if (i.value === "") delete o[a.anio]; else o[a.anio] = Math.min(500, Math.max(0, Math.round(Number(i.value) || 0))); if (Object.keys(o).length) m.cx_mano = o; else delete m.cx_mano; }); });
            var tr = el("tr", { "data-cx": String(a.anio), class: ab ? "is-abierta" : "" }, [el("td", {}, [el("button", { type: "button", class: "pe-abrir", id: "cx-a" + a.anio, "aria-expanded": ab ? "true" : "false", text: (ab ? "▾ " : "▸ ") + a.anio })]), el("td", {}, [i]), el("td", { text: fmt(a.abiertas) })].concat(fila(a)));
            tr.onclick = function () { if (ab) delete S.cxA[a.anio]; else S.cxA[a.anio] = true; var y = window.scrollY; pintar(); window.scrollTo(0, y); var e = $("cx-a" + a.anio); if (e) e.focus({ preventScroll: true }); };
            tb.appendChild(tr); if (!ab) return;
            var parte = function (n, v, co, cu, ga, de) { var gn = co + cu - ga - de; return el("tr", { class: "py-mes" }, [el("td", { text: n }), el("td"), el("td")].concat([cel(v), cel(co), cel(cu), cel(ga)]).concat(conD ? [cel(de)] : []).concat([celdaRes(gn), el("td")])); };
            tb.appendChild(parte("Las " + c.sedes + " de hoy", a.ventas - a.vNuevas, a.cobro - a.cNuevas, 0, a.gasto - a.gNuevas, a.deuda)); tb.appendChild(parte("Las nuevas", a.vNuevas, a.cNuevas, a.cuotas, a.gNuevas, 0));
            a.meses.forEach(function (m) { tb.appendChild(el("tr", { class: "py-mes" }, [el("td", { text: nomMes(m.mes) }), el("td", { text: m.abre ? "+" + m.abre : "—" }), el("td", { text: fmt(m.abiertas) })].concat(fila(m)))); });
        });
        tb.appendChild(el("tr", { class: "is-total" }, [el("td", { text: "En " + CX + " años" }), el("td", { text: "+" + X.nuevas }), el("td", { text: fmt(X.abiertas) })].concat(["ventas", "cobro", "cuotas", "gasto"].concat(conD ? ["deuda"] : []).map(function (k) { return cel(X.anios.reduce(function (s2, a) { return s2 + a[k]; }, 0)); })).concat([celdaRes(X.total), el("td")])));
        var comp = [["Sin abrir ninguna", X0]].concat(RITMOS.map(function (q) { return [q[0] + " (" + q[1] + " % por año)", calc(q[1], null)]; })).concat(hayMano || !RITMOS.some(function (q) { return q[1] === ritmo; }) ? [["Tu plan", X]] : []);
        return el("div", { style: "display:flex;flex-direction:column;gap:14px" }, [
            bloque("Resultado a " + CX + " años", "Las " + c.sedes + " de hoy como franquicia desde " + mesLargo(p.desde) + ", más las que se van abriendo.", [
                sinGas ? el("p", { class: "op-msg is-warn", text: "Falta enlazar la planilla «Punto de equilibrio» de este país: no están descontados nuestros gastos de hoy." }) : null,
                el("div", { class: "py-kpis" }, [
                    kp("Ganamos en " + CX + " años", plata(X.total), "Ya descontados nuestros gastos y el crowdfunding", "is-fuerte " + (X.total >= 0 ? "is-ok" : "is-bad")), kp("Ganamos en " + u.anio, plata(u.gana), plata(u.gana / u.meses.length) + " por mes", u.gana >= 0 ? "is-ok" : "is-bad"), kp("Franquicias abiertas en " + u.anio, fmt(X.abiertas), "Las " + c.sedes + " de hoy + " + X.nuevas + " nuevas"),
                    kp("Si no abrimos ninguna", plata(X0.total), "En los mismos " + CX + " años", X0.total >= 0 ? "is-ok" : "is-bad"), kp("Lo que suma abrir", plata(X.total - X0.total), "Tu plan menos no abrir ninguna", X.total >= X0.total ? "is-ok" : "is-bad"), kp("Cuotas de entrada", plata(X.anios.reduce(function (s2, a) { return s2 + a.cuotas; }, 0)), X.nuevas + " × USD " + fmt(cuota) + ". Ya están sumadas")]),
                p.caja >= 1 ? el("p", { class: "op-muted", text: "Aparte, y sin sumarlo acá, te quedan libres " + plata(p.caja) + " de vender las " + c.sedes + " de hoy (módulo «Migración a franquicia», punto 3)." }) : null]),
            bloque("1 · Cuántas abrimos cada año y cuánto ganamos", "Cada año se abre un porcentaje de las que ya están abiertas: mientras más hay, más se abren. Elegí un ritmo o escribí en «Abrimos» el número de cada año; los años que siguen se recalculan solos. Tocá un año para ver sus meses.", [
                botones, el("div", { class: "py-scroll" }, [el("table", { class: "py-tabla py-cx" }, [th(["Año", "Abrimos", "Total abiertas", "Venden entre todas", "Cobramos (" + (Math.round(p.pct * 10) / 10) + " %)", "Cuotas de entrada", "Gastamos"].concat(conD ? ["Pagamos de crowdfunding"] : []).concat(["Ganamos", "Acumulado"])), tb])]), el("div", { class: "op-acc" }, [guardar(), sucio()])]),
            bloque("2 · Lo que ganamos por año", "", [graficoCrecer(X)]),
            bloque("3 · Qué pasa si aceleramos", "El mismo negocio con distintos ritmos de apertura.", [el("div", { class: "py-scroll" }, [el("table", { class: "py-tabla" }, [th(["Ritmo", "Nuevas", "Abiertas en " + u.anio, "Ganamos en " + u.anio, "Ganamos en " + CX + " años"]), el("tbody", {}, comp.map(function (q) { return el("tr", { class: q[1].total === X.total && q[1].nuevas === X.nuevas ? "is-hoy" : "" }, [el("td", { text: q[0] }), el("td", { text: fmt(q[1].nuevas) }), el("td", { text: fmt(q[1].abiertas) }), celdaRes(q[1].ultimo.gana), celdaRes(q[1].total)]); }))])])]),
            bloque("4 · Con qué números se calcula", "Cambiá uno y se recalcula todo.", [el("div", { class: "py-form" }, [
                campo("cx_ritmo", "Ritmo: cuánto crece la red por año (%)", ritmo, "20 % = una nueva por año cada 5 abiertas.", { max: "100" }), campo("nv_venta", "Venta por mes de cada nueva (" + MON + ")", venta, R ? "El promedio de hoy es " + fmt(R.promedio) + ". Es el mismo dato de «Una por una»." : "El total de la red dividido entre las sucursales."),
                campo("nv_sube", "Meses hasta llegar a esa venta", sube, "Arranca de a poco."), campo("nv_cuota", "Cuota de entrada (USD)", cuota, "Se cobra una sola vez, al abrir."), campo("cx_costo", "Gasto nuestro por cada nueva, por mes (" + MON + ")", costo, "Más franquicias piden más gente nuestra. " + (c.central_mes > 0 ? "Puesto de entrada: un cuarto de lo que hoy cuesta la oficina por sucursal." : "Puesto de entrada: USD " + fmt(c.central_usd) + ", como en Franquicias."))]),
                el("p", { class: "op-muted", text: "Las ventas suben " + S.aj.crec_ing + " % y los gastos " + S.aj.crec_gas + " % por año, y las de hoy pasan a franquicia en " + mesLargo(p.desde) + " (se cambia en «Migración a franquicia»). La cuota de entrada y el dólar quedan fijos. Se supone que ninguna cierra." }), el("div", { class: "op-acc" }, [guardar(), sucio()])])]);
    }

    /* ---------- ajustes ---------- */
    function vistaAjustes() {
        var A = S.aj, ent = {}, prov = {};
        function campo(k, txt, ayuda, attrs) { var i = el("input", Object.assign({ type: "number", step: "any", value: A[k] }, attrs || {})); ent[k] = i; return el("label", {}, [txt, i, el("small", { text: ayuda })]); }
        function sel(k, txt, ops, ayuda) { var s = el("select", {}, ops.map(function (o) { var op = el("option", { value: o[0], text: o[1] }); if (A[k] === o[0]) op.selected = true; return op; })); ent[k] = s; return el("label", {}, [txt, s, el("small", { text: ayuda })]); }
        var g = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar ajustes", onclick: function () {
            var a = { v: 4 }; Object.keys(ent).forEach(function (k) { a[k] = ent[k].value; }); a.fin_prov = Object.assign({}, A.fin_prov); Object.keys(prov).forEach(function (k) { a.fin_prov[k] = prov[k].value; }); a = E.ajustes(a);
            g.disabled = true; msg("Guardando…");
            ref("proyectado").set({ ajustes: a, fecha_aj: new Date().toISOString(), por: (window.CM_USUARIO && CM_USUARIO.nombre) || "" }, { merge: true })
                .then(function () { S.aj = a; msg("Ajustes guardados para este país.", "ok"); S.vista = "limpio"; pintar(); }, function (e) { msg(errTxt(e), "bad"); g.disabled = false; });
        } });
        var general = el("section", { class: "op-card" }, [el("h2", { text: "Ajustes de la proyección" }), el("p", { class: "op-muted", text: "Se guardan para este país y valen para las tres versiones. Los meses que ya pasaron siempre usan lo real." }),
            el("div", { class: "py-form", style: "margin-top:10px" }, [
                campo("crec_ing", "Crecimiento de ingresos por año (%)", "Cuánto suben los ingresos cada año desde el próximo (no se usa con el histórico: ahí manda la tendencia real)."),
                campo("crec_gas", "Crecimiento de egresos por año (%)", "Inflación de alquileres, sueldos y servicios."),
                sel("base_ing", "Cómo se proyectan los ingresos", [["doce", "Promedio de los últimos 12 meses cerrados"], ["historico", "Con el histórico: el mismo mes del año pasado × la tendencia de los últimos 12 meses"], ["tres", "Promedio de los 3 últimos meses cerrados"], ["ultimo", "Último mes cerrado"], ["curso", "Mes en curso estimado a fin de mes"]], "Por defecto, el promedio de los últimos 12 meses cerrados (un año completo, con meses buenos y malos). Con el histórico se respeta la temporada de cada mes (enero, julio y diciembre bajan; septiembre y octubre suben). Las otras parten de un monto fijo y crecen con el % de arriba."),
                sel("base_gas", "Egreso por mes de partida", [["alto", "El mes más alto de los últimos 3"], ["tres", "Promedio de los 3 últimos meses hasta hoy"], ["ultimo", "Último mes hasta hoy"]], "Desde dónde arrancan los egresos proyectados. Los meses futuros de la planilla no se usan: vienen cargados a medias."),
                campo("anios", "Años a proyectar", "De 1 a 20.", { step: "1", min: "1", max: "20" }),
                campo("interes_mes", "Interés de crowdfunding por mes (" + MON + ")", "Solo se usa si la planilla «Crowdfunding» no trae el interés.")
            ]),
            (S.temps || []).length ? el("div", { style: "margin-top:14px" }, [el("h3", { text: "Proveedores temporales: último mes de cada uno" }), el("p", { class: "op-muted", text: "Vacío: termina con lo que trae la planilla. Los préstamos por pagar y finiquitos terminan solos, con sus cuotas." }),
                el("div", { class: "py-form" }, S.temps.map(function (x) { var i = el("input", { type: "month", value: E.finProv(x.n, A.fin_prov) }); prov[E.norm(x.n)] = i; return el("label", {}, [x.n, i, el("small", { text: plata(x.monto) + " por mes" })]); }))]) : null,
            el("div", { class: "op-acc", style: "margin-top:12px" }, [g])]);
        return el("div", { style: "display:flex;flex-direction:column;gap:14px" }, [general]);
    }

    function avisos() {
        var l = [];
        if (S.resErr) l.push(el("p", { class: "op-msg is-warn", text: "Egresos: " + S.resErr + (Object.keys(S.hist).length ? " Se usa el historial guardado." : "") }));
        if (S.ingErr) l.push(el("p", { class: "op-msg is-warn", text: "Ingresos: " + S.ingErr + (Object.keys(S.hist).length ? " Se usa el historial guardado." : "") }));
        l.push(el("p", { class: "op-muted", style: "margin:0", text: "Ingresos reales: lo cobrado por mes desde que arrancó el sistema (" + nomMes(INI.slice(0, 7)) + ")" + (PY ? ", ventas del ERP de Calistenia Paraguay." : ": paquetes del sistema más snacks y alquileres del ERP desde que se registran ahí.") +
            " Egresos reales: de cada mes, lo más alto que se vio en la planilla «Punto de equilibrio» y en el «Historial» de cada pestaña (la planilla pone en 0 lo que ya se pagó); el tablero lo guarda, así el histórico se completa solo." }));
        return l;
    }

    function tabs() {
        var t = $("py-tabs"); t.textContent = "";
        (CONSTR ? CONSTR.TABS : NUEVAS ? [["crecer", "Proyección a 10 años"], ["unauna", "Una por una"]] : MIGRA ? [] : E.ESCENARIOS.filter(function (e) { return e.id !== "migracion"; }).map(function (e) { return [e.id, e.nombre]; }).concat([["ajustes", "Ajustes"]])).forEach(function (x) {
            var b = el("button", { type: "button", role: "tab", class: S.vista === x[0] ? "is-on" : "", "aria-selected": S.vista === x[0] ? "true" : "false", text: x[1] });
            b.onclick = function () { S.vista = x[0]; if (CONSTR) try { history.replaceState(null, "", "#" + x[0]); } catch (e) {} pintar(); }; t.appendChild(b);
        });
        t.appendChild(el("button", { type: "button", class: "op-link", style: "margin-left:auto", text: "↻ Actualizar", onclick: function () { cargar(); } }));
    }
    /* ---------- cada punto se achica y se abre tocando su título ----------
       Cerrados de entrada, salvo el resumen de cada pestaña; lo que cada persona abre queda recordado en su navegador. */
    var ABRE = "cm_proy_abiertos", abiertos = {}; try { abiertos = JSON.parse(localStorage.getItem(ABRE) || "{}") || {}; } catch (e) { abiertos = {}; }
    function claveDe(t) { return S.vista + "|" + E.norm(String(t).replace(/^\d+ · /, "").replace(/ · .*$/, "").replace(/\d+/g, "")).trim(); }
    function abrir(c, si, guardar) {
        c.classList.toggle("is-cerrado", !si); var b = c.querySelector(".py-plegar"); b.setAttribute("aria-expanded", si ? "true" : "false");
        if (guardar) { abiertos[c.getAttribute("data-pliega")] = si ? 1 : 0; try { localStorage.setItem(ABRE, JSON.stringify(abiertos)); } catch (e) {} }
    }
    function plegar(v) {
        var L = [].slice.call(v.querySelectorAll("section.op-card")).filter(function (c) { return c.querySelector("h2"); }); if (!L.length) return;
        var todo = el("button", { type: "button", class: "op-btn", id: "py-todo" }), rot = function () { todo.textContent = L.some(function (c) { return c.classList.contains("is-cerrado"); }) ? "Abrir todo" : "Achicar todo"; };
        L.forEach(function (c, i) {
            var h = c.querySelector("h2"), t = h.textContent, k = claveDe(t), b = el("button", { type: "button", class: "py-plegar", id: "plegar-" + k.replace(/[^a-z0-9]+/g, "-") }, [el("span", { text: t })]);
            if (c.getAttribute("data-res")) b.appendChild(el("em", { text: c.getAttribute("data-res") }));
            h.textContent = ""; h.appendChild(b); c.classList.add("py-pliega"); c.setAttribute("data-pliega", k);
            /* el título queda siempre a la vista; el resto se esconde al cerrar */
            var cab = h; while (cab.parentNode !== c) cab = cab.parentNode; cab.classList.add("py-pcab");
            abrir(c, abiertos[k] != null ? !!abiertos[k] : S.vista === "migracion" ? /^Resultado/.test(t) : S.vista === "ajustes" || !!CONSTR || i === 0 || (S.vista === "crecer" && i === 1));
            b.onclick = function () { abrir(c, c.classList.contains("is-cerrado"), true); rot(); };
            /* las listas de adentro («Ver una por una») también siguen abiertas cuando se recalcula */
            [].slice.call(c.querySelectorAll("details")).forEach(function (d, j) { var kd = k + "|" + j; if (S.detA[kd]) d.open = true; d.addEventListener("toggle", function () { S.detA[kd] = d.open; }); });
        });
        todo.onclick = function () { var si = L.some(function (c) { return c.classList.contains("is-cerrado"); }); L.forEach(function (c) { abrir(c, si, true); }); rot(); };
        rot(); v.insertBefore(el("div", { class: "py-todo" }, [el("span", { class: "op-muted", text: "Tocá un título para abrirlo o achicarlo." }), todo]), v.firstChild);
    }
    function pintar() { pintarVista(); if (!(CONSTR && CONSTR.PLAN)) plegar($("py-vista")); }
    /* Lo que «Construir y vender» necesita de acá: los mismos supuestos y datos que usan los otros módulos. */
    var APRETADO = false; window.addEventListener("pointerdown", function () { APRETADO = true; }, true); ["pointerup", "pointercancel"].forEach(function (e) { window.addEventListener(e, function () { APRETADO = false; }, true); });
    function ctxConstruir() {
        var c = migCfg(), R = promSedes(), t = window.CONSTRUIR.tasaMedia(E.pagoDeuda(S.prest || [], 0, c.tc, 0).lista);
        /* lo que queda libre si se venden las de hoy (Migración a franquicia), como dato para arrancar */
        var libre = 0; try { libre = c.precio_usd > 0 && c.tc > 0 ? Math.round((armar().migracion.caja || 0) / c.tc) : 0; } catch (e) {}
        return { libre: libre, el: el, fmt: fmt, plata: plata, msg: msg, errTxt: errTxt, ref: ref, bloque: bloque, nomMes: nomMes, MON: MON, tc: c.tc, hoy: hoyISO(), tasaReal: t != null,
            def: { costo: 0, crowd_pct: 100, tasa: t, meses_obra: 3, meses_venta: 3, deja: 0, precio: c.precio_usd, cuota: c.cuota_usd, regalia: c.regalia, venta_mes: R ? Math.round(R.promedio / c.tc) : 0 },
            repintar: function (arriba) { var y = window.scrollY, a = document.activeElement && document.activeElement.id, hacer = function () { var f = document.activeElement && document.activeElement.id || a; pintar(); window.scrollTo(0, arriba ? 0 : y); var i = f && $(f); if (i && !arriba) i.focus({ preventScroll: true }); }; /* si el cambio vino de tocar un botón, primero se deja terminar el toque */ if (APRETADO) window.addEventListener("pointerup", function () { setTimeout(hacer, 30); }, { once: true }); else setTimeout(hacer, 0); } };
    }
    /* Lo que «Plan de expansión» junta: lo de arriba más lo que vende y cuesta cada sucursal, la empresa de hoy y la migración. Todo en dólares. */
    function ctxPlan() {
        var c = migCfg(), T = null, x = ctxConstruir(); try { T = armar(); } catch (e) {}
        var eq = T && T.crowdfunding.equilibrio, t = T && T.migracion && T.migracion.tipo;
        return Object.assign(x, { modelo: window.FRANQ.modelo(S.frModelo || {}),
            sedes: sedesUSD(c.tc), reciente: (function () { var l = Object.keys(S.ing || {}).filter(function (k) { return k < hoyISO().slice(0, 7) && S.ing[k] > 0; }).sort().slice(-3), n = contarSedes(); return l.length && n && c.tc > 0 ? l.reduce(function (a, k) { return a + S.ing[k]; }, 0) / l.length / n / c.tc : 0; })(),
            hoyEmp: eq && eq.ingresoMes > 0 ? { ingreso: eq.ingresoMes / c.tc, resultado: eq.egresoMes > (T.extra || 0) ? eq.margenMes / c.tc : null, interes: (T.extra || 0) / c.tc } : null,
            migra: t && S.res ? { sedes: c.sedes, cobra: t.cobro / c.tc, gasta: t.egresos / c.tc } : null,
            vacios: planillaCentral().extra.filter(function (e) { return !(e.m > 0) && e.c; }).map(function (e) { return e.c.toLowerCase(); }),
            irA: function (v) { S.vista = v; try { history.replaceState(null, "", "#" + v); } catch (e) {} pintar(); window.scrollTo(0, 0); },
            aplicar: function (mig, mod) { S.mig = Object.assign({}, S.mig || {}, mig); S.frModelo = Object.assign({}, S.frModelo || {}, mod); } });
    }
    function pintarVista() {
        tabs(); var v = $("py-vista"); v.textContent = "";
        if (S.vista === "ajustes") { v.appendChild(vistaAjustes()); return; }
        if (!S.listo) { v.appendChild(el("p", { class: "op-muted", text: "Leyendo la planilla y los ingresos del sistema…" })); return; }
        if (CONSTR) { v.appendChild(CONSTR.vista(S.vista, CONSTR.PLAN ? ctxPlan() : ctxConstruir())); return; }
        if (!S.res && !Object.keys(S.hist).length && !Object.keys(S.ing || {}).length) { avisos().forEach(function (a) { v.appendChild(a); }); return; }
        /* el crecimiento mira 10 años desde la migración, aunque en Ajustes se proyecten menos */
        var aj0 = S.aj, T; if (S.vista === "crecer") S.aj = Object.assign({}, aj0, { anios: Math.max(aj0.anios, CX + 2) }); try { T = armar(); } finally { S.aj = aj0; }
        /* lo que falta va arriba; de dónde salen los datos, al pie */
        var av = avisos(), pie = av.pop(); av.forEach(function (a) { v.appendChild(a); });
        v.appendChild(S.vista === "crecer" ? vistaCrecer(T.migracion) : S.vista === "unauna" ? pasoNuevas(T.migracion) : vistaEscenario(S.vista, T)); pie.style.marginTop = "14px"; v.appendChild(pie);
    }
    /* el enlace viejo a esta proyección lleva al módulo nuevo */
    if (!NUEVAS && /[?&]ver=crecer\b/.test(location.search)) { location.replace("vender-franquicias.html" + (PY ? "?pais=paraguay" : "")); return; }
    function cargar() {
        msg("Leyendo…");
        return ref("archivos").get().then(function (d) { S.cfg = d.exists ? d.data() : {}; }, function (e) { msg(errTxt(e), "bad"); })
            .then(function () { return Promise.all([leerResumen(), P.leerTc(db(), PY).catch(function () {}).then(leerCrowd), leerIngresos(), leerGuardado(), leerCostosTab(), CONSTR ? CONSTR.cargar(ref) : null]); })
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
