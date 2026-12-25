/* =====================================================================================================
   Rendimiento de promociones · pantalla (Marketing, Dirección y Administración). Bolivia y Paraguay (?pais=paraguay).
   1. Lee las ventas de paquetes (listar_ventas) desde 12 meses antes del período hasta hoy, mes por mes, y los paquetes
      (listar_paquetes). Bolivia: MCP de Calistenia; Paraguay: su ERP (py-datos.js responde igual).
   2. Los meses ya cerrados se guardan en este navegador (IndexedDB, solo claves de cliente, sin nombres) para no volver
      a pedirlos: la primera vez tarda, después solo se lee el mes en curso.
   3. El cálculo está en promociones-logica.js (PROMO_LOGICA.analizar).
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", HY = window.CM_PAIS === "hybrid", L = window.PROMO_LOGICA;
    var PAIS = PY ? "paraguay" : HY ? "hybrid" : "bolivia";
    var MON = PY ? "Gs" : "Bs", TZ = PY ? "America/Asuncion" : "America/La_Paz";
    var $ = function (id) { return document.getElementById(id); };

    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) {
            var v = attrs[k];
            if (k === "text") e.textContent = v; else if (k === "class") e.className = v;
            else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v);
            else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v);
        });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function plata(n) { return MON + " " + Math.round(Number(n) || 0).toLocaleString(PY ? "es-PY" : "es-BO"); }
    function pct(x) { return x == null || !isFinite(x) ? "—" : Math.round(x * 100) + " %"; }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
    function fecha(f) { var p = f.split("-"); return p[2] + "/" + p[1] + "/" + p[0]; }
    function parse(r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } r = r || {}; if (r.result && !r.filas && !Array.isArray(r.result)) r = r.result; if (r.error) throw new Error(typeof r.error === "string" ? r.error : r.error.message || "Error del sistema"); return r; }

    /* ---------- guardado local de meses cerrados ---------- */
    var BD = null;
    function bd() {
        if (BD) return BD;
        BD = new Promise(function (ok) {
            try {
                var q = indexedDB.open("cm_promociones", 1);
                q.onupgradeneeded = function () { q.result.createObjectStore("meses"); };
                q.onsuccess = function () { ok(q.result); };
                q.onerror = function () { ok(null); };
            } catch (e) { ok(null); }
        });
        return BD;
    }
    function leerMes(k) { return bd().then(function (d) { if (!d) return null; return new Promise(function (ok) { var q = d.transaction("meses").objectStore("meses").get(k); q.onsuccess = function () { ok(q.result || null); }; q.onerror = function () { ok(null); }; }); }); }
    function guardarMes(k, v) { return bd().then(function (d) { if (!d) return; return new Promise(function (ok) { var t = d.transaction("meses", "readwrite"); t.objectStore("meses").put(v, k); t.oncomplete = ok; t.onerror = ok; }); }); }

    /* Fila compacta: solo lo que usa el cálculo (sin nombres de clientes). */
    function compacta(v) {
        var cls = [];
        (v.clientes || []).forEach(function (c) { var k = c && typeof c === "object" ? (c.key_usuario || c.key) : c; if (k) cls.push(String(k)); });
        if (!cls.length && v.key_usuario) cls.push(String(v.key_usuario));
        return { key_paquete_venta: v.key_paquete_venta || "", fecha: String(v.fecha || "").slice(0, 10), paquete: String(v.paquete || "").trim(), sucursal: String(v.sucursal || "").trim(), precio: Number(v.precio) || 0, clientes: cls };
    }
    function ventasDelMes(mes) {
        var acc = [];
        function pag(off, n) {
            return window.CM.llamar("listar_ventas", { desde: mes + "-01", hasta: L.finDeMes(mes), limite: 200, offset: off }).then(parse).then(function (r) {
                acc = acc.concat((r.filas || []).map(compacta));
                return r.siguiente_offset != null && n < 60 ? pag(r.siguiente_offset, n + 1) : acc;
            });
        }
        return pag(0, 0);
    }
    /* Un mes: del guardado local si ya cerró (el mes anterior se vuelve a leer si se guardó hace más de un día). */
    function mesConGuardado(mes, mesHoy, anterior) {
        var k = PAIS + "|" + mes;
        return leerMes(k).then(function (g) {
            var fresco = g && (mes < anterior || (mes === anterior && Date.now() - g.t < 86400000));
            if (mes < mesHoy && fresco) return g.filas;
            return ventasDelMes(mes).then(function (filas) {
                if (mes < mesHoy) guardarMes(k, { t: Date.now(), filas: filas });
                return filas;
            });
        });
    }
    function mesAnterior(m) { var y = +m.slice(0, 4), mm = +m.slice(5, 7) - 1; if (mm < 1) { mm = 12; y--; } return y + "-" + (mm < 10 ? "0" : "") + mm; }

    var CACHE = { ventas: null, desdeLeido: null, paquetes: null };
    function cargarDatos(desde) {
        var h = hoy(), meses = L.mesesNecesarios(desde, h), mesHoy = h.slice(0, 7), ant = mesAnterior(mesHoy);
        if (CACHE.ventas && CACHE.desdeLeido <= meses[0]) return Promise.resolve();
        var hechos = 0, todas = [], i = 0;
        msg("Leyendo ventas: 0 de " + meses.length + " meses…");
        function hilo() {
            if (i >= meses.length) return Promise.resolve();
            var m = meses[i++];
            return mesConGuardado(m, mesHoy, ant).then(function (f) { todas = todas.concat(f); hechos++; msg("Leyendo ventas: " + hechos + " de " + meses.length + " meses…"); }).then(hilo);
        }
        var paq = CACHE.paquetes ? Promise.resolve(CACHE.paquetes) : window.CM.llamar("listar_paquetes", {}).then(parse).then(function (r) { return r.filas || (Array.isArray(r.result) ? r.result : []) || []; }, function () { return []; });
        return Promise.all([Promise.all([hilo(), hilo(), hilo()]), paq]).then(function (res) {
            CACHE.ventas = todas; CACHE.desdeLeido = meses[0]; CACHE.paquetes = res[1];
        });
    }

    /* ---------- período ---------- */
    function periodo() {
        var h = hoy(), v = $("pr-periodo").value, m = h.slice(0, 7);
        if (v === "mes") return { desde: m + "-01", hasta: h, txt: "este mes" };
        if (v === "anterior") { var a = mesAnterior(m); return { desde: a + "-01", hasta: L.finDeMes(a), txt: "el mes anterior" }; }
        var n = Number(v) || 3;
        return { desde: L.sumar(h, -(n * 30) + 1), hasta: h, txt: "los últimos " + n + " meses" };
    }

    /* ---------- pantalla ---------- */
    var COLOR = { verde: "is-ok", amarillo: "is-warn", rojo: "is-bad", gris: "is-gris" };
    function kpi(t, v, s, c) { return el("article", { class: "op-card pr-kpi " + (c || "") }, [el("h2", { text: t }), el("p", { class: "pr-v", text: v }), el("p", { class: "op-muted", text: s })]); }

    /* Control de precios: lo que hoy se puede vender en caja. No depende del período ni de la sucursal elegida. */
    function seccionCaja(ref) {
        var sec = el("section", { class: "op-card" }, [el("h2", { text: "Qué se vende hoy en caja" })]);
        if (!(CACHE.paquetes || []).length) { sec.appendChild(el("p", { class: "op-muted", text: "No se pudo leer la lista de paquetes. Volvé a abrir la página en un momento." })); return sec; }
        var E = L.enCaja(CACHE.paquetes, CACHE.ventas, { hoy: hoy(), precioNormal: ref }), av = [];
        if (E.sinMensual) av.push("El plan mensual a precio normal (" + plata(E.precioNormal) + ") no está entre los paquetes que se pueden vender en caja.");
        E.repetidos.forEach(function (g) { av.push("Casi iguales (mismos días, mismas personas, precio parecido): " + g.join(" · ") + "."); });
        if (E.vencidas.length) av.push("Fuera de fecha: " + E.vencidas.join(" · ") + ".");
        sec.appendChild(el("p", { class: "op-muted", text: E.filas.length + " paquetes a la venta, " + E.promos + " por debajo del precio normal. Todas las sucursales." }));
        if (av.length) sec.appendChild(el("ul", { class: "pr-avisos" }, av.map(function (x) { return el("li", { text: x }); })));
        var cab = ["Paquete", "Precio", "Días", "Personas", MON + " por persona y mes", "Descuento", "Tiene que traer", "Ventas 30 días", "Última venta"];
        sec.appendChild(el("div", { class: "pr-wrap" }, [el("table", { class: "op-tabla" }, [
            el("thead", {}, [el("tr", {}, cab.map(function (x, i) { return el("th", { class: i ? "is-n" : "", text: x }); }))]),
            el("tbody", {}, E.filas.map(function (f) {
                return el("tr", {}, [f.paquete, plata(f.precio), f.dias, f.personas, f.corto ? "pase corto" : plata(f.ppm), f.promo ? pct(f.descuento) : "—", f.promo ? "+" + pct(f.necesita) + " de gente" : "—", f.ventas30, f.ultima ? fecha(f.ultima) : "sin ventas en el último año"]
                    .map(function (x, i) { return el("td", { class: i ? "is-n" : "pr-paq", text: String(x) }); }));
            }))
        ])]));
        sec.appendChild(el("p", { class: "op-muted", text: "«Tiene que traer»: cuánta gente más tiene que comprar a ese precio para juntar lo mismo que vendiendo a precio normal. Los precios y qué se vende en caja se cambian en el ERP." }));
        return sec;
    }

    function pintar() {
        var p = periodo(), suc = $("pr-sucursal").value;
        var R = L.analizar(CACHE.ventas, CACHE.paquetes, { desde: p.desde, hasta: p.hasta, hoy: hoy(), sucursal: suc });
        /* Sucursales del período para el filtro (se mantiene la elegida). */
        var s = $("pr-sucursal"), elegida = s.value;
        s.textContent = ""; s.appendChild(el("option", { value: "", text: "Todas" }));
        R.sucursales.forEach(function (x) { var o = el("option", { value: x, text: x }); if (x === elegida) o.selected = true; s.appendChild(o); });

        var c = $("pr-contenido"); c.textContent = "";
        var t = R.totales;
        if (!R.filas.length) { c.appendChild(el("section", { class: "op-card pr-aviso" }, [el("h2", { text: "No hay ventas en " + p.txt }), el("p", { class: "op-muted", text: "Probá con otro período o sucursal." })])); c.appendChild(seccionCaja(R.precioNormal)); return; }

        var traen = t.personasPromo ? (t.nuevo + t.recuperado) / t.personasPromo : null;
        var renPromo = t.promo.medibles ? t.promo.renovo / t.promo.medibles : null, renNormal = t.normal.medibles ? t.normal.renovo / t.normal.medibles : null;
        c.appendChild(el("p", { class: "op-muted", text: "Período: " + fecha(p.desde) + " al " + fecha(p.hasta) + (suc ? " · " + suc : " · todas las sucursales") + ". Precio normal de referencia: " + plata(R.precioNormal) + " por persona y por mes (el Plan Mensual más vendido)." }));
        c.appendChild(el("div", { class: "pr-kpis" }, [
            kpi("Vendido en promos", plata(t.vendidoPromo), pct(t.vendido ? t.vendidoPromo / t.vendido : null) + " de " + plata(t.vendido) + " vendidos"),
            kpi("Personas con promo", String(t.personasPromo), "pagaron en promedio " + plata(t.ppmPromo) + " por mes"),
            kpi("Traen gente nueva", pct(traen), (t.nuevo + t.recuperado) + " nuevos o recuperados", traen == null ? "" : traen >= 0.5 ? "is-ok" : traen >= 0.3 ? "is-warn" : "is-bad"),
            kpi("Descuento a los que ya eran clientes", plata(t.regalado), t.ya_cliente + " personas que igual iban a renovar", t.regalado > 0 ? "is-warn" : ""),
            kpi("Renuevan después", renPromo == null ? "—" : pct(renPromo) + " con promo", renNormal == null ? "todavía no hay datos de renovación" : pct(renNormal) + " los de precio normal", renPromo != null && renNormal != null ? (renPromo >= renNormal ? "is-ok" : renPromo >= renNormal * 0.7 ? "is-warn" : "is-bad") : "")
        ]));

        var solo = $("pr-solo").checked;
        var filas = R.filas.filter(function (g) { return !solo || g.promo; });
        var cab = ["Paquete", "Semáforo", "Ventas", "Personas", "Vendido", MON + " por persona y mes", "Descuento", "Nuevos", "Recuperados", "Ya clientes", "Descuento a ya clientes", "Renovaron", "A precio normal"];
        var num = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
        c.appendChild(el("section", { class: "op-card" }, [el("h2", { text: solo ? "Promociones" : "Todos los paquetes" }),
            filas.length ? el("div", { class: "pr-wrap" }, [el("table", { class: "op-tabla" }, [
                el("thead", {}, [el("tr", {}, cab.map(function (x, i) { return el("th", { class: num.indexOf(i) >= 0 ? "is-n" : "", text: x }); }))]),
                el("tbody", {}, filas.map(function (g) {
                    var ren = g.medibles ? (g.renovo_normal + g.renovo_promo) / g.medibles : null;
                    var celdas = [
                        [g.paquete, "pr-paq"], [g.semaforo.texto, COLOR[g.semaforo.color]], [g.ventas], [g.personas], [plata(g.vendido)], [plata(g.ppm)], [g.descuento ? pct(g.descuento) : "—"],
                        [g.nuevo], [g.recuperado], [g.ya_cliente], [g.regalado ? plata(g.regalado) : "—"],
                        [g.medibles ? pct(ren) + " de " + g.medibles : g.vigente ? "todavía vigentes" : "—"], [g.medibles ? String(g.renovo_normal) : "—"]
                    ];
                    return el("tr", {}, celdas.map(function (x, i) { return el("td", { class: (num.indexOf(i) >= 0 ? "is-n " : "") + (x[1] || ""), text: String(x[0]) }); }));
                }))
            ])]) : el("p", { class: "op-muted", text: "No se vendieron promociones en este período." })]));

        c.appendChild(seccionCaja(R.precioNormal));

        var RG = L.REGLAS;
        c.appendChild(el("details", { class: "op-card" }, [el("summary", { text: "Cómo se calcula" }), el("ul", {}, [
            el("li", { text: "Promo = un paquete que por persona y por mes sale menos que el Plan Mensual (" + plata(R.precioNormal) + "). Becas, cortesías y canjes van aparte." }),
            el("li", { text: "Nuevo: no compró nada en los 12 meses anteriores. Recuperado: su último plan había vencido hace más de " + L.GRACIA + " días. Ya cliente: tenía un plan vigente o vencido hace " + L.GRACIA + " días o menos (igual iba a renovar)." }),
            el("li", { text: "Descuento a ya clientes: la diferencia contra el precio normal que se les dio a los que ya eran clientes." }),
            el("li", { text: "Renovaron: compraron otro plan hasta " + L.GRACIA + " días después de que terminó. Los planes que todavía no terminaron no cuentan («todavía vigentes»). Por eso un período reciente casi no tiene datos de renovación." }),
            el("li", { text: "Semáforo (con " + L.MINIMO + " personas o más): Repetir si trae " + pct(RG.verdeTraen) + " o más de gente nueva y renueva " + pct(RG.verdeRenuevan) + " o más. Cortar o cambiar si " + pct(RG.rojoYaClientes) + " o más ya eran clientes o renueva menos de " + pct(RG.rojoRenuevan) + ". Si no, Ajustar." }),
            el("li", { text: "La primera vez se leen 12 meses de ventas y tarda un poco; después se guardan en este navegador y solo se lee el mes en curso." })
        ])]));
    }

    function cargar() {
        var p = periodo();
        $("pr-periodo").disabled = true;
        return cargarDatos(p.desde).then(function () { msg(""); pintar(); })
            .catch(function (e) { msg("No se pudieron leer las ventas (" + ((e && e.message) || e) + "). Volvé a intentar en un momento.", "bad"); })
            .then(function () { $("pr-periodo").disabled = false; });
    }

    $("pr-eyebrow").textContent = "Calistenia Company · Comercial · " + (PY ? "Paraguay" : HY ? "Hybrid" : "Bolivia");
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    $("pr-periodo").onchange = cargar;
    $("pr-sucursal").onchange = function () { if (CACHE.ventas) pintar(); };
    $("pr-solo").onchange = function () { if (CACHE.ventas) pintar(); };
    if (!window.CM) msg("No se pudo cargar la conexión con el sistema.", "bad"); else cargar();
})();
