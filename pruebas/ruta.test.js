const test = require("node:test"); const assert = require("node:assert");
const R = require("../dashboard/ruta-logica.js");
const SUC = [["Berea", -17.84, -63.24], ["Busch", -17.77, -63.21], ["Chonta", -17.7, -63.16], ["Cristo", -17.77, -63.18], ["Cusis", -17.76, -63.17], ["Equipetrol", -17.76, -63.2],
  ["Guaracachi", -17.78, -63.14], ["Mutualista", -17.77, -63.16], ["Pirai", -17.8, -63.22], ["Santos Dumont", -17.84, -63.18], ["Sur", -17.81, -63.17]].map(([n, la, lo]) => ({ key: n, nombre: n, lat: la, lon: lo }));
const SUP = [{ key: "u1", nombre: "Michell" }, { key: "u2", nombre: "Marco" }];
const todas = (r) => r.flatMap((x) => x.dias.flat()).map((s) => s.key).sort();

test("todas las sucursales quedan asignadas una sola vez", () => {
  const r = R.armar(SUC, SUP); assert.deepEqual(todas(r), SUC.map((s) => s.key).sort());
});
test("reparto parejo entre supervisores (diferencia máx. 1)", () => {
  const r = R.armar(SUC, SUP), n = r.map((x) => x.dias.flat().length); assert.ok(Math.abs(n[0] - n[1]) <= 1, String(n));
});
test("cada supervisor tiene visitas de lunes a sábado, parejas", () => {
  const r = R.armar(SUC, SUP); r.forEach((x) => { assert.equal(x.dias.length, 6); const c = x.dias.map((d) => d.length); assert.ok(Math.max(...c) - Math.min(...c) <= 1, String(c)); });
});
test("un solo supervisor recorre todas", () => { const r = R.armar(SUC, [SUP[0]]); assert.equal(r[0].dias.flat().length, 11); });
test("zonas: el recorrido de cada supervisor es más corto que repartir al azar", () => {
  const r = R.armar(SUC, SUP);
  const largo = (l) => l.slice(1).reduce((s, x, i) => s + R.km(l[i], x), 0);
  const zonas = r.reduce((s, x) => s + largo(x.dias.flat()), 0);
  const alternado = [SUC.filter((_, i) => i % 2 === 0), SUC.filter((_, i) => i % 2 === 1)].reduce((s, l) => s + largo(l), 0);
  assert.ok(zonas < alternado, zonas + " vs " + alternado);
});
test("sucursal sin ubicación igual se asigna", () => { const r = R.armar(SUC.concat([{ key: "X", nombre: "Sin mapa" }]), SUP); assert.ok(todas(r).includes("X")); });
test("sin supervisores no arma nada", () => { assert.deepEqual(R.armar(SUC, []), []); });
test("lunes de la semana", () => { assert.equal(R.lunes("2026-11-26"), "2026-11-23"); assert.equal(R.lunes("2026-11-23"), "2026-11-23"); assert.equal(R.lunes("2026-11-29"), "2026-11-23"); assert.equal(R.fechaDia("2026-11-23", 5), "2026-11-28"); });
test("avance cuenta visitas hechas", () => {
  const r = R.armar(SUC, SUP), a = R.avance(r, [{ key_sucursal: "Cristo" }, { key_sucursal: "Sur" }]);
  assert.equal(a.total, 11); assert.equal(a.hechas, 2); assert.equal(a.pct, 18);
});
test("link de mapa con paradas", () => { const l = R.linkMapa(SUC.slice(0, 3)); assert.ok(/destination=-17.7,-63.16/.test(l) && /waypoints=/.test(l)); });
test("reparto fijo con tamaños pedidos y zonas compactas", () => {
  const as = R.proponerReparto(SUC, SUP, [5, 6]);
  const de = (k) => Object.keys(as).filter((s) => as[s] === k);
  assert.equal(de("u1").length, 5); assert.equal(de("u2").length, 6);
  assert.ok(!(de("u1").includes("Guaracachi") && de("u1").includes("Berea")), "Guaracachi y Berea quedan en zonas distintas");
});
test("ruta fija: cada uno solo sus sucursales, 2 por día sin repetir en el día, las grandes más veces", () => {
  const as = R.proponerReparto(SUC, SUP, [5, 6]);
  const r = R.armarFijo(SUC, SUP, as, { pesos: { Cristo: 425, Cusis: 319, Berea: 293 } });
  r.forEach((x) => {
    x.dias.forEach((d) => { assert.ok(d.length <= 2); assert.equal(new Set(d.map((s) => s.key)).size, d.length); d.forEach((s) => assert.equal(as[s.key], x.supervisor.key)); });
    assert.equal(x.dias.flat().length, 12);
    const mias = Object.keys(as).filter((k) => as[k] === x.supervisor.key);
    mias.forEach((k) => assert.ok(x.dias.flat().some((s) => s.key === k), k + " se visita"));
  });
});
test("agenda del turno: horarios en orden y dentro de las 8 horas", () => {
  const ag = R.agenda([SUC[0], SUC[8]], { inicio: "08:00", horas: 8 });
  assert.equal(ag[0].llega, "08:00"); assert.ok(ag[1].llega > ag[0].sale); assert.ok(ag.cierre.hasta <= "16:00");
  assert.equal(R.tareas(180).reduce((a, t) => a + t.min, 0), 180);
});
test("metas: mes = promedio de 3 meses + 10 %, semana = su parte del mes", () => {
  assert.equal(R.metaMensual(200, 10), 220);
  assert.equal(R.metaSemanal(300, "2026-11-09"), 70);
  const partida = R.metaSemanal(300, "2026-11-30");   // 1 día de noviembre y 6 de diciembre
  assert.ok(partida > 60 && partida < 75);
});
test("avance cuenta cada parada (día + sucursal)", () => {
  const ruta = [{ supervisor: { key: "u1" }, dias: [[{ key: "A" }], [{ key: "A" }], [], [], [], []] }];
  assert.equal(R.avance(ruta, [{ key_sucursal: "A", dia: 0 }]).hechas, 1);
});

test("plan por día: cada supervisor va a lo que se le marcó, mañana y tarde a la misma sucursal", () => {
  const sucs = [{ key: "A", nombre: "A", lat: -17.7, lon: -63.1 }, { key: "B", nombre: "B", lat: -17.8, lon: -63.2 }, { key: "C", nombre: "C" }];
  const sups = [{ key: "m", nombre: "Mañana" }, { key: "t", nombre: "Tarde" }];
  const plan = { A: { "0": ["m", "t"] }, B: { "0": ["m"], "2": ["t"] }, C: { "5": ["t"] } };
  assert.equal(R.hayPlan(plan), true); assert.equal(R.hayPlan({ A: { "0": [] } }), false); assert.equal(R.hayPlan(null), false);
  const r = R.armarPlan(sucs, sups, plan);
  assert.deepEqual(r[0].dias.map((d) => d.map((s) => s.key).sort()), [["A", "B"], [], [], [], [], []]);
  assert.deepEqual(r[1].dias.map((d) => d.map((s) => s.key)), [["A"], [], ["B"], [], [], ["C"]]);
  // la visita de la mañana no cuenta para la tarde
  const a = R.avance(r, [{ key_sucursal: "A", dia: 0, key_supervisor: "m" }]);
  assert.equal(a.porSupervisor[0].hechas, 1); assert.equal(a.porSupervisor[1].hechas, 0);
});

test("horario de cada turno", () => {
  assert.deepEqual(R.horarioTurno("manana", {}), { turno: "manana", nombre: "Mañana", inicio: "07:00", horas: 6 });
  assert.equal(R.horarioTurno("tarde", { turno_horas: { tarde: { inicio: "14:30", horas: 5 } } }).inicio, "14:30");
  assert.equal(R.horarioTurno("", { hora_inicio: "09:00", horas: 7 }).inicio, "09:00");
});
