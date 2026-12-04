/* =====================================================================================================
   Capital Corp · Vista general (holding) · lógica sin pantalla (se prueba en pruebas/holding.test.js).
   Una fila por empresa del grupo, cada una en su moneda, y el total del grupo en dólares con el tipo de cambio
   que fija Dirección. Solo la ve el dueño (usuario del ERP en DUENOS); las reglas de Firestore hacen lo mismo.
   Para sumar una empresa nueva: agregarla a EMPRESAS con la key de su empresa en el ERP.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var DUENOS = ["8f44fa04-0d56-453d-98a9-7af3fc13862d"];   // usuario del ERP de Dirección General
    /* fuente: "calistenia_bo" (sistema de Calistenia + snacks del ERP), "erp_py" (ventas del ERP ya resumidas en
       py_ventas), "erp" (movimientos de caja del ERP, para empresas sin módulo propio). */
    var EMPRESAS = [
        { id: "calistenia_bo", nombre: "Calistenia Bolivia", rubro: "Gimnasios · Bolivia", moneda: "BOB", tz: "America/La_Paz", fuente: "calistenia_bo", href: "./?empresa=calistenia&pais=bolivia" },
        { id: "calistenia_py", nombre: "Calistenia Paraguay", rubro: "Gimnasios · Paraguay", moneda: "PYG", tz: "America/Asuncion", fuente: "erp_py", href: "./?empresa=calistenia&pais=paraguay" },
        { id: "sp", nombre: "S&P", rubro: "Empresa del grupo · ERP", moneda: "PYG", tz: "America/La_Paz", fuente: "erp", key_erp: "0e6be641-9ab9-46e0-977c-ccb132342bdc" }
    ];
    var MONEDAS = { BOB: { corto: "Bs", miles: "es-BO" }, PYG: { corto: "Gs", miles: "es-PY" }, USD: { corto: "USD", miles: "es-BO" } };
    /* Unidades de cada moneda por 1 dólar. Dirección los cambia en la página (hold_cfg/general). */
    var CAMBIO = { BOB: 6.96, PYG: 7800, USD: 1 };

    function esDueno(keyUsuario) { return DUENOS.indexOf(String(keyUsuario || "")) >= 0; }
    function hoyEn(tz, fecha) { return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(fecha || new Date()); }
    function diasDelMes(f) { var y = +f.slice(0, 4), m = +f.slice(5, 7); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
    function mesAnterior(m) { var y = +m.slice(0, 4), mm = +m.slice(5, 7) - 1; if (mm < 1) { mm = 12; y--; } return y + "-" + String(mm).padStart(2, "0"); }
    /* Mismo día del mes anterior (el 31 de marzo → 28/29 de febrero). */
    function mismoDiaMesAnterior(f) { var m = mesAnterior(f.slice(0, 7)), d = Math.min(+f.slice(8, 10), diasDelMes(m + "-01")); return m + "-" + String(d).padStart(2, "0"); }
    /* Fechas para leer: hoy, inicio del mes, y el mismo tramo del mes anterior. */
    function periodos(hoy) {
        var ma = mesAnterior(hoy.slice(0, 7));
        return { hoy: hoy, ini: hoy.slice(0, 8) + "01", antIni: ma + "-01", antHasta: mismoDiaMesAnterior(hoy), antFin: ma + "-" + String(diasDelMes(ma + "-01")).padStart(2, "0") };
    }

    /* porDia: { "AAAA-MM-DD": monto }. Devuelve los números de la fila. */
    function resumen(porDia, hoy) {
        var p = periodos(hoy), r = { hoy: 0, mes: 0, ant: 0, antMes: 0, dias: +hoy.slice(8, 10), diasMes: diasDelMes(hoy) };
        Object.keys(porDia || {}).forEach(function (d) {
            var v = Number(porDia[d]) || 0;
            if (d === hoy) r.hoy += v;
            if (d >= p.ini && d <= hoy) r.mes += v;
            if (d >= p.antIni && d <= p.antHasta) r.ant += v;
            if (d >= p.antIni && d <= p.antFin) r.antMes += v;
        });
        r.variacion = r.ant > 0 ? Math.round((r.mes - r.ant) / r.ant * 100) : null;
        /* Proyección: el ritmo de los días cerrados (sin hoy, que va por la mitad) más lo de hoy. */
        var cerrados = r.dias - 1;
        r.proyeccion = cerrados > 0 ? Math.round((r.mes - r.hoy) / cerrados * r.diasMes) : null;
        if (r.proyeccion != null && r.proyeccion < r.mes) r.proyeccion = r.mes;
        return r;
    }

    /* Productos de una venta como los guarda el servidor: "key_modelo,cantidad,precio[,marca];…" */
    function lineas(it) { return String(it || "").split(";").filter(Boolean).map(function (x) { var p = x.split(","); return [p[0], Number(p[1]) || 0, Number(p[2]) || 0, Number(p[3]) || 0]; }); }
    /* Paraguay: snk_py/AAAA-MM (el servidor guarda TODAS las ventas del ERP: paquetes, snacks y alquileres)
       → { ventas: { k: { f, it, a? } } }. También acepta el resumen de py_ventas ({ f, t, anul }). */
    function porDiaPy(docs) {
        var m = {};
        (docs || []).forEach(function (d) {
            var vs = (d && d.ventas) || {};
            Object.keys(vs).forEach(function (k) {
                var v = vs[k]; if (!v || !v.f || v.a || v.anul) return;
                var f = String(v.f).slice(0, 10), t = v.it != null ? lineas(v.it).reduce(function (s, l) { return s + l[1] * l[2]; }, 0) : Number(v.t) || 0;
                m[f] = (m[f] || 0) + t;
            });
        });
        return m;
    }
    /* Bolivia: ventas del sistema de Calistenia por día + snacks y alquileres del ERP por día. */
    function porDiaBo(reporte, snacksPorDia) {
        var m = {};
        var filas = reporte && (reporte.filas || reporte.grupos || reporte.result || reporte.datos) || [];
        if (!Array.isArray(filas)) filas = [];
        filas.forEach(function (f) { var d = String(f.dia || f.fecha || f.grupo || "").slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return; m[d] = (m[d] || 0) + (Number(f.total) || 0); });
        Object.keys(snacksPorDia || {}).forEach(function (d) { var s = snacksPorDia[d] || {}; m[d] = (m[d] || 0) + (Number(s.snacks) || 0) + (Number(s.alquileres) || 0); });
        return m;
    }
    /* Empresas solo con ERP: cobros de caja (ventas y cuotas cobradas), sin las ventas anuladas. */
    function porDiaErp(movs) {
        var m = {}, anul = {};
        (movs || []).forEach(function (mv) { if (String(mv.tipo || "").indexOf("anulacion") === 0 && mv.key_compra_venta) anul[mv.key_compra_venta] = 1; });
        (movs || []).forEach(function (mv) {
            var t = String(mv.tipo || ""); if (t !== "venta" && t !== "amortizacion") return; if (mv.key_compra_venta && anul[mv.key_compra_venta]) return;
            var d = String(mv.fecha_on || mv.fecha || "").slice(0, 10); if (!d) return;
            m[d] = (m[d] || 0) + Math.abs(Number(mv.monto) || 0);
        });
        return m;
    }

    function aUsd(monto, moneda, cambio) { var c = Number((cambio || CAMBIO)[moneda]) || CAMBIO[moneda] || 1; return monto == null ? null : monto / c; }
    /* filas: [{ empresa, r (resumen) | null }] → total del grupo en USD (solo empresas con datos). */
    function consolidar(filas, cambio) {
        var t = { hoy: 0, mes: 0, ant: 0, proyeccion: 0, empresas: 0, conProy: 0 };
        filas.forEach(function (f) {
            if (!f.r) return; var mo = f.empresa.moneda; t.empresas++;
            t.hoy += aUsd(f.r.hoy, mo, cambio); t.mes += aUsd(f.r.mes, mo, cambio); t.ant += aUsd(f.r.ant, mo, cambio);
            t.proyeccion += aUsd(f.r.proyeccion != null ? f.r.proyeccion : f.r.mes, mo, cambio);
        });
        filas.forEach(function (f) { if (f.r) f.peso = t.mes > 0 ? Math.round(aUsd(f.r.mes, f.empresa.moneda, cambio) / t.mes * 100) : 0; });
        t.variacion = t.ant > 0 ? Math.round((t.mes - t.ant) / t.ant * 100) : null;
        return t;
    }
    function plata(n, moneda) {
        if (n == null || isNaN(n)) return "—";
        var M = MONEDAS[moneda] || MONEDAS.USD, v = Math.round(n);
        return M.corto + " " + (v < 0 ? "−" : "") + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    }

    var API = { DUENOS: DUENOS, EMPRESAS: EMPRESAS, MONEDAS: MONEDAS, CAMBIO: CAMBIO, esDueno: esDueno, hoyEn: hoyEn, periodos: periodos, mismoDiaMesAnterior: mismoDiaMesAnterior,
        resumen: resumen, porDiaPy: porDiaPy, porDiaBo: porDiaBo, porDiaErp: porDiaErp, aUsd: aUsd, consolidar: consolidar, plata: plata, mesAnterior: mesAnterior };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.HOLD = API;
})(this);
