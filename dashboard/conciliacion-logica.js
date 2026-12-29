/* =====================================================================================================
   Conciliación bancaria · lógica pura (sin pantalla), probada en pruebas/conciliacion.test.js.
   - leerExtracto(filas): toma las filas de un Excel o CSV del banco (cualquier banco) y detecta solo la fila de títulos
     y las columnas: fecha, descripción, referencia, crédito/abono, débito/cargo (o un solo «monto» con signo) y saldo.
   - esperados(ventas, tipo): de las ventas del ERP saca lo que TENDRÍA que llegar a esa cuenta: una por venta para
     transferencia, QR y tarjeta; para efectivo, una por sucursal y día (el depósito del cierre de caja).
   - conciliar(esperados, creditos): cruza uno a uno (mismo monto, fecha del banco entre 1 día antes y N días después) y
     después por grupo (un solo depósito del banco que junta todo lo de un día o de una sucursal en un día).
     Devuelve lo conciliado, lo cobrado que NO llegó al banco y lo que llegó al banco sin venta, con totales por día.
   Nada de esto guarda datos de clientes en el repositorio: todo se calcula en el navegador.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var TIPOS = { transferencia: "Transferencias", qr: "QR", tarjeta: "Tarjeta", efectivo: "Efectivo (depósitos)", cupos: "Cupos (QR + tarjeta) y efectivo" };
    /* Días que el banco puede tardar en mostrar el ingreso, según el medio. */
    var DIAS = { transferencia: 2, qr: 2, tarjeta: 4, efectivo: 4, cupos: 2, otra: 4 };
    /* Tarjeta: el banco abona el lote del día menos la comisión. Se acepta hasta este % menos. */
    var COMISION_TARJETA = 0.06;

    function sinTildes(s) { return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim(); }
    function r2(n) { return Math.round(n * 100) / 100; }
    function tipoDeNombre(n) {
        var s = sinTildes(n);
        if (/transf/.test(s)) return "transferencia";
        if (/\bqr\b|gananet/.test(s)) return "qr";
        if (/tarjeta|pos\b/.test(s)) return "tarjeta";
        if (/diario|efectivo|deposito/.test(s)) return "efectivo";
        return "";
    }

    /* Cuentas de banco del plan contable del ERP nuevo: las que cuelgan de «Bancos…» en el activo. Quedan afuera las creadas solo para
       pasar lo del sistema antiguo. Las que su nombre dice qué cobros reciben se cruzan con las ventas; el resto («otra»), con lo que
       el ERP anotó en esa cuenta. tipos: formas de cobro del ERP; la cuenta que no tiene ninguna va al final, como «quieta». */
    function cuentasERP(plan, tipos) {
        var usa = {}, padres = (plan || []).filter(function (c) { return c.tipo === "ACTIVO" && /^bancos/.test(sinTildes(c.descripcion)); }).map(function (c) { return c.codigo + "."; });
        (tipos || []).forEach(function (t) { if (t.key_cuenta_contable) usa[t.key_cuenta_contable] = 1; });
        return (plan || []).filter(function (c) {
            return c.estado !== 0 && padres.some(function (p) { return String(c.codigo).indexOf(p) === 0; }) && !/sistema antiguo/.test(sinTildes(c.descripcion)) &&
                !plan.some(function (x) { return String(x.codigo).indexOf(c.codigo + ".") === 0; });
        }).map(function (c) {
            var t = tipoDeNombre(c.descripcion);
            return { id: "erp-" + String(c.codigo).replace(/[^0-9A-Za-z]+/g, "-"), codigo: c.codigo, nombre: String(c.descripcion).trim().slice(0, 80), tipo: t || "otra", usd: /\busd\b|dolar/.test(sinTildes(c.descripcion)), quieta: !t && !usa[c.key], erp: true };
        }).sort(function (a, b) { return (a.quieta ? 1 : 0) - (b.quieta ? 1 : 0) || a.codigo.localeCompare(b.codigo); });
    }
    /* Cuentas del sistema anterior, tal como quedaron guardadas («FASSIL · DIARIOS»…). */
    function esVieja(c) { return !/^erp-/.test(c.id || "") && /^(BANCO GANADERO|FASSIL|BANCO UNION|BANCO UNIÓN) · /.test(c.nombre || ""); }
    function nombreTipo(t) { return TIPOS[t] || "Lo anotado en el ERP"; }
    /* Ingresos del libro mayor de una cuenta, con la misma forma que «esperados». Lo anulado o revertido se descuenta del ingreso del mismo
       monto más cercano hacia atrás. La glosa dice el medio: «Cobro venta a … – Tarjeta de Debito (Gs 1.000)». */
    function esperadosMayor(movs, usd) {
        var D = usd ? "debe_me" : "debe", H = usd ? "haber_me" : "haber", vistos = {};
        var l = (movs || []).filter(function (m) { return Number(m[D]) > 0; }).map(function (m) {
            var g = String(m.glosa || ""), x = / – ([^–]+?) \([^()]*\)\s*$/.exec(g), med = x ? x[1].trim() : g.slice(0, 60), k = "m:" + m.codigo + "|" + m[D];
            vistos[k] = (vistos[k] || 0) + 1;
            return { id: vistos[k] > 1 ? k + "#" + vistos[k] : k, f: String(m.fecha || "").slice(0, 10), h: "", suc: med, m: r2(Number(m[D])), n: 1, quien: m.codigo || "", paq: String(m.descripcion_asiento || g), tar: !!x && /tarjeta/.test(sinTildes(med)) };
        });
        (movs || []).filter(function (m) { return Number(m[H]) > 0 && /anula|reverti/.test(sinTildes((m.glosa || "") + " " + (m.descripcion_asiento || ""))); }).forEach(function (m) {
            var f = String(m.fecha || "").slice(0, 10), mejor = -1;
            l.forEach(function (e, i) { if (Math.abs(e.m - Number(m[H])) < 0.005 && e.f <= f && (mejor < 0 || e.f >= l[mejor].f)) mejor = i; });
            if (mejor >= 0) l.splice(mejor, 1);
        });
        return l.sort(function (a, b) { return a.f.localeCompare(b.f); });
    }

    /* «1.234,56», «1,234.56», «-500», «(500)», «Bs 1.200», 1234.5 → número. */
    function numero(v) {
        if (typeof v === "number") return isFinite(v) ? v : null;
        var s = String(v == null ? "" : v).trim();
        if (!s) return null;
        var neg = /^\(.*\)$/.test(s) || /-\s*$/.test(s) || /^-/.test(s.replace(/[^\d,.\-()]/g, ""));
        s = s.replace(/[^\d,.]/g, "");
        if (!s) return null;
        var c = s.lastIndexOf(","), p = s.lastIndexOf(".");
        if (c >= 0 && p >= 0) s = c > p ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");   /* 1.234,56 · 1,234.56 */
        else if (c >= 0 || p >= 0) {
            var sep = c >= 0 ? "," : ".", partes = s.split(sep);
            /* Un solo tipo de separador: si se repite o deja 3 cifras al final es de miles (1.200 · 1,200,000); si no, decimal. */
            if (partes.length > 2 || partes[partes.length - 1].length === 3) s = partes.join("");
            else s = partes.join(".");
        }
        var n = parseFloat(s);
        return isFinite(n) ? (neg ? -n : n) : null;
    }
    /* «15/12/2026», «15-12-26», «2026-12-15», «15/12/2026 10:22», número de serie de Excel → «2026-12-15». */
    function fechaISO(v) {
        if (v instanceof Date && !isNaN(v)) return v.getFullYear() + "-" + ("0" + (v.getMonth() + 1)).slice(-2) + "-" + ("0" + v.getDate()).slice(-2);
        if (typeof v === "number" && v > 30000 && v < 80000) { var d = new Date(Math.round((v - 25569) * 86400000)); return d.toISOString().slice(0, 10); }
        var s = String(v == null ? "" : v).trim(), m;
        if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) return m[1] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[3]).slice(-2);
        if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/))) {
            var a = m[3].length === 2 ? "20" + m[3] : m[3];
            if (Number(m[2]) > 12 || Number(m[1]) > 31) return "";
            return a + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2);
        }
        return "";
    }
    function hora(v) { var m = String(v == null ? "" : v).match(/(\d{1,2}):(\d{2})/); return m ? ("0" + m[1]).slice(-2) + ":" + m[2] : ""; }

    var COLS = {
        fecha: /^(fecha|fec\.?|fecha (de )?(transaccion|movimiento|operacion|proceso)|date)\b/,
        hora: /^hora\b/,
        desc: /(descripcion|concepto|glosa|detalle|referencia del movimiento|transaccion|motivo|observacion|nombre|ordenante|remitente)/,
        ref: /(referencia|nro\.?|numero|n°|documento|comprobante|cod(igo)?\.? ?(trans|op)|id\b)/,
        credito: /(credito|abono|haber|deposito|ingreso)s?\b/,
        debito: /(debito|cargo|debe|retiro|egreso)s?\b/,
        monto: /^(monto|importe|valor|amount)\b/,
        saldo: /^saldo/
    };
    /* Busca la fila de títulos (la primera con «fecha» y alguna columna de monto) y a qué columna va cada dato. */
    function columnas(filas) {
        for (var i = 0; i < Math.min(filas.length, 40); i++) {
            var f = (filas[i] || []).map(sinTildes), c = {};
            f.forEach(function (t, j) {
                if (!t) return;
                if (c.fecha == null && COLS.fecha.test(t)) { c.fecha = j; return; }
                if (c.hora == null && COLS.hora.test(t)) { c.hora = j; return; }
                if (c.saldo == null && COLS.saldo.test(t)) { c.saldo = j; return; }
                if (c.credito == null && COLS.credito.test(t)) { c.credito = j; return; }
                if (c.debito == null && COLS.debito.test(t)) { c.debito = j; return; }
                if (c.monto == null && COLS.monto.test(t)) { c.monto = j; return; }
                if (c.desc == null && COLS.desc.test(t)) { c.desc = j; return; }
                if (c.ref == null && COLS.ref.test(t)) { c.ref = j; return; }
            });
            if (c.fecha != null && (c.credito != null || c.monto != null)) { c.fila = i; return c; }
        }
        return null;
    }
    /* Filas del archivo → movimientos { f: fecha, h: hora, d: descripción, r: referencia, m: monto (+ ingreso, − salida), s: saldo }. */
    function leerExtracto(filas, cols) {
        var c = cols || columnas(filas || []);
        if (!c) return { error: "No encontré la fila de títulos del extracto (tiene que tener «Fecha» y «Crédito», «Abono» o «Monto»).", movs: [] };
        var movs = [], ign = 0;
        for (var i = c.fila + 1; i < filas.length; i++) {
            var r = filas[i] || [], f = fechaISO(r[c.fecha]);
            if (!f) { if (r.some(function (x) { return String(x == null ? "" : x).trim(); })) ign++; continue; }
            var m = null;
            if (c.credito != null || c.debito != null) {
                var cr = c.credito != null ? numero(r[c.credito]) : null, db = c.debito != null ? numero(r[c.debito]) : null;
                if (cr) m = Math.abs(cr); else if (db) m = -Math.abs(db);
                else if (c.monto != null) m = numero(r[c.monto]);
            } else m = numero(r[c.monto]);
            if (m == null || m === 0) continue;
            movs.push({ f: f, h: c.hora != null ? hora(r[c.hora]) : hora(r[c.fecha]), d: String(c.desc != null ? r[c.desc] || "" : "").trim().slice(0, 160),
                r: String(c.ref != null ? r[c.ref] || "" : "").trim().slice(0, 60), m: r2(m), s: c.saldo != null ? numero(r[c.saldo]) : null });
        }
        return { movs: movs, columnas: c, ignoradas: ign, error: movs.length ? "" : "El archivo no tiene movimientos con fecha y monto." };
    }

    /* CSV o TXT del banco: detecta el separador (; , tabulación o |) y respeta las comillas. */
    function leerCSV(texto) {
        var t = String(texto || "").replace(/^﻿/, ""), lineas = t.split(/\r?\n/).slice(0, 30);
        var sep = [";", ",", "\t", "|"].map(function (s) { return [s, lineas.reduce(function (a, l) { return a + (l.split(s).length - 1); }, 0)]; })
            .sort(function (a, b) { return b[1] - a[1]; })[0][0];
        var filas = [], fila = [], celda = "", q = false;
        for (var i = 0; i < t.length; i++) {
            var ch = t[i];
            if (q) { if (ch === '"') { if (t[i + 1] === '"') { celda += '"'; i++; } else q = false; } else celda += ch; continue; }
            if (ch === '"') q = true;
            else if (ch === sep) { fila.push(celda); celda = ""; }
            else if (ch === "\n" || ch === "\r") { if (ch === "\r" && t[i + 1] === "\n") i++; fila.push(celda); filas.push(fila); fila = []; celda = ""; }
            else celda += ch;
        }
        if (celda || fila.length) { fila.push(celda); filas.push(fila); }
        return filas;
    }

    /* Lo que tendría que llegar a una cuenta de este tipo, según las ventas del ERP (filas de listar_ventas). */
    function esperados(ventas, tipo) {
        var out = [];
        if (tipo === "efectivo") {
            var g = {};
            (ventas || []).forEach(function (v) {
                var e = Number(v.pagos && v.pagos.efectivo) || 0; if (e <= 0) return;
                var dia = String(v.fecha || "").slice(0, 10), k = dia + "|" + (v.sucursal || "");
                if (!g[k]) g[k] = { id: "e:" + k, f: dia, suc: v.sucursal || "", m: 0, n: 0, quien: v.cajero || "" };
                g[k].m = r2(g[k].m + e); g[k].n++;
            });
            Object.keys(g).sort().forEach(function (k) { out.push(g[k]); });
            return out;
        }
        (ventas || []).forEach(function (v) {
            var m = Number(v.pagos && v.pagos[tipo]) || 0; if (m <= 0) return;
            out.push({ id: "v:" + (v.key_paquete_venta || out.length), f: String(v.fecha || "").slice(0, 10), h: hora(v.fecha), suc: v.sucursal || "", m: r2(m), n: 1,
                quien: v.cajero || "", paq: v.paquete || "", cli: ((v.clientes || [])[0] || {}).nombre || "" });
        });
        return out.sort(function (a, b) { return (a.f + a.h).localeCompare(b.f + b.h); });
    }

    function dias(a, b) { return Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000); }
    /* Identificador estable de un ingreso del banco (no depende del período elegido): así la nota de justificación lo encuentra siempre. */
    function idBanco(b, vistos) { var k = "b:" + b.f + "|" + b.m + "|" + (b.r || b.h || "") + "|" + String(b.d || "").slice(0, 24); vistos[k] = (vistos[k] || 0) + 1; return vistos[k] > 1 ? k + "#" + vistos[k] : k; }

    /* Cruce. esperados: [{id,f,m,...}], creditos: movimientos del banco con m > 0 (los demás se ignoran). */
    function conciliar(esp, banco, tipo, opt) {
        opt = opt || {};
        var max = opt.dias != null ? opt.dias : (DIAS[tipo] || 2), tolPct = tipo === "tarjeta" ? COMISION_TARJETA : 0;
        var E = (esp || []).map(function (e) { return Object.assign({}, e, { ok: false }); });
        var vistos = {}, B = (banco || []).filter(function (b) { return b.m > 0; }).map(function (b) { return Object.assign({ id: idBanco(b, vistos) }, b, { ok: false }); });
        var pares = [], grupos = [];
        /* 1) uno a uno: mismo monto, la fecha del banco más cercana dentro de la ventana */
        E.forEach(function (e) {
            var mejor = null, md = 99;
            B.forEach(function (b) {
                if (b.ok || Math.abs(b.m - e.m) > 0.005) return;
                var d = dias(e.f, b.f); if (d < -1 || d > max) return;
                var ad = Math.abs(d) + (d < 0 ? 0.5 : 0);
                if (ad < md) { md = ad; mejor = b; }
            });
            if (mejor) { mejor.ok = e.ok = true; pares.push({ e: e, b: mejor }); }
        });
        /* 2) por grupo: un depósito del banco = lo que quedó de un día (o de una sucursal en un día). Tarjeta: con comisión. */
        /* En una cuenta que recibe de todo, la comisión se acepta solo si el grupo entero es de tarjeta. */
        function tol(g) { return tolPct || (g.every(function (e) { return e.tar; }) ? COMISION_TARJETA : 0); }
        function cuadra(total, b, t) { return b.m <= total + 0.005 && b.m >= total * (1 - t) - 0.005; }
        B.forEach(function (b) {
            if (b.ok) return;
            var porDia = {}, porSuc = {};
            E.forEach(function (e) {
                if (e.ok) return; var d = dias(e.f, b.f); if (d < -1 || d > max) return;
                (porSuc[e.f + "|" + e.suc] = porSuc[e.f + "|" + e.suc] || []).push(e);
                (porDia[e.f] = porDia[e.f] || []).push(e);
            });
            var cands = Object.keys(porSuc).map(function (k) { return porSuc[k]; }).concat(Object.keys(porDia).map(function (k) { return porDia[k]; }));
            cands.sort(function (x, y) { return dias(x[0].f, b.f) - dias(y[0].f, b.f) || x.length - y.length; });
            for (var i = 0; i < cands.length; i++) {
                var g = cands[i]; var tg = tol(g); if (g.length < 2 && tg === 0) continue;
                var t = r2(g.reduce(function (a, e) { return a + e.m; }, 0));
                if (g.every(function (e) { return !e.ok; }) && cuadra(t, b, tg)) {
                    g.forEach(function (e) { e.ok = true; }); b.ok = true;
                    grupos.push({ b: b, es: g, total: t, comision: r2(t - b.m) }); break;
                }
            }
        });
        var faltan = E.filter(function (e) { return !e.ok; }), sobran = B.filter(function (b) { return !b.ok; });
        /* Totales por día (día de la venta para lo esperado; día del banco para lo que llegó). */
        var D = {};
        function dia(f) { return D[f] = D[f] || { dia: f, esperado: 0, banco: 0, conciliado: 0, faltan: 0, sobran: 0, comision: 0 }; }
        E.forEach(function (e) { dia(e.f).esperado = r2(dia(e.f).esperado + e.m); });
        B.forEach(function (b) { dia(b.f).banco = r2(dia(b.f).banco + b.m); });
        pares.forEach(function (p) { dia(p.e.f).conciliado = r2(dia(p.e.f).conciliado + p.e.m); });
        grupos.forEach(function (g) { g.es.forEach(function (e) { dia(e.f).conciliado = r2(dia(e.f).conciliado + e.m); }); dia(g.es[0].f).comision = r2(dia(g.es[0].f).comision + g.comision); });
        faltan.forEach(function (e) { dia(e.f).faltan = r2(dia(e.f).faltan + e.m); });
        sobran.forEach(function (b) { dia(b.f).sobran = r2(dia(b.f).sobran + b.m); });
        var porDia = Object.keys(D).sort().reverse().map(function (k) { return D[k]; });
        var tot = { esperado: 0, banco: 0, conciliado: 0, faltan: 0, sobran: 0, comision: 0 };
        porDia.forEach(function (d) { Object.keys(tot).forEach(function (k) { tot[k] = r2(tot[k] + d[k]); }); });
        tot.pct = tot.esperado ? Math.round(tot.conciliado / tot.esperado * 1000) / 10 : null;
        return { pares: pares, grupos: grupos, faltan: faltan, sobran: sobran, porDia: porDia, total: tot };
    }

    /* Un ítem «faltante» todavía puede llegar si es muy reciente: no se marca como alerta hasta pasada la ventana. */
    function vencido(e, hoy, tipo) { return dias(e.f, hoy) > (DIAS[tipo] || 2); }

    /* =================================================================================================
       Cupos (pasarela de QR y tarjeta) + efectivo, DÍA POR DÍA. Reglas del director (15/12/2026):
       - Cupos cobra 0,8 % sobre QR y 1,8 % sobre tarjeta y deposita lo del día D el día hábil siguiente (D+1; si cae en fin de
         semana o feriado, el primer hábil). Depósito esperado = QR × 0,992 + tarjeta × 0,982.
       - El efectivo NO llega por Cupos: queda PENDIENTE hasta que aparezca un depósito en efectivo; se asigna al día de venta
         (por la fecha que diga la glosa, si la dice; si no, a los días pendientes más antiguos primero).
       - Tolerancia ± Bs 1 por día. Nunca se da un día por conciliado sin ver el movimiento en el extracto ni se supone un monto.
       ================================================================================================= */
    var CUPOS = { qr: 0.008, tarjeta: 0.018, tolerancia: 1, atraso: 2, efectivo_dias: 3, busca_habiles: 6 };
    var ESTADOS = { conciliado: "CONCILIADO", diferencia: "DIFERENCIA", no_recibido: "NO RECIBIDO", falta_extracto: "FALTA EXTRACTO", pendiente: "PENDIENTE", sin_movimiento: "—" };

    /* Número para leer en los textos: 1234.5 → «1.234,5». */
    function fx(n) { var r = Math.round(Math.abs(n) * 100) / 100, p = r.toFixed(2).replace(/\.?0+$/, "").split("."); return (n < 0 ? "-" : "") + p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (p[1] ? "," + p[1] : ""); }
    function sumarF(f, n) { var d = new Date(f + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
    /* Domingo de Pascua (algoritmo de Meeus/Butcher). */
    function pascua(a) {
        var b = a % 19, c = Math.floor(a / 100), d = a % 100, e = Math.floor(c / 4), f = c % 4, g = Math.floor((c + 8) / 25), h = Math.floor((c - g + 1) / 3);
        var i = (19 * b + c - e - h + 15) % 30, k = Math.floor(d / 4), l = d % 4, m = (32 + 2 * f + 2 * k - i - l) % 7, n = Math.floor((b + 11 * i + 22 * m) / 451);
        var mes = Math.floor((i + m - 7 * n + 114) / 31), dia = ((i + m - 7 * n + 114) % 31) + 1;
        return a + "-" + ("0" + mes).slice(-2) + "-" + ("0" + dia).slice(-2);
    }
    var cacheFer = {};
    /* Feriados nacionales (Bolivia: los fijos que caen domingo pasan al lunes). Se suman los que se carguen a mano en la cuenta. */
    function feriados(anio, pais) {
        var k = anio + "|" + pais; if (cacheFer[k]) return cacheFer[k];
        var P = pascua(anio), out = {};
        function fijo(md, mover) { var f = anio + "-" + md; out[f] = 1; if (mover && new Date(f + "T12:00:00Z").getUTCDay() === 0) out[sumarF(f, 1)] = 1; }
        if (pais === "paraguay") {
            ["01-01", "03-01", "05-01", "05-14", "05-15", "06-12", "08-15", "09-29", "12-08", "12-25"].forEach(function (md) { fijo(md, false); });
            out[sumarF(P, -3)] = 1; out[sumarF(P, -2)] = 1;
        } else {
            ["01-01", "01-22", "05-01", "06-21", "08-06", "11-02", "12-25"].forEach(function (md) { fijo(md, true); });
            out[sumarF(P, -48)] = 1; out[sumarF(P, -47)] = 1; out[sumarF(P, -2)] = 1; out[sumarF(P, 60)] = 1;   /* carnaval, viernes santo, corpus */
        }
        return cacheFer[k] = out;
    }
    /* «25/12, 2027-01-02» → lista de fechas ISO (feriados o días sin atención bancaria cargados a mano). */
    function listaFechas(txt, anio) {
        return String(txt || "").split(/[\s,;]+/).map(function (s) {
            if (/^\d{1,2}[\/-]\d{1,2}$/.test(s)) s = s + "/" + (anio || new Date().getFullYear());
            return fechaISO(s);
        }).filter(Boolean);
    }
    function esHabil(f, o) {
        o = o || {}; var w = new Date(f + "T12:00:00Z").getUTCDay();
        if (w === 0 || w === 6) return false;
        if (feriados(Number(f.slice(0, 4)), o.pais)[f]) return false;
        return !(o.extra || []).some(function (x) { return x === f; });
    }
    function habilSiguiente(f, o) { var d = sumarF(f, 1); for (var i = 0; i < 20 && !esHabil(d, o); i++) d = sumarF(d, 1); return d; }
    function sumarHabiles(f, n, o) { var d = f; for (var i = 0; i < n; i++) d = habilSiguiente(d, o); return d; }
    /* Días hábiles después de «a» hasta «b» inclusive (0 si b <= a). */
    function habilesEntre(a, b, o) { var n = 0, d = a; for (var i = 0; i < 400 && d < b; i++) { d = sumarF(d, 1); if (esHabil(d, o)) n++; } return n; }

    /* Ventas del ERP → un resumen por día: total y desglose QR / tarjeta / efectivo / otros. Las ventas sin desglose se cuentan aparte. */
    function diasVenta(ventas) {
        var D = {};
        (ventas || []).forEach(function (v) {
            var f = String(v.fecha || "").slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return;
            var d = D[f] = D[f] || { f: f, total: 0, qr: 0, tarjeta: 0, efectivo: 0, otros: 0, n: 0, sinDesglose: 0, montoSinDesglose: 0 };
            d.n++;
            var p = v.pagos;
            if (!p || typeof p !== "object" || !Object.keys(p).length) {
                d.sinDesglose++; var t = Number(v.total != null ? v.total : v.monto) || 0; d.montoSinDesglose = r2(d.montoSinDesglose + t); d.total = r2(d.total + t); return;
            }
            Object.keys(p).forEach(function (k) {
                var m = Number(p[k]) || 0; if (!m) return;
                var t = tipoDeNombre(k) || k;
                if (t === "qr") d.qr = r2(d.qr + m); else if (t === "tarjeta") d.tarjeta = r2(d.tarjeta + m); else if (t === "efectivo") d.efectivo = r2(d.efectivo + m); else d.otros = r2(d.otros + m);
                d.total = r2(d.total + m);
            });
        });
        return Object.keys(D).sort().map(function (k) { return D[k]; });
    }

    /* Ingreso del banco: ¿es de Cupos, un depósito en efectivo u otra cosa? Según la descripción y la referencia. */
    function clase(b, patron) {
        var s = sinTildes((b.d || "") + " " + (b.r || "")), pc = sinTildes(patron || "cupos");
        if (pc && s.indexOf(pc) >= 0) return "cupos";
        if (/efectivo|ventanilla|\bdep(osito)?\b|\bdep\.|cajero|boleta/.test(s)) return "efectivo";
        return "otro";
    }
    /* Fecha de venta que cita la glosa de un depósito («VENTAS 12/12», «DEP 12-12-2026»). Sin año, el del depósito. */
    function fechaEnGlosa(b) {
        var s = String((b.d || "") + " " + (b.r || "")), m = s.match(/\b(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{2,4}))?\b/);
        if (!m) return "";
        var a = m[3] ? (m[3].length === 2 ? "20" + m[3] : m[3]) : b.f.slice(0, 4);
        var f = fechaISO(m[1] + "/" + m[2] + "/" + a);
        if (f && f > b.f && !m[3]) f = fechaISO(m[1] + "/" + m[2] + "/" + (Number(a) - 1));   /* «28/12» depositado el 02/01 */
        return f && f <= b.f ? f : "";
    }

    /* El cruce día por día.
       dias: diasVenta(...). banco: movimientos (solo se usan los ingresos). opt: { qr, tarjeta (comisiones en tanto por uno), tolerancia, atraso,
       efectivo_dias, pais, extra (feriados a mano), hoy, ultimo (último día con extracto cargado), primero, patron, conEfectivo (false si el
       efectivo se deposita en otra cuenta) }. */
    function conciliarCupos(diasV, banco, opt) {
        opt = opt || {};
        var cq = opt.qr != null ? opt.qr : CUPOS.qr, ct = opt.tarjeta != null ? opt.tarjeta : CUPOS.tarjeta, tol = opt.tolerancia != null ? opt.tolerancia : CUPOS.tolerancia;
        var atraso = opt.atraso != null ? opt.atraso : CUPOS.atraso, efDias = opt.efectivo_dias != null ? opt.efectivo_dias : CUPOS.efectivo_dias;
        var oh = { pais: opt.pais, extra: opt.extra || [] }, hoy = opt.hoy || "9999-12-31", ultimo = opt.ultimo || "", conEf = opt.conEfectivo !== false;
        var vistos = {}, B = (banco || []).filter(function (b) { return b.m > 0; }).map(function (b) { return Object.assign({ id: idBanco(b, vistos) }, b, { usado: 0, clase: clase(b, opt.patron) }); });
        B.sort(function (a, b) { return (a.f + (a.h || "")).localeCompare(b.f + (b.h || "")); });
        var marcados = B.some(function (b) { return b.clase === "cupos"; });
        /* Si ningún ingreso dice «Cupos», cualquier ingreso que no sea un depósito en efectivo puede ser de Cupos (se avisa). */
        var esCupos = function (b) { return b.clase === "cupos" || (!marcados && b.clase === "otro"); };
        var libre = function (b) { return r2(b.m - b.usado); };

        var R = (diasV || []).map(function (d) {
            var comQR = r2(d.qr * cq), comT = r2(d.tarjeta * ct), esp = r2(d.qr - comQR + d.tarjeta - comT), fe = habilSiguiente(d.f, oh);
            return Object.assign({}, d, { comQR: comQR, comTarjeta: comT, esperado: esp, fechaEsperada: fe, limite: sumarHabiles(fe, CUPOS.busca_habiles, oh),
                recibido: 0, depositos: [], fechaDeposito: "", diferencia: 0, estado: esp > 0 ? "" : "sin_cupos", explicacion: "",
                efDepositado: 0, efPendiente: conEf ? d.efectivo : 0, efAsignado: [], alertas: [] });
        });
        function apto(d, b) { return esCupos(b) && b.usado === 0 && b.f > d.f && b.f <= d.limite; }
        function cerrar(d, deps, rec, estado, expl) {
            d.depositos = deps.map(function (x) { return x.b; }); d.recibido = r2(rec); d.diferencia = r2(rec - d.esperado);
            d.fechaDeposito = deps.map(function (x) { return x.b.f; }).filter(function (f, i, a) { return a.indexOf(f) === i; }).join(" · ");
            d.estado = estado; d.explicacion = expl || "";
            deps.forEach(function (x) { x.b.usado = r2(x.b.usado + x.m); x.b.dias = (x.b.dias || []).concat(d.f); });
        }
        var pend = function () { return R.filter(function (d) { return d.estado === ""; }); };
        var cercania = function (d, b) { return Math.abs(habilesEntre(d.fechaEsperada, b.f, oh) - (b.f < d.fechaEsperada ? 1 : 0)) + (b.f < d.fechaEsperada ? 0.5 : 0); };

        /* 1) Un depósito = un día (dentro de la tolerancia), el más cercano al hábil esperado. */
        pend().forEach(function (d) {
            var c = B.filter(function (b) { return apto(d, b) && Math.abs(b.m - d.esperado) <= tol; }).sort(function (x, y) { return cercania(d, x) - cercania(d, y); })[0];
            if (c) cerrar(d, [{ b: c, m: c.m }], c.m, "conciliado");
        });
        /* 2) Cupos juntó varios días seguidos en un solo depósito. */
        B.forEach(function (b) {
            if (!esCupos(b) || b.usado) return;
            var P = pend();
            for (var i = 0; i < P.length; i++) {
                var t = 0, run = [];
                for (var j = i; j < P.length && run.length < 7; j++) {
                    if (!(b.f > P[j].f && b.f <= P[j].limite && b.f >= P[j].fechaEsperada)) break;
                    if (run.length && dias(run[run.length - 1].f, P[j].f) > 3) break;   /* días seguidos (se permite saltar un fin de semana largo) */
                    run.push(P[j]); t = r2(t + P[j].esperado);
                    if (run.length > 1 && Math.abs(b.m - t) <= tol * run.length) {
                        var nombres = run.map(function (x) { return x.f.slice(8, 10) + "/" + x.f.slice(5, 7); }).join(", ");
                        run.forEach(function (x) { cerrar(x, [{ b: b, m: x.esperado }], x.esperado, "conciliado", "Cupos juntó " + run.length + " días (" + nombres + ") en un depósito de " + fx(b.m) + "."); });
                        var dif = r2(b.m - t); run[run.length - 1].diferencia = dif; run[run.length - 1].recibido = r2(run[run.length - 1].recibido + dif); b.usado = b.m;
                        return;
                    }
                }
            }
        });
        /* 3) Cupos partió un día en 2 o 3 depósitos. */
        pend().forEach(function (d) {
            var c = B.filter(function (b) { return apto(d, b) && b.m < d.esperado + tol; }), n = c.length, hallado = null;
            for (var i = 0; i < n && !hallado; i++) for (var j = i + 1; j < n && !hallado; j++) {
                if (Math.abs(c[i].m + c[j].m - d.esperado) <= tol) hallado = [c[i], c[j]];
                for (var k = j + 1; k < n && !hallado; k++) if (Math.abs(c[i].m + c[j].m + c[k].m - d.esperado) <= tol) hallado = [c[i], c[j], c[k]];
            }
            if (hallado) cerrar(d, hallado.map(function (b) { return { b: b, m: b.m }; }), hallado.reduce(function (s, b) { return s + b.m; }, 0), "conciliado", "Cupos lo depositó en " + hallado.length + " partes.");
        });
        /* 4) Llegó un depósito de Cupos para ese día pero no cuadra: DIFERENCIA con la explicación probable. */
        pend().forEach(function (d) {
            var c = B.filter(function (b) { return apto(d, b) && Math.abs(b.m - d.esperado) <= d.esperado * 0.3; })
                .sort(function (x, y) { return cercania(d, x) - cercania(d, y) || Math.abs(x.m - d.esperado) - Math.abs(y.m - d.esperado); })[0];
            if (!c) return;
            var dif = r2(c.m - d.esperado), netoQR = r2(d.qr - d.comQR), netoT = r2(d.tarjeta - d.comTarjeta), bruto = r2(d.qr + d.tarjeta), expl;
            if (d.qr && Math.abs(dif + netoQR) <= tol) expl = "Llegó solo la tarjeta: falta el QR del día (" + fx(netoQR) + " neto).";
            else if (d.tarjeta && Math.abs(dif + netoT) <= tol) expl = "Llegó solo el QR: falta la tarjeta del día (" + fx(netoT) + " neto).";
            else if (dif < 0 && bruto && (bruto - c.m) / bruto <= 0.06) expl = "La comisión descontada fue " + fx(Math.round((bruto - c.m) / bruto * 1000) / 10) + " % (se esperaba " + fx(Math.round((d.comQR + d.comTarjeta) / bruto * 1000) / 10) + " %): revisar la tarifa de Cupos.";
            else if (dif < 0) expl = "Faltan " + fx(Math.abs(dif)) + ": puede ser una venta anulada o devuelta, una venta cargada como QR o tarjeta que se cobró de otra forma, o un depósito partido que todavía no llegó.";
            else expl = "Sobran " + fx(dif) + ": puede ser una venta del día anterior o siguiente que Cupos incluyó acá, o una venta cobrada por QR o tarjeta y cargada con otro medio en el sistema.";
            cerrar(d, [{ b: c, m: c.m }], c.m, "diferencia", expl);
        });
        /* 5) Sin depósito: NO RECIBIDO si el extracto ya cubre el día esperado; si no, falta subir ese extracto. */
        pend().forEach(function (d) {
            if (!ultimo || ultimo < d.fechaEsperada) { d.estado = "falta_extracto"; d.explicacion = "Falta el extracto del " + d.fechaEsperada.slice(8, 10) + "/" + d.fechaEsperada.slice(5, 7) + " (día en que Cupos tendría que depositar)."; }
            else { d.estado = "no_recibido"; d.diferencia = r2(-d.esperado); d.explicacion = "El extracto llega hasta el " + ultimo.slice(8, 10) + "/" + ultimo.slice(5, 7) + " y no aparece el depósito de Cupos: se vuelve a buscar en el próximo extracto."; }
        });
        R.forEach(function (d) {
            if (d.estado === "sin_cupos") return;
            var hasta = d.depositos.length ? d.depositos.map(function (b) { return b.f; }).sort().pop() : (ultimo && ultimo < hoy ? ultimo : hoy);
            var n = habilesEntre(d.fechaEsperada, hasta, oh);
            if (n > atraso && (d.depositos.length || d.estado === "no_recibido")) d.alertas.push(d.depositos.length ? "El depósito de Cupos llegó con " + n + " días hábiles de atraso." : "El depósito de Cupos lleva " + n + " días hábiles de atraso.");
            if (d.estado === "diferencia" && Math.abs(d.diferencia) > tol) d.alertas.push("Diferencia de " + fx(d.diferencia) + " (tolerancia ± " + fx(tol) + ").");
        });

        /* Efectivo: cada depósito en efectivo se asigna al día que cita la glosa; si no cita ninguno, a los pendientes más antiguos. */
        if (conEf) {
            var E = R.filter(function (d) { return d.efectivo > 0; });
            B.filter(function (b) { return b.clase === "efectivo" && libre(b) > 0; }).forEach(function (b) {
                function dar(d) { var m = Math.min(libre(b), r2(d.efectivo - d.efDepositado)); if (m <= 0) return; d.efDepositado = r2(d.efDepositado + m); d.efAsignado.push({ b: b, m: r2(m) }); b.usado = r2(b.usado + m); b.dias = (b.dias || []).concat(d.f); }
                var fg = fechaEnGlosa(b), ref = fg && E.filter(function (d) { return d.f === fg; })[0];
                if (ref) dar(ref);
                E.forEach(function (d) { if (libre(b) > 0 && d.f <= b.f) dar(d); });
            });
            R.forEach(function (d) {
                d.efPendiente = r2(d.efectivo - d.efDepositado);
                if (d.efPendiente > tol && dias(d.f, hoy) > efDias) d.alertas.push("Efectivo pendiente de depósito hace " + dias(d.f, hoy) + " días (" + fx(d.efPendiente) + ").");
            });
        }
        R.forEach(function (d) {
            var efOk = !conEf || d.efPendiente <= tol;
            d.estadoGeneral = d.estado === "sin_cupos" ? (conEf && d.efectivo > 0 ? (efOk ? "conciliado" : "pendiente") : "sin_movimiento")
                : d.estado === "conciliado" && !efOk ? "pendiente" : d.estado;
            if (d.sinDesglose) d.alertas.push("Faltan los medios de pago de " + d.sinDesglose + " venta(s) por " + fx(d.montoSinDesglose) + ": no se suponen montos; corregir en el sistema.");
        });

        var noId = B.filter(function (b) { return libre(b) > 0.005; }).map(function (b) { return Object.assign({}, b, { sobrante: libre(b), parcial: b.usado > 0 }); });
        var tot = { vendido: 0, qr: 0, tarjeta: 0, efectivo: 0, otros: 0, comisiones: 0, esperado: 0, recibidoCupos: 0, efDepositado: 0, efPendiente: 0, noRecibido: 0, diferencias: 0, noIdentificado: 0 };
        R.forEach(function (d) {
            tot.vendido += d.total; tot.qr += d.qr; tot.tarjeta += d.tarjeta; tot.efectivo += d.efectivo; tot.otros += d.otros; tot.comisiones += d.comQR + d.comTarjeta;
            tot.esperado += d.esperado; tot.recibidoCupos += d.recibido; tot.efDepositado += d.efDepositado; tot.efPendiente += d.efPendiente;
            if (d.estado === "no_recibido" || d.estado === "falta_extracto") tot.noRecibido += d.esperado;
            if (d.estado === "diferencia") tot.diferencias += d.diferencia;
        });
        noId.forEach(function (b) { tot.noIdentificado += b.sobrante; });
        Object.keys(tot).forEach(function (k) { tot[k] = r2(tot[k]); });
        tot.recibidoBanco = r2(tot.recibidoCupos + tot.efDepositado);
        tot.pendiente = r2(tot.efPendiente + tot.noRecibido);
        var faltaInfo = [];
        if (!ultimo) faltaInfo.push("No hay extracto cargado.");
        R.forEach(function (d) { if (d.sinDesglose) faltaInfo.push("Día " + d.f + ": " + d.sinDesglose + " venta(s) sin medio de pago."); });
        return { dias: R, noIdentificados: noId, total: tot, sinMarcaCupos: !marcados && B.length > 0, faltaInfo: faltaInfo,
            abiertos: R.filter(function (d) { return ["diferencia", "no_recibido", "falta_extracto"].indexOf(d.estado) >= 0 || d.efPendiente > tol; }) };
    }

    var API = { TIPOS: TIPOS, DIAS: DIAS, COMISION_TARJETA: COMISION_TARJETA, tipoDeNombre: tipoDeNombre, cuentasERP: cuentasERP, nombreTipo: nombreTipo, esperadosMayor: esperadosMayor, esVieja: esVieja, numero: numero, fechaISO: fechaISO,
        columnas: columnas, leerExtracto: leerExtracto, leerCSV: leerCSV, esperados: esperados, conciliar: conciliar, vencido: vencido, dias: dias,
        CUPOS: CUPOS, ESTADOS: ESTADOS, pascua: pascua, feriados: feriados, listaFechas: listaFechas, esHabil: esHabil, habilSiguiente: habilSiguiente,
        habilesEntre: habilesEntre, diasVenta: diasVenta, clase: clase, fechaEnGlosa: fechaEnGlosa, conciliarCupos: conciliarCupos };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    raiz.CONC_LOGICA = API;
})(typeof window !== "undefined" ? window : this);
