/* =====================================================================================================
   Diamante del equipo · pantalla. Bolivia y Paraguay (?pais=paraguay), el mismo módulo; cada país con lo suyo en
   la base (car_* / py_car_*).
   - «Diamante»: todo el personal en su escalón (Dirección, RRHH, Administración, Supervisión). Tocar un nombre abre
     su ficha: cotización, alumnos (Bolivia), historial y las acciones (llamada de atención con la escala sola,
     mérito, capacitación, cambio de escalón) con la carta lista para imprimir.
   - «Mi carrera»: cada persona ve dónde está, qué gana si sube y qué le falta.
   - «Configurar»: escalones (nombre, pago, beneficios, requisitos), faltas y el personal.
   Los eventos no se editan ni se borran: son la prueba de cómo fue cada carrera.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", C = window.CARRERA;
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
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario del ERP no tiene permiso para esto en /centro_mando" + (PY ? " de Paraguay" : "") + "." : (e && e.message) || String(e); }
    function db() { return firebase.firestore(); }
    function col(n) { return db().collection((PY ? "py_" : "") + n); }
    function ahora() { return new Date().toISOString(); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: PY ? "America/Asuncion" : "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    function fecha(iso) { var d = new Date(String(iso).slice(0, 10) + "T12:00:00"); return isNaN(d) ? "" : d.toLocaleDateString(PY ? "es-PY" : "es-BO", { day: "numeric", month: "short", year: "numeric" }); }
    function corto(n) { var p = String(n || "").trim().split(/\s+/); return p.length > 1 ? cap(p[0]) + " " + p[1].charAt(0).toUpperCase() + "." : cap(p[0] || "Sin nombre"); }
    function cap(t) { t = String(t || "").toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); }

    var M = { yo: "", nombre: "", puede: false, config: false, vista: "diamante", cfg: null, personas: [], eventos: [], sucursal: "", sel: null, metricas: null, medAlumnos: null, carta: "" };
    function eventosDe(id) { return M.eventos.filter(function (e) { return e.persona === id; }); }
    function activos() { return M.personas.filter(function (p) { return p.activo !== false && (!M.sucursal || p.sucursal === M.sucursal); }); }

    /* ---------- datos ---------- */
    function cargar() {
        var cfg = col("car_cfg").doc("general").get().then(function (d) { M.cfg = d.exists ? d.data() : null; }, function () { M.cfg = null; });
        var pers, evs;
        if (M.puede) {
            pers = col("car_persona").get(); evs = col("car_evento").get();
        } else {
            pers = col("car_persona").where("uid", "==", M.yo).get(); evs = col("car_evento").where("uid", "==", M.yo).get();
        }
        return Promise.all([cfg, pers, evs]).then(function (r) {
            M.personas = r[1].docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }).sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });
            M.eventos = r[2].docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }).sort(function (a, b) { return String(b.fecha).localeCompare(String(a.fecha)) || String(b.fecha_on || "").localeCompare(String(a.fecha_on || "")); });
        });
    }
    /* Bolivia: alumnos de cada entrenador en los últimos 30 días (sistema de Calistenia, por sus turnos). */
    function cargarMetricas() {
        if (PY || M.metricas || !window.CM || !CM.conSesion || !CM.conSesion()) return Promise.resolve();
        var h = hoy(), d = new Date(h + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - 29);
        return CM.llamar("asistencia_por_instructor", { desde: d.toISOString().slice(0, 10), hasta: h }).then(function (r) {
            if (typeof r === "string") r = JSON.parse(r); if (r && r.result && !r.entrenadores) r = r.result;
            var l = (r && r.entrenadores) || []; M.metricas = {};
            l.forEach(function (x) { M.metricas[x.key_entrenador] = x; });
            M.medAlumnos = C.mediana(l.map(function (x) { return Number(x.clientes_distintos) || 0; }));
            M.listaEntrenadores = l;
        }).catch(function () {});
    }
    function evento(p, datos) {
        var e = Object.assign({ persona: p.id, uid: p.uid || "", fecha: hoy(), detalle: "", por: M.yo, por_nombre: M.nombre, fecha_on: ahora() }, datos);
        if (e.puntos == null) delete e.puntos;
        return col("car_evento").add(e).then(function (ref) { M.eventos.unshift(Object.assign({ id: ref.id }, e)); return e; });
    }
    function cambiarNivel(p, nuevo, motivo) {
        var antes = p.nivel || "base", sube = C.nivel(M.cfg, nuevo).orden > C.nivel(M.cfg, antes).orden;
        return col("car_persona").doc(p.id).update({ nivel: nuevo, nivel_desde: hoy(), fecha_mod: ahora() }).then(function () {
            p.nivel = nuevo; p.nivel_desde = hoy();
            return evento(p, { tipo: sube ? "sube" : "baja", nivel_antes: antes, nivel_despues: nuevo, detalle: motivo });
        });
    }

    /* ---------- piezas ---------- */
    function kpi(t, v, s, tono) { return el("div", { class: "op-kpi" + (tono ? " is-" + tono : "") }, [el("span", { text: t }), el("b", { text: v }), s ? el("small", { text: s }) : null]); }
    function grafico(eventos) {
        var s = C.cotizacion(eventos).serie; if (!s.length) return el("p", { class: "op-vacio", text: "Todavía sin movimientos: cotización 100." });
        var W = 640, H = 170, ml = 36, mr = 12, mt = 14, mb = 24, pts = [{ fecha: s[0].fecha, valor: 100 }].concat(s);
        var max = Math.max.apply(null, pts.map(function (p) { return p.valor; }).concat([110])), min = Math.min.apply(null, pts.map(function (p) { return p.valor; }).concat([90]));
        var X = function (i) { return ml + (pts.length === 1 ? 0 : i / (pts.length - 1)) * (W - ml - mr); }, Y = function (v) { return mt + (max - v) / (max - min) * (H - mt - mb); };
        var d = pts.map(function (p, i) { return (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(p.valor).toFixed(1); }).join("");
        var ult = pts[pts.length - 1].valor, color = ult >= 100 ? "#6FBF95" : "#E5736B";
        var svg = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Cotización en el tiempo">' +
            '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + Y(100) + '" y2="' + Y(100) + '" stroke="#3A3E44" stroke-dasharray="4 4"/>' +
            '<text x="' + (ml - 6) + '" y="' + (Y(100) + 4) + '" text-anchor="end" font-size="11" fill="#A4A8AF">100</text>' +
            '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="2"/>' +
            pts.map(function (p, i) { return '<circle cx="' + X(i) + '" cy="' + Y(p.valor) + '" r="3" fill="' + color + '"><title>' + fecha(p.fecha) + " · " + p.valor + (p.tipo ? " · " + (C.TIPOS[p.tipo] || p.tipo) : "") + "</title></circle>"; }).join("") +
            '<text x="' + ml + '" y="' + (H - 6) + '" font-size="11" fill="#A4A8AF">' + fecha(pts[0].fecha) + '</text><text x="' + (W - mr) + '" y="' + (H - 6) + '" text-anchor="end" font-size="11" fill="#A4A8AF">' + fecha(pts[pts.length - 1].fecha) + "</text></svg>";
        var w = el("div", { class: "cr-graf" }); w.innerHTML = svg; return w;
    }
    /* Qué hace falta para llegar a un escalón (volver a la base = cumplir el plan de mejora). */
    function requisitos(n) { return n && n.orden === 0 && !(n.requisitos || []).length ? ["Cumplir el plan de mejora 60 días sin llamadas nuevas"] : (n && n.requisitos) || []; }
    function lista(items) { return items && items.length ? el("ul", { class: "cr-lista" }, items.map(function (t) { return el("li", { text: t }); })) : el("p", { class: "op-vacio", text: "—" }); }
    function historial(evs) {
        if (!evs.length) return el("p", { class: "op-vacio", text: "Sin eventos todavía." });
        return el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [
            el("thead", {}, [el("tr", {}, ["Fecha", "Qué", "Detalle", "Puntos", "Registró"].map(function (t) { return el("th", { text: t }); }))]),
            el("tbody", {}, evs.map(function (e) {
                var p = e.puntos != null ? e.puntos : (C.PUNTOS[e.tipo] || 0);
                var que = (C.TIPOS[e.tipo] || e.tipo) + (e.tipo === "llamada" ? " " + (e.paso || 1) + ".ª" : "") + (e.falta ? " · " + e.falta : "") + (e.nivel_despues ? " → " + C.nivel(M.cfg, e.nivel_despues).nombre : "");
                return el("tr", {}, [el("td", { text: fecha(e.fecha) }), el("td", { text: que }), el("td", { text: e.detalle || "" }), el("td", { class: "is-n " + (p > 0 ? "cr-sube" : p < 0 ? "cr-baja" : ""), text: p > 0 ? "+" + p : String(p) }), el("td", { text: e.por_nombre || "" })]);
            }))])]);
    }
    function imprimir(texto) {
        var w = window.open("", "_blank"); if (!w) { msg("El navegador bloqueó la ventana: permití ventanas emergentes para imprimir.", "warn"); return; }
        w.document.write("<!doctype html><meta charset='utf-8'><title>Carta</title><pre style='white-space:pre-wrap;font:14px/1.6 Arial,sans-serif;margin:40px'></pre>");
        w.document.querySelector("pre").textContent = texto; w.document.close(); w.focus(); w.print();
    }
    function bloqueCarta(texto) {
        M.carta = texto;
        return el("div", { class: "op-card" }, [el("h2", { text: "Carta lista para firmar" }), el("div", { class: "cr-carta", text: texto }),
            el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn is-fuerte", text: "Imprimir", onclick: function () { imprimir(texto); } }),
                el("button", { type: "button", class: "op-btn", text: "Copiar", onclick: function () { try { navigator.clipboard.writeText(texto); msg("Carta copiada.", "ok"); } catch (e) {} } })])]);
    }
    function datosCarta(p, extra) { return Object.assign({ ciudad: PY ? "Asunción" : "Santa Cruz", fecha: fecha(hoy()), nombre: p.nombre, cargo: p.cargo, sucursal: p.sucursal, por: M.nombre, pais: PY ? "paraguay" : "bolivia" }, extra); }

    /* ---------- diamante ---------- */
    function diamante(personas, yoId, alClic) {
        var niv = C.niveles(M.cfg), maxA = Math.max.apply(null, niv.map(function (n) { return n.orden; }).concat([1])), maxB = Math.max.apply(null, niv.map(function (n) { return -n.orden; }).concat([1]));
        var w = el("div", { class: "cr-diamante", role: "list", "aria-label": "Escalones del diamante" });
        niv.forEach(function (n, i) {
            var aca = personas.filter(function (p) { return C.nivel(M.cfg, p.nivel || "base").id === n.id; });
            var cls = "cr-fila " + (n.orden > 0 ? "is-arriba" : n.orden < 0 ? "is-abajo" : "is-base") + (yoId && aca.some(function (p) { return p.id === yoId; }) ? " is-yo" : "");
            var fila = el("div", { class: cls, role: "listitem", style: "width:" + C.ancho(n.orden, maxA, maxB) + "%" }, [
                el("h3", {}, [n.nombre, el("small", { text: (yoId ? "" : aca.length + (aca.length === 1 ? " persona" : " personas") + " · ") + n.pago })])
            ]);
            if (yoId) { if (aca.some(function (p) { return p.id === yoId; })) fila.appendChild(el("span", { class: "cr-aca", text: "Estás acá" })); }
            else if (aca.length) fila.appendChild(el("div", { class: "cr-nombres" }, aca.map(function (p) {
                var evs = eventosDe(p.id), t = C.tendencia(evs, hoy()), v = C.cotizacion(evs).valor;
                return el("button", { type: "button", class: "cr-nombre", title: p.nombre + (p.sucursal ? " · " + p.sucursal : "") + " · cotización " + v, onclick: function () { alClic(p); } },
                    [corto(p.nombre), el("i", { class: t === "sube" ? "cr-sube" : t === "baja" ? "cr-baja" : "", text: (t === "sube" ? "▲ " : t === "baja" ? "▼ " : "") + v })]);
            })));
            w.appendChild(fila);
            if (n.orden === 0) w.appendChild(el("p", { class: "cr-flecha", text: "↑ capacitación, resultados y comunidad suben · repetir fallas baja ↓" }));
        });
        return w;
    }
    function vistaDiamante() {
        var l = activos(), niv = C.niveles(M.cfg), arriba = 0, abajo = 0, base = 0, h = hoy();
        l.forEach(function (p) { var o = C.nivel(M.cfg, p.nivel || "base").orden; if (o > 0) arriba++; else if (o < 0) abajo++; else base++; });
        var llam = M.eventos.filter(function (e) { return e.tipo === "llamada" && C.dias(e.fecha, h) <= 30; }).length;
        var sucs = M.personas.map(function (p) { return p.sucursal; }).filter(function (s, i, a) { return s && a.indexOf(s) === i; }).sort();
        var sel = el("select", { "aria-label": "Sucursal" }, [el("option", { value: "", text: "Todas las sucursales" })].concat(sucs.map(function (s) { return el("option", { value: s, text: s }); })));
        sel.value = M.sucursal; sel.onchange = function () { M.sucursal = sel.value; pintar(); };
        var w = el("div", {}, [
            el("div", { class: "op-kpis" }, [kpi("Personal", String(l.length), niv.length + " escalones"), kpi("Subiendo", String(arriba), "arriba de la base", "ok"), kpi("En la base", String(base), "donde todos arrancan"), kpi("Bajando", String(abajo), "abajo de la base", abajo ? "bad" : ""), kpi("Llamadas de atención", String(llam), "últimos 30 días", llam ? "warn" : "")]),
            el("div", { class: "op-acc", style: "margin-top:10px" }, [sel])
        ]);
        if (!M.personas.length) w.appendChild(el("p", { class: "op-msg is-warn", text: "Todavía no hay personal cargado: agregalo en «Configurar»" + (PY ? "." : " (o traé los entrenadores del sistema de Calistenia).") }));
        w.appendChild(diamante(l, null, function (p) { M.sel = p.id; M.vista = "ficha"; M.carta = ""; pintar(); window.scrollTo(0, 0); }));
        return w;
    }

    /* ---------- ficha ---------- */
    function vistaFicha() {
        var p = M.personas.filter(function (x) { return x.id === M.sel; })[0];
        if (!p) { M.vista = "diamante"; return vistaDiamante(); }
        var evs = eventosDe(p.id), n = C.nivel(M.cfg, p.nivel || "base"), arriba = C.vecino(M.cfg, n.id, 1), abajo = C.vecino(M.cfg, n.id, -1), cot = C.cotizacion(evs);
        var w = el("div", { style: "display:flex;flex-direction:column;gap:12px" });
        w.appendChild(el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "← Volver al diamante", onclick: function () { M.vista = "diamante"; M.carta = ""; pintar(); } })]));
        var met = p.key_entrenador && M.metricas ? M.metricas[p.key_entrenador] : null;
        w.appendChild(el("div", { class: "op-kpis" }, [
            kpi(p.nombre, n.nombre, [p.cargo, p.sucursal].filter(Boolean).join(" · ") + (p.nivel_desde ? " · desde " + fecha(p.nivel_desde) : "")),
            kpi("Cotización", String(cot.valor), "arrancó en 100 · " + ({ sube: "▲ subiendo", baja: "▼ bajando", estable: "estable" })[C.tendencia(evs, hoy())], cot.valor >= 100 ? "ok" : "bad"),
            met ? kpi("Alumnos distintos (30 días)", String(met.clientes_distintos), M.medAlumnos != null ? "la mitad de los entrenadores tiene " + Math.round(M.medAlumnos) + " o menos" : "", met.clientes_distintos >= (M.medAlumnos || 0) ? "ok" : "warn") : null,
            met ? kpi("Asistencias (30 días)", String(met.asistentes), met.promedio_por_turno + " por turno · " + met.turnos_con_alumnos + " turnos") : null
        ]));
        if (!met && !PY && p.key_entrenador) w.appendChild(el("p", { class: "op-muted", text: "Los alumnos de este entrenador salen del sistema de Calistenia: abrí el centro de mando con la sesión de datos activa para verlos." }));
        w.appendChild(el("div", { class: "op-fila" }, [
            el("div", { class: "op-card" }, [el("h2", { text: "Cotización en el tiempo" }), grafico(evs)]),
            el("div", { class: "op-card" }, [el("h2", { text: "Escalón: " + n.nombre }), el("p", { class: "op-muted", text: n.pago }), lista(n.beneficios),
                arriba ? el("p", { class: "op-muted", text: "Para subir a " + arriba.nombre + " (" + arriba.pago + "):" }) : el("p", { class: "op-muted", text: "Está en el escalón más alto." }), arriba ? lista(requisitos(arriba)) : null,
                abajo ? el("p", { class: "op-muted", text: "Abajo: " + abajo.nombre + " · " + abajo.pago }) : null])
        ]));
        if (M.carta) w.appendChild(bloqueCarta(M.carta));
        if (M.puede) w.appendChild(acciones(p, evs));
        w.appendChild(el("div", { class: "op-card" }, [el("h2", { text: "Historial (no se borra)" }), historial(evs)]));
        return w;
    }
    function acciones(p, evs) {
        var card = el("div", { class: "op-card is-rojo" }, [el("h2", { text: "Registrar" })]);
        var tipo = el("select", { "aria-label": "Qué registrar" }, [["llamada", "Llamada de atención"], ["merito", "Mérito"], ["reconocimiento", "Reconocimiento (se publica)"], ["capacitacion", "Capacitación completada"], ["capacitacion_no", "No aprovechó una capacitación"], ["nivel", "Cambiar de escalón"], ["nota", "Nota"]].map(function (o) { return el("option", { value: o[0], text: o[1] }); }));
        var falta = el("input", { list: "cr-faltas", placeholder: "Ej.: Llegar tarde" }), dl = el("datalist", { id: "cr-faltas" }, ((M.cfg && M.cfg.faltas) || C.FALTAS).map(function (f) { return el("option", { value: f }); }));
        var det = el("textarea", { rows: "3", maxlength: "600", placeholder: "Qué pasó, con fecha, hora y lugar (o el logro, con números)" });
        var fec = el("input", { type: "date", value: hoy(), max: hoy() });
        var pts = el("input", { type: "number", min: "1", max: "30", value: "6" });
        var niv = el("select", { "aria-label": "Escalón nuevo" }, C.niveles(M.cfg).map(function (n) { return el("option", { value: n.id, text: n.nombre }); })); niv.value = p.nivel || "base";
        var aviso = el("p", { class: "op-muted cr-paso", "aria-live": "polite" });
        var cFalta = el("label", { class: "op-campo" }, ["Falta", falta]), cPts = el("label", { class: "op-campo" }, ["Puntos que suma", pts]), cNiv = el("label", { class: "op-campo" }, ["Escalón nuevo", niv]);
        var btn = el("button", { type: "submit", class: "op-btn is-fuerte", text: "Registrar" });
        function ver() {
            var t = tipo.value;
            cFalta.hidden = t !== "llamada"; cPts.hidden = !(t === "merito" || t === "reconocimiento"); cNiv.hidden = t !== "nivel";
            pts.value = t === "reconocimiento" ? "10" : "6";
            aviso.textContent = "";
            if (t === "llamada" && falta.value.trim()) {
                var s = C.siguientePaso(evs, falta.value, fec.value || hoy());
                aviso.textContent = s.acuerdo ? "Corresponde el ACUERDO DE AJUSTE: baja a «" + (C.vecino(M.cfg, "base", -1) || {}).nombre + "», sin pago por nivel." + (s.misma < 2 ? " (Llega por sumar 4 llamadas en 6 meses.)" : "") : "Sería la " + s.paso + ".ª llamada por «" + falta.value.trim() + "»" + (s.total ? " · tiene " + s.total + " llamada" + (s.total === 1 ? "" : "s") + " en los últimos 6 meses" : "") + ".";
            }
            if (t === "nivel" && niv.value !== (p.nivel || "base")) {
                var nn = C.nivel(M.cfg, niv.value);
                aviso.textContent = nn.orden < C.nivel(M.cfg, p.nivel || "base").orden ? "Baja a «" + nn.nombre + "». El motivo queda en el historial." + (nn.id === "ayudante" ? " Se arma la propuesta de nuevas condiciones: la persona decide si la acepta." : "") : "Sube a «" + nn.nombre + "»: " + nn.pago + ".";
            }
        }
        [tipo, falta, fec, niv].forEach(function (x) { x.addEventListener("input", ver); x.addEventListener("change", ver); });
        var form = el("form", { class: "cr-form" }, [el("label", { class: "op-campo" }, ["Qué", tipo]), el("label", { class: "op-campo" }, ["Fecha", fec]), cFalta, dl, cPts, cNiv,
            el("label", { class: "op-campo is-todo" }, ["Detalle", det]), el("div", { class: "is-todo" }, [aviso]), el("div", { class: "op-acc is-todo" }, [btn])]);
        form.addEventListener("submit", function (ev) {
            ev.preventDefault();
            var t = tipo.value, d = det.value.trim(), f = fec.value || hoy();
            if (!d) { msg("Escribí el detalle: con hechos y fechas queda como prueba.", "warn"); return; }
            if (t === "llamada" && !falta.value.trim()) { msg("Elegí o escribí la falta.", "warn"); return; }
            if (t === "nivel" && niv.value === (p.nivel || "base")) { msg("Elegí un escalón distinto.", "warn"); return; }
            btn.disabled = true; msg("Guardando…");
            var trabajo;
            if (t === "llamada") {
                var s = C.siguientePaso(evs, falta.value, f), fl = falta.value.trim();
                trabajo = evento(p, { tipo: "llamada", falta: fl, paso: s.paso, detalle: d, fecha: f }).then(function () {
                    if (!s.acuerdo) { M.carta = C.carta(s.paso === 1 ? "llamada1" : "llamada2", datosCarta(p, { falta: fl, detalle: d, fecha: fecha(f) })); return; }
                    var bajo = C.vecino(M.cfg, "base", -1), destino = bajo && C.nivel(M.cfg, p.nivel || "base").orden > bajo.orden ? bajo.id : null;
                    return evento(p, { tipo: "acuerdo", falta: fl, detalle: "Acuerdo de ajuste por «" + fl + "»", fecha: f }).then(function () {
                        M.carta = C.carta("acuerdo", datosCarta(p, { falta: fl, detalle: d, fecha: fecha(f) }));
                        if (destino) return cambiarNivel(p, destino, "Tercera llamada de atención: acuerdo de ajuste por «" + fl + "»");
                    });
                });
            } else if (t === "nivel") {
                trabajo = cambiarNivel(p, niv.value, d).then(function () { if (niv.value === "ayudante") M.carta = C.carta("ayudante", datosCarta(p, {})); });
            } else {
                var extra = { tipo: t, detalle: d, fecha: f };
                if (t === "merito" || t === "reconocimiento") extra.puntos = Math.max(1, Math.min(30, Number(pts.value) || 6));
                trabajo = evento(p, extra).then(function () {
                    if (t !== "reconocimiento") return;
                    M.carta = C.carta("reconocimiento", datosCarta(p, { detalle: d }));
                    /* Llega a Marketing para publicarlo en el momento. */
                    return col("car_publicar").add({ persona: p.id, nombre: p.nombre, cargo: p.cargo || "", sucursal: p.sucursal || "", motivo: d, estado: "pendiente", por: M.yo, por_nombre: M.nombre, fecha_on: ahora() }).catch(function () {});
                });
            }
            trabajo.then(function () { msg(t === "reconocimiento" ? "Registrado. Le llegó a Marketing para publicarlo." : "Registrado en el historial.", "ok"); pintar(); }, function (e) { msg(errTxt(e), "bad"); btn.disabled = false; });
        });
        card.appendChild(form); ver();
        return card;
    }

    /* ---------- mi carrera ---------- */
    function vistaMia() {
        var p = M.personas.filter(function (x) { return x.uid === M.yo && x.activo !== false; })[0];
        if (!p) return el("div", { class: "op-card" }, [el("h2", { text: "Mi carrera" }), el("p", { class: "op-muted", text: "Todavía no estás en el diamante. Pedile a RRHH que te agregue con tu usuario del ERP." })]);
        var evs = eventosDe(p.id), n = C.nivel(M.cfg, p.nivel || "base"), arriba = C.vecino(M.cfg, n.id, 1), cot = C.cotizacion(evs);
        var faltan = requisitos(arriba);
        var w = el("div", { style: "display:flex;flex-direction:column;gap:12px" }, [
            el("div", { class: "op-kpis" }, [kpi("Tu escalón", n.nombre, n.pago), kpi("Tu cotización", String(cot.valor), "arrancaste en 100", cot.valor >= 100 ? "ok" : "bad"),
                arriba ? kpi("Si subís a " + arriba.nombre, arriba.pago, "", "ok") : kpi("Estás arriba de todo", "Seguí así", "")]),
            diamante([p], p.id, function () {}),
            el("div", { class: "op-fila" }, [
                el("div", { class: "op-card" }, [el("h2", { text: arriba ? "Qué ganás si subís" : "Lo que tenés" }), lista((arriba || n).beneficios)]),
                el("div", { class: "op-card" }, [el("h2", { text: arriba ? "Qué te falta para subir" : "Para mantenerte" }), lista(arriba ? faltan : ["Cero llamadas de atención", "Seguir capacitándote"]),
                    el("p", { class: "op-muted", text: "La capacitación es el camino: el que se forma, sube y gana más." })])
            ]),
            el("div", { class: "op-card" }, [el("h2", { text: "Tu cotización" }), grafico(evs)]),
            el("div", { class: "op-card" }, [el("h2", { text: "Tu historial" }), historial(evs)])
        ]);
        return w;
    }

    /* ---------- configurar ---------- */
    function vistaConfig() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:12px" });
        /* Personal */
        var nom = el("input", { maxlength: "120", placeholder: "Nombre completo" }), cargo = el("input", { maxlength: "80", placeholder: "Entrenador, ATC, cajero…" }), suc = el("input", { maxlength: "80", placeholder: "Sucursal" });
        var uid = el("input", { maxlength: "80", placeholder: "Opcional: key del usuario en el ERP" });
        var add = el("button", { type: "submit", class: "op-btn is-fuerte", text: "Agregar a la base" });
        var f = el("form", { class: "cr-form" }, [el("label", { class: "op-campo" }, ["Nombre", nom]), el("label", { class: "op-campo" }, ["Cargo", cargo]), el("label", { class: "op-campo" }, ["Sucursal", suc]),
            el("label", { class: "op-campo" }, ["Usuario del ERP (para «Mi carrera»)", uid]), el("div", { class: "op-acc is-todo" }, [add])]);
        f.addEventListener("submit", function (e) {
            e.preventDefault(); if (!nom.value.trim()) { msg("Falta el nombre.", "warn"); return; }
            add.disabled = true;
            alta({ nombre: nom.value.trim(), cargo: cargo.value.trim(), sucursal: suc.value.trim(), uid: uid.value.trim() }).then(function () { msg("Agregado a la base.", "ok"); pintar(); }, function (er) { msg(errTxt(er), "bad"); add.disabled = false; });
        });
        var card = el("div", { class: "op-card" }, [el("h2", { text: "Personal" }), el("p", { class: "op-muted", text: "Todos entran en la base. Con el usuario del ERP, la persona ve «Mi carrera» al entrar al centro de mando." }), f]);
        if (!PY) card.appendChild(el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "Traer entrenadores del sistema de Calistenia", onclick: traerEntrenadores })]));
        var act = M.personas.filter(function (p) { return p.activo !== false; });
        if (act.length) card.appendChild(el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, ["Nombre", "Cargo", "Sucursal", "Escalón", "Usuario ERP", ""].map(function (t) { return el("th", { text: t }); }))]),
            el("tbody", {}, act.map(function (p) {
                return el("tr", {}, [el("td", { text: p.nombre }), el("td", { text: p.cargo || "" }), el("td", { text: p.sucursal || "" }), el("td", { text: C.nivel(M.cfg, p.nivel || "base").nombre }),
                    el("td", {}, [el("button", { type: "button", class: "op-link", text: p.uid ? "Cambiar" : "Vincular", onclick: function () { var k = prompt("Key del usuario de " + p.nombre + " en el ERP:", p.uid || ""); if (k == null) return; col("car_persona").doc(p.id).update({ uid: k.trim(), fecha_mod: ahora() }).then(function () { p.uid = k.trim(); return Promise.all(eventosDe(p.id).map(function (e) { e.uid = p.uid; return col("car_evento").doc(e.id).update({ uid: p.uid }); })); }).then(function () { msg("Vinculado: ya ve su historial en «Mi carrera».", "ok"); pintar(); }, function (er) { msg(errTxt(er), "bad"); }); } })]),
                    el("td", {}, [el("button", { type: "button", class: "op-link", text: "Dar de baja", onclick: function () { if (!confirm("¿Dar de baja a " + p.nombre + "? Su historial queda guardado.")) return; col("car_persona").doc(p.id).update({ activo: false, fecha_mod: ahora() }).then(function () { p.activo = false; pintar(); }, function (er) { msg(errTxt(er), "bad"); }); } })])]);
            }))])]));
        w.appendChild(card);
        /* Escalones */
        if (M.config) {
            var niv = C.niveles(M.cfg).map(function (n) { return Object.assign({}, n); });
            var cajas = el("div", { style: "display:flex;flex-direction:column;gap:10px" }, niv.map(function (n) {
                var a = el("input", { maxlength: "60", value: n.nombre }), b = el("input", { maxlength: "160", value: n.pago }), c = el("textarea", { rows: "3" }), d = el("textarea", { rows: "3" });
                c.value = (n.beneficios || []).join("\n"); d.value = (n.requisitos || []).join("\n");
                [a, b, c, d].forEach(function (x) { x.addEventListener("input", function () { n.nombre = a.value; n.pago = b.value; n.beneficios = c.value.split("\n").map(function (t) { return t.trim(); }).filter(Boolean); n.requisitos = d.value.split("\n").map(function (t) { return t.trim(); }).filter(Boolean); }); });
                return el("div", { class: "cr-form", style: "border-top:1px solid #2B2E33;padding-top:10px" }, [el("label", { class: "op-campo" }, [(n.orden > 0 ? "▲ " : n.orden < 0 ? "▼ " : "● ") + "Escalón", a]), el("label", { class: "op-campo" }, ["Pago", b]),
                    el("label", { class: "op-campo" }, ["Beneficios (uno por línea)", c]), el("label", { class: "op-campo" }, ["Requisitos para llegar (uno por línea)", d])]);
            }));
            var faltas = el("textarea", { rows: "4" }); faltas.value = ((M.cfg && M.cfg.faltas) || C.FALTAS).join("\n");
            var g = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar escalones y faltas", onclick: function () {
                g.disabled = true;
                var doc = { niveles: niv.map(function (n) { return { id: n.id, orden: n.orden, nombre: String(n.nombre || "").slice(0, 60), pago: String(n.pago || "").slice(0, 160), beneficios: (n.beneficios || []).slice(0, 12), requisitos: (n.requisitos || []).slice(0, 12) }; }),
                    faltas: faltas.value.split("\n").map(function (t) { return t.trim(); }).filter(Boolean).slice(0, 40), por: M.nombre, fecha_mod: ahora() };
                col("car_cfg").doc("general").set(doc).then(function () { M.cfg = doc; msg("Guardado.", "ok"); pintar(); }, function (er) { msg(errTxt(er), "bad"); g.disabled = false; });
            } });
            w.appendChild(el("div", { class: "op-card" }, [el("h2", { text: "Escalones del diamante" }), el("p", { class: "op-muted", text: "Los pagos son el pago por nivel, que va escrito en el contrato como variable; el sueldo base no cambia en ningún escalón." }), cajas,
                el("label", { class: "op-campo" }, ["Faltas comunes (una por línea)", faltas]), el("div", { class: "op-acc" }, [g])]));
        }
        return w;
    }
    function alta(d) {
        var doc = { nombre: d.nombre, cargo: d.cargo || "", sucursal: d.sucursal || "", uid: d.uid || "", key_entrenador: d.key_entrenador || "", nivel: "base", nivel_desde: hoy(), activo: true, por: M.yo, fecha_on: ahora() };
        return col("car_persona").add(doc).then(function (ref) {
            var p = Object.assign({ id: ref.id }, doc); M.personas.push(p);
            return evento(p, { tipo: "alta", detalle: "Entra a la base del diamante" + (d.cargo ? " como " + d.cargo : "") });
        });
    }
    function traerEntrenadores() {
        msg("Leyendo los entrenadores del sistema…");
        M.metricas = null;
        cargarMetricas().then(function () {
            var l = (M.listaEntrenadores || []).filter(function (x) { return x.entrenador && !M.personas.some(function (p) { return p.key_entrenador === x.key_entrenador; }); });
            if (!M.listaEntrenadores) { msg("No se pudo leer el sistema de Calistenia: abrí el centro de mando con la sesión de datos activa.", "bad"); return; }
            if (!l.length) { msg("No hay entrenadores nuevos para traer.", "ok"); return; }
            if (!confirm("Se agregan " + l.length + " entrenadores a la base del diamante. ¿Seguir?")) { msg(""); return; }
            var i = 0;
            (function uno() {
                if (i >= l.length) { msg(l.length + " entrenadores agregados a la base.", "ok"); pintar(); return; }
                var x = l[i++];
                alta({ nombre: String(x.entrenador).replace(/\s+/g, " ").trim(), cargo: "Entrenador", sucursal: String(x.sucursales || "").split(",")[0].trim(), key_entrenador: x.key_entrenador }).then(uno, function (e) { msg(errTxt(e), "bad"); });
            })();
        });
    }

    /* ---------- pantalla ---------- */
    function tabs() {
        var t = $("cr-tabs"); t.textContent = "";
        var l = (M.puede ? [["diamante", "Diamante"]] : []).concat([["mi", "Mi carrera"]], M.puede ? [["config", "Configurar"]] : []);
        l.forEach(function (x) {
            var on = M.vista === x[0] || (x[0] === "diamante" && M.vista === "ficha");
            var b = el("button", { type: "button", role: "tab", class: on ? "is-on" : "", "aria-selected": on ? "true" : "false", text: x[1] });
            b.onclick = function () { M.vista = x[0]; M.carta = ""; pintar(); }; t.appendChild(b);
        });
    }
    function pintar() {
        tabs(); var v = $("cr-vista"); v.textContent = "";
        v.appendChild(M.vista === "ficha" ? vistaFicha() : M.vista === "mi" ? vistaMia() : M.vista === "config" ? vistaConfig() : vistaDiamante());
    }

    /* ---------- arranque ---------- */
    if (PY) $("cr-eyebrow").textContent = "Calistenia Company · Paraguay · Personal";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    CMFB.listo.then(function () {
        var cl = (CMFB.estado && CMFB.estado.claims) || {}, personal = !!(CMFB.estado && CMFB.estado.usuario && cl.ref === 1 && Number(cl.vence) > Date.now());
        if (!CMFB.sesionVigente() && !personal) {
            msg("Entrá con tu usuario del ERP para ver tu carrera.", "warn");
            $("cr-vista").appendChild(el("p", {}, [el("a", { class: "op-btn is-fuerte", href: "referidos.html" + (PY ? "?pais=paraguay" : ""), text: "Entrar con mi usuario del ERP" })]));
            $("cr-vista").appendChild(el("p", { class: "op-muted", text: "Después de entrar, volvé a esta página." }));
            return;
        }
        var r = function (x) { return CMFB.sesionVigente() && CMFB.tieneRolPais(x); };
        M.yo = CMFB.usuarioKey(); M.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        M.puede = r("direccion") || r("rrhh") || r("administracion") || r("supervision");
        M.config = r("direccion") || r("rrhh");
        M.vista = M.puede ? (/#mi\b/.test(location.hash) ? "mi" : "diamante") : "mi";
        msg("Cargando…");
        return cargar().then(function () { msg(""); pintar(); return cargarMetricas(); }).then(function () { if (M.vista === "ficha") pintar(); }, function (e) { msg(errTxt(e), "bad"); pintar(); });
    });
})();
