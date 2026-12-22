const test = require("node:test");
const assert = require("node:assert");
const L = require("../dashboard/rendimiento-logica.js");

test("puntos contra la meta, entre 1 y 100", () => {
  assert.strictEqual(L.puntosMayor(30, 60), 50);
  assert.strictEqual(L.puntosMayor(90, 60), 100);
  assert.strictEqual(L.puntosMayor(0, 60), 1);
  assert.strictEqual(L.puntosMenor(1, 2), 100);
  assert.strictEqual(L.puntosMenor(4, 2), 50);
});

test("zonas del medidor", () => {
  assert.strictEqual(L.zona(49), "rojo");
  assert.strictEqual(L.zona(50), "amarillo");
  assert.strictEqual(L.zona(80), "verde");
});

test("cajero: meta proporcional a los días y % sin NIT", () => {
  const nit = L.nitPorCajero([
    { cajero: "Ana", nit: "0", razon_social: "SIN REGISTRO" },
    { cajero: "Ana", nit: "123", razon_social: "PEREZ" },
    { cajero: "Ana", nit: "456", razon_social: "GOMEZ" },
    { cajero: "Ana", nit: "789", razon_social: "ROJAS" },
    { cajero: "Ana", nit: "111", razon_social: "VACA" }
  ]);
  const [p] = L.cajeros([{ grupo: "Ana", ventas: 15 }, { grupo: "Sin cajero", ventas: 3 }], { avance: 0.5, nit, metas: { max_sin_nit: 2 } });
  assert.strictEqual(p.indicadores[0].meta, 30);
  assert.strictEqual(p.indicadores[0].puntos, 50);
  assert.strictEqual(p.indicadores[1].valor, 20);
  assert.strictEqual(p.indicadores[1].puntos, 10);
});

test("sin NIT en los datos (Paraguay): solo ventas", () => {
  assert.strictEqual(L.nitPorCajero([{ cajero: "X", precio: 1 }]), null);
  const [p] = L.cajeros([{ grupo: "X", ventas: 60 }], { avance: 1, nit: null });
  assert.strictEqual(p.indicadores.length, 1);
});

test("une cajero y entrenador con el mismo nombre y promedia", () => {
  const c = L.cajeros([{ grupo: "Luis Pérez", ventas: 60 }], { avance: 1, nit: null });
  const e = L.entrenadores([{ entrenador: "LUIS PEREZ", promedio_por_turno: 7.5, turnos_con_alumnos: 4, asistentes: 30 }, { entrenador: null, key_entrenador: "k1", promedio_por_turno: 15, turnos_con_alumnos: 2 }], {});
  const ps = L.unir([c, e]);
  assert.strictEqual(ps.length, 2);
  const luis = ps.find((p) => p.nombre === "Luis Pérez");
  assert.deepStrictEqual(luis.roles, ["Cajero", "Entrenador"]);
  assert.strictEqual(luis.puntaje, 75);
  const r = L.resumen(ps);
  assert.strictEqual(r.personas, 2);
  assert.strictEqual(r.verde, 1);
});

test("metas guardadas reemplazan a las iniciales", () => {
  assert.deepStrictEqual(L.metas({ ventas_mes: 80, max_sin_nit: "x" }), { ventas_mes: 80, max_sin_nit: 20, alumnos_turno: 15 });
});
