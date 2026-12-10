/* =====================================================================================================
   Capital Corp · Mapa del grupo (holding.html). Un chinche por cada lugar de cada empresa, cada empresa con su color:
   Calistenia rojo, Hybrid blanco, las demás gris hasta que se les asigne color (cambiar COLORES abajo).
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
        { id: "otra", nombre: "Otra empresa del grupo", color: "#8A8F96" }
    ];
    var COLOR_DEFECTO = "#8A8F96";
    function colorDe(id) { var e = EMPRESAS.filter(function (x) { return x.id === id; })[0]; return e ? e.color : COLOR_DEFECTO; }
    function ubicacion(t) {
        t = String(t || ""); try { t = decodeURIComponent(t); } catch (e) {}
        var m = /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(t) || /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.exec(t) || /[?&](?:q|ll|query|destination|center)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(t) || /(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/.exec(t);
        if (!m) return null; var la = Number(m[1]), lo = Number(m[2]);
        return Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? [la, lo] : null;
    }
    /* Une los lugares del ERP con los cargados a mano; descarta los que no tienen ubicación. */
    function lugares(erp, manuales) {
        var l = [];
        (erp || []).forEach(function (s) { var la = Number(s.lat), lo = Number(s.lon); if (s.lat != null && s.lon != null && isFinite(la) && isFinite(lo) && (la || lo)) l.push({ empresa: "calistenia_bo", nombre: s.nombre, direccion: s.direccion || "", lat: la, lon: lo }); });
        (manuales || []).forEach(function (m) { var la = Number(m.lat), lo = Number(m.lon); if (isFinite(la) && isFinite(lo) && m.lat != null) l.push({ empresa: m.empresa || "otra", nombre: m.nombre, direccion: m.direccion || "", lat: la, lon: lo, id: m.id }); });
        return l;
    }
    var API = { EMPRESAS: EMPRESAS, colorDe: colorDe, ubicacion: ubicacion, lugares: lugares };
    if (typeof module !== "undefined" && module.exports) { module.exports = API; return; }
    raiz.HOLDING_MAPA_LOGICA = API;

    /* ---------- pantalla ---------- */
    var M = { erp: null, manuales: null, caja: null };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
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
        return firebase.firestore().collection("hold_mapa").get().then(function (q) { M.manuales = q.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }); return M.manuales; }, function () { return []; });
    }
    function pin(color) { return window.L.divIcon({ className: "hm-chinche", html: '<i style="background:' + color + '"></i>', iconSize: [26, 34], iconAnchor: [13, 32], popupAnchor: [0, -28] }); }
    function dibujar(div, lista) {
        var LF = window.L; if (!LF || !LF.map) { div.textContent = "No se pudo cargar el mapa."; return; }
        var m = LF.map(div, { scrollWheelZoom: false });
        LF.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(m);
        var pts = [];
        lista.forEach(function (p) {
            var e = EMPRESAS.filter(function (x) { return x.id === p.empresa; })[0];
            pts.push([p.lat, p.lon]);
            LF.marker([p.lat, p.lon], { icon: pin(colorDe(p.empresa)) }).addTo(m).bindPopup("<b>" + String(p.nombre).replace(/</g, "") + "</b><br>" + (e ? e.nombre : "") + (p.direccion ? "<br>" + String(p.direccion).replace(/</g, "") : ""));
        });
        if (pts.length) m.fitBounds(LF.latLngBounds(pts).pad(0.25), { maxZoom: 13 }); else m.setView([-17.8, -63.18], 5);
        setTimeout(function () { m.invalidateSize(); }, 300);
    }
    function formulario(recargar) {
        var emp = el("select", {}, EMPRESAS.filter(function (e) { return e.id !== "calistenia_bo"; }).map(function (e) { return el("option", { value: e.id, text: e.nombre }); }));
        var nom = el("input", { type: "text", maxlength: "80", placeholder: "Ej.: Sede Asunción", autocomplete: "off" });
        var ub = el("input", { type: "text", maxlength: "400", placeholder: "Link de Google Maps o «-25.28, -57.63»", autocomplete: "off" });
        var dir = el("input", { type: "text", maxlength: "200", placeholder: "Dirección (opcional)", autocomplete: "off" });
        var aviso = el("p", { class: "op-msg", role: "status" });
        var campo = function (t, c) { return el("label", { class: "op-campo" }, [el("span", { text: t }), c]); };
        var f = el("form", { class: "op-grid", novalidate: true }, [campo("Empresa", emp), campo("Nombre del lugar *", nom), campo("Ubicación *", ub), campo("Dirección", dir), el("div", { class: "op-acc" }, [el("button", { type: "submit", class: "op-btn is-fuerte", text: "Agregar al mapa" })]), aviso]);
        f.addEventListener("submit", function (ev) {
            ev.preventDefault();
            var n = nom.value.replace(/\s+/g, " ").trim(), c = ubicacion(ub.value);
            if (!n) { aviso.textContent = "Ponele un nombre al lugar."; aviso.className = "op-msg is-bad"; return; }
            if (!c) { aviso.textContent = "No entiendo esa ubicación. En Google Maps mantené apretado el punto, copiá los números de arriba («-25.28, -57.63») y pegalos acá. Los links cortos «maps.app.goo.gl» no traen la ubicación."; aviso.className = "op-msg is-bad"; return; }
            aviso.textContent = "Guardando…"; aviso.className = "op-msg";
            firebase.firestore().collection("hold_mapa").add({ empresa: emp.value, nombre: n, direccion: dir.value.trim(), lat: c[0], lon: c[1], creado: new Date().toISOString() })
                .then(function () { M.manuales = null; recargar(); }, function (e) { aviso.textContent = "No se pudo guardar: " + ((e && e.code === "permission-denied") ? "tu usuario no puede editar el mapa." : (e && e.message) || "error"); aviso.className = "op-msg is-bad"; });
        });
        return f;
    }
    function armar(caja) {
        caja.textContent = "";
        caja.appendChild(el("h2", { text: "Mapa del grupo" }));
        caja.appendChild(el("p", { class: "op-muted", text: "Cada chinche es un lugar de una empresa del grupo. Las sucursales de Calistenia Bolivia salen solas del ERP; el resto lo agregás acá abajo." }));
        caja.appendChild(el("div", { class: "ho-leyenda" }, EMPRESAS.filter(function (e) { return e.id !== "calistenia_py"; }).map(function (e) { return el("span", {}, [el("i", { class: "hm-muestra", style: "background:" + e.color }), e.id === "calistenia_bo" ? "Calistenia" : e.nombre]); })));
        var div = el("div", { class: "hm-mapa", role: "img", "aria-label": "Mapa de los lugares del grupo" }); caja.appendChild(div);
        var lista = el("div", {}); caja.appendChild(lista);
        Promise.all([leerErp(), leerManuales()]).then(function (a) {
            var ls = lugares(a[0], a[1]); dibujar(div, ls);
            var man = a[1];
            lista.appendChild(el("p", { class: "op-muted", text: ls.length + (ls.length === 1 ? " lugar en el mapa" : " lugares en el mapa") + (a[0].length && a[0].length > ls.filter(function (x) { return x.empresa === "calistenia_bo"; }).length ? " · hay sucursales de Bolivia sin ubicación en el ERP" : "") }));
            if (man.length) lista.appendChild(el("ul", { class: "hm-lista" }, man.map(function (m) { return el("li", {}, [el("i", { class: "hm-muestra", style: "background:" + colorDe(m.empresa) }), el("b", { text: m.nombre }), " · " + ((EMPRESAS.filter(function (x) { return x.id === m.empresa; })[0] || {}).nombre || ""), " ", el("button", { type: "button", class: "op-btn", text: "Quitar", onclick: function () { if (!window.confirm("¿Quitar «" + m.nombre + "» del mapa?")) return; firebase.firestore().collection("hold_mapa").doc(m.id).delete().then(function () { M.manuales = null; armar(caja); }); } })]); })));
            lista.appendChild(el("details", {}, [el("summary", { text: "Agregar un lugar (Paraguay, Hybrid, otras empresas)" }), formulario(function () { armar(caja); })]));
        });
    }
    raiz.HoldingMapa = { seccion: function () { var caja = el("section", { class: "op-card hm-caja" }); armar(caja); return caja; } };
})(typeof window !== "undefined" ? window : this);
