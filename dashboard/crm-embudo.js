/* CRM · Embudo único: anuncios, ManyChat, formulario web y referidos. «Ganado» lo confirma el servidor con una compra real. */
(function () {
    "use strict";
    var C = window.CRMD, $ = C.$, el = C.el, msg = C.msg, V = $("cd-vista"), S = { dias: "90", origen: "", quien: "", q: "", paginas: {}, etapa: "nuevo" }, D = null, turno = 0;
    function cargar(quieto) {
        var n = ++turno; if (!quieto) msg("Cargando…");
        return C.pedir("embudo", { dias: S.dias, origen: S.origen, quien: S.quien, q: S.q, paginas: S.paginas }).then(function (d) { if (n !== turno) return; D = d; msg(""); pintar(); }, function (e) { if (n === turno) msg(e.message, "bad"); });
    }
    function elegir(id, t, ops) { return el("label", {}, [t, el("select", { id: id, onchange: function () { S[id.slice(3)] = this.value; S.paginas = {}; cargar(); } }, ops.map(function (o) { return el("option", { value: o[0], text: o[1], selected: S[id.slice(3)] === o[0] }); }))]); }
    function pintar() {
        var foco = document.activeElement && document.activeElement.id; V.textContent = "";
        var r = D.resumen, op = [["", "Todas"], ["libres", "Sin responsable"]];
        if (!D.solo_anuncios) op.push(["mios", "Míos"]); if (D.equipo) op = op.concat(D.equipo.map(function (e) { return [e.key, e.nombre]; }));
        V.appendChild(el("div", { class: "cd-datos" }, [["Sin responsable", r.libres, "libres"], ["Para hoy o atrasados", r.para_hoy, null]].concat(D.solo_anuncios || D.asigna ? [] : [["Míos", r.mios, "mios"]]).map(function (x) { return el("div", { class: "cd-dato" }, [el("span", { text: x[0] }), el("b", { text: String(x[1]) }), x[2] && x[1] ? el("button", { type: "button", class: "cd-link", text: "Ver", onclick: function () { S.quien = x[2]; S.paginas = {}; cargar(); } }) : null]); })));
        var q = el("input", { type: "search", id: "ce-q", value: S.q, placeholder: "Nombre, teléfono o CI" }), reloj;
        q.addEventListener("input", function () { clearTimeout(reloj); reloj = setTimeout(function () { S.q = q.value; S.paginas = {}; cargar(true); }, 400); });
        V.appendChild(el("div", { class: "cd-filtros" }, [el("label", {}, ["Buscar", q]), elegir("ce-dias", "Llegaron en", [["30", "30 días"], ["60", "60 días"], ["90", "90 días"], ["180", "6 meses"]]),
            elegir("ce-origen", "Origen", [["", "Todos"]].concat(Object.keys(C.ORIGEN).filter(function (k) { return D.origenes[k] || k === S.origen; }).map(function (k) { return [k, C.ORIGEN[k] + " (" + (D.origenes[k] || 0) + ")"]; }))), elegir("ce-quien", "Responsable", op)]));
        if (foco === "ce-q") { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
        if (!D.total) { V.appendChild(el("p", { class: "op-muted", text: "No llegaron interesados en este período. Aparecen solos cuando alguien completa un formulario de anuncio o de la web, escribe por ManyChat o usa un código de referido." })); return; }
        V.appendChild(el("nav", { class: "op-tabs cd-etapas", "aria-label": "Etapas" }, Object.keys(C.ETAPAS).map(function (e) { return el("button", { type: "button", class: S.etapa === e ? "is-on" : "", "aria-current": S.etapa === e ? "true" : null, text: C.ETAPAS[e] + " " + D.etapas[e].total, onclick: function () { S.etapa = e; pintar(); } }); })));
        V.appendChild(el("div", { class: "cd-embudo" }, Object.keys(C.ETAPAS).map(function (e) {
            var x = D.etapas[e];
            return el("section", { class: "cd-col" + (S.etapa === e ? " is-activa" : ""), "data-etapa": e }, [el("h2", {}, [C.ETAPAS[e], el("span", { text: String(x.total) })])].concat(x.filas.map(tarjeta)).concat([
                x.filas.length ? null : el("p", { class: "op-muted", text: "Vacío" }), x.total > x.filas.length ? el("button", { type: "button", class: "op-btn", text: "Ver más (" + (x.total - x.filas.length) + ")", onclick: function () { S.paginas[e] = (S.paginas[e] || 0) + 1; cargar(true); } }) : null]));
        })));
    }
    function tarjeta(p) {
        var tarde = p.proxima_fecha && p.proxima_fecha <= D.hoy;
        return el("button", { type: "button", class: "cd-tarjeta", onclick: function () { abrir(p); } }, [el("b", { text: p.nombre }), el("span", { text: C.ORIGEN[p.origen] + " · " + C.fecha(p.fecha) }), el("span", { text: p.responsable_nombre || (p.etapa === "ganado" || p.etapa === "perdido" ? "" : "Sin responsable") }),
            p.dice_vendido ? el("em", { class: "is-warn", text: "Marcado como vendido: falta la compra en el sistema" }) : null, p.venta ? el("em", { class: "is-ok", text: p.venta.paquete + " · " + C.plata(p.venta.monto) }) : null, p.motivo ? el("em", { text: C.MOTIVOS[p.motivo] || p.motivo }) : null,
            p.proxima_fecha ? el("em", { class: tarde ? "is-bad" : "", text: C.fecha(p.proxima_fecha) + " · " + (p.proxima || "Volver a contactar") }) : null]);
    }
    function abrir(p) {
        var av = el("p", { class: "op-msg", role: "status" }), cand = el("div"), cerrada = p.etapa === "ganado", mio = p.responsable === D.uid, puede = D.opera !== false && (D.asigna || D.solo_anuncios || mio || (p.tipo === "ads" && p.responsable === D.uid));
        var v = C.ventana(p.nombre, [el("p", { class: "cd-sub", text: [p.telefono, p.ci && "CI " + p.ci, p.correo].filter(Boolean).join(" · ") || "Sin datos de contacto" }), C.contacto(p.telefono), el("p", { text: C.ORIGEN[p.origen] + " · " + p.detalle + " · llegó el " + C.fecha(p.fecha) }), p.mensaje ? el("blockquote", { text: p.mensaje }) : null]);
        function hacer(accion, datos, boton) {
            if (boton) boton.disabled = true; av.className = "op-msg"; av.textContent = datos.etapa === "ganado" ? "Buscando la compra en el sistema…" : "Guardando…"; cand.textContent = "";
            return C.pedir(accion, Object.assign({ id: p.id }, datos)).then(function (r) { C.cerrar(); return cargar(true).then(function () { msg(r.prospecto.nombre + ": " + (accion === "tomar" ? "ahora es tuyo." : "guardado."), "ok"); }); }, function (e) {
                if (boton) boton.disabled = false; av.textContent = e.message; av.className = "op-msg is-bad";
                ((e.datos && e.datos.candidatos) || []).forEach(function (c) { cand.appendChild(el("button", { type: "button", class: "op-btn", text: c.nombre + (c.ci ? " · CI " + c.ci : ""), onclick: function () { hacer(accion, Object.assign({}, datos, { cliente_id: c.id })); } })); });
            });
        }
        if (cerrada) v.appendChild(el("p", { class: "op-msg is-ok", text: "Venta confirmada en el sistema: " + p.venta.paquete + " · " + C.plata(p.venta.monto) + " · " + C.fecha(p.venta.fecha) + (p.venta.sucursal ? " · " + p.venta.sucursal : "") }));
        if (D.opera !== false && !p.responsable && !cerrada && !D.solo_anuncios && !D.asigna) v.appendChild(el("button", { type: "button", class: "op-btn is-fuerte", text: "Tomarlo", onclick: function () { hacer("tomar", {}, this); } }));
        if (D.asigna && !cerrada) {
            var qs = el("select", {}, [el("option", { value: "", text: "Sin responsable" })].concat((D.equipo || []).map(function (e) { return el("option", { value: e.key, text: e.nombre, selected: e.key === p.responsable }); })));
            v.appendChild(el("form", { class: "cd-form", onsubmit: function (e) { e.preventDefault(); hacer("asignar", { responsable: qs.value || null }, e.submitter); } }, [el("label", { class: "is-ancho" }, ["Responsable", qs]), el("button", { type: "submit", class: "op-btn", text: "Asignar" })]));
        }
        if (puede && !cerrada) {
            var et = el("select", {}, Object.keys(C.ETAPAS).map(function (e) { return el("option", { value: e, text: C.ETAPAS[e], selected: e === p.etapa }); })), mo = el("select", {}, [el("option", { value: "", text: "Elegí el motivo" })].concat(Object.keys(C.MOTIVOS).map(function (k) { return el("option", { value: k, text: C.MOTIVOS[k], selected: k === p.motivo }); })));
            var pr = el("input", { type: "text", maxlength: "160", value: p.proxima || "", placeholder: "Ej.: llamar para la clase de prueba" }), pf = el("input", { type: "date", min: D.hoy, value: p.proxima_fecha || "" }), no = el("input", { type: "text", maxlength: "300", placeholder: "Qué pasó" });
            var lm = el("label", { class: "is-ancho" }, ["Motivo de la pérdida", mo]), l1 = el("label", {}, ["Próxima acción", pr]), l2 = el("label", {}, ["¿Cuándo?", pf]), nota = el("p", { class: "op-muted is-ancho", text: "Al guardar se busca su compra en el sistema. Sin compra no queda como ganado." });
            var ver = function () { lm.hidden = et.value !== "perdido"; l1.hidden = l2.hidden = et.value === "perdido" || et.value === "ganado"; nota.hidden = et.value !== "ganado"; }; et.addEventListener("change", ver); ver();
            v.appendChild(el("form", { class: "cd-form", onsubmit: function (e) { e.preventDefault(); hacer("mover", { etapa: et.value, motivo: mo.value, proxima: pr.value, proxima_fecha: pf.value, nota: no.value }, e.submitter); } }, [el("label", { class: "is-ancho" }, ["Etapa", et]), lm, l1, l2, nota, el("label", { class: "is-ancho" }, ["Nota", no]), el("button", { type: "submit", class: "op-btn is-fuerte", text: "Guardar" })]));
        }
        v.appendChild(av); v.appendChild(cand);
        if ((p.historial || []).length) v.appendChild(el("section", { class: "cd-bloque" }, [el("h3", { text: "Historial" }), el("ul", { class: "cd-lineas" }, p.historial.slice().reverse().map(function (h) { return el("li", {}, [el("time", { text: C.fecha(h.f) }), el("div", {}, [el("b", { text: h.que }), el("span", { text: h.por })])]); }))]));
    }
    cargar();
})();
