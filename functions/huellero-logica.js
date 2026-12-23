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

/* ---------- Datos traídos de antemano (hu_ficha/<key_usuario>) ----------
   Para que la tele muestre a la persona AL INSTANTE, el servidor tiene listos los datos del ERP de quienes tienen huella en esa computadora:
   el latido (cada minuto) trae la lista de personas registradas y el servidor refresca las que están viejas. Al poner el dedo se muestra
   lo que ya está y después se confirma con el ERP. Los días cambian de un día para otro: lo de otro día no se usa. */
const REFRESCO_MS = 10 * 60000;
function keysValidas(l) {
    if (!Array.isArray(l)) return [];
    return Array.from(new Set(l.map(String).filter((k) => KEY.test(k)))).slice(0, 500);
}
const fichaVigente = (f, ahora) => !!(f && f.dia === diaLocal(ahora) && Number(f.t) > 0 && ahora - Number(f.t) < 6 * 3600000);
/* Las que faltan o están viejas (más de 10 min o de otro día), las más viejas primero, hasta «max». fichas: { key: ficha|null }. */
function aRefrescar(keys, fichas, ahora, max) {
    return keys.map((k) => ({ k, f: fichas[k] }))
        .filter((x) => !x.f || x.f.dia !== diaLocal(ahora) || !(ahora - Number(x.f.t) < REFRESCO_MS))
        .sort((a, b) => (Number(a.f && a.f.t) || 0) - (Number(b.f && b.f.t) || 0))
        .slice(0, max).map((x) => x.k);
}
/* Junta lo recién traído del ERP con lo que ya había: si el cargo o la foto no llegaron a tiempo (null), queda lo anterior.
   Personal = tiene un cargo en el ERP. Sin paquete vigente NO quiere decir personal: el ERP solo informa los vigentes, así que un cliente
   vencido llega sin días. Solo si el cargo no llegó a tiempo y no había ficha guardada (no se sabe) se lo trata como personal,
   para no mostrarle «sin paquete» a un empleado. */
function combinar(fresco, previo) {
    const p = previo || {}, cargo = fresco.cargo != null ? String(fresco.cargo) : String(p.cargo || "");
    const dias = fresco.dias == null ? null : Number(fresco.dias), noSeSabe = fresco.cargo == null && !previo;
    return { nombre: fresco.nombre || p.nombre || "", apellido: fresco.apellido || p.apellido || "", dias,
        paquete: fresco.paquete || "", personal: !!cargo || (dias == null && noSeSabe), cargo, foto: fresco.foto || p.foto || "" };
}
/* ¿Cambió algo que se ve en la tele entre lo que se mostró y lo que dice el ERP ahora? */
const cambioVisible = (a, b) => !a || !b || a.dias !== b.dias || !!a.personal !== !!b.personal || a.nombre !== b.nombre || a.apellido !== b.apellido || (a.cargo || "") !== (b.cargo || "");

/* La misma persona, en la misma sucursal y la misma hora: cuenta una sola asistencia (igual que el ERP). Hora de Bolivia/Paraguay no importa: es solo una llave. */
function idAsistencia(key_sucursal, key_usuario, t) {
    const d = new Date(t - 4 * 3600000).toISOString().slice(0, 13).replace(/[-T]/g, "");
    return key_sucursal + "_" + key_usuario + "_" + d;
}
const diaLocal = (t) => new Date(t - 4 * 3600000).toISOString().slice(0, 10);

/* Estado que ve la tele y la asistencia: sin paquete vigente → días null; paquete vencido → días negativo. */
function estado(dias) { return dias == null ? "sin_paquete" : dias < 0 ? "vencido" : "habilitado"; }

/* ---------- Personas registradas en cada computadora (hu_equipo/<sucursal>.personas) ----------
   Solo nombre y key: la huella (plantilla) nunca sale de la computadora. Lo manda el latido para que el tablero pueda ver a quién quitar. */
const limpiarTexto = (s, max) => (typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
function personasValidas(l) {
    if (!Array.isArray(l)) return [];
    const m = new Map();
    l.slice(0, 500).forEach((p) => { const k = String(p && p.key_usuario || ""); if (KEY.test(k) && !m.has(k)) m.set(k, { key_usuario: k, nombre: limpiarTexto(p.nombre, 120) }); });
    return Array.from(m.values());
}

/* ---------- Órdenes para la computadora (hu_comando) ----------
   El tablero pide «borrar» la huella de una persona; la computadora la recibe en su latido (cada minuto), la borra de su archivo
   y avisa el resultado (comando_hecho). Hoy hay una sola acción: borrar. Actualizar = volver a registrar con el programa (reemplaza la anterior). */
const ACCIONES_COMANDO = ["borrar"];
function validarComando(b) {
    const e = [], c = b && typeof b === "object" ? b : {};
    if (!KEY.test(String(c.key_sucursal || ""))) e.push("key_sucursal");
    if (ACCIONES_COMANDO.indexOf(c.accion) < 0) e.push("accion");
    if (!KEY.test(String(c.key_usuario || ""))) e.push("key_usuario");
    return { errores: e, key_sucursal: String(c.key_sucursal || ""), accion: String(c.accion || ""), key_usuario: String(c.key_usuario || "") };
}

/* ---------- Asistencia en el ERP (hu_asistencia.erp_estado) ----------
   La entrada por huellero se registra también en el ERP, como la del molinete, con preparar_registro_asistencia + confirmar_operacion (MCP).
   El ERP exige paquete vigente y no repite a la misma persona en la misma hora; marca la hora «ahora» (la de la confirmación).
   Estados: ok · rechazado (regla del ERP: sin paquete, ya registrada…) · error (red o ERP caído: se reintenta) · no_aplica · apagado · pendiente. */
const ERP_REINTENTO_MS = 20 * 60000, ERP_MAX_INTENTOS = 6;
/* Espera antes de reintentar una que dio error: 1, 2, 4… minutos (máximo 5). Así una lentitud pasajera del ERP no gasta todos los intentos seguidos. */
const esperaErp = (intentos) => Math.min(5 * 60000, 60000 * Math.pow(2, Math.max(0, (Number(intentos) || 1) - 1)));
/* El ERP ya tenía la asistencia de esa hora (la cargó recepción o una pasada anterior): para el huellero cuenta como registrada. */
const erpYaEstaba = (msg) => /ya tiene (una )?asistencia/i.test(String(msg || ""));
/* ¿Se manda al ERP? apagado = interruptor de la sucursal (hu_equipo.asistencia_erp === false). Sin paquete o vencido: el ERP lo rechazaría.
   sinDatos = el ERP no respondió y no había ficha guardada: se manda igual y decide el ERP con su propia regla. */
function decisionErp(dias, apagado, sinDatos) {
    if (apagado) return "apagado";
    if (sinDatos) return "si";
    if (dias == null || !(Number(dias) >= 0)) return "no_aplica";
    return "si";
}
/* Errores de red o del ERP caído (vale la pena reintentar). Lo demás es una regla del ERP: no se reintenta. Mensajes de auto.js clienteMcp. */
const erpTransitorio = (msg) => /respondi[oó] \d{3}|respuesta vac[ií]a|reintentar|fetch failed|timeout|tiempo|ECONN|ETIMEDOUT|EAI_AGAIN|socket|network|abort|scope|permis|forbidden|unauthori[sz]ed/i.test(String(msg || ""));
/* Respuesta de preparar_registro_asistencia: { confirmacion } si se puede; si no, el motivo. */
function leerPreparar(p) {
    const cod = p && typeof p === "object" && typeof p.confirmacion === "string" ? p.confirmacion : "";
    if (cod.length >= 10) return { ok: true, confirmacion: cod };
    const motivo = p && typeof p === "object" ? (p.error || p.mensaje || p.motivo || JSON.stringify(p)) : String(p || "sin respuesta");
    return { ok: false, motivo: limpiarTexto(String(motivo), 200) };
}
/* Respuesta de confirmar_operacion: error si lo dice explícitamente; si no, se toma como hecha. */
function leerConfirmar(r) {
    const o = r && typeof r === "object" ? r : null;
    if (o && (o.error || o.ok === false || o.estado === "error")) return { ok: false, motivo: limpiarTexto(String(o.error || o.mensaje || "El ERP no confirmó."), 200) };
    return { ok: true, detalle: limpiarTexto(typeof r === "string" ? r : JSON.stringify(r || {}), 200) };
}
/* Reintento desde el latido: solo «error» (esperando esperaErp desde el último intento) o «pendiente» trabado más de 90 s, menos de ERP_MAX_INTENTOS, dentro de los 20 minutos
   y en la misma hora de la entrada (el ERP evita duplicados por hora: en otra hora contaría dos veces). docId = id de hu_asistencia. */
function puedeReintentar(a, docId, ahora) {
    if (!a || typeof a !== "object") return false;
    const t = Date.parse(String(a.fecha || "")), intentos = Number(a.erp_intentos) || 0;
    if (!(t > 0) || ahora - t > ERP_REINTENTO_MS || intentos >= ERP_MAX_INTENTOS) return false;
    if (idAsistencia(String(a.key_sucursal || ""), String(a.key_usuario || ""), ahora) !== docId) return false;
    if (a.erp_estado === "error") return ahora - (Number(a.erp_t) || 0) >= esperaErp(intentos);
    return a.erp_estado === "pendiente" && ahora - (Number(a.erp_t) || 0) > 90000;
}

/* Después de un corte por tiempo: ¿el ERP ya tiene la asistencia de esa persona en esa sucursal y en esa hora? (respuesta de asistencias_cliente).
   El ERP da la fecha en hora de Bolivia sin zona; fechaEntrada es ISO (UTC). Misma hora = misma regla con la que el ERP evita duplicados. */
function asistenciaEnHora(r, nombreSucursal, fechaEntrada) {
    const t = Date.parse(String(fechaEntrada || "")), suc = String(nombreSucursal || "").trim().toLowerCase();
    if (!(t > 0) || !suc || !r || typeof r !== "object" || !Array.isArray(r.detalle)) return false;
    const hora = new Date(t - 4 * 3600000).toISOString().slice(0, 13);
    return r.detalle.some((a) => a && String(a.sucursal || "").trim().toLowerCase() === suc && String(a.fecha || "").slice(0, 13) === hora);
}

/* v1.11: huellas del servidor ZKTeco. La computadora solo sabe el código (Pin) del lector; el ERP sabe de quién es (usuarios_en_molinete).
   dispositivoLector: de listar_molinetes, el «Lector de huellas» de la sucursal (si hay uno solo, ese). */
function dispositivoLector(r) {
    const l = (r && Array.isArray(r.molinetes) ? r.molinetes : []).filter((m) => m && KEY.test(String(m.key_dispositivo || "")));
    const lector = l.filter((m) => /lector de huellas/i.test(String(m.molinete || "")) || String(m.ip || "") === "127.0.0.1");
    if (lector.length === 1) return String(lector[0].key_dispositivo);
    return l.length === 1 ? String(l[0].key_dispositivo) : null;
}
/* Filas de usuarios_en_molinete → { "<pin>": { k: key_usuario, n: nombre } }. */
function mapaPines(filas) {
    const m = {};
    (Array.isArray(filas) ? filas : []).forEach((f) => {
        const pin = String(f && f.pin != null ? f.pin : "").trim(), k = String((f && f.key_usuario) || "");
        if (/^\d{1,9}$/.test(pin) && KEY.test(k)) m[pin] = { k, n: limpiarTexto(String(f.persona || ""), 120) };
    });
    return m;
}
const pinValido = (p) => /^\d{1,9}$/.test(String(p == null ? "" : p).trim());

module.exports = { KEY, sha, iguales, claveNueva, validarEntrada, enVivo, conTope, idAsistencia, diaLocal, estado, REFRESCO_MS, keysValidas, fichaVigente, aRefrescar, combinar, cambioVisible, personasValidas, validarComando, ACCIONES_COMANDO, limpiarTexto,
    ERP_REINTENTO_MS, ERP_MAX_INTENTOS, esperaErp, erpYaEstaba, decisionErp, erpTransitorio, leerPreparar, leerConfirmar, puedeReintentar, asistenciaEnHora, dispositivoLector, mapaPines, pinValido };
