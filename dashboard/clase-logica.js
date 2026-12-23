/* Clase en pantalla · lógica pura de la línea de tiempo de una clase por intervalos (tipo Seconds / Tabata).
   La MISMA lógica corre en la tele (dashboard/clase-tv.js), en la función claseTv (functions/clase-logica.js es copia
   exacta de este archivo; la prueba pruebas/clase-logica.test.js verifica que sean iguales) y en la app del entrenador
   (app-red-social, misma función). Si se cambia acá, se cambia en los tres lados: así la tele y el teléfono cuentan igual.
   Plan: { titulo, prep, rondas, descanso_ronda, bloques: [{ nombre, video, trabajo, descanso }] }  (segundos). */
(function (raiz) {
    "use strict";

    var LIM = { titulo: 60, nombre: 60, video: 400, prep: [0, 60], rondas: [1, 30], descanso_ronda: [0, 600], bloques: 40, trabajo: [1, 3600], descanso: [0, 3600] };

    function entero(v, min, max, defecto) {
        var n = Math.round(Number(v));
        if (!isFinite(n)) n = defecto;
        return Math.min(max, Math.max(min, n));
    }
    function texto(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
    function videoValido(u) { u = String(u || ""); return u.length <= LIM.video && /^https:\/\/[^\s"'<>]{4,}$/.test(u) ? u : null; }

    /* Aplica los límites del contrato y recorta. Devuelve null si no hay ningún ejercicio. */
    function normalizarPlan(plan) {
        var p = plan && typeof plan === "object" ? plan : {};
        var bl = Array.isArray(p.bloques) ? p.bloques.slice(0, LIM.bloques) : [];
        var bloques = bl.filter(function (b) { return b && typeof b === "object"; }).map(function (b, i) {
            return { nombre: texto(b.nombre, LIM.nombre) || "Ejercicio " + (i + 1), video: videoValido(b.video),
                trabajo: entero(b.trabajo, LIM.trabajo[0], LIM.trabajo[1], 30), descanso: entero(b.descanso, LIM.descanso[0], LIM.descanso[1], 0) };
        });
        if (!bloques.length) return null;
        return { titulo: texto(p.titulo, LIM.titulo), prep: entero(p.prep, LIM.prep[0], LIM.prep[1], 10), rondas: entero(p.rondas, LIM.rondas[0], LIM.rondas[1], 1),
            descanso_ronda: entero(p.descanso_ronda, LIM.descanso_ronda[0], LIM.descanso_ronda[1], 0), bloques: bloques };
    }

    /* Tramos en orden: prep → por ronda, por bloque: trabajo → descanso (o descanso_ronda al cerrar una ronda que no es la última).
       Después del último bloque de la última ronda no hay descanso. Los tramos de 0 s no existen. */
    function tramos(plan) {
        var p = plan || {}, bl = p.bloques || [], R = Math.max(1, Math.round(Number(p.rondas)) || 1), out = [], t = 0;
        var poner = function (tipo, bloque, ronda, dur) { dur = Math.max(0, Number(dur) || 0); if (dur > 0) { out.push({ tipo: tipo, bloque: bloque, ronda: ronda, dur: dur, desde: t }); t += dur; } };
        poner("prep", null, null, p.prep);
        for (var r = 1; r <= R; r++) {
            for (var b = 0; b < bl.length; b++) {
                poner("trabajo", b, r, bl[b].trabajo);
                var ultimoBloque = b === bl.length - 1, ultimaRonda = r === R;
                if (ultimoBloque && ultimaRonda) continue;
                if (ultimoBloque && Number(p.descanso_ronda) > 0) poner("descanso_ronda", b, r, p.descanso_ronda);
                else poner("descanso", b, r, bl[b].descanso);
            }
        }
        return out;
    }
    function duracion(plan) { var ts = tramos(plan), u = ts[ts.length - 1]; return u ? u.desde + u.dur : 0; }

    /* Qué está pasando en el segundo t (decimal) de la clase. */
    function fase(plan, t) {
        var ts = tramos(plan), u = ts[ts.length - 1], total = u ? u.desde + u.dur : 0, bl = (plan && plan.bloques) || [];
        t = Math.max(0, Number(t) || 0);
        if (!ts.length || t >= total) return { tipo: "fin", total: total, t: Math.min(t, total), total_tramos: ts.length };
        var idx = 0;
        while (idx < ts.length - 1 && t >= ts[idx].desde + ts[idx].dur) idx++;
        var x = ts[idx], sig = null;
        for (var j = idx + 1; j < ts.length; j++) if (ts[j].tipo === "trabajo") { sig = { nombre: (bl[ts[j].bloque] || {}).nombre || "", tipo: "trabajo", bloque: ts[j].bloque, ronda: ts[j].ronda }; break; }
        return { tipo: x.tipo, bloque: x.bloque, ronda: x.ronda, restante: x.desde + x.dur - t, dur: x.dur, desde: x.desde, idx: idx, total_tramos: ts.length,
            siguiente: sig, total: total, t: t };
    }

    /* Pitidos que tocan entre t0 (sin incluir) y t1 (incluido): «largo» al empezar cada tramo, «corto» a los 3, 2 y 1 s del final
       de cada tramo, «fin» al terminar la clase. Cada aparato los calcula con su propio reloj. */
    function eventos(plan, t0, t1) {
        var ts = tramos(plan), u = ts[ts.length - 1], total = u ? u.desde + u.dur : 0, out = [];
        if (!(t1 > t0)) return out;
        var en = function (s) { return s > t0 && s <= t1; };
        ts.forEach(function (x, i) {
            if (en(x.desde) || (i === 0 && x.desde === 0 && t0 < 0 && t1 >= 0)) out.push({ t: x.desde, tipo: "largo", idx: i });
            for (var k = 3; k >= 1; k--) { var s = x.desde + x.dur - k; if (s > x.desde && en(s)) out.push({ t: s, tipo: "corto", idx: i }); }
        });
        if (total > 0 && en(total)) out.push({ t: total, tipo: "fin" });
        return out.sort(function (a, b) { return a.t - b.t; });
    }

    /* «0:45» o «2:05»; menos de un minuto, solo los segundos. Redondea hacia arriba: 0,2 s restantes se ven como 1. */
    function reloj(seg) {
        var s = Math.max(0, Math.ceil(Number(seg) - 1e-6));
        if (s < 60) return String(s);
        var m = Math.floor(s / 60), r = s % 60;
        return m + ":" + (r < 10 ? "0" : "") + r;
    }

    var API = { LIM: LIM, normalizarPlan: normalizarPlan, tramos: tramos, duracion: duracion, fase: fase, eventos: eventos, reloj: reloj };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.ClaseLogica = API;
})(typeof window !== "undefined" ? window : this);
