/* CRM · Contactos: buscador, ficha única y posibles duplicados (nunca se fusionan solos). */
(function () {
    "use strict";
    var C = window.CRMD, $ = C.$, el = C.el, msg = C.msg, V = $("cd-vista"), S = { q: "", pagina: 0, vista: "buscar" }, turno = 0;
    var perms = C.PY ? (CM_USUARIO.tableros_py || []).concat(CM_USUARIO.tableros.indexOf("direccion") >= 0 ? ["direccion"] : []) : CM_USUARIO.tableros;
    var AMPLIO = ["direccion", "administracion", "jefe_atc"].some(function (x) { return perms.indexOf(x) >= 0; });
    var RES = { no_contesta: "No contesta", interesado: "Interesado", agendado: "Agendado", no_interesado: "No le interesa", numero_errado: "Número errado", ya_activo: "Ya está activo", otro: "Otro", renueva: "Renueva", lo_piensa: "Lo piensa", no_renueva: "No renueva" };
    var CAN = { whatsapp: "WhatsApp", llamada: "Llamada", correo: "Correo", presencial: "En persona", instagram: "Instagram", facebook: "Messenger", otro: "Otro" };
    var EST = { por_atender: "Por atender", en_curso: "En curso", atendido: "Atendido", no_requiere: "No requiere respuesta", bot: "Lo atiende el bot" };

    function tabs() {
        var n = $("cc-tabs"); if (!AMPLIO) return; n.hidden = false; n.textContent = "";
        [["buscar", "Buscar"], ["duplicados", "Posibles duplicados"]].forEach(function (t) { n.appendChild(el("button", { type: "button", text: t[1], class: S.vista === t[0] ? "is-on" : "", "aria-current": S.vista === t[0] ? "page" : null, onclick: function () { S.vista = t[0]; S.pagina = 0; tabs(); if (t[0] === "buscar") buscador(); else duplicados(); } })); });
    }
    function paginas(total, por, ir) {
        var ult = Math.ceil(total / por) - 1; if (ult < 1) return null;
        return el("div", { class: "cd-pag" }, [el("button", { type: "button", class: "op-btn", text: "Anterior", disabled: S.pagina <= 0, onclick: function () { S.pagina--; ir(); } }), el("span", { text: "Página " + (S.pagina + 1) + " de " + (ult + 1) }), el("button", { type: "button", class: "op-btn", text: "Siguiente", disabled: S.pagina >= ult, onclick: function () { S.pagina++; ir(); } })]);
    }
    function buscador() {
        V.textContent = "";
        var i = el("input", { type: "search", id: "cc-q", value: S.q, autocomplete: "off", placeholder: "Nombre, CI, teléfono o correo" }), res = el("div", { id: "cc-res" }), reloj;
        i.addEventListener("input", function () { clearTimeout(reloj); reloj = setTimeout(function () { S.q = i.value; S.pagina = 0; buscar(); }, 350); });
        V.appendChild(el("form", { class: "cd-buscar", role: "search", onsubmit: function (e) { e.preventDefault(); clearTimeout(reloj); S.q = i.value; S.pagina = 0; buscar(); } }, [el("label", { for: "cc-q", text: AMPLIO ? "Buscar un cliente" : "Buscar entre tus clientes" }), el("div", {}, [i, el("button", { type: "submit", class: "op-btn is-fuerte", text: "Buscar" })])]));
        V.appendChild(res); buscar();
    }
    function buscar() {
        var r = $("cc-res"), n = ++turno; if (!r) return;
        if (AMPLIO && S.q.trim().length < 3) { r.textContent = ""; msg("Escribí al menos 3 letras o 4 números."); return; }
        msg("Buscando…");
        C.pedir("buscar", { q: S.q, pagina: S.pagina }).then(function (d) {
            if (n !== turno || !$("cc-res")) return; r.textContent = "";
            msg(d.total ? d.total.toLocaleString("es-BO") + (d.total === 1 ? " cliente" : " clientes") + (d.propios && !S.q ? " en tu lista" : "") : d.propios ? (d.clientes ? "Ninguno de tus clientes coincide." : "Todavía no tenés clientes asignados.") : "Nadie coincide. Probá con el CI o el teléfono.");
            r.appendChild(el("ul", { class: "cd-lista" }, d.filas.map(function (c) { return el("li", {}, [el("button", { type: "button", onclick: function () { ficha(c.id); } }, [el("b", { text: c.nombre }), el("span", { text: [c.ci && "CI " + c.ci, c.telefono, c.correo].filter(Boolean).join(" · ") || "Sin datos de contacto" })])]); })));
            var p = paginas(d.total, 20, buscar); if (p) r.appendChild(p);
        }, function (e) { if (n === turno) { r.textContent = ""; msg(e.message, "bad"); } });
    }
    function bloque(t, hijos) { return el("section", { class: "cd-bloque" }, [el("h3", { text: t })].concat(hijos)); }
    function dato(t, v, sub) { return el("div", { class: "cd-dato" }, [el("span", { text: t }), el("b", { text: v || "—" }), sub ? el("small", { text: sub }) : null]); }
    function lineas(l, vacio) { return l.length ? el("ul", { class: "cd-lineas" }, l.map(function (x) { return el("li", {}, [el("time", { text: C.fecha(x[0]) }), el("div", {}, [el("b", { text: x[1] }), x[2] ? el("span", { text: x[2] }) : null])]); })) : el("p", { class: "op-muted", text: vacio }); }
    function ficha(id) {
        var v = C.ventana("Ficha del cliente", [el("p", { class: "op-msg", text: "Abriendo la ficha…" })]);
        C.pedir("ficha", { id: id }).then(function (d) { if (document.contains(v)) pintarFicha(v, d); }, function (e) { v.lastChild.textContent = e.message; v.lastChild.className = "op-msg is-bad"; });
    }
    function pintarFicha(v, d) {
        var c = d.cliente, k = d.consentimiento || {}; while (v.children.length > 1) v.lastChild.remove(); v.querySelector("h2").textContent = c.nombre;
        var add = function (x) { if (x) v.appendChild(x); };
        add(el("p", { class: "cd-sub" }, [[c.ci && "CI " + c.ci, c.telefono, c.correo].filter(Boolean).join(" · ") || "Sin datos de contacto"])); add(C.contacto(c.telefono));
        d.avisos.forEach(function (a) { add(el("p", { class: "op-msg is-warn", text: a })); });
        var a = d.asistencia || {};
        add(el("div", { class: "cd-datos" }, [
            dato("Plan", d.plan ? d.plan.paquete : d.compras ? "Sin plan" : "Sin dato", d.plan ? (d.plan.vigente ? "Vigente" : "Vencido") : null), dato(d.plan && !d.plan.vigente ? "Venció" : "Vence", d.plan ? C.fecha(d.plan.fin) : "—"),
            dato("Sucursal", d.sucursal), dato("ATC", d.responsable || "Sin asignar"),
            a.sin_datos ? dato("Asistencias", "Sin dato", "Paraguay todavía no las registra") : dato("Asistencias, 30 días", a.dias30 == null ? "Sin dato" : String(a.dias30), a.ultima ? "Última: " + C.fecha(a.ultima) : null), dato("Cliente desde", c.alta ? C.fecha(c.alta) : "Sin dato")]));
        if (d.parecidos.length) add(bloque("Puede estar repetido", [el("p", { class: "op-muted", text: "Comparte CI, teléfono o correo con: " + d.parecidos.map(function (x) { return x.nombre; }).join(", ") + ". Se revisa en «Posibles duplicados»." })]));
        add(bloque("Tareas", [lineas(d.tareas.map(function (t) { return [t.fecha, t.que, t.quien]; }), "Nada agendado.")]));
        add(bloque("Compras", [d.compras ? lineas(d.compras.map(function (x) { return [x.fecha, x.paquete + " · " + C.plata(x.precio), [x.sucursal, x.fin && "hasta " + C.fecha(x.fin), x.anulada && "Anulada"].filter(Boolean).join(" · ")]; }), "Sin compras.") : el("p", { class: "op-muted", text: "Sin dato por ahora." })]));
        add(bloque("Gestiones", [lineas(d.gestiones.map(function (g) { return [g.fecha, (CAN[g.canal] || "Contacto") + " · " + (RES[g.resultado] || g.resultado || "—"), [g.quien, g.nota].filter(Boolean).join(" · ")]; }), "Nadie registró un contacto todavía.")]));
        var rc = el("div", {}, [el("p", { class: "op-muted", text: "Buscando…" })]); add(bloque("Reclamos", [rc])); reclamos(rc, c);
        add(bloque("Referidos y campañas", [lineas(d.prospectos.map(function (p) { return [p.fecha, C.ORIGEN[p.origen] + " · " + p.detalle, C.ETAPAS[p.etapa] + (p.responsable_nombre ? " · " + p.responsable_nombre : "")]; }), "No llegó por un referido, un formulario ni un anuncio registrado.")]));
        if (d.conversaciones) add(bloque("Conversaciones", [lineas(d.conversaciones.map(function (x) { return [x.fecha, CAN[x.canal] || "Mensaje", [EST[x.estado], x.texto].filter(Boolean).join(" · ")]; }), "Sin conversaciones con este teléfono.")]));
        var sel = {}, nota = el("input", { type: "text", maxlength: "300", value: k.nota || "", placeholder: "Ej.: lo dijo por WhatsApp" }), av = el("p", { class: "op-msg", role: "status", text: k.fecha ? "Última respuesta: " + C.fecha(k.fecha) + (k.nombre ? " · " + k.nombre : "") : "Todavía no se le preguntó." });
        var g = el("button", { type: "submit", "data-op": "contactos", class: "op-btn is-fuerte", text: "Guardar" });
        add(bloque("¿Acepta que le escribamos?", [el("form", { class: "cd-form", onsubmit: function (e) {
            e.preventDefault(); g.disabled = true;
            C.pedir("consentir", { id: c.id, whatsapp: sel.whatsapp.value, correo: sel.correo.value, llamada: sel.llamada.value, nota: nota.value }).then(function () { av.textContent = "Guardado."; av.className = "op-msg is-ok"; }, function (x) { av.textContent = x.message; av.className = "op-msg is-bad"; }).then(function () { g.disabled = false; });
        } }, [["whatsapp", "WhatsApp"], ["correo", "Correo"], ["llamada", "Llamadas"]].map(function (x) {
            sel[x[0]] = el("select", {}, [["", "Sin dato"], ["si", "Sí"], ["no", "No"]].map(function (o) { return el("option", { value: o[0], text: o[1], selected: (k[x[0]] || "") === o[0] }); })); return el("label", {}, [x[1], sel[x[0]]]);
        }).concat([el("label", { class: "is-ancho" }, ["Nota", nota]), g, av]))]));
    }
    /* Reclamos: los lee directo, con sus reglas (cada ATC, los que cargó o le tocan). Se cargan y se resuelven en su pestaña. */
    var RECL = null;
    function leerReclamos() {
        if (RECL && Date.now() - RECL.a < 60000) return RECL.p;
        var q = firebase.firestore().collection((C.PY ? "py_" : "") + "crm_reclamo"), yo = CMFB.usuarioKey(), leer = function (x) { return x.get().then(function (s) { return s.docs.map(function (d) { return Object.assign({ key: d.id }, d.data()); }); }); };
        var p = AMPLIO ? leer(q.orderBy("fecha_on", "desc").limit(400)) : Promise.all([leer(q.where("responsable", "==", yo)), leer(q.where("creado_por", "==", yo))]).then(function (x) { var o = {}; x[0].concat(x[1]).forEach(function (r) { o[r.key] = r; }); return Object.keys(o).map(function (k) { return o[k]; }); });
        RECL = { a: Date.now(), p: p }; p.catch(function () { RECL = null; }); return p;
    }
    function reclamos(caja, c) {
        var R = window.CRM_REC, base = "crm-reclamos.html" + (C.PY ? "?pais=paraguay" : "");
        leerReclamos().then(function (l) {
            l = R.deCliente(l, c).slice(0, 10); caja.textContent = "";
            caja.appendChild(l.length ? el("ul", { class: "cd-lineas" }, l.map(function (r) { return el("li", {}, [el("time", { text: C.fecha(r.fecha_on) }), el("div", {}, [el("a", { style: "color: inherit", href: base + "#ver=" + encodeURIComponent(r.key), text: r.detalle.slice(0, 120) + (r.detalle.length > 120 ? "…" : "") }), el("span", { text: [R.ESTADOS[r.estado], R.vivo(r) && "plazo " + C.fecha(r.plazo), r.responsable_nombre].filter(Boolean).join(" · ") })])]); })) : el("p", { class: "op-muted", text: AMPLIO ? "Sin reclamos." : "Sin reclamos tuyos de este cliente." }));
        }, function () { caja.textContent = ""; caja.appendChild(el("p", { class: "op-muted", text: "No se pudieron leer los reclamos. Probá de nuevo." })); }).then(function () {
            if (!window.CRM_NIVEL || CRM_NIVEL.opera("atencion")) caja.appendChild(el("a", { class: "op-btn", href: base + "#nuevo=" + encodeURIComponent(c.nombre + "|" + (c.telefono || "")), text: "Cargar un reclamo" }));
        });
    }
    function duplicados() {
        turno++; var n = turno; V.textContent = ""; msg("Buscando repetidos…");
        C.pedir("duplicados", { pagina: S.pagina }).then(function (d) {
            if (n !== turno) return; V.textContent = "";
            msg(d.total ? d.total + (d.total === 1 ? " grupo para revisar." : " grupos para revisar.") + " Marcar la respuesta no borra ni une nada: el arreglo se hace en el ERP." : "No hay posibles duplicados por revisar.", d.total ? "" : "ok");
            d.filas.forEach(function (g) {
                var caja = el("article", { class: "cd-dup" }), marcar = function (dec) { return function () { [].forEach.call(caja.querySelectorAll(".cd-acc button"), function (b) { b.disabled = true; }); C.pedir("decidir", { id: g.id, decision: dec }).then(duplicados, function (e) { msg(e.message, "bad"); }); }; };
                caja.appendChild(el("h3", { text: "Mismo " + g.por.join(" y ") }));
                caja.appendChild(el("ul", { class: "cd-lista" }, g.clientes.map(function (c) { return el("li", {}, [el("button", { type: "button", onclick: function () { ficha(c.id); } }, [el("b", { text: c.nombre }), el("span", { text: [c.ci && "CI " + c.ci, c.telefono, c.correo, c.alta && "desde " + C.fecha(c.alta)].filter(Boolean).join(" · ") })])]); })));
                caja.appendChild(el("div", { class: "cd-acc", "data-tot": "contactos" }, [el("button", { type: "button", class: "op-btn", text: "Es la misma persona", onclick: marcar("misma") }), el("button", { type: "button", class: "op-btn", text: "Son personas distintas", onclick: marcar("distintas") })]));
                V.appendChild(caja);
            });
            var p = paginas(d.total, 20, duplicados); if (p) V.appendChild(p);
        }, function (e) { if (n === turno) msg(e.message, "bad"); });
    }
    /* Desde un chat: #q=nombre o teléfono. */
    function deEnlace() { var m = /^#q=(.+)/.exec(location.hash); if (!m) return false; try { S.q = decodeURIComponent(m[1]).slice(0, 80); } catch (e) { return false; } S.pagina = 0; S.vista = "buscar"; C.cerrar(); tabs(); buscador(); return true; }
    window.addEventListener("hashchange", deEnlace);
    if (!deEnlace()) { tabs(); buscador(); }
})();
