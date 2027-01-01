/* Arma los archivos de calles y comercios del GPS de zonas (datos públicos de OpenStreetMap, licencia ODbL).
   Uso: node dashboard/calles/armar.js            → ciudades de Bolivia y Paraguay de más de 100.000 habitantes
        node dashboard/calles/armar.js Cochabamba → solo esa (para actualizarla)
   Se baja por cuadros chicos porque el servidor público corta los pedidos grandes. Lo que ya está hecho no se repite. */
const fs = require("fs"), path = require("path"), { execFile } = require("child_process");
const L = require("../gps-logica.js"), C = require("../ciudades-logica.js"), D = __dirname, TMP = process.env.GPS_TMP || path.join(require("os").tmpdir(), "gps-calles");
const SERV = ["https://overpass.private.coffee/api/interpreter", "https://overpass-api.de/api/interpreter"], espera = (s) => new Promise((ok) => setTimeout(ok, s * 1000));
fs.mkdirSync(TMP, { recursive: true });
async function pedir(q, clave) {
  const f = path.join(TMP, clave + ".json"); if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f));
  fs.writeFileSync(f + ".q", q);
  for (let i = 0; i < 40; i++) {
    const ok = await new Promise((r) => execFile("curl", ["-sS", "-f", "--compressed", "--max-time", "110", "-A", "gps-zonas/1.0", "--data-urlencode", "data@" + f + ".q", "-o", f + ".t", SERV[i % 2]], (e) => r(!e)));
    if (ok) try { const j = JSON.parse(fs.readFileSync(f + ".t")); if (j.elements && !j.remark) { fs.renameSync(f + ".t", f); return j; } } catch (e) {}
    await espera(i % 2 ? 12 : 2);
  }
  throw new Error("sin respuesta: " + clave);
}
const id = (t) => L.norm(t).replace(/ /g, "-");
async function ciudad(p, c) {
  const radio = c[3] < 250000 ? 6 : 12, g = C.malla(c[1], c[2], radio), m = 0.015, b = [g.sur - m, g.o0 - m, g.n0 + m, g.este + m], k = id(c[0]), N = Math.max(1, Math.round((b[2] - b[0]) / 0.09)), el = {};
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const s = b[0] + (b[2] - b[0]) * i / N, o = b[1] + (b[3] - b[1]) * j / N; (await pedir(L.pedidoCalles(s, o, s + (b[2] - b[0]) / N, o + (b[3] - b[1]) / N), k + "_" + N + "_" + i + j)).elements.forEach((e) => { el[e.type + e.id] = e; }); }
  const hoy = new Date().toISOString().slice(0, 10), q = L.compactar({ elements: Object.values(el) }, hoy, b.map((x) => +x.toFixed(4)));
  fs.writeFileSync(path.join(D, k + ".json"), JSON.stringify(q));
  const po = await pedir(C.pedidoOSM(g), k + "_lugares"), usa = ["leisure", "amenity", "shop", "brand", "name", "brand:wikidata", "place", "highway"];
  const r5 = (x) => +x.toFixed(5), li = { f: hoy, elements: po.elements.map((e) => { const t = {}; usa.forEach((u) => { if (e.tags && e.tags[u]) t[u] = e.tags[u]; }); return e.geometry ? { tags: t, geometry: e.geometry.map((z) => ({ lat: r5(z.lat), lon: r5(z.lon) })) } : Object.assign(Object.keys(t).length ? { tags: t } : {}, { lat: r5(e.lat != null ? e.lat : e.center.lat), lon: r5(e.lon != null ? e.lon : e.center.lon) }); }) };
  fs.writeFileSync(path.join(D, k + "-lugares.json"), JSON.stringify(li));
  const ix = path.join(D, "indice.json"), I = fs.existsSync(ix) ? JSON.parse(fs.readFileSync(ix)) : { ciudades: [] }; I.ciudades = I.ciudades.filter((x) => x.id !== k).concat({ id: k, n: c[0], p: p, c: [c[1], c[2], radio], b: q.b, f: hoy }).sort((x, y) => x.id < y.id ? -1 : 1); fs.writeFileSync(ix, JSON.stringify(I));
  console.log(c[0], "calles", q.w.length, "comercios", li.elements.length);
}
(async () => {
  const P = JSON.parse(fs.readFileSync(path.join(D, "..", "ciudades-america.json"))).paises, solo = process.argv[2] ? id(process.argv[2]) : null, todas = [];
  ["BO", "PY"].forEach((p) => P[p].c.forEach((c) => { if (solo ? id(c[0]) === solo : c[3] >= 100000) todas.push([p, c]); }));
  const pri = ["cochabamba", "santa-cruz-de-la-sierra", "asuncion", "la-paz"]; todas.sort((a, b) => (pri.indexOf(id(a[1][0])) + 1 || 9) - (pri.indexOf(id(b[1][0])) + 1 || 9));
  for (const t of todas) { const f = path.join(D, id(t[1][0]) + "-lugares.json"); if (!solo && fs.existsSync(f)) continue; try { await ciudad(t[0], t[1]); } catch (e) { console.log("FALTA", t[1][0], e.message); } }
  console.log("listo");
})();
