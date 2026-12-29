/* Comercial y Atención al Cliente.
   Ingreso: usuario y contraseña del ERP (portal). Perfiles según los permisos de /centro_mando del ERP:
   - "jefe_atc" = Jefe de ATC (master, el de Eliana): dirige a los ATC,
     les asigna sucursales y clientes, deja tareas y guiones, ve resultados y comisiones, y la pestaña
     «Atención y retención» (tablero de Atención al Cliente embebido).
   - "atc" = cada ATC de sucursal (22, dos por sucursal): su CRM con los clientes antiguos que le tocan,
     agenda del día, registro de gestiones y seguimientos, tareas, guiones y su comisión.
   Datos: clientes antiguos = clientes_vencidos (MCP de Calistenia); el CRM se guarda en Firebase con la
   sesión que entrega el puente del ERP. */
(function () {
    "use strict";
    var L = window.COM_logica;
    var raiz = document.getElementById("comercial");
    if (!raiz || !window.CM || !L) return;

    var T = {
        vencidos: "clientes_vencidos",
        equipo: "comercial_equipo", sucursales: "comercial_sucursales", asignaciones: "comercial_asignaciones",
        ultimas: "comercial_ultimas_gestiones", gestiones: "comercial_gestiones", tareas: "comercial_tareas",
        guiones: "comercial_guiones", comisiones: "comercial_comisiones", resumen: "comercial_resumen",
        ejecutivaGuardar: "comercial_ejecutiva_guardar", asignar: "comercial_asignar", buscarUsuario: "comercial_buscar_usuario",
        tareaGuardar: "comercial_tarea_guardar", tareaEliminar: "comercial_tarea_eliminar",
        guionGuardar: "comercial_guion_guardar", guionEliminar: "comercial_guion_eliminar",
        comisionAnular: "comercial_comision_anular", comisionRestaurar: "comercial_comision_restaurar",
        miTrabajo: "comercial_mi_trabajo", gestionRegistrar: "comercial_gestion_registrar", tareaCompletar: "comercial_tarea_completar"
    };
    /* Dos roles separados (los elige comercial.html según el permiso y la tarjeta del portal):
       vista "jefe" = Jefe de ATC (permiso "jefe_atc"): asigna listas, campañas, seguimiento y comisiones del equipo.
       vista "atc"  = Atención al Cliente (permiso "atencion" o "atc"): su lista, sus llamadas y su comisión. */
    var MASTER = window.CM_VISTA === "jefe";
    var ES_ATC = window.CM_VISTA === "atc";
    /* Pestaña de Atención y retención (tablero de Atención al Cliente embebido). */
    var TAB_ATENCION = ["atencion", "Clientes para atender"];
    /* Pestaña «Plan de hoy» (recuperacion.js): grupos propuestos y 2 listas por sucursal para los ATC. */
    var TAB_PLAN = ["plan", "Plan de hoy"];
    /* «Seguimiento de clientes» (fidelizacion.js): clientes con plan que atiende solo el Jefe de ATC. */
    var TAB_FIDEL = ["fidel", "Seguimiento de clientes"];
    var SOLO_ATENCION = false;   // Jefe de ATC sin sesión de datos todavía: ve el Plan de hoy y Atención y retención
    function veAtencion() { return MASTER; }

    /* ---------- utilidades de interfaz ---------- */
    var $ = function (s) { return raiz.querySelector(s); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) {
            var v = attrs[k];
            if (k === "text") e.textContent = v;
            else if (k === "class") e.className = v;
            else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v);
            else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v);
        });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" || typeof h === "number" ? document.createTextNode(String(h)) : h); });
        return e;
    }
    function opciones(lista, valor) { return lista.map(function (o) { return el("option", { value: o[0], text: o[1], selected: String(o[0]) === String(valor == null ? "" : valor) }); }); }
    var num = function (v) { var n = Number(v); return isFinite(n) ? n : 0; };
    var COM_ATC = window.CM_COMISION || 5;
    var REGLA = window.ATC_regla && ATC_regla.rige(hoyLocal()) ? ATC_regla.regla() : null;   // regla nueva: por venta cobrada en caja
    function hoyLocal() { return window.COM_logica.iso(new Date()); }
    var bs = function (v) { return (window.CM_MONEDA || "Bs") + " " + Math.round(num(v)).toLocaleString("es-BO"); };
    var fecha = function (s) { if (!s) return "—"; var p = String(s).slice(0, 10).split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0].slice(2) : String(s); };
    var hoy = function () { return L.iso(new Date()); };
    var hace = function (n) { var d = new Date(); d.setDate(d.getDate() - n); return L.iso(d); };
    var mesActual = function () { var h = new Date(); return { desde: L.iso(new Date(h.getFullYear(), h.getMonth(), 1)), hasta: hoy() }; };
    function chip(tono, t) { return el("span", { class: "co-chip co-" + tono, text: t }); }
    function aviso(tono, titulo, txt) { return el("div", { class: "co-aviso is-" + tono, role: "status" }, [titulo ? el("strong", { text: titulo }) : null, el("p", { text: txt })]); }
    function mensaje(nodo, tono, t) { nodo.textContent = t || ""; nodo.className = "co-msg" + (tono ? " is-" + tono : ""); }
    function kpis(lista) {
        return el("div", { class: "co-kpis" }, lista.map(function (k) {
            return el("article", { class: "co-kpi" + (k[3] ? " is-" + k[3] : "") }, [el("h3", { text: k[0] }), el("p", { class: "co-kpi-v", text: k[1] }), k[2] ? el("p", { class: "co-kpi-s", text: k[2] }) : null]);
        }));
    }
    function tabla(cols, filas, vacio, claseFila) {
        var tb = el("tbody");
        if (!filas.length) tb.appendChild(el("tr", {}, [el("td", { colspan: cols.length, class: "co-vacio", text: vacio })]));
        filas.forEach(function (f) {
            var tr = el("tr", { class: claseFila ? claseFila(f) : null });
            cols.forEach(function (c) {
                var v = c.v(f, tr);
                var td = el("td", { class: c.num ? "co-num" : null });
                if (v instanceof Node) td.appendChild(v); else td.textContent = v == null || v === "" ? "—" : String(v);
                tr.appendChild(td);
            });
            tb.appendChild(tr);
        });
        return el("div", { class: "co-tablewrap" }, [el("table", { class: "co-table" }, [
            el("thead", {}, [el("tr", {}, cols.map(function (c) { return el("th", { scope: "col", class: c.num ? "co-num" : null, text: c.t }); }))]), tb])]);
    }
    function subfila(tr, contenido, columnas) {
        var sig = tr.nextSibling;
        if (sig && sig.classList && sig.classList.contains("co-subfila")) { sig.remove(); return null; }
        var f = el("tr", { class: "co-subfila" }, [el("td", { colspan: columnas }, [contenido])]);
        tr.parentNode.insertBefore(f, tr.nextSibling);
        var p = f.querySelector("input, select, textarea"); if (p) p.focus();
        return f;
    }

    /* ---------- MCP ---------- */
    function noDisponible(e) { return /unknown tool|tool not found|not found|no existe la herramienta|desconocid|no encontrad|-32601/i.test(String((e && e.message) || e)); }
    function llamar(tool, args) {
        return window.CM.llamar(tool, args || {}).then(function (r) {
            if (r && r.estado === "error") throw new Error(r.error || "error del servidor");
            if (r && typeof r.error === "string") throw new Error(r.error);
            return r;
        }).catch(function (e) {
            if (e && e.sinSesion) { var av = document.getElementById("cm-sesion"); if (av) av.hidden = false; }
            if (noDisponible(e)) e.noDisponible = true;
            throw e;
        });
    }
    function filas(r) {
        if (Array.isArray(r)) return r;
        if (r && Array.isArray(r.filas)) return r.filas;
        if (r && Array.isArray(r.data)) return r.data;
        return [];
    }
    function datos(r) { return r && r.data && !Array.isArray(r.data) ? r.data : r; }
    /* Clientes vencidos en los últimos 180 días (el máximo que acepta clientes_vencidos), en páginas (hasta 5.000). */
    function cargarVencidos() {
        var acc = [];
        function pag(offset, n) {
            return llamar(T.vencidos, { dias: 180, limite: 200, offset: offset }).then(function (r) {
                acc = acc.concat(filas(r));
                var sig = r && r.siguiente_offset;
                return sig != null && n < 24 ? pag(sig, n + 1) : { filas: acc, cortado: sig != null };
            });
        }
        return pag(0, 0);
    }
    function textoError(e) { return e && e.sinSesion ? "Tu sesión de datos venció: vuelve a ingresar." : (e && e.message) || String(e); }

    /* ---------- estado ---------- */
    var S = { tab: null, vencidos: [], cortado: false, equipo: [], asignaciones: [], ultimas: [], tareas: [], guiones: [], comisiones: [], resumen: [], gestiones: [], sucursales: [], yo: null, sinHerramientas: false, errorVencidos: null, sinKeys: false, buscar: "", filtroEstado: "", filtroSuc: "", filtroEj: "", periodo: mesActual() };
    function clientesBase() { return L.antiguos(S.vencidos, hoy()); }

    /* ================= Carga ================= */
    /* Carga en dos tiempos: primero lo liviano (equipo, listas, la semana) y se muestra enseguida;
       después, sin bloquear, las comisiones del mes y los clientes vencidos (que pesan mucho). */
    function puedeRepintar() { return !raiz.querySelector(".co-subfila, .co-form, .ps-form, .ps select:focus, textarea:focus, input:focus"); }
    function listo(txt, tono) {
        mensaje($("#co-estado"), S.sinHerramientas ? "warn" : (tono || ""), S.sinHerramientas
            ? "El sistema comercial está listo, pero todavía no está activo: por ahora solo se ven los clientes antiguos por sucursal."
            : txt || "Actualizado a las " + new Date().toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit" }));
    }
    function cargar(opc) {
        var ligero = !!(opc && opc.ligero);
        if (!ligero) mensaje($("#co-estado"), "", "Cargando…");
        if (!MASTER) {
            /* La ATC trabaja solo con su lista asignada: no se piden los clientes vencidos. */
            return cargarEjecutiva().then(function () { listo(); pintar(); })
                .catch(function (e) { mensaje($("#co-estado"), "bad", "No se pudo cargar: " + textoError(e)); pintar(); });
        }
        var vuelta = (cargar.vuelta = (cargar.vuelta || 0) + 1);
        return cargarMasterRapido().then(function () {
            listo(ligero ? null : "Cargando comisiones y clientes…"); pintar();
            var pesado = [cargarMasterPesado(ligero)];
            if (!ligero) pesado.push(cargarVencidos().then(function (v) {
                S.vencidos = v.filas; S.cortado = v.cortado; S.errorVencidos = null;
                S.sinKeys = v.filas.length > 0 && !v.filas.some(function (c) { return c.key_usuario || c.key_cliente; });
            }).catch(function (e) { S.errorVencidos = e; S.vencidos = []; }));
            return Promise.all(pesado).then(function () {
                if (vuelta !== cargar.vuelta) return;
                listo(); if (puedeRepintar()) pintar();
            });
        }).catch(function (e) { mensaje($("#co-estado"), "bad", "No se pudo cargar: " + textoError(e)); pintar(); });
    }
    function sinHerr(e) { if (e && e.noDisponible) { S.sinHerramientas = true; return; } throw e; }
    function cargarMasterRapido() {
        return Promise.all([
            llamar(T.equipo).then(function (r) { S.equipo = filas(r); }),
            llamar(T.asignaciones).then(function (r) { S.asignaciones = filas(r); }),
            llamar(T.ultimas).then(function (r) { S.ultimas = filas(r); }),
            llamar(T.tareas, { incluir_hechas: true }).then(function (r) { S.tareas = filas(r); }),
            llamar(T.guiones).then(function (r) { S.guiones = filas(r); }),
            /* Panel de ventas: la semana (de sábado a viernes) y los pagos. */
            llamar(T.gestiones, { desde: hace(8), hasta: hoy() }).then(function (r) { S.gestSemana = filas(r); }),
            llamar("comercial_jefa_asegurar").then(null, function () {}),
            llamar("comercial_pagos").then(function (r) { S.pagos = filas(r); }, function () { S.pagos = []; }),
            llamar("comercial_roster").then(function (r) { S.roster = filas(r); S.quitadas = (r && r.quitadas) || {}; }, function () { S.roster = S.roster || []; }),
            S.sucursales.length ? null : llamar(T.sucursales).then(function (r) { S.sucursales = filas(r).map(function (s) { return String(s.descripcion || s).trim(); }); })
        ]).then(function () { S.sinHerramientas = false; return ubicarSolas(); }).catch(sinHerr);
    }
    /* ---------- Planilla: cada ATC queda en su sucursal sola ----------
       Se compara el nombre del ERP con la planilla (mismo primer nombre y al menos un apellido en común). */
    function palabras(t) { return L.norm(t).split(/[^a-z0-9ñ]+/).filter(function (w) { return w.length > 1; }); }
    function puntaje(nombreErp, nombreLista) {
        var a = palabras(nombreErp), b = palabras(nombreLista);
        if (!a.length || !b.length || a[0] !== b[0]) return 0;
        var comunes = b.filter(function (w) { return a.indexOf(w) >= 0; }).length;
        return comunes >= 2 ? comunes : 0;
    }
    function filaDe(e) {
        var mejor = null, max = 0, empate = false;
        (S.roster || []).forEach(function (f) { var p = puntaje(e.nombre, f.nombre); if (p > max) { max = p; mejor = f; empate = false; } else if (p && p === max) empate = true; });
        return max && !empate ? mejor : null;
    }
    function sucursalOficial(t) { var n = L.norm(t); return S.sucursales.filter(function (x) { return L.norm(x) === n; })[0] || String(t).trim(); }
    function ubicarSolas() {
        if (!S.roster || !S.roster.length) return Promise.resolve();
        var nuevas = S.equipo.filter(function (e) { return Number(e.estado == null ? 1 : e.estado) > 0 && !(e.sucursales || []).length && filaDe(e) && !(S.quitadas || {})[e.key + "|" + sucursalOficial(filaDe(e).sucursal)]; });
        if (!nuevas.length) return Promise.resolve();
        return Promise.all(nuevas.map(function (e) {
            var suc = sucursalOficial(filaDe(e).sucursal);
            return llamar(T.ejecutivaGuardar, { data: { key: e.key, nombre: e.nombre, telefono: e.telefono || undefined, sucursales: [suc], meta_mensual: Number(e.meta_mensual) || 0, estado: 1 } })
                .then(function () { e.sucursales = [suc]; return e.nombre + " → " + suc; }, function () { return null; });
        })).then(function (l) { l = l.filter(Boolean); if (l.length) avisar("Ubicadas según la planilla: " + l.join(", ") + "."); });
    }
    function tarjetaPlanilla() {
        var caja = el("div", { class: "co-card" });
        var area = el("textarea", { rows: "8", class: "co-planilla", placeholder: "Una por línea: Sucursal, Nombre y apellidos\nBerea, Tania Teran Marin\nBerea, Lourdes Yara Garnica Mamani" });
        area.value = (S.roster || []).map(function (f) { return f.sucursal + ", " + f.nombre; }).join("\n");
        var msg = el("p", { class: "co-muted" });
        var entraron = {}; S.equipo.forEach(function (e) { var f = filaDe(e); if (f) entraron[f.sucursal + "|" + f.nombre] = e; });
        var faltan = (S.roster || []).filter(function (f) { return !entraron[f.sucursal + "|" + f.nombre]; });
        caja.appendChild(el("h3", { class: "co-h3", text: "Planilla: sucursal de cada ATC" }));
        caja.appendChild(el("p", { class: "co-muted", text: "Cuando una ATC entra por primera vez al centro de mando con su usuario del ERP, queda sola en la sucursal que dice esta planilla (se reconoce por su nombre). Podés pegar las columnas desde Excel." }));
        caja.appendChild(area);
        caja.appendChild(el("div", { class: "co-acciones" }, [el("button", { "data-tot": "atencion", type: "button", class: "co-btn co-btn-fuerte", text: "Guardar planilla", onclick: function (ev) {
            var filasP = area.value.split(/\n/).map(function (l) {
                var partes = l.split(/\t|;|,/).map(function (x) { return x.trim(); }).filter(Boolean);
                return partes.length >= 2 ? { sucursal: partes[0], nombre: partes.slice(1).join(" ") } : null;
            }).filter(Boolean);
            ev.currentTarget.disabled = true;
            llamar("comercial_roster_guardar", { filas: filasP }).then(function () { avisar("Planilla guardada: " + filasP.length + " personas."); cargar(); }, function (e) { mensaje(msg, "bad", textoError(e)); ev.currentTarget.disabled = false; });
        } }), msg]));
        if (S.roster && S.roster.length) caja.appendChild(el("p", { class: "co-muted", text: faltan.length ? "Todavía no entraron (" + faltan.length + "): " + faltan.map(function (f) { return f.nombre + " (" + f.sucursal + ")"; }).join(", ") + "." : "Ya entraron todas las personas de la planilla." }));
        return caja;
    }
    /* Lo que necesita las ventas del ERP. Al refrescar el Panel solo se actualizan las comisiones recientes. */
    function cargarMasterPesado(ligero) {
        if (S.sinHerramientas) return Promise.resolve();
        var p = S.periodo, nada = function () {};
        var l = [llamar(T.comisiones, { desde: hace(70), hasta: hoy() }).then(function (r) { S.comRecientes = filas(r); S.sinVincular = (r && r.sin_vincular) || []; S.comLeidas = true; S.comError = null; if (S.tab === "panel" && puedeRepintar()) pintar(); }, function (e) { S.comError = textoError(e); if (S.tab === "panel" && puedeRepintar()) pintar(); })];
        if (!ligero) l.push(
            llamar(T.comisiones, p).then(function (r) { S.comisiones = filas(r); }, nada),
            llamar(T.gestiones, { desde: p.desde, hasta: p.hasta }).then(function (r) { S.gestiones = filas(r); }, nada),
            llamar(T.resumen, p).then(function (r) { S.resumen = filas(r); }, nada));
        return Promise.all(l);
    }
    function cargarEjecutiva() {
        return llamar(T.miTrabajo, S.periodo).then(function (r) {
            var d = datos(r) || {};
            S.yo = d.ejecutiva || null; S.equipo = d.equipo || []; S.asignaciones = d.asignaciones || [];
            S.ultimas = d.ultimas_gestiones || []; S.tareas = d.tareas || []; S.guiones = d.guiones || []; S.comisiones = d.comisiones || [];
            S.avance = d.avance_bono || null; S.fijo = d.fijo || 0; S.ranking = d.ranking || null; S.comSinDatos = !!d.comisiones_sin_datos;
            celebrarNuevas();
            S.sinHerramientas = false; S.errorYo = null;
            escucharMias();
        }).catch(function (e) {
            if (e.noDisponible) { S.sinHerramientas = true; return; }
            if (/equipo comercial/i.test(e.message)) { S.errorYo = e.message; return; }
            throw e;
        });
    }

    /* ================= Pintar ================= */
    /* Jefe de ATC: lo principal en pestañas; lo demás en «Más». */
    var TABS_MASTER = [["panel", "Panel"], ["verlista", "Ver una lista"], ["campanas", "Campañas"], ["comisiones", "Comisiones"], ["equipo", "Equipo"],
        ["resumen", "Resumen del mes"], ["reparto", "Reparto por sucursal"], ["clientes", "Clientes antiguos"], ["tareas", "Tareas para las ATC"], ["guiones", "Guiones"], ["actividad", "Actividad"], ["referidos", "Referidos"]];
    /* El Jefe de ATC tiene dos trabajos separados: dirigir al equipo (CRM de las ATC) y atender él mismo a los clientes
       (renovaciones, en riesgo y recuperación). Cada uno con sus pestañas. */
    var MI_TRABAJO = ["fidel", "atencion"];
    function grupoDe(t) { return MI_TRABAJO.indexOf(t) >= 0 ? "mio" : "crm"; }
    var ULTIMA = { crm: null, mio: null };
    var PRINCIPALES = 5;   // Panel, Plan de hoy, Ver una lista, Campañas, Comisiones
    /* Temas del Jefe de ATC, en el orden del trabajo: el día, el equipo, sus propios clientes, campañas, referidos y la plata. */
    var GRUPOS_JEFE = [
        { id: "hoy", nombre: "Hoy", tabs: ["panel", "plan"], que: "Cómo va el equipo hoy y las listas para repartir a las chicas." },
        { id: "equipo", nombre: "Mi equipo", tabs: ["equipo", "verlista", "tareas", "guiones", "actividad"], que: "Quién está en cada sucursal, la lista de cada una, tareas, guiones y lo que hicieron." },
        { id: "mios", nombre: "Mis clientes", tabs: ["fidel", "atencion"], que: "Los clientes que atendés vos: renovar, los que no vinieron y los que están en riesgo." },
        { id: "campanas", nombre: "Campañas", tabs: ["campanas", "clientes"], que: "Promociones y paquetes exclusivos para las listas, y clientes antiguos para recuperar." },
        { id: "referidos", nombre: "Referidos", tabs: ["referidos"], que: "Quienes se anotaron con el código de un referidor: llamarlos, asignarlos a una chica y confirmar pagos." },
        { id: "plata", nombre: "Comisiones", tabs: ["comisiones", "resumen", "reparto"], que: "Lo que gana cada chica, lo que se paga el 25 y el resultado del mes por sucursal." }
    ];
    var NOMBRE_TAB = { panel: "Resumen del día", plan: "Repartir listas", verlista: "Lista de cada chica", equipo: "ATC por sucursal", tareas: "Tareas", guiones: "Guiones", actividad: "Actividad",
        fidel: "Seguimiento", atencion: "Para atender", campanas: "Campañas", clientes: "Clientes antiguos", comisiones: "Comisiones a pagar", resumen: "Resumen del mes", reparto: "Por sucursal" };
    var ULTIMA_G = {};
    var TABS_EJ = [["hoy", "Mi día"], ["clientes", "Mis clientes"], ["tareas", "Tareas"], ["guiones", "Guiones"], ["comisiones", "Mis comisiones"]];
    if (window.ATC_milista) TABS_EJ.unshift(["lista", "Mi lista"]);
    function pestanas() {
        var plan = window.ATC_plan ? [TAB_PLAN] : [];
        if (SOLO_ATENCION) return plan.concat([TAB_ATENCION]);
        if (!MASTER) return [["lista", "Mi lista"]];
        var tabs = TABS_MASTER.slice();
        tabs.splice(1, 0, plan[0] || null);                  // Panel, Plan de hoy, …
        tabs = tabs.filter(Boolean);
        if (veAtencion() && window.ATC_fidel) tabs.push(TAB_FIDEL);
        if (veAtencion()) tabs.push(TAB_ATENCION);
        return tabs;
    }
    /* El tablero de Atención se crea una sola vez y se muestra u oculta: así no se recarga al cambiar de pestaña. */
    var marco = null;
    function mostrarAtencion(visible) {
        var cont = $("#co-atencion");
        if (!cont) return;
        cont.hidden = !visible;
        if (!visible || marco) return;
        marco = el("iframe", { src: "atencion.html?embebido=1", title: "Atención y retención", class: "co-marco-atencion" });
        marco.style.cssText = "display:block;width:100%;min-height:80vh;border:0;background:transparent";
        marco.addEventListener("load", ajustarMarco);
        cont.appendChild(marco);
    }
    /* ATC: debajo de su lista, el tablero del CRM de ventas (quién trabaja, qué lista y qué canal venden más). Se arma al abrirlo, una sola vez. */
    var crmListo = false;
    function mostrarCrm() {
        var d = $("#co-crm"); if (!d) return;
        d.hidden = MASTER || !window.CRM_tablero;
        if (d.hidden || d.dataset.ok) return;
        d.dataset.ok = "1";
        d.addEventListener("toggle", function () { if (d.open && !crmListo) { crmListo = true; window.CRM_tablero.montar(d.querySelector(".crm")); } });
    }
    /* Referidos (Jefe de ATC): el tablero de referidos adentro, con su resumen, la gestión de contactos y los cambios. */
    var marcoRef = null;
    function mostrarReferidos(visible) {
        var cont = $("#co-referidos");
        if (!cont) { cont = el("section", { id: "co-referidos", role: "tabpanel", "aria-label": "Referidos" }); var c = $("#co-contenido"); c.parentNode.insertBefore(cont, c.nextSibling); }
        cont.hidden = !visible;
        if (!visible) return;
        if (marcoRef) { try { marcoRef.contentWindow.location.reload(); } catch (e) {} return; }
        marcoRef = el("iframe", { src: "referidos-ventas.html?embebido=1" + (window.CM_PAIS === "paraguay" ? "&pais=paraguay" : ""), title: "Referidos" });
        marcoRef.style.cssText = "display:block;width:100%;min-height:80vh;border:0;background:transparent";
        marcoRef.addEventListener("load", function () {
            try {
                var doc = marcoRef.contentDocument, medir = function () { var h = Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight) + "px"; if (marcoRef.style.height !== h) marcoRef.style.height = h; };
                medir(); if (window.ResizeObserver) new ResizeObserver(medir).observe(doc.body); else setInterval(medir, 2000);
            } catch (e) {}
        });
        cont.appendChild(marcoRef);
    }
    function ajustarMarco() {
        try {
            var doc = marco.contentDocument;
            if (!doc || !doc.body) return;
            var pedido = 0;
            var medir = function () {
                if (pedido) return;
                pedido = requestAnimationFrame(function () {
                    pedido = 0;
                    var alto = Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight) + "px";
                    if (marco.style.height !== alto) marco.style.height = alto;
                });
            };
            medir();
            if (window.ResizeObserver) new ResizeObserver(medir).observe(doc.body); else setInterval(medir, 2000);
        } catch (e) { /* si no se puede medir, queda con su altura mínima y su propio scroll */ }
    }
    function pintar() {
        var tabs = pestanas();
        if (!S.tab) { var h = location.hash.slice(1); S.tab = tabs.some(function (t) { return t[0] === h; }) ? h : tabs[0][0]; }
        if (!tabs.some(function (t) { return t[0] === S.tab; })) S.tab = tabs[0][0];
        var nav = $("#co-tabs"); nav.textContent = "";
        nav.hidden = !MASTER;
        /* El encabezado grande (con el mes) solo hace falta en las secciones por mes; el Panel y la lista tienen el suyo. */
        var top = raiz.querySelector(".co-top"); if (top) top.hidden = !MASTER || ["panel", "verlista", "referidos", TAB_PLAN[0], TAB_ATENCION[0], TAB_FIDEL[0]].indexOf(S.tab) >= 0;
        var ir = function (t) { if (S.tab !== t) { try { history.pushState(null, "", location.search + "#" + t); } catch (e) {} } S.tab = t; pintar(); };
        /* Jefe de ATC: una sola fila de temas (sin «CRM» ni áreas aparte) y, abajo, las secciones de ese tema. */
        if (MASTER && !SOLO_ATENCION) {
            var deTab = {}; tabs.forEach(function (t) { deTab[t[0]] = t; });
            var grupos = GRUPOS_JEFE.map(function (g) { return { g: g, tabs: g.tabs.filter(function (k) { return deTab[k]; }) }; }).filter(function (x) { return x.tabs.length; });
            var gAct = grupos.filter(function (x) { return x.tabs.indexOf(S.tab) >= 0; })[0] || grupos[0];
            ULTIMA_G[gAct.g.id] = S.tab;
            var fila = el("div", { class: "co-grupos", role: "group", "aria-label": "Temas" });
            grupos.forEach(function (x) {
                var on = x === gAct;
                fila.appendChild(el("button", { type: "button", class: "co-grupo" + (on ? " is-on" : ""), "aria-pressed": on ? "true" : "false", text: x.g.nombre, onclick: function () {
                    if (on) return; ir(ULTIMA_G[x.g.id] && deTab[ULTIMA_G[x.g.id]] ? ULTIMA_G[x.g.id] : x.tabs[0]);
                } }));
            });
            nav.appendChild(fila);
            nav.appendChild(el("p", { class: "co-grupo-que", text: gAct.g.que }));
            if (gAct.tabs.length > 1) {
                var sub = el("div", { class: "co-subtabs", role: "tablist" });
                gAct.tabs.forEach(function (k) {
                    sub.appendChild(el("button", { type: "button", role: "tab", class: "co-tab" + (S.tab === k ? " is-on" : ""), "aria-selected": S.tab === k ? "true" : "false", text: NOMBRE_TAB[k] || deTab[k][1], onclick: function () { ir(k); } }));
                });
                nav.appendChild(sub);
            }
            tabs = [];
        }
        var principales = SOLO_ATENCION ? tabs : tabs.slice(0, PRINCIPALES), resto = SOLO_ATENCION ? [] : tabs.slice(PRINCIPALES);
        principales.forEach(function (t) {
            nav.appendChild(el("button", { type: "button", role: "tab", class: "co-tab" + (S.tab === t[0] ? " is-on" : ""), "aria-selected": S.tab === t[0] ? "true" : "false", text: t[1], onclick: function () { ir(t[0]); } }));
        });
        if (resto.length) {
            var enResto = resto.some(function (t) { return t[0] === S.tab; });
            var sel = el("select", { class: "co-mas" + (enResto ? " is-on" : ""), "aria-label": "Más secciones", onchange: function (e) { if (e.target.value) ir(e.target.value); } },
                [el("option", { value: "", text: enResto ? "" : "Más…" })].concat(resto.map(function (t) { return el("option", { value: t[0], selected: S.tab === t[0], text: t[1] }); })));
            if (enResto) sel.options[0].remove();
            nav.appendChild(sel);
        }
        mostrarCrm();
        var c = $("#co-contenido"); c.textContent = "";
        var enAtencion = S.tab === TAB_ATENCION[0], enReferidos = S.tab === "referidos";
        c.hidden = enAtencion || enReferidos;
        mostrarAtencion(enAtencion);
        mostrarReferidos(enReferidos);
        if (enAtencion || enReferidos) return;
        var banner = null;   // el Panel (jefe) y el encabezado de la lista (ATC) ya muestran avance y comisiones
        var ponerBanner = function () { if (banner) c.insertBefore(banner, c.firstChild); };
        if (S.tab === TAB_PLAN[0]) {
            /* Con el rol de Jefe de ATC (y Firebase activo) puede asignar las listas a las ATC; si no, solo descargarlas. */
            window.ATC_plan.montar(c, MASTER && !S.sinHerramientas ? { equipo: S.equipo, asignaciones: S.asignaciones, ultimas: S.ultimas, quitadas: S.quitadas || {}, llamar: llamar, recargar: function () { return cargar({ ligero: true }); },   /* tras asignar no se releen los vencidos */
                irA: function (t) { if (S.tab !== t) { try { history.pushState(null, "", location.search + "#" + t); } catch (e) {} } S.tab = t; pintar(); } } : null);
            ponerBanner();
            return;
        }
        if (!MASTER) { if (yoListo(c)) window.ATC_milista.montar(c, ctxLista(S.yo, false)); return; }
        if (S.tab === "panel" && window.ATC_panel && !S.sinHerramientas) {
            window.ATC_panel.montar(c, { equipo: S.equipo, asignaciones: S.asignaciones, ultimas: S.ultimas, gestiones: S.gestSemana || [], sinVincular: S.sinVincular || [], avance: (window.COM_vivo && COM_vivo.avance) || S.avance || null, comEstado: S.comLeidas ? null : S.comError ? "No se pudieron leer las ventas: " + S.comError : "Leyendo las ventas de caja…", comisiones: S.comRecientes || [], pagos: S.pagos || [],
                ultimoContacto: ultimoPorChica(), llamar: llamar, avisar: avisar, recargar: cargar,
                verLista: function (k) { S.verKey = k; ir("verlista"); }, irAEquipo: function () { S.tab = "equipo"; pintar(); window.scrollTo(0, 0); }, irAPlan: window.ATC_plan ? function () { ir(TAB_PLAN[0]); } : null });
            return;
        }
        if (S.tab === "verlista" && !S.sinHerramientas) { vistaVerLista(c); return; }
        if (S.tab === TAB_FIDEL[0] && window.ATC_fidel) { window.ATC_fidel.montar(c, { llamar: llamar, avisar: avisar, lista: S.fidLista || null, sucursal: S.fidSuc || null }); S.fidLista = null; S.fidSuc = null; return; }
        ponerBanner();
        if (S.errorVencidos) c.appendChild(aviso("bad", "No se pudieron leer los clientes antiguos", textoError(S.errorVencidos)));
        if (S.sinKeys) c.appendChild(aviso("warn", "Faltan datos de los clientes", "La lista de clientes vencidos no trae el identificador de cada cliente (key_usuario). Sin él no se pueden asignar ni registrar gestiones: hay que pedirlo en el MCP."));
        if (S.cortado) c.appendChild(aviso("warn", null, "Hay más de 5.000 clientes vencidos en los últimos 6 meses: se muestran los primeros 5.000."));
        var fn = (MASTER ? VISTAS_MASTER : VISTAS_EJ)[S.tab];
        if (fn) fn(c);
    }

    /* ---------- incentivos y urgencias ----------
       Cada ATC ve siempre arriba cuánto ganó (Bs 5 por cliente que vuelve) y su puesto en el equipo.
       Jefe de ATC ve el ranking, lo que se paga y qué ATC se está quedando sin lista. */
    /* «¡Se cerró! +Bs 5»: cuando aparece una comisión nueva (la venta ya se cobró en caja), se celebra una vez. */
    function celebrarNuevas() {
        if (MASTER || !S.yo || S.comSinDatos) return;
        var clave = "co_com_vistas_" + S.yo.key, vistas = null;
        try { vistas = JSON.parse(localStorage.getItem(clave) || "null"); } catch (e) {}
        var actuales = S.comisiones.filter(function (c) { return !c.anulada; });
        var nuevas = vistas ? actuales.filter(function (c) { return vistas.indexOf(c.key_paquete_venta_usuario) < 0; }) : [];
        try { localStorage.setItem(clave, JSON.stringify(actuales.map(function (c) { return c.key_paquete_venta_usuario; }).slice(-500))); } catch (e) {}
        if (nuevas.length) festejo(nuevas);
    }
    function festejo(nuevas) {
        var total = nuevas.reduce(function (a, c) { return a + num(c.comision); }, 0);
        var quien = nuevas.map(function (c) { return String(c.cliente || "Un cliente").split(" ").slice(0, 2).join(" "); });
        var t = el("div", { class: "co-festejo", role: "status", "aria-live": "assertive" }, [
            el("span", { class: "co-festejo-ico" }, [window.CMI ? window.CMI("checkCirculo") : null]),
            el("div", {}, [el("b", { text: "¡Se cerró! +" + bs(total) }), el("p", { text: (quien.length === 1 ? quien[0] + " compró." : quien.length + " clientes compraron.") + " Ya suma a tu comisión." })])
        ]);
        document.body.appendChild(t);
        try { var ac = new (window.AudioContext || window.webkitAudioContext)(); [523, 659, 784].forEach(function (f, i) { var o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.value = .08; o.connect(g); g.connect(ac.destination); o.start(ac.currentTime + i * .12); o.stop(ac.currentTime + i * .12 + .18); }); } catch (e) {}
        setTimeout(function () { t.classList.add("is-fuera"); setTimeout(function () { t.remove(); }, 600); }, 7000);
        t.addEventListener("click", function () { t.remove(); });
    }
    /* Cada 2 minutos se revisa si se cobró alguna venta de sus clientes, sin recargar la pantalla. */
    /* En vivo: apenas la venta queda confirmada, el contador sube solo. Si no hay conexión en vivo, se revisa cada 2 minutos. */
    var oyendo = null;
    function escucharMias() {
        if (MASTER || oyendo || !S.yo || !window.COM_vivo) return;
        oyendo = COM_vivo.mias(S.yo.key, function (l) {
            S.comisiones = l.filter(function (c) { var f = String(c.fecha_venta || "").slice(0, 10); return f >= S.periodo.desde && f <= S.periodo.hasta; });
            S.comSinDatos = false;
            celebrarNuevas();
            if (S.tab === "lista" && !raiz.querySelector(".co-subfila, .co-form") && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "")) pintar();
        });
    }
    setInterval(function () {
        if (MASTER || oyendo || !S.yo || document.hidden || S.comSinDatos) return;
        llamar(T.miTrabajo, S.periodo).then(function (r) {
            var d = datos(r) || {};
            S.comisiones = d.comisiones || S.comisiones; S.ranking = d.ranking || S.ranking;
            celebrarNuevas();
            var viejo = raiz.querySelector(".co-incentivo"); if (viejo && S.yo) viejo.replaceWith(incentivoATC());
        }).catch(function () {});
    }, 120000);
    function incentivoATC() {
        var tot = L.totalesComision(S.comisiones)[S.yo.key] || { ventas: 0, comision: 0 };
        var meta = num(S.yo.meta_mensual), rk = S.ranking;
        var caja = el("section", { class: "co-incentivo", "aria-label": "Lo que vas ganando" });
        if (S.comSinDatos) {
            caja.appendChild(el("p", {}, [el("b", { text: bs(COM_ATC) + " por cada cliente que vuelve" }), " dentro de los 15 días de tu contacto. Para ver lo que vas ganando, entra una vez con tu usuario de Calistenia: ",
                el("button", { type: "button", class: "co-btn", text: "Conectar", onclick: function () { window.CM.iniciarSesion(location.pathname.split("/").pop() + location.hash); } })]));
            return caja;
        }
        caja.appendChild(el("div", { class: "co-inc-grande" }, [el("span", { text: "Ganaste este mes" }), el("b", { text: bs(tot.comision) })]));
        var datosInc = [
            [String(tot.ventas), tot.ventas === 1 ? "cliente volvió" : "clientes volvieron"],
            [rk ? bs(rk.comision_hoy) : "—", "hoy" + (rk && rk.ventas_hoy ? " (" + rk.ventas_hoy + ")" : "")],
            meta ? [Math.round(tot.ventas / meta * 100) + "%", "de tu meta (" + meta + ")" + (tot.ventas < meta ? " · faltan " + (meta - tot.ventas) : " · cumplida")] : null,
            rk && rk.puesto ? ["#" + rk.puesto, "de " + rk.de + " en el equipo"] : null
        ].filter(Boolean);
        caja.appendChild(el("div", { class: "co-inc-datos" }, datosInc.map(function (d) { return el("div", {}, [el("b", { text: d[0] }), el("span", { text: d[1] })]); })));
        if (meta) caja.appendChild(el("div", { class: "co-inc-barra", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(meta), "aria-valuenow": String(Math.min(tot.ventas, meta)) }, [el("i", { style: "width:" + Math.min(100, Math.round(tot.ventas / meta * 100)) + "%" })]));
        var falta = rk && rk.puesto > 1 && rk.lider > tot.comision ? Math.ceil((rk.lider - tot.comision) / 5) : 0;
        caja.appendChild(el("p", { class: "co-inc-nota", text: rk && rk.puesto === 1 && tot.comision > 0 ? "¡Vas primera en el equipo! Cada cliente que vuelve suma " + bs(COM_ATC) + "." : falta ? "Con " + falta + (falta === 1 ? " cliente más" : " clientes más") + " alcanzas al primer puesto. Cada uno suma " + bs(COM_ATC) + "." : "Cada cliente que vuelve dentro de los 15 días de tu contacto suma " + bs(COM_ATC) + "." }));
        return caja;
    }
    /* Clientes de la lista del Plan de hoy que la ATC todavía no contactó (sin gestión desde que se le asignó). */
    function estadoListas() {
        var ult = {}; S.ultimas.forEach(function (u) { ult[u.key_cliente] = u; });
        var h = hoy(), por = {};
        S.equipo.filter(activa).forEach(function (e) { por[e.key] = { e: e, pendientes: 0, asignados: 0, ultimoLote: "" }; });
        S.asignaciones.forEach(function (a) {
            var x = por[a.key_ejecutiva]; if (!x || !a.lote || a.renovo || Number(a.estado == null ? 1 : a.estado) <= 0) return;
            x.asignados++; if (String(a.lote) > x.ultimoLote) x.ultimoLote = String(a.lote);
        });
        Object.keys(por).forEach(function (k) { por[k].pendientes = ATC_cupo.dia(S.asignaciones, ult, h, k).pendientes.length; });
        return Object.keys(por).map(function (k) { var x = por[k];
            x.problema = !x.asignados ? "sin lista" : !x.pendientes ? "terminó su lista" : x.ultimoLote.slice(0, 10) < h ? "lista de " + fecha(x.ultimoLote.slice(0, 10)) : x.pendientes < 5 ? "le quedan " + x.pendientes : null;
            return x; });
    }
    function tableroIncentivos() {
        var t = L.totalesComision(S.comisiones), filasT = Object.keys(t).map(function (k) { return t[k]; }).sort(function (a, b) { return b.comision - a.comision; });
        var totalCom = 0, totalVentas = 0; filasT.forEach(function (f) { totalCom += f.comision; totalVentas += f.ventas; });
        var h = hoy(), hoyV = S.comisiones.filter(function (c) { return !c.anulada && String(c.fecha_venta).slice(0, 10) === h; }).length;
        var contactados = (S.resumen || []).reduce(function (a, r) { return a + num(r.contactados); }, 0);
        var caja = el("section", { class: "co-incentivo co-inc-master", "aria-label": "Tablero de incentivos" });
        var listas = estadoListas().filter(function (x) { return x.problema; });
        if (listas.length) {
            caja.appendChild(el("div", { class: "co-urgente", role: "alert" }, [
                window.CMI ? window.CMI("alerta") : null, el("b", { text: listas.length + (listas.length === 1 ? " ATC necesita" : " ATC necesitan") + " lista hoy: " }),
                listas.slice(0, 8).map(function (x) { return String(x.e.nombre).split(" ")[0] + " (" + x.problema + ")"; }).join(" · ") + (listas.length > 8 ? " y " + (listas.length - 8) + " más" : "") + ". ",
                window.ATC_plan && S.tab !== TAB_PLAN[0] ? el("button", { "data-tot": "atencion", type: "button", class: "co-btn co-btn-fuerte", text: "Cargar listas ahora", onclick: function () { S.tab = TAB_PLAN[0]; try { history.replaceState(null, "", "#" + S.tab); } catch (e) {} pintar(); } }) : null
            ]));
        }
        caja.appendChild(el("div", { class: "co-inc-datos" }, [
            [bs(totalCom), "comisiones del mes"], [String(totalVentas), "clientes recuperados"], [String(hoyV), "recuperados hoy"],
            [contactados ? Math.round(totalVentas / contactados * 100) + "%" : "—", "de los contactados volvió"]
        ].map(function (d) { return el("div", {}, [el("b", { text: d[0] }), el("span", { text: d[1] })]); })));
        if (filasT.length) caja.appendChild(el("ol", { class: "co-ranking" }, filasT.slice(0, 6).map(function (f) {
            return el("li", {}, [el("b", { text: String(f.ejecutiva || "?").split(" ")[0] }), " " + bs(f.comision) + " · " + f.ventas + (f.ventas === 1 ? " venta" : " ventas")]);
        })));
        return caja;
    }

    function ultimoPorChica() { var u = {}; (S.ultimas || []).forEach(function (g) { if (g.key_ejecutiva && (!u[g.key_ejecutiva] || g.fecha_on > u[g.key_ejecutiva])) u[g.key_ejecutiva] = g.fecha_on; }); return u; }
    function ctxLista(ej, soloVer) {
        if (window.CRM_NIVEL && !CRM_NIVEL.opera("atencion")) soloVer = true;   // rol con «Lectura»: ve la lista sin botones
        return { yo: ej, avance: (window.COM_vivo && COM_vivo.avance) || S.avance || null, fijo: S.fijo || 0, asignaciones: S.asignaciones, ultimas: S.ultimas, gestiones: S.ultimas, guiones: S.guiones,
            tareas: soloVer ? [] : S.tareas.filter(function (t) { return !t.key_ejecutiva || t.key_ejecutiva === ej.key; }),
            comisiones: soloVer ? (S.comRecientes || []).filter(function (x) { return x.key_ejecutiva === ej.key; }) : S.comisiones,
            llamar: llamar, avisar: avisar, soloVer: soloVer, gestionar: soloVer ? gestionLista() : null, recargar: function () { return cargar({ ligero: true }); } };
    }
    /* Quitar o pasar clientes de una lista ya asignada (Jefe de ATC, en «Ver una lista»). */
    function gestionLista() {
        function sacarLocal(k) { S.asignaciones = S.asignaciones.filter(function (a) { return a.key_cliente !== k && a.key !== k; }); }
        return {
            equipo: S.equipo.filter(activa),
            quitar: function (c) {
                llamar("comercial_lista_quitar", { key_cliente: c.key_cliente }).then(function () { sacarLocal(c.key_cliente); avisar(c.cliente + " salió de la lista."); pintar(); },
                    function (e) { avisar("No se pudo quitar: " + textoError(e), "bad"); });
            },
            pasar: function (c, k) {
                var quien = (S.equipo.filter(function (e) { return e.key === k; })[0] || {}).nombre || "otra ATC";
                llamar("comercial_lista_pasar", { key_cliente: c.key_cliente, key_ejecutiva: k }).then(function () {
                    S.asignaciones.forEach(function (a) { if (a.key_cliente === c.key_cliente || a.key === c.key_cliente) a.key_ejecutiva = k; });
                    avisar(c.cliente + " pasó a la lista de " + quien + "."); pintar();
                }, function (e) { avisar("No se pudo pasar: " + textoError(e), "bad"); });
            }
        };
    }
    function quitarListaSucursal(ej, suc, boton) {
        if (!confirm("¿Quitar la lista de " + suc + " a " + ej.nombre + "? Ya no verá esos clientes (lo que anotó queda guardado).")) return;
        boton.disabled = true;
        llamar("comercial_plan_quitar", { key_ejecutiva: ej.key, sucursal: suc })
            .then(function () { avisar("Se quitó la lista de " + suc + " a " + ej.nombre + "."); cargar(); }, function (e) { boton.disabled = false; avisar("No se pudo quitar: " + textoError(e), "bad"); });
    }
    /* Quitar la lista completa de una chica (todas sus sucursales). */
    function quitarListaCompleta(ej, boton) {
        var sucs = {}; S.asignaciones.forEach(function (a) { if (a.lote && a.key_ejecutiva === ej.key && a.sucursal) sucs[a.sucursal] = 1; });
        var l = Object.keys(sucs);
        if (!l.length) { avisar(ej.nombre + " no tiene lista asignada."); return; }
        if (!confirm("¿Quitar toda la lista de " + ej.nombre + "? Ya no verá esos clientes (lo que anotó queda guardado).")) return;
        boton.disabled = true;
        Promise.all(l.map(function (s) { return llamar("comercial_plan_quitar", { key_ejecutiva: ej.key, sucursal: s }); }))
            .then(function () { avisar("Se quitó la lista de " + ej.nombre + "."); cargar(); }, function (e) { boton.disabled = false; avisar("No se pudo quitar: " + textoError(e), "bad"); });
    }
    /* «Ver una lista»: el Jefe de ATC ve la lista de cualquier chica tal como la ve ella (solo para mirar). */
    function vistaVerLista(c) {
        var eq = S.equipo.filter(activa).sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });
        if (!S.verKey || !eq.some(function (e) { return e.key === S.verKey; })) S.verKey = eq[0] ? eq[0].key : null;
        c.appendChild(el("div", { class: "co-verlista" }, [el("label", {}, ["Lista de", el("select", { onchange: function (e) { S.verKey = e.target.value; pintar(); } },
            eq.map(function (e) { return el("option", { value: e.key, selected: e.key === S.verKey, text: e.nombre + ((e.sucursales || []).length ? " · " + e.sucursales.join(", ") : "") }); }))]),
            el("p", { class: "co-muted", text: "Así ve su lista. Los resultados los anota cada chica; desde aquí podés quitar clientes o pasarlos a otra chica." })]));
        var ej = eq.filter(function (e) { return e.key === S.verKey; })[0];
        if (!ej) { c.appendChild(el("p", { class: "co-muted", text: "Todavía no hay chicas en el equipo." })); return; }
        /* Una lista por sucursal: si se asignó una por error, se quita solo esa. */
        var sucsEj = {}; S.asignaciones.forEach(function (a) { if (a.lote && a.key_ejecutiva === ej.key && a.sucursal) sucsEj[a.sucursal] = (sucsEj[a.sucursal] || 0) + 1; });
        var nombresSuc = Object.keys(sucsEj);
        if (nombresSuc.length) c.appendChild(el("div", { class: "co-verlista" }, nombresSuc.map(function (sc) {
            return el("button", { "data-tot": "atencion", type: "button", class: "co-btn", text: "Quitar la lista de " + sc + " (" + sucsEj[sc] + " clientes)", onclick: function (e) { quitarListaSucursal(ej, sc, e.currentTarget); } });
        }).concat(nombresSuc.length > 1 ? [el("button", { "data-tot": "atencion", type: "button", class: "co-btn", text: "Quitar todas", onclick: function (e) { quitarListaCompleta(ej, e.currentTarget); } })] : [])));
        var box = el("div", { class: "co-verlista-caja" }); c.appendChild(box);
        window.ATC_milista.montar(box, ctxLista(ej, true));
    }

    /* ---------- piezas compartidas ---------- */
    function carteraDe(keyEjecutiva) {
        var rep = L.repartir(clientesBase(), S.equipo, S.asignaciones);
        if (keyEjecutiva !== undefined) rep = rep.filter(function (c) { return c.key_ejecutiva === keyEjecutiva; });
        return L.cartera(rep, S.ultimas, hoy());
    }
    function guionPara(lista) { return S.guiones.filter(function (g) { return (g.lista || "antiguos") === (lista || "antiguos"); })[0] || S.guiones[0] || null; }
    function filtrosClientes(lista, conEjecutiva) {
        var q = L.norm(S.buscar);
        return lista.filter(function (c) {
            if (S.filtroEstado === "seguimiento" ? !c.crm.seguimiento : (S.filtroEstado && c.crm.clave !== S.filtroEstado)) return false;
            if (S.filtroSuc && L.norm(c.sucursal) !== L.norm(S.filtroSuc)) return false;
            if (conEjecutiva && S.filtroEj && (S.filtroEj === "_sin" ? c.key_ejecutiva : c.key_ejecutiva !== S.filtroEj)) return false;
            if (q && L.norm([c.cliente, c.telefono, c.sucursal, c.paquete, c.ejecutiva].join(" ")).indexOf(q) < 0) return false;
            return true;
        });
    }
    function barraFiltros(lista, conEjecutiva) {
        var sucs = {}; lista.forEach(function (c) { if (c.sucursal) sucs[c.sucursal] = 1; });
        var estados = [["", "Todos los estados"], ["seguimiento", "Con seguimiento programado"], ["sin_contactar", "Sin contactar"]].concat(Object.keys(L.RESULTADOS).map(function (k) { return [k, L.RESULTADOS[k].texto]; }));
        var hijos = [
            el("label", { class: "co-buscar" }, ["Buscar", el("input", { type: "search", value: S.buscar, placeholder: "Nombre, teléfono, sucursal…", oninput: function (e) { S.buscar = e.target.value; repintarLista(); } })]),
            el("label", {}, ["Estado", el("select", { class: "dash-select", onchange: function (e) { S.filtroEstado = e.target.value; repintarLista(); } }, opciones(estados, S.filtroEstado))]),
            el("label", {}, ["Sucursal", el("select", { class: "dash-select", onchange: function (e) { S.filtroSuc = e.target.value; repintarLista(); } }, opciones([["", "Todas"]].concat(Object.keys(sucs).sort().map(function (s) { return [s, s]; })), S.filtroSuc))])
        ];
        if (conEjecutiva) hijos.push(el("label", {}, ["ATC", el("select", { class: "dash-select", onchange: function (e) { S.filtroEj = e.target.value; repintarLista(); } },
            opciones([["", "Todas"], ["_sin", "Sin asignar"]].concat(S.equipo.filter(activa).map(function (e) { return [e.key, e.nombre]; })), S.filtroEj))]));
        return el("div", { class: "co-filtros" }, hijos);
    }
    var repintarLista = function () {};
    function activa(e) { return Number(e.estado == null ? 1 : e.estado) > 0; }
    function estadoChip(c) {
        var e = c.crm, nodos = [chip(e.tono, e.texto)];
        if (e.seguimiento_estado === "vencido") nodos.push(chip("bad", "Seguimiento atrasado " + fecha(e.seguimiento)));
        else if (e.seguimiento_estado === "hoy") nodos.push(chip("warn", "Seguimiento hoy"));
        else if (e.seguimiento) nodos.push(el("div", { class: "co-muted", text: "Seguimiento " + fecha(e.seguimiento) }));
        if (e.contactos) nodos.push(el("div", { class: "co-muted", text: e.contactos + (e.contactos === 1 ? " contacto" : " contactos") + " · último " + fecha(e.ultimo) }));
        return el("div", { class: "co-estado-crm" }, nodos);
    }

    /* ================= Vista ejecutiva ================= */
    function formularioGestion(c, alGuardar) {
        var msg = el("p", { class: "co-msg", role: "status" });
        var canal = el("select", { name: "canal", class: "dash-select" }, opciones(Object.keys(L.CANALES).map(function (k) { return [k, L.CANALES[k]]; }), "whatsapp"));
        var resultado = el("select", { name: "resultado", class: "dash-select" }, opciones(Object.keys(L.RESULTADOS).map(function (k) { return [k, L.RESULTADOS[k].texto]; }), "interesado"));
        var prox = el("input", { type: "date", name: "proximo_seguimiento", min: hoy() });
        var nota = el("input", { type: "text", name: "nota", maxlength: "2000", placeholder: "Qué dijo, qué le ofreciste…" });
        var rapidos = el("div", { class: "co-rapidos" }, [["Mañana", 1], ["En 3 días", 3], ["En 1 semana", 7]].map(function (r) {
            return el("button", { type: "button", class: "co-btn", text: r[0], onclick: function () { var d = new Date(); d.setDate(d.getDate() + r[1]); prox.value = L.iso(d); } });
        }));
        var btn = el("button", { type: "submit", class: "co-primario", text: "Guardar gestión" });
        var f = el("form", { class: "co-inline", novalidate: true }, [
            el("strong", { text: "Registrar contacto con " + (c.cliente || "el cliente") }),
            el("label", {}, ["Canal", canal]), el("label", {}, ["Resultado", resultado]),
            el("label", {}, ["Próximo seguimiento", prox, rapidos]), el("label", { class: "co-ancho" }, ["Nota", nota]),
            btn, msg
        ]);
        f.addEventListener("submit", function (e) {
            e.preventDefault();
            if (prox.value && prox.value < hoy()) { mensaje(msg, "bad", "El seguimiento no puede ser en el pasado."); return; }
            if (!c.key_cliente || /^venta:/.test(c.key_cliente)) { mensaje(msg, "bad", "Este cliente no tiene identificador: no se puede registrar."); return; }
            btn.disabled = true; mensaje(msg, "", "Guardando…");
            llamar(T.gestionRegistrar, { key_cliente: c.key_cliente, cliente: c.cliente, sucursal: c.sucursal, lista: "antiguos", canal: canal.value, resultado: resultado.value, nota: nota.value.trim() || undefined, proximo_seguimiento: prox.value || undefined })
                .then(function () { avisar("Gestión con " + (c.cliente || "el cliente") + " guardada."); alGuardar(); })
                .catch(function (err) { btn.disabled = false; mensaje(msg, "bad", "No se guardó: " + textoError(err)); });
        });
        return f;
    }
    function accionesCliente(c, tr, columnas, yo) {
        var g = guionPara("antiguos");
        var datosG = { nombre: c.cliente, ejecutiva: (yo && yo.nombre) || "", sucursal: c.sucursal, paquete: c.paquete };
        var wa = L.linkWhatsApp(c.telefono, g ? L.rellenar(g.mensaje_whatsapp, datosG) : "");
        var cont = el("div", { class: "co-acciones" }, [
            wa ? el("a", { class: "co-btn co-wa", href: wa, target: "_blank", rel: "noopener", text: "WhatsApp" }) : null,
            c.telefono ? el("a", { class: "co-btn", href: "tel:" + String(c.telefono).replace(/[^\d+]/g, ""), text: "Llamar" }) : null
        ]);
        if (!MASTER && !S.sinHerramientas) cont.appendChild(el("button", { "data-op": "atencion", type: "button", class: "co-btn co-btn-fuerte", text: "Registrar", onclick: function () {
            var caja = el("div", { class: "co-gestion" }, [
                g && g.guion_llamada ? el("details", { class: "co-guion-mini" }, [el("summary", { text: "Ver guion de llamada" }), el("p", { text: L.rellenar(g.guion_llamada, datosG) })]) : null,
                c.ultima && c.ultima.nota ? el("p", { class: "co-muted", text: "Última nota: " + c.ultima.nota }) : null,
                formularioGestion(c, function () { cargar(); })
            ]);
            subfila(tr, caja, columnas);
        } }));
        return cont;
    }
    function tablaClientes(lista, opts) {
        var cols = [
            { t: "Cliente", v: function (c) { return el("div", {}, [el("b", { text: c.cliente || "—" }), el("div", { class: "co-muted", text: (c.telefono || "sin teléfono") + (c.paquete ? " · " + c.paquete : "") })]); } },
            { t: "Sucursal", v: function (c) { return c.sucursal; } },
            { t: "Vencido hace", num: 1, v: function (c) { return c.dias_vencido + " días"; } }
        ];
        if (opts.ejecutiva) cols.push({ t: "ATC", v: function (c) { return opts.ejecutiva(c); } });
        cols.push({ t: "Estado", v: function (c) { return estadoChip(c); } });
        cols.push({ t: "Acciones", v: function (c, tr) { return accionesCliente(c, tr, cols.length, S.yo); } });
        var LIM = 400;
        var t = tabla(cols, lista.slice(0, LIM), opts.vacio, function (c) { return c.crm.seguimiento_estado === "vencido" ? "is-atrasado" : null; });
        if (lista.length > LIM) t.appendChild(el("p", { class: "co-muted", text: "Se muestran " + LIM + " de " + lista.length + ": usa la búsqueda o los filtros para encontrar al resto." }));
        return t;
    }

    var VISTAS_EJ = {
        /* La lista que le asignó el Jefe de ATC (mi-lista.js). */
        lista: function (c) {
            if (!yoListo(c)) return;
            window.ATC_milista.montar(c, { yo: S.yo, asignaciones: S.asignaciones, ultimas: S.ultimas, llamar: llamar, avisar: avisar });
        },
        hoy: function (c) {
            if (!yoListo(c)) return;
            var mia = carteraDe(S.yo.key), h = hoy();
            var tot = L.totalesComision(S.comisiones)[S.yo.key] || { ventas: 0, comision: 0 };
            var contactadosMes = mia.filter(function (x) { return x.crm.ultimo && String(x.crm.ultimo).slice(0, 7) === h.slice(0, 7); }).length;
            var seg = mia.filter(function (x) { return x.crm.seguimiento_estado; });
            var meta = num(S.yo.meta_mensual);
            c.appendChild(el("h2", { class: "co-h2", text: "Hola, " + String(S.yo.nombre).split(" ")[0] }));
            c.appendChild(el("p", { class: "co-muted", text: "Tus sucursales: " + ((S.yo.sucursales || []).join(", ") || "ninguna asignada todavía") + "." + (REGLA ? "" : " Comisión: " + bs(COM_ATC) + " por cada cliente que vuelve a comprar dentro de los 15 días de tu contacto.") }));
            c.appendChild(kpis([
                ["Mis clientes por recuperar", mia.length.toLocaleString("es-BO"), mia.filter(function (x) { return x.crm.clave === "sin_contactar"; }).length + " sin contactar"],
                ["Seguimientos para hoy", String(seg.length), seg.filter(function (x) { return x.crm.seguimiento_estado === "vencido"; }).length + " atrasados", seg.length ? "warn" : null],
                ["Contactados este mes", String(contactadosMes)],
                ["Clientes recuperados", String(tot.ventas), meta ? "Meta del mes: " + meta + " (" + Math.round(tot.ventas / meta * 100) + "%)" : "Este mes", tot.ventas ? "ok" : null],
                ["Mi comisión del mes", bs(tot.comision), REGLA ? "Según el tipo de venta" : bs(COM_ATC) + " por cliente recuperado", tot.comision ? "ok" : null]
            ]));
            var pend = S.tareas.filter(function (t) { return !t.hecha; });
            if (pend.length) {
                c.appendChild(el("div", { class: "co-card" }, [el("h3", { class: "co-h3", text: "Tareas de Jefe de ATC" }), listaTareas(pend, true)]));
            }
            var agenda = mia.filter(function (x) { return x.crm.orden <= 2; }).slice(0, 60);
            var siguientes = mia.filter(function (x) { return x.crm.clave === "sin_contactar"; }).slice(0, 20);
            c.appendChild(el("div", { class: "co-card" }, [el("h3", { class: "co-h3", text: "Para hoy: seguimientos e interesados" }),
                tablaClientes(agenda, { vacio: "No tienes seguimientos pendientes. Sigue con los clientes sin contactar." })]));
            c.appendChild(el("div", { class: "co-card" }, [el("h3", { class: "co-h3", text: "Siguientes a contactar" }), el("p", { class: "co-muted", text: "Primero los que vencieron hace menos tiempo: son los más fáciles de recuperar." }),
                tablaClientes(siguientes, { vacio: "Ya contactaste a todos tus clientes." })]));
        },
        clientes: function (c) {
            if (!yoListo(c)) return;
            var mia = carteraDe(S.yo.key);
            c.appendChild(el("h2", { class: "co-h2", text: "Mis clientes" }));
            c.appendChild(barraFiltros(mia, false));
            var cont = el("div"); c.appendChild(cont);
            repintarLista = function () { cont.textContent = ""; var l = filtrosClientes(mia, false); cont.appendChild(el("p", { class: "co-muted", text: l.length + " de " + mia.length + " clientes" })); cont.appendChild(tablaClientes(l, { vacio: "Nada coincide con los filtros." })); };
            repintarLista();
        },
        tareas: function (c) {
            if (!yoListo(c)) return;
            c.appendChild(el("h2", { class: "co-h2", text: "Tareas e indicaciones" }));
            c.appendChild(listaTareas(S.tareas, true));
        },
        guiones: function (c) { c.appendChild(el("h2", { class: "co-h2", text: "Guiones" })); c.appendChild(listaGuiones(false)); },
        comisiones: function (c) {
            if (!yoListo(c)) return;
            var tot = L.totalesComision(S.comisiones)[S.yo.key] || { ventas: 0, comision: 0, anuladas: 0 };
            c.appendChild(el("h2", { class: "co-h2", text: "Mis comisiones · " + fecha(S.periodo.desde) + " al " + fecha(S.periodo.hasta) }));
            c.appendChild(kpis([["Clientes recuperados", String(tot.ventas)], ["Comisión", bs(tot.comision)], ["Anuladas por Jefe de ATC", String(tot.anuladas || 0)]]));
            c.appendChild(tablaComisiones(S.comisiones, false));
        }
    };
    function yoListo(c) {
        if (S.sinHerramientas) { c.appendChild(aviso("warn", "Pendiente de activación", "Tu CRM está listo, pero todavía no está activo. Cuando se activen, aquí verás tus clientes asignados.")); return false; }
        if (S.errorYo) { c.appendChild(aviso("warn", "Todavía no estás en el equipo", S.errorYo)); return false; }
        if (!S.yo) { c.appendChild(el("p", { class: "co-msg", text: "Cargando…" })); return false; }
        return true;
    }

    function listaTareas(lista, comoEjecutiva) {
        if (!lista.length) return el("p", { class: "co-muted", text: "No hay tareas." });
        return el("ul", { class: "co-tareas" }, lista.map(function (t) {
            var vencida = !t.hecha && t.fecha_limite && String(t.fecha_limite).slice(0, 10) < hoy();
            var li = el("li", { class: "co-tarea" + (t.hecha ? " is-hecha" : "") + (vencida ? " is-vencida" : "") }, [
                el("div", { class: "co-tarea-cab" }, [chip(t.prioridad === "alta" ? "bad" : t.prioridad === "baja" ? "muted" : "warn", "Prioridad " + (t.prioridad || "normal")),
                    el("b", { text: t.titulo }),
                    el("span", { class: "co-muted", text: (t.key_ejecutiva ? "Para " + (t.ejecutiva || "ti") : "Para todo el equipo") + (t.fecha_limite ? " · hasta " + fecha(t.fecha_limite) : "") + (vencida ? " · atrasada" : "") })]),
                t.indicaciones ? el("p", { class: "co-tarea-txt", text: t.indicaciones }) : null,
                t.hecha ? el("p", { class: "co-muted", text: "Hecha " + fecha(t.fecha_hecha) + (t.comentario_cierre ? ": " + t.comentario_cierre : "") }) : null
            ]);
            if (comoEjecutiva && !MASTER && !S.sinHerramientas) {
                var com = el("input", { type: "text", maxlength: "2000", placeholder: "Comentario (opcional)", "aria-label": "Comentario" });
                var msg = el("span", { class: "co-msg" });
                var eraHecha = !!t.hecha;
                var b = el("button", { type: "button", class: eraHecha ? "co-btn" : "co-primario", text: eraHecha ? "Reabrir" : "Marcar como hecha", onclick: function () {
                    b.disabled = true;
                    llamar(T.tareaCompletar, { key: t.key, hecha: !eraHecha, comentario: com.value.trim() || undefined })
                        .then(function () { avisar(eraHecha ? "Tarea reabierta." : "Tarea marcada como hecha."); cargar(); })
                        .catch(function (e) { b.disabled = false; mensaje(msg, "bad", textoError(e)); });
                } });
                li.appendChild(el("div", { class: "co-tarea-acc" }, [t.hecha ? null : com, b, msg]));
            }
            if (MASTER) li.appendChild(el("div", { class: "co-tarea-acc" }, [
                el("button", { "data-op": "atencion", type: "button", class: "co-btn", text: "Editar", onclick: function () { editarTarea(t); } }),
                el("button", { "data-tot": "atencion", type: "button", class: "co-btn", text: "Eliminar", onclick: function () { if (confirm("¿Eliminar la tarea «" + t.titulo + "»?")) llamar(T.tareaEliminar, { key: t.key }).then(function () { avisar("Tarea eliminada."); cargar(); }).catch(function (e) { avisar("No se pudo eliminar: " + textoError(e), "bad"); }); } })
            ]));
            return li;
        }));
    }
    function listaGuiones(editable) {
        if (!S.guiones.length) return el("p", { class: "co-muted", text: S.sinHerramientas ? "Los guiones aparecerán cuando se active el sistema comercial." : "Todavía no hay guiones." });
        var ej = S.yo ? S.yo.nombre : "{ejecutiva}";
        return el("div", { class: "co-guiones" }, S.guiones.map(function (g) {
            var ejemplo = { nombre: "María", ejecutiva: ej, sucursal: "Berea", paquete: "Mensual" };
            return el("article", { class: "co-card co-guion" }, [
                el("div", { class: "co-tarea-cab" }, [el("b", { text: g.titulo }), g.oferta ? chip("ok", "Oferta: " + g.oferta) : null]),
                g.guion_llamada ? el("div", {}, [el("h4", { text: "Llamada" }), el("p", { text: editable ? g.guion_llamada : L.rellenar(g.guion_llamada, ejemplo) })]) : null,
                g.mensaje_whatsapp ? el("div", {}, [el("h4", { text: "WhatsApp" }), el("p", { class: "co-wa-txt", text: editable ? g.mensaje_whatsapp : L.rellenar(g.mensaje_whatsapp, ejemplo) })]) : null,
                editable ? el("div", { class: "co-tarea-acc" }, [
                    el("button", { "data-tot": "atencion", type: "button", class: "co-btn", text: "Editar", onclick: function () { editarGuion(g); } }),
                    el("button", { "data-tot": "atencion", type: "button", class: "co-btn", text: "Eliminar", onclick: function () { if (confirm("¿Eliminar el guion «" + g.titulo + "»?")) llamar(T.guionEliminar, { key: g.key }).then(function () { avisar("Guion eliminado."); cargar(); }).catch(function (e) { avisar(textoError(e), "bad"); }); } })
                ]) : el("p", { class: "co-muted", text: "Al tocar WhatsApp en un cliente, el mensaje ya sale con su nombre." })
            ]);
        }));
    }
    function tablaComisiones(lista, conAcciones) {
        var cols = [
            { t: "Venta", v: function (x) { return fecha(x.fecha_venta); } },
            { t: "Cliente", v: function (x) { return x.cliente || nombreCliente(x.key_cliente) || ("Cliente " + String(x.key_cliente || "").slice(0, 8)); } },
            { t: "Paquete", v: function (x) { return x.paquete; } },
            { t: "Sucursal", v: function (x) { return x.sucursal; } },
            { t: "Monto", num: 1, v: function (x) { return bs(x.monto); } },
            { t: "Tipo", v: function (x) { return x.tipo && window.ATC_regla ? ATC_regla.TIPOS[x.tipo] : x.fecha_contacto ? "Contactado " + fecha(x.fecha_contacto) + " · " + (L.CANALES[x.canal] || x.canal || "") : "—"; } }
        ];
        if (conAcciones) cols.splice(1, 0, { t: "ATC", v: function (x) { return x.ejecutiva; } });
        cols.push({ t: "Comisión", num: 1, v: function (x) { return x.anulada ? el("span", {}, [chip("muted", "Anulada"), el("div", { class: "co-muted", text: x.motivo_anulacion || "" })]) : bs(x.comision); } });
        if (conAcciones) cols.push({ t: "", v: function (x, tr) {
            return x.anulada
                ? el("button", { "data-tot": "atencion", type: "button", class: "co-btn", text: "Restaurar", onclick: function () { llamar(T.comisionRestaurar, { key_paquete_venta_usuario: x.key_paquete_venta_usuario }).then(function () { avisar("Comisión restaurada."); cargar(); }).catch(function (e) { avisar(textoError(e), "bad"); }); } })
                : el("button", { "data-tot": "atencion", type: "button", class: "co-btn", text: "Anular", onclick: function () {
                    var motivo = el("input", { type: "text", maxlength: "300", placeholder: "Ej.: el cliente ya había reservado solo", "aria-label": "Motivo" });
                    var msg = el("span", { class: "co-msg" });
                    var f = el("form", { class: "co-inline", novalidate: true }, [el("label", { class: "co-ancho" }, ["Motivo de la anulación", motivo]), el("button", { type: "submit", class: "co-peligro", text: "Anular comisión" }), msg]);
                    f.addEventListener("submit", function (e) {
                        e.preventDefault();
                        if (!motivo.value.trim()) { mensaje(msg, "bad", "Escribe el motivo."); return; }
                        llamar(T.comisionAnular, { key_paquete_venta_usuario: x.key_paquete_venta_usuario, motivo: motivo.value.trim() }).then(function () { avisar("Comisión anulada."); cargar(); }).catch(function (err) { mensaje(msg, "bad", textoError(err)); });
                    });
                    subfila(tr, f, cols.length);
                } });
        } });
        return tabla(cols, lista, "No hay ventas atribuidas en este período.");
    }

    function nombreCliente(k) {
        if (!k) return "";
        for (var i = 0; i < S.vencidos.length; i++) if ((S.vencidos[i].key_usuario || S.vencidos[i].key_cliente) === k) return String(S.vencidos[i].cliente || "").trim();
        return "";
    }

    /* ================= Vista master (Atención al Cliente) ================= */
    function pendienteMaster(c) {
        if (!S.sinHerramientas) return false;
        c.appendChild(aviso("warn", "Pendiente de activación", "El sistema comercial está listo, pero todavía no está activo. Mientras tanto puedes ver los clientes antiguos por sucursal en «Reparto por sucursal»."));
        return true;
    }
    var VISTAS_MASTER = {
        /* Campañas con paquete exclusivo: cuánto se vendió a cada lista y qué ventas del paquete fueron a personas fuera de la lista. */
        campanas: function (c) {
            c.appendChild(el("h2", { class: "co-h2", text: "Campañas y control de caja · " + fecha(S.periodo.desde) + " al " + fecha(S.periodo.hasta) }));
            c.appendChild(el("p", { class: "co-muted", text: "Cuando en el Plan de hoy un grupo tiene «paquete exclusivo», solo los clientes de esa lista lo pueden comprar. Aquí se ve cuánto se vendió a cada lista y, en rojo, las ventas de esos paquetes a personas que no estaban en ninguna lista habilitada." }));
            var caja = el("div", {}, [el("p", { class: "co-muted", text: "Cargando campañas…" })]);
            c.appendChild(caja);
            llamar("comercial_campanas", S.periodo).then(function (r) {
                caja.textContent = "";
                var camps = (r && r.filas) || [], al = (r && r.alertas) || [];
                caja.appendChild(kpis([
                    ["Campañas con paquete exclusivo", String(camps.length)],
                    ["Clientes habilitados", camps.reduce(function (a, x) { return a + x.habilitados; }, 0).toLocaleString("es-BO")],
                    ["Vendidos a la lista", String(camps.reduce(function (a, x) { return a + x.vendidas; }, 0)), "ventas del paquete exclusivo", "ok"],
                    ["Ventas fuera de la lista", String(al.length), al.length ? "revisar con la sucursal y el cajero" : "todo en orden", al.length ? "bad" : "ok"]
                ]));
                if (al.length) caja.appendChild(el("div", { class: "co-card co-alerta-caja" }, [el("h3", { class: "co-h3 co-h3-ico" }, [window.CMI ? window.CMI("alerta") : null, "Paquete exclusivo vendido a personas fuera de la lista"]), tabla([
                    { t: "Fecha", v: function (f) { return fecha(f.fecha) + " " + String(f.fecha).slice(11, 16); } }, { t: "Paquete", v: function (f) { return f.paquete; } },
                    { t: "Cliente", v: function (f) { return f.cliente || "—"; } }, { t: "Sucursal", v: function (f) { return f.sucursal; } },
                    { t: "Cajero", v: function (f) { return f.cajero || "—"; } }, { t: "Monto", num: 1, v: function (f) { return bs(f.monto); } }
                ], al, "")]));
                caja.appendChild(el("div", { class: "co-card" }, [el("h3", { class: "co-h3", text: "Campañas" }), tabla([
                    { t: "Desde", v: function (f) { return fecha(f.fecha); } }, { t: "Grupo", v: function (f) { return f.titulo; } },
                    { t: "Paquete exclusivo", v: function (f) { return f.paquete; } }, { t: "Habilitados", num: 1, v: function (f) { return String(f.habilitados); } },
                    { t: "Vendidos", num: 1, v: function (f) { return el("b", { text: String(f.vendidas) }); } },
                    { t: "Conversión", num: 1, v: function (f) { return f.habilitados ? Math.round(f.vendidas / f.habilitados * 100) + "%" : "—"; } },
                    { t: "ATC", v: function (f) { return f.atc.map(function (a) { return String(a.ejecutiva).split(" ")[0] + " (" + a.clientes + ")"; }).join(", ") || "—"; } }
                ], camps, "Todavía no hay campañas con paquete exclusivo. En el Plan de hoy, edita un grupo y elige su «paquete exclusivo» antes de asignar las listas.")]));
            }).catch(function (e) { caja.textContent = ""; caja.appendChild(aviso("bad", "No se pudieron cargar las campañas", textoError(e))); });
        },
        resumen: function (c) {
            var todos = carteraDe(), sin = todos.filter(function (x) { return !x.key_ejecutiva; }).length;
            var com = L.totalesComision(S.comisiones), totalCom = 0, totalVentas = 0;
            Object.keys(com).forEach(function (k) { totalCom += com[k].comision; totalVentas += com[k].ventas; });
            var contactados = todos.filter(function (x) { return x.crm.ultimo && String(x.crm.ultimo).slice(0, 10) >= S.periodo.desde; }).length;
            c.appendChild(el("h2", { class: "co-h2", text: "Recuperación de clientes antiguos" }));
            c.appendChild(el("p", { class: "co-muted", text: "Clientes que vencieron hace entre 1 y 6 meses. Período de ventas y comisiones: " + fecha(S.periodo.desde) + " al " + fecha(S.periodo.hasta) + "." }));
            c.appendChild(kpis([
                ["Clientes antiguos por recuperar", todos.length.toLocaleString("es-BO"), sin ? sin + " sin ATC asignado" : "Todos asignados", sin ? "warn" : null],
                ["Contactados en el período", contactados.toLocaleString("es-BO"), todos.length ? Math.round(contactados / todos.length * 100) + "% de la cartera" : ""],
                ["Seguimientos atrasados", String(todos.filter(function (x) { return x.crm.seguimiento_estado === "vencido"; }).length), "Clientes con seguimiento vencido", null],
                ["Clientes recuperados", String(totalVentas), "Ventas atribuidas a un ATC", totalVentas ? "ok" : null],
                ["Comisiones a pagar", bs(totalCom), REGLA ? "Según el tipo de venta" : bs(COM_ATC) + " por cliente recuperado"]
            ]));
            if (pendienteMaster(c)) return;
            c.appendChild(el("div", { class: "co-card" }, [el("h3", { class: "co-h3", text: "Ranking del equipo" }), tablaEquipo(false)]));
            var atrasadas = S.tareas.filter(function (t) { return !t.hecha && t.fecha_limite && String(t.fecha_limite).slice(0, 10) < hoy(); });
            if (atrasadas.length) c.appendChild(el("div", { class: "co-card" }, [el("h3", { class: "co-h3", text: "Tareas atrasadas" }), listaTareas(atrasadas, false)]));
        },
        equipo: function (c) {
            c.appendChild(el("h2", { class: "co-h2", text: "ATC por sucursal" }));
            if (pendienteMaster(c)) return;
            if (window.ATC_puestos) {
                var cajaP = el("div", { class: "ps" }); c.appendChild(cajaP);
                ATC_puestos.montar(cajaP, { equipo: S.equipo, sucursales: S.sucursales, asignaciones: S.asignaciones, planilla: S.roster || [], quitadas: S.quitadas || {}, llamar: llamar, avisar: avisar, recargar: cargar, textoError: textoError,
                    baja: function (e) { return llamar(T.ejecutivaGuardar, { data: { key: e.key, nombre: e.nombre, telefono: e.telefono || undefined, sucursales: [], meta_mensual: Number(e.meta_mensual) || 0, estado: 0 } }); } });
            }
            var mas = el("details", { class: "ps-mas" }, [el("summary", { text: "Resultados, metas y planilla" })]); c.appendChild(mas); c = mas;
            c.appendChild(el("p", { class: "co-muted", text: "Cada ATC aparece aquí la primera vez que ingresa al centro de mando con su usuario del ERP (rol «Atención al Cliente · CM», permiso «atencion»). Con «Editar» le cambiás la meta y el teléfono." }));
            c.appendChild(el("div", { id: "co-form-ej" }));
            c.appendChild(el("div", { class: "co-card" }, [tablaEquipo(true)]));
            c.appendChild(tarjetaPlanilla());
        },
        reparto: function (c) {
            var rep = L.repartir(clientesBase(), S.equipo, S.asignaciones), porSuc = {};
            rep.forEach(function (x) { var k = x.sucursal || "Sin sucursal"; var f = porSuc[k] || (porSuc[k] = { sucursal: k, clientes: 0, sin: 0, ej: {} }); f.clientes++; if (!x.key_ejecutiva) f.sin++; else f.ej[x.ejecutiva] = (f.ej[x.ejecutiva] || 0) + 1; });
            S.sucursales.forEach(function (s) { if (!Object.keys(porSuc).some(function (k) { return L.norm(k) === L.norm(s); })) porSuc[s] = { sucursal: s, clientes: 0, sin: 0, ej: {} }; });
            var lista = Object.keys(porSuc).map(function (k) { return porSuc[k]; }).sort(function (a, b) { return b.clientes - a.clientes; });
            c.appendChild(el("h2", { class: "co-h2", text: "Reparto por sucursal" }));
            c.appendChild(el("p", { class: "co-muted", text: "Cada ATC recibe los clientes antiguos de sus sucursales. Si dos ATC comparten sucursal (lo normal), los clientes se reparten en partes iguales. Para cambiar las sucursales de un ATC, edítalo en «Equipo»." }));
            c.appendChild(el("div", { class: "co-card" }, [tabla([
                { t: "Sucursal", v: function (f) { return f.sucursal; } },
                { t: "Clientes antiguos", num: 1, v: function (f) { return f.clientes.toLocaleString("es-BO"); } },
                { t: "ATC", v: function (f) { var n = Object.keys(f.ej); return n.length ? n.map(function (k) { return k + " (" + f.ej[k] + ")"; }).join(", ") : chip(f.clientes ? "bad" : "muted", f.clientes ? "Sin cobertura" : "—"); } },
                { t: "Sin asignar", num: 1, v: function (f) { return f.sin ? chip("bad", String(f.sin)) : "0"; } }
            ], lista, "No hay clientes antiguos.")]));
        },
        clientes: function (c) {
            var todos = carteraDe();
            c.appendChild(el("h2", { class: "co-h2", text: "Clientes antiguos" }));
            c.appendChild(barraFiltros(todos, true));
            var cont = el("div"); c.appendChild(cont);
            var ejecutivaCelda = function (x) {
                if (S.sinHerramientas) return x.ejecutiva || "—";
                var sel = el("select", { class: "dash-select co-sel-mini", "aria-label": "ATC de " + (x.cliente || "cliente"), onchange: function () {
                    var v = sel.value;
                    llamar(T.asignar, { key_cliente: x.key_cliente, key_ejecutiva: v === "_auto" ? null : v, motivo: "Reasignado por Jefe de ATC" })
                        .then(function () { avisar((x.cliente || "Cliente") + (v === "_auto" ? " vuelve al reparto por sucursal." : " reasignado.")); cargar(); })
                        .catch(function (e) { avisar("No se pudo reasignar: " + textoError(e), "bad"); });
                } }, opciones([["_auto", "Por sucursal" + (x.asignacion === "sucursal" ? " (" + x.ejecutiva + ")" : "")]].concat(S.equipo.filter(activa).map(function (e) { return [e.key, e.nombre]; })), x.asignacion === "manual" ? x.key_ejecutiva : "_auto"));
                return el("div", {}, [sel, x.asignacion === "manual" ? el("div", { class: "co-muted", text: "Asignado a mano" }) : x.asignacion === "sin_asignar" ? chip("bad", "Sin asignar") : null]);
            };
            repintarLista = function () { cont.textContent = ""; var l = filtrosClientes(todos, true); cont.appendChild(el("p", { class: "co-muted", text: l.length + " de " + todos.length + " clientes" })); if (window.MCENV) cont.appendChild(window.MCENV.boton(l)); cont.appendChild(tablaClientes(l, { ejecutiva: ejecutivaCelda, vacio: "Nada coincide con los filtros." })); };
            repintarLista();
        },
        tareas: function (c) {
            c.appendChild(el("h2", { class: "co-h2", text: "Tareas e indicaciones" }));
            if (pendienteMaster(c)) return;
            c.appendChild(el("div", { class: "co-fila" }, [el("button", { "data-tot": "atencion", type: "button", class: "co-primario", text: "Nueva tarea", onclick: function () { editarTarea(null); } })]));
            c.appendChild(el("div", { id: "co-form-tarea" }));
            var pend = S.tareas.filter(function (t) { return !t.hecha; }), hechas = S.tareas.filter(function (t) { return t.hecha; });
            c.appendChild(el("div", { class: "co-card" }, [el("h3", { class: "co-h3", text: "Pendientes (" + pend.length + ")" }), listaTareas(pend, false)]));
            c.appendChild(el("div", { class: "co-card" }, [el("h3", { class: "co-h3", text: "Hechas (" + hechas.length + ")" }), listaTareas(hechas.slice(0, 50), false)]));
        },
        guiones: function (c) {
            c.appendChild(el("h2", { class: "co-h2", text: "Guiones de llamada y WhatsApp" }));
            if (pendienteMaster(c)) return;
            c.appendChild(el("p", { class: "co-muted", text: "Usa {nombre}, {ejecutiva} (el nombre del ATC), {sucursal} y {paquete}: se reemplazan solos con los datos de cada cliente." }));
            c.appendChild(el("div", { class: "co-fila" }, [el("button", { "data-tot": "atencion", type: "button", class: "co-primario", text: "Nuevo guion", onclick: function () { editarGuion(null); } })]));
            c.appendChild(el("div", { id: "co-form-guion" }));
            c.appendChild(listaGuiones(true));
        },
        comisiones: function (c) {
            c.appendChild(el("h2", { class: "co-h2", text: "Comisiones · " + fecha(S.periodo.desde) + " al " + fecha(S.periodo.hasta) }));
            if (pendienteMaster(c)) return;
            c.appendChild(el("p", { class: "co-muted", text: (REGLA ? "Desde el " + fecha(REGLA.desde) + " la venta es de la ATC que la cobró en su caja. Antes de esa fecha: de la que hizo el último contacto en los 15 días previos. Si una" : "Una venta es del ATC que hizo el último contacto con ese cliente dentro de los 15 días anteriores a la compra. Si una") + " comisión no corresponde, anúlala con el motivo." }));
            var t = L.totalesComision(S.comisiones);
            c.appendChild(el("div", { class: "co-card" }, [el("h3", { class: "co-h3", text: "A pagar por ATC" }), tabla([
                { t: "ATC", v: function (f) { return f.ejecutiva; } },
                { t: "Clientes recuperados", num: 1, v: function (f) { return f.ventas; } },
                { t: "Vendido", num: 1, v: function (f) { return bs(f.monto_vendido); } },
                { t: "Anuladas", num: 1, v: function (f) { return f.anuladas; } },
                { t: "Comisión a pagar", num: 1, v: function (f) { return el("b", { text: bs(f.comision) }); } }
            ], Object.keys(t).map(function (k) { return t[k]; }).sort(function (a, b) { return b.comision - a.comision; }), "Todavía no hay ventas atribuidas."),
                el("button", { type: "button", class: "co-btn", text: "Descargar detalle (CSV)", onclick: descargarComisiones })]));
            c.appendChild(el("div", { class: "co-card" }, [el("h3", { class: "co-h3", text: "Detalle de ventas atribuidas" }), tablaComisiones(S.comisiones, true)]));
        },
        actividad: function (c) {
            c.appendChild(el("h2", { class: "co-h2", text: "Actividad del equipo" }));
            if (pendienteMaster(c)) return;
            c.appendChild(el("div", { class: "co-card" }, [tabla([
                { t: "Fecha", v: function (g) { return fecha(g.fecha_on) + " " + String(g.fecha_on || "").slice(11, 16); } },
                { t: "ATC", v: function (g) { return g.ejecutiva; } },
                { t: "Cliente", v: function (g) { return el("div", {}, [g.cliente || "—", el("div", { class: "co-muted", text: g.sucursal || "" })]); } },
                { t: "Canal", v: function (g) { return L.CANALES[g.canal] || g.canal; } },
                { t: "Resultado", v: function (g) { var r = L.RESULTADOS[g.resultado] || L.RESULTADOS.otro; return chip(r.tono, r.texto); } },
                { t: "Nota", v: function (g) { return g.nota; } },
                { t: "Seguimiento", v: function (g) { return g.proximo_seguimiento ? fecha(g.proximo_seguimiento) : "—"; } }
            ], S.gestiones.slice(0, 500), "Sin gestiones en el período.")]));
        }
    };

    function tablaEquipo(conAcciones) {
        var cartera = carteraDe(), porEj = {};
        cartera.forEach(function (x) { if (x.key_ejecutiva) { var f = porEj[x.key_ejecutiva] || (porEj[x.key_ejecutiva] = { clientes: 0, sin: 0 }); f.clientes++; if (x.crm.clave === "sin_contactar") f.sin++; } });
        var res = {}; S.resumen.forEach(function (r) { res[r.key_ejecutiva] = r; });
        var com = L.totalesComision(S.comisiones);
        var lista = S.equipo.filter(activa).map(function (e) { return Object.assign({}, e, res[e.key] || {}, { cartera: porEj[e.key] || { clientes: 0, sin: 0 }, com: com[e.key] || { ventas: 0, comision: 0 } }); })
            .sort(function (a, b) { return b.com.ventas - a.com.ventas || num(b.gestiones) - num(a.gestiones); });
        var cols = [
            { t: "ATC", v: function (e) { return el("div", {}, [el("b", { text: e.nombre }), el("div", { class: "co-muted", text: (e.sucursales || []).join(", ") || "Sin sucursales" })]); } },
            { t: "Clientes", num: 1, v: function (e) { return el("div", {}, [String(e.cartera.clientes), el("div", { class: "co-muted", text: e.cartera.sin + " sin contactar" })]); } },
            { t: "Gestiones", num: 1, v: function (e) { return num(e.gestiones); } },
            { t: "Contactados", num: 1, v: function (e) { return num(e.contactados); } },
            { t: "Interesados", num: 1, v: function (e) { return num(e.interesados); } },
            { t: "Seguim. atrasados", num: 1, v: function (e) { return num(e.seguimientos_vencidos) ? chip("bad", String(e.seguimientos_vencidos)) : "0"; } },
            { t: "Recuperados", num: 1, v: function (e) { return el("div", {}, [String(e.com.ventas), num(e.meta_mensual) ? el("div", { class: "co-meta" }, [el("span", { style: "width:" + Math.min(100, e.com.ventas / num(e.meta_mensual) * 100).toFixed(0) + "%" })]) : null, num(e.meta_mensual) ? el("div", { class: "co-muted", text: "meta " + e.meta_mensual }) : null]); } },
            { t: "Comisión", num: 1, v: function (e) { return bs(e.com.comision); } },
            { t: "Tareas pend.", num: 1, v: function (e) { return num(e.tareas_pendientes); } }
        ];
        if (conAcciones) cols.push({ t: "", v: function (e) { return el("button", { "data-tot": "atencion", type: "button", class: "co-btn", text: "Editar", onclick: function () { editarEjecutiva(e); } }); } });
        return tabla(cols, lista, "Todavía no ingresó ningún ATC. Aparecen aquí la primera vez que entran con su usuario del ERP.");
    }

    /* ----- formularios del master ----- */
    function editarEjecutiva(e) {
        var cont = $("#co-form-ej"); if (!cont) { S.tab = "equipo"; pintar(); cont = $("#co-form-ej"); }
        cont.textContent = "";
        var msg = el("p", { class: "co-msg", role: "status" });
        var nombre = el("input", { type: "text", maxlength: "120", value: e ? e.nombre : "", required: true });
        var tel = el("input", { type: "tel", maxlength: "40", value: e ? e.telefono || "" : "" });
        var meta = el("input", { type: "number", min: "0", max: "10000", step: "1", value: e ? e.meta_mensual || 0 : 20 });
        var keyUsuario = e ? (e.key_usuario || e.key) : null;
        var marcadas = {}; (e ? e.sucursales || [] : []).forEach(function (s) { marcadas[L.norm(s)] = true; });
        var nombresSuc = S.sucursales.length ? S.sucursales : Object.keys(clientesBase().reduce(function (a, c) { if (c.sucursal) a[c.sucursal] = 1; return a; }, {}));
        var checks = nombresSuc.slice().sort().map(function (s) { return el("label", { class: "co-check" }, [el("input", { type: "checkbox", value: s, checked: !!marcadas[L.norm(s)] }), s]); });
        var f = el("form", { class: "co-card co-form", novalidate: true }, [
            el("h3", { class: "co-h3", text: "Editar a " + (e ? e.nombre : "") }),
            el("p", { class: "co-muted co-ancho", text: "Usuario del ERP de " + (e ? e.nombre : "") }),
            el("label", {}, ["Nombre", nombre]), el("label", {}, ["Teléfono", tel]), el("label", {}, ["Meta mensual (clientes recuperados)", meta]),
            el("fieldset", { class: "co-ancho co-checks" }, [el("legend", { text: "Sucursales que atiende" })].concat(checks)),
            el("div", { class: "co-acciones co-ancho" }, [el("button", { type: "submit", class: "co-primario", text: "Guardar" }),
                e ? el("button", { type: "button", class: "co-peligro", text: "Dar de baja", onclick: function () { if (confirm("¿Dar de baja a " + e.nombre + "? Sus clientes vuelven al reparto por sucursal.")) guardar(0); } }) : null,
                el("button", { type: "button", class: "co-btn", text: "Cancelar", onclick: function () { cont.textContent = ""; } }), msg])
        ]);
        function guardar(estado) {
            if (!keyUsuario) { mensaje(msg, "bad", "Falta el ATC."); return; }
            if (!nombre.value.trim()) { mensaje(msg, "bad", "Escribe el nombre."); return; }
            var sucs = checks.map(function (l) { return l.querySelector("input"); }).filter(function (i) { return i.checked; }).map(function (i) { return i.value; });
            mensaje(msg, "", "Guardando…");
            llamar(T.ejecutivaGuardar, { data: { key: e ? e.key : undefined, key_usuario: keyUsuario, nombre: nombre.value.trim(), telefono: tel.value.trim() || undefined, sucursales: sucs, meta_mensual: Math.max(0, parseInt(meta.value, 10) || 0), estado: estado == null ? 1 : estado } })
                .then(function () { avisar(estado === 0 ? e.nombre + " dado de baja." : "ATC guardado."); cont.textContent = ""; cargar(); })
                .catch(function (err) { mensaje(msg, "bad", textoError(err)); });
        }
        f.addEventListener("submit", function (ev) { ev.preventDefault(); guardar(); });
        cont.appendChild(f);
        nombre.focus();
    }
    function editarTarea(t) {
        var cont = $("#co-form-tarea"); if (!cont) { S.tab = "tareas"; pintar(); cont = $("#co-form-tarea"); }
        cont.textContent = "";
        var msg = el("p", { class: "co-msg", role: "status" });
        var titulo = el("input", { type: "text", maxlength: "200", value: t ? t.titulo : "", placeholder: "Ej.: Llamar a 30 clientes antiguos de Berea" });
        var ind = el("textarea", { rows: "4", maxlength: "4000", placeholder: "Indicaciones: qué ofrecer, a quién priorizar, cómo reportar…" }); ind.value = t ? t.indicaciones || "" : "";
        var para = el("select", { class: "dash-select" }, opciones([["", "Todo el equipo"]].concat(S.equipo.filter(activa).map(function (e) { return [e.key, e.nombre]; })), t ? t.key_ejecutiva || "" : ""));
        var prio = el("select", { class: "dash-select" }, opciones([["alta", "Alta"], ["normal", "Normal"], ["baja", "Baja"]], t ? t.prioridad : "normal"));
        var lim = el("input", { type: "date", value: t && t.fecha_limite ? String(t.fecha_limite).slice(0, 10) : "" });
        var f = el("form", { class: "co-card co-form", novalidate: true }, [
            el("h3", { class: "co-h3", text: t ? "Editar tarea" : "Nueva tarea" }),
            el("label", { class: "co-ancho" }, ["Tarea", titulo]), el("label", { class: "co-ancho" }, ["Indicaciones", ind]),
            el("label", {}, ["Para", para]), el("label", {}, ["Prioridad", prio]), el("label", {}, ["Fecha límite", lim]),
            el("div", { class: "co-acciones co-ancho" }, [el("button", { type: "submit", class: "co-primario", text: "Guardar tarea" }), el("button", { type: "button", class: "co-btn", text: "Cancelar", onclick: function () { cont.textContent = ""; } }), msg])
        ]);
        f.addEventListener("submit", function (ev) {
            ev.preventDefault();
            if (!titulo.value.trim()) { mensaje(msg, "bad", "Escribe la tarea."); return; }
            mensaje(msg, "", "Guardando…");
            llamar(T.tareaGuardar, { data: { key: t ? t.key : undefined, titulo: titulo.value.trim(), indicaciones: ind.value.trim() || undefined, key_ejecutiva: para.value || undefined, prioridad: prio.value, fecha_limite: lim.value || undefined } })
                .then(function () { avisar("Tarea guardada."); cont.textContent = ""; cargar(); })
                .catch(function (err) { mensaje(msg, "bad", textoError(err)); });
        });
        cont.appendChild(f); titulo.focus();
    }
    function editarGuion(g) {
        var cont = $("#co-form-guion"); if (!cont) { S.tab = "guiones"; pintar(); cont = $("#co-form-guion"); }
        cont.textContent = "";
        var msg = el("p", { class: "co-msg", role: "status" });
        var titulo = el("input", { type: "text", maxlength: "200", value: g ? g.titulo : "" });
        var oferta = el("input", { type: "text", maxlength: "300", value: g ? g.oferta || "" : "", placeholder: "Ej.: 2x1 en noviembre" });
        var llamada = el("textarea", { rows: "5", maxlength: "4000" }); llamada.value = g ? g.guion_llamada || "" : "";
        var wa = el("textarea", { rows: "3", maxlength: "1000" }); wa.value = g ? g.mensaje_whatsapp || "" : "";
        var orden = el("input", { type: "number", step: "1", value: g ? g.orden || 0 : 0 });
        var f = el("form", { class: "co-card co-form", novalidate: true }, [
            el("h3", { class: "co-h3", text: g ? "Editar guion" : "Nuevo guion" }),
            el("label", {}, ["Título", titulo]), el("label", {}, ["Oferta (opcional)", oferta]), el("label", {}, ["Orden", orden]),
            el("label", { class: "co-ancho" }, ["Guion de llamada", llamada]), el("label", { class: "co-ancho" }, ["Mensaje de WhatsApp", wa]),
            el("div", { class: "co-acciones co-ancho" }, [el("button", { type: "submit", class: "co-primario", text: "Guardar guion" }), el("button", { type: "button", class: "co-btn", text: "Cancelar", onclick: function () { cont.textContent = ""; } }), msg])
        ]);
        f.addEventListener("submit", function (ev) {
            ev.preventDefault();
            if (!titulo.value.trim()) { mensaje(msg, "bad", "Escribe el título."); return; }
            mensaje(msg, "", "Guardando…");
            llamar(T.guionGuardar, { data: { key: g ? g.key : undefined, lista: "antiguos", titulo: titulo.value.trim(), oferta: oferta.value.trim() || undefined, guion_llamada: llamada.value.trim() || undefined, mensaje_whatsapp: wa.value.trim() || undefined, orden: parseInt(orden.value, 10) || 0 } })
                .then(function () { avisar("Guion guardado."); cont.textContent = ""; cargar(); })
                .catch(function (err) { mensaje(msg, "bad", textoError(err)); });
        });
        cont.appendChild(f); titulo.focus();
    }
    function descargarComisiones() {
        var esc = function (v) { var s = v == null ? "" : String(v); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
        var filasCsv = [["Fecha venta", "ATC", "Cliente", "Paquete", "Sucursal", "Monto", "Fecha contacto", "Canal", "Comisión", "Anulada", "Motivo anulación"]]
            .concat(S.comisiones.map(function (x) { return [String(x.fecha_venta || "").slice(0, 10), x.ejecutiva, x.cliente || x.key_cliente, x.paquete, x.sucursal, x.monto, String(x.fecha_contacto || "").slice(0, 10), x.canal, x.comision, x.anulada ? "sí" : "no", x.motivo_anulacion || ""]; }));
        var blob = new Blob(["﻿" + filasCsv.map(function (f) { return f.map(esc).join(";"); }).join("\r\n")], { type: "text/csv;charset=utf-8" });
        var a = el("a", { href: URL.createObjectURL(blob), download: "comisiones-" + S.periodo.desde + "-a-" + S.periodo.hasta + ".csv" });
        document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }

    function avisar(t, tono) { var m = $("#co-aviso"); mensaje(m, tono || "ok", t); clearTimeout(avisar.t); avisar.t = setTimeout(function () { m.textContent = ""; }, 8000); }

    /* ---------- arranque ---------- */
    /* Botón «Atrás»: vuelve a la pestaña anterior. */
    window.addEventListener("popstate", function () {
        var h = location.hash.slice(1), tabs = pestanas();
        if (h && tabs.some(function (t) { return t[0] === h; }) && h !== S.tab) { S.tab = h; pintar(); }
        else if (!h && tabs[0] && S.tab !== tabs[0][0]) { S.tab = tabs[0][0]; pintar(); }
    });
    /* «Abrir lista» del tablero «Clientes para atender» (atencion.html embebido): las listas de clientes con plan
       se abren en «Seguimiento de clientes», con su mensaje y su paquete. */
    window.addEventListener("message", function (e) {
        if (e.origin !== location.origin || !e.data || e.data.cm !== "fidel" || !MASTER) return;
        if (!pestanas().some(function (t) { return t[0] === TAB_FIDEL[0]; })) return;
        S.fidLista = e.data.lista || null; S.fidSuc = e.data.sucursal || null; S.tab = TAB_FIDEL[0];
        try { history.pushState(null, "", location.search + "#" + TAB_FIDEL[0]); } catch (x) {}
        pintar(); window.scrollTo(0, 0);
    });
    function arrancar() {
    /* La ATC ve sus comisiones del período de pago (del 26 al 25), no del mes calendario. */
    if (!MASTER && window.ATC_milista && ATC_milista.periodoPago) { var pp = ATC_milista.periodoPago(); S.periodo = { desde: pp.desde, hasta: hoy() < pp.hasta ? hoy() : pp.hasta }; }
    $("#co-titulo").textContent = MASTER ? "Jefe de ATC" : "Mi tablero comercial";
    $("#co-sub").textContent = MASTER
        ? "Asigna las listas y campañas a cada ATC, sigue cómo vende cada una, lo que gana y lo que se paga en comisiones."
        : "Lo que vas ganando, tus ventas y tus clientes para llamar y escribir.";
    var ceja = raiz.querySelector(".co-eyebrow"); if (ceja) ceja.textContent = "Calistenia Company · " + (MASTER ? "Jefe de ATC" : "Atención al Cliente (ATC)");
    var mes = $("#co-mes");
    mes.value = S.periodo.desde.slice(0, 7); mes.max = hoy().slice(0, 7);
    mes.addEventListener("change", function () {
        if (!/^\d{4}-\d{2}$/.test(mes.value)) return;
        var p = mes.value.split("-"), ini = new Date(+p[0], +p[1] - 1, 1), fin = new Date(+p[0], +p[1], 0);
        S.periodo = { desde: L.iso(ini), hasta: L.iso(fin) < hoy() ? L.iso(fin) : hoy() };
        cargar();
    });
    $("#co-actualizar").addEventListener("click", function () { if (window.CM && window.CM.borrarMemoria) window.CM.borrarMemoria(); cargar(); });
    cargar();
    setInterval(function () { if (!document.hidden && !raiz.querySelector(".co-subfila, .co-form")) cargar(); }, 10 * 60000);
    /* El Panel de ventas se actualiza solo cada 2 minutos. */
    setInterval(function () { if (MASTER && S.tab === "panel" && !document.hidden && puedeRepintar()) cargar({ ligero: true }); }, 2 * 60000);
    }
    function pedirDatosCalistenia() {
        if (window.CM.conSesion()) return false;
        mensaje($("#co-estado"), "", "Conectando los datos de Calistenia…");
        window.CM.iniciarSesion(location.pathname.split("/").pop() + location.hash);
        return true;
    }
    (window.CMFB ? CMFB.listo : Promise.resolve()).then(function () {
        if (!MASTER && !ES_ATC) {
            mensaje($("#co-estado"), "warn", "Tu usuario del ERP no tiene el permiso de Jefe de ATC («jefe_atc») ni de Atención al Cliente («atencion») en /centro_mando.");
            return;
        }
        if (window.CMFB && !CMFB.sesionVigente() && MASTER) {
            /* Sin sesión de datos: Jefe de ATC igual ve Atención y retención (datos del MCP). */
            SOLO_ATENCION = true;
            $("#co-titulo").textContent = "Jefe de ATC";
            $("#co-sub").textContent = "Lo urgente de hoy, clientes para recuperar y cuidar, y las listas para los ATC. Para el CRM de los ATC, vuelve a ingresar con tu usuario del ERP.";
            var herr = raiz.querySelector(".co-herr"); if (herr) herr.hidden = true;
            mensaje($("#co-estado"), "", "");
            S.tab = window.ATC_plan ? TAB_PLAN[0] : TAB_ATENCION[0];
            pintar();
            return;
        }
        /* Sin Firebase o con el rol de Jefe de ATC hacen falta los datos de Calistenia; la ATC entra sin ellos. */
        if ((!window.CMFB || MASTER) && pedirDatosCalistenia()) return;
        arrancar();
    });
})();
