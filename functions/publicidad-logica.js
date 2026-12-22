/* =====================================================================================================
   Publicidad de Meta · cálculo del servidor (sin red; se prueba en pruebas/publicidad.test.js).
   - Lead de un formulario de anuncios → ficha (nombre, teléfono, correo, CI y el resto de las respuestas).
   - Fila de insights de una campaña por día → inversión, impresiones, clics, leads y conversaciones.
   ===================================================================================================== */
"use strict";
const llano = (s) => String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const corto = (s, n) => String(s == null ? "" : s).trim().slice(0, n);

/* Respuestas del formulario: [{ name, values:[...] }] → { nombre, telefono, correo, ci, campos } */
function fichaLead(fieldData) {
    const campos = {};
    let nombre = "", pila = "", apellido = "", telefono = "", correo = "", ci = "";
    (Array.isArray(fieldData) ? fieldData : []).forEach((f) => {
        if (!f || !f.name) return;
        const k = llano(f.name).replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60), v = corto((f.values || []).join(", "), 300);
        if (!k || !v) return;
        if (Object.keys(campos).length < 25) campos[k] = v;
        if (/^(full_?name|nombre_?completo|nombre_y_apellido|name)$/.test(k)) nombre = v;
        else if (/^(first_?name|nombre|nombres)$/.test(k)) pila = v;
        else if (/^(last_?name|apellido|apellidos)$/.test(k)) apellido = v;
        else if (/phone|telefono|celular|whatsapp|movil/.test(k)) telefono = telefono || v;
        else if (/e?mail|correo/.test(k)) correo = correo || v;
        else if (/^(ci|carnet|cedula|documento|dni|nro_?(de_?)?ci|carnet_de_identidad|cedula_de_identidad)$/.test(k)) ci = ci || v;
    });
    if (!nombre) nombre = [pila, apellido].filter(Boolean).join(" ");
    return { nombre: corto(nombre, 120), telefono: corto(telefono.replace(/[^\d+]/g, ""), 25), correo: corto(correo.toLowerCase(), 120), ci: corto(ci.replace(/[^\dA-Za-z-]/g, ""), 20), campos };
}

/* Lead de la API de Meta → documento de Firestore (sin los campos del cruce, que los escribe el panel). */
function docLead(l, pais, pagina) {
    const f = fichaLead(l.field_data);
    return Object.assign(f, {
        pais, pagina: corto(pagina, 40), formulario: corto(l.form_id, 40), fecha: l.created_time ? new Date(l.created_time).toISOString() : "",
        campana_id: corto(l.campaign_id, 40), campana: corto(l.campaign_name, 150), conjunto: corto(l.adset_name, 150),
        anuncio_id: corto(l.ad_id, 40), anuncio: corto(l.ad_name, 150), plataforma: corto(l.platform, 20), organico: !!l.is_organic
    });
}

const TIPOS_LEAD = ["lead", "onsite_conversion.lead_grouped", "leadgen_grouped", "offsite_conversion.fb_pixel_lead"];
const TIPOS_MSJ = ["onsite_conversion.messaging_conversation_started_7d"];
function accion(actions, tipos) {
    let m = 0;
    (Array.isArray(actions) ? actions : []).forEach((a) => { if (a && tipos.indexOf(a.action_type) >= 0) m = Math.max(m, Number(a.value) || 0); });
    return m;
}
/* Fila de insights (nivel campaña, por día) → documento. */
function docDia(r, pais, cuenta, moneda) {
    return {
        pais, cuenta: corto(cuenta, 40), moneda: corto(moneda || "USD", 5), campana_id: corto(r.campaign_id, 40), campana: corto(r.campaign_name, 150),
        fecha: corto(r.date_start, 10), gasto: Math.round((Number(r.spend) || 0) * 100) / 100, impresiones: Number(r.impressions) || 0,
        alcance: Number(r.reach) || 0, clics: Number(r.clicks) || 0, leads: accion(r.actions, TIPOS_LEAD), mensajes: accion(r.actions, TIPOS_MSJ)
    };
}
const idDia = (d) => [d.pais, d.campana_id || "sin", d.fecha].join("_").replace(/[^A-Za-z0-9_-]/g, "");

/* Días a pedir: la primera vez 90 (lo que guarda Meta de los leads); después los últimos 3 (Meta corrige cifras). */
function rango(hoy, primera) {
    const d = new Date(hoy + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - (primera ? 89 : 2));
    return { since: d.toISOString().slice(0, 10), until: hoy };
}

module.exports = { fichaLead, docLead, docDia, idDia, rango, accion, TIPOS_LEAD };
