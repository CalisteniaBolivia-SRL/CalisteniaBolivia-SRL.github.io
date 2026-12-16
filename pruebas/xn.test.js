const test = require("node:test"); const assert = require("node:assert");
const X = require("../extreme/xn-logica.js");
const V = require("../extreme/xn-voz.js");

test("lotes: se saca primero lo que vence antes y avisa si no alcanza", () => {
  const lotes = [
    { id: "l3", cantidad: 5, vence: "2027-09-30", costo: 200 },
    { id: "l1", cantidad: 2, vence: "2027-03-31", costo: 180 },
    { id: "l2", cantidad: 0, vence: "2027-01-31", costo: 150 },
    { id: "l4", cantidad: 1, vence: "", costo: 210 }
  ];
  const r = X.tomarFEFO(lotes, 4);
  assert.deepStrictEqual(r.partes.map((p) => [p.id, p.cantidad]), [["l1", 2], ["l3", 2]]);
  assert.strictEqual(r.costo, 760);
  assert.strictEqual(r.falta, 0);
  assert.strictEqual(X.tomarFEFO(lotes, 10).falta, 2);
  assert.strictEqual(X.idLote("tienda1", "p9", "2027-03-31", 180.5), "tienda1_p9_2027-03-31_18050");
});

test("stock por sucursal y valor del inventario", () => {
  const s = X.stockPor([
    { sucursal: "almacen", producto: "a", cantidad: 10, costo: 100 },
    { sucursal: "almacen", producto: "a", cantidad: 5, costo: 120 },
    { sucursal: "t1", producto: "a", cantidad: 2, costo: 100 },
    { sucursal: "t1", producto: "b", cantidad: 0, costo: 50 }
  ]);
  assert.strictEqual(s.de("almacen", "a"), 15);
  assert.strictEqual(s.de("t1", "b"), 0);
  assert.strictEqual(s.producto.a, 17);
  assert.strictEqual(s.valor.almacen, 1600);
});

test("los gastos del ingreso (flete, aduana) se reparten en el costo según el valor", () => {
  const r = X.prorratear([{ cantidad: 10, costo: 100 }, { cantidad: 5, costo: 200 }], 400);
  assert.deepStrictEqual(r.map((i) => i.costo_final), [120, 240]);
  assert.deepStrictEqual(X.prorratear([{ cantidad: 2, costo: 0 }, { cantidad: 2, costo: 0 }], 40).map((i) => i.costo_final), [10, 10]);
});

test("venta con descuento en % o en Bs, costo y utilidad", () => {
  const items = [{ cantidad: 2, precio: 300, costo: 180 }, { cantidad: 1, precio: 150, costo: 90 }];
  assert.deepStrictEqual(X.totalVenta(items, { tipo: "%", valor: 10 }), { subtotal: 750, descuento: 75, total: 675, costo: 450, utilidad: 225, margen: 33.33 });
  assert.strictEqual(X.totalVenta(items, { tipo: "bs", valor: 50 }).total, 700);
  assert.strictEqual(X.totalVenta(items, { tipo: "bs", valor: 9999 }).total, 0);
  assert.strictEqual(X.totalVenta(items).descuento, 0);
});

test("club de puntos: Bs 500 = 500 puntos y aviso al llegar a la meta", () => {
  const cfg = { puntos: { por_bs: 1, meta: 10000, premio: "un shaker" } };
  assert.strictEqual(X.puntosDe(500, cfg), 500);
  assert.strictEqual(X.puntosDe(499.9, cfg), 499);
  const e = X.estadoPuntos(9500, cfg);
  assert.strictEqual(e.faltan, 500); assert.strictEqual(e.llego, false); assert.strictEqual(e.avance, 95);
  assert.strictEqual(X.estadoPuntos(10200, cfg).llego, true);
});

test("cuándo le toca volver a comprar", () => {
  const prods = [{ id: "a", duracion_dias: 30 }, { id: "b", duracion_dias: 60 }, { id: "c" }];
  assert.strictEqual(X.proximaRecompra("2026-12-01", [{ producto: "a", cantidad: 2 }, { producto: "b", cantidad: 1 }], prods), "2027-01-30");
  assert.strictEqual(X.proximaRecompra("2026-12-01", [{ producto: "c", cantidad: 1 }], prods, { seguimiento: { recompra_dias: 20 } }), "2026-12-21");
});

test("alertas de vencimiento con avisos configurables (6, 3 y 1 meses)", () => {
  const lotes = [
    { id: "x", producto: "a", sucursal: "t1", cantidad: 3, vence: "2026-12-10", costo: 10 },
    { id: "y", producto: "a", sucursal: "t1", cantidad: 1, vence: "2027-01-05" },
    { id: "z", producto: "b", sucursal: "almacen", cantidad: 4, vence: "2027-03-01" },
    { id: "w", producto: "b", sucursal: "almacen", cantidad: 4, vence: "2027-06-10" },
    { id: "v", producto: "c", sucursal: "almacen", cantidad: 4, vence: "2027-07-01" },
    { id: "u", producto: "c", sucursal: "almacen", cantidad: 0, vence: "2027-01-01" }
  ];
  const a = X.alertasVencimiento(lotes, "2026-12-15", [6, 3, 1]);
  assert.deepStrictEqual(a.map((x) => [x.lote, x.nivel]), [["x", 0], ["y", 1], ["z", 3], ["w", 6]]);
  assert.strictEqual(a[0].valor, 30);
  assert.deepStrictEqual(X.alertasVencimiento(lotes, "2026-12-15", [2]).map((x) => x.lote), ["x", "y"]);
});

test("mensajes listos y enlace de WhatsApp con el código de Bolivia", () => {
  assert.strictEqual(X.mensaje("Hola {nombre}, tenés {puntos} puntos.", { nombre: "Ana", puntos: 300 }), "Hola Ana, tenés 300 puntos.");
  assert.strictEqual(X.telefono("7 123-4567"), "59171234567");
  assert.strictEqual(X.telefono("12345"), "");
  assert.strictEqual(X.telefono("71234567"), "59171234567");
  assert.strictEqual(X.telefono("+591 71234567"), "59171234567");
  assert.ok(X.linkWhatsApp("71234567", "hola ana").startsWith("https://wa.me/59171234567?text=hola%20ana"));
  assert.strictEqual(X.linkWhatsApp("", "x"), "");
});

const CFG = { puntos: { meta: 1000, premio: "un shaker" }, seguimiento: { post_venta_dias: 3, recompra_aviso_dias: 3, reintento_dias: 2, max_reintentos: 2, inactivo_dias: 45 } };
const ana = { id: "c1", nombre: "Ana Pérez", telefono: "71234567", vendedor: "v@x.com", sucursal: "t1", puntos: 300, ultima_compra: "2026-12-10", ultima_venta: "vA", ultimo_producto: "My Way chocolate", proxima_recompra: "2027-01-09" };

test("seguimiento: el sistema arma solo la tarea de después de la venta, con el mensaje", () => {
  assert.strictEqual(X.tareasSeguimiento([ana], [], CFG, "2026-12-12", "v@x.com").length, 0);   // todavía no
  const t = X.tareasSeguimiento([ana], [], CFG, "2026-12-13", "v@x.com", { tiendas: { t1: "Equipetrol" }, vendedor: "Luis" });
  assert.strictEqual(t.length, 1);
  assert.strictEqual(t[0].tipo, "post_venta");
  assert.ok(t[0].mensaje.startsWith("Hola Ana, ¿cómo te va con My Way chocolate?"));
  assert.ok(t[0].mensaje.includes("Luis · Extreme Nutrition Equipetrol"));
  assert.ok(t[0].whatsapp.startsWith("https://wa.me/59171234567?text="));
  assert.strictEqual(X.tareasSeguimiento([ana], [], CFG, "2026-12-13", "otro@x.com").length, 0);   // solo sus clientes
});

test("seguimiento: si deja en visto, vuelve a los 2 días; si responde, se cierra", () => {
  const clave = "c1_pv_vA";
  const enviado = [{ clave, cliente: "c1", intento: 1, resultado: "enviado", dia: "2026-12-13" }];
  assert.strictEqual(X.tareasSeguimiento([ana], enviado, CFG, "2026-12-14").length, 0);
  const r = X.tareasSeguimiento([ana], enviado, CFG, "2026-12-15");
  assert.strictEqual(r[0].tipo, "reintento"); assert.strictEqual(r[0].intento, 2); assert.strictEqual(r[0].clave, clave);
  const respondio = enviado.concat([{ clave, cliente: "c1", intento: 2, resultado: "respondio", dia: "2026-12-15" }]);
  assert.strictEqual(X.tareasSeguimiento([ana], respondio, CFG, "2026-12-20").length, 0);
  // después de 2 reintentos sin respuesta, deja de insistir
  const tres = [1, 2, 3].map((n) => ({ clave, cliente: "c1", intento: n, resultado: "visto", dia: "2026-12-1" + (2 + n) }));
  assert.strictEqual(X.tareasSeguimiento([ana], tres, CFG, "2026-12-30").length, 0);
});

test("seguimiento: recompra, premio por puntos, cliente que no vuelve y sin molestar", () => {
  const r = X.tareasSeguimiento([ana], [{ clave: "c1_pv_vA", cliente: "c1", intento: 1, resultado: "respondio", dia: "2026-12-13" }], CFG, "2027-01-06");
  assert.strictEqual(r[0].tipo, "recompra");
  const rico = Object.assign({}, ana, { puntos: 1200 });
  const p = X.tareasSeguimiento([rico], [], CFG, "2026-12-13");
  assert.strictEqual(p[0].tipo, "premio");             // una sola tarea por cliente: la más importante
  assert.ok(p[0].mensaje.includes("1200 puntos") && p[0].mensaje.includes("un shaker"));
  const viejo = Object.assign({}, ana, { proxima_recompra: "2026-10-01", ultima_compra: "2026-09-01" });
  assert.strictEqual(X.tareasSeguimiento([viejo], [], CFG, "2026-11-20")[0].tipo, "inactivo");
  assert.strictEqual(X.tareasSeguimiento([Object.assign({}, ana, { no_molestar: true })], [], CFG, "2026-12-13").length, 0);
  assert.strictEqual(X.tareasSeguimiento([Object.assign({}, ana, { telefono: "" })], [], CFG, "2026-12-13").length, 0);
});

test("seguimiento: promociones y mensaje semanal configurables", () => {
  const camp = [{ id: "navidad", texto: "Hola {nombre}, 20% en proteínas hasta el 24.", desde: "2026-12-20", hasta: "2026-12-24" }];
  const listo = [{ clave: "c1_pv_vA", cliente: "c1", intento: 1, resultado: "respondio", dia: "2026-12-13" }];
  assert.strictEqual(X.tareasSeguimiento([ana], listo, CFG, "2026-12-19", null, { campanas: camp }).length, 0);
  const t = X.tareasSeguimiento([ana], listo, CFG, "2026-12-21", null, { campanas: camp });
  assert.strictEqual(t[0].tipo, "campana"); assert.strictEqual(t[0].mensaje, "Hola Ana, 20% en proteínas hasta el 24.");
  const sem = Object.assign({}, CFG, { seguimiento: Object.assign({}, CFG.seguimiento, { semanal: true }) });
  assert.strictEqual(X.tareasSeguimiento([ana], listo, sem, "2026-12-21")[0].tipo, "semanal");
  assert.strictEqual(X.tareasSeguimiento([ana], listo, sem, "2026-12-16").length, 0);   // le escribió hace menos de 7 días
});

test("resumen de ventas: último mes por sucursal, medio de pago y producto", () => {
  const ventas = [
    { dia: "2026-12-01", sucursal: "t1", pago: "efectivo", vendedor: "a", subtotal: 600, descuento: 0, total: 600, costo: 360, items: [{ producto: "p1", cantidad: 2, precio: 300, costo_total: 360 }] },
    { dia: "2026-12-02", sucursal: "t2", pago: "qr", vendedor: "b", subtotal: 200, descuento: 20, total: 180, costo: 100, items: [{ producto: "p2", cantidad: 1, precio: 200, costo_total: 100 }] },
    { dia: "2026-12-02", sucursal: "t2", pago: "qr", total: 999, anulada: true },
    { dia: "2026-10-01", sucursal: "t1", pago: "efectivo", total: 50, costo: 10 }
  ];
  const r = X.resumenVentas(ventas, "2026-11-15", "2026-12-15");
  assert.strictEqual(r.total, 780); assert.strictEqual(r.utilidad, 320); assert.strictEqual(r.cantidad, 2); assert.strictEqual(r.descuentos, 20);
  assert.strictEqual(r.porPago.qr.total, 180); assert.strictEqual(r.porSucursal.t1.utilidad, 240);
  assert.deepStrictEqual(r.top.map((x) => [x.producto, x.total]), [["p1", 600], ["p2", 180]]);
});

test("control diario del supervisor: efectivo vendido contra el depósito del banco", () => {
  const ventas = [
    { dia: "2026-12-14", sucursal: "t1", pago: "efectivo", total: 500 }, { dia: "2026-12-14", sucursal: "t1", pago: "efectivo", total: 250.5 },
    { dia: "2026-12-14", sucursal: "t1", pago: "tarjeta", total: 300 }, { dia: "2026-12-14", sucursal: "t2", pago: "efectivo", total: 80 },
    { dia: "2026-12-14", sucursal: "t1", pago: "efectivo", total: 90, anulada: true }
  ];
  const c = X.cierreDia(ventas, "t1", "2026-12-14", 700);
  assert.strictEqual(c.efectivo, 750.5); assert.strictEqual(c.tarjeta, 300); assert.strictEqual(c.diferencia, -50.5); assert.strictEqual(c.ok, false);
  assert.strictEqual(X.cierreDia(ventas, "t1", "2026-12-14", 750.5).ok, true);
  assert.strictEqual(X.cierreDia(ventas, "t1", "2026-12-14").deposito, null);
});

test("conteo de inventario: solo las diferencias", () => {
  assert.deepStrictEqual(X.diferenciasConteo({ a: 5, b: 3, c: 1 }, { a: 5, b: 1, d: 2, c: "" }),
    [{ producto: "b", sistema: 3, contado: 1, diferencia: -2 }, { producto: "d", sistema: 0, contado: 2, diferencia: 2 }]);
});

test("fechas: día de Bolivia y semanas", () => {
  assert.strictEqual(X.hoyBO(Date.UTC(2026, 11, 16, 2, 0)), "2026-12-15");   // 22:00 en Bolivia
  assert.strictEqual(X.sumarMeses("2026-08-31", 6), "2027-02-28");
  assert.strictEqual(X.semanaISO("2026-12-15"), "2026-S51");
});

test("dictado sin comas de la carga de cantidades", () => {
  assert.deepStrictEqual(V.leerCantidades("tengo 2 de my way chocolate 5 de gold standard vainilla"),
    [{ cantidad: 2, texto: "my way chocolate" }, { cantidad: 5, texto: "gold standard vainilla" }]);
});

test("el mensaje queda prolijo aunque falte el nombre del vendedor o de la tienda", () => {
  assert.strictEqual(X.mensaje("Hola {nombre}, escribime. {vendedor} · Extreme Nutrition {tienda}", { nombre: "Ana" }), "Hola Ana, escribime. Extreme Nutrition");
  const t = X.tareasSeguimiento([ana], [], CFG, "2026-12-13", null, { vendedores: { "v@x.com": "Luis" } });
  assert.ok(t[0].mensaje.includes("Luis · Extreme Nutrition"));
});
