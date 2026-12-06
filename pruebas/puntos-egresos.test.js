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

test("planilla P.E. por pestañas: lo de la sede va a la sede y lo demás se reparte en partes iguales", () => {
    const hoy = new Date(2026, 11, 6), cab = ["Link de Detalle  Fecha de Pago", "Servicio", "https://docs.google.com/x Clasificacion", "Noviembre (2026)", "Diciembre (2026)", "TOTAL"];
    const tabs = [
        { nombre: "1.Alquileres", filas: [cab, ["25", "Cristo", "Dueño Uno", "100", " 1.000,00 ", "1100"], ["5", "Mutualista", "Dueño Dos", "-", "500", "500"], ["", "", "TOTAL", "100", "1500", "1600"]] },
        { nombre: "2.Servicios Basicos", filas: [cab, ["", "Luz", "", "0", "350", "350"], ["", "Oficina", "CRE 1", "0", "50", "50"], ["", "Cristo", "CRE 2", "0", "200", "200"], ["", "Mutualista", "CRE 3", "0", "100", "100"]] },
        { nombre: "3.Planilla Sueldo", filas: [cab, ["25", "Planilla de Sueldo", "Oficina", "0", "400", "400"], ["25", "Planilla de Sueldo", "Entrenadores", "0", "600", "600"]] },
        { nombre: "5.Proveedores Temporales", filas: [["Link  Fecha de Pago", "Clasificacion de Cuentas", "https://x Noviembre (2026)", "Diciembre (2026)", "TOTAL"], ["", "Maquina", "10", "150", "160"], ["", "Viejo", "10", "", "10"]] },
        { nombre: "7.Creditos Bancarios", filas: [["DETALLE", "Enero (2026)", "Diciembre (2026)"], ["Alquileres", "0", "99999"]] }
    ];
    const filas = P.filasPE(tabs, SEDES.slice(0, 2), hoy), r = P.repartirPE(filas, SEDES.slice(0, 2));
    assert.strictEqual(r.sedes.cristo.directo, 1200); assert.strictEqual(r.sedes.mutualista.directo, 600);
    assert.strictEqual(r.totalComun, 1200); assert.strictEqual(r.porSede, 600);
    assert.strictEqual(r.sedes.cristo.monto, 1800); assert.strictEqual(r.total, 3000);
    assert.deepStrictEqual(r.comunes.map((c) => c.concepto), ["Planilla · Entrenadores", "Planilla · Oficina", "Proveedores Temporales · Maquina", "Servicios de oficina"]);
});

test("planilla P.E.: usa el Historial del detalle (costo real) cuando es la misma lista y no una planilla ajena", () => {
    const hoy = new Date(2026, 11, 6), cab = ["Link de Detalle  Fecha de Pago", "Alquiler Sucursales", "https://docs.google.com/spreadsheets/d/AAAAAAAAAAAAAAAAAAAAAAAAA/edit?gid=1 Clasificacion", "Noviembre (2026)", "Diciembre (2026)", "TOTAL"];
    const tab = { nombre: "1.Alquileres", filas: [cab, ["25", "Cristo", "Dueño Uno", "0", "1000", "1000"], ["25", "Mutualista", "Dueño Dos", "0", "-", "0"]] };
    const hist = [["Fecha de Pago", "Alquiler Sucursales", "Clasificacion", "Noviembre (2026)", "Diciembre (2026)", "TOTAL"], ["25", "Cristo", "Dueño Uno", "1000", "1000", "2000"], ["25", "Mutualista", "Dueño Dos", "700", "700", "1400"]];
    const ajena = [["Fecha de Pago", "Clasificacion", "Noviembre (2026)", "Diciembre (2026)"], ["7", "Sistema", "9000", "9000"]];
    assert.ok(/AAAAAAAA/.test(P.detalleDe(tab.filas)));
    const r = P.elegirPE(tab, [ajena, hist], SEDES.slice(0, 2), hoy);
    assert.strictEqual(r.real, true); assert.deepStrictEqual(r.filas.map((f) => f.monto), [1000, 700]);
    const r2 = P.elegirPE(tab, [ajena, []], SEDES.slice(0, 2), hoy);
    assert.strictEqual(r2.real, false); assert.deepStrictEqual(r2.filas.map((f) => f.monto), [1000]);
});
