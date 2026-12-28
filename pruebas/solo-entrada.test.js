/* «El ERP solo dice sí o no» (functions/index.js). Datos inventados y Firebase simulado. */
const test = require("node:test"); const assert = require("node:assert"); const Module = require("node:module");
let D = {};
const doc = (c, k) => ({ get: async () => ({ exists: D[c + "/" + k] !== undefined, data: () => D[c + "/" + k] }) });
const admin = { initializeApp() {}, apps: [], firestore: Object.assign(() => ({ collection: (c) => ({ doc: (k) => doc(c, k) }) }), { FieldValue: {} }), auth: () => ({ createCustomToken: async (u, c) => c }) };
const nada = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : nada), apply: () => nada, construct: () => nada });
const orig = Module._load;
Module._load = function (id, ...r) { if (id === "firebase-admin") return admin; if (/^firebase-functions|^ws$/.test(id) || (id[0] === "." && r[0] && /functions[\\/]index\.js$/.test(r[0].filename))) return nada; return orig.call(this, id, ...r); };
const { sesionDe } = require("../functions/index.js")._internos; Module._load = orig;
const DUENO = "8f44fa04-0d56-453d-98a9-7af3fc13862d", ON = { modulos: [], tableros: [] };
const u = (mas) => Object.assign({ nombre: "Ana Ejemplo", usuario: "ana", erp_bo: ["direccion", "administracion"], erp_py: [], roles_bo: ["r1"], roles_py: [] }, mas);

test("apagado: un rol sin elegir sigue con lo que le da el ERP", async () => {
  D = { "cm_usuario/a": u() }; const s = await sesionDe("a", 1);
  assert.deepStrictEqual(s.tableros, ["direccion", "administracion"]); assert.strictEqual(s.modulos.bolivia, null);
});
test("prendido: el rol sin elegir entra pero no ve nada; el elegido ve lo suyo", async () => {
  D = { "cm_usuario/a": u(), "cm_rol_cfg/_solo_entrada_bolivia": ON }; let s = await sesionDe("a", 1);
  assert.deepStrictEqual(s.tableros, []); assert.deepStrictEqual(s.modulos.bolivia, []); assert.deepStrictEqual(s.token.tableros, []);
  D["cm_rol_cfg/r1"] = { modulos: ["atc"], tableros: ["atc"] }; s = await sesionDe("a", 1);
  assert.deepStrictEqual(s.tableros, ["atc"]); assert.deepStrictEqual(s.modulos.bolivia, ["atc"]);
  D["cm_usuario/a"] = u({ erp_bo: [] }); assert.deepStrictEqual((await sesionDe("a", 1)).tableros, []);   // sin el sí del ERP no hay nada
});
test("prendido: el dueño y los inversionistas de /accionistas no cambian, y es por país", async () => {
  D = { ["cm_usuario/" + DUENO]: u(), "cm_usuario/i": u({ erp_bo: ["accionistas"], roles_bo: [] }), "cm_usuario/p": u({ erp_py: ["marketing"] }), "cm_rol_cfg/_solo_entrada_bolivia": ON };
  const d = await sesionDe(DUENO, 1); assert.strictEqual(d.modulos.bolivia, null); assert.strictEqual(d.tableros.length, 2);
  assert.deepStrictEqual((await sesionDe("i", 1)).tableros, ["accionistas"]);
  const p = await sesionDe("p", 1); assert.deepStrictEqual(p.tableros, []); assert.deepStrictEqual(p.tableros_py, ["marketing"]);
});
test("un rol con Supervisores guardado sin su permiso (solo RRHH) lo recibe igual en la sesión, en los dos países", async () => {
  D = { "cm_usuario/a": u({ erp_py: ["direccion"], roles_py: ["r2"] }), "cm_rol_cfg/r1": { modulos: ["memos", "supervision"], tableros: ["rrhh"] }, "cm_rol_cfg/r2": { modulos: ["reemplazos"], tableros: ["rrhh"] } };
  let s = await sesionDe("a", 1); assert.deepStrictEqual(s.tableros, ["rrhh", "supervision"]); assert.deepStrictEqual(s.tableros_py, ["rrhh", "supervision"]);
  D["cm_rol_cfg/r1"] = { modulos: ["memos"], tableros: ["rrhh"] }; s = await sesionDe("a", 1); assert.deepStrictEqual(s.tableros, ["rrhh"]);   // sin elegirlo no se da
});
