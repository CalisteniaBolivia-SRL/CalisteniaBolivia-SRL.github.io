const test = require("node:test"), assert = require("node:assert");
const M = require("../dashboard/holding-mapa.js");
test("colores: Calistenia rojo, Hybrid blanco, el resto gris", () => {
    assert.equal(M.colorDe("calistenia_bo"), "#E30613"); assert.equal(M.colorDe("calistenia_py"), "#E30613");
    assert.equal(M.colorDe("hybrid"), "#FFFFFF"); assert.equal(M.colorDe("otra"), "#8A8F96"); assert.equal(M.colorDe("x"), "#8A8F96");
});
test("ubicación: coordenadas y links de Google Maps", () => {
    assert.deepEqual(M.ubicacion("-25.28, -57.63"), [-25.28, -57.63]);
    assert.deepEqual(M.ubicacion("https://www.google.com/maps/place/X/@-17.78,-63.18,17z"), [-17.78, -63.18]);
    assert.equal(M.ubicacion("https://maps.app.goo.gl/abc"), null); assert.equal(M.ubicacion("-95.5, 10.1"), null);
});
test("lugares: une ERP y manuales y descarta los sin ubicación", () => {
    const l = M.lugares([{ nombre: "A", lat: -17.7, lon: -63.1 }, { nombre: "B", lat: null, lon: null }, { nombre: "C", lat: 0, lon: 0 }], [{ id: "1", empresa: "hybrid", nombre: "H", lat: -25.2, lon: -57.5 }]);
    assert.deepEqual(l.map(x => [x.empresa, x.nombre]), [["calistenia_bo", "A"], ["hybrid", "H"]]);
});

test("empresas: se puede cambiar nombre y color y sumar una nueva", () => {
    const l = M.empresas([{ id: "hybrid", nombre: "Hybrid Gym", color: "#00ff00" }, { id: "e_1", nombre: "Nueva", color: "#123456" }, { id: "x y", nombre: "Mala", color: "#fff" }, { id: "otra", nombre: "", color: "zz" }]);
    const h = l.find(e => e.id === "hybrid"); assert.equal(h.nombre, "Hybrid Gym"); assert.equal(h.color, "#00FF00");
    assert.ok(l.find(e => e.id === "e_1" && e.color === "#123456")); assert.ok(!l.find(e => e.id === "x y"));
    assert.equal(l.find(e => e.id === "otra").color, "#8A8F96");
    M.aplicar([{ id: "e_1", nombre: "Nueva", color: "#123456" }]); assert.equal(M.colorDe("e_1"), "#123456"); M.aplicar([]); assert.equal(M.colorDe("e_1"), "#8A8F96");
});
test("lugares: un ajuste mueve, renombra u oculta una sucursal del ERP", () => {
    const erp = [{ nombre: "A", lat: -17.7, lon: -63.1 }, { nombre: "B", lat: -17.8, lon: -63.2 }];
    const l = M.lugares(erp, [{ id: "1", ref: "A", nombre: "A nueva", lat: -17.9, lon: -63.3 }, { id: "2", ref: "B", oculto: true }]);
    assert.deepEqual(l.map(x => [x.nombre, x.lat]), [["A nueva", -17.9]]);
});
