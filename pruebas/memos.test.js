const test = require("node:test"), assert = require("node:assert");
const M = require("../dashboard/memos-logica.js");

const memo = (o) => Object.assign({ tipo: "reflexion", fecha_memo: "2026-12-01", motivo: "Atraso", persona_nombre: "Ana Roca", texto: "Texto" }, o);

test("la escala sugiere reflexión, después llamada de atención y después falta grave", () => {
    assert.equal(M.sugerido([], "2026-12-08"), "reflexion");
    assert.equal(M.sugerido([memo()], "2026-12-08"), "atencion");
    assert.equal(M.sugerido([memo(), memo({ tipo: "atencion" })], "2026-12-08"), "grave");
});
test("lo viejo (más de 6 meses) y lo anulado no cuentan para la escala", () => {
    assert.equal(M.sugerido([memo({ fecha_memo: "2026-01-10" })], "2026-12-08"), "reflexion");
    assert.equal(M.sugerido([memo({ tipo: "atencion", anulado: true })], "2026-12-08"), "reflexion");
});
test("resumen cuenta por tipo y lo que falta que reciban", () => {
    const r = M.resumen([memo(), memo({ tipo: "grave", fecha_memo: "2026-12-05", acuse: true }), memo({ tipo: "atencion", entrega: "se_nego" }), memo({ anulado: true })], "2026-12-08");
    assert.deepEqual([r.total, r.reflexion, r.atencion, r.grave, r.pendientes, r.ultimo], [3, 1, 1, 1, 1, "2026-12-05"]);
});
test("estado del memo", () => {
    assert.equal(M.estado(memo()).texto, "Sin entregar");
    assert.equal(M.estado(memo({ entrega: "firmado" })).tono, "ok");
    assert.equal(M.estado(memo({ acuse: true })).texto, "Recibido por el trabajador");
    assert.equal(M.estado(memo({ entrega: "se_nego" })).tono, "bad");
    assert.ok(M.recibido(memo({ entrega: "firmado" })) && !M.recibido(memo({ entrega: "entregado" })));
});
test("validar pide lo que después sirve de respaldo", () => {
    const ok = { persona: "p1", tipo: "reflexion", motivo: "Atraso", fecha_hecho: "2026-12-07", hechos: "Llegó 40 minutos tarde al turno de las 7:00.", compromiso: "Llegar 10 minutos antes.", hoy: "2026-12-08" };
    assert.deepEqual(M.validar(ok), []);
    assert.equal(M.validar(Object.assign({}, ok, { hechos: "tarde" })).length, 1);
    assert.equal(M.validar(Object.assign({}, ok, { fecha_hecho: "2026-12-20" })).length, 1);
    assert.equal(M.validar({}).length, 6);
});
test("la carta lleva los datos, el tono de cada paso y los memos anteriores", () => {
    const d = { pais: "bolivia", tipo: "reflexion", nombre: "Ana Roca", cargo: "Entrenadora", sucursal: "Norte", por_nombre: "German G.", motivo: "Atraso", fecha_memo: "2026-12-08", fecha_hecho: "2026-12-07", hechos: "Llegó 40 minutos tarde", compromiso: "Llegar 10 minutos antes" };
    const r = M.carta(d);
    assert.match(r, /MEMO DE REFLEXIÓN/); assert.match(r, /Para: Ana Roca, Entrenadora · sucursal Norte/); assert.match(r, /El 7 de diciembre de 2026 pasó lo siguiente: Llegó 40 minutos tarde\./);
    assert.match(r, /no es un castigo/); assert.match(r, /Santa Cruz de la Sierra, 8 de diciembre de 2026/); assert.match(r, /Calistenia Bolivia/);
    const g = M.carta(Object.assign({}, d, { pais: "paraguay", tipo: "grave", previos: [memo({ fecha_memo: "2026-11-02" })] }));
    assert.match(g, /MEMO POR FALTA GRAVE/); assert.match(g, /Asunción/); assert.match(g, /Calistenia Paraguay/); assert.match(g, /reflexión del 2 de noviembre de 2026 \(Atraso\)/);
    assert.match(M.carta(Object.assign({}, d, { tipo: "atencion" })), /se registra como falta grave/);
});
test("teléfono para WhatsApp con el código de cada país", () => {
    assert.equal(M.telefonoWa("7 123-4567", "bolivia"), "59171234567");
    assert.equal(M.telefonoWa("+591 71234567", "bolivia"), "59171234567");
    assert.equal(M.telefonoWa("0981 123 456", "paraguay"), "595981123456");
    assert.equal(M.telefonoWa("", "bolivia"), "");
});
test("mensaje de WhatsApp: con usuario va el enlace; sin usuario va el texto", () => {
    assert.match(M.mensajeWa(memo({ uid: "u1" }), "https://x/memos.html#mio"), /Hola Ana\..*https:\/\/x\/memos\.html#mio$/);
    assert.match(M.mensajeWa(memo({ uid: "" }), "https://x"), /Respondé «Recibido»[\s\S]*Texto$/);
});
test("respaldo: CSV con comillas y file en texto", () => {
    const c = M.csv([memo({ hechos: 'Dijo "no"; se fue', cargo: "ATC", sucursal: "Norte", por_nombre: "German" })]);
    assert.ok(c.startsWith("﻿Fecha del memo;Trabajador")); assert.match(c, /"Dijo ""no""; se fue"/); assert.equal(c.split("\r\n").length, 2);
    const f = M.fileTexto({ nombre: "Ana Roca", cargo: "ATC", sucursal: "Norte" }, [memo({ descargo: "Tuve un problema", acuse: true, acuse_fecha: "2026-12-02" })], [{ fecha: "2026-10-01", tipo: "merito", detalle: "Cubrió un turno" }], "bolivia", "2026-12-08");
    assert.match(f, /FILE DEL TRABAJADOR/); assert.match(f, /MEMO 1 · Memo de reflexión · 1 de diciembre de 2026/); assert.match(f, /Descargo del trabajador: Tuve un problema/); assert.match(f, /DIAMANTE DEL EQUIPO/);
});
