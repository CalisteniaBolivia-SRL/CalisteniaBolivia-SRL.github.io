/* =====================================================================================================
   Capital Corp · Vista general (holding) · lógica sin pantalla (se prueba en pruebas/holding.test.js).
   Cada empresa del grupo se lleva a un mismo formato y se suma en dólares con el tipo de cambio de Dirección:
     datos = { dias: { "AAAA-MM-DD": { t, n, membresias, snacks, alquileres, otros } },
               meses: { "AAAA-MM": total }, sucursales: [{ nombre, mes, ant }] | null }
   Solo la ve el dueño (usuario del ERP en DUENOS); las reglas de Firestore hacen lo mismo.
   Para sumar una empresa nueva: agregarla a EMPRESAS con la key de su empresa en el ERP.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var DUENOS = ["8f44fa04-0d56-453d-98a9-7af3fc13862d"];   // usuario del ERP de Dirección General
    /* fuente: "calistenia_bo" (sistema de Calistenia + snacks del ERP), "erp_py" (ventas del ERP que guarda el
       servidor en snk_py), "erp" (movimientos de caja del ERP, para empresas sin módulo propio).
       color: identidad de la empresa en los gráficos (paleta validada para fondo oscuro, orden fijo). */
    var EMPRESAS = [
        { id: "calistenia_bo", nombre: "Calistenia Bolivia", corto: "Bolivia", rubro: "Gimnasios · Bolivia", moneda: "BOB", tz: "America/La_Paz", fuente: "calistenia_bo", href: "./?empresa=calistenia&pais=bolivia", pais: "bolivia", color: "#338ced" },
        { id: "calistenia_py", nombre: "Calistenia Paraguay", corto: "Paraguay", rubro: "Gimnasios · Paraguay", moneda: "PYG", tz: "America/Asuncion", fuente: "erp_py", href: "./?empresa=calistenia&pais=paraguay", pais: "paraguay", color: "#e76624" },
        { id: "sp", nombre: "S&P Desarrolladora", corto: "S&P", rubro: "Desarrolladora · ERP", moneda: "PYG", tz: "America/La_Paz", fuente: "erp", key_erp: "0e6be641-9ab9-46e0-977c-ccb132342bdc", color: "#00a888" },
        /* Pavelcorp todavía no está en el ERP: la fila aparece con el aviso hasta que se conecte su fuente. */
        /* Hybrid y Xtreme: todavía sin ERP, sus totales de Xperto llegan a Firestore (hx_mensual y hx_diario, agente de Hybrid o carga manual). */
        { id: "hybrid", nombre: "Hybrid", corto: "Hybrid", rubro: "Gimnasios · Bolivia · sin ERP", moneda: "BOB", tz: "America/La_Paz", fuente: "hx", href: "hybrid-xtreme.html?empresa=hybrid", color: "#d4a017" },
        { id: "xtreme", nombre: "Xtreme Fitness", corto: "Xtreme Fitness", rubro: "Gimnasio · Bolivia · sin ERP", moneda: "BOB", tz: "America/La_Paz", fuente: "hx", href: "hybrid-xtreme.html?empresa=xtreme", color: "#c2185b" },
        { id: "pavelcorp", nombre: "Pavelcorp", corto: "Pavelcorp", rubro: "Empresa del grupo · sin conectar", moneda: "USD", tz: "America/La_Paz", fuente: "sin_fuente", color: "#9085e9" }
    ];
    var MONEDAS = { BOB: { corto: "Bs" }, PYG: { corto: "Gs" }, USD: { corto: "USD" } };
    /* Unidades de cada moneda por 1 dólar: respaldo para los días sin dato del banco central (hold_cfg/general).
       Bolivia dejó el 6,96 fijo el 26/06/2026; estos son los valores de diciembre de 2026. */
    var CAMBIO = { BOB: 12.09, PYG: 6300, USD: 1 };
    /* Tipos de producto del ERP de Calistenia Paraguay. */
    var TIPOS_PY = { "cdb00245-a58c-4149-9c3a-abe76cc5a28a": "membresias", "1bf01e71-083c-446d-b09a-d7dc61a3d6e2": "snacks", "1d233c1e-c81d-429f-8510-4bb52eda4aa9": "alquileres" };
    var MEZCLA = ["membresias", "snacks", "alquileres", "otros"];
    var MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

    function esDueno(keyUsuario) { return DUENOS.indexOf(String(keyUsuario || "")) >= 0; }
    function hoyEn(tz, fecha) { return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(fecha || new Date()); }
    function diasDelMes(f) { var y = +f.slice(0, 4), m = +f.slice(5, 7); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
    function mesAnterior(m) { var y = +m.slice(0, 4), mm = +m.slice(5, 7) - 1; if (mm < 1) { mm = 12; y--; } return y + "-" + String(mm).padStart(2, "0"); }
    /* Los últimos n meses terminando en el de hoy, del más viejo al actual. */
    function mesesHasta(hoy, n) { var l = [hoy.slice(0, 7)]; while (l.length < n) l.unshift(mesAnterior(l[0])); return l; }
    function nombreMes(m) { return MESES[+m.slice(5, 7) - 1] + " " + m.slice(2, 4); }
    /* Mismo día del mes anterior (el 31 de marzo → 28/29 de febrero). */
    function mismoDiaMesAnterior(f) { var m = mesAnterior(f.slice(0, 7)), d = Math.min(+f.slice(8, 10), diasDelMes(m + "-01")); return m + "-" + String(d).padStart(2, "0"); }
    /* Fechas para leer: hoy, inicio del mes, y el mismo tramo del mes anterior. */
    function periodos(hoy) {
        var ma = mesAnterior(hoy.slice(0, 7));
        return { hoy: hoy, ini: hoy.slice(0, 8) + "01", antIni: ma + "-01", antHasta: mismoDiaMesAnterior(hoy), antFin: ma + "-" + String(diasDelMes(ma + "-01")).padStart(2, "0") };
    }
    function dia(dias, f) { return dias[f] || (dias[f] = { t: 0, n: 0, membresias: 0, snacks: 0, alquileres: 0, otros: 0 }); }

    /* Calendario: no todos los días venden igual (un domingo no es un lunes) y cada mes trae distinta cantidad de
       cada día. Peso de cada día de la semana = promedio de lo vendido ese día en los días cerrados (mes pasado y
       lo que va de este). Con eso se corrige la proyección: factor = cuánto «pesa» lo que falta de este mes contra
       lo que faltaba el mes pasado a esta misma altura. Hace falta historia (14 días con ventas); si no, no ajusta. */
    function diaSemana(f) { return new Date(f + "T12:00:00Z").getUTCDay(); }
    function calendario(porDia, hoy, p) {
        var suma = [0, 0, 0, 0, 0, 0, 0], cant = [0, 0, 0, 0, 0, 0, 0], con = 0, d, v, x;
        for (d = p.antIni; d < hoy; d = sumarDia(d)) { x = (porDia || {})[d]; v = typeof x === "object" && x ? Number(x.t) || 0 : Number(x) || 0; suma[diaSemana(d)] += v; cant[diaSemana(d)]++; if (v > 0) con++; }
        if (con < 14) return null;
        var w = suma.map(function (t, i) { return cant[i] ? t / cant[i] : 0; }), prom = w.reduce(function (a, b) { return a + b; }, 0) / 7;
        if (!(prom > 0)) return null;
        w = w.map(function (t) { return Math.max(t / prom, 0.05); });
        var peso = function (desde, hasta) { var t = 0; for (var f = desde; f <= hasta; f = sumarDia(f)) t += w[diaSemana(f)]; return t; };
        var fin = hoy.slice(0, 8) + String(diasDelMes(hoy)).padStart(2, "0");
        var totE = peso(p.ini, fin), transE = peso(p.ini, hoy), totA = peso(p.antIni, p.antFin), transA = peso(p.antIni, p.antHasta);
        var factor = (totE / transE) / (totA / transA);
        return { factor: Math.min(1.25, Math.max(0.8, factor)), total: totE, cerrados: hoy > p.ini ? peso(p.ini, sumarDia(hoy, -1)) : 0, pesos: w };
    }
    function sumarDia(f, n) { var d = new Date(f + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + (n == null ? 1 : n)); return d.toISOString().slice(0, 10); }
    /* Ingreso recurrente del mes (MRR aproximado): membresías cobradas en los últimos 30 días cerrados, en dólares
       con el cambio de cada día. Aproximado: un plan de varios meses cuenta entero el mes en que se cobra. */
    function recurrenteUsd(f, cambio) {
        var dias = (f.d && f.d.dias) || {}, hoy = f.hoy || hoyEn(f.empresa.tz), t = 0, d = sumarDia(hoy, -30);
        for (; d < hoy; d = sumarDia(d)) if (dias[d]) t += aUsd(Number(dias[d].membresias) || 0, f.empresa.moneda, cambio, d);
        return t;
    }
    /* Alerta de precios: la moneda perdió más de `umbral` % contra el dólar en 30 días (o contra el promedio del primer mes mostrado). */
    function alertaPrecios(mv, umbral) {
        umbral = umbral || 10; if (!mv) return null;
        if (mv.var30 != null && mv.var30 > umbral) return { pct: mv.var30, contra: "en 30 días" };
        if (mv.varPeriodo != null && mv.varPeriodo > umbral) return { pct: mv.varPeriodo, contra: "contra el promedio de " + mv.desde };
        return null;
    }

    /* porDia: { "AAAA-MM-DD": monto } o { fecha: { t } }. Devuelve los números de la fila. */
    function resumen(porDia, hoy) {
        var p = periodos(hoy), r = { hoy: 0, mes: 0, ant: 0, antMes: 0, n: 0, dias: +hoy.slice(8, 10), diasMes: diasDelMes(hoy) };
        Object.keys(porDia || {}).forEach(function (d) {
            var x = porDia[d], v = typeof x === "object" && x ? Number(x.t) || 0 : Number(x) || 0;
            if (d === hoy) r.hoy += v;
            if (d >= p.ini && d <= hoy) { r.mes += v; if (typeof x === "object" && x) r.n += Number(x.n) || 0; }
            if (d >= p.antIni && d <= p.antHasta) r.ant += v;
            if (d >= p.antIni && d <= p.antFin) r.antMes += v;
        });
        r.variacion = r.ant > 0 ? Math.round((r.mes - r.ant) / r.ant * 100) : null;
        r.ticket = r.n > 0 ? r.mes / r.n : null;
        /* Proyección: si hay mes pasado, se usa su forma (lo vendido hasta hoy × cuánto creció el mes pasado
           desde este mismo día hasta el final). Así las renovaciones de los primeros días no la inflan.
           Sin mes pasado: el ritmo de los días cerrados (sin hoy, que va por la mitad). */
        var cerrados = r.dias - 1, cal = calendario(porDia, hoy, p);
        r.ajusteCal = cal ? Math.round((cal.factor - 1) * 100) : null;
        if (r.ant > 0 && r.antMes > 0) { r.proyeccion = Math.round(r.mes * r.antMes / r.ant * (cal ? cal.factor : 1)); r.metodoProy = "mes_pasado"; }
        else if (cerrados > 0) { r.proyeccion = Math.round(cal && cal.cerrados > 0 ? (r.mes - r.hoy) / cal.cerrados * cal.total : (r.mes - r.hoy) / cerrados * r.diasMes); r.metodoProy = "ritmo"; }
        else { r.proyeccion = null; r.metodoProy = null; }
        if (r.proyeccion != null && r.proyeccion < r.mes) r.proyeccion = r.mes;
        return r;
    }
    /* Mezcla del mes en curso: membresías / snacks / alquileres / otros, con su porcentaje. */
    function mezcla(dias, hoy) {
        var ini = hoy.slice(0, 8) + "01", m = { membresias: 0, snacks: 0, alquileres: 0, otros: 0, total: 0 };
        Object.keys(dias || {}).forEach(function (d) { if (d < ini || d > hoy) return; MEZCLA.forEach(function (k) { m[k] += Number(dias[d][k]) || 0; }); });
        MEZCLA.forEach(function (k) { m.total += m[k]; });
        m.pct = {}; MEZCLA.forEach(function (k) { m.pct[k] = m.total > 0 ? Math.round(m[k] / m.total * 100) : 0; });
        return m;
    }

    /* Productos de una venta como los guarda el servidor: "key_modelo,cantidad,precio[,marca];…" */
    function lineas(it) { return String(it || "").split(";").filter(Boolean).map(function (x) { var p = x.split(","); return [p[0], Number(p[1]) || 0, Number(p[2]) || 0, Number(p[3]) || 0]; }); }

    /* Calistenia Paraguay: snk_py/AAAA-MM (el servidor guarda TODAS las ventas del ERP) → { ventas: { k: { f, it, a? } } }.
       modelos: key_modelo → key_tipo_producto (ERP), para separar membresías, snacks y alquileres. */
    function datosPy(docs, modelos, hoy, nombres) {
        var dias = {}, meses = {}, p = hoy ? periodos(hoy) : null, suc = {};
        (docs || []).forEach(function (d) {
            var vs = (d && d.ventas) || {};
            Object.keys(vs).forEach(function (k) {
                var v = vs[k]; if (!v || !v.f || v.a || v.anul) return;
                var f = String(v.f).slice(0, 10), x = dia(dias, f), t = 0;
                if (v.it != null) lineas(v.it).forEach(function (l) { var mo = l[1] * l[2], c = TIPOS_PY[(modelos || {})[l[0]]] || "otros"; x[c] += mo; t += mo; });
                else { t = Number(v.t) || 0; x.otros += t; }
                x.t += t; x.n++; meses[f.slice(0, 7)] = (meses[f.slice(0, 7)] || 0) + t;
                /* Por sucursal: mismo corte que Bolivia (del 1 a hoy contra el mismo tramo del mes pasado). */
                if (p) {
                    var ks = String(v.s || ""), z = suc[ks] || (suc[ks] = { nombre: (nombres || {})[ks] || (ks ? "Sucursal sin nombre" : "Sin sucursal"), mes: 0, ant: 0, n: 0 });
                    if (f >= p.ini && f <= hoy) { z.mes += t; z.n++; } else if (f >= p.antIni && f <= p.antHasta) z.ant += t;
                }
            });
        });
        var lista = Object.keys(suc).map(function (k) { return suc[k]; }).filter(function (z) { return z.mes || z.ant; });
        lista.forEach(function (z) { z.variacion = z.ant > 0 ? Math.round((z.mes - z.ant) / z.ant * 100) : null; });
        lista.sort(function (a, b) { return b.mes - a.mes; });
        return { dias: dias, meses: meses, sucursales: p ? lista : null };
    }
    function filasDe(rep) { var f = rep && (rep.filas || rep.grupos || rep.datos) || []; return Array.isArray(f) ? f : []; }
    /* Calistenia Bolivia: paquetes del sistema de Calistenia (reporte_ventas por día, por mes y por sucursal) más snacks y
       alquileres del ERP (snk_bo por venta; bo_snack_mes con el total de cada mes). */
    function datosBo(o) {
        var dias = {}, meses = {};
        filasDe(o.porDia).forEach(function (f) { var d = String(f.grupo || f.dia || f.fecha || "").slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return; var x = dia(dias, d), v = Number(f.total) || 0; x.t += v; x.membresias += v; x.n += Number(f.ventas) || 0; });
        (o.snk || []).forEach(function (doc) {
            var vs = (doc && doc.ventas) || {};
            Object.keys(vs).forEach(function (k) {
                var v = vs[k]; if (!v || !v.f || v.a) return;
                var f = String(v.f).slice(0, 10), x = dia(dias, f), cuenta = false;
                lineas(v.it).forEach(function (l) { if (l[3] === 2) return; var mo = l[1] * l[2]; x[l[3] === 1 ? "alquileres" : "snacks"] += mo; x.t += mo; meses[f.slice(0, 7)] = (meses[f.slice(0, 7)] || 0) + mo; cuenta = true; });
                if (cuenta) x.n++;
            });
        });
        filasDe(o.porMes).forEach(function (f) { var m = String(f.grupo || "").slice(0, 7); if (/^\d{4}-\d{2}$/.test(m)) meses[m] = (meses[m] || 0) + (Number(f.total) || 0); });
        var conSnk = {}; (o.snk || []).forEach(function (doc) { Object.keys((doc && doc.ventas) || {}).forEach(function (k) { var f = doc.ventas[k] && doc.ventas[k].f; if (f) conSnk[String(f).slice(0, 7)] = 1; }); });
        Object.keys(o.snackMeses || {}).forEach(function (m) { if (conSnk[m]) return; var s = o.snackMeses[m] || {}; meses[m] = (meses[m] || 0) + (Number(s.snacks) || 0) + (Number(s.alquileres) || 0); });
        var suc = null;
        if (o.sucMes) {
            var ant = {}; filasDe(o.sucAnt).forEach(function (f) { ant[String(f.grupo || "").trim()] = Number(f.total) || 0; });
            suc = filasDe(o.sucMes).map(function (f) { var n = String(f.grupo || "").trim(); return { nombre: n, mes: Number(f.total) || 0, ant: ant[n] || 0, n: Number(f.ventas) || 0 }; })
                .filter(function (s) { return s.nombre && (s.mes || s.ant); });
            suc.forEach(function (s) { s.variacion = s.ant > 0 ? Math.round((s.mes - s.ant) / s.ant * 100) : null; });
            suc.sort(function (a, b) { return b.mes - a.mes; });
        }
        return { dias: dias, meses: meses, sucursales: suc };
    }
    /* Empresas solo con ERP: cobros de caja (ventas y cuotas cobradas), sin las ventas anuladas. */
    function datosErp(movs) {
        var dias = {}, meses = {}, anul = {}, vistas = {};
        (movs || []).forEach(function (mv) { if (String(mv.tipo || "").indexOf("anulacion") === 0 && mv.key_compra_venta) anul[mv.key_compra_venta] = 1; });
        (movs || []).forEach(function (mv) {
            var t = String(mv.tipo || ""); if (t !== "venta" && t !== "amortizacion") return; if (mv.key_compra_venta && anul[mv.key_compra_venta]) return;
            var d = String(mv.fecha_on || mv.fecha || "").slice(0, 10); if (!d) return;
            var x = dia(dias, d), v = Math.abs(Number(mv.monto) || 0);
            x.t += v; x.otros += v; meses[d.slice(0, 7)] = (meses[d.slice(0, 7)] || 0) + v;
            var kv = mv.key_compra_venta; if (t === "venta" && (!kv || !vistas[kv])) { if (kv) vistas[kv] = 1; x.n++; }
        });
        return { dias: dias, meses: meses, sucursales: null };
    }
    /* Hybrid y Xtreme (totales de Xperto): meses = [{mes, ingresos}], dias = [{fecha, ingresos, ventas}] de esa empresa. */
    function datosHx(mesesDocs, diasDocs) {
        var dias = {}, meses = {};
        (mesesDocs || []).forEach(function (m) { meses[m.mes] = Math.round(((meses[m.mes] || 0) + (Number(m.ingresos) || 0)) * 100) / 100; });
        (diasDocs || []).forEach(function (d) { var x = dia(dias, d.fecha); x.t += Number(d.ingresos) || 0; x.otros += Number(d.ingresos) || 0; x.n += Number(d.ventas) || 0; });
        return { dias: dias, meses: meses, sucursales: null };
    }
    /* Compatibilidad: solo el total por día. */
    function soloTotales(dias) { var m = {}; Object.keys(dias || {}).forEach(function (d) { m[d] = dias[d].t; }); return m; }

    /* ---------- Tipo de cambio por fecha ----------
       cambio = { BOB, PYG (los que carga Dirección, de respaldo), modo: "ref" | "oficial", tc: { "AAAA-MM-DD": { bo, br, py } } }
       bo = tipo de cambio oficial del Banco Central de Bolivia (6,96 fijo hasta el 26/06/2026; desde el 27/06/2026, el
       que publica cada día) · br = valor referencial de venta del BCB (1/12/2025 al 26/06/2026) · py = referencial del BCP.
       Bolivia usa br cuando existe (lo que costaba de verdad el dólar) y si no, bo.
       Cada venta se pasa a dólares con el cambio de SU día; un día sin dato (fin de semana, feriado) usa el último
       publicado antes. Sin ningún dato del banco central, vale el que cargó Dirección. */
    function campoTc(moneda, cambio) { return moneda === "PYG" ? "py" : moneda === "BOB" ? ((cambio && cambio.modo) === "oficial" ? "bo" : "br") : null; }
    function ordenTc(cambio) {
        if (!cambio || !cambio.tc) return [];
        if (cambio._orden && cambio._de === cambio.tc) return cambio._orden;
        cambio._de = cambio.tc; return (cambio._orden = Object.keys(cambio.tc).sort());
    }
    function valorTc(x, moneda, campo) { var v = x && Number(x[campo]); if (!(v > 0) && moneda === "BOB" && x) v = Number(x.br) > 0 ? Number(x.br) : Number(x.bo); return v > 0 ? v : null; }
    function manual(moneda, cambio) { return Number((cambio || CAMBIO)[moneda]) || CAMBIO[moneda] || 1; }
    /* Cambio de un día (AAAA-MM-DD): { v, fecha (de qué día es el dato), origen: "banco" | "manual" }. */
    function tasaDia(moneda, fecha, cambio) {
        var campo = campoTc(moneda, cambio);
        if (!campo || moneda === "USD") return { v: 1, fecha: fecha, origen: "banco" };
        var l = ordenTc(cambio), a = 0, b = l.length - 1, i = -1;
        while (a <= b) { var m = (a + b) >> 1; if (l[m] <= fecha) { i = m; a = m + 1; } else b = m - 1; }
        for (; i >= 0; i--) { var v = valorTc(cambio.tc[l[i]], moneda, campo); if (v) return { v: v, fecha: l[i], origen: "banco" }; }
        return { v: manual(moneda, cambio), fecha: null, origen: "manual" };
    }
    /* Cambio de un mes (AAAA-MM): promedio de sus días publicados (hasta «hasta», si se pasa) y el de cierre (el último). */
    function tasaMes(moneda, mes, cambio, hasta) {
        var campo = campoTc(moneda, cambio);
        if (!campo || moneda === "USD") return { prom: 1, cierre: 1, n: 0, origen: "banco" };
        var s = 0, n = 0, ult = null;
        ordenTc(cambio).forEach(function (f) { if (f.slice(0, 7) !== mes || (hasta && f > hasta)) return; var v = valorTc(cambio.tc[f], moneda, campo); if (v) { s += v; n++; ult = v; } });
        if (n) return { prom: s / n, cierre: ult, n: n, origen: "banco" };
        var t = tasaDia(moneda, hasta && hasta.slice(0, 7) === mes ? hasta : mes + "-" + String(diasDelMes(mes + "-01")).padStart(2, "0"), cambio);
        return { prom: t.v, cierre: t.v, n: 0, origen: t.origen };
    }
    /* fecha: AAAA-MM-DD (cambio de ese día), AAAA-MM (promedio del mes) o nada (el que cargó Dirección). */
    function aUsd(monto, moneda, cambio, fecha) {
        if (monto == null) return null;
        var c = !fecha ? manual(moneda, cambio) : fecha.length === 7 ? tasaMes(moneda, fecha, cambio).prom : tasaDia(moneda, fecha, cambio).v;
        return monto / c;
    }
    /* Los números de una empresa en dólares, cada día con su cambio. */
    function resumenUsd(f, cambio) {
        var m = {}, mo = f.empresa.moneda, dias = (f.d && f.d.dias) || {};
        Object.keys(dias).forEach(function (d) { m[d] = { t: aUsd(dias[d].t, mo, cambio, d), n: dias[d].n }; });
        return resumen(m, f.hoy || hoyEn(f.empresa.tz));
    }
    /* Efecto del tipo de cambio en el mes a la fecha contra el mismo tramo del mes pasado.
       local: cuánto creció el negocio en su moneda · usd: cuánto creció en dólares · efecto: la diferencia (puntos).
       monto: dólares ganados (+) o perdidos (−) solo porque la moneda se movió = lo vendido este mes en dólares
       menos lo que valdría al cambio del mes pasado. */
    function efectoCambio(r, ru) {
        if (!r || !ru || !(r.ant > 0) || !(ru.ant > 0)) return null;
        var local = (r.mes - r.ant) / r.ant * 100, usd = (ru.mes - ru.ant) / ru.ant * 100, alAnterior = r.mes * ru.ant / r.ant;
        return { local: Math.round(local * 10) / 10, usd: Math.round(usd * 10) / 10, efecto: Math.round((usd - local) * 10) / 10, monto: ru.mes - alAnterior,
            tcMes: ru.mes > 0 ? r.mes / ru.mes : null, tcAnt: r.ant / ru.ant };
    }
    /* filas: [{ empresa, r (resumen) | null, d, hoy }] → total del grupo en USD (solo empresas con datos). */
    /* Si una empresa no respondió en esta actualización, se queda lo último que se leyó de ella (nunca de otro mes), diciendo la hora. */
    function conservar(antes, ahora) {
        if (ahora.d || !antes || !antes.d || String(antes.hoy).slice(0, 7) !== String(ahora.hoy).slice(0, 7)) return ahora;
        var h = antes.cuando ? String(antes.cuando.getHours()).padStart(2, "0") + ":" + String(antes.cuando.getMinutes()).padStart(2, "0") : "antes";
        return Object.assign({}, antes, { aviso: "No respondió en la última actualización: se muestra lo leído a las " + h + "." });
    }
    function consolidar(filas, cambio) {
        var t = { hoy: 0, mes: 0, ant: 0, proyeccion: 0, n: 0, empresas: 0, efecto: 0, sinCambio: 0, mrr: 0 };
        filas.forEach(function (f) {
            if (!f.r) return; t.empresas++;
            var ru = f.ru = resumenUsd(f, cambio);
            f.mrr = recurrenteUsd(f, cambio); t.mrr += f.mrr; t.hoy += ru.hoy; t.mes += ru.mes; t.ant += ru.ant; t.n += f.r.n || 0;
            t.proyeccion += ru.proyeccion != null ? ru.proyeccion : ru.mes;
            f.fx = efectoCambio(f.r, ru);
            if (f.fx) { t.efecto += f.fx.monto; t.sinCambio += ru.mes - f.fx.monto; } else t.sinCambio += ru.mes;
        });
        filas.forEach(function (f) { if (f.r) f.peso = t.mes > 0 ? Math.round(f.ru.mes / t.mes * 100) : 0; });
        t.variacion = t.ant > 0 ? Math.round((t.mes - t.ant) / t.ant * 100) : null;
        /* Lo que habría crecido el grupo si las monedas no se hubieran movido. */
        t.variacionSinCambio = t.ant > 0 ? Math.round((t.sinCambio - t.ant) / t.ant * 100) : null;
        t.ticket = t.n > 0 ? t.mes / t.n : null;
        return t;
    }
    /* Ingresos por día del mes en curso, en USD, una serie por empresa (para las barras apiladas). */
    function serieDias(filas, cambio, hoy) {
        var n = +hoy.slice(8, 10), mes = hoy.slice(0, 8), l = [];
        for (var i = 1; i <= n; i++) {
            var f = mes + String(i).padStart(2, "0"), x = { fecha: f, partes: [], total: 0 };
            filas.forEach(function (fi) { var d = fi.d && fi.d.dias[f], v = d ? aUsd(d.t, fi.empresa.moneda, cambio, f) : 0; x.partes.push({ empresa: fi.empresa, v: v }); x.total += v; });
            l.push(x);
        }
        return l;
    }
    /* Acumulado del mes día a día, este mes contra el mes pasado (USD, todo el grupo). */
    function acumulados(filas, cambio, hoy) {
        var ma = mesAnterior(hoy.slice(0, 7)), nAnt = diasDelMes(ma + "-01"), n = +hoy.slice(8, 10), este = [], ant = [], a = 0, b = 0;
        var suma = function (f) { return filas.reduce(function (s, fi) { var d = fi.d && fi.d.dias[f]; return s + (d ? aUsd(d.t, fi.empresa.moneda, cambio, f) : 0); }, 0); };
        for (var i = 1; i <= Math.max(n, nAnt); i++) {
            var dd = String(i).padStart(2, "0");
            if (i <= n) { a += suma(hoy.slice(0, 8) + dd); este.push({ dia: i, v: a }); }
            if (i <= nAnt) { b += suma(ma + "-" + dd); ant.push({ dia: i, v: b }); }
        }
        return { este: este, ant: ant, diasMes: diasDelMes(hoy) };
    }
    /* Un mes de una empresa en dólares: si están sus días, cada día con su cambio; si solo está el total del mes
       (meses viejos de Bolivia), con el promedio del mes. */
    function mesUsd(fi, mes, cambio) {
        var dias = (fi.d && fi.d.dias) || {}, s = 0, hay = false, local = 0;
        Object.keys(dias).forEach(function (d) { if (d.slice(0, 7) !== mes) return; hay = true; local += dias[d].t; s += aUsd(dias[d].t, fi.empresa.moneda, cambio, d); });
        var total = fi.d && fi.d.meses[mes];
        if (hay && (!total || local >= total * 0.98)) return s;
        return total ? aUsd(total, fi.empresa.moneda, cambio, mes) : 0;
    }
    /* Últimos n meses en USD por empresa. */
    function serieMeses(filas, cambio, hoy, n) {
        return mesesHasta(hoy, n).map(function (m) {
            var x = { mes: m, nombre: nombreMes(m), partes: [], total: 0, enCurso: m === hoy.slice(0, 7) };
            filas.forEach(function (fi) { var v = mesUsd(fi, m, cambio); x.partes.push({ empresa: fi.empresa, v: v }); x.total += v; });
            return x;
        });
    }
    /* Cómo se movió cada moneda: hoy, hace 30 días y al cierre de cada uno de los últimos n meses.
       variacion > 0 = hoy hacen falta MÁS unidades por dólar (la moneda perdió valor). */
    function movimiento(moneda, cambio, hoy, n) {
        var h = tasaDia(moneda, hoy, cambio), d30 = new Date(Date.UTC(+hoy.slice(0, 4), +hoy.slice(5, 7) - 1, +hoy.slice(8, 10)) - 30 * 86400000).toISOString().slice(0, 10), a = tasaDia(moneda, d30, cambio);
        var meses = mesesHasta(hoy, n).map(function (m) { var t = tasaMes(moneda, m, cambio, m === hoy.slice(0, 7) ? hoy : null); return { mes: m, nombre: nombreMes(m), prom: t.prom, cierre: t.cierre, dias: t.n, enCurso: m === hoy.slice(0, 7) }; });
        var con = meses.filter(function (x) { return x.dias; }), primero = con[0];
        return { hoy: h, hace30: a, var30: h.origen === "banco" && a.origen === "banco" && a.v > 0 ? Math.round((h.v - a.v) / a.v * 1000) / 10 : null,
            varPeriodo: primero && h.origen === "banco" ? Math.round((h.v - primero.prom) / primero.prom * 1000) / 10 : null, desde: primero ? primero.nombre : null, meses: meses };
    }
    /* Bolivia: cuánto más caro es el dólar referencial que el oficial (en %). */
    function brecha(cambio, hoy) {
        var l = ordenTc(cambio), i;
        for (i = l.length - 1; i >= 0; i--) { if (l[i] > hoy) continue; var x = cambio.tc[l[i]], o = Number(x.bo), r = Number(x.br); if (o > 0 && r > 0) return { oficial: o, ref: r, fecha: l[i], pct: Math.round((r - o) / o * 1000) / 10 }; }
        return null;
    }
    /* Junta los documentos hold_tc/AAAA-MM ({ dias: { "DD": { bo, br, py } } }) en un solo mapa por fecha. */
    function unirTc(docs) {
        var tc = {};
        (docs || []).forEach(function (d) { if (!d || !d.mes || !d.dias) return; Object.keys(d.dias).forEach(function (dd) { if (/^\d{2}$/.test(dd) && d.dias[dd]) tc[d.mes + "-" + dd] = d.dias[dd]; }); });
        return tc;
    }
    /* Escala "linda" para el eje: máximo redondeado y 4 marcas. */
    function escala(max) {
        if (!(max > 0)) return { max: 1, marcas: [0] };
        var p = Math.pow(10, Math.floor(Math.log10(max)) - 1), paso = [1, 2, 2.5, 5, 10].map(function (k) { return k * p; }).find(function (s) { return max / s <= 4; }) || 10 * p;
        var tope = Math.ceil(max / paso) * paso, marcas = []; for (var v = 0; v <= tope + 1e-9; v += paso) marcas.push(v);
        return { max: tope, marcas: marcas };
    }
    function plata(n, moneda) {
        if (n == null || isNaN(n)) return "—";
        var M = MONEDAS[moneda] || MONEDAS.USD, v = Math.round(n);
        return M.corto + " " + (v < 0 ? "−" : "") + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    }
    /* Corto para ejes: 12,5 mil · 1,2 M */
    function corto(n) { if (!n) return "0"; if (n >= 1e6) return (Math.round(n / 1e5) / 10).toString().replace(".", ",") + " M"; if (n >= 1e3) return (Math.round(n / 100) / 10).toString().replace(".", ",") + " mil"; return String(Math.round(n)); }

    /* Retención: de los que tenían plan (los activos de hoy más los que vencieron en el tramo y no renovaron), cuántos siguen. */
    function retencion(activos, bajas) {
        activos = Number(activos); bajas = Number(bajas);
        if (!(activos >= 0) || !(bajas >= 0) || activos + bajas <= 0) return null;
        return { activos: activos, bajas: bajas, pct: Math.round(activos / (activos + bajas) * 1000) / 10 };
    }
    /* Paraguay: activos y bajas desde las ventas del ERP (py_ventas). Cuenta el último plan de cada cliente:
       activo si vence hoy o después; baja si venció en los últimos «dias» días y no compró otro. */
    function clientesPy(docs, hoy, dias) {
        var fin = {}, desde = new Date(Date.parse(hoy + "T12:00:00Z") - (dias || 30) * 864e5).toISOString().slice(0, 10);
        (docs || []).forEach(function (d) {
            var vs = (d && d.ventas) || {};
            Object.keys(vs).forEach(function (k) {
                var v = vs[k]; if (!v || !v.f || v.a || v.anul || !v.cl || !(v.dm > 0)) return;
                var f = new Date(Date.parse(String(v.f).slice(0, 10) + "T12:00:00Z") + v.dm * 864e5).toISOString().slice(0, 10);
                if (!fin[v.cl] || fin[v.cl] < f) fin[v.cl] = f;
            });
        });
        var act = 0, baj = 0;
        Object.keys(fin).forEach(function (c) { if (fin[c] >= hoy) act++; else if (fin[c] >= desde) baj++; });
        return { activos: act, bajas: baj };
    }

    /* Escala del Score de salud de una sede (0–100): estado, parte del bono del supervisor y qué se hace. */
    var ESCALA_SCORE = [
        { desde: 85, estado: "Óptimo", bono: 100, accion: "Sede modelo para franquiciar." },
        { desde: 70, estado: "Estable", bono: 50, accion: "Plan de ajuste en el pilar más bajo." },
        { desde: 55, estado: "Alerta", bono: 0, accion: "Auditoría presencial semanal." },
        { desde: 0, estado: "Crítico", bono: 0, accion: "Intervención directa de Dirección General." }
    ];
    function estadoScore(n) {
        n = Number(n);
        if (!isFinite(n)) return null;
        n = Math.max(0, Math.min(100, Math.round(n)));
        for (var i = 0; i < ESCALA_SCORE.length; i++) if (n >= ESCALA_SCORE[i].desde) return { score: n, estado: ESCALA_SCORE[i].estado, bono: ESCALA_SCORE[i].bono, accion: ESCALA_SCORE[i].accion };
        return null;
    }

    /* Franja del portal: las filas por día ya guardadas en el navegador más las recién pedidas (desde «desde» hasta hoy).
       Lo pedido reemplaza lo guardado de esos días; lo anterior a «antIni» se descarta. Devuelve { filas } ordenado. */
    function juntarDias(guardadas, nuevas, desde, antIni) {
        var porDia = {};
        var fecha = function (f) { return String((f && (f.grupo || f.dia || f.fecha)) || "").slice(0, 10); };
        (guardadas || []).forEach(function (f) { var d = fecha(f); if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d >= antIni && d < desde) porDia[d] = f; });
        filasDe(nuevas).forEach(function (f) { var d = fecha(f); if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d >= antIni) porDia[d] = f; });
        return { filas: Object.keys(porDia).sort().map(function (d) { return porDia[d]; }) };
    }
    var API = { juntarDias: juntarDias, calendario: calendario, recurrenteUsd: recurrenteUsd, alertaPrecios: alertaPrecios, ESCALA_SCORE: ESCALA_SCORE, estadoScore: estadoScore, retencion: retencion, clientesPy: clientesPy, DUENOS: DUENOS, EMPRESAS: EMPRESAS, MONEDAS: MONEDAS, CAMBIO: CAMBIO, TIPOS_PY: TIPOS_PY, MEZCLA: MEZCLA, esDueno: esDueno, hoyEn: hoyEn, periodos: periodos,
        mismoDiaMesAnterior: mismoDiaMesAnterior, mesAnterior: mesAnterior, mesesHasta: mesesHasta, nombreMes: nombreMes, resumen: resumen, mezcla: mezcla, lineas: lineas,
        datosPy: datosPy, datosBo: datosBo, datosErp: datosErp, datosHx: datosHx, soloTotales: soloTotales, aUsd: aUsd, tasaDia: tasaDia, tasaMes: tasaMes, resumenUsd: resumenUsd, efectoCambio: efectoCambio, mesUsd: mesUsd, movimiento: movimiento, brecha: brecha, unirTc: unirTc, consolidar: consolidar, conservar: conservar, serieDias: serieDias, acumulados: acumulados,
        serieMeses: serieMeses, escala: escala, plata: plata, corto: corto };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.HOLD = API;
})(this);
