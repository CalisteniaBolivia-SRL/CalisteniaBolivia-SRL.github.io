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
  assert.ok(!("Total tasa anual" in k)); assert.equal(h.totales[1], 15000);
  assert.equal(h.totales[2], 16); assert.equal(h.prom[2], true); assert.equal(k["Tasa de interés promedio"], 16); assert.equal(k["Interés al año · Capital"], 2400);   // (18 × 10.000 + 12 × 5.000) ÷ 15.000
  assert.equal(P.fmt(15000), "15.000"); assert.equal(P.fmt(18, true), "18 %"); assert.equal(P.fmt(-1234.5), "−1.235");
});
test("columna fija: el detalle, aunque no sea la primera", () => {
  assert.equal(P.fija(["Fecha", "Detalle", "Monto"]), 1); assert.equal(P.fija(["Inversor", "Capital"]), 0);
  assert.equal(P.fija(["N°", "Monto", "Motivo"]), 2); assert.equal(P.fija(["A", "B"]), 0);
});
const HOY = new Date(2026, 11, 3);   // 3 de diciembre de 2026
test("punto de equilibrio mes a mes: todo lo que llega hasta hoy es cuenta por pagar", () => {
  const h = P.ordenar(P.csv([
    "Punto de equilibrio 2026,,,,,", "Detalle,Octubre,Noviembre,Diciembre,Enero 2027,Total", "Costos fijos,,,,,", "Alquiler Berea,\"8.500\",\"8.500\",\"8.500\",\"9.000\",\"34.500\"",
    "Sueldos,,\"22.000\",\"22.000\",\"22.000\",", "Costos variables,,,,,", "Comisiones,\"3.000\",,\"3.200\",,", "Total costos,\"11.500\",\"30.500\",\"33.700\",,",
    "Margen de contribución,40%,40%,40%,,", "Punto de equilibrio,\"112.500\",,,,"].join("\n")));
  const l = P.pagos(h, "77", { hoy: HOY });
  assert.deepEqual(l.map((p) => p.concepto + " " + p.periodo + " " + p.monto), [
    "Alquiler Berea Octubre 2026 8500", "Alquiler Berea Noviembre 2026 8500", "Alquiler Berea Diciembre 2026 8500",
    "Sueldos Noviembre 2026 22000", "Sueldos Diciembre 2026 22000", "Comisiones Octubre 2026 3000", "Comisiones Diciembre 2026 3200"]);
  assert.equal(l[0].grupo, "Costos fijos"); assert.equal(l[5].grupo, "Costos variables"); assert.equal(l[0].k, "77|alquiler berea|2026-10-01"); assert.equal(l[0].fecha, "2026-10-01");
});
test("fechas en encabezados: con día, hasta hoy", () => {
  assert.deepEqual(P.fechaDe("15/12/2026", HOY), { y: 2026, m: 12, d: 15 }); assert.deepEqual(P.fechaDe("oct-26", HOY), { y: 2026, m: 10, d: null });
  assert.deepEqual(P.fechaDe("2026-11", HOY), { y: 2026, m: 11, d: null }); assert.equal(P.fechaDe("Monto", HOY), null); assert.equal(P.fechaDe("Marzo nuevo local", HOY), null);
  const h = P.ordenar(P.csv("Detalle,01/12/2026,15/12/2026\nLuz,\"1.000\",\"1.100\""));
  assert.deepEqual(P.pagos(h, "0", { hoy: HOY }).map((p) => p.periodo), ["1 Diciembre 2026"]);
});
test("crowdfunding: lo que queda por debitar (saldo) es cuenta por pagar", () => {
  const h = P.ordenar(P.csv("Inversor,Capital,Tasa anual,Saldo,Vence,Motivo del préstamo\nAna Pérez,\"10.000\",18%,\"8.000\",2027-06-30,Equipamiento\nLuis Soria,\"5.000\",12%,0,2027-12-31,Capital de trabajo"));
  assert.deepEqual(P.pagos(h, "5", { hoy: HOY }).map((p) => [p.concepto, p.monto, p.col]), [["Ana Pérez · Equipamiento", 8000, "Saldo"]]);
});
test("crowdfunding por cuotas: las vencidas hasta hoy que no dicen «pagado»", () => {
  const h = P.ordenar(P.csv("Inversor,Fecha de pago,Cuota,Estado\nAna,2026-10-30,\"1.000\",Pagado\nAna,2026-11-30,\"1.000\",\nAna,2026-12-30,\"1.000\",\nLuis,2026-12-01,500,pendiente"));
  assert.deepEqual(P.pagos(h, "5", { hoy: HOY }).map((p) => p.concepto + " " + p.periodo + " " + p.monto), ["Ana 30 Noviembre 2026 1000", "Luis 1 Diciembre 2026 500"]);
});
test("teléfonos y N° no se suman; sin fechas ni saldo, el monto de cada gasto", () => {
  const h = P.ordenar(P.csv("Inversor,Capital,Contacto,N°\nAna,\"10.000\",70000000,1\nLuis,\"5.000\",71111111,2"));
  assert.equal(h.totales[1], 15000); assert.equal(h.totales[2], null); assert.equal(h.num[2], false); assert.equal(h.num[3], false);
  const r = P.pagos(P.ordenar(P.csv("Concepto,Monto\nCostos fijos,\"45.000\"\nCostos variables,\"10.000\"\nPunto de equilibrio,\"90.000\"")), "0", { hoy: HOY });
  assert.deepEqual(r.map((p) => p.concepto), ["Costos fijos", "Costos variables"]);
});
test("crowdfunding: tasa promedio e interés al año de cada monto (dólares y bolivianos)", () => {
  const h = P.ordenar(P.csv("Inversor,Capital USD,Capital Bs,Tasa anual\nAna,\"10.000\",\"69.600\",18%\nLuis,\"5.000\",\"34.800\",12%"));
  const k = Object.fromEntries(h.claves.map((c) => [c.t, c.n]));
  assert.equal(k["Tasa de interés promedio"], 16); assert.equal(k["Interés al año · Capital USD"], 2400); assert.equal(k["Interés al año · Capital Bs"], 16704);
  const m = P.ordenar(P.csv("Inversor,Monto,Tasa mensual\nAna,\"1.000\",2%"));
  assert.equal(Object.fromEntries(m.claves.map((c) => [c.t, c.n]))["Interés al año · Monto"], 240);
});
test("punto de equilibrio: total del mes en que estamos y arrastre", () => {
  const h = P.ordenar(P.csv("Detalle,Octubre,Noviembre,Diciembre,Enero 2027\nAlquiler,\"8.500\",\"8.500\",\"8.500\",\"9.000\"\nSueldos,,\"22.000\",\"22.000\",\"22.000\"\nTotal,\"8.500\",\"30.500\",\"30.500\","));
  const m = P.totalMes(h, new Date(2026, 11, 3), "0", null, "Bs");
  assert.deepEqual([m.periodo, m.total, m.n, m.arrastre, m.nArr, m.anterior, m.desde, m.totalTxt], ["Diciembre 2026", 30500, 2, 39000, 3, "Noviembre 2026", "Octubre 2026", "Bs 30.500"]);
  // lo pagado ya no suma
  const pg = P.totalMes(h, new Date(2026, 11, 3), "0", { "0|alquiler|2026-10-01": {}, "0|sueldos|2026-12-01": {} }, "Bs");
  assert.equal(pg.arrastre, 30500); assert.equal(pg.total, 8500);
  assert.equal(P.totalMes(h, new Date(2027, 5, 3)), null);
});
test("meses sin año que cruzan de año: enero y febrero son del año que viene", () => {
  const h = P.ordenar(P.csv("Detalle,Noviembre,Diciembre,Enero,Febrero\nAlquiler,\"8.500\",\"8.500\",\"9.000\",\"9.000\""));
  assert.deepEqual(P.pagos(h, "0", { hoy: HOY }).map((p) => p.periodo), ["Noviembre 2026", "Diciembre 2026"]);
  // en febrero de 2027, la misma planilla: ya llegaron todos
  assert.deepEqual(P.pagos(h, "0", { hoy: new Date(2027, 1, 10) }).map((p) => p.periodo), ["Noviembre 2026", "Diciembre 2026", "Enero 2027", "Febrero 2027"]);
  // con un año escrito en alguna columna, manda ese
  const c = P.ordenar(P.csv("Detalle,Diciembre 2025,Enero,Febrero\nLuz,100,200,300"));
  assert.deepEqual(P.pagos(c, "0", { hoy: HOY }).map((p) => p.periodo), ["Diciembre 2025", "Enero 2026", "Febrero 2026"]);
});
test("gastos que nombran ventas o ingresos sí son cuentas por pagar", () => {
  const h = P.ordenar(P.csv("Detalle,Diciembre\nAlquiler,\"8.500\"\nComisiones sobre ventas,\"3.000\"\nImpuesto IT sobre ingresos,\"2.000\"\nVentas,\"130.000\"\nIngresos por paquetes,\"120.000\"\nMargen de contribución,40%\nUtilidad neta,\"20.000\""));
  assert.deepEqual(P.pagos(h, "0", { hoy: HOY }).map((p) => p.concepto), ["Alquiler", "Comisiones sobre ventas", "Impuesto IT sobre ingresos"]);
});
test("monedas separadas: la del encabezado, la de la celda o la del país", () => {
  const h = P.ordenar(P.csv("Inversor,Capital USD,Saldo USD\nAna,\"10.000\",\"8.000\""));
  assert.equal(P.pagos(h, "cr5", { hoy: HOY, moneda: "Bs" })[0].moneda, "USD");
  const e = P.ordenar(P.csv("Detalle,Diciembre\nAlquiler,\"8.500\"\nSoftware,\"$120\""));
  assert.deepEqual(P.pagos(e, "0", { hoy: HOY, moneda: "Bs" }).map((p) => p.moneda), ["Bs", "USD"]);
  assert.equal(P.textoMonedas([{ moneda: "Bs", monto: 100 }, { moneda: "USD", monto: 50 }, { moneda: "Bs", monto: 20 }]), "Bs 120 + USD 50");
});
test("renglón del punto de equilibrio → su pestaña de detalle", () => {
  assert.equal(P.tabDeFila("Alquileres"), "1.Alquileres"); assert.equal(P.tabDeFila("Alquiler"), "1.Alquileres");
  assert.equal(P.tabDeFila("Servicios básicos"), "2.Servicios Basicos"); assert.equal(P.tabDeFila("2. Servicio Básico"), "2.Servicios Basicos");
  assert.equal(P.tabDeFila("Planilla de sueldos"), "3.Planilla Sueldo"); assert.equal(P.tabDeFila("Proveedores fijos"), "4.Proveedores Fijos");
  assert.equal(P.tabDeFila("Proveedores"), null);   // empata fijos con temporales: no se adivina
  assert.equal(P.tabDeFila("Créditos bancarios"), "7.Creditos Bancarios"); assert.equal(P.tabDeFila("Dieta"), "6.Dieta o Remuneracion");
  assert.equal(P.tabDeFila("Total alquileres"), null); assert.equal(P.tabDeFila("Ventas"), null); assert.equal(P.tabDeFila(""), null);
});
test("planilla con «-» en los meses, enlace en el encabezado, columna «ok» y TOTAL en la 3.ª columna", () => {
  const g = [
    ["Link de Detalle  Fecha de Pago", "Sucursal", "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit Clasificacion de Cuentas", "Junio (2026)", "Julio (2026)", "Agosto (2026)", "TOTAL", ""],
    ["25", "Norte", "Dueña A", "  -   ", "  -   ", "  1.000,00 ", "  1.000,00 ", "ok"],
    ["5", "Sur", "Dueño B", "  -   ", "  -   ", "  2.500,50 ", "  2.500,50 ", "ok"],
    ["", "", "TOTAL", "  -   ", "  -   ", "  3.500,50 ", "  3.500,50 ", ""],
    ["", "", "", "", "999", "", "", ""]
  ];
  const h = P.ordenar(g);
  assert.deepEqual(h.cab, ["Fecha de Pago", "Sucursal", "Clasificacion de Cuentas", "Junio (2026)", "Julio (2026)", "Agosto (2026)", "TOTAL"]);
  assert.deepEqual(h.num, [false, false, false, true, true, true, true]);   // la fecha de pago no se suma; los meses vacíos igual son de montos
  assert.equal(h.filas.length, 3);                                        // el número suelto sin texto no es una cuenta
  assert.equal(h.filas[1][3], "");                                        // «-» = vacío
  assert.equal(P.esFilaTotal(h.filas[2], h.num), true);
  assert.equal(P.esFilaTotal(h.filas[0], h.num), false);
});
test("punto de equilibrio en tres pisos: sucursal, + responsabilidades, + crowdfunding (datos inventados)", () => {
  const hoy = new Date(2026, 11, 22);
  const h = P.ordenar(P.csv([
    "DETALLE,Octubre 2026,Noviembre 2026,Diciembre 2026,TOTAL",
    "Alquileres,100,100,100,300",
    "Planilla de Sueldos,50,50,50,150",
    "Proveedores Temporales,10,20,30,60",
    "Creditos Bancarios,5,5,5,15",
    "TOTAL,165,175,185,525"].join("\n")));
  const c = P.costosPorMes(h, hoy);
  assert.deepEqual([c["2026-10"].suc, c["2026-10"].resp], [150, 15]);   // temporales y créditos no son de sucursal
  assert.equal(c["2026-12"].resp, 35);
  // ingresos: mes en curso al ritmo de lo que va; el que viene, promedio de los últimos 3 cerrados (sin dos años de historia)
  const ing = P.proyectarIngresos({ "2026-09": 300, "2026-10": 300, "2026-11": 600, "2026-12": 220 }, "2026-12-22", 2);
  assert.equal(ing.metodo, "promedio");
  assert.deepEqual(ing.filas.map(f => f.tipo), ["real", "real", "real", "curso", "proy", "proy"]);
  assert.equal(ing.filas[3].ing, 310);                                    // 220 / 22 días × 31
  assert.equal(ing.filas[4].ing, 400);                                    // (300 + 300 + 600) / 3
  const r = P.proyeccionPE({ ingresos: ing, costos: c, cuotas: { "2026-12": 40 }, base: { suc: 150, resp: 35 } });
  assert.equal(r[0].pe1, undefined);                                      // septiembre: la planilla no lo trae
  const dic = r[3]; assert.deepEqual([dic.pe1, dic.pe2, dic.pe3, dic.res3], [150, 185, 225, 85]);
  const ene = r[4]; assert.equal(ene.costoEstimado, true); assert.equal(ene.pe2, 185); assert.equal(ene.cf, 40);
});
test("proyección con dos años de historia: mismo mes del año pasado × tendencia", () => {
  const m = {}; for (let i = 0; i < 24; i++) { const k = P.sumarMes("2024-12", i); m[k] = i < 12 ? 100 : 120; }
  const ing = P.proyectarIngresos(m, "2026-12-15", 1);
  assert.equal(ing.metodo, "anual"); assert.equal(ing.tendencia, 1.2);
  assert.equal(ing.filas[ing.filas.length - 1].ing, 144);               // enero 2026 (120) × 1,2
  assert.deepEqual(P.ingresosDe({ filas: [{ grupo: "2026-01", total: 5 }, { grupo: "x", total: 9 }] }), { "2026-01": 5 });
});
test("costo real de cada mes: pestaña + Historial, lo más alto (lo pagado queda en 0 en la planilla)", () => {
  const hoy = new Date(2026, 11, 22);
  const tab = P.csv(["Fecha de pago,Sucursal,Octubre 2026,Noviembre 2026,Diciembre 2026", "25,Centro,0,0,100", "25,Norte,0,50,80", ",TOTAL,0,50,180"].join("\n"));
  const hist = P.csv(["Sucursal,Octubre 2026,Noviembre 2026", "Centro,100,100", "Norte,80,80"].join("\n"));
  assert.deepEqual(P.costosTab(tab, hoy), { "2026-11": 50, "2026-12": 180 });
  assert.deepEqual(P.costosTab(hist, hoy), { "2026-10": 180, "2026-11": 180 });
  const u = P.unirCostos([{ tab: "1.Alquileres", meses: P.costosTab(tab, hoy) }, { tab: "1.Alquileres", meses: P.costosTab(hist, hoy) }], { "2026-09": { "7.Creditos Bancarios": 20 } });
  assert.deepEqual(u["2026-11"], { "1.Alquileres": 180 });
  const ps = P.pisos(u); assert.equal(ps["2026-09"].resp, 20); assert.equal(ps["2026-12"].suc, 180);
  assert.deepEqual(P.baseCostos(u, "2026-12"), { suc: 180, resp: 0, rubros: { Alquileres: 180 } });
});
test("cuotas del crowdfunding por mes, también las que vienen (meses con el año entre paréntesis)", () => {
  const h = P.ordenar(P.csv(["Nombre y Apellido de Inversionista,Interes Mensual,Noviembre (2026),Diciembre (2026),Enero (2027)", "Ana,100,100,100,100", "Luis,50,,50,50"].join("\n")));
  const c = P.cuotasPorMes(h, "Bs", new Date(2026, 11, 22));
  assert.deepEqual(c.meses, { "2026-11": 100, "2026-12": 150, "2027-01": 150 });
});

test("crowdfunding: no suma dos veces subtotales ni el TOTAL; la moneda la dice el encabezado", () => {
  const g = [
    ["N°", "Fecha de inicio", "Nombre y Apellido de Inversionista", "Inversion (USD)", "Inversion (Bs)", "Interes Anual"],
    ["", "Interes Fijos", "", "$1.000,00", "$5.000,00", "15%"],
    ["1", "", "Persona Uno", "$1.000,00", "", "10,00%"],
    ["2", "", "Persona Dos", "", "3.000,00", "20,00%"],
    ["3", "", "Persona Tres", "", "2.000,00", "20,00%"],
    ["", "", "TOTAL (INTERES FIJOS)", "$1.000,00", "5.000,00", ""]
  ];
  const h = P.ordenar(g);
  const k = (t) => h.claves.find((c) => c.t === t);
  assert.strictEqual(k("Total inversion (usd)").n, 1000);
  assert.strictEqual(k("Total inversion (bs)").txt, "Bs " + P.fmt(5000));
  assert.strictEqual(k("Total invertido").n, 5000 + 6960);   // sin dato del BCB: 6,96
  P.ponerTc({ v: 10, fecha: "2026-12-22", fuente: "BCB", moneda: "Bs" });   // tipo de cambio del día (inventado)
  const k2 = (t) => P.ordenar(g).claves.find((x) => x.t === t);
  assert.strictEqual(k2("Total invertido").n, 5000 + 10000);
  assert.ok(/^Bs .* · USD /.test(k2("Total invertido").txt) && /BCB, 22\/12\/2026/.test(k2("Total invertido").nota));
  P.ponerTc({ v: 0, fecha: "", fuente: "" });
  assert.strictEqual(k("Interés al año · Inversion (Bs)").n, 1000);   // 3.000 × 20 % + 2.000 × 20 %
  assert.strictEqual(P.monedaDe("Inversion (Bs)", "$5.000,00", "Bs"), "Bs");
});

test("crowdfunding: la planilla de inversionistas sale como lista de préstamos (grupo, moneda y tasa)", () => {
  const cab = ["N°", "Motivo", "Nombre y Apellido de Inversionista", " Inversion (USD)", " Inversion (Bs)", "Interes Anual", "Interes Trimestral", "Interes Mensual"];
  const g = [["", "", "", "", "", "", "", ""], cab,
    ["", "Interes Fijos", "", "$1.000,00 ", "Bs5.000,00", "17%", "", ""],
    ["1", "", "Persona Uno", "$1.000,00 ", "", "10,00%", "2,5%", "0,83%"],
    ["2", "", "Persona Dos", "", "  2.500,00 ", "20,00%", "5%", "1,67%"],
    ["3", "", "Persona Dos", "", "  2.500,00 ", "20,00%", "5%", "1,67%"],
    ["4", "", "Persona Sin Monto", "", "  -   ", "", "", "1,5%"],
    ["", "Interes por devolucion", "", "$0,00", "4.000,00", "36%", "#DIV/0!", ""],
    ["1", "", "Persona Tres", "", "3.000,00", "36%", "", ""],
    ["2", "", "Persona Cuatro", "", "1.000,00", "", "", "2,00%"],
    ["", "", "TOTAL (INTERES FIJOS Y DEVOLUCION)", "$1.000,00", "9.000,00", "22%", "#ERROR!", ""],
    ["N°", "Fecha", "Nombre y Apellido de Inversionista", "Invercion (USD)", "Inversion (Bs)", "Interes Anual", "", ""],
    ["1", "", "Persona Tres", "", "3.000,00", "36%", "", ""]];
  const l = P.inversionistas(g);
  assert.deepEqual(l.map((x) => [x.grupo, x.acreedor, x.moneda, x.saldo, x.tasa]), [
    ["Interes Fijos", "Persona Uno", "USD", 1000, 10], ["Interes Fijos", "Persona Dos", "LOCAL", 2500, 20], ["Interes Fijos", "Persona Dos", "LOCAL", 2500, 20],
    ["Interes por devolucion", "Persona Tres", "LOCAL", 3000, 36], ["Interes por devolucion", "Persona Cuatro", "LOCAL", 1000, 24]]);
  /* la pestaña de detalle repite a los mismos y trae el saldo aparte: no se cuenta dos veces */
  const det = P.inversionistas([["Fecha de inicio", "Nombre y Apellido", "Inversion ($u$)", "Inversion (Bs)", "Interes Anual", "Saldo Capital 31/12/2025"],
    ["1/1/2024", "Persona Tres", "", "3.000,00", "36%", "3.500,00"], ["1/1/2024", "Persona Cinco", "", "700,00", "18%", "700,00"], ["", "Total", "", "3.700,00", "", "4.200,00"]]);
  assert.deepEqual(det.map((x) => [x.acreedor, x.saldo]), [["Persona Tres", 3000], ["Persona Cinco", 700]]);
  const u = P.unirInversionistas([det, l]);
  assert.equal(u.length, 6); assert.equal(new Set(u.map((x) => x.id)).size, 6);
  assert.equal(u.filter((x) => x.acreedor === "Persona Dos").length, 2);
  assert.deepEqual(P.inversionistas([["Concepto", "Monto"], ["Alquiler", "100"]]), []);
});

test("crowdfunding: el id del préstamo no cambia si agregan filas, y el interés va por mes", () => {
  const h = ["N°", "Nombre y Apellido", "Inversion (USD)", "Inversion (Bs)", "Interes Anual"];
  const a = ["1", "Persona Uno", "", "1.200,00", "10%"], b = ["2", "Persona Dos", "$600,00", "", "24%"], c = ["3", "Persona Nueva", "", "900,00", "12%"];
  const ids = (g) => P.unirInversionistas([P.inversionistas(g)]).filter((x) => x.acreedor !== "Persona Nueva").map((x) => x.id);
  assert.deepEqual(ids([h, a, b, ["3", "Persona Tres", "", "5,00", "1%"]]).slice(0, 2), ids([h, c, a, b]));
  const q = P.cuotasInteres(P.inversionistas([h, a, b, c]), "2026-12", 3);
  assert.deepEqual(q[0].cuotas, { "2026-12": 10, "2027-01": 10, "2027-02": 10 });
  assert.equal(q[1].cuotas["2027-01"], 12);
});

test("tipo de cambio del día: sale del banco central y, si no hay permiso, de la copia", async () => {
  const hoy = new Date(), k = hoy.getFullYear() + "-" + String(hoy.getMonth() + 1).padStart(2, "0");
  const base = (docs, falla) => ({ collection: (c) => ({ doc: (d) => ({
    get: () => falla && c === "hold_tc" ? Promise.reject(new Error("permiso")) : Promise.resolve({ id: d, exists: !!docs[c + "/" + d], data: () => docs[c + "/" + d] }),
    set: (o) => { docs[c + "/" + d] = o; return Promise.resolve(); } }) }) });
  const D = { ["hold_tc/" + k]: { dias: { 1: { bo: 9.5, py: 6100 } } } };
  await P.leerTc(base(D), false); assert.equal(P.TC.v, 9.5); assert.equal(D["pe_config/cambio"].v, 9.5);
  P.ponerTc({ v: 0 });
  await P.leerTc(base({ "py_pe_config/cambio": { v: 6200, fecha: "2026-01-01", fuente: "BCP" } }, true), true); assert.equal(P.TC.v, 6200); assert.equal(P.TC.moneda, "Gs");
  P.ponerTc({ v: 0, fecha: "", fuente: "", moneda: "Bs" });
});
test("detalle dentro de la misma tabla: cada monto en la columna de su mes, aunque el detalle tenga otros meses", () => {
  const hoy = new Date(2026, 11, 29);
  const padre = P.ordenar([["Detalle", "Octubre (2026)", "Noviembre (2026)", "Diciembre (2026)", "TOTAL"], ["Alquileres", "300", "300", "350", "950"], ["Luz", "10", "20", "30", "60"]]);
  const det = P.ordenar([["Fecha de Pago", "Sucursal", "Clasificacion", "Septiembre (2026)", "Noviembre (2026)", "Diciembre (2026)", "TOTAL"],
    ["25", "Norte", "Persona A", "90", "100", "150", "340"], ["5", "Sur", "Persona B", "", "200", "200", "400"], ["", "", "TOTAL", "90", "300", "350", "740"]]);
  const a = P.alinearDetalle(padre, det, hoy);
  assert.equal(a.alineado, true);
  assert.deepEqual(a.filas[0], { tipo: "fila", titulo: "Norte · Persona A", sub: ["Paga el 25"], val: { 2: 100, 3: 150, 4: 340 } });
  assert.equal(a.filas[2].tipo, "total"); assert.deepEqual(a.filas[2].val, { 2: 300, 3: 350, 4: 740 });
  assert.deepEqual(a.fuera, ["Septiembre (2026)"]);   // el mes que arriba no está se avisa, no se pierde
});
test("detalle sin meses (saldos): los montos se dicen en el renglón, no se ponen en un mes que no es", () => {
  const padre = P.ordenar([["Detalle", "Noviembre (2026)", "Diciembre (2026)", "TOTAL"], ["Proveedores fijos", "1", "2", "3"], ["Luz", "1", "1", "2"]]);
  const a = P.alinearDetalle(padre, P.ordenar([["Proveedor", "Concepto", "Saldo"], ["Empresa A", "Agua", "500"], ["Empresa B", "Luz", "700"]]), new Date(2026, 11, 29));
  assert.equal(a.alineado, false);
  assert.equal(a.filas[0].titulo, "Empresa A · Agua"); assert.deepEqual(a.filas[0].sub, ["Saldo: 500"]);
});
