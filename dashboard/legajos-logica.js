/* =====================================================================================================
   Legajos del personal · cálculo (sin pantalla; se prueba en pruebas/legajos.test.js).
   - Tipos de documento del legajo y lo que se le pide a cada trabajador (con la garantía: boleta de pago O pagaré).
   - Estado de cada requisito: verificado, por verificar, rechazado o falta.
   - Personal agrupado por sus roles del ERP (entrenadores primero); quien tiene dos roles sale en los dos.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var DOCS = [
        { id: "hoja_vida", nombre: "Hoja de vida", grupo: "Hoja de vida" },
        { id: "contrato_servicio", nombre: "Contrato por servicio", grupo: "Contrato por servicio" },
        { id: "carnet", nombre: "Carnet de identidad", grupo: "Documentos" },
        { id: "factura", nombre: "Factura", grupo: "Documentos" },
        { id: "ubicacion", nombre: "Ubicación GPS (mapa)", grupo: "Documentos", enlace: true },
        { id: "garantia_boleta", nombre: "Boleta de pago", grupo: "Garantía" },
        { id: "garantia_pagare", nombre: "Pagaré", grupo: "Garantía" },
        { id: "antecedentes", nombre: "Antecedentes penales", grupo: "Antecedentes penales" }
    ];
    var GRUPOS = ["Hoja de vida", "Contrato por servicio", "Documentos", "Garantía", "Antecedentes penales"];
    /* Lo que se le pide a cada trabajador: cada fila se cumple con cualquiera de sus tipos. */
    var REQUISITOS = [
        { id: "hoja_vida", nombre: "Hoja de vida", tipos: ["hoja_vida"] },
        { id: "contrato_servicio", nombre: "Contrato por servicio", tipos: ["contrato_servicio"] },
        { id: "carnet", nombre: "Carnet", tipos: ["carnet"] },
        { id: "factura", nombre: "Factura", tipos: ["factura"] },
        { id: "ubicacion", nombre: "Ubicación GPS", tipos: ["ubicacion"] },
        { id: "garantia", nombre: "Garantía (boleta de pago o pagaré)", tipos: ["garantia_boleta", "garantia_pagare"] },
        { id: "antecedentes", nombre: "Antecedentes penales", tipos: ["antecedentes"] }
    ];
    var ESTADOS = ["pendiente", "verificado", "rechazado"];

    function llano(s) { return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
    function docDe(id) { return DOCS.filter(function (d) { return d.id === id; })[0] || null; }

    /* Vencido: tiene fecha de vencimiento y ya pasó. */
    function vencido(d, hoy) { return !!(d && d.vence && String(d.vence).slice(0, 10) < String(hoy).slice(0, 10)); }

    /* Estado de cada requisito para los documentos de una persona. */
    function estadoPersona(docs, hoy) {
        var l = docs || [], req = REQUISITOS.map(function (r) {
            var mios = l.filter(function (d) { return r.tipos.indexOf(d.tipo) >= 0; });
            var vig = mios.filter(function (d) { return !vencido(d, hoy); });
            var e = vig.some(function (d) { return d.estado === "verificado"; }) ? "verificado"
                : vig.some(function (d) { return !d.estado || d.estado === "pendiente"; }) ? "pendiente"
                : mios.some(function (d) { return vencido(d, hoy); }) ? "vencido"
                : mios.length ? "rechazado" : "falta";
            return { id: r.id, nombre: r.nombre, estado: e, n: mios.length };
        });
        var ok = req.filter(function (r) { return r.estado === "verificado"; }).length;
        var porVerificar = req.filter(function (r) { return r.estado === "pendiente"; }).length;
        return { requisitos: req, ok: ok, total: REQUISITOS.length, porVerificar: porVerificar, completo: ok === REQUISITOS.length,
            faltan: req.filter(function (r) { return r.estado === "falta" || r.estado === "rechazado" || r.estado === "vencido"; }).map(function (r) { return r.nombre; }) };
    }

    function esEntrenador(rol) { return /entrenador|instructor|coach|profe/.test(llano(rol)); }
    /* Personas del país agrupadas por rol: [{ rol, personas: [...] }], entrenadores primero, «Sin rol» al final. */
    function porRol(personas, pais) {
        var g = {}, campo = pais === "paraguay" ? "roles_py" : "roles_bo", en = pais === "paraguay" ? "en_py" : "en_bo";
        (personas || []).forEach(function (p) {
            var roles = (p[campo] || []).filter(Boolean);
            if (!p[en] && !roles.length) return;
            (roles.length ? roles : ["Sin rol"]).forEach(function (r) { (g[r] = g[r] || []).push(p); });
        });
        return Object.keys(g).sort(function (a, b) {
            var x = a === "Sin rol" ? 2 : esEntrenador(a) ? 0 : 1, y = b === "Sin rol" ? 2 : esEntrenador(b) ? 0 : 1;
            return x - y || llano(a).localeCompare(llano(b));
        }).map(function (r) { return { rol: r, personas: g[r].slice().sort(function (a, b) { return llano(a.nombre).localeCompare(llano(b.nombre)); }) }; });
    }
    function buscar(grupos, texto) {
        var q = llano(texto).split(" ").filter(Boolean); if (!q.length) return grupos;
        return grupos.map(function (g) {
            var rolOk = q.every(function (w) { return llano(g.rol).indexOf(w) >= 0; });
            return { rol: g.rol, personas: rolOk ? g.personas : g.personas.filter(function (p) { var t = llano([p.nombre, p.usuario, p.ci].join(" ")); return q.every(function (w) { return t.indexOf(w) >= 0; }); }) };
        }).filter(function (g) { return g.personas.length; });
    }
    /* Ubicación: enlace de Google Maps (https) o coordenadas «lat, lng» → enlace al mapa. "" si no sirve. */
    function enlaceMapa(t) {
        var s = String(t == null ? "" : t).trim(), m = /^(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(s);
        if (m) { var la = +m[1], lo = +m[2]; if (Math.abs(la) <= 90 && Math.abs(lo) <= 180) return "https://www.google.com/maps?q=" + la + "," + lo; return ""; }
        if (/^https:\/\/([a-z0-9-]+\.)*(google\.[a-z.]+|goo\.gl|maps\.app\.goo\.gl|waze\.com|openstreetmap\.org)\//i.test(s) && s.length <= 500 && !/\s/.test(s)) return s;
        return "";
    }

    var API = { DOCS: DOCS, GRUPOS: GRUPOS, REQUISITOS: REQUISITOS, ESTADOS: ESTADOS, llano: llano, docDe: docDe, vencido: vencido, estadoPersona: estadoPersona, esEntrenador: esEntrenador, porRol: porRol, buscar: buscar, enlaceMapa: enlaceMapa };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    raiz.LEGAJOS = API;
})(typeof window !== "undefined" ? window : globalThis);
