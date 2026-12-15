/* Huellero sin molinete · servidor.
   - huelleroIngesta: lo llama el programa de la computadora de la sucursal (clave propia de esa sucursal; acá solo se guarda su huella digital).
       accion «buscar»  → busca un cliente por CI/teléfono/correo exacto (para registrar su huella).
       accion «entrada» → pasó una huella conocida: guarda la asistencia (hu_asistencia) y lo muestra en la tele (tv_acceso/<sucursal>, el mismo
                          documento que escribe el lector de molinetes: la pantalla no cambia).
       accion «latido»  → el programa avisa que sigue vivo (hu_equipo/<sucursal>.visto).
   - huelleroClave: Dirección genera/renueva la clave de una sucursal; se muestra una sola vez en el tablero.
   Las huellas (plantillas) NUNCA llegan acá: se quedan en la computadora de la sucursal. Aquí solo viaja la key de la persona. */
const { onRequest } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
if (!admin.apps.length) admin.initializeApp();
const L = require("./huellero-logica");
const db = () => admin.firestore();
const ORIGENES = [/\.github\.io$/, /^https:\/\/calistenia/, "http://localhost:5000"];

function internos() {
    const v = require("./molinetes-vivo")._internos, { _internos } = require("./auto");
    return { v, mcp: _internos.clienteMcp() };
}
const unCliente = (x) => {
    if (!x) return null;
    const key = x.key || x.key_usuario;
    if (!key || !L.KEY.test(String(key))) return null;
    const vig = Array.isArray(x.paquetes_vigentes) ? x.paquetes_vigentes.length : null;
    return { key_usuario: String(key), nombre: String(x.nombre || x.cliente || ((x.Nombres || "") + " " + (x.Apellidos || "")) || "").trim().slice(0, 120), ci: String(x.ci || x.CI || "").slice(0, 20), vigentes: vig };
};
/* El ERP puede tener varias fichas con el mismo CI: se devuelven todas (hasta 10) para que atención al cliente elija la correcta. */
const datosClientes = (r) => {
    const l = Array.isArray(r) ? r : r && Array.isArray(r.clientes) ? r.clientes : r && r.cliente ? [r.cliente] : r ? [r] : [];
    return l.map(unCliente).filter(Boolean).slice(0, 10);
};

exports.huelleroIngesta = onRequest({ region: "southamerica-east1", maxInstances: 3, timeoutSeconds: 60, memory: "256MiB", cors: false }, async (req, res) => {
    if (req.method !== "POST") { res.status(405).json({ ok: false }); return; }
    const suc = String(req.get("x-huellero-sucursal") || ""), clave = String(req.get("x-huellero-clave") || "");
    if (!L.KEY.test(suc) || !clave) { res.status(401).json({ ok: false, error: "Falta la clave." }); return; }
    const ref = db().collection("hu_equipo").doc(suc), s = await ref.get();
    if (!s.exists || s.data().activo === false || !L.iguales(L.sha(clave), String(s.data().clave_sha256 || ""))) { res.status(401).json({ ok: false, error: "Clave no válida." }); return; }
    const c = req.body && typeof req.body === "object" ? req.body : {}, ahora = Date.now();
    try {
        if (c.accion === "latido") {
            await ref.set({ visto: admin.firestore.FieldValue.serverTimestamp(), version: String(c.version || "").slice(0, 20), registradas: Math.max(0, Number(c.registradas) || 0), lector: c.lector === true }, { merge: true });
            res.json({ ok: true }); return;
        }
        if (c.accion === "buscar") {
            const q = {}; const ci = String(c.ci || "").trim(), tel = String(c.telefono || "").trim(), mail = String(c.correo || "").trim();
            if (ci) q.ci = ci.slice(0, 20); else if (tel) q.telefono = tel.slice(0, 20); else if (mail) q.correo = mail.slice(0, 120); else { res.status(400).json({ ok: false, error: "Escribí CI, teléfono o correo." }); return; }
            const { mcp } = internos();
            const l = datosClientes(await mcp.llamar("buscar_cliente", q));
            res.json({ ok: true, cliente: l[0] || null, clientes: l }); return;
        }
        if (c.accion === "entrada") {
            const o = L.validarEntrada(c, ahora);
            if (o.errores.length) { res.status(400).json({ ok: false, error: "Datos inválidos: " + o.errores.join(", ") }); return; }
            const { v, mcp } = internos();
            const tv = db().collection("tv_acceso").doc(suc), enVivo = L.enVivo(o.t, ahora);
            const marca = new Date(o.t).toISOString() + "|" + o.key_usuario;
            const base = { marca, key_sucursal: suc, fecha: new Date(o.t).toISOString(), sentido: "entrada", puerta: "huellero", key_usuario: o.key_usuario };
            /* 1) EN VIVO: la tele muestra a la persona al instante con el nombre que guardó la computadora (salió del ERP al registrar la huella)
                  y «· · ·» en los días. Mientras tanto se consulta el ERP, sin esperar a esta escritura. */
            const rapido = enVivo && o.nombre ? (() => { const n0 = v.partirNombre(o.nombre);
                return tv.set(Object.assign({}, base, { nombre: n0.nombre, apellido: n0.apellido, dias: null, paquete: "", personal: false, cargo: "", foto: "", pendiente: true,
                    recibido: admin.firestore.FieldValue.serverTimestamp() })).catch(() => null); })() : Promise.resolve();
            /* 2) Datos del ERP (días, foto, cargo). La foto y el cargo tienen tope de tiempo: si el ERP tarda, la tele no los espera. */
            const id = L.idAsistencia(suc, o.key_usuario, o.t);
            const [ficha, cargo, foto, ya] = await Promise.all([
                mcp.llamar("ver_cliente", { key_usuario: o.key_usuario }).catch(() => null),
                L.conTope(v.rolesERP(o.key_usuario), 2500, ""), L.conTope(v.fotoDe(o.key_usuario), 2500, ""),
                db().collection("hu_asistencia").doc(id).get(), rapido]);
            const cli = (ficha && ficha.cliente) || {}, n = v.partirNombre(cli.nombre || o.nombre || ""), d = v.diasRestantes(ficha);
            const personal = !!cargo || d.dias == null;
            /* Se muestra en la tele siempre (aunque sea la segunda vez de la hora); la asistencia se cuenta una sola vez por hora.
               Una entrada vieja (quedó en la cola sin internet) solo cuenta la asistencia: no aparece en la tele. */
            if (enVivo) await tv.set(Object.assign({}, base, {
                nombre: n.nombre, apellido: n.apellido, dias: d.dias, paquete: d.paquete, personal, cargo: cargo || "", foto: foto || "", pendiente: false,
                recibido: admin.firestore.FieldValue.serverTimestamp()
            }));
            if (!ya.exists) await db().collection("hu_asistencia").doc(id).set({
                key_sucursal: suc, key_usuario: o.key_usuario, nombre: (n.nombre + " " + n.apellido).trim(), dia: L.diaLocal(o.t), fecha: new Date(o.t).toISOString(),
                dias: d.dias, paquete: d.paquete, personal, estado: personal ? "personal" : L.estado(d.dias), creado: admin.firestore.FieldValue.serverTimestamp()
            });
            res.json({ ok: true, estado: personal ? "personal" : L.estado(d.dias), dias: d.dias, nombre: n.nombre, repetida: ya.exists }); return;
        }
        res.status(400).json({ ok: false, error: "Acción desconocida." });
    } catch (e) {
        console.warn("huellero:", e.message);
        res.status(502).json({ ok: false, error: "No se pudo consultar el ERP: " + String(e.message).slice(0, 120) });
    }
});

/* Dirección: genera la clave de una sucursal. La clave se ve una sola vez; en la base queda solo su huella digital. */
exports.huelleroClave = onRequest({ region: "southamerica-east1", cors: ORIGENES, maxInstances: 2, timeoutSeconds: 30, memory: "256MiB" }, async (req, res) => {
    if (req.method !== "POST") { res.status(405).json({ error: "Solo POST." }); return; }
    const m = /^Bearer (.+)$/.exec(String(req.headers.authorization || ""));
    if (!m) { res.status(401).json({ error: "Falta la sesión." }); return; }
    try {
        const t = await admin.auth().verifyIdToken(m[1]);
        if (!(Number(t.vence) > Date.now())) { res.status(401).json({ error: "La sesión venció." }); return; }
        const permisos = (Array.isArray(t.tableros) ? t.tableros : []).concat(Array.isArray(t.tableros_py) ? t.tableros_py : []);
        if (permisos.indexOf("direccion") < 0) { res.status(403).json({ error: "Solo Dirección." }); return; }
        const suc = String((req.body && req.body.key_sucursal) || "");
        if (!L.KEY.test(suc)) { res.status(400).json({ error: "Sucursal no válida." }); return; }
        const ref = db().collection("hu_equipo").doc(suc), s = await ref.get();
        if (!s.exists) { res.status(404).json({ error: "Primero activá el huellero de esa sucursal." }); return; }
        const clave = L.claveNueva();
        await ref.set({ clave_sha256: L.sha(clave), clave_fecha: new Date().toISOString(), activo: true }, { merge: true });
        res.json({ ok: true, clave });
    } catch (e) { res.status(401).json({ error: "Sesión no válida." }); }
});
