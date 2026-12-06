const test = require("node:test"); const assert = require("node:assert");
const R = require("../dashboard/reclutamiento-logica.js");

const L = [
  { key: "a", nombre: "José Pérez", telefono: "+591 70011223", correo: "jose@correo.com", ciudad: "Santa Cruz", cargo: "entrenador", estado: "nuevo", colegio: "Colegio La Salle", universidad: "UAGRM", experiencia_anios: 3, estudios: "tecnico", habilidades: ["Muscle-up", "Primeros auxilios"], disponibilidad: ["manana", "tarde"], calificacion: 4, cv: { partes: 2 }, _ms: 5000 },
  { key: "b", nombre: "Ana Rojas", telefono: "76543210", ciudad: "Montero", cargo: "atc", estado: "entrevista", colegio: "Don Bosco", universidad: "Universidad Católica (UCB)", experiencia_anios: 1, estudios: "universitario", habilidades: ["Excel", "Ventas por WhatsApp"], disponibilidad: ["completo"], calificacion: 5, _ms: 9000 },
  { key: "c", nombre: "Luis Gómez", ciudad: "Santa Cruz", cargo: "entrenador", estado: "descartado", experiencia_anios: 6, estudios: "secundaria", habilidades: [], disponibilidad: ["noche"], calificacion: 2, notas: "No llegó a la entrevista", _ms: 1000 }
];

test("búsqueda: sin tildes, varias palabras en cualquier orden, y busca en habilidades y notas", () => {
  assert.deepEqual(R.filtrar(L, { texto: "jose" }).map((c) => c.key), ["a"]);
  assert.deepEqual(R.filtrar(L, { texto: "auxilios JOSÉ" }).map((c) => c.key), ["a"]);
  assert.deepEqual(R.filtrar(L, { texto: "whatsapp" }).map((c) => c.key), ["b"]);
  assert.deepEqual(R.filtrar(L, { texto: "entrevista" }).map((c) => c.key), ["c"]);
  assert.equal(R.filtrar(L, { texto: "jose excel" }).length, 0);
});
test("filtros: cargo, estado (y «en proceso»), ciudad, experiencia, estudios mínimos, disponibilidad, calificación y con CV", () => {
  assert.deepEqual(R.filtrar(L, { cargo: "entrenador" }).map((c) => c.key), ["a", "c"]);
  assert.deepEqual(R.filtrar(L, { estado: "proceso" }).map((c) => c.key), ["b", "a"]);
  assert.deepEqual(R.filtrar(L, { estado: "descartado" }).map((c) => c.key), ["c"]);
  assert.deepEqual(R.filtrar(L, { ciudad: "santa" }).map((c) => c.key), ["a", "c"]);
  assert.deepEqual(R.filtrar(L, { exp_min: "3" }).map((c) => c.key), ["a", "c"]);
  assert.deepEqual(R.filtrar(L, { estudios_min: "tecnico" }).map((c) => c.key), ["b", "a"]);
  assert.deepEqual(R.filtrar(L, { disponibilidad: "tarde" }).map((c) => c.key), ["a"]);
  assert.deepEqual(R.filtrar(L, { calif_min: 4 }).map((c) => c.key), ["b", "a"]);
  assert.deepEqual(R.filtrar(L, { con_cv: true }).map((c) => c.key), ["a"]);
  assert.deepEqual(R.filtrar(L, { cargo: "entrenador", exp_min: 5 }).map((c) => c.key), ["c"]);
});
test("colegio y universidad: por parte del nombre o sigla, sin tildes, y también en la búsqueda por palabra", () => {
  assert.deepEqual(R.filtrar(L, { colegio: "salle" }).map((c) => c.key), ["a"]);
  assert.deepEqual(R.filtrar(L, { universidad: "catolica" }).map((c) => c.key), ["b"]);
  assert.deepEqual(R.filtrar(L, { universidad: "ucb", colegio: "bosco" }).map((c) => c.key), ["b"]);
  assert.equal(R.filtrar(L, { universidad: "uagrm", colegio: "bosco" }).length, 0);
  assert.deepEqual(R.filtrar(L, { texto: "uagrm" }).map((c) => c.key), ["a"]);
  assert.deepEqual(R.distintos(L.concat([{ colegio: "colegio la salle" }]), "colegio"), ["Colegio La Salle", "Don Bosco"]);
});
test("orden: más reciente por defecto; por calificación, experiencia o nombre", () => {
  assert.deepEqual(R.filtrar(L, {}).map((c) => c.key), ["b", "a", "c"]);
  assert.deepEqual(R.filtrar(L, { orden: "calificacion" }).map((c) => c.key), ["b", "a", "c"]);
  assert.deepEqual(R.filtrar(L, { orden: "experiencia" }).map((c) => c.key), ["c", "a", "b"]);
  assert.deepEqual(R.filtrar(L, { orden: "nombre" }).map((c) => c.key), ["b", "a", "c"]);
});
test("resumen: total, en proceso, por estado y nuevos de la semana", () => {
  const r = R.resumen(L, 9000 + 86400000, 1);
  assert.equal(r.total, 3); assert.equal(r.proceso, 2); assert.equal(r.por.entrevista, 1); assert.equal(r.por.contratado, 0); assert.equal(r.nuevos, 1);
});
test("duplicado: mismo teléfono (con o sin código de país) o mismo correo; no se compara consigo mismo", () => {
  assert.equal(R.duplicado(L, { telefono: "700-11223" }).key, "a");
  assert.equal(R.duplicado(L, { correo: "JOSE@correo.com" }).key, "a");
  assert.equal(R.duplicado(L, { telefono: "70011223" }, "a"), null);
  assert.equal(R.duplicado(L, { telefono: "123", correo: "" }), null);
});
test("etiquetas: separa por coma, punto y coma o renglón, sin repetir", () => {
  assert.deepEqual(R.etiquetas("Barra, primeros auxilios; Excel\nbarra"), ["Barra", "primeros auxilios", "Excel"]);
  assert.deepEqual(R.etiquetas(""), []);
});
test("archivo: tipos permitidos, tope de 5 MB y partes que entran en un documento", () => {
  assert.equal(R.archivoValido({ type: "application/pdf", size: 1000 }), "");
  assert.ok(R.archivoValido({ type: "application/zip", size: 1000 }));
  assert.ok(R.archivoValido({ type: "application/pdf", size: R.MAX_CV + 1 }));
  assert.ok(R.archivoValido(null));
  const p = R.partir("x".repeat(R.TAM_PARTE * 2 + 5));
  assert.equal(p.length, 3); assert.equal(p[2].length, 5); assert.equal(p.join("").length, R.TAM_PARTE * 2 + 5);
});
