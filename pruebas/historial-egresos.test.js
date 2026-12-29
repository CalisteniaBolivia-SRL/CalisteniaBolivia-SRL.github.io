const test = require("node:test");
const assert = require("node:assert");
global.window = global.window || {};
const P = require("../dashboard/puntos-logica.js");
const E = require("../dashboard/proyectado-logica.js");
const HOY = new Date(2030, 2, 15);
const SUELDO = [["Fecha de Pago", "Servicio", "Clasificacion de Cuentas", "Enero (2030)", "Febrero (2030)", "Marzo (2030)", "TOTAL"],
  ["25", "Planilla de Sueldo", "Oficina ", "  -   ", "  100,00 ", "  500,00 ", "x"], ["25", "Planilla de Sueldo", "Atc", "  -   ", "  -   ", "  300,00 ", "x"], ["", "", "TOTAL", "  -   ", "  100,00 ", "  800,00 ", "x"]];

test("sueldos: cada mes sale del «Resumen» del área (el bruto, no el neto) y lo pendiente solo completa", () => {
  const g = P.sueldosHistorial(SUELDO, [
    { area: "Oficina", g: [["Mes", "N°", "Archivo", "Importe bruto", "Neto a pagar"], ["Enero", "1", "Abrir", "450,00", "400,00"], ["Febrero", "2", "Abrir", "470,00", "390,00"], ["Marzo", "3", "", "", ""], ["TOTAL", "", "", "920,00", "790,00"]] },
    { area: "Atc", g: [["Mes", "N°", "Archivo", "Planilla total (a pagar)"], ["Enero", "1", "Abrir", "310,50"]] }, { area: "Limpieza", g: [] }], HOY);
  assert.deepStrictEqual(P.costosTab(g, HOY), { "2030-01": 760.5, "2030-02": 470, "2030-03": 800 });
  assert.deepStrictEqual(E.renglones(P, g, "2030-01", HOY).map((x) => [x.n, x.monto]), [["Oficina", 450], ["Atc", 310.5]]);
  assert.strictEqual(P.sueldosHistorial(SUELDO, [{ area: "Oficina", g: [] }], HOY), null);
});
test("la leyenda de colores pegada al título del mes no tapa el mes", () => {
  const g = P.csv('"Servicio","Mayo (2030)","Color Negro  Junio   (2030)","Pagado Julio (2030)","Color Azul Agosto (2030)","Pendientes Septiembre (2030)"\n"Luz","1,00","2,00","3,00","4,00","5,00"');
  assert.deepStrictEqual(Object.keys(P.costosTab(g, HOY)), ["2030-05", "2030-06", "2030-07", "2030-08", "2030-09"]);
  assert.strictEqual(P.csv('"Pagado Junio","x"')[0][0], "Pagado Junio");
});
test("cargar historial: un archivo con varias hojas o una hoja pegada; lo que no sirve se avisa", () => {
  const r = P.leerHistoriales('\ufeff### 5.Proveedores Temporales,,\nCuenta,Enero (2030),Febrero (2030)\nUno,"10,50",20\nTOTAL,"10,50",20\n### 9.Finiquito\nsin,meses\n### Otra cosa\na,Enero (2030)\n', null, HOY);
  assert.deepStrictEqual(Object.keys(r.tabs), ["5.Proveedores Temporales"]); assert.deepStrictEqual(r.mal, ["Otra cosa", "9.Finiquito"]);
  assert.deepStrictEqual(P.costosTab(r.tabs["5.Proveedores Temporales"], HOY), { "2030-01": 10.5, "2030-02": 20 });
  const p = P.leerHistoriales("\t\t\nFecha de Pago\tCuenta\tEnero (2030)\tFebrero (2030)\n\tUno\t  1.000,00 \t\n\tTOTAL\t  1.000,00 \t  -   ", "8.Prestamos por Pagar", HOY);
  assert.deepStrictEqual(P.costosTab(p.tabs["8.Prestamos por Pagar"], HOY), { "2030-01": 1000 });
  assert.deepStrictEqual(P.leerHistoriales("hola", "9.Finiquito", HOY), { tabs: {}, mal: ["9.Finiquito"] });
});
test("proveedores temporales: el nombre corto del Historial y el completo de la planilla son el mismo", () => {
  const l = E.listaTemporales([[{ n: "Camion Azul (Fulano)", monto: 7 }, { n: "Uno", monto: 1 }], [{ n: "Camion Azul", monto: 10 }, { n: "Uno Dos", monto: 2 }]], [], null, "2030-03");
  assert.deepStrictEqual(l, [{ n: "Camion Azul (Fulano)", monto: 10 }, { n: "Uno", monto: 1 }, { n: "Uno Dos", monto: 2 }]);
});
