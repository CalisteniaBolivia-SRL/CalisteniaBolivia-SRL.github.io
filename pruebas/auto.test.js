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

/* ---------- Vigía, riesgo y resumen de la mañana (dic 2026) ---------- */
test("vigía · ventas: sin ventas cargadas es alta; muy por debajo de un día normal es alerta; antes de las 15 no mira", () => {
  const base = [8000, 7600, 0, 8400];   // mismos viernes anteriores (el 0 no cuenta)
  const sin = L.vigiaVentas({ total: 0, n: 0 }, [0, 0, 0, 0], ahora, "paraguay", {});
  assert.equal(sin.length, 1); assert.equal(sin[0].nivel, "alta"); assert.match(sin[0].texto, /ninguna venta cargada hasta las 17:10.*ERP/);
  const baja = L.vigiaVentas({ total: 1500, n: 6 }, base, ahora, "bolivia", {});
  assert.equal(baja[0].nivel, "media"); assert.match(baja[0].texto, /Bs 1.500 en 6 ventas.*viernes normal cierra con Bs 8.000/);
  assert.equal(L.vigiaVentas({ total: 700, n: 2 }, base, ahora, "bolivia", {})[0].nivel, "alta");
  assert.equal(L.vigiaVentas({ total: 5000, n: 20 }, base, ahora, "bolivia", {}).length, 0);
  assert.equal(L.vigiaVentas({ total: 0, n: 0 }, base, { fecha: "2026-12-04", hora: 11, hm: "11:00" }, "bolivia", {}).length, 0);
});

test("vigía · anulaciones del día y cambios de fecha grandes", () => {
  const elim = [
    { fecha_eliminacion: "2026-12-04T08:58:23", paquete: "Promo reactibate", sucursal: "Pirai", monto: 217, motivo: "por error ingresaron doble paquete ", responsable: "ELIANA AGUILERA" },
    { fecha_eliminacion: "2026-12-02T19:31:02", paquete: "PLAN DIARIO", sucursal: "Berea", monto: 40, responsable: "Eliana" }];
  const cambios = [
    { fecha_on: "2026-12-04T17:29:48", origen: "cambio_fecha", key_cliente: "k1", cliente: "MARIA TERRAZAS", paquete: "PROMO", sucursal: "Cusis", fecha_fin_anterior: "2027-01-16", fecha_fin_nueva: "2027-03-18", dias: 61, descripcion: "", responsable: "Eliana Aguilera" },
    { fecha_on: "2026-12-04T12:00:00", origen: "cambio_fecha", key_cliente: "k2", cliente: "Otro", dias: 5 },
    { fecha_on: "2026-12-04T12:00:00", origen: "prorroga", key_cliente: "k3", cliente: "Otro", dias: 40 }];
  const a = L.vigiaControl(elim, cambios, "2026-12-04", "bolivia", {});
  assert.deepStrictEqual(a.map((x) => x.etiqueta), ["Anulaciones", "Cambio de fecha"]);
  assert.equal(a[0].nivel, "media"); assert.equal(a[0].sucursal, "Pirai");
  assert.match(a[0].texto, /^1 venta anulada hoy por Bs 217: Promo Reactibate Bs 217 en Pirai por Eliana Aguilera \(«por error ingresaron doble paquete»\)\.$/);
  assert.match(a[1].texto, /61 días.*Maria Terrazas.*16\/01.*18\/03.*sin motivo escrito/);
  assert.equal(L.vigiaControl([elim[0], elim[0], elim[0]].map((x) => Object.assign({}, x)), [], "2026-12-04", "bolivia", {})[0].nivel, "alta");
});

test("vigía · cajas cerradas en 0 y decisiones vencidas", () => {
  const c = L.vigiaCajasCero([
    { cajero: "ana", fecha_cierre: "2026-12-04T21:04:56", monto_cierre: 0, sucursal: "Multiplaza" },
    { cajero: "luis", fecha_cierre: "2026-12-04T12:46:55", monto_cierre: 0, sucursal: "Multiplaza" },
    { cajero: "x", fecha_cierre: "2026-12-04T12:46:55", monto_cierre: 50000 },
    { cajero: "sin dato", fecha_cierre: "2026-12-04T12:46:55" }], "2026-12-04");
  assert.equal(c.length, 1); assert.match(c[0].texto, /^2 cajas se cerraron hoy con monto de cierre 0.*\(Ana, Luis\)/);
  const d = L.vigiaDecisiones([{ id: "a", estado: "abierta", texto: "Abrir sede Norte", vence: "2026-12-01", responsable: "Rodrigo" }, { id: "b", estado: "abierta", texto: "x", vence: "2026-12-04" }, { id: "c", estado: "hecha", vence: "2026-11-01" }, { id: "d", estado: "abierta", texto: "sin fecha" }], "2026-12-04");
  assert.equal(d.length, 1); assert.match(d[0].texto, /01\/12.*«Abrir sede Norte» · a cargo de Rodrigo/);
});

test("proyección: como vino el mes pasado; sin mes pasado, al ritmo", () => {
  assert.deepStrictEqual(L.proyeccion(1000, 800, 3000, 4, 31), { valor: 3750, metodo: "mes_pasado" });
  assert.deepStrictEqual(L.proyeccion(1000, 0, 0, 4, 31), { valor: 7750, metodo: "ritmo" });
  assert.equal(L.proyeccion(1000, 2000, 1500, 4, 31).valor, 1000);   // nunca menos de lo hecho
});

test("riesgo: cuenta por sucursal, los que vencen antes primero y teléfono para WhatsApp", () => {
  const r = L.riesgo([
    { key_usuario: "1", cliente: "MARIELA PONCE", sucursal: "Cristo", paquete: "PROMO", fecha_fin: "2026-12-30", dias_sin_venir: 324, no_vino_con_este_paquete: true, telefono: "+591 67742042" },
    { key_usuario: "2", cliente: "ana", sucursal: "Mutualista ", fecha_fin: "2026-12-10", dias_sin_venir: 12, telefono: "" },
    { key_usuario: "3", cliente: "luis", sucursal: "Cristo", fecha_fin: "2026-12-20", dias_sin_venir: 15 }], "bolivia");
  assert.equal(r.total, 3); assert.equal(r.nunca_vinieron, 1); assert.deepStrictEqual(r.por_sucursal, { Cristo: 2, Mutualista: 1 });
  assert.deepStrictEqual(r.lista.map((x) => x.cliente), ["Ana", "Luis", "Mariela Ponce"]);
  assert.equal(r.lista[2].wa, "59167742042"); assert.equal(r.lista[0].wa, null);
  assert.match(L.mensajeRiesgo(r.lista[2]), /^Hola Mariela, .*Calistenia Cristo.*hasta el 30\/12/);
});

test("resumen de la mañana: ayer, el mes con proyección, lo pendiente y el riesgo", () => {
  const t = L.textoManana({ ayer: { fecha: "2026-12-04", total: 9000, n: 40, base: 8000 }, mes: { mes: "2026-12", mes_ant: "2026-11", hasta: "2026-12-04", total: 30000, ant: 28000, proyeccion: 230000, metodo: "mes_pasado" },
    alertas: 2, renov: 15, banco: 0, dec_vencidas: 1, dec_hoy: 0, riesgo: { total: 349, dias: 10, por_sucursal: { Cristo: 40, Sur: 12, Busch: 30, Pirai: 2 } } }, "bolivia");
  assert.match(t, /^Ayer \(viernes 04\/12\): Bs 9.000 en 40 ventas \(\+13 % contra el viernes anterior\)\./);
  assert.match(t, /Diciembre al 04\/12: Bs 30.000 \(\+7 % contra el mismo tramo de noviembre\)\. Si sigue así, cierra en Bs 230.000 \(según cómo vino noviembre\)\./);
  assert.match(t, /Para resolver hoy: 2 alertas abiertas · 15 renovaciones esperando tu «sí» · 1 decisión vencida\./);
  assert.match(t, /349 con el plan vigente que no vienen hace 10 días o más \(más en Cristo 40, Busch 30, Sur 12\)/);
  const py = L.textoManana({ mes: { mes: "2026-11", mes_ant: "2026-10", hasta: "2026-11-30", total: 5000, ant: 0, proyeccion: 5000, metodo: "ritmo", cerrado: true }, aviso_riesgo: "Clientes en riesgo: Paraguay todavía no registra la asistencia en el ERP." }, "paraguay");
  assert.match(py, /Noviembre al 30\/11: Gs 5.000\. Mes cerrado\.\nNada pendiente para resolver hoy\.\nClientes en riesgo: Paraguay/);
});
