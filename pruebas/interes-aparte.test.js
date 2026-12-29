"use strict";
/* Intereses de préstamos sin ningún pago anotado: aparte del gasto mensual (datos inventados). */
const test = require("node:test"), assert = require("node:assert");
const P = require("../dashboard/puntos-logica.js"), E = require("../dashboard/proyectado-logica.js"), T = require("../dashboard/tesoreria-logica.js");
const cab = ["N°", "Motivo", "Nombre y Apellido de Inversionista", " Inversion (USD)", " Inversion (Bs)", "Interes Anual", " Enero (2026)", " Febrero (2026)", " Total"];
const hoja = [cab, ["", "Interes Fijos", "", "$100,00", "3.600,00", "20%", "50,00", "", "50,00"],
    ["1", "", "Persona Uno", "", "1.200,00", "10%", "10,00", "", "10,00"], ["2", "", "Persona Dos", "", "2.400,00", "10%", "  -   ", "  -   ", "  -   "],
    ["3", "", "Persona Tres", "$100,00", "", "24%", "", "", "  -   "], ["4", "", "Persona Tres", "", "600,00", "24%", " 5,00 ", "", "5,00"],
    ["N°", "", "Nombre y Apellido de Inversionista", " Inversion (USD)", " Inversion (Bs)", "Interes Anual", " Enero (2026)", "", ""], ["1", "", "Persona Uno", "", "9,00", "1%", "", "", ""]];
test("se aparta solo el que no tiene nada anotado; un guion cuenta como anotado", () => {
    assert.deepStrictEqual(P.inversionistas(hoja).map((x) => x.sinPago), [false, false, true, false]);
    const sin = hoja.slice(0, 6).map((f) => f.slice(0, 6)); assert.ok(P.inversionistas(sin).every((x) => x.sinPago == null));
    const vacia = hoja.slice(0, 6).map((f, i) => i < 2 ? f : f.slice(0, 6).concat(["", "", ""])); assert.ok(P.inversionistas(vacia).every((x) => x.sinPago == null));
});
test("el interés apartado no está en el gasto, sigue debiéndose y sale en su lista", () => {
    const l = P.unirInversionistas([P.inversionistas(hoja)]), i = E.interesPrest(l, 10);
    assert.deepStrictEqual([i.mes, i.aparte.mes, i.aparte.lista.map((x) => x.n)], [42, 20, ["Persona Tres"]]);
    const D = E.pagoDeuda(l, 0, 10, i.mes); assert.strictEqual(D.deudaAntes, 5200); assert.strictEqual(D.lista.reduce((s, x) => s + x.interesMes, 0), 42);
    assert.strictEqual(E.pagoDeuda(l, 5200, 10, i.mes).ahorroMes, 42);
    assert.deepStrictEqual(T.interesMensual(l, 10), { mensual: 42, sinTc: 0, n: 4, aparte: 20 });
    assert.deepStrictEqual(P.cuotasInteres(l, "2026-12", 1).map((x) => Object.keys(x.cuotas).length), [1, 1, 0, 1]);
});
test("el mismo préstamo en dos pestañas: vale la que trae el calendario", () => {
    const det = [["Fecha", "Nombre y Apellido", "Inversion (USD)", "Inversion (Bs)", "Interes Anual"], ["1/1/2024", "Persona Tres", "$100,00", "", "24%"], ["1/1/2024", "Persona Uno", "", "1.200,00", "10%"], ["", "A", "", "1,00", "1%"], ["", "B", "", "1,00", "1%"], ["", "C", "", "1,00", "1%"]];
    const u = P.unirInversionistas([P.inversionistas(hoja), P.inversionistas(det)]);
    assert.strictEqual(u.filter((x) => x.sinPago).map((x) => x.acreedor).join(), "Persona Tres");
});
