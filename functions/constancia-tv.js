/* =====================================================================================================
   Constancia para la tele · los alumnos más constantes de cada sucursal, listos para el Muro de récords de las pantallas.
   Cada 30 minutos el servidor (SOLO LECTURA, mismo MCP de Automatizaciones y Molinetes en vivo) pide la constancia de cada
   sucursal que tenga una pantalla con molinete elegido (tv_pantalla/<código>.acceso_sucursal) y la guarda en
   tv_constancia/<key_sucursal> = { mes, anterior, anio: [{ key, nombre, n }], mesTxt, anteriorTxt, anioTxt, actualizado }.
   La tele lo lee por su key (get, nunca list): solo nombre y días que vino; la foto sale de la dirección pública de fotos.
   Paraguay: el ERP de Paraguay no registra entradas → no se lee.
   ===================================================================================================== */
const admin = require("firebase-admin");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const db = () => admin.firestore();
const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function hoyBO() { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
function finMes(m) { return m + "-" + String(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate()).padStart(2, "0"); }
function mesAnt(m) { let y = +m.slice(0, 4), mm = +m.slice(5, 7) - 1; if (mm < 1) { mm = 12; y--; } return y + "-" + String(mm).padStart(2, "0"); }
function nombre(n) { return String(n || "").toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase()).trim(); }
function periodos(h) {
    const m = h.slice(0, 7), ma = mesAnt(m);
    return { mes: [m + "-01", h], anterior: [ma + "-01", finMes(ma)], anio: [h.slice(0, 4) + "-01-01", h], mesTxt: MES[+m.slice(5) - 1], anteriorTxt: MES[+ma.slice(5) - 1], anioTxt: h.slice(0, 4) };
}
function topDe(r) {
    return ((r && r.mas_constantes) || []).map((x) => ({ key: x.key_usuario, nombre: nombre(x.cliente), n: Number(x.dias_que_vino) || 0 })).filter((x) => x.n > 0).slice(0, 10);
}
async function una(m, key, p) {
    const pedir = (rango) => m.llamar("frecuencia_asistencia", { desde: rango[0], hasta: rango[1], key_sucursal: key, top: 10 }).then(topDe);
    const [mes, anterior, anio] = await Promise.all([pedir(p.mes), pedir(p.anterior), pedir(p.anio)]);
    await db().collection("tv_constancia").doc(key).set({ mes, anterior, anio, mesTxt: p.mesTxt, anteriorTxt: p.anteriorTxt, anioTxt: p.anioTxt, actualizado: new Date().toISOString() });
}
async function correr() {
    const { _internos } = require("./auto");
    const snap = await db().collection("tv_pantalla").get();
    const keys = Array.from(new Set(snap.docs.map((d) => d.data().acceso_sucursal).filter((k) => typeof k === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(k))));
    if (!keys.length) return;
    const m = _internos.clienteMcp(), p = periodos(hoyBO());
    for (const k of keys) { try { await una(m, k, p); } catch (e) { console.warn("constancia", k, e.message); if (e.sinConexion) break; } }
}
exports.constanciaTv = onSchedule({ schedule: "every 30 minutes", timeZone: "America/La_Paz", region: "southamerica-east1", timeoutSeconds: 120, memory: "256MiB", retryCount: 0, maxInstances: 1 }, async () => { await correr(); });
exports._internos = { periodos, topDe, nombre, finMes, mesAnt };
