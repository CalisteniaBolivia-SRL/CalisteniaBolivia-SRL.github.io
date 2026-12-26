/* Plan de expansión: la cuenta del que compra y la revisión. Números inventados. */
const test = require("node:test"), assert = require("node:assert"), P = require("../dashboard/plan-expansion-logica.js");
const K = { precio: 900, cuota: 100, regalia: 10, marketing: 0, meta: 10 };
const plata = (n) => "USD " + Math.round(n);
const base = (o) => Object.assign({ k: K, valor: P.valor([{ n: "A", venta: 300, costo: 100 }], K), tipo: { pct: 30, gana: 270 }, s: { costo: 900, meses_venta: 3, crowd_pct: 50 }, modelo: { ingresos: 300 }, numeros: [{ nombre: "Regalía", ok: true }], hoy: { ingreso: 1000, resultado: 50, interes: 50 }, migra: { sedes: 1, cobra: 30, gasta: 20 }, gastoFranq: 5, vacios: [] }, o);
const niv = (l, id) => (l.find((x) => x.id === id) || {}).nivel;

test("una sucursal: lo que queda, en cuánto se recupera y lo que puede valer", () => {
  const r = P.sede({ n: "A", venta: 200, costo: 80 }, K);
  assert.deepStrictEqual([r.paga, r.queda, r.meses, r.vale, r.cumple], [20, 100, 10, 1000, true]);
  assert.strictEqual(r.necesita, 200);   // vendiendo justo eso recupera justo en la meta
  assert.strictEqual(P.sede({ venta: 199, costo: 80 }, K).cumple, false);
});
test("si pierde nunca recupera; sin costo no se inventa", () => {
  const a = P.sede({ venta: 100, costo: 95 }, K); assert.strictEqual(a.meses, null); assert.strictEqual(a.vale, 0); assert.strictEqual(a.cumple, false);
  const b = P.sede({ venta: 100, costo: null }, K); assert.strictEqual(b.queda, null); assert.strictEqual(b.cumple, null);
  assert.strictEqual(P.sede({ venta: 100, costo: 10 }, { regalia: 10 }).cumple, null);   // sin precio
});
test("el fondo de marketing también lo paga el comprador", () => assert.strictEqual(P.sede({ venta: 100, costo: 0 }, Object.assign({}, K, { marketing: 2 })).paga, 12));
test("todas juntas: ordena, promedia solo las que tienen costo y suma lo que valen", () => {
  const v = P.valor([{ n: "chica", venta: 100, costo: 95 }, { n: "grande", venta: 300, costo: 85 }, { n: "sin", venta: 200, costo: null }, { n: "cerrada", venta: 0, costo: 5 }], K);
  assert.deepStrictEqual(v.lista.map((x) => x.n), ["grande", "sin", "chica"]);
  assert.deepStrictEqual([v.conCosto, v.cumplen, v.promedio.venta, v.promedio.costo, v.pide, v.vale], [2, 1, 200, 90, 2000, 1850]);
  assert.strictEqual(P.valor([], K).promedio, null);
});
test("el mismo dato en varios lugares: perdona el redondeo, marca lo distinto", () => {
  assert.ok(P.igual(100, [{ donde: "a", v: 100.5 }, { donde: "b", v: null }]).ok);
  assert.deepStrictEqual(P.igual(10, [{ donde: "a", v: 6 }, { donde: "b", v: 10 }]).mal.map((x) => x.donde), ["a"]);
  assert.strictEqual(P.igual(100, [{ donde: "a", v: 0 }]).ok, false);
});
test("la revisión: con todo sano no marca nada mal", () => {
  const l = P.revision(base(), plata); assert.strictEqual(l.filter((x) => x.nivel !== "bien").length, 0, JSON.stringify(l)); assert.strictEqual(niv(l, "comprador"), "bien");
});
test("la revisión: marca cada problema", () => {
  const v = P.valor([{ n: "A", venta: 120, costo: 100 }], K);
  const l = P.revision(base({ valor: v, tipo: { pct: 5, gana: 45 }, s: { costo: 900, meses_venta: 0, crowd_pct: 100 }, modelo: { ingresos: 400 }, numeros: [{ nombre: "Regalía", ok: false }], hoy: { ingreso: 100, resultado: -5, interes: 40 }, migra: { sedes: 1, cobra: 10, gasta: 20 }, gastoFranq: 0, vacios: ["Movilidad"] }), plata);
  ["comprador", "margen", "promesa", "numeros", "interes", "resultado", "migracion", "central"].forEach((id) => assert.strictEqual(niv(l, id), "mal", id));
  ["plazo", "propio", "central0", "atender"].forEach((id) => assert.strictEqual(niv(l, id), "pulir", id));
});
test("la revisión: país sin costo de obra, sin precio y sin costos por sucursal", () => {
  const l = P.revision(base({ k: { precio: 0, cuota: 0, meta: 36 }, valor: P.valor([{ n: "A", venta: 10, costo: null }], K), s: { costo: 0 }, hoy: null, migra: null }), plata);
  assert.strictEqual(niv(l, "precio"), "mal"); assert.strictEqual(niv(l, "costo"), "mal"); assert.strictEqual(niv(l, "margen"), undefined);
});
test("las ventas infladas se avisan aunque falten los costos", () => {
  const l = P.revision(base({ venta: 100, modelo: { ingresos: 200 }, valor: P.valor([{ n: "A", venta: 100, costo: null }], K) }), plata); assert.strictEqual(niv(l, "promesa"), "mal");
});
test("una sucursal nueva que viene subiendo no cuenta como venta inflada", () => {
  const l = P.revision(base({ venta: 100, reciente: 190, modelo: { ingresos: 200 } }), plata); assert.strictEqual(niv(l, "promesa"), undefined);
});
test("sucursal modelo: el tope de la obra deja la ganancia y paga los intereses", () => {
  const C = require("../dashboard/construir-logica.js"), s = { crowd_pct: 100, tasa: 20, meses_obra: 3, meses_venta: 3, deja: 0 }, o = P.obraMax(1000, s);
  const r = C.cuenta(Object.assign({ costo: o, precio: 1000, cuota: 0, regalia: 0, venta_mes: 0 }, s)); assert.ok(Math.abs(r.pct - P.GANAR) < 0.01, r.pct);
  assert.strictEqual(P.obraMax(0, s), 0);
});
test("sucursal modelo en la revisión: bien si aguanta el precio, pulir si no", () => {
  assert.strictEqual(niv(P.revision(base({ elegida: P.sede({ n: "A", venta: 300, costo: 100 }, K) }), plata), "elegida"), "bien");
  assert.strictEqual(niv(P.revision(base({ elegida: P.sede({ n: "A", venta: 150, costo: 100 }, K) }), plata), "elegida"), "pulir");
  assert.strictEqual(niv(P.revision(base(), plata), "elegida"), undefined);
});
test("qué punto conviene: a más obra civil, más precio y más ventas; coincide con el tope de la obra", () => {
  const s = { crowd_pct: 100, tasa: 20, meses_obra: 3, meses_venta: 0 }, l = P.puntos(5000, 10000, s, K, 100);
  assert.deepStrictEqual(l.map((x) => x.civil), [2000, 4000, 6000, 8000, 10000, 12000]); assert.strictEqual(l[0].total, 7000);
  l.forEach((x, i) => { assert.ok(Math.abs(P.obraMax(x.pide, s) - x.total) < 0.02); if (i) assert.ok(x.venta > l[i - 1].venta); });
  const y = P.sede({ venta: l[2].venta + 0.01, costo: 100 }, Object.assign({}, K, { precio: l[2].pide, cuota: 0 })); assert.ok(y.cumple);
  assert.strictEqual(P.puntos(5000, null, s, K, null)[0].civil, 1000);
});
test("las que ya están abiertas: obra escrita o estimada, contra lo que paga el comprador en la meta", () => {
  const v = P.valor([{ n: "A", venta: 300, costo: 100 }, { n: "B", venta: 150, costo: 100 }, { n: "C", venta: 90, costo: null }], K).lista, a = P.abiertas(v, 500, 700, { B: 0 }, K);
  assert.deepStrictEqual(a.map((x) => [x.n, x.civil, x.hecha, x.inversion, x.vale, x.paga, x.dif]), [["A", 700, null, 1200, 1700, 1200, 500], ["B", 0, 0, 500, 350, 0, -150], ["C", 700, null, 1200, null, null, null]]);
  assert.strictEqual(P.sede({ venta: a[1].necesita, costo: 100 }, K).vale, a[1].inversion);
  assert.deepStrictEqual([P.abiertas(v, 500, null, {}, K)[0].inversion, P.META], [null, 48]);
});
