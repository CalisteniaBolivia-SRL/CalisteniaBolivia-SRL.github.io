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

test("planilla P.E.: el detalle por sede separa alquiler, agua, luz e internet, y completa el alquiler que la planilla no trae", () => {
    const hoy = new Date(2026, 11, 8), cab = ["Link de Detalle  Fecha de Pago", "Servicio", "https://docs.google.com/x Clasificacion", "Noviembre (2026)", "Diciembre (2026)", "TOTAL"];
    const sedes = SEDES.slice(0, 2);
    const tabs = [
        { nombre: "1.Alquileres", filas: [cab, ["25", "Cristo", "Dueño Uno", "-", " 1.000,00 ", "1000"], ["25", "Mutualista", "Dueño Dos", "-", "-", "-"]] },
        { nombre: "2.Servicios Basicos", filas: [cab, ["", "Agua", "", "0", "30", "30"], ["", "Cristo", "AGUA 1", "0", "10", "10"], ["", "Mutualista", "AGUA 2", "0", "20", "20"], ["", "Luz", "", "0", "-", "-"], ["", "Oficina", "CRE 0", "0", "50", "50"], ["", "Mutualista", "CRE 3", "0", "100", "100"]] }
    ];
    const filas = P.filasPE(tabs, sedes, hoy);
    assert.deepStrictEqual(filas.filter((f) => f.sede === "mutualista").map((f) => f.sub), ["Agua", "Luz"]);
    const r = P.repartirPE(filas, sedes);
    assert.deepStrictEqual(r.sedes.mutualista.lineas, [{ rubro: "Agua", monto: 20 }, { rubro: "Luz", monto: 100 }]);
    assert.deepStrictEqual(r.sedes.cristo.lineas, [{ rubro: "Alquiler", monto: 1000 }, { rubro: "Agua", monto: 10 }]);
    /* a mano: solo donde la planilla no lo trae */
    const m = P.repartirPE(P.completarAlquiler(filas, sedes, { mutualista: { alquiler: 700 }, cristo: { alquiler: 9 } }, {}), sedes);
    assert.strictEqual(m.sedes.mutualista.directo, 820); assert.strictEqual(m.sedes.cristo.directo, 1010);
    assert.deepStrictEqual(m.sedes.mutualista.lineas[2], { rubro: "Alquiler", monto: 700, origen: "manual" });
    /* sin nada a mano: el último alquiler leído; la memoria solo guarda lo leído de la planilla */
    const a = P.repartirPE(P.completarAlquiler(filas, sedes, {}, { mutualista: { monto: 650, mes: "2026-11" } }), sedes);
    assert.deepStrictEqual(a.sedes.mutualista.lineas[2], { rubro: "Alquiler", monto: 650, origen: "anterior", mesRef: "2026-11" });
    assert.deepStrictEqual(P.memoriaAlquiler({ mutualista: { monto: 650, mes: "2026-11" } }, P.completarAlquiler(filas, sedes, { mutualista: { alquiler: 700 } }, {}), "2026-12"), { mutualista: { monto: 650, mes: "2026-11" }, cristo: { monto: 1000, mes: "2026-12" } });
});

test("planilla P.E.: sueldos con Historial por sucursal y área van a cada sede; una planilla ajena no se toma", () => {
    const hoy = new Date(2026, 11, 8), sedes = SEDES.slice(0, 2);
    const tab = { nombre: "3.Planilla Sueldo", filas: [["Link de Detalle  Fecha de Pago", "Servicio", "https://docs.google.com/x Clasificacion de Cuentas", "Noviembre (2026)", "Diciembre (2026)", "TOTAL"],
        ["25", "Planilla de Sueldo", "Oficina ", "100", "400", "500"], ["25", "Planilla de Sueldo", "Entrenadores ", "0", "600", "600"]] };
    const hist = [["Fecha de Pago", "Sucursal", "Área", "Noviembre (2026)", "Diciembre (2026)", "TOTAL"], ["25", "Cristo", "Entrenadores", "0", "350", "350"], ["25", "Mutualista", "Entrenadores", "0", "300", "300"], ["25", "Cristo", "ATC", "0", "50", "50"], ["25", "Oficina", "Oficina", "0", "400", "400"], ["", "", "TOTAL", "0", "1100", "1100"]];
    const ajena = [["Fecha de Pago", "Clasificacion de Cuentas", "Noviembre (2026)", "Diciembre (2026)"], ["7", "Sistema", "9000", "9000"], ["1", "Caja Chica", "0", "500"]];
    assert.strictEqual(P.elegirPE(tab, [ajena], sedes, hoy).real, false);
    const e = P.elegirPE(tab, [ajena, hist], sedes, hoy); assert.strictEqual(e.real, true);
    const r = P.repartirPE(e.filas, sedes);
    assert.deepStrictEqual(r.sedes.cristo.lineas, [{ rubro: "Sueldos", monto: 400 }]); assert.strictEqual(r.sedes.mutualista.directo, 300);
    assert.strictEqual(r.totalComun, 400); assert.strictEqual(r.total, 1100);
});

test("pestaña con varios enlaces arriba (sueldos): detallesDe los trae todos, sin repetir", () => {
    const u = (c) => "https://docs.google.com/spreadsheets/d/" + c.repeat(30) + "/edit?gid=0";
    const filas = [["Link de Detalle  Link Oficina Link Atc", "Servicio", u("A") + " " + u("B") + " " + u("C") + " " + u("A"), "Enero (2026)"], ["25", "Planilla de Sueldo", "Oficina", "100"]];
    assert.deepStrictEqual(P.detallesDe(filas).map((x) => x.slice(-30)), ["A".repeat(30), "B".repeat(30), "C".repeat(30)]);
    assert.deepStrictEqual(P.detallesDe([["Fecha", "Servicio"]]), []);
});
