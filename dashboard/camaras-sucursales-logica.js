/* Cámaras por sucursal · lógica pura (sin pantalla ni red), para poder probarla sola.
   Cada sucursal tiene un grabador Dahua; cada cámara se nombra en el puente «Sucursal - Cámara» (así las agrupa el muro). */
(function (raiz) {
    "use strict";
    var L = {};
    /* Cómo llega el video del grabador al puente de la oficina:
       «directo» = dirección fija (DDNS/IP) + puerto 554 abierto en el módem de la sucursal;
       «p2p» = número de serie P2P del grabador (Dahua): un túnel en la computadora de la oficina lo alcanza sin tocar el módem. */
    L.PASOS_DIRECTO = [
        ["usuario", "Usuario de solo vista en vivo creado en el grabador (para el centro de mando)"],
        ["ddns", "Dirección fija del grabador (DDNS o IP pública fija)"],
        ["puerto", "Puerto de video (RTSP, 554) abierto en el módem de la sucursal"],
        ["filtro", "Acceso limitado a la IP de la oficina (filtro IP del grabador)"]
    ];
    L.PASOS_P2P = [
        ["usuario", "Usuario de solo vista en vivo creado en el grabador (para el centro de mando)"],
        ["p2p", "P2P activado en el grabador y número de serie anotado (Red → P2P, en el grabador o en el sobre del equipo)"],
        ["prueba", "Prueba hecha: el túnel de la oficina llega a este grabador (probar-p2p.ps1 dice «RTSP responde»)"]
    ];
    L.PASOS = L.PASOS_DIRECTO;
    L.esP2P = function (suc) { return !!suc && suc.modo === "p2p"; };
    L.pasos = function (suc) { return L.esP2P(suc) ? L.PASOS_P2P : L.PASOS_DIRECTO; };
    /* Número de serie P2P de Dahua: letras y números, 8 a 24 caracteres. */
    L.serieValida = function (x) { return /^[A-Z0-9]{8,24}$/.test(String(x || "").trim().toUpperCase()); };
    L.serie = function (x) { return String(x || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 24); };
    /* Puerto de esta computadora por el que el túnel P2P de cada sucursal deja ver el puerto 554 del grabador. */
    L.PUERTO_P2P_BASE = 15540;
    L.puertoLocal = function (p) { p = parseInt(p, 10); return p >= 1024 && p <= 65535 ? p : 0; };
    L.siguientePuertoLocal = function (sucursales) {
        var usados = {}; Object.keys(sucursales || {}).forEach(function (k) { var s = sucursales[k]; if (L.esP2P(s) && L.puertoLocal(s.puerto_local)) usados[s.puerto_local] = 1; });
        var p = L.PUERTO_P2P_BASE; while (usados[p]) p++; return p;
    };
    /* Dónde se mira el grabador, para mostrar en la lista. */
    L.destino = function (suc) { return L.esP2P(suc) ? "P2P · serie " + (suc.serie || "—") : suc.direccion + ":" + L.puerto(suc.puerto); };
    /* Archivo tuneles-p2p.txt de la computadora de la oficina: una línea «puerto serie» por sucursal en P2P. No se guarda: lleva el número de serie. */
    L.lineasTuneles = function (sucursales) {
        return Object.keys(sucursales || {}).map(function (k) { return sucursales[k]; })
            .filter(function (s) { return L.esP2P(s) && L.serieValida(s.serie) && L.puertoLocal(s.puerto_local); })
            .sort(function (a, b) { return a.puerto_local - b.puerto_local; })
            .map(function (s) { return s.puerto_local + " " + L.serie(s.serie) + "   # " + L.limpiar(s.nombre, 40); }).join("\n");
    };
    L.limpiar = function (t, n) { return String(t == null ? "" : t).replace(/\s+/g, " ").trim().slice(0, n || 60); };
    /* Dirección del grabador: dominio o IP, sin http://, sin usuario ni rutas. */
    L.direccionValida = function (d) { return /^(?=.{3,120}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(String(d || "")); };
    L.puerto = function (p) { p = parseInt(p, 10); return p >= 1 && p <= 65535 ? p : 554; };
    /* Nombre en el puente. El guion separa sucursal de cámara: en el nombre de la sucursal se cambia por espacio. */
    L.nombreCamara = function (suc, cam) { return L.limpiar(String(suc.nombre).replace(/\s+-\s+/g, " "), 40) + " - " + (L.limpiar(cam.nombre, 40) || "Cámara " + cam.n); };
    L.camaras = function (suc) { return (suc.camaras || []).filter(function (c) { return c && c.n >= 1 && c.n <= 64; }); };
    /* Dirección de video del grabador Dahua para un canal. subtype=1 = imagen liviana (para ver muchas a la vez). */
    L.rtsp = function (suc, cam, usuario, clave) {
        var host = L.esP2P(suc) ? "127.0.0.1:" + L.puertoLocal(suc.puerto_local) : suc.direccion + ":" + L.puerto(suc.puerto);   /* P2P: el túnel de la oficina */
        return "rtsp://" + encodeURIComponent(usuario) + ":" + encodeURIComponent(clave) + "@" + host + "/cam/realmonitor?channel=" + cam.n + "&subtype=1";
    };
    L.validar = function (suc) {
        if (L.limpiar(suc.nombre).length < 2) return "Escribí el nombre de la sucursal.";
        if (L.esP2P(suc)) { if (!L.serieValida(suc.serie)) return "El número de serie P2P son letras y números, de 8 a 24 caracteres (ej.: 7K0123ABCDEF45)."; if (!L.puertoLocal(suc.puerto_local)) return "Falta el puerto del túnel de la oficina."; }
        else if (!L.direccionValida(suc.direccion)) return "La dirección del grabador es un dominio o una IP, sin http:// (ej.: berea.dyndns.org o 200.87.10.20).";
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
    L.pasosHechos = function (suc) { var p = suc.pasos || {}; return L.pasos(suc).filter(function (x) { return p[x[0]]; }).length; };
    L.id = function () { return "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };
    if (typeof module !== "undefined" && module.exports) module.exports = L; else raiz.CamarasSucursales = L;
})(typeof window !== "undefined" ? window : this);
