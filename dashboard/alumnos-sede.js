/* Quién entrena: para verificar en vivo que los alumnos que están en clase son los que pasaron.
   1) Todas las sucursales con sus entradas de hoy y las de la hora en curso (asistencia_del_dia, una sola llamada).
   2) Tocás una sucursal: sus horas del día con la cantidad; la hora actual marcada en rojo («en curso»).
   3) Tocás una hora (la actual viene abierta): los alumnos con nombre y foto del sistema (detalle_asistencias).
   - Bolivia: MCP de Calistenia Bolivia (módulo de asistencia) + la foto del alumno en el sistema.
   - Paraguay: el ERP todavía no registra entradas → aviso (nunca datos de Bolivia).
   - Todo se actualiza cada 8 segundos mientras la pantalla está abierta. No guarda nada.
   - Otro día: se elige la fecha arriba (el sistema guarda los días anteriores). «Descargar lista» baja el día en Excel (CSV).
   ALUMNOS_SEDE.montar(contenedor, { pais }) */
(function () {
    var FOTO = "https://calistenia.servisofts.com/images/usuario/";
    var CADA = 8000;

    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function norm(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase(); }
    function parse(r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } r = r || {}; if (r.error) throw new Error(typeof r.error === "string" ? r.error : r.error.message || "Error del sistema"); return r; }
    function ahoraBO() {   /* fecha y hora de Bolivia, sin depender del reloj del teléfono */
        var p = {}; new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
        return { fecha: p.year + "-" + p.month + "-" + p.day, hora: Number(p.hour) % 24, min: Number(p.minute) };
    }
    function hh(h) { return String(h).padStart(2, "0") + ":00"; }
    function horaDe(iso) { var m = /T(\d\d:\d\d)/.exec(String(iso || "")); return m ? m[1] : ""; }
    function fechaCorta(iso) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(iso || "")); return m ? m[3] + "/" + m[2] : ""; }

    /* Sucursales (gimnasios abiertos) cruzadas con el resumen de hoy. */
    function resumen(fecha) {
        return Promise.all([CM.llamar("listar_sucursales", {}).then(parse), CM.llamar("asistencia_del_dia", { fecha: fecha || ahoraBO().fecha }).then(parse)]).then(function (a) {
            var hoy = {}; (a[1].sucursales || []).forEach(function (s) { hoy[norm(s.sucursal)] = s; });
            var lista = ((a[0].result || a[0].filas) || []).filter(function (s) { return !s.tipo_tienda && s.estado_app !== 0 && !/oficina/i.test(s.descripcion || ""); }).map(function (s) {
                var n = String(s.descripcion || "").trim(), d = hoy[norm(n)] || {};
                return { key: s.key, nombre: n, visitas: Number(d.visitas) || 0, registros: Number(d.registros) || 0, ultima: d.ultima_entrada || "", porHora: d.por_hora || {} };
            });
            /* una sucursal con entradas que no esté en la lista igual se muestra (sin key no se abre el detalle por sucursal) */
            Object.keys(hoy).forEach(function (k) { if (!lista.some(function (s) { return norm(s.nombre) === k; })) { var d = hoy[k]; lista.push({ key: "", nombre: String(d.sucursal).trim(), visitas: Number(d.visitas) || 0, registros: Number(d.registros) || 0, ultima: d.ultima_entrada || "", porHora: d.por_hora || {} }); } });
            return lista.sort(function (x, y) { return y.visitas - x.visitas || x.nombre.localeCompare(y.nombre); });
        });
    }
    /* Todas las entradas de un día (de una sucursal u hora, o de todo), página por página. */
    function entradas(args, tope) {
        var filas = [];
        function pagina(off) {
            return CM.llamar("detalle_asistencias", Object.assign({ limite: 200 }, args, { offset: off })).then(parse).then(function (r) {
                filas = filas.concat(r.filas || []);
                if (r.siguiente_offset && (r.filas || []).length) { if (filas.length >= tope) throw new Error("son demasiadas entradas; elegí una sola sucursal"); return pagina(r.siguiente_offset); }
                return filas;
            });
        }
        return pagina(0);
    }
    /* Lista del día para Excel: una fila por entrada, en orden de hora. */
    function csv(filas) {
        function c(v) { v = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }
        var orden = filas.slice().sort(function (x, y) { return String(x.sucursal).localeCompare(String(y.sucursal)) || String(x.fecha).localeCompare(String(y.fecha)); });
        return "\ufeff" + [["Fecha", "Sucursal", "Hora", "Entró", "Alumno", "Paquete", "Vence", "Registro"]].concat(orden.map(function (f) {
            var h = horaDe(f.fecha); return [String(f.fecha || "").slice(0, 10), f.sucursal, h ? h.slice(0, 2) + ":00" : "", h, f.cliente || "Sin nombre", f.paquete, f.paquete_vence, f.origen];
        })).map(function (l) { return l.map(c).join(";"); }).join("\r\n");
    }
    /* Alumnos que entraron a una sucursal en una hora (uno por alumno: su última entrada de esa hora). */
    function alumnosHora(s, h, fecha) {
        var dia = fecha || ahoraBO().fecha, args = { desde: dia, hasta: dia, hora_desde: h, hora_hasta: h };
        if (s.key) args.key_sucursal = s.key;
        return entradas(args, 5000).then(function (filas) {
            var nom = norm(s.nombre), por = {};
            filas.forEach(function (f) {
                if (!s.key && norm(f.sucursal) !== nom) return;
                var k = f.key_usuario || f.cliente, a = por[k];
                if (!a) por[k] = { key: f.key_usuario, nombre: f.cliente || "Sin nombre", entrada: f.fecha, paquete: f.paquete || "", vence: f.paquete_vence || "", origen: f.origen || "", veces: 1 };
                else { a.veces++; if (String(f.fecha) > String(a.entrada)) { a.entrada = f.fecha; a.paquete = f.paquete || a.paquete; a.vence = f.paquete_vence || a.vence; a.origen = f.origen || a.origen; } }
            });
            return Object.keys(por).map(function (k) { return por[k]; }).sort(function (x, y) { return String(y.entrada).localeCompare(String(x.entrada)); });
        });
    }

    function tarjeta(a, ampliar, dia) {
        var img = el("img", { src: a.key ? FOTO + encodeURIComponent(a.key) : "", alt: "Foto de " + a.nombre, loading: "lazy" });
        img.onerror = function () { img.replaceWith(el("span", { class: "as-sinfoto", text: "Sin foto" })); };
        var vencido = a.vence && a.vence < dia;
        return el("button", { type: "button", class: "as-al", title: "Ver la foto grande", onclick: function () { ampliar(a); } }, [
            el("span", { class: "as-foto" }, [img]),
            el("span", { class: "as-txt" }, [
                el("b", { text: a.nombre }),
                el("small", { text: "Entró " + horaDe(a.entrada) + (a.origen ? " · " + (a.origen === "molinete" ? "molinete" : "manual") : "") }),
                el("small", { class: vencido ? "as-mal" : "", text: (a.paquete || "Sin paquete") + (a.vence ? (vencido ? " · VENCIDO el " + fechaCorta(a.vence) + "/" + a.vence.slice(0, 4) : " · vence " + fechaCorta(a.vence)) : "") })
            ])
        ]);
    }

    function montar(caja, o) {
        caja.textContent = "";
        if (o.pais === "paraguay") { caja.appendChild(el("p", { class: "op-vacio", text: "Paraguay: el sistema todavía no registra las entradas de los alumnos (molinete o registro manual). Cuando el ERP las tenga, acá aparecen las sucursales, las horas y los alumnos con nombre y foto. El módulo ya quedó listo." })); return; }
        if (!window.CM || !CM.llamar) { caja.appendChild(el("p", { class: "op-vacio", text: "Falta conectar el sistema de Calistenia. Volvé al centro de mando y entrá de nuevo." })); return; }

        var E = { fecha: "", sucs: null, suc: null, hora: null, alumnos: null, firma: "", error: "" };
        var info = el("p", { class: "op-muted as-info", role: "status", "aria-live": "polite", text: "Cargando…" });
        var cuerpo = el("div");
        var grande = el("div", { class: "as-grande", hidden: true, onclick: function (e) { if (e.target === grande || e.target.classList.contains("as-cerrar")) grande.hidden = true; } });
        /* Día elegido: hoy (en vivo) o uno anterior, donde ninguna hora está «en curso». */
        function dia() { var t = ahoraBO(); return E.fecha && E.fecha < t.fecha ? { fecha: E.fecha, hora: -1, pasado: true } : t; }
        function diaTxt(t) { return t.pasado ? "El " + fechaCorta(t.fecha) + "/" + t.fecha.slice(0, 4) : "Hoy"; }
        var campo = el("input", { type: "date", max: ahoraBO().fecha, value: ahoraBO().fecha, "aria-label": "Día a revisar", onchange: function () { elegir(campo.value); } });
        var btnHoy = el("button", { type: "button", class: "op-btn", text: "Volver a hoy", hidden: true, onclick: function () { elegir(""); } });
        var btnBajar = el("button", { type: "button", class: "op-btn", text: "Descargar lista (Excel)", onclick: bajar });
        var avisoBajar = el("span", { class: "op-muted", role: "status" });
        function elegir(f) { var hoy = ahoraBO().fecha; ir(E.suc, null, f && f < hoy ? f : ""); }
        function bajar() {
            var t = dia(), s = sucActual(), args = { desde: t.fecha, hasta: t.fecha };
            if (s && s.key) args.key_sucursal = s.key;
            btnBajar.disabled = true; avisoBajar.textContent = "Preparando la lista…";
            entradas(args, 20000).then(function (filas) {
                if (s && !s.key) filas = filas.filter(function (f) { return norm(f.sucursal) === norm(s.nombre); });
                if (!filas.length) { avisoBajar.textContent = "No hay entradas ese día."; return; }
                var u = URL.createObjectURL(new Blob([csv(filas)], { type: "text/csv;charset=utf-8" }));
                var a = el("a", { href: u, download: "entradas-" + (s ? norm(s.nombre).replace(/[^a-z0-9]+/g, "-") : "todas") + "-" + t.fecha + ".csv" });
                document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 5000);
                avisoBajar.textContent = filas.length + " entradas descargadas.";
            }).catch(function (e) { avisoBajar.textContent = "No se pudo descargar: " + ((e && e.message) || e); }).then(function () { btnBajar.disabled = false; });
        }
        caja.appendChild(el("div", { class: "as-filtros as-dia" }, [campo, btnHoy, btnBajar, avisoBajar]));
        caja.appendChild(info); caja.appendChild(cuerpo); caja.appendChild(grande);

        function ampliar(a) {
            grande.textContent = "";
            grande.appendChild(el("div", { class: "as-grande-in" }, [
                el("button", { type: "button", class: "op-btn as-cerrar", text: "Cerrar ✕" }),
                el("img", { src: FOTO + encodeURIComponent(a.key || ""), alt: "Foto de " + a.nombre }),
                el("b", { text: a.nombre }),
                el("small", { text: "Entró " + horaDe(a.entrada) + " · " + (a.paquete || "Sin paquete") + (a.vence ? " · vence " + fechaCorta(a.vence) : "") })
            ]));
            grande.hidden = false;
        }
        /* Navegación con el «atrás» del teléfono: #s=<sucursal>&h=<hora> */
        function leerHash() { var q = {}; String(location.hash || "").replace(/^#/, "").split("&").forEach(function (p) { var kv = p.split("="); if (kv[0]) q[kv[0]] = decodeURIComponent(kv[1] || ""); }); return q; }
        function ir(suc, hora, fecha) { if (fecha === undefined) fecha = E.fecha; if (!fecha && hora === ahoraBO().hora) hora = null;   /* la hora en curso no se fija: al cambiar la hora, pasa sola a la nueva */
            var h = "#" + [suc ? "s=" + encodeURIComponent(suc) : "", suc && hora != null ? "h=" + hora : "", fecha ? "d=" + fecha : ""].filter(Boolean).join("&"); if (location.hash !== h) location.hash = h; else aplicarHash(); }
        function leerEstado() {
            var q = leerHash();
            E.fecha = /^\d{4}-\d\d-\d\d$/.test(q.d || "") && q.d < ahoraBO().fecha ? q.d : "";
            E.suc = q.s || null;
            E.hora = q.h != null && q.h !== "" ? Number(q.h) : (E.suc && !E.fecha ? ahoraBO().hora : null);   /* al abrir una sucursal, viene abierta la hora actual */
            campo.max = ahoraBO().fecha; campo.value = E.fecha || campo.max; btnHoy.hidden = !E.fecha; avisoBajar.textContent = "";
        }
        function aplicarHash() {
            var antes = E.fecha; leerEstado();
            E.alumnos = null; E.firma = "";
            if (antes !== E.fecha) { E.sucs = null; E.error = ""; cuerpo.textContent = ""; dibujar(); cargarTodo(); return; }
            dibujar(); cargarHora();
        }
        window.addEventListener("hashchange", aplicarHash);

        function sucActual() { return (E.sucs || []).filter(function (s) { return (s.key || s.nombre) === E.suc; })[0] || null; }

        function dibujar() {
            var t = dia();
            if (!E.sucs) { info.textContent = E.error || "Cargando…"; return; }
            var s = sucActual();
            if (!E.suc || !s) {
                var firma = "L|" + t.fecha + t.hora + "|" + E.sucs.map(function (x) { return x.nombre + x.visitas + (x.porHora[hh(t.hora)] || 0); }).join(",");
                var tot = E.sucs.reduce(function (n, x) { return n + x.visitas; }, 0), ahora = E.sucs.reduce(function (n, x) { return n + (Number(x.porHora[hh(t.hora)]) || 0); }, 0);
                info.textContent = diaTxt(t) + ": " + tot + " alumnos en todas las sucursales" + (t.pasado ? "" : " · " + ahora + " entradas en la hora actual (" + hh(t.hora) + ")") + ". Tocá una sucursal.";
                if (firma === E.firma) return; E.firma = firma; cuerpo.textContent = "";
                cuerpo.appendChild(el("div", { class: "as-sucs" }, E.sucs.map(function (x) {
                    var n = Number(x.porHora[hh(t.hora)]) || 0;
                    return el("button", { type: "button", class: "as-suc" + (n ? " is-viva" : ""), onclick: function () { ir(x.key || x.nombre); } }, [
                        el("b", { text: x.nombre }),
                        el("span", { class: "as-suc-n", text: String(x.visitas) }),
                        el("small", { text: (x.visitas === 1 ? "alumno" : "alumnos") + (t.pasado ? "" : " hoy") }),
                        t.pasado ? null : el("span", { class: "as-suc-ahora" }, [el("i"), n + " en la hora actual"]),
                        x.ultima ? el("small", { text: "Última entrada " + String(x.ultima).slice(0, 5) }) : null
                    ]);
                })));
                return;
            }
            /* Sucursal abierta: sus horas y, abajo, los alumnos de la hora elegida */
            var horas = {}; Object.keys(s.porHora).forEach(function (k) { var h = parseInt(k, 10); if (!isNaN(h)) horas[h] = Number(s.porHora[k]) || 0; });
            if (!t.pasado && horas[t.hora] == null) horas[t.hora] = 0;
            var lista = Object.keys(horas).map(Number).filter(function (h) { return t.pasado || h <= t.hora; }).sort(function (a, b) { return a - b; });
            if (t.pasado && E.hora == null && lista.length) E.hora = lista[0];   /* otro día: se abre la primera hora con gente */
            var max = Math.max.apply(null, lista.map(function (h) { return horas[h]; }).concat([1]));
            var al = E.alumnos;
            var firma2 = "S|" + t.fecha + E.suc + "|" + E.hora + "|" + t.hora + "|" + lista.map(function (h) { return h + ":" + horas[h]; }).join(",") + "|" + (al ? al.map(function (a) { return a.key + a.entrada; }).join(",") : "-");
            info.textContent = s.nombre + " · " + s.visitas + (s.visitas === 1 ? " alumno" : " alumnos") + (t.pasado ? " el " + fechaCorta(t.fecha) + "/" + t.fecha.slice(0, 4) + ". Tocá una hora para ver quiénes entraron." : " hoy. La hora en rojo es la que está en curso.");
            if (firma2 === E.firma) return; E.firma = firma2; cuerpo.textContent = "";
            cuerpo.appendChild(el("button", { type: "button", class: "op-btn as-volver", text: "← Todas las sucursales", onclick: function () { ir(null); } }));
            cuerpo.appendChild(el("h2", { class: "as-tit", text: s.nombre }));
            cuerpo.appendChild(el("div", { class: "as-horas", role: "list" }, lista.map(function (h) {
                var actual = h === t.hora, elegida = h === E.hora;
                return el("button", { type: "button", role: "listitem", class: "as-hora" + (actual ? " is-actual" : "") + (elegida ? " is-on" : ""), "aria-pressed": elegida ? "true" : "false", onclick: function () { ir(E.suc, h); } }, [
                    el("b", { text: hh(h) + "–" + hh((h + 1) % 24) }),
                    actual ? el("span", { class: "as-vivo", text: "● Hora actual · en curso" }) : null,
                    el("span", { class: "as-barra" }, [el("i", { style: "width:" + Math.round(horas[h] / max * 100) + "%" })]),
                    el("span", { class: "as-cant", text: horas[h] + (horas[h] === 1 ? " entrada" : " entradas") })
                ]);
            })));
            if (E.hora == null) { cuerpo.appendChild(el("p", { class: "op-vacio", text: "Nadie entró en esta sucursal ese día." })); return; }
            var sec = el("section", { class: "as-det" });
            var tit = E.hora === t.hora ? "Ahora, de " + hh(E.hora) + " a " + hh((E.hora + 1) % 24) + " (en vivo)" : "De " + hh(E.hora) + " a " + hh((E.hora + 1) % 24);
            sec.appendChild(el("h3", { class: "as-det-tit" + (E.hora === t.hora ? " is-actual" : "") }, [tit, al ? el("small", { text: " · " + al.length + (al.length === 1 ? " alumno" : " alumnos") }) : null]));
            if (!al) sec.appendChild(el("p", { class: "op-muted", text: "Cargando alumnos…" }));
            else if (!al.length) sec.appendChild(el("p", { class: "op-vacio", text: E.hora === t.hora ? "Todavía no entró nadie en esta hora." : "Nadie entró en esta hora." }));
            else sec.appendChild(el("div", { class: "as-grilla" }, al.map(function (a) { return tarjeta(a, ampliar, t.fecha); })));
            cuerpo.appendChild(sec);
        }

        var pedido = 0;
        function cargarHora() {
            var s = sucActual(); if (!s || E.hora == null) return Promise.resolve();
            var n = ++pedido;
            return alumnosHora(s, E.hora, dia().fecha).then(function (l) { if (n === pedido) { E.alumnos = l; dibujar(); } }, function (e) { if (n === pedido && !E.alumnos) { E.alumnos = []; info.textContent = "No se pudieron leer los alumnos: " + ((e && e.message) || e); } });
        }
        function cargarTodo() {
            var f = E.fecha;
            return resumen(f).then(function (l) { if (f !== E.fecha) return; E.sucs = l; E.error = ""; dibujar(); }, function (e) { if (f !== E.fecha) return; E.error = "No se pudo leer la asistencia: " + ((e && e.message) || e) + ". Revisá que tu usuario de Calistenia pueda ver clientes."; if (!E.sucs) dibujar(); })
                .then(cargarHora);
        }
        var ultimaHora = ahoraBO().hora;
        function ciclo() {
            setTimeout(function () {
                if (!caja.isConnected) return;
                if (document.hidden || (E.fecha && E.sucs)) return ciclo();   /* un día anterior ya no cambia */
                /* si cambió la hora y estabas mirando la hora en curso, pasa sola a la nueva */
                var h = ahoraBO().hora; if (h !== ultimaHora) { if (E.suc && !E.fecha && E.hora === ultimaHora && leerHash().h == null) E.hora = h; ultimaHora = h; E.firma = ""; }
                cargarTodo().then(ciclo, ciclo);
            }, CADA);
        }
        leerEstado();
        cargarTodo().then(ciclo, ciclo);
    }

    window.ALUMNOS_SEDE = { montar: montar, alumnosHora: alumnosHora, resumen: resumen, csv: csv, FOTO: FOTO, version: 4 };
})();
