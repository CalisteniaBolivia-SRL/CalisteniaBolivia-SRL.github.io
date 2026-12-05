/* =====================================================================================================
   Escuela de ventas · lógica pura (sin pantalla). Bolivia y Paraguay usan lo mismo.
   - limpiar(): deja solo lo que se vende de verdad (fuera pruebas, becas y precios en cero).
   - familia(): a qué familia del manual pertenece cada producto del sistema (por nombre, días y personas).
   - cuentas(): el precio dicho «por día» y contra el pase diario y el plan mensual.
   - nota(): resultado de la práctica.
   ===================================================================================================== */
(function (raiz) {
    "use strict";

    function norm(t) { return String(t == null ? "" : t).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim(); }

    var NO_SE_VENDE = /\bprueba|\bborrar|no tocar|\bbeca\b|caso especial|\bespecial\b|garantia|^sala \d|alquiler/;
    var SUPLEMENTO = /\bwhey|creatina|\bbca|proteina|pre ?entreno|prework|psicopata|quemador|proabdomen|albumina|colageno|\bmaca\b|espirulina|guarana|ginseng|matcha|curcuma/;
    var CUIDADO = /\bcinta\b|\bvenda\b|aerosol/;
    var ROPA = /\bpolera|\btaza\b/;
    var TIENDA = /marketplace|store|nutrition|suplementos|insumos|sascha/;

    /* Duración en días cuando el sistema no la trae (Paraguay la deduce del nombre). */
    function diasDe(p) {
        var d = Number(p && p.dias) || 0; if (d > 0) return d;
        var n = norm(p && (p.descripcion || p.nombre));
        if (/anual|12 meses/.test(n)) return 365;
        if (/semestral|6 meses/.test(n)) return 180;
        if (/trimestral|3 meses/.test(n)) return 90;
        if (/2 meses/.test(n)) return 60;
        if (/semanal/.test(n)) return 7;
        if (/diario/.test(n)) return 1;
        return 0;
    }

    function esTienda(p) {
        var n = norm(p.descripcion || p.nombre), s = norm((p.servicios || []).join(" ") + " " + (p.sucursales || []).join(" "));
        return SUPLEMENTO.test(n) || CUIDADO.test(n) || ROPA.test(n) || (TIENDA.test(s) && !(Number(p.dias) > 0 && p.usa_molinete));
    }

    /* Familia del manual. El orden importa: primero lo más específico. */
    function familia(p) {
        var n = norm(p.descripcion || p.nombre), d = diasDe(p), pers = Number(p.participantes) || 1;
        if (!n || NO_SE_VENDE.test(n) || !(Number(p.precio) > 0)) return null;
        /* Lo que viene del inventario de caja (bebidas, snacks, tienda): por nombre; lo que no es suplemento ni ropa es snack. */
        if (p.tienda) return ROPA.test(n) ? "ropa" : CUIDADO.test(n) ? "cuidado" : SUPLEMENTO.test(n) ? "suplementos" : "snacks";
        if (esTienda(p)) return ROPA.test(n) ? "ropa" : CUIDADO.test(n) ? "cuidado" : "suplementos";
        if (/personalizad/.test(n) || /personalizad/.test(norm((p.servicios || []).join(" ")))) return "personalizado";
        if (/campamento|\bkids\b|\bnin[oa]s?\b/.test(n)) return "ninos";
        if (/convenio/.test(n)) return "convenio";
        if (pers >= 2 || /famil|dupla|2 personas|dos personas|amistad|\bdual\b|pareja/.test(n)) return "duo";
        if (d >= 60) return "largo";
        if (/fidelidad/.test(n)) return "fidelidad";
        if (/reactiv/.test(n)) return "reactivacion";
        if (d > 0 && d <= 7) return "pase";
        if (/promo|oferta|black friday|navidad|carnaval|apertura|cumple|referido|fundador/.test(n)) return "promos";
        return "mensual";
    }

    /* Catálogo limpio: sin repetidos por nombre y precio, cada uno con su familia y sus días. */
    function limpiar(lista) {
        var vistos = {}, out = [];
        (lista || []).forEach(function (p) {
            if (!p) return;
            var f = familia(p); if (!f) return;
            var nombre = String(p.descripcion || p.nombre || "").replace(/\s+/g, " ").trim(), precio = Number(p.precio) || 0;
            var k = norm(nombre) + "|" + precio; if (vistos[k]) return; vistos[k] = 1;
            var suc = {}; (p.sucursales || []).forEach(function (s) { s = String(s || "").trim(); if (s) suc[s] = 1; });
            out.push({ nombre: nombre, precio: precio, dias: diasDe(p), personas: Number(p.participantes) || 1, familia: f,
                caja: p.vendible_en_caja !== false, app: p.visible_en_app === true, sucursales: Object.keys(suc).length, tienda: !!p.tienda });
        });
        return out.sort(function (a, b) { return a.familia.localeCompare(b.familia) || a.precio - b.precio || a.nombre.localeCompare(b.nombre); });
    }

    /* Productos de caja del ERP (inventario/modelo getAll) → filas para limpiar(). tipos: { key_tipo_producto: true } del país. */
    function deInventario(modelos, tipos) {
        return (modelos || []).filter(function (x) {
            if (!x || Number(x.estado == null ? 1 : x.estado) <= 0) return false;
            var tp = x.tipo_producto || {};
            return !!(tipos && tipos[x.key_tipo_producto]) || (!tipos && tp.tipo === "inventario");
        }).map(function (x) { return { descripcion: String(x.descripcion || "").trim(), precio: Number(x.precio_venta) || 0, tienda: true }; });
    }

    function deFamilia(cat, f) { return (cat || []).filter(function (p) { return p.familia === f; }); }

    /* Referencias del país: el pase de un día y el plan de un mes «de lista» (el más caro de los mensuales comunes). */
    function referencias(cat) {
        var pases = deFamilia(cat, "pase").filter(function (p) { return p.dias === 1; });
        var mes = deFamilia(cat, "mensual").filter(function (p) { return p.dias >= 28 && p.dias <= 31 || !p.dias; });
        var enCaja = mes.filter(function (p) { return p.caja; });
        var base = (enCaja.length ? enCaja : mes).slice().sort(function (a, b) { return b.precio - a.precio; })[0] || null;
        return { diario: pases.sort(function (a, b) { return a.precio - b.precio; })[0] || null, mensual: base };
    }

    /* Las cuentas que usa la vendedora para decir el precio. Nada se inventa: sale del precio y los días del sistema. */
    function cuentas(p, ref) {
        var d = p.dias || 30, personas = p.personas || 1, r = { porDia: null, porPersona: null, pasesQueLoPagan: null, ahorro: null, meses: null };
        if (!(p.precio > 0)) return r;
        r.porPersona = personas > 1 ? p.precio / personas : null;
        r.porDia = d > 1 ? p.precio / personas / d : null;
        if (ref && ref.diario && d >= 7 && ref.diario.precio > 0) r.pasesQueLoPagan = Math.ceil(p.precio / personas / ref.diario.precio);
        if (ref && ref.mensual && d >= 60) {
            r.meses = Math.round(d / 30);
            var normal = ref.mensual.precio * r.meses * personas;
            if (normal > p.precio) r.ahorro = normal - p.precio;
        }
        return r;
    }

    function nota(respuestas, preguntas) {
        var bien = 0, total = (preguntas || []).length;
        (preguntas || []).forEach(function (q, i) { if (respuestas && respuestas[i] === q.correcta) bien++; });
        var pct = total ? Math.round(bien * 100 / total) : 0;
        return { bien: bien, total: total, pct: pct, aprobado: total > 0 && pct >= 80 };
    }

    /* Rellena {nombre}, {atc}, {plan}, {precio}… Lo que falta queda como un hueco visible para completar a mano. */
    function rellenar(texto, datos) {
        return String(texto || "").replace(/\{(\w+)\}/g, function (m, k) { var v = datos && datos[k]; return v == null || v === "" ? "____" : String(v); });
    }

    var API = { norm: norm, diasDe: diasDe, familia: familia, limpiar: limpiar, deInventario: deInventario, deFamilia: deFamilia, referencias: referencias, cuentas: cuentas, nota: nota, rellenar: rellenar };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.ESCUELA_LOGICA = API;
})(typeof window !== "undefined" ? window : this);
