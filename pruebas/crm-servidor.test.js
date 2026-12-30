/* CRM, fase 2: búsqueda, ficha, duplicados y embudo en el servidor. Base de datos de mentira y datos inventados. */
const test = require("node:test"), assert = require("node:assert");
const L = require("../functions/crm-logica.js");
process.env.GCLOUD_PROJECT = process.env.GCLOUD_PROJECT || "prueba";
let S = null; try { S = require("../functions/crm.js")._internos; } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
const si = { skip: S ? false : "faltan los paquetes de functions/" };
const AHORA = Date.parse("2026-12-29T15:00:00Z");

function base(datos) {
  const D = new Map(Object.entries(datos || {})), copia = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  const doc = (c, id) => ({ id, _k: c + "/" + id, get: async () => snap(c, id), set: async (v, o) => { D.set(c + "/" + id, copia(o && o.merge ? Object.assign({}, D.get(c + "/" + id), v) : v)); }, update: async (v) => { assert.ok(D.has(c + "/" + id)); D.set(c + "/" + id, copia(Object.assign({}, D.get(c + "/" + id), v))); }, delete: async () => { D.delete(c + "/" + id); } });
  const snap = (c, id) => ({ id, exists: D.has(c + "/" + id), data: () => copia(D.get(c + "/" + id)) });
  const q = (c, f, o, n) => ({ where: (k, op, v) => q(c, f.concat([[k, op, v]]), o, n), orderBy: (k, d) => q(c, f, [k, d], n), limit: (x) => q(c, f, o, x), doc: (id) => doc(c, id),
    get: async () => { let l = [...D.keys()].filter((k) => k.split("/")[0] === c).map((k) => snap(c, k.slice(c.length + 1))).filter((d) => f.every(([k, op, v]) => { const x = d.data()[k]; return x === undefined ? false : op === "==" ? x === v : op === "in" ? v.includes(x) : x >= v; })); if (o) l.sort((a, b) => String(b.data()[o[0]]).localeCompare(String(a.data()[o[0]]))); if (n) l = l.slice(0, n); return { docs: l }; } });
  return { D, collection: (c) => q(c, [], null, 0), runTransaction: async (fn) => { const p = []; const r = await fn({ get: (d) => d.get(), set: (d, v) => p.push(() => d.set(v)), update: (d, v) => p.push(() => d.update(v)) }); for (const x of p) await x(); return r; } };
}
const cli = (n, nombre, ci, telefono, correo) => ({ key: "erp-" + n, key_calistenia: "cliente-" + n, nombres: nombre, ci, telefono, correo, fecha_on: "2025-01-0" + n + "T10:00:00", estado: 1 });
const CLIENTES = [cli(1, "Ana Prueba Rojas", "1000001", "+591 70000001", "ana@ejemplo.test"), cli(2, "Beto Ejemplo", "1000002", "70000002", ""), cli(3, "Carla Inventada", "1000003", "59170000003", ""), cli(4, "Ana Prueba", "1000004", "70000001", "")];
const tk = (uid, tableros, py) => ({ cm: 1, uid, nombre: "Persona " + uid, vence: AHORA + 1e9, tableros, tableros_py: py || [] });
const DIR = tk("dir", ["direccion"]), JEFA = tk("jefa", ["jefe_atc"], ["jefe_atc"]), ATC = tk("atc1", ["atc"], ["atc"]), ATC2 = tk("atc2", ["atc"], ["atc"]), MKT = tk("mkt", ["marketing"], ["marketing"]);
function mundo(pais, extra) {
  const p = pais === "paraguay" ? "py_" : "", hist = {}, db = base(Object.assign({
    [p + "com_ejecutiva/atc1"]: { nombre: "Persona atc1", estado: 1 }, [p + "com_ejecutiva/atc2"]: { nombre: "Persona atc2", estado: 1 },
    [p + "com_asignacion/cliente-2"]: { key_ejecutiva: "atc1", estado: 1, cliente: "Beto Ejemplo", sucursal: "Centro" }, [p + "com_asignacion/cliente-3"]: { key_ejecutiva: "atc1", estado: 0 },
    [p + "ref_inscripcion/web"]: { codigo: "AMIGO1", ci: "1000002", telefono: "70000002", nombre: "Beto Ejemplo", fecha_on: "2026-12-20T10:00:00.000Z", estado: "nueva" },
    [p + "ref_inscripcion/ig"]: { codigo: "IG", ci: "", telefono: "70000009", nombre: "Dora Consulta", fecha_on: "2026-12-28T10:00:00.000Z", estado: "nueva", origen: "manychat", mensaje: "¿Precio?" },
    [p + "ref_inscripcion/ajeno"]: { codigo: "WA", telefono: "70000008", nombre: "Elio Ajeno", fecha_on: "2026-12-27T10:00:00.000Z", estado: "nueva", seguimiento: "tomado", tomado_por: "atc2", tomado_nombre: "Persona atc2" },
    [p + "ads_lead/L1"]: { nombre: "Ana P.", telefono: "+59170000001", fecha: "2026-12-25T10:00:00.000Z", campana: "Verano", estado_crm: "contactado" } }, extra));
  const m = S.crear({ db, ahora: () => AHORA, clientes: async () => CLIENTES.map((c) => (pais === "paraguay" ? Object.assign({}, c, { key: c.key_calistenia, key_calistenia: null, telefono: c.telefono.replace(/^\+?591 ?/, "") }) : c)),
    calistenia: async (n, a) => (n === "historial_paquetes_cliente" ? { filas: hist[a.key_usuario] || [] } : n === "ver_cliente" ? { asistencia: { ultima_asistencia: "2026-12-28T07:00:00", asistencias_30_dias: 9 } } : { encontrados: 0, clientes: [] }) });
  return { db, m, hist, pre: p, pedir: (t, accion, d) => m.atender(Object.assign({ pais, accion }, d), t) };
}
const falla = (p, re, st) => assert.rejects(p, (e) => { assert.match(e.message, re); if (st) assert.equal(e.status, st); return true; });

test("teléfonos: el mismo número escrito distinto es el mismo; los de relleno no unen", () => {
  for (const t of ["70000001", "+591 70000001", "59170000001", "0059170000001"]) assert.equal(L.telClave(t, "bolivia"), "70000001", t);
  for (const t of ["0981000001", "595981000001", "+595 981 000001", "981000001"]) assert.equal(L.telClave(t, "paraguay"), "981000001", t);
  for (const t of ["", "0", "123", "00000000", "77777777"]) assert.equal(L.telClave(t, "bolivia"), "", t);
  const M = L.mapear(Array.from({ length: 6 }, (x, i) => ["k" + i, "Cliente " + i, "", "70000005", "", ""]), "bolivia"); assert.equal(L.unir(M, { telefono: "70000005" }).cliente, null); assert.equal(L.duplicados(M, {}).length, 0);
});
test("buscar: nombre en cualquier orden y sin tildes, CI, teléfono y correo, de a páginas", () => {
  const M = L.mapear(CLIENTES.map(L.filaIndice), "bolivia"), n = (q) => L.buscar(M, q).filas.map((c) => c.id);
  assert.deepStrictEqual(n("rojas ána"), ["cliente-1"]); assert.deepStrictEqual(n("1000003"), ["cliente-3"]); assert.deepStrictEqual(n("591 70000002"), ["cliente-2"]); assert.deepStrictEqual(n("ana@ejemplo.test"), ["cliente-1"]); assert.deepStrictEqual(n("an"), []);
  const G = L.mapear(Array.from({ length: 45 }, (x, i) => ["k" + i, "Persona " + (100 + i), "", "", "", ""]), "bolivia"); assert.equal(L.buscar(G, "persona", null, 0).filas.length, 20); assert.equal(L.buscar(G, "persona", null, 2).filas.length, 5);
});
test("unir: clave, después CI, teléfono y correo; con dos posibles no elige", () => {
  const M = L.mapear(CLIENTES.map(L.filaIndice), "bolivia");
  assert.equal(L.unir(M, { cliente_id: "cliente-3", ci: "1000001" }).por, "clave"); assert.equal(L.unir(M, { ci: "1000001", telefono: "70000002" }).cliente.id, "cliente-1");
  const d = L.unir(M, { telefono: "70000001" }); assert.equal(d.cliente, null); assert.equal(d.candidatos.length, 2);
});
test("etapas: «ganado» no existe sin una venta, y lo movido después en el módulo de origen manda", () => {
  const p = L.deReferido("a", { codigo: "WA", nombre: "X", fecha_on: "2026-12-01", seguimiento: "vendido", fecha_seguimiento: "2026-12-10" });
  const a = L.mezclar(p, null); assert.equal(a.etapa, "contacto"); assert.equal(a.dice_vendido, true); assert.equal(L.mezclar(p, { etapa: "ganado", fecha: "2026-12-11" }).etapa, "contacto");
  assert.equal(L.mezclar(p, { etapa: "ganado", fecha: "2026-12-11", venta: { fecha: "2026-12-11" } }).etapa, "ganado");
  assert.equal(L.mezclar(L.deReferido("a", { seguimiento: "no_interesado", fecha_seguimiento: "2026-12-15" }), { etapa: "recontacto", fecha: "2026-12-10" }).etapa, "perdido");
  assert.equal(L.ventaDesde([{ fecha: "2026-11-01" }, { fecha: "2026-12-05", anulada: true }], "2026-12-01"), null);
});
test("permisos: cada rol y cada país por separado", si, () => {
  const a = (t, p) => S.accesoDe(t, p, AHORA); assert.equal(a(tk("x", ["atc"]), "paraguay"), null); assert.equal(a(tk("x", ["rrhh"]), "bolivia"), null); assert.equal(a(Object.assign({}, DIR, { vence: 1 }), "bolivia"), null);
  assert.ok(a(DIR, "paraguay").amplio); assert.equal(a(ATC, "bolivia").amplio, false); assert.equal(a(MKT, "bolivia").contactos, false);
});
for (const pais of ["bolivia", "paraguay"]) {
  test(pais + ": cada ATC encuentra y abre solo sus clientes", si, async () => {
    const w = mundo(pais); assert.deepStrictEqual((await w.pedir(ATC, "buscar", { q: "" })).filas.map((c) => c.id), ["cliente-2"]); assert.equal((await w.pedir(ATC, "buscar", { q: "ana" })).total, 0); assert.equal((await w.pedir(DIR, "buscar", { q: "ana" })).total, 2);
    assert.equal((await w.pedir(ATC, "ficha", { id: "cliente-2" })).responsable, "Persona atc1");
    for (const id of ["cliente-1", "cliente-3"]) await falla(w.pedir(ATC, "ficha", { id }), /no está en tu lista/, 403);
    await falla(w.pedir(ATC, "consentir", { id: "cliente-1", whatsapp: "si" }), /no está en tu lista/, 403); await falla(w.pedir(MKT, "buscar", { q: "ana" }), /no ve la ficha/, 403); await falla(w.pedir(ATC, "duplicados"), /Jefe de ATC/, 403);
    await falla(w.pedir(ATC, "permitido", { id: "cliente-2" }), /desconocida/);
  });
  test(pais + ": la ficha junta todo lo del cliente", si, async () => {
    const x = pais === "paraguay" ? { "py_ventas/2026-12": { ventas: { v1: { f: "2026-12-22", cl: "cliente-2", p: { "Plan mensual": 200000 }, dm: 30, t: 200000 } } } } : {}, pre = pais === "paraguay" ? "py_" : "";
    x[pre + "com_gestion/g1"] = { key_cliente: "cliente-2", key_ejecutiva: "atc1", canal: "whatsapp", resultado: "agendado", proximo_seguimiento: "2026-12-30", estado: 1, fecha_on: "2026-12-28T10:00:00Z" }; x[pre + "com_gestion/g2"] = { key_cliente: "cliente-2", resultado: "otro", estado: 0, fecha_on: "2026-12-28" };
    x["rs_conversacion/c1"] = { pais, telefono: (pais === "bolivia" ? "591" : "595") + "70000002", ultimo_texto: "Hola" }; x["rs_conversacion/c2"] = { pais: pais === "bolivia" ? "paraguay" : "bolivia", telefono: "59170000002", ultimo_texto: "Otro país" };
    const w = mundo(pais, x); w.hist["cliente-2"] = [{ paquete: "Plan mensual", fecha_venta: "2026-12-22", fecha_inicio: "2026-12-22", fecha_fin: "2027-01-21", precio: 200, sucursal: "Centro" }];
    const f = await w.pedir(DIR, "ficha", { id: "cliente-2" }); assert.equal(f.plan.paquete, "Plan mensual"); assert.equal(f.plan.vigente, true); assert.equal(f.gestiones.length, 1); assert.equal(f.tareas[0].fecha, "2026-12-30");
    assert.equal(f.prospectos.length, 1); assert.deepStrictEqual(f.conversaciones.map((c) => c.texto), ["Hola"]);
    if (pais === "bolivia") assert.equal(f.asistencia.dias30, 9); else assert.equal(f.asistencia.sin_datos, true);
    assert.equal((await w.pedir(ATC, "ficha", { id: "cliente-2" })).conversaciones, null);
    await w.pedir(ATC, "consentir", { id: "cliente-2", whatsapp: "no" }); assert.equal((await w.pedir(DIR, "ficha", { id: "cliente-2" })).consentimiento.whatsapp, "no");
  });
  test(pais + ": duplicados se marcan, nunca se unen", si, async () => {
    const w = mundo(pais, {}); const d = await w.pedir(JEFA, "duplicados"); assert.equal(d.total, 1); await w.pedir(JEFA, "decidir", { id: d.filas[0].id, decision: "misma" });
    assert.equal((await w.pedir(JEFA, "duplicados")).total, 0); assert.equal((await w.pedir(JEFA, "buscar", { q: "ana" })).total, 2);
  });
  test(pais + ": embudo único, cada quien ve lo que le toca", si, async () => {
    const w = mundo(pais), ids = (r) => L.ETAPAS.flatMap((e) => r.etapas[e].filas.map((p) => p.id)).sort();
    assert.deepStrictEqual(ids(await w.pedir(DIR, "embudo")), ["ads_L1", "ref_ajeno", "ref_ig", "ref_web"]); assert.deepStrictEqual(ids(await w.pedir(ATC, "embudo")), ["ads_L1", "ref_ig", "ref_web"]); assert.deepStrictEqual(ids(await w.pedir(MKT, "embudo")), ["ads_L1"]);
    assert.deepStrictEqual(await w.pedir(ATC, "aviso"), { libres: 3, para_hoy: 0 }); assert.equal((await w.pedir(DIR, "embudo", { origen: "manychat" })).etapas.nuevo.total, 1);
    await falla(w.pedir(ATC, "mover", { id: "ref_ajeno", etapa: "perdido", motivo: "precio" }), /otra persona/, 403); await falla(w.pedir(ATC, "mover", { id: "ref_ig", etapa: "contacto" }), /Primero tomalo/); await falla(w.pedir(MKT, "tomar", { id: "ads_L1" }), /equipo de ATC/, 403);
  });
  test(pais + ": tomar, seguir, perder con motivo, y el módulo de origen dice lo mismo", si, async () => {
    const w = mundo(pais), o = () => w.db.D.get(w.pre + "ref_inscripcion/ig"); await w.pedir(ATC, "tomar", { id: "ref_ig" }); assert.equal(o().seguimiento, "tomado"); assert.equal(o().tomado_por, "atc1"); await falla(w.pedir(ATC2, "tomar", { id: "ref_ig" }), /otra persona/, 403);
    const p = (await w.pedir(ATC, "mover", { id: "ref_ig", etapa: "recontacto", proxima: "Llamar", proxima_fecha: "2026-12-29" })).prospecto; assert.equal(p.etapa, "recontacto"); assert.equal((await w.pedir(ATC, "aviso")).para_hoy, 1);
    await falla(w.pedir(ATC, "mover", { id: "ref_ig", etapa: "perdido" }), /motivo/); await w.pedir(ATC, "mover", { id: "ref_ig", etapa: "perdido", motivo: "precio" }); assert.equal(o().seguimiento, "no_interesado"); assert.equal(o().historial.length, 3);
    await w.pedir(JEFA, "asignar", { id: "ads_L1", responsable: "atc2" }); assert.ok(!(await w.pedir(ATC, "embudo")).etapas.contacto.filas.length); assert.equal(w.db.D.get(w.pre + "ads_lead/L1").estado_crm, "contactado"); await falla(w.pedir(JEFA, "asignar", { id: "ads_L1", responsable: "nadie" }), /equipo de ATC/);
  });
  test(pais + ": «ganado» solo con una compra real desde que preguntó", si, async () => {
    const venta = (f) => ({ f, cl: "cliente-2", p: { "Plan mensual": 200 }, dm: 30, t: 200 }), py = pais === "paraguay", w = mundo(pais, py ? { "py_ventas/2026-12": { ventas: { v: venta("2026-12-01"), bebida: { f: "2026-12-24", cl: "cliente-2", p: { Agua: 10 }, dm: 0, t: 10 } } } } : {});
    w.hist["cliente-2"] = [{ paquete: "Plan mensual", fecha_venta: "2026-12-01", fecha_inicio: "2026-12-01", fecha_fin: "2026-12-31", precio: 200 }]; await w.pedir(ATC, "tomar", { id: "ref_web" });
    await falla(w.pedir(ATC, "mover", { id: "ref_web", etapa: "ganado" }), /no tiene una compra/, 409); await w.pedir(ATC, "tomar", { id: "ref_ig" }); await falla(w.pedir(ATC, "mover", { id: "ref_ig", etapa: "ganado" }), /Todavía no hay una compra/, 409);
    const w2 = mundo(pais, py ? { "py_ventas/2026-12": { ventas: { v: venta("2026-12-21") } } } : {}); w2.hist["cliente-2"] = [{ paquete: "Plan mensual", fecha_venta: "2026-12-21", fecha_inicio: "2026-12-21", fecha_fin: "2027-01-20", precio: 200 }];
    const r = await w2.m.vuelta(pais); assert.deepStrictEqual([r.revisados, r.ganados], [1, 1]); const g = (await w2.pedir(DIR, "embudo")).etapas.ganado.filas[0]; assert.equal(g.id, "ref_web"); assert.equal(g.venta.monto, 200); assert.equal(w2.db.D.get(w2.pre + "ref_inscripcion/web").seguimiento, "vendido");
    await falla(w2.pedir(DIR, "mover", { id: "ref_web", etapa: "nuevo" }), /venta confirmada/);
    if (!py) await assert.rejects(w2.pedir(DIR, "mover", { id: "ads_L1", etapa: "ganado" }), (e) => e.extra.candidatos.length === 2);
  });
}
test("el índice se parte, se rehace una vez por día y borra el anterior", si, async () => {
  let n = 0, t = AHORA; const db = base({}), m = S.crear({ db, ahora: () => t, calistenia: async () => ({}), clientes: async () => { n++; return Array.from({ length: 9000 }, (x, i) => ({ key: "k" + i, nombres: "Persona inventada " + i, telefono: "7" + (1000000 + i), correo: "correo" + i + "@ejemplo.test", estado: 1 })); } });
  await m.atender({ accion: "buscar", q: "persona" }, DIR); await m.atender({ accion: "buscar", q: "persona" }, DIR); assert.equal(n, 1); assert.ok(db.D.get("crm_indice/actual").partes > 1); for (const [k, v] of db.D) if (/^crm_indice\/\d/.test(k)) assert.ok(JSON.stringify(v).length < 1000000);
  const antes = db.D.size; t += 25 * 3600000; await m.atender({ accion: "buscar", q: "persona" }, DIR); assert.equal(n, 2); assert.equal(db.D.size, antes);
});
test("niveles: Lectura mira, Operar trabaja y Total asigna, en los dos países", si, async () => {
  for (const pais of ["bolivia", "paraguay"]) {
    const k = pais === "paraguay" ? "niv_py" : "niv", con = (t, n) => Object.assign({}, t, { [k]: n }), W = mundo(pais);
    let r = await W.pedir(con(JEFA, { ve: 1 }), "embudo", {}); assert.equal(r.opera, false); assert.equal(r.asigna, false);
    r = await W.pedir(con(JEFA, { ve: 2 }), "embudo", {}); assert.equal(r.opera, true); assert.equal(r.asigna, false);
    for (const a of ["tomar", "mover", "asignar"]) await falla(W.pedir(con(JEFA, { ve: 1 }), a, { id: "ref_web" }), /mirar esta sección/, 403);
    await falla(W.pedir(con(JEFA, { ve: 2 }), "asignar", { id: "ref_web" }), /nivel Total/, 403);
    await falla(W.pedir(con(ATC, { co: 1 }), "consentir", {}), /mirar esta sección/, 403); await falla(W.pedir(con(JEFA, { co: 2 }), "decidir", {}), /nivel Total/, 403);
    const otro = pais === "paraguay" ? "niv" : "niv_py"; assert.equal((await W.pedir(Object.assign({}, JEFA, { [otro]: { ve: 1 } }), "embudo", {})).asigna, true);
  }
});
for (const pais of ["bolivia", "paraguay"]) test("baja por WhatsApp: se ve en la ficha y el equipo la puede cambiar · " + pais, si, async () => {
  const pre = pais === "paraguay" ? "py_" : "", k = pre + "crm_consentimiento/tel_" + (pais === "paraguay" ? "595981000002" : "59170000002");
  const w = mundo(pais, { [k]: { whatsapp: "no", nombre: "El cliente, por WhatsApp", fecha: "2026-12-29T10:00:00Z" }, [pre + "crm_consentimiento/cliente-2"]: { whatsapp: "si", correo: "no" } }), ficha = async () => (await w.pedir(DIR, "ficha", { id: "cliente-2" })).consentimiento;
  if (pais === "paraguay") { w.db.D.delete(k); w.db.D.set(pre + "crm_consentimiento/tel_59570000002", { whatsapp: "no", nombre: "El cliente, por WhatsApp" }); }
  let c = await ficha(); assert.equal(c.whatsapp, "no"); assert.equal(c.correo, "no");
  await w.pedir(DIR, "consentir", { id: "cliente-2", whatsapp: "si" }); assert.equal((await ficha()).whatsapp, "si");
});
