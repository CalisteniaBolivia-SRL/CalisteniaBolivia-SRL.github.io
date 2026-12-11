/* =====================================================================================================
   Hoja de ruta de supervisores · pantalla. Bolivia y Paraguay (?pais=paraguay), el mismo módulo; cada país con lo
   suyo en la base (sup_* / py_sup_*).
   - «Mi ruta»: el supervisor ve sus visitas de la semana por día, con «Cómo llegar» y «Marcar visitada» (hora,
     ubicación y nota).
   - «Semana»: todos los supervisores, qué se visitó y qué falta (Dirección, Administración y Supervisión).
   - «Configurar»: supervisores activos y sucursales que entran en la ruta.
   La ruta de cada semana se arma sola la primera vez que alguien la abre (o con «Volver a armar»).
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", L = window.RUTA_LOGICA;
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
    function hoyLocal() { return new Intl.DateTimeFormat("en-CA", { timeZone: PY ? "America/Asuncion" : "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    function fechaCorta(iso) { var d = new Date(String(iso).slice(0, 10) + "T12:00:00"); return isNaN(d) ? "" : d.toLocaleDateString(PY ? "es-PY" : "es-BO", { day: "numeric", month: "short" }); }
    function hora(iso) { var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString(PY ? "es-PY" : "es-BO", { hour: "2-digit", minute: "2-digit" }); }

    /* Semana que se muestra: la actual; el domingo ya se muestra la que empieza el lunes. */
    function semanaActual() { var h = hoyLocal(), l = L.lunes(h); return new Date(h + "T12:00:00Z").getUTCDay() === 0 ? L.fechaDia(l, 7) : l; }
    var M = { yo: "", nombre: "", esSup: false, esDir: false, vista: "mi", semana: semanaActual(), config: null, supervisores: [], ruta: null, visitas: [], num: null, propuestas: [] };
    function cfg(k, def) { return M.config && M.config[k] != null ? M.config[k] : def; }
    function asignacion() { return cfg("asignacion", {}) || {}; }
    /* Turnos: cada supervisor tiene turno mañana, tarde o completo; con plan por día, los dos ven todas las sucursales. */
    function planDias() { return cfg("plan", {}) || {}; }
    function modoPlan() { return L.hayPlan(planDias()); }
    function turnoDe(key) { return (cfg("turnos", {}) || {})[key] || ""; }
    function horario(key) { return L.horarioTurno(turnoDe(key), M.config || {}); }
    function nombreTurno(key) { var t = turnoDe(key); return t && L.TURNOS[t] ? L.TURNOS[t].nombre : ""; }
    function norm(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim(); }

    /* ---------- datos ---------- */
    function paradasARuta(doc) {
        if (!doc || !doc.paradas) return null;
        var por = {};
        (doc.supervisores || []).forEach(function (s) { por[s.key] = { supervisor: s, dias: L.DIAS.map(function () { return []; }) }; });
        doc.paradas.slice().sort(function (a, b) { return a.dia - b.dia || a.orden - b.orden; }).forEach(function (p) {
            if (!por[p.key_supervisor]) por[p.key_supervisor] = { supervisor: { key: p.key_supervisor, nombre: p.supervisor }, dias: L.DIAS.map(function () { return []; }) };
            por[p.key_supervisor].dias[p.dia].push({ key: p.key_sucursal, nombre: p.sucursal, lat: p.lat, lon: p.lon, direccion: p.direccion, mapa: p.mapa || "" });
        });
        return Object.keys(por).map(function (k) { return por[k]; });
    }
    /* Maestro de ubicaciones: lo que Dirección configura en el Mapa del grupo (ub_sedes) manda sobre la ubicación y la dirección
       de cada sucursal; en Paraguay, además, sus lugares entran solos como sucursales. */
    function normN(t) { return String(t || "").trim().toLowerCase(); }
    function aplicarMaestro(lugares) {
        if (!M.config || !lugares || !lugares.length) return;
        var l = M.config.sucursales = M.config.sucursales || [], usados = {};
        l.forEach(function (s) {
            var m = lugares.filter(function (x) { return [normN(s.nombre_erp), normN(s.nombre)].indexOf(normN(x.ref)) >= 0 || normN(x.nombre) === normN(s.nombre) || normN(x.nombre) === normN(s.nombre_erp); })[0];
            if (!m || !isFinite(m.lat) || !isFinite(m.lon)) return;
            usados[normN(m.nombre)] = 1; s.lat = m.lat; s.lon = m.lon; if (m.direccion) s.direccion = m.direccion; s.maestro = true;
        });
        if (PY) lugares.forEach(function (m) {
            if (usados[normN(m.nombre)] || !isFinite(m.lat) || !isFinite(m.lon)) return;
            l.push({ key: "mapa-" + normN(m.nombre).replace(/[^a-z0-9]+/g, "-"), nombre: m.nombre, lat: m.lat, lon: m.lon, direccion: m.direccion || "", activa: true, maestro: true });
        });
    }
    function cargarMaestro() {
        return firebase.firestore().collection("ub_sedes").doc(PY ? "paraguay" : "bolivia").get().then(function (d) { aplicarMaestro(d.exists ? d.data().lugares : []); }, function () {});
    }
    function cargarConfig() {
        return cargarConfigBase().then(cargarMaestro);
    }
    function cargarConfigBase() {
        return col("sup_config").doc("general").get().then(function (d) {
            M.config = d.exists ? d.data() : null;
            if (M.config || PY) return;
            return sucursalesSistema().then(function (l) {
                if (!l.length) return;
                M.config = { sucursales: l, fecha_mod: ahora(), por: M.nombre };
                if (M.esDir || M.esSup) return col("sup_config").doc("general").set(M.config).catch(function () {});
            });
        });
    }
    /* Bolivia: sucursales del sistema (gimnasios abiertos en la app); entran por defecto las que vendieron en los últimos 60 días. */
    function sucursalesSistema() {
        if (!window.CM || !CM.llamar) return Promise.resolve([]);
        var parse = function (r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } return r || {}; };
        var hasta = hoyLocal(), desde = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
        return Promise.all([CM.llamar("listar_sucursales", {}).then(parse), CM.llamar("reporte_ventas", { desde: desde, hasta: hasta, agrupar_por: "sucursal" }).then(parse).catch(function () { return {}; })]).then(function (a) {
            var vendieron = {}; ((a[1] && a[1].filas) || []).forEach(function (f) { if (Number(f.total) > 0) vendieron[String(f.grupo || "").trim().toLowerCase()] = 1; });
            var hay = Object.keys(vendieron).length > 0;
            return ((a[0] && (a[0].result || a[0].filas)) || []).filter(function (s) { return !s.tipo_tienda && s.estado_app !== 0 && !/oficina/i.test(s.descripcion || ""); }).map(function (s) {
                var n = String(s.descripcion || "").trim();
                return { key: s.key, nombre: n, lat: s.latitude, lon: s.longitude, direccion: s.direccion || "", activa: hay ? !!vendieron[n.toLowerCase()] : true };
            }).sort(function (x, y) { return x.nombre.localeCompare(y.nombre); });
        }).catch(function () { return []; });
    }
    function cargarSupervisores() {
        return col("sup_supervisor").get().then(function (q) {
            M.supervisores = q.docs.map(function (d) { return Object.assign({ key: d.id }, d.data()); }).sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });
            /* Cada supervisor queda anotado solo la primera vez que abre la Hoja de ruta. */
            if (M.esSup && !M.supervisores.some(function (s) { return s.key === M.yo; })) {
                var yo = { nombre: M.nombre || "Supervisor", activo: true, fecha_on: ahora() };
                return col("sup_supervisor").doc(M.yo).set(yo).then(function () { M.supervisores.push(Object.assign({ key: M.yo }, yo)); M.nuevo = true; }, function () {});
            }
        });
    }
    function cargarSemana() {
        return Promise.all([col("sup_ruta").doc(M.semana).get(), col("sup_visita").where("semana", "==", M.semana).get()]).then(function (a) {
            M.rutaDoc = a[0].exists ? a[0].data() : null; M.ruta = paradasARuta(M.rutaDoc);
            M.visitas = a[1].docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
        });
    }
    function activosSup() { return M.supervisores.filter(function (s) { return s.activo !== false; }); }
    function activasSuc() { return ((M.config && M.config.sucursales) || []).filter(function (s) { return s.activa !== false; }); }
    /* Arma (o vuelve a armar) la ruta de la semana con los supervisores y sucursales activos. */
    function armar() {
        var sups = activosSup(), sucs = activasSuc();
        if (!sups.length) return Promise.reject(new Error("Todavía no hay supervisores: cada supervisor queda anotado al abrir la Hoja de ruta con su usuario del ERP."));
        if (!sucs.length) return Promise.reject(new Error("No hay sucursales activas para la ruta: revisalas en «Configurar»."));
        /* Si se arma durante la semana en curso, se reparte desde hoy hasta el sábado (no en días que ya pasaron). */
        var desde = 0;
        if (M.semana === L.lunes(hoyLocal())) { for (var k = 0; k < L.DIAS.length; k++) if (L.fechaDia(M.semana, k) === hoyLocal()) desde = k; }
        if (modoPlan()) {
            var rp = L.armarPlan(sucs, sups.map(function (s) { return { key: s.key, nombre: s.nombre }; }), planDias()), pp = [];
            rp.forEach(function (x) { x.dias.forEach(function (d, i) { d.forEach(function (s, j) { pp.push({ dia: i, orden: j, key_supervisor: x.supervisor.key, supervisor: x.supervisor.nombre, key_sucursal: s.key, sucursal: s.nombre, lat: s.lat == null ? null : Number(s.lat), lon: s.lon == null ? null : Number(s.lon), direccion: s.direccion || "", mapa: s.mapa || "" }); }); }); });
            var dp = { semana: M.semana, supervisores: rp.map(function (x) { return x.supervisor; }), paradas: pp, armada_por: M.nombre, fecha_on: ahora(), por_plan: true };
            return col("sup_ruta").doc(M.semana).set(dp).then(function () { M.rutaDoc = dp; M.ruta = paradasARuta(dp); });
        }
        var as = asignacion(), fijo = sucs.some(function (s) { return as[s.key] && sups.some(function (u) { return u.key === as[s.key]; }); });
        var pesos = {}; if (M.num && M.num.activos) sucs.forEach(function (s) { pesos[s.key] = M.num.activos[norm(s.nombre_erp || s.nombre)] || 0; });
        var r = fijo ? L.armarFijo(sucs, sups.filter(function (u) { return sucs.some(function (s) { return as[s.key] === u.key; }); }).map(function (s) { return { key: s.key, nombre: s.nombre }; }), as, { desde: desde, visitasPorDia: cfg("visitas_por_dia", 2), pesos: pesos })
            : L.armar(sucs, sups.map(function (s) { return { key: s.key, nombre: s.nombre }; }), L.DIAS.length - desde), paradas = [];
        if (fijo) desde = 0;   // armarFijo ya deja libres los días que pasaron
        r.forEach(function (x) { x.dias.forEach(function (d, i) { d.forEach(function (s, j) { paradas.push({ dia: i + desde, orden: j, key_supervisor: x.supervisor.key, supervisor: x.supervisor.nombre, key_sucursal: s.key, sucursal: s.nombre, lat: s.lat == null ? null : Number(s.lat), lon: s.lon == null ? null : Number(s.lon), direccion: s.direccion || "", mapa: s.mapa || "" }); }); }); });
        var doc = { semana: M.semana, supervisores: r.map(function (x) { return x.supervisor; }), paradas: paradas, armada_por: M.nombre, fecha_on: ahora() };
        return col("sup_ruta").doc(M.semana).set(doc).then(function () { M.rutaDoc = doc; M.ruta = paradasARuta(doc); });
    }
    /* Se arma sola: si la semana no tiene ruta, o si entró un supervisor nuevo y todavía no hay visitas. */
    function asegurarRuta() {
        if (!(M.esSup || M.esDir) || M.semana < semanaActual()) return Promise.resolve();
        var faltaSup = M.ruta && activosSup().some(function (s) { return !M.ruta.some(function (r) { return r.supervisor.key === s.key; }); });
        if (!M.ruta || (faltaSup && !M.visitas.length)) return armar().catch(function (e) { msg(e.message, "warn"); });
        return Promise.resolve();
    }

    /* ---------- marcar visitada ---------- */
    function marcar(s, diaIdx) {
        var nota = prompt("Visita a " + s.nombre + ". ¿Algo para anotar? (opcional)", "");
        if (nota === null) return;
        msg("Guardando la visita…");
        var guardar = function (pos) {
            var d = { semana: M.semana, dia: diaIdx, key_sucursal: s.key, sucursal: s.nombre, key_supervisor: M.yo, supervisor: M.nombre, fecha: ahora(), nota: String(nota).slice(0, 300) };
            if (pos) { d.lat = pos.coords.latitude; d.lon = pos.coords.longitude; if (s.lat != null) d.dist_m = Math.round(L.km({ lat: d.lat, lon: d.lon }, s) * 1000); }
            return col("sup_visita").doc(M.semana + "_" + diaIdx + "_" + s.key + "_" + M.yo).set(d).then(function () {
                M.visitas = M.visitas.filter(function (v) { return !(v.key_sucursal === s.key && v.dia === diaIdx && (!v.key_supervisor || v.key_supervisor === M.yo)); }).concat([d]);
                msg("Visita a " + s.nombre + " registrada" + (d.dist_m != null ? (d.dist_m > 500 ? " (ojo: a " + Math.round(d.dist_m / 100) / 10 + " km de la sucursal)" : " en la sucursal") : "") + ".", "ok"); pintar();
            }, function (e) { msg(errTxt(e), "bad"); });
        };
        if (navigator.geolocation) navigator.geolocation.getCurrentPosition(guardar, function () { guardar(null); }, { timeout: 8000, maximumAge: 60000, enableHighAccuracy: true });
        else guardar(null);
    }

    /* ---------- vistas ---------- */
    function visitaDe(key, dia, sup) { return M.visitas.filter(function (v) { return v.key_sucursal === key && (dia == null || v.dia == null || v.dia === dia) && (!sup || !v.key_supervisor || v.key_supervisor === sup); })[0]; }
    function tarjetaDia(dia, i, propio, sup) {
        var fecha = L.fechaDia(M.semana, i), hoy = fecha === hoyLocal();
        var c = el("article", { class: "op-card rt-dia" + (hoy ? " is-hoy" : "") }, [el("h3", {}, [L.DIAS[i] + (hoy ? " · hoy" : ""), el("small", { text: fechaCorta(fecha) })])]);
        if (!dia.length) { c.appendChild(el("p", { class: "op-muted", text: "Sin visitas." })); return c; }
        var mapa = L.linkMapa(dia);
        if (mapa && dia.length > 1) c.appendChild(el("a", { class: "op-btn", href: mapa, target: "_blank", rel: "noopener", text: "Ruta del día en Maps" }));
        var hor = horario(sup), ag = L.agenda(dia, { inicio: hor.inicio, horas: hor.horas });
        if (turnoDe(sup)) c.appendChild(el("p", { class: "op-muted", text: "Turno " + hor.nombre.toLowerCase() + " · desde las " + hor.inicio }));
        dia.forEach(function (s, j) {
            var v = visitaDe(s.key, i, sup), a = ag[j];
            c.appendChild(el("div", { class: "rt-parada" }, [
                el("b", { text: (a ? a.llega + "–" + a.sale + " · " : "") + s.nombre }),
                a && a.traslado ? el("p", { class: "op-muted", text: "Traslado estimado: " + a.traslado + " min" }) : null,
                propio && a ? el("details", { class: "rt-tareas" }, [el("summary", { text: "Qué hacer en la visita (" + Math.round(a.minutos / 60 * 10) / 10 + " h)" }),
                    el("ul", {}, L.tareas(a.minutos).map(function (t) { return el("li", {}, [t.min + " min · ", t.link ? el("a", { href: t.link + (PY ? "?pais=paraguay" : ""), text: t.texto }) : t.texto]); }))]) : null,
                s.direccion ? el("p", { class: "op-muted", text: s.direccion }) : null,
                v ? el("span", { class: "rt-ok", text: "✓ Visitada " + fechaCorta(v.fecha) + " " + hora(v.fecha) + (v.supervisor && v.key_supervisor !== M.yo ? " · " + v.supervisor : "") + (v.nota ? " · " + v.nota : "") }) : null,
                el("div", { class: "op-acc" }, [
                    el("a", { class: "op-btn", href: L.linkSucursal(s), target: "_blank", rel: "noopener", text: "Cómo llegar" }),
                    propio && M.esSup && !v ? el("button", { type: "button", class: "op-btn is-fuerte", text: "Marcar visitada", onclick: function () { marcar(s, i); } }) : null
                ])
            ]));
        });
        if (propio && ag.cierre && dia.length) c.appendChild(el("p", { class: "op-muted", text: ag.cierre.desde + "–" + ag.cierre.hasta + " · Reporte del día y seguimiento de metas" }));
        return c;
    }
    function vistaMia() {
        var w = el("div");
        var mia = (M.ruta || []).filter(function (r) { return r.supervisor.key === M.yo; })[0];
        if (!mia) { w.appendChild(el("p", { class: "op-vacio", text: M.ruta ? "Esta semana no tenés visitas asignadas." : "Todavía no hay ruta para esta semana." })); return w; }
        var a = L.avance([mia], M.visitas);
        w.appendChild(el("p", { class: "op-muted", text: (nombreTurno(M.yo) ? "Turno " + nombreTurno(M.yo).toLowerCase() + ". " : "") + a.hechas + " de " + a.total + " sucursales visitadas esta semana." }));
        w.appendChild(el("div", { class: "rt-barra" }, [el("i", { style: "width:" + a.pct + "%" })]));
        var g = el("div", { class: "rt-dias", style: "margin-top:12px" });
        mia.dias.forEach(function (d, i) { g.appendChild(tarjetaDia(d, i, true, M.yo)); });
        w.insertBefore(mapa(misSucursales(M.yo), mia), w.children[2] || null);
        w.appendChild(g);
        return w;
    }
    /* ---------- sucursales fijas del supervisor ---------- */
    function misSucursales(key) { if (modoPlan()) return activasSuc(); var as = asignacion(); return activasSuc().filter(function (s) { return key ? as[s.key] === key : true; }); }
    /* Mapa (OpenStreetMap): sus sucursales numeradas en el orden del recorrido y la línea que las une. */
    function mapa(sucs, ruta) {
        var caja = el("div", { class: "op-card", style: "margin:12px 0" }, [el("h2", { text: "Mis sucursales en el mapa" })]);
        var conUb = sucs.filter(function (s) { return s.lat != null && s.lon != null; });
        var veces = {}; ((ruta && ruta.dias) || []).forEach(function (d) { d.forEach(function (s) { veces[s.key] = (veces[s.key] || 0) + 1; }); });
        var lista = el("ol", { class: "rt-mapa-lista" }, sucs.map(function (s) { return el("li", {}, [el("b", { text: s.nombre }), " · " + (veces[s.key] || 0) + (veces[s.key] === 1 ? " visita" : " visitas") + " esta semana · ", el("a", { href: L.linkSucursal(s), target: "_blank", rel: "noopener", text: "Cómo llegar" })]); }));
        if (!window.L || !window.L.map || !conUb.length) { caja.appendChild(lista); return caja; }
        var div = el("div", { class: "rt-mapa", role: "img", "aria-label": "Mapa de las sucursales del recorrido" }); caja.appendChild(div); caja.appendChild(lista);
        setTimeout(function () {
            try {
                var LF = window.L, m = LF.map(div, { scrollWheelZoom: false });
                LF.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(m);
                var orden = L.recorrido(conUb, null), pts = [];
                orden.forEach(function (s, i) {
                    var ll = [Number(s.lat), Number(s.lon)]; pts.push(ll);
                    LF.marker(ll, { icon: LF.divIcon({ className: "rt-pin", html: String(i + 1), iconSize: [26, 26] }) }).addTo(m)
                        .bindPopup("<b>" + s.nombre.replace(/</g, "") + "</b><br>" + (veces[s.key] || 0) + " visitas esta semana<br>" + (s.direccion || "").replace(/</g, ""));
                });
                if (pts.length > 1) LF.polyline(pts, { color: "#E30613", weight: 3, opacity: .8, dashArray: "6 6" }).addTo(m);
                m.fitBounds(LF.latLngBounds(pts).pad(0.2));
            } catch (e) { div.remove(); }
        }, 0);
        return caja;
    }

    /* ---------- números de las sucursales: inscripciones, comparativas y metas ---------- */
    function isoMas(iso, dias) { var d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10); }
    function mesMas(iso, meses) { var y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + meses; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + "-" + String(m + 1).padStart(2, "0") + "-01"; }
    function finMes(iso) { var d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0)); return d.toISOString().slice(0, 10); }
    function cargarNumeros() {
        if (M.num || !window.CM || !CM.llamar) return Promise.resolve();
        if (!PY && CM.conSesion && !CM.conSesion()) return Promise.resolve();
        var h = hoyLocal(), ini = h.slice(0, 8) + "01", dia = +h.slice(8, 10);
        var antIni = mesMas(ini, -1), antFin = isoMas(antIni, Math.min(dia, +finMes(antIni).slice(8, 10)) - 1);
        var aIni = mesMas(ini, -12), aFin = isoMas(aIni, Math.min(dia, +finMes(aIni).slice(8, 10)) - 1);
        var t3Ini = mesMas(ini, -3), t3Fin = isoMas(ini, -1), lun = L.lunes(h);
        var parse = function (r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } r = r || {}; return r.result && !r.filas && r.total == null ? r.result : r; };
        var porSuc = function (r) { var o = {}; (parse(r).filas || []).forEach(function (f) { o[norm(f.grupo)] = { ventas: Number(f.ventas) || 0, total: Number(f.total) || 0 }; }); return o; };
        var rep = function (d, hh) { return CM.llamar("reporte_ventas", { desde: d, hasta: hh, agrupar_por: "sucursal" }).then(porSuc, function () { return {}; }); };
        return Promise.all([rep(ini, h), rep(antIni, antFin), rep(aIni, aFin), rep(t3Ini, t3Fin), rep(lun < ini ? lun : lun, h),
            CM.llamar("listar_clientes_activos", { limite: 1 }).then(parse, function () { return {}; })]).then(function (a) {
            var act = {}; (a[5].clientes_por_sucursal || []).forEach(function (x) { act[norm(x.sucursal)] = Number(x.clientes) || 0; });
            M.num = { mes: a[0], ant: a[1], anio: a[2], tres: a[3], semana: a[4], activos: act, fechas: { ini: ini, h: h, antIni: antIni, antFin: antFin, aIni: aIni, aFin: aFin, lun: lun } };
        }).catch(function () {});
    }
    /* En Paraguay hay una sola sucursal: si el nombre no coincide, se toma el total. */
    function de(mapa0, s) { var k = norm(s.nombre_erp || s.nombre); if (mapa0[k]) return mapa0[k]; var ks = Object.keys(mapa0); return PY && ks.length === 1 ? mapa0[ks[0]] : { ventas: 0, total: 0 }; }
    function metaMes(s) { var man = cfg("metas", {}) || {}; if (man[s.key] > 0) return Number(man[s.key]); return L.metaMensual(de(M.num.tres, s).ventas / 3, cfg("crecimiento", 10)); }
    function pct(a, b) { if (!b) return null; return Math.round((a / b - 1) * 100); }
    function varEl(v) { return el("span", { class: v == null ? "op-muted" : v >= 0 ? "rt-ok" : "rt-mal", text: v == null ? "—" : (v >= 0 ? "▲ +" : "▼ ") + v + " %" }); }
    function barra(a, meta) { var p = meta ? Math.min(100, Math.round(a / meta * 100)) : 0; return el("div", { class: "rt-barra" }, [el("i", { style: "width:" + p + "%;background:" + (p >= 100 ? "#6FBF95" : p >= 70 ? "#D9AE5B" : "#E5736B") })]); }
    function vistaNumeros() {
        var w = el("div");
        if (!M.num) { w.appendChild(el("p", { class: "op-vacio", text: PY ? "Leyendo las ventas del ERP…" : "Los números salen del sistema de Calistenia: abrí el centro de mando con la sesión de datos activa." })); return w; }
        var f = M.num.fechas, diasMes = +finMes(f.ini).slice(8, 10), dia = +f.h.slice(8, 10);
        var grupos = M.esSup ? [{ key: M.yo, nombre: M.nombre }] : modoPlan() ? [] : activosSup();
        if (!grupos.length) grupos = [{ key: "", nombre: "Todas las sucursales" }];
        w.appendChild(el("p", { class: "op-muted", text: "Inscripciones (ventas de paquetes) del mes al " + fechaCorta(f.h) + ", comparadas con los mismos días del mes anterior y del año pasado. Meta del mes: el promedio de los últimos 3 meses + " + cfg("crecimiento", 10) + " % (se puede cambiar por sucursal en «Configurar»). Meta de la semana: la parte del mes que le toca." }));
        grupos.forEach(function (g) {
            var sucs = g.key ? misSucursales(g.key) : activasSuc();
            if (!sucs.length) { if (M.esSup) w.appendChild(el("p", { class: "op-vacio", text: "Todavía no tenés sucursales asignadas: las asigna Dirección en «Configurar»." })); return; }
            var tot = { mes: 0, meta: 0, sem: 0, metaSem: 0, ant: 0, anio: 0, act: 0 };
            var filas = sucs.map(function (s) {
                var mes = de(M.num.mes, s).ventas, meta = metaMes(s), sem = de(M.num.semana, s).ventas, metaSem = L.metaSemanal(meta, f.lun), ant = de(M.num.ant, s).ventas, anio = de(M.num.anio, s).ventas, act = M.num.activos[norm(s.nombre_erp || s.nombre)] || 0;
                tot.mes += mes; tot.meta += meta; tot.sem += sem; tot.metaSem += metaSem; tot.ant += ant; tot.anio += anio; tot.act += act;
                var ritmo = Math.round(meta * dia / diasMes);
                return el("tr", {}, [el("td", {}, [el("b", { text: s.nombre })]), el("td", { class: "is-n", text: String(act) }),
                    el("td", {}, [String(sem) + " / " + metaSem, barra(sem, metaSem)]),
                    el("td", {}, [String(mes) + " / " + meta, barra(mes, meta), el("small", { class: "op-muted", text: mes >= ritmo ? "al día" : "faltan " + (ritmo - mes) + " para ir al ritmo" })]),
                    el("td", {}, [varEl(pct(mes, ant))]), el("td", {}, [varEl(pct(mes, anio))]),
                    M.esSup ? el("td", {}, [el("button", { type: "button", class: "op-link", text: "Proponer propaganda", onclick: function () { M.vista = "propuestas"; M.propSuc = s.key; pintar(); } })]) : null]);
            });
            var card = el("section", { class: "op-card", style: "margin-top:12px" }, [el("h2", { text: g.nombre + " · " + sucs.length + (sucs.length === 1 ? " sucursal" : " sucursales") })]);
            card.appendChild(el("div", { class: "op-kpis" }, [
                el("div", { class: "op-kpi " + (tot.sem >= tot.metaSem ? "is-ok" : "is-warn") }, [el("span", { text: "Semana" }), el("b", { text: tot.sem + " / " + tot.metaSem }), el("small", { text: "inscripciones contra la meta semanal" })]),
                el("div", { class: "op-kpi " + (tot.mes >= tot.meta ? "is-ok" : "is-warn") }, [el("span", { text: "Mes" }), el("b", { text: tot.mes + " / " + tot.meta }), el("small", { text: Math.round(tot.meta ? tot.mes / tot.meta * 100 : 0) + " % de la meta · día " + dia + " de " + diasMes })]),
                el("div", { class: "op-kpi" }, [el("span", { text: "Contra el mes anterior" }), el("b", {}, [varEl(pct(tot.mes, tot.ant))]), el("small", { text: "mismos días: " + tot.ant })]),
                el("div", { class: "op-kpi" }, [el("span", { text: "Contra el año pasado" }), el("b", {}, [varEl(pct(tot.mes, tot.anio))]), el("small", { text: "mismo período: " + tot.anio })]),
                el("div", { class: "op-kpi" }, [el("span", { text: "Alumnos con membresía" }), el("b", { text: String(tot.act) }), el("small", { text: "hoy, en sus sucursales" })])
            ]));
            card.appendChild(el("div", { style: "overflow-x:auto" }, [el("table", { class: "rt-tabla" }, [
                el("tr", {}, ["Sucursal", "Alumnos", "Semana / meta", "Mes / meta", "vs. mes anterior", "vs. año pasado"].concat(M.esSup ? [""] : []).map(function (t) { return el("th", { text: t }); }))
            ].concat(filas))]));
            w.appendChild(card);
        });
        return w;
    }

    /* ---------- propuestas de propaganda por sucursal (las aprueba Marketing o Dirección) ---------- */
    function cargarPropuestas() {
        var q = M.esSup ? col("sup_propuesta").where("key_supervisor", "==", M.yo) : col("sup_propuesta");
        return q.get().then(function (r) { M.propuestas = r.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }).sort(function (a, b) { return String(b.fecha_on).localeCompare(String(a.fecha_on)); }); }, function () { M.propuestas = []; });
    }
    var ESTADOS = { propuesta: "Esperando respuesta", aprobada: "Aprobada", rechazada: "No va", hecha: "Hecha" };
    function vistaPropuestas() {
        var w = el("div");
        if (M.esSup) {
            var sucs = misSucursales(M.yo).length ? misSucursales(M.yo) : activasSuc();
            var suc = el("select", { "aria-label": "Sucursal" }, sucs.map(function (s) { return el("option", { value: s.key, text: s.nombre }); })); if (M.propSuc) suc.value = M.propSuc;
            var tit = el("input", { type: "text", maxlength: "120", placeholder: "Ej.: 2x1 para parejas en diciembre" });
            var idea = el("textarea", { rows: "4", maxlength: "1500", placeholder: "Qué propaganda, para quién (barrio, colegio, empresa cercana), dónde se muestra (puerta, redes de la sucursal, volantes) y qué esperás vender" });
            var pres = el("input", { type: "number", min: "0", placeholder: "Presupuesto (opcional)" });
            var b = el("button", { type: "button", class: "op-btn is-fuerte", text: "Enviar a Marketing", onclick: function () {
                var s = sucs.filter(function (x) { return x.key === suc.value; })[0];
                if (!s || tit.value.trim().length < 4 || idea.value.trim().length < 10) { msg("Completá el título y la idea.", "warn"); return; }
                b.disabled = true;
                col("sup_propuesta").add({ key_supervisor: M.yo, supervisor: M.nombre, key_sucursal: s.key, sucursal: s.nombre, titulo: tit.value.trim(), idea: idea.value.trim(), presupuesto: pres.value ? Number(pres.value) : null, estado: "propuesta", fecha_on: ahora() })
                    .then(function () { msg("Propuesta enviada a Marketing.", "ok"); M.propSuc = null; return cargarPropuestas(); }).then(pintar, function (e) { msg(errTxt(e), "bad"); b.disabled = false; });
            } });
            w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Proponer una propaganda para tu sucursal" }), el("div", { class: "rt-form" }, [suc, tit]), idea, el("div", { class: "rt-form" }, [pres, b])]));
        }
        var lista = el("section", { class: "op-card", style: "margin-top:12px" }, [el("h2", { text: M.esSup ? "Mis propuestas" : "Propuestas de los supervisores" })]);
        if (!M.propuestas.length) lista.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay propuestas." }));
        M.propuestas.forEach(function (p) {
            lista.appendChild(el("div", { class: "rt-parada" }, [el("b", { text: p.sucursal + " · " + p.titulo }), el("p", { class: "op-muted", text: p.idea }),
                el("p", { class: "op-muted", text: (M.esSup ? "" : p.supervisor + " · ") + fechaCorta(p.fecha_on) + (p.presupuesto ? " · presupuesto " + p.presupuesto : "") + " · " + (ESTADOS[p.estado] || p.estado) + (p.respuesta ? " · " + p.respuesta : "") })]));
        });
        w.appendChild(lista);
        return w;
    }
    function vistaSemana() {
        var w = el("div");
        if (!M.ruta) { w.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay ruta para esta semana." })); }
        else {
            var a = L.avance(M.ruta, M.visitas);
            w.appendChild(el("div", { class: "op-kpis" }, [
                el("div", { class: "op-kpi" + (a.pct >= 100 ? " is-ok" : "") }, [el("span", { text: "Visitadas" }), el("b", { text: a.hechas + " / " + a.total }), el("small", { text: a.pct + " %" })])
            ].concat(a.porSupervisor.map(function (p) { return el("div", { class: "op-kpi" }, [el("span", { text: p.supervisor.nombre }), el("b", { text: p.hechas + " / " + p.total })]); }))));
            var t = el("table", { class: "rt-tabla" }), h = el("tr", {}, [el("th", { text: "Supervisor" })].concat(L.DIAS.map(function (d, i) { return el("th", { text: d.slice(0, 3) + " " + fechaCorta(L.fechaDia(M.semana, i)) }); })));
            t.appendChild(h);
            M.ruta.forEach(function (r) {
                t.appendChild(el("tr", {}, [el("td", {}, [el("b", { text: r.supervisor.nombre }), nombreTurno(r.supervisor.key) ? el("small", { class: "op-muted", style: "display:block", text: "Turno " + nombreTurno(r.supervisor.key).toLowerCase() }) : null])].concat(r.dias.map(function (d, di) {
                    return el("td", {}, d.map(function (s) { var v = visitaDe(s.key, di, r.supervisor.key); return el("div", { class: v ? "rt-ok" : "", text: (v ? "✓ " : "· ") + s.nombre + (v ? " " + hora(v.fecha) : "") }); }));
                }))));
            });
            w.appendChild(el("div", { class: "lg-tablewrap", style: "overflow-x:auto;margin-top:12px" }, [t]));
            var lejos = M.visitas.filter(function (v) { return v.dist_m > 500; });
            if (lejos.length) w.appendChild(el("p", { class: "op-msg is-warn", text: "Marcadas lejos de la sucursal: " + lejos.map(function (v) { return v.sucursal + " (" + Math.round(v.dist_m / 100) / 10 + " km, " + v.supervisor + ")"; }).join(", ") + "." }));
        }
        if (M.esDir || M.esSup) w.appendChild(el("div", { class: "op-acc", style: "margin-top:12px" }, [el("button", { type: "button", class: "op-btn", text: M.ruta ? "Volver a armar la ruta" : "Armar la ruta", onclick: function () {
            if (M.ruta && M.visitas.length && !confirm("Ya hay visitas marcadas esta semana. ¿Volver a repartir igual? Las visitas hechas quedan registradas.")) return;
            msg("Armando…"); armar().then(function () { msg("Ruta armada.", "ok"); pintar(); }, function (e) { msg(errTxt(e), "bad"); });
        } })]));
        return w;
    }
    function vistaConfig() {
        var w = el("div");
        var cs = el("section", { class: "op-card" }, [el("h2", { text: "Supervisores" }), el("p", { class: "op-muted", text: "Cada supervisor queda anotado al abrir la Hoja de ruta con su usuario del ERP (permiso Supervisión). Desmarcá a quien no deba recibir visitas (vacaciones, licencia) y volvé a armar la ruta." })]);
        if (!M.supervisores.length) cs.appendChild(el("p", { class: "op-vacio", text: "Todavía no entró ningún supervisor." }));
        M.supervisores.forEach(function (s) {
            var i = el("input", { type: "checkbox" }); i.checked = s.activo !== false; i.disabled = !M.esDir && s.key !== M.yo;
            i.addEventListener("change", function () { col("sup_supervisor").doc(s.key).update({ activo: i.checked }).then(function () { s.activo = i.checked; msg("Guardado. Tocá «Volver a armar la ruta» en «Semana» para aplicarlo.", "ok"); }, function (e) { i.checked = !i.checked; msg(errTxt(e), "bad"); }); });
            cs.appendChild(el("label", { class: "rt-chk" }, [i, s.nombre]));
        });
        w.appendChild(cs);
        var ss = el("section", { class: "op-card", style: "margin-top:12px" }, [el("h2", { text: "Sucursales en la ruta" }), el("p", { class: "op-muted", text: (PY ? "Agregá cada sucursal con su dirección (y, si querés, el punto de Google Maps)." : "Salen del sistema; vienen marcadas las que vendieron en los últimos 60 días. Desmarcá las cerradas.") + " Con «Editar» cambiás el nombre, la dirección o la ubicación; después tocá «Volver a armar la ruta» en «Semana»." })]);
        var lista = (M.config && M.config.sucursales) || [];
        var guardarCfg = function () { M.config = M.config || {}; M.config.sucursales = lista; M.config.fecha_mod = ahora(); M.config.por = M.nombre; return col("sup_config").doc("general").set(M.config).then(function () { msg("Guardado. Tocá «Volver a armar la ruta» en «Semana» para aplicarlo.", "ok"); }, function (e) { msg(errTxt(e), "bad"); }); };
        var puede = M.esDir || M.esSup;
        lista.forEach(function (s, idx) {
            var i = el("input", { type: "checkbox", "aria-label": "En la ruta: " + s.nombre }); i.checked = s.activa !== false; i.disabled = !puede;
            i.addEventListener("change", function () { s.activa = i.checked; guardarCfg(); });
            var fila = el("div", { class: "rt-chk rt-suc" }, [el("label", { class: "rt-suc-n" }, [i, el("span", {}, [el("b", { text: s.nombre }), el("small", { text: (s.direccion ? s.direccion : "Sin dirección") + (s.lat != null ? " · en el mapa" : s.mapa ? " · con link, sin punto en el mapa" : " · sin ubicación") })])])]);
            if (puede) fila.appendChild(el("button", { type: "button", class: "op-btn rt-ed", text: "Editar", "aria-label": "Editar " + s.nombre, onclick: function () { editarSuc(fila, s, idx); } }));
            ss.appendChild(fila);
        });
        /* Editar una sucursal: nombre, dirección y ubicación. La clave no cambia, así sigue con su supervisor, su meta y sus números. */
        function editarSuc(fila, s, idx) {
            var n = el("input", { type: "text", maxlength: "60", value: s.nombre, "aria-label": "Nombre" });
            var dir = el("input", { type: "text", maxlength: "120", value: s.direccion || "", placeholder: "Dirección", "aria-label": "Dirección" });
            var ub = el("input", { type: "text", maxlength: "300", value: s.lat != null && s.lon != null ? s.lat + ", " + s.lon : (s.mapa || ""), placeholder: s.maestro ? "Se configura en el Mapa del grupo (Vista general)" : "Link de Google Maps o «-17.78, -63.18»", "aria-label": "Ubicación", disabled: s.maestro ? "disabled" : null });
            var form = el("div", { class: "rt-form rt-edit" }, [el("label", { class: "op-campo" }, ["Nombre", n]), el("label", { class: "op-campo" }, ["Dirección", dir]), el("label", { class: "op-campo", style: "grid-column:1/-1" }, ["Ubicación (link de Google Maps o coordenadas; vacío = sin ubicación)", ub])]);
            var acc = el("div", { class: "op-acc", style: "grid-column:1/-1" }, [
                el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar", onclick: function () {
                    var nom = n.value.trim(); if (nom.length < 3) { msg("Escribí el nombre de la sucursal.", "warn"); return; }
                    var u = ub.value.trim(), c = ubicacion(u);
                    if (u && !c && !esLink(u)) { msg("No entiendo esa ubicación: pegá el link de Google Maps o las coordenadas «-17.78, -63.18».", "warn"); return; }
                    if (nom !== s.nombre && !/^manual-/.test(s.key) && !s.nombre_erp) s.nombre_erp = s.nombre;
                    s.nombre = nom; s.direccion = dir.value.trim(); if (!s.maestro) { s.lat = c ? c[0] : null; s.lon = c ? c[1] : null; s.mapa = esLink(u) ? u : ""; }
                    guardarCfg().then(function () { pintar(); if (u && !c) msg(AYUDA_UB, "warn"); });
                } }),
                el("button", { type: "button", class: "op-btn", text: "Cancelar", onclick: pintar }),
                /^manual-/.test(s.key) ? el("button", { type: "button", class: "op-btn", text: "Quitar de la lista", onclick: function () {
                    if (!confirm("¿Quitar «" + s.nombre + "» de la lista de sucursales?")) return;
                    lista.splice(idx, 1); guardarCfg().then(pintar);
                } }) : null]);
            form.appendChild(acc);
            fila.parentNode.replaceChild(form, fila); n.focus();
        }
        if (!lista.length) ss.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay sucursales." }));
        if (M.esDir || M.esSup) {
            var n = el("input", { type: "text", maxlength: "60", placeholder: "Nombre" }), dir = el("input", { type: "text", maxlength: "120", placeholder: "Dirección" }), ub = el("input", { type: "text", maxlength: "300", placeholder: "Link de Google Maps o «-25.28, -57.63» (opcional)" });
            var agregar = el("button", { type: "button", class: "op-btn", text: "Agregar sucursal", onclick: function () {
                var nom = n.value.trim(); if (nom.length < 3) { msg("Escribí el nombre de la sucursal.", "warn"); return; }
                var u = ub.value.trim(), m = ubicacion(u); if (u && !m && !esLink(u)) { msg("No entiendo esa ubicación: pegá el link de Google Maps o las coordenadas «-17.78, -63.18».", "warn"); return; }
                m = m ? [null, m[0], m[1]] : null;
                lista.push({ key: "manual-" + nom.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), nombre: nom, direccion: dir.value.trim(), lat: m ? Number(m[1]) : null, lon: m ? Number(m[2]) : null, mapa: esLink(u) ? u : "", activa: true });
                guardarCfg().then(function () { pintar(); if (u && !m) msg(AYUDA_UB, "warn"); });
            } });
            ss.appendChild(el("div", { class: "rt-form", style: "margin-top:10px" }, [n, dir, ub, agregar]));
        }
        w.appendChild(ss);
        if (M.esDir && lista.length) w.appendChild(configTurnos(lista));
        if (M.esDir && lista.length) w.appendChild(configAsignacion(lista));
        return w;
    }
    /* Coordenadas desde «-17.78, -63.18» o un link de Google Maps (@lat,lon · !3dlat!4dlon · q=lat,lon). */
    function ubicacion(t) {
        t = String(t || ""); try { t = decodeURIComponent(t); } catch (e) {}
        var m = /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(t) || /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.exec(t) || /[?&](?:q|ll|query|destination|center)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(t) || /(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/.exec(t);
        if (!m) return null; var la = Number(m[1]), lo = Number(m[2]);
        return Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? [la, lo] : null;
    }
    function esLink(t) { return /^https?:\/\/[^\s]+$/i.test(String(t || "").trim()); }
    var AYUDA_UB = "Ese link no trae la ubicación (pasa con los links cortos «maps.app.goo.gl»). Lo guardé igual: «Cómo llegar» abre ese link. Para que salga en el mapa, en Google Maps mantené apretado el punto de la sucursal, copiá los números que aparecen (ej. -17.78, -63.18) y pegalos acá.";
    /* Dirección: turno de cada supervisor y qué sucursales visita cada uno, cada día. Los dos ven todas las sucursales. */
    function configTurnos(lista) {
        var sups = activosSup(), sucs = lista.filter(function (s) { return s.activa !== false; });
        var c = el("section", { class: "op-card", style: "margin-top:12px" }, [el("h2", { text: "Turnos y plan por día" }),
            el("p", { class: "op-muted", text: "Elegí el turno de cada supervisor y marcá, en cada día, a qué sucursales va cada uno. Los dos ven todas las sucursales y sus números. Si marcás el plan, la ruta de cada semana sale de acá (en vez del reparto por zonas de abajo)." })]);
        if (!sups.length) { c.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay supervisores: aparecen al abrir la Hoja de ruta con su usuario." })); return c; }
        var turnos = Object.assign({}, cfg("turnos", {}) || {}), plan = JSON.parse(JSON.stringify(planDias())), th = JSON.parse(JSON.stringify(cfg("turno_horas", {}) || {}));
        var ordenT = { manana: 0, tarde: 1 }; sups = sups.slice().sort(function (x, y) { return (ordenT[turnos[x.key]] != null ? ordenT[turnos[x.key]] : 2) - (ordenT[turnos[y.key]] != null ? ordenT[turnos[y.key]] : 2); });
        /* Turno de cada supervisor */
        var filaT = el("div", { class: "rt-form" });
        sups.forEach(function (u) {
            var sel = el("select", { "aria-label": "Turno de " + u.nombre }, [["", "Sin turno (completo)"], ["manana", "Mañana"], ["tarde", "Tarde"]].map(function (o) { return el("option", { value: o[0], text: o[1] }); }));
            sel.value = turnos[u.key] || ""; sel.addEventListener("change", function () { if (sel.value) turnos[u.key] = sel.value; else delete turnos[u.key]; pintarGrilla(); });
            filaT.appendChild(el("label", { class: "op-campo" }, [u.nombre, sel]));
        });
        c.appendChild(filaT);
        /* Horario de cada turno */
        var hor = {};
        var filaH = el("div", { class: "rt-form", style: "margin-top:8px" });
        ["manana", "tarde"].forEach(function (t) {
            var h = L.horarioTurno(t, M.config || {});
            hor[t] = { ini: el("input", { type: "time", value: h.inicio, "aria-label": "Entrada turno " + h.nombre }), hs: el("input", { type: "number", min: "2", max: "10", value: String(h.horas), "aria-label": "Horas turno " + h.nombre }) };
            filaH.appendChild(el("label", { class: "op-campo" }, ["Turno " + h.nombre.toLowerCase() + ": entrada", hor[t].ini]));
            filaH.appendChild(el("label", { class: "op-campo" }, ["Horas del turno " + h.nombre.toLowerCase(), hor[t].hs]));
        });
        c.appendChild(filaH);
        /* Grilla: sucursal × día, un botón por supervisor */
        var grilla = el("div", { style: "overflow-x:auto;margin-top:12px" }), resumen = el("p", { class: "op-muted" });
        function sigla(u) { var t = turnos[u.key]; var mismos = sups.filter(function (x) { return turnos[x.key] && turnos[x.key] === t; }).length > 1; return t && !mismos ? (t === "manana" ? "M" : "T") : u.nombre.trim().charAt(0).toUpperCase(); }
        function etiqueta(u) { return u.nombre.split(" ")[0] + (turnos[u.key] ? " (" + L.TURNOS[turnos[u.key]].nombre.toLowerCase() + ")" : ""); }
        function pintarGrilla() {
            grilla.textContent = "";
            var t = el("table", { class: "rt-tabla rt-plan" }, [el("tr", {}, [el("th", { text: "Sucursal" })].concat(L.DIAS.map(function (d) { return el("th", { text: d.slice(0, 3) }); })))]);
            sucs.forEach(function (s) {
                t.appendChild(el("tr", {}, [el("td", {}, [el("b", { text: s.nombre })])].concat(L.DIAS.map(function (dn, d) {
                    return el("td", {}, sups.map(function (u) {
                        var on = ((plan[s.key] || {})[String(d)] || []).indexOf(u.key) >= 0;
                        return el("button", { type: "button", class: "rt-pl" + (on ? " is-on" : ""), "aria-pressed": on ? "true" : "false", title: etiqueta(u), "aria-label": s.nombre + " · " + dn + " · " + etiqueta(u), text: sigla(u), onclick: function () {
                            var p = plan[s.key] = plan[s.key] || {}, l = p[String(d)] = (p[String(d)] || []).filter(function (k) { return k !== u.key; });
                            if (!on) l.push(u.key);
                            if (!l.length) delete p[String(d)]; if (!Object.keys(p).length) delete plan[s.key];
                            pintarGrilla();
                        } });
                    }));
                }))));
            });
            t.appendChild(el("tr", {}, [el("td", { class: "op-muted", text: "Visitas" })].concat(L.DIAS.map(function (dn, d) {
                return el("td", { class: "op-muted" }, sups.map(function (u) { var n = sucs.filter(function (s) { return ((plan[s.key] || {})[String(d)] || []).indexOf(u.key) >= 0; }).length; return el("div", { text: sigla(u) + ": " + n }); }));
            }))));
            grilla.appendChild(t);
            resumen.textContent = sups.map(function (u) { return etiqueta(u) + " = " + sigla(u) + " · " + sucs.reduce(function (a, s) { return a + Object.keys(plan[s.key] || {}).filter(function (d) { return plan[s.key][d].indexOf(u.key) >= 0; }).length; }, 0) + " visitas en la semana"; }).join("  ·  ");
        }
        pintarGrilla(); c.appendChild(resumen); c.appendChild(grilla);
        function guardar(ev, borrar) {
            ev.target.disabled = true;
            ["manana", "tarde"].forEach(function (t) { th[t] = { inicio: hor[t].ini.value || L.TURNOS[t].inicio, horas: Math.max(2, Math.min(10, Number(hor[t].hs.value) || L.TURNOS[t].horas)) }; });
            M.config = Object.assign({}, M.config || {}, { turnos: turnos, turno_horas: th, plan: borrar ? {} : plan, fecha_mod: ahora(), por: M.nombre });
            col("sup_config").doc("general").set(M.config).then(function () { return armar(); }).then(function () { msg(borrar ? "Plan borrado: la ruta vuelve al reparto por sucursales de cada supervisor." : "Guardado. La ruta de esta semana ya sigue el plan por día.", "ok"); pintar(); }, function (e) { msg(errTxt(e), "bad"); ev.target.disabled = false; });
        }
        c.appendChild(el("div", { class: "op-acc", style: "margin-top:10px" }, [
            el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar y volver a armar la ruta", onclick: function (ev) { guardar(ev, false); } }),
            modoPlan() ? el("button", { type: "button", class: "op-btn", text: "Borrar el plan", onclick: function (ev) { if (confirm("¿Borrar el plan por día? La ruta vuelve al reparto de abajo.")) guardar(ev, true); } }) : null]));
        return c;
    }
    /* Dirección: qué sucursales tiene cada supervisor, la jornada y las metas. */
    function configAsignacion(lista) {
        var sups = activosSup(), as = Object.assign({}, asignacion());
        var c = el("section", { class: "op-card", style: "margin-top:12px" }, [el("h2", { text: "Sucursales de cada supervisor" }),
            el("p", { class: "op-muted", text: modoPlan() ? "Ahora manda el «Plan por día» de arriba: este reparto se usa solo si borrás el plan. Las metas y el crecimiento sí se usan siempre." : "Cada supervisor recorre solo sus sucursales, toda la semana; las que tienen más alumnos se visitan más veces. Sin asignar, la ruta reparte todas entre todos." })]);
        if (!sups.length) { c.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay supervisores: aparecen al abrir la Hoja de ruta con su usuario." })); return c; }
        var tam = el("input", { type: "text", value: sups.length === 2 ? "5, 6" : "", placeholder: "Ej.: 5, 6", style: "width:90px" });
        c.appendChild(el("div", { class: "op-acc" }, [el("span", { class: "op-muted", text: "Cantidad para " + sups.map(function (s) { return s.nombre.split(" ")[0]; }).join(", ") + ":" }), tam,
            el("button", { type: "button", class: "op-btn", text: "Proponer reparto por zonas", onclick: function () {
                var t = tam.value.split(/[,; ]+/).filter(Boolean).map(Number);
                as = L.proponerReparto(lista.filter(function (s) { return s.activa !== false; }), sups.map(function (s) { return { key: s.key, nombre: s.nombre }; }), t.length === sups.length ? t : null);
                pintarSel(); msg("Reparto propuesto: revisalo y tocá «Guardar».", "ok");
            } })]));
        var tabla = el("div");
        function pintarSel() {
            tabla.textContent = "";
            lista.filter(function (s) { return s.activa !== false; }).forEach(function (s) {
                var sel = el("select", { "aria-label": "Supervisor de " + s.nombre }, [el("option", { value: "", text: "Sin asignar" })].concat(sups.map(function (u) { return el("option", { value: u.key, text: u.nombre }); })));
                sel.value = as[s.key] || ""; sel.addEventListener("change", function () { if (sel.value) as[s.key] = sel.value; else delete as[s.key]; cuenta(); });
                tabla.appendChild(el("label", { class: "rt-chk", style: "justify-content:space-between" }, [s.nombre, sel]));
            });
            cuenta();
        }
        var resumen = el("p", { class: "op-muted" });
        function cuenta() { resumen.textContent = sups.map(function (u) { return u.nombre + ": " + Object.keys(as).filter(function (k) { return as[k] === u.key; }).length; }).join(" · "); }
        pintarSel(); c.appendChild(tabla); c.appendChild(resumen);
        var ini = el("input", { type: "time", value: cfg("hora_inicio", "08:00") }), hs = el("input", { type: "number", min: "4", max: "12", value: String(cfg("horas", 8)) }), vpd = el("input", { type: "number", min: "1", max: "4", value: String(cfg("visitas_por_dia", 2)) }), cre = el("input", { type: "number", min: "0", max: "50", value: String(cfg("crecimiento", 10)) });
        c.appendChild(el("div", { class: "rt-form", style: "margin-top:10px" }, [el("label", { class: "op-campo" }, ["Entrada", ini]), el("label", { class: "op-campo" }, ["Horas del turno", hs]), el("label", { class: "op-campo" }, ["Visitas por día", vpd]), el("label", { class: "op-campo" }, ["Meta: crecer sobre el promedio de 3 meses (%)", cre])]));
        var metas = Object.assign({}, cfg("metas", {}) || {});
        var mm = el("details", {}, [el("summary", { text: "Meta mensual a mano por sucursal (opcional)" })].concat(lista.filter(function (s) { return s.activa !== false; }).map(function (s) {
            var i = el("input", { type: "number", min: "0", placeholder: "automática", value: metas[s.key] ? String(metas[s.key]) : "", style: "width:110px" });
            i.addEventListener("input", function () { if (Number(i.value) > 0) metas[s.key] = Number(i.value); else delete metas[s.key]; });
            return el("label", { class: "rt-chk", style: "justify-content:space-between" }, [s.nombre, i]);
        })));
        c.appendChild(mm);
        c.appendChild(el("div", { class: "op-acc", style: "margin-top:10px" }, [el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar y volver a armar la ruta", onclick: function (ev) {
            ev.target.disabled = true;
            M.config = Object.assign({}, M.config || {}, { asignacion: as, hora_inicio: ini.value || "08:00", horas: Number(hs.value) || 8, visitas_por_dia: Math.max(1, Math.min(4, Number(vpd.value) || 2)), crecimiento: Number(cre.value) || 0, metas: metas, fecha_mod: ahora(), por: M.nombre });
            col("sup_config").doc("general").set(M.config).then(function () { return armar(); }).then(function () { msg("Guardado. La ruta de esta semana ya usa las sucursales de cada supervisor.", "ok"); pintar(); }, function (e) { msg(errTxt(e), "bad"); ev.target.disabled = false; });
        } })]));
        return c;
    }
    function tabs() {
        var t = $("rt-tabs"); t.textContent = "";
        [M.esSup ? ["mi", "Mi ruta"] : null, M.esSup ? ["jornada", "Mi jornada" + (window.RUTA_VIVO && RUTA_VIVO.activa() ? " ●" : "")] : null, [ "numeros", M.esSup ? "Mis números" : "Números" ], ["semana", "Semana"], (M.esDir || M.esAdm) ? ["donde", "Dónde están"] : null, ["propuestas", "Propuestas"], (M.esDir || M.esSup) ? ["config", "Configurar"] : null].filter(Boolean).forEach(function (x) {
            var b = el("button", { type: "button", role: "tab", class: M.vista === x[0] ? "is-on" : "", "aria-selected": M.vista === x[0] ? "true" : "false", text: x[1] });
            b.addEventListener("click", function () { M.vista = x[0]; pintar(); }); t.appendChild(b);
        });
    }
    function ctxVivo() {
        return { el: el, col: col, msg: msg, errTxt: errTxt, PY: PY, M: M, pintar: pintar, sucursales: activasSuc, hora: hora, fechaCorta: fechaCorta, soloRol: "supervision", conVisitas: true,
            rol: function () { return { id: "supervision", nombre: "Supervisor" }; } };
    }
    function vivoVista(que) {
        if (!window.RUTA_VIVO || !window.RUTA_VIVO_LOGICA) return el("p", { class: "op-vacio", text: "No se pudo cargar la ubicación. Recargá la página." });
        return RUTA_VIVO[que](ctxVivo());
    }
    function pintar() {
        tabs();
        $("rt-sem").textContent = "Semana del " + fechaCorta(M.semana) + " al " + fechaCorta(L.fechaDia(M.semana, 5));
        var v = $("rt-vista"); v.textContent = "";
        if (window.RUTA_VIVO && M.vista !== "donde") RUTA_VIVO.parar();
        v.appendChild(M.vista === "jornada" ? vivoVista("vistaJornada") : M.vista === "donde" ? vivoVista("vistaDonde") : M.vista === "mi" ? vistaMia() : M.vista === "config" ? vistaConfig() :  M.vista === "numeros" ? vistaNumeros() : M.vista === "propuestas" ? vistaPropuestas() : vistaSemana());
    }
    function irSemana(delta) {
        var d = new Date(M.semana + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 7 * delta); M.semana = d.toISOString().slice(0, 10);
        msg("Cargando…"); cargarSemana().then(asegurarRuta).then(function () { msg(""); pintar(); }, function (e) { msg(errTxt(e), "bad"); });
    }

    /* ---------- arranque ---------- */
    if (PY) $("rt-eyebrow").textContent = "Calistenia Company · Paraguay · Supervisores";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    $("rt-ant").onclick = function () { irSemana(-1); };
    $("rt-sig").onclick = function () { irSemana(1); };
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP.", "bad"); return; }
        var r = function (x) { return CMFB.tieneRolPais(x); };
        M.yo = CMFB.usuarioKey(); M.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        M.esDir = r("direccion"); M.esSup = r("supervision") && !M.esDir; M.esAdm = r("administracion") && !M.esDir && !M.esSup;   // Dirección ve todo, pero no recibe visitas
        M.vista = M.esSup ? "mi" : "semana";
        msg("Cargando…");
        return Promise.all([cargarConfig(), cargarSupervisores(), cargarNumeros(), cargarPropuestas()]).then(cargarSemana).then(asegurarRuta).then(function () { msg(""); if (window.RUTA_VIVO) RUTA_VIVO.retomar(ctxVivo()); pintar(); }, function (e) { msg(errTxt(e), "bad"); pintar(); });
    });
})();
