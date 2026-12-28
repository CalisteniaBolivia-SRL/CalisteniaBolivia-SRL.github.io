/* Sacar y poner ATC en una sucursal. Datos inventados. */
const test = require("node:test"); const assert = require("node:assert"); const P = require("../dashboard/atc-puestos.js"); const L = require("../functions/auto-logica.js");
const eq = () => [{ key: "a", nombre: "Ana Paz", sucursales: ["Norte"], estado: 1 }, { key: "b", nombre: "Bea Sol", sucursales: ["Norte"], estado: 1 }, { key: "c", nombre: "Cami Luz", sucursales: ["Sur"], estado: 1 }, { key: "d", nombre: "Dani Rey", sucursales: [], estado: 1 }];
const c = (id, k, s, m) => Object.assign({ key_cliente: id, key_ejecutiva: k, sucursal: s || "Norte", estado: 1, lote: "x", lista_n: 1 }, m);
const ir = (m) => P.cambiar(Object.assign({ equipo: eq(), quitadas: {}, planilla: [], asignaciones: [c("1", "a"), c("2", "a"), c("3", "b"), c("4", "c", "Sur"), c("5", "a", "Sur"), c("6", "a", "Norte", { renovo: "x" })], sucursal: "Norte" }, m));
test("cambiar: los clientes de la que sale pasan a la que entra; otras sucursales no se tocan", () => {
  const r = ir({ sale: "a", entra: "d", planilla: [{ sucursal: "norte", nombre: "Ana Paz Gil" }] });
  assert.deepStrictEqual(r.mover.map((m) => [m.id, m.a]), [["1", "d"], ["2", "d"]]); assert.deepStrictEqual(r.equipo, { a: { sucursales: [] }, d: { sucursales: ["Norte"], estado: 1 } });
  assert.deepStrictEqual(r.quitar, [{ key: "a", sucursal: "Norte" }]); assert.deepStrictEqual(r.planilla, []);
});
test("sacar: se reparten entre las que quedan; si no queda nadie esperan a la próxima", () => {
  assert.deepStrictEqual(ir({ sale: "a" }).mover.map((m) => m.a), ["b", "b"]);
  const r = ir({ sucursal: "Sur", sale: "c" }); assert.equal(r.mover.length, 0); assert.equal(r.esperan, 1);
  const s = ir({ sucursal: "Sur", entra: "d", quitadas: { "c|Sur": {} } }); assert.deepStrictEqual(s.mover.map((m) => [m.id, m.a]), [["4", "d"]]);
});
test("mudar deja la sucursal anterior; sin mudar atiende las dos; volver a poner anula la baja", () => {
  const r = ir({ entra: "c", mudar: true }); assert.deepStrictEqual(r.equipo.c.sucursales, ["Norte"]); assert.equal(r.esperan, 1); assert.equal(r.mover.length, 0);
  assert.deepStrictEqual(ir({ entra: "c" }).equipo.c.sucursales, ["Sur", "Norte"]);
  assert.deepStrictEqual(ir({ entra: "a", quitadas: { "a|Norte": {} } }).devolver, ["a|Norte"]);
});
test("quien no ingresó se anota por nombre y el servidor la ubica sola al entrar", () => {
  const r = ir({ nombre: "Eva Mar" }); assert.deepStrictEqual(r.planilla, [{ sucursal: "Norte", nombre: "Eva Mar" }]); assert.ok(ir({ nombre: "Eva" }).error);
  const e = [{ key: "e", nombre: "EVA MAR RIOS", sucursales: [], estado: 1 }];
  assert.deepStrictEqual(L.ubicar(e, r.planilla, {}), [{ key: "e", sucursal: "Norte" }]); assert.deepStrictEqual(L.ubicar(e, r.planilla, { "e|Norte": 1 }), []);
});
test("la propuesta sale de la lista de la Jefa, no de lo que tomó sola", () => {
  assert.equal(P.sugerida({ key: "d" }, [c("1", "d", "Sur", { key_usuario_registro: "j" }), c("2", "d", "Norte", { key_usuario_registro: "d" }), c("3", "d", "Norte", { key_usuario_registro: "d" })]), "Sur");
});
test("con sucursal cargada manda la cargada, no una lista vieja de otra", () => {
  const hoy = "2026-12-28", r = L.basicas({ hoy, ahora: hoy + "T10:00:00Z", equipo: eq(), asig: {}, vivas: [], filas: [{ key_usuario: "9", cliente: "X", fecha_fin: hoy, sucursal: "Norte" }], listas: [{ key_ejecutiva: "c", key_usuario_registro: "j", estado: 1, lote: "x", sucursal: "Norte", fecha_on: hoy }], actividad: new Set(["c"]) });
  assert.notEqual(r.poner[0].d.key_ejecutiva, "c");
});
