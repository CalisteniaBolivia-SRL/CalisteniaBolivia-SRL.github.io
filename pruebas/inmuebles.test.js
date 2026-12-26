/* Inmobiliarias del grupo (Pavel Corp, S&P): cuotas, cobranza, ocupación, vencimientos y resultado por propiedad.
   Nombres y montos inventados. */
const test = require("node:test"), assert = require("node:assert");
const I = require("../dashboard/inmuebles-logica.js");

function datos() {
    return {
        propiedades: [{ id: "p1", nombre: "Plaza Uno", tenencia: "alquilada", costoAlquiler: 3000, costoFijo: 500, finTenencia: "2027-02-28" }, { id: "p2", nombre: "Casa Dos", tenencia: "propia", costoFijo: 200 }],
        unidades: [{ id: "u1", propiedad: "p1", nombre: "Local 1", m2: 40, rentaLista: 2500 }, { id: "u2", propiedad: "p1", nombre: "Local 2", m2: 60, rentaLista: 3000 }, { id: "u3", propiedad: "p2", nombre: "Casa Dos", m2: 120, rentaLista: 4000 }],
        contratos: [
            { id: "c1", unidad: "u1", inquilino: "Inquilino A", monto: 2500, moneda: "local", diaPago: 5, inicio: "2026-01-01", fin: "2027-01-31" },
            { id: "c2", unidad: "u3", inquilino: "Inquilino B", monto: 600, moneda: "USD", diaPago: 31, inicio: "2026-10-15", fin: "" },
            { id: "c3", unidad: "u2", inquilino: "Inquilino C", monto: 3000, moneda: "local", diaPago: 10, inicio: "2025-01-01", fin: "2026-09-30", estado: "terminado", terminado: "2026-09-30" }],
        cobros: [{ id: "k1", contrato: "c1", mes: "2026-12", monto: 1000, fecha: "2026-12-03" }, { id: "k2", contrato: "c1", mes: "2026-11", monto: 2500, fecha: "2026-11-04" }, { id: "k3", contrato: "c2", mes: "2026-11", monto: 600, fecha: "2026-11-28" }]
    };
}
const HOY = "2026-12-09";

test("las empresas inmobiliarias existen, cada una con su país, moneda y rubro", () => {
    assert.deepStrictEqual(Object.keys(I.EMPRESAS), ["pavel-bo", "pavel-py", "sp-py", "sp-bo"]);
    const b = I.empresa("sp-bo"); assert.deepStrictEqual([b.pais, b.moneda, b.rubro, b.buscador, I.empresa("sp-py").buscador], ["bolivia", "Bs", "plazas", "bo", "py"]);
    assert.strictEqual(I.empresa("pavel-bo").moneda, "Bs"); assert.strictEqual(I.empresa("pavel-py").moneda, "Gs");
    assert.strictEqual(I.empresa("sp-py").rubro, "plazas"); assert.strictEqual(I.textos(I.empresa("sp-py")).unidades, "Locales");
    assert.strictEqual(I.textos(I.empresa("pavel-bo")).propiedades, "Inmuebles"); assert.strictEqual(I.empresa("otra"), null);
});
test("cuotas del mes: parcial que ya venció es atrasado; día 31 cae en el último día; terminado no entra", () => {
    const q = I.cuotasMes(datos(), "2026-12", HOY);
    assert.deepStrictEqual(q.map((x) => [x.inquilino, x.debe, x.cobrado, x.saldo, x.vence, x.estado]), [["Inquilino A", 2500, 1000, 1500, "2026-12-05", "atrasado"], ["Inquilino B", 600, 0, 600, "2026-12-31", "pendiente"]]);
    assert.strictEqual(q[0].diasAtraso, 4);
    assert.strictEqual(I.vence({ diaPago: 31 }, "2026-02"), "2026-02-28");
    /* el contrato terminado en septiembre sí se cobra en septiembre, no en octubre */
    assert.strictEqual(I.cuotasMes(datos(), "2026-09", HOY).some((x) => x.inquilino === "Inquilino C"), true);
    assert.strictEqual(I.cuotasMes(datos(), "2026-10", HOY).some((x) => x.inquilino === "Inquilino C"), false);
});
test("atrasados de meses anteriores: lo que no se cobró", () => {
    const a = I.atrasados(datos(), HOY, 3);
    /* B: octubre sin cobrar (USD); A: octubre y septiembre sin cobrar; C: septiembre sin cobrar */
    assert.deepStrictEqual(a.map((x) => x.mes + " " + x.inquilino + " " + x.saldo + " " + x.moneda).sort(), ["2026-09 Inquilino A 2500 local", "2026-09 Inquilino C 3000 local", "2026-10 Inquilino A 2500 local", "2026-10 Inquilino B 600 USD"]);
});
test("ocupación: por unidades y por metros; renta que se pierde por lo vacío", () => {
    const o = I.ocupacion(datos(), HOY);
    assert.deepStrictEqual([o.total, o.ocupadas, o.vacias, o.pct, o.m2, o.m2Ocupados, o.rentaPerdida], [3, 2, 1, 67, 220, 160, 3000]);
    assert.strictEqual(o.unidades.filter((u) => !u.ocupada)[0].nombre, "Local 2");
});
test("resumen: dólares aparte, porcentaje cobrado, costo y margen", () => {
    const r = I.resumen(datos(), HOY);
    assert.deepStrictEqual(r.contratado, { local: 2500, usd: 600 }); assert.deepStrictEqual(r.cobrado, { local: 1000, usd: 0 });
    assert.deepStrictEqual(r.porCobrar, { local: 1500, usd: 600 });
    assert.strictEqual(r.pctCobrado, 40); assert.strictEqual(r.costo, 3700); assert.strictEqual(r.margen, -1200);
    assert.strictEqual(r.morosos, 3);   // A, B y C deben algo vencido
    assert.strictEqual(I.bolsaTexto(r.contratado, "Gs"), "Gs 2.500 + USD 600");
});
test("resultado por propiedad: la plaza alquilada descuenta lo que pagamos al dueño", () => {
    const p = I.porPropiedad(datos(), HOY), uno = p.filter((x) => x.nombre === "Plaza Uno")[0], dos = p.filter((x) => x.nombre === "Casa Dos")[0];
    assert.deepStrictEqual([uno.tenencia, uno.unidades, uno.ocupadas, uno.pct, uno.renta, uno.costo, uno.margen], ["alquilada", 2, 1, 50, 2500, 3500, -1000]);
    assert.deepStrictEqual([dos.tenencia, dos.renta, dos.rentaUsd, dos.costo], ["propia", 0, 600, 200]);
});
test("vencimientos: contratos que terminan en 90 días y nuestro contrato con el dueño", () => {
    const v = I.porVencer(datos(), HOY, 90);
    assert.deepStrictEqual(v.map((x) => [x.tipo, x.propiedad, x.fin, x.faltan]), [["contrato", "Plaza Uno", "2027-01-31", 53], ["tenencia", "Plaza Uno", "2027-02-28", 81]]);
    assert.strictEqual(I.porVencer({ contratos: [{ id: "x", unidad: "u", inquilino: "Z", inicio: "2025-01-01", fin: "2026-11-30" }] }, HOY)[0].vencido, true);
});
test("validar: no deja dos contratos activos sobre la misma unidad ni datos incompletos", () => {
    const d = datos();
    assert.match(I.validar("contrato", { unidad: "u1", inquilino: "Otro", monto: 100, inicio: "2026-06-01", diaPago: 5 }, d), /ya tiene un contrato activo/);
    assert.strictEqual(I.validar("contrato", { unidad: "u2", inquilino: "Otro", monto: 100, inicio: "2026-12-01", diaPago: 5 }, d), "");   // el anterior está terminado
    assert.strictEqual(I.validar("contrato", { id: "c1", unidad: "u1", inquilino: "Inquilino A", monto: 2600, inicio: "2026-01-01", fin: "2027-01-31", diaPago: 5 }, d), "");   // editar el mismo
    assert.match(I.validar("contrato", { unidad: "u2", inquilino: "X", monto: 100, inicio: "2026-12-01", fin: "2026-01-01", diaPago: 5 }, d), /anterior al inicio/);
    assert.match(I.validar("propiedad", { nombre: "P", tenencia: "alquilada" }), /cuánto pagamos/);
    assert.strictEqual(I.validar("propiedad", { nombre: "P", tenencia: "propia" }), "");
    assert.match(I.validar("cobro", { contrato: "c1", mes: "2026-12", monto: 0, fecha: "2026-12-09" }), /monto/);
    assert.match(I.validar("unidad", { nombre: "L" }), /pertenece/);
});
