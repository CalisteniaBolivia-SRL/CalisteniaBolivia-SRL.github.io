/* =====================================================================================================
   Molinetes en vivo · lleva a la tele de cada sucursal a la persona que acaba de pasar por el molinete.
   Cada pantalla (tv_pantalla/<código>) puede tener `acceso_sucursal` = key de la sucursal de Calistenia Bolivia.
   Cada minuto el servidor lee SOLO LECTURA el registro de accesos de esas sucursales (MCP propio del servidor, el mismo
   de Automatizaciones), busca a quien pasó, trae sus días restantes y su foto, y guarda el último acceso en
   tv_acceso/<key_sucursal>. La tele escucha ese documento y muestra el recuadro unos segundos.
   Privacidad: tv_acceso guarda solo nombre, apellido, días y foto del ÚLTIMO acceso (se pisa en cada paso); la tele lo lee
   por su key (get, nunca list). Los datos de clientes nunca van al repositorio.
   Catálogo para el panel: srv_molinetes/catalogo = { sucursales: [{ key, nombre }] } (lo lee solo Marketing/Dirección).
   Paraguay: el ERP de Paraguay no expone molinetes todavía → no se lee; el módulo queda listo (ver PENDIENTES).
   ===================================================================================================== */
const admin = require("firebase-admin");
const { onSchedule } = require("firebase-functions/v2/scheduler");

const db = () => admin.firestore();
const FOTO = "https://calistenia.servisofts.com/images/usuario/";
const WebSocket = require("ws");
const ERP_WS_URL = process.env.SERP_WS_URL || "wss://serp.servisofts.com/ws/", MARCA = "---SSofts---";
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/* "Carmen Ramos Herrera" → { nombre: "Carmen", apellido: "Ramos Herrera" } */
function partirNombre(txt) {
    const p = String(txt || "").trim().replace(/\s+/g, " ").split(" ");
    if (p.length <= 1) return { nombre: p[0] || "", apellido: "" };
    if (p.length === 2) return { nombre: p[0], apellido: p[1] };
    return { nombre: p.slice(0, p.length - 2).join(" "), apellido: p.slice(-2).join(" ") };
}
/* Días que le quedan: el paquete vigente que más dura. */
function diasRestantes(ficha) {
    const l = (ficha && ficha.paquetes_vigentes) || [];
    if (!l.length) return { dias: null, paquete: "" };
    const m = l.reduce((a, b) => (Number(b.dias_restantes) > Number(a.dias_restantes) ? b : a));
    return { dias: Number(m.dias_restantes), paquete: m.paquete || "" };
}
/* Roles del ERP de una persona (solo lectura; el ERP los entrega sin sesión). Cada persona se consulta una vez por hora.
   Roles que NO cuentan como cargo: «Cliente» y los técnicos («MCP …», «CM …»). */
const CACHE_ROL = new Map();
function cargoDe(filas) {
    const r = (filas || []).filter((x) => x && x.estado !== 0 && !x.fecha_off && x.rol && x.rol.descripcion && !/^\s*(cliente|mcp\b|cm\b)/i.test(x.rol.descripcion)).map((x) => String(x.rol.descripcion).trim());
    return r.length ? Array.from(new Set(r)).slice(0, 2).join(" · ") : "";
}
function rolesERP(key) {
    const c = CACHE_ROL.get(key);
    if (c && Date.now() - c.t < 3600000) return Promise.resolve(c.v);
    return new Promise((ok) => {
        let ws, fin = false, buf = "";
        const cerrar = (v) => { if (fin) return; fin = true; clearTimeout(t); try { ws.close(); } catch (e) {} if (v != null) CACHE_ROL.set(key, { t: Date.now(), v }); ok(v); };
        const t = setTimeout(() => cerrar(null), 12000);
        try { ws = new WebSocket(ERP_WS_URL); } catch (e) { return cerrar(null); }
        ws.on("error", () => cerrar(null));
        ws.on("message", (d) => {
            buf += d.toString(); let i;
            while ((i = buf.indexOf(MARCA)) >= 0) {
                const crudo = buf.slice(0, i).split("---SSkey---")[0]; buf = buf.slice(i + MARCA.length);
                let m; try { m = JSON.parse(crudo); } catch (e) { continue; }
                if (m.component === "servicio" && m.type === "init") { ws.send(JSON.stringify({ version: "1.0", estado: "cargando", service: "roles_permisos", component: "usuarioRol", type: "getAllByUsuarios", keys: [key] }) + MARCA); continue; }
                if (m.component === "usuarioRol" && m.type === "getAllByUsuarios" && m.estado !== "cargando") return cerrar(m.estado === "exito" ? cargoDe((m.data || {})[key]) : null);
            }
        });
    });
}

/* Pasó el molinete (acceso concedido) y no tiene ningún paquete vigente: es personal (entrenadores, recepción, limpieza…). */
function esPersonal(dias) { return dias == null; }
function filasDe(r) { return Array.isArray(r) ? r : (r && (r.filas || r.eventos || r.items)) || []; }

async function catalogo(m) {
    const r = await m.llamar("listar_molinetes", {});
    const lista = Array.isArray(r) ? r : (r && (r.molinetes || r.filas || r.sucursales)) || [];
    const vistos = {};
    lista.forEach((x) => { const k = x.key_sucursal || x.sucursal_key; if (k && !vistos[k]) vistos[k] = String(x.sucursal || x.nombre_sucursal || x.nombre || k); });
    const sucursales = Object.keys(vistos).map((k) => ({ key: k, nombre: vistos[k] })).sort((a, b) => a.nombre.localeCompare(b.nombre));
    if (sucursales.length) await db().collection("srv_molinetes").doc("catalogo").set({ sucursales, actualizado: new Date().toISOString() });
}

async function vuelta(m, keys) {
    for (const key of keys) {
        const ref = db().collection("tv_acceso").doc(key);
        const [prev, ev] = await Promise.all([ref.get(), m.llamar("eventos_molinete", { key_sucursal: key, tipo: "concedidos", limite: 5 })]);
        const filas = filasDe(ev).filter((e) => e && e.key_usuario).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
        const ult = filas[0];
        if (!ult) continue;
        const marca = String(ult.fecha) + "|" + ult.key_usuario;
        if (prev.exists && prev.data().marca === marca) continue;
        let ficha = null;
        try { ficha = await m.llamar("ver_cliente", { key_usuario: ult.key_usuario }); } catch (e) { ficha = null; }
        const c = (ficha && ficha.cliente) || {}, n = partirNombre(c.nombre || ult.cliente), d = diasRestantes(ficha);
        const cargo = await rolesERP(ult.key_usuario);   // «Cajera», «Entrenador»…; "" si es solo cliente; null si el ERP no respondió
        await ref.set({
            marca, key_sucursal: key, fecha: String(ult.fecha), sentido: ult.sentido || "", puerta: ult.puerta || "",
            nombre: n.nombre, apellido: n.apellido, dias: d.dias, paquete: d.paquete, personal: !!cargo || esPersonal(d.dias), cargo: cargo || "",
            foto: FOTO + ult.key_usuario, recibido: admin.firestore.FieldValue.serverTimestamp()
        });
    }
}

async function correr() {
    const { _internos } = require("./auto");
    const estado = (o) => db().collection("srv_molinetes").doc("estado").set(Object.assign({ vuelta: new Date().toISOString() }, o), { merge: true }).catch(() => {});
    const snap = await db().collection("tv_pantalla").get();
    const keys = Array.from(new Set(snap.docs.map((d) => d.data().acceso_sucursal).filter((k) => typeof k === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(k))));
    const m = _internos.clienteMcp();
    const cat = await db().collection("srv_molinetes").doc("catalogo").get();
    if (!cat.exists || Date.now() - Date.parse((cat.data() || {}).actualizado || 0) > 6 * 3600000) {
        try { await catalogo(m); } catch (e) { console.warn("molinetes catálogo:", e.message); await estado({ error: e.message, conectado: !e.sinConexion, sucursales: keys.length }); if (e.sinConexion) return; }
    }
    if (!keys.length) { await estado({ error: "Ninguna pantalla tiene molinete elegido.", conectado: true, sucursales: 0 }); return; }
    const fin = Date.now() + 50000;
    let error = null;
    do {
        try { await vuelta(m, keys); error = null; } catch (e) { error = e.message; console.warn("molinetes vuelta:", e.message); if (e.sinConexion) break; }
        if (Date.now() + 6000 < fin) await dormir(6000); else break;
    } while (Date.now() < fin);
    await estado({ error, conectado: !(error && /Falta conectar/.test(error)), sucursales: keys.length });
}

exports.molinetesVivo = onSchedule({ schedule: "* * * * *", timeZone: "America/La_Paz", region: "southamerica-east1", timeoutSeconds: 60, memory: "256MiB", retryCount: 0, maxInstances: 1 }, async () => { await correr(); });
exports._internos = { cargoDe, partirNombre, diasRestantes, filasDe, vuelta, esPersonal };
