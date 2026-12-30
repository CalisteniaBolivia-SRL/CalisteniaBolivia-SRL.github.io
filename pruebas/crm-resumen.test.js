/* CRM fase 4: cuentas del Resumen y reclamos. Datos inventados. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const R = require("../dashboard/crm-resumen-logica.js"), C = require("../dashboard/crm-reclamos-logica.js"), TZ = "America/La_Paz", HOY = "2026-12-29";
test("fechas: mes, mes pasado y semana, con el día del país", () => {
  assert.deepStrictEqual(R.rango("mes", HOY), { desde: "2026-12-01", hasta: HOY }); assert.deepStrictEqual(R.rango("anterior", "2027-01-03"), { desde: "2026-12-01", hasta: "2026-12-31" }); assert.deepStrictEqual(R.rango("semana", HOY), { desde: "2026-12-23", hasta: HOY });
  assert.equal(R.dia("2026-12-01T02:00:00Z", TZ), "2026-11-30");
});
test("interesados: la misma persona cuenta una vez, los que ya eran clientes no, y sin datos no es cero", () => {
  const r = R.rango("mes", HOY), i = [{ key: "1", telefono: "+591 70000001", fecha_on: "2026-12-05T15:00:00Z" }, { key: "2", telefono: "70000002", fecha_on: "2026-12-05T15:00:00Z", seguimiento: "vendido" }, { key: "3", telefono: "70000003", fecha_on: "2026-12-05T15:00:00Z", estado: "rechazada" }, { key: "4", fecha_on: "2026-12-01T02:00:00Z" }];
  const l = [{ key: "a", telefono: "59170000001", fecha: "2026-12-06T15:00:00Z", cruce: "convertido" }, { key: "b", telefono: "70000009", fecha: "2026-12-06T15:00:00Z", cruce: "ya_cliente" }];
  assert.deepStrictEqual(R.interesados(i, l, r, TZ), { total: 2, ganados: 2, pct: 100 }); assert.deepStrictEqual(R.interesados(i, null, r, TZ), { total: 2, ganados: 1, pct: 50 });
  assert.equal(R.interesados(null, null, r, TZ), null); assert.equal(R.interesados([], null, r, TZ).pct, null); assert.equal(R.sinTomar(null, HOY, TZ), null);
});
test("renovación: solo los avisados cuyo plan ya terminó", () => {
  const r = R.rango("mes", HOY), a = [{ key_usuario: "a", fecha_fin: "2026-12-10" }, { key_usuario: "b", fecha_fin: "2026-12-11" }, { key_usuario: "c", fecha_fin: HOY }, { key_usuario: "d", fecha_fin: "2026-11-30" }];
  assert.deepStrictEqual(R.renovacion(a, [{ key_usuario: "b" }], r, HOY), { total: 2, renovaron: 1, pct: 50 }); assert.equal(R.renovacion(a, null, r, HOY), null); assert.equal(R.renovacion([], [], r, HOY), null);
});
test("ventas: sin anuladas ni bonos, por ATC y por canal", () => {
  const v = R.ventas([{ key_ejecutiva: "x", ejecutiva: "Ana", canal: "whatsapp", monto: 100, fecha_venta: "2026-12-10" }, { key_ejecutiva: "x", ejecutiva: "Ana", canal: null, monto: 50, fecha_venta: "2026-12-11" }, { key_ejecutiva: "y", ejecutiva: "Bea", monto: 900, anulada: true, fecha_venta: "2026-12-11" }, { key_ejecutiva: "y", tipo: "bono", monto: 200, fecha_venta: "2026-12-11" }], R.rango("mes", HOY), TZ);
  assert.equal(v.total, 2); assert.equal(v.monto, 150); assert.deepStrictEqual(v.atc, [{ nombre: "Ana", ventas: 2, monto: 150 }]); assert.deepStrictEqual(v.canal.map((x) => x.nombre), ["WhatsApp", "Sin contacto anotado"]);
  assert.equal(R.retencion(90, 10), 90); assert.equal(R.retencion(null, 10), null); assert.equal(R.tareasHoy([{ fecha_limite: HOY }, { fecha_limite: "2027-01-02" }, {}, { fecha_limite: HOY, estado: 0 }], HOY), 1);
});
test("reclamos: datos obligatorios, plazo, orden y cierre con explicación", () => {
  const f = { cliente: "Ana Ejemplo", canal: "whatsapp", detalle: "No le abrió el molinete", responsable: "u1", responsable_nombre: "Bea", plazo: HOY };
  assert.ok(C.revisar(f, HOY).datos); for (const [k, v] of [["cliente", ""], ["canal", "constructor2"], ["detalle", "x"], ["responsable", ""], ["plazo", "2026-12-01"]]) assert.ok(C.revisar({ ...f, [k]: v }, HOY).error, k);
  const l = [{ key: "c", estado: "resuelto" }, { key: "b", estado: "abierto", plazo: "2027-01-02" }, { key: "a", estado: "en_curso", plazo: "2026-12-20" }]; assert.deepStrictEqual(C.ordenar(l).map((x) => x.key), ["a", "b", "c"]);
  assert.deepStrictEqual(l.map((x) => C.situacion(x, HOY)), ["cerrado", "a_tiempo", "vencido"]); assert.ok(C.cierre("resuelto", "")); assert.equal(C.cierre("en_curso", ""), null); assert.equal(C.cierre("resuelto", "Se le extendió el plan"), null);
});
test("el Resumen solo lee, y ningún reclamo se borra", () => {
  const s = (f) => fs.readFileSync(path.join(__dirname, "../dashboard/", f), "utf8"); assert.ok(!/\.(add|set|update|delete|batch)\(/.test(s("crm-resumen.js"))); assert.ok(!/\.delete\(/.test(s("crm-reclamos.js")));
  const L = require("../dashboard/crm-logica.js"); assert.equal(L.CONF.reclamos, true);
  const r = fs.readFileSync(path.join(__dirname, "../firestore.rules"), "utf8"); for (const c of ["crm_reclamo", "py_crm_reclamo"]) assert.ok(r.includes("match /" + c + "/{id}"), "Reclamos encendido exige sus reglas: " + c);
});
test("reclamos de un cliente: por teléfono escrito de cualquier forma; por nombre solo si falta un teléfono", () => {
  const l = [{ key: "a", cliente: "Ana", telefono: "+591 70000001", estado: "abierto" }, { key: "b", cliente: "Ana Prueba", telefono: "", estado: "resuelto" }, { key: "c", cliente: "Ana Prueba", telefono: "70000009", estado: "abierto" }, { key: "d", cliente: "Otro", telefono: "0981000001", estado: "abierto" }];
  const k = (c) => C.deCliente(l, c).map((x) => x.key).join(""); assert.equal(k({ nombre: "ANA  PRUEBA", telefono: "70000001" }), "ab"); assert.equal(k({ nombre: "Z", telefono: "+595 981 000001" }), "d"); assert.equal(k({ nombre: "", telefono: "" }), "");
});
