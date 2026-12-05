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
        { id: "pavelcorp", nombre: "Pavelcorp", corto: "Pavelcorp", rubro: "Empresa del grupo · sin conectar", moneda: "USD", tz: "America/La_Paz", fuente: "sin_fuente", color: "#9085e9" }
    ];
    var MONEDAS = { BOB: { corto: "Bs" }, PYG: { corto: "Gs" }, USD: { corto: "USD" } };
    /* Unidades de cada moneda por 1 dólar. Dirección los cambia en la página (hold_cfg/general). */
    var CAMBIO = { BOB: 6.96, PYG: 7800, USD: 1 };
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
        var cerrados = r.dias - 1;
        if (r.ant > 0 && r.antMes > 0) { r.proyeccion = Math.round(r.mes * r.antMes / r.ant); r.metodoProy = "mes_pasado"; }
        else if (cerrados > 0) { r.proyeccion = Math.round((r.mes - r.hoy) / cerrados * r.diasMes); r.metodoProy = "ritmo"; }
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
    function datosPy(docs, modelos) {
        var dias = {}, meses = {};
        (docs || []).forEach(function (d) {
            var vs = (d && d.ventas) || {};
            Object.keys(vs).forEach(function (k) {
                var v = vs[k]; if (!v || !v.f || v.a || v.anul) return;
                var f = String(v.f).slice(0, 10), x = dia(dias, f), t = 0;
                if (v.it != null) lineas(v.it).forEach(function (l) { var mo = l[1] * l[2], c = TIPOS_PY[(modelos || {})[l[0]]] || "otros"; x[c] += mo; t += mo; });
                else { t = Number(v.t) || 0; x.otros += t; }
                x.t += t; x.n++; meses[f.slice(0, 7)] = (meses[f.slice(0, 7)] || 0) + t;
            });
        });
        return { dias: dias, meses: meses, sucursales: null };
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
    /* Compatibilidad: solo el total por día. */
    function soloTotales(dias) { var m = {}; Object.keys(dias || {}).forEach(function (d) { m[d] = dias[d].t; }); return m; }

    function aUsd(monto, moneda, cambio) { var c = Number((cambio || CAMBIO)[moneda]) || CAMBIO[moneda] || 1; return monto == null ? null : monto / c; }
    /* filas: [{ empresa, r (resumen) | null }] → total del grupo en USD (solo empresas con datos). */
    function consolidar(filas, cambio) {
        var t = { hoy: 0, mes: 0, ant: 0, proyeccion: 0, n: 0, empresas: 0 };
        filas.forEach(function (f) {
            if (!f.r) return; var mo = f.empresa.moneda; t.empresas++;
            t.hoy += aUsd(f.r.hoy, mo, cambio); t.mes += aUsd(f.r.mes, mo, cambio); t.ant += aUsd(f.r.ant, mo, cambio); t.n += f.r.n || 0;
            t.proyeccion += aUsd(f.r.proyeccion != null ? f.r.proyeccion : f.r.mes, mo, cambio);
        });
        filas.forEach(function (f) { if (f.r) f.peso = t.mes > 0 ? Math.round(aUsd(f.r.mes, f.empresa.moneda, cambio) / t.mes * 100) : 0; });
        t.variacion = t.ant > 0 ? Math.round((t.mes - t.ant) / t.ant * 100) : null;
        t.ticket = t.n > 0 ? t.mes / t.n : null;
        return t;
    }
    /* Ingresos por día del mes en curso, en USD, una serie por empresa (para las barras apiladas). */
    function serieDias(filas, cambio, hoy) {
        var n = +hoy.slice(8, 10), mes = hoy.slice(0, 8), l = [];
        for (var i = 1; i <= n; i++) {
            var f = mes + String(i).padStart(2, "0"), x = { fecha: f, partes: [], total: 0 };
            filas.forEach(function (fi) { var d = fi.d && fi.d.dias[f], v = d ? aUsd(d.t, fi.empresa.moneda, cambio) : 0; x.partes.push({ empresa: fi.empresa, v: v }); x.total += v; });
            l.push(x);
        }
        return l;
    }
    /* Acumulado del mes día a día, este mes contra el mes pasado (USD, todo el grupo). */
    function acumulados(filas, cambio, hoy) {
        var ma = mesAnterior(hoy.slice(0, 7)), nAnt = diasDelMes(ma + "-01"), n = +hoy.slice(8, 10), este = [], ant = [], a = 0, b = 0;
        var suma = function (f) { return filas.reduce(function (s, fi) { var d = fi.d && fi.d.dias[f]; return s + (d ? aUsd(d.t, fi.empresa.moneda, cambio) : 0); }, 0); };
        for (var i = 1; i <= Math.max(n, nAnt); i++) {
            var dd = String(i).padStart(2, "0");
            if (i <= n) { a += suma(hoy.slice(0, 8) + dd); este.push({ dia: i, v: a }); }
            if (i <= nAnt) { b += suma(ma + "-" + dd); ant.push({ dia: i, v: b }); }
        }
        return { este: este, ant: ant, diasMes: diasDelMes(hoy) };
    }
    /* Últimos n meses en USD por empresa. */
    function serieMeses(filas, cambio, hoy, n) {
        return mesesHasta(hoy, n).map(function (m) {
            var x = { mes: m, nombre: nombreMes(m), partes: [], total: 0, enCurso: m === hoy.slice(0, 7) };
            filas.forEach(function (fi) { var v = fi.d && fi.d.meses[m] ? aUsd(fi.d.meses[m], fi.empresa.moneda, cambio) : 0; x.partes.push({ empresa: fi.empresa, v: v }); x.total += v; });
            return x;
        });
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

    var API = { DUENOS: DUENOS, EMPRESAS: EMPRESAS, MONEDAS: MONEDAS, CAMBIO: CAMBIO, TIPOS_PY: TIPOS_PY, MEZCLA: MEZCLA, esDueno: esDueno, hoyEn: hoyEn, periodos: periodos,
        mismoDiaMesAnterior: mismoDiaMesAnterior, mesAnterior: mesAnterior, mesesHasta: mesesHasta, nombreMes: nombreMes, resumen: resumen, mezcla: mezcla, lineas: lineas,
        datosPy: datosPy, datosBo: datosBo, datosErp: datosErp, soloTotales: soloTotales, aUsd: aUsd, consolidar: consolidar, serieDias: serieDias, acumulados: acumulados,
        serieMeses: serieMeses, escala: escala, plata: plata, corto: corto };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.HOLD = API;
})(this);
