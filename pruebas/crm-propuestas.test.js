/* CRM · propuestas para empresas. Empresas, personas y montos inventados. */
const test = require("node:test"), assert = require("node:assert"), fs = require("node:fs"), path = require("node:path");
const P = require("../dashboard/crm-propuestas-logica.js"), L = require("../dashboard/crm-logica.js"), N = require("../dashboard/crm-niveles.js"), HOY = "2026-12-29", pl = (n) => "Bs " + n;
const plan = (o) => Object.assign({ plan: "Plan inventado", personas: "10", precio: "150", descuento: "10", meses: "3" }, o), form = (o) => Object.assign({ empresa: "Empresa Inventada", vence: "2027-01-15", lineas: [plan()] }, o);
test("cuentas: precio por persona, descuento y total sin decimales", () => {
  const d = P.revisar(form({ lineas: [plan(), plan({ plan: "Otro", personas: 3, precio: "99,5", descuento: "", meses: 1 }), { plan: "", personas: "", precio: "" }] }), HOY, true).datos;
  assert.equal(d.lineas.length, 2); assert.equal(d.total, 1350 + 299); assert.equal(P.personas(d.lineas), 13); assert.deepStrictEqual(P.linea(d.lineas[0]), { lista: 1500, total: 1350, persona: 135 });
});
test("no deja guardar lo incompleto ni inventa un precio", () => {
  const e = (o, nueva) => P.revisar(form(o), HOY, nueva !== false).error;
  assert.match(e({ empresa: "x" }), /empresa/); assert.match(e({ correo: "a@b" }), /correo/); assert.match(e({ lineas: [{}] }), /al menos un plan/); assert.match(e({ lineas: [plan({ precio: "" })] }), /falta el precio/); assert.match(e({ lineas: [plan({ personas: "2.5" })] }), /cuántas personas/); assert.match(e({ lineas: [plan(), plan({ descuento: "100" })] }), /Plan 2: el descuento/);
  assert.match(e({ vence: "2026-12-01" }), /de hoy en adelante/); assert.equal(e({ vence: "2026-12-01" }, false), undefined); assert.match(e({ proxima: "Llamar" }), /fecha/); assert.match(e({ proxima_fecha: "2027-01-02" }), /qué hay que hacer/);
});
test("estados, vencidas, orden y cierre con explicación", () => {
  const p = (o) => Object.assign({ estado: "enviada", vence: "2027-01-10", total: 100, proxima_fecha: "" }, o);
  assert.equal(P.situacion(p({ vence: "2026-12-28" }), HOY), "vencida"); assert.equal(P.situacion(p({ vence: "2026-12-28", estado: "borrador" }), HOY), "en_curso"); assert.equal(P.situacion(p({ proxima_fecha: HOY }), HOY), "hacer"); assert.equal(P.situacion(p({ estado: "ganada" }), HOY), "cerrada");
  const o = P.ordenar([p({ k: 1, estado: "perdida" }), p({ k: 2 }), p({ k: 3, vence: "2026-12-20" }), p({ k: 4, proxima_fecha: "2026-12-28" })], HOY).map((x) => x.k); assert.deepStrictEqual(o, [4, 3, 2, 1]);
  assert.match(P.pasar(p(), "perdida", "", HOY), /por qué/); assert.match(P.pasar(p(), "ganada", " ", HOY), /factura/); assert.equal(P.pasar(p(), "ganada", "Factura 12", HOY), null); assert.match(P.pasar(p({ estado: "borrador", vence: "2026-12-01" }), "enviada", "", HOY), /vencida/);
  assert.deepStrictEqual(P.resumen([p(), p({ estado: "ganada" }), p({ estado: "perdida" })]), { vivas: 1, monto: 100, ganadas: 1, ganado: 100, perdidas: 1 });
});
test("el mensaje para la empresa no lleva nada interno; el historial dice qué cambió", () => {
  const d = P.revisar(form({ contacto: "Ana Ejemplo", proxima: "Bajar el precio", proxima_fecha: "2027-01-02" }), HOY, true).datos, m = P.mensaje(d, pl); assert.match(m, /Hola Ana, .*Empresa Inventada/); assert.match(m, /10 personas: Bs 1350, con 10 % de descuento/); assert.match(m, /15\/01\/2027/); assert.ok(!/Bajar/.test(m));
  assert.deepStrictEqual(P.cambios(d, d, pl), []); assert.match(P.cambios(d, Object.assign({}, d, { total: 9 }), pl)[0], /de Bs 1350 a Bs 9/);
});
test("la pestaña: solo Dirección, Administración y Jefe de ATC, en los dos países, y encendida exige sus reglas", () => {
  const mods = ["debito", "cobros_qr", "jefe_atc", "atc", "marketing"].map((id) => ({ id, href: () => id + ".html" })), antes = L.CONF.propuestas; L.CONF.propuestas = true;
  try { for (const pais of ["bolivia", "paraguay"]) { const ve = (permisos, l) => L.armar({ pais, permisos, modulos: mods.filter((m) => l.includes(m.id)) }).some((s) => s.tabs.some((t) => t.id === "propuestas")); assert.ok(ve(["direccion"], ["debito"])); assert.ok(ve(["jefe_atc"], ["jefe_atc"])); assert.ok(!ve(["atc"], ["atc"])); assert.ok(!ve(["marketing"], ["marketing"])); assert.ok(!ve(["administracion"], ["marketing"])); } } finally { L.CONF.propuestas = antes; }
  const r = fs.readFileSync(path.join(__dirname, "../firestore.rules"), "utf8"), s = fs.readFileSync(path.join(__dirname, "../dashboard/crm-propuestas.js"), "utf8"); for (const c of ["crm_propuesta", "py_crm_propuesta"]) assert.ok(r.includes("match /" + c + "/{id}")); assert.ok(!/\.delete\(|serp_|preparar_/.test(s));
  assert.ok(N.tiene(N.por.cobros, ["jefe_atc"]));
});
