const test = require("node:test"); const assert = require("node:assert");
const E = require("../dashboard/embajadores-logica.js");
// Nombres y montos inventados.
const cfg = E.config({}, "bolivia"), plan = cfg.plan;
const pr = (semana, pieza, estado) => ({ key_usuario: "u1", semana, pieza, estado: estado || "revision" });
const semanaEntera = (s, estado) => plan.map((_, n) => pr(s, n, estado));

test("semana: lunes a domingo", () => {
  assert.equal(E.semanaDe("2026-12-09"), "2026-12-07");   // miércoles
  assert.equal(E.semanaDe("2026-12-07"), "2026-12-07"); assert.equal(E.semanaDe("2026-12-13"), "2026-12-07"); assert.equal(E.semanaDe("2026-12-14"), "2026-12-14");
  assert.equal(E.mas("2026-12-28", 7), "2027-01-04");
});
test("configuración por defecto: plan de 4 piezas, 5 % de premios y premios del país ordenados por precio", () => {
  assert.equal(plan.length, 4); assert.equal(cfg.pct_premios, 5); assert.equal(cfg.tolerancia, 1);
  assert.ok(cfg.premios.length >= 10); assert.ok(cfg.premios.every((p, i, a) => !i || a[i - 1].precio <= p.precio));
  assert.ok(E.config({}, "paraguay").premios[0].precio > 100000);
  assert.equal(E.config({ pct_premios: "abc", plan: [{ dia: 9, tipo: "x" }] }, "bolivia").pct_premios, 5);
  assert.equal(E.config({ plan: [{ dia: 2, tipo: "rara", consigna: "a" }] }).plan[0].tipo, "historia");
});
test("calendario: estado de cada pieza según la fecha y la captura", () => {
  const c = E.calendario(plan, "2026-12-07", [pr("2026-12-07", 0, "aprobada"), pr("2026-12-07", 1, "rechazada")], "2026-12-11");
  assert.equal(c[0].estado, "aprobada"); assert.equal(c[0].cuenta, true); assert.equal(c[0].fecha, "2026-12-07");
  assert.equal(c[1].estado, "rechazada"); assert.equal(c[1].cuenta, false);
  assert.equal(c[2].estado, "hoy"); assert.equal(c[2].fecha, "2026-12-11"); assert.equal(c[3].estado, "pendiente");
  assert.equal(E.calendario(plan, "2026-12-07", [], "2026-12-10")[0].estado, "atrasada");
  assert.equal(E.calendario(plan, "2026-12-07", [], "2026-12-20")[0].estado, "vencida");
});
test("compromiso: al día, en riesgo y código en pausa", () => {
  const emb = { key_usuario: "u1", estado: "activo", contrato_fecha: "2026-11-10" }, hoy = "2026-12-09";
  // semanas cerradas que cuentan: 16/11, 23/11 y 30/11 (la del 09/11, en que firmó, no cuenta)
  const todo = [].concat(semanaEntera("2026-11-16"), semanaEntera("2026-11-23", "aprobada"), semanaEntera("2026-11-30"));
  let c = E.compromiso(emb, plan, todo, hoy, 1);
  assert.equal(c.semanas.length, 3); assert.equal(c.estado, "al_dia"); assert.equal(c.faltas, 0); assert.equal(c.activo, true); assert.equal(c.cumplidas, 3);
  c = E.compromiso(emb, plan, [].concat(semanaEntera("2026-11-16"), semanaEntera("2026-11-23")), hoy, 1);
  assert.equal(c.estado, "riesgo"); assert.equal(c.faltas, 1); assert.equal(c.activo, true);
  c = E.compromiso(emb, plan, semanaEntera("2026-11-16"), hoy, 1);
  assert.equal(c.estado, "pausa"); assert.equal(c.faltas, 2); assert.equal(c.activo, false);
  // una captura rechazada rompe la semana; con una sola pieza faltante tampoco cumple
  assert.equal(E.cumplio(plan, "2026-11-30", semanaEntera("2026-11-30").slice(1)), false);
  assert.equal(E.cumplio(plan, "2026-11-30", semanaEntera("2026-11-30").map((x, i) => i ? x : pr("2026-11-30", 0, "rechazada"))), false);
  assert.equal(E.compromiso(Object.assign({}, emb, { estado: "suspendido" }), plan, todo, hoy, 1).estado, "suspendido");
  assert.equal(E.compromiso(null, plan, [], hoy, 1).estado, "sin_contrato");
  // recién firmó: todavía no hay semanas que medir
  assert.equal(E.compromiso({ estado: "activo", contrato_fecha: "2026-12-08" }, plan, [], hoy, 1).estado, "al_dia");
  // avance de la semana en curso
  c = E.compromiso(emb, plan, todo.concat([pr("2026-12-07", 0)]), hoy, 1); assert.equal(c.hechas, 1); assert.equal(c.total, 4); assert.equal(c.pct, 25);
});
test("ventas: solo planes cobrados y productos confirmados", () => {
  const v = E.ventas([{ estado: "ganada", cobrado: 300 }, { estado: "pagada", cobrado: 200 }, { estado: "pendiente", cobrado: 0 }, { estado: "revertida", cobrado: 300 }],
    [{ estado: "confirmada", total: 400 }, { estado: "por_confirmar", total: 999 }]);
  assert.equal(v.cierres, 2); assert.equal(v.montoPlanes, 500); assert.equal(v.montoProductos, 400); assert.equal(v.monto, 900); assert.equal(v.cantidad, 3);
  assert.equal(E.comisionProducto(400, 10), 40); assert.equal(E.comisionFranquicia(cfg), 35000); assert.equal(E.comisionFranquicia(Object.assign({}, cfg, { ganancia_franquicia: 0 })), 1250);
});
test("premios: el presupuesto es el 5 % de lo vendido, menos lo canjeado", () => {
  const c2 = E.config({ premios: [{ nombre: "Licuadora", precio: 350 }, { nombre: "Microondas", precio: 900 }, { nombre: "Tele", precio: 5600 }] });
  const v = { monto: 20000, cantidad: 80 };   // 5 % = 1.000; venta promedio 250
  let p = E.premios(c2, v, []);
  assert.equal(p.ganado, 1000); assert.equal(p.disponible, 1000); assert.equal(p.alcanzados, 2); assert.equal(p.siguiente.nombre, "Tele");
  assert.equal(p.lista[0].ventasNecesarias, 7000); assert.equal(p.siguiente.falta, 4600); assert.equal(p.siguiente.faltaVender, 92000); assert.equal(p.siguiente.faltanVentas, 368);
  assert.equal(p.siguiente.avance, 18);
  p = E.premios(c2, v, [{ precio: 900, estado: "entregado" }, { precio: 350, estado: "rechazado" }]);
  assert.equal(p.usado, 900); assert.equal(p.disponible, 100); assert.equal(p.alcanzados, 0); assert.equal(p.siguiente.nombre, "Licuadora"); assert.equal(p.siguiente.falta, 250);
  assert.equal(E.premios(c2, { monto: 0, cantidad: 0 }, []).siguiente.faltanVentas, null);
});
test("tablero de Dirección: una fila por embajador, primero los que más faltan", () => {
  const embs = [{ key_usuario: "u1", nombre: "Ana Prueba", codigo: "ANA", estado: "activo", contrato_fecha: "2026-11-10" }, { key_usuario: "u2", nombre: "Beto Prueba", codigo: "BETO", estado: "activo", contrato_fecha: "2026-11-10" }];
  const t = E.tablero(embs, [].concat(semanaEntera("2026-11-16"), semanaEntera("2026-11-23"), semanaEntera("2026-11-30")), plan, "2026-12-09", 1);
  assert.equal(t[0].nombre, "Beto Prueba"); assert.equal(t[0].estado, "pausa"); assert.equal(t[0].faltas, 3);
  assert.equal(t[1].estado, "al_dia"); assert.equal(t[1].porRevisar, 12);
});

test("metas por acumulado y histórico mensual", () => {
  const cfg = E.config(null, "bolivia");
  assert.deepEqual(cfg.metas.map((m) => m.monto), [25000, 65000, 120000]);
  const m = E.metas(cfg, 30000);
  assert.equal(m.alcanzadas, 1); assert.equal(m.siguiente.nombre, "Televisor de 32 pulgadas"); assert.equal(m.siguiente.falta, 35000); assert.equal(m.lista[0].avance, 100);
  const h = E.historial(
    [{ estado: "ganada", comision: 50, cobrado: 1000, fecha_ganada: "2026-11-05T10:00:00Z" }, { estado: "pendiente", comision: 99, cobrado: 9, fecha_ganada: "2026-11-06" }],
    [{ estado: "confirmada", comision: 40, total: 400, fecha_on: "2026-12-02" }, { estado: "por_confirmar", comision: 1, total: 1, fecha_on: "2026-12-02" }],
    [{ estado: "firmado", fecha_on: "2026-12-03" }], cfg, "2026-12-11");
  assert.equal(h.meses.length, 2); assert.equal(h.meses[0].mes, "2026-12"); assert.equal(h.meses[0].total, 35040); assert.equal(h.meses[0].franquicias, 35000);
  assert.equal(h.esteMes, 35040); assert.equal(h.mesAnterior, 50); assert.equal(h.vendido, 1400); assert.equal(h.mejor.mes, "2026-12");
  assert.equal(E.config(null, "paraguay").ganancia_franquicia, 38000000);
});
