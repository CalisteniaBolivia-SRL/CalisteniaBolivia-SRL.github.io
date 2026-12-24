/* =====================================================================================================
   Clases personalizadas en línea (pedido del director, 24/12/2026): videollamada 1 a 1 entre el cliente y su entrenador.
   La imagen y la voz van directo de un dispositivo al otro (WebRTC). NO SE GRABA NADA.
   - La app manda el token_sesion del usuario («entrar»). La función lo valida con el servidor de Calistenia, busca la
     clase de ahora en su agenda y devuelve la dirección de la sala (página /clase/ de este repositorio) con una sesión
     de Firebase que solo sirve para ESA sala: claims pv (sala), pv_rol y pv_vence. No da ningún permiso del portal.
   - Las dos puntas se encuentran por Firestore: pv_sala/<sala>/gente y pv_sala/<sala>/senal (reglas en firestore.rules).
   - «codigo» / «canjear»: 6 números para seguir la clase en la computadora o la tele (10 minutos, una sola vez).
   - pv_config/turn { urls: [...], secreto }: servidor TURN propio (coturn, use-auth-secret), opcional. Sin él, algunas
     redes de datos móviles no logran conectarse. Nadie lo lee: solo esta función.
   ===================================================================================================== */
const crypto = require("crypto");
const admin = require("firebase-admin");
const { onRequest } = require("firebase-functions/v2/https");
if (!admin.apps.length) admin.initializeApp();

const LOCAL = process.env.FUNCTIONS_EMULATOR === "true";
const ERP = (LOCAL && process.env.PV_ERP) || "https://calistenia.servisofts.com/http/api";
const PAGINA = (LOCAL && process.env.PV_PAGINA) || "https://calisteniabolivia-srl.github.io/clase/";
const MIN = 60000, ANTES = 10 * MIN, DESPUES = 5 * MIN, CODIGO_MS = 10 * MIN, MAX_FALLOS = 10, MAX_FALLOS_TODOS = 300;

function falla(texto, estado) { return Object.assign(new Error(texto), { estado: estado || 400, publico: texto }); }
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("base64url");
const instante = (fecha, hora) => Date.parse(`${fecha}T${hora}:00-04:00`); // Bolivia es UTC-4 todo el año
const hoyBolivia = (ahora) => new Date(ahora - 240 * MIN).toISOString().slice(0, 10);
const primero = (n) => String(n || "").trim().split(/\s+/)[0].slice(0, 30);

async function erp(cuerpo) {
    try {
        const r = await fetch(ERP, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(Object.assign({ estado: "cargando" }, cuerpo)), signal: AbortSignal.timeout(12000) });
        return await r.json();
    } catch (e) { throw falla("No pudimos comunicarnos con Calistenia. Probá de nuevo en un momento.", 502); }
}

/* La sesión que corresponde abrir ahora. Si no hay, avisa cuándo es la próxima de hoy. */
function elegir(lista, ahora, horaPedida) {
    const l = (Array.isArray(lista) ? lista : [])
        .filter((s) => s.en_linea === true && (s.situacion === "programada" || s.situacion === "asistio") && s.fecha === hoyBolivia(ahora))
        .map((s) => { const ini = instante(s.fecha, s.hora_inicio); return Object.assign({}, s, { ini, fin: s.hora_fin ? instante(s.fecha, s.hora_fin) : ini + 60 * MIN }); })
        .sort((a, b) => a.ini - b.ini);
    const abiertas = l.filter((s) => ahora >= s.ini - ANTES && ahora < s.fin);
    // Entre dos clases seguidas gana la que se pidió; si no se pidió ninguna, la que está en curso.
    const s = abiertas.find((x) => x.hora_inicio === horaPedida) || abiertas[0];
    if (s) return s;
    const prox = l.find((x) => x.ini > ahora);
    throw falla(prox ? `Tu clase es hoy a las ${prox.hora_inicio}. Podés entrar desde 10 minutos antes.` : "No tenés una clase en vivo en este momento.", 409);
}

async function buscarClase(b, ahora) {
    if (typeof b.token_sesion !== "string" || b.token_sesion.length < 10 || b.token_sesion.length > 500) throw falla("Volvé a iniciar sesión en la app para entrar a tu clase.", 401);
    if (b.rol !== "cliente" && b.rol !== "entrenador") throw falla("Pedido incompleto.");
    const profe = b.rol === "entrenador";
    const v = await erp({ component: "usuario", type: "verificarSesion", token_sesion: b.token_sesion });
    const yo = v && v.estado === "exito" && v.data ? v.data.key_usuario : null;
    if (!yo) throw falla("Volvé a iniciar sesión en la app para entrar a tu clase.", 401);
    const base = { component: "personalizado", key_usuario: yo, token_sesion: b.token_sesion };
    const r = await erp(Object.assign(base, profe ? { type: "agenda", fecha: hoyBolivia(ahora), dias: 1 } : { type: "mis_sesiones" }));
    if (!r || r.estado !== "exito") throw falla((r && typeof r.error === "string" && r.error) || "No pudimos ver tu agenda. Probá de nuevo.", 409);
    const s = elegir(r.data, ahora, b.hora_inicio);
    // El cliente solo recibe sus propias sesiones; el entrenador, las de sus alumnos.
    return { cliente: profe ? s.key_cliente : yo, fecha: s.fecha, hora: s.hora_inicio, ini: s.ini, fin: s.fin, otro: profe ? primero(s.cliente_nombre) || "Tu alumno" : "Tu profe" };
}

const db = () => admin.firestore();
const pase = (c) => admin.auth().createCustomToken("pv-" + c.pv_rol, c);

/* Borra lo que quedó de clases viejas (de a poco, sin demorar la entrada). */
async function limpiar(ahora) {
    const q = await db().collection("pv_sala").where("vence", "<", ahora - 60 * MIN).limit(3).get();
    for (const d of q.docs) await db().recursiveDelete(d.ref);
    const c = await db().collection("pv_codigo").where("vence", "<", ahora).limit(20).get();
    await Promise.all(c.docs.map((d) => d.ref.delete()));
}

/* Sesión de la sala, leída del ID token de Firebase que manda la página. */
async function deSala(b, ahora) {
    let t; try { t = await admin.auth().verifyIdToken(String(b.sesion || "")); } catch (e) { t = null; }
    if (!t || !t.pv || !(t.pv_vence > ahora)) throw falla("Tu acceso venció. Volvé a entrar desde la app.", 401);
    return { pv: t.pv, pv_rol: t.pv_rol, pv_vence: t.pv_vence, pv_ini: t.pv_ini, pv_fin: t.pv_fin, pv_otro: t.pv_otro };
}

/* Servidores para encontrarse: el STUN de Google y, si está cargado, el TURN propio con clave que vence sola. */
function servidores(turn, ahora) {
    const l = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
    if (turn && Array.isArray(turn.urls) && turn.urls.length && turn.secreto) {
        const username = String(Math.floor(ahora / 1000) + 4 * 3600);
        l.push({ urls: turn.urls, username, credential: crypto.createHmac("sha1", turn.secreto).update(username).digest("base64") });
    }
    return l;
}

async function canjear(b, ip, ahora) {
    const codigo = String(b.codigo || "").replace(/\D/g, ""), col = db().collection("pv_codigo");
    const rc = col.doc(/^\d{6}$/.test(codigo) ? codigo : "nada"), rf = col.doc("f_" + sha(ip)), rt = col.doc("f_todos");
    return db().runTransaction(async (t) => {
        const [c, f, g] = (await t.getAll(rc, rf, rt)).map((x) => (x.exists ? x.data() : null));
        const n = (x) => (x && x.vence > ahora ? x.n : 0);
        if (n(f) >= MAX_FALLOS || n(g) >= MAX_FALLOS_TODOS) return { error: "Demasiados intentos. Esperá 10 minutos." };
        if (!c || !c.datos || c.vence <= ahora) {
            t.set(rf, { n: n(f) + 1, vence: ahora + CODIGO_MS });
            t.set(rt, { n: n(g) + 1, vence: n(g) ? g.vence : ahora + CODIGO_MS });
            return { error: "Ese código no es válido o ya venció. Pedí otro en la app." };
        }
        t.delete(rc);
        return { datos: c.datos };
    });
}

async function atender(b, ip) {
    const ahora = Date.now();
    switch (b && b.accion) {
        case "entrar": {
            const c = await buscarClase(b, ahora), sala = sha(`${c.cliente}|${c.fecha}|${c.hora}`);
            const vence = c.fin + DESPUES;
            await db().collection("pv_sala").doc(sala).set({ vence }, { merge: true });
            await limpiar(ahora).catch((e) => console.warn("profeVivo limpiar", e.message));
            const token = await pase({ pv: sala, pv_rol: b.rol, pv_vence: vence, pv_ini: c.ini, pv_fin: c.fin, pv_otro: c.otro });
            return { url: `${PAGINA}#pase=${token}`, inicio: c.ini, fin: c.fin };
        }
        case "ice": {
            await deSala(b, ahora);
            const d = await db().collection("pv_config").doc("turn").get();
            return { iceServers: servidores(d.exists ? d.data() : null, ahora) };
        }
        case "codigo": {
            const datos = await deSala(b, ahora);
            for (let i = 0; i < 5; i++) {
                const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
                try { await db().collection("pv_codigo").doc(codigo).create({ datos, vence: ahora + CODIGO_MS }); return { codigo }; }
                catch (e) { if (e.code !== 6) throw e; } // 6 = ya existe: se prueba otro
            }
            throw falla("No pudimos crear el código. Probá de nuevo.", 503);
        }
        case "canjear": {
            const r = await canjear(b, ip, ahora);
            if (r.error) throw falla(r.error);
            if (!(r.datos.pv_vence > ahora)) throw falla("Esa clase ya terminó.");
            return { pase: await pase(r.datos) };
        }
    }
    throw falla("Acción desconocida.");
}

exports.profeVivo = onRequest({ region: "southamerica-east1", cors: true, maxInstances: 5, timeoutSeconds: 30, memory: "256MiB" }, async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (req.method !== "POST") return res.status(405).json({ error: "Solo POST." });
    // El último de la lista es el que agrega Google; los anteriores los puede inventar quien llama.
    const ip = String(req.headers["x-forwarded-for"] || req.ip || "").split(",").pop().trim();
    try { res.json(await atender(req.body || {}, ip)); }
    catch (e) {
        if (e.publico) return res.status(e.estado).json({ error: e.publico });
        console.error("profeVivo", e.message);
        res.status(500).json({ error: "Algo falló. Probá de nuevo." });
    }
});
exports._internos = { elegir, instante, servidores };
