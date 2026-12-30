/* =====================================================================================================
   Estudio de mercado · «Dónde abrir en una ciudad»: el cálculo (sin pantalla). Se prueba en pruebas/ciudades.test.js.
   La ciudad se parte en cuadros de 250 m. En cada cuadro se mide cuánta gente vive cerca, cuánto comercio y qué cadenas
   hay, si pasa una avenida, cuántos gimnasios compiten y si ya tenemos una sucursal.
   «El ojo de las cadenas»: el motor mira dónde abrieron las cadenas grandes de ESA ciudad y aprende qué tienen en común
   esos lugares (regresión logística). Se controla solo: se le esconden cadenas y se mide si las habría encontrado.
   Todo sale de datos públicos: WorldPop (población), OpenStreetMap (comercios y calles).
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var CELDA = 250, SEP = 1500;
    /* Cuánto pesa cada parte según lo que se busca. */
    var MODOS = {
        equilibrado: { n: "Equilibrado", p: { gente: 25, ojo: 25, cadenas: 25, comercio: 10, avenida: 10, hueco: 5 } },
        cadenas: { n: "Al lado de las cadenas", p: { gente: 15, ojo: 20, cadenas: 40, comercio: 10, avenida: 10, hueco: 5 } },
        hueco: { n: "Lejos de la competencia", p: { gente: 25, ojo: 15, cadenas: 10, comercio: 5, avenida: 10, hueco: 35 } }
    };
    var PARTES = { gente: "Gente que vive cerca", ojo: "El ojo de las cadenas", cadenas: "Cadenas grandes al lado", comercio: "Movimiento comercial", avenida: "Avenida cerca", hueco: "Gente sin gimnasio" };
    var TIPO = { supermarket: ["Supermercado", 1], mall: ["Centro comercial", 1.5], department_store: ["Tienda grande", 1], fast_food: ["Comida rápida", 1], cafe: ["Café", 1], restaurant: ["Restaurante", 0.8], cinema: ["Cine", 1], clothes: ["Ropa", 0.8], shoes: ["Calzado", 0.8], sports: ["Deportes", 1],
        electronics: ["Electrónica", 0.8], furniture: ["Muebles", 0.6], doityourself: ["Construcción", 0.8], hardware: ["Ferretería", 0.4], convenience: ["Minimercado", 0.5], pharmacy: ["Farmacia", 0.4], chemist: ["Farmacia", 0.4], bank: ["Banco", 0.4], fuel: ["Surtidor", 0.3] };
    var VIA = { trunk: 0.7, primary: 1, secondary: 0.8, tertiary: 0.4 };
    var GENERICO = /^(tienda|farmacia|gimnasio|gym|restaurante?|pension|almuerzo familiar|panaderia|libreria|ferreteria|kiosco|kiosko|mercado|supermercado|minimercado|micromercado|despensa|autoservicio|almacen|loja|farmacia popular|padaria|lanchonete|bar|cafeteria|abarrotes|pulperia|bodega|bazar|banco|cajero|surtidor|pollo|pizzeria|hamburguesas|crossfit|oficina|consultorio|sin nombre|saltenas|hamacas|comida rapida|snack|heladeria|muebleria|zapateria|boutique|ropa|electronica|repuestos|lubricentro|taller|cine|cafe|fast food|chifa|polleria|cevicheria|picanteria|menu|botica|libreria y papeleria|mini market|minimarket|market|supermarket|grocery|pharmacy|restaurant bar)( \d+)?$/;

    function norm(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " y ").replace(/[^a-z0-9ñ ]/g, " ").replace(/\b(sucursal|farmacias?|supermercados?|agencia|banco)\b/g, function (m) { return /^farmacia/.test(m) ? "farmacia" : /^super/.test(m) ? "" : m === "banco" ? m : ""; }).replace(/\s+/g, " ").trim(); }

    /* ---------- cuadrícula ---------- */
    function malla(lat, lon, radioKm) {
        var n = Math.ceil(radioKm * 1000 / CELDA) * 2, dla = CELDA / 111320, dlo = CELDA / (111320 * Math.cos(lat * Math.PI / 180));
        return { n: n, lat: lat, lon: lon, radio: radioKm, dla: dla, dlo: dlo, n0: lat + dla * n / 2, o0: lon - dlo * n / 2, sur: lat - dla * n / 2, este: lon + dlo * n / 2 };
    }
    function celdaDe(g, la, lo) { var f = Math.floor((g.n0 - la) / g.dla), c = Math.floor((lo - g.o0) / g.dlo); return f >= 0 && c >= 0 && f < g.n && c < g.n ? f * g.n + c : -1; }
    function centro(g, i) { return { lat: g.n0 - (Math.floor(i / g.n) + 0.5) * g.dla, lon: g.o0 + (i % g.n + 0.5) * g.dlo }; }
    function metros(a, b) { var k = Math.cos((a.lat + b.lat) * Math.PI / 360) * 111320; return Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * k); }
    /* Suma con peso que baja con la distancia (campana de radio s metros), en dos pasadas. */
    function difundir(g, v, s) {
        var r = Math.max(1, Math.ceil(3 * s / CELDA)), k = [], n = g.n, a = new Float64Array(n * n), b = new Float64Array(n * n), i, j, d, t;
        for (d = -r; d <= r; d++) k.push(Math.exp(-0.5 * Math.pow(d * CELDA / s, 2)));
        for (i = 0; i < n; i++) for (j = 0; j < n; j++) { t = v[i * n + j]; if (!t) continue; for (d = -r; d <= r; d++) if (j + d >= 0 && j + d < n) a[i * n + j + d] += t * k[d + r]; }
        for (i = 0; i < n; i++) for (j = 0; j < n; j++) { t = a[i * n + j]; if (!t) continue; for (d = -r; d <= r; d++) if (i + d >= 0 && i + d < n) b[(i + d) * n + j] += t * k[d + r]; }
        return b;
    }

    /* ---------- lectura de los datos ---------- */
    /* Imagen TIFF de WorldPop (personas por punto de 100 m, sin comprimir, en mosaicos o en tiras). */
    function leerTiff(buf) {
        var d = new DataView(buf), le = d.getUint16(0) === 0x4949, T = {}, p = d.getUint32(4, le), n = d.getUint16(p, le), i, x, y;
        if (d.getUint16(2, le) !== 42) throw new Error("la población llegó en un formato que no se entiende");
        for (i = 0; i < n; i++) {
            var o = p + 2 + i * 12, tipo = d.getUint16(o + 2, le), q = d.getUint32(o + 4, le), t = { 1: 1, 3: 2, 4: 4 }[tipo]; if (!t) continue;
            var b = t * q > 4 ? d.getUint32(o + 8, le) : o + 8, l = []; for (var j = 0; j < q; j++) l.push(t === 2 ? d.getUint16(b + j * 2, le) : t === 4 ? d.getUint32(b + j * 4, le) : d.getUint8(b + j)); T[d.getUint16(o, le)] = l;
        }
        if ((T[259] && T[259][0] !== 1) || T[258][0] !== 32) throw new Error("la población llegó comprimida");
        var W = T[256][0], H = T[257][0], v = new Float32Array(W * H), tw = T[322] ? T[322][0] : W, th = T[323] ? T[323][0] : (T[278] ? T[278][0] : H), of = T[324] || T[273], cols = Math.ceil(W / tw);
        of.forEach(function (o, k) {
            var x0 = (k % cols) * tw, y0 = Math.floor(k / cols) * th;
            for (y = 0; y < th && y0 + y < H; y++) for (x = 0; x < tw && x0 + x < W; x++) { var pos = o + (y * tw + x) * 4; if (pos + 4 > buf.byteLength) return; var z = d.getFloat32(pos, le); v[(y0 + y) * W + x0 + x] = z > 0 && z < 1e5 ? z : 0; }
        });
        return { w: W, h: H, v: v };
    }
    function poblacion(g, tif) {
        var v = new Float64Array(g.n * g.n), dy = (g.n0 - g.sur) / tif.h, dx = (g.este - g.o0) / tif.w;
        for (var y = 0; y < tif.h; y++) for (var x = 0; x < tif.w; x++) { var z = tif.v[y * tif.w + x]; if (z) { var c = celdaDe(g, g.n0 - (y + 0.5) * dy, g.o0 + (x + 0.5) * dx); if (c >= 0) v[c] += z; } }
        return v;
    }
    /* Respuesta de OpenStreetMap → gimnasios, cadenas, comercios y avenidas. */
    function lugares(osm) {
        var barrios = [], gim = [], com = [], vias = [], cuenta = {}, cad = [];
        (osm.elements || []).forEach(function (e) {
            if (e.geometry) { vias.push({ g: e.geometry, t: (e.tags || {}).highway, n: (e.tags || {}).name || "" }); return; }
            var la = e.lat != null ? e.lat : e.center && e.center.lat, lo = e.lon != null ? e.lon : e.center && e.center.lon, t = e.tags || {}; if (la == null) return;
            if (t.place) { if (t.name) barrios.push({ lat: la, lon: lo, n: String(t.name) }); return; }
            var nom = String(t.brand || t.name || "").trim(), q = t.shop || t.amenity || t.leisure || "";
            if (t.leisure || t.amenity === "gym") { if (/calistenia (bolivia|company|paraguay)/i.test(nom)) return; gim.push({ lat: la, lon: lo, n: String(t.name || t.brand || "Gimnasio sin nombre") }); return; }
            var x = { lat: la, lon: lo, n: nom, q: q, w: !!t["brand:wikidata"] }; com.push(x);
            var k = norm(nom); if (TIPO[q] && k && k.length > 2 && !GENERICO.test(k)) { x.k = k; cuenta[k] = (cuenta[k] || 0) + 1; }
        });
        /* Cadena: la misma marca al menos 3 veces en la ciudad, o una marca reconocida. Las de menos de 6 locales y sin marca reconocida pesan la mitad. Los centros comerciales cuentan siempre. */
        com.forEach(function (x) { if ((x.k && (cuenta[x.k] >= 3 || x.w)) || x.q === "mall") cad.push({ lat: x.lat, lon: x.lon, n: x.n || "Centro comercial", tipo: TIPO[x.q][0], p: TIPO[x.q][1] * (x.q !== "mall" && !x.w && cuenta[x.k] < 6 ? 0.5 : 1), k: x.k || "mall" }); });
        return { gimnasios: juntar(gim, 80), cadenas: juntar(cad, 60, true), comercios: com, vias: vias, barrios: barrios };
    }
    /* El mismo lugar cargado varias veces (una vez por horario, por ejemplo) cuenta uno. */
    function juntar(l, m, misma) {
        var o = [];
        l.forEach(function (x) { var y = o.filter(function (z) { return (!misma || z.k === x.k) && Math.abs(z.lat - x.lat) < 0.002 && metros(z, x) < m; })[0]; if (!y) o.push(x); else if (/\d$|sin nombre/.test(y.n) && !/\d$|sin nombre/.test(x.n)) y.n = x.n; });
        return o;
    }
    function puntos(g, l, peso) { var v = new Float64Array(g.n * g.n); l.forEach(function (x) { var c = celdaDe(g, x.lat, x.lon); if (c >= 0) v[c] += peso ? peso(x) : 1; }); return v; }
    function calles(g, vias) {
        var v = new Float64Array(g.n * g.n);
        vias.forEach(function (w) {
            var p = VIA[w.t] || 0.5;
            for (var i = 1; i < w.g.length; i++) { var a = w.g[i - 1], b = w.g[i], n = Math.max(1, Math.ceil(metros(a, b) / 120)); for (var j = 0; j <= n; j++) { var c = celdaDe(g, a.lat + (b.lat - a.lat) * j / n, a.lon + (b.lon - a.lon) * j / n); if (c >= 0 && v[c] < p) v[c] = p; } }
        });
        return v;
    }

    /* ---------- estadística ---------- */
    /* Puesto de cada cuadro entre los cuadros habitados: 0 el peor, 1 el mejor. */
    function puestos(v, urb) {
        var o = Array.from(urb, function (i) { return v[i]; }).sort(function (a, b) { return a - b; }), n = o.length, r = new Float64Array(v.length);
        function busca(x, der) { var a = 0, b = n; while (a < b) { var m = (a + b) >> 1; if (der ? o[m] <= x : o[m] < x) a = m + 1; else b = m; } return a; }
        urb.forEach(function (i) { r[i] = v[i] > 0 ? (busca(v[i]) + busca(v[i], true)) / 2 / n : 0; });
        return r;
    }
    function sig(z) { return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z)))); }
    /* Regresión logística con las dos clases parejas y freno para que ninguna medida se dispare. */
    function aprender(X, y) {
        var k = X[0].length, w = new Array(k + 1).fill(0), pos = y.reduce(function (s, a) { return s + a; }, 0), neg = y.length - pos, it, i, j;
        for (it = 0; it < 300; it++) {
            var gr = new Array(k + 1).fill(0);
            for (i = 0; i < X.length; i++) { var z = w[k]; for (j = 0; j < k; j++) z += w[j] * X[i][j]; var e = (sig(z) - y[i]) * (y[i] ? 0.5 / pos : 0.5 / neg); for (j = 0; j < k; j++) gr[j] += e * X[i][j]; gr[k] += e; }
            for (j = 0; j <= k; j++) w[j] -= 4 * (gr[j] + (j < k ? 0.002 * w[j] : 0));
        }
        return w;
    }
    function aplicar(w, x) { var z = w[x.length]; for (var j = 0; j < x.length; j++) z += w[j] * x[j]; return sig(z); }
    /* Acierto: de cada par (un lugar con cadena, uno sin), cuántas veces puntúa más alto el de la cadena. 0,5 = tirar una moneda. */
    function acierto(p, y) {
        var l = p.map(function (v, i) { return [v, y[i]]; }).sort(function (a, b) { return a[0] - b[0]; }), s = 0, pos = 0, i = 0;
        while (i < l.length) { var j = i, m = 0; while (j < l.length && l[j][0] === l[i][0]) { m += l[j][1]; j++; } s += m * (i + j + 1) / 2; pos += m; i = j; }
        var neg = l.length - pos; return pos && neg ? (s - pos * (pos + 1) / 2) / (pos * neg) : null;
    }
    function orden(l) { var o = l.map(function (v, i) { return [v, i]; }).sort(function (a, b) { return a[0] - b[0]; }), r = []; for (var i = 0; i < o.length;) { var j = i; while (j < o.length && o[j][0] === o[i][0]) j++; for (var q = i; q < j; q++) r[o[q][1]] = (i + j - 1) / 2; i = j; } return r; }
    /* Relación entre dos listas por su orden: 1 van juntas, 0 nada que ver, −1 al revés. */
    function relacion(a, b) {
        if (a.length < 5) return null; var x = orden(a), y = orden(b), m = (a.length - 1) / 2, s = 0, sx = 0, sy = 0;
        x.forEach(function (v, i) { s += (v - m) * (y[i] - m); sx += (v - m) * (v - m); sy += (y[i] - m) * (y[i] - m); }); return sx && sy ? s / Math.sqrt(sx * sy) : null;
    }

    /* ---------- el análisis ---------- */
    function medir(g, tif, osm, propias) {
        var L = lugares(osm), pob = poblacion(g, tif), n2 = g.n * g.n, i;
        var M = { gente: difundir(g, pob, 700), comercio: difundir(g, puntos(g, L.comercios), 350), cadenas: difundir(g, puntos(g, L.cadenas, function (x) { return x.p; }), 300), avenida: difundir(g, calles(g, L.vias), 250), gimnasios: difundir(g, puntos(g, L.gimnasios), 700),
            bancos: difundir(g, puntos(g, L.comercios.filter(function (x) { return /^(bank|cafe|cinema)$/.test(x.q); })), 600), estudio: difundir(g, puntos(g, L.comercios.filter(function (x) { return /^(school|college|university|hospital|clinic)$/.test(x.q); })), 600) };
        M.hueco = new Float64Array(n2); for (i = 0; i < n2; i++) M.hueco[i] = M.gente[i] / (1 + M.gimnasios[i]);
        /* Cuadros habitados: con gente viviendo o con comercio. Quedan afuera campo, río y monte. */
        var urb = [], ref = Array.from(M.gente).filter(function (v) { return v > 0; }).sort(function (a, b) { return a - b; }), corte = (ref[Math.floor(ref.length * 0.95)] || 0) * 0.08;
        for (i = 0; i < n2; i++) if ((M.gente[i] > corte && M.gente[i] > 150) || M.comercio[i] >= 3) { var c = centro(g, i); if (metros(c, g) <= g.radio * 1000) urb.push(i); }
        if (urb.length < 40) throw new Error("no hay suficiente ciudad en esa zona para comparar. Probá con un radio más grande.");
        var R = {}; Object.keys(M).forEach(function (k) { R[k] = puestos(M[k], urb); });
        var ojo = mirarCadenas(g, L, M, R, urb); R.ojo = ojo.r;
        return { g: g, L: L, M: M, R: R, pob: pob, urb: urb, ojo: ojo, propias: (propias || []).filter(function (p) { return celdaDe(g, p.lat, p.lon) >= 0; }), confianza: confianza(L, pob, urb, ojo) };
    }
    var RASGOS = ["gente", "avenida", "bancos", "estudio", "resto"];
    var RASGO_TXT = { gente: "mucha gente viviendo cerca", avenida: "una avenida", bancos: "bancos y cafés", estudio: "colegios, universidades y clínicas", resto: "otros comercios" };
    /* Aprende dónde abren las cadenas mirando todo MENOS las cadenas (para no copiarse a sí mismo). */
    function mirarCadenas(g, L, M, R, urb) {
        var fuertes = L.cadenas.filter(function (x) { return x.p >= 0.8; }), y0 = puntos(g, fuertes), es = {}; L.cadenas.forEach(function (x) { es[x.lat + "," + x.lon] = 1; });
        var otros = L.comercios.filter(function (x) { return !es[x.lat + "," + x.lon]; }); // sin las cadenas
        var rr = { gente: R.gente, avenida: R.avenida, estudio: R.estudio, resto: puestos(difundir(g, puntos(g, otros), 400), urb), bancos: puestos(difundir(g, puntos(g, otros.filter(function (x) { return /^(bank|cafe|cinema)$/.test(x.q); })), 600), urb) };
        var X = urb.map(function (i) { return RASGOS.map(function (k) { return rr[k][i]; }); }), y = urb.map(function (i) { return y0[i] > 0 ? 1 : 0; }), pos = y.reduce(function (s, a) { return s + a; }, 0);
        if (pos < 12) return { r: R.comercio, ok: false, n: pos, acierto: null, pesos: [] };
        /* Control: la ciudad se divide en manzanas de 2 km repartidas en 5 grupos; se aprende con 4 y se examina con el que no vio. */
        var grupo = urb.map(function (i) { var f = Math.floor(Math.floor(i / g.n) / 8), c = Math.floor(i % g.n / 8); return (f * 2 + c) % 5; }), p = new Array(urb.length);
        for (var q = 0; q < 5; q++) { var a = [], b = []; X.forEach(function (x, i) { if (grupo[i] !== q) { a.push(x); b.push(y[i]); } }); if (!b.some(Boolean)) continue; var wq = aprender(a, b); X.forEach(function (x, i) { if (grupo[i] === q) p[i] = aplicar(wq, x); }); }
        var w = aprender(X, y), v = new Float64Array(g.n * g.n); urb.forEach(function (i, k) { v[i] = aplicar(w, X[k]); });
        return { r: puestos(v, urb), ok: true, n: pos, acierto: acierto(p.map(function (z) { return z || 0; }), y), pesos: RASGOS.map(function (k, j) { return { k: k, t: RASGO_TXT[k], w: w[j] }; }).sort(function (a, b) { return b.w - a.w; }) };
    }
    /* Qué tan completo está el mapa de esa ciudad. */
    function confianza(L, pob, urb, ojo) {
        var hab = urb.reduce(function (s, i) { return s + pob[i]; }, 0), c = hab ? L.comercios.length / hab * 1e4 : 0, g = hab ? L.gimnasios.length / hab * 1e5 : 0, p = (c >= 25 ? 2 : c >= 10 ? 1 : 0) + (L.cadenas.length >= 60 ? 2 : L.cadenas.length >= 20 ? 1 : 0) + (g >= 3 ? 2 : g >= 1 ? 1 : 0) + (ojo.acierto >= 0.75 ? 1 : 0);
        return { nivel: p >= 6 ? "alta" : p >= 3 ? "media" : "baja", habitantes: Math.round(hab), comercios10k: c, gimnasios100k: g };
    }
    /* Nota 0 a 100 de cada cuadro. Cerca de una sucursal propia baja: le sacaría clientes. */
    function puntuar(A, modo, sinPropias) {
        var P = (MODOS[modo] || MODOS.equilibrado).p, v = new Float64Array(A.g.n * A.g.n), tot = Object.keys(P).reduce(function (s, k) { return s + P[k]; }, 0);
        A.urb.forEach(function (i) { var s = 0; Object.keys(P).forEach(function (k) { s += P[k] * A.R[k][i]; }); v[i] = s / tot * 100 * (sinPropias ? 1 : 1 - 0.7 * roce(A, centro(A.g, i))); });
        return v;
    }
    function roce(A, c) { var m = 0; A.propias.forEach(function (p) { m = Math.max(m, Math.exp(-0.5 * Math.pow(metros(c, p) / 900, 2))); }); return m; }
    function mejores(A, nota, cuantos) {
        var o = A.urb.slice().sort(function (a, b) { return nota[b] - nota[a]; }), r = [];
        for (var i = 0; i < o.length && r.length < (cuantos || 10); i++) { var c = centro(A.g, o[i]); if (r.every(function (x) { return metros(x, c) >= SEP; })) r.push(ficha(A, nota, c)); }
        return r;
    }
    function cerca(l, c, m) { return l.map(function (x) { return Object.assign({}, x, { m: Math.round(metros(c, x)) }); }).filter(function (x) { return x.m <= m; }).sort(function (a, b) { return a.m - b.m; }); }
    function avenidaDe(vias, c) {
        var b = null, k = Math.cos(c.lat * Math.PI / 180) * 111320;
        vias.forEach(function (w) { for (var i = 1; i < w.g.length; i++) { var p = w.g[i - 1], q = w.g[i], ax = (p.lon - c.lon) * k, ay = (p.lat - c.lat) * 111320, dx = (q.lon - p.lon) * k, dy = (q.lat - p.lat) * 111320, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0, m = Math.hypot(ax + t * dx, ay + t * dy); if (w.n && (!b || m < b.m)) b = { n: w.n, m: Math.round(m) }; } });
        return b;
    }
    /* Todo lo que se sabe de un punto, con lo bueno, lo malo y su puesto en la ciudad. */
    function ficha(A, nota, c) {
        var i = celdaDe(A.g, c.lat, c.lon); if (i < 0) return null;
        var gente = 0, R = 1500, k = Math.ceil(R / CELDA), n = A.g.n, f = Math.floor(i / n), q = i % n;
        for (var a = -k; a <= k; a++) for (var b = -k; b <= k; b++) if (Math.hypot(a, b) * CELDA <= R && f + a >= 0 && f + a < n && q + b >= 0 && q + b < n) gente += A.pob[(f + a) * n + q + b];
        var x = { lat: c.lat, lon: c.lon, nota: Math.round(nota[i]), habitado: A.urb.indexOf(i) >= 0, gente: Math.round(gente / 100) * 100, partes: {}, cadenas: cerca(A.L.cadenas, c, 600), gimnasios: cerca(A.L.gimnasios, c, 1500), propia: cerca(A.propias, c, 1e5)[0] || null, avenida: avenidaDe(A.L.vias, c), barrio: (cerca(A.L.barrios, c, 1200)[0] || {}).n || null, pro: [], contra: [] };
        Object.keys(PARTES).forEach(function (p) { x.partes[p] = Math.round(A.R[p][i] * 100); });
        var peor = 0; A.urb.forEach(function (u) { if (nota[u] > nota[i]) peor++; }); x.arriba = Math.max(1, Math.ceil((peor + 1) / A.urb.length * 100));
        var gr = x.cadenas.filter(function (z) { return z.p >= 0.8; });
        if (gr.length) x.pro.push(gr.length + (gr.length === 1 ? " cadena grande" : " cadenas grandes") + " a menos de 600 m"); else x.contra.push("Ninguna cadena grande a menos de 600 m");
        if (x.partes.gente >= 75) x.pro.push("De las zonas con más gente viviendo cerca"); else if (x.partes.gente < 45) x.contra.push("Vive poca gente cerca: depende de quien trabaja o pasa por ahí");
        if (x.partes.ojo >= 80 && A.ojo.ok) x.pro.push("Se parece a los lugares donde abren las cadenas de esta ciudad");
        if (!x.gimnasios.length) x.pro.push("Ningún gimnasio registrado a menos de 1,5 km"); else if (x.gimnasios.length >= 5) x.contra.push(x.gimnasios.length + " gimnasios a menos de 1,5 km");
        if (x.avenida && x.avenida.m <= 200) x.pro.push("Sobre o al lado de " + x.avenida.n); else x.contra.push("Sin avenida importante a menos de 200 m");
        if (x.propia && x.propia.m < 1800) x.contra.push("A " + (x.propia.m / 1000).toFixed(1).replace(".", ",") + " km de nuestra sucursal " + x.propia.n + ": se sacarían clientes");
        return x;
    }
    /* Prueba con lo nuestro: la nota de cada sucursal propia (sin castigarla por ser nuestra) contra lo que vende. */
    function probarPropias(A, modo, ventas) {
        var v = puntuar(A, modo, true), o = A.urb.map(function (i) { return v[i]; }).sort(function (a, b) { return a - b; });
        var l = A.propias.map(function (p) { var z = v[celdaDe(A.g, p.lat, p.lon)], b = 0; while (b < o.length && o[b] < z) b++; return { n: p.n, nota: Math.round(z), mejorQue: Math.round(b / o.length * 100), venta: ventas ? ventas[norm(p.n)] || null : null }; }).sort(function (a, b) { return b.nota - a.nota; });
        var c = l.filter(function (x) { return x.venta > 0; });
        return { lista: l, relacion: relacion(c.map(function (x) { return x.nota; }), c.map(function (x) { return x.venta; })), con: c.length };
    }
    function pedidoOSM(g) {
        var T = "supermarket|mall|department_store|convenience|electronics|doityourself|hardware|clothes|shoes|sports|furniture|chemist";
        return "[out:json][timeout:80][bbox:" + [g.sur, g.o0, g.n0, g.este].map(function (x) { return x.toFixed(4); }).join(",") + "];" +
            '(nwr[leisure=fitness_centre];nwr[amenity=gym];nwr[leisure=sports_centre][sport~"fitness|crossfit|calisthenics"];nwr[shop~"^(' + T + ')$"];nwr[amenity~"^(fast_food|cafe|pharmacy|bank|fuel|restaurant|cinema|school|college|university|hospital|clinic)$"];);out center tags qt;' +
            'node[place~"^(suburb|quarter|neighbourhood)$"][name];out body qt;way[highway~"^(trunk|primary|secondary|tertiary)$"];out tags geom qt;nwr[shop][shop!~"^(' + T + ')$"];out ids center qt;';
    }
    function pedidoPoblacion(g) {
        var w = Math.min(2000, Math.round((g.este - g.o0) / 0.000833333)), h = Math.min(2000, Math.round((g.n0 - g.sur) / 0.000833333));
        return "https://worldpop.arcgis.com/arcgis/rest/services/WorldPop_Total_Population_100m/ImageServer/exportImage?bbox=" + [g.o0, g.sur, g.este, g.n0].map(function (x) { return x.toFixed(6); }).join(",") + "&bboxSR=4326&imageSR=4326&size=" + w + "," + h + "&format=tiff&pixelType=F32&interpolation=RSP_NearestNeighbor&compression=None&time=1577836800000&f=image";
    }
    var API = { CELDA: CELDA, MODOS: MODOS, PARTES: PARTES, norm: norm, malla: malla, celdaDe: celdaDe, centro: centro, metros: metros, leerTiff: leerTiff, poblacion: poblacion, lugares: lugares, medir: medir, puntuar: puntuar, mejores: mejores, ficha: ficha, probarPropias: probarPropias, pedidoOSM: pedidoOSM, pedidoPoblacion: pedidoPoblacion, acierto: acierto, relacion: relacion, aprender: aprender, aplicar: aplicar };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.CIUDADES_LOGICA = API;
})(this);
