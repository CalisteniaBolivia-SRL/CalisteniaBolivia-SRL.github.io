/* Lectura en vivo del ERP nuevo (S-ERP) desde el navegador: CM_SERP.leer({service, component, type, …}) → filas.
   Solo lee: nunca manda registro, editar ni anular. No guarda nada. serp.servisofts.com tiene dos direcciones y una puede
   no responder: se reintenta hasta 3 veces. */
(function () {
    "use strict";
    var URL_WS = "wss://serp.servisofts.com/ws/", MARCA = "---SSofts---", cx = null, n = 0;
    var EMPRESA = window.CM_PAIS === "paraguay" ? "3433c7d4-a626-44de-b825-f924334e679c" : "d4118f82-0b0a-44e3-8525-73df48be69db";
    function abrir() {
        return new Promise(function (ok, mal) {
            var ws, buf = "", listo = false, esp = {};
            var reloj = setTimeout(function () { if (!listo) { try { ws.close(); } catch (e) {} mal(new Error("El ERP nuevo no respondió.")); } }, 15000);
            try { ws = new WebSocket(URL_WS); } catch (e) { clearTimeout(reloj); mal(e); return; }
            ws.onerror = function () { if (!listo) { clearTimeout(reloj); mal(new Error("No se pudo conectar con el ERP nuevo.")); } };
            ws.onclose = function () { cx = null; Object.keys(esp).forEach(function (k) { esp[k](null); }); esp = {}; };
            ws.onmessage = function (ev) {
                buf += String(ev.data);
                for (var i; (i = buf.indexOf(MARCA)) >= 0;) {
                    var crudo = buf.slice(0, i).split("---SSkey---")[0], m; buf = buf.slice(i + MARCA.length);
                    try { m = JSON.parse(crudo); } catch (e) { continue; }
                    if (!listo && m.component === "servicio" && m.type === "init") { listo = true; clearTimeout(reloj); ok({ ws: ws, esp: esp }); continue; }
                    var f = esp[m._ssocket_promise]; if (f) { delete esp[m._ssocket_promise]; f(m); }
                }
            };
        });
    }
    function conexion(i) { return abrir().catch(function (e) { if (i < 3) return conexion(i + 1); throw e; }); }
    function leer(cuerpo) {
        if (!/^get/.test(cuerpo.type || "")) return Promise.reject(new Error("Solo lectura."));
        cx = cx || conexion(1).catch(function (e) { cx = null; throw e; });
        return cx.then(function (c) {
            return new Promise(function (ok, mal) {
                var id = "cm" + Date.now().toString(36) + (n++), t = setTimeout(function () { delete c.esp[id]; mal(new Error("El ERP nuevo tardó demasiado.")); }, 45000);
                c.esp[id] = function (r) {
                    clearTimeout(t);
                    if (!r || r.estado !== "exito") return mal(new Error("El ERP nuevo no devolvió los datos."));
                    var d = r.data || []; ok(Array.isArray(d) ? d : Object.keys(d).map(function (k) { return d[k]; }));
                };
                c.ws.send(JSON.stringify(Object.assign({ version: "1.0", estado: "cargando", key_empresa: EMPRESA, _ssocket_promise: id }, cuerpo)) + "\n");
            });
        });
    }
    window.CM_SERP = { leer: leer };
})();
