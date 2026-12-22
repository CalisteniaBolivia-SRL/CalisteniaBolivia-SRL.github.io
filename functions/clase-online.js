/* =====================================================================================================
   Clases en línea (pedido del director, 22/12/2026): el entrenador habilitado programa su clase y la transmite desde el
   celular (Larix Broadcaster, RTMPS a Cloudflare Stream, que la graba sola); el alumno con el abono «Online» vigente la
   ve en vivo o grabada desde la app. La app NO tiene sesión de Firebase: todo pasa por esta función.
   - El abono se vende en la tienda con el flujo de pago que ya existe (paquete del ERP cuyo nombre contiene
     ol_config/general.texto_paquete, «online» por defecto). Acá solo se CONSULTA, nunca se cobra.
     Bolivia: ver_cliente del MCP propio del servidor (el mismo de Automatizaciones y Molinetes en vivo).
     Paraguay e Hybrid: su ERP todavía no expone los paquetes de un cliente → verifica_abono = false y «ver» avisa.
   - Datos (cada país con su prefijo: "" Bolivia, py_ Paraguay, hy_ Hybrid):
     ol_clase/<id>       la clase (solo esta función lee y escribe)
     ol_clase_priv/<id>  dirección y clave de transmisión (nadie más las lee)
     ol_entrenador/<key> quién puede dar clases (lo maneja Dirección desde el portal)
     ol_config/general   { texto_paquete }
     ol_config/cloudflare { cuenta, token, dominio } de la cuenta de video, SOLO para Bolivia/todos los países (la escribe
                         Dirección desde el portal y nadie la puede leer; solo esta función)
   Quién es el usuario: si la app manda token_sesion (Bolivia), se valida en el servidor de Calistenia
     (usuario.verificarSesion por POST /api) y se usa el key_usuario que devuelve el servidor, no el que manda la app.
     Sin token, por ahora se acepta el key_usuario (transición hasta que todos tengan la app nueva); con
     ol_config/general.exigir_token = true se exige el token para programar, transmitir, terminar, cancelar y ver.
   ===================================================================================================== */
const crypto = require("crypto");
const S = require("./cf-stream");

const PREF = { bolivia: "", paraguay: "py_", hybrid: "hy_" };
const DIA = 86400000, VER_MS = 3 * 3600000, CACHE_ABONO_MS = 5 * 60000;
const NIVELES = ["Básico", "Intermedio", "Avanzado", ""];
const KEY = /^[A-Za-z0-9_-]{6,64}$/, ID = /^[a-f0-9]{20}$/;
const NO_VERIFICA = "Todavía no podemos verificar el abono. Avisá a Dirección.";
const SIN_ABONO = "Necesitás el abono de clases en línea vigente.";
const NO_HABILITADO = "Tu usuario no está habilitado para dar clases en línea. Pedilo a Dirección.";

const falla = S.falla;
const ms = (t) => (t == null ? 0 : typeof t === "number" ? t : t.toMillis ? t.toMillis() : t._ms || 0);
const txt = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/* ---------- abono (solo lectura del ERP) ---------- */
function fechaMas(hoy, dias) { const d = new Date(hoy + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10); }
function hoyDe(pais, ahora) { return new Intl.DateTimeFormat("en-CA", { timeZone: pais === "paraguay" ? "America/Asuncion" : "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ahora)); }
/* De la ficha de ver_cliente: el paquete vigente que contiene el texto y más dura. */
function abonoDeFicha(ficha, texto, hoy) {
    const t = norm(texto || "online");
    const l = ((ficha && ficha.paquetes_vigentes) || []).filter((p) => p && [p.paquete, p.descripcion, p.nombre].some((x) => norm(x).includes(t)));
    if (!l.length) return { vigente: false, fecha_fin: null, dias_restantes: 0 };
    const m = l.reduce((a, b) => (Number(b.dias_restantes) > Number(a.dias_restantes) ? b : a));
    const dias = Math.max(0, Math.floor(Number(m.dias_restantes) || 0));
    const ff = String(m.fecha_fin || m.fecha_vencimiento || "").slice(0, 10);
    return { vigente: true, fecha_fin: /^\d{4}-\d{2}-\d{2}$/.test(ff) ? ff : fechaMas(hoy, dias), dias_restantes: dias };
}
const CACHE = new Map();
/* { verifica, abono, error }. verifica = false: el país no tiene cómo consultarlo todavía. */
async function abonoDe(pais, key, texto, ahora, mcp) {
    if (!key) return { verifica: pais === "bolivia", abono: null };
    if (pais !== "bolivia") return { verifica: false, abono: null };   // TODO Paraguay/Hybrid: cuando su ERP exponga los paquetes vigentes de un cliente
    const k = key + "|" + norm(texto), c = CACHE.get(k);
    if (c && ahora - c.t < CACHE_ABONO_MS) return { verifica: true, abono: c.v };
    try {
        const cli = mcp || require("./auto")._internos.clienteMcp();
        const ficha = await cli.llamar("ver_cliente", { key_usuario: key });
        const v = abonoDeFicha(ficha, texto, hoyDe(pais, ahora));
        CACHE.set(k, { t: ahora, v }); if (CACHE.size > 2000) CACHE.delete(CACHE.keys().next().value);
        return { verifica: true, abono: v };
    } catch (e) { console.warn("claseOnline abono", e.message); return { verifica: true, abono: null, error: true }; }
}

/* ---------- datos ---------- */
function firestoreReal() {
    const admin = require("firebase-admin"); if (!admin.apps.length) admin.initializeApp();
    const db = admin.firestore();
    return {
        ahora: () => Date.now(),
        ts: (m) => admin.firestore.Timestamp.fromMillis(m),
        leer: (col, id) => db.collection(col).doc(id).get().then((d) => (d.exists ? d.data() : null)),
        escribir: (col, id, datos) => db.collection(col).doc(id).set(datos, { merge: true }),
        desde: (col, m) => db.collection(col).where("inicio", ">=", admin.firestore.Timestamp.fromMillis(m)).orderBy("inicio").limit(400).get()
            .then((q) => q.docs.map((d) => Object.assign({ _id: d.id }, d.data()))),
    };
}
/* Cuenta de video: ol_config/cloudflare (la carga Dirección desde el portal; nadie la puede leer, solo esta función)
   y, si no está, las variables CF_STREAM_*. Se lee en cada arranque y se guarda 5 minutos: así la función se publica
   sin pedir nada y se pone en marcha sola cuando Dirección carga los datos. */
let CFG = null;
async function configVideo(d, ahora) {
    if (CFG && ahora - CFG.t < CACHE_ABONO_MS) return CFG.v;
    let c = null;
    try { c = await d.leer("ol_config", "cloudflare"); } catch (e) { console.warn("claseOnline config", e.message); }
    const env = process.env, v = {
        cuenta: (c && c.cuenta) || env.CF_STREAM_CUENTA || "",
        token: (c && c.token) || env.CF_STREAM_TOKEN || "",
        dominio: (c && c.dominio) || env.CF_STREAM_DOMINIO || "",
    };
    CFG = { t: ahora, v };
    return v;
}

/* ---------- quién es el usuario ---------- */
const URL_SERVIDOR = "https://calistenia.servisofts.com/http/api"; // confirmar con Servisofts; se cambia en ol_config/general.servidor_api
const SESION = new Map();
const SESION_VENCIDA = "Tu sesión venció. Cerrá sesión y volvé a entrar.";
const EXIGE_TOKEN = new Set(["programar", "transmitir", "terminar", "cancelar", "ver", "mis_clases"]);
async function verificarReal(token, url) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
    try {
        const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, signal: ctl.signal,
            body: JSON.stringify({ component: "usuario", type: "verificarSesion", token_sesion: token }) });
        const j = await r.json().catch(() => ({}));
        if (j.estado === "exito" && j.data && KEY.test(j.data.key_usuario || "")) return j.data.key_usuario;
        if (j.error === "token_invalido") return null;
        throw new Error("respuesta inesperada del servidor (" + r.status + ")");
    } finally { clearTimeout(t); }
}
/* Devuelve el key_usuario a usar. verificar(token, url) -> key | null (inválido) | lanza (servidor caído). */
async function quienEs(b, x, d, ahora, verificar) {
    const token = txt(b.token_sesion, 200);
    const general = x.p === "" ? ((await d.leer("ol_config", "general")) || {}) : {};
    if (token && x.p === "") {
        const h = crypto.createHash("sha256").update(token).digest("hex"), c = SESION.get(h);
        let k = c && ahora - c.t < CACHE_ABONO_MS ? c.k : undefined;
        if (k === undefined) try { k = await (verificar || verificarReal)(token, txt(general.servidor_api, 300) || process.env.SERVIDOR_API_URL || URL_SERVIDOR); }
        catch (e) {
            console.warn("claseOnline verificar sesión", e.message);
            if (general.exigir_token) throw falla("No pudimos verificar tu sesión. Probá de nuevo en un rato.", 503);
            return x.key; // servidor caído en modo transición: como antes
        }
        if (!k) { // token vencido o revocado: exigiendo (o sin key_usuario) se rechaza; en transición, como sin token
            if (general.exigir_token || !x.key) throw falla(SESION_VENCIDA, 401);
            return x.key;
        }
        if (!c || c.k !== k || ahora - c.t >= CACHE_ABONO_MS) SESION.set(h, { t: ahora, k }); if (SESION.size > 5000) SESION.delete(SESION.keys().next().value);
        // Token de otro usuario (quedó de una sesión anterior, o alguien probando). Exigiendo: se rechaza.
        // En transición se ignora el token y se sigue como sin token (no da más acceso que no mandarlo).
        if (x.key && x.key !== k) {
            console.warn("claseOnline: token de otro usuario", x.key, "->", k);
            if (general.exigir_token) throw falla(SESION_VENCIDA, 401);
            return x.key;
        }
        return k;
    }
    if (x.key && general.exigir_token && EXIGE_TOKEN.has(b.accion)) throw falla(SESION_VENCIDA, 401);
    return x.key;
}

function base(b) {
    const pais = PREF[b.pais] != null ? b.pais : "bolivia", key = txt(b.key_usuario, 64);
    if (key && !KEY.test(key)) throw falla("Usuario inválido.");
    return { pais, p: PREF[pais], key };
}
function pub(id, c) {
    return {
        id, titulo: c.titulo || "", descripcion: c.descripcion || "", nivel: c.nivel || "",
        entrenador: { key_usuario: (c.entrenador || {}).key_usuario || "", nombre: (c.entrenador || {}).nombre || "" },
        inicio: ms(c.inicio), duracion_min: c.duracion_min || 0, estado: c.estado || "programada", grabacion: !!c.video_uid,
    };
}
async function habilitado(d, x) {
    if (!x.key) throw falla("Falta tu usuario.", 401);
    const e = await d.leer(x.p + "ol_entrenador", x.key);
    if (!e || e.habilitado !== true) throw falla(NO_HABILITADO, 403);
    return e;
}
async function claseDe(d, x, id) {
    id = txt(id, 40);
    if (!ID.test(id)) throw falla("Falta la clase.");
    const c = await d.leer(x.p + "ol_clase", id);
    if (!c) throw falla("La clase ya no existe.", 404);
    return { id, c };
}
function esDueno(c, x) { return !!x.key && (c.entrenador || {}).key_usuario === x.key; }
async function propia(d, x, id) {
    const r = await claseDe(d, x, id);
    if (!esDueno(r.c, x)) throw falla("Esta clase es de otro entrenador.", 403);
    return r;
}
async function textoPaquete(d, x) { const c = (await d.leer(x.p + "ol_config", "general")) || {}; return txt(c.texto_paquete, 40) || "online"; }
/* Busca la grabación lista de una entrada en vivo (la más nueva). */
async function buscarGrabacion(s, c) {
    if (!c.live_uid || !s.configurado) return null;
    const l = (await s.grabaciones(c.live_uid)).filter((v) => v.uid && v.estado === "ready").sort((a, b) => b.creado - a.creado);
    return l.length ? l[0].uid : null;
}

function validarClase(k, ahora) {
    const titulo = txt(k.titulo, 80), descripcion = txt(k.descripcion, 500), nivel = txt(k.nivel, 20);
    const inicio = Math.floor(Number(k.inicio)), dur = Math.floor(Number(k.duracion_min));
    if (!titulo) throw falla("Poné un título a la clase.");
    if (String(k.titulo || "").trim().length > 80) throw falla("El título puede tener hasta 80 letras.");
    if (String(k.descripcion || "").trim().length > 500) throw falla("La descripción puede tener hasta 500 letras.");
    if (NIVELES.indexOf(nivel) < 0) throw falla("Nivel inválido.");
    if (!Number.isFinite(inicio) || inicio <= ahora) throw falla("Elegí una fecha y hora que todavía no pasó.");
    if (inicio > ahora + 60 * DIA) throw falla("Se puede programar hasta 60 días adelante.");
    if (!Number.isFinite(dur) || dur < 10 || dur > 180) throw falla("La duración va de 10 a 180 minutos.");
    return { titulo, descripcion, nivel, inicio, duracion_min: dur };
}

async function atender(b, d, s, mcp, verificar) {
    b = b || {}; d = d || firestoreReal();
    const ahora = d.ahora(), x = base(b);
    x.key = await quienEs(b, x, d, ahora, verificar);
    s = s || S.crear(await configVideo(d, ahora));
    switch (b.accion) {
        case "catalogo": {
            const [lista, ent, texto] = await Promise.all([d.desde(x.p + "ol_clase", ahora - 30 * DIA), x.key ? d.leer(x.p + "ol_entrenador", x.key) : null, textoPaquete(d, x)]);
            /* Terminadas de las últimas 24 h sin grabación todavía: se vuelve a buscar (hasta 3 por vez). */
            let reintentos = 0;
            for (const c of lista) {
                if (c.estado !== "terminada" || c.video_uid || !c.live_uid || !s.configurado || reintentos >= 3 || ahora - ms(c.actualizada) > DIA) continue;
                reintentos++;
                try { const v = await buscarGrabacion(s, c); if (v) { c.video_uid = v; await d.escribir(x.p + "ol_clase", c._id, { video_uid: v, actualizada: d.ts(ahora) }); } }
                catch (e) { console.warn("claseOnline grabación", c._id, e.message); }
            }
            const vivas = [], prox = [], grab = [];
            lista.forEach((c) => {
                const i = ms(c.inicio), fin = i + (c.duracion_min || 60) * 60000;
                if (c.estado === "en_vivo") vivas.push(c);
                else if (c.estado === "programada" && i <= ahora + 14 * DIA && fin + 2 * 3600000 > ahora) prox.push(c);
                else if (c.estado === "terminada" && c.video_uid) grab.push(c);
            });
            prox.sort((a, c) => ms(a.inicio) - ms(c.inicio)); grab.sort((a, c) => ms(c.inicio) - ms(a.inicio));
            const ab = await abonoDe(x.pais, x.key, texto, ahora, mcp);
            return {
                clases: vivas.concat(prox, grab).map((c) => pub(c._id, c)),
                abono: ab.abono, verifica_abono: ab.verifica, soy_entrenador: !!(ent && ent.habilitado === true), configurado: s.configurado,
            };
        }

        case "ver": {
            const { id, c } = await claseDe(d, x, b.id);
            if (c.estado === "cancelada") throw falla("Esta clase se canceló.", 404);
            if (!esDueno(c, x)) {
                const ab = await abonoDe(x.pais, x.key, await textoPaquete(d, x), ahora, mcp);
                if (!ab.verifica) throw falla(NO_VERIFICA, 403);
                if (!x.key) throw falla(SIN_ABONO, 403);
                if (ab.error) throw falla("No pudimos consultar tu abono. Probá de nuevo en un momento.", 503);
                if (!ab.abono || !ab.abono.vigente) throw falla(SIN_ABONO, 403);
            }
            if (!s.configurado) throw falla(S.SIN_CUENTA, 503);
            let uid;
            if (c.estado === "en_vivo") uid = c.live_uid;
            else if (c.estado === "terminada") {
                uid = c.video_uid || await buscarGrabacion(s, c);
                if (uid && !c.video_uid) await d.escribir(x.p + "ol_clase", id, { video_uid: uid, actualizada: d.ts(ahora) });
                if (!uid) throw falla("La grabación todavía se está preparando. Probá en unos minutos.", 409);
            } else throw falla("La clase todavía no empezó.", 409);
            if (!uid) throw falla("La clase todavía no empezó.", 409);
            const token = await s.firmar(uid, VER_MS / 1000);
            return { hls: s.hls(token), vence: ahora + VER_MS, en_vivo: c.estado === "en_vivo" };
        }

        case "mis_clases": {
            await habilitado(d, x);
            const l = await d.desde(x.p + "ol_clase", ahora - 30 * DIA);
            return { clases: l.filter((c) => esDueno(c, x)).sort((a, c) => ms(a.inicio) - ms(c.inicio)).map((c) => pub(c._id, c)) };
        }

        case "programar": {
            const e = await habilitado(d, x), k = b.clase || {};
            const v = validarClase(k, ahora);
            const nombre = txt(k.entrenador_nombre, 60) || txt(e.nombre, 60) || "Entrenador";
            let id = txt(k.id, 40), previa = null;
            if (id) {
                const r = await propia(d, x, id); previa = r.c;
                if (previa.estado !== "programada") throw falla("Solo se puede cambiar una clase que todavía no empezó.", 409);
            } else id = crypto.randomBytes(10).toString("hex");
            const datos = { titulo: v.titulo, descripcion: v.descripcion, nivel: v.nivel, entrenador: { key_usuario: x.key, nombre }, inicio: d.ts(v.inicio), duracion_min: v.duracion_min, actualizada: d.ts(ahora) };
            if (!previa) Object.assign(datos, { estado: "programada", live_uid: null, video_uid: null, creada: d.ts(ahora) });
            await d.escribir(x.p + "ol_clase", id, datos);
            return { clase: pub(id, Object.assign({}, previa || {}, datos)) };
        }

        case "cancelar": {
            await habilitado(d, x);
            const { id, c } = await propia(d, x, b.id);
            if (c.estado === "en_vivo") throw falla("La clase está en vivo: terminala en lugar de cancelarla.", 409);
            if (c.estado !== "programada") throw falla("Esta clase ya no se puede cancelar.", 409);
            await d.escribir(x.p + "ol_clase", id, { estado: "cancelada", actualizada: d.ts(ahora) });
            return { ok: true };
        }

        case "transmitir": {
            await habilitado(d, x);
            const { id, c } = await propia(d, x, b.id);
            if (c.estado !== "programada" && c.estado !== "en_vivo") throw falla("Esta clase ya terminó o se canceló.", 409);
            if (!s.configurado) throw falla(S.SIN_CUENTA, 503);
            let priv = await d.leer(x.p + "ol_clase_priv", id);
            if (!c.live_uid || !priv || !priv.rtmps_url || !priv.stream_key) {
                const en = await s.entrada(x.pais + "-" + id + " " + (c.titulo || ""));
                priv = { rtmps_url: en.rtmps_url, stream_key: en.stream_key };
                await d.escribir(x.p + "ol_clase_priv", id, priv);
                c.live_uid = en.uid;
            }
            await d.escribir(x.p + "ol_clase", id, { estado: "en_vivo", live_uid: c.live_uid, actualizada: d.ts(ahora) });
            return { rtmps_url: priv.rtmps_url, stream_key: priv.stream_key, larix_url: S.larixUrl(priv.rtmps_url, priv.stream_key, c.titulo), estado: "en_vivo" };
        }

        case "terminar": {
            const { id, c } = await propia(d, x, b.id);   // el dueño puede terminar aunque le hayan quitado el permiso a mitad de clase
            if (c.estado !== "en_vivo") throw falla("La clase no está en vivo.", 409);
            if (!s.configurado) throw falla(S.SIN_CUENTA, 503);
            let video = null;
            try { video = await buscarGrabacion(s, c); } catch (e) { console.warn("claseOnline terminar", e.message); }
            await d.escribir(x.p + "ol_clase", id, { estado: "terminada", video_uid: video, actualizada: d.ts(ahora) });
            return { ok: true, grabacion: !!video };
        }
    }
    throw falla("Acción desconocida.");
}

/* ---------- función publicada (sin parámetros ni secretos: se publica sin preguntar nada) ---------- */
try {
    const { onRequest } = require("firebase-functions/v2/https");
    exports.claseOnline = onRequest({ region: "southamerica-east1", cors: true, maxInstances: 5, timeoutSeconds: 30, memory: "256MiB" }, async (req, res) => {
        if (req.method !== "POST") return res.status(405).json({ error: "Solo POST.", ahora: Date.now() });
        try { const r = await atender(req.body || {}); res.json(Object.assign(r, { ahora: Date.now() })); }
        catch (e) {
            if (e.publico) return res.status(e.estado).json({ error: e.publico, ahora: Date.now() });
            console.error("claseOnline", e.message);
            res.status(500).json({ error: "No se pudo completar. Probá de nuevo.", ahora: Date.now() });
        }
    });
} catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }

exports._internos = { atender, quienEs, SESION, abonoDe, abonoDeFicha, validarClase, configVideo, CACHE, NO_VERIFICA, SIN_ABONO, NO_HABILITADO, limpiarConfig: () => { CFG = null; } };
