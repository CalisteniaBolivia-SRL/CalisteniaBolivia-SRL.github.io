/* «Dónde abrir en una ciudad» (dashboard/ciudades-logica.js) con una ciudad inventada: centro comercial al este, campo al oeste. */
const test = require("node:test"), assert = require("node:assert");
const C = require("../dashboard/ciudades-logica.js");
const g = C.malla(-10, -60, 5);
const en = (kmE, kmN) => ({ lat: -10 + kmN / 111.32, lon: -60 + kmE / (111.32 * Math.cos(10 * Math.PI / 180)) });
let semilla = 7; const azar = () => (semilla = semilla * 16807 % 2147483647) / 2147483647;

/* Gente en todos lados menos en la franja oeste; más cerca del polo comercial (3 km al este). */
function tif() {
  const w = 100, h = 100, v = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = x / 10 - 5, n = 5 - y / 10; v[y * w + x] = e < -3.5 ? 0 : 20 + 60 * Math.exp(-(Math.pow(e - 3, 2) + n * n) / 3); }
  return { w, h, v };
}
function osm() {
  semilla = 7; const el = [], pon = (p, tags) => el.push(Object.assign({ tags }, p));
  for (let i = 0; i < 40; i++) pon(en(3 + azar() * 2 - 1, azar() * 2 - 1), { amenity: "fast_food", name: "Marca " + "ABCDE"[i % 5] + "x" });
  for (let i = 0; i < 200; i++) pon(en(3 + azar() * 3 - 1.5, azar() * 3 - 1.5), { shop: "clothes", name: "Local suelto " + i });
  for (let i = 0; i < 60; i++) pon(en(azar() * 8 - 3.5, azar() * 8 - 4), { shop: "clothes", name: "Barrio " + i });
  pon(en(3, 0), { leisure: "fitness_centre", name: "Gimnasio Uno" });
  el.push({ tags: { highway: "primary", name: "Avenida Inventada" }, geometry: [en(3, -4), en(3, 4)] });
  return { elements: el };
}
const A = C.medir(g, tif(), osm(), []);

test("los cuadros van y vuelven, y fuera de la zona dan -1", () => {
  const i = C.celdaDe(g, -10.01, -60.01); assert.ok(i > 0); const c = C.centro(g, i); assert.strictEqual(C.celdaDe(g, c.lat, c.lon), i);
  assert.ok(C.metros(c, { lat: -10.01, lon: -60.01 }) < 180); assert.strictEqual(C.celdaDe(g, 0, 0), -1);
});
test("cadenas: repetidas sí; nombres genéricos y locales sueltos no", () => {
  const x = (n, k) => Object.assign({ tags: { shop: "supermarket", name: n } }, en(k, 0));
  const L = C.lugares({ elements: [x("Súper Norte", 0), x("Super Norte", 1), x("SUPER NORTE", 2), x("Tienda", 0), x("Tienda", 1), x("Tienda", 2), x("Único", 3)] });
  assert.strictEqual(L.cadenas.length, 3); assert.ok(L.cadenas.every((c) => /norte/i.test(c.n)));
});
test("gimnasios: el mismo cargado dos veces cuenta uno y los nuestros no son competencia", () => {
  const y = (n, k) => Object.assign({ tags: { leisure: "fitness_centre", name: n } }, en(k, 0));
  assert.deepStrictEqual(C.lugares({ elements: [y("Fuerza", 0), y("Fuerza", 0.02), y("Calistenia Bolivia", 1), y("Otro", 2)] }).gimnasios.map((q) => q.n), ["Fuerza", "Otro"]);
});
test("la mejor zona cae en el polo comercial y ninguna en el campo", () => {
  const t = C.mejores(A, C.puntuar(A, "equilibrado"), 10); assert.ok(C.metros(t[0], en(3, 0)) < 1600);
  const campo = en(-4.7, 0).lon; assert.ok(t.every((z) => z.lon > campo && z.nota >= 0 && z.nota <= 100));
  for (let i = 0; i < t.length; i++) for (let j = 0; j < i; j++) assert.ok(C.metros(t[i], t[j]) >= 1500);
});
test("aprende dónde abren las cadenas mejor que el azar", () => { assert.ok(A.ojo.ok); assert.ok(A.ojo.acierto > 0.75, String(A.ojo.acierto)); });
test("cerca de una sucursal propia la nota baja y la ficha lo avisa", () => {
  const p = Object.assign({ n: "Prueba" }, en(3, 0)), B = C.medir(g, tif(), osm(), [p]), i = C.celdaDe(g, p.lat, p.lon), nb = C.puntuar(B, "equilibrado");
  assert.ok(nb[i] < C.puntuar(A, "equilibrado")[i] * 0.5); assert.ok(C.ficha(B, nb, p).contra.some((x) => /sucursal Prueba/.test(x)));
  assert.strictEqual(C.puntuar(B, "equilibrado", true)[i], C.puntuar(A, "equilibrado")[i]);
});
test("los pesos de cada modo suman 100 y la ficha fuera de la zona no existe", () => {
  Object.values(C.MODOS).forEach((m) => assert.strictEqual(Object.values(m.p).reduce((a, b) => a + b), 100));
  assert.strictEqual(C.ficha(A, C.puntuar(A, "hueco"), { lat: 0, lon: 0 }), null);
});
test("acierto y relación en casos conocidos", () => {
  assert.strictEqual(C.acierto([0.1, 0.2, 0.8, 0.9], [0, 0, 1, 1]), 1); assert.strictEqual(C.acierto([0.5, 0.5], [0, 1]), 0.5);
  assert.ok(Math.abs(C.relacion([1, 2, 3, 4, 5], [5, 4, 3, 2, 1]) + 1) < 1e-9); assert.strictEqual(C.relacion([1, 2], [1, 2]), null);
});
test("sin ciudad suficiente avisa en vez de inventar", () => { assert.throws(() => C.medir(g, { w: 10, h: 10, v: new Float32Array(100) }, { elements: [] }, []), /radio más grande/); });
