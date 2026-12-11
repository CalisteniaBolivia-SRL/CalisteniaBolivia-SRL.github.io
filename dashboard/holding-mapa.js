/* =====================================================================================================
   Capital Corp · Mapa del grupo (holding.html). Un chinche por cada lugar de cada empresa, cada empresa con su color:
   Calistenia rojo, Hybrid blanco, las demás gris; Dirección edita el nombre y el color de cada empresa, agrega empresas
   nuevas y edita, mueve u oculta cada chinche (hold_mapa/_empresas guarda las empresas).
   - Calistenia Bolivia: las sucursales salen solas del ERP (listar_sucursales, con su ubicación).
   - Todo lo demás (Calistenia Paraguay, Hybrid, otras empresas): Dirección agrega el lugar acá, con el link de Google Maps
     o las coordenadas; se guarda en Firestore (hold_mapa). Nada de esto va al repositorio.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var EMPRESAS = [
        { id: "calistenia_bo", nombre: "Calistenia Bolivia", color: "#E30613" },
        { id: "calistenia_py", nombre: "Calistenia Paraguay", color: "#E30613" },
        { id: "hybrid", nombre: "Hybrid", color: "#FFFFFF" },
        { id: "xtreme", nombre: "Xtreme", color: "#8A8F96" },
        { id: "mcp", nombre: "MCP", color: "#8A8F96" },
        { id: "otra", nombre: "Otra empresa del grupo", color: "#8A8F96" }
    ];
    var COLOR_DEFECTO = "#8A8F96";
    var BASE = EMPRESAS.map(function (e) { return { id: e.id, nombre: e.nombre, color: e.color }; });
    var LISTA = BASE.slice();
    var COLOR_OK = /^#[0-9a-fA-F]{6}$/;
    /* Junta las empresas de fábrica con lo que Dirección guardó (nombre y color de cada una, y empresas nuevas). */
    function empresas(guardadas) {
        var l = BASE.map(function (e) { return { id: e.id, nombre: e.nombre, color: e.color }; });
        (guardadas || []).forEach(function (g) {
            if (!g || typeof g.id !== "string" || !/^[a-z0-9_]{1,40}$/.test(g.id)) return;
            var nombre = String(g.nombre || "").replace(/\s+/g, " ").trim().slice(0, 60), color = COLOR_OK.test(g.color || "") ? String(g.color).toUpperCase() : null;
            var e = l.filter(function (x) { return x.id === g.id; })[0];
            if (e) { if (nombre) e.nombre = nombre; if (color) e.color = color; }
            else if (nombre) l.push({ id: g.id, nombre: nombre, color: color || COLOR_DEFECTO });
        });
        return l;
    }
    function aplicar(guardadas) { LISTA = empresas(guardadas); return LISTA; }
    function colorDe(id) { var e = LISTA.filter(function (x) { return x.id === id; })[0]; return e ? e.color : COLOR_DEFECTO; }
    function nombreDe(id) { var e = LISTA.filter(function (x) { return x.id === id; })[0]; return e ? e.nombre : ""; }
    function ubicacion(t) {
        t = String(t || ""); try { t = decodeURIComponent(t); } catch (e) {}
        var m = /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(t) || /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.exec(t) || /[?&](?:q|ll|query|destination|center)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(t) || /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(t);
        if (!m) return null; var la = Number(m[1]), lo = Number(m[2]);
        return Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? [la, lo] : null;
    }
    function num(v) { return v != null && v !== "" && isFinite(Number(v)) ? Number(v) : null; }
    /* Une los lugares del ERP con los cargados a mano; descarta los que no tienen ubicación o están ocultos.
       Un registro con «ref» es un ajuste sobre una sucursal del ERP (nombre, ubicación, dirección u ocultarla). */
    function lugares(erp, manuales) {
        var l = [], aj = {};
        (manuales || []).forEach(function (m) { if (m.ref) aj[String(m.ref)] = m; });
        (erp || []).forEach(function (s) {
            var o = aj[s.nombre] || {}; if (o.oculto) return;
            var la = num(o.lat != null ? o.lat : s.lat), lo = num(o.lon != null ? o.lon : s.lon);
            if (la != null && lo != null && (la || lo)) l.push({ empresa: "calistenia_bo", nombre: o.nombre || s.nombre, direccion: o.direccion != null && o.direccion !== "" ? o.direccion : (s.direccion || ""), lat: la, lon: lo, ref: s.nombre, id: o.id || null });
        });
        (manuales || []).forEach(function (m) { if (m.ref || m.oculto) return; var la = num(m.lat), lo = num(m.lon); if (la != null && lo != null) l.push({ empresa: m.empresa || "otra", nombre: m.nombre, direccion: m.direccion || "", lat: la, lon: lo, id: m.id || null }); });
        return l;
    }
    var API = { EMPRESAS: EMPRESAS, empresas: empresas, aplicar: aplicar, colorDe: colorDe, ubicacion: ubicacion, lugares: lugares };
    if (typeof module !== "undefined" && module.exports) { module.exports = API; return; }
    raiz.HOLDING_MAPA_LOGICA = API;

    /* ---------- pantalla ---------- */
    var M = { erp: null, manuales: null, cfg: null };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e[k] = v; else e.setAttribute(k, v); });
        (hijos || []).forEach(function (h) { if (h != null) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function db() { return firebase.firestore().collection("hold_mapa"); }
    function errTxt(e) { return (e && e.code === "permission-denied") ? "tu usuario no puede editar el mapa." : (e && e.message) || "error"; }
    function parse(r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } return r || {}; }
    function leerErp() {
        if (M.erp) return Promise.resolve(M.erp);
        if (!window.CM || !CM.llamar) return Promise.resolve([]);
        return CM.llamar("listar_sucursales", {}).then(parse).then(function (r) {
            M.erp = ((r.result || r.filas) || []).filter(function (s) { return !s.tipo_tienda && s.estado_app !== 0 && !/oficina/i.test(s.descripcion || ""); })
                .map(function (s) { return { nombre: String(s.descripcion || "").trim(), lat: s.latitude, lon: s.longitude, direccion: s.direccion || "" }; });
            return M.erp;
        }, function () { return []; });
    }
    function leerManuales() {
        if (M.manuales) return Promise.resolve(M.manuales);
        return db().get().then(function (q) {
            var todo = q.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
            var c = todo.filter(function (x) { return x.id === "_empresas"; })[0]; M.cfg = c && Array.isArray(c.lista) ? c.lista : [];
            M.manuales = todo.filter(function (x) { return x.id !== "_empresas"; }); aplicar(M.cfg); return M.manuales;
        }, function () { M.cfg = []; M.manuales = []; return M.manuales; });
    }
    /* Maestro de ubicaciones: copia de los lugares de Calistenia Bolivia y Paraguay para los demás módulos (ub_sedes/<pais>).
       Solo escribe si cambió desde la última vez; si el usuario no es Dirección General, la base lo rechaza y no pasa nada. */
    var ULT_SYNC = {};
    function sincronizar(ls) {
        [["bolivia", "calistenia_bo"], ["paraguay", "calistenia_py"]].forEach(function (par) {
            var lug = ls.filter(function (x) { return x.empresa === par[1]; }).map(function (x) { return { nombre: String(x.nombre || "").slice(0, 80), direccion: String(x.direccion || "").slice(0, 200), lat: Number(x.lat), lon: Number(x.lon), ref: String(x.ref || "").slice(0, 80) }; }).slice(0, 60);
            var firma = JSON.stringify(lug); if (ULT_SYNC[par[0]] === firma) return; ULT_SYNC[par[0]] = firma;
            try { firebase.firestore().collection("ub_sedes").doc(par[0]).set({ lugares: lug, actualizado: new Date().toISOString() }).catch(function () {}); } catch (e) {}
        });
    }
    function pin(color) { return window.L.divIcon({ className: "hm-chinche", html: '<i style="background:' + color + '"></i>', iconSize: [26, 34], iconAnchor: [13, 32], popupAnchor: [0, -28] }); }
    function dibujar(div, lista) {
        var LF = window.L; if (!LF || !LF.map) { div.textContent = "No se pudo cargar el mapa."; return; }
        var m = LF.map(div, { scrollWheelZoom: false });
        LF.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(m);
        var pts = [];
        lista.forEach(function (p) {
            pts.push([p.lat, p.lon]);
            LF.marker([p.lat, p.lon], { icon: pin(colorDe(p.empresa)) }).addTo(m).bindPopup("<b>" + String(p.nombre).replace(/</g, "") + "</b><br>" + nombreDe(p.empresa) + (p.direccion ? "<br>" + String(p.direccion).replace(/</g, "") : ""));
        });
        if (pts.length) m.fitBounds(LF.latLngBounds(pts).pad(0.25), { maxZoom: 13 }); else m.setView([-17.8, -63.18], 5);
        setTimeout(function () { m.invalidateSize(); }, 300);
    }
    var campo = function (t, c) { return el("label", { class: "op-campo" }, [el("span", { text: t }), c]); };
    /* Alta o edición de un chinche. ed = null (nuevo) | { id, empresa, nombre, lat, lon, direccion } | { ref, ... } para una sucursal del ERP. */
    function formulario(recargar, ed) {
        ed = ed || {}; var esErp = !!ed.ref;
        var emp = el("select", {}, LISTA.map(function (e) { var o = el("option", { value: e.id, text: e.nombre }); if (e.id === ed.empresa) o.selected = true; return o; }));
        if (esErp) emp.disabled = true;
        var nom = el("input", { type: "text", maxlength: "80", placeholder: "Ej.: Sede Asunción", autocomplete: "off", value: ed.nombre || "" });
        var ub = el("input", { type: "text", maxlength: "400", placeholder: "Link de Google Maps o «-25.28, -57.63»", autocomplete: "off", value: ed.lat != null ? ed.lat + ", " + ed.lon : "" });
        var dir = el("input", { type: "text", maxlength: "200", placeholder: "Dirección (opcional)", autocomplete: "off", value: ed.direccion || "" });
        var aviso = el("p", { class: "op-msg", role: "status" });
        var f = el("form", { class: "op-grid", novalidate: true }, [esErp ? null : campo("Empresa", emp), campo("Nombre del lugar *", nom), campo("Ubicación *", ub), campo("Dirección", dir),
            el("div", { class: "op-acc" }, [el("button", { type: "submit", class: "op-btn is-fuerte", text: ed.id || esErp ? "Guardar cambios" : "Agregar al mapa" }), (ed.id || esErp) ? el("button", { type: "button", class: "op-btn", text: "Cancelar", onclick: function () { recargar(); } }) : null]), aviso]);
        f.addEventListener("submit", function (ev) {
            ev.preventDefault();
            var n = nom.value.replace(/\s+/g, " ").trim(), c = ubicacion(ub.value);
            if (!n) { aviso.textContent = "Ponele un nombre al lugar."; aviso.className = "op-msg is-bad"; return; }
            if (!c) { aviso.textContent = "No entiendo esa ubicación. En Google Maps mantené apretado el punto, copiá los números de arriba («-25.28, -57.63») y pegalos acá. Los links cortos «maps.app.goo.gl» no traen la ubicación."; aviso.className = "op-msg is-bad"; return; }
            aviso.textContent = "Guardando…"; aviso.className = "op-msg";
            var d = { empresa: esErp ? "calistenia_bo" : emp.value, nombre: n, direccion: dir.value.trim(), lat: c[0], lon: c[1] };
            if (esErp) d.ref = ed.ref;
            var p = ed.id ? db().doc(ed.id).set(Object.assign(d, { creado: ed.creado || new Date().toISOString() })) : db().add(Object.assign(d, { creado: new Date().toISOString() }));
            p.then(function () { M.manuales = null; recargar(); }, function (e) { aviso.textContent = "No se pudo guardar: " + errTxt(e); aviso.className = "op-msg is-bad"; });
        });
        return f;
    }
    /* Nombre y color de cada empresa, y empresas nuevas. */
    function panelEmpresas(recargar) {
        var filas = LISTA.map(function (e) { return { id: e.id, nombre: e.nombre, color: e.color }; }), aviso = el("p", { class: "op-msg", role: "status" }), cuerpo = el("div", { class: "hm-emp" });
        function fila(e) {
            var n = el("input", { type: "text", maxlength: "60", value: e.nombre, "aria-label": "Nombre de la empresa" }), c = el("input", { type: "color", value: e.color, "aria-label": "Color del chinche" });
            n.oninput = function () { e.nombre = n.value; }; c.oninput = function () { e.color = c.value.toUpperCase(); };
            return el("div", { class: "hm-emp-fila" }, [c, n]);
        }
        filas.forEach(function (e) { cuerpo.appendChild(fila(e)); });
        var nuevoN = el("input", { type: "text", maxlength: "60", placeholder: "Nombre de la empresa nueva" }), nuevoC = el("input", { type: "color", value: "#3B82F6", "aria-label": "Color de la empresa nueva" });
        var guardar = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar empresas y colores" });
        guardar.onclick = function () {
            var l = filas.filter(function (e) { return String(e.nombre).trim(); }).map(function (e) { return { id: e.id, nombre: String(e.nombre).replace(/\s+/g, " ").trim().slice(0, 60), color: e.color }; });
            var nn = nuevoN.value.replace(/\s+/g, " ").trim();
            if (nn) l.push({ id: "e_" + Date.now().toString(36), nombre: nn.slice(0, 60), color: nuevoC.value.toUpperCase() });
            aviso.textContent = "Guardando…"; aviso.className = "op-msg";
            db().doc("_empresas").set({ lista: l, actualizado: new Date().toISOString() }).then(function () { M.manuales = null; recargar(); }, function (e) { aviso.textContent = "No se pudo guardar: " + errTxt(e); aviso.className = "op-msg is-bad"; });
        };
        return el("div", {}, [el("p", { class: "op-muted", text: "Cambiá el nombre o el color de cada empresa; el chinche del mapa y la leyenda se actualizan. Para sumar una empresa, escribí su nombre y elegí el color." }), cuerpo,
            el("div", { class: "hm-emp-fila" }, [nuevoC, nuevoN]), el("div", { class: "op-acc" }, [guardar]), aviso]);
    }
    function armar(caja, editando) {
        caja.textContent = "";
        caja.appendChild(el("h2", { text: "Mapa del grupo" }));
        caja.appendChild(el("p", { class: "op-muted", text: "Cada chinche es un lugar de una empresa del grupo. Las sucursales de Calistenia Bolivia salen solas del ERP (las podés mover, renombrar u ocultar) y, si el ERP no responde, las agregás a mano; el resto de las empresas también lo agregás y editás acá abajo." }));
        var ley = el("div", { class: "ho-leyenda" }); caja.appendChild(ley);
        var div = el("div", { class: "hm-mapa", role: "img", "aria-label": "Mapa de los lugares del grupo" }); caja.appendChild(div);
        var lista = el("div", {}); caja.appendChild(lista);
        var recargar = function () { armar(caja); };
        Promise.all([leerErp(), leerManuales()]).then(function (a) {
            LISTA.filter(function (e) { return e.id !== "calistenia_py"; }).forEach(function (e) { ley.appendChild(el("span", {}, [el("i", { class: "hm-muestra", style: "background:" + e.color }), e.id === "calistenia_bo" ? "Calistenia" : e.nombre])); });
            var ls = lugares(a[0], a[1]); dibujar(div, ls); sincronizar(ls);
            var man = a[1], aj = {}; man.forEach(function (m) { if (m.ref) aj[m.ref] = m; });
            var resumen = (ls.length + (ls.length === 1 ? " lugar en el mapa" : " lugares en el mapa") + (a[0].length && a[0].length > ls.filter(function (x) { return x.empresa === "calistenia_bo"; }).length ? " · hay sucursales de Bolivia sin ubicación o ocultas" : "") );
            var filas = [];
            a[0].forEach(function (s) {
                var o = aj[s.nombre] || {}, nombre = o.nombre || s.nombre;
                var ed = { ref: s.nombre, id: o.id, nombre: nombre, lat: o.lat != null ? o.lat : s.lat, lon: o.lon != null ? o.lon : s.lon, direccion: o.direccion != null && o.direccion !== "" ? o.direccion : s.direccion, creado: o.creado };
                var acc = [el("button", { type: "button", class: "op-btn", text: "Editar", onclick: function () { armar(caja, ed); } }),
                    el("button", { type: "button", class: "op-btn", text: o.oculto ? "Mostrar" : "Ocultar", onclick: function () {
                        db().doc(o.id || ("erp_" + s.nombre.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")))
                            .set({ empresa: "calistenia_bo", ref: s.nombre, nombre: nombre, direccion: ed.direccion || "", lat: Number(ed.lat) || 0, lon: Number(ed.lon) || 0, oculto: !o.oculto, creado: o.creado || new Date().toISOString() }).then(function () { M.manuales = null; recargar(); }, function (e) { alert("No se pudo guardar: " + errTxt(e)); }); } })];
                filas.push({ e: "calistenia_bo", li: el("li", {}, [el("i", { class: "hm-muestra", style: "background:" + colorDe("calistenia_bo") }), el("b", { text: nombre }), " · " + nombreDe("calistenia_bo") + (o.oculto ? " · oculto" : (ed.lat == null ? " · sin ubicación" : "")), " "].concat(acc)) });
            });
            man.filter(function (m) { return !m.ref; }).forEach(function (m) {
                var ed = { id: m.id, empresa: m.empresa, nombre: m.nombre, lat: m.lat, lon: m.lon, direccion: m.direccion, creado: m.creado };
                filas.push({ e: m.empresa || "otra", li: el("li", {}, [el("i", { class: "hm-muestra", style: "background:" + colorDe(m.empresa) }), el("b", { text: m.nombre }), " · " + nombreDe(m.empresa), " ",
                    el("button", { type: "button", class: "op-btn", text: "Editar", onclick: function () { armar(caja, ed); } }),
                    el("button", { type: "button", class: "op-btn", text: "Quitar", onclick: function () { if (confirm("¿Quitar «" + m.nombre + "» del mapa?")) db().doc(m.id).delete().then(function () { M.manuales = null; recargar(); }, function (e) { alert("No se pudo quitar: " + errTxt(e)); }); } })]) });
            });
            /* La lista de lugares va plegada: se despliega solo si hace falta. */
            var grupos = LISTA.map(function (e) {
                var mias = filas.filter(function (f) { return f.e === e.id; });
                return el("details", { class: "hm-grupo" }, [el("summary", {}, [el("i", { class: "hm-muestra", style: "background:" + e.color }), el("b", { text: " " + (e.id === "calistenia_bo" ? "Sucursales de Bolivia" : e.id === "calistenia_py" ? "Sucursales de Paraguay" : e.nombre) }), el("small", { class: "op-muted", text: " · " + mias.length + (mias.length === 1 ? " lugar" : " lugares") })]),
                    mias.length ? el("ul", { class: "hm-lista" }, mias.map(function (f) { return f.li; })) : el("p", { class: "op-muted", text: "Todavía no hay lugares de esta empresa. Agregalos abajo, en «Agregar un lugar»." })]);
            }).filter(function (d, i) { var e = LISTA[i]; return ["calistenia_bo", "calistenia_py", "hybrid", "xtreme"].indexOf(e.id) >= 0 || filas.some(function (f) { return f.e === e.id; }); });
            /* Todo plegado: primero el total; adentro, un desplegable por empresa. */
            lista.appendChild(el("details", { class: "hm-plegable" }, [el("summary", { text: resumen }), el("div", { class: "hm-grupos" }, grupos)]));
            if (editando) { var d = el("details", { open: "open" }, [el("summary", { text: "Editar «" + (editando.nombre || "") + "»" }), formulario(recargar, editando)]); lista.appendChild(d); d.scrollIntoView && d.scrollIntoView({ block: "nearest" }); }
            else lista.appendChild(el("details", {}, [el("summary", { text: "Agregar un lugar (cualquier empresa, también Calistenia Bolivia)" }), formulario(recargar, null)]));
            lista.appendChild(el("details", {}, [el("summary", { text: "Empresas y colores" }), panelEmpresas(recargar)]));
        });
    }
    raiz.HoldingMapa = { seccion: function () { var caja = el("section", { class: "op-card hm-caja" }); armar(caja); return caja; } };
})(typeof window !== "undefined" ? window : this);
