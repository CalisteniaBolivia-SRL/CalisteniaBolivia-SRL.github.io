const test = require("node:test"); const assert = require("node:assert");
const F = require("../dashboard/financiamiento-logica.js");
test("cuota francesa y sin interés", () => {
  assert.strictEqual(F.cuota(12000, 0, 12), 1000);
  assert.ok(Math.abs(F.cuota(10000, 12, 12) - 888.49) < 0.01);
  assert.strictEqual(F.cuota(0, 10, 12), 0);
});
test("crédito con gracia paga solo interés al comienzo", () => {
  const c = F.credito(12000, 12, 24, 6);
  assert.strictEqual(c.cuotaGracia, 120);
  assert.ok(c.cuota > 600 && c.intereses > 0);
  assert.ok(Math.abs(c.total - (c.monto + c.intereses)) < 0.01);
});
test("simulador: cobertura y semáforo", () => {
  const s = F.simular({ entrada: 25000, obra: 30000, capital: 5000, aporte: 40, tasa: 12, plazo: 36, gracia: 0, ingresos: 10000, costos: 5000, regalia: 10, marketing: 2 });
  assert.strictEqual(s.inversion, 60000); assert.strictEqual(s.propio, 24000); assert.strictEqual(s.financiar, 36000);
  assert.strictEqual(s.antesCuota, 3800);
  assert.ok(s.cobertura > 1.3 && s.semaforo === "ok");
  const mal = F.simular({ entrada: 60000, aporte: 0, tasa: 20, plazo: 12, ingresos: 5000, costos: 3000, regalia: 10, marketing: 2 });
  assert.strictEqual(mal.semaforo, "bad");
});
test("sin crédito no hay cobertura que medir", () => {
  const s = F.simular({ entrada: 1000, aporte: 100, ingresos: 1000, costos: 100 });
  assert.strictEqual(s.cobertura, null); assert.strictEqual(s.semaforo, "ok");
});
test("comparar suma las cuotas de los caminos", () => {
  const r = F.comparar([{ nombre: "A", monto: 10000, tasa: 0, plazo: 10 }, { nombre: "B", monto: 5000, tasa: 0, plazo: 5 }], { ingresos: 10000, costos: 5000, regalia: 10, marketing: 2 });
  assert.strictEqual(r.cuotaTotal, 2000); assert.strictEqual(r.filas.length, 2); assert.strictEqual(r.antesCuota, 3800);
});
