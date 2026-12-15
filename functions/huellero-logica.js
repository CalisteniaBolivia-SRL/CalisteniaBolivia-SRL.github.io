/* Huellero sin molinete · reglas puras (sin red), para poder probarlas.
   Una sucursal sin molinete tiene un lector de huellas USB (ZKTeco ZK9500) en la computadora de atención al cliente.
   El programa de esa computadora reconoce la huella y avisa al servidor solo «entró esta persona»; las huellas NO salen de esa computadora. */
const crypto = require("crypto");

const KEY = /^[A-Za-z0-9_-]{1,64}$/;
const sha = (t) => crypto.createHash("sha256").update(String(t == null ? "" : t)).digest("hex");
const iguales = (a, b) => typeof a === "string" && typeof b === "string" && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const claveNueva = () => crypto.randomBytes(24).toString("hex");

/* Entrada: { key_usuario, fecha?, nombre? }. La hora la pone el servidor (la de la computadora puede estar mal); se acepta la del programa
   solo si está a menos de 10 minutos de la del servidor (entró sin internet y avisó después).
   nombre: el que guardó la computadora al registrar la huella (salió del ERP). Sirve para mostrar a la persona en la tele AL INSTANTE,
   antes de consultar el ERP; después se completa con los datos del ERP. Se limpia (sin caracteres de control, máximo 120). */
function validarEntrada(b, ahora) {
    const e = [], c = b && typeof b === "object" ? b : {};
    if (!KEY.test(String(c.key_usuario || ""))) e.push("key_usuario");
    let t = Date.parse(String(c.fecha || ""));
    if (!(t > 0)) t = ahora;
    if (Math.abs(ahora - t) > 10 * 60000) t = ahora;
    const nombre = typeof c.nombre === "string" ? c.nombre.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) : "";
    return { errores: e, key_usuario: String(c.key_usuario || ""), t, nombre };
}

/* Si la entrada llegó tarde (estaba en la cola sin internet), no se muestra en la tele: ya pasó. */
const enVivo = (t, ahora) => Math.abs(ahora - t) <= 60000;

/* Espera una promesa como mucho «ms»; si tarda más, sigue con «porDefecto» (la tele no espera a una consulta lenta). */
function conTope(p, ms, porDefecto) {
    let t;
    return Promise.race([Promise.resolve(p).catch(() => porDefecto), new Promise((ok) => { t = setTimeout(() => ok(porDefecto), ms); })]).finally(() => clearTimeout(t));
}

/* La misma persona, en la misma sucursal y la misma hora: cuenta una sola asistencia (igual que el ERP). Hora de Bolivia/Paraguay no importa: es solo una llave. */
function idAsistencia(key_sucursal, key_usuario, t) {
    const d = new Date(t - 4 * 3600000).toISOString().slice(0, 13).replace(/[-T]/g, "");
    return key_sucursal + "_" + key_usuario + "_" + d;
}
const diaLocal = (t) => new Date(t - 4 * 3600000).toISOString().slice(0, 10);

/* Estado que ve la tele y la asistencia: sin paquete vigente → días null; paquete vencido → días negativo. */
function estado(dias) { return dias == null ? "sin_paquete" : dias < 0 ? "vencido" : "habilitado"; }

module.exports = { KEY, sha, iguales, claveNueva, validarEntrada, enVivo, conTope, idAsistencia, diaLocal, estado };
