/* Aviso «La app se actualizó»: avisa una sola vez por versión nueva y nunca en la primera corrida. */
const test = require("node:test"); const assert = require("node:assert");
let M; try { M = require("../functions/app-previa-aviso.js")._internos; } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
const sinDeps = { skip: !M && "faltan las dependencias de functions/ (npm ci)" };
const deps = (commit, guardado) => { const avisos = []; return { avisos, traer: async () => ({ ok: true, json: async () => ({ commit, version: "2.0.72", fecha: "2026-12-13T10:00:00Z", mensaje: "Puntos y canje" }) }),
  estado: { get: async () => ({ exists: !!guardado.d, data: () => guardado.d }), set: async (d) => { guardado.d = d; } }, avisar: async (pais, tipo, titulo, cuerpo, ruta) => { avisos.push([pais, tipo, titulo, cuerpo, ruta]); return 1; } }; };
test("primera corrida: toma nota y no avisa", sinDeps, async () => { const g = {}, d = deps("abc1234", g); const r = await M.revisar(d); assert.equal(r.cambio, false); assert.equal(g.d.commit, "abc1234"); assert.equal(d.avisos.length, 0); });
test("misma versión: no avisa; versión nueva: avisa a los dos países una vez", sinDeps, async () => {
  const g = { d: { commit: "abc1234" } }; let d = deps("abc1234", g); assert.deepEqual(await M.revisar(d), { cambio: false }); assert.equal(d.avisos.length, 0);
  d = deps("def5678", g); const r = await M.revisar(d); assert.equal(r.cambio, true); assert.equal(r.enviados, 2);
  assert.deepEqual(d.avisos.map((a) => a[0] + " " + a[1] + " " + a[4]), ["bolivia app app-prueba.html", "paraguay app app-prueba.html"]); assert.match(d.avisos[0][2], /La app se actualizó · 2\.0\.72/); assert.equal(d.avisos[0][3], "Puntos y canje");
  d = deps("def5678", g); assert.deepEqual(await M.revisar(d), { cambio: false });
});
test("version.json roto o caído: no hace nada", sinDeps, async () => { const g = {}; const r = await M.revisar({ traer: async () => ({ ok: false }), estado: { get: async () => ({ exists: false }), set: async () => { g.x = 1; } } }); assert.equal(r.cambio, false); assert.equal(g.x, undefined); });
