/* Clase en pantalla · función claseTv: solo controla la tele quien ve su PIN; el PIN lo pide la tele con su secreto;
   los comandos guardan el instante de inicio con el reloj del servidor. Bolivia, Paraguay y Hybrid por separado. */
const test = require("node:test"); const assert = require("node:assert");
let M; try { M = require("../functions/clase-tv.js")._internos; } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
const sinDeps = { skip: !M && "faltan las dependencias de functions/ (npm ci)" };
const S = "s".repeat(48), OTRO = "x".repeat(48);
const plan = { titulo: "19:00", prep: 10, rondas: 2, descanso_ronda: 30, bloques: [{ nombre: "Burpees", trabajo: 30, descanso: 15, video: "https://a.com/v.mp4" }] };

function memoria(t0) {
  const db = {}, reloj = { t: t0 || 1_000_000 };
  const d = {
    ahora: () => reloj.t, ts: (m) => ({ ms: m }),
    leer: async (c, id) => (db[c] && db[c][id] ? JSON.parse(JSON.stringify(db[c][id])) : null),
    escribir: async (c, id, x) => { db[c] = db[c] || {}; db[c][id] = Object.assign(db[c][id] || {}, JSON.parse(JSON.stringify(x))); },
    lista: async (c) => Object.entries(db[c] || {}).map(([k, v]) => Object.assign({ _id: k }, v)),
  };
  db.tv_pantalla = { SALA1: { nombre: "Sala grande", sucursal: "Equipetrol", visto: { ms: reloj.t - 30000 } }, PAUS: { nombre: "Pausada", sucursal: "Equipetrol", pausada: true },
    MURO: { nombre: "Muro", sucursal: "Equipetrol", videowall: true }, SUR1: { nombre: "Sala sur", sucursal: "Sur", visto: { ms: 0 } } };
  db.py_tv_pantalla = { PY1: { nombre: "Asunción", sucursal: "Centro" } };
  return { d, db, reloj };
}
const pedirYVincular = async (m, codigo, pais) => {
  await M.atender({ accion: "pedir", pais, codigo }, m.d);
  const { pin } = await M.atender({ accion: "pin", pais, codigo, secreto: S }, m.d);
  return M.atender({ accion: "vincular", pais, codigo, pin, entrenador: "Carla" }, m.d);
};

test("pantallas: solo las que pueden mostrar clase, de la sucursal pedida, en línea primero", sinDeps, async () => {
  const m = memoria();
  const r = await M.atender({ accion: "pantallas", pais: "bolivia" }, m.d);
  assert.deepEqual(r.pantallas.map((p) => p.codigo + (p.en_linea ? "+" : "-")), ["SALA1+", "SUR1-"]);
  assert.deepEqual((await M.atender({ accion: "pantallas", pais: "bolivia", sucursal: "sur" }, m.d)).pantallas.map((p) => p.codigo), ["SUR1"]);
  assert.deepEqual((await M.atender({ accion: "pantallas", pais: "paraguay" }, m.d)).pantallas.map((p) => p.codigo), ["PY1"], "Paraguay no ve las de Bolivia");
});

test("vincular: la tele pide el PIN con su secreto; con el PIN correcto la app recibe su token", sinDeps, async () => {
  const m = memoria();
  await M.atender({ accion: "pedir", pais: "bolivia", codigo: "sala1" }, m.d);
  assert.ok(m.db.tv_clase.SALA1.pedido, "la tele ve el pedido");
  const a = await M.atender({ accion: "pin", pais: "bolivia", codigo: "SALA1", secreto: S }, m.d);
  assert.match(a.pin, /^\d{4}$/);
  assert.equal((await M.atender({ accion: "pin", pais: "bolivia", codigo: "SALA1", secreto: S }, m.d)).pin, a.pin, "el PIN vigente no cambia");
  await assert.rejects(M.atender({ accion: "pin", pais: "bolivia", codigo: "SALA1", secreto: OTRO }, m.d), /no es el de la pantalla/, "otro aparato no puede pedir el PIN");
  await assert.rejects(M.atender({ accion: "vincular", pais: "bolivia", codigo: "SALA1", pin: a.pin === "0000" ? "1111" : "0000" }, m.d), /incorrecto/);
  const v = await M.atender({ accion: "vincular", pais: "bolivia", codigo: "SALA1", pin: a.pin, entrenador: "Carla" }, m.d);
  assert.ok(v.token.length > 30); assert.equal(v.nombre, "Sala grande");
  assert.equal(m.db.tv_clase.SALA1.pedido, null); assert.equal(m.db.tv_clase.SALA1.entrenador, "Carla");
  assert.ok(!JSON.stringify(m.db.tv_clase_priv).includes(v.token), "el token no se guarda en claro");
  await assert.rejects(M.atender({ accion: "vincular", pais: "bolivia", codigo: "SALA1", pin: a.pin }, m.d), /venció o no se pidió/, "el PIN se usa una sola vez");
});

test("PIN: vence a los 3 minutos y se anula tras 5 intentos", sinDeps, async () => {
  const m = memoria();
  await M.atender({ accion: "pedir", pais: "bolivia", codigo: "SALA1" }, m.d);
  const { pin } = await M.atender({ accion: "pin", pais: "bolivia", codigo: "SALA1", secreto: S }, m.d);
  const malo = pin === "9999" ? "0000" : "9999";
  for (let i = 0; i < 4; i++) await assert.rejects(M.atender({ accion: "vincular", pais: "bolivia", codigo: "SALA1", pin: malo }, m.d), /incorrecto/);
  await assert.rejects(M.atender({ accion: "vincular", pais: "bolivia", codigo: "SALA1", pin: malo }, m.d), /Demasiados intentos/);
  await assert.rejects(M.atender({ accion: "vincular", pais: "bolivia", codigo: "SALA1", pin }, m.d), /venció/, "tras 5 fallas ni el correcto sirve");
  const p2 = (await M.atender({ accion: "pin", pais: "bolivia", codigo: "SALA1", secreto: S }, m.d)).pin;
  m.reloj.t += 3 * 60000 + 1;
  await assert.rejects(M.atender({ accion: "vincular", pais: "bolivia", codigo: "SALA1", pin: p2 }, m.d), /venció/);
});

test("aparato nuevo: con «Volver a vincular» desde Pantallas, la tele nueva puede pedir el PIN", sinDeps, async () => {
  const m = memoria();
  await M.atender({ accion: "pin", pais: "bolivia", codigo: "SALA1", secreto: S }, m.d);
  await assert.rejects(M.atender({ accion: "pin", pais: "bolivia", codigo: "SALA1", secreto: OTRO }, m.d), /no es el de la pantalla/);
  m.reloj.t += 1000; m.db.tv_pantalla.SALA1.clase_reset = { ms: m.reloj.t };
  assert.match((await M.atender({ accion: "pin", pais: "bolivia", codigo: "SALA1", secreto: OTRO }, m.d)).pin, /^\d{4}$/);
  await assert.rejects(M.atender({ accion: "pin", pais: "bolivia", codigo: "SALA1", secreto: S }, m.d), /no es el de la pantalla/, "el aparato viejo queda afuera");
});

test("comandos: play guarda el inicio con el reloj del servidor; pausa guarda t; sin token no pasa nada", sinDeps, async () => {
  const m = memoria(); const { token } = await pedirYVincular(m, "SALA1", "bolivia");
  await assert.rejects(M.atender({ accion: "comando", pais: "bolivia", codigo: "SALA1", token: "falso", estado: "corriendo", t: 0, plan }, m.d), /venció/);
  await assert.rejects(M.atender({ accion: "comando", pais: "bolivia", codigo: "SALA1", token, estado: "corriendo", t: 0 }, m.d), /Mandá la clase/);
  await M.atender({ accion: "comando", pais: "bolivia", codigo: "SALA1", token, estado: "corriendo", t: 12.5, plan, sonido_tv: true }, m.d);
  let c = m.db.tv_clase.SALA1;
  assert.equal(c.estado, "corriendo"); assert.equal(c.inicio.ms, m.reloj.t - 12500); assert.equal(c.pausa_en, null); assert.equal(c.sonido_tv, true);
  assert.equal(c.plan.bloques[0].video, "https://a.com/v.mp4");
  await M.atender({ accion: "comando", pais: "bolivia", codigo: "SALA1", token, estado: "pausada", t: 20 }, m.d);
  c = m.db.tv_clase.SALA1; assert.equal(c.estado, "pausada"); assert.equal(c.pausa_en, 20); assert.equal(c.inicio, null); assert.equal(c.plan.titulo, "19:00", "el plan se conserva");
  await assert.rejects(M.atender({ accion: "comando", pais: "bolivia", codigo: "SALA1", token, estado: "explotar", t: 0 }, m.d), /desconocido/);
  await assert.rejects(M.atender({ accion: "comando", pais: "bolivia", codigo: "SALA1", token, estado: "corriendo", t: 0, plan: { bloques: [] } }, m.d), /no tiene ejercicios/);
  m.reloj.t += 8 * 3600000 + 1;
  await assert.rejects(M.atender({ accion: "comando", pais: "bolivia", codigo: "SALA1", token, estado: "parada", t: 0 }, m.d), /venció/, "el token dura 8 horas");
});

test("soltar: el token deja de servir y la tele vuelve a su lista", sinDeps, async () => {
  const m = memoria(); const { token } = await pedirYVincular(m, "SALA1", "bolivia");
  await M.atender({ accion: "comando", pais: "bolivia", codigo: "SALA1", token, estado: "corriendo", t: 0, plan }, m.d);
  await M.atender({ accion: "soltar", pais: "bolivia", codigo: "SALA1", token }, m.d);
  assert.equal(m.db.tv_clase.SALA1.estado, "parada");
  await assert.rejects(M.atender({ accion: "comando", pais: "bolivia", codigo: "SALA1", token, estado: "corriendo", t: 0 }, m.d), /venció/);
});

test("gemelas: Paraguay escribe en py_tv_clase y un token de un país no sirve en otro", sinDeps, async () => {
  const m = memoria(); const { token } = await pedirYVincular(m, "PY1", "paraguay");
  await M.atender({ accion: "comando", pais: "paraguay", codigo: "PY1", token, estado: "corriendo", t: 0, plan }, m.d);
  assert.equal(m.db.py_tv_clase.PY1.estado, "corriendo"); assert.ok(!m.db.tv_clase || !m.db.tv_clase.PY1);
  await assert.rejects(M.atender({ accion: "comando", pais: "bolivia", codigo: "PY1", token, estado: "parada", t: 0 }, m.d), /No existe la pantalla|venció/);
  await assert.rejects(M.atender({ accion: "pedir", pais: "bolivia", codigo: "NOEX" }, m.d), /No existe la pantalla/);
});
