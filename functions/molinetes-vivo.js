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
    /* Sucursales con huellero USB (sin molinete): también se pueden elegir en la pantalla; el programa de su computadora escribe tv_acceso. */
    const hu = await db().collection("hu_equipo").get();
    hu.docs.forEach((d) => { if (d.data().activo !== false && !vistos[d.id]) { vistos[d.id] = String(d.data().nombre || d.id); sucursales.push({ key: d.id, nombre: vistos[d.id] }); } });
    sucursales.sort((a, b) => a.nombre.localeCompare(b.nombre));
    /* Todas las sucursales de gimnasio (para que Dirección elija en qué sucursal activar el huellero). */
    let todas = [];
    try { const l = await m.llamar("listar_sucursales", {}); todas = (Array.isArray(l) ? l : (l && (l.result || l.sucursales)) || []).filter((x) => x && x.key && x.tipo_tienda !== true).map((x) => ({ key: String(x.key), nombre: String(x.descripcion || x.key).trim() })).sort((a, b) => a.nombre.localeCompare(b.nombre)); } catch (e) { todas = []; }
    if (sucursales.length) await db().collection("srv_molinetes").doc("catalogo").set({ sucursales, todas, actualizado: new Date().toISOString() });
}

/* Foto de la persona, ya dentro del dato: así la tele no tiene que bajarla aparte (en una tele con wifi lento tardaba más
   que lo que dura el recuadro). Sin foto, el sistema entrega una imagen genérica de 6234 bytes: eso se trata como «sin foto». */
const CACHE_FOTO = new Map();
async function fotoDe(key) {
    const c = CACHE_FOTO.get(key);
    if (c && Date.now() - c.t < 600000) return c.v;
    let v = "";
    try {
        const r = await fetch(FOTO + encodeURIComponent(key), { signal: AbortSignal.timeout(4000) });
        if (r.ok) {
            const b = Buffer.from(await r.arrayBuffer());
            const tipo = b[0] === 0xff && b[1] === 0xd8 ? "image/jpeg" : b[0] === 0x89 && b[1] === 0x50 ? "image/png" : "";
            if (tipo && b.length !== 6234 && b.length <= 380000) v = "data:" + tipo + ";base64," + b.toString("base64");
        }
    } catch (e) { v = ""; }
    CACHE_FOTO.set(key, { t: Date.now(), v });
    if (CACHE_FOTO.size > 300) CACHE_FOTO.delete(CACHE_FOTO.keys().next().value);
    return v;
}
const CACHE_FICHA = new Map();
async function fichaDe(m, key) {
    const c = CACHE_FICHA.get(key);
    if (c && Date.now() - c.t < 300000) return c.v;
    let v = null;
    try { v = await m.llamar("ver_cliente", { key_usuario: key }); } catch (e) { v = null; }
    CACHE_FICHA.set(key, { t: Date.now(), v });
    if (CACHE_FICHA.size > 300) CACHE_FICHA.delete(CACHE_FICHA.keys().next().value);
    return v;
}

/* En la pantalla solo sale quien ENTRA. En los molinetes de Calistenia la entrada es el sentido «1» (Puerta 2) y la salida el «0»
   (Puerta 1): así se comprobó con las asistencias del día. Si una sucursal lo tuviera al revés, se cambia con MOLINETE_SENTIDO_ENTRADA. */
const SENTIDO_ENTRADA = String(process.env.MOLINETE_SENTIDO_ENTRADA || "1");
function ultimaEntrada(filas) {
    return (filas || []).filter((e) => e && e.key_usuario && String(e.sentido) === SENTIDO_ENTRADA).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))[0];
}

/* Cuando la computadora de la sucursal se corta y vuelve, el sistema anota juntos, con la misma hora exacta, todos los pasos que
   quedaron guardados (pueden ser de hace una hora). Eso no es alguien entrando ahora: no se saluda en la tele. */
function esDescarga(filas, ult) { return !!ult && (filas || []).filter((e) => e && e.key_usuario && String(e.fecha) === String(ult.fecha)).length >= 4; }

/* ¿Es un paso nuevo para saludar? Solo si es posterior al último mostrado: cuando dos personas quedaban anotadas en el mismo segundo,
   el sistema las devolvía a veces en un orden y a veces en otro, y la tele las mostraba una y otra vez sin parar (Busch, 28/12/2026).
   Un paso de hace más de 10 minutos tampoco se saluda. Las fechas del sistema son hora de Bolivia (UTC-4). */
const ms = (f) => Date.parse(String(f || "").slice(0, 19) + "-04:00");
function esNueva(ult, anterior, ahora) {
    const u = ms(ult && ult.fecha), a = ms(anterior);
    if (isNaN(u) || ahora - u > 600000) return false;
    return isNaN(a) || a > ahora + 600000 || u > a;   // un «último» con hora del futuro (reloj mal) no traba la tele
}

/* Último paso ya mostrado por sucursal (en memoria: no se lee la base en cada vuelta). */
const VISTO = new Map();
async function sucursal(m, key) {
    const ref = db().collection("tv_acceso").doc(key);
    if (!VISTO.has(key)) { const p = await ref.get(); VISTO.set(key, p.exists ? p.data().marca : ""); }
    /* Se pide más de uno: si alguien sale justo después de otro que entra, la salida no tapa a la entrada. */
    const ev = await m.llamar("eventos_molinete", { key_sucursal: key, tipo: "concedidos", limite: 10 });
    const ult = ultimaEntrada(filasDe(ev));
    if (!ult) return;
    const marca = String(ult.fecha) + "|" + ult.key_usuario;
    if (!esNueva(ult, String(VISTO.get(key) || "").split("|")[0], Date.now())) return;
    VISTO.set(key, marca);
    if (esDescarga(filasDe(ev), ult)) return;
    const base = { marca, key_sucursal: key, fecha: String(ult.fecha), sentido: "entrada", puerta: ult.puerta || "", key_usuario: ult.key_usuario };
    /* Primero lo más rápido: el nombre que ya trae el registro. La tele lo muestra al instante… */
    const n0 = partirNombre(ult.cliente);
    /* Dos vueltas se solapan unos segundos (así no queda hueco entre minuto y minuto): la transacción evita que las dos escriban el mismo paso. */
    const nuevo = await db().runTransaction(async (t) => {
        const s = await t.get(ref);
        if (s.exists && !esNueva(ult, String(s.data().marca || "").split("|")[0], Date.now())) return false;
        t.set(ref, Object.assign({}, base, { nombre: n0.nombre, apellido: n0.apellido, pendiente: true, recibido: admin.firestore.FieldValue.serverTimestamp() }));
        return true;
    });
    if (!nuevo) return;
    /* …y enseguida (todo a la vez) la foto, los días y el cargo. */
    const [ficha, cargo, foto] = await Promise.all([fichaDe(m, ult.key_usuario), rolesERP(ult.key_usuario), fotoDe(ult.key_usuario)]);
    const c = (ficha && ficha.cliente) || {}, n = partirNombre(c.nombre || ult.cliente), d = diasRestantes(ficha);
    if (VISTO.get(key) !== marca) return;   // ya pasó otra persona
    await ref.set(Object.assign({}, base, {
        nombre: n.nombre, apellido: n.apellido, dias: d.dias, paquete: d.paquete, personal: !!cargo || esPersonal(d.dias), cargo: cargo || "",
        foto, pendiente: false, recibido: admin.firestore.FieldValue.serverTimestamp()
    }));
}
async function vuelta(m, keys) { await Promise.all(keys.map((k) => sucursal(m, k).catch((e) => { throw e; }))); }

async function correr() {
    const { _internos } = require("./auto");
    const estado = (o) => db().collection("srv_molinetes").doc("estado").set(Object.assign({ vuelta: new Date().toISOString() }, o), { merge: true }).catch(() => {});
    const snap = await db().collection("tv_pantalla").get();
    /* Las sucursales con huellero USB no tienen molinete que leer: su programa escribe tv_acceso directo. */
    const conHuellero = new Set((await db().collection("hu_equipo").get()).docs.map((d) => d.id));
    const keys = Array.from(new Set(snap.docs.map((d) => d.data().acceso_sucursal).filter((k) => typeof k === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(k) && !conHuellero.has(k))));
    const m = _internos.clienteMcp();
    const cat = await db().collection("srv_molinetes").doc("catalogo").get();
    const enCat = new Set(((cat.exists && cat.data().sucursales) || []).map((x) => x.key));
    if (!cat.exists || Date.now() - Date.parse((cat.data() || {}).actualizado || 0) > 6 * 3600000 || !(cat.data().todas || []).length || Array.from(conHuellero).some((k) => !enCat.has(k))) {
        try { await catalogo(m); } catch (e) { console.warn("molinetes catálogo:", e.message); await estado({ error: e.message, conectado: !e.sinConexion, sucursales: keys.length }); if (e.sinConexion) return; }
    }
    if (!keys.length) { await estado({ error: "Ninguna pantalla tiene molinete elegido.", conectado: true, sucursales: 0 }); return; }
    const fin = Date.now() + 63000;
    let error = null;
    do {
        try { await vuelta(m, keys); error = null; } catch (e) { error = e.message; console.warn("molinetes vuelta:", e.message); if (e.sinConexion) break; }
        if (Date.now() + 300 < fin) await dormir(300); else break;
    } while (Date.now() < fin);
    await estado({ error, conectado: !(error && /Falta conectar/.test(error)), sucursales: keys.length });
}

exports.molinetesVivo = onSchedule({ schedule: "* * * * *", timeZone: "America/La_Paz", region: "southamerica-east1", timeoutSeconds: 80, memory: "256MiB", retryCount: 0, maxInstances: 2 }, async () => { await correr(); });
exports._internos = { ultimaEntrada, esDescarga, esNueva, fotoDe, cargoDe, partirNombre, diasRestantes, filasDe, vuelta, esPersonal, rolesERP };
