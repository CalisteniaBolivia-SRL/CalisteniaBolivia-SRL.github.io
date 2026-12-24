const test = require("node:test"); const assert = require("node:assert");
const S = require("../dashboard/sedes-logica.js");
test("mezcla de planes con los nombres reales del sistema", () => {
  assert.equal(S.tipoPaquete("PLAN MENSUAL", 21000), "regular");
  assert.equal(S.tipoPaquete("Paquete Fidelidad", 1791), "regular");
  assert.equal(S.tipoPaquete("PROMO DE LOCURA 2 PERSONAS", 16790), "promo");
  assert.equal(S.tipoPaquete("Reactívate 199 Bs", 2587), "promo");
  assert.equal(S.tipoPaquete("PLAN AMIGOS X3", 2500), "promo");
  assert.equal(S.tipoPaquete("Convenio ", 5200), "convenio");
  assert.equal(S.tipoPaquete("BECA POR 1 MES", 0), "beca");
  const m = S.mezcla([{ grupo: "PLAN MENSUAL", ventas: 84, total: 21000 }, { grupo: "PROMO RELAMPAGO", ventas: 39, total: 8286 }, { grupo: "BECA POR 1 MES", ventas: 7, total: 0 }]);
  assert.equal(m.pctRegular, 72); assert.equal(m.n.beca, 7);
});
test("indicadores de una sede: el ticket no cuenta las becas", () => {
  const k = S.kpis({ alumnos: 425, ingresos: 81249, inscripciones: 289, ingresosAnt: 90000, visitas: 5226, clientesAsis: 586, molinete: 6723, registros: 11297, mezcla: { n: { beca: 9 }, pctRegular: 40, pctPromo: 45 } });
  assert.equal(k.ticket, Math.round(81249 / 280)); assert.equal(k.porAlumno, 191); assert.equal(k.crecimiento, -10); assert.equal(k.visitasPorAlumno, 8.9); assert.equal(k.molinete, 60);
});
test("año de apertura = primer año con ventas, y cohortes", () => {
  const ap = S.aperturas({ 2021: { cristo: 10 }, 2022: { cristo: 50, berea: 3 }, 2023: { sur: 1 } });
  assert.deepEqual(ap, { cristo: 2021, berea: 2022, sur: 2023 });
  const c = S.cohortes([{ nombre: "Cristo", k: { apertura: 2021, alumnos: 400, ingresos: 80000 } }, { nombre: "Berea", k: { apertura: 2022, alumnos: 300, ingresos: 60000 } }, { nombre: "Busch", k: { apertura: 2022, alumnos: 200, ingresos: 40000 } }]);
  assert.equal(c.length, 2); assert.equal(c[1].alumnos, 250);
});
test("alertas y punto de equilibrio", () => {
  const a = S.alertas([{ nombre: "Sur", k: { crecimiento: -23, molinete: 0, visitasPorAlumno: 7.7, pctPromo: 30 } }]);
  assert.equal(a[0].nivel, "alta"); assert.equal(a.length, 2);
  const e = S.equilibrio(393130, 600000, 27, 30);
  assert.equal(e.pct, 66); assert.equal(e.proyeccion, 436811); assert.equal(e.falta, 206870);
});
test("cancelación, margen, IP pública y convenios", () => {
  assert.equal(S.cancelacion(925, 2648), 26);
  const c = S.costoTotal({ alquiler: 15000, sueldos: 30000, servicios: 3000 }); assert.equal(c, 48000);
  const m = S.margen(81249, c, 191); assert.equal(m.margen, 33249); assert.equal(m.alumnosEquilibrio, 252);
  assert.equal(S.ipPublica("192.168.1.201"), false); assert.equal(S.ipPublica("10.83.253.250"), false); assert.equal(S.ipPublica("181.115.2.10"), true); assert.equal(S.ipPublica(""), false);
  // el convenio sale de la observación de la venta; la «empresa» es a nombre de quién va la factura (datos inventados)
  const v = S.convenios([{ empresa: "SIN REGISTRO", observacion: "empresa a", monto: 200, recarga: 4, sucursal: "Cristo" }, { empresa: "Persona X", observacion: "Empresa A ", monto: 200, recarga: 1, sucursal: "Sur" }, { empresa: "SIN FACTURA", observacion: "", monto: 200, recarga: 1, sucursal: "Sur" }]);
  assert.equal(v.ventas, 3); assert.equal(v.pctRenuevan, 33); assert.equal(v.top[0].empresa, "EMPRESA A"); assert.deepEqual(v.top[0].sedes, ["Cristo", "Sur"]);
  assert.equal(v.sinMotivo, 1); assert.equal(v.lista.length, 3);
  // la misma institución escrita de distintas formas es un solo convenio; «convenio» solo no dice cuál
  assert.equal(S.motivoConvenio({ observacion: "CONVENIO UAGRM" }), "UAGRM"); assert.equal(S.motivoConvenio({ observacion: "uagrm " }), "UAGRM");
  assert.equal(S.motivoConvenio({ observacion: "CONVENIO DOMINGO SAVIO UPDS" }), "UPDS"); assert.equal(S.motivoConvenio({ observacion: "UNIVERSITARIA UPDS " }), "UPDS");
  assert.equal(S.motivoConvenio({ observacion: "CONVIO UNIVALLE" }), "UNIVALLE"); assert.equal(S.motivoConvenio({ observacion: "convenio " }), "Sin motivo cargado");
  assert.equal(S.motivoConvenio({ observacion: "Banco Inventado " }), "BANCO INVENTADO"); assert.equal(S.motivoConvenio({ observacion: "" }), "Sin motivo cargado");
});
test("ingreso promedio de los últimos 12 meses por sede: se divide por los meses con ventas", () => {
  const meses = [{ mes: "2026-11", filas: [{ grupo: "Centro", total: 120 }, { grupo: "Nueva", total: 60 }] }, { mes: "2026-10", filas: [{ grupo: "Centro", total: 80 }, { grupo: "Nueva", total: 0 }] }];
  const p = S.promedio12(meses);
  assert.deepStrictEqual(p.centro, { suma: 200, n: 2, prom: 100 });
  assert.strictEqual(p.nueva.prom, 60);                                  // la sede nueva no queda castigada por los meses sin abrir
});
