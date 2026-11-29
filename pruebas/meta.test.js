const test = require("node:test"); const assert = require("node:assert");
const M = require("../dashboard/meta-logica.js");
test("ritmo del mes: proyección y lo que hace falta por día", () => {
  const r = M.ritmo(600000, 300000, 15, 30);
  assert.equal(r.porDia, 20000); assert.equal(r.proyeccion, 600000); assert.equal(r.faltaProy, 0);
  assert.equal(r.falta, 300000); assert.equal(r.necesarioDia, 20000); assert.equal(r.debiaIr, 300000);
  const b = M.ritmo(600000, 200000, 20, 30);
  assert.equal(b.proyeccion, 300000); assert.equal(b.faltaProy, 300000); assert.equal(b.necesarioDia, 40000); assert.equal(b.semanas, 2);
});
test("palancas ordenadas por lo que rinden y plan que suma hasta cubrir", () => {
  const l = M.palancas({ ticket: 200, porVencer: 500, vencidos: 900, activos: 2600, ventasPromoResto: 300, ticketRegular: 250, ticketPromo: 150 });
  assert.deepEqual(l.map((p) => p.id), ["renovar", "recuperar", "referidos", "ticket"]);
  assert.equal(l[0].extra, 100); assert.equal(l[0].potencial, 20000);
  assert.equal(l[1].extra, 72); assert.equal(l[1].potencial, 14400);
  const p = M.plan(30000, l);
  assert.equal(p.pasos[0].cubre, 67); assert.equal(p.alcanza, true); assert.equal(p.cubre, 100);
  const sin = M.palancas({ ticket: 0, porVencer: 10 });
  assert.equal(sin.length, 0);
});
test("cada sede con su parte de la meta, la más atrasada primero", () => {
  const s = M.sedes([{ nombre: "Cristo", base: 60, mes: 30000, ticket: 200 }, { nombre: "Sur", base: 40, mes: 10000, ticket: 200 }], 100000, 15, 30);
  assert.equal(s[0].nombre, "Sur"); assert.equal(s[0].meta, 40000); assert.equal(s[0].faltaProy, 20000); assert.equal(s[0].inscripciones, 100);
  assert.equal(s[1].faltaProy, 0);
});
test("día flojo de la semana y pedido para el Estudio creativo", () => {
  const f = [];
  for (let d = 1; d <= 28; d++) { const g = "2026-11-" + String(d).padStart(2, "0"); const w = new Date(g + "T12:00:00Z").getUTCDay(); f.push({ grupo: g, total: w === 0 ? 0 : w === 3 ? 5000 : 20000 }); }
  const x = M.porDiaSemana(f);
  assert.equal(x.flojo.dia, "miércoles");
  assert.match(M.pedidoCreativo({ id: "recuperar", extra: 72 }, "paraguay"), /Paraguay.*72 ventas/);
});
