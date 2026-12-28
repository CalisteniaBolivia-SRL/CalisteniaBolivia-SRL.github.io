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
