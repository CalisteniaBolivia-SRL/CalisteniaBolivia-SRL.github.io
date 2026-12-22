/* =====================================================================================================
   Clase en pantalla (pedido del director, 22/12/2026): el entrenador arma la clase en la app (ejercicios con trabajo,
   descanso y rondas), aprieta play y la tele de la sala muestra el ejercicio con su video y el contador, como Seconds o
   Tabata Timer pero en grande. La app NO tiene sesión de Firebase: todo pasa por esta función.
   - La tele escucha tv_clase/<código> (lectura pública; solo esta función escribe).
   - Vincular el teléfono con la tele: la app pide conectarse («pedir»); la tele lo ve y le pide a esta función un PIN
     con su secreto propio («pin», el mismo secreto de pantalla.js); lo muestra grande y el entrenador lo escribe en la
     app («vincular»). Así solo controla la tele quien la está viendo. El PIN y los tokens viven en tv_clase_priv
     (nadie los lee: solo esta función).
   - «comando»: play / pausa / parar / saltar. La app manda t (segundos de la clase) y la función guarda en qué instante
     del reloj del servidor fue t = 0; cada aparato cuenta solo con eso (no se manda cada segundo).
   Bolivia, Paraguay y Hybrid: el mismo código; cada país con su colección (prefijo como tv_pantalla).
   ===================================================================================================== */
const crypto = require("crypto");
const admin = require("firebase-admin");
const { onRequest } = require("firebase-functions/v2/https");
const C = require("./clase-logica");
if (!admin.apps.length) admin.initializeApp();

const PREF = { bolivia: "", paraguay: "py_", hybrid: "hy_" };
const PIN_MS = 3 * 60000, TOKEN_MS = 8 * 3600000, MAX_TOKENS = 5, MAX_INTENTOS = 5, PEDIR_CADA_MS = 10000, EN_LINEA_MS = 3 * 60000;

function falla(texto, estado) { return Object.assign(new Error(texto), { estado: estado || 400, publico: texto }); }
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const ms = (t) => (t == null ? 0 : typeof t === "number" ? t : t.toMillis ? t.toMillis() : t.ms || 0);
function iguales(a, b) { const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || "")); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); }

/* Acceso a Firestore (en las pruebas se reemplaza por memoria). */
function firestoreReal() {
    const db = admin.firestore();
    return {
        ahora: () => Date.now(),
        ts: (m) => admin.firestore.Timestamp.fromMillis(m),
        leer: (col, id) => db.collection(col).doc(id).get().then((d) => (d.exists ? d.data() : null)),
        escribir: (col, id, datos) => db.collection(col).doc(id).set(datos, { merge: true }),
        lista: (col) => db.collection(col).get().then((q) => q.docs.map((d) => Object.assign({ _id: d.id }, d.data()))),
    };
}

function base(b) {
    const pais = PREF[b.pais] != null ? b.pais : "bolivia", codigo = String(b.codigo || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    return { pais, p: PREF[pais], codigo };
}
async function pantalla(d, x) {
    if (!/^[A-Z0-9]{3,12}$/.test(x.codigo)) throw falla("Falta el código de la pantalla.");
    const tv = await d.leer(x.p + "tv_pantalla", x.codigo);
    if (!tv) throw falla("No existe la pantalla " + x.codigo + ".", 404);
    return tv;
}
async function tokenValido(d, x, token) {
    const priv = (await d.leer(x.p + "tv_clase_priv", x.codigo)) || {};
    const v = (priv.tokens || {})[sha(token || "")];
    if (!token || !v || v < d.ahora()) throw falla("La conexión con la pantalla venció. Conectala de nuevo.", 401);
    return priv;
}

async function atender(b, d) {
    d = d || firestoreReal();
    const ahora = d.ahora(), x = base(b || {});
    switch (b && b.accion) {
        case "hora": return {};

        case "pantallas": {
            const suc = String(b.sucursal || "").trim().toLowerCase();
            const l = await d.lista(x.p + "tv_pantalla");
            return {
                pantallas: l.filter((t) => !t.pausada && !t.videowall && (!suc || String(t.sucursal || "").toLowerCase().includes(suc)))
                    .map((t) => ({ codigo: t._id, nombre: String(t.nombre || t._id).slice(0, 60), sucursal: String(t.sucursal || "").slice(0, 60), en_linea: ahora - ms(t.visto) < EN_LINEA_MS }))
                    .sort((a, c) => (c.en_linea - a.en_linea) || a.sucursal.localeCompare(c.sucursal) || a.nombre.localeCompare(c.nombre)),
            };
        }

        case "pedir": {
            await pantalla(d, x);
            const cl = (await d.leer(x.p + "tv_clase", x.codigo)) || {};
            if (ahora - ms(cl.pedido) < PEDIR_CADA_MS) return { esperando: true };
            await d.escribir(x.p + "tv_clase", x.codigo, Object.assign(cl.estado ? {} : { estado: "parada", plan: null, inicio: null, pausa_en: null, sonido_tv: false, entrenador: "" },
                { pedido: d.ts(ahora), actualizado: d.ts(ahora) }));
            return { esperando: true };
        }

        /* Lo llama la tele: su secreto la identifica (el primero que llega queda; «Volver a vincular» en Pantallas lo libera). */
        case "pin": {
            const tv = await pantalla(d, x), secreto = String(b.secreto || "");
            if (!/^[A-Za-z0-9_-]{40,128}$/.test(secreto)) throw falla("Secreto inválido.");
            const priv = (await d.leer(x.p + "tv_clase_priv", x.codigo)) || {};
            const h = sha(secreto);
            if (priv.secreto_sha && !iguales(priv.secreto_sha, h) && !(ms(tv.clase_reset) > ms(priv.secreto_fecha))) throw falla("Este aparato no es el de la pantalla " + x.codigo + ".", 403);
            const cambios = {};
            if (!iguales(priv.secreto_sha, h)) { cambios.secreto_sha = h; cambios.secreto_fecha = d.ts(ahora); }
            if (priv.pin && priv.pin_vence > ahora && iguales(priv.secreto_sha, h)) return { pin: priv.pin, vence: priv.pin_vence };
            const pin = String(crypto.randomInt(0, 10000)).padStart(4, "0"), vence = ahora + PIN_MS;
            await d.escribir(x.p + "tv_clase_priv", x.codigo, Object.assign(cambios, { pin, pin_vence: vence, intentos: 0 }));
            return { pin, vence };
        }

        case "vincular": {
            const tv = await pantalla(d, x), pin = String(b.pin || "").replace(/\D/g, "");
            const priv = (await d.leer(x.p + "tv_clase_priv", x.codigo)) || {};
            if (!priv.pin || !(priv.pin_vence > ahora)) throw falla("El código venció o no se pidió. Tocá «Conectar» de nuevo y mirá la pantalla.", 403);
            if (!iguales(priv.pin, pin)) {
                const n = (priv.intentos || 0) + 1;
                await d.escribir(x.p + "tv_clase_priv", x.codigo, n >= MAX_INTENTOS ? { intentos: 0, pin: null, pin_vence: 0 } : { intentos: n });
                throw falla(n >= MAX_INTENTOS ? "Demasiados intentos. Pedí un código nuevo." : "Código incorrecto. Revisá el que muestra la pantalla.", 403);
            }
            const token = crypto.randomBytes(32).toString("base64url"), vence = ahora + TOKEN_MS;
            const vigentes = Object.entries(priv.tokens || {}).filter((e) => e[1] > ahora).sort((a, c) => c[1] - a[1]).slice(0, MAX_TOKENS - 1);
            const tokens = Object.fromEntries(vigentes.concat([[sha(token), vence]]));
            await d.escribir(x.p + "tv_clase_priv", x.codigo, { tokens, pin: null, pin_vence: 0, intentos: 0 });
            const entrenador = String(b.entrenador || "").trim().slice(0, 60);
            await d.escribir(x.p + "tv_clase", x.codigo, Object.assign({ pedido: null, conectado: d.ts(ahora), actualizado: d.ts(ahora) }, entrenador ? { entrenador } : {}));
            return { token, vence, nombre: String(tv.nombre || x.codigo).slice(0, 60), sucursal: String(tv.sucursal || "").slice(0, 60) };
        }

        case "comando": {
            await tokenValido(d, x, b.token);
            const estado = b.estado;
            if (["corriendo", "pausada", "parada"].indexOf(estado) < 0) throw falla("Comando desconocido.");
            const cambios = { estado, actualizado: d.ts(ahora) };
            if (b.plan !== undefined) { const plan = C.normalizarPlan(b.plan); if (!plan) throw falla("La clase no tiene ejercicios."); cambios.plan = plan; }
            if (estado !== "parada" && !cambios.plan) { const cl = (await d.leer(x.p + "tv_clase", x.codigo)) || {}; if (!cl.plan) throw falla("Mandá la clase a la pantalla antes de empezar."); }
            const t = Math.min(86400, Math.max(0, Number(b.t) || 0));
            if (estado === "corriendo") { cambios.inicio = d.ts(ahora - t * 1000); cambios.pausa_en = null; }
            else if (estado === "pausada") { cambios.inicio = null; cambios.pausa_en = t; }
            else { cambios.inicio = null; cambios.pausa_en = null; }
            if (typeof b.sonido_tv === "boolean") cambios.sonido_tv = b.sonido_tv;
            const entrenador = String(b.entrenador || "").trim().slice(0, 60); if (entrenador) cambios.entrenador = entrenador;
            await d.escribir(x.p + "tv_clase", x.codigo, cambios);
            return { ok: true };
        }

        case "soltar": {
            const priv = await tokenValido(d, x, b.token);
            const tokens = Object.assign({}, priv.tokens || {}); delete tokens[sha(b.token)];
            await d.escribir(x.p + "tv_clase_priv", x.codigo, { tokens });
            await d.escribir(x.p + "tv_clase", x.codigo, { estado: "parada", inicio: null, pausa_en: null, actualizado: d.ts(ahora) });
            return { ok: true };
        }
    }
    throw falla("Acción desconocida.");
}

exports.claseTv = onRequest({ region: "southamerica-east1", cors: true, maxInstances: 3, timeoutSeconds: 20, memory: "256MiB" }, async (req, res) => {
    if (req.method !== "POST") return res.status(405).json({ error: "Solo POST.", ahora: Date.now() });
    try { const r = await atender(req.body || {}); res.json(Object.assign(r, { ahora: Date.now() })); }
    catch (e) {
        if (e.publico) return res.status(e.estado).json({ error: e.publico, ahora: Date.now() });
        console.error("claseTv", e.message);
        res.status(500).json({ error: "No se pudo completar. Probá de nuevo.", ahora: Date.now() });
    }
});
exports._internos = { atender, sha };
