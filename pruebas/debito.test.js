/* Débito automático: cálculo de contratos, cobros y atrasos (dashboard/debito-logica.js). Datos inventados. */
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../dashboard/debito-logica.js");

function venta(key, cliente, alta, entrada, cuota, pagadasHasta, extra) {
    const cuotas = [];
    for (let n = 1; n <= 12; n++) {
        const d = new Date(alta + "T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() + n - 1);
        const monto = n === 1 ? entrada : cuota, pagado = n <= pagadasHasta ? monto : 0;
        cuotas.push({ codigo: String(n), descripcion: "Cuota " + n + "/12 · Plan Fidelidad", estado: 1, fecha: d.toISOString().slice(0, 10) + "T00:00:00", monto, monto_base: monto, total_amortizado: pagado || null, total_amortizado_base: pagado || null, fecha_pago: pagado ? alta + "T10:00:00" : null });
    }
    return Object.assign({ key, estado: 1, state: "vendido", cliente: { razon_social: cliente, nit: "100" }, observacion: "Tienda web · Plan Fidelidad · 12 cuotas", detalle: [{ estado: 1, descripcion: "Plan Fidelidad Web (cuota 1 de " + entrada + ".00 y 11 cuotas de " + cuota + ".00)" }], cuotas }, extra || {});
}
const contrato = (k, f, monto) => ({ tipo: "venta", key_tipo_pago: "credito", estado: 1, key_compra_venta: k, fecha: f + "T15:00:00", monto, codigo_comprobante: "I-" + k });
const cobro = (k, f, monto, n, pt) => ({ tipo: "amortizacion_compra", key_tipo_pago: "banco", estado: 1, key: "c-" + k + n, key_compra_venta: k, fecha: f + "T15:00:01", monto, data: { pago_tarjeta: pt }, descripcion: "Ref: Cybersource 1 · Aut 00012" + n + " · •••• 4321 · cuota " + n + "/12" });

test("nombre del plan, tarjeta y número de cuota", () => {
    assert.equal(L.tarjeta("Ref · •••• 2701 · cuota 1/12"), "2701");
    assert.deepEqual(L.cuotaDe("… · cuota 3/12"), { n: 3, de: 12 });
    assert.equal(L.nombrePlan(venta("a", "X", "2026-12-01", 10, 199, 1)), "Plan Fidelidad Web");
    assert.ok(L.esPrueba("Pago de prueba (sandbox), sin dinero real"));
    assert.ok(!L.esPrueba("Compra duplicada"));
});

test("contrato nuevo: solo entró la entrada, el resto es por cobrar y el próximo débito es en un mes", () => {
    const movs = [contrato("a", "2026-12-18", 2199), cobro("a", "2026-12-18", 10, 1, "p1")];
    const r = L.analizar(movs, { a: venta("a", "Cliente Uno", "2026-12-18", 10, 199, 1) }, "2026-12-19");
    const c = r.contratos[0];
    assert.equal(c.estado, "al_dia");
    assert.equal(c.pagadas, 1);
    assert.equal(c.proxima.vence, "2027-01-18");
    assert.equal(c.tarjeta, "4321");
    assert.equal(r.totales.contratado, 2199);
    assert.equal(r.totales.cobrado, 10);
    assert.equal(r.totales.entradas, 10);
    assert.equal(r.totales.porCobrar, 2189);
    assert.equal(r.totales.sinCobrar, 2189);
    assert.equal(r.totales.mensual, 199);
    assert.equal(r.totales.exito, null);          // todavía no venció ningún débito
    assert.equal(r.totales.proximoDebito, "2027-01-18");
    assert.equal(r.cobros.length, 1);
});

test("débito cobrado y débito rechazado: éxito, atraso y lista de atrasados", () => {
    const movs = [contrato("a", "2026-10-05", 2199), contrato("b", "2026-10-07", 2199)];
    const ventas = { a: venta("a", "Paga Bien", "2026-10-05", 10, 199, 3), b: venta("b", "Debe Uno", "2026-10-07", 10, 199, 2) };
    const r = L.analizar(movs, ventas, "2026-12-19");
    const a = r.contratos.find((c) => c.key === "a"), b = r.contratos.find((c) => c.key === "b");
    assert.equal(a.estado, "al_dia");
    assert.equal(b.estado, "atrasado");
    assert.equal(b.diasAtraso, 12);               // cuota 3 vencía el 07/12
    assert.equal(b.vencido, 199);
    assert.equal(r.totales.atrasados, 1);
    assert.equal(r.totales.debitosVencidos, 4);   // cuotas 2 y 3 de cada uno
    assert.equal(r.totales.debitosOk, 3);
    assert.equal(r.totales.exito, 0.75);
    assert.equal(r.atrasos.length, 1);
    assert.equal(r.atrasos[0].n, 3);
    assert.equal(r.totales.mes.cuotas, 2);        // diciembre: cuota 3 de cada uno
    assert.equal(r.totales.mes.esperado, 398);
    assert.equal(r.totales.mes.cobrado, 199);
    assert.equal(r.totales.mes.pendiente, 199);
});

test("contratos anulados: duplicados y pruebas no cuentan, y su cobro anulado tampoco", () => {
    const movs = [
        contrato("a", "2026-12-01", 2199), cobro("a", "2026-12-01", 10, 1, "p1"),
        contrato("d", "2026-12-01", 2199), cobro("d", "2026-12-01", 10, 1, "p2"),
        { tipo: "anulacion_venta", key_tipo_pago: "credito", key_compra_venta: "d", estado: 1, datos_anulacion: { motivo: "Compra duplicada" } },
        { tipo: "anulacion_venta", key_tipo_pago: "banco", key_compra_venta: "d", estado: 1, data: { pago_tarjeta: "p2" }, descripcion: "ANULACION: x" },
        contrato("t", "2026-11-07", 2388),
        { tipo: "anulacion_venta", key_tipo_pago: "credito", key_compra_venta: "t", estado: 1, datos_anulacion: { motivo: "Pago de prueba (sandbox), sin dinero real" } }
    ];
    const ventas = { a: venta("a", "Vale", "2026-12-01", 10, 199, 1), d: venta("d", "Duplicado", "2026-12-01", 10, 199, 1), t: venta("t", "Prueba", "2026-11-07", 199, 199, 1) };
    const r = L.analizar(movs, ventas, "2026-12-19");
    assert.equal(r.totales.contratos, 1);
    assert.equal(r.totales.anulados, 1);
    assert.equal(r.totales.pruebas, 1);
    assert.equal(r.totales.contratado, 2199);
    assert.equal(r.cobros.length, 1);
    assert.equal(r.contratos.find((c) => c.key === "t").prueba, true);
});

test("próximos 30 días y calendario por mes", () => {
    const movs = [contrato("a", "2026-12-10", 2199), contrato("b", "2026-12-28", 2768)];
    const ventas = { a: venta("a", "Uno", "2026-12-10", 10, 199, 1), b: venta("b", "Dos", "2026-11-28", 29, 249, 1) };
    const r = L.analizar(movs, ventas, "2026-12-19");
    assert.deepEqual(r.proximos.map((p) => [p.cliente, p.vence, p.monto]), [["Dos", "2026-12-28", 249], ["Uno", "2027-01-10", 199]]);
    const ene = r.calendario.find((m) => m.mes === "2027-01");
    assert.equal(ene.cuotas, 2);
    assert.equal(ene.esperado, 448);
    assert.equal(r.totales.mensual, 448);
});

test("contrato pagado entero queda terminado y sin venta del ERP no se inventa estado", () => {
    const r = L.analizar([contrato("a", "2025-12-01", 2199), contrato("z", "2026-12-01", 2199)], { a: venta("a", "Listo", "2025-12-01", 10, 199, 12) }, "2026-12-19");
    assert.equal(r.contratos.find((c) => c.key === "a").estado, "terminado");
    assert.equal(r.contratos.find((c) => c.key === "z").estado, "sin_detalle");
    assert.equal(r.totales.activos, 1);
});
