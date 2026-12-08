/* Pagos y compromisos: lectura de los cuadros de las planillas de detalle, vencimientos, avisos y lo que se
   escribe al registrar un pago. Los nombres y montos son inventados; la forma es la de las planillas reales. */
const test = require("node:test"), assert = require("node:assert");
const L = require("../functions/pagos-logica.js");

const S = (iso) => L.fechaASerie(iso);
/* hoja de una sede de alquileres: N° | MES | Plan de pago | Alquiler | Total | Importe Pagado | Estado | Fecha Pago 1..3 (desde la columna B) */
function hojaAlquiler() {
  const V = [[], [null, "ALQUILER SUCURSAL NORTE GESTION 2026"], [], [null, "Nº", "MES ", "Plan de pago - Cuota", "Alquiler", "Total", "Importe Pagado", "Estado", "Fecha Pago 1", "Fecha Pago 2", "Fecha Pago 3"]];
  const F = V.map((f) => f.slice());
  const meses = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
  meses.forEach((m, i) => {
    const pag = i < 9 ? 1000 : i === 9 ? 400 : null, est = i < 9 ? "Pagado " : i === 11 ? "Aproximado" : "Pendiente ";
    V.push([null, i + 1, m, null, 1000, 1000, pag, est, i < 10 ? S("2026-" + String(i + 1).padStart(2, "0") + "-20") : null, null, null]);
    F.push([null, i + 1, m, null, 1000, "=D" + (5 + i) + "+E" + (5 + i), i === 9 ? "=300+100" : pag, est, i < 10 ? S("2026-" + String(i + 1).padStart(2, "0") + "-20") : null, null, null]);
  });
  return { titulo: "Norte", hojaId: 7, valores: V, formulas: F };
}
const resumen = { titulo: "Hoja1", valores: [[], [], ["Fecha de Pago", "Alquiler Sucursales", "Clasificacion de Cuentas"], [25, "Norte", "Dueña Inventada", 0, 0]], formulas: [[], [], ["Fecha de Pago", "Alquiler Sucursales", "Clasificacion de Cuentas"], [25, "Norte", "Dueña Inventada", "=Norte!F5-Norte!G5", "=Norte!F6-Norte!G6"]] };
const lista = { titulo: "Lista", valores: [[], [null, "Estado "], [null, "Pagado "], [null, "Pendiente "], [null, "Aproximado"]], formulas: [] };

test("cuadros: encuentra la tabla, sus columnas, la gestión y los 12 meses", () => {
  const q = L.cuadros(hojaAlquiler().valores, hojaAlquiler().formulas);
  assert.equal(q.length, 1); assert.equal(q[0].anio, 2026); assert.equal(q[0].filas.length, 12);
  assert.deepEqual([q[0].cols.mes, q[0].cols.importe, q[0].cols.total, q[0].cols.pagado, q[0].cols.estado, q[0].cols.debe], [2, 4, 5, 6, 7, 5]); assert.deepEqual(q[0].cols.fechas, [8, 9, 10]);
  const oct = q[0].filas[9]; assert.equal(oct.saldo, 600); assert.equal(oct.estado, "pendiente"); assert.equal(oct.pagadoFormula, "=300+100"); assert.equal(oct.fechas[0], "2026-10-20");
  assert.equal(q[0].filas[11].estado, "aproximado"); assert.equal(q[0].filas[0].estado, "pagado");
});

test("cuadros: varios en la misma hoja, uno al lado del otro (servicios básicos)", () => {
  const cab = [null, "N°", "Item ", "Mes ", "Importe ", "Imp. Pagado", "Estado ", "Fecha Pago", null, "N°", "Item ", "Mes ", "Importe ", "Imp. Pagado", "Estado", "Fecha Pago"];
  const V = [[], [null, null, "SERVICIOS BASICOS SUCURSAL NORTE GESTION 2026"], [], cab, [null, 1, "Internet", "Enero ", 265, 265, "Pagado ", S("2026-02-01"), null, 1, "Luz", "Enero ", 900, null, "Pendiente ", null], [null, 2, "Internet", "Febrero", 265, null, "Aproximado", null, null, 2, "Luz", "Febrero", 800, 800, "Pagado ", S("2026-03-10")], [null, null, null, null, 530]];
  const q = L.cuadros(V, V);
  assert.equal(q.length, 2); assert.equal(q[0].item, "Internet"); assert.equal(q[1].item, "Luz"); assert.equal(q[1].cols.pagado, 13); assert.equal(q[0].filas.length, 2);
  assert.equal(q[1].filas[0].saldo, 900);
});

test("compromisos: solo lo que tiene saldo, con el día de pago del resumen", () => {
  const l = L.compromisosDetalle({ id: "ARCH", rubro: "Alquileres", hojas: [resumen, hojaAlquiler(), lista] }, "2026-11-10");
  assert.deepEqual(l.map((x) => [x.mesTxt, x.saldo, x.vence, x.estado, x.atrasado]), [["Octubre", 600, "2026-10-25", "pendiente", true], ["Noviembre", 1000, "2026-11-25", "pendiente", false], ["Diciembre", 1000, "2026-12-25", "aproximado", false]]);
  assert.equal(l[0].cuenta, "Dueña Inventada"); assert.equal(l[0].hoja, "Norte"); assert.equal(l[0].hojaId, 7); assert.equal(l[0].sinDia, false);
  assert.notEqual(l[0].id, l[1].id);
});

test("compromisos: una fecha de corte en el resumen pasa el vencimiento al mes siguiente", () => {
  const cab = [null, "N°", "Item ", "Mes ", "Importe ", "Imp. Pagado", "Estado ", "Fecha Pago"];
  const h = { titulo: "Norte", valores: [[], [null, "SERVICIOS GESTION 2026"], [], cab, [null, 1, "Luz", "Noviembre", 900, null, "Pendiente ", null], [null, 2, "Luz", "Diciembre", 900, null, "Pendiente ", null]] }; h.formulas = h.valores;
  const r = { titulo: "Hoja1", valores: [[], [S("2026-12-11"), "Norte", "CRE 123"]], formulas: [[], ["=Norte!C18", "Norte", "CRE 123", "=Norte!E5-Norte!F5"]] };
  const l = L.compromisosDetalle({ id: "A", rubro: "Servicios Basicos", hojas: [r, h] }, "2026-12-01");
  assert.deepEqual(l.map((x) => x.vence), ["2026-12-11", "2027-01-11"]); assert.equal(l[0].concepto, "Norte · Luz");
});

test("planPago: pago total", () => {
  const q = Object.assign({ cols: L.cuadros(hojaAlquiler().valores, hojaAlquiler().formulas)[0].cols }, L.cuadros(hojaAlquiler().valores, hojaAlquiler().formulas)[0].filas[10]);
  const p = L.planPago(q, { debe: 1000, pagado: 0, mesTxt: "Noviembre" }, { monto: 1000, fecha: "2026-11-24" }, L.textosEstado([lista]));
  assert.equal(p.ok, true); assert.equal(p.estado, "pagado"); assert.equal(p.queda, 0);
  assert.deepEqual(p.celdas.map((c) => [L.a1(c.col, c.fila), c.que, c.valor != null ? c.valor : c.serie != null ? L.serieAFecha(c.serie) : c.negro]), [["G15", "pagado", 1000], ["I15", "fecha", "2026-11-24"], ["H15", "estado", "Pagado "], ["E15", "color", true]]);
});

test("planPago: pago parcial sobre otro parcial: suma a la vista, segunda fecha, sigue pendiente", () => {
  const c = L.cuadros(hojaAlquiler().valores, hojaAlquiler().formulas)[0], q = Object.assign({ cols: c.cols }, c.filas[9]);
  const p = L.planPago(q, { debe: 1000, pagado: 400, mesTxt: "Octubre" }, { monto: 250, fecha: "2026-11-02" }, L.textosEstado([lista]));
  assert.equal(p.ok, true); assert.equal(p.estado, "pendiente"); assert.equal(p.queda, 350);
  assert.deepEqual(p.celdas.map((x) => [L.a1(x.col, x.fila), x.formula || x.serie]), [["G14", "=300+100+250"], ["J14", L.fechaASerie("2026-11-02")]]);
  /* el que completa: pasa a Pagado y negro */
  const fin = L.planPago(q, { debe: 1000, pagado: 400, mesTxt: "Octubre" }, { monto: 600, fecha: "2026-11-02" }, L.textosEstado([lista]));
  assert.deepEqual(fin.celdas.map((x) => x.que), ["pagado", "fecha", "estado", "color"]);
});

test("planPago: no escribe si la planilla cambió, si ya está pagado o si el pago supera lo que se debe", () => {
  const c = L.cuadros(hojaAlquiler().valores, hojaAlquiler().formulas)[0], t = L.textosEstado([lista]);
  const nov = Object.assign({ cols: c.cols }, c.filas[10]);
  assert.equal(L.planPago(nov, { debe: 900, pagado: 0, mesTxt: "Noviembre" }, { monto: 900, fecha: "2026-11-24" }, t).cambio, true);
  assert.equal(L.planPago(nov, { debe: 1000, pagado: 0, mesTxt: "Octubre" }, { monto: 900, fecha: "2026-11-24" }, t).cambio, true);
  assert.equal(L.planPago(Object.assign({ cols: c.cols }, c.filas[0]), { debe: 1000, pagado: 1000, mesTxt: "Enero" }, { monto: 10, fecha: "2026-11-24" }, t).ok, false);
  assert.match(L.planPago(nov, { debe: 1000, pagado: 0, mesTxt: "Noviembre" }, { monto: 1200, fecha: "2026-11-24" }, t).error, /supera/);
  assert.equal(L.planPago(nov, { debe: 1000, pagado: 0, mesTxt: "Noviembre" }, { monto: 0, fecha: "2026-11-24" }, t).ok, false);
  assert.equal(L.planPago(nov, { debe: 1000, pagado: 0, mesTxt: "Noviembre" }, { monto: 10, fecha: "ayer" }, t).ok, false);
});

test("planPago: importe real distinto: lo corrige si es un número, nunca si es fórmula", () => {
  const cab = [null, "N°", "Item ", "Mes ", "Importe ", "Imp. Pagado", "Estado ", "Fecha Pago"];
  const V = [[], [null, "SERVICIOS GESTION 2026"], [], cab, [null, 1, "Luz", "Diciembre", 900, null, "Aproximado", null]];
  const c = L.cuadros(V, V)[0], q = Object.assign({ cols: c.cols }, c.filas[0]), t = { pagado: "Pagado ", pendiente: "Pendiente " };
  const p = L.planPago(q, { debe: 900, pagado: 0, mesTxt: "Diciembre" }, { monto: 870, fecha: "2026-12-20", importeReal: 870 }, t);
  assert.deepEqual(p.celdas.map((x) => [L.a1(x.col, x.fila), x.que]), [["E5", "importe"], ["F5", "pagado"], ["H5", "fecha"], ["G5", "estado"], ["E5", "color"]]); assert.equal(p.estado, "pagado");
  const F = V.map((f) => f.slice()); F[4] = F[4].slice(); F[4][4] = "=300*3";
  const c2 = L.cuadros(V, F)[0];
  assert.match(L.planPago(Object.assign({ cols: c2.cols }, c2.filas[0]), { debe: 900, pagado: 0, mesTxt: "Diciembre" }, { monto: 870, fecha: "2026-12-20", importeReal: 870 }, t).error, /fórmula/);
});

test("préstamos: cuotas por mes con su día de pago y los atrasos", () => {
  const g = [["Cuadro de pagos"], ["N°", "Grupo", "Acreedor / Detalle", "Moneda", "Saldo capital", "Tasa anual", "Frecuencia", "Día de pago", "ATRASOS", "Dec-26", "Jan-27", "TOTAL"],
    ["1", "CROWDFUNDING", "Persona Uno", "USD", "10,000.00", "20.0%", "Trimestral", "22", "500.00", "", "500.00", "1,000.00"], ["2", "BANCOS", "Banco Dos", "Bs", "50,000.00", "", "Mensual", "", "", "2,000.00", "2,000.00", "4,000.00"], ["", "", "TOTAL Bs", "Bs", "50,000.00"]];
  const l = L.compromisosPrestamos(g, "2026-12-08", "CR");
  assert.deepEqual(l.map((x) => [x.concepto, x.saldo, x.moneda, x.vence, x.atrasado, !!x.deAtrasos]), [["Persona Uno", 500, "USD", "2026-12-08", true, true], ["Persona Uno", 500, "USD", "2027-01-22", false, false], ["Banco Dos", 2000, "local", "2026-12-31", false, false], ["Banco Dos", 2000, "local", "2027-01-31", false, false]]);
  assert.equal(l[2].sinDia, true); assert.equal(l[0].soloLectura, true);
});

test("aviso: lunes la semana; otros días solo si hay algo hoy; lo aproximado no se avisa", () => {
  const l = [{ concepto: "Norte", saldo: 1000, moneda: "local", vence: "2026-12-09", estado: "pendiente", atrasado: false }, { concepto: "Sur", saldo: 500, moneda: "USD", vence: "2026-12-11", estado: "pendiente", atrasado: false },
    { concepto: "Luz", saldo: 300, moneda: "local", vence: "2026-12-09", estado: "aproximado", atrasado: false }, { concepto: "Viejo", saldo: 700, moneda: "local", vence: "2026-11-25", estado: "pendiente", atrasado: true }];
  const lun = L.textoAviso(L.resumenAviso(l, "2026-12-07"), "2026-12-07", "Bs");
  assert.equal(lun.titulo, "Pagos de la semana"); assert.match(lun.cuerpo, /Esta semana: 2 · Bs 1\.000 \+ USD 500/); assert.match(lun.cuerpo, /Atrasados: 1 · Bs 700/);
  const mie = L.textoAviso(L.resumenAviso(l, "2026-12-09"), "2026-12-09", "Bs");
  assert.equal(mie.titulo, "Pagos de hoy"); assert.match(mie.cuerpo, /Hoy: 1 pago · Bs 1\.000 \(Norte\)/);
  assert.equal(L.textoAviso(L.resumenAviso(l, "2026-12-10"), "2026-12-10", "Bs"), null);
});

test("fechas y celdas", () => {
  assert.equal(L.serieAFecha(L.fechaASerie("2026-12-08")), "2026-12-08"); assert.equal(L.fechaASerie("2026-01-01"), 46023);
  assert.equal(L.a1(0, 0), "A1"); assert.equal(L.a1(27, 9), "AB10"); assert.equal(L.colDeLetra("AB"), 27);
  assert.equal(L.fechaDe(2026, 2, 31), "2026-02-28"); assert.equal(L.fechaDe(2026, 13, 11), "2027-01-11");
});

/* ---------- Planilla de sueldos: varios enlaces arriba y cuadros con columna «Saldo» ---------- */
test("sueldos: la fuente es el archivo del IMPORTRANGE y los enlaces por área son anexos", () => {
    const u = (id) => "https://docs.google.com/spreadsheets/d/" + id + "/edit?gid=0";
    const A = "A".repeat(30), B = "B".repeat(30), C = "C".repeat(30), D = "D".repeat(30), PE = "P".repeat(30);
    const cab = [[], ["Link de Detalle ", "", u(A)], ["Link Oficina", "", u(B)], ["Link Entrenadores", "", u(C)], [], [],
        ['=IMPORTRANGE("' + u(D) + '#gid=0";"Hoja1!A3:P8")']];
    const r = L.archivosDeTab(cab, PE);
    assert.strictEqual(r.principal, D);
    assert.deepStrictEqual(r.anexos, [{ nombre: "Oficina", id: B }, { nombre: "Entrenadores", id: C }]);
    /* pestaña común: un solo enlace y su IMPORTRANGE al mismo archivo */
    const s = L.archivosDeTab([[], ["Link de Detalle", "", u(A)], [], ['=IMPORTRANGE("' + u(A) + '";"Hoja1!A3:P15")']], PE);
    assert.strictEqual(s.principal, A); assert.deepStrictEqual(s.anexos, []);
    assert.strictEqual(L.archivosDeTab([["Fecha", "Servicio"]], PE).principal, null);
});
test("sueldos: cuadro con «Saldo» y resumen que apunta al saldo toma el día de pago", () => {
    const cabecera = ["", "Nº", "Mes", "Importe", "Importe Pagado", "Saldo", "Estado", "Fecha Pago 1", "Fecha Pago 2"];
    const v = [[], ["", "Planilla de Sueldo Area Uno Gestion 2026"], [], cabecera,
        ["", 1, "Octubre", 1000, 1000, 0, "Pagado "], ["", 2, "Noviembre", 1000, 400, 600, "Pendiente "], ["", 3, "Diciembre", 1200, "", 1200, "Aproximado"]];
    const f = v.map((x, i) => (i > 3 ? x.map((y, k) => (k === 5 ? "=D" + (i + 1) + "-E" + (i + 1) : y)) : x));
    const resumen = { titulo: "Hoja1", valores: [[], [], [25, "Planilla de Sueldo", "Area Uno", 0, 600, 1200]], formulas: [[], [], [25, "Planilla de Sueldo", "Area Uno", "='Area Uno'!F5", "='Area Uno'!F6", "='Area Uno'!F7"]] };
    const l = L.compromisosDetalle({ id: "x".repeat(30), rubro: "Planilla Sueldo", hojas: [resumen, { titulo: "Area Uno", valores: v, formulas: f }] }, "2026-12-08");
    assert.deepStrictEqual(l.map((x) => [x.mesTxt, x.saldo, x.vence, x.atrasado, x.sinDia]), [["Noviembre", 600, "2026-11-25", true, false], ["Diciembre", 1200, "2026-12-25", false, false]]);
    assert.strictEqual(l[0].cols.pagado, 4); assert.deepStrictEqual(l[0].cols.fechas, [7, 8]);
});
