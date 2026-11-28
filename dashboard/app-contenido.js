/* Contenido de la app de clientes: rutinas de «Entrenar». Se guarda en app_contenido/rutinas como texto JSON (lectura
   pública: la app lo baja sin usuario). Lo editan Marketing y Dirección. */
(function () {
    "use strict";
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function slug(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "ejercicio"; }
    var R = null, cambios = false;
    function doc() { return firebase.firestore().collection("app_contenido").doc("rutinas"); }

    function campo(label, input, cls) { return el("label", { class: "op-campo" + (cls ? " " + cls : "") }, [label, input]); }
    function inp(obj, k, attrs) {
        var i = el(attrs && attrs.rows ? "textarea" : "input", Object.assign({ type: "text" }, attrs || {}));
        i.value = obj[k] != null ? String(obj[k]) : "";
        i.addEventListener("input", function () { obj[k] = attrs && attrs.type === "number" ? (Number(i.value) || 0) : i.value; cambios = true; });
        return i;
    }
    function pintar() {
        var w = $("ac-vista"); w.textContent = "";
        R.niveles.forEach(function (n) {
            var sec = el("section", { class: "op-card ac-nivel" }, [el("h2", {}, [n.nombre, el("small", { class: "op-muted", text: n.ejercicios.length + " ejercicios" })])]);
            sec.appendChild(campo("Nombre del nivel", inp(n, "nombre", { maxlength: "40" })));
            sec.appendChild(campo("Para quién es", inp(n, "que", { maxlength: "160" })));
            var ps = el("textarea", { rows: "3" }); ps.value = (n.para_subir || []).join("\n");
            ps.addEventListener("input", function () { n.para_subir = ps.value.split("\n").map(function (t) { return t.trim(); }).filter(Boolean); cambios = true; });
            sec.appendChild(campo("Para pasar al nivel siguiente (uno por línea)", ps));
            n.ejercicios.forEach(function (e, i) {
                var quitar = el("button", { type: "button", class: "op-link", text: "Quitar", onclick: function () { if (!confirm("¿Quitar «" + e.nombre + "»?")) return; n.ejercicios.splice(i, 1); cambios = true; pintar(); } });
                var arriba = i ? el("button", { type: "button", class: "op-link", text: "Subir", onclick: function () { n.ejercicios.splice(i - 1, 0, n.ejercicios.splice(i, 1)[0]); cambios = true; pintar(); } }) : null;
                sec.appendChild(el("div", { class: "ac-ej" }, [
                    campo("Ejercicio " + (i + 1), inp(e, "nombre", { maxlength: "60" })), campo("Series", inp(e, "series", { type: "number", min: "1", max: "10" })), campo("Repeticiones o tiempo", inp(e, "reps", { maxlength: "30" })), campo("Descanso (s)", inp(e, "descanso", { type: "number", min: "0", max: "600" })),
                    campo("Cómo se hace", inp(e, "como", { rows: "2", maxlength: "400" }), "is-todo"),
                    campo("Link del video", inp(e, "video", { maxlength: "300", placeholder: "https://www.youtube.com/… o https://www.instagram.com/reel/…" }), "is-todo"),
                    el("div", { class: "op-acc is-todo" }, [arriba, quitar])
                ]));
            });
            sec.appendChild(el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "+ Agregar ejercicio", onclick: function () { n.ejercicios.push({ id: slug("nuevo_" + Date.now()), nombre: "Nuevo ejercicio", series: 3, reps: "10", descanso: 60, como: "", video: "" }); cambios = true; pintar(); } })]));
            w.appendChild(sec);
        });
        var g = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar y publicar en la app", onclick: function () {
            var malo = []; R.niveles.forEach(function (n) { n.ejercicios.forEach(function (e) { if (!String(e.nombre || "").trim()) malo.push(n.nombre); if (e.video && !/^https:\/\//.test(e.video)) malo.push(e.nombre + " (video)"); }); });
            if (malo.length) { msg("Revisá: " + malo.slice(0, 4).join(", ") + ". Cada ejercicio necesita nombre y el video tiene que empezar con https://.", "warn"); return; }
            R.niveles.forEach(function (n) { n.ejercicios.forEach(function (e) { if (/^nuevo_/.test(e.id)) e.id = slug(e.nombre) + "_" + String(Date.now()).slice(-4); }); });
            R.version = (Number(R.version) || 0) + 1;
            g.disabled = true; msg("Guardando…");
            doc().set({ json: JSON.stringify(R), version: R.version, por: (window.CM_USUARIO && CM_USUARIO.nombre) || "", fecha: new Date().toISOString() }).then(function () { cambios = false; msg("Publicado: la app lo muestra la próxima vez que el alumno la abre.", "ok"); g.disabled = false; }, function (e) { msg(e && e.code === "permission-denied" ? "Tu usuario no tiene permiso para publicar contenido de la app." : "No se pudo guardar.", "bad"); g.disabled = false; });
        } });
        w.appendChild(el("div", { class: "op-acc" }, [g, el("span", { class: "op-muted", text: "Versión publicada: " + (R.version || 0) })]));
    }
    window.addEventListener("beforeunload", function (e) { if (cambios) { e.preventDefault(); e.returnValue = ""; } });
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    msg("Cargando…");
    CMFB.listo.then(function () { return doc().get(); }).then(function (d) {
        R = d && d.exists && d.data().json ? JSON.parse(d.data().json) : JSON.parse(JSON.stringify(window.APP_RUTINAS_BASE));
        msg(d && d.exists ? "" : "Todavía no se publicó nada: estas son las rutinas que vienen con la app."); pintar();
    }, function () { R = JSON.parse(JSON.stringify(window.APP_RUTINAS_BASE)); msg("No se pudo leer lo publicado: se muestran las rutinas que vienen con la app.", "warn"); pintar(); });
})();
