const test = require("node:test");
const assert = require("node:assert");
const H = require("../dashboard/hybrid-logica.js");

test("modelo: arranca vacío, sin ningún número cargado", () => {
    const m = H.modelo(null);
    H.CAMPOS.forEach(k => assert.equal(m[k], 0, k));
    assert.equal(m.equipos.length, 0); assert.equal(m.moneda, "USD"); assert.ok(H.vacio(m));
    assert.equal(H.modelo({ moneda: "Bs" }).moneda, "Bs");
    assert.ok(!H.vacio(H.modelo({ socios: 10 })));
    const p = H.proyeccion(m, 10);
    assert.equal(p.total.resultado, 0); assert.equal(p.sedes, 0);
    assert.equal(H.sede(m).recupera, null);
});

test("paquete: suma lo que paga el franquiciado, lo que cuesta y el margen", () => {
    const m = H.modelo({ equipos: [{ nombre: "Máquina A", cantidad: 2, costo: 1000, precio: 1500 }, { nombre: "Piso", cantidad: 100, costo: 10, precio: 20 }, { nombre: "  ", cantidad: 1, costo: 1, precio: 1 }] });
    const p = H.paquete(m);
    assert.equal(p.items.length, 2);
    assert.equal(p.venta, 5000); assert.equal(p.costo, 3000); assert.equal(p.ganancia, 2000); assert.equal(p.margen, 40);
});

test("aplicar ganancia: el precio queda en costo + el porcentaje", () => {
    const m = H.aplicarMargen(H.modelo({ margen_equipos: 25, equipos: [{ nombre: "Máquina A", cantidad: 1, costo: 1000, precio: 0 }] }));
    assert.equal(m.equipos[0].precio, 1250);
});

test("la sede por mes: ingresos, gastos, lo que paga a la central y lo que le queda", () => {
    const m = H.modelo({ socios: 200, cuota_socio: 50, otros_ing: 1000, alquiler: 2000, sueldos: 3000, servicios: 500, otros_gastos: 500, regalia: 10, marketing: 2, adm: 5, sistema: 100,
        cuota: 20000, capacitacion: 2000, equipos: [{ nombre: "Paquete", cantidad: 1, costo: 30000, precio: 40000 }] });
    const s = H.sede(m);
    assert.equal(s.ingresos, 11000); assert.equal(s.gastos, 6000);
    assert.equal(s.regalia, 1100); assert.equal(s.marketing, 220); assert.equal(s.adm, 550); assert.equal(s.central, 1970);
    assert.equal(s.queda, 3030); assert.equal(s.inversion, 62000); assert.equal(s.recupera, 20.46);
    assert.equal(s.cobroMes, 1750);
});

test("por sede en 10 años: entrada + cobros + equipo inicial y un recambio", () => {
    const m = H.modelo({ socios: 100, cuota_socio: 100, regalia: 10, marketing: 2, cuota: 20000, recambio_anios: 7, recambio_pct: 50, equipos: [{ nombre: "Paquete", cantidad: 1, costo: 60000, precio: 80000 }] });
    const s = H.porSede(m, 10);
    assert.equal(s.cobros, 120000); assert.equal(s.marketing, 24000);
    assert.equal(s.recambios, 1); assert.equal(s.ventaEquipos, 120000); assert.equal(s.gananciaEquipos, 30000);
    assert.equal(s.total, 170000);
    assert.equal(H.porSede(m, 7).recambios, 0);
    assert.equal(H.porSede(H.modelo({ recambio_anios: 0 }), 10).recambios, 0);   // sin plazo cargado no hay recambio
});

test("proyección: aperturas, medio año de cobros y recambio al cumplirse el plazo", () => {
    const m = H.modelo({ socios: 100, cuota_socio: 100, cuota: 20000, regalia: 10, marketing: 2, recambio_anios: 3, recambio_pct: 100, sedes_hoy: 2, propias_hoy: 1, a1: 1,
        costo_central: 10000, costo_sede: 100, equipos: [{ nombre: "Paquete", cantidad: 1, costo: 60000, precio: 80000 }] });
    const p = H.proyeccion(m, 4), a = p.anios;
    assert.equal(a[0].sedes, 3); assert.equal(p.red, 4); assert.equal(a[0].ventasRed, 300000);
    assert.equal(a[0].cobros, 30000); assert.equal(a[0].marketing, 6000);
    assert.equal(a[0].equiposNuevos, 80000); assert.equal(a[0].recambio, 0); assert.equal(a[0].gananciaEquipos, 20000);
    assert.equal(a[0].costos, 13000);
    assert.equal(a[0].resultado, 20000 + 30000 + 20000 - 13000);
    assert.equal(a[2].renuevan, 2); assert.equal(a[2].recambio, 160000);
    assert.equal(a[3].renuevan, 1); assert.equal(a[3].recambio, 80000);
    assert.equal(p.total.ventaEquipos, 320000);
    assert.equal(p.total.resultado, a.reduce((s, x) => s + x.resultado, 0));
});
