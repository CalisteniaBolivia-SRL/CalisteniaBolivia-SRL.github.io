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
    var TIPOS = { transferencia: "Transferencias", qr: "QR", tarjeta: "Tarjeta", efectivo: "Efectivo (depósitos)" };
    /* Días que el banco puede tardar en mostrar el ingreso, según el medio. */
    var DIAS = { transferencia: 2, qr: 2, tarjeta: 4, efectivo: 4 };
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
        function cuadra(total, b) { return b.m <= total + 0.005 && b.m >= total * (1 - tolPct) - 0.005; }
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
                var g = cands[i]; if (g.length < 2 && tolPct === 0) continue;
                var t = r2(g.reduce(function (a, e) { return a + e.m; }, 0));
                if (g.every(function (e) { return !e.ok; }) && cuadra(t, b)) {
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

    var API = { TIPOS: TIPOS, DIAS: DIAS, COMISION_TARJETA: COMISION_TARJETA, tipoDeNombre: tipoDeNombre, numero: numero, fechaISO: fechaISO,
        columnas: columnas, leerExtracto: leerExtracto, leerCSV: leerCSV, esperados: esperados, conciliar: conciliar, vencido: vencido, dias: dias };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    raiz.CONC_LOGICA = API;
})(typeof window !== "undefined" ? window : this);
