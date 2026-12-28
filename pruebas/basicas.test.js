/* Listas del día de cada ATC (functions/auto-logica.js «basicas»). Datos inventados. */
const test = require("node:test"); const assert = require("node:assert");
const L = require("../functions/auto-logica.js");
const hoy = "2026-12-28", ahora = "2026-12-28T10:30:00.000Z";
const eq = [{ key: "a", nombre: "Ana", sucursales: ["Norte"], estado: 1 }, { key: "b", nombre: "Bea", sucursales: ["Norte"], estado: 1 }, { key: "z", nombre: "Zoe", sucursales: ["Oeste"], estado: 0 }];
const f = (k, fin, mas) => Object.assign({ key_usuario: k, cliente: "CLIENTE " + k, telefono: "70000000", paquete: "Plan mensual", fecha_inicio: "2026-11-28", fecha_fin: fin, sucursal: "Norte " }, mas);
const correr = (filas, asig, mas) => L.basicas(Object.assign({ hoy, ahora, filas, asig: asig || {}, vivas: Object.keys(asig || {}).filter((k) => asig[k].vence).map((k) => Object.assign({ id: k }, asig[k])), equipo: eq, quitadas: {}, ventana: 7, contactados: null }, mas));

test("bloques sin repetir días", () => {
  assert.deepStrictEqual(["2026-12-28", "2026-12-27", "2026-12-26", "2026-12-21", "2026-12-20", "2026-12-29", "2026-12-30", "2026-12-31"].map((d) => L.bloqueVence(d, hoy)), ["hoy", "ayer", "semana", "semana", null, "prox", "prox", null]);
});
test("reparte parejo entre las ATC de la sucursal y deja juntos a los del mismo paquete", () => {
  const r = correr(["1", "2", "3", "4"].map((k) => f(k, hoy)).concat([f("5", "2026-12-27", { key_paquete_venta: "p" }), f("6", "2026-12-27", { key_paquete_venta: "p" })]));
  const de = (x) => r.poner.filter((p) => p.d.key_ejecutiva === x && p.d.vence === hoy).length;
  assert.deepStrictEqual([de("a"), de("b")], [2, 2]);
  const p = r.poner.filter((x) => x.id === "5" || x.id === "6"); assert.equal(p[0].d.key_ejecutiva, p[1].d.key_ejecutiva);
  assert.equal(p[0].d.sucursal, "Norte"); assert.equal(r.resumen.Norte.hoy, 4); assert.equal(p[0].d.grupo_titulo, "Venció ayer");
});
test("respeta la lista de la Jefa: sigue con su ATC y sus contactos", () => {
  const r = correr([f("1", hoy)], { 1: { key_ejecutiva: "b", estado: 1, lote: "x", fecha_on: "2026-12-26T10:00:00Z", promo: "Promo", grupo: "vencen" } });
  assert.deepStrictEqual(r.poner, [{ id: "1", d: { vence: hoy } }]);
});
test("quien renovó sale; si lo sacó la Jefa no vuelve; sin ATC se avisa", () => {
  const v = { key_ejecutiva: "a", estado: 1, basica: true, vence: "2026-12-27", sucursal: "Norte", fecha_on: ahora };
  const r = correr([f("2", hoy), f("3", hoy, { sucursal: "Oeste" })], { 1: v, 2: Object.assign({}, v, { estado: 0, vence: hoy, key_usuario_edicion: "jefa" }) });
  assert.deepStrictEqual(r.poner, [{ id: "1", d: { renovo: hoy } }]); assert.equal(r.renovaron, 1); assert.equal(r.sin_atc, 1); assert.equal(r.resumen.Oeste.atc, 0);
});
test("segunda vuelta sin cambios no escribe nada; al día siguiente solo cambia el texto", () => {
  const r = correr([f("1", hoy)]), doc = r.poner[0].d;
  assert.equal(correr([f("1", hoy)], { 1: doc }).poner.length, 0);
  const m = correr([f("1", hoy)], { 1: doc }, { hoy: "2026-12-29" }).poner[0].d;
  assert.equal(m.grupo_titulo, "Venció ayer"); assert.ok(!("key_ejecutiva" in m) && !("fecha_on" in m));
});
test("lo viejo sin contactar se da de baja; lo contactado queda para seguimiento hasta 30 días", () => {
  const v = (x) => ({ key_ejecutiva: "a", estado: 1, basica: true, vence: x, sucursal: "Norte", fecha_on: x });
  const filas = ["1", "2", "3"].map((k) => f(k, "2026-12-15")), asig = { 1: v("2026-12-15"), 2: v("2026-12-15"), 3: v("2026-11-20") };
  const r = correr(filas, asig, { ventana: 30, contactados: new Set(["2", "3"]) });
  assert.deepStrictEqual(r.poner.map((p) => [p.id, p.d.estado]), [["1", 0], ["3", 0]]);
});
test("sin sucursal cargada: vale la lista que le dio la Jefa; lo que tomó sola de la cola no", () => {
  const eq2 = [{ key: "a", nombre: "Ana", sucursales: [], estado: 1 }, { key: "b", nombre: "Bea", sucursales: [], estado: 1 }];
  const l = (k, reg) => ({ key_ejecutiva: k, key_usuario_registro: reg, estado: 1, lote: "x", sucursal: "Norte", fecha_on: "2026-12-26T10:00:00Z" });
  const r = correr([f("1", hoy), f("2", hoy)], {}, { equipo: eq2, listas: [l("a", "jefa"), l("b", "b")] });
  assert.deepStrictEqual(r.poner.map((p) => p.d.key_ejecutiva), ["a", "a"]); assert.equal(r.sin_atc, 0); assert.equal(r.poner[0].d.sucursal, "Norte");
});
test("la ATC que ya no trabaja suelta los clientes sin contactar; los contactados y los que movió la Jefa quedan", () => {
  const v = (m) => Object.assign({ key_ejecutiva: "b", estado: 1, basica: true, vence: hoy, sucursal: "Norte", fecha_on: ahora, grupo_titulo: "Vence hoy" }, m);
  const r = correr(["1", "2", "3"].map((k) => f(k, hoy)), { 1: v(), 2: v(), 3: v({ key_usuario_edicion: "jefa" }) }, { actividad: new Set(["a"]), contactos: new Set(["2"]) });
  assert.deepStrictEqual(r.poner.filter((p) => p.nuevo).map((p) => [p.id, p.d.key_ejecutiva]), [["1", "a"]]); assert.deepStrictEqual(r.inactivas, ["b"]);
});
test("si a una ATC de la sucursal no le tocó nadie, se reparte de nuevo y después queda quieto", () => {
  const filas = ["1", "2", "3", "4"].map((k) => f(k, hoy)), asig = {}, act = { contactos: new Set(), actividad: new Set(["a", "b"]) };
  correr(filas, {}, Object.assign({ equipo: [eq[0]] }, act)).poner.forEach((p) => { asig[p.id] = p.d; });
  const r = correr(filas, asig, act); r.poner.forEach((p) => { asig[p.id] = p.nuevo ? p.d : Object.assign({}, asig[p.id], p.d); });
  assert.equal(Object.keys(asig).filter((k) => asig[k].key_ejecutiva === "b").length, 2);
  assert.equal(correr(filas, asig, act).poner.length, 0);
});
