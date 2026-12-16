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
