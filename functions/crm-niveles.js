/* CRM · niveles por sección: Lectura (1), Operar (2) y Total (3). El mismo archivo está en functions/ y en dashboard/ (una prueba verifica que sean iguales).
   Dirección los elige en roles.html y quedan en cm_rol_cfg/<rol>.niveles = { sección: "lectura" | "operar" }. Lo que no se eligió es Total, como siempre.
   La sesión los lleva en el token, cortos: niv (Bolivia) y niv_py (Paraguay), por ejemplo { ve: 1 }. Los aplican firestore.rules y las funciones;
   la pantalla solo los muestra. «mods»: los módulos que dan esa sección; un rol opina de una sección solo si le da alguno de esos módulos. */
(function (raiz) {
    "use strict";
    var SECCIONES = [
        { id: "contactos", k: "co", nombre: "Contactos", mods: ["jefe_atc", "atc", "ref_ventas"], operar: "Anota si el cliente acepta que le escriban", total: "También revisa los posibles repetidos" },
        { id: "ventas", k: "ve", nombre: "Ventas", mods: ["ref_ventas", "publicidad", "jefe_atc", "atc"], operar: "Toma interesados, los mueve de etapa y confirma pagos de referidos", total: "También asigna interesados y cambia la oferta y los porcentajes" },
        { id: "marketing", k: "ma", nombre: "Marketing", mods: ["marketing", "publicidad", "promociones", "redes", "creativo", "virales"], operar: "Crea piezas, cruza ventas con anuncios y arma campañas", total: "También conecta la publicidad y cambia el tipo de cambio" },
        { id: "atencion", k: "at", nombre: "Atención al cliente", mods: ["jefe_atc", "atc", "sugerencias"], operar: "Registra contactos, trabaja su lista y resuelve reclamos y sugerencias", total: "También arma y reparte listas, metas, guiones, campañas y pagos" },
        { id: "conversaciones", k: "cv", nombre: "Conversaciones", mods: ["redes"], operar: "Responde mensajes y comentarios", total: "También conecta cuentas y cambia los ajustes" },
        { id: "tareas", k: "ta", nombre: "Tareas de Administración", mods: ["tareas"], operar: "Edita, anota y marca como hechas", total: "También crea tareas nuevas" },
        { id: "automatizaciones", k: "au", nombre: "Automatizaciones", mods: ["automatizaciones"], operar: "Envía recordatorios y cierra pendientes", total: "Igual que Operar (la configuración es de Dirección)" },
        { id: "cobros", k: "cb", nombre: "Cobros", mods: ["debito", "cobros_qr", "jefe_atc"], operar: "Arma y sigue propuestas para empresas", total: "También cambia quién las lleva, reabre las cerradas y carga los QR de cobro" },
        { id: "reportes", k: "re", nombre: "Reportes", mods: ["meta", "rendimiento", "m_ventas_atc", "m_retencion"], operar: "Igual que Lectura", total: "Cambia la meta del mes" }
    ];
    var NIVELES = { lectura: 1, operar: 2, total: 3 }, NOMBRES = { 1: "Lectura", 2: "Operar", 3: "Total" }, por = {};
    SECCIONES.forEach(function (s) { por[s.id] = s; });
    function tiene(s, modulos) { return s.mods.some(function (m) { return (modulos || []).indexOf(m) >= 0; }); }
    /* roles: [{ modulos, niveles }] ya configurados de una persona en un país → { ve: 1, … }, solo lo que no es Total. Con varios roles vale el más alto. */
    function deRoles(roles) {
        var o = {};
        SECCIONES.forEach(function (s) {
            var l = (roles || []).filter(function (r) { return tiene(s, r.modulos); }).map(function (r) { return NIVELES[(r.niveles || {})[s.id]] || 3; });
            var n = l.length ? Math.max.apply(null, l) : 3;
            if (n < 3) o[s.k] = n;
        });
        return o;
    }
    /* Nivel de una sesión (token verificado) en una sección. */
    function de(token, pais, id) { var m = (token || {})[pais === "paraguay" ? "niv_py" : "niv"] || {}, n = Number(m[por[id].k]); return n === 1 || n === 2 ? n : 3; }
    /* Lo que se guarda del formulario: solo secciones que el rol ve y que no son Total. */
    function limpiar(niveles, modulos) {
        var o = {}; SECCIONES.forEach(function (s) { var v = (niveles || {})[s.id]; if ((v === "lectura" || v === "operar") && tiene(s, modulos)) o[s.id] = v; }); return o;
    }
    var api = { SECCIONES: SECCIONES, NIVELES: NIVELES, NOMBRES: NOMBRES, por: por, tiene: tiene, deRoles: deRoles, de: de, limpiar: limpiar };
    if (typeof module !== "undefined" && module.exports) module.exports = api; else raiz.CRM_NIV = api;
})(typeof window !== "undefined" ? window : this);
