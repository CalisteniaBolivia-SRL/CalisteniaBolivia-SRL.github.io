/* =====================================================================================================
   Tablero de sedes · pantalla. Bolivia y Paraguay (?pais=paraguay), el mismo módulo.
   Bolivia: sistema de Calistenia (ventas, alumnos, asistencia) + snacks del ERP para el mes.
   Paraguay: ERP de Calistenia Paraguay (una sede; la asistencia todavía no está en el ERP).
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", S = window.SEDES;
    var MON = PY ? "Gs" : "Bs", LOC = PY ? "es-PY" : "es-BO";
    var EQUILIBRIO = PY ? 55000000 : 700000;   // punto de equilibrio mensual: Bolivia Bs 700.000 · Paraguay Gs 55.000.000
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

    var D = null, D_extra = {}, orden = { col: "ingresos", desc: true }, puedeCostos = false;
    /* Costos mensuales por sede (los carga Dirección, Administración o Contabilidad): { norm(sede): {alquiler, sueldos, servicios, otros} } */
    function colCostos() { return firebase.firestore().collection((PY ? "py_" : "") + "sede_costo"); }
    function leerCostos() {
        if (!window.firebase || !firebase.apps.length || !firebase.auth().currentUser) return Promise.resolve({});
        return colCostos().doc("general").get().then(function (d) { return d.exists ? (d.data().sedes || {}) : {}; }, function () { return {}; });
    }

    /* Ingreso de cada sede en los últimos 12 meses cerrados: un pedido por mes (el sistema no da más de 366 días por
       pedido); los meses cerrados quedan guardados en este navegador, así después no se vuelven a pedir. */
    function ultimos12(h) {
        var ck = "sedes_m12_" + (PY ? "py" : "bo"), cache = {}; try { cache = JSON.parse(localStorage.getItem(ck) || "{}") || {}; } catch (e) {}
        var y = +h.slice(0, 4), m = +h.slice(5, 7), meses = [];
        for (var i = 1; i <= 12; i++) meses.push(new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7));
        return Promise.all(meses.map(function (k) {
            if (cache[k]) return Promise.resolve({ mes: k, filas: cache[k] });
            var fin = new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7), 0)).toISOString().slice(0, 10);
            return llamar("reporte_ventas", { desde: k + "-01", hasta: fin, agrupar_por: "sucursal" }).then(function (r) {
                if (!r.filas) return { mes: k, filas: [], falta: true };
                var f = r.filas.map(function (x) { return { grupo: x.grupo, total: Number(x.total) || 0 }; }); cache[k] = f; return { mes: k, filas: f };
            });
        })).then(function (l) {
            var g = {}; meses.forEach(function (k) { if (cache[k]) g[k] = cache[k]; }); try { localStorage.setItem(ck, JSON.stringify(g)); } catch (e) {}
            return { prom: S.promedio12(l), desde: meses[11], hasta: meses[0], faltan: l.filter(function (x) { return x.falta; }).length };
        }, function () { return null; });
    }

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
            /* Mezcla de planes y cancelación por sede (una consulta por sede; en Paraguay, una sola). */
            var mezclas = Promise.all(lista.map(function (k) {
                if (PY) return llamar("reporte_ventas", { desde: d30, hasta: h, agrupar_por: "paquete" });
                return keys[k] ? llamar("reporte_ventas", { desde: d30, hasta: h, agrupar_por: "paquete", key_sucursal: keys[k] }) : Promise.resolve({});
            }));
            var vencidos = Promise.all(lista.map(function (k) {
                if (PY) return llamar("clientes_vencidos", { dias: 30, limite: 1 });
                return keys[k] ? llamar("clientes_vencidos", { dias: 30, limite: 1, key_sucursal: keys[k] }) : Promise.resolve({});
            }));
            var conv = PY ? Promise.resolve([]) : (function pag(off, acc) { return llamar("reporte_convenios", { desde: d30, hasta: h, limite: 200, offset: off }).then(function (r) { acc = acc.concat(r.filas || []); return r.siguiente_offset && acc.length < 1000 ? pag(r.siguiente_offset, acc) : acc; }); })(0, []);
            /* el convenio de cada venta está en su observación: se lee el recibo de cada una (de a 6 a la vez) */
            conv = conv.then(function (filas) {
                var l = filas.slice(0, 300), i = 0;
                var uno = function () { if (i >= l.length) return Promise.resolve(); var f = l[i++]; return llamar("ver_venta", { key_paquete_venta: f.key_paquete_venta }).then(function (v) { var x = v.venta || {}; f.observacion = x.observacion || ""; var c = (v.clientes || [])[0]; if (c) f.cajero = c.cajero || ""; }).then(uno); };
                return Promise.all([0, 1, 2, 3, 4, 5].map(uno)).then(function () { return filas; });
            });
            var mol = PY ? Promise.resolve({}) : llamar("listar_molinetes", {});
            var costos = leerCostos(), planilla = costos.then(function (c) { return leerPlanilla(lista.map(function (k) { return { clave: k, nombre: nombres[k] }; }), c); }).catch(function () { return null; });
            return Promise.all([mezclas, vencidos, conv, mol, costos, planilla, ultimos12(h), leerInteres()]).then(function (x) {
                var mz = x[0], ven = x[1]; D_extra = { convenios: S.convenios(x[2]), molinetes: x[3].molinetes || [], costos: x[4], planilla: x[5], prom12: x[6], interes: x[7] };
                var sedes = lista.map(function (k, i) {
                    var v = v30[k] || {}, as = asis[k] || {};
                    return { nombre: nombres[k], k: S.kpis({ alumnos: act[k] || 0, ingresos: Number(v.total) || 0, inscripciones: Number(v.ventas) || 0, ingresosAnt: ant[k] ? Number(ant[k].total) : null,
                        visitas: Number(as.visitas) || 0, clientesAsis: Number(as.clientes) || 0, molinete: Number(as.por_molinete) || 0, registros: Number(as.registros) || 0,
                        mezcla: (mz[i].filas || []).length ? S.mezcla(mz[i].filas) : null, apertura: ap[k] || null,
                        vencidos: ven[i] && ven[i].total != null ? Number(ven[i].total) : null, costo: costoDe(k, D_extra.costos, D_extra.planilla) }), clave: k };
                });
                var mesPaq = Number(((a[5].totales) || {}).total) || 0;
                var sumAnt = Object.keys(ant).reduce(function (t, k) { return t + (Number(ant[k].total) || 0); }, 0);
                D = Object.assign({}, D_extra, { sumAnt: sumAnt, sedes: sedes, mesPaq: mesPaq, h: h, d30: d30, ini: ini, tot: { v30: a[2].totales || {}, ant: a[3].totales || {}, asis: a[4].totales || {}, activos: Number(a[1].total) || 0 } });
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
            (function () { var v = sedes.reduce(function (t, s) { return t + (s.k.vencidos || 0); }, 0), c = S.cancelacion(v, D.tot.activos || tot.al); return c == null ? null : kpi("Cancelación mensual", c + " %", num(v) + " vencieron en 30 días y no renovaron", c >= 25 ? "bad" : c >= 15 ? "warn" : "ok"); })(),
            cli ? kpi("Visitas por alumno", String(Math.round(vis / cli * 10) / 10), "en 30 días") : null,
            reg ? kpi("Entradas por molinete", Math.round(mol / reg * 100) + " %", "el resto, registradas a mano", mol / reg < 0.6 ? "warn" : "") : null
        ]));
        /* Alertas */
        var al = S.alertas(sedes);
        if (al.length) w.appendChild(el("section", { class: "op-card is-rojo" }, [el("h2", { text: "Para mirar primero" }), el("ul", { class: "sd-alertas" }, al.slice(0, 12).map(function (x) { return el("li", { class: x.nivel === "alta" ? "is-alta" : "" }, [el("b", { text: x.sede + ": " }), x.texto]); }))]));
        /* Tabla por sede */
        var cols = [["nombre", "Sede"], ["apertura", "Apertura"], ["alumnos", "Alumnos"], ["ingresos", "Ingresos 30 d"], ["crecimiento", "vs. año pasado"], ["inscripciones", "Inscripciones"], ["ticket", "Ticket"], ["porAlumno", "Ingreso por alumno"], ["visitasPorAlumno", "Visitas por alumno"], ["molinete", "Por molinete"], ["pctRegular", "Precio regular"], ["cancelacion", "Cancelación"], ["margenV", "Margen 30 d"]];
        sedes.forEach(function (s) { s.k.margenV = s.k.margen ? s.k.margen.margen : null; });
        var l = sedes.slice().sort(function (x, y) { var a = orden.col === "nombre" ? x.nombre : x.k[orden.col], b = orden.col === "nombre" ? y.nombre : y.k[orden.col]; if (a == null) return 1; if (b == null) return -1; return (a > b ? 1 : a < b ? -1 : 0) * (orden.desc ? -1 : 1); });
        var t = el("table", { class: "sd-tabla" }, [el("thead", {}, [el("tr", {}, cols.map(function (c) { return el("th", { class: orden.col === c[0] ? "is-on" : "", scope: "col", text: c[1] + (orden.col === c[0] ? (orden.desc ? " ↓" : " ↑") : ""), onclick: function () { if (orden.col === c[0]) orden.desc = !orden.desc; else { orden.col = c[0]; orden.desc = c[0] !== "nombre"; } pintar(); } }); }))]),
            el("tbody", {}, l.map(function (s) { var k = s.k; return el("tr", {}, [el("td", {}, [el("b", { text: s.nombre })]), el("td", { text: k.apertura || "—" }), el("td", { text: num(k.alumnos) }), el("td", { text: plata(k.ingresos) }),
                el("td", { class: colorVar(k.crecimiento, 0, -10), text: k.crecimiento == null ? "—" : (k.crecimiento >= 0 ? "+" : "") + k.crecimiento + " %" }), el("td", { text: num(k.inscripciones) }), el("td", { text: plata(k.ticket) }), el("td", { text: plata(k.porAlumno) }),
                el("td", { class: colorVar(k.visitasPorAlumno, 8, 6), text: k.visitasPorAlumno == null ? "—" : String(k.visitasPorAlumno) }), el("td", { class: colorVar(k.molinete, 60, 0), text: k.molinete == null ? "—" : k.molinete + " %" }),
                el("td", { class: colorVar(k.pctRegular, 60, 40), text: k.pctRegular == null ? "—" : k.pctRegular + " %" }),
                el("td", { class: k.cancelacion == null ? "" : k.cancelacion >= 30 ? "sd-mal" : k.cancelacion >= 20 ? "sd-med" : "sd-ok", text: k.cancelacion == null ? "—" : k.cancelacion + " %", title: k.vencidos != null ? k.vencidos + " no renovaron" : "" }),
                el("td", { class: k.margen ? (k.margen.margen >= 0 ? "sd-ok" : "sd-mal") : "", text: k.margen ? plata(k.margen.margen) + (k.margen.pct != null ? " · " + k.margen.pct + " %" : "") : "sin costo en la planilla", title: k.margen && k.margen.alumnosEquilibrio ? "Necesita unos " + k.margen.alumnosEquilibrio + " alumnos para cubrir sus costos" : "" })]); }))]);
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Sede por sede · últimos 30 días" }), el("p", { class: "sd-nota", text: "Tocá un título para ordenar. Ticket: ingresos ÷ inscripciones pagadas (sin becas). Precio regular: parte de lo cobrado en planes sin promoción ni convenio. Apertura: primer año con ventas en el sistema." }), el("div", { style: "overflow-x:auto" }, [t])]));
        /* Cohortes */
        var co = S.cohortes(sedes);
        if (co.length > 1) w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Por año de apertura" }), el("p", { class: "sd-nota", text: "Promedio por sede de cada año de apertura: muestra si las sedes nuevas maduran más rápido o más lento que las anteriores." }),
            el("div", { style: "overflow-x:auto" }, [el("table", { class: "sd-tabla" }, [el("thead", {}, [el("tr", {}, ["Apertura", "Sedes", "Alumnos por sede", "Ingresos 30 d por sede", "Ingreso por alumno", "vs. año pasado"].map(function (x) { return el("th", { text: x }); }))]),
                el("tbody", {}, co.map(function (c) { return el("tr", {}, [el("td", {}, [el("b", { text: String(c.anio) }), el("br"), el("small", { class: "op-muted", text: c.nombres.join(", ") })]), el("td", { text: String(c.sedes) }), el("td", { text: num(c.alumnos) }), el("td", { text: plata(c.ingresos) }), el("td", { text: plata(c.porAlumno) }), el("td", { class: colorVar(c.crecimiento, 0, -10), text: c.crecimiento == null ? "—" : (c.crecimiento >= 0 ? "+" : "") + c.crecimiento + " %" })]); }))])])]));
        w.appendChild(seccionConvenios());
        w.appendChild(seccionMolinetes());
        if (puedeCostos) w.appendChild(seccionCostos(sedes));
        w.appendChild(el("p", { class: "sd-nota", text: "Cancelación: alumnos cuyo último paquete venció en los últimos 30 días y no tienen otro vigente ÷ (activos + esos). Margen 30 d: ingresos de paquetes de los últimos 30 días menos el costo del mes de la sede según la planilla de punto de equilibrio." + (PY ? " En Paraguay la asistencia todavía no está en el ERP." : "") }));
    }

    /* ---------- convenios corporativos (base para un modelo tipo TotalPass local) ---------- */
    function seccionConvenios() {
        var c = D.convenios || { ventas: 0 }, sec = el("section", { class: "op-card" }, [el("h2", { text: "Convenios · últimos 30 días" })]);
        if (!c.ventas) { sec.appendChild(el("p", { class: "op-vacio", text: PY ? "Los convenios de Paraguay todavía no se distinguen en el ERP." : "Sin ventas de convenio en 30 días." })); return sec; }
        sec.appendChild(el("div", { class: "op-kpis" }, [kpi("Ventas de convenio", num(c.ventas), plata(c.ingresos)), kpi("Renuevan", c.pctRenuevan + " %", "ya habían comprado por convenio antes"),
            kpi("Convenios distintos", num(c.top.filter(function (e) { return e.empresa !== "Sin motivo cargado"; }).length), "según la observación de cada venta"),
            kpi("Sin motivo cargado", num(c.sinMotivo || 0), c.sinMotivo ? "la venta no dice de qué convenio es" : "todas dicen su convenio", c.sinMotivo ? "warn" : "")]));
        sec.appendChild(el("div", { style: "overflow-x:auto" }, [el("table", { class: "sd-tabla" }, [el("thead", {}, [el("tr", {}, ["Convenio (motivo)", "Ventas", "Ingresos", "Sedes"].map(function (x) { return el("th", { text: x }); }))]),
            el("tbody", {}, c.top.map(function (e) { return el("tr", {}, [el("td", { text: e.empresa, class: e.empresa === "Sin motivo cargado" ? "sd-warn" : "" }), el("td", { text: num(e.ventas) }), el("td", { text: plata(e.ingresos) }), el("td", { text: (e.sedes || []).join(", ") })]); }))])]));
        /* venta por venta: quién, en qué sede, de qué convenio y a nombre de quién salió la factura */
        if (c.lista && c.lista.length) {
            var det = el("details", { class: "sd-conv" }, [el("summary", { text: "Ver venta por venta (" + c.lista.length + ")" })]);
            det.appendChild(el("div", { style: "overflow-x:auto" }, [el("table", { class: "sd-tabla" }, [el("thead", {}, [el("tr", {}, ["Fecha", "Cliente", "Sede", "Convenio (motivo)", "Factura a nombre de", "Monto", "Cajero"].map(function (x) { return el("th", { text: x }); }))]),
                el("tbody", {}, c.lista.map(function (v) { return el("tr", {}, [el("td", { text: v.fecha.split("-").reverse().join("/") }), el("td", { text: v.cliente }), el("td", { text: v.sucursal }), el("td", { text: v.convenio, class: v.convenio === "Sin motivo cargado" ? "sd-warn" : "" }), el("td", { text: v.factura }), el("td", { text: plata(v.monto) }), el("td", { text: v.cajero })]); }))])]));
            sec.appendChild(det);
        }
        sec.appendChild(el("p", { class: "sd-nota", text: "El convenio sale de la observación que el cajero escribe en la venta (por ejemplo «RED UNO»). «Sin motivo cargado»: la venta no dice de qué convenio es; hay que pedir que se anote. La factura puede ir a nombre de otra persona o «SIN REGISTRO»." }));
        sec.appendChild(el("p", { class: "sd-nota", text: "Las empresas que más compran son las primeras candidatas a un convenio corporativo: la empresa paga el beneficio y sus empleados entrenan en cualquier sede." }));
        return sec;
    }
    /* ---------- molinetes: funcionamiento y seguridad (que ninguno quede expuesto a internet) ---------- */
    function seccionMolinetes() {
        var l = (D.molinetes || []).filter(function (m) { return !/oficina|serp/i.test(m.sucursal || ""); }), sec = el("section", { class: "op-card" }, [el("h2", { text: "Molinetes y seguridad" })]);
        if (!l.length) { sec.appendChild(el("p", { class: "op-vacio", text: PY ? "Los molinetes de Paraguay todavía no están conectados al centro de mando." : "Sin molinetes registrados." })); return sec; }
        var pub = l.filter(function (m) { return S.ipPublica(m.ip); });
        sec.appendChild(el("p", { class: pub.length ? "op-msg is-bad" : "op-muted", text: pub.length ? "¡Atención! " + pub.length + " molinete(s) con dirección pública: cualquiera desde internet podría intentar entrar. Pedile al técnico que lo saque de internet y lo conecte solo por la red interna o VPN." : "Ningún molinete tiene dirección pública: todos están en la red interna (bien). Igual conviene activar doble factor (MFA) en el sistema y en el S-ERP." }));
        var h = hoy();
        sec.appendChild(el("div", { style: "overflow-x:auto" }, [el("table", { class: "sd-tabla" }, [el("thead", {}, [el("tr", {}, ["Sede", "Equipo", "Red", "Último uso", "Entradas hoy", "Usuarios con huella"].map(function (x) { return el("th", { text: x }); }))]),
            el("tbody", {}, l.map(function (m) { var u = String(m.ultimo_evento || ""), hoyOk = u.slice(0, 10) === h; return el("tr", {}, [el("td", { text: String(m.sucursal || "").trim() }), el("td", { text: m.molinete || "" }), el("td", { class: S.ipPublica(m.ip) ? "sd-mal" : "sd-ok", text: S.ipPublica(m.ip) ? "Pública" : m.ip ? "Interna" : "Sin dato" }),
                el("td", { class: hoyOk ? "" : "sd-med", text: u ? u.slice(0, 16).replace("T", " ") : "—" }), el("td", { text: num(m.concedidos_hoy != null ? m.concedidos_hoy : null) }), el("td", { text: m.usuarios_cargados ? num(m.con_huella) + " de " + num(m.usuarios_cargados) : "—" })]); }))])]));
        var sinMol = D.sedes.filter(function (s) { return s.k.molinete === 0; }).map(function (s) { return s.nombre; });
        if (sinMol.length) sec.appendChild(el("p", { class: "sd-nota", text: "Sin entradas por molinete (todo a mano): " + sinMol.join(", ") + ". Ahí se pierde el control de quién entra sin pagar." }));
        return sec;
    }
    /* ---------- costo de cada sede: sale de la planilla de punto de equilibrio (egresos por sucursal) ----------
       Cada vez que Dirección o Administración abren el tablero se vuelve a leer la planilla y se guarda lo leído en
       (py_)sede_costo/planilla, para que los demás (Contabilidad, Accionistas) vean lo mismo sin tener el enlace. */
    function leerPlanilla(sedes, manual) {
        var ref = colCostos().doc("planilla");
        var guardado = function () { return ref.get().then(function (d) { return d.exists ? d.data() : null; }, function () { return null; }); };
        if (!window.firebase || !firebase.apps.length || !firebase.auth().currentUser || !window.PUNTOS) return Promise.resolve(null);
        var P = window.PUNTOS, texto = function (u) { return fetch(u + "&_=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) { return /^\s*<(!doctype|html)/i.test(t) ? [] : P.csv(t); }, function () { return []; }); };
        return firebase.firestore().collection((PY ? "py_" : "") + "pe_config").doc("archivos").get().then(function (d) {
            var l = P.enlaces((d.exists && d.data().equilibrio) || "");
            if (!l.length) return guardado().then(function (g) { return g || { sedes: {}, sinEnlace: true }; });
            var hoy = new Date(), mes = hoy.getFullYear() + "-" + String(hoy.getMonth() + 1).padStart(2, "0");
            /* de cada pestaña: lo pendiente (archivo principal) y, si la planilla de detalle está compartida, su Historial (costo real) */
            var leerTab = function (t) {
                return texto(P.urlTab(l[0], t)).then(function (f) {
                    var tab = { nombre: t, filas: f }, det = P.detallesDe(f);
                    if (!f.length || /^detalle$/i.test(String((f[0] || [])[0] || "").trim())) return { real: false, filas: [], tiene: false };
                    /* el Historial se busca en todos los enlaces que la pestaña trae arriba (Sueldos trae uno por área) */
                    var pedidos = []; det.forEach(function (u) { P.HIST_PE.forEach(function (h) { pedidos.push(texto(P.urlTab(u, h))); }); });
                    return Promise.all(pedidos).then(function (c) {
                        var e = P.elegirPE(tab, c, sedes, hoy); e.tiene = true; e.titulo = t.replace(/^\d+\./, "");
                        if (!/planilla|sueldo/i.test(t)) return e;
                        /* Sueldos: cada área (Atc, Entrenadores, Limpieza…) trae un índice de planillas mensuales con la sucursal de cada persona */
                        var areas = P.areasDe(f), sinAcceso = [];
                        return Promise.all(areas.map(function (a) {
                            /* Primero la pestaña «Resumen» del área (mes por mes, con una columna por sucursal); si no la tiene, el Historial de siempre */
                            return texto(P.urlTab(a.url, "Resumen")).then(function (rg) {
                                var rr = P.resumenSueldos(rg, sedes, hoy);
                                if (rr && Object.keys(rr.porSede).length) return { area: a.area, porSede: rr.porSede, comun: rr.comun, exacto: rr.exacto, mes: rr.mes, filas: Object.keys(rr.porSede).length };
                                return null;
                            }).then(function (hecho) { if (hecho) return hecho; return Promise.all(P.HIST_PE.map(function (h) { return texto(P.urlTab(a.url, h)); })).then(function (gs) {
                                var idx = []; gs.forEach(function (g) { if (!idx.length) idx = P.indiceMeses(g); });
                                var q = P.mesDelIndice(idx, hoy); if (!q) { sinAcceso.push(a.area); return null; }
                                return texto(P.urlTab(q.m.id, q.m.hoja)).then(function (g) {
                                    var r = P.sueldosMes(g, sedes, q.m.colNeto, q.m.colImporte); r.area = a.area; r.exacto = q.exacto; r.mes = q.m.mes;
                                    if (Object.keys(r.porSede).length) return r;
                                    if (!g.length) { sinAcceso.push(a.area); return null; }
                                    /* Entrenadores: la sucursal está en la hoja «Mancomunado» (o en su resumen «Hoja 1»), no en el consolidado */
                                    if (!/entrenador/i.test(a.area)) return null;
                                    return ["Mancomunado", "Hoja 1", "Hoja1"].reduce(function (ant, h) {
                                        return ant.then(function (z) { if (z) return z; return texto(P.urlTab(q.m.id, h)).then(function (g2) { var r2 = P.sueldosMancomunado(g2, sedes); if (!Object.keys(r2.porSede).length) return null; r2.area = a.area; r2.exacto = q.exacto; r2.mes = q.m.mes; return r2; }); });
                                    }, Promise.resolve(null));
                                });
                            }); });
                        })).then(function (rs) {
                            var f2 = P.aplicarSueldos(e.filas, rs.filter(Boolean));
                            e.filas = f2; e.sueldoAreas = f2.usadas || []; e.sueldoSinAcceso = sinAcceso; if (e.sueldoAreas.length) e.real = true; return e;   // sueldos ya repartidos por sucursal con el Resumen o el Historial: no hay aviso
                        });
                    });
                });
            };
            return Promise.all([Promise.all(P.TABS_PE.map(leerTab)), guardado()]).then(function (x) {
                var filas = [], pend = []; x[0].forEach(function (e) { filas = filas.concat(e.filas); if (e.tiene && !e.real && e.filas.length) pend.push(e.titulo); });
                var g = x[1];
                if (filas.length) {
                    /* La planilla muestra lo que falta pagar: una cuenta pagada pasa a 0. Para no perder el costo del mes,
                       de cada renglón se guarda lo más alto que se leyó en el mes. */
                    var m = {}; filas.forEach(function (f) { m[f.k] = f; });
                    var pn = {}; x[0].forEach(function (e) { (e.sueldoAreas || []).forEach(function (a) { pn[P.norm("Planilla · " + a)] = 1; }); });
                    if (g && g.mes === mes && g.filas && !S_RELEER) Object.keys(g.filas).forEach(function (k) { var v = g.filas[k]; if (v && v.comun && pn[P.norm(v.comun)]) return; if (v && (!m[k] || v.monto > m[k].monto)) { if (m[k] && v.sub == null) v.sub = m[k].sub; m[k] = v; } });
                    S_RELEER = false;
                    /* el alquiler que este mes no figura en la planilla: lo anotado a mano o el último que se leyó */
                    var leidas = Object.keys(m).map(function (k) { var f = m[k]; if (f.sub === undefined) f.sub = null; return f; }), alq = P.memoriaAlquiler(g && g.alq, leidas, mes);
                    var previa = {}; Object.keys((g && g.alq) || {}).forEach(function (k) { if (g.alq[k].mes !== mes) previa[k] = g.alq[k]; });
                    var r = P.repartirPE(P.completarAlquiler(leidas, sedes, manual, previa), sedes), out = {};
                    Object.keys(r.sedes).forEach(function (k) { var s = r.sedes[k]; if (s.monto > 0) out[k] = { monto: s.monto, directo: s.directo, repartido: s.repartido, lineas: s.lineas, de: "pestañas de la planilla" }; });
                    var sa = []; x[0].forEach(function (e) { if (e.sueldoSinAcceso) sa = sa.concat(e.sueldoSinAcceso); });
                    var doc = { mes: mes, pendientes: pend, sueldoSinAcceso: sa, filas: m, alq: alq, sedes: out, comunes: r.comunes, porSede: r.porSede, totalComun: r.totalComun, total: r.total, fecha: new Date().toISOString() };
                    ref.set(doc).catch(function () {});
                    return Object.assign({ ahora: true }, doc);
                }
                /* otro formato de planilla: una columna o una fila por sede */
                return Promise.all(l.map(function (u) { return texto(P.urlCsv(u)); })).then(function (grillas) {
                    var e = P.egresosPorSede(grillas, sedes);
                    if (!Object.keys(e).length) return g || { sedes: {}, fecha: new Date().toISOString(), vacio: true };
                    var doc = { sedes: e, fecha: new Date().toISOString() };
                    ref.set(doc).catch(function () {});
                    return Object.assign({ ahora: true }, doc);
                });
            });
        }, guardado);
    }
    var S_RELEER = false;
    function costoDe(k, costos, pl) { var x = pl && pl.sedes && pl.sedes[k]; return (x && x.monto) || null; }

    /* ---------- detalle de una sede: qué renglones de la planilla forman su costo ---------- */
    var SUELDOS_MAL = false, SEDE_ABIERTA = null, MESN = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    function rubrosEsperados(ps) { var l = ["Alquiler"]; Object.keys(ps).forEach(function (k) { (ps[k].lineas || []).forEach(function (x) { if (l.indexOf(x.rubro) < 0) l.push(x.rubro); }); }); return l; }
    function detalleSede(s, x, pl, esperados) {
        var lineas = x.lineas || [], filas = [], falta = [];
        esperados.forEach(function (rb) {
            var l = lineas.filter(function (y) { return y.rubro === rb; })[0];
            if (l && l.monto > 0) filas.push(el("tr", {}, [el("td", { text: rb }), el("td", { text: plata(l.monto) }), el("td", { text: l.origen === "manual" ? "Anotado a mano en este tablero (la planilla no lo trae este mes)" : l.origen === "anterior" ? "Último alquiler leído de la planilla" + (l.mesRef ? " (" + MESN[+l.mesRef.slice(5) - 1] + ")" : "") + ": este mes figura sin saldo" : "Planilla de punto de equilibrio, este mes" })]));
            else { falta.push(rb); filas.push(el("tr", {}, [el("td", { text: rb }), el("td", { class: "sd-mal", text: "no se tomó" }), el("td", { text: "En la planilla figura vacío este mes (ya está pagado o no se cargó)" })])); }
        });
        filas.push(el("tr", {}, [el("td", { text: "Propio de la sede" }), el("td", { text: plata(x.directo) }), el("td", { text: "Suma de lo de arriba" })]));
        filas.push(el("tr", {}, [el("td", { text: "Parte de lo común" }), el("td", { text: plata(x.repartido) }), el("td", { class: SUELDOS_MAL ? "sd-mal" : "", text: "Lo que no tiene sucursal, en partes iguales (ver la tabla de abajo)" + (SUELDOS_MAL ? ". Incluye sueldos, que están en corrección" : "") })]));
        filas.push(el("tr", {}, [el("td", {}, [el("strong", { text: "Costo del mes" })]), el("td", {}, [el("strong", { text: plata(x.monto) })]), el("td", { text: "" })]));
        var caja = el("div", {}, [el("div", { style: "overflow-x:auto" }, [el("table", { class: "sd-tabla" }, [el("thead", {}, [el("tr", {}, ["Costo de " + s.nombre, "Monto", "De dónde sale"].map(function (t) { return el("th", { text: t }); }))]), el("tbody", {}, filas)])])]);
        var alq = lineas.filter(function (y) { return y.rubro === "Alquiler"; })[0], aMano = alq && alq.origen === "manual";
        if (!lineas.length) caja.appendChild(el("p", { class: "sd-nota", text: "El detalle por renglón aparece cuando Dirección o Administración abren el tablero y se vuelve a leer la planilla." }));
        if (puedeCostos && lineas.length && (!alq || alq.origen)) {
            var inp = el("input", { type: "number", min: "0", step: "1", inputmode: "numeric", class: "sd-inp", placeholder: "Alquiler mensual en " + MON, value: aMano ? String(alq.monto) : "" });
            var guardar = function () {
                var n = Math.max(0, Math.round(Number(inp.value) || 0)), dato = { sedes: {} }; dato.sedes[s.clave] = { alquiler: n };
                msg("Guardando el alquiler de " + s.nombre + "…");
                colCostos().doc("general").set(dato, { merge: true }).then(function () { return cargar(); }).then(function () { msg(n ? "Alquiler de " + s.nombre + " guardado: " + plata(n) + " por mes." : "Se quitó el alquiler anotado a mano de " + s.nombre + ".", "ok"); pintar(); }, function () { msg("No se pudo guardar el alquiler.", "bad"); });
            };
            caja.appendChild(el("p", { class: "sd-nota", text: (aMano ? "El alquiler de esta sede está anotado a mano. " : alq ? "Este mes la planilla no trae el alquiler de esta sede; se usa el último que se leyó. " : "La planilla no trae el alquiler de esta sede, por eso no se suma. ") + "Podés anotar acá el alquiler mensual: se usa solo mientras la planilla no lo traiga. Cuando la planilla lo traiga, manda la planilla. Para quitarlo, dejalo en 0." }));
            caja.appendChild(el("div", { class: "op-acc" }, [inp, el("button", { type: "button", class: "op-btn", text: "Guardar alquiler", onclick: guardar })]));
        }
        return caja;
    }

    /* ---------- costos mensuales por sede (para el margen) ---------- */
    /* Interés de inversionistas por mes, de toda la empresa. La planilla la lee solo Dirección y Administración (reglas de
       pe_config); para los demás queda null y la columna no sale. Nada de esto se guarda. */
    function leerInteres() {
        if (!window.TESORERIA || !window.PUNTOS || !window.firebase || !firebase.apps.length || !firebase.auth().currentUser) return Promise.resolve(null);
        var P = window.PUNTOS, db = firebase.firestore();
        return db.collection((PY ? "py_" : "") + "pe_config").doc("archivos").get().then(function (d) {
            var l = P.enlaces((d.exists && d.data().crowdfunding) || ""); if (!l.length) return null;
            return P.leerTc(db, PY).then(function () {
                return Promise.all(l.map(function (u) { return fetch(P.urlCsv(u) + "&_=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) { return /^\s*<(!doctype|html)/i.test(t) ? [] : P.inversionistas(P.csv(t)); }, function () { return []; }); }));
            }).then(function (ls) { var r = TESORERIA.interesMensual(P.unirInversionistas(ls), P.TC.v); return r.n ? r : null; });
        }).catch(function () { return null; });
    }
    function seccionCostos(sedes) {
        var sec = el("section", { class: "op-card" }, [el("h2", { text: "Costos mensuales por sede" }), el("p", { class: "sd-nota", text: "Lo que cuesta cada sede por mes (" + MON + "), leído de la planilla de punto de equilibrio. Con eso el tablero calcula el margen y cuántos alumnos necesita cada una para cubrir sus costos." })]);
        var pl = D.planilla, ps = (pl && pl.sedes) || {}, con = sedes.filter(function (s) { return ps[s.clave]; });
        if (con.length) {
            var porTabs = pl.comunes != null;
            sec.appendChild(el("p", { class: "sd-nota", text: "De la planilla de punto de equilibrio" + (pl.mes ? ", " + MESN[+pl.mes.slice(5) - 1] + " de " + pl.mes.slice(0, 4) : "") + " (" + (pl.ahora ? "leída recién" : "última lectura: " + String(pl.fecha || "").slice(0, 10)) + "). Se lee sola cada vez que Dirección o Administración abren el tablero." +
                (porTabs ? " Lo que la planilla asigna a una sucursal (alquiler, agua, luz, internet) va a esa sucursal. Lo que no tiene sucursal (oficina, limpieza, proveedores, dietas, créditos; los sueldos de Atc y Entrenadores van a la sucursal de cada persona) se reparte en partes iguales entre las " + sedes.length + " sedes." : "") }));
            /* Sueldos: mientras no se pueda leer su Historial, se avisa bien visible; se siguen sumando todos los costos. */
            SUELDOS_MAL = porTabs && (pl.pendientes || []).some(function (t) { return /sueldo/i.test(t); });
            if (SUELDOS_MAL) { var su = 0; (pl.comunes || []).forEach(function (c) { if (/^planilla/i.test(c.concepto)) su += c.monto; });
                sec.appendChild(el("p", { class: "sd-aviso", role: "alert" }, [el("strong", { text: "Sueldos: dato en corrección. " }), "La planilla de sueldos todavía no tiene su Historial por sucursal, así que el tablero toma lo que figura pendiente" + (su ? " (" + plata(su) + " este mes)" : "") + " y lo reparte en partes iguales entre las sedes. Ese número puede no ser el costo real. Alquiler, servicios y el resto se siguen sumando normal. El tablero ya busca el Historial en todos los enlaces que la pestaña de sueldos trae arriba (detalle, oficina, atención al cliente, entrenadores, limpieza): cuando Administración comparta esos archivos con «cualquiera con el enlace», se corrige solo y este aviso desaparece."])); }
            var cab = porTabs ? ["Sede", "Propio de la sede", "Ingreso promedio (12 meses)", "Promedio − propio", "Parte de lo común", "Costo del mes", "Resultado"].concat(D.interes ? ["Después de intereses"] : []) : ["Sede", "Egresos del mes", "Ingreso promedio (12 meses)", "Promedio − egresos", "De dónde salió"];
            /* al lado de lo propio: el ingreso promedio de los últimos 12 meses cerrados y lo que queda (promedio − propio) */
            var P12 = (D.prom12 && D.prom12.prom) || {};
            var R = window.TESORERIA ? TESORERIA.resultadoSedes(con, ps, P12, D.interes ? D.interes.mensual : null) : { sedes: {}, sinIngreso: [], total: { n: 0 } };
            var signo = function (n) { return n == null ? el("td", { text: "—" }) : el("td", { class: n >= 0 ? "sd-ok" : "sd-mal" }, [el("b", { text: (n > 0 ? "+" : "") + plata(n) })]); };
            var finales = function (s) { var y = R.sedes[s.clave] || {}; return [signo(y.resultado)].concat(D.interes ? [signo(y.final)] : []); };
            var prom = function (s) { var p = P12[s.clave]; return el("td", { text: p ? plata(p.prom) : "—", title: p ? "Promedio de " + p.n + (p.n === 1 ? " mes" : " meses") + " con ventas (" + plata(p.suma) + " en total)" : "Sin ventas en los últimos 12 meses" }); };
            var dif = function (s, gasto) { var p = P12[s.clave]; if (!p) return el("td", { text: "—" }); var r = p.prom - gasto; return el("td", { class: r >= 0 ? "sd-ok" : "sd-mal", text: (r > 0 ? "+" : "") + plata(r) }); };
            sec.appendChild(el("div", { style: "overflow-x:auto" }, [el("table", { class: "sd-tabla" }, [el("thead", {}, [el("tr", {}, cab.map(function (x) { return el("th", { text: x }); }))]),
                el("tbody", {}, [].concat.apply([], con.slice().sort(function (a, b) { return a.nombre.localeCompare(b.nombre); }).map(function (s) {
                    var x = ps[s.clave]; if (!porTabs) return [el("tr", {}, [el("td", { text: s.nombre }), el("td", { text: plata(x.monto) }), prom(s), dif(s, x.monto), el("td", { text: x.de || "" })])];
                    var abierta = SEDE_ABIERTA === s.clave, sinAlq = !(x.lineas || []).some(function (l) { return l.rubro === "Alquiler" && l.monto > 0; });
                    var bot = el("button", { type: "button", class: "sd-ver", "aria-expanded": abierta ? "true" : "false", text: (abierta ? "▾ " : "▸ ") + s.nombre, title: "Ver qué costos se toman de esta sede", onclick: function () { SEDE_ABIERTA = abierta ? null : s.clave; pintar(); var d = document.getElementById("sd-det-" + (SEDE_ABIERTA || "")); if (d && d.scrollIntoView) d.scrollIntoView({ block: "nearest", behavior: "smooth" }); } });
                    var fila = el("tr", {}, [el("td", {}, [bot]), el("td", {}, [plata(x.directo), sinAlq ? el("span", { class: "sd-mal", text: " · sin alquiler" }) : null]), prom(s), dif(s, x.directo), el("td", { text: plata(x.repartido) }), el("td", { text: plata(x.monto) })].concat(finales(s)));
                    return abierta ? [fila, el("tr", { id: "sd-det-" + s.clave }, [el("td", { colspan: String(cab.length), class: "sd-det" }, [detalleSede(s, x, pl, rubrosEsperados(ps))])])] : [fila];
                })).concat(porTabs && R.total.n ? [el("tr", { class: "sd-total" }, [el("td", { text: "Total" + (R.sinIngreso.length ? " (" + R.total.n + " sedes)" : "") }), el("td", {}), el("td", { text: plata(R.total.ingreso) }), el("td", {}), el("td", {}), el("td", { text: plata(R.total.costo) }), signo(R.total.resultado)].concat(D.interes ? [signo(R.total.final)] : []))] : []))])]));
            if (porTabs && R.total.n) sec.appendChild(el("p", { class: "sd-nota", text: "Resultado: ingreso promedio − costo del mes (lo propio más su parte de lo común). " + (D.interes ? "Después de intereses: además se resta la parte de cada sede en los intereses de inversionistas (" + plata(D.interes.mensual) + " por mes, " + plata(R.parteInteres) + " por sede, en partes iguales). No incluye devolución de capital." + (D.interes.aparte ? " Quedan aparte " + plata(D.interes.aparte) + " por mes de préstamos sin pagos anotados." : "") + (D.interes.sinTc ? " Falta el tipo de cambio: hay intereses en dólares sin sumar." : "") + " " : "") + "Es una guía de gestión, no el cierre contable: compara un promedio de 12 meses con el costo de este mes." + (pl.pendientes && pl.pendientes.length ? " Ojo: puede salir mejor de lo que es, porque de " + pl.pendientes.join(", ") + " solo se lee lo que falta pagar." : "") + (R.sinIngreso.length ? " Fuera del total por no tener ventas en 12 meses: " + R.sinIngreso.join(", ") + "." : "") }));
            if (D.prom12) sec.appendChild(el("p", { class: "sd-nota", text: "Ingreso promedio (12 meses): lo cobrado por mes de " + MESN[+D.prom12.desde.slice(5) - 1] + " " + D.prom12.desde.slice(0, 4) + " a " + MESN[+D.prom12.hasta.slice(5) - 1] + " " + D.prom12.hasta.slice(0, 4) + " (los últimos 12 meses cerrados; se actualiza solo cada mes). Una sede con menos de un año se promedia con los meses en que vendió. Promedio − propio: lo que le queda a la sede después de pagar lo suyo, antes de su parte de lo común." + (D.prom12.faltan ? " Ojo: " + D.prom12.faltan + " de los 12 meses no respondieron; se reintenta la próxima vez." : "") }));
            if (porTabs) sec.appendChild(el("p", { class: "sd-nota", text: "Tocá el nombre de una sede para ver, renglón por renglón, qué costos se le están tomando." }));
            if (porTabs && pl.comunes.length) {
                sec.appendChild(el("p", { class: "sd-nota", text: "Lo común que se repartió: " + plata(pl.totalComun) + " en total, " + plata(pl.porSede) + " por sede. Total de la planilla en el mes: " + plata(pl.total) + "." }));
                sec.appendChild(el("div", { style: "overflow-x:auto" }, [el("table", { class: "sd-tabla" }, [el("thead", {}, [el("tr", {}, ["Gasto común (sin sucursal)", "Monto del mes"].map(function (x) { return el("th", { text: x }); }))]),
                    el("tbody", {}, pl.comunes.map(function (c) { return el("tr", {}, [el("td", { text: c.concepto }), el("td", { text: plata(c.monto) })]); }))])]));
                sec.appendChild(el("p", { class: "sd-nota", text: (pl.pendientes && pl.pendientes.length ? "Ojo: de " + pl.pendientes.join(", ") + " solo pude leer lo que falta pagar (lo ya pagado no aparece, por eso puede faltar costo). Para leer el costo real hay que compartir la planilla de detalle de cada uno como «Cualquier persona con el enlace · Lector»: ahí está la pestaña Historial. " : "Costo real del mes, leído de la pestaña Historial de cada planilla de detalle. ") + "Si una cuenta pendiente se paga y pasa a cero, acá queda el monto más alto leído en el mes." }));
                if (pl.sueldoSinAcceso && pl.sueldoSinAcceso.length) sec.appendChild(el("p", { class: "sd-nota", text: "Sueldos de " + pl.sueldoSinAcceso.join(", ") + ": todavía no se pueden dividir por sucursal. Para leerlos hay que compartir el índice de esa área (y sus archivos mensuales) como «Cualquier persona con el enlace · Lector». Mientras tanto se reparten en partes iguales." }));
                sec.appendChild(el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "Volver a leer la planilla de cero", onclick: function () { S_RELEER = true; msg("Leyendo la planilla…"); cargar().then(function () { msg("Planilla leída de cero.", "ok"); pintar(); }, function () { msg("No se pudo leer.", "bad"); }); } })]));
            }
            var sin = sedes.filter(function (s) { return !ps[s.clave]; }).map(function (s) { return s.nombre; });
            if (sin.length) sec.appendChild(el("p", { class: "sd-nota", text: "No encontré en la planilla: " + sin.join(", ") + ". Esas quedan sin costo hasta que estén en la planilla. El nombre de la sede tiene que estar escrito igual en la planilla." }));
        } else sec.appendChild(el("p", { class: "sd-nota", text: pl && pl.sinEnlace ? "Falta pegar el enlace de la planilla en Puntos de equilibrio (archivo «Punto de equilibrio»). Hasta entonces las sedes quedan sin costo." : pl && pl.vacio ? "Leí la planilla de punto de equilibrio pero no encontré los egresos por sede. Tiene que estar compartida como «Cualquier persona con el enlace · Lector»." : "Todavía no se pudo leer la planilla de punto de equilibrio." }));
        return sec;
    }

    if (PY) $("sd-eyebrow").textContent = "Calistenia Company · Paraguay · Dirección";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    msg("Cargando las sedes…");
    (window.CMFB ? CMFB.listo : Promise.resolve()).then(function () { puedeCostos = !!(window.CMFB && CMFB.sesionVigente() && (CMFB.tieneRolPais("direccion") || CMFB.tieneRolPais("administracion") || CMFB.tieneRolPais("contabilidad"))); return cargar(); }).then(function () { msg(""); pintar(); }, function (e) { msg("No se pudo cargar: " + ((e && e.message) || e), "bad"); });
})();
