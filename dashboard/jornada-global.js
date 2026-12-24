/* =====================================================================================================
   Jornada y registro de ingreso · para TODOS los usuarios, en todas las pantallas del centro de mando.
   Lo carga cm-firebase.js (una sola vez por página). Lo que hace:
   - Al abrir el portal (index) sin jornada en curso, pide registrar el ingreso: queda guardada la hora y el lugar del primer
     ingreso del día (ub_ingreso, una sola vez por día) y empieza la jornada: la última ubicación (ub_vivo) se manda cada ~2 min.
   - La jornada sigue sola al pasar de una pantalla a otra (el estado vive en el navegador) y muestra una franja abajo con
     «Terminar jornada». Se corta al terminar, al salir del centro de mando, a las 14 horas o al cambiar el día.
   - Un navegador no sigue la ubicación con la pantalla bloqueada o la página cerrada.
   Bolivia y Paraguay: py_ub_vivo / py_ub_ingreso cuando la página es de Paraguay.
   ===================================================================================================== */
(function () {
    "use strict";
    if (window.JORNADA || window.top !== window.self) return;
    var V = window.RUTA_VIVO_LOGICA;
    if (!V) return;
    var PY = window.CM_PAIS === "paraguay";
    var S = { activa: false, watch: null, ult: null, ultPos: null, inicio: "", acepto: "", lock: null, error: "", enviadas: 0, oyentes: [], sucs: null, ingreso: null, listo: false };

    function db() { return firebase.firestore(); }
    function col(n) { return db().collection((PY ? "py_" : "") + n); }
    function uid() { return window.CMFB ? CMFB.usuarioKey() : ""; }
    function nombre() { return (window.CM_USUARIO && CM_USUARIO.nombre) || (window.CMFB && CMFB.nombre()) || ""; }
    function rol() { return V.rolDe(function (r) { return CMFB.tieneRolPais(r); }); }
    /* Supervisores: tracker en vivo (posición cada 10-30 s y recorrido del día). El resto, como siempre (cada ~2 min). */
    function vivo() { try { return !!(V.enVivo && V.enVivo(rol().id)); } catch (e) { return false; } }
    /* App «Capitalcorp Equipo» (Android): la jornada sigue con la pantalla apagada. La app recibe la sesión de la persona
       y manda la ubicación sola (ver app-equipo/). En el navegador común no existe window.CMApp y no cambia nada. */
    function enApp() { return !!(window.CMApp && typeof window.CMApp.empezar === "function"); }
    function appEmpezar() {
        if (!enApp() || !S.activa) return;
        try {
            var u = firebase.auth().currentUser; if (!u || !u.refreshToken) return;
            u.getIdTokenResult().then(function (t) {
                var r = rol(), o = firebase.app().options;
                var cfg = { uid: uid(), nombre: String(nombre()).slice(0, 80), rol: r.id, rol_nombre: r.nombre, py: PY, inicio: S.inicio, acepto: S.acepto,
                    apiKey: o.apiKey, proyecto: o.projectId, refresh: u.refreshToken, vence: Number(t.claims.vence) || 0 };
                S.app = !!window.CMApp.empezar(JSON.stringify(cfg)); avisar();
            }, function () {});
        } catch (e) {}
    }
    function appTerminar() { if (enApp()) try { window.CMApp.terminar(); } catch (e) {} S.app = false; }
    function clave() { return "cm_jornada_" + (PY ? "py" : "bo") + "_" + uid(); }
    function hoy() { return V.diaLocal(Date.now(), PY); }
    function hora(iso) { try { return new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso)); } catch (e) { return ""; } }
    /* Qué módulo del sistema está mirando la persona (nombre del registro de módulos o título de la página). */
    function modulo() {
        try {
            var f = location.pathname.split("/").pop() || "index.html", lista = (window.CM_MODULOS && CM_MODULOS.lista) || [];
            if (f === "" || f === "index.html" || /\/dashboard\/?$/.test(location.pathname)) return "Portal (inicio)";
            for (var i = 0; i < lista.length; i++) { var m = lista[i], h = ""; try { h = String(m.href(PY ? "paraguay" : "bolivia")).split(/[?#]/)[0]; } catch (e) {} if (h && h === f) return m.tipo === "pantalla" ? "Muro · " + m.nombre : m.nombre; }
            return String(document.title || f).split(" · ")[0].slice(0, 60);
        } catch (e) { return ""; }
    }
    function guardarLocal() {
        try { if (S.activa) localStorage.setItem(clave(), JSON.stringify({ inicio: S.inicio, acepto: S.acepto, ult: S.ult })); else localStorage.removeItem(clave()); } catch (e) {}
    }
    function leerLocal() { try { return JSON.parse(localStorage.getItem(clave()) || "null"); } catch (e) { return null; } }
    function avisar() { S.oyentes.forEach(function (f) { try { f(); } catch (e) {} }); franja(); }

    /* ---------- envío ---------- */
    /* Ubicaciones de las sucursales: las del Mapa del grupo (ub_sedes), que configura Dirección. */
    var SEDES = [];
    function cargarSedes() { try { col("ub_sedes").doc(PY ? "paraguay" : "bolivia").get().then(function (d) { if (d.exists) SEDES = (d.data().lugares || []).map(function (x) { return { nombre: x.nombre, lat: x.lat, lon: x.lon, key: x.ref || x.nombre }; }); }, function () {}); } catch (e) {} }
    function sucursales() { var l = S.sucs ? S.sucs() : []; return l && l.length ? l : SEDES; }
    function enviar(pos, activo) {
        var d = V.armarDoc({ key: uid(), nombre: nombre(), rol: rol(), pos: pos, ahoraMs: Date.now(), activo: activo, inicio: S.inicio, acepto: S.acepto, sucursales: sucursales(), modulo: modulo() });
        return col("ub_vivo").doc(uid()).set(d).then(function () {
            S.ult = { lat: pos.lat, lon: pos.lon, t: Date.now() }; S.modEnviado = d.modulo || ""; S.enviadas++; S.error = ""; guardarLocal();
            /* Tracker en vivo: el supervisor deja además el recorrido del día (un punto por envío). Si falla, no corta nada. */
            if (activo && vivo() && V.punto) { try { col("ub_rec").doc(uid() + "_" + hoy()).set({ key_usuario: uid(), nombre: String(nombre()).slice(0, 80), dia: hoy(), p: firebase.firestore.FieldValue.arrayUnion(V.punto(pos, Date.now())) }, { merge: true }).catch(function () {}); } catch (e) {} }
        }, function (e) { S.error = e && e.code === "permission-denied" ? "No se pudo guardar tu ubicación (falta un permiso en la base). Avisale a Dirección." : "No se pudo guardar tu ubicación."; });
    }
    /* El registro de ingreso del día: se crea una sola vez; si ya existe, la base lo rechaza y no pasa nada. */
    function registrarIngreso(pos, sinUbic) {
        var dia = hoy(), marca = "cm_ingreso_" + (PY ? "py" : "bo") + "_" + uid() + "_" + dia;
        try { var previo = localStorage.getItem(marca); if (previo) { S.ingreso = previo; return Promise.resolve(); } } catch (e) {}
        var d = V.armarIngreso({ key: uid(), nombre: nombre(), rol: rol(), pos: pos, sinUbic: sinUbic, equipo: V.equipo ? V.equipo(navigator.userAgent) : "", ahoraMs: Date.now(), py: PY, acepto: S.acepto });
        return col("ub_ingreso").doc(uid() + "_" + dia).set(d).then(function () { S.ingreso = d.fecha; }, function () {
            return col("ub_ingreso").doc(uid() + "_" + dia).get().then(function (x) { if (x.exists) S.ingreso = x.data().fecha; }, function () {});
        }).then(function () { try { if (S.ingreso) localStorage.setItem(marca, S.ingreso); } catch (e) {} });
    }
    function alPosicion(p) {
        if (!S.activa) return;
        var pos = { lat: p.coords.latitude, lon: p.coords.longitude, prec: p.coords.accuracy, vel: p.coords.speed };
        S.ultPos = pos; if (!S.ult && S.error && /todavía|Sin señal/.test(S.error)) S.error = "";
        if (V.jornadaVencida(S.inicio, Date.now()) || V.diaLocal(Date.parse(S.inicio), PY) !== hoy()) { terminar(true); return; }
        if (!(window.CMFB && CMFB.sesionVigente())) { parar(); return; }
        var toca = vivo() && V.debeEnviarVivo ? V.debeEnviarVivo(S.ult, pos, Date.now()) : V.debeEnviar(S.ult, pos, Date.now());
        if (toca || (modulo() && modulo() !== S.modEnviado)) enviar(pos, true).then(avisar);
    }
    function alError(e) {
        S.error = e && e.code === 1 ? "No diste permiso de ubicación. Activalo en los ajustes del navegador para esta página." : "No se pudo leer la ubicación (probá con el GPS prendido y al aire libre).";
        avisar();
    }
    function pantallaPrendida() {
        try { if (navigator.wakeLock && navigator.wakeLock.request) navigator.wakeLock.request("screen").then(function (l) { S.lock = l; }, function () {}); } catch (e) {}
    }
    document.addEventListener("visibilitychange", function () { if (S.activa && document.visibilityState === "visible") pantallaPrendida(); });
    function seguir() {
        if (S.watch != null) navigator.geolocation.clearWatch(S.watch);
        S.watch = navigator.geolocation.watchPosition(alPosicion, alError, { enableHighAccuracy: true, maximumAge: vivo() ? 0 : 30000, timeout: 30000 });
        pantallaPrendida();
    }
    function parar() {
        if (S.watch != null && navigator.geolocation) navigator.geolocation.clearWatch(S.watch);
        S.watch = null; try { if (S.lock && S.lock.release) S.lock.release(); } catch (e) {} S.lock = null;
    }

    /* ---------- empezar / terminar ---------- */
    /* Funciona en cualquier celular, navegador o compu:
       1. Pide una posición rápida (sin exigir GPS fino, sirve la de los últimos 5 min). Hasta 15 s como máximo, conteste o no el navegador.
       2. Si la dio: entra con su lugar. Si no contestó o no tenía señal: entra igual y el ingreso queda «sin ubicación» con el motivo
          (Dirección lo ve); el seguimiento sigue intentando y la manda apenas la consiga.
       3. Solo no entra si la ubicación está BLOQUEADA (o el navegador no la tiene): ahí se explica cómo darla en ese celular.
       Nunca espera a internet: el ingreso se guarda por detrás (con mala señal la base lo manda cuando puede). */
    function ubicarRapido(cb) {
        if (!navigator.geolocation) { cb(null, "sin-api"); return; }
        var listo = false; function fin(p, m) { if (listo) return; listo = true; cb(p, m); }
        try {
            navigator.geolocation.getCurrentPosition(function (p) { fin({ lat: p.coords.latitude, lon: p.coords.longitude, prec: p.coords.accuracy }, ""); },
                function (e) { fin(null, e && e.code === 1 ? "denegado" : e && e.code === 2 ? "sin-senal" : "sin-respuesta"); },
                { enableHighAccuracy: false, maximumAge: 300000, timeout: 12000 });
        } catch (e) { fin(null, "sin-api"); return; }
        setTimeout(function () { fin(null, "sin-respuesta"); }, 15000);
    }
    function empezar(alTerminar) {
        S.error = "";
        ubicarRapido(function (pos, motivo) {
            if (motivo === "denegado" || motivo === "sin-api") {
                S.error = motivo === "denegado" ? "denegado" : "sin-api"; avisar();
                if (alTerminar) alTerminar(false, motivo); return;
            }
            S.activa = true; S.inicio = new Date().toISOString(); S.acepto = S.inicio; S.ult = null; S.enviadas = 0; S.ultPos = pos; guardarLocal();
            if (!pos) S.error = motivo === "sin-senal" ? "Sin señal de ubicación: se manda apenas el celular la consiga." : "El celular no dio la ubicación todavía: se manda apenas la consiga.";
            seguir();
            registrarIngreso(pos, pos ? "" : motivo).then(function () { return pos ? enviar(pos, true) : null; }).then(avisar, avisar);
            appEmpezar();
            avisar();
            if (alTerminar) alTerminar(true, motivo);
        });
    }
    function terminar(auto, sinEsperar) {
        appTerminar(); parar(); var pos = S.ultPos, estaba = S.activa; S.activa = false; guardarLocal();
        var fin = !estaba ? Promise.resolve() : pos ? enviar(pos, false) : col("ub_vivo").doc(uid()).set({ key_usuario: uid(), nombre: String(nombre()).slice(0, 80), rol: rol().id, rol_nombre: rol().nombre, lat: 0.00001, lon: 0.00001, prec: null, fecha: new Date().toISOString(), activo: false, inicio: S.inicio, acepto: S.acepto }).catch(function () {});
        S.terminoAuto = !!auto; avisar();
        return sinEsperar ? Promise.resolve() : Promise.resolve(fin).then(avisar);
    }
    /* Si había una jornada de hoy empezada, sigue sola al abrir otra pantalla. */
    function retomar() {
        if (S.activa || !navigator.geolocation) return;
        var g = leerLocal();
        if (!g || V.jornadaVencida(g.inicio, Date.now()) || V.diaLocal(Date.parse(g.inicio), PY) !== hoy()) { try { localStorage.removeItem(clave()); } catch (e) {} return; }
        S.activa = true; S.inicio = g.inicio; S.acepto = g.acepto || g.inicio; S.ult = g.ult || null; seguir(); avisar();
        if (window.CMFB && CMFB.listo) CMFB.listo.then(appEmpezar, function () {}); else appEmpezar();
    }

    /* ---------- piezas de pantalla (franja y aviso de ingreso) ---------- */
    var estilo = document.createElement("style");
    estilo.textContent = ".jg-franja{position:fixed;left:12px;bottom:12px;z-index:9998;display:flex;gap:10px;align-items:center;max-width:calc(100vw - 90px);padding:8px 12px;font:12px/1.3 system-ui,Arial,sans-serif;color:var(--kt-FFFFFF,#fff);background:var(--kb-17181B,#17181b);border:1px solid var(--kl-3A3E44,#3a3e44)}" +
        ".jg-franja b{color:var(--kt-6FBF95,#6fbf95);font-weight:600}.jg-franja button{font:inherit;color:inherit;background:transparent;border:1px solid var(--kl-3A3E44,#3a3e44);padding:3px 8px;cursor:pointer}" +
        ".jg-velo{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.6)}" +
        ".jg-caja{max-width:440px;width:100%;padding:20px;font:14px/1.5 system-ui,Arial,sans-serif;color:var(--kt-FFFFFF,#fff);background:var(--kb-0D0E10,#0d0e10);border:1px solid var(--kl-3A3E44,#3a3e44)}" +
        ".jg-caja h2{margin:0 0 8px;font-size:18px}.jg-caja p{margin:8px 0;color:var(--kt-D6D8DC,#d6d8dc)}.jg-caja label{display:flex;gap:8px;align-items:flex-start;margin:12px 0}.jg-caja input{width:18px;height:18px;flex:none;accent-color:#E30613}" +
        ".jg-acc{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.jg-acc button{font:inherit;padding:9px 14px;cursor:pointer;border:1px solid var(--kl-3A3E44,#3a3e44);background:transparent;color:inherit}.jg-acc .jg-si{background:#E30613;border-color:#E30613;color:#fff}.jg-acc button:disabled{opacity:.5;cursor:default}.jg-mal{color:var(--kt-E5736B,#e5736b)}";
    (document.head || document.documentElement).appendChild(estilo);
    var elFranja = null;
    function franja() {
        if (!document.body) return;
        if (!S.activa) { if (elFranja) { elFranja.remove(); elFranja = null; } return; }
        if (!elFranja) { elFranja = document.createElement("div"); elFranja.className = "jg-franja"; elFranja.setAttribute("role", "status"); document.body.appendChild(elFranja); }
        elFranja.textContent = "";
        var b = document.createElement("b"); b.textContent = "● Jornada en curso"; elFranja.appendChild(b);
        var t = document.createElement("span"); t.textContent = (S.app ? "sigue con la pantalla apagada · " : "") + "desde las " + hora(S.inicio) + (S.error && S.error !== "denegado" && S.error !== "sin-api" ? " · " + S.error : ""); elFranja.appendChild(t);
        var x = document.createElement("button"); x.type = "button"; x.textContent = "Terminar"; x.onclick = function () { if (confirm("¿Terminar tu jornada? Dejás de mandar tu ubicación.")) terminar(false); }; elFranja.appendChild(x);
    }
    var UA = navigator.userAgent || "", APP_INTERNA = !/CapitalcorpEquipo/.test(UA) && /FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|Line\/|Snapchat|; wv\)/i.test(UA);
    var IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1), ANDROID = /Android/i.test(UA);
    function ayuda(motivo) {
        if (APP_INTERNA) return "Estás dentro de otra app (Instagram, Facebook, TikTok…), que no deja dar la ubicación. Tocá «Copiar enlace» y abrilo en Chrome o Safari.";
        if (motivo === "sin-api") return "Este navegador no permite dar la ubicación. Tocá «Copiar enlace» y abrilo en Chrome o Safari.";
        if (IOS) return "La ubicación está bloqueada. En el iPhone: Ajustes → Privacidad y seguridad → Localización: activada, y en «Safari» (o «Chrome») elegí «Al usar la app». Volvé y tocá «Registrar ingreso».";
        if (ANDROID) return "La ubicación está bloqueada. Prendé la Ubicación del celular (bajá la barra de arriba) y tocá el candado o los ajustes al lado de la dirección → Permisos → Ubicación → Permitir. Después tocá «Registrar ingreso».";
        return "La ubicación está bloqueada. Tocá el candado de la barra de direcciones → Ubicación → Permitir y volvé a tocar «Registrar ingreso». En Windows también: Configuración → Privacidad → Ubicación.";
    }
    function aviso() {
        if (document.getElementById("jg-velo")) return;
        var velo = document.createElement("div"); velo.className = "jg-velo"; velo.id = "jg-velo";
        var c = document.createElement("div"); c.className = "jg-caja"; c.setAttribute("role", "dialog"); c.setAttribute("aria-modal", "true"); c.setAttribute("aria-label", "Registrar ingreso");
        var h = document.createElement("h2"); h.textContent = "Registrá tu ingreso"; c.appendChild(h);
        var p1 = document.createElement("p"); p1.textContent = "Al registrar tu ingreso queda guardada la hora y el lugar desde donde entrás (una vez por día) y empieza tu jornada: Dirección ve tu última ubicación mientras trabajás."; c.appendChild(p1);
        var p2 = document.createElement("p"); p2.textContent = "No se guarda un historial de recorridos. La jornada termina cuando tocás «Terminar», al salir del centro de mando o a las 14 horas. Dejá la página abierta: si bloqueás el celular, se corta."; c.appendChild(p2);
        var lb = document.createElement("label"), ck = document.createElement("input"); ck.type = "checkbox"; lb.appendChild(ck); lb.appendChild(document.createTextNode("Entiendo y estoy de acuerdo.")); c.appendChild(lb);
        var er = document.createElement("p"); er.className = "jg-mal"; c.appendChild(er);
        var ac = document.createElement("div"); ac.className = "jg-acc";
        var si = document.createElement("button"); si.type = "button"; si.className = "jg-si"; si.textContent = "Registrar ingreso"; si.disabled = true;
        var no = document.createElement("button"); no.type = "button"; no.textContent = "Ahora no";
        ck.onchange = function () { si.disabled = !ck.checked; };
        no.onclick = function () { velo.remove(); };
        var copiar = document.createElement("button"); copiar.type = "button"; copiar.textContent = "Copiar enlace"; copiar.style.display = "none";
        copiar.onclick = function () { var u = location.href; try { navigator.clipboard.writeText(u).then(function () { copiar.textContent = "Copiado: pegalo en Chrome o Safari"; }, function () { copiar.textContent = u; }); } catch (x) { copiar.textContent = u; } };
        si.onclick = function () {
            si.disabled = true; er.textContent = ""; var seg = 0;
            si.textContent = "Buscando tu ubicación…";
            var reloj = setInterval(function () { seg++; si.textContent = "Buscando tu ubicación… " + seg + " s"; }, 1000);
            empezar(function (ok, motivo) {
                clearInterval(reloj); si.textContent = "Registrar ingreso";
                if (ok) { velo.remove(); return; }
                er.textContent = ayuda(motivo); si.disabled = !ck.checked;
                if (APP_INTERNA || motivo === "sin-api") copiar.style.display = "";
            });
        };
        ac.appendChild(si); ac.appendChild(no); ac.appendChild(copiar); c.appendChild(ac); velo.appendChild(c); document.body.appendChild(velo);
    }
    function esPortal() { return /\/dashboard\/?$|\/dashboard\/index\.html$|^\/?$|\/index\.html$/.test(location.pathname) && !/[?&]embed=1/.test(location.search); }

    /* Al cerrar sesión se termina la jornada primero (después ya no se puede escribir). */
    function envolverSalida() {
        if (!window.CMFB || CMFB.__jg) return; CMFB.__jg = true;
        var orig = CMFB.salir;
        if (typeof orig === "function") CMFB.salir = function () { var a = arguments, self = this; return Promise.resolve(S.activa ? terminar(false) : null).catch(function () {}).then(function () { return orig.apply(self, a); }); };
    }

    window.JORNADA = {
        activa: function () { return S.activa; }, inicio: function () { return S.inicio; }, enviadas: function () { return S.enviadas; }, error: function () { return S.error === "denegado" || S.error === "sin-api" ? ayuda(S.error) : S.error; },
        ingreso: function () { return S.ingreso; }, empezar: empezar, terminar: terminar, retomar: retomar, rol: rol,
        alCambiar: function (f) { S.oyentes.push(f); }, sucursales: function (f) { S.sucs = f; }
    };

    function arrancar() {
        if (!window.CMFB) return;
        envolverSalida();
        CMFB.listo.then(function () {
            if (CMFB.sesionVigente()) cargarSedes();
            var intentos = 0;
            (function esperar() {
                if (window.CMFB && CMFB.sesionVigente()) {
                    retomar(); franja();
                    if (esPortal() && !S.activa) aviso();
                } else if (esPortal() && intentos++ < 300) setTimeout(esperar, 2000);   // en el portal puede ingresar en esta misma página
            })();
        });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", arrancar); else arrancar();
})();
