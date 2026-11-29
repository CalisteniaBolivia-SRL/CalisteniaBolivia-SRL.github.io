/* =====================================================================================================
   Camino a la meta · lógica (sin pantalla; se prueba en pruebas/meta.test.js).
   Con la meta de ingresos del mes, lo que va entrando y los datos del sistema arma el plan de ataque:
   cuánto falta, cuánto hay que vender por día y por semana, y qué palancas cubren esa diferencia más rápido
   (renovar a los que vencen, recuperar vencidos, referidos, subir el ticket, empujar las sedes atrasadas).
   Bolivia y Paraguay usan exactamente estas reglas.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    /* Supuestos por defecto (Dirección los cambia en la pantalla). Son conservadores a propósito. */
    var SUPUESTOS = {
        renovacion: 20,   // puntos extra de renovación entre los que vencen este mes, llamándolos uno por uno
        recuperacion: 8,  // % de los vencidos de los últimos 60 días que vuelven con una campaña de reactivación
        referidos: 2,     // % de los alumnos activos que traen un amigo este mes
        ticket: 10        // % de las ventas en promoción que se pasan a un plan regular
    };
    function r(n) { return Math.round(n || 0); }
    function diasRestantes(dia, diasMes) { return Math.max(0, diasMes - dia); }

    /* Ritmo del mes: lo que entró, la proyección al cierre y lo que hace falta por día para llegar. */
    function ritmo(meta, actual, dia, diasMes) {
        var resta = diasRestantes(dia, diasMes), porDia = dia ? actual / dia : 0, proy = actual + porDia * resta;
        var falta = Math.max(0, meta - actual);
        return {
            meta: r(meta), actual: r(actual), dia: dia, diasMes: diasMes, resta: resta,
            pct: meta ? r(actual / meta * 100) : null, debiaIr: meta ? r(meta * dia / diasMes) : null,
            porDia: r(porDia), necesarioDia: resta ? r(falta / resta) : (falta ? r(falta) : 0),
            proyeccion: r(proy), pctProy: meta ? r(proy / meta * 100) : null,
            falta: r(falta), faltaProy: r(Math.max(0, meta - proy)),
            semanas: Math.max(1, Math.ceil(resta / 7))
        };
    }

    /* Palancas: cada una con lo que hay en juego, lo que se puede sacar con el supuesto y la acción concreta. */
    function palancas(d, sup) {
        sup = Object.assign({}, SUPUESTOS, sup || {});
        var t = d.ticket || 0, l = [];
        if (d.porVencer > 0 && t) {
            var n = Math.ceil(d.porVencer * sup.renovacion / 100);
            l.push({ id: "renovar", titulo: "Renovar a los que vencen este mes", cantidad: d.porVencer, extra: n, potencial: r(n * (d.ticketRenov || t)), enJuego: r(d.porVencer * (d.ticketRenov || t)),
                accion: "Atención al Cliente llama uno por uno a los " + d.porVencer + " alumnos que vencen antes de fin de mes, ANTES de que venzan. Meta: que renueven " + n + " más de los que renovarían solos.",
                quien: "ATC · Jefe de ATC", ir: "atc" });
        }
        if (d.vencidos > 0 && t) {
            var v = Math.ceil(d.vencidos * sup.recuperacion / 100);
            l.push({ id: "recuperar", titulo: "Recuperar a los que vencieron", cantidad: d.vencidos, extra: v, potencial: r(v * t), enJuego: r(d.vencidos * t),
                accion: "Campaña de reactivación para " + (d.vencidos === 1 ? "el alumno que venció" : "los " + d.vencidos + " alumnos que vencieron") + " en los últimos 60 días y no " + (d.vencidos === 1 ? "volvió" : "volvieron") + ": un paquete «vuelvo» por tiempo limitado, por WhatsApp y llamada. Meta: " + v + " que vuelvan.",
                quien: "Jefe de ATC · Marketing", ir: "campanas" });
        }
        if (d.activos > 0 && t) {
            var f = Math.ceil(d.activos * sup.referidos / 100);
            l.push({ id: "referidos", titulo: "Que cada alumno traiga un amigo", cantidad: d.activos, extra: f, potencial: r(f * t * 0.85), enJuego: null,
                accion: "Empujar «Mis referidos»: cada entrenador y cada ATC comparte su código en clase y por WhatsApp (el amigo tiene 15 % de descuento). Meta: " + f + " alumnos nuevos por referido.",
                quien: "Todo el equipo · Supervisores", ir: "referidos" });
        }
        if (d.ventasPromoResto > 0 && d.ticketRegular > d.ticketPromo) {
            var p = Math.ceil(d.ventasPromoResto * sup.ticket / 100), dif = d.ticketRegular - d.ticketPromo;
            l.push({ id: "ticket", titulo: "Subir el ticket: menos promoción, más plan regular", cantidad: d.ventasPromoResto, extra: p, potencial: r(p * dif), enJuego: null,
                accion: "En caja y por WhatsApp ofrecer primero el plan regular (o uno más largo) y dejar la promoción como último recurso. Cada venta que pasa de promoción a regular suma " + (d.moneda || "") + " " + r(dif).toLocaleString("es") + ". Meta: " + p + " ventas.",
                quien: "Cajeros · ATC", ir: "marketing" });
        }
        return l.sort(function (a, b) { return b.potencial - a.potencial; });
    }
    /* Plan de ataque: las palancas en orden hasta cubrir lo que falta (con la proyección como base). */
    function plan(faltaProy, lista) {
        var acum = 0, out = [];
        lista.forEach(function (p) { if (p.potencial <= 0) return; acum += p.potencial; out.push(Object.assign({}, p, { acumulado: acum, cubre: faltaProy ? Math.min(100, r(acum / faltaProy * 100)) : 100 })); });
        return { pasos: out, total: acum, cubre: faltaProy ? Math.min(100, r(acum / faltaProy * 100)) : 100, alcanza: acum >= faltaProy };
    }
    /* Sedes: cada una con su parte de la meta (según lo que vende), su ritmo y lo que le falta. */
    function sedes(lista, meta, dia, diasMes) {
        var base = lista.reduce(function (t, s) { return t + (s.base || 0); }, 0);
        return lista.map(function (s) {
            var m = base ? meta * (s.base || 0) / base : 0, rt = ritmo(m, s.mes || 0, dia, diasMes);
            return { nombre: s.nombre, meta: r(m), mes: r(s.mes), proyeccion: rt.proyeccion, pctProy: rt.pctProy, faltaProy: rt.faltaProy, necesarioDia: rt.necesarioDia, porDia: rt.porDia,
                inscripciones: s.ticket ? Math.ceil(rt.faltaProy / s.ticket) : null };
        }).sort(function (a, b) { return b.faltaProy - a.faltaProy; });
    }
    /* Días de la semana: promedio por día (0 domingo … 6 sábado) para ver qué día flojo atacar con una promo relámpago. */
    var DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
    function porDiaSemana(filas) {
        var s = [0, 0, 0, 0, 0, 0, 0], n = [0, 0, 0, 0, 0, 0, 0];
        (filas || []).forEach(function (f) { var g = String(f.grupo || f.fecha || "").slice(0, 10); if (!/^\d{4}-\d\d-\d\d$/.test(g)) return; var w = new Date(g + "T12:00:00Z").getUTCDay(); s[w] += Number(f.total) || 0; n[w]++; });
        var prom = s.map(function (x, i) { return n[i] ? x / n[i] : null; });
        var abiertos = prom.map(function (x, i) { return { dia: DIAS[i], i: i, prom: x == null ? null : r(x) }; }).filter(function (x) { return x.prom != null && x.prom > 0; });
        if (abiertos.length < 3) return null;
        var orden = abiertos.slice().sort(function (a, b) { return a.prom - b.prom; });
        return { dias: abiertos, flojo: orden[0], fuerte: orden[orden.length - 1] };
    }
    /* Pedido listo para el Estudio creativo (la campaña que más rinde). */
    function pedidoCreativo(p, pais) {
        var lugar = pais === "paraguay" ? "Paraguay" : "Bolivia";
        if (!p) return "";
        var base = { renovar: "Campaña de renovación anticipada para alumnos que vencen este mes en " + lugar + ": que renueven antes de que se les corte, con un beneficio por renovar a tiempo.",
            recuperar: "Campaña de reactivación «Volvé a entrenar» para ex alumnos de " + lugar + " que vencieron en los últimos 60 días: paquete de regreso por tiempo limitado.",
            referidos: "Campaña «Traé a un amigo» en " + lugar + ": cada alumno comparte su código y el amigo entra con 15 % de descuento.",
            ticket: "Campaña para vender el plan regular y los planes largos en " + lugar + " (no promoción): por qué conviene comprometerse 3 o 6 meses." }[p.id] || "";
        return base + " Meta: " + p.extra + " ventas este mes. Necesito reel, historia, post y mensaje de WhatsApp.";
    }

    var API = { SUPUESTOS: SUPUESTOS, ritmo: ritmo, palancas: palancas, plan: plan, sedes: sedes, porDiaSemana: porDiaSemana, pedidoCreativo: pedidoCreativo, DIAS: DIAS };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.META = API;
})(this);
