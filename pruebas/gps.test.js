/* GPS de zonas: el cálculo (gps-logica.js), con una ciudad inventada en cuadrícula. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const L = require("../dashboard/gps-logica.js"), D = path.join(__dirname, "..", "dashboard");
const LA = -17, LO = -66, P = 0.001; // unos 110 m por cuadra
/* 21 × 21 cuadras. Filas pares hacia el este y nones hacia el oeste (una mano); columnas de doble mano; la fila 10 es la avenida. */
function ciudad() {
    const el = [], g = (f) => Array.from({ length: 21 }, (_, k) => f(k)); let id = 1;
    for (let i = 0; i <= 20; i++) for (let k = 0; k <= 20; k++) el.push({ type: "node", id: i * 100 + k + 1, lat: LA + i * P, lon: LO + k * P });
    for (let i = 0; i <= 20; i++) { const av = i === 10, n = g((k) => i * 100 + k + 1); el.push({ type: "way", id: id++, nodes: !av && i % 2 ? n.reverse() : n, tags: { highway: av ? "primary" : "residential", name: av ? "Avenida Central" : "Calle " + i, ...(av ? {} : { oneway: "yes" }) } }); }
    for (let k = 0; k <= 20; k++) el.push({ type: "way", id: id++, nodes: g((i) => i * 100 + k + 1), tags: { highway: "residential", name: "Pasaje " + k } });
    return { elements: el };
}
const caja = [LA - P, LO - P, LA + 21 * P, LO + 21 * P], G = L.armarRed(L.compactar(ciudad(), "2027-01-01", caja));
const zona = (i, k, n) => ({ lat: LA + i * P, lon: LO + k * P, avenida: n ? { n: n } : null });
const desde = (la, lo) => L.cerca(G, la, lo, 90).map((x) => ({ e: x.e, x: x.x, c: x.d / 3 }));
const planDe = (zs, largo, d, fijo) => { const p = L.planear(G, d, zs.map((z) => ({ t: L.tramosDe(G, z, largo) })), fijo); return p && L.ruta(G, p, d); };
test("rumbos y distancias", () => { assert.ok(Math.abs(L.metros(LA, LO, LA + P, LO) - 111) < 2); assert.equal(Math.round(L.rumbo(LA, LO, LA, LO + P)), 90); assert.equal(L.giro(350, 10), 20); assert.equal(L.giro(10, 350), -20); });
test("recorre la avenida a lo largo, no solo llega", () => {
    const R = planDe([zona(10, 10, "Avenida Central")], 1200, desde(LA + 2 * P, LO + 2 * P)), z = R.Z[0]; assert.ok(z.b - z.a > 900, "recorre " + (z.b - z.a)); assert.equal(z.n, "Avenida Central");
    L.parte(R, z.a + 5, z.b - 5).forEach((p) => assert.ok(Math.abs(p[0] - (LA + 10 * P)) < 2e-5, "se sale de la avenida"));
});
test("solo llegar: sin tramo de avenida", () => { const R = planDe([zona(10, 10, "Avenida Central")], 0, desde(LA, LO)); assert.ok(R.Z[0].b - R.Z[0].a < 130); });
test("respeta las calles de una mano", () => {
    const R = planDe([zona(5, 2, "Calle 5"), zona(12, 15, "Calle 12")], 800, desde(LA + 5 * P, LO + 15 * P)); let n = 0;
    for (let i = 1; i < R.la.length; i++) { const f = Math.round((R.la[i] - LA) / P), dx = R.lo[i] - R.lo[i - 1]; if (Math.abs(R.la[i] - R.la[i - 1]) > 1e-6 || Math.abs(dx) < 1e-6 || f === 10 || Math.abs(LA + f * P - R.la[i]) > 1e-6) continue; n++; assert.equal(dx > 0, f % 2 === 0, "contramano en la calle " + f); } assert.ok(n > 3);
});
test("orden más corto o el de la lista", () => {
    const zs = [zona(18, 10, "Calle 18"), zona(2, 10, "Calle 2"), zona(10, 10, "Avenida Central")], d = desde(LA, LO + 10 * P), a = planDe(zs, 0, d, false), b = planDe(zs, 0, d, true);
    assert.deepEqual(a.Z.map((z) => z.z), [1, 2, 0]); assert.deepEqual(b.Z.map((z) => z.z), [0, 1, 2]); assert.ok(a.total < b.total);
});
function manejar(R, ruido) { const V = L.nuevoViaje(R), voz = [], sale = []; let fuera = 0; for (let m = 0; m <= R.total + 12; m += 10) { const p = L.parte(R, Math.min(m, R.total), Math.min(m, R.total))[0], q = L.parte(R, Math.min(m + 5, R.total), R.total)[0], r = ruido ? Math.sin(m) * 5e-5 : 0, o = L.avanzar(V, { lat: p[0] + r, lon: p[1] - r, prec: 8, vel: 10, rumbo: L.metros(p[0], p[1], q[0], q[1]) > 1 ? L.rumbo(p[0], p[1], q[0], q[1]) : null }); voz.push(...o.voz); sale.push(...o.sale); fuera = Math.max(fuera, o.fuera); } return { V, voz, sale, fuera }; }
test("manejando con ruido de GPS: avisa los giros, no se pierde y completa todas las zonas", () => {
    const R = planDe([zona(10, 5, "Avenida Central"), zona(16, 15, "Calle 16")], 1200, desde(LA, LO)), r = manejar(R, true); assert.ok(r.fuera < 3, "fuera " + r.fuera); assert.equal(r.sale.length, 2); assert.ok(r.V.listo); assert.ok(r.voz.some((t) => /^Ahora girá a la (derecha|izquierda)/.test(t)), r.voz.join("|")); assert.ok(r.voz.every((t) => !/undefined|NaN/.test(t)));
});
test("si se va por otra calle, lo nota", () => { const R = planDe([zona(10, 10, "Avenida Central")], 1200, desde(LA, LO)), V = L.nuevoViaje(R); let o; for (let i = 0; i < 6; i++) o = L.avanzar(V, { lat: LA + 19.5 * P, lon: LO + (1 + i * 0.1) * P, prec: 8, vel: 10, rumbo: 90 }); assert.ok(o.fuera >= 3); });
test("lejos de todo: no inventa un punto de salida", () => assert.equal(desde(LA + 1, LO + 1).length, 0));
test("textos de las maniobras", () => { assert.match(L.texto({ t: "der", n: "Avenida Central", g: 90 }), /derecha.*Avenida Central/); assert.equal(typeof L.decir(1500), "string"); });
test("locales: ordena y compara", () => { const l = L.comparar([{ id: "a", precio: 1000, m2: 100, moneda: "Bs", fecha: "1" }, { id: "b", fecha: "2" }], 0); assert.equal(l.length, 2); });
test("ciudades guardadas: el índice coincide con los archivos y cubre la ciudad", () => {
    const I = JSON.parse(fs.readFileSync(path.join(D, "calles", "indice.json"))), A = JSON.parse(fs.readFileSync(path.join(D, "ciudades-america.json"))).paises; assert.ok(I.ciudades.length);
    I.ciudades.forEach((c) => { const d = JSON.parse(fs.readFileSync(path.join(D, "calles", c.id + ".json"))); assert.deepEqual(d.b, c.b); assert.ok(d.w.length > 500, c.n); assert.ok(c.b[0] < c.c[0] && c.c[0] < c.b[2] && c.b[1] < c.c[1] && c.c[1] < c.b[3]); assert.ok(A[c.p].c.some((x) => x[0] === c.n && x[1] === c.c[0] && x[2] === c.c[1]), c.n); assert.ok(JSON.parse(fs.readFileSync(path.join(D, "calles", c.id + "-lugares.json"))).elements.length > 200); });
});
test("sin datos privados ni ubicación hacia afuera", () => { const js = fs.readFileSync(path.join(D, "gps.js"), "utf8"); assert.ok(!/fetch\([^)]*(pos|lat)/.test(js)); ["bolivia", "paraguay"].forEach((p) => assert.ok(fs.readFileSync(path.join(D, "modulos.js"), "utf8").includes("gps_zonas"))); });
