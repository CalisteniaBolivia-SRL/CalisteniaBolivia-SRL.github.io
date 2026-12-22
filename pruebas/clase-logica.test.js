/* Clase en pantalla: la línea de tiempo (prep, trabajo, descanso, descanso entre rondas), lo que sigue y los pitidos.
   La tele, la función y la app usan la misma lógica: si esta prueba falla, se desincronizan. */
const test = require("node:test"); const assert = require("node:assert");
const fs = require("fs"); const path = require("path");
const L = require("../dashboard/clase-logica.js");

const plan = { titulo: "Prueba", prep: 10, rondas: 2, descanso_ronda: 60, bloques: [
  { nombre: "Burpees", trabajo: 30, descanso: 15 }, { nombre: "Sentadillas", trabajo: 20, descanso: 10 }] };

test("la copia de functions/ es idéntica a la del tablero", () => {
  const a = fs.readFileSync(path.join(__dirname, "../dashboard/clase-logica.js"), "utf8").replace(/\r\n/g, "\n");
  const b = fs.readFileSync(path.join(__dirname, "../functions/clase-logica.js"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(a, b, "functions/clase-logica.js tiene que ser copia exacta de dashboard/clase-logica.js");
});

test("tramos: prep, trabajo y descanso; descanso entre rondas; la última ronda termina sin descanso", () => {
  const t = L.tramos(plan).map((x) => x.tipo + ":" + x.dur);
  assert.deepEqual(t, ["prep:10", "trabajo:30", "descanso:15", "trabajo:20", "descanso_ronda:60", "trabajo:30", "descanso:15", "trabajo:20"]);
  assert.equal(L.duracion(plan), 10 + 30 + 15 + 20 + 60 + 30 + 15 + 20);
  const desde = L.tramos(plan).map((x) => x.desde); assert.deepEqual(desde, [0, 10, 40, 55, 75, 135, 165, 180]);
});

test("sin prep, sin descansos y sin descanso entre rondas: los tramos de 0 s no existen", () => {
  const p = { prep: 0, rondas: 2, descanso_ronda: 0, bloques: [{ nombre: "A", trabajo: 20, descanso: 0 }, { nombre: "B", trabajo: 20, descanso: 10 }] };
  assert.deepEqual(L.tramos(p).map((x) => x.tipo + ":" + x.dur), ["trabajo:20", "trabajo:20", "descanso:10", "trabajo:20", "trabajo:20"],
    "sin descanso_ronda, al cerrar la ronda va el descanso del último bloque");
});

test("fase: qué pasa en cada segundo, cuánto falta y qué sigue", () => {
  let f = L.fase(plan, 0);
  assert.equal(f.tipo, "prep"); assert.equal(f.restante, 10); assert.equal(f.siguiente.nombre, "Burpees");
  f = L.fase(plan, 12.5);
  assert.equal(f.tipo, "trabajo"); assert.equal(f.bloque, 0); assert.equal(f.ronda, 1); assert.equal(f.restante, 27.5);
  assert.equal(f.siguiente.nombre, "Sentadillas", "durante el trabajo, lo que sigue es el próximo ejercicio (después del descanso)");
  f = L.fase(plan, 40);
  assert.equal(f.tipo, "descanso"); assert.equal(f.restante, 15); assert.equal(f.siguiente.nombre, "Sentadillas");
  f = L.fase(plan, 80);
  assert.equal(f.tipo, "descanso_ronda"); assert.equal(f.siguiente.nombre, "Burpees"); assert.equal(f.siguiente.ronda, 2);
  f = L.fase(plan, 190);
  assert.equal(f.tipo, "trabajo"); assert.equal(f.bloque, 1); assert.equal(f.ronda, 2); assert.equal(f.siguiente, null, "último ejercicio: no sigue nada");
  assert.equal(f.idx, 7); assert.equal(f.total_tramos, 8);
});

test("fin: al llegar al total (o pasarse) la clase terminó", () => {
  assert.equal(L.fase(plan, 200).tipo, "fin"); assert.equal(L.fase(plan, 9999).tipo, "fin");
  assert.equal(L.fase(plan, 199.9).tipo, "trabajo"); assert.equal(L.fase(plan, -5).tipo, "prep");
  assert.equal(L.fase({ bloques: [] }, 0).tipo, "fin");
});

test("pitidos: largo al empezar cada tramo, cortos a los 3-2-1 y triple al terminar", () => {
  const e = L.eventos(plan, -0.001, 12).map((x) => x.t + x.tipo);
  assert.deepEqual(e, ["0largo", "7corto", "8corto", "9corto", "10largo"]);
  assert.deepEqual(L.eventos(plan, 196, 200).map((x) => x.t + x.tipo), ["197corto", "198corto", "199corto", "200fin"]);
  assert.deepEqual(L.eventos(plan, 7, 7), [], "sin avance, sin pitidos");
  assert.deepEqual(L.eventos(plan, 7.5, 8.2).map((x) => x.t + x.tipo), ["8corto"], "cada pitido una sola vez entre dos lecturas");
  const corto = { prep: 0, rondas: 1, bloques: [{ nombre: "X", trabajo: 2, descanso: 0 }] };
  assert.deepEqual(L.eventos(corto, -1, 5).map((x) => x.t + x.tipo), ["0largo", "1corto", "2fin"], "tramo de 2 s: solo el pitido que cae adentro");
});

test("normalizarPlan: aplica los límites, recorta textos y descarta videos que no son https", () => {
  const n = L.normalizarPlan({ titulo: "x".repeat(99), prep: 500, rondas: 0, descanso_ronda: -3, bloques: [
    { nombre: "  Plancha\n lateral ", video: "http://inseguro.com/a.mp4", trabajo: 0, descanso: 99999 },
    { nombre: "", video: "https://calistenia.servisofts.com/a.mp4", trabajo: "45" }, null, "no"] });
  assert.equal(n.titulo.length, 60); assert.equal(n.prep, 60); assert.equal(n.rondas, 1); assert.equal(n.descanso_ronda, 0);
  assert.equal(n.bloques.length, 2);
  assert.deepEqual(n.bloques[0], { nombre: "Plancha lateral", video: null, trabajo: 1, descanso: 3600 });
  assert.deepEqual(n.bloques[1], { nombre: "Ejercicio 2", video: "https://calistenia.servisofts.com/a.mp4", trabajo: 45, descanso: 0 });
  assert.equal(L.normalizarPlan({ bloques: [] }), null); assert.equal(L.normalizarPlan(null), null);
  assert.equal(L.normalizarPlan({ bloques: Array(50).fill({ nombre: "a", trabajo: 5 }) }).bloques.length, 40);
});

test("reloj: segundos solos bajo el minuto y m:ss desde el minuto, redondeando hacia arriba", () => {
  assert.equal(L.reloj(0), "0"); assert.equal(L.reloj(0.2), "1"); assert.equal(L.reloj(29.01), "30"); assert.equal(L.reloj(60), "1:00");
  assert.equal(L.reloj(125), "2:05"); assert.equal(L.reloj(-3), "0");
});
