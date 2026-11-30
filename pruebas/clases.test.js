const test = require("node:test"); const assert = require("node:assert");
const C = require("../dashboard/clases-logica.js");
test("clase del día con un ciclo de 2 semanas que se repite", () => {
  const plan = { inicio: "2026-11-30", semanas: [{ 1: "a", 3: "b" }, { 1: "c" }] };
  assert.equal(C.claseDelDia(plan, "2026-11-30"), "a");      // lunes, semana 1
  assert.equal(C.claseDelDia(plan, "2026-12-02"), "b");      // miércoles, semana 1
  assert.equal(C.claseDelDia(plan, "2026-12-07"), "c");      // lunes, semana 2
  assert.equal(C.claseDelDia(plan, "2026-12-14"), "a");      // vuelve a la semana 1
  assert.equal(C.claseDelDia(plan, "2026-11-23"), "c");      // antes del inicio también cicla
  assert.equal(C.claseDelDia(plan, "2026-12-06"), null);     // domingo
  assert.equal(C.semanaDelCiclo(plan, "2026-12-09"), 2);
  const s = C.semana(plan, "2026-12-03");
  assert.equal(s.length, 6); assert.equal(s[0].fecha, "2026-11-30"); assert.equal(s[0].dia, "Lunes"); assert.equal(s[2].clase, "b");
});
test("validar y limpiar una clase", () => {
  assert.ok(C.validarClase({ nombre: "X", nivel: "nada", bloques: [] }).length >= 3);
  assert.deepEqual(C.validarClase(C.EJEMPLOS[0]), []);
  assert.match(C.validarClase({ nombre: "Clase", nivel: "todos", bloques: [{ ejercicios: [{ nombre: "Dominadas", video: "http://x" }] }] })[0], /https/);
  const l = C.limpiarClase({ nombre: "  Fuerza  ", nivel: "otro", duracion: "500", bloques: [{ titulo: "", ejercicios: [{ nombre: "" }, { nombre: "Fondos", video: "javascript:x" }] }, { titulo: "Vacío", ejercicios: [] }] });
  assert.equal(l.nombre, "Fuerza"); assert.equal(l.nivel, "todos"); assert.equal(l.duracion, 180); assert.equal(l.bloques.length, 1); assert.equal(l.bloques[0].titulo, "Bloque"); assert.equal(l.bloques[0].ejercicios[0].video, "");
});
test("cumplimiento por persona y por sucursal", () => {
  const d = [{ uid: "u1", nombre: "Ana", fecha: "2026-11-02", sucursal: "Cristo", alumnos: 18, nota: "faltó una barra" }, { uid: "u1", nombre: "Ana", fecha: "2026-11-02", sucursal: "Cristo", alumnos: 12 },
    { uid: "u2", nombre: "Luis", fecha: "2026-11-03", sucursal: "Sur", alumnos: 9 }, { uid: "u2", nombre: "Luis", fecha: "2026-10-30", sucursal: "Sur", alumnos: 50 }];
  const c = C.cumplimiento(d, "2026-11-01", "2026-11-30");
  assert.equal(c.personas[0].nombre, "Ana"); assert.equal(c.personas[0].clases, 2); assert.equal(c.personas[0].diasDados, 1); assert.equal(c.personas[0].promedio, 15); assert.equal(c.personas[0].notas.length, 1);
  assert.equal(c.personas[1].alumnos, 9); assert.equal(c.sucursales[0].sucursal, "Cristo");
});
test("premios, meses y nombres de sede", () => {
  assert.equal(C.trimestre("2026-11"), "2026-T4"); assert.equal(C.nombreMes("2026-11"), "noviembre 2026");
  assert.equal(C.slug("Santos Dumont "), "santos-dumont"); assert.equal(C.slug("Pirai"), "pirai");
  assert.equal(C.PREMIOS.length, 6); assert.ok(C.PREMIOS.every((p) => p.ideas.length >= 3));
});
