/* Tandas de cada ATC (pedidos del director, 29 y 30/12/2026): 40 clientes a la vez por persona, sumando todo (listas del día, lista
   de la Jefa y cola). Al terminar los 40 se abre otra tanda el mismo día: entra lo que esperaba y la Jefa puede asignar más listas. La misma cuenta para la ATC («Mi lista»),
   la Jefa (Plan de hoy, Panel) y el tablero, en Bolivia y en Paraguay. */
(function (raiz) {
    "use strict";
    var TOPE = 40;
    var FINAL = { agendado: 1, no_interesado: 1, ya_activo: 1, numero_errado: 1 };
    /* Qué entra primero cuando hay más de 40. */
    var PRIORIDAD = { hoy: 0, ayer: 1, volver: 2, semana: 3, prox: 4, jefa: 5 };
    function activa(a) { return !!a && !!a.lote && Number(a.estado == null ? 1 : a.estado) > 0 && !a.renovo; }
    function dia(s) { return String(s || "").slice(0, 10); }
    function estadoDe(a, g, hoy) {
        if (!g || String(g.fecha_on) < String(a.fecha_on)) return "pendiente";
        if (FINAL[g.resultado]) return "hecho";
        return g.proximo_seguimiento ? (dia(g.proximo_seguimiento) <= hoy ? "seguir" : "espera") : "hecho";
    }
    function bloque(a, estado, hoy) {
        if (a.vence) {
            var d = Math.round((Date.parse(dia(a.vence) + "T12:00:00Z") - Date.parse(hoy + "T12:00:00Z")) / 864e5);
            if (d === 0) return "hoy"; if (d === -1) return "ayer"; if (d < 0 && d >= -7) return "semana"; if (d > 0 && d <= 2) return "prox";
        }
        return estado === "seguir" ? "volver" : "jefa";
    }
    /* Último contacto de cada cliente (sirve con la lista ya resumida o con todos los contactos). */
    function indice(gestiones) {
        var u = {}; (gestiones || []).forEach(function (g) { var x = u[g.key_cliente]; if (!x || String(g.fecha_on) > String(x.fecha_on)) u[g.key_cliente] = g; }); return u;
    }
    function deHoy(ult, hoy, key) { return Object.keys(ult).map(function (k) { return ult[k]; }).filter(function (g) { return g.key_ejecutiva === key && dia(g.fecha_on) === hoy; }).map(function (g) { return String(g.fecha_on); }).sort(); }
    /* El día de una ATC: { hechos (contactados hoy de su lista), pendientes (los que le tocan hoy), espera (los que siguen otro día) }
       son listas de asignaciones; contactos = personas que contactó hoy; tandas = cuántas de 40 completó hoy; libre = cuántos más
       puede recibir ahora. La lista que la Jefa le asigna después de completar una tanda va primero. */
    function dia40(asignaciones, ult, hoy, key) {
        var horas = deHoy(ult, hoy, key), contactos = horas.length, corte = contactos >= TOPE ? horas[TOPE - 1] : null;
        var hechos = [], pend = [];
        (asignaciones || []).forEach(function (a) {
            if (a.key_ejecutiva !== key || !activa(a)) return;
            var g = ult[a.key_cliente || a.key], e = estadoDe(a, g, hoy);
            if (e === "pendiente" || e === "seguir") pend.push({ a: a, p: corte && !a.vence && e === "pendiente" && String(a.lote) >= corte ? -1 : PRIORIDAD[bloque(a, e, hoy)] });
            else if (dia(g.fecha_on) === hoy) hechos.push(a);
        });
        pend.sort(function (x, y) { return x.p - y.p || (x.a.orden || 0) - (y.a.orden || 0) || String(x.a.key_cliente || x.a.key).localeCompare(String(y.a.key_cliente || y.a.key)); });
        var n = TOPE - contactos % TOPE, l = pend.map(function (x) { return x.a; });
        return { hechos: hechos, pendientes: l.slice(0, n), espera: l.slice(n), contactos: contactos, tandas: Math.floor(contactos / TOPE), libre: Math.max(0, n - l.length) };
    }
    /* Cuántos clientes nuevos se le pueden dar a cada ATC en cada sucursal: 40 en total, menos lo pendiente que ya tiene y no se reemplaza,
       repartido entre sus sucursales. Si ya completó una tanda hoy, las listas del día que esperan no le ocupan lugar. sucs = [{ sucursal, atcs: [key], n (clientes disponibles) }]. Devuelve { "atc|sucursal": cuántos }. */
    function cuotas(o) {
        var out = {}, max = Math.min(TOPE, Number(o.max) || TOPE), de = {}, enPlan = {};
        (o.sucs || []).forEach(function (s) { enPlan[s.sucursal] = 1; if (s.n > 0) s.atcs.forEach(function (k) { (de[k] = de[k] || []).push(s.sucursal); }); });
        Object.keys(de).forEach(function (k) {
            var ya = 0, completo = deHoy(o.ult || {}, o.hoy, k).length >= TOPE;
            (o.asignaciones || []).forEach(function (a) {
                if (a.key_ejecutiva !== k || !activa(a)) return;
                if (!a.vence && enPlan[a.sucursal] && o.reemplazar !== false) return;   // esa lista se reemplaza
                if (completo && a.vence) return;
                var e = estadoDe(a, o.ult[a.key_cliente || a.key], o.hoy); if (e === "pendiente" || e === "seguir") ya++;
            });
            var libre = Math.max(0, Math.min(max, TOPE - ya)), m = de[k].length;
            de[k].forEach(function (s, i) { out[k + "|" + s] = Math.floor(libre / m) + (i < libre % m ? 1 : 0); });
        });
        return out;
    }
    /* Reparte los clientes de una sucursal alternando entre sus ATC, sin pasar la cuota de cada una. */
    function repartir(clientes, atcs, cuota) {
        var partes = atcs.map(function () { return []; }), j = 0;
        (clientes || []).some(function (c) {
            for (var v = 0; v < atcs.length; v++) { var i = (j + v) % atcs.length; if (partes[i].length < cuota(atcs[i])) { partes[i].push(c); j = i + 1; return false; } }
            return true;   // todas completas
        });
        return partes;
    }
    var API = { TOPE: TOPE, activa: activa, estadoDe: estadoDe, indice: indice, dia: dia40, cuotas: cuotas, repartir: repartir };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.ATC_cupo = API;
})(typeof window !== "undefined" ? window : this);
