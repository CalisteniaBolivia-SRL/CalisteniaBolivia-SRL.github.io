/* La página de siempre y la copia de respaldo pueden llamar a las funciones; ninguna función arma su propia lista. */
const test = require("node:test"), assert = require("node:assert"), fs = require("node:fs"), path = require("node:path");
const F = path.join(__dirname, "../functions"), O = require("../functions/origenes.js");
test("orígenes: solo las dos direcciones del centro de mando", () => {
  if (!process.env.ORIGEN_EXTRA) assert.deepStrictEqual(O, ["https://calisteniabolivia-srl.github.io", "https://centro-de-comando-a57cf.web.app"]);
  for (const f of fs.readdirSync(F).filter((x) => x.endsWith(".js") && x !== "origenes.js")) assert.ok(!/const ORIGENES = \["https:/.test(fs.readFileSync(path.join(F, f), "utf8")), f + " tiene su propia lista");
});
test("copia de respaldo: no se suben servidores, pruebas ni archivos internos", () => {
  const h = JSON.parse(fs.readFileSync(path.join(__dirname, "../firebase.json"), "utf8")).hosting; for (const x of ["functions/**", "pruebas/**", ".git/**", ".github/**", ".claude/**", "**/.env*", "firestore.*"]) assert.ok(h.ignore.includes(x), x);
});
