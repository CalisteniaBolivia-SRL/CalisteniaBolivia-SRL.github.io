/* CRM · Correo masivo, lógica pura: a quién se le puede escribir, qué dice el correo y cuándo se puede enviar. Sin red ni base de datos. */
"use strict";
const crypto = require("crypto");
const C = require("./crm-logica");
const DOMINIO = "capitalcorp-holdings.com", TANDA = 50, RELLENO = 3;
/* Dominios mal escritos que siempre rebotan: se descartan antes de enviar, porque los rebotes arruinan la reputación del dominio. */
const MAL_ESCRITOS = /@(gmail\.(con|co|cm|om|coom|comm)|g?mai\.com|gmial\.com|gamil\.com|gmal\.com|hotmail\.(con|co|cm)|hotmial\.com|hotmal\.com|outlook\.con|yahoo\.con|(test|prueba|correo|ejemplo|example|email|mail|no|x+|a+)\.(com|es|net))$/;
const TIPOS = {
    todos: "Todos los clientes con correo", activos: "Con plan vigente", por_vencer: "Por vencer", vencidos: "Vencidos", nuevos: "Clientes nuevos"
};
const CON_PLAN = ["activos", "por_vencer", "vencidos"];
const falla = (m) => Object.assign(new Error(m), { status: 400 });
const huella = (correo) => crypto.createHash("sha256").update(C.correoClave(correo)).digest("hex").slice(0, 40);
const entero = (v, min, max, def) => { const n = Math.round(Number(v)); return v === "" || v == null || !isFinite(n) ? def : Math.min(max, Math.max(min, n)); };

function segmento(s) {
    s = s || {}; if (!Object.prototype.hasOwnProperty.call(TIPOS, s.tipo)) throw falla("Elegí a quiénes va el correo.");
    const o = { tipo: s.tipo, solo_si: !!s.solo_si, sucursal: CON_PLAN.indexOf(s.tipo) >= 0 ? C.corto(s.sucursal, 80) : "" };
    if (s.tipo === "por_vencer") o.dias = entero(s.dias, 0, 60, 7);
    if (s.tipo === "nuevos") o.dias = entero(s.dias, 1, 365, 30);
    if (s.tipo === "vencidos") { o.desde = entero(s.desde, 1, 729, 1); o.hasta = entero(s.hasta, 1, 730, 60); if (o.hasta < o.desde) throw falla("En «vencidos», el segundo número tiene que ser mayor que el primero."); }
    return o;
}
/* filas: índice del CRM [id, nombre, ci, tel, correo, alta] · plan: filas del sistema (solo segmentos con plan) · no/si: ids por su consentimiento · bajas: huellas. */
function elegir(d) {
    const s = d.segmento, veces = new Map(), porId = new Map(), noCorreos = new Set(), n = { grupo: 0, sin_correo: 0, invalido: 0, no_quiere: 0, baja: 0, repetido: 0, sin_permiso: 0 }, dest = [], vistos = new Set(), suc = {};
    d.filas.forEach((f) => { porId.set(f[0], f); const k = C.correoClave(f[4]); if (k) { veces.set(k, (veces.get(k) || 0) + 1); if (d.no.has(f[0])) noCorreos.add(k); } });
    const limite = s.tipo === "nuevos" ? new Date(Date.parse(d.hoy + "T12:00:00Z") - s.dias * 864e5).toISOString().slice(0, 10) : "";
    const base = CON_PLAN.indexOf(s.tipo) >= 0
        ? (d.plan || []).filter((x) => !s.sucursal || C.llano(x.sucursal) === C.llano(s.sucursal)).map((x) => { const f = porId.get(x.key_usuario); return { id: x.key_usuario, nombre: (f && f[1]) || x.cliente || "", correo: f ? f[4] : "", vence: C.dia(x.fecha_fin), sucursal: C.corto(x.sucursal, 80), plan: C.corto(x.paquete, 120) }; })
        : d.filas.filter((f) => !limite || String(f[5] || "") >= limite).map((f) => ({ id: f[0], nombre: f[1], correo: f[4], vence: "", sucursal: "", plan: "" }));
    base.forEach((x) => {
        n.grupo++;
        if (!String(x.correo || "").trim()) return void n.sin_correo++;
        const k = C.correoClave(x.correo);
        if (!k || k.length > 120 || !/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(k) || /\.\.|\.@|^\./.test(k) || MAL_ESCRITOS.test(k) || veces.get(k) > RELLENO) return void n.invalido++;
        if (noCorreos.has(k)) return void n.no_quiere++;
        if (d.bajas.has(huella(k))) return void n.baja++;
        if (s.solo_si && !d.si.has(x.id)) return void n.sin_permiso++;
        if (vistos.has(k)) return void n.repetido++;
        vistos.add(k); if (x.sucursal) suc[x.sucursal] = (suc[x.sucursal] || 0) + 1;
        dest.push(Object.assign({}, x, { correo: k }));
    });
    return { dest, cuentas: Object.assign(n, { llega: dest.length }), sucursales: suc };
}

/* ---------- contenido ---------- */
const VARIABLES = { nombre: true, sucursal: false, vence: false, plan: false };   // false: solo en segmentos con plan
function enlace(u, que) { let s = String(u || "").trim(); if (!s) return ""; if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]|$)/i.test(s)) s = "https://" + s; let x; try { x = new URL(s); } catch (e) { throw falla("El enlace " + que + " no es válido."); } if (x.protocol !== "https:" || x.username || s.length > 500) throw falla("El enlace " + que + " tiene que empezar con https://"); return x.href; }
function contenido(b, seg) {
    const t = (v, max) => { const s = String(v == null ? "" : v).replace(/\r/g, "").trim(); if (s.length > max) throw falla("Un texto supera los " + max + " caracteres."); return s; };
    const c = { asunto: t(b.asunto, 120).replace(/\s+/g, " "), adelanto: t(b.adelanto, 140).replace(/\s+/g, " "), titulo: t(b.titulo, 120), cuerpo: t(b.cuerpo, 5000), imagen: enlace(b.imagen, "de la imagen"), boton: t(b.boton, 40), boton_url: enlace(b.boton_url, "del botón") };
    if (c.asunto.length < 3) throw falla("Falta el asunto."); if (c.cuerpo.length < 10) throw falla("Falta el texto del correo.");
    if (!!c.boton !== !!c.boton_url) throw falla("El botón necesita su texto y su enlace.");
    [c.asunto, c.adelanto, c.titulo, c.cuerpo, c.boton].forEach((s) => {
        if (/\{\{|\{%/.test(s)) throw falla("Usá una sola llave para los datos: {nombre}.");
        (s.match(/\{([^{}]*)\}/g) || []).forEach((v) => { const k = v.slice(1, -1).trim().toLowerCase(); if (!(k in VARIABLES)) throw falla("No existe el dato " + v + ". Podés usar {nombre}, {sucursal}, {plan} y {vence}."); if (seg && !VARIABLES[k] && CON_PLAN.indexOf(seg.tipo) < 0) throw falla(v + " solo se puede usar con clientes con plan vigente, por vencer o vencidos."); });
    });
    return c;
}
/* Imagen elegida desde la computadora o el celular: llega ya achicada por la pantalla. Se mira el contenido, no el nombre ni el tipo que diga. */
const IMAGEN_MAX = 3 * 1024 * 1024;
function imagen(datos) {
    const s = String(datos || ""); if (!s || s.length > IMAGEN_MAX * 1.4) throw falla(s ? "La imagen pesa demasiado. Probá con otra." : "No llegó la imagen. Elegila de nuevo.");
    const b = Buffer.from(s.replace(/^data:[^,]{0,60},/, ""), "base64"); if (b.length > IMAGEN_MAX) throw falla("La imagen pesa demasiado. Probá con otra.");
    if (b.length > 100 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return { buffer: b, tipo: "image/jpeg", ext: "jpg" };
    if (b.length > 100 && b.slice(0, 8).toString("hex") === "89504e470d0a1a0a") return { buffer: b, tipo: "image/png", ext: "png" };
    throw falla("Ese archivo no es una foto. Elegí una imagen JPG o PNG.");
}
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
function datosDe(p) {
    const n = C.corto(p.nombre, 60).split(/\s+/)[0] || "", f = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.vence || "");
    return { nombre: /^[\p{L}'’-]{2,}$/u.test(n) ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : "", sucursal: String(p.sucursal || "").trim(), plan: p.plan || "", vence: f ? Number(f[3]) + " de " + MESES[f[2] - 1] : "" };
}
/* Sin nombre cargado, «Hola {nombre}, …» queda «Hola, …». */
function poner(s, d) { return String(s).replace(/ ?\{([^{}]*)\}/g, (m, k) => { const v = d[k.trim().toLowerCase()] || ""; return v ? (m[0] === " " ? " " : "") + v : ""; }).trim(); }
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\{/g, "&#123;");
const PIE = { bolivia: "Calistenia Company · Santa Cruz de la Sierra, Bolivia", paraguay: "Calistenia Company · Paraguay" };
/* El mismo armado para la vista previa, la prueba y el envío. {{ bird.unsubscribe_url }} lo completa Bird con la baja de cada persona. */
function armar(c, persona, pais) {
    const d = datosDe(persona), p = (s) => esc(poner(s, d)), F = "font-family:Arial,Helvetica,sans-serif;";
    const parr = poner(c.cuerpo, d).split(/\n{2,}/).map((x) => '<p style="margin:0 0 16px;' + F + 'font-size:16px;line-height:1.55;color:#1A1D21">' + esc(x).replace(/\n/g, "<br>") + "</p>").join("");
    const html = '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + p(c.asunto) + '</title></head><body style="margin:0;padding:0;background:#F4F5F7">' +
        (c.adelanto ? '<div style="display:none;max-height:0;overflow:hidden;opacity:0">' + p(c.adelanto) + "</div>" : "") +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F5F7"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF">' +
        '<tr><td style="background:#0B0B0C;padding:20px 28px;' + F + 'font-size:18px;font-weight:bold;color:#FFFFFF">Calistenia Company</td></tr>' +
        (c.imagen ? '<tr><td><img src="' + esc(c.imagen) + '" width="600" alt="" style="display:block;width:100%;height:auto;border:0"></td></tr>' : "") +
        '<tr><td style="padding:28px">' + (c.titulo ? '<h1 style="margin:0 0 16px;' + F + 'font-size:24px;line-height:1.25;color:#1A1D21">' + p(c.titulo) + "</h1>" : "") + parr +
        (c.boton ? '<p style="margin:24px 0 8px"><a href="' + esc(c.boton_url) + '" style="display:inline-block;background:#E30613;color:#FFFFFF;' + F + 'font-size:16px;font-weight:bold;text-decoration:none;padding:14px 24px">' + p(c.boton) + "</a></p>" : "") +
        '</td></tr><tr><td style="padding:18px 28px;border-top:1px solid #E3E5E8;' + F + 'font-size:12px;line-height:1.5;color:#5B6067">' + PIE[pais] + '<br>Recibís este correo porque sos o fuiste cliente. <a href="{{ bird.unsubscribe_url }}" style="color:#5B6067">No quiero recibir más correos</a></td></tr></table></td></tr></table></body></html>';
    const text = [poner(c.titulo, d), poner(c.cuerpo, d), c.boton ? poner(c.boton, d) + ": " + c.boton_url : "", PIE[pais]].filter(Boolean).join("\n\n");
    return { subject: poner(c.asunto, d), html, text };
}
/* Solo de 9 a 20, hora del país. */
function enHorario(ms, tz) { const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(new Date(ms))); return h >= 9 && h < 20; }
/* Freno solo: con muchos rebotes o quejas se pausa la campaña antes de dañar el dominio. */
function peligro(r) {
    if (!r) return null; const intentos = (r.entregados || 0) + (r.rebotes || 0);
    if (intentos >= 50 && r.rebotes / intentos > 0.05) return "Rebota más del 5 % de los correos.";
    if (r.quejas >= 2 && r.entregados >= 100 && r.quejas / r.entregados > 0.003) return "Demasiadas personas lo marcaron como spam.";
    return null;
}
function resultados(fila, ahora) {
    if (!fila) return null; const d = fila.delivery || {}, e = fila.engagement || {};
    return { procesados: d.processed || 0, entregados: d.effective_delivered != null ? d.effective_delivered : d.delivered || 0, rebotes: d.all_bounces != null ? d.all_bounces : d.bounced || 0, quejas: d.complained || 0, frenados: d.rejected || 0, bajas: e.unsubscribes || 0, abiertos: e.unique_opens_non_prefetched || 0, clics: e.unique_clicks || 0, al: ahora };
}
/* Aviso automático de vencimiento, para quien no lo recibió por WhatsApp. */
const AVISO = { asunto: "{nombre}, tu plan vence el {vence}", adelanto: "Renová antes y seguí entrenando sin cortes.", titulo: "Tu plan está por vencer", cuerpo: "Hola {nombre}, tu plan de Calistenia {sucursal} vence el {vence}.\n\nSi renovás antes de esa fecha no perdés ningún día de entrenamiento. Acercate a recepción o escribile a tu sucursal por WhatsApp.\n\nSi ya renovaste, no hace falta que hagas nada.", imagen: "", boton: "", boton_url: "" };
module.exports = { imagen, AVISO, DOMINIO, TANDA, TIPOS, CON_PLAN, huella, segmento, elegir, contenido, armar, enHorario, peligro, resultados, entero };
