/* =====================================================================================================
   Retorno de la publicidad · pantalla. Bolivia y Paraguay (?pais=paraguay), el mismo módulo; cada país con lo suyo.
   - Meta: (py_)ads_dia (inversión por campaña y día) y (py_)ads_lead (leads de formularios), los baja el servidor.
   - Sistema: cada lead se busca por teléfono, CI o correo (buscar_cliente) y se miran sus compras
     (historial_paquetes_cliente). Bolivia: sistema de Calistenia; Paraguay: ERP de Paraguay (py-datos.js).
   - El cruce y el estado del CRM se guardan en el lead; nada de esto va al repositorio.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", PAIS = PY ? "paraguay" : "bolivia", P = window.PUBLICIDAD, PRE = PY ? "py_" : "";
    var PUENTE = window.CM_IG_PUENTE || ("https://southamerica-east1-" + ((window.CM_FIREBASE_CONFIG && window.CM_FIREBASE_CONFIG.projectId) || "centro-de-comando-a57cf") + ".cloudfunctions.net/igConectar");
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario del ERP no tiene permiso para esto en /centro_mando (Dirección, Marketing o Administración). Si te lo dieron hace poco, salí y volvé a entrar." : (e && e.message) || String(e); }
    function db() { return firebase.firestore(); }
    function col(n) { return db().collection(PRE + n); }
    var SIM = P.SIMBOLO[PAIS];
    function plata(n) { return n == null ? "—" : SIM + " " + Math.round(n).toLocaleString("es-BO"); }
    function num(n) { return n == null ? "—" : Math.round(n).toLocaleString("es-BO"); }
    function pct(n) { return n == null ? "—" : (n * 100).toFixed(1).replace(".", ",") + " %"; }
    function veces(n) { return n == null ? "—" : n.toFixed(2).replace(".", ",") + "×"; }
    function hoy() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
    function fechaCorta(f) { var s = String(f || "").slice(0, 10).split("-"); return s.length === 3 ? s[2] + "/" + s[1] + "/" + s[0].slice(2) : "—"; }
    function periodo(v) {
        var h = hoy(), y = +h.slice(0, 4), m = +h.slice(5, 7);
        if (v === "mes") return { desde: h.slice(0, 8) + "01", hasta: h };
        if (v === "anterior") { var pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y, fin = new Date(Date.UTC(py, pm, 0)).toISOString().slice(0, 10); return { desde: fin.slice(0, 8) + "01", hasta: fin }; }
        return { desde: P.menosDias(h, (Number(v) || 30) - 1), hasta: h };
    }

    var S = { estado: {}, cfg: {}, dias: [], leads: [], tc: null, filtro: "", cruzando: false, uid: "", nombre: "" };

    function cargar() {
        var r = periodo($("ad-periodo").value);
        S.rango = r;
        return Promise.all([
            col("ads_estado").doc(PAIS).get(), col("ads_config").doc(PAIS).get(),
            col("ads_dia").where("fecha", ">=", r.desde).get(),
            col("ads_lead").where("fecha", ">=", r.desde).get()
        ]).then(function (a) {
            S.estado = a[0].exists ? a[0].data() : {}; S.cfg = a[1].exists ? a[1].data() : {};
            S.dias = a[2].docs.map(function (d) { return d.data(); });
            S.leads = a[3].docs.map(function (d) { return Object.assign({ _id: d.id }, d.data()); }).sort(function (x, y) { return String(y.fecha).localeCompare(String(x.fecha)); });
            if (S.tc == null) S.tc = Number(S.cfg.tipo_cambio) || P.TC_DEFECTO[PAIS];
            $("ad-tc").value = S.tc;
            pintar();
        }, function (e) { msg(errTxt(e), "bad"); });
    }

    /* ---------- servidor (conectar / traer ahora) ---------- */
    function alServidor(cuerpo) {
        var u = firebase.auth().currentUser;
        return (u ? u.getIdToken() : Promise.reject(new Error("Tu sesión venció: salí y volvé a entrar con tu usuario del ERP."))).then(function (t) {
            return fetch(PUENTE, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }, body: JSON.stringify(Object.assign({ pais: PAIS }, cuerpo)) });
        }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "El servidor respondió " + r.status + "."); return j; }); });
    }
    function conectar(btn) {
        btn.disabled = true; msg("Abriendo Facebook…");
        alServidor({ publicar: "publicidad" }).then(function (j) { if (!j.url) throw new Error("No se pudo abrir la conexión."); location.href = j.url; })
            .catch(function (e) { btn.disabled = false; msg(errTxt(e), "bad"); });
    }
    function traerAhora() {
        if (!window.CM_PUEDE_CONECTAR) { msg("Traer de Meta lo hacen Marketing o Dirección. Se actualiza solo cada hora.", "warn"); return; }
        var b = $("ad-actualizar"); b.disabled = true; msg("Trayendo de Meta… (la primera vez baja 90 días y puede tardar un par de minutos)");
        alServidor({ accion: "publicidad_sync" }).then(function (r) {
            msg("Listo: " + (r.dias || 0) + " días de campañas y " + (r.leads || 0) + " leads nuevos." + (r.errores && r.errores.length ? " Avisos: " + r.errores.join(" · ") : ""), r.errores && r.errores.length ? "warn" : "ok");
            return cargar().then(function () { return cruzar(40); });
        }).catch(function (e) { msg(errTxt(e), "bad"); }).then(function () { b.disabled = false; });
    }

    /* ---------- cruce con el sistema ---------- */
    function llamar(n, a) { return CM.llamar(n, a).then(function (r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } if (r && r.result && typeof r.result === "object") r = r.result; return r || {}; }); }
    function primero(r) { if (!r) return null; if (Array.isArray(r.clientes)) return r.clientes[0] || null; if (r.cliente && typeof r.cliente === "object") return r.cliente; return r.key ? r : null; }
    function buscar(l) {
        var intentos = P.telefonos(l.telefono, PAIS).map(function (t) { return { telefono: t }; });
        if (l.ci) intentos.unshift({ ci: l.ci });
        if (l.correo) intentos.push({ correo: l.correo });
        var i = 0;
        function sig() {
            if (i >= intentos.length) return Promise.resolve(null);
            return llamar("buscar_cliente", intentos[i++]).then(primero, function () { return null; }).then(function (c) { return c || sig(); });
        }
        return sig();
    }
    function compras(c) {
        var k = c.key || c.key_usuario;
        return llamar("historial_paquetes_cliente", { key_usuario: k, limite: 100 }).then(function (r) { return r.filas || r.compras || r.paquetes || r.historial || (Array.isArray(r) ? r : []); }, function () { return []; });
    }
    function cruzarUno(l) {
        return buscar(l).then(function (c) { return c ? compras(c).then(function (h) { return P.cruzar(l, c, h); }) : P.cruzar(l, null, []); }).then(function (x) {
            x.cruce_fecha = new Date().toISOString();
            return col("ads_lead").doc(l._id).update(x).then(function () { Object.assign(l, x); });
        });
    }
    function cruzar(tope) {
        if (S.cruzando) return Promise.resolve();
        if (!PY && window.CM && !CM.conSesion()) { msg("Para cruzar con el sistema hace falta la conexión con los datos de Calistenia: volvé a entrar al centro de mando.", "warn"); return Promise.resolve(); }
        var cola = P.porCruzar(S.leads).slice(0, tope || 150);
        if (!cola.length) return Promise.resolve();
        S.cruzando = true; var hechos = 0, err = 0;
        function trabajador() {
            var l = cola.shift(); if (!l) return Promise.resolve();
            return cruzarUno(l).then(function () { hechos++; }, function () { err++; }).then(function () { msg("Cruzando leads con el sistema: " + hechos + " listos" + (cola.length ? ", faltan " + cola.length : "") + "…"); return trabajador(); });
        }
        return Promise.all([trabajador(), trabajador(), trabajador()]).then(function () {
            S.cruzando = false; pintar();
            msg("Cruce listo: " + hechos + " leads revisados" + (err ? " (" + err + " no se pudieron guardar)" : "") + ".", err ? "warn" : "ok");
        });
    }
    function guardarCRM(l, v) {
        var x = { estado_crm: v, crm_por: S.uid, crm_fecha: new Date().toISOString() };
        col("ads_lead").doc(l._id).update(x).then(function () { Object.assign(l, x); msg("Estado guardado.", "ok"); }, function (e) { msg(errTxt(e), "bad"); });
    }

    /* ---------- pintar ---------- */
    function kpi(t, v, sub, cls) { return el("div", { class: "ad-kpi" + (cls ? " " + cls : "") }, [el("span", { text: t }), el("b", { text: v }), sub ? el("small", { text: sub }) : null]); }
    function pintar() {
        var v = $("ad-vista"); v.textContent = "";
        var est = S.estado, r = P.resumen(S.dias, S.leads, { pais: PAIS, desde: S.rango.desde, hasta: S.rango.hasta, tc: S.tc }), T = r.total;
        if (!est.conectado) {
            var caja = el("div", { class: "ad-aviso" }, [el("b", { text: "Falta conectar la publicidad de Meta" + (PY ? " de Paraguay" : "") + ". " }),
                "Hay que entrar una vez con el Facebook que administra la página y la cuenta publicitaria y aceptar los permisos de anuncios y leads. Después se actualiza solo cada hora."]);
            if (window.CM_PUEDE_CONECTAR) { var b = el("button", { "data-tot": "marketing", type: "button", class: "ad-btn is-rojo", text: "Conectar publicidad de Meta", style: "margin-left:10px" }); b.onclick = function () { conectar(b); }; caja.appendChild(b); }
            else caja.appendChild(el("div", { class: "ad-nota", text: "Lo conecta Marketing o Dirección." }));
            v.appendChild(caja);
        } else {
            var info = "Conectado" + (est.cuentas && est.cuentas.length ? " · " + est.cuentas.map(function (c) { return c.nombre + " (" + c.moneda + ")"; }).join(", ") : "") + (est.ultima ? " · última actualización " + new Date(est.ultima).toLocaleString("es-BO") : "");
            v.appendChild(el("p", { class: "ad-nota", text: info }));
            if (est.vence && Date.parse(est.vence) - Date.now() < 10 * 86400000) {
                var av = el("div", { class: "ad-aviso" }, ["El permiso de Meta vence el " + fechaCorta(est.vence) + ". Volvé a conectar para que no se corte. "]);
                if (window.CM_PUEDE_CONECTAR) { var b2 = el("button", { "data-tot": "marketing", type: "button", class: "ad-btn", text: "Volver a conectar" }); b2.onclick = function () { conectar(b2); }; av.appendChild(b2); }
                v.appendChild(av);
            }
            if (est.errores && est.errores.length) v.appendChild(el("div", { class: "ad-aviso is-bad" }, ["Avisos de Meta: " + est.errores.join(" · ")]));
        }
        var roiCls = T.roi == null ? "" : T.roi >= 0 ? "is-ok" : "is-bad";
        v.appendChild(el("div", { class: "ad-kpis" }, [
            kpi("Inversión en Meta", plata(T.inversion), "En " + SIM + " (tipo de cambio " + S.tc + ")", "is-fuerte"),
            kpi("Leads", num(T.leads), "Formularios bajados · Meta cuenta " + num(T.leads_meta) + (T.mensajes ? " · " + num(T.mensajes) + " chats" : "")),
            kpi("Costo por lead", plata(T.cpl), null),
            kpi("Compraron (conversión completa)", num(T.convertidos), pct(T.conversion) + " de los leads" + (T.mediana_dias != null ? " · compran en " + T.mediana_dias + " días (mediana)" : ""), T.convertidos ? "is-ok" : ""),
            kpi("Costo por venta real", plata(T.cpa), null, T.cpa == null ? "" : "is-warn"),
            kpi("Ingresos de esos clientes", plata(T.ingresos), "Lo que compraron desde que dejaron sus datos"),
            kpi("Retorno (ROAS)", veces(T.roas), "Por cada " + SIM + " 1 invertido vuelven " + (T.roas == null ? "—" : SIM + " " + T.roas.toFixed(2).replace(".", ",")), roiCls),
            kpi("Ganancia sobre la inversión (ROI)", pct(T.roi), T.ya_clientes ? T.ya_clientes + " leads ya eran clientes" : null, roiCls)
        ]));
        if (T.leads && T.cruzados < T.leads) v.appendChild(el("p", { class: "ad-nota", text: "Faltan cruzar " + (T.leads - T.cruzados) + " leads con el sistema: las ventas reales todavía pueden subir. Tocá «Cruzar con el sistema»." }));

        /* Por campaña */
        var maxR = Math.max.apply(null, r.campanas.map(function (c) { return c.roas || 0; }).concat([1]));
        var tb = el("tbody", {}, r.campanas.map(function (c) {
            return el("tr", {}, [el("td", { class: "largo", text: c.nombre }), el("td", { class: "n", text: plata(c.inversion) }), el("td", { class: "n", text: num(c.leads) + (c.leads_meta && c.leads_meta !== c.leads ? " (" + num(c.leads_meta) + ")" : "") }),
                el("td", { class: "n", text: plata(c.cpl) }), el("td", { class: "n" + (c.convertidos ? " ok" : ""), text: num(c.convertidos) }), el("td", { class: "n", text: pct(c.conversion) }),
                el("td", { class: "n", text: plata(c.cpa) }), el("td", { class: "n", text: plata(c.ingresos) }),
                el("td", { class: "n" + (c.roas == null ? "" : c.roas >= 1 ? " ok" : " bad") }, [veces(c.roas), c.roas ? el("span", { class: "ad-barra-roas", style: "width:" + Math.round(60 * c.roas / maxR) + "px" }) : null])]);
        }));
        v.appendChild(el("div", { class: "ad-card" }, [el("h2", { text: "Por campaña" }), el("div", { class: "ad-wrap" }, [el("table", {}, [
            el("thead", {}, [el("tr", {}, ["Campaña", "Inversión", "Leads (Meta)", "Costo por lead", "Compraron", "Conversión", "Costo por venta", "Ingresos", "Retorno"].map(function (h, i) { return el("th", { class: i ? "n" : "", text: h }); }))]), tb])]),
            el("p", { class: "ad-nota", text: "Retorno = ingresos de los clientes que vinieron por la campaña ÷ inversión. En verde, la campaña ya se pagó sola (más de 1×)." })]));

        /* CRM de leads */
        var filtro = el("select", { "aria-label": "Filtrar leads" }, [["", "Todos"]].concat(Object.keys(P.ESTADOS).map(function (k) { return [k, P.ESTADOS[k]]; })).map(function (o) { var op = el("option", { value: o[0], text: o[1] }); if (S.filtro === o[0]) op.selected = true; return op; }));
        filtro.onchange = function () { S.filtro = filtro.value; pintar(); };
        var lista = S.leads.filter(function (l) { var f = String(l.fecha).slice(0, 10); return f >= S.rango.desde && f <= S.rango.hasta && (!S.filtro || (l.cruce || "pendiente") === S.filtro); });
        var filas = lista.slice(0, 400).map(function (l) {
            var sel = el("select", { "aria-label": "Estado CRM" }, P.CRM.map(function (k) { var op = el("option", { value: k, text: P.NOM_CRM[k] }); if (P.estadoCRM(l) === k) op.selected = true; return op; }));
            sel.onchange = function () { guardarCRM(l, sel.value); };
            var tel = String(l.telefono || "").replace(/\D/g, ""), c = l.cruce || "pendiente";
            return el("tr", {}, [el("td", { text: fechaCorta(l.fecha) }), el("td", { class: "largo", text: l.nombre || "—" }),
                el("td", {}, [tel ? el("a", { href: "https://wa.me/" + tel, target: "_blank", rel: "noopener noreferrer", text: l.telefono }) : "—"]),
                el("td", { class: "largo", text: l.campana || "Orgánico" }), el("td", {}, [el("span", { class: "ad-chip " + c, text: P.ESTADOS[c] || c })]),
                el("td", { class: "largo", text: l.cruce === "convertido" ? l.compra_paquete + " · " + fechaCorta(l.compra_fecha) + " · " + plata(l.compra_monto) : (l.cliente || "") }),
                el("td", {}, [sel])]);
        });
        v.appendChild(el("div", { class: "ad-card" }, [el("h2", { text: "CRM de leads (" + lista.length + ")" }), el("div", { class: "ad-barra" }, [el("label", {}, ["Ver", filtro])]),
            lista.length ? el("div", { class: "ad-wrap" }, [el("table", {}, [el("thead", {}, [el("tr", {}, ["Fecha", "Nombre", "Teléfono", "Campaña", "En el sistema", "Compra", "Estado"].map(function (h) { return el("th", { text: h }); }))]), el("tbody", {}, filas)])])
                : el("p", { class: "ad-nota", text: est.conectado ? "No hay leads de formularios en este período." : "Cuando se conecte Meta, acá aparecen todos los leads con su campaña." }),
            lista.length > 400 ? el("p", { class: "ad-nota", text: "Se muestran los 400 más nuevos; la planilla trae todos." }) : null,
            el("p", { class: "ad-nota", text: "Los chats que llegan por WhatsApp o Messenger desde un anuncio cuentan como «chats» en Meta pero no traen formulario: no se pueden cruzar uno por uno." })]));
    }

    function descargar() {
        var l = S.leads.filter(function (x) { var f = String(x.fecha).slice(0, 10); return f >= S.rango.desde && f <= S.rango.hasta; });
        var b = new Blob(["\ufeff" + P.csv(l)], { type: "text/csv;charset=utf-8" }), u = URL.createObjectURL(b);
        var a = el("a", { href: u, download: "leads-" + PAIS + "-" + S.rango.desde + "-a-" + S.rango.hasta + ".csv" }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 30000);
    }

    $("ad-eyebrow").textContent = "Calistenia Company · " + (PY ? "Paraguay" : "Bolivia") + " · Marketing";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    var q = new URLSearchParams(location.search);
    if (q.get("ads") === "ok") msg("Publicidad conectada. Tocá «Traer de Meta ahora» para bajar los últimos 90 días.", "ok");
    else if (q.get("ads") === "error") msg("No se pudo conectar: " + (q.get("motivo") || "error de Facebook") + ". Si dice que falta un permiso, la app de Meta todavía no lo tiene habilitado.", "bad");
    $("ad-periodo").onchange = function () { msg("Leyendo…"); cargar().then(function () { msg(""); }); };
    $("ad-tc").onchange = function () {
        var n = Number($("ad-tc").value); if (!(n > 0)) return; S.tc = n; pintar();
        if (window.CM_PUEDE_CONECTAR) col("ads_config").doc(PAIS).set({ tipo_cambio: n, mod_por: S.uid, fecha: new Date().toISOString() }, { merge: true }).then(function () { msg("Tipo de cambio guardado.", "ok"); }, function (e) { msg(errTxt(e), "bad"); });
    };
    $("ad-actualizar").onclick = traerAhora;
    $("ad-cruzar").onclick = function () { cruzar(300); };
    $("ad-csv").onclick = descargar;
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente() || !["direccion", "marketing", "administracion"].some(function (x) { return CMFB.tieneRolPais(x); })) { msg("Este tablero es para Dirección, Marketing y Administración. Entrá con tu usuario del ERP desde el centro de mando.", "warn"); return; }
        S.uid = CMFB.usuarioKey(); S.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || "";
        S.rango = periodo($("ad-periodo").value);
        cargar().then(function () {
            /* Si pasó más de una hora desde la última bajada, se trae de Meta al abrir (Marketing o Dirección). */
            var e = S.estado;
            if (e.conectado && window.CM_PUEDE_CONECTAR && !(Date.now() - Date.parse(e.ultima || 0) < 3600000)) return traerAhora();
            return cruzar(40);
        });
    });
})();
