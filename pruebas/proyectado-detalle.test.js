"use strict";
/* El detalle de egresos de Proyectado son renglones de la misma tabla: sin otra tabla, encabezado ni barra adentro. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const js = fs.readFileSync(path.join(__dirname, "../dashboard/proyectado.js"), "utf8");
const trozo = (a, b) => { const i = js.indexOf(a), j = js.indexOf(b, i); assert.ok(i > 0 && j > i, a); return js.slice(i, j); };
test("Proyectado: lo que se abre no arma otra tabla", () => {
    for (const [a, b] of [["function renglonDet(", "function tablaRubros("], ["function detalleMes(", "function tag("]]) {
        const t = trozo(a, b);
        assert.doesNotMatch(t, /el\("(table|thead|th)"/);
        assert.doesNotMatch(t, /py-scroll/);
    }
    assert.doesNotMatch(js, /pe-desp|pe-sub/);
});
