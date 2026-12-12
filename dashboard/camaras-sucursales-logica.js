/* Cámaras por sucursal · lógica pura (sin pantalla ni red), para poder probarla sola.
   Cada sucursal tiene un grabador Dahua; cada cámara se nombra en el puente «Sucursal - Cámara» (así las agrupa el muro). */
(function (raiz) {
    "use strict";
    var L = {};
    L.PASOS = [
        ["usuario", "Usuario de solo vista en vivo creado en el grabador (para el centro de mando)"],
        ["ddns", "Dirección fija del grabador (DDNS o IP pública fija)"],
        ["puerto", "Puerto de video (RTSP, 554) abierto en el módem de la sucursal"],
        ["filtro", "Acceso limitado a la IP de la oficina (filtro IP del grabador)"]
    ];
    L.limpiar = function (t, n) { return String(t == null ? "" : t).replace(/\s+/g, " ").trim().slice(0, n || 60); };
    /* Dirección del grabador: dominio o IP, sin http://, sin usuario ni rutas. */
    L.direccionValida = function (d) { return /^(?=.{3,120}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(String(d || "")); };
    L.puerto = function (p) { p = parseInt(p, 10); return p >= 1 && p <= 65535 ? p : 554; };
    /* Nombre en el puente. El guion separa sucursal de cámara: en el nombre de la sucursal se cambia por espacio. */
    L.nombreCamara = function (suc, cam) { return L.limpiar(String(suc.nombre).replace(/\s+-\s+/g, " "), 40) + " - " + (L.limpiar(cam.nombre, 40) || "Cámara " + cam.n); };
    L.camaras = function (suc) { return (suc.camaras || []).filter(function (c) { return c && c.n >= 1 && c.n <= 64; }); };
    /* Dirección de video del grabador Dahua para un canal. subtype=1 = imagen liviana (para ver muchas a la vez). */
    L.rtsp = function (suc, cam, usuario, clave) {
        return "rtsp://" + encodeURIComponent(usuario) + ":" + encodeURIComponent(clave) + "@" + suc.direccion + ":" + L.puerto(suc.puerto) + "/cam/realmonitor?channel=" + cam.n + "&subtype=1";
    };
    L.validar = function (suc) {
        if (L.limpiar(suc.nombre).length < 2) return "Escribí el nombre de la sucursal.";
        if (!L.direccionValida(suc.direccion)) return "La dirección del grabador es un dominio o una IP, sin http:// (ej.: berea.dyndns.org o 200.87.10.20).";
        if (!L.camaras(suc).length) return "Indicá cuántas cámaras tiene el grabador.";
        return "";
    };
    /* Arma la lista de cámaras a partir de una cantidad, conservando los nombres ya puestos. */
    L.conCantidad = function (suc, n) {
        n = Math.max(1, Math.min(64, parseInt(n, 10) || 1));
        var viejas = {}; (suc.camaras || []).forEach(function (c) { viejas[c.n] = c.nombre || ""; });
        var out = []; for (var i = 1; i <= n; i++) out.push({ n: i, nombre: viejas[i] || "" });
        return out;
    };
    /* Estado de una sucursal contra lo que el puente tiene cargado (lista de nombres) y la última prueba de imagen. */
    L.estado = function (suc, enPuente, prueba) {
        var cams = L.camaras(suc), nombres = cams.map(function (c) { return L.nombreCamara(suc, c); });
        if (!enPuente) return { tono: "", texto: "Sin puente a la vista", cargadas: 0, total: cams.length, faltan: nombres };
        var faltan = nombres.filter(function (n) { return enPuente.indexOf(n) < 0; }), cargadas = nombres.length - faltan.length;
        if (!cargadas) return { tono: "warn", texto: "Pendiente de ligar", cargadas: 0, total: cams.length, faltan: faltan };
        var base = cargadas < cams.length ? "Ligada a medias · " + cargadas + " de " + cams.length + " cámaras" : "Ligada · " + cams.length + (cams.length === 1 ? " cámara" : " cámaras");
        if (prueba && prueba.total) {
            if (!prueba.ok) return { tono: "bad", texto: base + " · sin imagen", cargadas: cargadas, total: cams.length, faltan: faltan };
            if (prueba.ok < prueba.total) return { tono: "warn", texto: base + " · " + prueba.ok + " de " + prueba.total + " con imagen", cargadas: cargadas, total: cams.length, faltan: faltan };
            return { tono: "ok", texto: base + " · con imagen", cargadas: cargadas, total: cams.length, faltan: faltan };
        }
        return { tono: cargadas < cams.length ? "warn" : "ok", texto: base, cargadas: cargadas, total: cams.length, faltan: faltan };
    };
    /* Líneas para pegar a mano en go2rtc.yaml si el puente no deja cargarlas desde acá. Llevan la contraseña: no se guardan. */
    L.lineasYaml = function (suc, usuario, clave) {
        return L.camaras(suc).map(function (c) { return '  "' + L.nombreCamara(suc, c).replace(/"/g, "'") + '": ' + L.rtsp(suc, c, usuario, clave); }).join("\n");
    };
    L.pasosHechos = function (suc) { var p = suc.pasos || {}; return L.PASOS.filter(function (x) { return p[x[0]]; }).length; };
    L.id = function () { return "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };
    if (typeof module !== "undefined" && module.exports) module.exports = L; else raiz.CamarasSucursales = L;
})(typeof window !== "undefined" ? window : this);
