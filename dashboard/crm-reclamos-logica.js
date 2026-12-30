/* CRM · Reclamos, lógica pura (navegador y pruebas): estados, plazos y orden. */
(function (raiz) {
    "use strict";
    var ESTADOS = { abierto: "Abierto", en_curso: "En curso", resuelto: "Resuelto", descartado: "Descartado" }, CANALES = { presencial: "En la sucursal", whatsapp: "WhatsApp", llamada: "Llamada", instagram: "Instagram", facebook: "Facebook", correo: "Correo", otro: "Otro" };
    function vivo(r) { return r.estado === "abierto" || r.estado === "en_curso"; }
    function situacion(r, hoy) { return !vivo(r) ? "cerrado" : r.plazo && r.plazo < hoy ? "vencido" : r.plazo === hoy ? "hoy" : "a_tiempo"; }
    /* Primero lo vencido, después por plazo; lo cerrado, lo último cerrado arriba. */
    function ordenar(l) { return l.slice().sort(function (a, b) { return vivo(a) !== vivo(b) ? (vivo(a) ? -1 : 1) : vivo(a) ? String(a.plazo || "9").localeCompare(String(b.plazo || "9")) || String(a.fecha_on).localeCompare(String(b.fecha_on)) : String(b.fecha_edicion || "").localeCompare(String(a.fecha_edicion || "")); }); }
    /* Datos del formulario listos para guardar, o { error }. */
    function revisar(f, hoy) {
        var t = function (k, n) { return String(f[k] == null ? "" : f[k]).trim().slice(0, n); }, d = { cliente: t("cliente", 120), telefono: t("telefono", 40), sucursal: t("sucursal", 80), canal: f.canal, detalle: t("detalle", 1500), plazo: t("plazo", 10), responsable: t("responsable", 128), responsable_nombre: t("responsable_nombre", 120) };
        if (d.cliente.length < 3) return { error: "Falta el nombre del cliente." };
        if (!CANALES[d.canal]) return { error: "Elegí por dónde llegó el reclamo." };
        if (d.detalle.length < 10) return { error: "Contá qué pasó, en una o dos frases." };
        if (!d.responsable) return { error: "Elegí quién lo resuelve." };
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d.plazo) || d.plazo < hoy) return { error: "El plazo tiene que ser de hoy en adelante." };
        return { datos: d };
    }
    function cierre(estado, solucion) { var s = String(solucion || "").trim(); return (estado === "resuelto" || estado === "descartado") && s.length < 5 ? (estado === "resuelto" ? "Contá cómo se resolvió." : "Contá por qué se descarta.") : null; }
    /* Reclamos de un cliente: por teléfono (escrito de cualquier forma); por nombre exacto solo si el reclamo o la ficha no tienen teléfono. */
    function num(t) { var d = String(t || "").replace(/\D/g, "").replace(/^00/, ""); d = d.length > 9 ? d.replace(/^59[15]/, "") : d; d = d.replace(/^0+/, ""); return d.length >= 7 ? d : ""; }
    function llano(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
    function deCliente(l, c) {
        var t = num(c.telefono), n = llano(c.nombre);
        return ordenar((l || []).filter(function (r) { var rt = num(r.telefono); return rt && t ? rt === t : !!n && llano(r.cliente) === n; }));
    }
    var api = { deCliente: deCliente, ESTADOS: ESTADOS, CANALES: CANALES, vivo: vivo, situacion: situacion, ordenar: ordenar, revisar: revisar, cierre: cierre };
    if (typeof module !== "undefined" && module.exports) module.exports = api; else raiz.CRM_REC = api;
})(typeof window !== "undefined" ? window : this);
