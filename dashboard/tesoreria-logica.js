/* =====================================================================================================
   Tesorería a 13 semanas (Puntos de equilibrio) y resultado por sede (Tablero de sedes): solo cuentas, sin red ni
   pantalla. Se prueba en pruebas/tesoreria.test.js. Vale igual para Bolivia y Paraguay.

   De dónde sale cada egreso, en este orden y sin repetir:
   1. «fecha»    lo que el servidor lee de las planillas de detalle, con su vencimiento (pago_compromiso/actual).
   2. «planilla» lo que la portada del punto de equilibrio tiene de más para ese rubro y mes (va a fin de mes).
   3. «estimado» en los meses que vienen, lo que falta para llegar al costo habitual del rubro.
   4. «interes»  intereses de inversionistas, si la lista del servidor no los trae ya.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var SEMANAS = 13;
    /* rubros que no se repiten solos todos los meses: no se estiman */
    var NO_ESTIMAR = /temporal|finiquito|prestamo/;
    function norm(t) { return String(t == null ? "" : t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^\s*\d+\s*\.\s*/, "").replace(/\s+/g, " ").trim(); }
    function rubroDe(t) { return norm(String(t || "").split(" · ")[0]); }
    function p2(n) { return (n < 10 ? "0" : "") + n; }
    function utc(iso) { return new Date(iso + "T00:00:00Z"); }
    function mas(iso, n) { var d = utc(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
    function dias(a, b) { return Math.round((utc(b) - utc(a)) / 864e5); }
    function lunesDe(iso) { return mas(iso, -((utc(iso).getUTCDay() + 6) % 7)); }
    function diasMes(k) { return new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7), 0)).getUTCDate(); }
    function finMes(k) { return k + "-" + p2(diasMes(k)); }
    function sigMes(k) { var y = +k.slice(0, 4), m = +k.slice(5, 7) + 1; return m > 12 ? (y + 1) + "-01" : y + "-" + p2(m); }
    function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

    /* Interés mensual de la lista de inversionistas (PUNTOS.inversionistas): { mensual, sinTc }. sinTc: dólares al mes
       que no se pudieron pasar a moneda del país por falta de tipo de cambio. */
    function interesMensual(lista, tc) {
        var r = { mensual: 0, sinTc: 0, n: 0 };
        (lista || []).forEach(function (x) {
            var v = (Number(x.saldo) || 0) * (Number(x.tasa) || 0) / 1200; if (!(v > 0)) return;
            r.n++;
            /* sin pagos anotados en la planilla: no sale de la caja del mes, va aparte */
            if (x.sinPago) { if (x.moneda !== "USD" || tc > 0) r.aparte = r2((r.aparte || 0) + v * (x.moneda === "USD" ? tc : 1)); else r.sinTc += v; return; }
            if (x.moneda !== "USD") r.mensual += v; else if (tc > 0) r.mensual += v * tc; else r.sinTc += v;
        });
        r.mensual = r2(r.mensual); r.sinTc = r2(r.sinTc); return r;
    }

    /* Días que pasan desde el 1.º del mes de la cuota hasta que vence, por rubro (la mediana de lo que trae la lista). */
    function plazos(lista) {
        var por = {}, out = {};
        lista.forEach(function (x) { if (x.sinDia || !x.anio || !x.mes) return; var k = rubroDe(x.rubro); (por[k] = por[k] || []).push(dias(x.anio + "-" + p2(x.mes) + "-01", x.vence)); });
        Object.keys(por).forEach(function (k) { var l = por[k].sort(function (a, b) { return a - b; }); out[k] = l[Math.floor(l.length / 2)]; });
        return out;
    }

    /* o: { hoy, ingresos: [{ mes, ing }] (PUNTOS.proyectarIngresos), lista (compromisos del servidor), portada:
       { 'AAAA-MM': { rubros: { nombre: pendiente } } }, base: { rubro: costo habitual }, interes (por mes), tc,
       saldo (caja y bancos hoy, o null), factor (1 = lo proyectado; 0.9 = 10 % menos) } */
    function calcular(o) {
        var hoy = o.hoy, mesHoy = hoy.slice(0, 7), ini = lunesDe(hoy), fin = mas(ini, SEMANAS * 7 - 1), lista = o.lista || [];
        var factor = o.factor > 0 ? o.factor : 1, items = [], atrasados = [], sinTc = 0, conocido = {};
        var sumarConocido = function (rub, mes, n) { var k = rub + "|" + mes; conocido[k] = (conocido[k] || 0) + n; };
        var poner = function (x) { (x.vence < hoy || x.deAtrasos ? atrasados : items).push(x); };

        /* 1. con fecha */
        lista.forEach(function (c) {
            var n = Number(c.saldo) || 0; if (!(n > 0) || !c.vence) return;
            if (c.moneda === "USD") { if (!(o.tc > 0)) { if (c.vence <= fin) sinTc += n; return; } n = n * o.tc; }
            if (c.origen !== "prestamos" && c.anio && c.mes) sumarConocido(rubroDe(c.rubro), c.anio + "-" + p2(c.mes), n);
            poner({ vence: c.vence, monto: r2(n), rubro: c.rubro || "", concepto: c.concepto || c.rubro || "", tipo: "fecha", deAtrasos: !!c.deAtrasos });
        });
        /* 2. lo que la portada tiene de más */
        Object.keys(o.portada || {}).sort().forEach(function (mes) {
            var rs = (o.portada[mes] && o.portada[mes].rubros) || {};
            Object.keys(rs).forEach(function (nom) {
                var k = rubroDe(nom), falta = r2(rs[nom] - (conocido[k + "|" + mes] || 0)); if (!(falta > 1)) return;
                sumarConocido(k, mes, falta);
                poner({ vence: finMes(mes), monto: falta, rubro: nom, concepto: nom + " · sin fecha en la planilla", tipo: "planilla" });
            });
        });
        /* 3. lo habitual de los meses que vienen */
        var pl = plazos(lista), mesFin = fin.slice(0, 7);
        for (var m = sigMes(mesHoy); m <= mesFin; m = sigMes(m)) Object.keys(o.base || {}).forEach(function (nom) {
            var k = rubroDe(nom); if (NO_ESTIMAR.test(k)) return;
            var falta = r2(o.base[nom] - (conocido[k + "|" + m] || 0)); if (!(falta > 1)) return;
            poner({ vence: pl[k] != null ? mas(m + "-01", pl[k]) : finMes(m), monto: falta, rubro: nom, concepto: nom + " · lo habitual", tipo: "estimado" });
        });
        /* 4. intereses de inversionistas */
        var yaTrae = lista.some(function (c) { return c.origen === "prestamos"; });
        if (!yaTrae && o.interes > 0) for (var q = mesHoy; q <= mesFin; q = sigMes(q)) poner({ vence: finMes(q), monto: r2(o.interes), rubro: "Intereses de inversionistas", concepto: "Intereses de inversionistas del mes", tipo: "interes" });

        var porMes = {}; (o.ingresos || []).forEach(function (f) { porMes[f.mes] = Number(f.ing) || 0; });
        var suma = function (l) { return r2(l.reduce(function (a, x) { return a + x.monto; }, 0)); };
        var atrasado = suma(atrasados), acum = Number(o.saldo) || 0, sem = [], minimo = Infinity;
        for (var i = 0; i < SEMANAS; i++) {
            var d = mas(ini, i * 7), h = mas(d, 6), ing = 0;
            /* lo de hoy ya está (o va a estar) en la caja que se carga: se cuenta desde mañana */
            for (var x = 0; x < 7; x++) { var dd = mas(d, x), mk = dd.slice(0, 7); if (dd > hoy) ing += (porMes[mk] || 0) / diasMes(mk) * factor; }
            var its = items.filter(function (y) { return y.vence >= d && y.vence <= h; }).sort(function (a, b) { return a.vence < b.vence ? -1 : a.vence > b.vence ? 1 : b.monto - a.monto; });
            var eg = suma(its); acum += ing - eg; minimo = Math.min(minimo, acum);
            sem.push({ desde: d, hasta: h, ing: Math.round(ing), eg: Math.round(eg), neto: Math.round(ing - eg), saldo: Math.round(acum), saldoAtr: Math.round(acum - atrasado), items: its });
        }
        var tot = function (c) { return sem.reduce(function (a, s) { return a + s[c]; }, 0); };
        var est = suma(items.filter(function (y) { return y.vence <= fin && y.tipo !== "fecha"; }));
        var roja = function (c) { for (var j = 0; j < sem.length; j++) if (sem[j][c] < 0) return j; return -1; };
        return { semanas: sem, desde: ini, hasta: fin, conSaldo: o.saldo != null, atrasado: Math.round(atrasado), atrasados: atrasados.sort(function (a, b) { return a.vence < b.vence ? -1 : 1; }),
            ingresos: tot("ing"), egresos: tot("eg"), sinFecha: Math.round(est), sinTc: Math.round(sinTc), interesAparte: !yaTrae && o.interes > 0, roja: roja("saldo"), rojaAtr: roja("saldoAtr"),
            /* caja que hace falta hoy para que ninguna semana cierre en rojo, sin y con lo atrasado */
            necesita: Math.max(0, Math.round((Number(o.saldo) || 0) - minimo)), necesitaAtr: Math.max(0, Math.round((Number(o.saldo) || 0) - minimo + atrasado)) };
    }

    /* Lo pendiente por mes y rubro de la portada. Con varias pestañas enlazadas, lo más alto: suelen repetir lo mismo. */
    function unirPortadas(l) {
        var out = {};
        (l || []).forEach(function (p) { Object.keys(p || {}).forEach(function (mes) { var o = out[mes] || (out[mes] = { rubros: {} }), rs = p[mes].rubros || {};
            Object.keys(rs).forEach(function (r) { o.rubros[r] = Math.max(o.rubros[r] || 0, rs[r]); }); }); });
        return out;
    }

    /* Resultado por sede. sedes: [{ clave, nombre }], costos: { clave: { monto } }, prom: { clave: { prom } }, interes:
       por mes, de toda la empresa (o null si no se sabe): se reparte en partes iguales entre las sedes con costo.
       Una sede con costo y sin ventas no entra en el total: se devuelve en «sinIngreso». */
    function resultadoSedes(sedes, costos, prom, interes) {
        var con = (sedes || []).filter(function (s) { return costos && costos[s.clave]; }), parte = interes == null || !con.length ? null : interes / con.length;
        var r = { sedes: {}, sinIngreso: [], parteInteres: parte == null ? null : Math.round(parte), total: { ingreso: 0, costo: 0, resultado: 0, interes: interes == null ? null : 0, final: interes == null ? null : 0, n: 0 } }, t = r.total;
        con.forEach(function (s) {
            var p = prom && prom[s.clave]; if (!p) { r.sinIngreso.push(s.nombre); r.sedes[s.clave] = null; return; }
            var c = Number(costos[s.clave].monto) || 0, res = p.prom - c, f = parte == null ? null : res - parte;
            r.sedes[s.clave] = { resultado: Math.round(res), final: f == null ? null : Math.round(f) };
            t.n++; t.ingreso += p.prom; t.costo += c; t.resultado += res; if (parte != null) { t.interes += parte; t.final += f; }
        });
        ["ingreso", "costo", "resultado", "interes", "final"].forEach(function (k) { if (t[k] != null) t[k] = Math.round(t[k]); });
        return r;
    }

    var API = { SEMANAS: SEMANAS, calcular: calcular, interesMensual: interesMensual, unirPortadas: unirPortadas, resultadoSedes: resultadoSedes, lunesDe: lunesDe, mas: mas };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.TESORERIA = API;
})(this);
