const test = require("node:test"); const assert = require("node:assert");
const L = require("../functions/auto-logica.js");

const ahora = { fecha: "2026-12-04", hora: 17, min: 10, hm: "17:10" };

test("cajas: no cuentan las del QR; abierta desde ayer y abierta de más son alerta", () => {
  const a = L.alertasCaja([
    { key_caja: "q1", sucursal: "Berea", apertura: "2026-02-23T07:29:04", tipo: "qr", cajero: "Vendedor Qr" },
    { key_caja: "c1", sucursal: "Busch", apertura: "2026-12-04T13:35:50", tipo: null, cajero: "BELEN CERON" },
    { key_caja: "c2", sucursal: "Chonta", apertura: "2026-12-03T06:49:12", tipo: null, cajero: "Leidy Vaca" },
    { key_caja: "c3", sucursal: "Sur", apertura: "2026-12-04T02:00:00", tipo: null, cajero: "Anyi" }
  ], ahora, {});
  assert.deepStrictEqual(a.map((x) => x.sucursal), ["Chonta", "Sur"]);
  assert.equal(a[0].nivel, "alta"); assert.match(a[0].texto, /no se cerró/);
  assert.match(a[1].texto, /15 h/);
  const tarde = L.alertasCaja([{ key_caja: "c1", sucursal: "Busch", apertura: "2026-12-04T13:35:50", cajero: "Belen" }], { fecha: "2026-12-04", hora: 22, hm: "22:40" }, {});
  assert.match(tarde[0].texto, /después de las 22:30/);
});

test("molinetes: caído y sin entradas en horario", () => {
  const e = { ventana_horas: 2, sucursales: [
    { sucursal: "Busch", molinete_hoy: 78, manual_hoy: 12, molinete_ventana: 0, manual_ventana: 7, estado: "ALERTA: hay entradas manuales pero ninguna por molinete", ultima_por_molinete: "2026-12-04T13:09:36" },
    { sucursal: "Chonta", molinete_hoy: 88, manual_hoy: 38, molinete_ventana: 20, manual_ventana: 0, estado: "ok" },
    { sucursal: "Sur", molinete_hoy: 40, manual_hoy: 0, molinete_ventana: 0, manual_ventana: 0, estado: "ok" }] };
  const a = L.alertasMolinete(e, ahora, {});
  assert.deepStrictEqual(a.map((x) => x.id), ["mol_busch_2026-12-04_caido", "mol_sur_2026-12-04_sin"]);
  assert.match(a[0].texto, /13:09/);
  assert.equal(L.alertasMolinete(e, { fecha: "2026-12-04", hora: 22, hm: "22:00" }, {}).length, 1);   // fuera de horario solo el caído
});

test("caja contra banco: transferencias por sucursal y solo falta de efectivo", () => {
  const v = [{ grupo: "Cristo", transferencia: 1000, qr: 200, efectivo: 500 }, { grupo: "Busch", transferencia: 300, efectivo: 0 }, { grupo: "Sur", transferencia: 0, efectivo: 400 }];
  const b = [
    { tipo: "ingreso", cuenta: "BANCO GANADERO - TRANSFERENCIA Bs", sucursal: "Cristo", monto: 900 },
    { tipo: "ingreso", cuenta: "FASSIL - DIARIOS ", sucursal: "Cristo", monto: 600 },
    { tipo: "ingreso", cuenta: "BANCO GANADERO - TRANSFERENCIA Bs", sucursal: "Busch ", monto: 320 },
    { tipo: "egreso", cuenta: "BANCO GANADERO - TRANSFERENCIA Bs", sucursal: "Sur", monto: 999 }];
  const d = L.conciliar(v, b, "bolivia", {});
  assert.deepStrictEqual(d.map((x) => [x.sucursal, x.concepto, x.diferencia]), [["Cristo", "transferencia", -300], ["Sur", "efectivo", -400]]);
  assert.match(d[0].texto, /faltan Bs 300/);
});

test("entrenador del mes: puntaje por sucursal y sin nombre no se propone", () => {
  const act = [
    { key_entrenador: "a", entrenador: "RODOLFO FLORES", sucursales: "Cristo", clientes_distintos: 475, promedio_por_turno: 36.4, turnos_con_alumnos: 140, asistentes: 5095 },
    { key_entrenador: "b", entrenador: "DANIEL ALVAREZ", sucursales: "Cristo", clientes_distintos: 160, promedio_por_turno: 24.2, turnos_con_alumnos: 40 },
    { key_entrenador: "c", entrenador: null, sucursales: "Cristo", clientes_distintos: 900, promedio_por_turno: 50, turnos_con_alumnos: 200 },
    { key_entrenador: "d", entrenador: "Plinio Lijeron", sucursales: "Mutualista , Busch", clientes_distintos: 201, promedio_por_turno: 23.1, turnos_con_alumnos: 100 }];
  const p = L.puntajes(act, [{ key_entrenador: "a", clientes_distintos: 400 }, { key_entrenador: "b", clientes_distintos: 320 }]);
  assert.deepStrictEqual(Object.keys(p), ["Cristo", "Mutualista"]);
  assert.equal(p.Cristo.propuesto.nombre, "Rodolfo Flores");
  assert.equal(p.Cristo.propuesto.crecimiento, 19);
  assert.ok(p.Cristo.propuesto.puntaje > p.Cristo.ranking[1].puntaje);
  assert.match(p.Cristo.propuesto.motivo, /475 alumnos/);
});

test("mensajes y teléfonos", () => {
  assert.equal(L.telefonoWa("+591 78479404", "bolivia"), "59178479404");
  assert.equal(L.telefonoWa("0981 123 456", "paraguay"), "595981123456");
  assert.equal(L.telefonoWa("123", "bolivia"), "");
  assert.match(L.mensajeRenov({ cliente: "MARIA SAUCEDO", paquete: "PLAN MENSUAL", fecha_fin: "2026-12-09", dias: 5 }), /^Hola Maria, .*\. Tu Plan Mensual vence el 09\/12/);
  assert.match(L.mensajeRenov({ cliente: "Jorge", dias: 1 }), /Tu plan vence mañana/);
  assert.match(L.mensajeRenov({ cliente: "Ana", paquete: "ANUAL", dias: 7, fecha_fin: "2026-12-11" }), /Tu plan Anual vence el 11\/12/);
  assert.match(L.mensajeVencido({ cliente: "sabrina jimenez", sucursal: "Chonta ", fecha_fin: "2026-12-03" }), /Hola Sabrina, te extrañamos en Calistenia Chonta\. Tu plan venció el 03\/12/);
});

test("cierre del día: texto para el director", () => {
  const t = L.textoCierre({ ventas_total: 7414, ventas_n: 34, snacks: 520, mejor_sucursal: { nombre: "Cristo", total: 2100 }, visitas: 1800, variacion_pct: -4, cajas_abiertas: 2, alertas_dia: 3, alertas_abiertas: 1, por_vencer: 461, renov_pendientes: 60, tareas_banco: 1 }, "bolivia");
  assert.match(t, /Ventas: Bs 7.414 en 34 ventas · snacks y alquileres Bs 520\./);
  assert.match(t, /-4 %/); assert.match(t, /461 clientes · 60 mensajes/);
  const py = L.textoCierre({ ventas_total: 797000, ventas_n: 4, aviso_asistencia: "Paraguay todavía no registra la asistencia en el ERP." }, "paraguay");
  assert.match(py, /Gs 797.000/); assert.match(py, /todavía no registra/);
});

test("hora local por país", () => {
  const d = new Date("2026-12-05T02:30:00Z");
  assert.equal(L.local("America/La_Paz", d).hm, "22:30");
  assert.equal(L.local("America/Asuncion", d).hm, "23:30");
  assert.equal(L.mesAnterior("2026-01"), "2025-12");
});
