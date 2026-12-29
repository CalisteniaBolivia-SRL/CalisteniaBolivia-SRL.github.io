const test = require("node:test"); const assert = require("node:assert");
const C = require("../dashboard/conciliacion-logica.js");

test("números y fechas en los formatos de los bancos", () => {
  assert.strictEqual(C.numero("1.234,56"), 1234.56);
  assert.strictEqual(C.numero("1,234.56"), 1234.56);
  assert.strictEqual(C.numero("Bs 1.200"), 1200);
  assert.strictEqual(C.numero("250,5"), 250.5);
  assert.strictEqual(C.numero("(500,00)"), -500);
  assert.strictEqual(C.numero("-75.25"), -75.25);
  assert.strictEqual(C.numero(""), null);
  assert.strictEqual(C.fechaISO("15/12/2026"), "2026-12-15");
  assert.strictEqual(C.fechaISO("05-01-26 10:22"), "2026-01-05");
  assert.strictEqual(C.fechaISO("2026-12-15T08:00"), "2026-12-15");
  assert.strictEqual(C.fechaISO(46371), "2026-12-15");
  assert.strictEqual(C.fechaISO("Saldo anterior"), "");
});

test("lee un extracto con columnas Crédito y Débito y líneas de encabezado arriba", () => {
  const filas = [
    ["BANCO EJEMPLO S.A."], ["Extracto de cuenta", "", "Cuenta 000"], [],
    ["Fecha", "Hora", "Descripción", "Nro. Documento", "Débito", "Crédito", "Saldo"],
    ["14/12/2026", "09:15", "TRANSF DE PEREZ JUAN", "889", "", "250,00", "1.250,00"],
    ["14/12/2026", "11:02", "COMISION MANTENIMIENTO", "890", "10,00", "", "1.240,00"],
    ["Total", "", "", "", "10,00", "250,00", ""]
  ];
  const r = C.leerExtracto(filas);
  assert.strictEqual(r.error, "");
  assert.deepStrictEqual(r.movs.map((m) => [m.f, m.h, m.m, m.r]), [["2026-12-14", "09:15", 250, "889"], ["2026-12-14", "11:02", -10, "890"]]);
  assert.strictEqual(r.movs[0].d, "TRANSF DE PEREZ JUAN");
  assert.strictEqual(r.movs[0].s, 1250);
});

test("lee un extracto con un solo «Monto» con signo y avisa si no hay títulos", () => {
  const r = C.leerExtracto([["Fecha de transacción", "Glosa", "Importe"], ["2026-12-14 18:00", "Abono QR", "300"], ["2026-12-14", "Retiro", "-50"]]);
  assert.deepStrictEqual(r.movs.map((m) => m.m), [300, -50]);
  assert.strictEqual(r.movs[0].h, "18:00");
  assert.match(C.leerExtracto([["a", "b"], ["1", "2"]]).error, /fila de títulos/);
});

const venta = (id, fecha, suc, pagos) => ({ key_paquete_venta: id, fecha, sucursal: suc, cajero: "Caja " + suc, paquete: "PLAN", pagos, clientes: [{ nombre: "X" }] });
const VENTAS = [
  venta("a", "2026-12-14T09:00:00", "Sur", { transferencia: 250 }),
  venta("b", "2026-12-14T10:00:00", "Sur", { transferencia: 250 }),
  venta("c", "2026-12-14T11:00:00", "Berea", { transferencia: 180, efectivo: 70 }),
  venta("d", "2026-12-14T12:00:00", "Berea", { efectivo: 200 }),
  venta("e", "2026-12-14T13:00:00", "Sur", { efectivo: 150 }),
  venta("f", "2026-12-14T14:00:00", "Sur", { tarjeta: 100 }),
  venta("g", "2026-12-14T15:00:00", "Berea", { tarjeta: 200 })
];

test("lo esperado: una por venta, y efectivo junto por sucursal y día", () => {
  assert.deepStrictEqual(C.esperados(VENTAS, "transferencia").map((e) => e.m), [250, 250, 180]);
  assert.deepStrictEqual(C.esperados(VENTAS, "efectivo").map((e) => [e.suc, e.m, e.n]), [["Berea", 270, 2], ["Sur", 150, 1]]);
  assert.strictEqual(C.tipoDeNombre("BANCO GANADERO - TRANSFERENCIA Bs"), "transferencia");
  assert.strictEqual(C.tipoDeNombre("FASSIL - DIARIOS "), "efectivo");
  assert.strictEqual(C.tipoDeNombre("QR GANANET"), "qr");
});

test("transferencias: cruza uno a uno, marca lo que falta y lo que sobra", () => {
  const banco = [{ f: "2026-12-14", m: 250 }, { f: "2026-12-15", m: 250 }, { f: "2026-12-14", m: 999 }, { f: "2026-12-14", m: -10 }];
  const r = C.conciliar(C.esperados(VENTAS, "transferencia"), banco, "transferencia");
  assert.strictEqual(r.pares.length, 2);
  assert.deepStrictEqual(r.faltan.map((e) => e.m), [180]);
  assert.deepStrictEqual(r.sobran.map((b) => b.m), [999]);
  assert.strictEqual(r.total.esperado, 680);
  assert.strictEqual(r.total.conciliado, 500);
  assert.strictEqual(r.total.faltan, 180);
  assert.strictEqual(r.total.pct, 73.5);
});

test("un ingreso fuera de la ventana de días no se concilia", () => {
  const r = C.conciliar([{ id: "x", f: "2026-12-01", m: 100 }], [{ f: "2026-12-10", m: 100 }], "transferencia");
  assert.strictEqual(r.pares.length, 0);
  assert.strictEqual(r.faltan.length, 1);
  assert.strictEqual(C.vencido({ f: "2026-12-14" }, "2026-12-15", "transferencia"), false);
  assert.strictEqual(C.vencido({ f: "2026-12-10" }, "2026-12-15", "transferencia"), true);
});

test("efectivo: el depósito de cada sucursal; y un depósito que junta todo el día", () => {
  const esp = C.esperados(VENTAS, "efectivo");
  const r1 = C.conciliar(esp, [{ f: "2026-12-15", m: 270 }, { f: "2026-12-15", m: 150 }], "efectivo");
  assert.strictEqual(r1.pares.length, 2);
  const r2 = C.conciliar(esp, [{ f: "2026-12-16", m: 420 }], "efectivo");
  assert.strictEqual(r2.grupos.length, 1);
  assert.strictEqual(r2.grupos[0].es.length, 2);
  assert.strictEqual(r2.faltan.length, 0);
});

test("tarjeta: el lote del día llega menos la comisión", () => {
  const r = C.conciliar(C.esperados(VENTAS, "tarjeta"), [{ f: "2026-12-16", m: 291 }], "tarjeta");
  assert.strictEqual(r.grupos.length, 1);
  assert.strictEqual(r.grupos[0].comision, 9);
  assert.strictEqual(r.total.faltan, 0);
  const malo = C.conciliar(C.esperados(VENTAS, "tarjeta"), [{ f: "2026-12-16", m: 200 }], "tarjeta");
  assert.strictEqual(malo.pares.length, 1);
  assert.deepStrictEqual(malo.faltan.map((e) => e.m), [100]);
});

test("CSV del banco con «;», comillas y acentos", () => {
  const filas = C.leerCSV('\uFEFFBANCO;;\r\nFecha;Descripción;Crédito\r\n14/12/2026;"TRANSF; DE ""ANA""";1.250,00\r\n');
  assert.deepStrictEqual(filas[2], ["14/12/2026", 'TRANSF; DE "ANA"', "1.250,00"]);
  const r = C.leerExtracto(filas);
  assert.strictEqual(r.movs[0].m, 1250);
  assert.deepStrictEqual(C.leerCSV("Fecha,Monto\n2026-12-14,300")[1], ["2026-12-14", "300"]);
});

/* ---------- Cupos (QR 0,8 % + tarjeta 1,8 %, depósito D+1 hábil) y efectivo, día por día ---------- */
const dia = (f, qr, tarjeta, efectivo, otros) => ({ f, total: qr + tarjeta + efectivo + (otros || 0), qr, tarjeta, efectivo, otros: otros || 0, n: 1, sinDesglose: 0, montoSinDesglose: 0 });
const ing = (f, m, d, r) => ({ f, h: "10:00", d: d || "ABONO CUPOS SRL", r: r || "", m });

test("días hábiles: fin de semana y feriados de Bolivia y Paraguay", () => {
  assert.strictEqual(C.pascua(2026), "2026-04-05");
  assert.strictEqual(C.pascua(2027), "2027-03-28");
  assert.strictEqual(C.habilSiguiente("2026-12-14", { pais: "bolivia" }), "2026-12-15");
  assert.strictEqual(C.habilSiguiente("2026-12-18", { pais: "bolivia" }), "2026-12-21");      /* viernes → lunes */
  assert.strictEqual(C.habilSiguiente("2026-12-24", { pais: "bolivia" }), "2026-12-28");      /* 25 feriado, 26-27 fin de semana */
  assert.strictEqual(C.habilSiguiente("2027-02-05", { pais: "bolivia" }), "2027-02-10");      /* carnaval lunes 8 y martes 9 */
  assert.strictEqual(C.habilSiguiente("2026-12-07", { pais: "paraguay" }), "2026-12-09");     /* 8 de diciembre en Paraguay */
  assert.strictEqual(C.habilSiguiente("2026-12-07", { pais: "bolivia" }), "2026-12-08");
  assert.strictEqual(C.habilSiguiente("2026-12-14", { pais: "bolivia", extra: C.listaFechas("15/12", 2026) }), "2026-12-16");
  assert.strictEqual(C.habilesEntre("2026-12-15", "2026-12-21", { pais: "bolivia" }), 4);
});

test("el ejemplo del director: Bs 100.000 → Cupos 88.980 en D+1 y el efectivo queda pendiente hasta su depósito", () => {
  const d = [dia("2026-12-14", 60000, 30000, 10000)];
  let r = C.conciliarCupos(d, [ing("2026-12-15", 88980)], { hoy: "2026-12-16", ultimo: "2026-12-15" });
  const x = r.dias[0];
  assert.deepStrictEqual([x.comQR, x.comTarjeta, x.esperado, x.recibido, x.fechaDeposito, x.diferencia], [480, 540, 88980, 88980, "2026-12-15", 0]);
  assert.strictEqual(x.estado, "conciliado");
  assert.strictEqual(x.efPendiente, 10000);
  assert.strictEqual(x.estadoGeneral, "pendiente");
  assert.strictEqual(r.total.pendiente, 10000);
  /* el depósito en efectivo aparece el 18 en otro extracto: se asigna al día 14, no al 18 */
  r = C.conciliarCupos(d, [ing("2026-12-15", 88980), ing("2026-12-18", 10000, "DEPOSITO EN EFECTIVO")], { hoy: "2026-12-19", ultimo: "2026-12-18" });
  assert.deepStrictEqual([r.dias[0].efDepositado, r.dias[0].efPendiente, r.dias[0].estadoGeneral], [10000, 0, "conciliado"]);
  assert.strictEqual(r.noIdentificados.length, 0);
  assert.deepStrictEqual(r.total, Object.assign({}, r.total, { vendido: 100000, comisiones: 1020, recibidoBanco: 98980, pendiente: 0 }));
});

test("tolerancia de ± Bs 1, días agrupados en un depósito y un día partido en dos", () => {
  /* viernes, sábado y domingo: Cupos los deposita juntos el lunes */
  const d = [dia("2026-12-18", 1000, 0, 0), dia("2026-12-19", 2000, 0, 0), dia("2026-12-20", 500, 0, 0)];
  let r = C.conciliarCupos(d, [ing("2026-12-21", 3472)], { ultimo: "2026-12-21" });   /* 992 + 1984 + 496 = 3472 */
  assert.deepStrictEqual(r.dias.map((x) => x.estado), ["conciliado", "conciliado", "conciliado"]);
  assert.match(r.dias[0].explicacion, /juntó 3 días/);
  assert.strictEqual(r.noIdentificados.length, 0);
  /* redondeo dentro de la tolerancia */
  r = C.conciliarCupos([dia("2026-12-14", 1000, 1000, 0)], [ing("2026-12-15", 1973.4)], { ultimo: "2026-12-15" });   /* esperado 1974 */
  assert.strictEqual(r.dias[0].estado, "conciliado");
  assert.strictEqual(r.dias[0].diferencia, -0.6);
  /* un día partido en dos depósitos */
  r = C.conciliarCupos([dia("2026-12-14", 1000, 1000, 0)], [ing("2026-12-15", 992), ing("2026-12-15", 982)], { ultimo: "2026-12-15" });
  assert.strictEqual(r.dias[0].estado, "conciliado");
  assert.match(r.dias[0].explicacion, /2 partes/);
});

test("DIFERENCIA con explicación, NO RECIBIDO, falta de extracto y atraso", () => {
  /* llegó solo la tarjeta */
  let r = C.conciliarCupos([dia("2026-12-14", 1000, 10000, 0)], [ing("2026-12-15", 9820)], { ultimo: "2026-12-15" });
  assert.strictEqual(r.dias[0].estado, "diferencia");
  assert.strictEqual(r.dias[0].diferencia, -992);
  assert.match(r.dias[0].explicacion, /solo la tarjeta/);
  assert.ok(r.dias[0].alertas.some((a) => /Diferencia/.test(a)));
  /* el extracto cubre el día esperado y no hay depósito → NO RECIBIDO; con atraso de más de 2 hábiles, alerta */
  r = C.conciliarCupos([dia("2026-12-14", 1000, 0, 0)], [ing("2026-12-15", 5000, "TRANSFERENCIA PEREZ")], { ultimo: "2026-12-18", hoy: "2026-12-19" });
  assert.strictEqual(r.dias[0].estado, "no_recibido");
  assert.ok(r.dias[0].alertas.some((a) => /atraso/.test(a)));
  assert.strictEqual(r.noIdentificados.length, 1);              /* la transferencia no es de ninguna venta de este cruce */
  /* el extracto todavía no llega al día esperado: no se marca como no recibido, se dice qué falta */
  r = C.conciliarCupos([dia("2026-12-18", 1000, 0, 0)], [], { ultimo: "2026-12-18" });
  assert.strictEqual(r.dias[0].estado, "falta_extracto");
  assert.match(r.dias[0].explicacion, /21\/12/);
  /* depósito con 3 hábiles de atraso: concilia, pero avisa */
  r = C.conciliarCupos([dia("2026-12-14", 1000, 0, 0)], [ing("2026-12-18", 992)], { ultimo: "2026-12-18" });
  assert.strictEqual(r.dias[0].estado, "conciliado");
  assert.ok(r.dias[0].alertas.some((a) => /3 días hábiles de atraso/.test(a)));
});

test("efectivo: primero el día que cita la glosa, después los más antiguos; lo que sobra queda no identificado", () => {
  const d = [dia("2026-12-10", 0, 0, 300), dia("2026-12-11", 0, 0, 500), dia("2026-12-12", 0, 0, 200)];
  const r = C.conciliarCupos(d, [ing("2026-12-13", 500, "DEPOSITO VENTAS 11/12"), ing("2026-12-14", 600, "DEP. EFECTIVO")], { hoy: "2026-12-20", ultimo: "2026-12-14" });
  assert.deepStrictEqual(r.dias.map((x) => [x.efDepositado, x.efPendiente]), [[300, 0], [500, 0], [200, 0]]);
  assert.strictEqual(r.noIdentificados.length, 1);
  assert.strictEqual(r.noIdentificados[0].sobrante, 100);
  /* efectivo viejo sin depositar → alerta */
  const r2 = C.conciliarCupos([dia("2026-12-10", 0, 0, 300)], [], { hoy: "2026-12-20", ultimo: "2026-12-19", efectivo_dias: 3 });
  assert.ok(r2.dias[0].alertas.some((a) => /Efectivo pendiente/.test(a)));
  assert.strictEqual(r2.abiertos.length, 1);
  assert.strictEqual(C.fechaEnGlosa({ f: "2027-01-02", d: "DEP VENTAS 28/12" }), "2026-12-28");
});

test("resumen por día de las ventas del ERP; las ventas sin medio de pago no se suponen", () => {
  const v = [venta("1", "2026-12-14 10:00", "A", { qr: 100, efectivo: 50 }), venta("2", "2026-12-14 11:00", "B", { tarjeta: 200, transferencia: 30 }),
    Object.assign(venta("3", "2026-12-14 12:00", "A", null), { total: 80 })];
  const d = C.diasVenta(v);
  assert.deepStrictEqual([d[0].qr, d[0].tarjeta, d[0].efectivo, d[0].otros, d[0].total, d[0].sinDesglose], [100, 200, 50, 30, 460, 1]);
  const r = C.conciliarCupos(d, [], { ultimo: "2026-12-15" });
  assert.ok(r.faltaInfo.some((t) => /sin medio de pago/.test(t)));
});
const PLAN = [["1.1", "BANCOS MONEDA NACIONAL"], ["1.1.1", "Banco Uno 111 (Mixta)", "k1"], ["1.1.2", "Banco Uno 222 (Transferencias)", "k2"], ["1.1.3", "Banco Dos 333", "k3"], ["1.1.4", "Banco QR sistema antiguo", "k4"], ["1.2", "BANCOS MONEDA EXTRANJERA"], ["1.2.1", "Banco Uno ME (USD)", "k5"], ["1.3.1", "Caja Chica", "k6"], ["2.1", "BANCOS POR PAGAR", "", "PASIVO"], ["2.1.1", "Banco Préstamo", "k7", "PASIVO"]]
    .map((x) => ({ codigo: x[0], descripcion: x[1], key: x[2], tipo: x[3] || "ACTIVO", estado: 1 }));
test("las cuentas salen del plan contable del ERP nuevo, sin cajas, préstamos ni las del sistema antiguo", () => {
    const l = C.cuentasERP(PLAN, [{ key_cuenta_contable: "k1" }, { key_cuenta_contable: "k4" }]);
    assert.deepStrictEqual(l.map((x) => [x.id, x.tipo, x.quieta, x.usd]), [["erp-1-1-1", "otra", false, false], ["erp-1-1-2", "transferencia", false, false], ["erp-1-1-3", "otra", true, false], ["erp-1-2-1", "otra", true, true]]);
    assert.ok(C.esVieja({ id: "fassil-diarios", nombre: "FASSIL · DIARIOS" })); assert.ok(!C.esVieja({ id: "x", nombre: "Banco Dos · Mía" }));
});
test("libro mayor: descuenta lo anulado y acepta comisión solo en tarjeta", () => {
    const m = (codigo, fecha, debe, haber, glosa) => ({ codigo, fecha, debe, haber, debe_me: 0, haber_me: 0, glosa, descripcion_asiento: "Venta" });
    const e = C.esperadosMayor([m("I-1", "2026-12-10", 500, 0, "Cobro venta a Ana Ejemplo – Transferencia (Gs 500)"), m("I-2", "2026-12-10", 1000, 0, "Cobro venta a Ana Ejemplo – Tarjeta de Debito (Gs 1.000)"),
        m("I-3", "2026-12-10", 70, 0, "Cobro venta – QR (Gs 70)"), m("T-1", "2026-12-12", 0, 70, "Anulación: se devuelve el cobro – QR"), m("E-1", "2026-12-10", 0, 500, "Pago compra"), m("I-4", "2026-12-10", 300, 0, "Cobro venta – Transferencia (Gs 300)")]);
    assert.deepStrictEqual(e.map((x) => [x.quien, x.suc, x.tar]), [["I-1", "Transferencia", false], ["I-2", "Tarjeta de Debito", true], ["I-4", "Transferencia", false]]);
    const r = C.conciliar(e, [{ f: "2026-12-10", m: 500, d: "" }, { f: "2026-12-11", m: 980, d: "" }, { f: "2026-12-11", m: 295, d: "" }], "otra");
    assert.deepStrictEqual([r.pares.length, r.grupos.length, r.faltan.map((x) => x.m), r.sobran.map((x) => x.m)], [1, 1, [300], [295]]);
});
