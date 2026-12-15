const test = require("node:test"); const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path");
const H = require("../dashboard/hy-datos.js");
const A = require("../agente-hybrid/hx-agente-logica.js");
const { _armarDetalle } = require("../functions/hx-ingesta.js");

/* Fila del «Registro general de ventas» con las columnas fijas del agente (9 número, 11 fecha, 13 monto, 15 saldo). */
function fila(n, fecha, monto, saldo, cliente, ci, paquete) { const r = new Array(18).fill(""); r[2] = cliente; r[3] = ci; r[5] = paquete; r[7] = "ANA"; r[9] = String(n); r[11] = fecha + " 10:00"; r[13] = String(monto); r[15] = String(saldo); return r; }
const CAB = (() => { const r = new Array(18).fill(""); r[2] = "CLIENTE"; r[3] = "C.I."; r[5] = "PRODUCTO"; r[7] = "VENDEDOR"; r[9] = "NRO"; r[11] = "FECHA"; r[13] = "TOTAL"; r[15] = "SALDO"; return r; })();

test("el agente arma el detalle por tipo, sucursal y mes, con la cabecera", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "hy-"));
  const tit = (() => { const r = new Array(18).fill(""); r[0] = "REGISTRO GENERAL DE VENTAS"; r[1] = "DEL: 01/11/2026 AL: 10/12/2026"; return r; })();
  const csv = [tit, CAB, fila(1, "28/11/2026", 300, 0, "JUAN PEREZ", "111", "MENSUAL"), fila(2, "09/12/2026", 800, 100, "ANA LOPEZ", "222", "TRIMESTRAL")].map((r) => r.join(",")).join("\n");
  fs.writeFileSync(path.join(d, "xperto_ventas_hybrid_central.csv"), csv);
  const g = A.detalle(d);
  assert.equal(g.length, 2);
  const dic = g.find((x) => x.mes === "2026-12");
  assert.equal(dic.sucursal, "Hybrid Central"); assert.equal(dic.tipo, "ventas"); assert.equal(dic.cabecera[2], "CLIENTE"); assert.equal(dic.filas[0][2], "ANA LOPEZ");
});

test("la función valida el detalle y arma un id por parte", () => {
  const x = _armarDetalle({ tipo: "ventas", sucursal: "Xtreme Paraguá", mes: "2026-12", parte: 0, partes: 1, cabecera: CAB, filas: [fila(1, "09/12/2026", 10, 0, "A", "1", "MENSUAL")] });
  assert.equal(x.id, "ventas_xtreme_paragua_2026-12_p0"); assert.equal(x.data.empresa, "xtreme"); assert.equal(typeof x.data.filas[0], "string");
  assert.ok(_armarDetalle({ tipo: "otro", sucursal: "a", mes: "2026-12", filas: [] }).error);
  assert.ok(_armarDetalle({ tipo: "ventas", sucursal: "a", mes: "2026-12", parte: 2, partes: 1, filas: [] }).error);
});

test("columnas por cabecera y duración por nombre del paquete", () => {
  const c = H.columnas(CAB);
  assert.equal(c.cliente, 2); assert.equal(c.ci, 3); assert.equal(c.paquete, 5); assert.equal(c.cajero, 7);
  assert.equal(H.duracion("PLAN TRIMESTRAL"), 90); assert.equal(H.duracion("Anual"), 365); assert.equal(H.duracion("Mensual"), 30);
});

const docs = [{ tipo: "ventas", sucursal: "Hybrid", mes: "2026-12", cabecera: CAB, filas: [
  JSON.stringify(fila(1, "01/12/2026", 300, 0, "JUAN PEREZ", "111", "MENSUAL")),
  JSON.stringify(fila(2, "10/12/2026", 800, 0, "ANA LOPEZ", "222", "TRIMESTRAL")),
  JSON.stringify(fila(3, "01/11/2026", 300, 0, "LUIS ROCA", "333", "MENSUAL"))] }];

test("ventas y clientes con el mismo formato que Calistenia", () => {
  const v = H.ventasDe(docs);
  assert.equal(v.length, 3); assert.equal(v[2].fin, "2027-03-10");
  const estado = { ventas: v, todas: H.conResumen(v, [], []) }, T = H.herramientas(estado, () => "2026-12-25");
  const r = T.reporte_ventas({ desde: "2026-12-01", hasta: "2026-12-31", agrupar_por: "paquete" });
  assert.equal(r.totales.total, 1100); assert.equal(r.filas[0].grupo, "TRIMESTRAL"); assert.equal(r.moneda, "Bs");
  assert.equal(T.listar_clientes_activos().total, 2);                         // Juan (vence 31/12) y Ana; Luis ya venció
  assert.equal(T.clientes_por_vencer({ dias: 7 }).filas[0].cliente, "JUAN PEREZ");
  assert.equal(T.clientes_vencidos({ dias: 60 }).filas[0].cliente, "LUIS ROCA");
  assert.equal(T.listar_ventas({ desde: "2026-12-01" }).total, 2);
  assert.equal(T.listar_paquetes().filas.find((p) => p.descripcion === "MENSUAL").precio, 300);
  assert.equal(T.listar_sucursales().result.length, 3);
});

test("los meses sin detalle salen de los totales de hx_diario y hx_mensual", () => {
  const v = H.ventasDe(docs);
  const todas = H.conResumen(v, [{ fecha: "2026-10-05", sucursal: "Hybrid", ingresos: 500, ventas: 2 }, { fecha: "2026-12-01", sucursal: "Hybrid", ingresos: 999, ventas: 9 }],
    [{ mes: "2026-09", sucursal: "Hybrid", ingresos: 7000 }, { mes: "2026-10", sucursal: "Hybrid", ingresos: 500 }]);
  const T = H.herramientas({ ventas: v, todas }, () => "2026-12-25");
  const m = T.reporte_ventas({ desde: "2026-09-01", hasta: "2026-12-31", agrupar_por: "mes" });
  assert.deepEqual(m.filas.map((x) => [x.grupo, x.total]), [["2026-09", 7000], ["2026-10", 500], ["2026-11", 300], ["2026-12", 1100]]);
  const d = T.reporte_ventas({ desde: "2026-09-01", hasta: "2026-12-31", agrupar_por: "dia" });
  assert.ok(!d.filas.some((x) => x.grupo.startsWith("2026-09")));            // un mes sin días no se reparte
  assert.equal(d.filas.find((x) => x.grupo === "2026-10-05").ventas, 2);
});
