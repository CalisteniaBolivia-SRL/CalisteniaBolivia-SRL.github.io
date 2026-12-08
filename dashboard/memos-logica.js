/* =====================================================================================================
   Memos de Recursos Humanos · lógica pura (sin pantalla ni base), para Bolivia y Paraguay.
   Tres pasos: reflexión → llamada de atención → falta grave. El historial no se borra: es el file de cada persona.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var TIPOS = [
        { id: "reflexion", nombre: "Memo de reflexión", corto: "Reflexión", tono: "", ayuda: "Primer aviso. Se conversa y se deja por escrito para que lo piense." },
        { id: "atencion", nombre: "Llamada de atención", corto: "Llamada de atención", tono: "warn", ayuda: "Ya se habló y se repitió, o el hecho lo amerita." },
        { id: "grave", nombre: "Memo por falta grave", corto: "Falta grave", tono: "bad", ayuda: "Hecho serio o reincidencia después de una llamada de atención." }
    ];
    var MOTIVOS = ["Atraso", "Falta sin aviso", "Abandono del puesto", "Uso del celular en horario de trabajo", "Incumplimiento de funciones", "No siguió una instrucción",
        "Mal trato a un cliente", "Mal trato a un compañero", "Uniforme o presentación", "Descuido de la sucursal o del equipo", "Caja o cobros", "Otro"];
    var ENTREGAS = { pendiente: "Sin entregar", entregado: "Entregado", firmado: "Firmado por el trabajador", se_nego: "No quiso firmar" };
    var VENTANA_DIAS = 180;
    var EMPRESA = { bolivia: "Calistenia Bolivia S.R.L.", paraguay: "Calistenia Paraguay" };
    var CIUDAD = { bolivia: "Santa Cruz de la Sierra", paraguay: "Asunción" };

    function tipo(id) { for (var i = 0; i < TIPOS.length; i++) if (TIPOS[i].id === id) return TIPOS[i]; return TIPOS[0]; }
    function limpio(t, max) { return String(t == null ? "" : t).replace(/\s+$/g, "").replace(/^\s+/g, "").slice(0, max || 9999); }
    function diasEntre(a, b) { return Math.round((Date.parse(String(b).slice(0, 10) + "T12:00:00Z") - Date.parse(String(a).slice(0, 10) + "T12:00:00Z")) / 86400000); }
    function vivos(memos) { return (memos || []).filter(function (m) { return !m.anulado; }); }
    function recientes(memos, hoy) { return vivos(memos).filter(function (m) { var d = diasEntre(m.fecha_memo, hoy); return d >= 0 && d <= VENTANA_DIAS; }); }

    /* Qué memo corresponde según lo que la persona ya tiene en los últimos 6 meses. Es una sugerencia: decide RRHH. */
    function sugerido(memos, hoy) {
        var r = recientes(memos, hoy);
        if (r.some(function (m) { return m.tipo === "atencion" || m.tipo === "grave"; })) return "grave";
        if (r.some(function (m) { return m.tipo === "reflexion"; })) return "atencion";
        return "reflexion";
    }
    /* El trabajador lo recibió: lo confirmó con su usuario o RRHH registró que lo firmó. */
    function recibido(m) { return !!(m && (m.acuse || m.entrega === "firmado")); }
    function estado(m) {
        if (m.anulado) return { texto: "Anulado", tono: "" };
        if (m.acuse) return { texto: "Recibido por el trabajador", tono: "ok" };
        if (m.entrega === "firmado") return { texto: "Firmado", tono: "ok" };
        if (m.entrega === "se_nego") return { texto: "No quiso firmar", tono: "bad" };
        if (m.entrega === "entregado") return { texto: "Entregado, sin firma", tono: "warn" };
        return { texto: "Sin entregar", tono: "warn" };
    }
    function resumen(memos, hoy) {
        var v = vivos(memos), r = { total: v.length, reflexion: 0, atencion: 0, grave: 0, ultimo: "", pendientes: 0, recientes: hoy ? recientes(memos, hoy).length : 0 };
        v.forEach(function (m) {
            if (r[m.tipo] != null) r[m.tipo]++;
            if (String(m.fecha_memo) > r.ultimo) r.ultimo = String(m.fecha_memo);
            if (!recibido(m) && m.entrega !== "se_nego") r.pendientes++;
        });
        return r;
    }
    function validar(d) {
        var e = [];
        if (!d.persona) e.push("Elegí al trabajador.");
        if (!TIPOS.some(function (t) { return t.id === d.tipo; })) e.push("Elegí el tipo de memo.");
        if (limpio(d.motivo).length < 3) e.push("Falta el motivo.");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.fecha_hecho || ""))) e.push("Falta la fecha del hecho.");
        else if (d.hoy && d.fecha_hecho > d.hoy) e.push("La fecha del hecho no puede ser futura.");
        if (limpio(d.hechos).length < 15) e.push("Contá qué pasó (con hora y lugar si se puede): es lo que después sirve de respaldo.");
        if (limpio(d.compromiso).length < 5) e.push("Escribí qué se le pide de ahora en adelante.");
        return e;
    }
    function fechaLarga(iso, pais) {
        var d = new Date(String(iso).slice(0, 10) + "T12:00:00Z"); if (isNaN(d)) return "";
        var meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
        return d.getUTCDate() + " de " + meses[d.getUTCMonth()] + " de " + d.getUTCFullYear();
    }
    function punto(t) { t = limpio(t); return t && !/[.!?…]$/.test(t) ? t + "." : t; }

    /* El texto del memo. Firme y respetuoso: se le habla a la persona, no se la maltrata. */
    function carta(d) {
        var pais = d.pais === "paraguay" ? "paraguay" : "bolivia", t = tipo(d.tipo), nombre = limpio(d.nombre), pila = nombre.split(/\s+/)[0] || nombre;
        var cab = (d.ciudad || CIUDAD[pais]) + ", " + fechaLarga(d.fecha_memo, pais) + "\n\n" + t.nombre.toUpperCase() + "\n\n" +
            "Para: " + nombre + (d.cargo ? ", " + d.cargo : "") + (d.sucursal ? " · sucursal " + d.sucursal : "") + "\n" +
            "De: " + (d.por_nombre || "Recursos Humanos") + " · Recursos Humanos, " + (d.empresa || EMPRESA[pais]) + "\n" +
            "Motivo: " + limpio(d.motivo) + "\n\n";
        var hechos = "El " + fechaLarga(d.fecha_hecho, pais) + " pasó lo siguiente: " + punto(d.hechos) + "\n\n";
        var pedido = "Lo que te pedimos desde hoy: " + punto(d.compromiso) + "\n\n";
        var previos = (d.previos || []).length ? "Ya lo habíamos tratado antes: " + d.previos.map(function (p) { return tipo(p.tipo).corto.toLowerCase() + " del " + fechaLarga(p.fecha_memo, pais) + " (" + limpio(p.motivo) + ")"; }).join("; ") + ".\n\n" : "";
        var cuerpo;
        if (t.id === "reflexion") {
            cuerpo = pila + ":\n\n" + hechos +
                "Este memo no es un castigo. Es para que lo pienses con calma. Sos parte del equipo y queremos que te vaya bien; por eso te lo decimos de frente y por escrito. " +
                "Esto es un trabajo y es serio: los alumnos y tus compañeros cuentan con vos, y se necesita seriedad y responsabilidad.\n\n" + pedido +
                "Si hay algo que te está impidiendo cumplir, decilo: se conversa y se busca la solución. Lo que no puede pasar es que se repita.\n\n" +
                "Este memo queda en tu file. Si la situación se repite, corresponde una llamada de atención.\n\n";
        } else if (t.id === "atencion") {
            cuerpo = pila + ":\n\n" + hechos + previos +
                "Te llamamos la atención por escrito porque esto no puede seguir pasando. No es algo personal: es tu trabajo y tiene reglas que valen para todos. " +
                "Cuando no se cumplen, lo paga el alumno que confió en nosotros y lo paga el compañero que tiene que cubrir.\n\n" + pedido +
                "Confiamos en que lo podés corregir, y vamos a acompañarte en lo que haga falta. Pero tiene que verse el cambio desde hoy.\n\n" +
                "Esta llamada de atención queda en tu file. Si se repite, se registra como falta grave.\n\n";
        } else {
            cuerpo = pila + ":\n\n" + hechos + previos +
                "Lo que pasó es una falta grave. Afecta a los alumnos, a tus compañeros y a la empresa, y no es compatible con el puesto que tenés.\n\n" + pedido +
                "Te lo decimos con respeto y con claridad: se necesita un cambio inmediato y sostenido. Queda constancia escrita en tu file. " +
                "Una nueva falta deja a la empresa en condiciones de tomar las medidas que correspondan según tu contrato, el reglamento interno y la ley.\n\n" +
                "Si querés dejar tu versión de lo que pasó, podés escribirla: también queda guardada en tu file.\n\n";
        }
        return cab + cuerpo + "Entrega: ______________________          Recibe: ______________________\n" +
            (d.por_nombre || "Recursos Humanos") + "                    " + nombre + "\n\nFecha en que lo recibe: ____ / ____ / ________";
    }

    /* Teléfono para wa.me: solo números, con el código del país si falta. */
    function telefonoWa(tel, pais) {
        var n = String(tel || "").replace(/\D/g, "").replace(/^00/, ""); if (!n) return "";
        var cod = pais === "paraguay" ? "595" : "591";
        if (n.indexOf(cod) === 0 && n.length >= 11) return n;
        n = n.replace(/^0+/, "");
        return n.length >= 7 && n.length <= 9 ? cod + n : n;
    }
    function mensajeWa(m, enlace) {
        var pila = limpio(m.persona_nombre).split(/\s+/)[0] || "";
        if (m.uid && enlace) return "Hola " + pila + ". Recursos Humanos te dejó un memo (" + tipo(m.tipo).corto.toLowerCase() + "). Leelo y confirmá que lo recibiste acá, con tu usuario del ERP: " + enlace;
        return "Hola " + pila + ". Te paso el memo de Recursos Humanos. Respondé «Recibido» a este mensaje cuando lo leas.\n\n" + m.texto;
    }

    /* ---------- respaldo ---------- */
    function celda(v) { v = String(v == null ? "" : v).replace(/\r?\n/g, " "); return /[";]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    function csv(memos) {
        var cab = ["Fecha del memo", "Trabajador", "Cargo", "Sucursal", "Tipo", "Motivo", "Fecha del hecho", "Qué pasó", "Qué se le pidió", "Lo hizo", "Estado", "Recibido el", "Descargo del trabajador", "Nota de entrega", "Anulado"];
        var filas = (memos || []).slice().sort(function (a, b) { return String(a.fecha_memo).localeCompare(String(b.fecha_memo)); }).map(function (m) {
            return [m.fecha_memo, m.persona_nombre, m.cargo, m.sucursal, tipo(m.tipo).corto, m.motivo, m.fecha_hecho, m.hechos, m.compromiso, m.por_nombre, estado(m).texto,
                m.acuse_fecha || m.entrega_fecha || "", m.descargo || "", m.entrega_nota || "", m.anulado ? "Sí: " + (m.anulado_motivo || "") : ""];
        });
        return "﻿" + [cab].concat(filas).map(function (f) { return f.map(celda).join(";"); }).join("\r\n");
    }
    /* El file completo de una persona, en texto, para imprimir o guardar en PDF. */
    function fileTexto(p, memos, eventos, pais, hoy) {
        var r = resumen(memos, hoy), linea = "────────────────────────────────────────────";
        var t = "FILE DEL TRABAJADOR · " + EMPRESA[pais === "paraguay" ? "paraguay" : "bolivia"] + "\n" + linea + "\n" +
            "Nombre: " + limpio(p.nombre) + "\nCargo: " + limpio(p.cargo || "—") + "\nSucursal: " + limpio(p.sucursal || "—") + "\n" +
            "Memos: " + r.total + " (reflexión " + r.reflexion + " · llamada de atención " + r.atencion + " · falta grave " + r.grave + ")\n" +
            "Respaldo generado el " + fechaLarga(hoy, pais) + "\n\n";
        var orden = (memos || []).slice().sort(function (a, b) { return String(a.fecha_memo).localeCompare(String(b.fecha_memo)); });
        orden.forEach(function (m, i) {
            t += linea + "\nMEMO " + (i + 1) + " · " + tipo(m.tipo).nombre + " · " + fechaLarga(m.fecha_memo, pais) + (m.anulado ? " · ANULADO" : "") + "\n" + linea + "\n" + limpio(m.texto) + "\n\n" +
                "Estado: " + estado(m).texto + (m.acuse_fecha ? " el " + m.acuse_fecha : m.entrega_fecha ? " (registrado el " + m.entrega_fecha + ")" : "") + "\n" +
                (m.entrega_nota ? "Nota de entrega: " + m.entrega_nota + "\n" : "") + (m.descargo ? "Descargo del trabajador: " + m.descargo + "\n" : "") +
                (m.foto ? "Hay una foto del memo firmado guardada en el sistema.\n" : "") + (m.anulado ? "Anulado: " + (m.anulado_motivo || "") + "\n" : "") + "\n";
        });
        if (!orden.length) t += "Sin memos.\n\n";
        if ((eventos || []).length) {
            t += linea + "\nDIAMANTE DEL EQUIPO (llamadas, méritos y capacitación)\n" + linea + "\n";
            eventos.slice().sort(function (a, b) { return String(a.fecha).localeCompare(String(b.fecha)); }).forEach(function (e) {
                t += String(e.fecha).slice(0, 10) + " · " + (e.tipo_nombre || e.tipo) + (e.falta ? " · " + e.falta : "") + (e.detalle ? " · " + e.detalle : "") + (e.por_nombre ? " (" + e.por_nombre + ")" : "") + "\n";
            });
        }
        return t;
    }

    var API = { TIPOS: TIPOS, MOTIVOS: MOTIVOS, ENTREGAS: ENTREGAS, VENTANA_DIAS: VENTANA_DIAS, EMPRESA: EMPRESA, tipo: tipo, sugerido: sugerido, recibido: recibido, estado: estado, resumen: resumen,
        validar: validar, fechaLarga: fechaLarga, carta: carta, telefonoWa: telefonoWa, mensajeWa: mensajeWa, csv: csv, fileTexto: fileTexto, limpio: limpio };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.MEMOS = API;
})(typeof window !== "undefined" ? window : this);
