/* =====================================================================================================
   Envíos de WhatsApp por ManyChat desde el CRM (Bolivia y Paraguay; un ManyChat por país).
   El CRM manda la lista (nombre + teléfono) y el flujo de ManyChat a usar; acá, por cada cliente:
     1. se crea (o se reusa) su contacto de WhatsApp en ManyChat (createSubscriber),
     2. se le manda el flujo (sendFlow). Fuera de las 24 horas, el flujo tiene que empezar con una
        plantilla de WhatsApp aprobada por Meta (se arma en ManyChat).
   - Quién puede: Jefe de ATC, Administración, Dirección o Marketing del país, con sesión del centro de mando.
   - La clave de la API de ManyChat de cada país está en mc_api/{pais} (el navegador la escribe, nunca la lee).
   - Quien pidió no recibir WhatsApp (ficha del CRM, (py_)crm_consentimiento) queda afuera siempre. Si no se puede
     revisar esa lista, no se manda nada.
   - No se repite: la misma campaña no le llega dos veces a la misma persona en 7 días (mc_envio).
   ===================================================================================================== */
const admin = require("firebase-admin");
const { onRequest } = require("firebase-functions/v2/https");
if (!admin.apps.length) admin.initializeApp();

const API = "https://api.manychat.com";
const ORIGENES = ["https://calisteniabolivia-srl.github.io"].concat(process.env.ORIGEN_EXTRA ? [process.env.ORIGEN_EXTRA] : []);
const PAISES = { bolivia: { cod: "591", largo: 8 }, paraguay: { cod: "595", largo: 9 } };
const ROLES = ["jefe_atc", "administracion", "direccion", "marketing"];
const MAX_LOTE = 300, DIAS_SIN_REPETIR = 7;

/* Teléfono con código de país, solo dígitos: Bolivia 7xxxxxxx → 5917xxxxxxx; Paraguay 09xxxxxxxx → 5959xxxxxxxx. */
function telefono(v, pais) {
    let d = String(v || "").replace(/\D/g, ""); const P = PAISES[pais];
    if (!d) return "";
    if (d.startsWith("00")) d = d.slice(2);
    if (d.startsWith(P.cod)) return d.length >= P.cod.length + 7 ? d : "";
    if (pais === "paraguay" && d.startsWith("0")) d = d.slice(1);
    return d.length === P.largo ? P.cod + d : "";
}
function partirNombre(n) { const p = String(n || "").trim().split(/\s+/).filter(Boolean); return { first_name: (p[0] || "Cliente").slice(0, 60), last_name: p.slice(1).join(" ").slice(0, 60) }; }
function slug(t) { return String(t || "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").slice(0, 60) || "envio"; }

async function verificar(req, pais) {
    const m = /^Bearer\s+(.+)$/.exec(String((req.get && req.get("authorization")) || ""));
    if (!m) return null;
    try {
        const t = await admin.auth().verifyIdToken(m[1]);
        if (t.cm !== 1 || !(Number(t.vence) > Date.now())) return null;
        const bo = t.tableros || [], py = t.tableros_py || [];
        const ok = pais === "paraguay" ? (ROLES.some((r) => py.indexOf(r) >= 0) || bo.indexOf("direccion") >= 0) : ROLES.some((r) => bo.indexOf(r) >= 0);
        if (!ok) return null;
        /* Mandar mensajes a clientes es «Operar» en la sección por la que esta persona puede enviar. */
        const NIV = require("./crm-niveles"), l = pais === "paraguay" ? py.concat(bo.indexOf("direccion") >= 0 ? ["direccion"] : []) : bo, op = (r, s) => l.indexOf(r) >= 0 && NIV.de(t, pais, s) > 1;
        return l.indexOf("direccion") >= 0 || op("jefe_atc", "atencion") || op("administracion", "automatizaciones") || op("marketing", "conversaciones") ? t : null;
    } catch (e) { return null; }
}

/* Llamada a la API de ManyChat. */
async function mc(fetchFn, clave, metodo, ruta, cuerpo) {
    const r = await fetchFn(API + ruta, { method: metodo, headers: { Authorization: "Bearer " + clave, "Content-Type": "application/json", Accept: "application/json" }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    let j = {}; try { j = await r.json(); } catch (e) {}
    if (!r.ok || j.status === "error") { const e = new Error(String(j.message || (j.details && JSON.stringify(j.details)) || ("ManyChat respondió " + r.status)).slice(0, 300)); e.status = r.status; throw e; }
    return j.data;
}
async function contacto(db, fetchFn, clave, pais, tel, nombre) {
    const ref = db.collection("mc_sub").doc(pais + "_" + tel), d = await ref.get();
    if (d.exists && d.data().id) return d.data().id;
    let id = null;
    try { const s = await mc(fetchFn, clave, "POST", "/fb/subscriber/createSubscriber", Object.assign(partirNombre(nombre), { whatsapp_phone: "+" + tel, consent_phrase: "Cliente de Calistenia Company" })); id = s && s.id; }
    catch (e) {
        /* Ya existía: se busca por teléfono. */
        try { const s = await mc(fetchFn, clave, "GET", "/fb/subscriber/findBySystemField?phone=%2B" + tel); id = s && (s.id || (Array.isArray(s) && s[0] && s[0].id)); } catch (e2) {}
        if (!id) throw e;
    }
    if (!id) throw new Error("ManyChat no devolvió el contacto.");
    await ref.set({ id: String(id), fecha: new Date().toISOString() });
    return String(id);
}

/* Teléfonos de quienes dijeron «no» a WhatsApp. El consentimiento se guarda por cliente; el teléfono sale del índice del CRM. */
async function noQuieren(db, pais) {
    const pre = pais === "paraguay" ? "py_" : "", s = await db.collection(pre + "crm_consentimiento").where("whatsapp", "==", "no").get();
    /* «tel_<número>»: el propio cliente pidió la baja por WhatsApp (función manychat, acción «baja»). */
    const ids = new Set(), tels = new Set(); s.docs.forEach((d) => { if (d.id.indexOf("tel_") === 0) tels.add(d.id.slice(4)); else ids.add(d.id); });
    if (!ids.size) return tels;
    const C = db.collection(pre + "crm_indice"), a = await C.doc("actual").get(); if (!a.exists) throw new Error("falta el índice de clientes");
    const p = await Promise.all(Array.from({ length: a.data().partes }, (x, i) => C.doc(a.data().version + "_" + i).get()));
    p.forEach((d) => { if (!d.exists) throw new Error("índice de clientes incompleto"); JSON.parse(d.data().filas).forEach((f) => { const t = ids.has(f[0]) && telefono(f[3], pais); if (t) tels.add(t); }); });
    return tels;
}

async function enviar(db, cuerpo, quien, deps) {
    const fetchFn = (deps && deps.fetch) || fetch, esperar = (deps && deps.esperaMs != null) ? deps.esperaMs : 150;
    const pais = cuerpo.pais, flow = String(cuerpo.flow_ns || "").trim(), campana = slug(cuerpo.campana || flow);
    if (!PAISES[pais]) return { status: 400, error: "País desconocido." };
    if (!/^[A-Za-z0-9_:-]{6,80}$/.test(flow)) return { status: 400, error: "Falta el flujo de ManyChat (su código «content…»)." };
    const lista = Array.isArray(cuerpo.contactos) ? cuerpo.contactos.slice(0, MAX_LOTE) : [];
    if (!lista.length) return { status: 400, error: "La lista está vacía." };
    const k = await db.collection("mc_api").doc(pais).get();
    const clave = k.exists ? String(k.data().key || "") : "";
    if (!clave) return { status: 400, error: "Falta la clave de la API de ManyChat de " + (pais === "paraguay" ? "Paraguay" : "Bolivia") + " (Redes → Instagram y WhatsApp)." };
    let no; try { no = await noQuieren(db, pais); } catch (e) { console.error("manychat consentimiento", e.message); return { status: 503, error: "No se pudo revisar quién pidió no recibir WhatsApp. No se envió nada: probá de nuevo en un momento." }; }
    const r = { enviados: 0, repetidos: 0, sin_telefono: 0, no_quieren: [], errores: [] }, desde = Date.now() - DIAS_SIN_REPETIR * 864e5, vistos = {};
    for (const c of lista) {
        const tel = telefono(c.telefono, pais);
        if (!tel) { r.sin_telefono++; continue; }
        if (no.has(tel)) { r.no_quieren.push(String(c.nombre || "").slice(0, 60)); continue; }
        if (vistos[tel]) { r.repetidos++; continue; } vistos[tel] = 1;
        const refE = db.collection("mc_envio").doc(pais + "_" + campana + "_" + tel), prev = await refE.get();
        if (prev.exists && Date.parse(prev.data().fecha) > desde && prev.data().ok) { r.repetidos++; continue; }
        try {
            const id = await contacto(db, fetchFn, clave, pais, tel, c.nombre);
            await mc(fetchFn, clave, "POST", "/fb/sending/sendFlow", { subscriber_id: id, flow_ns: flow });
            await refE.set({ ok: true, fecha: new Date().toISOString(), nombre: String(c.nombre || "").slice(0, 120), flow, por: quien });
            r.enviados++;
        } catch (e) {
            await refE.set({ ok: false, fecha: new Date().toISOString(), nombre: String(c.nombre || "").slice(0, 120), flow, por: quien, error: String(e.message).slice(0, 300) });
            r.errores.push({ nombre: String(c.nombre || "").slice(0, 60), error: String(e.message).slice(0, 200) });
            if (e.status === 401 || e.status === 403) { r.errores.push({ nombre: "—", error: "La clave de ManyChat no sirve: revisala en Redes." }); break; }
        }
        if (esperar) await new Promise((ok) => setTimeout(ok, esperar));
    }
    await db.collection("mc_lote").add({ pais, campana, flow, por: quien, fecha: new Date().toISOString(), total: lista.length, enviados: r.enviados, repetidos: r.repetidos, sin_telefono: r.sin_telefono, no_quieren: r.no_quieren.length, errores: r.errores.length });
    return { status: 200, cuerpo: r };
}

exports.manychatEnviar = onRequest({ region: "southamerica-east1", cors: ORIGENES, maxInstances: 3, timeoutSeconds: 540, memory: "256MiB" }, async (req, res) => {
    if (req.method !== "POST") return res.status(405).json({ error: "Usá POST." });
    const b = req.body || {};
    const t = await verificar(req, b.pais);
    if (!t) return res.status(403).json({ error: "Tu usuario no tiene permiso para enviar (Jefe de ATC, Administración, Dirección o Marketing)." });
    try {
        const r = await enviar(admin.firestore(), b, t.uid, {});
        return r.error ? res.status(r.status).json({ error: r.error }) : res.status(200).json(r.cuerpo);
    } catch (e) { console.error("manychatEnviar", e.message); return res.status(500).json({ error: "Error interno." }); }
});
exports._internos = { telefono, partirNombre, enviar, noQuieren };
