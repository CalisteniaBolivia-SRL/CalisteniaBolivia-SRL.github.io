/* CRM · Resumen, cuentas puras (navegador y pruebas). Cada número dice de dónde sale; si falta el dato es null («sin dato»), nunca cero. */
(function (raiz) {
    "use strict";
    var DIA = 864e5;
    function sumar(f, n) { return new Date(Date.parse(f + "T12:00:00Z") + n * DIA).toISOString().slice(0, 10); }
    function rango(id, hoy) {
        if (id === "semana") return { desde: sumar(hoy, -6), hasta: hoy };
        if (id === "anterior") { var u = sumar(hoy.slice(0, 8) + "01", -1); return { desde: u.slice(0, 8) + "01", hasta: u }; }
        return { desde: hoy.slice(0, 8) + "01", hasta: hoy };
    }
    /* Día del país de una fecha guardada en UTC. */
    function dia(f, tz) { var s = String(f || ""); if (s.length <= 10) return s; var d = new Date(s); return isNaN(d) ? "" : new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d); }
    function fono(t) { var d = String(t || "").replace(/\D/g, ""); return d.length >= 7 ? d.slice(-8) : ""; }
    function pct(a, b) { return b > 0 ? Math.round(a / b * 1000) / 10 : null; }
    /* Interesados de inscripciones y anuncios. La misma persona (mismo teléfono) cuenta una vez; quien ya era cliente no es un interesado nuevo. */
    function interesados(ins, leads, r, tz) {
        if (!ins && !leads) return null;
        var por = {}, n = 0;
        function va(id, tel, ganado, fecha) { var f = dia(fecha, tz); if (f < r.desde || f > r.hasta) return; var k = fono(tel) || "id:" + id; if (!por[k]) { por[k] = { g: false }; n++; } if (ganado) por[k].g = true; }
        (ins || []).forEach(function (i) { if (i.estado !== "rechazada") va("i" + i.key, i.telefono, i.seguimiento === "vendido", i.fecha_on); });
        (leads || []).forEach(function (l) { if (l.cruce !== "ya_cliente") va("a" + l.key, l.telefono, l.cruce === "convertido", l.fecha); });
        var g = Object.keys(por).filter(function (k) { return por[k].g; }).length;
        return { total: n, ganados: g, pct: pct(g, n) };
    }
    /* De los planes avisados por vencer que ya terminaron, cuántos siguen con plan: los que no están entre los vencidos de hoy. */
    function renovacion(avisos, vencidos, r, hoy) {
        if (!avisos || !vencidos) return null;
        var sin = {}, vistos = {}, t = 0, si = 0; vencidos.forEach(function (v) { sin[v.key_usuario] = 1; });
        avisos.forEach(function (a) { var f = String(a.fecha_fin || ""); if (f < r.desde || f > r.hasta || f >= hoy || vistos[a.key_usuario]) return; vistos[a.key_usuario] = 1; t++; if (!sin[a.key_usuario]) si++; });
        return t ? { total: t, renovaron: si, pct: pct(si, t) } : null;
    }
    var CANAL = { whatsapp: "WhatsApp", llamada: "Llamada", correo: "Correo", presencial: "En persona", otro: "Otro" };
    /* Ventas que ya están confirmadas para comisión: solo se leen, no se toca ninguna comisión. */
    function ventas(conf, r, tz) {
        if (!conf) return null;
        var a = {}, c = {}, n = 0, m = 0;
        function va(o, k, nombre, x) { var y = o[k] || (o[k] = { nombre: nombre, ventas: 0, monto: 0 }); y.ventas++; y.monto += Number(x.monto) || 0; }
        conf.forEach(function (x) {
            var f = dia(x.fecha_venta, tz); if (x.anulada || x.tipo === "bono" || f < r.desde || f > r.hasta) return;
            n++; m += Number(x.monto) || 0; va(a, x.key_ejecutiva || "—", x.ejecutiva || "Sin nombre", x); va(c, x.canal || "", CANAL[x.canal] || "Sin contacto anotado", x);
        });
        function l(o) { return Object.keys(o).map(function (k) { return o[k]; }).sort(function (x, y) { return y.ventas - x.ventas || y.monto - x.monto || x.nombre.localeCompare(y.nombre); }); }
        return { total: n, monto: m, atc: l(a), canal: l(c) };
    }
    function retencion(activos, bajas30) { return activos == null || bajas30 == null ? null : pct(activos, activos + bajas30); }
    function sinTomar(ins, hoy, tz) { if (!ins) return null; var d = sumar(hoy, -14); return ins.filter(function (i) { return i.estado !== "rechazada" && !i.tomado_por && !i.seguimiento && dia(i.fecha_on, tz) >= d; }).length; }
    function tareasHoy(l, hoy) { if (!l) return null; return l.filter(function (t) { return !t.hecha && Number(t.estado == null ? 1 : t.estado) > 0 && t.fecha_limite && String(t.fecha_limite).slice(0, 10) <= hoy; }).length; }
    var api = { sumar: sumar, rango: rango, dia: dia, pct: pct, interesados: interesados, renovacion: renovacion, ventas: ventas, retencion: retencion, sinTomar: sinTomar, tareasHoy: tareasHoy };
    if (typeof module !== "undefined" && module.exports) module.exports = api; else raiz.CRM_RES = api;
})(typeof window !== "undefined" ? window : this);
