/* =====================================================================================================
   Rendimiento por persona · cálculo (sin pantalla, se prueba en pruebas/rendimiento.test.js).
   Cada persona tiene uno o más indicadores; cada indicador se compara con su meta fija y da de 1 a 100 puntos.
   El número de la persona es el promedio de sus indicadores (todos pesan igual).
   - Cajeros: ventas del mes (meta del mes completo, proporcional a los días que van) y % de ventas sin NIT.
   - Entrenadores: alumnos por turno (atribución por turno vigente del sistema de Calistenia).
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var METAS = { ventas_mes: 60, max_sin_nit: 20, alumnos_turno: 15 };
    var MIN_VENTAS_NIT = 5;   // con menos ventas, el % sin NIT no dice nada

    function lim(x) { return Math.max(1, Math.min(100, Math.round(x))); }
    /* Más es mejor: 100 puntos al llegar a la meta. */
    function puntosMayor(valor, meta) { if (!(meta > 0)) return null; return lim((Number(valor) || 0) / meta * 100); }
    /* Menos es mejor: 100 puntos hasta el máximo; arriba baja en proporción (el doble del máximo = 50). */
    function puntosMenor(valor, max) {
        var v = Number(valor) || 0;
        if (v <= max) return 100;
        return lim(max > 0 ? max / v * 100 : 1);
    }
    function zona(p) { return p == null ? "sin" : p < 50 ? "rojo" : p < 80 ? "amarillo" : "verde"; }
    function norm(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase(); }
    function metas(cfg) {
        var m = {};
        Object.keys(METAS).forEach(function (k) { var v = cfg && Number(cfg[k]); m[k] = v > 0 ? v : METAS[k]; });
        return m;
    }
    function promedio(ind) {
        var xs = ind.filter(function (i) { return i.puntos != null; });
        if (!xs.length) return null;
        return lim(xs.reduce(function (s, i) { return s + i.puntos; }, 0) / xs.length);
    }

    /* Ventas sin NIT ni razón social: NIT vacío o solo ceros, o razón social vacía o que empieza con «SIN». */
    function sinNit(v) {
        var n = String(v.nit == null ? "" : v.nit).trim(), rs = String(v.razon_social == null ? "" : v.razon_social).trim().toUpperCase();
        return !n || /^0+$/.test(n) || rs === "" || rs.indexOf("SIN ") === 0 || rs === "SIN";
    }
    /* Detalle de ventas -> {cajero normalizado: {ventas, sin_nit}}. Si ninguna venta trae NIT (Paraguay), devuelve null. */
    function nitPorCajero(ventas) {
        if (!Array.isArray(ventas) || !ventas.some(function (v) { return v && ("nit" in v || "razon_social" in v); })) return null;
        var m = {};
        ventas.forEach(function (v) {
            var k = norm(v.cajero || "Sin cajero"), o = m[k] || (m[k] = { ventas: 0, sin_nit: 0 });
            o.ventas++; if (sinNit(v)) o.sin_nit++;
        });
        return m;
    }

    /* opciones: {metas, avance (0..1 del mes), nit (de nitPorCajero o null)} */
    function cajeros(filas, op) {
        var M = metas(op.metas), av = Math.max(0.01, Math.min(1, op.avance == null ? 1 : op.avance)), metaHoy = M.ventas_mes * av;
        return (filas || []).filter(function (r) { var g = String(r.grupo || "").trim(); return g && !/^sin cajero$/i.test(g); }).map(function (r) {
            var nombre = String(r.grupo).trim(), ventas = Number(r.ventas) || 0;
            var ind = [{ id: "ventas", nombre: "Ventas del mes", valor: ventas, meta: Math.round(metaHoy * 10) / 10, unidad: "ventas", mejor: "mas", puntos: puntosMayor(ventas, metaHoy) }];
            var n = op.nit && op.nit[norm(nombre)];
            if (n && n.ventas >= MIN_VENTAS_NIT) {
                var pct = Math.round(n.sin_nit / n.ventas * 1000) / 10;
                ind.push({ id: "sin_nit", nombre: "Ventas sin NIT", valor: pct, meta: M.max_sin_nit, unidad: "%", mejor: "menos", puntos: puntosMenor(pct, M.max_sin_nit) });
            }
            return { nombre: nombre, roles: ["Cajero"], sucursales: "", indicadores: ind };
        });
    }
    function entrenadores(filas, op) {
        var M = metas(op.metas);
        return (filas || []).filter(function (r) { return Number(r.turnos_con_alumnos) > 0; }).map(function (r) {
            var suc = String(r.sucursales || "").replace(/\s+/g, " ").trim();
            var nombre = r.entrenador ? String(r.entrenador).replace(/\s+/g, " ").trim() : "Entrenador sin nombre en el sistema";
            var v = Number(r.promedio_por_turno) || 0;
            return {
                nombre: nombre, sinNombre: !r.entrenador, clave: r.key_entrenador || "", roles: ["Entrenador"], sucursales: suc,
                indicadores: [{ id: "turno", nombre: "Alumnos por turno", valor: v, meta: M.alumnos_turno, unidad: "por turno", mejor: "mas", puntos: puntosMayor(v, M.alumnos_turno), extra: (Number(r.asistentes) || 0) + " asistencias en " + (Number(r.turnos_con_alumnos) || 0) + " turnos" }]
            };
        });
    }
    /* Junta a la misma persona si aparece como cajero y como entrenador (mismo nombre). */
    function unir(listas) {
        var por = {}, out = [];
        listas.forEach(function (l) {
            (l || []).forEach(function (p) {
                var k = p.sinNombre ? "#" + p.clave + out.length : norm(p.nombre);
                if (por[k]) {
                    var q = por[k];
                    p.roles.forEach(function (r) { if (q.roles.indexOf(r) < 0) q.roles.push(r); });
                    q.indicadores = q.indicadores.concat(p.indicadores);
                    if (p.sucursales && !q.sucursales) q.sucursales = p.sucursales;
                } else { por[k] = p; out.push(p); }
            });
        });
        out.forEach(function (p) { p.puntaje = promedio(p.indicadores); p.zona = zona(p.puntaje); });
        return out.sort(function (a, b) { return (b.puntaje || 0) - (a.puntaje || 0) || a.nombre.localeCompare(b.nombre); });
    }
    function resumen(personas) {
        var con = personas.filter(function (p) { return p.puntaje != null; });
        var r = { personas: con.length, promedio: con.length ? lim(con.reduce(function (s, p) { return s + p.puntaje; }, 0) / con.length) : null, verde: 0, amarillo: 0, rojo: 0 };
        con.forEach(function (p) { r[p.zona]++; });
        return r;
    }

    var API = { METAS: METAS, metas: metas, puntosMayor: puntosMayor, puntosMenor: puntosMenor, zona: zona, sinNit: sinNit, nitPorCajero: nitPorCajero, cajeros: cajeros, entrenadores: entrenadores, unir: unir, resumen: resumen, promedio: promedio };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    raiz.REND_LOGICA = API;
})(typeof window !== "undefined" ? window : globalThis);
