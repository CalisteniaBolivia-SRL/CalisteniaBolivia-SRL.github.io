const test = require("node:test"); const assert = require("node:assert");
const P = require("../dashboard/promociones-logica.js");

const PAQ = [
  { descripcion: "PLAN MENSUAL", precio: 250, dias: 30, participantes: 1 },
  { descripcion: "PROMO 2 MESES X 380 BS", precio: 380, dias: 60, participantes: 1 },
  { descripcion: "PROMO DE LOCURA 2 PERSONAS", precio: 380, dias: 30, participantes: 2 },
  { descripcion: "PROMO NAVIDEÑO ACCESO A LAS 11 SUCURSALES", precio: 200, dias: 30, participantes: 1 }
];
let n = 0;
const v = (fecha, paquete, precio, ...clientes) => ({ key_paquete_venta: "v" + (++n), fecha: fecha + "T10:00:00", paquete, precio, sucursal: "Cristo", clientes: clientes.map((k) => ({ key_usuario: k })) });

test("precio por persona y por mes, días y personas por el nombre", () => {
  assert.strictEqual(P.precioPersonaMes(380, 60, 1), 190);
  assert.strictEqual(P.precioPersonaMes(380, 30, 2), 190);
  assert.strictEqual(P.duracion("PROMO DE LOCURA 2 MESES "), 60);
  assert.strictEqual(P.duracion("PLAN SEMANAL"), 7);
  assert.strictEqual(P.duracion("PLAN DIARIO"), 1);
  assert.strictEqual(P.personas("PLAN AMIGOS X3"), 3);
  assert.strictEqual(P.personas("COMBO DOS PERSONAS"), 2);
  assert.strictEqual(P.esBeca("BECA POR 1 MES", 0), true);
  assert.strictEqual(P.esBeca("PLAN MENSUAL", 250), false);
});

test("el precio normal sale del Plan Mensual más vendido", () => {
  assert.strictEqual(P.precioNormal([v("2026-12-01", "PLAN MENSUAL", 250, "a"), v("2026-12-02", "PLAN MENSUAL", 250, "b"), v("2026-12-02", "Plan Mensual", 230, "c")], PAQ), 250);
  assert.strictEqual(P.precioNormal([], PAQ), 250);
});

test("nuevo, recuperado y ya cliente", () => {
  n = 0;
  const ventas = [
    v("2026-09-01", "PLAN MENSUAL", 250, "recup"),            // vence 01/10; compra la promo el 01/12: 61 días después
    v("2026-11-10", "PLAN MENSUAL", 250, "ya"),               // vence 10/12; compra la promo el 01/12: estaba vigente
    v("2026-10-20", "PLAN MENSUAL", 250, "justo"),            // vence 19/11; compra el 19/12: 30 días después = ya cliente
    v("2025-10-01", "PLAN MENSUAL", 250, "viejo"),            // hace más de un año: cuenta como nuevo
    v("2026-12-01", "PROMO NAVIDEÑO ACCESO A LAS 11 SUCURSALES", 200, "nuevo"),
    v("2026-12-01", "PROMO NAVIDEÑO ACCESO A LAS 11 SUCURSALES", 200, "recup"),
    v("2026-12-01", "PROMO NAVIDEÑO ACCESO A LAS 11 SUCURSALES", 200, "ya"),
    v("2026-12-19", "PROMO NAVIDEÑO ACCESO A LAS 11 SUCURSALES", 200, "justo"),
    v("2026-12-01", "PROMO NAVIDEÑO ACCESO A LAS 11 SUCURSALES", 200, "viejo")
  ];
  const r = P.analizar(ventas, PAQ, { desde: "2026-12-01", hasta: "2026-12-31", hoy: "2026-12-20" });
  const g = r.filas.find((f) => f.paquete.startsWith("PROMO NAVIDE"));
  assert.deepStrictEqual([g.nuevo, g.recuperado, g.ya_cliente], [2, 1, 2]);
  assert.strictEqual(g.ventas, 5);
  assert.strictEqual(g.vendido, 1000);
  assert.strictEqual(g.promo, true);
  assert.ok(Math.abs(g.descuento - 0.2) < 1e-9);
  // regalado: 2 ya clientes × (250 − 200) × 1 mes
  assert.strictEqual(g.regalado, 100);
  assert.strictEqual(r.precioNormal, 250);
});

test("una venta de 2 personas cuenta una venta y dos personas, cada una con su historia", () => {
  n = 0;
  const ventas = [v("2026-11-20", "PLAN MENSUAL", 250, "a"), v("2026-12-05", "PROMO DE LOCURA 2 PERSONAS", 380, "a", "b")];
  const r = P.analizar(ventas, PAQ, { desde: "2026-12-01", hasta: "2026-12-31", hoy: "2026-12-20" });
  const g = r.filas.find((f) => f.paquete === "PROMO DE LOCURA 2 PERSONAS");
  assert.deepStrictEqual([g.ventas, g.personas, g.vendido, g.ya_cliente, g.nuevo], [1, 2, 380, 1, 1]);
  assert.strictEqual(g.ppm, 190);
  assert.strictEqual(g.regalado, 60);
});

test("renovación: a precio normal, con otra promo, no renovó y todavía vigente", () => {
  n = 0;
  const ventas = [
    v("2026-09-01", "PROMO NAVIDEÑO ACCESO A LAS 11 SUCURSALES", 200, "normal"), v("2026-10-05", "PLAN MENSUAL", 250, "normal"),
    v("2026-09-01", "PROMO NAVIDEÑO ACCESO A LAS 11 SUCURSALES", 200, "otra"), v("2026-10-01", "PROMO 2 MESES X 380 BS", 380, "otra"),
    v("2026-09-01", "PROMO NAVIDEÑO ACCESO A LAS 11 SUCURSALES", 200, "nada"),
    v("2026-09-01", "PROMO NAVIDEÑO ACCESO A LAS 11 SUCURSALES", 200, "tarde"), v("2026-11-15", "PLAN MENSUAL", 250, "tarde"),
    v("2026-09-25", "PROMO NAVIDEÑO ACCESO A LAS 11 SUCURSALES", 200, "vig")
  ];
  const r = P.analizar(ventas, PAQ, { desde: "2026-09-01", hasta: "2026-09-30", hoy: "2026-11-20" });
  const g = r.filas.find((f) => f.paquete.startsWith("PROMO NAVIDE"));
  assert.deepStrictEqual([g.renovo_normal, g.renovo_promo, g.no_renovo, g.vigente], [1, 1, 2, 1]);
  assert.strictEqual(g.medibles, 4);
});

test("semáforo", () => {
  const base = { promo: true, beca: false, personas: 20, nuevo: 0, recuperado: 0, ya_cliente: 0, renovo_normal: 0, renovo_promo: 0, no_renovo: 0, medibles: 0 };
  assert.strictEqual(P.semaforo(Object.assign({}, base, { nuevo: 12, ya_cliente: 8 })).color, "verde");
  assert.strictEqual(P.semaforo(Object.assign({}, base, { nuevo: 12, ya_cliente: 8, renovo_normal: 1, no_renovo: 9, medibles: 10 })).color, "rojo");
  assert.strictEqual(P.semaforo(Object.assign({}, base, { nuevo: 4, ya_cliente: 16 })).color, "rojo");
  assert.strictEqual(P.semaforo(Object.assign({}, base, { nuevo: 8, ya_cliente: 12 })).color, "amarillo");
  assert.strictEqual(P.semaforo(Object.assign({}, base, { personas: 5, nuevo: 5 })).texto, "Pocos datos");
  assert.strictEqual(P.semaforo(Object.assign({}, base, { promo: false })).texto, "Precio normal");
  assert.strictEqual(P.semaforo(Object.assign({}, base, { beca: true })).texto, "Beca o cortesía");
});

test("filtro por sucursal, precio normal y becas fuera de las promos", () => {
  n = 0;
  const ventas = [v("2026-12-02", "PLAN MENSUAL", 250, "a"), v("2026-12-02", "BECA POR 1 MES", 0, "b"), Object.assign(v("2026-12-03", "PROMO 2 MESES X 380 BS", 380, "c"), { sucursal: "Sur" })];
  const r = P.analizar(ventas, PAQ, { desde: "2026-12-01", hasta: "2026-12-31", hoy: "2026-12-20" });
  assert.deepStrictEqual(r.sucursales, ["Cristo", "Sur"]);
  assert.strictEqual(r.filas.find((f) => f.paquete === "PLAN MENSUAL").promo, false);
  assert.strictEqual(r.filas.find((f) => f.paquete === "BECA POR 1 MES").beca, true);
  assert.strictEqual(r.totales.vendidoPromo, 380);
  const s = P.analizar(ventas, PAQ, { desde: "2026-12-01", hasta: "2026-12-31", hoy: "2026-12-20", sucursal: "Sur" });
  assert.deepStrictEqual(s.filas.map((f) => f.paquete), ["PROMO 2 MESES X 380 BS"]);
});

test("meses que hay que leer: 12 meses antes del período hasta hoy", () => {
  const m = P.mesesNecesarios("2026-09-20", "2026-12-18");
  assert.strictEqual(m[0], "2025-09");
  assert.strictEqual(m[m.length - 1], "2026-12");
  assert.strictEqual(m.length, 16);
  assert.strictEqual(P.finDeMes("2026-02"), "2026-02-28");
});

/* ---------- Qué se vende hoy en caja ---------- */
const caja = (descripcion, precio, dias, participantes, mas) => Object.assign({ descripcion, precio, dias, participantes, vendible_en_caja: true }, mas || {});

test("en caja: precio por persona y mes, descuento y gente que tiene que traer", () => {
  const E = P.enCaja([caja("PLAN MENSUAL", 200, 30, 1), caja("COMBO 2 PERSONAS", 300, 30, 2), caja("PLAN DIARIO", 20, 1, 1)], [], { hoy: "2026-12-24" });
  assert.strictEqual(E.precioNormal, 200);
  const c = E.filas[0];
  assert.strictEqual(c.paquete, "COMBO 2 PERSONAS"); assert.strictEqual(c.ppm, 150);
  assert.strictEqual(c.descuento, 0.25); assert.ok(Math.abs(c.necesita - 1 / 3) < 1e-9);
  assert.strictEqual(E.promos, 1); assert.strictEqual(E.sinMensual, false);
  const d = E.filas[2]; assert.strictEqual(d.corto, true); assert.strictEqual(d.promo, false);
});

test("en caja: solo lo vendible, sin becas ni repetir la misma fila", () => {
  const E = P.enCaja([caja("Plan A", 180, 30, 1), caja("Plan  A ", 180, 30, 1), caja("BECA 10 dias", 0, 10, 1), caja("Web", 180, 30, 1, { vendible_en_caja: false }), caja("Viejo", 180, 30, 1, { vendible_en_caja: null })], [], { hoy: "2026-12-24", precioNormal: 200 });
  assert.deepStrictEqual(E.filas.map((f) => f.paquete), ["Plan A"]);
  assert.strictEqual(E.sinMensual, true);
  assert.strictEqual(P.enCaja([], [], { hoy: "2026-12-24" }).sinMensual, false);
});

test("en caja: casi iguales y fuera de fecha", () => {
  const pq = [caja("PROMO NAVIDEÑA", 199, 30, 1), caja("PROMO NAVIDEÑO", 200, 30, 1), caja("OTRO", 220, 30, 1), caja("DOS MESES", 398, 60, 1)];
  const dic = P.enCaja(pq, [], { hoy: "2026-12-31", precioNormal: 250 }), ene = P.enCaja(pq, [], { hoy: "2027-01-01", precioNormal: 250 });
  assert.deepStrictEqual(dic.repetidos, [["PROMO NAVIDEÑA", "PROMO NAVIDEÑO"]]);
  assert.deepStrictEqual(dic.vencidas, []);
  assert.deepStrictEqual(ene.vencidas, ["PROMO NAVIDEÑA", "PROMO NAVIDEÑO"]);
});

test("en caja: ventas de los últimos 30 días y última venta", () => {
  const vs = [v("2026-11-24", "Plan A", 180, "a"), v("2026-11-25", "plan a ", 180, "b"), v("2026-12-20", "PLAN A", 180, "c"), v("2026-12-30", "Plan A", 180, "d")];
  const f = P.enCaja([caja("Plan A", 180, 30, 1)], vs, { hoy: "2026-12-24", precioNormal: 200 }).filas[0];
  assert.strictEqual(f.ventas30, 2); assert.strictEqual(f.ultima, "2026-12-20");
});
