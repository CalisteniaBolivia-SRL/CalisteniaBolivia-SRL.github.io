const test = require("node:test"), assert = require("node:assert");
const L = require("../functions/huellero-logica");

test("la clave nueva es larga, distinta cada vez y su huella coincide", () => {
    const a = L.claveNueva(), b = L.claveNueva();
    assert.notStrictEqual(a, b); assert.ok(a.length >= 40);
    assert.ok(L.iguales(L.sha(a), L.sha(a))); assert.ok(!L.iguales(L.sha(a), L.sha(b)));
    assert.ok(!L.iguales(undefined, L.sha(a)));
});
test("entrada: pide key_usuario válida", () => {
    const ahora = Date.parse("2026-12-14T15:00:00Z");
    assert.deepStrictEqual(L.validarEntrada({ key_usuario: "a/../b" }, ahora).errores, ["key_usuario"]);
    assert.deepStrictEqual(L.validarEntrada({}, ahora).errores, ["key_usuario"]);
    assert.strictEqual(L.validarEntrada({ key_usuario: "abc-123" }, ahora).errores.length, 0);
});
test("entrada: usa la hora del programa solo si está cerca de la del servidor", () => {
    const ahora = Date.parse("2026-12-14T15:00:00Z");
    assert.strictEqual(L.validarEntrada({ key_usuario: "u1", fecha: "2026-12-14T14:57:00Z" }, ahora).t, Date.parse("2026-12-14T14:57:00Z"));
    assert.strictEqual(L.validarEntrada({ key_usuario: "u1", fecha: "2026-12-14T09:00:00Z" }, ahora).t, ahora);   // hora de la PC mal puesta
    assert.strictEqual(L.validarEntrada({ key_usuario: "u1", fecha: "basura" }, ahora).t, ahora);
});
test("una asistencia por persona, sucursal y hora", () => {
    const t = Date.parse("2026-12-14T15:10:00Z"), t2 = Date.parse("2026-12-14T15:50:00Z"), t3 = Date.parse("2026-12-14T16:05:00Z");
    assert.strictEqual(L.idAsistencia("sucursal-1", "usuario-1", t), L.idAsistencia("sucursal-1", "usuario-1", t2));
    assert.notStrictEqual(L.idAsistencia("sucursal-1", "usuario-1", t), L.idAsistencia("sucursal-1", "usuario-1", t3));
    assert.notStrictEqual(L.idAsistencia("sucursal-1", "usuario-1", t), L.idAsistencia("sucursal-2", "usuario-1", t));
});
test("día local de Bolivia (UTC-4)", () => {
    assert.strictEqual(L.diaLocal(Date.parse("2026-12-14T02:00:00Z")), "2026-12-13");
    assert.strictEqual(L.diaLocal(Date.parse("2026-12-14T05:00:00Z")), "2026-12-14");
});
test("estado según los días del paquete", () => {
    assert.strictEqual(L.estado(null), "sin_paquete"); assert.strictEqual(L.estado(-1), "vencido");
    assert.strictEqual(L.estado(0), "habilitado"); assert.strictEqual(L.estado(12), "habilitado");
});
test("entrada: el nombre de la computadora llega limpio (para la tele al instante)", () => {
    const ahora = Date.parse("2026-12-14T15:00:00Z");
    assert.strictEqual(L.validarEntrada({ key_usuario: "u1", nombre: "  Ana \n María\u0007  Pérez " }, ahora).nombre, "Ana María Pérez");
    assert.strictEqual(L.validarEntrada({ key_usuario: "u1" }, ahora).nombre, "");
    assert.strictEqual(L.validarEntrada({ key_usuario: "u1", nombre: 123 }, ahora).nombre, "");
    assert.strictEqual(L.validarEntrada({ key_usuario: "u1", nombre: "x".repeat(300) }, ahora).nombre.length, 120);
});
test("entrada: solo las del último minuto van a la tele (las de la cola sin internet, no)", () => {
    const ahora = Date.parse("2026-12-14T15:00:00Z");
    assert.ok(L.enVivo(ahora - 3000, ahora));
    assert.ok(!L.enVivo(ahora - 5 * 60000, ahora));
});
test("conTope: no espera a una consulta lenta ni se cae si falla", async () => {
    const lenta = new Promise((ok) => setTimeout(() => ok("tarde"), 300));
    assert.strictEqual(await L.conTope(lenta, 30, ""), "");
    assert.strictEqual(await L.conTope(Promise.resolve("rápido"), 200, ""), "rápido");
    assert.strictEqual(await L.conTope(Promise.reject(new Error("x")), 200, "nada"), "nada");
});
