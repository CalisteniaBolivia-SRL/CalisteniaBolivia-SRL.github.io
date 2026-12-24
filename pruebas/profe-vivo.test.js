// Clases personalizadas en línea: qué clase se abre y qué servidores de conexión se entregan.
// Necesita las dependencias de functions/ (npm ci dentro de functions).
const test = require("node:test"), assert = require("node:assert");
const { elegir, instante, servidores } = require("../functions/profe-vivo")._internos;
const D = "2026-12-24", s = (hi, hf, x) => Object.assign({ fecha: D, hora_inicio: hi, hora_fin: hf, situacion: "programada", en_linea: true }, x);
const en = (h, l, pide) => { try { return elegir(l, instante(D, h), pide).hora_inicio; } catch (e) { return e.message; } };

test("se entra desde 10 minutos antes y hasta que termina", () => {
    const l = [s("07:00", "07:45")];
    assert.equal(en("06:50", l), "07:00"); assert.match(en("06:49", l), /hoy a las 07:00/); assert.match(en("07:45", l), /No tenés/);
});
test("no abre canceladas, presenciales ni de otro día", () => {
    for (const x of [{ situacion: "cancelada" }, { en_linea: false }, { fecha: "2026-12-23" }]) assert.match(en("07:10", [s("07:00", "07:45", x)]), /No tenés/);
});
test("dos clases seguidas: la que está en curso, o la que se pidió", () => {
    const l = [s("07:45", "08:30"), s("07:00", "07:45")];
    assert.equal(en("07:40", l), "07:00"); assert.equal(en("07:40", l, "07:45"), "07:45");
});
test("cerca de medianoche vale el día de Bolivia", () => assert.equal(en("23:30", [s("23:00", "23:59")]), "23:00"));
test("TURN: sin configurar solo STUN; configurado, clave que vence y sin mostrar el secreto", () => {
    assert.equal(servidores(null, 0).length, 1);
    const l = servidores({ urls: ["turn:ejemplo:3478"], secreto: "abc" }, 1000000);
    assert.equal(l[1].username, String(1000 + 4 * 3600)); assert.ok(l[1].credential); assert.ok(!JSON.stringify(l).includes("abc"));
});
