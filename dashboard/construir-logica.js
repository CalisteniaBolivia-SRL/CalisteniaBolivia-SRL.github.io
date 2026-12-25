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
    var ITEMS = ["Obra y adecuación del local", "Estructuras y equipamiento", "Pisos y pintura", "Cartelería y marca", "Garantía y primeros alquileres", "Permisos y licencias", "Internet, cámaras y computadora", "Marketing de apertura", "Imprevistos"];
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
    /* Tasa promedio de lo que hoy se debe (según el saldo de cada préstamo); sin tasas en la planilla, null. */
    function tasaMedia(l) {
        var a = 0, b = 0; (l || []).forEach(function (x) { if (!x.enPE && x.tasa > 0 && x.saldo > 0) { a += x.saldo; b += x.saldo * x.tasa; } });
        return a ? Math.round(b / a * 10) / 10 : null;
    }
    var API = { ETAPAS: ETAPAS, ITEMS: ITEMS, supuestos: supuestos, cuenta: cuenta, obra: obra, total: total, tasaMedia: tasaMedia, sumar: sumar, entre: entre, esMes: esMes };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.CONSTRUIR = API;
})(typeof window !== "undefined" ? window : this);
