const test = require("node:test"), assert = require("node:assert");
const { _internos: C } = require("../functions/constancia-tv");
test("periodos: mes, mes anterior y año", () => {
    const p = C.periodos("2026-12-09");
    assert.deepEqual(p.mes, ["2026-12-01", "2026-12-09"]); assert.deepEqual(p.anterior, ["2026-11-01", "2026-11-30"]); assert.deepEqual(p.anio, ["2026-01-01", "2026-12-09"]);
    assert.equal(p.mesTxt, "diciembre"); assert.equal(p.anteriorTxt, "noviembre");
    const e = C.periodos("2026-01-15"); assert.deepEqual(e.anterior, ["2025-12-01", "2025-12-31"]);
});
test("topDe: nombres lindos, sin ceros, máximo 10", () => {
    const r = { mas_constantes: [{ key_usuario: "k1", cliente: "JUAN PEREZ", dias_que_vino: 12 }, { key_usuario: "k2", cliente: "ana", dias_que_vino: 0 }] };
    assert.deepEqual(C.topDe(r), [{ key: "k1", nombre: "Juan Perez", n: 12 }]);
    assert.deepEqual(C.topDe(null), []);
});
test("cumplesDeHoy: solo activos con cumpleaños hoy, nombre completo", () => {
    const f = [{ key_usuario: "a", cliente: "MARIA LOPEZ", fecha_nacimiento: "1994-12-10", activo: true, telefono: "1" },
        { key_usuario: "b", cliente: "Juan Paz", fecha_nacimiento: "2001-12-10", activo: false },
        { key_usuario: "c", cliente: "Ana Roca", fecha_nacimiento: "2001-12-11", activo: true }];
    assert.deepEqual(C.cumplesDeHoy(f, "2026-12-10"), [{ key: "a", nombre: "Maria Lopez" }]);
    assert.deepEqual(C.cumplesDeHoy(null, "2026-12-10"), []);
});
