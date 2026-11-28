const test = require("node:test"); const assert = require("node:assert");
const F = require("../dashboard/franquicias-logica.js");
test("liquidación: 10 % de regalías y 5,5 % con back office", () => {
  const a = F.liquidacion(100000, false); assert.equal(a.regalia, 10000); assert.equal(a.backoffice, 0); assert.equal(a.total, 10000); assert.equal(a.queda, 90000);
  const b = F.liquidacion(100000, true); assert.equal(b.backoffice, 5500); assert.equal(b.total, 15500); assert.equal(b.pct, 15.5);
});
test("simulador: cuota en moneda local, utilidad y meses de retorno", () => {
  const s = F.simular({ tc: 6.96, inversion_usd: 60000, ingresos_mes: 60000, costos_mes: 30000, backoffice: true });
  assert.equal(s.cuota, 174000); assert.equal(s.inversion, 417600); assert.equal(s.utilidadMes, 60000 - 9300 - 30000);
  assert.equal(s.mesesRetorno, Math.ceil(591600 / 20700));
  const sin = F.simular({ tc: 6.96, inversion_usd: 60000, ingresos_mes: 20000, costos_mes: 30000 }); assert.equal(sin.mesesRetorno, null);
});
test("ingresos necesarios para recuperar en N meses", () => {
  const n = F.ingresosPara(36, { tc: 6.96, inversion_usd: 60000, costos_mes: 30000, backoffice: true });
  const s = F.simular({ tc: 6.96, inversion_usd: 60000, ingresos_mes: n, costos_mes: 30000, backoffice: true });
  assert.ok(s.mesesRetorno <= 36);
});
