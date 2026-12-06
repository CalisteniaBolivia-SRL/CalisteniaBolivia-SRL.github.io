/* Fábrica de contenido del Estudio creativo: lógica pura (qué se rehace en una corrección, reparto de tiempos, plantilla). */
const test = require("node:test"); const assert = require("node:assert");
let F, P;
try { F = require("../functions/creativo-fabrica.js")._internos; P = require("../functions/creativo-plantilla.js"); } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
const sinDeps = { skip: !F && "faltan las dependencias de functions/ (npm ci)" };
const tipos = (x) => x.map((p) => p.tipo + (p.i != null ? p.i : "")).join(",");
const G = { tipo: "grafica", titular: "Volvé hoy", apoyo: "Tu barra te espera", cta: "Escribinos", texto: "a", bloques: [] };
const V = { tipo: "video", titular: "Volvé", apoyo: "", cta: "Escribinos", texto: "a", bloques: [{ texto_pantalla: "Uno", voz: "Hola qué tal" }, { texto_pantalla: "Dos", voz: "Volvé esta semana" }, { texto_pantalla: "Tres", voz: "Escribinos" }] };
const clip = { ruta: "x.mp4", tipo: "video/mp4" }, foto = { ruta: "x.jpg", tipo: "image/jpeg" };

test("pieza nueva: gráfica = fondo + plantilla; video con clips no genera escenas", sinDeps, () => {
  assert.equal(tipos(F.planear({ media: [] }, G, null, false)), "fondo,grafica");
  assert.equal(tipos(F.planear({ media: [clip] }, V, null, false)), "voz,musica,montaje");
  assert.equal(tipos(F.planear({ media: [] }, V, null, false)), "voz,musica,escena0,escena1,escena2,montaje");
  assert.equal(tipos(F.planear({ media: [clip], sonido: "original" }, V, null, false)), "musica,montaje");
});
test("corrección: se rehace solo lo que cambió", sinDeps, () => {
  assert.equal(tipos(F.planear({ media: [] }, Object.assign({}, G, { texto: "otro texto" }), G, false)), "");
  assert.equal(tipos(F.planear({ media: [] }, Object.assign({}, G, { apoyo: "Plan mensual Bs 250" }), G, false)), "grafica");
  assert.equal(tipos(F.planear({ media: [] }, G, G, true)), "fondo,grafica");
  assert.equal(tipos(F.planear({ media: [foto] }, G, G, true)), "", "con foto real no se inventa otra");
  const v2 = JSON.parse(JSON.stringify(V)); v2.bloques[1].texto_pantalla = "Bs 250 el mes";
  assert.equal(tipos(F.planear({ media: [clip] }, v2, V, false)), "montaje");
  v2.bloques[1].voz = "El mes a doscientos cincuenta";
  assert.equal(tipos(F.planear({ media: [clip] }, v2, V, false)), "voz,montaje");
});
test("el tipo no cambia en una corrección y se respeta lo pedido", sinDeps, () => {
  const j = { titulo: "t", tipo: "video", titular: "a", apoyo: "", cta: "", texto_publicacion: "x", hashtags: [], prompt_fondo: "", prompt_musica: "", bloques: [{ texto_pantalla: "a", voz: "b", plano: "c" }], supuestos: [] };
  assert.equal(F.ordenar(j, { copy: { tipo: "grafica" } }).tipo, "grafica");
  assert.equal(F.ordenar(j, { tipo_pedido: "auto", media: [] }).tipo, "video");
  assert.equal(F.ordenar(Object.assign({}, j, { tipo: "grafica" }), { tipo_pedido: "auto", media: [clip] }).tipo, "video");
  assert.equal(F.ordenar(j, { tipo_pedido: "grafica", media: [] }).bloques.length, 0);
});
test("tiempos por bloque suman la duración de la voz", sinDeps, () => {
  const d = F.repartir(V.bloques, 12);
  assert.equal(d.length, 3); assert.ok(Math.abs(d.reduce((a, b) => a + b, 0) - 12) < 0.1); assert.ok(d.every((x) => x >= 1.6));
});
test("subtítulo: mayúsculas, sin llaves, última línea en rojo de marca", sinDeps, () => {
  const s = F.subtitulo("Tu barra te {está} esperando", 3);
  assert.ok(s.includes("TU BARRA TE ESTÁ")); assert.ok(!/\{está\}/i.test(s)); assert.ok(s.includes("\\c&H1306E3&"));
  assert.equal(F.subtitulo("", 3), "");
});
test("plantilla: el titular largo baja de tamaño y nunca pasa de 4 líneas; zonas seguras en 9:16", sinDeps, () => {
  const corto = P.maqueta({ titular: "Volvé hoy", apoyo: "", cta: "Escribinos" }, "4:5");
  const largo = P.maqueta({ titular: "Esta semana dos por uno en el plan mensual para todos los que vuelven a entrenar", apoyo: "Solo hasta el sábado", cta: "Escribinos por WhatsApp" }, "4:5");
  assert.ok(largo.tamT < corto.tamT); assert.ok(largo.pos.titular.lineas.length <= 4); assert.ok(largo.arribaTexto > 250, "no pisa el logo");
  const h = P.maqueta({ titular: "Volvé hoy", cta: "Escribinos" }, "9:16");
  assert.ok(h.pos.cta.y <= 1920 - 330);
});
test("vista: no expone rutas internas ni la cola", sinDeps, () => {
  const v = F.vista("abc", { estado: "pendiente", pais: "bolivia", copy: G, archivos: { feed: { url: "https://x/feed", ruta: "creativo/secreto" }, fondo: { ruta: "r", real: true } }, media: [foto], cola: { pasos: [{}, {}], i: 0 } });
  assert.equal(v.archivos.feed.url, "https://x/feed"); assert.ok(!JSON.stringify(v).includes("secreto")); assert.equal(v.foto_real, true); assert.deepEqual(v.paso, [1, 2]);
});

/* ---------- publicador automático ---------- */
const resp = (cuerpo, ok) => Promise.resolve({ ok: ok !== false, status: ok === false ? 401 : 200, json: () => Promise.resolve(cuerpo) });
test("publicador: el pedido de Ayrshare sale como reel con tapa (video) o imagen (gráfica)", sinDeps, () => {
  const v = F.pedidoAyrshare({ texto: "t", redes: ["instagram", "facebook", "youtube"], video: "https://x/v.mp4", tapa: "https://x/t.jpg", titulo: "Promo" });
  assert.equal(v.isVideo, true); assert.deepEqual(v.mediaUrls, ["https://x/v.mp4"]);
  assert.equal(v.instagramOptions.reels, true); assert.equal(v.instagramOptions.coverUrl, "https://x/t.jpg");
  assert.equal(v.faceBookOptions.reels, true); assert.equal(v.youTubeOptions.shorts, true);
  const g = F.pedidoAyrshare({ texto: "t", redes: ["instagram"], imagen: "https://x/f.jpg" });
  assert.deepEqual(g.mediaUrls, ["https://x/f.jpg"]); assert.equal(g.isVideo, undefined); assert.equal(g.instagramOptions, undefined);
});
test("publicador: guarda el id y el link de cada red, y avisa la que falló", sinDeps, async () => {
  let pedido;
  const traer = (u, o) => { pedido = { u, o }; return resp({ postIds: [{ status: "success", id: "178999", postUrl: "https://www.instagram.com/p/abc/", platform: "instagram" }], errors: [{ status: "error", message: "Página sin permiso", platform: "facebook" }] }); };
  const r = await F.publicarUna({ proveedor: "ayrshare", clave: "K", perfil: "P" }, { redes: ["instagram", "facebook", "tiktok"], texto: "t", imagen: "https://x/f.jpg" }, traer);
  assert.equal(pedido.o.headers.Authorization, "Bearer K"); assert.equal(pedido.o.headers["Profile-Key"], "P");
  assert.deepEqual(JSON.parse(pedido.o.body).platforms, ["instagram", "facebook"], "una gráfica no se manda a TikTok");
  assert.deepEqual(r.ids, { instagram: "178999" }); assert.equal(r.links.instagram, "https://www.instagram.com/p/abc/");
  assert.equal(r.fallas.facebook, "Página sin permiso"); assert.match(r.fallas.tiktok, /solo acepta video/);
});
test("publicador: probar la clave devuelve las redes vinculadas o un error claro", sinDeps, async () => {
  assert.deepEqual(await F.redesAyrshare({ clave: "K" }, () => resp({ activeSocialAccounts: ["Instagram", "facebook", "gmb"] })), ["instagram", "facebook"]);
  await assert.rejects(F.redesAyrshare({ clave: "mala" }, () => resp({}, false)), /no aceptó la clave/);
});

/* ---------- Meta directo ---------- */
const ctas = () => Promise.resolve([{ id: "IG1", red: "instagram", nombre: "@cali", token: "T", api: "facebook", publica: true }, { id: "PG1", red: "facebook", nombre: "Cali", token: "T", api: "facebook", publica: true }]);
const pubMeta = { proveedor: "meta", cuentas: { instagram: { id: "IG1", nombre: "@cali" }, facebook: { id: "PG1", nombre: "Cali" } } };
test("Meta directo: gráfica a Instagram (contenedor → publicar) y a la página, con id y enlace", sinDeps, async () => {
  const pasos = [];
  const traer = (u, o) => { const c = o.body ? Object.fromEntries(new URLSearchParams(o.body)) : null; pasos.push([o.method, u.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+/, ""), c]);
    if (/IG1\/media$/.test(u)) return resp({ id: "C1" }); if (/\/C1\?/.test(u)) return resp({ status_code: pasos.filter((p) => /C1\?/.test(p[1])).length < 2 ? "IN_PROGRESS" : "FINISHED" });
    if (/media_publish$/.test(u)) return resp({ id: "M9" }); if (/\/M9\?/.test(u)) return resp({ permalink: "https://www.instagram.com/p/xyz/" });
    if (/PG1\/photos$/.test(u)) return resp({ id: "F1", post_id: "PG1_77" }); return resp({ error: { message: "ruta inesperada " + u } }, false); };
  const r = await F.publicarUna(pubMeta, { pais: "bolivia", redes: ["instagram", "facebook", "tiktok"], texto: "hola", imagen: "https://x/f.jpg" }, traer, { cuentas: ctas, esperar: () => Promise.resolve() });
  assert.deepEqual(r.ids, { instagram: "M9", facebook: "PG1_77" });
  assert.equal(r.links.instagram, "https://www.instagram.com/p/xyz/"); assert.equal(r.links.facebook, "https://www.facebook.com/PG1_77");
  assert.match(r.fallas.tiktok, /a mano/);
  assert.deepEqual(pasos[0][2], { image_url: "https://x/f.jpg", caption: "hola" }); assert.equal(pasos.filter((p) => /media_publish/.test(p[1]))[0][2].creation_id, "C1");
});
test("Meta directo: video sale como reel con tapa; si falta el permiso lo dice claro y la otra red sale igual", sinDeps, async () => {
  let reel;
  const traer = (u, o) => { const c = o.body ? Object.fromEntries(new URLSearchParams(o.body)) : null;
    if (/IG1\/media$/.test(u)) { reel = c; return resp({ id: "C1" }); } if (/\/C1\?/.test(u)) return resp({ status_code: "FINISHED" }); if (/media_publish$/.test(u)) return resp({ id: "M9" }); if (/\/M9\?/.test(u)) return resp({ permalink: "https://www.instagram.com/reel/r/" });
    return resp({ error: { code: 200, message: "(#200) Permissions error" } }, false); };
  const r = await F.publicarUna(pubMeta, { pais: "bolivia", redes: ["instagram", "facebook"], texto: "t", video: "https://x/v.mp4", tapa: "https://x/t.jpg", titulo: "Promo" }, traer, { cuentas: ctas, esperar: () => Promise.resolve() });
  assert.equal(reel.media_type, "REELS"); assert.equal(reel.cover_url, "https://x/t.jpg"); assert.equal(r.ids.instagram, "M9");
  assert.match(r.fallas.facebook, /falta el permiso para publicar/);
});
test("Meta directo: sin cuenta elegida para una red, esa red queda como falla y no se publica en otra cuenta", sinDeps, async () => {
  const r = await F.publicarUna({ proveedor: "meta", cuentas: {} }, { pais: "bolivia", redes: ["instagram"], texto: "t", imagen: "https://x/f.jpg" }, () => { throw new Error("no debe llamar a Meta"); }, { cuentas: ctas });
  assert.deepEqual(r.ids, {}); assert.match(r.fallas.instagram, /No hay cuenta/);
});
