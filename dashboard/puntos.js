/* =====================================================================================================
   Puntos de equilibrio · pantalla. Bolivia y Paraguay (?pais=paraguay), el mismo módulo; cada país con sus enlaces
   (pe_config/archivos · py_pe_config/archivos). Solo Dirección y Administración.
   - Dos archivos de Google Sheets: «Punto de equilibrio» y «Crowdfunding» (préstamos con terceros con intereses). Cada archivo puede tener varias pestañas (un enlace por pestaña).
   - Los datos se leen de la planilla al abrir, cada 5 minutos y al volver a la pestaña: lo que se cambia en la
     planilla se ve acá, ordenado (encabezados, totales y cifras clave).
   - «Cuentas por pagar»: lo cargado en el sistema (pendiente, vencido, próximos 30 días, fijo y variable).
   - «Tesorería»: la caja semana a semana por 13 semanas (cuentas en tesoreria-logica.js).
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", P = window.PUNTOS, CADA = 5 * 60000;
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function errTxt(e) { return e && e.code === "permission-denied" ? "Tu usuario no tiene permiso para esto." : (e && e.message) || String(e); }
    function db() { return firebase.firestore(); }
    function cfgRef() { return db().collection((PY ? "py_" : "") + "pe_config").doc("archivos"); }
    function hora(d) { return d ? d.toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit" }) : ""; }
    var MON = PY ? "Gs" : "Bs";
    function plata(n) { return MON + " " + P.fmt(Math.round(n || 0)); }

    var ARCH = [
        { id: "equilibrio", nombre: "Punto de equilibrio", ayuda: "Costos fijos, costos variables, margen de contribución, punto de equilibrio y proyecciones." },
        { id: "crowdfunding", nombre: "Crowdfunding", ayuda: "Préstamos con terceros que generan intereses: quién puso, cuánto, a qué tasa, cuotas y saldo." },
        /* «Tercer archivo» y la pestaña «Cuentas por pagar» se quitaron a pedido de Dirección (23/12/2026). Las cuentas
           por pagar y sus prioridades siguen en Administración y Contabilidad. */
    ];
    var S = { abre: {}, det: {}, pagados: {}, admin: false, nombre: "", vista: "resumen", cfg: {}, hojas: {}, leyendo: {}, cxp: null, cxpErr: null, ultima: null };

    function nombreDe(a) { return (a.id === "tercero" && S.cfg.tercero_nombre) || a.nombre; }
    function enlacesDe(a) { return P.enlaces(S.cfg[a.id] || ""); }

    /* ---------- leer las planillas ---------- */
    function leerArchivo(a) {
        var l0 = enlacesDe(a); if (!l0.length) { S.hojas[a.id] = []; return Promise.resolve(); }
        S.leyendo[a.id] = true;
        return visibles(l0).then(function (l) { return Promise.all(l.map(function (u) {
            return fetch(P.urlCsv(u) + "&_=" + Date.now(), { cache: "no-store" }).then(function (r) {
                if (!r.ok) throw new Error("La planilla respondió " + r.status);
                var tipo = r.headers.get("content-type") || "";
                return r.text().then(function (t) { if (/html/i.test(tipo) || /^\s*<(!doctype|html)/i.test(t)) throw new Error("privada"); var g = P.csv(t); return { url: u, hoja: P.ordenar(g), filas: g }; });
            }).catch(function (e) { return { url: u, error: /privada|Failed to fetch|NetworkError|Load failed/i.test(e.message) ? "No se pudo leer: la planilla no está compartida como «Cualquier persona con el enlace · Lector»." : e.message }; });
        })); }).then(function (r) { S.hojas[a.id] = r; S.leyendo[a.id] = false; S.ultima = new Date(); });
    }
    /* Pestañas ocultas en Google Sheets: tampoco se muestran acá. La vista web de la planilla (htmlview) lista solo
       las pestañas visibles; si no se puede leer, se muestran todas como antes. */
    function visibles(l) {
        var ids = {}; l.forEach(function (u) { var id = P.idDe(u); if (id) ids[id] = 1; });
        return Promise.all(Object.keys(ids).map(function (id) {
            return fetch("https://docs.google.com/spreadsheets/d/" + id + "/htmlview?_=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; })
                .then(function (t) { var g = P.gidsVisibles(t); return [id, g.length ? g : null]; }, function () { return [id, null]; });
        })).then(function (pares) {
            var vis = {}; pares.forEach(function (x) { vis[x[0]] = x[1]; });
            return l.filter(function (u) { var v = vis[P.idDe(u)]; return !v || v.indexOf(String(P.gidDe(u) || "0")) >= 0; });
        });
    }
    /* lo que el contador o Administración marcó como pagado (sale de los totales) */
    function leerPagados() { return db().collection((PY ? "py_" : "") + "sede_costo").doc("prioridad_pagos").get().then(function (d) { S.pagados = (d.exists && d.data().pagados) || {}; }, function () {}); }
    /* tipo de cambio del día del banco central (P.leerTc: el mismo que usa Proyectado) */
    function leerTc() { return P.leerTc(db(), PY); }
    function leerTodo() { S.det = {}; return Promise.all(ARCH.map(leerArchivo).concat([leerCxp(), leerPagados()])); }

    /* ---------- cuentas por pagar del sistema ---------- */
    function leerCxp() {
        if (PY) { S.cxp = null; return Promise.resolve(); }
        if (!window.CM || !CM.llamar) return Promise.resolve();
        return CM.llamar("cuentas_por_pagar_listar", { estado_pago: "pendiente" }).then(function (r) {
            var l = (r && r.filas) || [], hoy = new Date().toISOString().slice(0, 10), en30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
            var t = { total: 0, vencido: 0, nVenc: 0, prox30: 0, fijo: 0, variable: 0, n: l.length, cat: {}, lista: l };
            l.forEach(function (c) {
                var s = Number(c.saldo) || 0; t.total += s;
                if (c.fecha_vencimiento < hoy) { t.vencido += s; t.nVenc++; } else if (c.fecha_vencimiento <= en30) t.prox30 += s;
                if (c.tipo_costo === "fijo") t.fijo += s; else t.variable += s;
                var k = c.categoria || "otros"; t.cat[k] = (t.cat[k] || 0) + s;
            });
            S.cxp = t; S.cxpErr = null;
        }, function (e) { S.cxpErr = errTxt(e); });
    }

    /* ---------- pintar una hoja ordenada ---------- */
    function kpis(claves, max) {
        if (!claves.length) return null;
        return el("div", { class: "pe-kpis" }, claves.slice(0, max || 8).map(function (c, i) {
            var fuerte = c.fuerte || /equilibrio/i.test(c.t) || (i === 0 && c.suma);
            return el("div", { class: "pe-kpi" + (fuerte ? " is-fuerte" : "") + (c.n < 0 ? " is-bad" : "") }, [el("span", { text: c.t }), el("b", { text: c.txt || P.fmt(c.n, c.pct) }), c.nota ? el("small", { text: c.nota }) : c.col && !c.suma && !/^columna|^%$/i.test(c.col) ? el("small", { text: c.col }) : null]);
        }));
    }
    /* La columna del detalle (Detalle, Concepto, Motivo, Inversor…) queda fija al recorrer la tabla hacia el costado.
       Si no es la primera, pasa a ser la segunda y quedan fijas las dos (la primera suele decir quién o qué). */
    /* Punto de equilibrio: siempre primero el total del mes en que estamos (y lo que viene de meses anteriores). */
    function clavesDe(a, h, url) {
        var cl = h.claves.slice();
        if (a.id === "equilibrio") {
            var m = P.totalMes(h, new Date(), "eq" + (P.gidDe(url) || "0"), S.pagados, MON);
            if (m) cl.unshift({ t: "Total de " + m.periodo, n: m.total, txt: m.totalTxt, fuerte: true, suma: true, nota: m.n + " cuentas este mes" },
                /* al lado: todo lo que se debe del mes anterior para atrás */
                { t: "Suma de cuentas por pagar de meses anteriores", n: m.arrastre, txt: m.arrastreTxt, fuerte: true, suma: true, nota: m.nArr ? m.desde + " → " + m.anterior + " · " + m.nArr + " cuentas" : "Nada pendiente de meses anteriores" });
        }
        /* lo importante del crowdfunding arriba: tasa promedio e interés al año, después los totales */
        return cl.sort(function (x, y) { return (y.fuerte ? 1 : 0) - (x.fuerte ? 1 : 0); });
    }
    /* ---------- desplegar un renglón: la pestaña de la planilla con su detalle, uno por uno ---------- */
    function leerDet(url, tab) {
        var k = url + "|" + tab; if (S.det[k]) return S.det[k].p;
        var d = S.det[k] = {};
        d.p = fetch(P.urlTab(url, tab) + "&_=" + Date.now(), { cache: "no-store" }).then(function (r) {
            if (!r.ok) throw new Error("La planilla respondió " + r.status);
            return r.text();
        }).then(function (t) {
            if (/^\s*<(!doctype|html)/i.test(t)) throw new Error("No se pudo leer: la planilla no está compartida como «Cualquier persona con el enlace · Lector».");
            var g = P.csv(t);
            /* si la pestaña no existe, Google devuelve la primera (el resumen «DETALLE») */
            if (g.length && /^detalle$/i.test(String(g[0][0] || "").trim())) throw new Error("La planilla no tiene la pestaña «" + tab + "».");
            d.hoja = P.ordenar(g);
        }).catch(function (e) { d.error = (e && e.message) || String(e); });
        return d.p;
    }
    /* El detalle entra en la MISMA tabla, un renglón por cuenta y cada monto debajo de su mes: un solo encabezado de
       fechas y una sola barra (pedido del director, 29/12/2026). ctx = { h, orden, nFijas, clase(j), dec, ancho() } */
    function detalleFila(url, tab, tr, ctx) {
        var k = url + "|" + tab, clave = "det-" + tab;
        var limpiar = function () { while (tr.nextSibling && tr.nextSibling.dataset && tr.nextSibling.dataset.det === clave) tr.nextSibling.remove(); };
        var renglon = function (cls, hijos, val) {
            var caja = el("div", { class: "pe-det-t" }, hijos); caja.style.maxWidth = ctx.ancho() + "px";
            var tds = [el("td", { class: "is-fija is-fija0 pe-det-n", colspan: String(val ? ctx.nFijas : ctx.orden.length) }, [caja])];
            if (val) ctx.orden.slice(ctx.nFijas).forEach(function (j) { var x = val[j]; tds.push(el("td", { class: ctx.clase(j) + (x < 0 ? " is-neg" : ""), text: x ? ctx.num(x) : "" })); });
            return el("tr", { class: "pe-det " + cls, "data-det": clave }, tds);
        };
        var llenar = function () {
            limpiar();
            var d = S.det[k], l = [];
            if (!d || (!d.hoja && !d.error)) l.push(renglon("", [el("span", { class: "op-muted", text: "Leyendo el detalle…" })]));
            else if (d.error) l.push(renglon("", [el("span", { class: "op-msg is-bad", text: d.error })]));
            else {
                var a = P.alinearDetalle(ctx.h, d.hoja, new Date());
                a.filas.forEach(function (f) {
                    /* el total del detalle no se repite si es el mismo que ya muestra el renglón de arriba */
                    if (f.tipo === "total" && Object.keys(f.val).every(function (j) { var x = P.numero(ctx.fila[j]); return Math.abs((x ? x.n : 0) - f.val[j]) < 1; })) return;
                    l.push(renglon("is-" + f.tipo, [el("span", { text: f.tipo === "total" ? "Total del detalle" : f.titulo }), f.sub.length ? el("small", { text: f.sub.join(" · ") }) : null], f.val));
                });
                if (!a.filas.length) l.push(renglon("", [el("span", { class: "op-muted", text: "La pestaña está vacía." })]));
                l.push(renglon("is-pie", [el("a", { href: url, target: "_blank", rel: "noopener", text: "Abrir en Google Sheets ↗" }), a.fuera.length ? el("small", { text: "En la planilla hay además: " + a.fuera.join(", ") }) : null]));
            }
            var sig = tr.nextSibling; l.forEach(function (x) { tr.parentNode.insertBefore(x, sig); });
        };
        if (!S.abre[k]) { limpiar(); return; }
        llenar();
        var d0 = S.det[k];
        if (!d0 || (!d0.hoja && !d0.error)) leerDet(url, tab).then(function () { if (tr.parentNode && S.abre[k]) llenar(); });
    }
    /* La tabla con renglones que se abren crece con la página: al bajar, el encabezado de los meses baja con uno para
       que siempre se vea de qué mes es cada monto. Adentro del Pulso ejecutivo la que se mueve es la página de afuera. */
    var seguidas = [], siguiendo = false;
    function seguirEncabezado(t) {
        seguidas.push(t);
        if (siguiendo) return; siguiendo = true;
        var fuera = null; try { if (window.parent !== window && window.parent.document) fuera = window.parent; } catch (e) {}
        var mover = function () {
            seguidas = seguidas.filter(function (x) { return x.isConnected; });
            var tope = 0;
            if (fuera && window.frameElement) { var b = fuera.document.querySelector(".ej-pestanas"); tope = (b ? b.getBoundingClientRect().bottom : 0) - window.frameElement.getBoundingClientRect().top; }
            seguidas.forEach(function (x) {
                var r = x.getBoundingClientRect(), th = x.tHead.getBoundingClientRect().height;
                x.style.setProperty("--pe-baja", Math.round(Math.max(0, Math.min(tope - r.top, r.height - th * 2))) + "px");
            });
        };
        window.addEventListener("scroll", mover, { passive: true }); window.addEventListener("resize", mover);
        if (fuera) { fuera.addEventListener("scroll", mover, { passive: true }); window.addEventListener("pagehide", function () { fuera.removeEventListener("scroll", mover); }); }
    }
    function tabla(h, url) {
        var CLAVE = /punto de equilibrio|equilibrio|costos? fijos?|margen|utilidad|resultado/i;
        var d = P.fijaTabla(h.cab), orden = h.cab.map(function (_, j) { return j; });
        if (d > 1) { orden.splice(d, 1); orden.splice(1, 0, d); }
        var nFijas = d > 0 ? 2 : 1;
        /* columnas sin ningún dato en las filas (ej. «Fecha de inicio» vacía) fuera, salvo los meses y el total */
        var esMesTot = /enero|febrero|marzo|abril|mayo|junio|julio|agosto|sept?iembre|octubre|noviembre|diciembre|^\s*total/i;
        orden = orden.filter(function (j) { return j === 0 || j === d || esMesTot.test(h.cab[j]) || h.filas.some(function (f) { var v = String(f[j] == null ? "" : f[j]).trim(); return v && v !== "-"; }); });
        /* La tasa queda fija al lado del nombre (al correr la tabla a la derecha se sigue viendo). Si la planilla trae
           anual, trimestral y mensual, se ve una sola y se elige arriba, en su encabezado; se recuerda en este navegador. */
        var tasas = {}; h.cab.forEach(function (c, j) {
            if (!j || !h.num[j]) return;
            var k = /anual/i.test(c) ? "anual" : /trimestral/i.test(c) ? "trimestral" : /mensual/i.test(c) ? "mensual" : null;
            if (k && /inter[eé]s|tasa/i.test(c) && !(k in tasas)) tasas[k] = j;
        });
        var tks = ["anual", "trimestral", "mensual"].filter(function (k) { return k in tasas; });
        var tSel = null, jTasa = -1;
        if (tks.length) {
            try { tSel = localStorage.getItem("pe_tasa_vista"); } catch (e) {}
            if (tks.indexOf(tSel) < 0) tSel = tks[0];
            jTasa = tasas[tSel];
            tks.forEach(function (k) { var i = orden.indexOf(tasas[k]); if (i >= 0) orden.splice(i, 1); });
            orden.splice(nFijas, 0, jTasa); nFijas++;
        }
        /* Pestaña de detalle que empieza con la fecha de pago: adelante la sucursal o el servicio y a quién se le paga
           (en el orden de la planilla), después la fecha y los meses. */
        if (/fecha/i.test(h.cab[0] || "")) {
            var txt = h.cab.map(function (_, j) { return j; }).filter(function (j) { return j && !h.num[j]; });
            if (txt.length) { orden = txt.concat([0], h.cab.map(function (_, j) { return j; }).filter(function (j) { return j && h.num[j]; })); d = txt.length > 1 ? txt[1] : -1; nFijas = Math.min(2, txt.length); }
        }
        var cls = function (j, pos) { return (h.num[j] && j ? "is-num" : "") + (pos < nFijas ? " is-fija is-fija" + pos : "") + (j === d ? " is-det" : ""); };
        /* Meses: encabezado corto (mes arriba, año abajo); el mes en curso resaltado y los que faltan, más suaves. */
        var hoy = new Date(), mesHoy = hoy.getFullYear() * 100 + hoy.getMonth() + 1, fmes = {};
        try { P.columnasFecha(h.cab, hoy, d > 0 ? d : undefined, h.titulo).forEach(function (c) { fmes[c.j] = c.f; }); } catch (e) {}
        var MES3 = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
        var cuando = function (j) { var x = fmes[j]; if (!x || x.d) return ""; var v = x.y * 100 + x.m; return v === mesHoy ? " is-hoy" : v > mesHoy ? " is-futuro" : ""; };
        var cabeza = function (j) {
            if (j === jTasa && tks.length > 1) {
                var sel = el("select", { class: "pe-tasa-sel", "aria-label": "Tasa a mostrar", title: "Tasa de interés: elegí anual, trimestral o mensual" }, tks.map(function (k) { var o = el("option", { value: k, text: k.charAt(0).toUpperCase() + k.slice(1) }); if (k === tSel) o.selected = true; return o; }));
                sel.addEventListener("click", function (ev) { ev.stopPropagation(); });
                sel.addEventListener("change", function () { try { localStorage.setItem("pe_tasa_vista", sel.value); } catch (e) {} pintar(); });
                return [sel];
            }
            var x = fmes[j]; if (!x || x.d) return [h.cab[j]]; return [el("span", { class: "pe-mes", text: MES3[x.m - 1] }), el("small", { class: "pe-anio", text: String(x.y) })]; };
        var thead = el("thead", {}, [el("tr", {}, orden.map(function (j, pos) { return el("th", { class: cls(j, pos) + cuando(j), title: h.cab[j] }, cabeza(j)); }))]);
        /* Renglón de sección (ej. «Costos fijos»): un solo texto y nada más → ocupa todo el ancho, en una línea. */
        var esSeccion = function (f) { var llenas = f.filter(function (v) { return String(v == null ? "" : v).trim(); }); return llenas.length === 1 && !P.numero(llenas[0]); };
        var hayDesp = false;
        /* cuántas columnas de texto tiene cada fila (para reconocer los subtotales de grupo) */
        var textos = function (f) { return f.filter(function (v, j) { return v !== "" && !(j && h.num[j]); }).length; };
        var cuentas = h.filas.map(textos).filter(function (n) { return n > 0; }).sort(function (a, b) { return a - b; }), txTipico = cuentas.length ? cuentas[Math.floor(cuentas.length / 2)] : 1;
        /* montos con centavos como en la planilla (8.352,00), todos iguales para que queden alineados */
        var conDec = h.filas.some(function (f) { return f.some(function (v, j) { var x = j && h.num[j] ? P.numero(v) : null; return x && !x.pct && x.n % 1; }); });
        var num2 = function (x) { if (x.pct || !conDec) return P.fmt(x.n, x.pct); var s = Math.abs(x.n).toFixed(2).split("."); return (x.n < 0 ? "−" : "") + s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + s[1]; };
        var tb = el("tbody", {}, [].concat.apply([], h.filas.map(function (f) {
            if (esSeccion(f)) {
                var txt = f.filter(function (v) { return String(v == null ? "" : v).trim(); })[0];
                return el("tr", { class: "is-seccion" + (CLAVE.test(txt) ? " is-clave" : "") }, [el("td", { colspan: String(orden.length) }, [el("span", { text: txt })])]);
            }
            var tot = P.esFilaTotal(f, h.num), nTx = textos(f);
            /* subtotal de un grupo (Agua, Luz, Internet): un solo texto donde las demás filas tienen dos o más */
            var grupo = !tot && nTx === 1 && txTipico > 1;
            /* Punto de equilibrio: el renglón que tiene su pestaña (Alquileres, Servicios básicos…) se toca y se despliega. */
            var tab = url && !tot ? P.tabDeFila(orden.slice(0, nFijas).map(function (j) { return f[j]; }).join(" ")) : null, kd = tab ? url + "|" + tab : null, abierta = kd && S.abre[kd];
            var tr = el("tr", { class: (tot ? "is-total" : grupo ? "is-grupo" : CLAVE.test(f[0] || "") ? "is-clave" : "") + (tab ? " is-desp" : "") + (abierta ? " is-abierta" : "") }, orden.map(function (j, pos) {
                var v = f[j], x = j && h.num[j] ? P.numero(v) : null;
                var td = el("td", { class: cls(j, pos) + cuando(j) + (x && x.n < 0 ? " is-neg" : ""), text: x ? num2(x) : v, title: j === d && v ? String(v) : null });
                if (tab && pos === 0) { td.textContent = ""; td.appendChild(el("button", { type: "button", class: "pe-abrir", "aria-expanded": abierta ? "true" : "false", title: "Ver el detalle de " + tab.replace(/^\d+\.\s*/, "") + ", uno por uno", text: (abierta ? "▾ " : "▸ ") + (v || tab.replace(/^\d+\.\s*/, "")) })); }
                return td;
            }));
            if (!tab) return [tr];
            hayDesp = true;
            var ctx = { h: h, fila: f, orden: orden, nFijas: nFijas, clase: function (j) { return cls(j, orden.indexOf(j)) + cuando(j); }, num: function (n) { return num2({ n: n }); },
                ancho: function () { var w = 0; t.querySelectorAll("thead th.is-fija").forEach(function (x) { w += x.getBoundingClientRect().width; }); return Math.max(170, Math.round(w) - 26); } };
            if (abierta) requestAnimationFrame(function () { if (S.abre[kd]) detalleFila(url, tab, tr, ctx); });
            tr.addEventListener("click", function (ev) {
                if (ev.target.closest("a")) return;
                var ab = !S.abre[kd]; if (ab) S.abre[kd] = true; else delete S.abre[kd];
                tr.classList.toggle("is-abierta", ab);
                var b = tr.querySelector(".pe-abrir"); if (b) { b.setAttribute("aria-expanded", ab ? "true" : "false"); b.textContent = (ab ? "▾ " : "▸ ") + b.textContent.slice(2); }
                detalleFila(url, tab, tr, ctx);
            });
            return [tr];
        })));
        var hayTot = h.totales.some(function (x) { return x != null; }) && !h.filas.some(function (f) { return P.esFilaTotal(f, h.num); });
        if (hayTot) tb.appendChild(el("tr", { class: "is-total" }, orden.map(function (j, pos) { return el("td", { class: cls(j, pos), text: pos === 0 ? "Total" : h.totales[j] != null ? (h.prom && h.prom[j] ? "≈ " + P.fmt(h.totales[j], true) : num2({ n: h.totales[j] })) : "", title: h.prom && h.prom[j] && h.totales[j] != null ? "Promedio" : null }); })));
        var t = el("table", { class: "pe-tabla" }, [thead, tb]);
        if (hayDesp) { t.dataset.desp = "1"; seguirEncabezado(t); }
        if (nFijas > 1) requestAnimationFrame(function () {   // cada columna fija empieza donde termina la anterior
            var izq = 0;
            for (var k = 0; k < nFijas; k++) {
                var c = t.querySelector("th.is-fija" + k); if (!c) break;
                if (k) t.querySelectorAll(".is-fija" + k).forEach(function (x) { x.style.left = izq + "px"; });
                izq += c.getBoundingClientRect().width;
            }
        });
        var sc = el("div", { class: "pe-scroll" }, [t]);
        /* La tabla arranca en el mes en curso: las columnas de meses empiezan donde termina lo fijo (nombre, tasa…) con el
           mes de hoy. Para ver los meses anteriores se corre la tabla hacia la izquierda. */
        var alMes = function (n) {
            var c = t.querySelector("thead th.is-hoy");
            if (!c) return;
            if (!sc.isConnected || !sc.clientWidth) { if (n < 40) requestAnimationFrame(function () { alMes(n + 1); }); return; }
            var fijo = 0; t.querySelectorAll("thead th.is-fija").forEach(function (x) { fijo += x.getBoundingClientRect().width; });
            sc.scrollLeft = Math.max(0, c.offsetLeft - fijo);
        };
        requestAnimationFrame(function () { requestAnimationFrame(function () { alMes(0); }); });
        return sc;
    }
    /* ---------- filtros del crowdfunding: buscar por nombre, ordenar (tasa, monto, nombre, fecha), tipo de pago y moneda ----------
       Se aplican sobre las filas de cada inversionista (las de subtotales y el TOTAL de la planilla salen mientras se
       filtra) y las cifras de arriba se recalculan con lo que queda. Se recuerdan por pestaña en este navegador. */
    var FIL_KEY = "pe_filtros_v1";
    function filGuardado(url) { try { return (JSON.parse(localStorage.getItem(FIL_KEY) || "{}"))[url] || {}; } catch (e) { return {}; } }
    function filGuardar(url, f) { try { var t = JSON.parse(localStorage.getItem(FIL_KEY) || "{}"); t[url] = f; localStorage.setItem(FIL_KEY, JSON.stringify(t)); } catch (e) {} }
    function fechaN(v) { var m = String(v || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (!m) return null; var y = +m[3]; if (y < 100) y += 2000; return y * 10000 + (+m[2]) * 100 + (+m[1]); }
    function filtros(h, url, dibujar) {
        var cab = h.cab, jNom = P.fijaTabla(cab);
        if (jNom < 0) return null;
        var col = function (re, num) { for (var j = 1; j < cab.length; j++) if (re.test(cab[j]) && (num == null || !!h.num[j] === num)) return j; return -1; };
        var jTasa = col(/inter[eé]s anual|tasa anual/i, true); if (jTasa < 0) jTasa = col(/^\s*tasa\b|inter[eé]s/i, true);
        var jTipo = col(/detalle\s+(de\s+)?inter|forma de pago|frecuencia|modalidad/i, false);
        var jIni = col(/fecha de inicio|inicio/i);
        var capCols = []; cab.forEach(function (c, j) { if (j && h.num[j] && /capital|monto|pr[eé]stamo|aporte|invers/i.test(c) && !/tasa|%|inter/i.test(c)) capCols.push(j); });
        var esUsd = function (j) { return P.monedaDe(cab[j], "", "Bs") === "USD"; };
        var tc = function () { return P.TC.v > 0 ? P.TC.v : (PY ? 7300 : 6.96); };
        var monto = function (f) { return capCols.reduce(function (s, j) { var x = P.numero(f[j]); return x && !x.pct ? s + (esUsd(j) ? x.n * tc() : x.n) : s; }, 0); };
        var moneda = function (f) { var u = 0, l = 0; capCols.forEach(function (j) { var x = P.numero(f[j]); if (x && x.n) { if (esUsd(j)) u++; else l++; } }); return u && !l ? "usd" : l && !u ? "loc" : u ? "mix" : ""; };
        var tasa = function (f) { var x = jTasa >= 0 ? P.numero(f[jTasa]) : null; return x ? x.n : null; };
        var esPersona = function (f) { return !P.esFilaTotal(f, h.num) && String(f[jNom] || "").trim() && (/^\s*\d+\s*$/.test(String(f[0])) || !/^\s*n/i.test(cab[0] || "")); };
        var personas = h.filas.filter(esPersona);
        var tipos = []; if (jTipo >= 0) personas.forEach(function (f) { var t = String(f[jTipo] || "").trim(); if (t && tipos.indexOf(t) < 0) tipos.push(t); });
        var f0 = filGuardado(url), st = { q: "", orden: f0.orden || "planilla", tipo: f0.tipo || "", mon: f0.mon || "" };
        var ORD = [["planilla", "Orden de la planilla"]].concat(jTasa >= 0 ? [["tasa_d", "Tasa: mayor a menor"], ["tasa_a", "Tasa: menor a mayor"]] : [],
            capCols.length ? [["monto_d", "Monto: mayor a menor"], ["monto_a", "Monto: menor a mayor"]] : [], [["nombre", "Nombre: A → Z"]],
            jIni >= 0 ? [["ini_d", "Inicio: más reciente"], ["ini_a", "Inicio: más antiguo"]] : []);
        if (!ORD.some(function (o) { return o[0] === st.orden; })) st.orden = "planilla";
        var sel = function (opts, v, lab) { var s = el("select", { "aria-label": lab }, opts.map(function (o) { var x = el("option", { value: o[0], text: o[1] }); if (o[0] === v) x.selected = true; return x; })); return s; };
        var q = el("input", { type: "search", placeholder: "Buscar por nombre…", "aria-label": "Buscar inversionista por nombre" });
        var sOrd = sel(ORD, st.orden, "Ordenar");
        /* un filtro guardado solo vale si en esta pestaña existe y tiene ese valor (si no, quedaría escondido y sin resultados) */
        if (!(tipos.length > 1 && tipos.indexOf(st.tipo) >= 0)) st.tipo = "";
        var hayMon = capCols.some(esUsd) && capCols.some(function (j) { return !esUsd(j); });
        if (!hayMon || ["usd", "loc"].indexOf(st.mon) < 0) st.mon = "";
        var sTipo = tipos.length > 1 ? sel([["", "Todos los pagos"]].concat(tipos.map(function (t) { return [t, t]; })), st.tipo, "Tipo de pago") : null;
        var sMon = hayMon ? sel([["", "Todas las monedas"], ["usd", "Solo en dólares"], ["loc", "Solo en " + (PY ? "guaraníes" : "bolivianos")]], st.mon, "Moneda") : null;
        var limpiar = el("button", { type: "button", class: "op-link", text: "Limpiar filtros" });
        var cuenta = el("span", { class: "pe-fil-n" });
        var norm = function (t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); };
        var aplicar = function () {
            var activo = st.q || st.tipo || st.mon || st.orden !== "planilla";
            limpiar.hidden = !activo;
            if (!activo) { cuenta.textContent = personas.length + " inversionistas"; dibujar(h); return; }
            var palabras = norm(st.q).split(/\s+/).filter(Boolean);
            var l = personas.filter(function (f) {
                var n = norm(f[jNom]);
                if (palabras.some(function (p) { return n.indexOf(p) < 0; })) return false;
                if (st.tipo && String(f[jTipo] || "").trim() !== st.tipo) return false;
                if (st.mon && moneda(f) !== st.mon) return false;
                return true;
            });
            var cmp = function (va, vb, desc) { if (va == null && vb == null) return 0; if (va == null) return 1; if (vb == null) return -1; return desc ? vb - va : va - vb; };
            var o = st.orden;
            if (o !== "planilla") l = l.map(function (f, i) { return { f: f, i: i }; }).sort(function (x, y) {
                var r = o === "tasa_d" ? cmp(tasa(x.f), tasa(y.f), true) : o === "tasa_a" ? cmp(tasa(x.f), tasa(y.f), false)
                    : o === "monto_d" ? cmp(monto(x.f), monto(y.f), true) : o === "monto_a" ? cmp(monto(x.f), monto(y.f), false)
                    : o === "ini_d" ? cmp(fechaN(x.f[jIni]), fechaN(y.f[jIni]), true) : o === "ini_a" ? cmp(fechaN(x.f[jIni]), fechaN(y.f[jIni]), false)
                    : norm(x.f[jNom]).localeCompare(norm(y.f[jNom]));
                return r || x.i - y.i;
            }).map(function (x) { return x.f; });
            cuenta.textContent = l.length + " de " + personas.length + " inversionistas";
            if (!l.length) {
                var vac = el("p", { class: "pe-vacio" }, ["Ningún inversionista coincide con el filtro. ", el("button", { type: "button", class: "op-link", text: "Ver todos", onclick: function () { limpiar.click(); } })]);
                dibujar({ cab: cab, filas: [], num: h.num, totales: [], claves: [] }, vac); return;
            }
            var hf = P.ordenar([cab].concat(l));
            dibujar(hf, (st.q || st.tipo || st.mon) ? el("p", { class: "op-muted", style: "margin:0", text: "Las cifras de arriba y el total de abajo son solo de los " + l.length + " que se ven." }) : null);
        };
        var cambio = function () { st.q = q.value.trim(); st.orden = sOrd.value; st.tipo = sTipo ? sTipo.value : ""; st.mon = sMon ? sMon.value : ""; filGuardar(url, { orden: st.orden, tipo: st.tipo, mon: st.mon }); aplicar(); };
        q.addEventListener("input", cambio); sOrd.addEventListener("change", cambio); if (sTipo) sTipo.addEventListener("change", cambio); if (sMon) sMon.addEventListener("change", cambio);
        limpiar.addEventListener("click", function () { q.value = ""; sOrd.value = "planilla"; if (sTipo) sTipo.value = ""; if (sMon) sMon.value = ""; cambio(); });
        var barra = el("div", { class: "pe-fil" }, [q, sOrd, sTipo, sMon, cuenta, limpiar]);
        setTimeout(aplicar, 0);
        return barra;
    }
    function vistaArchivo(a) {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" }), hs = S.hojas[a.id];
        if (!enlacesDe(a).length) {
            w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: nombreDe(a) }), el("p", { class: "pe-vacio", text: "Todavía no está enlazada la planilla. " + (S.admin ? "Andá a «Enlazar planillas» y pegá el enlace de Google Sheets." : "") }), el("p", { class: "op-muted", text: a.ayuda })]));
            return w;
        }
        if (!hs) { w.appendChild(el("p", { class: "op-muted", text: "Leyendo la planilla…" })); return w; }
        hs.forEach(function (r, i) {
            var sec = el("section", { class: "op-card" });
            var tit = (r.hoja && r.hoja.titulo) || (nombreDe(a) + (hs.length > 1 ? " · pestaña " + (i + 1) : ""));
            sec.appendChild(el("div", { class: "pe-cab" }, [el("h2", { text: tit }), el("span", {}, [el("a", { href: r.url, target: "_blank", rel: "noopener", text: "Abrir en Google Sheets ↗" }), el("span", { class: "pe-hora", text: S.ultima ? " · leído " + hora(S.ultima) : "" })])]));
            if (r.error) { sec.appendChild(el("p", { class: "op-msg is-bad", text: r.error })); w.appendChild(sec); return; }
            if (!r.hoja.filas.length) { sec.appendChild(el("p", { class: "pe-vacio", text: "La pestaña está vacía." })); w.appendChild(sec); return; }
            var cuerpo = el("div", { style: "display:flex;flex-direction:column;gap:12px" });
            var dibujar = function (hoja, nota) {
                cuerpo.textContent = "";
                if (nota) cuerpo.appendChild(nota);
                var k = kpis(clavesDe(a, hoja, r.url), 10); if (k) cuerpo.appendChild(k);
                var tbl = tabla(hoja, a.id === "equilibrio" ? r.url : null);
                if (tbl.querySelector("table[data-desp]")) tbl.style.maxHeight = "none";   // con renglones que se abren, la tabla crece con la página (sin una segunda barra)
                if (tbl.querySelector("table[data-desp]")) cuerpo.appendChild(el("p", { class: "op-muted", style: "margin:0", text: "Tocá un renglón con ▸ (Alquileres, Servicios básicos, Sueldos…) para ver su detalle, uno por uno. Tocalo de nuevo para cerrarlo." }));
                cuerpo.appendChild(tbl);
            };
            var fl = a.id === "crowdfunding" ? filtros(r.hoja, r.url, dibujar) : null;
            if (fl) sec.appendChild(fl); else dibujar(r.hoja);
            sec.appendChild(cuerpo);
            w.appendChild(sec);
        });
        return w;
    }

    /* ---------- cuentas por pagar ---------- */
    var CAT = { alquiler: "Alquiler", servicios_basicos: "Servicios básicos", sueldos: "Sueldos", mercaderia: "Mercadería", impuestos: "Impuestos", mantenimiento: "Mantenimiento", marketing: "Marketing", otros: "Otros" };
    /* Cuentas por pagar: primero las de la planilla del punto de equilibrio, con las prioridades numeradas para el contador. */
    function vistaPagar() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" });
        /* arriba: los compromisos con su fecha (por día, semana y calendario) y el registro de pagos en la planilla */
        if (window.PAGOS) { var pg = el("section", { class: "op-card", id: "c-pagos" }); w.appendChild(pg); PAGOS.montar(pg, "h2"); }
        var c = el("section", { class: "op-card" }); w.appendChild(c);
        window.PE_PAGAR_LINK = false;
        PE_PAGAR.montar(c, { titulo: "h2", hojas: function () { return S.hojas.equilibrio || S.hojas.crowdfunding ? { equilibrio: S.hojas.equilibrio || [], crowdfunding: S.hojas.crowdfunding || [] } : null; }, sinEnlace: function () { return !enlacesDe(ARCH[0]).length && !enlacesDe(ARCH[1]).length; } });
        if (!PY && S.cxp && S.cxp.n) w.appendChild(vistaCxp(false));
        return w;
    }
    function vistaCxp(resumen) {
        var sec = el("section", { class: "op-card" }, [el("div", { class: "pe-cab" }, [el("h2", { text: resumen ? "Cuentas por pagar" : "Cargadas en el sistema (Administración)" })])]);
        if (PY) { sec.appendChild(el("p", { class: "op-muted", text: "Las cuentas por pagar salen de la planilla «Punto de equilibrio». Mirá el orden de pago en la pestaña «Cuentas por pagar»." })); return sec; }
        if (S.cxpErr) { sec.appendChild(el("p", { class: "op-msg is-bad", text: S.cxpErr })); return sec; }
        if (!S.cxp) { sec.appendChild(el("p", { class: "op-muted", text: "Leyendo…" })); return sec; }
        var t = S.cxp;
        sec.appendChild(el("div", { class: "pe-kpis" }, [
            el("div", { class: "pe-kpi is-fuerte" }, [el("span", { text: "Total por pagar" }), el("b", { text: plata(t.total) }), el("small", { text: t.n + " cuentas pendientes" })]),
            el("div", { class: "pe-kpi" + (t.vencido > 0 ? " is-bad" : "") }, [el("span", { text: "Vencido" }), el("b", { text: plata(t.vencido) }), el("small", { text: t.nVenc + " cuentas" })]),
            el("div", { class: "pe-kpi" }, [el("span", { text: "Vence en 30 días" }), el("b", { text: plata(t.prox30) })]),
            el("div", { class: "pe-kpi" }, [el("span", { text: "Costos fijos" }), el("b", { text: plata(t.fijo) }), el("small", { text: "suman al punto de equilibrio" })]),
            el("div", { class: "pe-kpi" }, [el("span", { text: "Costos variables" }), el("b", { text: plata(t.variable) })])
        ]));
        if (resumen) return sec;
        var cats = Object.keys(t.cat).sort(function (x, y) { return t.cat[y] - t.cat[x]; });
        if (cats.length) sec.appendChild(el("div", { class: "pe-scroll", style: "max-height:none;margin-top:12px" }, [el("table", { class: "pe-tabla" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Categoría" }), el("th", { class: "is-num", text: "Saldo" })])]),
            el("tbody", {}, cats.map(function (k) { return el("tr", {}, [el("td", { text: CAT[k] || k }), el("td", { class: "is-num", text: plata(t.cat[k]) })]); }))])]));
        if (t.lista.length) sec.appendChild(el("div", { class: "pe-scroll", style: "margin-top:12px" }, [el("table", { class: "pe-tabla" }, [el("thead", {}, [el("tr", {}, ["Proveedor", "Concepto", "Vence", "Tipo", "Saldo"].map(function (x, i) { return el("th", { class: i === 4 ? "is-num" : "", text: x }); }))]),
            el("tbody", {}, t.lista.map(function (c) { var venc = c.estado_pago === "vencida"; return el("tr", {}, [el("td", { text: c.proveedor || "" }), el("td", { text: c.concepto || c.descripcion || "" }), el("td", { class: venc ? "is-neg" : "", text: (c.fecha_vencimiento || "") + (venc ? " · vencida" : "") }), el("td", { text: c.tipo_costo === "fijo" ? "Fijo" : "Variable" }), el("td", { class: "is-num", text: plata(c.saldo) })]); }))])]));
        return sec;
    }

    /* ---------- resumen: lo clave de cada archivo + cuentas por pagar ---------- */
    function vistaResumen() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" });
        ARCH.forEach(function (a) {
            var hs = S.hojas[a.id] || [], cl = [];
            hs.forEach(function (r) { if (r.hoja) cl = cl.concat(clavesDe(a, r.hoja, r.url)); });
            var err = hs.filter(function (r) { return r.error; })[0];
            var sec = el("section", { class: "op-card" }, [el("div", { class: "pe-cab" }, [el("h2", { text: nombreDe(a) }), el("button", { type: "button", class: "op-link", text: "Ver la planilla ordenada →", onclick: function () { S.vista = a.id; pintar(); } })])]);
            if (!enlacesDe(a).length) sec.appendChild(el("p", { class: "op-muted", text: "Sin planilla enlazada. " + a.ayuda }));
            else if (!S.hojas[a.id]) sec.appendChild(el("p", { class: "op-muted", text: "Leyendo…" }));
            else if (err && !cl.length) sec.appendChild(el("p", { class: "op-msg is-bad", text: err.error }));
            else if (!cl.length) sec.appendChild(el("p", { class: "op-muted", text: "La planilla se leyó, pero no tiene filas como «Punto de equilibrio», «Costos fijos» o columnas como «Capital», «Saldo», «Interés». Mirala completa en su pestaña." }));
            else sec.appendChild(kpis(cl, 6));
            w.appendChild(sec);
        });
        return w;
    }

    /* ---------- tesorería a 13 semanas ----------
       Entra: las ventas proyectadas con el histórico (P.proyectarIngresos). Sale: los compromisos con vencimiento que lee
       el servidor, lo que la planilla tiene de más, lo habitual de los meses que vienen y los intereses. La caja de hoy
       la carga una persona: queda en (py_)pe_config/tesoreria. */
    var T = window.TESORERIA, MESN = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    var TES = { listo: false, leyendo: false, comp: null, compErr: null, base: null, saldo: null, ing: null, ingErr: null, factor: 1, abre: {} };
    function hoyISO() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
    function diaMes(iso) { return +iso.slice(8) + " " + MESN[+iso.slice(5, 7) - 1]; }
    function peCfg(id) { return db().collection((PY ? "py_" : "") + "pe_config").doc(id); }
    function leerVentasMes() {
        if (!window.CM || !CM.llamar) { TES.ingErr = "No hay conexión con el sistema."; return Promise.resolve(); }
        if (!PY && CM.conSesion && !CM.conSesion()) { TES.ingErr = "Falta conectar Calistenia en este navegador: entrá una vez a Calistenia Company › Bolivia desde el portal."; return Promise.resolve(); }
        var hoy = hoyISO(), y = +hoy.slice(0, 4), ini = PY ? ((window.PY_VENTAS && PY_VENTAS.INICIO) || "2026-04-01") : "2021-08-01", pedidos = [];
        /* tres años: hacen falta los 24 meses cerrados para medir la tendencia (el sistema no da más de 366 días por pedido) */
        for (var a = y - 2; a <= y; a++) { var d = a + "-01-01", h = a === y ? hoy : a + "-12-31"; if (h < ini) continue; pedidos.push(CM.llamar("reporte_ventas", { desde: d < ini ? ini : d, hasta: h, agrupar_por: "mes" }).then(P.ingresosDe)); }
        var snk = PY ? Promise.resolve({}) : db().collection("bo_snack_mes").get().then(function (q) { var o = {}; q.forEach(function (d) { var x = d.data() || {}; o[d.id] = (Number(x.snacks) || 0) + (Number(x.alquileres) || 0); }); return o; }, function () { return {}; });
        return Promise.all([Promise.all(pedidos), snk]).then(function (r) {
            var m = {}; r[0].forEach(function (o) { Object.keys(o).forEach(function (k) { m[k] = (m[k] || 0) + o[k]; }); });
            Object.keys(r[1]).forEach(function (k) { if (m[k]) m[k] += r[1][k]; });
            TES.ing = Object.keys(m).length ? m : null; TES.ingErr = TES.ing ? null : "El sistema no devolvió ventas.";
        }, function (e) { TES.ing = null; TES.ingErr = errTxt(e); });
    }
    function leerTes() {
        TES.leyendo = true;
        return Promise.all([
            db().collection((PY ? "py_" : "") + "pago_compromiso").doc("actual").get().then(function (d) { TES.comp = d.exists ? d.data() : null; TES.compErr = null; }, function (e) { TES.comp = null; TES.compErr = errTxt(e); }),
            peCfg("meses").get().then(function (d) { TES.base = P.baseCostos(d.exists ? d.data().meses : null, hoyISO().slice(0, 7)); }, function () { TES.base = null; }),
            peCfg("tesoreria").get().then(function (d) { TES.saldo = d.exists ? d.data() : null; }, function () {}),
            leerVentasMes()
        ]).then(function () { TES.listo = true; TES.leyendo = false; });
    }
    function interesCf() {
        var l = P.unirInversionistas((S.hojas.crowdfunding || []).map(function (r) { return r.filas ? P.inversionistas(r.filas) : []; }));
        return T.interesMensual(l, P.TC.v);
    }
    function kpi(t, v, nota, cls) { return el("div", { class: "pe-kpi" + (cls ? " " + cls : "") }, [el("span", { text: t }), el("b", { text: v }), nota ? el("small", { text: nota }) : null]); }
    function vistaTesoreria() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" });
        if (!TES.listo) {
            if (!TES.leyendo) leerTes().then(function () { if (S.vista === "tesoreria") pintar(); });
            w.appendChild(el("p", { class: "op-muted", text: "Leyendo ventas, compromisos y caja…" })); return w;
        }
        var hoy = hoyISO(), pry = P.proyectarIngresos(TES.ing || {}, hoy, 4), intr = interesCf(), hs = S.hojas.equilibrio || [];
        var caja = TES.saldo && TES.saldo.monto != null ? Number(TES.saldo.monto) : null;
        var r = T.calcular({ hoy: hoy, ingresos: pry.filas, lista: (TES.comp && TES.comp.lista) || [], portada: T.unirPortadas(hs.map(function (h) { return h.hoja ? P.costosPorMes(h.hoja) : null; })), base: TES.base, interes: intr.mensual, tc: P.TC.v, saldo: caja, factor: TES.factor });
        var hayEgr = r.egresos > 0 || r.atrasado > 0;

        /* caja de hoy y escenario */
        var ent = el("input", { type: "text", inputmode: "decimal", id: "tes-caja", placeholder: "Ej.: " + (PY ? "25.000.000" : "80.000"), value: caja == null ? "" : P.fmt(caja) });
        var guardar = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar", onclick: function () {
            var x = P.numero(ent.value); if (!x || x.pct) { msg("Escribí cuánto hay hoy, solo el número.", "warn"); return; }
            var d = { monto: x.n, fecha: hoy, por: S.nombre }; guardar.disabled = true;
            peCfg("tesoreria").set(d).then(function () { TES.saldo = d; msg("Caja guardada.", "ok"); pintar(); }, function (e) { guardar.disabled = false; msg(errTxt(e), "bad"); });
        } });
        var esc = el("select", { id: "tes-esc" }, [[1, "Lo proyectado"], [0.9, "10 % menos"], [0.8, "20 % menos"], [0.7, "30 % menos"]].map(function (o) { return el("option", { value: o[0], text: o[1], selected: TES.factor === o[0] }); }));
        esc.addEventListener("change", function () { TES.factor = Number(esc.value); pintar(); });
        var vieja = caja != null && TES.saldo.fecha < T.mas(hoy, -6);
        var sec = el("section", { class: "op-card", style: "display:flex;flex-direction:column;gap:12px" }, [el("h2", { text: "Tesorería: las próximas 13 semanas" }),
            el("p", { class: "op-muted", style: "margin:0", text: "Cuánto entra, cuánto sale y si la caja alcanza, del " + diaMes(r.desde) + " al " + diaMes(r.hasta) + "." }),
            el("div", { class: "pe-fil" }, [el("label", { for: "tes-caja", text: "Caja y bancos hoy (" + MON + ")" }), ent, guardar, el("label", { for: "tes-esc", text: "Si se vende" }), esc]),
            caja == null ? el("p", { class: "op-msg is-warn", text: "Falta cargar cuánto hay hoy en caja y bancos. Mientras tanto la cuenta arranca en cero." })
                : el("p", { class: vieja ? "op-msg is-warn" : "op-muted", style: vieja ? null : "margin:0", text: "Cargado el " + diaMes(TES.saldo.fecha) + (TES.saldo.por ? " por " + TES.saldo.por : "") + "." + (vieja ? " Ya pasó una semana: actualizalo para que la cuenta sirva." : "") })]);
        if (TES.ingErr) sec.appendChild(el("p", { class: "op-msg is-bad", text: "No pude leer las ventas: " + TES.ingErr + " Las semanas salen sin ingresos." }));
        if (TES.compErr) sec.appendChild(el("p", { class: "op-msg is-bad", text: "No pude leer los compromisos con fecha: " + TES.compErr }));
        if (!hayEgr) sec.appendChild(el("p", { class: "op-msg is-warn", text: "No hay ningún pago leído. Revisá que las planillas estén en «Enlazar planillas» y compartidas." }));
        /* sin ventas o sin pagos no se saca ninguna conclusión: sería falsa */
        var completo = !TES.ingErr && hayEgr, sem = function (i) { return i < 0 ? "Ninguna" : "Semana del " + diaMes(r.semanas[i].desde); };
        sec.appendChild(el("div", { class: "pe-kpis" }, [
            completo && r.conSaldo ? kpi("Primera semana en rojo", sem(r.roja), r.atrasado ? "Pagando también lo atrasado: " + sem(r.rojaAtr).toLowerCase() : null, "is-fuerte " + (r.roja < 0 ? "is-ok" : "is-bad")) : null,
            completo ? kpi("Caja que hace falta hoy", plata(r.necesita), "para no quedar en rojo · con lo atrasado, " + plata(r.necesitaAtr), "is-fuerte") : null,
            TES.ingErr ? null : kpi("Entra en 13 semanas", plata(r.ingresos)), kpi("Sale en 13 semanas", plata(r.egresos), r.sinFecha ? plata(r.sinFecha) + " sin fecha exacta o estimado" : null),
            kpi("Atrasado", plata(r.atrasado), r.atrasados.length + (r.atrasados.length === 1 ? " cuenta ya vencida" : " cuentas ya vencidas"), r.atrasado ? "is-bad" : "")
        ]));
        w.appendChild(sec);

        /* semana a semana */
        var TIPO = { fecha: "", planilla: "sin fecha", estimado: "estimado", interes: "estimado" };
        var detalle = function (its) { return el("table", { class: "pe-tabla" }, [el("tbody", {}, its.map(function (x) { return el("tr", {}, [el("td", { text: diaMes(x.vence) + " " + x.vence.slice(0, 4) }), el("td", { style: "max-width:none", text: x.concepto + (x.rubro && x.tipo === "fecha" && x.rubro !== x.concepto ? " · " + x.rubro : "") }), el("td", { text: TIPO[x.tipo] }), el("td", { class: "is-num", text: plata(x.monto) })]); }))]); };
        var fila = function (id, celdas, its, cls) {
            var ab = !!TES.abre[id], b = el("button", { type: "button", class: "pe-abrir", "aria-expanded": ab ? "true" : "false", text: (ab ? "▾ " : "▸ ") + celdas[0], onclick: function () { TES.abre[id] = !ab; pintar(); } });
            var tr = el("tr", { class: cls || "" }, celdas.map(function (c, i) { return el("td", { class: i ? "is-num" + (c < 0 ? " is-neg" : "") : "" }, [i ? (c == null ? "" : plata(c)) : its.length ? b : celdas[0]]); }));
            return ab && its.length ? [tr, el("tr", { class: "pe-desp" }, [el("td", { colspan: "6" }, [detalle(its)])])] : [tr];
        };
        var cab = ["Semana", "Entra", "Sale", "Diferencia", r.conSaldo ? "Caja al cierre" : "Acumulado", "Pagando lo atrasado"];
        w.appendChild(el("section", { class: "op-card", style: "display:flex;flex-direction:column;gap:10px" }, [el("h2", { text: "Semana a semana" }), el("p", { class: "op-muted", style: "margin:0", text: "Tocá una semana para ver qué se paga." }),
            el("div", { class: "pe-scroll", style: "max-height:none" }, [el("table", { class: "pe-tabla" }, [el("thead", {}, [el("tr", {}, cab.map(function (c, i) { return el("th", { class: i ? "is-num" : "", style: "max-width:none", text: c }); }))]),
                el("tbody", {}, [].concat.apply(r.atrasados.length ? fila("atr", ["Ya vencido", null, r.atrasado, null, null, null], r.atrasados, "is-grupo") : [], r.semanas.map(function (s) { return fila(s.desde, [diaMes(s.desde) + " al " + diaMes(s.hasta), s.ing, s.eg, s.neto, s.saldo, s.saldoAtr], s.items); })))])])]));

        /* de dónde sale y qué falta */
        var li = [];
        if (!TES.ingErr) li.push("Entra: ventas de paquetes" + (PY ? "" : ", snacks y alquileres del sistema") + ", " + (pry.metodo === "anual" ? "el mismo mes del año pasado con la tendencia de los últimos 12 meses (" + P.fmt(Math.round((pry.tendencia - 1) * 100)) + " %)" : "con el promedio de los últimos 3 meses") + ", repartidas parejas por día. Este mes sigue el ritmo que lleva.");
        li.push("Sale: pagos con su vencimiento, leídos de las planillas" + (TES.comp && TES.comp.fecha ? " el " + diaMes(String(TES.comp.fecha).slice(0, 10)) : "") + ". Lo que la planilla no fecha va a fin de mes.");
        li.push(TES.base ? "Los meses que vienen se completan con lo habitual de cada rubro (lo más alto de los últimos 3 meses), porque la planilla todavía no los trae enteros. Temporales, finiquitos y préstamos no se estiman." : "Falta el costo habitual de cada rubro: abrí una vez «Proyectado» y queda guardado. Hasta entonces, los meses que vienen pueden mostrar menos gasto del real.");
        if (r.interesAparte) li.push("Intereses de inversionistas: " + plata(intr.mensual) + " por mes según sus tasas, a fin de mes. No incluye devolución de capital.");
        if (intr.aparte) li.push("Aparte, no sumado: " + plata(intr.aparte) + " por mes de intereses de préstamos sin ningún pago anotado en la planilla. Se acumulan.");
        if (r.sinTc || intr.sinTc) li.push("Falta el tipo de cambio: hay pagos en dólares que no están sumados.");
        ((TES.comp && TES.comp.errores) || []).forEach(function (e) { li.push("Sin leer · " + e); });
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "De dónde sale cada número" }), el("ul", { class: "pe-pasos" }, li.map(function (t) { return el("li", { text: t }); })),
            el("p", { class: "op-muted", text: "«Atrasado» es lo que la planilla muestra sin pagar. Si algo ya se pagó y no se anotó, sigue figurando: Administración tiene que confirmarlo." })]));
        return w;
    }

    /* ---------- enlazar planillas ---------- */
    function vistaConfig() {
        var w = el("div", { style: "display:flex;flex-direction:column;gap:14px" }), ent = {};
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Cómo enlazar una planilla de Google Sheets" }), el("ol", { class: "pe-pasos" }, [
            el("li", { text: "Abrí la planilla en Google Sheets → botón «Compartir» → en «Acceso general» elegí «Cualquier persona con el enlace» → «Lector»." }),
            el("li", { text: "Abrí la pestaña que querés ver y copiá el enlace de la barra del navegador (termina en #gid=…)." }),
            el("li", { text: "Pegalo abajo. Si el archivo tiene varias pestañas, pegá un enlace por línea." }),
            el("li", { text: "Listo: cada vez que alguien cambia la planilla, acá se ve (se vuelve a leer al abrir y cada 5 minutos)." })
        ]), el("p", { class: "op-muted", text: "Ojo: con «Cualquier persona con el enlace», quien tenga el enlace puede verla. El enlace solo queda guardado acá, para Dirección y Administración." })]));
        var form = el("div", { class: "pe-form" });
        ARCH.forEach(function (a) {
            var ta = el("textarea", { placeholder: "https://docs.google.com/spreadsheets/d/…/edit#gid=0", "aria-label": "Enlaces de " + a.nombre }); ta.value = S.cfg[a.id] || ""; ent[a.id] = ta;
            var hijos = [el("b", { text: a.nombre }), el("small", { class: "op-muted", text: a.ayuda })];
            if (a.id === "tercero") { var n = el("input", { type: "text", maxlength: "40", placeholder: "Nombre (por ejemplo: Flujo de caja)", value: S.cfg.tercero_nombre || "" }); ent.tercero_nombre = n; hijos.push(el("label", { class: "op-campo" }, ["Nombre del archivo", n])); }
            hijos.push(el("label", { class: "op-campo" }, ["Enlace de Google Sheets (uno por pestaña)", ta]));
            form.appendChild(el("div", { class: "op-card", style: "display:flex;flex-direction:column;gap:6px" }, hijos));
        });
        var g = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar y leer las planillas", onclick: function () {
            var d = { fecha_mod: new Date().toISOString(), por: S.nombre }, malos = [];
            ARCH.forEach(function (a) { var t = ent[a.id].value.trim(); d[a.id] = P.enlaces(t).join("\n"); if (t && !d[a.id]) malos.push(a.nombre); });
            if (ent.tercero_nombre) d.tercero_nombre = ent.tercero_nombre.value.trim().slice(0, 40);
            if (malos.length) { msg("No reconozco el enlace de " + malos.join(" y ") + ": tiene que ser de docs.google.com/spreadsheets.", "warn"); return; }
            g.disabled = true; msg("Guardando…");
            cfgRef().set(d).then(function () { S.cfg = d; S.hojas = {}; msg("Guardado. Leyendo las planillas…", "ok"); S.vista = "resumen"; pintar(); return leerTodo(); })
                .then(function () { msg("Planillas leídas.", "ok"); pintar(); }, function (e) { msg(errTxt(e), "bad"); g.disabled = false; });
        } });
        form.appendChild(el("div", { class: "op-acc" }, [g]));
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Enlazar planillas" }), form]));
        return w;
    }

    function tabs() {
        var t = $("pe-tabs"); t.textContent = "";
        var l = [["resumen", "Resumen"]].concat(ARCH.map(function (a) { return [a.id, nombreDe(a)]; }), [["tesoreria", "Tesorería"]], S.admin ? [["config", "Enlazar planillas"]] : []);
        l.forEach(function (x) {
            var b = el("button", { type: "button", role: "tab", class: S.vista === x[0] ? "is-on" : "", "aria-selected": S.vista === x[0] ? "true" : "false", text: x[1] });
            b.onclick = function () { S.vista = x[0]; pintar(); if (x[0] !== "cxp" && x[0] !== "config") leerPagados().then(pintar); }; t.appendChild(b);
        });
        var r = el("button", { type: "button", class: "op-link", style: "margin-left:auto", text: "↻ Actualizar ahora", onclick: function () { msg("Leyendo las planillas…"); Promise.all([leerTodo(), TES.listo ? leerTes() : null]).then(function () { msg("Actualizado " + hora(S.ultima) + ".", "ok"); pintar(); }); } });
        t.appendChild(r);
    }
    function pintar() {
        tabs(); var v = $("pe-vista"); v.textContent = "";
        var a = ARCH.filter(function (x) { return x.id === S.vista; })[0];
        v.appendChild(S.vista === "config" ? vistaConfig() : S.vista === "tesoreria" ? vistaTesoreria() : a ? vistaArchivo(a) : vistaResumen());
    }

    if (PY) $("pe-eyebrow").textContent = "Calistenia Company · Paraguay · Dirección";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente() || !(CMFB.tieneRolPais("direccion") || CMFB.tieneRolPais("administracion"))) {
            msg("Este módulo es para Dirección y Administración. Entrá con tu usuario del ERP desde el centro de mando.", "warn"); return;
        }
        S.admin = true; S.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || "";
        msg("Cargando…");
        cfgRef().get().then(function (d) { S.cfg = d.exists ? d.data() : {}; }, function (e) { msg(errTxt(e), "bad"); })
            .then(function () { msg(""); if (!ARCH.some(function (a) { return enlacesDe(a).length; })) S.vista = "config"; pintar(); return leerTc().then(leerTodo); })
            .then(function () { pintar(); });
        /* Lo que se cambia en la planilla se ve acá: se vuelve a leer cada 5 minutos y al volver a esta pestaña. */
        /* mientras alguien escribe la caja no se vuelve a dibujar: se borraría lo escrito */
        var repintar = function () { if (!(document.activeElement && document.activeElement.id === "tes-caja")) pintar(); };
        setInterval(function () { if (!document.hidden && S.vista !== "config") leerTodo().then(repintar); }, CADA);
        document.addEventListener("visibilitychange", function () { if (!document.hidden && S.ultima && Date.now() - S.ultima > 60000 && S.vista !== "config") leerTodo().then(repintar); });
    });
})();
