/* =====================================================================================================
   Supervisores · «Mi zona y medición». Bolivia y Paraguay (?pais=paraguay), el mismo módulo; cada país con lo suyo.
   - Cada supervisor ve SUS sucursales (las asigna Dirección en la Hoja de ruta → Configurar) y todo lo de ellas:
     ingresos contra su promedio de 12 meses, entrenadores calificados, mantenimiento, fallas y reemplazos.
   - La barra de medición (0 a 100) sale de zona-logica.js. Dirección y Administración ven a todos y los comparan.
   - Metas de ingreso por sucursal con un velocímetro (cuánto de la meta va, dónde tendría que estar hoy y cuánto acelerar).
     Dirección las cambia acá (sup_config/general.metas_ingreso); sin meta, la sugerida (promedio de 12 meses + 10 %).
   - Lo demás solo se lee. Las colecciones son las de cada módulo (sup_*, mant_*), con prefijo py_ en Paraguay.
   ===================================================================================================== */
(function () {
    "use strict";
    var Z = window.ZONA_LOGICA, PY = window.CM_PAIS === "paraguay", PRE = PY ? "py_" : "";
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
    function db() { return firebase.firestore(); }
    function col(n) { return db().collection(PRE + n); }
    function msg(t, tono) { var m = $("zn-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario del ERP no tiene permiso (Supervisión, Dirección o Administración en /centro_mando). Probá Salir y volver a entrar." : "No se pudo cargar: " + ((e && e.message) || e); }
    function hoyLocal() { return new Intl.DateTimeFormat("en-CA", { timeZone: PY ? "America/Asuncion" : "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    var MON = PY ? "Gs" : "Bs";
    function fmt(n) { return n == null || !isFinite(n) ? "—" : Math.round(n).toLocaleString(PY ? "es-PY" : "es-BO"); }
    function plata(n) { return n == null || !isFinite(n) ? "—" : MON + " " + fmt(n); }
    function pct(n) { return n == null || !isFinite(n) ? "—" : Math.round(n * 100) + " %"; }
    function corta(iso) { var p = String(iso || "").slice(0, 10).split("-"); return p.length === 3 ? p[2] + "/" + p[1] : "—"; }
    function lunes(iso) { var d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); }
    function q(p) { return p + (PY ? (p.indexOf("?") >= 0 ? "&" : "?") + "pais=paraguay" : ""); }

    var S = { hoy: hoyLocal(), yo: "", nombre: "", esDir: false, esSup: false, cfg: null, sups: [], sel: null, datos: null, ing: null, ingTxt: "" };

    /* ---------- datos ---------- */
    function normN(t) { return String(t || "").trim().toLowerCase(); }
    function cargarConfig() {
        return Promise.all([col("sup_config").doc("general").get(), db().collection("ub_sedes").doc(PY ? "paraguay" : "bolivia").get().catch(function () { return null; })]).then(function (a) {
            S.cfg = a[0].exists ? a[0].data() : {};
            var l = S.cfg.sucursales = S.cfg.sucursales || [], lug = a[1] && a[1].exists ? (a[1].data().lugares || []) : [];
            /* Las sucursales del Mapa del grupo que la configuración todavía no tiene también entran (mismo criterio que la Hoja de ruta en Paraguay). */
            lug.forEach(function (m) {
                var ya = l.some(function (s) { return [normN(s.nombre), normN(s.nombre_erp)].indexOf(normN(m.nombre)) >= 0; });
                if (!ya && m.nombre) l.push({ key: "mapa-" + normN(m.nombre).replace(/[^a-z0-9]+/g, "-"), nombre: m.nombre, activa: true });
            });
        });
    }
    function cargarSupervisores() {
        return col("sup_supervisor").get().then(function (r) {
            S.sups = r.docs.map(function (d) { return Object.assign({ key: d.id }, d.data()); }).filter(function (s) { return s.activo !== false; })
                .sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });
        });
    }
    function lista(p) { return p.then(function (r) { return r.docs.map(function (d) { return d.data(); }); }, function () { return []; }); }
    function cargarRegistros() {
        var d28 = Z.sumarDias(S.hoy, -27), d120 = Z.sumarDias(S.hoy, -119);
        return Promise.all([
            lista(col("sup_calificacion").where("fecha", ">=", d28).get()),
            lista(col("mant_revision").where("fecha", ">=", d120).get()),
            lista(col("mant_falla").where("estado", "==", "abierta").get()),
            lista(col("mant_falla").where("estado", "==", "resuelta").get()),
            lista(db().collection("sup_reemplazo").where("fecha", ">=", d28).get()),
            lista(col("sup_visita").where("semana", ">=", lunes(d28)).get())
        ]).then(function (a) {
            var vivo = function (x) { return Number(x.estado == null ? 1 : x.estado) > 0; };
            S.datos = {
                calif: a[0].filter(vivo), rev: a[1].filter(vivo), fallas: a[2].concat(a[3]).map(function (x) { return Object.assign({}, x, { fecha: x.fecha || String(x.fecha_on || "").slice(0, 10) }); }),
                reemp: a[4].filter(function (x) { return vivo(x) && (x.pais || "bolivia") === (PY ? "paraguay" : "bolivia"); }),
                visitas: a[5].map(function (x) { return Object.assign({}, x, { fecha: String(x.fecha || "").slice(0, 10) }); })
            };
        });
    }
    /* Ingresos: lo cobrado en el mes por sucursal y el promedio de los últimos 12 meses cerrados (misma memoria que «Sedes»). */
    function cargarIngresos() {
        if (!window.CM || !CM.llamar) { S.ingTxt = "Sin conexión con el sistema: la parte de ingresos no cuenta."; return Promise.resolve(); }
        if (!PY && CM.conSesion && !CM.conSesion()) { S.ingTxt = "Falta conectar Calistenia en este navegador (entrá una vez a Calistenia Company › Bolivia desde el portal): la parte de ingresos no cuenta."; return Promise.resolve(); }
        var parse = function (r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } return r || {}; };
        var ventas = function (a) { return CM.llamar("reporte_ventas", a).then(parse); };
        var mk = S.hoy.slice(0, 7), ck = "sedes_m12_" + (PY ? "py" : "bo"), c12 = {};
        try { c12 = JSON.parse(localStorage.getItem(ck) || "{}") || {}; } catch (e) {}
        var meses = []; for (var i = 1; i <= 12; i++) { var d = new Date(Date.UTC(+mk.slice(0, 4), +mk.slice(5, 7) - 1 - i, 1)); meses.push(d.toISOString().slice(0, 7)); }
        var m12 = Promise.all(meses.map(function (k) {
            if (c12[k]) return Promise.resolve(c12[k]);
            return ventas({ desde: k + "-01", hasta: k + "-" + String(Z.diasMes(k)).padStart(2, "0"), agrupar_por: "sucursal" }).then(function (r) {
                if (!r.filas) return null; var f = r.filas.map(function (x) { return { grupo: x.grupo, total: Number(x.total) || 0 }; }); c12[k] = f; return f;
            }, function () { return null; });
        }));
        var mes = ventas({ desde: mk + "-01", hasta: S.hoy, agrupar_por: "sucursal" }).catch(function () { return {}; });
        return Promise.all([mes, m12]).then(function (a) {
            var g = {}; meses.forEach(function (k) { if (c12[k]) g[k] = c12[k]; }); try { localStorage.setItem(ck, JSON.stringify(g)); } catch (e) {}
            var o = { mes: {}, prom: {} }, acc = {};
            (a[0].filas || []).forEach(function (f) { o.mes[Z.norm(f.grupo)] = Number(f.total) || 0; });
            a[1].forEach(function (fs) { (fs || []).forEach(function (f) { var k = Z.norm(f.grupo), v = Number(f.total) || 0; if (!(v > 0)) return; var x = acc[k] || (acc[k] = { s: 0, n: 0 }); x.s += v; x.n++; }); });
            Object.keys(acc).forEach(function (k) { o.prom[k] = acc[k].s / acc[k].n; });
            S.ing = Object.keys(o.prom).length ? o : null; S.ingDesde = meses[11]; S.ingHasta = meses[0];
            if (!S.ing) S.ingTxt = "El sistema no devolvió ventas por sucursal: la parte de ingresos no cuenta.";
        }, function () { S.ingTxt = "No se pudieron leer las ventas: la parte de ingresos no cuenta."; });
    }

    function medir(sup) {
        var zona = Z.zonaDe(S.cfg.sucursales, S.cfg.asignacion || {}, sup.key);
        return Object.assign({ sup: sup, zona: zona }, Z.medir(Object.assign({ hoy: S.hoy, keySup: sup.key, zona: zona, idx: Z.indice(S.cfg.sucursales), ingresos: S.ing, metas: S.cfg.metas_ingreso || {} }, S.datos)));
    }

    /* ---------- pantalla ---------- */
    function barra(n, grande) {
        var nv = Z.nivel(n);
        return el("div", { class: "zn-barra" + (grande ? " is-grande" : ""), role: "meter", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": n == null ? "0" : String(n), "aria-label": "Medición" }, [
            el("i", { class: "is-" + nv, style: "width:" + (n == null ? 0 : Math.max(2, n)) + "%" }), el("span", { class: "zn-corte", style: "left:60%" }), el("span", { class: "zn-corte", style: "left:80%" })]);
    }
    function vistaComparar(ms) {
        var c = el("section", { class: "op-card is-rojo" }, [el("h2", { text: "Supervisores · medición de las últimas 4 semanas" }),
            el("p", { class: "op-muted", text: "De 0 a 100. Verde desde 80; amarillo de 60 a 79; rojo debajo de 60. Tocá un supervisor para ver su zona." })]);
        ms.slice().sort(function (a, b) { return (b.puntaje || 0) - (a.puntaje || 0); }).forEach(function (m) {
            var b = el("button", { type: "button", class: "zn-sup" + (S.sel === m.sup.key ? " is-on" : ""), onclick: function () { S.sel = m.sup.key; pintar(); } }, [
                el("div", { class: "zn-sup-cab" }, [el("b", { text: m.sup.nombre }), el("span", { class: "op-muted", text: m.zona.length + " sucursales: " + m.zona.map(function (s) { return s.nombre; }).join(", ") }), el("strong", { class: "zn-n is-" + Z.nivel(m.puntaje), text: m.puntaje == null ? "—" : String(m.puntaje) })]),
                barra(m.puntaje)]);
            c.appendChild(b);
        });
        var sin = (S.cfg.sucursales || []).filter(function (s) { return s.activa !== false && !S.sups.some(function (u) { return (S.cfg.asignacion || {})[s.key] === u.key; }); });
        if (sin.length) c.appendChild(el("p", { class: "op-msg is-warn", text: "Sin supervisor: " + sin.map(function (s) { return s.nombre; }).join(", ") + ". Se asignan en Hoja de ruta → Configurar." }));
        return c;
    }
    function vistaZona(m) {
        var w = el("div", { class: "zn-col" });
        var cab = el("section", { class: "op-card" }, [
            el("div", { class: "zn-sup-cab" }, [el("h2", { text: (S.esSup && m.sup.key === S.yo ? "Mi zona" : "Zona de " + m.sup.nombre) + " · " + m.zona.length + " sucursales" }), el("strong", { class: "zn-n is-grande is-" + Z.nivel(m.puntaje), text: m.puntaje == null ? "—" : m.puntaje + " / 100" })]),
            barra(m.puntaje, true),
            el("div", { class: "zn-partes" }, m.partes.map(function (p) {
                var det = p.id === "ingresos" ? (p.valor == null ? S.ingTxt || "Sin datos" : pct(p.valor) + " de lo que pide la meta a esta altura del mes") : p.valor == null ? "Sin datos todavía" : pct(p.valor) + " de lo pedido";
                return el("div", { class: "zn-parte", title: p.ayuda }, [el("div", { class: "zn-parte-cab" }, [el("span", { text: p.nombre + " · " + p.peso + " pts" }), el("b", { class: "is-" + Z.nivel(p.puntos), text: p.puntos == null ? "—" : String(p.puntos) })]), barra(p.puntos), el("small", { text: det })]);
            }))]);
        w.appendChild(cab);
        if (!m.zona.length) { w.appendChild(el("p", { class: "op-vacio", text: "Todavía no tiene sucursales asignadas: las asigna Dirección en Hoja de ruta → Configurar." })); return w; }
        var notas = m.sucursales.filter(function (r) { return r.nota != null; }), nota = notas.length ? notas.reduce(function (t, r) { return t + r.nota; }, 0) / notas.length : null;
        var reemp = m.sucursales.reduce(function (t, r) { return t + r.reemp; }, 0), sinAv = m.sucursales.reduce(function (t, r) { return t + r.sinAviso; }, 0);
        w.appendChild(el("div", { class: "op-kpis" }, [
            el("div", { class: "op-kpi " + (m.urgentes ? "is-bad" : m.fallasAbiertas ? "is-warn" : "is-ok") }, [el("span", { text: "Fallas abiertas" }), el("b", { text: String(m.fallasAbiertas) }), el("small", { text: m.urgentes + " urgentes" })]),
            el("div", { class: "op-kpi" + (nota == null ? "" : nota >= 4.5 ? " is-ok" : nota >= 4 ? " is-warn" : " is-bad") }, [el("span", { text: "Nota de los entrenadores" }), el("b", { text: nota == null ? "—" : nota.toFixed(1) + " / 5" }), el("small", { text: m.sucursales.reduce(function (t, r) { return t + r.calif; }, 0) + " clases calificadas en 4 semanas" })]),
            el("div", { class: "op-kpi" + (sinAv ? " is-bad" : "") }, [el("span", { text: "Reemplazos (4 semanas)" }), el("b", { text: String(reemp) }), el("small", { text: sinAv + " sin aviso" })])
        ]));
        w.insertBefore(vistaMetas(m), w.lastChild);
        var th = ["Sucursal", "Promedio 12 meses", "Meta del mes", "Cobrado en el mes", "Ritmo", "Presencia (4 semanas)", "Clases calificadas", "Último checklist", "Fallas abiertas", "Reemplazos"];
        var filas = m.sucursales.slice().sort(function (a, b) { return (b.prom || 0) - (a.prom || 0); }).map(function (r) {
            var sem = r.semanas.slice().reverse();   // de la más vieja a la de hoy
            return el("tr", {}, [
                el("td", {}, [el("b", { text: r.nombre }), r.ultVisita ? el("small", { class: "op-muted", text: "Último registro suyo: " + corta(r.ultVisita) }) : el("small", { class: "zn-mal", text: "Sin registros suyos en 4 semanas" })]),
                el("td", { text: plata(r.prom) }), el("td", { text: plata(r.meta), title: r.metaSugerida ? "Meta sugerida: promedio de 12 meses + 10 %" : "Meta puesta por Dirección" }), el("td", { text: r.cobrado == null ? "—" : plata(r.cobrado) }),
                el("td", { class: r.ritmo == null ? "" : r.ritmo >= 1 ? "pos" : r.ritmo < 0.9 ? "neg" : "", text: pct(r.ritmo) }),
                el("td", { title: "Cada cuadrito es una semana (la última, a la derecha)" }, sem.map(function (x) { return el("i", { class: "zn-sem" + (x ? " is-on" : "") }); })),
                el("td", { text: r.calif + (r.nota != null ? " · nota " + r.nota.toFixed(1) : "") }),
                el("td", { class: !r.ultRev || r.ultRev < Z.sumarDias(S.hoy, -13) ? "neg" : "", text: r.ultRev ? corta(r.ultRev) : "Nunca" }),
                el("td", { class: r.urgentes ? "neg" : "", text: r.fallasAb + (r.urgentes ? " (" + r.urgentes + " urgentes)" : "") }),
                el("td", { text: r.reemp + (r.sinAviso ? " (" + r.sinAviso + " sin aviso)" : "") })]);
        });
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Sucursal por sucursal" }),
            el("div", { class: "zn-scroll" }, [el("table", { class: "op-tabla zn-tabla" }, [el("thead", {}, [el("tr", {}, th.map(function (t) { return el("th", { text: t }); }))]), el("tbody", {}, filas)])]),
            el("p", { class: "op-muted", text: (S.ing ? "Promedio de " + S.ingDesde + " a " + S.ingHasta + ". " : "") + "Ritmo: lo cobrado en el mes contra lo que pide la meta hasta este día (100 % = va justo para cumplirla). Checklist en rojo: más de 2 semanas sin revisión." })]));
        return w;
    }
    /* ---------- metas y velocímetro ---------- */
    var NS = "http://www.w3.org/2000/svg";
    function sv(tag, a) { var e = document.createElementNS(NS, tag); Object.keys(a || {}).forEach(function (k) { e.setAttribute(k, a[k]); }); return e; }
    function punto(f, r) { var a = Math.PI * (1 - Math.max(0, Math.min(1, f))); return [100 + r * Math.cos(a), 100 - r * Math.sin(a)]; }
    function arco(f0, f1, r) { var p = punto(f0, r), q = punto(f1, r); return "M" + p[0].toFixed(1) + " " + p[1].toFixed(1) + " A" + r + " " + r + " 0 0 1 " + q[0].toFixed(1) + " " + q[1].toFixed(1); }
    /* Velocímetro de 0 a 100 % de la meta: arco con lo que va, raya blanca donde tendría que estar hoy y aguja. */
    function velocimetro(v, grande) {
        var nv = !v ? "sin" : v.cumplida || v.avance >= v.deberia ? "bien" : v.avance >= v.deberia * 0.9 ? "medio" : "mal";
        var col = { bien: "#6FBF95", medio: "#D9AE5B", mal: "#E5736B", sin: "#5A5E66" }[nv], f = v ? Math.min(1, v.avance) : 0;
        var s = sv("svg", { viewBox: "0 0 200 146", class: "zn-vel" + (grande ? " is-grande" : ""), role: "img", "aria-label": v ? "Va el " + Math.round(v.avance * 100) + " % de la meta; hoy tendría que ir en " + Math.round(v.deberia * 100) + " %" : "Sin meta" });
        s.appendChild(sv("path", { d: arco(0, 1, 80), fill: "none", stroke: "var(--kb-25272B, #25272B)", "stroke-width": "16" }));
        if (f > 0) s.appendChild(sv("path", { d: arco(0, f, 80), fill: "none", stroke: col, "stroke-width": "16" }));
        [0, 0.25, 0.5, 0.75, 1].forEach(function (t) { var a = punto(t, 92), b = punto(t, 98); s.appendChild(sv("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: "var(--kt-5A5E66, #5A5E66)", "stroke-width": "1.5" })); });
        if (v) { var d1 = punto(v.deberia, 68), d2 = punto(v.deberia, 96); s.appendChild(sv("line", { x1: d1[0], y1: d1[1], x2: d2[0], y2: d2[1], stroke: "var(--kt-FFFFFF, #FFFFFF)", "stroke-width": "3" })); }
        var ag = punto(f, 70); s.appendChild(sv("line", { x1: 100, y1: 100, x2: ag[0], y2: ag[1], stroke: "var(--kt-F3F4F5, #F3F4F5)", "stroke-width": "3", "stroke-linecap": "square" }));
        s.appendChild(sv("circle", { cx: 100, cy: 100, r: 6, fill: "var(--kt-F3F4F5, #F3F4F5)" }));
        var tx = sv("text", { x: 100, y: 140, "text-anchor": "middle", fill: col, "font-size": "26", "font-weight": "700" }); tx.textContent = v ? Math.round(v.avance * 100) + " %" : "—"; s.appendChild(tx);
        var t0 = sv("text", { x: 14, y: 116, "text-anchor": "middle", fill: "var(--kt-8D9299, #8D9299)", "font-size": "10" }); t0.textContent = "0"; s.appendChild(t0);
        var t1 = sv("text", { x: 186, y: 116, "text-anchor": "middle", fill: "var(--kt-8D9299, #8D9299)", "font-size": "10" }); t1.textContent = "100 %"; s.appendChild(t1);
        return s;
    }
    function textoVel(v) {
        if (!v) return [el("small", { text: "Sin meta: falta el promedio de 12 meses o la meta de Dirección." })];
        var out = [el("small", { text: "Hoy tendría que ir en " + pct(v.deberia) + " (la raya blanca)." })];
        if (v.cumplida) out.push(el("b", { class: "is-bien", text: "¡Meta cumplida!" }));
        else {
            out.push(el("small", { text: "Faltan " + plata(v.falta) + " en " + v.restan + (v.restan === 1 ? " día" : " días") + ": " + plata(v.porDia) + " por día (hoy va a " + plata(v.ritmoDia) + " por día)." }));
            out.push(v.acelerar == null ? el("b", { class: "is-mal", text: "Todavía no cobró nada este mes." }) : v.acelerar > 0.005 ? el("b", { class: v.acelerar > 0.1 ? "is-mal" : "is-medio", text: "Acelerá " + Math.round(v.acelerar * 100) + " %: vender " + plata(v.porDia - v.ritmoDia) + " más por día." }) : el("b", { class: "is-bien", text: "Va bien: a este ritmo cumple la meta." }));
        }
        return out;
    }
    function vistaMetas(m) {
        var c = el("section", { class: "op-card" }, [el("div", { class: "zn-sup-cab" }, [el("h2", { text: "Metas del mes · ingresos" }),
            S.puedeMetas ? el("button", { type: "button", class: "op-btn", text: S.editMetas ? "Cerrar" : "Cambiar metas", onclick: function () { S.editMetas = !S.editMetas; pintar(); } }) : null])]);
        if (!S.ing) { c.appendChild(el("p", { class: "op-muted", text: S.ingTxt || "Leyendo los ingresos…" })); return c; }
        c.appendChild(el("div", { class: "zn-vel-total" }, [velocimetro(m.vel, true), el("div", { class: "zn-vel-txt" }, [el("b", { text: "Toda la zona: " + plata(m.cobrado) + " de " + plata(m.meta) }), el("small", { text: "Cobrado del 1 hasta hoy contra la suma de las metas de sus sucursales." })].concat(textoVel(m.vel)))]));
        c.appendChild(el("div", { class: "zn-vels" }, m.sucursales.slice().sort(function (a, b) { return (a.vel ? a.vel.avance - a.vel.deberia : 9) - (b.vel ? b.vel.avance - b.vel.deberia : 9); }).map(function (r) {
            return el("div", { class: "zn-vel-caja" }, [el("b", { text: r.nombre }), velocimetro(r.vel), el("small", { text: plata(r.cobrado) + " de " + plata(r.meta) + (r.metaSugerida ? " (sugerida)" : "") })].concat(textoVel(r.vel)));
        })));
        if (S.puedeMetas && S.editMetas) c.appendChild(editorMetas(m));
        c.appendChild(el("p", { class: "op-muted", text: "Meta sugerida: el promedio de los últimos 12 meses cerrados + " + Z.CREC_META + " %. Dirección puede poner otra por sucursal con «Cambiar metas». Las sucursales que más tienen que acelerar van primero." }));
        return c;
    }
    function editorMetas(m) {
        var ent = {}, f = el("div", { class: "zn-metas-ed" }, m.sucursales.map(function (r) {
            var i = el("input", { type: "number", min: "0", step: "1000", value: r.metaSugerida ? "" : String(r.meta), placeholder: r.meta ? "Sugerida " + fmt(r.meta) : "" }); ent[r.key] = i;
            return el("label", {}, [r.nombre, i]);
        }));
        var g = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar metas", onclick: function () {
            var o = Object.assign({}, S.cfg.metas_ingreso || {});
            Object.keys(ent).forEach(function (k) { var v = Math.round(Number(ent[k].value)); if (v > 0) o[k] = v; else delete o[k]; });
            g.disabled = true; msg("Guardando las metas…");
            col("sup_config").doc("general").set({ metas_ingreso: o, fecha_mod: new Date().toISOString(), por: S.nombre }, { merge: true }).then(function () {
                S.cfg.metas_ingreso = o; S.editMetas = false; msg("Metas guardadas.", "ok"); pintar();
            }, function (e) { g.disabled = false; msg(errTxt(e), "bad"); });
        } });
        return el("div", { class: "zn-metas" }, [el("p", { class: "op-muted", text: "Meta de ingresos del mes de cada sucursal (" + MON + "). Vacío = la sugerida." }), f, g]);
    }
    var HERR = [
        ["ruta.html", "Hoja de ruta", "Visitas de la semana, con «Cómo llegar» y el registro de cada visita"],
        ["mantenimiento.html", "Mantenimiento", "Checklist de cada sucursal y fallas hasta que se arreglan"],
        ["calificaciones.html", "Calificación de entrenadores", "Calificar una clase en cada visita"],
        ["reemplazos.html", "Reemplazo de profesores", "Quién faltó y quién cubrió"],
        ["entrenando.html", "Quién entrena", "En vivo: quién está en clase, con nombre y foto"],
        ["clases.html", "Plan de clases", "Clases de la semana y trabajador del mes"],
        ["rendimiento.html", "Rendimiento del personal", "Cajeros y entrenadores del 1 al 100"],
        ["carrera.html", "Diamante del equipo", "Llamadas de atención, méritos y capacitación"],
        ["meta.html", "Camino a la meta", "Cuánto vender por día y por sede"],
        ["supervision.html", "Sucursales y entrenadores", "Molinetes, horas buenas y bajas, alumnos por entrenador"]
    ];
    function vistaHerr() {
        return el("section", { class: "op-card" }, [el("h2", { text: "Todo lo de tus sucursales" }), el("p", { class: "op-muted", text: "El supervisor responde por todo lo que pasa en sus sucursales: entrenadores, clases, mantenimiento, caja y ventas." }),
            el("div", { class: "zn-herr" }, HERR.filter(function (h) { return !(PY && h[0] === "supervision.html"); }).map(function (h) { return el("a", { class: "zn-h", href: q(h[0]) }, [el("b", { text: h[1] }), el("small", { text: h[2] })]); }))]);
    }
    function pintar() {
        var v = $("zn-vista"); v.innerHTML = "";
        var ms = S.sups.map(medir);
        if (!ms.length) { v.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay supervisores en " + (PY ? "Paraguay" : "Bolivia") + ": cada uno queda anotado al abrir la Hoja de ruta con su usuario del ERP. Después Dirección le asigna sus sucursales en Hoja de ruta → Configurar." })); v.appendChild(vistaHerr()); return; }
        var mio = ms.filter(function (m) { return m.sup.key === S.yo; })[0];
        if (S.esSup && !S.esDir) {
            if (!mio) { v.appendChild(el("p", { class: "op-vacio", text: "Todavía no estás anotado como supervisor: abrí una vez la Hoja de ruta." })); v.appendChild(vistaHerr()); return; }
            v.appendChild(vistaZona(mio)); v.appendChild(vistaHerr()); return;
        }
        if (!S.sel || !ms.some(function (m) { return m.sup.key === S.sel; })) S.sel = ms.slice().sort(function (a, b) { return (b.zona.length - a.zona.length); })[0].sup.key;
        v.appendChild(vistaComparar(ms));
        v.appendChild(vistaZona(ms.filter(function (m) { return m.sup.key === S.sel; })[0]));
        v.appendChild(vistaHerr());
    }

    /* ---------- arranque ---------- */
    if (PY) $("zn-eyebrow").textContent = "Calistenia Company · Paraguay · Supervisores";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP.", "bad"); return; }
        var r = function (x) { return CMFB.tieneRolPais(x); };
        S.yo = CMFB.usuarioKey(); S.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        S.esDir = r("direccion") || r("administracion"); S.esSup = r("supervision"); S.puedeMetas = r("direccion");
        msg("Cargando…");
        return Promise.all([cargarConfig(), cargarSupervisores(), cargarRegistros()]).then(function () { msg("Leyendo los ingresos de cada sucursal…"); pintar(); return cargarIngresos(); })
            .then(function () { msg(""); pintar(); }, function (e) { msg(errTxt(e), "bad"); });
    });
})();
