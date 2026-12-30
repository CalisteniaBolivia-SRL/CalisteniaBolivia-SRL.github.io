/* =====================================================================================================
   Conciliación bancaria · pantalla (Contabilidad, Administración y Dirección). Bolivia y Paraguay (?pais=paraguay).
   1. Se sube el extracto del banco (Excel o CSV, de cualquier banco): se detectan solas las columnas y se guarda por día
      en (py_)conc_banco/<cuenta>_<fecha>. Volver a subir un día lo reemplaza.
   2. Las cuentas salen solas del plan contable del ERP nuevo (serp-lectura.js). Transferencias, tarjeta y QR se cruzan con las ventas
      (listar_ventas, por medio de pago); las demás, con lo que el ERP nuevo anotó en esa cuenta (libro mayor).
   3. Lo que no cuadra se puede justificar con una nota ((py_)conc_nota), que queda con nombre y fecha.
   Arriba, «Hoy»: qué cuenta no tiene cargado el extracto de ayer y cuánto cobrado sigue sin aparecer en el banco.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", L = window.CONC_LOGICA, PRE = PY ? "py_" : "";
    var MON = PY ? "Gs" : "Bs", TZ = PY ? "America/Asuncion" : "America/La_Paz";
    var $ = function (id) { return document.getElementById(id); };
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
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario del ERP no tiene permiso de Contabilidad, Administración o Dirección" + (PY ? " de Paraguay" : "") + "." : (e && e.message) || String(e); }
    function db() { return firebase.firestore(); }
    function col(n) { return db().collection(PRE + n); }
    /* La cuenta en dólares muestra sus montos en dólares. */
    function enUSD() { return M.cuentas.some(function (c) { return c.id === M.cuenta && c.usd; }); }
    function plata(n) { if (enUSD()) return "USD " + Number(n || 0).toLocaleString("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return MON + " " + Number(n || 0).toLocaleString(PY ? "es-PY" : "es-BO", { minimumFractionDigits: PY ? 0 : 2, maximumFractionDigits: PY ? 0 : 2 }); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
    function sumar(f, n) { var d = new Date(f + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
    function corta(f) { var p = f.split("-"); return p[2] + "/" + p[1]; }
    function slug(s) { return String(s).replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 120); }
    function parse(r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } r = r || {}; if (r.error) throw new Error(typeof r.error === "string" ? r.error : r.error.message || "Error del sistema"); return r; }
    function quien() { return (window.CM_USUARIO && CM_USUARIO.nombre) || (window.CMFB && CMFB.nombre()) || ""; }

    var M = { cuentas: [], cuenta: "", desde: "", hasta: "", notas: {}, ventasCache: {}, sugeridas: [], guardadas: [], viejas: [], verViejas: false, sinERP: false };

    /* ---------- cuentas ---------- */
    function cargarCuentas() {
        return col("conc_cuenta").get().then(function (s) {
            M.guardadas = s.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }).sort(function (a, b) { return a.nombre.localeCompare(b.nombre); });
            juntar();
        });
    }
    /* Las cuentas del ERP nuevo aparecen solas, sin agregarlas. Lo guardado a mano para una de ellas manda (por ejemplo, para pasarla a Cupos). */
    function sugerir() {
        return Promise.all([CM_SERP.leer({ service: "contabilidad", component: "cuenta_contable", type: "getAll", eliminado: false }),
            CM_SERP.leer({ service: "caja", component: "empresa_tipo_pago", type: "getAll" })]).then(function (r) {
            M.sugeridas = L.cuentasERP(r[0], r[1]); M.sinERP = !M.sugeridas.length;
        }).catch(function () { M.sugeridas = []; M.sinERP = true; });
    }
    function juntar() {
        var ids = {}; M.guardadas.forEach(function (c) { ids[c.id] = c; });
        var del = M.sugeridas.map(function (x) { var g = ids[x.id]; delete ids[x.id]; return Object.assign({}, x, g || {}, g ? { quieta: false } : {}); });
        M.cuentas = del.concat(M.guardadas.filter(function (c) { return ids[c.id] && !L.esVieja(c); }), M.verViejas ? M.viejas : []);
        if (!M.cuentas.some(function (c) { return c.id === M.cuenta; })) M.cuenta = M.cuentas[0] ? M.cuentas[0].id : "";
    }
    /* Las cuentas del sistema anterior ya no se muestran, pero sus extractos no se borran: si hay alguno de los últimos 120 días, se pueden abrir. */
    function buscarViejas() {
        return col("conc_banco").where("fecha", ">=", sumar(hoy(), -120)).get().then(function (s) {
            var hay = {}, v = {}; M.cuentas.forEach(function (c) { hay[c.id] = 1; });
            s.docs.forEach(function (d) { var c = d.data().cuenta; if (c && !hay[c]) v[c] = 1; });
            M.viejas = Object.keys(v).map(function (id) {
                var g = M.guardadas.filter(function (c) { return c.id === id; })[0];
                return Object.assign({ tipo: L.tipoDeNombre(id.replace(/-/g, " ")) || "otra", nombre: id }, g || {}, { id: id, quieta: true, vieja: true });
            });
        }).catch(function () { M.viejas = []; });
    }
    function guardarCuenta(nombre, tipo, extra) {
        nombre = String(nombre || "").trim().slice(0, 80);
        if (!nombre || !L.TIPOS[tipo]) { msg("Poné el nombre de la cuenta y qué cobros entran ahí.", "bad"); return Promise.resolve(); }
        if (extra && extra.error) { msg(extra.error, "bad"); return Promise.resolve(); }
        var id = (M.cuentas.filter(function (c) { return c.nombre === nombre; })[0] || { id: slug(nombre.toLowerCase()) }).id;
        var doc = Object.assign({ nombre: nombre, tipo: tipo, por: quien(), fecha: new Date().toISOString() }, tipo === "cupos" && extra ? extra : {});
        return col("conc_cuenta").doc(id).set(doc).then(function () {
            M.cuenta = id; return cargarCuentas();
        }).then(pintarTodo).catch(function (e) { msg(errTxt(e), "bad"); });
    }
    function pintarCuentas() {
        var box = $("cc-cuentas"); box.textContent = "";
        var sel = el("select", { id: "cc-sel", "aria-label": "Cuenta" });
        M.cuentas.forEach(function (c) { var o = el("option", { value: c.id, text: c.nombre + " · " + L.nombreTipo(c.tipo) + (c.vieja ? " (sistema anterior)" : c.quieta ? " (sin cobros enlazados en el ERP)" : "") }); if (c.id === M.cuenta) o.selected = true; sel.appendChild(o); });
        sel.onchange = function () { M.cuenta = sel.value; PEND = null; pintarCuentas(); pintarSubir(); conciliar(); };
        /* Período: un día o un rango de fechas (por defecto, ayer). «Hasta» no puede ser después de hoy ni el rango pasar de 62 días. */
        var h = hoy(), fd = el("input", { type: "date", value: M.desde, max: h, "aria-label": "Desde" }), fh = el("input", { type: "date", value: M.hasta, max: h, "aria-label": "Hasta" });
        function poner(d, a) { M.desde = d; M.hasta = a; fd.value = d; fh.value = a; msg(""); conciliar(); }
        function cambio() {
            var d = fd.value, a = fh.value || d;
            if (!d) return;
            if (a < d) a = d;
            if (L.dias(d, a) > 62) { msg("Elegí un rango de hasta 62 días.", "bad"); return; }
            poner(d, a);
        }
        fd.onchange = cambio; fh.onchange = cambio;
        var ayer = sumar(h, -1);
        if (M.cuentas.length) {
            box.appendChild(el("div", { class: "op-acc" }, [el("label", { class: "op-campo" }, ["Cuenta", sel]), el("label", { class: "op-campo" }, ["Desde", fd]), el("label", { class: "op-campo" }, ["Hasta", fh])]));
            box.appendChild(el("div", { class: "op-acc" }, [
                el("button", { type: "button", class: "op-btn", text: "Ayer", onclick: function () { poner(ayer, ayer); } }),
                el("button", { type: "button", class: "op-btn", text: "Hoy", onclick: function () { poner(h, h); } }),
                el("button", { type: "button", class: "op-btn", text: "Solo el día de «Desde»", onclick: function () { if (fd.value) poner(fd.value, fd.value); } }),
                el("button", { type: "button", class: "op-btn", text: "Este mes", onclick: function () { poner(h.slice(0, 8) + "01", h); } })
            ]));
        }
        if (M.sinERP) box.appendChild(el("p", { class: "op-msg is-warn", text: "No pude leer las cuentas del ERP nuevo: se ven solo las guardadas. Actualizá la página." }));
        if (M.viejas.length) box.appendChild(el("button", { type: "button", class: "op-btn", text: M.verViejas ? "Ocultar las cuentas del sistema anterior" : "Ver extractos del sistema anterior (" + M.viejas.length + ")", onclick: function () { M.verViejas = !M.verViejas; juntar(); pintarTodo(); } }));
        /* agregar cuenta */
        var nom = el("input", { type: "text", placeholder: "Ej.: Banco Ganadero · Transferencias", maxlength: "80" });
        var tipo = el("select", {}, Object.keys(L.TIPOS).map(function (k) { return el("option", { value: k, text: L.TIPOS[k] }); }));
        var nuevosCupos = camposCupos({});
        nuevosCupos.caja.hidden = true;
        tipo.onchange = function () { nuevosCupos.caja.hidden = tipo.value !== "cupos"; };
        var det = el("details", { class: "cc-agregar" }, [
            el("summary", { text: M.cuentas.length ? "Agregar una cuenta que no está en el ERP" : "Agregar una cuenta del banco" }),
            el("div", { class: "op-acc" }, [el("label", { class: "op-campo" }, ["Nombre", nom]), el("label", { class: "op-campo" }, ["Qué cobros entran", tipo]),
                el("button", { type: "button", class: "op-btn is-fuerte", text: "Agregar", onclick: function () { guardarCuenta(nom.value, tipo.value, tipo.value === "cupos" ? nuevosCupos.valores() : null); } })]),
            nuevosCupos.caja
        ]);
        if (!M.cuentas.length) det.open = true;
        var actual = M.cuentas.filter(function (c) { return c.id === M.cuenta; })[0];
        if (actual && actual.tipo === "cupos") {
            var aj = camposCupos(actual);
            box.appendChild(el("details", { class: "cc-agregar" }, [el("summary", { text: "Ajustes de Cupos de esta cuenta" }), aj.caja,
                el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar ajustes", onclick: function () { guardarCuenta(actual.nombre, "cupos", aj.valores()); } })]));
        }
        box.appendChild(det);
    }
    /* Ajustes de una cuenta «Cupos (QR + tarjeta) y efectivo». Las comisiones se escriben en % y se guardan en tanto por uno. */
    function camposCupos(c) {
        function pc(v, def) { return String(Math.round((v != null ? v : def) * 100000) / 1000); }
        var f = {
            qr: el("input", { type: "number", step: "0.01", min: "0", max: "20", value: pc(c.com_qr, L.CUPOS.qr) }),
            tar: el("input", { type: "number", step: "0.01", min: "0", max: "20", value: pc(c.com_tarjeta, L.CUPOS.tarjeta) }),
            tol: el("input", { type: "number", step: PY ? "100" : "0.5", min: "0", value: String(c.tolerancia != null ? c.tolerancia : (PY ? 1000 : L.CUPOS.tolerancia)) }),
            efd: el("input", { type: "number", step: "1", min: "0", max: "90", value: String(c.efectivo_dias != null ? c.efectivo_dias : L.CUPOS.efectivo_dias) }),
            pat: el("input", { type: "text", maxlength: "40", value: c.patron || "CUPOS" }),
            fer: el("input", { type: "text", maxlength: "500", value: c.feriados || "", placeholder: "Ej.: 24/12, 31/12/2026" }),
            ef: el("input", { type: "checkbox" })
        };
        f.ef.checked = c.con_efectivo !== false;
        f.caja = el("div", { class: "cc-cupos" }, [
            el("p", { class: "op-muted", text: "Cupos deposita lo cobrado por QR y tarjeta el día hábil siguiente, descontando su comisión. Se saltan sábados, domingos y feriados nacionales; agregá abajo otros días sin depósito." }),
            el("div", { class: "op-acc" }, [el("label", { class: "op-campo" }, ["Comisión QR (%)", f.qr]), el("label", { class: "op-campo" }, ["Comisión tarjeta (%)", f.tar]),
                el("label", { class: "op-campo" }, ["Tolerancia por día (" + MON + ")", f.tol]), el("label", { class: "op-campo" }, ["Alertar efectivo sin depositar después de (días)", f.efd])]),
            el("div", { class: "op-acc" }, [el("label", { class: "op-campo" }, ["Cómo aparece Cupos en el extracto", f.pat]), el("label", { class: "op-campo" }, ["Otros días sin depósito", f.fer])]),
            el("label", { class: "cc-check" }, [f.ef, " El efectivo de las sucursales también se deposita en esta cuenta"])
        ]);
        f.valores = function () {
            var q = Number(f.qr.value), t = Number(f.tar.value), tol = Number(f.tol.value), d = Number(f.efd.value);
            if (!(q >= 0 && q <= 20) || !(t >= 0 && t <= 20)) return { error: "Las comisiones van entre 0 y 20 %." };
            if (!(tol >= 0 && tol <= 100000)) return { error: "La tolerancia tiene que ser 0 o más." };
            if (!(d >= 0 && d <= 90) || Math.round(d) !== d) return { error: "Los días para alertar el efectivo van de 0 a 90, sin decimales." };
            return { com_qr: Math.round(q * 1000) / 100000, com_tarjeta: Math.round(t * 1000) / 100000, tolerancia: tol, efectivo_dias: d,
                patron: f.pat.value.trim().slice(0, 40) || "CUPOS", feriados: f.fer.value.trim().slice(0, 500), con_efectivo: !!f.ef.checked };
        };
        return f;
    }

    /* ---------- subir extracto ---------- */
    var XLSX_URL = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js", xlsxCarga = null;
    function xlsx() {
        if (window.XLSX) return Promise.resolve(window.XLSX);
        return xlsxCarga = xlsxCarga || new Promise(function (ok, mal) { var s = document.createElement("script"); s.src = XLSX_URL; s.onload = function () { ok(window.XLSX); }; s.onerror = function () { mal(new Error("No se pudo cargar el lector de Excel. Revisá internet y probá de nuevo.")); }; document.head.appendChild(s); });
    }
    function leerArchivo(f) {
        /* CSV y TXT con el lector propio (entiende «;» y los acentos de los bancos); Excel con SheetJS. */
        if (/\.(csv|txt)$/i.test(f.name)) return f.arrayBuffer().then(function (buf) {
            var t = new TextDecoder("utf-8").decode(buf);
            if (t.indexOf("\uFFFD") >= 0) t = new TextDecoder("windows-1252").decode(buf);
            return L.leerCSV(t);
        });
        return xlsx().then(function (X) {
            return f.arrayBuffer().then(function (buf) {
                var wb = X.read(buf, { type: "array", cellDates: false, raw: false });
                var filas = [];
                wb.SheetNames.slice(0, 3).forEach(function (n) { var h = X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: "" }); if (!filas.length || (L.columnas(h) && !L.columnas(filas))) filas = h; });
                return filas;
            });
        });
    }
    var PEND = null;
    function pintarSubir() {
        var box = $("cc-subir"); box.textContent = "";
        if (!M.cuentas.length) return;
        var cta = M.cuentas.filter(function (c) { return c.id === M.cuenta; })[0];
        var inp = el("input", { type: "file", accept: ".xlsx,.xls,.csv,.txt", "aria-label": "Archivo del extracto" });
        inp.onchange = function () {
            var f = inp.files && inp.files[0]; if (!f) return;
            msg("Leyendo " + f.name + "…");
            leerArchivo(f).then(function (filas) {
                var r = L.leerExtracto(filas);
                if (r.error) { msg(r.error, "bad"); PEND = null; pintarVista(); return; }
                PEND = { archivo: f.name.slice(0, 120), r: r, filas: filas }; msg(""); pintarVista();
            }).catch(function (e) { msg("No pude leer el archivo: " + errTxt(e), "bad"); });
        };
        box.appendChild(el("p", { class: "op-muted" }, ["Descargá el extracto de ", el("b", { text: cta ? cta.nombre : "la cuenta" }), " desde la banca por internet, en Excel o CSV, y subilo acá. Puede ser de un día o de varios: cada día se guarda aparte y si lo volvés a subir, se reemplaza."]));
        box.appendChild(inp);
        box.appendChild(el("div", { id: "cc-vista" }));
        pintarVista();
    }
    function pintarVista() {
        var v = $("cc-vista"); if (!v) return; v.textContent = "";
        if (!PEND) return;
        var movs = PEND.r.movs, cr = movs.filter(function (m) { return m.m > 0; }), fechas = movs.map(function (m) { return m.f; }).sort();
        var c = PEND.r.columnas, cab = PEND.filas[c.fila] || [];
        function nombreCol(k) { return c[k] != null ? String(cab[c[k]] || "").trim() || "col. " + (c[k] + 1) : "—"; }
        v.appendChild(el("div", { class: "op-card cc-vista" }, [
            el("h2", { text: "Revisá antes de guardar" }),
            el("p", {}, [el("b", { text: PEND.archivo }), " · " + movs.length + " movimientos del " + corta(fechas[0]) + " al " + corta(fechas[fechas.length - 1]) + " · ingresos: " + cr.length + " por " + plata(cr.reduce(function (a, m) { return a + m.m; }, 0))]),
            el("p", { class: "op-muted", text: "Columnas que encontré: fecha «" + nombreCol("fecha") + "», descripción «" + nombreCol("desc") + "», referencia «" + nombreCol("ref") + "», " +
                (c.credito != null ? "crédito «" + nombreCol("credito") + "», débito «" + nombreCol("debito") + "»" : "monto «" + nombreCol("monto") + "»") + ", saldo «" + nombreCol("saldo") + "»." +
                (PEND.r.ignoradas ? " Salteé " + PEND.r.ignoradas + " filas sin fecha (títulos o totales)." : "") }),
            el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, ["Fecha", "Hora", "Descripción", "Referencia", "Monto"].map(function (t, i) { return el("th", { class: i === 4 ? "is-n" : "", text: t }); }))]),
                el("tbody", {}, movs.slice(0, 6).map(function (m) { return el("tr", {}, [el("td", { text: corta(m.f) }), el("td", { text: m.h }), el("td", { text: m.d }), el("td", { text: m.r }), el("td", { class: "is-n", text: plata(m.m) })]); }))]),
            el("div", { class: "op-acc" }, [
                el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar y conciliar", onclick: guardarExtracto }),
                el("button", { type: "button", class: "op-btn", text: "Cancelar", onclick: function () { PEND = null; pintarSubir(); } })
            ])
        ]));
    }
    function guardarExtracto() {
        if (!PEND || !M.cuenta) return;
        var porDia = {};
        PEND.r.movs.forEach(function (m) { (porDia[m.f] = porDia[m.f] || []).push(m); });
        var dias = Object.keys(porDia), lote = db().batch(), ahora = new Date().toISOString();
        if (dias.length > 62) { msg("El archivo tiene más de 62 días. Subilo por partes (por ejemplo, un mes por vez).", "bad"); return; }
        dias.forEach(function (f) {
            lote.set(col("conc_banco").doc(M.cuenta + "_" + f), { cuenta: M.cuenta, fecha: f, movs: porDia[f].slice(0, 1500), archivo: PEND.archivo, por: quien(), fecha_carga: ahora });
        });
        msg("Guardando " + dias.length + " días…");
        lote.commit().then(function () { msg("Listo: extracto guardado (" + dias.length + " días). Conciliando…", "ok"); PEND = null; pintarSubir(); pintarHoy(); return conciliar(); })
            .catch(function (e) { msg(errTxt(e), "bad"); });
    }

    /* ---------- datos para conciliar ---------- */
    function ventas(desde, hasta) {
        var k = desde + "|" + hasta; if (M.ventasCache[k]) return M.ventasCache[k];
        var todas = [];
        function pagina(off) {
            return CM.llamar("listar_ventas", { desde: desde, hasta: hasta, limite: 200, offset: off }).then(parse).then(function (r) {
                todas = todas.concat(r.filas || []);
                if (r.siguiente_offset != null && r.siguiente_offset > off && todas.length < 6000) return pagina(r.siguiente_offset);
                return todas;
            });
        }
        return M.ventasCache[k] = pagina(0).catch(function (e) { delete M.ventasCache[k]; throw e; });
    }
    /* Libro mayor de la cuenta en el ERP nuevo. Se mira hasta 10 días después para descontar lo que se anuló más tarde. */
    function movERP(cta, desde, hasta) {
        if (!cta.codigo) return Promise.resolve([]);
        return CM_SERP.leer({ service: "contabilidad", component: "reporte", type: "getLibroMayor", fecha_inicio: desde, fecha_fin: sumar(hasta, 10), codigo: cta.codigo });
    }
    function extractos(cuenta, desde, hasta) {
        var ID = firebase.firestore.FieldPath.documentId();   /* por el nombre del documento (<cuenta>_<fecha>): no necesita índice */
        return col("conc_banco").where(ID, ">=", cuenta + "_" + desde).where(ID, "<=", cuenta + "_" + hasta).get()
            .then(function (s) { return s.docs.map(function (d) { return d.data(); }); });
    }
    function notas(cuenta) {
        return col("conc_nota").where("cuenta", "==", cuenta).get().then(function (s) { var o = {}; s.docs.forEach(function (d) { var x = d.data(); o[x.item] = Object.assign({ id: d.id }, x); }); M.notas[cuenta] = o; return o; });
    }
    function justificar(cuenta, item, previo) {
        var t = prompt("¿Por qué no cuadra? (queda anotado con tu nombre y la fecha)", previo || "");
        if (t == null) return;
        t = t.trim().slice(0, 300);
        var ref = col("conc_nota").doc(slug(cuenta + "_" + item));
        (t ? ref.set({ cuenta: cuenta, item: String(item).slice(0, 200), nota: t, por: quien(), fecha: new Date().toISOString() }) : ref.delete())
            .then(conciliar).catch(function (e) { msg(errTxt(e), "bad"); });
    }

    /* ---------- conciliación ---------- */
    var turno = 0;
    function conciliar() {
        var cta = M.cuentas.filter(function (c) { return c.id === M.cuenta; })[0], box = $("cc-resultado");
        if (!cta) { box.textContent = ""; return Promise.resolve(); }
        if (cta.tipo === "cupos") return conciliarCupos(cta);
        var mio = ++turno, h = hoy(), desde = M.desde, hasta = M.hasta, maxD = L.DIAS[cta.tipo] || 2;
        /* el banco se mira desde un día antes hasta los días que puede tardar en llegar lo del último día del período */
        var bHasta = sumar(hasta, maxD) > h ? h : sumar(hasta, maxD);
        box.textContent = ""; box.appendChild(el("p", { class: "op-muted", text: "Conciliando " + cta.nombre + "…" }));
        var otra = cta.tipo === "otra";
        return Promise.all([otra ? movERP(cta, desde, hasta) : ventas(desde, hasta), extractos(cta.id, sumar(desde, -1), bHasta), notas(cta.id)]).then(function (a) {
            if (mio !== turno) return;
            var v = a[0], ext = a[1], nts = a[2];
            var banco = []; ext.forEach(function (d) { banco = banco.concat(d.movs || []); });
            var dCarg = ext.map(function (d) { return d.fecha; }).sort();
            var ultimo = dCarg[dCarg.length - 1] || "";
            /* lo esperado solo de días con extracto cargado (y la ventana de llegada), para no marcar como faltante lo que no se subió */
            var esp = (otra ? L.esperadosMayor(v, cta.usd) : L.esperados(v, cta.tipo)).filter(function (e) { return e.f >= desde && e.f <= hasta && ultimo && e.f <= ultimo; });
            var sinMedio = PY && !otra && v.length && !v.some(function (x) { return x.pagos; });
            var r = L.conciliar(esp, banco, cta.tipo);
            /* Se muestra solo el período: los ingresos del banco de días posteriores sirven para cruzar, pero no se listan como «sin venta». */
            var dentro = function (f) { return f >= desde && f <= hasta; };
            r.sobran = r.sobran.filter(function (b) { return dentro(b.f); });
            r.porDia = r.porDia.filter(function (d) { return dentro(d.dia); });
            var t = { esperado: 0, banco: 0, conciliado: 0, faltan: 0, sobran: 0, comision: 0 };
            r.porDia.forEach(function (d) { Object.keys(t).forEach(function (k) { t[k] = Math.round((t[k] + d[k]) * 100) / 100; }); });
            t.pct = t.esperado ? Math.round(t.conciliado / t.esperado * 1000) / 10 : null; r.total = t;
            dCarg = dCarg.filter(dentro);
            pintarResultado(cta, r, { desde: desde, hasta: hasta, ultimo: ultimo, cargados: dCarg, notas: nts, hoy: h, sinMedio: sinMedio, maxD: maxD, sale: banco.filter(function (b) { return b.m < 0 && dentro(b.f); }).reduce(function (t, b) { return t - b.m; }, 0) });
        }).catch(function (e) {
            if (mio !== turno) return;
            box.textContent = "";
            box.appendChild(el("p", { class: "op-msg is-bad", text: e && e.sinSesion ? "Tu sesión de datos del ERP venció: volvé a ingresar." : "No se pudo conciliar: " + errTxt(e) }));
        });
    }
    function pintarResultado(cta, r, o) {
        var box = $("cc-resultado"); box.textContent = "";
        if (!o.cargados.length) { box.appendChild(el("p", { class: "op-msg is-warn", text: "No hay extracto cargado de " + cta.nombre + (o.desde === o.hasta ? " del " + corta(o.desde) : " entre el " + corta(o.desde) + " y el " + corta(o.hasta)) + ". Subilo arriba y se concilia solo." })); return; }
        if (o.sinMedio) box.appendChild(el("p", { class: "op-msg is-warn", text: "El ERP de Paraguay todavía no informa el medio de pago de cada venta: se muestra el extracto, pero no se puede cruzar venta por venta." }));
        var faltanAlerta = r.faltan.filter(function (e) { return L.vencido(e, o.hoy, cta.tipo) && !o.notas[e.id]; });
        var sobranAlerta = r.sobran.filter(function (b) { return !o.notas[b.id]; });
        var mF = faltanAlerta.reduce(function (s, e) { return s + e.m; }, 0), mS = sobranAlerta.reduce(function (s, b) { return s + b.m; }, 0);
        var otra = cta.tipo === "otra";
        if (otra) box.appendChild(el("p", { class: "op-msg is-warn", text: (r.total.esperado ? "" : "El ERP no tiene ingresos anotados en esta cuenta en esas fechas: todo lo del extracto va a figurar sin registro. ") + "Se cruza con los ingresos que el ERP nuevo anotó en esta cuenta. Salidas según el extracto: " + plata(o.sale) + "." }));
        box.appendChild(el("div", { class: "cc-kpis" }, [
            otra ? kpi("Anotado en el ERP", plata(r.total.esperado), "Ingresos de esta cuenta") : kpi("Cobrado en caja", plata(r.total.esperado), "Ventas por " + L.TIPOS[cta.tipo].toLowerCase()),
            kpi("Llegó al banco", plata(r.total.banco), "Ingresos del extracto"),
            kpi("Conciliado", r.total.pct == null ? "—" : r.total.pct + " %", plata(r.total.conciliado) + (r.total.comision ? " · comisión " + plata(r.total.comision) : ""), r.total.pct != null && r.total.pct < 98 ? "is-bad" : "is-ok"),
            kpi(otra ? "Anotado sin llegar" : "Cobrado sin llegar", plata(mF), faltanAlerta.length + " movimientos sin justificar", "is-fuerte " + (mF > 0 ? "is-bad" : "is-ok")),
            kpi(otra ? "En el banco sin registro" : "En el banco sin venta", plata(mS), sobranAlerta.length + " ingresos sin justificar", mS > 0 ? "is-warn" : "is-ok")
        ]));
        box.appendChild(el("p", { class: "op-muted", text: "Extracto cargado hasta el " + corta(o.ultimo) + ". Se cruza cada " + (otra ? "cobro anotado" : "venta") + " con un ingreso del mismo monto que haya llegado hasta " + o.maxD + " días después" +
            (cta.tipo === "tarjeta" || otra ? "; la tarjeta también se cruza por lote del día, aceptando hasta " + Math.round(L.COMISION_TARJETA * 100) + " % de comisión." : cta.tipo === "efectivo" ? "; el efectivo se compara por sucursal y día (el depósito del cierre de caja) o por día completo." : ".") +
            " Lo de los últimos " + o.maxD + " días todavía puede llegar: se marca en gris, no en rojo." }));
        /* por día */
        box.appendChild(el("h2", { class: "cc-sec", text: "Día por día" }));
        box.appendChild(tabla(["Día", "Cobrado", "En el banco", "Conciliado", "Sin llegar", "Sin venta", "Extracto"], r.porDia.map(function (d) {
            var carg = o.cargados.indexOf(d.dia) >= 0;
            return [corta(d.dia), plata(d.esperado), plata(d.banco), plata(d.conciliado), { t: plata(d.faltan), c: d.faltan > 0 ? "is-bad" : "" }, { t: plata(d.sobran), c: d.sobran > 0 ? "is-warn" : "" }, carg ? "Cargado" : { t: "Falta", c: "is-bad" }];
        }), [1, 2, 3, 4, 5]));
        /* faltan */
        box.appendChild(el("h2", { class: "cc-sec", text: (otra ? "Anotado en el ERP" : "Cobrado en caja") + " que no aparece en el banco (" + r.faltan.length + ")" }));
        if (!r.faltan.length) box.appendChild(el("p", { class: "op-muted", text: "Nada: todo lo cobrado llegó al banco." }));
        else box.appendChild(tabla(["Día", "Hora", otra ? "Medio" : "Sucursal", otra ? "Comprobante" : "Cajero", otra ? "Detalle" : cta.tipo === "efectivo" ? "Ventas" : "Paquete", "Monto", "Estado", ""], r.faltan.map(function (e) {
            var n = o.notas[e.id], venc = L.vencido(e, o.hoy, cta.tipo);
            return [corta(e.f), e.h || "", e.suc, e.quien, cta.tipo === "efectivo" ? e.n + " ventas" : e.paq, plata(e.m),
                n ? { t: "Justificado: " + n.nota + " (" + n.por + ")", c: "is-ok" } : venc ? { t: "Falta en el banco", c: "is-bad" } : { t: "Puede llegar todavía", c: "is-gris" },
                { b: n ? "Cambiar nota" : "Justificar", fn: function () { justificar(cta.id, e.id, n && n.nota); } }];
        }), [5]));
        /* sobran */
        box.appendChild(el("h2", { class: "cc-sec", text: "Ingresos del banco sin " + (otra ? "registro" : "venta") + " en el ERP (" + r.sobran.length + ")" }));
        if (!r.sobran.length) box.appendChild(el("p", { class: "op-muted", text: "Nada: cada ingreso del banco tiene su venta." }));
        else box.appendChild(tabla(["Día", "Hora", "Descripción", "Referencia", "Monto", "Estado", ""], r.sobran.map(function (b) {
            var n = o.notas[b.id];
            return [corta(b.f), b.h || "", b.d, b.r, plata(b.m), n ? { t: "Justificado: " + n.nota + " (" + n.por + ")", c: "is-ok" } : { t: otra ? "Sin registro en el ERP" : "Sin venta registrada", c: "is-warn" },
                { b: n ? "Cambiar nota" : "Justificar", fn: function () { justificar(cta.id, b.id, n && n.nota); } }];
        }), [4]));
        /* conciliados */
        var det = el("details", { class: "op-card" }, [el("summary", { text: "Conciliados (" + (r.pares.length + r.grupos.length) + ")" })]);
        det.appendChild(tabla(["Día venta", otra ? "Medio" : "Sucursal", "Monto", "Día banco", "Descripción del banco"], r.pares.map(function (p) { return [corta(p.e.f), p.e.suc, plata(p.e.m), corta(p.b.f), p.b.d]; })
            .concat(r.grupos.map(function (g) { return [corta(g.es[0].f), g.es.length + " juntas", plata(g.total) + (g.comision ? " (−" + plata(g.comision) + ")" : ""), corta(g.b.f), g.b.d]; })), [2]));
        box.appendChild(det);
    }
    /* ---------- Cupos (QR + tarjeta) y efectivo: día por día ---------- */
    var ATRAS = 31;   /* días hacia atrás para encontrar partidas que siguen abiertas (efectivo sin depositar, depósitos de Cupos que no llegaron) */
    function conciliarCupos(cta) {
        var box = $("cc-resultado"), mio = ++turno, h = hoy(), desde = M.desde, hasta = M.hasta, vDesde = sumar(desde, -ATRAS);
        var bHasta = sumar(hasta, 12) > h ? h : sumar(hasta, 12);
        box.textContent = ""; box.appendChild(el("p", { class: "op-muted", text: "Conciliando " + cta.nombre + "…" }));
        return Promise.all([ventas(vDesde, hasta), extractos(cta.id, vDesde, bHasta), notas(cta.id)]).then(function (a) {
            if (mio !== turno) return;
            var ext = a[1], banco = [];
            ext.forEach(function (d) { banco = banco.concat(d.movs || []); });
            var carg = ext.map(function (d) { return d.fecha; }).sort(), primero = carg[0] || "", ultimo = carg[carg.length - 1] || "";
            /* días del período, y de antes solo desde que hay extractos (para no dar por abierto lo que nunca se pudo cruzar) */
            var dv = L.diasVenta(a[0]).filter(function (d) { return d.f <= hasta && (d.f >= desde || (primero && d.f >= sumar(primero, -3))); });
            var anio = Number(h.slice(0, 4)), extra = L.listaFechas(cta.feriados, anio).concat(L.listaFechas(cta.feriados, anio - 1));
            var r = L.conciliarCupos(dv, banco, { qr: cta.com_qr, tarjeta: cta.com_tarjeta, tolerancia: cta.tolerancia, efectivo_dias: cta.efectivo_dias,
                pais: PY ? "paraguay" : "bolivia", extra: extra, hoy: h, ultimo: ultimo, patron: cta.patron || "CUPOS", conEfectivo: cta.con_efectivo !== false });
            pintarCupos(cta, r, { desde: desde, hasta: hasta, ultimo: ultimo, cargados: carg, notas: a[2], hoy: h });
        }).catch(function (e) {
            if (mio !== turno) return;
            box.textContent = "";
            box.appendChild(el("p", { class: "op-msg is-bad", text: e && e.sinSesion ? "Tu sesión de datos del ERP venció: volvé a ingresar." : "No se pudo conciliar: " + errTxt(e) }));
        });
    }
    var COLOR = { conciliado: "is-ok", diferencia: "is-bad", no_recibido: "is-bad", falta_extracto: "is-warn", pendiente: "is-warn", sin_movimiento: "is-gris" };
    function cortas(t) { return String(t || "").split(" · ").filter(Boolean).map(corta).join(" · "); }
    function pintarCupos(cta, r, o) {
        var box = $("cc-resultado"); box.textContent = "";
        var dentro = function (f) { return f >= o.desde && f <= o.hasta; }, conEf = cta.con_efectivo !== false;
        if (!o.cargados.length) { box.appendChild(el("p", { class: "op-msg is-warn", text: "No hay extracto cargado de " + cta.nombre + " para este período. Subilo arriba y se concilia solo." })); return; }
        if (r.sinMarcaCupos) box.appendChild(el("p", { class: "op-msg is-warn", text: "Ningún ingreso del extracto dice «" + (cta.patron || "CUPOS") + "»: tomé como posibles depósitos de Cupos los ingresos que no son depósitos en efectivo. Si Cupos aparece con otro nombre, cambialo en «Ajustes de Cupos»." }));
        var D = r.dias.filter(function (d) { return dentro(d.f); });
        var t = { total: 0, qr: 0, tarjeta: 0, efectivo: 0, comQR: 0, comTarjeta: 0, esperado: 0, recibido: 0, diferencia: 0, efDepositado: 0, efPendiente: 0, noRecibido: 0 };
        D.forEach(function (d) {
            Object.keys(t).forEach(function (k) { if (d[k] != null) t[k] = Math.round((t[k] + d[k]) * 100) / 100; });
        });
        t.noRecibido = D.reduce(function (s, d) { return s + (d.estado === "no_recibido" || d.estado === "falta_extracto" ? d.esperado : 0); }, 0);
        var noId = r.noIdentificados.filter(function (b) { return dentro(b.f); }), mNoId = noId.reduce(function (s, b) { return s + (o.notas[b.id] ? 0 : b.sobrante); }, 0);
        var com = t.comQR + t.comTarjeta, recibido = t.recibido + t.efDepositado, pendiente = t.efPendiente + t.noRecibido;
        box.appendChild(el("div", { class: "cc-kpis" }, [
            kpi("Total vendido", plata(t.total), "QR " + plata(t.qr) + " · tarjeta " + plata(t.tarjeta) + " · efectivo " + plata(t.efectivo)),
            kpi("Comisiones Cupos", plata(com), "QR " + plata(t.comQR) + " · tarjeta " + plata(t.comTarjeta)),
            kpi("Recibido en el banco", plata(recibido), "Cupos " + plata(t.recibido) + (conEf ? " · efectivo " + plata(t.efDepositado) : "")),
            kpi("Pendiente", plata(pendiente), (conEf ? "Efectivo " + plata(t.efPendiente) + " · " : "") + "Cupos sin llegar " + plata(t.noRecibido), "is-fuerte " + (pendiente > 0 ? "is-warn" : "is-ok")),
            kpi("No identificados", plata(mNoId), noId.length + " ingresos del banco sin venta", mNoId > 0 ? "is-warn" : "is-ok")
        ]));
        var tol = cta.tolerancia != null ? cta.tolerancia : (PY ? 1000 : L.CUPOS.tolerancia);
        box.appendChild(el("p", { class: "op-muted", text: "Extracto cargado hasta el " + corta(o.ultimo) + ". Depósito esperado de Cupos = QR × " + (1 - (cta.com_qr != null ? cta.com_qr : L.CUPOS.qr)).toFixed(3).replace(".", ",") +
            " + tarjeta × " + (1 - (cta.com_tarjeta != null ? cta.com_tarjeta : L.CUPOS.tarjeta)).toFixed(3).replace(".", ",") + ", el día hábil siguiente. Tolerancia: ± " + plata(tol) + " por día." +
            (conEf ? " El efectivo queda pendiente hasta que aparece su depósito y se asigna al día de venta (el que diga la glosa o, si no dice, el más antiguo)." : " El efectivo se deposita en otra cuenta: acá no se controla.") +
            " Las transferencias y otros medios no pasan por Cupos: se controlan en su propia cuenta." }));
        if (r.faltaInfo.length) box.appendChild(el("div", { class: "op-msg is-warn" }, [el("b", { text: "Falta información (no se suponen montos): " }), r.faltaInfo.join(" ")]));

        box.appendChild(el("h2", { class: "cc-sec", text: "Día por día" }));
        var filas = D.slice().reverse().map(function (d) {
            var n = o.notas["d:" + d.f], est = d.estadoGeneral;
            return [corta(d.f), plata(d.total), plata(d.qr), plata(d.tarjeta), plata(d.efectivo), plata(d.comQR), plata(d.comTarjeta), plata(d.esperado),
                d.depositos.length ? plata(d.recibido) : "—", cortas(d.fechaDeposito) || (d.esperado ? "esperado " + corta(d.fechaEsperada) : "—"),
                { t: d.esperado ? plata(d.diferencia) : "—", c: Math.abs(d.diferencia) > tol ? "is-bad" : "" },
                conEf ? plata(d.efDepositado) : "—", conEf ? { t: plata(d.efPendiente), c: d.efPendiente > tol ? "is-warn" : "" } : "—",
                { t: L.ESTADOS[est] || est, c: COLOR[est] || "" },
                { t: [d.explicacion].concat(n ? ["Nota: " + n.nota + " (" + n.por + ")"] : []).filter(Boolean).join(" "), c: "gris" },
                est === "conciliado" || est === "sin_movimiento" ? "" : { b: n ? "Cambiar nota" : "Justificar", fn: function () { justificar(cta.id, "d:" + d.f, n && n.nota); } }];
        });
        filas.push([{ t: "Total", c: "" }, plata(t.total), plata(t.qr), plata(t.tarjeta), plata(t.efectivo), plata(t.comQR), plata(t.comTarjeta), plata(t.esperado), plata(t.recibido), "",
            plata(t.diferencia), conEf ? plata(t.efDepositado) : "—", conEf ? plata(t.efPendiente) : "—", "", "", ""]);
        var tDia = box.appendChild(tabla(["Fecha venta", "Total vendido", "QR", "Tarjeta", "Efectivo", "Comisión QR", "Comisión tarjeta", "Depósito esperado Cupos", "Depósito recibido", "Fecha depósito",
            "Diferencia", "Efectivo depositado", "Efectivo pendiente", "Estado", "Detalle", ""], filas, [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12]));
        tDia.classList.add("cc-dia");

        /* alertas: del período y de las partidas viejas que siguen abiertas, salvo las justificadas */
        var conAlerta = r.dias.filter(function (d) { return d.alertas.length && !o.notas["d:" + d.f] && (dentro(d.f) || r.abiertos.indexOf(d) >= 0); });
        box.appendChild(el("h2", { class: "cc-sec", text: "Alertas (" + conAlerta.length + ")" }));
        if (!conAlerta.length) box.appendChild(el("p", { class: "op-muted", text: "Ninguna." }));
        else box.appendChild(el("ul", { class: "cc-alertas" }, conAlerta.slice().reverse().map(function (d) { return el("li", {}, [el("b", { text: corta(d.f) + ": " }), d.alertas.join(" ")]); })));

        box.appendChild(el("h2", { class: "cc-sec", text: "Partidas que siguen abiertas para la próxima conciliación (" + r.abiertos.length + ")" }));
        if (!r.abiertos.length) box.appendChild(el("p", { class: "op-muted", text: "Ninguna: todo lo vendido apareció en el banco." }));
        else box.appendChild(tabla(["Fecha venta", "Qué falta", "Monto", "Hace", "Nota", ""], r.abiertos.slice().reverse().map(function (d) {
            var n = o.notas["d:" + d.f], que = [], m = 0;
            if (["diferencia", "no_recibido", "falta_extracto"].indexOf(d.estado) >= 0) { que.push("Cupos: " + L.ESTADOS[d.estado]); m += d.estado === "diferencia" ? Math.abs(d.diferencia) : d.esperado; }
            if (d.efPendiente > tol) { que.push("Efectivo sin depositar"); m += d.efPendiente; }
            return [corta(d.f), que.join(" · "), plata(m), L.dias(d.f, o.hoy) + " días", n ? n.nota + " (" + n.por + ")" : "", { b: n ? "Cambiar nota" : "Justificar", fn: function () { justificar(cta.id, "d:" + d.f, n && n.nota); } }];
        }), [2]));

        box.appendChild(el("h2", { class: "cc-sec", text: "Movimientos del banco NO IDENTIFICADOS (" + noId.length + ")" }));
        if (!noId.length) box.appendChild(el("p", { class: "op-muted", text: "Nada: cada ingreso del banco corresponde a una venta." }));
        else box.appendChild(tabla(["Día", "Hora", "Descripción", "Referencia", "Monto", "Sin asignar", "Estado", ""], noId.map(function (b) {
            var n = o.notas[b.id];
            return [corta(b.f), b.h || "", b.d, b.r, plata(b.m), plata(b.sobrante), n ? { t: "Justificado: " + n.nota + " (" + n.por + ")", c: "is-ok" } : { t: b.parcial ? "Sobra de un depósito" : "No identificado", c: "is-warn" },
                { b: n ? "Cambiar nota" : "Justificar", fn: function () { justificar(cta.id, b.id, n && n.nota); } }];
        }), [4, 5]));
    }
    function kpi(t, v, s, c) { return el("article", { class: "op-card cc-kpi " + (c || "") }, [el("h2", { text: t }), el("p", { class: "cc-v", text: v }), el("p", { class: "op-muted", text: s })]); }
    function tabla(cabs, filas, num) {
        return el("div", { class: "cc-tablewrap" }, [el("table", { class: "op-tabla" }, [
            el("thead", {}, [el("tr", {}, cabs.map(function (t, i) { return el("th", { class: num.indexOf(i) >= 0 ? "is-n" : "", text: t }); }))]),
            el("tbody", {}, filas.map(function (f) {
                return el("tr", {}, f.map(function (x, i) {
                    var cls = num.indexOf(i) >= 0 ? "is-n" : "";
                    if (x && typeof x === "object" && x.b) return el("td", {}, [el("button", { type: "button", class: "op-btn", text: x.b, onclick: x.fn })]);
                    if (x && typeof x === "object") return el("td", { class: cls + " cc-" + (x.c || ""), text: x.t });
                    return el("td", { class: cls, text: x == null ? "" : String(x) });
                }));
            }))
        ])]);
    }

    /* ---------- hoy: qué falta cargar ---------- */
    function pintarHoy() {
        var box = $("cc-hoy"); box.textContent = "";
        if (!M.cuentas.length) return Promise.resolve();
        var ayer = sumar(hoy(), -1);
        return Promise.all(M.cuentas.map(function (c) {
            return extractos(c.id, sumar(hoy(), -40), hoy()).then(function (docs) {
                var f = docs.map(function (d) { return d.fecha; }).sort(); return { c: c, ultimo: f[f.length - 1] || "" };
            });
        })).then(function (l) {
            var faltan = l.filter(function (x) { return x.ultimo < ayer && (x.ultimo || !x.c.quieta); });   /* las quietas avisan recién cuando se les sube un extracto */
            box.appendChild(el("p", { class: "op-msg " + (faltan.length ? "is-warn" : "is-ok"), text: faltan.length
                ? "Hoy: falta subir el extracto de ayer (" + corta(ayer) + ") de " + faltan.map(function (x) { return x.c.nombre + (x.ultimo ? " (último: " + corta(x.ultimo) + ")" : " (nunca se subió)"); }).join(", ") + "."
                : "Hoy: todas las cuentas tienen el extracto de ayer cargado." }));
        }).catch(function () {});
    }

    function pintarTodo() { if (!M.desde) M.desde = M.hasta = sumar(hoy(), -1); pintarCuentas(); pintarSubir(); pintarHoy(); return conciliar(); }
    function arrancar() {
        $("cc-eyebrow").textContent = "Calistenia Company · " + (PY ? "Paraguay" : "Bolivia") + " · Contabilidad";
        msg("Cargando…");
        CMFB.listo.then(function () { return sugerir().then(cargarCuentas).then(buscarViejas); }).then(function () { msg(""); return pintarTodo(); })
            .catch(function (e) { msg(errTxt(e), "bad"); });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", arrancar); else arrancar();
})();
