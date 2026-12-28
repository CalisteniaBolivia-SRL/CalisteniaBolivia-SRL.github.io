/* Muro video wall en teles sin ingreso: solo el aparato autorizado por Dirección recibe sesión y datos, y solo de lectura. */
const test = require("node:test"); const assert = require("node:assert");
let M; try { M = require("../functions/muro-tv.js")._internos; } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
const sinDeps = { skip: !M && "faltan las dependencias de functions/ (npm ci)" };
const S = "s".repeat(48), OTRO = "x".repeat(48);
const docs = (llave, vw) => ({ leer: async (p, c) => (c === "B8QH" ? { nombre: "Tele sala", videowall: vw !== false, llave } : null), token: async (uid, cl) => "TOKEN:" + uid + ":" + JSON.stringify(cl.tableros) + JSON.stringify(cl.tableros_py), llamar: async (t, a) => ({ tool: t, args: a }) });

test("la huella es estable, de 40 caracteres y no revela el secreto", sinDeps, () => {
  const h = M.huella(S); assert.equal(h.length, 40); assert.equal(h[0], "k"); assert.equal(M.huella(S), h); assert.notEqual(M.huella(OTRO), h); assert.ok(!h.includes(S.slice(0, 8)));
});
test("sin autorización de Dirección la tele no recibe nada", sinDeps, async () => {
  await assert.rejects(M.atender({ accion: "entrar", pais: "bolivia", codigo: "B8QH", secreto: S }, docs("")), /sin_autorizar/);
  await assert.rejects(M.atender({ accion: "entrar", pais: "bolivia", codigo: "B8QH", secreto: OTRO }, docs(M.huella(S))), /sin_autorizar/, "otro aparato con el mismo código");
  await assert.rejects(M.atender({ accion: "entrar", pais: "bolivia", codigo: "ZZZZ", secreto: S }, docs(M.huella(S))), /no_enlazada/);
  await assert.rejects(M.atender({ accion: "entrar", pais: "bolivia", codigo: "B8QH", secreto: S }, docs(M.huella(S), false)), /no_enlazada/, "pantalla común, no video wall");
  await assert.rejects(M.atender({ accion: "entrar", pais: "bolivia", codigo: "B8QH", secreto: "corto" }, docs(M.huella(S))), /datos_invalidos/);
});
test("autorizada: sesión solo-muro del país que corresponde", sinDeps, async () => {
  const bo = await M.atender({ accion: "entrar", pais: "bolivia", codigo: "b8qh", secreto: S }, docs(M.huella(S)));
  assert.equal(bo.uid, "tv_bolivia_B8QH"); assert.equal(bo.token, 'TOKEN:tv_bolivia_B8QH:["muro"][]'); assert.ok(bo.vence > Date.now());
  const py = await M.atender({ accion: "entrar", pais: "paraguay", codigo: "B8QH", secreto: S }, docs(M.huella(S)));
  assert.equal(py.token, 'TOKEN:tv_paraguay_B8QH:[]["muro"]', "una tele de Paraguay no ve el muro de Bolivia");
});
test("datos: solo consultas de lectura del muro, nunca acciones", sinDeps, async () => {
  const d = docs(M.huella(S));
  const r = await M.atender({ accion: "llamar", pais: "bolivia", codigo: "B8QH", secreto: S, tool: "reporte_ventas", args: { desde: "2026-12-01" } }, d);
  assert.deepEqual(r.dato, { tool: "reporte_ventas", args: { desde: "2026-12-01" } });
  for (const t of ["preparar_venta", "confirmar_operacion", "preparar_abrir_puerta", "buscar_cliente", "ver_cliente", ""])
    await assert.rejects(M.atender({ accion: "llamar", pais: "bolivia", codigo: "B8QH", secreto: S, tool: t }, d), /herramienta_no_permitida/, t);
  assert.ok(!M.LECTURAS.some((t) => /^(preparar|confirmar)/.test(t)));
  await assert.rejects(M.atender({ accion: "llamar", pais: "paraguay", codigo: "B8QH", secreto: S, tool: "reporte_ventas" }, d), /sin_datos_directos/);
});

/* ---------- pantallas comunes: sesión propia para lo de su sucursal ---------- */
const comun = (llaves, extra) => { const guardado = []; return { guardado, leer: async (p, c) => (c === "K7P4" ? Object.assign({ nombre: "Recepción", acceso_sucursal: "suc-a" }, extra) : null), permiso: async () => (llaves ? { llaves } : null), anotar: async (c, pide) => { guardado.push([c, pide]); }, token: async (uid, cl) => ({ uid, cl }) }; };
const pedir = (d, o) => M.atender(Object.assign({ accion: "pantalla", pais: "bolivia", codigo: "k7p4", secreto: S }, o), d);
test("pantalla sin permiso: no recibe sesión y queda anotada con su control", sinDeps, async () => {
  const d = comun(null);
  await assert.rejects(pedir(d), (e) => e.codigo === "sin_autorizar" && e.estado === 403 && e.extra.control === M.control(S));
  assert.equal(d.guardado[0][0], "K7P4"); assert.equal(d.guardado[0][1][0].huella, M.huella(S)); assert.equal(d.guardado[0][1][0].control, M.control(S));
  assert.ok(!JSON.stringify(d.guardado).includes(S), "el secreto no se guarda");
  await assert.rejects(pedir(comun([M.huella(OTRO)])), /sin_autorizar/, "otro aparato con el mismo código");
});
test("pantalla con permiso: sesión que no abre el centro de mando", sinDeps, async () => {
  const d = comun([M.huella(OTRO), M.huella(S)]), r = await pedir(d);
  assert.equal(r.uid, "pantalla_K7P4"); assert.deepEqual(Object.keys(r.token.cl).sort(), ["llave", "pantalla", "vence"]); assert.equal(r.token.cl.pantalla, "K7P4"); assert.equal(d.guardado.length, 0);
});
test("pantalla: video wall, sin enlazar, otro país o datos mal armados no reciben nada", sinDeps, async () => {
  await assert.rejects(pedir(comun([M.huella(S)], { videowall: true })), /no_enlazada/); await assert.rejects(pedir(comun([M.huella(S)]), { codigo: "ZZZZ" }), /no_enlazada/);
  for (const pais of ["paraguay", "hybrid", undefined]) await assert.rejects(pedir(comun([M.huella(S)]), { pais }), /sin_datos_de_sucursal/);
  await assert.rejects(pedir(comun([M.huella(S)]), { secreto: "corto" }), /datos_invalidos/);
});
test("pedidos de permiso: no se guarda en cada consulta y la lista no crece", sinDeps, () => {
  const t = 1e12; let l = M.anotarPedido(null, "a", "AAAA", t);
  assert.equal(M.anotarPedido(l, "a", "AAAA", t + 30000), null); assert.equal(M.anotarPedido(l, "a", "AAAA", t + 200000)[0].ms, t + 200000);
  for (let i = 0; i < 20; i++) l = M.anotarPedido(l, "h" + i, "BBBB", t + i); assert.equal(l.length, 6);
  assert.match(M.control(S), /^[A-Z2-9]{4}$/); assert.notEqual(M.control(S), M.control(OTRO));
});
