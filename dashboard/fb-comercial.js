/* Herramientas comercial_* sobre Firestore (mismas reglas que el componente "comercial" del servidor).
   - Cada ATC se identifica por su usuario del ERP (id del documento en com_ejecutiva = key del usuario).
     La primera vez que un ATC entra queda registrado solo; Jefe de ATC le asigna sucursales y meta.
   - Comisión desde el 26/12/2026 (Bolivia): por cada venta cobrada en la caja de la ATC, según atc-regla.js.
   - Comisión anterior (y Paraguay hasta confirmar montos): Bs 5 por venta (monto > 0) de un cliente cuyo último contacto registrado por una ejecutiva fue
     dentro de los 15 días anteriores a la compra. Las ventas salen de listar_ventas (MCP); el cliente se
     reconoce por su clave si la venta la trae, o por su nombre. */
(function () {
    "use strict";
    if (!window.CMFB) return;
    /* Memoria corta de lecturas: en una misma carga varias herramientas piden el equipo, las gestiones y las
       comisiones anuladas; se leen una sola vez. Cualquier escritura la borra. */
    var CMFB = Object.create(window.CMFB);
    var MEMO = {};
    function memo(k, fn, ms) {
        var c = MEMO[k], t = Date.now();
        if (!c || t - c.t > (ms || 30000)) {
            var p = fn(); c = MEMO[k] = { t: t, p: p };
            p.catch(function () { if (MEMO[k] && MEMO[k].p === p) delete MEMO[k]; });
        }
        return c.p.then(function (l) { return Array.isArray(l) ? l.slice() : l; });
    }
    var LECTURA = /^comercial_(basicas|cola_resumen|confirmadas|roster|equipo|sucursales|asignaciones|ultimas_gestiones|gestiones|tareas|guiones|comisiones|resumen|mi_trabajo|campanas|pagos|fid_config|fid_contactos|fid_resultados)$/;
    CMFB.registrar = function (nombre, fn) {
        window.CMFB.registrar(nombre, LECTURA.test(nombre) ? fn : function (a, n) {
            MEMO = {};
            return Promise.resolve().then(function () { return fn(a, n); }).then(function (r) { MEMO = {}; return r; }, function (e) { MEMO = {}; throw e; });
        });
    };
    var U = CMFB.util;
    var COMISION_BS = window.CM_COMISION || 5, VENTANA_DIAS = 15;
    var CANALES = ["whatsapp", "llamada", "correo", "presencial", "otro"];
    var RESULTADOS = ["no_contesta", "interesado", "agendado", "no_interesado", "numero_errado", "ya_activo", "otro"];
    /* Cada país con sus datos: Paraguay usa las colecciones py_com_* (mismas reglas, permisos del ERP de Paraguay). */
    var col = function (n) { return U.db().collection((window.CM_PAIS === "paraguay" ? "py_" : "") + n); };
    var hoy = function () { return new Date().toISOString().slice(0, 10); };
    var norm = function (s) { return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); };
    var clave = function (s) { var k = String(s || "").trim(); if (k && !/^[A-Za-z0-9_-]{1,64}$/.test(k)) throw U.err("Usuario no válido."); return k; };
    function rango(a) {
        var h = hoy(), d = a.desde || h.slice(0, 8) + "01", f = a.hasta || h;
        if (f < d) throw U.err("hasta no puede ser anterior a desde.");
        return { desde: d, hasta: f };
    }
    function menosDias(iso, n) { var d = new Date(iso.slice(0, 10) + "T00:00:00"); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); }

    function equipo() { return memo("equipo", function () { return U.docs(col("com_ejecutiva")).then(function (l) { return U.vigentes(l); }); }); }
    /* El ATC que está usando la página. Si es la primera vez, se registra solo (sin sucursales todavía). */
    function yo() {
        var ref = col("com_ejecutiva").doc(CMFB.usuarioKey());
        return ref.get().then(function (x) {
            if (x.exists) {
                if (Number(x.data().estado) <= 0) throw U.err("Tu usuario está dado de baja en el equipo ATC. Habla con Jefe de ATC.");
                return Object.assign({ key: x.id }, x.data());
            }
            var d = { nombre: CMFB.nombre() || "ATC", key_usuario: CMFB.usuarioKey(), sucursales: [], meta_mensual: 0, estado: 1, fecha_on: U.ahora(), autoregistro: true };
            return ref.set(d).then(function () { return Object.assign({ key: ref.id }, d); });
        });
    }
    function asignaciones(keyEj) {
        /* Las asignaciones del «Plan de hoy» traen además la foto del cliente (nombre, teléfono, grupo, mensaje).
           Con keyEj (vista de la ATC) se leen solo las suyas; sin keyEj (Jefe de ATC), todas. */
        var q = keyEj ? col("com_asignacion").where("key_ejecutiva", "==", keyEj) : col("com_asignacion");
        return U.docs(q).then(function (l) { return l.filter(function (a) { return Number(a.estado == null ? 1 : a.estado) > 0; }).map(function (a) { return Object.assign({}, a, { key_cliente: a.key, key_ejecutiva: a.key_ejecutiva || null, motivo: a.motivo || null, fecha_on: a.fecha_on }); }); });
    }
    function gestionesDesde(desde) {
        return memo("gest:" + desde, function () { return U.docs(col("com_gestion").where("fecha_on", ">=", desde)).then(function (l) { return U.vigentes(l).sort(function (a, b) { return String(b.fecha_on).localeCompare(String(a.fecha_on)); }); }); });
    }

    function ultimas(lista, nombres) {
        var u = {}, cont = {};
        lista.forEach(function (g) { cont[g.key_cliente] = (cont[g.key_cliente] || 0) + 1; if (!u[g.key_cliente]) u[g.key_cliente] = g; });
        return Object.keys(u).map(function (k) { var g = u[k]; return { key_cliente: k, key_gestion: g.key, key_ejecutiva: g.key_ejecutiva, ejecutiva: nombres[g.key_ejecutiva] || g.key_ejecutiva, fecha_on: g.fecha_on, canal: g.canal, resultado: g.resultado, nota: g.nota || null, proximo_seguimiento: g.proximo_seguimiento || null, contactos: cont[k] }; });
    }
    function nombresEquipo(eq) { var n = {}; eq.forEach(function (e) { n[e.key] = e.nombre; }); return n; }
    function tareas(keyEj) {
        return U.docs(col("com_tarea")).then(function (l) {
            return U.vigentes(l).filter(function (t) { return !keyEj || !t.key_ejecutiva || t.key_ejecutiva === keyEj; })
                .sort(function (a, b) { return (a.hecha ? 1 : 0) - (b.hecha ? 1 : 0) || String(a.fecha_limite || "9").localeCompare(String(b.fecha_limite || "9")) || String(b.fecha_on).localeCompare(String(a.fecha_on)); });
        });
    }
    function guiones() { return U.docs(col("com_guion")).then(function (l) { return U.vigentes(l).sort(function (a, b) { return (a.orden || 0) - (b.orden || 0) || String(a.titulo).localeCompare(String(b.titulo)); }); }); }

    /* Ventas del período (MCP listar_ventas, paginado hasta 3.000). */
    function ventas(desde, hasta) {
        var acc = [];
        function pag(off, n) {
            return window.CM.llamar("listar_ventas", { desde: desde, hasta: hasta, limite: 200, offset: off }).then(function (r) {
                if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } }
                if (r && r.result && !r.filas) r = r.result;
                /* Una respuesta sin filas es una falla del ERP, no «cero ventas»: con plata de por medio, se avisa. */
                if (!r || !Array.isArray(r.filas)) throw U.err("El ERP no devolvió las ventas" + (r && typeof r.error === "string" ? ": " + r.error : "") + ". Tocá «Actualizar».");
                acc = acc.concat(r.filas);
                return r && r.siguiente_offset != null && n < 14 ? pag(r.siguiente_offset, n + 1) : acc;
            });
        }
        return pag(0, 0);
    }
    /* Clientes de una venta: claves y nombres normalizados. */
    function clientesDeVenta(v) {
        var claves = [], nombres = [];
        (v.clientes || []).forEach(function (c) {
            if (c && typeof c === "object") { if (c.key_usuario || c.key) claves.push(String(c.key_usuario || c.key)); if (c.cliente || c.nombre) nombres.push(norm(c.cliente || c.nombre)); }
            else if (c) { var s = String(c); if (/^[0-9a-f-]{20,}$/i.test(s)) claves.push(s); else nombres.push(norm(s)); }
        });
        if (v.key_usuario) claves.push(String(v.key_usuario));
        if (v.cliente) nombres.push(norm(v.cliente));
        return { claves: claves, nombres: nombres };
    }
    function enUTC(f) {
        if (!f || /Z$|[+-]\d\d:?\d\d$/.test(f) || f.length <= 10) return f;
        var d = new Date(f + (window.CM_PAIS === "paraguay" ? "-03:00" : "-04:00"));
        return isNaN(d) ? f : d.toISOString();
    }
    /* ---------- Regla nueva: gana por cada venta que cobra en su caja (atc-regla.js) ----------
       Las ventas anteriores al inicio de la regla se calculan como siempre; las posteriores, solo con la nueva. */
    function regla() { return (window.ATC_regla && ATC_regla.regla()) || { desde: null }; }
    function comisiones(desde, hasta, keyEj) {
        var r = regla();
        if (!r.desde || hasta < r.desde) return comisionesContacto(desde, hasta, keyEj);
        return Promise.all([desde < r.desde ? comisionesContacto(desde, menosDias(r.desde, 1), keyEj) : [], comisionesCaja(desde < r.desde ? r.desde : desde, hasta, keyEj)])
            .then(function (x) { var l = x[1].concat(x[0]); l.sin_vincular = x[1].sin_vincular; return l; });
    }
    var MESES = {};
    /* Un mes de ventas completo, en tandas de 3 páginas. Lo comparten los pedidos que llegan juntos. */
    function ventasMes(mes) {
        var c = MESES[mes], ttl = mes >= hoy().slice(0, 7) ? 90000 : 900000;
        if (c && Date.now() - c.t < ttl) return c.p;
        var pag = function (off) {
            return window.CM.llamar("listar_ventas", { desde: mes + "-01", hasta: PROMO_LOGICA.finDeMes(mes), limite: 200, offset: off }).then(function (r) {
                if (typeof r === "string") r = JSON.parse(r);
                if (r && r.result && !r.filas) r = r.result;
                if (!r || !Array.isArray(r.filas)) throw U.err("No se pudieron leer las ventas de " + mes + ".");
                return r;
            });
        };
        var p = pag(0).then(function (r) {
            var acc = r.filas, sig = r.siguiente_offset;
            function tanda(off) {
                return Promise.all([pag(off), pag(off + 200), pag(off + 400)]).then(function (l) {
                    l.forEach(function (x) { acc = acc.concat(x.filas); });
                    return l.every(function (x) { return x.siguiente_offset != null; }) && off < 20000 ? tanda(off + 600) : acc;
                });
            }
            return sig != null ? tanda(sig) : acc;
        });
        MESES[mes] = { t: Date.now(), p: p };
        p.catch(function () { if (MESES[mes] && MESES[mes].p === p) delete MESES[mes]; });
        return p;
    }
    /* Meses ya cerrados: quedan guardados en este equipo (la misma memoria que usa Rendimiento de promociones), sin nombres. */
    var BD = null;
    function bd() {
        return BD || (BD = new Promise(function (ok) {
            try { var q = indexedDB.open("cm_promociones", 1); q.onupgradeneeded = function () { q.result.createObjectStore("meses"); }; q.onsuccess = function () { ok(q.result); }; q.onerror = function () { ok(null); }; } catch (e) { ok(null); }
        }));
    }
    function guardado(k) { return bd().then(function (d) { return d && new Promise(function (ok) { var q = d.transaction("meses").objectStore("meses").get(k); q.onsuccess = function () { ok(q.result || null); }; q.onerror = function () { ok(null); }; }); }); }
    function compacta(v) {
        return { key_paquete_venta: v.key_paquete_venta || "", fecha: String(v.fecha || "").slice(0, 10), paquete: String(v.paquete || "").trim(), sucursal: String(v.sucursal || "").trim(), precio: Number(v.precio) || 0, clientes: clientesDeVenta(v).claves };
    }
    function historiaMes(mes) {
        var k = (window.CM_PAIS || "bolivia") + "|" + mes, ant = ATC_regla.mesMenos(hoy().slice(0, 7), 1);
        return guardado(k).then(function (g) {
            if (g && (mes < ant || Date.now() - g.t < 86400000)) return g.filas;
            return ventasMes(mes).then(function (l) {
                var f = l.map(compacta);
                bd().then(function (d) { if (d) d.transaction("meses", "readwrite").objectStore("meses").put({ t: Date.now(), filas: f }, k); }).catch(function () {});
                return f;
            });
        });
    }
    /* Todo lo que hace falta para calcular desde el período de «ini»: ventas de esos meses y los 12 meses anteriores. */
    function baseCaja(ini) {
        return memo("caja:" + ini, function () {
            var m0 = ini.slice(0, 7), mh = hoy().slice(0, 7), vivos = [], viejos = [], hist = {};
            for (var m = m0; m <= mh; m = ATC_regla.mesMenos(m, -1)) vivos.push(m);
            for (var i = 12; i >= 1; i--) viejos.push(ATC_regla.mesMenos(m0, i));
            var j = 0;
            function hilo() { if (j >= viejos.length) return Promise.resolve(); var q = viejos[j++]; return historiaMes(q).then(function (f) { hist[q] = f; }).then(hilo); }
            return Promise.all([Promise.all(vivos.map(ventasMes)), window.CM.llamar("listar_paquetes", {}).then(function (r) {
                if (typeof r === "string") r = JSON.parse(r);
                if (r && r.result && !r.filas) r = r.result;
                return (r && r.filas) || (Array.isArray(r) ? r : []);
            }, function () { return []; }), hilo(), hilo()]).then(function (x) {
                var act = [].concat.apply([], x[0]);
                return { ventas: act, paquetes: x[1], historia: [].concat.apply([], viejos.map(function (q) { return hist[q]; })).concat(act.map(function (v) { return Object.assign(compacta(v), { fecha: String(v.fecha || "") }); })) };
            });
        }, 60000);
    }
    function comisionesCaja(desde, hasta, keyEj) {
        var R = window.ATC_regla, r = regla(), ini = R.periodoDe(desde).desde, inicio = Date.now();
        return Promise.all([baseCaja(ini), equipo(), memo("anuladas", function () { return U.docs(col("com_comision_anulada")); }), gestionesDesde(menosDias(ini, VENTANA_DIAS))]).then(function (a) {
            var anul = {}, porCli = {}, todas = [], sin = {}, avance = {};
            a[2].forEach(function (x) { if (Number(x.estado == null ? 1 : x.estado) > 0) anul[x.key] = x; });
            a[3].forEach(function (g) { (porCli[g.key_cliente] = porCli[g.key_cliente] || []).push(g); });
            for (var per = R.periodoDe(ini); per.desde <= hasta; per = R.periodoDe(menosDias(per.hasta, -1))) {
                var c = R.comisionesPeriodo({ ventas: a[0].ventas, historia: a[0].historia, paquetes: a[0].paquetes, equipo: a[1], regla: r, periodo: per });
                todas = todas.concat(c.filas); avance = { desde: per.desde, sucursales: c.avance };
                c.sin_vincular.forEach(function (s) { var o = sin[s.cajero] || (sin[s.cajero] = { cajero: s.cajero, ventas: 0, monto: 0 }); o.ventas += s.ventas; o.monto += s.monto; });
            }
            var out = todas.filter(function (c) { var f = c.fecha_venta.slice(0, 10); return f >= desde && f <= hasta; }).map(function (c) {
                var an = anul[c.key_paquete_venta_usuario], fv = enUTC(c.fecha_venta), lim = menosDias(c.fecha_venta, VENTANA_DIAS);
                var g = c.key_cliente && (porCli[c.key_cliente] || []).filter(function (x) { return x.key_ejecutiva === c.key_ejecutiva && x.fecha_on <= fv && x.fecha_on.slice(0, 10) >= lim; })[0];
                return Object.assign(c, { fecha_contacto: g ? g.fecha_on : null, canal: g ? g.canal : null, resultado: g ? g.resultado : null, anulada: !!an, motivo_anulacion: an ? an.motivo : null, comision: an ? 0 : c.comision });
            });
            if (!keyEj) { sincronizar(out, desde); retirarAnuladas(out, desde, hasta, inicio); publicarAvance(avance); }
            if (keyEj) out = out.filter(function (c) { return c.key_ejecutiva === keyEj; });
            out.sort(function (x, y) { return String(y.fecha_venta).localeCompare(String(x.fecha_venta)); });
            out.sin_vincular = Object.keys(sin).map(function (k) { return sin[k]; }).sort(function (x, y) { return y.ventas - x.ventas; });
            return out;
        });
    }
    /* Una venta que se anuló en caja deja de venir del ERP: su comisión guardada pasa a cero. */
    function retirarAnuladas(lista, desde, hasta, inicio) {
        if (!(CMFB.tieneRolPais("jefe_atc") || CMFB.tieneRolPais("administracion"))) return;
        var hay = {}; lista.forEach(function (c) { hay[idConf(c.key_paquete_venta_usuario)] = 1; });
        U.docs(col("com_comision_conf").where("fecha_venta", ">=", desde)).then(function (ya) {
            var fuera = ya.filter(function (d) { return Number(d.regla) === 2 && !d.anulada && !hay[d.key] && String(d.fecha_venta).slice(0, 10) <= hasta && Date.parse(d.fecha_confirmacion) < inicio - 600000; });
            if (!fuera.length) return;
            var lote = U.db().batch();
            fuera.slice(0, 400).forEach(function (d) { lote.update(col("com_comision_conf").doc(d.key), { anulada: true, comision: 0, motivo_anulacion: d.tipo === "bono" ? "La sucursal ya no supera su promedio." : "La venta ya no figura en caja.", fecha_confirmacion: U.ahora() }); });
            return lote.commit();
        }).catch(function () {});
    }
    /* Cuánto va cada sucursal de su promedio (el porcentaje y cuántas ventas faltan, sin montos), para que lo vea cada ATC sin conexión al ERP. */
    var AVANCE = "";
    function publicarAvance(av) {
        if (av.desde !== ATC_regla.periodoDe(hoy()).desde) return;
        var s = {}, f = {}; Object.keys(av.sucursales).sort().forEach(function (k) { s[k] = av.sucursales[k].pct; f[k] = av.sucursales[k].faltan; });
        window.COM_vivo.avance = { desde: av.desde, sucursales: s, faltan: f };
        if (!CMFB.tieneRolPais("jefe_atc")) return;
        var t = JSON.stringify([av.desde, s, f]); if (t === AVANCE) return;
        AVANCE = t;
        col("com_config").doc("atc_bono").set({ desde: av.desde, sucursales: s, faltan: f, fecha: U.ahora() }).catch(function () { AVANCE = ""; });
    }
    /* Las comisiones de una ATC en el momento en que se confirman (sin recargar). */
    window.COM_vivo = { mias: function (key, alCambiar) {
        return col("com_comision_conf").where("key_ejecutiva", "==", key).onSnapshot(function (q) { alCambiar(q.docs.map(function (d) { return Object.assign({ key: d.id }, d.data()); })); }, function () {});
    } };
    function comisionesContacto(desde, hasta, keyEj) {
        return Promise.all([ventas(desde, hasta), gestionesDesde(menosDias(desde, VENTANA_DIAS)), equipo(), memo("anuladas", function () { return U.docs(col("com_comision_anulada")); })]).then(function (a) {
            var gest = a[1], nom = nombresEquipo(a[2]), anul = {};
            a[3].forEach(function (x) { if (Number(x.estado == null ? 1 : x.estado) > 0) anul[x.key] = x; });
            var porClave = {}, porNombre = {};
            gest.forEach(function (g) {
                (porClave[g.key_cliente] = porClave[g.key_cliente] || []).push(g);
                if (g.cliente) (porNombre[norm(g.cliente)] = porNombre[norm(g.cliente)] || []).push(g);
            });
            var out = [], sinValido = [];
            a[0].forEach(function (v) {
                var monto = Number(v.precio != null ? v.precio : v.monto) || 0;
                if (monto <= 0) return;
                /* La hora de la venta viene del ERP en hora local (Bolivia UTC-4, Paraguay UTC-3); los contactos se guardan en UTC.
                   Se pasa la venta a UTC antes de comparar, para no dejar afuera contactos de las 4 horas previas a la venta. */
                var fvLocal = String(v.fecha || v.fecha_on || "").replace(" ", "T"), fv = enUTC(fvLocal), cl = clientesDeVenta(v), cand = [];
                cl.claves.forEach(function (k) { cand = cand.concat(porClave[k] || []); });
                if (!cand.length) cl.nombres.forEach(function (n) { cand = cand.concat(porNombre[n] || []); });
                var lim = menosDias(fv, VENTANA_DIAS);
                var enVentana = cand.filter(function (x) { return x.fecha_on <= fv + (fv.length <= 10 ? "T23:59:59" : "") && x.fecha_on.slice(0, 10) >= lim; });
                /* Un contacto marcado «número equivocado» no llegó al cliente: no cuenta para la comisión. */
                var g = enVentana.filter(function (x) { return x.resultado !== "numero_errado"; })
                    .sort(function (x, y) { return String(y.fecha_on).localeCompare(String(x.fecha_on)); })[0];
                if (!g) { if (enVentana.length) sinValido.push(String(v.key_paquete_venta || v.key || fvLocal + enVentana[0].key_cliente)); return; }
                if (keyEj && g.key_ejecutiva !== keyEj) return;
                var key = String(v.key_paquete_venta || v.key || fvLocal + g.key_cliente), an = anul[key];
                out.push({ key_paquete_venta_usuario: key, fecha_venta: fvLocal, key_cliente: g.key_cliente, cliente: g.cliente || null, paquete: v.paquete, sucursal: v.sucursal, monto: monto, cajero: v.cajero || null,
                    key_ejecutiva: g.key_ejecutiva, ejecutiva: nom[g.key_ejecutiva] || g.key_ejecutiva, fecha_contacto: g.fecha_on, canal: g.canal, resultado: g.resultado,
                    anulada: !!an, motivo_anulacion: an ? an.motivo : null, comision: an ? 0 : COMISION_BS });
            });
            out.sort(function (x, y) { return String(y.fecha_venta).localeCompare(String(x.fecha_venta)); });
            if (!keyEj) sincronizar(out, desde, sinValido);
            return out;
        });
    }
    /* ---------- Comisiones confirmadas, guardadas para que cada ATC las vea sin conexión al ERP ----------
       Quien tiene las ventas del ERP (Jefe de ATC o Administración) deja confirmadas en com_comision_conf las
       comisiones que calculó; cada ATC lee solo las suyas desde ahí (aviso «¡Se cerró!» y «Confirmadas»). */
    var CAMPOS_CONF = ["fecha_venta", "key_cliente", "cliente", "paquete", "sucursal", "monto", "key_ejecutiva", "ejecutiva", "fecha_contacto", "canal", "anulada", "motivo_anulacion", "comision", "cajero", "tipo", "regla"];
    function idConf(k) { return String(k).replace(/\//g, "-").slice(0, 300); }
    function sincronizar(lista, desde, sinValido) {
        sinValido = sinValido || [];
        if (!(lista.length || sinValido.length) || !(CMFB.tieneRolPais("jefe_atc") || CMFB.tieneRolPais("administracion"))) return;
        U.docs(col("com_comision_conf").where("fecha_venta", ">=", String(desde).slice(0, 10))).then(function (ya) {
            var previo = {}; ya.forEach(function (d) { previo[d.key] = d; });
            /* Ventas confirmadas antes por un contacto que hoy no vale (número equivocado): quedan sin comisión. */
            var quitar = sinValido.filter(function (k) { var p = previo[idConf(k)]; return p && p.comision !== 0; });
            if (quitar.length) {
                var lq = U.db().batch();
                quitar.slice(0, 400).forEach(function (k) { lq.update(col("com_comision_conf").doc(idConf(k)), { anulada: true, comision: 0, motivo_anulacion: "El único contacto fue «número equivocado»: no cuenta para la comisión.", fecha_confirmacion: U.ahora() }); });
                lq.commit().catch(function () {});
            }
            var cambios = lista.filter(function (c) {
                var p = previo[idConf(c.key_paquete_venta_usuario)];
                return !p || p.anulada !== c.anulada || p.comision !== c.comision || p.key_ejecutiva !== c.key_ejecutiva || (c.tipo && p.tipo !== c.tipo) || (c.cajero && p.cajero !== c.cajero);
            });
            for (var i = 0; i < cambios.length; i += 400) {
                var lote = U.db().batch();
                cambios.slice(i, i + 400).forEach(function (c) {
                    var d = { key_paquete_venta_usuario: String(c.key_paquete_venta_usuario), fecha_confirmacion: U.ahora(), key_usuario_registro: CMFB.usuarioKey() };
                    CAMPOS_CONF.forEach(function (k) { d[k] = c[k] == null ? null : c[k]; });
                    lote.set(col("com_comision_conf").doc(idConf(c.key_paquete_venta_usuario)), d);
                });
                lote.commit().catch(function () {});
            }
        }).catch(function () {});
    }
    function comisionesConfirmadas(keyEj, desde, hasta) {
        return U.docs(col("com_comision_conf").where("key_ejecutiva", "==", keyEj)).then(function (l) {
            return l.filter(function (c) { var f = String(c.fecha_venta || "").slice(0, 10); return f >= desde && f <= hasta; })
                .sort(function (x, y) { return String(y.fecha_venta).localeCompare(String(x.fecha_venta)); });
        });
    }

    /* ---------- lectura ---------- */
    CMFB.registrar("comercial_equipo", function () { return equipo().then(function (l) { return { filas: l }; }); });
    CMFB.registrar("comercial_sucursales", function () { return U.sucursales().then(function (l) { return { filas: l.map(function (s) { return { descripcion: s }; }) }; }); });
    /* Resumen de la última vuelta de las listas del día (lo escribe functions/auto.js «basicas»). */
    CMFB.registrar("comercial_basicas", function () { return col("com_config").doc("basicas").get().then(function (d) { return { data: d.exists ? d.data() : null }; }); });
    CMFB.registrar("comercial_asignaciones", function () { return asignaciones().then(function (l) { return { filas: l }; }); });
    CMFB.registrar("comercial_ultimas_gestiones", function () {
        return Promise.all([gestionesDesde(menosDias(hoy(), 366)), equipo()]).then(function (a) { return { filas: ultimas(a[0], nombresEquipo(a[1])) }; });
    });
    CMFB.registrar("comercial_gestiones", function (a) {
        var r = rango(a);
        return Promise.all([gestionesDesde(r.desde), equipo()]).then(function (x) {
            var nom = nombresEquipo(x[1]);
            return { filas: x[0].filter(function (g) { return g.fecha_on.slice(0, 10) <= r.hasta && (!a.key_ejecutiva || g.key_ejecutiva === a.key_ejecutiva) && (!a.key_cliente || g.key_cliente === a.key_cliente); })
                .map(function (g) { return Object.assign({}, g, { ejecutiva: nom[g.key_ejecutiva] || g.key_ejecutiva }); }) };
        });
    });
    CMFB.registrar("comercial_tareas", function (a) {
        return Promise.all([tareas(a.key_ejecutiva || ""), equipo()]).then(function (x) {
            var nom = nombresEquipo(x[1]);
            return { filas: x[0].filter(function (t) { return a.incluir_hechas !== false || !t.hecha; }).map(function (t) { return Object.assign({}, t, { ejecutiva: t.key_ejecutiva ? nom[t.key_ejecutiva] || t.key_ejecutiva : null }); }) };
        });
    });
    CMFB.registrar("comercial_guiones", function () { return guiones().then(function (l) { return { filas: l }; }); });
    CMFB.registrar("comercial_comisiones", function (a) { var r = rango(a); return comisiones(r.desde, r.hasta, a.key_ejecutiva).then(function (l) { return { filas: l, sin_vincular: l.sin_vincular || [], comision_por_venta: COMISION_BS, ventana_dias: VENTANA_DIAS }; }); });
    CMFB.registrar("comercial_resumen", function (a) {
        var r = rango(a), h = hoy();
        return Promise.all([equipo(), gestionesDesde(menosDias(h, 366)), tareas(""), comisiones(r.desde, r.hasta)]).then(function (x) {
            var eq = x[0], gest = x[1], ult = ultimas(gest, {}), ts = x[2], com = x[3];
            return { filas: eq.map(function (e) {
                var g = gest.filter(function (y) { return y.key_ejecutiva === e.key && y.fecha_on.slice(0, 10) >= r.desde && y.fecha_on.slice(0, 10) <= r.hasta; });
                var cl = {}; g.forEach(function (y) { cl[y.key_cliente] = 1; });
                var c = com.filter(function (y) { return y.key_ejecutiva === e.key; });
                return { key_ejecutiva: e.key, nombre: e.nombre, sucursales: e.sucursales || [], meta_mensual: e.meta_mensual || 0,
                    gestiones: g.length, contactados: Object.keys(cl).length,
                    interesados: g.filter(function (y) { return y.resultado === "interesado" || y.resultado === "agendado"; }).length,
                    no_contesta: g.filter(function (y) { return y.resultado === "no_contesta"; }).length,
                    seguimientos_vencidos: ult.filter(function (u) { return u.key_ejecutiva === e.key && u.proximo_seguimiento && u.proximo_seguimiento < h; }).length,
                    tareas_pendientes: ts.filter(function (t) { return !t.hecha && (!t.key_ejecutiva || t.key_ejecutiva === e.key); }).length,
                    ventas: c.filter(function (y) { return !y.anulada && y.tipo !== "bono"; }).length, bono: c.reduce(function (s, y) { return s + (y.tipo === "bono" ? y.comision : 0); }, 0), comision: c.reduce(function (s, y) { return s + y.comision; }, 0), comisiones_anuladas: c.filter(function (y) { return y.anulada; }).length };
            }), sin_vincular: com.sin_vincular || [], regla: regla().desde && r.hasta >= regla().desde ? regla() : null, comision_por_venta: COMISION_BS, ventana_dias: VENTANA_DIAS };
        });
    });
    /* Honorario fijo mensual de las ATC (com_config/atc_fijo). El monto lo carga la Jefa o Dirección en «Cómo gano»; no va en el código. */
    function honorario() { return col("com_config").doc("atc_fijo").get().then(function (d) { return (d.exists && Number(d.data().monto)) || 0; }, function () { return 0; }); }
    CMFB.registrar("comercial_mi_trabajo", function (a) {
        var r = rango(a);
        return yo().then(function (e) {
            /* Las comisiones de la ATC salen de las confirmadas (las deja el tablero del Jefe de ATC con las ventas
               del ERP): la ATC no necesita conexión con Calistenia. */
            var com = comisionesConfirmadas(e.key, r.desde, r.hasta).catch(function () { return null; });
            return Promise.all([equipo(), asignaciones(e.key), gestionesDesde(menosDias(hoy(), 366)), tareas(e.key), guiones(), com,
                col("com_config").doc("atc_bono").get().then(function (d) { return d.exists ? d.data() : null; }, function () { return null; }), honorario()]).then(function (x) {
                var nom = nombresEquipo(x[0]), todas = x[5];
                var mias = todas ? todas.filter(function (c) { return c.key_ejecutiva === e.key; }) : null;
                var ranking = null;   // el puesto en el equipo ya no se muestra a la ATC
                x[5] = mias;
                return { data: { ejecutiva: e, ranking: ranking, equipo: x[0], asignaciones: x[1].filter(function (a) { return a.key_ejecutiva === e.key; }), ultimas_gestiones: ultimas(x[2], nom),
                    tareas: x[3].map(function (t) { return Object.assign({}, t, { ejecutiva: t.key_ejecutiva ? nom[t.key_ejecutiva] : null }); }),
                    guiones: x[4], avance_bono: x[6], fijo: x[7], comisiones: x[5] || [], comisiones_sin_datos: x[5] === null, comision_por_venta: COMISION_BS, ventana_dias: VENTANA_DIAS } };
            });
        });
    });

    /* ---------- escritura: Atención al Cliente ---------- */
    /* Planilla de ATC por sucursal (la carga el Jefe de ATC): con ella, cada ATC queda en su sucursal sola
       la primera vez que entra. Se guarda en Firestore (no en el código, que es público). */
    /* Ventas confirmadas (comisiones) desde una fecha: para el tablero del CRM (muro, Dirección, Jefe de ATC). */
    CMFB.registrar("comercial_confirmadas", function (a) {
        var d = String(a.desde || menosDias(hoy(), 30)).slice(0, 10);
        /* La ATC solo puede leer las suyas: si la consulta de todo el equipo no se deja, se leen las propias. */
        return U.docs(col("com_comision_conf").where("fecha_venta", ">=", d)).catch(function () {
            return U.docs(col("com_comision_conf").where("key_ejecutiva", "==", CMFB.usuarioKey())).then(function (l) { return l.filter(function (c) { return String(c.fecha_venta || "") >= d; }); });
        }).then(function (l) { return { filas: l }; });
    });
    CMFB.registrar("comercial_roster", function () {
        return col("com_config").doc("atc_sucursales").get().then(function (x) {
            return quitadas().then(function (q) { return { filas: (x.exists && x.data().filas) || [], quitadas: q }; });
        });
    });
    CMFB.registrar("comercial_roster_guardar", function (a) {
        var filas = (Array.isArray(a.filas) ? a.filas : []).slice(0, 300).map(function (f) {
            return { sucursal: String(f.sucursal || "").trim().slice(0, 120), nombre: String(f.nombre || "").trim().slice(0, 120) };
        }).filter(function (f) { return f.sucursal && f.nombre; });
        return col("com_config").doc("atc_sucursales").set({ filas: filas, fecha_edicion: U.ahora(), key_usuario_registro: CMFB.usuarioKey() })
            .then(function () { return { estado: "exito", n: filas.length }; });
    });
    CMFB.registrar("comercial_ejecutiva_guardar", function (a) {
        var d = a.data || {}, k = clave(d.key || d.key_usuario);
        if (!k) throw U.err("Falta el ATC.");
        var suc = (Array.isArray(d.sucursales) ? d.sucursales : []).map(function (s) { return String(s).trim(); }).filter(Boolean);
        if (suc.some(function (s) { return s.length > 120; })) throw U.err("Nombre de sucursal no válido.");
        var ej = { nombre: U.txt(d, "nombre", 120, true), telefono: U.txt(d, "telefono", 40, false), sucursales: suc,
            meta_mensual: Math.max(0, Math.min(10000, parseInt(d.meta_mensual, 10) || 0)), estado: Number(d.estado) === 0 ? 0 : 1, key_usuario: k,
            fecha_edicion: U.ahora(), key_usuario_registro: CMFB.usuarioKey() };
        var ref = col("com_ejecutiva").doc(k);
        return ref.get().then(function (x) {
            if (!x.exists) throw U.err("Ese ATC todavía no ingresó al centro de mando.");
            /* Si se le vuelve a dar una sucursal que se le había quitado, vale de nuevo. */
            var antes = (x.data().sucursales || []).map(norm), q = {};
            suc.forEach(function (s) { if (antes.indexOf(norm(s)) < 0) q[k + "|" + s] = firebase.firestore.FieldValue.delete(); });
            return ref.set(ej, { merge: true }).then(function () { if (Object.keys(q).length) return col("com_config").doc("plan_quitadas").set({ quitadas: q }, { merge: true }); });
        }).then(function () { return { estado: "exito", data: Object.assign({ key: k }, ej) }; });
    });
    /* ---------- ATC por sucursal: sacar una y poner otra ----------
       a = { sucursal, sale (key), entra (key), nombre (alguien que todavía no ingresó), mudar (true = deja sus otras sucursales) }.
       Los clientes de quien sale pasan a quien entra o, si no entra nadie, se reparten entre las otras ATC de la sucursal; si no queda
       ninguna, esperan a la próxima que se ponga. Lo que cada una ya contactó queda registrado a su nombre. */
    function quitadas() { return col("com_config").doc("plan_quitadas").get().then(function (q) { return (q.exists && q.data().quitadas) || {}; }); }
    CMFB.registrar("comercial_atc_sucursal", function (a) {
        var suc = U.txt(a, "sucursal", 120, true), sale = a.sale ? clave(a.sale) : null, entra = a.entra ? clave(a.entra) : null, nombre = U.txt(a, "nombre", 120, false), ahora = U.ahora(), yoK = CMFB.usuarioKey();
        var P = window.ATC_puestos, FV = firebase.firestore.FieldValue;
        if (!sale && !entra && !nombre) throw U.err("Elegí a quién poner o a quién sacar.");
        if (sale && sale === entra) throw U.err("Es la misma persona.");
        return Promise.all([U.docs(col("com_ejecutiva")), quitadas(), col("com_config").doc("atc_sucursales").get(), asignaciones()]).then(function (x) {
            var r = P.cambiar({ equipo: x[0], quitadas: x[1], planilla: (x[2].exists && x[2].data().filas) || [], asignaciones: x[3], sucursal: suc, sale: sale, entra: entra, nombre: nombre, mudar: a.mudar === true });
            if (r.error) throw U.err(r.error);
            var b = U.db().batch(), q = {};
            Object.keys(r.equipo).forEach(function (k) { b.set(col("com_ejecutiva").doc(k), Object.assign({ fecha_edicion: ahora, key_usuario_registro: yoK }, r.equipo[k]), { merge: true }); });
            r.quitar.forEach(function (o) { q[o.key + "|" + o.sucursal] = { key_ejecutiva: o.key, sucursal: o.sucursal, fecha: ahora, por: yoK }; });
            r.devolver.forEach(function (k) { q[k] = FV.delete(); });
            if (Object.keys(q).length) b.set(col("com_config").doc("plan_quitadas"), { quitadas: q }, { merge: true });
            if (r.planilla) b.set(col("com_config").doc("atc_sucursales"), { filas: r.planilla, fecha_edicion: ahora, key_usuario_registro: yoK });
            var i = 0;
            function uno(m) { var d = { key_ejecutiva: m.a, fecha_edicion: ahora, pasado_de: m.de }; if (m.lista_n) d.lista_n = m.lista_n; return col("com_asignacion").doc(m.id).set(d, { merge: true }); }
            function tanda() { if (i >= r.mover.length) return Promise.resolve(); var p = r.mover.slice(i, i + 10); i += 10; return Promise.all(p.map(uno)).then(tanda); }
            return b.commit().then(tanda).then(function () { return { estado: "exito", data: { pasados: r.mover.length, esperan: r.esperan } }; });
        });
    });
    /* Jefa de ATC (com_config/atc_jefa): la asigna Administración. Si todavía no hay nadie, queda quien dirige al equipo al abrir su módulo
       (con el permiso de Jefe de ATC y sin ser Dirección ni Administración). */
    CMFB.registrar("comercial_jefa_asegurar", function () {
        if (!CMFB.tieneRolPais("jefe_atc") || CMFB.tieneRolPais("direccion") || CMFB.tieneRolPais("administracion")) return Promise.resolve({ estado: "exito" });
        var r = col("com_config").doc("atc_jefa");
        return r.get().then(function (d) { if (d.exists && d.data().key) return; return r.set({ key: CMFB.usuarioKey(), nombre: CMFB.nombre() || "Jefa de ATC", por: CMFB.usuarioKey(), fecha: U.ahora() }); }).then(function () { return { estado: "exito" }; });
    });
    CMFB.registrar("comercial_asignar", function (a) {
        var k = U.txt(a, "key_cliente", 120, true), ej = a.key_ejecutiva ? clave(a.key_ejecutiva) : null;
        if (/[/]/.test(k)) throw U.err("El cliente no es válido.");
        var previo = ej ? col("com_ejecutiva").doc(ej).get().then(function (x) { if (!x.exists || Number(x.data().estado) <= 0) throw U.err("Ese ATC no existe o está dado de baja."); }) : Promise.resolve();
        return previo.then(function () { return col("com_asignacion").doc(k).set({ key_ejecutiva: ej, motivo: U.txt(a, "motivo", 300, false), estado: 1, fecha_on: U.ahora(), key_usuario_registro: CMFB.usuarioKey() }); })
            .then(function () { return { estado: "exito" }; });
    });
    /* Plan de hoy: asigna una lista completa a una ATC (una sucursal, lista 1 o 2). Cada cliente queda con su foto
       (nombre, teléfono, grupo, dato, promoción y mensaje de WhatsApp) para que la ATC trabaje sin depender del MCP.
       Con reemplazar, la lista anterior de esa ATC en esa sucursal se da de baja (sus contactos registrados quedan). */
    CMFB.registrar("comercial_plan_asignar", function (a) {
        var ej = clave(a.key_ejecutiva), suc = U.txt(a, "sucursal", 120, true), n = Math.min(30, Math.max(1, parseInt(a.lista_n, 10) || 1));   // una lista por ATC de la sucursal
        var nota = U.txt(a, "nota", 600, false), lote = U.ahora(), clientes = Array.isArray(a.clientes) ? a.clientes : [];
        if (!ej) throw U.err("Elige la ATC.");
        if (!clientes.length) throw U.err("La lista está vacía.");
        /* Hasta 40 clientes por ATC (atc-cupo.js). */
        if (clientes.length > 40) throw U.err("Cada ATC recibe hasta 40 clientes. Actualizá la página y volvé a asignar.");
        /* La foto de cada cliente se RECORTA (no se rechaza): un teléfono con varios números o un mensaje largo
           no puede tirar abajo la lista entera de la sucursal. */
        function rec(c, campo, max) { var v = c[campo]; if (v == null) return null; var s = String(v).trim(); return s ? s.slice(0, max) : null; }
        var vistos = {}, docs = [];
        clientes.forEach(function (c) {
            var k = String(c.key_cliente == null ? "" : c.key_cliente).trim().replace(/\//g, "-").slice(0, 120);
            if (!k) throw U.err("Hay un cliente sin identificador en la lista (" + (rec(c, "cliente", 80) || "sin nombre") + ").");
            if (k === "." || k === ".." || /^__.*__$/.test(k)) throw U.err("Cliente no válido: " + k);
            if (vistos[k]) return;   // repetido en la lista: una sola vez
            vistos[k] = 1;
            docs.push({ id: k, d: { key_ejecutiva: ej, motivo: "Plan de hoy · " + (rec(c, "grupo_titulo", 120) || ""), estado: 1, fecha_on: lote, key_usuario_registro: CMFB.usuarioKey(),
                lote: lote, lista_n: n, sucursal: suc, orden: Number(c.orden) || 0, nota_jefa: nota,
                cliente: rec(c, "cliente", 200), telefono: rec(c, "telefono", 40), grupo: rec(c, "grupo", 20), grupo_n: Number(c.grupo_n) || null,
                grupo_titulo: rec(c, "grupo_titulo", 120), dato: rec(c, "dato", 200), promo: rec(c, "promo", 300), mensaje: rec(c, "mensaje", 1000),
                campana_id: rec(c, "campana_id", 80), paquete_key: rec(c, "paquete_key", 120), paquete_nombre: rec(c, "paquete_nombre", 200), correo: correoValido(rec(c, "correo", 120)) } });
        });
        var nuevos = {}; docs.forEach(function (x) { nuevos[x.id] = 1; });
        /* Si a esta ATC se le quitó la lista de la sucursal, no se le asigna sola; si la Jefa la elige a mano (elegida), vale de nuevo. */
        var devolver = [];
        return col("com_config").doc("plan_quitadas").get().then(function (q) {
            var qu = (q.exists && q.data().quitadas) || {};
            devolver = Object.keys(qu).filter(function (k) { var i = k.indexOf("|"); return k.slice(0, i) === ej && norm(k.slice(i + 1)) === norm(suc); });
            if (devolver.length && a.elegida !== true) throw U.err("A esta ATC se la sacó de " + suc + ". Si le querés dar la lista igual, elegila en la columna «ATC» de esa sucursal.");
            return col("com_ejecutiva").doc(ej).get();
        }).then(function (x) {
            if (!x.exists || Number(x.data().estado) <= 0) throw U.err("Esa ATC no está en el equipo o está dada de baja.");
            if (a.reemplazar === false) return [];
            return col("com_asignacion").where("key_ejecutiva", "==", ej).get().then(function (s) {
                return s.docs.filter(function (d) { var v = d.data(); return v.lote && Number(v.estado) > 0 && v.sucursal === suc && !v.vence && !nuevos[d.id]; }).map(function (d) { return d.id; });
            });
        }).then(function (viejos) {
            var ops = viejos.map(function (id) { return { id: id, baja: true }; }).concat(docs), i = 0;
            function escribir(b, o) { var r = col("com_asignacion").doc(o.id); if (o.baja) b.set(r, { estado: 0, fecha_edicion: lote }, { merge: true }); else b.set(r, o.d); }   // las listas del día (campo «vence») no se reemplazan
            /* Si Firebase rechaza la tanda (límite de verificaciones de reglas por tanda), se escribe de a uno, 8 a la vez. */
            function deAUno(lista) {
                var j = 0;
                function sig() { if (j >= lista.length) return Promise.resolve(); var o = lista[j++], b = U.db().batch(); escribir(b, o); return b.commit().then(sig); }
                return Promise.all([sig(), sig(), sig(), sig(), sig(), sig(), sig(), sig()]);
            }
            function tanda() {
                if (i >= ops.length) return Promise.resolve();
                var parte = ops.slice(i, i + 400), b = U.db().batch();
                parte.forEach(function (o) { escribir(b, o); });
                i += 400;
                return b.commit().catch(function (e) { if (parte.length > 1 && e && e.code === "permission-denied") return deAUno(parte); throw e; }).then(tanda);
            }
            /* Campañas con paquete exclusivo: se guarda quiénes quedan habilitados para comprarlo (para el control de caja). */
            var camp = {};
            docs.forEach(function (x) { var d = x.d; if (!d.campana_id || !d.paquete_key) return;
                var c = camp[d.campana_id] || (camp[d.campana_id] = { grupo: d.grupo, titulo: d.grupo_titulo, paquete_key: d.paquete_key, paquete_nombre: d.paquete_nombre, promo: d.promo, claves: [], nombres: [] });
                c.claves.push(x.id); if (d.cliente) c.nombres.push(norm(d.cliente)); });
            var FV = firebase.firestore.FieldValue;
            var pc = Object.keys(camp).reduce(function (p, id) {
                var c = camp[id];
                return p.then(function () { return col("com_campana").doc(id).set({ grupo: c.grupo, titulo: c.titulo, paquete_key: c.paquete_key, paquete_nombre: c.paquete_nombre, promo: c.promo,
                    fecha: id.slice(0, 10), estado: 1, fecha_edicion: lote, key_usuario_registro: CMFB.usuarioKey(),
                    clientes: FV.arrayUnion.apply(FV, c.claves), nombres: c.nombres.length ? FV.arrayUnion.apply(FV, c.nombres) : FV.arrayUnion("") }, { merge: true }); });
            }, Promise.resolve());
            return tanda().then(function () { return pc; }).then(function () {
                if (!devolver.length) return;
                var q = {}; devolver.forEach(function (k) { q[k] = FV.delete(); });
                return col("com_config").doc("plan_quitadas").set({ quitadas: q }, { merge: true });
            }).then(function () { return { estado: "exito", data: { asignados: docs.length, dados_de_baja: viejos.length, lote: lote } }; });
        });
    });
    /* Correo del cliente: viene de su ficha del ERP al asignar la lista, o lo carga la ATC / el Jefe a mano. */
    function correoValido(v) { var t = String(v || "").trim().toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t) && t.length <= 120 ? t : null; }
    CMFB.registrar("comercial_correo_guardar", function (a) {
        var k = U.txt(a, "key_cliente", 120, true), c = correoValido(a.correo);
        if (/[/]/.test(k)) throw U.err("El cliente no es válido.");
        if (!c) throw U.err("Ese correo no es válido (ej.: nombre@gmail.com).");
        return col("com_asignacion").doc(k).update({ correo: c, correo_por: CMFB.usuarioKey(), fecha_correo: U.ahora() }).then(function () { return { estado: "exito", data: { correo: c } }; });
    });

    /* ---------- Cola automática por sucursal ----------
       Al asignar el Plan de hoy, los clientes de los grupos tildados que no entraron en las listas quedan en
       com_cola, en el mismo orden de prioridad. Cuando una ATC termina su lista, su pantalla toma sola la tanda
       siguiente de su sucursal (comercial_cola_tomar). Cada cliente lo toma una sola ATC: las reglas exigen que
       el cliente siga libre en la cola en el mismo momento en que se lo asigna. */
    var COLA_MAX = 3000;
    CMFB.registrar("comercial_cola_guardar", function (a) {
        var suc = U.txt(a, "sucursal", 120, true), tanda = Math.min(40, Math.max(5, parseInt(a.tanda, 10) || 40)), lote = U.ahora();
        var clientes = (Array.isArray(a.clientes) ? a.clientes : []).slice(0, COLA_MAX);
        function rec(c, campo, max) { var v = c[campo]; if (v == null) return null; var t = String(v).trim(); return t ? t.slice(0, max) : null; }
        var vistos = {}, docs = [];
        clientes.forEach(function (c, i) {
            var k = String(c.key_cliente == null ? "" : c.key_cliente).trim().replace(/\//g, "-").slice(0, 120);
            if (!k || k === "." || k === ".." || /^__.*__$/.test(k) || vistos[k]) return; vistos[k] = 1;
            docs.push({ id: k, d: { sucursal: suc, orden: i, tanda: tanda, estado: 1, tomado_por: null, lote: lote, nota_jefa: U.txt(a, "nota", 600, false),
                cliente: rec(c, "cliente", 200), telefono: rec(c, "telefono", 40), grupo: rec(c, "grupo", 20), grupo_n: Number(c.grupo_n) || null, grupo_titulo: rec(c, "grupo_titulo", 120),
                dato: rec(c, "dato", 200), promo: rec(c, "promo", 300), mensaje: rec(c, "mensaje", 1000), campana_id: rec(c, "campana_id", 80), paquete_key: rec(c, "paquete_key", 120), paquete_nombre: rec(c, "paquete_nombre", 200),
                correo: correoValido(rec(c, "correo", 120)), key_usuario_registro: CMFB.usuarioKey() } });
        });
        var nuevos = {}; docs.forEach(function (x) { nuevos[x.id] = 1; });
        /* La cola anterior de la sucursal se reemplaza: lo que no se tomó y no está en la nueva se da de baja. */
        return col("com_cola").where("sucursal", "==", suc).get().then(function (q) {
            var viejos = q.docs.filter(function (d) { return Number(d.data().estado) > 0 && !nuevos[d.id]; }).map(function (d) { return d.id; });
            var ops = viejos.map(function (id) { return { id: id, baja: true }; }).concat(docs), i = 0;
            function tanda400() {
                if (i >= ops.length) return Promise.resolve();
                var b = U.db().batch(); ops.slice(i, i + 400).forEach(function (o) { var r = col("com_cola").doc(o.id); if (o.baja) b.set(r, { estado: 0, fecha_baja: lote }, { merge: true }); else b.set(r, o.d); });
                i += 400; return b.commit().then(tanda400);
            }
            return tanda400().then(function () { return { estado: "exito", data: { en_cola: docs.length, dados_de_baja: viejos.length } }; });
        });
    });
    CMFB.registrar("comercial_cola_resumen", function () {
        return U.docs(col("com_cola").where("estado", "==", 1)).then(function (l) {
            var por = {}; l.forEach(function (c) { por[c.sucursal] = (por[c.sucursal] || 0) + 1; });
            return { filas: Object.keys(por).map(function (k) { return { sucursal: k, en_cola: por[k] }; }) };
        });
    });
    CMFB.registrar("comercial_cola_tomar", function (args) {
        /* cupo = cuántos le faltan a la ATC para llegar a los 40 del día. */
        var ayudar = !!(args && args.ayudar), cupo = args && args.cupo != null ? Math.max(0, Math.min(40, parseInt(args.cupo, 10) || 0)) : 40;
        return yo().then(function (e) {
            var sucs = (e.sucursales || []).filter(Boolean);
            if (!sucs.length && !ayudar) return { estado: "exito", data: { tomados: 0, sin_sucursal: true } };
            var ahora = U.ahora(), tomados = 0, sucTomada = null;
            /* Primera sucursal de la ATC que tenga clientes en cola. */
            var porSuc = sucs.reduce(function (p, suc) {
                return p.then(function (lista) {
                    if (lista && lista.length) return lista;
                    return col("com_cola").where("sucursal", "==", suc).get().then(function (q) {
                        var l = q.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }).filter(function (c) { return Number(c.estado) === 1 && !c.tomado_por; })
                            .sort(function (x, y) { return (x.orden || 0) - (y.orden || 0); });
                        if (l.length) sucTomada = suc;
                        return l;
                    });
                });
            }, Promise.resolve(null));
            /* Ayudar a otra sucursal: si en las suyas ya no queda nadie, toma una tanda corta de la sucursal con más clientes esperando. */
            if (ayudar) porSuc = porSuc.then(function (lista) {
                if (lista && lista.length) return lista;
                var mias = {}; sucs.forEach(function (s) { mias[String(s).toLowerCase().trim()] = 1; });
                return col("com_cola").where("estado", "==", 1).get().then(function (q) {
                    var por = {};
                    q.docs.forEach(function (d) { var c = Object.assign({ id: d.id }, d.data()); if (c.tomado_por || mias[String(c.sucursal || "").toLowerCase().trim()]) return; (por[c.sucursal] = por[c.sucursal] || []).push(c); });
                    var mejor = Object.keys(por).sort(function (a, b) { return por[b].length - por[a].length; })[0];
                    if (!mejor) return [];
                    sucTomada = mejor;
                    return por[mejor].sort(function (x, y) { return (x.orden || 0) - (y.orden || 0); }).map(function (c) { return Object.assign({}, c, { tanda: Math.min(20, Number(c.tanda) || 20) }); });
                });
            });
            return porSuc.then(function (lista) {
                lista = lista || [];
                var tanda = lista.length ? Math.min(cupo, Number(lista[0].tanda) || 40) : 0, cand = lista.slice(0, tanda + 20), j = 0, reservados = 0;
                /* De a uno: si otra ATC lo tomó un instante antes, las reglas lo rechazan y se pasa al siguiente. */
                function sig() {
                    if (reservados >= tanda || j >= cand.length) return Promise.resolve();
                    reservados++;
                    var c = cand[j++], b = U.db().batch();
                    b.set(col("com_asignacion").doc(c.id), { key_ejecutiva: e.key, motivo: "Cola automática · " + (c.grupo_titulo || ""), estado: 1, fecha_on: ahora, key_usuario_registro: e.key,
                        lote: ahora, lista_n: 1, sucursal: c.sucursal, orden: c.orden || 0, nota_jefa: c.nota_jefa || null, cliente: c.cliente || null, telefono: c.telefono || null,
                        grupo: c.grupo || null, grupo_n: c.grupo_n || null, grupo_titulo: c.grupo_titulo || null, dato: c.dato || null, promo: c.promo || null, mensaje: c.mensaje || null,
                        campana_id: c.campana_id || null, paquete_key: c.paquete_key || null, paquete_nombre: c.paquete_nombre || null, correo: c.correo || null, auto: true });
                    b.update(col("com_cola").doc(c.id), { estado: 0, tomado_por: e.key, fecha_tomado: ahora });
                    return b.commit().then(function () { tomados++; }, function () { reservados--; }).then(sig);
                }
                return Promise.all([sig(), sig(), sig(), sig()]).then(function () { return { estado: "exito", data: { tomados: tomados, sucursal: sucTomada, ayuda: ayudar && sucs.map(function (s) { return String(s).toLowerCase().trim(); }).indexOf(String(sucTomada || "").toLowerCase().trim()) < 0, quedan: Math.max(0, lista.length - tomados) } }; });
            });
        });
    });
    /* Plan de hoy: quita a una ATC su lista de una sucursal. */
    /* Sacar un cliente de la lista de una ATC, o pasarlo a otra ATC (solo Jefe de ATC). */
    CMFB.registrar("comercial_lista_quitar", function (a) {
        var k = U.txt(a, "key_cliente", 120, true);
        if (/[/]/.test(k)) throw U.err("El cliente no es válido.");
        return col("com_asignacion").doc(k).set({ estado: 0, fecha_edicion: U.ahora(), key_usuario_edicion: CMFB.usuarioKey() }, { merge: true }).then(function () { return { estado: "exito" }; });
    });
    CMFB.registrar("comercial_lista_pasar", function (a) {
        var k = U.txt(a, "key_cliente", 120, true), ej = clave(a.key_ejecutiva);
        if (/[/]/.test(k) || !ej) throw U.err("Datos no válidos.");
        return col("com_ejecutiva").doc(ej).get().then(function (x) {
            if (!x.exists || Number(x.data().estado) <= 0) throw U.err("Esa ATC no existe o está dada de baja.");
            return col("com_asignacion").doc(k).set({ key_ejecutiva: ej, fecha_edicion: U.ahora(), key_usuario_edicion: CMFB.usuarioKey() }, { merge: true });
        }).then(function () { return { estado: "exito" }; });
    });
    CMFB.registrar("comercial_plan_quitar", function (a) {
        var ej = clave(a.key_ejecutiva), suc = U.txt(a, "sucursal", 120, true), ahora = U.ahora();
        return col("com_asignacion").where("key_ejecutiva", "==", ej).get().then(function (s) {
            var ids = s.docs.filter(function (d) { var v = d.data(); return v.lote && Number(v.estado) > 0 && v.sucursal === suc; }).map(function (d) { return d.id; });
            var b = U.db().batch(); ids.slice(0, 450).forEach(function (id) { b.set(col("com_asignacion").doc(id), { estado: 0, fecha_edicion: ahora }, { merge: true }); });
            /* La baja queda guardada: al armar un plan nuevo no se le vuelve a dar esa sucursal a la ATC. */
            return (ids.length ? b.commit() : Promise.resolve()).then(function () { return col("com_config").doc("plan_quitadas").set({ quitadas: (function () { var o = {}; o[ej + "|" + suc] = { key_ejecutiva: ej, sucursal: suc, fecha: ahora, por: CMFB.usuarioKey() }; return o; })() }, { merge: true }); })
                .then(function () { return { estado: "exito", data: { quitados: Math.min(ids.length, 450) } }; });
        });
    });
    /* Campañas con paquete exclusivo y control de caja: ventas del paquete a clientes de la lista (bien)
       y a personas que NO estaban en ninguna lista habilitada (alerta). */
    CMFB.registrar("comercial_campanas", function (a) {
        var r = rango(a);
        return Promise.all([U.docs(col("com_campana")), U.docs(col("com_asignacion")), ventas(r.desde, r.hasta), equipo()]).then(function (x) {
            var camps = x[0].filter(function (c) { return Number(c.estado == null ? 1 : c.estado) > 0 && c.paquete_key; });
            var nom = nombresEquipo(x[3]), asig = {};
            x[1].forEach(function (s0) { if (s0.campana_id) (asig[s0.campana_id] = asig[s0.campana_id] || []).push(s0); });
            var porPaquete = {};
            camps.forEach(function (c) {
                var k = c.paquete_key, pp = porPaquete[k] || (porPaquete[k] = { claves: {}, nombres: {}, nombre: norm(c.paquete_nombre) });
                (c.clientes || []).forEach(function (q) { pp.claves[q] = c.key; }); (c.nombres || []).forEach(function (q) { pp.nombres[q] = c.key; });
            });
            var nombrePaq = {}; Object.keys(porPaquete).forEach(function (k) { nombrePaq[porPaquete[k].nombre] = k; });
            var vendidas = {}, alertas = [];
            x[2].forEach(function (v) {
                var k = v.key_paquete && porPaquete[v.key_paquete] ? v.key_paquete : nombrePaq[norm(v.paquete)];
                if (!k) return;
                var pp = porPaquete[k], cl = clientesDeVenta(v), campana = null;
                cl.claves.forEach(function (q) { if (pp.claves[q]) campana = pp.claves[q]; });
                if (!campana) cl.nombres.forEach(function (q) { if (pp.nombres[q]) campana = pp.nombres[q]; });
                var fila = { fecha: String(v.fecha || v.fecha_on || "").slice(0, 16), paquete: v.paquete, sucursal: v.sucursal, monto: Number(v.precio != null ? v.precio : v.monto) || 0,
                    cliente: (v.clientes || []).map(function (q) { return typeof q === "string" ? q : q.cliente; }).filter(Boolean).join(", "),
                    cajero: v.cajero || v.usuario || v.vendedor || null };
                if (campana) (vendidas[campana] = vendidas[campana] || []).push(fila); else alertas.push(fila);
            });
            var filas = camps.map(function (c) {
                var l = asig[c.key] || [], porEj = {};
                l.forEach(function (q) { var e = porEj[q.key_ejecutiva] || (porEj[q.key_ejecutiva] = { ejecutiva: nom[q.key_ejecutiva] || q.key_ejecutiva || "—", clientes: 0 }); e.clientes++; });
                return { key: c.key, fecha: c.fecha, titulo: c.titulo, paquete: c.paquete_nombre, promo: c.promo, habilitados: (c.clientes || []).length,
                    vendidas: (vendidas[c.key] || []).length, ventas: vendidas[c.key] || [], atc: Object.keys(porEj).map(function (k) { return porEj[k]; }) };
            }).sort(function (p, q) { return String(q.fecha).localeCompare(String(p.fecha)); });
            return { filas: filas, alertas: alertas.sort(function (p, q) { return String(q.fecha).localeCompare(String(p.fecha)); }) };
        });
    });
    /* Pagos de comisiones: el Jefe de ATC (o Administración) marca como pagada la comisión confirmada de una semana. */
    CMFB.registrar("comercial_pagos", function () { return U.docs(col("com_pago")).then(function (l) { return { filas: U.vigentes(l) }; }); });
    CMFB.registrar("comercial_pago_registrar", function (a) {
        var ej = clave(a.key_ejecutiva), semana = U.txt(a, "semana", 10, true), monto = Number(a.monto), ventas = parseInt(a.ventas, 10) || 0;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(semana)) throw U.err("Semana no válida.");
        if (!(monto > 0)) throw U.err("Monto no válido.");
        return col("com_pago").doc(ej + "_" + semana).set({ key_ejecutiva: ej, semana: semana, monto: monto, ventas: ventas, estado: 1, fecha_on: U.ahora(), pagado_por: CMFB.usuarioKey() })
            .then(function () { return { estado: "exito" }; });
    });
    CMFB.registrar("comercial_tarea_guardar", function (a) {
        var d = a.data || {}, ej = d.key_ejecutiva ? clave(d.key_ejecutiva) : null;
        var t = { titulo: U.txt(d, "titulo", 200, true), indicaciones: U.txt(d, "indicaciones", 4000, false), prioridad: U.opcion(d, "prioridad", ["alta", "normal", "baja"], "normal"),
            fecha_limite: U.fecha(d, "fecha_limite", false), key_ejecutiva: ej };
        if (d.key) return col("com_tarea").doc(String(d.key)).update(Object.assign(t, { fecha_edicion: U.ahora() })).then(function () { return { estado: "exito", data: { key: d.key } }; });
        var ref = col("com_tarea").doc();
        return ref.set(Object.assign(t, { hecha: false, fecha_hecha: null, comentario_cierre: null, estado: 1, fecha_on: U.ahora(), key_usuario_registro: CMFB.usuarioKey() })).then(function () { return { estado: "exito", data: { key: ref.id } }; });
    });
    CMFB.registrar("comercial_tarea_eliminar", function (a) { return col("com_tarea").doc(U.txt(a, "key", 64, true)).update({ estado: 0 }).then(function () { return { estado: "exito" }; }); });
    CMFB.registrar("comercial_guion_guardar", function (a) {
        var d = a.data || {};
        var g = { lista: U.opcion(d, "lista", ["antiguos", "vencidos", "por_vencer", "en_riesgo", "otro"], "antiguos"), titulo: U.txt(d, "titulo", 200, true),
            guion_llamada: U.txt(d, "guion_llamada", 4000, false), mensaje_whatsapp: U.txt(d, "mensaje_whatsapp", 1000, false), oferta: U.txt(d, "oferta", 300, false), orden: parseInt(d.orden, 10) || 0 };
        if (d.key) return col("com_guion").doc(String(d.key)).update(g).then(function () { return { estado: "exito", data: { key: d.key } }; });
        var ref = col("com_guion").doc();
        return ref.set(Object.assign(g, { estado: 1, fecha_on: U.ahora(), key_usuario_registro: CMFB.usuarioKey() })).then(function () { return { estado: "exito", data: { key: ref.id } }; });
    });
    CMFB.registrar("comercial_guion_eliminar", function (a) { return col("com_guion").doc(U.txt(a, "key", 64, true)).update({ estado: 0 }).then(function () { return { estado: "exito" }; }); });
    CMFB.registrar("comercial_comision_anular", function (a) {
        var k = U.txt(a, "key_paquete_venta_usuario", 120, true), ref = col("com_comision_anulada").doc(k);
        return ref.get().then(function (x) {
            if (x.exists && Number(x.data().estado) > 0) throw U.err("Esa comisión ya está anulada.");
            return ref.set({ motivo: U.txt(a, "motivo", 300, true), estado: 1, fecha_on: U.ahora(), key_usuario_registro: CMFB.usuarioKey() });
        }).then(function () { return { estado: "exito" }; });
    });
    CMFB.registrar("comercial_comision_restaurar", function (a) { return col("com_comision_anulada").doc(U.txt(a, "key_paquete_venta_usuario", 120, true)).update({ estado: 0 }).then(function () { return { estado: "exito" }; }); });

    /* ---------- escritura: ejecutiva ---------- */
    CMFB.registrar("comercial_gestion_registrar", function (a) {
        return yo().then(function (e) {
            var prox = U.fecha(a, "proximo_seguimiento", false);
            if (prox && prox < hoy()) throw U.err("El próximo seguimiento no puede ser en el pasado.");
            var g = { key_ejecutiva: e.key, key_cliente: U.txt(a, "key_cliente", 120, true), cliente: U.txt(a, "cliente", 200, false), sucursal: U.txt(a, "sucursal", 120, false),
                lista: U.opcion(a, "lista", ["antiguos", "vencidos", "por_vencer", "en_riesgo", "otro"], "antiguos"), canal: U.opcion(a, "canal", CANALES, null, true),
                resultado: U.opcion(a, "resultado", RESULTADOS, null, true), nota: U.txt(a, "nota", 2000, false), proximo_seguimiento: prox, estado: 1, fecha_on: U.ahora() };
            var ref = col("com_gestion").doc();
            return ref.set(g).then(function () { return { estado: "exito", data: Object.assign({ key: ref.id }, g) }; });
        });
    });
    /* ---------- Seguimiento de clientes activos (solo Jefe de ATC) ----------
       Listas de clientes que todavía tienen plan (renovar, no vinieron, en riesgo): las trabaja la Jefa de ATC, nunca
       las ATC. Van aparte de com_gestion para no mezclarse con las comisiones de las ATC.
       com_fid_config/{lista}: promo y paquete exclusivo de cada lista (el mensaje lo escribe la Jefa en cada cliente).
       com_fid_contacto/{auto}: cada contacto (resultado, motivo, nota). Las ventas del ERP dicen quién renovó. */
    var FID_LISTAS = ["renovar_hoy", "renovar_semana", "nunca", "riesgo"];
    var FID_RES = ["renueva", "lo_piensa", "no_contesta", "no_renueva", "numero_errado"];
    var FID_MOTIVOS = ["horario", "precio", "salud", "viaje_trabajo", "experiencia", "se_mudo", "otro_gimnasio", "motivacion", "otro"];
    var FID_VENTANA = 30;   // compra dentro de los 30 días del contacto = renovó gracias al seguimiento
    CMFB.registrar("comercial_fid_config", function () { return U.docs(col("com_fid_config")).then(function (l) { return { filas: l }; }); });
    CMFB.registrar("comercial_fid_config_guardar", function (a) {
        var lista = U.opcion(a, "lista", FID_LISTAS, null, true);
        var d = { mensaje: U.txt(a, "mensaje", 1200, false) || "", promo: U.txt(a, "promo", 300, false), paquete_key: U.txt(a, "paquete_key", 120, false), paquete_nombre: U.txt(a, "paquete_nombre", 200, false),
            fecha_edicion: U.ahora(), key_usuario_edicion: CMFB.usuarioKey(), editado_por: (CMFB.nombre() || "").slice(0, 120) || null };
        return col("com_fid_config").doc(lista).set(d).then(function () { return { estado: "exito", data: Object.assign({ key: lista }, d) }; });
    });
    CMFB.registrar("comercial_fid_contactos", function (a) {
        var desde = U.fecha(a, "desde", false) || menosDias(hoy(), 90);
        return U.docs(col("com_fid_contacto").where("fecha_on", ">=", desde)).then(function (l) { return { filas: U.vigentes(l).sort(function (x, y) { return String(y.fecha_on).localeCompare(String(x.fecha_on)); }) }; });
    });
    CMFB.registrar("comercial_fid_registrar", function (a) {
        var res = U.opcion(a, "resultado", FID_RES, null, true);
        var g = { lista: U.opcion(a, "lista", FID_LISTAS, null, true), key_cliente: U.txt(a, "key_cliente", 120, true), cliente: U.txt(a, "cliente", 200, false), telefono: U.txt(a, "telefono", 40, false),
            sucursal: U.txt(a, "sucursal", 120, false), paquete_actual: U.txt(a, "paquete_actual", 200, false), fecha_fin: U.fecha(a, "fecha_fin", false),
            canal: U.opcion(a, "canal", CANALES, "whatsapp"), resultado: res, motivo: U.opcion(a, "motivo", FID_MOTIVOS, null), nota: U.txt(a, "nota", 2000, false),
            paquete_ofrecido: U.txt(a, "paquete_ofrecido", 200, false), estado: 1, fecha_on: U.ahora(), key_usuario_registro: CMFB.usuarioKey(), registrado_por: (CMFB.nombre() || "").slice(0, 120) || null };
        var ref = col("com_fid_contacto").doc();
        return ref.set(g).then(function () { return { estado: "exito", data: Object.assign({ key: ref.id }, g) }; });
    });
    /* Habilita a los clientes de una lista para el paquete exclusivo (queda en Campañas, con el control de caja). */
    CMFB.registrar("comercial_fid_habilitar", function (a) {
        var lista = U.opcion(a, "lista", FID_LISTAS, null, true), pk = U.txt(a, "paquete_key", 120, true), mes = hoy().slice(0, 7);
        var cl = (Array.isArray(a.clientes) ? a.clientes : []).slice(0, 3000).map(function (c) { return { k: String(c.key_cliente || "").trim().replace(/\//g, "-").slice(0, 120), n: norm(c.cliente) }; }).filter(function (c) { return c.k; });
        if (!cl.length) return { estado: "exito", data: { habilitados: 0 } };
        var FV = firebase.firestore.FieldValue, id = mes + "-fid-" + lista + "-" + pk.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
        return col("com_campana").doc(id).set({ grupo: "fid_" + lista, titulo: "Seguimiento Jefa de ATC · " + U.txt(a, "titulo", 120, false), paquete_key: pk, paquete_nombre: U.txt(a, "paquete_nombre", 200, false),
            promo: U.txt(a, "promo", 300, false), fecha: hoy(), estado: 1, fecha_edicion: U.ahora(), key_usuario_registro: CMFB.usuarioKey(),
            clientes: FV.arrayUnion.apply(FV, cl.map(function (c) { return c.k; })), nombres: FV.arrayUnion.apply(FV, cl.map(function (c) { return c.n; }).filter(Boolean).concat([""])) }, { merge: true })
            .then(function () { return { estado: "exito", data: { habilitados: cl.length, campana: id } }; });
    });
    /* Cómo nos fue: cada contacto con su compra (si la hubo) dentro de los 30 días siguientes. */
    CMFB.registrar("comercial_fid_resultados", function (a) {
        var r = rango(a), hastaV = hoy();
        return Promise.all([U.docs(col("com_fid_contacto").where("fecha_on", ">=", r.desde)), ventas(r.desde, hastaV), U.docs(col("com_fid_config"))]).then(function (x) {
            var cont = U.vigentes(x[0]).filter(function (c) { return String(c.fecha_on).slice(0, 10) <= r.hasta; });
            var paqEx = {}; x[2].forEach(function (c) { if (c.paquete_key) paqEx[c.key] = { key: c.paquete_key, nombre: norm(c.paquete_nombre) }; });
            var porClave = {}, porNombre = {};
            x[1].forEach(function (v) {
                if (!(Number(v.precio != null ? v.precio : v.monto) > 0)) return;
                var cl = clientesDeVenta(v);
                cl.claves.forEach(function (k) { (porClave[k] = porClave[k] || []).push(v); });
                cl.nombres.forEach(function (n) { (porNombre[n] = porNombre[n] || []).push(v); });
            });
            /* Por cliente y lista vale el primer contacto del período (el que abrió la conversación). */
            var primero = {};
            cont.slice().sort(function (p, q) { return String(p.fecha_on).localeCompare(String(q.fecha_on)); }).forEach(function (c) { var k = c.lista + "|" + c.key_cliente; if (!primero[k]) primero[k] = c; });
            var filas = cont.map(function (c) {
                var p = primero[c.lista + "|" + c.key_cliente], desde = String(p.fecha_on).slice(0, 10), tope = menosDias(desde, -FID_VENTANA);
                var cand = (porClave[c.key_cliente] || []); if (!cand.length && c.cliente) cand = porNombre[norm(c.cliente)] || [];
                var v = cand.filter(function (y) { var f = String(y.fecha || y.fecha_on || "").slice(0, 10); return f >= desde && f <= tope; })
                    .sort(function (y, z) { return String(y.fecha).localeCompare(String(z.fecha)); })[0];
                var ex = paqEx[c.lista];
                return Object.assign({}, c, { primer_contacto: p.key === c.key, compro: !!v, fecha_compra: v ? String(v.fecha || "").slice(0, 10) : null, paquete_comprado: v ? v.paquete : null,
                    monto_compra: v ? Number(v.precio != null ? v.precio : v.monto) || 0 : 0, cajero: v ? v.cajero || null : null,
                    con_exclusivo: !!(v && ex && (v.key_paquete === ex.key || norm(v.paquete) === ex.nombre)) });
            });
            return { filas: filas, ventana_dias: FID_VENTANA };
        });
    });

    CMFB.registrar("comercial_tarea_completar", function (a) {
        var k = U.txt(a, "key", 64, true), hecha = a.hecha !== false;
        return yo().then(function (e) {
            var ref = col("com_tarea").doc(k);
            return ref.get().then(function (x) {
                if (!x.exists || Number(x.data().estado) <= 0 || (x.data().key_ejecutiva && x.data().key_ejecutiva !== e.key)) throw U.err("La tarea no existe o no es tuya.");
                return ref.update({ hecha: hecha, fecha_hecha: hecha ? U.ahora() : null, comentario_cierre: U.txt(a, "comentario", 2000, false) });
            });
        }).then(function () { return { estado: "exito" }; });
    });
})();
