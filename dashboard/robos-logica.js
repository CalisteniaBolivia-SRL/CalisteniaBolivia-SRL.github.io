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
    /* ---- quién estaba en turno: el sistema NO guarda quién cargó cada asistencia; lo que sí se sabe es quién tenía la caja abierta ---- */
    L.TURNO_MAX = 14 * 60;    // una caja que quedó abierta de un día para otro cuenta solo 14 horas
    L.TURNO_CERCA = 60;       // sin nadie con caja abierta: se muestra la más cercana, hasta 60 min
    function ms(f) { var t = Date.parse(String(f || "").slice(0, 19) + "Z"); return isNaN(t) ? null : t; }
    function limpio(t) { return String(t || "").replace(/\s+/g, " ").trim(); }
    /* fechaHora AAAA-MM-DDTHH:MM · cajas de listar_cajas → [{ n nombre, k caja, d apertura, a cierre, c: minutos que la separan (0 = abierta en ese momento) }] */
    L.enTurno = function (fechaHora, sucursal, cajas) {
        var t = ms(fechaHora.length === 16 ? fechaHora + ":00" : fechaHora), todas = [];
        (cajas || []).forEach(function (c) {
            var de = ms(c.apertura), n = limpio(c.cajero); if (!n || de == null || limpio(c.sucursal).toLowerCase() !== limpio(sucursal).toLowerCase()) return;
            var fin = Math.min(ms(c.cierre) == null ? Infinity : ms(c.cierre), de + L.TURNO_MAX * 60000), lejos = t < de - 59999 ? de - t : t > fin + 59999 ? t - fin : 0;
            todas.push({ n: n.slice(0, 80), k: String(c.key_caja || ""), d: String(c.apertura).slice(0, 16), a: c.cierre ? String(c.cierre).slice(0, 16) : "", c: Math.round(lejos / 60000) });
        });
        var ya = todas.filter(function (x) { return x.c === 0; }); if (!ya.length) { todas.sort(function (a, b) { return a.c - b.c; }); ya = todas.filter(function (x) { return x.c <= L.TURNO_CERCA; }).slice(0, 1); }
        var vistos = {}; return ya.filter(function (x) { if (vistos[x.n]) return false; vistos[x.n] = 1; return true; }).slice(0, 6);
    };
    /* Jefatura de Atención al Cliente: abre cajas a distancia, en muchas sucursales, para cargar becas. No está en el local, así que NO se
       cuenta: se la quita y se busca a la ATC que sí estaba. Se la reconoce de tres maneras: asignada en Administración, por su rol del ERP
       o por cómo usa las cajas (muchas sucursales y casi sin movimientos). */
    L.JEFA = { sucursales: 4, cajas: 8, movimientos: 5 };   // en unos 30 días; una caja de ATC promedia de 5 a 17 movimientos (apertura y cierre incluidos)
    function palabras(t) { return limpio(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(" ").filter(Boolean); }
    L.esJefa = function (nombre, jefas) {
        var a = palabras(nombre);
        return (jefas || []).some(function (j) { var b = palabras(j), corto = a.length < b.length ? a : b, largo = corto === a ? b : a; return corto.length >= 2 ? corto.every(function (p) { return largo.indexOf(p) >= 0; }) : a.length > 0 && a.join(" ") === b.join(" "); });
    };
    L.esRolJefa = function (t) { t = palabras(t).join(" "); return /\bjef[ea]?\b|\bjefatura\b|\bcoordinador|\bencargad/.test(t) && /\batc\b|atencion/.test(t); };
    L.jefasPorCajas = function (cajas) {
        var por = {};
        (cajas || []).forEach(function (c) { var n = limpio(c.cajero); if (!n || !c.cierre || c.movimientos == null) return; var x = por[n] = por[n] || { n: 0, mov: 0, suc: {} }; x.n++; x.mov += Number(c.movimientos) || 0; x.suc[limpio(c.sucursal).toLowerCase()] = 1; });
        return Object.keys(por).filter(function (n) { var x = por[n]; return x.n >= L.JEFA.cajas && Object.keys(x.suc).length >= L.JEFA.sucursales && x.mov / x.n < L.JEFA.movimientos; });
    };
    /* usuarios: [{ nombre, roles: [nombres de rol] }] */
    L.jefas = function (asignada, usuarios, cajas) {
        var out = [], sumar = function (n) { n = limpio(n); if (n && !L.esJefa(n, out)) out.push(n); };
        if (asignada) sumar(asignada.nombre);
        (usuarios || []).forEach(function (u) { if (u && (u.roles || []).some(L.esRolJefa)) sumar(u.nombre); });
        L.jefasPorCajas(cajas).forEach(sumar); return out;
    };
    L.sinJefas = function (alertas, jefas) {
        if (!jefas || !jefas.length) return alertas;
        return alertas.map(function (a) { return Object.assign({}, a, { registros: (a.registros || []).map(function (r) { return r.q ? Object.assign({}, r, { q: r.q.filter(function (x) { return !L.esJefa(x.n, jefas); }) }) : r; }) }); });
    };
    L.conTurno = function (a, cajas, jefas) { cajas = (cajas || []).filter(function (c) { return !L.esJefa(c.cajero, jefas); }); return Object.assign({}, a, { registros: (a.registros || []).map(function (r) { return Object.assign({}, r, { q: L.enTurno(a.dia + "T" + r.h, r.s, cajas) }); }) }); };
    /* Personas en turno en los registros A MANO de estas alertas. «sola»: era la única con caja abierta en esa sucursal. */
    L.porATC = function (alertas) {
        var por = {}, vistos = {};
        (alertas || []).forEach(function (a) { if (a.estado === "descartada") return; (a.registros || []).forEach(function (r) {
            var id = r.k || a.dia + a.key_usuario + r.h + r.s; if (r.o !== "manual" || vistos[id]) return; vistos[id] = 1; var q = (r.q || []).filter(function (x) { return x.c === 0; });
            q.forEach(function (p) { var x = por[p.n] = por[p.n] || { nombre: p.n, registros: 0, sola: 0, clientes: {}, dias: {}, sucursales: {} }; x.registros++; if (q.length === 1) x.sola++; x.clientes[a.key_usuario] = 1; x.dias[a.dia] = 1; x.sucursales[r.s] = 1; });
        }); });
        return Object.keys(por).map(function (k) { var x = por[k]; return { nombre: k, registros: x.registros, sola: x.sola, clientes: Object.keys(x.clientes).length, dias: Object.keys(x.dias).length, sucursales: Object.keys(x.sucursales).sort() }; })
            .sort(function (a, b) { return b.registros - a.registros || b.sola - a.sola || a.nombre.localeCompare(b.nombre); });
    };
    L.tieneTurno = function (a, nombre) { return (a.registros || []).some(function (r) { return r.o === "manual" && (r.q || []).some(function (x) { return x.n === nombre && x.c === 0; }); }); };
    L.turnoTxt = function (r) {
        if (!r.q) return "Falta traer quién tenía la caja abierta"; if (!r.q.length) return "Nadie con caja abierta a esa hora";
        return r.q.map(function (x) { return x.n + (x.c === 0 ? "" : " (sin caja abierta; la más cercana, a " + x.c + " min)"); }).join(" y ");
    };
    /* Planilla de evidencia: una fila por registro. */
    L.planilla = function (alertas) {
        var f = [["Día", "Hora", "Sucursal", "Cómo se registró", "En turno (caja abierta)", "Caja abierta desde", "Caja cerrada", "Código de caja", "Cliente", "Código del cliente", "Paquete", "Código de la asistencia", "Tipo de alerta", "Gravedad", "Motivo", "Estado", "Nota", "Revisó"]];
        (alertas || []).forEach(function (a) { (a.registros || []).forEach(function (r) { var q = r.q || [], j = function (k) { return q.map(function (x) { return String(x[k] || "").replace("T", " "); }).join(" / "); };
            f.push([a.dia, r.h, r.s, r.o === "manual" ? "A mano" : "Molinete", L.turnoTxt(r), j("d"), j("a"), j("k"), a.cliente, a.key_usuario, r.p, r.k, L.TIPOS[a.tipo], L.GRAVEDAD[a.gravedad], a.motivo, L.ESTADOS[a.estado || "nueva"], a.nota || "", a.revisado_por || ""]); }); });
        /* Un texto que empieza con = + - @ Excel lo toma como fórmula: se le pone un apóstrofo. */
        return "\ufeff" + f.map(function (l) { return l.map(function (c) { c = String(c == null ? "" : c); if (/^[=+\-@\t]/.test(c)) c = "'" + c; return '"' + c.replace(/"/g, '""') + '"'; }).join(";"); }).join("\r\n");
    };
    L.orden = function (a, b) { var g = { alta: 0, media: 1, baja: 2 }; return String(b.dia).localeCompare(String(a.dia)) || g[a.gravedad] - g[b.gravedad] || String(a.cliente).localeCompare(String(b.cliente)); };
    if (typeof module !== "undefined" && module.exports) module.exports = L; else raiz.RobosLogica = L;
})(typeof window !== "undefined" ? window : this);
