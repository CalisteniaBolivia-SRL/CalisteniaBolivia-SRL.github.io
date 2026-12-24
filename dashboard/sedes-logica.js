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
            apertura: d.apertura || null,
            vencidos: d.vencidos != null ? d.vencidos : null,
            cancelacion: d.vencidos != null ? cancelacion(d.vencidos, d.alumnos) : null,
            margen: margen(d.ingresos || 0, d.costo || null, d.alumnos ? (d.ingresos || 0) / d.alumnos : null)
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
            if (k.cancelacion != null && k.cancelacion >= 30) a.push({ nivel: "alta", sede: s.nombre, texto: k.cancelacion + " % de cancelación: " + k.vencidos + " alumnos vencieron en 30 días y no renovaron." });
            if (k.margen && k.margen.margen < 0) a.push({ nivel: "alta", sede: s.nombre, texto: "No cubre sus costos: en 30 días le faltaron " + Math.abs(k.margen.margen).toLocaleString("es") + (k.margen.alumnosEquilibrio ? " (necesita unos " + k.margen.alumnosEquilibrio + " alumnos)" : "") + "." });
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

    /* Cancelación mensual: los que vencieron y no renovaron en 30 días ÷ (activos + esos). */
    function cancelacion(vencidos, activos) { var base = (Number(vencidos) || 0) + (Number(activos) || 0); return base ? Math.round((Number(vencidos) || 0) / base * 100) : null; }
    /* Costos de la sede (mensuales) → margen de los últimos 30 días y alumnos que necesita para cubrir sus costos. */
    function costoTotal(c) { if (!c) return null; var t = ["alquiler", "sueldos", "servicios", "otros"].reduce(function (a, k) { return a + (Number(c[k]) || 0); }, 0); return t > 0 ? t : null; }
    function margen(ingresos, costo, porAlumno) {
        if (!costo) return null;
        return { costo: costo, margen: Math.round(ingresos - costo), pct: ingresos ? Math.round((ingresos - costo) / ingresos * 100) : null, alumnosEquilibrio: porAlumno ? Math.ceil(costo / porAlumno) : null };
    }
    /* IP privada (red interna) o pública (expuesta a internet: el incidente de Smart Fit de mayo de 2026 empezó así). */
    function ipPublica(ip) {
        var m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(String(ip || "").trim()); if (!m) return false;
        var a = +m[1], b = +m[2];
        return !(a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a === 127 || (a === 100 && b >= 64 && b <= 127));
    }
    /* Convenios: ventas, ingresos, cuántos renuevan y las empresas que más compran. */
    /* El convenio de cada venta (la empresa o institución) está en la OBSERVACIÓN de la venta (ej. «RED UNO»). La
       «empresa» del reporte es a nombre de quién sale la factura: muchas veces «SIN REGISTRO», «SIN FACTURA» o el
       propio cliente; solo se usa si la observación está vacía y no es uno de esos genéricos. */
    var GENERICO = /^\s*$|sin\s*registro|sin\s*factura|ninguna?|^\s*s\s*\/?\s*n\s*$|sin\s*nombre|^\s*0+\s*$|^\s*x+\s*$|consumidor final/i;
    /* Siglas conocidas: «CONVENIO UAGRM», «UAGRM» y «uagrm » son el mismo convenio; «Domingo Savio» es la UPDS. */
    var SIGLAS = [["UAGRM", /\buagrm\b|gabriel\s+rene\s+moreno/], ["UPDS", /\bupds\b|domingo\s+savio/], ["UTEPSA", /\butepsa\b/], ["NUR", /\bnur\b/],
        ["UNIVALLE", /\bunivalle\b/], ["UPSA", /\bupsa\b/], ["UCB", /\bucb\b|catolica/], ["UDABOL", /\budabol\b/], ["UNIFRANZ", /\bunifranz\b/], ["UEB", /\bueb\b/]];
    function motivoConvenio(f) {
        var o = String(f.observacion || "").replace(/\s+/g, " ").trim(), b = o.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        for (var i = 0; i < SIGLAS.length; i++) if (SIGLAS[i][1].test(b)) return SIGLAS[i][0];
        /* se saca «convenio» (y sus errores de tipeo) y «universitaria»: lo que queda es el nombre */
        var r = b.replace(/\b(convenio|convio|conv|convenios|universitari[oa]s?|universidad)\b\.?/g, " ").replace(/\s+/g, " ").trim();
        if (!r || GENERICO.test(r)) return "Sin motivo cargado";
        return r.toUpperCase();
    }
    function convenios(filas) {
        var r = { ventas: 0, ingresos: 0, renuevan: 0, porEmpresa: {}, porSede: {}, lista: [], sinMotivo: 0 };
        (filas || []).forEach(function (f) {
            r.ventas++; r.ingresos += Number(f.monto) || 0; if (Number(f.recarga) > 1) r.renuevan++;
            var e = motivoConvenio(f), s = String(f.sucursal || "").trim();
            if (e === "Sin motivo cargado") r.sinMotivo++;
            var x = r.porEmpresa[e] || (r.porEmpresa[e] = { empresa: e, ventas: 0, ingresos: 0, sedes: {} }); x.ventas++; x.ingresos += Number(f.monto) || 0; if (s) x.sedes[s] = 1;
            r.porSede[s] = (r.porSede[s] || 0) + 1;
            var fac = String(f.razon_social || f.empresa || "").trim();
            r.lista.push({ fecha: String(f.fecha_on || f.fecha_inicio || "").slice(0, 10), cliente: f.cliente || "", sucursal: s, convenio: e, factura: GENERICO.test(fac) ? (fac || "—") : fac, monto: Number(f.monto) || 0, cajero: f.cajero || "", recarga: Number(f.recarga) || 0 });
        });
        Object.keys(r.porEmpresa).forEach(function (k) { r.porEmpresa[k].sedes = Object.keys(r.porEmpresa[k].sedes).sort(); });
        r.lista.sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0; });
        r.pctRenuevan = r.ventas ? Math.round(r.renuevan / r.ventas * 100) : null;
        r.top = Object.keys(r.porEmpresa).map(function (k) { return r.porEmpresa[k]; }).sort(function (a, b) { return b.ventas - a.ventas || b.ingresos - a.ingresos; });
        return r;
    }

    /* Ingreso promedio por mes de cada sede en los últimos 12 meses cerrados. meses: [{ mes, filas: reporte_ventas por sucursal }].
       Se divide por los meses en que la sede vendió: una sede con menos de un año no queda castigada. { norm(sede): { prom, suma, n } } */
    function promedio12(meses) {
        var o = {};
        (meses || []).forEach(function (m) { (m.filas || []).forEach(function (f) { var k = norm(f.grupo), v = Number(f.total) || 0; if (!k || !(v > 0)) return; var x = o[k] || (o[k] = { suma: 0, n: 0 }); x.suma += v; x.n++; }); });
        Object.keys(o).forEach(function (k) { o[k].prom = Math.round(o[k].suma / o[k].n); });
        return o;
    }
    var API = { promedio12: promedio12, norm: norm, TIPOS: TIPOS, tipoPaquete: tipoPaquete, mezcla: mezcla, kpis: kpis, aperturas: aperturas, cohortes: cohortes, alertas: alertas, equilibrio: equilibrio, pct: pct, cancelacion: cancelacion, costoTotal: costoTotal, margen: margen, ipPublica: ipPublica, convenios: convenios, motivoConvenio: motivoConvenio };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.SEDES = API;
})(this);
