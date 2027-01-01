/* Departamentos con compromiso de compra (Pavel Corp). Datos inventados. */
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), path = require("path");
const D = require("../dashboard/deptos-logica.js"), B = require("../functions/deptos-buscador.js"), S = require("../functions/inmuebles-buscador.js")._internos;
const R = path.join(__dirname, ".."), HOY = new Date("2026-12-31T12:00:00Z");

test("la lógica es la misma en la pantalla y en el servidor", () => assert.equal(fs.readFileSync(R + "/dashboard/deptos-logica.js", "utf8"), fs.readFileSync(R + "/functions/deptos-logica.js", "utf8")));
test("la fórmula: 18 meses pagando el doble, todo descuenta del precio", () => {
    const s = D.supuestos({}, "bo"), c = D.calcular({ precio: 100000, renta: 500, dorm: 1, m2: 50 }, s);
    assert.equal(c.pago, 1000); assert.equal(c.pagado, 18000); assert.equal(c.propioPct, 18); assert.equal(c.saldo, 82000); assert.equal(c.presta, 80000); assert.equal(c.falta, 2000); assert.equal(c.gastos, 4000); assert.equal(c.mesesBanco, 20);
    assert.equal(c.riesgo, 9000); assert.ok(Math.abs(c.total - (c.amoblar + c.aporteMes * 18 + 6000)) < 0.01);
    const p = D.planPagos(c); assert.equal(p.length, 18); assert.equal(p[17].saldo, 82000); assert.ok(Math.abs(p[17].puesto - c.antes) < 0.01);
});
test("si se termina de pagar antes, no se paga de más y no hace falta banco", () => {
    const c = D.calcular({ precio: 10000, renta: 500, dorm: 1, m2: 40 }, D.supuestos({}, "py")); assert.equal(c.mesesPago, 10); assert.equal(c.saldo, 0); assert.equal(c.cuotaBanco, 0); assert.equal(c.propioPct, 100);
});
test("Airbnb: entra bruto y salen comisión, impuestos, limpieza y fijos", () => {
    const s = D.supuestos({ tarifa: 100, ocupacion: 50, comision: 15, impuesto: 10, limpieza: 30, noches: 3, servicios: 50, expensaM2: 1 }, "py"), a = D.airbnb({ dorm: 1, m2: 50 }, s), n = 365 / 24;
    assert.ok(Math.abs(a.neto - (n * 100 - n * 15 - n * 10 - n * 10 - 100)) < 0.01);
    const o = D.ocupacionPara(a.neto, { dorm: 1, m2: 50 }, s); assert.ok(Math.abs(o - 50) < 0.01); assert.equal(D.ocupacionPara(1e6, { dorm: 1, m2: 50 }, s), null);
    assert.ok(D.airbnb({ dorm: 1, m2: 50, fuera: true }, s).tarifa < 100);
});
test("veredictos", () => {
    const s = D.supuestos({ tarifa: 150, ocupacion: 70 }, "py"); assert.equal(D.calcular({ precio: 60000, renta: 500, dorm: 1, m2: 40 }, s).veredicto, "cierra");
    assert.equal(D.calcular({ precio: 100000, renta: 300, dorm: 1, m2: 40 }, D.supuestos({}, "bo")).veredicto, "no"); assert.equal(D.calcular({ precio: 100000 }, s).veredicto, "sin");
});
test("los supuestos guardados fuera de rango no se usan", () => { const s = D.supuestos({ meses: 24, ocupacion: 400, tasa: null }, "bo"); assert.equal(s.meses, 24); assert.equal(s.ocupacion, 40); assert.equal(s.tasa, 10); });
test("alquiler estimado: barrio si alcanza, si no ciudad; corrido por el precio", () => {
    const l = []; for (let i = 0; i < 5; i++) { l.push({ i: "a" + i, o: "a", d: 1, m: 40, u: 400, z: "Asunción", b: "Uno" }, { i: "b" + i, o: "a", d: 1, m: 40, u: 600, z: "Asunción", b: "Dos " + i }, { i: "v" + i, o: "v", d: 1, m: 40, u: 80000, z: "Asunción", b: "Uno", t: "Venta " + i }); }
    const m = D.mercado(l), uno = D.rentaDe({ d: 1, z: "Asunción", b: "Uno", u: 80000 }, m); assert.equal(uno.v, 400); assert.equal(uno.de, "Uno"); assert.equal(D.rentaDe({ d: 1, z: "asuncion", b: "Otro", u: 80000 }, m).v, 500);
    assert.equal(D.rentaDe({ d: 1, z: "Asunción", b: "Uno", u: 20000 }, m).v, 240); assert.equal(D.rentaDe({ d: 3, z: "Asunción", u: 1 }, m), null); assert.equal(D.rentaDe({ z: "Asunción" }, m), null);
    assert.equal(D.evaluar(l, D.supuestos({}, "py"), "py").length, 1, "los repetidos se muestran una sola vez");
    const e = D.evaluar([{ o: "v", d: 1, m: 40, u: 80000, z: "Asunción", x: 1, t: "En pozo" }, { o: "v", d: 1, m: 40, u: 79, z: "Asunción", t: "mal precio" }], D.supuestos({}, "py"), "py"); assert.ok(e.every((x) => x.c.veredicto === "sin"));
});
test("lee dormitorios y obra del título", () => { assert.equal(D.dormDe("Depto de 2 dormitorios"), 2); assert.equal(D.dormDe("Hermoso monoambiente"), 1); assert.equal(D.dormDe("tres habitaciones"), 3); assert.equal(D.dormDe("Departamento"), null); assert.ok(D.enObra("Vendo en pozo")); assert.ok(!D.enObra("Departamento con pozo de aire")); });
test("operación: atraso, aviso del banco y guardado ida y vuelta", () => {
    const op = { nombre: "Depto X", zona: "Centro", ciudad: "Asunción", etapa: "firmado", firma: "2026-01-31", x: { precio: 100000, renta: 500, dorm: 1, m2: 40 }, s: D.supuestos({}, "py"), pagos: [{ f: "2026-02-01", m: 5000 }], ingresos: [] };
    const a = D.avance(op, "2027-02-10"); assert.equal(a.fin, "2027-07-31"); assert.equal(a.debia, 13000); assert.equal(a.atraso, 8000); assert.equal(a.saldo, 95000); assert.ok(a.avisoBanco);
    const d = D.aPropiedad(op), v = D.deDoc("z", d); assert.ok(Object.keys(d).length + 2 <= 20); assert.deepEqual(v.x, op.x); assert.equal(v.etapa, "firmado"); assert.equal(v.pagos.length, 1); assert.equal(D.sumarMeses("2026-01-31", 1), "2026-02-28");
    assert.match(D.propuesta(op, "Empresa"), /USD 1\.000 por mes/); assert.equal(D.telWa("0981123456", "py"), "595981123456"); assert.equal(D.telWa("70012345", "bo"), "59170012345");
});
test("juntar: guarda el historial de precio y saca lo que ya no está", () => {
    const v = [{ i: "1", s: "X", o: "v", u: 100, v1: "2026-12-01", v2: "2026-12-30", h: [["2026-12-01", 100]] }, { i: "2", s: "X", o: "v", u: 1, v1: "2026-12-01", v2: "2026-12-20" }, { i: "3", s: "Y", o: "v", u: 1, v2: "2026-12-20" }];
    const l = D.juntar(v, [{ i: "1", s: "X", o: "v", u: 90 }], "2026-12-31", { Xv: true }); assert.deepEqual(l.map((a) => a.i), ["1", "3"]); assert.equal(l[0].h.length, 2); assert.equal(l[0].v1, "2026-12-01"); assert.match(D.pistas(l[0], "2026-12-31")[0], /bajó/);
});

/* ---------- servidor ---------- */
function memoria(pais) { const M = {}; const doc = (c, k) => ({ get: async () => ({ exists: !!(M[c] && M[c][k]), data: () => M[c][k] }), set: async (x) => { M[c] = M[c] || {}; M[c][k] = Object.assign({}, M[c][k], x); } }); return { M, pais, collection: (c) => ({ doc: (k) => c === "hold_tc" ? { get: async () => ({ exists: true, data: () => ({ dias: { "01": { bo: 10, py: 7000 }, "30": { bo: 10, py: 7000 } } }) }) } : doc(c, k) }) }; }
const web = (f) => async (u) => { const x = f(String(u)), h = typeof x === "string" ? x : x.h, s = typeof x === "string" ? 200 : x.s; return { status: s, ok: s === 200, url: String(u), headers: { get: () => null }, text: async () => h, arrayBuffer: async () => Buffer.from(h) }; };
const rx = (n, op, precio, mas) => Object.assign({ slug: op + "-depto-" + n, status_listing_id: 2, listing_information: { number_bedrooms: 1, construction_area_m: 40 }, price: { amount: precio, currency_id: 2 }, location: { zone: { name: "Zona Prueba" }, city: { name: "Santa Cruz de la Sierra" } } }, mas || {});
const pag = (l) => "<div data-page=\"" + JSON.stringify({ props: { listingsData: { data: l, last_page: 1 } } }).replace(/"/g, "&quot;") + "\"></div>";

test("servidor Bolivia: lee venta y alquiler, guarda en partes y respeta lo no disponible", async () => {
    const db = memoria("bo"), urls = [], f = web((u) => { urls.push(u); return /robots/.test(u) ? "User-agent: *\nAllow: /" : /alquiler/.test(u) ? pag([1, 2, 3, 4].map((n) => rx(n, "alquiler", 400))) : pag([rx(1, "venta", 60000), rx(2, "venta", 70000, { status_listing_id: 7 }), rx(3, "venta", 70000, { location: { city: { name: "Cochabamba" } } })]); });
    const r = await B.correr({ db, S, ahora: HOY, origen: "prueba", fetchFn: f, pausa: 0 }); assert.equal(r.ok, true, r.fallas.join()); assert.equal(r.ventas, 1); assert.equal(r.alquileres, 4); assert.equal(r.corriendo, null);
    const g = await B.guardados(db); assert.equal(g.l.length, 5); assert.equal(D.evaluar(g.l, D.supuestos({}, "bo"), "bo")[0].c.pago, 800); assert.ok(urls.every((u) => /remax\.bo/.test(u)));
});
test("servidor: si el sitio bloquea, queda dicho y no se pierde lo guardado", async () => {
    const db = memoria("bo"); db.M.inb_estado = { deptos: { partes: 1 }, deptos_0: { t: JSON.stringify([{ i: "1", o: "v", s: "RE/MAX Bolivia", u: 60000, v2: "2026-12-30" }]) } };
    const r = await B.correr({ db, S, ahora: HOY, origen: "prueba", fetchFn: web((u) => (/robots/.test(u) ? "User-agent: *\nAllow: /" : { s: 403, h: "" })), pausa: 0 }); assert.equal(r.ok, false); assert.equal(r.ventas, 1); assert.ok(r.fallas.length);
    const n = memoria("bo"), u = []; await B.correr({ db: n, S, ahora: HOY, origen: "p", fetchFn: web((x) => { u.push(x); return "User-agent: *\nDisallow: /"; }), pausa: 0 }); assert.equal(u.length, 1, "con robots.txt cerrado no se lee nada más");
});
test("servidor: una vez por día y no dos a la vez", async () => {
    const db = memoria("bo"); db.M.inb_estado = { deptos: { ok: true, dia: "2026-12-31" } }; assert.equal(await B.vuelta({ db, S, ahora: HOY }), false); assert.equal(await B.vuelta({ db: memoria("bo"), S, ahora: new Date("2026-12-31T08:00:00Z") }), false);
    db.M.inb_estado.deptos.corriendo = new Date(HOY - 60000).toISOString(); assert.equal(await B.correr({ db, S, ahora: HOY, origen: "p" }), null);
});
test("el pedido del panel llega al buscador de departamentos y no al de S&P", async () => {
    const db = memoria("bo"); let fin = null; await S.atenderOrden({ db, ref: { set: async (x) => { fin = x; } }, o: { tipo: "buscar", para: "deptos" }, ahora: HOY, pausa: 0, fetchFn: web((u) => (/robots/.test(u) ? "User-agent: *\nAllow: /" : pag([rx(1, "venta", 60000)]))) }); assert.equal(fin.estado, "listo"); assert.equal(fin.nuevos, 1); assert.ok(db.M.inb_estado.deptos.ok); assert.ok(!db.M.inb_aviso);
});
