/* Clases en línea: catálogo, permisos del entrenador, abono y transmisión, con Firestore, Cloudflare y el ERP simulados. */
const test = require("node:test"); const assert = require("node:assert");
const M = require("../functions/clase-online.js")._internos;
const S = require("../functions/cf-stream.js");

const AHORA = Date.UTC(2026, 11, 22, 15, 0, 0), H = 3600000, D = 24 * H;
const PROFE = "profe-key-0001", OTRO = "profe-key-0002", ALUMNO = "alumno-key-01";

function base() {
    const datos = {};
    const d = {
        datos,
        ahora: () => AHORA,
        ts: (m) => ({ _ms: m }),
        leer: async (c, id) => (datos[c] && datos[c][id] ? JSON.parse(JSON.stringify(datos[c][id])) : null),
        escribir: async (c, id, v) => { datos[c] = datos[c] || {}; datos[c][id] = Object.assign({}, datos[c][id] || {}, JSON.parse(JSON.stringify(v))); },
        desde: async (c, m) => Object.keys(datos[c] || {}).map((id) => Object.assign({ _id: id }, JSON.parse(JSON.stringify(datos[c][id])))).filter((x) => (x.inicio._ms || 0) >= m),
    };
    d.escribir("ol_entrenador", PROFE, { nombre: "Ana", habilitado: true });
    d.escribir("ol_entrenador", OTRO, { nombre: "Beto", habilitado: false });
    return d;
}
function nube(configurado, opciones) {
    const o = Object.assign({ videos: [] }, opciones), llamadas = [];
    return {
        llamadas, configurado, dominio: "customer-abc.cloudflarestream.com",
        async entrada(n) { llamadas.push(["entrada", n]); if (!configurado) throw S.falla(S.SIN_CUENTA, 503); return { uid: "live1", rtmps_url: "rtmps://live.cloudflare.com:443/live/", stream_key: "k3y+/=&x" }; },
        async firmar(uid) { llamadas.push(["firmar", uid]); return "TOK-" + uid; },
        async grabaciones(uid) { llamadas.push(["grabaciones", uid]); return o.videos; },
        hls(t) { return "https://customer-abc.cloudflarestream.com/" + t + "/manifest/video.m3u8"; },
    };
}
const erp = (paquetes) => ({ n: 0, async llamar(t, a) { this.n++; assert.equal(t, "ver_cliente"); return { cliente: { nombre: "X" }, paquetes_vigentes: paquetes[a.key_usuario] || [] }; } });
const clase = (extra) => Object.assign({ titulo: "Full body", descripcion: "", nivel: "Básico", inicio: AHORA + 2 * H, duracion_min: 45 }, extra);
async function programar(d, s, extra) { return (await M.atender({ accion: "programar", key_usuario: PROFE, clase: clase(extra) }, d, s, erp({}))).clase; }

test("catálogo: en vivo, próximas 14 días y grabadas de 30 días; abono del ERP según el texto del paquete", async () => {
    M.CACHE.clear();
    const d = base(), s = nube(true);
    const add = (id, v) => d.escribir("ol_clase", id, Object.assign({ titulo: id, entrenador: { key_usuario: PROFE, nombre: "Ana" }, duracion_min: 45 }, v));
    add("a".repeat(20), { estado: "programada", inicio: { _ms: AHORA + 3 * D } });
    add("b".repeat(20), { estado: "programada", inicio: { _ms: AHORA + 20 * D } });      // fuera de los 14 días
    add("c".repeat(20), { estado: "en_vivo", inicio: { _ms: AHORA - H } });
    add("d".repeat(20), { estado: "terminada", inicio: { _ms: AHORA - 5 * D }, video_uid: "v1", live_uid: "l1" });
    add("e".repeat(20), { estado: "cancelada", inicio: { _ms: AHORA + D } });
    add("f".repeat(20), { estado: "terminada", inicio: { _ms: AHORA - 40 * D }, video_uid: "v2" }); // más de 30 días
    await d.escribir("ol_config", "general", { texto_paquete: "Online" });
    const r = await M.atender({ accion: "catalogo", key_usuario: ALUMNO }, d, s, erp({ [ALUMNO]: [{ paquete: "Mensual Equipetrol", dias_restantes: 40 }, { paquete: "Clases ONLÍNE mes", dias_restantes: 12, fecha_fin: "2027-01-03" }] }));
    assert.deepEqual(r.clases.map((c) => c.id[0]), ["c", "a", "d"]);
    assert.equal(r.clases[2].grabacion, true);
    assert.deepEqual(Object.keys(r.clases[0]).sort(), ["descripcion", "duracion_min", "entrenador", "estado", "grabacion", "id", "inicio", "nivel", "titulo"]);
    assert.deepEqual(r.abono, { vigente: true, fecha_fin: "2027-01-03", dias_restantes: 12 });
    assert.equal(r.verifica_abono, true); assert.equal(r.soy_entrenador, false); assert.equal(r.configurado, true);
    const sin = await M.atender({ accion: "catalogo" }, d, nube(false), erp({}));
    assert.equal(sin.abono, null); assert.equal(sin.configurado, false); assert.equal(sin.clases.length, 3);
    const profe = await M.atender({ accion: "catalogo", key_usuario: PROFE }, d, s, erp({}));
    assert.equal(profe.soy_entrenador, true); assert.deepEqual(profe.abono, { vigente: false, fecha_fin: null, dias_restantes: 0 });
});

test("abono: fecha de fin calculada si el ERP no la trae, caché de 5 minutos y Paraguay sin verificar", async () => {
    M.CACHE.clear();
    assert.deepEqual(M.abonoDeFicha({ paquetes_vigentes: [{ paquete: "Online", dias_restantes: 10 }] }, "online", "2026-12-22"), { vigente: true, fecha_fin: "2027-01-01", dias_restantes: 10 });
    const e = erp({ [ALUMNO]: [{ paquete: "Online", dias_restantes: 3 }] });
    await M.abonoDe("bolivia", ALUMNO, "online", AHORA, e); await M.abonoDe("bolivia", ALUMNO, "online", AHORA + 60000, e);
    assert.equal(e.n, 1);
    assert.deepEqual(await M.abonoDe("paraguay", ALUMNO, "online", AHORA, e), { verifica: false, abono: null });
    const caido = { async llamar() { throw new Error("Falta conectar el servidor"); } };
    assert.deepEqual(await M.abonoDe("bolivia", "otro-alumno", "online", AHORA, caido), { verifica: true, abono: null, error: true });
});

test("permisos del entrenador: solo los habilitados programan y nadie toca la clase de otro", async () => {
    const d = base(), s = nube(true);
    await assert.rejects(M.atender({ accion: "programar", key_usuario: OTRO, clase: clase() }, d, s), { publico: M.NO_HABILITADO, estado: 403 });
    await assert.rejects(M.atender({ accion: "programar", key_usuario: "nadie-key-99", clase: clase() }, d, s), { estado: 403 });
    await assert.rejects(M.atender({ accion: "mis_clases" }, d, s), { estado: 401 });
    await assert.rejects(M.atender({ accion: "programar", key_usuario: "mal key!", clase: clase() }, d, s), /Usuario inválido/);
    const c = await programar(d, s);
    await d.escribir("ol_entrenador", OTRO, { habilitado: true });
    await assert.rejects(M.atender({ accion: "cancelar", key_usuario: OTRO, id: c.id }, d, s), { estado: 403, publico: "Esta clase es de otro entrenador." });
    await assert.rejects(M.atender({ accion: "transmitir", key_usuario: OTRO, id: c.id }, d, s), { estado: 403 });
    await assert.rejects(M.atender({ accion: "programar", key_usuario: OTRO, clase: clase({ id: c.id }) }, d, s), { estado: 403 });
    const mias = await M.atender({ accion: "mis_clases", key_usuario: OTRO }, d, s);
    assert.equal(mias.clases.length, 0);
});

test("programar valida y edita; cancelar no deja cancelar una clase en vivo", async () => {
    const d = base(), s = nube(true);
    const malas = [[{ titulo: "" }, /título/], [{ titulo: "x".repeat(81) }, /80/], [{ descripcion: "x".repeat(501) }, /500/], [{ nivel: "Experto" }, /Nivel/],
        [{ inicio: AHORA - 1 }, /todavía no pasó/], [{ inicio: AHORA + 61 * D }, /60 días/], [{ duracion_min: 5 }, /10 a 180/], [{ duracion_min: 200 }, /10 a 180/]];
    for (const [x, re] of malas) await assert.rejects(M.atender({ accion: "programar", key_usuario: PROFE, clase: clase(x) }, d, s), re);
    const c = await programar(d, s, { entrenador_nombre: "Ana Pérez" });
    assert.match(c.id, /^[a-f0-9]{20}$/); assert.equal(c.estado, "programada"); assert.equal(c.entrenador.nombre, "Ana Pérez"); assert.equal(c.inicio, AHORA + 2 * H);
    const e = (await M.atender({ accion: "programar", key_usuario: PROFE, clase: clase({ id: c.id, titulo: "Piernas" }) }, d, s)).clase;
    assert.equal(e.id, c.id); assert.equal(e.titulo, "Piernas"); assert.equal(e.estado, "programada");
    assert.equal((await M.atender({ accion: "mis_clases", key_usuario: PROFE }, d, s)).clases.length, 1);
    const c2 = await programar(d, s);
    assert.deepEqual(await M.atender({ accion: "cancelar", key_usuario: PROFE, id: c2.id }, d, s), { ok: true });
    assert.equal(d.datos.ol_clase[c2.id].estado, "cancelada");
    await assert.rejects(M.atender({ accion: "cancelar", key_usuario: PROFE, id: c2.id }, d, s), { estado: 409 });
    await M.atender({ accion: "transmitir", key_usuario: PROFE, id: c.id }, d, s);
    await assert.rejects(M.atender({ accion: "cancelar", key_usuario: PROFE, id: c.id }, d, s), { estado: 409, publico: /en vivo/ });
    await assert.rejects(M.atender({ accion: "programar", key_usuario: PROFE, clase: clase({ id: c.id }) }, d, s), { estado: 409 });
});

test("ver sin abono: 403; con abono o siendo el entrenador: enlace firmado de 3 horas", async () => {
    M.CACHE.clear();
    const d = base(), s = nube(true), c = await programar(d, s);
    await M.atender({ accion: "transmitir", key_usuario: PROFE, id: c.id }, d, s);
    const e = erp({ [ALUMNO]: [{ paquete: "Online mensual", dias_restantes: 5 }] });
    await assert.rejects(M.atender({ accion: "ver", key_usuario: "sin-abono-01", id: c.id }, d, s, e), { estado: 403, publico: M.SIN_ABONO });
    await assert.rejects(M.atender({ accion: "ver", id: c.id }, d, s, e), { estado: 403, publico: M.SIN_ABONO });
    const r = await M.atender({ accion: "ver", key_usuario: ALUMNO, id: c.id }, d, s, e);
    assert.deepEqual(r, { hls: "https://customer-abc.cloudflarestream.com/TOK-live1/manifest/video.m3u8", vence: AHORA + 3 * H, en_vivo: true });
    const p = await M.atender({ accion: "ver", key_usuario: PROFE, id: c.id }, d, s, erp({}));
    assert.equal(p.en_vivo, true);
    await assert.rejects(M.atender({ accion: "ver", key_usuario: "otro-alumno-2", id: c.id }, d, s, { async llamar() { throw new Error("caído"); } }), { estado: 503 });
});

test("ver en Paraguay: todavía no se puede verificar el abono", async () => {
    const d = base(), s = nube(true);
    d.datos.py_ol_clase = { ["a".repeat(20)]: { titulo: "x", estado: "en_vivo", live_uid: "l", entrenador: { key_usuario: PROFE }, inicio: { _ms: AHORA } } };
    await assert.rejects(M.atender({ accion: "ver", pais: "paraguay", key_usuario: ALUMNO, id: "a".repeat(20) }, d, s, erp({})), { estado: 403, publico: M.NO_VERIFICA });
    const r = await M.atender({ accion: "catalogo", pais: "paraguay", key_usuario: ALUMNO }, d, s, erp({}));
    assert.equal(r.verifica_abono, false); assert.equal(r.abono, null); assert.equal(r.clases.length, 1);
});

test("transmitir sin la cuenta de video: 503 y la clase sigue programada; catálogo y programar funcionan", async () => {
    const d = base(), s = nube(false), c = await programar(d, s);
    await assert.rejects(M.atender({ accion: "transmitir", key_usuario: PROFE, id: c.id }, d, s), { estado: 503, publico: S.SIN_CUENTA });
    assert.equal(d.datos.ol_clase[c.id].estado, "programada");
    await assert.rejects(M.atender({ accion: "ver", key_usuario: PROFE, id: c.id }, d, s), { estado: 503 });
    assert.equal(s.llamadas.length, 0);
    const real = S.crear({ cuenta: "", token: "", dominio: "" });
    assert.equal(real.configurado, false);
    await assert.rejects(real.entrada("x"), { estado: 503, publico: S.SIN_CUENTA });
    assert.equal(S.crear({ cuenta: "a".repeat(32), token: "pendiente", dominio: "customer-abc.cloudflarestream.com" }).configurado, false);
});

test("transmitir reutiliza la entrada; terminar guarda la grabación; el catálogo la busca si faltaba", async () => {
    const d = base(), s = nube(true, { videos: [] }), c = await programar(d, s);
    const t1 = await M.atender({ accion: "transmitir", key_usuario: PROFE, id: c.id }, d, s);
    const t2 = await M.atender({ accion: "transmitir", key_usuario: PROFE, id: c.id }, d, s);
    assert.equal(s.llamadas.filter((x) => x[0] === "entrada").length, 1);
    assert.equal(t1.stream_key, t2.stream_key); assert.equal(t1.estado, "en_vivo");
    assert.deepEqual(d.datos.ol_clase_priv[c.id], { rtmps_url: "rtmps://live.cloudflare.com:443/live/", stream_key: "k3y+/=&x" });
    assert.ok(!("stream_key" in d.datos.ol_clase[c.id]), "la clave nunca va en ol_clase");
    assert.deepEqual(await M.atender({ accion: "terminar", key_usuario: PROFE, id: c.id }, d, s), { ok: true, grabacion: false });
    assert.equal(d.datos.ol_clase[c.id].estado, "terminada");
    await assert.rejects(M.atender({ accion: "transmitir", key_usuario: PROFE, id: c.id }, d, s), { estado: 409 });
    const s2 = nube(true, { videos: [{ uid: "viejo", estado: "ready", creado: 1 }, { uid: "nuevo", estado: "ready", creado: 2 }, { uid: "proc", estado: "inprogress", creado: 3 }] });
    const r = await M.atender({ accion: "catalogo" }, d, s2, erp({}));
    assert.equal(d.datos.ol_clase[c.id].video_uid, "nuevo"); assert.equal(r.clases[0].grabacion, true);
});

test("larix_url: destino y nombre codificados, calidad 720p", () => {
    const u = S.larixUrl("rtmps://live.cloudflare.com:443/live/", "k3y+/=&x", "Piernas & glúteos");
    assert.ok(u.startsWith("larix://set/v1?conn[][url]="));
    const q = u.slice("larix://set/v1?".length).split("&");
    assert.equal(q.length, 5, "ningún & ni = del destino o del título rompe los parámetros");
    assert.equal(decodeURIComponent(q[0].split("=")[1]), "rtmps://live.cloudflare.com:443/live/k3y+/=&x");
    assert.equal(decodeURIComponent(q[1].split("=")[1]), "Piernas & glúteos");
    assert.deepEqual(q.slice(2), ["enc[vid][res]=1280x720", "enc[vid][fps]=30", "enc[vid][bitrate]=2500"]);
    assert.equal(S.larixUrl("rtmps://h/live", "k", ""), "larix://set/v1?conn[][url]=" + encodeURIComponent("rtmps://h/live/k") + "&conn[][name]=Clase%20en%20l%C3%ADnea&enc[vid][res]=1280x720&enc[vid][fps]=30&enc[vid][bitrate]=2500");
});

test("Cloudflare real (simulado): pide grabación automática y enlaces firmados", async () => {
    const pedidos = [];
    const f = async (u, o) => { pedidos.push({ u, o }); const r = u.endsWith("/live_inputs") ? { uid: "L", rtmps: { url: "rtmps://x/live/", streamKey: "K" } } : u.endsWith("/token") ? { token: "T" } : [{ uid: "V", status: { state: "ready" }, created: "2026-12-22T10:00:00Z" }]; return { ok: true, status: 200, json: async () => ({ success: true, result: r }) }; };
    const s = S.crear({ cuenta: "a".repeat(32), token: "tok", dominio: "customer-abc.cloudflarestream.com", fetch: f });
    assert.equal(s.configurado, true);
    assert.deepEqual(await s.entrada("bolivia-1 Clase"), { uid: "L", rtmps_url: "rtmps://x/live/", stream_key: "K" });
    const cuerpo = JSON.parse(pedidos[0].o.body);
    assert.deepEqual(cuerpo.recording, { mode: "automatic", requireSignedURLs: true });
    assert.equal(pedidos[0].o.headers.Authorization, "Bearer tok");
    assert.equal(await s.firmar("L", 10800), "T");
    assert.ok(JSON.parse(pedidos[1].o.body).exp > Date.now() / 1000 + 10000);
    assert.deepEqual(await s.grabaciones("L"), [{ uid: "V", estado: "ready", creado: Date.parse("2026-12-22T10:00:00Z") }]);
    const mal = S.crear({ cuenta: "a".repeat(32), token: "tok", dominio: "customer-abc.cloudflarestream.com", fetch: async () => ({ ok: false, status: 403, json: async () => ({ success: false, errors: [{ message: "no" }] }) }) });
    await assert.rejects(mal.firmar("L"), { estado: 502 });
});

test("sin la cuenta de video cargada: se publica igual; catálogo configurado=false y ver/transmitir/terminar 503", async () => {
    const d = base(); M.limpiarConfig();
    const viejo = { c: process.env.CF_STREAM_CUENTA, t: process.env.CF_STREAM_TOKEN, d: process.env.CF_STREAM_DOMINIO };
    delete process.env.CF_STREAM_CUENTA; delete process.env.CF_STREAM_TOKEN; delete process.env.CF_STREAM_DOMINIO;
    try {
        const cat = await M.atender({ accion: "catalogo" }, d, undefined, erp({}));
        assert.equal(cat.configurado, false);
        const c = (await M.atender({ accion: "programar", key_usuario: PROFE, clase: clase() }, d, undefined, erp({}))).clase;
        assert.equal((await M.atender({ accion: "mis_clases", key_usuario: PROFE }, d)).clases.length, 1);
        await assert.rejects(M.atender({ accion: "transmitir", key_usuario: PROFE, id: c.id }, d), { estado: 503, publico: S.SIN_CUENTA });
        await assert.rejects(M.atender({ accion: "ver", key_usuario: PROFE, id: c.id }, d), { estado: 503, publico: S.SIN_CUENTA });
        d.datos.ol_clase[c.id].estado = "en_vivo";
        await assert.rejects(M.atender({ accion: "ver", key_usuario: PROFE, id: c.id }, d), { estado: 503, publico: S.SIN_CUENTA });
        await assert.rejects(M.atender({ accion: "terminar", key_usuario: PROFE, id: c.id }, d), { estado: 503, publico: S.SIN_CUENTA });
        d.datos.ol_clase[c.id].estado = "programada";
        assert.deepEqual(await M.atender({ accion: "cancelar", key_usuario: PROFE, id: c.id }, d), { ok: true });
        /* Faltando uno de los 3 datos sigue sin configurar; con los 3 en ol_config/cloudflare queda lista (pasados 5 minutos de caché). */
        await d.escribir("ol_config", "cloudflare", { cuenta: "a".repeat(32), token: "tok", dominio: "" }); M.limpiarConfig();
        assert.equal((await M.atender({ accion: "catalogo" }, d)).configurado, false);
        await d.escribir("ol_config", "cloudflare", { dominio: "customer-abc.cloudflarestream.com" }); M.limpiarConfig();
        assert.equal((await M.atender({ accion: "catalogo" }, d)).configurado, true);
        assert.deepEqual(await M.configVideo(d, AHORA), { cuenta: "a".repeat(32), token: "tok", dominio: "customer-abc.cloudflarestream.com" });
    } finally {
        M.limpiarConfig();
        if (viejo.c != null) process.env.CF_STREAM_CUENTA = viejo.c; if (viejo.t != null) process.env.CF_STREAM_TOKEN = viejo.t; if (viejo.d != null) process.env.CF_STREAM_DOMINIO = viejo.d;
    }
});

test("sesión: con token manda el servidor: si no coincide con lo que dice la app, se ignora (o 401 exigiendo)", async () => {
    M.CACHE.clear(); M.SESION.clear();
    const d = base(), s = nube(true);
    const ver = async (t) => (t === "tok-profe" ? PROFE : null);
    const r = await M.atender({ accion: "programar", key_usuario: PROFE, token_sesion: "tok-profe", clase: clase() }, d, s, erp({}), ver);
    assert.equal(r.clase.entrenador.key_usuario, PROFE);
    // La app dice ser OTRO pero el token es de PROFE (token viejo): en transición se ignora el token...
    // (actúa como OTRO, que no es entrenador habilitado: no como PROFE)
    const o = await M.atender({ accion: "catalogo", key_usuario: OTRO, token_sesion: "tok-profe" }, d, s, erp({}), ver);
    assert.equal(o.soy_entrenador, false);
    // ...y exigiendo el token, se rechaza.
    await d.escribir("ol_config", "general", { exigir_token: true });
    await assert.rejects(M.atender({ accion: "mis_clases", key_usuario: OTRO, token_sesion: "tok-profe" }, d, s, erp({}), ver), (e) => e.estado === 401);
    // Sin key_usuario, vale el del token.
    const m = await M.atender({ accion: "mis_clases", token_sesion: "tok-profe" }, d, s, erp({}), ver);
    assert.ok(Array.isArray(m.clases));
    // Token inválido (exigiendo): 401.
    await assert.rejects(M.atender({ accion: "mis_clases", key_usuario: PROFE, token_sesion: "malo" }, d, s, erp({}), ver), (e) => e.estado === 401);
});

test("sesión: sin token se acepta el key_usuario (transición) salvo con exigir_token", async () => {
    M.CACHE.clear(); M.SESION.clear();
    const d = base(), s = nube(true);
    const r = await M.atender({ accion: "mis_clases", key_usuario: PROFE }, d, s, erp({}));
    assert.ok(Array.isArray(r.clases));
    await d.escribir("ol_config", "general", { exigir_token: true });
    await assert.rejects(M.atender({ accion: "mis_clases", key_usuario: PROFE }, d, s, erp({})), (e) => e.estado === 401);
    // El catálogo sigue abierto aunque se exija el token.
    const c = await M.atender({ accion: "catalogo", key_usuario: PROFE }, d, s, erp({}));
    assert.ok(Array.isArray(c.clases));
});

test("sesión: si el servidor no responde, en transición sigue como antes y exigiendo da 503", async () => {
    M.CACHE.clear(); M.SESION.clear();
    const d = base(), s = nube(true);
    const caido = async () => { throw new Error("timeout"); };
    const r = await M.atender({ accion: "mis_clases", key_usuario: PROFE, token_sesion: "x" }, d, s, erp({}), caido);
    assert.ok(Array.isArray(r.clases));
    await d.escribir("ol_config", "general", { exigir_token: true });
    await assert.rejects(M.atender({ accion: "mis_clases", key_usuario: PROFE, token_sesion: "x" }, d, s, erp({}), caido), (e) => e.estado === 503);
});
