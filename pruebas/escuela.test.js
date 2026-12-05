const test = require("node:test"), assert = require("node:assert");
const L = require("../dashboard/escuela-logica.js"), C = require("../dashboard/escuela-contenido.js");

test("familia: cada producto real cae en su parte del manual", () => {
    const f = (descripcion, extra) => L.familia(Object.assign({ descripcion, precio: 100 }, extra));
    assert.equal(f("Plan Diario", { dias: 1 }), "pase");
    assert.equal(f("Plan Semanal", { dias: 7 }), "pase");
    assert.equal(f("Plan Total", { dias: 30 }), "mensual");
    assert.equal(f("Paquete Mensual Plus"), "mensual");
    assert.equal(f("Promo Fidelidad 3V", { dias: 30 }), "fidelidad");
    assert.equal(f("Promo Reactívate", { dias: 30 }), "reactivacion");
    assert.equal(f("Promo de Locura 2 personas", { dias: 30, participantes: 2 }), "duo");
    assert.equal(f("Paquete dupla"), "duo");
    assert.equal(f("Vip Semestral"), "largo");
    assert.equal(f("Trimestral"), "largo");
    assert.equal(f("Convenio Arrua kids"), "ninos");
    assert.equal(f("Convenio", { dias: 30 }), "convenio");
    assert.equal(f("Personalizado", { dias: 30 }), "personalizado");
    assert.equal(f("Creatina 300g"), "suplementos");
    assert.equal(f("Polera oficial"), "ropa");
    assert.equal(f("Black Friday"), "promos");
});
test("familia: lo que no se vende queda afuera", () => {
    ["borrar1", "PRUEBA", "pruebas alvaro No tocar", "Beca", "Caso Especial", "SALA 3"].forEach(n => assert.equal(L.familia({ descripcion: n, precio: 50 }), null, n));
    assert.equal(L.familia({ descripcion: "Plan Total", precio: 0 }), null);
});
test("limpiar: sin repetidos y con días deducidos", () => {
    const cat = L.limpiar([{ descripcion: "Plan Total", precio: 200, dias: 30 }, { descripcion: "plan  total", precio: 200, dias: 30 }, { descripcion: "Semestral", precio: 900 }, { descripcion: "PRUEBA", precio: 1 }]);
    assert.equal(cat.length, 2);
    assert.equal(cat.find(p => p.nombre === "Semestral").dias, 180);
});
test("cuentas: por día, pases que lo pagan y ahorro", () => {
    const cat = L.limpiar([{ descripcion: "Plan Diario", precio: 30, dias: 1 }, { descripcion: "Plan Total", precio: 300, dias: 30 }, { descripcion: "Semestral", precio: 1500, dias: 180 }, { descripcion: "Promo 2 personas", precio: 500, dias: 30, participantes: 2 }]);
    const ref = L.referencias(cat);
    assert.equal(ref.diario.precio, 30); assert.equal(ref.mensual.precio, 300);
    const m = L.cuentas(cat.find(p => p.nombre === "Plan Total"), ref);
    assert.equal(m.porDia, 10); assert.equal(m.pasesQueLoPagan, 10); assert.equal(m.ahorro, null);
    const s = L.cuentas(cat.find(p => p.nombre === "Semestral"), ref);
    assert.equal(s.meses, 6); assert.equal(s.ahorro, 300);
    assert.equal(L.cuentas(cat.find(p => p.personas === 2), ref).porPersona, 250);
});
test("nota y rellenar", () => {
    const n = L.nota(C.PRACTICA.map(q => q.correcta), C.PRACTICA);
    assert.equal(n.pct, 100); assert.ok(n.aprobado);
    assert.equal(L.nota([], C.PRACTICA).aprobado, false);
    assert.equal(L.rellenar("Hola {nombre}, soy {atc}", { atc: "Ana" }), "Hola ____, soy Ana");
});
test("contenido: cada familia del catálogo tiene su manual y nada trae precios", () => {
    const ids = C.FAMILIAS.map(f => f.id);
    ["suplementos", "cuidado", "ropa", "personalizado", "ninos", "convenio", "duo", "largo", "fidelidad", "reactivacion", "pase", "promos", "mensual"].forEach(f => assert.ok(ids.includes(f), f));
    C.SITUACIONES.forEach(s => { assert.ok(ids.includes(s.familia), s.id); if (s.luego) assert.ok(ids.includes(s.luego), s.id); });
    C.PRACTICA.forEach(q => assert.ok(q.correcta >= 0 && q.correcta < q.opciones.length));
    assert.ok(!/\b(Bs|Gs)\.? ?\d/.test(JSON.stringify(C)));
});
test("productos de caja del ERP: snacks, suplementos y ropa por nombre", () => {
    const T = { t1: 1 };
    const filas = L.deInventario([
        { descripcion: "Agua Dasani 500 ml", precio_venta: 5, key_tipo_producto: "t1" }, { descripcion: "Crokwhey Brigadeiro", precio_venta: 9, key_tipo_producto: "t1" },
        { descripcion: "Proteína Landerfit Vainilla", precio_venta: 90, key_tipo_producto: "t1" }, { descripcion: "Creatina Landerfit", precio_venta: 80, key_tipo_producto: "t1" },
        { descripcion: "Polera Mujer MM", precio_venta: 60, key_tipo_producto: "t1" }, { descripcion: "Plan Total", precio_venta: 300, key_tipo_producto: "otro" },
        { descripcion: "Dado de baja", precio_venta: 5, key_tipo_producto: "t1", estado: 0 }], T);
    const cat = L.limpiar(filas), f = n => cat.find(p => p.nombre === n).familia;
    assert.equal(cat.length, 5);
    assert.equal(f("Agua Dasani 500 ml"), "snacks"); assert.equal(f("Crokwhey Brigadeiro"), "snacks");
    assert.equal(f("Proteína Landerfit Vainilla"), "suplementos"); assert.equal(f("Creatina Landerfit"), "suplementos");
    assert.equal(f("Polera Mujer MM"), "ropa"); assert.ok(cat.every(p => p.tienda));
});
