const test = require("node:test"), assert = require("node:assert");
const { partirNombre, diasRestantes, filasDe } = require("../functions/molinetes-vivo")._internos;

test("partirNombre separa nombre y apellidos", () => {
    assert.deepStrictEqual(partirNombre("Carmen Ramos Herrera"), { nombre: "Carmen", apellido: "Ramos Herrera" });
    assert.deepStrictEqual(partirNombre("Ana Pérez"), { nombre: "Ana", apellido: "Pérez" });
    assert.deepStrictEqual(partirNombre("Juan"), { nombre: "Juan", apellido: "" });
    assert.deepStrictEqual(partirNombre("Juan Carlos Pérez Gómez"), { nombre: "Juan Carlos", apellido: "Pérez Gómez" });
    assert.deepStrictEqual(partirNombre(null), { nombre: "", apellido: "" });
});
test("diasRestantes toma el paquete que más dura", () => {
    assert.deepStrictEqual(diasRestantes({ paquetes_vigentes: [{ dias_restantes: 3, paquete: "A" }, { dias_restantes: 40, paquete: "B" }] }), { dias: 40, paquete: "B" });
    assert.deepStrictEqual(diasRestantes({ paquetes_vigentes: [] }), { dias: null, paquete: "" });
    assert.deepStrictEqual(diasRestantes(null), { dias: null, paquete: "" });
});
test("filasDe acepta lista o {filas}", () => {
    assert.deepStrictEqual(filasDe([1]), [1]); assert.deepStrictEqual(filasDe({ filas: [2] }), [2]); assert.deepStrictEqual(filasDe(null), []);
});
test("esPersonal: acceso concedido sin paquete vigente", () => {
    const { esPersonal } = require("../functions/molinetes-vivo")._internos;
    assert.strictEqual(esPersonal(null), true); assert.strictEqual(esPersonal(40), false); assert.strictEqual(esPersonal(0), false);
});
test("cargoDe: toma el cargo real y deja afuera Cliente y roles técnicos", () => {
    const { cargoDe } = require("../functions/molinetes-vivo")._internos, f = (d, extra) => Object.assign({ estado: 1, fecha_off: null, rol: { descripcion: d } }, extra);
    assert.strictEqual(cargoDe([f("Vendedor"), f("MCP Lectura")]), "Vendedor");
    assert.strictEqual(cargoDe([f("Entrenador"), f("Cliente")]), "Entrenador");
    assert.strictEqual(cargoDe([f("Cliente")]), "");
    assert.strictEqual(cargoDe([f("CM Inversionistas")]), "");
    assert.strictEqual(cargoDe([f("Cajero", { fecha_off: "2026-01-01" })]), "");
    assert.strictEqual(cargoDe(undefined), "");
});

test("ultimaEntrada: solo cuenta quien entra (sentido 1) y la salida no tapa a la entrada", () => {
    const { ultimaEntrada } = require("../functions/molinetes-vivo.js")._internos;
    const f = [{ fecha: "2026-12-09T13:00:05", sentido: "0", key_usuario: "salio" }, { fecha: "2026-12-09T13:00:03", sentido: "1", key_usuario: "entro" }, { fecha: "2026-12-09T12:59:00", sentido: "1", key_usuario: "antes" }];
    assert.equal(ultimaEntrada(f).key_usuario, "entro");
    assert.equal(ultimaEntrada([{ fecha: "2026-12-09T13:00:05", sentido: "0", key_usuario: "x" }]), undefined);
    assert.equal(ultimaEntrada([]), undefined);
});
test("esDescarga: varios pasos con la misma hora exacta son de un corte, no alguien entrando ahora", () => {
    const { esDescarga, ultimaEntrada } = require("../functions/molinetes-vivo.js")._internos;
    const p = (h, k) => ({ fecha: "2026-01-05T" + h, sentido: "1", key_usuario: k });
    const corte = [p("10:14:26", "a"), p("10:14:26", "b"), p("10:14:26", "a"), p("10:14:26", "c"), p("09:00:00", "d")];
    assert.equal(esDescarga(corte, ultimaEntrada(corte)), true);
    const normal = [p("10:14:26", "a"), p("10:14:26", "a"), p("10:14:20", "b"), p("10:14:10", "c")];
    assert.equal(esDescarga(normal, ultimaEntrada(normal)), false); assert.equal(esDescarga([], undefined), false);
});
test("esNueva: dos personas en el mismo segundo no se alternan sin parar en la tele", () => {
    const { esNueva } = require("../functions/molinetes-vivo.js")._internos;
    const ahora = Date.parse("2026-01-05T10:15:00-04:00"), a = { fecha: "2026-01-05T10:14:26" };
    assert.equal(esNueva(a, "", ahora), true);
    assert.equal(esNueva(a, "2026-01-05T10:14:26", ahora), false);
    assert.equal(esNueva(a, "2026-01-05T10:14:20", ahora), true);
    assert.equal(esNueva(a, "2026-01-05T10:14:40", ahora), false);
    assert.equal(esNueva({ fecha: "2026-01-05T09:50:00" }, "2026-01-05T09:00:00", ahora), false);
    assert.equal(esNueva(a, "2027-01-05T10:14:40", ahora), true);
});
