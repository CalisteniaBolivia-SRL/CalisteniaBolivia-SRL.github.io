/* =====================================================================================================
   Pagos y compromisos: lectura de las planillas de detalle del «Punto de equilibrio» y de la planilla de
   préstamos, y armado de lo que se escribe cuando Administración registra un pago. Sin red: se prueba aparte.

   Cómo están armadas las planillas (se respeta tal cual, nunca se tocan fórmulas ni resúmenes):
   - La planilla «Punto de equilibrio» solo trae datos por IMPORTRANGE: ahí no se escribe nunca.
   - Cada archivo de detalle tiene hojas resumen con fórmulas (Hoja1 = pendiente, Historial = lo real) y hojas
     «cuadro» por sede o concepto. Un cuadro es una tabla de 12 meses con estas columnas:
         N° | [Item] | Mes | [Plan de pago - Cuota] | Importe o Alquiler | [Total] | Importe Pagado | Estado | Fecha Pago 1..3
     Puede haber varios cuadros en la misma hoja (uno al lado del otro, o uno debajo del otro por gestión).
   - Estado sale de una lista: «Pagado», «Pendiente», «Aproximado». Color del importe: negro pagado, azul
     pendiente, rojo aproximado.
   - Registrar un pago = en la fila del mes: sumar en «Importe Pagado», poner la fecha en la primera «Fecha Pago»
     libre y, si quedó en cero, Estado «Pagado» e importe en negro. Los resúmenes se recalculan solos.
   ===================================================================================================== */
"use strict";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MES3 = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"], MES3EN = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const nrm = (s) => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const pad = (n) => String(n).padStart(2, "0");
const esFormula = (v) => typeof v === "string" && v.charAt(0) === "=";
function num(v) {
    if (typeof v === "number") return isFinite(v) ? v : 0;
    let s = String(v == null ? "" : v).replace(/[^\d.,-]/g, "");
    if (!s) return 0;
    if (s.indexOf(",") >= 0 && s.indexOf(".") >= 0) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
    else if (/,\d{1,2}$/.test(s)) s = s.replace(",", "."); else s = s.replace(/,/g, "");
    const n = Number(s); return isFinite(n) ? n : 0;
}
function mesDe(v) { const t = nrm(v); if (!t) return 0; for (let i = 0; i < 12; i++) if (t.indexOf(MESES[i]) === 0 || t === "setiembre" && i === 8) return i + 1; return 0; }
/* Google Sheets guarda las fechas como número de serie (días desde el 30/12/1899). */
function serieAFecha(n) { if (typeof n !== "number" || !(n > 20000 && n < 80000)) return null; const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000); return d.toISOString().slice(0, 10); }
function fechaASerie(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "")); if (!m) return null; return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000); }
function a1(col, fila) { let s = "", c = col + 1; while (c > 0) { const r = (c - 1) % 26; s = String.fromCharCode(65 + r) + s; c = Math.floor((c - 1) / 26); } return s + (fila + 1); }
function colDeLetra(l) { let n = 0; String(l).toUpperCase().split("").forEach((ch) => { n = n * 26 + ch.charCodeAt(0) - 64; }); return n - 1; }
function ultimoDia(anio, mes) { return new Date(Date.UTC(anio, mes, 0)).getUTCDate(); }
function fechaDe(anio, mes, dia) { while (mes > 12) { mes -= 12; anio++; } return anio + "-" + pad(mes) + "-" + pad(Math.min(Math.max(1, dia), ultimoDia(anio, mes))); }

/* ---------- Cuadros de una hoja ----------
   valores: lo que se ve (números, textos; fechas como número de serie). formulas: lo escrito (para saber si
   una celda es fórmula). Devuelve cada cuadro con sus columnas y sus 12 filas. Índices desde 0. */
function cuadros(valores, formulas) {
    const V = valores || [], Fm = formulas || [], lista = [];
    const cel = (f, c) => (V[f] || [])[c], frm = (f, c) => (Fm[f] || [])[c];
    for (let f = 0; f < V.length; f++) {
        const fila = V[f] || [], cab = fila.map(nrm);
        for (let c = 0; c < cab.length; c++) {
            if (!/^estado$/.test(cab[c])) continue;
            /* hacia la izquierda, hasta el «N°» de este cuadro */
            let ini = c; while (ini > 0 && !/^n[°ºo.]?$/.test(cab[ini - 1] || "x") && cab[ini - 1]) ini--;
            if (ini > 0 && /^n[°ºo.]?$/.test(cab[ini - 1])) ini--;
            const cols = { estado: c, pagado: -1, mes: -1, item: -1, importe: -1, total: -1, cuota: -1, fechas: [] };
            for (let k = ini; k < c; k++) {
                const t = cab[k];
                if (/pagado/.test(t)) cols.pagado = k; else if (/^mes$/.test(t)) cols.mes = k; else if (/^item$/.test(t)) cols.item = k;
                else if (/^total$/.test(t)) cols.total = k; else if (/plan de pago|cuota/.test(t)) cols.cuota = k; else if (/^(importe|alquiler|monto)$/.test(t)) cols.importe = k;
            }
            for (let k = c + 1; k < cab.length && /^fecha( de)? pago/.test(cab[k]); k++) cols.fechas.push(k);
            if (cols.pagado < 0 || cols.mes < 0 || (cols.importe < 0 && cols.total < 0)) continue;
            cols.debe = cols.total >= 0 ? cols.total : cols.importe;
            /* gestión: el título más cercano hacia arriba que diga «GESTION 20xx» */
            let anio = 0, titulo = "";
            for (let u = f - 1; u >= Math.max(0, f - 4) && !anio; u--) (V[u] || []).forEach((x) => { const m = /gesti[oó]n\s+(20\d\d)/i.exec(String(x || "")); if (m && !anio) { anio = +m[1]; titulo = String(x).trim(); } });
            const filas = [];
            for (let r = f + 1; r < V.length; r++) {
                const mes = mesDe(cel(r, cols.mes)); if (!mes) break;
                const debe = r2(num(cel(r, cols.debe))), pagado = r2(num(cel(r, cols.pagado))), est = nrm(cel(r, cols.estado));
                filas.push({ fila: r, mes: mes, mesTxt: String(cel(r, cols.mes) || "").trim(), item: cols.item >= 0 ? String(cel(r, cols.item) || "").trim() : "",
                    debe: debe, pagado: pagado, saldo: r2(debe - pagado), estado: /^pagad/.test(est) ? "pagado" : /^aprox/.test(est) ? "aproximado" : /^pend/.test(est) ? "pendiente" : "",
                    estadoTxt: cel(r, cols.estado) == null ? "" : String(cel(r, cols.estado)), importeEsFormula: cols.importe >= 0 && esFormula(frm(r, cols.importe)), pagadoFormula: esFormula(frm(r, cols.pagado)) ? frm(r, cols.pagado) : "",
                    fechas: cols.fechas.map((k) => serieAFecha(cel(r, k)) || (cel(r, k) ? String(cel(r, k)) : "")) });
            }
            if (filas.length) lista.push({ cabecera: f, cols: cols, anio: anio, titulo: titulo, item: filas[0].item, filas: filas });
        }
    }
    return lista;
}

/* ---------- Día de pago de cada cuadro, sacado de la hoja resumen (Hoja1) ----------
   En el resumen, la columna A trae el día de pago (un número, ej. 25) o una fecha de corte, y las fórmulas de la
   fila apuntan al cuadro: =Cristo!F5-Cristo!G5. Devuelve { "hoja|columna": { dia, nombre, cuenta } }. */
function diasDePago(valores, formulas) {
    const out = {};
    (formulas || []).forEach((fila, f) => {
        let ref = null;
        (fila || []).forEach((x, k) => { if (ref || k === 0 || !esFormula(x)) return; const m = /^=\s*'?([^'!=+*\/()-]+?)'?!\$?([A-Z]{1,2})\$?\d+/.exec(x); if (m) ref = { hoja: m[1].trim(), col: colDeLetra(m[2]) }; });
        if (!ref) return;
        const v = (valores[f] || []), a = v[0];
        /* un número = día de pago dentro del mes de la cuota; una fecha = fecha de corte de la factura, que llega al mes siguiente */
        let dia = 0, corte = false; if (typeof a === "number" && a >= 1 && a <= 31) dia = Math.round(a); else { const s = serieAFecha(a); if (s) { dia = +s.slice(8, 10); corte = true; } }
        /* nombre y cuenta: los dos primeros textos de la fila (sede o servicio, y titular o clasificación) */
        const textos = v.slice(0, 4).filter((x, i) => i > 0 && typeof x === "string" && x.trim());
        /* «hoja|*»: por si el resumen apunta a otra columna del cuadro (el Saldo, en la planilla de sueldos) */
        if (!out[nrm(ref.hoja) + "|*"]) out[nrm(ref.hoja) + "|*"] = { dia: dia, corte: corte, nombre: String(textos[0] || "").trim(), cuenta: String(textos[1] || "").trim() };
        out[nrm(ref.hoja) + "|" + ref.col] = { dia: dia, corte: corte, nombre: String(textos[0] || "").trim(), cuenta: String(textos[1] || "").trim() };
    });
    return out;
}

/* ---------- Archivos que enlaza una pestaña del punto de equilibrio ----------
   cab: las primeras filas de la pestaña, con fórmulas. La fuente verdadera es el archivo del IMPORTRANGE; si no
   hay, el primer enlace. Los demás enlaces con nombre («Link Oficina», «Link Entrenadores»…) son anexos: el
   detalle por área. Devuelve { principal: id | null, anexos: [{ nombre, id }] }. */
function archivosDeTab(cab, idPropio) {
    const RE = /docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/g, links = []; let imp = null;
    (cab || []).forEach((fila) => {
        const f = (fila || []).map((x) => String(x == null ? "" : x)), rot = f.filter((x) => x.trim() && !/docs\.google\.com/.test(x))[0] || "";
        f.forEach((x) => { let m; const esImp = /importrange/i.test(x); RE.lastIndex = 0;
            while ((m = RE.exec(x))) { if (m[1] === idPropio) continue; if (esImp) imp = imp || m[1]; else if (!links.some((l) => l.id === m[1])) links.push({ nombre: rot.replace(/^link( de)?\s*/i, "").trim(), id: m[1] }); } });
    });
    const principal = imp || (links[0] && links[0].id) || null;
    return { principal: principal, anexos: links.filter((l) => l.id !== principal && l.nombre && !/^detalle/i.test(l.nombre)) };
}

/* ---------- Compromisos de un archivo de detalle ----------
   archivo: { id, rubro, hojas: [{ titulo, valores, formulas }] }. hoy: "AAAA-MM-DD".
   Sale una fila por cada mes con saldo: lo que se debe, cuándo vence y dónde se anota el pago.
   Vencimiento: día de pago del resumen dentro del mes de la cuota; si el resumen no dice el día, fin de mes. */
function compromisosDetalle(archivo, hoy) {
    const hojas = archivo.hojas || [], resumen = hojas.filter((h) => /^hoja ?1$/.test(nrm(h.titulo)))[0];
    const dias = resumen ? diasDePago(resumen.valores, resumen.formulas) : {}, lista = [];
    hojas.forEach((h) => {
        const t = nrm(h.titulo);
        if (/^hoja ?\d+$/.test(t) || /^hist/.test(t) || /^lista/.test(t)) return;
        const qs = cuadros(h.valores, h.formulas);
        qs.forEach((q) => {
            const d = dias[t + "|" + q.cols.debe] || dias[t + "|" + q.cols.importe] || (qs.length === 1 && dias[t + "|*"]) || {};
            q.filas.forEach((x) => {
                if (x.estado === "pagado" || !(x.saldo > 0.005) || !q.anio) return;
                const vence = fechaDe(q.anio, x.mes + (d.corte ? 1 : 0), d.dia || 31);
                lista.push({ id: clave(archivo.id, h.titulo, x.fila, q.cols.debe), origen: "pe", rubro: archivo.rubro, archivo: archivo.id, hoja: h.titulo, hojaId: h.hojaId == null ? null : h.hojaId,
                    fila: x.fila, cols: q.cols, concepto: [h.titulo.trim(), x.item || (d.nombre && nrm(d.nombre).indexOf(t) !== 0 ? d.nombre : "")].filter(Boolean).join(" · "), cuenta: d.cuenta || "",
                    mes: x.mes, anio: q.anio, mesTxt: x.mesTxt, debe: x.debe, pagado: x.pagado, saldo: x.saldo, estado: x.estado || "pendiente", vence: vence, sinDia: !d.dia,
                    atrasado: vence < hoy, fechas: x.fechas.filter(Boolean), moneda: "local" });
            });
        });
    });
    return lista;
}
function clave(archivo, hoja, fila, col) { let h = 5381; const s = [archivo, hoja, fila, col].join("|"); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return "c" + h.toString(36) + "_" + fila + "_" + col; }

/* ---------- Compromisos de la planilla de préstamos (crowdfunding, bancos) ----------
   Cuadro con una fila por préstamo: N° | Grupo | Acreedor | Moneda | … | Día de pago | … | ATRASOS | meses…
   Solo se lee: esa planilla calcula todo con fórmulas y no tiene dónde anotar pagos. */
function compromisosPrestamos(grilla, hoy, idArchivo) {
    const g = (grilla || []).map((f) => (f || []).map((x) => (x == null ? "" : x))); let cab = -1, c = {};
    for (let i = 0; i < g.length && cab < 0; i++) {
        const n = g[i].map(nrm), a = n.findIndex((x) => /^acreedor/.test(x)), s = n.findIndex((x) => /^saldo capital/.test(x));
        if (a >= 0 && s >= 0) { cab = i; c = { acreedor: a, grupo: n.findIndex((x) => /^grupo/.test(x)), moneda: n.findIndex((x) => /^moneda/.test(x)), dia: n.findIndex((x) => /^dia de pago/.test(x)), atrasos: n.findIndex((x) => /^atrasos/.test(x)), meses: [] };
            g[i].forEach((x, k) => { const m = mesColumna(x); if (m) c.meses.push({ col: k, anio: m.anio, mes: m.mes }); }); }
    }
    if (cab < 0) return [];
    const lista = [];
    for (let i = cab + 1; i < g.length; i++) {
        const f = g[i], nombre = String(f[c.acreedor] || "").trim();
        if (!nombre || /^total/i.test(nombre) || !String(f[c.moneda] || "").trim()) continue;
        const moneda = /usd|\$/i.test(String(f[c.moneda])) ? "USD" : "local", dia = Math.round(num(f[c.dia])) || 0, grupo = c.grupo >= 0 ? String(f[c.grupo] || "").trim() : "";
        const base = { origen: "prestamos", rubro: "Préstamos", archivo: idArchivo || "", hoja: "", concepto: nombre, cuenta: grupo, moneda: moneda, pagado: 0, fechas: [], soloLectura: true };
        const atr = c.atrasos >= 0 ? r2(num(f[c.atrasos])) : 0;
        if (atr > 0.005) lista.push(Object.assign({}, base, { id: clave(idArchivo, "prestamos", i, "atr"), debe: atr, saldo: atr, estado: "pendiente", vence: hoy, atrasado: true, deAtrasos: true, mesTxt: "Atrasos", mes: 0, anio: 0, sinDia: false }));
        c.meses.forEach((m) => {
            const v = r2(num(f[m.col])); if (!(v > 0.005)) return;
            const vence = fechaDe(m.anio, m.mes, dia || 31);
            lista.push(Object.assign({}, base, { id: clave(idArchivo, "prestamos", i, m.anio + "-" + m.mes), debe: v, saldo: v, estado: "pendiente", vence: vence, atrasado: vence < hoy, mes: m.mes, anio: m.anio, mesTxt: MESES[m.mes - 1], sinDia: !dia }));
        });
    }
    return lista;
}
function mesColumna(v) {
    const s = serieAFecha(typeof v === "number" ? v : NaN); if (s) return { anio: +s.slice(0, 4), mes: +s.slice(5, 7) };
    const t = nrm(v); let m = /^([a-z]{3})[a-z]*[\s\-\/.]+(\d{2,4})$/.exec(t);
    if (m) { const i = MES3.indexOf(m[1]) >= 0 ? MES3.indexOf(m[1]) : MES3EN.indexOf(m[1]); if (i >= 0) return { anio: +m[2] < 100 ? 2000 + +m[2] : +m[2], mes: i + 1 }; }
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t); if (m) return { anio: +m[3], mes: +m[2] };
    m = /^(\d{4})-(\d{2})/.exec(t); if (m) return { anio: +m[1], mes: +m[2] };
    return null;
}

/* ---------- Qué se escribe al registrar un pago ----------
   q: la fila tal como está AHORA en la planilla ({ fila, cols, debe, pagado, pagadoFormula, estado, fechas, importeEsFormula }),
   visto: lo que vio quien paga ({ debe, pagado, mesTxt }), pago: { monto, fecha "AAAA-MM-DD", importeReal? },
   textos: cómo escribe la planilla cada estado ({ pagado, pendiente }), con sus espacios.
   Devuelve { ok, error?, celdas: [{ fila, col, valor | formula | serie, negro? }], queda, estado }. */
function planPago(q, visto, pago, textos) {
    const monto = r2(pago && pago.monto), fecha = fechaASerie(pago && pago.fecha);
    if (!(monto > 0)) return { ok: false, error: "Escribí cuánto se pagó." };
    if (fecha == null) return { ok: false, error: "Falta la fecha del pago." };
    if (visto && (nrm(visto.mesTxt) !== nrm(q.mesTxt) || Math.abs(r2(visto.debe) - q.debe) > 0.01 || Math.abs(r2(visto.pagado) - q.pagado) > 0.01))
        return { ok: false, cambio: true, error: "La planilla cambió desde que se leyó (otro monto o ya tiene un pago). Volvé a leer y repetí el pago." };
    if (q.estado === "pagado" && !(q.saldo > 0.005)) return { ok: false, cambio: true, error: "Ese mes ya figura pagado en la planilla." };
    const celdas = []; let debe = q.debe;
    if (pago.importeReal != null && pago.importeReal !== "" && Math.abs(r2(pago.importeReal) - q.debe) > 0.005) {
        if (q.cols.importe < 0 || q.importeEsFormula) return { ok: false, error: "El importe de ese mes sale de una fórmula en la planilla: no lo cambio. Corregilo a mano en la planilla y volvé a leer." };
        if (q.cols.total >= 0 && q.cols.total !== q.cols.importe && q.cuota) return { ok: false, error: "Ese mes tiene alquiler más cuota del plan de pago: el importe se corrige a mano en la planilla." };
        debe = r2(pago.importeReal); if (!(debe > 0)) return { ok: false, error: "El importe real no puede ser cero." };
        celdas.push({ fila: q.fila, col: q.cols.importe, valor: debe, que: "importe" });
    }
    const total = r2(q.pagado + monto);
    if (total - debe > 0.005) return { ok: false, error: "El pago supera lo que se debe ese mes (" + debe + "). Si el importe real fue otro, escribilo en «Importe real»." };
    /* pago parcial sobre otro: queda la suma a la vista, como ya se hace en la planilla (=12528+5652) */
    celdas.push(q.pagado > 0.005 ? { fila: q.fila, col: q.cols.pagado, formula: (q.pagadoFormula || "=" + q.pagado) + "+" + monto, que: "pagado" } : { fila: q.fila, col: q.cols.pagado, valor: monto, que: "pagado" });
    const libre = (q.fechas || []).findIndex((x) => !x), queda = r2(debe - total), completo = queda <= 0.005;
    if (libre >= 0 && q.cols.fechas[libre] != null) celdas.push({ fila: q.fila, col: q.cols.fechas[libre], serie: fecha, que: "fecha" });
    const estado = completo ? "pagado" : "pendiente";
    if (q.estado !== estado) celdas.push({ fila: q.fila, col: q.cols.estado, valor: completo ? textos.pagado : textos.pendiente, que: "estado" });
    if (completo) celdas.push({ fila: q.fila, col: q.cols.importe >= 0 ? q.cols.importe : q.cols.debe, negro: true, que: "color" });
    return { ok: true, celdas: celdas, queda: Math.max(0, queda), estado: estado, debe: debe, pagado: total, sinFecha: libre < 0 };
}
/* Cómo escribe la planilla «Pagado» y «Pendiente» (con sus espacios): se copia de la hoja Lista o de una celda ya escrita. */
function textosEstado(hojas) {
    const t = { pagado: "", pendiente: "" };
    (hojas || []).forEach((h) => (h.valores || []).forEach((f) => (f || []).forEach((x) => { if (typeof x !== "string") return; const n = nrm(x); if (n === "pagado" && (!t.pagado || /^lista/.test(nrm(h.titulo)))) t.pagado = x; if (n === "pendiente" && (!t.pendiente || /^lista/.test(nrm(h.titulo)))) t.pendiente = x; })));
    return { pagado: t.pagado || "Pagado ", pendiente: t.pendiente || "Pendiente " };
}

/* ---------- Avisos ---------- */
function sumar(l) { const s = { local: 0, USD: 0, n: l.length }; l.forEach((x) => { s[x.moneda === "USD" ? "USD" : "local"] = r2(s[x.moneda === "USD" ? "USD" : "local"] + x.saldo); }); return s; }
function masDias(iso, n) { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function diaSemana(iso) { return new Date(iso + "T00:00:00Z").getUTCDay(); }
/* Lo de hoy, lo atrasado y lo de los próximos 7 días. Las cifras aproximadas no se avisan como pago del día. */
function resumenAviso(lista, hoy) {
    const firmes = (lista || []).filter((x) => x.estado !== "aproximado"), fin = masDias(hoy, 7);
    const hoyL = firmes.filter((x) => x.vence === hoy && !x.deAtrasos), atr = firmes.filter((x) => x.atrasado), sem = firmes.filter((x) => x.vence > hoy && x.vence <= fin);
    return { hoy: hoyL, atrasados: atr, semana: sem, totales: { hoy: sumar(hoyL), atrasados: sumar(atr), semana: sumar(sem) } };
}
function plata(s, mon) { const f = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); return [s.local ? mon + " " + f(s.local) : "", s.USD ? "USD " + f(s.USD) : ""].filter(Boolean).join(" + ") || mon + " 0"; }
/* Texto del aviso al teléfono. Lunes: la semana completa. Otros días: solo si hay algo hoy o atrasado nuevo. */
function textoAviso(r, hoy, mon) {
    const lunes = diaSemana(hoy) === 1, lin = [];
    if (r.hoy.length) lin.push("Hoy: " + r.hoy.length + (r.hoy.length === 1 ? " pago · " : " pagos · ") + plata(r.totales.hoy, mon) + " (" + r.hoy.slice(0, 3).map((x) => x.concepto).join(", ") + (r.hoy.length > 3 ? "…" : "") + ")");
    if (lunes && r.semana.length) lin.push("Esta semana: " + r.semana.length + " · " + plata(r.totales.semana, mon));
    if (r.atrasados.length && (lunes || r.hoy.length)) lin.push("Atrasados: " + r.atrasados.length + " · " + plata(r.totales.atrasados, mon));
    if (!lin.length) return null;
    return { titulo: lunes ? "Pagos de la semana" : "Pagos de hoy", cuerpo: lin.join("\n") };
}

module.exports = { archivosDeTab, MESES, nrm, num, r2, mesDe, serieAFecha, fechaASerie, a1, colDeLetra, fechaDe, cuadros, diasDePago, compromisosDetalle, compromisosPrestamos, mesColumna, planPago, textosEstado, resumenAviso, textoAviso, plata, masDias, clave };
