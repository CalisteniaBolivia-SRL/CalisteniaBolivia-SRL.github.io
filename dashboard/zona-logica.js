/* =====================================================================================================
   Panel del supervisor («Mi zona») · reglas de medición (sin interfaz ni datos: se prueban solas con Node).
   Bolivia y Paraguay usan exactamente estas reglas.
   Cada supervisor es responsable de SUS sucursales (sup_config/general.asignacion: {key_sucursal: key_supervisor}).
   La barra de medición va de 0 a 100 y suma cinco partes, en una ventana de 4 semanas (28 días):
   - Presencia (20): cada sucursal, cada semana, con algo registrado por el supervisor (visita, calificación,
     revisión de mantenimiento o reemplazo).
   - Entrenadores calificados (20): una calificación de clase por sucursal por semana (4 en la ventana).
   - Mantenimiento (20): un checklist por sucursal por semana (4 en la ventana).
   - Fallas resueltas (15): de las fallas de sus sucursales de los últimos 90 días, cuántas ya se arreglaron.
   - Ingresos (25): lo cobrado en el mes contra la META de cada sucursal, a la misma altura del mes. La meta la pone
     Dirección (sup_config/general.metas_ingreso); si no hay, la sugerida: promedio de los últimos 12 meses + 10 %.
   Una parte sin datos no cuenta y las demás se reparten su peso.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var PARTES = [
        { id: "presencia", nombre: "Presencia en sus sucursales", peso: 20, ayuda: "Cada sucursal, cada semana, con algo registrado por el supervisor (visita, calificación, checklist o reemplazo)." },
        { id: "calif", nombre: "Entrenadores calificados", peso: 20, ayuda: "Una clase calificada por sucursal por semana." },
        { id: "mant", nombre: "Mantenimiento al día", peso: 20, ayuda: "Un checklist de mantenimiento por sucursal por semana." },
        { id: "fallas", nombre: "Fallas resueltas", peso: 15, ayuda: "De las fallas de sus sucursales de los últimos 90 días, las que ya se arreglaron." },
        { id: "ingresos", nombre: "Ingresos contra la meta", peso: 25, ayuda: "Lo cobrado en el mes contra la meta de cada sucursal, a la misma altura del mes." }
    ];
    var SEMANAS = 4, POR_SEMANA = 1, CREC_META = 10;
    /* Meta sugerida de una sucursal: el promedio de los últimos 12 meses + 10 %, redondeada a mil. */
    function metaSugerida(prom, crec) { return prom > 0 ? Math.round(prom * (1 + (crec == null ? CREC_META : crec) / 100) / 1000) * 1000 : null; }
    /* Velocímetro del mes: cuánto de la meta va (0 a 100 %), dónde tendría que estar hoy y cuánto acelerar.
       dia = día de hoy (lo cobrado ya incluye parte de hoy, así que hoy todavía cuenta como día para vender). */
    function velocimetro(cobrado, meta, dia, dm) {
        if (!(meta > 0)) return null;
        var c = Number(cobrado) || 0, restan = Math.max(1, dm - dia + 1), ritmoDia = dia > 0 ? c / dia : 0, falta = Math.max(0, meta - c);
        var porDia = falta / restan, deberia = dia / dm;
        return { avance: c / meta, deberia: deberia, falta: falta, restan: restan, porDia: porDia, ritmoDia: ritmoDia,
            acelerar: falta <= 0 ? 0 : ritmoDia > 0 ? porDia / ritmoDia - 1 : null, cierre: ritmoDia * dm, cumplida: falta <= 0 };
    }

    function norm(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^sucursal\s+/, "").replace(/\s+/g, " ").trim(); }
    function sumarDias(iso, n) { var d = new Date(String(iso).slice(0, 10) + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
    function diasMes(mk) { return new Date(Date.UTC(+mk.slice(0, 4), +mk.slice(5, 7), 0)).getUTCDate(); }
    function semanaDe(fecha, hoy) { var a = Date.parse(String(fecha).slice(0, 10) + "T12:00:00Z"), b = Date.parse(hoy + "T12:00:00Z"), d = Math.floor((b - a) / 864e5); return d < 0 || d >= SEMANAS * 7 ? -1 : Math.floor(d / 7); }

    /* Sucursales de un supervisor (las activas que tiene asignadas). */
    function zonaDe(sucursales, asignacion, keySup) {
        return (sucursales || []).filter(function (s) { return s.activa !== false && (asignacion || {})[s.key] === keySup; });
    }
    /* Nombre normalizado de cada sucursal (la de la configuración y la del sistema) → key. */
    function indice(sucursales) {
        var o = {}; (sucursales || []).forEach(function (s) { [s.nombre, s.nombre_erp].forEach(function (n) { if (n) o[norm(n)] = s.key; }); }); return o;
    }

    /* Medición de un supervisor.
       d = { hoy, keySup, zona: [{key,nombre}], idx (indice), calif:[{fecha,sucursal,registrado_por,promedio}], rev:[{fecha,sucursal,registrado_por}],
             fallas:[{fecha,sucursal,estado,urgencia}], reemp:[{fecha,sucursal,registrado_por}], visitas:[{fecha,key_sucursal,sucursal,key_supervisor}],
             ingresos: { mes: {norm: cobrado}, prom: {norm: promedio12} } | null, metas: {key_sucursal: meta} } */
    function medir(d) {
        var hoy = d.hoy, zona = d.zona || [], idx = d.idx || {}, keys = {}, N = zona.length;
        zona.forEach(function (s) { keys[s.key] = 1; });
        var suc = {}; zona.forEach(function (s) { suc[s.key] = { key: s.key, nombre: s.nombre, calif: 0, notas: [], rev: 0, ultRev: "", fallasAb: 0, urgentes: 0, fallasRes: 0, fallasTot: 0, reemp: 0, sinAviso: 0, semanas: [0, 0, 0, 0], ultVisita: "", cobrado: null, prom: null }; });
        var deSuc = function (x) { var k = x.key_sucursal && keys[x.key_sucursal] ? x.key_sucursal : idx[norm(x.sucursal)]; return k && suc[k] ? suc[k] : null; };
        var desde28 = sumarDias(hoy, -(SEMANAS * 7 - 1)), desde90 = sumarDias(hoy, -89);
        var marca = function (s, fecha, quien) { if (quien !== d.keySup) return; var w = semanaDe(fecha, hoy); if (w >= 0) s.semanas[w] = 1; if (String(fecha).slice(0, 10) > s.ultVisita) s.ultVisita = String(fecha).slice(0, 10); };
        (d.calif || []).forEach(function (x) { var s = deSuc(x); if (!s || x.fecha < desde28 || x.fecha > hoy) return; s.calif++; if (Number(x.promedio) > 0) s.notas.push(Number(x.promedio)); marca(s, x.fecha, x.registrado_por); });
        (d.rev || []).forEach(function (x) { var s = deSuc(x); if (!s) return; if (x.fecha > s.ultRev) s.ultRev = x.fecha; if (x.fecha < desde28 || x.fecha > hoy) return; s.rev++; marca(s, x.fecha, x.registrado_por); });
        (d.reemp || []).forEach(function (x) { var s = deSuc(x); if (!s || x.fecha < desde28 || x.fecha > hoy) return; s.reemp++; if (x.aviso === "sin_aviso") s.sinAviso++; marca(s, x.fecha, x.registrado_por); });
        (d.visitas || []).forEach(function (x) { var s = deSuc(x); if (!s) return; marca(s, x.fecha, x.key_supervisor); });
        (d.fallas || []).forEach(function (x) {
            var s = deSuc(x); if (!s) return;
            if (x.estado === "abierta") { s.fallasAb++; if (x.urgencia === "urgente") s.urgentes++; }
            if (String(x.fecha || "").slice(0, 10) >= desde90) { s.fallasTot++; if (x.estado === "resuelta") s.fallasRes++; }
        });
        var ing = d.ingresos, dia = +hoy.slice(8, 10), dm = diasMes(hoy.slice(0, 7)), cob = 0, esp = 0, metaTot = 0, metas = d.metas || {};
        if (ing) zona.forEach(function (s) {
            var n = norm(s.nombre_erp || s.nombre), c = (ing.mes || {})[n], p = (ing.prom || {})[n], r = suc[s.key];
            if (c == null && n !== norm(s.nombre)) { c = (ing.mes || {})[norm(s.nombre)]; p = (ing.prom || {})[norm(s.nombre)]; }
            r.cobrado = c == null ? 0 : c; r.prom = p == null ? null : p;
            r.meta = Number(metas[s.key]) > 0 ? Number(metas[s.key]) : metaSugerida(p); r.metaSugerida = !(Number(metas[s.key]) > 0);
            if (r.meta > 0) { r.ritmo = r.cobrado / (r.meta * dia / dm); r.vel = velocimetro(r.cobrado, r.meta, dia, dm); cob += r.cobrado; esp += r.meta * dia / dm; metaTot += r.meta; }
        });
        var lista = zona.map(function (s) { var r = suc[s.key]; r.nota = r.notas.length ? r.notas.reduce(function (a, b) { return a + b; }, 0) / r.notas.length : null; delete r.notas; return r; });
        var cap = function (n, m) { return Math.min(n, m); };
        var val = {
            presencia: N ? lista.reduce(function (t, r) { return t + r.semanas.reduce(function (a, b) { return a + b; }, 0); }, 0) / (N * SEMANAS) : null,
            calif: N ? lista.reduce(function (t, r) { return t + cap(r.calif, SEMANAS * POR_SEMANA); }, 0) / (N * SEMANAS * POR_SEMANA) : null,
            mant: N ? lista.reduce(function (t, r) { return t + cap(r.rev, SEMANAS * POR_SEMANA); }, 0) / (N * SEMANAS * POR_SEMANA) : null
        };
        var fTot = lista.reduce(function (t, r) { return t + r.fallasTot; }, 0), fRes = lista.reduce(function (t, r) { return t + r.fallasRes; }, 0);
        val.fallas = fTot ? fRes / fTot : null;
        val.ingresos = esp > 0 ? cob / esp : null;
        var partes = PARTES.map(function (p) { var v = val[p.id]; return Object.assign({}, p, { valor: v, puntos: v == null ? null : Math.round(Math.min(1, v) * 100) }); });
        return { sucursales: lista, partes: partes, puntaje: puntaje(partes), ritmo: val.ingresos, cobrado: cob, esperado: esp, meta: metaTot || null, vel: velocimetro(cob, metaTot, dia, dm),
            fallasAbiertas: lista.reduce(function (t, r) { return t + r.fallasAb; }, 0), urgentes: lista.reduce(function (t, r) { return t + r.urgentes; }, 0) };
    }
    /* Puntaje 0–100: promedio ponderado de las partes con datos. */
    function puntaje(partes) {
        var con = (partes || []).filter(function (p) { return p.puntos != null; }), w = con.reduce(function (t, p) { return t + p.peso; }, 0);
        return w ? Math.round(con.reduce(function (t, p) { return t + p.puntos * p.peso; }, 0) / w) : null;
    }
    function nivel(n) { return n == null ? "sin" : n >= 80 ? "bien" : n >= 60 ? "medio" : "mal"; }

    var API = { metaSugerida: metaSugerida, velocimetro: velocimetro, CREC_META: CREC_META, PARTES: PARTES, SEMANAS: SEMANAS, norm: norm, zonaDe: zonaDe, indice: indice, medir: medir, puntaje: puntaje, nivel: nivel, sumarDias: sumarDias, diasMes: diasMes };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    raiz.ZONA_LOGICA = API;
})(typeof window !== "undefined" ? window : this);
