/* CRM · cálculo del servidor (sin red; se prueba en pruebas/crm-servidor.test.js): índice de clientes, búsqueda, unión por
   clave → CI → teléfono → correo, posibles duplicados y etapas del embudo. Nunca fusiona clientes. */
"use strict";
const llano = (s) => String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const corto = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const dig = (s) => String(s == null ? "" : s).replace(/\D/g, "");
const dia = (f) => String(f || "").slice(0, 10);

/* Número sin prefijo del país, para comparar (Bolivia 8 dígitos, Paraguay 9). Uno demasiado corto no sirve para unir. */
function telClave(t, pais) {
    let d = dig(t).replace(/^00/, "");
    if (pais === "paraguay") { if (d.length > 9) d = d.replace(/^595/, ""); d = d.replace(/^0+/, ""); return d.length >= 8 && d.length <= 10 ? d : ""; }
    if (d.length > 8) d = d.replace(/^591/, "");
    return d.length === 8 && !/^(\d)\1{7}$/.test(d) ? d : "";
}
/* Formas en que ese número puede estar guardado en Firestore (para buscar por igualdad). */
function telFormas(t, pais) {
    const k = telClave(t, pais); if (!k) return [];
    const c = pais === "paraguay" ? "595" : "591";
    return [...new Set([k, c + k, "+" + c + k, "+" + c + " " + k].concat(pais === "paraguay" ? ["0" + k] : []))];
}
const ciClave = (c) => { const x = llano(c).replace(/[^a-z0-9]/g, ""); return dig(x).length >= 5 ? x : ""; };
const correoClave = (c) => { const x = llano(c); return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(x) ? x : ""; };

/* Fila del índice: [id, nombre, ci, teléfono, correo, alta]. En Bolivia el id es la clave del sistema de Calistenia (key_calistenia),
   la misma que usan las listas de las ATC; en Paraguay, la del cliente en el ERP. */
function filaIndice(x) {
    if (!x || !x.key || (x.estado != null && Number(x.estado) <= 0)) return null;
    const nombre = corto([x.nombres, x.apellidos].filter(Boolean).join(" ") || x.razon_social, 120).replace(/\s+/g, " ");
    return nombre ? [x.key_calistenia || x.key, nombre, corto(x.ci || x.nit, 20), corto(x.telefono, 25), corto(x.correo, 120).toLowerCase(), dia(x.fecha_on)] : null;
}
const cliente = (f) => f && { id: f[0], nombre: f[1], ci: f[2], telefono: f[3], correo: f[4], alta: f[5] };
/* Mapas para encontrar rápido. Un dato repetido en más de 5 clientes es de relleno (ej. el teléfono de la sucursal): no une ni marca duplicados. */
const RELLENO = 5;
function mapear(filas, pais) {
    const M = { pais, filas, id: new Map(), ci: new Map(), tel: new Map(), correo: new Map(), txt: new Map() };
    const sumar = (m, k, f) => { if (!k) return; const l = m.get(k); if (l) l.push(f); else m.set(k, [f]); };
    filas.forEach((f) => { M.id.set(f[0], f); M.txt.set(f[0], llano(f[1])); sumar(M.ci, ciClave(f[2]), f); sumar(M.tel, telClave(f[3], pais), f); sumar(M.correo, correoClave(f[4]), f); });
    return M;
}
/* Busca por nombre (en cualquier orden), CI, teléfono o correo. solo: Set de claves permitidas (la cartera de una ATC). */
function buscar(M, texto, solo, pagina, por) {
    const t = llano(texto).slice(0, 80), n = dig(t), numero = n.length >= 4 && /^[\d\s+().-]+$/.test(t), palabras = t.split(" ").filter(Boolean), out = [];
    if (t.length < 3 && !solo) return { total: 0, filas: [] };
    const tk = numero ? (telClave(t, M.pais) || n) : "";
    (solo && !t ? [...solo].map((k) => M.id.get(k)).filter(Boolean) : M.filas).forEach((f) => {
        if (solo && !solo.has(f[0])) return;
        let p = 0;
        if (!t) p = 1;
        else if (numero) { if (dig(f[2]).indexOf(n) === 0) p = dig(f[2]) === n ? 9 : 4; else if (dig(f[3]).indexOf(tk) >= 0) p = telClave(f[3], M.pais) === tk ? 8 : 3; }
        else if (t.indexOf("@") >= 0) { if (f[4].indexOf(t) >= 0) p = f[4] === t ? 9 : 3; }
        else { const x = M.txt.get(f[0]); if (palabras.every((w) => x.indexOf(w) >= 0)) p = x.indexOf(t) === 0 ? 6 : palabras.every((w) => (" " + x).indexOf(" " + w) >= 0) ? 5 : 2; else if (ciClave(t) && ciClave(f[2]) === ciClave(t)) p = 9; }
        if (p) out.push([p, f]);
    });
    out.sort((a, b) => b[0] - a[0] || a[1][1].localeCompare(b[1][1]));
    por = por || 20; const d = Math.max(0, Number(pagina) || 0) * por;
    return { total: out.length, filas: out.slice(d, d + por).map((x) => cliente(x[1])) };
}
/* Une una persona con un cliente: por clave; si falta, por CI, teléfono o correo. Con más de uno posible NO elige: quedan como candidatos. */
function unir(M, p) {
    if (p.cliente_id && M.id.has(p.cliente_id)) return { cliente: cliente(M.id.get(p.cliente_id)), por: "clave" };
    for (const [por, m, k] of [["CI", M.ci, ciClave(p.ci)], ["teléfono", M.tel, telClave(p.telefono, M.pais)], ["correo", M.correo, correoClave(p.correo)]]) {
        const l = k && m.get(k); if (!l || l.length > RELLENO) continue;
        if (l.length === 1) return { cliente: cliente(l[0]), por };
        return { cliente: null, por, candidatos: l.map(cliente) };
    }
    return { cliente: null, por: null };
}
/* Grupos de clientes que comparten CI, teléfono o correo. decididos: { idGrupo: decisión } → no se vuelven a mostrar. */
function duplicados(M, decididos) {
    const g = new Map();
    [["CI", M.ci], ["teléfono", M.tel], ["correo", M.correo]].forEach(([por, m]) => m.forEach((l) => {
        if (l.length < 2 || l.length > RELLENO) return;
        const ids = l.map((f) => f[0]).sort(), k = idGrupo(ids), a = g.get(k);
        if (a) a.por.push(por); else g.set(k, { id: k, por: [por], clientes: l.map(cliente) });
    }));
    return [...g.values()].filter((x) => !(decididos || {})[x.id]).sort((a, b) => b.por.length - a.por.length || a.clientes[0].nombre.localeCompare(b.clientes[0].nombre));
}
const idGrupo = (ids) => require("crypto").createHash("sha1").update(ids.slice().sort().join("|")).digest("hex").slice(0, 24);

/* ---------- Embudo: las mismas etapas del CRM del ERP ---------- */
const ETAPAS = ["nuevo", "contacto", "recontacto", "ganado", "perdido"];
const MOTIVOS = ["precio", "horario", "ubicacion", "otro_gimnasio", "no_responde", "numero_errado", "no_interesado", "salud_viaje", "otro"];
const CANAL = { IG: "Instagram (ManyChat)", WA: "WhatsApp (ManyChat)", FB: "Messenger (ManyChat)", WEB: "Venta online" };
/* Interesado de un formulario web, de ManyChat o que llegó con el código de un referido (ref_inscripcion). */
function deReferido(id, d) {
    const s = d.seguimiento || "", c = String(d.codigo || "").toUpperCase();
    return { id: "ref_" + id, tipo: "ref", nombre: corto(d.nombre, 120), telefono: corto(d.telefono, 25), ci: corto(d.ci, 20), correo: "", fecha: String(d.fecha_on || ""),
        origen: c === "WEB" ? "web" : CANAL[c] ? "manychat" : "referido", detalle: CANAL[c] || (c ? "Código " + corto(c, 20) : "Formulario web"), mensaje: corto(d.mensaje, 300) || null,
        etapa: d.estado === "rechazada" || s === "no_interesado" ? "perdido" : s === "no_contesta" ? "recontacto" : s === "tomado" || s === "vendido" ? "contacto" : "nuevo",
        dice_vendido: s === "vendido", motivo: d.estado === "rechazada" ? "otro" : s === "no_interesado" ? "no_interesado" : null,
        responsable: d.tomado_por || null, responsable_nombre: corto(d.tomado_nombre, 120) || null, movido: String(d.fecha_seguimiento || ""), nota: corto(d.nota_seguimiento, 300) || null };
}
/* Lead de un formulario de anuncios de Meta (ads_lead). */
function deAnuncio(id, d) {
    const e = d.estado_crm || "nuevo", venta = d.cruce === "convertido" ? { fecha: dia(d.compra_fecha), paquete: corto(d.compra_paquete, 120), monto: Number(d.compra_monto) || 0, sucursal: corto(d.compra_sucursal, 80) } : null;
    return { id: "ads_" + id, tipo: "ads", nombre: corto(d.nombre, 120) || "Sin nombre", telefono: corto(d.telefono, 25), ci: corto(d.ci, 20), correo: corto(d.correo, 120), fecha: String(d.fecha || ""),
        origen: "anuncio", detalle: corto(d.campana || d.formulario_nombre, 150) || "Anuncio de Meta", mensaje: null, cliente_id: d.cliente_key || null, venta,
        etapa: venta ? "ganado" : e === "perdido" ? "perdido" : e === "interesado" ? "recontacto" : e === "contactado" || e === "cerrado" ? "contacto" : "nuevo",
        dice_vendido: !venta && e === "cerrado", motivo: null, responsable: null, responsable_nombre: null, movido: String(d.crm_fecha || ""), nota: corto(d.nota_crm, 300) || null };
}
/* Lo guardado en el CRM (crm_prospecto) manda sobre el módulo de origen, salvo que allá lo hayan movido después.
   «Ganado» solo existe con una venta real: sin ella queda en contacto con el aviso de que falta la venta. */
function mezclar(p, c) {
    const o = Object.assign({}, p, { proxima: null, proxima_fecha: null, historial: [] });
    if (c) {
        if (String(c.fecha || "") >= p.movido) {
            if (ETAPAS.indexOf(c.etapa) >= 0) { o.etapa = c.etapa; o.motivo = c.motivo || null; }
            if (c.responsable !== undefined) { o.responsable = c.responsable; o.responsable_nombre = c.responsable_nombre || null; }
            o.movido = c.fecha || p.movido;
        }
        o.proxima = c.proxima || null; o.proxima_fecha = c.proxima_fecha || null; o.historial = c.historial || [];
        o.cliente_id = c.cliente_id || o.cliente_id || null; o.venta = o.venta || c.venta || null;
    }
    if (o.venta) { o.etapa = "ganado"; o.dice_vendido = false; o.motivo = null; }
    else if (o.etapa === "ganado") { o.etapa = "contacto"; o.dice_vendido = true; }
    if (o.etapa === "ganado" || o.etapa === "perdido") { o.proxima = null; o.proxima_fecha = null; }
    return o;
}
/* Primera compra vigente hecha el día del contacto o después. */
function ventaDesde(compras, fecha) {
    const f = dia(fecha);
    const l = (compras || []).filter((c) => c && !c.anulada && dia(c.fecha) >= f).sort((a, b) => dia(a.fecha).localeCompare(dia(b.fecha)));
    return l[0] ? { fecha: dia(l[0].fecha), paquete: corto(l[0].paquete, 120), monto: Math.round(Number(l[0].precio) || 0), sucursal: corto(l[0].sucursal, 80) } : null;
}
const cerrado = (p) => p.etapa === "ganado" || p.etapa === "perdido";
/* Orden de trabajo: lo vencido o de hoy primero, después lo más nuevo. */
function ordenar(l, hoy) {
    const u = (p) => (p.proxima_fecha && !cerrado(p) ? (p.proxima_fecha <= hoy ? 0 : 2) : 1);
    return l.sort((a, b) => u(a) - u(b) || (u(a) !== 1 ? String(a.proxima_fecha).localeCompare(b.proxima_fecha) : 0) || String(b.fecha).localeCompare(a.fecha));
}
/* Lo que se devuelve al módulo de origen para que diga lo mismo. */
function haciaReferido(etapa) { return { nuevo: null, contacto: "tomado", recontacto: "tomado", ganado: "vendido", perdido: "no_interesado" }[etapa]; }
function haciaAnuncio(etapa) { return { nuevo: "nuevo", contacto: "contactado", recontacto: "interesado", ganado: "cerrado", perdido: "perdido" }[etapa]; }

module.exports = { llano, corto, dig, dia, telClave, telFormas, ciClave, correoClave, filaIndice, cliente, mapear, buscar, unir, duplicados, idGrupo, ETAPAS, MOTIVOS, deReferido, deAnuncio, mezclar, ventaDesde, cerrado, ordenar, haciaReferido, haciaAnuncio };
