/* CRM, fase 5: niveles Lectura, Operar y Total. Datos inventados. */
const test = require("node:test"), assert = require("node:assert"), fs = require("node:fs"), path = require("node:path"), Module = require("node:module");
const R = path.join(__dirname, ".."), N = require("../functions/crm-niveles.js"), leer = (f) => fs.readFileSync(path.join(R, f), "utf8");

test("el archivo de niveles es el mismo en el servidor y en la pantalla, y sus módulos existen", () => {
  assert.strictEqual(leer("functions/crm-niveles.js"), leer("dashboard/crm-niveles.js"));
  const m = leer("dashboard/modulos.js"); N.SECCIONES.forEach((s) => s.mods.forEach((x) => assert.ok(m.includes('"' + x + '"'), x)));
  assert.strictEqual(new Set(N.SECCIONES.map((s) => s.k)).size, N.SECCIONES.length);
});
test("sin elegir es Total; con varios roles vale el más alto y el que no da la sección no opina", () => {
  assert.deepStrictEqual(N.deRoles([{ modulos: ["atc"] }]), {});
  assert.deepStrictEqual(N.deRoles([{ modulos: ["atc"], niveles: { atencion: "lectura", cobros: "lectura" } }]), { at: 1 });
  assert.deepStrictEqual(N.deRoles([{ modulos: ["atc"], niveles: { atencion: "lectura" } }, { modulos: ["jefe_atc"], niveles: { atencion: "operar" } }]), { at: 2 });
  assert.deepStrictEqual(N.deRoles([{ modulos: ["atc"], niveles: { atencion: "lectura" } }, { modulos: ["memos"] }]), { at: 1 });
  assert.deepStrictEqual(N.deRoles([{ modulos: ["atc"], niveles: { atencion: "lectura" } }, { modulos: ["jefe_atc"] }]), {});
});
test("nivel de una sesión: por país; lo raro o lo viejo es Total", () => {
  const t = { niv: { ve: 1 }, niv_py: { ve: 2 } };
  assert.strictEqual(N.de(t, "bolivia", "ventas"), 1); assert.strictEqual(N.de(t, "paraguay", "ventas"), 2); assert.strictEqual(N.de(t, "bolivia", "atencion"), 3);
  assert.strictEqual(N.de({}, "paraguay", "ventas"), 3); assert.strictEqual(N.de({ niv: { ve: 9 } }, "bolivia", "ventas"), 3);
});
test("lo que se guarda: solo secciones que el rol ve y que no son Total", () => {
  assert.deepStrictEqual(N.limpiar({ atencion: "lectura", cobros: "operar", ventas: "total", x: "lectura" }, ["atc"]), { atencion: "lectura" });
});

let D = {};
const admin = { initializeApp() {}, apps: [], firestore: Object.assign(() => ({ collection: (c) => ({ doc: (k) => ({ get: async () => ({ exists: D[c + "/" + k] !== undefined, data: () => D[c + "/" + k] }) }) }) }), { FieldValue: {} }), auth: () => ({ createCustomToken: async (u, c) => c }) };
const nada = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : nada), apply: () => nada, construct: () => nada }), orig = Module._load;
Module._load = function (id, ...r) { if (id === "firebase-admin") return admin; if (id === "./crm-niveles") return N; if (/^firebase-functions|^ws$/.test(id) || (id[0] === "." && r[0] && /functions[\\/]index\.js$/.test(r[0].filename))) return nada; return orig.call(this, id, ...r); };
delete require.cache[require.resolve("../functions/index.js")];
const { sesionDe } = require("../functions/index.js")._internos; Module._load = orig;
const DUENO = "8f44fa04-0d56-453d-98a9-7af3fc13862d", u = (mas) => Object.assign({ nombre: "Ana Ejemplo", usuario: "ana", erp_bo: ["direccion"], erp_py: ["direccion"], roles_bo: ["r1"], roles_py: ["r2"] }, mas);

test("la sesión lleva los niveles de cada país por separado", async () => {
  D = { "cm_usuario/a": u(), "cm_rol_cfg/r1": { modulos: ["atc"], tableros: ["atc"], niveles: { atencion: "lectura" } }, "cm_rol_cfg/r2": { modulos: ["atc"], tableros: ["atc"], niveles: { ventas: "operar" } } };
  const s = await sesionDe("a", 1);
  assert.deepStrictEqual(s.token.niv, { at: 1 }); assert.deepStrictEqual(s.token.niv_py, { ve: 2 }); assert.deepStrictEqual(s.niveles, { bolivia: { at: 1 }, paraguay: { ve: 2 } });
});
test("el dueño, Dirección y los roles sin elegir siguen con Total", async () => {
  const cfg = { modulos: ["atc"], tableros: ["atc"], niveles: { atencion: "lectura" } };
  D = { ["cm_usuario/" + DUENO]: u(), "cm_usuario/d": u(), "cm_usuario/s": u({ roles_bo: ["zz"], roles_py: [] }), "cm_rol_cfg/r1": Object.assign({}, cfg, { tableros: ["direccion"] }), "cm_rol_cfg/r2": cfg };
  for (const k of [DUENO, "d", "s"]) { const s = await sesionDe(k, 1); assert.ok(!("niv" in s.token) && !("niv_py" in s.token), k); assert.deepStrictEqual(s.niveles, { bolivia: {}, paraguay: {} }); }
});
test("la sesión más cargada entra en el límite de 1000 letras de Firebase", async () => {
  const todos = [...new Set(N.SECCIONES.flatMap((s) => s.mods))], niveles = {}; N.SECCIONES.forEach((s) => { niveles[s.id] = "operar"; });
  const perm = ["administracion", "marketing", "jefe_atc", "atc", "rrhh", "supervision", "contabilidad", "sistemas", "legal", "mantenimiento", "referidos", "franquicias"], c = { modulos: todos, tableros: perm, niveles };
  D = { "cm_usuario/a": u({ nombre: "Persona De Nombre Bastante Largo Inventado", usuario: "persona.larga@ejemplo.test" }), "cm_rol_cfg/r1": c, "cm_rol_cfg/r2": c };
  const s = await sesionDe("a", Date.now()); assert.strictEqual(Object.keys(s.token.niv).length, N.SECCIONES.length); assert.ok(JSON.stringify(s.token).length < 1000, String(JSON.stringify(s.token).length));
});
test("reglas: las colecciones del CRM piden nivel en los dos países", () => {
  const r = leer("firestore.rules");
  for (const c of ["com_gestion", "com_asignacion", "com_cola", "com_campana", "com_guion", "com_tarea", "com_fid_config", "crm_reclamo", "ref_config", "ref_publico", "ads_lead", "ads_config", "adm_tarea", "auto_renov", "auto_tarea", "cobro_qr", "rh_sugerencia"])
    for (const [p, re] of [["", /\b(opera|total)\('/], ["py_", /\b(opera|total)PY\('/]]) { const i = r.indexOf("match /" + p + c + "/{"); assert.ok(i > 0, p + c); assert.match(r.slice(i, i + 2600).split("\n    match ")[0], re, p + c); }
});
test("publicar funciones: las que nunca se publicaron se sacan de la copia, y nada más", () => {
  const { sinNuevas } = require("../.github/scripts/preparar-funciones.js"), src = leer("functions/index.js"), n = ["virales", "viralesHora", "crmCorreo", "crmCorreoVuelta"], r = sinNuevas(src, n);
  assert.ok(!/require\("\.\/(virales|crm-correo)"\)/.test(r)); assert.strictEqual(src.split("\n").length - r.split("\n").length, n.length); assert.match(r, /exports\.erpLogin/); assert.strictEqual(sinNuevas(src, []), src);
});
