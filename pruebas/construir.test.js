/* Construir y vender (dashboard/construir-logica.js). Números inventados. */
const test = require("node:test"), assert = require("node:assert"), C = require("../dashboard/construir-logica.js");
const S = C.supuestos({}, { costo: 1000, crowd_pct: 60, tasa: 12, meses_obra: 2, meses_venta: 3, deja: 10, precio: 1500, cuota: 200, regalia: 10, venta_mes: 400 }), HOY = "2030-01-15";

test("sucursal tipo: costo, intereses, venta y lo que queda", () => {
  const r = C.cuenta(S);
  assert.deepStrictEqual([r.crowd, r.propio, r.meses, r.interes, r.opera, r.entra, r.gana, r.libre, r.regaliaMes], [600, 400, 5, 30, 30, 1700, 700, 1100, 40]);
  assert.strictEqual(r.libre - r.propio, r.gana);
  assert.strictEqual(C.cuenta(Object.assign({}, S, { precio: r.minimo })).gana, 0);
});
test("lo guardado manda, también el 0; vacío vuelve a lo automático; el precio nunca se guarda acá", () => {
  assert.strictEqual(C.supuestos({ costo: 0 }, { costo: 5 }).costo, 0);
  assert.strictEqual(C.supuestos({ costo: null }, { costo: 5 }).costo, 5);
  assert.strictEqual(C.supuestos({ precio: 9 }, { precio: 5 }).precio, 5);
  assert.strictEqual(C.supuestos({ crowd_pct: 150 }, {}).crowd_pct, 100);
});
test("meses: suma y diferencia cruzando el año", () => {
  assert.strictEqual(C.sumar("2030-11", 3), "2031-02"); assert.strictEqual(C.entre("2030-11", "2031-02"), 3); assert.strictEqual(C.entre("2031-02", "2030-11"), 0);
});
test("sin presupuesto usa la sucursal tipo; con fondos iguales da lo mismo que la cuenta tipo", () => {
  const r = C.obra({ fondos: [{ t: "crowd", m: 600 }, { t: "propio", m: 400 }] }, S, HOY);
  assert.ok(r.tipo); assert.deepStrictEqual([r.costo, r.abre, r.vende, r.interes, r.falta, r.gana], [1000, "2030-03", "2030-06", 30, 0, 700]);
});
test("en obra cuenta lo mayor de cada rubro y avisa; terminada, lo gastado", () => {
  const items = [{ c: "Obra", plan: 500, real: 650 }, { c: "Equipos", plan: 300, real: 100 }];
  const a = C.obra({ etapa: "obra", items }, S, HOY); assert.strictEqual(a.costo, 950); assert.strictEqual(a.falta, 950); assert.match(a.avisos.join(" "), /presupuesto en Obra/);
  assert.strictEqual(C.obra({ etapa: "abierta", items }, S, HOY).costo, 750);
});
test("si pasó el mes y no se vendió, los intereses siguen; vendida, se cortan", () => {
  const o = { etapa: "venta", inicio: "2029-01", abre: "2029-03", vende: "2029-07", fondos: [{ t: "crowd", m: 1000 }] };
  const a = C.obra(o, S, HOY), b = C.obra(Object.assign({}, o, { etapa: "vendida", cobrado: 500, devuelto: 1000 }), S, HOY);
  assert.strictEqual(a.interes, 120); assert.match(a.avisos.join(" "), /suma intereses/);
  assert.strictEqual(b.interes, 60); assert.strictEqual(b.porCobrar, 1200); assert.strictEqual(b.devolver, 60);
});
test("total separa lo ganado de lo esperado", () => {
  const l = [C.obra({}, S, HOY), C.obra({ etapa: "vendida" }, S, HOY)], t = C.total(l);
  assert.strictEqual(t.ganado, l[1].gana); assert.strictEqual(t.esperado, l[0].gana); assert.strictEqual(t.etapas.vendida, 1); assert.strictEqual(t.falta, l[0].falta);
});
test("tasa media por saldo, sin bancos; sin tasas, null", () => {
  assert.strictEqual(C.tasaMedia([{ tasa: 10, saldo: 100 }, { tasa: 20, saldo: 300 }, { tasa: 5, saldo: 900, enPE: true }]), 17.5); assert.strictEqual(C.tasaMedia([]), null);
});
test("datos raros no rompen", () => {
  const r = C.obra({ etapa: "x", items: "no", fondos: null, inicio: "ayer", precio: "abc" }, S, HOY); assert.strictEqual(r.etapa, "plan"); assert.ok(isFinite(r.gana));
});

/* ---------- cuántas por año ---------- */
const P = { caja: 0, tope: 1000, max: 1, reinv: 100, gasto: 0, anios: 1 }, T = Object.assign({}, S, { crowd_pct: 100, tasa: 12, deja: 0, venta_mes: 0 });
test("ritmo: con plata para una sola, se empieza la siguiente el mes en que se vende la anterior", () => {
  const r = C.ritmo(T, P);   // dura 5 meses: empieza en 1, 6 y 11; se venden 2
  assert.deepStrictEqual([r.construidas, r.vendidas, r.anios[0].debe], [3, 2, 1000]);
  assert.strictEqual(r.ganaVentas, 2 * C.cuenta(T).gana); assert.strictEqual(r.caja, r.ganado);
});
test("ritmo: la plata siempre cierra (caja = inicial + ganado − retirado − puesto en obras sin vender)", () => {
  for (const [s, p] of [[S, { caja: 900, tope: 2000, max: 3, reinv: 70, gasto: 5, anios: 6 }], [S, { caja: 5000, tope: 0, max: 9, reinv: 100, gasto: 0, anios: 10 }], [T, { caja: 100, tope: 1500, max: 2, reinv: 0, gasto: 0, anios: 4 }]]) {
    const r = C.ritmo(s, p), u = r.anios[r.anios.length - 1], sinVender = r.construidas - r.vendidas;
    const resto = p.caja + r.ganado - r.retirado - (sinVender * s.costo - u.debe);
    assert.ok(r.caja - resto >= -0.1 && r.caja - resto <= sinVender * s.deja * s.meses_venta + 0.1, r.caja + " / " + resto);
    r.anios.forEach((a) => { assert.ok(a.caja >= -0.01); assert.ok(a.debe <= p.tope + 0.01); });
  }
});
test("ritmo: sin plata no empieza ninguna; más plata o más equipo nunca dan menos; tardar más no da más", () => {
  assert.strictEqual(C.ritmo(T, Object.assign({}, P, { tope: 0 })).construidas, 0); assert.strictEqual(C.ritmo(T, Object.assign({}, P, { tope: 0 })).freno, "nada");
  const b = Object.assign({}, P, { max: 2, anios: 5 }), n = (s, p) => C.ritmo(Object.assign({}, S, s), Object.assign({}, b, p)).construidas, hoy = n();
  assert.ok(n({}, { tope: 3000 }) >= hoy); assert.ok(n({}, { max: 5 }) >= hoy); assert.ok(n({ meses_venta: 9 }) <= hoy);
});
test("ritmo: respeta el máximo de obras a la vez y dice qué frena", () => {
  const r = C.ritmo(S, { caja: 1e6, tope: 0, max: 2, reinv: 100, anios: 1 });
  assert.strictEqual(r.construidas, 12); assert.strictEqual(r.freno, "equipo");   // 2 cada 2 meses
  assert.strictEqual(C.ritmo(T, P).freno, "plata");
});
test("ritmo: la regalía empieza después de vender y se le resta el gasto", () => {
  const r = C.ritmo(Object.assign({}, S, { crowd_pct: 100 }), Object.assign({}, P, { gasto: 15 }));   // se venden en 6 y 11: 6 + 1 meses
  assert.strictEqual(r.regaliaMes, 50); assert.strictEqual(r.regalias, 7 * 25);
});
test("ritmo: casos raros terminan (plazos en 0, costo 0)", () => {
  assert.ok(C.ritmo(Object.assign({}, S, { meses_obra: 0, meses_venta: 0 }), { caja: 1e5, tope: 0, max: 2, anios: 2 }).construidas > 0);
  assert.strictEqual(C.ritmo(Object.assign({}, S, { costo: 0 }), P).construidas, 0);
});
test("kit y obra civil: cada parte se cambia sola y sin obra civil no hay costo", () => {
  assert.deepStrictEqual(C.partes({ costo: 100, kit: 40 }), { kit: 40, civil: 60, total: 100 });
  assert.deepStrictEqual(C.cambiarParte({ costo: 100 }, "kit", 0), { kit: 0, costo: 100 });
  assert.deepStrictEqual(C.cambiarParte({ costo: 100, kit: 40 }, "kit", 50), { kit: 50, costo: 110 });
  assert.deepStrictEqual(C.cambiarParte({ costo: 100, kit: 40 }, "civil", 20), { kit: 40, costo: 60 });
  assert.deepStrictEqual(C.cambiarParte({}, "kit", 40), { kit: 40, costo: null });
  assert.deepStrictEqual(C.cambiarParte({ costo: 60, kit: 40 }, "civil", null), { kit: 40, costo: null });
});
test("una sucursal nueva arranca con el kit y la obra civil; sin obra civil avisa", () => {
  const s = C.supuestos({ costo: 100, kit: 40 }, {}), a = C.obra({ items: C.rubros({ costo: 100, kit: 40 }) }, s, "2030-01-10");
  assert.strictEqual(a.costo, 100); assert.ok(!a.avisos.some((x) => /obra civil/.test(x)));
  const b = C.obra({ items: C.rubros({ kit: 40 }) }, s, "2030-01-10"); assert.ok(b.avisos.some((x) => /obra civil/.test(x)));
});
