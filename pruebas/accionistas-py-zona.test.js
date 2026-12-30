/* Ingresos en vivo: cada país con su hora y su formato (en Paraguay quedaban vacíos y se usaba la hora de la PC). */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
test("Bolivia y Paraguay tienen zona horaria y formato propios", () => {
  const l = fs.readFileSync(path.join(__dirname, "../accionistas-py/index.html"), "utf8").match(/var TZ = BO [^\r\n]*?;/)[0];
  const de = (BO) => new Function("BO", l + "return [TZ, LOC, MON]")(BO);
  assert.deepStrictEqual(de(true), ["America/La_Paz", "es-BO", "Bs"]); assert.deepStrictEqual(de(false), ["America/Asuncion", "es-PY", "Gs"]);
});
