/* =====================================================================================================
   GPS de zonas · el cálculo (sin pantalla). Se prueba en pruebas/gps.test.js. Bolivia y Paraguay, el mismo.
   Las rutas se calculan acá, en el teléfono, con las calles de OpenStreetMap: sin servicio pago, sin tráfico y sin señal.
   1. compactar(): respuesta de OpenStreetMap → archivo chico de calles (dashboard/calles/<ciudad>.json).
   2. armarRed(): archivo → red de cuadras con su sentido, velocidad típica y giros prohibidos.
   3. tramosDe(): la parte de la avenida que se recorre en cada zona (no alcanza con llegar al punto).
   4. planear(): el mejor orden y sentido, evitando volver por la misma avenida.
   5. avanzar(): con cada posición del GPS dice dónde va, qué giro viene y si se salió de la ruta.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    /* Tipo de calle → velocidad típica en ciudad (km/h). Con semáforos y esquinas aparte. */
    var TIPOS = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "link"], KMH = [70, 48, 38, 34, 29, 22, 20, 10, 28];
    var MAX_ZONAS = 12, VUELTA_U = 120, FUERA_M = 45;
    var rad = Math.PI / 180;
    function norm(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^(avenida|avda?|av)\.?\s+/, "").replace(/[^a-z0-9ñ]+/g, " ").trim(); }
    function metros(a, b, c, d) { var k = Math.cos((a + c) * rad / 2) * 111320; return Math.hypot((a - c) * 111320, (b - d) * k); }
    function rumbo(a, b, c, d) { return (Math.atan2((d - b) * Math.cos((a + c) * rad / 2), c - a) / rad + 360) % 360; }
    /* Diferencia de rumbo: negativo a la izquierda, positivo a la derecha (−180 a 180). */
    function giro(a, b) { return ((b - a) % 360 + 540) % 360 - 180; }

    /* ---------- calles ---------- */
    function pedidoCalles(s, o, n, e) {
        return "[out:json][timeout:90][bbox:" + [s, o, n, e].map(function (x) { return x.toFixed(4); }).join(",") + '];way[highway~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street)(_link)?$"]->.w;.w out body qt;node(w.w);out skel qt;relation[type=restriction](bw.w);out body qt;';
    }
    function compactar(osm, fecha, caja) {
        var N = {}, usados = {}, W = [], R = [], nombres = [], iN = {}, ids = [], iW = {}, uso = {};
        osm.elements.forEach(function (e) { if (e.type === "node") N[e.id] = e; });
        osm.elements.forEach(function (e) {
            if (e.type !== "way" || !e.nodes) return;
            var t = e.tags || {}, h = String(t.highway || ""), link = /_link$/.test(h), c = TIPOS.indexOf(link ? "link" : h), ac = t.motor_vehicle || t.vehicle || t.access || "", l = e.nodes.filter(function (q) { return N[q]; });
            if (c < 0 || l.length < 2 || /^(no|private|customers|delivery|permit|agricultural|forestry)$/.test(ac)) return;
            var rot = /^(roundabout|circular)$/.test(t.junction || ""), ow = t.oneway || "", s = ow === "-1" || ow === "reverse" ? 2 : /^(yes|true|1)$/.test(ow) || (rot && ow !== "no") || (h === "motorway" && ow !== "no") ? 1 : 0, nom = String(t.name || t.ref || "").slice(0, 80);
            if (!(nom in iN)) { iN[nom] = nombres.length; nombres.push(nom); }
            iW[e.id] = W.length; W.push([c, s + (rot ? 4 : 0), iN[nom], l]); l.forEach(function (q) { uso[q] = (uso[q] || 0) + 1; });
        });
        /* Se sacan los puntos que no cambian el dibujo (menos de 3 m de desvío) y no son esquina. */
        W.forEach(function (w) {
            var l = w[3], o = [l[0]], a = N[l[0]];
            for (var i = 1; i < l.length - 1; i++) { var p = N[l[i]], b = N[l[i + 1]], k = Math.cos(p.lat * rad), dx = (b.lon - a.lon) * k, dy = b.lat - a.lat, L = Math.hypot(dx, dy) || 1e-9, d = Math.abs((p.lon - a.lon) * k * dy - (p.lat - a.lat) * dx) / L * 111320; if (uso[l[i]] > 1 || d > 3) { o.push(l[i]); a = p; } }
            o.push(l[l.length - 1]); w[3] = o; o.forEach(function (q) { if (!(q in usados)) { usados[q] = ids.length; ids.push(q); } });
        });
        osm.elements.forEach(function (e) {
            if (e.type !== "relation") return; var t = e.tags || {}, k = String(t["restriction:motorcar"] || t.restriction || ""), f = null, v = null, a = null; if (!/^(no|only)_/.test(k) || /motorcar/.test(t.except || "")) return;
            (e.members || []).forEach(function (m) { if (m.role === "from") f = m.ref; else if (m.role === "to") a = m.ref; else if (m.role === "via" && m.type === "node") v = m.ref; });
            if (f in iW && a in iW && v in usados) R.push([iW[f], usados[v], iW[a], /^only/.test(k) ? 1 : 0]);
        });
        var P = [], x = 0, y = 0; ids.forEach(function (q) { var la = Math.round(N[q].lat * 1e5), lo = Math.round(N[q].lon * 1e5); P.push(la - x, lo - y); x = la; y = lo; });
        return { v: 1, f: fecha || "", b: caja || null, n: nombres, p: P, w: W.map(function (w) { var z = 0; return [w[0], w[1], w[2]].concat(w[3].map(function (q) { var i = usados[q], r = i - z; z = i; return r; })); }), r: R };
    }

    /* Red: cada cuadra (de esquina a esquina) en cada sentido permitido es un «arco». */
    function armarRed(d) {
        var np = d.p.length / 2, la = new Float64Array(np), lo = new Float64Array(np), x = 0, y = 0, i, uso = new Uint16Array(np), vias = [];
        for (i = 0; i < np; i++) { x += d.p[i * 2]; y += d.p[i * 2 + 1]; la[i] = x / 1e5; lo[i] = y / 1e5; }
        d.w.forEach(function (w) { var z = 0, l = w.slice(3).map(function (q) { z += q; return z; }); vias.push(l); l.forEach(function (q, k) { uso[q] += k === 0 || k === l.length - 1 ? 2 : 1; }); });
        var G = { la: la, lo: lo, nom: d.n, clave: d.n.map(norm), A: [], sale: {}, entra: {}, caja: d.b, fecha: d.f };
        function arco(l, w, k) { var m = 0; for (var j = 1; j < l.length; j++) m += metros(la[l[j - 1]], lo[l[j - 1]], la[l[j]], lo[l[j]]); var e = { i: G.A.length, a: l[0], b: l[l.length - 1], l: l, m: m, s: m / (KMH[w[0]] / 3.6), c: w[0], n: w[2], rot: !!(w[1] & 4), w: k, rev: -1, h0: rumbo(la[l[0]], lo[l[0]], la[l[1]], lo[l[1]]), h1: rumbo(la[l[l.length - 2]], lo[l[l.length - 2]], la[l[l.length - 1]], lo[l[l.length - 1]]) }; G.A.push(e); (G.sale[e.a] = G.sale[e.a] || []).push(e.i); (G.entra[e.b] = G.entra[e.b] || []).push(e.i); return e; }
        d.w.forEach(function (w, k) {
            var l = vias[k], ini = 0, s = w[1] & 3;
            for (var j = 1; j < l.length; j++) if (uso[l[j]] > 1) {
                var t = l.slice(ini, j + 1); ini = j; if (t.length < 2 || (t.length === 2 && t[0] === t[1])) continue;
                var f = s !== 2 ? arco(t, w, k) : null, r = s !== 1 ? arco(t.slice().reverse(), w, k) : null; if (f && r) { f.rev = r.i; r.rev = f.i; }
            }
        });
        G.no = {}; G.solo = {}; d.r.forEach(function (r) { var k = r[0] + "_" + r[1]; if (r[3]) G.solo[k] = r[2]; else G.no[k + "_" + r[2]] = 1; });
        conectar(G); cuadricula(G); return G;
    }
    /* Deja solo lo que está unido con el resto: así nunca engancha una callecita de la que no se puede salir. */
    function conectar(G) {
        function recorre(ini, sale) { var v = new Uint8Array(G.A.length), p = [ini], n = 0; v[ini] = 1; while (p.length) { var e = G.A[p.pop()]; n++; ((sale ? G.sale[e.b] : G.entra[e.a]) || []).forEach(function (q) { if (!v[q]) { v[q] = 1; p.push(q); } }); } return { v: v, n: n }; }
        var mejor = null, orden = G.A.slice().sort(function (a, b) { return a.c - b.c || b.m - a.m; });
        for (var k = 0; k < Math.min(6, orden.length); k++) { var i = orden[Math.floor(k * orden.length / 12)].i, a = recorre(i, true), b = recorre(i, false), n = 0, v = a.v.map(function (x, q) { var y = x && b.v[q] ? 1 : 0; n += y; return y; }); if (!mejor || n > mejor.n) mejor = { v: v, n: n }; if (n > G.A.length * 0.6) break; }
        G.ok = mejor ? mejor.v : new Uint8Array(0);
    }
    var CUAD = 0.0025;
    function cuadricula(G) { G.q = {}; G.A.forEach(function (e) { if (!G.ok[e.i]) return; var v = {}; for (var j = 1; j < e.l.length; j++) { var a = e.l[j - 1], b = e.l[j], n = Math.max(1, Math.ceil(Math.max(Math.abs(G.la[a] - G.la[b]), Math.abs(G.lo[a] - G.lo[b])) / CUAD)); for (var t = 0; t <= n; t++) { var k = Math.floor((G.la[a] + (G.la[b] - G.la[a]) * t / n) / CUAD) + "_" + Math.floor((G.lo[a] + (G.lo[b] - G.lo[a]) * t / n) / CUAD); if (!v[k]) { v[k] = 1; (G.q[k] = G.q[k] || []).push(e.i); } } } }); }
    /* Punto más cercano de un arco: distancia y metros recorridos desde su inicio. */
    function enArco(G, e, la, lo) {
        var k = Math.cos(la * rad) * 111320, mejor = null, ac = 0;
        for (var j = 1; j < e.l.length; j++) { var a = e.l[j - 1], b = e.l[j], ax = (G.lo[a] - lo) * k, ay = (G.la[a] - la) * 111320, dx = (G.lo[b] - G.lo[a]) * k, dy = (G.la[b] - G.la[a]) * 111320, L = Math.hypot(dx, dy), t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (L * L))) : 0, d = Math.hypot(ax + t * dx, ay + t * dy); if (!mejor || d < mejor.d) mejor = { d: d, x: ac + t * L, h: rumbo(G.la[a], G.lo[a], G.la[b], G.lo[b]) }; ac += L; }
        return mejor;
    }
    /* Arcos cercanos a un punto, del más cerca al más lejos. filtro(e) opcional. */
    function cerca(G, la, lo, max, filtro) {
        var r = Math.ceil(max / 111320 / CUAD) + 1, ci = Math.floor(la / CUAD), cj = Math.floor(lo / CUAD), v = {}, o = [];
        for (var i = -r; i <= r; i++) for (var j = -r - 1; j <= r + 1; j++) (G.q[(ci + i) + "_" + (cj + j)] || []).forEach(function (q) { if (v[q]) return; v[q] = 1; var e = G.A[q]; if (filtro && !filtro(e)) return; var p = enArco(G, e, la, lo); if (p.d <= max) o.push({ e: q, d: p.d, x: p.x, h: p.h }); });
        return o.sort(function (a, b) { return a.d - b.d; });
    }

    /* ---------- camino más rápido ---------- */
    function costoGiro(G, e, f) {
        if (G.no[e.w + "_" + e.b + "_" + f.w]) return Infinity; var so = G.solo[e.w + "_" + e.b]; if (so != null && so !== f.w) return Infinity;
        if (f.i === e.rev) return VUELTA_U; var g = giro(e.h1, f.h0), a = Math.abs(g); return 1.5 + (a < 40 ? 0 : (g < 0 ? 8 : 4) + (a > 150 ? 25 : 0));
    }
    function monticulo() {
        var K = [], V = []; return { n: function () { return K.length; }, pon: function (k, v) { var i = K.length; K.push(k); V.push(v); while (i) { var p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }, saca: function () { var k = K[0], v = V[0], uk = K.pop(), uv = V.pop(), n = K.length, i = 0; if (n) { for (;;) { var h = 2 * i + 1; if (h >= n) break; if (h + 1 < n && K[h + 1] < K[h]) h++; if (K[h] >= uk) break; K[i] = K[h]; V[i] = V[h]; i = h; } K[i] = uk; V[i] = uv; } return [k, v]; } };
    }
    /* Desde varios puntos de salida [{e,x,c}] a varios de llegada [{e,x}]. Devuelve por llegada {s, arcos} o null. `caro` = nombres que conviene no repetir. */
    function caminos(G, salidas, llegadas, caro) {
        var n = G.A.length, D = new Float64Array(n).fill(Infinity), P = new Int32Array(n).fill(-1), H = monticulo(), falta = {}, res = llegadas.map(function () { return null; }), q = 0, hecho = new Uint8Array(n);
        function dur(e) { return caro && caro[e.n] ? e.s * 1.3 : e.s; }
        llegadas.forEach(function (t, k) { (falta[t.e] = falta[t.e] || []).push(k); q++; });
        salidas.forEach(function (s, si) {
            var e = G.A[s.e], c = s.c || 0;
            llegadas.forEach(function (t, k) { if (t.e === s.e && t.x >= s.x - 1) { var v = c + e.s * Math.max(0, t.x - s.x) / (e.m || 1); if (!res[k] || v < res[k].s) res[k] = { s: v, arcos: [s.e], directo: true }; } });
            (G.sale[e.b] || []).forEach(function (f) { if (!G.ok[f]) return; var v = c + dur(e) * (1 - s.x / (e.m || 1)) + costoGiro(G, e, G.A[f]); if (v < D[f]) { D[f] = v; P[f] = -2 - si; H.pon(v, f); } });
        });
        while (H.n() && q) {
            var t = H.saca(), i = t[1]; if (hecho[i]) continue; hecho[i] = 1; var e = G.A[i];
            if (falta[i]) { falta[i].forEach(function (k) { var v = D[i] + e.s * llegadas[k].x / (e.m || 1); if (!res[k] || v < res[k].s) { var l = [], j = i; while (j >= 0) { l.push(j); j = P[j]; } l.push(salidas[-2 - j].e); res[k] = { s: v, arcos: l.reverse() }; } q--; }); delete falta[i]; }
            var b = D[i] + dur(e), S = G.sale[e.b] || []; for (var z = 0; z < S.length; z++) { var f = S[z]; if (hecho[f] || !G.ok[f]) continue; var v2 = b + costoGiro(G, e, G.A[f]); if (v2 < D[f]) { D[f] = v2; P[f] = i; H.pon(v2, f); } }
        }
        return res;
    }

    /* ---------- recorrer la avenida ---------- */
    /* Sigue la misma avenida hacia adelante o atrás; si una rotonda o un cruce le corta el nombre, salta hasta 150 m. */
    function seguir(G, ini, adelante, clave, hasta) {
        var l = [], m = 0, act = ini, v = {}; v[ini] = 1;
        while (m < hasta) {
            var mejor = null, pila = [{ e: act, l: [], m: 0 }], n = 0;
            while (pila.length && !mejor && n++ < 60) {
                var p = pila.shift(), E = G.A[p.e], op = [];
                ((adelante ? G.sale[E.b] : G.entra[E.a]) || []).forEach(function (q) {
                    var F = G.A[q]; if (!G.ok[q] || v[q] || q === E.rev || v[F.rev] || (adelante ? costoGiro(G, E, F) : costoGiro(G, F, E)) === Infinity) return; var g = Math.abs(adelante ? giro(E.h1, F.h0) : giro(F.h1, E.h0)), ref = Math.abs(adelante ? giro(G.A[act].h1, F.h1) : giro(F.h0, G.A[act].h0));
                    if (G.clave[F.n] === clave && g < (p.l.length || F.rot || E.rot ? 100 : 65) && (!p.l.length || ref < 75)) op.push({ q: q, g: g }); else if (p.l.length < 4 && p.m + F.m < 150 && g < 100) pila.push({ e: q, l: p.l.concat(q), m: p.m + F.m });
                });
                if (op.length) { op.sort(function (a, b) { return a.g - b.g; }); mejor = { l: p.l.concat(op[0].q) }; }
            }
            if (!mejor) break; mejor.l.forEach(function (q) { v[q] = 1; l.push(q); m += G.A[q].m; }); act = mejor.l[mejor.l.length - 1];
        }
        return { l: l, m: m };
    }
    /* Las formas de recorrer la avenida de una zona (una por sentido). z: {lat, lon, avenida:{n}}. largo: metros en total. */
    function tramosDe(G, z, largo) {
        var clave = z.avenida && norm(z.avenida.n), c = clave ? cerca(G, z.lat, z.lon, 900, function (e) { return G.clave[e.n] === clave; }) : [];
        if (!c.length) { c = cerca(G, z.lat, z.lon, 700, function (e) { return e.c <= 4 && !e.rot; }); if (!c.length) c = cerca(G, z.lat, z.lon, 700, function (e) { return !e.rot; }); if (!c.length) return []; clave = G.clave[G.A[c[0].e].n]; }
        var s1 = c[0], s2 = c.filter(function (q) { return q.d < s1.d + 90 && Math.abs(giro(s1.h, q.h)) > 120 && G.clave[G.A[q.e].n] === clave; })[0], o = [];
        [s1, s2].forEach(function (s) {
            if (!s) return; var e = G.A[s.e], mitad = largo / 2;
            if (!largo || !clave) { o.push({ arcos: [s.e], x0: s.x, x1: s.x, m: 0, n: e.n }); return; }
            var ad = e.m - s.x < mitad ? seguir(G, s.e, true, clave, mitad - (e.m - s.x)) : { l: [], m: 0 }, at = s.x < mitad ? seguir(G, s.e, false, clave, mitad - s.x) : { l: [], m: 0 }, l = at.l.slice().reverse().concat([s.e], ad.l);
            var x0 = Math.max(0, s.x + at.m - mitad), x1 = G.A[l[l.length - 1]].m - Math.max(0, e.m - s.x + ad.m - mitad), m = at.m + e.m + ad.m - x0 - (G.A[l[l.length - 1]].m - x1);
            o.push({ arcos: l, x0: x0, x1: x1, m: m, n: e.n });
        });
        return o;
    }

    /* ---------- orden de las zonas ---------- */
    /* desde: [{e,x,c}] o null (empieza en la mejor). zonas: [{t:[tramos]}]. fijo: respeta el orden dado. Devuelve {orden:[{z,t}], enlaces:[[arcos]], s}. */
    function planear(G, desde, zonas, fijo) {
        var V = [], nz = zonas.length, caro = {}; if (!nz || nz > MAX_ZONAS) return null;
        zonas.forEach(function (z, i) { z.t.forEach(function (t, k) { V.push({ z: i, t: k, x: t }); if (t.m) G.clave.forEach(function (c, j) { if (c && c === G.clave[t.n]) caro[j] = 1; }); }); });
        var ent = V.map(function (v) { return { e: v.x.arcos[0], x: v.x.x0 }; }), ini = desde ? caminos(G, desde, ent, caro) : null, C = V.map(function (v) { return caminos(G, [{ e: v.x.arcos[v.x.arcos.length - 1], x: v.x.x1 }], ent, caro); });
        var n = V.length, tot = 1 << nz, D = new Float64Array(tot * n).fill(Infinity), P = new Int16Array(tot * n).fill(-1), i, m, u;
        for (i = 0; i < n; i++) if (!fijo || V[i].z === 0) { var c0 = ini ? (ini[i] ? ini[i].s : Infinity) : 0; D[(1 << V[i].z) * n + i] = c0; }
        for (m = 1; m < tot; m++) { var k = 0, mm = m; while (mm) { k += mm & 1; mm >>= 1; } for (i = 0; i < n; i++) { var d = D[m * n + i]; if (d === Infinity) continue; for (u = 0; u < n; u++) { var b = 1 << V[u].z; if (m & b || (fijo && V[u].z !== k) || !C[i][u]) continue; var v = d + C[i][u].s, q = (m | b) * n + u; if (v < D[q]) { D[q] = v; P[q] = i; } } } }
        var f = tot - 1, e = -1; for (i = 0; i < n; i++) if (D[f * n + i] < Infinity && (e < 0 || D[f * n + i] < D[f * n + e])) e = i; if (e < 0) return null;
        var o = [], s = D[f * n + e]; m = f; while (e >= 0) { o.push(e); var pr = P[m * n + e]; m ^= 1 << V[e].z; e = pr; } o.reverse();
        return { orden: o.map(function (q) { return { z: V[q].z, t: V[q].x }; }), enlaces: o.map(function (q, j) { return j ? C[o[j - 1]][q] : ini ? ini[q] : null; }), s: s };
    }

    /* ---------- la ruta lista para manejar ---------- */
    /* Une enlaces y avenidas en una sola línea. P: puntos con metros acumulados; Z: inicio y fin de cada zona; M: maniobras. */
    function ruta(G, plan, desde) {
        var R = { la: [], lo: [], m: [], arco: [], Z: [], M: [], s: 0 }, sec = [];
        function suma(i, x0, x1, zona) {
            var e = G.A[i], ac = 0, ult = sec[sec.length - 1]; if (x1 - x0 < 0.5 && !(x1 === x0 && !R.la.length)) return;
            if (ult && ult.e === i && Math.abs(ult.x1 - x0) < 1.5) ult.x1 = x1; else sec.push({ e: i, x0: x0, x1: x1, m0: R.m.length ? R.m[R.m.length - 1] : 0 }); R.s += e.s * (x1 - x0) / (e.m || 1);
            function pon(la, lo) { var n = R.la.length, d = n ? metros(R.la[n - 1], R.lo[n - 1], la, lo) : 0; if (n && d < 0.3) return; R.la.push(la); R.lo.push(lo); R.m.push(n ? R.m[n - 1] + d : 0); R.arco.push(i); }
            for (var j = 1; j < e.l.length; j++) { var a = e.l[j - 1], b = e.l[j], L = metros(G.la[a], G.lo[a], G.la[b], G.lo[b]), t0 = Math.max(0, Math.min(1, (x0 - ac) / (L || 1))), t1 = Math.max(0, Math.min(1, (x1 - ac) / (L || 1))); if (x1 >= ac && x0 <= ac + L) { pon(G.la[a] + (G.la[b] - G.la[a]) * t0, G.lo[a] + (G.lo[b] - G.lo[a]) * t0); pon(G.la[a] + (G.la[b] - G.la[a]) * t1, G.lo[a] + (G.lo[b] - G.lo[a]) * t1); } ac += L; }
        }
        function fin() { return R.m.length ? R.m[R.m.length - 1] : 0; }
        plan.orden.forEach(function (o, k) {
            var t = o.t, en = plan.enlaces[k];
            if (en) { var ini = k ? plan.orden[k - 1].t.x1 : ((desde || []).filter(function (d) { return d.e === en.arcos[0]; })[0] || { x: 0 }).x, l = en.arcos; if (en.directo) suma(l[0], ini, t.x0); else l.forEach(function (q, j) { suma(q, j ? 0 : ini, j === l.length - 1 ? t.x0 : G.A[q].m); }); }
            var z = { z: o.z, a: fin(), n: G.nom[t.n] }; t.arcos.forEach(function (q, j) { suma(q, j ? 0 : t.x0, j === t.arcos.length - 1 ? t.x1 : G.A[q].m); }); z.b = fin(); R.Z.push(z);
        });
        R.total = fin(); maniobras(G, R, sec); return R;
    }
    function maniobras(G, R, sec) {
        var i = 1;
        while (i < sec.length) {
            var a = G.A[sec[i - 1].e], b = G.A[sec[i].e], m = sec[i].m0;
            if (b.rot && !a.rot) { /* Rotonda: se cuentan las salidas hasta la que hay que tomar. */
                var j = i, sal = 0; while (j < sec.length && G.A[sec[j].e].rot) { sal += (G.sale[G.A[sec[j].e].b] || []).some(function (q) { return !G.A[q].rot; }) ? 1 : 0; j++; }
                if (j < sec.length) { var f = G.A[sec[j].e], gr = giro(a.h1, f.h0); R.M.push({ m: m, t: "rotonda", s: Math.max(1, sal), n: G.nom[f.n], g: gr, recto: Math.abs(gr) < 50 && G.clave[f.n] === G.clave[a.n] }); } i = j + 1; continue;
            }
            var g = giro(a.h1, b.h0), x = Math.abs(g), ops = (G.sale[a.b] || []).filter(function (q) { return q !== a.rev; }).length, otra = G.clave[a.n] !== G.clave[b.n];
            if (b.i === a.rev) R.M.push({ m: m, t: "u", n: G.nom[b.n], g: 180 });
            else if (ops > 1 && (x >= 45 || (x >= 20 && otra && ops > 1))) R.M.push({ m: m, t: x >= 150 ? "u" : x >= 45 ? (g < 0 ? "izq" : "der") : g < 0 ? "leve-izq" : "leve-der", n: G.nom[b.n], g: g });
            i++;
        }
        /* Dos giros pegados al mismo lado (cruzar un separador central) son una vuelta en U. */
        for (i = R.M.length - 1; i > 0; i--) { var p = R.M[i - 1], q = R.M[i]; if (q.m - p.m < 35 && p.t === "izq" && q.t === "izq" && Math.abs(p.g + q.g) > 150) { p.t = "u"; p.n = q.n; p.g = 180; R.M.splice(i, 1); } }
        R.M.push({ m: R.total, t: "fin", n: "", g: 0 });
    }
    var TXT = { izq: "girá a la izquierda", der: "girá a la derecha", "leve-izq": "mantenete a la izquierda", "leve-der": "mantenete a la derecha", u: "pegá la vuelta", fin: "terminás el recorrido" }, ORD = ["", "primera", "segunda", "tercera", "cuarta", "quinta", "sexta", "séptima", "octava"];
    function texto(x) { if (x.recto) return "en la rotonda, seguí derecho por " + (x.n || "la misma calle"); var n = x.n ? (x.t === "rotonda" ? " hacia " : x.t.indexOf("leve") === 0 ? " hacia " : " en ") + x.n : ""; return (x.t === "rotonda" ? "en la rotonda, tomá la " + (ORD[x.s] || x.s + ".ª") + " salida" : TXT[x.t]) + (x.t === "u" && x.n ? " por " + x.n : n); }
    function decir(m) { return m >= 950 ? (m / 1000).toFixed(1).replace(".", ",").replace(",0", "") + (m < 1050 ? " kilómetro" : " kilómetros") : Math.max(50, Math.round(m / 50) * 50) + " metros"; }

    /* ---------- manejando ---------- */
    function nuevoViaje(R) { return { R: R, i: 0, m: 0, fuera: 0, dicho: {}, listo: false }; }
    /* p: {lat, lon, prec, vel (m/s), rumbo|null}. Cambia el viaje y devuelve lo que pasa: {m, d, lat, lon, h, fuera, man, falta, zona, entra, sale, voz[]}. */
    function avanzar(V, p) {
        var R = V.R, mejor = null, tol = FUERA_M + Math.min(40, (p.prec || 0) * 0.6), k = Math.cos(p.lat * rad) * 111320;
        function busca(de, a) {
            for (var i = Math.max(1, de); i < R.la.length; i++) {
                if (R.m[i] < V.m - 60) continue; if (R.m[i - 1] > a) break; var ax = (R.lo[i - 1] - p.lon) * k, ay = (R.la[i - 1] - p.lat) * 111320, dx = (R.lo[i] - R.lo[i - 1]) * k, dy = (R.la[i] - R.la[i - 1]) * 111320, L = Math.hypot(dx, dy), t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (L * L))) : 0, d = Math.hypot(ax + t * dx, ay + t * dy), h = rumbo(R.la[i - 1], R.lo[i - 1], R.la[i], R.lo[i]), m = R.m[i - 1] + t * (R.m[i] - R.m[i - 1]);
                /* A igual distancia gana lo que va en el mismo sentido y lo más próximo en la ruta. */
                var costo = d + (p.rumbo != null && p.vel > 2 && Math.abs(giro(p.rumbo, h)) > 90 ? 40 : 0) + Math.abs(m - V.m) * 0.03; if (!mejor || costo < mejor.c) mejor = { c: costo, d: d, m: m, i: i, h: h, lat: R.la[i - 1] + (R.la[i] - R.la[i - 1]) * t, lon: R.lo[i - 1] + (R.lo[i] - R.lo[i - 1]) * t };
            }
        }
        busca(V.i - 20, V.m + Math.max(250, (p.vel || 0) * 12)); if (!mejor || mejor.d > tol) { mejor = null; busca(1, V.m + 900); }
        var contra = mejor && p.rumbo != null && p.vel > 3 && Math.abs(giro(p.rumbo, mejor.h)) > 130, bien = mejor && mejor.d <= tol && !contra, antes = V.m;
        if (bien) { V.fuera = 0; V.m = Math.max(mejor.m, V.m - 15); V.i = mejor.i; } else V.fuera++;
        var man = R.M.filter(function (x) { return x.m > V.m + 4; })[0] || R.M[R.M.length - 1], zona = R.Z.filter(function (z) { return V.m >= z.a - 1 && V.m < z.b - 8; })[0] || null, o = { m: V.m, d: mejor ? mejor.d : Infinity, lat: bien ? mejor.lat : p.lat, lon: bien ? mejor.lon : p.lon, h: bien ? mejor.h : p.rumbo, fuera: V.fuera, man: man, falta: man.m - V.m, zona: zona, entra: null, sale: [], voz: [] };
        if (!bien) return o;
        R.Z.forEach(function (z) { if (!z.entro && V.m >= z.a - 1) { z.entro = true; if (V.m < z.b) o.entra = z; } if (!z.salio && V.m >= z.b - 8 && z.b >= antes - 60) { z.salio = true; o.sale.push(z); } });
        /* La voz avisa dos veces: lejos (unos 300 m) y justo antes, según la velocidad. */
        var v = Math.max(5, p.vel || 0), id = R.M.indexOf(man), sig = R.M[id + 1], cortos = sig && sig.t !== "fin" && sig.m - man.m < 90 ? ", y enseguida " + texto(sig) : "";
        if (man.t === "fin") { if (o.falta < 25 && !V.listo) { V.listo = true; o.voz.push("Terminaste el recorrido."); } }
        else if (o.falta <= Math.max(45, v * 6)) { if (V.dicho[id] !== 2) { V.dicho[id] = 2; o.voz.push("Ahora " + texto(man) + cortos + "."); } }
        else if (o.falta <= Math.max(220, v * 24) && !V.dicho[id]) { V.dicho[id] = 1; o.voz.push("En " + decir(o.falta) + ", " + texto(man) + "."); }
        return o;
    }
    /* Puntos de la ruta entre dos distancias, para dibujar. */
    function parte(R, a, b) { var o = [], i; function en(m) { for (var j = 1; j < R.m.length; j++) if (R.m[j] >= m) { var t = (m - R.m[j - 1]) / ((R.m[j] - R.m[j - 1]) || 1); t = Math.max(0, Math.min(1, t)); return [R.la[j - 1] + (R.la[j] - R.la[j - 1]) * t, R.lo[j - 1] + (R.lo[j] - R.lo[j - 1]) * t]; } return [R.la[R.la.length - 1], R.lo[R.lo.length - 1]]; } if (!R.la.length) return o; o.push(en(a)); for (i = 0; i < R.m.length; i++) if (R.m[i] > a && R.m[i] < b) o.push([R.la[i], R.lo[i]]); o.push(en(b)); return o; }

    /* ---------- el radio ---------- */
    /* Lo que hay a la redonda: gente (estimación por cuadros de 250 m), cadenas grandes, gimnasios y nuestra sucursal más cercana. */
    function radio(C, A, la, lo, R) {
        var i = C.celdaDe(A.g, la, lo), n = A.g.n, c = { lat: la, lon: lo }, gente = 0; if (i < 0) return null; var k = Math.ceil(R / C.CELDA) + 1, f = Math.floor(i / n), q = i % n, S = 5;
        for (var a = -k; a <= k; a++) for (var b = -k; b <= k; b++) { var y = f + a, x = q + b; if (y < 0 || x < 0 || y >= n || x >= n || !A.pob[y * n + x]) continue; var z = C.centro(A.g, y * n + x), d = C.metros(c, z); if (d > R + 180) continue; var den = 1; if (d > R - 180) { den = 0; for (var u = 0; u < S; u++) for (var w = 0; w < S; w++) if (C.metros(c, { lat: z.lat + ((u + 0.5) / S - 0.5) * A.g.dla, lon: z.lon + ((w + 0.5) / S - 0.5) * A.g.dlo }) <= R) den += 1 / (S * S); } gente += A.pob[y * n + x] * den; }
        function adentro(l) { return l.map(function (t) { return { n: t.n, tipo: t.tipo, lat: t.lat, lon: t.lon, m: Math.round(C.metros(c, t)) }; }).filter(function (t) { return t.m <= R; }).sort(function (s, t) { return s.m - t.m; }); }
        return { gente: gente < 1000 ? Math.round(gente / 10) * 10 : Math.round(gente / 100) * 100, cadenas: adentro(A.L.cadenas.filter(function (t) { return t.p >= 0.8; })), gimnasios: adentro(A.L.gimnasios), propia: A.propias.map(function (t) { return { n: t.n, m: Math.round(C.metros(c, t)) }; }).sort(function (s, t) { return s.m - t.m; })[0] || null };
    }

    /* ---------- locales anotados ---------- */
    /* Ordena los locales por lo que conviene: nota de la zona y precio por metro (en dólares). tc: moneda local por dólar. */
    function comparar(l, tc) {
        return l.map(function (x) { var usd = x.precio > 0 ? (x.moneda === "USD" ? x.precio : tc > 0 ? x.precio / tc : null) : null; return Object.assign({}, x, { usd: usd, usdM2: usd && x.m2 > 0 ? usd / x.m2 : null }); }).sort(function (a, b) { return (b.nota || 0) - (a.nota || 0) || (a.usdM2 || 1e9) - (b.usdM2 || 1e9); });
    }
    var API = { TIPOS: TIPOS, MAX_ZONAS: MAX_ZONAS, norm: norm, metros: metros, rumbo: rumbo, giro: giro, pedidoCalles: pedidoCalles, compactar: compactar, armarRed: armarRed, cerca: cerca, caminos: caminos, tramosDe: tramosDe, planear: planear, ruta: ruta, texto: texto, decir: decir, nuevoViaje: nuevoViaje, avanzar: avanzar, parte: parte, radio: radio, comparar: comparar };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.GPS_LOGICA = API;
})(this);
