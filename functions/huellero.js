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
const ORIGENES = [/\.github\.io$/, /^https:\/\/calistenia/, "https://centro-de-comando-a57cf.web.app", "http://localhost:5000"];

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

/* Datos de una persona en el ERP de Calistenia (MCP): nombre, días, paquete, cargo y foto. Cargo/foto = null si no llegaron dentro de «tope». */
async function fichaERP(v, mcp, key, tope) {
    const [ficha, cargo, foto] = await Promise.all([
        L.conTope(mcp.llamar("ver_cliente", { key_usuario: key }), 8000, null),
        L.conTope(Promise.resolve(v.rolesERP(key)).then((x) => (x == null ? null : x)), tope, null),
        L.conTope(Promise.resolve(v.fotoDe(key)).then((x) => x || null), tope, null)]);
    if (!ficha) return null;   // el ERP no respondió
    const cli = ficha.cliente || {}, n = v.partirNombre(cli.nombre || ""), d = v.diasRestantes(ficha);
    return { nombre: n.nombre, apellido: n.apellido, dias: d.dias, paquete: d.paquete, cargo, foto };
}
const FICHAS = () => db().collection("hu_ficha");

/* Registra la entrada como asistencia en el ERP (igual que el molinete): preparar_registro_asistencia + confirmar_operacion.
   El ERP exige paquete vigente y no repite a la misma persona en la misma hora, así que reintentar no duplica.
   Es la regla del negocio (pedido de Dirección 16/12/2026): toda huella reconocida en una sucursal sin molinete cuenta como asistencia. */
const ERP_TOPE_MS = 35000;   // el ERP a veces tarda: con 15 s se perdían entradas (18/12/2026); con 25 s seguían cortándose (21/12/2026)
const fallaErp = (motivo) => L.erpYaEstaba(motivo) ? { erp_estado: "ok", erp_detalle: L.limpiarTexto("Ya estaba en el ERP: " + motivo, 200) }
    : { erp_estado: L.erpTransitorio(motivo) ? "error" : "rechazado", erp_detalle: L.limpiarTexto(String(motivo), 200) };
async function asistenciaErp(mcp, suc, key) {
    try {
        /* El rechazo del ERP se guarda con su motivo (antes todo error salía como «timeout» y escondía la causa real). */
        const motivo = (e) => ({ error: String((e && e.message) || e || "sin respuesta") });
        const p = L.leerPreparar(await L.conTope(mcp.llamar("preparar_registro_asistencia", { key_usuario: key, key_sucursal: suc }).catch(motivo), ERP_TOPE_MS, { error: "timeout preparar" }));
        if (!p.ok) return fallaErp(p.motivo);
        const c = L.leerConfirmar(await L.conTope(mcp.llamar("confirmar_operacion", { confirmacion: p.confirmacion }).catch(motivo), ERP_TOPE_MS, { error: "timeout confirmar" }));
        if (!c.ok) return fallaErp(c.motivo);
        return { erp_estado: "ok", erp_detalle: c.detalle };
    } catch (e) {
        return fallaErp(e.message);
    }
}
/* Si se cortó por tiempo, se le pregunta al ERP si la asistencia ya quedó (pasa: el ERP la registra aunque responda tarde, o la cargó el molinete
   o recepción en esa hora). Si está, cuenta como registrada; si no se puede saber, queda en error y se reintenta como antes. */
async function verificarErp(mcp, suc, key, fecha) {
    try {
        const e = await db().collection("hu_equipo").doc(suc).get(), nombre = e.exists ? e.data().nombre : "";
        const dia = L.diaLocal(Date.parse(fecha));
        const r = await L.conTope(mcp.llamar("asistencias_cliente", { key_usuario: key, desde: dia, hasta: dia }), 15000, null);
        return L.asistenciaEnHora(r, nombre, fecha);
    } catch (err) { return false; }
}
/* Intenta y deja el resultado en hu_asistencia/<id> (erp_estado, erp_detalle, erp_intentos). */
async function intentarErp(mcp, suc, key, id) {
    const ref = db().collection("hu_asistencia").doc(id);
    await ref.update({ erp_estado: "pendiente", erp_t: Date.now(), erp_intentos: admin.firestore.FieldValue.increment(1) });
    let r = await asistenciaErp(mcp, suc, key);
    if (r.erp_estado === "error" && /timeout/i.test(String(r.erp_detalle || ""))) {
        const doc = await ref.get(), fecha = doc.exists ? doc.data().fecha : "";
        if (await verificarErp(mcp, suc, key, fecha)) r = { erp_estado: "ok", erp_detalle: L.limpiarTexto("Ya estaba en el ERP (verificado después de " + r.erp_detalle + ")", 200) };
    }
    await ref.update(Object.assign(r, { erp_t: Date.now() }));
    if (r.erp_estado !== "ok") console.warn("huellero erp:", suc, r.erp_estado, r.erp_detalle);
    return r.erp_estado;
}
/* v1.11: código (Pin) del lector → cliente. Se guarda en hu_pin/<sucursal> y se vuelve a traer del ERP cada 6 horas, o antes si llega un
   código que no está (como mucho una vez por minuto, para no cargar al ERP si alguien insiste con un código sin cliente). */
const PIN_VIGENCIA_MS = 6 * 3600000;
async function clientePorPin(mcp, suc, pin) {
    const ref = db().collection("hu_pin").doc(suc), d = await ref.get(), x = d.exists ? d.data() : {}, edad = Date.now() - (Number(x.t) || 0);
    const guardado = (x.mapa || {})[pin] || null;
    if (guardado && edad < PIN_VIGENCIA_MS) return guardado;
    if (edad < 60000) return guardado;
    const disp = L.dispositivoLector(await L.conTope(mcp.llamar("listar_molinetes", { key_sucursal: suc }), 15000, null));
    if (!disp) return guardado;
    const filas = await L.conTope(mcp.todas("usuarios_en_molinete", { key_dispositivo: disp }, 3000), 30000, null);
    if (!filas) return guardado;
    const mapa = L.mapaPines(filas);
    await ref.set({ t: Date.now(), key_dispositivo: disp, mapa });
    return mapa[pin] || null;
}
const paraTv = (f) => ({ nombre: f.nombre || "", apellido: f.apellido || "", dias: f.dias == null ? null : f.dias, paquete: f.paquete || "", personal: !!f.personal, cargo: f.cargo || "", foto: f.foto || "", sinDatos: !!f.sinDatos });

exports.huelleroIngesta = onRequest({ region: "southamerica-east1", maxInstances: 3, timeoutSeconds: 120, memory: "256MiB", cors: ORIGENES }, async (req, res) => {
    /* Con sesión del centro de mando (tablero) = pedido de Dirección/Administración: quitar huella. La PC no manda sesión. */
    if (req.get("authorization")) { await comandoHandler(req, res); return; }
    if (req.method !== "POST") { res.status(405).json({ ok: false }); return; }
    const suc = String(req.get("x-huellero-sucursal") || ""), clave = String(req.get("x-huellero-clave") || "");
    if (!L.KEY.test(suc) || !clave) { res.status(401).json({ ok: false, error: "Falta la clave." }); return; }
    const ref = db().collection("hu_equipo").doc(suc), s = await ref.get();
    if (!s.exists || s.data().activo === false || !L.iguales(L.sha(clave), String(s.data().clave_sha256 || ""))) { res.status(401).json({ ok: false, error: "Clave no válida." }); return; }
    const c = req.body && typeof req.body === "object" ? req.body : {}, ahora = Date.now();
    try {
        if (c.accion === "latido") {
            await ref.set({ visto: admin.firestore.FieldValue.serverTimestamp(), version: String(c.version || "").slice(0, 20), registradas: Math.max(0, Number(c.registradas) || 0), lector: c.lector === true, personas: L.personasValidas(c.personas) }, { merge: true });
            /* Trae de antemano los datos del ERP de quienes tienen huella en esta computadora (las más viejas, hasta 4 por latido: con 12 a la vez se cargaba al ERP). */
            const keys = L.keysValidas(c.keys); let refrescadas = 0;
            if (keys.length) {
                const snaps = await db().getAll(...keys.map((k) => FICHAS().doc(k))), fichas = {};
                snaps.forEach((s) => { fichas[s.id] = s.exists ? s.data() : null; });
                const { v, mcp } = internos();
                await L.conTope(Promise.all(L.aRefrescar(keys, fichas, ahora, 4).map(async (k) => {
                    const fr = await fichaERP(v, mcp, k, 6000).catch(() => null);
                    if (fr) { await FICHAS().doc(k).set(Object.assign(L.combinar(fr, fichas[k]), { t: Date.now(), dia: L.diaLocal(Date.now()) })); refrescadas++; }
                })), 45000, null);
            }
            /* Órdenes pendientes para esta computadora (p. ej. quitar una huella). La computadora avisa cuando las hizo. */
            const pend = await db().collection("hu_comando").where("key_sucursal", "==", suc).where("estado", "==", "pendiente").limit(10).get();
            const comandos = pend.docs.map((d) => ({ id: d.id, accion: d.data().accion, key_usuario: d.data().key_usuario }));
            /* Asistencias que no llegaron al ERP por un error de red: se reintentan (pocas, recientes y en la misma hora). */
            let erpReintentos = 0;
            /* Un reintento puede tardar ~90 s (preparar + confirmar + verificar): solo si al latido le sobra tiempo (la función corta a los 120 s). */
            if (s.data().asistencia_erp !== false && Date.now() - ahora < 25000) {
                const fallidas = await db().collection("hu_asistencia").where("key_sucursal", "==", suc).where("erp_estado", "in", ["error", "pendiente"]).limit(10).get();
                const listas = fallidas.docs.filter((d) => L.puedeReintentar(d.data(), d.id, Date.now())).slice(0, 1);   // una por latido: cada una puede tardar ~90 s
                if (listas.length) {
                    const { mcp } = internos();
                    for (const d of listas) { await intentarErp(mcp, suc, d.data().key_usuario, d.id).catch(() => null); erpReintentos++; }
                }
            }
            res.json({ ok: true, refrescadas, comandos, erpReintentos }); return;
        }
        if (c.accion === "comando_hecho") {
            const id = String(c.id || "");
            if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) { res.status(400).json({ ok: false, error: "Orden no válida." }); return; }
            const cr = db().collection("hu_comando").doc(id), cs = await cr.get();
            if (!cs.exists || cs.data().key_sucursal !== suc) { res.status(404).json({ ok: false, error: "Orden no encontrada." }); return; }
            await cr.update({ estado: c.ok === true ? "hecho" : "error", resultado: L.limpiarTexto(c.resultado, 200), hecha: admin.firestore.FieldValue.serverTimestamp() });
            res.json({ ok: true }); return;
        }
        if (c.accion === "buscar") {
            const q = {}; const ci = String(c.ci || "").trim(), tel = String(c.telefono || "").trim(), mail = String(c.correo || "").trim();
            if (ci) q.ci = ci.slice(0, 20); else if (tel) q.telefono = tel.slice(0, 20); else if (mail) q.correo = mail.slice(0, 120); else { res.status(400).json({ ok: false, error: "Escribí CI, teléfono o correo." }); return; }
            const { mcp } = internos();
            const l = datosClientes(await mcp.llamar("buscar_cliente", q));
            res.json({ ok: true, cliente: l[0] || null, clientes: l }); return;
        }
        /* v1.11: entrada con el código del servidor ZKTeco. La asistencia ya la registra el servidor ZKTeco (como un molinete): acá solo la tele. */
        let porPin = false;
        if (c.accion === "entrada" && !c.key_usuario && L.pinValido(c.pin)) {
            const cli = await clientePorPin(internos().mcp, suc, String(c.pin).trim());
            if (!cli) { res.status(404).json({ ok: false, error: "Ese código no tiene cliente en el lector." }); return; }
            c.key_usuario = cli.k; if (!c.nombre) c.nombre = cli.n; porPin = true;
        }
        if (c.accion === "entrada") {
            const o = L.validarEntrada(c, ahora);
            if (o.errores.length) { res.status(400).json({ ok: false, error: "Datos inválidos: " + o.errores.join(", ") }); return; }
            const { v, mcp } = internos();
            const tv = db().collection("tv_acceso").doc(suc), enVivo = L.enVivo(o.t, ahora);
            const marca = new Date(o.t).toISOString() + "|" + o.key_usuario;
            const base = { marca, key_sucursal: suc, fecha: new Date(o.t).toISOString(), sentido: "entrada", puerta: "huellero", key_usuario: o.key_usuario };
            const recibido = admin.firestore.FieldValue.serverTimestamp(), id = L.idAsistencia(suc, o.key_usuario, o.t);
            const [fs, ya] = await Promise.all([FICHAS().doc(o.key_usuario).get(), db().collection("hu_asistencia").doc(id).get()]);
            const previo = fs.exists ? fs.data() : null;
            /* 1) EN VIVO: si los datos del ERP ya estaban traídos (latido), la tele muestra TODO al instante (nombre, días, foto, cargo).
                  Si no, muestra el nombre que guardó la computadora al registrar la huella (salió del ERP) con «· · ·» en los días. */
            let mostrado = null;
            if (enVivo && L.fichaVigente(previo, ahora)) { mostrado = paraTv(previo); await tv.set(Object.assign({}, base, mostrado, { pendiente: false, recibido })); }
            else if (enVivo && o.nombre) { const n0 = v.partirNombre(o.nombre);
                await tv.set(Object.assign({}, base, { nombre: n0.nombre, apellido: n0.apellido, dias: null, paquete: "", personal: false, cargo: "", foto: "", pendiente: true, recibido })); }
            /* 2) Se confirma con el ERP. Si ya se mostró todo, se puede esperar más a la foto/cargo (la tele no está esperando). */
            const fr = await fichaERP(v, mcp, o.key_usuario, mostrado ? 6000 : 2500).catch(() => null);
            const nRes = v.partirNombre(o.nombre || "");
            const datos = fr ? L.combinar(fr, previo) : previo ? paraTv(previo) : { nombre: nRes.nombre, apellido: nRes.apellido, dias: null, paquete: "", personal: false, cargo: "", foto: "", sinDatos: true };
            if (fr) await FICHAS().doc(o.key_usuario).set(Object.assign({}, datos, { t: Date.now(), dia: L.diaLocal(Date.now()) }));
            /* Se muestra en la tele siempre (aunque sea la segunda vez de la hora); la asistencia se cuenta una sola vez por hora.
               Una entrada vieja (quedó en la cola sin internet) solo cuenta la asistencia: no aparece en la tele.
               Si lo mostrado al instante difiere de lo que dice el ERP ahora (ej.: renovó hace un rato), se vuelve a mostrar corregido. */
            if (enVivo && !mostrado) await tv.set(Object.assign({}, base, paraTv(datos), { pendiente: false, recibido }));
            else if (enVivo && fr && L.cambioVisible(mostrado, datos)) await tv.set(Object.assign({}, base, paraTv(datos), { marca: marca + "|erp", pendiente: false, recibido }));
            /* Asistencia: una por persona, sucursal y hora. create() falla si otra pasada la creó recién: así solo una va al ERP. */
            let nueva = false, erp = null;
            const decision = porPin ? "molinete" : L.decisionErp(datos.dias, s.data().asistencia_erp === false, !fr && !previo);
            if (!ya.exists) {
                try {
                    await db().collection("hu_asistencia").doc(id).create({
                        key_sucursal: suc, key_usuario: o.key_usuario, nombre: (datos.nombre + " " + datos.apellido).trim(), dia: L.diaLocal(o.t), fecha: new Date(o.t).toISOString(),
                        dias: datos.dias, paquete: datos.paquete, personal: datos.personal, estado: datos.personal ? "personal" : L.estado(datos.dias), creado: admin.firestore.FieldValue.serverTimestamp(),
                        erp_estado: decision === "si" ? "pendiente" : decision, erp_intentos: 0, erp_t: Date.now()
                    });
                    nueva = true;
                } catch (e) { if (e.code !== 6) throw e; }   // 6 = ALREADY_EXISTS
            }
            /* 3) Se registra en el ERP (después de la tele: la tele no espera esto). */
            if (nueva && decision === "si") erp = await intentarErp(mcp, suc, o.key_usuario, id).catch(() => "error");
            res.json({ ok: true, estado: datos.personal ? "personal" : L.estado(datos.dias), dias: datos.dias, nombre: datos.nombre, repetida: !nueva, alInstante: !!mostrado, erp: erp || (nueva ? decision : null) }); return;
        }
        res.status(400).json({ ok: false, error: "Acción desconocida." });
    } catch (e) {
        console.warn("huellero:", e.message);
        res.status(502).json({ ok: false, error: "No se pudo consultar el ERP: " + String(e.message).slice(0, 120) });
    }
});

/* Dirección o Administración: pide a la computadora de una sucursal que quite la huella de una persona. Queda pendiente hasta el próximo latido. */
const comandoHandler = async (req, res) => {
    if (req.method !== "POST") { res.status(405).json({ error: "Solo POST." }); return; }
    const m = /^Bearer (.+)$/.exec(String(req.headers.authorization || ""));
    if (!m) { res.status(401).json({ error: "Falta la sesión." }); return; }
    try {
        const t = await admin.auth().verifyIdToken(m[1]);
        if (!(Number(t.vence) > Date.now())) { res.status(401).json({ error: "La sesión venció." }); return; }
        const permisos = (Array.isArray(t.tableros) ? t.tableros : []).concat(Array.isArray(t.tableros_py) ? t.tableros_py : []);
        if (permisos.indexOf("direccion") < 0 && permisos.indexOf("administracion") < 0) { res.status(403).json({ error: "Solo Dirección o Administración pueden quitar huellas." }); return; }
        const v = L.validarComando(req.body);
        if (v.errores.length) { res.status(400).json({ error: "Datos inválidos: " + v.errores.join(", ") }); return; }
        const eq = await db().collection("hu_equipo").doc(v.key_sucursal).get();
        if (!eq.exists) { res.status(404).json({ error: "Esa sucursal no tiene huellero activado." }); return; }
        const ref = await db().collection("hu_comando").add({ key_sucursal: v.key_sucursal, accion: v.accion, key_usuario: v.key_usuario, estado: "pendiente", creado: admin.firestore.FieldValue.serverTimestamp(), por: String(t.email || "").slice(0, 120) });
        res.json({ ok: true, id: ref.id });
    } catch (e) { res.status(401).json({ error: "Sesión no válida." }); }
};
exports.huelleroComando = onRequest({ region: "southamerica-east1", cors: ORIGENES, maxInstances: 2, timeoutSeconds: 30, memory: "256MiB" }, comandoHandler);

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
