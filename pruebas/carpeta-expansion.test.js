/* La carpeta «Expansión y franquicias» del portal: qué módulos tiene y que nadie pierda ni gane acceso. */
const test = require("node:test"), assert = require("node:assert"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const D = path.join(__dirname, "..", "dashboard"), leer = (f) => fs.readFileSync(path.join(D, f), "utf8");
const ctx = { window: {}, localStorage: { getItem: () => null, setItem() {} } }; vm.runInNewContext(leer("modulos.js"), ctx);
const M = ctx.window.CM_MODULOS, MODS = ["plan_expansion", "proyectado", "migracion_franquicia", "construir_vender", "vender_franquicias", "franquicias"];
const ve = (pais, permisos, modulos) => M.filtrar({ pais, permisos, modulos, cfg: {} }).tabs.map((m) => m.id);

test("es la primera carpeta y tiene sus módulos, en orden", () => {
  assert.strictEqual(M.AREAS[0].id, "expansion");
  assert.deepStrictEqual(Array.from(M.ORDEN).filter((x) => M.AREA_DE[x] === "expansion"), MODS);
  assert.strictEqual(new Set(M.ORDEN).size, M.ORDEN.length);
});
test("Dirección y Administración los ven en los dos países; el resto no", () => {
  for (const p of ["bolivia", "paraguay"]) {
    for (const r of ["direccion", "administracion"]) MODS.forEach((id) => assert.ok(ve(p, [r]).includes(id), p + r + id));
    for (const r of ["accionistas", "contabilidad", "atc", "supervision"]) MODS.forEach((id) => assert.ok(!ve(p, [r]).includes(id), p + r + id));
  }
});
test("un rol configurado que veía Proyectado ve también Migración, sin tocar roles", () => {
  assert.ok(ve("bolivia", ["administracion"], ["proyectado"]).includes("migracion_franquicia"));
  assert.ok(!ve("bolivia", ["administracion"], ["tareas"]).includes("migracion_franquicia"));
});
test("cada página existe, está lista para Paraguay y tiene manual; el enlace viejo sigue andando", () => {
  MODS.forEach((id) => {
    const f = M.lista.find((m) => m.id === id).href("bolivia");
    assert.ok(fs.existsSync(path.join(D, f)), f); assert.ok(leer("pais.js").includes('"' + f + '"'), f); assert.ok(leer("manual.html").includes('{ id: "' + id + '"'), id);
  });
  MODS.forEach((id) => assert.ok(leer(M.lista.find((m) => m.id === id).href("bolivia")).includes("expansion-barra.js"), id));
  assert.match(leer("ejecutiva.html"), /#proyectado/); assert.doesNotMatch(leer("ejecutiva.html"), /id: "proyectado"/);
});
