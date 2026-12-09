/* =====================================================================================================
   Hybrid · modelo de franquicia con venta de equipos · lógica (sin pantalla; se prueba en pruebas/hybrid.test.js).
   La idea: la central no opera gimnasios. Cobra cuota de entrada, regalías y fondo de
   marketing, y además le vende al franquiciado el paquete de equipos de la sede, que se renueva cada tantos años.
   Todo en dólares (USD). Los números los escribe Dirección y quedan guardados (hy_modelo/franquicia).
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    function num(v, d) { var n = Number(v); return isFinite(n) ? n : (d || 0); }
    function r2(n) { return Math.round(num(n) * 100) / 100; }

    /* Paquete de ejemplo para una sede de entrenamiento híbrido. Cantidades y precios son ESTIMADOS: Dirección los
       reemplaza por la cotización real del proveedor. costo = lo que nos cuesta; precio = lo que paga el franquiciado. */
    var EQUIPOS = [
        { nombre: "Caminadora curva o motorizada", cantidad: 6, costo: 2500, precio: 3250 },
        { nombre: "Bicicleta de aire", cantidad: 6, costo: 700, precio: 950 },
        { nombre: "Remo", cantidad: 6, costo: 900, precio: 1200 },
        { nombre: "Esquí (ski erg)", cantidad: 4, costo: 900, precio: 1200 },
        { nombre: "Estructura funcional (rig)", cantidad: 1, costo: 4000, precio: 5200 },
        { nombre: "Rack con barra olímpica", cantidad: 4, costo: 1200, precio: 1600 },
        { nombre: "Juego de discos", cantidad: 4, costo: 800, precio: 1050 },
        { nombre: "Juego completo de mancuernas", cantidad: 1, costo: 3500, precio: 4500 },
        { nombre: "Pesas rusas, balones y sacos (juego)", cantidad: 1, costo: 1500, precio: 2000 },
        { nombre: "Trineo de empuje", cantidad: 2, costo: 400, precio: 550 },
        { nombre: "Piso de caucho (m²)", cantidad: 300, costo: 18, precio: 25 },
        { nombre: "Flete, instalación y puesta en marcha", cantidad: 1, costo: 2000, precio: 2600 }
    ];
    var DEFECTO = { ingresos: 20000, cuota: 25000, regalia: 10, marketing: 2, recambio_anios: 7, recambio_pct: 100,
        sedes_hoy: 0, a1: 1, a2: 2, a3: 3, a4: 4, a5: 5, a6: 5, crec: 3, costo_central: 60000, costo_sede: 300 };
    /* Ingresos reales por sede, a partir de lo cobrado en el ERP en «meses» meses cerrados (filas: { grupo, total } en
       moneda local). Deja afuera oficinas y sedes sin ventas. tc = moneda local por dólar. Nada de esto queda en el código. */
    function reales(filas, meses, tc) {
        meses = Math.max(1, num(meses, 3)); tc = num(tc) > 0 ? num(tc) : 0;
        var sedes = (filas || []).filter(function (f) { return f && f.grupo && !/oficina/i.test(f.grupo) && num(f.total) > 0; })
            .map(function (f) { var loc = num(f.total) / meses; return { nombre: String(f.grupo).trim(), local: Math.round(loc), usd: tc ? Math.round(loc / tc) : null }; })
            .sort(function (a, b) { return b.local - a.local; });
        if (!sedes.length) return { sedes: [], n: 0, promedio: null, promedioLocal: null, mejor: null, peor: null, totalUsd: null };
        var sumaLocal = sedes.reduce(function (t, x) { return t + x.local; }, 0);
        return { sedes: sedes, n: sedes.length, promedioLocal: Math.round(sumaLocal / sedes.length), promedio: tc ? Math.round(sumaLocal / sedes.length / tc) : null,
            mejor: sedes[0], peor: sedes[sedes.length - 1], totalLocal: sumaLocal, totalUsd: tc ? Math.round(sumaLocal / tc) : null };
    }

    function modelo(d) {
        d = d || {}; var m = {};
        Object.keys(DEFECTO).forEach(function (k) { m[k] = Math.max(0, num(d[k], DEFECTO[k])); if (d[k] == null || d[k] === "") m[k] = DEFECTO[k]; });
        m.recambio_anios = Math.max(1, Math.round(m.recambio_anios));
        m.tc = num(d.tc) > 0 ? num(d.tc) : 0;   // moneda local por dólar; 0 = todavía sin cargar
        m.equipos = (Array.isArray(d.equipos) ? d.equipos : EQUIPOS).filter(function (e) { return e && String(e.nombre || "").trim(); })
            .map(function (e) { return { nombre: String(e.nombre).trim().slice(0, 80), cantidad: Math.max(0, num(e.cantidad)), costo: Math.max(0, num(e.costo)), precio: Math.max(0, num(e.precio)) }; });
        return m;
    }
    /* El paquete de equipos de una sede: lo que paga el franquiciado, lo que nos cuesta y lo que deja. */
    function paquete(m) {
        var venta = 0, costo = 0;
        var items = m.equipos.map(function (e) {
            var v = r2(e.cantidad * e.precio), c = r2(e.cantidad * e.costo); venta += v; costo += c;
            return { nombre: e.nombre, cantidad: e.cantidad, costo: e.costo, precio: e.precio, venta: v, costoTotal: c, ganancia: r2(v - c), margen: v > 0 ? r2((v - c) / v * 100) : 0 };
        });
        venta = r2(venta); costo = r2(costo);
        return { items: items, venta: venta, costo: costo, ganancia: r2(venta - costo), margen: venta > 0 ? r2((venta - costo) / venta * 100) : 0 };
    }
    /* Lo que le deja UNA sede franquiciada a la central en N años (sin contar los costos de la central). */
    function porSede(m, anios) {
        anios = anios || 10; var p = paquete(m), ing = m.ingresos * 12, reg = 0, mkt = 0, i;
        for (i = 0; i < anios; i++) { var v = ing * Math.pow(1 + m.crec / 100, i); reg += v * m.regalia / 100; mkt += v * m.marketing / 100; }
        var recambios = Math.floor((anios - 0.0001) / m.recambio_anios), k = m.recambio_pct / 100;
        var ventaEq = r2(p.venta * (1 + recambios * k)), ganEq = r2(p.ganancia * (1 + recambios * k));
        var total = r2(m.cuota + reg + ganEq);
        return { anios: anios, cuota: m.cuota, regalia: r2(reg), marketing: r2(mkt), recambios: recambios, ventaEquipos: ventaEq, gananciaEquipos: ganEq, total: total,
            parteEquipos: total > 0 ? r2(ganEq / total * 100) : 0 };
    }
    /* Año por año. Supuestos: las sedes nuevas trabajan medio año el año que abren; compran el paquete al abrir y lo
       renuevan cada «recambio_anios»; las sedes que ya existen hoy lo renuevan recién al cumplirse ese plazo desde hoy.
       El fondo de marketing entra y se gasta en marketing: se muestra aparte y no cuenta como ganancia. */
    function proyeccion(m, anios) {
        anios = anios || 10; var p = paquete(m), k = m.recambio_pct / 100, R = m.recambio_anios;
        var abre = [m.sedes_hoy], lista = [], sedes = m.sedes_hoy, acum = 0, T = { cuotas: 0, regalia: 0, marketing: 0, equiposNuevos: 0, recambio: 0, ventaEquipos: 0, gananciaEquipos: 0, ingresos: 0, costos: 0, resultado: 0 };
        for (var i = 1; i <= anios; i++) {
            var ap = Math.round(i <= 5 ? m["a" + i] : m.a6), antes = sedes; sedes += ap; abre[i] = ap;
            var ingSede = m.ingresos * 12 * Math.pow(1 + m.crec / 100, i - 1), ventas = (antes + ap / 2) * ingSede;
            var renuevan = 0; for (var j = 0; j < i; j++) if ((i - j) % R === 0) renuevan += abre[j];
            var nuevos = r2(ap * p.venta), rec = r2(renuevan * p.venta * k), ventaEq = r2(nuevos + rec), ganEq = r2(ventaEq * p.margen / 100);
            if (p.venta > 0) ganEq = r2((ap + renuevan * k) * p.ganancia);
            var a = { anio: i, aperturas: ap, sedes: sedes, renuevan: renuevan, ventasRed: r2(ventas), cuotas: r2(ap * m.cuota), regalia: r2(ventas * m.regalia / 100), marketing: r2(ventas * m.marketing / 100),
                equiposNuevos: nuevos, recambio: rec, ventaEquipos: ventaEq, gananciaEquipos: ganEq, costos: r2(m.costo_central + (antes + ap / 2) * m.costo_sede * 12) };
            a.ingresos = r2(a.cuotas + a.regalia + a.ventaEquipos);
            a.resultado = r2(a.cuotas + a.regalia + a.gananciaEquipos - a.costos);
            a.margen = a.ingresos > 0 ? r2(a.resultado / a.ingresos * 100) : 0;
            a.parteEquipos = a.ingresos > 0 ? r2(a.ventaEquipos / a.ingresos * 100) : 0;
            acum = r2(acum + a.resultado); a.acumulado = acum; lista.push(a);
            Object.keys(T).forEach(function (c) { T[c] = r2(T[c] + a[c]); });
        }
        T.margen = T.ingresos > 0 ? r2(T.resultado / T.ingresos * 100) : 0;
        T.parteEquipos = T.ingresos > 0 ? r2(T.ventaEquipos / T.ingresos * 100) : 0;
        T.parteGananciaEquipos = (T.cuotas + T.regalia + T.gananciaEquipos) > 0 ? r2(T.gananciaEquipos / (T.cuotas + T.regalia + T.gananciaEquipos) * 100) : 0;
        return { anios: lista, total: T, sedes: sedes, paquete: p };
    }
    function usd(n) { var v = Math.round(num(n)), s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); return (v < 0 ? "−" : "") + "USD " + s; }

    var API = { EQUIPOS: EQUIPOS, DEFECTO: DEFECTO, reales: reales, modelo: modelo, paquete: paquete, porSede: porSede, proyeccion: proyeccion, usd: usd, r2: r2 };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.HYB = API;
})(typeof window !== "undefined" ? window : this);
