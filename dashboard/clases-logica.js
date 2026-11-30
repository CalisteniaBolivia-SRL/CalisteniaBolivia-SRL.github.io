/* =====================================================================================================
   Plan de clases y Mi entrenamiento · lógica (sin pantalla; se prueba en pruebas/clases.test.js).
   Un solo plan para todas las sedes: un ciclo de 1 a 4 semanas (lunes a sábado) que se repite desde su fecha de
   inicio. Cada clase tiene bloques (calentamiento, principal, final) con ejercicios. Bolivia y Paraguay, iguales.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
    var NIVELES = { todos: "Todos los niveles", principiante: "Principiante", intermedio: "Intermedio", avanzado: "Avanzado" };

    function diaSemana(iso) { return new Date(iso + "T12:00:00Z").getUTCDay(); }
    function lunesDe(iso) { var d = new Date(iso + "T12:00:00Z"), w = d.getUTCDay(); d.setUTCDate(d.getUTCDate() - (w === 0 ? 6 : w - 1)); return d.toISOString().slice(0, 10); }
    function mas(iso, n) { var d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
    function semanasEntre(a, b) { return Math.round((Date.parse(lunesDe(b)) - Date.parse(lunesDe(a))) / (7 * 864e5)); }

    /* plan: { inicio: "YYYY-MM-DD", semanas: [ { "1": idClase, …, "6": idClase }, … ] } → id de la clase de esa fecha (o null). */
    function claseDelDia(plan, fecha) {
        if (!plan || !Array.isArray(plan.semanas) || !plan.semanas.length) return null;
        var w = diaSemana(fecha); if (w === 0) return null;
        var n = plan.semanas.length, k = semanasEntre(plan.inicio || fecha, fecha);
        var s = plan.semanas[((k % n) + n) % n] || {};
        return s[String(w)] || null;
    }
    /* La semana de una fecha: lunes a sábado con su clase. */
    function semana(plan, fecha) {
        var l = lunesDe(fecha), out = [];
        for (var i = 0; i < 6; i++) { var f = mas(l, i); out.push({ fecha: f, dia: DIAS[diaSemana(f)], clase: claseDelDia(plan, f) }); }
        return out;
    }
    /* Qué semana del ciclo es una fecha (1 a n). */
    function semanaDelCiclo(plan, fecha) {
        if (!plan || !plan.semanas || !plan.semanas.length) return null;
        var n = plan.semanas.length, k = semanasEntre(plan.inicio || fecha, fecha);
        return ((k % n) + n) % n + 1;
    }

    /* Clase: { nombre, nivel, duracion, objetivo, bloques: [{ titulo, ejercicios: [{ nombre, series, reps, descanso, video, nota }] }] } */
    function validarClase(c) {
        var e = [];
        if (!c || String(c.nombre || "").trim().length < 3) e.push("Poné un nombre a la clase.");
        if (!c || !NIVELES[c.nivel]) e.push("Elegí el nivel.");
        var bl = (c && c.bloques) || [], n = 0;
        bl.forEach(function (b) { (b.ejercicios || []).forEach(function (x) { if (String(x.nombre || "").trim()) n++; if (x.video && !/^https:\/\//.test(x.video)) e.push("El video de «" + x.nombre + "» tiene que ser un link https://"); }); });
        if (!n) e.push("Agregá al menos un ejercicio.");
        return e;
    }
    function limpiarClase(c) {
        return { nombre: String(c.nombre || "").trim().slice(0, 80), nivel: NIVELES[c.nivel] ? c.nivel : "todos", duracion: Math.max(10, Math.min(180, parseInt(c.duracion, 10) || 60)),
            objetivo: String(c.objetivo || "").trim().slice(0, 300),
            bloques: (c.bloques || []).map(function (b) {
                return { titulo: String(b.titulo || "").trim().slice(0, 60) || "Bloque", ejercicios: (b.ejercicios || []).filter(function (x) { return String(x.nombre || "").trim(); }).slice(0, 30).map(function (x) {
                    return { nombre: String(x.nombre).trim().slice(0, 80), series: String(x.series || "").trim().slice(0, 10), reps: String(x.reps || "").trim().slice(0, 20),
                        descanso: String(x.descanso || "").trim().slice(0, 20), video: /^https:\/\//.test(String(x.video || "")) ? String(x.video).trim().slice(0, 300) : "", nota: String(x.nota || "").trim().slice(0, 200) };
                }) };
            }).filter(function (b) { return b.ejercicios.length; }).slice(0, 8) };
    }
    function minutosEjercicios(c) { return (c.bloques || []).reduce(function (t, b) { return t + (b.ejercicios || []).length; }, 0); }

    /* Cumplimiento: clases dadas (cl_dada) → por persona y por sucursal, en un período. */
    function cumplimiento(dadas, desde, hasta) {
        var porPersona = {}, porSucursal = {};
        (dadas || []).forEach(function (d) {
            if (d.fecha < desde || d.fecha > hasta) return;
            var p = porPersona[d.uid] || (porPersona[d.uid] = { uid: d.uid, nombre: d.nombre || d.uid, clases: 0, alumnos: 0, dias: {}, sucursales: {}, notas: [] });
            p.clases++; p.alumnos += Number(d.alumnos) || 0; p.dias[d.fecha] = 1; if (d.sucursal) p.sucursales[d.sucursal] = 1; if (d.nota) p.notas.push({ fecha: d.fecha, nota: d.nota, sucursal: d.sucursal });
            var s = porSucursal[d.sucursal || "Sin sucursal"] || (porSucursal[d.sucursal || "Sin sucursal"] = { sucursal: d.sucursal || "Sin sucursal", clases: 0, alumnos: 0, entrenadores: {} });
            s.clases++; s.alumnos += Number(d.alumnos) || 0; s.entrenadores[d.uid] = 1;
        });
        var lp = Object.keys(porPersona).map(function (k) { var p = porPersona[k]; p.diasDados = Object.keys(p.dias).length; p.promedio = p.clases ? Math.round(p.alumnos / p.clases * 10) / 10 : 0; p.sucursales = Object.keys(p.sucursales); return p; })
            .sort(function (a, b) { return b.clases - a.clases || b.alumnos - a.alumnos; });
        var ls = Object.keys(porSucursal).map(function (k) { var s = porSucursal[k]; s.entrenadores = Object.keys(s.entrenadores).length; return s; }).sort(function (a, b) { return b.clases - a.clases; });
        return { personas: lp, sucursales: ls };
    }

    /* Premios del mes: catálogo de ideas para rotar (Dirección arma el premio de cada mes con esto o con lo suyo). */
    var PREMIOS = [
        { tipo: "reconocimiento", titulo: "Reconocimiento", ideas: ["Arte para Instagram (historia y post)", "Cuadro impreso entregado en su sucursal", "Foto en el muro de la oficina", "Publicación en la cuenta oficial", "Mérito que suma para subir en el diamante"] },
        { tipo: "plata", titulo: "Plata", ideas: ["Bono del mes", "Comisión doble por referidos este mes", "Bono por cada alumno nuevo en sus turnos"] },
        { tipo: "tiempo", titulo: "Tiempo", ideas: ["Un día libre pagado", "Elegir sus turnos del mes siguiente", "Salir temprano un viernes"] },
        { tipo: "formacion", titulo: "Formación", ideas: ["Curso o certificación pagada", "Clase con un atleta invitado", "Entrada a una competencia o evento"] },
        { tipo: "marca", titulo: "Marca y sponsors", ideas: ["Ropa oficial de la marca", "Suplementos de las tiendas del grupo", "Gift card de un sponsor"] },
        { tipo: "experiencia", titulo: "Experiencias", ideas: ["Almuerzo con Dirección", "Entradas a un partido o concierto", "Dar la clase especial del mes"] }
    ];
    var PREMIO_MAYOR = ["Viaje corto", "Equipamiento de entrenamiento", "Un escalón de ventaja en el diamante", "Bono mayor del trimestre"];
    function trimestre(mes) { var m = +mes.slice(5, 7); return mes.slice(0, 4) + "-T" + Math.ceil(m / 3); }
    var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    function nombreMes(mes) { return MESES[+mes.slice(5, 7) - 1] + " " + mes.slice(0, 4); }
    function slug(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "sede"; }

    /* Tres clases de ejemplo para arrancar la biblioteca. */
    var EJEMPLOS = [
        { nombre: "Full body · base", nivel: "principiante", duracion: 60, objetivo: "Técnica de los básicos y resistencia general.", bloques: [
            { titulo: "Calentamiento", ejercicios: [{ nombre: "Movilidad articular", series: "1", reps: "5 min" }, { nombre: "Jumping jacks", series: "2", reps: "40 s", descanso: "20 s" }] },
            { titulo: "Principal", ejercicios: [{ nombre: "Sentadillas", series: "4", reps: "15", descanso: "60 s" }, { nombre: "Flexiones (rodillas si hace falta)", series: "4", reps: "10", descanso: "60 s" }, { nombre: "Remo australiano", series: "4", reps: "10", descanso: "60 s" }, { nombre: "Plancha", series: "3", reps: "30 s", descanso: "30 s" }] },
            { titulo: "Final", ejercicios: [{ nombre: "Estiramientos", series: "1", reps: "5 min" }] }] },
        { nombre: "Empuje y tracción", nivel: "intermedio", duracion: 60, objetivo: "Fuerza de tren superior: dominadas y fondos.", bloques: [
            { titulo: "Calentamiento", ejercicios: [{ nombre: "Movilidad de hombros con banda", series: "2", reps: "10" }, { nombre: "Colgado activo en barra", series: "3", reps: "20 s" }] },
            { titulo: "Principal", ejercicios: [{ nombre: "Dominadas", series: "5", reps: "6", descanso: "90 s" }, { nombre: "Fondos en paralelas", series: "5", reps: "8", descanso: "90 s" }, { nombre: "Flexiones diamante", series: "3", reps: "12", descanso: "60 s" }, { nombre: "Elevaciones de piernas colgado", series: "3", reps: "10", descanso: "60 s" }] },
            { titulo: "Final", ejercicios: [{ nombre: "Estiramiento de pecho y dorsales", series: "1", reps: "5 min" }] }] },
        { nombre: "Skills · muscle up y palanca", nivel: "avanzado", duracion: 75, objetivo: "Progresiones de habilidades y fuerza explosiva.", bloques: [
            { titulo: "Calentamiento", ejercicios: [{ nombre: "Movilidad de muñecas y hombros", series: "1", reps: "8 min" }, { nombre: "Dominadas explosivas", series: "3", reps: "5", descanso: "60 s" }] },
            { titulo: "Principal", ejercicios: [{ nombre: "Muscle up (o transiciones con banda)", series: "6", reps: "3", descanso: "2 min" }, { nombre: "Front lever (progresión)", series: "5", reps: "10 s", descanso: "90 s" }, { nombre: "Fondos con lastre", series: "4", reps: "6", descanso: "90 s" }] },
            { titulo: "Final", ejercicios: [{ nombre: "Core: hollow body", series: "3", reps: "30 s" }, { nombre: "Estiramientos", series: "1", reps: "5 min" }] }] }
    ];

    var API = { DIAS: DIAS, NIVELES: NIVELES, diaSemana: diaSemana, lunesDe: lunesDe, mas: mas, claseDelDia: claseDelDia, semana: semana, semanaDelCiclo: semanaDelCiclo,
        validarClase: validarClase, limpiarClase: limpiarClase, minutosEjercicios: minutosEjercicios, cumplimiento: cumplimiento, PREMIOS: PREMIOS, PREMIO_MAYOR: PREMIO_MAYOR,
        trimestre: trimestre, nombreMes: nombreMes, slug: slug, EJEMPLOS: EJEMPLOS };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.CLASES = API;
})(this);
