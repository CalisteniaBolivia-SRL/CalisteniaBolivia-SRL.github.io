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
