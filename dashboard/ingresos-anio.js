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

    var CK = "ing_anio_" + (PY ? "py" : "bo");
    function leerCache() { try { return JSON.parse(localStorage.getItem(CK) || "{}") || {}; } catch (e) { return {}; } }
    function guardarCache(c) { try { localStorage.setItem(CK, JSON.stringify(c)); } catch (e) {} }

    /* Un mes: { "<sucursal>": total }. Si el sistema no responde, null. */
    function mes(y, m, h, cache) {
        var k = y + "-" + String(m).padStart(2, "0");
        var cerrado = k < h.slice(0, 7);
        if (cerrado && cache[k]) return Promise.resolve(cache[k]);
        if (k > h.slice(0, 7)) return Promise.resolve({});
        var hasta = cerrado ? finMes(y, m) : h;
        return llamar("reporte_ventas", { desde: k + "-01", hasta: hasta, agrupar_por: "sucursal" }).then(function (r) {
            if (!r.filas) return null;
            var o = {}; r.filas.forEach(function (f) { var n = String(f.grupo || "Sin sucursal").trim(); o[n] = (o[n] || 0) + (Number(f.total) || 0); });
            if (cerrado) cache[k] = o;
            return o;
        });
    }
    /* El año: [12 meses], hasta el mes de hoy. */
    function anio(y, h, cache) {
        var l = []; for (var m = 1; m <= 12; m++) l.push(mes(y, m, h, cache));
        return Promise.all(l);
    }

    var E = { anio: null, suc: "", datos: null, ant: null, h: null };

    function nombres(meses) {
        var vistos = {}, l = [];
        meses.forEach(function (o) { Object.keys(o || {}).forEach(function (n) { var k = norm(n); if (!vistos[k]) { vistos[k] = n; l.push(n); } }); });
        return { l: l, mapa: vistos };
    }
    function valor(o, suc) {
        if (!o) return 0;
        if (!suc) return Object.keys(o).reduce(function (s, k) { return s + o[k]; }, 0);
        var t = 0; Object.keys(o).forEach(function (k) { if (norm(k) === suc) t += o[k]; }); return t;
    }

    function pintar() {
        var v = $("ia-vista"); v.innerHTML = "";
        var h = E.h, y = E.anio, actual = y === +h.slice(0, 4), mesHoy = actual ? +h.slice(5, 7) : 12;
        var meses = E.datos, ant = E.ant || [];
        var faltan = meses.filter(function (x) { return x === null; }).length;
        var nm = nombres(meses.concat(ant)), suc = E.suc;

        /* Filtros */
        var selA = el("select", { id: "ia-anio", onchange: function () { E.anio = +this.value; cargar(); } });
        for (var a = +h.slice(0, 4); a >= INICIO; a--) selA.appendChild(el("option", { value: a, text: a }));
        selA.value = y;
        var selS = el("select", { id: "ia-suc", onchange: function () { E.suc = this.value; pintar(); } }, [el("option", { value: "", text: "Todas las sucursales" })]);
        nm.l.slice().sort(function (p, q) { return p.localeCompare(q, "es"); }).forEach(function (n) { selS.appendChild(el("option", { value: norm(n), text: n })); });
        selS.value = suc;
        v.appendChild(el("div", { class: "ia-filtros" }, [el("label", {}, ["Año", selA]), el("label", {}, ["Sucursal", selS])]));

        /* Totales */
        var porMes = meses.map(function (o) { return valor(o, suc); });
        var porMesAnt = ant.map(function (o) { return valor(o, suc); });
        var total = porMes.reduce(function (s, x) { return s + x; }, 0);
        var mismoAnt = porMesAnt.slice(0, mesHoy).reduce(function (s, x) { return s + x; }, 0);
        var totAnt = porMesAnt.reduce(function (s, x) { return s + x; }, 0);
        var cerrados = actual ? mesHoy - 1 : 12;
        var prom = cerrados > 0 ? porMes.slice(0, cerrados).reduce(function (s, x) { return s + x; }, 0) / cerrados : 0;
        var mejor = -1; porMes.forEach(function (x, i) { if (x > 0 && (mejor < 0 || x > porMes[mejor])) mejor = i; });
        function varia(a2, b2) { if (!b2) return null; var p = (a2 - b2) / b2 * 100; return el("span", { class: p >= 0 ? "ia-sube" : "ia-baja", text: (p >= 0 ? "▲ " : "▼ ") + Math.abs(p).toFixed(1) + "% vs " + (y - 1) + (actual ? " a la misma fecha" : "") }); }
        function kpi(t, n, extra) { return el("div", { class: "ia-kpi" }, [el("small", { text: t }), el("b", { text: n }), extra || null]); }
        v.appendChild(el("div", { class: "ia-kpis" }, [
            kpi((actual ? "Llevamos en " : "Total de ") + y, plata(total), varia(total, actual ? mismoAnt : totAnt)),
            actual ? kpi("Este mes (" + MESES[mesHoy - 1] + ")", plata(porMes[mesHoy - 1]), varia(porMes[mesHoy - 1], 0)) : (y - 1 >= INICIO ? kpi("Total de " + (y - 1), plata(totAnt)) : null),
            kpi("Promedio por mes cerrado", cerrados ? plata(prom) : "—"),
            kpi("Mejor mes", mejor >= 0 ? MESES[mejor] : "—", mejor >= 0 ? el("span", { text: plata(porMes[mejor]) }) : null),
            actual && y - 1 >= INICIO ? kpi("Año " + (y - 1) + " completo", plata(totAnt)) : null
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
            return { n: n, k: k, m: m, t: m.reduce(function (s, x) { return s + x; }, 0), ant: porMesAnt.length ? ant.slice(0, mesHoy).reduce(function (s, o) { return s + valor(o, k); }, 0) : 0 };
        }).filter(function (f) { return f.t > 0 || f.ant > 0; }).sort(function (p, q) { return q.t - p.t; });
        var totGen = filas.reduce(function (s, f) { return s + f.t; }, 0);
        var thead = el("tr", {}, [el("th", { text: "Sucursal" })].concat(MESES.map(function (m2) { return el("th", { text: m2 }); })).concat([el("th", { text: "Total " + y }), el("th", { text: "% del total" }), el("th", { text: "vs " + (y - 1) })]));
        var tb = el("tbody");
        filas.forEach(function (f) {
            var p = f.ant ? (f.t - f.ant) / f.ant * 100 : null;
            var tr = el("tr", { class: f.k === suc ? "sel" : "", title: "Ver solo " + f.n, onclick: function () { E.suc = E.suc === f.k ? "" : f.k; pintar(); window.scrollTo({ top: 0, behavior: "smooth" }); } },
                [el("td", { text: f.n })].concat(f.m.map(function (x, i) { return el("td", { class: x ? "" : "nada", text: i < mesHoy ? (x ? corto(x) : "0") : "—" }); }))
                .concat([el("td", { text: plata(f.t) }), el("td", { text: totGen ? (f.t / totGen * 100).toFixed(1) + "%" : "—" }),
                    el("td", {}, [p == null ? "—" : el("span", { class: p >= 0 ? "ia-sube" : "ia-baja", text: (p >= 0 ? "+" : "") + p.toFixed(1) + "%" })])]));
            tb.appendChild(tr);
        });
        var colTot = MESES.map(function (_, i) { return filas.reduce(function (s, f) { return s + f.m[i]; }, 0); });
        var tf = el("tfoot", {}, [el("tr", {}, [el("td", { text: "Total" })].concat(colTot.map(function (x, i) { return el("td", { text: i < mesHoy ? corto(x) : "—" }); })).concat([el("td", { text: plata(totGen) }), el("td", { text: "100%" }), el("td", { text: "" })]))]);
        v.appendChild(el("h2", { class: "op-sub", text: "Sucursal por sucursal · " + y, style: "margin:6px 0 0;font-size:16px" }));
        v.appendChild(el("div", { class: "ia-wrap" }, [el("table", { class: "ia-tabla" }, [el("thead", {}, [thead]), tb, tf])]));
        v.appendChild(el("p", { class: "ia-nota", text: "Montos en " + MON + ", de las ventas de paquetes registradas en el sistema (lo mismo que suma el Tablero de sedes). Los meses en la tabla van abreviados (mil / M); el total va completo. «vs " + (y - 1) + "» compara con el mismo período del año anterior." + (actual ? " El mes en curso cuenta hasta hoy." : "") }));
        if (!filas.length) v.appendChild(el("p", { class: "op-muted", text: "No hay ingresos registrados para " + y + (PY ? " en Paraguay." : ".") }));
        msg(faltan ? "Faltan " + faltan + " mes(es): el sistema no respondió. Recargá en un rato." : "", faltan ? "warn" : "");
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
