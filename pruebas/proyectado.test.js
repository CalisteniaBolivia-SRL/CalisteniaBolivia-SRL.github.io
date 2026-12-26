const test = require("node:test");
const assert = require("node:assert");
const E = require("../dashboard/proyectado-logica.js");

const G = [
  ["DETALLE", "Octubre (2026)", "Noviembre (2026)", "Diciembre (2026)", " TOTAL", "ok"],
  ["Alquileres ", "  1.000,00 ", "  1.100,00 ", "  1.200,00 ", "x", "ok"],
  ["Servicios Basicos", "  200,50 ", "  210,00 ", "  220,25 ", "x", "ok"],
  ["Planilla de Sueldos ", "  3.000,00 ", "  3.100,00 ", "  3.200,00 ", "x", "ok"],
  ["Proveedores Fijos", "  50,00 ", "  50,00 ", "  60,00 ", "x", "ok"],
  ["Proveedores Temporales ", "  70,00 ", "  80,00 ", "  90,00 ", "x", "ok"],
  ["Dieta o renumeracion", "  -   ", "  -   ", "  100,00 ", "x", "ok"],
  ["Creditos Bancarios", "  300,00 ", "  300,00 ", "  300,00 ", "x", "ok"],
  ["Prestamos por pagar", "  -   ", "  10,00 ", "  500,00 ", "x", "ok"],
  ["Finiquito", "  -   ", "  -   ", "  -   ", "x", "ok"],
  ["", "", "", "", "", ""],
  ["TOTAL", "1", "2", "3", "", ""]
];

test("limpio deja afuera las cinco categorías; normal suma todo", () => {
  const r = E.leerResumen(G, 2026);
  assert.deepStrictEqual(r.meses, ["2026-10", "2026-11", "2026-12"]);
  assert.deepStrictEqual(r.rubros.filter((x) => x.fuera).map((x) => x.nombre), ["Proveedores Temporales", "Dieta o renumeracion", "Creditos Bancarios", "Prestamos por pagar", "Finiquito"]);
  assert.strictEqual(E.egresos(r, "limpio")["2026-12"], 4680.25);
  assert.strictEqual(E.egresos(r, "normal")["2026-12"], 5670.25);
});

test("una hoja que no es el resumen no se toma", () => {
  assert.strictEqual(E.leerResumen([["Fecha de Pago", "Alquiler", "Enero (2026)"], ["25", "Cristo", "1"]], 2026), null);
});

test("intereses del crowdfunding: al mes, con dólares al tipo de cambio", () => {
  const cl = [{ t: "Interés al año · Capital Bs", n: 12000, col: "Capital Bs" }, { t: "Interés al año · Capital USD", n: 1200, col: "Capital USD" }, { t: "Total capital", n: 5 }];
  const md = (c) => (/usd/i.test(c) ? "USD" : "Bs");
  assert.deepStrictEqual([E.interesMes(cl, md, "Bs", 0).mes, E.interesMes(cl, md, "Bs", 0).sinTipoCambioUSD], [1000, 1200]);
  assert.strictEqual(E.interesMes(cl, md, "Bs", 7).mes, 1700);
});

test("proyección: lo real manda, el resto crece y suma los intereses", () => {
  const ing = { "2026-09": 500000, "2026-10": 520000, "2026-11": 480000, "2026-12": 200000 };
  const gas = { "2026-10": 100, "2026-11": 200, "2026-12": 300000 };
  const p = E.proyectar({ ingresos: ing, egresos: gas, extraMes: 1000, hoy: "2026-12-20", ajustes: { crec_ing: 10, crec_gas: 0, base_gas: "ultimo", v: 4 } });
  assert.strictEqual(p.anios[0].anio, 2026);
  assert.strictEqual(p.anios.length, 13);
  const dic = p.meses.find((m) => m.mes === "2026-12");
  assert.strictEqual(dic.fuenteIng, "curso");
  assert.strictEqual(Math.round(dic.ingresos), 500000);                               // el mes en curso vale el promedio, no lo cobrado hasta hoy
  assert.strictEqual(dic.realHasta, 200000);
  assert.strictEqual(dic.egresos, 301000);
  const ene27 = p.meses.find((m) => m.mes === "2027-01");
  assert.strictEqual(Math.round(ene27.ingresos), 500000);                              // promedio de los meses cerrados; el 10 % recién desde 2028
  assert.strictEqual(ene27.egresos, 301000);
  assert.strictEqual(p.anios[0].fuente, "mixto");
  assert.strictEqual(p.anios[1].fuente, "proy");
  assert.strictEqual(p.anios[12].anio, 2038);
});

test("historial: guarda lo cerrado y lo devuelve cuando la planilla ya no lo trae", () => {
  const u = E.unirHistorial({}, "2026-12-20", { "2026-11": 480000, "2026-12": 1 }, { limpio: { "2026-11": 10, "2026-12": 9 }, normal: { "2026-11": 20 } });
  assert.deepStrictEqual(u.historial, { "2026-11": { ing: 480000, limpio: 10, normal: 20 } });
  assert.strictEqual(u.cambio, true);
  const v = E.unirHistorial(u.historial, "2027-02-01", { "2027-01": 5 }, { limpio: { "2027-01": 3 }, normal: { "2027-01": 4 } });
  assert.strictEqual(v.ingresos["2026-11"], 480000);
  assert.strictEqual(v.egresos.normal["2026-11"], 20);
  assert.strictEqual(E.unirHistorial(v.historial, "2027-02-01", { "2027-01": 5 }, { limpio: { "2027-01": 3 }, normal: { "2027-01": 4 } }).cambio, false);
});

test("ajustes inválidos vuelven a los de inicio", () => {
  const a = E.ajustes({ crec_ing: "x", anios: 99, base_ing: "raro" });
  assert.strictEqual(a.crec_ing, 5); assert.strictEqual(a.anios, 20); assert.strictEqual(a.base_ing, "doce");
  assert.strictEqual(E.ajustes({ base_ing: "historico", v: 2 }).base_ing, "doce");     // lo guardado antes pasa al promedio de 12 meses
  assert.strictEqual(E.ajustes({ base_ing: "tres", v: 3 }).base_ing, "tres");          // elegido después, se respeta
});

test("nombres de las versiones (pedido de Dirección; la cuarta es la simulación «Migración a franquicia»)", () => {
  assert.deepStrictEqual(E.ESCENARIOS.map((e) => e.nombre), ["Punto de equilibrio de sucursal", "Punto de equilibrio + responsabilidades", "Punto de equilibrio + responsabilidades + crowdfunding", "Migración a franquicia"]);
});
test("proyección con el histórico: mismo mes del año pasado × tendencia; los meses vacíos de la planilla no son egreso 0", () => {
  const ing = {}; for (let i = 0; i < 24; i++) ing[E.sumarMes("2024-12", i)] = i < 12 ? 100 : 110;   // dic 2024 … nov 2026
  ing["2026-12"] = 50;
  const gas = { "2026-12": 80, "2027-01": 0 };
  const p = E.proyectar({ ingresos: ing, egresos: gas, hoy: "2026-12-15", ajustes: { crec_gas: 0, base_gas: "ultimo", base_ing: "historico", v: 4 } });
  assert.strictEqual(p.baseIng.tendencia, 1.1);
  const ene = p.meses.find((m) => m.mes === "2027-01");
  assert.strictEqual(Math.round(ene.ingresos), 121);                                    // ene 2026 (110) × 1,1
  assert.strictEqual(ene.egresos, 80); assert.strictEqual(ene.fuenteGas, "proy");
  const ene28 = p.meses.find((m) => m.mes === "2028-01");
  assert.strictEqual(Math.round(ene28.ingresos), 127);                                  // la tendencia una sola vez; después +5 % por año
  assert.strictEqual(p.meses.find((m) => m.mes === "2025-03").fuenteIng, "real");
});
test("historial de egresos: queda lo más alto (lo pagado pasa a 0 en la planilla)", () => {
  const u = E.unirHistorial({ "2026-10": { limpio: 300, normal: 500 } }, "2026-12-20", {}, { limpio: { "2026-10": 20 }, normal: { "2026-10": 40 } });
  assert.strictEqual(u.egresos.limpio["2026-10"], 300); assert.strictEqual(u.historial["2026-10"].normal, 500);
});

test("proyección por defecto: promedio de los últimos 12 meses cerrados; desde el 2.º año, el crecimiento", () => {
  const ing = {}; for (let i = 0; i < 12; i++) ing[E.sumarMes("2025-12", i)] = i < 6 ? 100 : 200;   // dic 2025 … nov 2026
  ing["2025-11"] = 999;                                                                             // 13 meses atrás: no entra
  ing["2026-12"] = 40;
  const p = E.proyectar({ ingresos: ing, egresos: { "2026-12": 80 }, hoy: "2026-12-15", ajustes: {} });
  assert.strictEqual(p.baseIng.valor, 150);
  assert.strictEqual(p.meses.find((m) => m.mes === "2027-07").ingresos, 150);
  assert.strictEqual(p.meses.find((m) => m.mes === "2026-12").ingresos, 150);                        // el mes en curso: el promedio (no los 40 cobrados)
  assert.strictEqual(p.meses.find((m) => m.mes === "2027-11").ingresos, 150);
  assert.strictEqual(Math.round(p.meses.find((m) => m.mes === "2028-01").ingresos), 158);            // 150 × 1,05
});

test("punto de equilibrio: no sale de un mes futuro cargado a medias, sino del más alto de los últimos 3", () => {
  const ing = { "2026-10": 500, "2026-11": 500 };
  const gas = { "2026-08": 900, "2026-10": 230, "2026-11": 300, "2026-12": 420, "2027-01": 165, "2027-12": 161 };
  const p = E.proyectar({ ingresos: ing, egresos: gas, hoy: "2026-12-24", ajustes: { crec_gas: 0, base_gas: "ultimo", v: 3 } });   // lo guardado antes pasa a «alto»
  assert.strictEqual(p.equilibrio.egresoMes, 420); assert.strictEqual(p.baseGas.mes, "2026-12");
  assert.strictEqual(p.meses.find((m) => m.mes === "2027-12").egresos, 420);
  const e = E.proyectar({ ingresos: ing, egresos: Object.assign({}, gas, { "2027-01": 5 }), hoy: "2027-01-02", ajustes: { crec_gas: 0 } });
  assert.strictEqual(e.equilibrio.egresoMes, 420);                                       // mes nuevo todavía sin cargar: manda el alto
  assert.strictEqual(E.ajustes({ base_gas: "tres", v: 4 }).base_gas, "tres");           // elegido después, se respeta
});
test("préstamos y finiquitos: se suman en su mes y no se repiten para siempre", () => {
  const p = E.proyectar({ ingresos: { "2026-11": 900 }, egresos: { "2026-11": 300, "2026-12": 640, "2027-01": 255 }, cuotas: { "2026-12": 140, "2027-01": 90 }, hoy: "2026-12-24", ajustes: { crec_gas: 0 } });
  const g = (k) => p.meses.find((m) => m.mes === k).egresos;
  assert.strictEqual(p.equilibrio.egresoMes, 640); assert.strictEqual(g("2026-12"), 640);
  assert.strictEqual(g("2027-01"), 590); assert.strictEqual(g("2027-02"), 500); assert.strictEqual(g("2030-02"), 500);
});
test("proveedores temporales: cada uno hasta su último mes; el mes tipo de la migración va sin lo que termina", () => {
  const meses = [[{ n: "Máquina X", monto: 60 }, { n: "Camión", monto: 10 }], [{ n: "Máquina X", monto: 20 }]];
  const cfg = E.ajustes({ fin_prov: { "maquina x": "2027-04", roto: "mal" } }).fin_prov;
  assert.deepStrictEqual(cfg, { "maquina x": "2027-04", roto: "" });
  const lista = E.listaTemporales(meses, [], cfg, "2026-12"); assert.strictEqual(lista.length, 2);
  assert.deepStrictEqual(E.planTemporales(lista, cfg, "2026-12"), { "2027-01": 60, "2027-02": 60, "2027-03": 60, "2027-04": 60 });
  // la planilla lo puso en 0 al pagarlo: vale lo guardado mientras el plan siga; el que ya terminó no vuelve
  assert.deepStrictEqual(E.listaTemporales([[]], lista, cfg, "2027-02"), [{ n: "Máquina X", monto: 60 }]);
  assert.deepStrictEqual(E.listaTemporales([[]], lista, cfg, "2027-05"), []);
  assert.strictEqual(E.finProv("Equipo Hyrox", {}), "2027-04"); assert.strictEqual(E.finProv("Equipo Hyrox", { "equipo hyrox": "" }), ""); assert.strictEqual(E.finProv("Camión", {}), "");
  const b = { ingresos: { "2026-11": 900 }, hoy: "2026-12-24" }, aj = { crec_gas: 0, anios: 2 };
  const gas = { "2026-11": 300, "2026-12": 710, "2027-01": 90 }, cuotas = { "2026-12": 140, "2027-01": 90, "2027-02": 40 };
  const temporales = Object.assign({ "2026-12": 70 }, E.planTemporales(lista, cfg, "2026-12"));
  const C = E.proyectar(Object.assign({ egresos: gas, cuotas, temporales, extraMes: 50, ajustes: aj }, b));
  const g = (p, k) => p.meses.find((m) => m.mes === k).egresos;
  assert.strictEqual(C.equilibrio.egresoMes, 760); assert.strictEqual(g(C, "2027-01"), 500 + 90 + 60 + 50);
  assert.strictEqual(g(C, "2027-04"), 610); assert.strictEqual(g(C, "2027-05"), 550);
  const L = E.proyectar(Object.assign({ egresos: { "2026-12": 400 }, ajustes: aj }, b));
  const m = E.migracion(L, C, E.migracionCfg({ mes: "2027-01", sedes: 1, cuota_usd: 0, central_usd: 0, tc: 1 }));
  assert.strictEqual(m.tipo.mes, "2027-02"); assert.strictEqual(g(m, "2027-02"), 100 + 40 + 60 + 50);
  assert.strictEqual(m.equilibrio.egresoMes, 150); assert.strictEqual(m.tipo.hoy.egresos, 650);
  assert.deepStrictEqual(m.terminan, { cuotas: { hasta: "2027-02", total: 130 }, temporales: { hasta: "2027-04", total: 240 } });
});
test("migración: sin deuda no queda interés, aunque el interés venga de otro tipo de cambio o de Ajustes", () => {
  const prest = [{ id: "u", acreedor: "U", moneda: "USD", saldo: 100, atrasos: 0, tasa: 12, cuotas: {} }, { id: "l", acreedor: "L", moneda: "LOCAL", saldo: 1200, atrasos: 0, tasa: 10, cuotas: {} }];
  const ks = ["2026-12", "2027-01", "2027-02"];
  const C = { mesHoy: "2026-12", ajustes: {}, baseIng: { texto: "x" }, extraMes: 90, meses: ks.map((k) => ({ mes: k, ingresos: 1000, egresos: 990, extra: 90, fuenteIng: "proy", fuenteGas: "proy" })) };
  const L = { meses: ks.map((k) => ({ mes: k, egresos: 600 })) };
  const mig = (usd) => E.migracion(L, C, E.migracionCfg({ mes: "2027-01", sedes: 1, regalia: 10, backoffice_on: false, cuota_usd: usd, precio_usd: 0, central_usd: 0, anios_deuda: 0, tc: 7 }), prest);
  const t = mig(1000); assert.strictEqual(t.crowdDespues, 0); assert.ok(t.tipo.extra < 0.01); assert.strictEqual(t.anios[1].deudaCrowd, 0); assert.strictEqual(t.anios[0].deudaCrowd, 1900);
  const q = mig(100); assert.strictEqual(q.crowdDespues, 1200); assert.ok(q.tipo.extra > 0); assert.strictEqual(q.meses[2].deudaCrowd, 1200);
});

const P = require("../dashboard/puntos-logica.js");
const HOY = new Date(2026, 11, 24);
test("respaldo: los renglones del mes, del Historial si suma más; lo que ya no está queda marcado", () => {
  const tab = [["Fecha de Pago", "Alquiler Sucursales", "Clasificacion de Cuentas", "Noviembre (2026)", "Diciembre (2026)"], ["25", "Sede A", "Dueño A", "100,00", "-"], ["5", "Sede B", "Dueño B", "50,00", "50,00"], ["", "", "TOTAL", "150,00", "50,00"]];
  const his = [tab[0], ["25", "Sede A", "Dueño A", "100,00", "120,00"], ["5", "Sede B", "Dueño B", "50,00", "50,00"], ["", "", "TOTAL", "150,00", "170,00"]];
  const r = E.respaldo(P, [{ g: tab }, { g: his, hist: true }], "2026-12", 200, HOY);
  assert.deepStrictEqual(r.filas, [{ n: "Sede A · Dueño A", monto: 120 }, { n: "Sede B · Dueño B", monto: 50 }]);
  assert.strictEqual(r.hist, true); assert.strictEqual(r.sinRespaldo, 30);
  assert.strictEqual(E.mismaLista(P, tab, his, "2026-12", HOY), true);
  const otra = [["Fecha de Pago", "Clasificacion de Cuentas", "Diciembre (2026)"], ["7", "Sistema", "35,00"], ["1", "Caja chica", "5,00"]];
  assert.strictEqual(E.mismaLista(P, tab, otra, "2026-12", HOY), false);               // historial de otra pestaña: no cuenta
});
test("respaldo: un subtotal escrito como renglón no se suma dos veces", () => {
  const g = [["Fecha de pago", "Detalle del Credito", "Diciembre (2026)"], ["", "COOPERATIVAS", "200,00"], ["5", "Coop 1", "140,00"], ["9", "Coop 2", "60,00"], ["9", "Banco", "30,00"], ["", "TOTAL", "230,00"]];
  const r = E.respaldo(P, [{ g }], "2026-12", 230, HOY);
  assert.deepStrictEqual(r.filas.map((x) => x.n), ["Coop 1", "Coop 2", "Banco"]); assert.strictEqual(r.sinRespaldo, 0);
});

test("migración a franquicia: desde el mes elegido cobra regalía + fee y deja los costos de las sucursales", () => {
  const meses = ["2026-12", "2027-01", "2027-02"];
  const C = { mesHoy: "2026-12", ajustes: {}, baseIng: { texto: "x" }, extraMes: 50, meses: meses.map((k) => ({ mes: k, ingresos: 1000, egresos: 900, fuenteIng: k === "2026-12" ? "curso" : "proy", fuenteGas: "proy" })) };
  const L = { meses: meses.map((k) => ({ mes: k, egresos: 600 })) };
  const cfg = E.migracionCfg({ mes: "2027-01", sedes: 2, regalia: 10, backoffice: 5, backoffice_on: true, cuota_usd: 100, precio_usd: 50, central_usd: 10, tc: 7 });
  const m = E.migracion(L, C, cfg);
  assert.strictEqual(m.meses[0].ingresos, 1000);                 // antes de migrar: igual que hoy
  assert.strictEqual(m.meses[1].ingresos, 150 + 2 * 150 * 7);    // 15 % de 1000 + venta y cuota de 2 sedes
  assert.strictEqual(m.meses[1].egresos, 300 + 2 * 10 * 7);      // sin los 600 de sucursales + central
  assert.strictEqual(m.equilibrio.ingresoMes, 150);              // mes tipo: sin la entrada por la venta
  assert.strictEqual(m.equilibrio.egresoMes, 440);
  assert.strictEqual(E.migracionCfg({}, { regalia: 12, cuota: 30000 }).regalia, 12);
});

test("migración: la venta paga primero la tasa más alta; el ahorro de intereses baja los egresos", () => {
  const prest = [
    { id: "a", acreedor: "Inversor A", moneda: "LOCAL", saldo: 1000, atrasos: 0, tasa: 10, cuotas: {} },
    { id: "b", acreedor: "Inversor B", moneda: "LOCAL", saldo: 1000, atrasos: 0, tasa: 24, cuotas: {} },
    { id: "c", acreedor: "Inversor C", moneda: "USD", saldo: 100, atrasos: 50, tasa: 12, cuotas: {} }
  ];
  const D = E.pagoDeuda(prest, 2500, 7, 0);
  assert.deepStrictEqual(D.lista.map((l) => l.id), ["b", "c", "a"]);   // 24 %, 12 %, 10 %
  assert.strictEqual(D.lista[0].completo, true); assert.strictEqual(D.lista[1].paga, 1050);
  assert.strictEqual(D.lista[2].paga, 450); assert.strictEqual(D.sobra, 0);
  assert.strictEqual(D.deudaDespues, 550);
  assert.strictEqual(D.ahorroMes, r(20 + 7 + r(8.33 * 0.45)));
  assert.strictEqual(D.lista[2].interesQueda, r(8.33 - r(8.33 * 0.45))); assert.strictEqual(D.lista[2].saldoQueda, 550);
  const g = E.porGrupo(D.lista); assert.strictEqual(g.length, 1); assert.strictEqual(g[0].capital, 2700); assert.strictEqual(g[0].usd, 100); assert.strictEqual(g[0].queda, 550);
  const meses = ["2026-12", "2027-01", "2027-02"];
  const C = { mesHoy: "2026-12", ajustes: {}, baseIng: { texto: "x" }, extraMes: 50, meses: meses.map((k) => ({ mes: k, ingresos: 1000, egresos: 950, extra: 50, fuenteIng: "proy", fuenteGas: "proy" })) };
  const L = { meses: meses.map((k) => ({ mes: k, egresos: 600 })) };
  const cfg = E.migracionCfg({ mes: "2027-01", sedes: 1, regalia: 10, backoffice: 0, backoffice_on: false, cuota_usd: 1000, precio_usd: 0, central_usd: 0, anios_deuda: 0, tc: 1 });
  const m = E.migracion(L, C, cfg, [{ id: "x", acreedor: "X", moneda: "LOCAL", saldo: 2000, atrasos: 0, tasa: 12, cuotas: {} }]);
  assert.strictEqual(m.meses[1].entra, 0);              // los 1000 van todos a la deuda
  assert.strictEqual(m.meses[1].pagoDeuda, 1000);
  assert.strictEqual(m.meses[1].menosInteres, 25);      // se paga la mitad de la deuda: la mitad de los 50 de interés
  assert.strictEqual(m.meses[2].egresos, 950 - 600 - 25);
  assert.strictEqual(m.deuda.deudaDespues, 1000);
});
test("deudas: el capital vencido no se cuenta dos veces y los bancos no suman interés (ya están en el equilibrio)", () => {
  const prest = [
    { id: "v", acreedor: "V", grupo: "CROWDFUNDING – DEVOLUCIÓN DE CAPITAL", moneda: "LOCAL", saldo: 1000, atrasos: 1060, tasa: 24, cuotas: {} },
    { id: "u", acreedor: "U", grupo: "CROWDFUNDING – INTERÉS FIJO", moneda: "USD", saldo: 100, atrasos: 5, tasa: 12, cuotas: { "2027-03": 100 } },
    { id: "k", acreedor: "K", grupo: "BANCOS Y COOPERATIVAS", moneda: "LOCAL", saldo: 500, atrasos: 0, tasa: 20, cuotas: {} }
  ];
  const D = E.deudas(prest, 10);
  assert.deepStrictEqual(D.lista.map((l) => l.deuda), [1060, 1050, 500]);
  const i = E.interesPrest(prest, 10); assert.strictEqual(i.mes, 30); assert.strictEqual(i.anual, 360); assert.strictEqual(i.detalle.length, 2);
  const s = E.interesPrest(prest, 0); assert.strictEqual(s.mes, 20); assert.strictEqual(s.sinTipoCambioUSD, 12);
  const P0 = E.pagoDeuda(prest, 1060, 10, 30); assert.strictEqual(P0.lista[0].id, "v"); assert.strictEqual(P0.ahorroMes, 20); assert.strictEqual(P0.lista[2].id, "k");
  assert.deepStrictEqual(E.vencimientos(P0, "2027-01"), [{ mes: "2027-03", acreedor: "U", monto: 1000 }]);
});
test("metas: cuánto hay que cobrar por sucursal para cubrir el mes y para terminar el crowdfunding", () => {
  const prest = [{ id: "a", acreedor: "A", grupo: "CROWDFUNDING", moneda: "LOCAL", saldo: 12000, atrasos: 0, tasa: 10, cuotas: {} }];   // 100 por mes
  const x = { base: 250, ingreso: 200, interes: 100, red: 2000, pct: 0.1, sedes: 2, tc: 10 };
  const m = E.metas(prest, x);
  assert.strictEqual(Math.round(m.usdEquilibrio), 300);   // hay que bajar 50 por mes = 6.000 de capital
  assert.strictEqual(m.usdTodo, 600); assert.strictEqual(m.sinDeuda, 50);
  assert.strictEqual(m.fila(300).resultado, 0); assert.strictEqual(m.fila(300).queda, 6000);
  assert.strictEqual(E.metas(prest, Object.assign({}, x, { base: 400 })).usdEquilibrio, null);   // ni sin deuda alcanza
});
function r(n) { return Math.round(n * 100) / 100; }

test("migración: lo que queda del crowdfunding se termina de pagar en los años elegidos", () => {
  const meses = []; for (let i = 0; i < 40; i++) meses.push(P.sumarMes("2026-12", i));
  const C = { mesHoy: "2026-12", ajustes: { crec_gas: 0 }, baseIng: { texto: "x" }, extraMes: 40, meses: meses.map((k) => ({ mes: k, ingresos: 1000, egresos: 940, extra: 40, fuenteIng: "proy", fuenteGas: "proy" })) };
  const L = { meses: meses.map((k) => ({ mes: k, egresos: 600 })) };
  const prest = [{ id: "a", acreedor: "A", moneda: "LOCAL", saldo: 1200, tasa: 24, cuotas: {} }, { id: "b", acreedor: "B", moneda: "LOCAL", saldo: 1600, tasa: 12, cuotas: {} }];
  const mig = (o) => E.migracion(L, C, Object.assign(E.migracionCfg(Object.assign({ mes: "2027-01", sedes: 1, regalia: 10, backoffice_on: false, cuota_usd: 400, precio_usd: 0, central_usd: 0, tc: 1 }, o)), o), prest);
  const m = mig({ anios_deuda: 2 });
  assert.strictEqual(m.crowdDespues, 2400); assert.strictEqual(m.plan.length, 24); assert.strictEqual(m.finPlan, "2029-01");
  const de = (k) => m.meses.find((x) => x.mes === k);
  assert.strictEqual(de("2027-01").capital, 0); assert.strictEqual(de("2027-01").deudaCrowd, 2400);
  assert.strictEqual(de("2027-02").capital, 100); assert.strictEqual(de("2027-02").extra, 32); assert.strictEqual(de("2027-02").egresos, 940 - 600 - 40 + 32 + 100);
  assert.strictEqual(de("2027-03").extra, 30);                                    // baja primero la del 24 %: 100 × 2 %
  assert.strictEqual(de("2029-01").deudaCrowd, 0); assert.strictEqual(de("2029-02").extra, 0); assert.strictEqual(de("2029-02").egresos, 300);
  assert.strictEqual(Math.round(m.meses.reduce((s, x) => s + (x.capital || 0), 0)), 2400);
  /* la fila del precio simulado da lo mismo que el mes tipo */
  assert.ok(Math.abs(m.metas.fila(400).resultado - m.tipo.resultado) < 0.05);
  const z = mig({ anios_deuda: 0 }); assert.strictEqual(z.plan.length, 0); assert.strictEqual(z.meses[39].deudaCrowd, 2400); assert.strictEqual(z.meses[39].extra, 32);
  const c = mig({ anios_deuda: 0, central_mes: 50 }); assert.strictEqual(c.tipo.central, 50); assert.strictEqual(c.tipo.egresos, 940 - 600 - 8 + 50);
});
test("central: de la planilla quedan la oficina y los proveedores fijos, con lo más alto de 3 meses", () => {
  const cab = '"","Detalle","Octubre (2026)","Noviembre (2026)","Diciembre (2026)"\n';
  const f = {
    "3.Planilla Sueldo": [{ g: P.csv(cab + '"25","Oficina","900,00","1.000,00","-"\n"25","Entrenadores","500,00","500,00","500,00"\n"","TOTAL","1.400,00","1.500,00","500,00"') }],
    "4.Proveedores Fijos": [{ g: P.csv(cab + '"7","Sistema","300,00","300,00","300,00"\n"","TOTAL","300,00","300,00","300,00"') }],
    "7.Creditos Bancarios": [{ g: P.csv(cab + '"7","Oficina banco","300,00","300,00","300,00"') }]
  };
  const l = E.central(P, f, "2026-12", new Date(2026, 11, 20));
  assert.deepStrictEqual(l.map((x) => [x.c, x.m]), [["Oficina", 1000], ["Sistema", 300]]);
});
test("lo que sobra de la venta paga bancos y después terceros; queda lo libre", () => {
  assert.deepStrictEqual(E.saldoDe("Banco Uno (50.000,00) Compra Saldo deuda Actual al 01/01/2020 (12.345.67)"), { monto: 12345.67, fecha: "01/01/2020" });
  assert.strictEqual(E.saldoDe("Cooperativa Dos (33.000) Capital"), null);
  const f = {
    "7.Creditos Bancarios": [{ g: P.csv('"Fecha","Detalle del Creditos","Clasificacion","Noviembre (2026)","Diciembre (2026)"\n"","CREDITOS BANCARIOS","","50,00","-"\n"10","Banco Uno (900) saldo deuda actual (400,00)","Creditos Bancarios","50,00","-"\n"15","Cooperativa Dos","Creditos Bancarios","30,00","30,00"\n"","Total","","80,00","30,00"') }],
    "8.Prestamos por Pagar": [{ g: P.csv('"Fecha","Cuenta","Diciembre (2026)","Enero (2027)","Febrero (2027)"\n"","Prestamo A","10,00","20,00","30,00"\n"","Prestamo B","10,00","5,00",""\n"","TOTAL","20,00","25,00","30,00"') }]
  };
  const l = E.otrasDeudas(P, f, "2026-12", "2027-01", new Date(2026, 11, 20), [{ n: "Proveedor", monto: 40 }], { proveedor: "2027-02" });
  assert.deepStrictEqual(l.map((x) => [x.tipo, x.saldo, x.cuota || 0]), [["banco", 400, 50], ["banco", null, 30], ["tercero", 50, 0], ["tercero", 5, 0], ["tercero", 80, 0]]);
  const x = E.pagarOtras(l, 430);
  assert.deepStrictEqual([x.banco, x.tercero, x.libre, x.queda, x.menosBanco, x.sinSaldo], [400, 30, 0, 105, 50, 1]);
  assert.deepStrictEqual(x.quita.cuotas, { "2027-01": 20, "2027-02": 10 });

  const meses = []; for (let i = 0; i < 16; i++) meses.push(P.sumarMes("2026-12", i));
  const C = { mesHoy: "2026-12", ajustes: { crec_gas: 0 }, baseIng: { texto: "x" }, extraMes: 12, meses: meses.map((k) => { const cu = { "2027-01": 25, "2027-02": 30 }[k] || 0, te = { "2027-01": 40, "2027-02": 40 }[k] || 0; return { mes: k, ingresos: 1000, egresos: 692 + cu + te, extra: 12, cuotas: cu, temporales: te, fuenteIng: "proy", fuenteGas: "proy" }; }) };
  const L = { meses: meses.map((k) => ({ mes: k, egresos: 600 })) }, prest = [{ id: "a", acreedor: "A", moneda: "LOCAL", saldo: 1200, tasa: 12, cuotas: {} }];
  const mig = (precio) => E.migracion(L, C, Object.assign(E.migracionCfg({ mes: "2027-01", sedes: 1, regalia: 10, backoffice_on: false, cuota_usd: precio, precio_usd: 0, central_usd: 0, tc: 1, anios_deuda: 0 }), { otras: l }), prest);
  const m = mig(2000), de = (k) => m.meses.find((z) => z.mes === k);           // 1200 crowdfunding + 400 banco + 135 terceros = 265 libres
  assert.strictEqual(m.deuda.sobra, 800); assert.strictEqual(m.otras.libre, 265); assert.strictEqual(m.caja, 265); assert.strictEqual(m.metas.usdLibre, 1735);
  assert.strictEqual(de("2027-01").egresos, 30); assert.strictEqual(de("2027-01").cuotas, 0); assert.strictEqual(de("2027-01").pagoDeuda, 1735);
  assert.strictEqual(m.tipo.egresos, 30); assert.ok(Math.abs(m.metas.fila(2000).resultado - m.tipo.resultado) < 0.05); assert.strictEqual(m.metas.fila(2000).libre, 265);
  const z = mig(1000); assert.strictEqual(z.otras.libre, 0); assert.strictEqual(z.otras.pagado, 0); assert.strictEqual(z.meses[1].cuotas, 25);
});
test("franquicias nuevas: promedios de las sucursales y lo que deja cada una, una por una", () => {
  const R = E.promedios([{ n: "A", prom: 100 }, { n: "B", prom: 300 }, { n: "C", prom: 0 }, { n: "D", prom: 140 }, { n: "F", prom: 200 }]);
  assert.deepStrictEqual([R.promedio, R.medio, R.mas, R.menos, R.lista.length], [185, 170, 300, 100, 4]);
  assert.strictEqual(E.promedios([]), null);
  const x = E.nuevas({ n: 2, cada: 6, venta: 1000, pct: 0.1, cuota: 500, costo: 20, sube: 0, desde: "2027-07", hasta: 2028, crec_ing: 10, crec_gas: 0 });
  assert.strictEqual(x.porMes, 80); assert.deepStrictEqual(x.lista.map((z) => z.abre), ["2027-07", "2028-01"]); assert.strictEqual(x.lista[1].mesTodas, 160);
  assert.strictEqual(x.lista[0].ventas1, 6 * 1000 + 6 * 1100); assert.strictEqual(x.lista[0].gana1, 1260 - 240 + 500);
  assert.deepStrictEqual(x.anios.map((a) => [a.anio, a.abiertas, a.ventas, a.cuotas, a.gana]), [[2027, 1, 6000, 500, 980], [2028, 2, 26400, 500, 2660]]);
  assert.strictEqual(x.total, 3640);
  const s = E.nuevas({ n: 1, cada: 1, venta: 1200, pct: 0.1, cuota: 0, costo: 0, sube: 4, desde: "2027-01", hasta: 2027, crec_ing: 0, crec_gas: 0 });
  assert.strictEqual(s.lista[0].ventas1, 300 + 600 + 900 + 1200 * 9);
});
test("un crédito sin saldo escrito usa el monto original; sin bancos desaparece toda su cuota", () => {
  assert.strictEqual(E.originalDe("Cooperativa X (Nº123).-(5.000) Capital / (2.000,50) Otro"), 7000.5);
  assert.strictEqual(E.originalDe("Banco Z (Nº123) (300$)"), null);
  const otras = [{ k: "a", tipo: "banco", n: "A", saldo: 100, cuota: 30 }, { k: "b", tipo: "banco", n: "B", saldo: 300, cuota: 10 }];
  const meses = ["2026-12", "2027-01", "2027-02"], C = { mesHoy: "2026-12", ajustes: { crec_gas: 0 }, baseIng: { texto: "x" }, extraMes: 10, meses: meses.map((k) => ({ mes: k, ingresos: 1000, egresos: 710, extra: 10, fuenteIng: "proy", fuenteGas: "proy" })) };
  const L = { meses: meses.map((k) => ({ mes: k, egresos: 600 })) }, prest = [{ id: "a", acreedor: "A", moneda: "LOCAL", saldo: 1000, tasa: 12, cuotas: {} }];
  const mig = (v) => E.migracion(L, C, Object.assign(E.migracionCfg({ mes: "2027-01", sedes: 1, regalia: 10, backoffice_on: false, cuota_usd: v, precio_usd: 0, central_usd: 0, tc: 1, anios_deuda: 0 }), { otras, banco_parte: 0.8 }), prest);
  const t = mig(1500); assert.strictEqual(t.otras.sinBancos, true); assert.strictEqual(t.caja, 100); assert.strictEqual(t.tipo.menosBanco, 80); assert.strictEqual(t.tipo.egresos, 20);
  const u = mig(1100); assert.strictEqual(u.otras.sinBancos, false); assert.strictEqual(u.tipo.menosBanco, 60); assert.strictEqual(u.tipo.egresos, 40);
  assert.ok(Math.abs(u.metas.fila(1500).resultado - t.tipo.resultado) < 0.05);
});
test("crecimiento: las aperturas se aceleran, lo puesto a mano manda y los años cierran con sus meses", () => {
  const base = []; for (let y = 2027; y < 2037; y++) for (let m = 1; m <= 12; m++) base.push({ mes: y + "-" + String(m).padStart(2, "0"), red: 1000, cobro: 100, gasto: 60, deuda: y === 2027 ? 10 : 0 });
  const x = { base, sedes: 10, desde: "2027-01", anios: 10, ritmo: 20, venta: 100, pct: 0.1, cuota: 50, costo: 2, sube: 0, crec_ing: 0, crec_gas: 0 };
  const r = E.expansion(x), ab = r.anios.map((a) => a.abre);
  assert.strictEqual(r.anios.length, 10); assert.deepStrictEqual(ab.slice(0, 5), [2, 2, 3, 3, 4]); assert.ok(ab.every((n, i) => !i || n >= ab[i - 1])); assert.strictEqual(r.abiertas, 10 + ab.reduce((s, n) => s + n, 0));
  r.anios.forEach((a) => { assert.ok(Math.abs(a.gana - a.meses.reduce((s, m) => s + m.gana, 0)) < 0.05); assert.strictEqual(a.meses[a.meses.length - 1].abiertas, a.abiertas); });
  const cero = E.expansion(Object.assign({}, x, { ritmo: 0 })); assert.strictEqual(cero.total, 120 * 40 - 120); assert.strictEqual(cero.nuevas, 0);
  const m = E.expansion(Object.assign({}, x, { mano: { 2028: 10 } })); assert.deepStrictEqual([m.anios[0].abre, m.anios[1].abre, m.anios[1].manual, m.anios[2].inicio], [2, 10, true, 22]); assert.ok(m.anios[2].abre > r.anios[2].abre);
  const uno = E.expansion(Object.assign({}, x, { ritmo: 0, anios: 1, mano: { 2027: 1 } })).anios[0], n = uno.meses.filter((k) => k.abiertas === 11).length;
  assert.strictEqual(uno.gana, 120 * 4 - 120 + 50 + n * 8); assert.strictEqual(uno.cuotas, 50);
});
test("elegir qué deudas se pagan: lo que no se marca se sigue debiendo y su cuota sigue", () => {
  const l = [{ k: "b", tipo: "banco", n: "Banco A", saldo: 300, cuota: 30 }, { k: "t1", tipo: "tercero", n: "Uno", saldo: 100, rub: "cuotas", porMes: { "2027-01": 50, "2027-02": 50 } }, { k: "t2", tipo: "tercero", n: "Dos", saldo: 80, rub: "cuotas", porMes: { "2027-01": 80 } }];
  const todo = E.pagarOtras(l, 1000); assert.deepStrictEqual([todo.banco, todo.tercero, todo.libre, todo.queda, todo.dejada], [300, 180, 520, 0, 0]);
  const x = E.pagarOtras(l.map((z) => Object.assign({}, z, { no: z.k === "t1" })), 1000);
  assert.deepStrictEqual([x.tercero, x.libre, x.queda, x.dejada], [80, 620, 100, 100]); assert.deepStrictEqual(x.quita.cuotas, { "2027-01": 80 });
  const b = E.pagarOtras(l.map((z) => Object.assign({}, z, { no: z.k === "b" })), 1000); assert.deepStrictEqual([b.banco, b.menosBanco, b.parteBanco, b.sinBancos], [0, 0, 0, false]);
});

test("un año con meses de egresos a medio guardar se avisa; con los egresos completos, no", () => {
  const m = (mes, egresos) => ({ mes, egresos, extra: 10 }), p = (l) => ({ mesHoy: "2030-04", baseGas: { valor: 100 }, meses: l });
  assert.strictEqual(E.egresosIncompletos(p([m("2030-01", 40), m("2030-02", 59), m("2030-03", 95), m("2030-04", 0), m("2029-12", 1)])), 2);
  assert.strictEqual(E.egresosIncompletos(p([m("2030-01", 100), m("2030-02", null)])), 0);
});
