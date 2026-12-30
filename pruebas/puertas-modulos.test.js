/* Todo módulo que el portal muestra tiene que abrir: la puerta de su página acepta los permisos con los que se le da a un rol.
   Caso real que lo originó: «Supervisores» volvía al portal a un rol con Memos o Reclutamiento (RRHH). Datos inventados. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), vm = require("vm"), path = require("path");
const D = path.join(__dirname, "../dashboard/"), leer = (f) => fs.readFileSync(D + f, "utf8");
const w = { location: { search: "", pathname: "/dashboard/index.html" }, localStorage: { getItem: () => null, setItem() {} }, URLSearchParams, console, document: { addEventListener() {} } }; w.window = w;
vm.runInNewContext(leer("modulos.js"), w); const M = w.CM_MODULOS;
const src = leer("roles.html"), i = src.indexOf("var POTENCIA"), tablerosDe = vm.runInNewContext("(function(){var ELEGIBLES=L.filter(function(m){return !m.todos||m.elegible});" + src.slice(i, src.indexOf("function grupos()", i)) + "return tablerosDe})()", { L: M.lista });

/* Corre la puerta de la página con esos permisos y devuelve a dónde manda ("" = abre). */
function puerta(archivo, perms, pais) {
  const code = [...leer(archivo).matchAll(/<script>([\s\S]*?)<\/script>/g)].map((x) => x[1]).find((x) => /cb_centro_mando/.test(x) && /location\.replace/.test(x));
  if (!code) return "";
  let dest = ""; const s = { vence: Date.now() + 9e6, nombre: "Ana Ejemplo", tableros: pais === "bolivia" ? perms : [], tableros_py: pais === "bolivia" ? [] : perms };
  const g = { CM_PAIS: pais, Date, JSON, Array, String, RegExp, URLSearchParams, localStorage: { getItem: (k) => (k === "cb_centro_mando" ? JSON.stringify(s) : null), setItem() {} }, location: { search: pais === "paraguay" ? "?pais=paraguay" : "", hash: "", pathname: "/dashboard/" + archivo, replace(u) { dest = dest || u; } }, document: { addEventListener() {}, documentElement: { classList: { add() {} } } } };
  g.window = g; g.top = g; g.self = g; try { vm.runInNewContext(code, g); } catch (e) { /* lo que sigue a la puerta necesita la página completa */ }
  return dest;
}
const archivo = (m, p) => String(m.href(p)).split(/[?#]/)[0];

test("un rol con Memos, Reclutamiento, Redes y Supervisores recibe el permiso de supervisión y la página abre, en los dos países", () => {
  const t = tablerosDe(["redes", "creativo", "embajadores", "entrenando", "records", "automatizaciones", "supervision", "plan_clases", "mantenimiento", "equipo", "memos", "reclutamiento", "carrera"]);
  assert.ok(t.includes("supervision"), t.join());
  for (const p of ["bolivia", "paraguay"]) assert.strictEqual(puerta("zona.html", [...t], p), "");
});
test("solo RRHH va a la calificación de entrenadores en vez de volver al portal; sin permisos sí vuelve", () => {
  assert.strictEqual(puerta("zona.html", ["rrhh"], "bolivia"), "calificaciones.html"); assert.strictEqual(puerta("zona.html", ["rrhh"], "paraguay"), "calificaciones.html?pais=paraguay");
  assert.strictEqual(puerta("calificaciones.html", ["rrhh"], "paraguay"), ""); assert.strictEqual(puerta("zona.html", ["atc"], "bolivia"), "./?sin=supervision");
});
test("Bolivia: ningún módulo elegido en Roles rebota, con cualquiera de los permisos que lo habilitan", () => {
  const mal = [];
  M.lista.forEach((m) => { const f = archivo(m, "bolivia"); if (!m.permisos || !/^[\w-]+\.html$/.test(f)) return;
    [tablerosDe([m.id]), ...m.permisos.map((p) => [p])].forEach((t) => { const d = puerta(f, [...t], "bolivia"); if (/sin=|^\.\/$/.test(d)) mal.push(m.id + " con " + t + " → " + d); }); });
  assert.deepStrictEqual(mal, []);
});

test("Dirección General ve todo aunque su rol tenga una lista elegida; y cada módulo guardado dice dónde está", () => {
  const a = leer("acceso.js"), f = a.slice(a.indexOf("function modulosDe(pais)"), a.indexOf("/* Mientras no se sabe qué eligió"));
  const de = (dueno) => vm.runInNewContext("(function(){" + f + ";return modulosDe('bolivia')})()", { window: { HOLD: { esDueno: () => dueno } }, HOLD: { esDueno: () => dueno }, sesionActual: { key_usuario: "u1", base_bo: true }, porRol: () => ({ modulos: { bolivia: ["direccion"] } }) });
  assert.strictEqual(de(true), null); assert.deepStrictEqual([...de(false)], ["direccion"]);
  assert.match(leer("crm.js"), /HOLD\.esDueno\(U\.key_usuario\)\) mods = null/); assert.match(leer("crm.html"), /holding-logica\.js/);
  assert.strictEqual(M.adentroDe("redes").id, "crm"); assert.strictEqual(M.adentroDe("sedes").id, "ejecutiva"); assert.strictEqual(M.adentroDe("crm"), null);
});

test("CRM en Paraguay: Marketing y las pantallas del muro abren con permisos solo de Paraguay, con Dirección de Bolivia, y no sin permiso", () => {
  [["marketing.html", "marketing"], ["muro.html", "muro"]].forEach(([f, perm]) => {
    assert.strictEqual(puerta(f, [perm], "paraguay"), "", f); assert.strictEqual(puerta(f, [perm], "bolivia"), "", f);
    ["bolivia", "paraguay"].forEach((p) => assert.strictEqual(puerta(f, ["atc"], p), "./?sin=" + perm, f));
    assert.match(leer(f), /indexOf\("direccion"\) >= 0 \? \["direccion", TABLERO\]/);
  });
});
