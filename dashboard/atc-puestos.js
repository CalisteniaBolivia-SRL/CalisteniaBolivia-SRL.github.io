/* ATC por sucursal: quién está en cada sucursal, con «Sacar», «Cambiar» y «Poner». Al cambiar, sus clientes pasan solos.
   Lógica pura (se prueba con node) + pantalla. Se monta desde comercial.js: ATC_puestos.montar(caja, ctx). */
(function (raiz) {
    "use strict";
    var norm = function (s) { return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); };
    var viva = function (x) { return Number(x.estado == null ? 1 : x.estado) > 0; };
    function palabras(t) { return norm(t).split(/[^a-z0-9ñ]+/).filter(function (w) { return w.length > 1; }); }
    /* Mismo primer nombre y al menos otra palabra en común. */
    function mismaPersona(x, y) { var a = palabras(x), b = palabras(y); return !!a[0] && a[0] === b[0] && b.filter(function (w) { return a.indexOf(w) >= 0; }).length >= 2; }
    function estaQuitada(q, key, suc) { return Object.keys(q || {}).some(function (k) { var i = k.indexOf("|"); return k.slice(0, i) === key && norm(k.slice(i + 1)) === norm(suc); }); }
    /* Sucursales que hoy valen para una ATC (sin las que se le quitaron). */
    function sucursalesDe(e, q) { return (e.sucursales || []).filter(function (s) { return !estaQuitada(q, e.key, s); }); }
    function esta(e, suc, q) { return sucursalesDe(e, q).some(function (s) { return norm(s) === norm(suc); }); }

    /* Qué hay que escribir para sacar y poner. Devuelve { equipo {key: {sucursales, estado}}, quitar [{key, sucursal}], devolver ["key|suc"],
       planilla (o null), mover [{id, de, a, lista_n}], esperan }. */
    function cambiar(o) {
        var suc = o.sucursal, q = Object.assign({}, o.quitadas), por = {}, eq = {}, quitar = [], devolver = [], afectadas = [suc], planilla = null;
        (o.equipo || []).forEach(function (e) { por[e.key] = Object.assign({}, e, { sucursales: sucursalesDe(e, q) }); });
        if (o.entra && !por[o.entra]) return { error: "Esa ATC no está en el equipo." };
        if (o.sale && !por[o.sale]) return { error: "Esa ATC no está en el equipo." };
        function sacar(key, s) {
            por[key].sucursales = por[key].sucursales.filter(function (x) { return norm(x) !== norm(s); });
            quitar.push({ key: key, sucursal: s }); q[key + "|" + s] = 1;
            eq[key] = Object.assign(eq[key] || {}, { sucursales: por[key].sucursales });
            var fil = (planilla || o.planilla || []), sin = fil.filter(function (f) { return !(norm(f.sucursal) === norm(s) && mismaPersona(f.nombre, por[key].nombre)); });
            if (sin.length !== fil.length) planilla = sin;
        }
        if (o.sale) sacar(o.sale, suc);
        if (o.entra) {
            if (o.mudar) por[o.entra].sucursales.slice().forEach(function (s) { if (norm(s) !== norm(suc)) { sacar(o.entra, s); afectadas.push(s); } });
            Object.keys(q).forEach(function (k) { var i = k.indexOf("|"); if (k.slice(0, i) === o.entra && norm(k.slice(i + 1)) === norm(suc)) { devolver.push(k); delete q[k]; } });
            if (!por[o.entra].sucursales.some(function (s) { return norm(s) === norm(suc); })) por[o.entra].sucursales.push(suc);
            por[o.entra].estado = 1; eq[o.entra] = { sucursales: por[o.entra].sucursales, estado: 1 };
        }
        if (o.nombre) {
            if (palabras(o.nombre).length < 2) return { error: "Escribí nombre y apellido, como figura en el ERP." };
            planilla = (planilla || o.planilla || []).filter(function (f) { return !mismaPersona(f.nombre, o.nombre); }).concat([{ sucursal: suc, nombre: o.nombre }]);
        }
        /* Clientes de quien ya no está en la sucursal: pasan a las que quedan, a la que menos tiene primero. */
        var mover = [], esperan = 0;
        afectadas.forEach(function (s) {
            var l = (o.asignaciones || []).filter(function (a) { return viva(a) && !a.renovo && norm(a.sucursal) === norm(s) && a.key_ejecutiva; }), carga = {}, nLista = {};
            var destino = o.sale && o.entra && norm(s) === norm(suc) ? [o.entra] : Object.keys(por).filter(function (k) { return viva(por[k]) && por[k].sucursales.some(function (x) { return norm(x) === norm(s); }); }).sort();
            l.forEach(function (a) { carga[a.key_ejecutiva] = (carga[a.key_ejecutiva] || 0) + 1; if (a.lista_n && !nLista[a.key_ejecutiva]) nLista[a.key_ejecutiva] = a.lista_n; });
            l.filter(function (a) { var e = por[a.key_ejecutiva]; return !e || !viva(e) || estaQuitada(q, a.key_ejecutiva, s); }).forEach(function (a) {
                if (!destino.length) { esperan++; return; }
                var a2 = destino.slice().sort(function (x, y) { return (carga[x] || 0) - (carga[y] || 0); })[0];
                carga[a2] = (carga[a2] || 0) + 1; mover.push({ id: a.key_cliente || a.key, de: a.key_ejecutiva, a: a2, lista_n: nLista[a2] || a.lista_n || null });
            });
        });
        return { equipo: eq, quitar: quitar, devolver: devolver, planilla: planilla, mover: mover, esperan: esperan };
    }
    /* A quien no tiene sucursal, la de la lista que ya le dio la Jefa. */
    function sugerida(e, asignaciones) {
        var n = {};
        (asignaciones || []).forEach(function (a) { if (viva(a) && a.key_ejecutiva === e.key && a.lote && a.sucursal && !a.basica && a.key_usuario_registro !== e.key) n[a.sucursal] = (n[a.sucursal] || 0) + 1; });
        return Object.keys(n).sort(function (x, y) { return n[y] - n[x]; })[0] || null;
    }
    var API = { cambiar: cambiar, sucursalesDe: sucursalesDe, mismaPersona: mismaPersona, sugerida: sugerida, montar: montar };
    if (typeof module !== "undefined" && module.exports) { module.exports = API; return; }
    raiz.ATC_puestos = API;

    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function boton(t, fn, fuerte) { return el("button", { "data-tot": "atencion", type: "button", class: "co-btn" + (fuerte ? " co-btn-fuerte" : ""), text: t, onclick: fn }); }
    /* Reparte ya las listas del día (si no se puede, se acomodan solas en la vuelta de cada hora). */
    function repartirYa() {
        try {
            var u = firebase.auth().currentUser; if (!u) return Promise.resolve(false);
            var url = "https://southamerica-east1-" + ((window.CM_FIREBASE_CONFIG || {}).projectId || "centro-de-comando-a57cf") + ".cloudfunctions.net/auto";
            return u.getIdToken().then(function (t) { return fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }, body: JSON.stringify({ accion: "correr", tarea: "basicas", pais: window.CM_PAIS === "paraguay" ? "paraguay" : "bolivia" }) }); })
                .then(function (r) { return r.ok; }).catch(function () { return false; });
        } catch (e) { return Promise.resolve(false); }
    }
    function montar(caja, ctx) {
        var q = ctx.quitadas || {}, eq = (ctx.equipo || []).filter(viva).sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); });
        /* Las del ERP más las que ya usa el equipo (por si el ERP no respondió). */
        var vis = {}, sucs = (ctx.sucursales || []).concat(eq.reduce(function (l, e) { return l.concat(e.sucursales || []); }, [])).filter(function (s) { var n = norm(s); if (!n || vis[n]) return false; vis[n] = 1; return true; }).sort(function (a, b) { return a.localeCompare(b); });
        var ocupada = false, estado = el("p", { class: "co-muted", role: "status" });
        var pendientes = (ctx.planilla || []).filter(function (f) { return !(ctx.equipo || []).some(function (e) { return viva(e) && mismaPersona(e.nombre, f.nombre); }); });
        caja.textContent = "";
        caja.appendChild(el("p", { class: "co-muted", text: "Poné a cada ATC en su sucursal una sola vez: su lista del día le llega sola. Cuando cambie, tocá «Cambiar» o «Sacar» y sus clientes pasan a la que queda." }));
        caja.appendChild(estado);
        function guardar(lista, listo) {
            if (ocupada) return; ocupada = true; estado.textContent = "Guardando…"; caja.querySelectorAll("button").forEach(function (b) { b.disabled = true; });
            var pas = 0, esp = 0;
            lista.reduce(function (p, a) { return p.then(function () { return ctx.llamar("comercial_atc_sucursal", a); }).then(function (r) { var d = (r && r.data) || {}; pas += d.pasados || 0; esp += d.esperan || 0; }); }, Promise.resolve()).then(function () {
                estado.textContent = "Guardado. Repartiendo la lista del día…";
                return repartirYa();
            }).then(function (ok) {
                ctx.avisar(listo + (pas ? " Pasaron " + pas + " clientes." : "") + (esp ? " " + esp + " clientes esperan a la próxima ATC que pongas en esa sucursal." : "") + (ok ? " Las listas ya quedaron repartidas." : " La lista del día se acomoda sola en la próxima hora."));
                ctx.recargar();
            }, function (e) { ocupada = false; estado.textContent = "No se pudo guardar: " + (ctx.textoError ? ctx.textoError(e) : (e && e.message) || e); caja.querySelectorAll("button").forEach(function (b) { b.disabled = false; }); });
        }
        /* Elegir a quién poner. sale = a quién reemplaza (o null). */
        function elegir(donde, suc, sale) {
            caja.querySelectorAll(".ps-form").forEach(function (f) { f.remove(); });
            var ops = eq.filter(function (e) { return !esta(e, suc, q); }).sort(function (a, b) { return sucursalesDe(a, q).length - sucursalesDe(b, q).length; });
            var sel = el("select", { class: "dash-select", "aria-label": "ATC" }, [el("option", { value: "", text: "Elegí una ATC…" })].concat(ops.map(function (e) { var s = sucursalesDe(e, q); return el("option", { value: e.key, text: e.nombre + (s.length ? " (está en " + s.join(", ") + ")" : " (sin sucursal)") }); }))
                .concat([el("option", { value: "+", text: "Alguien que todavía no ingresó…" })]));
            var nom = el("input", { type: "text", maxlength: "120", placeholder: "Nombre y apellido, como en el ERP", "aria-label": "Nombre y apellido" }); nom.hidden = true;
            var tam = el("input", { type: "checkbox" }), tamL = el("label", { class: "co-check" }, [tam, "También sigue en su otra sucursal"]); tamL.hidden = true;
            var ok = boton(sale ? "Cambiar" : "Poner", function () {
                if (!sel.value || (sel.value === "+" && !nom.value.trim())) { estado.textContent = "Elegí a quién poner."; sel.focus(); return; }
                var nueva = sel.value === "+" ? null : ops.filter(function (e) { return e.key === sel.value; })[0], a = { sucursal: suc };
                if (sale) a.sale = sale.key;
                if (nueva) { a.entra = nueva.key; a.mudar = !tam.checked; } else a.nombre = nom.value.trim();
                guardar([a], nueva ? nueva.nombre + " quedó en " + suc + "." : a.nombre + " queda en " + suc + " apenas ingrese con su usuario del ERP.");
            }, true);
            sel.addEventListener("change", function () { nom.hidden = sel.value !== "+"; var e = ops.filter(function (x) { return x.key === sel.value; })[0]; tamL.hidden = !(e && sucursalesDe(e, q).length); if (!nom.hidden) nom.focus(); });
            var f = el("div", { class: "ps-form" }, [el("b", { text: sale ? "¿Quién entra en lugar de " + sale.nombre + "?" : "¿Quién va a " + suc + "?" }), sel, nom, tamL, el("div", { class: "co-acciones" }, [ok, boton("Cancelar", function () { f.remove(); })])]);
            donde.appendChild(f); sel.focus();
        }
        function confirmarSacar(donde, suc, e, otras) {
            caja.querySelectorAll(".ps-form").forEach(function (f) { f.remove(); });
            var f = el("div", { class: "ps-form" }, [el("b", { text: "¿Sacar a " + e.nombre + " de " + suc + "?" }),
                el("p", { class: "co-muted", text: otras ? "Sus clientes se reparten entre las otras ATC de " + suc + "." : "No queda nadie en " + suc + ": sus clientes esperan a la próxima ATC que pongas. Si ya sabés quién entra, usá «Cambiar»." }),
                el("div", { class: "co-acciones" }, [boton("Sí, sacar", function () { guardar([{ sucursal: suc, sale: e.key }], e.nombre + " salió de " + suc + "."); }, true), boton("Cancelar", function () { f.remove(); })])]);
            donde.appendChild(f);
        }
        /* Las que todavía no tienen sucursal. */
        var sin = eq.filter(function (e) { return !sucursalesDe(e, q).length; }).map(function (e) { var s = sugerida(e, ctx.asignaciones); return { e: e, s: s && !estaQuitada(q, e.key, s) ? (sucs.filter(function (x) { return norm(x) === norm(s); })[0] || null) : null }; });
        if (sin.length) {
            var con = sin.filter(function (x) { return x.s; });
            var cs = el("section", { class: "co-card ps-sin" }, [el("h3", { class: "co-h3", text: "Sin sucursal (" + sin.length + ")" }), con.length > 1 ? boton("Aceptar las " + con.length + " propuestas", function () { guardar(con.map(function (x) { return { sucursal: x.s, entra: x.e.key }; }), con.length + " ATC quedaron en su sucursal."); }, true) : null]);
            sin.forEach(function (x) {
                var sel = el("select", { class: "dash-select", "aria-label": "Sucursal de " + x.e.nombre }, [el("option", { value: "", text: "Sucursal…" })].concat(sucs.map(function (s) { return el("option", { value: s, text: s, selected: s === x.s }); })));
                cs.appendChild(el("div", { class: "ps-fila" }, [el("div", { class: "ps-quien" }, [el("b", { text: x.e.nombre }), x.s ? el("span", { class: "co-muted", text: "Propuesta: " + x.s + ", por la lista que tiene" }) : null]), sel,
                    boton("Poner", function () { if (!sel.value) { sel.focus(); return; } guardar([{ sucursal: sel.value, entra: x.e.key }], x.e.nombre + " quedó en " + sel.value + "."); }, true),
                    boton("Ya no trabaja", function (ev) { var b = ev.currentTarget; if (b.dataset.si) { b.disabled = true; ctx.baja(x.e).then(function () { ctx.avisar(x.e.nombre + " quedó de baja."); ctx.recargar(); }, function (er) { b.disabled = false; estado.textContent = "No se pudo: " + ((er && er.message) || er); }); } else { b.dataset.si = "1"; b.textContent = "Confirmar baja"; } })]));
            });
            caja.appendChild(cs);
        }
        var rej = el("div", { class: "ps-rej" });
        sucs.forEach(function (suc) {
            var l = eq.filter(function (e) { return esta(e, suc, q); }), pen = pendientes.filter(function (f) { return norm(f.sucursal) === norm(suc); });
            var t = el("section", { class: "co-card ps-suc" + (l.length ? "" : " is-vacia") }, [el("h3", { class: "co-h3", text: suc })]);
            if (!l.length) t.appendChild(el("p", { class: "ps-falta", text: "Sin ATC" }));
            l.forEach(function (e) {
                var n = (ctx.asignaciones || []).filter(function (a) { return viva(a) && !a.renovo && a.key_ejecutiva === e.key && norm(a.sucursal) === norm(suc); }).length;
                t.appendChild(el("div", { class: "ps-fila" }, [el("div", { class: "ps-quien" }, [el("b", { text: e.nombre }), el("span", { class: "co-muted", text: n + (n === 1 ? " cliente en su lista" : " clientes en su lista") })]),
                    boton("Cambiar", function () { elegir(t, suc, e); }), boton("Sacar", function () { confirmarSacar(t, suc, e, l.length > 1); })]));
            });
            pen.forEach(function (f) { t.appendChild(el("div", { class: "ps-fila" }, [el("div", { class: "ps-quien" }, [el("b", { text: f.nombre }), el("span", { class: "co-muted", text: "Todavía no ingresó" })]),
                boton("Quitar", function () { ctx.llamar("comercial_roster_guardar", { filas: (ctx.planilla || []).filter(function (x) { return x !== f; }) }).then(ctx.recargar, function (e) { estado.textContent = "No se pudo: " + ((e && e.message) || e); }); })])); });
            t.appendChild(boton("+ Poner ATC", function () { elegir(t, suc, null); }));
            rej.appendChild(t);
        });
        if (!sucs.length) rej.appendChild(el("p", { class: "co-muted", text: "No llegaron las sucursales. Recargá la página." }));
        caja.appendChild(rej);
    }
})(typeof window !== "undefined" ? window : null);
