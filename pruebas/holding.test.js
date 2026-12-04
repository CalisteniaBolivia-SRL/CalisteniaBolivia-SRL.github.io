const test = require("node:test"); const assert = require("node:assert");
const H = require("../dashboard/holding-logica.js");

test("solo el dueño", () => {
  assert.ok(H.esDueno("8f44fa04-0d56-453d-98a9-7af3fc13862d"));
  assert.ok(!H.esDueno("otro")); assert.ok(!H.esDueno(null));
});

test("periodos, mismo tramo y meses", () => {
  assert.deepStrictEqual(H.periodos("2026-12-04"), { hoy: "2026-12-04", ini: "2026-12-01", antIni: "2026-11-01", antHasta: "2026-11-04", antFin: "2026-11-30" });
  assert.equal(H.mismoDiaMesAnterior("2026-03-31"), "2026-02-28");
  assert.deepStrictEqual(H.mesesHasta("2026-02-10", 4), ["2025-11", "2025-12", "2026-01", "2026-02"]);
  assert.equal(H.nombreMes("2026-12"), "dic 26");
});

test("resumen: hoy, mes, variación, ticket y proyección", () => {
  const r = H.resumen({ "2026-12-01": 100, "2026-12-02": 100, "2026-12-03": 100, "2026-12-04": 20, "2026-11-01": 100, "2026-11-04": 100, "2026-11-20": 500 }, "2026-12-04");
  assert.equal(r.hoy, 20); assert.equal(r.mes, 320); assert.equal(r.ant, 200); assert.equal(r.antMes, 700);
  assert.equal(r.variacion, 60); assert.equal(r.proyeccion, 1120); assert.equal(r.metodoProy, "mes_pasado");
  const rl = H.resumen({ "2026-12-01": 100, "2026-12-02": 100, "2026-12-03": 100, "2026-12-04": 20 }, "2026-12-04");
  assert.equal(rl.proyeccion, 3100); assert.equal(rl.metodoProy, "ritmo");
  const r2 = H.resumen({ "2026-12-01": { t: 300, n: 3 }, "2026-12-02": { t: 100, n: 1 } }, "2026-12-02");
  assert.equal(r2.n, 4); assert.equal(r2.ticket, 100);
});

test("Paraguay: ventas del ERP con su tipo de producto", () => {
  const d = H.datosPy([{ ventas: { a: { f: "2026-12-04T10:00", it: "m1,2,10000;m2,1,250000;m9,1,5" }, b: { f: "2026-12-04", it: "m1,1,5", a: 1 } } }, null, { ventas: { c: { f: "2026-11-30", t: 7000 } } }],
    { m1: "1bf01e71-083c-446d-b09a-d7dc61a3d6e2", m2: "cdb00245-a58c-4149-9c3a-abe76cc5a28a" });
  assert.deepStrictEqual(d.dias["2026-12-04"], { t: 270005, n: 1, membresias: 250000, snacks: 20000, alquileres: 0, otros: 5 });
  assert.deepStrictEqual(d.meses, { "2026-12": 270005, "2026-11": 7000 });
  assert.equal(H.mezcla(d.dias, "2026-12-04").pct.membresias, 93);
});

test("Bolivia: paquetes + snacks/alquileres, meses y sucursales", () => {
  const d = H.datosBo({
    porDia: { filas: [{ grupo: "2026-12-01", total: 22660, ventas: 76 }, { grupo: "2026-12-02", total: 9407, ventas: 38 }] },
    snk: [{ ventas: { s1: { f: "2026-12-01T10:00", it: "m1,3,10;m2,1,250,2;m3,1,100,1" }, s2: { f: "2026-12-01", it: "m2,1,250,2" } } }],
    porMes: { filas: [{ grupo: "2026-11", total: 481091 }, { grupo: "2026-12", total: 32067 }] }, snackMeses: { "2026-11": { snacks: 900, alquileres: 100 } },
    sucMes: { filas: [{ grupo: "Cristo", total: 2000, ventas: 8 }, { grupo: "Busch", total: 3000, ventas: 9 }] }, sucAnt: { filas: [{ grupo: "Cristo ", total: 2500 }] } });
  assert.deepStrictEqual(d.dias["2026-12-01"], { t: 22790, n: 77, membresias: 22660, snacks: 30, alquileres: 100, otros: 0 });
  assert.equal(d.meses["2026-11"], 482091);
  assert.deepStrictEqual(d.sucursales.map((s) => [s.nombre, s.variacion]), [["Busch", null], ["Cristo", -20]]);
});

test("ERP: cobros de caja sin anuladas", () => {
  const d = H.datosErp([{ tipo: "venta", fecha_on: "2026-12-03T09:00", monto: 300, key_compra_venta: "v1" }, { tipo: "amortizacion", fecha_on: "2026-12-04", monto: -50, key_compra_venta: "v2" },
    { tipo: "venta", fecha_on: "2026-12-04", monto: 80, key_compra_venta: "v3" }, { tipo: "anulacion_venta", key_compra_venta: "v3" }, { tipo: "gasto", fecha_on: "2026-12-04", monto: 999 }]);
  assert.deepStrictEqual(H.soloTotales(d.dias), { "2026-12-03": 300, "2026-12-04": 50 });
  assert.equal(d.dias["2026-12-03"].n, 1);
});

test("grupo en dólares, series y escala", () => {
  const filas = [{ empresa: { moneda: "BOB" }, r: { hoy: 696, mes: 6960, ant: 3480, proyeccion: 20880, n: 10 }, d: { dias: { "2026-12-01": { t: 6960 } }, meses: { "2026-12": 6960, "2026-11": 6960 } } },
    { empresa: { moneda: "PYG" }, r: { hoy: 0, mes: 7800000, ant: 7800000, proyeccion: null, n: 10 }, d: { dias: { "2026-12-02": { t: 7800000 }, "2026-11-01": { t: 780000 } }, meses: {} } }, { empresa: { moneda: "PYG" }, r: null, d: null }];
  const t = H.consolidar(filas, { BOB: 6.96, PYG: 7800 });
  assert.equal(Math.round(t.mes), 2000); assert.equal(t.empresas, 2); assert.equal(t.variacion, 33); assert.equal(Math.round(t.ticket), 100);
  assert.equal(filas[0].peso, 50);
  const dias = H.serieDias(filas, { BOB: 6.96, PYG: 7800 }, "2026-12-02");
  assert.equal(dias.length, 2); assert.equal(Math.round(dias[1].total), 1000); assert.equal(dias[0].partes.length, 3);
  const ac = H.acumulados(filas, { BOB: 6.96, PYG: 7800 }, "2026-12-02");
  assert.equal(Math.round(ac.este[1].v), 2000); assert.equal(ac.ant.length, 30); assert.equal(Math.round(ac.ant[0].v), 100);
  const m = H.serieMeses(filas, { BOB: 6.96, PYG: 7800 }, "2026-12-02", 6);
  assert.equal(m.length, 6); assert.ok(m[5].enCurso); assert.equal(Math.round(m[4].total), 1000);
  assert.deepStrictEqual(H.escala(1730), { max: 2000, marcas: [0, 500, 1000, 1500, 2000] });
  assert.equal(H.plata(1234567, "PYG"), "Gs 1.234.567"); assert.equal(H.corto(12500), "12,5 mil");
});
