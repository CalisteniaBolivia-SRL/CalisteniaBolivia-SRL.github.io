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
