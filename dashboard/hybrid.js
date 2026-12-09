/* =====================================================================================================
   Hybrid · franquicia y venta de equipos · pantalla. Solo Dirección General (igual que las otras empresas
   del grupo). Todo en dólares. Los números se escriben acá y quedan guardados en hy_modelo/franquicia.
   Lógica en hybrid-logica.js.
   ===================================================================================================== */
(function () {
    "use strict";
    var H = window.HYB, $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); m.hidden = !t; }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Todavía no está habilitado para guardar (falta publicar las reglas del sistema). Podés usarlo igual: los números se pierden al cerrar." : (e && e.message) || String(e); }
    var usd = H.usd;
    function pct(n) { return String(Math.round(n * 10) / 10).replace(".", ",") + " %"; }
    function nombreMes(m) { return ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"][+m.slice(5, 7) - 1] + " " + m.slice(0, 4); }
    function kpi(t, v, s, tono) { return el("div", { class: "op-kpi" + (tono ? " is-" + tono : "") }, [el("span", { text: t }), el("b", { text: v }), s ? el("small", { text: s }) : null]); }
    function parte(n, titulo, sub) { return el("div", { class: "fr-parte" }, [el("span", { text: String(n) }), el("div", {}, [el("h2", { text: titulo }), el("p", { class: "op-muted", text: sub })])]); }
    function doc() { return firebase.firestore().collection("hy_modelo").doc("franquicia"); }

    var M = { modelo: H.modelo(), nombre: "", guardado: false, real: { estado: "cargando", datos: null, tc: null, tcOrigen: "", desde: "", hasta: "", aviso: "" } }, guardarT = null, puedeGuardar = true;
    function local(n) { return "Bs " + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    function mesAnt(m) { var y = +m.slice(0, 4), mm = +m.slice(5, 7) - 1; if (mm < 1) { mm = 12; y--; } return y + "-" + String(mm).padStart(2, "0"); }
    function finMes(m) { return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10); }
    function resp(r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } r = r || {}; return r.result && !r.filas ? r.result : r; }
    /* Números reales: lo cobrado por sede en los últimos 3 meses cerrados (ERP de Calistenia Bolivia, porque Hybrid todavía
       no tiene ventas cargadas en el suyo) y el tipo de cambio del día que guarda el centro de mando. */
    function cargarReales() {
        var X = M.real, h = hoy(), fin = mesAnt(h.slice(0, 7)), ini = mesAnt(mesAnt(fin)), fs = firebase.firestore();
        X.desde = ini; X.hasta = fin;
        var cambio = { modo: "ref", tc: {} }, meses = [h.slice(0, 7), fin];
        var tc = Promise.all([fs.collection("hold_cfg").doc("general").get().then(function (d) { var x = d.exists ? d.data() : {}; if (x.cambio) Object.assign(cambio, x.cambio); if (x.modo) cambio.modo = x.modo; }, function () {}),
            Promise.all(meses.map(function (m) { return fs.collection("hold_tc").doc(m).get().then(function (d) { return d.exists ? Object.assign({ mes: m }, d.data()) : null; }, function () { return null; }); }))
                .then(function (ds) { if (HOLD.unirTc) cambio.tc = HOLD.unirTc(ds); })]).then(function () {
            var t = HOLD.tasaDia ? HOLD.tasaDia("BOB", h, cambio) : null;
            if (t && t.v > 0) { X.tc = t.v; X.tcOrigen = t.origen === "banco" ? "Banco Central, " + String(t.fecha).slice(8, 10) + "/" + String(t.fecha).slice(5, 7) : "cargado por Dirección"; }
        }, function () {});
        var ventas = (window.CM && CM.llamar ? CM.llamar("reporte_ventas", { desde: ini + "-01", hasta: finMes(fin), agrupar_por: "sucursal" }).then(resp) : Promise.reject())
            .then(function (r) { return r.filas || []; }, function () { X.aviso = "No se pudieron leer las ventas por sede del ERP. Volvé a entrar al centro de mando y abrí de nuevo."; return null; });
        return Promise.all([tc, ventas]).then(function (a) {
            X.filas = a[1]; X.estado = a[1] ? "listo" : "error";
            if (!M.modelo.tc && X.tc) M.modelo.tc = Math.round(X.tc * 100) / 100;
            X.datos = a[1] ? H.reales(a[1], 3, M.modelo.tc) : null;
            if (X.datos && X.datos.promedio && !M.guardado) M.modelo.ingresos = X.datos.promedio;   // sin nada guardado, arranca con el promedio real
        });
    }
    function guardar() {
        clearTimeout(guardarT); if (!puedeGuardar) return;
        guardarT = setTimeout(function () {
            doc().set(Object.assign({}, M.modelo, { fecha_mod: new Date().toISOString(), por: M.nombre })).then(function () { msg("Guardado.", "ok"); },
                function (e) { if (e && e.code === "permission-denied") puedeGuardar = false; msg(errTxt(e), "warn"); });
        }, 700);
    }
    function campo(rot, k, paso, ayuda) {
        var i = el("input", { type: "number", min: "0", step: paso || "1", inputmode: "decimal" }); i.value = M.modelo[k];
        i.oninput = function () { var v = Number(i.value); M.modelo[k] = isFinite(v) && v >= 0 ? v : 0; if (k === "recambio_anios") M.modelo[k] = Math.max(1, Math.round(M.modelo[k])); calc(); guardar(); };
        return el("label", { class: "op-campo" }, [rot, i, ayuda ? el("small", { class: "op-muted", text: ayuda }) : null]);
    }

    var R = {};   // lugares donde se vuelcan los resultados
    function calc() {
        var m = M.modelo, p = H.paquete(m), s = H.porSede(m, 10), y = H.proyeccion(m, 10), T = y.total;
        // 1. paquete
        R.paqKpis.textContent = "";
        [kpi("Paga el franquiciado", usd(p.venta), "por el paquete de una sede"), kpi("Nos cuesta", usd(p.costo), "compra al proveedor, flete e instalación"),
            kpi("Nos queda", usd(p.ganancia), "margen " + pct(p.margen), "ok"), kpi("Con cada recambio", usd(p.ganancia * m.recambio_pct / 100), "cada " + m.recambio_anios + " años, por sede")].forEach(function (k) { R.paqKpis.appendChild(k); });
        Array.prototype.forEach.call(R.cuerpo.children, function (tr, i) { var it = p.items[tr._i != null ? i : i]; if (it && tr._tot) { tr._tot.textContent = usd(it.venta); tr._gan.textContent = usd(it.ganancia) + " · " + pct(it.margen); } });
        // 2. por sede
        R.sede.textContent = "";
        [kpi("Cuota de entrada", usd(s.cuota), "una vez"), kpi("Regalías en 10 años", usd(s.regalia), pct(m.regalia) + " de lo que vende la sede"),
            kpi("Ganancia por equipos en 10 años", usd(s.gananciaEquipos), "paquete inicial" + (s.recambios ? " + " + s.recambios + (s.recambios === 1 ? " recambio" : " recambios") : "") + " · le vendemos " + usd(s.ventaEquipos)),
            kpi("Una sede nos deja en 10 años", usd(s.total), pct(s.parteEquipos) + " viene de los equipos", "ok"),
            kpi("Fondo de marketing en 10 años", usd(s.marketing), "entra y se gasta en publicidad: no es ganancia")].forEach(function (k) { R.sede.appendChild(k); });
        // 3. proyección
        R.proy.textContent = "";
        [kpi("Sedes en el año 10", String(y.sedes), "todas operadas por franquiciados"), kpi("Venta de equipos en 10 años", usd(T.ventaEquipos), usd(T.equiposNuevos) + " por aperturas + " + usd(T.recambio) + " por recambio"),
            kpi("Regalías y cuotas en 10 años", usd(T.regalia + T.cuotas), usd(T.regalia) + " regalías + " + usd(T.cuotas) + " cuotas"),
            kpi("Resultado de la central en 10 años", usd(T.resultado), "margen " + pct(T.margen) + " · antes de intereses e impuestos", T.resultado >= 0 ? "ok" : "bad"),
            kpi("De cada USD 100 que entran", "USD " + Math.round(T.parteEquipos), "vienen de vender equipos")].forEach(function (k) { R.proy.appendChild(k); });
        var filas = [["Aperturas del año", "aperturas", 0], ["Sedes al cierre", "sedes", 0], ["Sedes que renuevan equipos", "renuevan", 0], ["Lo que vende la red", "ventasRed", 1], ["Cuotas de entrada", "cuotas", 1], ["Regalías", "regalia", 1],
            ["Venta de equipos: aperturas", "equiposNuevos", 1], ["Venta de equipos: recambio", "recambio", 1], ["INGRESOS DE LA CENTRAL", "ingresos", 2], ["Ganancia por equipos", "gananciaEquipos", 1], ["Costos de la central", "costos", -1],
            ["RESULTADO DEL AÑO", "resultado", 2], ["Resultado acumulado", "acumulado", 1], ["Fondo de marketing (se gasta en publicidad)", "marketing", 1]];
        R.tabla.textContent = "";
        R.tabla.appendChild(el("thead", {}, [el("tr", {}, [el("th", { text: "" })].concat(y.anios.map(function (a) { return el("th", { text: "Año " + a.anio }); })).concat([el("th", { text: "10 años" })]))]));
        R.tabla.appendChild(el("tbody", {}, filas.map(function (f) {
            var fm = function (v) { return f[2] === 0 ? String(v) : (f[2] === -1 ? "−" : "") + usd(v).replace("USD ", ""); };
            return el("tr", { class: f[2] === 2 ? "hy-fuerte" : "" }, [el("td", { text: f[0] })].concat(y.anios.map(function (a) { return el("td", { text: fm(a[f[1]]) }); }))
                .concat([el("td", { text: f[1] === "sedes" ? String(y.sedes) : f[1] === "acumulado" ? fm(T.resultado) : T[f[1]] != null ? fm(T[f[1]]) : f[1] === "aperturas" ? String(y.sedes - m.sedes_hoy) : "" })]));
        })));
    }

    function filaEquipo(e) {
        var mk = function (k, tipo, extra) { var i = el("input", Object.assign({ type: tipo }, extra || {})); i.value = e[k]; i.oninput = function () { e[k] = tipo === "number" ? Math.max(0, Number(i.value) || 0) : i.value; calc(); guardar(); }; return i; };
        var tot = el("td", {}), gan = el("td", {});
        var tr = el("tr", {}, [el("td", {}, [mk("nombre", "text", { maxlength: "80", class: "hy-nombre", "aria-label": "Equipo" })]), el("td", {}, [mk("cantidad", "number", { min: "0", step: "1", "aria-label": "Cantidad" })]),
            el("td", {}, [mk("costo", "number", { min: "0", step: "10", "aria-label": "Costo por unidad" })]), el("td", {}, [mk("precio", "number", { min: "0", step: "10", "aria-label": "Precio por unidad al franquiciado" })]), tot, gan,
            el("td", {}, [el("button", { type: "button", class: "op-btn hy-x", title: "Quitar", "aria-label": "Quitar " + e.nombre, text: "×", onclick: function () { M.modelo.equipos.splice(M.modelo.equipos.indexOf(e), 1); pintar(); guardar(); } })])]);
        tr._tot = tot; tr._gan = gan; return tr;
    }

    function pintar() {
        var v = $("hy-vista"), m = M.modelo, ref = H.REFERENCIA; v.textContent = "";
        v.appendChild(el("section", { class: "op-card is-rojo" }, [el("h2", { text: "La idea: ganar como central, sin operar el gimnasio" }),
            el("p", { text: "El franquiciado dirige la sede. La central cobra la cuota de entrada, las regalías y el fondo de marketing, y además le vende los equipos, que se renuevan cada tantos años." })]));
        var X = M.real, D = X.datos, caja = el("section", { class: "op-card" }, [el("h2", { text: "Tus números reales" })]);
        if (X.estado === "cargando") caja.appendChild(el("p", { class: "op-muted", text: "Leyendo las ventas por sede del ERP…" }));
        else if (!D || !D.n) caja.appendChild(el("p", { class: "op-msg is-warn", text: X.aviso || "El ERP no devolvió ventas por sede. Cargá los ingresos a mano en la parte 2." }));
        else {
            var tcI = el("input", { type: "number", min: "0", step: "0.01", inputmode: "decimal" }); tcI.value = m.tc || "";
            tcI.onchange = function () { var t = Number(tcI.value); m.tc = t > 0 ? t : 0; X.datos = H.reales(X.filas, 3, m.tc); guardar(); pintar(); };
            caja.appendChild(el("p", { class: "op-muted", text: "Lo cobrado por sede en el ERP de Calistenia Bolivia, promedio mensual de " + nombreMes(X.desde) + " a " + nombreMes(X.hasta) + ". Hybrid todavía no tiene ventas ni compras cargadas en su ERP: por eso se usa lo que hoy vende una sede nuestra." }));
            caja.appendChild(el("div", { class: "op-kpis" }, [kpi("Sede promedio por mes", D.promedio != null ? usd(D.promedio) : local(D.promedioLocal), local(D.promedioLocal) + " · " + D.n + " sedes"),
                kpi("La que más vende", D.mejor.usd != null ? usd(D.mejor.usd) : local(D.mejor.local), D.mejor.nombre + " · " + local(D.mejor.local)),
                kpi("La que menos vende", D.peor.usd != null ? usd(D.peor.usd) : local(D.peor.local), D.peor.nombre + " · " + local(D.peor.local)),
                kpi("Todas las sedes por mes", D.totalUsd != null ? usd(D.totalUsd) : local(D.totalLocal), local(D.totalLocal))]));
            caja.appendChild(el("div", { class: "op-grid" }, [el("label", { class: "op-campo" }, ["Tipo de cambio (Bs por USD)", tcI, el("small", { class: "op-muted", text: X.tc ? "El del centro de mando hoy: " + String(Math.round(X.tc * 100) / 100).replace(".", ",") + " (" + X.tcOrigen + ")." : "Escribilo para pasar los bolivianos a dólares." })])]));
            var usar = function (v, t) { return el("button", { type: "button", class: "op-btn", text: t, onclick: function () { m.ingresos = v; guardar(); pintar(); msg("Listo: la sede del modelo ahora vende " + usd(v) + " por mes.", "ok"); } }); };
            if (D.promedio != null) caja.appendChild(el("div", { class: "op-acc" }, [usar(D.promedio, "Usar la sede promedio"), usar(D.mejor.usd, "Usar la que más vende"), usar(D.peor.usd, "Usar la que menos vende")]));
            caja.appendChild(el("p", { class: "op-muted", text: (Math.round(m.ingresos) === D.promedio ? "El modelo de abajo ya está calculado con la sede promedio real. " : "") + "Lo que sigue sin dato real: el paquete de equipos (no hay compras de equipos en el ERP) y la cuota, regalías y fondo de Hybrid, que todavía no se definieron." }));
        }
        v.appendChild(caja);

        v.appendChild(parte(1, "El paquete de equipos de una sede", "Lo que el franquiciado nos tiene que comprar para abrir. «Costo» es lo que nos cuesta a nosotros; «precio» es lo que le cobramos. En el ERP no hay compras de equipos cargadas: esta lista es un ejemplo estimado hasta que cargues la cotización real."));
        R.cuerpo = el("tbody", {}, m.equipos.map(filaEquipo));
        R.paqKpis = el("div", { class: "op-kpis" });
        v.appendChild(el("section", { class: "op-card" }, [R.paqKpis, el("div", { class: "op-scroll" }, [el("table", { class: "fr-tabla hy-eq" }, [el("thead", {}, [el("tr", {}, ["Equipo", "Cantidad", "Costo c/u", "Precio c/u", "Paga el franquiciado", "Nos queda", ""].map(function (t) { return el("th", { text: t }); }))]), R.cuerpo])]),
            el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "+ Agregar equipo", onclick: function () { m.equipos.push({ nombre: "Equipo nuevo", cantidad: 1, costo: 0, precio: 0 }); pintar(); guardar(); } }),
                el("button", { type: "button", class: "op-btn", text: "Volver al ejemplo", onclick: function () { if (confirm("¿Reemplazar la lista por el paquete de ejemplo?")) { m.equipos = H.modelo(null).equipos; pintar(); guardar(); } } })])]));

        v.appendChild(parte(2, "Lo que nos deja una sede franquiciada", "Cuota, regalías y equipos de una sola sede en 10 años. No se cuentan los costos de la central."));
        R.sede = el("div", { class: "op-kpis" });
        v.appendChild(el("section", { class: "op-card" }, [el("div", { class: "op-grid" }, [campo("Ingresos de una sede por mes (USD)", "ingresos", "100", "Arranca con el promedio real de tus sedes"), campo("Cuota de entrada (USD)", "cuota", "500"), campo("Regalías (% de los ingresos)", "regalia", "0.5"),
            campo("Fondo de marketing (%)", "marketing", "0.5"), campo("Recambio de equipos: cada cuántos años", "recambio_anios", "1"), campo("En cada recambio renueva (% del paquete)", "recambio_pct", "5"),
            campo("Los ingresos de la sede suben por año (%)", "crec", "0.5")]), R.sede]));

        v.appendChild(parte(3, "Proyección de la central: los próximos 10 años", "Cuántas franquicias se abren por año y lo que eso le deja a la central. Las sedes nuevas trabajan medio año el año que abren y compran el paquete al abrir."));
        R.proy = el("div", { class: "op-kpis" }); R.tabla = el("table", { class: "fr-tabla fr-esc" });
        v.appendChild(el("section", { class: "op-card" }, [el("div", { class: "op-grid" }, [campo("Sedes franquiciadas hoy", "sedes_hoy"), campo("Aperturas año 1", "a1"), campo("Aperturas año 2", "a2"), campo("Aperturas año 3", "a3"), campo("Aperturas año 4", "a4"),
            campo("Aperturas año 5", "a5"), campo("Aperturas por año, del 6 al 10", "a6"), campo("Costo fijo de la central por año (USD)", "costo_central", "1000", "equipo de franquicias, sistema, viajes"), campo("Costo de atender cada sede por mes (USD)", "costo_sede", "50")]),
            R.proy, el("div", { class: "op-scroll" }, [R.tabla]),
            el("p", { class: "op-muted", text: "Es una proyección con los supuestos de arriba, no un resultado. Antes de intereses, impuestos y depreciación. No incluye gimnasios propios ni el capital para comprar equipos por adelantado." })]));
        calc();
    }

    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    M.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || "";
    var listo = window.CMFB && CMFB.listo ? CMFB.listo : Promise.resolve();
    listo.then(function () {
        var u = window.firebase && firebase.apps.length && firebase.auth().currentUser;
        if (!u) { msg("Tu sesión del centro de mando venció: volvé a entrar.", "bad"); return; }
        if (!window.HOLD || !HOLD.esDueno(u.uid)) { location.replace("./?sin=holding"); return; }
        msg("Cargando…");
        return doc().get().then(function (d) { M.guardado = d.exists; M.modelo = H.modelo(d.exists ? d.data() : null); msg(""); },
            function (e) { if (e && e.code === "permission-denied") puedeGuardar = false; msg(errTxt(e), "warn"); }).then(pintar).then(cargarReales).then(pintar, pintar);
    });
})();
