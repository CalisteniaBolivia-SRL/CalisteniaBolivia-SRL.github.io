const test = require("node:test");
const assert = require("node:assert");
const L = require("../functions/mercado-logica.js");
const M = require("../functions/mercado.js")._internos;

const AHORA = new Date("2026-12-24T12:00:00Z");
/* Datos inventados: todos los países iguales, salvo lo que cambia cada prueba. */
function crudo(cambios) {
  const wb = {}; const pon = (k, v) => { wb[k] = {}; L.PAISES.forEach((p, i) => { wb[k][p.i] = { v: typeof v === "function" ? v(p, i) : v, a: "2025" }; }); };
  pon("NY.GDP.PCAP.CD", 8000); pon("NY.GDP.PCAP.PP.CD", (p, i) => 15000 + i * 500); pon("SP.POP.TOTL", 2e7); pon("SP.URB.TOTL", 1.5e7); pon("SP.POP.1564.TO.ZS", 66);
  pon("PA.NUS.PPP", (p) => (p.m === "USD" ? 0.5 : 5)); pon("GOV_WGI_PV.EST", 0); pon("GOV_WGI_RL.EST", 0);
  const inf = {}, fx = {}, riesgo = {};
  L.PAISES.forEach((p) => { inf[p.i] = { 2025: 3, 2026: 3, 2027: 3 }; riesgo[p.c] = { nivel: 2, fecha: "2026-01-01" }; if (p.m !== "USD") fx[p.c] = Array.from({ length: 13 }, (_, i) => ({ f: new Date(AHORA - (12 - i) * 30.42 * 864e5).toISOString().slice(0, 10), v: 10 })); });
  const o = { wb, inf, fx, riesgo, par: {} }; if (cambios) cambios(o); return o;
}
const de = (l, c) => l.find((x) => x.c === c);

test("están los 35 países, sin repetir, y los pesos suman 100", () => {
  assert.equal(L.PAISES.length, 35); assert.equal(new Set(L.PAISES.map((p) => p.c)).size, 35); assert.equal(new Set(L.PAISES.map((p) => p.i)).size, 35);
  Object.values(L.PESOS).forEach((p) => assert.equal(Object.values(p).reduce((a, b) => a + b, 0), 100));
});
test("la moneda que pierde valor da negativo y baja la nota", () => {
  const s = [{ f: "2025-12-24", v: 10 }, { f: "2026-11-24", v: 19 }, { f: "2026-12-23", v: 20 }, { f: "2026-12-24", v: 20 }], m = L.moneda(s, AHORA);
  assert.equal(m.d365, -50); assert.equal(m.d1, 0); assert.equal(Math.round(m.d30), -5);
  const a = L.calcular(crudo(), {}, AHORA), b = L.calcular(crudo((o) => { o.fx.PE = o.fx.PE.map((x, i) => ({ f: x.f, v: 5 + i * 5 / 12 })); }), {}, AHORA);
  assert.ok(de(b, "PE").partes.fr.moneda < de(a, "PE").partes.fr.moneda);
});
test("negocio: cuenta hecha a mano para un país igual a la sede tipo", () => {
  const n = L.negocio({ reg: 10, cit: 20, div: 0 }, L.BASE, 1, 1, 1);
  assert.equal(n.fr.cuota, 22500); assert.equal(n.fr.mes, 1395); assert.equal(n.fr.anio1, 39240);   // 1.550 − 10 %
  assert.equal(n.fr.quedaFranq, 3250); assert.equal(n.fr.recupera, 26.2);                            // 85.000 / 3.250: con paquete administrativo no paga administración propia
  assert.equal(L.negocio({ reg: 10, cit: 20, div: 0 }, Object.assign({}, L.BASE, { backoffice_on: false }), 1, 1, 1).fr.quedaFranq, 2800);
  assert.equal(n.su.mes, 3040); assert.equal(n.su.recupera, 19.7);                                    // 3.800 − 20 %
});
test("la sede tipo del módulo Franquicias manda sobre la de fábrica; lo vacío no la pisa", () => {
  const a = de(L.calcular(crudo(), {}, AHORA), "PE"), b = de(L.calcular(crudo(), { cuota: 50000, ingresos: "" }, AHORA), "PE");
  assert.equal(b.neg.fr.cuota, a.neg.fr.cuota * 2); assert.equal(b.neg.ingresos, a.neg.ingresos);
});
test("frenos: Cuba siempre, y cualquier país con riesgo 4; los chicos tienen tope", () => {
  const l = L.calcular(crudo((o) => { o.riesgo.PE = { nivel: 4 }; o.wb["SP.URB.TOTL"].BRB.v = 2e5; }), {}, AHORA);
  ["CU", "PE"].forEach((c) => { assert.ok(de(l, c).nota.fr <= 25); assert.equal(de(l, c).ver.fr, "no"); });
  assert.ok(de(l, "BB").nota.fr <= 45); assert.ok(de(l, "BB").nota.su <= 45);
});
test("sin datos no inventa ni rompe: lo dice", () => {
  const l = L.calcular(crudo((o) => { delete o.wb["PA.NUS.PPP"].VEN; delete o.inf.VEN; delete o.fx.VE; }), {}, AHORA), v = de(l, "VE");
  assert.ok(v.estimado); assert.ok(v.faltan.includes("nivel de precios") && v.faltan.includes("inflación") && v.faltan.includes("tipo de cambio"));
  l.forEach((x) => ["fr", "su", "mo"].forEach((k) => assert.ok(x.nota[k] >= 0 && x.nota[k] <= 100, x.c + k)));
  assert.ok(!/NaN|undefined|null/.test(L.resumen(l).join(" ") + l.map((x) => x.pro.concat(x.contra).join(" ")).join(" ")));
});
test("novedades: moneda, riesgo y sin comparación el primer día; Bolivia y Paraguay no compiten", () => {
  const a = L.calcular(crudo(), {}, AHORA), b = L.calcular(crudo((o) => { o.fx.CO[o.fx.CO.length - 1].v = 11; o.riesgo.CL = { nivel: 3 }; }), {}, AHORA), n = L.novedades(b, L.foto(a)).map((x) => x.t).join("|");
  assert.match(n, /Colombia: la moneda perdió 9,1 %/); assert.match(n, /Chile: el riesgo de seguridad subió de nivel 2 a 3/);
  assert.deepStrictEqual(L.novedades(a, null), []); assert.ok(!L.orden(a, "fr", true).some((x) => x.c === "BO" || x.c === "PY"));
});
test("lectura de las fuentes", () => {
  const T = L.PAISES.map((p) => ({ Title: p.en + (p.c === "MX" ? " Travel Advisory" : "") + " - Level " + (p.c === "HT" ? 4 : 2) + ": x", Updated: "2026-12-01T00:00:00" }));
  const r = M.leerRiesgo(T); assert.equal(r.HT.nivel, 4); assert.equal(r.MX.nivel, 2); assert.equal(r.DM.fecha, "2026-12-01"); assert.throws(() => M.leerRiesgo([{ Title: "otra cosa" }]));
  assert.deepStrictEqual(M.leerCalle([{ casa: "oficial", compra: 10, venta: 12 }, { casa: "blue", compra: 20, venta: 24 }], "blue"), { v: 22, of: 11 });
  assert.deepStrictEqual(M.leerWB([{}, [{ countryiso3code: "PER", value: 3, date: "2025" }, { countryiso3code: "CUB", value: null, date: "2025" }]]), { PER: { v: 3, a: "2025" } });
});
function base(inicial) { const D = Object.assign({}, inicial); return { D, collection: (c) => ({ doc: (d) => ({ get: async () => ({ exists: !!D[c + "/" + d], data: () => D[c + "/" + d] }), set: async (o, op) => { const k = c + "/" + d; o = JSON.parse(JSON.stringify(o)); D[k] = op && op.merge && D[k] ? { dias: Object.assign({}, D[k].dias, o.dias) } : o; } }) }) }; }
test("si se cae todo: usa lo guardado y avisa; sin nada guardado, falla y no pisa", async () => {
  const cae = async () => { throw new Error("sin red"); }, db = base({ "merc_estado/crudo": crudo() });
  const r = await M.analizar(AHORA, cae, db, cae);
  assert.equal(r.lista.length, 35); assert.ok(r.fallas.length > 8); assert.ok(db.D["merc_hist/2026-12"].dias["24"].foto.PE);
  const r2 = await M.analizar(new Date("2026-12-25T12:00:00Z"), cae, db, cae);
  assert.equal(db.D["merc_estado/ultimo"].contra, "2026-12-24"); assert.equal(r2.dia, "2026-12-25"); assert.deepStrictEqual(Object.keys(db.D["merc_hist/2026-12"].dias), ["24", "25"]);
  const vacia = base(); await assert.rejects(M.analizar(AHORA, cae, vacia, cae)); assert.deepStrictEqual(vacia.D, {});
});
test("la historia de monedas conserva 1 día, 30 días y 1 año, también después de muchos días seguidos", async () => {
  const db = base({ "merc_estado/crudo": crudo() });
  const red = async (u) => { if (!/currency-api/.test(u)) throw new Error("sin red"); const t = {}; L.PAISES.forEach((p) => { t[p.m.toLowerCase()] = 10; }); return { ok: true, json: async () => ({ usd: t }) }; };
  for (let i = 0; i < 60; i++) { const r = await M.analizar(new Date(+AHORA + i * 864e5), red, db, async () => ({ filas: [] })); const pe = r.lista.find((x) => x.c === "PE").cambio; assert.ok(pe.d1 !== null && pe.d30 !== null && pe.d365 !== null && pe.vol !== null, "día " + i); assert.ok(pe.serie.length < 60); }
});

/* ---------- La sede tipo real (números inventados) ---------- */
const MESES = M.mesesAntes("2026-12", 12);
const ventasDe = (f) => MESES.map((mes, i) => ({ mes, filas: f(i) }));
const linea = (a, s) => [{ rubro: "Alquiler", monto: a }, { rubro: "Sueldos", monto: s }];
test("sede real: promedia las sucursales activas; afuera oficina, cerradas y casi vacías; la nueva cuenta desde que abrió", () => {
  assert.deepStrictEqual([MESES[0], MESES[11]], ["2025-12", "2026-11"]);
  const v = ventasDe((i) => [{ grupo: "Uno", total: 1000 }, { grupo: "Dos ", total: 3000 }, { grupo: "Oficina central", total: 9e5 }, { grupo: "Mínima", total: 10 }].concat(i < 3 ? [{ grupo: "Cerrada", total: 5000 }] : []).concat(i >= 10 ? [{ grupo: "Nueva", total: 2000 }] : []));
  const r = L.sedeReal({ ventas: v, planilla: null, tc: 10, modelo: L.modelo({}), previo: null });
  assert.equal(r.origen.venta.n, 3); assert.equal(r.base.ingresos, 200);                       // (1.000 + 3.000 + 2.000) / 3 / 10
  assert.equal(r.base.costos, 100); assert.equal(r.base.admin_propia, 20); assert.equal(r.origen.costo, null);   // sin costos: proporción de Franquicias
  assert.equal(r.base.inversion, 60000); assert.equal(r.base.cuota, 25000);
});
test("sede real: el costo sale solo de sedes con alquiler y sueldos, en proporción a lo que venden", () => {
  const v = ventasDe(() => [{ grupo: "Uno", total: 1000 }, { grupo: "Dós", total: 3000 }, { grupo: "Tres", total: 2000 }]);
  const pl = { mes: "2026-12", sedes: { uno: { directo: 600, repartido: 50, lineas: linea(200, 400) }, dos: { directo: 1800, repartido: 150, lineas: linea(800, 1000) }, tres: { directo: 30, repartido: 1, lineas: [{ rubro: "Internet", monto: 30 }] } } };
  const r = L.sedeReal({ ventas: v, planilla: pl, tc: 10, modelo: L.modelo({}), previo: null });
  assert.equal(r.base.ingresos, 200); assert.equal(r.base.costos, 120); assert.deepStrictEqual(r.origen.costo, { n: 2, mes: "2026-12", comun: 10, viejo: false });   // 2.400 / 4.000 = 60 %
  const s = L.sedeReal({ ventas: null, planilla: null, tc: 10, modelo: L.modelo({}), previo: r.guardar });
  assert.equal(s.base.costos, 120); assert.ok(s.origen.venta.viejo && s.origen.costo.viejo);
  assert.equal(L.sedeReal({ ventas: null, planilla: pl, tc: 10, modelo: L.modelo({}), previo: null }).base.ingresos, 10000);
});
test("si la plata tarda más de 5 años en volver, no dice «Ir primero»", () => {
  const l = L.calcular(crudo(), Object.assign({}, L.BASE, { ingresos: 3000, costos: 2300, admin_propia: 300 }), AHORA);
  l.forEach((x) => ["fr", "su"].forEach((k) => { if (x.neg[k].recupera > 60) assert.ok(["mirar", "no"].includes(x.ver[k]), x.c); }));
  assert.ok(!/999/.test(L.resumen(l).join(" ") + l.map((x) => x.contra.join(" ")).join(" ")));
});
test("de punta a punta: guarda el origen, lo último bueno y el control de Paraguay sin mezclarlo con Bolivia", async () => {
  const py = {}; MESES.slice(6).forEach((m) => { py["snk_py/" + m] = { ventas: { a: { f: m + "-02", s: "k1", it: "x,1,400;y,2,100,2" }, b: { f: m + "-03", s: "k1", it: "x,1,9999", a: 1 } } }; });
  const db = base(Object.assign({ "merc_estado/crudo": crudo() }, py)), cae = async () => { throw new Error("sin red"); }, pedidos = [];
  const erp = async (n, a) => { pedidos.push(a); return { filas: [{ grupo: "Uno", total: 1000 }, { grupo: "Dos", total: 3000 }] }; };
  await M.analizar(AHORA, cae, db, erp);
  const u = db.D["merc_estado/ultimo"]; assert.equal(u.sede.ingresos, 200); assert.equal(pedidos.length, 12); assert.ok(pedidos.some((p) => p.desde === "2026-02-01" && p.hasta === "2026-02-28"));
  assert.equal(u.control.real, 60); assert.equal(u.control.sedes, 1); assert.ok(db.D["merc_estado/sede"].venta);   // 600 / 10; la anulada no suma
  await M.analizar(new Date("2026-12-25T12:00:00Z"), cae, db, cae);
  const w = db.D["merc_estado/ultimo"]; assert.equal(w.sede.ingresos, 200); assert.ok(w.origen.venta.viejo); assert.ok(w.fallas.some((f) => /Ventas por sucursal/.test(f)));
});
test("Dirección ve el módulo aunque su rol esté configurado sin él; el resto, solo si su rol lo tiene marcado", () => {
  const vm = require("node:vm"), fs = require("node:fs"), path = require("node:path");
  const c = { localStorage: { getItem: () => null, setItem() {} }, document: {} }; c.window = c;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../dashboard/modulos.js"), "utf8"), c);
  const ve = (pais, permisos, modulos) => c.CM_MODULOS.filtrar({ pais, permisos, modulos: modulos, cfg: {} }).tabs.some((m) => m.id === "estudio_mercado");
  ["bolivia", "paraguay"].forEach((p) => {
    assert.ok(ve(p, ["direccion"], ["ejecutiva"])); assert.ok(ve(p, ["direccion"], null)); assert.ok(ve(p, ["administracion"], ["estudio_mercado"]));
    assert.ok(!ve(p, ["administracion"], ["ejecutiva"])); assert.ok(!ve(p, ["atc"], ["atc"]));
  });
});
