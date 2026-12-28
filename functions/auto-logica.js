/* =====================================================================================================
   Automatizaciones · lógica pura (sin red ni base): la usan el servidor (auto.js) y las pruebas.
   Bolivia y Paraguay: las mismas reglas; cada país con sus datos.
   ===================================================================================================== */
"use strict";

const PAISES = {
    bolivia: { tz: "America/La_Paz", moneda: "Bs", nombre: "Bolivia", prefijo: "" },
    paraguay: { tz: "America/Asuncion", moneda: "Gs", nombre: "Paraguay", prefijo: "py_" }
};
/* Lo que se puede ajustar desde la pantalla (auto_cfg/<pais>); esto es lo que vale si no se tocó nada. */
const CFG = {
    abre: 6, cierra: 22,          // horario de las sucursales (horas enteras)
    caja_horas: 14,               // una caja abierta más de esto es alerta
    caja_cierre: "22:30",         // después de esta hora, una caja abierta es alerta
    molinete_desde: 7, molinete_hasta: 21,   // en este horario, 2 horas sin ninguna entrada es alerta
    renov_desde: 3, renov_hasta: 7,          // se avisa a quienes vencen dentro de 3 a 7 días (una sola vez por vencimiento)
    vencidos_dias: 30, cola_por_sucursal: 120,
    tolerancia_bs: 50, tolerancia_pct: 2,
    vigia_desde: 9, vigia_hasta: 21,          // el vigía mira cada hora en este horario
    vigia_ventas_desde: 15,                   // desde esta hora compara las ventas del día con un día normal
    vigia_ventas_pct: 35,                     // menos de este % de un día normal (mismo día de la semana) es alerta
    vigia_anul_monto: 300,                    // anulaciones del día que suman esto o más (en Bs o Gs ×1000) son alerta alta
    vigia_cambio_dias: 30,                    // un cambio manual de fecha de 30 días o más es alerta
    riesgo_dias: 10                           // clientes con plan vigente que no vienen hace 10 días o más
};
function cfgDe(d) { const c = Object.assign({}, CFG); Object.keys(d || {}).forEach((k) => { if (k in CFG && d[k] != null && d[k] !== "") c[k] = typeof CFG[k] === "number" ? Number(d[k]) : String(d[k]); }); return c; }

/* Fecha y hora locales del país. */
function local(tz, fecha) {
    const p = {}; new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" })
        .formatToParts(fecha || new Date()).forEach((x) => { p[x.type] = x.value; });
    return { fecha: p.year + "-" + p.month + "-" + p.day, hora: Number(p.hour), min: Number(p.minute), hm: p.hour + ":" + p.minute, mes: p.year + "-" + p.month, dia: Number(p.day) };
}
function sumarDias(iso, n) { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function mesAnterior(m) { let y = +m.slice(0, 4), mm = +m.slice(5, 7) - 1; if (mm < 1) { mm = 12; y--; } return y + "-" + String(mm).padStart(2, "0"); }
function finDeMes(m) { const y = +m.slice(0, 4), mm = +m.slice(5, 7); return new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10); }
function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim(); }
function slug(s) { return norm(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "x"; }
function nombreBonito(n) { return String(n || "").toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase()).replace(/\s+/g, " ").trim(); }
function primerNombre(n) { return nombreBonito(String(n || "").trim().split(/\s+/)[0] || ""); }
function corta(iso) { const p = String(iso || "").slice(0, 10).split("-"); return p.length === 3 ? p[2] + "/" + p[1] : "—"; }
function miles(n, pais) { return Math.round(Number(n) || 0).toLocaleString(pais === "paraguay" ? "es-PY" : "es-BO"); }
function plata(n, pais) { return (pais === "paraguay" ? "Gs " : "Bs ") + miles(n, pais); }
/* Minutos entre dos "AAAA-MM-DDTHH:MM" locales (sin zona: los dos en la hora del país). */
function minutos(desde, hasta) { const a = Date.parse(String(desde).slice(0, 16) + ":00Z"), b = Date.parse(String(hasta).slice(0, 16) + ":00Z"); return isNaN(a) || isNaN(b) ? null : Math.round((b - a) / 60000); }

/* ---------- A1 · cajas ----------
   cajas: [{ key_caja, sucursal, apertura "AAAA-MM-DDTHH:MM:SS" (hora local), cajero, tipo }]. Las cajas del QR de la app
   (tipo "qr", «Vendedor Qr») quedan abiertas siempre: no cuentan. */
function alertasCaja(cajas, ahora, cfg) {
    const c = cfgDe(cfg), ahoraTxt = ahora.fecha + "T" + ahora.hm, out = [];
    (cajas || []).forEach((x) => {
        if (!x || !x.apertura || x.tipo === "qr" || /vendedor\s*qr/i.test(x.cajero || "")) return;
        const m = minutos(x.apertura, ahoraTxt); if (m == null) return;
        const h = Math.floor(m / 60), suc = String(x.sucursal || "Sin sucursal").trim(), quien = nombreBonito(x.cajero) || "sin cajero";
        let texto = null, nivel = "media";
        if (String(x.apertura).slice(0, 10) < ahora.fecha) { texto = "Caja de " + quien + " abierta desde el " + corta(x.apertura) + " (" + h + " h): no se cerró."; nivel = "alta"; }
        else if (h >= c.caja_horas) texto = "Caja de " + quien + " abierta hace " + h + " h (desde las " + String(x.apertura).slice(11, 16) + ").";
        else if (ahora.hm >= c.caja_cierre) texto = "Caja de " + quien + " sigue abierta después de las " + c.caja_cierre + ".";
        if (texto) out.push({ id: "caja_" + slug(x.key_caja || suc + "-" + x.apertura), tipo: "caja", nivel, sucursal: suc, texto, desde: String(x.apertura).slice(0, 16) });
    });
    return out;
}

/* ---------- O1 · molinetes ----------
   estado: respuesta de estado_molinetes (Bolivia). Alerta si hay entradas manuales y ninguna por molinete (molinete caído)
   o si en el horario no entró nadie en las últimas horas en una sucursal que hoy sí tuvo entradas. */
function alertasMolinete(estado, ahora, cfg) {
    const c = cfgDe(cfg), out = [], horas = Number(estado && estado.ventana_horas) || 2;
    ((estado && estado.sucursales) || []).forEach((s) => {
        const suc = String(s.sucursal || "").trim(); if (!suc) return;
        const base = "mol_" + slug(suc) + "_" + ahora.fecha;
        if (/^alerta/i.test(String(s.estado || "")) || (Number(s.manual_ventana) > 0 && !Number(s.molinete_ventana)))
            out.push({ id: base + "_caido", tipo: "molinete", nivel: "alta", sucursal: suc, texto: "Molinete sin registrar: " + (Number(s.manual_ventana) || 0) + " entradas manuales y ninguna por molinete en " + horas + " h. Última por molinete: " + (s.ultima_por_molinete ? String(s.ultima_por_molinete).slice(11, 16) : "—") + ".", desde: ahora.fecha + "T" + ahora.hm });
        else if (ahora.hora >= c.molinete_desde && ahora.hora < c.molinete_hasta && !Number(s.molinete_ventana) && !Number(s.manual_ventana) && (Number(s.molinete_hoy) || 0) + (Number(s.manual_hoy) || 0) > 0)
            out.push({ id: base + "_sin", tipo: "molinete", nivel: "media", sucursal: suc, texto: "Sin ninguna entrada en las últimas " + horas + " h en horario de atención (¿molinete apagado o sucursal cerrada?).", desde: ahora.fecha + "T" + ahora.hm });
    });
    return out;
}

/* ---------- A2 · caja contra banco (un día) ----------
   ventasSuc: filas de reporte_ventas agrupado por sucursal ({ grupo, transferencia, qr, efectivo }).
   banco: filas de movimientos_banco ({ tipo, monto, cuenta, sucursal, descripcion }).
   Transferencias y QR cobrados en caja → cuenta «TRANSFERENCIA»; efectivo → depósitos de cierre en «DIARIOS». */
function conciliar(ventasSuc, banco, pais, cfg) {
    const c = cfgDe(cfg), por = {};
    const de = (s) => { const k = norm(s) || "sin sucursal"; return por[k] || (por[k] = { sucursal: String(s || "Sin sucursal").trim(), t_caja: 0, t_banco: 0, e_caja: 0, e_banco: 0 }); };
    (ventasSuc || []).forEach((f) => { const x = de(f.grupo || f.sucursal); x.t_caja += (Number(f.transferencia) || 0) + (Number(f.qr) || 0); x.e_caja += Number(f.efectivo) || 0; });
    (banco || []).forEach((m) => {
        if (m.tipo !== "ingreso") return; const cu = String(m.cuenta || "").toUpperCase(), x = de(m.sucursal);
        if (cu.indexOf("TRANSFERENCIA") >= 0 || cu.indexOf("QR") >= 0) x.t_banco += Number(m.monto) || 0;
        else if (cu.indexOf("DIARIOS") >= 0) x.e_banco += Number(m.monto) || 0;
    });
    const tol = (base) => Math.max(c.tolerancia_bs, Math.abs(base) * c.tolerancia_pct / 100), out = [];
    Object.keys(por).sort().forEach((k) => {
        const x = por[k];
        [["transferencia", "Transferencias y QR", x.t_caja, x.t_banco], ["efectivo", "Efectivo (depósito de cierre)", x.e_caja, x.e_banco]].forEach((r) => {
            const d = r[3] - r[2];
            if (Math.abs(d) <= tol(r[2])) return;
            /* Efectivo: el banco puede mostrar más por los fondos de apertura; solo preocupa cuando falta. */
            if (r[0] === "efectivo" && d > 0) return;
            out.push({ sucursal: x.sucursal, concepto: r[0], titulo: r[1], en_caja: Math.round(r[2]), en_banco: Math.round(r[3]), diferencia: Math.round(d),
                texto: r[1] + " de " + x.sucursal + ": en caja " + plata(r[2], pais) + ", en el banco " + plata(r[3], pais) + (d < 0 ? " → faltan " + plata(-d, pais) + " en el banco." : " → sobran " + plata(d, pais) + " en el banco (¿cobro sin registrar en caja?).") });
        });
    });
    return out;
}

/* ---------- P1 · entrenador del mes ----------
   actual / anterior: entrenadores de asistencia_por_instructor (mes y mes anterior). Uno por sucursal (la primera que
   figura, que es donde más da clase). Puntaje 0–100: alumnos distintos 40 · promedio por turno 30 · crecimiento 20 ·
   turnos con alumnos 10 (cada uno comparado con el mejor de su sucursal). */
function puntajes(actual, anterior) {
    const ant = {}; (anterior || []).forEach((x) => { ant[x.key_entrenador] = Number(x.clientes_distintos) || 0; });
    const grupos = {};
    (actual || []).forEach((x) => {
        if (!x || !x.entrenador || !String(x.entrenador).trim()) return;   // sin nombre en el sistema: no se puede proponer
        const suc = String(x.sucursales || "").split(",")[0].trim() || "Sin sucursal", a = Number(x.clientes_distintos) || 0, b = ant[x.key_entrenador];
        (grupos[suc] = grupos[suc] || []).push({ key_entrenador: x.key_entrenador, nombre: nombreBonito(x.entrenador), sucursal: suc, alumnos: a, promedio: Number(x.promedio_por_turno) || 0,
            turnos: Number(x.turnos_con_alumnos) || 0, asistencias: Number(x.asistentes) || 0, crecimiento: b ? Math.round((a / b - 1) * 100) : null });
    });
    const res = {};
    Object.keys(grupos).sort().forEach((s) => {
        const l = grupos[s], mx = (k) => Math.max(1, ...l.map((x) => x[k]));
        const mA = mx("alumnos"), mP = mx("promedio"), mT = mx("turnos");
        l.forEach((x) => {
            const cr = x.crecimiento == null ? 0.5 : Math.min(1, Math.max(0, (x.crecimiento + 50) / 100));
            x.puntaje = Math.round(40 * x.alumnos / mA + 30 * x.promedio / mP + 20 * cr + 10 * x.turnos / mT);
        });
        l.sort((a, b) => b.puntaje - a.puntaje || b.alumnos - a.alumnos);
        const g = l[0];
        g.motivo = g.alumnos + " alumnos distintos, " + String(g.promedio).replace(".", ",") + " por clase" + (g.crecimiento != null ? ", " + (g.crecimiento >= 0 ? "+" : "") + g.crecimiento + " % contra el mes anterior" : "") + " (puntaje " + g.puntaje + "/100).";
        res[s] = { propuesto: g, ranking: l.slice(0, 8) };
    });
    return res;
}

/* ---------- V1 / V2 · mensajes ---------- */
function telefonoWa(t, pais) {
    let d = String(t || "").replace(/\D/g, "");
    if (pais === "paraguay") { if (d.indexOf("595") !== 0) { d = d.replace(/^0+/, ""); if (d.length === 9) d = "595" + d; } return d.length >= 11 ? d : ""; }
    if (d.length === 8) d = "591" + d;
    return d.length >= 11 ? d : "";
}
function mensajeRenov(c) {
    const n = primerNombre(c.cliente), dias = Number(c.dias);
    const cuando = dias <= 0 ? "vence hoy" : dias === 1 ? "vence mañana" : "vence el " + corta(c.fecha_fin);
    return "Hola" + (n ? " " + n : "") + ", te escribimos de Calistenia Company. " + (c.paquete ? (/^(plan|paquete|promo|beca)\b/i.test(String(c.paquete).trim()) ? "Tu " : "Tu plan ") + nombreBonito(c.paquete) : "Tu plan") + " " + cuando +
        ". Renovalo antes y seguí entrenando sin cortar tu ritmo. ¿Te ayudamos a renovarlo? Respondé este mensaje.";
}
function mensajeVencido(c) {
    const n = primerNombre(c.cliente);
    return "Hola" + (n ? " " + n : "") + ", te extrañamos en Calistenia" + (c.sucursal ? " " + String(c.sucursal).trim() : "") + ". Tu plan venció el " + corta(c.fecha_fin) +
        ". ¿Volvés esta semana? Tenemos tu lugar en la clase. Respondé y te pasamos los horarios y la promo de regreso.";
}
const GUION_VENCIDO = "1) Saludá por el nombre y presentate (ATC de la sucursal). 2) Preguntá cómo está y por qué dejó de venir (escuchá). " +
    "3) Ofrecé volver esta semana: horario que le quede bien y la promo vigente. 4) Si no puede, preguntá cuándo sí y anotá el seguimiento.";

/* ---------- A3 · cierre del día: texto corto para el director ---------- */
function textoCierre(r, pais) {
    const l = [];
    l.push("Ventas: " + plata(r.ventas_total, pais) + (r.ventas_n != null ? " en " + r.ventas_n + (r.ventas_n === 1 ? " venta" : " ventas") : "") + (r.snacks ? " · snacks y alquileres " + plata(r.snacks, pais) : "") + ".");
    if (r.mejor_sucursal) l.push("Mejor sucursal: " + r.mejor_sucursal.nombre + " (" + plata(r.mejor_sucursal.total, pais) + ").");
    if (r.visitas != null) l.push("Asistencia: " + miles(r.visitas, pais) + " visitas" + (r.variacion_pct != null ? " (" + (r.variacion_pct >= 0 ? "+" : "") + r.variacion_pct + " % contra el mismo día de la semana pasada)" : "") + ".");
    else l.push("Asistencia: " + (r.aviso_asistencia || "sin dato."));
    if (r.cajas_abiertas) l.push("Cajas todavía abiertas: " + r.cajas_abiertas + ".");
    if (r.alertas_dia) l.push("Alertas del día: " + r.alertas_dia + (r.alertas_abiertas ? " (" + r.alertas_abiertas + " siguen abiertas)" : "") + ".");
    if (r.por_vencer != null) l.push("Vencen en 7 días: " + r.por_vencer + (r.por_vencer === 1 ? " cliente" : " clientes") + (r.renov_pendientes ? " · " + r.renov_pendientes + (r.renov_pendientes === 1 ? " mensaje" : " mensajes") + " de renovación esperando tu «sí»" : "") + ".");
    if (r.tareas_banco) l.push("Diferencias caja contra banco sin resolver: " + r.tareas_banco + ".");
    return l.join("\n");
}

/* =====================================================================================================
   Vigía, resumen de la mañana y clientes en riesgo (dic 2026, «que avise él»). Las mismas reglas en los dos
   países; lo que un país todavía no tiene en el ERP simplemente no se revisa (queda el aviso en la pantalla).
   ===================================================================================================== */
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
function diaSemana(iso) { return DIAS[new Date(String(iso).slice(0, 10) + "T12:00:00Z").getUTCDay()]; }
function nombreMes(m) { return MESES[(+String(m).slice(5, 7) || 1) - 1]; }
function promedio(l) { const v = (l || []).map(Number).filter((n) => isFinite(n) && n > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; }
function pctTxt(a, b) { if (!(b > 0)) return ""; const r = Math.round((a / b - 1) * 100); return (r >= 0 ? "+" : "") + r + " %"; }
function montoMin(c, pais) { return pais === "paraguay" ? c.vigia_anul_monto * 1000 : c.vigia_anul_monto; }

/* Ventas del día. hoy = { total, n } hasta ahora; base = totales del mismo día de la semana de las 4 semanas anteriores.
   Sin ninguna venta cargada a la hora de revisar: alerta alta (en Paraguay suele ser que no se cargan en el ERP). */
function vigiaVentas(hoy, base, ahora, pais, cfg) {
    const c = cfgDe(cfg);
    if (ahora.hora < c.vigia_ventas_desde) return [];
    const t = Number(hoy && hoy.total) || 0, n = Number(hoy && hoy.n) || 0, b = promedio(base), dia = diaSemana(ahora.fecha);
    const id = "vig_ventas_" + ahora.fecha, desde = ahora.fecha + "T" + ahora.hm;
    if (!n && !t) return [{ id, tipo: "vigia", etiqueta: "Ventas", nivel: "alta", sucursal: "Todas", desde,
        texto: "Hoy no hay ninguna venta cargada hasta las " + ahora.hm + (b ? " (un " + dia + " normal cierra con " + plata(b, pais) + ")" : "") + "." + (pais === "paraguay" ? " ¿Se están cargando las ventas en el ERP?" : " ¿Se están registrando en el sistema?") }];
    if (!b || t >= b * c.vigia_ventas_pct / 100) return [];
    return [{ id, tipo: "vigia", etiqueta: "Ventas", nivel: t < b * 0.15 ? "alta" : "media", sucursal: "Todas", desde,
        texto: "Ventas de hoy muy por debajo de lo normal: " + plata(t, pais) + " en " + n + (n === 1 ? " venta" : " ventas") + " a las " + ahora.hm + "; un " + dia + " normal cierra con " + plata(b, pais) + "." }];
}

/* Control: ventas anuladas hoy (una alerta con el detalle) y cambios manuales de fecha grandes (una por cliente).
   elim: filas de reporte_paquetes_eliminados; cambios: filas de reporte_cambios_fecha. */
function vigiaControl(elim, cambios, fecha, pais, cfg) {
    const c = cfgDe(cfg), out = [];
    const hoyE = (elim || []).filter((x) => String(x.fecha_eliminacion || "").slice(0, 10) === fecha);
    if (hoyE.length) {
        const tot = hoyE.reduce((a, x) => a + (Number(x.monto) || 0), 0), sucs = Array.from(new Set(hoyE.map((x) => String(x.sucursal || "").trim()).filter(Boolean)));
        const det = hoyE.slice(0, 4).map((x) => (nombreBonito(x.paquete) || "Paquete") + " " + plata(x.monto, pais) + " en " + String(x.sucursal || "—").trim() + " por " + (nombreBonito(x.responsable) || "—") +
            (String(x.motivo || "").trim() ? " («" + String(x.motivo).trim().slice(0, 70) + "»)" : " (sin motivo)"));
        out.push({ id: "vig_anul_" + fecha, tipo: "vigia", etiqueta: "Anulaciones", nivel: tot >= montoMin(c, pais) || hoyE.length >= 3 ? "alta" : "media", sucursal: sucs.length === 1 ? sucs[0] : "Varias",
            desde: fecha + "T" + String(hoyE[hoyE.length - 1].fecha_eliminacion || "").slice(11, 16),
            texto: hoyE.length + (hoyE.length === 1 ? " venta anulada" : " ventas anuladas") + " hoy por " + plata(tot, pais) + ": " + det.join("; ") + (hoyE.length > 4 ? "; y " + (hoyE.length - 4) + " más." : ".") });
    }
    (cambios || []).forEach((x) => {
        if (String(x.fecha_on || "").slice(0, 10) !== fecha || x.origen !== "cambio_fecha" || Math.abs(Number(x.dias) || 0) < c.vigia_cambio_dias) return;
        out.push({ id: "vig_fecha_" + slug(x.key_cliente || x.cliente) + "_" + fecha, tipo: "vigia", etiqueta: "Cambio de fecha", nivel: "media", sucursal: String(x.sucursal || "—").trim(), desde: String(x.fecha_on).slice(0, 16),
            texto: "Le movieron " + Math.abs(Number(x.dias)) + " días el plan a " + nombreBonito(x.cliente) + (x.paquete ? " (" + nombreBonito(x.paquete) + ")" : "") + ": vencía el " + corta(x.fecha_fin_anterior) + ", ahora vence el " + corta(x.fecha_fin_nueva) +
                ". Lo hizo " + (nombreBonito(x.responsable) || "—") + (String(x.descripcion || "").trim() ? " («" + String(x.descripcion).trim().slice(0, 70) + "»)." : ", sin motivo escrito.") });
    });
    return out;
}

/* Cajas cerradas hoy con monto de cierre 0 (no se contó el efectivo). cajas: [{ cajero, fecha_cierre, monto_cierre }]. */
function vigiaCajasCero(cajas, fecha) {
    const l = (cajas || []).filter((x) => x && "monto_cierre" in x && String(x.fecha_cierre || "").slice(0, 10) === fecha && !(Number(x.monto_cierre) > 0));
    if (!l.length) return [];
    const quien = Array.from(new Set(l.map((x) => nombreBonito(x.cajero) || "sin cajero")));
    return [{ id: "vig_caja0_" + fecha, tipo: "vigia", etiqueta: "Cierre de caja", nivel: "media", sucursal: String(l[0].sucursal || "Todas").trim(), desde: fecha + "T" + String(l[0].fecha_cierre).slice(11, 16),
        texto: (l.length === 1 ? "Una caja se cerró" : l.length + " cajas se cerraron") + " hoy con monto de cierre 0: no se contó el efectivo al cerrar (" + quien.join(", ") + ")." }];
}

/* Decisiones de la bitácora con fecha vencida y todavía abiertas. */
function vigiaDecisiones(lista, fecha) {
    return (lista || []).filter((d) => d && d.estado === "abierta" && d.vence && String(d.vence).slice(0, 10) < fecha).map((d) => ({
        id: "vig_dec_" + slug(d.id), tipo: "vigia", etiqueta: "Decisión", nivel: "media", sucursal: d.responsable ? String(d.responsable).slice(0, 60) : "Dirección", desde: String(d.vence).slice(0, 10) + "T00:00",
        texto: "Venció el " + corta(d.vence) + " sin marcarse hecha: «" + String(d.texto || "").slice(0, 160) + "»" + (d.responsable ? " · a cargo de " + d.responsable : "") + "." }));
}

/* Proyección del mes (la misma que la vista del grupo): si el mes pasado tiene datos, «como vino el mes pasado»
   (mes × mes pasado completo ÷ mes pasado al mismo día); si no, al ritmo de los días cerrados. Nunca menos de lo hecho. */
function proyeccion(mes, ant, antMes, dia, diasMes) {
    mes = Number(mes) || 0;
    if (ant > 0 && antMes > 0) return { valor: Math.max(mes, Math.round(mes * antMes / ant)), metodo: "mes_pasado" };
    if (dia > 0) return { valor: Math.max(mes, Math.round(mes / dia * diasMes)), metodo: "ritmo" };
    return { valor: mes, metodo: "ritmo" };
}

/* Clientes en riesgo: plan vigente y sin venir hace N días (clientes_sin_asistir). Los que vencen antes, primero. */
function riesgo(filas, pais) {
    const por = {}, l = (filas || []).filter((x) => x && x.cliente);
    l.forEach((x) => { const s = String(x.sucursal || "Sin sucursal").trim(); por[s] = (por[s] || 0) + 1; });
    const lista = l.slice().sort((a, b) => String(a.fecha_fin).localeCompare(String(b.fecha_fin)) || (Number(b.dias_sin_venir) || 0) - (Number(a.dias_sin_venir) || 0)).slice(0, 300)
        .map((x) => ({ key_usuario: x.key_usuario || null, cliente: nombreBonito(x.cliente), sucursal: String(x.sucursal || "").trim(), paquete: x.paquete || "", fecha_fin: String(x.fecha_fin || "").slice(0, 10),
            dias_sin_venir: Number(x.dias_sin_venir) || 0, nunca_vino: !!x.no_vino_con_este_paquete, wa: telefonoWa(x.telefono, pais) || null }));
    return { total: l.length, nunca_vinieron: l.filter((x) => x.no_vino_con_este_paquete).length, por_sucursal: por, lista };
}
function mensajeRiesgo(c) {
    const n = primerNombre(c.cliente);
    return "Hola" + (n ? " " + n : "") + ", te escribimos de Calistenia" + (c.sucursal ? " " + c.sucursal : "") + ". Hace unos días que no te vemos y tu plan sigue activo" + (c.fecha_fin ? " hasta el " + corta(c.fecha_fin) : "") +
        ". ¿Todo bien? Te guardamos lugar en la clase que te quede mejor esta semana.";
}

/* Resumen de la mañana: texto corto para el director (llega al teléfono). */
function textoManana(r, pais) {
    const l = [];
    if (r.ayer) l.push("Ayer (" + diaSemana(r.ayer.fecha) + " " + corta(r.ayer.fecha) + "): " + plata(r.ayer.total, pais) + (r.ayer.n != null ? " en " + r.ayer.n + (r.ayer.n === 1 ? " venta" : " ventas") : "") +
        (r.ayer.base > 0 ? " (" + pctTxt(r.ayer.total, r.ayer.base) + " contra el " + diaSemana(r.ayer.fecha) + " anterior)" : "") + ".");
    if (r.mes) l.push(nombreMes(r.mes.mes).replace(/^./, (m) => m.toUpperCase()) + " al " + corta(r.mes.hasta) + ": " + plata(r.mes.total, pais) + (r.mes.ant > 0 ? " (" + pctTxt(r.mes.total, r.mes.ant) + " contra el mismo tramo de " + nombreMes(r.mes.mes_ant) + ")" : "") +
        (r.mes.cerrado ? ". Mes cerrado." : ". Si sigue así, cierra en " + plata(r.mes.proyeccion, pais) + (r.mes.metodo === "mes_pasado" ? " (según cómo vino " + nombreMes(r.mes.mes_ant) + ")" : " (al ritmo de lo que va)") + "."));
    const p = [];
    if (r.alertas) p.push(r.alertas + (r.alertas === 1 ? " alerta abierta" : " alertas abiertas"));
    if (r.renov) p.push(r.renov + (r.renov === 1 ? " renovación esperando" : " renovaciones esperando") + " tu «sí»");
    if (r.banco) p.push(r.banco + (r.banco === 1 ? " diferencia" : " diferencias") + " caja contra banco");
    if (r.dec_vencidas) p.push(r.dec_vencidas + (r.dec_vencidas === 1 ? " decisión vencida" : " decisiones vencidas"));
    if (r.dec_hoy) p.push(r.dec_hoy + (r.dec_hoy === 1 ? " decisión vence hoy" : " decisiones vencen hoy"));
    l.push(p.length ? "Para resolver hoy: " + p.join(" · ") + "." : "Nada pendiente para resolver hoy.");
    if (r.riesgo) {
        const top = Object.keys(r.riesgo.por_sucursal || {}).map((k) => [k, r.riesgo.por_sucursal[k]]).sort((a, b) => b[1] - a[1]).slice(0, 3);
        l.push("Clientes en riesgo: " + miles(r.riesgo.total, pais) + " con el plan vigente que no vienen hace " + r.riesgo.dias + " días o más" + (top.length ? " (más en " + top.map((x) => x[0] + " " + x[1]).join(", ") + ")" : "") + ".");
    } else if (r.aviso_riesgo) l.push(r.aviso_riesgo);
    if (r.errores && r.errores.length) l.push("No se pudo leer: " + r.errores.length + (r.errores.length === 1 ? " dato." : " datos."));
    return l.join("\n");
}

/* ---------- Listas básicas de cada ATC (pedido del director, 28/12/2026) ----------
   Vencen hoy, vencieron ayer, vencieron en la semana (2 a 7 días) y vencen mañana o pasado. Se reparten solas entre las ATC de
   la sucursal y viven en com_asignacion, como las listas de la Jefa: el campo «vence» dice en qué bloque va (lo calcula la pantalla
   con la fecha del día, así pasa solo de «hoy» a «ayer»). «basica» = la creó el servidor. */
const BAS_ATRAS = 7, BAS_ADELANTE = 2, BAS_GUARDA = 30;
function difDias(a, b) { return Math.round((Date.parse(String(a).slice(0, 10) + "T12:00:00Z") - Date.parse(String(b).slice(0, 10) + "T12:00:00Z")) / 864e5); }
function bloqueVence(vence, hoy) { const d = difDias(vence, hoy); return d === 0 ? "hoy" : d === -1 ? "ayer" : d < 0 && d >= -BAS_ATRAS ? "semana" : d > 0 && d <= BAS_ADELANTE ? "prox" : null; }
function textoBasica(x, hoy) {
    const fin = String(x.fecha_fin).slice(0, 10), d = difDias(fin, hoy), suc = String(x.sucursal || "").trim();
    const pase = x.fecha_inicio && difDias(fin, x.fecha_inicio) <= 1, c = { cliente: x.cliente, paquete: x.paquete, sucursal: suc, fecha_fin: fin, dias: d };
    return { grupo: pase ? "pases" : d >= 0 ? "vencen" : "v1", grupo_titulo: d === 0 ? "Vence hoy" : d === 1 ? "Vence mañana" : d === 2 ? "Vence pasado mañana" : d === -1 ? "Venció ayer" : "Venció en la semana",
        dato: (d >= 0 ? "Vence el " : "Venció el ") + corta(fin) + (x.paquete ? " · " + String(x.paquete).trim() : ""), mensaje: d >= 0 ? mensajeRenov(c) : mensajeVencido(c) };
}
/* o = { hoy, ahora, filas (por vencer y vencidos del ERP), asig {id: doc}, vivas [{id, …}] (asignaciones con «vence»), equipo [{key, nombre, sucursales, estado}],
     quitadas {"atc|sucursal": …}, ventana (días hacia atrás que cubren las filas), contactados (Set o null = no dar de baja), unaSede }
   Devuelve { poner [{id, d, nuevo}], resumen {sucursal: {hoy, ayer, semana, prox, atc}}, sin_atc, renovaron, bajas }. */
/* Una ATC anotada por nombre antes de su primer ingreso (com_config/atc_sucursales) queda sola en su sucursal: mismo primer nombre y
   otra palabra en común, sin empates. Devuelve [{key, sucursal}]. */
function ubicar(equipo, planilla, quitadas) {
    const pal = (t) => norm(t).split(/[^a-z0-9ñ]+/).filter((w) => w.length > 1), l = [];
    (equipo || []).forEach((e) => {
        if (Number(e.estado == null ? 1 : e.estado) <= 0 || (e.sucursales || []).length) return;
        const a = pal(e.nombre); let max = 0, mejor = null, empate = false;
        (planilla || []).forEach((f) => { const b = pal(f.nombre), n = a[0] && a[0] === b[0] ? b.filter((w) => a.indexOf(w) >= 0).length : 0; if (n < 2) return; if (n > max) { max = n; mejor = f; empate = false; } else if (n === max) empate = true; });
        if (mejor && !empate && !(quitadas || {})[e.key + "|" + mejor.sucursal]) l.push({ key: e.key, sucursal: mejor.sucursal });
    });
    return l;
}
function basicas(o) {
    const hoy = o.hoy, eq = (o.equipo || []).filter((e) => Number(e.estado == null ? 1 : e.estado) > 0), porKey = {}; eq.forEach((e) => { porKey[e.key] = e; });
    const cl = (x) => String(x.key_usuario || "").trim().replace(/\//g, "-").slice(0, 120), poner = [], resumen = {}, enErp = {}, carga = {}, pareja = {}, vistos = {};
    let sinAtc = 0, renovaron = 0, bajas = 0;
    (o.filas || []).forEach((x) => { const k = cl(x); if (k) enErp[k] = String(x.fecha_fin).slice(0, 10); });
    const activa = (a) => a && Number(a.estado == null ? 1 : a.estado) > 0;
    const suma = (ej, b) => { carga[ej + "|" + b] = (carga[ej + "|" + b] || 0) + 1; };
    const orden = { hoy: 0, ayer: 1, semana: 2, prox: 3 };
    const lista = (o.filas || []).map((x) => ({ x, k: cl(x), b: bloqueVence(x.fecha_fin, hoy) })).filter((r) => r.k && r.b && !vistos[r.k] && (vistos[r.k] = 1));
    /* Quién cubre cada sucursal: la ATC que la tiene cargada en «Mi equipo» o, si nadie se la cargó todavía, la que tiene una lista que la
       Jefa le dio de esa sucursal en los últimos 14 días (lo que tomó sola de la cola no cuenta). Entre ellas, si unas trabajaron en los
       últimos 10 días y otras no, reparten solo las que trabajan: una ATC que ya no viene no se queda con los clientes. */
    const cubre = {}, delCache = {}, inactivas = {};
    (o.listas || []).forEach((a) => { if (activa(a) && a.lote && !a.basica && a.key_usuario_registro !== a.key_ejecutiva && difDias(hoy, a.fecha_on) <= 14) (cubre[a.key_ejecutiva] = cubre[a.key_ejecutiva] || {})[norm(a.sucursal)] = 1; });
    const trabaja = (e) => !o.actividad || o.actividad.has(e.key) || [e.fecha_on, e.fecha_edicion].some((f) => f && difDias(hoy, f) <= 10);
    const deSuc = (nSuc) => {
        if (delCache[nSuc]) return delCache[nSuc];
        const quitada = (e) => Object.keys(o.quitadas || {}).some((q) => q.split("|")[0] === e.key && norm(q.split("|").slice(1).join("|")) === nSuc);
        let de = eq.filter((e) => !quitada(e) && ((e.sucursales || []).length ? e.sucursales.some((s) => norm(s) === nSuc) : (cubre[e.key] || {})[nSuc]));
        if (!de.length && o.unaSede) de = eq;
        const vivas = de.filter(trabaja);
        if (vivas.length) { de.forEach((e) => { if (vivas.indexOf(e) < 0) inactivas[e.key] = 1; }); de = vivas; }
        return (delCache[nSuc] = de.slice().sort((p, q) => String(p.key).localeCompare(String(q.key))));
    };
    /* Primero lo que ya tiene dueña: se respeta y cuenta para el reparto. Lo que repartió el sistema y nadie contactó se puede mover:
       si quien lo tiene ya no cubre la sucursal, o si a otra ATC de esa sucursal no le tocó nadie. */
    const porSuc = {};
    lista.forEach((r) => {
        const a = o.asig[r.k]; r.a = a; r.n = norm(r.x.sucursal); r.duena = activa(a) && porKey[a.key_ejecutiva] ? a.key_ejecutiva : null;
        r.libre = !!(r.duena && a.basica && !a.key_usuario_edicion && o.contactos && !o.contactos.has(r.k));
        (porSuc[r.n] = porSuc[r.n] || []).push(r);
    });
    Object.keys(porSuc).forEach((n) => {
        const l = porSuc[n], de = deSuc(n), libres = l.filter((r) => r.libre);
        const sinNadie = libres.length > 1 && de.some((e) => !l.some((r) => r.duena === e.key));
        if (de.length) libres.forEach((r) => { if (sinNadie || !de.some((e) => e.key === r.duena)) r.duena = null; });
    });
    lista.forEach((r) => { if (r.duena) { suma(r.duena, r.b); suma(r.duena, "*"); if (r.x.key_paquete_venta) pareja[r.x.key_paquete_venta] = r.duena; } });
    lista.sort((p, q) => orden[p.b] - orden[q.b] || (q.b === "prox" ? 1 : -1) * String(q.x.fecha_fin).localeCompare(String(p.x.fecha_fin)) || String(p.x.cliente).localeCompare(String(q.x.cliente)));
    lista.forEach((r, i) => {
        const x = r.x, a = r.a, fin = String(x.fecha_fin).slice(0, 10), nSuc = norm(x.sucursal);
        let suc = String(x.sucursal || "").trim() || "Sin sucursal";
        const de = deSuc(nSuc);
        suc = de.reduce((v, e) => v || (e.sucursales || []).filter((s) => norm(s) === nSuc)[0], null) || suc;
        const R = resumen[suc] || (resumen[suc] = { hoy: 0, ayer: 0, semana: 0, prox: 0, atc: de.length }); R[r.b]++;
        /* La Jefa lo sacó a mano de la lista en este mismo vencimiento: no vuelve. */
        if (a && !activa(a) && a.vence === fin && a.key_usuario_edicion) return;
        const t = textoBasica(x, hoy);
        if (r.duena && (a.vence === fin || (!a.vence && difDias(hoy, a.fecha_on) <= BAS_GUARDA))) {
            /* Ya está en una lista: sigue con la misma ATC y sus contactos; solo se le pone (o refresca) el bloque. */
            const c = {}; if (a.vence !== fin) c.vence = fin; if (a.renovo) c.renovo = null;
            if (a.basica) ["grupo", "grupo_titulo", "dato", "mensaje"].forEach((f) => { if (a[f] !== t[f]) c[f] = t[f]; });
            if (Object.keys(c).length) poner.push({ id: r.k, d: c });
            return;
        }
        let ej = r.duena || (x.key_paquete_venta && de.some((e) => e.key === pareja[x.key_paquete_venta]) ? pareja[x.key_paquete_venta] : null);
        if (!ej) { if (!de.length) { sinAtc++; return; } const car = (e, b) => carga[e.key + "|" + b] || 0; ej = de.slice().sort((p, q) => car(p, r.b) - car(q, r.b) || car(p, "*") - car(q, "*"))[0].key; }
        if (!r.duena) { suma(ej, r.b); suma(ej, "*"); }
        if (r.libre && ej === a.key_ejecutiva && a.vence === fin && a.grupo_titulo === t.grupo_titulo) return;   // quedó donde estaba
        if (x.key_paquete_venta) pareja[x.key_paquete_venta] = ej;
        const n = (o.vivas || []).filter((v) => activa(v) && v.key_ejecutiva === ej && v.sucursal === suc && v.lista_n)[0];
        poner.push({ id: r.k, nuevo: true, d: Object.assign({ key_ejecutiva: ej, motivo: "Lista del día (automática)", estado: 1, fecha_on: o.ahora, key_usuario_registro: "automatico", lote: o.ahora,
            lista_n: n ? n.lista_n : Math.max(1, de.findIndex((e) => e.key === ej) + 1), sucursal: suc, orden: i, nota_jefa: null, cliente: nombreBonito(x.cliente), telefono: x.telefono || null, grupo_n: null, promo: null,
            campana_id: null, paquete_key: null, paquete_nombre: null, correo: (a && a.correo) || null, auto: true, basica: true, vence: fin, renovo: null }, t) });
    });
    /* Los que ya no figuran en el ERP renovaron: salen de los pendientes, sin perder el registro. Los viejos se dan de baja. */
    (o.vivas || []).forEach((v) => {
        if (!activa(v) || !v.vence) return;
        const d = difDias(v.vence, hoy); let c = null;
        if (d >= -(o.ventana || BAS_ATRAS) && d <= BAS_ADELANTE && !enErp[v.id] && !v.renovo) { c = { renovo: hoy }; renovaron++; }
        if (o.contactados && v.basica && d < -BAS_ATRAS && (d < -BAS_GUARDA || (!v.renovo && !c && !o.contactados.has(v.id)))) { c = { estado: 0, fecha_edicion: o.ahora }; bajas++; }
        if (c) poner.push({ id: v.id, d: c });
    });
    return { poner, resumen, sin_atc: sinAtc, renovaron, bajas, inactivas: Object.keys(inactivas) };
}

module.exports = { bloqueVence, textoBasica, basicas, ubicar, PAISES, CFG, cfgDe, local, sumarDias, mesAnterior, finDeMes, norm, slug, nombreBonito, primerNombre, corta, plata, minutos,
    alertasCaja, alertasMolinete, conciliar, puntajes, telefonoWa, mensajeRenov, mensajeVencido, GUION_VENCIDO, textoCierre,
    diaSemana, nombreMes, vigiaVentas, vigiaControl, vigiaCajasCero, vigiaDecisiones, proyeccion, riesgo, mensajeRiesgo, textoManana };
