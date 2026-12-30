/* Alertas de posibles robos: mismo cliente en varias sucursales el mismo día, y registros repetidos. */
const test = require("node:test"); const assert = require("node:assert");
const L = require("../functions/robos-logica.js");
const r = (u, hora, suc, origen, cli) => ({ key_asistencia: "k" + u + hora, fecha: "2026-10-01T" + hora + ":00", sucursal: suc, key_usuario: u, paquete: "MES", origen: origen || "manual", cliente: cli || "Cliente " + u });

test("el mismo cliente en dos sucursales el mismo día es alerta; uno solo, no", () => {
  const a = L.alertasDelDia([r("u1", "07:00", "Busch", "molinete"), r("u1", "19:00", "Berea", "manual"), r("u2", "08:00", "Busch"), r("u3", "09:00", "Berea", "molinete")], "bolivia");
  assert.equal(a.length, 1); assert.equal(a[0].tipo, "sucursales"); assert.deepEqual(a[0].sucursales, ["Busch", "Berea"]);
  assert.equal(a[0].gravedad, "media"); assert.equal(a[0].manuales, 1); assert.equal(a[0].minutos, 720); assert.equal(L.id(a[0]), "2026-10-01_u1_sucursales");
  assert.deepEqual(a[0].registros.map((x) => x.h + " " + x.s + " " + x.o), ["07:00 Busch molinete", "19:00 Berea manual"]);
});
test("gravedad: alta si no da el tiempo o son 3 sucursales; baja si todo fue por molinete", () => {
  const g = (f) => L.alertasDelDia(f)[0];
  assert.equal(g([r("u", "18:00", "Busch"), r("u", "18:20", "Berea")]).gravedad, "alta"); assert.match(g([r("u", "18:00", "Busch"), r("u", "18:20", "Berea")]).motivo, /20 min/);
  assert.equal(g([r("u", "07:00", "Busch"), r("u", "12:00", "Berea"), r("u", "19:00", "Chonta")]).gravedad, "alta");
  assert.equal(g([r("u", "07:00", "Busch", "molinete"), r("u", "19:00", "Berea", "molinete")]).gravedad, "baja");
  assert.match(g([r("u", "07:00", "Busch"), r("u", "19:00", "Berea")]).motivo, /Todo cargado a mano/);
});
test("repetida en la misma sucursal: solo con horas de diferencia y algo cargado a mano", () => {
  assert.equal(L.alertasDelDia([r("u", "07:00", "Busch"), r("u", "07:05", "Busch")]).length, 0, "doble marcación seguida no es alerta");
  assert.equal(L.alertasDelDia([r("u", "07:00", "Busch", "molinete"), r("u", "19:00", "Busch", "molinete")]).length, 0, "entró dos veces por molinete: es la persona");
  const a = L.alertasDelDia([r("u", "07:00", "Busch", "molinete"), r("u", "19:30", "Busch", "manual")]);
  assert.equal(a[0].tipo, "repetida"); assert.equal(a[0].gravedad, "baja"); assert.match(a[0].motivo, /12 h 30 min/);
});
test("resúmenes: reincidentes y sucursal donde se cargó a mano", () => {
  const dias = ["2026-10-01", "2026-10-02", "2026-10-05"].flatMap((d) => L.alertasDelDia([r("u1", "07:00", "Busch", "molinete"), r("u1", "19:00", "Berea", "manual")].map((x) => Object.assign({}, x, { fecha: x.fecha.replace("2026-10-01", d) }))));
  const otro = L.alertasDelDia([r("u2", "07:00", "Chonta"), r("u2", "19:00", "Berea")]);
  const re = L.reincidentes(dias.concat(otro));
  assert.equal(re[0].key_usuario, "u1"); assert.equal(re[0].dias, 3); assert.deepEqual(re[0].sucursales, ["Berea", "Busch"]);
  const ps = L.porSucursal(dias.concat(otro));
  assert.equal(ps[0].sucursal, "Berea"); assert.equal(ps[0].manuales, 4); assert.equal(ps[0].alertas, 4);
  assert.deepEqual(L.dias("2026-10-30", "2026-11-02"), ["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"]);
});

test("el servidor revisa día por día y solo Bolivia", async () => {
  let R; try { R = require("../functions/robos.js")._internos; } catch (e) { if (e.code === "MODULE_NOT_FOUND") return; throw e; }
  const pedidos = [], guardado = {}, cajas = [];
  const mcp = { todas: async (t, a) => { if (t === "listar_cajas") { cajas.push(a.desde + ".." + a.hasta); return [{ key_caja: "c1", sucursal: "Berea ", apertura: "2026-10-02T14:00:00", cierre: "2026-10-02T20:00:00", cajero: "Ana Inventada" }]; } pedidos.push(t + " " + a.desde + ".." + a.hasta); return a.desde === "2026-10-02" ? [r("u1", "07:00", "Busch"), r("u1", "19:00", "Berea")].map((x) => Object.assign({}, x, { fecha: x.fecha.replace("2026-10-01", "2026-10-02") })) : [r("u9", "07:00", "Busch")]; } };
  const out = await R.escanear("bolivia", "2026-10-01", "2026-10-03", { mcp, db: { collection: () => { throw new Error("sin base"); } }, guardar: async (d, l) => { guardado[d] = l.length; if (l.length) assert.deepEqual(l[0].registros.map((x) => x.q.map((y) => y.n).join()), ["", "Ana Inventada"]); } });
  assert.deepEqual(cajas, ["2026-09-02..2026-10-02"], "cajas solo de los días con alertas, con los 30 días anteriores");
  assert.deepEqual(pedidos, ["detalle_asistencias 2026-10-01..2026-10-01", "detalle_asistencias 2026-10-02..2026-10-02", "detalle_asistencias 2026-10-03..2026-10-03"]);
  assert.deepEqual(out, { dias: 3, registros: 4, alertas: 1 }); assert.deepEqual(guardado, { "2026-10-01": 0, "2026-10-02": 1, "2026-10-03": 0 });
  await assert.rejects(R.escanear("paraguay", "2026-10-01", "2026-10-01", { mcp }), /solo Bolivia/);
});

const caja = (n, s, d, a, k) => ({ key_caja: k || n, cajero: n, sucursal: s, apertura: d, cierre: a });
test("en turno: caja abierta, dos a la vez, la más cercana, caja olvidada abierta y caja sin nombre", () => {
  const C = [caja("Ana  Uno", "Busch ", "2026-10-01T06:40:00", "2026-10-01T13:10:00"), caja("Bea Dos", "Busch", "2026-10-01T13:00:00", "2026-10-01T20:30:00"), caja("Cira", "Berea", "2026-09-30T06:30:00", "2026-10-01T13:00:00"), caja(null, "Busch", "2026-10-01T00:00:00", null), caja("Dora", "Chonta", "2026-10-01T14:00:00", null)];
  const q = (h, s) => L.enTurno("2026-10-01T" + h, s, C).map((x) => x.n + x.c);
  assert.deepEqual(q("07:00", "busch"), ["Ana Uno0"]); assert.deepEqual(q("13:05", "Busch"), ["Ana Uno0", "Bea Dos0"]); assert.deepEqual(q("20:50", "Busch"), ["Bea Dos20"]); assert.deepEqual(q("23:00", "Busch"), []);
  assert.deepEqual(q("09:00", "Berea"), [], "una caja olvidada abierta desde ayer no señala a nadie"); assert.deepEqual(q("18:00", "Chonta"), ["Dora0"]); assert.deepEqual(L.enTurno("2026-10-01T07:00", "Busch", null), []);
});
test("por ATC: solo lo cargado a mano, sin repetir registro, sin descartadas ni «la más cercana»; planilla segura", () => {
  const C = [caja("Ana", "Busch", "2026-10-01T06:00:00", "2026-10-01T13:00:00"), caja("Bea", "Berea", "2026-10-01T14:00:00", "2026-10-01T20:00:00"), caja("Eva", "Berea", "2026-10-01T14:00:00", "2026-10-01T18:30:00")];
  const a = L.conTurno(L.alertasDelDia([r("u1", "07:00", "Busch"), r("u1", "18:00", "Berea"), r("u1", "20:10", "Berea"), r("u1", "12:00", "Busch", "molinete")])[0], C);
  assert.deepEqual(L.porATC([a, a]).map((x) => [x.nombre, x.registros, x.sola]), [["Ana", 1, 1], ["Bea", 1, 0], ["Eva", 1, 0]]); assert.deepEqual(L.porATC([Object.assign({}, a, { estado: "descartada" })]), []);
  assert.ok(L.tieneTurno(a, "Bea") && !L.tieneTurno(a, "Otra")); assert.match(L.turnoTxt(a.registros[3]), /Bea \(sin caja abierta; la más cercana, a 10 min\)/); assert.match(L.turnoTxt({}), /Falta/);
  const t = L.planilla([Object.assign({}, a, { nota: '=1+1 "x"' })]).split("\r\n"); assert.equal(t.length, 5); assert.match(t[1], /"'=1\+1 ""x"""/); assert.match(t[2], /Bea|Molinete/);
});
test("días ya revisados: agrega el turno sin tocar estado ni nota", async () => {
  let R; try { R = require("../functions/robos.js")._internos; } catch (e) { if (e.code === "MODULE_NOT_FOUND") return; throw e; }
  const a = Object.assign(L.alertasDelDia([r("u1", "07:00", "Busch"), r("u1", "18:00", "Berea")], "bolivia")[0], { estado: "revisada" }), up = [], est = [];
  const q = { where: () => q, get: async () => ({ docs: [{ ref: "r1", data: () => a }] }), doc: () => ({ get: async () => ({ data: () => ({ dias: { "2026-10-01": { alertas: 1 } } }) }), set: async (x) => est.push(x) }) };
  const db = { collection: () => q, batch: () => ({ update: (ref, d) => up.push(d), commit: async () => {} }) }, C = [caja("Ana", "Busch", "2026-10-01T06:00:00", null)];
  assert.deepEqual(await R.turnos("bolivia", "2026-10-01", "2026-10-02", { db, mcp: { todas: async () => C } }), { alertas: 1 }); assert.deepEqual(Object.keys(up[0]), ["registros"]); assert.equal(up[0].registros[0].q[0].n, "Ana"); assert.deepEqual(est, [{ dias: { "2026-10-01": { turnos: 2 } }, jefatura: [] }]);
  await assert.rejects(R.turnos("bolivia", "2026-10-01", "2026-10-01", { db, mcp: { todas: async () => { throw new Error("caído"); } } }), /cajas/); assert.equal(up.length, 1);
});
test("la jefatura de ATC no se cuenta: se reconoce sola y en su lugar sale la ATC que estaba", () => {
  const J = L.jefas({ nombre: "Julia Ejemplo" }, [{ nombre: "JULIA EJEMPLO Inventada", roles: ["Jefe ATC"] }, { nombre: "Otra Jefa", roles: ["Jefe de Atención al Cliente"] }, { nombre: "Ana Uno", roles: ["ATC"] }], []);
  assert.deepEqual(J, ["Julia Ejemplo", "Otra Jefa"]); assert.ok(L.esJefa("Julia  Ejemplo Inventáda", J)); assert.ok(!L.esJefa("Julia Otra", J)); assert.ok(!L.esJefa("Julia", J)); assert.ok(!L.esRolJefa("Jefe de Mantenimiento"));
  const uso = (n, sucs, mov) => sucs.flatMap((s, i) => [1, 2].map((d) => Object.assign(caja(n, s, "2026-10-0" + d + "T0" + i + ":00:00", "2026-10-0" + d + "T0" + i + ":10:00"), { movimientos: mov })));
  assert.deepEqual(L.jefasPorCajas([].concat(uso("Julia Paso", ["A", "B", "C", "D"], 3), uso("Rota Mucho", ["A", "B", "C", "D"], 12), uso("Poco Movimiento", ["A", "B"], 3))), ["Julia Paso"]);
  const C = [caja("Ana Uno", "Busch", "2026-10-01T06:00:00", "2026-10-01T13:00:00"), caja("Julia Ejemplo Inventada", "Busch", "2026-10-01T06:50:00", "2026-10-01T07:20:00"), caja("Julia Ejemplo Inventada", "Berea", "2026-10-01T17:50:00", "2026-10-01T18:20:00"), caja("Bea Dos", "Berea", "2026-10-01T13:00:00", "2026-10-01T17:45:00")];
  const a0 = L.alertasDelDia([r("u1", "07:00", "Busch"), r("u1", "18:00", "Berea")])[0], a = L.conTurno(a0, C, J);
  assert.deepEqual(a.registros.map((x) => L.turnoTxt(x)), ["Ana Uno", "Bea Dos (sin caja abierta; la más cercana, a 15 min)"]); assert.deepEqual(L.porATC([a]).map((x) => [x.nombre, x.registros, x.sola]), [["Ana Uno", 1, 1]]);
  const v = L.sinJefas([L.conTurno(a0, C)], J); assert.deepEqual(L.porATC(v).map((x) => x.nombre), ["Ana Uno"]); assert.doesNotMatch(L.planilla(v), /Julia/); assert.deepEqual(L.sinJefas([a0], J)[0].registros[0].q, undefined, "sin dato sigue sin dato");
});
test("la lógica del servidor y la de la pantalla son el mismo archivo", () => { const fs = require("fs"), p = require("path").join(__dirname, ".."); assert.equal(fs.readFileSync(p + "/functions/robos-logica.js", "utf8"), fs.readFileSync(p + "/dashboard/robos-logica.js", "utf8")); });
