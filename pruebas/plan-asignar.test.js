/* Asignar listas a las ATC: a quien se sacó de una sucursal no se le asigna sola, pero la Jefa la puede elegir a mano. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), vm = require("vm"), path = require("path");
function montar(pais) {
  const db = {}, regs = {}, BORRAR = {}, pre = pais === "paraguay" ? "py_" : "";
  const mezcla = (a, b) => { for (const k of Object.keys(b)) { if (b[k] === BORRAR) delete a[k]; else if (b[k] && typeof b[k] === "object" && !Array.isArray(b[k])) a[k] = mezcla(a[k] || {}, b[k]); else a[k] = b[k]; } return a; };
  const doc = (c, id) => ({ id, get: async () => ({ id, exists: !!db[c + "/" + id], data: () => db[c + "/" + id] }), set: async (d, o) => { db[c + "/" + id] = mezcla(o && o.merge ? db[c + "/" + id] || {} : {}, d); } });
  const col = (c) => ({ doc: (id) => doc(c, id), where: (f, op, v) => ({ get: async () => ({ docs: Object.keys(db).filter((p) => p.startsWith(c + "/") && db[p][f] === v).map((p) => ({ id: p.split("/")[1], data: () => db[p] })) }) }) });
  const w = { CM_PAIS: pais, firebase: { firestore: { FieldValue: { delete: () => BORRAR, arrayUnion: () => [] } } } }; w.window = w;
  w.CMFB = { registrar: (n, f) => { regs[n] = f; }, usuarioKey: () => "jefa", nombre: () => "Jefa", util: { ahora: () => "2026-12-29T12:00:00Z", err: (m) => new Error(m), txt: (o, k) => (o[k] == null ? null : String(o[k])),
    db: () => ({ collection: col, batch: () => { const l = []; return { set: (r, d, o) => l.push(() => r.set(d, o)), commit: () => Promise.all(l.map((f) => f())) }; } }) } };
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../dashboard/fb-comercial.js"), "utf8"), vm.createContext(w));
  db[pre + "com_ejecutiva/a1"] = { nombre: "Ana Uno", estado: 1 };
  db[pre + "com_config/plan_quitadas"] = { quitadas: { "a1|Sede Uno": { fecha: "x" }, "a1|Sede Dos": { fecha: "x" } } };
  return { db, pre, asignar: (mas) => regs.comercial_plan_asignar(Object.assign({ key_ejecutiva: "a1", sucursal: "Sede Uno", lista_n: 1, clientes: [{ key_cliente: "c1", cliente: "Cliente Uno" }] }, mas)) };
}
for (const pais of ["bolivia", "paraguay"]) test("ATC sacada de la sucursal (" + pais + ")", async () => {
  const m = montar(pais);
  await assert.rejects(async () => m.asignar({}), /se la sacó de Sede Uno/); assert.ok(!m.db[m.pre + "com_asignacion/c1"]);
  const r = await m.asignar({ elegida: true }); assert.strictEqual(r.data.asignados, 1);
  assert.strictEqual(m.db[m.pre + "com_asignacion/c1"].key_ejecutiva, "a1");
  assert.deepStrictEqual(Object.keys(m.db[m.pre + "com_config/plan_quitadas"].quitadas), ["a1|Sede Dos"]);
  assert.strictEqual((await m.asignar({})).estado, "exito");
});
