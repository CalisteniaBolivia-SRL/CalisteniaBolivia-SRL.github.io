const test = require("node:test");
const assert = require("node:assert");
const H = require("../dashboard/hybrid-logica.js");

test("paquete: suma lo que paga el franquiciado, lo que cuesta y el margen", () => {
    const m = H.modelo({ equipos: [{ nombre: "Máquina A", cantidad: 2, costo: 1000, precio: 1500 }, { nombre: "Piso", cantidad: 100, costo: 10, precio: 20 }, { nombre: "  ", cantidad: 1, costo: 1, precio: 1 }] });
    const p = H.paquete(m);
    assert.equal(p.items.length, 2);
    assert.equal(p.venta, 5000); assert.equal(p.costo, 3000); assert.equal(p.ganancia, 2000); assert.equal(p.margen, 40);
});

test("modelo: sin datos usa los valores por defecto y el paquete de ejemplo", () => {
    const m = H.modelo(null);
    assert.equal(m.cuota, 25000); assert.equal(m.recambio_anios, 7); assert.equal(m.equipos.length, H.EQUIPOS.length);
    assert.equal(H.modelo({ recambio_anios: 0 }).recambio_anios, 1);
    assert.equal(H.modelo({ equipos: [] }).equipos.length, 0);
});

test("por sede: cuota + regalías + equipo inicial y un recambio a los 7 años", () => {
    const m = H.modelo({ ingresos: 10000, cuota: 20000, regalia: 10, marketing: 2, crec: 0, recambio_anios: 7, recambio_pct: 50, equipos: [{ nombre: "Paquete", cantidad: 1, costo: 60000, precio: 80000 }] });
    const s = H.porSede(m, 10);
    assert.equal(s.regalia, 120000); assert.equal(s.marketing, 24000);
    assert.equal(s.recambios, 1); assert.equal(s.ventaEquipos, 120000); assert.equal(s.gananciaEquipos, 30000);
    assert.equal(s.total, 170000);
    assert.equal(H.porSede(m, 7).recambios, 0);   // a los 7 años justos todavía no se cuenta el recambio
});

test("proyección: aperturas, medio año de regalías y recambio al cumplirse el plazo", () => {
    const m = H.modelo({ ingresos: 10000, cuota: 20000, regalia: 10, marketing: 2, crec: 0, recambio_anios: 3, recambio_pct: 100, sedes_hoy: 2, a1: 1, a2: 0, a3: 0, a4: 0, a5: 0, a6: 0,
        costo_central: 10000, costo_sede: 100, equipos: [{ nombre: "Paquete", cantidad: 1, costo: 60000, precio: 80000 }] });
    const p = H.proyeccion(m, 4), a = p.anios;
    assert.equal(a[0].sedes, 3); assert.equal(a[0].ventasRed, 300000);          // 2 sedes el año entero + 1 medio año
    assert.equal(a[0].regalia, 30000); assert.equal(a[0].marketing, 6000);
    assert.equal(a[0].equiposNuevos, 80000); assert.equal(a[0].recambio, 0); assert.equal(a[0].gananciaEquipos, 20000);
    assert.equal(a[0].costos, 13000);
    assert.equal(a[0].resultado, 20000 + 30000 + 20000 - 13000);                // el fondo de marketing no cuenta como ganancia
    assert.equal(a[2].renuevan, 2); assert.equal(a[2].recambio, 160000);        // año 3: renuevan las 2 que ya existían
    assert.equal(a[3].renuevan, 1); assert.equal(a[3].recambio, 80000);         // año 4: renueva la que abrió el año 1
    assert.equal(p.total.ventaEquipos, 320000);
    assert.equal(p.total.resultado, a.reduce((s, x) => s + x.resultado, 0));
});

test("ingresos reales por sede: promedio mensual, sin oficinas, en dólares al cambio", () => {
    const r = H.reales([{ grupo: "Sede Uno", total: 30000 }, { grupo: "Sede Dos ", total: 60000 }, { grupo: "OFICINA CENTRAL", total: 900 }, { grupo: "Sede Vacía", total: 0 }], 3, 10);
    assert.equal(r.n, 2);
    assert.equal(r.promedioLocal, 15000); assert.equal(r.promedio, 1500);
    assert.equal(r.mejor.nombre, "Sede Dos"); assert.equal(r.mejor.usd, 2000); assert.equal(r.peor.usd, 1000);
    assert.equal(H.reales([], 3, 10).promedio, null);
    assert.equal(H.reales([{ grupo: "Sede Uno", total: 30000 }], 3, 0).promedio, null);   // sin tipo de cambio no inventa dólares
});
