const test = require("node:test"), assert = require("node:assert");
const P = require("../dashboard/puntos-logica.js");
const SEDES = [{ clave: "cristo", nombre: "Cristo" }, { clave: "mutualista", nombre: "Mutualista " }, { clave: "equipetrol", nombre: "Equipetrol" }];

test("egresos por sede: una columna por sede con fila de total", () => {
    const g = [["PUNTO DE EQUILIBRIO", "", "", ""], ["Concepto", "Cristo", "Suc. Mutualista", "Total"], ["Ingresos", "50.000", "40.000", "90.000"],
        ["Alquiler", "10.000", "8.000", "18.000"], ["Sueldos", "12.000", "9.500", "21.500"], ["TOTAL EGRESOS", "22.000", "17.500", "39.500"], ["Utilidad", "28.000", "22.500", "50.500"]];
    const r = P.egresosPorSede([g], SEDES);
    assert.strictEqual(r.cristo.monto, 22000); assert.strictEqual(r.mutualista.monto, 17500); assert.strictEqual(r.equipetrol, undefined);
});
test("egresos por sede: sin fila de total, suma los gastos y deja afuera ingresos y márgenes", () => {
    const g = [["Detalle", "Cristo", "Equipetrol"], ["Ventas", "50000", "30000"], ["Alquiler", "Bs 10.000", "Bs 7.000"], ["Luz y agua", "1.500,50", "900"], ["Margen de contribución", "38000", "22000"], ["Punto de equilibrio", "20000", "15000"]];
    const r = P.egresosPorSede([g], SEDES);
    assert.strictEqual(r.cristo.monto, 11501); assert.strictEqual(r.equipetrol.monto, 7900);
});
test("egresos por sede: una fila por sede con columna de egresos", () => {
    const g = [["Sucursal", "Ingresos", "Costos fijos", "Total egresos", "Resultado"], ["Cristo", "50000", "15000", "22000", "28000"], ["Mutualista", "40000", "12000", "17500", "22500"], ["Total", "90000", "27000", "39500", "50500"]];
    const r = P.egresosPorSede([g], SEDES);
    assert.strictEqual(r.cristo.monto, 22000); assert.strictEqual(r.mutualista.monto, 17500);
});
test("egresos por sede: planilla sin sedes no inventa nada", () => {
    assert.deepStrictEqual(P.egresosPorSede([[["Concepto", "Monto"], ["Alquiler", "1000"]]], SEDES), {});
});
