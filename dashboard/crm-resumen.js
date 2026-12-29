/* CRM · Resumen (portada de Reportes). Solo lee, con las reglas de siempre de cada dato. Bolivia y Paraguay, cada uno con lo suyo. */
(function () {
    "use strict";
    var D = window.CRMD, L = window.CRM_RES, el = D.el, $ = D.$, TZ = D.PY ? "America/Asuncion" : "America/La_Paz", E = { p: "mes", vez: 0 }, PY = D.PY ? "&pais=paraguay" : "";
    var hoy = function () { return L.dia(new Date().toISOString(), TZ); };
    function col(n) { return firebase.firestore().collection((D.PY ? "py_" : "") + n); }
    function docs(q) { return q.get().then(function (s) { return s.docs.map(function (d) { return Object.assign({ key: d.id }, d.data()); }); }); }
    function mcp(t, a) { return window.CM.llamar(t, a).then(function (r) { if (typeof r === "string") r = JSON.parse(r); if (!r || r.estado === "error" || r.total == null) throw new Error((r && r.error) || "sin respuesta"); return r; }); }
    function total(t, a) { return mcp(t, Object.assign({ limite: 1 }, a)).then(function (r) { return Number(r.total); }); }
    function todas(t, a) { var l = []; function pag(o) { return mcp(t, Object.assign({}, a, { limite: 200, offset: o })).then(function (r) { l = l.concat(r.filas || []); return (r.filas || []).length && l.length < r.total && l.length < 5000 ? pag(l.length) : l; }); } return pag(0); }
    function num(n) { return Number(n).toLocaleString("es-BO"); }
    function dato(nombre, v, pie, mal) { return el("div", { class: "cd-dato" }, [el("span", { text: nombre }), el("b", { class: v == null ? "rs-sin" : "", text: v == null ? "Sin dato" : v }), el("small", { text: v == null ? mal || "No se pudo leer." : pie })]); }
    function tabla(titulo, quien, l, vacio) {
        return el("section", { class: "op-card" }, [el("h2", { text: titulo }), l && l.length ? el("table", { class: "rs-tabla" }, [el("thead", {}, [el("tr", {}, [quien, "Ventas", "Monto"].map(function (t) { return el("th", { scope: "col", text: t }); }))]),
            el("tbody", {}, l.map(function (x) { return el("tr", {}, [el("th", { scope: "row", text: x.nombre }), el("td", { text: num(x.ventas) }), el("td", { text: D.plata(x.monto) })]); }))]) : el("p", { class: "op-muted", text: vacio })]);
    }
    function cargar() {
        var vez = ++E.vez, h = hoy(), r = L.rango(E.p, h), ayer = L.sumar(h, -1), fin = r.hasta < ayer ? r.hasta : ayer, antes = L.sumar(r.desde, -1), X = {};
        var ads = ["direccion", "marketing", "administracion"].some(tiene);
        D.msg("Leyendo los datos…");
        function lee(k, p) { return p.then(function (v) { X[k] = v; }, function () { X[k] = null; }); }
        var hace14 = L.sumar(h, -15), desdeIns = antes < hace14 ? antes : hace14;
        return Promise.all([
            lee("ins", docs(col("ref_inscripcion").where("fecha_on", ">=", desdeIns))), ads ? lee("leads", docs(col("ads_lead").where("fecha", ">=", antes))) : null,
            lee("conf", docs(col("com_comision_conf").where("fecha_venta", ">=", antes))), lee("avisos", docs(col("auto_renov").where("fecha_fin", ">=", r.desde))), lee("tareas", docs(col("com_tarea").where("hecha", "==", false))),
            lee("activos", total("listar_clientes_activos", {})), lee("b30", total("clientes_vencidos", { dias: 30 })), lee("hoy", total("clientes_por_vencer", { dias: 0 })),
            fin < r.desde ? lee("venc", Promise.resolve([])) : lee("venc", todas("clientes_vencidos", { desde: r.desde, hasta: fin })),
            window.CRM_LOG && CRM_LOG.CONF.reclamos ? lee("recl", docs(col("crm_reclamo").where("estado", "in", ["abierto", "en_curso"]))) : null
        ]).then(function () { if (vez === E.vez) { D.msg(""); pintar(X, r, h, ads); } });
    }
    function pintar(X, r, h, ads) {
        var v = $("cd-vista"), I = L.interesados(X.ins, X.leads, r, TZ), R = L.renovacion(X.avisos, X.venc, r, h), V = L.ventas(X.conf, r, TZ), ret = L.retencion(X.activos, X.b30), erp = "El sistema de Calistenia no respondió. Tocá «Actualizar».";
        var jefe = "comercial.html?vista=jefe" + PY, pend = [["Planes que vencen hoy", X.hoy, jefe + "#panel"], ["Interesados sin tomar (14 días)", L.sinTomar(X.ins, h, TZ), "referidos-ventas.html" + (D.PY ? "?pais=paraguay" : "")], ["Tareas de ATC para hoy o vencidas", L.tareasHoy(X.tareas, h), jefe + "#tareas"]];
        if (X.recl !== undefined) pend.push(["Reclamos con el plazo vencido", X.recl && X.recl.filter(function (x) { return x.plazo && x.plazo < h; }).length, "crm-reclamos.html" + (D.PY ? "?pais=paraguay" : "")]);
        v.textContent = "";
        v.appendChild(el("p", { class: "op-muted", text: "Del " + D.fecha(r.desde) + " al " + D.fecha(r.hasta) + "." }));
        v.appendChild(el("div", { class: "cd-datos", id: "rs-datos" }, [
            dato("Interesados nuevos", I && num(I.total), ads && X.leads ? "Inscripciones y anuncios" : ads ? "Solo inscripciones: los anuncios no se pudieron leer" : "Solo inscripciones: los anuncios los ve Marketing"),
            dato("Conversión", I && I.pct != null ? I.pct + " %" : I ? "—" : null, I ? num(I.ganados) + " de " + num(I.total) + " ya compraron" : ""),
            dato("Renovación", R ? R.pct + " %" : X.avisos && X.venc ? "—" : null, R ? num(R.renovaron) + " de " + num(R.total) + " que llegaron a su última semana" : "Todavía sin vencimientos avisados en estas fechas"),
            dato("Bajas", X.venc && num(X.venc.length), "Vencieron y hoy no tienen plan", erp),
            dato("Retención", ret == null ? null : ret + " %", num(X.activos || 0) + " con plan y " + num(X.b30 || 0) + " vencidos en 30 días", erp),
            dato("Ventas de las ATC", V && num(V.total), V ? D.plata(V.monto) : "")]));
        v.appendChild(el("section", { class: "op-card rs-hoy" }, [el("h2", { text: "Pendiente de hoy" }), el("ul", { class: "rs-pend" }, pend.map(function (p) { return el("li", {}, [el("a", { href: p[2] }, [el("span", { text: p[0] }), el("b", { text: p[1] == null ? "Sin dato" : num(p[1]) })])]); }))]));
        v.appendChild(el("div", { class: "rs-dos" }, [tabla("Ventas por ATC", "ATC", V && V.atc, V ? "Sin ventas confirmadas en estas fechas." : "No se pudieron leer las ventas."), tabla("Ventas por canal", "Cómo se contactó", V && V.canal, V ? "Sin ventas confirmadas en estas fechas." : "No se pudieron leer las ventas.")]));
        v.appendChild(el("p", { class: "op-muted", text: "Las ventas de las ATC son las confirmadas para comisión: se actualizan cuando la Jefa de ATC o Administración abren Atención al Cliente." + (D.PY ? " En Paraguay, los planes salen de las ventas guardadas del ERP." : "") }));
    }
    function tiene(x) { var c = CMFB.estado.claims || {}, bo = c.tableros || []; return D.PY ? (c.tableros_py || []).indexOf(x) >= 0 || bo.indexOf("direccion") >= 0 : bo.indexOf(x) >= 0; }
    function tabs() {
        var t = $("rs-tabs"); t.textContent = "";
        [["mes", "Este mes"], ["anterior", "Mes pasado"], ["semana", "Últimos 7 días"]].forEach(function (x) { t.appendChild(el("button", { type: "button", class: E.p === x[0] ? "is-on" : "", "aria-pressed": String(E.p === x[0]), text: x[1], onclick: function () { E.p = x[0]; tabs(); cargar(); } })); });
    }
    $("rs-act").addEventListener("click", function () { if (window.CM && CM.borrarMemoria) CM.borrarMemoria(); cargar(); });
    CMFB.listo.then(function () { if (!CMFB.sesionVigente()) { D.msg("Tu sesión venció. Volvé a entrar al centro de mando.", "bad"); return; } tabs(); return cargar(); }).catch(function (e) { D.msg("No se pudo abrir el resumen: " + ((e && e.message) || e), "bad"); });
})();
