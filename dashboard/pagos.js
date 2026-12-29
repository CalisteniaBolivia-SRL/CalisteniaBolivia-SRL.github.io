/* =====================================================================================================
   Pagos y compromisos (Contabilidad). Bolivia y Paraguay: el mismo código (?pais=paraguay).
   - La lista sale de las planillas de detalle del «Punto de equilibrio» y de la planilla de préstamos: las lee el
     servidor (función «pagos») y la deja en (py_)pago_compromiso/actual.
   - Se ve por día, por semana y en calendario. Cada mañana el servidor avisa al teléfono lo de hoy; los lunes,
     la semana (se activa en Automatizaciones → «Recibir avisos en este teléfono»).
   - «Registrar pago»: el servidor lo anota en la planilla de Google Sheets (Importe Pagado, Estado, Fecha Pago)
     y guarda el registro en (py_)pago_registro. Pago parcial: queda el saldo como pendiente.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", PAIS = PY ? "paraguay" : "bolivia", MON = PY ? "Gs" : "Bs", PRE = PY ? "py_" : "";
    var CFGF = window.CM_FIREBASE_CONFIG || {}, URL_FN = window.CM_PAGOS_URL || ("https://southamerica-east1-" + (CFGF.projectId || "centro-de-comando-a57cf") + ".cloudfunctions.net/pagos");
    var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"], DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
    var S = { doc: null, reg: [], vista: "dia", rubro: "", abierto: null, mes: null, dia: null, verAtr: false, msg: null, ocupado: false, caja: null, h: "h3" };

    function db() { return firebase.firestore(); }
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function pad(n) { return String(n).padStart(2, "0"); }
    function hoy() { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
    function f(iso) { return new Date(iso + "T12:00:00"); }
    function mas(iso, n) { var d = f(iso); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
    function lunesDe(iso) { var d = f(iso).getDay(); return mas(iso, d === 0 ? -6 : 1 - d); }
    function diaTxt(iso) { var d = f(iso); return DIAS[d.getDay()] + " " + d.getDate() + " de " + MESES[d.getMonth()]; }
    function corto(iso) { return iso.slice(8, 10) + "/" + iso.slice(5, 7); }
    function miles(n) { return String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
    function plata(n, moneda) { return (moneda === "USD" ? "USD" : MON) + " " + miles(n); }
    function suma(l) { var s = { local: 0, USD: 0 }; l.forEach(function (x) { s[x.moneda === "USD" ? "USD" : "local"] += x.saldo; }); return s; }
    function total(l) { var s = suma(l); return [s.local || !s.USD ? MON + " " + miles(s.local) : "", s.USD ? "USD " + miles(s.USD) : ""].filter(Boolean).join(" + "); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario no tiene permiso para ver los pagos." : (e && e.message) || String(e); }

    /* ---------- agrupar (sin pantalla: se puede probar aparte) ---------- */
    function porDia(lista, h, dias) {
        var fin = mas(h, dias), g = {}, orden = [];
        lista.filter(function (x) { return !x.atrasado && x.vence >= h && x.vence <= fin; }).forEach(function (x) { if (!g[x.vence]) { g[x.vence] = []; orden.push(x.vence); } g[x.vence].push(x); });
        return orden.sort().map(function (d) { return { clave: d, titulo: (d === h ? "Hoy · " : d === mas(h, 1) ? "Mañana · " : "") + diaTxt(d), lista: g[d] }; });
    }
    function porSemana(lista, h, semanas) {
        var l0 = lunesDe(h), out = [];
        for (var i = 0; i < semanas; i++) { var a = mas(l0, i * 7), b = mas(a, 6); out.push({ clave: a, titulo: (i === 0 ? "Esta semana" : i === 1 ? "La semana que viene" : "Semana") + " · " + corto(a) + " al " + corto(b), lista: lista.filter(function (x) { return !x.atrasado && x.vence >= (i === 0 ? h : a) && x.vence <= b; }) }); }
        return out.filter(function (s) { return s.lista.length; });
    }
    function calendario(lista, anio, mes) {
        var primero = new Date(anio, mes - 1, 1), dias = new Date(anio, mes, 0).getDate(), corr = (primero.getDay() + 6) % 7, celdas = [];
        for (var i = 0; i < corr; i++) celdas.push(null);
        for (var d = 1; d <= dias; d++) { var iso = anio + "-" + pad(mes) + "-" + pad(d); celdas.push({ dia: d, iso: iso, lista: lista.filter(function (x) { return x.vence === iso && !x.deAtrasos; }) }); }
        return celdas;
    }

    (function css() {
        if (document.getElementById("pg-css")) return;
        var s = document.createElement("style"); s.id = "pg-css";
        s.textContent = [
            ".pg { display:flex; flex-direction:column; gap:12px; }",
            ".pg-kpis { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px; }",
            ".pg-kpi { border:1px solid var(--kl-2B2E33); padding:10px 12px; display:flex; flex-direction:column; gap:3px; min-width:0; }",
            ".pg-kpi span { font-size:11px; letter-spacing:.06em; text-transform:uppercase; color:var(--kt-A4A8AF); } .pg-kpi b { font-size:20px; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; } .pg-kpi small { font-size:12px; color:var(--kt-A4A8AF); }",
            ".pg-kpi.is-mal { border-color:#E30613; border-left-width:4px; } .pg-kpi.is-mal b { color:var(--kt-E5736B); }",
            ".pg-barra { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }",
            ".pg-tabs { display:flex; flex-wrap:wrap; border:1px solid var(--kl-2B2E33); } .pg-tabs button { background:none; border:0; border-right:1px solid var(--kl-2B2E33); color:var(--kt-C4C8CE); padding:8px 12px; font:inherit; font-size:13px; cursor:pointer; } .pg-tabs button:last-child { border-right:0; }",
            ".pg-tabs button.is-on { background:#E30613; color:#fff; font-weight:700; }",
            ".pg select, .pg input, .pg textarea { background:var(--kb-101113); border:1px solid var(--kl-3A3D42); color:var(--kt-FFFFFF); padding:8px 10px; font:inherit; font-size:14px; border-radius:0; min-width:0; max-width:100%; }",
            ".pg-btn { background:var(--kb-1A1C1F); border:1px solid var(--kl-3A3D42); color:var(--kt-FFFFFF); padding:8px 12px; font:inherit; font-size:13px; cursor:pointer; border-radius:0; } .pg-btn:hover { border-color:var(--kl-FFFFFF); } .pg-btn.is-rojo { color:#fff; background:#E30613; border-color:#E30613; font-weight:700; } .pg-btn[disabled] { opacity:.5; cursor:default; }",
            ".pg-nota { font-size:12px; color:var(--kt-A4A8AF); margin:0; } .pg-aviso { margin:0; padding:8px 10px; border-left:3px solid #E0A84F; background:var(--kb-1A1712); font-size:13px; color:var(--kt-E9D9B8); } .pg-aviso.is-ok { border-color:#6FBF95; background:var(--kb-121A15); color:var(--kt-CDE9D9); } .pg-aviso.is-mal { border-color:#E30613; background:var(--kb-1C1213); color:var(--kt-F0C9C6); }",
            ".pg-grupo { border:1px solid var(--kl-2B2E33); } .pg-grupo > header { display:flex; flex-wrap:wrap; justify-content:space-between; gap:6px 12px; padding:8px 10px; background:var(--kb-17181B); font-size:13px; } .pg-grupo > header b { font-variant-numeric:tabular-nums; } .pg-grupo.is-hoy > header { border-left:4px solid #E30613; } .pg-grupo.is-atr > header { color:var(--kt-E5736B); cursor:pointer; }",
            ".pg-fila { display:grid; grid-template-columns:minmax(0,1fr) auto auto; gap:6px 12px; align-items:center; padding:8px 10px; border-top:1px solid var(--kl-25272B); }",
            ".pg-fila p { margin:0; font-size:14px; overflow-wrap:anywhere; } .pg-fila small { display:block; font-size:12px; color:var(--kt-A4A8AF); } .pg-fila b { font-variant-numeric:tabular-nums; white-space:nowrap; }",
            ".pg-chip { display:inline-block; font-size:11px; padding:1px 6px; border:1px solid var(--kl-3A3D42); color:var(--kt-C4C8CE); margin-left:6px; } .pg-chip.is-aprox { border-color:#E0A84F; color:var(--kt-E0A84F); } .pg-chip.is-atr { border-color:#E5736B; color:var(--kt-E5736B); }",
            ".pg-form { grid-column:1/-1; display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px 10px; padding:10px; background:var(--kb-141518); border:1px solid var(--kl-2B2E33); } .pg-form label { display:flex; flex-direction:column; gap:4px; font-size:12px; color:var(--kt-A4A8AF); min-width:0; } .pg-form .pg-todo { grid-column:1/-1; }",
            ".pg-cal { display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); border-left:1px solid var(--kl-2B2E33); border-top:1px solid var(--kl-2B2E33); } .pg-cal > div { border-right:1px solid var(--kl-2B2E33); border-bottom:1px solid var(--kl-2B2E33); min-height:64px; padding:4px 6px; font-size:12px; display:flex; flex-direction:column; gap:2px; min-width:0; }",
            ".pg-cal .pg-dn { color:var(--kt-A4A8AF); font-size:11px; text-transform:uppercase; min-height:0; text-align:center; } .pg-cal .pg-d { cursor:pointer; } .pg-cal .pg-d:hover { background:var(--kb-17181B); } .pg-cal .pg-d.is-hoy { outline:2px solid #E30613; outline-offset:-2px; } .pg-cal .pg-d.is-sel { background:var(--kb-1F2125); } .pg-cal .pg-d.is-pas { color:var(--kt-70747B); }",
            ".pg-cal .pg-d b { font-size:12px; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; } .pg-cal .pg-d i { font-style:normal; color:var(--kt-A4A8AF); font-size:11px; }",
            ".pg-tabla { width:100%; border-collapse:collapse; font-size:13px; } .pg-tabla th, .pg-tabla td { text-align:left; padding:6px 8px; border-bottom:1px solid var(--kl-25272B); vertical-align:top; } .pg-tabla th { color:var(--kt-A4A8AF); font-weight:600; font-size:11px; text-transform:uppercase; letter-spacing:.05em; }",
            "@media (max-width:760px) { .pg-kpis { grid-template-columns:repeat(2,minmax(0,1fr)); } .pg-form { grid-template-columns:repeat(2,minmax(0,1fr)); } .pg-fila { grid-template-columns:minmax(0,1fr) auto; } .pg-fila .pg-acc { grid-column:1/-1; } .pg-cal > div { min-height:52px; padding:3px; } .pg-cal .pg-d b { font-size:10px; } }"
        ].join("\n");
        document.head.appendChild(s);
    })();

    /* ---------- datos ---------- */
    function cargar() {
        return Promise.all([db().collection(PRE + "pago_compromiso").doc("actual").get(), db().collection(PRE + "pago_registro").orderBy("fecha", "desc").limit(80).get()]).then(function (r) {
            S.doc = r[0].exists ? r[0].data() : null; S.reg = r[1].docs.map(function (d) { return Object.assign({ _id: d.id }, d.data()); });
        });
    }
    function servidor(cuerpo) {
        var u = firebase.auth().currentUser;
        if (!u) return Promise.reject(new Error("Tu sesión venció: volvé a ingresar."));
        return u.getIdToken().then(function (t) { return fetch(URL_FN, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }, body: JSON.stringify(Object.assign({ pais: PAIS }, cuerpo)) }); })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw Object.assign(new Error(d.error || "El servidor respondió " + r.status + "."), { status: r.status }); return d; }); },
                function () { throw new Error("No pude hablar con el servidor de pagos. Puede que todavía no esté publicado."); });
    }
    function releer() {
        S.ocupado = true; S.msg = { t: "Leyendo las planillas…" }; pintar();
        return servidor({ accion: "leer" }).then(function () { return cargar(); }).then(function () { S.msg = { t: "Planillas leídas.", c: "is-ok" }; }, function (e) { S.msg = { t: errTxt(e), c: "is-mal" }; }).then(function () { S.ocupado = false; pintar(); });
    }
    /* avisos al teléfono: el mismo mecanismo de Automatizaciones, en una lista aparte solo para pagos (cm_push_pagos) */
    function activarAvisos() {
        if (!("serviceWorker" in navigator) || !("Notification" in window) || !("PushManager" in window)) return Promise.reject(new Error("Este navegador no recibe avisos. En iPhone: primero «Compartir → Agregar a pantalla de inicio» y abrí el centro de mando desde ese ícono."));
        var script = function (src) { return new Promise(function (ok, mal) { if (document.querySelector('script[src="' + src + '"]')) return ok(); var e = document.createElement("script"); e.src = src; e.onload = ok; e.onerror = function () { mal(new Error("No se pudo cargar el módulo de avisos.")); }; document.head.appendChild(e); }); };
        return Notification.requestPermission().then(function (p) {
            if (p !== "granted") throw new Error("El navegador no dio permiso para avisos: activalo en el candado de la barra de direcciones y volvé a tocar.");
            return Promise.all([script("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js"), navigator.serviceWorker.register("avisos-sw.js?v=1", { scope: "./" }).then(function () { return navigator.serviceWorker.ready; })]);
        }).then(function (r) { return firebase.messaging().getToken({ serviceWorkerRegistration: r[1] }); }).then(function (token) {
            if (!token) throw new Error("No se pudo activar los avisos en este navegador.");
            return crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)).then(function (h) {
                var id = Array.prototype.map.call(new Uint8Array(h), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("").slice(0, 32) + "_" + PAIS;
                try { localStorage.setItem("cm_push_pagos_" + PAIS, id); } catch (e) {}
                return db().collection("cm_push_pagos").doc(id).set({ uid: firebase.auth().currentUser.uid, pais: PAIS, token: token, nombre: String((window.CM_USUARIO && CM_USUARIO.nombre) || "").slice(0, 80), ua: navigator.userAgent.slice(0, 300), fecha: new Date().toISOString() });
            });
        });
    }
    function conAvisos() { try { return !!localStorage.getItem("cm_push_pagos_" + PAIS); } catch (e) { return false; } }
    /* la lista se guarda con «atrasado» del día en que se leyó: se recalcula con la fecha de hoy */
    function lista() { var h = hoy(); return ((S.doc && S.doc.lista) || []).map(function (x) { return Object.assign({}, x, { atrasado: !!x.deAtrasos || x.vence < h }); }).filter(function (x) { return !S.rubro || x.rubro === S.rubro; }); }

    /* ---------- pantalla ---------- */
    function fila(x) {
        var abierto = S.abierto === x.id;
        var r = el("div", { class: "pg-fila" }, [
            el("div", {}, [el("p", {}, [x.concepto, x.estado === "aproximado" ? el("span", { class: "pg-chip is-aprox", text: "aproximado" }) : null, x.atrasado && !x.deAtrasos ? el("span", { class: "pg-chip is-atr", text: "venció el " + corto(x.vence) }) : null, x.pagado > 0 ? el("span", { class: "pg-chip", text: "ya pagó " + plata(x.pagado, x.moneda) }) : null]),
                el("small", { text: [x.rubro, x.mesTxt ? x.mesTxt.trim() + (x.anio ? " " + x.anio : "") : "", x.cuenta, x.sinDia ? "sin día de pago en la planilla: tomé fin de mes" : ""].filter(Boolean).join(" · ") })]),
            el("b", { text: plata(x.saldo, x.moneda) }),
            el("div", { class: "pg-acc" }, [el("button", { type: "button", class: "pg-btn", text: abierto ? "Cerrar" : "Registrar pago", onclick: function () { S.abierto = abierto ? null : x.id; S.msg = null; pintar(); } })])]);
        if (abierto) r.appendChild(formulario(x));
        return r;
    }
    function formulario(x) {
        var m = el("input", { type: "number", min: "0", step: "any", inputmode: "decimal", value: String(x.saldo), "aria-label": "Monto pagado" }), fe = el("input", { type: "date", value: hoy(), max: hoy(), "aria-label": "Fecha del pago" });
        var real = x.origen === "pe" ? el("input", { type: "number", min: "0", step: "any", inputmode: "decimal", placeholder: String(x.debe), "aria-label": "Importe real" }) : null, nota = el("input", { type: "text", maxlength: "300", placeholder: "Opcional", "aria-label": "Nota" });
        var b = el("button", { type: "button", class: "pg-btn is-rojo", text: x.origen === "pe" ? "Guardar y anotar en la planilla" : "Guardar el pago" });
        b.onclick = function () {
            var monto = Number(m.value);
            if (!(monto > 0)) { S.msg = { t: "Escribí cuánto se pagó.", c: "is-mal" }; return pintar(); }
            b.disabled = true; b.textContent = "Anotando…";
            servidor({ accion: "pagar", id: x.id, monto: monto, fecha: fe.value, importeReal: real && real.value.trim() !== "" ? Number(real.value) : null, nota: nota.value })
                .then(function (d) {
                    S.abierto = null;
                    S.msg = { c: "is-ok", t: (d.queda > 0.005 ? "Pago parcial guardado: quedan " + plata(d.queda, x.moneda) + " pendientes. " : "Pago guardado. ") + (d.planilla ? "Anotado en la planilla, hoja «" + x.hoja + "», celdas " + d.celdas.map(function (c) { return c.celda; }).filter(function (c, i, a) { return a.indexOf(c) === i; }).join(", ") + "." + (d.sinFecha ? " No quedaba columna de fecha libre: la fecha quedó solo en el historial." : "") : "Esta planilla no tiene dónde anotar pagos: quedó en el historial del centro de mando.") };
                    return cargar();
                }, function (e) { S.msg = { t: errTxt(e), c: "is-mal" }; if (e.status === 409) return releer(); })
                .then(pintar);
        };
        return el("div", { class: "pg-form" }, [
            el("label", {}, ["Monto pagado (" + (x.moneda === "USD" ? "USD" : MON) + ")", m]), el("label", {}, ["Fecha del pago", fe]),
            real ? el("label", {}, ["Importe real, si fue otro", real]) : null, el("label", {}, ["Nota", nota]),
            el("p", { class: "pg-nota pg-todo", text: x.origen === "pe" ? "Se debe " + plata(x.debe, x.moneda) + (x.pagado > 0 ? " y ya hay pagado " + plata(x.pagado, x.moneda) : "") + ". Si pagás menos, queda el saldo como pendiente. Se anota en la planilla «" + x.rubro + "», hoja «" + x.hoja + "», fila de " + (x.mesTxt || "").trim() + "." : "La planilla de préstamos calcula todo con fórmulas y no tiene dónde anotar pagos: este pago queda en el historial del centro de mando." }),
            el("div", { class: "pg-todo" }, [b])]);
    }
    function grupo(g, cls, cerrado, alternar) {
        var cab = el("header", alternar ? { onclick: alternar, role: "button", tabindex: "0" } : {}, [el("span", { text: g.titulo + " · " + g.lista.length + (g.lista.length === 1 ? " pago" : " pagos") + (alternar ? (cerrado ? " · tocá para ver" : " · tocá para ocultar") : "") }), el("b", { text: total(g.lista) })]);
        return el("section", { class: "pg-grupo " + (cls || "") }, [cab].concat(cerrado ? [] : g.lista.map(fila)));
    }
    function historial() {
        if (!S.reg.length) return el("p", { class: "pg-nota", text: "Todavía no hay pagos registrados desde el centro de mando." });
        return el("div", { style: "overflow-x:auto" }, [el("table", { class: "pg-tabla" }, [el("thead", {}, [el("tr", {}, ["Registrado", "Pago", "Concepto", "Monto", "Quedó", "Planilla", "Por"].map(function (t) { return el("th", { text: t }); }))]),
            el("tbody", {}, S.reg.filter(function (r) { return !S.rubro || r.rubro === S.rubro; }).map(function (r) {
                return el("tr", {}, [el("td", { text: corto(String(r.fecha).slice(0, 10)) + " " + new Date(r.fecha).toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit" }) }), el("td", { text: r.fechaPago ? corto(r.fechaPago) : "" }),
                    el("td", {}, [r.concepto, el("small", { class: "pg-nota", style: "display:block", text: [r.rubro, r.mes ? String(r.mes).trim() + (r.anio ? " " + r.anio : "") : "", r.nota].filter(Boolean).join(" · ") })]),
                    el("td", { text: plata(r.monto, r.moneda) }), el("td", { text: r.queda > 0.005 ? plata(r.queda, r.moneda) + " pendiente" : "Pagado" }),
                    el("td", { text: r.planilla ? "«" + r.hoja + "» " + (r.celdas || []).map(function (c) { return c.celda; }).filter(function (c, i, a) { return a.indexOf(c) === i; }).join(", ") + (r.antes ? " · antes pagado " + miles(r.antes.pagado) : "") : "Solo en el centro de mando" }), el("td", { text: r.por || "" })]);
            }))])]);
    }
    function pintar() {
        var c = S.caja; if (!c) return;
        var w = el("div", { class: "pg" }), h = hoy(), L = lista(), todos = (S.doc && S.doc.lista) || [];
        w.appendChild(el(S.h, { class: S.h === "h3" ? "cb-h3" : "", text: "Pagos y compromisos" }));
        w.appendChild(el("p", { class: S.h === "h3" ? "cb-note" : "op-muted", text: "Lo que hay que pagar según las planillas de punto de equilibrio y la de préstamos. Cada mañana llega el aviso al teléfono con lo de hoy; los lunes, con la semana. Al registrar un pago se anota solo en la planilla." }));
        if (S.msg) w.appendChild(el("p", { class: "pg-aviso " + (S.msg.c || ""), role: "status", text: S.msg.t }));
        if (!S.doc) {
            w.appendChild(el("p", { class: "pg-aviso", text: "Todavía no se leyeron las planillas de " + (PY ? "Paraguay" : "Bolivia") + "." }));
            w.appendChild(el("div", {}, [el("button", { type: "button", class: "pg-btn is-rojo", disabled: S.ocupado, text: "Leer las planillas ahora", onclick: releer })]));
            c.textContent = ""; c.appendChild(w); return;
        }
        (S.doc.errores || []).forEach(function (e) { w.appendChild(el("p", { class: "pg-aviso", text: e })); });
        if (S.doc.cuenta) w.appendChild(el("p", { class: "pg-nota", text: "Para anotar los pagos, cada archivo de detalle tiene que estar compartido como Editor con la cuenta del servidor: " + S.doc.cuenta }));
        var atr = L.filter(function (x) { return x.atrasado && x.estado !== "aproximado"; }), deHoy = L.filter(function (x) { return x.vence === h && !x.atrasado; }), sem = L.filter(function (x) { return !x.atrasado && x.vence >= h && x.vence <= mas(h, 7); }), mesL = L.filter(function (x) { return !x.atrasado && x.vence.slice(0, 7) === h.slice(0, 7) && x.vence >= h; });
        w.appendChild(el("div", { class: "pg-kpis" }, [
            el("div", { class: "pg-kpi" + (atr.length ? " is-mal" : "") }, [el("span", { text: "Atrasados" }), el("b", { text: total(atr) }), el("small", { text: atr.length + (atr.length === 1 ? " pago vencido" : " pagos vencidos") })]),
            el("div", { class: "pg-kpi" }, [el("span", { text: "Hoy" }), el("b", { text: total(deHoy) }), el("small", { text: deHoy.length + (deHoy.length === 1 ? " pago" : " pagos") })]),
            el("div", { class: "pg-kpi" }, [el("span", { text: "Próximos 7 días" }), el("b", { text: total(sem) }), el("small", { text: sem.length + (sem.length === 1 ? " pago" : " pagos") })]),
            el("div", { class: "pg-kpi" }, [el("span", { text: "Lo que queda del mes" }), el("b", { text: total(mesL) }), el("small", { text: mesL.length + (mesL.length === 1 ? " pago" : " pagos") })])]));
        var rubros = []; todos.forEach(function (x) { if (rubros.indexOf(x.rubro) < 0) rubros.push(x.rubro); });
        var sel = el("select", { "aria-label": "Rubro" }, [el("option", { value: "", text: "Todos los rubros" })].concat(rubros.map(function (r) { return el("option", { value: r, text: r, selected: r === S.rubro }); })));
        sel.onchange = function () { S.rubro = sel.value; pintar(); };
        w.appendChild(el("div", { class: "pg-barra" }, [
            el("div", { class: "pg-tabs", role: "tablist" }, [["dia", "Por día"], ["semana", "Por semana"], ["cal", "Calendario"], ["hist", "Historial de pagos"]].map(function (t) { return el("button", { type: "button", role: "tab", class: S.vista === t[0] ? "is-on" : "", "aria-selected": S.vista === t[0] ? "true" : "false", text: t[1], onclick: function () { S.vista = t[0]; S.abierto = null; pintar(); } }); })),
            sel, el("button", { type: "button", class: "pg-btn", disabled: S.ocupado, text: "Volver a leer las planillas", onclick: releer }),
            el("span", { class: "pg-nota", text: "Leído el " + corto(String(S.doc.fecha).slice(0, 10)) + " a las " + new Date(S.doc.fecha).toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit" }) })]));
        w.appendChild(el("div", { class: "pg-barra" }, [el("button", { type: "button", class: "pg-btn", text: conAvisos() ? "Avisos activados en este equipo · volver a activar" : "Recibir avisos de pagos en este teléfono", onclick: function () { S.msg = { t: "Activando avisos…" }; pintar(); activarAvisos().then(function () { S.msg = { t: "Listo: cada mañana a las 8 te llega lo que vence hoy; los lunes, la semana.", c: "is-ok" }; }, function (e) { S.msg = { t: errTxt(e), c: "is-mal" }; }).then(pintar); } }),
            el("span", { class: "pg-nota", text: "Tocalo una vez en cada teléfono o computadora que tenga que recibir el aviso." })]));
        if (S.vista === "hist") w.appendChild(historial());
        else if (S.vista === "cal") {
            var ym = S.mes || h.slice(0, 7), y = +ym.slice(0, 4), m = +ym.slice(5, 7), mover = function (n) { var d = new Date(y, m - 1 + n, 1); S.mes = d.getFullYear() + "-" + pad(d.getMonth() + 1); S.dia = null; pintar(); };
            w.appendChild(el("div", { class: "pg-barra" }, [el("button", { type: "button", class: "pg-btn", "aria-label": "Mes anterior", text: "‹", onclick: function () { mover(-1); } }), el("b", { text: MESES[m - 1] + " " + y }), el("button", { type: "button", class: "pg-btn", "aria-label": "Mes siguiente", text: "›", onclick: function () { mover(1); } })]));
            var cal = el("div", { class: "pg-cal" }, ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"].map(function (d) { return el("div", { class: "pg-dn", text: d }); }));
            calendario(L, y, m).forEach(function (d) {
                if (!d) return cal.appendChild(el("div", {}));
                cal.appendChild(el("div", { class: "pg-d" + (d.iso === h ? " is-hoy" : "") + (d.iso === S.dia ? " is-sel" : "") + (d.iso < h ? " is-pas" : ""), role: "button", tabindex: "0", "aria-label": diaTxt(d.iso) + ": " + d.lista.length + " pagos", onclick: function () { S.dia = d.iso; S.abierto = null; pintar(); } },
                    [el("span", { text: String(d.dia) }), d.lista.length ? el("b", { text: total(d.lista) }) : null, d.lista.length ? el("i", { text: d.lista.length + (d.lista.length === 1 ? " pago" : " pagos") }) : null]));
            });
            w.appendChild(cal);
            var sd = S.dia || (ym === h.slice(0, 7) ? h : null), ld = sd ? L.filter(function (x) { return x.vence === sd && !x.deAtrasos; }) : [];
            if (sd) w.appendChild(ld.length ? grupo({ titulo: diaTxt(sd), lista: ld }, sd === h ? "is-hoy" : "") : el("p", { class: "pg-nota", text: "Nada que pagar el " + diaTxt(sd) + "." }));
        } else {
            if (atr.length) w.appendChild(grupo({ titulo: "Atrasados", lista: atr }, "is-atr", !S.verAtr, function () { S.verAtr = !S.verAtr; pintar(); }));
            var gs = S.vista === "dia" ? porDia(L, h, 14) : porSemana(L, h, 8);
            if (!gs.length) w.appendChild(el("p", { class: "pg-nota", text: S.vista === "dia" ? "Nada que pagar en los próximos 14 días." : "Nada que pagar en las próximas 8 semanas." }));
            gs.forEach(function (g) { w.appendChild(grupo(g, g.clave === h ? "is-hoy" : "")); });
            var ap = L.filter(function (x) { return x.atrasado && x.estado === "aproximado"; });
            if (ap.length) w.appendChild(el("p", { class: "pg-nota", text: ap.length + " montos aproximados de meses pasados (" + total(ap) + ") no se cuentan como atrasados: falta que Administración cargue el monto real en la planilla." }));
        }
        c.textContent = ""; c.appendChild(w);
    }

    window.PAGOS = { _p: { porDia: porDia, porSemana: porSemana, calendario: calendario, lunesDe: lunesDe },
        /* para pantallas que arman su vista solas (Puntos de equilibrio): se monta en la caja que le pasan */
        montar: function (c, h) { S.caja = c; S.h = h || "h2"; if (S.doc || S.cargado) return pintar(); c.appendChild(el("p", { class: "op-muted", text: "Cargando pagos y compromisos…" })); cargar().then(function () { S.cargado = true; pintar(); }, function (e) { c.textContent = ""; c.appendChild(el("p", { class: "op-muted", text: errTxt(e) })); }); },
        auto: function (id) {
            var c = document.getElementById(id); if (!c) return; S.caja = c;
            var ir = function () { cargar().then(pintar, function (e) { c.textContent = ""; c.appendChild(el("h3", { class: "cb-h3", text: "Pagos y compromisos" })); c.appendChild(el("p", { class: "cb-note", text: errTxt(e) })); }); };
            var listo = window.CMFB && window.CMFB.listo; if (listo && listo.then) listo.then(ir, ir); else ir();
        } };
})();
