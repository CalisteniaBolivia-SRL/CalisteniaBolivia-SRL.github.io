/* Alertas de posibles robos · solo Dirección. Bolivia; en Paraguay se muestra el aviso (una sola sucursal).
   Las alertas las arma el servidor (functions/robos.js) y quedan en rob_alerta; acá se leen por mes, se filtran y se marca
   cada una como revisada, robo confirmado o descartada, con una nota. */
(function () {
    "use strict";
    var L = window.RobosLogica, PAIS = window.CM_PAIS === "paraguay" ? "paraguay" : "bolivia";
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("rb-eyebrow").textContent = "Calistenia Company · " + (PAIS === "paraguay" ? "Paraguay" : "Bolivia") + " · Dirección";
    var FUNCION = "https://southamerica-east1-" + ((window.CM_FIREBASE_CONFIG && window.CM_FIREBASE_CONFIG.projectId) || "centro-de-comando-a57cf") + ".cloudfunctions.net/auto";
    var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    var hoy = new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
    var M = { mes: hoy.slice(0, 7), alertas: [], dias: {}, baja: null, tipo: "sucursales", estado: "pendientes", gravedad: "", sucursal: "", cliente: "", atc: "", jefas: [], jefasListo: false, turnos: {}, revisando: false };
    function db() { return firebase.firestore(); }
    function nombreMes(m) { return MESES[+m.slice(5, 7) - 1] + " " + m.slice(0, 4); }
    function fechaLarga(d) { var x = new Date(d + "T12:00:00Z"); return ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"][x.getUTCDay()] + " " + (+d.slice(8, 10)) + " de " + MESES[+d.slice(5, 7) - 1]; }
    function meses() { var out = [], d = new Date(hoy.slice(0, 7) + "-15T12:00:00Z"); for (var i = 0; i < 12; i++) { out.push(d.toISOString().slice(0, 7)); d.setUTCMonth(d.getUTCMonth() - 1); } return out; }
    function ultimoDia(m) { var d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10); return d > hoy ? hoy : d; }

    function escuchar() {
        if (M.baja) M.baja(); msg("Cargando " + nombreMes(M.mes) + "…");
        M.baja = db().collection("rob_alerta").where("mes", "==", M.mes).onSnapshot(function (r) {
            M.alertas = r.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }).filter(function (a) { return (a.pais || "bolivia") === PAIS; });
            msg(""); pintar();
        }, function (e) { msg(e && e.code === "permission-denied" ? "Este módulo es solo para Dirección." : "No se pudieron leer las alertas" + (e && e.code ? " (" + e.code + ")" : "") + ".", "bad"); });
    }
    function marcar(a, estado, nota) {
        return db().collection("rob_alerta").doc(a.id).update({ estado: estado, nota: String(nota || "").slice(0, 500), revisado_por: (window.CM_USUARIO && window.CM_USUARIO.nombre) || "", revisado_fecha: new Date().toISOString() })
            .then(function () { msg("Guardado.", "ok"); }, function () { msg("No se pudo guardar.", "bad"); });
    }
    /* Pide al servidor que revise los días del mes que faltan (de a 3 días seguidos, para ver el avance). */
    function revisarMes() {
        if (M.revisando) return; M.revisando = true; pintar();
        var dias = L.dias(M.mes + "-01", ultimoDia(M.mes)), tramos = []; dias = dias.filter(function (d) { return !M.dias[d]; });   /* solo lo que falta */
        for (var i = 0; i < dias.length; i += 3) { var fin = i; while (fin + 1 < Math.min(i + 3, dias.length) && L.dias(dias[fin], dias[fin + 1]).length === 2) fin++; tramos.push([dias[i], dias[fin]]); i = fin - 2; }
        var total = 0, k = 0;
        var uno = function () {
            if (k >= tramos.length) { M.revisando = false; msg("Listo: " + nombreMes(M.mes) + " revisado. " + total + (total === 1 ? " alerta." : " alertas."), "ok"); leerEstado(); return; }
            var t = tramos[k++]; msg("Revisando del " + (+t[0].slice(8)) + " al " + (+t[1].slice(8)) + " de " + nombreMes(M.mes) + "… (cada tramo tarda unos dos minutos; podés dejarlo abierto)");
            firebase.auth().currentUser.getIdToken().then(function (tok) {
                return fetch(FUNCION, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok }, body: JSON.stringify({ accion: "robos_revisar", pais: PAIS, desde: t[0], hasta: t[1] }) });
            }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || ("El servidor respondió " + r.status)); total += d.alertas || 0; }); })
              .then(uno, function (e) { M.revisando = false; msg("No se pudo revisar: " + e.message, "bad"); pintar(); });
        };
        uno();
    }
    function leerEstado() { return db().collection("rob_estado").doc(PAIS).get().then(function (d) { M.dias = (d.exists && d.data().dias) || {}; pintar(); traerTurnos(); }, function () {}); }

    /* Quién es la jefatura de ATC: la asignada en Administración y quien tenga ese rol en el ERP. Si algo no se puede leer, se sigue con lo que haya. */
    function leerJefas() {
        var nada = function () { return null; }, pre = PAIS === "paraguay" ? "py_" : "", campo = PAIS === "paraguay" ? "roles_py" : "roles_bo";
        return Promise.all([db().collection(pre + "com_config").doc("atc_jefa").get().then(function (d) { return d.exists ? d.data() : null; }, nada),
            db().collection("cm_usuario").get().then(function (q) { return q.docs.map(function (d) { return { nombre: d.data().nombre, roles: d.data()[campo] || [] }; }); }, nada),
            db().collection("cm_roles").doc(PAIS).get().then(function (d) { return d.exists ? d.data().roles : null; }, nada)
        ]).then(function (r) { M.jefas = L.jefas(r[0], r[1], r[2]); M.jefasListo = true; pintar(); });
    }

    /* Días revisados antes de que se guardara quién estaba en turno: se completa solo, una vez por mes abierto. */
    function traerTurnos() {
        var mes = M.mes, faltan = L.dias(mes + "-01", ultimoDia(mes)).filter(function (d) { return M.dias[d] && !M.dias[d].turnos; }); if (!faltan.length || M.turnos[mes]) return;
        M.turnos[mes] = "va"; pintar();
        firebase.auth().currentUser.getIdToken().then(function (tok) {
            return fetch(FUNCION, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok }, body: JSON.stringify({ accion: "robos_turnos", pais: PAIS, desde: faltan[0], hasta: faltan[faltan.length - 1] }) });
        }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error === "Acción desconocida." ? "el servidor todavía se está actualizando" : d.error || "el servidor respondió " + r.status); }); })
          .then(function () { M.turnos[mes] = "ok"; faltan.forEach(function (d) { M.dias[d].turnos = true; }); pintar(); }, function (e) { M.turnos[mes] = "No se pudo traer quién tenía la caja abierta: " + e.message + "."; pintar(); });
    }
    function descargar(lista) {
        var a = el("a", { href: URL.createObjectURL(new Blob([L.planilla(lista, M.jefas)], { type: "text/csv;charset=utf-8" })), download: "evidencia-asistencias-" + M.mes + (M.atc ? "-" + M.atc.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-") : "") + ".csv" });
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    }

    function filtradas() {
        return M.alertas.filter(function (a) {
            var est = a.estado || "nueva";
            return a.tipo === M.tipo && (M.estado === "todas" || (M.estado === "pendientes" ? est === "nueva" : est === M.estado))
                && (!M.gravedad || a.gravedad === M.gravedad) && (!M.sucursal || (a.sucursales || []).indexOf(M.sucursal) >= 0) && (!M.cliente || a.key_usuario === M.cliente) && (!M.atc || L.tieneTurno(a, M.atc));
        }).sort(L.orden);
    }
    function tarjeta(a) {
        var est = a.estado || "nueva", nota = el("input", { type: "text", class: "rb-nota", maxlength: 500, value: a.nota || "", placeholder: "Nota (qué se averiguó, con quién se habló)" });
        var pasos = el("ul", { class: "rb-regs" }, (a.registros || []).map(function (r) {
            return el("li", { class: r.o === "manual" ? "is-manual" : "" }, [el("b", { text: r.h }), el("span", {}, [r.s + " · " + (r.o === "manual" ? "a mano" : "molinete")]),
                r.o === "manual" ? el("span", { class: "rb-quien" }, [el("small", { text: "Tenía la caja abierta" }), L.turnoTxt(r, M.jefas)]) : null]);
        }));
        var paquete = (a.registros || []).map(function (r) { return r.p; }).filter(function (p, i, l) { return p && l.indexOf(p) === i; }).join(" · ");
        var b = function (t, e, clase) { return el("button", { type: "button", class: "op-btn" + (clase ? " " + clase : ""), text: t, onclick: function () { marcar(a, e, nota.value); } }); };
        return el("article", { class: "rb-alerta is-" + a.gravedad + (est !== "nueva" ? " is-hecha" : "") }, [
            el("div", { class: "rb-linea" }, [
                el("b", { style: "font-size:16px", text: a.cliente || "Cliente sin nombre" }),
                el("span", { class: "op-chip " + (a.gravedad === "alta" ? "is-bad" : a.gravedad === "media" ? "is-warn" : ""), text: "Gravedad " + L.GRAVEDAD[a.gravedad].toLowerCase() }),
                est !== "nueva" ? el("span", { class: "op-chip " + (est === "confirmada" ? "is-bad" : "is-ok"), text: L.ESTADOS[est] + (a.revisado_por ? " · " + a.revisado_por : "") }) : null,
                el("span", { class: "op-muted", text: a.motivo || "" })
            ]),
            pasos,
            paquete ? el("span", { class: "op-muted", style: "font-size:13px", text: "Paquete: " + paquete }) : null,
            el("div", { class: "rb-linea" }, [nota, b("Revisada", "revisada"), b("Robo confirmado", "confirmada", "is-rojo"), b("Descartar", "descartada"),
                est !== "nueva" ? b("Volver a pendiente", "nueva") : null,
                M.cliente ? null : el("button", { type: "button", class: "op-btn", text: "Ver todo de este cliente", onclick: function () { M.cliente = a.key_usuario; M.estado = "todas"; pintar(); } })])
        ]);
    }
    function pintar() {
        var a0 = document.activeElement; if (a0 && a0.classList && a0.classList.contains("rb-nota") && a0.value !== (a0.defaultValue || "")) return;   /* no pisar una nota a medio escribir */
        var v = $("rb-vista"); v.textContent = "";
        if (PAIS === "paraguay") { v.appendChild(el("p", { class: "op-msg is-warn", text: "Paraguay tiene una sola sucursal, así que la alerta de «varias sucursales el mismo día» no aplica todavía. El módulo queda listo: cuando haya una segunda sucursal (o se sume el detalle de asistencias de Paraguay) empieza a mostrar alertas." })); return; }
        var delTipo = M.alertas.filter(function (a) { return a.tipo === M.tipo; }), lista = filtradas();
        var selMes = el("select", { class: "op-select", "aria-label": "Mes", onchange: function () { M.mes = selMes.value; M.cliente = ""; M.atc = ""; escuchar(); traerTurnos(); } }, meses().map(function (m) { return el("option", { value: m, text: nombreMes(m), selected: m === M.mes }); }));
        var diasMes = L.dias(M.mes + "-01", ultimoDia(M.mes)), revisados = diasMes.filter(function (d) { return M.dias[d]; }).length;
        v.appendChild(el("div", { class: "rb-filtros" }, [selMes,
            ["sucursales", "repetida"].map(function (t) { return el("button", { type: "button", class: "op-btn" + (M.tipo === t ? " is-fuerte" : ""), text: L.TIPOS[t] + " (" + M.alertas.filter(function (a) { return a.tipo === t; }).length + ")", onclick: function () { M.tipo = t; M.cliente = ""; pintar(); } }); }),
            el("span", { class: "op-muted", text: revisados + " de " + diasMes.length + " días revisados" }),
            revisados < diasMes.length ? el("button", { type: "button", class: "op-btn is-rojo", disabled: M.revisando, text: M.revisando ? "Revisando…" : revisados ? "Revisar los días que faltan" : "Revisar este mes", onclick: revisarMes }) : null
        ].reduce(function (x, y) { return x.concat(y); }, [])));
        var clientes = {}; delTipo.forEach(function (a) { clientes[a.key_usuario] = 1; });
        var re = L.reincidentes(delTipo), repiten = re.filter(function (x) { return x.dias >= 3; }).length;
        v.appendChild(el("div", { class: "rb-kpis" }, [
            el("div", { class: "rb-kpi is-rojo" }, [el("b", { text: String(delTipo.filter(function (a) { return (a.estado || "nueva") === "nueva"; }).length) }), el("span", { text: "alertas sin revisar" })]),
            el("div", { class: "rb-kpi" }, [el("b", { text: String(delTipo.filter(function (a) { return a.gravedad === "alta"; }).length) }), el("span", { text: "de gravedad alta" })]),
            el("div", { class: "rb-kpi" }, [el("b", { text: String(Object.keys(clientes).length) }), el("span", { text: "clientes distintos" })]),
            el("div", { class: "rb-kpi" }, [el("b", { text: String(repiten) }), el("span", { text: "clientes con 3 días o más" })])
        ]));
        if (delTipo.length) {
            var todos = L.porATC(delTipo, M.jefas), atc = todos.filter(function (x) { return !x.jefa; }), jef = todos.filter(function (x) { return x.jefa; }), est = M.turnos[M.mes];
            v.appendChild(el("section", { class: "vw-card" }, [el("b", { text: "ATC con la caja abierta cuando se cargó a mano" }),
                el("p", { class: "op-muted", style: "margin:0", text: "El sistema no guarda quién cargó cada asistencia. Acá está quién tenía la caja abierta en esa sucursal a esa hora: señala a quién preguntarle, no prueba que haya sido esa persona. Para confirmarlo, mirá la cámara de esa sucursal en el día y la hora de cada registro." }),
                est && est !== "ok" ? el("p", { class: "op-msg" + (est === "va" ? "" : " is-warn"), text: est === "va" ? "Trayendo quién tenía la caja abierta…" : est }) : null,
                atc.length ? el("div", { class: "op-scroll" }, [el("table", { class: "rb-tabla" }, [el("thead", {}, [el("tr", {}, ["ATC", "Registros a mano", "Única ATC", "Clientes", "Días", "Sucursales"].map(function (t, i) { return el("th", { class: i && i < 5 ? "n" : "", text: t }); }))]),
                    el("tbody", {}, atc.slice(0, M.todasATC ? 999 : 12).map(function (x) { return el("tr", { class: M.atc === x.nombre ? "is-on" : "" }, [el("td", {}, [el("button", { type: "button", class: "rb-link", text: x.nombre, onclick: function () { M.atc = M.atc === x.nombre ? "" : x.nombre; M.estado = "todas"; pintar(); } })])].concat([x.registros, x.sola, x.clientes, x.dias].map(function (n) { return el("td", { class: "n", text: String(n) }); }), [el("td", { text: x.sucursales.join(", ") })])); }))])]) : null,
                atc.length > 12 && !M.todasATC ? el("button", { type: "button", class: "op-btn", text: "Ver las " + atc.length, onclick: function () { M.todasATC = true; pintar(); } }) : null].concat(jef.map(function (x) {
                    return el("p", { class: "rb-jefa" }, [el("b", { text: "Jefatura, aparte: " }), el("button", { type: "button", class: "rb-link", text: x.nombre, onclick: function () { M.atc = M.atc === x.nombre ? "" : x.nombre; M.estado = "todas"; pintar(); } }),
                        " tenía alguna caja abierta en " + x.registros + (x.registros === 1 ? " registro" : " registros") + " (" + x.sucursales.join(", ") + "). " + (x.sola ? "En " + x.sola + " no había ninguna ATC con caja abierta: por esos conviene preguntarle." : "En todos había además una ATC con caja abierta.") + " La jefatura abre cajas de paso: no quiere decir que estuviera de turno."]);
                }), M.jefasListo && !M.jefas.length ? [el("p", { class: "op-muted", style: "margin:0" }, ["La Jefa de ATC todavía no está asignada, y por eso puede salir mezclada con las ATC. Se asigna en ", el("a", { href: "administracion.html?pais=" + PAIS + "#atc-jefa", text: "Administración" }), "."])] : [])));
            var ps = L.porSucursal(delTipo);
            v.appendChild(el("div", { class: "rb-dos" }, [
                el("section", { class: "vw-card" }, [el("b", { text: "Los que más se repiten en " + nombreMes(M.mes) }), el("p", { class: "op-muted", style: "margin:0", text: "El mismo código, varios días: es lo que más delata que lo usa otra persona." }),
                    el("table", { class: "rb-tabla" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Cliente" }), el("th", { class: "n", text: "Días" }), el("th", { text: "Sucursales" }), el("th", { class: "n", text: "A mano" })])]),
                        el("tbody", {}, re.slice(0, 12).map(function (x) { return el("tr", {}, [el("td", {}, [el("button", { type: "button", class: "rb-link", text: x.cliente || x.key_usuario, onclick: function () { M.cliente = x.key_usuario; M.estado = "todas"; pintar(); } })]), el("td", { class: "n", text: String(x.dias) }), el("td", { text: x.sucursales.join(", ") }), el("td", { class: "n", text: String(x.manuales) })]); }))])]),
                el("section", { class: "vw-card" }, [el("b", { text: "Dónde se cargó a mano" }), el("p", { class: "op-muted", style: "margin:0", text: "Registros a mano dentro de estas alertas, por sucursal." }),
                    el("table", { class: "rb-tabla" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Sucursal" }), el("th", { class: "n", text: "A mano" }), el("th", { class: "n", text: "Alertas" })])]),
                        el("tbody", {}, ps.map(function (x) { return el("tr", {}, [el("td", {}, [el("button", { type: "button", class: "rb-link", text: x.sucursal, onclick: function () { M.sucursal = x.sucursal; pintar(); } })]), el("td", { class: "n", text: String(x.manuales) }), el("td", { class: "n", text: String(x.alertas) })]); }))])])
            ]));
        }
        var sucs = {}; delTipo.forEach(function (a) { (a.sucursales || []).forEach(function (s) { sucs[s] = 1; }); });
        var sel = function (valor, opciones, cambio, etiqueta) { return el("select", { class: "op-select", "aria-label": etiqueta, onchange: function (e) { cambio(e.target.value); pintar(); } }, opciones.map(function (o) { return el("option", { value: o[0], text: o[1], selected: o[0] === valor }); })); };
        v.appendChild(el("div", { class: "rb-filtros" }, [
            sel(M.estado, [["pendientes", "Sin revisar"], ["todas", "Todas"], ["revisada", "Revisadas"], ["confirmada", "Robo confirmado"], ["descartada", "Descartadas"]], function (x) { M.estado = x; }, "Estado"),
            sel(M.gravedad, [["", "Toda gravedad"], ["alta", "Alta"], ["media", "Media"], ["baja", "Baja"]], function (x) { M.gravedad = x; }, "Gravedad"),
            sel(M.sucursal, [["", "Todas las sucursales"]].concat(Object.keys(sucs).sort().map(function (s) { return [s, s]; })), function (x) { M.sucursal = x; }, "Sucursal"),
            M.cliente ? el("button", { type: "button", class: "op-btn", text: "✕ Quitar el filtro de cliente", onclick: function () { M.cliente = ""; M.estado = "pendientes"; pintar(); } }) : null,
            M.atc ? el("button", { type: "button", class: "op-btn", text: "✕ " + M.atc, onclick: function () { M.atc = ""; M.estado = "pendientes"; pintar(); } }) : null,
            lista.length ? el("button", { type: "button", class: "op-btn", text: "Descargar evidencia (Excel)", onclick: function () { descargar(lista); } }) : null,
            el("span", { class: "op-muted", text: lista.length + (lista.length === 1 ? " alerta" : " alertas") })
        ]));
        if (!lista.length) { v.appendChild(el("p", { class: "op-muted", text: !M.alertas.length && !revisados ? "Este mes todavía no se revisó. Tocá «Revisar este mes»." : "No hay alertas con ese filtro." })); return; }
        var dia = "";
        lista.slice(0, 300).forEach(function (a) { if (a.dia !== dia) { dia = a.dia; v.appendChild(el("h2", { class: "rb-dia", text: fechaLarga(dia) })); } v.appendChild(tarjeta(a)); });
        if (lista.length > 300) v.appendChild(el("p", { class: "op-muted", text: "Se muestran las primeras 300. Usá los filtros para ver el resto." }));
    }

    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP.", "bad"); return; }
        if (!CMFB.tieneRol("direccion")) { msg("Este módulo es solo para Dirección.", "warn"); return; }
        if (PAIS === "paraguay") { pintar(); return; }
        leerEstado(); leerJefas(); escuchar();
    });
})();
