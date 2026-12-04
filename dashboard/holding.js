/* =====================================================================================================
   Capital Corp · Vista general (holding). Solo Dirección General (HOLD.DUENOS).
   Cada empresa del grupo en su moneda y el total del grupo en dólares:
   - Calistenia Bolivia: ventas del sistema de Calistenia (MCP, con la sesión de quien mira) + snacks y alquileres
     del ERP (snk_bo, que guarda el servidor).
   - Calistenia Paraguay: todas las ventas del ERP (snk_py, que guarda el servidor).
   - Empresas solo con ERP (S&P): cobros de caja leídos en vivo del ERP.
   Nada se guarda en el navegador ni en el repositorio; el tipo de cambio va en hold_cfg/general.
   ===================================================================================================== */
(function () {
    "use strict";
    var H = window.HOLD, $ = function (id) { return document.getElementById(id); };
    var CFGF = window.CM_FIREBASE_CONFIG || {};
    var SYNC = window.CM_SNACKS_SYNC || ("https://southamerica-east1-" + (CFGF.projectId || "centro-de-comando-a57cf") + ".cloudfunctions.net/snacksSync");
    var S = { cambio: Object.assign({}, H.CAMBIO), filas: [], leido: null, cargando: false };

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
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); m.hidden = !t; }
    function db() { return firebase.firestore(); }
    function mesesDe(hoy) { return [hoy.slice(0, 7), H.mesAnterior(hoy.slice(0, 7))]; }
    function docsMes(col, hoy) { return Promise.all(mesesDe(hoy).map(function (m) { return db().collection(col).doc(m).get().then(function (d) { return d.exists ? d.data() : null; }); })); }
    function sync(pais) { return Promise.race([fetch(SYNC + "?pais=" + pais, { method: "POST" }).catch(function () {}), new Promise(function (r) { setTimeout(r, 20000); })]); }
    function conTiempo(p, ms) { return Promise.race([p, new Promise(function (_, no) { setTimeout(function () { no(new Error("tiempo")); }, ms); })]); }
    function abiertas(col) { return db().collection(col).where("estado", "==", "abierta").get().then(function (q) { return q.size; }, function () { return null; }); }

    /* ---------- lectura por empresa: { r (resumen) | null, aviso, alertas } ---------- */
    var LEER = {
        calistenia_bo: function (e, hoy) {
            var p = H.periodos(hoy);
            var ventas = !window.CM || !CM.conSesion || !CM.conSesion() ? Promise.reject(new Error("sin_sesion"))
                : conTiempo(CM.llamar("reporte_ventas", { desde: p.antIni, hasta: hoy, agrupar_por: "dia" }), 60000).then(function (r) { if (typeof r === "string") r = JSON.parse(r); return r && r.result && !r.filas ? r.result : r; });
            var snacks = sync("bolivia").then(function () { return docsMes("snk_bo", hoy); }).then(function (docs) {
                var m = {}; docs.forEach(function (d) { var vs = (d && d.ventas) || {}; Object.keys(vs).forEach(function (k) { var v = vs[k]; if (!v || v.a) return; var f = String(v.f || "").slice(0, 10), x = m[f] || (m[f] = { snacks: 0, alquileres: 0 });
                    String(v.it || "").split(";").filter(Boolean).forEach(function (l) { var q = l.split(","), mk = Number(q[3]) || 0; if (mk === 2) return; x[mk === 1 ? "alquileres" : "snacks"] += (Number(q[1]) || 0) * (Number(q[2]) || 0); }); }); });
                return m; }, function () { return {}; });
            return Promise.all([ventas.then(null, function (er) { return { error: er }; }), snacks, abiertas("auto_alerta")]).then(function (a) {
                if (a[0] && a[0].error) return { r: null, alertas: a[2], aviso: a[0].error.message === "sin_sesion" ? "Falta conectar Calistenia en este navegador: entrá una vez a Calistenia Company › Bolivia desde el portal." : "Calistenia no respondió. Se reintenta en la próxima actualización." };
                return { r: H.resumen(H.porDiaBo(a[0], a[1]), hoy), alertas: a[2] };
            });
        },
        erp_py: function (e, hoy) {
            return Promise.all([sync("paraguay").then(function () { return docsMes("snk_py", hoy); }), abiertas("py_auto_alerta")]).then(function (a) {
                var docs = a[0].filter(Boolean);
                if (!docs.length) return { r: null, alertas: a[1], aviso: "Todavía no hay ventas guardadas de este mes." };
                return { r: H.resumen(H.porDiaPy(docs), hoy), alertas: a[1] };
            });
        },
        erp: function (e, hoy) {
            if (!window.ERP || !ERP.pedir) return Promise.resolve({ r: null, aviso: "No se pudo abrir el ERP." });
            var p = H.periodos(hoy);
            return conTiempo(ERP.pedir({ service: "caja", component: "caja", type: "getAllMovimientosCajasByEmpresa", key_empresa: e.key_erp, fecha_inicio: p.antIni, fecha_fin: hoy }, 90000), 95000)
                .then(function (m) { var d = m && m.data, l = !d ? [] : Array.isArray(d) ? d : Object.keys(d).map(function (k) { return d[k]; }); return l; })
                .then(function (movs) {
                    var r = H.resumen(H.porDiaErp(movs), hoy);
                    return { r: r, aviso: !movs.length ? "Sin movimientos de caja en el ERP este mes ni el anterior." : null };
                }, function () { return { r: null, aviso: "El ERP no respondió. Se reintenta en la próxima actualización." }; });
        }
    };

    function cargar() {
        if (S.cargando) return; S.cargando = true;
        msg(S.leido ? "" : "Leyendo las empresas del grupo…");
        Promise.all(H.EMPRESAS.map(function (e) {
            var hoy = H.hoyEn(e.tz);
            return Promise.resolve().then(function () { return LEER[e.fuente](e, hoy); }).then(function (x) { return Object.assign({ empresa: e, hoy: hoy }, x); }, function () { return { empresa: e, hoy: hoy, r: null, aviso: "No se pudo leer." }; });
        })).then(function (filas) { S.filas = filas; S.leido = new Date(); msg(""); pintar(); }).catch(function () { msg("No se pudo armar la vista. Se reintenta en 3 minutos.", "bad"); }).then(function () { S.cargando = false; }, function () { S.cargando = false; });
    }

    /* ---------- pantalla ---------- */
    function kpi(t, v, sub, tono) { return el("div", { class: "op-kpi" + (tono ? " is-" + tono : "") }, [el("span", { text: t }), el("b", { text: v }), sub ? el("small", { text: sub }) : null]); }
    function variacion(v) { return v == null ? "—" : (v > 0 ? "+" : "") + v + " %"; }
    function tono(v) { return v == null ? "" : v >= 0 ? "ok" : v <= -10 ? "bad" : "warn"; }
    function pintar() {
        var v = $("ho-vista"); v.textContent = "";
        var t = H.consolidar(S.filas, S.cambio);
        var grupo = el("section", { class: "op-card is-rojo" }, [el("h2", { text: "Grupo · en dólares" }),
            el("p", { class: "op-muted", text: t.empresas + " de " + S.filas.length + " empresas con datos · USD 1 = Bs " + String(S.cambio.BOB).replace(".", ",") + " = Gs " + H.plata(S.cambio.PYG, "PYG").replace("Gs ", "") })]);
        grupo.appendChild(el("div", { class: "op-kpis" }, [
            kpi("Hoy", H.plata(t.hoy, "USD"), "lo vendido hoy en todas las empresas"),
            kpi("Mes a la fecha", H.plata(t.mes, "USD"), "del 1 a hoy"),
            kpi("Contra el mes pasado", variacion(t.variacion), "mismo tramo: " + H.plata(t.ant, "USD"), tono(t.variacion)),
            kpi("Proyección del mes", H.plata(t.proyeccion, "USD"), "al ritmo de los días cerrados")]));
        v.appendChild(grupo);

        var sec = el("section", { class: "op-card" }, [el("h2", { text: "Empresas" }), el("p", { class: "op-muted", text: "Cada una en su moneda. «Contra el mes pasado» compara del 1 a hoy con el mismo tramo del mes anterior." })]);
        var tb = el("tbody");
        S.filas.forEach(function (f) {
            var e = f.empresa, r = f.r, mo = e.moneda;
            var nombre = el("td", {}, [el("b", { text: e.nombre }), el("br"), el("span", { class: "op-muted", text: e.rubro })]);
            if (f.alertas) nombre.appendChild(el("div", {}, [el("a", { class: "op-chip is-bad", href: "automatizaciones.html" + (e.id === "calistenia_py" ? "?pais=paraguay" : ""), text: f.alertas + (f.alertas === 1 ? " alerta abierta" : " alertas abiertas") })]));
            if (!r) { tb.appendChild(el("tr", {}, [nombre, el("td", { colspan: "6", class: "op-muted", text: f.aviso || "Sin datos." }), el("td", {}, [e.href ? el("a", { class: "op-btn", href: e.href, text: "Entrar" }) : null])])); return; }
            tb.appendChild(el("tr", {}, [nombre,
                el("td", { text: H.plata(r.hoy, mo) }), el("td", { text: H.plata(r.mes, mo) }), el("td", { text: H.plata(r.ant, mo) }),
                el("td", {}, [el("span", { class: "op-chip is-" + (tono(r.variacion) || "warn"), text: variacion(r.variacion) })]),
                el("td", { text: H.plata(r.proyeccion, mo) }), el("td", { text: (f.peso || 0) + " %" }),
                el("td", {}, [e.href ? el("a", { class: "op-btn", href: e.href, text: "Entrar" }) : null])]));
            if (f.aviso) tb.appendChild(el("tr", {}, [el("td", { colspan: "8", class: "op-muted", text: e.nombre + ": " + f.aviso })]));
        });
        sec.appendChild(el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, ["Empresa", "Hoy", "Mes a la fecha", "Mismo tramo mes pasado", "Variación", "Proyección", "Peso en el grupo", ""].map(function (x) { return el("th", { text: x }); }))]), tb])]));
        v.appendChild(sec);

        /* Tipo de cambio: lo fija Dirección y queda guardado. */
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
    }
    var listo = window.CMFB && CMFB.listo ? CMFB.listo : Promise.resolve();
    listo.then(function () {
        var u = window.firebase && firebase.apps.length && firebase.auth().currentUser;
        if (!u) { msg("Tu sesión del centro de mando venció: volvé a entrar.", "bad"); return; }
        if (!H.esDueno(u.uid)) { location.replace("./?sin=holding"); return; }
        arrancar();
    });
})();
