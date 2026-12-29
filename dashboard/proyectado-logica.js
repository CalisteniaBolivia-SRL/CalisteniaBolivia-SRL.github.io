/* =====================================================================================================
   Proyectado · cálculo (sin pantalla; se prueba en pruebas/proyectado.test.js).
   Tres versiones a 12 años con la misma planilla del punto de equilibrio (nombres de Dirección, 12/2026):
   - «limpio» = Punto de equilibrio de sucursal: sin proveedores temporales, dietas o remuneración, créditos
     bancarios, préstamos por pagar ni finiquitos.
   - «normal» = Punto de equilibrio + responsabilidades: todos los egresos de la planilla.
   - «crowdfunding» = Punto de equilibrio + responsabilidades + crowdfunding: además, los intereses del crowdfunding.
   Cada mes usa lo real si existe (ingresos del sistema desde que arrancó; egresos de la planilla o del historial
   guardado) y, si no, lo proyecta: ingresos con el histórico (el mismo mes del año pasado × la tendencia de los
   últimos 12 meses) y egresos con la base mensual y su crecimiento anual. Lo real de los meses cerrados se guarda como historial (no se pierde
   cuando la planilla pasa al año siguiente).
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    var FUERA = /proveedor(es)?\s+temporal|dieta|remuneraci|renumeraci|credito|prestamo|finiquito/;
    var ESCENARIOS = [
        { id: "limpio", nombre: "Punto de equilibrio de sucursal", ayuda: "Lo que cuesta tener abiertas las sucursales: alquileres, servicios básicos, sueldos y proveedores fijos (sin proveedores temporales, dietas o remuneración, créditos bancarios, préstamos por pagar ni finiquitos)." },
        { id: "normal", nombre: "Punto de equilibrio + responsabilidades", ayuda: "Lo de sucursal más las responsabilidades que no son de una sucursal: proveedores temporales, dietas o remuneración, créditos bancarios, préstamos por pagar y finiquitos." },
        { id: "crowdfunding", nombre: "Punto de equilibrio + responsabilidades + crowdfunding", ayuda: "Todo lo anterior más los intereses del crowdfunding." },
        { id: "migracion", nombre: "Migración a franquicia", ayuda: "Simulación: vendemos todas las sucursales y pasan a ser franquicias. Desde el mes de la migración dejamos de cobrar las ventas y de pagar los costos de las sucursales; cobramos regalía y fee de administración sobre lo que venden, más el precio de venta y la cuota de entrada de cada una ese mes. Quedan nuestras responsabilidades, los intereses del crowdfunding y el costo de la central." }
    ];
    /* Valores por defecto de la migración (los del modelo de Franquicias; Dirección los cambia en su módulo). */
    var MIGRACION = { mes: "", sedes: 0, regalia: 10, backoffice: 5.5, backoffice_on: true, cuota_usd: 25000, precio_usd: 0, central_usd: 500, anios_deuda: 5, tc: 0 };
    function migracionCfg(c, modeloFr) {
        c = c || {}; var m = modeloFr || {}, o = {};
        var def = { regalia: m.regalia, backoffice: m.backoffice, backoffice_on: m.backoffice_on, cuota_usd: m.cuota, central_usd: m.proy_costo };
        Object.keys(MIGRACION).forEach(function (k) {
            var v = c[k] != null && c[k] !== "" ? c[k] : (def[k] != null ? def[k] : MIGRACION[k]);
            if (k === "mes") o[k] = /^\d{4}-\d{2}$/.test(String(v)) ? String(v) : "";
            else if (k === "backoffice_on") o[k] = !!v;
            else { var n = Number(v); o[k] = isFinite(n) && n >= 0 ? n : MIGRACION[k]; }
        });
        return o;
    }
    /* La lista de préstamos (FRANQ.prestamos) en la moneda del país, con lo que cada uno cuesta por mes.
       - Deuda: saldo + atrasos; si el atraso ya trae el capital vencido (es casi todo el saldo o más), no se suma dos veces.
       - enPE: bancos, cooperativas y préstamos sueltos: su cuota ya está en el punto de equilibrio (rubros 7 y 8), así que
         no suman interés acá.
       - Sin ninguna tasa en la planilla, el interés que usa la proyección se reparte por saldo. */
    function esPE(g) { g = norm(g); return /banco|cooperativa/.test(g) || /^prestamos?$/.test(g); }
    function deudas(prest, tc, interesMes) {
        var sinTC = 0, L = [];
        (prest || []).forEach(function (l) {
            var usd = l.moneda === "USD", f = usd ? (tc > 0 ? tc : 0) : 1, t = Number(l.tasa) > 0 ? Number(l.tasa) : null, g = norm(l.grupo); if (t != null && t <= 1) t *= 100;
            if (!((l.saldo || 0) + (l.atrasos || 0) > 0)) return;
            if (!f) { sinTC += Math.max(l.saldo || 0, l.atrasos || 0); return; }
            var o = { id: l.id, acreedor: l.acreedor, grupo: l.grupo || "", moneda: l.moneda, tasa: t, capital: r2(l.saldo || 0), saldo: r2((l.saldo || 0) * f), atrasos: r2((l.atrasos || 0) * f), cuotas: {}, enPE: esPE(g), sinPago: !!l.sinPago };
            Object.keys(l.cuotas || {}).forEach(function (k) { o.cuotas[k] = r2(l.cuotas[k] * f); });
            o.capitalVencido = o.saldo > 0 && o.atrasos >= o.saldo * 0.8;
            o.deuda = o.capitalVencido ? Math.max(o.saldo, o.atrasos) : r2(o.saldo + o.atrasos);
            L.push(o);
        });
        var M = L.filter(function (l) { return !l.enPE; }), conTasa = M.some(function (l) { return l.tasa != null; }), totSaldo = M.reduce(function (s, l) { return s + l.saldo; }, 0);
        L.forEach(function (l) { l.interesMes = l.enPE ? 0 : l.tasa != null ? r2(l.saldo * l.tasa / 1200) : (!conTasa && totSaldo ? r2((interesMes || 0) * l.saldo / totSaldo) : 0); });
        /* sin ningún pago anotado en la planilla: no es gasto del mes, se acumula aparte */
        L.forEach(function (l) { l.interesAparte = l.sinPago ? l.interesMes : 0; if (l.sinPago) l.interesMes = 0; });
        return { lista: L, conTasa: conTasa, sinTC: r2(sinTC) };
    }
    /* Intereses por mes que salen de la lista de préstamos (cada uno con su tasa), por grupo. Mismo formato que interesMes. */
    function interesPrest(prest, tc) {
        var D = deudas(prest, tc, 0), g = {}, tot = 0, sin = 0, ap = D.lista.filter(function (l) { return l.interesAparte > 0; }).sort(function (a, b) { return b.interesAparte - a.interesAparte; });
        D.lista.forEach(function (l) { if (l.interesMes > 0) { var k = l.grupo || "Crowdfunding"; g[k] = (g[k] || 0) + l.interesMes * 12; tot += l.interesMes; } });
        if (!(tc > 0)) (prest || []).forEach(function (l) { if (l.moneda === "USD" && l.tasa > 0) sin += l.saldo * (l.tasa <= 1 ? l.tasa * 100 : l.tasa) / 100; });
        return { mes: r2(tot), anual: r2(tot * 12), sinTipoCambioUSD: r2(sin), detalle: Object.keys(g).map(function (k) { return { t: k, anual: r2(g[k]) }; }),
            aparte: { mes: r2(ap.reduce(function (s, l) { return s + l.interesAparte; }, 0)), lista: ap.map(function (l) { return { n: l.acreedor, capital: l.capital, moneda: l.moneda, tasa: l.tasa, mes: l.interesAparte }; }) } };
    }
    /* Con lo que entra por la venta se pagan préstamos del crowdfunding: primero los de tasa más alta (pedido de Dirección);
       con la misma tasa, los que más interés por mes sacan por cada peso pagado y después los más chicos.
       Al final, lo que no genera interés acá (bancos y préstamos que ya están en el punto de equilibrio). */
    function pagoDeuda(prest, monto, tc, interesMes) {
        var X = deudas(prest, tc, interesMes), L = X.lista;
        L.forEach(function (l) { l.rinde = l.deuda ? l.interesMes / l.deuda : 0; });
        L.sort(function (a, b) { return a.enPE - b.enPE || (b.tasa || 0) - (a.tasa || 0) || b.rinde - a.rinde || (b.atrasos > 0) - (a.atrasos > 0) || a.deuda - b.deuda; });
        var queda = Math.max(0, monto || 0), antes = 0, ahorro = 0, pagado = 0, enPE = 0, vencido = 0;
        L.forEach(function (l) {
            antes += l.deuda; var p = Math.min(queda, l.deuda); queda -= p; pagado += p; l.paga = r2(p); l.completo = p >= l.deuda - 0.5; l.resta = r2(l.deuda - p);
            /* pago parcial: primero los intereses atrasados, el resto baja el capital y su interés en proporción */
            var cap = Math.max(0, p - (l.deuda - l.saldo)); l.ahorroMes = l.saldo ? r2(l.interesMes * Math.min(1, cap / l.saldo)) : 0; ahorro += l.ahorroMes;
            if (l.enPE) enPE += l.resta; vencido += Math.max(0, Math.min(l.atrasos, l.deuda) - p);
        });
        var tot = L.reduce(function (s, l) { return s + l.interesMes; }, 0);
        /* el interés que usa la proyección es el de ESTA deuda: se reparte entre los préstamos en proporción (para arriba o para
           abajo). Así, sin deuda no queda interés, aunque el interés venga de Ajustes o de otro tipo de cambio. */
        if (interesMes > 0 && tot > 0 && Math.abs(tot - interesMes) >= 0.01) { var k = interesMes / tot; ahorro = 0; L.forEach(function (l) { l.ahorroMes = r2(l.ahorroMes * k); l.interesMes = r2(l.interesMes * k); ahorro += l.ahorroMes; }); }
        L.forEach(function (l) { l.saldoQueda = r2(Math.min(l.saldo, l.resta)); l.interesQueda = r2(Math.max(0, l.interesMes - l.ahorroMes)); });
        return { lista: L, deudaAntes: r2(antes), pagado: r2(pagado), deudaDespues: r2(antes - pagado), sobra: r2(queda), ahorroMes: r2(ahorro), conTasa: X.conTasa, sinTC: X.sinTC, enPE: r2(enPE), vencidoQueda: r2(vencido) };
    }
    /* Lo que queda del crowdfunding (sin bancos), pagado en n meses: la misma cuota de capital todos los meses, primero las
       tasas más altas; el interés de cada mes es sobre lo que se debía al empezarlo. */
    function planDeuda(D, n) {
        var L = D.lista.filter(function (l) { return !l.enPE && l.resta > 0; }).map(function (l) { return { q: l.resta, d: l.resta, i: l.interesQueda }; });
        var tot = L.reduce(function (s, l) { return s + l.d; }, 0), out = []; if (!(n > 0) || tot < 1) return out;
        for (var k = 0; k < n; k++) {
            var it = L.reduce(function (s, l) { return s + l.i * l.q / l.d; }, 0), p = tot / n;
            L.forEach(function (l) { var x = Math.min(p, l.q); l.q -= x; p -= x; });
            var q = L.reduce(function (s, l) { return s + l.q; }, 0);
            out.push({ capital: r2(tot / n), interes: r2(it), queda: k === n - 1 ? 0 : r2(q) });
        }
        return out;
    }
    /* Lo que cuesta administrar las franquicias, sacado de la planilla de hoy: de alquileres, servicios y sueldos solo lo de la
       oficina; de proveedores fijos, todo (son de la empresa). De cada renglón, lo más alto de los últimos 3 meses, porque la
       planilla pone en 0 lo que ya se pagó. */
    function central(P, fuentes, mesHoy, hoy) {
        var o = {}, ks = [];
        Object.keys(fuentes || {}).sort().forEach(function (t) {
            var fijo = /^4\./.test(t); if (!/^[1-4]\./.test(t)) return;
            for (var i = 0; i < 3; i++) respaldo(P, fuentes[t], sumarMes(mesHoy, -i), 0, hoy).filas.forEach(function (x) {
                if (!fijo && !/oficina|corporativ|central/.test(norm(x.n))) return;
                var k = t.slice(0, 1) + "_" + norm(x.n).replace(/[^a-z0-9]+/g, "").slice(0, 50); if (!o[k]) { o[k] = { k: k, tab: t, c: x.n, m: 0 }; ks.push(k); }
                o[k].m = Math.max(o[k].m, r2(x.monto));
            });
        });
        return ks.map(function (k) { return o[k]; }).sort(function (a, b) { return a.tab[0] === "3" ? (b.tab[0] === "3" ? b.m - a.m : -1) : b.tab[0] === "3" ? 1 : b.m - a.m; });
    }
    /* El saldo escrito en el nombre del crédito: «… saldo deuda actual al 01/01/2020 (1.234,56)». null si no lo dice. */
    function saldoDe(n) {
        var m = /(?:saldo|deuda)[^()]*?actual(.*)$/i.exec(String(n || "").replace(/\s+/g, " ")); if (!m) return null;
        var fe = /\d{1,2}\/\d{1,2}\/\d{2,4}/.exec(m[1]), x = /\d[\d.,]*\d/.exec(m[1].replace(/\d{1,2}\/\d{1,2}\/\d{2,4}/g, " ")); if (!x) return null;
        var d = /^(.*)[.,](\d{2})$/.exec(x[0]), v = Number((d ? d[1] : x[0]).replace(/\D/g, "") + (d ? "." + d[2] : ""));
        return v > 0 ? { monto: v, fecha: fe ? fe[0] : "" } : null;
    }
    /* Sin saldo escrito: el monto original del préstamo, que es lo máximo que se puede deber: «Cooperativa X (Nº123).-(5.000) … / (2.000)» → 7.000. */
    function originalDe(n) {
        var t = 0; String(n || "").replace(/\(\s*(\d[\d.,]*)\s*\)/g, function (_, x) { var d = /^(.*)[.,](\d{2})$/.exec(x); t += Number((d ? d[1] : x).replace(/\D/g, "") + (d ? "." + d[2] : "")) || 0; return ""; });
        return t > 0 ? r2(t) : null;
    }
    /* Lo que se debe fuera del crowdfunding: bancos (rubro 7: saldo escrito en la planilla y cuota, la más alta de 3 meses) y
       terceros (préstamos por pagar, finiquitos y proveedores temporales: las cuotas que faltan desde el mes de la venta). */
    function otrasDeudas(P, fuentes, mesHoy, desde, hoy, temps, fin) {
        var B = {}, bs = [], T = {}, ts = [], clave = function (n) { return norm(n).replace(/[^a-z0-9]+/g, "").slice(0, 60); };
        Object.keys(fuentes || {}).sort().forEach(function (t) {
            if (/^7\./.test(t)) (fuentes[t] || []).forEach(function (f) { for (var i = 0; i < 3; i++) renglones(P, f.g, sumarMes(mesHoy, -i), hoy, true).forEach(function (x) {
                if (/^(creditos? [a-z ]+|s\.? ?a\.? ?f\.? ?i\.?|detalle.*|total.*)$/.test(norm(x.n))) return;
                var k = "b_" + clave(x.n), o = B[k]; if (!o) { var sd = saldoDe(x.n), og = sd ? null : originalDe(x.n); o = B[k] = { k: k, tipo: "banco", n: x.n, saldo: sd ? sd.monto : og, original: og != null, fecha: sd ? sd.fecha : "", cuota: 0 }; bs.push(k); }
                o.cuota = Math.max(o.cuota, x.monto);
            }); });
            if (/^[589]\./.test(t)) (fuentes[t] || []).forEach(function (f) { for (var i = 0, m = desde; i < 24; i++, m = sumarMes(m, 1)) renglones(P, f.g, m, hoy).forEach(function (x) { poner(x.n, t[0] === "5" ? "temporales" : "cuotas", m, x.monto); }); });
        });
        function poner(n, rub, m, v) { var k = rub[0] + "_" + clave(n), o = T[k]; if (!o) { o = T[k] = { k: k, tipo: "tercero", rub: rub, n: n, porMes: {} }; ts.push(k); } o.porMes[m] = Math.max(o.porMes[m] || 0, v); }
        (temps || []).forEach(function (x) { var pl = planTemporales([x], fin, mesHoy); Object.keys(pl).forEach(function (m) { if (m >= desde) poner(x.n, "temporales", m, pl[m]); }); });
        return bs.map(function (k) { return B[k]; }).concat(ts.map(function (k) { var o = T[k]; o.saldo = r2(Object.keys(o.porMes).reduce(function (s, m) { return s + o.porMes[m]; }, 0)); return o; }));
    }
    /* Lo que sobra de la venta paga directo primero los bancos (antes el que más cuota libera por peso) y después los terceros. */
    /* x.no = Dirección eligió no pagarla con la venta: se sigue debiendo y su cuota sigue. */
    function pagarOtras(lista, monto) {
        var q = Math.max(0, monto || 0), R = { deuda: 0, pagado: 0, banco: 0, tercero: 0, menosBanco: 0, cuotas: 0, sinSaldo: 0, dejada: 0, quita: { cuotas: {}, temporales: {} } };
        var L = (lista || []).map(function (x) { return Object.assign({}, x); }); L.sort(function (a, b) { return (a.tipo !== "banco") - (b.tipo !== "banco") || (a.tipo === "banco" ? (b.saldo ? b.cuota / b.saldo : 0) - (a.saldo ? a.cuota / a.saldo : 0) : 0); });
        L.forEach(function (x) {
            if (x.tipo === "banco") { R.cuotas += x.cuota || 0; }
            if (x.saldo == null) { x.paga = 0; x.resta = null; R.sinSaldo++; return; }
            var p = x.no ? 0 : Math.min(q, x.saldo); q -= p; if (x.no) R.dejada += x.saldo; x.paga = r2(p); x.resta = r2(x.saldo - p); x.completo = x.resta < 0.5; R.deuda += x.saldo; R.pagado += p; R[x.tipo] += p;
            if (x.tipo === "banco" && x.completo) R.menosBanco += x.cuota || 0;
            if (x.rub) Object.keys(x.porMes).sort().forEach(function (m) { var z = Math.min(p, x.porMes[m]); p -= z; if (z > 0) R.quita[x.rub][m] = r2((R.quita[x.rub][m] || 0) + z); });
        });
        ["deuda", "pagado", "banco", "tercero", "menosBanco", "dejada"].forEach(function (k) { R[k] = r2(R[k]); }); R.sinBancos = L.some(function (x) { return x.tipo === "banco"; }) && L.every(function (x) { return x.tipo !== "banco" || x.completo; }); R.parteBanco = R.sinBancos ? 1 : R.cuotas ? Math.min(1, R.menosBanco / R.cuotas) : 0; R.lista = L; R.libre = r2(q); R.queda = r2(R.deuda - R.pagado);
        return R;
    }
    /* La red a varios años, con aperturas que se aceleran: cada año se abre «ritmo» % de las que ya están abiertas (interés compuesto; lo que no
       llega a una entera se guarda para el año siguiente). mano = { año: cuántas } pisa ese año, y los que siguen crecen desde ahí.
       base = lo que dejan las de hoy por mes: [{ mes, red, cobro, gasto, deuda }]. Las nuevas: venta, pct (0-1), cuota (una vez), costo por mes de cada una,
       sube (meses hasta llegar a la venta). Las aperturas de un año se reparten parejas entre sus meses. */
    function expansion(x) {
        var y0 = +x.desde.slice(0, 4), red = x.sedes, resto = 0, acum = 0, nuevas = [], L = [], B = {}, mano = x.mano || {}, C = ["ventas", "cobro", "cuotas", "gasto", "deuda", "vNuevas", "cNuevas", "gNuevas"];
        (x.base || []).forEach(function (b) { B[b.mes] = b; });
        for (var y = y0; y < y0 + x.anios; y++) {
            var ms = [], m; for (m = 1; m <= 12; m++) if (mesK(y, m) >= x.desde) ms.push(mesK(y, m));
            var puede = ms.filter(function (k) { return k > x.desde; }), ini = red, sug = 0, abre, e = y - y0;
            if (puede.length) { resto += red * (x.ritmo || 0) / 100; sug = Math.floor(resto + 1e-9); resto -= sug; }
            var hayMano = mano[y] != null && mano[y] !== "" && isFinite(Number(mano[y])); abre = puede.length ? hayMano ? Math.min(500, Math.max(0, Math.round(Number(mano[y])))) : Math.min(500, sug) : 0;
            var en = {}; for (var i = 0; i < abre; i++) { var k0 = puede[Math.floor((i + 0.5) * puede.length / abre)]; en[k0] = (en[k0] || 0) + 1; nuevas.push(k0); }
            var A = { anio: y, inicio: ini, sugerido: sug, manual: !!hayMano, abre: abre, meses: [] }; C.forEach(function (c) { A[c] = 0; });
            ms.forEach(function (k) {
                var b = B[k] || {}, v = x.venta * Math.pow(1 + (x.crec_ing || 0) / 100, e), vn = 0, abiertas = 0;
                nuevas.forEach(function (z) { if (z > k) return; abiertas++; var j = (+k.slice(0, 4) - +z.slice(0, 4)) * 12 + (+k.slice(5, 7) - +z.slice(5, 7)); vn += v * Math.min(1, x.sube > 0 ? (j + 1) / x.sube : 1); });
                var M = { mes: k, abre: en[k] || 0, abiertas: x.sedes + abiertas, vNuevas: vn, cNuevas: vn * x.pct, gNuevas: abiertas * x.costo * Math.pow(1 + (x.crec_gas || 0) / 100, e), cuotas: (en[k] || 0) * x.cuota, deuda: b.deuda || 0 };
                M.ventas = (b.red || 0) + M.vNuevas; M.cobro = (b.cobro || 0) + M.cNuevas; M.gasto = (b.gasto || 0) + M.gNuevas;
                C.forEach(function (c) { A[c] += M[c]; M[c] = r2(M[c]); }); M.gana = r2(M.cobro + M.cuotas - M.gasto - M.deuda); acum += M.gana; M.acum = r2(acum); A.meses.push(M);
            });
            red += abre; A.abiertas = red; C.forEach(function (c) { A[c] = r2(A[c]); }); A.gana = r2(A.cobro + A.cuotas - A.gasto - A.deuda); A.acum = r2(acum); L.push(A);
        }
        return { anios: L, abiertas: red, nuevas: nuevas.length, total: r2(acum), ultimo: L[L.length - 1] };
    }
    /* Promedios de venta por mes de las sucursales de hoy: lista = [{ n, prom, meses }] -> ordenada, con promedio, medio, más y menos. */
    function promedios(lista) {
        var l = (lista || []).filter(function (x) { return x.prom > 0; }).sort(function (a, b) { return b.prom - a.prom; }), n = l.length; if (!n) return null;
        return { lista: l, promedio: Math.round(l.reduce(function (s, x) { return s + x.prom; }, 0) / n), medio: Math.round((l[Math.floor((n - 1) / 2)].prom + l[Math.ceil((n - 1) / 2)].prom) / 2), mas: l[0].prom, menos: l[n - 1].prom };
    }
    /* Franquicias nuevas, una por una. x = { n, cada (meses entre una y otra), venta (por mes, ya madura), pct (0-1), cuota (entrada, una vez),
       costo (nuestro, por mes y por cada una), sube (meses hasta llegar a la venta), desde (mes en que abre la primera), hasta (año), crec_ing, crec_gas }.
       La venta y el costo valen para el año de la primera y crecen desde el siguiente. */
    function nuevas(x) {
        var y0 = +x.desde.slice(0, 4), porMes = r2(x.venta * x.pct - x.costo), lista = [], anios = {};
        for (var y = y0; y <= x.hasta; y++) anios[y] = { anio: y, abiertas: 0, ventas: 0, cobro: 0, cuotas: 0, costo: 0, gana: 0 };
        for (var i = 0; i < x.n; i++) {
            var ab = sumarMes(x.desde, i * Math.max(0, x.cada)), a1 = { ventas: 0, cobro: 0, costo: 0 };
            for (var j = 0, k = ab; j < 12 || +k.slice(0, 4) <= x.hasta; j++, k = sumarMes(ab, j)) {
                var e = +k.slice(0, 4) - y0, v = x.venta * Math.min(1, x.sube > 0 ? (j + 1) / x.sube : 1) * Math.pow(1 + (x.crec_ing || 0) / 100, e), c = x.costo * Math.pow(1 + (x.crec_gas || 0) / 100, e), A = anios[k.slice(0, 4)];
                if (j < 12) { a1.ventas += v; a1.cobro += v * x.pct; a1.costo += c; }
                if (A) { A.ventas += v; A.cobro += v * x.pct; A.costo += c; if (!j) A.cuotas += x.cuota; }
            }
            lista.push({ i: i + 1, abre: ab, ventas1: r2(a1.ventas), cobro1: r2(a1.cobro), costo1: r2(a1.costo), gana1: r2(a1.cobro - a1.costo + x.cuota), mesTodas: r2(porMes * (i + 1)) });
        }
        var L = Object.keys(anios).sort().map(function (k) { var A = anios[k]; A.abiertas = lista.filter(function (z) { return +z.abre.slice(0, 4) <= +k; }).length; ["ventas", "cobro", "costo", "cuotas"].forEach(function (c) { A[c] = r2(A[c]); }); A.gana = r2(A.cobro + A.cuotas - A.costo); return A; });
        return { porMes: porMes, cobroMes: r2(x.venta * x.pct), lista: lista, anios: L, total: r2(L.reduce(function (s, A) { return s + A.gana; }, 0)) };
    }
    /* La deuda por grupo de la planilla, antes y después de pagar (lista de pagoDeuda). */
    function porGrupo(lista) {
        var o = {}, ks = [];
        lista.forEach(function (l) {
            var k = l.grupo || "Crowdfunding", g = o[k]; if (!g) { g = o[k] = { grupo: k, enPE: l.enPE, n: 0, capital: 0, usd: 0, local: 0, vencido: 0, interes: 0, paga: 0, queda: 0, interesQueda: 0 }; ks.push(k); }
            g.n++; g.capital += l.saldo; g[l.moneda === "USD" ? "usd" : "local"] += l.capital; g.vencido += l.deuda - l.saldo; g.interes += l.interesMes; g.paga += l.paga; g.queda += l.resta; g.interesQueda += l.interesQueda;
        });
        return ks.map(function (k) { return o[k]; }).sort(function (a, b) { return a.enPE - b.enPE || b.interes - a.interes || b.capital - a.capital; });
    }
    /* Capital que vence en los 12 meses desde «desde» de lo que no se pagó (una cuota del tamaño del saldo es capital). */
    function vencimientos(D, desde) {
        var fin = sumarMes(desde, 12), out = [];
        D.lista.forEach(function (l) { if (l.completo || !l.deuda || !(l.saldo > 0)) return; Object.keys(l.cuotas).forEach(function (k) { if (k >= desde && k < fin && l.cuotas[k] >= l.saldo * 0.9) out.push({ mes: k, acreedor: l.acreedor, monto: r2(Math.min(l.saldo, l.resta)) }); }); });
        return out.sort(function (a, b) { return a.mes < b.mes ? -1 : 1; });
    }
    /* Qué tendría que pasar para que cierre: x = { base (egreso por mes ya como franquicia, sin pagar nada de deuda), ingreso, interes,
       red (ventas de las sucursales), pct (0-1), sedes, tc }. Los precios son el total por sucursal (precio + cuota), en USD. */
    function metas(prest, x) {
        var n = x.cuotas > 0 ? x.cuotas : 0, cap = function (D) { return n ? D.lista.reduce(function (s, l) { return s + (l.enPE ? 0 : l.resta); }, 0) / n : 0; };
        /* lo que la venta de m baja del egreso por mes: interés y cuota de capital */
        var baja = function (D) { return Math.min(x.interes, D.ahorroMes) - cap(D) + (x.otras ? x.menos(x.otras(D.sobra)) : 0); }, ahorro = function (m) { return baja(pagoDeuda(prest, m, x.tc, x.interes)); }, T = pagoDeuda(prest, 0, x.tc, x.interes);
        var crowd = T.lista.reduce(function (s, l) { return s + (l.enPE ? 0 : l.deuda); }, 0), usd = function (m) { return x.sedes > 0 && x.tc > 0 ? m / x.sedes / x.tc : null; };
        var falta = x.base - x.ingreso, max = ahorro(crowd), eq = null, o0 = x.otras ? x.otras(0) : null, tope = crowd + (o0 ? o0.deuda - o0.dejada : 0), maxT = ahorro(tope);
        if (falta <= 0) eq = 0; else if (maxT >= falta) { var lo = 0, hi = tope; for (var i = 0; i < 50; i++) { var md = (lo + hi) / 2; if (ahorro(md) >= falta) hi = md; else lo = md; } eq = hi; }
        var fila = function (p) { var m = p * x.sedes * x.tc, d = pagoDeuda(prest, m, x.tc, x.interes), eg = x.base - baja(d); return { usd: p, entra: r2(m), queda: d.deudaDespues, egreso: r2(eg), ingreso: r2(x.ingreso), resultado: r2(x.ingreso - eg), sobra: d.sobra, libre: x.otras ? x.otras(d.sobra).libre : d.sobra }; };
        return { crowd: r2(crowd), usdEquilibrio: eq == null ? null : usd(eq), usdTodo: usd(crowd), usdLibre: x.otras ? usd(tope) : null, sinDeuda: r2(x.ingreso - (x.base - max)), fila: fila };
    }
    /* Arma la proyección de la migración sobre las otras dos ya calculadas (mismos meses):
       L = «limpio» (costos de las sucursales), C = «crowdfunding» (todo). Desde cfg.mes:
       ingresos = ventas de la red × (regalía + fee) % (+ precio y cuota × sedes el mes de la migración);
       egresos = todo − costos de las sucursales + costo de la central × sedes. Antes de cfg.mes, igual que C. */
    function migracion(L, C, cfg, prest) {
        var tc = cfg.tc > 0 ? cfg.tc : 0, pct = (cfg.regalia + (cfg.backoffice_on ? cfg.backoffice : 0)) / 100;
        var desde = cfg.mes && cfg.mes >= C.mesHoy ? cfg.mes : sumarMes(C.mesHoy, 1), n = cfg.sedes;
        var entra = n * (cfg.cuota_usd + cfg.precio_usd) * tc, y0 = +C.mesHoy.slice(0, 4), sube = 1 + ((C.ajustes || {}).crec_gas || 0) / 100;
        /* la central: la planilla de egresos (sube como los demás gastos) o, sin ella, los USD por sucursal */
        var centralDe = function (k) { return cfg.central_mes > 0 ? r2(cfg.central_mes * Math.pow(sube, Math.max(0, +k.slice(0, 4) - y0))) : n * cfg.central_usd * tc; };
        /* lo que entra por la venta paga el crowdfunding; a la caja va solo lo que sobra */
        if (cfg.otras) prest = (prest || []).filter(function (l) { return !esPE(l.grupo); });
        var D = prest && prest.length ? pagoDeuda(prest, entra, tc, C.extraMes) : null, ahorro = D ? D.ahorroMes : 0;
        /* y con lo que sobra, bancos y terceros (pedido de Dirección, 25/12/2026); lo que queda después es lo libre */
        var X = cfg.otras && D ? pagarOtras(cfg.otras, D.sobra) : null, caja = X ? X.libre : D ? D.sobra : entra, sobreAnio = function (k) { return Math.pow(sube, Math.max(0, +k.slice(0, 4) - y0)); };
        /* deuda de crowdfunding (sin bancos, que ya están en el equilibrio) antes y después de la venta */
        var deu = function (c) { return D ? r2(D.lista.reduce(function (s, l) { return s + (l.enPE ? 0 : l[c]); }, 0)) : null; }, d0 = deu("deuda"), d1 = deu("resta");
        if (D && d1 < 1) ahorro = Math.max(ahorro, C.extraMes || 0);
        /* lo que queda se termina de pagar en cfg.anios_deuda años, desde el mes siguiente a la venta (0 = solo intereses) */
        var nCuo = Math.round((cfg.anios_deuda || 0) * 12), plan = D ? planDeuda(D, nCuo) : [], nMes = 0;
        /* cuota de banco que se deja de pagar: del rubro de bancos del mes (cfg.banco_parte de los compromisos), la parte de los créditos eliminados */
        var menosDe = function (o, k, resp) { return r2(cfg.banco_parte != null ? resp * cfg.banco_parte * o.parteBanco : Math.min(o.menosBanco * sobreAnio(k), resp)); };
        var meses = [], anios = [], acum = 0, porAnio = {};
        C.meses.forEach(function (c0, i) {
            var l0 = L.meses[i] || {}, o = Object.assign({}, c0);
            var pl = null;
            if (c0.mes >= desde) {
                pl = plan.length && c0.mes > desde ? plan[nMes++] || { capital: 0, interes: 0, queda: 0 } : null; var central = centralDe(c0.mes);
                o.red = c0.ingresos; o.cobro = c0.ingresos * pct; o.entra = c0.mes === desde ? caja : 0; o.pagoDeuda = c0.mes === desde && D ? D.pagado + (X ? X.pagado : 0) : 0;
                o.ingresos = o.cobro + o.entra; o.fuenteIng = "sim";
                if (c0.egresos != null) {
                    o.sucursales = l0.egresos || 0; o.central = central;
                    o.menosInteres = Math.min(c0.extra || 0, ahorro); o.extra = (c0.extra || 0) - o.menosInteres; o.capital = 0;
                    if (pl) { o.extra = Math.min(o.extra, pl.interes); o.menosInteres = (c0.extra || 0) - o.extra; o.capital = pl.capital; }
                    var qc = X ? Math.min(c0.cuotas || 0, X.quita.cuotas[c0.mes] || 0) : 0, qt = X ? Math.min(c0.temporales || 0, X.quita.temporales[c0.mes] || 0) : 0;
                    if (qc) o.cuotas = r2(c0.cuotas - qc); if (qt) o.temporales = r2(c0.temporales - qt);
                    o.resp = Math.max(0, c0.egresos - o.sucursales - (c0.extra || 0) - (c0.cuotas || 0) - (c0.temporales || 0)); o.menosBanco = X ? menosDe(X, c0.mes, o.resp) : 0;
                    o.egresos = Math.max(0, c0.egresos - o.sucursales - o.menosInteres - qc - qt - o.menosBanco) + central + o.capital; o.fuenteGas = "sim"; o.resultado = o.ingresos - o.egresos;
                }
                o.migrado = true; o.hoy = { ingresos: c0.ingresos, egresos: c0.egresos, extra: c0.extra || 0, cuotas: c0.cuotas || 0, temporales: c0.temporales || 0 };
            }
            if (D && c0.mes >= C.mesHoy) o.deudaCrowd = pl ? pl.queda : c0.mes >= desde ? d1 : d0;
            meses.push(o);
            var y = +o.mes.slice(0, 4), Y = porAnio[y] || (porAnio[y] = { anio: y, ingresos: 0, egresos: null, realIng: 0, realGas: 0, sim: 0 });
            Y.ingresos += o.ingresos;
            if (o.egresos != null) { Y.egresos = (Y.egresos || 0) + o.egresos; Y.ingConGas = (Y.ingConGas || 0) + o.ingresos; }
            if (o.fuenteIng === "real") Y.realIng++; else if (o.fuenteIng === "curso") Y.curso = true;
            if (o.fuenteGas === "real" || (o.fuenteGas === "sin" && o.mes < C.mesHoy)) Y.realGas++;
            if (o.migrado) Y.sim++;
            Y.extra = (Y.extra || 0) + (o.extra || 0); Y.capital = (Y.capital || 0) + (o.capital || 0); if (o.deudaCrowd != null) Y.deudaCrowd = o.deudaCrowd;
        });
        Object.keys(porAnio).sort().forEach(function (y) {
            var Y = porAnio[y];
            Y.resultado = Y.egresos == null ? null : Y.ingConGas - Y.egresos; if (Y.resultado != null) acum += Y.resultado; Y.acumulado = Y.resultado == null ? null : acum;
            Y.margen = Y.resultado != null && Y.ingConGas ? Y.resultado / Y.ingConGas : null;
            Y.fuente = Y.realIng === 12 && Y.realGas === 12 ? "real" : Y.realIng || Y.realGas || Y.curso ? "mixto" : "proy";
            anios.push(Y);
        });
        /* el mes tipo: el primero completo después de la migración (sin la entrada por la venta) */
        var tipo = meses.filter(function (o) { return o.migrado && o.mes > desde && o.egresos != null; })[0] || meses.filter(function (o) { return o.migrado; })[0] || {};
        /* el mes tipo va sin lo que se termina de pagar; esos meses sí están sumados en el año por año */
        var hastaDe = function (c) { var l = meses.filter(function (o) { return o.migrado && o[c] > 0; }); return l.length ? { hasta: l[l.length - 1].mes, total: r2(l.reduce(function (s, o) { return s + o[c]; }, 0)) } : null; };
        var terminan = { cuotas: hastaDe("cuotas"), temporales: hastaDe("temporales") };
        if (tipo.egresos != null) { tipo = Object.assign({}, tipo); tipo.egresos = Math.max(tipo.central + (tipo.extra || 0) + (tipo.capital || 0), tipo.egresos - (tipo.cuotas || 0) - (tipo.temporales || 0)); tipo.resultado = tipo.cobro - tipo.egresos; }
        var gMes = tipo.egresos || 0, iMes = tipo.cobro || 0;
        var mt = D ? metas(prest, { base: gMes + (tipo.menosInteres || 0) - (tipo.capital || 0) + (tipo.menosBanco || 0), otras: cfg.otras ? function (m) { return pagarOtras(cfg.otras, m); } : null, menos: function (o) { return tipo.mes ? menosDe(o, tipo.mes, tipo.resp || 0) : 0; }, cuotas: nCuo, ingreso: iMes, interes: (tipo.hoy || {}).extra || 0, red: tipo.red || 0, pct: pct, sedes: n, tc: tc }) : null;
        return { ajustes: C.ajustes, cfg: cfg, desde: desde, entra: entra, caja: caja, deuda: D, otras: X, crowdAntes: d0, crowdDespues: d1, tipo: tipo, terminan: terminan, metas: mt, vencen: D ? vencimientos(D, desde) : [], ahorroInteres: Math.min(C.extraMes || 0, ahorro), central: tipo.central || 0, plan: plan, finPlan: plan.length ? sumarMes(desde, plan.length) : null, pct: pct * 100, sinTC: !(tc > 0),
            baseIng: { valor: iMes, texto: "regalía " + cfg.regalia + " %" + (cfg.backoffice_on ? " + fee de administración " + cfg.backoffice + " %" : "") + " de lo que venden las sucursales (" + C.baseIng.texto + ")" },
            baseGas: { valor: gMes, texto: "nuestros egresos sin los de las sucursales (créditos bancarios, dieta o remuneración, intereses del crowdfunding que quedan y la central; ya sin préstamos por pagar ni proveedores temporales)" },
            cuotaMes: 0, extraMes: Math.max(0, (C.extraMes || 0) - ahorro), meses: meses, anios: anios, mesHoy: C.mesHoy, estimadoHoy: C.estimadoHoy, realHoy: C.realHoy, ventasRed: tipo.red || 0, sucursalesMes: tipo.sucursales || 0,
            equilibrio: { egresoMes: gMes, ingresoMes: iMes, cobertura: gMes ? iMes / gMes : null, margenMes: iMes - gMes } };
    }
    var AJUSTES = { crec_ing: 5, crec_gas: 5, base_ing: "doce", base_gas: "alto", anios: 12, tipo_cambio: 0, interes_mes: 0, fin_prov: null };
    /* Rubros que terminan (Dirección, 24/12/2026): préstamos por pagar y finiquitos, con las cuotas de la planilla; proveedores
       temporales, cada uno hasta su mes (planTemporales). Quedan los créditos bancarios, la dieta y el crowdfunding. */
    var TERMINA = /prestamo|finiquito|temporal/;
    /* Planes de pago que siguen más allá de lo que trae la planilla (el detalle es privado y el tablero no lo lee). */
    var FIN_PROV = [{ re: /hyrox/, mes: "2027-04" }];
    /* Último mes de un proveedor temporal: lo puesto en Ajustes; si no, su plan conocido; si no, "" = lo que traiga la planilla. */
    function finProv(n, cfg) { var k = norm(n); if (cfg && cfg[k] != null) return cfg[k]; var f = FIN_PROV.filter(function (x) { return x.re.test(k); })[0]; return f ? f.mes : ""; }
    /* Lo que paga por mes cada proveedor: el monto más alto de los últimos 3 meses de la planilla. Lo guardado vale mientras
       su plan siga vigente (la planilla pone en 0 lo que ya se pagó). meses = [[{ n, monto }], …] */
    function listaTemporales(meses, guardado, cfg, mesHoy) {
        var o = {};
        /* el Historial abrevia nombres («Camión X» por «Camión X (Fulano)»): es el mismo proveedor, queda el nombre completo */
        var igual = function (k) { return o[k] ? k : Object.keys(o).filter(function (j) { return Math.min(j.length, k.length) >= 6 && (j.indexOf(k) === 0 || k.indexOf(j) === 0); })[0]; };
        (meses || []).forEach(function (l) { l.forEach(function (x) {
            var k = norm(x.n); if (!k || !(x.monto > 0)) return;
            var j = igual(k), v = j ? o[j] : null, n = v && v.n.length >= x.n.length ? v.n : x.n; if (j) delete o[j];
            o[norm(n)] = { n: n, monto: v ? Math.max(v.monto, x.monto) : x.monto };
        }); });
        (guardado || []).forEach(function (x) { var k = norm(x.n); if (finProv(x.n, cfg) >= mesHoy && !(o[k] && o[k].monto >= x.monto)) o[k] = { n: x.n, monto: x.monto }; });
        return Object.keys(o).sort().map(function (k) { return o[k]; });
    }
    /* { mes: monto } de los meses que vienen, sumando a cada proveedor hasta su último mes. */
    function planTemporales(lista, cfg, mesHoy) {
        var m = {};
        (lista || []).forEach(function (x) { var f = finProv(x.n, cfg); for (var k = sumarMes(mesHoy, 1), i = 0; k <= f && i < 240; k = sumarMes(k, 1), i++) m[k] = r2((m[k] || 0) + x.monto); });
        return m;
    }

    function norm(s) { return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    function mesK(y, m) { return y + "-" + pad(m); }
    function r2(n) { return Math.round(n * 100) / 100; }
    /* «1.234,56», «  -   », «(500)» -> número (vacío o guion = 0) */
    function monto(v) {
        var t = String(v == null ? "" : v).trim(); if (!t || /^[-–—]+$/.test(t)) return 0;
        var neg = /^\(.*\)$/.test(t) || /^-/.test(t), d = t.replace(/[^\d.,]/g, ""); if (!d) return 0;
        var p = d.lastIndexOf("."), c = d.lastIndexOf(",");
        if (p >= 0 && c >= 0) d = p > c ? d.replace(/,/g, "") : d.replace(/\./g, "").replace(",", ".");
        else if (c >= 0) d = /^\d{1,3}(,\d{3})+$/.test(d) ? d.replace(/,/g, "") : d.replace(",", ".");
        else if (p >= 0 && /^\d{1,3}(\.\d{3})+$/.test(d)) d = d.replace(/\./g, "");
        var n = Number(d); return isFinite(n) ? (neg ? -n : n) : 0;
    }
    /* «Enero (2026)», «Ene-2026», «enero 26» -> «2026-01» (sin año: el año dado) */
    function mesDe(t, anioDef) {
        var x = norm(t); if (!x || /total/.test(x)) return null;
        var m = -1; MESES.forEach(function (n, i) { if (m < 0 && (x.indexOf(n) === 0 || x.indexOf(n.slice(0, 3)) === 0 || (n === "septiembre" && x.indexOf("set") === 0))) m = i + 1; });
        if (m < 0) return null;
        var y = /(20\d\d)/.exec(x); return mesK(y ? +y[1] : anioDef, m);
    }

    /* Grilla CSV de la pestaña resumen («DETALLE» + meses) -> { meses, rubros: [{nombre, fuera, porMes}] } o null. */
    function leerResumen(grilla, anioDef) {
        var g = (grilla || []).map(function (f) { return (f || []).map(function (x) { return String(x == null ? "" : x); }); });
        var i0 = -1; for (var i = 0; i < Math.min(g.length, 6); i++) if (/^(detalle|concepto|rubro|cuenta)s?$/.test(norm(g[i][0]))) { i0 = i; break; }
        if (i0 < 0) return null;
        var cols = [];
        g[i0].forEach(function (t, j) { if (!j) return; var k = mesDe(t, anioDef); if (k) cols.push({ j: j, k: k }); });
        if (cols.length < 2) return null;
        var rubros = [];
        for (var r = i0 + 1; r < g.length; r++) {
            var n = String(g[r][0] || "").replace(/\s+/g, " ").trim(), nn = norm(n);
            if (!nn || /^(sub)?total/.test(nn) || /^[-–—]+$/.test(nn)) continue;
            var pm = {}; cols.forEach(function (c) { pm[c.k] = r2((pm[c.k] || 0) + monto(g[r][c.j])); });
            rubros.push({ nombre: n, fuera: FUERA.test(nn), porMes: pm });
        }
        return rubros.length ? { meses: cols.map(function (c) { return c.k; }), rubros: rubros } : null;
    }
    /* Egresos por mes: «limpio» deja afuera las cinco categorías; «normal» suma todo. */
    function egresos(res, modo) {
        var m = {}; if (!res) return m;
        res.meses.forEach(function (k) { m[k] = 0; });
        res.rubros.forEach(function (r) { if (modo === "normal" || !r.fuera) Object.keys(r.porMes).forEach(function (k) { m[k] = r2((m[k] || 0) + r.porMes[k]); }); });
        return m;
    }
    /* Intereses del crowdfunding por mes, de las cifras clave «Interés al año · …» de la planilla (puntos-logica).
       Lo que está en dólares pasa a la moneda del país con el tipo de cambio de los ajustes (sin él no se suma). */
    function interesMes(claves, monedaDe, mon, tipoCambio) {
        var tot = 0, sinTC = 0, det = [];
        (claves || []).forEach(function (c) {
            if (!/^inter[eé]s al a[nñ]o/i.test(c.t || "") || !(c.n > 0)) return;
            var mo = monedaDe ? monedaDe(c.col, "", mon) : mon, v = c.n;
            if (mo === "USD") { if (!(tipoCambio > 0)) { sinTC += c.n; return; } v = c.n * tipoCambio; }
            else if (mo !== mon) return;
            tot += v; det.push({ t: c.t, anual: r2(v) });
        });
        return { mes: r2(tot / 12), anual: r2(tot), sinTipoCambioUSD: r2(sinTC), detalle: det };
    }
    function ajustes(a) {
        var o = {}; Object.keys(AJUSTES).forEach(function (k) { o[k] = a && a[k] != null && a[k] !== "" ? a[k] : AJUSTES[k]; });
        ["crec_ing", "crec_gas", "tipo_cambio", "interes_mes"].forEach(function (k) { o[k] = Number(o[k]); if (!isFinite(o[k])) o[k] = AJUSTES[k]; });
        /* Antes de la versión 2 la partida guardada era «tres»: Dirección pidió proyectar con el histórico. */
        /* Dirección (12/2026): proyectar con el promedio de los últimos 12 meses de ingresos. Lo guardado antes de la versión 3
           («tres» o «historico») pasa a ese; lo que se elija después se respeta. */
        if (!(a && a.v >= 3) && (o.base_ing === "tres" || o.base_ing === "historico")) o.base_ing = "doce";
        if (["doce", "historico", "tres", "ultimo", "curso"].indexOf(o.base_ing) < 0) o.base_ing = AJUSTES.base_ing;
        /* Antes de la versión 4 los egresos partían del último mes de la planilla, que es un mes futuro cargado a medias
           (solo alquileres): lo guardado antes pasa a «alto»; lo que se elija después se respeta. */
        if (!(a && a.v >= 4)) o.base_gas = AJUSTES.base_gas;
        var fp = {}; Object.keys(o.fin_prov || {}).forEach(function (k) { var v = String(o.fin_prov[k] || ""); fp[k] = /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : ""; }); o.fin_prov = fp;
        o.v = 4;
        if (["alto", "tres", "ultimo"].indexOf(o.base_gas) < 0) o.base_gas = AJUSTES.base_gas;
        o.anios = Math.max(1, Math.min(20, Math.round(Number(o.anios) || 12)));
        return o;
    }
    function prom(l) { return l.length ? l.reduce(function (s, x) { return s + x; }, 0) / l.length : 0; }

    /* Historial: lo real de los meses cerrados (ingresos y egresos de cada versión). Devuelve lo que hay que guardar
       y los datos completos (lo leído hoy manda; lo que ya no está en la planilla sale del historial). */
    function unirHistorial(hist, hoy, ingresos, egr) {
        hist = hist || {}; var mesHoy = hoy.slice(0, 7), nuevo = {}, cambio = false;
        Object.keys(hist).forEach(function (k) { nuevo[k] = Object.assign({}, hist[k]); });
        var meses = {}; Object.keys(ingresos || {}).concat(Object.keys(egr.limpio || {}), Object.keys(egr.normal || {})).forEach(function (k) { if (k < mesHoy) meses[k] = 1; });
        Object.keys(meses).forEach(function (k) {
            var h = nuevo[k] || {}, n = {};
            if (ingresos && ingresos[k] > 0) n.ing = Math.round(ingresos[k]);
            if (egr.limpio && k in egr.limpio) n.limpio = egr.limpio[k];
            if (egr.normal && k in egr.normal) n.normal = egr.normal[k];
            /* ingresos: manda lo leído hoy; egresos: lo más alto (la planilla pone en 0 lo que ya se pagó) */
            Object.keys(n).forEach(function (c) { var v = c === "ing" || !(h[c] > n[c]) ? n[c] : h[c]; if (h[c] !== v) { h[c] = v; cambio = true; } });
            if (Object.keys(h).length) nuevo[k] = h;
        });
        var ing = Object.assign({}, ingresos), lim = Object.assign({}, egr.limpio), nor = Object.assign({}, egr.normal);
        Object.keys(nuevo).forEach(function (k) {
            var h = nuevo[k];
            if (!(ing[k] > 0) && h.ing > 0) ing[k] = h.ing;
            if (h.limpio != null && (!(k in lim) || h.limpio > lim[k])) lim[k] = h.limpio;
            if (h.normal != null && (!(k in nor) || h.normal > nor[k])) nor[k] = h.normal;
        });
        return { historial: nuevo, cambio: cambio, ingresos: ing, egresos: { limpio: lim, normal: nor } };
    }

    function sumarMes(k, n) { var y = +k.slice(0, 4), m = +k.slice(5, 7) - 1 + n; return mesK(y + Math.floor(m / 12), ((m % 12) + 12) % 12 + 1); }
    /* Tendencia: los últimos 12 meses cerrados contra los 12 anteriores (entre 0,7 y 1,3). Sin dos años de historia: null. */
    function tendencia(ing, mesHoy) {
        var cerr = []; for (var k = sumarMes(mesHoy, -24); k < mesHoy; k = sumarMes(k, 1)) cerr.push(ing[k] || 0);
        var p = cerr.slice(0, 12).reduce(function (s, x) { return s + x; }, 0), u = cerr.slice(12).reduce(function (s, x) { return s + x; }, 0);
        if (cerr.slice(0, 12).some(function (x) { return !(x > 0); }) || !(p > 0)) return null;
        return Math.min(1.3, Math.max(0.7, u / p));
    }
    function baseIngresos(ing, mesHoy, estimadoHoy, modo) {
        var cerrados = Object.keys(ing).filter(function (k) { return k < mesHoy && ing[k] > 0; }).sort();
        if (modo === "historico") { var tz = tendencia(ing, mesHoy); if (tz != null) return { valor: null, tendencia: tz, texto: "el mismo mes del año pasado × la tendencia de los últimos 12 meses (" + (tz >= 1 ? "+" : "−") + Math.abs(Math.round((tz - 1) * 100)) + " %); desde el segundo año, el crecimiento de los ajustes" }; }
        if (modo === "doce") {
            var d = cerrados.filter(function (k) { return k >= sumarMes(mesHoy, -12); });
            if (d.length) return { valor: prom(d.map(function (k) { return ing[k]; })), doce: true, texto: "el promedio de los últimos 12 meses cerrados (" + d[0] + " a " + d[d.length - 1] + (d.length < 12 ? ", " + d.length + " con ventas" : "") + "); desde el segundo año, el crecimiento de los ajustes" };
        }
        if (modo === "curso" && estimadoHoy > 0) return { valor: estimadoHoy, texto: "el mes en curso estimado a fin de mes" };
        if (modo === "ultimo" && cerrados.length) { var u = cerrados[cerrados.length - 1]; return { valor: ing[u], texto: "el último mes cerrado (" + u + ")" }; }
        var t = cerrados.slice(-3); if (!t.length) return { valor: estimadoHoy || 0, texto: "el mes en curso estimado" };
        return { valor: prom(t.map(function (k) { return ing[k]; })), texto: "el promedio de " + t[0] + " a " + t[t.length - 1] };
    }
    /* Egreso por mes de partida. Nunca sale de un mes futuro: la planilla los trae a medias (solo alquileres).
       «alto» = el mes más alto de los últimos 3 (la planilla pone en 0 lo que ya se pagó y carga los sueldos sobre la fecha). */
    function baseEgresos(gas, modo, mesHoy) {
        var con = Object.keys(gas).filter(function (k) { return gas[k] > 0 && (!mesHoy || k <= mesHoy); }).sort();
        if (!con.length) return { valor: 0, texto: "sin egresos en la planilla" };
        if (modo === "tres") { var t = con.slice(-3); return { valor: prom(t.map(function (k) { return gas[k]; })), mes: t[t.length - 1], texto: "el promedio de " + t[0] + " a " + t[t.length - 1] }; }
        var u = con[con.length - 1];
        if (modo === "alto") { con.slice(-3).forEach(function (k) { if (gas[k] >= gas[u]) u = k; }); return { valor: gas[u], mes: u, texto: "el mes más alto de los últimos 3 de la planilla (" + u + ")" }; }
        return { valor: gas[u], mes: u, texto: "el último mes de la planilla hasta hoy (" + u + ")" };
    }

    /* Proyección mes a mes y por año. d = { ingresos, egresos (de la versión), cuotas, extraMes (intereses), hoy, ajustes }
       cuotas = { mes: monto }: lo que está dentro de egresos pero termina (préstamos por pagar y finiquitos). No se repite
       para siempre: en los meses que vienen vale lo que la planilla trae de cada mes, sin crecimiento.
       temporales = { mes: monto }: proveedores temporales, igual que las cuotas (planTemporales arma los meses que vienen). */
    function proyectar(d) {
        var A = ajustes(d.ajustes), hoy = d.hoy, mesHoy = hoy.slice(0, 7), y0 = +hoy.slice(0, 4);
        var diasMes = new Date(Date.UTC(y0, +hoy.slice(5, 7), 0)).getUTCDate(), dia = +hoy.slice(8, 10);
        var ing = d.ingresos || {}, gas = d.egresos || {}, cuo = d.cuotas || {}, tmp = d.temporales || {}, extra = d.extraMes || 0;
        var fijo = {}; Object.keys(gas).forEach(function (k) { fijo[k] = Math.max(0, gas[k] - (cuo[k] || 0) - (tmp[k] || 0)); });   // en los meses que vienen, el plan puede no estar en gas: queda en 0 y manda la base
        var realHoy = ing[mesHoy] || 0, estHoy = dia > 0 ? realHoy / dia * diasMes : realHoy;
        var bi = baseIngresos(ing, mesHoy, estHoy, A.base_ing), bg = baseEgresos(fijo, A.base_gas, mesHoy);
        var temp = function (k) { return tmp[k] || 0; };
        var desde = Object.keys(ing).concat(Object.keys(gas)).filter(function (k) { return k < mesHoy; }).sort()[0], yIni = desde ? Math.min(y0, +desde.slice(0, 4)) : y0;
        var primerGas = Object.keys(gas).filter(function (k) { return gas[k] > 0; }).sort()[0];
        var meses = [], anios = [], acum = 0, val = {}, prom3 = bi.valor || 0;
        Object.keys(ing).forEach(function (k) { if (k < mesHoy) val[k] = ing[k]; });
        if (bi.tendencia != null) { var c3 = Object.keys(ing).filter(function (k) { return k < mesHoy && ing[k] > 0; }).sort().slice(-3); prom3 = prom(c3.map(function (k) { return ing[k]; })); }
        for (var y = yIni; y <= y0 + A.anios; y++) {
            var k0 = y - y0, fi = Math.pow(1 + A.crec_ing / 100, Math.max(0, k0)), fg = Math.pow(1 + A.crec_gas / 100, Math.max(0, k0));
            var Y = { anio: y, ingresos: 0, egresos: null, realIng: 0, realGas: 0 };
            for (var m = 1; m <= 12; m++) {
                var k = mesK(y, m), o = { mes: k };
                /* el mes en curso NO se estima con lo cobrado hasta hoy: vale lo proyectado (el promedio) hasta que cierra;
                   recién al cerrar entra lo real. Los 12 meses desde el de hoy son el primer año proyectado. */
                var n = 0, kk = k; if (k >= mesHoy) while (kk >= mesHoy) { kk = sumarMes(kk, -12); n++; }
                if (k < mesHoy) { o.ingresos = ing[k] || 0; o.fuenteIng = "real"; }
                else if (bi.tendencia != null) {
                    /* la temporada del último año real (el mismo mes) × la tendencia; desde el segundo año, el crecimiento de los ajustes */
                    var ant = val[kk]; o.ingresos = (ant > 0 ? ant : prom3) * bi.tendencia * Math.pow(1 + A.crec_ing / 100, n - 1); o.fuenteIng = "proy";
                }
                else if (bi.doce) {
                    /* el promedio de los últimos 12 meses; desde el segundo año proyectado, el crecimiento de los ajustes */
                    o.ingresos = bi.valor * Math.pow(1 + A.crec_ing / 100, n - 1); o.fuenteIng = "proy";
                }
                else { o.ingresos = bi.valor * fi; o.fuenteIng = "proy"; }
                if (k === mesHoy) { o.fuenteIng = "curso"; o.realHasta = realHoy; }
                val[k] = o.ingresos;
                /* lo que la planilla trae del mes (los que vienen, solo si tiene monto y no es menos que la base) */
                if (k in gas && (k <= mesHoy || fijo[k] >= bg.valor * fg)) { o.egresos = k <= mesHoy ? gas[k] : fijo[k] + (cuo[k] || 0) + temp(k); o.fuenteGas = k <= mesHoy ? "real" : "plan"; }
                else if (k < mesHoy && (!primerGas || k < primerGas)) { o.egresos = null; o.fuenteGas = "sin"; }   // antes de la planilla: sin dato (no se inventa)
                else if (!(bg.valor > 0) && !extra) { o.egresos = null; o.fuenteGas = "sin"; }   // sin planilla: no hay egreso que proyectar
                else { o.egresos = bg.valor * fg + (cuo[k] || 0) + temp(k); o.fuenteGas = "proy"; }
                o.cuotas = o.egresos != null ? cuo[k] || 0 : 0; o.temporales = o.egresos != null ? temp(k) : 0;
                if (o.egresos != null) { o.egresos += extra; o.extra = extra; o.resultado = o.ingresos - o.egresos; } else { o.extra = 0; o.resultado = null; }
                meses.push(o);
                Y.ingresos += o.ingresos;
                if (o.egresos != null) { Y.egresos = (Y.egresos || 0) + o.egresos; Y.ingConGas = (Y.ingConGas || 0) + o.ingresos; }
                if (o.fuenteIng === "real") Y.realIng++; else if (o.fuenteIng === "curso") Y.curso = true;
                if (o.fuenteGas === "real" || (o.fuenteGas === "sin" && k < mesHoy)) Y.realGas++;
            }
            /* el resultado del año cuenta solo los meses que tienen egresos (los de antes de la planilla no) */
            Y.resultado = Y.egresos == null ? null : Y.ingConGas - Y.egresos; if (Y.resultado != null) acum += Y.resultado; Y.acumulado = Y.resultado == null ? null : acum;
            Y.margen = Y.resultado != null && Y.ingConGas ? Y.resultado / Y.ingConGas : null;
            Y.fuente = Y.realIng === 12 && Y.realGas === 12 ? "real" : Y.realIng || Y.realGas || Y.curso ? "mixto" : "proy";
            anios.push(Y);
        }
        var cuotaHoy = cuo[mesHoy] || 0, tempHoy = tmp[mesHoy] || 0, gMes = bg.valor + cuotaHoy + tempHoy + extra;
        /* con el histórico, el ingreso por mes de partida es el promedio de los próximos 12 meses proyectados */
        if (bi.tendencia != null) { var p12 = meses.filter(function (o) { return o.mes > mesHoy; }).slice(0, 12); bi.valor = prom(p12.map(function (o) { return o.ingresos; })); }
        return { ajustes: A, baseIng: bi, baseGas: bg, cuotaMes: cuotaHoy, tempMes: tempHoy, extraMes: extra, meses: meses, anios: anios, mesHoy: mesHoy, estimadoHoy: estHoy, realHoy: realHoy,
            equilibrio: { egresoMes: gMes, ingresoMes: bi.valor, cobertura: gMes ? bi.valor / gMes : null, margenMes: bi.valor - gMes } };
    }

    /* Cuántos meses cerrados del año en curso tienen menos de la mitad de los egresos de un mes normal: la planilla pone en 0 lo ya pagado. */
    function egresosIncompletos(p) {
        var b = p.baseGas && p.baseGas.valor, y = p.mesHoy.slice(0, 4); if (!(b > 0)) return 0;
        return p.meses.filter(function (m) { return m.mes.slice(0, 4) === y && m.mes < p.mesHoy && m.egresos != null && m.egresos - (m.extra || 0) < b / 2; }).length;
    }

    /* ---------- respaldo de los egresos: qué renglones de la planilla suman cada rubro en un mes ---------- */
    /* Renglones de una pestaña (o de su «Historial») con monto en el mes k: [{ n, monto }]. Sin totales ni subtotales de
       grupo; en Servicios, el grupo (Agua, Luz, Internet) va adelante. P = PUNTOS (lectura de la planilla).
       conCeros: también los que están en 0 (para saber si dos hojas son la misma lista). */
    function renglones(P, g, k, hoy, conCeros) {
        var h = P.ordenar(g || []); if (!h.filas.length) return [];
        var d = P.fija(h.cab), col = -1;
        P.columnasFecha(h.cab, hoy || new Date(), d > 0 ? d : undefined, h.titulo).forEach(function (c) { if (!c.f.d && mesK(c.f.y, c.f.m) === k) col = c.j; });
        if (col < 0) { if (!conCeros) return []; }
        var filas = h.filas.filter(function (f) { return !P.esFilaTotal(f, h.num); });
        var txt = h.cab.map(function (c, j) { return j; }).filter(function (j) { return !(j && h.num[j]) && !/fecha|gesti[oó]n/i.test(h.cab[j]); });
        /* una columna que dice siempre lo mismo («Planilla de Sueldo», «Creditos Bancarios») no distingue nada: fuera */
        var utiles = txt.filter(function (j) { var v = {}; filas.forEach(function (f) { if (f[j]) v[norm(f[j])] = 1; }); return Object.keys(v).length > 1; });
        if (utiles.length) txt = utiles;
        var textos = function (f) { return txt.filter(function (j) { return f[j] && !/^\d+$/.test(f[j]); }); };
        var cu = filas.map(function (f) { return textos(f).length; }).filter(function (n) { return n; }).sort(function (a, b) { return a - b; }), tip = cu.length ? cu[Math.floor(cu.length / 2)] : 1;
        var grupo = "", out = [];
        filas.forEach(function (f) {
            var t = textos(f).map(function (j) { return f[j]; }); if (!t.length) return;
            if (tip > 1 && t.length === 1 && !/oficina|corporativ/i.test(t[0])) { grupo = t[0]; return; }
            var x = col < 0 ? null : P.numero(f[col]), n = x && !x.pct && x.n > 0 ? r2(x.n) : 0;
            if (n || conCeros) out.push({ n: (grupo ? grupo + " · " : "") + t.join(" · "), monto: n });
        });
        return out;
    }
    /* ¿El «Historial» es de esta pestaña? Un enlace mal puesto (Sueldos apuntaba al de Proveedores Fijos) no cuenta:
       tiene que compartir por lo menos la mitad de los renglones. */
    function mismaLista(P, tab, otra, k, hoy) {
        var a = {}, b = {}; renglones(P, tab, k, hoy, true).forEach(function (r) { a[norm(r.n)] = 1; }); renglones(P, otra, k, hoy, true).forEach(function (r) { b[norm(r.n)] = 1; });
        var ka = Object.keys(a), kb = Object.keys(b); if (!ka.length || !kb.length) return !ka.length;
        return ka.filter(function (x) { return b[x]; }).length >= Math.min(ka.length, kb.length) / 2;
    }
    /* Subtotales escritos como un renglón más («CREDITOS CON COOPERATIVAS» = la suma de los que siguen): fuera, pero solo
       si así la lista da justo el TOTAL de la hoja. */
    function sinSubtotales(l, total) {
        var suma = function (x) { return x.reduce(function (a, r) { return a + r.monto; }, 0); };
        if (!(total > 0) || suma(l) - total < 1) return l;
        var out = l.filter(function (r, i) { var s = 0; for (var j = i + 1; j < l.length; j++) { s += l[j].monto; if (Math.abs(s - r.monto) < 0.02) return false; if (s > r.monto) break; } return true; });
        return Math.abs(suma(out) - total) < 1 ? out : l;
    }
    /* El respaldo de un rubro en un mes: la hoja que más suma (la pestaña o su Historial), y lo que falta para llegar al
       costo que usa el proyectado (monto que figuró antes y hoy ya no está en la planilla). fuentes: [{ hist, g }] */
    function respaldo(P, fuentes, k, costo, hoy) {
        var mejor = { filas: [], suma: 0, hist: false };
        (fuentes || []).forEach(function (f) {
            var l = sinSubtotales(renglones(P, f.g, k, hoy), P.costosTab(f.g, hoy || new Date())[k]), s = r2(l.reduce(function (a, x) { return a + x.monto; }, 0));
            if (s > mejor.suma) mejor = { filas: l, suma: s, hist: !!f.hist, cargado: !!f.cargado };
        });
        mejor.filas.sort(function (a, b) { return b.monto - a.monto; });
        var dif = r2((costo || 0) - mejor.suma); mejor.sinRespaldo = Math.abs(dif) >= 1 ? dif : 0;
        return mejor;
    }

    var API = { pagoDeuda: pagoDeuda, planDeuda: planDeuda, expansion: expansion, promedios: promedios, nuevas: nuevas, saldoDe: saldoDe, originalDe: originalDe, otrasDeudas: otrasDeudas, pagarOtras: pagarOtras, esPE: esPE, central: central, porGrupo: porGrupo, deudas: deudas, interesPrest: interesPrest, metas: metas, vencimientos: vencimientos, migracion: migracion, migracionCfg: migracionCfg, MIGRACION: MIGRACION, renglones: renglones, mismaLista: mismaLista, respaldo: respaldo, FUERA: FUERA, TERMINA: TERMINA, finProv: finProv, listaTemporales: listaTemporales, planTemporales: planTemporales, ESCENARIOS: ESCENARIOS, AJUSTES: AJUSTES, norm: norm, monto: monto, mesDe: mesDe, leerResumen: leerResumen, egresos: egresos, interesMes: interesMes, ajustes: ajustes, unirHistorial: unirHistorial, baseIngresos: baseIngresos, baseEgresos: baseEgresos, proyectar: proyectar, egresosIncompletos: egresosIncompletos, tendencia: tendencia, sumarMes: sumarMes };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    raiz.PROYECTADO = API;
})(typeof window !== "undefined" ? window : globalThis);
