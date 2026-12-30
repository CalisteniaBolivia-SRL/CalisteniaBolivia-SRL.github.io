/* CRM, fase 1: qué secciones ve cada quien, tarjetas ocultas solo a quien ve el CRM y enlaces entre módulos. Datos inventados. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), vm = require("vm"), path = require("path");
const D = path.join(__dirname, "../dashboard/"), leer = (f) => fs.readFileSync(D + f, "utf8"), L = require("../dashboard/crm-logica.js");
L.CONF.servidor = true;   // se prueba como queda con el servidor publicado
const w = { localStorage: { getItem: () => null, setItem() {} }, document: {}, console }; w.window = w; vm.runInNewContext(leer("modulos.js"), w); const M = w.CM_MODULOS;
const ver = (perms, pais, mods) => { const F = M.filtrar({ pais, permisos: perms, modulos: mods || null }); return { ids: [...F.pant, ...F.tabs].map((m) => m.id), secs: L.armar({ pais, permisos: perms, modulos: [...F.pant, ...F.tabs], direccion: perms.includes("direccion"), sinDatos: (m) => pais === "paraguay" && !m.datosPY }) }; };
const ruta = (x) => x.secs.flatMap((s) => s.tabs.map((t) => s.id + "/" + t.id));
/* Portal de mentira: junta los nombres de las tarjetas que pinta. */
function tarjetas(perms, pais, mods) {
  const nodo = (tag) => ({ tag, h: [], set textContent(v) { this.h = []; this.t = v; }, get textContent() { return this.t; }, appendChild(x) { this.h.push(x); return x; } }); w.document.createElement = nodo;
  const c = nodo("div"); M.pintar({ pais, permisos: perms, modulos: mods || null, tableros: c }); const l = []; (function r(n) { if (n.className === "cm-area") l.push(n.t); n.h.forEach(r); })(c); return l;
}
test("las 10 secciones, en orden", () => { assert.deepStrictEqual(L.SECCIONES.map((s) => s.id), ["contactos", "ventas", "marketing", "atencion", "conversaciones", "tareas", "automatizaciones", "cobros", "reportes", "permisos"]); });
test("todo lo que reúne existe, y lo que se oculta del portal es exactamente lo que se abre en el CRM", () => {
  const ids = M.lista.map((m) => m.id); L.SECCIONES.forEach((s) => s.tabs.forEach((t) => assert.ok(t.src ? fs.existsSync(D + t.src) : ids.includes(t.mod), t.id)));
  const crm = M.lista.find((m) => m.id === "crm"); assert.deepStrictEqual([...crm.tambien].sort(), L.guardados().sort());
  const perms = new Set(L.guardados().flatMap((id) => [...M.lista.find((m) => m.id === id).permisos])); perms.forEach((p) => assert.ok(crm.permisos.includes(p), p));
  const dentro = [.../(\w+): "crm"/g[Symbol.matchAll](leer("modulos.js").split("var DENTRO")[1].split("};")[0])].map((x) => x[1]); assert.deepStrictEqual(dentro.sort(), L.guardados().sort());
});
test("cada página que se abre en el CRM carga embebido.js", () => { L.SECCIONES.forEach((s) => s.tabs.forEach((t) => { const f = (t.src || M.lista.find((m) => m.id === t.mod).href("bolivia")).split(/[?#]/)[0]; assert.ok(leer(f).includes("embebido.js"), f); })); });
test("cada rol ve solo lo suyo, igual en los dos países", () => {
  for (const p of ["bolivia", "paraguay"]) {
    assert.deepStrictEqual(ruta(ver(["atc"], p)), ["contactos/clientes", "ventas/embudo", "ventas/referidos", "atencion/atc", "atencion/reclamos", "tareas/mi-dia", "tareas/equipo"], p);
    const j = ruta(ver(["jefe_atc"], p)); assert.ok(j.includes("atencion/jefa") && j.includes("marketing/creativo") && j.includes("automatizaciones/reglas") && j.includes("reportes/meta") && j.includes("cobros/propuestas")); assert.ok(!j.some((x) => /cobros.(debito|qr)|permisos|publicidad|rendimiento/.test(x)), j.join());
    const d = ver(["direccion"], p); assert.ok(ruta(d).includes("permisos/roles")); assert.ok(ruta(d).includes("contactos/clientes") && ruta(d).includes("ventas/embudo")); assert.ok(!ver(["marketing"], p).secs.some((s) => !s.tabs.length), "lo que está en preparación lo ve solo Dirección");
  }
});
test("si el rol tiene módulos elegidos, manda el rol", () => { const x = ver(["marketing", "jefe_atc"], "bolivia", ["redes"]); assert.ok(x.ids.includes("crm")); assert.deepStrictEqual(ruta(x), ["marketing/redes", "conversaciones/chats", "tareas/mi-dia", "tareas/equipo"]); assert.ok(!ver(["marketing"], "bolivia", ["pantallas"]).ids.includes("crm")); });
test("portal: la tarjeta suelta se oculta solo a quien ve el CRM", () => {
  for (const p of ["bolivia", "paraguay"]) { const t = tarjetas(["atc"], p); assert.ok(t.includes("CRM") && t.includes("Escuela de ventas") && t.includes("Equipo"), t.join()); assert.ok(!t.includes("Referidos nuevos")); }
  w.localStorage.getItem = () => JSON.stringify({ bolivia: { visibles: { crm: false } } }); const t = tarjetas(["atc"], "bolivia"); w.localStorage.getItem = () => null; assert.ok(!t.includes("CRM") && t.includes("Referidos nuevos"), "con el CRM apagado en el checklist vuelven las tarjetas");
  assert.ok(!tarjetas(["todo"], "hybrid").includes("CRM")); assert.ok(tarjetas(["todo"], "hybrid").includes("Tareas de Administración") || tarjetas(["todo"], "hybrid").length > 20);
});
test("Paraguay: siempre con su país en la dirección, y Marketing ya tiene datos y abre primero", () => {
  const x = ver(["marketing", "direccion"], "paraguay"); x.secs.forEach((s) => s.tabs.forEach((t) => { assert.match(t.src, /pais=paraguay/, t.src); assert.match(t.src, /embebido=1/); }));
  const m = x.secs.find((s) => s.id === "marketing").tabs; assert.equal(m[0].id, "resumen"); assert.ok(!m[0].falta); assert.match(leer("pais.js"), /LISTOS = \[[^\]]*"marketing\.html"/); assert.ok(ver(["marketing"], "bolivia").secs.find((s) => s.id === "marketing").tabs[0].id === "resumen");
});
test("entrada: lo pedido, lo último, o la lista para las ATC", () => {
  const a = ver(["atc"], "bolivia").secs, d = ver(["direccion", "atc"], "bolivia").secs;
  assert.deepStrictEqual(L.destino(a, "", null), { sec: "atencion", tab: "atc" }); assert.deepStrictEqual(L.destino(a, "#ventas", "#atencion/atc"), { sec: "ventas", tab: "embudo" }); assert.deepStrictEqual(L.destino(a, "#cobros/debito", "#ventas/referidos"), { sec: "ventas", tab: "referidos" }, "una sección que no puede ver no se abre"); assert.equal(L.destino(d, "", null).sec, "contactos"); assert.equal(L.destino([], "", null), null);
});
test("enlaces entre módulos: cambian de pestaña si la puede ver y es del mismo país", () => {
  const s = ver(["jefe_atc", "marketing", "muro"], "bolivia").secs, r = (u, p) => L.resolver(s, "https://x.io/dashboard/" + u, p || "bolivia");
  assert.deepStrictEqual([r("comercial.html?vista=jefe#panel").tab, r("comercial.html?vista=jefe#panel").hash], ["jefa", "panel"]); assert.equal(r("comercial.html?vista=atc"), null, "no ve la de ATC");
  assert.equal(r("redes.html?pais=bolivia#atencion").sec, "conversaciones"); assert.equal(r("redes.html?pais=bolivia&pieza=a1#calendario").recargar, true); assert.equal(r("redes.html?pais=bolivia&pieza=a1#calendario").sec, "marketing");
  assert.equal(r("muro.html#p8").tab, "retencion"); assert.equal(r("muro.html#p1"), null); assert.equal(r("redes.html?pais=paraguay"), null); assert.equal(r("rrhh.html"), null);
});
test("el punto de equilibrio de Bolivia es Bs 700.000 en todos lados", () => { ["meta.js", "sedes.js"].forEach((f) => { assert.match(leer(f), /EQUILIBRIO = PY \? 55000000 : 700000/); assert.ok(!/Bolivia Bs 600\.000/.test(leer(f))); }); assert.ok(!/Bolivia Bs 600\.000/.test(leer("manual.html"))); });
test("Contactos y Embudo: Marketing solo el embudo, y si el rol tiene módulos elegidos manda el rol", () => {
  for (const p of ["bolivia", "paraguay"]) { const m = ruta(ver(["marketing"], p)); assert.ok(m.includes("ventas/embudo") && !m.includes("contactos/clientes"), p); assert.ok(!ruta(ver(["jefe_atc"], p, ["redes", "creativo"])).some((x) => /embudo|clientes/.test(x)), p); assert.ok(!ruta(ver(["rrhh"], p)).some((x) => /embudo|clientes/.test(x)), p); }
});
test("sin el servidor publicado, Contactos y Embudo no se muestran a nadie y Dirección ve que falta", () => {
  L.CONF.servidor = false; for (const p of ["bolivia", "paraguay"]) { assert.deepStrictEqual(ruta(ver(["atc"], p)), ["ventas/referidos", "atencion/atc", "atencion/reclamos", "tareas/mi-dia", "tareas/equipo"]); const d = ver(["direccion"], p); assert.ok(d.secs.some((s) => s.id === "contactos" && !s.tabs.length)); assert.equal(L.destino(d.secs, "", null).sec, "ventas"); } L.CONF.servidor = true;
});
test("Correo masivo: escondido hasta que esté publicado; después, solo Marketing y Dirección", () => {
  const tiene = (r, p) => (ver(r, p).secciones || []).some((s) => (s.partes || s.pestanas || s.tabs || []).some((t) => t.id === "correo")) || ruta(ver(r, p)).includes("marketing/correo");
  for (const p of ["bolivia", "paraguay"]) { L.CONF.correo = false; assert.equal(tiene(["direccion"], p), false); L.CONF.correo = true; assert.equal(tiene(["direccion"], p), true); assert.equal(tiene(["marketing"], p), true); assert.equal(tiene(["atc"], p), false); L.CONF.correo = false; }
});
