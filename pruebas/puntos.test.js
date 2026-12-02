const test = require("node:test"); const assert = require("node:assert");
const P = require("../dashboard/puntos-logica.js");
test("enlace de Google Sheets → CSV, con y sin pestaña", () => {
  const u = "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit#gid=12345";
  assert.equal(P.urlCsv(u), "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/gviz/tq?tqx=out:csv&gid=12345");
  assert.equal(P.urlCsv("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit"), "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/gviz/tq?tqx=out:csv");
  assert.equal(P.urlCsv("https://ejemplo.com"), null);
  assert.equal(P.enlaces(u + "\n" + u + "\nhola").length, 1);
});
test("números en formatos distintos", () => {
  assert.equal(P.numero("Bs 1.234,56").n, 1234.56); assert.equal(P.numero("$1,234.56").n, 1234.56);
  assert.equal(P.numero("12.500").n, 12500); assert.equal(P.numero("12,5").n, 12.5); assert.equal(P.numero("1,000,000").n, 1000000);
  assert.deepEqual(P.numero("18%"), { n: 18, pct: true }); assert.equal(P.numero("(500)").n, -500); assert.equal(P.numero("-1.200").n, -1200);
  assert.equal(P.numero("Préstamo 3"), null); assert.equal(P.numero("2027-06-30"), null); assert.equal(P.numero("30/06/2027"), null); assert.equal(P.numero(""), null);
});
test("CSV con comillas y saltos", () => {
  const f = P.csv('a,"b, c","d ""e"""\r\n1,2,3\n');
  assert.deepEqual(f, [["a", "b, c", 'd "e"'], ["1", "2", "3"]]);
});
test("ordenar: título, encabezado, columnas vacías, totales y cifras clave", () => {
  const h = P.ordenar(P.csv([
    "Punto de equilibrio 2026,,,", ",,,", "Concepto,Monto,,%", "Costos fijos,\"45.000\",,", "Margen de contribución,,,\"40%\"",
    "Punto de equilibrio,\"112.500\",,", "Ventas actuales,\"130.000\",,", "Total,\"287.500\",,"].join("\n")));
  assert.equal(h.titulo, "Punto de equilibrio 2026"); assert.deepEqual(h.cab, ["Concepto", "Monto", "%"]);
  assert.equal(h.filas.length, 5); assert.equal(h.totales[1], null);   // hoja de conceptos: no se suma
  const t = h.claves.map((c) => c.t);
  assert.ok(t.includes("Punto de equilibrio")); assert.ok(t.includes("Costos fijos"));
  assert.equal(h.claves.find((c) => c.t === "Margen de contribución").pct, true);
});
test("crowdfunding: suma capital, saldo e intereses; no suma la tasa", () => {
  const h = P.ordenar(P.csv("Inversor,Capital,Tasa anual,Interés mensual,Saldo\nAna,\"10.000\",18%,150,\"8.000\"\nLuis,\"5.000\",12%,50,\"5.000\""));
  const k = Object.fromEntries(h.claves.map((c) => [c.t, c.n]));
  assert.equal(k["Total capital"], 15000); assert.equal(k["Total interés mensual"], 200); assert.equal(k["Total saldo"], 13000);
  assert.ok(!("Total tasa anual" in k)); assert.equal(h.totales[2], null); assert.equal(h.totales[1], 15000);
  assert.equal(P.fmt(15000), "15.000"); assert.equal(P.fmt(18, true), "18 %"); assert.equal(P.fmt(-1234.5), "−1.235");
});
