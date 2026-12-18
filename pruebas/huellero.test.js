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
test("datos de antemano: solo valen los de hoy y de menos de 6 horas", () => {
    const ahora = Date.parse("2026-12-14T20:00:00Z");
    assert.ok(L.fichaVigente({ dia: L.diaLocal(ahora), t: ahora - 3600000 }, ahora));
    assert.ok(!L.fichaVigente({ dia: "2026-12-13", t: ahora - 3600000 }, ahora));
    assert.ok(!L.fichaVigente({ dia: L.diaLocal(ahora), t: ahora - 7 * 3600000 }, ahora));
    assert.ok(!L.fichaVigente(null, ahora));
});
test("latido: refresca primero las que faltan o están viejas, con tope", () => {
    const ahora = Date.parse("2026-12-14T20:00:00Z"), hoy = L.diaLocal(ahora);
    const fichas = { a: { dia: hoy, t: ahora - 60000 }, b: { dia: hoy, t: ahora - 20 * 60000 }, c: null, d: { dia: "2026-12-13", t: ahora - 30 * 60000 } };
    assert.deepStrictEqual(L.aRefrescar(["a", "b", "c", "d"], fichas, ahora, 10), ["c", "d", "b"]);
    assert.deepStrictEqual(L.aRefrescar(["a", "b", "c", "d"], fichas, ahora, 1), ["c"]);
    assert.deepStrictEqual(L.keysValidas(["a", "a", "x/../y", 5, "b"]), ["a", "5", "b"]);
    assert.deepStrictEqual(L.keysValidas("a"), []);
});
test("combinar: si cargo o foto no llegaron a tiempo, queda lo anterior", () => {
    const previo = { nombre: "Ana", apellido: "Pérez", cargo: "Instructora", foto: "data:x", dias: 3 };
    const r = L.combinar({ nombre: "Ana", apellido: "Pérez", dias: 2, paquete: "Mensual", cargo: null, foto: null }, previo);
    assert.strictEqual(r.cargo, "Instructora"); assert.strictEqual(r.foto, "data:x"); assert.strictEqual(r.dias, 2); assert.ok(r.personal);
    const s = L.combinar({ nombre: "Luis", apellido: "", dias: 10, paquete: "Mensual", cargo: "", foto: null }, null);
    assert.strictEqual(s.personal, false); assert.strictEqual(s.cargo, "");
    assert.ok(L.cambioVisible({ dias: 3, nombre: "Ana" }, { dias: 2, nombre: "Ana" }));
    assert.ok(!L.cambioVisible({ dias: 3, nombre: "Ana", apellido: "P", cargo: "", personal: false }, { dias: 3, nombre: "Ana", apellido: "P", cargo: "", personal: false }));
});
test("personas de la computadora: solo key y nombre limpio, sin repetidas", () => {
    const p = L.personasValidas([{ key_usuario: "u1", nombre: "Ana\u0000  López" }, { key_usuario: "u1", nombre: "repetida" }, { key_usuario: "a/../b", nombre: "mala" }, null]);
    assert.deepStrictEqual(p, [{ key_usuario: "u1", nombre: "Ana López" }]);
    assert.deepStrictEqual(L.personasValidas("no es lista"), []);
});
test("orden para la computadora: solo «borrar», con sucursal y persona válidas", () => {
    assert.strictEqual(L.validarComando({ key_sucursal: "equipetrol", accion: "borrar", key_usuario: "u1" }).errores.length, 0);
    assert.deepStrictEqual(L.validarComando({ key_sucursal: "equipetrol", accion: "formatear", key_usuario: "u1" }).errores, ["accion"]);
    assert.deepStrictEqual(L.validarComando({ key_sucursal: "../x", accion: "borrar", key_usuario: "u1" }).errores, ["key_sucursal"]);
    assert.deepStrictEqual(L.validarComando({ key_sucursal: "equipetrol", accion: "borrar" }).errores, ["key_usuario"]);
});

/* ---------- Asistencia en el ERP ---------- */
test("ERP: solo se manda con paquete vigente y con el interruptor encendido", () => {
    assert.strictEqual(L.decisionErp(5, false), "si");
    assert.strictEqual(L.decisionErp(0, false), "si");            // vence hoy: todavía vigente
    assert.strictEqual(L.decisionErp(-1, false), "no_aplica");    // vencido
    assert.strictEqual(L.decisionErp(null, false), "no_aplica");  // sin paquete (o personal sin paquete)
    assert.strictEqual(L.decisionErp(5, true), "apagado");
    assert.strictEqual(L.decisionErp(null, false, true), "si");   // el ERP no respondió: decide el ERP
    assert.strictEqual(L.decisionErp(null, true, true), "apagado");
});
test("ERP: errores de red se reintentan, reglas del ERP no", () => {
    assert.ok(L.erpTransitorio("Calistenia respondió 502 en confirmar_operacion."));
    assert.ok(L.erpTransitorio("Respuesta vacía de preparar_registro_asistencia."));
    assert.ok(L.erpTransitorio("fetch failed"));
    assert.ok(L.erpTransitorio("timeout preparar"));
    assert.ok(!L.erpTransitorio("El cliente no tiene un paquete vigente."));
    assert.ok(!L.erpTransitorio("Ya tiene asistencia registrada en esta hora."));
});
test("ERP: espera creciente entre reintentos y «ya estaba» cuenta como registrada", () => {
    assert.strictEqual(L.esperaErp(1), 60000);
    assert.strictEqual(L.esperaErp(2), 120000);
    assert.strictEqual(L.esperaErp(3), 240000);
    assert.strictEqual(L.esperaErp(5), 300000);
    assert.ok(L.erpYaEstaba("Ya tiene una asistencia en esta hora en Equipetrol (17:13); no se duplica"));
    assert.ok(L.erpYaEstaba("Ya tiene asistencia registrada en esta hora."));
    assert.ok(!L.erpYaEstaba("El cliente no tiene un paquete vigente."));
});
test("ERP: lee la respuesta de preparar", () => {
    assert.deepStrictEqual(L.leerPreparar({ resumen: {}, confirmacion: "CIBHT3Tk0XXlptKJLWobLghePAIJscoN", vence_en_segundos: 300 }), { ok: true, confirmacion: "CIBHT3Tk0XXlptKJLWobLghePAIJscoN" });
    assert.strictEqual(L.leerPreparar({ error: "Sin paquete vigente" }).ok, false);
    assert.strictEqual(L.leerPreparar({ error: "Sin paquete vigente" }).motivo, "Sin paquete vigente");
    assert.strictEqual(L.leerPreparar(null).ok, false);
    assert.strictEqual(L.leerPreparar({ confirmacion: "corto" }).ok, false);
});
test("ERP: lee la respuesta de confirmar", () => {
    assert.strictEqual(L.leerConfirmar({ estado: "exito" }).ok, true);
    assert.strictEqual(L.leerConfirmar("Asistencia registrada").ok, true);
    assert.strictEqual(L.leerConfirmar({ error: "El código venció" }).ok, false);
    assert.strictEqual(L.leerConfirmar({ estado: "error" }).ok, false);
    assert.strictEqual(L.leerConfirmar({ ok: false }).ok, false);
});
test("ERP: reintento solo de errores recientes, en la misma hora y con pocos intentos", () => {
    const t = Date.parse("2026-12-16T14:10:00Z"), suc = "equipetrol", u = "u1", id = L.idAsistencia(suc, u, t);
    const a = { key_sucursal: suc, key_usuario: u, fecha: new Date(t).toISOString(), erp_estado: "error", erp_intentos: 1 };
    assert.ok(L.puedeReintentar(a, id, t + 5 * 60000));
    assert.ok(!L.puedeReintentar(a, id, t + 25 * 60000));                                   // pasaron más de 20 min
    assert.ok(!L.puedeReintentar(a, id, Date.parse("2026-12-16T15:01:00Z")));                // ya es otra hora: contaría dos veces
    assert.ok(!L.puedeReintentar(Object.assign({}, a, { erp_intentos: 6 }), id, t + 60000)); // tope de intentos
    assert.ok(L.puedeReintentar(Object.assign({}, a, { erp_intentos: 3, erp_t: t }), id, t + 4 * 60000));  // 3 intentos: sigue, si pasaron 4 min
    assert.ok(!L.puedeReintentar(Object.assign({}, a, { erp_intentos: 3, erp_t: t }), id, t + 3 * 60000)); // todavía no: espera 4 min
    assert.ok(!L.puedeReintentar(Object.assign({}, a, { erp_t: t + 60000 }), id, t + 90000));             // recién falló: espera 1 min
    assert.ok(!L.puedeReintentar(Object.assign({}, a, { erp_estado: "rechazado" }), id, t + 60000));
    assert.ok(!L.puedeReintentar(Object.assign({}, a, { erp_estado: "ok" }), id, t + 60000));
    const p = Object.assign({}, a, { erp_estado: "pendiente", erp_t: t });
    assert.ok(!L.puedeReintentar(p, id, t + 30000));   // recién se está mandando
    assert.ok(L.puedeReintentar(p, id, t + 120000));   // quedó trabado
});
