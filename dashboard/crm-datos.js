/* CRM · lo que comparten Contactos y Embudo: pedidos a la función «crm», formatos y ventana. Los datos llegan de a páginas desde el servidor. */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", PAIS = PY ? "paraguay" : "bolivia";
    var URL_CRM = window.CM_CRM_URL || ("https://southamerica-east1-" + ((window.CM_FIREBASE_CONFIG && window.CM_FIREBASE_CONFIG.projectId) || "centro-de-comando-a57cf") + ".cloudfunctions.net/crm");
    var $ = function (i) { return document.getElementById(i); };
    function el(tag, at, hijos) {
        var e = document.createElement(tag);
        Object.keys(at || {}).forEach(function (k) { var v = at[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k === "value") e.value = v; else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v); else if (v === true) e.setAttribute(k, ""); else if (v != null && v !== false) e.setAttribute(k, v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function pedir(accion, datos, funcion) {
        var listo = window.CMFB && CMFB.listo ? CMFB.listo : Promise.resolve();
        return listo.then(function () { var u = firebase.auth().currentUser; if (!u) throw new Error("Tu sesión venció. Volvé a entrar al centro de mando."); return u.getIdToken(); }).then(function (t) {
            return fetch(funcion ? URL_CRM.replace(/crm$/, funcion) : URL_CRM, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }, body: JSON.stringify(Object.assign({ pais: PAIS, accion: accion }, datos || {})) });
        }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw Object.assign(new Error(j.error || "El servidor respondió " + r.status + "."), { datos: j }); return j; }); },
            function (e) { throw e && e.name === "TypeError" ? new Error("No se pudo conectar con el servidor. Revisá la conexión y probá de nuevo.") : e; });
    }
    function fecha(f) { var s = String(f || "").slice(0, 10).split("-"); return s.length === 3 ? s[2] + "/" + s[1] + "/" + s[0].slice(2) : "—"; }
    function plata(n) { return (PY ? "Gs " : "Bs ") + Math.round(Number(n) || 0).toLocaleString("es-BO"); }
    function tel(t) { var d = String(t || "").replace(/\D/g, ""); if (d.length < 7) return ""; if (PY) { d = d.replace(/^595/, "").replace(/^0+/, ""); return "595" + d; } return d.length === 8 ? "591" + d : d; }
    /* Abre WhatsApp con el número: lo escribe y lo manda la persona, el sistema no envía nada. */
    function contacto(t) { var n = tel(t); return n ? el("span", { class: "cd-tel" }, [el("a", { href: "https://wa.me/" + n, target: "_blank", rel: "noopener", text: "WhatsApp" }), el("a", { href: "tel:+" + n, text: "Llamar" })]) : null; }
    var CAPA = null, FOCO = null;
    function cerrar() { if (!CAPA) return; CAPA.remove(); CAPA = null; document.documentElement.style.overflow = ""; if (FOCO && FOCO.focus) FOCO.focus(); }
    function ventana(titulo, hijos) {
        cerrar(); FOCO = document.activeElement;
        var x = el("button", { type: "button", class: "op-btn", text: "Cerrar", onclick: cerrar });
        CAPA = el("div", { class: "cd-capa", onclick: function (e) { if (e.target === CAPA) cerrar(); } }, [el("section", { class: "cd-ventana", role: "dialog", "aria-modal": "true", "aria-label": titulo }, [el("header", {}, [el("h2", { text: titulo }), x])].concat(hijos))]);
        $("cd-capa").appendChild(CAPA); document.documentElement.style.overflow = "hidden"; x.focus(); return CAPA.firstChild;
    }
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") cerrar(); });
    window.CRMD = { PY: PY, PAIS: PAIS, $: $, el: el, msg: msg, pedir: pedir, fecha: fecha, plata: plata, contacto: contacto, ventana: ventana, cerrar: cerrar,
        ETAPAS: { nuevo: "Nuevo", contacto: "Primer contacto", recontacto: "Recontacto", ganado: "Ganado", perdido: "Perdido" },
        MOTIVOS: { precio: "Precio", horario: "Horario", ubicacion: "Le queda lejos", otro_gimnasio: "Eligió otro gimnasio", no_responde: "No responde", numero_errado: "Número errado", no_interesado: "Ya no le interesa", salud_viaje: "Salud o viaje", otro: "Otro" },
        ORIGEN: { anuncio: "Anuncio de Meta", manychat: "ManyChat", web: "Formulario web", referido: "Referido" } };
    $("cm-quien").textContent = (window.CM_USUARIO || {}).nombre || ""; if (PY && $("cd-volver")) $("cd-volver").href = "crm.html?pais=paraguay";
})();
