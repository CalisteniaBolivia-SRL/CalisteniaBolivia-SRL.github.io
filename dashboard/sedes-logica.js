/* =====================================================================================================
   Tablero de sedes · lógica (sin pantalla; se prueba en pruebas/sedes.test.js).
   Los indicadores que usa la dirección de Smart Fit, adaptados a lo que mide hoy Calistenia:
   alumnos por sede, ticket promedio, ingreso por alumno, mezcla de planes (precio regular contra promociones,
   convenios y becas), visitas por alumno, acceso automático (molinete), crecimiento contra el año pasado y
   cohortes por año de apertura. Bolivia y Paraguay usan exactamente estas reglas.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    function norm(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim(); }

    /* Mezcla de planes: qué se cobra a precio regular y qué depende de descuentos. */
    var TIPOS = { regular: "Planes regulares", promo: "Promociones", convenio: "Convenios", beca: "Becas y cortesías" };
    function tipoPaquete(nombre, total) {
        var n = norm(nombre);
        if (/beca|cortesia|canje|invitad/.test(n) || Number(total) === 0) return "beca";
        if (/convenio|corporativ|empresa/.test(n)) return "convenio";
        if (/promo|combo|reactiv|locura|relampago|amigos|2 personas|dos personas|x ?\d+ ?bs|descuento|oferta|2x1/.test(n)) return "promo";
        return "regular";
    }
    /* filas de reporte_ventas por paquete → { regular, promo, convenio, beca (Bs), ventas por tipo, % regular } */
    function mezcla(filas) {
        var m = { regular: 0, promo: 0, convenio: 0, beca: 0, n: { regular: 0, promo: 0, convenio: 0, beca: 0 }, total: 0 };
        (filas || []).forEach(function (f) { var t = tipoPaquete(f.grupo, f.total), v = Number(f.total) || 0; m[t] += v; m.n[t] += Number(f.ventas) || 0; m.total += v; });
        m.pctRegular = m.total ? Math.round(m.regular / m.total * 100) : null;
        m.pctPromo = m.total ? Math.round(m.promo / m.total * 100) : null;
        return m;
    }
    function pct(a, b) { return b ? Math.round((a / b - 1) * 100) : null; }

    /* Indicadores de una sede. d: { alumnos, ingresos, inscripciones, ingresosAnt, visitas, clientesAsis, molinete, registros, mezcla, apertura } */
    function kpis(d) {
        var pagas = d.mezcla ? (d.inscripciones || 0) - (d.mezcla.n.beca || 0) : d.inscripciones;
        return {
            alumnos: d.alumnos || 0,
            ingresos: Math.round(d.ingresos || 0),
            inscripciones: d.inscripciones || 0,
            ticket: pagas > 0 ? Math.round((d.ingresos || 0) / pagas) : null,
            porAlumno: d.alumnos ? Math.round((d.ingresos || 0) / d.alumnos) : null,
            crecimiento: d.ingresosAnt ? pct(d.ingresos || 0, d.ingresosAnt) : null,
            visitasPorAlumno: d.clientesAsis ? Math.round(d.visitas / d.clientesAsis * 10) / 10 : null,
            molinete: d.registros ? Math.round(d.molinete / d.registros * 100) : null,
            pctRegular: d.mezcla ? d.mezcla.pctRegular : null,
            pctPromo: d.mezcla ? d.mezcla.pctPromo : null,
            becas: d.mezcla ? d.mezcla.n.beca : null,
            apertura: d.apertura || null
        };
    }
    /* Año de apertura de cada sede: el primer año con ventas. porAnio: { 2021: {norm(sede): ventas}, … } */
    function aperturas(porAnio) {
        var out = {};
        Object.keys(porAnio || {}).sort().forEach(function (y) { Object.keys(porAnio[y] || {}).forEach(function (s) { if (porAnio[y][s] > 0 && !out[s]) out[s] = Number(y); }); });
        return out;
    }
    /* Cohortes por año de apertura: promedios por sede, para ver si las sedes nuevas maduran más rápido o más lento. */
    function cohortes(sedes) {
        var g = {};
        sedes.forEach(function (s) { var y = s.k.apertura || "Sin dato"; (g[y] = g[y] || []).push(s); });
        return Object.keys(g).sort().map(function (y) {
            var l = g[y], prom = function (f) { var v = l.map(f).filter(function (x) { return x != null && isFinite(x); }); return v.length ? Math.round(v.reduce(function (a, b) { return a + b; }, 0) / v.length) : null; };
            return { anio: y, sedes: l.length, nombres: l.map(function (s) { return s.nombre; }), alumnos: prom(function (s) { return s.k.alumnos; }), ingresos: prom(function (s) { return s.k.ingresos; }), porAlumno: prom(function (s) { return s.k.porAlumno; }), crecimiento: prom(function (s) { return s.k.crecimiento; }) };
        });
    }
    /* Alertas: lo que una dirección tiene que mirar primero. */
    function alertas(sedes) {
        var a = [];
        sedes.forEach(function (s) {
            var k = s.k;
            if (k.crecimiento != null && k.crecimiento <= -10) a.push({ nivel: "alta", sede: s.nombre, texto: "Ingresos " + k.crecimiento + " % contra el mismo período del año pasado." });
            if (k.molinete === 0) a.push({ nivel: "media", sede: s.nombre, texto: "Ninguna entrada por molinete: todo se registra a mano (más riesgo de que entren sin pagar)." });
            if (k.visitasPorAlumno != null && k.visitasPorAlumno < 6) a.push({ nivel: "media", sede: s.nombre, texto: "Los alumnos vienen poco (" + k.visitasPorAlumno + " veces en 30 días): riesgo de que no renueven." });
            if (k.pctPromo != null && k.pctPromo >= 50) a.push({ nivel: "media", sede: s.nombre, texto: k.pctPromo + " % de lo cobrado viene de promociones: la sede depende del descuento." });
        });
        return a.sort(function (x, y) { return (x.nivel === "alta" ? 0 : 1) - (y.nivel === "alta" ? 0 : 1); });
    }
    /* Avance del mes hacia el punto de equilibrio, con proyección lineal al cierre. */
    function equilibrio(ingresosMes, meta, dia, diasMes) {
        if (!meta) return null;
        var proy = dia ? Math.round(ingresosMes / dia * diasMes) : 0;
        return { meta: meta, actual: Math.round(ingresosMes), pct: Math.round(ingresosMes / meta * 100), proyeccion: proy, pctProy: Math.round(proy / meta * 100), falta: Math.max(0, Math.round(meta - ingresosMes)) };
    }

    var API = { norm: norm, TIPOS: TIPOS, tipoPaquete: tipoPaquete, mezcla: mezcla, kpis: kpis, aperturas: aperturas, cohortes: cohortes, alertas: alertas, equilibrio: equilibrio, pct: pct };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.SEDES = API;
})(this);
