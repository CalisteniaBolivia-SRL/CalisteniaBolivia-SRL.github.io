const test = require("node:test");
const assert = require("node:assert");
const C = require("../functions/cambio.js")._internos;

test("Bolivia: oficial por día y referencial de la serie cerrada", () => {
  const html = '<table><tr><td>martes 1 de diciembre de 2026</td><td>11,91</td></tr>\n<tr><td> sábado 27 de junio de 2026 </td><td>9,73</td></tr><tr><td>cualquier cosa</td><td>x</td></tr></table>';
  assert.deepStrictEqual(C.leerOficialBo(html), { "2026-12-01": 11.91, "2026-06-27": 9.73 });
  const svg = '<text x="1" class="cell-text">31 de marzo de 2026</text> <text x="2" class="cell-value">8,95</text><text class="cell-text--highlight">26 de junio de 2026</text><text class="cell-value--highlight">9,96</text>';
  assert.deepStrictEqual(C.leerReferencialBo(svg), { "2026-03-31": 8.95, "2026-06-26": 9.96 });
});

test("Paraguay: grilla del año", () => {
  const tds = (l) => l.map((x) => '<td style="text-align:center;">' + x + "</td>").join("");
  const html = '<table><tr><th>Día</th><th>ENE</th></tr><tr><th scope="row">1</th>' + tds(["ND", "6.500,10", "ND", "ND", "ND", "ND", "ND", "ND", "ND", "ND", "ND", "6.321,18"]) + "</tr><tr><th>2</th>" + tds(["ND", "ND"]) + "</tr></table>";
  assert.deepStrictEqual(C.leerAnioPy(html, 2026), { "2026-02-01": 6500.1, "2026-12-01": 6321.18 });
});

test("se junta por mes: 6,96 fijo y referencial antes del 27/06/2026, oficial después", async () => {
  const m = C.armar({ "2026-06-26": 9.7, "2026-06-27": 9.73, "2026-12-01": 11.91, "2026-12-09": 12 }, { "2026-06-26": 9.96, "2026-07-01": 5 }, { "2026-12-01": 6321.18, "2026-01-05": 7000 }, "2026-04-01", "2026-12-05");
  assert.deepStrictEqual(m, { "2026-06": { "26": { br: 9.96, bo: 6.96 }, "27": { bo: 9.73 } }, "2026-12": { "01": { bo: 11.91, py: 6321.18 } } });
  /* Si un banco no responde, se guarda lo del otro y queda anotada la falla. */
  const docs = {}, db = { collection: (c) => ({ doc: (d) => ({ set: async (o) => { docs[c + "/" + d] = o; } }) }) };
  const fetchFn = async (url) => /bcp/.test(url) ? { ok: false, status: 403, text: async () => "" } : { ok: true, text: async () => /tco/.test(url) ? "<tr><td>martes 1 de diciembre de 2026</td><td>11,91</td></tr>" : "" };
  const r = await C.actualizar(new Date("2026-12-05T15:00:00Z"), fetchFn, db);
  assert.equal(r.fallas.length, 1); assert.match(r.fallas[0], /BCP/);
  assert.deepStrictEqual(docs["hold_tc/2026-12"].dias, { "01": { bo: 11.91 } });
  assert.deepStrictEqual(docs["hold_tc_estado/ultimo"].fallas, r.fallas);
});
