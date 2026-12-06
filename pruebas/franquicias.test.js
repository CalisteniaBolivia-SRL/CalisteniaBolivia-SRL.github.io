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
test("franquiciado: utilidad, payback, retorno y punto de equilibrio", () => {
  const f = F.franquiciado();   // 10.000 de ingresos, paga 1.750, costos 5.000 → le quedan 3.250
  assert.equal(f.utilidadMes, 3250); assert.equal(f.margen, 32.5); assert.equal(f.inversionTotal, 85000);
  assert.equal(f.paybackMeses, Math.ceil(85000 / 3250)); assert.equal(f.roiAnual, Math.round(39000 / 85000 * 10000) / 100);
  assert.equal(f.equilibrio, Math.ceil(5000 / 0.825)); assert.equal(f.anios[0].acumulado, -85000 + 39000); assert.equal(f.anios.length, 5);
  const sin = F.franquiciado({ backoffice_on: false });   // sin paquete: paga 1.200 pero su administración propia 1.000
  assert.equal(sin.utilidadMes, 10000 - 1200 - 5000 - 1000);
  assert.equal(F.franquiciado({ costos: 20000 }).paybackMeses, null);
  const n = f.ingresosPara(24); assert.ok(F.franquiciado({ ingresos: n }).paybackMeses <= 24);
});

test("inmueble (formato McDonald's): renta = el mayor entre la base y el % de ventas; banco, flujo y contrato", () => {
  assert.deepStrictEqual(F.renta(10000, 1500, 12), { base: 1500, porcentual: 1200, renta: 1500, aplica: "base" });
  assert.equal(F.renta(20000, 1500, 12).renta, 2400); assert.equal(F.renta(20000, 1500, 12).aplica, "porcentual");
  assert.equal(F.cuotaPrestamo(120000, 0, 10), 1000); assert.equal(F.cuotaPrestamo(100000, 12, 1), 8884.88);
  assert.equal(F.saldoPrestamo(120000, 0, 10, 60), 60000); assert.equal(F.saldoPrestamo(100000, 12, 1, 12), 0);
  const i = F.inmueble({ inm_precio: 100000, inm_obra: 20000, inm_financiado: 50, inm_tasa: 0, inm_plazo: 10, inm_gastos: 1, inm_renta_base: 10, inm_renta_pct: 12, ingresos: 10000, inm_alquiler: 800, inm_contrato: 20, inm_plusvalia: 0 });
  assert.equal(i.inversion, 120000); assert.equal(i.propio, 60000); assert.equal(i.rentaBase, 1000); assert.equal(i.renta, 1200); assert.equal(i.aplica, "porcentual");
  assert.equal(i.cuotaBanco, 500); assert.equal(i.gastos, 100); assert.equal(i.flujoMes, 600); assert.equal(i.cobertura, 2.4); assert.equal(i.rendimiento, 11);
  assert.equal(i.retornoPropio, 12); assert.equal(i.ocupacion, 12); assert.equal(i.ingresosQuiebre, 8334);
  assert.equal(i.contrato.saldoDeuda, 0); assert.equal(i.contrato.ganancia, 1200 * 240 - 500 * 120 - 100 * 240 - 60000 + 100000);
  assert.equal(i.franquiciado.diferencia, 400); assert.equal(i.franquiciado.utilidadMes, i.franquiciado.utilidadAntes - 400);
  const l = F.liquidacion(20000, false, null, { base: 1500, pct: 12 }); assert.equal(l.renta, 2400); assert.equal(l.total, 2000 + 400 + 2400);
  assert.equal(F.liquidacion(20000, false).renta, 0);
});
