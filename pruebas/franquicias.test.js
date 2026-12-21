const test = require("node:test"); const assert = require("node:assert");
const F = require("../dashboard/franquicias-logica.js");
test("valores por defecto: regalías 1.000, marketing 200, paquete administrativo 550 por mes", () => {
  const c = F.calcular();
  assert.equal(c.regalia, 1000); assert.equal(c.marketing, 200); assert.equal(c.backoffice, 550); assert.equal(c.totalMes, 1750);
  assert.equal(c.totalAnio, 21000); assert.equal(c.primerAnio, 46000);
});
test("paquete administrativo apagado y valores cambiados", () => {
  const c = F.calcular({ cuota: "30000", regalia: 8, marketing: "1,5", backoffice: 5.5, backoffice_on: false, ingresos: 20000 });
  assert.equal(c.regalia, 1600); assert.equal(c.marketing, 300); assert.equal(c.backoffice, 0); assert.equal(c.totalMes, 1900); assert.equal(c.primerAnio, 30000 + 22800);
  assert.equal(F.calcular({ regalia: "abc" }).regalia, 1000);   // lo que no es número va por defecto
});
test("liquidación de un mes con el modelo guardado", () => {
  const l = F.liquidacion(100000, true, { regalia: 10, backoffice: 5.5, marketing: 2 });
  assert.equal(l.regalia, 10000); assert.equal(l.backoffice, 5500); assert.equal(l.marketing, 2000); assert.equal(l.total, 17500); assert.equal(l.queda, 82500);
  assert.equal(F.liquidacion(100000, false).total, 12000);
});
test("formato USD 10.000", () => {
  assert.equal(F.usd(10000), "USD 10.000"); assert.equal(F.usd(1750), "USD 1.750"); assert.equal(F.usd(25000), "USD 25.000");
  assert.equal(F.usd(550), "USD 550"); assert.equal(F.usd(1234567.5), "USD 1.234.567,50"); assert.equal(F.usd(null), "—");
});
test("franquiciado: utilidad, payback, retorno y punto de equilibrio", () => {
  const f = F.franquiciado({ crec_fq: 0 });   // 10.000 de ingresos, paga 1.750, costos 5.000 → le quedan 3.250 (sin crecimiento)
  assert.equal(f.utilidadMes, 3250); assert.equal(f.margen, 32.5); assert.equal(f.inversionTotal, 85000);
  assert.equal(f.paybackMeses, Math.ceil(85000 / 3250)); assert.equal(f.roiAnual, Math.round(39000 / 85000 * 10000) / 100);
  assert.equal(f.equilibrio, Math.ceil(5000 / 0.825)); assert.equal(f.anios[0].acumulado, -85000 + 39000); assert.equal(f.anios.length, 10);
  const sin = F.franquiciado({ backoffice_on: false, crec_fq: 0 });   // sin paquete: paga 1.200 pero su administración propia 1.000
  assert.equal(sin.utilidadMes, 10000 - 1200 - 5000 - 1000);
  assert.equal(F.franquiciado({ costos: 20000 }).paybackMeses, null);
  const n = f.ingresosPara(24); assert.ok(F.franquiciado({ ingresos: n, crec_fq: 0 }).paybackMeses <= 24);
  /* con crecimiento de sus ingresos (5 % por defecto) recupera antes y el año 2 deja más que el 1 */
  const g = F.franquiciado(); assert.equal(g.crec, 5); assert.ok(g.paybackMeses <= f.paybackMeses); assert.ok(g.anios[1].utilidad > g.anios[0].utilidad);
  assert.equal(g.anios[1].ingresos, 126000);
});
test("lo que nos paga una sede, 10 años con su tasa de crecimiento", () => {
  const c = F.calcular({ crec_cc: 10 });
  assert.equal(c.anios.length, 10); assert.equal(c.anios[0].total, 25000 + 21000); assert.equal(c.anios[1].total, 23100); assert.equal(c.anios[1].cuota, 0);
  assert.equal(c.total10, c.anios[9].acumulado);
});

test("inmueble: lo compramos nosotros y cobramos el alquiler que fijamos; banco, flujo, contrato y 10 años", () => {
  assert.deepStrictEqual(F.renta(10000, 1500, 12), { base: 1500, porcentual: 1200, renta: 1500, aplica: "base" });
  assert.equal(F.renta(20000, 1500, 12).renta, 2400); assert.equal(F.renta(20000, 1500, 12).aplica, "porcentual");
  assert.equal(F.cuotaPrestamo(120000, 0, 10), 1000); assert.equal(F.cuotaPrestamo(100000, 12, 1), 8884.88);
  assert.equal(F.saldoPrestamo(120000, 0, 10, 60), 60000); assert.equal(F.saldoPrestamo(100000, 12, 1, 12), 0);
  const i = F.inmueble({ inm_precio: 100000, inm_obra: 20000, inm_financiado: 50, inm_tasa: 0, inm_plazo: 10, inm_gastos: 1, inm_renta_base: 10, inm_renta_pct: 12, ingresos: 10000, inm_alquiler: 800, inm_cobro: 1200, crec_inm: 0, inm_contrato: 20, inm_plusvalia: 0 });
  assert.equal(i.inversion, 120000); assert.equal(i.propio, 60000); assert.equal(i.rentaBase, 1000); assert.equal(i.renta, 1200); assert.equal(i.rentaSugerida, 1200);
  assert.equal(i.anios.length, 10); assert.equal(i.anios[0].flujo, 600 * 12); assert.equal(i.anios[0].acumulado, -60000 + 7200); assert.equal(i.anios[9].deuda, 0);
  const sube = F.inmueble({ inm_cobro: 1000, crec_inm: 10 }); assert.equal(sube.anios[1].renta, 13200);
  assert.equal(i.cuotaBanco, 500); assert.equal(i.gastos, 100); assert.equal(i.flujoMes, 600); assert.equal(i.cobertura, 2.4); assert.equal(i.rendimiento, 11);
  assert.equal(i.retornoPropio, 12); assert.equal(i.ocupacion, 12); assert.equal(i.ingresosQuiebre, 8333.33);
  assert.equal(i.contrato.saldoDeuda, 0); assert.equal(i.contrato.ganancia, 1200 * 240 - 500 * 120 - 100 * 240 - 60000 + 120000);
  assert.equal(i.franquiciado.diferencia, 400); assert.equal(i.franquiciado.utilidadMes, i.franquiciado.utilidadAntes - 400);
  const l = F.liquidacion(20000, false, null, { base: 1500, pct: 12 }); assert.equal(l.renta, 2400); assert.equal(l.total, 2000 + 400 + 2400);
  assert.equal(F.liquidacion(20000, false).renta, 0);
});

const PLANILLA_PRESTAMOS = [
  ["Cuadro de pagos de obligaciones"], [],
  ["N°", "Grupo", "Acreedor / Detalle", "Moneda", "Saldo capital", "Tasa anual", "Frecuencia", "Día de pago", "Fecha inicio", "Fecha venc. capital", "Interés / cuota por período", "Amortización", "Cuotas atrasadas (N°)", "ATRASOS", "Dec-26", "Jan-27", "feb-27", "Mar-27", "TOTAL", "Observaciones"],
  ["CROWDFUNDING – INTERÉS FIJO"],
  ["1", "CROWDFUNDING", "Persona Uno", "USD", "100,000.00", "20.0%", "Trimestral", "22", "", "", "5,000.00", "", "1", "5,000.00", "-", "5,000.00", "-", "-", "10,000.00", ""],
  ["2", "CROWDFUNDING", "Persona Dos", "Bs", "20,000.00", "24.0%", "Mensual", "15", "", "", "400.00", "", "0", "-", "400.00", "400.00", "400.00", "20,400.00", "21,600.00", ""],
  ["3", "GARANTÍAS", "Sin deuda", "Bs", "", "", "", "", "", "", "", "", "", "-", "-", "-", "-", "-", "-", ""],
  ["", "", "TOTAL Bs", "Bs", "20,000.00"], ["", "", "TOTAL USD", "USD", "100,000.00"], ["", "", "", "", "1,190,000.00"],
  ["", "", "RESUMEN POR GRUPO"], ["", "", "CROWDFUNDING", "Bs", "20,000.00"]
];
test("préstamos: lee la planilla (una fila por préstamo, un mes por columna) y el tipo de cambio que usa", () => {
  assert.equal(F.mesDe("Nov-26"), "2026-11"); assert.equal(F.mesDe("ene-27"), "2027-01"); assert.equal(F.mesDe("Enero   (2027)"), "2027-01"); assert.equal(F.mesDe("TOTAL"), null);
  assert.equal(F.nLibre("1,258.97"), 1258.97); assert.equal(F.nLibre("3.150,00"), 3150); assert.equal(F.nLibre("-"), null);
  const r = F.prestamos(PLANILLA_PRESTAMOS);
  assert.equal(r.lista.length, 2); assert.equal(r.tc, 11.7);
  assert.deepEqual(r.lista[0].cuotas, { "2027-01": 5000 }); assert.equal(r.lista[0].moneda, "USD"); assert.equal(r.lista[0].atrasos, 5000); assert.equal(r.lista[0].tasa, 20);
  assert.deepEqual(r.lista[1].cuotas, { "2026-12": 400, "2027-01": 400, "2027-02": 400, "2027-03": 20400 }); assert.equal(r.lista[1].moneda, "LOCAL");
  assert.deepEqual(F.prestamos([["Concepto", "Monto"], ["x", "1"]]), { lista: [], tc: null });
});
test("escenario de vender una sede: pierde su ingreso y sus costos, cobra regalía y fee, y paga préstamos con la venta", () => {
  const L = F.prestamos(PLANILLA_PRESTAMOS).lista;
  const base = { inicio: "2027-01", n: 3, tc: 10, empresa: { ingresos: 100000, costos: 70000 }, sede: { ingresos: 20000, costos: 12000 }, franquicia: { ingresos: 20000, regalia: 10, fee: 5.5, conFee: true }, entra: 300000, prestamos: L };
  const a = F.escenario(base);
  assert.deepEqual(a.meses, ["2027-01", "2027-02", "2027-03"]);
  /* hoy: enero paga 5.000 USD × 10 + 400 */
  assert.equal(a.filas[0].hoy.prestamos, 50400); assert.equal(a.filas[0].hoy.resultado, -20400); assert.equal(a.filas[2].hoy.prestamos, 20400);
  /* con venta y sin pagar nada: 80.000 + 2.000 + 1.100 − 58.000 − cuotas */
  assert.equal(a.regaliaMes, 2000); assert.equal(a.feeMes, 1100); assert.equal(a.filas[1].venta.resultado, 24700); assert.equal(a.filas[1].diferencia, -4900);
  assert.equal(a.sedeDejaba, 8000); assert.equal(a.franquiciaDeja, 3100); assert.equal(a.sobra, 300000); assert.equal(a.deudaAntes, 1070000);
  /* pagando el préstamo en dólares: salen 105.000 USD × 10 de la venta y su cuota deja de salir */
  const b = F.escenario(Object.assign({}, base, { pagar: { [L[0].id]: true }, franquicia: { ingresos: 20000, regalia: 10, fee: 5.5, conFee: false } }));
  assert.equal(b.pagoPrestamos, 1050000); assert.equal(b.sobra, -750000); assert.equal(b.deudaDespues, 20000); assert.equal(b.feeMes, 0);
  assert.equal(b.filas[0].venta.prestamos, 400); assert.equal(b.cuotasQueSeVan, 50000); assert.equal(b.prestamos[0].paga, true);
  assert.equal(b.cajaFinal, Math.round((-750000 + (82000 - 58000) * 3 - 400 - 400 - 20400) * 100) / 100);
});

test("franquiciado que compra la sede: margen, payback, ROI, TIR y VAN", () => {
  const r = F.franquiciadoSede({ inversion: 120000, ingresos: 60000, regalia: 10, fee: 5, conFee: true, marketing: 2, costos: 39800, descuento: 12, anios: 5, inicio: "2027-01" });
  /* 60.000 − 6.000 − 3.000 − 1.200 − 39.800 = 10.000 por mes */
  assert.equal(r.utilidadMes, 10000); assert.equal(r.pagaCalistenia, 10200); assert.equal(r.margen, 16.67); assert.equal(r.paybackMeses, 12); assert.equal(r.roiAnual, 100);
  assert.equal(r.meses.length, 12); assert.equal(r.meses[11].acumulado, 0); assert.equal(r.porAnio[4].acumulado, 480000);
  /* la TIR hace cero el VAN: se comprueba recalculando con esa tasa */
  const conTir = F.franquiciadoSede({ inversion: 120000, ingresos: 60000, regalia: 10, fee: 5, conFee: true, marketing: 2, costos: 39800, descuento: r.tir, anios: 5 });
  assert.ok(Math.abs(conTir.van) < 300, "VAN con la TIR ≈ 0: " + conTir.van); assert.ok(r.tir > 150 && r.tir < 200, "TIR " + r.tir); assert.ok(r.van > 0);
  /* VAN a mano con descuento 0: 60 meses × 10.000 − 120.000 */
  assert.equal(F.franquiciadoSede({ inversion: 120000, ingresos: 60000, regalia: 10, fee: 5, conFee: true, marketing: 2, costos: 39800, descuento: 0, anios: 5 }).van, 480000);
  /* pierde plata: sin payback ni TIR, VAN negativo */
  const m = F.franquiciadoSede({ inversion: 120000, ingresos: 10000, regalia: 10, fee: 5, conFee: false, marketing: 2, costos: 20000, descuento: 12, anios: 5 });
  assert.equal(m.fee, 0); assert.equal(m.paybackMeses, null); assert.equal(m.tir, null); assert.ok(m.van < -120000);
  /* gana, pero no recupera en el plazo: TIR negativa */
  assert.ok(F.franquiciadoSede({ inversion: 120000, ingresos: 10000, regalia: 0, fee: 0, marketing: 0, costos: 9000, descuento: 12, anios: 5 }).tir < 0);
});
test("proyección a 5 años: una sede sin local, medio año el primero y año entero después", () => {
  const Z = { proy_a6: 0, proy_a7: 0, proy_a8: 0, proy_a9: 0, proy_a10: 0 };
  const p = F.proyeccion({ ...Z, proy_a1: 1, proy_a2: 0, proy_a3: 0, proy_a4: 0, proy_a5: 0, proy_inm: 0, proy_crec: 0, proy_costo: 0 }, 5);
  assert.equal(p.anios.length, 5); assert.equal(F.proyeccion({}).anios.length, 10); assert.equal(p.anios[0].ventas, 60000); assert.equal(p.anios[0].ingresos, 25000 + 1750 * 6);
  assert.equal(p.anios[1].ingresos, 21000); assert.equal(p.anios[1].cuotas, 0); assert.equal(p.total.capital, 0); assert.equal(p.patrimonio, 0);
  assert.equal(p.acumulado, 25000 + 1750 * 54); assert.equal(p.cajaNecesaria, 0);
});
test("proyección: con local nuestro cobra renta, paga banco y pone el capital el año que compra", () => {
  const p = F.proyeccion({ proy_a1: 1, proy_a2: 0, proy_a3: 0, proy_a4: 0, proy_a5: 0, proy_inm: 100, proy_crec: 0, crec_inm: 0, proy_costo: 0 }, 5), i = F.inmueble({});
  assert.equal(p.anios[0].capital, 51000); assert.equal(p.anios[1].capital, 0);
  assert.equal(p.anios[1].renta, Math.round(i.renta * 12 * 100) / 100); assert.equal(p.anios[1].banco, Math.round(i.cuotaBanco * 12 * 100) / 100);
  assert.equal(p.anios[4].deuda, F.saldoPrestamo(119000, 9, 15, 54)); assert.ok(p.cajaNecesaria > 0); assert.ok(p.patrimonio > 51000);
});
test("proyección: crecimiento, costo por sede, sedes de hoy y reparto de locales", () => {
  const p = F.proyeccion({ proy_hoy: 2, proy_a1: 0, proy_a2: 0, proy_a3: 0, proy_a4: 0, proy_a5: 0, proy_crec: 10, proy_costo: 500 }, 5);
  assert.equal(p.anios[0].ventas, 240000); assert.equal(p.anios[1].ingresosSede, 11000); assert.equal(p.anios[0].costo, 12000); assert.equal(p.anios[0].cuotas, 0);
  const q = F.proyeccion({}, 5);   // 1,2,3,4,5 aperturas con 50 % de locales
  assert.equal(q.sedes, 15); assert.equal(q.conLocal, 8); assert.deepEqual(q.anios.map(x => x.compras), [1, 1, 1, 2, 3]);
  assert.equal(Math.round(q.total.ingresos - q.total.banco - q.total.gastos - q.total.costo), Math.round(q.total.resultado));
});

test("franquiciado: si el inmueble lo compramos nosotros, el alquiler que le cobramos reemplaza el que paga hoy", () => {
  const base = { ingresos: 10000, costos: 5000, inm_alquiler: 800, inm_cobro: 1200, backoffice_on: true, software: 0 };
  const sin = F.franquiciado({ ...base, inm_compra: false });
  assert.equal(sin.gastos, 5000); assert.equal(sin.conLocal, false); assert.equal(sin.rentaLocal, 0);
  const con = F.franquiciado({ ...base, inm_compra: true });
  assert.equal(con.rentaLocal, 1200); assert.equal(con.alquilerReemplazado, 800);
  assert.equal(con.gastos, 5400); assert.equal(con.utilidadMes, sin.utilidadMes - 400);
});
