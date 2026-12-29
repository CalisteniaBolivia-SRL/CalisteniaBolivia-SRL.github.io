/* CRM · pantalla (Bolivia y Paraguay, el mismo módulo). Abre cada módulo que ya existe en su pestaña, embebido, con sus permisos. */
(function () {
    "use strict";
    var U = window.CM_USUARIO, M = window.CM_MODULOS, L = window.CRM_LOG, PAIS = window.CM_PAIS === "paraguay" ? "paraguay" : "bolivia";
    if (!U) return;
    var $ = function (i) { return document.getElementById(i); }, K = "cm_crm_ult_" + PAIS, SEC = [], act = null, marcos = {};
    function el(tag, at, hijos) {
        var e = document.createElement(tag);
        Object.keys(at || {}).forEach(function (k) { var v = at[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v); else if (v != null) e.setAttribute(k, v); });
        (hijos || []).forEach(function (h) { if (h) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    /* Los mismos permisos y módulos por rol con los que arma sus tarjetas el portal (acceso.js). */
    function permisos() {
        if (PAIS === "bolivia") return U.tableros || [];
        return (U.tableros_py || []).concat((U.tableros || []).indexOf("direccion") >= 0 ? ["todo"] : []);
    }
    function porRol() { try { var r = JSON.parse(localStorage.getItem("cm_por_rol") || "null"); return r && U.key_usuario && String(r.uid) === String(U.key_usuario) ? r : null; } catch (e) { return null; } }
    function direccion() { return (U.tableros || []).indexOf("direccion") >= 0; }
    function armar() {
        var r = porRol(), mods = r && r.modulos && Array.isArray(r.modulos[PAIS]) ? r.modulos[PAIS] : null;
        if (window.HOLD && HOLD.esDueno(U.key_usuario)) mods = null;   // Dirección General ve todo siempre
        /* Sin saber qué rol tiene, no se muestra de más: el portal lo averigua al entrar. */
        if (!r && !direccion()) return null;
        var F = M.filtrar({ pais: PAIS, permisos: permisos(), modulos: mods });
        return L.armar({ pais: PAIS, permisos: permisos(), modulos: F.pant.concat(F.tabs), direccion: direccion(), sinDatos: function (m) { return PAIS === "paraguay" && !m.datosPY; } });
    }
    function seccion(id) { return SEC.filter(function (s) { return s.id === id; })[0]; }
    function nota(titulo, texto) { $("crm-marcos").appendChild(el("div", { class: "crm-nota", role: "status" }, [el("h2", { text: titulo }), el("p", { text: texto })])); }
    function menu(ver) { $("crm").classList.toggle("is-menu", ver); $("crm-abrir").setAttribute("aria-expanded", ver ? "true" : "false"); }

    /* La sesión de datos de Calistenia (Bolivia) se pide una vez para todo el CRM; si vuelve sin sesión, no insiste: el módulo avisa solo. */
    function ingresar() { return window.CM ? window.CM.iniciarSesion("crm.html" + location.search + location.hash) : null; }
    function hayDatos(t) {
        if (!t.datos || !window.CM || window.CM.conSesion()) return true;
        var antes = 0; try { antes = Number(sessionStorage.getItem("cm_crm_ing")) || 0; } catch (e) {}
        if (Date.now() - antes < 120000) return true;
        try { sessionStorage.setItem("cm_crm_ing", String(Date.now())); } catch (e) {}
        ingresar(); return false;
    }
    function marco(s, t, src) {
        var k = s.id + "/" + t.id, f = marcos[k];
        if (f) { if (src) f.contentWindow.location.replace(new URL(src, location.href).href); return f; }   // replace: que «atrás» vuelva a la pestaña anterior
        f = marcos[k] = el("iframe", { title: s.nombre + ": " + t.nombre, src: src || t.src, allow: "geolocation; microphone; camera; clipboard-write; fullscreen" });
        /* Si el módulo manda a otra página (sin permiso, sesión vencida o un botón que cambia de módulo), se abre donde corresponde. */
        f.addEventListener("load", function () {
            var u; try { u = f.contentWindow.location.href; } catch (e) { return; }
            if (/^about:/.test(u) || /[?&]embebido=1\b/.test(u)) return;
            f.remove(); delete marcos[k]; abrirEnlace(u);
        });
        $("crm-marcos").appendChild(f); return f;
    }
    /* o: { src, hash } para abrir una parte puntual del módulo. */
    function abrir(sec, tab, o) {
        o = o || {}; var s = seccion(sec); if (!s) return;
        var t = s.tabs.filter(function (x) { return x.id === tab; })[0] || s.tabs[0], ruta = "#" + s.id + (t ? "/" + t.id : "");
        act = { sec: s.id, tab: t ? t.id : "" };
        if (location.hash !== ruta) history[o.inicio ? "replaceState" : "pushState"](null, "", location.pathname + location.search + ruta);
        try { if (t) localStorage.setItem(K, ruta); } catch (e) {}
        [].forEach.call($("crm-menu").querySelectorAll("button"), function (b) { if (b.dataset.id === s.id) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
        $("crm-donde").textContent = s.nombre; menu(false);
        var nav = $("crm-tabs"); nav.textContent = ""; nav.hidden = s.tabs.length < 2; nav.style.display = nav.hidden ? "none" : "";
        s.tabs.forEach(function (x) { nav.appendChild(el("button", { type: "button", role: "tab", "aria-selected": x === t ? "true" : "false", text: x.nombre, onclick: function () { abrir(s.id, x.id); } })); });
        var on = nav.querySelector("[aria-selected=true]"); if (on && !nav.hidden) nav.scrollLeft = on.offsetLeft - 40;
        [].forEach.call($("crm-marcos").querySelectorAll(".crm-nota"), function (n) { n.remove(); });
        Object.keys(marcos).forEach(function (k) { marcos[k].hidden = true; });
        document.title = s.nombre + " · CRM · Calistenia Company";
        if (!t) { nota(s.nombre, "En preparación: " + s.que.charAt(0).toLowerCase() + s.que.slice(1) + ". Se arma en la fase " + s.fase + " del CRM. Por ahora esta parte la ve solo Dirección."); return; }
        if (!hayDatos(t)) return;
        var habia = !!marcos[s.id + "/" + t.id], f = marco(s, t, o.recargar || (!habia && o.src) ? o.src : null); f.hidden = false;
        if (habia && !o.recargar && o.hash) try { f.contentWindow.location.replace(f.contentWindow.location.href.split("#")[0] + "#" + o.hash); } catch (e) {}
    }
    function abrirEnlace(url) {
        var u = new URL(url, location.href), r = u.origin === location.origin && /\/dashboard\//.test(u.pathname) ? L.resolver(SEC, u.href, PAIS) : null;
        if (r) abrir(r.sec, r.tab, r); else location.href = u.href;
    }
    /* ¿Esta persona tiene Contactos? Los chats muestran «Buscar su ficha» solo en ese caso. */
    function fichas() { var s = seccion("contactos"); return !!s && s.tabs.some(function (t) { return t.id === "clientes"; }); }
    window.CM_CRM = { abrirEnlace: abrirEnlace, ingresar: ingresar, fichas: fichas };

    function pintar() {
        var s = armar(); $("cm-quien").textContent = U.nombre || "";
        if (!s) { nota("Falta cargar tus módulos", "Volvé al centro de mando y entrá al CRM desde ahí."); return; }
        SEC = s;
        if (!SEC.length) { nota("No tenés secciones del CRM", "Tu rol no tiene módulos del CRM en " + (PAIS === "paraguay" ? "Paraguay" : "Bolivia") + ". Pedile a Dirección que los elija en Roles."); return; }
        SEC.forEach(function (x) { $("crm-menu").appendChild(el("button", { type: "button", "data-id": x.id, title: x.que, onclick: function () { abrir(x.id, ((act || {}).sec === x.id && act.tab) || null); } }, [x.nombre, x.tabs.length ? null : el("small", { text: "En preparación" })])); });
        var ult = null; try { ult = localStorage.getItem(K); } catch (e) {}
        var d = L.destino(SEC, location.hash, ult); abrir(d.sec, d.tab, { inicio: true });
    }
    /* Cuántos interesados esperan: libres para tomar o con la próxima acción para hoy. Si el servidor no responde, no se muestra nada. */
    function avisar() {
        var v = seccion("ventas"), c = window.CM_FIREBASE_CONFIG; if (!v || !v.tabs.some(function (t) { return t.id === "embudo"; }) || !window.CMFB || !window.firebase) return;
        Promise.resolve(CMFB.listo).then(function () { return firebase.auth().currentUser.getIdToken(); }).then(function (t) {
            return fetch("https://southamerica-east1-" + ((c && c.projectId) || "centro-de-comando-a57cf") + ".cloudfunctions.net/crm", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }, body: JSON.stringify({ pais: PAIS, accion: "aviso" }) });
        }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
            var b = $("crm-menu").querySelector("[data-id=ventas]"); if (!d || !b) return;
            var x = b.querySelector("small"), t = [d.libres && d.libres + (d.libres === 1 ? " interesado sin tomar" : " interesados sin tomar"), d.para_hoy && d.para_hoy + " para hoy"].filter(Boolean).join(" · "); if (x) x.remove(); if (t) b.appendChild(el("small", { text: t }));
        }).catch(function () {});
    }
    $("crm-abrir").addEventListener("click", function () { menu(!$("crm").classList.contains("is-menu")); });
    window.addEventListener("hashchange", function () { var d = SEC.length ? L.destino(SEC, location.hash, null) : null; if (d && (d.sec !== act.sec || d.tab !== act.tab)) abrir(d.sec, d.tab, { inicio: true }); });
    pintar(); avisar(); setInterval(avisar, 600000);
})();
