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
