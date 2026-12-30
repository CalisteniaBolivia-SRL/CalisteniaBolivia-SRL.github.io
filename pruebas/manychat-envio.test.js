/* Envíos por ManyChat: quien pidió no recibir WhatsApp queda afuera. Base y ManyChat de mentira, datos inventados. */
const test = require("node:test"), assert = require("node:assert");
process.env.GCLOUD_PROJECT = process.env.GCLOUD_PROJECT || "prueba";
let M = null; try { M = require("../functions/manychat-envio.js")._internos; } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
const si = { skip: M ? false : "faltan los paquetes de functions/" };
function base(o) {
  const D = new Map(Object.entries(o)), snap = (k) => ({ id: k.split("/")[1], exists: D.has(k), data: () => D.get(k) });
  return { D, collection: (c) => ({ doc: (id) => ({ get: async () => snap(c + "/" + id), set: async (v) => { D.set(c + "/" + id, v); } }), add: async (v) => { D.set(c + "/l" + D.size, v); },
    where: (k, op, v) => ({ get: async () => ({ docs: [...D.keys()].filter((x) => x.split("/")[0] === c && D.get(x)[k] === v).map(snap) }) }) }) };
}
function mundo(pais, extra) {
  const p = pais === "paraguay" ? "py_" : "", t = pais === "paraguay" ? ["0981000001", "0981000002"] : ["70000001", "70000002"], llamadas = [];
  const db = base(Object.assign({ ["mc_api/" + pais]: { key: "clave-inventada" }, [p + "crm_indice/actual"]: { version: "1", partes: 1 },
    [p + "crm_indice/1_0"]: { filas: JSON.stringify([["a", "Ana Prueba", "", t[0], ""], ["b", "Beto Ejemplo", "", t[1], ""]]) } }, extra(p)));
  const fetch = async (u, x) => { llamadas.push(u); return { ok: true, status: 200, json: async () => ({ status: "success", data: { id: JSON.parse(x.body).whatsapp_phone || 1 } }) }; };
  return { db, llamadas, ir: () => M.enviar(db, { pais, flow_ns: "content2026", campana: "por-vencer", contactos: [{ nombre: "Ana Prueba", telefono: t[0] }, { nombre: "Beto Ejemplo", telefono: t[1] }] }, "x", { fetch, esperaMs: 0 }) };
}
for (const pais of ["bolivia", "paraguay"]) {
  test("no le llega a quien dijo que no · " + pais, si, async () => {
    const w = mundo(pais, (p) => ({ [p + "crm_consentimiento/b"]: { whatsapp: "no" }, [p + "crm_consentimiento/a"]: { whatsapp: "si" } })), r = await w.ir();
    assert.equal(r.status, 200); assert.equal(r.cuerpo.enviados, 1); assert.deepStrictEqual(r.cuerpo.no_quieren, ["Beto Ejemplo"]);
    assert.equal(w.llamadas.length, 2); assert.equal([...w.db.D.keys()].filter((k) => k.startsWith("mc_sub/")).length, 1);
  });
  test("si no se puede revisar la lista, no sale nada · " + pais, si, async () => {
    const w = mundo(pais, (p) => ({ [p + "crm_consentimiento/b"]: { whatsapp: "no" }, [p + "crm_indice/actual"]: { version: "9", partes: 1 } })), r = await w.ir();
    assert.equal(r.status, 503); assert.equal(w.llamadas.length, 0);
  });
  test("sin ningún «no», sale a todos y no se repite · " + pais, si, async () => {
    const w = mundo(pais, () => ({})); assert.equal((await w.ir()).cuerpo.enviados, 2); assert.equal((await w.ir()).cuerpo.repetidos, 2);
  });
}
let P = null; try { P = require("../functions/manychat.js")._internos; } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
for (const pais of ["bolivia", "paraguay"]) test("la baja que pide el cliente por WhatsApp vale para los envíos · " + pais, si, async () => {
  const w = mundo(pais, () => ({ ["mc_clave/" + pais]: { hash: P.huella("clave-inventada-de-prueba-123") } })), tel = pais === "paraguay" ? "+595981000002" : "+59170000002";
  const pedir = (clave, telefono) => P.atenderPedido(w.db, { method: "POST", query: { pais, accion: "baja" }, body: { telefono }, get: () => clave });
  assert.equal((await pedir("otra-clave-cualquiera-456", tel)).status, 401); assert.equal((await pedir("clave-inventada-de-prueba-123", "12")).status, 400);
  assert.equal((await pedir("clave-inventada-de-prueba-123", tel)).status, 200);
  const r = await w.ir(); assert.equal(r.cuerpo.enviados, 1); assert.deepStrictEqual(r.cuerpo.no_quieren, ["Beto Ejemplo"]);
});
