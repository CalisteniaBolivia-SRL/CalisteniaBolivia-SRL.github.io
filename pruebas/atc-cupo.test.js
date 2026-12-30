/* Tope de 40 clientes por ATC por día y con quién se escribe cada ATC. Datos inventados. */
const test = require("node:test"), assert = require("node:assert"), C = require("../dashboard/atc-cupo.js"), R = require("../dashboard/equipo-regla.js");
const H = "2026-12-29", AYER = "2026-12-28T10:00:00";
const asig = (n, mas, p) => Array.from({ length: n }, (_, i) => Object.assign({ key_cliente: (p || "c") + i, key_ejecutiva: "a1", lote: "L", estado: 1, sucursal: "Uno", orden: i, fecha_on: AYER }, mas));
const toque = (k, res, f, prox) => ({ key_cliente: k, key_ejecutiva: "a1", resultado: res, fecha_on: f, proximo_seguimiento: prox || null });
test("123 asignados: hoy 40, el resto espera", () => {
  const d = C.dia(asig(123), {}, H, "a1");
  assert.deepStrictEqual([d.pendientes.length, d.espera.length, d.libre], [40, 83, 0]);
});
test("al contactar, la tanda sigue en 40; al completarla se abre otra el mismo día", () => {
  const A = asig(123), g = (n, f) => C.indice(A.slice(0, n).map((a) => toque(a.key_cliente, "no_contesta", f, "2026-12-30")));
  let d = C.dia(A, g(15, H + "T09:00:00"), H, "a1"); assert.deepStrictEqual([d.hechos.length, d.pendientes.length], [15, 25]);
  d = C.dia(A, g(41, H + "T09:00:00"), H, "a1"); assert.deepStrictEqual([d.hechos.length, d.pendientes.length, d.espera.length, d.libre], [41, 39, 43, 0]);
  d = C.dia(A, g(40, H + "T09:00:00"), H, "a1"); assert.deepStrictEqual([d.pendientes.length, d.espera.length, d.tandas], [40, 43, 1]);
  d = C.dia(A, g(41, H + "T09:00:00"), "2026-12-30", "a1"); assert.deepStrictEqual([d.hechos.length, d.pendientes.length], [0, 40]);   // mañana, 40 nuevos
});
test("primero los que vencen hoy, después lo de la Jefa; renovados y bajas no cuentan", () => {
  const A = asig(45).concat(asig(3, { vence: H }, "h"), asig(2, { vence: H, renovo: H }, "r"), asig(2, { estado: 0 }, "b"));
  const d = C.dia(A, {}, H, "a1");
  assert.deepStrictEqual(d.pendientes.slice(0, 3).map((a) => a.key_cliente), ["h0", "h1", "h2"]); assert.strictEqual(d.pendientes.length + d.espera.length, 48);
});
test("cuotas: sola 40 (no 80), dos sucursales 20 y 20, y resta lo que ya tiene pendiente", () => {
  const q = (sucs, a, mas) => C.cuotas(Object.assign({ sucs, asignaciones: a || [], ult: {}, hoy: H, max: 500 }, mas));
  assert.deepStrictEqual(q([{ sucursal: "Uno", atcs: ["a1"], n: 200 }]), { "a1|Uno": 40 });
  assert.deepStrictEqual(q([{ sucursal: "Uno", atcs: ["a1"], n: 200 }, { sucursal: "Dos", atcs: ["a1", "a2"], n: 9 }]), { "a1|Uno": 20, "a1|Dos": 20, "a2|Dos": 40 });
  assert.strictEqual(q([{ sucursal: "Uno", atcs: ["a1"], n: 200 }], asig(12, { vence: H }))["a1|Uno"], 28);
  assert.strictEqual(q([{ sucursal: "Uno", atcs: ["a1"], n: 200 }], asig(40))["a1|Uno"], 40);   // la lista anterior se reemplaza
  assert.strictEqual(q([{ sucursal: "Uno", atcs: ["a1"], n: 200 }], asig(40), { reemplazar: false })["a1|Uno"], 0);
});
test("repartir alterna y respeta la cuota de cada una", () => {
  const p = C.repartir(Array.from({ length: 100 }, (_, i) => i), ["a1", "a2"], (k) => k === "a1" ? 40 : 10);
  assert.deepStrictEqual(p.map((l) => l.length), [40, 10]); assert.deepStrictEqual([p[0][0], p[1][0], p[0][1]], [0, 1, 2]);
});
test("una ATC solo se escribe con la Jefa", () => {
  const t = (...l) => (x) => l.includes(x);
  assert.ok(R.soloATC(t("atc"))); assert.ok(!R.soloATC(t("atc", "jefe_atc"))); assert.ok(!R.soloATC(t("administracion")));
  const c = (o, tipo) => R.chatPermitido({ tipo: tipo || "privado", miembros: ["a1", o] }, "a1", "j", { a1: 1, a2: 1, j: 1 });
  assert.deepStrictEqual([c("j"), c("a2"), c("dir"), c("j", "grupo"), c("j", "general")], [true, false, true, false, false]);
});
test("terminó sus 40 y tenía listas del día en espera: la Jefa le puede asignar 40 más y le salen primero", () => {
  const A = asig(120, { vence: H }), ult = C.indice(A.slice(0, 40).map((a) => toque(a.key_cliente, "no_interesado", H + "T10:00:00"))), sucs = [{ sucursal: "Uno", atcs: ["a1"], n: 200 }];
  const q = (n) => C.cuotas({ sucs, asignaciones: A, ult: C.indice(A.slice(0, n).map((a) => toque(a.key_cliente, "no_interesado", H + "T10:00:00"))), hoy: H, max: 40 })["a1|Uno"];
  assert.strictEqual(q(39), 0); assert.strictEqual(q(40), 40);   // sin terminar no; al terminar sí
  const d = C.dia(A.concat(asig(40, { lote: H + "T11:00:00", fecha_on: H + "T11:00:00" }, "n")), ult, H, "a1");
  assert.ok(d.pendientes.length === 40 && d.pendientes.every((a) => a.key_cliente[0] === "n")); assert.strictEqual(d.espera.length, 80);
});
test("terminó sus 40 y no le queda nadie: tiene lugar para 40 más", () => {
  const A = asig(40), d = C.dia(A, C.indice(A.map((a) => toque(a.key_cliente, "agendado", H + "T10:00:00"))), H, "a1");
  assert.deepStrictEqual([d.pendientes.length, d.libre, d.tandas], [0, 40, 1]);
});
