"use strict";
/* sobrio.css toma sus colores de tema.css: una página que carga el primero sin el segundo queda sin fondos ni colores
   (pasó con «Ingresos en vivo» y el muro de récords en 12/2026). El muro de récords lo carga sin tema.js: siempre en negro. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const R = path.join(__dirname, "..");
test("toda página con sobrio.css carga también tema.css", () => {
    const mal = [];
    ["dashboard", "accionistas-py"].forEach((d) => fs.readdirSync(path.join(R, d)).filter((f) => f.endsWith(".html")).forEach((f) => {
        const h = fs.readFileSync(path.join(R, d, f), "utf8"), n = d + "/" + f;
        if (/href="[^"]*sobrio\.css/.test(h) && !/href="[^"]*tema\.css/.test(h)) mal.push(n);
    }));
    assert.deepStrictEqual(mal, []);
});
test("Ingresos en vivo redibuja los gráficos al cambiar de tema", () => {
    assert.match(fs.readFileSync(path.join(R, "accionistas-py/index.html"), "utf8"), /MutationObserver[\s\S]{0,200}data-theme/);
});
