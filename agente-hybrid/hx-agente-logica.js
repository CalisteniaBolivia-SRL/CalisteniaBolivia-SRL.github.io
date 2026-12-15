/* Lee los CSV que exporta Xperto (solo lectura) y calcula totales por mes, por día y saldo por cobrar.
   Nunca devuelve nombres de clientes. Mismo formato que el MCP local del traspaso. */
"use strict";
const fs = require("fs"), path = require("path");
const EGR_SUC = { "HYBRID": "Hybrid", "HYBRID CENTRAL": "Hybrid Central", "XPTREME PARAGUA": "Xtreme Paraguá", "XTREME PARAGUA": "Xtreme Paraguá" };
const r2 = (v) => Math.round(v * 100) / 100;
const num = (s) => Number(String(s).replace(/,/g, ""));
const iso = (s) => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s || ""); return m ? m[3] + "-" + m[2] + "-" + m[1] : null; };
const rango = (s) => { const a = String(s).match(/\d{2}\/\d{2}\/\d{4}/g); return a && a.length >= 2 ? [iso(a[0]), iso(a[1])] : null; };

function parseCSV(t) {
    const rows = []; let row = [], f = "", q = false;
    for (let i = 0; i < t.length; i++) {
        const c = t[i];
        if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
        else if (c === '"') q = true;
        else if (c === ",") { row.push(f); f = ""; }
        else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(f); f = ""; if (row.length > 1) rows.push(row); row = []; }
        else f += c;
    }
    if (f || row.length) { row.push(f); if (row.length > 1) rows.push(row); }
    return rows;
}

/* Lee la carpeta y devuelve { ventas, egresos, cobertura, usados, ignorados }. */
function cargar(DIR) {
    const files = fs.readdirSync(DIR).filter((n) => /^xperto.*\.csv$/i.test(n)).map((n) => ({ n, t: fs.statSync(path.join(DIR, n)).mtimeMs })).sort((a, b) => a.t - b.t);
    const ventas = new Map(), egresos = new Map(), cobertura = {}, usados = [], ignorados = [];
    for (const { n } of files) {
        const buf = fs.readFileSync(path.join(DIR, n));
        let txt = buf.toString("utf8"); if (txt.includes("\uFFFD")) txt = buf.toString("latin1");
        const rows = parseCSV(txt.replace(/^\uFEFF/, ""));
        if (!rows.length) { ignorados.push(n + " (vacío)"); continue; }
        const titulo = rows[0][0].toUpperCase(), low = n.toLowerCase();
        if (titulo.startsWith("REGISTRO GENERAL DE VENTAS")) {
            const suc = low.includes("central") ? "Hybrid Central" : low.includes("paragua") ? "Xtreme Paraguá" : low.includes("hybrid") ? "Hybrid" : null;
            const rg = rango(rows[0][1]);
            if (!suc || !rg) { ignorados.push(n + " (el nombre no dice la sucursal)"); continue; }
            for (const [k, v] of ventas) if (v.suc === suc && v.fecha >= rg[0] && v.fecha <= rg[1]) ventas.delete(k);
            for (const r of rows) {
                const fecha = iso(r[11]), monto = num(r[13]);
                if (!fecha || !/^\d+$/.test(r[9]) || Number.isNaN(monto)) continue;
                ventas.set(suc + "|" + r[9], { suc, fecha, monto, saldo: num(r[15]) || 0 });
            }
            if (!cobertura[suc] || rg[1] > cobertura[suc]) cobertura[suc] = rg[1];
            usados.push(n);
        } else if (titulo.startsWith("DETALLE DE TRANSACCIONES")) {
            const rg = rango(rows[0][2]);
            if (rg) for (const [k, v] of egresos) if (v.fecha >= rg[0] && v.fecha <= rg[1]) egresos.delete(k);
            for (const r of rows) {
                const i = r.findIndex((x) => x === "EGRESO" || x === "INGRESO");
                if (i < 0 || r[i] !== "EGRESO") continue;
                const suc = EGR_SUC[r[4]], fecha = iso(r[i + 2]);
                if (suc && fecha) egresos.set(suc + "|" + r[i + 1], { suc, fecha, monto: num(r[i + 5]) });
            }
            usados.push(n);
        } else ignorados.push(n + " (otro tipo de reporte)");
    }
    return { ventas: [...ventas.values()], egresos: [...egresos.values()], cobertura, usados, ignorados };
}

/* Totales por mes y por día (los últimos `diasAtras`), saldo por cobrar por sucursal. */
function resumir(d, hoy, diasAtras) {
    const mes = {}, dia = {}, saldos = {}, desde = new Date(Date.parse(hoy) - diasAtras * 864e5).toISOString().slice(0, 10);
    const tomar = (m, k, suc, f) => { const o = m[k] || (m[k] = { sucursal: suc, ingresos: 0, egresos: 0, ventas: 0 }); f(o); };
    d.ventas.forEach((v) => {
        tomar(mes, v.fecha.slice(0, 7) + "|" + v.suc, v.suc, (o) => { o.mes = v.fecha.slice(0, 7); o.ingresos += v.monto; });
        if (v.fecha >= desde) tomar(dia, v.fecha + "|" + v.suc, v.suc, (o) => { o.fecha = v.fecha; o.ingresos += v.monto; o.ventas++; });
        saldos[v.suc] = (saldos[v.suc] || 0) + v.saldo;
    });
    d.egresos.forEach((v) => {
        tomar(mes, v.fecha.slice(0, 7) + "|" + v.suc, v.suc, (o) => { o.mes = v.fecha.slice(0, 7); o.egresos += v.monto; });
        if (v.fecha >= desde) tomar(dia, v.fecha + "|" + v.suc, v.suc, (o) => { o.fecha = v.fecha; o.egresos += v.monto; });
    });
    const red = (m) => Object.values(m).map((o) => Object.assign({}, o, { ingresos: r2(o.ingresos), egresos: r2(o.egresos) }));
    Object.keys(saldos).forEach((k) => { saldos[k] = r2(saldos[k]); });
    const hasta = Object.values(d.cobertura).sort().pop() || "";
    return { meses: red(mes).sort((a, b) => a.mes.localeCompare(b.mes)), dias: red(dia).sort((a, b) => a.fecha.localeCompare(b.fecha)), saldos, datos_hasta: hasta };
}
/* Detalle completo (pedido del director, 14/12): cada fila de venta y de movimiento tal como la exporta Xperto, con la
   cabecera del reporte, agrupada por tipo, sucursal y mes. Sirve para que los tableros de Calistenia funcionen con Hybrid
   y Xtreme hasta conectar el ERP. Lleva nombres de clientes: el servidor lo guarda solo para Dirección General. */
const celda = (x) => String(x == null ? "" : x).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 200);
function cabeceraDe(rows, esDato) {
    const i = rows.findIndex(esDato); if (i <= 0) return [];
    for (let j = i - 1; j >= 0; j--) if (rows[j].filter((x) => String(x).trim()).length >= 4) return rows[j].slice(0, 60).map(celda);
    return [];
}
function detalle(DIR) {
    const files = fs.readdirSync(DIR).filter((n) => /^xperto.*\.csv$/i.test(n)).map((n) => ({ n, t: fs.statSync(path.join(DIR, n)).mtimeMs })).sort((a, b) => a.t - b.t);
    const grupos = new Map();
    const poner = (tipo, suc, mes, cab, clave, fila) => {
        const k = tipo + "|" + suc + "|" + mes, g = grupos.get(k) || { tipo, sucursal: suc, mes, cabecera: cab, filas: new Map() };
        if (cab.length) g.cabecera = cab; g.filas.set(clave, fila.slice(0, 60).map(celda)); grupos.set(k, g);
    };
    for (const { n } of files) {
        const buf = fs.readFileSync(path.join(DIR, n));
        let txt = buf.toString("utf8"); if (txt.includes("�")) txt = buf.toString("latin1");
        const rows = parseCSV(txt.replace(/^﻿/, "")); if (!rows.length) continue;
        const titulo = rows[0][0].toUpperCase(), low = n.toLowerCase();
        if (titulo.startsWith("REGISTRO GENERAL DE VENTAS")) {
            const suc = low.includes("central") ? "Hybrid Central" : low.includes("paragua") ? "Xtreme Paraguá" : low.includes("hybrid") ? "Hybrid" : null;
            if (!suc) continue;
            const esDato = (r) => !!iso(r[11]) && /^\d+$/.test(r[9] || "");
            const cab = cabeceraDe(rows, esDato);
            for (const r of rows) if (esDato(r)) poner("ventas", suc, iso(r[11]).slice(0, 7), cab, r[9], r);
        } else if (titulo.startsWith("DETALLE DE TRANSACCIONES")) {
            const esDato = (r) => r.some((x) => x === "EGRESO" || x === "INGRESO");
            const cab = cabeceraDe(rows, esDato);
            for (const r of rows) {
                if (!esDato(r)) continue;
                const i = r.findIndex((x) => x === "EGRESO" || x === "INGRESO"), fecha = iso(r[i + 2]), suc = EGR_SUC[r[4]] || celda(r[4]) || "Sin sucursal";
                if (fecha) poner("transacciones", suc, fecha.slice(0, 7), cab, r[i] + "|" + r[i + 1], r);
            }
        }
    }
    return [...grupos.values()].map((g) => Object.assign({}, g, { filas: [...g.filas.values()] }));
}
module.exports = { parseCSV, cargar, resumir, detalle };
