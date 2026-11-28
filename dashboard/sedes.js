/* =====================================================================================================
   Tablero de sedes · pantalla. Bolivia y Paraguay (?pais=paraguay), el mismo módulo.
   Bolivia: sistema de Calistenia (ventas, alumnos, asistencia) + snacks del ERP para el mes.
   Paraguay: ERP de Calistenia Paraguay (una sede; la asistencia todavía no está en el ERP).
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", S = window.SEDES;
    var MON = PY ? "Gs" : "Bs", LOC = PY ? "es-PY" : "es-BO";
    var EQUILIBRIO = PY ? null : 600000;   // punto de equilibrio mensual (Bolivia: Bs 600.000). Paraguay: falta definirlo.
    var INICIO = PY ? 2026 : 2021;
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function plata(n) { return n == null ? "—" : MON + " " + Math.round(n).toLocaleString(LOC); }
    function num(n) { return n == null ? "—" : Number(n).toLocaleString(LOC); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: PY ? "America/Asuncion" : "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    function mas(iso, d) { var x = new Date(iso + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); }
    function menosAnio(iso) { return (+iso.slice(0, 4) - 1) + iso.slice(4); }
    function parse(r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } r = r || {}; return r.result && !r.filas && r.total == null ? r.result : r; }
    function llamar(t, a) { return window.CM.llamar(t, a).then(parse, function () { return {}; }); }
    function porSede(r, campo) { var o = {}; (r.filas || []).forEach(function (f) { var k = S.norm(f.grupo); if (k) o[k] = f; }); return o; }

    var D = null, orden = { col: "ingresos", desc: true };

    function cargar() {
        var h = hoy(), d30 = mas(h, -29), ini = h.slice(0, 8) + "01";
        var aperCache = null; try { aperCache = JSON.parse(localStorage.getItem("sedes_aper_" + (PY ? "py" : "bo")) || "null"); } catch (e) {}
        var anios = []; for (var y = INICIO; y <= +h.slice(0, 4); y++) anios.push(y);
        var pedirAper = aperCache && aperCache.fecha === h.slice(0, 7) ? Promise.resolve(aperCache.ap) : Promise.all(anios.map(function (y) {
            return llamar("reporte_ventas", { desde: y + "-01-01", hasta: y === +h.slice(0, 4) ? h : y + "-12-31", agrupar_por: "sucursal" }).then(function (r) { var o = {}; (r.filas || []).forEach(function (f) { o[S.norm(f.grupo)] = Number(f.ventas) || 0; }); return [y, o]; });
        })).then(function (l) { var p = {}; l.forEach(function (x) { p[x[0]] = x[1]; }); var ap = S.aperturas(p); try { localStorage.setItem("sedes_aper_" + (PY ? "py" : "bo"), JSON.stringify({ fecha: h.slice(0, 7), ap: ap })); } catch (e) {} return ap; });
        return Promise.all([
            PY ? Promise.resolve({}) : llamar("listar_sucursales", {}),
            llamar("listar_clientes_activos", { limite: 1 }),
            llamar("reporte_ventas", { desde: d30, hasta: h, agrupar_por: "sucursal" }),
            llamar("reporte_ventas", { desde: menosAnio(d30), hasta: menosAnio(h), agrupar_por: "sucursal" }),
            PY ? Promise.resolve({}) : llamar("reporte_asistencia", { desde: d30, hasta: h, agrupar_por: "sucursal" }),
            llamar("reporte_ventas", { desde: ini, hasta: h, agrupar_por: "dia" }),
            pedirAper
        ]).then(function (a) {
            var keys = {}; (Array.isArray(a[0]) ? a[0] : (a[0].result || a[0].filas || [])).forEach(function (s) { keys[S.norm(s.descripcion)] = s.key; });
            var act = {}; (a[1].clientes_por_sucursal || []).forEach(function (x) { act[S.norm(x.sucursal)] = Number(x.clientes) || 0; });
            var v30 = porSede(a[2]), ant = porSede(a[3]), asis = porSede(a[4]), ap = a[6] || {};
            var nombres = {}; (a[2].filas || []).concat(a[1].clientes_por_sucursal || []).forEach(function (f) { var n = String(f.grupo || f.sucursal || "").trim(); if (n && !/oficina|alto las palmas/i.test(n)) nombres[S.norm(n)] = n; });
            var lista = Object.keys(nombres).filter(function (k) { return (v30[k] && Number(v30[k].total) > 0) || act[k] > 0; });
            /* Mezcla de planes por sede (una consulta por sede; en Paraguay, una sola). */
            return Promise.all(lista.map(function (k) {
                if (PY) return llamar("reporte_ventas", { desde: d30, hasta: h, agrupar_por: "paquete" });
                return keys[k] ? llamar("reporte_ventas", { desde: d30, hasta: h, agrupar_por: "paquete", key_sucursal: keys[k] }) : Promise.resolve({});
            })).then(function (mz) {
                var sedes = lista.map(function (k, i) {
                    var v = v30[k] || {}, as = asis[k] || {};
                    return { nombre: nombres[k], k: S.kpis({ alumnos: act[k] || 0, ingresos: Number(v.total) || 0, inscripciones: Number(v.ventas) || 0, ingresosAnt: ant[k] ? Number(ant[k].total) : null,
                        visitas: Number(as.visitas) || 0, clientesAsis: Number(as.clientes) || 0, molinete: Number(as.por_molinete) || 0, registros: Number(as.registros) || 0,
                        mezcla: (mz[i].filas || []).length ? S.mezcla(mz[i].filas) : null, apertura: ap[k] || null }) };
                });
                var mesPaq = Number(((a[5].totales) || {}).total) || 0;
                var sumAnt = Object.keys(ant).reduce(function (t, k) { return t + (Number(ant[k].total) || 0); }, 0);
                D = { sumAnt: sumAnt, sedes: sedes, mesPaq: mesPaq, h: h, d30: d30, ini: ini, tot: { v30: a[2].totales || {}, ant: a[3].totales || {}, asis: a[4].totales || {}, activos: Number(a[1].total) || 0 } };
            });
        }).then(function () {
            /* Bolivia: los snacks del mes (ERP) también cuentan para el punto de equilibrio. */
            if (PY || !window.BO_SNACKS) return;
            return BO_SNACKS.arrancar(D.ini, D.h).then(function () { D.mesSnack = BO_SNACKS.totales(D.ini, D.h); }, function () {});
        });
    }

    function kpi(t, v, s, tono) { return el("div", { class: "op-kpi" + (tono ? " is-" + tono : "") }, [el("span", { text: t }), el("b", { text: v }), s ? el("small", { text: s }) : null]); }
    function colorVar(v, bueno, malo) { return v == null ? "" : v >= bueno ? "sd-ok" : v <= malo ? "sd-mal" : "sd-med"; }

    function pintar() {
        var w = $("sd-vista"); w.textContent = "";
        if (!D || !D.sedes.length) { w.appendChild(el("p", { class: "op-vacio", text: PY ? "Todavía no hay ventas en el ERP para armar el tablero." : "Sin datos: abrí el centro de mando con la sesión de datos de Calistenia activa." })); return; }
        var sedes = D.sedes, h = D.h, dia = +h.slice(8, 10), diasMes = new Date(Date.UTC(+h.slice(0, 4), +h.slice(5, 7), 0)).getUTCDate();
        var tot = sedes.reduce(function (t, s) { t.ing += s.k.ingresos; t.ins += s.k.inscripciones; t.al += s.k.alumnos; t.becas += s.k.becas || 0; return t; }, { ing: 0, ins: 0, al: 0, becas: 0 });
        var ingAnt = Number(D.tot.ant.total) || D.sumAnt || 0, vis = Number(D.tot.asis.visitas) || 0, cli = Number(D.tot.asis.clientes) || 0, reg = Number(D.tot.asis.registros) || 0, mol = Number(D.tot.asis.por_molinete) || 0;
        var mz = sedes.filter(function (s) { return s.k.pctRegular != null; }), regular = mz.length ? Math.round(mz.reduce(function (a, s) { return a + s.k.pctRegular * s.k.ingresos; }, 0) / Math.max(1, mz.reduce(function (a, s) { return a + s.k.ingresos; }, 0))) : null;
        /* Punto de equilibrio del mes */
        var mesTotal = D.mesPaq + (D.mesSnack ? D.mesSnack.snacks + D.mesSnack.alquileres : 0), eq = S.equilibrio(mesTotal, EQUILIBRIO, dia, diasMes);
        var cab = el("section", { class: "op-card" }, [el("h2", { text: "Mes en curso" })]);
        if (eq) {
            cab.appendChild(el("p", { class: "op-muted", text: "Ingresos del mes " + plata(eq.actual) + (D.mesSnack ? " (paquetes " + plata(D.mesPaq) + " + snacks " + plata(mesTotal - D.mesPaq) + ")" : "") + " · punto de equilibrio " + plata(eq.meta) + " · llevás " + eq.pct + " % al día " + dia + " de " + diasMes + "." }));
            var b = el("div", { class: "sd-barra", role: "img", "aria-label": "Avance hacia el punto de equilibrio" }, [el("i", { style: "width:" + Math.min(100, eq.pct) + "%;background:" + (eq.pctProy >= 100 ? "#6FBF95" : "#D9AE5B") }), el("b", { style: "left:" + Math.min(100, Math.round(dia / diasMes * 100)) + "%" })]);
            cab.appendChild(b);
            cab.appendChild(el("p", { class: "op-muted", text: "Al ritmo actual cierra en " + plata(eq.proyeccion) + " (" + eq.pctProy + " % del equilibrio)" + (eq.pctProy < 100 ? ": faltan " + plata(Math.max(0, eq.meta - eq.proyeccion)) + " para cubrirlo." : ".") + " La línea blanca marca dónde habría que estar hoy." }));
        } else cab.appendChild(el("p", { class: "op-muted", text: "Ingresos del mes " + plata(mesTotal) + ". Falta definir el punto de equilibrio mensual de Paraguay." }));
        w.appendChild(cab);
        w.appendChild(el("div", { class: "op-kpis" }, [
            kpi("Ingresos · 30 días", plata(tot.ing), ingAnt ? (S.pct(tot.ing, ingAnt) >= 0 ? "+" : "") + S.pct(tot.ing, ingAnt) + " % contra el año pasado" : "paquetes", ingAnt ? (tot.ing >= ingAnt ? "ok" : "bad") : ""),
            kpi("Alumnos con membresía", num(D.tot.activos || tot.al), sedes.length + " sedes · " + num(Math.round((D.tot.activos || tot.al) / sedes.length)) + " por sede"),
            kpi("Ticket promedio", plata(tot.ins - tot.becas > 0 ? tot.ing / (tot.ins - tot.becas) : null), num(tot.ins) + " inscripciones" + (tot.becas ? " · " + tot.becas + " becas" : "")),
            kpi("Ingreso por alumno", plata(D.tot.activos ? tot.ing / D.tot.activos : null), "30 días ÷ alumnos activos"),
            kpi("Precio regular", regular == null ? "—" : regular + " %", "de lo cobrado; el resto, promociones y convenios", regular != null && regular < 50 ? "warn" : ""),
            cli ? kpi("Visitas por alumno", String(Math.round(vis / cli * 10) / 10), "en 30 días") : null,
            reg ? kpi("Entradas por molinete", Math.round(mol / reg * 100) + " %", "el resto, registradas a mano", mol / reg < 0.6 ? "warn" : "") : null
        ]));
        /* Alertas */
        var al = S.alertas(sedes);
        if (al.length) w.appendChild(el("section", { class: "op-card is-rojo" }, [el("h2", { text: "Para mirar primero" }), el("ul", { class: "sd-alertas" }, al.slice(0, 12).map(function (x) { return el("li", { class: x.nivel === "alta" ? "is-alta" : "" }, [el("b", { text: x.sede + ": " }), x.texto]); }))]));
        /* Tabla por sede */
        var cols = [["nombre", "Sede"], ["apertura", "Apertura"], ["alumnos", "Alumnos"], ["ingresos", "Ingresos 30 d"], ["crecimiento", "vs. año pasado"], ["inscripciones", "Inscripciones"], ["ticket", "Ticket"], ["porAlumno", "Ingreso por alumno"], ["visitasPorAlumno", "Visitas por alumno"], ["molinete", "Por molinete"], ["pctRegular", "Precio regular"]];
        var l = sedes.slice().sort(function (x, y) { var a = orden.col === "nombre" ? x.nombre : x.k[orden.col], b = orden.col === "nombre" ? y.nombre : y.k[orden.col]; if (a == null) return 1; if (b == null) return -1; return (a > b ? 1 : a < b ? -1 : 0) * (orden.desc ? -1 : 1); });
        var t = el("table", { class: "sd-tabla" }, [el("thead", {}, [el("tr", {}, cols.map(function (c) { return el("th", { class: orden.col === c[0] ? "is-on" : "", scope: "col", text: c[1] + (orden.col === c[0] ? (orden.desc ? " ↓" : " ↑") : ""), onclick: function () { if (orden.col === c[0]) orden.desc = !orden.desc; else { orden.col = c[0]; orden.desc = c[0] !== "nombre"; } pintar(); } }); }))]),
            el("tbody", {}, l.map(function (s) { var k = s.k; return el("tr", {}, [el("td", {}, [el("b", { text: s.nombre })]), el("td", { text: k.apertura || "—" }), el("td", { text: num(k.alumnos) }), el("td", { text: plata(k.ingresos) }),
                el("td", { class: colorVar(k.crecimiento, 0, -10), text: k.crecimiento == null ? "—" : (k.crecimiento >= 0 ? "+" : "") + k.crecimiento + " %" }), el("td", { text: num(k.inscripciones) }), el("td", { text: plata(k.ticket) }), el("td", { text: plata(k.porAlumno) }),
                el("td", { class: colorVar(k.visitasPorAlumno, 8, 6), text: k.visitasPorAlumno == null ? "—" : String(k.visitasPorAlumno) }), el("td", { class: colorVar(k.molinete, 60, 0), text: k.molinete == null ? "—" : k.molinete + " %" }),
                el("td", { class: colorVar(k.pctRegular, 60, 40), text: k.pctRegular == null ? "—" : k.pctRegular + " %" })]); }))]);
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Sede por sede · últimos 30 días" }), el("p", { class: "sd-nota", text: "Tocá un título para ordenar. Ticket: ingresos ÷ inscripciones pagadas (sin becas). Precio regular: parte de lo cobrado en planes sin promoción ni convenio. Apertura: primer año con ventas en el sistema." }), el("div", { style: "overflow-x:auto" }, [t])]));
        /* Cohortes */
        var co = S.cohortes(sedes);
        if (co.length > 1) w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Por año de apertura" }), el("p", { class: "sd-nota", text: "Promedio por sede de cada año de apertura: muestra si las sedes nuevas maduran más rápido o más lento que las anteriores." }),
            el("div", { style: "overflow-x:auto" }, [el("table", { class: "sd-tabla" }, [el("thead", {}, [el("tr", {}, ["Apertura", "Sedes", "Alumnos por sede", "Ingresos 30 d por sede", "Ingreso por alumno", "vs. año pasado"].map(function (x) { return el("th", { text: x }); }))]),
                el("tbody", {}, co.map(function (c) { return el("tr", {}, [el("td", {}, [el("b", { text: String(c.anio) }), el("br"), el("small", { class: "op-muted", text: c.nombres.join(", ") })]), el("td", { text: String(c.sedes) }), el("td", { text: num(c.alumnos) }), el("td", { text: plata(c.ingresos) }), el("td", { text: plata(c.porAlumno) }), el("td", { class: colorVar(c.crecimiento, 0, -10), text: c.crecimiento == null ? "—" : (c.crecimiento >= 0 ? "+" : "") + c.crecimiento + " %" })]); }))])])]));
        w.appendChild(el("p", { class: "sd-nota", text: "Falta para completar el tablero como las grandes cadenas: el margen bruto de caja por sede (necesita los costos de cada sede cargados en el S-ERP) y la tasa de cancelación mensual." + (PY ? " En Paraguay la asistencia todavía no está en el ERP." : "") }));
    }

    if (PY) $("sd-eyebrow").textContent = "Calistenia Company · Paraguay · Dirección";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    msg("Cargando las sedes…");
    (window.CMFB ? CMFB.listo : Promise.resolve()).then(function () { return cargar(); }).then(function () { msg(""); pintar(); }, function (e) { msg("No se pudo cargar: " + ((e && e.message) || e), "bad"); });
})();
