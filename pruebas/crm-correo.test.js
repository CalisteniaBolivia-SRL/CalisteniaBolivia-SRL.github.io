/* CRM, correo masivo: a quién llega, qué dice, quién aprueba y que nada salga dos veces. Base y Bird de mentira, datos inventados: no se envía ningún correo. */
const test = require("node:test"), assert = require("node:assert"), fs = require("node:fs"), path = require("node:path");
process.env.GCLOUD_PROJECT = process.env.GCLOUD_PROJECT || "prueba";
let S = null, L = null; try { S = require("../functions/crm-correo.js")._internos; L = require("../functions/crm-correo-logica.js"); } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
const si = { skip: S ? false : "faltan los paquetes de functions/" };
const base = new Function("assert", fs.readFileSync(path.join(__dirname, "crm-servidor.test.js"), "utf8").match(/function base\(datos\) \{[\s\S]*?\n\}/)[0] + ";return base")(assert);
const T0 = Date.parse("2026-12-29T15:00:00Z"), MIN = 60000;
const tk = (uid, bo, py) => ({ cm: 1, uid, nombre: "Persona " + uid, vence: T0 + 1e12, tableros: bo, tableros_py: py || [] });
const DIR = tk("dir", ["direccion"]), MKT = tk("mkt", ["marketing"], ["marketing"]), ATC = tk("atc", ["atc"], ["atc"]);
const FILAS = [["k1", "ana prueba", "", "", "ana@ejemplo.test", "2026-12-20"], ["k2", "Beto Ejemplo", "", "", "", "2026-12-21"], ["k3", "Carla <b>", "", "", "carla@ejemplo.test", "2026-01-05"], ["k4", "Dora Ejemplo", "", "", "ANA@ejemplo.test", "2026-02-01"], ["k5", "Elio Ejemplo", "", "", "elio@gmail.con", "2026-02-01"], ["k6", "Fede Ejemplo", "", "", "fede@ejemplo.test", "2026-02-01"], ["k7", "Gema Ejemplo", "", "", "gema@ejemplo.test", "2026-02-01"]].concat([1, 2, 3, 4].map((n) => ["r" + n, "Relleno " + n, "", "", "relleno@ejemplo.test", "2026-02-01"]));
const PLAN = [["k1", "Mutualista ", "2026-12-20"], ["k3", "Centro", "2026-12-10"], ["k2", "Centro", "2026-12-11"]].map((x) => ({ key_usuario: x[0], cliente: "Nombre", sucursal: x[1], paquete: "Plan mensual", fecha_fin: x[2] }));
function mundo(pais, datos, filas) {
  const pre = pais === "paraguay" ? "py_" : "", w = { ahora: T0, envios: [], stats: [], bajas: [], supr: [], falla: null };
  w.db = base(Object.assign({ "crm_correo_cfg/general": { tope_dia: 500 }, [pre + "crm_consentimiento/k6"]: { correo: "no" }, [pre + "crm_consentimiento/k3"]: { correo: "si" }, ["crm_correo_baja/" + L.huella("gema@ejemplo.test")]: { activa: true, motivo: "hard_bounce" } }, datos));
  w.bird = async (m, ruta, cuerpo, clave) => {
    if (/preferences/.test(ruta)) return { status: 200, datos: { data: w.bajas, next_cursor: null } }; if (/suppressions/.test(ruta)) return { status: 200, datos: { data: w.supr, next_cursor: null } };
    if (/stats\/tags/.test(ruta)) return { status: 200, datos: { data: w.stats } };
    if (w.falla) { const f = w.falla; if (f === "corte") throw new Error("corte"); return f; }
    w.envios.push({ clave, m: cuerpo.messages }); return { status: 202, datos: { data: [] } };
  };
  w.m = S.crear({ db: w.db, ahora: () => w.ahora, filas: async () => filas || FILAS, plan: async () => PLAN, bird: (...a) => w.bird(...a) });
  w.pedir = (t, accion, d) => w.m.atender(Object.assign({ pais, accion }, d), t); w.camp = (id) => w.db.D.get(pre + "crm_correo_campana/" + id);
  w.lista = async (seg) => { const { id } = await w.pedir(MKT, "guardar", { nombre: "Campaña de prueba", segmento: seg || { tipo: "todos" }, contenido: CONT }); await w.pedir(MKT, "probar", { id, correo: "prueba@ejemplo.test" }); w.envios.length = 0; return id; };
  return w;
}
const CONT = { asunto: "Hola {nombre}, volvé", cuerpo: "Hola {nombre}, te esperamos.\n\nTu equipo <script>" };
const falla = (p, re, st) => assert.rejects(p, (e) => { assert.match(e.message, re); if (st) assert.equal(e.status, st); return true; });

test("a quiénes: sin correo, mal escritos, de relleno, repetidos y quienes dijeron que no quedan afuera", si, () => {
  const e = (seg, x) => L.elegir(Object.assign({ filas: FILAS, plan: PLAN, segmento: L.segmento(seg), no: new Set(["k6"]), si: new Set(["k3"]), bajas: new Set([L.huella("gema@ejemplo.test")]), hoy: "2026-12-29" }, x));
  const t = e({ tipo: "todos" }); assert.deepStrictEqual(t.dest.map((x) => x.id), ["k1", "k3"]); assert.deepStrictEqual(t.cuentas, { grupo: 11, sin_correo: 1, invalido: 5, no_quiere: 1, baja: 1, repetido: 1, sin_permiso: 0, llega: 2 });
  assert.deepStrictEqual(e({ tipo: "todos", solo_si: true }).dest.map((x) => x.id), ["k3"]); assert.deepStrictEqual(e({ tipo: "nuevos", dias: 30 }).dest.map((x) => x.id), ["k1"]);
  const v = e({ tipo: "vencidos", sucursal: "mutualista" }); assert.deepStrictEqual(v.dest.map((x) => [x.id, x.vence]), [["k1", "2026-12-20"]]);
  /* Si otra persona con la misma dirección dijo que no, tampoco se le escribe. */
  assert.ok(!e({ tipo: "todos" }, { no: new Set(["k4"]) }).dest.some((x) => x.correo === "ana@ejemplo.test"));
  assert.throws(() => L.segmento({ tipo: "constructor" }), /Elegí/); assert.throws(() => L.segmento({ tipo: "vencidos", desde: 60, hasta: 10 }), /mayor/);
});
test("contenido: datos de cada persona, nada de HTML ajeno y siempre con la baja", si, () => {
  const c = L.contenido(CONT, { tipo: "todos" }), a = L.armar(c, { nombre: "ana prueba", correo: "x" }, "bolivia"), b = L.armar(c, { nombre: "" }, "paraguay");
  assert.equal(a.subject, "Hola Ana, volvé"); assert.equal(b.subject, "Hola, volvé"); assert.ok(!/<script>/.test(a.html)); assert.match(a.html, /&lt;script&gt;/); assert.match(a.html, /href="\{\{ bird\.unsubscribe_url \}\}"/); assert.match(b.html, /Paraguay/); assert.ok(!/Santa Cruz/.test(b.html));
  /* Un nombre con llaves no puede meter código en la plantilla de Bird. */
  assert.ok(!/\{\{ *x/.test(L.armar(c, { nombre: "{{ x }}" }, "bolivia").html));
  assert.throws(() => L.contenido({ asunto: "Hola", cuerpo: "Texto largo {{ x }}" }), /una sola llave/); assert.throws(() => L.contenido({ asunto: "Hola", cuerpo: "Texto largo {saldo}" }), /No existe/);
  assert.throws(() => L.contenido({ asunto: "Hola", cuerpo: "Texto largo {vence}" }, { tipo: "todos" }), /solo se puede usar/); assert.throws(() => L.contenido({ asunto: "Hola", cuerpo: "Texto largo", boton: "Ir", boton_url: "javascript:alert(1)" }), /https/); assert.throws(() => L.contenido({ asunto: "Hola", cuerpo: "Texto largo", boton: "Ir" }), /botón/);
});
test("permisos: Marketing arma, solo Dirección aprueba y cambia ajustes, ATC no entra", si, async () => {
  assert.equal(S.accesoDe(tk("x", ["marketing"]), "paraguay", T0), null); assert.ok(S.accesoDe(DIR, "paraguay", T0).aprueba); assert.equal(S.accesoDe(Object.assign({}, DIR, { vence: 1 }), "bolivia", T0), null);
  const w = mundo("bolivia"), id = await w.lista(); await falla(w.pedir(ATC, "inicio"), /Marketing y Dirección/, 403); await falla(w.pedir(MKT, "aprobar", { id, esperado: 2 }), /Dirección/, 403); await falla(w.pedir(MKT, "ajustes", { nombre: "Otro", usuario: "otro" }), /Dirección/, 403); await falla(w.pedir(DIR, "constructor"), /desconocida/);
});
for (const pais of ["bolivia", "paraguay"]) {
  const pre = pais === "paraguay" ? "py_" : "";
  test(pais + ": del borrador al envío, una sola vez por persona", si, async () => {
    const w = mundo(pais), { id } = await w.pedir(MKT, "guardar", { nombre: "Campaña", segmento: { tipo: "todos" }, contenido: CONT });
    const n = await w.pedir(MKT, "contar", { segmento: { tipo: "todos" } }); assert.equal(n.cuentas.llega, 2); assert.ok(!/@/.test(JSON.stringify(n)), "nunca direcciones");
    await falla(w.pedir(DIR, "aprobar", { id, esperado: 2 }), /prueba/, 409); await w.pedir(MKT, "probar", { id, correo: "prueba@ejemplo.test" }); assert.match(w.envios[0].m[0].subject, /^\[PRUEBA\]/); assert.equal(w.envios[0].m[0].to[0].email, "prueba@ejemplo.test"); w.envios.length = 0;
    await w.m.vuelta(); assert.equal(w.envios.length, 0, "sin aprobar no sale nada"); await falla(w.pedir(DIR, "aprobar", { id, esperado: 9 }), /llega a 2/, 409);
    await w.pedir(DIR, "aprobar", { id, esperado: 2 }); assert.equal(w.envios.length, 0); await w.m.vuelta(); await w.m.vuelta();
    assert.equal(w.envios.length, 1); assert.deepStrictEqual(w.envios[0].m.map((x) => x.to[0].email), ["ana@ejemplo.test", "carla@ejemplo.test"]); assert.ok(w.envios[0].m.every((x) => x.category === "marketing" && x.to.length === 1 && x.from.email.endsWith("@capitalcorp-holdings.com")));
    assert.equal(w.camp(id).estado, "enviada"); assert.equal(w.camp(id).enviados, 2); assert.ok(!/@/.test(JSON.stringify(w.db.D.get(pre + "crm_correo_lista/" + id + "_00000"))), "al terminar no quedan direcciones");
    const i = await w.pedir(MKT, "inicio"); assert.ok(!/ana@|carla@/.test(JSON.stringify(i))); await falla(w.pedir(MKT, "guardar", { id, nombre: "Otra", segmento: { tipo: "todos" }, contenido: CONT }), /cambió de estado/, 409);
    const otro = mundo(pais === "bolivia" ? "paraguay" : "bolivia"); otro.db.D.set(pre + "crm_correo_campana/" + id, w.camp(id)); assert.equal((await otro.pedir(DIR, "inicio")).campanas.length, 0, "cada país ve lo suyo");
  });
}
test("horario, fecha programada y tope del día", si, async () => {
  const w = mundo("bolivia", { "crm_correo_cfg/general": { tope_dia: 3 } }), id = await w.lista(); await w.pedir(DIR, "aprobar", { id, esperado: 2, para: "2026-12-30T10:00:00-04:00" });
  await w.m.vuelta(); assert.equal(w.envios.length, 0, "todavía no es la fecha"); w.ahora = Date.parse("2026-12-31T02:00:00Z"); await w.m.vuelta(); assert.equal(w.envios.length, 0, "de noche no"); w.ahora = Date.parse("2026-12-30T15:00:00Z"); w.db.D.set("crm_correo_dia/2026-12-30", { n: 2 }); await w.m.vuelta(); assert.equal(w.envios.length, 0, "no entra en el tope");
  w.ahora = Date.parse("2026-12-31T15:00:00Z"); await w.m.vuelta(); assert.equal(w.envios.length, 1); assert.equal(w.db.D.get("crm_correo_dia/2026-12-31").n, 2);
});
test("si se corta, reintenta lo mismo con la misma clave; pasado el plazo queda para revisar", si, async () => {
  const w = mundo("bolivia"), id = await w.lista(), claves = [], real = w.bird; await w.pedir(DIR, "aprobar", { id, esperado: 2 });
  w.bird = async (m, r, c, k) => { if (m === "POST") claves.push([k, JSON.stringify(c)]); return real(m, r, c, k); }; w.falla = "corte"; await w.m.vuelta(); w.ahora += 5 * MIN; await w.m.vuelta(); assert.equal(claves.length, 1);
  w.bajas = [{ handle: "ana@ejemplo.test", status: "revoked", origin: "unsubscribe_link" }]; w.ahora += 15 * MIN; w.falla = null; await w.m.vuelta(); assert.equal(claves.length, 2); assert.deepStrictEqual(claves[0], claves[1]); assert.equal(w.camp(id).estado, "enviada");
  const x = mundo("bolivia"), id2 = await x.lista(); await x.pedir(DIR, "aprobar", { id: id2, esperado: 2 }); x.falla = "corte"; await x.m.vuelta(); x.ahora += 170 * MIN; x.falla = null; await x.m.vuelta(); assert.equal(x.envios.length, 0); assert.equal(x.camp(id2).revisar, 2); assert.equal(x.camp(id2).estado, "enviada");
});
test("Bird ocupado devuelve el lugar; Bird rechaza y la campaña se pausa", si, async () => {
  const w = mundo("bolivia"), id = await w.lista(); await w.pedir(DIR, "aprobar", { id, esperado: 2 }); const antes = w.db.D.get("crm_correo_dia/2026-12-29").n;
  w.falla = { status: 429, datos: {} }; await w.m.vuelta(); assert.equal(w.db.D.get("crm_correo_dia/2026-12-29").n, antes); assert.equal(w.camp(id).revisar, 0);
  w.falla = { status: 422, datos: { message: "dominio sin verificar" } }; await w.m.vuelta(); assert.equal(w.camp(id).estado, "pausada"); assert.match(w.camp(id).aviso, /dominio sin verificar/);
});
test("bajas: se respetan aunque lleguen después de aprobar, y valen en los dos países", si, async () => {
  const w = mundo("bolivia"), id = await w.lista(); await w.pedir(DIR, "aprobar", { id, esperado: 2 }); w.bajas = [{ handle: "Ana@ejemplo.test", status: "revoked", origin: "unsubscribe_link" }]; w.supr = [{ email: "gema@ejemplo.test", reason: "hard_bounce" }];
  await w.m.vuelta(); assert.deepStrictEqual(w.envios[0].m.map((x) => x.to[0].email), ["carla@ejemplo.test"]); assert.ok(![...w.db.D.entries()].some(([k, v]) => /baja/.test(k) && /@/.test(k + JSON.stringify(v))), "solo la huella");
  assert.equal((await w.m.atender({ pais: "paraguay", accion: "contar", segmento: { tipo: "todos" } }, DIR)).cuentas.baja, 3, "Ana, quien comparte su correo y Gema");
  w.bajas = [{ handle: "ana@ejemplo.test", status: "granted" }, { handle: "gema@ejemplo.test", status: "granted" }]; await w.m.bajas(); assert.equal(w.db.D.get("crm_correo_baja/" + L.huella("ana@ejemplo.test")).activa, false); assert.equal(w.db.D.get("crm_correo_baja/" + L.huella("gema@ejemplo.test")).activa, true, "un rebote no se reactiva");
  const x = mundo("bolivia"), id2 = await x.lista(); await x.pedir(DIR, "aprobar", { id: id2, esperado: 2 }); const real = x.bird; x.bird = async (m, r, ...a) => (/preferences/.test(r) ? { status: 500, datos: {} } : real(m, r, ...a)); await assert.rejects(x.m.vuelta(), /bajas/); assert.equal(x.envios.length, 0, "sin poder leer las bajas no se envía");
});
test("freno solo: muchos rebotes pausan lo que falta", si, async () => {
  const muchos = Array.from({ length: 120 }, (x, i) => ["m" + i, "Persona Ejemplo", "", "", "p" + i + "@ejemplo.test", "2026-02-01"]), w = mundo("bolivia", { "crm_correo_cfg/general": { tope_dia: 60 } }, muchos), id = await w.lista(); await w.pedir(DIR, "aprobar", { id, esperado: 120 });
  await w.m.vuelta(); assert.equal(w.camp(id).enviados, 50); w.stats = [{ tag: "campana:" + id, delivery: { delivered: 40, bounced: 10, complained: 0 }, engagement: { unsubscribes: 1 } }]; w.ahora += 864e5; await w.m.vuelta();
  assert.equal(w.camp(id).estado, "pausada"); assert.equal(w.envios.length, 1); assert.equal(w.camp(id).resultados.bajas, 1); await falla(w.pedir(MKT, "seguir", { id }), /Dirección/, 403); await w.pedir(DIR, "seguir", { id }); await w.m.vuelta(); assert.equal(w.envios.length, 2);
});
test("pausar y cancelar frenan el envío", si, async () => {
  const w = mundo("bolivia"), id = await w.lista(); await w.pedir(DIR, "aprobar", { id, esperado: 2 }); await w.pedir(MKT, "pausar", { id }); await w.m.vuelta(); assert.equal(w.envios.length, 0); await falla(w.pedir(MKT, "cancelar", { id }), /Dirección/, 403); await w.pedir(DIR, "cancelar", { id }); await w.m.vuelta(); assert.equal(w.envios.length, 0);
});
test("un cliente con dos planes cuenta una vez, con el que termina más tarde", si, () => assert.deepStrictEqual(S.ultimo([{ key_usuario: "a", fecha_fin: "2026-12-01" }, { key_usuario: "a", fecha_fin: "2026-12-20" }]).map((x) => x.fecha_fin), ["2026-12-20"]));
for (const pais of ["bolivia", "paraguay"]) test(pais + ": aviso de vencimiento, apagado de entrada, una vez por día y nunca por los dos canales", si, async () => {
  const pre = pais === "paraguay" ? "py_" : "", r = (k, estado, fin) => ({ key_usuario: k, cliente: "Nombre", sucursal: "Centro", paquete: "Plan mensual", fecha_fin: fin || "2027-01-02", estado }), R = pre + "auto_renov/";
  const datos = { [R + "1"]: r("k1", "pendiente"), [R + "2"]: r("k2", "pendiente"), [R + "3"]: r("k3", "enviado"), [R + "6"]: r("k6", "pendiente"), [R + "v"]: r("k1", "pendiente", "2026-12-20") };
  const apagado = mundo(pais, datos); await apagado.m.vuelta(); assert.equal(apagado.envios.length, 0); assert.equal(apagado.db.D.get(R + "1").estado, "pendiente");
  const w = mundo(pais, Object.assign({ ["crm_correo_cfg/" + pais]: { nombre: "Calistenia", usuario: "avisos", responder: "", avisos: true } }, datos));
  w.ahora = Date.parse("2026-12-29T14:00:00Z"); await w.m.vuelta(); assert.equal(w.envios.length, 0, "antes de las 12 es el turno de WhatsApp");
  w.ahora = Date.parse("2026-12-29T17:00:00Z"); await w.m.vuelta(); await w.m.vuelta(); assert.equal(w.envios.length, 1); assert.deepStrictEqual(w.envios[0].m.map((x) => x.to[0].email), ["ana@ejemplo.test"]); assert.match(w.envios[0].m[0].subject, /vence el 2 de enero/);
  assert.deepStrictEqual([w.db.D.get(R + "1").estado, w.db.D.get(R + "1").canal], ["enviado", "correo"]); assert.equal(w.db.D.get(R + "2").estado, "pendiente", "sin correo sigue para WhatsApp"); assert.equal(w.db.D.get(R + "6").estado, "pendiente", "pidió que no"); assert.equal(w.db.D.get(R + "v").estado, "pendiente");
  assert.equal(w.camp("aviso-" + pais + "-2026-12-29").estado, "enviada");
  const t = mundo(pais, Object.assign({ ["crm_correo_cfg/" + pais]: { avisos: true, usuario: "avisos", nombre: "Calistenia" }, "crm_correo_dia/2026-12-29": { n: 500 } }, datos)); t.ahora = w.ahora; await t.m.vuelta(); assert.equal(t.envios.length, 0); assert.equal(t.db.D.get(R + "1").estado, "pendiente", "sin lugar en el tope no se toma");
});
test("imagen: se elige el archivo, se guarda por país y el correo la muestra; lo que no es foto se rechaza", si, async () => {
  const JPG = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(300)]), dato = "data:image/jpeg;base64," + JPG.toString("base64");
  for (const pais of ["bolivia", "paraguay"]) {
    const w = mundo(pais), subidas = [], m = S.crear({ db: w.db, ahora: () => T0, filas: async () => FILAS, plan: async () => PLAN, bird: w.bird, subir: async (r, b, t) => { subidas.push([r, b.length, t]); return "https://ejemplo.test/" + r + "?alt=media&token=x"; } });
    const r = await m.atender({ pais, accion: "imagen", datos: dato }, MKT); assert.equal(subidas.length, 1); assert.match(subidas[0][0], new RegExp("^correo/" + pais + "/[a-z0-9]+\\.jpg$")); assert.deepStrictEqual(subidas[0].slice(1), [304, "image/jpeg"]);
    assert.match((await m.atender({ pais, accion: "vista", segmento: { tipo: "todos" }, contenido: Object.assign({ imagen: r.url }, CONT) }, MKT)).html, /<img src="https:\/\/ejemplo\.test\/correo\//);
    await falla(m.atender({ pais, accion: "imagen", datos: dato }, ATC), /Marketing y Dirección/, 403);
    for (const d of ["", "data:image/jpeg;base64," + Buffer.from("<svg onload=alert(1)>".repeat(20)).toString("base64")]) await falla(m.atender({ pais, accion: "imagen", datos: d }, MKT), /imagen/);
    await falla(m.atender({ pais, accion: "imagen", datos: "A".repeat(5 * 1024 * 1024) }, MKT), /pesa demasiado/); assert.equal(subidas.length, 1);
  }
});
test("botón: la página se puede escribir sin https", si, () => {
  const c = (u) => L.contenido({ asunto: "Hola", cuerpo: "Texto largo", boton: "Ir", boton_url: u }).boton_url;
  assert.equal(c("calisteniabolivia.com/planes"), "https://calisteniabolivia.com/planes"); assert.equal(c("https://a.test/"), "https://a.test/"); assert.throws(() => c("http://a.test"), /https/); assert.throws(() => c("javascript:alert(1)"), /https/); assert.throws(() => c("hola"), /válido/);
});
for (const pais of ["bolivia", "paraguay"]) test(pais + ": guardar después de la prueba no la borra; cambiar lo que dice el correo, sí", si, async () => {
  const w = mundo(pais), id = await w.lista(), g = (x) => w.pedir(MKT, "guardar", Object.assign({ id, nombre: "Campaña de prueba", segmento: { tipo: "todos" }, contenido: CONT }, x));
  assert.equal((await g()).probada, true); assert.equal((await g({ nombre: "Otro nombre", segmento: { tipo: "nuevos", dias: 30 } })).probada, true); assert.equal(w.camp(id).probada, true);
  assert.equal((await g({ contenido: Object.assign({}, CONT, { imagen: "https://a.test/x.jpg" }) })).probada, false); await falla(w.pedir(DIR, "aprobar", { id, esperado: 2 }), /prueba/, 409);
  await w.pedir(MKT, "probar", { id, correo: "prueba@ejemplo.test" }); await g({ contenido: Object.assign({}, CONT, { imagen: "https://a.test/x.jpg" }) }); assert.ok((await w.pedir(DIR, "aprobar", { id, esperado: 2 })).ok);
});
for (const pais of ["bolivia", "paraguay"]) test(pais + ": sin saldo o en el límite de Bird espera, dice por qué y después sigue sola", si, async () => {
  const w = mundo(pais), id = await w.lista(); await w.pedir(DIR, "aprobar", { id, esperado: 2 }); const antes = w.db.D.get("crm_correo_dia/2026-12-29").n;
  for (const [f, re] of [[{ status: 429, datos: { error: { code: "E04017", message: "This organization has reached its daily email send limit." } } }, /por día/], [{ status: 429, datos: { error: { code: "E04015" } } }, /por mes/], [{ status: 402, datos: { error: { code: "E07001" } } }, /saldo/], [{ status: 429, datos: {} }, /más despacio/]]) {
    w.falla = f; await w.m.vuelta(); const c = w.camp(id); assert.equal(c.estado, "enviando"); assert.match(c.aviso, re); assert.equal(c.revisar, 0); assert.equal(w.db.D.get("crm_correo_dia/2026-12-29").n, antes);
  }
  w.falla = null; await w.m.vuelta(); assert.equal(w.envios.length, 1); assert.equal(w.camp(id).enviados, 2); assert.equal(w.camp(id).estado, "enviada"); assert.equal(w.camp(id).aviso, null);
});
