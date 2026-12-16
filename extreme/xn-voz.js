/* =====================================================================================================
   Extreme Nutrition · lectura del dictado (lógica pura, sin pantalla), probada en pruebas/xn-voz.test.js.
   - leerProducto("proteína de 2 libras, marca Muscle Farm, sabor chocolate, nombre My Way")
       → { categoria: "Proteína", presentacion: "2 lb", marca: "Muscle Farm", sabor: "Chocolate", nombre: "My Way" }
   - separarProductos(texto): varios productos en un mismo dictado («siguiente», «otro producto», punto y coma o renglón).
   - leerCantidades("tengo 2 de My Way chocolate, 5 de Gold Standard vainilla vence marzo 2027 a 450")
       → [{ cantidad: 2, texto: "my way chocolate" }, { cantidad: 5, texto: "gold standard vainilla", vence: "2027-03-31", costo: 450 }]
   - buscarProducto(texto, productos): el producto que más se parece a lo dictado (con tolerancia a errores de la voz).
   - fechaVence("03/2027") → "2027-03-31" (sin día, el último del mes, como en los envases).
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    function norm(s) { return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim(); }
    function titulo(s) {
        var chicas = { de: 1, del: 1, y: 1, con: 1, la: 1, el: 1 };
        return String(s || "").trim().replace(/\s+/g, " ").split(" ").map(function (w, i) {
            if (!w) return w;
            if (i > 0 && chicas[w.toLowerCase()]) return w.toLowerCase();
            if (/^[A-Z0-9]{2,}$/.test(w)) return w;                 // siglas: BCAA, ISO, ZMA
            return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
        }).join(" ");
    }

    /* ---------- números dichos con palabras ---------- */
    var UNI = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
        once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
        veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26,
        veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70,
        ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500,
        seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900, mil: 1000, media: 0.5, medio: 0.5 };
    /* Número al comienzo de una lista de palabras: devuelve { valor, usadas } o null. Admite «2», «2,5», «veinte», «treinta y dos», «ciento veinte». */
    function numeroEn(pal, i) {
        var w = pal[i];
        if (w == null) return null;
        if (/^\d+([.,]\d+)?$/.test(w)) return { valor: Number(w.replace(",", ".")), usadas: 1 };
        if (!(w in UNI) || w === "media" || w === "medio") return null;
        var total = 0, actual = 0, j = i;
        while (j < pal.length) {
            var x = pal[j];
            if (x in UNI && x !== "media" && x !== "medio") {
                var v = UNI[x];
                if (v === 1000) { actual = (actual || 1) * 1000; total += actual; actual = 0; }
                else actual += v;
                j++;
            } else if (x === "y" && j > i && pal[j + 1] in UNI && UNI[pal[j + 1]] < 10) { j++; }
            else break;
        }
        return { valor: total + actual, usadas: j - i };
    }

    /* ---------- presentación: 2 lb, 5 lb, 1 kg, 60 caps, 120 tabs, 30 serv, 946 ml ---------- */
    var UNIDADES = [
        [/^(libras?|lbs?|lb)$/, "lb"], [/^(kilos?|kilogramos?|kg|kgs)$/, "kg"], [/^(gramos?|gr|grs|g)$/, "g"], [/^(onzas?|oz)$/, "oz"],
        [/^(capsulas?|caps?|capsula)$/, "caps"], [/^(tabletas?|tabs?|comprimidos?|pastillas?)$/, "tabs"], [/^(softgels?|perlas?)$/, "softgels"],
        [/^(servicios?|servings?|porciones?|servidas?|scoops?|medidas?)$/, "serv"], [/^(ml|mililitros?)$/, "ml"], [/^(litros?|lt|lts|l)$/, "L"]
    ];
    function unidad(w) { for (var k = 0; k < UNIDADES.length; k++) if (UNIDADES[k][0].test(w || "")) return UNIDADES[k][1]; return null; }
    function esUnidad(w) { return !!unidad(w); }

    var CATEGORIAS = [
        [/^(proteinas?|whey|isolatada?|isolate)$/, "Proteína"], [/^(ganador(es)?|gainer|mass|hipercalorico)$/, "Ganador de masa"],
        [/^(vitaminas?|multivitaminicos?|multivitaminas?)$/, "Vitaminas"], [/^(aminoacidos?|aminos?|bcaa|eaa|glutamina)$/, "Aminoácidos"],
        [/^(creatinas?)$/, "Creatina"], [/^(pre|preentreno|pre-entreno|preworkout)$/, "Pre entreno"], [/^(quemadores?|termogenicos?)$/, "Quemador"],
        [/^(colagenos?)$/, "Colágeno"], [/^(omegas?)$/, "Omega"], [/^(barras?|barritas?)$/, "Barras"], [/^(shakers?|accesorios?)$/, "Accesorios"]
    ];
    function categoria(w) { for (var k = 0; k < CATEGORIAS.length; k++) if (CATEGORIAS[k][0].test(w || "")) return CATEGORIAS[k][1]; return null; }

    function fmtNum(v) { return String(Math.round(v * 100) / 100).replace(".", ","); }

    /* ---------- un producto dictado ---------- */
    var CLAVES = { marca: "marca", sabor: "sabor", nombre: "nombre", llamado: "nombre", presentacion: "presentacion", categoria: "categoria", tipo: "categoria", precio: "precio", costo: "costo", codigo: "codigo" };
    function leerProducto(texto) {
        var r = { categoria: "", presentacion: "", marca: "", sabor: "", nombre: "", precio: null };
        var limpio = norm(texto).replace(/[.:]/g, " ").replace(/\s*,\s*/g, " , ").replace(/\s+/g, " ").trim();
        if (!limpio) return r;
        var pal = limpio.split(" "), libres = [], campo = null, valor = [];
        function cerrar() {
            if (campo) {
                var v = valor.join(" ").replace(/^(es|de|del|el|la|:)\s+/, "").trim();
                if (campo === "precio" || campo === "costo") { var n = numeroEn(v.replace(/^(bs|bolivianos)\s*/, "").split(" "), 0); if (n) r[campo === "precio" ? "precio" : "costo"] = n.valor; }
                else if (campo === "presentacion") { var p = leerPresentacion(v.split(" ")); r.presentacion = p ? p.texto : titulo(v); }
                else if (v) r[campo] = v;
            }
            campo = null; valor = [];
        }
        for (var i = 0; i < pal.length; i++) {
            var w = pal[i];
            if (w === ",") { cerrar(); continue; }
            if (CLAVES[w] && !(campo && valor.length === 0)) { cerrar(); campo = CLAVES[w]; continue; }
            var pres = leerPresentacion(pal.slice(i));
            if (pres && !r.presentacion && campo !== "precio" && campo !== "costo") {
                r.presentacion = pres.texto;
                if (libres.length && /^(de|del)$/.test(libres[libres.length - 1])) libres.pop();
                if (campo && valor.length && /^(de|del)$/.test(valor[valor.length - 1])) valor.pop();
                i += pres.usadas - 1; continue;
            }
            if (campo) valor.push(w); else libres.push(w);
        }
        cerrar();
        /* Lo que se dijo sin palabra clave: primero la categoría («proteína», «vitaminas»), el resto es el nombre si falta. */
        libres = libres.filter(function (x) { return x !== ","; });
        while (libres.length && /^(de|del|el|la|un|una)$/.test(libres[0])) libres.shift();
        if (!r.categoria && libres.length && categoria(libres[0])) {
            r.categoria = categoria(libres[0]); libres.shift();
            if (libres[0] === "de" && libres[1] && categoria(libres[1]) === null && /^masa$/.test(libres[1])) { libres.splice(0, 2); r.categoria = "Ganador de masa"; }
        }
        while (libres.length && /^(de|del|y)$/.test(libres[0])) libres.shift();
        while (libres.length && /^(de|del|y)$/.test(libres[libres.length - 1])) libres.pop();
        if (!r.nombre && libres.length) r.nombre = libres.join(" ");
        else if (libres.length && !r.categoria) r.categoria = titulo(libres.join(" "));
        if (r.categoria && !/^[A-ZÁÉÍÓÚ]/.test(r.categoria)) { var c = categoria(norm(r.categoria).split(" ")[0]); r.categoria = c || titulo(r.categoria); }
        r.marca = titulo(r.marca); r.sabor = titulo(r.sabor); r.nombre = titulo(r.nombre);
        if (r.costo == null) delete r.costo;
        return r;
    }
    function leerPresentacion(pal) {
        var n = numeroEn(pal, 0);
        if (!n) return null;
        var u = unidad(pal[n.usadas]);
        var usadas = n.usadas + 1, valor = n.valor;
        if (!u && pal[n.usadas] === "y" && (pal[n.usadas + 1] === "media" || pal[n.usadas + 1] === "medio") && unidad(pal[n.usadas + 2])) {
            valor += 0.5; u = unidad(pal[n.usadas + 2]); usadas = n.usadas + 3;
        }
        if (!u) return null;
        if (pal[usadas] === "y" && (pal[usadas + 1] === "media" || pal[usadas + 1] === "medio")) { valor += 0.5; usadas += 2; }
        return { texto: fmtNum(valor) + " " + u, usadas: usadas };
    }

    /* ---------- varios productos en un dictado ---------- */
    function separarProductos(texto) {
        return String(texto || "").split(/\n|;|\b(?:siguiente producto|siguiente|otro producto|proximo producto|próximo producto|nuevo producto)\b/i)
            .map(function (s) { return s.replace(/^[\s,.]+|[\s,.]+$/g, ""); }).filter(function (s) { return s.length > 2; });
    }

    /* ---------- fecha de vencimiento ---------- */
    var MESES = { enero: 1, ene: 1, febrero: 2, feb: 2, marzo: 3, mar: 3, abril: 4, abr: 4, mayo: 5, may: 5, junio: 6, jun: 6, julio: 7, jul: 7,
        agosto: 8, ago: 8, septiembre: 9, setiembre: 9, sep: 9, set: 9, octubre: 10, oct: 10, noviembre: 11, nov: 11, diciembre: 12, dic: 12 };
    function dos(n) { return (n < 10 ? "0" : "") + n; }
    function ultimoDia(a, m) { return new Date(Date.UTC(a, m, 0)).getUTCDate(); }
    function anio(a) { a = Number(a); return a < 100 ? 2000 + a : a; }
    function armar(a, m, d) {
        a = anio(a); m = Number(m);
        if (!(m >= 1 && m <= 12) || !(a >= 2000 && a <= 2100)) return "";
        var u = ultimoDia(a, m);
        d = d == null ? u : Math.min(Number(d), u);
        if (!(d >= 1)) return "";
        return a + "-" + dos(m) + "-" + dos(d);
    }
    function fechaVence(texto) {
        var t = norm(texto).replace(/^(vence|vencimiento|vto|exp|expira)\s*(el|en)?\s*/, "").trim();
        var m;
        if ((m = t.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/))) return armar(m[1], m[2], m[3]);
        if ((m = t.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/))) return armar(m[3], m[2], m[1]);
        if ((m = t.match(/^(\d{1,2})[\/\-.](\d{2,4})$/))) return armar(m[2], m[1]);
        var pal = t.split(" ").filter(function (x) { return x && x !== "de" && x !== "del"; });
        var dia = null;
        if (pal.length && /^\d{1,2}$/.test(pal[0]) && MESES[pal[1]]) { dia = Number(pal.shift()); }
        if (pal.length >= 2 && MESES[pal[0]]) {
            var n = numeroEn(pal, 1);
            if (n) return armar(n.valor, MESES[pal[0]], dia);
        }
        return "";
    }

    /* ---------- cantidades dictadas: «tengo 2 de este, 5 de este otro» ---------- */
    var RELLENO = /^(tengo|hay|son|y|e|de|del|unidades|unidad|piezas|pieza|cajas|caja|frascos|frasco|potes|pote|tarros|tarro|este|esta|estos|estas|el|la|los|las|mas|ademas|tambien|llegaron|llego|entraron|ingresan|ingresaron)$/;
    function leerCantidades(texto) {
        var limpio = norm(texto).replace(/[;:]/g, " , ").replace(/\s*,\s*/g, " , ").replace(/\s+/g, " ").trim();
        var pal = limpio.split(" "), items = [], act = null;
        function cerrar() {
            if (!act) return;
            var w = act.pal, out = [];
            for (var i = 0; i < w.length; i++) {
                if (w[i] === "vence" || w[i] === "vencimiento" || w[i] === "vto") {
                    var j = i + 1, trozo = [];
                    while (j < w.length && j < i + 6 && !/^(a|costo|cuesta|precio)$/.test(w[j])) trozo.push(w[j++]);
                    // probar del trozo más largo al más corto
                    for (var k = trozo.length; k > 0; k--) { var f = fechaVence(trozo.slice(0, k).join(" ")); if (f) { act.vence = f; i += k; break; } }
                    continue;
                }
                if (/^(a|costo|cuesta|precio)$/.test(w[i]) && numeroEn(w, i + 1)) {
                    var n = numeroEn(w, i + 1); act.costo = n.valor; i += n.usadas;
                    if (/^(bs|bolivianos|pesos)$/.test(w[i + 1] || "")) i++;
                    if (/^(cada( uno| una)?)$/.test(w[i + 1] || "")) i++;
                    continue;
                }
                out.push(w[i]);
            }
            while (out.length && RELLENO.test(out[0])) out.shift();
            while (out.length && RELLENO.test(out[out.length - 1])) out.pop();
            var it = { cantidad: act.cantidad, texto: out.join(" ") };
            if (act.vence) it.vence = act.vence;
            if (act.costo != null) it.costo = act.costo;
            if (it.texto || it.vence) items.push(it);
            act = null;
        }
        for (var i = 0; i < pal.length; i++) {
            var w = pal[i];
            if (w === ",") { if (act && act.pal.length) { cerrar(); } continue; }
            var n = numeroEn(pal, i);
            var antes = pal[i - 1] || "";
            var esCantidad = n && !esUnidad(pal[i + n.usadas]) && !(pal[i + n.usadas] === "y" && esUnidad(pal[i + n.usadas + 2]))
                && !/^(a|costo|cuesta|precio|vence|vencimiento|vto|bs)$/.test(antes) && !MESES[antes] && !MESES[pal[i + n.usadas]]
                && !(act && act.pal.length && /^(vence|vencimiento|vto)$/.test(act.pal[act.pal.length - 2] || "") && MESES[act.pal[act.pal.length - 1]]);
            // un número de 4 cifras después de un mes o de «vence» es un año
            if (esCantidad && act && act.pal.length) {
                var ult = act.pal.slice(-3).join(" ");
                if (/\b(vence|vencimiento|vto)\b/.test(ult) || MESES[act.pal[act.pal.length - 1]]) esCantidad = false;
            }
            /* Sin comas (la voz casi no las pone): un número abre otro producto si viene después de «y»/«tengo» o antes de «de». */
            if (esCantidad && act && act.pal.length && !/^(y|e|tengo|hay|mas|ademas|tambien)$/.test(antes) && !/^(de|del|unidades|unidad|cajas|frascos|potes)$/.test(pal[i + n.usadas] || "")) esCantidad = false;
            if (esCantidad && (!act || act.pal.length)) {
                cerrar();
                act = { cantidad: n.valor, pal: [] };
                i += n.usadas - 1;
                continue;
            }
            if (!act) act = { cantidad: 1, pal: [] };
            act.pal.push(w);
        }
        cerrar();
        return items;
    }

    /* ---------- buscar el producto dictado ---------- */
    var NADA = { de: 1, del: 1, la: 1, el: 1, y: 1, sabor: 1, marca: 1, con: 1, en: 1, x: 1 };
    function palabras(s) { return norm(s).replace(/[^a-z0-9ñ ]/g, " ").split(" ").filter(function (w) { return w && !NADA[w]; }); }
    function distancia(a, b) {
        if (Math.abs(a.length - b.length) > 2) return 9;
        var d = []; for (var i = 0; i <= a.length; i++) { d[i] = [i]; }
        for (var j = 1; j <= b.length; j++) d[0][j] = j;
        for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        return d[a.length][b.length];
    }
    function parecida(q, w) {
        if (q === w) return 1;
        if (q.length >= 3 && w.length >= 3 && (w.indexOf(q) === 0 || q.indexOf(w) === 0)) return 0.85;
        if (Math.min(q.length, w.length) >= 3 && Math.max(q.length, w.length) >= 4 && distancia(q, w) <= (q.length >= 7 ? 2 : 1)) return 0.75;
        return 0;
    }
    function etiqueta(p) { return [p.marca, p.nombre, p.presentacion, p.sabor].filter(Boolean).join(" · "); }
    /* Devuelve la lista ordenada [{ producto, puntaje }]: 1 = coincide todo lo dicho. */
    function buscarProducto(texto, productos) {
        var q = palabras(texto).map(function (w) { var u = unidad(w); return u ? norm(u) : w; });
        if (!q.length) return [];
        var res = [];
        (productos || []).forEach(function (p) {
            if (p.activo === false) return;
            var campos = palabras([p.marca, p.nombre, p.presentacion, p.sabor, p.categoria, p.codigo].join(" ")).map(function (w) { var u = unidad(w); return u ? norm(u) : w; });
            var suma = 0;
            q.forEach(function (w) { var mejor = 0; campos.forEach(function (c) { var v = parecida(w, c); if (v > mejor) mejor = v; }); suma += mejor; });
            var puntaje = suma / q.length;
            /* Si dijo un sabor y el producto tiene otro, baja mucho: «My Way chocolate» no es «My Way vainilla». */
            var sab = palabras(p.sabor);
            if (sab.length && !sab.some(function (s) { return q.some(function (w) { return parecida(w, s) >= 0.75; }); })) {
                var dijoOtroSabor = q.some(function (w) { return SABORES.indexOf(w) >= 0; });
                if (dijoOtroSabor) puntaje *= 0.5;
            }
            if (puntaje > 0) res.push({ producto: p, puntaje: Math.round(puntaje * 100) / 100 });
        });
        res.sort(function (a, b) { return b.puntaje - a.puntaje || etiqueta(a.producto).localeCompare(etiqueta(b.producto)); });
        return res;
    }
    var SABORES = ["chocolate", "vainilla", "frutilla", "fresa", "cookies", "galleta", "banana", "platano", "mani", "cafe", "capuchino", "mocha", "limon",
        "naranja", "uva", "sandia", "frutos", "mango", "maracuya", "pina", "coco", "caramelo", "dulce", "natural", "neutro", "manzana", "cereza", "blue", "tropical", "menta"];
    /* El mejor, solo si no hay dudas (puntaje alto y separado del segundo). */
    function elegido(lista) {
        if (!lista.length || lista[0].puntaje < 0.6) return null;
        if (lista[1] && lista[1].puntaje >= lista[0].puntaje - 0.05) return null;
        return lista[0].producto;
    }

    var API = { norm: norm, titulo: titulo, numeroEn: numeroEn, leerProducto: leerProducto, leerPresentacion: leerPresentacion, separarProductos: separarProductos,
        fechaVence: fechaVence, leerCantidades: leerCantidades, buscarProducto: buscarProducto, elegido: elegido, etiqueta: etiqueta, categoria: categoria };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    raiz.XN_VOZ = API;
})(typeof window !== "undefined" ? window : this);
