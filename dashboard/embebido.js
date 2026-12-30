/* Módulo abierto dentro del CRM (?embebido=1, en un marco de crm.html): sin barra ni título propios, y los enlaces a otros
   módulos cambian de pestaña en el CRM o abren la página completa, nunca un centro de mando adentro de otro.
   Abierto solo, o embebido en otro tablero, no hace nada. */
(function () {
    "use strict";
    if (!/[?&]embebido=1\b/.test(location.search) || window.top === window.self) return;
    var crm = null; try { crm = window.parent.CM_CRM || null; } catch (e) {}
    if (!crm) return;
    var R = document.documentElement; R.classList.add("embebido", "en-crm");
    var s = document.createElement("style");
    /* Del encabezado se va el título; los botones y filtros que tenga se quedan. */
    s.textContent = "html.en-crm .cm-barra, html.en-crm .tema-btn, html.en-crm #cm-fb-barra, html.en-crm .cb #cabecera, html.en-crm .cc-autorizar { display: none !important; }" +
        "html.en-crm .op-eyebrow, html.en-crm .op-titulo, html.en-crm .lg-eyebrow, html.en-crm .lg-title, html.en-crm .rp-eyebrow, html.en-crm .rp-titulo, html.en-crm .co-eyebrow, html.en-crm .co-title, html.en-crm .op-top .op-eyebrow ~ .op-muted, html.en-crm .lg-top .lg-eyebrow ~ .lg-muted, html.en-crm .rp-top .rp-eyebrow ~ .rp-muted { display: none !important; }" +
        "html.en-crm .op-top:not([hidden]):has(button, select, input) { display: flex !important; } html.en-crm .op-top, html.en-crm .lg-top, html.en-crm .rp-top, html.en-crm .co-top { padding-bottom: 0 !important; border-bottom: 0 !important; margin-bottom: 0 !important; }" +
        "html.en-crm .op, html.en-crm .lg, html.en-crm .rp, html.en-crm .co { padding-top: 16px !important; max-width: none !important; }" +
        "html.en-crm .cb-fit { height: calc(100vh - 24px); } @media (max-width: 760px) { html.en-crm .cb-fit { height: auto; overflow: visible; } }";
    document.head.appendChild(s);
    document.addEventListener("click", function (e) {
        var a = e.target && e.target.closest && e.target.closest("a[href]");
        if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || a.target === "_blank" || a.hasAttribute("download")) return;
        var u; try { u = new URL(a.href, location.href); } catch (x) { return; }
        if (!/^https?:$/.test(u.protocol) || (u.origin === location.origin && u.pathname === location.pathname && u.search === location.search)) return;
        e.preventDefault(); crm.abrirEnlace(u.href);
    });
    /* La sesión de Calistenia se renueva desde el CRM: la página de ingreso no se puede abrir dentro de un marco. */
    document.addEventListener("DOMContentLoaded", function () { if (window.CM) window.CM.iniciarSesion = function () { return crm.ingresar(); }; });
})();
