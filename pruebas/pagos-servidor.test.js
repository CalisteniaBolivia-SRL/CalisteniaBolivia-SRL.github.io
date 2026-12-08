/* Pagos: recorrido completo del servidor contra una API de Google Sheets simulada y una base en memoria.
   Lee el punto de equilibrio → archivo de detalle → compromisos; registra un pago y comprueba qué celdas cambió. */
const test = require("node:test"), assert = require("node:assert"), http = require("node:http");
let P = null, admin = null;
try { admin = require("../functions/node_modules/firebase-admin"); } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
const sinDeps = { skip: !admin && "faltan las dependencias de functions/ (npm ci)" };
const L = require("../functions/pagos-logica.js");
const ID_PE = "PE_" + "x".repeat(30), ID_DET = "DET_" + "y".repeat(30), ID_CR = "CR_" + "z".repeat(30);

/* planillas simuladas: cada celda { v: valor, f: fórmula } */
const S = (iso) => L.fechaASerie(iso);
function detalle() {
  const norte = [[], [null, "ALQUILER SUCURSAL NORTE GESTION 2026"], [], [null, "Nº", "MES ", "Plan de pago - Cuota", "Alquiler", "Total", "Importe Pagado", "Estado", "Fecha Pago 1", "Fecha Pago 2", "Fecha Pago 3"]];
  ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"].forEach((m, i) => norte.push([null, i + 1, m, null, 1000, { v: 1000, f: "=D" + (5 + i) + "+E" + (5 + i) }, i < 10 ? 1000 : null, i < 10 ? "Pagado " : "Pendiente ", i < 10 ? S("2026-" + String(i + 1).padStart(2, "0") + "-20") : null, null, null]));
  return { Hoja1: [[], [], ["Fecha de Pago", "Alquiler Sucursales", "Clasificacion de Cuentas"], [25, "Norte", "Dueña Inventada", { v: 0, f: "=Norte!F5-Norte!G5" }]], Historial: [[]], Norte: norte, Lista: [[], [null, "Estado "], [null, "Pagado "], [null, "Pendiente "], [null, "Aproximado"]] };
}
const LIBROS = {};
function reiniciar() {
  LIBROS[ID_PE] = { Mancomunado: [["DETALLE"]], "1.Alquileres": [[], ["Link de Detalle ", null, "https://docs.google.com/spreadsheets/d/" + ID_DET + "/edit"]], "8.Prestamos por Pagar": [[]] };
  LIBROS[ID_DET] = detalle();
}
const ESCRITURAS = []; let SOLO_LECTURA = false;
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x"), partes = u.pathname.split("/").filter(Boolean), json = (c, o) => { res.writeHead(c, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  if (partes[0] === "gviz") { res.writeHead(200, { "content-type": "text/csv" }); return res.end(['"N°","Grupo","Acreedor / Detalle","Moneda","Saldo capital","Día de pago","ATRASOS","Dec-26","Jan-27","TOTAL"', '"1","CROWDFUNDING","Persona Uno","USD","10,000.00","22","","","500.00","500.00"'].join("\n")); }
  let id = partes[1], accion = "";
  if (/:batchUpdate$/.test(id)) { accion = "batchUpdate"; id = id.replace(/:batchUpdate$/, ""); }
  const libro = LIBROS[id]; if (!libro) return json(404, { error: { message: "no existe" } });
  const titulos = Object.keys(libro);
  if (accion === "batchUpdate") {
    let cuerpo = ""; req.on("data", (d) => (cuerpo += d)); req.on("end", () => {
      if (SOLO_LECTURA) return json(403, { error: { message: "The caller does not have permission" } });
      const b = JSON.parse(cuerpo); ESCRITURAS.push(b);
      b.requests.forEach((r) => { const q = r.updateCells || r.repeatCell, g = libro[titulos[q.range.sheetId]], f = q.range.startRowIndex, c = q.range.startColumnIndex; while (g.length <= f) g.push([]);
        if (r.updateCells) { const uv = r.updateCells.rows[0].values[0].userEnteredValue; g[f][c] = uv.formulaValue ? { v: Function("return " + uv.formulaValue.slice(1))(), f: uv.formulaValue } : uv.numberValue != null ? uv.numberValue : uv.stringValue; } });
      json(200, {});
    }); return;
  }
  if (partes[2] === "values:batchGet") {
    const modo = u.searchParams.get("valueRenderOption");
    return json(200, { valueRanges: u.searchParams.getAll("ranges").map((r) => { const t = /^'(.+)'!/.exec(r)[1]; return { values: (libro[t] || []).map((f) => f.map((x) => (x && typeof x === "object" ? (modo === "FORMULA" ? x.f : x.v) : x))) }; }) });
  }
  if (u.searchParams.get("ranges")) return json(200, { sheets: [{ data: [{ rowData: Array.from({ length: 12 }, (_, i) => ({ values: [i < 10 ? { userEnteredFormat: { numberFormat: { type: "DATE", pattern: "d/m/yyyy" } } } : {}] })) }] }] });
  json(200, { sheets: titulos.map((t, i) => ({ properties: { sheetId: i, title: t } })) });
});

/* base en memoria */
const BASE = {};
const fakeDb = { collection: (c) => ({ doc: (d) => ({ get: async () => ({ exists: BASE[c + "/" + d] != null, data: () => BASE[c + "/" + d] }), set: async (v, o) => { BASE[c + "/" + d] = o && o.merge ? Object.assign({}, BASE[c + "/" + d], v) : v; } }), add: async (v) => { BASE[c + "/r" + Object.keys(BASE).length] = v; }, where: () => ({ get: async () => ({ docs: [] }) }) }), batch: () => ({ delete() {}, commit: async () => {} }) };

test("servidor de pagos: leer, pagar parcial, completar, y no escribir sin permiso", sinDeps, async () => {
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const base = "http://127.0.0.1:" + srv.address().port;
  process.env.SHEETS_BASE = base + "/v4/"; process.env.GVIZ_BASE = base + "/gviz/";
  Object.defineProperty(admin, "firestore", { value: () => fakeDb, configurable: true });
  P = require("../functions/pagos.js")._internos;
  try {
    for (const [pais, pre] of [["bolivia", ""], ["paraguay", "py_"]]) {
      reiniciar(); ESCRITURAS.length = 0;
      BASE[pre + "pe_config/archivos"] = { equilibrio: "https://docs.google.com/spreadsheets/d/" + ID_PE + "/edit", crowdfunding: "https://docs.google.com/spreadsheets/d/" + ID_CR + "/edit" };
      const d = await P.leer(pais);
      assert.deepEqual(d.errores, [], pais); assert.deepEqual(d.archivos, [{ rubro: "Alquileres", ok: true }]);
      const pe = d.lista.filter((x) => x.origen === "pe"), pr = d.lista.filter((x) => x.origen === "prestamos");
      assert.deepEqual(pe.map((x) => [x.concepto, x.mesTxt, x.saldo, x.vence]), [["Norte", "Noviembre", 1000, "2026-11-25"], ["Norte", "Diciembre", 1000, "2026-12-25"]]);
      assert.deepEqual(pr.map((x) => [x.concepto, x.saldo, x.moneda, x.vence]), [["Persona Uno", 500, "USD", "2027-01-22"]]);
      assert.equal(BASE[pre + "pago_compromiso/actual"].lista.length, 3);
      assert.equal(BASE[(pre ? "" : "py_") + "pago_compromiso/actual"] == null || pais === "paraguay", true, "no pisa el otro país");
      const t = { uid: "u1", nombre: "Admin Prueba" }, nov = pe[0];
      /* 1) pago parcial de noviembre */
      let r = await P.pagar(pais, { id: nov.id, monto: 400, fecha: "2026-11-26" }, t);
      assert.equal(r.status, 200, JSON.stringify(r.cuerpo)); assert.equal(r.cuerpo.queda, 600); assert.deepEqual(r.cuerpo.celdas.map((c) => c.celda), ["G15", "I15"]);
      const hoja = LIBROS[ID_DET].Norte;
      assert.equal(hoja[14][6], 400); assert.equal(hoja[14][7], "Pendiente "); assert.equal(hoja[14][8], S("2026-11-26"));
      assert.equal(ESCRITURAS[0].requests[1].updateCells.fields, "userEnteredValue,userEnteredFormat.numberFormat"); assert.equal(ESCRITURAS[0].requests[1].updateCells.rows[0].values[0].userEnteredFormat.numberFormat.pattern, "d/m/yyyy", "usa el formato de fecha de la columna");
      assert.equal(BASE[pre + "pago_compromiso/actual"].lista.filter((x) => x.id === nov.id)[0].saldo, 600);
      /* 2) el resto: queda Pagado, segunda fecha, importe en negro; la fórmula del total no se toca */
      r = await P.pagar(pais, { id: nov.id, monto: 600, fecha: "2026-12-02", nota: "saldo" }, t);
      assert.equal(r.status, 200, JSON.stringify(r.cuerpo)); assert.equal(r.cuerpo.estado, "pagado");
      assert.deepEqual(hoja[14][6], { v: 1000, f: "=400+600" }); assert.equal(hoja[14][7], "Pagado "); assert.equal(hoja[14][9], S("2026-12-02")); assert.deepEqual(hoja[14][5], { v: 1000, f: "=D15+E15" });
      assert.ok(ESCRITURAS[1].requests.some((q) => q.repeatCell && q.repeatCell.range.startColumnIndex === 4 && q.repeatCell.fields === "userEnteredFormat.textFormat.foregroundColorStyle"));
      assert.equal(BASE[pre + "pago_compromiso/actual"].lista.some((x) => x.id === nov.id), false, "sale de la lista");
      ESCRITURAS.forEach((b) => b.requests.forEach((q) => { const g = (q.updateCells || q.repeatCell).range; assert.equal(g.sheetId, 2, "solo la hoja de la sede"); assert.equal(g.startRowIndex, 14, "solo la fila del mes"); }));
      /* 3) otra vez el mismo: ya no está */
      assert.equal((await P.pagar(pais, { id: nov.id, monto: 10, fecha: "2026-12-02" }, t)).status, 404);
      /* 4) alguien cambió la planilla a mano: no escribe */
      const dic = pe[1]; hoja[15][6] = 300; const antes = ESCRITURAS.length;
      r = await P.pagar(pais, { id: dic.id, monto: 1000, fecha: "2026-12-20" }, t);
      assert.equal(r.status, 409); assert.equal(ESCRITURAS.length, antes); hoja[15][6] = null;
      /* 5) sin permiso de edición: avisa con la cuenta y no registra nada */
      SOLO_LECTURA = true; const regs = Object.keys(BASE).filter((k) => k.indexOf(pre + "pago_registro/") === 0).length;
      r = await P.pagar(pais, { id: dic.id, monto: 1000, fecha: "2026-12-20" }, t); SOLO_LECTURA = false;
      assert.equal(r.status, 403); assert.match(r.cuerpo.error, /Editor/); assert.equal(Object.keys(BASE).filter((k) => k.indexOf(pre + "pago_registro/") === 0).length, regs);
      /* 6) préstamos: solo queda en el registro */
      r = await P.pagar(pais, { id: pr[0].id, monto: 500, fecha: "2027-01-22" }, t);
      assert.equal(r.status, 200); assert.equal(r.cuerpo.planilla, false); assert.equal(ESCRITURAS.length, antes);
      const reg = Object.keys(BASE).filter((k) => k.indexOf(pre + "pago_registro/") === 0).map((k) => BASE[k]);
      assert.equal(reg.length, 3); assert.equal(reg[0].por, "Admin Prueba"); assert.deepEqual(reg[1].antes, { debe: 1000, pagado: 400, estado: "pendiente" }); assert.equal(reg[2].planilla, false);
    }
  } finally { srv.close(); }
});
