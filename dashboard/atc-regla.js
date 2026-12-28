/* =====================================================================================================
   Comisión de las ejecutivas comerciales (ATC) · lógica pura, sin pantalla ni Firestore. Pruebas: pruebas/atc-regla.test.js.
   Regla aprobada por el director el 24/12/2026: gana por CADA venta que cobra en SU caja, según lo que cuesta conseguirla:
     - renovación (tenía plan vigente o vencido hace 30 días o menos), cliente nuevo (sin compras en 12 meses)
       y recuperado (su último plan venció hace más de 30 días);
     - bono de sucursal si la sucursal supera SU PROPIO promedio de 12 meses (así compite contra sí misma, no contra otra).
   No cuentan: becas y cortesías, pase diario, ventas sin forma de pago en caja y ventas anuladas.
   Vale para ventas desde «desde», que es el inicio de un período de pago (26 al 25). Las anteriores siguen con la regla vieja
   (una comisión fija por cliente contactado que vuelve), así ninguna venta se paga dos veces ni cambia lo ya ganado.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var P = raiz.PROMO_LOGICA || (typeof require === "function" ? require("./promociones-logica.js") : null);
    var REGLAS = {
        bolivia: { desde: "2026-12-26", renovacion: 2, nuevo: 8, recuperado: 10, bono: 200 },
        /* Paraguay: confirmados por el director el 24/12/2026, en guaraníes. */
        paraguay: { desde: "2026-12-26", renovacion: 4000, nuevo: 16000, recuperado: 20000, bono: 400000 }
    };
    var TIPOS = { renovacion: "Renovación", nuevo: "Cliente nuevo", recuperado: "Recuperado", bono: "Bono de sucursal" };
    var MIN_MESES = 3;   // meses con ventas que necesita una sucursal para tener promedio

    function regla(pais) { return REGLAS[pais || raiz.CM_PAIS || "bolivia"] || { desde: null }; }
    function rige(fecha, r) { r = r || regla(); return !!r.desde && String(fecha || "").slice(0, 10) >= r.desde; }
    function dos(n) { return (n < 10 ? "0" : "") + n; }
    function norm(s) { return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
    function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }

    /* Período de pago (del 26 al 25) al que pertenece una fecha. */
    function periodoDe(fecha) {
        var p = String(fecha).slice(0, 10).split("-"), y = +p[0], m = +p[1];
        if (+p[2] < 26) { m--; if (m < 1) { m = 12; y--; } }
        var y2 = m === 12 ? y + 1 : y, m2 = m === 12 ? 1 : m + 1;
        return { desde: y + "-" + dos(m) + "-26", hasta: y2 + "-" + dos(m2) + "-25" };
    }
    function mesMenos(mes, n) { var t = +mes.slice(0, 4) * 12 + (+mes.slice(5, 7) - 1) - n; return Math.floor(t / 12) + "-" + dos(t % 12 + 1); }
    /* Los 12 meses completos anteriores al inicio del período: contra ellos se compara la sucursal. */
    function mesesBase(ini) { var out = []; for (var i = 12; i >= 1; i--) out.push(mesMenos(ini.slice(0, 7), i)); return out; }

    /* El cajero de la venta viene solo con su nombre, y a veces incompleto en el equipo («Maureen Crespo» / «Maureen Crespo Menini»).
       Vale el nombre igual, o que uno contenga al otro (mínimo dos palabras) y que no haya otra persona posible. */
    function palabras(s) { var v = {}; norm(s).replace(/z/g, "s").split(/[^a-zñ]+/).forEach(function (w) { if (w.length > 1) v[w] = 1; }); return Object.keys(v); }
    function buscarCajero(cajero, equipo) {
        var igual = equipo.filter(function (e) { return norm(e.nombre) === norm(cajero); });
        if (igual.length === 1) return igual[0];
        var a = palabras(cajero); if (a.length < 2) return null;
        var pos = equipo.filter(function (e) {
            var b = palabras(e.nombre); if (b.length < 2) return false;
            var chico = a.length <= b.length ? a : b, grande = chico === a ? b : a;
            return chico.every(function (w) { return grande.indexOf(w) >= 0; });
        });
        return pos.length === 1 ? pos[0] : null;
    }

    /* Cobrada: la caja le registró una forma de pago que no es crédito. No se mira el monto: el ERP manda las transferencias
       con monto 0 (y «pagado» suma solo el efectivo), así que exigir plata dejaría afuera casi todas las ventas. */
    function cobrada(v) {
        if (v.pagos && typeof v.pagos === "object") return Object.keys(v.pagos).some(function (k) { return !/credito|deuda/.test(norm(k)); });
        return true;
    }
    function diasDe(cat, paquete) { var c = cat[P.sinTildes(paquete)]; return c ? c.dias : P.duracion(paquete); }
    function cuenta(v, cat) { return !P.esBeca(v.paquete, v.precio) && diasDe(cat, v.paquete) > 1 && cobrada(v); }

    /* Tipo de cada venta desde «desde». Si la venta tiene varias personas, vale la que más paga. */
    function tiposDeVenta(historia, cat, desde) {
        var todas = P.compras(historia, cat), por = {}, out = {}, orden = { renovacion: 0, nuevo: 1, recuperado: 2 };
        todas.forEach(function (c) { (por[c.cliente] = por[c.cliente] || []).push(c); });
        todas.forEach(function (c) {
            if (c.f < desde) return;
            var t = P.tipoComprador(por[c.cliente], c); if (t === "ya_cliente") t = "renovacion";
            if (out[c.venta] == null || orden[t] > orden[out[c.venta]]) out[c.venta] = t;
        });
        return out;
    }

    /* Cada sucursal contra su promedio: { clave: { sucursal, promedio, va, pct, supero, faltan } }; «supero» es el día en que pasó el promedio
       y «faltan», cuántas ventas más necesita, según lo que vale en promedio una venta de esa sucursal. */
    function avanceSucursales(historia, per) {
        var base = {}, va = {}, nombre = {}, enBase = {}, cant = {}; mesesBase(per.desde).forEach(function (m) { enBase[m] = 1; });
        historia.slice().sort(function (a, b) { return String(a.fecha).localeCompare(String(b.fecha)); }).forEach(function (v) {
            var k = norm(v.sucursal), f = String(v.fecha).slice(0, 10), m = f.slice(0, 7), p = num(v.precio);
            if (!k || !(p > 0)) return;
            nombre[k] = String(v.sucursal).trim();
            if (enBase[m]) { base[k] = base[k] || {}; base[k][m] = (base[k][m] || 0) + p; cant[k] = (cant[k] || 0) + 1; }
            if (f >= per.desde && f <= per.hasta) (va[k] = va[k] || []).push([String(v.fecha), p]);
        });
        var out = {};
        Object.keys(nombre).forEach(function (k) {
            var ms = Object.keys(base[k] || {});
            if (ms.length < MIN_MESES) return;
            var total = ms.reduce(function (s, m) { return s + base[k][m]; }, 0), prom = total / ms.length, suma = 0, supero = null;
            (va[k] || []).forEach(function (x) { suma += x[1]; if (!supero && suma > prom) supero = x[0]; });
            out[k] = { sucursal: nombre[k], promedio: prom, va: suma, pct: Math.floor(suma / prom * 100), supero: supero,
                faltan: supero ? 0 : Math.max(1, Math.ceil((prom - suma) / (total / cant[k]))) };
        });
        return out;
    }

    /* Comisiones de un período de pago.
       d: { ventas (filas del ERP del período, con cajero y pagos), historia (todas las ventas desde 12 meses antes, incluido el período),
            paquetes, equipo, regla, periodo }. Solo suma quien tiene sucursal asignada en Equipo (así lo define el Jefe de ATC). */
    function comisionesPeriodo(d) {
        var r = d.regla, per = d.periodo, cat = P.catalogo(d.paquetes), tipos = tiposDeVenta(d.historia, cat, per.desde);
        var activas = d.equipo.filter(function (e) { return num(e.estado == null ? 1 : e.estado) > 0; }), memo = {}, filas = [], sin = {}, vendio = {};
        d.ventas.forEach(function (v) {
            var f = String(v.fecha || "").slice(0, 10);
            if (f < per.desde || f > per.hasta || !rige(f, r) || !cuenta(v, cat)) return;
            var caj = String(v.cajero || "").trim();
            if (!(caj in memo)) memo[caj] = caj ? buscarCajero(caj, activas) : null;
            var e = memo[caj], t = tipos[v.key_paquete_venta] || "renovacion";
            if (!e || !(e.sucursales || []).length) {
                var s = sin[caj || "Sin cajero"] || (sin[caj || "Sin cajero"] = { cajero: caj || "Sin cajero", ventas: 0, monto: 0 });
                s.ventas++; s.monto += r[t]; return;
            }
            vendio[e.key] = e;
            var c = (v.clientes || [])[0] || {}, ob = typeof c === "object";
            filas.push({ key_paquete_venta_usuario: String(v.key_paquete_venta), fecha_venta: String(v.fecha).replace(" ", "T"), key_cliente: String((ob ? c.key_usuario || c.key : c) || ""),
                cliente: (ob && (c.nombre || c.cliente)) || null, paquete: String(v.paquete || "").trim(), sucursal: String(v.sucursal || "").trim(), monto: num(v.precio), cajero: caj,
                key_ejecutiva: e.key, ejecutiva: e.nombre, tipo: t, regla: 2, comision: r[t] });
        });
        var avance = avanceSucursales(d.historia, per);
        if (rige(per.desde, r)) Object.keys(vendio).forEach(function (k) {
            var e = vendio[k], gana = (e.sucursales || []).map(function (s) { return avance[norm(s)]; }).filter(function (x) { return x && x.supero; })[0];
            if (gana) filas.push({ key_paquete_venta_usuario: "BONO-" + per.desde + "-" + k, fecha_venta: String(gana.supero).replace(" ", "T"), key_cliente: "", cliente: null, paquete: "Bono: la sucursal superó su promedio",
                sucursal: gana.sucursal, monto: 0, cajero: null, key_ejecutiva: k, ejecutiva: e.nombre, tipo: "bono", regla: 2, comision: r.bono });
        });
        return { filas: filas, avance: avance, sin_vincular: Object.keys(sin).map(function (k) { return sin[k]; }).sort(function (a, b) { return b.ventas - a.ventas; }) };
    }

    /* Cómo va el bono: por ciento logrado, por dónde convendría ir hoy (parejo todos los días del período) y ventas por día que faltan.
       No muestra montos de la sucursal: solo porcentajes y cantidad de ventas. */
    function ritmoBono(pct, faltan, per, hoy, gano) {
        var largo = P.entreDias(per.desde, per.hasta) + 1, van = Math.min(largo, Math.max(1, P.entreDias(per.desde, hoy) + 1)), quedan = largo - van + 1;
        var ideal = Math.round(van / largo * 100), sabe = pct != null, p = sabe ? Math.max(0, Math.floor(num(pct))) : null;
        return { pct: gano ? 100 : sabe ? Math.min(99, p) : null, ideal: ideal, quedan: quedan, faltan: gano || !(num(faltan) > 0) ? null : num(faltan),
            porDia: gano || !(num(faltan) > 0) ? null : Math.ceil(num(faltan) / quedan),
            estado: gano ? "gano" : !sabe ? "calculando" : p >= 90 ? "casi" : p >= ideal ? "bien" : "empujar" };
    }

    function esVenta(c) { return c.tipo !== "bono"; }
    /* Lo que ve cada una en su tablero: total, hoy, por tipo, últimas ventas y a cuánto cierra a este ritmo (sin contar el bono). */
    function resumen(comisiones, per, hoy) {
        var vig = (comisiones || []).filter(function (c) { var f = String(c.fecha_venta).slice(0, 10); return !c.anulada && f >= per.desde && f <= per.hasta; });
        var ventas = vig.filter(esVenta), suma = function (l) { return l.reduce(function (s, c) { return s + num(c.comision); }, 0); };
        var deHoy = ventas.filter(function (c) { return String(c.fecha_venta).slice(0, 10) === hoy; }), por = {};
        Object.keys(TIPOS).forEach(function (t) { var l = vig.filter(function (c) { return c.tipo === t; }); por[t] = { n: l.length, total: suma(l) }; });
        var largo = P.entreDias(per.desde, per.hasta) + 1, van = Math.min(largo, Math.max(1, P.entreDias(per.desde, hoy) + 1));
        return { total: suma(vig), ventas: ventas.length, hoy: suma(deHoy), ventasHoy: deHoy.length, por: por, faltan: Math.max(0, largo - van),
            ritmo: van >= 5 && van < largo && ventas.length ? Math.round(suma(ventas) / van * largo + por.bono.total) : null,
            ultimas: vig.slice().sort(function (a, b) { return String(b.fecha_venta).localeCompare(String(a.fecha_venta)); }) };
    }

    var API = { REGLAS: REGLAS, TIPOS: TIPOS, regla: regla, rige: rige, norm: norm, periodoDe: periodoDe, mesMenos: mesMenos, mesesBase: mesesBase, buscarCajero: buscarCajero, cobrada: cobrada,
        cuenta: cuenta, tiposDeVenta: tiposDeVenta, avanceSucursales: avanceSucursales, ritmoBono: ritmoBono, comisionesPeriodo: comisionesPeriodo, esVenta: esVenta, resumen: resumen };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    raiz.ATC_regla = API;
})(typeof window !== "undefined" ? window : this);
