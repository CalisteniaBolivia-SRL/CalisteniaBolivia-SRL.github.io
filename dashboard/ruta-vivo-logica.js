/* =====================================================================================================
   Ubicación de supervisores · lógica pura (sin pantalla), con pruebas en pruebas/ruta-vivo.test.js.
   - La jornada la empieza y la termina el propio supervisor; solo se manda la ubicación mientras dura.
   - Se guarda la última posición (ub_vivo). Los supervisores, además, el recorrido del día (ub_rec/<id>_<día>) para el Tracker en vivo.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var CADA_MS = 120000;            // se manda una posición cada 2 minutos
    var MOVIO_M = 150;               // o antes, si se movió más de esto (y pasó al menos medio minuto)
    var MIN_ENTRE_MS = 30000;
    var HORAS_MAX = 14;              // una jornada se cierra sola a las 14 horas
    var EN_SUCURSAL_M = 300;         // «está en la sucursal» si está a menos de esto

    function km(a, b) {
        var R = 6371, rad = Math.PI / 180, dLa = (b.lat - a.lat) * rad, dLo = (b.lon - a.lon) * rad;
        var x = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
        return 2 * R * Math.asin(Math.sqrt(x));
    }
    function posValida(p) {
        var la = Number(p && p.lat), lo = Number(p && p.lon);
        return isFinite(la) && isFinite(lo) && p.lat != null && p.lon != null && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && !(la === 0 && lo === 0);
    }
    /* La sucursal más cercana a una posición. { nombre, key, dist_m, en_sucursal } o null. */
    function cercana(pos, sucursales) {
        if (!posValida(pos)) return null;
        var mejor = null;
        (sucursales || []).forEach(function (s) {
            if (s == null || !posValida({ lat: s.lat, lon: s.lon })) return;
            var d = Math.round(km({ lat: Number(pos.lat), lon: Number(pos.lon) }, { lat: Number(s.lat), lon: Number(s.lon) }) * 1000);
            if (!mejor || d < mejor.dist_m) mejor = { nombre: s.nombre || "", key: s.key || "", dist_m: d };
        });
        if (mejor) mejor.en_sucursal = mejor.dist_m <= EN_SUCURSAL_M;
        return mejor;
    }
    /* ¿Toca mandar esta posición? ult = { lat, lon, t (ms) } de lo último que se mandó. */
    function debeEnviar(ult, pos, ahoraMs) {
        if (!posValida(pos)) return false;
        if (!ult || !(ult.t > 0)) return true;
        var pasado = ahoraMs - ult.t;
        if (pasado >= CADA_MS) return true;
        if (pasado < MIN_ENTRE_MS) return false;
        return km({ lat: Number(ult.lat), lon: Number(ult.lon) }, { lat: Number(pos.lat), lon: Number(pos.lon) }) * 1000 >= MOVIO_M;
    }
    /* Tracker en vivo (supervisores): cada 10 s si se movió algo, y cada 30 s aunque esté quieto (así se sabe que sigue con señal). */
    var VIVO = { CADA_MS: 30000, MIN_ENTRE_MS: 10000, MOVIO_M: 12, SIN_SENAL_S: 90 };
    function enVivo(rolId) { return rolId === "supervision"; }
    function debeEnviarVivo(ult, pos, ahoraMs) {
        if (!posValida(pos)) return false;
        if (!ult || !(ult.t > 0)) return true;
        var pasado = ahoraMs - ult.t;
        if (pasado >= VIVO.CADA_MS) return true;
        if (pasado < VIVO.MIN_ENTRE_MS) return false;
        return km({ lat: Number(ult.lat), lon: Number(ult.lon) }, { lat: Number(pos.lat), lon: Number(pos.lon) }) * 1000 >= VIVO.MOVIO_M;
    }
    /* Un punto del recorrido del día: a/o = lat/lon, t = segundos, v = km/h que da el celular (o null). */
    function punto(pos, ahoraMs) {
        var v = pos && pos.vel != null && isFinite(Number(pos.vel)) && Number(pos.vel) >= 0 ? Math.round(Number(pos.vel) * 3.6) : null;
        return { a: redondear(pos.lat, 5), o: redondear(pos.lon, 5), t: Math.round(ahoraMs / 1000), v: v };
    }
    /* Kilómetros del recorrido (descarta saltos imposibles del GPS: más de 150 km/h entre dos puntos). */
    function kmRecorrido(pts) {
        var tot = 0, prev = null;
        (pts || []).slice().sort(function (x, y) { return x.t - y.t; }).forEach(function (q) {
            if (!posValida({ lat: q.a, lon: q.o })) return;
            if (prev) { var d = km({ lat: prev.a, lon: prev.o }, { lat: q.a, lon: q.o }), h = Math.max(1, q.t - prev.t) / 3600; if (d / h <= 150) tot += d; else return; }
            prev = q;
        });
        return Math.round(tot * 10) / 10;
    }
    /* Velocidad actual (km/h): la del celular o, si no la dio, la de los dos últimos puntos. */
    function velocidad(pts) {
        var l = (pts || []).slice().sort(function (x, y) { return x.t - y.t; }), u = l[l.length - 1], a = l[l.length - 2];
        if (!u) return null;
        if (u.v != null) return u.v;
        if (!a || u.t - a.t <= 0 || u.t - a.t > 120) return null;
        return Math.round(km({ lat: a.a, lon: a.o }, { lat: u.a, lon: u.o }) / ((u.t - a.t) / 3600));
    }
    /* Estado en el tracker, al segundo. */
    function estadoVivo(doc, vel, ahoraMs) {
        if (!doc) return { clave: "nunca", color: "#8D9299", texto: "Sin jornada" };
        var t = Date.parse(doc.fecha || ""), seg = t > 0 ? Math.max(0, Math.round((ahoraMs - t) / 1000)) : null;
        if (doc.activo === false) return { clave: "terminada", color: "#8D9299", texto: "Jornada terminada", seg: seg };
        if (seg == null) return { clave: "sin_senal", color: "#E5736B", texto: "Sin señal", seg: null };
        var hace = seg < 60 ? seg + " s" : seg < 3600 ? Math.floor(seg / 60) + " min" : Math.floor(seg / 3600) + " h " + Math.floor(seg % 3600 / 60) + " min";
        if (seg > VIVO.SIN_SENAL_S) return { clave: "sin_senal", color: "#E5736B", texto: "Sin señal hace " + hace, seg: seg };
        if (vel != null && vel >= 4) return { clave: "mueve", color: "#4FA3E0", texto: "En movimiento · " + vel + " km/h", seg: seg };
        return { clave: "quieto", color: "#6FBF95", texto: "En vivo · quieto", seg: seg };
    }
    /* Registro del día de un supervisor a partir de sus puntos: horario, km, paradas en cada sucursal y ratos sin señal.
       Una parada cuenta desde 3 minutos (pasar por la puerta no es una visita); salir menos de 5 minutos no la corta. */
    var PARADA_MIN_S = 180, HUECO_S = 300;
    function registroDia(p, sucursales) {
        var pts = (p || []).filter(function (q) { return q && q.t > 0 && posValida({ lat: q.a, lon: q.o }); }).sort(function (x, y) { return x.t - y.t; });
        if (!pts.length) return null;
        var par = [], huecos = [], act = null, prev = null;
        pts.forEach(function (q) {
            if (prev && q.t - prev.t > HUECO_S) huecos.push({ de: prev.t, a: q.t, min: Math.round((q.t - prev.t) / 60) });
            prev = q;
            var c = cercana({ lat: q.a, lon: q.o }, sucursales), n = c && c.en_sucursal ? c.nombre : null;
            if (act && (n === act.nombre)) { act.a = q.t; return; }
            if (act && !n && q.t - act.a < HUECO_S) return;
            if (act) { par.push(act); act = null; }
            if (n) act = { nombre: n, de: q.t, a: q.t };
        });
        if (act) par.push(act);
        par = par.filter(function (x) { return x.a - x.de >= PARADA_MIN_S; }).map(function (x) { x.min = Math.round((x.a - x.de) / 60); return x; });
        return { de: pts[0].t, a: pts[pts.length - 1].t, min: Math.round((pts[pts.length - 1].t - pts[0].t) / 60), km: kmRecorrido(pts), puntos: pts, paradas: par, huecos: huecos, sin_senal_min: huecos.reduce(function (t, h) { return t + h.min; }, 0) };
    }
    function jornadaVencida(inicioIso, ahoraMs) {
        var t = Date.parse(inicioIso || "");
        return !(t > 0) || ahoraMs - t > HORAS_MAX * 3600000;
    }
    function redondear(n, d) { var f = Math.pow(10, d); return Math.round(Number(n) * f) / f; }
    /* Qué es cada persona para el mapa (el primero de la lista que tenga). */
    var ROLES = [["direccion", "Dirección"], ["supervision", "Supervisor"], ["mi_entrenamiento", "Entrenador"], ["jefe_atc", "Jefa de ATC"], ["atencion", "Atención al cliente"], ["atc", "Atención al cliente"], ["administracion", "Administración"], ["marketing", "Marketing"], ["rrhh", "RRHH"], ["contabilidad", "Contabilidad"], ["mantenimiento", "Mantenimiento"]];
    function rolDe(tiene) {
        for (var i = 0; i < ROLES.length; i++) if (tiene(ROLES[i][0])) return { id: ROLES[i][0] === "atc" ? "atencion" : ROLES[i][0], nombre: ROLES[i][1] };
        return { id: "equipo", nombre: "Equipo" };
    }
    /* El documento que se guarda en ub_vivo/<id> (solo estos campos; las reglas de Firestore los exigen). */
    function armarDoc(o) {
        var p = o.pos || {}, c = cercana(p, o.sucursales), d = {
            key_usuario: String(o.key || ""), nombre: String(o.nombre || "").slice(0, 80), rol: String((o.rol && o.rol.id) || "equipo").slice(0, 30), rol_nombre: String((o.rol && o.rol.nombre) || "Equipo").slice(0, 40),
            lat: redondear(p.lat, 5), lon: redondear(p.lon, 5), prec: p.prec != null ? Math.max(0, Math.round(Number(p.prec))) : null,
            fecha: new Date(o.ahoraMs).toISOString(), activo: o.activo !== false, inicio: String(o.inicio || ""), acepto: String(o.acepto || "")
        };
        if (o.modulo) { d.modulo = String(o.modulo).slice(0, 60); d.modulo_fecha = d.fecha; }
        if (c) { d.sucursal_cercana = String(c.nombre).slice(0, 80); d.dist_m = c.dist_m; }
        return d;
    }
    /* Día local (AAAA-MM-DD) en la zona horaria de cada país. */
    function diaLocal(ms, py) {
        try { return new Intl.DateTimeFormat("en-CA", { timeZone: py ? "America/Asuncion" : "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms)).slice(0, 10); }
        catch (e) { return new Date(ms - 4 * 3600000).toISOString().slice(0, 10); }
    }
    /* El registro de ingreso del día (ub_ingreso/<id>_<día>): la primera vez que la persona empieza su jornada ese día. */
    /* Sin posición (el celular no contestó o no tenía señal): el ingreso queda igual, con sin_ubic = motivo y sin coordenadas. */
    function armarIngreso(o) {
        var p = o.pos, d = { key_usuario: String(o.key || ""), nombre: String(o.nombre || "").slice(0, 80), rol: String((o.rol && o.rol.id) || "equipo").slice(0, 30), rol_nombre: String((o.rol && o.rol.nombre) || "Equipo").slice(0, 40),
            dia: diaLocal(o.ahoraMs, o.py), fecha: new Date(o.ahoraMs).toISOString(), acepto: String(o.acepto || "") };
        if (p && posValida(p)) { d.lat = redondear(p.lat, 5); d.lon = redondear(p.lon, 5); d.prec = p.prec != null ? Math.max(0, Math.round(Number(p.prec))) : null; }
        else d.sin_ubic = String(o.sinUbic || "sin-respuesta").slice(0, 20);
        if (o.equipo) d.equipo = String(o.equipo).slice(0, 60);
        return d;
    }
    /* Celular y navegador en pocas palabras, para saber desde qué equipo entró cada uno (ej. «iPhone · Safari»). */
    function equipo(ua) {
        ua = String(ua || "");
        var so = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? ((/;\s*([^;)]+?)\s+Build\//.exec(ua) || [])[1] || "Android") : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Otro";
        var nav = /CapitalcorpEquipo/.test(ua) ? "app Capitalcorp Equipo" : /Instagram/.test(ua) ? "dentro de Instagram" : /FBAN|FBAV|FB_IAB/.test(ua) ? "dentro de Facebook" : /TikTok|musical_ly/.test(ua) ? "dentro de TikTok" : /; wv\)/.test(ua) ? "dentro de otra app"
            : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /EdgA?\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "otro navegador";
        return so + " · " + nav;
    }
    function minutos(ms) { return Math.max(0, Math.round(ms / 60000)); }
    function duracion(min) { return min < 60 ? min + " min" : (Math.floor(min / 60) + " h" + (min % 60 ? " " + (min % 60) + " min" : "")); }
    /* Cómo se ve un supervisor en la lista de Dirección. */
    function estado(doc, ahoraMs, horaTxt) {
        if (!doc) return { clave: "nunca", color: "#8D9299", texto: "Todavía no empezó su jornada" };
        var t = Date.parse(doc.fecha || ""), edad = t > 0 ? minutos(ahoraMs - t) : null;
        if (doc.activo === false) return { clave: "terminada", color: "#8D9299", texto: "Jornada terminada" + (horaTxt ? " a las " + horaTxt : ""), minutos: edad };
        if (edad == null) return { clave: "sin_senal", color: "#E5736B", texto: "Sin señal", minutos: null };
        if (edad <= 5) return { clave: "vivo", color: "#6FBF95", texto: "En vivo" + (edad > 0 ? " · hace " + edad + " min" : ""), minutos: edad };
        if (edad <= 20) return { clave: "reciente", color: "#E0B04A", texto: "Hace " + duracion(edad), minutos: edad };
        return { clave: "sin_senal", color: "#E5736B", texto: "Sin señal hace " + duracion(edad), minutos: edad };
    }
    /* Una visita marcada: ¿se marcó en la sucursal? */
    function visitaTono(v) {
        if (v == null || v.dist_m == null) return { clave: "sin_dato", color: "#8D9299", texto: "Sin ubicación" };
        return v.dist_m <= 500 ? { clave: "ok", color: "#6FBF95", texto: "En la sucursal (a " + v.dist_m + " m)" }
            : { clave: "lejos", color: "#E5736B", texto: "Lejos: a " + (Math.round(v.dist_m / 100) / 10) + " km de la sucursal" };
    }
    var API = { registroDia: registroDia, duracion: duracion, VIVO: VIVO, enVivo: enVivo, debeEnviarVivo: debeEnviarVivo, punto: punto, kmRecorrido: kmRecorrido, velocidad: velocidad, estadoVivo: estadoVivo, CADA_MS: CADA_MS, HORAS_MAX: HORAS_MAX, EN_SUCURSAL_M: EN_SUCURSAL_M, km: km, posValida: posValida, cercana: cercana, debeEnviar: debeEnviar, jornadaVencida: jornadaVencida, armarDoc: armarDoc, ROLES: ROLES, rolDe: rolDe, diaLocal: diaLocal, armarIngreso: armarIngreso, equipo: equipo, estado: estado, visitaTono: visitaTono, duracion: duracion };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.RUTA_VIVO_LOGICA = API;
})(typeof window !== "undefined" ? window : globalThis);
