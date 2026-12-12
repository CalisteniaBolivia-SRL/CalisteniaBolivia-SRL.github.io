/* Muro video wall · módulo aparte (Bolivia, Paraguay y Hybrid: el mismo código). Solo Dirección.
   Cada pantalla del video wall tiene un código y la lista de pantallas del muro que muestra, girando sola.
   - Computadora: abre muro.html?pc=CÓDIGO (link para copiar).
   - Tele con la app «Pantalla Calistenia» (la misma de Pantallas): se enlaza con el código de 4 letras que muestra la tele;
     queda marcada «videowall» en tv_pantalla/<código> y la tele abre sola su muro (pantalla.js).
   Qué muestra cada una se guarda en com_config/modulos_<pais>, campo muro_pcs (lo lee muro-gira.js en vivo). */
(function () {
    "use strict";
    var PAIS = window.CM_PAIS === "paraguay" ? "paraguay" : window.CM_PAIS === "hybrid" ? "hybrid" : "bolivia";
    var NOMBRE_PAIS = { bolivia: "Bolivia", paraguay: "Paraguay", hybrid: "Hybrid" }[PAIS];
    var PREF = PAIS === "paraguay" ? "py_" : PAIS === "hybrid" ? "hy_" : "";
    var L = window.PantallasLogica;
    var PANTALLAS = Object.keys(L.MUROS).filter(function (k) { return k !== "gira"; }).map(function (k) { return [k, L.MUROS[k]]; });
    var ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (v != null && v !== false) e.setAttribute(k, v); });
        (hijos || []).forEach(function (h) { if (h != null) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("vw-eyebrow").textContent = "Calistenia Company · " + NOMBRE_PAIS + " · Dirección";

    var pcs = {}, teles = {}, escribiendo = false;
    function db() { return firebase.firestore(); }
    function ref() { return db().collection("com_config").doc("modulos_" + PAIS); }
    function tv(c) { return db().collection(PREF + "tv_pantalla").doc(c); }
    function ms(v) { return v && v.toMillis ? v.toMillis() : v ? Date.parse(v) || 0 : 0; }
    function nuevoCodigo() { var a = new Uint32Array(4), t = ""; crypto.getRandomValues(a); for (var i = 0; i < 4; i++) t += ABC.charAt(a[i] % ABC.length); return t; }
    function enlace(c) { return new URL("muro.html?" + (PAIS === "bolivia" ? "" : "pais=" + PAIS + "&") + "pc=" + c, location.href).href; }
    function guardar(aviso) { return ref().set({ muro_pcs: pcs }, { mergeFields: ["muro_pcs"] }).then(function () { msg(aviso || "Guardado. La pantalla lo toma sola en unos segundos.", "ok"); }, function () { msg("No se pudo guardar. Revisá que tu usuario sea de Dirección.", "bad"); }); }
    function copiar(t, ok) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { msg(ok, "ok"); }, function () { window.prompt("Copiá este link:", t); }); }

    /* Autorizar el aparato: se copia la huella que publicó la tele («info») al campo «llave», que solo Dirección puede escribir.
       Con eso la tele recibe el muro sin ingresar al centro de mando. La primera vez se hace sola, apenas la tele se prende. */
    var HUELLA = /^k[A-Za-z0-9_-]{39}$/;
    function autorizar(c, t) { return tv(c).update({ nombre: t.nombre || (pcs[c] && pcs[c].nombre) || "Video wall", llave: t.info, autorizada: new Date().toISOString() }).then(function () { msg("Tele " + c + " autorizada. Abre su muro sola en unos segundos.", "ok"); }, function () { msg("No se pudo autorizar la tele " + c + ".", "bad"); }); }
    var autorizando = {};
    function autorizarNuevas() {
        Object.keys(teles).forEach(function (c) { var t = teles[c]; if (pcs[c] && pcs[c].tele && !t.llave && HUELLA.test(t.info || "") && !autorizando[c]) { autorizando[c] = 1; autorizar(c, t).then(function () { delete autorizando[c]; }); } });
    }

    function tarjeta(c) {
        var m = pcs[c], t = teles[c], esTele = !!m.tele;
        var linea = esTele && t && L.enLinea(ms(t.visto), Date.now());
        var pide = esTele && t && HUELLA.test(t.info || "") && t.info !== t.llave;   /* el aparato publicó su huella y no es la autorizada */
        var chip = !esTele ? el("span", { class: "op-chip", text: "Computadora · por link" })
            : !t ? el("span", { class: "op-chip is-bad", text: "Tele con la app · sin enlazar" })
            : !t.llave ? el("span", { class: "op-chip is-warn", text: "Tele con la app · esperando que se prenda para autorizarla" })
            : pide ? el("span", { class: "op-chip is-warn", text: "Tele con la app · otro aparato pide autorización" })
            : el("span", { class: "op-chip " + (linea ? "is-ok" : "is-bad"), text: "Tele con la app · " + (linea ? "encendida" : "apagada") });
        var nom = el("input", { type: "text", class: "op-select", value: m.nombre || "", maxlength: 60, placeholder: "Nombre (ej.: Oficina izquierda, Sala de reuniones)", style: "min-width:240px;flex:1" });
        nom.addEventListener("focus", function () { escribiendo = true; }); nom.addEventListener("blur", function () { escribiendo = false; });
        nom.addEventListener("change", function () {
            m.nombre = nom.value.replace(/\s+/g, " ").trim().slice(0, 60); guardar();
            if (esTele && t && m.nombre) tv(c).update({ nombre: m.nombre }).catch(function () {});
        });
        var seg = el("select", { class: "op-select", "aria-label": "Segundos por pantalla" });
        [10, 15, 20, 30, 45, 60, 120].forEach(function (s) { var o = el("option", { value: s, text: s + " segundos cada una" }); if ((m.seg || 20) === s) o.selected = true; seg.appendChild(o); });
        seg.addEventListener("change", function () { m.seg = Number(seg.value); guardar(); });
        var lista = el("div", { class: "vw-lista" });
        PANTALLAS.forEach(function (p) {
            var chk = el("input", { type: "checkbox" }); chk.checked = (m.pantallas || []).indexOf(p[0]) >= 0;
            chk.addEventListener("change", function () {
                var s = {}; (m.pantallas || []).forEach(function (x) { s[x] = 1; }); if (chk.checked) s[p[0]] = 1; else delete s[p[0]];
                m.pantallas = PANTALLAS.map(function (x) { return x[0]; }).filter(function (x) { return s[x]; }); guardar();
            });
            lista.appendChild(el("label", { class: "vw-chk" }, [chk, " " + p[1]]));
        });
        var link = enlace(c), acc = el("div", { class: "vw-acc" });
        acc.appendChild(el("a", { href: link, target: "_blank", rel: "noopener", class: "op-btn", text: "Ver cómo se ve" }));
        var bc = el("button", { type: "button", class: "op-btn is-fuerte", text: "Copiar el link" });
        bc.addEventListener("click", function () { copiar(link, "Link copiado. Abrilo en esa computadora y dejalo en pantalla completa."); });
        acc.appendChild(bc);
        if (pide && t.llave) {
            /* Ya había un aparato autorizado y aparece otro (app reinstalada o tele cambiada): lo decide Dirección, no se autoriza solo. */
            var ba = el("button", { type: "button", class: "op-btn is-rojo", text: "Autorizar este aparato" });
            ba.addEventListener("click", function () { if (window.confirm("¿Autorizar el aparato que ahora tiene el código " + c + "? Hacelo solo si reinstalaste la app o cambiaste la tele. El aparato anterior deja de recibir el muro.")) autorizar(c, t); });
            acc.appendChild(ba);
        }
        if (esTele && t) {
            var br = el("button", { type: "button", class: "op-btn", text: "Recargar la tele" });
            br.addEventListener("click", function () { tv(c).update({ nombre: t.nombre || m.nombre || "Video wall", recargar: Date.now() }).then(function () { msg("La tele " + c + " se recarga en unos segundos.", "ok"); }, function () { msg("No se pudo avisar a la tele.", "bad"); }); });
            acc.appendChild(br);
        }
        var bq = el("button", { type: "button", class: "op-btn", text: "Quitar" });
        bq.addEventListener("click", function () {
            if (!window.confirm("¿Quitar la pantalla " + (m.nombre || c) + " del video wall?" + (esTele ? " La tele va a mostrar un código para enlazarla de nuevo." : ""))) return;
            var fin = function () { delete pcs[c]; pintar(); guardar("Pantalla quitada."); };
            if (esTele) tv(c).delete().then(fin, function () { msg("No se pudo desenlazar la tele. Probá de nuevo.", "bad"); }); else fin();
        });
        acc.appendChild(bq);
        return el("section", { class: "vw-card" }, [
            el("div", { class: "vw-cab" }, [el("span", { class: "vw-cod", text: c.split("").join(" ") }), chip, nom, seg]),
            el("p", { class: "op-muted", style: "margin:0", text: "Qué muestra, en orden:" }), lista, acc,
            el("span", { class: "vw-link", text: esTele ? "En la tele no hace falta el link ni ingresar: la app abre su muro sola. El link sirve para verla desde una computadora: " + link : link })
        ]);
    }

    function pintar() {
        if (escribiendo) return;
        var v = $("vw-vista"); v.textContent = "";
        var cods = Object.keys(pcs).sort(function (a, b) { return String(pcs[a].nombre || a).localeCompare(String(pcs[b].nombre || b)); });
        if (!cods.length) v.appendChild(el("p", { class: "op-muted", text: "Todavía no hay pantallas de video wall. Agregá la primera con uno de los dos botones de arriba." }));
        cods.forEach(function (c) { v.appendChild(tarjeta(c)); });
    }

    function altas() {
        var a = $("vw-alta"); a.textContent = ""; a.hidden = false;
        /* Computadora: se inventa un código y se copia el link. */
        var nPc = el("input", { type: "text", class: "op-select", maxlength: 60, placeholder: "Nombre (ej.: Monitor de la oficina)" });
        var bPc = el("button", { type: "button", class: "op-btn is-fuerte", text: "Crear y copiar el link" });
        bPc.addEventListener("click", function () {
            var c; do { c = nuevoCodigo(); } while (pcs[c] || teles[c]);
            pcs[c] = { nombre: nPc.value.replace(/\s+/g, " ").trim().slice(0, 60), seg: 20, pantallas: PANTALLAS.map(function (x) { return x[0]; }) };
            nPc.value = ""; pintar(); guardar().then(function () { copiar(enlace(c), "Pantalla " + c + " creada y link copiado. Abrilo en esa computadora (tiene que haber entrado una vez al centro de mando)."); });
        });
        /* Tele con la app: la tele muestra su código; acá se escribe y queda enlazada al video wall. */
        var cod = el("input", { type: "text", class: "op-select", maxlength: 12, placeholder: "Código que muestra la tele (ej.: B8QH)", style: "text-transform:uppercase;letter-spacing:.2em" });
        var nTv = el("input", { type: "text", class: "op-select", maxlength: 60, placeholder: "Nombre (ej.: Tele de la sala)" });
        var av = el("p", { class: "op-msg", role: "status" });
        var decir = function (t, tono) { av.textContent = t; av.className = "op-msg" + (tono ? " is-" + tono : ""); };
        var bTv = el("button", { type: "button", class: "op-btn is-fuerte", text: "Enlazar la tele" });
        bTv.addEventListener("click", function () {
            var c = L.normCodigo(cod.value), n = nTv.value.replace(/\s+/g, " ").trim().slice(0, 60);
            if (!L.codigoValido(c)) { decir("Escribí el código que muestra la tele (4 letras o números).", "bad"); cod.focus(); return; }
            if (!n) { decir("Ponele un nombre (ej.: Tele de la sala).", "bad"); nTv.focus(); return; }
            if (pcs[c]) { decir("El código " + c + " ya está en el video wall.", "bad"); return; }
            bTv.disabled = true; decir("Enlazando…");
            tv(c).get().then(function (d) {
                if (d.exists) throw new Error("El código " + c + " ya está enlazado en el módulo Pantallas. Borrala ahí primero (la tele va a mostrar un código nuevo) y enlazala acá.");
                return tv(c).set({ nombre: n, sucursal: "", videowall: true, lista: null, pausada: false, creada: new Date().toISOString(), creada_por: (window.CMFB && CMFB.usuarioKey && CMFB.usuarioKey()) || null });
            }).then(function () {
                pcs[c] = { nombre: n, seg: 20, pantallas: PANTALLAS.map(function (x) { return x[0]; }), tele: true };
                cod.value = ""; nTv.value = ""; decir(""); pintar();
                return guardar("Tele " + c + " enlazada. Dejá esta página abierta unos segundos: apenas la tele responde, queda autorizada y abre su muro sola, sin ingresar.");
            }).catch(function (e) { decir(e && e.code === "permission-denied" ? "Tu usuario no tiene permiso para enlazar pantallas." : String((e && e.message) || e), "bad"); })
              .then(function () { bTv.disabled = false; });
        });
        a.appendChild(el("div", { class: "vw-dos" }, [
            el("section", { class: "vw-card" }, [el("b", { style: "font-size:1rem", text: "Agregar una computadora" }),
                el("p", { class: "op-muted", style: "margin:0", text: "Para un monitor conectado a una computadora. Se crea su código y te queda el link para abrir ahí." }), nPc, el("div", { class: "vw-acc" }, [bPc])]),
            el("section", { class: "vw-card" }, [el("b", { style: "font-size:1rem", text: "Enlazar una tele con la app" }),
                el("p", { class: "op-muted", style: "margin:0", text: "La misma app «Pantalla Calistenia» que usan las teles de las sucursales. Prendela: muestra un código de 4 letras y números. Escribilo acá." }), cod, nTv, el("div", { class: "vw-acc" }, [bTv]), av])
        ]));
    }

    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP.", "bad"); return; }
        if (!CMFB.tieneRolPais("direccion")) { msg("El Muro video wall lo configura Dirección.", "warn"); return; }
        msg("Cargando…");
        ref().onSnapshot(function (d) { pcs = (d.exists && d.data().muro_pcs) || {}; if (!$("vw-alta").firstChild) altas(); msg(""); autorizarNuevas(); pintar(); }, function () { msg("No se pudo cargar el video wall.", "bad"); });
        /* Estado de las teles enlazadas (encendida / apagada): las marcadas «videowall» en tv_pantalla. */
        db().collection(PREF + "tv_pantalla").where("videowall", "==", true).onSnapshot(function (r) { teles = {}; r.docs.forEach(function (x) { teles[x.id] = x.data(); }); autorizarNuevas(); pintar(); }, function () {});
        setInterval(pintar, 60000);
    });
})();
