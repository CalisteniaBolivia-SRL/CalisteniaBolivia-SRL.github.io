/* =====================================================================================================
   Carrera del personal · lógica (sin pantalla, se prueba en pruebas/carrera.test.js).
   El diamante: todos arrancan en la BASE (el medio, lo más ancho). Arriba, los escalones de crecimiento hasta
   administrar una sucursal; abajo, los de quien no corrige sus fallas, hasta ayudante. Cada cosa que pasa
   (llamada de atención, mérito, capacitación, cambio de escalón) queda como evento y no se borra: es el
   historial que explica por qué cada persona subió o bajó.
   La «cotización» es el valor de la persona para la empresa: arranca en 100 y sube o baja con cada evento,
   como una acción en la bolsa.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    /* Escalones por defecto (Dirección los cambia en «Configurar»). orden: + arriba, 0 base, - abajo. */
    var NIVELES = [
        { id: "administrador", orden: 4, nombre: "Anfitrión · Administrador de sucursal", pago: "Pago por nivel 30 % + participación en lo que crece su sucursal",
          beneficios: ["Maneja una sucursal y su equipo", "Participación en lo que crece la sucursal", "Recibe a la gente y cuida la puerta", "Reconocimiento público como líder"],
          requisitos: ["Dos trimestres como Referente", "Formación en gestión de sucursal", "Cero llamadas de atención en el año"] },
        { id: "referente", orden: 3, nombre: "Referente", pago: "Pago por nivel 25 %",
          beneficios: ["Forma a otros entrenadores (pagado aparte)", "Eventos y convenios con marcas", "Prioridad absoluta para elegir horarios"],
          requisitos: ["Dos trimestres como Destacado", "Formación de formadores", "Entre los que más alumnos distintos tienen"] },
        { id: "destacado", orden: 2, nombre: "Destacado", pago: "Pago por nivel 20 %",
          beneficios: ["Prioridad para elegir horarios", "Proyectos y eventos pagados aparte", "Beneficios de marcas aliadas", "Publicación en las redes de la empresa"],
          requisitos: ["Un trimestre como Profesional", "Cero llamadas en el trimestre", "Capacitación de nivel 2", "Arma comunidad: sus alumnos renuevan y traen nuevos"] },
        { id: "profesional", orden: 1, nombre: "Profesional", pago: "Pago por nivel 10 %",
          beneficios: ["Pago por nivel", "Clases extra"],
          requisitos: ["Capacitación inicial completa", "60 días sin llamadas de atención"] },
        { id: "base", orden: 0, nombre: "Base", pago: "Sueldo base del contrato",
          beneficios: ["Capacitación inicial", "Todos arrancan acá: de vos depende subir"],
          requisitos: [] },
        { id: "en_mejora", orden: -1, nombre: "En mejora", pago: "Sin pago por nivel mientras dure el acuerdo",
          beneficios: ["Plan de mejora con apoyo y capacitación", "Vuelve a la base cumpliendo 60 días el plan"],
          requisitos: ["Tercera llamada de atención: acuerdo de ajuste firmado"] },
        { id: "ayudante", orden: -2, nombre: "Ayudante", pago: "Propuesta de contrato de menor valor (la persona decide si la acepta)",
          beneficios: ["Puede volver a subir capacitándose"],
          requisitos: ["No cumplió el plan de mejora"] }
    ];
    var FALTAS = ["Llegar tarde", "No marcar asistencia", "Clase sin preparar", "Uniforme incompleto", "Celular durante la clase", "No registrar una venta o asistencia", "Mal trato a un alumno", "Faltar sin aviso"];
    /* Puntos de la cotización por tipo de evento. */
    var PUNTOS = { llamada: -6, acuerdo: -20, merito: 6, reconocimiento: 10, capacitacion: 8, capacitacion_no: -8, sube: 0, baja: 0, alta: 0, nota: 0 };
    var TIPOS = {
        llamada: "Llamada de atención", acuerdo: "Acuerdo de ajuste", merito: "Mérito", reconocimiento: "Reconocimiento",
        capacitacion: "Capacitación completada", capacitacion_no: "Capacitación no aprovechada", sube: "Subió de escalón", baja: "Bajó de escalón", alta: "Ingresó a la empresa", nota: "Nota"
    };
    var VENTANA_DIAS = 180;   // una llamada deja de contar a los 6 meses

    function dias(a, b) { return Math.round((Date.parse(String(b).slice(0, 10)) - Date.parse(String(a).slice(0, 10))) / 864e5); }
    function norm(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim(); }
    function niveles(cfg) { var l = (cfg && Array.isArray(cfg.niveles) && cfg.niveles.length) ? cfg.niveles : NIVELES; return l.slice().sort(function (a, b) { return b.orden - a.orden; }); }
    function nivel(cfg, id) { var l = niveles(cfg); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return l.filter(function (n) { return n.orden === 0; })[0] || l[0]; }
    function vecino(cfg, id, paso) {   // el escalón de arriba (paso 1) o de abajo (paso -1)
        var l = niveles(cfg), o = nivel(cfg, id).orden, c = l.filter(function (n) { return paso > 0 ? n.orden > o : n.orden < o; });
        c.sort(function (a, b) { return paso > 0 ? a.orden - b.orden : b.orden - a.orden; });
        return c[0] || null;
    }

    /* Qué paso de la escala corresponde a una nueva llamada por esta falta (1, 2 o 3 = acuerdo de ajuste).
       Cuentan las llamadas de los últimos 6 meses por la misma falta; 4 llamadas de cualquier falta también llevan al acuerdo. */
    function siguientePaso(eventos, falta, hoy) {
        var vivas = (eventos || []).filter(function (e) { return e.tipo === "llamada" && dias(e.fecha, hoy) <= VENTANA_DIAS && dias(e.fecha, hoy) >= 0; });
        var misma = vivas.filter(function (e) { return norm(e.falta) === norm(falta); }).length;
        var paso = misma + 1;
        if (vivas.length + 1 >= 4) paso = 3;
        return { paso: Math.min(paso, 3), misma: misma, total: vivas.length, acuerdo: paso >= 3 };
    }

    /* Cotización: 100 al ingresar; cada evento suma o resta. Devuelve la serie por fecha y el valor actual. */
    function cotizacion(eventos) {
        var v = 100, serie = [];
        (eventos || []).slice().sort(function (a, b) { return String(a.fecha).localeCompare(String(b.fecha)) || String(a.fecha_on || "").localeCompare(String(b.fecha_on || "")); }).forEach(function (e) {
            var p = e.puntos != null && isFinite(e.puntos) ? Number(e.puntos) : (PUNTOS[e.tipo] || 0);
            v = Math.max(0, v + p);
            serie.push({ fecha: String(e.fecha).slice(0, 10), valor: v, tipo: e.tipo });
        });
        return { valor: v, serie: serie };
    }

    /* Tendencia de los últimos 90 días: sube, baja o estable (para la flecha junto al nombre). */
    function tendencia(eventos, hoy) {
        var s = cotizacion(eventos).serie, antes = 100, ahora = s.length ? s[s.length - 1].valor : 100;
        s.forEach(function (p) { if (dias(p.fecha, hoy) > 90) antes = p.valor; });
        return ahora > antes ? "sube" : ahora < antes ? "baja" : "estable";
    }

    /* Ancho de cada fila del diamante (la base, la más ancha). */
    function ancho(orden, maxArriba, maxAbajo) {
        var m = orden >= 0 ? Math.max(1, maxArriba) : Math.max(1, maxAbajo);
        return Math.round(100 - Math.abs(orden) / (m + 1) * 70);
    }

    /* Mediana (para comparar a un entrenador con el resto: «400 alumnos, no 200»). */
    function mediana(l) { var a = (l || []).filter(function (x) { return isFinite(x); }).slice().sort(function (x, y) { return x - y; }); if (!a.length) return null; var m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }

    /* Cartas listas para imprimir (texto plano; los corchetes ya completos). */
    function carta(tipo, d) {
        var f = d.fecha_texto || d.fecha, emp = "Calistenia " + (d.pais === "paraguay" ? "Paraguay" : "Bolivia");
        var pie = "\n\nDescargo de la persona (opcional): ________________________________\n\nFirma de recibido: ______________    Firma de " + (d.por || "el jefe directo") + ": ______________";
        if (tipo === "llamada1") return d.ciudad + ", " + f + "\n\nPara: " + d.nombre + (d.cargo ? ", " + d.cargo : "") + (d.sucursal ? ", sucursal " + d.sucursal : "") + "\nDe: " + (d.por || "") + "\n\nPRIMERA LLAMADA DE ATENCIÓN · " + d.falta +
            "\n\nEl " + f + " pasó lo siguiente: " + d.detalle + "\n\nConfiamos en tu trabajo y queremos que sigas creciendo con nosotros. En los próximos 30 días esperamos que esto no se repita.\nEsta llamada no afecta tu pago. Si la misma falla se repite en los próximos 6 meses, corresponde la segunda llamada de atención." + pie;
        if (tipo === "llamada2") return d.ciudad + ", " + f + "\n\nPara: " + d.nombre + (d.cargo ? ", " + d.cargo : "") + (d.sucursal ? ", sucursal " + d.sucursal : "") + "\nDe: " + (d.por || "") + " y RRHH\n\nSEGUNDA LLAMADA DE ATENCIÓN · " + d.falta +
            "\n\nYa recibiste una llamada de atención por esta falla. El " + f + " se repitió: " + d.detalle +
            "\n\nEste mes perdés la prioridad para elegir horarios, proyectos y eventos.\nTe avisamos por escrito: si vuelve a pasar en los próximos 6 meses, firmaremos un acuerdo de ajuste de funciones y de nivel, y dejarás de cobrar el pago por nivel hasta que vuelvas a cumplir.\nQueremos evitarlo: tenés a disposición la capacitación de la empresa." + pie + "    RRHH: ______________";
        if (tipo === "acuerdo") return d.ciudad + ", " + f + "\n\nACUERDO DE AJUSTE DE FUNCIONES Y NIVEL\n\nEntre " + emp + " y " + d.nombre + (d.cargo ? ", " + d.cargo : "") + ".\n\nSe registró otra vez la falla «" + d.falta + "» (" + d.detalle + "), después de dos llamadas de atención en los últimos 6 meses.\n\nAcordamos:\n1. Desde hoy pasás al escalón «En mejora». Tu sueldo base no cambia.\n2. Mientras dure el acuerdo no cobrás el pago por nivel.\n3. Tus funciones quedan en las básicas de tu cargo, sin clases extra, proyectos ni eventos.\n4. Plan de mejora: ______________________________________ Revisión cada 30 días.\n5. Si cumplís el plan 60 días sin llamadas nuevas, volvés a la base y podés seguir subiendo.\n\nCreemos que podés volver y superarte: el que se destaca gana más de lo que ganás hoy." +
            "\n\nFirma: ______________    Jefe directo: ______________    RRHH: ______________    Dirección: ______________";
        if (tipo === "ayudante") return d.ciudad + ", " + f + "\n\nPROPUESTA DE NUEVAS CONDICIONES\n\nPara: " + d.nombre + (d.cargo ? ", " + d.cargo : "") + "\n\nDurante el plan de mejora no se cumplieron las metas acordadas. Te proponemos seguir en la empresa como ayudante, con las funciones y el pago de ese cargo, desde el próximo mes.\nEs una propuesta: podés aceptarla o no. Si la aceptás, firmamos el nuevo contrato y podés volver a subir capacitándote.\n\nTu respuesta: [ ] Acepto   [ ] No acepto\n\nFirma: ______________    RRHH: ______________    Dirección: ______________";
        if (tipo === "reconocimiento") return d.ciudad + ", " + f + "\n\nRECONOCIMIENTO\n\nPara: " + d.nombre + (d.cargo ? ", " + d.cargo : "") + (d.sucursal ? ", sucursal " + d.sucursal : "") + "\n\n" + d.detalle + "\n\nEso hace crecer a toda la empresa. Gracias. Seguimos.\n\nDirección: ______________";
        return "";
    }

    var API = { NIVELES: NIVELES, FALTAS: FALTAS, PUNTOS: PUNTOS, TIPOS: TIPOS, VENTANA_DIAS: VENTANA_DIAS, niveles: niveles, nivel: nivel, vecino: vecino, siguientePaso: siguientePaso, cotizacion: cotizacion, tendencia: tendencia, ancho: ancho, mediana: mediana, carta: carta, norm: norm, dias: dias };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.CARRERA = API;
})(this);
