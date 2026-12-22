const test = require("node:test");
const assert = require("node:assert");
const P = require("../dashboard/publicidad-logica.js");
const S = require("../functions/publicidad-logica.js");

test("servidor: ficha del lead y fila de campaña", () => {
  const f = S.fichaLead([{ name: "full_name", values: ["Ana Prueba"] }, { name: "phone_number", values: ["+591 711-11111"] }, { name: "email", values: ["A@X.COM"] }, { name: "¿Qué sucursal?", values: ["Norte"] }]);
  assert.strictEqual(f.nombre, "Ana Prueba"); assert.strictEqual(f.telefono, "+59171111111"); assert.strictEqual(f.correo, "a@x.com"); assert.strictEqual(f.campos.que_sucursal, "Norte");
  const d = S.docDia({ campaign_id: "9", campaign_name: "Promo", date_start: "2026-12-01", spend: "10.505", impressions: "1000", clicks: "20", actions: [{ action_type: "lead", value: "3" }, { action_type: "onsite_conversion.lead_grouped", value: "4" }] }, "bolivia", "1", "USD");
  assert.strictEqual(d.leads, 4); assert.strictEqual(d.gasto, 10.51); assert.strictEqual(S.idDia(d), "bolivia_9_2026-12-01");
  assert.deepStrictEqual(S.rango("2026-12-22", true), { since: "2026-09-24", until: "2026-12-22" });
});

test("teléfonos a buscar por país", () => {
  assert.deepStrictEqual(P.telefonos("+591 71111111", "bolivia"), ["71111111", "59171111111"]);
  assert.deepStrictEqual(P.telefonos("+595 981 123456", "paraguay"), ["981123456", "0981123456", "595981123456"]);
  assert.deepStrictEqual(P.telefonos("12", "bolivia"), []);
});

test("cruce: compró después del lead, ya era cliente, sin compra", () => {
  const lead = { fecha: "2026-12-10T15:00:00Z" };
  const c = P.cruzar(lead, { key: "k1", nombre: "Ana" }, [{ fecha: "2026-11-01", precio: 100, paquete: "Mensual" }, { fecha: "2026-12-12", precio: 300, paquete: "Trimestral", sucursal: "Norte" }, { fecha: "2026-12-20", precio: 50, anulada: true }]);
  assert.strictEqual(c.cruce, "convertido"); assert.strictEqual(c.compra_paquete, "Trimestral"); assert.strictEqual(c.ingresos, 300); assert.strictEqual(c.compras, 1);
  assert.strictEqual(P.cruzar(lead, { key: "k1" }, [{ fecha: "2026-11-01", precio: 100 }]).cruce, "ya_cliente");
  assert.strictEqual(P.cruzar(lead, { key: "k1" }, []).cruce, "registrado");
  assert.strictEqual(P.cruzar(lead, null, []).cruce, "sin_compra");
});

test("resumen: inversión en moneda local, costo por venta y retorno", () => {
  const dias = [{ fecha: "2026-12-01", campana_id: "a", campana: "A", gasto: 10, moneda: "USD" }, { fecha: "2026-12-02", campana_id: "b", campana: "B", gasto: 5, moneda: "USD" }, { fecha: "2026-11-30", campana_id: "a", gasto: 99, moneda: "USD" }];
  const leads = [{ fecha: "2026-12-01T10:00:00Z", campana_id: "a", cruce: "convertido", ingresos: 140, compra_monto: 140, compra_fecha: "2026-12-04" }, { fecha: "2026-12-02", campana_id: "a", cruce: "sin_compra" }, { fecha: "2026-12-03", campana_id: "b", cruce: "pendiente" }];
  const r = P.resumen(dias, leads, { pais: "bolivia", desde: "2026-12-01", hasta: "2026-12-31", tc: 7 });
  assert.strictEqual(r.total.inversion, 105); assert.strictEqual(r.total.leads, 3); assert.strictEqual(r.total.convertidos, 1);
  assert.strictEqual(r.total.cpa, 105); assert.strictEqual(r.total.roas, 140 / 105); assert.strictEqual(r.total.mediana_dias, 3);
  assert.deepStrictEqual(r.campanas.map((c) => [c.id, c.inversion, c.leads, c.convertidos]), [["a", 70, 2, 1], ["b", 35, 1, 0]]);
  assert.strictEqual(P.resumen([{ fecha: "2026-12-01", gasto: 100, moneda: "BOB" }], [], { pais: "bolivia", desde: "2026-12-01", hasta: "2026-12-31", tc: 7 }).total.inversion, 100);
});

test("por cruzar y planilla", () => {
  const ahora = Date.parse("2026-12-22T12:00:00Z");
  const l = [{ fecha: "2026-12-20", cruce: "sin_compra", cruce_fecha: "2026-12-22T06:00:00Z" }, { fecha: "2026-12-20", cruce: "sin_compra", cruce_fecha: "2026-12-21T00:00:00Z" }, { fecha: "2026-12-21" }, { fecha: "2026-12-01", cruce: "convertido" }];
  assert.strictEqual(P.porCruzar(l, ahora).length, 2);
  const t = P.csv([{ fecha: "2026-12-20T10:00:00Z", nombre: "=Ana; P", cruce: "convertido" }]).split("\n");
  assert.strictEqual(t.length, 2); assert.ok(t[1].startsWith("2026-12-20;\"'=Ana; P\""));
});
