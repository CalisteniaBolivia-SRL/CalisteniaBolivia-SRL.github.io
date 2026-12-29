/* Estudio de mercado interno: cuentas del servidor y de la pantalla. Todo inventado. */
const test = require("node:test"), assert = require("node:assert");
const M = require("../functions/crm-mercado.js"), L = require("../dashboard/mercado-interno-logica.js");
process.env.GCLOUD_PROJECT = process.env.GCLOUD_PROJECT || "prueba";
let S = null; try { S = require("../functions/crm.js")._internos; } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
const si = { skip: S ? false : "faltan los paquetes de functions/" };
const f = (id, mes, o) => [id, (o && o.s) || "Centro", (o && o.p) || "Mensual", (o && o.m) || 100, mes, 1];
const P = M.personas([{ key: "a", sexo: "Femenino", fecha_nacimiento: "2000-12-15" }, { key: "b", sexo: "Masculino", fecha_nacimiento: "1980-01-01" }, { key: "c", sexo: null }]);
const total = (r) => L.sumar(r.c);

test("sexo y edad: solo lo que dice la ficha, con la edad de ese mes", () => {
  assert.deepStrictEqual(["Femenino", "Mujer", "Masculino", "Hombre", null, "Otro"].map(M.sexo), ["F", "F", "M", "M", "?", "?"]);
  assert.equal(M.banda("2008-06-10", "2026-05"), "menos18"); assert.equal(M.banda("2008-06-10", "2026-06"), "18a24"); assert.equal(M.banda("2026-01-01", "2026-06"), "sd"); assert.equal(M.banda("1900-01-01", "2026-06"), "sd"); assert.equal(M.banda("", "2026-06"), "sd");
});
test("un dato de relleno no se usa: todos el mismo sexo, o una fecha repetida de más", () => {
  const p = M.personas(Array.from({ length: 40 }, (x, i) => ({ key: "k" + i, sexo: i % 2 ? "Masculino" : null }))); assert.equal(p.dudoso, false);
  const q = M.personas(Array.from({ length: 80 }, (x, i) => ({ key: "k" + i, sexo: i % 2 ? "Masculino" : null }))); assert.equal(q.dudoso, true); assert.equal(q.M.get("k1")[0], "?");
  const r = M.personas(Array.from({ length: 80 }, (x, i) => ({ key: "k" + i, sexo: i % 2 ? "Masculino" : "Femenino", fecha_nacimiento: i < 40 ? "1990-01-01" : "19" + (50 + i % 40) + "-02-03" }))); assert.equal(r.M.get("k1")[1], ""); assert.notEqual(r.M.get("k60")[1], ""); assert.equal(r.dudoso, false);
});
test("ventas: sin anuladas ni gratis; el plan de dos cuenta una venta y dos personas", () => {
  const v = { fecha: "2026-05-02T10:00:00", precio: 300, paquete: " Plan  dúo ", sucursal: "Centro ", clientes: [{ key_usuario: "a" }, { key_usuario: "b" }] };
  assert.deepStrictEqual(M.deBolivia(v), [["a", "Centro", "Plan dúo", 150, "2026-05-02", 1], ["b", "Centro", "Plan dúo", 150, "2026-05-02", 0]]);
  assert.deepStrictEqual(M.deBolivia(Object.assign({}, v, { precio: 0 })), []); assert.deepStrictEqual(M.deBolivia(Object.assign({}, v, { anulada: true })), []);
  assert.deepStrictEqual(M.deParaguay({ f: "2026-05-02", membresias: 200, cl: "a", p: { Agua: 5, Mensual: 200 } }), [["a", "Multiplaza", "Mensual", 200, "2026-05-02", 1]]);
  assert.deepStrictEqual(M.deParaguay({ f: "2026-05-02", membresias: 0, snacks: 5, cl: "a" }), []); assert.deepStrictEqual(M.deParaguay({ f: "2026-05-02", membresias: 9, anul: true }), []);
});
test("nuevos, siguen y volvieron; quién vuelve a comprar solo cuando pasaron 100 días", () => {
  const B = { "2026-01": [f("a", "2026-01-10"), f("b", "2026-01-12")], "2026-02": [f("a", "2026-02-09")], "2026-08": [f("a", "2026-08-01"), f("a", "2026-08-20", { s: "Norte" }), f("c", "2026-08-02"), f("", "2026-08-03")] };
  const R = M.contar(B, P, "2026-09-10", true), t = (m) => { const r = total(R[m]); return [r.clientes, r.ventas, r.monto, r.N, r.R, r.V, r.volvieron]; };
  assert.deepStrictEqual(t("2026-01"), [2, 2, 200, 2, 0, 0, 1]); assert.deepStrictEqual(t("2026-02"), [1, 1, 100, 0, 1, 0, 0]); assert.deepStrictEqual(t("2026-08"), [2, 4, 400, 1, 0, 1, 0]);
  assert.equal(R["2026-01"].rep, true); assert.equal(R["2026-08"].rep, false);
  const g = L.grupos(R["2026-08"].c, "sucursal"); assert.equal(g.Norte.clientes, 1); assert.equal(g.Norte.monto, 100); assert.equal(g.Centro.clientes, 1); assert.equal(g.Centro.monto, 300);   // cuenta en su última compra; la plata, donde se vendió
  const X = M.contar(B, P, "2026-09-10", false); assert.equal(total(X["2026-01"]).N, 0); assert.equal(total(X["2026-01"])["?"], 2); assert.equal(total(X["2026-02"]).R, 1);
  for (const m of Object.keys(R)) assert.ok(!/"(a|b|c)"/.test(JSON.stringify([R[m].c, R[m].p])), "no sale ningún cliente");
});
test("pantalla: filtros, porcentajes sin contar «sin dato» y medidas que faltan", () => {
  const c = [["Centro", "F", "25a34", "N", 30, 30, 3000, 9], ["Centro", "M", "35a44", "R", 10, 10, 2000, 6], ["Norte", "?", "sd", "R", 20, 20, 2000, 5]], D = { hoy: "2026-09-10", meses: { "2026-07": { c, rep: true }, "2026-08": { c: c.map((x) => x.slice(0, 4).concat([x[4] * 2, x[5] * 2, x[6] * 2, 0])), rep: false }, "2026-09": { c, rep: false } } };
  assert.equal(L.sumar(L.filtrar(c, { sucursal: "Centro", sexo: "F" })).clientes, 30); assert.equal(L.MEDIDA.mujeres.de(L.sumar(c)), 75); assert.equal(L.MEDIDA.recompra.de(L.sumar(c), false), null); assert.equal(Math.round(L.MEDIDA.recompra.de(L.sumar(c), true)), 33);
  assert.equal(L.cerrado(["2026-07", "2026-08", "2026-09"], D.hoy), "2026-08"); assert.equal(L.mover("2026-01", -1), "2025-12"); assert.equal(L.cambio(5, 0), null);
  const pl = (n) => "Bs " + Math.round(n), t = L.lecturas(D, "2026-08", {}, pl).join(" "); assert.match(t, /mujeres de 25 a 34, 75 de cada 100/); assert.match(t, /100 % más clientes que en julio/);
  assert.doesNotMatch(L.lecturas(D, "2026-09", {}, pl).join(" "), /mes anterior|que en/); assert.match(L.lecturas(D, "2026-07", { sexo: "M" }, pl)[0], /muy pocos/);
  assert.deepStrictEqual(L.planes([["Centro", "A", "F", "sd", 3, 30], ["Norte", "A", "M", "sd", 1, 10], ["Centro", "B", "F", "sd", 9, 90]], { sucursal: "Centro" }).map((x) => [x.plan, x.ventas]), [["B", 9], ["A", 3]]);
});
const AHORA = Date.parse("2026-12-29T15:00:00Z"), tk = (t, py) => ({ cm: 1, uid: "u", nombre: "Persona", vence: AHORA + 1e9, tableros: t, tableros_py: py || t });
function mundo(datos, op) {
  const D = new Map(Object.entries(datos || {})), cp = (x) => JSON.parse(JSON.stringify(x)), doc = (c, id) => ({ get: async () => ({ id, exists: D.has(c + "/" + id), data: () => cp(D.get(c + "/" + id)) }), set: async (v) => { D.set(c + "/" + id, cp(v)); }, delete: async () => { D.delete(c + "/" + id); } });
  const db = { collection: (c) => ({ doc: (id) => doc(c, id), get: async () => ({ docs: [...D.keys()].filter((k) => k.split("/")[0] === c).map((k) => ({ id: k.slice(c.length + 1), data: () => cp(D.get(k)) })) }) }) }, n = { ventas: 0 };
  const m = S.crear({ db, ahora: () => AHORA, clientes: async () => [{ key: "ka", key_calistenia: "a", nombres: "Ana Inventada", sexo: "Femenino", fecha_nacimiento: "2000-01-02" }], calistenia: async (x, a) => { n.ventas++; if (op && op.falla && n.ventas > op.falla) throw new Error("se cortó"); assert.equal(x, "listar_ventas"); const F = Array.from({ length: 3 }, () => ({ fecha: a.desde + "T10:00:00", precio: 100, paquete: "Mensual", sucursal: "Centro", clientes: [{ key_usuario: "a", nombre: "Ana Inventada" }] })); return { total: 3, filas: F.slice(a.offset, a.offset + 2), siguiente_offset: a.offset + 2 < 3 ? a.offset + 2 : null }; } });
  return { D, n, m };
}
test("servidor: baja la historia una vez, sigue donde quedó y no guarda nombres", si, async () => {
  const w = mundo({}, { falla: 5 }); let r = await w.m.mercado("bolivia", AHORA + 1); assert.ok(r.faltan > 50); assert.equal(r.error, "se cortó");
  const w2 = mundo(Object.fromEntries([...w.D].filter(([k]) => /^crm_mercado/.test(k)))); r = await w2.m.mercado("bolivia", AHORA + 1); assert.equal(r.faltan, 0); assert.equal(r.meses, 65); const antes = w2.n.ventas; await w2.m.mercado("bolivia", AHORA + 1); assert.equal(w2.n.ventas - antes, 4);   // solo el mes actual y el anterior
  const v = await w2.m.atender({ pais: "bolivia", accion: "mercado" }, tk(["direccion"])); assert.equal(Object.keys(v.meses).length, 65); assert.equal(L.sumar(v.meses["2026-05"].c).monto, 300); assert.equal(L.sumar(v.meses["2021-08"].c).N, 1); assert.ok(!/Inventada|"a"/.test(JSON.stringify(v))); assert.ok(![...w2.D.values()].some((x) => /Inventada/.test(JSON.stringify(x))));
  assert.equal((await w2.m.atender({ pais: "bolivia", accion: "mercado", mes: "2026-05" }, tk(["administracion"]))).p[0][1], "Mensual");
});
test("servidor: Paraguay sale de sus ventas y cada país lee lo suyo; solo Dirección y Administración", si, async () => {
  const w = mundo({ "py_ventas/2026-11": { ventas: { x: { f: "2026-11-03", membresias: 200, cl: "a", p: { Mensual: 200 } }, y: { f: "2026-11-03", membresias: 0, snacks: 9, cl: "a" } } } });
  assert.equal((await w.m.atender({ pais: "paraguay", accion: "mercado" }, tk(["direccion"]))).vacio, true); const r = await w.m.atender({ pais: "paraguay", accion: "mercado_traer" }, tk(["direccion"])); assert.deepStrictEqual([r.meses, r.faltan, w.n.ventas], [1, 0, 0]);
  assert.equal((await w.m.atender({ pais: "bolivia", accion: "mercado" }, tk(["direccion"]))).vacio, true); assert.equal(L.sumar((await w.m.atender({ pais: "paraguay", accion: "mercado" }, tk([], ["administracion"]))).meses["2026-11"].c).monto, 200);
  for (const t of [["jefe_atc"], ["atc"], ["marketing"]]) for (const a of ["mercado", "mercado_traer"]) await assert.rejects(w.m.atender({ pais: "paraguay", accion: a }, tk(t)), (e) => e.status === 403);
});
