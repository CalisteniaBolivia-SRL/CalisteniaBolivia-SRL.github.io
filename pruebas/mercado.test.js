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
  assert.equal(n.fr.quedaFranq, 2250); assert.equal(n.fr.recupera, 37.8);                            // 85.000 / 2.250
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
  const r = await M.analizar(AHORA, cae, db);
  assert.equal(r.lista.length, 35); assert.ok(r.fallas.length > 8); assert.ok(db.D["merc_hist/2026-12"].dias["24"].foto.PE);
  const r2 = await M.analizar(new Date("2026-12-25T12:00:00Z"), cae, db);
  assert.equal(db.D["merc_estado/ultimo"].contra, "2026-12-24"); assert.equal(r2.dia, "2026-12-25"); assert.deepStrictEqual(Object.keys(db.D["merc_hist/2026-12"].dias), ["24", "25"]);
  const vacia = base(); await assert.rejects(M.analizar(AHORA, cae, vacia)); assert.deepStrictEqual(vacia.D, {});
});
test("la historia de monedas conserva 1 día, 30 días y 1 año, también después de muchos días seguidos", async () => {
  const db = base({ "merc_estado/crudo": crudo() });
  const red = async (u) => { if (!/currency-api/.test(u)) throw new Error("sin red"); const t = {}; L.PAISES.forEach((p) => { t[p.m.toLowerCase()] = 10; }); return { ok: true, json: async () => ({ usd: t }) }; };
  for (let i = 0; i < 60; i++) { const r = await M.analizar(new Date(+AHORA + i * 864e5), red, db); const pe = r.lista.find((x) => x.c === "PE").cambio; assert.ok(pe.d1 !== null && pe.d30 !== null && pe.d365 !== null && pe.vol !== null, "día " + i); assert.ok(pe.serie.length < 60); }
});
