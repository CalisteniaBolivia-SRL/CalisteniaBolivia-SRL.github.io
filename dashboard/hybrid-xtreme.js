/* Hybrid y Xtreme · ventas (por ahora sin ERP). Solo Dirección General. Los totales de Xperto (sin nombres de clientes)
   se cargan acá con un archivo CSV y se guardan en Firestore (hx_mensual, hx_estado): nunca en el repositorio.
   Lógica en hx-logica.js. */
(function () {
    "use strict";
    var X = window.HXLogica, $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); m.hidden = !t; }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Todavía no está habilitado (falta publicar las reglas del sistema)." : (e && e.message) || String(e); }
    /* Una sucursal en un mes: su venta y, debajo, cuánto cambió contra el mismo mes del año anterior (solo esa sucursal). */
    function celdaSuc(m, anio, s) {
        var cur = m.suc[s], pm = anio && anio.meses.filter(function (x) { return x.mes.slice(4) === m.mes.slice(4); })[0], pv = pm && pm.suc[s], c = cur && pv ? X.variacion(cur, pv) : null;
        return el("td", {}, [cur ? X.bs(cur) : "—", c == null ? null : el("small", { class: c >= 0 ? "hx-sube" : "hx-baja", text: "  " + (c >= 0 ? "▲ +" : "▼ ") + String(Math.abs(c)).replace(".", ",") + " %" })]);
    }
    function kpi(t, v, s) { return el("div", { class: "op-kpi" }, [el("span", { text: t }), el("b", { text: v }), s ? el("small", { text: s }) : null]); }
    var emp = (new URLSearchParams(location.search).get("empresa") || "").toLowerCase();
    if (emp !== "hybrid" && emp !== "xtreme") emp = "";
    var S = { filas: [], dias: [], estado: null, emp: emp, nombre: (window.CM_USUARIO && CM_USUARIO.nombre) || "" };
    var db = function () { return firebase.firestore(); };

    function pintar() {
        var v = $("hx-vista"); v.textContent = "";
        var t = $("hx-titulo"); t.textContent = S.emp ? "Ventas de " + X.EMPRESAS[S.emp] : "Ventas de Hybrid y Extreme";
        // pestañas
        var tabs = el("div", { class: "hx-tabs" }, [["", "Todas"], ["hybrid", "Hybrid"], ["xtreme", "Extreme Fitness"]].map(function (p) {
            return el("button", { type: "button", class: "op-btn" + (S.emp === p[0] ? " is-on" : ""), text: p[1], onclick: function () { S.emp = p[0]; pintar(); } });
        }));
        v.appendChild(tabs);
        var f = X.filtrar(S.filas, S.emp), tot = X.sumar(f), meses = X.porMes(f), anios = X.porAnio(f);
        if (!f.length) { v.appendChild(el("section", { class: "op-card" }, [el("p", { class: "op-muted", text: "Todavía no hay totales cargados. Cargalos abajo, con el archivo de Xperto." })])); }
        else {
            var curMes = new Date().toISOString().slice(0, 7), ci = meses.length - 1; if (meses[ci].mes === curMes && ci > 0) ci--;   // el mes en curso no se compara: está a medias
            var ult = meses[ci], ant = ci > 0 ? meses[ci - 1] : null, va = ant ? X.variacion(ult.ingresos, ant.ingresos) : null;
            v.appendChild(el("div", { class: "op-kpis" }, [
                kpi("Vendido desde " + meses[0].mes, X.bs(tot.ingresos), meses.length + " meses"),
                kpi("Último mes completo (" + X.nombreMes(ult.mes).toLowerCase() + " " + ult.mes.slice(0, 4) + ")", X.bs(ult.ingresos), va == null ? "" : (va >= 0 ? "▲ " : "▼ ") + String(Math.abs(va)).replace(".", ",") + " % contra el mes anterior"),
                kpi("Egresos registrados", X.bs(tot.egresos), "Incompleto: los gastos reales se registran en el ERP")]));
            var sd = (S.estado && S.estado.saldos) || null;
            if (sd) { var pc = Object.keys(sd).filter(function (k) { return !S.emp || X.empresaDe(k) === S.emp; }).reduce(function (a, k) { return a + sd[k]; }, 0); v.lastChild.appendChild(kpi("Por cobrar", X.bs(pc), "Saldo de ventas con deuda")); }
            var dd = S.dias.filter(function (x) { return !S.emp || x.empresa === S.emp; }), porDia = {};
            dd.forEach(function (x) { var o = porDia[x.fecha] || (porDia[x.fecha] = { fecha: x.fecha, ingresos: 0, ventas: 0 }); o.ingresos += x.ingresos; o.ventas += x.ventas || 0; });
            var dl = Object.keys(porDia).sort().reverse().slice(0, 10);
            if (dl.length) { var tD = el("table", { class: "hx-tabla" }, [el("tr", {}, [el("th", { text: "Día" }), el("th", { text: "Ventas" }), el("th", { text: "Cantidad" })])]);
                dl.forEach(function (k) { tD.appendChild(el("tr", {}, [el("td", { text: k }), el("td", { text: X.bs(porDia[k].ingresos) }), el("td", { text: String(porDia[k].ventas) })])); });
                v.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Últimos días" }), el("div", { class: "op-scroll" }, [tD])])); }
            // por año calendario: resumen y, debajo, cada año con sus meses por nombre
            var cal = X.porAnioCalendario(f), tA = el("table", { class: "hx-tabla" }, [el("tr", {}, [el("th", { text: "Año" }), el("th", { text: "Ventas" }), el("th", { text: "Cambio" }), el("th", { text: "Egresos" })])]);
            cal.forEach(function (a, i) { var ant = cal[i + 1], enCurso = a.meses.some(function (m) { return m.mes === curMes; }), parcial = a.meses.length < 12 || enCurso, antCompleto = ant && ant.meses.length === 12, c = ant && !parcial && antCompleto ? X.variacion(a.ingresos, ant.ingresos) : null;
                tA.appendChild(el("tr", {}, [el("td", { text: String(a.anio) + (enCurso ? " (en curso)" : parcial ? " (" + a.meses.length + (a.meses.length === 1 ? " mes)" : " meses)") : "") }), el("td", { text: X.bs(a.ingresos) }), el("td", { class: c == null ? "" : c >= 0 ? "hx-sube" : "hx-baja", text: c == null ? "—" : (c >= 0 ? "+" : "") + String(c).replace(".", ",") + " %" }), el("td", { text: X.bs(a.egresos) })])); });
            v.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Por año" }), el("div", { class: "op-scroll" }, [tA]), el("p", { class: "op-muted", text: "El cambio se calcula solo entre años completos." })]));
            var sucs = X.sucursales(f), max = meses.reduce(function (m, x) { return Math.max(m, x.ingresos); }, 1);
            cal.forEach(function (a, i) {
                var tM = el("table", { class: "hx-tabla" }, [el("tr", {}, [el("th", { text: "Mes" }), el("th", { text: "Ventas" }), el("th", { text: "vs " + (a.anio - 1) }), el("th", { text: "" })].concat(sucs.map(function (s) { return el("th", { text: s }); })))]);
                a.meses.forEach(function (m) {
                    tM.appendChild(el("tr", {}, [el("td", { text: m.nombre + (m.mes === curMes ? " (en curso)" : "") }), el("td", { text: X.bs(m.ingresos) }), el("td", { class: m.cambio == null ? "" : m.cambio >= 0 ? "hx-sube" : "hx-baja", text: m.cambio == null ? "—" : (m.cambio >= 0 ? "▲ " : "▼ ") + String(Math.abs(m.cambio)).replace(".", ",") + " %" }),
                        el("td", {}, [el("span", { class: "hx-barra", style: "width:" + Math.max(1, Math.round(m.ingresos / max * 120)) + "px" })])].concat(sucs.map(function (s) { return celdaSuc(m, cal[i + 1], s); }))));
                });
                var d = el("details", { class: "hx-anio" }, [el("summary", {}, [el("b", { text: String(a.anio) }), el("span", { text: " · " + X.bs(a.ingresos) })]), el("div", { class: "op-scroll" }, [tM])]);
                if (i === 0) d.open = true; v.appendChild(el("section", { class: "op-card" }, [d]));
            });
        }
        var est = S.estado;
        v.appendChild(el("p", { class: "op-muted", text: est ? "Último dato cargado: " + (est.datos_hasta || est.ultimo_mes || "—") + ". Cargado el " + String(est.fecha || "").slice(0, 16).replace("T", " ") + (est.por ? " por " + est.por : "") + "." : "Sin cargas todavía." }));
        // cargador
        var arch = el("input", { type: "file", accept: ".csv,text/csv", id: "hx-arch" }), btn = el("button", { type: "button", class: "op-btn is-fuerte", text: "Cargar totales", onclick: cargar });
        v.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Cargar totales de Xperto" }),
            el("p", { class: "op-muted", text: "Archivo CSV con las columnas mes (AAAA-MM), sucursal, ingresos y egresos. Sin nombres de clientes. Si un mes ya estaba cargado, se reemplaza. El archivo se lee en tu navegador: no se sube a ningún otro lado." }),
            arch, btn]));
    }
    function cargar() {
        var a = $("hx-arch").files[0]; if (!a) { msg("Elegí primero el archivo CSV.", "warn"); return; }
        var r = new FileReader();
        r.onload = function () {
            var d = X.leerTotales(String(r.result));
            if (d.tipo !== "mensual") { msg(d.errores[0] || "Por ahora se cargan totales por mes (columna «mes»).", "bad"); return; }
            if (d.errores.length) { msg("El archivo tiene errores: " + d.errores.slice(0, 3).join(" ") + (d.errores.length > 3 ? " (y " + (d.errores.length - 3) + " más)" : ""), "bad"); return; }
            msg("Guardando " + d.filas.length + " filas…");
            var ahora = new Date().toISOString(), lotes = [], i;
            for (i = 0; i < d.filas.length; i += 400) lotes.push(d.filas.slice(i, i + 400));
            var ultimo = d.filas.reduce(function (m, x) { return x.mes > m ? x.mes : m; }, "");
            lotes.reduce(function (p, lote) {
                return p.then(function () { var b = db().batch(); lote.forEach(function (x) { b.set(db().collection("hx_mensual").doc(x.id), { mes: x.mes, sucursal: x.sucursal, empresa: x.empresa, ingresos: x.ingresos, egresos: x.egresos, fecha: ahora, por: S.nombre }); }); return b.commit(); });
            }, Promise.resolve()).then(function () {
                return db().collection("hx_estado").doc("ultimo").set({ ultimo_mes: ultimo, fecha: ahora, por: S.nombre, filas: d.filas.length });
            }).then(function () { msg("Listo: " + d.filas.length + " filas guardadas.", "ok"); return leer(); }).then(pintar, function (e) { msg(errTxt(e), "bad"); });
        };
        r.readAsText(a, "utf-8");
    }
    function leer() {
        var desde = new Date(Date.now() - 12 * 864e5).toISOString().slice(0, 10);
        return Promise.all([db().collection("hx_mensual").get(), db().collection("hx_estado").doc("ultimo").get(), db().collection("hx_diario").where("fecha", ">=", desde).get().catch(function () { return { docs: [] }; })]).then(function (r) {
            S.dias = r[2].docs.map(function (d) { return d.data(); });
            S.filas = r[0].docs.map(function (d) { var x = d.data(); x.id = d.id; return x; }); S.estado = r[1].exists ? r[1].data() : null;
        });
    }
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    var listo = window.CMFB && CMFB.listo ? CMFB.listo : Promise.resolve();
    listo.then(function () {
        var u = window.firebase && firebase.apps.length && firebase.auth().currentUser;
        if (!u) { msg("Tu sesión del centro de mando venció: volvé a entrar.", "bad"); return; }
        if (!window.HOLD || !HOLD.esDueno(u.uid)) { location.replace("./?sin=holding"); return; }
        msg("Cargando…");
        return leer().then(function () { msg(""); }, function (e) { msg(errTxt(e), "warn"); }).then(pintar);
    });
})();
