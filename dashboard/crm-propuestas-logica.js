/* CRM · Propuestas para empresas, lógica pura (navegador y pruebas): cuentas, estados, vencimientos y texto para mandar. */
(function (raiz) {
    "use strict";
    var ESTADOS = { borrador: "Borrador", enviada: "Enviada", negociacion: "En negociación", ganada: "Ganada", perdida: "Perdida" };
    var PERIODOS = { 1: "1 mes", 3: "3 meses", 6: "6 meses", 12: "12 meses" };
    function n(v) { var x = Number(String(v == null ? "" : v).replace(",", ".")); return isFinite(x) ? x : NaN; }
    function viva(p) { return p.estado !== "ganada" && p.estado !== "perdida"; }
    /* El precio es por persona y por todo el período del plan. Se redondea a la unidad, como se cobra. */
    function linea(l) { var lista = l.personas * l.precio, total = Math.round(lista * (100 - l.descuento) / 100); return { lista: lista, total: total, persona: total / l.personas }; }
    function total(ls) { return ls.reduce(function (a, l) { return a + linea(l).total; }, 0); }
    function personas(ls) { return ls.reduce(function (a, l) { return a + l.personas; }, 0); }
    /* vencida: ya se mandó y pasó la fecha; el borrador no vence. Lo que hay que hacer hoy manda sobre el resto. */
    function situacion(p, hoy) { return !viva(p) ? "cerrada" : p.proxima_fecha && p.proxima_fecha <= hoy ? "hacer" : p.estado !== "borrador" && p.vence < hoy ? "vencida" : "en_curso"; }
    var ORDEN = { hacer: 0, vencida: 1, en_curso: 2, cerrada: 3 };
    function ordenar(l, hoy) { return l.slice().sort(function (a, b) { var x = ORDEN[situacion(a, hoy)], y = ORDEN[situacion(b, hoy)]; return x - y || (x === 3 ? 0 : String(a.proxima_fecha || a.vence).localeCompare(String(b.proxima_fecha || b.vence))) || String(b.fecha_edicion || "").localeCompare(String(a.fecha_edicion || "")); }); }
    function resumen(l) {
        var r = { vivas: 0, monto: 0, ganadas: 0, ganado: 0, perdidas: 0 };
        l.forEach(function (p) { if (p.estado === "ganada") { r.ganadas++; r.ganado += p.total; } else if (p.estado === "perdida") r.perdidas++; else { r.vivas++; r.monto += p.total; } }); return r;
    }
    function dia(x) { return /^\d{4}-\d{2}-\d{2}$/.test(x); }
    /* Datos del formulario listos para guardar, o { error }. nueva: la fecha de validez tiene que ser de hoy en adelante. */
    function revisar(f, hoy, nueva) {
        var t = function (k, m) { return String(f[k] == null ? "" : f[k]).replace(/[ \t]+/g, " ").trim().slice(0, m); }, ls = [], error = null;
        var d = { empresa: t("empresa", 120), nit: t("nit", 30), contacto: t("contacto", 120), cargo: t("cargo", 80), telefono: t("telefono", 40), correo: t("correo", 120).toLowerCase(), sucursal: t("sucursal", 80), vence: t("vence", 10), condiciones: t("condiciones", 2000), proxima: t("proxima", 200), proxima_fecha: t("proxima_fecha", 10) };
        if (d.empresa.length < 3) return { error: "Falta el nombre de la empresa." };
        if (d.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo)) return { error: "El correo no parece completo." };
        (f.lineas || []).slice(0, 12).forEach(function (x, i) {
            var l = { plan: String(x.plan || "").trim().slice(0, 100), personas: n(x.personas), precio: n(x.precio), descuento: x.descuento === "" || x.descuento == null ? 0 : n(x.descuento), meses: Number(x.meses) }, q = "Plan " + (i + 1) + ": ";
            if (!l.plan && !x.personas && !x.precio) return;
            if (!error) error = !l.plan ? q + "falta el nombre." : !(l.personas >= 1 && l.personas <= 100000 && l.personas % 1 === 0) ? q + "falta para cuántas personas." : !(l.precio > 0) ? q + "falta el precio por persona." : !(l.descuento >= 0 && l.descuento < 100) ? q + "el descuento va de 0 a 99." : !PERIODOS[l.meses] ? q + "elegí la duración." : null;
            ls.push(l);
        });
        if (error) return { error: error };
        if (!ls.length) return { error: "Agregá al menos un plan." };
        if (!dia(d.vence)) return { error: "Falta hasta cuándo vale la propuesta." };
        if (nueva && d.vence < hoy) return { error: "La propuesta tiene que valer de hoy en adelante." };
        if (d.proxima_fecha && !dia(d.proxima_fecha)) return { error: "Revisá la fecha de lo próximo." };
        if (!!d.proxima !== !!d.proxima_fecha) return { error: d.proxima ? "Poné la fecha de lo próximo que hay que hacer." : "Escribí qué hay que hacer ese día." };
        d.lineas = ls; d.total = total(ls); return { datos: d };
    }
    /* Para pasar de estado: { error } o null. Ganada y perdida piden una explicación. */
    function pasar(p, a, cierre, hoy) {
        if (!ESTADOS[a]) return "Estado desconocido.";
        if ((a === "enviada" || a === "negociacion") && viva(p) && p.vence < hoy) return "La propuesta está vencida: primero cambiá hasta cuándo vale.";
        var c = String(cierre || "").trim(); if (a === "perdida" && c.length < 4) return "Contá por qué no salió."; if (a === "ganada" && c.length < 4) return "Anotá con qué se cerró: número de venta, factura o contrato."; return null;
    }
    function cambios(a, d, plata) {
        var q = []; if (a.total !== d.total) q.push("El total pasó de " + plata(a.total) + " a " + plata(d.total)); else if (JSON.stringify(a.lineas) !== JSON.stringify(d.lineas)) q.push("Cambió los planes");
        if (a.vence !== d.vence) q.push("Vale hasta el " + d.vence.split("-").reverse().join("/")); if (a.condiciones !== d.condiciones) q.push("Cambió las condiciones");
        if (["empresa", "nit", "contacto", "cargo", "telefono", "correo", "sucursal"].some(function (k) { return (a[k] || "") !== d[k]; })) q.push("Cambió los datos de la empresa"); if ((a.proxima || "") !== d.proxima || (a.proxima_fecha || "") !== d.proxima_fecha) q.push(d.proxima ? "Próximo: " + d.proxima : "Sin próxima acción"); return q;
    }
    function mensaje(p, plata) {
        return ["Hola" + (p.contacto ? " " + p.contacto.split(" ")[0] : "") + ", te paso la propuesta de Calistenia Company para " + p.empresa + ":", ""].concat(p.lineas.map(function (l) { var c = linea(l); return "• " + l.plan + " (" + PERIODOS[l.meses] + "), " + l.personas + (l.personas === 1 ? " persona" : " personas") + ": " + plata(c.total) + (l.descuento ? ", con " + l.descuento + " % de descuento" : ""); }),
            ["", "Total: " + plata(p.total), "Vale hasta el " + p.vence.split("-").reverse().join("/") + "."]).join("\n");
    }
    var api = { ESTADOS: ESTADOS, PERIODOS: PERIODOS, viva: viva, linea: linea, total: total, personas: personas, situacion: situacion, ordenar: ordenar, resumen: resumen, revisar: revisar, pasar: pasar, cambios: cambios, mensaje: mensaje };
    if (typeof module !== "undefined" && module.exports) module.exports = api; else raiz.CRM_PROP = api;
})(typeof window !== "undefined" ? window : this);
