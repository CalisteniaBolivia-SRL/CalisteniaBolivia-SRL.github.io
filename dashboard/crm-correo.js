/* CRM · Correo masivo. Todo pasa por la función «crmCorreo»: acá llegan cantidades, nunca direcciones de clientes.
   Marketing arma, cuenta y prueba; solo Dirección aprueba un envío, viendo a cuántas personas llega. */
(function () {
    "use strict";
    var D = window.CRMD, $ = D.$, el = D.el, E = { d: null, v: "campanas", b: null, cuenta: null }, T = null;
    var TIPO = { activos: "Clientes con plan vigente", por_vencer: "Planes por vencer", vencidos: "Planes vencidos", nuevos: "Clientes nuevos", todos: "Todos los clientes con correo" };
    var EST = { borrador: ["Borrador", ""], preparando: ["Preparando", "warn"], programada: ["Aprobada", "warn"], enviando: ["Enviando", "warn"], pausada: ["Pausada", "bad"], enviada: ["Enviada", "ok"], cancelada: ["Cancelada", ""] };
    var FUERA = [["sin_correo", "no tienen correo cargado"], ["invalido", "tienen un correo mal escrito o de relleno"], ["no_quiere", "pidieron que no les escribamos"], ["baja", "se dieron de baja o su correo rebota"], ["sin_permiso", "todavía no aceptaron recibir correos"], ["repetido", "comparten correo con otra persona de la lista"]];
    function pedir(a, d) { return D.pedir(a, d, "crmCorreo"); }
    function num(n) { return Number(n || 0).toLocaleString("es-BO"); }
    function hora(f) { var x = new Date(f); return isNaN(x) ? "" : x.toLocaleString("es-BO", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: D.PY ? "America/Asuncion" : "America/La_Paz" }); }
    function boton(t, fn, rojo) { var b = el("button", { type: "button", class: "op-btn" + (rojo ? " is-rojo" : ""), text: t, onclick: function () { b.disabled = true; Promise.resolve(fn()).catch(function (e) { D.msg(e.message, "bad"); }).then(function () { b.disabled = false; }); } }); return b; }
    function grupo(s) { var t = TIPO[s.tipo] || s.tipo; if (s.tipo === "por_vencer") t += ", hasta " + s.dias + " días"; if (s.tipo === "vencidos") t += ", hace " + s.desde + " a " + s.hasta + " días"; if (s.tipo === "nuevos") t += ", últimos " + s.dias + " días"; return t + (s.sucursal ? " · " + s.sucursal : ""); }
    function cargar(m) { return pedir("inicio").then(function (d) { E.d = d; D.msg(m || "", m ? "ok" : ""); pintar(); }, function (e) { D.msg(e.message, "bad"); }); }
    function accion(a, c, ok) { return pedir(a, { id: c.id }).then(function () { return cargar(ok); }); }

    /* ---------- lista ---------- */
    function fila(c) {
        var s = EST[c.estado] || [c.estado, ""], r = c.resultados, A = E.d.aprueba, sg = E.d.cfg.seguimiento, bs = [];
        if (c.estado === "borrador") bs.push(boton("Abrir", function () { abrir(c); }));
        else bs.push(boton("Copiar", function () { abrir(Object.assign({}, c, { id: null, nombre: c.nombre + " (copia)" })); }));
        if (c.estado === "programada" || c.estado === "enviando") bs.push(boton("Pausar", function () { return accion("pausar", c, "Pausada. No sale ningún correo más."); }));
        if (c.estado === "pausada" && A) bs.push(boton("Reanudar", function () { return accion("seguir", c, "Reanudada."); }));
        if ((A && /programada|pausada|preparando/.test(c.estado)) || c.estado === "borrador") bs.push(boton(c.estado === "borrador" ? "Descartar" : "Cancelar", function () { if (confirm("¿" + (c.estado === "borrador" ? "Descartar" : "Cancelar") + " «" + c.nombre + "»? No se puede deshacer.")) return accion("cancelar", c, "Listo."); }));
        var pct = function (n) { return r && r.entregados ? num(n) + " (" + Math.round(n / r.entregados * 100) + " %)" : r ? num(n) : "—"; };
        return el("tr", {}, [
            el("td", {}, [el("b", { text: c.nombre }), el("small", { text: grupo(c.segmento) }), el("small", { text: c.aprobada_por ? "Aprobó " + c.aprobada_por : "Armó " + c.por })]),
            el("td", {}, [el("span", { class: "cm-estado" + (s[1] ? " is-" + s[1] : ""), text: s[0] }), c.para && c.estado === "programada" ? el("small", { text: "Desde el " + hora(c.para) }) : null, c.aviso ? el("small", { text: c.aviso }) : null, c.revisar ? el("small", { text: num(c.revisar) + " para revisar: no se sabe si salieron y no se reenvían." }) : null]),
            el("td", { class: "n", "data-t": "Enviados" }, [c.total ? num(c.enviados) + " de " + num(c.total) : "—"]),
            el("td", { class: "n", "data-t": "Llegaron" }, [r ? num(r.entregados) : "—", r && r.rebotes ? el("small", { text: num(r.rebotes) + " rebotaron" }) : null]),
            el("td", { class: "n", "data-t": "Abrieron" }, [sg ? pct(r && r.abiertos) : "sin dato"]), el("td", { class: "n", "data-t": "Tocaron el enlace" }, [sg ? pct(r && r.clics) : "sin dato"]),
            el("td", { class: "n", "data-t": "Bajas" }, [r ? num(r.bajas) : "—", r && r.quejas ? el("small", { text: num(r.quejas) + " lo marcaron como spam" }) : null]),
            el("td", {}, [el("div", { class: "cm-botones", style: "margin:0" }, bs)])]);
    }
    function lista() {
        var v = $("cd-vista"), l = E.d.campanas.filter(function (c) { return c.estado !== "cancelada" || c.enviados; });
        v.appendChild(el("div", { class: "cm-botones" }, [boton("Nueva campaña", function () { abrir(null); }, true), boton("Actualizar", function () { return cargar(); })]));
        v.appendChild(el("p", { class: "op-muted", text: "Hoy salieron " + num(E.d.hoy_van) + " de " + num(E.d.cfg.tope_dia) + " correos permitidos por día. Se envía de 9 a 20." }));
        if (!l.length) { v.appendChild(el("p", { text: "Todavía no hay campañas. Creá la primera: no se envía nada hasta que Dirección la apruebe." })); return; }
        v.appendChild(el("table", { class: "cm-tabla" }, [el("thead", {}, [el("tr", {}, ["Campaña", "Estado", "Enviados", "Llegaron", "Abrieron", "Tocaron el enlace", "Bajas", ""].map(function (t, i) { return el("th", { class: i > 1 && i < 7 ? "n" : "", text: t }); }))]), el("tbody", {}, l.map(fila))]));
        if (!E.d.cfg.seguimiento) v.appendChild(el("p", { class: "op-muted", text: "Abiertos y clics figuran «sin dato» hasta que se conecte el seguimiento de enlaces en Bird." }));
    }

    /* ---------- editor ---------- */
    function abrir(c) {
        var s = (c && c.segmento) || { tipo: "vencidos", desde: 1, hasta: 60 }, k = (c && c.contenido) || {};
        E.b = { id: (c && c.id) || null, probada: !!(c && c.id && c.probada), nombre: (c && c.nombre) || "", segmento: Object.assign({ dias: 7, desde: 1, hasta: 60, sucursal: "", solo_si: false }, s), contenido: Object.assign({}, k) }; E.cuenta = null; E.sucia = !(c && c.id); E.v = "editor"; D.msg(""); pintar();
    }
    function campo(t, o, max, at, ancho) { var i = el(at === "area" ? "textarea" : "input", { maxlength: String(max), value: o.obj[o.k] || "", type: at === "area" ? null : at || "text", oninput: function () { o.obj[o.k] = i.value; tocar(o.seg); } }); if (o.ph) i.placeholder = o.ph; return el("label", { class: ancho === false ? "" : "is-ancho" }, [t, i]); }
    /* Achica la foto en la pantalla (1200 de ancho alcanza para un correo) y la sube: no hace falta tener ningún enlace. */
    function achicar(f) {
        return new Promise(function (ok, no) {
            var u = URL.createObjectURL(f), i = new Image();
            i.onload = function () { var z = Math.min(1, 1200 / i.naturalWidth, 3000 / i.naturalHeight), c = document.createElement("canvas"), x; c.width = Math.max(1, Math.round(i.naturalWidth * z)); c.height = Math.max(1, Math.round(i.naturalHeight * z)); x = c.getContext("2d"); x.fillStyle = "#FFFFFF"; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL("image/jpeg", 0.85)); };
            i.onerror = function () { URL.revokeObjectURL(u); no(new Error("No se pudo abrir esa imagen. Elegí una foto JPG o PNG.")); }; i.src = u;
        });
    }
    function imagen(k) {
        var z = el("div", { class: "is-ancho cm-imagen" }), f = el("input", { type: "file", accept: "image/*", hidden: true, "aria-label": "Elegir imagen", onchange: function () { var a = f.files[0]; f.value = ""; if (a) subir(a); } });
        function subir(a) {
            var b = E.b; z.textContent = ""; z.appendChild(el("p", { class: "op-muted", role: "status", text: "Subiendo la imagen…" }));
            return achicar(a).then(function (d) { return pedir("imagen", { datos: d }); }).then(function (r) { k.imagen = r.url; if (E.b === b) { tocar(); D.msg("Imagen lista. Guardá la campaña para no perderla.", "ok"); } }).catch(function (e) { D.msg(e.message, "bad"); }).then(pinta);
        }
        function pinta() {
            z.textContent = ""; z.appendChild(el("span", { class: "cm-rotulo", text: "Imagen (opcional)" })); if (k.imagen) z.appendChild(el("img", { src: k.imagen, alt: "Imagen del correo" }));
            z.appendChild(el("div", { class: "cm-botones", style: "margin:0" }, [el("button", { type: "button", class: "op-btn", text: k.imagen ? "Cambiar imagen" : "Elegir imagen", onclick: function () { f.click(); } }), k.imagen ? el("button", { type: "button", class: "op-btn", text: "Quitar", onclick: function () { k.imagen = ""; tocar(); pinta(); } }) : null])); z.appendChild(f);
        }
        pinta(); return z;
    }
    function tocar(seg) { E.sucia = true; if (seg) { E.cuenta = null; var l = $("cm-cuenta"); if (l) l.textContent = ""; } clearTimeout(T); T = setTimeout(vista, 700); acciones(); }
    function vista() {
        var c = E.b && E.b.contenido; if (E.v !== "editor") return; var p = $("cm-prev"); if (!p) return;
        if (String(c.asunto || "").trim().length < 3 || String(c.cuerpo || "").trim().length < 10) { p.textContent = ""; p.appendChild(el("p", { text: "Escribí el asunto y el texto para ver cómo queda." })); return; }
        return pedir("vista", { segmento: E.b.segmento, contenido: c }).then(function (r) {
            var f = el("iframe", { title: "Vista previa del correo", sandbox: "" }); p.textContent = ""; p.appendChild(el("p", {}, ["De ", el("b", { text: r.de })])); p.appendChild(el("p", {}, ["Asunto ", el("b", { text: r.asunto })])); p.appendChild(f); f.srcdoc = r.html;
        }, function (e) { p.textContent = ""; p.appendChild(el("p", { class: "op-msg is-bad", text: e.message })); });
    }
    function contar() {
        return pedir("contar", { segmento: E.b.segmento }).then(function (r) {
            E.cuenta = r.cuentas; var c = $("cm-cuenta"), n = r.cuentas; c.textContent = "";
            c.appendChild(el("p", { class: "cm-llega", text: n.llega ? "Llega a " + num(n.llega) + (n.llega === 1 ? " persona" : " personas") : "No llega a nadie" }));
            c.appendChild(el("ul", { class: "cm-fuera" }, [el("li", { text: "El grupo tiene " + num(n.grupo) + ". Quedan afuera:" })].concat(FUERA.filter(function (x) { return n[x[0]]; }).map(function (x) { return el("li", { text: num(n[x[0]]) + " " + x[1] }); }))));
            if (D.PY && !n.llega) c.appendChild(el("p", { class: "op-muted", text: "En Paraguay el ERP todavía no tiene correos de clientes cargados. Cuando se carguen, aparecen solos acá." }));
            acciones();
        });
    }
    function guardar() { return pedir("guardar", { id: E.b.id, nombre: E.b.nombre, segmento: E.b.segmento, contenido: E.b.contenido }).then(function (r) { E.b.id = r.id; E.sucia = false; E.b.probada = !!r.probada; acciones(); D.msg("Guardada.", "ok"); }); }
    function probar() {
        var i = $("cm-prueba"), a = i.value.trim(); if (!a) { i.focus(); throw new Error("Escribí a qué correo mando la prueba."); }
        return (E.sucia ? guardar() : Promise.resolve()).then(function () { return pedir("probar", { id: E.b.id, correo: a }); }).then(function () { E.b.probada = true; acciones(); D.msg("Prueba enviada a " + a + ". Miralá en el correo antes de aprobar.", "ok"); });
    }
    function aprobar() {
        return (E.cuenta ? Promise.resolve() : contar()).then(function () {
            var n = E.cuenta.llega, cu = el("input", { type: "datetime-local" }), si = el("input", { type: "checkbox" }), m = el("p", { class: "op-msg", role: "status" }), ir = el("button", { type: "submit", class: "op-btn is-rojo", text: "Enviar a " + num(n) + (n === 1 ? " persona" : " personas") });
            var dias = Math.ceil(n / E.d.cfg.tope_dia), f = el("form", { class: "cd-form", onsubmit: function (e) {
                e.preventDefault(); if (!si.checked) { m.textContent = "Marcá la casilla para confirmar."; m.className = "op-msg is-bad"; return; } ir.disabled = true;
                /* La hora se escribe en la del país, no en la de la computadora. */
                pedir("aprobar", { id: E.b.id, esperado: n, para: cu.value ? cu.value + ":00" + (D.PY ? "-03:00" : "-04:00") : null }).then(function () { D.cerrar(); E.v = "campanas"; return cargar("Aprobada. Empieza a salir en los próximos minutos, de 9 a 20."); }, function (x) { ir.disabled = false; m.textContent = x.message; m.className = "op-msg is-bad"; if (x.datos && x.datos.llega) { n = x.datos.llega; ir.textContent = "Enviar a " + num(n) + " personas"; si.checked = false; E.cuenta = null; } });
            } }, [el("label", { class: "is-ancho" }, ["Empezar el (vacío: ahora)", cu]), el("label", { class: "is-ancho cm-tilde" }, [si, "Vi la prueba y quiero enviarlo a clientes reales"]), m, ir]);
            D.ventana("Aprobar «" + E.b.nombre + "»", [el("p", { class: "cd-sub", text: grupo(E.b.segmento) }), el("p", { class: "cd-sub", text: "Asunto: " + E.b.contenido.asunto }), el("p", { class: "cd-sub", text: dias > 1 ? "Con el tope de " + num(E.d.cfg.tope_dia) + " por día, tarda unos " + num(dias) + " días." : "Sale completo en el día." }), f]);
        });
    }
    function acciones() {
        var z = $("cm-acciones"); if (!z || !E.b) return; var A = E.d.aprueba, listo = E.b.id && !E.sucia && E.b.probada; z.textContent = "";
        var g = boton(E.sucia ? "Guardar" : "Guardada", guardar); g.disabled = !E.sucia; z.appendChild(g); if (A) { var b = boton("Aprobar y enviar…", aprobar, true); b.disabled = !listo; z.appendChild(b); }
        z.appendChild(boton("Guardar como plantilla", function () { var n = prompt("Nombre de la plantilla", E.b.nombre); if (n) return pedir("plantilla", { nombre: n, contenido: E.b.contenido }).then(function () { return pedir("inicio"); }).then(function (d) { E.d = d; D.msg("Plantilla guardada.", "ok"); }); }));
        var a = $("cm-falta"); a.textContent = listo ? (A ? "" : "Lista. Avisale a Dirección para que la apruebe.") : E.b.id && E.sucia && E.b.probada ? "Hay cambios sin guardar. Tocá «Guardar». Si cambiaste lo que dice el correo, hay que mandar otra prueba." : !E.b.id || E.sucia ? "Guardala y mandate una prueba" + (A ? " para poder aprobarla." : ". Después la aprueba Dirección.") : "Falta mandar la prueba.";
    }
    function editor() {
        var v = $("cd-vista"), b = E.b, s = b.segmento, k = b.contenido, conPlan = /activos|por_vencer|vencidos/.test(s.tipo);
        var tipo = el("select", { onchange: function () { s.tipo = tipo.value; if (s.tipo === "nuevos") s.dias = 30; if (s.tipo === "por_vencer") s.dias = 7; if (!/activos|por_vencer|vencidos/.test(s.tipo)) s.sucursal = ""; tocar(true); pintar(); } }, Object.keys(TIPO).map(function (t) { return el("option", { value: t, text: TIPO[t] }); })); tipo.value = s.tipo;
        var n = function (t, key, min, max) { var i = el("input", { type: "number", inputmode: "numeric", min: String(min), max: String(max), value: String(s[key]), oninput: function () { s[key] = Number(i.value); tocar(true); } }); return el("label", {}, [t, i]); };
        var suc = null; if (conPlan && !D.PY) { var so = el("select", { onchange: function () { s.sucursal = so.value; tocar(true); } }, [el("option", { value: "", text: "Todas" })].concat(["Berea", "Busch", "Chonta", "Cristo", "Cusis", "Equipetrol", "Guaracachi", "Mutualista", "Pirai", "Santos Dumont", "Sur"].map(function (x) { return el("option", { value: x, text: x }); }))); so.value = s.sucursal || ""; suc = el("label", {}, ["Sucursal", so]); }
        var si = el("input", { type: "checkbox", onchange: function () { s.solo_si = si.checked; tocar(true); } }); si.checked = !!s.solo_si;
        var pl = E.d.plantillas.length ? el("select", { onchange: function () { var x = E.d.plantillas.filter(function (p) { return p.id === pl.value; })[0]; if (x && (!k.cuerpo || confirm("¿Reemplazar lo escrito por la plantilla «" + x.nombre + "»?"))) { b.contenido = Object.assign({}, x.contenido); tocar(); pintar(); } } }, [el("option", { value: "", text: "Empezar de cero" })].concat(E.d.plantillas.map(function (p) { return el("option", { value: p.id, text: p.nombre }); }))) : null;
        v.appendChild(el("div", { class: "cm-botones" }, [boton("← Campañas", function () { if (!E.sucia || !(k.cuerpo || k.asunto) || confirm("Hay cambios sin guardar. ¿Salir igual?")) { E.v = "campanas"; return cargar(); } })]));
        v.appendChild(el("div", { class: "cm-correo" }, [el("div", {}, [
            el("div", { class: "cd-form", style: "margin-top:0" }, [campo("Nombre de la campaña (solo lo ve el equipo)", { obj: b, k: "nombre" }, 80), pl ? el("label", { class: "is-ancho" }, ["Plantilla", pl]) : null]),
            el("h2", { text: "A quiénes" }), el("div", { class: "cd-form" }, [el("label", { class: "is-ancho" }, ["Grupo", tipo]), s.tipo === "por_vencer" ? n("Vencen dentro de (días)", "dias", 0, 60) : null, s.tipo === "nuevos" ? n("Se inscribieron en los últimos (días)", "dias", 1, 365) : null, s.tipo === "vencidos" ? n("Vencidos hace al menos (días)", "desde", 1, 729) : null, s.tipo === "vencidos" ? n("y como mucho (días)", "hasta", 1, 730) : null, suc,
                el("label", { class: "is-ancho cm-tilde" }, [si, "Solo a quienes aceptaron recibir correos en su ficha"])]), boton("Ver a cuántos llega", contar), el("div", { id: "cm-cuenta", "aria-live": "polite" }),
            el("h2", { text: "Qué dice" }), el("div", { class: "cd-form" }, [campo("Asunto", { obj: k, k: "asunto", ph: "Ej.: {nombre}, te esperamos de vuelta" }, 120), campo("Texto que se ve al lado del asunto (opcional)", { obj: k, k: "adelanto" }, 140), campo("Título (opcional)", { obj: k, k: "titulo" }, 120), campo("Texto", { obj: k, k: "cuerpo" }, 5000, "area"),
                el("p", { class: "op-muted is-ancho", style: "margin:0", text: "{nombre} se completa con el de cada persona" + (conPlan ? "; también {sucursal}, {plan} y {vence}." : ".") }), imagen(k), campo("Botón: texto (opcional)", { obj: k, k: "boton" }, 40, "text", false), campo("Botón: a qué página lleva", { obj: k, k: "boton_url", ph: "calisteniabolivia.com" }, 500, "text", false)]),
            el("h2", { text: "Prueba y envío" }), el("div", { class: "cd-form" }, [el("label", { class: "is-ancho" }, ["Mandarme una prueba a este correo", el("input", { id: "cm-prueba", type: "email", autocomplete: "email", maxlength: "120" })])]), boton("Enviar prueba", probar),
            el("div", { class: "cm-botones", id: "cm-acciones" }), el("p", { class: "op-muted", id: "cm-falta" })]),
            el("aside", { class: "cm-vista", "aria-label": "Vista previa" }, [el("h2", { text: "Vista previa" }), el("div", { id: "cm-prev" })])]));
        acciones(); vista();
    }

    /* ---------- plantillas y ajustes ---------- */
    function plantillas() {
        var v = $("cd-vista"); if (!E.d.plantillas.length) { v.appendChild(el("p", { text: "No hay plantillas. Al armar una campaña, tocá «Guardar como plantilla» para reutilizar el texto." })); return; }
        v.appendChild(el("table", { class: "cm-tabla" }, [el("tbody", {}, E.d.plantillas.map(function (p) { return el("tr", {}, [el("td", {}, [el("b", { text: p.nombre }), el("small", { text: p.contenido.asunto })]), el("td", {}, [el("div", { class: "cm-botones", style: "margin:0" }, [boton("Usar", function () { abrir({ nombre: p.nombre, contenido: p.contenido }); }), boton("Quitar", function () { if (confirm("¿Quitar la plantilla «" + p.nombre + "»?")) return pedir("quitar_plantilla", { id: p.id }).then(function () { return cargar("Plantilla quitada."); }); })])])]); }))]));
    }
    function ajustes() {
        var c = Object.assign({}, E.d.cfg), v = $("cd-vista"), sg = el("input", { type: "checkbox", onchange: function () { c.seguimiento = sg.checked; } }); sg.checked = !!c.seguimiento;
        var av = el("input", { type: "checkbox", onchange: function () { c.avisos = av.checked; } }); av.checked = !!c.avisos;
        var i = function (t, k, at) { var x = el("input", Object.assign({ value: String(c[k] == null ? "" : c[k]), oninput: function () { c[k] = x.value; } }, at)); return el("label", { class: "is-ancho" }, [t, x]); };
        v.appendChild(el("div", { class: "cd-form", style: "max-width:560px" }, [i("Nombre de quien envía", "nombre", { maxlength: "60" }), i("Dirección de envío, antes de @" + E.d.dominio, "usuario", { maxlength: "30" }), i("Las respuestas van a (opcional)", "responder", { type: "email", maxlength: "120" }), i("Máximo de correos por día, entre los dos países", "tope_dia", { type: "number", min: "1", max: "50000" }),
            el("p", { class: "op-muted is-ancho", style: "margin:0", text: "Conviene empezar bajo e ir subiendo: un dominio nuevo que manda miles de golpe termina en spam." }), el("label", { class: "is-ancho cm-tilde" }, [sg, "Medir abiertos y clics (solo con el seguimiento conectado en Bird)"]),
            el("label", { class: "is-ancho cm-tilde" }, [av, "Avisar por correo a quien se le vence el plan y no recibió el WhatsApp. Sale solo una vez por día, desde las 12, y nadie lo recibe por los dos lados."]), boton("Guardar ajustes", function () { return pedir("ajustes", c).then(function () { return cargar("Ajustes guardados."); }); })]));
    }
    function pintar() {
        var t = $("cm-tabs"), v = $("cd-vista"); clearTimeout(T); v.textContent = ""; t.textContent = ""; t.hidden = E.v === "editor";
        [["campanas", "Campañas"], ["plantillas", "Plantillas"]].concat(E.d.aprueba ? [["ajustes", "Ajustes"]] : []).forEach(function (x) { t.appendChild(el("button", { type: "button", class: E.v === x[0] ? "is-on" : "", text: x[1], onclick: function () { E.v = x[0]; D.msg(""); pintar(); } })); });
        ({ campanas: lista, plantillas: plantillas, ajustes: ajustes, editor: editor })[E.v]();
    }
    cargar();
})();
