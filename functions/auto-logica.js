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
    tolerancia_bs: 50, tolerancia_pct: 2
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

module.exports = { PAISES, CFG, cfgDe, local, sumarDias, mesAnterior, finDeMes, norm, slug, nombreBonito, primerNombre, corta, plata, minutos,
    alertasCaja, alertasMolinete, conciliar, puntajes, telefonoWa, mensajeRenov, mensajeVencido, GUION_VENCIDO, textoCierre };
