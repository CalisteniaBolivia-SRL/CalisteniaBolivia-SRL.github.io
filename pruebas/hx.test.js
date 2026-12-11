const test = require("node:test"); const assert = require("node:assert");
const fs = require("fs"); const H = require("../dashboard/hx-logica.js");
const CSV = "mes,anio,sucursal,ingresos,egresos\n2023-12,Año 1,Hybrid,100,10\n2023-12,Año 1,Hybrid Central,200,0\n2023-12,Año 1,Xtreme Paraguá,50.5,5\n2024-12,Año 2,Hybrid,300,0\n";
test("lee el formato mensual y separa las empresas", () => {
  const r = H.leerTotales(CSV);
  assert.equal(r.tipo, "mensual"); assert.equal(r.errores.length, 0); assert.equal(r.filas.length, 4);
  assert.deepEqual(r.filas.map((x) => x.empresa), ["hybrid", "hybrid", "xtreme", "hybrid"]);
  assert.equal(r.filas[2].id, "2023-12_xtreme_paragua");
});
test("año comercial de diciembre a noviembre", () => {
  assert.equal(H.anioComercial("2023-12"), 1); assert.equal(H.anioComercial("2024-11"), 1);
  assert.equal(H.anioComercial("2024-12"), 2); assert.equal(H.anioComercial("2026-12"), 4);
});
test("agrupa por mes y por año; variación", () => {
  const f = H.leerTotales(CSV).filas;
  assert.equal(H.porMes(H.filtrar(f, "hybrid"))[0].ingresos, 300);
  const a = H.porAnio(f); assert.equal(a.length, 2); assert.equal(a[0].ingresos, 350.5);
  assert.equal(H.variacion(110, 100), 10); assert.equal(H.variacion(1, 0), null);
});
test("formato diario, errores y separador punto y coma", () => {
  const d = H.leerTotales("fecha;sucursal;ingresos\n2026-12-10;Hybrid;1500,50\n2026-12-10;Hybrid;3\n2026-13;x;1");
  assert.equal(d.tipo, "diario"); assert.equal(d.filas[0].ingresos, 1500.5); assert.equal(d.errores.length, 2);
  assert.match(H.leerTotales("a,b\n1,2").errores[0], /Faltan columnas/);
});
test("el archivo de Xperto del traspaso se lee completo", () => {
  const p = "/tmp/claude-0/-home-user/zip1/xperto/mensual.csv";
  if (!fs.existsSync(p)) return;
  const r = H.leerTotales(fs.readFileSync(p, "utf8")); assert.equal(r.errores.length, 0); assert.equal(r.filas.length, 111);
  assert.equal(Math.round(H.sumar(r.filas).ingresos), 10624168);
});

test("años calendario con meses por nombre y cambio contra el año anterior", () => {
  const f = H.leerTotales("mes,sucursal,ingresos\n2025-01,Hybrid,100\n2025-05,Hybrid,200\n2026-01,Hybrid,150\n2026-05,Xtreme Paraguá,100").filas;
  const a = H.porAnioCalendario(f);
  assert.deepEqual(a.map((x) => x.anio), [2026, 2025]);
  assert.equal(a[0].meses[0].nombre, "Enero"); assert.equal(a[0].meses[1].nombre, "Mayo");
  assert.equal(a[0].meses[0].cambio, 50); assert.equal(a[0].meses[1].cambio, -50); assert.equal(a[1].meses[0].cambio, null);
  assert.equal(a[0].ingresos, 250);
});
