/* =====================================================================================================
   CRM · Contactos (ficha única) y Embudo de ventas. Bolivia y Paraguay, el mismo código; cada país con lo suyo.
   - Clientes: los del ERP de cada país. El servidor arma un índice liviano ((py_)crm_indice, solo servidor) y el navegador
     recibe de a 20: nunca baja la lista completa. Bolivia se une con Calistenia por key_calistenia.
   - Ficha: Bolivia, sistema de Calistenia (MCP, la conexión de Automatizaciones); Paraguay, ventas del ERP ya guardadas.
   - Embudo: ads_lead + ref_inscripcion (ManyChat, formulario web y referidos). No mueve ni copia esos datos: guarda la etapa,
     el responsable y la próxima acción en (py_)crm_prospecto y le avisa el cambio al módulo de origen.
   - «Ganado» solo con una compra real del sistema. No escribe en el ERP. No envía mensajes a nadie.
   Quién ve qué: Dirección, Administración y Jefe de ATC, todo; cada ATC, sus clientes, sus interesados y los que nadie tomó;
   Marketing, solo los leads de anuncios (los mismos que ya ve en Publicidad). El navegador no lee estas colecciones.
   ===================================================================================================== */
"use strict";
const admin = require("firebase-admin");
const { onRequest } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
if (!admin.apps.length) admin.initializeApp();
const L = require("./crm-logica"), NIV = require("./crm-niveles");

const REGION = "southamerica-east1";
const ORIGENES = ["https://calisteniabolivia-srl.github.io"].concat(process.env.ORIGEN_EXTRA ? [process.env.ORIGEN_EXTRA] : []);
const PAISES = {
    bolivia: { pre: "", empresa: "d4118f82-0b0a-44e3-8525-73df48be69db", tz: "America/La_Paz" },
    paraguay: { pre: "py_", empresa: "3433c7d4-a626-44de-b825-f924334e679c", tz: "America/Asuncion" }
};
const HORA = 3600000, VIEJO = 24 * HORA, TROZO = 700000, TOPE = 3000;
const mal = (msg, status, extra) => Object.assign(new Error(msg), { status: status || 400, extra });

/* Lo que puede hacer esta persona en el país pedido, según los permisos de su sesión. */
function accesoDe(t, pais, ahora) {
    if (!t || t.cm !== 1 || !(Number(t.vence) > ahora)) return null;
    const bo = t.tableros || [], l = pais === "paraguay" ? (t.tableros_py || []).concat(bo.indexOf("direccion") >= 0 ? ["direccion"] : []) : bo;
    const tiene = (a) => a.some((x) => l.indexOf(x) >= 0);
    const amplio = tiene(["direccion", "administracion", "jefe_atc"]), atc = tiene(["atc", "atencion"]), mkt = tiene(["marketing"]);
    if (!amplio && !atc && !mkt) return null;
    const nc = NIV.de(t, pais, "contactos"), nv = NIV.de(t, pais, "ventas");
    return { nc, nv, uid: t.uid || t.sub, nombre: L.corto(t.nombre, 120) || "Usuario", amplio, atc, contactos: amplio || atc, anuncios: amplio || atc || mkt, referidos: amplio || atc,
        chats: tiene(["marketing", "direccion"]), publicidad: tiene(["marketing", "direccion", "administracion"]), asigna: amplio && nv > 2, mercado: tiene(["direccion", "administracion"]) };
}

/* deps: { db, clientes(pais) → filas del ERP, calistenia(nombre, args) → MCP de Bolivia, ahora() }. */
function crear(deps) {
    const db = deps.db, ahora = deps.ahora || (() => Date.now()), iso = () => new Date(ahora()).toISOString();
    const col = (pais, n) => db.collection(PAISES[pais].pre + n);
    const hoy = (pais) => new Intl.DateTimeFormat("en-CA", { timeZone: PAISES[pais].tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ahora()));
    const docs = (q) => q.get().then((s) => s.docs.map((d) => Object.assign({ _id: d.id }, d.data())));
    const mem = {};

    /* ---------- índice ---------- */
    async function rehacer(pais) {
        const filas = (await deps.clientes(pais)).map(L.filaIndice).filter(Boolean);
        if (!filas.length) throw mal("El ERP no devolvió clientes.", 502);
        const v = String(ahora()), partes = []; let act = [], n = 0;
        filas.forEach((f) => { const s = JSON.stringify(f).length * 1.1; if (n + s > TROZO && act.length) { partes.push(act); act = []; n = 0; } act.push(f); n += s; });
        partes.push(act);
        const C = col(pais, "crm_indice"), antes = await C.doc("actual").get(), va = antes.exists ? antes.data() : null;
        for (let i = 0; i < partes.length; i++) await C.doc(v + "_" + i).set({ filas: JSON.stringify(partes[i]) });
        await C.doc("actual").set({ version: v, partes: partes.length, clientes: filas.length, fecha: iso() });
        if (va && va.version !== v) for (let i = 0; i < va.partes; i++) await C.doc(va.version + "_" + i).delete();
        mem[pais] = { v, fecha: iso(), M: L.mapear(filas, pais) };
        return mem[pais];
    }
    async function indice(pais) {
        const d = await col(pais, "crm_indice").doc("actual").get(), a = d.exists ? d.data() : null;
        const viejo = !a || ahora() - Date.parse(a.fecha) > VIEJO;
        if (viejo) { try { return await rehacer(pais); } catch (e) { if (!a) throw mal("No se pudo leer la lista de clientes del ERP. Probá de nuevo en un momento.", 502); } }
        if (mem[pais] && mem[pais].v === a.version) return mem[pais];
        const p = await Promise.all(Array.from({ length: a.partes }, (x, i) => col(pais, "crm_indice").doc(a.version + "_" + i).get()));
        if (p.some((x) => !x.exists)) return rehacer(pais);
        mem[pais] = { v: a.version, fecha: a.fecha, M: L.mapear([].concat(...p.map((x) => JSON.parse(x.data().filas))), pais) };
        return mem[pais];
    }
    /* Lo que anotó el equipo en la ficha, más la baja que el propio cliente pidió por WhatsApp (guardada por teléfono). */
    const bajaRef = (pais, tel) => { const k = L.telClave(tel, pais); return k ? col(pais, "crm_consentimiento").doc("tel_" + (pais === "paraguay" ? "595" : "591") + k) : null; };
    async function consentimientoDe(pais, id, tel) {
        const rb = bajaRef(pais, tel), [d, b] = await Promise.all([col(pais, "crm_consentimiento").doc(id).get(), rb ? rb.get() : null]), c = d.exists ? d.data() : null;
        if (!b || !b.exists || b.data().whatsapp !== "no") return c;
        return Object.assign({}, c, { whatsapp: "no", nombre: b.data().nombre, fecha: b.data().fecha });
    }
    /* Cartera de una ATC: los clientes que tiene asignados hoy (los mismos de su lista). */
    async function cartera(pais, uid) {
        return new Set((await docs(col(pais, "com_asignacion").where("key_ejecutiva", "==", uid))).filter((x) => Number(x.estado) > 0).map((x) => x._id));
    }
    async function equipo(pais) { const o = {}; (await docs(col(pais, "com_ejecutiva"))).forEach((e) => { o[e._id] = { nombre: L.corto(e.nombre, 120), activa: Number(e.estado == null ? 1 : e.estado) > 0 }; }); return o; }

    /* ---------- compras de un cliente ---------- */
    async function compras(pais, id) {
        if (pais === "bolivia") {
            const r = await deps.calistenia("historial_paquetes_cliente", { key_usuario: id, limite: 50 });
            return ((r && r.filas) || []).map((c) => ({ fecha: L.dia(c.fecha_venta || c.fecha_inicio), inicio: L.dia(c.fecha_inicio), fin: L.dia(c.fecha_fin), paquete: L.corto(c.paquete, 120), sucursal: L.corto(c.sucursal, 80), precio: Number(c.precio) || 0, anulada: !!c.anulada }));
        }
        const out = [];
        if (!mem.ventas || ahora() - mem.ventas.a > 60000) mem.ventas = { a: ahora(), l: await docs(col("paraguay", "ventas")) };   // una sola lectura por minuto
        mem.ventas.l.forEach((m) => Object.keys(m.ventas || {}).forEach((k) => {
            const v = m.ventas[k]; if (!v || v.cl !== id || !v.f) return;
            const p = Object.keys(v.p || {}).filter((x) => v.p[x] > 0), fin = v.dm > 0 ? new Date(Date.parse(v.f + "T12:00:00Z") + v.dm * 86400000).toISOString().slice(0, 10) : "";
            out.push({ fecha: v.f, inicio: v.dm > 0 ? v.f : "", fin, paquete: L.corto(p.join(", ") || "Venta", 120), sucursal: "Multiplaza", precio: Math.round(Number(v.t) || 0), anulada: !!v.anul });
        }));
        return out.sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 50);
    }
    /* Solo membresías cuentan como «venta ganada» (en Paraguay la lista trae también bebidas y alquileres). */
    const deMembresia = (l) => l.filter((c) => c.inicio);

    /* ---------- prospectos ---------- */
    async function prospectos(pais, A, dias) {
        const desde = new Date(ahora() - dias * 86400000).toISOString(), vacio = Promise.resolve([]);
        const [ref, ads, crm] = await Promise.all([
            A.referidos ? docs(col(pais, "ref_inscripcion").where("fecha_on", ">=", desde).orderBy("fecha_on", "desc").limit(TOPE)) : vacio,
            A.anuncios ? docs(col(pais, "ads_lead").where("fecha", ">=", desde).orderBy("fecha", "desc").limit(TOPE)) : vacio,
            docs(col(pais, "crm_prospecto").where("alta", ">=", desde).limit(TOPE * 2))]);
        const c = {}; crm.forEach((x) => { c[x._id] = x; });
        return ref.map((d) => L.deReferido(d._id, d)).concat(ads.map((d) => L.deAnuncio(d._id, d))).map((p) => L.mezclar(p, c[p.id])).filter((p) => ve(A, p));
    }
    /* Una ATC ve lo suyo y lo que todavía nadie tomó (y no está cerrado). */
    function ve(A, p) { if (A.amplio || !A.atc) return A.amplio || p.tipo === "ads"; if (A.publicidad && p.tipo === "ads") return true; return p.responsable === A.uid || (!p.responsable && !L.cerrado(p)); }
    async function uno(pais, A, id) {
        const m = /^(ref|ads)_([\w:.-]{1,120})$/.exec(String(id || "")); if (!m) throw mal("Interesado desconocido.");
        const ref = col(pais, m[1] === "ref" ? "ref_inscripcion" : "ads_lead").doc(m[2]), d = await ref.get();
        if (!d.exists) throw mal("Ese interesado ya no existe.", 404);
        const rc = col(pais, "crm_prospecto").doc(id), c = await rc.get();
        const p = L.mezclar(m[1] === "ref" ? L.deReferido(m[2], d.data()) : L.deAnuncio(m[2], d.data()), c.exists ? c.data() : null);
        if (!ve(A, p) || (m[1] === "ref" && !A.referidos)) throw mal("Ese interesado lo tiene otra persona del equipo.", 403);
        return { p, ref, rc };
    }
    /* Guarda el cambio en el CRM y en el módulo de origen, en una sola operación y sin pisar a otra persona. */
    async function guardar(pais, A, x, cambio, que) {
        const f = iso(), h = { f, por: A.nombre, que: L.corto(que, 300) };
        return db.runTransaction(async (t) => {
            const [oa, ca] = await Promise.all([t.get(x.ref), t.get(x.rc)]);
            const base = x.p.tipo === "ref" ? L.deReferido(x.ref.id, oa.data()) : L.deAnuncio(x.ref.id, oa.data()), hoyP = L.mezclar(base, ca.exists ? ca.data() : null);
            if (hoyP.responsable !== x.p.responsable || hoyP.etapa !== x.p.etapa) throw mal("Otra persona lo cambió recién. Actualizá la lista.", 409);
            const n = { etapa: hoyP.etapa, motivo: hoyP.motivo, responsable: hoyP.responsable, responsable_nombre: hoyP.responsable_nombre, proxima: hoyP.proxima, proxima_fecha: hoyP.proxima_fecha, cliente_id: hoyP.cliente_id || null, venta: hoyP.venta || null };
            Object.assign(n, cambio); n.fecha = f; n.alta = hoyP.fecha; n.historial = (hoyP.historial || []).concat([h]).slice(-60);
            t.set(x.rc, n);
            if (x.p.tipo === "ref") {
                const o = { fecha_seguimiento: f, tomado_por: n.responsable, tomado_nombre: n.responsable_nombre, historial: (oa.data().historial || []).concat([h]).slice(-80) };
                if (n.etapa !== hoyP.etapa || n.responsable !== hoyP.responsable) o.seguimiento = L.haciaReferido(n.etapa === "nuevo" && n.responsable ? "contacto" : n.etapa);
                t.update(x.ref, o);
            } else if (n.etapa !== hoyP.etapa) t.update(x.ref, { estado_crm: L.haciaAnuncio(n.etapa), crm_por: A.uid, crm_fecha: f });
            return L.mezclar(Object.assign(base, { movido: "" }), n);
        });
    }
    /* ¿Compró de verdad? Encuentra al cliente (si hay más de uno posible, no elige) y busca una compra desde el día del contacto. */
    async function confirmarVenta(pais, p, elegido) {
        let I = await indice(pais), u = L.unir(I.M, elegido ? Object.assign({}, p, { cliente_id: elegido }) : p);
        if (elegido && u.por === "clave") { const s = L.unir(I.M, Object.assign({}, p, { cliente_id: null })); if (!(s.candidatos || [s.cliente]).some((c) => c && c.id === elegido)) throw mal("Ese cliente no coincide con el interesado."); }
        if (!u.cliente && !u.candidatos) {   // cliente dado de alta hoy: todavía no está en el índice
            if (pais === "bolivia") {
                for (const q of [p.ci && { ci: p.ci }, p.telefono && { telefono: L.telClave(p.telefono, pais) || p.telefono }, p.correo && { correo: p.correo }].filter(Boolean)) {
                    const r = await deps.calistenia("buscar_cliente", q).catch((e) => { if (e.sinConexion) throw e; return null; }), l = ((r && r.clientes) || (r && r.cliente ? [r.cliente] : [])).filter((x) => x && x.key), c = l[0];
                    if (l.length > 1) { if (elegido && l.some((x) => x.key === elegido)) { u = { cliente: { id: elegido }, por: "elegido" }; break; } return { candidatos: l.slice(0, 5).map((x) => ({ id: x.key, nombre: L.corto(x.nombre, 120), ci: L.corto(x.ci, 20) })) }; }
                    if (c) { u = { cliente: { id: c.key, nombre: L.corto(c.nombre, 120) }, por: "sistema" }; break; }
                }
            } else if (ahora() - Date.parse(I.fecha) > 60000) { I = await rehacer(pais); u = L.unir(I.M, p); }
        }
        if (u.candidatos) return { candidatos: u.candidatos };
        if (!u.cliente) return { venta: null };
        return { cliente: u.cliente, venta: L.ventaDesde(deMembresia(await compras(pais, u.cliente.id)), p.fecha) };
    }

    /* ---------- acciones ---------- */
    const ACC = {
        async buscar(pais, A, b) {
            const I = await indice(pais), solo = A.amplio ? null : await cartera(pais, A.uid), r = L.buscar(I.M, b.q, solo, b.pagina);
            return { total: r.total, filas: r.filas, clientes: solo ? solo.size : I.M.filas.length, propios: !!solo, al: I.fecha };
        },
        async ficha(pais, A, b) {
            const id = String(b.id || ""); if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) throw mal("Cliente desconocido.");
            const as = await col(pais, "com_asignacion").doc(id).get(), asig = as.exists && Number(as.data().estado) > 0 ? as.data() : null;
            if (!A.amplio && !(asig && asig.key_ejecutiva === A.uid)) {
                const mios = await docs(col(pais, "crm_prospecto").where("responsable", "==", A.uid).limit(TOPE));
                if (!mios.some((x) => x.cliente_id === id)) throw mal("Ese cliente no está en tu lista.", 403);
            }
            const I = await indice(pais), c = L.cliente(I.M.id.get(id)); if (!c && !asig) throw mal("No se encontró ese cliente.", 404);
            const cli = c || { id, nombre: L.corto(asig.cliente, 120), ci: "", telefono: L.corto(asig.telefono, 25), correo: L.corto(asig.correo, 120), alta: "" };
            const formas = L.telFormas(cli.telefono, pais), avisos = [];
            const parte = (n, p) => p.catch((e) => { avisos.push(e.sinConexion ? n + ": falta conectar el servidor con Calistenia (Automatizaciones)." : n + ": no respondió, probá de nuevo."); return null; });
            const porTel = (q) => (formas.length ? docs(q.where("telefono", "in", formas).limit(20)) : Promise.resolve([]));
            const juntar = (...ls) => { const o = {}; [].concat(...ls).forEach((x) => { o[x._id] = x; }); return Object.values(o); };
            const [eq, com, vista, ges, fid, refT, refC, ads, chats, cons] = await Promise.all([
                equipo(pais), parte("Compras", compras(pais, id)),
                pais === "bolivia" ? parte("Asistencias", deps.calistenia("ver_cliente", { key_usuario: id }).catch((e) => { if (/No existe un usuario/i.test(e.message)) return { asistencia: {} }; throw e; })) : Promise.resolve(null),
                parte("Gestiones", docs(col(pais, "com_gestion").where("key_cliente", "==", id).limit(200))), A.amplio ? parte("Fidelización", docs(col(pais, "com_fid_contacto").where("key_cliente", "==", id).limit(100))) : Promise.resolve([]),
                parte("Referidos", porTel(col(pais, "ref_inscripcion"))), cli.ci ? parte("Referidos", docs(col(pais, "ref_inscripcion").where("ci", "==", cli.ci).limit(20))) : Promise.resolve([]),
                A.publicidad ? parte("Campañas", porTel(col(pais, "ads_lead"))) : Promise.resolve([]),
                A.chats ? parte("Conversaciones", porTel(db.collection("rs_conversacion").where("pais", "==", pais))) : Promise.resolve(null),
                consentimientoDe(pais, id, cli.telefono)]);
            const nom = (k) => (eq[k] && eq[k].nombre) || null, h = hoy(pais), memb = com ? deMembresia(com).filter((x) => !x.anulada) : [];
            const vig = memb.filter((x) => x.fin >= h).sort((a, z) => z.fin.localeCompare(a.fin))[0], ult = vig || memb.slice().sort((a, z) => z.fin.localeCompare(a.fin))[0] || null;
            const asis = vista && vista.asistencia;
            const pros = juntar(refT || [], refC || []).map((d) => L.deReferido(d._id, d)).concat((ads || []).map((d) => L.deAnuncio(d._id, d)));
            const cr = await Promise.all(pros.map((p) => col(pais, "crm_prospecto").doc(p.id).get()));
            const prosp = pros.map((p, i) => L.mezclar(p, cr[i].exists ? cr[i].data() : null)).filter((p) => ve(A, p));
            const viva = (g) => Number(g.estado == null ? 1 : g.estado) > 0;
            const gest = (ges || []).filter(viva).map((g) => ({ fecha: g.fecha_on, quien: nom(g.key_ejecutiva), canal: g.canal, resultado: g.resultado, nota: g.nota || null, seguir: g.proximo_seguimiento || null }))
                .concat((fid || []).filter(viva).map((g) => ({ fecha: g.fecha_on, quien: g.registrado_por || null, canal: g.canal, resultado: g.resultado, nota: g.nota || null, seguir: null })))
                .sort((a, z) => String(z.fecha).localeCompare(String(a.fecha)));
            const tareas = gest.filter((g) => g.seguir && L.dia(g.seguir) >= h).map((g) => ({ fecha: L.dia(g.seguir), que: "Volver a contactar", quien: g.quien })).concat(prosp.filter((p) => p.proxima_fecha).map((p) => ({ fecha: p.proxima_fecha, que: p.proxima || "Seguir al interesado", quien: p.responsable_nombre }))).sort((a, z) => a.fecha.localeCompare(z.fecha));
            const u = c ? L.duplicados({ ci: sub(I.M.ci, L.ciClave(c.ci)), tel: sub(I.M.tel, L.telClave(c.telefono, pais)), correo: sub(I.M.correo, L.correoClave(c.correo)) }, {}) : [];
            return { cliente: cli, sucursal: (ult && ult.sucursal) || (asig && asig.sucursal) || null, responsable: asig ? nom(asig.key_ejecutiva) : null,
                plan: ult ? { paquete: ult.paquete, inicio: ult.inicio, fin: ult.fin, vigente: ult.fin >= h } : null, compras: com ? com.slice(0, 20) : null,
                asistencia: pais === "paraguay" ? { sin_datos: true } : asis ? { ultima: asis.ultima_asistencia || null, dias30: asis.asistencias_30_dias, sucursal: asis.sucursal_ultima_asistencia || null } : null,
                gestiones: gest.slice(0, 40), tareas, conversaciones: chats === null && !A.chats ? null : (chats || []).map((x) => ({ canal: x.canal || x.plataforma || null, texto: L.corto(x.ultimo_texto, 160), fecha: x.fecha_ultimo || null, estado: x.estado_atencion || null })),
                prospectos: prosp, opera: A.nc > 1, consentimiento: cons, parecidos: A.amplio ? [].concat(...u.map((g) => g.clientes)).filter((x, i, l) => x.id !== id && l.findIndex((y) => y.id === x.id) === i) : [], avisos: [...new Set(avisos)] };
        },
        async consentir(pais, A, b) {
            const id = String(b.id || ""), v = {}; await ACC.permitido(pais, A, id);
            ["whatsapp", "correo", "llamada"].forEach((k) => { if (b[k] === "si" || b[k] === "no") v[k] = b[k]; else if (b[k] != null && b[k] !== "") throw mal("Valor no válido."); });
            const r = col(pais, "crm_consentimiento").doc(id), f = iso();
            await db.runTransaction(async (t) => { const d = await t.get(r), a = d.exists ? d.data() : {}; t.set(r, { whatsapp: v.whatsapp || null, correo: v.correo || null, llamada: v.llamada || null, nota: L.corto(b.nota, 300) || null, por: A.uid, nombre: A.nombre, fecha: f, historial: (a.historial || []).concat([Object.assign({ f, por: A.nombre }, v)]).slice(-40) }); });
            /* Si ahora dice otra cosa, la baja que había pedido por WhatsApp deja de valer. */
            const c = (await indice(pais)).M.id.get(id), rb = v.whatsapp === "no" || !c ? null : bajaRef(pais, c[3]);
            if (rb && (await rb.get()).exists) await rb.set({ whatsapp: v.whatsapp || null, nombre: A.nombre, por: A.uid, fecha: f });
            return { ok: true };
        },
        async duplicados(pais, A, b) {
            if (!A.amplio) throw mal("Los posibles duplicados los revisan Dirección, Administración y Jefe de ATC.", 403);
            const I = await indice(pais), dec = {}; (await docs(col(pais, "crm_duplicado"))).forEach((x) => { dec[x._id] = x.decision; });
            const l = L.duplicados(I.M, dec), p = Math.max(0, Number(b.pagina) || 0);
            return { total: l.length, filas: l.slice(p * 20, p * 20 + 20) };
        },
        async decidir(pais, A, b) {
            if (!A.amplio) throw mal("Los posibles duplicados los revisan Dirección, Administración y Jefe de ATC.", 403);
            if (["misma", "distintas"].indexOf(b.decision) < 0) throw mal("Decisión no válida.");
            const I = await indice(pais), g = L.duplicados(I.M, {}).filter((x) => x.id === b.id)[0]; if (!g) throw mal("Ese grupo ya no existe.", 404);
            await col(pais, "crm_duplicado").doc(g.id).set({ decision: b.decision, ids: g.clientes.map((c) => c.id), por: A.uid, nombre: A.nombre, fecha: iso() });
            return { ok: true };
        },
        async embudo(pais, A, b) {
            const dias = [30, 60, 90, 180].indexOf(Number(b.dias)) >= 0 ? Number(b.dias) : 90, h = hoy(pais), por = 30, q = L.llano(b.q), qn = L.dig(q);
            let l = await prospectos(pais, A, dias);
            const total = l.length, origenes = {}; l.forEach((p) => { origenes[p.origen] = (origenes[p.origen] || 0) + 1; });
            const pendientes = l.filter((p) => !L.cerrado(p));
            const resumen = { libres: pendientes.filter((p) => !p.responsable).length, para_hoy: pendientes.filter((p) => p.proxima_fecha && p.proxima_fecha <= h).length, mios: pendientes.filter((p) => p.responsable === A.uid).length };
            if (b.origen) l = l.filter((p) => p.origen === b.origen);
            if (b.quien === "libres") l = l.filter((p) => !p.responsable); else if (b.quien === "mios") l = l.filter((p) => p.responsable === A.uid); else if (b.quien) l = l.filter((p) => p.responsable === b.quien);
            if (q) l = l.filter((p) => L.llano(p.nombre).indexOf(q) >= 0 || (qn.length >= 4 && (L.dig(p.telefono) + " " + L.dig(p.ci)).indexOf(qn) >= 0));
            const etapas = {}, pag = b.paginas || {};
            L.ETAPAS.forEach((e) => { const x = L.ordenar(l.filter((p) => p.etapa === e), h); etapas[e] = { total: x.length, filas: x.slice(0, por * Math.min(20, 1 + (Number(pag[e]) || 0))).map((p) => Object.assign({}, p, { historial: (p.historial || []).slice(-8) })) }; });
            const out = { total, etapas, resumen, origenes, hoy: h, opera: A.nv > 1, asigna: A.asigna, solo_anuncios: !A.referidos, uid: A.uid };
            if (A.asigna) { const eq = await equipo(pais); out.equipo = Object.keys(eq).filter((k) => eq[k].activa).map((k) => ({ key: k, nombre: eq[k].nombre })).sort((a, z) => a.nombre.localeCompare(z.nombre)); }
            return out;
        },
        async aviso(pais, A) {
            if (!A.referidos) return { libres: 0, para_hoy: 0 };
            const r = await ACC.embudo(pais, A, { dias: 30 }); return { libres: r.resumen.libres, para_hoy: r.resumen.para_hoy };
        },
        async tomar(pais, A, b) {
            if (!A.referidos) throw mal("Los interesados los toma el equipo de ATC.", 403);
            const x = await uno(pais, A, b.id);
            if (x.p.responsable && x.p.responsable !== A.uid) throw mal("Ya lo tomó " + (x.p.responsable_nombre || "otra persona") + ".", 409);
            return { prospecto: await guardar(pais, A, x, { responsable: A.uid, responsable_nombre: A.nombre }, "Lo tomó") };
        },
        async asignar(pais, A, b) {
            if (!A.asigna) throw mal("Solo Dirección, Administración o Jefe de ATC asignan.", 403);
            const eq = await equipo(pais), k = b.responsable ? String(b.responsable) : null; if (k && !(eq[k] && eq[k].activa)) throw mal("Esa persona no está en el equipo de ATC.");
            const x = await uno(pais, A, b.id);
            return { prospecto: await guardar(pais, A, x, { responsable: k, responsable_nombre: k ? eq[k].nombre : null }, k ? "Asignado a " + eq[k].nombre : "Quedó sin responsable") };
        },
        async mover(pais, A, b) {
            const x = await uno(pais, A, b.id), e = String(b.etapa || x.p.etapa), nota = L.corto(b.nota, 300), c = {};
            if (L.ETAPAS.indexOf(e) < 0) throw mal("Etapa desconocida.");
            if (x.p.etapa === "ganado" && e !== "ganado") throw mal("Ya tiene una venta confirmada en el sistema.", 409);
            if (!A.amplio && A.atc && x.p.responsable !== A.uid) throw mal("Primero tomalo.", 409);
            if (b.proxima_fecha && !/^\d{4}-\d{2}-\d{2}$/.test(b.proxima_fecha)) throw mal("Fecha no válida.");
            c.etapa = e; c.motivo = null; c.proxima = L.corto(b.proxima, 160) || null; c.proxima_fecha = b.proxima_fecha || null;
            let que = { nuevo: "Volvió a Nuevo", contacto: "Primer contacto", recontacto: "Recontacto", ganado: "Venta confirmada", perdido: "Perdido" }[e];
            if (e === "perdido") { if (L.MOTIVOS.indexOf(b.motivo) < 0) throw mal("Elegí el motivo de la pérdida."); c.motivo = b.motivo; que += ": " + b.motivo.replace(/_/g, " "); }
            if (e === "ganado") {
                if (x.p.venta) throw mal("Esa venta ya está confirmada.", 409);
                const v = await confirmarVenta(pais, x.p, b.cliente_id);
                if (v.candidatos) throw mal("Hay más de un cliente con ese dato. Elegí cuál es.", 409, { candidatos: v.candidatos });
                if (!v.venta) throw mal(v.cliente ? "Está registrado como cliente, pero no tiene una compra desde que preguntó." : "Todavía no hay una compra a su nombre en el sistema (buscado por CI, teléfono y correo).", 409);
                c.venta = v.venta; c.cliente_id = v.cliente.id; que += " · " + v.venta.paquete;
            }
            return { prospecto: await guardar(pais, A, x, c, que + (nota ? ". " + nota : "")) };
        },
        async permitido(pais, A, id) {
            if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) throw mal("Cliente desconocido.");
            const as = await col(pais, "com_asignacion").doc(id).get(), mia = as.exists && Number(as.data().estado) > 0 && as.data().key_ejecutiva === A.uid;
            if (!A.amplio && !mia) throw mal("Ese cliente no está en tu lista.", 403);
            if (!mia && !(await indice(pais)).M.id.has(id)) throw mal("No se encontró ese cliente.", 404);
        }
    };
    const sub = (m, k) => { const r = new Map(); if (k && m.has(k)) r.set(k, m.get(k)); return r; };
    const CONTACTOS = ["buscar", "ficha", "consentir", "duplicados", "decidir"], EMBUDO = ["embudo", "aviso", "tomar", "asignar", "mover"];
    /* Estudio de mercado interno: solo cantidades, sin datos de personas. */
    const MER = require("./crm-mercado").crear({ clientes: deps.clientes, calistenia: deps.calistenia, ahora, hoy, col });
    let trayendo = {};
    async function mercado(pais, b) {
        if (b.accion === "mercado_traer") {   // con la página abierta, sigue bajando la historia que falte (de a un pedido por país)
            if (!trayendo[pais]) trayendo[pais] = MER.vuelta(pais, ahora() + 60000).finally(() => { delete trayendo[pais]; });
            const r = await trayendo[pais]; return { faltan: r.faltan, meses: r.meses, error: r.error || null };
        }
        if (b.mes) { if (!/^\d{4}-\d{2}$/.test(String(b.mes))) throw mal("Mes desconocido."); return MER.planes(pais, b.mes); }
        return MER.leer(pais);
    }
    async function atender(b, token) {
        const pais = b.pais === "paraguay" ? "paraguay" : "bolivia", A = accesoDe(token, pais, ahora()), a = String(b.accion || "");
        if (!A) throw mal("Tu usuario no tiene permiso para el CRM en este país.", 403);
        if (a === "mercado" || a === "mercado_traer") { if (!A.mercado) throw mal("Tu rol no ve el estudio de mercado interno.", 403); return mercado(pais, b); }
        if (CONTACTOS.indexOf(a) >= 0) { if (!A.contactos) throw mal("Tu rol no ve la ficha de los clientes.", 403); }
        else if (EMBUDO.indexOf(a) < 0) throw mal("Acción desconocida.");
        /* Nivel de su rol (Roles): Lectura mira, Operar trabaja, Total también asigna y revisa repetidos. */
        const pide = { consentir: ["nc", 2], decidir: ["nc", 3], tomar: ["nv", 2], mover: ["nv", 2], asignar: ["nv", 3] }[a];
        if (pide && A[pide[0]] < pide[1]) throw mal(A[pide[0]] < 2 ? "Tu rol puede mirar esta sección, pero no cambiar nada." : "Ese cambio lo hace quien tiene el nivel Total.", 403);
        return ACC[a](pais, A, b);
    }
    /* Cada 6 horas: índice al día y ventas de los interesados abiertos que ya compraron (Ganado solo, sin que nadie lo marque). */
    async function vuelta(pais, tope) {
        const I = await rehacer(pais), S = { uid: "sistema", nombre: "Sistema", amplio: true, atc: false, referidos: true, anuncios: true };
        let revisados = 0, ganados = 0; const E = col(pais, "crm_estado").doc("vuelta"), ant = await E.get();
        const l = (await prospectos(pais, S, 60)).filter((x) => !L.cerrado(x)).map((p) => [p, L.unir(I.M, p)]).filter((x) => x[1].cliente).sort((a, b) => a[0].id.localeCompare(b[0].id));
        const d = ant.exists ? l.findIndex((x) => x[0].id > String(ant.data().ultimo || "")) : 0; let ultimo = null;   // sigue donde quedó: con muchos interesados, todos tienen su turno
        for (const [p, u] of l.slice(Math.max(0, d)).concat(l.slice(0, Math.max(0, d)))) {
            if (revisados >= (tope || 150)) break;
            ultimo = p.id;
            revisados++;
            try {
                const v = L.ventaDesde(deMembresia(await compras(pais, u.cliente.id)), p.fecha); if (!v) continue;
                const x = await uno(pais, S, p.id); await guardar(pais, S, x, { etapa: "ganado", motivo: null, venta: v, cliente_id: u.cliente.id }, "Venta encontrada en el sistema · " + v.paquete); ganados++;
            } catch (e) { if (e.sinConexion) break; console.warn("crm vuelta", pais, e.message); }
        }
        await E.set({ fecha: iso(), clientes: I.M.filas.length, revisados, ganados, ultimo });
        return { clientes: I.M.filas.length, revisados, ganados };
    }
    return { atender, vuelta, rehacer, mercado: MER.vuelta, filas: async (pais) => (await indice(pais)).M.filas };
}

async function clientesERP(pais) {
    const S = require("./snacks-sync")._internos, erp = await S.conectarERP();
    try {
        const r = await erp.pedir({ version: "1.0", service: "crm", component: "cliente", type: "getAll", key_empresa: PAISES[pais].empresa, key_usuario: "" }, 60000);
        if (!r || r.estado !== "exito") throw new Error("El ERP no respondió la lista de clientes.");
        return S.valores(r.data);
    } finally { erp.cerrar(); }
}
let _m = null, _mcp = null;
function motor() { return _m || (_m = crear({ db: admin.firestore(), clientes: clientesERP, calistenia: (n, a) => (_mcp || (_mcp = require("./auto")._internos.clienteMcp())).llamar(n, a) })); }
const uso = new Map();
function frenado(uid) { const u = uso.get(uid), a = Date.now(); if (!u || a - u.d > 60000) { uso.set(uid, { n: 1, d: a }); return false; } return ++u.n > 60; }

exports.crm = onRequest({ region: REGION, cors: ORIGENES, maxInstances: 5, timeoutSeconds: 120, memory: "512MiB" }, async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (req.method !== "POST") return res.status(405).json({ error: "Usá POST." });
    const m = /^Bearer\s+(.+)$/.exec(String(req.get("authorization") || "")); let t = null;
    try { t = m && await admin.auth().verifyIdToken(m[1]); } catch (e) {}
    if (!t) return res.status(401).json({ error: "Tu sesión venció. Volvé a entrar al centro de mando." });
    if (frenado(t.uid)) return res.status(429).json({ error: "Demasiados pedidos seguidos. Esperá un minuto." });
    try { res.json(await motor().atender(req.body && typeof req.body === "object" ? req.body : {}, t)); }
    catch (e) {
        if (e.sinConexion) return res.status(409).json({ error: "Falta conectar el servidor con Calistenia (Automatizaciones → Conectar con Calistenia)." });
        if (!e.status) console.error("crm", e);
        res.status(e.status || 500).json(Object.assign({ error: e.status ? e.message : "No se pudo completar. Probá de nuevo." }, e.extra || {}));
    }
});
exports.crmVuelta = onSchedule({ schedule: "20 5,11,17,23 * * *", timeZone: "America/La_Paz", region: REGION, timeoutSeconds: 540, memory: "512MiB", retryCount: 0, maxInstances: 1 }, async () => {
    const t0 = Date.now();
    for (const p of Object.keys(PAISES)) { try { console.log("crm", p, JSON.stringify(await motor().vuelta(p))); } catch (e) { console.error("crm", p, e.message); } }
    for (const p of ["paraguay", "bolivia"]) { try { console.log("mercado interno", p, JSON.stringify(await motor().mercado(p, t0 + 420000))); } catch (e) { console.error("mercado interno", p, e.message); } }
});
exports._internos = { crear, accesoDe, motor };
