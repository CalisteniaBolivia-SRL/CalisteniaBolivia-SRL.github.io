/* Hybrid y Xtreme · ventas (Dirección General). Cada empresa va en su propio bloque: Hybrid y Xtreme nunca se suman.
   Cada bloque muestra su pulso (último mes cerrado, cambios contra el mes anterior, el mismo mes del año pasado y el año
   en curso), los últimos 12 meses y las sucursales del último mes. Lo que no hay se muestra como «sin datos», con lo que falta.
   Los totales salen de Xperto (CSV, sin nombres de clientes) y se guardan en Firestore (hx_mensual, hx_estado): nunca en el repositorio.
   Lógica de totales en hx-logica.js; modelo de franquicia de Hybrid en hybrid-logica.js (window.HYB). */
(function () {
    "use strict";
    var X = window.HXLogica, H = window.HYB, $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); m.hidden = !t; }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Todavía no está habilitado (falta publicar las reglas del sistema)." : (e && e.message) || String(e); }
    function kpi(t, v, s, tono) { return el("div", { class: "op-kpi" }, [el("span", { text: t }), el("b", { class: tono || "", text: v }), s ? el("small", { text: s }) : null]); }
    function pct(v) { return v == null ? "—" : (v >= 0 ? "▲ +" : "▼ ") + String(Math.abs(v)).replace(".", ",") + " %"; }
    function tonoDe(v) { return v == null ? "" : v >= 0 ? "hx-sube" : "hx-baja"; }
    /* Mes «AAAA-MM» corrido n meses. */
    function desplazar(mes, n) { var y = +mes.slice(0, 4), m = +mes.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + "-" + String(m + 1).padStart(2, "0"); }
    function mesCorto(mes) { return X.nombreMes(mes).slice(0, 3) + " " + mes.slice(2, 4); }
    var emp = (new URLSearchParams(location.search).get("empresa") || "").toLowerCase();
    if (emp !== "hybrid" && emp !== "xtreme") emp = "";
    var S = { filas: [], dias: [], estado: null, modelo: null, modeloErr: false, cur: "", emp: emp, nombre: (window.CM_USUARIO && CM_USUARIO.nombre) || "" };
    var db = function () { return firebase.firestore(); };

    /* Franquicia de Hybrid (modelo de Dirección, no son ventas de Xperto). */
    function franquicia() {
        var box = el("div", { class: "hx-fran" }, [el("h3", { text: "Franquicia y equipos (modelo, no ventas)" })]);
        if (S.modeloErr) { box.appendChild(el("p", { class: "op-muted", text: "No se pudo leer el modelo de franquicia (revisar permisos)." })); return box; }
        if (!S.modelo || !H || H.vacio(S.modelo)) { box.appendChild(el("p", { class: "op-muted", text: "Todavía no cargado: completá el modelo en «Franquicia y equipos»." })); return box; }
        var m = S.modelo, p = H.paquete(m), s = H.sede(m);
        box.appendChild(el("div", { class: "op-kpis" }, [
            kpi("Sedes franquiciadas hoy", String(m.sedes_hoy || 0), "Sedes propias: " + (m.propias_hoy || 0)),
            kpi("Paquete de equipos por sede", p.venta > 0 ? H.plata(p.venta, m.moneda) : "Sin cargar", p.venta > 0 ? "Lo que paga el franquiciado" : "Falta cargar equipos y precios"),
            kpi("Ingreso mensual por sede", s.ingresos > 0 ? H.plata(s.ingresos, m.moneda) : "Sin cargar", s.ingresos > 0 ? "Cuotas y otros ingresos" : "Falta cargar socios y cuota")
        ]));
        return box;
    }

    /* Un bloque por empresa: pulso, últimos 12 meses, sucursales del último mes y el detalle por año. */
    function bloque(e) {
        var nombre = X.EMPRESAS[e], f = X.filtrar(S.filas, e), caja = el("section", { class: "op-card hx-bloque" });
        var meses = X.porMes(f), cerrados = meses.filter(function (m) { return m.mes !== S.cur; });
        var ultimo = meses.length ? meses[meses.length - 1].mes : "";
        caja.appendChild(el("div", { class: "hx-cab" }, [
            el("h2", { text: nombre }),
            el("span", { class: "hx-chip", text: f.length ? "Último dato: " + mesCorto(ultimo) : "Sin datos todavía" })
        ]));
        if (e === "hybrid") caja.appendChild(franquicia());
        if (!f.length) {
            caja.appendChild(el("p", { class: "op-muted", text: "Todavía no hay totales de " + nombre + ". Cargalos abajo con el archivo de Xperto: la columna sucursal tiene que traer las sucursales de " + nombre + "." }));
            return caja;
        }
        var ult = cerrados.length ? cerrados[cerrados.length - 1] : null;
        if (!ult) { caja.appendChild(el("p", { class: "op-muted", text: "Todavía no hay ningún mes cerrado para comparar (el mes en curso está a medias)." })); return caja; }
        var porMes = {}; meses.forEach(function (m) { porMes[m.mes] = m; });
        var ant = porMes[desplazar(ult.mes, -1)], pas = porMes[desplazar(ult.mes, -12)];
        var vMes = ant ? X.variacion(ult.ingresos, ant.ingresos) : null, vAnio = pas ? X.variacion(ult.ingresos, pas.ingresos) : null;
        var y = ult.mes.slice(0, 4), ytd = 0, ytdPas = 0, nYtd = 0, nPas = 0;
        cerrados.forEach(function (m) {
            if (m.mes.slice(0, 4) !== y || m.mes > ult.mes) return;
            ytd += m.ingresos; nYtd++;
            var p = porMes[desplazar(m.mes, -12)]; if (p) { ytdPas += p.ingresos; nPas++; }
        });
        var vYtd = nYtd && nPas === nYtd ? X.variacion(ytd, ytdPas) : null;
        caja.appendChild(el("div", { class: "op-kpis" }, [
            kpi("Último mes cerrado", X.bs(ult.ingresos), X.nombreMes(ult.mes) + " " + y),
            kpi("Contra el mes anterior", pct(vMes), ant ? "Mes anterior: " + X.bs(ant.ingresos) : "Falta el mes anterior", tonoDe(vMes)),
            kpi("Contra el mismo mes del año pasado", pct(vAnio), pas ? "Entonces: " + X.bs(pas.ingresos) : "Falta el año pasado", tonoDe(vAnio)),
            kpi("Año " + y + " hasta " + X.nombreMes(ult.mes).toLowerCase(), X.bs(ytd), vYtd == null ? "Sin comparación completa con el año pasado" : pct(vYtd) + " contra el mismo tramo del año pasado", tonoDe(vYtd))
        ]));
        /* Últimos 12 meses cerrados, en columnas. */
        var ult12 = cerrados.slice(-12), max = ult12.reduce(function (a, m) { return Math.max(a, m.ingresos); }, 1);
        caja.appendChild(el("h3", { text: "Últimos " + ult12.length + " meses cerrados" }));
        caja.appendChild(el("div", { class: "op-scroll" }, [el("div", { class: "hx-cols" }, ult12.map(function (m) {
            var h = Math.max(3, Math.round(m.ingresos / max * 160));
            return el("div", { class: "hx-col", title: X.nombreMes(m.mes) + " " + m.mes.slice(0, 4) + ": " + X.bs(m.ingresos) }, [
                el("small", { text: X.bs(m.ingresos).replace("Bs ", "") }), el("i", { style: "height:" + h + "px" }), el("span", { text: mesCorto(m.mes) })]);
        }))]));
        /* Sucursales del último mes cerrado, con su parte. */
        var sucs = Object.keys(ult.suc).map(function (k) { return { n: k, v: ult.suc[k] }; }).sort(function (a, b) { return b.v - a.v; });
        caja.appendChild(el("h3", { text: "Sucursales en " + X.nombreMes(ult.mes).toLowerCase() }));
        caja.appendChild(el("div", {}, sucs.map(function (r) {
            var parte = ult.ingresos > 0 ? Math.round(r.v / ult.ingresos * 1000) / 10 : 0;
            return el("div", { class: "hx-suc" }, [
                el("div", { class: "hx-suc-cab" }, [el("b", { text: r.n }), el("span", { text: X.bs(r.v) + " · " + String(parte).replace(".", ",") + " %" })]),
                el("div", { class: "hx-suc-track" }, [el("i", { style: "width:" + parte + "%" })])]);
        })));
        var eg = X.sumar(f).egresos;
        caja.appendChild(el("p", { class: "op-muted", text: "Egresos registrados: " + X.bs(eg) + ". Incompleto: los gastos reales se registran en el ERP." }));
        /* Detalle por año (años calendario, con cada mes). */
        var cal = X.porAnioCalendario(f), tA = el("table", { class: "hx-tabla" }, [el("tr", {}, [el("th", { text: "Año" }), el("th", { text: "Ventas" }), el("th", { text: "Cambio" }), el("th", { text: "Egresos" })])]);
        cal.forEach(function (a, i) {
            var anterior = cal[i + 1], enCurso = a.meses.some(function (m) { return m.mes === S.cur; }), parcial = a.meses.length < 12 || enCurso;
            var c = anterior && !parcial && anterior.meses.length === 12 ? X.variacion(a.ingresos, anterior.ingresos) : null;
            tA.appendChild(el("tr", {}, [el("td", { text: String(a.anio) + (enCurso ? " (en curso)" : parcial ? " (" + a.meses.length + " meses)" : "") }), el("td", { text: X.bs(a.ingresos) }), el("td", { class: tonoDe(c), text: c == null ? "—" : (c >= 0 ? "+" : "") + String(c).replace(".", ",") + " %" }), el("td", { text: X.bs(a.egresos) })]));
        });
        caja.appendChild(el("details", { class: "hx-anio" }, [el("summary", {}, [el("b", { text: "Ver todos los años" })]), el("div", { class: "op-scroll" }, [tA]), el("p", { class: "op-muted", text: "El cambio se calcula solo entre años completos." })]));
        return caja;
    }

    function pintar() {
        S.cur = new Date().toISOString().slice(0, 7);
        var v = $("hx-vista"); v.textContent = "";
        $("hx-titulo").textContent = S.emp ? "Ventas de " + X.EMPRESAS[S.emp] : "Ventas de Hybrid y Xtreme";
        v.appendChild(el("div", { class: "hx-bloques" }, (S.emp ? [S.emp] : ["hybrid", "xtreme"]).map(bloque)));
        var est = S.estado;
        v.appendChild(el("p", { class: "op-muted", text: est ? "Último dato cargado: " + (est.datos_hasta || est.ultimo_mes || "—") + ". Cargado el " + String(est.fecha || "").slice(0, 16).replace("T", " ") + (est.por ? " por " + est.por : "") + "." : "Sin cargas todavía." }));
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
        return Promise.all([
            db().collection("hx_mensual").get(),
            db().collection("hx_estado").doc("ultimo").get(),
            db().collection("hx_diario").where("fecha", ">=", desde).get().catch(function () { return { docs: [] }; }),
            db().collection("hy_modelo").doc("franquicia").get().catch(function () { return null; })
        ]).then(function (r) {
            S.dias = r[2].docs.map(function (d) { return d.data(); });
            S.filas = r[0].docs.map(function (d) { var x = d.data(); x.id = d.id; return x; }); S.estado = r[1].exists ? r[1].data() : null;
            S.modeloErr = !r[3]; S.modelo = r[3] && r[3].exists && H ? H.modelo(r[3].data()) : null;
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
