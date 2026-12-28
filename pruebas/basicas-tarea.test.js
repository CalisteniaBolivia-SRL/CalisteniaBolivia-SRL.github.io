/* La tarea «basicas» de functions/auto.js de punta a punta, con Firestore y Calistenia simulados. Datos inventados. */
const test = require("node:test"); const assert = require("node:assert"); const Module = require("node:module");
const L = require("../functions/auto-logica.js");
const D = {}; let FALLA = false, FILAS = {};
const snap = (p) => ({ id: p.split("/")[1], ref: ref(p), exists: !!D[p], data: () => D[p] });
const ref = (p) => ({ path: p, get: async () => snap(p), set: async (v, o) => poner(p, v, o), update: async (v) => poner(p, v, { merge: true }) });
const poner = (p, v, o) => { D[p] = o && o.merge ? Object.assign({}, D[p], v) : Object.assign({}, v); };
const consulta = (c, fs) => ({ where: (k, op, v) => consulta(c, fs.concat([[k, op, v]])), doc: (k) => ref(c + "/" + k),
  get: async () => { const docs = Object.keys(D).filter((p) => p.startsWith(c + "/") && fs.every(([k, op, v]) => D[p][k] != null && (op === ">=" ? D[p][k] >= v : D[p][k] === v))).map(snap); return { docs, size: docs.length, forEach: (f) => docs.forEach(f) }; } });
const base = { collection: (c) => consulta(c, []), getAll: async (...r) => r.map((x) => snap(x.path)), batch: () => { const l = []; return { set: (r, v, o) => l.push([r.path, v, o]), commit: async () => l.forEach((x) => poner(...x)) }; }, runTransaction: async (f) => f({ get: (r) => r.get(), set: (r, v, o) => poner(r.path, v, o), update: (r, v) => poner(r.path, v, { merge: true }) }) };
const nada = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : nada), apply: () => nada, construct: () => nada });
const admin = { apps: [1], initializeApp() {}, firestore: Object.assign(() => base, { FieldValue: {} }) };
const orig = Module._load;
Module._load = function (id, ...r) { if (id === "firebase-admin") return admin; if (/^firebase-functions|^ws$/.test(id) || id === "./snacks-sync") return nada; return orig.call(this, id, ...r); };
const { correr } = require("../functions/auto.js")._internos; Module._load = orig;
global.fetch = async (u, o) => {
  const b = JSON.parse(o.body); if (FALLA) return { ok: false, status: 500, headers: { get: () => null } };
  const h = { get: (k) => (/content-type/i.test(k) ? "application/json" : null) };
  const result = b.method === "initialize" ? { protocolVersion: "2025-06-18" } : { structuredContent: { filas: FILAS[b.params && b.params.name] || [], siguiente_offset: null } };
  const t = JSON.stringify({ jsonrpc: "2.0", id: b.id, result }); return { ok: true, status: 200, headers: h, text: async () => t, json: async () => JSON.parse(t) };
};
const hoy = L.local(L.PAISES.bolivia.tz).fecha, f = (k, n) => ({ key_usuario: k, cliente: "Cliente " + k, paquete: "Plan", fecha_inicio: L.sumarDias(hoy, n - 30), fecha_fin: L.sumarDias(hoy, n), sucursal: "Norte", telefono: "70000000" });
D["srv_mcp/bolivia"] = { client_id: "x", refresh: "r", access: "a", vence: Date.now() + 9e8, lock: 0 };
D["com_ejecutiva/ana"] = { nombre: "Ana", sucursales: ["Norte"], estado: 1 };

test("arma la lista, saca de la cola y quien renueva sale", async () => {
  D["com_cola/2"] = { estado: 1, sucursal: "Norte" };
  FILAS = { clientes_por_vencer: [f("1", 0)], clientes_vencidos: [f("2", -1), f("3", -4)] };
  assert.equal((await correr("basicas", "bolivia")).nuevos, 3);
  assert.equal(D["com_asignacion/2"].key_ejecutiva, "ana"); assert.equal(D["com_cola/2"].estado, 0);
  assert.deepStrictEqual(D["com_config/basicas"].sucursales.Norte, { hoy: 1, ayer: 1, semana: 1, prox: 0, atc: 1 });
  FILAS = { clientes_por_vencer: [f("1", 0)], clientes_vencidos: [f("3", -4)] };
  await correr("basicas", "bolivia", true); assert.equal(D["com_asignacion/2"].renovo, hoy); assert.ok(!D["com_asignacion/1"].renovo);
});
test("si el sistema se cae o no trae datos, no se toca ninguna lista", async () => {
  const antes = JSON.stringify(D["com_asignacion/1"]); FILAS = {};
  assert.deepStrictEqual(await correr("basicas", "bolivia"), { sin_datos: true });
  FALLA = true; await assert.rejects(correr("basicas", "bolivia")); assert.equal(JSON.stringify(D["com_asignacion/1"]), antes);
});
