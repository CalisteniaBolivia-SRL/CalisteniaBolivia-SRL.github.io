/* Estilos de tableros: los mismos datos en vivo del sistema dibujados en cinco diseños completos.
   Plecto, Power BI, mentorBI, Visual Data y la versión Calistenia (armado de Plecto con la marca).
   Cada vista pide solo sus datos (el motor no trae lo que no se ve) y se actualiza sola cada minuto. */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay";
    var MON = window.CM_MONEDA || (PY ? "Gs" : "Bs");
    var TZ = PY ? "America/Asuncion" : "America/La_Paz";
    var $ = function (id) { return document.getElementById(id); };
    var MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
    var MESES_L = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

    /* ---------- fechas ---------- */
    function hoyISO() { return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    function pad(n) { return String(n).padStart(2, "0"); }
    function iso(y, m, d) { var t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() + "-" + pad(t.getUTCMonth() + 1) + "-" + pad(t.getUTCDate()); }
    function diasMes(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
    function sumarDias(s, n) { var t = new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10) + n)); return t.toISOString().slice(0, 10); }
    function diasEntre(a, b) { return Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 864e5); }
    function anioAntes(s) { var y = +s.slice(0, 4) - 1, m = +s.slice(5, 7), d = Math.min(+s.slice(8, 10), diasMes(y, m)); return iso(y, m, d); }
    function fechaCorta(s) { return s ? +s.slice(8, 10) + " " + MESES[+s.slice(5, 7) - 1].toLowerCase() + " " + s.slice(0, 4) : ""; }

    function paramsMes() {
        var h = hoyISO(), y = +h.slice(0, 4), m = +h.slice(5, 7), d = +h.slice(8, 10);
        var ay = m === 1 ? y - 1 : y, am = m === 1 ? 12 : m - 1;
        return { hoy: h, ini_mes: iso(y, m, 1), ant_ini: iso(ay, am, 1), ant_fin: iso(ay, am, Math.min(d, diasMes(ay, am))), ant_finm: iso(ay, am, diasMes(ay, am)) };
    }
    var ANIO = +hoyISO().slice(0, 4);
    function paramsAnio(y) {
        var h = hoyISO(), actual = y === +h.slice(0, 4);
        var fin = actual ? h : iso(y, 12, 31);
        return { a_ini: iso(y, 1, 1), a_fin: fin, aa_ini: iso(y - 1, 1, 1), aa_fin: actual ? anioAntes(h) : iso(y - 1, 12, 31), aa_finy: iso(y - 1, 12, 31) };
    }
    var PB = { ini: null, fin: null, cmp: "prev", key: "" };
    function paramsPB() {
        var p;
        if (PB.cmp === "anio") p = { pbp_ini: anioAntes(PB.ini), pbp_fin: anioAntes(PB.fin) };
        else { var n = diasEntre(PB.ini, PB.fin); var pf = sumarDias(PB.ini, -1); p = { pbp_ini: sumarDias(pf, -n), pbp_fin: pf }; }
        return Object.assign({ pb_ini: PB.ini, pb_fin: PB.fin, pb_key: PB.key }, p);
    }
    (function () { var pm = paramsMes(); PB.ini = pm.ini_mes; PB.fin = pm.hoy; })();
    dash.setParams(Object.assign({}, paramsMes(), paramsAnio(ANIO), paramsPB()));

    /* ---------- datos ---------- */
    function abrir(a) {
        if (typeof a === "string") { try { a = JSON.parse(a); } catch (e) { a = {}; } }
        a = a || {};
        if (a.result && !a.filas && !Array.isArray(a.result)) a = a.result;
        if (a.error) throw new Error(typeof a.error === "string" ? a.error : (a.error.message || "Error del sistema"));
        return a;
    }
    var VENTAS = ["dia_mes", "dia_ant", "suc_mes", "suc_ant", "suc_hoy", "paq_mes", "paq_ant", "caj_mes", "caj_ant", "y_mes", "y_mes_ant", "y_suc", "y_suc_ant", "y_caj", "y_caj_ant", "y_paq", "y_paq_ant", "pb_suc", "pb_suc_prev", "pb_paq", "pb_paq_prev", "pb_caj", "pb_caj_prev"];
    VENTAS.forEach(function (id) {
        dash.loader(id, { fn: function (o) {
            var a = abrir(o.answer);
            return (a.filas || []).map(function (r) { return Object.assign({}, r, { grupo: String(r.grupo == null ? "" : r.grupo).trim() || "Sin nombre", total: Number(r.total) || 0, ventas: Number(r.ventas) || 0 }); });
        } });
    });
    dash.loader("activos", { fn: function (o) { var a = abrir(o.answer); return [{ total: Number(a.total != null ? a.total : a.total_activos) || 0 }]; } });
    dash.loader("sucursales", { fn: function (o) {
        var a = o.answer; if (typeof a === "string") { try { a = JSON.parse(a); } catch (e) { a = {}; } }
        var l = Array.isArray(a) ? a : (a && (Array.isArray(a.result) ? a.result : a.sucursales || a.filas)) || [];
        return l.map(function (s) { return { key: s.key, nombre: String(s.descripcion || s.nombre || "").trim(), lat: Number(s.latitude || s.lat) || null, lng: Number(s.longitude || s.lng) || null }; });
    } });

    /* Devuelve las filas de cada id, o null si falta alguno (y escribe en el elemento si carga o falló). */
    function need(el, ids) {
        var out = [], err = null, carga = false;
        ids.forEach(function (id) { var d = dash.data(id); if (d.status === "error" || d.status === "missing") err = d.message || "No se pudo leer"; else if (d.status !== "ok") carga = true; out.push(d.data || []); });
        if (err) { el.innerHTML = '<div class="est-error">No se pudieron leer los datos: ' + esc(err) + "</div>"; return null; }
        if (carga) { if (!el.firstChild || el.querySelector(".est-error")) el.innerHTML = '<div class="est-carga">Cargando…</div>'; return null; }
        return out;
    }
    function sum(rows, k) { return (rows || []).reduce(function (s, r) { return s + (Number(r[k]) || 0); }, 0); }
    function porNombre(rows) { var o = {}; (rows || []).forEach(function (r) { o[r.grupo] = r; }); return o; }
    function porDia(rows, y, m) { var n = diasMes(y, m), a = []; for (var i = 0; i < n; i++) a.push({ total: 0, ventas: 0 }); (rows || []).forEach(function (r) { var g = String(r.grupo); if (+g.slice(0, 4) === y && +g.slice(5, 7) === m) { var x = a[+g.slice(8, 10) - 1]; if (x) { x.total += r.total; x.ventas += r.ventas; } } }); return a; }
    function porMes(rows) { var a = []; for (var i = 0; i < 12; i++) a.push({ total: 0, ventas: 0 }); (rows || []).forEach(function (r) { var mm = +String(r.grupo).slice(5, 7); if (mm >= 1 && mm <= 12) { a[mm - 1].total += r.total; a[mm - 1].ventas += r.ventas; } }); return a; }
    function acum(arr, hasta) { var s = 0; return arr.map(function (v, i) { if (hasta != null && i >= hasta) return null; s += v; return s; }); }

    /* ---------- formato ---------- */
    function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
    function num(n, dec) { return Number(n || 0).toLocaleString("es-BO", { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 0 }); }
    function M(n) { return MON + " " + num(Math.round(n || 0)); }
    function K(n) { var a = Math.abs(n || 0), s = n < 0 ? "−" : ""; if (a >= 1e9) return s + num(a / 1e9, 1) + " MM"; if (a >= 1e6) return s + num(a / 1e6, 1) + " M"; if (a >= 1e4) return s + num(a / 1e3, 0) + " K"; return s + num(a); }
    function MK(n) { return MON + " " + K(n); }
    function var_(a, b) { return b ? (a - b) / b * 100 : null; }
    function P(v, signo) { return v == null || !isFinite(v) ? "—" : (signo && v > 0 ? "+" : v < 0 ? "−" : "") + num(Math.abs(v), 1) + " %"; }
    function tono(v) { return v == null ? "" : v >= 0 ? "ok" : "mal"; }
    function dif(n) { return (n > 0 ? "+" : n < 0 ? "−" : "") + MON + " " + num(Math.abs(Math.round(n))); }

    /* ---------- colores de cada estilo ---------- */
    var C = {
        plecto: { cur: "#2f7cf6", prev: "#ffffff", eje: "#8ea0bd", grilla: "#22314b", ok: "#35d07f", mal: "#ff5b5b", pie: ["#2f7cf6", "#35d07f", "#f5b83d", "#ff5b5b", "#a46bff", "#3fd0e0", "#8ea0bd"] },
        marca: { cur: "#E30613", prev: "#ffffff", eje: "#a4a8af", grilla: "#2b2e33", ok: "#6FBF95", mal: "#E5736B", pie: ["#E30613", "#ffffff", "#a4a8af", "#6FBF95", "#D9AE5B", "#8AA4D6", "#5c6067"] },
        pbi: { cur: "#e2683c", prev: "#a9c2da", eje: "#a9c2da", grilla: "#2a4e74", ok: "#3ddc68", mal: "#ff4d4d", pie: ["#e2683c", "#f2c14e", "#3ddc68", "#4fb3ff", "#c86bfa", "#ff8fa3", "#a9c2da"] },
        mentor: { cur: "#b5d334", prev: "#8c8c8c", eje: "#8c8c8c", grilla: "#333", ok: "#b5d334", mal: "#ff6b6b", pie: ["#b5d334", "#ffffff", "#8c8c8c", "#5a5a5a", "#e0f08a", "#3c3c3c"] },
        visual: { cur: "#ff8a1f", prev: "#ffffff", eje: "#b8bfd6", grilla: "rgba(255,255,255,.12)", ok: "#3fd0e0", mal: "#ff3b3b", pie: ["#ff8a1f", "#3fd0e0", "#ff3b3b", "#a46bff", "#fff"] }
    };
    var VISTA = "plecto";
    function col() { return VISTA === "marca" ? C.marca : C[VISTA] || C.plecto; }

    /* ---------- gráficos (SVG con d3) ---------- */
    function lienzo(el, hMin, hMax) {
        var w = Math.max(180, el.clientWidth || 300);
        var h = Math.min(hMax || 320, Math.max(hMin || 160, el.clientHeight || 0));
        el.replaceChildren();
        var s = d3.select(el).append("svg").attr("width", "100%").attr("height", h).attr("viewBox", "0 0 " + w + " " + h).attr("preserveAspectRatio", "none").style("display", "block");
        return { s: s, w: w, h: h };
    }
    function ejeY(g, y, w, ml, c, fmt) {
        y.ticks(4).forEach(function (t) {
            g.append("line").attr("x1", ml).attr("x2", w).attr("y1", y(t)).attr("y2", y(t)).attr("stroke", c.grilla).attr("stroke-width", 1);
            g.append("text").attr("x", ml - 6).attr("y", y(t) + 4).attr("text-anchor", "end").attr("font-size", 10).attr("fill", c.eje).text((fmt || K)(t));
        });
    }
    /* series: [{vals:[n|null], color, punteada, area}], etiquetas: textos del eje x */
    function lineas(el, series, etiquetas, op) {
        op = op || {}; var c = col(), L = lienzo(el, op.hMin, op.hMax), ml = 44, mb = 20, mt = 8, mr = 8;
        var n = Math.max.apply(null, series.map(function (s) { return s.vals.length; }).concat([etiquetas.length, 2]));
        var max = d3.max(series, function (s) { return d3.max(s.vals, function (v) { return v == null ? 0 : v; }); }) || 1;
        var min = Math.min(0, d3.min(series, function (s) { return d3.min(s.vals, function (v) { return v == null ? 0 : v; }); }) || 0);
        var x = d3.scaleLinear().domain([0, n - 1]).range([ml, L.w - mr]), y = d3.scaleLinear().domain([min, max * 1.08]).nice().range([L.h - mb, mt]);
        ejeY(L.s, y, L.w - mr, ml, c, op.fmt);
        var cada = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((L.w - ml) / 42))));
        etiquetas.forEach(function (t, i) { if (i % cada === 0 || i === n - 1) L.s.append("text").attr("x", x(i)).attr("y", L.h - 5).attr("text-anchor", "middle").attr("font-size", 10).attr("fill", c.eje).text(t); });
        series.forEach(function (s) {
            var pts = s.vals.map(function (v, i) { return v == null ? null : [x(i), y(v)]; });
            var lg = d3.line().defined(function (p) { return p; }).curve(op.recta ? d3.curveLinear : d3.curveMonotoneX);
            if (s.area) L.s.append("path").attr("d", d3.area().defined(function (p) { return p; }).x(function (p) { return p[0]; }).y0(y(Math.max(0, min))).y1(function (p) { return p[1]; }).curve(d3.curveMonotoneX)(pts)).attr("fill", s.color).attr("opacity", .28);
            L.s.append("path").attr("d", lg(pts)).attr("fill", "none").attr("stroke", s.color).attr("stroke-width", s.punteada ? 1.6 : 2.4).attr("stroke-dasharray", s.punteada ? "3 4" : null);
            if (s.puntos) pts.forEach(function (p) { if (p) L.s.append("circle").attr("cx", p[0]).attr("cy", p[1]).attr("r", 3).attr("fill", s.color); });
        });
    }
    /* barras agrupadas: series [{vals, color}]; con op.linea se dibuja una serie punteada encima */
    function barras(el, series, etiquetas, op) {
        op = op || {}; var c = col(), L = lienzo(el, op.hMin, op.hMax), ml = 44, mb = 20, mt = 10, mr = 6;
        var todos = []; series.concat(op.linea ? [op.linea] : []).forEach(function (s) { s.vals.forEach(function (v) { if (v != null) todos.push(v); }); });
        var max = d3.max(todos.concat([0])) || 1, min = d3.min(todos.concat([0]));
        var x0 = d3.scaleBand().domain(d3.range(etiquetas.length)).range([ml, L.w - mr]).paddingInner(.22).paddingOuter(.08);
        var x1 = d3.scaleBand().domain(d3.range(series.length)).range([0, x0.bandwidth()]).padding(.08);
        var y = d3.scaleLinear().domain([min, max * 1.1]).nice().range([L.h - mb, mt]);
        ejeY(L.s, y, L.w - mr, ml, c, op.fmt);
        var cada = Math.max(1, Math.ceil(etiquetas.length / Math.max(2, Math.floor((L.w - ml) / 34))));
        etiquetas.forEach(function (t, i) { if (i % cada === 0) L.s.append("text").attr("x", x0(i) + x0.bandwidth() / 2).attr("y", L.h - 5).attr("text-anchor", "middle").attr("font-size", 10).attr("fill", c.eje).text(t); });
        series.forEach(function (s, k) {
            s.vals.forEach(function (v, i) {
                if (v == null) return;
                var col_ = typeof s.color === "function" ? s.color(v, i) : s.color;
                L.s.append("rect").attr("x", x0(i) + x1(k)).attr("width", Math.max(1, x1.bandwidth())).attr("y", y(Math.max(0, v))).attr("height", Math.max(0, Math.abs(y(v) - y(0)))).attr("fill", col_).attr("rx", op.redondo ? 2 : 0);
                if (op.valores) L.s.append("text").attr("x", x0(i) + x1(k) + x1.bandwidth() / 2).attr("y", v >= 0 ? y(v) - 4 : y(v) + 12).attr("text-anchor", "middle").attr("font-size", 10).attr("font-weight", 600).attr("fill", op.colorValor ? op.colorValor(v) : "#fff").text(op.valores(v));
            });
        });
        if (op.linea) {
            var pts = op.linea.vals.map(function (v, i) { return v == null ? null : [x0(i) + x0.bandwidth() / 2, y(v)]; });
            L.s.append("path").attr("d", d3.line().defined(function (p) { return p; })(pts)).attr("fill", "none").attr("stroke", op.linea.color).attr("stroke-width", 1.6).attr("stroke-dasharray", "3 4");
        }
    }
    function aguja(el, v, rango) {
        var c = col(), w = Math.max(160, Math.min(el.clientWidth || 220, 260)), h = Math.round(w * .66), r = w / 2 - 12;
        el.replaceChildren();
        var s = d3.select(el).append("svg").attr("width", w).attr("height", h).attr("viewBox", "0 0 " + w + " " + h), g = s.append("g").attr("transform", "translate(" + w / 2 + "," + (r + 10) + ")");
        var R = rango || 50, f = function (p) { return (Math.max(-R, Math.min(R, p)) / R) * Math.PI / 2; };
        var arc = d3.arc().innerRadius(r * .72).outerRadius(r);
        g.append("path").attr("d", arc({ startAngle: -Math.PI / 2, endAngle: 0 })).attr("fill", c.mal).attr("opacity", .85);
        g.append("path").attr("d", arc({ startAngle: 0, endAngle: Math.PI / 2 })).attr("fill", c.ok).attr("opacity", .85);
        var a = f(v == null ? 0 : v);
        g.append("line").attr("x1", 0).attr("y1", 0).attr("x2", Math.sin(a) * r * .92).attr("y2", -Math.cos(a) * r * .92).attr("stroke", "#fff").attr("stroke-width", 3);
        g.append("circle").attr("r", 6).attr("fill", "#fff");
        g.append("text").attr("y", 26).attr("text-anchor", "middle").attr("font-size", 20).attr("font-weight", 700).attr("fill", v == null ? "#fff" : v >= 0 ? c.ok : c.mal).text(P(v, true));
        g.append("text").attr("x", -r).attr("y", 16).attr("text-anchor", "middle").attr("font-size", 10).attr("fill", c.eje).text("−" + R + " %");
        g.append("text").attr("x", r).attr("y", 16).attr("text-anchor", "middle").attr("font-size", 10).attr("fill", c.eje).text("+" + R + " %");
    }
    function torta(el, items) {
        var c = col(), tot = d3.sum(items, function (d) { return d.v; }) || 1, w = Math.max(220, el.clientWidth || 300), h = 240, r = Math.min(h / 2 - 8, w * .22);
        el.replaceChildren();
        var s = d3.select(el).append("svg").attr("width", "100%").attr("height", h).attr("viewBox", "0 0 " + w + " " + h), g = s.append("g").attr("transform", "translate(" + (r + 10) + "," + h / 2 + ")");
        var arcs = d3.pie().sort(null).value(function (d) { return d.v; })(items);
        g.selectAll("path").data(arcs).enter().append("path").attr("d", d3.arc().innerRadius(r * .55).outerRadius(r)).attr("fill", function (d, i) { return c.pie[i % c.pie.length]; }).attr("stroke", "#0a2b4c").attr("stroke-width", 1);
        var lx = r * 2 + 26;
        items.forEach(function (d, i) {
            var yy = 22 + i * 26;
            s.append("rect").attr("x", lx).attr("y", yy - 10).attr("width", 10).attr("height", 10).attr("fill", c.pie[i % c.pie.length]);
            var nom = d.n.length > 22 ? d.n.slice(0, 21) + "…" : d.n;
            s.append("text").attr("x", lx + 16).attr("y", yy).attr("font-size", 11).attr("fill", "#f2f6fa").text(nom);
            s.append("text").attr("x", lx + 16).attr("y", yy + 12).attr("font-size", 10).attr("fill", c.eje).text(MK(d.v) + " · " + num(d.v / tot * 100, 1) + " %");
        });
    }
    function barrasH(el, items, color) {
        var max = d3.max(items, function (d) { return d.v; }) || 1;
        el.innerHTML = '<div class="est-hb">' + items.map(function (d) {
            return '<div class="f"><span class="n" title="' + esc(d.n) + '">' + esc(d.n) + '</span><span class="b"><i style="width:' + Math.max(1, d.v / max * 100) + "%;background:" + color + '"></i></span><span class="v">' + MK(d.v) + "</span></div>";
        }).join("") + "</div>";
    }

    /* =================== 1 · PLECTO (y 5 · Calistenia) =================== */
    function mesInfo() { var p = dash.params(), h = p.hoy, y = +h.slice(0, 4), m = +h.slice(5, 7), d = +h.slice(8, 10), ay = m === 1 ? y - 1 : y, am = m === 1 ? 12 : m - 1; return { y: y, m: m, d: d, ay: ay, am: am }; }
    function mesDatos(el) {
        var r = need(el, ["dia_mes", "dia_ant"]); if (!r) return null;
        var i = mesInfo(), cur = porDia(r[0], i.y, i.m), prev = porDia(r[1], i.ay, i.am);
        var n = Math.max(cur.length, prev.length), et = []; for (var k = 1; k <= n; k++) et.push(String(k));
        var hastaPrev = Math.min(i.d, prev.length), prevMismo = prev.slice(0, hastaPrev);
        return { i: i, cur: cur, prev: prev, et: et, ing: sum(cur, "total"), cnt: sum(cur, "ventas"), ingAnt: sum(prevMismo, "total"), cntAnt: sum(prevMismo, "ventas"), ingAntMes: sum(prev, "total") };
    }
    function valorVar(el, a, b, fmt) { var v = var_(a, b); el.className = tono(v); el.textContent = (fmt || MK)(a) + "  " + P(v, true); }

    dash.draw("pl_rango", function (el) { var i = mesInfo(); el.textContent = "1 al " + i.d + " de " + MESES_L[i.m - 1] + " contra " + MESES_L[i.am - 1]; });
    dash.draw("pl_ing", function (el) { var D = mesDatos(el); if (!D) return; var c = col(); lineas(el, [{ vals: acum(D.prev.map(function (x) { return x.total; })), color: c.prev, punteada: true }, { vals: acum(D.cur.map(function (x) { return x.total; }), D.i.d), color: c.cur, area: true }], D.et); });
    dash.draw("pl_ing_v", function (el) { var D = mesDatos(document.createElement("div")); if (D) valorVar(el, D.ing, D.ingAnt); });
    dash.draw("pl_cnt", function (el) { var D = mesDatos(el); if (!D) return; var c = col(); lineas(el, [{ vals: acum(D.prev.map(function (x) { return x.ventas; })), color: c.prev, punteada: true }, { vals: acum(D.cur.map(function (x) { return x.ventas; }), D.i.d), color: c.cur, area: true }], D.et, { fmt: function (t) { return num(t); } }); });
    dash.draw("pl_cnt_v", function (el) { var D = mesDatos(document.createElement("div")); if (D) valorVar(el, D.cnt, D.cntAnt, function (n) { return num(n); }); });
    dash.draw("pl_dia", function (el) { var D = mesDatos(el); if (!D) return; var c = col(); barras(el, [{ vals: D.cur.map(function (x, k) { return k < D.i.d ? x.total : null; }), color: c.cur }], D.et, { linea: { vals: D.prev.map(function (x) { return x.total; }), color: c.prev } }); });
    dash.draw("pl_dia_v", function (el) { var D = mesDatos(document.createElement("div")); if (!D) return; var c = D.cur[D.i.d - 1] || { total: 0 }; el.className = ""; el.textContent = "Hoy " + MK(c.total); });
    dash.draw("pl_tk", function (el) {
        var D = mesDatos(el); if (!D) return; var c = col();
        var tk = function (arr, hasta) { var s = 0, q = 0; return arr.map(function (x, k) { if (hasta != null && k >= hasta) return null; s += x.total; q += x.ventas; return q ? s / q : null; }); };
        lineas(el, [{ vals: tk(D.prev), color: c.prev, punteada: true }, { vals: tk(D.cur, D.i.d), color: c.cur }], D.et);
    });
    dash.draw("pl_tk_v", function (el) { var D = mesDatos(document.createElement("div")); if (!D) return; valorVar(el, D.cnt ? D.ing / D.cnt : 0, D.cntAnt ? D.ingAnt / D.cntAnt : 0, M); });
    dash.draw("pl_gauge", function (el) { var D = mesDatos(el); if (D) aguja(el, var_(D.ing, D.ingAnt), 50); });
    dash.draw("pl_act", function (el) { var r = need(el, ["activos"]); if (r) el.innerHTML = num(r[0][0] ? r[0][0].total : 0) + "<small>con paquete vigente</small>"; });
    dash.draw("pl_hoy", function (el) { var r = need(el, ["suc_hoy"]); if (r) el.innerHTML = esc(M(sum(r[0], "total"))) + "<small>" + num(sum(r[0], "ventas")) + " ventas</small>"; });
    dash.draw("pl_neto", function (el) { var D = mesDatos(el); if (!D) return; var n = D.ing - D.ingAnt; el.style.color = n >= 0 ? col().ok : col().mal; el.textContent = dif(n); });
    dash.draw("pl_paq", function (el) {
        var r = need(el, ["paq_mes", "paq_ant"]); if (!r) return; var ant = porNombre(r[1]);
        var filas = r[0].slice().sort(function (a, b) { return b.total - a.total; }).slice(0, 10);
        var tC = sum(r[0], "total"), tA = sum(r[1], "total");
        el.innerHTML = '<table class="pl-tabla"><thead><tr><th>#</th><th>Paquete</th><th>Ventas</th><th>Ingresos</th><th>Diferencia</th></tr></thead><tbody>' +
            filas.map(function (f, k) { var a = ant[f.grupo] ? ant[f.grupo].total : 0, d = f.total - a; return "<tr><td class=\"i\">" + (k + 1) + '</td><td class="n" title="' + esc(f.grupo) + '">' + esc(f.grupo) + "</td><td>" + num(f.ventas) + "</td><td>" + esc(M(f.total)) + '</td><td><span class="pl-pill ' + (d > 0 ? "ok" : d < 0 ? "mal" : "cero") + '">' + esc(dif(d)) + "</span></td></tr>"; }).join("") +
            '</tbody><tfoot><tr><td></td><td>Total</td><td>' + num(sum(r[0], "ventas")) + "</td><td>" + esc(M(tC)) + "</td><td>" + esc(dif(tC - tA)) + "</td></tr></tfoot></table>";
    });
    dash.draw("pl_meta", function (el) {
        var D = mesDatos(el); if (!D) return; var meta = D.ingAntMes, p = meta ? D.ing / meta * 100 : 0, c = col();
        el.innerHTML = '<span style="color:' + (p >= 100 ? c.ok : "#fff") + '">' + num(p, 0) + " %</span><small>" + esc(MK(D.ing)) + " de " + esc(MK(meta)) + (p < 100 ? " · faltan " + esc(MK(meta - D.ing)) : " · ¡superada!") + "</small>";
    });
    dash.draw("pl_top", function (el) { var r = need(el, ["suc_mes"]); if (!r) return; var t = r[0].slice().sort(function (a, b) { return b.total - a.total; })[0]; el.innerHTML = t ? esc(t.grupo) + "<small>" + esc(M(t.total)) + " · " + num(t.ventas) + " ventas</small>" : "—"; });
    function anioDatos(el) { var r = need(el, ["y_mes", "y_mes_ant"]); if (!r) return null; return { cur: porMes(r[0]), prev: porMes(r[1]), y: +dash.params().a_ini.slice(0, 4) }; }
    function mesesPasados(y) { var h = hoyISO(); return y < +h.slice(0, 4) ? 12 : y > +h.slice(0, 4) ? 0 : +h.slice(5, 7); }
    dash.draw("pl_anio", function (el) { var D = anioDatos(el); if (!D) return; var c = col(), n = mesesPasados(D.y); barras(el, [{ vals: D.cur.map(function (x, k) { return k < n ? x.total : null; }), color: c.cur }], MESES, { linea: { vals: D.prev.map(function (x) { return x.total; }), color: c.prev } }); });
    dash.draw("pl_anio_v", function (el) { var r = need(document.createElement("div"), ["y_suc", "y_suc_ant"]); if (r) valorVar(el, sum(r[0], "total"), sum(r[1], "total")); });
    function listaVar(el, cur, ant, n) {
        var a = porNombre(ant), filas = cur.slice().sort(function (x, y) { return y.total - x.total; }).slice(0, n || 99), max = filas[0] ? filas[0].total : 1;
        el.innerHTML = '<div class="pl-lista">' + filas.map(function (f) { var v = var_(f.total, a[f.grupo] ? a[f.grupo].total : 0); return '<div class="f"><span title="' + esc(f.grupo) + '">' + esc(f.grupo) + "</span><span>" + esc(MK(f.total)) + ' <b class="' + tono(v) + '">' + P(v, true) + '</b></span><span class="b"><i style="width:' + Math.max(1, f.total / max * 100) + '%"></i></span></div>'; }).join("") + "</div>";
    }
    dash.draw("pl_suc", function (el) { var r = need(el, ["suc_mes", "suc_ant"]); if (r) listaVar(el, r[0], r[1], 8); });
    dash.draw("pl_suc_v", function (el) { var r = need(document.createElement("div"), ["suc_mes"]); if (r) el.textContent = r[0].length + " con ventas"; });
    dash.draw("pl_caj", function (el) { var r = need(el, ["caj_mes", "caj_ant"]); if (r) listaVar(el, r[0], r[1], 6); });

    /* =================== 2 · POWER BI =================== */
    function pbDatos(el, base) { var r = need(el, [base, base + "_prev"]); return r ? { cur: r[0], prev: r[1] } : null; }
    dash.draw("pb_kpis", function (el) {
        var D = pbDatos(el, "pb_suc"); if (!D) return;
        var i = sum(D.cur, "total"), ia = sum(D.prev, "total"), q = sum(D.cur, "ventas"), qa = sum(D.prev, "ventas");
        var t = q ? i / q : 0, ta = qa ? ia / qa : 0, s = D.cur.filter(function (r) { return r.total > 0; }).length, sa = D.prev.filter(function (r) { return r.total > 0; }).length;
        var cmp = PB.cmp === "anio" ? "año anterior" : "período anterior";
        var k = function (tit, v, va, fmt) { var x = var_(v, va); return '<div class="pb-kpi"><b>' + tit + "</b><strong>" + esc(fmt(v)) + '</strong><small><span class="' + tono(x) + '">' + (x == null ? "—" : (x >= 0 ? "▲ " : "▼ ") + P(Math.abs(x))) + "</span> vs " + cmp + " (" + esc(fmt(va)) + ")</small></div>"; };
        el.innerHTML = k("Ingresos", i, ia, MK) + k("Ventas", q, qa, function (n) { return num(n); }) + k("Ticket promedio", t, ta, M) + k("Sucursales con ventas", s, sa, function (n) { return num(n); });
    });
    dash.draw("pb_pie", function (el) {
        var D = pbDatos(el, "pb_suc"); if (!D) return;
        var f = D.cur.filter(function (r) { return r.total > 0; }).sort(function (a, b) { return b.total - a.total; });
        var it = f.slice(0, 6).map(function (r) { return { n: r.grupo, v: r.total }; }); var resto = d3.sum(f.slice(6), function (r) { return r.total; });
        if (resto > 0) it.push({ n: "Otras (" + (f.length - 6) + ")", v: resto });
        if (!it.length) { el.innerHTML = '<div class="est-carga">Sin ventas en el período.</div>'; return; }
        torta(el, it);
    });
    dash.draw("pb_top", function (el) { var r = need(el, ["pb_paq"]); if (r) barrasH(el, r[0].slice().sort(function (a, b) { return b.total - a.total; }).slice(0, 10).map(function (x) { return { n: x.grupo, v: x.total }; }), "#e2683c"); });
    dash.draw("pb_bot", function (el) { var r = need(el, ["pb_suc"]); if (r) barrasH(el, r[0].filter(function (x) { return x.total > 0; }).sort(function (a, b) { return a.total - b.total; }).slice(0, 10).map(function (x) { return { n: x.grupo, v: x.total }; }), "#4fb3ff"); });
    function tablaInd(el, base, titulo) {
        var D = pbDatos(el, base); if (!D) return; var a = porNombre(D.prev);
        var f = D.cur.slice().sort(function (x, y) { return y.total - x.total; });
        var tc = sum(D.cur, "total"), tq = sum(D.cur, "ventas"), ta = sum(D.prev, "total");
        el.innerHTML = '<table class="pb-tabla"><thead><tr><th>' + titulo + "</th><th>Ingresos</th><th>Ventas</th><th>Ticket</th><th>Anterior</th><th>Var. %</th><th>% del total</th></tr></thead><tbody>" +
            f.map(function (r) { var p = a[r.grupo] ? a[r.grupo].total : 0, v = var_(r.total, p); return "<tr><td>" + esc(r.grupo) + "</td><td>" + esc(M(r.total)) + "</td><td>" + num(r.ventas) + "</td><td>" + esc(M(r.ventas ? r.total / r.ventas : 0)) + "</td><td>" + esc(M(p)) + '</td><td class="' + tono(v) + '">' + P(v, true) + "</td><td>" + num(tc ? r.total / tc * 100 : 0, 1) + " %</td></tr>"; }).join("") +
            "</tbody><tfoot><tr><td>Total</td><td>" + esc(M(tc)) + "</td><td>" + num(tq) + "</td><td>" + esc(M(tq ? tc / tq : 0)) + "</td><td>" + esc(M(ta)) + '</td><td class="' + tono(var_(tc, ta)) + '">' + P(var_(tc, ta), true) + "</td><td>100 %</td></tr></tfoot></table>";
    }
    dash.draw("pb_t_suc", function (el) { tablaInd(el, "pb_suc", "Sucursal"); });
    dash.draw("pb_t_caj", function (el) { tablaInd(el, "pb_caj", "Cajero"); });
    var MAPA = null, CAPA = null, MAPA_FIRMA = "";
    function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
    dash.draw("pb_map", function (el) {
        var r = need(el, ["sucursales", "pb_suc"]); if (!r) return;
        var box = $("pb-mapa"); if (!box || !window.L) { el.textContent = "No se pudo cargar el mapa."; return; }
        if (!MAPA) {
            MAPA = L.map(box, { zoomControl: true, attributionControl: true, scrollWheelZoom: false }).setView(PY ? [-25.29, -57.6] : [-17.4, -65.5], PY ? 11 : 6);
            L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(MAPA);
            CAPA = L.layerGroup().addTo(MAPA);
        }
        MAPA.invalidateSize();
        var ing = {}; r[1].forEach(function (f) { ing[norm(f.grupo)] = f; });
        var con = r[0].filter(function (s) { return s.lat && s.lng; }), max = d3.max(r[1], function (f) { return f.total; }) || 1;
        var firma = JSON.stringify(con.map(function (s) { return [s.key, (ing[norm(s.nombre)] || {}).total]; }));
        if (firma !== MAPA_FIRMA) {
            MAPA_FIRMA = firma; CAPA.clearLayers();
            con.forEach(function (s) {
                var f = ing[norm(s.nombre)], v = f ? f.total : 0;
                L.circleMarker([s.lat, s.lng], { radius: 5 + Math.sqrt(v / max) * 18, color: "#fff", weight: 1, fillColor: "#e2683c", fillOpacity: .85 })
                    .bindTooltip(esc(s.nombre) + "<br>" + esc(M(v)) + (f ? " · " + num(f.ventas) + " ventas" : ""), { direction: "top" }).addTo(CAPA);
            });
            if (con.length > 1) MAPA.fitBounds(con.map(function (s) { return [s.lat, s.lng]; }), { padding: [24, 24], maxZoom: 13 });
            else if (con.length === 1) MAPA.setView([con[0].lat, con[0].lng], 14);
        }
        el.textContent = con.length ? "El tamaño del círculo es lo que facturó cada sucursal en el período. Pasá el cursor para ver el detalle." : "El ERP no tiene la ubicación de las sucursales cargada: el mapa queda sin puntos.";
    });
    function pbAtajo(v) {
        var pm = paramsMes(), h = pm.hoy;
        if (v === "hoy") { PB.ini = h; PB.fin = h; } else if (v === "mes") { PB.ini = pm.ini_mes; PB.fin = h; }
        else if (v === "ant") { PB.ini = pm.ant_ini; PB.fin = pm.ant_finm; } else if (v === "30") { PB.ini = sumarDias(h, -29); PB.fin = h; }
        else if (v === "anio") { PB.ini = h.slice(0, 4) + "-01-01"; PB.fin = h; }
        $("pb-desde").value = PB.ini; $("pb-hasta").value = PB.fin; dash.setParams(paramsPB());
    }
    function pbControles() {
        var d = $("pb-desde"), h = $("pb-hasta"), s = $("pb-suc"), c = $("pb-cmp"), a = $("pb-atajo"); if (!d) return;
        d.value = PB.ini; h.value = PB.fin;
        var cambio = function () { if (!d.value || !h.value) return; if (d.value > h.value) { var t = d.value; d.value = h.value; h.value = t; } PB.ini = d.value; PB.fin = h.value; dash.setParams(paramsPB()); };
        d.onchange = cambio; h.onchange = cambio;
        c.onchange = function () { PB.cmp = c.value; dash.setParams(paramsPB()); };
        s.onchange = function () { PB.key = s.value; dash.setParams(paramsPB()); };
        a.onchange = function () { if (a.value) pbAtajo(a.value); a.value = ""; };
    }
    dash.onData(function () {
        var s = $("pb-suc"); if (!s || s.options.length > 1 || VISTA !== "pbi") return;
        var d = dash.data("sucursales"); if (d.status !== "ok") return;
        d.data.slice().sort(function (a, b) { return a.nombre.localeCompare(b.nombre); }).forEach(function (x) { if (x.key) { var o = document.createElement("option"); o.value = x.key; o.textContent = x.nombre; s.appendChild(o); } });
        s.value = PB.key;
    });

    /* =================== 3 · mentorBI =================== */
    function yDatos(el, base) { var r = need(el, [base, base + "_ant"]); return r ? { cur: r[0], prev: r[1] } : null; }
    /* Tarjeta de mentorBI: título, valor, barra (o medidor) contra el año anterior y un mini gráfico por mes. */
    function mbCard(el, tit, v, va, fmt, sub, op) {
        op = op || {}; var x = var_(v, va), lim = Math.max(v, va) || 1, colX = x == null ? "#fff" : x >= 0 ? "#b5d334" : "#ff6b6b";
        el.innerHTML = "<h3>" + tit + "</h3>" + (op.medidor ? '<div class="mb-arco"></div>' : '<div class="mb-v">' + fmt(v) + '</div><div class="mb-bar"><i style="width:' + (v / lim * 100) + '%"></i><b style="left:calc(' + (va / lim * 100) + '% - 2px)"></b></div>') +
            '<div class="mb-d"><span>AA <b>' + fmt(va) + '</b></span><span style="color:' + colX + '">' + P(x, true) + "</span></div>" + (sub ? '<div class="mb-d" style="color:#8c8c8c">' + sub + "</div>" : "") + (op.mini ? '<div class="mb-mini"></div>' : "");
        if (op.medidor) mbArco(el.querySelector(".mb-arco"), v, va, fmt);
        if (op.mini) {
            var m = el.querySelector(".mb-mini"), vals = op.mini.vals, prom = d3.mean(vals.filter(function (t) { return t != null && t > 0; })) || 0;
            if (op.mini.linea) lineas(m, [{ vals: op.mini.prev, color: "#8c8c8c", punteada: true }, { vals: vals, color: "#ffffff", area: true }], MESES.map(function (t) { return t[0]; }), { hMin: 90, hMax: 90 });
            else barras(m, [{ vals: vals, color: function (t) { return t >= prom ? "#ffffff" : "#ff8a1f"; } }], MESES.map(function (t) { return t[0]; }), { hMin: 90, hMax: 90, linea: op.mini.prev ? { vals: op.mini.prev, color: "#8c8c8c" } : null });
        }
    }
    /* Medidor en arco: naranja hasta el valor; la marca blanca es el año anterior; el tope es 1,5 veces el mayor. */
    function mbArco(el, v, va, fmt) {
        var w = 220, h = 118, r = 82, max = (Math.max(v, va) || 1) * 1.5, ang = function (t) { return -Math.PI / 2 + Math.min(1, t / max) * Math.PI; };
        var s = d3.select(el).append("svg").attr("viewBox", "0 0 " + w + " " + h).attr("width", "100%").attr("height", h), g = s.append("g").attr("transform", "translate(" + w / 2 + "," + (r + 12) + ")");
        var arc = d3.arc().innerRadius(r - 18).outerRadius(r);
        g.append("path").attr("d", arc({ startAngle: -Math.PI / 2, endAngle: Math.PI / 2 })).attr("fill", "#5a5a5a");
        g.append("path").attr("d", arc({ startAngle: -Math.PI / 2, endAngle: ang(v) })).attr("fill", "#ff8a1f");
        var a = ang(va); g.append("line").attr("x1", Math.sin(a) * (r - 22)).attr("y1", -Math.cos(a) * (r - 22)).attr("x2", Math.sin(a) * (r + 4)).attr("y2", -Math.cos(a) * (r + 4)).attr("stroke", "#121212").attr("stroke-width", 3);
        g.append("text").attr("y", -6).attr("text-anchor", "middle").attr("font-size", 22).attr("font-weight", 700).attr("fill", "#ff8a1f").text(String(fmt(v)).replace(/<[^>]+>/g, ""));
    }
    function mbMon(n) { return '<small>' + MON + "</small> " + esc(K(n)); }
    function mesVals(D, k, n) { return D.cur.map(function (x, i) { return i < n ? x[k] : null; }); }
    dash.draw("mb_ing", function (el) { var D = yDatos(el, "y_suc"), A = anioDatos(document.createElement("div")); if (!D || !A) return; var n = mesesPasados(A.y); mbCard(el, "Ingresos", sum(D.cur, "total"), sum(D.prev, "total"), mbMon, "Mismo período del año anterior (AA)", { mini: { vals: mesVals(A, "total", n), prev: A.prev.map(function (x) { return x.total; }) } }); });
    dash.draw("mb_cnt", function (el) { var D = yDatos(el, "y_suc"), A = anioDatos(document.createElement("div")); if (!D || !A) return; var n = mesesPasados(A.y); mbCard(el, "Ventas", sum(D.cur, "ventas"), sum(D.prev, "ventas"), function (t) { return num(t); }, "Paquetes vendidos", { mini: { vals: mesVals(A, "ventas", n), prev: A.prev.map(function (x) { return x.ventas; }) } }); });
    dash.draw("mb_g1", function (el) {
        var D = yDatos(el, "y_suc"), A = anioDatos(document.createElement("div")); if (!D || !A) return; var q = sum(D.cur, "ventas"), qa = sum(D.prev, "ventas"), n = mesesPasados(A.y);
        var tk = function (arr, hasta) { return arr.map(function (x, i) { return (hasta == null || i < hasta) && x.ventas ? x.total / x.ventas : null; }); };
        mbCard(el, "Ticket promedio", q ? sum(D.cur, "total") / q : 0, qa ? sum(D.prev, "total") / qa : 0, function (t) { return MON + " " + num(t); }, "Ingreso ÷ ventas", { medidor: true, mini: { linea: true, vals: tk(A.cur, n), prev: tk(A.prev) } });
    });
    dash.draw("mb_g2", function (el) {
        var A = anioDatos(el); if (!A) return; var n = Math.max(1, mesesPasados(A.y));
        mbCard(el, "Promedio por mes", d3.sum(A.cur.slice(0, n), function (x) { return x.total; }) / n, d3.sum(A.prev.slice(0, n), function (x) { return x.total; }) / n, function (t) { return MON + " " + K(t); }, "Meses transcurridos: " + n, { medidor: true, mini: { linea: true, vals: acum(A.cur.map(function (x) { return x.total; }), n).map(function (t, i) { return t == null ? null : t / (i + 1); }), prev: acum(A.prev.map(function (x) { return x.total; })).map(function (t, i) { return t / (i + 1); }) } });
    });
    dash.draw("mb_g3", function (el) {
        var A = anioDatos(el); if (!A) return; var n = mesesPasados(A.y), best = -1, k = 0;
        A.cur.slice(0, n).forEach(function (x, i) { if (x.total > best) { best = x.total; k = i; } });
        mbCard(el, "Mejor mes · " + MESES[k], Math.max(0, best), A.prev[k] ? A.prev[k].total : 0, function (t) { return MON + " " + K(t); }, "Contra el mismo mes del año anterior", { medidor: true, mini: { vals: mesVals(A, "total", n) } });
    });
    function mbTabla(el, cur, ant, titulo, n) {
        var a = porNombre(ant), f = cur.slice().sort(function (x, y) { return y.total - x.total; }).slice(0, n || 12), max = f[0] ? f[0].total : 1;
        el.innerHTML = '<table class="mb-tabla"><thead><tr><th>' + titulo + '</th><th></th><th>Real</th><th>AA</th><th>Var. %</th></tr></thead><tbody>' +
            f.map(function (r) { var p = a[r.grupo] ? a[r.grupo].total : 0, v = var_(r.total, p); return '<tr><td title="' + esc(r.grupo) + '">' + esc(r.grupo) + '</td><td class="bar"><div style="height:12px;background:#b5d334;width:' + Math.max(1, r.total / max * 100) + '%"></div></td><td>' + esc(K(r.total)) + '</td><td class="g">' + esc(K(p)) + '</td><td style="color:' + (v == null ? "#fff" : v >= 0 ? "#b5d334" : "#ff6b6b") + '">' + P(v, true) + "</td></tr>"; }).join("") + "</tbody></table>";
    }
    dash.draw("mb_suc", function (el) { var D = yDatos(el, "y_suc"); if (D) mbTabla(el, D.cur, D.prev, "Sucursal", 12); });
    dash.draw("mb_pago", function (el) {
        var D = yDatos(el, "y_suc"); if (!D) return;
        var F = [["efectivo", "Efectivo"], ["qr", "QR"], ["transferencia", "Transferencia"], ["tarjeta", "Tarjeta"], ["cheque", "Cheque"]];
        var cur = F.map(function (f) { return { grupo: f[1], total: sum(D.cur, f[0]) }; }).filter(function (r) { return r.total > 0; });
        var ant = F.map(function (f) { return { grupo: f[1], total: sum(D.prev, f[0]) }; });
        if (!cur.length) { el.innerHTML = '<p style="font-size:13px;color:#8c8c8c">El sistema de este país todavía no separa los cobros por forma de pago.</p>'; return; }
        mbTabla(el, cur, ant, "Forma de pago", 6);
    });
    dash.draw("mb_r3", function (el) {
        var D = yDatos(el, "y_paq"); if (!D) return; var a = porNombre(D.prev);
        var f = D.cur.slice().sort(function (x, y) { return y.total - x.total; }).slice(0, 5);
        el.innerHTML = f.map(function (r) { var p = a[r.grupo] ? a[r.grupo].total : 0, v = var_(r.total, p); return '<article class="mb-card"><h3 title="' + esc(r.grupo) + '" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(r.grupo) + '</h3><div class="mb-sm"><span class="mb-v">' + mbMon(r.total) + '</span><span style="color:' + (v == null ? "#fff" : v >= 0 ? "#b5d334" : "#ff6b6b") + '">' + P(v, true) + '</span></div><div class="mb-d" style="color:#8c8c8c"><span>' + num(r.ventas) + " ventas</span><span>AA " + esc(K(p)) + "</span></div></article>"; }).join("") ||
            '<p style="color:#8c8c8c">Sin ventas en el año.</p>';
    });

    /* =================== 4 · VISUAL DATA =================== */
    dash.draw("vd_meta", function (el) {
        var r = need(el, ["y_suc", "y_mes_ant"]); if (!r) return; var t = sum(r[0], "total"), meta = sum(r[1], "total"), p = meta ? t / meta * 100 : 0;
        el.innerHTML = "<b>Meta: igualar " + (+dash.params().a_ini.slice(0, 4) - 1) + '</b><strong class="' + (p >= 100 ? "ok" : "") + '">' + num(p, 1) + " %</strong><small>" + esc(MK(t)) + " de " + esc(MK(meta)) + "</small>";
    });
    dash.draw("vd_tot", function (el) {
        var r = need(el, ["y_suc", "y_suc_ant"]); if (!r) return; var t = sum(r[0], "total"), a = sum(r[1], "total"), v = var_(t, a);
        el.innerHTML = '<div class="vd-totbox"><div><b>Total ingresos</b><strong>' + esc(MK(t)) + "</strong></div><div><b>Año anterior</b><strong>" + esc(MK(a)) + "</strong></div><div><b>Diferencia</b><strong>" + esc((t - a >= 0 ? "+" : "−") + MON + " " + K(Math.abs(t - a))) + '</strong></div></div><div class="vd-varbig"><strong class="' + (v != null && v >= 0 ? "ok" : "") + '">' + P(v, true) + "</strong><small>Variación contra el mismo período del año anterior</small></div>";
    });
    dash.draw("vd_linea", function (el) { var D = anioDatos(el); if (!D) return; var c = col(), n = mesesPasados(D.y); lineas(el, [{ vals: D.prev.map(function (x) { return x.total; }), color: c.prev, area: true }, { vals: D.cur.map(function (x, k) { return k < n ? x.total : null; }), color: c.cur }], MESES, { hMin: 220 }); });
    /* Barras horizontales que salen del centro: celeste si se ganó contra el año anterior, rojo si se perdió. */
    function divH(el, vals, et) {
        var c = col(), max = d3.max(vals, function (v) { return v == null ? 0 : Math.abs(v); }) || 1;
        el.innerHTML = '<div class="vd-div">' + vals.map(function (v, i) {
            var w = v == null ? 0 : Math.abs(v) / max * 34;
            return '<div class="f"><span class="t">' + et[i] + '</span><span class="b"><i style="' + (v >= 0 ? "left:50%" : "right:50%") + ";width:" + w + "%;background:" + (v >= 0 ? c.ok : c.mal) + '"></i><em style="' + (v >= 0 ? "left:calc(50% + " + w + "% + 6px)" : "right:calc(50% + " + w + "% + 6px)") + '">' + (v == null ? "—" : (v >= 0 ? "+" : "−") + K(Math.abs(v))) + "</em></span></div>";
        }).join("") + "</div>";
    }
    function difPeriodos(D, tam) {
        var n = mesesPasados(D.y), out = [], et = [];
        for (var i = 0; i < 12 / tam; i++) {
            var desde = i * tam, hasta = Math.min(n, desde + tam);
            if (hasta <= desde) { out.push(null); } else out.push(d3.sum(D.cur.slice(desde, hasta), function (x) { return x.total; }) - d3.sum(D.prev.slice(desde, hasta), function (x) { return x.total; }));
            et.push(tam === 3 ? "T" + (i + 1) : "S" + (i + 1));
        }
        return { vals: out, et: et };
    }
    dash.draw("vd_trim", function (el) { var D = anioDatos(el); if (!D) return; var p = difPeriodos(D, 3); divH(el, p.vals, p.et); });
    dash.draw("vd_sem", function (el) { var D = anioDatos(el); if (!D) return; var p = difPeriodos(D, 6); divH(el, p.vals, ["Sem 1", "Sem 2"]); });
    dash.draw("vd_varmes", function (el) {
        var D = anioDatos(el); if (!D) return; var c = col(), n = mesesPasados(D.y);
        barras(el, [{ vals: D.cur.map(function (x, k) { var a = D.prev[k].total; return k < n && a ? (x.total - a) / a * 100 : null; }), color: "#ffffff" }], MESES, { fmt: function (t) { return num(t) + "%"; }, valores: function (v) { return num(v, 1) + " %"; }, colorValor: function (v) { return v >= 0 ? c.ok : c.mal; }, hMin: 220 });
    });
    function vdTabla(el, base, titulo) {
        var D = yDatos(el, base); if (!D) return; var a = porNombre(D.prev);
        var f = D.cur.slice().sort(function (x, y) { return y.total - x.total; }).slice(0, 12), maxV = 1, filas;
        filas = f.map(function (r) { var p = a[r.grupo] ? a[r.grupo].total : 0, v = var_(r.total, p); if (v != null) maxV = Math.max(maxV, Math.abs(v)); return { r: r, p: p, v: v }; });
        var tc = sum(D.cur, "total"), ta = sum(D.prev, "total");
        el.innerHTML = '<table class="vd-tabla"><thead><tr><th>' + titulo + "</th><th>Total</th><th>Año anterior</th><th>Diferencia</th><th>Var. %</th></tr></thead><tbody>" +
            filas.map(function (x) { var w = x.v == null ? 0 : Math.min(50, Math.abs(x.v) / maxV * 50); var bar = x.v == null ? "" : '<i style="' + (x.v >= 0 ? "left:50%" : "right:50%") + ";width:" + w + "%;background:" + (x.v >= 0 ? "rgba(63,208,224,.35)" : "rgba(255,90,90,.35)") + '"></i>'; return '<tr><td title="' + esc(x.r.grupo) + '">' + esc(x.r.grupo) + "</td><td>" + esc(K(x.r.total)) + "</td><td>" + esc(K(x.p)) + '</td><td class="' + tono(x.r.total - x.p) + '">' + esc((x.r.total - x.p >= 0 ? "" : "−") + K(Math.abs(x.r.total - x.p))) + '</td><td class="v ' + tono(x.v) + '">' + bar + "<span>" + P(x.v, true) + "</span></td></tr>"; }).join("") +
            "</tbody><tfoot><tr><td>Total</td><td>" + esc(K(tc)) + "</td><td>" + esc(K(ta)) + "</td><td>" + esc((tc - ta >= 0 ? "" : "−") + K(Math.abs(tc - ta))) + '</td><td class="' + tono(var_(tc, ta)) + '">' + P(var_(tc, ta), true) + "</td></tr></tfoot></table>";
    }
    dash.draw("vd_caj", function (el) { vdTabla(el, "y_caj", "Cajero"); });
    dash.draw("vd_paq", function (el) { vdTabla(el, "y_paq", "Paquete"); });

    /* =================== botones de año (mentorBI y Visual Data) =================== */
    function pintarAnios() {
        var y = +dash.params().a_ini.slice(0, 4);
        document.querySelectorAll(".est-anios").forEach(function (box) {
            box.replaceChildren();
            [ANIO - 2, ANIO - 1, ANIO].forEach(function (a) {
                var b = document.createElement("button"); b.type = "button"; b.textContent = String(a); if (a === y) b.className = "on";
                b.onclick = function () { dash.setParams(paramsAnio(a)); pintarAnios(); };
                box.appendChild(b);
            });
        });
    }

    /* =================== selector de estilo =================== */
    var ESTILOS = [["plecto", "Plecto"], ["pbi", "Power BI"], ["mentor", "mentorBI"], ["visual", "Visual Data"], ["marca", "Calistenia"]];
    var IDS = {
        plecto: ["dia_mes", "dia_ant", "suc_hoy", "suc_mes", "suc_ant", "paq_mes", "paq_ant", "caj_mes", "caj_ant", "y_mes", "y_mes_ant", "y_suc", "y_suc_ant", "activos"],
        pbi: ["pb_suc", "pb_suc_prev", "pb_paq", "pb_caj", "pb_caj_prev"],
        mentor: ["y_suc", "y_suc_ant", "y_mes", "y_mes_ant", "y_paq", "y_paq_ant"],
        visual: ["y_suc", "y_suc_ant", "y_mes", "y_mes_ant", "y_caj", "y_caj_ant", "y_paq", "y_paq_ant"]
    };
    IDS.marca = IDS.plecto;
    function elegir(v) {
        if (!ESTILOS.some(function (e) { return e[0] === v; })) v = "plecto";
        VISTA = v;
        try { localStorage.setItem("cm_estilo_tablero", v); } catch (e) {}
        var real = v === "marca" ? "plecto" : v;
        document.querySelectorAll(".est-vista").forEach(function (s) { s.hidden = s.getAttribute("data-vista") !== real; });
        var pl = $("v-plecto"); if (pl) pl.classList.toggle("st-marca", v === "marca");
        var lg = $("pl-logo"); if (lg) lg.textContent = v === "marca" ? "CALISTENIA COMPANY" : "PLECTO";
        document.querySelectorAll("#est-selector button").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-v") === v); });
        /* que los dibujos se rehagan con los colores del estilo nuevo */
        document.querySelectorAll("#v-plecto [data-draw]").forEach(function (el) { el.replaceChildren(); });
        if (v === "pbi" && MAPA) setTimeout(function () { MAPA.invalidateSize(); }, 50);
        try { history.replaceState(null, "", "#" + v); } catch (e) {}
        dash.setParams({});
    }
    (function () {
        var nav = $("est-selector");
        ESTILOS.forEach(function (e) { var b = document.createElement("button"); b.type = "button"; b.textContent = e[1]; b.setAttribute("data-v", e[0]); b.onclick = function () { elegir(e[0]); }; nav.appendChild(b); });
        var ini = (location.hash || "").slice(1); if (!ini) { try { ini = localStorage.getItem("cm_estilo_tablero") || ""; } catch (e) {} }
        pbControles(); pintarAnios(); elegir(ini || "plecto");
    })();

    /* =================== sesión y actualización =================== */
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + (window.CM_USUARIO.nombre || "");
    var sal = $("cm-salir"); if (sal) sal.onclick = function () { try { if (window.CM && CM.cerrarSesion) CM.cerrarSesion(); localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    var rei = $("cm-reingresar"); if (rei) rei.onclick = function () { if (window.CM && CM.iniciarSesion) CM.iniciarSesion(location.pathname.split("/").pop() + location.hash); };
    setInterval(function () {
        if (document.hidden) return;
        var pm = paramsMes(), p = dash.params();
        if (pm.hoy !== p.hoy) { var cambios = Object.assign({}, pm); if (+p.a_ini.slice(0, 4) === ANIO) Object.assign(cambios, paramsAnio(ANIO)); dash.setParams(cambios); return; }
        (IDS[VISTA] || []).forEach(function (id) { if (dash.data(id).status === "ok") dash.refresh(id); });
    }, 60000);
})();
