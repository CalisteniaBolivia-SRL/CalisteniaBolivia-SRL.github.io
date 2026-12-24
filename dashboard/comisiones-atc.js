/* Comisiones de los ATC (para Administración y Dirección, que las pagan): por cada ATC, clientes contactados,
   clientes que volvieron (Bs 5 cada uno), conversión y total a pagar del mes. Mismos datos que ve Jefe de ATC. */
(function () {
    "use strict";
    var raiz = document.getElementById("a-comisiones");
    if (!raiz || !window.CM) return;
    var $ = function (s) { return raiz.querySelector(s); };
    var num = function (v) { var n = Number(v); return isFinite(n) ? n : 0; };
    var bs = function (v) { return (window.CM_MONEDA || "Bs") + " " + Math.round(num(v)).toLocaleString("es-BO"); };
    var iso = function (d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
    function texto(n, t) { var e = document.createElement(n); e.textContent = t; return e; }
    /* Cortes: «se pagó todo hasta tal día» y se vuelve a empezar de cero. Se guardan en com_corte (py_com_corte en Paraguay). */
    var pref = window.CM_PAIS === "paraguay" ? "py_" : "";
    var ultimo = null, actual = null;                       // último corte guardado / lo que se está mostrando ahora
    function db() { return window.firebase && firebase.apps.length ? firebase.firestore() : null; }
    function sumarDia(f, n) { var p = f.split("-"); return iso(new Date(+p[0], +p[1] - 1, +p[2] + n)); }
    var fmt = function (f) { return String(f || "").split("-").reverse().join("/"); };
    function modo() { return $("#com-modo").value; }
    function leerCortes() {
        var d = db(); if (!d) return Promise.resolve([]);
        return d.collection(pref + "com_corte").orderBy("hasta", "desc").limit(30).get().then(function (q) { return q.docs.map(function (x) { var o = x.data(); o.id = x.id; return o; }); }).catch(function () { return []; });
    }
    function pintarHistorial(lista) {
        var box = $("#com-historial"); box.textContent = "";
        if (!lista.length) { box.appendChild(texto("p", "Todavía no se hizo ningún corte. Cuando pagues, apretá «Hacer corte» y queda guardado acá.")).className = "cb-note"; return; }
        lista.forEach(function (c) {
            var det = document.createElement("details"); det.style.margin = "6px 0";
            var sm = texto("summary", "Pagado " + String(c.fecha_on || "").slice(0, 10).split("-").reverse().join("/") + " · del " + fmt(c.desde) + " al " + fmt(c.hasta) + " · " + bs(c.total) + " · " + num(c.ventas) + " ventas" + (c.nombre_por ? " · " + c.nombre_por : ""));
            det.appendChild(sm);
            var t = document.createElement("table"); t.className = "cb-table"; t.innerHTML = "<thead><tr><th>ATC</th><th class='cb-num'>Ventas</th><th class='cb-num'>Pagado</th></tr></thead>";
            var tb = document.createElement("tbody");
            (c.filas || []).forEach(function (f) { var tr = document.createElement("tr"); [f.nombre, String(num(f.ventas)), bs(f.comision)].forEach(function (v, i) { var td = texto("td", v); if (i) td.className = "cb-num"; tr.appendChild(td); }); tb.appendChild(tr); });
            t.appendChild(tb); var w = document.createElement("div"); w.className = "cb-tablewrap"; w.appendChild(t); det.appendChild(w); box.appendChild(det);
        });
    }
    function refrescarCortes() { return leerCortes().then(function (l) { ultimo = l[0] || null; pintarHistorial(l); }); }
    function cortar() {
        if (!actual || modo() !== "corte") return;
        if (!(actual.total > 0)) { $("#com-estado").textContent = "No hay comisiones para pagar en este período: no se hizo el corte."; return; }
        if (!window.confirm("¿Pagaste " + bs(actual.total) + " a los ATC (del " + fmt(actual.desde) + " al " + fmt(actual.hasta) + ")?\n\nSe guarda el corte y las comisiones vuelven a empezar de cero desde mañana.")) return;
        var d = db(); if (!d) return;
        var u = firebase.auth().currentUser, claims = (window.CMFB && CMFB.estado && CMFB.estado.claims) || {};
        $("#com-cortar").disabled = true;
        d.collection(pref + "com_corte").add({ desde: actual.desde, hasta: actual.hasta, total: actual.total, ventas: actual.ventas, contactados: actual.contactados, filas: actual.filas,
            fecha_on: new Date().toISOString(), cortado_por: u.uid, nombre_por: String(claims.nombre || "").slice(0, 80) })
            .then(function () { return refrescarCortes(); }).then(cargar)
            .catch(function (e) { $("#com-estado").textContent = "No se pudo guardar el corte: " + ((e && e.message) || e); })
            .then(function () { $("#com-cortar").disabled = false; });
    }
    function rango() {
        var hoy = new Date();
        if (modo() === "mes") {
            var mes = $("#com-mes").value || iso(hoy).slice(0, 7), p = mes.split("-");
            var ini = new Date(+p[0], +p[1] - 1, 1), fin = new Date(+p[0], +p[1], 0);
            return { desde: iso(ini), hasta: iso(fin < hoy ? fin : hoy) };
        }
        var d = ultimo ? sumarDia(ultimo.hasta, 1) : ($("#com-desde").value || iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1)));
        return { desde: d, hasta: iso(hoy) };
    }
    function cargar() {
        var rg = rango(), desde = rg.desde, hasta = rg.hasta;
        $("#com-l-mes").hidden = modo() !== "mes"; $("#com-l-desde").hidden = modo() !== "corte" || !!ultimo; $("#com-cortar").hidden = modo() !== "corte";
        $("#com-k-lbl").textContent = modo() === "corte" ? "A pagar (desde el último corte)" : "A pagar este mes";
        if (desde > hasta) { $("#com-estado").textContent = "Ya hiciste el corte de hoy. Las comisiones nuevas aparecen desde mañana."; actual = null; ["#com-k-total", "#com-k-ventas", "#com-k-conv", "#com-k-cont"].forEach(function (k) { $(k).textContent = "—"; }); $("#com-tabla tbody").textContent = ""; return; }
        $("#com-estado").textContent = "Cargando…";
        window.CM.llamar("comercial_resumen", { desde: desde, hasta: hasta }).then(function (r) {
            var filas = ((r && r.filas) || []).slice().sort(function (a, b) { return num(b.comision) - num(a.comision) || num(b.contactados) - num(a.contactados); });
            var tb = $("#com-tabla tbody"); tb.textContent = "";
            var tot = { contactados: 0, ventas: 0, comision: 0 };
            filas.forEach(function (f) {
                tot.contactados += num(f.contactados); tot.ventas += num(f.ventas); tot.comision += num(f.comision);
                var tr = document.createElement("tr");
                [f.nombre, (f.sucursales || []).join(", ") || "—", num(f.contactados).toLocaleString("es-BO"), String(num(f.ventas)),
                    !r.regla && num(f.contactados) ? Math.round(num(f.ventas) / num(f.contactados) * 100) + "%" : "—",
                    f.meta_mensual ? num(f.ventas) + " de " + f.meta_mensual : "—", bs(f.comision)].forEach(function (v, i) {
                    var td = texto("td", v); if (i >= 2) td.className = "cb-num"; if (i === 6) td.style.fontWeight = "700"; tr.appendChild(td);
                });
                tb.appendChild(tr);
            });
            if (!filas.length) { var tr = document.createElement("tr"), td = texto("td", "Todavía no hay ATC registrados en el equipo."); td.colSpan = 7; tr.appendChild(td); tb.appendChild(tr); }
            actual = { desde: desde, hasta: hasta, total: Math.round(tot.comision * 100) / 100, ventas: tot.ventas, contactados: tot.contactados,
                filas: filas.filter(function (f) { return num(f.comision) > 0; }).map(function (f) { return { nombre: String(f.nombre || "").slice(0, 80), ventas: num(f.ventas), contactados: num(f.contactados), comision: num(f.comision) }; }) };
            $("#com-k-total").textContent = bs(tot.comision);
            $("#com-k-ventas").textContent = String(tot.ventas);
            $("#com-k-conv").textContent = !r.regla && tot.contactados ? Math.round(tot.ventas / tot.contactados * 100) + "%" : "—";
            $("#com-k-cont").textContent = tot.contactados.toLocaleString("es-BO");
            $("#com-estado").textContent = "Del " + desde.split("-").reverse().join("/") + " al " + hasta.split("-").reverse().join("/") + ". " + (r.regla ? "Desde el " + fmt(r.regla.desde) + ", por cada venta cobrada en su caja: renovación " + bs(r.regla.renovacion) + ", cliente nuevo " + bs(r.regla.nuevo) + ", recuperado " + bs(r.regla.recuperado) + ", y bono de " + bs(r.regla.bono) + " si la sucursal supera su promedio." : bs(r.comision_por_venta || 5) + " por cliente que vuelve a comprar dentro de los " + (r.ventana_dias || 15) + " días del contacto del ATC.")
                + (r.sin_vincular && r.sin_vincular.length ? " Cajas que no suman a nadie (sin sucursal asignada en Jefe de ATC → Equipo): " + r.sin_vincular.map(function (s) { return s.cajero + " (" + s.ventas + ")"; }).join(", ") + "." : "");
            return window.CM.llamar("comercial_campanas", { desde: desde, hasta: hasta }).then(function (c) {
                var al = (c && c.alertas) || [], box = $("#com-control"); box.textContent = "";
                var h = texto("h3", al.length ? "⚠ Control de caja: " + al.length + (al.length === 1 ? " venta" : " ventas") + " de paquetes exclusivos a personas fuera de la lista" : "Control de caja: ningún paquete exclusivo vendido fuera de su lista");
                h.className = "cb-h3"; if (al.length) h.style.color = "var(--color-bad)"; box.appendChild(h);
                if (!al.length) return;
                var t = document.createElement("table"); t.className = "cb-table";
                t.innerHTML = "<thead><tr><th>Fecha</th><th>Paquete</th><th>Cliente</th><th>Sucursal</th><th>Cajero</th><th class='cb-num'>Monto</th></tr></thead>";
                var tb = document.createElement("tbody");
                al.forEach(function (f) { var tr = document.createElement("tr"); [String(f.fecha).replace("T", " ").slice(0, 16), f.paquete, f.cliente || "—", f.sucursal, f.cajero || "—", bs(f.monto)].forEach(function (v, i) { var td = texto("td", v); if (i === 5) td.className = "cb-num"; tr.appendChild(td); }); tb.appendChild(tr); });
                t.appendChild(tb); var w = document.createElement("div"); w.className = "cb-tablewrap"; w.appendChild(t); box.appendChild(w);
            }).catch(function () {});
        }).catch(function (e) {
            $("#com-estado").textContent = e && (e.sinFirebase || e.code === "permission-denied")
                ? "Para ver las comisiones hace falta la sesión de datos del centro de mando (sal y vuelve a ingresar con tu usuario del ERP)."
                : "No se pudieron cargar las comisiones: " + ((e && e.message) || e);
        });
    }
    $("#com-mes").value = iso(new Date()).slice(0, 7);
    $("#com-desde").value = iso(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    $("#com-mes").addEventListener("change", cargar); $("#com-desde").addEventListener("change", cargar); $("#com-modo").addEventListener("change", cargar);
    $("#com-cortar").addEventListener("click", cortar);
    $("#com-actualizar").addEventListener("click", cargar);
    if (window.CMFB) CMFB.listo.then(function () { return refrescarCortes(); }).then(cargar); else cargar();
})();
