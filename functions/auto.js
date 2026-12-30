/* =====================================================================================================
   Automatizaciones del centro de mando (Bolivia y Paraguay, las mismas para los dos países).
   1. A3 · Cierre del día: a las 22:30 de cada país, resumen para el director (auto_cierre/AAAA-MM-DD).
   2. V1 · Renovaciones: cada mañana, quienes vencen en 3 a 7 días quedan en una cola con su mensaje de WhatsApp
      (auto_renov). Si el envío automático está encendido en Redes (mc_cfg), sale solo por ManyChat a las 9:00
      (función autoRecordatorio), sin aprobación y sin que nadie abra el CRM.
      V2 · Vencidos de los últimos 30 días: entran solos a la cola de cada sucursal (com_cola) con su mensaje y guion;
      cada ATC los toma desde su pantalla, como la cola del Plan de hoy.
   3. A1 + O1 · Alertas: cada 15 minutos, cajas abiertas de más o sin cerrar y molinetes caídos o sin entradas
      (auto_alerta; se cierran solas cuando el problema se resuelve).
   4. A2 · Caja contra banco: cada mañana, lo cobrado ayer por transferencia/QR y efectivo contra lo que entró al
      banco, por sucursal; cada diferencia queda como tarea (auto_tarea).
   5. P1 · Entrenador del mes: el día 1, puntaje de cada entrenador del mes anterior y la propuesta por sucursal
      (auto_entrenador/AAAA-MM), que Plan de clases muestra al elegir al trabajador del mes.
   6. Vigía (cada hora, 9 a 21): ventas del día muy por debajo de lo normal o sin cargar y cajas cerradas en 0
      (auto_alerta, tipo «vigia»); ventas anuladas, cambios de fecha grandes y decisiones de la bitácora vencidas
      (auto_control: nombran a personas del equipo, solo las ve Dirección).
   7. Clientes en riesgo (07:30): plan vigente y no vienen hace 10 días o más (auto_riesgo/AAAA-MM-DD).
   8. Resumen de la mañana (07:30): ayer, el mes y su proyección, lo pendiente y el riesgo (auto_manana/AAAA-MM-DD).
   Avisos al teléfono (cm_push): alertas altas nuevas, resumen de la mañana y cierre del día, según el mandato que
   Dirección deja en la pantalla (auto_cfg/<pais>.mandato).
   Datos: Bolivia = MCP de Calistenia (conexión propia del servidor, la conecta Dirección una vez) + ERP S-ERP;
   Paraguay = ERP S-ERP de Calistenia Paraguay + lo que el centro de mando ya guarda (py_ventas). Lo que Paraguay
   todavía no tiene (asistencia, molinetes, banco) queda con el aviso. Las colecciones de Paraguay llevan «py_».
   Solo lee los sistemas: nunca escribe en el ERP ni en Calistenia.
   ===================================================================================================== */
"use strict";
const admin = require("firebase-admin");
const { onRequest } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
if (!admin.apps.length) admin.initializeApp();
const L = require("./auto-logica");
const SNK = require("./snacks-sync")._internos;
const MC = require("./manychat-envio")._internos;

const REGION = "southamerica-east1";
const ORIGENES = ["https://calisteniabolivia-srl.github.io"].concat(process.env.ORIGEN_EXTRA ? [process.env.ORIGEN_EXTRA] : []);
const CAL = process.env.CAL_MCP_BASE || "https://calistenia.servisofts.com";   // en pruebas: un MCP simulado
const MCP = "https://calistenia.servisofts.com/mcp", MCP_URL = CAL + "/mcp", TOKEN_URL = CAL + "/mcp/token";
const KEY_PY = "3433c7d4-a626-44de-b825-f924334e679c";
const TIPOS_PY = { "cdb00245-a58c-4149-9c3a-abe76cc5a28a": "membresias", "1bf01e71-083c-446d-b09a-d7dc61a3d6e2": "snacks", "1d233c1e-c81d-429f-8510-4bb52eda4aa9": "alquileres" };
const SUC_PY = "Multiplaza";
const TAREAS = ["basicas", "cierre", "alertas", "renovaciones", "banco", "entrenador", "vigia", "riesgo", "manana"];
const SITIO = "https://calisteniabolivia-srl.github.io/dashboard/";

const db = () => admin.firestore();
const col = (pais, n) => db().collection(L.PAISES[pais].prefijo + n);
const ahoraISO = () => new Date().toISOString();
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
function sinConexion() { return Object.assign(new Error("Falta conectar el servidor con Calistenia (Automatizaciones → Conectar con Calistenia)."), { sinConexion: true }); }

/* ======================= MCP de Calistenia Bolivia (conexión propia del servidor) =======================
   srv_mcp/bolivia = { client_id, refresh, access, vence, lock }. Nadie la lee desde el navegador (reglas).
   El refresh cambia en cada uso: un candado en la base evita que dos tareas lo renueven a la vez. */
function formulario(o) { return Object.keys(o).filter((k) => o[k] != null).map((k) => encodeURIComponent(k) + "=" + encodeURIComponent(o[k])).join("&"); }
async function acceso() {
    const ref = db().collection("srv_mcp").doc("bolivia");
    for (let i = 0; i < 25; i++) {
        const r = await db().runTransaction(async (tx) => {
            const s = await tx.get(ref), d = s.exists ? s.data() : null;
            if (!d || !d.refresh) return { sin: true };
            if (d.access && d.vence - Date.now() > 60000) return { access: d.access };
            if (d.lock && d.lock > Date.now()) return { esperar: true };
            tx.update(ref, { lock: Date.now() + 30000 });
            return { renovar: d };
        });
        if (r.sin) throw sinConexion();
        if (r.access) return r.access;
        if (r.esperar) { await esperar(1500); continue; }
        const d = r.renovar;
        let res;
        try { res = await fetch(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: formulario({ grant_type: "refresh_token", refresh_token: d.refresh, client_id: d.client_id, resource: MCP }) }); }
        catch (e) { await ref.update({ lock: 0 }); throw new Error("Calistenia no respondió: " + e.message); }
        if (res.status === 400 || res.status === 401) {
            await ref.update({ refresh: null, access: null, lock: 0, caida: ahoraISO() });
            await db().collection("auto_estado").doc("bolivia").set({ conexion: { conectado: false, caida: ahoraISO() } }, { merge: true });
            throw sinConexion();
        }
        if (!res.ok) { await ref.update({ lock: 0 }); throw new Error("Calistenia respondió " + res.status + " al renovar."); }
        const t = await res.json();
        await ref.update({ access: t.access_token, refresh: t.refresh_token || d.refresh, vence: Date.now() + (Number(t.expires_in) || 900) * 1000, lock: 0, renovado: ahoraISO() });
        return t.access_token;
    }
    throw new Error("La conexión con Calistenia está ocupada; se reintenta en la próxima vuelta.");
}
async function leerMcp(r, id) {
    const tipo = r.headers.get("content-type") || "", txt = await r.text();
    if (tipo.indexOf("text/event-stream") >= 0) {
        const msgs = [];
        txt.split(/\r?\n\r?\n/).forEach((b) => { const d = b.split(/\r?\n/).filter((l) => l.indexOf("data:") === 0).map((l) => l.slice(5).trim()).join("\n"); if (d) { try { msgs.push(JSON.parse(d)); } catch (e) {} } });
        return msgs.filter((m) => m.id === id)[0] || msgs[msgs.length - 1];
    }
    return txt ? JSON.parse(txt) : null;
}
function clienteMcp() {
    let sesion = null, id = 1, version = "2025-06-18";
    async function enviar(cuerpo) {
        const token = await acceso();
        const h = { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + token, "Mcp-Protocol-Version": version };
        if (sesion) h["Mcp-Session-Id"] = sesion;
        return fetch(MCP_URL, { method: "POST", headers: h, body: JSON.stringify(cuerpo) });
    }
    async function iniciar() {
        if (sesion) return;
        const i = id++, r = await enviar({ jsonrpc: "2.0", id: i, method: "initialize", params: { protocolVersion: version, capabilities: {}, clientInfo: { name: "centro-de-mando-servidor", version: "1.0" } } });
        if (r.status === 401) { await db().collection("srv_mcp").doc("bolivia").update({ vence: 0 }); throw new Error("reintentar"); }
        if (!r.ok) throw new Error("Calistenia respondió " + r.status + " al conectar.");
        sesion = r.headers.get("Mcp-Session-Id");
        const m = await leerMcp(r, i); if (m && m.result && m.result.protocolVersion) version = m.result.protocolVersion;
        await enviar({ jsonrpc: "2.0", method: "notifications/initialized" });
    }
    async function llamar(nombre, args, intento) {
        intento = intento || 0;
        try { await iniciar(); } catch (e) { if (e.message === "reintentar" && intento < 1) return llamar(nombre, args, 1); throw e; }
        const i = id++, r = await enviar({ jsonrpc: "2.0", id: i, method: "tools/call", params: { name: nombre, arguments: args || {} } });
        if ((r.status === 404 || r.status === 400 || r.status === 401) && intento < 1) {
            if (r.status === 401) await db().collection("srv_mcp").doc("bolivia").update({ vence: 0 });
            sesion = null; return llamar(nombre, args, 1);
        }
        if (!r.ok) throw new Error("Calistenia respondió " + r.status + " en " + nombre + ".");
        const m = await leerMcp(r, i);
        if (!m) throw new Error("Respuesta vacía de " + nombre + ".");
        if (m.error) throw new Error(m.error.message || "Error en " + nombre);
        const res = m.result || {}, texto = (res.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
        if (res.isError) throw new Error(texto || "Error en " + nombre);
        let dato = res.structuredContent != null ? res.structuredContent : texto;
        if (typeof dato === "string") { try { dato = JSON.parse(dato); } catch (e) {} }
        if (dato && typeof dato === "object" && !Array.isArray(dato) && Object.keys(dato).length === 1 && "result" in dato) dato = dato.result;
        return dato;
    }
    /* Todas las páginas (con tope). */
    async function todas(nombre, args, max) {
        let off = 0, filas = [];
        while (off != null && filas.length < (max || 1000)) {
            const r = await llamar(nombre, Object.assign({}, args, { limite: 200, offset: off }));
            filas = filas.concat((r && r.filas) || []);
            off = r && r.siguiente_offset != null && (r.filas || []).length ? r.siguiente_offset : null;
        }
        return filas;
    }
    return { llamar, todas };
}

/* ======================= Datos de cada país ======================= */
function fuenteBolivia() {
    const m = clienteMcp();
    return {
        pais: "bolivia",
        async cajas() { const r = await m.llamar("cajas_abiertas", {}); return Array.isArray(r) ? r : (r && (r.filas || r.cajas)) || []; },
        async molinetes() { return m.llamar("estado_molinetes", { horas: 2 }); },
        async ventasSuc(desde, hasta) { const r = await m.llamar("reporte_ventas", { desde, hasta: hasta || desde, agrupar_por: "sucursal" }); return r || {}; },
        async banco(fecha) { return m.todas("movimientos_banco", { desde: fecha, hasta: fecha }, 2000); },
        async asistencia() {
            const r = await m.llamar("asistencia_del_dia", {}), l = (r && r.sucursales) || [];
            const v = l.reduce((a, s) => a + (Number(s.visitas) || 0), 0), ant = l.reduce((a, s) => a + (Number(s.visitas_semana_anterior) || 0), 0);
            return { visitas: v, variacion_pct: ant ? Math.round((v / ant - 1) * 100) : null };
        },
        async porVencer(dias) { return m.todas("clientes_por_vencer", { dias }, 2000); },
        async vencidos(dias) { return m.todas("clientes_vencidos", { dias }, 4000); },
        async instructores(desde, hasta) { const r = await m.llamar("asistencia_por_instructor", { desde, hasta }); return (r && r.entrenadores) || []; },
        /* Vigía y resumen de la mañana. */
        async ventasDia(fecha) { const r = await m.llamar("reporte_ventas", { desde: fecha, hasta: fecha, agrupar_por: "sucursal" }), t = (r && r.totales) || {}, f = (r && r.filas) || [];
            return { total: Number(t.total) || f.reduce((a, x) => a + (Number(x.total) || 0), 0), n: f.reduce((a, x) => a + (Number(x.ventas) || 0), 0) }; },
        async ventasPorDia(desde, hasta) { const r = await m.llamar("reporte_ventas", { desde, hasta, agrupar_por: "dia" }), o = {}; ((r && r.filas) || []).forEach((x) => { o[String(x.grupo || x.fecha || "").slice(0, 10)] = Number(x.total) || 0; }); return o; },
        async ventasTotal(desde, hasta) { const r = await m.llamar("reporte_ventas", { desde, hasta, agrupar_por: "mes" }), t = (r && r.totales) || {}; return Number(t.total) || ((r && r.filas) || []).reduce((a, x) => a + (Number(x.total) || 0), 0); },
        async eliminados(fecha) { return m.todas("reporte_paquetes_eliminados", { desde: fecha, hasta: fecha }, 600); },
        async cambios(fecha) { return m.todas("reporte_cambios_fecha", { desde: fecha, hasta: fecha }, 600); },
        async sinAsistir(dias) { return m.todas("clientes_sin_asistir", { dias }, 4000); },
        cajasCerradas: null,
        async snacks(fecha) {
            try { await SNK.rapida("bolivia"); } catch (e) {}
            const d = await db().collection("snk_bo").doc(fecha.slice(0, 7)).get(), vs = (d.exists && d.data().ventas) || {};
            let t = 0; Object.keys(vs).forEach((k) => { const v = vs[k]; if (v.a || String(v.f).slice(0, 10) !== fecha) return; SNK.lineas(v.it).forEach((l) => { if (l[3] !== 2) t += l[1] * l[2]; }); });
            return Math.round(t);
        }
    };
}
/* Paraguay: ERP por websocket (una conexión por tarea) y lo que el centro de mando guarda (py_ventas). */
function fuenteParaguay() {
    let erp = null, usuarios = null, modelos = null;
    const conectar = async () => erp || (erp = await SNK.conectarERP());
    const pedir = async (c, ms) => { const e = await conectar(); const r = await e.pedir(c, ms || 60000); if (r && r.estado && r.estado !== "exito") throw new Error("El ERP de Paraguay respondió: " + (r.error || r.estado)); return r; };
    async function nombres() {
        if (usuarios) return usuarios;
        try { const r = await pedir({ service: "empresa", component: "empresa_usuario", type: "getAll", key_empresa: KEY_PY }, 30000); usuarios = {}; SNK.valores(r.data).forEach((x) => { if (x && x.key_usuario) usuarios[x.key_usuario] = String(x.alias || "").trim(); }); }
        catch (e) { usuarios = {}; }
        return usuarios;
    }
    async function tipos() {
        if (modelos) return modelos;
        const r = await pedir({ service: "inventario", component: "modelo", type: "getAll", key_empresa: KEY_PY, key_usuario: "" }, 60000);
        modelos = {}; SNK.valores(r.data).forEach((x) => { if (x && x.key) modelos[x.key] = TIPOS_PY[x.key_tipo_producto] || "otros"; });
        return modelos;
    }
    /* Membresías: la última de cada cliente, con su vencimiento (igual que py-datos.js en el navegador). */
    async function membresias() {
        const q = await db().collection("py_ventas").get(), por = {};
        q.forEach((doc) => {
            const vs = (doc.data() || {}).ventas || {};
            Object.keys(vs).forEach((k) => {
                const v = vs[k]; if (!v || !v.f || v.anul || !v.cl || !(v.dm > 0)) return;
                const p = Object.keys(v.p || {}).filter((x) => v.p[x] > 0)[0] || "Paquete", fin = L.sumarDias(v.f, v.dm);
                if (!por[v.cl] || por[v.cl].fecha_fin < fin) por[v.cl] = { key_usuario: v.cl, cliente: v.cn || "Cliente", sucursal: SUC_PY, paquete: p, fecha_inicio: v.f, fecha_fin: fin, telefono: null };
            });
        });
        const l = Object.keys(por).map((k) => por[k]);
        if (l.length) {
            try {
                const r = await pedir({ version: "1.0", service: "crm", component: "cliente", type: "getAll", key_empresa: KEY_PY, key_usuario: "" }, 60000), tel = {};
                SNK.valores(r.data).forEach((x) => { if (x && x.key && String(x.telefono || "").replace(/\D/g, "").length >= 8) tel[x.key] = x.telefono; });
                l.forEach((x) => { x.telefono = tel[x.key_usuario] || null; });
            } catch (e) { /* sin teléfonos: igual se arma la lista */ }
        }
        return l;
    }
    return {
        pais: "paraguay",
        async cajas() {
            const h = L.local(L.PAISES.paraguay.tz).fecha;
            const r = await pedir({ service: "caja", component: "caja", type: "getAllCajasByEmpresa", key_empresa: KEY_PY, fecha_inicio: L.sumarDias(h, -3), fecha_fin: h }, 60000), u = await nombres();
            return SNK.valores(r.data).filter((c) => c && !c.fecha_cierre && c.estado_caja !== "cerrada" && Number(c.estado == null ? 1 : c.estado) > 0)
                .map((c) => ({ key_caja: c.key, sucursal: SUC_PY, apertura: String(c.fecha_on || "").slice(0, 19), cajero: u[c.key_usuario] || "", tipo: null }));
        },
        molinetes: null, banco: null, asistencia: null, instructores: null, eliminados: null, cambios: null, sinAsistir: null,
        /* Vigía y resumen de la mañana: las ventas del ERP que el centro de mando ya guarda (snk_py) por día. */
        async ventasPorDia(desde, hasta) {
            try { await SNK.rapida("paraguay"); } catch (e) {}
            const meses = []; for (let m = desde.slice(0, 7); m <= hasta.slice(0, 7) && meses.length < 4; m = siguienteMes(m)) meses.push(m);
            const o = {}, docs = await db().getAll(...meses.map((m) => db().collection("snk_py").doc(m)));
            docs.forEach((d) => { const vs = (d.exists && d.data().ventas) || {}; Object.keys(vs).forEach((k) => { const v = vs[k], f = String(v.f || "").slice(0, 10); if (v.a || f < desde || f > hasta) return; SNK.lineas(v.it).forEach((l) => { o[f] = (o[f] || 0) + l[1] * l[2]; }); }); });
            return o;
        },
        async ventasTotal(desde, hasta) { const o = await this.ventasPorDia(desde, hasta); return Object.keys(o).reduce((a, k) => a + o[k], 0); },
        async cajasCerradas(fecha) {
            const r = await pedir({ service: "caja", component: "caja", type: "getAllCajasByEmpresa", key_empresa: KEY_PY, fecha_inicio: L.sumarDias(fecha, -1), fecha_fin: fecha }, 60000), u = await nombres();
            return SNK.valores(r.data).filter((c) => c && c.fecha_cierre).map((c) => Object.assign({ cajero: u[c.key_usuario] || "", sucursal: SUC_PY, fecha_cierre: String(c.fecha_cierre).replace(" ", "T") }, "monto_cierre" in c ? { monto_cierre: c.monto_cierre } : {}));
        },
        async ventasDia(fecha) {
            try { await SNK.rapida("paraguay"); } catch (e) {}
            const d = await db().collection("snk_py").doc(fecha.slice(0, 7)).get(), vs = (d.exists && d.data().ventas) || {}, mo = await tipos();
            const r = { total: 0, n: 0, membresias: 0, snacks: 0, alquileres: 0, otros: 0 };
            Object.keys(vs).forEach((k) => { const v = vs[k]; if (v.a || String(v.f).slice(0, 10) !== fecha) return; r.n++; SNK.lineas(v.it).forEach((l) => { const m = l[1] * l[2]; r.total += m; r[mo[l[0]] || "otros"] += m; }); });
            return r;
        },
        async porVencer(dias) { const h = L.local(L.PAISES.paraguay.tz).fecha; return (await membresias()).map((x) => Object.assign(x, { dias_restantes: Math.round((Date.parse(x.fecha_fin) - Date.parse(h)) / 864e5) })).filter((x) => x.dias_restantes >= 0 && x.dias_restantes <= dias); },
        async vencidos(dias) { const h = L.local(L.PAISES.paraguay.tz).fecha; return (await membresias()).filter((x) => x.fecha_fin < h && x.fecha_fin >= L.sumarDias(h, -dias)); },
        cerrar() { if (erp) erp.cerrar(); erp = null; }
    };
}
function siguienteMes(m) { let y = +m.slice(0, 4), mm = +m.slice(5, 7) + 1; if (mm > 12) { mm = 1; y++; } return y + "-" + String(mm).padStart(2, "0"); }
const fuente = (pais) => pais === "paraguay" ? fuenteParaguay() : fuenteBolivia();
async function config(pais) { const d = await db().collection("auto_cfg").doc(pais).get(); const raw = d.exists ? d.data() : {}; return Object.assign(L.cfgDe(raw), { pausa: raw.pausa || {} }); }

/* ======================= Las tareas ======================= */
/* A1 + O1 · alertas. Las que ya no aparecen se dan por resueltas. */
async function alertas(pais) {
    const F = fuente(pais), c = await config(pais), ahora = L.local(L.PAISES[pais].tz);
    try {
        let lista = L.alertasCaja(await F.cajas(), ahora, c);
        const revisado = ["caja"];
        if (F.molinetes) { lista = lista.concat(L.alertasMolinete(await F.molinetes(), ahora, c)); revisado.push("molinete"); }
        const C = col(pais, "auto_alerta"), abiertas = await C.where("estado", "==", "abierta").get(), ids = {}, b = db().batch(), ts = ahoraISO();
        let nuevas = 0; const altas = [];
        const refs = lista.map((a) => C.doc(a.id)), prev = refs.length ? await db().getAll(...refs) : [];
        lista.forEach((a, i) => {
            ids[a.id] = 1;
            if (!prev[i].exists) { nuevas++; if (a.nivel === "alta") altas.push(a); b.set(refs[i], Object.assign({}, a, { estado: "abierta", fecha: ahora.fecha, primera: ts, ultima: ts })); }
            else b.set(refs[i], { texto: a.texto, nivel: a.nivel, estado: "abierta", ultima: ts, resuelta: null }, { merge: true });
        });
        let resueltas = 0;
        abiertas.forEach((d) => { if (!ids[d.id] && revisado.indexOf(d.data().tipo) >= 0) { resueltas++; b.update(d.ref, { estado: "resuelta", resuelta: ts }); } });
        await b.commit();
        await avisarAlertas(pais, altas);
        return { abiertas: lista.length, nuevas, resueltas, sin_molinetes: !F.molinetes };
    } finally { if (F.cerrar) F.cerrar(); }
}

/* A3 · cierre del día. */
async function cierre(pais, fecha) {
    const F = fuente(pais), P = L.PAISES[pais];
    fecha = fecha || L.local(P.tz).fecha;
    const r = { fecha, pais, moneda: P.moneda };
    const seguro = async (fn) => { try { return await fn(); } catch (e) { if (e.sinConexion) throw e; r.errores = (r.errores || []).concat(String(e.message).slice(0, 160)); return null; } };
    try {
        if (pais === "bolivia") {
            const v = await seguro(() => F.ventasSuc(fecha));
            if (v) {
                const t = v.totales || {}, filas = (v.filas || []).slice().sort((a, b) => (Number(b.total) || 0) - (Number(a.total) || 0));
                r.ventas_total = Number(t.total) || filas.reduce((a, f) => a + (Number(f.total) || 0), 0);
                r.ventas_n = filas.reduce((a, f) => a + (Number(f.ventas) || 0), 0);
                r.por_pago = { efectivo: Number(t.efectivo) || 0, transferencia: Number(t.transferencia) || 0, qr: Number(t.qr) || 0, tarjeta: Number(t.tarjeta) || 0 };
                r.sucursales = filas.slice(0, 30).map((f) => ({ nombre: String(f.grupo || "").trim(), total: Math.round(Number(f.total) || 0), ventas: Number(f.ventas) || 0 }));
                if (r.sucursales[0]) r.mejor_sucursal = r.sucursales[0];
            }
            r.snacks = await seguro(() => F.snacks(fecha));
            const a = await seguro(() => F.asistencia()); if (a) { r.visitas = a.visitas; r.variacion_pct = a.variacion_pct; }
        } else {
            const v = await seguro(() => F.ventasDia(fecha));
            if (v) { r.ventas_total = Math.round(v.total); r.ventas_n = v.n; r.snacks = Math.round(v.snacks + v.alquileres); r.membresias = Math.round(v.membresias); r.sucursales = [{ nombre: SUC_PY, total: Math.round(v.total), ventas: v.n }]; }
            r.aviso_asistencia = "Paraguay todavía no registra la asistencia en el ERP.";
        }
        const cajas = await seguro(() => F.cajas());
        if (cajas) r.cajas_abiertas = cajas.filter((x) => x.tipo !== "qr" && !/vendedor\s*qr/i.test(x.cajero || "")).length;
        const pv = await seguro(() => F.porVencer(7)); if (pv) r.por_vencer = pv.length;
    } finally { if (F.cerrar) F.cerrar(); }
    const [al, ren, tar] = await Promise.all([col(pais, "auto_alerta").where("fecha", "==", fecha).get(), col(pais, "auto_renov").where("estado", "==", "pendiente").get(), col(pais, "auto_tarea").where("estado", "==", "pendiente").get()]);
    r.alertas_dia = al.size; r.alertas_abiertas = al.docs.filter((d) => d.data().estado === "abierta").length;
    r.renov_pendientes = ren.size; r.tareas_banco = tar.size;
    Object.keys(r).forEach((k) => { if (r[k] === undefined) delete r[k]; });
    r.texto = L.textoCierre(r, pais); r.generado = ahoraISO();
    await col(pais, "auto_cierre").doc(fecha).set(r);
    await avisar(pais, "cierre", "Cierre del día · " + P.nombre, r.texto, "automatizaciones.html#au-cierre");
    return { ventas: r.ventas_total, visitas: r.visitas == null ? null : r.visitas, errores: (r.errores || []).length };
}

/* Listas básicas de cada ATC: vencen hoy, ayer, la semana, mañana y pasado (com_asignacion). Cada hora se vuelve a mirar el ERP:
   quien renovó sale de los pendientes y quien aparece entra. La primera vuelta del día mira 30 días y limpia lo viejo. */
async function basicas(pais, completo) {
    const F = fuente(pais), hoy = L.local(L.PAISES[pais].tz).fecha, ventana = completo === true ? 30 : 7;
    let pv, ve;
    try { pv = await F.porVencer(2); ve = await F.vencidos(ventana); } finally { if (F.cerrar) F.cerrar(); }
    /* Sin datos (ERP caído o lista cortada) no se toca nada: si no, parecería que todos renovaron. */
    if (!pv.length && !ve.length) return { sin_datos: true };
    if (pv.length >= 2000 || ve.length >= 4000) throw new Error("Demasiados clientes: la lista vino cortada.");
    const A = col(pais, "com_asignacion"), COLA = col(pais, "com_cola"), filas = pv.concat(ve);
    const ids = Array.from(new Set(filas.filter((x) => L.bloqueVence(x.fecha_fin, hoy)).map((x) => String(x.key_usuario || "").trim().replace(/\//g, "-").slice(0, 120)).filter(Boolean)));
    const [eq, quit, viv, ges, lis, pla] = await Promise.all([col(pais, "com_ejecutiva").get(), col(pais, "com_config").doc("plan_quitadas").get(), A.where("vence", ">=", L.sumarDias(hoy, -60)).get(),
        col(pais, "com_gestion").where("fecha_on", ">=", L.sumarDias(hoy, completo === true ? -40 : -10)).get(), A.where("fecha_on", ">=", L.sumarDias(hoy, -14)).get(), col(pais, "com_config").doc("atc_sucursales").get()]);
    const equipo = eq.docs.map((d) => Object.assign({}, d.data(), { key: d.id })), quitadas = (quit.exists && quit.data().quitadas) || {};
    /* Quien fue anotada antes de su primer ingreso ya queda en su sucursal. */
    for (const u of L.ubicar(equipo, (pla.exists && pla.data().filas) || [], quitadas)) {
        await col(pais, "com_ejecutiva").doc(u.key).set({ sucursales: [u.sucursal], fecha_edicion: ahoraISO() }, { merge: true });
        const e = equipo.find((x) => x.key === u.key); e.sucursales = [u.sucursal]; e.fecha_edicion = ahoraISO();
    }
    /* Quién trabajó en los últimos 10 días: contactó a alguien o la Jefa le dio una lista. */
    const hace10 = L.sumarDias(hoy, -10), G = ges.docs.map((d) => d.data()), listas = lis.docs.map((d) => d.data());
    const actividad = new Set(G.filter((g) => String(g.fecha_on) >= hace10).map((g) => g.key_ejecutiva).concat(listas.filter((a) => a.lote && !a.basica && String(a.fecha_on) >= hace10).map((a) => a.key_ejecutiva)));
    const asig = {}, cola = {};
    for (let i = 0; i < ids.length; i += 300) {
        const p = ids.slice(i, i + 300), [a, c] = await Promise.all([db().getAll(...p.map((k) => A.doc(k))), db().getAll(...p.map((k) => COLA.doc(k)))]);
        a.forEach((d) => { if (d.exists) asig[d.id] = d.data(); }); c.forEach((d) => { if (d.exists && Number(d.data().estado) === 1) cola[d.id] = 1; });
    }
    const ahora = ahoraISO(), r = L.basicas({ hoy, ahora, filas, asig, vivas: viv.docs.map((d) => Object.assign({ id: d.id }, d.data())), equipo,
        quitadas, ventana, contactados: completo === true ? new Set(G.map((g) => g.key_cliente)) : null, contactos: new Set(G.map((g) => g.key_cliente)), actividad, listas, unaSede: pais === "paraguay" });
    for (let i = 0; i < r.poner.length; i += 200) {
        const b = db().batch();
        r.poner.slice(i, i + 200).forEach((x) => {
            if (x.nuevo) { b.set(A.doc(x.id), x.d); if (cola[x.id]) b.set(COLA.doc(x.id), { estado: 0, tomado_por: x.d.key_ejecutiva, fecha_tomado: ahora }, { merge: true }); }   // no queda repetido en la cola
            else b.set(A.doc(x.id), x.d, { merge: true });
        });
        await b.commit();
    }
    const nuevos = r.poner.filter((x) => x.nuevo).length;
    await col(pais, "com_config").doc("basicas").set({ fecha: hoy, actualizado: ahora, sucursales: r.resumen, sin_atc: r.sin_atc, inactivas: r.inactivas });
    return { nuevos, sin_atc: r.sin_atc, renovaron: r.renovaron, bajas: r.bajas, sucursales: Object.keys(r.resumen).length };
}

/* V1 + V2 · renovaciones y vencidos. */
async function renovaciones(pais, fecha) {
    const F = fuente(pais), c = await config(pais), P = L.PAISES[pais];
    fecha = fecha || L.local(P.tz).fecha;
    try {
        /* V1: una sola vez por cliente y vencimiento; queda pendiente hasta que alguien apruebe el envío. */
        const pv = (await F.porVencer(c.renov_hasta)).filter((x) => { const d = Number(x.dias_restantes); return d >= c.renov_desde && d <= c.renov_hasta; });
        const R = col(pais, "auto_renov"), refs = pv.map((x) => R.doc(L.slug(x.key_usuario) + "_" + String(x.fecha_fin).slice(0, 10)));
        let nuevos = 0, sinTel = 0;
        for (let i = 0; i < refs.length; i += 300) {
            const parte = refs.slice(i, i + 300), ya = await db().getAll(...parte), b = db().batch();
            parte.forEach((ref, j) => {
                if (ya[j].exists) return;
                const x = pv[i + j], wa = L.telefonoWa(x.telefono, pais), datos = { cliente: L.nombreBonito(x.cliente), paquete: x.paquete || "", fecha_fin: String(x.fecha_fin).slice(0, 10), dias: Number(x.dias_restantes) };
                if (!wa) sinTel++;
                b.set(ref, Object.assign(datos, { key_usuario: x.key_usuario, sucursal: String(x.sucursal || "").trim(), telefono: x.telefono || null, wa: wa || null, mensaje: L.mensajeRenov(datos), estado: "pendiente", creado: fecha, fecha_on: ahoraISO() }));
                nuevos++;
            });
            await b.commit();
        }
        /* Los que vencieron sin que se apruebe el mensaje: se sacan de la cola. */
        const viejos = (await R.where("estado", "==", "pendiente").get()).docs.filter((d) => String(d.data().fecha_fin || "") < fecha);
        if (viejos.length) { const b = db().batch(); viejos.slice(0, 450).forEach((d) => b.update(d.ref, { estado: "vencio_sin_enviar" })); await b.commit(); }

        /* El envío por WhatsApp de lo que quedó en cola sale aparte, a las 9:00 (ver «recordatorio»). */

        /* V2: vencidos de los últimos 30 días → cola de su sucursal (sin pisar lo que armó la Jefa de ATC). */
        const ven = await F.vencidos(c.vencidos_dias), porSuc = {};
        ven.forEach((x) => { const s = String(x.sucursal || "").trim() || "Sin sucursal"; (porSuc[s] = porSuc[s] || []).push(x); });
        const COLA = col(pais, "com_cola"), ASIG = col(pais, "com_asignacion"), lote = ahoraISO(), hace30 = L.sumarDias(fecha, -30);
        let enCola = 0;
        for (const suc of Object.keys(porSuc)) {
            const l = porSuc[suc].sort((a, b) => String(b.fecha_fin).localeCompare(String(a.fecha_fin))).slice(0, c.cola_por_sucursal * 2);
            const ids = l.map((x) => String(x.key_usuario || "").replace(/\//g, "-").slice(0, 120)).filter(Boolean);
            if (!ids.length) continue;
            const yaC = await db().getAll(...ids.map((k) => COLA.doc(k))), yaA = await db().getAll(...ids.map((k) => ASIG.doc(k))), b = db().batch();
            let n = 0;
            l.forEach((x, i) => {
                if (n >= c.cola_por_sucursal || !ids[i]) return;
                const dc = yaC[i].exists ? yaC[i].data() : null, da = yaA[i].exists ? yaA[i].data() : null;
                if (dc && (Number(dc.estado) === 1 || String(dc.lote || "").slice(0, 10) >= hace30 || String(dc.fecha_tomado || "").slice(0, 10) >= hace30)) return;
                if (da && Number(da.estado) === 1) return;
                const datos = { cliente: L.nombreBonito(x.cliente), sucursal: suc, fecha_fin: String(x.fecha_fin).slice(0, 10) };
                b.set(COLA.doc(ids[i]), { sucursal: suc, orden: 100000 + i, tanda: 40, estado: 1, tomado_por: null, lote, nota_jefa: "Automático · vencidos de los últimos " + c.vencidos_dias + " días. Guion: " + L.GUION_VENCIDO,
                    cliente: datos.cliente, telefono: x.telefono || null, grupo: "auto", grupo_n: null, grupo_titulo: "Vencidos últimos " + c.vencidos_dias + " días (automático)",
                    dato: "Venció el " + L.corta(datos.fecha_fin) + (x.paquete ? " · " + x.paquete : ""), promo: null, mensaje: L.mensajeVencido(datos), campana_id: null, paquete_key: null,
                    paquete_nombre: x.paquete || null, correo: null, key_usuario_registro: "automatico" });
                n++;
            });
            if (n) await b.commit();
            enCola += n;
        }
        return { renovar_nuevos: nuevos, sin_telefono: sinTel, vencidos_a_cola: enCola };
    } finally { if (F.cerrar) F.cerrar(); }
}

/* Recordatorio de vencimientos por WhatsApp (ManyChat), a las 9:00 de cada país, sin que nadie abra nada.
   Si en Redes está encendido (mc_cfg/<pais>.auto), lo que está en la cola de renovaciones sale solo. No repite: un
   documento por vencimiento y 7 días sin repetir por teléfono. Deja el resultado en mc_corrida/<pais>_<fecha>, que es lo
   que muestra el semáforo de Redes (y lo que evita que el CRM lo vuelva a mandar). */
async function recordatorio(pais, fecha) {
    const P = L.PAISES[pais]; fecha = fecha || L.local(P.tz).fecha;
    const corrida = db().collection("mc_corrida").doc(pais + "_" + fecha), R = col(pais, "auto_renov");
    const mc = await db().collection("mc_cfg").doc(pais).get(); let a = {};
    try { a = JSON.parse((mc.exists && mc.data().auto) || "{}"); } catch (e) { a = {}; }
    if (!a.activo || !a.ns) return { apagado: true };
    if ((await corrida.get()).exists) return { ya_corrio: true };
    await corrida.set({ estado: "enviando", fecha: ahoraISO() });
    try {
        const pend = (await R.where("estado", "==", "pendiente").get()).docs.filter((d) => d.data().wa && String(d.data().fecha_fin || "") >= fecha).slice(0, 300);
        let r = { enviados: 0, repetidos: 0, errores: [] };
        if (pend.length) {
            const res = await MC.enviar(db(), { pais, flow_ns: a.ns, campana: "por-vencer", contactos: pend.map((d) => ({ nombre: d.data().cliente, telefono: d.data().wa })) }, "auto", {});
            if (res.status !== 200) throw new Error(res.error || "ManyChat no aceptó el envío");
            r = res.cuerpo;
            const mal = {}, no = {}; (r.errores || []).forEach((e) => { mal[e.nombre] = 1; }); (r.no_quieren || []).forEach((x) => { no[x] = 1; });
            const b = db().batch(); let n = 0;
            pend.forEach((d) => { if (mal[String(d.data().cliente || "").slice(0, 60)] || n >= 450) return; n++; const fuera = no[String(d.data().cliente || "").slice(0, 60)]; b.update(d.ref, { estado: fuera ? "descartado" : "enviado", canal: fuera ? null : "manychat-auto", enviado_por: "auto", fecha_envio: ahoraISO() }); });
            await b.commit();
        }
        const nErr = (r.errores || []).length;
        const texto = "Recordatorio de las 9:00: " + (r.enviados || 0) + " enviados" + (r.repetidos ? ", " + r.repetidos + " ya lo habían recibido" : "") + ((r.no_quieren || []).length ? ", " + r.no_quieren.length + " pidieron no recibir WhatsApp" : "") + (nErr ? ", " + nErr + " con error" : "") + ".";
        await corrida.set({ estado: "listo", fecha: ahoraISO(), enviados: r.enviados || 0, repetidos: r.repetidos || 0, errores: nErr, texto });
        return { enviados: r.enviados || 0, errores: nErr };
    } catch (e) {
        await corrida.set({ estado: "error", fecha: ahoraISO(), texto: ("No salió el recordatorio: " + String(e.message || e)).slice(0, 290) });
        throw e;
    }
}

/* A2 · caja contra banco (ayer). */
async function banco(pais, fecha) {
    const F = fuente(pais), P = L.PAISES[pais], c = await config(pais);
    fecha = fecha || L.sumarDias(L.local(P.tz).fecha, -1);
    if (!F.banco) { if (F.cerrar) F.cerrar(); return { sin_datos: true, aviso: "Paraguay todavía no carga los movimientos de banco en el ERP." }; }
    const v = await F.ventasSuc(fecha), m = await F.banco(fecha), dif = L.conciliar(v.filas || [], m, pais, c);
    const T = col(pais, "auto_tarea"), refs = dif.map((d) => T.doc("banco_" + fecha + "_" + L.slug(d.sucursal) + "_" + d.concepto));
    let nuevas = 0;
    if (refs.length) {
        const ya = await db().getAll(...refs), b = db().batch();
        refs.forEach((ref, i) => { if (ya[i].exists) return; nuevas++; b.set(ref, Object.assign({ tipo: "banco", fecha, estado: "pendiente", fecha_on: ahoraISO() }, dif[i])); });
        await b.commit();
    }
    return { diferencias: dif.length, nuevas };
}

/* P1 · entrenador del mes (mes anterior). */
async function entrenador(pais, mes) {
    const F = fuente(pais), P = L.PAISES[pais];
    mes = mes || L.mesAnterior(L.local(P.tz).mes);
    const ref = col(pais, "auto_entrenador").doc(mes);
    if (!F.instructores) {
        if (F.cerrar) F.cerrar();
        await ref.set({ mes, sin_datos: true, aviso: "Paraguay todavía no registra la asistencia por entrenador en el ERP: la propuesta automática se activa cuando la tenga.", generado: ahoraISO() });
        return { sin_datos: true };
    }
    const ant = L.mesAnterior(mes);
    const [a, b] = await Promise.all([F.instructores(mes + "-01", L.finDeMes(mes)), F.instructores(ant + "-01", L.finDeMes(ant))]);
    const s = L.puntajes(a, b);
    await ref.set({ mes, sucursales: s, generado: ahoraISO() });
    return { sucursales: Object.keys(s).length };
}

/* ======================= Avisos al teléfono (notificaciones del navegador, Firebase Cloud Messaging) =======================
   cm_push/<id> = { uid, pais, token, nombre, ua, fecha }: lo guarda cada director al tocar «Recibir avisos en este
   teléfono». El mandato (auto_cfg/<pais>.mandato) decide qué se avisa: push_alertas, push_manana, push_cierre. */
async function avisar(pais, tipo, titulo, cuerpo, ruta) {
    try {
        const c = await config(pais);
        if ((c.mandato || {})["push_" + tipo] === false) return 0;
        const q = await db().collection("cm_push").where("pais", "==", pais).get(), ds = q.docs.filter((d) => d.data().token);
        if (!ds.length) return 0;
        const link = SITIO + ruta.replace(/(#|$)/, pais === "paraguay" ? (ruta.indexOf("?") >= 0 ? "&" : "?") + "pais=paraguay$1" : "$1");
        const r = await admin.messaging().sendEach(ds.map((d) => ({ token: d.data().token,
            webpush: { notification: { title: String(titulo).slice(0, 120), body: String(cuerpo || "").slice(0, 900), icon: SITIO + "app/icono-192.png", tag: tipo + "_" + pais }, fcmOptions: { link } } })));
        const b = db().batch(); let malos = 0;
        r.responses.forEach((x, i) => { const cod = (x.error && x.error.code) || ""; if (!x.success && /not-registered|invalid-registration-token|invalid-argument/.test(cod)) { b.delete(ds[i].ref); malos++; } });
        if (malos) await b.commit();
        return r.successCount;
    } catch (e) { console.error("avisar", pais, tipo, e && e.message); return 0; }
}
async function avisarAlertas(pais, altas) {
    if (!altas || !altas.length) return 0;
    const P = L.PAISES[pais];
    return avisar(pais, "alertas", (altas.length === 1 ? "Alerta · " : altas.length + " alertas · ") + P.nombre, altas.slice(0, 4).map((a) => (a.etiqueta || (a.tipo === "caja" ? "Caja" : "Molinete")) + " · " + a.sucursal + ": " + a.texto).join("\n"), "automatizaciones.html#au-alertas");
}

/* 6 · Vigía. Sus alertas van con las demás (auto_alerta) y se cierran solas cuando dejan de aparecer. */
async function vigia(pais) {
    const F = fuente(pais), c = await config(pais), P = L.PAISES[pais], ahora = L.local(P.tz), errores = [];
    const seguro = async (fn) => { try { return await fn(); } catch (e) { if (e.sinConexion) throw e; errores.push(String(e.message).slice(0, 160)); return null; } };
    let lista = [];
    try {
        const hoy = await seguro(() => F.ventasDia(ahora.fecha));
        if (hoy) {
            const fechas = [7, 14, 21, 28].map((d) => L.sumarDias(ahora.fecha, -d)), pd = (await seguro(() => F.ventasPorDia(fechas[3], fechas[0]))) || {};
            lista = lista.concat(L.vigiaVentas({ total: hoy.total, n: hoy.n }, fechas.map((f) => pd[f] || 0), ahora, pais, c));
        }
        if (F.eliminados) {
            const [e, cf] = [await seguro(() => F.eliminados(ahora.fecha)), await seguro(() => F.cambios(ahora.fecha))];
            lista = lista.concat(L.vigiaControl(e || [], cf || [], ahora.fecha, pais, c));
        }
        if (F.cajasCerradas) { const cc = await seguro(() => F.cajasCerradas(ahora.fecha)); if (cc) lista = lista.concat(L.vigiaCajasCero(cc, ahora.fecha)); }
    } finally { if (F.cerrar) F.cerrar(); }
    const dec = await seguro(async () => (await col(pais, "cm_decision").where("estado", "==", "abierta").get()).docs.map((d) => Object.assign({ id: d.id }, d.data())));
    if (dec) lista = lista.concat(L.vigiaDecisiones(dec, ahora.fecha));
    /* Ventas y cajas van con las alertas de todos (auto_alerta); anulaciones, cambios de fecha y decisiones nombran a
       personas del equipo: van a auto_control, que solo ve Dirección. */
    const CONTROL = { "Anulaciones": 1, "Cambio de fecha": 1, "Decisión": 1 };
    const altas = [], r1 = await guardarVigia(col(pais, "auto_alerta"), lista.filter((a) => !CONTROL[a.etiqueta]), ahora, altas);
    const r2 = await guardarVigia(col(pais, "auto_control"), lista.filter((a) => CONTROL[a.etiqueta]), ahora, altas);
    await avisarAlertas(pais, altas);
    return { abiertas: lista.length, nuevas: r1.nuevas + r2.nuevas, resueltas: r1.resueltas + r2.resueltas, errores: errores.length };
}
async function guardarVigia(C, lista, ahora, altas) {
    const ts = ahoraISO(), ids = {}, b = db().batch();
    const refs = lista.map((a) => C.doc(a.id)), prev = refs.length ? await db().getAll(...refs) : [];
    let nuevas = 0, resueltas = 0;
    lista.forEach((a, i) => {
        ids[a.id] = 1;
        const antes = prev[i].exists ? prev[i].data() : null;
        if (!antes || antes.estado !== "abierta") { nuevas++; if (a.nivel === "alta") altas.push(a); b.set(refs[i], Object.assign({}, a, { estado: "abierta", fecha: ahora.fecha, primera: (antes && antes.primera) || ts, ultima: ts, resuelta: null })); }
        else b.set(refs[i], { texto: a.texto, nivel: a.nivel, etiqueta: a.etiqueta, estado: "abierta", ultima: ts, resuelta: null }, { merge: true });
    });
    (await C.where("estado", "==", "abierta").get()).forEach((d) => { if (!ids[d.id] && d.data().tipo === "vigia") { resueltas++; b.update(d.ref, { estado: "resuelta", resuelta: ts }); } });
    await b.commit();
    return { nuevas, resueltas };
}

/* 7 · Clientes en riesgo de no renovar. */
async function riesgoTarea(pais, fecha) {
    const F = fuente(pais), c = await config(pais), P = L.PAISES[pais];
    fecha = fecha || L.local(P.tz).fecha;
    const ref = col(pais, "auto_riesgo").doc(fecha);
    if (!F.sinAsistir) {
        if (F.cerrar) F.cerrar();
        await ref.set({ fecha, sin_datos: true, aviso: "Paraguay todavía no registra la asistencia en el ERP: sin eso no se puede saber quién dejó de venir. Se activa solo cuando la tenga.", generado: ahoraISO() });
        return { sin_datos: true };
    }
    const r = L.riesgo(await F.sinAsistir(c.riesgo_dias), pais);
    await ref.set(Object.assign({ fecha, dias: c.riesgo_dias, generado: ahoraISO() }, r));
    return { total: r.total, sucursales: Object.keys(r.por_sucursal).length };
}

/* 8 · Resumen de la mañana. */
async function manana(pais, fecha) {
    const F = fuente(pais), P = L.PAISES[pais];
    fecha = fecha || L.local(P.tz).fecha;
    const r = { fecha, pais, moneda: P.moneda }, errores = [];
    const seguro = async (fn) => { try { return await fn(); } catch (e) { if (e.sinConexion) throw e; errores.push(String(e.message).slice(0, 160)); return null; } };
    const ayer = L.sumarDias(fecha, -1), mes = ayer.slice(0, 7), mesAnt = L.mesAnterior(mes), diaN = +ayer.slice(8, 10);
    const finAnt = L.finDeMes(mesAnt), hastaAnt = mesAnt + "-" + String(Math.min(diaN, +finAnt.slice(8, 10))).padStart(2, "0");
    try {
        const ay = await seguro(() => F.ventasDia(ayer));
        if (ay) { const base = await seguro(() => F.ventasPorDia(L.sumarDias(ayer, -7), L.sumarDias(ayer, -7))); r.ayer = { fecha: ayer, total: Math.round(ay.total), n: ay.n, base: Math.round((base || {})[L.sumarDias(ayer, -7)] || 0) }; }
        const tot = await seguro(() => F.ventasTotal(mes + "-01", ayer)), ant = await seguro(() => F.ventasTotal(mesAnt + "-01", hastaAnt)), antMes = await seguro(() => F.ventasTotal(mesAnt + "-01", finAnt));
        if (tot != null) {
            const diasMes = +L.finDeMes(mes).slice(8, 10), pr = L.proyeccion(tot, ant, antMes, diaN, diasMes);
            r.mes = { mes, mes_ant: mesAnt, hasta: ayer, total: Math.round(tot), ant: Math.round(ant || 0), ant_mes: Math.round(antMes || 0), proyeccion: pr.valor, metodo: pr.metodo, cerrado: ayer === L.finDeMes(mes) };
        }
    } finally { if (F.cerrar) F.cerrar(); }
    const [al, ctl, ren, tar, dec, rg] = await Promise.all([col(pais, "auto_alerta").where("estado", "==", "abierta").get(), col(pais, "auto_control").where("estado", "==", "abierta").get(), col(pais, "auto_renov").where("estado", "==", "pendiente").get(),
        col(pais, "auto_tarea").where("estado", "==", "pendiente").get(), col(pais, "cm_decision").where("estado", "==", "abierta").get(), col(pais, "auto_riesgo").doc(fecha).get()]);
    r.alertas = al.size + ctl.size; r.renov = ren.size; r.banco = tar.size;
    const ds = dec.docs.map((d) => d.data()).filter((d) => d.vence);
    r.dec_vencidas = ds.filter((d) => String(d.vence).slice(0, 10) < fecha).length; r.dec_hoy = ds.filter((d) => String(d.vence).slice(0, 10) === fecha).length;
    if (rg.exists && !rg.data().sin_datos) r.riesgo = { total: rg.data().total, dias: rg.data().dias, por_sucursal: rg.data().por_sucursal || {} };
    else if (rg.exists) r.aviso_riesgo = "Clientes en riesgo: Paraguay todavía no registra la asistencia en el ERP.";
    if (errores.length) r.errores = errores;
    r.texto = L.textoManana(r, pais); r.generado = ahoraISO();
    await col(pais, "auto_manana").doc(fecha).set(r);
    await avisar(pais, "manana", "Buen día · " + P.nombre, r.texto, "automatizaciones.html#au-manana");
    return { ventas_ayer: r.ayer ? r.ayer.total : null, proyeccion: r.mes ? r.mes.proyeccion : null, errores: errores.length };
}

const FN = { basicas, cierre, alertas, renovaciones, recordatorio, banco, entrenador, vigia, riesgo: riesgoTarea, manana };
/* Corre una tarea y deja su estado en auto_estado/<pais> (lo ve la pantalla de Automatizaciones). */
async function correr(tarea, pais, arg) {
    const est = db().collection("auto_estado").doc(pais), ini = Date.now();
    try {
        const res = await FN[tarea](pais, arg);
        await est.set({ [tarea]: { ultima: ahoraISO(), ok: true, resumen: JSON.stringify(res).slice(0, 600), ms: Date.now() - ini, error: null } }, { merge: true });
        return res;
    } catch (e) {
        console.error("auto", tarea, pais, e && e.message);
        await est.set({ [tarea]: { ultima: ahoraISO(), ok: false, error: String((e && e.message) || e).slice(0, 300), ms: Date.now() - ini } }, { merge: true });
        throw e;
    }
}
/* Una sola vez por día (o mes): si el programador reintenta, no se repite. */
async function unaVez(pais, tarea, clave, fn) {
    const ref = db().collection("auto_estado").doc(pais);
    const ok = await db().runTransaction(async (tx) => { const d = (await tx.get(ref)).data() || {}; if ((d.hecho || {})[tarea] === clave) return false; tx.set(ref, { hecho: { [tarea]: clave } }, { merge: true }); return true; });
    if (ok) await fn().catch(() => {});
}
async function agenda(fechaReal) {
    for (const pais of Object.keys(L.PAISES)) {
        const h = L.local(L.PAISES[pais].tz, fechaReal), c = await config(pais), p = c.pausa || {};
        /* Antes que la cola de vencidos, para que nadie quede en los dos lados. */
        if (!p.basicas && h.hora >= 6 && h.hora <= 21) await correr("basicas", pais, h.hora === 6).catch(() => {});
        if (h.hora === 7) {
            if (!p.renovaciones) await unaVez(pais, "renovaciones", h.fecha, () => correr("renovaciones", pais, h.fecha));
            if (!p.banco) await unaVez(pais, "banco", h.fecha, () => correr("banco", pais));
            if (!p.riesgo) await unaVez(pais, "riesgo", h.fecha, () => correr("riesgo", pais, h.fecha));
            if (!p.manana) await unaVez(pais, "manana", h.fecha, () => correr("manana", pais, h.fecha));
        }
        /* Respaldo del recordatorio de las 9:00 (lo dispara «autoRecordatorio»): si esa vuelta no corrió, sale acá. */
        if (!p.renovaciones && h.hora >= 9 && h.hora <= 11) await unaVez(pais, "recordatorio", h.fecha, () => correr("recordatorio", pais, h.fecha));
        if (!p.vigia && h.hora >= c.vigia_desde && h.hora <= c.vigia_hasta) await correr("vigia", pais).catch(() => {});
        if (h.hora === 8 && h.dia === 1 && !p.entrenador) await unaVez(pais, "entrenador", h.mes, () => correr("entrenador", pais));
        if (h.hora === 22 && !p.cierre) await unaVez(pais, "cierre", h.fecha, () => correr("cierre", pais, h.fecha));
    }
}
async function vueltaRecordatorio(fechaReal) {
    for (const pais of Object.keys(L.PAISES)) {
        const h = L.local(L.PAISES[pais].tz, fechaReal), c = await config(pais);
        if (h.hora === 9 && !(c.pausa || {}).renovaciones) await unaVez(pais, "recordatorio", h.fecha, () => correr("recordatorio", pais, h.fecha));
    }
}
async function vueltaAlertas(fechaReal) {
    for (const pais of Object.keys(L.PAISES)) {
        const h = L.local(L.PAISES[pais].tz, fechaReal), c = await config(pais);
        if ((c.pausa || {}).alertas || h.hora < c.abre) continue;
        await correr("alertas", pais).catch(() => {});
    }
}

/* ======================= Pantalla: conectar, desconectar y «Correr ahora» (solo Dirección) ======================= */
async function quien(req, pais, listas) {
    const m = /^Bearer\s+(.+)$/.exec(String((req.get && req.get("authorization")) || ""));
    if (!m) return null;
    try {
        const t = await admin.auth().verifyIdToken(m[1]);
        if (t.cm !== 1 || !(Number(t.vence) > Date.now())) return null;
        const bo = t.tableros || [], py = t.tableros_py || [];
        if (listas && (pais === "paraguay" ? py : bo).indexOf("jefe_atc") >= 0 && require("./crm-niveles").de(t, pais, "atencion") > 2) return t;   // la Jefa de ATC solo puede volver a repartir las listas del día
        return (pais === "paraguay" ? py.indexOf("direccion") >= 0 || bo.indexOf("direccion") >= 0 : bo.indexOf("direccion") >= 0) ? t : null;
    } catch (e) { return null; }
}
async function atender(b, t) {
    const pais = b.pais === "paraguay" ? "paraguay" : "bolivia";
    if (b.accion === "conectar") {
        if (!/^[\w.~-]{8,2048}$/.test(String(b.code || "")) || !/^[\w.~-]{43,128}$/.test(String(b.verifier || "")) || !/^[\w.:-]{4,200}$/.test(String(b.client_id || ""))) return { status: 400, cuerpo: { error: "Faltan datos de la conexión." } };
        if (ORIGENES.every((o) => String(b.redirect_uri || "").indexOf(o + "/") !== 0)) return { status: 400, cuerpo: { error: "Dirección de vuelta no válida." } };
        const r = await fetch(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: formulario({ grant_type: "authorization_code", code: b.code, redirect_uri: b.redirect_uri, client_id: b.client_id, code_verifier: b.verifier, resource: MCP }) });
        if (!r.ok) return { status: 400, cuerpo: { error: "Calistenia no aceptó la conexión (" + r.status + "). Probá de nuevo." } };
        const d = await r.json();
        if (!d.refresh_token) return { status: 400, cuerpo: { error: "Calistenia no entregó una conexión permanente." } };
        await db().collection("srv_mcp").doc("bolivia").set({ client_id: b.client_id, refresh: d.refresh_token, access: d.access_token, vence: Date.now() + (Number(d.expires_in) || 900) * 1000, lock: 0, por: t.uid, fecha: ahoraISO() });
        await db().collection("auto_estado").doc("bolivia").set({ conexion: { conectado: true, por: t.nombre || t.uid, fecha: ahoraISO(), caida: null } }, { merge: true });
        return { status: 200, cuerpo: { ok: true } };
    }
    if (b.accion === "desconectar") {
        await db().collection("srv_mcp").doc("bolivia").set({ refresh: null, access: null, lock: 0 }, { merge: true });
        await db().collection("auto_estado").doc("bolivia").set({ conexion: { conectado: false, por: t.nombre || t.uid, fecha: ahoraISO() } }, { merge: true });
        return { status: 200, cuerpo: { ok: true } };
    }
    if (b.accion === "correr") {
        if (TAREAS.indexOf(b.tarea) < 0) return { status: 400, cuerpo: { error: "Tarea desconocida." } };
        try { return { status: 200, cuerpo: { ok: true, resultado: await correr(b.tarea, pais) } }; }
        catch (e) { return { status: e.sinConexion ? 409 : 500, cuerpo: { error: String(e.message || e).slice(0, 300) } }; }
    }
    /* Alertas de posibles robos: Dirección pide revisar las asistencias de un período (hasta 7 días por pedido). */
    if (b.accion === "robos_revisar") {
        const R = require("./robos")._internos, LR = require("./robos-logica");
        const desde = String(b.desde || ""), hasta = String(b.hasta || "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta) || hasta < desde || hasta > R.hoyBolivia() || LR.dias(desde, hasta).length > 7)
            return { status: 400, cuerpo: { error: "Elegí un período de hasta 7 días, que no pase de hoy." } };
        try { return { status: 200, cuerpo: await R.escanear(pais, desde, hasta) }; }
        catch (e) { return { status: e.codigo === "sin_datos" ? 400 : e.sinConexion ? 409 : 502, cuerpo: { error: String(e.message || e).slice(0, 300) } }; }
    }
    /* A las alertas que ya están guardadas les agrega quién tenía la caja abierta en cada registro. */
    if (b.accion === "robos_turnos") {
        const R = require("./robos")._internos, LR = require("./robos-logica"), desde = String(b.desde || ""), hasta = String(b.hasta || "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta) || hasta < desde || LR.dias(desde, hasta).length > 31) return { status: 400, cuerpo: { error: "Elegí un período de hasta un mes." } };
        try { return { status: 200, cuerpo: await R.turnos(pais, desde, hasta) }; }
        catch (e) { return { status: e.sinConexion ? 409 : 502, cuerpo: { error: String(e.message || e).slice(0, 300) } }; }
    }
    return { status: 400, cuerpo: { error: "Acción desconocida." } };
}

exports.auto = onRequest({ region: REGION, cors: ORIGENES, maxInstances: 2, timeoutSeconds: 300, memory: "512MiB" }, async (req, res) => {
    if (req.method !== "POST") return res.status(405).json({ error: "Usá POST." });
    const b = req.body || {}, t = await quien(req, b.pais, b.accion === "correr" && b.tarea === "basicas");
    if (!t) return res.status(403).json({ error: "Solo Dirección puede usar las automatizaciones." });
    try { const r = await atender(b, t); res.status(r.status).json(r.cuerpo); }
    catch (e) { console.error("auto", e); res.status(500).json({ error: "Error interno." }); }
});
exports.autoAgenda = onSchedule({ schedule: "30 * * * *", timeZone: "America/La_Paz", region: REGION, timeoutSeconds: 540, memory: "512MiB", retryCount: 1, maxInstances: 2 }, async () => { await agenda(new Date()); });
/* Recordatorio de vencimientos por WhatsApp: a las 9:00 en punto de cada país (la función corre cada hora en punto). */
exports.autoRecordatorio = onSchedule({ schedule: "0 * * * *", timeZone: "America/La_Paz", region: REGION, timeoutSeconds: 300, memory: "512MiB", retryCount: 1, maxInstances: 2 }, async () => { await vueltaRecordatorio(new Date()); });
exports.autoAlertas = onSchedule({ schedule: "5,20,35,50 * * * *", timeZone: "America/La_Paz", region: REGION, timeoutSeconds: 240, memory: "256MiB", retryCount: 0, maxInstances: 2 }, async () => { await vueltaAlertas(new Date()); });
exports._internos = { correr, agenda, vueltaAlertas, atender, acceso, clienteMcp, FN, avisar, fuente };
