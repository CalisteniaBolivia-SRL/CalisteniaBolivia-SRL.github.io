const test = require("node:test"); const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path");
const L = require("../agente-hybrid/hx-agente-logica.js");
const { _armar } = require("../functions/hx-ingesta.js");
function fila(n, fecha, monto, saldo) { const r = new Array(23).fill(""); r[9] = String(n); r[11] = fecha + " 10:00"; r[13] = String(monto); r[15] = String(saldo); return r.join(","); }
test("lee ventas y egresos, calcula mes, día y saldo sin nombres", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "hx-"));
  const cab = (t, rg) => { const r = new Array(23).fill(""); r[0] = t; r[1] = rg; return r.join(","); };
  fs.writeFileSync(path.join(d, "xperto_ventas_hybrid_202612.csv"), [cab("REGISTRO GENERAL DE VENTAS", "DEL: 01/12/2026 AL: 10/12/2026"), fila(1, "09/12/2026", 100, 20), fila(1, "09/12/2026", 100, 20), fila(2, "10/12/2026", 50.5, 0)].join("\n"));
  const e = new Array(12).fill(""); e[0] = "DETALLE DE TRANSACCIONES"; e[2] = "DEL: 01/12/2026 AL: 10/12/2026";
  const g = new Array(12).fill(""); g[4] = "HYBRID"; g[5] = "EGRESO"; g[6] = "7"; g[7] = "10/12/2026"; g[10] = "30";
  fs.writeFileSync(path.join(d, "xperto_egresos_202612.csv"), e.join(",") + "\n" + g.join(","));
  const r = L.resumir(L.cargar(d), "2026-12-11", 62);
  assert.equal(r.meses.length, 1); assert.equal(r.meses[0].ingresos, 150.5); assert.equal(r.meses[0].egresos, 30);
  assert.equal(r.saldos.Hybrid, 20); assert.equal(r.dias.length, 2); assert.equal(r.datos_hasta, "2026-12-10");
  assert.ok(!JSON.stringify(r).includes("CLIENTE"));
});
test("la función valida y arma los ids iguales a los de la página", () => {
  const o = _armar({ meses: [{ mes: "2026-12", sucursal: "Xtreme Paraguá", ingresos: 10, egresos: 1 }], dias: [{ fecha: "2026-12-10", sucursal: "Hybrid", ingresos: 5, ventas: 2 }], saldos: { Hybrid: 3 } });
  assert.equal(o.errores.length, 0); assert.equal(o.mensual[0].id, "2026-12_xtreme_paragua"); assert.equal(o.mensual[0].data.empresa, "xtreme");
  assert.equal(o.diario[0].data.ventas, 2); assert.equal(o.saldos.Hybrid, 3);
  assert.equal(_armar({ meses: [{ mes: "x", sucursal: "a", ingresos: 1 }] }).errores.length, 1);
});
