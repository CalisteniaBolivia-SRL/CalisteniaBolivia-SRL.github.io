/* =====================================================================================================
   Hybrid · modelo de franquicia con venta de equipos · lógica (sin pantalla; se prueba en pruebas/hybrid.test.js).
   La idea: la central no opera gimnasios. Cobra cuota de entrada, regalías y fondo de marketing, y además le vende
   al franquiciado el paquete de equipos de la sede, que se renueva cada tantos años.
   NINGÚN número viene cargado: todos los escribe Dirección en la pantalla y quedan guardados (hy_modelo/franquicia).
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    function num(v, d) { var n = Number(v); return isFinite(n) ? n : (d || 0); }
    function r2(n) { return Math.round(num(n) * 100) / 100; }

    /* Nombres sugeridos para armar la lista de equipos (sin cantidades ni precios: los pone Dirección). */
    var SUGERIDOS = ["Caminadora", "Bicicleta de aire", "Remo", "Esquí (ski erg)", "Estructura funcional (rig)", "Rack con barra olímpica", "Juego de discos", "Juego de mancuernas",
        "Pesas rusas, balones y sacos", "Trineo de empuje", "Piso de caucho (m²)", "Flete, importación e instalación"];
    /* Todos los campos numéricos del modelo. Arrancan en 0: vacío hasta que Dirección los cargue. */
    var CAMPOS = ["socios", "cuota_socio", "otros_ing", "alquiler", "sueldos", "servicios", "otros_gastos",
        "cuota", "capacitacion", "regalia", "marketing", "adm", "sistema", "margen_equipos", "recambio_anios", "recambio_pct",
        "propias_hoy", "sedes_hoy", "a1", "a2", "a3", "a4", "a5", "a6", "crec", "costo_central", "costo_sede"];

    function modelo(d) {
        d = d || {}; var m = {};
        CAMPOS.forEach(function (k) { m[k] = Math.max(0, num(d[k], 0)); });
        m.recambio_anios = Math.round(m.recambio_anios);
        m.moneda = d.moneda === "Bs" ? "Bs" : "USD";
        m.equipos = (Array.isArray(d.equipos) ? d.equipos : []).filter(function (e) { return e && String(e.nombre || "").trim(); })
            .map(function (e) { return { nombre: String(e.nombre).trim().slice(0, 80), cantidad: Math.max(0, num(e.cantidad)), costo: Math.max(0, num(e.costo)), precio: Math.max(0, num(e.precio)) }; });
        return m;
    }
    function vacio(m) { return !CAMPOS.some(function (k) { return m[k] > 0; }) && !m.equipos.length; }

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
    /* Pone el precio de cada equipo = costo + el % de ganancia sobre el costo. */
    function aplicarMargen(m) { m.equipos.forEach(function (e) { e.precio = r2(e.costo * (1 + m.margen_equipos / 100)); }); return m; }

    /* La sede vista por el franquiciado, por mes: lo que entra, lo que gasta, lo que le paga a la central y lo que le queda. */
    function sede(m) {
        var p = paquete(m), ing = r2(m.socios * m.cuota_socio + m.otros_ing), gastos = r2(m.alquiler + m.sueldos + m.servicios + m.otros_gastos);
        var regalia = r2(ing * m.regalia / 100), marketing = r2(ing * m.marketing / 100), adm = r2(ing * m.adm / 100), central = r2(regalia + marketing + adm + m.sistema);
        var queda = r2(ing - gastos - central), inversion = r2(m.cuota + m.capacitacion + p.venta);
        return { ingresos: ing, gastos: gastos, regalia: regalia, marketing: marketing, adm: adm, sistema: m.sistema, central: central, queda: queda, margen: ing > 0 ? r2(queda / ing * 100) : 0,
            inversion: inversion, recupera: queda > 0 && inversion > 0 ? r2(inversion / queda) : null,   // meses para recuperar lo invertido
            cobroMes: r2(regalia + adm + m.sistema) };   // lo que le queda a la central por mes (el fondo de marketing se gasta en publicidad)
    }
    function recambios(m, anios) { return m.recambio_anios >= 1 ? Math.floor((anios - 0.0001) / m.recambio_anios) : 0; }
    /* Lo que le deja UNA sede franquiciada a la central en N años (sin contar los costos de la central). */
    function porSede(m, anios) {
        anios = anios || 10; var p = paquete(m), s = sede(m), cobros = 0, mkt = 0, i;
        for (i = 0; i < anios; i++) { var f = Math.pow(1 + m.crec / 100, i); cobros += (s.regalia + s.adm) * 12 * f + m.sistema * 12; mkt += s.marketing * 12 * f; }
        var n = recambios(m, anios), k = m.recambio_pct / 100;
        var ventaEq = r2(p.venta * (1 + n * k)), ganEq = r2(p.ganancia * (1 + n * k)), entrada = r2(m.cuota + m.capacitacion);
        var total = r2(entrada + cobros + ganEq);
        return { anios: anios, entrada: entrada, cobros: r2(cobros), marketing: r2(mkt), recambios: n, ventaEquipos: ventaEq, gananciaEquipos: ganEq, total: total,
            parteEquipos: total > 0 ? r2(ganEq / total * 100) : 0 };
    }
    /* Año por año. Supuestos: las sedes nuevas trabajan medio año el año que abren; compran el paquete al abrir y lo
       renuevan cada «recambio_anios»; las que ya existen hoy lo renuevan recién al cumplirse ese plazo desde hoy.
       El fondo de marketing entra y se gasta en publicidad: se muestra aparte y no cuenta como ganancia.
       Las sedes propias no entran en esta cuenta: es solo el negocio de la central con sus franquiciados. */
    function proyeccion(m, anios) {
        anios = anios || 10; var p = paquete(m), s = sede(m), k = m.recambio_pct / 100, R = m.recambio_anios;
        var abre = [m.sedes_hoy], lista = [], sedes = m.sedes_hoy, acum = 0, T = { entradas: 0, cobros: 0, marketing: 0, equiposNuevos: 0, recambio: 0, ventaEquipos: 0, gananciaEquipos: 0, ingresos: 0, costos: 0, resultado: 0 };
        for (var i = 1; i <= anios; i++) {
            var ap = Math.round(i <= 5 ? m["a" + i] : m.a6), antes = sedes; sedes += ap; abre[i] = ap;
            var f = Math.pow(1 + m.crec / 100, i - 1), activas = antes + ap / 2;
            var renuevan = 0; if (R >= 1) for (var j = 0; j < i; j++) if ((i - j) % R === 0) renuevan += abre[j];
            var a = { anio: i, aperturas: ap, sedes: sedes, renuevan: renuevan, ventasRed: r2(activas * s.ingresos * 12 * f), entradas: r2(ap * (m.cuota + m.capacitacion)),
                cobros: r2(activas * ((s.regalia + s.adm) * f + m.sistema) * 12), marketing: r2(activas * s.marketing * 12 * f),
                equiposNuevos: r2(ap * p.venta), recambio: r2(renuevan * p.venta * k), gananciaEquipos: r2((ap + renuevan * k) * p.ganancia), costos: r2(m.costo_central + activas * m.costo_sede * 12) };
            a.ventaEquipos = r2(a.equiposNuevos + a.recambio);
            a.ingresos = r2(a.entradas + a.cobros + a.ventaEquipos);
            a.resultado = r2(a.entradas + a.cobros + a.gananciaEquipos - a.costos);
            a.margen = a.ingresos > 0 ? r2(a.resultado / a.ingresos * 100) : 0;
            acum = r2(acum + a.resultado); a.acumulado = acum; lista.push(a);
            Object.keys(T).forEach(function (c) { T[c] = r2(T[c] + a[c]); });
        }
        T.margen = T.ingresos > 0 ? r2(T.resultado / T.ingresos * 100) : 0;
        T.parteEquipos = T.ingresos > 0 ? r2(T.ventaEquipos / T.ingresos * 100) : 0;
        return { anios: lista, total: T, sedes: sedes, red: sedes + m.propias_hoy, paquete: p };
    }
    function plata(n, moneda) { var v = Math.round(num(n)), s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); return (v < 0 ? "−" : "") + (moneda === "Bs" ? "Bs " : "USD ") + s; }

    var API = { SUGERIDOS: SUGERIDOS, CAMPOS: CAMPOS, modelo: modelo, vacio: vacio, paquete: paquete, aplicarMargen: aplicarMargen, sede: sede, porSede: porSede, proyeccion: proyeccion, plata: plata, r2: r2 };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.HYB = API;
})(typeof window !== "undefined" ? window : this);
