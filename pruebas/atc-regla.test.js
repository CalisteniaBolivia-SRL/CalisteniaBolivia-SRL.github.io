/* Comisión de las ejecutivas comerciales (dashboard/atc-regla.js). Datos inventados. */
const test = require("node:test"); const assert = require("node:assert");
const R = require("../dashboard/atc-regla.js");
const BO = R.REGLAS.bolivia, PER = { desde: "2026-12-26", hasta: "2027-01-25" };
const PAQ = [{ descripcion: "PLAN MENSUAL", dias: 30, participantes: 1 }, { descripcion: "PLAN DIARIO", dias: 1 }, { descripcion: "PLAN DUO", dias: 30, participantes: 2 }];
const EQ = [{ key: "e1", nombre: "Ana Lopez", sucursales: ["norte"], estado: 1 }, { key: "e2", nombre: "Bea Diaz Mora", sucursales: ["Sur"], estado: 1 }, { key: "e3", nombre: "Jefa Central Ruiz", sucursales: [], estado: 1 }];
let n = 0;
const v = (fecha, precio, cajero, clientes, mas) => Object.assign({ key_paquete_venta: "v" + (++n), fecha: fecha + "T10:00:00", paquete: "PLAN MENSUAL", precio, sucursal: "Norte ", cajero, pagos: { transferencia: precio }, pagado: 0,
  clientes: clientes.map((k) => ({ key_usuario: k, nombre: "Cliente " + k })) }, mas);
const correr = (ventas, previas) => R.comisionesPeriodo({ ventas, historia: (previas || []).concat(ventas), paquetes: PAQ, equipo: EQ, regla: BO, periodo: PER });

test("el período de pago va del 26 al 25, también al cruzar el año", () => {
  assert.deepStrictEqual(R.periodoDe("2026-12-25"), { desde: "2026-11-26", hasta: "2026-12-25" });
  assert.deepStrictEqual(R.periodoDe("2026-12-26"), PER);
  assert.deepStrictEqual(R.periodoDe("2027-01-03"), PER);
  assert.strictEqual(R.mesesBase("2026-12-26")[0], "2025-12"); assert.strictEqual(R.mesesBase("2026-12-26")[11], "2026-11");
});
test("la regla nueva arranca con un período y no toca ventas anteriores", () => {
  assert.strictEqual(R.periodoDe(BO.desde).desde, BO.desde);
  assert.strictEqual(R.rige("2026-12-25T23:59:00", BO), false); assert.strictEqual(R.rige("2026-12-26", BO), true);
  assert.strictEqual(R.rige("2026-12-25", R.REGLAS.paraguay), false); assert.strictEqual(R.rige("2026-12-26", R.REGLAS.paraguay), true);
  assert.strictEqual(R.rige("2027-05-01", { desde: null }), false);
});
test("Paraguay: sus montos en guaraníes, y su ERP no manda formas de pago", () => {
  const venta = v("2026-12-27", 250000, "Ana Lopez", ["py"]); delete venta.pagos; delete venta.pagado;
  const r = R.comisionesPeriodo({ ventas: [venta], historia: [venta], paquetes: PAQ, equipo: EQ, regla: R.REGLAS.paraguay, periodo: PER });
  assert.deepStrictEqual(r.filas.map((f) => f.comision), [16000]);
});
test("renovación 2, nuevo 8, recuperado 10", () => {
  const previas = [v("2026-11-28", 250, "x", ["ren"]), v("2026-08-01", 250, "x", ["rec"])];
  const r = correr([v("2026-12-27", 250, "Ana López", ["ren"]), v("2026-12-27", 250, "Ana López", ["nue"]), v("2026-12-28", 250, "Ana López", ["rec"])], previas);
  assert.deepStrictEqual(r.filas.map((f) => [f.tipo, f.comision, f.key_ejecutiva]), [["renovacion", 2, "e1"], ["nuevo", 8, "e1"], ["recuperado", 10, "e1"]]);
});
test("no cuentan becas, pase diario ni ventas sin cobrar; una venta para dos paga una vez", () => {
  const r = correr([v("2026-12-27", 0, "Ana Lopez", ["a"]), v("2026-12-27", 250, "Ana Lopez", ["b"], { paquete: "BECA 1 MES" }), v("2026-12-27", 30, "Ana Lopez", ["c"], { paquete: "PLAN DIARIO" }),
    v("2026-12-27", 250, "Ana Lopez", ["d"], { pagos: {} }), v("2026-12-27", 380, "Ana Lopez", ["e", "f"], { paquete: "PLAN DUO" })]);
  assert.strictEqual(r.filas.length, 1); assert.strictEqual(r.filas[0].comision, 8);
});
test("la transferencia llega del ERP con monto 0 y la venta cuenta igual; a crédito o sin forma de pago, no", () => {
  assert.strictEqual(R.cobrada({ pagos: { transferencia: 0 }, pagado: 0 }), true);
  assert.strictEqual(R.cobrada({ pagos: { "Crédito": 250 }, pagado: 0 }), false);
  assert.strictEqual(R.cobrada({ pagos: {} }), false);
  assert.strictEqual(correr([v("2026-12-27", 250, "Ana Lopez", ["t"], { pagos: { transferencia: 0 } })]).filas.length, 1);
});
test("reconoce al cajero con nombre incompleto y nunca adivina entre dos", () => {
  assert.strictEqual(R.buscarCajero("Bea Díaz", EQ).key, "e2");
  assert.strictEqual(R.buscarCajero("Bea Dias Mora Paz", EQ).key, "e2");
  assert.strictEqual(R.buscarCajero("Bea", EQ), null);
  assert.strictEqual(R.buscarCajero("Ana Paz", [{ nombre: "Ana Paz Rios" }, { nombre: "Ana Paz Soto" }]), null);
});
test("quien no tiene sucursal o no está en el equipo no suma, pero se informa", () => {
  const r = correr([v("2026-12-27", 250, "Jefa Central Ruiz", ["a"]), v("2026-12-27", 250, "Otra Persona", ["b"])]);
  assert.strictEqual(r.filas.length, 0); assert.deepStrictEqual(r.sin_vincular.map((s) => s.ventas), [1, 1]);
});
test("bono: la sucursal contra su propio promedio, uno por ejecutiva que vendió, con la fecha en que lo pasó", () => {
  const previas = ["2026-09", "2026-10", "2026-11"].map((m) => v(m + "-05", 500, "x", ["z" + m]));
  const justo = correr([v("2026-12-27", 250, "Ana Lopez", ["a"]), v("2026-12-28", 250, "Ana Lopez", ["b"])], previas);
  assert.ok(!justo.filas.some((f) => f.tipo === "bono")); assert.strictEqual(justo.avance.norte.pct, 100);
  const pasa = correr([v("2026-12-27", 250, "Ana Lopez", ["a"]), v("2026-12-28", 250, "Ana Lopez", ["b"]), v("2026-12-30", 250, "Ana Lopez", ["c"])], previas).filas.filter((f) => f.tipo === "bono");
  assert.strictEqual(pasa.length, 1); assert.strictEqual(pasa[0].comision, 200); assert.strictEqual(pasa[0].fecha_venta, "2026-12-30T10:00:00");
  assert.strictEqual(pasa[0].key_paquete_venta_usuario, "BONO-2026-12-26-e1");
});
test("una sucursal con menos de 3 meses de historia no tiene promedio ni bono", () => {
  const r = correr([v("2026-12-27", 9000, "Ana Lopez", ["a"])], [v("2026-11-05", 100, "x", ["z"])]);
  assert.deepStrictEqual(r.avance, {}); assert.strictEqual(r.filas.length, 1);
});
test("resumen: el bono suma plata pero no es una venta; lo anulado no suma", () => {
  const f = (d, tipo, comision, mas) => Object.assign({ fecha_venta: d + "T10:00:00", tipo, comision }, mas);
  const s = R.resumen([f("2026-12-27", "nuevo", 8), f("2026-12-30", "renovacion", 2), f("2026-12-30", "bono", 200), f("2026-12-30", "nuevo", 8, { anulada: true }), f("2026-12-20", "nuevo", 8)], PER, "2026-12-30");
  assert.strictEqual(s.total, 210); assert.strictEqual(s.ventas, 2); assert.strictEqual(s.hoy, 2); assert.strictEqual(s.ventasHoy, 1); assert.strictEqual(s.por.bono.total, 200);
  assert.strictEqual(s.ritmo, 262);   // 10 en 5 días → 62 en 31, más el bono
});

test("avance del bono: por ciento, ritmo del día y ventas que faltan, sin montos", () => {
  const previas = ["2026-09", "2026-10", "2026-11"].flatMap((m) => [1, 2, 3, 4].map((i) => v(m + "-0" + i, 250, "x", ["q" + m + i])));
  const r = correr([v("2026-12-27", 250, "Ana Lopez", ["a"])], previas);
  assert.strictEqual(r.avance.norte.pct, 25); assert.strictEqual(r.avance.norte.faltan, 3);
  const b = R.ritmoBono(25, 3, PER, "2026-12-28", false);
  assert.deepStrictEqual(b, { pct: 25, ideal: 10, quedan: 29, faltan: 3, porDia: 1, estado: "bien" });
  assert.strictEqual(R.ritmoBono(3, 300, PER, "2026-12-28", false).estado, "empujar"); assert.strictEqual(R.ritmoBono(3, 300, PER, "2026-12-28", false).porDia, 11);
  assert.strictEqual(R.ritmoBono(95, 9, PER, "2027-01-25", false).estado, "casi"); assert.strictEqual(R.ritmoBono(95, 9, PER, "2027-01-25", false).porDia, 9);
  assert.strictEqual(R.ritmoBono(100, 1, PER, "2027-01-20", false).pct, 99);   // justo en el promedio todavía no está ganado
  assert.strictEqual(R.ritmoBono(130, 0, PER, "2027-01-20", true).pct, 100); assert.strictEqual(R.ritmoBono(null, null, PER, "2027-01-20", false).pct, null);
});
