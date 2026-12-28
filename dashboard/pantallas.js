/* =====================================================================================================
   Pantallas · cartelería digital de las sucursales (Bolivia y Paraguay, el mismo módulo; cada país con lo suyo).
   Marketing y Dirección (permisos «marketing» / «direccion» de /centro_mando) manejan desde acá lo que pasa en la tele
   de cada sucursal: registran cada pantalla con un código, arman listas de contenido (imágenes, videos, avisos con
   texto, páginas web, con horario si hace falta), le asignan una lista a cada pantalla y pueden «mandar ahora» algo a
   una sola o a todas a la vez. Se ve cuáles están encendidas.
   Firestore (Paraguay con prefijo py_): tv_pantalla/{código}, tv_lista/{id}, tv_medio/{id} (la imagen ya achicada).
   Lo que corre en la tele es pantalla.html (pantalla.js). La lógica común está en pantallas-logica.js.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", HY = window.CM_PAIS === "hybrid", L = window.PantallasLogica, PAIS = PY ? "paraguay" : HY ? "hybrid" : "bolivia";
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) {
            var v = attrs[k];
            if (k === "text") e.textContent = v; else if (k === "class") e.className = v;
            else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v);
            else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v);
        });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" || typeof h === "number" ? document.createTextNode(String(h)) : h); });
        return e;
    }
    function db() { return firebase.firestore(); }
    function col(n) { return db().collection((window.CM_PREF || "") + n); }
    var ahora = function () { return firebase.firestore.FieldValue.serverTimestamp(); };
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario del ERP no tiene permiso para esto en /centro_mando (Marketing o Dirección). Si te lo dieron hace poco, salí y volvé a entrar." : (e && e.message) || String(e); }
    function chip(t, tono) { return el("span", { class: "op-chip" + (tono ? " is-" + tono : ""), text: t }); }
    function campo(etq, control, clase) { return el("label", { class: "op-campo" + (clase ? " " + clase : "") }, [etq, control]); }
    function hora(msv) { var d = new Date(msv), p = function (n) { return (n < 10 ? "0" : "") + n; }; return p(d.getHours()) + ":" + p(d.getMinutes()); }
    function ms(t) { return t && t.toMillis ? t.toMillis() : 0; }
    function id() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
    function enlace(c) { return location.origin + location.pathname.replace(/[^/]*$/, "") + "pantalla.html?pais=" + PAIS + "&c=" + c; }

    
    var M = { vista: "pantallas", pantallas: [], listas: [], listaId: null, editando: null, uid: "", nombre: "", bajas: [] };

    function escuchar() {
        msg("Cargando…");
        var mal = function (e) { msg(errTxt(e), "bad"); };
        M.bajas.push(col("tv_pantalla").onSnapshot(function (r) {
            /* Las del «Muro video wall» tienen su propio módulo: acá no se listan. */
            M.deVideowall = r.docs.filter(function (d) { return d.data().videowall; }).map(function (d) { return d.id; });
            M.pantallas = r.docs.map(function (d) { return Object.assign({ codigo: d.id }, d.data()); }).filter(function (p) { return !p.videowall; }).sort(function (a, b) { return String(a.sucursal || "").localeCompare(String(b.sucursal || "")) || String(a.nombre || "").localeCompare(String(b.nombre || "")); });
            var t = Date.now(), f = JSON.stringify(M.pantallas.map(function (p) { return [p.codigo, p.nombre, p.sucursal, p.lista, p.pausada, p.info, L.enLinea(ms(p.visto), t), p.ahora && p.ahora.hasta]; }));
            var primera = !M.lp; M.lp = true; setTimeout(autoSede, 0); if (M.ll && primera) msg("");
            if (f === M.firmaP && !primera) return;   // solo avisó que sigue encendida
            M.firmaP = f; if (primera || (!M.escribiendo && M.vista !== "ahora")) pintar();
        }, mal));
        if (!PY && !HY) db().collection("srv_molinetes").doc("estado").onSnapshot(function (d) { M.estadoMol = d.exists ? d.data() : null; if (M.lp && !M.escribiendo) pintar(); }, function () {});
        if (!PY && !HY) db().collection("srv_molinetes").doc("catalogo").get().then(function (d) { M.sucs = d.exists ? d.data().sucursales || [] : []; M.todas = d.exists ? d.data().todas || [] : []; if (M.lp) pintar(); autoSede(); }, function () {});
        /* Permiso de cada pantalla para mostrar lo de su sucursal (solo Bolivia: es donde las teles leen molinete y constancia). */
        if (!PY && !HY) M.bajas.push(db().collection("tv_permiso").onSnapshot(function (r) {
            M.permisos = {}; r.docs.forEach(function (d) { M.permisos[d.id] = d.data(); });
            if (M.lp && !M.escribiendo && M.vista === "pantallas") pintar();
        }, function () {}));
        /* Sucursales con huellero USB (sin molinete): se listan junto a las de molinete. */
        if (!PY && !HY) db().collection("hu_equipo").onSnapshot(function (s) { M.hu = {}; s.docs.forEach(function (d) { if (d.data().activo !== false) M.hu[d.id] = d.data().nombre || d.id; }); if (M.lp) pintar(); }, function () {});
        M.bajas.push(col("tv_lista").onSnapshot(function (r) {
            M.listas = r.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }).sort(function (a, b) { return String(a.nombre || "").localeCompare(String(b.nombre || "")); });
            if (!M.listaId || !M.listas.some(function (l) { return l.id === M.listaId; })) M.listaId = M.listas[0] ? M.listas[0].id : null;
            var primera = !M.ll; M.ll = true; if (M.lp && primera) msg(""); if (primera || !M.escribiendo) pintar();
        }, mal));
    }
    /* Mientras alguien escribe en un formulario no se repinta (las teles avisan cada minuto y borrarían lo escrito). */
    document.addEventListener("focusin", function (e) { M.escribiendo = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !!e.target.closest("form"); });
    document.addEventListener("focusout", function () { M.escribiendo = false; });

    /* «Muro de récords» vive acá adentro: la misma página, incrustada (misma sesión del ERP, mismo país) */
    function vistaRecords() {
        /* Alto FIJO: el muro mide en «alto de pantalla»; si el marco creciera con su contenido se agrandaría sin parar. */
        var w = el("div", {}), f = el("iframe", { src: "records.html?embed=1" + (PY ? "&pais=paraguay" : ""), title: "Muro de récords", style: "width:100%;height:78vh;min-height:560px;border:0;background:var(--kb-000000)", loading: "lazy" });
        w.appendChild(f); return w;
    }
    function tabs() {
        var t = $("tv-tabs"); t.textContent = "";
        var apagadas = M.pantallas.filter(function (p) { return !L.enLinea(ms(p.visto), Date.now()); }).length;
        [["pantallas", "Pantallas", apagadas], ["listas", "Listas de contenido", 0], ["ahora", "Mandar ahora", 0], ["records", "Muro Calistenia", 0], ["instalar", "Cómo instalar", 0]].filter(function (x) { return !(HY && x[0] === "records"); }).forEach(function (x) {
            var b = el("button", { type: "button", role: "tab", class: M.vista === x[0] ? "is-on" : "", "aria-selected": M.vista === x[0] ? "true" : "false" }, [x[1], x[2] ? el("b", { text: String(x[2]), title: "Apagadas o sin conexión" }) : null]);
            b.addEventListener("click", function () { M.vista = x[0]; M.editando = null; M.escribiendo = false; pintar(); });
            t.appendChild(b);
        });
    }
    function pintar() {
        tabs();
        var v = $("tv-vista"); v.textContent = "";
        v.appendChild(({ pantallas: vistaPantallas, listas: vistaListas, ahora: vistaAhora, records: vistaRecords, instalar: vistaInstalar }[M.vista] || vistaPantallas)());
    }
    function opcionesLista(valor) { return [el("option", { value: "", text: "Sin lista" })].concat(M.listas.map(function (l) { return el("option", { value: l.id, text: l.nombre + " (" + ((l.items || []).length) + ")", selected: valor === l.id }); })); }

    /* ---------- pantallas ---------- */
    function vistaPantallas() {
        var wrap = el("div", { class: "tv-wrap" }), t = Date.now();
        var on = M.pantallas.filter(function (p) { return L.enLinea(ms(p.visto), t); }).length, urg = M.pantallas.filter(function (p) { return p.ahora && Number(p.ahora.hasta) > t; }).length;
        wrap.appendChild(el("div", { class: "op-kpis" }, [
            el("div", { class: "op-kpi" }, [el("span", { text: "Pantallas" }), el("b", { text: String(M.pantallas.length) }), el("small", { text: PY ? "Paraguay" : HY ? "Hybrid" : "Bolivia" })]),
            el("div", { class: "op-kpi is-ok" }, [el("span", { text: "En línea" }), el("b", { text: String(on) })]),
            el("div", { class: "op-kpi" + (M.pantallas.length - on ? " is-warn" : "") }, [el("span", { text: "Apagadas o sin conexión" }), el("b", { text: String(M.pantallas.length - on) })]),
            el("div", { class: "op-kpi" }, [el("span", { text: "Con aviso ahora" }), el("b", { text: String(urg) })])
        ]));
        var per = resumenPermisos(); if (per) wrap.appendChild(per);
        if (!M.pantallas.length) wrap.appendChild(el("p", { class: "op-vacio", text: "Todavía no hay pantallas enlazadas. Prendé la tele con la app (pestaña «Cómo instalar») y escribí acá abajo el código que muestra." }));
        else wrap.appendChild(el("div", { class: "tv-lista" }, M.pantallas.map(tarjetaPantalla)));
        wrap.appendChild(formPantalla());
        return wrap;
    }
    /* Opciones de sucursal para una pantalla: todas las del gimnasio (si el servidor ya las envió), con su tipo. */
    function sucOpciones() {
        var con = {}; (M.sucs || []).forEach(function (x) { con[x.key] = x.nombre; });
        var hu = M.hu || {}, base = (M.todas && M.todas.length) ? M.todas : (M.sucs || []).concat(Object.keys(hu).map(function (k) { return { key: k, nombre: hu[k] }; }));
        var vistos = {}, out = [];
        base.forEach(function (x) { if (!x || !x.key || vistos[x.key]) return; vistos[x.key] = 1; out.push({ key: x.key, nombre: x.nombre, tipo: hu[x.key] ? "huellero USB" : con[x.key] ? "con molinete" : "sin molinete" }); });
        Object.keys(hu).forEach(function (k) { if (!vistos[k]) out.push({ key: k, nombre: hu[k], tipo: "huellero USB" }); });
        return out.sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });
    }
    /* Lo que dice el servidor sobre la lectura de molinetes (srv_molinetes/estado). */
    function estadoMolinetes() {
        var e = M.estadoMol; if (!e) return "Molinetes: el servidor todavía no los leyó.";
        var h = Date.parse(e.vuelta || ""), hace = h ? Math.round((Date.now() - h) / 60000) : null;
        if (hace != null && hace > 5) return "Molinetes: el servidor no lee desde hace " + hace + " minutos.";
        if (e.error) return "Molinetes: " + e.error;
        return "Molinetes: el servidor los lee cada minuto (última lectura hace " + (hace || 0) + " min).";
    }
    /* ---------- permiso de las pantallas ---------- */
    function exigido() { return !!(M.permisos && M.permisos._general && M.permisos._general.exigir); }
    function resumenPermisos() {
        if (!M.permisos) return null;
        var con = M.pantallas.filter(function (p) { return p.acceso_sucursal; }); if (!con.length) return null;
        var faltan = con.filter(function (p) { return L.estadoPermiso(p, M.permisos[p.codigo]) !== "listo"; }), si = exigido();
        var nombres = faltan.map(function (p) { return p.nombre || p.codigo; }).join(", "), dir = CMFB.tieneRolPais("direccion");
        var cambiar = function () {
            if (!si && faltan.length && !window.confirm("Todavía no están listas: " + nombres + ".\n\nEsas teles van a seguir pasando su lista, pero sin quien entra, cumpleaños, constancia ni packs por vencer hasta que les des permiso. ¿Exigir el permiso igual?")) return;
            if (si && !window.confirm("¿Dejar de exigir el permiso en todas las pantallas?")) return;
            db().collection("tv_permiso").doc("_general").set({ exigir: !si, por: M.uid, fecha: ahora() }).then(function () { msg(si ? "Listo: ya no se exige el permiso." : "Listo: cada pantalla usa solo su permiso.", "ok"); }, function (e) { msg(errTxt(e), "bad"); });
        };
        return el("section", { class: "op-card" }, [
            el("div", { class: "tv-pant-cab" }, [el("h3", { text: "Permiso de las pantallas" }), chip((con.length - faltan.length) + " de " + con.length + " listas", faltan.length ? "warn" : "ok"), chip(si ? "Se exige" : "Todavía no se exige", si ? "ok" : "warn")]),
            el("p", { class: "op-muted", text: "Cada tele usa su propio permiso para mostrar lo de su sucursal: quien entra, cumpleaños, constancia y packs por vencer." + (faltan.length ? " Falta: " + nombres + "." : " Están todas listas.") }),
            dir ? el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn" + (!si && !faltan.length ? " is-fuerte" : ""), text: si ? "Dejar de exigir el permiso" : "Exigir el permiso", onclick: cambiar })]) : null
        ]);
    }
    function permisoDe(p) {
        if (!M.permisos || !p.acceso_sucursal) return null;
        var per = M.permisos[p.codigo] || {}, est = L.estadoPermiso(p, per), ref = db().collection("tv_permiso").doc(p.codigo);
        var guardar = function (llaves, ok) { ref.update({ llaves: llaves, llaves_por: M.uid, llaves_fecha: ahora() }).then(function () { msg(ok, "ok"); }, function (e) { msg(errTxt(e), "bad"); }); };
        var F = firebase.firestore.FieldValue, piden = L.piden(per, Date.now());
        return el("div", {}, [
            el("p", { class: "op-muted", text: { listo: "Permiso: listo, la tele ya lo está usando.", comprobar: "Permiso dado. La tele lo confirma sola en un par de minutos, si está prendida.", falta: "Permiso: falta. " + (piden.length ? "" : "Aparece acá cuando la tele está prendida.") }[est] })
        ].concat(piden.map(function (x) {
            return el("div", { class: "op-acc", style: "margin-top:8px" }, [el("span", { text: "Pide permiso el aparato con control " + x.control }),
                el("button", { type: "button", class: "op-btn is-fuerte", text: "Dar permiso", onclick: function () {
                    if (window.confirm("¿La tele de " + p.nombre + " muestra «control " + x.control + "» abajo a la derecha?\n\nDale permiso solo si es el mismo.")) guardar(F.arrayUnion(x.huella), p.nombre + " ya tiene permiso. La tele lo toma sola en menos de un minuto.");
                } })]);
        }), (per.llaves || []).length ? [el("button", { type: "button", class: "op-btn", style: "margin-top:8px", text: "Quitar el permiso", title: "Usalo si cambiaste la tele o se perdió el aparato", onclick: function () {
            if (window.confirm("¿Quitar el permiso de " + p.nombre + "? La tele lo va a pedir de nuevo.")) guardar([], "Permiso quitado de " + p.nombre + ".");
        } })] : []));
    }
    function tarjetaPantalla(p) {
        var t = Date.now(), linea = L.enLinea(ms(p.visto), t), urg = p.ahora && Number(p.ahora.hasta) > t, ref = col("tv_pantalla").doc(p.codigo);
        var hacer = function (cambio, ok) { return ref.update(Object.assign({ actualizado: ahora(), actualizado_por: M.uid }, cambio)).then(function () { if (ok) msg(ok, "ok"); }, function (e) { msg(errTxt(e), "bad"); }); };
        var sel = el("select", { "aria-label": "Lista de " + p.nombre }, opcionesLista(p.lista || ""));
        sel.addEventListener("change", function () { hacer({ lista: sel.value || null }, "Lista cambiada en " + p.nombre + "."); });
        /* Molinete: la tele muestra a quien acaba de pasar (foto, nombre, días que le quedan). Solo Bolivia lee molinetes. */
        /* Siempre se puede elegir la sucursal. Cada una dice si tiene molinete, huellero USB o si todavía no tiene ninguno. */
        var molSel = el("select", { "aria-label": "Sucursal de " + p.nombre }, [el("option", { value: "", text: "Sin sucursal" })].concat(sucOpciones().map(function (x) { return el("option", { value: x.key, text: x.nombre, selected: x.key === p.acceso_sucursal }); })));
        molSel.addEventListener("change", function () { var nom = molSel.value ? molSel.options[molSel.selectedIndex].text : ""; hacer(molSel.value ? { acceso_sucursal: molSel.value, sucursal: nom } : { acceso_sucursal: null }, molSel.value ? p.nombre + " ahora muestra a quien entra en " + nom + "." : "Sucursal quitada de " + p.nombre + "."); });
        /* Horario: fuera de esa franja la pantalla queda en negro y sin sonido (y, con el APK nuevo, la tele se duerme). Vacío = siempre prendida. */
        var hz = p.horario || {}, hAb = el("input", { type: "time", value: hz.abre || "", "aria-label": "Abre " + p.nombre }), hCi = el("input", { type: "time", value: hz.cierra || "", "aria-label": "Cierra " + p.nombre });
        var guardarH = function () {
            if (!!hAb.value !== !!hCi.value) { msg("Poné la hora de apertura y la de cierre (o dejá las dos vacías para que quede siempre prendida).", "bad"); return; }
            hacer({ horario: hAb.value ? { abre: hAb.value, cierra: hCi.value } : null }, hAb.value ? p.nombre + ": prende a las " + hAb.value + " y se apaga a las " + hCi.value + "." : p.nombre + ": queda siempre prendida.");
        };
        hAb.addEventListener("change", guardarH); hCi.addEventListener("change", guardarH);
        var lista = M.listas.filter(function (l) { return l.id === p.lista; })[0];
        return el("article", { class: "op-card tv-pant" + (linea ? "" : " is-off") }, [
            el("div", { class: "tv-pant-cab" }, [el("span", { class: "tv-luz" + (linea ? " is-on" : ""), title: linea ? "En línea" : "Apagada" }), el("h3", { text: p.nombre || p.codigo }), chip(p.codigo), p.pausada ? chip("En pausa", "warn") : null, urg ? chip("Aviso hasta " + hora(p.ahora.hasta), "bad") : null]),
            el("p", { class: "op-muted", text: (p.sucursal ? p.sucursal + " · " : "") + L.haceCuanto(ms(p.visto), t) + (p.info ? " · " + p.info : "") }),
            el("p", { class: "tv-pasa", text: urg ? "Pasando el aviso: " + (p.ahora.item.titulo || L.TIPOS[p.ahora.item.tipo]) : p.pausada ? "En pausa: muestra solo el logo." : lista ? "Pasa «" + lista.nombre + "»: " + (lista.items || []).length + " contenidos." : "Sin lista asignada: muestra solo el logo." }),
            campo("Lista que pasa", sel),
            el("div", { class: "op-fila" }, [campo("Prende a las", hAb), campo("Se apaga a las", hCi)]),
            el("p", { class: "op-muted", text: hz.abre ? "Fuera de " + hz.abre + " a " + hz.cierra + " la pantalla queda en negro." : "Sin horario: siempre prendida." }),
            HY ? el("p", { class: "op-muted", text: "Hybrid no tiene molinetes conectados: la pantalla muestra solo su lista de contenido." }) : PY ? el("p", { class: "op-muted", text: "Molinetes: el ERP de Paraguay todavía no entrega los accesos; apenas los entregue, esta pantalla también muestra a quien pasa." }) : campo("Molinete que muestra (quien pasa aparece en la tele)", molSel),
            (PY || HY) ? null : el("p", { class: "op-muted", text: estadoMolinetes() }),
            permisoDe(p),
            el("div", { class: "op-acc" }, [
                el("button", { type: "button", class: "op-btn", text: "Copiar enlace", onclick: function () { copiar(enlace(p.codigo), "Enlace de " + p.nombre + " copiado."); } }),
                el("a", { class: "op-btn", href: enlace(p.codigo) + "&vista=1", target: "_blank", rel: "noopener", text: "Ver cómo se ve" }),
                urg ? el("button", { type: "button", class: "op-btn", text: "Quitar el aviso", onclick: function () { hacer({ ahora: null }, "Aviso quitado de " + p.nombre + "."); } }) : null,
                el("button", { type: "button", class: "op-btn", text: p.pausada ? "Reanudar" : "Pausar", onclick: function () { hacer({ pausada: !p.pausada }, p.nombre + (p.pausada ? " reanudada." : " en pausa.")); } }),
                /* Clase en pantalla: el PIN para conectar el teléfono del entrenador lo pide SOLO el aparato de esta tele. Si se cambió la tele o el TV box, esto deja que el aparato nuevo tome su lugar. */
                el("button", { type: "button", class: "op-btn", text: "Vincular aparato para clases", title: "Usalo si cambiaste la tele o el TV box y no aparece el código para conectar la clase desde la app", onclick: function () { hacer({ clase_reset: ahora() }, p.nombre + ": el aparato que la muestre ahora queda vinculado para las clases desde la app."); } }),
                el("button", { type: "button", class: "op-btn", text: "Recargar", title: "La tele vuelve a abrir la página", onclick: function () { hacer({ recargar: Date.now() }, "Se le pidió a " + p.nombre + " que se recargue."); } }),
                el("button", { type: "button", class: "op-btn", text: "Borrar", onclick: function () { if (window.confirm("¿Borrar la pantalla " + p.nombre + " (" + p.codigo + ")? La tele va a mostrar un código para enlazarla de nuevo.")) ref.delete().then(function () { msg("Pantalla borrada.", "ok"); if (M.permisos && M.permisos[p.codigo]) db().collection("tv_permiso").doc(p.codigo).delete().catch(function () {}); }, function (e) { msg(errTxt(e), "bad"); }); } })
            ])
        ]);
    }
    /* La sucursal de cada pantalla se deduce SOLA: el nombre y el molinete (la «key» del ERP) van siempre de a par.
       Así el Muro de récords sabe en qué sucursal está la tele y muestra los datos de esa sucursal, sin configurar nada. */
    function claveSuc(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/calistenia|sucursal|\bsede\b/g, "").replace(/[^a-z0-9]/g, ""); }
    function autoSede() {
        if (PY || HY || !M.sucs || !M.sucs.length || !M.lp || M.autoSede) return;
        M.autoSede = true;
        M.pantallas.forEach(function (p) {
            var x = null, k = p.acceso_sucursal;
            if (k) x = M.sucs.filter(function (s) { return s.key === k; })[0];
            if (!x && p.sucursal) x = M.sucs.filter(function (s) { return claveSuc(s.nombre) === claveSuc(p.sucursal); })[0];
            if (!x) return;
            var cambio = {};
            if (!p.acceso_sucursal) cambio.acceso_sucursal = x.key;
            if (!p.sucursal || claveSuc(p.sucursal) !== claveSuc(x.nombre)) cambio.sucursal = x.nombre;
            if (Object.keys(cambio).length) col("tv_pantalla").doc(p.codigo).update(cambio).catch(function () {});
        });
    }
    function copiar(t, ok) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { msg(ok, "ok"); }, function () { window.prompt("Copiá el enlace:", t); }); }
    function formPantalla() {
        var cod = el("input", { type: "text", maxlength: "12", placeholder: "K7P4", autocomplete: "off", style: "text-transform:uppercase;letter-spacing:.2em" });
        var nom = el("input", { type: "text", maxlength: "60", placeholder: "Recepción", autocomplete: "off" }), suc = (!PY && !HY && M.sucs && M.sucs.length) ? el("select", {}, [el("option", { value: "", text: "Elegí la sucursal" })].concat(M.sucs.map(function (x) { return el("option", { value: x.key, text: x.nombre }); }))) : el("input", { type: "text", maxlength: "60", placeholder: "Nombre de la sucursal", autocomplete: "off" });
        var lis = el("select", {}, opcionesLista("")), aviso = el("p", { class: "op-msg", role: "status" });
        var decir = function (t, tono) { aviso.textContent = t; aviso.className = "op-msg" + (tono ? " is-" + tono : ""); };
        var form = el("form", { class: "op-card", novalidate: true }, [
            el("h2", { text: "Enlazar una pantalla" }),
            el("p", { class: "op-muted", text: "Prendé la tele con la app «Pantalla Calistenia»: muestra un código grande de 4 letras y números. Escribilo acá, ponele un nombre y listo. La tele se conecta sola en segundos; en la tele no hay que tocar nada." }),
            el("div", { class: "op-grid" }, [campo("Código que muestra la tele *", cod), campo("Nombre *", nom), campo("Sucursal", suc), campo("Lista que pasa", lis)]),
            aviso, el("div", { class: "op-acc" }, [el("button", { type: "submit", class: "op-btn is-fuerte", text: "Enlazar pantalla" })])
        ]);
        form.addEventListener("submit", function (ev) {
            ev.preventDefault();
            var c = L.normCodigo(cod.value), n = nom.value.replace(/\s+/g, " ").trim();
            if (!L.codigoValido(c)) { decir("Escribí el código que muestra la tele (4 letras o números).", "bad"); cod.focus(); return; }
            if (!n) { decir("Ponele un nombre a la pantalla (ej.: Recepción).", "bad"); nom.focus(); return; }
            if ((M.deVideowall || []).indexOf(c) >= 0) { decir("El código " + c + " ya está enlazado en el Muro video wall. Si la querés acá, quitala primero de ese módulo.", "bad"); return; }
            if (M.pantallas.some(function (p) { return p.codigo === c; })) { decir("Ya hay una pantalla con el código " + c + ".", "bad"); return; }
            decir("Guardando…");
            col("tv_pantalla").doc(c).set({ nombre: n, sucursal: suc.tagName === "SELECT" ? (suc.selectedIndex > 0 ? suc.options[suc.selectedIndex].text : "") : suc.value.replace(/\s+/g, " ").trim(), acceso_sucursal: suc.tagName === "SELECT" && suc.value ? suc.value : null, lista: lis.value || null, pausada: false, ahora: null, visto: null, info: "", recargar: 0, creado: ahora(), creado_por: M.uid, actualizado: ahora(), actualizado_por: M.uid })
                .then(function () { M.escribiendo = false; pintar(); msg("Pantalla " + c + " enlazada. La tele se conecta sola en unos segundos.", "ok"); }, function (e) { decir(errTxt(e), "bad"); });
        });
        return form;
    }

    /* ---------- imágenes: se achican en el navegador para que entren en la base ---------- */
    function achicar(archivo) {
        return new Promise(function (ok, mal) {
            if (!archivo || !/^image\//.test(archivo.type)) { mal(new Error("Elegí una imagen (JPG o PNG).")); return; }
            var u = URL.createObjectURL(archivo), img = new Image();
            img.onerror = function () { URL.revokeObjectURL(u); mal(new Error("No se pudo leer la imagen.")); };
            img.onload = function () {
                URL.revokeObjectURL(u);
                var lado = 1920, cal = 0.86, out = "";
                for (var n = 0; n < 8; n++) {
                    var f = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
                    c.width = Math.max(1, Math.round(img.naturalWidth * f)); c.height = Math.max(1, Math.round(img.naturalHeight * f));
                    var x = c.getContext("2d"); x.fillStyle = "#000"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
                    out = c.toDataURL("image/jpeg", cal);
                    if (out.length <= L.MAX_IMAGEN) { ok(out); return; }
                    if (cal > 0.62) cal -= 0.08; else lado = Math.round(lado * 0.82);
                }
                mal(new Error("La imagen es demasiado pesada. Probá con una más liviana."));
            };
            img.src = u;
        });
    }
    function subirImagen(archivo) { return achicar(archivo).then(function (datos) { var ref = col("tv_medio").doc(); return ref.set({ datos: datos, fecha: ahora(), por: M.uid }).then(function () { return ref.id; }); }); }

    /* Campos de un contenido (los usan «Listas» y «Mandar ahora»). leer() devuelve una promesa con el item listo. */
    function camposItem(it, conHorario) {
        it = it || {};
        var tipo = el("select", {}, /* «Pantalla del muro» ya no se manda desde acá (tiene su módulo: Muro video wall); solo se conserva en lo ya cargado. */ Object.keys(L.TIPOS).filter(function (k) { return k !== "muro" || it.tipo === "muro"; }).map(function (k) { return el("option", { value: k, text: L.TIPOS[k], selected: (it.tipo || "imagen") === k }); }));
        var titulo = el("input", { type: "text", maxlength: "90", value: it.titulo || "", autocomplete: "off" }), texto = el("textarea", { rows: "3", maxlength: "400" }); texto.value = it.texto || "";
        var url = el("input", { type: "url", maxlength: "600", value: it.url || "", placeholder: "https://…", autocomplete: "off" }), archivo = el("input", { type: "file", accept: "image/jpeg,image/png,image/webp" });
        var seg = el("input", { type: "number", min: "4", max: "600", step: "1", inputmode: "numeric", value: String(it.seg || L.SEG_DEFECTO) }), sonido = el("input", { type: "checkbox", checked: !!it.sonido });
        var desde = el("input", { type: "time", value: it.desde || "" }), hasta = el("input", { type: "time", value: it.hasta || "" });
        var cT = campo("Título", titulo, "is-ancho"), cX = campo("Texto", texto, "is-todo"), cU = campo("Enlace", url, "is-ancho"), cA = campo(it.medio ? "Cambiar la imagen (ya tiene una)" : "Imagen desde esta computadora", archivo, "is-ancho");
        var muroSel = el("select", {}, Object.keys(L.MUROS).map(function (k) { return el("option", { value: k, text: L.MUROS[k], selected: (it.muro || "gira") === k }); })), cM = campo("Pantalla del muro", muroSel, "is-ancho");
        var cS = campo("Segundos en pantalla", seg), cV = el("label", { class: "rc-check" }, [sonido, "Con sonido (si la tele lo permite)"]);
        var cD = campo("Solo desde las", desde), cH = campo("Hasta las", hasta), nota = el("p", { class: "op-muted is-todo" });
        function ver() {
            var k = tipo.value;
            cX.hidden = k !== "texto"; cA.hidden = k !== "imagen"; cM.hidden = k !== "muro"; cU.hidden = k === "texto" || k === "records" || k === "cumples" || k === "muro"; cV.hidden = k !== "video"; cS.hidden = k === "video";
            cT.firstChild.textContent = k === "texto" ? "Título (lo grande) *" : "Nombre para reconocerlo";
            cU.firstChild.textContent = k === "imagen" ? "…o el enlace de la imagen" : k === "video" ? "Enlace del video (.mp4) *" : "Enlace de la página *";
            nota.textContent = k === "video" ? "El video se pasa entero y sigue con lo próximo. Tiene que ser un enlace directo al archivo .mp4 (por ejemplo, el de una pieza del Calendario de Redes); los de YouTube o Instagram no sirven."
                : k === "web" ? "Sirve para páginas que permiten mostrarse dentro de otra. Si la tele la muestra en blanco, esa página no lo permite."
                : k === "muro" ? "Muestra una pantalla del muro de gestión (Resumen, Ventas, Sucursales…) o todas pasando solas cada 20 segundos. La tele tiene que entrar UNA vez al centro de mando con un usuario con permiso de muro (si no, se lo pide en pantalla). Es el mismo muro del portal: con «Todas, girando solas» elegís «Segundos» largos (ej. 300) si la lista tiene más cosas."
                : k === "cumples" ? "Pantalla solo de cumpleaños: muestra la foto y el nombre de los alumnos de la sucursal que cumplen años HOY. «Segundos» es lo que dura. Si hoy no cumple nadie, se la salta y sigue con lo próximo. La pantalla tiene que tener su molinete elegido (así sabe de qué sucursal es). Bolivia hoy; Paraguay apenas el ERP entregue la fecha de nacimiento."
                : k === "records" ? "Muestra las mejores marcas de la sucursal de esta pantalla (las cargan los entrenadores desde «Mi entrenamiento → Récords de alumnos»): una pantalla por ejercicio, hombres y mujeres. «Segundos» es lo que dura cada ejercicio. Si la sucursal todavía no tiene marcas, se salta sola."
                : k === "imagen" ? "Lo ideal es horizontal, 1920 × 1080. Se achica sola al subirla." : "Sale con la letra grande de la marca sobre fondo negro.";
        }
        tipo.addEventListener("change", ver); ver();
        var nodos = [campo("Tipo", tipo), cT, cA, cM, cU, cX, cS, cV].concat(conHorario ? [cD, cH] : []).concat([nota]);
        function leer() {
            var o = { id: it.id || id(), tipo: tipo.value, titulo: titulo.value.replace(/\s+/g, " ").trim(), seg: L.segundos(seg.value) };
            if (o.tipo === "texto") o.texto = texto.value.trim();
            if (o.tipo !== "texto" && url.value.trim()) o.url = url.value.trim();
            if (o.tipo === "video") o.sonido = sonido.checked;
            if (o.tipo === "muro") { o.muro = muroSel.value; if (!o.titulo) o.titulo = L.MUROS[o.muro]; delete o.url; }
            if (conHorario && desde.value && hasta.value) { o.desde = desde.value; o.hasta = hasta.value; }
            var f = o.tipo === "imagen" && archivo.files && archivo.files[0];
            if (o.tipo === "imagen" && !f && it.medio && !o.url) o.medio = it.medio;
            return (f ? subirImagen(f).then(function (m) { o.medio = m; delete o.url; return o; }) : Promise.resolve(o)).then(function (x) { var mal = L.itemValido(x); if (mal) throw new Error(mal); return x; });
        }
        return { nodos: nodos, leer: leer };
    }

    /* ---------- listas de contenido ---------- */
    function vistaListas() {
        var wrap = el("div", { class: "tv-wrap" }), lista = M.listas.filter(function (l) { return l.id === M.listaId; })[0];
        var sel = el("select", { "aria-label": "Lista" }, M.listas.map(function (l) { return el("option", { value: l.id, text: l.nombre, selected: l.id === M.listaId }); }));
        sel.addEventListener("change", function () { M.listaId = sel.value; M.editando = null; pintar(); });
        var nueva = el("input", { type: "text", maxlength: "60", placeholder: "Nombre de la lista nueva (ej.: Promos de diciembre)", autocomplete: "off" });
        var fn = el("form", { class: "op-acc" }, [nueva, el("button", { type: "submit", class: "op-btn", text: "Crear lista" })]);
        fn.addEventListener("submit", function (ev) {
            ev.preventDefault(); var n = nueva.value.replace(/\s+/g, " ").trim(); if (!n) { nueva.focus(); return; }
            var ref = col("tv_lista").doc();
            ref.set({ nombre: n, items: [], actualizado: ahora(), actualizado_por: M.uid }).then(function () { M.listaId = ref.id; M.escribiendo = false; pintar(); msg("Lista «" + n + "» creada. Agregale contenido.", "ok"); }, function (e) { msg(errTxt(e), "bad"); });
        });
        wrap.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Listas de contenido" }),
            el("p", { class: "op-muted", text: "Una lista es lo que una pantalla pasa en bucle. La misma lista puede estar en varias pantallas: cambiás la lista y cambian todas." }),
            el("div", { class: "op-acc" }, [M.listas.length ? campo("Lista", sel) : null]), fn]));
        if (!lista) { wrap.appendChild(el("p", { class: "op-vacio", text: "Creá la primera lista para empezar." })); return wrap; }
        var items = (lista.items || []).slice(), ref = col("tv_lista").doc(lista.id);
        var guardar = function (nuevos, ok) { return ref.update({ items: nuevos, actualizado: ahora(), actualizado_por: M.uid }).then(function () { if (ok) msg(ok, "ok"); }, function (e) { msg(errTxt(e), "bad"); throw e; }); };
        var usan = M.pantallas.filter(function (p) { return p.lista === lista.id; });
        var cuerpo = el("section", { class: "op-card" }, [
            el("div", { class: "tv-pant-cab" }, [el("h2", { text: lista.nombre }), chip(items.length + (items.length === 1 ? " contenido" : " contenidos")), chip(usan.length ? "En " + usan.length + (usan.length === 1 ? " pantalla" : " pantallas") : "Sin pantallas", usan.length ? "ok" : "warn")]),
            usan.length ? el("p", { class: "op-muted", text: "La pasan: " + usan.map(function (p) { return p.nombre; }).join(", ") + "." }) : null
        ]);
        if (!items.length) cuerpo.appendChild(el("p", { class: "op-vacio", text: "Esta lista está vacía. Agregale el primer contenido acá abajo." }));
        items.forEach(function (it, i) {
            var mover = function (d) { var n = items.slice(), j = i + d; if (j < 0 || j >= n.length) return; var x = n[i]; n[i] = n[j]; n[j] = x; guardar(n); };
            var mal = L.itemValido(it);
            cuerpo.appendChild(el("div", { class: "tv-item" }, [
                el("b", { class: "tv-item-n", text: String(i + 1) }),
                el("div", { class: "tv-item-txt" }, [el("b", { text: it.titulo || L.TIPOS[it.tipo] || "—" }),
                    el("small", { text: (L.TIPOS[it.tipo] || it.tipo) + (it.tipo === "video" ? " · entero" : " · " + L.segundos(it.seg) + " s") + (it.desde && it.hasta ? " · de " + it.desde + " a " + it.hasta : "") + (it.tipo === "texto" && it.texto ? " · " + it.texto.slice(0, 70) : "") }),
                    mal ? el("small", { class: "tv-mal", text: mal }) : null]),
                el("div", { class: "op-acc" }, [
                    el("button", { type: "button", class: "op-btn", text: "↑", "aria-label": "Subir", disabled: i === 0, onclick: function () { mover(-1); } }),
                    el("button", { type: "button", class: "op-btn", text: "↓", "aria-label": "Bajar", disabled: i === items.length - 1, onclick: function () { mover(1); } }),
                    el("button", { type: "button", class: "op-btn", text: "Editar", onclick: function () { M.editando = it.id; M.escribiendo = false; pintar(); } }),
                    el("button", { type: "button", class: "op-btn", text: "Quitar", onclick: function () { if (!window.confirm("¿Quitar «" + (it.titulo || L.TIPOS[it.tipo]) + "» de la lista?")) return; guardar(items.filter(function (x) { return x.id !== it.id; }), "Contenido quitado.").then(function () { if (it.medio) col("tv_medio").doc(it.medio).delete().catch(function () {}); }); } })
                ])
            ]));
        });
        wrap.appendChild(cuerpo);
        /* agregar o editar un contenido */
        var viejo = items.filter(function (x) { return x.id === M.editando; })[0] || null, C = camposItem(viejo, true), aviso = el("p", { class: "op-msg", role: "status" });
        var btn = el("button", { type: "submit", class: "op-btn is-fuerte", text: viejo ? "Guardar cambios" : "Agregar a la lista" });
        var form = el("form", { class: "op-card", novalidate: true }, [el("h2", { text: viejo ? "Editar contenido" : "Agregar contenido a «" + lista.nombre + "»" }), el("div", { class: "op-grid" }, C.nodos), aviso,
            el("div", { class: "op-acc" }, [btn, viejo ? el("button", { type: "button", class: "op-btn", text: "Cancelar", onclick: function () { M.editando = null; M.escribiendo = false; pintar(); } }) : null])]);
        form.addEventListener("submit", function (ev) {
            ev.preventDefault();
            if (!viejo && items.length >= L.MAX_ITEMS) { aviso.textContent = "La lista ya tiene " + L.MAX_ITEMS + " contenidos. Quitá alguno o armá otra lista."; aviso.className = "op-msg is-bad"; return; }
            btn.disabled = true; aviso.textContent = "Guardando…"; aviso.className = "op-msg";
            C.leer().then(function (o) {
                var n = viejo ? items.map(function (x) { return x.id === viejo.id ? o : x; }) : items.concat([o]);
                return guardar(n, viejo ? "Contenido actualizado: las pantallas ya lo están pasando." : "Contenido agregado: las pantallas ya lo están pasando.").then(function () {
                    if (viejo && viejo.medio && viejo.medio !== o.medio) col("tv_medio").doc(viejo.medio).delete().catch(function () {});
                    M.editando = null; M.escribiendo = false; pintar();
                });
            }).catch(function (e) { btn.disabled = false; aviso.textContent = errTxt(e); aviso.className = "op-msg is-bad"; });
        });
        wrap.appendChild(form);
        wrap.appendChild(el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "Borrar la lista «" + lista.nombre + "»", onclick: function () {
            if (usan.length) { msg("Esta lista está puesta en " + usan.length + (usan.length === 1 ? " pantalla" : " pantallas") + ". Cambiales la lista antes de borrarla.", "warn"); return; }
            if (!window.confirm("¿Borrar la lista «" + lista.nombre + "» con todo su contenido?")) return;
            ref.delete().then(function () { items.forEach(function (x) { if (x.medio) col("tv_medio").doc(x.medio).delete().catch(function () {}); }); msg("Lista borrada.", "ok"); }, function (e) { msg(errTxt(e), "bad"); });
        } })]));
        return wrap;
    }

    /* ---------- mandar algo ahora a una o a todas ---------- */
    function vistaAhora() {
        var wrap = el("div", { class: "tv-wrap" });
        if (!M.pantallas.length) { wrap.appendChild(el("p", { class: "op-vacio", text: "Primero agregá las pantallas." })); return wrap; }
        var C = camposItem({ tipo: "texto" }, false), min = el("select", {}, [[5, "5 minutos"], [15, "15 minutos"], [30, "30 minutos"], [60, "1 hora"], [180, "3 horas"], [720, "12 horas"], [1440, "Todo un día"]].map(function (o) { return el("option", { value: o[0], text: o[1], selected: o[0] === 15 }); }));
        var checks = M.pantallas.map(function (p) { var c = el("input", { type: "checkbox", value: p.codigo, checked: true }); return { p: p, c: c, nodo: el("label", { class: "rc-check" }, [c, (p.sucursal ? p.sucursal + " · " : "") + p.nombre, L.enLinea(ms(p.visto), Date.now()) ? null : el("small", { class: "tv-mal", text: " (apagada)" })]) }; });
        var aviso = el("p", { class: "op-msg", role: "status" }), btn = el("button", { type: "submit", class: "op-btn is-fuerte", text: "Mandar ahora" });
        var todas = function (v) { checks.forEach(function (x) { x.c.checked = v; }); };
        var form = el("form", { class: "op-card", novalidate: true }, [
            el("h2", { text: "Mandar algo ahora" }),
            el("p", { class: "op-muted", text: "Lo que mandes tapa la lista de esas pantallas durante el tiempo que elijas y después vuelven solas a lo suyo. Sirve para un aviso urgente, una promo relámpago o un cierre por feriado." }),
            el("div", { class: "op-grid" }, C.nodos.concat([campo("Durante", min)])),
            el("fieldset", { class: "rc-disp" }, [el("legend", { text: "A qué pantallas" })].concat(checks.map(function (x) { return x.nodo; }))),
            el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "Todas", onclick: function () { todas(true); } }), el("button", { type: "button", class: "op-btn", text: "Ninguna", onclick: function () { todas(false); } })]),
            aviso, el("div", { class: "op-acc" }, [btn])
        ]);
        form.addEventListener("submit", function (ev) {
            ev.preventDefault();
            var dest = checks.filter(function (x) { return x.c.checked; }).map(function (x) { return x.p; });
            var decir = function (t, tono) { aviso.textContent = t; aviso.className = "op-msg" + (tono ? " is-" + tono : ""); };
            if (!dest.length) { decir("Marcá al menos una pantalla.", "bad"); return; }
            btn.disabled = true; decir("Mandando…");
            C.leer().then(function (o) {
                var hasta = Date.now() + Number(min.value) * 60000, lote = db().batch();
                dest.forEach(function (p) { lote.update(col("tv_pantalla").doc(p.codigo), { ahora: { item: o, hasta: hasta, por: M.nombre || M.uid }, actualizado: ahora(), actualizado_por: M.uid }); });
                return lote.commit().then(function () { M.vista = "pantallas"; M.escribiendo = false; pintar(); msg("Mandado a " + dest.length + (dest.length === 1 ? " pantalla" : " pantallas") + " hasta las " + hora(hasta) + ".", "ok"); });
            }).catch(function (e) { btn.disabled = false; decir(errTxt(e), "bad"); });
        });
        wrap.appendChild(form);
        return wrap;
    }

    /* ---------- cómo instalar en la tele ---------- */
    function vistaInstalar() {
        var base = location.origin + location.pathname.replace(/[^/]*$/, "") + "pantalla.html";
        var corta = location.host + "/tv";
        var apk = location.origin + location.pathname.replace(/[^/]*$/, "") + "app/pantalla-calistenia.apk";
        var paso = function (t, x) { return el("li", {}, [el("b", { text: t }), " ", x]); };
        return el("div", {}, [
            el("section", { class: "op-card tv-instalar" }, [
                el("h2", { text: "Instalar la app en la tele (una sola vez)" }),
                el("p", { class: "op-muted", text: "Con la app «Pantalla Calistenia» la tele prende y va directo a la pantalla: nadie en la sucursal tiene que abrir nada. Sirve en Android TV, Google TV, TV Box y Fire Stick. Es la misma app para Bolivia y Paraguay." }),
                el("ol", {}, [
                    paso("1. En la tele, instalá «Downloader»", "desde la tienda de apps de la tele (es gratis). Abrilo y escribí esta dirección:"),
                    el("li", { class: "tv-dir" }, [el("code", { text: corta })]),
                    paso("2. Tocá «Descargar la app» y después «Instalar».", "Si la tele pide permiso para instalar apps de Downloader, aceptalo."),
                    paso("3. Abrí «Pantalla Calistenia».", "La tele muestra un código grande de 4 letras y números. No hay que escribir nada en la tele."),
                    paso("4. Enlazala desde acá:", "pestaña «Pantallas» → «Enlazar una pantalla» → escribí ese código y un nombre. La tele se conecta sola y lo recuerda aunque se apague."),
                    paso("5. Si la tele pregunta por «Mostrar sobre otras apps»,", "activalo para Pantalla Calistenia y volvé atrás. Con eso se abre sola al prender. En un TV Box, si pregunta qué usar como inicio, elegí Pantalla Calistenia y «Siempre»."),
                    paso("6. Probala:", "apagá y prendé la tele. Tiene que volver sola a la pantalla en menos de un minuto. Desde acá le asignás una lista y ves si está encendida.")
                ]),
                el("div", { class: "op-acc" }, [
                    el("button", { type: "button", class: "op-btn is-fuerte", text: "Copiar la dirección corta", onclick: function () { copiar(corta, "Dirección copiada."); } }),
                    el("a", { class: "op-btn", href: apk, download: "pantalla-calistenia.apk", text: "Bajar la app a un pendrive" })
                ]),
                el("p", { class: "op-muted", text: "Otra forma, sin Downloader: bajá la app a un pendrive, enchufalo a la tele y abrila con el explorador de archivos. Dejá apagados el protector de pantalla y el apagado automático de la tele (Ajustes → Pantalla o Energía)." }),
                el("p", { class: "op-muted", text: "Si la sucursal se queda sin internet, la tele sigue pasando lo último que cargó y vuelve sola cuando hay conexión. «Atrás» no cierra la app; para salir se usa el botón de inicio del control." })
            ]),
            el("section", { class: "op-card tv-instalar" }, [
                el("h2", { text: "Sin la app (computadora o tele que no es Android)" }),
                el("p", { class: "op-muted", text: "Abrí esta dirección en el navegador: muestra el código para enlazarla igual que la app. Dejala en pantalla completa. Funciona igual, pero no arranca sola al prender." }),
                el("p", {}, [el("code", { text: base })]),
                el("div", { class: "op-acc" }, [el("button", { type: "button", class: "op-btn", text: "Copiar la dirección", onclick: function () { copiar(base, "Dirección copiada."); } })])
            ])
        ]);
    }

    /* ---------- arranque ---------- */
    $("op-eyebrow").textContent = (HY ? "Hybrid" : "Calistenia Company · " + (PY ? "Paraguay" : "Bolivia")) + " · Marketing";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    (window.CMFB ? CMFB.listo : Promise.resolve()).then(function () {
        if (!window.CMFB || !CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP para usar este módulo.", "bad"); return; }
        if (!CMFB.tieneRolPais("direccion") && !CMFB.tieneRolPais("marketing")) { msg("Este módulo es de Marketing y Dirección" + (PY ? " de Paraguay" : "") + ". Tu usuario del ERP no tiene ese permiso en /centro_mando.", "bad"); return; }
        M.uid = CMFB.usuarioKey(); M.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        escuchar();
        setInterval(function () { if (!document.hidden && !M.escribiendo && M.vista === "pantallas") pintar(); }, 60000);   // refresca «en línea / apagada»
    });
})();
