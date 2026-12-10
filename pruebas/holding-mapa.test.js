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
