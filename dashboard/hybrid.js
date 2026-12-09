/* =====================================================================================================
   Hybrid · franquicia y venta de equipos · pantalla. Solo Dirección General (igual que las otras empresas
   del grupo). Ningún número viene cargado: todos los escribe Dirección acá y quedan guardados en
   hy_modelo/franquicia. Lógica en hybrid-logica.js.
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
    function usd(n) { return H.plata(n, M.modelo.moneda); }
    function pct(n) { return String(Math.round(n * 10) / 10).replace(".", ",") + " %"; }
    function kpi(t, v, s, tono) { return el("div", { class: "op-kpi" + (tono ? " is-" + tono : "") }, [el("span", { text: t }), el("b", { text: v }), s ? el("small", { text: s }) : null]); }
    function parte(n, titulo, sub) { return el("div", { class: "fr-parte" }, [el("span", { text: String(n) }), el("div", {}, [el("h2", { text: titulo }), el("p", { class: "op-muted", text: sub })])]); }
    function doc() { return firebase.firestore().collection("hy_modelo").doc("franquicia"); }

    var M = { modelo: H.modelo(), nombre: "" }, guardarT = null, puedeGuardar = true;
    function guardar() {
        clearTimeout(guardarT); if (!puedeGuardar) return;
        guardarT = setTimeout(function () {
            doc().set(Object.assign({}, M.modelo, { fecha_mod: new Date().toISOString(), por: M.nombre })).then(function () { msg("Guardado.", "ok"); },
                function (e) { if (e && e.code === "permission-denied") puedeGuardar = false; msg(errTxt(e), "warn"); });
        }, 700);
    }
    /* Campo numérico: vacío mientras valga 0, para que se note lo que falta cargar. */
    function campo(rot, k, paso, ayuda) {
        var i = el("input", { type: "number", min: "0", step: paso || "1", inputmode: "decimal", placeholder: "0" }); i.value = M.modelo[k] > 0 ? M.modelo[k] : "";
        i.oninput = function () { var v = Number(i.value); M.modelo[k] = isFinite(v) && v >= 0 ? v : 0; if (k === "recambio_anios") M.modelo[k] = Math.round(M.modelo[k]); calc(); guardar(); };
        return el("label", { class: "op-campo" }, [rot, i, ayuda ? el("small", { class: "op-muted", text: ayuda }) : null]);
    }
    function grupo(titulo, campos) { return el("div", { class: "hy-grupo" }, [el("h3", { text: titulo }), el("div", { class: "op-grid" }, campos)]); }

    var R = {};   // lugares donde se vuelcan los resultados
    function poner(caja, lista) { caja.textContent = ""; lista.forEach(function (k) { caja.appendChild(k); }); }
    function calc() {
        var m = M.modelo, mon = m.moneda, p = H.paquete(m), s = H.sede(m), d = H.porSede(m, 10), y = H.proyeccion(m, 10), T = y.total;
        // 1. la sede
        poner(R.sede, [kpi("Entra por mes", usd(s.ingresos), m.socios + " socios × " + usd(m.cuota_socio) + (m.otros_ing ? " + " + usd(m.otros_ing) + " de otros" : "")),
            kpi("Gasta por mes", usd(s.gastos), "alquiler, sueldos, servicios y otros"),
            kpi("Le paga a la central por mes", usd(s.central), "regalías " + usd(s.regalia) + " · marketing " + usd(s.marketing) + (s.adm ? " · adm. " + usd(s.adm) : "") + (s.sistema ? " · sistema " + usd(s.sistema) : "")),
            kpi("Le queda al franquiciado por mes", usd(s.queda), s.ingresos > 0 ? pct(s.margen) + " de lo que entra" : "", s.queda > 0 ? "ok" : s.queda < 0 ? "bad" : ""),
            kpi("Invierte para abrir", usd(s.inversion), "cuota + capacitación + equipos"),
            kpi("Recupera la inversión en", s.recupera != null ? String(Math.ceil(s.recupera)) + " meses" : "—", s.recupera != null ? "unos " + String(Math.round(s.recupera / 12 * 10) / 10).replace(".", ",") + " años" : "falta cargar ingresos, gastos e inversión")]);
        // 2. equipos
        poner(R.paq, [kpi("Paga el franquiciado", usd(p.venta), "por el paquete de una sede"), kpi("Nos cuesta", usd(p.costo), "proveedor, flete, importación e instalación"),
            kpi("Nos queda", usd(p.ganancia), p.venta > 0 ? "margen " + pct(p.margen) : "", p.ganancia > 0 ? "ok" : ""),
            kpi("Con cada recambio", usd(p.ganancia * m.recambio_pct / 100), m.recambio_anios >= 1 ? "cada " + m.recambio_anios + " años, por sede" : "falta cargar cada cuántos años")]);
        Array.prototype.forEach.call(R.cuerpo.children, function (tr, i) { var it = p.items[i]; if (it && tr._tot) { tr._tot.textContent = usd(it.venta); tr._gan.textContent = usd(it.ganancia) + (it.venta > 0 ? " · " + pct(it.margen) : ""); } });
        // 3. lo que nos deja una sede
        poner(R.deja, [kpi("Nos deja por mes", usd(s.cobroMes), "regalías" + (s.adm ? ", administración" : "") + (s.sistema ? " y sistema" : "")),
            kpi("Al abrir", usd(d.entrada + p.ganancia), "cuota" + (m.capacitacion ? ", capacitación" : "") + " y ganancia del paquete de equipos"),
            kpi("Ganancia por equipos en 10 años", usd(d.gananciaEquipos), "paquete inicial" + (d.recambios ? " + " + d.recambios + (d.recambios === 1 ? " recambio" : " recambios") : "") + " · le vendemos " + usd(d.ventaEquipos)),
            kpi("Una sede nos deja en 10 años", usd(d.total), d.total > 0 ? pct(d.parteEquipos) + " viene de los equipos" : "", d.total > 0 ? "ok" : ""),
            kpi("Fondo de marketing en 10 años", usd(d.marketing), "entra y se gasta en publicidad: no es ganancia")]);
        // 4. proyección
        poner(R.proy, [kpi("Sedes franquiciadas en el año 10", String(y.sedes), m.propias_hoy ? "más " + m.propias_hoy + " propias: " + y.red + " en la red" : "todas operadas por franquiciados"),
            kpi("Venta de equipos en 10 años", usd(T.ventaEquipos), usd(T.equiposNuevos) + " por aperturas + " + usd(T.recambio) + " por recambio"),
            kpi("Cobros a franquiciados en 10 años", usd(T.cobros + T.entradas), usd(T.cobros) + " mensuales + " + usd(T.entradas) + " al abrir"),
            kpi("Resultado de la central en 10 años", usd(T.resultado), T.ingresos > 0 ? "margen " + pct(T.margen) + " · antes de intereses e impuestos" : "", T.resultado > 0 ? "ok" : T.resultado < 0 ? "bad" : ""),
            kpi("De cada 100 que entran", String(Math.round(T.parteEquipos)), "vienen de vender equipos")]);
        var filas = [["Aperturas del año", "aperturas", 0], ["Sedes franquiciadas al cierre", "sedes", 0], ["Sedes que renuevan equipos", "renuevan", 0], ["Lo que vende la red", "ventasRed", 1], ["Cuotas de entrada y capacitación", "entradas", 1],
            ["Regalías, administración y sistema", "cobros", 1], ["Venta de equipos: aperturas", "equiposNuevos", 1], ["Venta de equipos: recambio", "recambio", 1], ["INGRESOS DE LA CENTRAL", "ingresos", 2], ["Ganancia por equipos", "gananciaEquipos", 1],
            ["Costos de la central", "costos", -1], ["RESULTADO DEL AÑO", "resultado", 2], ["Resultado acumulado", "acumulado", 1], ["Fondo de marketing (se gasta en publicidad)", "marketing", 1]];
        R.tabla.textContent = "";
        R.tabla.appendChild(el("thead", {}, [el("tr", {}, [el("th", { text: "En " + mon })].concat(y.anios.map(function (a) { return el("th", { text: "Año " + a.anio }); })).concat([el("th", { text: "10 años" })]))]));
        R.tabla.appendChild(el("tbody", {}, filas.map(function (f) {
            var fm = function (v) { return f[2] === 0 ? String(v) : (f[2] === -1 && v ? "−" : "") + usd(v).replace(/^(−?)(USD|Bs) /, "$1"); };
            return el("tr", { class: f[2] === 2 ? "hy-fuerte" : "" }, [el("td", { text: f[0] })].concat(y.anios.map(function (a) { return el("td", { text: fm(a[f[1]]) }); }))
                .concat([el("td", { text: f[1] === "sedes" ? String(y.sedes) : f[1] === "acumulado" ? fm(T.resultado) : T[f[1]] != null ? fm(T[f[1]]) : f[1] === "aperturas" ? String(y.sedes - m.sedes_hoy) : "" })]));
        })));
        R.aviso.hidden = !H.vacio(m);
    }

    function filaEquipo(e) {
        var mk = function (k, tipo, extra) { var i = el("input", Object.assign({ type: tipo, placeholder: tipo === "number" ? "0" : "Nombre del equipo" }, extra || {})); i.value = tipo === "number" ? (e[k] > 0 ? e[k] : "") : e[k];
            i.oninput = function () { e[k] = tipo === "number" ? Math.max(0, Number(i.value) || 0) : i.value; calc(); guardar(); }; return i; };
        var tot = el("td", {}), gan = el("td", {});
        var tr = el("tr", {}, [el("td", {}, [mk("nombre", "text", { maxlength: "80", class: "hy-nombre", "aria-label": "Equipo" })]), el("td", {}, [mk("cantidad", "number", { min: "0", step: "1", "aria-label": "Cantidad" })]),
            el("td", {}, [mk("costo", "number", { min: "0", step: "10", "aria-label": "Costo por unidad" })]), el("td", {}, [mk("precio", "number", { min: "0", step: "10", "aria-label": "Precio por unidad al franquiciado" })]), tot, gan,
            el("td", {}, [el("button", { type: "button", class: "op-btn hy-x", title: "Quitar", "aria-label": "Quitar " + e.nombre, text: "×", onclick: function () { M.modelo.equipos.splice(M.modelo.equipos.indexOf(e), 1); pintar(); guardar(); } })])]);
        tr._tot = tot; tr._gan = gan; return tr;
    }

    function pintar() {
        var v = $("hy-vista"), m = M.modelo; v.textContent = "";
        var mon = el("select", {}, [el("option", { value: "USD", text: "Dólares (USD)" }), el("option", { value: "Bs", text: "Bolivianos (Bs)" })]); mon.value = m.moneda;
        mon.onchange = function () { m.moneda = mon.value; guardar(); pintar(); };
        R.aviso = el("p", { class: "op-msg is-warn", text: "Todavía no hay ningún número cargado. Completá los campos de cada parte: los resultados se calculan solos a medida que escribís." });
        v.appendChild(el("section", { class: "op-card is-rojo" }, [el("h2", { text: "La idea: ganar como central, sin operar el gimnasio" }),
            el("p", { text: "El franquiciado dirige la sede. La central cobra la cuota de entrada, las regalías y el fondo de marketing, y además le vende los equipos, que se renuevan cada tantos años. Todos los números los ponés vos: nada viene cargado." }),
            el("div", { class: "op-grid" }, [el("label", { class: "op-campo" }, ["Moneda en la que cargás todo", mon])]), R.aviso]));

        v.appendChild(parte(1, "La sede Hybrid", "Los números de una sede por mes, como la va a vivir el franquiciado."));
        R.sede = el("div", { class: "op-kpis" });
        v.appendChild(el("section", { class: "op-card" }, [
            grupo("Lo que entra por mes", [campo("Socios activos", "socios"), campo("Lo que paga cada socio por mes", "cuota_socio", "1"), campo("Otros ingresos por mes", "otros_ing", "10", "productos, clases sueltas, etc.")]),
            grupo("Lo que gasta por mes", [campo("Alquiler", "alquiler", "10"), campo("Sueldos", "sueldos", "10"), campo("Servicios", "servicios", "10", "luz, agua, internet"), campo("Otros gastos", "otros_gastos", "10")]),
            grupo("Lo que le paga a la central", [campo("Cuota de entrada (una vez)", "cuota", "100"), campo("Capacitación inicial (una vez)", "capacitacion", "100"), campo("Regalías (% de los ingresos)", "regalia", "0.5"), campo("Fondo de marketing (%)", "marketing", "0.5"),
                campo("Paquete administrativo (%)", "adm", "0.5", "si no lo cobrás, dejalo vacío"), campo("Sistema por mes (monto fijo)", "sistema", "10", "si no lo cobrás, dejalo vacío")]),
            R.sede]));

        v.appendChild(parte(2, "El paquete de equipos de una sede", "Lo que el franquiciado nos tiene que comprar para abrir. «Costo» es lo que nos cuesta a nosotros puesto en la sede; «precio» es lo que le cobramos."));
        R.cuerpo = el("tbody", {}, m.equipos.map(filaEquipo)); R.paq = el("div", { class: "op-kpis" });
        var tablaEq = m.equipos.length ? el("div", { class: "op-scroll" }, [el("table", { class: "fr-tabla hy-eq" }, [el("thead", {}, [el("tr", {}, ["Equipo", "Cantidad", "Costo c/u", "Precio c/u", "Paga el franquiciado", "Nos queda", ""].map(function (t) { return el("th", { text: t }); }))]), R.cuerpo])])
            : el("p", { class: "op-vacio", text: "Todavía no cargaste equipos. Agregalos uno por uno, o traé la lista sugerida (solo nombres) y completá cantidades y precios." });
        v.appendChild(el("section", { class: "op-card" }, [tablaEq,
            el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn is-fuerte", text: "+ Agregar equipo", onclick: function () { m.equipos.push({ nombre: "Equipo nuevo", cantidad: 0, costo: 0, precio: 0 }); pintar(); guardar(); } }),
                !m.equipos.length ? el("button", { type: "button", class: "op-btn", text: "Traer lista sugerida (solo nombres)", onclick: function () { m.equipos = H.SUGERIDOS.map(function (n) { return { nombre: n, cantidad: 0, costo: 0, precio: 0 }; }); pintar(); guardar(); } }) : null]),
            el("div", { class: "op-grid" }, [campo("Ganancia sobre el costo (%)", "margen_equipos", "1", "para calcular el precio de todos de una vez"), campo("Se renuevan cada cuántos años", "recambio_anios", "1"), campo("En cada recambio renueva (% del paquete)", "recambio_pct", "5", "100 = todo")]),
            el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "Poner el precio de todos con esa ganancia", onclick: function () {
                if (!m.equipos.length) { msg("Primero cargá los equipos con su costo.", "warn"); return; }
                H.aplicarMargen(m); pintar(); guardar(); } })]), R.paq]));

        v.appendChild(parte(3, "Lo que nos deja una sede franquiciada", "Sale de lo que cargaste en las partes 1 y 2. No cuenta los costos de la central."));
        R.deja = el("div", { class: "op-kpis" });
        v.appendChild(el("section", { class: "op-card" }, [R.deja]));

        v.appendChild(parte(4, "Plan de crecimiento y resultado de la central a 10 años", "Cuántas franquicias se abren por año y lo que cuesta atenderlas. Las sedes nuevas trabajan medio año el año que abren y compran el paquete al abrir."));
        R.proy = el("div", { class: "op-kpis" }); R.tabla = el("table", { class: "fr-tabla fr-esc" });
        v.appendChild(el("section", { class: "op-card" }, [
            grupo("Sedes de hoy", [campo("Sedes propias hoy", "propias_hoy"), campo("Sedes franquiciadas hoy", "sedes_hoy")]),
            grupo("Franquicias que se abren por año", [campo("Año 1", "a1"), campo("Año 2", "a2"), campo("Año 3", "a3"), campo("Año 4", "a4"), campo("Año 5", "a5"), campo("Por año, del 6 al 10", "a6"), campo("Los ingresos de cada sede suben por año (%)", "crec", "0.5")]),
            grupo("La central", [campo("Costo fijo de la central por año", "costo_central", "100", "equipo de franquicias, sistema, viajes"), campo("Costo de atender cada sede por mes", "costo_sede", "10")]),
            R.proy, el("div", { class: "op-scroll" }, [R.tabla]),
            el("p", { class: "op-muted", text: "Es una proyección con los números que cargaste, no un resultado. Antes de intereses, impuestos y depreciación. No incluye lo que ganan las sedes propias ni el capital para comprar equipos por adelantado." })]));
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
        return doc().get().then(function (d) { M.modelo = H.modelo(d.exists ? d.data() : null); msg(""); },
            function (e) { if (e && e.code === "permission-denied") puedeGuardar = false; msg(errTxt(e), "warn"); }).then(pintar);
    });
})();
