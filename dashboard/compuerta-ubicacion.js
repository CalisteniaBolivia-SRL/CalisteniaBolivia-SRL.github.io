/* Compuerta de ubicación del centro de mando: para usar el centro de mando (portal y módulos) con una sesión iniciada,
   el aparato tiene que dar permiso de ubicación (GPS). Un solo botón para aceptar. Acá NO se guarda ni se manda ninguna posición:
   solo se comprueba que el permiso esté dado. (La ubicación del equipo en su jornada se carga aparte, en el módulo Ubicación.)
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
        try {
            if (navigator.permissions && navigator.permissions.query) {
                navigator.permissions.query({ name: "geolocation" }).then(function (p) { window.__cmPermGeo = p; p.onchange = function () { verificar(); }; cb(p.state); }, function () { cb(null); });
                return;
            }
        } catch (e) {}
        cb(null);
    }
    /* Alcanza con que el permiso esté DADO: no hace falta que el GPS de esa compu responda (muchas compus de oficina no tienen). */
    function leer(cb) {
        permiso(function (st) {
            if (st === "granted") { cb(true, ""); return; }
            if (!navigator.geolocation) { cb(false, "sin-api"); return; }
            if (st === "denied") { cb(false, "denegado"); return; }
            navigator.geolocation.getCurrentPosition(function () { cb(true, ""); }, function (e) {
                if (e && e.code === 1) cb(false, "denegado");
                else if (e && e.code === 2) permiso(function (st2) { if (st2 === "granted") cb(true, ""); else cb(false, "apagado"); });
                else permiso(function (st3) { cb(st3 !== "denied", st3 === "denied" ? "denegado" : ""); });   /* tardó de más: no se bloquea por eso, salvo que esté bloqueado */
            }, { enableHighAccuracy: false, maximumAge: 60000, timeout: 15000 });
        });
    }
    function el(t, css, txt) { var e = document.createElement(t); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; return e; }
    /* Colores propios del cartel según el tema vigente (no depende de las variables del módulo: así nunca queda texto oscuro sobre fondo oscuro). */
    function paleta() {
        var claro = document.documentElement.getAttribute("data-theme") === "light";
        return claro ? { fondo: "#F4F5F7", tarjeta: "#FFFFFF", texto: "#1A1D21", suave: "#5B6169", linea: "#D5D8DD" } : { fondo: "#09090A", tarjeta: "#17181B", texto: "#FFFFFF", suave: "#B5B9BF", linea: "#2B2E33" };
    }
    function pintar() {
        if (estado.ok !== false) { if (capa) { capa.remove(); capa = null; document.documentElement.style.overflow = ""; } return; }
        if (!capa) {
            capa = el("div", "position:fixed;inset:0;z-index:2147482000;display:flex;align-items:center;justify-content:center;padding:20px;font-family:inherit");
            capa.setAttribute("role", "alertdialog"); capa.setAttribute("aria-live", "assertive");
            document.documentElement.style.overflow = "hidden"; document.body.appendChild(capa);
        }
        capa.textContent = ""; var P = paleta(); capa.style.background = P.fondo; capa.style.color = P.texto;
        var c = el("section", "max-width:460px;width:100%;padding:26px;background:" + P.tarjeta + ";color:" + P.texto + ";border:1px solid " + P.linea + ";border-left:4px solid #E30613;box-shadow:0 2px 12px rgba(0,0,0,.18)");
        c.appendChild(el("h2", "margin:0 0 10px;font-size:1.3rem", "Para entrar tenés que dar permiso de ubicación"));
        c.appendChild(el("p", "margin:0 0 10px", "Es obligatorio para usar el centro de mando. No guardamos tu ubicación acá: solo comprobamos que el permiso esté dado."));
        var m = estado.motivo;
        c.appendChild(el("p", "margin:0 0 16px;color:" + P.suave + ";font-size:.92rem", m === "denegado" ? "Tu navegador tiene la ubicación bloqueada para esta página. Tocá el candado de la barra de arriba, elegí «Permitir» en Ubicación y volvé a tocar el botón."
            : m === "apagado" ? "La ubicación del equipo está apagada. Prendela (en la compu: Configuración de Windows → Privacidad → Ubicación; en el celular: el GPS) y volvé a tocar el botón."
            : m === "sin-api" ? "Este navegador no permite leer la ubicación. Usá otro navegador o el celular."
            : "Tocá el botón y elegí «Permitir» cuando el navegador te pregunte."));
        var b = el("button", "font:inherit;font-weight:700;padding:12px 22px;border:0;background:#E30613;color:#fff;cursor:pointer", "Dar permiso");
        b.type = "button"; if (estado.probando) { b.textContent = "Probando…"; b.disabled = true; b.style.opacity = ".7"; }
        b.onclick = function () { b.textContent = "Probando…"; b.disabled = true; verificar(true); }; c.appendChild(b);
        var r = el("button", "font:inherit;font-weight:600;padding:12px 18px;margin-left:10px;border:1px solid " + P.linea + ";background:transparent;color:" + P.texto + ";cursor:pointer", "Ya lo permití: recargar");
        r.type = "button"; r.onclick = function () { location.reload(); }; c.appendChild(r);
        capa.appendChild(c);
    }
    var perro = null;
    function verificar(forzar) {
        if (!sesion()) return;
        if (estado.probando && !forzar) return;
        estado.probando = true; if (forzar) pintar();
        clearTimeout(perro); perro = setTimeout(function () { if (estado.probando) { estado.probando = false; pintar(); } }, 25000);   /* si el navegador no contesta nunca, no se queda "Probando…" */
        leer(function (ok, motivo) { clearTimeout(perro); estado.probando = false; var cambio = estado.ok !== ok || estado.motivo !== motivo; estado.ok = ok; estado.motivo = motivo; if (cambio || forzar) pintar(); });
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
