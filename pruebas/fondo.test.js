/* Fondo de inversión: lectura de la planilla y cálculos. Datos inventados. */
const test = require("node:test");
const assert = require("node:assert");
const F = require("../dashboard/fondo-logica.js");

const fijos = [
    ["Nº", "Detalle interes ", "Fecha de pagos", "Fecha de inicio", "Nombre y Apellido", "Inversion ($U$)", "T/C", "Inversion (BS)", "Interes Anual", "Interes Trimestral", "Interes Mensual", "Fecha de pago de interes", "Noviembre (2026)", "Diciembre(2026)", "Total"],
    ["1", "Mensual", "10", "01/01/2025", "Prestamos Nº1 (Empresa Uno Srl-Obra)", "1000", "7", "", "0.12", "0.03", "0.01", "", "70", "70", "140"],
    ["2", "Trimestral", "15", "01/02/2024", "Persona Ana", "", "", "10000", "24%", "6%", "2%", "05/12/2026", "0", "", "0"],
    ["3", "Trimestral", "15", "01/03/2024", "Persona Beto (Nueva Inversion)", "", "", "", "", "", "", "", "", "300", "300"],
    ["", "", "", "", "Persona Ana (Garantia (100.000 ) (20.000))", "", "", "", "", "", "", "", "", "1800", ""],
    ["", "", "", "", "TOTAL", "1000", "", "10000", "", "", "", "670", "", "670", ""]
];
const devol = [
    ["Fecha", "Fecha de inicio", "Nombre y Apellido", "Saldo capital dolar ", "Saldo capital (Diciembre-2025)", "Interes Anual", "Interes Trimestral", "Interes Mensual ", "Gestion-2026"],
    ["", "", "", "", "", "", "", "", "Octubre (2026)"],
    ["15/01/2026", "01/01/2023", "Persona Ceci", "", "50000", "0.2", "0.05", "0.0167", "2500"]
];
const detalle = [
    ["", "Fecha de inicio", "Fecha de pago", "Nombre y Apellido", "Inversion ($u$)", "Inversion (Bs)", "Saldo capital (Diciembre-2024)"],
    ["REPROGAMADO", "01/01/2023", "15/01/2026", "Persona Ceci", "", "50000", "50000"]
];
const estudio = [["", "EQUIPOS"], ["", "CAPITAL", "1000"], ["", "INTERES + CAPITAL", "1200"], ["", "CUOTAS", "12"], ["", "TIEMPO", "12"], ["", "MENSUAL", "100"]];
const hoy = new Date(2026, 11, 20);

function datos() {
    return F.juntar([
        { tab: "Interes Fijos", tipo: "fijo", grilla: fijos },
        { tab: "Interes por devolucion capital", tipo: "devolucion", grilla: devol },
        { tab: "Devolucion de capital", tipo: "devolucion_detalle", grilla: detalle },
        { tab: "Hoja 21", tipo: "estudio", grilla: estudio },
        { tab: "Hoja 22", tipo: "estudio", grilla: estudio }
    ], { tc: 6.96, hoy });
}

test("lee números, tasas y fechas como las escribe la planilla", () => {
    assert.strictEqual(F.numero("350,000.00").n, 350000);
    assert.strictEqual(F.numero("1.234,5").n, 1234.5);
    assert.strictEqual(F.tasa("24%"), 0.24);
    assert.strictEqual(F.tasa("0.15"), 0.15);
    assert.strictEqual(F.fecha("30/02/2025"), "2025-02-28");
    assert.strictEqual(F.mesDe("noviembre(2025)"), "2025-11");
    assert.strictEqual(F.personaDe("Prestamos Nº1 (Empresa Uno Srl-Obra)").nombre, "Empresa Uno Srl");
});

test("arma las inversiones y reconoce pagado, atrasado y capital vencido", () => {
    const d = datos(), r = F.resumen(d.inversiones, { hoy, meses: 12 });
    const pres = d.inversiones.find((x) => x.tipo === "prestamo");
    assert.strictEqual(pres.capital, 7000);                     // USD 1000 × 7
    const ana = d.inversiones.find((x) => x.nombre === "Persona Ana");
    assert.strictEqual(ana.meses["2026-11"].pago, "2026-12-05");  // fecha de pago a la izquierda del mes
    const gar = d.inversiones.find((x) => /Garantia/.test(x.nombre));
    assert.strictEqual(gar.capital, 120000);                      // capital escrito en el nombre
    assert.ok(gar.tasaEstimada);
    assert.strictEqual(r.atrasado, 2570);
    assert.strictEqual(r.debeInteres, 2570 + 70 + 300);            // + diciembre (préstamo y Beto); la garantía sin «Total» no suma
    assert.strictEqual(F.numero("-9.6e-05").n, -0.000096);                        // nov. del préstamo (70) + oct. de la devolución (2500)
    assert.strictEqual(r.capVencido, 50000);
    assert.ok(d.inversiones.find((x) => x.tipo === "devolucion").reprogramado);
    assert.strictEqual(d.estudio.length, 1);                     // dos pestañas iguales cuentan una vez
});

test("proyecta pagos después de la planilla y ordena a quién sustituir", () => {
    const r = F.resumen(datos().inversiones, { hoy, meses: 12 });
    const ene = r.calendario.find((m) => m.k === "2027-01"), feb = r.calendario.find((m) => m.k === "2027-02");
    assert.strictEqual(Math.round(feb.interes), 70);             // solo el mensual: 7000 × 12 % ÷ 12
    assert.ok(ene.interes > feb.interes);                         // enero suma los trimestrales
    const s = F.sustitucion(r, 0.15, {});
    assert.strictEqual(s.ranking[0].nombre, "Persona Ceci");          // 50.000 al 20 % ahorra más que 10.000 al 24 %
    const s2 = F.sustitucion(r, 0.15, { [s.ranking[0].pkey]: 1 });
    assert.ok(s2.ahorro > 0 && s2.costoDespues < s2.costoAntes);
    assert.ok(F.recomendaciones(r, { objetivo: 0.15 }).some((x) => /vencido/.test(x.titulo)));
});

test("no toma otra pestaña cuando la pedida no existe", () => {
    assert.strictEqual(F.esDeTipo(devol, "fijo"), false);
    assert.strictEqual(F.esDeTipo(fijos, "fijo"), true);
});

test("devolución de capital: cuenta lo que falta devolver", () => {
    const det = [
        ["", "Fecha de inicio", "Fecha de pago", "Nombre y Apellido", "Inversion (Bs)", "Saldo Capital 31/12/2025", "Gestion-2026", "", "Total"],
        ["", "", "", "", "", "", "Enero (2026)", "Julio (2026)", ""],
        ["", "01/01/2023", "15/01/2026", "Persona Ceci", "50000", "80000", "20000", "10000", "50000"],
        ["", "01/01/2023", "15/03/2026", "Persona Dani", "9000", "9000", "9000", "", "0"]
    ];
    const dv = [devol[0], devol[1], devol[2], ["15/03/2026", "01/01/2023", "Persona Dani", "", "9000", "0.2", "0.05", "0.0167", "450"]];
    const d = F.juntar([{ tab: "Interes por devolucion capital", tipo: "devolucion", grilla: dv }, { tab: "Devolucion de capital", tipo: "devolucion_detalle", grilla: det }], { tc: 6.96, hoy });
    const ceci = d.inversiones.find((x) => x.nombre === "Persona Ceci"), dani = d.inversiones.find((x) => x.nombre === "Persona Dani");
    assert.strictEqual(ceci.capital, 50000); assert.strictEqual(ceci.devueltoTotal, 30000);
    assert.strictEqual(dani.capital, 0);                           // ya devuelto: no cuenta como capital…
    const r = F.resumen(d.inversiones, { hoy, meses: 12 });
    assert.strictEqual(r.capVencido, 50000);
    assert.ok(r.inversiones.includes(dani));                       // …pero sigue si debe intereses
});
