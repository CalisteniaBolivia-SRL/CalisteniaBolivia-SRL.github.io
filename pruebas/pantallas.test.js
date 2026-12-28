const test = require("node:test"); const assert = require("node:assert");
const P = require("../dashboard/pantallas-logica.js");

const img = { id: "a", tipo: "imagen", medio: "m1", seg: 10 };
const aviso = { id: "b", tipo: "texto", titulo: "Hoy cerramos 20:00" };
const manana = { id: "c", tipo: "texto", titulo: "Buen día", desde: "06:00", hasta: "12:00" };
const noche = { id: "d", tipo: "texto", titulo: "Turno noche", desde: "22:00", hasta: "02:00" };
const lunes = { id: "e", tipo: "texto", titulo: "Solo lunes", dias: [1] };
const a = (h, m, dia) => new Date(2026, 11, 7 + (dia || 0), h, m);   // 07/12/2026 es lunes

test("código: se limpia para escribirlo con el control remoto y se valida", () => {
  assert.equal(P.normCodigo(" scz-1 "), "SCZ1");
  assert.ok(P.codigoValido("SCZ1")); assert.ok(!P.codigoValido("A1")); assert.ok(!P.codigoValido("scz1"));
});
test("contenido: cada tipo pide lo suyo y los enlaces tienen que ser https", () => {
  assert.equal(P.itemValido(img), ""); assert.equal(P.itemValido(aviso), "");
  assert.ok(P.itemValido({ tipo: "imagen" })); assert.ok(P.itemValido({ tipo: "video", url: "http://x.com/a.mp4" }));
  assert.equal(P.itemValido({ tipo: "video", url: "https://x.com/a.mp4" }), "");
  assert.ok(P.itemValido({ tipo: "texto", titulo: " " })); assert.ok(P.itemValido({ tipo: "otro" })); assert.ok(P.itemValido(null));
  assert.ok(!P.urlValida("javascript:alert(1)")); assert.ok(!P.urlValida('https://x.com/"onload'));
});
test("horario: franja del día, franja que cruza la medianoche y días de la semana", () => {
  assert.ok(P.tocaAhora(aviso, a(3, 0)));
  assert.ok(P.tocaAhora(manana, a(6, 0))); assert.ok(!P.tocaAhora(manana, a(12, 0))); assert.ok(!P.tocaAhora(manana, a(5, 59)));
  assert.ok(P.tocaAhora(noche, a(23, 30))); assert.ok(P.tocaAhora(noche, a(1, 0))); assert.ok(!P.tocaAhora(noche, a(2, 0))); assert.ok(!P.tocaAhora(noche, a(15, 0)));
  assert.ok(P.tocaAhora(lunes, a(10, 0))); assert.ok(!P.tocaAhora(lunes, a(10, 0, 1)));
});
test("programa: lo mandado «ahora» tapa la lista hasta que vence; pausada no pasa nada; se saltea lo inválido y lo fuera de horario", () => {
  const lista = { items: [img, manana, { tipo: "video" }, aviso] };
  assert.deepEqual(P.programa({}, lista, 1000, a(15, 0)).items.map((x) => x.id), ["a", "b"]);
  assert.deepEqual(P.programa({}, lista, 1000, a(8, 0)).items.map((x) => x.id), ["a", "c", "b"]);
  const urg = P.programa({ ahora: { item: aviso, hasta: 5000 } }, lista, 1000, a(8, 0));
  assert.ok(urg.urgente); assert.deepEqual(urg.items.map((x) => x.id), ["b"]);
  assert.ok(!P.programa({ ahora: { item: aviso, hasta: 5000 } }, lista, 6000, a(8, 0)).urgente);
  assert.deepEqual(P.programa({ pausada: true }, lista, 1000, a(8, 0)).items, []);
  assert.ok(P.programa({ pausada: true, ahora: { item: aviso, hasta: 5000 } }, lista, 1000, a(8, 0)).urgente);
  assert.deepEqual(P.programa({}, null, 1000).items, []);
});
test("en línea: avisó hace menos de 3 minutos; si no, dice hace cuánto está apagada", () => {
  const t = 10 * 3600000;
  assert.ok(P.enLinea(t - 60000, t)); assert.ok(!P.enLinea(t - 4 * 60000, t)); assert.ok(!P.enLinea(0, t));
  assert.equal(P.haceCuanto(0, t), "Nunca se conectó"); assert.equal(P.haceCuanto(t - 60000, t), "En línea");
  assert.equal(P.haceCuanto(t - 20 * 60000, t), "Apagada hace 20 min"); assert.equal(P.haceCuanto(t - 5 * 3600000, t), "Apagada hace 5 h");
});
test("segundos por contenido, vuelta de la lista y firma que solo cambia si cambia el programa", () => {
  assert.equal(P.segundos(""), 12); assert.equal(P.segundos(2), 12); assert.equal(P.segundos(30), 30); assert.equal(P.segundos(99999), 600);
  assert.equal(P.siguiente(2, 3), 0); assert.equal(P.siguiente(0, 3), 1); assert.equal(P.siguiente(0, 0), 0);
  const p1 = P.programa({}, { items: [img, aviso] }, 1000), p2 = P.programa({ nombre: "otra cosa" }, { items: [img, aviso] }, 99000);
  assert.equal(P.firma(p1), P.firma(p2));
  assert.notEqual(P.firma(p1), P.firma(P.programa({}, { items: [aviso, img] }, 1000)));
});

test("horario de la pantalla: negro fuera de la franja, también cruzando la medianoche", () => {
    const L = require("../dashboard/pantallas-logica.js");
    const a = (h, m) => new Date(2026, 11, 10, h, m);
    assert.equal(L.dormida({}, 0, a(3, 0)), false);
    const p = { horario: { abre: "06:00", cierra: "22:00" } };
    assert.equal(L.dormida(p, 0, a(5, 59)), true);
    assert.equal(L.dormida(p, 0, a(6, 0)), false);
    assert.equal(L.dormida(p, 0, a(21, 59)), false);
    assert.equal(L.dormida(p, 0, a(22, 0)), true);
    const n = { horario: { abre: "18:00", cierra: "02:00" } };
    assert.equal(L.dormida(n, 0, a(23, 0)), false);
    assert.equal(L.dormida(n, 0, a(3, 0)), true);
    const u = { horario: { abre: "06:00", cierra: "22:00" }, ahora: { item: { tipo: "texto", texto: "x" }, hasta: 5000 } };
    assert.equal(L.dormida(u, 1000, a(23, 0)), false);
});

test("el tipo «Cumpleaños de hoy» es válido sin enlace", () => {
    const L = require("../dashboard/pantallas-logica.js");
    assert.equal(L.itemValido({ id: "c", tipo: "cumples", seg: 12 }), "");
    assert.ok(L.TIPOS.cumples);
});

test("pantalla del muro como contenido de la tele", () => {
  assert.equal(P.itemValido({ id: "m1", tipo: "muro", muro: "p1", seg: 30 }), "");
  assert.equal(P.itemValido({ id: "m2", tipo: "muro", muro: "gira", seg: 300 }), "");
  assert.ok(P.itemValido({ id: "m3", tipo: "muro", muro: "p99" }));
  assert.ok(P.itemValido({ id: "m4", tipo: "muro" }));
  const a = P.firma({ urgente: false, items: [{ id: "m1", tipo: "muro", muro: "p1" }] }), b = P.firma({ urgente: false, items: [{ id: "m1", tipo: "muro", muro: "p2" }] });
  assert.notEqual(a, b);
});
test("permiso de la pantalla: falta, dado y confirmado por la tele; los pedidos viejos no se ofrecen", () => {
  const t = 1e12, p = { acceso_sucursal: "s" }, per = { llaves: ["k1"], pide: [{ huella: "k1", ms: t }, { huella: "k2", ms: t - 60000 }, { huella: "k3", ms: t - 3600000 }] };
  assert.equal(P.estadoPermiso({}, per), "no"); assert.equal(P.estadoPermiso(p, null), "falta"); assert.equal(P.estadoPermiso(p, { llaves: [] }), "falta");
  assert.equal(P.estadoPermiso(p, per), "comprobar"); assert.equal(P.estadoPermiso(Object.assign({ info: "1920x1080 permiso ok reloj 0s" }, p), per), "listo");
  assert.deepEqual(P.piden(per, t).map((x) => x.huella), ["k2"]); assert.deepEqual(P.piden(null, t), []);
});
