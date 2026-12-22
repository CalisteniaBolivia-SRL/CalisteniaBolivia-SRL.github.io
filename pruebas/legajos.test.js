const test = require("node:test");
const assert = require("node:assert");
const L = require("../dashboard/legajos-logica.js");

test("estado por requisito: la garantía se cumple con boleta o pagaré", () => {
  const e = L.estadoPersona([
    { tipo: "hoja_vida", estado: "verificado" },
    { tipo: "garantia_pagare", estado: "verificado" },
    { tipo: "carnet", estado: "pendiente" },
    { tipo: "factura", estado: "rechazado" },
    { tipo: "antecedentes", estado: "verificado", vence: "2026-01-01" }
  ], "2026-12-22");
  const by = Object.fromEntries(e.requisitos.map((r) => [r.id, r.estado]));
  assert.deepStrictEqual(by, { hoja_vida: "verificado", contrato_servicio: "falta", carnet: "pendiente", factura: "rechazado", ubicacion: "falta", garantia: "verificado", antecedentes: "vencido" });
  assert.strictEqual(e.ok, 2); assert.strictEqual(e.total, 7); assert.strictEqual(e.porVerificar, 1); assert.strictEqual(e.completo, false);
});

test("legajo completo", () => {
  const d = ["hoja_vida", "contrato_servicio", "carnet", "factura", "ubicacion", "garantia_boleta", "antecedentes"].map((t) => ({ tipo: t, estado: "verificado" }));
  assert.strictEqual(L.estadoPersona(d, "2026-12-22").completo, true);
});

test("por rol: entrenadores primero, dos roles = dos grupos, país correcto", () => {
  const p = [
    { nombre: "Zoe", en_bo: true, roles_bo: ["Cajero", "Entrenador"] },
    { nombre: "Ana", en_bo: true, roles_bo: ["Entrenador"] },
    { nombre: "Luis", en_bo: true, roles_bo: [] },
    { nombre: "Gus", en_py: true, roles_py: ["Cajero"] }
  ];
  const g = L.porRol(p, "bolivia");
  assert.deepStrictEqual(g.map((x) => x.rol), ["Entrenador", "Cajero", "Sin rol"]);
  assert.deepStrictEqual(g[0].personas.map((x) => x.nombre), ["Ana", "Zoe"]);
  assert.deepStrictEqual(L.porRol(p, "paraguay").map((x) => x.rol), ["Cajero"]);
  assert.deepStrictEqual(L.buscar(g, "zoe").map((x) => x.rol), ["Entrenador", "Cajero"]);
});

test("enlace de mapa: coordenadas o enlace de Google Maps, nada más", () => {
  assert.strictEqual(L.enlaceMapa("-17.78, -63.18"), "https://www.google.com/maps?q=-17.78,-63.18");
  assert.strictEqual(L.enlaceMapa("https://maps.app.goo.gl/abc123"), "https://maps.app.goo.gl/abc123");
  assert.strictEqual(L.enlaceMapa("javascript:alert(1)"), "");
  assert.strictEqual(L.enlaceMapa("https://malo.com/x"), "");
});
