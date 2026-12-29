/* =====================================================================================================
   Tareas de Administración (Bolivia y Paraguay, el mismo módulo; cada país con sus datos).
   - Cuatro prioridades: Urgente y tres más bajas (Alta, Media, Baja).
   - Cada tarea: título, detalle, sucursal, responsable, fecha límite, pasos con su check y «Hecha / no hecha».
   - Administración las carga y las marca; Dirección las ve, comenta, cambia la prioridad y decide.
   Firestore: adm_tarea (Paraguay: py_adm_tarea).
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", HY = window.CM_PAIS === "hybrid";
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) {
            var v = attrs[k];
            if (k === "text") e.textContent = v; else if (k === "class") e.className = v;
            else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v);
            else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v);
        });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" || typeof h === "number" ? document.createTextNode(String(h)) : h); });
        return e;
    }
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
    var hoy = function () { return iso(new Date()); };
    function dif(a, b) { return Math.round((new Date(String(a).slice(0, 10) + "T00:00:00") - new Date(String(b).slice(0, 10) + "T00:00:00")) / 86400000); }
    function corta(s) { var p = String(s || "").slice(0, 10).split("-"); return p.length === 3 ? p[2] + "/" + p[1] : "—"; }
    function cuando(s) { var d = new Date(s); return isNaN(d) ? "" : corta(s) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); }
    function db() { return firebase.firestore(); }
    function col() { return db().collection((PY ? "py_" : HY ? "hy_" : "") + "adm_tarea"); }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario del ERP no tiene permiso para esto en /centro_mando (Administración o Dirección). Si te lo dieron hace poco, salí y volvé a entrar." : (e && e.message) || String(e); }
    /* Pagos (cuentas por pagar): monto, deducciones (en plata o %) y lo que queda a pagar. */
    var MON = PY ? "Gs" : "Bs";
    function plata(n) { return MON + " " + Math.round(Number(n) || 0).toLocaleString(PY ? "es-PY" : "es-BO"); }
    function cuentas(t) {
        var monto = Number(t.monto) || 0;
        var ded = (t.deducciones || []).map(function (d) { return { concepto: d.concepto, pct: d.pct || null, valor: d.pct ? Math.round(monto * d.pct) / 100 : Number(d.monto) || 0 }; });
        var resta = ded.reduce(function (a, d) { return a + d.valor; }, 0);
        var neto = Math.round((monto - resta) * 100) / 100;
        /* Abonos: cada pago parcial descuenta del total; «saldo» es lo que todavía falta pagar. */
        var abonos = (t.abonos || []).filter(function (a) { return Number(a.monto) > 0; }), abonado = Math.round(abonos.reduce(function (x, a) { return x + Number(a.monto); }, 0) * 100) / 100;
        return { monto: monto, ded: ded, resta: resta, neto: neto, abonos: abonos, abonado: abonado, saldo: t.estado === "hecha" ? 0 : Math.max(0, Math.round((neto - abonado) * 100) / 100) };
    }
    /* Una deducción por línea: «Retención IT 3%» o «Adelanto 500». El número del final es el monto (o el % del total). */
    function leerDeducciones(txt) {
        return String(txt || "").split("\n").map(function (l) { return l.trim(); }).filter(Boolean).slice(0, 15).map(function (l) {
            var m = /^(.*?)[\s:=-]*([0-9][0-9.,]*)\s*(%?)\s*$/.exec(l);
            if (!m) return null;
            var num = Number(m[2].replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
            if (!(num > 0)) return null;
            var concepto = (m[1] || "Deducción").trim().slice(0, 120) || "Deducción";
            return m[3] ? { concepto: concepto, pct: Math.min(100, num) } : { concepto: concepto, monto: num };
        }).filter(Boolean);
    }
    function textoDeducciones(l) { return (l || []).map(function (d) { return d.concepto + " " + (d.pct ? d.pct + "%" : d.monto); }).join("\n"); }
    function chip(t, tono) { return el("span", { class: "op-chip" + (tono ? " is-" + tono : ""), text: t }); }

    var PRIO = [
        { id: "urgente", nombre: "Urgente", sub: "Hoy o lo antes posible" },
        { id: "alta", nombre: "Alta", sub: "Esta semana" },
        { id: "media", nombre: "Media", sub: "Este mes" },
        { id: "baja", nombre: "Baja", sub: "Cuando se pueda" }
    ];
    var NOMBRE_PRIO = {}; PRIO.forEach(function (p) { NOMBRE_PRIO[p.id] = p.nombre; });
    var T = { lista: [], filtro: "pendientes", suc: "", tipo: "", abierta: {}, editar: null, uid: "", nombre: "", esDir: false, sucursales: [] };

    function cargar() {
        return col().get().then(function (q) {
            T.lista = q.docs.map(function (d) { return Object.assign({ key: d.id }, d.data()); }).filter(function (x) { return Number(x.activa == null ? 1 : x.activa) > 0; });
            if ($("op-estado").textContent === "Cargando…") msg("");
            pintar();
        }).catch(function (e) { msg("No se pudo cargar: " + errTxt(e), "bad"); });
    }
    function vencida(t) { return t.estado !== "hecha" && t.fecha_limite && t.fecha_limite < hoy(); }
    function filtradas() {
        var lim = iso(new Date(Date.now() - 30 * 86400000));
        return T.lista.filter(function (t) {
            if (T.suc && t.sucursal !== T.suc) return false;
            if (T.tipo === "pagos" && !t.pago) return false;
            if (T.tipo === "solicitudes" && !t.espera_direccion) return false;
            if (T.tipo === "otras" && (t.pago || t.espera_direccion)) return false;
            if (T.filtro === "pendientes") return t.estado !== "hecha";
            if (T.filtro === "hechas") return t.estado === "hecha" && String(t.fecha_hecha || "").slice(0, 10) >= lim;
            return true;
        });
    }

    /* ---------- pintar ---------- */
    function pintar() {
        var pend = T.lista.filter(function (t) { return t.estado !== "hecha"; });
        var mes = hoy().slice(0, 7);
        var k = $("tk-kpis"); k.textContent = "";
        var urg = pend.filter(function (t) { return t.prioridad === "urgente"; }).length, venc = pend.filter(vencida).length;
        var hechasMes = T.lista.filter(function (t) { return t.estado === "hecha" && String(t.fecha_hecha || "").slice(0, 7) === mes; }).length;
        var sinDecidir = pend.filter(function (t) { return t.espera_direccion; }).length;
        [["Urgentes", String(urg), "pendientes", urg ? "bad" : "ok"], ["Pendientes", String(pend.length), "en total"], ["Vencidas", String(venc), "pasó la fecha límite", venc ? "bad" : "ok"],
            ["Esperan a Dirección", String(sinDecidir), "para decidir", sinDecidir ? "warn" : ""], ["Hechas este mes", String(hechasMes), "", "ok"]].concat((function () {
                var pagos = pend.filter(function (t) { return t.pago; }); if (!pagos.length) return [];
                return [["Por pagar", plata(pagos.reduce(function (a, t) { return a + cuentas(t).saldo; }, 0)), pagos.length + (pagos.length === 1 ? " pago pendiente" : " pagos pendientes") + " (con descuentos y abonos)", "warn"]];
            })()).forEach(function (x) {
            k.appendChild(el("div", { class: "op-kpi" + (x[3] ? " is-" + x[3] : "") }, [el("span", { text: x[0] }), el("b", { text: x[1] }), el("small", { text: x[2] })]));
        });
        var f = $("tk-filtros"); f.textContent = "";
        var tabs = el("div", { class: "op-tabs", role: "tablist", style: "flex:1" }, [["pendientes", "Por hacer (" + pend.length + ")"], ["hechas", "Hechas (últimos 30 días)"], ["todas", "Todas"]].map(function (x) {
            return el("button", { type: "button", role: "tab", class: T.filtro === x[0] ? "is-on" : "", "aria-selected": T.filtro === x[0] ? "true" : "false", text: x[1], onclick: function () { T.filtro = x[0]; pintar(); } });
        }));
        var sucs = {}; T.lista.forEach(function (t) { if (t.sucursal) sucs[t.sucursal] = 1; });
        var sel = el("select", { "aria-label": "Sucursal", onchange: function (e) { T.suc = e.target.value; pintar(); } }, [el("option", { value: "", text: "Todas las sucursales" })].concat(Object.keys(sucs).sort().map(function (s) { return el("option", { value: s, text: s, selected: s === T.suc }); })));
        /* Tipo: pagos (cuentas por pagar) y solicitudes (lo que espera una decisión de Dirección). Los números siguen el tab elegido. */
        var base = T.lista.filter(function (t) { return T.filtro === "pendientes" ? t.estado !== "hecha" : T.filtro === "hechas" ? t.estado === "hecha" : true; });
        var nPagos = base.filter(function (t) { return t.pago; }).length, nSol = base.filter(function (t) { return t.espera_direccion; }).length, nOtras = base.filter(function (t) { return !t.pago && !t.espera_direccion; }).length;
        var tipoSel = el("select", { "aria-label": "Tipo de tarea", onchange: function (e) { T.tipo = e.target.value; pintar(); } }, [["", "Todos los tipos (" + base.length + ")"], ["pagos", "Pagos (" + nPagos + ")"], ["solicitudes", "Solicitudes a Dirección (" + nSol + ")"], ["otras", "Otras tareas (" + nOtras + ")"]].map(function (x) { return el("option", { value: x[0], text: x[1], selected: x[0] === T.tipo }); }));
        f.appendChild(tabs); f.appendChild(tipoSel); f.appendChild(sel);
        var tb = $("tk-tablero"); tb.textContent = "";
        var l = filtradas();
        if (T.tipo === "pagos" && l.length) {
            var neto = l.reduce(function (a, t) { var c = cuentas(t); return a + (T.filtro === "pendientes" ? c.saldo : c.neto); }, 0);
            tb.appendChild(el("p", { class: "op-msg", text: l.length + (l.length === 1 ? " pago" : " pagos") + " · total " + plata(neto) + (T.filtro === "hechas" ? " (pagado)" : T.filtro === "pendientes" ? " (por pagar)" : "") }));
        }
        if (T.tipo === "solicitudes" && l.length) tb.appendChild(el("p", { class: "op-msg", text: l.length + (l.length === 1 ? " solicitud espera" : " solicitudes esperan") + " una decisión de Dirección." }));
        PRIO.forEach(function (p) {
            var de = l.filter(function (t) { return (t.prioridad || "media") === p.id; }).sort(function (a, b) {
                return (a.estado === "hecha" ? 1 : 0) - (b.estado === "hecha" ? 1 : 0) || String(a.fecha_limite || "9999").localeCompare(String(b.fecha_limite || "9999")) || String(a.fecha_on).localeCompare(String(b.fecha_on));
            });
            tb.appendChild(el("section", { class: "tk-col is-" + p.id, "aria-label": p.nombre }, [
                el("header", { class: "tk-col-top" }, [el("b", { text: p.nombre }), el("span", { text: p.sub + " · " + de.length })]),
                de.length ? el("div", { class: "tk-lista" }, de.map(tarjeta)) : el("p", { class: "op-vacio", text: T.filtro === "pendientes" ? "Nada pendiente." : "—" })
            ]));
        });
    }
    function tarjeta(t) {
        var abierta = !!T.abierta[t.key], hecha = t.estado === "hecha", pasos = t.pasos || [], pasosOk = pasos.filter(function (p) { return p.hecho; }).length;
        var check = el("input", { type: "checkbox", "aria-label": "Marcar como hecha" }); check.checked = hecha;
        check.addEventListener("change", function () { marcar(t, check.checked); });
        var dl = t.fecha_limite ? dif(t.fecha_limite, hoy()) : null;
        var meta = [t.sucursal, t.responsable ? "Responsable: " + t.responsable : null].filter(Boolean).join(" · ");
        var card = el("article", { class: "tk-card" + (hecha ? " is-hecha" : "") + (vencida(t) ? " is-vencida" : "") }, [
            el("div", { class: "tk-card-top" }, [el("label", { class: "tk-check" }, [check]),
                el("button", { type: "button", class: "tk-titulo", "aria-expanded": abierta ? "true" : "false", onclick: function () { T.abierta[t.key] = !abierta; pintar(); } }, [t.titulo])]),
            el("div", { class: "tk-meta" }, [
                meta ? el("span", { text: meta }) : null,
                t.pago ? (function () { var c = cuentas(t); if (c.abonos.length && !hecha) return chip("Saldo " + plata(c.saldo) + " · abonado " + plata(c.abonado) + " de " + plata(c.neto), "warn"); return chip(c.resta ? plata(c.monto) + " − " + plata(c.resta).replace(MON + " ", "") + " = " + plata(c.neto) : "A pagar " + plata(c.neto), hecha ? "ok" : "warn"); })() : null,
                t.fecha_limite && !hecha ? chip(dl < 0 ? "Venció hace " + (-dl) + (dl === -1 ? " día" : " días") : dl === 0 ? "Vence hoy" : "Vence el " + corta(t.fecha_limite), dl < 0 ? "bad" : dl <= 2 ? "warn" : "") : null,
                hecha ? chip((t.pago ? "Pagada el " : "Hecha el ") + corta(t.fecha_hecha) + (t.hecha_nombre ? " · " + t.hecha_nombre : ""), "ok") : null,
                pasos.length ? chip(pasosOk + "/" + pasos.length + " pasos", pasosOk === pasos.length ? "ok" : "") : null,
                t.espera_direccion && !hecha ? chip("Espera decisión de Dirección", "warn") : null,
                (t.notas || []).length ? chip((t.notas || []).length + ((t.notas || []).length === 1 ? " comentario" : " comentarios")) : null
            ])
        ]);
        if (abierta) card.appendChild(detalle(t));
        return card;
    }
    function detalle(t) {
        var box = el("div", { class: "tk-det" });
        if (t.pago) {
            var c = cuentas(t);
            box.appendChild(el("table", { class: "op-tabla tk-pago", style: "max-width:420px" }, [el("tbody", {}, [
                el("tr", {}, [el("td", { text: "Monto" + (t.proveedor ? " · " + t.proveedor : "") }), el("td", { style: "text-align:right", text: plata(c.monto) })])].concat(c.ded.map(function (d) {
                    return el("tr", {}, [el("td", { text: "− " + d.concepto + (d.pct ? " (" + d.pct + " %)" : "") }), el("td", { style: "text-align:right;color:var(--kt-E5736B)", text: "− " + plata(d.valor) })]);
                }), [el("tr", {}, [el("td", {}, [el("b", { text: "Total a pagar" })]), el("td", { style: "text-align:right" }, [el("b", { text: plata(c.neto) })])])],
                c.abonos.map(function (a, i) {
                    return el("tr", {}, [el("td", {}, ["− Abono " + corta(a.fecha) + (a.quien ? " · " + a.quien : "") + (a.nota ? " · " + a.nota : "") + " ", t.estado !== "hecha" ? el("button", { type: "button", class: "op-link", text: "Quitar", "aria-label": "Quitar este abono", onclick: function () { if (confirm("¿Quitar este abono de " + plata(a.monto) + "?")) guardarCampos(t, { abonos: (t.abonos || []).filter(function (x) { return x !== a && !(x.fecha === a.fecha && x.monto === a.monto); }) }, "Abono quitado."); } }) : null]), el("td", { style: "text-align:right;color:var(--kt-E5736B)", text: "− " + plata(a.monto) })]);
                }),
                c.abonos.length ? [el("tr", {}, [el("td", {}, [el("b", { text: "Saldo a pagar" })]), el("td", { style: "text-align:right" }, [el("b", { text: plata(c.saldo) })])])] : []))]));
            /* Registrar un abono: se descuenta del total; si el saldo llega a cero, la tarea queda como pagada. */
            if (t.estado !== "hecha") {
                var am = el("input", { type: "number", min: "0", step: "0.01", inputmode: "decimal", placeholder: "Monto del abono", "aria-label": "Monto del abono", style: "max-width:150px" }), an = el("input", { type: "text", maxlength: "80", placeholder: "Nota (ej.: transferencia 14/12)", "aria-label": "Nota del abono" });
                box.appendChild(el("div", { class: "op-acc", style: "margin-top:8px" }, [am, an, el("button", { "data-op": "tareas", type: "button", class: "op-btn is-fuerte", text: "Registrar abono", onclick: function () {
                    var m = Math.round((Number(am.value) || 0) * 100) / 100;
                    if (!(m > 0)) { msg("Poné el monto del abono.", "warn"); return; }
                    if (m > c.saldo + 0.001) { msg("El abono (" + plata(m) + ") es más que el saldo (" + plata(c.saldo) + ").", "warn"); return; }
                    var ab = { monto: m, fecha: new Date().toISOString(), quien: T.nombre, uid: T.uid, nota: an.value.trim().slice(0, 80) };
                    var cambios = { abonos: firebase.firestore.FieldValue.arrayUnion(ab) };
                    var liquida = m >= c.saldo - 0.001;
                    if (liquida) Object.assign(cambios, { estado: "hecha", fecha_hecha: ab.fecha, hecha_por: T.uid, hecha_nombre: T.nombre });
                    guardarCampos(t, cambios, liquida ? "Abono registrado: el pago quedó completo y la tarea como pagada." : "Abono registrado. Saldo: " + plata(c.saldo - m) + ".");
                } })]));
            }
        }
        if (t.detalle) box.appendChild(el("p", { class: "tk-texto", text: t.detalle }));
        /* Pasos (checklist) */
        var pasos = t.pasos || [];
        if (pasos.length) box.appendChild(el("div", { class: "tk-pasos" }, pasos.map(function (p, i) {
            var c = el("input", { type: "checkbox" }); c.checked = !!p.hecho;
            c.addEventListener("change", function () { var np = pasos.map(function (x, j) { return j === i ? Object.assign({}, x, { hecho: c.checked }) : x; }); guardarCampos(t, { pasos: np }); });
            return el("label", { class: "tk-paso" + (p.hecho ? " is-hecho" : "") }, [c, " ", p.texto]);
        })));
        /* Prioridad rápida y espera de Dirección */
        var prio = el("select", { "aria-label": "Prioridad" }, PRIO.map(function (p) { return el("option", { value: p.id, text: p.nombre, selected: p.id === (t.prioridad || "media") }); }));
        prio.addEventListener("change", function () { guardarCampos(t, { prioridad: prio.value }); });
        var espera = el("input", { type: "checkbox" }); espera.checked = !!t.espera_direccion;
        espera.addEventListener("change", function () { guardarCampos(t, { espera_direccion: espera.checked }); });
        box.appendChild(el("div", { class: "op-acc" }, [el("label", { class: "op-campo" }, ["Prioridad", prio]),
            el("label", { class: "op-acc", style: "font-size:13px;color:var(--kt-D6D8DC);align-self:flex-end" }, [espera, "Espera decisión de Dirección"])]));
        /* Comentarios y decisiones */
        var notas = t.notas || [];
        box.appendChild(el("div", { class: "tk-notas" }, [el("b", { text: "Comentarios y decisiones" })].concat(notas.length ? notas.map(function (n) {
            var caja = el("div", { class: "tk-nota" + (n.direccion ? " is-dir" : "") }, [el("span", { text: (n.quien || "") + (n.direccion ? " · Dirección" : "") + " · " + cuando(n.fecha) + (n.editado ? " · editado " + cuando(n.editado) : "") }), el("p", { text: n.texto })]);
            /* Editar: quien lo escribió, o Dirección. */
            if (n.uid === T.uid || T.esDir) caja.appendChild(el("button", { type: "button", class: "op-link tk-ed", text: "Editar", "aria-label": "Editar comentario", onclick: function () { editarNota(t, n, caja); } }));
            return caja;
        }) : [el("p", { class: "op-vacio", text: "Todavía sin comentarios." })])));
        var nueva = el("textarea", { rows: "2", maxlength: "1000", placeholder: T.esDir ? "Tu comentario o decisión (ej.: aprobado, comprar la de Bs 1.200)" : "Avance o comentario" });
        box.appendChild(nueva);
        box.appendChild(el("div", { class: "op-acc" }, [
            el("button", { "data-op": "tareas", type: "button", class: "op-btn", text: "Agregar comentario", onclick: function () {
                var txt = nueva.value.trim(); if (!txt) return;
                var n = { quien: T.nombre, uid: T.uid, texto: txt.slice(0, 1000), fecha: new Date().toISOString(), direccion: T.esDir };
                var cambios = { notas: firebase.firestore.FieldValue.arrayUnion(n) }; if (T.esDir && t.espera_direccion) cambios.espera_direccion = false;
                guardarCampos(t, cambios, "Comentario agregado.");
            } }),
            el("button", { "data-op": "tareas", type: "button", class: "op-link", text: "Editar tarea", onclick: function () { formulario(t); } }),
            el("button", { "data-op": "tareas", type: "button", class: "op-link", text: "Archivar", onclick: function () { if (confirm("¿Archivar «" + t.titulo + "»? Deja de verse en la lista.")) guardarCampos(t, { activa: 0 }, "Tarea archivada."); } }),
            el("span", { class: "op-muted", text: "Creada por " + (t.creado_nombre || "—") + " el " + corta(t.fecha_on) })
        ]));
        return box;
    }

    /* ---------- escritura ---------- */
    function sello() { return { fecha_edicion: new Date().toISOString(), editado_por: T.uid }; }
    /* Cambia el texto de un comentario. Se relee la tarea para no pisar comentarios que otro haya agregado recién. */
    function editarNota(t, n, caja) {
        var area = el("textarea", { rows: "3", maxlength: "1000", "aria-label": "Comentario" }); area.value = n.texto || "";
        caja.textContent = "";
        caja.appendChild(area);
        caja.appendChild(el("div", { class: "op-acc" }, [
            el("button", { type: "button", class: "op-btn", text: "Guardar", onclick: function (ev) {
                var txt = area.value.trim(); if (!txt) { msg("El comentario no puede quedar vacío.", "warn"); return; }
                ev.target.disabled = true;
                var ref = col().doc(t.key);
                firebase.firestore().runTransaction(function (tx) {
                    return tx.get(ref).then(function (d) {
                        var hay = false, l = ((d.exists && d.data().notas) || []).map(function (x) {
                            if (!hay && x.fecha === n.fecha && (x.uid || "") === (n.uid || "") && x.texto === n.texto) { hay = true; return Object.assign({}, x, { texto: txt.slice(0, 1000), editado: new Date().toISOString(), editado_por: T.nombre }); }
                            return x;
                        });
                        if (!hay) throw new Error("El comentario cambió mientras lo editabas. Volvé a abrir la tarea.");
                        tx.update(ref, Object.assign({ notas: l }, sello()));
                    });
                }).then(function () { msg("Comentario editado.", "ok"); return cargar(); }, function (e) { msg("No se pudo guardar: " + errTxt(e), "bad"); pintar(); });
            } }),
            el("button", { type: "button", class: "op-link", text: "Cancelar", onclick: function () { pintar(); } })
        ]));
        area.focus();
    }
    function guardarCampos(t, cambios, aviso) {
        return col().doc(t.key).update(Object.assign({}, cambios, sello())).then(function () { if (aviso) msg(aviso, "ok"); return cargar(); }, function (e) { msg("No se pudo guardar: " + errTxt(e), "bad"); pintar(); });
    }
    function marcar(t, hecha) {
        var c = hecha ? { estado: "hecha", fecha_hecha: new Date().toISOString(), hecha_por: T.uid, hecha_nombre: T.nombre } : { estado: "pendiente", fecha_hecha: null, hecha_por: null, hecha_nombre: null };
        guardarCampos(t, c, hecha ? "«" + t.titulo + "» marcada como hecha." : "«" + t.titulo + "» volvió a pendiente.");
    }
    function formulario(t) {
        t = t || {};
        var f = $("tk-form"); f.textContent = ""; f.hidden = false;
        var c = {
            titulo: el("input", { value: t.titulo || "", maxlength: "160", placeholder: "Qué hay que hacer (ej.: cambiar el aire acondicionado de Berea)" }),
            prioridad: el("select", {}, PRIO.map(function (p) { return el("option", { value: p.id, text: p.nombre + " · " + p.sub, selected: p.id === (t.prioridad || "alta") }); })),
            sucursal: el("input", { value: t.sucursal || "", maxlength: "120", list: "tk-sucs", placeholder: "Todas o una sucursal" }),
            responsable: el("input", { value: t.responsable || "", maxlength: "120", placeholder: "Quién se encarga" }),
            fecha_limite: el("input", { type: "date", value: t.fecha_limite || "" }),
            detalle: el("textarea", { rows: "3", maxlength: "2000", placeholder: "Detalle (opcional)" }),
            pasos: el("textarea", { rows: "3", maxlength: "2000", placeholder: "Pasos, uno por línea (opcional). Ej.:\nPedir 3 cotizaciones\nAprobar con Dirección\nInstalar" })
        };
        c.detalle.value = t.detalle || ""; c.pasos.value = (t.pasos || []).map(function (p) { return p.texto; }).join("\n");
        var espera = el("input", { type: "checkbox" }); espera.checked = !!t.espera_direccion;
        /* Pago: monto, a quién y deducciones que se restan. */
        var esPago = el("input", { type: "checkbox" }); esPago.checked = !!t.pago;
        var monto = el("input", { type: "number", min: "0", step: "0.01", inputmode: "decimal", value: t.monto != null ? String(t.monto) : "", placeholder: "Ej.: 5000" });
        var prov = el("input", { value: t.proveedor || "", maxlength: "120", placeholder: "Proveedor o persona" });
        var deds = el("textarea", { rows: "3", maxlength: "1500", placeholder: "Una por línea, con el monto o el %. Ej.:\nRetención IT 3%\nAdelanto 500" }); deds.value = textoDeducciones(t.deducciones);
        var total = el("p", { class: "op-msg", style: "margin:0" });
        var calc = function () { var c = cuentas({ monto: Number(monto.value) || 0, deducciones: leerDeducciones(deds.value) }); total.textContent = c.monto ? "Total a pagar: " + plata(c.monto) + (c.resta ? " − " + plata(c.resta) + " = " + plata(c.neto) : "") : ""; total.className = "op-msg" + (c.neto < 0 ? " is-bad" : c.monto ? " is-ok" : ""); };
        monto.addEventListener("input", calc); deds.addEventListener("input", calc);
        var cajaPago = el("div", { class: "op-grid", hidden: !esPago.checked }, [el("label", { class: "op-campo" }, ["Monto (" + MON + ")", monto]), el("label", { class: "op-campo" }, ["A quién", prov]),
            el("label", { class: "op-campo is-ancho" }, ["Deducciones (se restan)", deds]), el("div", { class: "is-ancho" }, [total])]);
        esPago.addEventListener("change", function () { cajaPago.hidden = !esPago.checked; calc(); });
        calc();
        var dl = el("datalist", { id: "tk-sucs" }, T.sucursales.map(function (s) { return el("option", { value: s }); }));
        var lbl = function (txt, x, cls) { return el("label", { class: "op-campo" + (cls ? " " + cls : "") }, [txt, x]); };
        f.appendChild(el("h2", { text: t.key ? "Editar tarea" : "Nueva tarea" }));
        f.appendChild(dl);
        f.appendChild(el("div", { class: "op-grid" }, [lbl("Tarea", c.titulo, "is-todo"), lbl("Prioridad", c.prioridad), lbl("Sucursal", c.sucursal), lbl("Responsable", c.responsable), lbl("Fecha límite", c.fecha_limite),
            lbl("Detalle", c.detalle, "is-ancho"), lbl("Pasos (checklist)", c.pasos, "is-ancho")]));
        f.appendChild(el("label", { class: "op-acc", style: "font-size:13px;color:var(--kt-D6D8DC)" }, [esPago, "Es un pago (cuenta por pagar): mostrar el monto"]));
        f.appendChild(cajaPago);
        f.appendChild(el("label", { class: "op-acc", style: "font-size:13px;color:var(--kt-D6D8DC)" }, [espera, "Necesita una decisión de Dirección"]));
        f.appendChild(el("div", { class: "op-acc" }, [
            el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar", onclick: function (ev) {
                var titulo = c.titulo.value.trim(); if (!titulo) { msg("Escribí qué hay que hacer.", "bad"); return; }
                if (esPago.checked && !(Number(monto.value) > 0)) { msg("Poné el monto del pago.", "bad"); return; }
                if (esPago.checked && cuentas({ monto: Number(monto.value), deducciones: leerDeducciones(deds.value) }).neto < 0) { msg("Las deducciones son más que el monto.", "bad"); return; }
                var previos = {}; (t.pasos || []).forEach(function (p) { previos[p.texto] = p.hecho; });
                var d = { titulo: titulo.slice(0, 160), prioridad: c.prioridad.value, sucursal: c.sucursal.value.trim() || null, responsable: c.responsable.value.trim() || null,
                    fecha_limite: c.fecha_limite.value || null, detalle: c.detalle.value.trim() || null, espera_direccion: espera.checked,
                    pago: esPago.checked, monto: esPago.checked ? (Number(monto.value) || 0) : null, proveedor: esPago.checked ? (prov.value.trim().slice(0, 120) || null) : null,
                    deducciones: esPago.checked ? leerDeducciones(deds.value) : [],
                    pasos: c.pasos.value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 30).map(function (x) { return { texto: x.slice(0, 200), hecho: !!previos[x] }; }) };
                ev.currentTarget.disabled = true;
                var p = t.key ? col().doc(t.key).update(Object.assign(d, sello()))
                    : col().add(Object.assign(d, { estado: "pendiente", activa: 1, notas: [], creado_por: T.uid, creado_nombre: T.nombre, fecha_on: new Date().toISOString() }));
                p.then(function () { f.hidden = true; msg(t.key ? "Tarea actualizada." : "Tarea creada: " + d.titulo + " (" + NOMBRE_PRIO[d.prioridad] + ").", "ok"); T.filtro = "pendientes"; return cargar(); },
                    function (e) { ev.currentTarget.disabled = false; msg("No se pudo guardar: " + errTxt(e), "bad"); });
            } }),
            el("button", { type: "button", class: "op-btn", text: "Cancelar", onclick: function () { f.hidden = true; } })
        ]));
        f.scrollIntoView({ behavior: "smooth", block: "start" }); c.titulo.focus();
    }

    /* ---------- arranque ---------- */
    $("op-eyebrow").textContent = (HY ? "Hybrid" : "Calistenia Company · " + (PY ? "Paraguay" : "Bolivia")) + " · Administración y Dirección";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    $("tk-nueva").addEventListener("click", function () { formulario(); });
    (window.CMFB ? CMFB.listo : Promise.resolve()).then(function () {
        if (!window.CMFB || !CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP para usar las tareas.", "bad"); return; }
        T.uid = CMFB.usuarioKey(); T.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        T.esDir = CMFB.tieneRolPais("direccion");
        if (!HY) CMFB.util.sucursales().then(function (l) { T.sucursales = l; }, function () {});
        cargar();
        setInterval(function () { var ae = document.activeElement; if (!document.hidden && $("tk-form").hidden && !(ae && /TEXTAREA|INPUT|SELECT/.test(ae.tagName))) cargar(); }, 60000);   // se actualiza solo cada minuto
    });
})();
