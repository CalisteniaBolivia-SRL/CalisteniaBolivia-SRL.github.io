const test = require("node:test"); const assert = require("node:assert");
const D = require("../dashboard/documentos-logica.js");
const C = [{ key: "a", sucursal: "Cusis", padre: "", nombre: "Contratos" }, { key: "b", sucursal: "Cusis", padre: "a", nombre: "Alquiler" }, { key: "c", sucursal: "Sur", padre: "", nombre: "Permisos" }];
const A = [{ key: "x", sucursal: "Cusis", carpeta: "b", nombre: "Contrato 2026.pdf" }, { key: "y", sucursal: "Cusis", carpeta: "", nombre: "Plano.pdf" }];
test("carpetas e hijas por sucursal", () => {
  assert.deepEqual(D.hijas(C, "Cusis", "").map((c) => c.key), ["a"]);
  assert.deepEqual(D.hijas(C, "Cusis", "a").map((c) => c.key), ["b"]);
  assert.deepEqual(D.hijas(C, "Sur", "").map((c) => c.key), ["c"]);
});
test("ruta (migas) y ciclos", () => {
  assert.deepEqual(D.ruta(C, "b").map((c) => c.nombre), ["Contratos", "Alquiler"]);
  assert.deepEqual(D.ruta([{ key: "p", padre: "q" }, { key: "q", padre: "p" }], "p").length, 2);
});
test("borrar solo si está vacía", () => {
  assert.equal(D.vacia(C, A, "a"), false);   // tiene una subcarpeta
  assert.equal(D.vacia(C, A, "b"), false);   // tiene un archivo
  assert.equal(D.vacia(C, A, "c"), true);
});
test("nombres y archivos", () => {
  assert.equal(D.nombreCarpeta("  Contra/tos: 2026 "), "Contra tos 2026");
  assert.equal(D.nombreCarpeta("."), "");
  assert.equal(D.idSucursal("Santos Dumont"), "santos_dumont");
  assert.match(D.archivoValido({ name: "a.exe", size: 10, type: "application/x-msdownload" }), /solo se pueden/);
  assert.match(D.archivoValido({ name: "a.pdf", size: 6 * 1048576, type: "application/pdf" }), /5 MB/);
  assert.equal(D.archivoValido({ name: "a.pdf", size: 100, type: "application/pdf" }), "");
  assert.equal(D.tamano(2097152), "2,0 MB");
});
test("buscar sin tildes y contar", () => {
  assert.equal(D.buscar(A, "Cusis", "CONTRATO").length, 1);
  assert.equal(D.cuenta(A, "Cusis"), 2);
  assert.equal(D.partir("abcdef", 4).length, 2);
});
