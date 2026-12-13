/* Cámaras por sucursal: nombres en el puente, dirección de video del grabador Dahua y estado de cada sucursal. */
const test = require("node:test"); const assert = require("node:assert");
const L = require("../dashboard/camaras-sucursales-logica.js");
const berea = { nombre: "Berea", direccion: "berea.dyndns.org", puerto: 554, camaras: [{ n: 1, nombre: "Recepción" }, { n: 2, nombre: "" }, { n: 3, nombre: "Sala" }] };

test("nombres «Sucursal - Cámara» y dirección de video Dahua con la clave escapada", () => {
  assert.equal(L.nombreCamara(berea, berea.camaras[0]), "Berea - Recepción");
  assert.equal(L.nombreCamara(berea, berea.camaras[1]), "Berea - Cámara 2");
  assert.equal(L.nombreCamara({ nombre: "Santa Cruz - Centro" }, { n: 1 }), "Santa Cruz Centro - Cámara 1", "un solo guion separador");
  assert.equal(L.rtsp(berea, berea.camaras[2], "centromando", "a@b:c/d"), "rtsp://centromando:a%40b%3Ac%2Fd@berea.dyndns.org:554/cam/realmonitor?channel=3&subtype=1");
});
test("validación de la ficha", () => {
  assert.equal(L.validar(berea), "");
  assert.match(L.validar(Object.assign({}, berea, { direccion: "http://berea.dyndns.org" })), /sin http/);
  assert.match(L.validar(Object.assign({}, berea, { direccion: "usuario:clave@host.com" })), /dominio o una IP/);
  assert.match(L.validar(Object.assign({}, berea, { camaras: [] })), /cuántas cámaras/);
  assert.equal(L.puerto("abc"), 554); assert.equal(L.puerto(8554), 8554);
});
test("cambiar la cantidad conserva los nombres", () => {
  assert.deepEqual(L.conCantidad(berea, 4).map((c) => c.nombre), ["Recepción", "", "Sala", ""]);
  assert.equal(L.conCantidad(berea, 999).length, 64);
});
test("estado: pendiente, a medias, ligada, con y sin imagen", () => {
  assert.equal(L.estado(berea, null).texto, "Sin puente a la vista");
  assert.equal(L.estado(berea, []).texto, "Pendiente de ligar");
  const medias = L.estado(berea, ["Berea - Recepción", "Otra - Cámara 1"]);
  assert.equal(medias.tono, "warn"); assert.match(medias.texto, /1 de 3/); assert.deepEqual(medias.faltan, ["Berea - Cámara 2", "Berea - Sala"]);
  const todas = ["Berea - Recepción", "Berea - Cámara 2", "Berea - Sala"];
  assert.equal(L.estado(berea, todas).tono, "ok");
  assert.equal(L.estado(berea, todas, { ok: 0, total: 3 }).tono, "bad");
  assert.match(L.estado(berea, todas, { ok: 2, total: 3 }).texto, /2 de 3 con imagen/);
  assert.equal(L.estado(berea, todas, { ok: 3, total: 3 }).tono, "ok");
});
test("líneas para el archivo del puente", () => {
  const y = L.lineasYaml(berea, "u", "c").split("\n");
  assert.equal(y.length, 3); assert.equal(y[0], '  "Berea - Recepción": rtsp://u:c@berea.dyndns.org:554/cam/realmonitor?channel=1&subtype=1');
});

/* ---------- P2P: número de serie en vez de abrir el módem ---------- */
const p2p = { nombre: "Cristo", modo: "p2p", serie: "7k0123abcdef45", puerto_local: 15541, camaras: [{ n: 1, nombre: "" }, { n: 2, nombre: "" }] };
test("P2P: el video se pide al túnel de la oficina (127.0.0.1:puerto), no a una dirección pública", () => {
  assert.equal(L.rtsp(p2p, p2p.camaras[1], "u", "c"), "rtsp://u:c@127.0.0.1:15541/cam/realmonitor?channel=2&subtype=1");
  assert.equal(L.destino(p2p), "P2P · serie 7k0123abcdef45");
  assert.equal(L.destino(berea), "berea.dyndns.org:554");
});
test("P2P: validación del número de serie y del puerto del túnel", () => {
  assert.equal(L.validar(p2p), "");
  assert.match(L.validar(Object.assign({}, p2p, { serie: "123" })), /número de serie/);
  assert.match(L.validar(Object.assign({}, p2p, { puerto_local: 80 })), /puerto del túnel/);
  assert.equal(L.validar(Object.assign({}, p2p, { direccion: "" })), "", "en P2P no hace falta dirección");
  assert.equal(L.serie(" 7k01-23 abcdef45 "), "7K0123ABCDEF45");
});
test("P2P: pasos propios y puertos de túnel sin repetir", () => {
  assert.deepEqual(L.pasos(p2p).map((x) => x[0]), ["usuario", "p2p", "prueba"]);
  assert.deepEqual(L.pasos(berea).map((x) => x[0]), ["usuario", "ddns", "puerto", "filtro"]);
  assert.equal(L.siguientePuertoLocal({}), 15540);
  assert.equal(L.siguientePuertoLocal({ a: p2p, b: berea, c: { modo: "p2p", puerto_local: 15540 } }), 15542);
});
test("P2P: archivo de túneles de la oficina (puerto serie) solo con las sucursales en P2P", () => {
  const f = L.lineasTuneles({ a: p2p, b: berea, c: { nombre: "Mala", modo: "p2p", serie: "x", puerto_local: 15542 } });
  assert.equal(f, "15541 7K0123ABCDEF45   # Cristo");
});
