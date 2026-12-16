const test = require("node:test"); const assert = require("node:assert");
const V = require("../extreme/xn-voz.js");

test("producto dictado con palabras clave, en cualquier orden", () => {
  assert.deepStrictEqual(V.leerProducto("proteína de 2 libras, marca Muscle Farm, sabor chocolate, nombre My Way"),
    { categoria: "Proteína", presentacion: "2 lb", marca: "Muscle Farm", sabor: "Chocolate", nombre: "My Way", precio: null });
  const b = V.leerProducto("marca optimum nutrition nombre gold standard whey de cinco libras sabor vainilla precio 650");
  assert.strictEqual(b.marca, "Optimum Nutrition");
  assert.strictEqual(b.nombre, "Gold Standard Whey");
  assert.strictEqual(b.presentacion, "5 lb");
  assert.strictEqual(b.sabor, "Vainilla");
  assert.strictEqual(b.precio, 650);
});

test("sin la palabra «nombre», lo que sobra es el nombre", () => {
  const p = V.leerProducto("Serious Mass de 12 libras marca Optimum sabor chocolate");
  assert.strictEqual(p.nombre, "Serious Mass");
  assert.strictEqual(p.presentacion, "12 lb");
  assert.strictEqual(p.marca, "Optimum");
  const v = V.leerProducto("vitaminas 120 tabletas marca Universal nombre Animal Pak");
  assert.strictEqual(v.categoria, "Vitaminas");
  assert.strictEqual(v.presentacion, "120 tabs");
  assert.strictEqual(v.nombre, "Animal Pak");
  const g = V.leerProducto("ganador de masa de 6 libras y media marca Dymatize sabor cookies");
  assert.strictEqual(g.categoria, "Ganador de masa");
  assert.strictEqual(g.presentacion, "6,5 lb");
  assert.strictEqual(g.sabor, "Cookies");
});

test("varios productos en un solo dictado", () => {
  const t = "proteína 2 libras marca Muscle Farm sabor chocolate nombre My Way siguiente creatina 300 gramos marca Nutrex sabor natural";
  const partes = V.separarProductos(t);
  assert.strictEqual(partes.length, 2);
  assert.strictEqual(V.leerProducto(partes[1]).presentacion, "300 g");
  assert.strictEqual(V.leerProducto(partes[1]).categoria, "Creatina");
  assert.strictEqual(V.separarProductos("uno; dos productos\ntres cosas").length, 3);
});

test("fechas de vencimiento como vienen en los envases o dichas", () => {
  assert.strictEqual(V.fechaVence("03/2027"), "2027-03-31");
  assert.strictEqual(V.fechaVence("2/28"), "2028-02-29");
  assert.strictEqual(V.fechaVence("15/03/2027"), "2027-03-15");
  assert.strictEqual(V.fechaVence("2027-06"), "2027-06-30");
  assert.strictEqual(V.fechaVence("vence marzo del 2027"), "2027-03-31");
  assert.strictEqual(V.fechaVence("marzo 27"), "2027-03-31");
  assert.strictEqual(V.fechaVence("10 de abril de 2027"), "2027-04-10");
  assert.strictEqual(V.fechaVence("mañana"), "");
});

test("cantidades dictadas, con vencimiento y costo", () => {
  assert.deepStrictEqual(V.leerCantidades("tengo 2 de My Way chocolate, 5 de Gold Standard vainilla"),
    [{ cantidad: 2, texto: "my way chocolate" }, { cantidad: 5, texto: "gold standard vainilla" }]);
  assert.deepStrictEqual(V.leerCantidades("tres de serious mass de 12 libras chocolate y dos de creatina"),
    [{ cantidad: 3, texto: "serious mass de 12 libras chocolate" }, { cantidad: 2, texto: "creatina" }]);
  assert.deepStrictEqual(V.leerCantidades("10 de my way chocolate vence marzo 2027 a 250, 4 de animal pak vence 06/2027"),
    [{ cantidad: 10, texto: "my way chocolate", vence: "2027-03-31", costo: 250 }, { cantidad: 4, texto: "animal pak", vence: "2027-06-30" }]);
  assert.deepStrictEqual(V.leerCantidades("veinte de iso 100"), [{ cantidad: 20, texto: "iso 100" }]);
});

test("busca el producto dicho aunque la voz lo escriba mal", () => {
  const P = [
    { id: "a", marca: "Muscle Farm", nombre: "My Way", presentacion: "2 lb", sabor: "Chocolate" },
    { id: "b", marca: "Muscle Farm", nombre: "My Way", presentacion: "2 lb", sabor: "Vainilla" },
    { id: "c", marca: "Optimum", nombre: "Gold Standard Whey", presentacion: "5 lb", sabor: "Chocolate" },
    { id: "d", marca: "Universal", nombre: "Animal Pak", presentacion: "44 sobres", sabor: "" }
  ];
  assert.strictEqual(V.elegido(V.buscarProducto("my way chocolate", P)).id, "a");
  assert.strictEqual(V.elegido(V.buscarProducto("mai way vainilla", P)).id, "b");
  assert.strictEqual(V.elegido(V.buscarProducto("gold standar", P)).id, "c");
  assert.strictEqual(V.elegido(V.buscarProducto("animal pack", P)).id, "d");
  assert.strictEqual(V.elegido(V.buscarProducto("my way", P)), null);   // dos sabores: hay que elegir
});
