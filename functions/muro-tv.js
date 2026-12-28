/* =====================================================================================================
   Muro video wall en teles SIN ingreso (pedido del director: «que funcione tal cual las pantallas»).
   La tele no entra al centro de mando ni muestra el sitio: se autoriza UNA vez desde el módulo «Muro video wall».
   - La tele guarda un secreto propio (nunca sale del aparato salvo hacia esta función, por https) y publica
     su huella (sha256 recortado) en tv_pantalla/<código>.info. Dirección, al enlazarla, copia esa huella al campo
     «llave» (solo Dirección/Marketing pueden escribirlo). Sin esa copia, la tele no recibe nada.
   - «entrar»: con código + secreto válidos entrega una sesión de Firebase SOLO con permiso de muro (12 horas).
   - «llamar»: con código + secreto válidos, consulta de SOLO LECTURA al sistema de Calistenia (lista cerrada de
     herramientas del muro) con la conexión del servidor (Automatizaciones → Conectar con Calistenia).
   Bolivia, Paraguay y Hybrid: el mismo código; cada país con su colección de pantallas.
   Pantallas comunes de sucursal (módulo «Pantallas»):
   - «pantalla»: el aparato que tiene permiso recibe una sesión propia, que solo sirve para lo de SU sucursal (no abre el centro de
     mando). El permiso lo da Marketing o Dirección en Pantallas y queda en tv_permiso/<código>.llaves. Si todavía no lo tiene, queda
     anotado en «pide» con un control de 4 letras, que también se ve en la tele, para reconocer el aparato antes de darle permiso.
     Solo Bolivia: es el único país cuyas pantallas muestran datos de su sucursal (molinete y constancia).
   ===================================================================================================== */
const crypto = require("crypto");
const admin = require("firebase-admin");
const { onRequest } = require("firebase-functions/v2/https");
if (!admin.apps.length) admin.initializeApp();

const ORIGENES = ["https://calisteniabolivia-srl.github.io"].concat(process.env.ORIGEN_EXTRA ? [process.env.ORIGEN_EXTRA] : []);
const PREF = { bolivia: "", paraguay: "py_", hybrid: "hy_" };
const HORAS = 12;
/* Lo único que una tele puede pedirle al sistema de Calistenia: las consultas que usan las pantallas del muro. */
const LECTURAS = ["reporte_ventas", "reporte_asistencia", "reporte_movimientos_caja", "ocupacion_por_horario", "movimientos_banco", "listar_ventas", "listar_prorrogas",
    "listar_facturas", "listar_clientes_activos", "frecuencia_asistencia", "estado_molinetes", "comparar_asistencia", "clientes_vencidos", "clientes_sin_asistir",
    "clientes_por_vencer", "cajas_abiertas", "asistencia_por_instructor", "asistencia_del_dia", "listar_sucursales", "listar_paquetes"];

function huella(secreto) { return "k" + crypto.createHash("sha256").update(String(secreto)).digest("base64url").slice(0, 39); }
function falla(codigo, estado) { return Object.assign(new Error(codigo), { estado: estado || 403, codigo }); }

/* La tele de ese código, si está en el video wall y Dirección autorizó ESE aparato. */
async function teleAutorizada(b, deps) {
    const pais = PREF[b.pais] != null ? b.pais : "bolivia", codigo = String(b.codigo || "").toUpperCase(), secreto = String(b.secreto || "");
    if (!/^[A-Z0-9]{3,12}$/.test(codigo) || secreto.length < 32 || secreto.length > 128) throw falla("datos_invalidos", 400);
    const d = await (deps && deps.leer ? deps.leer(pais, codigo) : admin.firestore().collection(PREF[pais] + "tv_pantalla").doc(codigo).get().then((x) => (x.exists ? x.data() : null)));
    if (!d || d.videowall !== true) throw falla("no_enlazada");
    const h = huella(secreto), a = Buffer.from(String(d.llave || "")), c = Buffer.from(h);
    if (a.length !== c.length || !crypto.timingSafeEqual(a, c)) throw falla("sin_autorizar");
    return { pais, codigo, nombre: String(d.nombre || "Video wall").slice(0, 60) };
}

/* Control de 4 letras de un aparato: se muestra en la tele y en Pantallas. No se puede deducir de la huella. */
const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function control(secreto) { return Array.from(crypto.createHash("sha256").update("control|" + String(secreto)).digest().subarray(0, 4), (x) => ABC[x % ABC.length]).join(""); }

/* Los aparatos que piden permiso, con este al día. null = no hace falta volver a guardar (la tele pregunta cada 30 segundos). */
const PIDE_CADA_MS = 3 * 60000, MAX_PIDE = 6;
function anotarPedido(pide, h, c, ahora) {
    const l = (Array.isArray(pide) ? pide : []).filter((x) => x && x.huella), mio = l.find((x) => x.huella === h);
    if (mio && ahora - mio.ms < PIDE_CADA_MS) return null;
    return [{ huella: h, control: c, ms: ahora }].concat(l.filter((x) => x.huella !== h).sort((a, b) => b.ms - a.ms)).slice(0, MAX_PIDE);
}

async function sesionPantalla(b, deps) {
    const codigo = String(b.codigo || "").toUpperCase(), secreto = String(b.secreto || "");
    if (!/^[A-Z0-9]{3,12}$/.test(codigo) || secreto.length < 32 || secreto.length > 128) throw falla("datos_invalidos", 400);
    if (b.pais !== "bolivia") throw falla("sin_datos_de_sucursal", 400);
    const db = deps && deps.leer ? null : admin.firestore(), dato = (x) => (x.exists ? x.data() : null);
    const [d, p] = await Promise.all(deps && deps.leer ? [deps.leer("bolivia", codigo), deps.permiso(codigo)]
        : [db.collection("tv_pantalla").doc(codigo).get().then(dato), db.collection("tv_permiso").doc(codigo).get().then(dato)]);
    if (!d || d.videowall === true) throw falla("no_enlazada");
    const h = huella(secreto);
    if (!((p && p.llaves) || []).includes(h)) {
        const c = control(secreto), pide = anotarPedido(p && p.pide, h, c, Date.now());
        if (pide) await (deps && deps.anotar ? deps.anotar(codigo, pide) : db.collection("tv_permiso").doc(codigo).set({ pide }, { merge: true }));
        throw Object.assign(falla("sin_autorizar"), { extra: { control: c } });
    }
    const vence = Date.now() + HORAS * 3600000, uid = "pantalla_" + codigo, claims = { pantalla: codigo, llave: h, vence };
    const token = await (deps && deps.token ? deps.token(uid, claims) : admin.auth().createCustomToken(uid, claims));
    return { token, uid, vence };
}

const memoria = new Map();
async function atender(b, deps) {
    if (b.accion === "pantalla") return sesionPantalla(b, deps);
    const t = await teleAutorizada(b, deps);
    if (b.accion === "entrar") {
        const vence = Date.now() + HORAS * 3600000, uid = "tv_" + t.pais + "_" + t.codigo;
        const claims = { cm: 1, tv: 1, tableros: t.pais === "paraguay" ? [] : ["muro"], tableros_py: t.pais === "paraguay" ? ["muro"] : [], nombre: t.nombre, usuario: "tv", vence };
        const token = await (deps && deps.token ? deps.token(uid, claims) : admin.auth().createCustomToken(uid, claims));
        return { token, uid, vence, nombre: t.nombre };
    }
    if (b.accion === "llamar") {
        if (t.pais !== "bolivia") throw falla("sin_datos_directos", 400);   /* Paraguay y Hybrid leen de Firestore con la sesión de «entrar» */
        const tool = String(b.tool || ""), args = b.args && typeof b.args === "object" && !Array.isArray(b.args) ? b.args : {};
        if (LECTURAS.indexOf(tool) < 0) throw falla("herramienta_no_permitida");
        const clave = tool + "|" + JSON.stringify(args);
        if (clave.length > 2000) throw falla("datos_invalidos", 400);
        const m = memoria.get(clave);
        if (m && Date.now() - m.t < 45000) return { dato: m.dato };
        const llamar = deps && deps.llamar ? deps.llamar : (function () { const c = require("./auto")._internos.clienteMcp(); return (n, a) => c.llamar(n, a); })();
        const dato = await llamar(tool, args);
        if (memoria.size > 300) memoria.clear();
        memoria.set(clave, { t: Date.now(), dato });
        return { dato };
    }
    throw falla("accion_desconocida", 400);
}

exports.muroTv = onRequest({ region: "southamerica-east1", cors: ORIGENES, maxInstances: 5, timeoutSeconds: 120, memory: "512MiB" }, async (req, res) => {
    if (req.method !== "POST") return res.status(405).json({ error: "Solo POST." });
    try { res.json(await atender(req.body || {})); }
    catch (e) {
        if (e.codigo) return res.status(e.estado).json(Object.assign({ error: e.codigo }, e.extra));
        console.error("muroTv", e.message);
        res.status(502).json({ error: "sin_respuesta", detalle: String(e.message || e).slice(0, 200) });
    }
});
exports._internos = { huella, control, anotarPedido, teleAutorizada, atender, LECTURAS };
