/* =====================================================================================================
   Construir y vender · cuentas (sin pantalla). Todo en dólares.
   El camino de cada sucursal: conseguir la plata → construir → abrir → vender como franquicia → devolver el
   crowdfunding → cobrar regalía. Los intereses son simples: capital × tasa anual ÷ 12 × meses, desde que entra la plata
   hasta el mes de la venta. No cuenta impuestos ni comisiones.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var ETAPAS = [
        { id: "plan", nombre: "Planificada" }, { id: "obra", nombre: "En construcción" }, { id: "abierta", nombre: "Abierta" },
        { id: "venta", nombre: "En venta" }, { id: "vendida", nombre: "Vendida" }
    ];
    var ITEMS = ["Kit de gimnasio", "Obra civil", "Cartelería y marca", "Garantía y primeros alquileres", "Permisos y licencias", "Internet, cámaras y computadora", "Marketing de apertura", "Imprevistos"];
    function r2(n) { return Math.round(n * 100) / 100; }
    function num(v, d) { if (v == null || v === "" || typeof v === "boolean") return d; var n = Number(v); return isFinite(n) && n >= 0 ? n : d; }
    function esMes(k) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(k || "")); }
    function sumar(k, n) { var t = +k.slice(0, 4) * 12 + (+k.slice(5, 7) - 1) + Math.round(n); return Math.floor(t / 12) + "-" + ("0" + (t % 12 + 1)).slice(-2); }
    function entre(a, b) { return Math.max(0, (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7))); }

    /* Lo guardado manda; lo que falta sale de los otros módulos (def). */
    var CLAVES = ["costo", "crowd_pct", "tasa", "meses_obra", "meses_venta", "deja"];
    function supuestos(g, def) {
        g = g || {}; def = def || {}; var o = {};
        CLAVES.forEach(function (k) { o[k] = num(g[k], num(def[k], 0)); });
        o.crowd_pct = Math.min(100, o.crowd_pct);
        ["precio", "cuota", "regalia", "venta_mes"].forEach(function (k) { o[k] = num(def[k], 0); });   // de un solo lugar: Migración a franquicia y el sistema
        return o;
    }
    /* El costo de construir son dos partes: el kit de gimnasio, siempre igual, y la obra civil, que depende del punto.
       Se guarda el kit y el total (costo); la obra civil es la diferencia. Cambiar una parte no mueve la otra. */
    function partes(g) { g = g || {}; var k = num(g.kit, 0), c = num(g.costo, 0); return { kit: k, civil: c > 0 ? r2(Math.max(0, c - k)) : null, total: c }; }
    function cambiarParte(g, que, v) {
        var p = partes(g), kit = que === "kit" ? num(v, 0) : p.kit, civil = que === "civil" ? num(v, null) : p.civil;
        return { kit: kit, costo: civil == null ? null : r2(kit + civil) };
    }
    /* Los rubros de una sucursal nueva: el kit y la obra civil ya vienen con lo de la sucursal tipo; la obra civil se corrige con el presupuesto del punto. */
    function rubros(g) { var p = partes(g); return ITEMS.map(function (c, i) { return { c: c, plan: i === 0 && p.kit > 0 ? p.kit : i === 1 && p.civil > 0 ? p.civil : null, real: null }; }); }
    /* La cuenta de una sucursal tipo, de punta a punta. */
    function cuenta(s) {
        var crowd = r2(s.costo * s.crowd_pct / 100), propio = r2(s.costo - crowd), meses = s.meses_obra + s.meses_venta;
        var interes = r2(crowd * s.tasa / 1200 * meses), opera = r2(s.deja * s.meses_venta), entra = r2(s.precio + s.cuota);
        var gana = r2(entra + opera - s.costo - interes);
        return { crowd: crowd, propio: propio, meses: meses, interes: interes, opera: opera, entra: entra, gana: gana, devolver: r2(crowd + interes),
            libre: r2(entra + opera - crowd - interes), minimo: r2(Math.max(0, s.costo + interes - opera - s.cuota)),
            pct: s.costo > 0 ? r2(gana / s.costo * 100) : null, regaliaMes: r2(s.venta_mes * s.regalia / 100) };
    }
    /* Una sucursal de verdad: su presupuesto, lo gastado, de dónde salió la plata y sus fechas. Lo que no tiene cargado usa la sucursal tipo. */
    function obra(o, s, hoy) {
        o = o || {}; var mk = hoy.slice(0, 7), et = ETAPAS.some(function (e) { return e.id === o.etapa; }) ? o.etapa : "plan";
        var lista = !Array.isArray(o.items) ? [] : o.items, hecha = et === "abierta" || et === "venta" || et === "vendida";
        var plan = 0, gastado = 0, fin = 0, pasados = [];
        lista.forEach(function (i) {
            var p = num(i.plan, 0), g = num(i.real, 0); plan += p; gastado += g; fin += Math.max(p, g);
            if (p > 0 && g > p) pasados.push({ c: String(i.c || "Sin nombre"), m: r2(g - p) });
        });
        /* cuánto va a costar: terminada y con gastos, lo gastado; en obra, el mayor de cada renglón; sin cargar nada, la sucursal tipo */
        var tipo = !(plan > 0) && !hecha, costo = hecha && gastado > 0 ? gastado : plan > 0 ? fin : Math.max(s.costo, gastado);
        var inicio = esMes(o.inicio) ? o.inicio : mk, abre = esMes(o.abre) ? o.abre : sumar(inicio, s.meses_obra);
        var vende = esMes(o.vende) ? o.vende : sumar(abre, s.meses_venta); if (vende < abre) vende = abre;
        if (et !== "vendida" && vende < mk) vende = mk;   // no se vendió todavía: los intereses siguen corriendo
        var fondos = (Array.isArray(o.fondos) ? o.fondos : []).map(function (f) {
            var m = num(f.m, 0), pr = f.t === "propio", d = esMes(f.desde) ? f.desde : inicio, t = pr ? 0 : num(f.tasa, s.tasa);
            return { t: pr ? "propio" : f.t === "banco" ? "banco" : "crowd", m: m, tasa: t, desde: d, interes: r2(m * t / 1200 * entre(d, vende)) };
        });
        var suma = function (f, k) { return r2(fondos.filter(f).reduce(function (a, x) { return a + x[k]; }, 0)); };
        var prestado = suma(function (f) { return f.t !== "propio"; }, "m"), propio = suma(function (f) { return f.t === "propio"; }, "m"), interes = suma(function () { return true; }, "interes");
        var opera = r2(num(o.deja, s.deja) * entre(abre, vende)), entra = r2(num(o.precio, s.precio) + num(o.cuota, s.cuota));
        var cobrado = num(o.cobrado, 0), devuelto = num(o.devuelto, 0), av = [];
        costo = r2(costo); var falta = r2(Math.max(0, costo - prestado - propio)), gana = r2(entra + opera - costo - interes);
        if (lista.some(function (i) { return i.c === ITEMS[1] && !(num(i.plan, 0) > 0) && !(num(i.real, 0) > 0); }) && plan > 0) av.push("Falta cargar la obra civil de este punto.");
        if (pasados.length) av.push("Se pasó del presupuesto en " + pasados.map(function (x) { return x.c; }).join(", ") + ".");
        if (falta >= 1 && et !== "vendida") av.push("Falta conseguir plata para terminarla.");
        if ((et === "plan" || et === "obra") && esMes(o.abre) && o.abre < mk) av.push("Ya pasó el mes en que tenía que abrir.");
        if ((et === "abierta" || et === "venta") && esMes(o.vende) && o.vende < mk) av.push("Ya pasó el mes en que se tenía que vender: cada mes de más suma intereses.");
        if (gana < 0) av.push("Con estos números se pierde plata.");
        return { etapa: et, plan: r2(plan), gastado: r2(gastado), costo: costo, tipo: tipo, pasados: pasados, inicio: inicio, abre: abre, vende: vende, fondos: fondos, prestado: prestado, propio: propio, falta: falta,
            interes: interes, opera: opera, entra: entra, gana: gana, minimo: r2(Math.max(0, costo + interes - opera - num(o.cuota, s.cuota))),
            cobrado: cobrado, porCobrar: r2(Math.max(0, entra - cobrado)), devolver: r2(Math.max(0, prestado + interes - devuelto)), avisos: av };
    }
    /* Todas juntas. «Ganado» cuenta solo las vendidas; el resto es lo que se espera. */
    function total(l) {
        var t = { n: l.length, etapas: {}, costo: 0, gastado: 0, falta: 0, devolver: 0, esperado: 0, ganado: 0, porCobrar: 0 };
        ETAPAS.forEach(function (e) { t.etapas[e.id] = 0; });
        l.forEach(function (x) { var v = x.etapa === "vendida"; t.etapas[x.etapa]++; t.costo += x.costo; t.gastado += x.gastado; t.devolver += x.devolver; if (v) { t.ganado += x.gana; t.porCobrar += x.porCobrar; } else { t.falta += x.falta; t.esperado += x.gana; } });
        ["costo", "gastado", "falta", "devolver", "esperado", "ganado", "porCobrar"].forEach(function (k) { t[k] = r2(t[k]); });
        return t;
    }
    /* Cuántas se pueden construir con la plata que vuelve de cada venta, mes a mes. s = la sucursal tipo; p = {
         caja: plata propia para arrancar, tope: crowdfunding que se puede deber a la vez, max: obras al mismo tiempo,
         reinv: % de lo ganado que se vuelve a invertir, gasto: lo nuestro por mes y por cada franquicia vendida, anios }.
       Cada mes: 1) entran las ventas y se devuelve su crowdfunding con intereses; 2) entra la regalía de las vendidas y lo que dejan
       las abiertas; 3) se empiezan todas las que la plata y el equipo permiten. La obra se paga entera al empezar (lo más prudente).
       Precios de hoy: sin inflación. Se supone que todas se venden en el plazo de la sucursal tipo. */
    function ritmo(s, p) {
        var N = Math.max(1, Math.min(15, Math.round(num(p.anios, 10)))), max = Math.max(1, Math.round(num(p.max, 1))), re = Math.min(100, num(p.reinv, 100)) / 100, gasto = num(p.gasto, 0), tope = num(p.tope, 0);
        var obra = Math.round(s.meses_obra), dura = Math.max(1, obra + Math.round(s.meses_venta)), caja = num(p.caja, 0), debe = 0, L = [], anios = [], vendidas = 0, retirado = 0, ventas = 0, regalias = 0, frenaPlata = 0, frenaEquipo = 0, primeraDos = null;
        var neta = r2(s.venta_mes * s.regalia / 100 - gasto);
        for (var y = 1; y <= N; y++) {
            var A = { anio: y, empieza: 0, vende: 0, ganaVentas: 0, regalia: 0, retira: 0 };
            for (var k = 1; k <= 12; k++) {
                var t = (y - 1) * 12 + k;
                L.forEach(function (o) {
                    if (o.fin === t) {   // se vende: entra la plata, se devuelve lo prestado
                        var g = s.precio + s.cuota + o.dejo - s.costo - o.interes, ret = Math.max(0, g) * (1 - re);
                        caja += s.precio + s.cuota - o.crowd - o.interes - ret; debe -= o.crowd; o.vendida = true; vendidas++; A.vende++; A.ganaVentas += g; A.retira += ret;
                    } else if (!o.vendida && t > o.ini + obra) { caja += s.deja; o.dejo += s.deja; }
                    else if (o.vendida && t > o.fin) { var q = Math.max(0, neta) * (1 - re); caja += neta - q; A.regalia += neta; A.retira += q; }
                });
                if (!(s.costo > 0)) continue;
                for (;;) {
                    var enObra = L.filter(function (o) { return t < o.ini + obra; }).length;
                    if (enObra >= max) { frenaEquipo++; break; }
                    if (obra === 0 && L.filter(function (o) { return o.ini === t; }).length >= max) { frenaEquipo++; break; }
                    var cr = Math.max(0, Math.min(s.costo * s.crowd_pct / 100, tope - debe)), pone = s.costo - cr;
                    if (pone > caja + 0.005) { frenaPlata++; break; }
                    caja -= pone; debe += cr; A.empieza++;
                    L.push({ ini: t, fin: t + dura, crowd: cr, interes: cr * s.tasa / 1200 * dura, dejo: 0, vendida: false });
                    if (primeraDos == null && L.filter(function (o) { return !o.vendida; }).length > 1) primeraDos = t;
                }
            }
            ventas += A.ganaVentas; regalias += A.regalia; retirado += A.retira;
            A.vendidas = vendidas; A.regaliaMes = r2(vendidas * neta); A.caja = r2(caja); A.debe = r2(Math.max(0, debe));
            ["ganaVentas", "regalia", "retira"].forEach(function (q) { A[q] = r2(A[q]); }); anios.push(A);
        }
        var n = L.length;
        return { anios: anios, construidas: n, vendidas: vendidas, porAnio: Math.round(n / N * 10) / 10, ganaVentas: r2(ventas), regalias: r2(regalias), ganado: r2(ventas + regalias), retirado: r2(retirado),
            caja: r2(caja), regaliaMes: r2(vendidas * neta), segundaMes: primeraDos, freno: !n ? "nada" : frenaPlata >= frenaEquipo ? "plata" : "equipo" };
    }
    /* Tasa promedio de lo que hoy se debe (según el saldo de cada préstamo); sin tasas en la planilla, null. */
    function tasaMedia(l) {
        var a = 0, b = 0; (l || []).forEach(function (x) { if (!x.enPE && x.tasa > 0 && x.saldo > 0) { a += x.saldo; b += x.saldo * x.tasa; } });
        return a ? Math.round(b / a * 10) / 10 : null;
    }
    var API = { ETAPAS: ETAPAS, ITEMS: ITEMS, partes: partes, cambiarParte: cambiarParte, rubros: rubros, supuestos: supuestos, cuenta: cuenta, ritmo: ritmo, obra: obra, total: total, tasaMedia: tasaMedia, sumar: sumar, entre: entre, esMes: esMes };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.CONSTRUIR = API;
})(typeof window !== "undefined" ? window : this);
