/* Reclutamiento · lógica pura (sin navegador ni Firestore): catálogos, búsqueda y filtros de perfiles, partes del
   archivo del currículum. La usan reclutamiento.js y las pruebas (pruebas/reclutamiento.test.js). */
(function (raiz) {
    "use strict";

    var CARGOS = { entrenador: "Entrenador", atc: "Atención al cliente / caja", ventas: "Ventas", supervisor: "Supervisor", administracion: "Administración / contabilidad",
        marketing: "Marketing y redes", mantenimiento: "Limpieza y mantenimiento", sistemas: "Sistemas", otro: "Otro" };
    var ESTADOS = { nuevo: ["Nuevo", "warn"], preseleccion: ["Preseleccionado", ""], entrevista: ["En entrevista", ""], oferta: ["Con oferta", ""],
        contratado: ["Contratado", "ok"], reserva: ["En reserva", ""], descartado: ["Descartado", "bad"] };
    var EN_PROCESO = ["nuevo", "preseleccion", "entrevista", "oferta"];
    var ESTUDIOS = { secundaria: "Secundaria", tecnico: "Técnico", universitario_curso: "Universitario en curso", universitario: "Universitario titulado", posgrado: "Posgrado" };
    var ORDEN_ESTUDIOS = ["secundaria", "tecnico", "universitario_curso", "universitario", "posgrado"];
    var DISPONIBILIDAD = { completo: "Tiempo completo", manana: "Mañana", tarde: "Tarde", noche: "Noche", fines: "Fines de semana" };
    var FUENTES = { referido: "Referido del personal", redes: "Redes sociales", bolsa: "Bolsa de trabajo", presencial: "Dejó su CV en una sucursal", web: "Página web", otro: "Otro" };
    var TIPOS_CV = { "application/pdf": "pdf", "application/msword": "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx", "image/jpeg": "jpg", "image/png": "png" };
    var MAX_CV = 5 * 1024 * 1024;      // 5 MB por currículum
    var TAM_PARTE = 700000;            // letras por parte (cada parte es un documento de Firestore; límite 1 MiB)

    /* Minúsculas y sin tildes, para que «Jose» encuentre «José». */
    function llano(s) { return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim(); }
    function num(v) { var n = parseFloat(String(v == null ? "" : v).replace(",", ".")); return isFinite(n) ? n : 0; }
    /* «barra, primeros auxilios; Excel» → ["barra", "primeros auxilios", "Excel"] (sin repetir, hasta 20). */
    function etiquetas(texto) {
        var vistos = {}, out = [];
        String(texto || "").split(/[,;\n]/).forEach(function (t) {
            var x = t.replace(/\s+/g, " ").trim().slice(0, 40), k = llano(x);
            if (k && !vistos[k] && out.length < 20) { vistos[k] = 1; out.push(x); }
        });
        return out;
    }
    /* Todo lo que se puede buscar de un perfil, en un solo texto llano. */
    function textoDe(c) {
        return llano([c.nombre, c.telefono, c.correo, c.ciudad, CARGOS[c.cargo] || c.cargo, c.cargo_otro, (c.habilidades || []).join(" "), c.experiencia, c.notas,
            ESTUDIOS[c.estudios], c.carrera, c.colegio, c.universidad, c.sucursal, FUENTES[c.fuente], c.referido_por].join(" "));
    }
    /* Filtra y ordena. Todas las palabras buscadas tienen que estar (en cualquier orden). f: { texto, cargo, estado,
       ciudad, colegio, universidad, exp_min, estudios_min, disponibilidad, calif_min, con_cv, orden }. estado «proceso» = los que siguen en carrera. */
    function filtrar(lista, f) {
        f = f || {};
        var palabras = llano(f.texto).split(" ").filter(Boolean), ciudad = llano(f.ciudad), colegio = llano(f.colegio), universidad = llano(f.universidad);
        var expMin = num(f.exp_min), califMin = num(f.calif_min), estMin = ORDEN_ESTUDIOS.indexOf(f.estudios_min);
        var out = (lista || []).filter(function (c) {
            if (f.cargo && c.cargo !== f.cargo) return false;
            if (f.estado === "proceso") { if (EN_PROCESO.indexOf(c.estado) < 0) return false; }
            else if (f.estado && c.estado !== f.estado) return false;
            if (ciudad && llano(c.ciudad).indexOf(ciudad) < 0) return false;
            if (colegio && llano(c.colegio).indexOf(colegio) < 0) return false;
            if (universidad && llano(c.universidad).indexOf(universidad) < 0) return false;
            if (expMin && num(c.experiencia_anios) < expMin) return false;
            if (estMin >= 0 && ORDEN_ESTUDIOS.indexOf(c.estudios) < estMin) return false;
            if (f.disponibilidad && (c.disponibilidad || []).indexOf(f.disponibilidad) < 0) return false;
            if (califMin && num(c.calificacion) < califMin) return false;
            if (f.con_cv && !(c.cv && c.cv.partes)) return false;
            if (palabras.length) { var t = textoDe(c); if (!palabras.every(function (p) { return t.indexOf(p) >= 0; })) return false; }
            return true;
        });
        var ms = function (c) { return c._ms || 0; };
        var orden = f.orden || "reciente";
        return out.sort(function (a, b) {
            if (orden === "calificacion") return num(b.calificacion) - num(a.calificacion) || ms(b) - ms(a);
            if (orden === "experiencia") return num(b.experiencia_anios) - num(a.experiencia_anios) || ms(b) - ms(a);
            if (orden === "nombre") return llano(a.nombre).localeCompare(llano(b.nombre));
            return ms(b) - ms(a);
        });
    }
    /* Cuántos hay en cada estado (para el embudo) y cuántos entraron en los últimos «dias». */
    function resumen(lista, ahoraMs, dias) {
        var r = { total: 0, proceso: 0, nuevos: 0, por: {} }, desde = (ahoraMs || 0) - (dias || 7) * 86400000;
        Object.keys(ESTADOS).forEach(function (e) { r.por[e] = 0; });
        (lista || []).forEach(function (c) {
            r.total++; if (r.por[c.estado] != null) r.por[c.estado]++;
            if (EN_PROCESO.indexOf(c.estado) >= 0) r.proceso++;
            if ((c._ms || 0) >= desde) r.nuevos++;
        });
        return r;
    }
    /* El mismo teléfono o correo ya cargado (para avisar antes de duplicar). */
    function duplicado(lista, c, propio) {
        var tel = String(c.telefono || "").replace(/\D/g, "").slice(-8), mail = llano(c.correo);
        return (lista || []).filter(function (x) {
            if (propio && x.key === propio) return false;
            return (tel.length >= 7 && String(x.telefono || "").replace(/\D/g, "").slice(-8) === tel) || (mail && llano(x.correo) === mail);
        })[0] || null;
    }
    /* Parte un texto largo (el archivo en base64) en trozos que entran en un documento. */
    function partir(texto, tam) {
        var out = [], t = tam || TAM_PARTE;
        for (var i = 0; i < texto.length; i += t) out.push(texto.slice(i, i + t));
        return out;
    }
    /* Colegios o universidades ya cargados, sin repetir (para sugerirlos al escribir y que todos los nombren igual). */
    function distintos(lista, campo) {
        var vistos = {}, out = [];
        (lista || []).forEach(function (c) { var x = String(c[campo] || "").replace(/\s+/g, " ").trim(), k = llano(x); if (k && !vistos[k]) { vistos[k] = 1; out.push(x); } });
        return out.sort(function (a, b) { return llano(a).localeCompare(llano(b)); });
    }
    function archivoValido(a) {
        if (!a) return "Elegí un archivo.";
        if (!TIPOS_CV[a.type]) return "El currículum tiene que ser PDF, Word (.doc o .docx) o una foto (JPG o PNG).";
        if (a.size > MAX_CV) return "El archivo pesa más de 5 MB. Guardalo en PDF más liviano o sacale páginas.";
        if (!a.size) return "El archivo está vacío.";
        return "";
    }

    var API = { CARGOS: CARGOS, ESTADOS: ESTADOS, EN_PROCESO: EN_PROCESO, ESTUDIOS: ESTUDIOS, ORDEN_ESTUDIOS: ORDEN_ESTUDIOS, DISPONIBILIDAD: DISPONIBILIDAD, FUENTES: FUENTES,
        TIPOS_CV: TIPOS_CV, MAX_CV: MAX_CV, TAM_PARTE: TAM_PARTE, llano: llano, num: num, etiquetas: etiquetas, textoDe: textoDe, filtrar: filtrar, resumen: resumen,
        duplicado: duplicado, distintos: distintos, partir: partir, archivoValido: archivoValido };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.ReclutamientoLogica = API;
})(typeof window !== "undefined" ? window : this);
