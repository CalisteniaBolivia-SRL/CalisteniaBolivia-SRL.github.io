/* CRM · «Mi día», lógica pura (navegador y pruebas). Junta en una sola lista tres clases de tareas que ya existen, sin moverlas ni copiarlas:
   com_tarea (equipo de ATC), adm_tarea (Administración) y eq_tarea (de una persona a otra). Qué lee cada quien lo siguen decidiendo las
   reglas de cada colección: acá solo se elige qué pedir según los permisos de la sesión, y se ordena. */
(function (raiz) {
    "use strict";
    var ORDEN = { urgente: 0, alta: 1, normal: 2, media: 2, baja: 3 };
    var GRUPOS = [["vencidas", "Vencidas"], ["hoy", "Para hoy"], ["semana", "Próximos 7 días"], ["despues", "Más adelante"], ["sin_fecha", "Sin fecha"]];
    /* Qué colecciones puede leer: las mismas condiciones que firestore.rules. La pantalla del muro no es una persona: no pide nada. */
    function fuentes(tiene) {
        var dir = tiene("direccion"), adm = tiene("administracion"), jefe = tiene("jefe_atc"), atc = tiene("atc") || tiene("atencion");
        return { atc: dir || adm || jefe || atc, administracion: dir || adm, reclamos: dir || adm || jefe || atc, propuestas: dir || adm || jefe, equipo: true, marca_atc: jefe || atc, jefe: jefe, es_atc: atc, dir: dir, adm: adm };
    }
    function dia(f) { var m = /^(\d{4}-\d{2}-\d{2})/.exec(String(f || "")); return m ? m[1] : ""; }
    function sumar(h, n) { return new Date(Date.parse(h + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10); }
    function deATC(k, t, F, uid) {
        if (Number(t.estado == null ? 1 : t.estado) <= 0 || t.hecha) return null;
        var mia = F.es_atc && (!t.key_ejecutiva || t.key_ejecutiva === uid);
        if (F.es_atc && !F.jefe && !F.dir && !F.adm && !mia) return null;   // cada ATC ve en su día solo lo suyo y lo de todo el equipo
        return { id: "atc:" + k, clase: "atc", key: k, titulo: t.titulo || "Tarea", detalle: t.indicaciones || "", prioridad: t.prioridad || "normal", fecha: dia(t.fecha_limite), mia: mia, para: t.key_ejecutiva || null, de_todos: !t.key_ejecutiva, marcar: F.jefe || mia };
    }
    function deAdministracion(k, t, F) {
        if (Number(t.activa == null ? 1 : t.activa) <= 0 || t.estado === "hecha") return null;
        var pasos = t.pasos || [], listos = pasos.filter(function (p) { return p && p.hecho; }).length, pago = !!t.pago || Number(t.monto) > 0;
        /* Lo que espera una decisión es de Dirección; lo demás, de Administración. Con los dos permisos, todo es suyo. */
        var mia = (F.dir && !!t.espera_direccion) || F.adm;
        return { id: "administracion:" + k, clase: "administracion", key: k, titulo: t.titulo || "Tarea", detalle: t.detalle || "", prioridad: t.prioridad || "media", fecha: dia(t.fecha_limite), mia: mia, quien: t.responsable || "", sucursal: t.sucursal || "",
            decide: !!t.espera_direccion, pago: pago, pasos: pasos.length ? listos + " de " + pasos.length + " pasos" : "", marcar: !pago && listos === pasos.length };
    }
    function deEquipo(k, t, uid) {
        if (t.estado === "hecha") return null;
        return { id: "equipo:" + k, clase: "equipo", key: k, titulo: t.titulo || "Tarea", detalle: t.detalle || "", prioridad: "normal", fecha: dia(t.vence), mia: t.para === uid, quien: t.para === uid ? (t.de === uid ? "" : "De " + (t.de_nombre || "una persona del equipo")) : "Para " + (t.para_nombre || "una persona del equipo"), marcar: true };
    }
    /* Reclamos y propuestas a cargo de esta persona. Se cierran en su pestaña: hay que contar cómo terminó. */
    function deReclamo(k, t) {
        if (t.estado !== "abierto" && t.estado !== "en_curso") return null;
        return { id: "reclamo:" + k, clase: "reclamo", key: k, titulo: "Reclamo de " + (t.cliente || "un cliente"), detalle: t.detalle || "", prioridad: "alta", fecha: dia(t.plazo), mia: true, sucursal: t.sucursal || "", marcar: false };
    }
    function dePropuesta(k, t) {
        if (["borrador", "enviada", "negociacion"].indexOf(t.estado) < 0) return null;
        var p = dia(t.proxima_fecha);
        return { id: "propuesta:" + k, clase: "propuesta", key: k, titulo: "Propuesta para " + (t.empresa || "una empresa"), detalle: t.proxima || (p ? "" : t.estado === "borrador" ? "Está en borrador: falta enviarla." : "Vence la propuesta."), prioridad: "normal", fecha: p || dia(t.vence), mia: true, sucursal: t.sucursal || "", marcar: false };
    }
    function grupo(t, hoy) { return !t.fecha ? "sin_fecha" : t.fecha < hoy ? "vencidas" : t.fecha === hoy ? "hoy" : t.fecha <= sumar(hoy, 7) ? "semana" : "despues"; }
    function peso(t) { var p = ORDEN[t.prioridad]; return p == null ? 2 : p; }
    /* Primero lo vencido y lo de hoy; dentro de cada grupo, por fecha y después por prioridad. Sin fecha, por prioridad. */
    function agrupar(l, hoy) {
        var o = {}; l.forEach(function (t) { var g = grupo(t, hoy); (o[g] = o[g] || []).push(t); });
        return GRUPOS.filter(function (g) { return o[g[0]]; }).map(function (g) {
            return { id: g[0], nombre: g[1], tareas: o[g[0]].sort(function (a, b) { return (a.fecha || "").localeCompare(b.fecha || "") || peso(a) - peso(b) || a.titulo.localeCompare(b.titulo); }) };
        });
    }
    function resumen(l, hoy) { var n = { vencidas: 0, hoy: 0, total: l.length }; l.forEach(function (t) { var g = grupo(t, hoy); if (n[g] != null) n[g]++; }); return n; }
    var api = { fuentes: fuentes, deATC: deATC, deAdministracion: deAdministracion, deEquipo: deEquipo, deReclamo: deReclamo, dePropuesta: dePropuesta, agrupar: agrupar, resumen: resumen, sumar: sumar };
    if (typeof module !== "undefined" && module.exports) module.exports = api; else raiz.MIDIA = api;
})(typeof window !== "undefined" ? window : this);
