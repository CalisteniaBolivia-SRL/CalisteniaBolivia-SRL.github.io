/* Conexión del centro de mando con el MCP de Calistenia Bolivia (https://calistenia.servisofts.com/mcp).
   - Inicio de sesión OAuth con PKCE: cada persona entra con su usuario de Calistenia.
   - Solo se piden permisos de lectura.
   - La sesión se guarda en localStorage (decisión de Dirección) para no volver a ingresar:
     dura mientras se use al menos una vez cada 30 días.
   - El refresh token cambia en cada uso: las pestañas se turnan para renovarlo (navigator.locks),
     porque si dos lo renuevan a la vez Calistenia anula la sesión. */
(function () {
    var BASE = "https://calistenia.servisofts.com";
    var MCP = BASE + "/mcp";
    var AUTHORIZE = BASE + "/mcp/authorize";
    var TOKEN = BASE + "/mcp/token";
    var REGISTER = BASE + "/mcp/register";
    var REDIRECT = (/\.web\.app$/.test(location.hostname) ? location.origin : "https://calisteniabolivia-srl.github.io") + "/dashboard/";   // la copia de respaldo vuelve a la copia
    var SCOPES = "calistenia:read clientes:read ventas:read caja:read reportes:read bancos:read facturacion:read molinetes:read";
    var PROTOCOLO = "2025-06-18";
    var K = { cliente: "cm_cliente", tokens: "cm_tokens", pkce: "cm_pkce" };

    /* La conexión con el ERP tarda medio segundo en abrirse: se empieza apenas carga la página, no con la primera consulta. */
    if (window.CM_PAIS !== "paraguay") try { var pre = document.createElement("link"); pre.rel = "preconnect"; pre.href = BASE; pre.crossOrigin = "anonymous"; document.head.appendChild(pre); } catch (e) {}

    function leer(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
    function guardar(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

    /* La conexión con Calistenia se guarda por usuario del ERP: quien ya la conectó una vez no vuelve a poner la
       contraseña de Calistenia, aunque presione Salir y vuelva a entrar con el ERP. Otro usuario del ERP en el
       mismo navegador no usa la conexión de otro. */
    function usuarioErp() { var s = leer("cb_centro_mando"); return s && s.usuario ? String(s.usuario).trim().toLowerCase() : ""; }
    function claveTokens(u) { return K.tokens + ":" + (u || usuarioErp() || "_"); }
    function leerTokens() {
        var t = leer(claveTokens());
        if (!t) {   /* conexión guardada con la versión anterior (una sola para todo el navegador): pasa al usuario actual */
            var viejo = leer(K.tokens);
            if (viejo && usuarioErp()) { guardar(claveTokens(), viejo); guardar(K.tokens, null); t = viejo; }
        }
        return t;
    }
    function escribirTokens(t, u) { guardar(claveTokens(u), t); }

    /* Sesión del ERP deslizante: mientras la persona use el sistema, no vence. */
    (function () {
        var s = leer("cb_centro_mando"), DIAS30 = 30 * 86400000;
        if (s && s.vence > Date.now() && s.vence - Date.now() < DIAS30 - 86400000) { s.vence = Date.now() + DIAS30; guardar("cb_centro_mando", s); }
    })();
    function azar(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return b64url(a); }
    function b64url(bytes) {
        var s = ""; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
        return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }
    function sha256(texto) { return crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)).then(function (h) { return b64url(new Uint8Array(h)); }); }
    function formulario(obj) { return Object.keys(obj).filter(function (k) { return obj[k] != null; }).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(obj[k]); }).join("&"); }

    /* Calistenia puede olvidar el registro de este navegador: ahí rechaza todo y la página de ingreso da error. Antes de ir a
       ingresar se le pregunta (con un permiso falso, que no abre nada): solo si dice que no lo conoce, se registra de nuevo. */
    function registroOlvidado(id) {
        return fetch(TOKEN, {
            method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: formulario({ grant_type: "refresh_token", refresh_token: "comprobar", client_id: id }), signal: hasta(8000)
        }).then(function (r) { return r.json(); }).then(function (d) { return !!d && d.error === "invalid_client"; }).catch(function () { return false; });
    }
    function cliente() {
        var c = leer(K.cliente);
        if (c && c.client_id) return registroOlvidado(c.client_id).then(function (olvidado) { if (!olvidado) return c.client_id; guardar(K.cliente, null); return registrar(); });
        return registrar();
    }
    function registrar() {
        return fetch(REGISTER, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                client_name: "Centro de mando Calistenia", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none",
                grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], scope: SCOPES
            })
        }).then(function (r) { return r.ok ? r.json() : r.text().then(function (t) { throw new Error("registro " + r.status + " " + t); }); })
          .then(function (d) { guardar(K.cliente, { client_id: d.client_id }); return d.client_id; });
    }

    /* Lleva al inicio de sesión de Calistenia y vuelve al portal; después el portal abre "volverA". */
    /* La página de ingreso no se abre dentro de un marco (Pulso ejecutivo, por ejemplo): se abre en la ventana completa y vuelve a esa página. */
    function ventana() { try { if (window.top !== window.self && window.top.location.origin === location.origin) return window.top; } catch (e) {} return window; }
    function iniciarSesion(volverA) {
        var v = ventana(); if (v !== window) volverA = v.location.pathname.split("/").pop() + v.location.search + v.location.hash;
        return cliente().then(function (clientId) {
            var verifier = azar(48), state = azar(24);
            return sha256(verifier).then(function (challenge) {
                guardar(K.pkce, { verifier: verifier, state: state, volverA: volverA || "", clientId: clientId, usuario: usuarioErp() });
                ventana().location.href = AUTHORIZE + "?" + formulario({
                    response_type: "code", client_id: clientId, redirect_uri: REDIRECT, scope: SCOPES, state: state,
                    code_challenge: challenge, code_challenge_method: "S256", resource: MCP
                });
            });
        });
    }

    function guardarTokens(d, u) {
        var t = { access: d.access_token, refresh: d.refresh_token, vence: Date.now() + (Number(d.expires_in) || 900) * 1000 };
        escribirTokens(t, u);
        return t;
    }

    /* En el portal: si la URL trae ?code=…, lo canjea por tokens. Devuelve a dónde seguir (o null). */
    function atenderVuelta() {
        var q = new URLSearchParams(location.search);
        if (!q.get("code") && !q.get("error")) return Promise.resolve(null);
        var p = leer(K.pkce);
        history.replaceState(null, "", location.pathname + location.hash);
        if (q.get("error")) return Promise.reject(new Error(q.get("error_description") || q.get("error")));
        if (!p || q.get("state") !== p.state) return Promise.reject(new Error("La respuesta del inicio de sesión no coincide. Intenta de nuevo."));
        return fetch(TOKEN, {
            method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: formulario({ grant_type: "authorization_code", code: q.get("code"), redirect_uri: REDIRECT, client_id: p.clientId, code_verifier: p.verifier, resource: MCP })
        }).then(function (r) { return r.ok ? r.json() : r.text().then(function (t) { throw new Error("token " + r.status + " " + t); }); })
          .then(function (d) { olvidarSaludo(); guardarTokens(d, p.usuario); guardar(K.pkce, null); return p.volverA || null; });
    }

    /* Ningún pedido espera para siempre: pasado el límite se corta y se avisa. «caida» = falla del servidor o de internet, no de permisos. */
    var T_CORTO = window.CM_ESPERA_CORTA || 20000, T_DATOS = window.CM_ESPERA_DATOS || 60000;
    function hasta(ms) { return window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined; }
    function caida(texto) { return Object.assign(new Error(texto), { caida: true }); }
    function deRed(e) { return e && (e.name === "TimeoutError" || e.name === "AbortError" || e.name === "TypeError") ? caida("El sistema de Calistenia no respondió a tiempo.") : e; }

    var renovando = null;
    function sinSesion() { return Object.assign(new Error("sin_sesion"), { sinSesion: true }); }
    function renovar(tVieja) {
        /* Ya dentro del turno: si otra pestaña renovó mientras esperábamos, usar ese token. */
        var t = leerTokens();
        if (!t) return Promise.reject(sinSesion());
        if (t.refresh !== tVieja.refresh || t.vence - Date.now() > 30000) return Promise.resolve(t.access);
        var c = leer(K.cliente);
        return fetch(TOKEN, {
            method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: formulario({ grant_type: "refresh_token", refresh_token: t.refresh, client_id: c && c.client_id, resource: MCP }), signal: hasta(T_CORTO)
        }).then(function (r) {
            /* Solo se descarta la conexión si Calistenia dice que ya no vale (400/401). Si el servidor falla un
               momento (5xx), se conserva y se reintenta en la próxima carga. */
            if (r.status === 400 || r.status === 401) { escribirTokens(null); throw sinSesion(); }
            if (!r.ok) throw caida("El servidor de Calistenia no respondió (" + r.status + ").");
            return r.json();
        }).then(function (d) { return guardarTokens(d).access; });
    }
    function acceso() {
        var t = leerTokens();
        if (!t) return Promise.reject(sinSesion());
        if (t.vence - Date.now() > 30000) return Promise.resolve(t.access);
        if (renovando) return renovando;
        /* Si otra pestaña quedó colgada con el turno, no se la espera para siempre: se le quita. */
        var pedirTurno = function (op) { return navigator.locks.request("cm-renovar-sesion", op, function () { return renovar(t).then(function (a) { return { a: a }; }, function (e) { return { e: e }; }); }); };
        var turno = (navigator.locks && navigator.locks.request)
            ? pedirTurno(hasta(T_CORTO + 5000) ? { signal: hasta(T_CORTO + 5000) } : {}).catch(function () { return pedirTurno({ steal: true }); }).then(function (r) { if (r.e) throw r.e; return r.a; })
            : renovar(t);
        renovando = Promise.resolve(turno).then(function (a) { renovando = null; return a; }, function (e) { renovando = null; throw deRed(e); });
        return renovando;
    }

    /* ----- Protocolo MCP (Streamable HTTP) ----- */
    /* Cada página saluda al servidor por su cuenta. No compartir el saludo entre páginas (se probó el 30/12/2026): si alguien
       sale de una pantalla mientras carga, esa conexión puede quedar rota y la siguiente pantalla no cargaría nada. */
    var sesionMcp = null, saludado = false, iniciando = null, idPedido = 1;
    function olvidarSaludo() { sesionMcp = null; saludado = false; }
    function leerRespuesta(r, id) {
        var tipo = r.headers.get("content-type") || "";
        if (tipo.indexOf("text/event-stream") >= 0) {
            return r.text().then(function (txt) {
                var msgs = [];
                txt.split(/\r?\n\r?\n/).forEach(function (bloque) {
                    var datos = bloque.split(/\r?\n/).filter(function (l) { return l.indexOf("data:") === 0; }).map(function (l) { return l.slice(5).trim(); }).join("\n");
                    if (datos) { try { msgs.push(JSON.parse(datos)); } catch (e) {} }
                });
                return msgs.filter(function (m) { return m.id === id; })[0] || msgs[msgs.length - 1];
            });
        }
        return r.text().then(function (t) { return t ? JSON.parse(t) : null; });
    }
    function enviar(cuerpo, conSesion) {
        return acceso().then(function (token) {
            var h = { "Content-Type": "application/json", "Accept": "application/json, text/event-stream", "Authorization": "Bearer " + token, "Mcp-Protocol-Version": PROTOCOLO };
            if (conSesion && sesionMcp) h["Mcp-Session-Id"] = sesionMcp;
            return fetch(MCP, { method: "POST", headers: h, body: JSON.stringify(cuerpo), signal: hasta(cuerpo.method === "tools/call" ? T_DATOS : T_CORTO) });
        });
    }
    function iniciarMcp(intento) {
        if (saludado) return Promise.resolve();
        if (iniciando) return iniciando;
        var id = idPedido++;
        iniciando = enviar({ jsonrpc: "2.0", id: id, method: "initialize", params: { protocolVersion: PROTOCOLO, capabilities: {}, clientInfo: { name: "centro-de-mando", version: "1.0" } } }, false)
            .then(function (r) {
                if (r.status === 401 && !intento) {   /* acceso vencido: se renueva una vez antes de pedir la contraseña */
                    var t = leerTokens(); if (t) { t.vence = 0; escribirTokens(t); }
                    throw { reintentar: true };
                }
                if (r.status === 401) { escribirTokens(null); throw Object.assign(new Error("sin_sesion"), { sinSesion: true }); }
                if (!r.ok) throw caida("No se pudo iniciar la conexión con Calistenia (" + r.status + ").");
                sesionMcp = r.headers.get("Mcp-Session-Id");
                return leerRespuesta(r, id);
            })
            .then(function (m) {
                if (m && m.result && m.result.protocolVersion) PROTOCOLO = m.result.protocolVersion;
                return enviar({ jsonrpc: "2.0", method: "notifications/initialized" }, true);
            })
            .then(function () { iniciando = null; saludado = true; }, function (e) { iniciando = null; olvidarSaludo(); if (e && e.reintentar) return iniciarMcp(1); throw deRed(e); });
        return iniciando;
    }

    /* Llama una herramienta del MCP y devuelve su respuesta ya convertida desde JSON. */
    function llamar(nombre, args, intento) {
        intento = intento || 0;
        return iniciarMcp().then(function () {
            var id = idPedido++, usada = sesionMcp;
            var otraVez = function () { if (sesionMcp === usada) olvidarSaludo(); return llamar(nombre, args, intento + 1); };   // si otra consulta ya saludó de nuevo, se usa ese saludo
            return enviar({ jsonrpc: "2.0", id: id, method: "tools/call", params: { name: nombre, arguments: args || {} } }, true).then(function (r) {
                /* 400/404: el servidor olvidó el saludo; 5xx: la conexión puede estar rota. Se saluda de nuevo y se prueba una vez más (son consultas de solo lectura). */
                if ((r.status === 404 || r.status === 400 || r.status >= 500) && intento < 1) return otraVez();
                if (r.status === 401 && intento < 1) {
                    var t = leerTokens(); if (t) { t.vence = 0; escribirTokens(t); }
                    return otraVez();
                }
                if (r.status === 401) { escribirTokens(null); throw Object.assign(new Error("sin_sesion"), { sinSesion: true }); }
                if (!r.ok) throw Object.assign(new Error("El servidor respondió " + r.status + " en " + nombre + "."), { caida: r.status >= 500 });
                return leerRespuesta(r, id).then(function (m) {
                    if (!m) throw new Error("Respuesta vacía de " + nombre + ".");
                    if (m.error) throw new Error(m.error.message || ("Error en " + nombre));
                    var res = m.result || {};
                    var texto = (res.content || []).filter(function (c) { return c.type === "text"; }).map(function (c) { return c.text; }).join("");
                    if (res.isError) throw new Error(texto || ("Error en " + nombre));
                    var dato = res.structuredContent != null ? res.structuredContent : texto;
                    if (typeof dato === "string") { try { dato = JSON.parse(dato); } catch (e) {} }
                    if (dato && typeof dato === "object" && !Array.isArray(dato) && Object.keys(dato).length === 1 && "result" in dato) dato = dato.result;
                    return dato;
                });
            }).catch(function (e) { e = deRed(e); if (e && e.caida && !e.probado && intento < 1) return otraVez(); if (e && e.caida) e.probado = true; throw e; });
        });
    }

    /* Memoria de consultas de solo lectura: lo que ya se leyó no se vuelve a pedir enseguida (las listas de clientes
       pesan miles de filas). Vive en la pestaña (memoria + sessionStorage) y se borra al salir. */
    var DURA = { clientes_vencidos: 15, clientes_por_vencer: 15, clientes_sin_asistir: 15, clientes_cumpleanos: 30, listar_paquetes: 30, listar_sucursales: 60, listar_servicios: 60, listar_ventas: 3,
        listar_clientes_activos: 10, ocupacion_por_horario: 30, frecuencia_asistencia: 30, asistencia_por_instructor: 15, comparar_asistencia: 10, listar_prorrogas: 10, listar_facturas: 10 };
    /* Reportes de un período ya cerrado (termina antes de ayer): no cambian, se guardan media hora. Los que llegan
       hasta hoy no se guardan: son los números en vivo. */
    var CERRADOS = { reporte_ventas: 1, reporte_asistencia: 1 };
    function minutos(nombre, args) {
        if (DURA[nombre]) return DURA[nombre];
        var h = args && args.hasta;
        if (CERRADOS[nombre] && /^\d{4}-\d{2}-\d{2}$/.test(h || "") && h < new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10)) return 30;
        return 0;
    }
    var MEM = {}, PREF = "cm.cache:";
    function claveCache(nombre, args) {
        var a = args || {}, o = {}; Object.keys(a).sort().forEach(function (k) { o[k] = a[k]; });
        return PREF + nombre + ":" + JSON.stringify(o);
    }
    function leerCache(k) {
        var c = MEM[k];
        if (!c) { try { c = JSON.parse(sessionStorage.getItem(k) || "null"); } catch (e) { c = null; } if (c) MEM[k] = c; }
        return c && c.vence > Date.now() ? c : null;
    }
    function guardarCache(k, min, dato) {
        var c = { vence: Date.now() + min * 60000, dato: dato }; MEM[k] = c;
        try { sessionStorage.setItem(k, JSON.stringify(c)); } catch (e) { /* sin lugar: queda solo en memoria */ }
    }
    function borrarCache() {
        MEM = {}; enCurso = {};
        try { Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf(PREF) === 0) sessionStorage.removeItem(k); }); } catch (e) {}
        /* Fotos instantáneas de los tableros (dash-motor.js): al salir no queda ninguna cifra en el navegador. */
        try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf("cm.foto:") === 0) localStorage.removeItem(k); }); } catch (e) {}
    }
    var enCurso = {};
    function copia(d) { return d == null ? d : JSON.parse(JSON.stringify(d)); }
    /* Como mucho 6 consultas a la vez: un tablero pide unas 20 al abrir y, todas juntas, saturan al servidor. */
    var MAX = 6, activas = 0, cola = [];
    function turno(fn) {
        return new Promise(function (ok, mal) {
            var correr = function () { activas++; var sig = function () { activas--; var s = cola.shift(); if (s) s(); };
                Promise.resolve().then(fn).then(function (d) { sig(); ok(d); }, function (e) { sig(); mal(e); }); };
            if (activas < MAX) correr(); else cola.push(correr);
        });
    }
    function llamarConMemoria(nombre, args) {
        var min = minutos(nombre, args), k = claveCache(nombre, args);
        if (!min) {
            /* sin memoria: igual, dos pedidos idénticos al mismo tiempo salen como uno solo */
            if (!enCurso[k]) enCurso[k] = turno(function () { return llamar(nombre, args); }).then(function (d) { delete enCurso[k]; return d; }, function (e) { delete enCurso[k]; throw e; });
            return enCurso[k].then(copia);
        }
        var c = leerCache(k);
        if (c) return Promise.resolve(copia(c.dato));
        if (!enCurso[k]) {
            enCurso[k] = turno(function () { return llamar(nombre, args); }).then(function (d) {
                delete enCurso[k];
                var err = d && typeof d === "object" && (d.estado === "error" || typeof d.error === "string");
                if (!err && d != null) guardarCache(k, min, d);
                return d;
            }, function (e) { delete enCurso[k]; throw e; });
        }
        return enCurso[k].then(copia);
    }

    /* Salir del portal NO borra la conexión con Calistenia: queda guardada para ese usuario del ERP. */
    function cerrarSesion() { guardar(K.pkce, null); olvidarSaludo(); borrarCache(); }
    function conSesion() { return !!leerTokens(); }

    /* token(): acceso vigente a Calistenia (lo usa el asistente para que Claude consulte el MCP con los permisos de este usuario). */
    window.CM = { iniciarSesion: iniciarSesion, atenderVuelta: atenderVuelta, llamar: llamarConMemoria, borrarMemoria: borrarCache, cerrarSesion: cerrarSesion, conSesion: conSesion, token: acceso };
})();
