/* =====================================================================================================
   Hoja de ruta de supervisores · reglas (sin interfaz ni datos: se prueban solas con Node).
   Bolivia y Paraguay usan exactamente estas reglas.
   - Cada semana, todas las sucursales activas se reparten entre los supervisores activos.
   - Se agrupan por zona (barrido alrededor del centro de la ciudad, grupos parejos), cada supervisor recorre las de su
     zona en el orden más corto (vecino más cercano) y se reparten de lunes a sábado, parejo.
   - Una sucursal sin ubicación va al final de la zona con menos visitas.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

    function km(a, b) {
        if (!a || !b || a.lat == null || b.lat == null) return 0;
        var R = 6371, r = Math.PI / 180, dLa = (b.lat - a.lat) * r, dLo = (b.lon - a.lon) * r;
        var h = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
        return 2 * R * Math.asin(Math.sqrt(h));
    }
    function conUbicacion(s) { return s && isFinite(Number(s.lat)) && isFinite(Number(s.lon)) && s.lat !== null && s.lon !== null; }

    /* Lunes de la semana de una fecha (AAAA-MM-DD), en hora local de la fecha dada. */
    function lunes(fechaIso) {
        var d = new Date(String(fechaIso).slice(0, 10) + "T12:00:00Z"), dow = (d.getUTCDay() + 6) % 7;
        d.setUTCDate(d.getUTCDate() - dow);
        return d.toISOString().slice(0, 10);
    }
    function fechaDia(lunesIso, i) { var d = new Date(lunesIso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + i); return d.toISOString().slice(0, 10); }

    /* Ordena un grupo de sucursales en el recorrido más corto aproximado, empezando por la más alejada del centro. */
    function recorrido(lista, centro) {
        var pend = lista.filter(conUbicacion).slice(), sin = lista.filter(function (s) { return !conUbicacion(s); });
        if (!pend.length) return sin;
        pend.sort(function (a, b) { return km(b, centro) - km(a, centro); });
        var out = [pend.shift()];
        while (pend.length) {
            var ult = out[out.length - 1], mejor = 0;
            for (var i = 1; i < pend.length; i++) if (km(ult, pend[i]) < km(ult, pend[mejor])) mejor = i;
            out.push(pend.splice(mejor, 1)[0]);
        }
        return out.concat(sin);
    }

    /* Reparte sucursales [{key, nombre, lat, lon}] entre supervisores [{key, nombre}] y días (6 por defecto).
       → [{ supervisor: {key,nombre}, dias: [[sucursal, ...] × días] }] */
    function armar(sucursales, supervisores, nDias) {
        nDias = nDias || DIAS.length;
        var sups = (supervisores || []).filter(Boolean);
        if (!sups.length) return [];
        var ubic = sucursales.filter(conUbicacion), sin = sucursales.filter(function (s) { return !conUbicacion(s); });
        var centro = ubic.length ? { lat: ubic.reduce(function (s, x) { return s + Number(x.lat); }, 0) / ubic.length, lon: ubic.reduce(function (s, x) { return s + Number(x.lon); }, 0) / ubic.length } : null;
        /* Barrido por ángulo: zonas contiguas y del mismo tamaño. */
        var orden = ubic.slice().sort(function (a, b) { return Math.atan2(a.lat - centro.lat, a.lon - centro.lon) - Math.atan2(b.lat - centro.lat, b.lon - centro.lon); });
        var grupos = sups.map(function () { return []; }), n = orden.length, k = sups.length;
        var corte = 0; for (var g = 0; g < k; g++) { var tam = Math.floor(n / k) + (g < n % k ? 1 : 0); grupos[g] = orden.slice(corte, corte + tam); corte += tam; }
        sin.forEach(function (s) { var menor = 0; grupos.forEach(function (gr, i) { if (gr.length < grupos[menor].length) menor = i; }); grupos[menor].push(s); });
        return sups.map(function (sup, i) {
            var r = recorrido(grupos[i], centro), dias = [], m = r.length;
            for (var d = 0; d < nDias; d++) dias.push([]);
            /* Parejo: las primeras visitas se reparten una por día y lo que sobra va sumando desde el lunes. */
            var porDia = Math.floor(m / nDias), extra = m % nDias, pos = 0;
            for (var d2 = 0; d2 < nDias; d2++) { var c = porDia + (d2 < extra ? 1 : 0); dias[d2] = r.slice(pos, pos + c); pos += c; }
            return { supervisor: { key: sup.key, nombre: sup.nombre }, dias: dias };
        });
    }

    /* Link de Google Maps con todas las paradas del día (desde donde está el supervisor). */
    function linkMapa(paradas) {
        var p = (paradas || []).filter(conUbicacion);
        if (!p.length) return "";
        var dest = p[p.length - 1], pasos = p.slice(0, -1);
        return "https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=" + dest.lat + "," + dest.lon +
            (pasos.length ? "&waypoints=" + encodeURIComponent(pasos.map(function (x) { return x.lat + "," + x.lon; }).join("|")) : "");
    }
    function linkSucursal(s) { return !conUbicacion(s) && s.mapa && /^https?:\/\//i.test(s.mapa) ? s.mapa : conUbicacion(s) ? "https://www.google.com/maps/dir/?api=1&destination=" + s.lat + "," + s.lon : "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent((s.nombre || "") + " " + (s.direccion || "")); }

    /* Avance: visitas registradas contra la ruta. visitas: [{ semana, dia, key_sucursal, key_supervisor }]
       Con sucursales fijas una sucursal puede visitarse varias veces en la semana: cuenta cada parada (día + sucursal). */
    function claveVisita(key, dia) { return key + "|" + dia; }
    /* Con turnos, los dos supervisores pueden ir a la misma sucursal el mismo día: cada visita cuenta para quien la hizo. */
    function avance(ruta, visitas) {
        var hechas = {}, porDia = {}, porSupDia = {}, sinSup = {};
        (visitas || []).forEach(function (v) {
            hechas[v.key_sucursal] = v; if (v.dia == null) return;
            var k = claveVisita(v.key_sucursal, v.dia); porDia[k] = v;
            if (v.key_supervisor) porSupDia[k + "|" + v.key_supervisor] = v; else sinSup[k] = v;
        });
        var total = 0, ok = 0, porSup = [];
        (ruta || []).forEach(function (r) {
            var t = 0, h = 0; r.dias.forEach(function (d, i) { d.forEach(function (s) { t++; var k = claveVisita(s.key, i); if (porSupDia[k + "|" + r.supervisor.key] || sinSup[k] || (!Object.keys(porDia).length && hechas[s.key])) h++; }); });
            total += t; ok += h; porSup.push({ supervisor: r.supervisor, total: t, hechas: h });
        });
        return { total: total, hechas: ok, pct: total ? Math.round(ok / total * 100) : 0, porSupervisor: porSup, hechasPorSucursal: hechas, hechasPorDia: porDia };
    }

    /* ---------- Sucursales fijas por supervisor ----------
       Cada supervisor tiene SUS sucursales (asignacion: {key_sucursal: key_supervisor}). En la semana hace
       visitasPorDia visitas por día (2 por defecto, turno completo); las sucursales con más alumnos se visitan más veces. */
    /* Reparto inicial por zona con tamaños pedidos (ej. [5, 6]): barrido por ángulo alrededor del centro. */
    function proponerReparto(sucursales, supervisores, tamanos) {
        var ubic = sucursales.filter(conUbicacion), sin = sucursales.filter(function (s) { return !conUbicacion(s); });
        var centro = ubic.length ? { lat: ubic.reduce(function (t, x) { return t + Number(x.lat); }, 0) / ubic.length, lon: ubic.reduce(function (t, x) { return t + Number(x.lon); }, 0) / ubic.length } : null;
        var orden = centro ? ubic.slice().sort(function (a, b) { return Math.atan2(a.lat - centro.lat, a.lon - centro.lon) - Math.atan2(b.lat - centro.lat, b.lon - centro.lon); }) : [];
        /* El barrido puede arrancar en cualquier sucursal: se elige el corte con las zonas más compactas. */
        var mejor = null, n0 = orden.length;
        for (var r = 0; r < Math.max(1, n0); r++) {
            var rot = orden.slice(r).concat(orden.slice(0, r)), costo = 0, p0 = 0;
            supervisores.forEach(function (sup, i) {
                var n = tamanos && tamanos[i] != null ? tamanos[i] : Math.ceil((rot.length - p0) / (supervisores.length - i)), g = rot.slice(p0, p0 + n); p0 += n;
                if (!g.length) return;
                var c = { lat: g.reduce(function (t, x) { return t + Number(x.lat); }, 0) / g.length, lon: g.reduce(function (t, x) { return t + Number(x.lon); }, 0) / g.length };
                g.forEach(function (x) { costo += km(x, c); });
            });
            if (!mejor || costo < mejor.costo) mejor = { costo: costo, orden: rot };
        }
        orden = (mejor ? mejor.orden : orden).concat(sin);
        var out = {}, pos = 0;
        supervisores.forEach(function (sup, i) {
            var n = tamanos && tamanos[i] != null ? tamanos[i] : Math.ceil((orden.length - pos) / (supervisores.length - i));
            orden.slice(pos, pos + n).forEach(function (s) { out[s.key] = sup.key; }); pos += n;
        });
        orden.slice(pos).forEach(function (s) { out[s.key] = supervisores[supervisores.length - 1].key; });
        return out;
    }
    /* Visitas por semana de cada sucursal según su peso (alumnos), al menos 1, sumando el total del supervisor. */
    function visitasPorSucursal(sucs, pesos, total) {
        var n = sucs.length; if (!n) return {};
        var base = Math.max(1, Math.floor(total / n)), out = {}, resto = total - base * n;
        sucs.forEach(function (s) { out[s.key] = base; });
        sucs.slice().sort(function (a, b) { return (Number((pesos || {})[b.key]) || 0) - (Number((pesos || {})[a.key]) || 0); }).forEach(function (s) { if (resto > 0) { out[s.key]++; resto--; } });
        return out;
    }
    /* Ruta fija de la semana: cada supervisor recorre solo sus sucursales, en el orden más corto, sin repetir sucursal en el mismo día. */
    function armarFijo(sucursales, supervisores, asignacion, opc) {
        opc = opc || {};
        var nDias = opc.dias || DIAS.length, porDia = opc.visitasPorDia || 2, desde = opc.desde || 0;
        var ubic = sucursales.filter(conUbicacion);
        var centro = ubic.length ? { lat: ubic.reduce(function (t, x) { return t + Number(x.lat); }, 0) / ubic.length, lon: ubic.reduce(function (t, x) { return t + Number(x.lon); }, 0) / ubic.length } : null;
        return (supervisores || []).map(function (sup) {
            var mias = recorrido(sucursales.filter(function (s) { return asignacion[s.key] === sup.key; }), centro);
            var dias = []; for (var d = 0; d < DIAS.length; d++) dias.push([]);
            var libres = nDias - desde;
            if (mias.length && libres > 0) {
                var cupo = libres * porDia, cuantas = visitasPorSucursal(mias, opc.pesos, Math.max(mias.length, cupo));
                /* Rondas sobre el recorrido: A B C D E A B C D E A B… y de a «porDia» por día. */
                var seq = [], quedan = Object.assign({}, cuantas), hay = true;
                while (hay) { hay = false; mias.forEach(function (s) { if (quedan[s.key] > 0) { seq.push(s); quedan[s.key]--; hay = true; } }); }
                seq = seq.slice(0, cupo);   // armada a mitad de semana: lo que no entra queda para la próxima
                var dia = desde;
                seq.forEach(function (s) {
                    if (dia >= nDias) dia = desde;
                    while (dias[dia].length >= porDia || dias[dia].some(function (x) { return x.key === s.key; })) { dia++; if (dia >= nDias) { dia = desde; break; } }
                    if (dias[dia].length < porDia) dias[dia].push(s);
                    if (dias[dia].length >= porDia) dia++;
                });
            }
            return { supervisor: { key: sup.key, nombre: sup.nombre }, dias: dias, visitas: mias.length };
        });
    }
    /* ---------- Plan por día y por turno ----------
       Dirección marca, para cada sucursal y cada día, qué supervisor va (mañana, tarde o los dos).
       plan: { key_sucursal: { "0": [key_supervisor, ...], ... "5": [...] } } (0 = lunes). Cada día se recorre en el orden más corto. */
    function hayPlan(plan) { return !!plan && Object.keys(plan).some(function (k) { var p = plan[k] || {}; return Object.keys(p).some(function (d) { return (p[d] || []).length; }); }); }
    function armarPlan(sucursales, supervisores, plan) {
        var ubic = sucursales.filter(conUbicacion);
        var centro = ubic.length ? { lat: ubic.reduce(function (t, x) { return t + Number(x.lat); }, 0) / ubic.length, lon: ubic.reduce(function (t, x) { return t + Number(x.lon); }, 0) / ubic.length } : null;
        return (supervisores || []).map(function (sup) {
            var dias = DIAS.map(function (x, d) {
                return recorrido(sucursales.filter(function (s) { return ((plan[s.key] || {})[String(d)] || []).indexOf(sup.key) >= 0; }), centro);
            });
            return { supervisor: { key: sup.key, nombre: sup.nombre }, dias: dias };
        });
    }
    /* Horario de cada turno. turnos: { key_supervisor: "manana" | "tarde" | "completo" }. */
    var TURNOS = { manana: { nombre: "Mañana", inicio: "07:00", horas: 6 }, tarde: { nombre: "Tarde", inicio: "15:00", horas: 6 }, completo: { nombre: "Turno completo", inicio: "08:00", horas: 8 } };
    function horarioTurno(turno, cfg) {
        cfg = cfg || {}; var t = TURNOS[turno] ? turno : "completo", base = TURNOS[t], h = (cfg.turno_horas || {})[t] || {};
        if (t === "completo") return { turno: t, nombre: base.nombre, inicio: cfg.hora_inicio || base.inicio, horas: Number(cfg.horas) || base.horas };
        return { turno: t, nombre: base.nombre, inicio: h.inicio || base.inicio, horas: Number(h.horas) || base.horas };
    }
    /* Agenda del día: hora de llegada y salida de cada visita, con traslado estimado (25 km/h en ciudad + 10 min). */
    function agenda(paradas, opc) {
        opc = opc || {};
        var ini = opc.inicio || "08:00", horas = opc.horas || 8, min = Number(ini.slice(0, 2)) * 60 + Number(ini.slice(3, 5)), fin = min + horas * 60;
        var n = (paradas || []).length; if (!n) return [];
        var traslados = paradas.map(function (s, i) { return i ? Math.round(km(paradas[i - 1], s) / 25 * 60) + 10 : 0; });
        var cierre = 20;   // reporte del día al final
        var estadia = Math.max(60, Math.floor((fin - min - traslados.reduce(function (a, b) { return a + b; }, 0) - cierre) / n / 15) * 15);
        var hh = function (m) { return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
        var t = min, out = [];
        paradas.forEach(function (s, i) { t += traslados[i]; out.push({ sucursal: s, llega: hh(t), sale: hh(t + estadia), minutos: estadia, traslado: traslados[i] }); t += estadia; });
        out.cierre = { desde: hh(t), hasta: hh(Math.min(fin, t + cierre)) };
        return out;
    }
    /* Qué hacer en cada visita (minutos de una visita de 3 horas; se escalan a la estadía real). */
    var TAREAS = [
        { id: "mant", min: 30, texto: "Recorrida y checklist de mantenimiento (limpieza, baños, equipos)", link: "mantenimiento.html" },
        { id: "caja", min: 20, texto: "Caja: arqueo y ventas del día" },
        { id: "clase", min: 60, texto: "Ver una clase completa y calificar al entrenador (puntualidad, trato, técnica)", link: "calificaciones.html" },
        { id: "reten", min: 30, texto: "Retención: hablar con alumnos por vencer y que dejaron de venir" },
        { id: "venta", min: 30, texto: "Ventas: atender interesados, revisar la propaganda de la sucursal y proponer una nueva" },
        { id: "rep", min: 10, texto: "Novedades y fotos antes de salir" }
    ];
    function tareas(minutos) { var tot = TAREAS.reduce(function (a, t) { return a + t.min; }, 0), f = (minutos || tot) / tot; return TAREAS.map(function (t) { return Object.assign({}, t, { min: Math.max(5, Math.round(t.min * f / 5) * 5) }); }); }
    /* Metas: mes = promedio de inscripciones de los 3 meses completos anteriores + crecimiento (10 % por defecto);
       semana = la parte del mes que cae en esa semana (por días). */
    function metaMensual(promedio3m, crecimiento) { return Math.ceil(Math.round((Number(promedio3m) || 0) * (1 + (crecimiento == null ? 10 : crecimiento) / 100) * 100) / 100); }
    function metaSemanal(metaMes, lunesIso) {
        /* Cada día de la semana vale la meta del mes dividida por los días de su mes (la semana partida entre dos meses también). */
        var t = 0;
        for (var i = 0; i < 7; i++) { var d = new Date(lunesIso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + i); t += metaMes / new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); }
        return Math.ceil(Math.round(t * 100) / 100);
    }

    var API = { hayPlan: hayPlan, armarPlan: armarPlan, TURNOS: TURNOS, horarioTurno: horarioTurno, DIAS: DIAS, claveVisita: claveVisita, proponerReparto: proponerReparto, visitasPorSucursal: visitasPorSucursal, armarFijo: armarFijo, agenda: agenda, TAREAS: TAREAS, tareas: tareas, metaMensual: metaMensual, metaSemanal: metaSemanal, km: km, lunes: lunes, fechaDia: fechaDia, recorrido: recorrido, armar: armar, linkMapa: linkMapa, linkSucursal: linkSucursal, avance: avance };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    raiz.RUTA_LOGICA = API;
})(typeof window !== "undefined" ? window : this);
