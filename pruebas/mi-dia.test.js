/* CRM, fase 3: «Mi día». Qué se pide según el rol, de quién es cada tarea y el orden. Datos inventados. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const L = require("../dashboard/mi-dia-logica.js"), F = (...p) => L.fuentes((x) => p.includes(x)), HOY = "2026-12-29";
test("cada rol pide solo las listas que sus reglas le dejan leer", () => {
  assert.deepStrictEqual([F("atc").atc, F("atc").administracion, F("marketing").atc, F("marketing").administracion, F("marketing").equipo], [true, false, false, false, true]);
  assert.ok(F("direccion").administracion && F("administracion").atc && !F("jefe_atc").administracion && !F("muro").atc);
});
test("ATC: lo suyo y lo de todo el equipo; lo de otra persona no aparece", () => {
  const a = F("atc"), t = (x) => L.deATC("k", Object.assign({ titulo: "T", hecha: false, estado: 1 }, x), a, "u1");
  assert.equal(t({ key_ejecutiva: "u2" }), null); assert.ok(t({ key_ejecutiva: "u1" }).mia && t({ key_ejecutiva: null }).marcar); assert.equal(t({ hecha: true }), null); assert.equal(t({ estado: 0 }), null);
  const j = L.deATC("k", { titulo: "T", key_ejecutiva: "u2" }, F("jefe_atc"), "u1"); assert.ok(!j.mia && j.marcar); const d = L.deATC("k", { titulo: "T", key_ejecutiva: "u2" }, F("direccion"), "u1"); assert.ok(!d.mia && !d.marcar);
});
test("Administración: los pagos y lo que tiene pasos pendientes no se cierran desde acá", () => {
  const m = (x) => L.deAdministracion("k", Object.assign({ titulo: "T", estado: "pendiente" }, x), F("administracion"));
  assert.ok(m({}).marcar && !m({ pago: true }).marcar && !m({ monto: 10 }).marcar && !m({ pasos: [{ hecho: true }, { hecho: false }] }).marcar && m({ pasos: [{ hecho: true }] }).marcar);
  assert.equal(m({ activa: 0 }), null); assert.equal(m({ estado: "hecha" }), null);
  const d = (x) => L.deAdministracion("k", Object.assign({ titulo: "T" }, x), F("direccion")).mia; assert.deepStrictEqual([d({ espera_direccion: true }), d({})], [true, false]);
});
test("Equipo: es mía la que me piden, no la que yo pedí", () => { const t = (de, para) => L.deEquipo("k", { titulo: "T", de, para, estado: "pendiente", vence: "2026-12-30" }, "u1"); assert.ok(t("u2", "u1").mia && !t("u1", "u2").mia && t("u1", "u1").mia); });
test("orden: vencidas, hoy, 7 días, después y sin fecha; dentro, por fecha y prioridad", () => {
  const t = (titulo, fecha, prioridad) => ({ titulo, fecha, prioridad }), g = L.agrupar([t("g", ""), t("f", "2027-02-01"), t("e", "2027-01-05"), t("d", HOY, "baja"), t("c", HOY, "urgente"), t("b", "2026-12-28"), t("a", "2026-12-01")], HOY);
  assert.deepStrictEqual(g.map((x) => x.id), ["vencidas", "hoy", "semana", "despues", "sin_fecha"]); assert.equal(g.flatMap((x) => x.tareas).map((x) => x.titulo).join(""), "abcdefg"); assert.deepStrictEqual(L.resumen(g.flatMap((x) => x.tareas), HOY), { vencidas: 2, hoy: 2, total: 7 });
});
test("solo marca los campos que las reglas permiten y no crea ni borra nada", () => {
  const s = fs.readFileSync(path.join(__dirname, "../dashboard/mi-dia.js"), "utf8"); assert.ok(!/\.(add|set|delete)\(/.test(s.replace(/delete E\./g, ""))); assert.match(s, /where\("miembros", "array-contains", E\.uid\)/);
});
test("reclamos y propuestas a cargo: solo los que siguen vivos, con su fecha, y se cierran en su pestaña", () => {
  const r = (x) => L.deReclamo("k", Object.assign({ cliente: "Ana Prueba", detalle: "Algo pasó", estado: "abierto", plazo: "2026-12-30" }, x)), p = (x) => L.dePropuesta("k", Object.assign({ empresa: "Empresa Inventada", estado: "enviada", vence: "2027-01-15" }, x));
  assert.equal(r({ estado: "resuelto" }), null); assert.deepStrictEqual([r({}).fecha, r({}).mia, r({}).marcar], ["2026-12-30", true, false]);
  assert.equal(p({ estado: "ganada" }), null); assert.equal(p({}).fecha, "2027-01-15"); assert.match(p({}).detalle, /Vence/); assert.deepStrictEqual([p({ proxima: "Llamar", proxima_fecha: "2026-12-31" }).fecha, p({ proxima: "Llamar", proxima_fecha: "2026-12-31" }).detalle], ["2026-12-31", "Llamar"]);
  assert.deepStrictEqual([F("atc").reclamos, F("atc").propuestas, F("jefe_atc").propuestas, F("marketing").reclamos], [true, false, true, false]);
});
