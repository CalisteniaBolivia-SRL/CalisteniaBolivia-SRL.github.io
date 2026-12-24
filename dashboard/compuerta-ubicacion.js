/* Aviso de ubicación del centro de mando: a quien tiene sesión iniciada y no dio permiso de ubicación (GPS) le muestra una
   FRANJA arriba con «Dar permiso» y cómo darlo en su aparato. NO bloquea la pantalla: el 15/12/2026 el cartel a pantalla
   completa dejó afuera a todos (PCs sin GPS, ubicación de Windows apagada, navegadores que nunca contestan). Quién entra
   sin ubicación ya queda anotado en el registro de ingreso (jornada-global.js, `sin_ubic`), que ve Dirección.
   Acá NO se guarda ni se manda ninguna posición. (La ubicación del equipo en su jornada se carga aparte, en el módulo Ubicación.)
   No se aplica a: pantallas de teles y video wall (?kiosco, ?gira, ?pc, sesión de tele), páginas dentro de un marco, ni a quien todavía no inició sesión.
   Se carga sola desde tema.js, que ya está en todos los módulos. */
(function () {
    "use strict";
    var q = new URLSearchParams(location.search);
    if (q.get("kiosco") || q.get("gira") || q.get("pc") || q.get("sinubic")) return;
    try { if (window.self !== window.top) return; } catch (e) { return; }
    if (/\/ubicacion\.html$/.test(location.pathname)) return;   /* ese módulo ya tiene su propia compuerta */
    function sesion() { try { var s = JSON.parse(localStorage.getItem("cb_centro_mando") || "null"); return !!(s && s.vence > Date.now() && !s.tv);   /* la sesión de una tele (video wall) no pide ubicación */ } catch (e) { return false; } }
    var estado = { ok: null, motivo: "", probando: false }, capa = null;
    /* Estado del permiso según el navegador ("granted" | "denied" | "prompt"); null si el navegador no lo informa. Se guarda la referencia para no perder el aviso de cambios. */
    function permiso(cb) {
        var hecho = false; function una(v) { if (!hecho) { hecho = true; cb(v); } }
        try {
            if (navigator.permissions && navigator.permissions.query) {
                setTimeout(function () { una(null); }, 1500);   /* algunos navegadores nunca contestan esta consulta */
                navigator.permissions.query({ name: "geolocation" }).then(function (p) { window.__cmPermGeo = p; p.onchange = function () { verificar(); }; una(p.state); }, function () { una(null); });
                return;
            }
        } catch (e) {}
        una(null);
    }
    /* Alcanza con que el permiso esté DADO: no hace falta que el GPS de esa compu responda (muchas compus de oficina no tienen).
       Funciona igual en todos los celulares y navegadores:
       - Error 2 (sin señal) o 3 (tardó de más) solo pueden pasar DESPUÉS de dar el permiso: se entra.
       - iPhone (Safari) con «Permitir una vez» sigue informando «prompt»: se recuerda el último permiso dado (12 h) para no
         volver a preguntar a cada rato ni dejar a nadie trabado.
       - Si el navegador no contesta nunca (navegador de Instagram, Facebook o TikTok, algunos Samsung, o la ventanita quedó
         abierta), a los 10 s se entra igual, salvo que la ubicación esté bloqueada. Una respuesta que llegue después manda. */
    var RECUERDO = "cm_ubic_ok", DOCE_H = 12 * 3600 * 1000;
    function recordado() { try { return Date.now() - Number(localStorage.getItem(RECUERDO) || 0) < DOCE_H; } catch (e) { return false; } }
    function recordar() { try { localStorage.setItem(RECUERDO, String(Date.now())); } catch (e) {} }
    function leer(cb, pedir) {
        var listo = false;
        function fin(ok, motivo) { if (ok) recordar(); if (listo) { cb(ok, motivo, true); return; } listo = true; cb(ok, motivo, false); }
        permiso(function (st) {
            if (st === "granted") { fin(true, ""); return; }
            if (st === "denied") { fin(false, "denegado"); return; }
            if (!navigator.geolocation) { fin(false, "sin-api"); return; }
            if (!pedir && recordado()) { fin(true, ""); return; }   /* ya lo dio hace poco: no se vuelve a preguntar solo */
            try {
                navigator.geolocation.getCurrentPosition(function () { fin(true, ""); }, function (e) {
                    /* Error 1 también sale cuando el permiso del sitio está dado pero la ubicación de Windows (o del celular) está
                       apagada: Chrome lo informa igual. Solo se traba si el NAVEGADOR tiene el sitio bloqueado ("denied"). */
                    if (e && e.code === 1) permiso(function (st2) {
                        if (st2 === "denied") { try { localStorage.removeItem(RECUERDO); } catch (x) {} fin(false, "denegado"); }
                        else fin(true, "");
                    });
                    else fin(true, "");
                }, { enableHighAccuracy: false, maximumAge: 600000, timeout: 10000 });
            } catch (e) { fin(false, "sin-api"); return; }
            setTimeout(function () {
                if (listo) return;
                permiso(function (st2) { if (!listo) fin(st2 !== "denied", st2 === "denied" ? "denegado" : ""); });
            }, 10000);
        });
    }
    var UA = navigator.userAgent || "";
    var APP_INTERNA = !/CapitalcorpEquipo/.test(UA) && /FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|Line\/|Snapchat|; wv\)/i.test(UA);
    var IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var ANDROID = /Android/i.test(UA);
    function ayudaBloqueado() {
        if (APP_INTERNA) return "Estás dentro de otra app (Instagram, Facebook, TikTok…), que no deja dar la ubicación. Copiá el enlace con el botón de abajo y abrilo en Chrome o Safari.";
        if (IOS) return "En el iPhone: Ajustes → Privacidad y seguridad → Localización: que esté activada, y en «Safari» (o «Chrome») elegí «Al usar la app». Después volvé acá y tocá «Dar permiso».";
        if (ANDROID) return "Prendé la Ubicación del celular (bajá la barra de arriba). Después tocá el candado o los ajustes al lado de la dirección de la página → Permisos → Ubicación → Permitir, y tocá «Dar permiso».";
        return "Tocá el candado de la barra de arriba, elegí «Permitir» en Ubicación y volvé a tocar el botón. Si sigue igual, en Windows: Configuración → Privacidad → Ubicación.";
    }
    function el(t, css, txt) { var e = document.createElement(t); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; return e; }
    /* Colores propios del cartel según el tema vigente (no depende de las variables del módulo: así nunca queda texto oscuro sobre fondo oscuro). */
    function paleta() {
        var claro = document.documentElement.getAttribute("data-theme") === "light";
        return claro ? { fondo: "#F4F5F7", tarjeta: "#FFFFFF", texto: "#1A1D21", suave: "#5B6169", linea: "#D5D8DD" } : { fondo: "#09090A", tarjeta: "#17181B", texto: "#FFFFFF", suave: "#B5B9BF", linea: "#2B2E33" };
    }
    /* «Ocultar» esconde la franja hasta cerrar la pestaña (no cambia nada más: el ingreso igual queda «sin ubicación»). */
    function oculto() { try { return sessionStorage.getItem("cm_ubic_oculto") === "1"; } catch (e) { return false; } }
    function pintar() {
        if (estado.ok !== false || oculto()) { if (capa) { capa.remove(); capa = null; } return; }
        if (!capa) {
            capa = el("div", "position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147482000;width:min(640px,calc(100vw - 20px));font-family:inherit");
            capa.setAttribute("role", "status"); capa.setAttribute("aria-live", "polite");
            document.body.appendChild(capa);
        }
        capa.textContent = ""; var P = paleta();
        var c = el("section", "padding:12px 14px;background:" + P.tarjeta + ";color:" + P.texto + ";border:1px solid " + P.linea + ";border-left:4px solid #E30613;box-shadow:0 4px 16px rgba(0,0,0,.28);font-size:.9rem");
        c.appendChild(el("strong", "display:block;margin:0 0 4px;font-size:.95rem", "Activá la ubicación en este aparato"));
        var m = estado.motivo;
        c.appendChild(el("p", "margin:0 0 10px;color:" + P.suave, m === "denegado" ? ayudaBloqueado()
            : m === "sin-api" ? (APP_INTERNA ? ayudaBloqueado() : "Este navegador no permite leer la ubicación. Abrí el enlace en Chrome o Safari.")
            : estado.probando ? "Si te aparece un aviso, elegí «Permitir». Esperamos unos segundos…"
            : "Tocá «Dar permiso» y elegí «Permitir». Mientras tanto podés seguir usando el centro de mando; tu ingreso queda «sin ubicación»."));
        var fila = el("div", "display:flex;flex-wrap:wrap;gap:8px");
        var bs = "font:inherit;min-height:38px;padding:8px 14px;cursor:pointer;touch-action:manipulation;";
        var x = el("button", bs + "font-weight:600;border:1px solid " + P.linea + ";background:transparent;color:" + P.suave, "Ocultar");
        x.type = "button"; x.onclick = function () { try { sessionStorage.setItem("cm_ubic_oculto", "1"); } catch (e) {} pintar(); };
        var b = el("button", bs + "font-weight:700;border:0;background:#E30613;color:#fff", "Dar permiso");
        b.type = "button"; if (estado.probando) { b.textContent = "Esperando…"; b.disabled = true; b.style.opacity = ".7"; }
        b.onclick = function () { verificar(true); }; fila.appendChild(b);
        var r = el("button", bs + "font-weight:600;border:1px solid " + P.linea + ";background:transparent;color:" + P.texto, "Ya lo permití: recargar");
        r.type = "button"; r.onclick = function () { location.reload(); }; fila.appendChild(r);
        if (APP_INTERNA || m === "sin-api") {
            var k = el("button", bs + "font-weight:600;border:1px solid " + P.linea + ";background:transparent;color:" + P.texto, "Copiar enlace");
            k.type = "button";
            k.onclick = function () {
                var u = location.href;
                try { navigator.clipboard.writeText(u).then(function () { k.textContent = "Copiado: pegalo en Chrome o Safari"; }, function () { k.textContent = u; }); }
                catch (x) { k.textContent = u; }
            };
            fila.appendChild(k);
        }
        fila.appendChild(x);
        c.appendChild(fila);
        capa.appendChild(c);
    }
    var intento = 0;
    function verificar(forzar) {
        if (!sesion()) return;
        if (estado.probando && !forzar) return;   /* tocar el botón SIEMPRE arranca un intento nuevo, aunque otro haya quedado colgado */
        var mio = ++intento;
        estado.probando = true; if (forzar) pintar();
        leer(function (ok, motivo, tarde) {
            if (mio !== intento && !tarde) return;   /* un intento viejo que contesta mientras hay otro en curso */
            estado.probando = false; var cambio = estado.ok !== ok || estado.motivo !== motivo; estado.ok = ok; estado.motivo = motivo;
            if (cambio || forzar) pintar();
        }, !!forzar);
    }
    /* Mientras el cartel está puesto, mira cada 2 segundos si ya dieron el permiso (por el candado del navegador, por ejemplo) y lo saca solo. */
    function vigilar() { if (estado.ok !== false) return; permiso(function (st) { if (st === "granted" && estado.ok === false) { estado.ok = true; estado.motivo = ""; pintar(); } }); }
    function arrancar() {
        try { new MutationObserver(function () { if (estado.ok === false) pintar(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); } catch (x) {}
        verificar();
        document.addEventListener("visibilitychange", function () { if (!document.hidden) verificar(); });
        permiso(function () {});
        setInterval(vigilar, 2000);
        setInterval(function () { if (estado.ok === null) verificar(); }, 3000);   /* recién entró (ingreso sin recargar) */
        setInterval(verificar, 120000);   /* si después le quitan el permiso, vuelve a pedirlo */
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", arrancar); else arrancar();
})();
