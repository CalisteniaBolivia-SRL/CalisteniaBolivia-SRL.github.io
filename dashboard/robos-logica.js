/* Alertas de posibles robos · lógica pura (sin red ni base), para probarla sola y usarla igual en el servidor y en la pantalla.
   Primera alerta (pedido del director): un mismo cliente con asistencia en MÁS DE UNA SUCURSAL EL MISMO DÍA. Suele ser un código
   que alguien carga a mano en varias clases para que pase otra persona.
   Segunda (para revisar): el mismo cliente registrado dos veces el mismo día en la misma sucursal, con horas de diferencia. */
(function (raiz) {
    "use strict";
    var L = {};
    L.MIN_REPETIDA = 120;     // minutos entre dos registros de la misma sucursal para contarlo como «dos clases»
    L.MIN_IMPOSIBLE = 45;     // menos que esto entre dos sucursales distintas: no da el tiempo de entrenar y trasladarse
    L.ESTADOS = { nueva: "Sin revisar", revisada: "Revisada", confirmada: "Robo confirmado", descartada: "Descartada (era correcto)" };
    L.TIPOS = { sucursales: "Varias sucursales el mismo día", repetida: "Dos veces el mismo día en la misma sucursal" };
    L.GRAVEDAD = { alta: "Alta", media: "Media", baja: "Baja" };

    function minutos(f) { var m = /T(\d\d):(\d\d)/.exec(String(f || "")); return m ? +m[1] * 60 + +m[2] : null; }
    function hhmm(f) { var m = /T(\d\d:\d\d)/.exec(String(f || "")); return m ? m[1] : ""; }
    L.dia = function (f) { return String(f || "").slice(0, 10); };

    /* Registros crudos de UN día (detalle_asistencias) → alertas de ese día. */
    L.alertasDelDia = function (filas, pais) {
        var por = {}, out = [];
        (filas || []).forEach(function (f) {
            if (!f || !f.key_usuario || !f.fecha) return;
            var k = L.dia(f.fecha) + "|" + f.key_usuario; (por[k] = por[k] || []).push(f);
        });
        Object.keys(por).forEach(function (k) {
            var l = por[k].slice().sort(function (a, b) { return String(a.fecha).localeCompare(String(b.fecha)); });
            if (l.length < 2) return;
            var suc = []; l.forEach(function (x) { var s = String(x.sucursal || "?"); if (suc.indexOf(s) < 0) suc.push(s); });
            var manuales = l.filter(function (x) { return x.origen === "manual"; }).length;
            var regs = l.map(function (x) { return { h: hhmm(x.fecha), s: String(x.sucursal || "?"), o: x.origen === "molinete" ? "molinete" : "manual", p: String(x.paquete || "").slice(0, 80), k: String(x.key_asistencia || "") }; });
            var base = { pais: pais || "bolivia", dia: L.dia(l[0].fecha), mes: L.dia(l[0].fecha).slice(0, 7), key_usuario: String(l[0].key_usuario), cliente: String(l[0].cliente || "").slice(0, 120), sucursales: suc, manuales: manuales, registros: regs.slice(0, 20) };
            if (suc.length > 1) {
                /* El salto más corto entre dos registros seguidos de sucursales distintas. */
                var salto = null;
                for (var i = 1; i < l.length; i++) if (l[i].sucursal !== l[i - 1].sucursal) { var d = minutos(l[i].fecha) - minutos(l[i - 1].fecha); if (salto == null || d < salto) salto = d; }
                var g = suc.length >= 3 || (salto != null && salto < L.MIN_IMPOSIBLE) ? "alta" : manuales ? "media" : "baja";
                var motivo = suc.length >= 3 ? suc.length + " sucursales en el mismo día" : salto != null && salto < L.MIN_IMPOSIBLE ? "Solo " + salto + " min entre una sucursal y la otra"
                    : manuales === l.length ? "Todo cargado a mano, en sucursales distintas" : manuales ? "Una parte cargada a mano, en sucursales distintas" : "Pasó por molinete en dos sucursales";
                out.push(Object.assign({}, base, { tipo: "sucursales", gravedad: g, minutos: salto, motivo: motivo }));
                return;
            }
            var total = minutos(l[l.length - 1].fecha) - minutos(l[0].fecha);
            if (total >= L.MIN_REPETIDA && manuales) {
                out.push(Object.assign({}, base, { tipo: "repetida", gravedad: l.length >= 3 ? "media" : "baja", minutos: total, motivo: l.length + " registros con " + Math.floor(total / 60) + " h " + (total % 60) + " min de diferencia" + (manuales === l.length ? ", todos a mano" : "") }));
            }
        });
        return out;
    };
    L.id = function (a) { return a.dia + "_" + a.key_usuario + "_" + a.tipo; };
    /* Días entre dos fechas YYYY-MM-DD, inclusive. */
    L.dias = function (desde, hasta) {
        var out = [], d = new Date(desde + "T12:00:00Z"), h = new Date(hasta + "T12:00:00Z");
        if (isNaN(d) || isNaN(h)) return out;
        for (; d <= h && out.length < 400; d = new Date(d.getTime() + 864e5)) out.push(d.toISOString().slice(0, 10));
        return out;
    };
    /* ---- resúmenes para la pantalla ---- */
    /* Clientes que se repiten: el mismo código en varios días es lo que delata el uso por otra persona. */
    L.reincidentes = function (alertas) {
        var por = {};
        alertas.forEach(function (a) { var x = por[a.key_usuario] = por[a.key_usuario] || { key_usuario: a.key_usuario, cliente: a.cliente, dias: {}, sucursales: {}, manuales: 0, alta: 0 };
            x.dias[a.dia] = 1; (a.sucursales || []).forEach(function (s) { x.sucursales[s] = 1; }); x.manuales += a.manuales || 0; if (a.gravedad === "alta") x.alta++; if (a.cliente) x.cliente = a.cliente; });
        return Object.keys(por).map(function (k) { var x = por[k]; return { key_usuario: k, cliente: x.cliente, dias: Object.keys(x.dias).length, sucursales: Object.keys(x.sucursales).sort(), manuales: x.manuales, alta: x.alta }; })
            .sort(function (a, b) { return b.dias - a.dias || b.manuales - a.manuales; });
    };
    /* En qué sucursal se cargaron a mano los registros de las alertas (ahí está quien lo tipeó). */
    L.porSucursal = function (alertas) {
        var por = {};
        alertas.forEach(function (a) { var vistas = {}; (a.registros || []).forEach(function (r) { var x = por[r.s] = por[r.s] || { sucursal: r.s, manuales: 0, molinete: 0, alertas: 0 }; if (r.o === "manual") x.manuales++; else x.molinete++; if (!vistas[r.s]) { vistas[r.s] = 1; x.alertas++; } }); });
        return Object.keys(por).map(function (k) { return por[k]; }).sort(function (a, b) { return b.manuales - a.manuales || b.alertas - a.alertas; });
    };
    L.orden = function (a, b) { var g = { alta: 0, media: 1, baja: 2 }; return String(b.dia).localeCompare(String(a.dia)) || g[a.gravedad] - g[b.gravedad] || String(a.cliente).localeCompare(String(b.cliente)); };
    if (typeof module !== "undefined" && module.exports) module.exports = L; else raiz.RobosLogica = L;
})(typeof window !== "undefined" ? window : this);
