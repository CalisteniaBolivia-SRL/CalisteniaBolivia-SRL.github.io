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

    /* ---------- Metas por números (trimestre: últimos 90 días) ----------
       Entrenadores: alumnos distintos (alcance, comunidad), promedio por turno (qué tan llenas están sus clases) y
       crecimiento de alumnos contra los 90 días anteriores. Venta (ATC, cajeros): inscripciones vendidas y su
       crecimiento. Las metas salen de los datos reales: Profesional = el 25 % de abajo ya lo supera, Destacado = la
       mitad, Referente = el 25 % de arriba, Administrador = el 10 % de arriba. Debajo del 10 % de abajo: alerta. */
    var METRICAS = {
        entrenador: [{ id: "alumnos", nombre: "Alumnos distintos", unidad: "alumnos" }, { id: "promedio", nombre: "Alumnos por turno", unidad: "por turno" }, { id: "crecimiento", nombre: "Crecimiento de alumnos", unidad: "%" }],
        venta: [{ id: "ventas", nombre: "Inscripciones vendidas", unidad: "inscripciones" }, { id: "crecimiento", nombre: "Crecimiento de inscripciones", unidad: "%" }]
    };
    /* Metas por defecto, calculadas con los datos de Bolivia del 30 de agosto al 27 de noviembre de 2026
       (34 entrenadores, 27 personas que venden con 50 inscripciones o más). */
    var METAS = {
        entrenador: { alerta: { alumnos: 145, promedio: 8.5 }, profesional: { alumnos: 205, promedio: 9.5 }, destacado: { alumnos: 315, promedio: 12, crecimiento: 0 },
            referente: { alumnos: 385, promedio: 25, crecimiento: 5 }, administrador: { alumnos: 615, promedio: 31, crecimiento: 10 } },
        venta: { alerta: { ventas: 60 }, profesional: { ventas: 130 }, destacado: { ventas: 200, crecimiento: 0 }, referente: { ventas: 295, crecimiento: 5 }, administrador: { ventas: 360, crecimiento: 10 } }
    };
    var ESCALONES_META = ["profesional", "destacado", "referente", "administrador"];
    function tipoPersona(p) { return p && (p.key_entrenador || /entrenador|instructor|profe/i.test(p.cargo || "")) ? "entrenador" : "venta"; }
    function percentil(l, q) { var a = (l || []).filter(function (x) { return isFinite(x); }).slice().sort(function (x, y) { return x - y; }); if (!a.length) return null; var k = (a.length - 1) * q, f = Math.floor(k), c = Math.min(f + 1, a.length - 1); return a[f] + (a[c] - a[f]) * (k - f); }
    function redondo(v, paso) { return v == null ? null : Math.round(v / paso) * paso; }
    /* Metas a partir de los valores del trimestre (una lista por métrica). El crecimiento queda fijo: Destacado no pierde
       alumnos (0 %), Referente crece 5 % y Administrador 10 % contra el trimestre anterior. */
    function metasDesde(tipo, valores) {
        var m = {}, cortes = { alerta: 0.1, profesional: 0.25, destacado: 0.5, referente: 0.75, administrador: 0.9 };
        Object.keys(cortes).forEach(function (n) {
            var x = {};
            METRICAS[tipo].forEach(function (me) {
                if (me.id === "crecimiento") { if (n === "destacado") x.crecimiento = 0; if (n === "referente") x.crecimiento = 5; if (n === "administrador") x.crecimiento = 10; return; }
                var v = percentil(valores[me.id], cortes[n]); if (v == null) return;
                x[me.id] = me.id === "promedio" ? Math.round(v * 2) / 2 : redondo(v, 5);
            });
            m[n] = x;
        });
        return m;
    }
    function cumple(valor, meta) { var r = {}, ok = true; Object.keys(meta || {}).forEach(function (k) { var v = valor[k]; var bien = v != null && isFinite(v) && v >= meta[k]; r[k] = { meta: meta[k], valor: v, ok: bien, falta: bien || v == null ? 0 : meta[k] - v }; if (!bien) ok = false; }); return { ok: ok, detalle: r }; }
    /* El escalón que le corresponde por números (el más alto cuyas metas cumple todas) y si está en alerta. */
    function porNumeros(tipo, valor, metas) {
        var m = (metas && metas[tipo]) || METAS[tipo], alcanzado = "base";
        if (!valor) return { nivel: null, alerta: false };
        ESCALONES_META.forEach(function (n) { if (m[n] && cumple(valor, m[n]).ok && (n === "profesional" || alcanzado === ESCALONES_META[ESCALONES_META.indexOf(n) - 1])) alcanzado = n; });
        var al = m.alerta || {}, alerta = Object.keys(al).length > 0 && Object.keys(al).every(function (k) { return valor[k] != null && valor[k] < al[k]; });
        return { nivel: alcanzado, alerta: alerta };
    }
    /* Qué le falta para un escalón: [{nombre, falta, unidad, meta, valor}] solo de lo que no cumple. */
    function faltaPara(tipo, valor, metas, nivelId) {
        var m = ((metas && metas[tipo]) || METAS[tipo])[nivelId]; if (!m || !valor) return [];
        var c = cumple(valor, m).detalle;
        return METRICAS[tipo].filter(function (me) { return c[me.id] && !c[me.id].ok; }).map(function (me) { var d = c[me.id]; return { id: me.id, nombre: me.nombre, unidad: me.unidad, meta: d.meta, valor: d.valor, falta: me.id === "promedio" ? Math.round(d.falta * 10) / 10 : Math.ceil(d.falta) }; });
    }

    /* ---------- Entrenadores: cinco niveles con pago por hora ----------
       Los montos no están acá (el repositorio es público): Dirección los carga en Configurar (car_cfg/general, campo «hora»). */
    var NIVELES_HORA = ["base", "profesional", "destacado", "referente", "administrador"];
    function valorHora(cfg, id) { var v = Number(cfg && cfg.hora && cfg.hora[id]); return v > 0 ? v : null; }
    /* Puntaje de 0 a 100 hacia un nivel: promedio de sus metas (cada una llega como mucho a 100). 100 = cumple todas. */
    function puntaje(valor, cfg, nivelId) {
        var m = ((cfg && cfg.metas && cfg.metas.entrenador) || METAS.entrenador)[nivelId] || {};
        var ind = METRICAS.entrenador.filter(function (me) { return m[me.id] != null; }).map(function (me) {
            var meta = Number(m[me.id]), v = valor && valor[me.id] != null && isFinite(valor[me.id]) ? Number(valor[me.id]) : null, ok = v != null && v >= meta;
            /* Crecimiento: cada punto por debajo de la meta resta 3. Lo demás, proporcional a la meta. */
            var p = v == null ? null : ok ? 100 : Math.max(0, Math.min(99, Math.floor(me.id === "crecimiento" ? 100 - (meta - v) * 3 : meta > 0 ? v / meta * 100 : 0)));
            return { id: me.id, nombre: me.nombre, valor: v, meta: meta, ok: ok, puntos: p };
        });
        if (!valor || !ind.length || ind.every(function (x) { return x.valor == null; })) return { puntaje: null, indicadores: ind };
        return { puntaje: Math.floor(ind.reduce(function (s, x) { return s + (x.puntos || 0); }, 0) / ind.length), indicadores: ind };
    }
    /* Todo lo que muestra la pantalla del entrenador. persona null = todavía no lo ubicaron: se muestra desde la base. */
    function tableroEntrenador(persona, cfg) {
        var n = nivel(cfg, (persona && persona.nivel) || "base"), enMejora = n.orden < 0, i = NIVELES_HORA.indexOf(n.id);
        var sigId = enMejora ? "base" : i >= 0 ? NIVELES_HORA[i + 1] : null, sig = sigId ? nivel(cfg, sigId) : null, valor = (persona && persona.num) || null;
        var esc = NIVELES_HORA.map(function (id, k) {
            return { id: id, nivel: nivel(cfg, id), hora: valorHora(cfg, id), estado: enMejora ? (k === 0 ? "sigue" : "lejos") : k === i ? "actual" : k < i ? "logrado" : k === i + 1 ? "sigue" : "lejos" };
        }).reverse();
        return { nivel: n, enMejora: enMejora, siguiente: sig, hora: valorHora(cfg, enMejora ? "base" : n.id), horaSiguiente: sig ? valorHora(cfg, sig.id) : null, valor: valor,
            puntaje: sig ? puntaje(valor, cfg, sig.id).puntaje : null, escalera: esc };
    }

    /* Turnos del sistema -> { key_entrenador: ["Cristo · 06:00, 07:00 (lunes a viernes)", …] } */
    var DIAS_ORDEN = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"];
    function horariosPorEntrenador(turnos) {
        var m = {}, out = {};
        (turnos || []).forEach(function (t) {
            var k = t && t.key_entrenador; if (!k) return;
            var s = String(t.sucursal || "").trim(), h = String(t.hora_inicio || "").slice(0, 5), d = DIAS_ORDEN.indexOf(norm(t.dia_nombre)); if (d < 0 || !h) return;
            var o = ((m[k] = m[k] || {})[s] = m[k][s] || {}); (o[h] = o[h] || {})[d] = 1;
        });
        Object.keys(m).forEach(function (k) {
            out[k] = [];
            Object.keys(m[k]).sort().forEach(function (s) {
                var g = {}; Object.keys(m[k][s]).sort().forEach(function (h) { var ds = Object.keys(m[k][s][h]).map(Number).sort().join(""); (g[ds] = g[ds] || []).push(h); });
                Object.keys(g).forEach(function (ds) { var a = ds.split("").map(Number), seg = a.length > 2 && a[a.length - 1] - a[0] === a.length - 1; out[k].push(s + " · " + g[ds].join(", ") + " (" + (seg ? DIAS_ORDEN[a[0]] + " a " + DIAS_ORDEN[a[a.length - 1]] : a.map(function (x) { return DIAS_ORDEN[x]; }).join(", ")) + ")"); });
            });
        });
        return out;
    }
    /* El usuario que se llama igual (mismas palabras, en cualquier orden). Si hay más de uno, ninguno. */
    function usuarioDe(nombre, usuarios) {
        var f = function (t) { return norm(t).split(" ").sort().join(" "); }, n = f(nombre), l = (usuarios || []).filter(function (u) { return n && f(u.nombre) === n; });
        return l.length === 1 ? l[0] : null;
    }

    var API = { horariosPorEntrenador: horariosPorEntrenador, usuarioDe: usuarioDe, NIVELES_HORA: NIVELES_HORA, valorHora: valorHora, puntaje: puntaje, tableroEntrenador: tableroEntrenador, NIVELES: NIVELES, FALTAS: FALTAS, PUNTOS: PUNTOS, TIPOS: TIPOS, VENTANA_DIAS: VENTANA_DIAS, niveles: niveles, nivel: nivel, vecino: vecino, siguientePaso: siguientePaso, cotizacion: cotizacion, tendencia: tendencia, ancho: ancho, mediana: mediana, carta: carta, norm: norm, dias: dias, METRICAS: METRICAS, METAS: METAS, ESCALONES_META: ESCALONES_META, tipoPersona: tipoPersona, percentil: percentil, metasDesde: metasDesde, porNumeros: porNumeros, faltaPara: faltaPara, cumple: cumple };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.CARRERA = API;
})(this);
