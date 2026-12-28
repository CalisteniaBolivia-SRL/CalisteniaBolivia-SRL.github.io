/* Publicación de funciones: con el cupo de CPU lleno espera y reintenta solo las que fallaron. */
const test = require("node:test"); const assert = require("node:assert");
const { leerSalida, publicar } = require("../.github/scripts/publicar-funciones.js");

const bien = (f) => `\x1b[32m✔ \x1b[39m \x1b[1m\x1b[32mfunctions[${f}(southamerica-east1)]\x1b[39m\x1b[22m Successful update operation.\n`;
const sinCupo = (f) => `Could not create or update Cloud Run service ${f.toLowerCase()}, Container Healthcheck failed. Quota exceeded for total allowable CPU per project per region.\n`;
const nombres = (n) => Array.from({ length: n }, (_, i) => "fn" + i);

// Google de mentira: cada publicación ocupa 1 CPU durante 15 minutos y hay `cupo` libres.
function google(cupo, rotas = []) {
  const g = { reloj: 0, usos: [], veces: {}, lotes: [], log: () => {} };
  g.ahora = () => g.reloj; g.esperar = async (ms) => { g.reloj += ms; };
  g.desplegar = async (lote) => {
    g.lotes.push(lote); g.reloj += 75e3; g.usos = g.usos.filter((t) => g.reloj - t < 15 * 60e3);
    let salida = "", codigo = 0;
    for (const f of lote) {
      g.veces[f] = (g.veces[f] || 0) + 1;
      if (rotas.includes(f)) { codigo = 1; salida += `Error Failed to update function ${f}\n`; } else if (g.usos.length >= cupo) { codigo = 1; salida += sinCupo(f); } else { g.usos.push(g.reloj); salida += bien(f); }
    }
    return { codigo, salida };
  };
  return g;
}

test("lee la salida: publicadas, sin cupo y otros errores", () => {
  assert.deepEqual(leerSalida(["liveToken", "inmueblesDia", "auto"], 1, bien("liveToken") + sinCupo("inmueblesDia")), { bien: ["liveToken"], cupo: ["inmueblesDia"], otro: ["auto"] });
  assert.deepEqual(leerSalida(["a", "b"], 0, ""), { bien: ["a", "b"], cupo: [], otro: [] });
});
test("con cupo de sobra: una vez cada una y sin esperas", async () => {
  const g = google(100), r = await publicar(nombres(37), g);
  assert.equal(r.publicadas.length, 37); assert.deepEqual(r.fallidas, []); assert.equal(g.lotes.length, 7); assert.equal(g.reloj, 7 * 75e3);
});
test("cupo para 20: terminan las 37 y ninguna publicada se vuelve a publicar", async () => {
  const g = google(20), hechas = new Set(), original = g.desplegar;
  g.desplegar = async (lote) => { for (const f of lote) assert.ok(!hechas.has(f), f + " ya estaba publicada"); const s = await original(lote); leerSalida(lote, s.codigo, s.salida).bien.forEach((f) => hechas.add(f)); return s; };
  const r = await publicar(nombres(37), g);
  assert.deepEqual(r.fallidas, []); assert.equal(hechas.size, 37); assert.ok(g.reloj < 40 * 60e3);
});
test("una función rota: 3 intentos, se nombra solo esa y el resto sale", async () => {
  const g = google(100, ["fn3"]), r = await publicar(nombres(37), g);
  assert.deepEqual(r.fallidas, ["fn3"]); assert.equal(r.publicadas.length, 36); assert.equal(g.veces.fn3, 3); assert.equal(g.veces.fn0, 1);
});
test("sin cupo nunca: corta y avisa cuáles faltaron", async () => {
  const g = google(0), r = await publicar(nombres(37), g);
  assert.equal(r.publicadas.length, 0); assert.equal(new Set(r.fallidas).size, 37); assert.equal(r.fallidas.length, 37); assert.ok(g.reloj < 85 * 60e3);
});
