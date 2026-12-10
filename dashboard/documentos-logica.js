/* Documentos por sucursal: lógica sin pantalla (carpetas, rutas, nombres, archivos). La pantalla está en documentos.js. */
(function (raiz) {
    "use strict";
    var SEDES = { bolivia: ["Cristo", "Sur", "Equipetrol", "Pirai", "Cusis", "Busch", "Mutualista", "Chonta", "Berea", "Santos Dumont", "Guaracachi"], paraguay: ["Multiplaza"] };
    var GENERAL = "General";            // documentos que son de toda la empresa, no de una sucursal
    var MAX_ARCHIVO = 5 * 1024 * 1024;  // 5 MB (se guarda partido dentro de Firestore, igual que los currículums)
    var TAM_PARTE = 700000;
    var TIPOS = {
        "application/pdf": "PDF", "image/jpeg": "Foto", "image/png": "Foto", "text/plain": "Texto", "text/csv": "Planilla",
        "application/msword": "Word", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
        "application/vnd.ms-excel": "Excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel",
        "application/vnd.ms-powerpoint": "PowerPoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PowerPoint"
    };
    var llano = function (s) { return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); };

    /* Nombre de carpeta: sin barras, sin puntos al inicio, hasta 60 letras. Devuelve "" si no sirve. */
    function nombreCarpeta(t) {
        var n = String(t == null ? "" : t).replace(/[\\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "").slice(0, 60).trim();
        return n.length >= 2 ? n : "";
    }
    /* Id seguro para el documento de una sucursal (sin tildes ni espacios). */
    function idSucursal(nombre) { return llano(nombre).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40); }
    function archivoValido(a) {
        if (!a) return "Elegí un archivo.";
        if (!a.size) return "El archivo está vacío.";
        if (a.size > MAX_ARCHIVO) return "«" + a.name + "» pesa más de 5 MB. Guardalo más liviano (por ejemplo PDF comprimido) y subilo de nuevo.";
        if (!TIPOS[a.type]) return "«" + a.name + "»: solo se pueden guardar PDF, Word, Excel, PowerPoint, fotos (JPG/PNG) y texto.";
        return "";
    }
    function partir(texto, tam) { var out = [], t = tam || TAM_PARTE; for (var i = 0; i < texto.length; i += t) out.push(texto.slice(i, i + t)); return out; }
    function tamano(n) { n = Number(n) || 0; return n >= 1048576 ? (n / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(n / 1024)) + " KB"; }

    /* Carpetas de una sucursal que están dentro de `padre` ("" = la raíz), por nombre. */
    function hijas(carpetas, sucursal, padre) {
        return (carpetas || []).filter(function (c) { return c.sucursal === sucursal && (c.padre || "") === (padre || ""); })
            .sort(function (a, b) { return llano(a.nombre).localeCompare(llano(b.nombre)); });
    }
    function archivosDe(archivos, sucursal, carpeta) {
        return (archivos || []).filter(function (a) { return a.sucursal === sucursal && (a.carpeta || "") === (carpeta || ""); })
            .sort(function (a, b) { return llano(a.nombre).localeCompare(llano(b.nombre)); });
    }
    /* Camino desde la raíz hasta la carpeta (para las migas de pan). Corta si hay un ciclo. */
    function ruta(carpetas, id) {
        var por = {}, out = [], vistos = {};
        (carpetas || []).forEach(function (c) { por[c.key] = c; });
        while (id && por[id] && !vistos[id]) { vistos[id] = 1; out.unshift(por[id]); id = por[id].padre || ""; }
        return out;
    }
    /* ¿Se puede borrar la carpeta? Solo si está vacía (ni subcarpetas ni archivos). */
    function vacia(carpetas, archivos, id) {
        return !(carpetas || []).some(function (c) { return c.padre === id; }) && !(archivos || []).some(function (a) { return a.carpeta === id; });
    }
    /* Cuántos archivos hay en la sucursal (para mostrarlo en la tarjeta). */
    function cuenta(archivos, sucursal) { return (archivos || []).filter(function (a) { return a.sucursal === sucursal; }).length; }
    /* Búsqueda por nombre dentro de una sucursal, sin tildes. */
    function buscar(archivos, sucursal, texto) {
        var q = llano(texto).split(" ").filter(Boolean);
        return (archivos || []).filter(function (a) { return a.sucursal === sucursal && q.every(function (w) { return llano(a.nombre).indexOf(w) >= 0; }); });
    }
    var API = { SEDES: SEDES, GENERAL: GENERAL, MAX_ARCHIVO: MAX_ARCHIVO, TAM_PARTE: TAM_PARTE, TIPOS: TIPOS, llano: llano, nombreCarpeta: nombreCarpeta, idSucursal: idSucursal,
        archivoValido: archivoValido, partir: partir, tamano: tamano, hijas: hijas, archivosDe: archivosDe, ruta: ruta, vacia: vacia, cuenta: cuenta, buscar: buscar };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.DocumentosLogica = API;
})(typeof window !== "undefined" ? window : globalThis);
