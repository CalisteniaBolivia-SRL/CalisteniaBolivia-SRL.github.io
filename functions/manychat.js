/* =====================================================================================================
   ManyChat ↔ centro de mando (Bolivia y Paraguay; cada país tiene su propia cuenta de ManyChat).
   Canales: Instagram y WhatsApp (y Messenger): cada pedido dice su canal en el cuerpo, «canal»: "instagram" | "whatsapp".
   ManyChat llama a esta función con «Solicitud externa» (External Request), con la clave del país en el
   encabezado X-Clave (la genera Dirección en Redes → Configuración → ManyChat; acá solo se guarda su huella).

     GET  …/manychat?pais=bolivia&accion=datos       → { texto, whatsapp, tono } (lo que la marca puede decir:
                                                         Redes → Configuración, el mismo texto que usa nuestro bot)
     POST …/manychat?pais=bolivia&accion=interesado  { nombre, telefono, usuario, mensaje }
                                                       → queda en «Referidos nuevos» (código IG) para que ATC llame
     POST …/manychat?pais=bolivia&accion=atender     { nombre, usuario, mensaje, tema }
                                                       → queda «Por atender» en Redes → Conversaciones

     POST …/manychat?pais=bolivia&accion=baja        { telefono }
                                                       → no se le escribe más por ManyChat y se ve en su ficha del CRM

   Colecciones: mc_clave/{pais} { hash } · rs_config/{pais} · (py_)ref_inscripcion · rs_conversacion + rs_mensaje
   (de: "cliente_mc", que el bot propio NO responde: la conversación la contesta ManyChat o una persona ahí).
   Nunca mezcla países: cada pedido escribe solo en el país de su clave.
   ===================================================================================================== */
const crypto = require("crypto");
const admin = require("firebase-admin");
const { FieldValue } = require("firebase-admin/firestore");
const { onRequest } = require("firebase-functions/v2/https");
if (!admin.apps.length) admin.initializeApp();

const PAISES = { bolivia: { pre: "", nombre: "Bolivia" }, paraguay: { pre: "py_", nombre: "Paraguay" } };
const MAX_DIA = 500;   // pedidos de escritura por país y por día (freno ante abuso)
/* Los mismos temas de Redes → Conversaciones (y palabras cortas que se pueden mandar desde ManyChat). */
const TEMAS = ["precios_planes", "horarios", "inscripcion_prueba", "ubicacion_sucursales", "clases_entrenamiento", "pagos_cobros", "quejas", "lesiones_salud", "felicitaciones", "empleo", "alianzas_publicidad", "otro"];
const ALIAS = { precios: "precios_planes", precio: "precios_planes", inscripcion: "inscripcion_prueba", prueba: "inscripcion_prueba", ubicacion: "ubicacion_sucursales", sucursales: "ubicacion_sucursales",
    clases: "clases_entrenamiento", pagos: "pagos_cobros", cobros: "pagos_cobros", reclamo: "quejas", queja: "quejas", lesion: "lesiones_salud", salud: "lesiones_salud" };
function temaDe(v) { const t = String(v || "").toLowerCase().trim(); return TEMAS.indexOf(t) >= 0 ? t : (ALIAS[t] || "otro"); }

const ahora = () => new Date().toISOString();
const huella = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
function txt(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max); }
function tel(v) { const t = String(v || "").replace(/[^\d+]/g, "").slice(0, 20); return t.replace(/\D/g, "").length >= 6 ? t : ""; }
/* Canal de ManyChat: Instagram (por defecto) o WhatsApp (en WhatsApp el usuario es el número). */
const CANALES = { instagram: { nombre: "Instagram", cod: "IG" }, whatsapp: { nombre: "WhatsApp", cod: "WA" }, facebook: { nombre: "Messenger", cod: "FB" } };
function canalDe(v) { const c = String(v || "").toLowerCase().trim(); return CANALES[c] ? c : c === "wa" ? "whatsapp" : c === "fb" || c === "messenger" ? "facebook" : "instagram"; }
function idUsuario(v) { return String(v || "").toLowerCase().replace(/[^a-z0-9._]/g, "").slice(0, 60); }

async function claveValida(db, pais, clave) {
    if (!clave || String(clave).length < 20) return false;
    const d = await db.collection("mc_clave").doc(pais).get();
    if (!d.exists || !d.data().hash) return false;
    const a = Buffer.from(huella(clave)), b = Buffer.from(String(d.data().hash));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}
async function cupo(db, pais) {
    const ref = db.collection("mc_uso").doc(pais + "_" + ahora().slice(0, 10));
    return db.runTransaction(async (t) => {
        const d = await t.get(ref), n = d.exists ? Number(d.data().n) || 0 : 0;
        if (n >= MAX_DIA) return false;
        t.set(ref, { n: n + 1 }, { merge: true });
        return true;
    });
}

async function datos(db, pais) {
    const c = (await db.collection("rs_config").doc(pais).get()).data() || {};
    return { pais, texto: txt(c.datos, 12000), whatsapp: txt(c.whatsapp, 40), tono: txt(c.tono_extra, 2000), actualizado: c.fecha_mod || null };
}
async function interesado(db, pais, b) {
    const canal = canalDe(b.canal), wa = canal === "whatsapp";
    const telefono = tel(b.telefono) || (wa ? tel(b.usuario) : "");
    const nombre = txt(b.nombre, 80) || (!wa && b.usuario ? "@" + idUsuario(b.usuario) : "") || (wa && telefono ? "WhatsApp " + telefono : "");
    if (nombre.length < 3) return { error: "Falta el nombre.", status: 400 };
    if (!telefono) return { error: "Falta un teléfono válido.", status: 400 };
    const ref = await db.collection(PAISES[pais].pre + "ref_inscripcion").add({ codigo: CANALES[canal].cod, ci: "", telefono, nombre, fecha_on: ahora(), estado: "nueva",
        origen: "manychat", canal, usuario_ig: canal === "instagram" ? (idUsuario(b.usuario) || null) : null, mensaje: txt(b.mensaje, 500) || null });
    return { ok: true, id: ref.id };
}
async function atender(db, pais, b) {
    const canal = canalDe(b.canal), wa = canal === "whatsapp", C = CANALES[canal];
    const usuario = wa ? tel(b.usuario || b.telefono).replace(/\D/g, "") : idUsuario(b.usuario), mensaje = txt(b.mensaje, 2000);
    if (!usuario && !txt(b.nombre, 1)) return { error: "Falta el usuario (o el número de WhatsApp) o el nombre.", status: 400 };
    if (!mensaje) return { error: "Falta el mensaje.", status: 400 };
    const tema = temaDe(b.tema);
    const id = "manychat_" + pais + (canal === "instagram" ? "" : "_" + canal) + "_" + (usuario || huella(txt(b.nombre, 80)).slice(0, 16)), f = ahora();
    const refC = db.collection("rs_conversacion").doc(id), c = await refC.get();
    const base = { ultimo_texto: mensaje.slice(0, 200), ultimo_de: "cliente", fecha_ultimo: f, fecha_ultimo_cliente: f, estado_atencion: "por_atender", tema,
        motivo: "Lo pasó ManyChat: respondele desde la bandeja de ManyChat o de " + (wa ? "WhatsApp Business" : C.nombre) + ".", no_leidos: FieldValue.increment(1) };
    if (!c.exists) await refC.set(Object.assign({ plataforma: "manychat", canal, cuenta: "manychat_" + pais + (canal === "instagram" ? "" : "_" + canal), cuenta_nombre: "ManyChat · " + C.nombre + " " + PAISES[pais].nombre, pais,
        cliente_id: usuario || null, usuario_nombre: txt(b.nombre, 120) || (usuario ? (wa ? "+" + usuario : "@" + usuario) : "Cliente"), telefono: wa ? usuario : null, temas: [tema], bot: "pausado",
        asignado_a: null, asignado_nombre: null, nota: null, fecha_on: f }, base, { no_leidos: 1 }));
    else await refC.update(Object.assign(base, { temas: FieldValue.arrayUnion(tema) }));
    await db.collection("rs_mensaje").add({ conversacion: id, de: "cliente_mc", texto: mensaje, fecha: f });
    return { ok: true, conversacion: id };
}

/* El cliente pidió no recibir más mensajes. Se guarda por teléfono: sirve aunque todavía no sea cliente. */
async function baja(db, pais, b) {
    const t = require("./manychat-envio")._internos.telefono(b.telefono || b.usuario, pais);
    if (!t) return { error: "Falta un teléfono válido.", status: 400 };
    await db.collection(PAISES[pais].pre + "crm_consentimiento").doc("tel_" + t).set({ whatsapp: "no", origen: "manychat", nombre: "El cliente, por WhatsApp", fecha: ahora() });
    return { ok: true };
}

async function atenderPedido(db, req) {
    const q = req.query || {}, b = (req.body && typeof req.body === "object") ? req.body : {};
    const pais = String(q.pais || b.pais || "").toLowerCase(), accion = String(q.accion || b.accion || "").toLowerCase();
    if (!b.canal && q.canal) b.canal = q.canal;
    if (!PAISES[pais]) return { status: 400, cuerpo: { error: "País desconocido (bolivia o paraguay)." } };
    if (!(await claveValida(db, pais, req.get ? req.get("x-clave") : (req.headers || {})["x-clave"]))) return { status: 401, cuerpo: { error: "Clave inválida." } };
    if (accion === "datos") return { status: 200, cuerpo: await datos(db, pais) };
    if (req.method !== "POST") return { status: 405, cuerpo: { error: "Usá POST." } };
    /* La baja no gasta el cupo del día: nunca se puede perder. */
    if (accion === "baja") { const x = await baja(db, pais, b); return x.error ? { status: x.status, cuerpo: { error: x.error } } : { status: 200, cuerpo: x }; }
    if (accion !== "interesado" && accion !== "atender") return { status: 400, cuerpo: { error: "Acción desconocida." } };
    if (!(await cupo(db, pais))) return { status: 429, cuerpo: { error: "Se alcanzó el máximo de pedidos del día." } };
    const r = accion === "interesado" ? await interesado(db, pais, b) : await atender(db, pais, b);
    return r.error ? { status: r.status || 400, cuerpo: { error: r.error } } : { status: 200, cuerpo: r };
}

exports.manychat = onRequest({ region: "southamerica-east1", maxInstances: 3, timeoutSeconds: 20, memory: "256MiB" }, async (req, res) => {
    try {
        const r = await atenderPedido(admin.firestore(), req);
        res.status(r.status).json(r.cuerpo);
    } catch (e) {
        console.error("manychat", e.message);
        res.status(500).json({ error: "Error interno." });
    }
});
exports._internos = { atenderPedido, huella, tel, idUsuario, canalDe };
