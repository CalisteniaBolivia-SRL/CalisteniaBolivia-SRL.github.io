const test = require("node:test"); const assert = require("node:assert");
const H = require("../dashboard/holding-logica.js");

test("solo el dueño", () => {
  assert.ok(H.esDueno("8f44fa04-0d56-453d-98a9-7af3fc13862d"));
  assert.ok(!H.esDueno("otro")); assert.ok(!H.esDueno(null));
});

test("periodos y mismo tramo del mes anterior", () => {
  assert.deepStrictEqual(H.periodos("2026-12-04"), { hoy: "2026-12-04", ini: "2026-12-01", antIni: "2026-11-01", antHasta: "2026-11-04", antFin: "2026-11-30" });
  assert.equal(H.mismoDiaMesAnterior("2026-03-31"), "2026-02-28");
  assert.equal(H.periodos("2026-01-15").antIni, "2025-12-01");
});

test("resumen: hoy, mes, variación y proyección", () => {
  const r = H.resumen({ "2026-12-01": 100, "2026-12-02": 100, "2026-12-03": 100, "2026-12-04": 20, "2026-11-01": 100, "2026-11-04": 100, "2026-11-20": 500 }, "2026-12-04");
  assert.equal(r.hoy, 20); assert.equal(r.mes, 320); assert.equal(r.ant, 200); assert.equal(r.antMes, 700);
  assert.equal(r.variacion, 60); assert.equal(r.proyeccion, 3100);   // 300 en 3 días cerrados × 31
  assert.equal(H.resumen({ "2026-12-01": 50 }, "2026-12-01").proyeccion, null);
});

test("fuentes: Bolivia (Calistenia + snacks), Paraguay (snk_py) y ERP", () => {
  const bo = H.porDiaBo({ filas: [{ grupo: "2026-12-01", total: 22660 }, { grupo: "2026-12-02", total: 9407 }] }, { "2026-12-01": { snacks: 40, alquileres: 100 } });
  assert.deepStrictEqual(bo, { "2026-12-01": 22800, "2026-12-02": 9407 });
  const py = H.porDiaPy([{ ventas: { a: { f: "2026-12-04T10:00", it: "m1,2,10000;m2,1,250000" }, b: { f: "2026-12-04", it: "m1,1,5", a: 1 } } }, null, { ventas: { c: { f: "2026-11-30", t: 7000 } } }]);
  assert.deepStrictEqual(py, { "2026-12-04": 270000, "2026-11-30": 7000 });
  const erp = H.porDiaErp([{ tipo: "venta", fecha_on: "2026-12-03T09:00", monto: 300, key_compra_venta: "v1" }, { tipo: "amortizacion", fecha_on: "2026-12-04", monto: -50, key_compra_venta: "v2" },
    { tipo: "venta", fecha_on: "2026-12-04", monto: 80, key_compra_venta: "v3" }, { tipo: "anulacion_venta", key_compra_venta: "v3" }, { tipo: "gasto", fecha_on: "2026-12-04", monto: 999 }]);
  assert.deepStrictEqual(erp, { "2026-12-03": 300, "2026-12-04": 50 });
});

test("grupo en dólares y peso de cada empresa", () => {
  const filas = [{ empresa: { moneda: "BOB" }, r: { hoy: 696, mes: 6960, ant: 3480, proyeccion: 20880 } }, { empresa: { moneda: "PYG" }, r: { hoy: 0, mes: 7800000, ant: 7800000, proyeccion: null } }, { empresa: { moneda: "PYG" }, r: null }];
  const t = H.consolidar(filas, { BOB: 6.96, PYG: 7800 });
  assert.equal(Math.round(t.mes), 2000); assert.equal(Math.round(t.hoy), 100); assert.equal(t.empresas, 2);
  assert.equal(t.variacion, 33); assert.equal(Math.round(t.proyeccion), 4000);
  assert.equal(filas[0].peso, 50); assert.equal(filas[1].peso, 50);
  assert.equal(H.plata(1234567, "PYG"), "Gs 1.234.567"); assert.equal(H.plata(null, "BOB"), "—");
});
