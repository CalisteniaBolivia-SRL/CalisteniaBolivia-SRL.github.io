/* =====================================================================================================
   Portal · buscador de módulos (pedido del director, 29/12/2026). Igual en Bolivia, Paraguay y Hybrid.
   Busca SOLO entre lo que la persona ya puede ver (la misma lista con la que se arman las tarjetas): no abre
   permisos ni consulta datos. Entiende sin acentos, en plural o singular, con una letra mal y con las palabras
   de todos los días (PALABRAS). Atajos: «/» o Ctrl+K para ir, flechas, Enter y Escape.
   Módulo nuevo: aparece solo; si la gente lo llama de otra forma, sumar esas palabras acá.
   ===================================================================================================== */
(function () {
    "use strict";
    var PALABRAS = {
        ejecutiva: "resumen general dueño", ingresos: "plata dinero facturacion ventas caja cierre semanal mensual hoy", sedes: "sucursales gimnasios comparar",
        ingresos_anio: "ventas anual mensual plata", puntos: "alquiler servicios basicos luz agua sueldos planilla proveedores egresos gastos costos prestamos deudas crowdfunding bancos creditos finiquito cuentas por pagar",
        proyectado: "proyeccion futuro egresos gastos costos deuda crowdfunding historial", plan_expansion: "crecer precio inversion", construir_vender: "obra civil construccion kit equipos nuevas",
        migracion_franquicia: "vender sucursales deuda", franquicias: "regalia franquiciado contrato", vender_franquicias: "crecer nuevas", mercado_interno: "clientes edad genero plan",
        gps_zonas: "mapa ruta recorrido navegador waze local alquiler avenida radio auto carplay", estudio_mercado: "paises impuestos america", direccion: "semaforo alertas proyeccion", administracion: "cajas molinetes comisiones turnos", contabilidad: "banco nit impuestos facturas precios convenios",
        debito: "tarjeta cuotas rechazados planes web cobro", conciliacion: "banco extracto transferencias", supervision: "zona reemplazos supervisor", ruta: "visitas supervisor recorrido", tracker: "gps mapa supervisor",
        ubicacion: "gps mapa jornada marcar entrada", clientes_app: "mapa calor aplicacion", muro_pcs: "pantallas video wall television", camaras_sucursales: "grabador dvr video", robos: "seguridad alertas camaras",
        computadoras: "pc control remoto", entrenando: "quien esta en clase foto asistencia", records: "marcas tele", automatizaciones: "robot automatico cierre renovaciones", equipo: "chat mensajes personal",
        tareas: "pendientes administracion", cobros_qr: "pago codigo banco", mantenimiento: "fallas arreglos limpieza checklist", crm: "clientes contactos embudo correo masivo conversaciones reclamos whatsapp", marketing: "campañas paquetes ventas",
        publicidad: "facebook instagram meta anuncios leads", promociones: "descuentos ofertas", meta: "objetivo velocimetro ventas", redes: "instagram facebook tiktok publicaciones calendario", creativo: "diseño imagenes videos ia flyer",
        virales: "guion videos tiktok", legajos: "contratos carnet empleados personal documentos garantia", rendimiento: "personal empleados puntaje medidor", carrera: "piramide niveles ascenso sueldo personal", mi_entrenamiento: "clase hoy premios entrenador",
        plan_clases: "horarios entrenadores clases head coach", mi_carrera: "sueldo nivel ganar", rrhh: "personal empleados entrenadores cajeros sueldos", huellero: "huella ingreso lector entrada", cotizaciones: "propuestas servisofts sistema",
        documentos: "archivos carpetas papeles contratos", reclutamiento: "curriculum cv contratar postulantes", memos: "llamada de atencion falta sancion", pantallas: "tele television carteleria", denuncias: "acoso maltrato anonima",
        sugerencias: "quejas felicitaciones reclamos", app_prueba: "aplicacion celular", reportes: "auditoria traspasos convenios eliminados", embajadores: "referidos codigo premios mis ganancias", ref_ventas: "referidos llamar",
        snacks: "stock inventario productos bebidas compras", jefe_atc: "atencion al cliente comisiones listas equipo", atc: "llamar whatsapp lista comision vender", escuela_ventas: "capacitacion aprender precios manual", legal: "contratos licencias juicios permisos abogado",
        asistente: "jarvis voz preguntar", m_asistente: "jarvis voz preguntar"
    };
    var VACIAS = { de: 1, del: 1, la: 1, el: 1, los: 1, las: 1, en: 1, y: 1, a: 1, por: 1, para: 1, con: 1, un: 1, una: 1, al: 1 };
    function normal(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
    function partes(t) { var n = normal(t); return n ? n.split(" ") : []; }
    function raiz(p) { return p.length > 5 && /[^aeiou]es$/.test(p) ? p.slice(0, -2) : p.length > 3 && /s$/.test(p) ? p.slice(0, -1) : p; }
    /* Una sola letra cambiada, de más, de menos o dos dadas vuelta. */
    function casi(a, b) {
        if (Math.abs(a.length - b.length) > 1) return false;
        var i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
        return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) ||
            (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
    }
    /* items: [{ nombre, det, extra }] en el orden del portal. Devuelve los que tienen TODAS las palabras, el más parecido primero. */
    function buscar(items, texto) {
        var ps = partes(texto), utiles = ps.filter(function (p) { return !VACIAS[p]; }); if (utiles.length) ps = utiles;
        if (!ps.length) return [];
        var frase = normal(texto);
        function vuelta(conError) {
            var out = [];
            items.forEach(function (it, i) {
                var campos = [[partes(it.nombre), 100], [partes(it.extra), 40], [partes(it.det), 20]], total = 0;
                var todas = ps.every(function (p) {
                    var r = raiz(p), mejor = 0;
                    campos.forEach(function (c) { c[0].forEach(function (w) {
                        var v = w === p ? c[1] + 10 : w.indexOf(r) === 0 ? c[1] : conError && p.length >= 4 && (casi(p, w) || casi(r, raiz(w))) ? c[1] / 2 : 0;
                        if (v > mejor) mejor = v;
                    }); });
                    total += mejor; return mejor > 0;
                });
                if (!todas) return;
                var n = normal(it.nombre); if (n === frase) total += 300; else if (n.indexOf(frase) === 0) total += 60;
                out.push({ it: it, v: total, i: i });
            });
            return out.sort(function (a, b) { return b.v - a.v || a.i - b.i; }).map(function (x) { return x.it; });
        }
        var r = vuelta(false); return r.length ? r : vuelta(true);
    }

    /* De la lista permitida (CM_MODULOS.filtrar) a renglones para buscar. */
    function renglones(F) {
        var M = window.CM_MODULOS, dir = F.perms.indexOf("direccion") >= 0 || F.perms.indexOf("todo") >= 0, hay = {};
        F.tabs.forEach(function (m) { hay[m.id] = 1; });
        var pos = function (m) { var i = M.ORDEN.indexOf(m.id); return i < 0 ? 999 : i; };
        var tabs = F.tabs.filter(function (m) { return m.id !== "ubicacion" || dir; }).slice().sort(function (a, b) { return pos(a) - pos(b); });
        return tabs.concat(F.pant).map(function (m) {
            var p = M.adentroDe(m.id), sin = !m.propio && (F.pais === "hybrid" || (F.pais === "paraguay" && !m.datosPY));
            return { nombre: m.nombre, det: M.CORTO[m.id] || m.rol || m.que || "", extra: PALABRAS[m.id] || "", href: m.href(F.pais), externo: !!m.externo,
                donde: m.tipo === "pantalla" ? "Muro" : p && hay[p.id] ? p.nombre : "", aviso: sin ? "Falta conectar los datos de " + M.PAISES[F.pais] : "" };
        });
    }

    function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
    var MAX = 8, cajas = {};
    function armar(pais) {
        var main = document.getElementById(pais === "paraguay" ? "portal-py" : pais === "hybrid" ? "portal-hy" : "portal"), hero = main && main.querySelector(".cm-hero");
        if (!hero) return null;
        var id = "pb-" + pais, c = { items: [], vista: [], sel: 0, main: main };
        c.caja = el("div", "pb"); c.caja.setAttribute("role", "search");
        var inp = c.inp = el("input", "pb-campo"); inp.type = "search"; inp.id = id; inp.autocomplete = "off"; inp.spellcheck = false; inp.placeholder = "Buscar un módulo: ventas, sueldos, contratos…";
        [["aria-label", "Buscar un módulo"], ["role", "combobox"], ["aria-autocomplete", "list"], ["aria-expanded", "false"], ["aria-controls", id + "-lista"], ["enterkeyhint", "go"]].forEach(function (a) { inp.setAttribute(a[0], a[1]); });
        var ul = el("div", "pb-lista"); ul.id = id + "-lista"; ul.setAttribute("role", "listbox"); ul.setAttribute("aria-label", "Módulos encontrados"); ul.hidden = true;
        function marcar(n) {
            c.sel = n;
            Array.prototype.forEach.call(ul.querySelectorAll("a"), function (a, i) { a.classList.toggle("is-on", i === n); a.setAttribute("aria-selected", i === n ? "true" : "false"); if (i === n) { inp.setAttribute("aria-activedescendant", a.id); a.scrollIntoView({ block: "nearest" }); } });
        }
        function cerrar() { ul.hidden = true; inp.setAttribute("aria-expanded", "false"); inp.removeAttribute("aria-activedescendant"); }
        c.ver = function () {
            ul.textContent = ""; if (!normal(inp.value)) return cerrar();
            var extra = [{ nombre: "Manual", det: "Cómo se usa cada tablero", extra: "ayuda instrucciones", href: "manual.html" }];
            [["nav-modulos", "Módulos", "Qué se ve en cada país", "modulos.html"], ["nav-roles", "Roles", "Qué módulos ve cada rol", "roles.html"]].forEach(function (x) { var n = document.getElementById(x[0]); if (n && !n.hidden) extra.push({ nombre: x[1], det: x[2], extra: "permisos accesos usuarios", href: x[3] }); });
            c.vista = buscar(c.items.concat(extra), inp.value).slice(0, MAX);
            c.vista.forEach(function (it, i) {
                var a = el("a", "pb-item"); a.id = id + "-" + i; a.href = it.href; a.setAttribute("role", "option"); a.tabIndex = -1; if (it.externo) { a.target = "_blank"; a.rel = "noopener"; }
                var t = el("span", "pb-nombre", it.nombre); if (it.donde) t.appendChild(el("small", "", "en " + it.donde)); a.appendChild(t);
                a.appendChild(el("span", "pb-det", it.aviso || it.det)); ul.appendChild(a);
            });
            if (!c.vista.length) { var v = el("p", "pb-nada", "No hay ningún módulo tuyo con «" + inp.value.trim() + "». Probá con otra palabra."); v.setAttribute("role", "status"); ul.appendChild(v); }
            ul.hidden = false; inp.setAttribute("aria-expanded", "true"); if (c.vista.length) marcar(0);
        };
        inp.addEventListener("input", c.ver); inp.addEventListener("focus", c.ver);
        inp.addEventListener("keydown", function (e) {
            var n = c.vista.length;
            if (e.key === "Escape") { e.preventDefault(); if (ul.hidden) inp.value = ""; cerrar(); return; }
            if (ul.hidden || !n) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); marcar((c.sel + (e.key === "ArrowDown" ? 1 : n - 1)) % n); }
            else if (e.key === "Enter") { e.preventDefault(); ul.querySelectorAll("a")[c.sel].click(); }
        });
        document.addEventListener("pointerdown", function (e) { if (!c.caja.contains(e.target)) cerrar(); });
        c.caja.appendChild(inp); c.caja.appendChild(ul); hero.parentNode.insertBefore(c.caja, hero.nextSibling);
        return c;
    }
    /* La llama acceso.js cada vez que arma el portal de un país, con lo que esa persona puede ver. */
    function poner(pais, F) {
        var c = cajas[pais] || (cajas[pais] = armar(pais)); if (!c) return;
        c.items = renglones(F); c.caja.hidden = !c.items.length;
        if (document.activeElement === c.inp) c.ver();
    }
    if (document.addEventListener) document.addEventListener("keydown", function (e) {
        var k = (e.ctrlKey || e.metaKey) && !e.altKey && String(e.key).toLowerCase() === "k", t = e.target;
        if (!k && (e.key !== "/" || e.ctrlKey || e.metaKey || (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)))) return;
        var c = Object.keys(cajas).map(function (p) { return cajas[p]; }).filter(function (x) { return x && !x.main.hidden && !x.caja.hidden; })[0]; if (!c) return;
        e.preventDefault(); c.inp.focus(); c.inp.select();
    });
    window.CM_BUSCAR = { poner: poner, buscar: buscar, renglones: renglones, PALABRAS: PALABRAS };
})();
