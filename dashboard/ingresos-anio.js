/* =====================================================================================================
   Ingresos del año por sucursal. Bolivia y Paraguay (?pais=paraguay), el mismo módulo.
   Fuente: reporte de ventas agrupado por sucursal, un pedido por mes (el mismo que usa el Tablero de sedes).
   Los meses ya cerrados quedan guardados en este navegador, así no se vuelven a pedir.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay";
    var MON = PY ? "Gs" : "Bs", LOC = PY ? "es-PY" : "es-BO";
    var INICIO = PY ? 2026 : 2021;
    var MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null) e.setAttribute(k, v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function plata(n) { return MON + " " + Math.round(n || 0).toLocaleString(LOC); }
    function corto(n) { n = n || 0; if (n >= 1e6) return (n / 1e6).toLocaleString(LOC, { maximumFractionDigits: 1 }) + " M"; if (n >= 1e3) return Math.round(n / 1e3).toLocaleString(LOC) + " mil"; return Math.round(n).toLocaleString(LOC); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: PY ? "America/Asuncion" : "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    function parse(r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } r = r || {}; return r.result && !r.filas && r.total == null ? r.result : r; }
    function llamar(t, a) { return window.CM.llamar(t, a).then(parse, function () { return {}; }); }
    function norm(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim(); }
    function finMes(y, m) { return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); }

    var CK = "ing_anio_v2_" + (PY ? "py" : "bo");
    function leerCache() { try { return JSON.parse(localStorage.getItem(CK) || "{}") || {}; } catch (e) { return {}; } }
    function guardarCache(c) { try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {} }
    try { localStorage.removeItem("ing_anio_" + (PY ? "py" : "bo")); } catch (e) {}   // formato viejo (solo paquetes)

    /* Cada mes: { "<sucursal>": { p: paquetes, s: snacks, a: alquileres } }.
       Paraguay: el ERP trae todo junto y el reporte ya lo separa.
       Bolivia: paquetes del sistema de Calistenia; snacks y alquileres del ERP (desde abril de 2026), que el servidor
       guarda por mes en snk_bo/AAAA-MM con la sucursal de cada venta. */
    var SNK_INI = "2026-04";
    /* De a 3 pedidos a la vez y con reintentos: si se piden los 24 meses juntos (año + año anterior), el sistema
       rechaza algunos y esos meses quedaban en cero, sin comparación. */
    var activos = 0, cola = [];
    function enTurno(fn) {
        return new Promise(function (ok) {
            var correr = function () { activos++; fn().then(function (d) { activos--; var sig = cola.shift(); if (sig) sig(); ok(d); }); };
            if (activos < 3) correr(); else cola.push(correr);
        });
    }
    function espera(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
    function pedirMes(k, hasta, intento) {
        return enTurno(function () { return llamar("reporte_ventas", { desde: k + "-01", hasta: hasta, agrupar_por: "sucursal" }); }).then(function (r) {
            if (r && r.filas) return r;
            if ((intento || 0) >= 5) return {};
            return espera(1500 * ((intento || 0) + 1)).then(function () { return pedirMes(k, hasta, (intento || 0) + 1); });
        });
    }
    function mesPaquetes(k, hasta) {
        return pedirMes(k, hasta).then(function (r) {
            if (!r.filas) return null;
            var o = {};
            r.filas.forEach(function (f) {
                var n = String(f.grupo || "Sin sucursal").trim(), x = o[n] || (o[n] = { p: 0, s: 0, a: 0 }), t = Number(f.total) || 0;
                if (PY && f.paquetes != null) { x.p += Number(f.paquetes) || 0; x.s += Number(f.snacks) || 0; x.a += Number(f.alquileres) || 0; }
                else x.p += t;
            });
            return o;
        });
    }
    /* Bolivia: nombres de las sucursales del ERP (para juntar los snacks con la sucursal del sistema). */
    var sucErp = null;
    function nombresErp() {
        if (sucErp) return Promise.resolve(sucErp);
        try { var c = JSON.parse(localStorage.getItem("ing_anio_sucerp") || "null"); if (c && Date.now() - c.f < 7 * 864e5) { sucErp = c.m; return Promise.resolve(sucErp); } } catch (e) {}
        if (!window.ERP || !window.ERP.pedir) return Promise.resolve({});
        return window.ERP.pedir({ version: "1.0", service: "empresa", component: "sucursal", type: "getAll", key_empresa: window.ERP.KEY_EMPRESA, key_usuario: (window.CM_USUARIO && CM_USUARIO.key_usuario) || "" }, 30000).then(function (r) {
            var m = {}, d = r && r.data; (Array.isArray(d) ? d : Object.keys(d || {}).map(function (k) { return d[k]; })).forEach(function (x) { if (x && x.key) m[x.key] = String(x.descripcion || "").trim(); });
            sucErp = m; try { localStorage.setItem("ing_anio_sucerp", JSON.stringify({ f: Date.now(), m: m })); } catch (e) {}
            return m;
        }, function () { return {}; });
    }
    function lineas(it) { if (Array.isArray(it)) return it; return String(it || "").split(";").filter(Boolean).map(function (x) { var q = x.split(","); return [q[0], Number(q[1]) || 0, Number(q[2]) || 0, Number(q[3]) || 0]; }); }
    /* Snacks y alquileres de un mes por sucursal del ERP: { key_sucursal: { s, a } } (null si no se pudo leer). */
    function mesSnacks(k, cache) {
        if (PY || k < SNK_INI) return Promise.resolve({});
        if (cache["snk_" + k]) return Promise.resolve(cache["snk_" + k]);
        var listo = window.CMFB && CMFB.listo ? CMFB.listo : Promise.resolve();
        return listo.then(function () {
            if (!window.firebase || !firebase.apps.length || !firebase.auth().currentUser) return null;
            return firebase.firestore().collection("snk_bo").doc(k).get().then(function (d) {
                var o = {}, vs = d.exists ? (d.data().ventas || {}) : {};
                Object.keys(vs).forEach(function (kv) {
                    var v = vs[kv]; if (!v || v.a) return;
                    var x = o[v.s || ""] || (o[v.s || ""] = { s: 0, a: 0 });
                    lineas(v.it).forEach(function (l) { var mt = l[1] * l[2]; if (l[3] === 1) x.a += mt; else if (l[3] !== 2) x.s += mt; });
                });
                if (k < E.h.slice(0, 7) && d.exists && d.data().completo !== false) cache["snk_" + k] = o;
                return o;
            });
        }).catch(function () { return null; });
    }
    /* Junta el nombre de una sucursal del ERP con el del sistema de Calistenia. */
    function limpio(t) { return norm(t).replace(/\b(calistenia|company|sucursal|sede|bolivia|gym|santa cruz)\b/g, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim(); }
    function emparejar(nomErp, nombresSis) {
        var n = norm(nomErp), l = limpio(nomErp);
        var exacto = nombresSis.filter(function (x) { return norm(x) === n; })[0]; if (exacto) return exacto;
        var igual = nombresSis.filter(function (x) { return l && limpio(x) === l; })[0]; if (igual) return igual;
        var parte = nombresSis.filter(function (x) { var y = limpio(x); return l && y && (y.indexOf(l) >= 0 || l.indexOf(y) >= 0); });
        return parte.length === 1 ? parte[0] : (nomErp || "Sin sucursal (snacks)");
    }
    function mes(y, m, h, cache) {
        var k = y + "-" + String(m).padStart(2, "0");
        var cerrado = k < h.slice(0, 7);
        if (k > h.slice(0, 7)) return Promise.resolve({});
        var paq = cerrado && cache[k] ? Promise.resolve(cache[k]) : mesPaquetes(k, cerrado ? finMes(y, m) : h);
        return Promise.all([paq, mesSnacks(k, cache), PY ? Promise.resolve({}) : nombresErp()]).then(function (r) {
            if (!r[0]) return null;
            if (cerrado) cache[k] = r[0];
            var o = JSON.parse(JSON.stringify(r[0])), sis = Object.keys(r[0]);
            if (r[1] === null) o.__faltaSnk = true;
            Object.keys(r[1] || {}).forEach(function (ks) {
                var t = r[1][ks]; if (!t.s && !t.a) return;
                var n = emparejar((r[2] || {})[ks] || "", sis), x = o[n] || (o[n] = { p: 0, s: 0, a: 0 });
                x.s += t.s; x.a += t.a;
            });
            return o;
        });
    }
    /* El año: [12 meses], hasta el mes de hoy. */
    function anio(y, h, cache) {
        var l = []; for (var m = 1; m <= 12; m++) l.push(mes(y, m, h, cache));
        return Promise.all(l);
    }

    var E = { anio: null, suc: "", que: "todo", datos: null, ant: null, h: null };
    var QUE = { todo: "Todo (paquetes + snacks + alquileres)", p: "Solo paquetes", s: "Solo snacks", a: "Solo alquileres" };
    function monto(x, que) { if (!x || typeof x !== "object") return 0; que = que || E.que; return que === "todo" ? (x.p || 0) + (x.s || 0) + (x.a || 0) : (x[que] || 0); }

    function nombres(meses) {
        var vistos = {}, l = [];
        meses.forEach(function (o) { Object.keys(o || {}).forEach(function (n) { if (n.indexOf("__") === 0) return; var k = norm(n); if (!vistos[k]) { vistos[k] = n; l.push(n); } }); });
        return { l: l, mapa: vistos };
    }
    function valor(o, suc, que) {
        if (!o) return 0;
        var t = 0; Object.keys(o).forEach(function (k) { if (k.indexOf("__") === 0) return; if (!suc || norm(k) === suc) t += monto(o[k], que); }); return t;
    }

    function pintar() {
        var v = $("ia-vista"); v.innerHTML = "";
        var h = E.h, y = E.anio, actual = y === +h.slice(0, 4), mesHoy = actual ? +h.slice(5, 7) : 12;
        var meses = E.datos, ant = E.ant || [];
        var faltanAnt = (ant || []).filter(function (x) { return x === null; }).length;
        var faltan = meses.filter(function (x) { return x === null; }).length, faltaSnk = meses.some(function (x) { return x && x.__faltaSnk; });
        var nm = nombres(meses.concat(ant)), suc = E.suc;

        /* Filtros */
        var selA = el("select", { id: "ia-anio", onchange: function () { E.anio = +this.value; cargar(); } });
        for (var a = +h.slice(0, 4); a >= INICIO; a--) selA.appendChild(el("option", { value: a, text: a }));
        selA.value = y;
        var selS = el("select", { id: "ia-suc", onchange: function () { E.suc = this.value; pintar(); } }, [el("option", { value: "", text: "Todas las sucursales" })]);
        nm.l.slice().sort(function (p, q) { return p.localeCompare(q, "es"); }).forEach(function (n) { selS.appendChild(el("option", { value: norm(n), text: n })); });
        selS.value = suc;
        var selQ = el("select", { id: "ia-que", onchange: function () { E.que = this.value; pintar(); } });
        Object.keys(QUE).forEach(function (q) { selQ.appendChild(el("option", { value: q, text: QUE[q] })); });
        selQ.value = E.que;
        v.appendChild(el("div", { class: "ia-filtros" }, [el("label", {}, ["Año", selA]), el("label", {}, ["Sucursal", selS]), el("label", {}, ["Qué sumar", selQ])]));

        /* Totales */
        var porMes = meses.map(function (o) { return valor(o, suc); });
        var porMesAnt = ant.map(function (o) { return valor(o, suc); });
        var total = porMes.reduce(function (s, x) { return s + x; }, 0);
        var mismoAnt = porMesAnt.slice(0, mesHoy).reduce(function (s, x) { return s + x; }, 0);
        var totAnt = porMesAnt.reduce(function (s, x) { return s + x; }, 0);
        var cerrados = actual ? mesHoy - 1 : 12;
        var prom = cerrados > 0 ? porMes.slice(0, cerrados).reduce(function (s, x) { return s + x; }, 0) / cerrados : 0;
        var mejorAnt = -1; porMesAnt.forEach(function (x, i) { if (x > 0 && (mejorAnt < 0 || x > porMesAnt[mejorAnt])) mejorAnt = i; });
        var mejor = -1; porMes.forEach(function (x, i) { if (x > 0 && (mejor < 0 || x > porMes[mejor])) mejor = i; });
        function varia(a2, b2) { if (!b2) return null; var p = (a2 - b2) / b2 * 100; return el("span", { class: p >= 0 ? "ia-sube" : "ia-baja", text: (p >= 0 ? "▲ " : "▼ ") + Math.abs(p).toFixed(1) + "% vs " + (y - 1) + (actual ? " a la misma fecha" : "") }); }
        function kpi(t, n, extra) { return el("div", { class: "ia-kpi" }, [el("small", { text: t }), el("b", { text: n }), extra || null]); }
        v.appendChild(el("div", { class: "ia-kpis" }, [
            kpi((actual ? "Llevamos en " : "Total de ") + y, plata(total), varia(total, actual ? mismoAnt : totAnt)),
            actual ? kpi("Este mes (" + MESES[mesHoy - 1] + ")", plata(porMes[mesHoy - 1]), varia(porMes[mesHoy - 1], 0)) : (y - 1 >= INICIO ? kpi("Total de " + (y - 1), plata(totAnt)) : null),
            kpi("Promedio por mes cerrado", cerrados ? plata(prom) : "—", cerrados && porMesAnt.length ? varia(prom, porMesAnt.slice(0, cerrados).reduce(function (s2, x) { return s2 + x; }, 0) / cerrados) : null),
            kpi("Mejor mes", mejor >= 0 ? MESES[mejor] : "—", mejor >= 0 ? el("span", { text: plata(porMes[mejor]) + (mejorAnt >= 0 ? " · en " + (y - 1) + ": " + MESES[mejorAnt] + " " + plata(porMesAnt[mejorAnt]) : "") }) : null),
            actual && y - 1 >= INICIO ? kpi("Año " + (y - 1) + " completo", plata(totAnt)) : null
        ]));

        /* Desglose del año: paquetes, snacks y alquileres */
        var dP = meses.reduce(function (t, o) { return t + valor(o, suc, "p"); }, 0), dS = meses.reduce(function (t, o) { return t + valor(o, suc, "s"); }, 0), dA = meses.reduce(function (t, o) { return t + valor(o, suc, "a"); }, 0), dT = dP + dS + dA;
        function pz(n) { return dT ? " (" + (n / dT * 100).toFixed(1) + "%)" : ""; }
        v.appendChild(el("div", { class: "ia-kpis" }, [
            el("div", { class: "ia-kpi" }, [el("small", { text: "Paquetes" }), el("b", { text: plata(dP) }), el("span", { text: pz(dP).trim() })]),
            el("div", { class: "ia-kpi" }, [el("small", { text: "Snacks" }), el("b", { text: plata(dS) }), el("span", { text: pz(dS).trim() })]),
            el("div", { class: "ia-kpi" }, [el("small", { text: "Alquileres" }), el("b", { text: plata(dA) }), el("span", { text: pz(dA).trim() })])
        ]));

        /* Gráfico de 12 meses (línea punteada = año anterior) */
        var tope = Math.max.apply(null, porMes.concat(porMesAnt).concat([1]));
        var g = el("div", { class: "ia-graf", role: "img", "aria-label": "Ingreso por mes de " + y });
        porMes.forEach(function (x, i) {
            var c = el("div", { class: "ia-col", title: MESES[i] + " " + y + ": " + plata(x) + (porMesAnt[i] ? " · " + (y - 1) + ": " + plata(porMesAnt[i]) : "") });
            if (porMesAnt[i]) { var an = el("i", { class: "ant" }); an.style.bottom = "calc(22px + " + (porMesAnt[i] / tope * 100) + "% - " + (porMesAnt[i] / tope * 22) + "px)"; c.appendChild(an); }
            var b = el("i"); b.style.height = "calc(" + (x / tope * 100) + "% - " + (x / tope * 22) + "px)"; if (!(i < mesHoy)) b.style.opacity = ".25";
            c.appendChild(b); c.appendChild(el("em", { text: MESES[i] })); g.appendChild(c);
        });
        v.appendChild(g);
        v.appendChild(el("p", { class: "ia-nota", text: "Barra roja: " + y + ". Línea punteada: " + (y - 1) + ". Pasá el dedo o el mouse por un mes para ver el monto." }));

        /* Tabla: sucursal × mes */
        var filas = nm.l.map(function (n) {
            var k = norm(n), m = meses.map(function (o) { return valor(o, k); });
            var tp = meses.reduce(function (t, o) { return t + valor(o, k, "p"); }, 0), ts = meses.reduce(function (t, o) { return t + valor(o, k, "s"); }, 0), ta = meses.reduce(function (t, o) { return t + valor(o, k, "a"); }, 0);
            return { n: n, k: k, m: m, tp: tp, ts: ts, ta: ta, t: m.reduce(function (s, x) { return s + x; }, 0), ant: porMesAnt.length ? ant.slice(0, mesHoy).reduce(function (s, o) { return s + valor(o, k); }, 0) : 0 };
        }).filter(function (f) { return f.tp + f.ts + f.ta > 0 || f.ant > 0; }).sort(function (p, q) { return q.t - p.t; });
        var totGen = filas.reduce(function (s, f) { return s + f.t; }, 0);
        var thead = el("tr", {}, [el("th", { text: "Sucursal" })].concat(MESES.map(function (m2) { return el("th", { text: m2 }); })).concat([el("th", { text: "Total " + y }), el("th", { text: "% del total" }), el("th", { text: "vs " + (y - 1) }), el("th", { text: "Paquetes" }), el("th", { text: "Snacks" }), el("th", { text: "Alquileres" })]));
        var tb = el("tbody");
        filas.forEach(function (f) {
            var p = f.ant ? (f.t - f.ant) / f.ant * 100 : null;
            var tr = el("tr", { class: f.k === suc ? "sel" : "", title: "Ver solo " + f.n, onclick: function () { E.suc = E.suc === f.k ? "" : f.k; pintar(); window.scrollTo({ top: 0, behavior: "smooth" }); } },
                [el("td", { text: f.n })].concat(f.m.map(function (x, i) { return el("td", { class: x ? "" : "nada", text: i < mesHoy ? (x ? corto(x) : "0") : "—" }); }))
                .concat([el("td", { text: plata(f.t) }), el("td", { text: totGen ? (f.t / totGen * 100).toFixed(1) + "%" : "—" }),
                    el("td", {}, [p == null ? "—" : el("span", { class: p >= 0 ? "ia-sube" : "ia-baja", text: (p >= 0 ? "+" : "") + p.toFixed(1) + "%" })]),
                    el("td", { class: f.tp ? "" : "nada", text: corto(f.tp) }), el("td", { class: f.ts ? "" : "nada", text: corto(f.ts) }), el("td", { class: f.ta ? "" : "nada", text: corto(f.ta) })]));
            tb.appendChild(tr);
        });
        var colTot = MESES.map(function (_, i) { return filas.reduce(function (s, f) { return s + f.m[i]; }, 0); });
        var tf = el("tfoot", {}, [el("tr", {}, [el("td", { text: "Total" })].concat(colTot.map(function (x, i) { return el("td", { text: i < mesHoy ? corto(x) : "—" }); })).concat([el("td", { text: plata(totGen) }), el("td", { text: "100%" }), el("td", { text: "" }),
            el("td", { text: corto(filas.reduce(function (t, f) { return t + f.tp; }, 0)) }), el("td", { text: corto(filas.reduce(function (t, f) { return t + f.ts; }, 0)) }), el("td", { text: corto(filas.reduce(function (t, f) { return t + f.ta; }, 0)) })]))]);
        v.appendChild(el("h2", { class: "op-sub", text: "Sucursal por sucursal · " + y, style: "margin:6px 0 0;font-size:16px" }));
        v.appendChild(el("div", { class: "ia-wrap" }, [el("table", { class: "ia-tabla" }, [el("thead", {}, [thead]), tb, tf])]));
        v.appendChild(el("p", { class: "ia-nota", text: "Montos en " + MON + ". " + (PY ? "Paquetes, snacks y alquileres salen del ERP de Calistenia Paraguay." : "Paquetes: sistema de Calistenia (lo mismo que suma el Tablero de sedes). Snacks y alquileres: ERP, desde abril de 2026 (antes no se registraban ahí).") + " Los meses en la tabla van abreviados (mil / M); el total va completo. «vs " + (y - 1) + "» compara con el mismo período del año anterior." + (actual ? " El mes en curso cuenta hasta hoy." : "") }));
        if (!filas.length) v.appendChild(el("p", { class: "op-muted", text: "No hay ingresos registrados para " + y + (PY ? " en Paraguay." : ".") }));
        msg(faltan ? "Faltan " + faltan + " mes(es): el sistema no respondió. Recargá en un rato." : faltanAnt ? "No se pudieron leer " + faltanAnt + " mes(es) de " + (y - 1) + ": la comparación queda incompleta. Recargá en un rato." : faltaSnk ? "No se pudieron leer los snacks y alquileres de algún mes. Recargá en un rato." : "", faltan || faltanAnt || faltaSnk ? "warn" : "");
    }

    function cargar() {
        var h = hoy(); E.h = h; if (!E.anio) E.anio = +h.slice(0, 4);
        msg("Cargando los ingresos de " + E.anio + "…");
        var cache = leerCache();
        var pedirAnt = E.anio - 1 >= INICIO ? anio(E.anio - 1, h, cache) : Promise.resolve([]);
        Promise.all([anio(E.anio, h, cache), pedirAnt]).then(function (r) {
            guardarCache(cache);
            E.datos = r[0]; E.ant = r[1];
            pintar();
        }, function () { msg("No se pudo leer el sistema. Probá de nuevo en un rato.", "error"); });
    }

    function arrancar() {
        var eb = $("ia-eyebrow"); if (eb) eb.textContent = "Calistenia Company · " + (PY ? "Paraguay" : "Bolivia") + " · Dirección";
        var u = window.CM_USUARIO || {}; if ($("cm-quien")) $("cm-quien").textContent = u.nombre || u.usuario || "";
        $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
        cargar();
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", arrancar); else arrancar();
})();
