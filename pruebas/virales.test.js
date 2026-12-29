/* «Virales»: filtros, puntaje, tope de gasto, permiso del autor, tareas y resultados. Datos inventados; no llama a ninguna red. */
const test = require("node:test"), assert = require("node:assert");
const L = require("../functions/virales-logica.js");
let V; try { V = require("../functions/virales.js")._internos; } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
const con = { skip: !V && "faltan las dependencias de functions/ (npm ci)" };
const T0 = Date.parse("2026-12-29T09:00:00Z"), D = 86400000;   // 05:00 en Bolivia
const tk = (id, autor, dias, vistas, mas) => Object.assign({ aweme_id: String(id), desc: "video de prueba numero " + id, create_time: (T0 - dias * D) / 1000, author: { unique_id: autor }, statistics: { play_count: vistas, digg_count: Math.round(vistas / 20), comment_count: 50, share_count: 20 }, video: { duration: 12000, origin_cover: { url_list: ["https://p16.tiktokcdn.com/a"] }, play_addr: { url_list: ["https://v16.tiktokcdn.com/v"] } } }, mas);
const ig = (cod, autor, dias, mas) => Object.assign({ shortcode: cod, caption: "reel de prueba " + cod, taken_at: new Date(T0 - dias * D).toISOString(), video_duration: 15, like_count: 900, comment_count: 30, is_video: true, owner: { username: autor }, thumbnail_src: "https://scontent.cdninstagram.com/t" }, mas);

test("normaliza las dos redes y deja en null lo que la red no da", () => {
  const a = L.deTikTok(tk(1234567, "ana", 2, 1000)), b = L.deInstagram(ig("ABCDE1", "beto", 2, { like_count: -1 }));
  assert.equal(a.duracion, 12); assert.equal(a.enlace, "https://www.tiktok.com/@ana/video/1234567"); assert.equal(a.publicado, T0 - 2 * D);
  assert.equal(b.vistas, null); assert.equal(b.compartidos, null); assert.equal(b.likes, null, "me gusta ocultos: sin dato, no -1");
  assert.equal(L.deTikTok({}), null); assert.equal(L.deInstagram(null), null);
});
test("filtra en el servidor: viejos, anuncios, repetidos, sin fecha y ya usados", () => {
  const l = [tk(1000001, "a", 3, 10), tk(1000001, "a", 3, 10), tk(1000002, "a", 45, 10), tk(1000003, "a", 1, 10, { is_ad: true }), tk(1000004, "a", 1, 10, { desc: "promo #ad" }), tk(1000005, "a", 1, 10, { create_time: null }), tk(1000006, "a", 1, 10), tk(1000007, "a", 1, 10, { desc: "aprendé #addidos" })].map(L.deTikTok);
  const r = L.filtrar(l, { ahora: T0, dias: 30, vistos: ["tt_1000006"] });
  assert.deepEqual(r.videos.map((v) => v.id), ["tt_1000001", "tt_1000007"]); assert.deepEqual(r.quitados, { anuncio: 2, repetido: 1, viejo: 1, sin_fecha: 1, ya_estaba: 1, no_video: 0 });
});
test("el mismo video resubido por otra cuenta cuenta una sola vez", () => {
  const x = [tk(1000001, "a", 3, 10, { desc: "Cómo sacar tu primera dominada en casa" }), tk(1000002, "b", 2, 10, { desc: "cómo sacar tu primera dominada en casa #gym" })].map(L.deTikTok);
  assert.equal(L.filtrar(x, { ahora: T0 }).videos.length, 1);
});
test("puntaje: pesa más superar la mediana de la cuenta que tener muchas vistas", () => {
  const p = (vistas, mediana) => L.puntaje({ vistas, likes: vistas * 0.05, comentarios: 0, compartidos: 0, publicado: T0 - 5 * D }, { ahora: T0, mediana, facilidad: 60 }).total;
  assert.ok(p(200000, 5000) > p(900000, 800000)); assert.ok(p(1e9, 1) <= 100);
});
test("sin mediana no inventa: queda «sin dato», avisa qué falta y vale menos", () => {
  const v = { vistas: 200000, likes: 20000, comentarios: 100, compartidos: null, publicado: T0 - 2 * D }, sin = L.puntaje(v, { ahora: T0, mediana: null, facilidad: 90 }), conM = L.puntaje(v, { ahora: T0, mediana: 7000, facilidad: 90 });
  assert.equal(sin.multiplo, null); assert.deepEqual(sin.faltan, ["multiplo"]); assert.ok(sin.total < conM.total); assert.equal(conM.multiplo, 28.6);
  assert.equal(L.puntaje({}, { ahora: T0 }).total, null);
  assert.equal(L.medianaCuenta([1, 2, 3, 4].map((n) => ({ id: "x" + n, vistas: n }))), null, "con 4 videos no hay mediana seria");
  assert.equal(L.medianaCuenta([1, 2, 3, 4, 5, 900].map((n) => ({ id: "x" + n, vistas: n })), "x900"), 3, "no se compara contra sí mismo");
});
test("elige los mejores sin repetir autor", () => {
  const v = (a, t) => ({ plataforma: "tiktok", autor: a, puntaje: { total: t } });
  assert.deepEqual(L.elegir([v("a", 50), v("A", 90), v("b", 70), v("c", null)], 5).map((x) => x.puntaje.total), [90, 70]);
});
test("transcripción: subtítulos con tiempos, texto sin tiempos y video sin voz", () => {
  const t = L.transcripcion({ transcript: "WEBVTT\n\n00:00:00.120 --> 00:00:01.840\nHola gente\n\n00:01:02.000 --> 00:01:03.500\n<b>Chau</b>" });
  assert.deepEqual(t.frases, [{ inicio: 0.12, fin: 1.84, texto: "Hola gente" }, { inicio: 62, fin: 63.5, texto: "Chau" }]); assert.equal(t.origen, "subtitulos");
  assert.equal(L.transcripcion({ transcripts: [{ text: "hola" }] }).con_tiempos, false); assert.equal(L.transcripcion({ transcripts: [{ text: null }] }), null); assert.equal(L.transcripcion({ transcript: null }), null);
});
test("cortes y cuadros: el gancho de cerca y nunca más del máximo", () => {
  assert.deepEqual(L.tramos([2, 2.1, 5], 10), [[0, 2], [2, 5], [5, 10]]);
  const i = L.instantes(L.tramos(Array.from({ length: 80 }, (_, n) => n + 1), 90), 90, 40); assert.equal(i.length, 40); assert.deepEqual(i.slice(0, 7), [0, 0.5, 1, 1.5, 2, 2.5, 3]); assert.ok(i[39] > 80);
  assert.ok(L.instantes([[0, 1.2]], 1.2, 40).every((x) => x < 1.2));
});
test("detecta frases copiadas y cierra siempre con el logo del país", () => {
  assert.equal(L.copiado(["Mirá, así se hace una dominada perfecta hoy"], "asi se hace una dominada perfecta").length, 1); assert.equal(L.copiado(["Subí la barra al pecho"], "otra cosa muy distinta que no se parece").length, 0);
  const e = L.cerrarConLogo(L.cerrarConLogo([{ inicio: 0, fin: 8 }], "bolivia"), "paraguay"); assert.equal(e.length, 2); assert.equal(e[1].texto_pantalla, "Calistenia Company Paraguay"); assert.equal(e[1].fin, 10);
});
test("resultados: mide en su ventana y lo que se pasó queda sin dato", () => {
  const h = (n) => L.porMedir({ publicado: T0 - n * 3600000, medidas: {} }, T0);
  assert.equal(h(5).medir, null); assert.equal(h(25).medir, "h24"); assert.deepEqual(h(80), { medir: "h72", tarde: ["h24"] }); assert.deepEqual(h(400), { medir: null, tarde: ["h24", "h72", "d7"] });
});
test("formatos: ajusta el puntaje recién con 3 medidos y como mucho 15 %", () => {
  const t = (formato, v) => ({ estado: "publicado", formato, resultado: { medidas: { d7: { vistas: v } } } });
  const f = L.formatos([t("humor", 9e6), t("humor", 9e6), t("humor", 9e6), t("reto", 100), t("reto", 120)]);
  assert.equal(f[0].formato, "humor"); assert.ok(f.every((x) => x.ajuste >= 0.85 && x.ajuste <= 1.15)); assert.equal(f[1].ajuste, 1);
});
test("ajustes: limpia cuentas, hashtags y límites", () => {
  const c = L.config({ palabras: ["GYM ", "gym", ""], hashtags: ["#Muscle Up"], cuentas_tiktok: ["https://www.tiktok.com/@Ana.Fit?x=1", "<script>"], tope_usd: -5, por_dia: 99 });
  assert.deepEqual([c.palabras, c.hashtags, c.cuentas_tiktok, c.tope_usd, c.por_dia], [["gym"], ["muscleup"], ["ana.fit"], 60, 10]);
  assert.equal(L.config({ tope_usd: 0 }).tope_usd, 0); assert.equal(L.config(null).palabras.length, 8); assert.equal(L.config(null).activo, false);
  assert.equal(L.enlacePropio("javascript:alert(1)"), null); assert.equal(L.enlacePropio("https://tiktok.com.malo.com/@a/video/1234567"), null); assert.equal(L.enlacePropio("https://www.instagram.com/calis/reel/ABC_def1/?igsh=1").id, "ig_ABC_def1");
});

/* ---------- motor con base de datos y redes de mentira ---------- */
const INC = Symbol("inc"), clon = (x) => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
function base() {
  const m = new Map(), poner = (o, k, v) => { if (v && v[INC] != null) o[k] = (o[k] || 0) + v[INC]; else o[k] = clon(v); };
  const doc = (c, id) => { const k = c + "/" + id, ref = { id, crudo: () => JSON.stringify(m.get(k)),
    get: async () => ({ id, ref, exists: m.has(k), data: () => clon(m.get(k)) }),
    set: async (d, o) => { const x = o && o.merge ? m.get(k) || {} : {}; Object.keys(d).forEach((q) => { assert.notStrictEqual(d[q], undefined, "Firestore no acepta undefined: " + q); poner(x, q, d[q]); }); m.set(k, x); },
    update: async (d) => { assert.ok(m.has(k)); const x = m.get(k); Object.keys(d).forEach((q) => { const p = q.split("."); let o = x; p.slice(0, -1).forEach((n) => { o = o[n] = o[n] || {}; }); poner(o, p[p.length - 1], d[q]); }); } }; return ref; };
  const q = (c, f, ord, lim) => ({ where: (a, _, v) => q(c, (d) => f(d) && d[a] === v, ord, lim), select: () => q(c, f, ord, lim), orderBy: (a) => q(c, f, a, lim), limit: (n) => q(c, f, ord, n),
    get: async () => { let l = [...m.keys()].filter((k) => k.startsWith(c + "/") && f(m.get(k))); if (ord) l.sort((a, b) => (m.get(a)[ord] < m.get(b)[ord] ? 1 : -1)); if (lim) l = l.slice(0, lim); return { docs: l.map((k) => { const r = doc(c, k.slice(c.length + 1)); return { id: r.id, ref: r, data: () => clon(m.get(k)) }; }) }; } });
  return { m, collection: (c) => Object.assign(q(c, () => true), { doc: (id) => doc(c, id) }), runTransaction: async (fn) => { for (;;) { const w = [], leidos = []; const r = await fn({ get: async (x) => { const s = await x.get(); leidos.push([x, JSON.stringify(s.data())]); return s; }, set: (x, d, o) => w.push(() => x.set(d, o)), update: (x, d) => w.push(() => x.update(d)) });
    if (leidos.some(([x, v]) => x.crudo() !== v)) continue; await Promise.all(w.map((f) => f())); return r; } } };
}
const ANALISIS = { escenas: [{ inicio: 0, fin: 3, plano: "medio", camara: "fija", accion: "salta a la barra", corte: "seco" }, { inicio: 3, fin: 12, plano: "general", camara: "paneo", accion: "hace dominadas", corte: "fin" }], texto_pantalla: [{ inicio: 0, fin: 3, texto: "WAIT FOR IT" }], gancho: { que_pasa: "salta", tipo: "intriga", por_que: "sorprende" }, estructura: "a", ritmo: "b", remate: "c", audio: "d", formato: "reto" };
const GUION = { titulo: "Reto", escenas: [{ inicio: 0, fin: 3, plano: "medio", accion: "salta", dialogo: "¿Te animás?", texto_pantalla: "MIRÁ" }, { inicio: 3, fin: 12, plano: "general", accion: "dominadas", dialogo: "Dale, una más", texto_pantalla: "" }], ganchos: ["a", "b", "c", "d"], descripcion: "Vení", hashtags: ["calistenia", "#gym"], personas: "1", equipo: ["celular"], tiempo_grabacion: "20 min", riesgo: { hay: false, aviso: "", version_segura: "" } };
function armar(o) {
  o = o || {}; const db = base(), llamadas = [], reloj = { t: T0 };
  const sc = async (ruta, p) => {
    llamadas.push(ruta); if (o.sc) { const r = await o.sc(ruta, p); if (r) return r; }
    const c = { credits_charged: 1, credits_remaining: 500 };
    if (ruta === "/v1/tiktok/search/keyword") return { ...c, search_item_list: [1, 2, 3, 4].map((n) => ({ aweme_info: tk(1000000 + n, "tiktoker" + n, n, 100000 * n) })) };
    if (ruta === "/v3/tiktok/profile/videos") return { ...c, aweme_list: [1, 2, 3, 4, 5, 6].map((n) => tk(9000000 + n, p.handle, 40, 5000)) };
    if (ruta === "/v1/instagram/user/reels") return { ...c, items: [1, 2, 3, 4, 5, 6].map((n) => ig("OTRO" + n + n, p.handle, 40, { play_count: 3000 })).concat(ig("REEL" + p.handle.slice(-1) + "X", p.handle, 2, { play_count: 90000 })) };
    if (/instagram.*search/.test(ruta)) return { ...c, [ruta.includes("reels") ? "reels" : "posts"]: [1, 2, 3].map((n) => ig("REEL" + n + "X", "insta" + n, 2)) };
    if (ruta === "/v2/tiktok/video") return { ...c, aweme_detail: tk(o.nuestro || 1000001, "x", 1, 7777) };
    if (ruta === "/v1/instagram/post") return { ...c, data: { xdt_shortcode_media: ig("REEL1X", "insta1", 2, { video_play_count: 5 }) } };
    if (ruta.includes("transcript")) return ruta.includes("instagram") ? { ...c, transcripts: [{ text: "look at this" }] } : { ...c, transcript: "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nlook at this crazy move right now" };
    throw new Error("ruta inesperada " + ruta);
  };
  const ia = async (x) => { llamadas.push("ia"); if (o.ia) { const r = await o.ia(x); if (r) return r; } const uso = { input_tokens: 10000, output_tokens: 2000 }, modelo = "claude-opus-5-5";
    if (x.esquema === V.E_CLASIFICAR) return { modelo, uso, json: { videos: x.contenido.filter((c) => /<video/.test(c.text || "")).map((_, i) => ({ n: i + 1, sirve: true, publicidad: false, facilidad: 80, motivo: "una toma", formato: "reto" })) } };
    return { modelo, uso, json: clon(x.esquema === V.E_ANALISIS ? ANALISIS : GUION) }; };
  const medios = { miniatura: async () => Buffer.from("jpg"), mirar: async () => ({ duracion: 12, tramos: [[0, 3], [3, 12]], cuadros: [{ s: 0, jpg: "aa" }] }), guardar: async (ruta) => ({ ruta, url: "https://x/" + ruta }) };
  return { db, llamadas, reloj, m: V.crear({ db, sc, ia, medios, ahora: () => reloj.t, incr: (n) => ({ [INC]: n }) }) };
}
const DIR = { nombre: "Ana Ejemplo", es_admin: true }, ASIG = { responsable: "Beto Ejemplo", fecha_limite: "2027-01-05" };

test("día completo: busca, elige 5, analiza y escribe; Paraguay va aparte y no paga dos veces la búsqueda", con, async () => {
  const x = armar(), r = await x.m.buscar("bolivia", "Ana"); assert.equal(r.elegidos, 5); assert.equal(r.estado, "lista");
  const t = await x.m.analizar("bolivia", r.ids[0]); assert.equal(t.escenas.at(-1).texto_pantalla, "Calistenia Company Bolivia"); assert.equal(t.guion.ganchos.length, 3); assert.equal(t.ia.estado, "listo");
  const ini = x.llamadas.length, p = await x.m.buscar("paraguay", "Ana"); assert.equal(p.elegidos, 5); assert.deepEqual(x.llamadas.slice(ini), ["ia"], "Paraguay reutiliza las búsquedas del día");
  const tp = await x.m.analizar("paraguay", r.ids[0]); assert.equal(tp.escenas.at(-1).texto_pantalla, "Calistenia Company Paraguay");
  assert.ok(x.db.m.has("viral_tarea/" + r.ids[0]) && x.db.m.has("py_viral_tarea/" + r.ids[0]));
  const g = (await x.m.tablero("bolivia")).gasto; assert.ok(g.usd > 0 && Math.abs(g.usd - g.ia - g.fuente) < 1e-9); assert.equal(g.creditos_quedan, 500);
  const otra = await x.m.buscar("bolivia", "Ana"); assert.ok(!otra.ids || otra.ids.every((i) => !r.ids.includes(i)), "no repite los que ya estaban");
});
test("si Instagram falla, sigue TikTok y el error queda a la vista", con, async () => {
  const x = armar({ sc: async (r) => { if (/instagram/.test(r)) throw Object.assign(new Error("ScrapeCreators devolvió un error (500)."), { publico: true, codigo: 502 }); } });
  const r = await x.m.buscar("bolivia"); assert.equal(r.elegidos, 4); assert.equal(r.fuentes.instagram.bien, 0); assert.ok(r.fallas.every((f) => f.red === "instagram")); assert.equal(r.fallas.length, 16);
});
test("si la IA no puede juzgar la facilidad, queda sin dato y la búsqueda sigue", con, async () => {
  const x = armar({ ia: async () => { throw new Error("caída"); } }), r = await x.m.buscar("bolivia"); assert.equal(r.elegidos, 5);
  const t = (await x.m.tablero("bolivia")).tareas[0]; assert.equal(t.facilidad, null); assert.ok(t.puntaje.faltan.includes("facilidad"));
});
test("tope de gasto: al llegar no llama a nadie más y avisa", con, async () => {
  const x = armar(); await x.m.accion("bolivia", { accion: "config", config: { tope_usd: 0 } }, DIR);
  await assert.rejects(x.m.buscar("bolivia"), /tope de gasto/); assert.equal(x.llamadas.length, 0); assert.equal((await x.m.tablero("bolivia")).gasto.pausado, true);
  const y = armar(); const r = await y.m.buscar("bolivia"); const g = (await y.m.tablero("bolivia")).gasto.usd; await y.m.accion("bolivia", { accion: "config", config: { tope_usd: g + 0.1 } }, DIR); const n = y.llamadas.filter((l) => l === "ia").length;
  await assert.rejects(y.m.analizar("bolivia", r.ids[0]), (e) => e.tope === true); assert.equal(y.llamadas.filter((l) => l === "ia").length, n); assert.equal((await y.m.accion("bolivia", { accion: "tarea", id: r.ids[0] }, DIR)).ia.estado, "pausado");
});
test("sin créditos corta la búsqueda en vez de insistir", con, async () => {
  const x = armar({ sc: async () => { throw Object.assign(new Error("ScrapeCreators se quedó sin créditos"), { publico: true, codigo: 502, corta: true }); } });
  await assert.rejects(x.m.buscar("bolivia"), /sin créditos/); assert.ok(x.llamadas.length <= 6); assert.equal((await x.m.tablero("bolivia")).corrida.estado, "error");
});
test("el texto original solo sale como guion con permiso cargado, y al quitarlo vuelve el propio", con, async () => {
  const x = armar(), id = (await x.m.buscar("bolivia")).ids.find((i) => /^tt/.test(i)), a = (c) => x.m.accion("bolivia", Object.assign({ id }, c), DIR); await a({ accion: "analizar" });
  await assert.rejects(a({ accion: "original", usar: true }), /permiso del autor/); await assert.rejects(a({ accion: "permiso", tipo: "image/png", datos: Buffer.from("<html>").toString("base64") }), /JPG, PNG o PDF/);
  await a({ accion: "permiso", tipo: "application/pdf", nombre: "ok.pdf", datos: Buffer.from("%PDF-1.4 x").toString("base64") }); const o = await a({ accion: "original", usar: true });
  assert.equal(o.escenas[0].dialogo, "look at this crazy move right now"); assert.equal(o.escenas.at(-1).es_logo, true);
  assert.equal((await a({ accion: "permiso_quitar" })).escenas[0].dialogo, "¿Te animás?");
});
test("si el guion copia al original se rehace solo; si vuelve a copiar, no se guarda", con, async () => {
  let n = 0; const copia = Object.assign({}, GUION, { descripcion: "look at this crazy move right now amigos" }), ia = (veces) => async (o) => o.esquema === V.E_GUION && ++n <= veces ? { json: clon(copia), modelo: "claude-opus-5-5", uso: {} } : null;
  const x = armar({ ia: ia(1) }), id = (await x.m.buscar("bolivia")).ids.find((i) => /^tt/.test(i)); assert.equal((await x.m.analizar("bolivia", id)).guion.descripcion, "Vení"); assert.equal(n, 2);
  n = 0; const y = armar({ ia: ia(9) }), id2 = (await y.m.buscar("bolivia")).ids.find((i) => /^tt/.test(i)); await assert.rejects(y.m.analizar("bolivia", id2), /demasiado parecido/); assert.equal(y.db.m.get("viral_tarea/" + id2).guion, undefined);
});
test("tarea: aprobar, mover, comentar, publicar y medir a las 24 h", con, async () => {
  const x = armar({ nuestro: 5555555 }), id = (await x.m.buscar("bolivia")).ids[0], a = (c) => x.m.accion("bolivia", Object.assign({ id }, c), DIR);
  await assert.rejects(a({ accion: "aprobar", ...ASIG, sucursal: "Cristo" }), /guion/); await a({ accion: "analizar" });
  await assert.rejects(a({ accion: "mover", estado: "grabando" }), /aprobá/); await assert.rejects(a({ accion: "aprobar", ...ASIG, sucursal: "Multiplaza" }), /sucursal/);
  assert.equal((await a({ accion: "aprobar", ...ASIG, sucursal: "Cristo" })).estado, "por_hacer"); await a({ accion: "mover", estado: "grabando" }); await assert.rejects(a({ accion: "mover", estado: "publicado" }));
  assert.equal((await a({ accion: "comentar", texto: "Hola" })).comentarios[0].autor, "Ana Ejemplo"); assert.equal((await a({ accion: "lista", escena: 1, lista: true })).listas[1], true);
  const p = await a({ accion: "publicar", enlace: "https://www.tiktok.com/@calis/video/5555555" }); assert.equal(p.estado, "publicado"); assert.equal(p.resultado.publicado, T0 - D);
  x.reloj.t = T0 + 3600000; await x.m.medirTodo("bolivia"); assert.equal(x.db.m.get("viral_tarea/" + id).resultado.medidas.h24.vistas, 7777);
});
test("ajustes: solo Dirección o Administración", con, async () => {
  const x = armar(); await assert.rejects(x.m.accion("bolivia", { accion: "config", config: {} }, { nombre: "Caro Ejemplo", es_admin: false }), (e) => e.codigo === 403);
});
test("tarea diaria: apagada no gasta; prendida corre a las 05:00 una sola vez", con, async () => {
  const x = armar(), fin = T0 + 9e6; await x.m.hora(fin); assert.equal(x.llamadas.length, 0);
  await x.m.accion("bolivia", { accion: "config", config: { activo: true } }, DIR); x.reloj.t = T0 - 3600000; await x.m.hora(fin); assert.equal(x.llamadas.length, 0, "a las 04:00 todavía no");
  x.reloj.t = T0; await x.m.hora(fin); const l = [...x.db.m.entries()].filter(([k]) => k.startsWith("viral_tarea/")); assert.equal(l.length, 5); assert.ok(l.every(([, d]) => d.guion)); assert.ok(![...x.db.m.keys()].some((k) => k.startsWith("py_viral_tarea")));
  const n = x.llamadas.length; x.reloj.t = T0 + 3600000; await x.m.hora(fin); assert.equal(x.llamadas.length, n, "a las 06:00 no repite");
});
test("solo baja archivos de los servidores de las redes", con, async () => {
  for (const h of ["metadata.google.internal", "tiktokcdn.com.malo.com", "localhost", "malotiktok.com"]) assert.ok(!V.PERMITIDO.test(h), h); for (const h of ["v16.tiktokcdn-us.com", "v45.tiktokcdn-eu.com", "scontent-lga3-2.cdninstagram.com", "x.supabase.co"]) assert.ok(V.PERMITIDO.test(h), h);
  await assert.rejects(V.descargar("http://metadata.google.internal/x", 10), /no permitida/);
});
