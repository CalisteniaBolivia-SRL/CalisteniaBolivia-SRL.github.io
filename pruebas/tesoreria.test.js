/* Tesorería a 13 semanas y resultado por sede. Todos los datos son inventados. */
const test = require("node:test"); const assert = require("node:assert");
const T = require("../dashboard/tesoreria-logica.js");
const HOY = "2026-06-10";   // miércoles
const ING = [{ mes: "2026-06", ing: 3000 }, { mes: "2026-07", ing: 3100 }, { mes: "2026-08", ing: 3100 }, { mes: "2026-09", ing: 3000 }];
const c = (o) => Object.assign({ origen: "pe", rubro: "Alquileres", concepto: "Sede A", saldo: 100, mes: 6, anio: 2026, vence: "2026-06-12", moneda: "local" }, o);

test("13 semanas de lunes a domingo; lo cobrado cuenta desde mañana", () => {
  const r = T.calcular({ hoy: HOY, ingresos: ING, saldo: 1000 });
  assert.equal(r.semanas.length, 13); assert.equal(r.desde, "2026-06-08"); assert.equal(r.hasta, "2026-09-06");
  assert.equal(r.semanas[0].ing, 400);   // jueves a domingo, 100 por día
  assert.equal(r.semanas[1].ing, 700); assert.equal(r.semanas[1].saldo, 2100); assert.equal(r.roja, -1);
});
test("lo vencido va aparte, no se mezcla con la semana", () => {
  const r = T.calcular({ hoy: HOY, ingresos: ING, saldo: 100, lista: [c({}), c({ vence: "2026-05-31", mes: 5, saldo: 900 }), c({ origen: "prestamos", deAtrasos: true, vence: HOY, mes: 0, anio: 0, saldo: 50 })] });
  assert.equal(r.atrasado, 950); assert.equal(r.semanas[0].eg, 100); assert.equal(r.semanas[0].saldo, 400); assert.equal(r.semanas[0].saldoAtr, -550);
  assert.equal(r.roja, -1); assert.equal(r.rojaAtr, 0);
});
test("la portada solo agrega lo que falta en la lista del servidor", () => {
  const r = T.calcular({ hoy: HOY, ingresos: [], lista: [c({ saldo: 100 })], portada: { "2026-05": { rubros: { "Alquileres": 40 } }, "2026-06": { rubros: { "Alquileres": 100, "Planilla Sueldo": 500 } } } });
  assert.equal(r.egresos, 600); assert.equal(r.atrasado, 40);
  const it = r.semanas.flatMap((s) => s.items).find((x) => x.tipo === "planilla"); assert.equal(it.monto, 500); assert.equal(it.vence, "2026-06-30");
});
test("meses que vienen: se completa hasta lo habitual, sin repetir ni estimar lo que no es fijo", () => {
  const r = T.calcular({ hoy: HOY, ingresos: [], lista: [c({ mes: 7, vence: "2026-07-05", saldo: 100 })], base: { "Alquileres": 300, "Finiquito": 999, "Prestamos por Pagar": 999, "Proveedores Temporales": 999 } });
  const its = r.semanas.flatMap((s) => s.items);
  assert.deepEqual(its.map((x) => [x.vence, x.monto, x.tipo]), [["2026-07-05", 200, "estimado"], ["2026-07-05", 100, "fecha"], ["2026-08-05", 300, "estimado"], ["2026-09-05", 300, "estimado"]]);
  assert.equal(r.sinFecha, 800);
});
test("intereses de inversionistas: se suman solo si la lista no trae préstamos", () => {
  assert.equal(T.calcular({ hoy: HOY, ingresos: [], interes: 50 }).egresos, 150);   // junio, julio y agosto
  assert.equal(T.calcular({ hoy: HOY, ingresos: [], interes: 50, lista: [c({ origen: "prestamos", saldo: 10 })] }).egresos, 10);
});
test("dólares: al tipo de cambio; sin tipo de cambio se avisa y no se suma", () => {
  const l = [c({ moneda: "USD", saldo: 10 })];
  assert.equal(T.calcular({ hoy: HOY, ingresos: [], lista: l, tc: 7 }).egresos, 70);
  const r = T.calcular({ hoy: HOY, ingresos: [], lista: l }); assert.equal(r.egresos, 0); assert.equal(r.sinTc, 10);
  assert.deepEqual(T.interesMensual([{ moneda: "LOCAL", saldo: 1200, tasa: 10 }, { moneda: "USD", saldo: 1200, tasa: 12 }, { moneda: "USD", saldo: 5, tasa: null }], 7), { mensual: 94, sinTc: 0, n: 2 });
  assert.equal(T.interesMensual([{ moneda: "USD", saldo: 1200, tasa: 12 }], 0).sinTc, 12);
});
test("caja que hace falta y escenario con menos ventas", () => {
  const l = [c({ saldo: 1000 })];
  const r = T.calcular({ hoy: HOY, ingresos: ING, lista: l }); assert.equal(r.conSaldo, false); assert.equal(r.necesita, 600);
  assert.equal(T.calcular({ hoy: HOY, ingresos: ING, lista: l, saldo: 600 }).roja, -1);
  assert.equal(T.calcular({ hoy: HOY, ingresos: ING, lista: l, saldo: 600 }).necesita, 600);
  assert.equal(T.calcular({ hoy: HOY, ingresos: ING, lista: l, saldo: 600, factor: 0.8 }).roja, 0);
});
test("fin de año: los meses pasan bien de diciembre a enero", () => {
  const r = T.calcular({ hoy: "2026-12-24", ingresos: [], interes: 10 });
  assert.equal(r.desde, "2026-12-21"); assert.equal(r.hasta, "2027-03-21"); assert.equal(r.egresos, 30);
});
test("portadas repetidas: lo más alto, no la suma", () => {
  assert.deepEqual(T.unirPortadas([{ "2026-06": { rubros: { A: 5 } } }, { "2026-06": { rubros: { A: 7, B: 1 } } }, null]), { "2026-06": { rubros: { A: 7, B: 1 } } });
});
test("resultado por sede con intereses repartidos y total que cierra", () => {
  const sedes = [{ clave: "a", nombre: "A" }, { clave: "b", nombre: "B" }, { clave: "x", nombre: "Sin costo" }];
  const r = T.resultadoSedes(sedes, { a: { monto: 60 }, b: { monto: 50 } }, { a: { prom: 100 }, b: { prom: 40 }, x: { prom: 9 } }, 20);
  assert.deepEqual(r.sedes, { a: { resultado: 40, final: 30 }, b: { resultado: -10, final: -20 } });
  assert.deepEqual(r.total, { ingreso: 140, costo: 110, resultado: 30, interes: 20, final: 10, n: 2 });
  const s = T.resultadoSedes(sedes, { a: { monto: 60 }, b: { monto: 50 } }, { a: { prom: 100 } }, null);
  assert.deepEqual(s.sinIngreso, ["B"]); assert.equal(s.total.final, null); assert.equal(s.sedes.a.final, null);
});
