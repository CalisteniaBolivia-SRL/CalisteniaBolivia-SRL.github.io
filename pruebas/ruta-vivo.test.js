const test = require("node:test"), assert = require("node:assert");
const V = require("../dashboard/ruta-vivo-logica.js");

const sucs = [{ key: "a", nombre: "Equipetrol", lat: -17.7600, lon: -63.1950 }, { key: "b", nombre: "Centro", lat: -17.7830, lon: -63.1820 }, { key: "c", nombre: "Sin ubicación" }];

test("cercana: la sucursal más próxima y si está dentro", () => {
    const c = V.cercana({ lat: -17.7601, lon: -63.1951 }, sucs);
    assert.equal(c.nombre, "Equipetrol"); assert.equal(c.en_sucursal, true); assert.ok(c.dist_m < 50);
    const l = V.cercana({ lat: -17.7700, lon: -63.1900 }, sucs);
    assert.equal(l.en_sucursal, false);
    assert.equal(V.cercana({ lat: 0, lon: 0 }, sucs), null);
});
test("debeEnviar: primera vez, cada 2 minutos, o si se movió", () => {
    const p = { lat: -17.76, lon: -63.195 }, ahora = 1000000;
    assert.equal(V.debeEnviar(null, p, ahora), true);
    assert.equal(V.debeEnviar({ lat: p.lat, lon: p.lon, t: ahora - 10000 }, p, ahora), false);
    assert.equal(V.debeEnviar({ lat: p.lat, lon: p.lon, t: ahora - 130000 }, p, ahora), true);
    assert.equal(V.debeEnviar({ lat: -17.7, lon: -63.1, t: ahora - 60000 }, p, ahora), true);
    assert.equal(V.debeEnviar({ lat: -17.7, lon: -63.1, t: ahora - 5000 }, p, ahora), false);
    assert.equal(V.debeEnviar(null, { lat: NaN, lon: 1 }, ahora), false);
});
test("jornadaVencida: se cierra sola a las 14 horas", () => {
    const base = Date.parse("2026-12-11T08:00:00Z"), ini = new Date(base).toISOString();
    assert.equal(V.jornadaVencida(ini, base + 13 * 3600000), false);
    assert.equal(V.jornadaVencida(ini, base + 15 * 3600000), true);
    assert.equal(V.jornadaVencida("", 1), true);
});
test("armarDoc: solo los campos permitidos, redondeado y con la sucursal cercana", () => {
    const d = V.armarDoc({ key: "u1", nombre: "Ana", rol: { id: "supervision", nombre: "Supervisor" }, pos: { lat: -17.760123456, lon: -63.195123456, prec: 12.7 }, ahoraMs: 0, activo: true, inicio: "i", acepto: "i", sucursales: sucs });
    assert.deepEqual(Object.keys(d).sort(), ["acepto", "activo", "dist_m", "fecha", "inicio", "key_usuario", "lat", "lon", "nombre", "prec", "rol", "rol_nombre", "sucursal_cercana"].sort());
    assert.equal(d.lat, -17.76012); assert.equal(d.prec, 13); assert.equal(d.sucursal_cercana, "Equipetrol");
});
test("estado: en vivo, hace un rato, sin señal, terminada, nunca", () => {
    const ahora = Date.parse("2026-12-11T12:00:00Z"), hace = (m) => new Date(ahora - m * 60000).toISOString();
    assert.equal(V.estado(null, ahora).clave, "nunca");
    assert.equal(V.estado({ fecha: hace(1), activo: true }, ahora).clave, "vivo");
    assert.equal(V.estado({ fecha: hace(12), activo: true }, ahora).clave, "reciente");
    const s = V.estado({ fecha: hace(90), activo: true }, ahora);
    assert.equal(s.clave, "sin_senal"); assert.match(s.texto, /1 h 30 min/);
    assert.equal(V.estado({ fecha: hace(5), activo: false }, ahora, "17:30").texto, "Jornada terminada a las 17:30");
});
test("visitaTono: verde en la sucursal, rojo lejos, gris sin ubicación", () => {
    assert.equal(V.visitaTono({ dist_m: 120 }).clave, "ok");
    assert.equal(V.visitaTono({ dist_m: 3200 }).clave, "lejos");
    assert.match(V.visitaTono({ dist_m: 3200 }).texto, /3\.2 km/);
    assert.equal(V.visitaTono({}).clave, "sin_dato");
});
test("rolDe: el primero que tenga, o Equipo", () => {
    assert.deepEqual(V.rolDe(p => p === "supervision"), { id: "supervision", nombre: "Supervisor" });
    assert.deepEqual(V.rolDe(p => p === "atc"), { id: "atencion", nombre: "Atención al cliente" });
    assert.deepEqual(V.rolDe(p => p === "direccion" || p === "supervision"), { id: "direccion", nombre: "Dirección" });
    assert.deepEqual(V.rolDe(() => false), { id: "equipo", nombre: "Equipo" });
});
test("diaLocal: el día de cada país, no el de Greenwich", () => {
    const ms = Date.parse("2026-12-12T02:30:00Z");   // 22:30 del 11 en Bolivia
    assert.equal(V.diaLocal(ms, false), "2026-12-11");
    assert.equal(V.diaLocal(Date.parse("2026-12-12T12:00:00Z"), true), "2026-12-12");
});
test("armarIngreso: solo los campos del registro de ingreso", () => {
    const d = V.armarIngreso({ key: "u1", nombre: "Ana", rol: { id: "entrenador", nombre: "Entrenador" }, pos: { lat: -17.760123456, lon: -63.195123456, prec: 9.2 }, ahoraMs: Date.parse("2026-12-11T12:00:00Z"), py: false, acepto: "x" });
    assert.deepEqual(Object.keys(d).sort(), ["acepto", "dia", "fecha", "key_usuario", "lat", "lon", "nombre", "prec", "rol", "rol_nombre"]);
    assert.equal(d.dia, "2026-12-11"); assert.equal(d.lat, -17.76012);
});

test("armarDoc guarda el último módulo que vio", () => {
    const V = require("../dashboard/ruta-vivo-logica.js");
    const d = V.armarDoc({ key: "u1", nombre: "Ana", pos: { lat: -17.7, lon: -63.1, prec: 10 }, ahoraMs: Date.now(), modulo: "Ventas del día" });
    assert.equal(d.modulo, "Ventas del día");
    assert.ok(d.modulo_fecha);
    assert.equal(V.armarDoc({ key: "u1", pos: { lat: -17.7, lon: -63.1 }, ahoraMs: Date.now() }).modulo, undefined);
});

test("armarIngreso sin posición: queda «sin ubicación» con el motivo y sin coordenadas", () => {
    const d = V.armarIngreso({ key: "u1", nombre: "Ana", rol: { id: "entrenador", nombre: "Entrenador" }, pos: null, sinUbic: "sin-senal", equipo: "iPhone · Safari", ahoraMs: Date.parse("2026-12-11T12:00:00Z"), py: false, acepto: "x" });
    assert.strictEqual(d.sin_ubic, "sin-senal");
    assert.ok(!("lat" in d) && !("lon" in d) && !("prec" in d));
    assert.strictEqual(d.equipo, "iPhone · Safari");
});

test("equipo: celular y navegador en pocas palabras", () => {
    assert.strictEqual(V.equipo("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"), "iPhone · Safari");
    assert.strictEqual(V.equipo("Mozilla/5.0 (Linux; Android 13; SM-A145M Build/TP1A) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0 Mobile Safari/537.36"), "SM-A145M · Samsung Internet");
    assert.strictEqual(V.equipo("Mozilla/5.0 (Linux; Android 12; K; wv) AppleWebKit/537.36 Instagram 300.0"), "Android · dentro de Instagram");
    assert.strictEqual(V.equipo("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"), "Windows · Chrome");
});

test("tracker en vivo: cada 10 s si se movió, cada 30 s aunque esté quieto", () => {
  const V = require("../dashboard/ruta-vivo-logica.js");
  const a = { lat: -17.78, lon: -63.18 }, t0 = 1_000_000;
  assert.equal(V.enVivo("supervision"), true); assert.equal(V.enVivo("equipo"), false);
  assert.equal(V.debeEnviarVivo(null, a, t0), true);
  const ult = { lat: a.lat, lon: a.lon, t: t0 };
  assert.equal(V.debeEnviarVivo(ult, { lat: -17.7802, lon: -63.18 }, t0 + 5000), false);    // muy pronto
  assert.equal(V.debeEnviarVivo(ult, { lat: -17.7802, lon: -63.18 }, t0 + 11000), true);    // ~22 m en 11 s
  assert.equal(V.debeEnviarVivo(ult, a, t0 + 20000), false);                                // quieto
  assert.equal(V.debeEnviarVivo(ult, a, t0 + 30000), true);                                 // latido de 30 s
});
test("tracker en vivo: kilómetros, velocidad y estado", () => {
  const V = require("../dashboard/ruta-vivo-logica.js");
  const pts = [{ a: -17.78, o: -63.18, t: 0, v: null }, { a: -17.789, o: -63.18, t: 60, v: null }, { a: -10, o: -60, t: 70, v: null }];   // el último es un salto del GPS
  assert.equal(V.kmRecorrido(pts), 1);
  assert.equal(V.velocidad(pts.slice(0, 2)), 60);
  assert.equal(V.velocidad([{ a: 1, o: 1, t: 1, v: 25 }]), 25);
  assert.equal(V.punto({ lat: -17.123456, lon: -63.1, vel: 10 }, 5000).v, 36);
  const ahora = Date.parse("2026-12-24T12:00:00Z");
  assert.equal(V.estadoVivo({ fecha: "2026-12-24T11:59:50Z", activo: true }, 30, ahora).clave, "mueve");
  assert.equal(V.estadoVivo({ fecha: "2026-12-24T11:59:50Z", activo: true }, 0, ahora).clave, "quieto");
  assert.equal(V.estadoVivo({ fecha: "2026-12-24T11:55:00Z", activo: true }, 0, ahora).clave, "sin_senal");
  assert.equal(V.estadoVivo({ fecha: "2026-12-24T11:59:50Z", activo: false }, 0, ahora).clave, "terminada");
});
test("registro del día: paradas, ratos sin señal y horario, con puntos desordenados", () => {
  const V = require("../dashboard/ruta-vivo-logica.js"), S = [{ nombre: "Uno", lat: -17.78, lon: -63.18 }, { nombre: "Dos", lat: -17.80, lon: -63.20 }], t0 = 1700000000, P = [], pon = (a, o, de, hasta, paso) => { for (let t = de; t <= hasta; t += paso) P.push({ a, o, t: t0 + t, v: null }); };
  pon(-17.78, -63.18, 0, 1200, 30); pon(-17.784, -63.18, 1230, 1290, 30); pon(-17.78, -63.18, 1320, 1800, 30); pon(-17.79, -63.19, 1900, 2100, 50); pon(-17.80, -63.20, 2700, 2760, 30); pon(-17.79, -63.19, 3200, 3400, 50); pon(-17.80, -63.20, 3600, 4200, 60);
  const r = V.registroDia(P.reverse().concat([{ a: 0, o: 0, t: t0 }]), S);
  assert.deepStrictEqual(r.paradas.map((p) => [p.nombre, p.min]), [["Uno", 30], ["Dos", 10]]); assert.deepStrictEqual(r.huecos.map((h) => h.min), [10, 7]); assert.equal(r.sin_senal_min, 17); assert.equal(r.min, 70); assert.ok(r.km > 2 && r.km < 15); assert.equal(V.registroDia([], S), null); assert.equal(V.registroDia(null, null), null);
});
