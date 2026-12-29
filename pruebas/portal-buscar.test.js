"use strict";
/* Buscador del portal: encuentra con las palabras de todos los días y nunca muestra lo que la persona no puede ver. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), vm = require("vm"), path = require("path");
const D = path.join(__dirname, "../dashboard/");
const w = { localStorage: { getItem: () => null, setItem() {} }, console, document: { addEventListener() {} } }; w.window = w;
["modulos.js", "portal-buscar.js"].forEach((f) => vm.runInNewContext(fs.readFileSync(D + f, "utf8"), w));
const M = w.CM_MODULOS, B = w.CM_BUSCAR;
const lista = (pais, permisos, modulos) => B.renglones(M.filtrar({ pais, permisos, modulos }));
const nombres = (l, t) => B.buscar(l, t).map((x) => x.nombre);

test("cada módulo se encuentra primero por su nombre, en los dos países", () => {
    for (const p of ["bolivia", "paraguay"]) { const l = lista(p, ["todo"]); assert.ok(l.length > 40); for (const x of l) assert.strictEqual(nombres(l, x.nombre)[0], x.nombre); }
});
test("palabras de todos los días, sin acento, en plural y con una letra mal", () => {
    const l = lista("bolivia", ["todo"]);
    for (const [q, n] of [["alquileres", "Puntos de equilibrio"], ["sueldo", "Puntos de equilibrio"], ["contrato", "Legal"], ["conciliacion", "Conciliación bancaria"], ["CÁMARAS", "Cámaras"], ["curriculum", "Reclutamiento"], ["franquisias", "Franquicias"], ["poryectado", "Proyectado"], ["punto de equilibrio", "Puntos de equilibrio"], ["luz", "Puntos de equilibrio"]])
        assert.ok(nombres(l, q).slice(0, 8).includes(n), q + " → " + nombres(l, q));
    assert.strictEqual(nombres(l, "  ").length, 0); assert.strictEqual(nombres(l, "zzzzqq").length, 0);
});
test("no muestra lo que la persona no puede ver", () => {
    const n = lista("bolivia", ["atc"]).map((x) => x.nombre);
    for (const x of ["Proyectado", "Puntos de equilibrio", "Ingresos en vivo", "Ubicación del equipo"]) assert.ok(!n.includes(x), x);
    const r = lista("paraguay", ["todo"], ["snacks"]).map((x) => x.nombre); assert.ok(r.includes("Snacks")); assert.ok(!r.includes("Memos"));
});
test("en Paraguay los enlaces abren Paraguay", () => {
    for (const x of lista("paraguay", ["todo"])) if (!x.externo && !/accionistas-py/.test(x.href) && !/^https:/.test(x.href)) assert.match(x.href, /pais=paraguay/, x.nombre);
});
test("las palabras sueltas son de módulos que existen", () => { const ids = M.lista.map((m) => m.id); for (const k of Object.keys(B.PALABRAS)) assert.ok(ids.includes(k), k); });
