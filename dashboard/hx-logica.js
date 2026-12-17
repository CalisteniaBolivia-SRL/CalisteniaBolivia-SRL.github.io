/* Hybrid y Xtreme: lógica sin pantalla. Lee los totales exportados de Xperto (sin nombres de clientes) y los agrupa por
   empresa, sucursal, mes, año comercial (dic a nov) y día. La pantalla está en hybrid-xtreme.js. */
(function (raiz) {
    "use strict";
    var EMPRESAS = { hybrid: "Hybrid", xtreme: "Extreme Fitness" };
    var MES0 = "2023-12";          // el «Año 1» empieza en diciembre de 2023
    var llano = function (s) { return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); };
    function slug(s) { return llano(s).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, ""); }
    function empresaDe(sucursal) { return /xtrem|xptrem|paragu/.test(llano(sucursal)) ? "xtreme" : "hybrid"; }
    function num(v) { var n = Number(String(v == null ? "" : v).replace(/\s/g, "").replace(",", ".")); return isFinite(n) ? n : 0; }
    var r2 = function (n) { return Math.round(n * 100) / 100; };
    /* CSV simple: separador coma o punto y coma, comillas dobles opcionales. */
    function filasCSV(texto) {
        var t = String(texto || "").replace(/^﻿/, ""), sep = (t.split("\n")[0] || "").indexOf(";") >= 0 && (t.split("\n")[0] || "").indexOf(",") < 0 ? ";" : ",";
        return t.split(/\r?\n/).filter(function (l) { return l.trim(); }).map(function (l) {
            var out = [], cur = "", q = false;
            for (var i = 0; i < l.length; i++) { var c = l[i]; if (c === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (c === sep && !q) { out.push(cur); cur = ""; } else cur += c; }
            out.push(cur); return out.map(function (x) { return x.trim(); });
        });
    }
    /* Devuelve { tipo: "mensual"|"diario", filas: [{id, empresa, sucursal, mes|fecha, ingresos, egresos}], errores: [] }. */
    function leerTotales(texto) {
        var f = filasCSV(texto), errores = [];
        if (f.length < 2) return { tipo: "", filas: [], errores: ["El archivo está vacío."] };
        var cab = f[0].map(llano), ix = function (n) { return cab.indexOf(n); };
        var iSuc = ix("sucursal"), iIng = ix("ingresos"), iEgr = ix("egresos"), iMes = ix("mes"), iFec = ix("fecha");
        if (iSuc < 0 || iIng < 0 || (iMes < 0 && iFec < 0)) return { tipo: "", filas: [], errores: ["Faltan columnas. Tiene que traer «mes» (o «fecha»), «sucursal» e «ingresos»; «egresos» es opcional."] };
        var tipo = iFec >= 0 ? "diario" : "mensual", out = [], vistos = {};
        f.slice(1).forEach(function (r, n) {
            var suc = r[iSuc] || "", per = tipo === "diario" ? r[iFec] : r[iMes];
            if (tipo === "diario" ? !/^\d{4}-\d{2}-\d{2}$/.test(per) : !/^\d{4}-\d{2}$/.test(per)) { errores.push("Fila " + (n + 2) + ": la " + (tipo === "diario" ? "fecha" : "mes") + " tiene que ser " + (tipo === "diario" ? "AAAA-MM-DD" : "AAAA-MM") + "."); return; }
            if (!suc) { errores.push("Fila " + (n + 2) + ": falta la sucursal."); return; }
            var id = per + "_" + slug(suc); if (vistos[id]) { errores.push("Fila " + (n + 2) + ": repetida (" + per + " · " + suc + ")."); return; } vistos[id] = 1;
            var o = { id: id, empresa: empresaDe(suc), sucursal: suc.slice(0, 40), ingresos: r2(num(r[iIng])), egresos: iEgr >= 0 ? r2(num(r[iEgr])) : 0 };
            o[tipo === "diario" ? "fecha" : "mes"] = per; out.push(o);
        });
        return { tipo: tipo, filas: out, errores: errores };
    }
    /* Año comercial: dic a nov. «Año 1» = 2023-12 a 2024-11. */
    function anioComercial(mes) { var p = mes.split("-"), d = (+p[0] - 2023) * 12 + (+p[1] - 12); return d < 0 ? 0 : Math.floor(d / 12) + 1; }
    function filtrar(filas, empresa) { return (filas || []).filter(function (x) { return !empresa || x.empresa === empresa; }); }
    function sumar(filas) { return filas.reduce(function (a, x) { a.ingresos += x.ingresos; a.egresos += x.egresos; return a; }, { ingresos: 0, egresos: 0 }); }
    function porMes(filas) {
        var m = {}; (filas || []).forEach(function (x) { var o = m[x.mes] || (m[x.mes] = { mes: x.mes, ingresos: 0, egresos: 0, suc: {} }); o.ingresos += x.ingresos; o.egresos += x.egresos; o.suc[x.sucursal] = (o.suc[x.sucursal] || 0) + x.ingresos; });
        return Object.keys(m).sort().map(function (k) { return m[k]; });
    }
    function porAnio(filas) {
        var m = {}; (filas || []).forEach(function (x) { var a = anioComercial(x.mes), o = m[a] || (m[a] = { anio: a, ingresos: 0, egresos: 0, suc: {} }); o.ingresos += x.ingresos; o.egresos += x.egresos; o.suc[x.sucursal] = (o.suc[x.sucursal] || 0) + x.ingresos; });
        return Object.keys(m).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return m[k]; });
    }
    var NOMBRES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
    function nombreMes(mes) { return NOMBRES[+String(mes).slice(5, 7) - 1] || mes; }
    /* Años calendario (enero a diciembre), del más nuevo al más viejo; cada uno con sus meses en orden de calendario,
       los totales y la comparación de cada mes contra el mismo mes del año anterior. */
    function porAnioCalendario(filas) {
        var m = porMes(filas), por = {};
        m.forEach(function (x) { var a = x.mes.slice(0, 4), o = por[a] || (por[a] = { anio: +a, ingresos: 0, egresos: 0, meses: [] }); o.ingresos += x.ingresos; o.egresos += x.egresos; o.meses.push({ mes: x.mes, nombre: nombreMes(x.mes), ingresos: x.ingresos, egresos: x.egresos, suc: x.suc }); });
        var idx = {}; m.forEach(function (x) { idx[x.mes] = x.ingresos; });
        return Object.keys(por).map(Number).sort(function (a, b) { return b - a; }).map(function (a) {
            var o = por[a]; o.meses.forEach(function (x) { var p = idx[(a - 1) + x.mes.slice(4)]; x.cambio = p ? variacion(x.ingresos, p) : null; });
            return o;
        });
    }
    function variacion(actual, anterior) { return anterior > 0 ? Math.round((actual - anterior) / anterior * 1000) / 10 : null; }
    function sucursales(filas) { var v = {}, o = []; (filas || []).forEach(function (x) { if (!v[x.sucursal]) { v[x.sucursal] = 1; o.push(x.sucursal); } }); return o.sort(); }
    function bs(n) { return "Bs " + Math.round(Number(n) || 0).toLocaleString("es-BO"); }
    var API = { EMPRESAS: EMPRESAS, MES0: MES0, llano: llano, slug: slug, empresaDe: empresaDe, num: num, filasCSV: filasCSV, leerTotales: leerTotales, anioComercial: anioComercial,
        nombreMes: nombreMes, porAnioCalendario: porAnioCalendario, filtrar: filtrar, sumar: sumar, porMes: porMes, porAnio: porAnio, variacion: variacion, sucursales: sucursales, bs: bs };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.HXLogica = API;
})(typeof window !== "undefined" ? window : globalThis);
