const test = require("node:test");
const assert = require("node:assert");
const Z = require("../dashboard/zona-logica.js");

const sucs = [{ key: "a", nombre: "Cristo" }, { key: "b", nombre: "Sucursal Cusis" }, { key: "c", nombre: "Sur" }, { key: "d", nombre: "Berea", activa: false }];
const asig = { a: "marco", b: "marco", c: "michele", d: "marco" };

test("zona: solo las sucursales activas asignadas al supervisor", () => {
  assert.deepStrictEqual(Z.zonaDe(sucs, asig, "marco").map((s) => s.key), ["a", "b"]);
  assert.deepStrictEqual(Z.zonaDe(sucs, asig, "michele").map((s) => s.key), ["c"]);
});

test("medición: presencia, calificaciones, mantenimiento, fallas e ingresos", () => {
  const zona = Z.zonaDe(sucs, asig, "marco");
  const m = Z.medir({
    hoy: "2026-12-22", keySup: "marco", zona, idx: Z.indice(sucs),
    calif: [{ fecha: "2026-12-22", sucursal: "Cristo", registrado_por: "marco", promedio: 4 }, { fecha: "2026-12-15", sucursal: "Cristo", registrado_por: "marco", promedio: 5 },
      { fecha: "2026-12-20", sucursal: "Cusis", registrado_por: "otro", promedio: 3 }, { fecha: "2026-10-01", sucursal: "Cristo", registrado_por: "marco" }, { fecha: "2026-12-20", sucursal: "Sur", registrado_por: "marco" }],
    rev: [{ fecha: "2026-12-10", sucursal: "Cusis", registrado_por: "marco" }],
    fallas: [{ fecha: "2026-12-01", sucursal: "Cristo", estado: "abierta", urgencia: "urgente" }, { fecha: "2026-12-02", sucursal: "Cristo", estado: "resuelta" }, { fecha: "2026-01-01", sucursal: "Cusis", estado: "resuelta" }],
    reemp: [], visitas: [],
    ingresos: { mes: { cristo: 55000, cusis: 30000 }, prom: { cristo: 77500, cusis: 62000 } }
  });
  const cristo = m.sucursales.find((s) => s.key === "a"), cusis = m.sucursales.find((s) => s.key === "b");
  assert.strictEqual(cristo.calif, 2); assert.strictEqual(cristo.nota, 4.5);
  assert.deepStrictEqual(cristo.semanas, [1, 1, 0, 0]);               // semana de hoy y la anterior
  assert.deepStrictEqual(cusis.semanas, [0, 1, 0, 0]);                // la revisión del 10 (hace 12 días); la calificación de otro no cuenta como presencia
  const p = Object.fromEntries(m.partes.map((x) => [x.id, x.puntos]));
  assert.strictEqual(p.presencia, 38);                                // 3 de 8 sucursal-semanas
  assert.strictEqual(p.calif, 38);                                    // (2 + 1) / 8
  assert.strictEqual(p.mant, 13);                                     // 1 / 8
  assert.strictEqual(p.fallas, 50);                                   // de los últimos 90 días: 1 de 2
  assert.strictEqual(cristo.urgentes, 1);
  assert.strictEqual(cristo.meta, 85000); assert.strictEqual(cristo.metaSugerida, true);           // 77500 + 10 %, redondeado a mil
  assert.strictEqual(cusis.meta, 68000);
  assert.strictEqual(Math.round(m.ritmo * 100), 78);                  // 85000 / ((85000 + 68000) × 22/31)
  assert.strictEqual(m.meta, 153000);
  assert.strictEqual(m.puntaje, Math.round((38 * 20 + 38 * 20 + 13 * 20 + 50 * 15 + 78 * 25) / 100));
});

test("puntaje: una parte sin datos no cuenta", () => {
  assert.strictEqual(Z.puntaje([{ peso: 20, puntos: 100 }, { peso: 25, puntos: null }, { peso: 20, puntos: 50 }]), 75);
  assert.strictEqual(Z.puntaje([{ peso: 20, puntos: null }]), null);
  assert.strictEqual(Z.nivel(85), "bien"); assert.strictEqual(Z.nivel(65), "medio"); assert.strictEqual(Z.nivel(10), "mal");
});

test("metas: la que pone Dirección manda sobre la sugerida", () => {
  const zona = Z.zonaDe(sucs, asig, "marco");
  const m = Z.medir({ hoy: "2026-12-10", keySup: "marco", zona, idx: Z.indice(sucs), metas: { a: 100000 }, ingresos: { mes: { cristo: 30000 }, prom: { cristo: 77500, cusis: 62000 } } });
  const cristo = m.sucursales.find((s) => s.key === "a");
  assert.strictEqual(cristo.meta, 100000); assert.strictEqual(cristo.metaSugerida, false);
});

test("velocímetro: avance, dónde tendría que estar y cuánto acelerar", () => {
  const v = Z.velocimetro(30000, 100000, 10, 31);                     // día 10 de 31
  assert.strictEqual(Math.round(v.avance * 100), 30);
  assert.strictEqual(Math.round(v.deberia * 100), 32);
  assert.strictEqual(v.restan, 22);                                   // del 10 al 31, hoy incluido
  assert.strictEqual(Math.round(v.porDia), 3182);                     // 70000 / 22
  assert.strictEqual(v.ritmoDia, 3000);
  assert.strictEqual(Math.round(v.acelerar * 100), 6);                // hay que vender 6 % más por día
  assert.strictEqual(Z.velocimetro(120, 100, 5, 30).acelerar, 0);
  assert.strictEqual(Z.velocimetro(120, 100, 5, 30).cumplida, true);
  assert.strictEqual(Z.velocimetro(10, 0, 5, 30), null);
});
