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
  const pedidos = [], guardado = {};
  const mcp = { todas: async (t, a) => { pedidos.push(t + " " + a.desde + ".." + a.hasta); return a.desde === "2026-10-02" ? [r("u1", "07:00", "Busch"), r("u1", "19:00", "Berea")].map((x) => Object.assign({}, x, { fecha: x.fecha.replace("2026-10-01", "2026-10-02") })) : [r("u9", "07:00", "Busch")]; } };
  const out = await R.escanear("bolivia", "2026-10-01", "2026-10-03", { mcp, guardar: async (d, l) => { guardado[d] = l.length; } });
  assert.deepEqual(pedidos, ["detalle_asistencias 2026-10-01..2026-10-01", "detalle_asistencias 2026-10-02..2026-10-02", "detalle_asistencias 2026-10-03..2026-10-03"]);
  assert.deepEqual(out, { dias: 3, registros: 4, alertas: 1 }); assert.deepEqual(guardado, { "2026-10-01": 0, "2026-10-02": 1, "2026-10-03": 0 });
  await assert.rejects(R.escanear("paraguay", "2026-10-01", "2026-10-01", { mcp }), /solo Bolivia/);
});
