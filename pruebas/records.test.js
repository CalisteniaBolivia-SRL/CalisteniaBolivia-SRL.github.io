const test = require("node:test"), assert = require("node:assert");
const R = require("../dashboard/records-logica.js");
test("muro de récords: ranking por sucursal, mejor marca de cada alumno y formato", () => {
  const m = [
    { alumno: "Ana Uno", sexo: "M", ejercicio: "dominadas", marca: 8, sucursal: "Cristo", fecha: "2026-12-01" },
    { alumno: "ana uno", sexo: "M", ejercicio: "dominadas", marca: 11, sucursal: "Cristo", fecha: "2026-12-05" },
    { alumno: "Beto Dos", sexo: "H", ejercicio: "dominadas", marca: 20, sucursal: "Calistenia Cristo", fecha: "2026-12-02" },
    { alumno: "Caro Tres", sexo: "M", ejercicio: "dominadas", marca: 15, sucursal: "Sur", fecha: "2026-12-02" },
    { alumno: "Beto Dos", sexo: "H", ejercicio: "plancha", marca: 185, sucursal: "Cristo", fecha: "2026-12-02" }];
  const t = R.tableros(m, "Calistenia Cristo");
  assert.equal(t.length, 2); assert.equal(t[0].M.length, 1); assert.equal(t[0].M[0].marca, 11); assert.equal(t[0].H[0].marca, 20);
  assert.equal(R.formato(185, "plancha"), "3:05 min"); assert.equal(R.formato(45, "l_sit"), "45 seg"); assert.equal(R.formato(1, "dominadas"), "1 rep");
  assert.equal(R.mismaSede("Santos Dumont", "Sur"), false); assert.equal(R.mismaSede("Sucursal Sur", "sur"), true);
  assert.equal(R.revisar({ ejercicio: "dominadas", alumno: "Ana Uno", sexo: "M", sucursal: "Cristo", marca: 12 }), null);
  assert.ok(R.revisar({ ejercicio: "dominadas", alumno: "Ana Uno", sexo: "M", sucursal: "Cristo", marca: 900 }));
});
