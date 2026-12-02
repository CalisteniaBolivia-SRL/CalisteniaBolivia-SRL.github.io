const test = require("node:test"); const assert = require("node:assert");
const F = require("../dashboard/franquicias-logica.js");
test("valores por defecto: regalías 1.000, marketing 200, paquete administrativo 550 por mes", () => {
  const c = F.calcular();
  assert.equal(c.regalia, 1000); assert.equal(c.marketing, 200); assert.equal(c.backoffice, 550); assert.equal(c.totalMes, 1750);
  assert.equal(c.totalAnio, 21000); assert.equal(c.primerAnio, 46000);
});
test("paquete administrativo apagado y valores cambiados", () => {
  const c = F.calcular({ cuota: "30000", regalia: 8, marketing: "1,5", backoffice: 5.5, backoffice_on: false, ingresos: 20000 });
  assert.equal(c.regalia, 1600); assert.equal(c.marketing, 300); assert.equal(c.backoffice, 0); assert.equal(c.totalMes, 1900); assert.equal(c.primerAnio, 30000 + 22800);
  assert.equal(F.calcular({ regalia: "abc" }).regalia, 1000);   // lo que no es número va por defecto
});
test("liquidación de un mes con el modelo guardado", () => {
  const l = F.liquidacion(100000, true, { regalia: 10, backoffice: 5.5, marketing: 2 });
  assert.equal(l.regalia, 10000); assert.equal(l.backoffice, 5500); assert.equal(l.marketing, 2000); assert.equal(l.total, 17500); assert.equal(l.queda, 82500);
  assert.equal(F.liquidacion(100000, false).total, 12000);
});
test("formato USD 10.000", () => {
  assert.equal(F.usd(10000), "USD 10.000"); assert.equal(F.usd(1750), "USD 1.750"); assert.equal(F.usd(25000), "USD 25.000");
  assert.equal(F.usd(550), "USD 550"); assert.equal(F.usd(1234567.5), "USD 1.234.567,50"); assert.equal(F.usd(null), "—");
});
