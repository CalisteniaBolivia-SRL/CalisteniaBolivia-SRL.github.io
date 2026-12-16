/* =====================================================================================================
   Constancia para la tele · los alumnos más constantes de cada sucursal, listos para el Muro de récords de las pantallas.
   Cada 30 minutos el servidor (SOLO LECTURA, mismo MCP de Automatizaciones y Molinetes en vivo) pide la constancia de cada
   sucursal que tenga una pantalla con molinete elegido (tv_pantalla/<código>.acceso_sucursal) y la guarda en
   tv_constancia/<key_sucursal> = { mes, anterior, anio: [{ key, nombre, n }], cumples: [{ key, nombre }], cumplesDia, mesTxt, anteriorTxt, anioTxt, actualizado }.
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
/* Cumpleañeros del día de una sucursal: solo alumnos con plan activo, nombre completo y foto (sin teléfono ni edad). */
function cumplesDeHoy(filas, hoy) {
    const md = String(hoy).slice(5);
    return (filas || []).filter((x) => x && x.activo && String(x.fecha_nacimiento || "").slice(5, 10) === md)
        .map((x) => ({ key: x.key_usuario, nombre: nombre(String(x.cliente || "").trim().replace(/\s+/g, " ")) })).filter((x) => x.key && x.nombre).slice(0, 12);
}
async function cumplesSuc(m, key, hoy) {
    const dia = hoy.slice(8), out = [];
    for (let off = 0, i = 0; i < 25; i++) {
        const r = await m.llamar("clientes_cumpleanos", { mes: hoy.slice(0, 7), key_sucursal: key, limite: 200, offset: off });
        const f = (r && r.filas) || [];
        out.push(...f);
        const ult = f.length ? String(f[f.length - 1].fecha_nacimiento || "").slice(8, 10) : "99";
        if (!f.length || !r.siguiente_offset || ult > dia) break;
        off = r.siguiente_offset;
    }
    return cumplesDeHoy(out, hoy);
}
/* Packs por vencer en la sucursal (próximos 7 días, todavía sin renovar). La tele muestra solo nombre, paquete y días:
   el teléfono NO sale de acá. */
const DIAS_VENCER = 7, MAX_VENCER = 30;
function vencerDeSucursal(filas) {
    return (filas || []).filter((x) => x && x.key_usuario && Number.isFinite(Number(x.dias_restantes)))
        .map((x) => ({ key: x.key_usuario, nombre: nombre(String(x.cliente || "").trim().replace(/\s+/g, " ")), paquete: String(x.paquete || "").trim(), dias: Number(x.dias_restantes) }))
        .filter((x) => x.nombre)
        .sort((a, b) => a.dias - b.dias || a.nombre.localeCompare(b.nombre))
        .slice(0, MAX_VENCER);
}
async function vencerSuc(m, key) {
    const out = [];
    for (let off = 0, i = 0; i < 10; i++) {
        const r = await m.llamar("clientes_por_vencer", { dias: DIAS_VENCER, key_sucursal: key, limite: 200, offset: off });
        out.push(...((r && r.filas) || []));
        if (!r || !r.siguiente_offset || !(r.filas || []).length || out.length >= MAX_VENCER * 4) break;
        off = r.siguiente_offset;
    }
    return vencerDeSucursal(out);
}
async function una(m, key, p, hoy) {
    const pedir = (rango) => m.llamar("frecuencia_asistencia", { desde: rango[0], hasta: rango[1], key_sucursal: key, top: 10 }).then(topDe);
    const [mes, anterior, anio] = await Promise.all([pedir(p.mes), pedir(p.anterior), pedir(p.anio)]);
    let cumples = [], vencer = [];
    try { cumples = await cumplesSuc(m, key, hoy); } catch (e) { console.warn("cumples", key, e.message); }
    try { vencer = await vencerSuc(m, key); } catch (e) { console.warn("vencer", key, e.message); }
    await db().collection("tv_constancia").doc(key).set({ mes, anterior, anio, cumples, cumplesDia: hoy, vencer, mesTxt: p.mesTxt, anteriorTxt: p.anteriorTxt, anioTxt: p.anioTxt, actualizado: new Date().toISOString() });
}
/* Gimnasios activos (no tiendas ni oficinas): tengan o no molinete, todos tienen su lista de packs por vencer. */
function gimnasiosActivos(r) {
    const arr = Array.isArray(r) ? r : (r && (r.result || r.sucursales)) || [];
    return arr.filter((s) => s && s.key && s.tipo_tienda === false && s.estado_app === 1 && /^[A-Za-z0-9_-]{1,64}$/.test(s.key)).map((s) => s.key);
}
/* Sucursal sin molinete (o sin pantalla con molinete): solo la lista de packs por vencer, sin tocar lo demás del documento. */
async function soloVencer(m, key) {
    const vencer = await vencerSuc(m, key);
    await db().collection("tv_constancia").doc(key).set({ vencer, actualizado_vencer: new Date().toISOString() }, { merge: true });
}
async function correr() {
    const { _internos } = require("./auto");
    const snap = await db().collection("tv_pantalla").get();
    const conMolinete = Array.from(new Set(snap.docs.map((d) => d.data().acceso_sucursal).filter((k) => typeof k === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(k))));
    const m = _internos.clienteMcp(), hoy = hoyBO(), p = periodos(hoy);
    for (const k of conMolinete) { try { await una(m, k, p, hoy); } catch (e) { console.warn("constancia", k, e.message); if (e.sinConexion) return; } }
    let gimnasios = [];
    try { gimnasios = gimnasiosActivos(await m.llamar("listar_sucursales", {})); } catch (e) { console.warn("listar_sucursales", e.message); return; }
    for (const k of gimnasios.filter((k) => !conMolinete.includes(k))) { try { await soloVencer(m, k); } catch (e) { console.warn("vencer", k, e.message); if (e.sinConexion) break; } }
}
exports.constanciaTv = onSchedule({ schedule: "every 30 minutes", timeZone: "America/La_Paz", region: "southamerica-east1", timeoutSeconds: 300, memory: "256MiB", retryCount: 0, maxInstances: 1 }, async () => { await correr(); });
exports._internos = { cumplesDeHoy, periodos, topDe, nombre, finMes, mesAnt, vencerDeSucursal };
