/* =====================================================================================================
   Capital Corp · Vista general (holding). Solo Dirección General (HOLD.DUENOS).
   Todas las empresas del grupo, cada una en su moneda, y el grupo en dólares:
   - Calistenia Bolivia: paquetes del sistema de Calistenia (MCP, con la sesión de quien mira) + snacks y alquileres
     del ERP (snk_bo y bo_snack_mes, que guarda el servidor).
   - Calistenia Paraguay: todas las ventas del ERP (snk_py, que guarda el servidor) separadas por tipo de producto.
   - Empresas solo con ERP (S&P): cobros de caja leídos en vivo del ERP.
   Secciones: grupo · ingresos por día · acumulado contra el mes pasado · últimos 6 meses · empresas · de qué vive
   cada una · Bolivia por sucursal · operación (Automatizaciones) · tipo de cambio.
   Nada se guarda en el navegador ni en el repositorio; el tipo de cambio va en hold_cfg/general.
   ===================================================================================================== */
(function () {
    "use strict";
    var H = window.HOLD, $ = function (id) { return document.getElementById(id); };
    var CFGF = window.CM_FIREBASE_CONFIG || {};
    var SYNC = window.CM_SNACKS_SYNC || ("https://southamerica-east1-" + (CFGF.projectId || "centro-de-comando-a57cf") + ".cloudfunctions.net/snacksSync");
    var MESES_ATRAS = 6;
    var S = { cambio: Object.assign({}, H.CAMBIO), filas: [], oper: {}, leido: null, cargando: false, modelosPy: null };
    var SVGNS = "http://www.w3.org/2000/svg";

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
    function sv(tag, attrs, hijos) {
        var e = document.createElementNS(SVGNS, tag);
        Object.keys(attrs || {}).forEach(function (k) { if (attrs[k] != null) e.setAttribute(k, attrs[k]); });
        (hijos || []).forEach(function (h) { if (h) e.appendChild(h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); m.hidden = !t; }
    function db() { return firebase.firestore(); }
    function docsDe(col, meses) { return Promise.all(meses.map(function (m) { return db().collection(col).doc(m).get().then(function (d) { return d.exists ? d.data() : null; }, function () { return null; }); })); }
    function sync(pais) { return Promise.race([fetch(SYNC + "?pais=" + pais, { method: "POST" }).catch(function () {}), new Promise(function (r) { setTimeout(r, 20000); })]); }
    function conTiempo(p, ms) { return Promise.race([p, new Promise(function (_, no) { setTimeout(function () { no(new Error("tiempo")); }, ms); })]); }
    function contar(q) { return q.get().then(function (r) { return r.size; }, function () { return null; }); }
    function lista(d) { return !d ? [] : Array.isArray(d) ? d : Object.keys(d).map(function (k) { return d[k]; }); }
    function mcp(nombre, args) { return conTiempo(CM.llamar(nombre, args), 60000).then(function (r) { if (typeof r === "string") r = JSON.parse(r); return r && r.result && !r.filas ? r.result : r; }); }

    /* ---------- lectura por empresa: { d (datos) | null, aviso } ---------- */
    var LEER = {
        calistenia_bo: function (e, hoy) {
            var p = H.periodos(hoy), meses = H.mesesHasta(hoy, MESES_ATRAS);
            var snk = sync("bolivia").then(function () { return docsDe("snk_bo", [hoy.slice(0, 7), H.mesAnterior(hoy.slice(0, 7))]); });
            var snackMeses = docsDe("bo_snack_mes", meses.slice(0, -2)).then(function (ds) { var o = {}; ds.forEach(function (d, i) { if (d) o[meses[i]] = d; }); return o; });
            if (!window.CM || !CM.conSesion || !CM.conSesion()) return Promise.resolve({ d: null, aviso: "Falta conectar Calistenia en este navegador: entrá una vez a Calistenia Company › Bolivia desde el portal." });
            return Promise.all([mcp("reporte_ventas", { desde: p.antIni, hasta: hoy, agrupar_por: "dia" }), mcp("reporte_ventas", { desde: meses[0] + "-01", hasta: hoy, agrupar_por: "mes" }),
                mcp("reporte_ventas", { desde: p.ini, hasta: hoy, agrupar_por: "sucursal" }).then(null, function () { return null; }),
                mcp("reporte_ventas", { desde: p.antIni, hasta: p.antHasta, agrupar_por: "sucursal" }).then(null, function () { return null; }), snk, snackMeses])
                .then(function (a) {
                    /* Los dos meses más recientes de snacks salen de las ventas (snk_bo), así coinciden con los días. */
                    var d = H.datosBo({ porDia: a[0], porMes: a[1], sucMes: a[2], sucAnt: a[3], snk: a[4], snackMeses: a[5] });
                    return { d: d };
                }, function () { return { d: null, aviso: "Calistenia no respondió. Se reintenta en la próxima actualización." }; });
        },
        erp_py: function (e, hoy) {
            var meses = H.mesesHasta(hoy, MESES_ATRAS);
            var modelos = S.modelosPy ? Promise.resolve(S.modelosPy) : !window.ERP || !ERP.modelos ? Promise.resolve({})
                : conTiempo(ERP.modelos((window.CM_USUARIO && CM_USUARIO.key_usuario) || ""), 40000).then(function (m) { S.modelosPy = m; return m; }, function () { return {}; });
            return Promise.all([sync("paraguay").then(function () { return docsDe("snk_py", meses); }), modelos]).then(function (a) {
                var docs = a[0].filter(Boolean);
                if (!docs.length) return { d: null, aviso: "Todavía no hay ventas guardadas del ERP de Paraguay." };
                return { d: H.datosPy(docs, a[1]) };
            });
        },
        sin_fuente: function (e) { return Promise.resolve({ d: null, aviso: "Todavía no está en el ERP. Cuando tenga su empresa en el ERP (o se defina de dónde salen sus números), se suma acá sola." }); },
        erp: function (e, hoy) {
            if (!window.ERP || !ERP.pedir) return Promise.resolve({ d: null, aviso: "No se pudo abrir el ERP." });
            var desde = H.mesesHasta(hoy, MESES_ATRAS)[0] + "-01";
            return conTiempo(ERP.pedir({ service: "caja", component: "caja", type: "getAllMovimientosCajasByEmpresa", key_empresa: e.key_erp, fecha_inicio: desde, fecha_fin: hoy }, 90000), 95000)
                .then(function (m) { var movs = lista(m && m.data); return { d: H.datosErp(movs), aviso: !movs.length ? "Sin movimientos de caja en el ERP en los últimos 6 meses." : null }; },
                    function () { return { d: null, aviso: "El ERP no respondió. Se reintenta en la próxima actualización." }; });
        }
    };
    /* Operación de cada país de Calistenia (lo que dejan las Automatizaciones). */
    function leerOperacion(pais) {
        var pre = pais === "paraguay" ? "py_" : "";
        return Promise.all([
            contar(db().collection(pre + "auto_alerta").where("estado", "==", "abierta")),
            contar(db().collection(pre + "auto_renov").where("estado", "==", "pendiente")),
            contar(db().collection(pre + "auto_tarea").where("estado", "==", "pendiente")),
            db().collection(pre + "auto_cierre").orderBy("fecha", "desc").limit(1).get().then(function (q) { return q.empty ? null : q.docs[0].data(); }, function () { return null; })
        ]).then(function (a) { return { alertas: a[0], renov: a[1], tareas: a[2], cierre: a[3] }; });
    }

    function cargar() {
        if (S.cargando) return; S.cargando = true;
        msg(S.leido ? "" : "Leyendo las empresas del grupo…");
        var empresas = Promise.all(H.EMPRESAS.map(function (e) {
            var hoy = H.hoyEn(e.tz);
            return Promise.resolve().then(function () { return LEER[e.fuente](e, hoy); }).then(function (x) { return Object.assign({ empresa: e, hoy: hoy }, x); }, function () { return { empresa: e, hoy: hoy, d: null, aviso: "No se pudo leer." }; });
        }));
        var oper = Promise.all(["bolivia", "paraguay"].map(leerOperacion)).then(function (a) { return { bolivia: a[0], paraguay: a[1] }; }, function () { return {}; });
        Promise.all([empresas, oper]).then(function (a) {
            S.filas = a[0].map(function (f) { if (f.d) f.r = H.resumen(f.d.dias, f.hoy); return f; }); S.oper = a[1]; S.leido = new Date(); msg(""); pintar();
        }).catch(function () { msg("No se pudo armar la vista. Se reintenta en 3 minutos.", "bad"); }).then(function () { S.cargando = false; }, function () { S.cargando = false; });
    }

    /* ---------- piezas ---------- */
    function kpi(t, v, sub, tono) { return el("div", { class: "op-kpi" + (tono ? " is-" + tono : "") }, [el("span", { text: t }), el("b", { text: v }), sub ? el("small", { text: sub }) : null]); }
    function variacion(v) { return v == null ? "—" : (v > 0 ? "+" : "") + v + " %"; }
    function tono(v) { return v == null ? "" : v >= 0 ? "ok" : v <= -10 ? "bad" : "warn"; }
    function usd(n) { return H.plata(n, "USD"); }
    function seccion(titulo, sub, cls) { var s = el("section", { class: "op-card" + (cls ? " " + cls : "") }, [el("h2", { text: titulo })]); if (sub) s.appendChild(el("p", { class: "op-muted", text: sub })); return s; }
    function leyenda(items) { return el("div", { class: "ho-leyenda" }, items.map(function (i) { return el("span", {}, [el("i", { class: "ho-muestra" + (i.linea ? " is-linea" : "") + (i.punteada ? " is-punteada" : ""), style: "--c:" + i.color }), i.nombre]); })); }
    function verTabla(cab, filas) {
        return el("details", { class: "ho-tabla" }, [el("summary", { text: "Ver en tabla" }), el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [
            el("thead", {}, [el("tr", {}, cab.map(function (c) { return el("th", { text: c }); }))]), el("tbody", {}, filas.map(function (f) { return el("tr", {}, f.map(function (c) { return el("td", { text: c }); })); }))])])]);
    }
    /* Rectángulo con las esquinas de arriba redondeadas (4px), apoyado en la base. */
    function barra(x, y, w, h, redondo) {
        if (h <= 0) return null; var r = redondo ? Math.min(4, w / 2, h) : 0;
        return "M" + x + "," + (y + h) + "V" + (y + r) + (r ? "Q" + x + "," + y + " " + (x + r) + "," + y : "") + "H" + (x + w - r) + (r ? "Q" + (x + w) + "," + y + " " + (x + w) + "," + (y + r) : "") + "V" + (y + h) + "Z";
    }
    /* Cuadro flotante del gráfico. */
    function tooltip(caja) { var t = el("div", { class: "ho-tip", role: "status" }); t.hidden = true; caja.appendChild(t); return t; }
    function mostrar(tip, caja, x, y, lineas) {
        tip.textContent = ""; lineas.forEach(function (l, i) { tip.appendChild(el("div", { class: i === 0 ? "ho-tip-t" : "" }, [l.color ? el("i", { class: "ho-muestra" + (l.linea ? " is-linea" : ""), style: "--c:" + l.color }) : null, el("span", { text: l.nombre }), l.valor != null ? el("b", { text: l.valor }) : null])); });
        tip.hidden = false; var w = caja.clientWidth, tw = tip.offsetWidth; tip.style.left = Math.max(0, Math.min(w - tw, x - tw / 2)) + "px"; tip.style.top = Math.max(0, y - tip.offsetHeight - 10) + "px";
    }
    /* Los gráficos se dibujan al ancho real de la pantalla, así el texto queda siempre del mismo tamaño. */
    function anchoGraf() { var v = $("ho-vista"); return Math.max(300, Math.min(1100, ((v && v.clientWidth) || 760) - 34)); }
    function ejeY(g, esc, alto, izq, ancho, arriba) {
        esc.marcas.forEach(function (v) {
            var y = arriba + alto - v / esc.max * alto;
            g.appendChild(sv("line", { x1: izq, x2: izq + ancho, y1: y, y2: y, class: v === 0 ? "ho-base" : "ho-grilla" }));
            var t = sv("text", { x: izq - 6, y: y + 4, "text-anchor": "end", class: "ho-eje" }); t.textContent = H.corto(v); g.appendChild(t);
        });
    }

    /* Barras apiladas por empresa (días del mes o meses). items: [{ etiqueta, rotulo, partes:[{empresa,v}], total, tenue }] */
    function apiladas(items, opciones) {
        var caja = el("div", { class: "ho-graf" }), W = anchoGraf(), Hh = W < 500 ? 200 : 240, izq = 44, der = 8, arriba = 12, abajo = 26, alto = Hh - arriba - abajo, ancho = W - izq - der;
        var esc = H.escala(Math.max.apply(null, items.map(function (i) { return i.total; }).concat([0])));
        var svg = sv("svg", { viewBox: "0 0 " + W + " " + Hh, class: "ho-svg", role: "img", "aria-label": opciones.titulo });
        ejeY(svg, esc, alto, izq, ancho, arriba);
        var paso = ancho / items.length, bw = Math.max(3, Math.min(opciones.anchoMax || 40, paso * 0.62)), cadaRotulo = Math.ceil(items.length / Math.min(opciones.rotulos || 31, Math.floor(ancho / 34)));
        var tip = tooltip(caja);
        items.forEach(function (it, i) {
            var x = izq + i * paso + (paso - bw) / 2, base = arriba + alto, g = sv("g", { class: it.tenue ? "ho-tenue" : null });
            var visibles = it.partes.filter(function (p) { return p.v > 0; });
            visibles.forEach(function (p, j) {
                var h = p.v / esc.max * alto, gap = j < visibles.length - 1 ? 2 : 0, y = base - h;
                var d = barra(x, y, bw, Math.max(0, h - gap), j === visibles.length - 1);
                if (d) g.appendChild(sv("path", { d: d, fill: p.empresa.color }));
                base -= h;
            });
            svg.appendChild(g);
            if (i % cadaRotulo === 0 || i === items.length - 1) { var t = sv("text", { x: x + bw / 2, y: Hh - 8, "text-anchor": "middle", class: "ho-eje" }); t.textContent = it.rotulo; svg.appendChild(t); }
            /* Zona de toque: toda la columna, más grande que la barra. */
            var hit = sv("rect", { x: izq + i * paso, y: arriba, width: paso, height: alto, class: "ho-hit", tabindex: "0" });
            var ver = function () {
                Array.prototype.forEach.call(svg.querySelectorAll(".ho-hit"), function (h) { h.classList.remove("is-on"); }); hit.classList.add("is-on");
                var r = svg.getBoundingClientRect(), k = r.width / W;
                mostrar(tip, caja, (x + bw / 2) * k, (arriba + alto - it.total / esc.max * alto) * k,
                    [{ nombre: it.etiqueta, valor: usd(it.total) }].concat(it.partes.map(function (p) { return { color: p.empresa.color, nombre: p.empresa.corto, valor: usd(p.v) }; })));
            };
            hit.addEventListener("mouseenter", ver); hit.addEventListener("focus", ver); hit.addEventListener("click", ver);
            svg.appendChild(hit);
        });
        svg.addEventListener("mouseleave", function () { tip.hidden = true; Array.prototype.forEach.call(svg.querySelectorAll(".ho-hit"), function (h) { h.classList.remove("is-on"); }); });
        caja.appendChild(svg);
        return caja;
    }
    /* Acumulado del mes: este mes (rojo, sólida) contra el mes pasado (gris, punteada), con cruz y cuadro al pasar. */
    function lineas(ac) {
        var caja = el("div", { class: "ho-graf" }), W = anchoGraf(), Hh = W < 500 ? 200 : 240, izq = 44, der = W < 500 ? 74 : 96, arriba = 12, abajo = 26, alto = Hh - arriba - abajo, ancho = W - izq - der;
        var max = Math.max.apply(null, ac.este.concat(ac.ant).map(function (p) { return p.v; }).concat([0])), esc = H.escala(max), n = Math.max(ac.diasMes, ac.ant.length);
        var X = function (d) { return izq + (d - 1) / Math.max(1, n - 1) * ancho; }, Y = function (v) { return arriba + alto - v / esc.max * alto; };
        var svg = sv("svg", { viewBox: "0 0 " + W + " " + Hh, class: "ho-svg", role: "img", "aria-label": "Acumulado del mes contra el mes pasado" });
        ejeY(svg, esc, alto, izq, ancho, arriba);
        (W < 500 ? [1, 10, 20, n] : [1, 8, 15, 22, n]).forEach(function (d) { var t = sv("text", { x: X(d), y: Hh - 8, "text-anchor": "middle", class: "ho-eje" }); t.textContent = String(d); svg.appendChild(t); });
        var camino = function (l) { return l.map(function (p, i) { return (i ? "L" : "M") + X(p.dia).toFixed(1) + "," + Y(p.v).toFixed(1); }).join(""); };
        svg.appendChild(sv("path", { d: camino(ac.ant), class: "ho-linea is-ant" }));
        svg.appendChild(sv("path", { d: camino(ac.este), class: "ho-linea is-este" }));
        var fin = ac.este[ac.este.length - 1], finA = ac.ant[ac.ant.length - 1];
        if (fin) { svg.appendChild(sv("circle", { cx: X(fin.dia), cy: Y(fin.v), r: 4, class: "ho-punto" })); var t1 = sv("text", { x: X(fin.dia) + 8, y: Y(fin.v) - 6, class: "ho-rot" }); t1.textContent = "Este mes"; svg.appendChild(t1); }
        if (finA) { var t2 = sv("text", { x: X(finA.dia) + 6, y: Y(finA.v) + 4, class: "ho-rot is-gris" }); t2.textContent = "Mes pasado"; svg.appendChild(t2); }
        var cruz = sv("line", { y1: arriba, y2: arriba + alto, class: "ho-cruz", visibility: "hidden" }); svg.appendChild(cruz);
        var tip = tooltip(caja);
        var zona = sv("rect", { x: izq, y: arriba, width: ancho, height: alto, class: "ho-hit-zona" }); svg.appendChild(zona);
        zona.addEventListener("mousemove", function (ev) {
            var r = svg.getBoundingClientRect(), k = r.width / W, xs = (ev.clientX - r.left) / k, d = Math.max(1, Math.min(n, Math.round((xs - izq) / ancho * (n - 1)) + 1));
            var a = ac.este[d - 1], b = ac.ant[d - 1]; cruz.setAttribute("x1", X(d)); cruz.setAttribute("x2", X(d)); cruz.setAttribute("visibility", "visible");
            mostrar(tip, caja, X(d) * k, Y(Math.max(a ? a.v : 0, b ? b.v : 0)) * k, [{ nombre: "Día " + d }, { color: "#E30613", linea: true, nombre: "Este mes", valor: a ? usd(a.v) : "—" }, { color: "#8A8F96", linea: true, nombre: "Mes pasado", valor: b ? usd(b.v) : "—" }]);
        });
        zona.addEventListener("mouseleave", function () { tip.hidden = true; cruz.setAttribute("visibility", "hidden"); });
        caja.appendChild(svg);
        return caja;
    }

    /* ---------- pantalla ---------- */
    function pintar() {
        var v = $("ho-vista"); v.textContent = "";
        var t = H.consolidar(S.filas, S.cambio), con = S.filas.filter(function (f) { return f.d; });
        var hoyRef = H.hoyEn("America/La_Paz");

        /* 1. Grupo */
        var grupo = seccion("Grupo · en dólares", t.empresas + " de " + S.filas.length + " empresas con datos · USD 1 = Bs " + String(S.cambio.BOB).replace(".", ",") + " = Gs " + H.plata(S.cambio.PYG, "PYG").replace("Gs ", ""), "is-rojo");
        grupo.appendChild(el("div", { class: "op-kpis" }, [
            kpi("Hoy", usd(t.hoy), "lo vendido hoy en todas las empresas"),
            kpi("Mes a la fecha", usd(t.mes), "del 1 a hoy"),
            kpi("Contra el mes pasado", variacion(t.variacion), "mismo tramo: " + usd(t.ant), tono(t.variacion)),
            kpi("Proyección del mes", usd(t.proyeccion), "según cómo vino el mes pasado"),
            kpi("Ventas del mes", t.n ? String(t.n).replace(/\B(?=(\d{3})+(?!\d))/g, ".") : "—", t.ticket ? "ticket promedio " + usd(t.ticket) : "")]));
        v.appendChild(grupo);

        var ley = leyenda(H.EMPRESAS.map(function (e) { return { color: e.color, nombre: e.corto }; }));
        /* 2. Ingresos por día */
        var dias = H.serieDias(con, S.cambio, hoyRef);
        var sd = seccion("Ingresos por día · este mes", "En dólares, apilado por empresa. Pasá el dedo o el mouse por un día para ver el detalle.");
        sd.appendChild(ley.cloneNode(true));
        sd.appendChild(apiladas(dias.map(function (x) { return { etiqueta: x.fecha.slice(8) + "/" + x.fecha.slice(5, 7), rotulo: String(+x.fecha.slice(8)), partes: x.partes, total: x.total }; }), { titulo: "Ingresos por día del mes en curso", anchoMax: 22, rotulos: 16 }));
        sd.appendChild(verTabla(["Día"].concat(H.EMPRESAS.map(function (e) { return e.corto; }), ["Total"]), dias.map(function (x) { return [x.fecha.slice(8) + "/" + x.fecha.slice(5, 7)].concat(x.partes.map(function (p) { return usd(p.v); }), [usd(x.total)]); })));
        v.appendChild(sd);

        /* 3. Acumulado contra el mes pasado */
        var ac = H.acumulados(con, S.cambio, hoyRef);
        var sa = seccion("¿Vamos mejor que el mes pasado?", "Lo acumulado día a día de todo el grupo, en dólares.");
        sa.appendChild(leyenda([{ color: "#E30613", nombre: "Este mes", linea: true }, { color: "#8A8F96", nombre: "Mes pasado", linea: true, punteada: true }]));
        sa.appendChild(lineas(ac));
        sa.appendChild(verTabla(["Día", "Este mes", "Mes pasado"], ac.ant.map(function (p, i) { return [String(p.dia), ac.este[i] ? usd(ac.este[i].v) : "—", usd(p.v)]; })));
        v.appendChild(sa);

        /* 4. Últimos 6 meses */
        var ms = H.serieMeses(con, S.cambio, hoyRef, MESES_ATRAS);
        var sm = seccion("Últimos " + MESES_ATRAS + " meses", "En dólares, apilado por empresa. El mes en curso va más claro porque todavía no terminó.");
        sm.appendChild(ley.cloneNode(true));
        sm.appendChild(apiladas(ms.map(function (x) { return { etiqueta: x.nombre + (x.enCurso ? " (en curso)" : ""), rotulo: x.nombre, partes: x.partes, total: x.total, tenue: x.enCurso }; }), { titulo: "Ingresos de los últimos meses", anchoMax: 56 }));
        sm.appendChild(verTabla(["Mes"].concat(H.EMPRESAS.map(function (e) { return e.corto; }), ["Total"]), ms.map(function (x) { return [x.nombre].concat(x.partes.map(function (p) { return usd(p.v); }), [usd(x.total)]); })));
        v.appendChild(sm);

        /* 5. Empresas */
        var se = seccion("Empresas", "Cada una en su moneda. «Variación» compara del 1 a hoy con el mismo tramo del mes anterior.");
        var tb = el("tbody");
        S.filas.forEach(function (f) {
            var e = f.empresa, r = f.r, mo = e.moneda;
            var nombre = el("td", {}, [el("span", { class: "ho-emp" }, [el("i", { class: "ho-muestra", style: "--c:" + e.color }), el("b", { text: e.nombre })]), el("br"), el("span", { class: "op-muted", text: e.rubro })]);
            var ir = el("td", {}, [e.href ? el("a", { class: "op-btn", href: e.href, text: "Entrar" }) : null]);
            if (!r) { tb.appendChild(el("tr", {}, [nombre, el("td", { colspan: "8", class: "op-muted", text: f.aviso || "Sin datos." }), ir])); return; }
            tb.appendChild(el("tr", {}, [nombre,
                el("td", { text: H.plata(r.hoy, mo) }), el("td", { text: H.plata(r.mes, mo) }), el("td", { text: H.plata(r.ant, mo) }),
                el("td", {}, [el("span", { class: "op-chip is-" + (tono(r.variacion) || "warn"), text: variacion(r.variacion) })]),
                el("td", { text: H.plata(r.proyeccion, mo) }), el("td", { text: r.n ? String(r.n) : "—" }), el("td", { text: r.ticket ? H.plata(r.ticket, mo) : "—" }), el("td", { text: (f.peso || 0) + " %" }), ir]));
            if (f.aviso) tb.appendChild(el("tr", {}, [el("td", { colspan: "10", class: "op-muted", text: e.nombre + ": " + f.aviso })]));
        });
        se.appendChild(el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, ["Empresa", "Hoy", "Mes a la fecha", "Mismo tramo mes pasado", "Variación", "Proyección", "Ventas", "Ticket", "Peso", ""].map(function (x) { return el("th", { text: x }); }))]), tb])]));
        v.appendChild(se);

        /* 6. De qué vive cada empresa (mes en curso) */
        var NOM = { membresias: "Membresías y paquetes", snacks: "Snacks y tienda", alquileres: "Alquileres", otros: "Otros" };
        var sx = seccion("De qué vive cada empresa", "Este mes, del 1 a hoy. En Bolivia los paquetes salen del sistema de Calistenia; snacks y alquileres, del ERP.");
        var tx = el("tbody");
        con.forEach(function (f) {
            var m = H.mezcla(f.d.dias, f.hoy), mo = f.empresa.moneda;
            tx.appendChild(el("tr", {}, [el("td", {}, [el("span", { class: "ho-emp" }, [el("i", { class: "ho-muestra", style: "--c:" + f.empresa.color }), el("b", { text: f.empresa.nombre })])])].concat(H.MEZCLA.map(function (k) {
                return el("td", {}, [el("span", { text: m[k] ? H.plata(m[k], mo) : "—" }), m[k] ? el("span", { class: "op-muted", text: " · " + m.pct[k] + " %" }) : null, m[k] ? el("div", { class: "ho-pista" }, [el("i", { style: "width:" + m.pct[k] + "%;--c:" + f.empresa.color })]) : null]);
            }))));
        });
        sx.appendChild(el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, ["Empresa"].concat(H.MEZCLA.map(function (k) { return NOM[k]; })).map(function (x) { return el("th", { text: x }); }))]), tx])]));
        v.appendChild(sx);

        /* 7. Bolivia por sucursal */
        var bo = S.filas.filter(function (f) { return f.empresa.id === "calistenia_bo" && f.d && f.d.sucursales && f.d.sucursales.length; })[0];
        if (bo) {
            var su = bo.d.sucursales, maxS = Math.max.apply(null, su.map(function (s) { return s.mes; }).concat([1]));
            var ss = seccion("Calistenia Bolivia · por sucursal", "Paquetes del mes (del 1 a hoy) contra el mismo tramo del mes pasado. Snacks y alquileres no están acá.");
            var ts = el("tbody");
            su.forEach(function (s) {
                ts.appendChild(el("tr", {}, [el("td", {}, [el("b", { text: s.nombre }), el("div", { class: "ho-pista" }, [el("i", { style: "width:" + Math.round(s.mes / maxS * 100) + "%;--c:" + bo.empresa.color })])]),
                    el("td", { text: H.plata(s.mes, "BOB") }), el("td", { text: H.plata(s.ant, "BOB") }), el("td", {}, [el("span", { class: "op-chip is-" + (tono(s.variacion) || "warn"), text: variacion(s.variacion) })]), el("td", { text: String(s.n || "—") })]));
            });
            ss.appendChild(el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, ["Sucursal", "Mes a la fecha", "Mismo tramo mes pasado", "Variación", "Ventas"].map(function (x) { return el("th", { text: x }); }))]), ts])]));
            v.appendChild(ss);
        }

        /* 8. Operación: lo que dejan las Automatizaciones en cada país */
        var so = seccion("Operación · Calistenia", "Lo que dejaron las Automatizaciones: alertas de caja y molinete, renovaciones esperando tu «sí» y diferencias de caja contra banco.");
        var og = el("div", { class: "op-fila" });
        [["bolivia", "Bolivia", ""], ["paraguay", "Paraguay", "?pais=paraguay"]].forEach(function (p) {
            var o = S.oper[p[0]] || {}, c = el("div", { class: "ho-oper" }, [el("h3", { text: p[1] })]);
            c.appendChild(el("div", { class: "op-kpis" }, [
                kpi("Alertas abiertas", o.alertas == null ? "—" : String(o.alertas), "caja y molinete", o.alertas ? "bad" : o.alertas === 0 ? "ok" : ""),
                kpi("Renovaciones", o.renov == null ? "—" : String(o.renov), "mensajes por aprobar", o.renov ? "warn" : ""),
                kpi("Caja contra banco", o.tareas == null ? "—" : String(o.tareas), "diferencias pendientes", o.tareas ? "warn" : o.tareas === 0 ? "ok" : "")]));
            if (o.cierre && o.cierre.texto) c.appendChild(el("details", { class: "ho-tabla" }, [el("summary", { text: "Último cierre del día · " + String(o.cierre.fecha || "").slice(8, 10) + "/" + String(o.cierre.fecha || "").slice(5, 7) }), el("pre", { class: "ho-cierre", text: o.cierre.texto })]));
            c.appendChild(el("a", { class: "op-btn", href: "automatizaciones.html" + p[2], text: "Abrir Automatizaciones" }));
            og.appendChild(c);
        });
        so.appendChild(og);
        v.appendChild(so);

        /* 9. Tipo de cambio: lo fija Dirección y queda guardado. */
        var bob = el("input", { type: "number", step: "0.01", min: "0.01", value: String(S.cambio.BOB), "aria-label": "Bolivianos por dólar" });
        var pyg = el("input", { type: "number", step: "1", min: "1", value: String(S.cambio.PYG), "aria-label": "Guaraníes por dólar" });
        var bt = el("button", { type: "button", class: "op-btn", text: "Guardar", onclick: function () {
            var c = { BOB: Number(bob.value), PYG: Number(pyg.value) };
            if (!(c.BOB > 0) || !(c.PYG > 0)) { msg("Poné un tipo de cambio mayor a cero.", "bad"); return; }
            bt.disabled = true;
            db().collection("hold_cfg").doc("general").set({ cambio: c, actualizado: new Date().toISOString(), por: (window.CM_USUARIO && CM_USUARIO.nombre) || "" }, { merge: true })
                .then(function () { S.cambio = Object.assign({}, H.CAMBIO, c); msg("Tipo de cambio guardado.", "ok"); pintar(); }, function () { bt.disabled = false; msg("No se pudo guardar el tipo de cambio.", "bad"); });
        } });
        v.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Tipo de cambio" }), el("p", { class: "op-muted", text: "Cuántas unidades de cada moneda vale 1 dólar. Se usa solo para sumar el grupo." }),
            el("div", { class: "op-acc ho-cambio" }, [el("label", {}, ["Bs por USD ", bob]), el("label", {}, ["Gs por USD ", pyg]), bt])]));
        v.appendChild(el("p", { class: "op-muted", text: "Actualizado " + S.leido.toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit" }) + " · se actualiza solo cada 3 minutos." }));
    }

    function arrancar() {
        db().collection("hold_cfg").doc("general").get().then(function (d) { var c = d.exists && d.data().cambio; if (c) S.cambio = Object.assign({}, H.CAMBIO, c); }, function () {})
            .then(cargar);
        setInterval(function () { if (!document.hidden) cargar(); }, 180000);
        var w0 = window.innerWidth, reloj = null;
        window.addEventListener("resize", function () { if (Math.abs(window.innerWidth - w0) < 40 || !S.leido) return; w0 = window.innerWidth; clearTimeout(reloj); reloj = setTimeout(pintar, 250); });
    }
    var listo = window.CMFB && CMFB.listo ? CMFB.listo : Promise.resolve();
    listo.then(function () {
        var u = window.firebase && firebase.apps.length && firebase.auth().currentUser;
        if (!u) { msg("Tu sesión del centro de mando venció: volvé a entrar.", "bad"); return; }
        if (!H.esDueno(u.uid)) { location.replace("./?sin=holding"); return; }
        arrancar();
    });
})();
