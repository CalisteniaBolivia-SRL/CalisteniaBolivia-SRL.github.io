/* =====================================================================================================
   Camino a la meta · pantalla. Bolivia y Paraguay (?pais=paraguay), el mismo módulo.
   Bolivia: sistema de Calistenia. Paraguay: ERP de Calistenia Paraguay. Ingresos por paquetes (membresías).
   La meta del mes y los supuestos los fija Dirección o Administración (com_meta/<pais>); si no hay meta cargada
   se usa el punto de equilibrio (Bolivia Bs 700.000 · Paraguay Gs 55.000.000).
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", S = window.SEDES, M = window.META, PAIS = PY ? "paraguay" : "bolivia";
    var MON = PY ? "Gs" : "Bs", LOC = PY ? "es-PY" : "es-BO";
    var EQUILIBRIO = PY ? 55000000 : 700000;
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function plata(n) { return n == null ? "—" : MON + " " + Math.round(n).toLocaleString(LOC); }
    function num(n) { return n == null ? "—" : Math.round(n).toLocaleString(LOC); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: PY ? "America/Asuncion" : "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    function mas(iso, d) { var x = new Date(iso + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); }
    function parse(r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } r = r || {}; return r.result && !r.filas && r.total == null ? r.result : r; }
    function llamar(t, a) { return window.CM.llamar(t, a).then(parse, function () { return {}; }); }
    function ir(base) { return base + (PY ? (base.indexOf("?") >= 0 ? "&" : "?") + "pais=paraguay" : ""); }
    var LINKS = { atc: [ir("comercial.html?vista=jefe") + "#panel", "Abrir Jefe de ATC"], campanas: [ir("comercial.html?vista=jefe") + "#campanas", "Abrir Campañas"],
        referidos: [ir("embajadores.html"), "Abrir Embajadores"], marketing: [ir("sedes.html"), "Ver la mezcla de planes"] };

    var D = null, CFG = { meta: null, sup: {} }, puedeEditar = false;
    function docMeta() { return firebase.firestore().collection("com_meta").doc(PAIS); }
    function leerCfg() {
        try { var c = JSON.parse(localStorage.getItem("cm_meta_" + PAIS) || "null"); if (c) CFG = c; } catch (e) {}
        if (!window.firebase || !firebase.apps.length || !firebase.auth().currentUser) return Promise.resolve();
        return docMeta().get().then(function (d) { if (d.exists) { CFG = { meta: Number(d.data().meta) || null, sup: d.data().sup || {}, por: d.data().por || "", fecha: d.data().fecha || "" }; try { localStorage.setItem("cm_meta_" + PAIS, JSON.stringify(CFG)); } catch (e) {} } }, function () {});
    }

    function cargar() {
        var h = hoy(), ini = h.slice(0, 8) + "01", d30 = mas(h, -29), d56 = mas(h, -55);
        var diasMes = new Date(Date.UTC(+h.slice(0, 4), +h.slice(5, 7), 0)).getUTCDate(), dia = +h.slice(8, 10), resta = diasMes - dia;
        return Promise.all([
            llamar("reporte_ventas", { desde: ini, hasta: h, agrupar_por: "sucursal" }),
            llamar("reporte_ventas", { desde: d30, hasta: h, agrupar_por: "sucursal" }),
            llamar("reporte_ventas", { desde: d30, hasta: h, agrupar_por: "paquete" }),
            llamar("reporte_ventas", { desde: d56, hasta: h, agrupar_por: "dia" }),
            resta > 0 ? llamar("clientes_por_vencer", { dias: resta, limite: 1 }) : Promise.resolve({ total: 0 }),
            llamar("clientes_vencidos", { dias: 60, limite: 1 }),
            llamar("listar_clientes_activos", { limite: 1 })
        ]).then(function (a) {
            var mes = a[0], v30 = a[1], mz = S.mezcla(a[2].filas || []);
            var ing30 = Number((v30.totales || {}).total) || (v30.filas || []).reduce(function (t, f) { return t + (Number(f.total) || 0); }, 0);
            var ven30 = Number((v30.totales || {}).ventas) || (v30.filas || []).reduce(function (t, f) { return t + (Number(f.ventas) || 0); }, 0);
            var pagas = ven30 - (mz.n.beca || 0);
            var actual = Number((mes.totales || {}).total) || (mes.filas || []).reduce(function (t, f) { return t + (Number(f.total) || 0); }, 0);
            var delMes = {}; (mes.filas || []).forEach(function (f) { delMes[S.norm(f.grupo)] = Number(f.total) || 0; });
            var sedes = (v30.filas || []).filter(function (f) { return Number(f.total) > 0 && !/oficina|alto las palmas/i.test(f.grupo || ""); }).map(function (f) {
                return { nombre: String(f.grupo).trim(), base: Number(f.total) || 0, mes: delMes[S.norm(f.grupo)] || 0, ticket: Number(f.ventas) ? Number(f.total) / Number(f.ventas) : null };
            });
            D = { h: h, dia: dia, diasMes: diasMes, actual: actual, ticket: pagas > 0 ? ing30 / pagas : null, ventasDia: ven30 / 30, sedes: sedes, diasSemana: M.porDiaSemana(a[3].filas || []),
                porVencer: Number(a[4].total) || 0, vencidos: Number(a[5].total) || 0, activos: Number(a[6].total) || 0,
                ticketRegular: mz.n.regular ? mz.regular / mz.n.regular : null, ticketPromo: mz.n.promo ? mz.promo / mz.n.promo : null,
                ventasPromoResto: Math.round(mz.n.promo / 30 * resta), pctPromo: mz.pctPromo };
        });
    }

    function plural(d) { return /o$/.test(d) ? d + "s" : d; }
    function kpi(t, v, s, tono) { return el("div", { class: "op-kpi" + (tono ? " is-" + tono : "") }, [el("span", { text: t }), el("b", { text: v }), s ? el("small", { text: s }) : null]); }

    function pintar() {
        var w = $("sd-vista"); w.textContent = "";
        if (!D || (!D.actual && !D.sedes.length)) { w.appendChild(el("p", { class: "op-vacio", text: PY ? "Todavía no hay ventas en el ERP de Paraguay para armar el plan." : "Sin datos: abrí el centro de mando con la sesión de datos de Calistenia activa." })); if (puedeEditar) w.appendChild(seccionMeta()); return; }
        var meta = CFG.meta || EQUILIBRIO, rt = M.ritmo(meta, D.actual, D.dia, D.diasMes);
        var lista = M.palancas(Object.assign({ moneda: MON }, D), CFG.sup), pl = M.plan(rt.faltaProy, lista);

        /* 1. Dónde estamos */
        var cab = el("section", { class: "op-card" }, [el("h2", { text: "Meta del mes: " + plata(meta) + (CFG.meta ? "" : " (punto de equilibrio)") })]);
        cab.appendChild(el("p", { class: "op-muted", text: "Llevás " + plata(rt.actual) + " (" + rt.pct + " %) al día " + rt.dia + " de " + rt.diasMes + ". A esta altura habría que ir por " + plata(rt.debiaIr) + "." }));
        cab.appendChild(el("div", { class: "sd-barra", role: "img", "aria-label": "Avance hacia la meta" }, [el("i", { style: "width:" + Math.min(100, rt.pct) + "%;background:" + (rt.pctProy >= 100 ? "#6FBF95" : rt.pctProy >= 90 ? "#D9AE5B" : "#E5736B") }), el("b", { style: "left:" + Math.min(100, Math.round(rt.dia / rt.diasMes * 100)) + "%" })]));
        cab.appendChild(el("p", { class: "op-muted", text: rt.faltaProy ? "Al ritmo de hoy cerrás en " + plata(rt.proyeccion) + " (" + rt.pctProy + " %): te faltarían " + plata(rt.faltaProy) + ". La línea blanca marca dónde habría que estar hoy." : "Al ritmo de hoy cerrás en " + plata(rt.proyeccion) + " (" + rt.pctProy + " %): llegás a la meta. A sostener el ritmo." }));
        w.appendChild(cab);
        var insc = D.ticket ? Math.ceil(rt.falta / D.ticket) : null;
        w.appendChild(el("div", { class: "op-kpis" }, [
            kpi("Falta para la meta", plata(rt.falta), rt.resta === 1 ? "queda 1 día" : rt.resta + " días por delante", rt.faltaProy ? "bad" : "ok"),
            kpi("Hay que vender por día", plata(rt.necesarioDia), "hoy venden " + plata(rt.porDia) + " por día", rt.necesarioDia > rt.porDia ? "warn" : "ok"),
            kpi("Inscripciones que faltan", insc == null ? "—" : num(insc), D.ticket ? "a " + plata(D.ticket) + " de ticket · " + num(rt.resta ? Math.ceil(insc / rt.resta) : insc) + " por día (hoy " + num(D.ventasDia) + ")" : ""),
            kpi("Por semana", plata(rt.falta / rt.semanas), rt.semanas + " semana" + (rt.semanas > 1 ? "s" : "") + " de cierre")
        ]));

        /* 2. Plan de ataque */
        var sec = el("section", { class: "op-card" + (rt.faltaProy ? " is-rojo" : "") }, [el("h2", { text: rt.faltaProy ? "Plan de ataque para cubrir " + plata(rt.faltaProy) : "Plan para pasar la meta" }),
            el("p", { class: "sd-nota", text: "Ordenado por lo que más rinde. Cada acción dice quién la hace y cuánto suma con un supuesto conservador" + (puedeEditar ? " (los supuestos se cambian abajo)." : ".") })]);
        if (!pl.pasos.length) sec.appendChild(el("p", { class: "op-vacio", text: "Faltan datos del sistema para calcular las acciones (ticket, vencimientos o activos)." }));
        else {
            sec.appendChild(el("ol", { class: "mt-pasos" }, pl.pasos.map(function (p) {
                var lk = LINKS[p.ir];
                return el("li", {}, [el("h3", { text: p.titulo }), el("span", { class: "mt-pot", text: "+ " + plata(p.potencial) }),
                    el("p", { text: p.accion }),
                    el("div", { class: "mt-cubre", title: "Acumulado: cubre " + p.cubre + " % de lo que falta" }, [el("i", { style: "width:" + p.cubre + "%" })]),
                    el("p", { class: "mt-pie" }, [el("span", { text: "Quién: " + p.quien }), p.enJuego ? el("span", { text: "En juego: " + plata(p.enJuego) }) : null,
                        el("span", { text: rt.faltaProy ? "Acumulado: " + p.cubre + " % de lo que falta" : "" }), lk ? el("a", { href: lk[0], text: lk[1] + " →" }) : null])]);
            })));
            sec.appendChild(el("p", { class: pl.alcanza ? "op-msg is-ok" : "op-msg is-warn", text: rt.faltaProy ? (pl.alcanza ? "Con estas acciones se cubre lo que falta (" + plata(pl.total) + " contra " + plata(rt.faltaProy) + ")." : "Con estas acciones se cubre el " + pl.cubre + " % (" + plata(pl.total) + " de " + plata(rt.faltaProy) + "). Para el resto: promo relámpago en el día flojo y foco en las sedes más atrasadas (abajo).") : "Con estas acciones se pasa la meta en " + plata(pl.total) + "." }));
            var p0 = pl.pasos[0], txt = M.pedidoCreativo(p0, PAIS);
            var bc = el("button", { type: "button", class: "op-btn", text: "Copiar pedido para el Estudio creativo", onclick: function () {
                (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { msg("Pedido copiado: pegalo en el Estudio creativo.", "ok"); }, function () { window.prompt("Copiá este pedido:", txt); });
            } });
            sec.appendChild(el("div", { class: "op-acc" }, [bc, el("a", { class: "mt-link", href: ir("creativo.html"), text: "Abrir Estudio creativo →" })]));
        }
        w.appendChild(sec);

        /* 3. Día flojo */
        var ds = D.diasSemana;
        if (ds) w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Día flojo de la semana" }),
            el("p", { class: "op-muted", text: "En las últimas 8 semanas el " + ds.flojo.dia + " es el día que menos se vende (" + plata(ds.flojo.prom) + " en promedio) y el " + ds.fuerte.dia + " el que más (" + plata(ds.fuerte.prom) + ")." }),
            el("p", { class: "op-muted", text: "Sugerencia: promo relámpago solo los " + plural(ds.flojo.dia) + " (24 horas, por historias y WhatsApp) y reforzar caja y ATC los " + plural(ds.fuerte.dia) + ", que es cuando la gente compra." })]));

        /* 4. Sedes */
        var ss = M.sedes(D.sedes, meta, D.dia, D.diasMes);
        if (ss.length > 1) {
            var atras = ss.filter(function (s) { return s.faltaProy > 0; }).slice(0, 3).map(function (s) { return s.nombre; });
            w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Meta por sede" }),
                el("p", { class: "sd-nota", text: "Cada sede tiene su parte de la meta según lo que vendió en los últimos 30 días. Primero, las que más lejos están." + (atras.length ? " Foco de supervisores y campaña esta semana: " + atras.join(", ") + "." : "") }),
                el("div", { style: "overflow-x:auto" }, [el("table", { class: "sd-tabla" }, [el("thead", {}, [el("tr", {}, ["Sede", "Meta", "Lleva", "Cierra en", "Le falta", "Por día necesita", "Inscripciones"].map(function (x) { return el("th", { text: x }); }))]),
                    el("tbody", {}, ss.map(function (s) { return el("tr", {}, [el("td", {}, [el("b", { text: s.nombre })]), el("td", { text: plata(s.meta) }), el("td", { text: plata(s.mes) }),
                        el("td", { class: s.pctProy >= 100 ? "sd-ok" : s.pctProy >= 90 ? "sd-med" : "sd-mal", text: plata(s.proyeccion) + " · " + s.pctProy + " %" }), el("td", { text: s.faltaProy ? plata(s.faltaProy) : "—" }),
                        el("td", { text: plata(s.necesarioDia) }), el("td", { text: s.inscripciones ? num(s.inscripciones) : "—" })]); }))])])]));
        }
        if (puedeEditar) w.appendChild(seccionMeta());
        w.appendChild(el("p", { class: "sd-nota", text: "Ingresos por paquetes (membresías)" + (PY ? " del ERP de Paraguay." : " del sistema de Calistenia; los snacks van aparte.") + " Ticket: ingresos de 30 días ÷ inscripciones pagadas (sin becas). Por vencer: alumnos cuyo paquete vence antes de fin de mes. Vencidos: los de los últimos 60 días que no renovaron." + (CFG.por ? " Meta cargada por " + CFG.por + "." : "") }));
    }

    /* Meta del mes y supuestos: Dirección y Administración. */
    function seccionMeta() {
        var sup = Object.assign({}, M.SUPUESTOS, CFG.sup || {});
        var iMeta = el("input", { type: "number", min: "0", step: PY ? "1000000" : "1000", value: String(CFG.meta || EQUILIBRIO) });
        var campos = [["renovacion", "Renovación extra (puntos)"], ["recuperacion", "Vencidos que vuelven (%)"], ["referidos", "Alumnos que traen un amigo (%)"], ["ticket", "Promos que pasan a regular (%)"]];
        var ins = {}; campos.forEach(function (c) { ins[c[0]] = el("input", { type: "number", min: "0", max: "100", step: "1", value: String(sup[c[0]]) }); });
        var b = el("button", { "data-tot": "reportes", type: "button", class: "op-btn is-fuerte", text: "Guardar", onclick: function () {
            var m = Number(iMeta.value); if (!(m > 0)) { msg("Poné una meta mayor a cero.", "warn"); return; }
            var s = {}; campos.forEach(function (c) { var v = Number(ins[c[0]].value); s[c[0]] = v >= 0 && v <= 100 ? v : M.SUPUESTOS[c[0]]; });
            var d = { meta: m, sup: s, por: (window.CM_USUARIO && CM_USUARIO.nombre) || "", fecha: new Date().toISOString() };
            b.disabled = true;
            docMeta().set(d).then(function () { CFG = d; try { localStorage.setItem("cm_meta_" + PAIS, JSON.stringify(d)); } catch (e) {} msg("Meta guardada.", "ok"); pintar(); },
                function (e) { msg(e && e.code === "permission-denied" ? "Tu usuario no tiene permiso para cambiar la meta." : "No se pudo guardar.", "bad"); b.disabled = false; });
        } });
        return el("section", { class: "op-card" }, [el("h2", { text: "Meta y supuestos (" + (PY ? "Paraguay" : "Bolivia") + ")" }),
            el("p", { class: "sd-nota", text: "La meta de ingresos por paquetes de este mes (" + MON + "). Los supuestos son lo que se espera lograr con cada acción: bajalos si el equipo no llega, subilos si se superan." }),
            el("div", { class: "mt-form" }, [el("label", {}, ["Meta del mes (" + MON + ")", iMeta])].concat(campos.map(function (c) { return el("label", {}, [c[1], ins[c[0]]]); }))),
            el("div", { class: "op-acc" }, [b])]);
    }

    if (PY) $("sd-eyebrow").textContent = "Calistenia Company · Paraguay · Comercial y Marketing";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    msg("Armando el plan…");
    (window.CMFB ? CMFB.listo : Promise.resolve()).then(function () {
        puedeEditar = !!(window.CMFB && CMFB.sesionVigente() && (CMFB.tieneRolPais("direccion") || CMFB.tieneRolPais("administracion")));
        return Promise.all([leerCfg(), cargar()]);
    }).then(function () { msg(""); pintar(); }, function (e) { msg("No se pudo cargar: " + ((e && e.message) || e), "bad"); });
})();
