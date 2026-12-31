/* =====================================================================================================
   «Sala de control» (dirección A del rediseño, dic 2026): barra lateral para moverse por la página y, en el
   portal, la franja de números grandes (hoy, mes, proyección, pendientes) con su comparación escrita.
   Igual para Bolivia y Paraguay: cada país lee sus datos (Bolivia: Calistenia + snacks del ERP; Paraguay:
   ventas del ERP guardadas en snk_py). Los números solo aparecen al dueño, a quien tiene «Ingresos en vivo»
   elegido en su rol (roles.html) y a los inversionistas; si una lectura no está permitida o falla, no se muestran.
   No cambia cómo se calcula nada: usa las mismas cuentas de la vista del grupo (holding-logica.js).
   ===================================================================================================== */
(function () {
    "use strict";
    var H = window.HOLD;
    function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

    /* ---------- Alto de la barra de arriba (para que la lateral quede pegada debajo) ---------- */
    function medirArriba() {
        var b = document.querySelector("header.nav, .cm-barra"), h = 0;
        if (b) { var p = getComputedStyle(b).position; if (p === "sticky" || p === "fixed") h = b.getBoundingClientRect().height; }
        document.documentElement.style.setProperty("--sala-top", Math.round(h) + "px");
    }

    /* ---------- Barra lateral ---------- */
    function marco(main) {
        if (main.parentNode.classList.contains("sala-marco")) return main.parentNode.querySelector(".sala-riel");
        var m = el("div", "sala-marco"), r = el("nav", "sala-riel"); r.setAttribute("aria-label", "Secciones de la página");
        main.parentNode.insertBefore(m, main); m.appendChild(r); m.appendChild(main);
        return r;
    }
    var observadores = [];
    function armarRiel(riel, items, titulo) {
        observadores.forEach(function (o) { o.disconnect(); }); observadores = [];
        riel.textContent = "";
        if (titulo) riel.appendChild(el("small", "", titulo));
        var links = items.map(function (it) {
            var a = el("a", "", it.texto); a.href = "#" + it.id; a.dataset.id = it.id;
            if (it.marca) a.appendChild(el("b", "", it.marca));
            a.addEventListener("click", function (ev) { var t = document.getElementById(it.id); if (!t) return; ev.preventDefault(); t.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); });
            riel.appendChild(a); return a;
        });
        if (links[0]) links[0].classList.add("is-on");
        if (!("IntersectionObserver" in window)) return;
        var vistos = {};
        var io = new IntersectionObserver(function (es) {
            es.forEach(function (e) { vistos[e.target.id] = e.isIntersecting; });
            var on = items.filter(function (it) { return vistos[it.id]; })[0];
            if (!on) return;
            links.forEach(function (a) {
                var activo = a.dataset.id === on.id; a.classList.toggle("is-on", activo);
                if (activo && riel.scrollWidth > riel.clientWidth) riel.scrollTo({ left: a.offsetLeft - 12, behavior: "auto" });
            });
        }, { rootMargin: "-25% 0px -60% 0px" });
        items.forEach(function (it) { var t = document.getElementById(it.id); if (t) io.observe(t); });
        observadores.push(io);
    }
    function demorado(fn, ms) { var t; return function () { clearTimeout(t); t = setTimeout(fn, ms || 150); }; }

    /* ---------- Portal (index.html): Bolivia y Paraguay ---------- */
    function portal(pais) {
        var py = pais === "paraguay", main = document.getElementById(py ? "portal-py" : "portal");
        if (!main) return;
        var riel = marco(main), sufijo = py ? "py" : "bo";
        var rehacer = demorado(function () {
            if (main.hidden) return;
            var items = [];
            var k = document.getElementById("sala-kpis-" + sufijo); if (k && !k.hidden) items.push({ id: k.id, texto: "Resumen" });
            var hoy = document.getElementById("hoy-" + pais);
            if (hoy && !hoy.hidden) { var urg = 0; Array.prototype.forEach.call(hoy.querySelectorAll(".cm-hoy-item.is-urgente b"), function (b) { urg += Number(b.textContent) || 0; }); items.push({ id: hoy.id, texto: "Pendientes", marca: urg ? String(urg) : "" }); }
            main.querySelectorAll(".cm-area-grupo").forEach(function (g, i) {
                var t = g.querySelector(".cm-area-tit"); if (!t) return;
                if (!g.id) g.id = "sala-" + sufijo + "-area-" + i;
                items.push({ id: g.id, texto: t.textContent.trim().replace(/^./, function (c) { return c.toUpperCase(); }).replace(/\B[A-ZÁÉÍÓÚÑ]+/g, function (s) { return s.toLowerCase(); }).replace(/^Crm$/, "CRM") });
            });
            if (!items.some(function (x) { return /-area-/.test(x.id); })) { var eq = document.getElementById(py ? "equipo-py" : "equipo"); if (eq && !eq.hidden) items.push({ id: eq.id, texto: "Tus áreas" }); }
            var mu = document.getElementById(py ? "muro-py" : "muro"); if (mu && !mu.hidden) items.push({ id: mu.id, texto: "Muro de pantallas" });
            var ay = main.querySelector(".cm-help"); if (ay) { if (!ay.id) ay.id = "sala-" + sufijo + "-ayuda"; items.push({ id: ay.id, texto: "¿Algo no anda?" }); }
            armarRiel(riel, items, py ? "Calistenia Paraguay" : "Calistenia Bolivia");
        }, 200);
        new MutationObserver(rehacer).observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
        rehacer();
        var visto = false;
        function alMostrar() { if (main.hidden) { visto = false; return; } medirArriba(); rehacer(); if (!visto) { visto = true; numeros(pais, main); } }
        new MutationObserver(alMostrar).observe(main, { attributes: true, attributeFilter: ["hidden"] });
        alMostrar();
    }

    /* ---------- Números grandes del portal ---------- */
    /* Cifras privilegiadas (pedido del director, 28/12/2026): el «ver todo» o «Administración» del ERP NO alcanza, porque se le da a
       cualquiera para que entre. Las ven solo: el dueño, quien tiene un rol con «Ingresos en vivo» elegido en roles.html para ese país,
       y los inversionistas que entran únicamente por la página /accionistas. */
    function veCifras(pais, uid, tableros, porRol) {
        if (H && H.esDueno(uid)) return true;
        var m = porRol && porRol.uid === uid && porRol.modulos ? porRol.modulos[pais] : null;
        if (Array.isArray(m)) return m.indexOf("ingresos") >= 0;
        return (tableros || []).length === 1 && tableros[0] === "accionistas";
    }
    function guardadoPorRol() { try { return JSON.parse(localStorage.getItem("cm_por_rol") || "null"); } catch (e) { return null; } }
    function puedeVer(pais) {
        var c = (window.CMFB && CMFB.estado && CMFB.estado.claims) || {};
        return veCifras(pais, CMFB.usuarioKey(), pais === "paraguay" ? c.tableros_py : c.tableros, guardadoPorRol());
    }
    /* Lo que haya quedado guardado en este equipo de alguien que sí podía verlas. */
    function olvidar() { ["cm_sala_bo", "cm_sala_py", KD].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} }); }
    function docs(col, meses) {
        var db = firebase.firestore();
        return Promise.all(meses.map(function (m) { return db.collection(col).doc(m).get().then(function (d) { return d.exists ? d.data() : null; }); }));
    }
    function conTiempo(p, ms) { return Promise.race([p, new Promise(function (_, no) { setTimeout(function () { no(new Error("tiempo")); }, ms); })]); }
    function sync(pais) {
        var cfg = window.CM_FIREBASE_CONFIG || {}, u = window.CM_SNACKS_SYNC || ("https://southamerica-east1-" + (cfg.projectId || "centro-de-comando-a57cf") + ".cloudfunctions.net/snacksSync");
        return Promise.race([fetch(u + "?pais=" + pais, { method: "POST" }).catch(function () {}), new Promise(function (r) { setTimeout(r, 8000); })]);
    }
    /* Activos y bajas de 30 días. Bolivia: Calistenia (clientes activos y vencidos). Paraguay: ventas del ERP guardadas (py_ventas). */
    function total(r) { if (typeof r === "string") r = JSON.parse(r); if (r && r.result && r.total == null) r = r.result; var t = r && Number(r.total); if (!(t >= 0)) throw new Error("sin total"); return t; }
    function clientes(pais, hoy) {
        if (pais === "paraguay") return firebase.firestore().collection("py_ventas").get().then(function (q) { return H.clientesPy(q.docs.map(function (d) { return d.data(); }), hoy, 30); });
        if (!window.CM || !CM.conSesion || !CM.conSesion()) return Promise.reject(new Error("sin Calistenia"));
        return Promise.all([conTiempo(CM.llamar("listar_clientes_activos", { limite: 1 }), 45000).then(total), conTiempo(CM.llamar("clientes_vencidos", { dias: 30, limite: 1 }), 45000).then(total)])
            .then(function (a) { return { activos: a[0], bajas: a[1] }; });
    }
    /* Ventas por día de Bolivia guardadas en el navegador: así no se pide el mes y medio entero cada vez que se abre el portal.
       Se piden solo los últimos 3 días (lo de hoy y lo que pudo cambiar); una vez por día se repasa todo, en segundo plano. */
    var KD = "cm_sala_dias_bo";
    function diasGuardados() { try { var x = JSON.parse(localStorage.getItem(KD) || "null"); return x && Array.isArray(x.filas) ? x : null; } catch (e) { return null; } }
    function menosDias(f, n) { return new Date(Date.parse(f + "T12:00:00Z") - n * 864e5).toISOString().slice(0, 10); }
    function faltaRepaso(hoy) { var g = diasGuardados(); return !g || g.completo !== hoy; }
    function leer(pais, hoy, completo) {
        var p = H.periodos(hoy), meses = [H.mesAnterior(hoy.slice(0, 7)), hoy.slice(0, 7)];
        if (pais === "paraguay") return docs("snk_py", meses).then(function (ds) { return H.datosPy(ds.filter(Boolean), {}); });
        if (!window.CM || !CM.conSesion || !CM.conSesion()) return Promise.reject(new Error("sin Calistenia"));
        var g = diasGuardados(), parcial = !completo && g && g.filas.length && g.antIni === p.antIni;
        var desde = parcial ? menosDias(hoy, 2) : p.antIni; if (desde < p.antIni) desde = p.antIni;
        return Promise.all([
            conTiempo(CM.llamar("reporte_ventas", { desde: desde, hasta: hoy, agrupar_por: "dia" }), 45000).then(function (r) { if (typeof r === "string") r = JSON.parse(r); return r && r.result && !r.filas ? r.result : r; }),
            docs("snk_bo", meses).then(null, function () { return []; })
        ]).then(function (a) {
            /* Se junta con lo guardado al momento de llegar (otra lectura pudo guardar mientras tanto). */
            var ahora = diasGuardados(), base = ahora && ahora.antIni === p.antIni ? ahora.filas : [];
            var juntas = H.juntarDias(base, a[0], desde, p.antIni);
            try { localStorage.setItem(KD, JSON.stringify({ antIni: p.antIni, filas: juntas.filas, completo: desde === p.antIni ? hoy : (ahora && ahora.completo) || "" })); } catch (e) {}
            return H.datosBo({ porDia: juntas, snk: a[1] });
        });
    }
    /* Con lo que quedó guardado de la sesión anterior: si Dirección puede ver los números, se muestran antes de que termine el ingreso. */
    function puedeVerGuardado(pais) {
        try {
            var s = JSON.parse(localStorage.getItem("cb_centro_mando") || "null"); if (!s || !(s.vence > Date.now())) return false;
            return veCifras(pais, s.key_usuario, pais === "paraguay" ? s.tableros_py : s.tableros, guardadoPorRol());
        } catch (e) { return false; }
    }
    function variacion(a, b) { return b > 0 ? Math.round((a - b) / b * 100) : null; }
    function frase(cont, pct, cola) {
        if (pct == null) { cont.textContent = cola ? "sin dato para comparar" : ""; return; }
        var s = el("span", pct > 0 ? "sube" : pct < 0 ? "baja" : "", (pct > 0 ? "▲ " : pct < 0 ? "▼ " : "") + Math.abs(pct) + " %");
        cont.textContent = ""; cont.appendChild(s); cont.appendChild(document.createTextNode(" " + cola));
    }
    var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    var DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
    function numeros(pais, main) {
        if (!H || !window.firebase || !window.CMFB) return;
        var py = pais === "paraguay", sufijo = py ? "py" : "bo", moneda = py ? "PYG" : "BOB", tz = py ? "America/Asuncion" : "America/La_Paz";
        if (document.getElementById("sala-kpis-" + sufijo)) return;
        var cerrado = false, intentos = 0, hoy = H.hoyEn(tz);
        var caja = null, hoySec = document.getElementById("hoy-" + pais), hero = main.querySelector(".cm-hero");
        var CK = "cm_sala_" + sufijo, viejo = null, cc = null, pidioCl = false, llenarActual = null, frescos = false;
        try { viejo = JSON.parse(localStorage.getItem(CK) || "null"); } catch (e) {}
        if (viejo && !viejo.d) viejo = null;
        function crearCaja() {
            if (caja) return;
            caja = el("section", "cm-block sala-kpis"); caja.id = "sala-kpis-" + sufijo; caja.hidden = true;
            main.insertBefore(caja, hoySec || (hero ? hero.nextSibling : main.firstChild));
        }
        function guardar(d) { if (cerrado) return; try { localStorage.setItem(CK, JSON.stringify({ hoy: hoy, d: d, c: cc || (viejo && viejo.c) || null })); } catch (e) {} }
        /* Al abrir, lo último guardado aparece al instante (aunque sea de otro día, marcado «actualizando»). */
        if (viejo && puedeVerGuardado(pais)) { crearCaja(); dibujar(viejo.d); }
        (function esperar() {
            if (!CMFB.sesionVigente || !CMFB.sesionVigente()) { if (++intentos < 40) setTimeout(esperar, 400); return; }
            if (!puedeVer(pais)) {
                if (caja) { caja.remove(); caja = null; }
                if (!guardadoPorRol() && ++intentos < 40) { setTimeout(esperar, 400); return; }   // los roles llegan un instante después de la sesión
                if (!puedeVer("bolivia") && !puedeVer("paraguay")) olvidar();
                return;
            }
            /* El portal relee los roles al abrirse: si se le quitó el permiso, las cifras se van solas. */
            [5000, 15000].forEach(function (ms) { setTimeout(function () { if (!CMFB.sesionVigente() || puedeVer(pais)) return; cerrado = true; if (caja) caja.remove(); olvidar(); }, ms); });
            crearCaja();
            if (caja.hidden) { caja.textContent = ""; caja.appendChild(el("p", "sala-kpis__nota", "Cargando el resumen…")); caja.hidden = false; }
            var ok = function (d) { frescos = true; guardar(d); dibujar(d); viejo = viejo || { d: d }; };
            leer(pais, hoy, false).then(ok).catch(function () { if (!viejo) caja.remove(); })
                /* Una vez por día se repasa el mes y medio entero (ventas anuladas de días anteriores), sin que nadie espere. */
                .then(function () { if (pais !== "paraguay" && faltaRepaso(hoy)) return leer(pais, hoy, true).then(ok); }).catch(function () {});
            /* Los snacks se sincronizan aparte (hasta 8 s): cuando terminan, se actualiza sin que nadie espere. */
            sync(pais).then(function () { return leer(pais, hoy, false); }).then(ok).catch(function () {});
        })();
            function dibujar(d) {
                if (cerrado) return;
                caja.textContent = "";
                var r = H.resumen(d.dias, hoy);
                var semana = new Date(Date.parse(hoy + "T12:00:00Z") - 7 * 864e5).toISOString().slice(0, 10);
                var hace7 = d.dias[semana] ? d.dias[semana].t : 0, ventasHoy = d.dias[hoy] ? d.dias[hoy].n : 0;
                var mesAnt = MESES[+H.mesAnterior(hoy.slice(0, 7)).slice(5, 7) - 1];
                var ahora = new Date(), hora = new Intl.DateTimeFormat("es", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(ahora);
                var dsem = DIAS[new Date(Date.parse(hoy + "T12:00:00Z")).getUTCDay()];

                var cab = el("div", "sala-kpis__cab"); cab.appendChild(el("h2", "", "Resumen"));
                cab.appendChild(el("span", "", (py ? "Calistenia Paraguay" : "Calistenia Bolivia") + " · " + dsem + " " + (+hoy.slice(8, 10)) + " · " + (frescos ? hora : "actualizando…")));
                var g = el("div", "sala-grilla");
                function kpi(t, v, armar, href, cls) { var k = el(href ? "a" : "div", "sala-kpi" + (cls ? " " + cls : "")); if (href) k.href = href; k.appendChild(el("span", "", t)); k.appendChild(el("b", "", v)); var s = el("small"); armar(s); k.appendChild(s); g.appendChild(k); return k; }
                var ventas7 = d.dias[semana] ? d.dias[semana].n : 0;
                kpi("Hoy", H.plata(r.hoy, moneda), function (s) {
                    if (!(hace7 > 0)) { s.textContent = ventasHoy + (ventasHoy === 1 ? " venta" : " ventas"); return; }
                    frase(s, variacion(r.hoy, hace7), "vs. el " + dsem + " pasado");
                    /* El porqué: qué parte se movió (planes, snacks, alquileres) y cuántas ventas hubo. */
                    var a = d.dias[hoy] || {}, b = d.dias[semana] || {}, partes = [];
                    [["membresias", "planes"], ["snacks", "snacks"], ["alquileres", "alquileres"], ["otros", "otros"]].forEach(function (c) {
                        var x = Number(a[c[0]]) || 0, y = Number(b[c[0]]) || 0; if (x || y) partes.push({ t: c[1], x: x, y: y, dif: x - y });
                    });
                    if (partes.length) {
                        var peor = partes.slice().sort(function (p, q) { return Math.abs(q.dif) - Math.abs(p.dif); })[0];
                        s.appendChild(document.createElement("br"));
                        s.appendChild(document.createTextNode("Lo que más cambia: " + peor.t + " " + H.plata(peor.x, moneda) + " (eran " + H.plata(peor.y, moneda) + "). " + ventasHoy + (ventasHoy === 1 ? " venta" : " ventas") + " hoy, eran " + ventas7 + ". El día no terminó."));
                    }
                });
                kpi("Mes a la fecha", H.plata(r.mes, moneda), function (s) { frase(s, r.variacion, "vs. " + mesAnt + " a esta altura"); });
                kpi("Proyección del mes", r.proyeccion != null ? H.plata(r.proyeccion, moneda) : "—", function (s) { s.textContent = r.metodoProy === "mes_pasado" ? "según cómo vino " + mesAnt + (r.ajusteCal ? ", corregido por calendario (" + (r.ajusteCal > 0 ? "+" : "") + r.ajusteCal + " %)" : "") : r.metodoProy === "ritmo" ? "al ritmo de los días cerrados" : "falta un día cerrado"; });
                /* Retención y bajas (30 días): aparecen cuando llega el dato; si la persona no tiene permiso para leerlo, no se muestran. */
                var kRet = kpi("Retención · 30 días", "—", function (s) { s.textContent = "cargando…"; }, py ? "muro.html?pais=paraguay#p8" : "muro.html#p8");
                var kBaj = kpi("Bajas · 30 días", "—", function (s) { s.textContent = "cargando…"; }, py ? "comercial.html?pais=paraguay" : "comercial.html");
                g.classList.add("is-6");
                var llenar = function (c) {
                    var rt = c && H.retencion(c.activos, c.bajas); if (!rt) { kRet.remove(); kBaj.remove(); g.classList.remove("is-6"); return; }
                    var n = function (x) { return Number(x).toLocaleString("es"); };
                    kRet.querySelector("b").textContent = String(rt.pct).replace(".", ",") + " %";
                    kRet.querySelector("small").textContent = n(rt.activos) + " activos hoy · de cada 100 con plan, siguen " + Math.round(rt.pct);
                    kBaj.querySelector("b").textContent = n(rt.bajas);
                    kBaj.querySelector("small").textContent = rt.bajas === 0 ? "nadie dejó vencer su plan" : "se les venció el plan y no renovaron: llamarlos";
                    kBaj.classList.toggle("is-rojo", rt.pct < 85);
                };
                llenarActual = llenar;
                if (cc) llenar(cc); else if (viejo && viejo.c) llenar(viejo.c);
                if (!pidioCl) { pidioCl = true; clientes(pais, hoy).then(function (c) { cc = c; guardar(d); if (llenarActual) llenarActual(c); }).catch(function () { if (!(viejo && viejo.c)) { kRet.remove(); kBaj.remove(); g.classList.remove("is-6"); } }); }
                var pend = kpi("Pendientes", "—", function (s) { s.textContent = "cargando…"; }, "#hoy-" + pais);
                function contarPend() {
                    var h = document.getElementById("hoy-" + pais), items = h && !h.hidden ? h.querySelectorAll(".cm-hoy-item") : [], n = 0, u = 0;
                    Array.prototype.forEach.call(items, function (a) { n += Number((a.querySelector("b") || {}).textContent) || 0; if (a.classList.contains("is-urgente")) u += Number((a.querySelector("b") || {}).textContent) || 0; });
                    pend.querySelector("b").textContent = h && !h.hidden ? String(n) : "—";
                    pend.querySelector("small").textContent = !h || h.hidden ? "sin pendientes para tu rol" : n === 0 ? "todo al día" : u ? u + (u === 1 ? " urgente" : " urgentes") + " de " + n + " para resolver" : "nada urgente";
                    pend.classList.toggle("is-rojo", u > 0);
                }
                contarPend();
                if (hoySec) new MutationObserver(contarPend).observe(hoySec, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
                caja.appendChild(cab); caja.appendChild(g);
                caja.appendChild(el("p", "sala-kpis__nota", py ? "Ventas del ERP de Paraguay, en guaraníes. Detalle en Ingresos en vivo." : "Paquetes de Calistenia más snacks y alquileres del ERP, en bolivianos. Detalle en Ingresos en vivo."));
                caja.hidden = false;
            }
    }

    /* ---------- Vista del grupo (holding.html) ---------- */
    function holding() {
        var main = document.querySelector("main.op"), vista = document.getElementById("ho-vista");
        if (!main || !vista) return;
        var riel = marco(main);
        var rehacer = demorado(function () {
            var items = [];
            Array.prototype.forEach.call(vista.children, function (s, i) {
                var h = s.querySelector("h2"); if (!h) return;
                if (!s.id) s.id = "sala-ho-" + i;
                var t = h.textContent.trim(); t = t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
                if (/sucursal/i.test(t)) t = "Sucursales de " + (/paraguay/i.test(t) ? "Paraguay" : "Bolivia"); else if (/mes pasado\?/i.test(t)) t = "Contra el mes pasado"; else t = t.replace(/ · .*/, "");
                items.push({ id: s.id, texto: t.replace(/s&p/i, "S&P") });
            });
            armarRiel(riel, items, "Capital Corp");
        }, 200);
        new MutationObserver(rehacer).observe(vista, { childList: true });
        rehacer();
    }

    function iniciar() {
        medirArriba(); window.addEventListener("resize", demorado(medirArriba, 200));
        if (document.getElementById("ho-vista")) holding();
        else { portal("bolivia"); portal("paraguay"); }
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
