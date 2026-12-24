const test = require("node:test"); const assert = require("node:assert");
const C = require("../dashboard/carrera-logica.js");
const ll = (fecha, falta) => ({ tipo: "llamada", fecha, falta });

test("la escala va 1, 2 y 3 (acuerdo) por la misma falta", () => {
  assert.equal(C.siguientePaso([], "Llegar tarde", "2026-11-28").paso, 1);
  assert.equal(C.siguientePaso([ll("2026-10-01", "Llegar tarde")], "llegar  TARDE", "2026-11-28").paso, 2);
  const r = C.siguientePaso([ll("2026-10-01", "Llegar tarde"), ll("2026-11-01", "Llegar tarde")], "Llegar tarde", "2026-11-28");
  assert.equal(r.paso, 3); assert.ok(r.acuerdo);
});
test("una llamada de hace más de 6 meses ya no cuenta", () => {
  assert.equal(C.siguientePaso([ll("2026-04-01", "Llegar tarde")], "Llegar tarde", "2026-11-28").paso, 1);
});
test("faltas distintas son escalas distintas, pero la cuarta llamada de cualquier falta lleva al acuerdo", () => {
  const ev = [ll("2026-10-01", "Llegar tarde"), ll("2026-10-10", "Uniforme incompleto")];
  assert.equal(C.siguientePaso(ev, "Celular durante la clase", "2026-11-28").paso, 1);
  assert.equal(C.siguientePaso(ev.concat([ll("2026-11-01", "No marcar asistencia")]), "Celular durante la clase", "2026-11-28").paso, 3);
});
test("la cotización arranca en 100, baja con llamadas y sube con méritos y capacitación", () => {
  const c = C.cotizacion([{ tipo: "alta", fecha: "2026-01-01" }, { tipo: "llamada", fecha: "2026-02-01" }, { tipo: "capacitacion", fecha: "2026-03-01" }, { tipo: "merito", fecha: "2026-04-01", puntos: 10 }]);
  assert.equal(c.valor, 100 - 6 + 8 + 10); assert.equal(c.serie.length, 4);
  assert.equal(C.tendencia([{ tipo: "llamada", fecha: "2026-11-20" }], "2026-11-28"), "baja");
});
test("el diamante: la base es la fila más ancha y se angosta hacia arriba y hacia abajo", () => {
  assert.equal(C.ancho(0, 4, 2), 100);
  assert.ok(C.ancho(4, 4, 2) < C.ancho(1, 4, 2)); assert.ok(C.ancho(-2, 4, 2) < C.ancho(-1, 4, 2));
});
test("vecinos y niveles por defecto", () => {
  assert.equal(C.vecino(null, "base", 1).id, "profesional"); assert.equal(C.vecino(null, "base", -1).id, "en_mejora");
  assert.equal(C.vecino(null, "administrador", 1), null); assert.equal(C.nivel(null, "x").id, "base");
});
test("cartas: la del acuerdo nunca toca el sueldo base y la de ayudante es una propuesta", () => {
  const d = { ciudad: "Santa Cruz", fecha: "28/11/2026", nombre: "Ana", falta: "Llegar tarde", detalle: "llegó 20 min tarde", pais: "bolivia" };
  assert.match(C.carta("acuerdo", d), /sueldo base no cambia/); assert.match(C.carta("ayudante", d), /podés aceptarla o no/);
  assert.match(C.carta("llamada1", d), /PRIMERA LLAMADA/);
});
test("metas por números: el escalón más alto cuyas metas cumple, en orden, y la alerta", () => {
  assert.equal(C.porNumeros("entrenador", { alumnos: 922, promedio: 17.3, crecimiento: 3 }).nivel, "destacado");
  assert.equal(C.porNumeros("entrenador", { alumnos: 800, promedio: 39.5, crecimiento: -2 }).nivel, "profesional");   // sin crecer no pasa de Profesional
  assert.equal(C.porNumeros("entrenador", { alumnos: 700, promedio: 35, crecimiento: 12 }).nivel, "administrador");
  const b = C.porNumeros("entrenador", { alumnos: 136, promedio: 7.6, crecimiento: -5 }); assert.equal(b.nivel, "base"); assert.ok(b.alerta);
  assert.equal(C.porNumeros("venta", { ventas: 300, crecimiento: 6 }).nivel, "referente");
});
test("qué le falta para subir", () => {
  const f = C.faltaPara("entrenador", { alumnos: 280, promedio: 11.8, crecimiento: -3 }, null, "destacado");
  assert.deepEqual(f.map((x) => [x.id, x.falta]), [["alumnos", 35], ["promedio", 0.2], ["crecimiento", 3]]);
});
test("metas desde los datos: percentiles del equipo", () => {
  const m = C.metasDesde("venta", { ventas: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110] });
  assert.equal(m.destacado.ventas, 60); assert.equal(m.destacado.crecimiento, 0); assert.equal(m.administrador.crecimiento, 10);
});

/* ---------- entrenadores: pago por hora (montos inventados) ---------- */
const HORA = { hora: { base: 10, profesional: 20, destacado: 30, referente: 40, administrador: 50 } };
test("la pirámide marca el nivel actual, los superados y el que sigue", () => {
  const t = C.tableroEntrenador({ nivel: "destacado" }, HORA);
  assert.deepEqual(t.escalera.map((x) => x.estado), ["lejos", "sigue", "actual", "logrado", "logrado"]);
  assert.equal(t.hora, 30); assert.equal(t.horaSiguiente, 40);
});
test("sin ubicar arranca en la base; en el más alto no hay siguiente; sin montos no inventa", () => {
  assert.equal(C.tableroEntrenador(null, HORA).hora, 10);
  assert.equal(C.tableroEntrenador(null, HORA).puntaje, null);
  assert.equal(C.tableroEntrenador({ nivel: "administrador" }, HORA).siguiente, null);
  assert.equal(C.tableroEntrenador({ nivel: "base" }, null).hora, null);
});
test("en plan de mejora cobra la base y su próximo paso es volver a la base", () => {
  const t = C.tableroEntrenador({ nivel: "en_mejora" }, HORA);
  assert.equal(t.hora, 10); assert.equal(t.siguiente.id, "base"); assert.ok(!t.escalera.some((x) => x.estado === "actual"));
});
test("el puntaje llega a 100 solo si cumple todas las metas", () => {
  assert.equal(C.puntaje({ alumnos: 315, promedio: 12, crecimiento: 0 }, null, "destacado").puntaje, 100);
  const p = C.puntaje({ alumnos: 900, promedio: 30, crecimiento: -1 }, null, "destacado").puntaje; assert.ok(p < 100 && p >= 98);
  assert.equal(C.puntaje(null, null, "destacado").puntaje, null);
});

test("los turnos se agrupan por sucursal, hora y días", () => {
  const t = (d, h, s = "Centro ") => ({ key_entrenador: "a", sucursal: s, dia_nombre: d, hora_inicio: h });
  const r = C.horariosPorEntrenador([...["lunes", "martes", "miércoles", "jueves", "viernes"].flatMap((d) => [t(d, "06:00"), t(d, "07:00")]), t("sábado", "09:00", "Norte")]);
  assert.deepEqual(r.a, ["Centro · 06:00, 07:00 (lunes a viernes)", "Norte · 09:00 (sabado)"]);
});
test("el usuario se propone solo si se llama igual y no hay dos", () => {
  const u = [{ id: "1", nombre: "Ana Pérez" }, { id: "2", nombre: "Luis Soto" }, { id: "3", nombre: "LUIS SOTO" }];
  assert.equal(C.usuarioDe("PEREZ ANA", u).id, "1"); assert.equal(C.usuarioDe("Luis Soto", u), null); assert.equal(C.usuarioDe("Ana", u), null);
});
