/* Estudio de mercado interno · cuentas de la pantalla (sin tocar la página: se prueban en pruebas/). Cada celda es
   [sucursal, sexo, edad, tipo, clientes, ventas, monto, volvieron]. */
(function (raiz, f) { if (typeof module === "object" && module.exports) module.exports = f(); else raiz.MI = f(); })(typeof self !== "undefined" ? self : this, function () {
    "use strict";
    var SEXO = { F: "Mujeres", M: "Hombres", "?": "Sin dato" }, TIPO = { N: "Nuevos", R: "Siguen comprando", V: "Volvieron", "?": "Falta historia" };
    var EDAD = { menos18: "Menos de 18", "18a24": "18 a 24", "25a34": "25 a 34", "35a44": "35 a 44", "45a54": "45 a 54", "55mas": "55 o más", sd: "Sin dato" };
    var MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    var DIM = { sucursal: 0, sexo: 1, edad: 2, tipo: 3 };
    function mesTxt(m, corto) { var n = MES[+m.slice(5) - 1]; return corto ? n.slice(0, 3) + " " + m.slice(2, 4) : n + " de " + m.slice(0, 4); }
    function mover(m, n) { return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7); }
    function filtrar(c, f) { f = f || {}; return (c || []).filter(function (x) { return (!f.sucursal || x[0] === f.sucursal) && (!f.sexo || x[1] === f.sexo) && (!f.edad || x[2] === f.edad); }); }
    function sumar(c) {
        var r = { clientes: 0, ventas: 0, monto: 0, volvieron: 0, N: 0, R: 0, V: 0, "?": 0, F: 0, M: 0 };
        c.forEach(function (x) { r.clientes += x[4]; r.ventas += x[5]; r.monto += x[6]; r.volvieron += x[7]; r[x[3]] += x[4]; if (x[1] !== "?") r[x[1]] += x[4]; });
        return r;
    }
    function grupos(c, dim) { var i = DIM[dim], o = {}; c.forEach(function (x) { (o[x[i]] = o[x[i]] || []).push(x); }); Object.keys(o).forEach(function (k) { o[k] = sumar(o[k]); }); return o; }
    function parte(a, b) { return b > 0 ? a / b * 100 : null; }
    function cambio(a, b) { return a == null || !(b > 0) ? null : (a - b) / b * 100; }
    /* Medidas que se pueden ver mes a mes. «rep»: el mes ya tiene los 100 días que hacen falta para saber si volvieron a comprar. */
    var MEDIDA = {
        clientes: { n: "Clientes que compraron", de: function (r) { return r.clientes; } },
        monto: { n: "Vendido en membresías", plata: true, de: function (r) { return r.monto; } },
        compra: { n: "Gasto por compra", plata: true, de: function (r) { return r.ventas ? r.monto / r.ventas : null; } },
        nuevos: { n: "Clientes nuevos", de: function (r) { return r["?"] ? null : r.N; } },
        mujeres: { n: "Mujeres (de los que tienen el dato)", por: true, de: function (r) { return parte(r.F, r.F + r.M); } },
        recompra: { n: "Volvieron a comprar en 100 días", por: true, de: function (r, rep) { return rep ? parte(r.volvieron, r.clientes) : null; } }
    };
    /* El último mes cerrado: el que está en curso no se compara. */
    function cerrado(meses, hoy) { var m = meses.filter(function (x) { return x < hoy.slice(0, 7); }); return m[m.length - 1] || meses[meses.length - 1]; }
    function mayor(o, sin) { return Object.keys(o).filter(function (k) { return k !== sin; }).sort(function (a, b) { return o[b].clientes - o[a].clientes; })[0]; }
    /* Frases con lo más importante del mes. Solo dice algo si hay datos que alcancen (30 clientes o más). */
    function lecturas(D, mes, f, plata) {
        var d = D.meses[mes], c = filtrar(d && d.c, f), r = sumar(c), l = [], en = mes >= D.hoy.slice(0, 7), n1 = function (v) { return Math.round(v).toLocaleString("es-BO"); };
        if (r.clientes < 30) return r.clientes ? ["Con estos filtros hay muy pocos clientes (" + r.clientes + ") para sacar conclusiones."] : [];
        var con = c.filter(function (x) { return x[1] !== "?" && x[2] !== "sd"; }), par = {}, tot = 0;
        con.forEach(function (x) { var k = x[1] + "|" + x[2]; par[k] = (par[k] || 0) + x[4]; tot += x[4]; });
        var p = Object.keys(par).sort(function (a, b) { return par[b] - par[a]; })[0];
        if (p && tot >= 30 && !f.sexo && !f.edad) l.push("El grupo que más compra: " + SEXO[p.split("|")[0]].toLowerCase() + " de " + EDAD[p.split("|")[1]].toLowerCase() + ", " + n1(par[p] / tot * 100) + " de cada 100 clientes con el dato cargado.");
        var a = D.meses[mover(mes, -1)], ra = a && sumar(filtrar(a.c, f));
        if (!en && ra && ra.clientes >= 30) { var k = cambio(r.clientes, ra.clientes); l.push(Math.abs(k) < 1 ? "Compraron casi los mismos clientes que el mes anterior." : "Compraron " + n1(Math.abs(k)) + " % " + (k > 0 ? "más" : "menos") + " clientes que en " + mesTxt(mover(mes, -1)) + "."); }
        if (!en && ra && ra.clientes >= 30 && !f.edad) {
            var g = grupos(c, "edad"), h = grupos(filtrar(a.c, f), "edad"), peor = Object.keys(EDAD).filter(function (e) { return e !== "sd" && h[e] && h[e].clientes >= 30; }).map(function (e) { return [e, ((g[e] || {}).clientes || 0) - h[e].clientes, h[e].clientes]; }).sort(function (x, y) { return x[1] - y[1]; })[0];
            if (peor && peor[1] < 0 && -peor[1] / peor[2] >= 0.05) l.push("La edad que más bajó: " + EDAD[peor[0]].toLowerCase() + ", " + n1(-peor[1]) + " clientes menos que el mes anterior.");
        }
        if (!r["?"]) l.push("De cada 100 que compraron, " + n1(parte(r.N, r.clientes)) + " eran nuevos, " + n1(parte(r.R, r.clientes)) + " siguen comprando y " + n1(parte(r.V, r.clientes)) + " habían dejado y volvieron.");
        var S = grupos(c, "sucursal"), sk = Object.keys(S).filter(function (s) { return S[s].ventas >= 20; }).sort(function (x, y) { return S[y].monto / S[y].ventas - S[x].monto / S[x].ventas; });
        if (sk.length > 1) l.push("Donde más gastan por compra: " + sk[0] + " (" + plata(S[sk[0]].monto / S[sk[0]].ventas) + "). Donde menos: " + sk[sk.length - 1] + " (" + plata(S[sk[sk.length - 1]].monto / S[sk[sk.length - 1]].ventas) + ").");
        return l;
    }
    function planes(p, f) {
        var o = {}; (p || []).forEach(function (x) { if ((f.sucursal && x[0] !== f.sucursal) || (f.sexo && x[2] !== f.sexo) || (f.edad && x[3] !== f.edad)) return; var q = o[x[1]] || (o[x[1]] = { plan: x[1], ventas: 0, monto: 0, F: 0, M: 0 }); q.ventas += x[4]; q.monto += x[5]; if (x[2] !== "?") q[x[2]] += x[4]; });
        return Object.keys(o).map(function (k) { return o[k]; }).sort(function (a, b) { return b.ventas - a.ventas || b.monto - a.monto; });
    }
    return { SEXO: SEXO, TIPO: TIPO, EDAD: EDAD, MEDIDA: MEDIDA, mesTxt: mesTxt, mover: mover, filtrar: filtrar, sumar: sumar, grupos: grupos, parte: parte, cambio: cambio, cerrado: cerrado, mayor: mayor, lecturas: lecturas, planes: planes };
});
