/* =====================================================================================================
   CRM · Correo masivo por Bird. Bolivia y Paraguay, el mismo código; cada país con sus clientes, campañas y plantillas.
   - Marketing arma, cuenta y prueba. NADA sale a clientes sin que Dirección lo apruebe, viendo a cuántas personas llega.
   - Las direcciones nunca van al navegador: solo cantidades. La lista aprobada queda congelada en (py_)crm_correo_lista.
   - Se envía de a tandas, de 9 a 20, con tope por día (compartido: es el mismo dominio) y clave de repetición: una tanda no sale dos veces.
     Si no se sabe si una tanda salió, queda «para revisar» y no se reintenta.
   - Bajas: las administra Bird y se copian acá (crm_correo_baja, solo la huella de la dirección, valen para los dos países).
   - Con muchos rebotes o quejas la campaña se pausa sola. No escribe en el ERP.
   ===================================================================================================== */
"use strict";
const admin = require("firebase-admin");
const { onRequest } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { defineSecret } = require("firebase-functions/params");
if (!admin.apps.length) admin.initializeApp();
const L = require("./crm-correo-logica"), C = require("./crm-logica"), CRM = require("./crm");

const BIRD_API_KEY = defineSecret("BIRD_API_KEY"), REGION = "southamerica-east1";
const ORIGENES = require("./origenes");
const PAISES = { bolivia: { pre: "", tz: "America/La_Paz" }, paraguay: { pre: "py_", tz: "America/Asuncion" } };
const MIN = 60000, REINTENTO = 150 * MIN;   // Bird recuerda la clave de repetición 3 horas: después no se reintenta
const mal = (m, status, extra) => Object.assign(new Error(m), { status: status || 400, extra });

function accesoDe(t, pais, ahora) {
    if (!t || t.cm !== 1 || !(Number(t.vence) > ahora)) return null;
    const bo = t.tableros || [], dir = bo.indexOf("direccion") >= 0 || (pais === "paraguay" && (t.tableros_py || []).indexOf("direccion") >= 0), l = pais === "paraguay" ? t.tableros_py || [] : bo;
    if (!dir && l.indexOf("marketing") < 0) return null;
    return { uid: t.uid || t.sub, nombre: C.corto(t.nombre, 120) || "Usuario", aprueba: dir };
}

/* deps: { db, filas(pais) → índice del CRM, plan(pais, segmento, hoy) → filas del sistema, bird(metodo, ruta, cuerpo, clave) → {status, datos}, ahora() }. */
function crear(deps) {
    const db = deps.db, ahora = deps.ahora || (() => Date.now()), iso = () => new Date(ahora()).toISOString();
    const col = (pais, n) => db.collection(PAISES[pais].pre + "crm_correo_" + n), comun = (n) => db.collection("crm_correo_" + n);
    const docs = (q) => q.get().then((s) => s.docs.map((d) => Object.assign({ id: d.id }, d.data())));
    const hoy = (tz) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ahora()));
    const idOk = (id) => { if (!/^[A-Za-z0-9_-]{6,40}$/.test(String(id || ""))) throw mal("Campaña desconocida."); return String(id); };
    const nuevoId = () => "c" + ahora().toString(36) + Math.random().toString(36).slice(2, 8);
    async function cfg(pais) {
        const [g, p] = await Promise.all([comun("cfg").doc("general").get(), comun("cfg").doc(pais).get()]);
        return Object.assign({ tope_dia: 50, seguimiento: false }, g.exists ? g.data() : {}, { nombre: "Calistenia Company", usuario: "novedades", responder: "" }, p.exists ? p.data() : {});
    }
    async function excluidos(pais) {
        const cons = db.collection(PAISES[pais].pre + "crm_consentimiento"), [no, si, b] = await Promise.all([docs(cons.where("correo", "==", "no")), docs(cons.where("correo", "==", "si")), docs(comun("baja"))]);
        return { no: new Set(no.map((x) => x.id)), si: new Set(si.map((x) => x.id)), bajas: new Set(b.filter((x) => x.activa !== false).map((x) => x.id)) };
    }
    async function lista(pais, seg) {
        const h = hoy(PAISES[pais].tz), [filas, plan, ex] = await Promise.all([deps.filas(pais), L.CON_PLAN.indexOf(seg.tipo) >= 0 ? deps.plan(pais, seg, h) : [], excluidos(pais)]);
        return L.elegir(Object.assign({ filas, plan, segmento: seg, hoy: h }, ex));
    }
    const mensaje = (c, persona, pais, k, campana) => Object.assign(L.armar(c, persona, pais), { from: { email: k.usuario + "@" + L.DOMINIO, name: k.nombre }, to: [{ email: persona.correo }], category: "marketing", track_opens: !!k.seguimiento, track_clicks: !!k.seguimiento, tags: [{ name: "campana", value: campana }, { name: "pais", value: pais }] }, k.responder ? { reply_to: [k.responder] } : {});
    /* Aparta lugar en el tope del día. Devuelve cuántos entran (0 si no hay lugar para todos). */
    async function apartar(t, n, tope) { const r = comun("dia").doc(hoy(PAISES.bolivia.tz)), d = await t.get(r), van = d.exists ? Number(d.data().n) || 0 : 0; if (van + n > tope) return null; return () => t.set(r, { n: van + n, fecha: iso() }); }
    const publica = (c) => ({ id: c.id, nombre: c.nombre, estado: c.estado, segmento: c.segmento, contenido: c.contenido, por: c.nombre_por, editado: c.editado, total: c.total || null, enviados: c.enviados || 0, revisar: c.revisar || 0, para: c.para || null, aprobada_por: c.aprobada_nombre || null, aviso: c.aviso || null, resultados: c.resultados || null, probada: !!c.probada });
    async function leer(pais, id) { const r = col(pais, "campana").doc(idOk(id)), d = await r.get(); if (!d.exists) throw mal("Esa campaña ya no existe.", 404); return { r, c: Object.assign({ id: d.id }, d.data()) }; }
    const nota = (c, A, que) => (c.historial || []).concat([{ f: iso(), por: A.nombre, que }]).slice(-40);
    async function cambiar(r, de, fn) { return db.runTransaction(async (t) => { const d = await t.get(r), c = d.data(); if (!d.exists || de.indexOf(c.estado) < 0) throw mal("La campaña cambió de estado. Actualizá la lista.", 409); t.update(r, fn(c)); }); }

    const LEE = ["inicio", "contar", "vista"];
    const ACC = {
        async inicio(pais, A) {
            const [cs, ps, k] = await Promise.all([docs(col(pais, "campana").orderBy("editado", "desc").limit(60)), docs(col(pais, "plantilla")), cfg(pais)]);
            const d = await comun("dia").doc(hoy(PAISES.bolivia.tz)).get();
            return { campanas: cs.map(publica), plantillas: ps.map((x) => ({ id: x.id, nombre: x.nombre, contenido: x.contenido })).sort((a, b) => a.nombre.localeCompare(b.nombre)), cfg: k, hoy_van: d.exists ? d.data().n || 0 : 0, aprueba: A.aprueba, dominio: L.DOMINIO };
        },
        async contar(pais, A, b) { const seg = L.segmento(b.segmento), r = await lista(pais, seg); return { cuentas: r.cuentas, sucursales: r.sucursales }; },
        async vista(pais, A, b) {
            const seg = L.segmento(b.segmento), c = L.contenido(b.contenido || {}, seg), k = await cfg(pais);
            const m = L.armar(c, { nombre: "Ana Ejemplo", sucursal: pais === "paraguay" ? "Multiplaza" : "Cristo", plan: "Plan mensual", vence: hoy(PAISES[pais].tz) }, pais);
            return { asunto: m.subject, html: m.html, de: k.nombre + " <" + k.usuario + "@" + L.DOMINIO + ">" };
        },
        /* La imagen del correo queda en Firebase Storage con su enlace: quien arma la campaña solo elige el archivo. */
        async imagen(pais, A, b) { const i = L.imagen(b.datos); return { url: await deps.subir("correo/" + pais + "/" + nuevoId() + "." + i.ext, i.buffer, i.tipo) }; },
        async guardar(pais, A, b) {
            const nombre = C.corto(b.nombre, 80); if (nombre.length < 3) throw mal("Ponele un nombre a la campaña.");
            const segmento = L.segmento(b.segmento), contenido = L.contenido(b.contenido || {}, segmento), base = { nombre, segmento, contenido, por: A.uid, nombre_por: A.nombre, editado: iso(), probada: false };
            /* La prueba vale mientras no cambie lo que dice el correo: guardar sin cambios, o cambiar el nombre o el grupo, no obliga a probar de nuevo. */
            if (b.id) { const { r } = await leer(pais, b.id); let sigue = false; await cambiar(r, ["borrador"], (c) => { const k = c.contenido || {}; sigue = !!c.probada && Object.keys(contenido).every((x) => contenido[x] === (k[x] || "")); return Object.assign({}, base, { probada: sigue, historial: nota(c, A, "Editó") }); }); return { id: r.id, probada: sigue }; }
            const id = nuevoId(); await col(pais, "campana").doc(id).set(Object.assign(base, { estado: "borrador", enviados: 0, revisar: 0, historial: nota({}, A, "Creó") })); return { id, probada: false };
        },
        /* Un correo de prueba a una dirección escrita a mano por la persona. */
        async probar(pais, A, b) {
            const { r, c } = await leer(pais, b.id), a = C.correoClave(b.correo); if (!a) throw mal("Escribí un correo válido para la prueba.");
            const k = await cfg(pais), m = mensaje(c.contenido, { nombre: "Ana Ejemplo", correo: a, sucursal: pais === "paraguay" ? "Multiplaza" : "Cristo", plan: "Plan mensual", vence: hoy(PAISES[pais].tz) }, pais, k, "prueba");
            m.subject = "[PRUEBA] " + m.subject;
            if (!(await db.runTransaction(async (t) => { const x = await apartar(t, 1, k.tope_dia); if (x) x(); return !!x; }))) throw mal("Hoy ya se llegó al tope de " + k.tope_dia + " correos. Probá mañana.", 409);
            const z = await deps.bird("POST", "/v1/email/batches", { messages: [m] }); if (z.status !== 202) throw mal("Bird no aceptó la prueba: " + porque(z), 502);
            await r.update({ probada: true }); return { ok: true };
        },
        async aprobar(pais, A, b) {
            if (!A.aprueba) throw mal("Los envíos a clientes los aprueba Dirección.", 403);
            const { r, c } = await leer(pais, b.id), para = b.para ? Date.parse(b.para) : ahora(); if (c.estado !== "borrador") throw mal("Esa campaña ya fue aprobada.", 409);
            if (!isFinite(para) || para > ahora() + 60 * 864e5) throw mal("La fecha no es válida (hasta 60 días).");
            if (!c.probada) throw mal("Antes de aprobar, mandate una prueba y miralo en tu correo.", 409);
            const x = await lista(pais, c.segmento), n = x.dest.length; if (!n) throw mal("No hay a quién enviarle: ninguna persona del grupo tiene un correo que se pueda usar.", 409);
            if (Number(b.esperado) !== n) throw mal("Ahora llega a " + n + " personas. Revisá el número y confirmá de nuevo.", 409, { llega: n });
            await cambiar(r, ["borrador"], (v) => { if (v.editado !== c.editado) throw mal("Alguien la editó recién. Actualizá la lista.", 409); return { estado: "preparando", aprobada_por: A.uid, aprobada_nombre: A.nombre, aprobada: iso(), total: n, enviados: 0, para: new Date(Math.max(para, ahora())).toISOString(), historial: nota(v, A, "Aprobó el envío a " + n + " personas") }; });
            for (let i = 0, t = 0; i < n; i += L.TANDA, t++) await col(pais, "lista").doc(c.id + "_" + String(t).padStart(5, "0")).set({ c: c.id, estado: "pendiente", dest: x.dest.slice(i, i + L.TANDA).map((p) => ({ id: p.id, nombre: p.nombre, correo: p.correo, vence: p.vence, sucursal: p.sucursal, plan: p.plan })) });
            await cambiar(r, ["preparando"], () => ({ estado: "programada" })); return { ok: true, llega: n };
        },
        async pausar(pais, A, b) { const { r } = await leer(pais, b.id); await cambiar(r, ["programada", "enviando"], (c) => ({ estado: "pausada", aviso: "La pausó " + A.nombre + ".", historial: nota(c, A, "Pausó") })); return { ok: true }; },
        async seguir(pais, A, b) { if (!A.aprueba) throw mal("Solo Dirección reanuda un envío.", 403); const { r } = await leer(pais, b.id); await cambiar(r, ["pausada"], (c) => ({ estado: "programada", aviso: null, sin_freno: true, historial: nota(c, A, "Reanudó") })); return { ok: true }; },
        async cancelar(pais, A, b) {
            const { r, c } = await leer(pais, b.id); if (c.estado !== "borrador" && !A.aprueba) throw mal("Solo Dirección cancela un envío aprobado.", 403);
            await cambiar(r, ["borrador", "programada", "enviando", "pausada", "preparando"], (v) => ({ estado: "cancelada", historial: nota(v, A, "Canceló") }));
            return { ok: true };
        },
        async plantilla(pais, A, b) {
            const nombre = C.corto(b.nombre, 80); if (nombre.length < 3) throw mal("Ponele un nombre a la plantilla.");
            const id = b.id ? idOk(b.id) : nuevoId(); await col(pais, "plantilla").doc(id).set({ nombre, contenido: L.contenido(b.contenido || {}, null), por: A.uid, fecha: iso() }); return { id };
        },
        async quitar_plantilla(pais, A, b) { await col(pais, "plantilla").doc(idOk(b.id)).delete(); return { ok: true }; },
        async ajustes(pais, A, b) {
            if (!A.aprueba) throw mal("Los ajustes los cambia Dirección.", 403);
            const nombre = C.corto(b.nombre, 60).replace(/[<>"\r\n]/g, ""), usuario = String(b.usuario || "").trim().toLowerCase(), responder = b.responder ? C.correoClave(b.responder) : "";
            if (nombre.length < 3) throw mal("Falta el nombre de quien envía."); if (!/^[a-z0-9][a-z0-9._-]{1,30}$/.test(usuario)) throw mal("La dirección de envío no es válida."); if (b.responder && !responder) throw mal("El correo para respuestas no es válido.");
            await comun("cfg").doc(pais).set({ nombre, usuario, responder, avisos: !!b.avisos, por: A.uid, fecha: iso() });
            await comun("cfg").doc("general").set({ tope_dia: L.entero(b.tope_dia, 1, 50000, 50), seguimiento: !!b.seguimiento, por: A.uid, fecha: iso() }); return { ok: true };
        }
    };
    const espera = (z) => { const e = JSON.stringify(z.datos || ""); return "En espera, sigue sola: " + (z.status === 402 ? "la cuenta de Bird no tiene saldo." : /E04017|daily/i.test(e) ? "se llegó al límite de correos por día del plan de Bird." : /E04015|E04067|monthly|included in its plan/i.test(e) ? "se llegó al límite de correos por mes del plan de Bird." : "Bird pidió ir más despacio."); };
    const porque = (z) => C.corto((z.datos && (z.datos.message || z.datos.detail || (z.datos.error && z.datos.error.message))) || "respuesta " + z.status, 200);
    async function atender(b, token) {
        const pais = b.pais === "paraguay" ? "paraguay" : "bolivia", A = accesoDe(token, pais, ahora()), a = String(b.accion || "");
        if (!A) throw mal("Correo masivo es de Marketing y Dirección.", 403);
        if (LEE.indexOf(a) < 0 && require("./crm-niveles").de(token, pais, "marketing") < 2) throw mal("Tu rol puede mirar Marketing, pero no cambiar nada.", 403);
        if (!Object.prototype.hasOwnProperty.call(ACC, a)) throw mal("Acción desconocida.");
        return ACC[a](pais, A, b);
    }

    /* ---------- cada 15 minutos ---------- */
    /* Copia las bajas y los rebotes de Bird: así no se cuentan ni se les vuelve a escribir. Quien vuelve a aceptar se reactiva. */
    async function bajas() {
        const ya = {}; (await docs(comun("baja"))).forEach((x) => { ya[x.id] = x; }); let nuevas = 0;
        for (const [ruta, dato] of [["/v1/preferences?channel=email&limit=100", (x) => [x.handle, x.status === "revoked" && !x.topic_id, x.origin]], ["/v1/email/suppressions?limit=100", (x) => [x.email, true, x.reason]]]) {
            let sig = "";
            for (let p = 0; p < 20; p++) {
                const z = await deps.bird("GET", ruta + (sig ? "&starting_after=" + encodeURIComponent(sig) : "")); if (z.status !== 200) throw new Error("bajas: " + porque(z));
                let cambio = false;
                for (const x of z.datos.data || []) { const [correo, activa, motivo] = dato(x); if (!C.correoClave(correo)) continue; const id = L.huella(correo), a = ya[id]; if (a ? a.activa === activa || (!activa && a.motivo !== "unsubscribe_link" && a.motivo !== "unsubscribe_event") : !activa) continue; ya[id] = { activa, motivo }; await comun("baja").doc(id).set({ activa, motivo: C.corto(motivo, 40), fecha: iso() }); nuevas++; cambio = true; }
                sig = z.datos.next_cursor; if (!sig || (!cambio && p >= 1)) break;
            }
        }
        return nuevas;
    }
    async function tanda(pais, c, l, k, ex) {
        const rc = col(pais, "campana").doc(c.id), rl = col(pais, "lista").doc(l.id);
        /* La lista final de la tanda se fija la primera vez: si hay que reintentar, va exactamente lo mismo con la misma clave. */
        const paso = await db.runTransaction(async (t) => {
            const [dc, dl] = await Promise.all([t.get(rc), t.get(rl)]), v = dc.data(), x = dl.data();
            if (["programada", "enviando"].indexOf(v.estado) < 0) return { fin: true };
            if (x.estado === "enviando") { if (ahora() - x.desde > REINTENTO) { t.update(rl, { estado: "revisar" }); t.update(rc, { revisar: (v.revisar || 0) + x.dest.length }); return { nada: true }; } return ahora() - x.desde < 10 * MIN ? { nada: true } : { dest: x.dest, k: x.k }; }
            if (x.estado !== "pendiente") return { nada: true };
            const dest = x.dest.filter((p) => !ex.no.has(p.id) && !ex.bajas.has(L.huella(p.correo)));
            if (!dest.length) { t.update(rl, { estado: "enviada", dest: [] }); return { nada: true }; }
            const lugar = await apartar(t, dest.length, k.tope_dia); if (!lugar) return { fin: true };
            const kk = { nombre: k.nombre, usuario: k.usuario, responder: k.responder, seguimiento: !!k.seguimiento };
            lugar(); t.update(rl, { estado: "enviando", desde: ahora(), dest, k: kk }); if (v.estado !== "enviando") t.update(rc, { estado: "enviando", inicio: v.inicio || iso() });
            return { dest, k: kk };
        });
        if (paso.fin || paso.nada) return paso;
        let z; try { z = await deps.bird("POST", "/v1/email/batches", { messages: paso.dest.map((p) => mensaje(c.contenido, p, pais, paso.k, c.id)) }, "crm-correo/" + l.id); } catch (e) { return { fin: true }; }   // sin respuesta: se reintenta con la misma clave
        if (z.status === 202) { await db.runTransaction(async (t) => { const d = await t.get(rc); t.update(rl, { estado: "enviada", fecha: iso(), dest: paso.dest.map((p) => ({ id: p.id })) }); t.update(rc, Object.assign({ enviados: (d.data().enviados || 0) + paso.dest.length }, d.data().estado === "enviando" ? { aviso: null } : {})); }); return { ok: paso.dest.length }; }
        /* 429 (límite de Bird) y 402 (sin saldo): no salió nada. La tanda vuelve a la cola, se devuelve su lugar en el tope del día y se dice por qué espera. */
        if (z.status === 429 || z.status === 402) { await db.runTransaction(async (t) => { const r = comun("dia").doc(hoy(PAISES.bolivia.tz)), d = await t.get(r), v = (await t.get(rc)).data(); t.update(rl, { estado: "pendiente" }); if (v.estado === "enviando") t.update(rc, { aviso: espera(z) }); if (d.exists) t.set(r, { n: Math.max(0, (d.data().n || 0) - paso.dest.length), fecha: iso() }); }); return { fin: true }; }
        if (z.status >= 500 || (z.status === 409 && /progress/i.test(JSON.stringify(z.datos || "")))) return { fin: true };
        await db.runTransaction(async (t) => { const d = await t.get(rc); t.update(rl, { estado: "error", error: porque(z) }); t.update(rc, { estado: d.data().estado === "cancelada" ? "cancelada" : "pausada", aviso: "Bird rechazó una tanda de " + paso.dest.length + ": " + porque(z), revisar: (d.data().revisar || 0) + paso.dest.length }); });
        return { fin: true };
    }
    async function medir(pais, cs) {
        const l = cs.filter((c) => c.inicio && ahora() - Date.parse(c.inicio) < 30 * 864e5); if (!l.length) return;
        const desde = l.map((c) => c.inicio.slice(0, 10)).sort()[0], z = await deps.bird("GET", "/v1/email/stats/tags?name=campana&limit=200&from=" + desde); if (z.status !== 200) return;
        const por = {}; (z.datos.data || []).forEach((f) => { por[String(f.tag).split(":")[1]] = f; });
        for (const c of l) { const x = L.resultados(por[c.id], iso()); if (!x) continue; const r = col(pais, "campana").doc(c.id), riesgo = !c.sin_freno && L.peligro(x); await db.runTransaction(async (t) => { const v = (await t.get(r)).data(); t.update(r, Object.assign({ resultados: x }, riesgo && ["programada", "enviando"].indexOf(v.estado) >= 0 ? { estado: "pausada", aviso: "Se pausó sola. " + riesgo } : {})); }); }
    }
    /* Aviso de vencimiento por correo: apagado hasta que Dirección lo encienda en Ajustes. Una vez por día desde las 12 (el de WhatsApp sale de 9 a 11),
       solo con los avisos que siguen pendientes en (py_)auto_renov. Cada uno se toma en una transacción antes de armar el envío: el que ya salió por
       WhatsApp no va por correo, y el que va por correo deja de estar pendiente para WhatsApp. */
    async function avisos(pais) {
        const k = await cfg(pais), tz = PAISES[pais].tz, h = hoy(tz), hora = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(new Date(ahora())));
        if (!k.avisos || hora < 12 || hora >= 20) return 0;
        const id = "aviso-" + pais + "-" + h, rc = col(pais, "campana").doc(id); if ((await rc.get()).exists) return 0;
        const R = db.collection(PAISES[pais].pre + "auto_renov"), pend = (await docs(R.where("estado", "==", "pendiente"))).filter((x) => String(x.fecha_fin || "") >= h).sort((a, b) => String(a.fecha_fin).localeCompare(String(b.fecha_fin)));
        if (!pend.length) return 0;
        const [filas, ex, d] = await Promise.all([deps.filas(pais), excluidos(pais), comun("dia").doc(hoy(PAISES.bolivia.tz)).get()]), seg = L.segmento({ tipo: "por_vencer", dias: 60 });
        const x = L.elegir(Object.assign({ filas, plan: pend, segmento: seg, hoy: h }, ex)), lugar = Math.max(0, k.tope_dia - (d.exists ? Number(d.data().n) || 0 : 0)), van = x.dest.slice(0, lugar), dest = [];
        if (!van.length) return 0;
        await rc.set({ nombre: "Aviso de vencimiento " + h.split("-").reverse().join("/"), automatica: true, segmento: seg, contenido: L.AVISO, por: "automatico", nombre_por: "Automático", editado: iso(), probada: true, estado: "preparando", enviados: 0, revisar: 0, para: iso(), historial: nota({}, { nombre: "Automático" }, "Aviso de vencimiento por correo") });
        for (const p of van) {
            const doc = pend.find((y) => y.key_usuario === p.id && String(y.fecha_fin).slice(0, 10) === p.vence); if (!doc) continue;
            const mio = await db.runTransaction(async (t) => { const r = R.doc(doc.id), v = await t.get(r); if (!v.exists || v.data().estado !== "pendiente") return false; t.update(r, { estado: "enviado", canal: "correo", enviado_por: "auto", fecha_envio: iso() }); return true; });
            if (mio) dest.push({ id: p.id, nombre: p.nombre, correo: p.correo, vence: p.vence, sucursal: p.sucursal, plan: p.plan });
        }
        for (let i = 0, t = 0; i < dest.length; i += L.TANDA, t++) await col(pais, "lista").doc(id + "_" + String(t).padStart(5, "0")).set({ c: id, estado: "pendiente", dest: dest.slice(i, i + L.TANDA) });
        await cambiar(rc, ["preparando"], () => ({ estado: dest.length ? "programada" : "cancelada", total: dest.length })); return dest.length;
    }
    async function vuelta(max) {
        const abiertas = {}; let n = 0, hay = false;
        for (const p of Object.keys(PAISES)) if ((await cfg(p)).avisos) hay = true;
        for (const p of Object.keys(PAISES)) { abiertas[p] = await docs(col(p, "campana").orderBy("editado", "desc").limit(60)); if (abiertas[p].some((c) => c.inicio || c.estado === "programada")) hay = true; }
        if (!hay) return { enviados: 0 };
        await bajas();   // si no se pueden leer las bajas, no se envía nada
        for (const p of Object.keys(PAISES)) await avisos(p).catch((e) => console.error("aviso por correo", p, e.message));
        const listas = {};
        for (const p of Object.keys(PAISES)) {
            await medir(p, abiertas[p]); if (!L.enHorario(ahora(), PAISES[p].tz)) continue;
            const cs = (await docs(col(p, "campana").where("estado", "in", ["programada", "enviando"]))).filter((c) => Date.parse(c.para) <= ahora()).sort((a, b) => a.para.localeCompare(b.para)); if (!cs.length) continue;
            const [k, ex] = await Promise.all([cfg(p), excluidos(p)]);
            /* Si otro cliente con la misma dirección dijo que no, tampoco se le escribe. */
            if (ex.no.size) (await deps.filas(p)).forEach((f) => { if (ex.no.has(f[0]) && C.correoClave(f[4])) ex.bajas.add(L.huella(f[4])); });
            for (const c of cs) {
                listas[c.id] = (await docs(col(p, "lista").where("c", "==", c.id))).sort((a, b) => a.id.localeCompare(b.id));
                let fin = false;
                for (const l of listas[c.id].filter((x) => x.estado === "pendiente" || x.estado === "enviando")) { if (n >= (max || 2000)) { fin = true; break; } const r = await tanda(p, c, l, k, ex); if (r.ok) { n += r.ok; if (deps.esperar) await deps.esperar(); } if (r.fin) { fin = true; break; } }
                if (!fin && !(await docs(col(p, "lista").where("c", "==", c.id))).some((x) => x.estado === "pendiente" || x.estado === "enviando")) await cambiar(col(p, "campana").doc(c.id), ["programada", "enviando"], () => ({ estado: "enviada", fin: iso() })).catch(() => {});
            }
        }
        return { enviados: n };
    }
    return { atender, vuelta, bajas };
}

/* ---------- conexiones reales ---------- */
async function bird(metodo, ruta, cuerpo, clave) {
    const k = BIRD_API_KEY.value().trim(), region = (/^bk_(us1|eu1)_/.exec(k) || [])[1]; if (!region) throw new Error("BIRD_API_KEY no tiene el formato esperado.");
    const h = { Authorization: "Bearer " + k, "Content-Type": "application/json" }; if (clave) h["Idempotency-Key"] = clave;
    const r = await fetch("https://" + region + ".platform.bird.com" + ruta, { method: metodo, headers: h, body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: AbortSignal.timeout(60000) });
    return { status: r.status, datos: await r.json().catch(() => null) };
}
async function plan(pais, s, hoy) {
    const A = require("./auto")._internos, menos = (n) => new Date(Date.parse(hoy + "T12:00:00Z") - n * 864e5).toISOString().slice(0, 10);
    if (pais === "bolivia") {
        const m = A.clienteMcp();
        const l = s.tipo === "activos" ? await m.todas("listar_clientes_activos", {}, 20000) : s.tipo === "por_vencer" ? await m.todas("clientes_por_vencer", { dias: s.dias }, 20000) : await m.todas("clientes_vencidos", { desde: menos(s.hasta), hasta: menos(s.desde) }, 40000);
        return ultimo(l);
    }
    const f = A.fuente("paraguay");
    try { return ultimo(s.tipo === "vencidos" ? (await f.vencidos(s.hasta)).filter((x) => x.fecha_fin <= menos(s.desde)) : await f.porVencer(s.tipo === "activos" ? 3650 : s.dias)); } finally { if (f.cerrar) f.cerrar(); }
}
/* Un cliente con dos planes cuenta una vez, con el que termina más tarde. */
function ultimo(l) { const o = new Map(); l.forEach((x) => { const a = o.get(x.key_usuario); if (!a || String(a.fecha_fin) < String(x.fecha_fin)) o.set(x.key_usuario, x); }); return [...o.values()]; }
let _m = null;
function motor() { return _m || (_m = crear({ db: admin.firestore(), filas: (p) => CRM._internos.motor().filas(p), plan, bird, subir: async (r, b, t) => (await require("./creativo-produccion")._internos.subir(r, b, t)).url, esperar: () => new Promise((r) => setTimeout(r, 6500)) })); }   // Bird acepta 10 tandas por minuto
const uso = new Map();
function frenado(uid) { const u = uso.get(uid), a = Date.now(); if (!u || a - u.d > MIN) { uso.set(uid, { n: 1, d: a }); return false; } return ++u.n > 40; }

exports.crmCorreo = onRequest({ region: REGION, cors: ORIGENES, secrets: [BIRD_API_KEY], maxInstances: 3, timeoutSeconds: 300, memory: "512MiB" }, async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (req.method !== "POST") return res.status(405).json({ error: "Usá POST." });
    const m = /^Bearer\s+(.+)$/.exec(String(req.get("authorization") || "")); let t = null;
    try { t = m && await admin.auth().verifyIdToken(m[1]); } catch (e) {}
    if (!t) return res.status(401).json({ error: "Tu sesión venció. Volvé a entrar al centro de mando." });
    if (frenado(t.uid)) return res.status(429).json({ error: "Demasiados pedidos seguidos. Esperá un minuto." });
    try { res.json(await motor().atender(req.body && typeof req.body === "object" ? req.body : {}, t)); }
    catch (e) {
        if (e.sinConexion) return res.status(409).json({ error: "Falta conectar el servidor con Calistenia (Automatizaciones → Conectar con Calistenia)." });
        if (!e.status) console.error("crmCorreo", e.message);
        res.status(e.status || 500).json(Object.assign({ error: e.status ? e.message : "No se pudo completar. Probá de nuevo." }, e.extra || {}));
    }
});
exports.crmCorreoVuelta = onSchedule({ schedule: "*/15 * * * *", timeZone: "America/La_Paz", region: REGION, secrets: [BIRD_API_KEY], timeoutSeconds: 540, memory: "512MiB", retryCount: 0, maxInstances: 1 }, async () => {
    try { const r = await motor().vuelta(); if (r.enviados) console.log("crmCorreo", JSON.stringify(r)); } catch (e) { console.error("crmCorreo", e.message); }
});
exports._internos = { crear, accesoDe, ultimo };
