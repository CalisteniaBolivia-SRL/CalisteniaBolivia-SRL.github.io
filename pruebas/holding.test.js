const test = require("node:test"); const assert = require("node:assert");
const H = require("../dashboard/holding-logica.js");

test("solo el dueño", () => {
  assert.ok(H.esDueno("8f44fa04-0d56-453d-98a9-7af3fc13862d"));
  assert.ok(!H.esDueno("otro")); assert.ok(!H.esDueno(null));
});

test("periodos, mismo tramo y meses", () => {
  assert.deepStrictEqual(H.periodos("2026-12-04"), { hoy: "2026-12-04", ini: "2026-12-01", antIni: "2026-11-01", antHasta: "2026-11-04", antFin: "2026-11-30" });
  assert.equal(H.mismoDiaMesAnterior("2026-03-31"), "2026-02-28");
  assert.deepStrictEqual(H.mesesHasta("2026-02-10", 4), ["2025-11", "2025-12", "2026-01", "2026-02"]);
  assert.equal(H.nombreMes("2026-12"), "dic 26");
});

test("resumen: hoy, mes, variación, ticket y proyección", () => {
  const r = H.resumen({ "2026-12-01": 100, "2026-12-02": 100, "2026-12-03": 100, "2026-12-04": 20, "2026-11-01": 100, "2026-11-04": 100, "2026-11-20": 500 }, "2026-12-04");
  assert.equal(r.hoy, 20); assert.equal(r.mes, 320); assert.equal(r.ant, 200); assert.equal(r.antMes, 700);
  assert.equal(r.variacion, 60); assert.equal(r.proyeccion, 1120); assert.equal(r.metodoProy, "mes_pasado");
  const rl = H.resumen({ "2026-12-01": 100, "2026-12-02": 100, "2026-12-03": 100, "2026-12-04": 20 }, "2026-12-04");
  assert.equal(rl.proyeccion, 3100); assert.equal(rl.metodoProy, "ritmo");
  const r2 = H.resumen({ "2026-12-01": { t: 300, n: 3 }, "2026-12-02": { t: 100, n: 1 } }, "2026-12-02");
  assert.equal(r2.n, 4); assert.equal(r2.ticket, 100);
});

test("Paraguay: ventas del ERP con su tipo de producto", () => {
  const d = H.datosPy([{ ventas: { a: { f: "2026-12-04T10:00", it: "m1,2,10000;m2,1,250000;m9,1,5" }, b: { f: "2026-12-04", it: "m1,1,5", a: 1 } } }, null, { ventas: { c: { f: "2026-11-30", t: 7000 } } }],
    { m1: "1bf01e71-083c-446d-b09a-d7dc61a3d6e2", m2: "cdb00245-a58c-4149-9c3a-abe76cc5a28a" });
  assert.deepStrictEqual(d.dias["2026-12-04"], { t: 270005, n: 1, membresias: 250000, snacks: 20000, alquileres: 0, otros: 5 });
  assert.deepStrictEqual(d.meses, { "2026-12": 270005, "2026-11": 7000 });
  assert.equal(H.mezcla(d.dias, "2026-12-04").pct.membresias, 93);
});

test("Bolivia: paquetes + snacks/alquileres, meses y sucursales", () => {
  const d = H.datosBo({
    porDia: { filas: [{ grupo: "2026-12-01", total: 22660, ventas: 76 }, { grupo: "2026-12-02", total: 9407, ventas: 38 }] },
    snk: [{ ventas: { s1: { f: "2026-12-01T10:00", it: "m1,3,10;m2,1,250,2;m3,1,100,1" }, s2: { f: "2026-12-01", it: "m2,1,250,2" } } }],
    porMes: { filas: [{ grupo: "2026-11", total: 481091 }, { grupo: "2026-12", total: 32067 }] }, snackMeses: { "2026-11": { snacks: 900, alquileres: 100 } },
    sucMes: { filas: [{ grupo: "Cristo", total: 2000, ventas: 8 }, { grupo: "Busch", total: 3000, ventas: 9 }] }, sucAnt: { filas: [{ grupo: "Cristo ", total: 2500 }] } });
  assert.deepStrictEqual(d.dias["2026-12-01"], { t: 22790, n: 77, membresias: 22660, snacks: 30, alquileres: 100, otros: 0 });
  assert.equal(d.meses["2026-11"], 482091);
  assert.deepStrictEqual(d.sucursales.map((s) => [s.nombre, s.variacion]), [["Busch", null], ["Cristo", -20]]);
});

test("ERP: cobros de caja sin anuladas", () => {
  const d = H.datosErp([{ tipo: "venta", fecha_on: "2026-12-03T09:00", monto: 300, key_compra_venta: "v1" }, { tipo: "amortizacion", fecha_on: "2026-12-04", monto: -50, key_compra_venta: "v2" },
    { tipo: "venta", fecha_on: "2026-12-04", monto: 80, key_compra_venta: "v3" }, { tipo: "anulacion_venta", key_compra_venta: "v3" }, { tipo: "gasto", fecha_on: "2026-12-04", monto: 999 }]);
  assert.deepStrictEqual(H.soloTotales(d.dias), { "2026-12-03": 300, "2026-12-04": 50 });
  assert.equal(d.dias["2026-12-03"].n, 1);
});

test("grupo en dólares, series y escala", () => {
  const f = (moneda, dias, meses) => { const x = { empresa: { moneda, tz: "America/La_Paz" }, hoy: "2026-12-02", d: { dias, meses: meses || {} } }; x.r = H.resumen(dias, x.hoy); return x; };
  const filas = [f("BOB", { "2026-12-01": { t: 6960, n: 10 }, "2026-11-01": { t: 3480, n: 1 } }, { "2026-12": 6960, "2026-11": 6960 }),
    f("PYG", { "2026-12-02": { t: 7800000, n: 10 }, "2026-11-01": { t: 780000, n: 1 }, "2026-11-02": { t: 7020000, n: 1 } }), { empresa: { moneda: "PYG" }, r: null, d: null }];
  const t = H.consolidar(filas, { BOB: 6.96, PYG: 7800 });
  assert.equal(Math.round(t.mes), 2000); assert.equal(t.empresas, 2); assert.equal(t.variacion, 33); assert.equal(Math.round(t.ticket), 100);
  assert.equal(filas[0].peso, 50);
  const dias = H.serieDias(filas, { BOB: 6.96, PYG: 7800 }, "2026-12-02");
  assert.equal(dias.length, 2); assert.equal(Math.round(dias[1].total), 1000); assert.equal(dias[0].partes.length, 3);
  const ac = H.acumulados(filas, { BOB: 6.96, PYG: 7800 }, "2026-12-02");
  assert.equal(Math.round(ac.este[1].v), 2000); assert.equal(ac.ant.length, 30); assert.equal(Math.round(ac.ant[0].v), 600);
  const m = H.serieMeses(filas, { BOB: 6.96, PYG: 7800 }, "2026-12-02", 6);
  assert.equal(m.length, 6); assert.ok(m[5].enCurso); assert.equal(Math.round(m[4].total), 2000);
  assert.deepStrictEqual(H.escala(1730), { max: 2000, marcas: [0, 500, 1000, 1500, 2000] });
  assert.equal(H.plata(1234567, "PYG"), "Gs 1.234.567"); assert.equal(H.corto(12500), "12,5 mil");
});

test("cada día con su tipo de cambio, promedio y cierre del mes", () => {
  const c = { BOB: 6.96, PYG: 7800, tc: { "2026-11-03": { bo: 6.96, br: 10, py: 7000 }, "2026-11-28": { bo: 6.96, br: 12, py: 7200 }, "2026-12-01": { bo: 6.96, br: 12.5, py: 8000 } } };
  assert.equal(H.tasaDia("PYG", "2026-11-03", c).v, 7000);
  assert.deepStrictEqual(H.tasaDia("PYG", "2026-11-30", c), { v: 7200, fecha: "2026-11-28", origen: "banco" });   // domingo: el último publicado
  assert.equal(H.tasaDia("PYG", "2026-10-01", c).origen, "manual"); assert.equal(H.tasaDia("PYG", "2026-10-01", c).v, 7800);
  assert.equal(H.tasaDia("BOB", "2026-12-05", c).v, 12.5);
  assert.equal(H.tasaDia("BOB", "2026-12-05", Object.assign({}, c, { modo: "oficial" })).v, 6.96);
  assert.equal(H.tasaDia("USD", "2026-12-05", c).v, 1);
  const m = H.tasaMes("PYG", "2026-11", c); assert.equal(m.prom, 7100); assert.equal(m.cierre, 7200); assert.equal(m.n, 2);
  assert.equal(H.tasaMes("PYG", "2026-10", c).origen, "manual");
  assert.equal(H.aUsd(8000, "PYG", c, "2026-12-01"), 1); assert.equal(H.aUsd(7100, "PYG", c, "2026-11"), 1); assert.equal(H.aUsd(7800, "PYG", c), 1);
  assert.equal(H.brecha(c, "2026-12-05").pct, 79.6);
  assert.deepStrictEqual(H.unirTc([{ mes: "2026-12", dias: { "01": { py: 8000 }, x: 1 } }, null]), { "2026-12-01": { py: 8000 } });
});

test("efecto del tipo de cambio: el negocio crece igual en guaraníes y menos en dólares", () => {
  const c = { BOB: 6.96, PYG: 7800, tc: { "2026-11-01": { py: 7000 }, "2026-12-01": { py: 8000 } } };
  const dias = { "2026-11-01": { t: 7000000, n: 1 }, "2026-12-01": { t: 8000000, n: 1 } };
  const fila = { empresa: { moneda: "PYG", tz: "America/Asuncion" }, hoy: "2026-12-02", d: { dias, meses: {} } }; fila.r = H.resumen(dias, fila.hoy);
  const t = H.consolidar([fila], c);
  assert.equal(Math.round(fila.ru.mes), 1000); assert.equal(Math.round(fila.ru.ant), 1000);
  assert.equal(fila.fx.local, 14.3); assert.equal(fila.fx.usd, 0); assert.equal(fila.fx.efecto, -14.3);
  assert.equal(Math.round(fila.fx.monto), -143);   // a Gs 7.000 habrían sido USD 1.143
  assert.equal(t.variacion, 0); assert.equal(t.variacionSinCambio, 14);
  const mv = H.movimiento("PYG", c, "2026-12-02", 3);
  assert.equal(mv.hoy.v, 8000); assert.equal(mv.varPeriodo, 14.3); assert.equal(mv.meses.length, 3); assert.equal(mv.meses[1].cierre, 7000);
  assert.equal(Math.round(H.mesUsd(fila, "2026-11", c)), 1000);
});

test("Paraguay por sucursal", () => {
  const docs = [{ ventas: { a: { f: "2026-12-01T10:00", s: "s1", t: 100 }, b: { f: "2026-11-01T10:00", s: "s1", t: 50 }, c: { f: "2026-12-02T10:00", s: "s2", t: 30 }, d: { f: "2026-11-20T10:00", s: "s2", t: 999 }, e: { f: "2026-12-01T10:00", s: "s1", t: 5, a: 1 } } }];
  const d = H.datosPy(docs, {}, "2026-12-02", { s1: "Multiplaza" });
  assert.deepStrictEqual(d.sucursales.map((s) => [s.nombre, s.mes, s.ant, s.n, s.variacion]), [["Multiplaza", 100, 50, 1, 100], ["Sucursal sin nombre", 30, 0, 1, null]]);
  assert.equal(H.datosPy(docs, {}).sucursales, null);
});

test("retención y bajas del Resumen", () => {
    assert.deepEqual(H.retencion(900, 100), { activos: 900, bajas: 100, pct: 90 });
    assert.equal(H.retencion(0, 0), null);
    const docs = [{ ventas: {
        a: { f: "2026-11-20", cl: "c1", dm: 30 },                      // vence 20/12: activo
        b: { f: "2026-10-20", cl: "c2", dm: 30 },                      // venció 19/11 y no renovó: baja
        c: { f: "2026-10-01", cl: "c3", dm: 30 }, d: { f: "2026-11-25", cl: "c3", dm: 30 },   // renovó: activo
        e: { f: "2026-08-01", cl: "c4", dm: 30 },                      // se fue hace más de 30 días: no cuenta
        f: { f: "2026-11-30", cl: "c5", dm: 30, anul: 1 }, g: { f: "2026-12-01", cl: "c6", dm: 0 } } }];
    assert.deepEqual(H.clientesPy(docs, "2026-12-06", 30), { activos: 2, bajas: 1 });
});

test("escala del score de salud: estado y bono del supervisor", function () {
    var H = require("../dashboard/holding-logica.js"), assert = require("node:assert");
    assert.deepStrictEqual([100, 85, 84, 70, 69, 55, 54, 0].map(function (n) { var e = H.estadoScore(n); return e.estado + " " + e.bono; }),
        ["Óptimo 100", "Óptimo 100", "Estable 50", "Estable 50", "Alerta 0", "Alerta 0", "Crítico 0", "Crítico 0"]);
    assert.strictEqual(H.estadoScore("x"), null);
    assert.strictEqual(H.estadoScore(140).estado, "Óptimo");
});

test("proyección por calendario, MRR aproximado y alerta de precios", () => {
  // noviembre 2026: lunes a sábado 100, domingo 0. Diciembre igual hasta el 6 (domingo).
  const dias = {}; let d = new Date("2026-11-01T12:00:00Z");
  while (d.toISOString().slice(0, 10) <= "2026-12-06") { const f = d.toISOString().slice(0, 10); dias[f] = { t: d.getUTCDay() === 0 ? 0 : 100, n: 1, membresias: d.getUTCDay() === 0 ? 0 : 80 }; d.setUTCDate(d.getUTCDate() + 1); }
  const r = H.resumen(dias, "2026-12-06");
  // nov: 25 días hábiles; dic: 27. Sin calendario daría 500*2500/500 = 2500; con calendario, 2700.
  assert.equal(r.metodoProy, "mes_pasado"); assert.ok(r.proyeccion > 2680 && r.proyeccion <= 2700); assert.equal(r.ajusteCal, 8);
  const f = { empresa: { moneda: "USD", tz: "America/La_Paz" }, d: { dias }, hoy: "2026-12-06" };
  assert.equal(Math.round(H.recurrenteUsd(f, {})), 80 * 26);
  assert.deepStrictEqual(H.alertaPrecios({ var30: 12.5, varPeriodo: 3 }), { pct: 12.5, contra: "en 30 días" });
  assert.equal(H.alertaPrecios({ var30: 4, varPeriodo: null }), null);
});

test("franja del portal: junta los días guardados con los recién pedidos", () => {
    const H = require("../dashboard/holding-logica.js");
    const guardadas = [{ grupo: "2026-10-31", total: 1 }, { grupo: "2026-11-01", total: 100 }, { grupo: "2026-12-16", total: 50 }, { grupo: "2026-12-17", total: 60 }];
    const nuevas = { filas: [{ grupo: "2026-12-17", total: 65 }, { grupo: "2026-12-19", total: 10 }] };
    const r = H.juntarDias(guardadas, nuevas, "2026-12-17", "2026-11-01");
    assert.deepEqual(r.filas.map((f) => f.grupo + ":" + f.total), ["2026-11-01:100", "2026-12-16:50", "2026-12-17:65", "2026-12-19:10"]);
    // sin nada guardado: queda solo lo pedido
    assert.equal(H.juntarDias(null, nuevas, "2026-11-01", "2026-11-01").filas.length, 2);
});

test("si una empresa no responde se conserva lo último leído, con la hora y solo del mismo mes", () => {
  const e = { id: "x", nombre: "Ejemplo" }, antes = { empresa: e, hoy: "2026-12-30", d: { dias: {} }, r: { mes: 10 }, cuando: new Date(2026, 11, 30, 9, 5) }, falla = { empresa: e, hoy: "2026-12-30", d: null, aviso: "No respondió." };
  const f = H.conservar(antes, falla); assert.equal(f.r.mes, 10); assert.match(f.aviso, /09:05/);
  assert.equal(H.conservar(antes, Object.assign({}, falla, { hoy: "2027-01-01" })).d, null, "nunca muestra cifras de otro mes");
  assert.equal(H.conservar({ empresa: e, hoy: "2026-12-30", d: null }, falla).aviso, "No respondió.");
  const nueva = { empresa: e, hoy: "2026-12-30", d: { dias: {} } }; assert.equal(H.conservar(antes, nueva), nueva);
});

test("la pantalla no espera a todas las empresas para mostrar la primera", () => {
  const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../dashboard/holding.js"), "utf8");
  assert.match(s, /S\.filas\[i\] = H\.conservar\(S\.filas\[i\], f\); if \(primera\) pintarPronto\(\)/);
  assert.doesNotMatch(s, /sync\("(bolivia|paraguay)"\)\.then\(function \(\) \{ return docsDe/, "lo guardado se lee sin esperar al servidor");
});
