/* =====================================================================================================
   Rendimiento del personal · pantalla. Bolivia y Paraguay (?pais=paraguay), mismo módulo.
   - Cajeros: reporte_ventas por cajero (ventas del mes) + listar_ventas (NIT de cada venta).
   - Entrenadores: asistencia_por_instructor (alumnos por turno). Paraguay todavía no lo tiene en su ERP: aviso.
   - Metas: Firestore config/rendimiento_<pais> (las cambia Dirección). Sin guardar: las iniciales.
   El cálculo está en rendimiento-logica.js (REND_LOGICA).
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", HY = window.CM_PAIS === "hybrid", L = window.REND_LOGICA;
    var PAIS = PY ? "paraguay" : HY ? "hybrid" : "bolivia", TZ = PY ? "America/Asuncion" : "America/La_Paz";
    var $ = function (id) { return document.getElementById(id); };
    var SVG = "http://www.w3.org/2000/svg";
    var COL = { rojo: "#E30613", amarillo: "#D9A441", verde: "#6FBF95" };
    var estado = { metas: null, datos: null, personas: [], avisos: [] };

    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) {
            var v = attrs[k];
            if (k === "text") e.textContent = v; else if (k === "class") e.className = v;
            else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v);
            else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v);
        });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function s(tag, attrs) { var e = document.createElementNS(SVG, tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); return e; }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function num(n, d) { return (Number(n) || 0).toLocaleString(PY ? "es-PY" : "es-BO", { maximumFractionDigits: d == null ? 1 : d }); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
    function parse(r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } r = r || {}; if (r.result && !r.filas && !Array.isArray(r.result)) r = r.result; if (r.error) throw new Error(typeof r.error === "string" ? r.error : r.error.message || "Error del sistema"); return r; }

    /* Rango del período y cuánto del mes ya pasó (para la meta de ventas proporcional). */
    function periodo() {
        var h = hoy(), y = +h.slice(0, 4), m = +h.slice(5, 7), d = +h.slice(8, 10);
        var pad = function (n) { return (n < 10 ? "0" : "") + n; };
        if ($("rd-periodo").value === "anterior") {
            m--; if (m < 1) { m = 12; y--; }
            var fin = new Date(Date.UTC(y, m, 0)).getUTCDate();
            return { desde: y + "-" + pad(m) + "-01", hasta: y + "-" + pad(m) + "-" + pad(fin), avance: 1, texto: "mes anterior completo" };
        }
        var dias = new Date(Date.UTC(y, m, 0)).getUTCDate();
        return { desde: y + "-" + pad(m) + "-01", hasta: h, avance: d / dias, texto: "del 1 al " + d + " (" + d + " de " + dias + " días: la meta de ventas es proporcional)" };
    }

    /* ---------- medidor (velocímetro) ---------- */
    function punto(cx, cy, r, p) { var a = Math.PI * (1 - p / 100); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; }
    function arco(cx, cy, r, p0, p1) { var a = punto(cx, cy, r, p0), b = punto(cx, cy, r, p1); return "M" + a[0].toFixed(2) + " " + a[1].toFixed(2) + " A" + r + " " + r + " 0 0 1 " + b[0].toFixed(2) + " " + b[1].toFixed(2); }
    function medidor(valor, etiqueta) {
        var W = 200, cx = 100, cy = 100, r = 80, g = s("svg", { viewBox: "0 0 " + W + " 128", class: "rd-g", role: "img", "aria-label": (etiqueta || "Rendimiento") + ": " + (valor == null ? "sin dato" : valor + " de 100") });
        g.appendChild(s("path", { d: arco(cx, cy, r, 0, 100), class: "pista", "stroke-width": 16, fill: "none" }));
        [[0, 50, "rojo"], [50, 80, "amarillo"], [80, 100, "verde"]].forEach(function (z) {
            g.appendChild(s("path", { d: arco(cx, cy, r, z[0] + 0.4, z[1] - 0.4), stroke: COL[z[2]], "stroke-width": 16, fill: "none", opacity: valor == null || L.zona(valor) === z[2] ? 1 : 0.28 }));
        });
        [0, 50, 80, 100].forEach(function (t) { var p = punto(cx, cy, r + 15, t); var tx = s("text", { x: p[0].toFixed(1), y: (p[1] + 3).toFixed(1), "text-anchor": "middle", class: "esc" }); tx.textContent = t; g.appendChild(tx); });
        if (valor != null) {
            var pt = punto(cx, cy, r - 14, valor);
            g.appendChild(s("line", { x1: cx, y1: cy, x2: pt[0].toFixed(2), y2: pt[1].toFixed(2), class: "aguja", "stroke-width": 4, "stroke-linecap": "square" }));
        }
        g.appendChild(s("circle", { cx: cx, cy: cy, r: 7, class: "eje" }));
        var t = s("text", { x: cx, y: 125, "text-anchor": "middle", class: "num", "font-size": 22 }); t.textContent = valor == null ? "—" : valor; g.appendChild(t);
        return g;
    }

    /* ---------- datos ---------- */
    function nitDelPeriodo(p) {
        /* Primera página para saber el total; el resto en paralelo (máx. 25 páginas de 200). */
        var base = { desde: p.desde, hasta: p.hasta, limite: 200 };
        return window.CM.llamar("listar_ventas", Object.assign({ offset: 0 }, base)).then(parse).then(function (r) {
            var filas = r.filas || [], total = Number(r.total) || filas.length, offs = [];
            for (var o = filas.length; o < total && offs.length < 24; o += 200) offs.push(o);
            return Promise.all(offs.map(function (o) { return window.CM.llamar("listar_ventas", Object.assign({ offset: o }, base)).then(parse).then(function (x) { return x.filas || []; }); }))
                .then(function (ps) { ps.forEach(function (x) { filas = filas.concat(x); }); return { filas: filas, cortado: filas.length < total }; });
        });
    }
    function cargar() {
        var p = periodo(), avisos = [];
        msg("Leyendo los datos del " + (PY ? "ERP de Paraguay" : "sistema de Calistenia") + "…");
        $("rd-contenido").replaceChildren();
        var caj = window.CM.llamar("reporte_ventas", { desde: p.desde, hasta: p.hasta, agrupar_por: "cajero" }).then(parse);
        var nit = nitDelPeriodo(p).catch(function (e) { avisos.push("No se pudo leer el NIT de las ventas (" + e.message + "): los cajeros se miden solo por ventas."); return null; });
        var ent = PY ? Promise.resolve(null) : window.CM.llamar("asistencia_por_instructor", { desde: p.desde, hasta: p.hasta }).then(parse).catch(function (e) { avisos.push("No se pudo leer la asistencia por entrenador: " + e.message); return null; });
        return Promise.all([caj, nit, ent, metasListas]).then(function (r) {
            var nitMap = r[1] ? L.nitPorCajero(r[1].filas) : null;
            if (r[1] && r[1].cortado) avisos.push("Hay más de 5.000 ventas en el período: el % sin NIT se calcula con las primeras 5.000.");
            if (r[1] && !nitMap) avisos.push("El ERP de " + (PY ? "Paraguay" : "este país") + " no trae el NIT de cada venta: los cajeros se miden solo por ventas del mes.");
            if (PY) avisos.push("Entrenadores: el ERP de Paraguay todavía no registra turnos de entrenadores. El módulo ya está listo y los va a mostrar apenas el ERP tenga ese dato.");
            if (r[2] && Number(r[2].visitas_fuera_de_turnos) > 0) avisos.push(num(r[2].visitas_fuera_de_turnos, 0) + " entradas del período cayeron fuera de todo turno: no suman a ningún entrenador.");
            var op = { metas: estado.metas, avance: p.avance, nit: nitMap };
            estado.personas = L.unir([L.cajeros((r[0] && r[0].filas) || [], op), r[2] ? L.entrenadores(r[2].entrenadores || [], op) : []]);
            estado.avisos = avisos; estado.periodo = p;
            msg("");
            pintar();
        }).catch(function (e) { msg("No se pudieron leer los datos: " + e.message, "bad"); });
    }

    /* ---------- pantalla ---------- */
    function valorTxt(i) { return i.unidad === "%" ? num(i.valor) + " %" : num(i.valor) + (i.unidad === "ventas" ? "" : " " + i.unidad); }
    function metaTxt(i) { return (i.mejor === "menos" ? "máx. " : "meta ") + (i.unidad === "%" ? num(i.meta) + " %" : num(i.meta)); }
    function tarjeta(p) {
        var ind = el("ul", { class: "rd-ind" }, p.indicadores.map(function (i) {
            return el("li", null, [el("span", null, [i.nombre, i.extra ? el("small", { text: i.extra }) : null]), el("span", { text: valorTxt(i) + " · " + metaTxt(i) + " · " + i.puntos + " pts" })]);
        }));
        return el("article", { class: "rd-p" + (p.sinNombre ? " sin-nombre" : "") }, [
            medidor(p.puntaje, p.nombre),
            el("h3", { text: p.nombre }),
            el("span", { class: "rd-rol", text: p.roles.join(" y ") + (p.sucursales ? " · " + p.sucursales : "") }),
            ind
        ]);
    }
    function pintar() {
        var c = $("rd-contenido"); c.replaceChildren();
        if (!estado.periodo) return;
        var rol = $("rd-rol").value, q = $("rd-buscar").value.trim().toLowerCase(), ord = $("rd-orden").value;
        var lista = estado.personas.filter(function (p) { return (!rol || p.roles.indexOf(rol) >= 0) && (!q || p.nombre.toLowerCase().indexOf(q) >= 0 || (p.sucursales || "").toLowerCase().indexOf(q) >= 0); });
        lista.sort(ord === "nombre" ? function (a, b) { return a.nombre.localeCompare(b.nombre); } : function (a, b) { return ord === "asc" ? a.puntaje - b.puntaje : b.puntaje - a.puntaje; });
        var r = L.resumen(lista);
        c.appendChild(el("div", { class: "rd-top" }, [
            el("section", { class: "op-card" }, [el("h2", { text: "Equipo · promedio" }), medidor(r.promedio, "Promedio del equipo"), el("p", { class: "op-muted", text: num(r.personas, 0) + " personas · " + estado.periodo.texto })]),
            el("section", { class: "op-card" }, [
                el("h2", { text: "Cómo está el equipo" }),
                el("div", { class: "rd-zonas" }, [["verde", "En meta (80 o más)"], ["amarillo", "Cerca (50 a 79)"], ["rojo", "Abajo (menos de 50)"]].map(function (z) { return el("div", { class: "rd-zona " + z[0] }, [el("b", { text: num(r[z[0]], 0) }), z[1]]); })),
                estado.avisos.length ? el("ul", { class: "op-muted" }, estado.avisos.map(function (a) { return el("li", { text: a }); })) : null
            ])
        ]));
        if (!lista.length) { c.appendChild(el("p", { class: "op-card rd-aviso", text: estado.personas.length ? "Nadie coincide con el filtro." : "No hay ventas ni turnos con alumnos en el período." })); return; }
        c.appendChild(el("div", { class: "rd-grilla" }, lista.map(tarjeta)));
    }

    /* ---------- metas (Dirección) ---------- */
    var CAMPOS = ["ventas_mes", "max_sin_nit", "alumnos_turno"];
    function ponerMetas(m) { CAMPOS.forEach(function (k) { $("m-" + k).value = m[k]; }); }
    var metasListas = new Promise(function (ok) {
        estado.metas = L.metas(null); ponerMetas(estado.metas);
        var fin = function () { ok(); };
        if (!window.CMFB) return fin();
        window.CMFB.listo.then(function () {
            var puede = window.CMFB.tieneRol("direccion");
            $("rd-guardar").disabled = !puede;
            CAMPOS.forEach(function (k) { $("m-" + k).disabled = !puede; });
            if (!puede) $("rd-metas-msg").textContent = "Solo Dirección cambia las metas.";
            return firebase.firestore().collection("config").doc("rendimiento_" + PAIS).get().then(function (d) {
                if (d.exists) { estado.metas = L.metas(d.data()); ponerMetas(estado.metas); var x = d.data(); if (x.fecha_mod) $("rd-metas-txt").textContent = "Metas guardadas por " + (x.por || "Dirección") + " el " + String(x.fecha_mod).slice(0, 10).split("-").reverse().join("/") + ". Valen para todo el personal de este país."; }
            });
        }).catch(function () {}).then(fin);
        setTimeout(fin, 6000);   // sin Firebase: sigue con las metas iniciales
    });
    $("rd-guardar").onclick = function () {
        var b = this, doc = {}, mal = false;
        CAMPOS.forEach(function (k) { var v = Number($("m-" + k).value); if (!(v > 0)) mal = true; doc[k] = v; });
        if (mal) { $("rd-metas-msg").textContent = "Cada meta tiene que ser un número mayor que cero."; return; }
        b.disabled = true; $("rd-metas-msg").textContent = "Guardando…";
        doc.por = (window.CMFB && window.CMFB.nombre && window.CMFB.nombre()) || (window.CM_USUARIO && window.CM_USUARIO.nombre) || "Dirección";
        doc.fecha_mod = new Date().toISOString();
        firebase.firestore().collection("config").doc("rendimiento_" + PAIS).set(doc).then(function () {
            $("rd-metas-msg").textContent = "Guardado.";
            estado.metas = L.metas(doc); cargar();
        }, function (e) { $("rd-metas-msg").textContent = "No se pudo guardar: " + ((e && e.message) || e); }).then(function () { b.disabled = false; });
    };

    /* ---------- arranque ---------- */
    $("rd-eyebrow").textContent = "Calistenia Company · Talento y desempeño · " + (PY ? "Paraguay" : HY ? "Hybrid" : "Bolivia");
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    $("rd-periodo").onchange = cargar;
    ["rd-rol", "rd-orden"].forEach(function (id) { $(id).onchange = pintar; });
    $("rd-buscar").oninput = pintar;
    if (HY) { msg("Hybrid todavía no tiene su sistema conectado: este módulo se llena cuando se conecte.", "warn"); return; }
    cargar();
})();
