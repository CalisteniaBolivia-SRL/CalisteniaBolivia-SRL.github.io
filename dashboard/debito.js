/* =====================================================================================================
   Débito automático · pantalla (Dirección, Administración y Contabilidad). Bolivia y Paraguay (?pais=paraguay).
   Lee en vivo, desde el navegador, la caja de la tienda web del ERP (como el ingreso del centro de mando, por la
   conexión segura del ERP y sin guardar nada): los movimientos de la caja, la venta de cada contrato y el precio
   mensual de cada plan (inventario/modelo). Desde el 19/12/2026 el ERP anota solo lo cobrado; el calendario de las
   12 cuotas lo arma debito-logica.js. El cálculo está en debito-logica.js (DEB_LOGICA.analizar). Solo lee el ERP; nunca escribe en él.
   Paraguay: todavía no vende planes con débito automático; cuando su tienda web abra una caja, se agrega acá abajo.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", L = window.DEB_LOGICA;
    var MON = PY ? "Gs" : "Bs", TZ = PY ? "America/Asuncion" : "America/La_Paz";
    var WS_URL = "wss://serp.servisofts.com/ws/", MARCA = "---SSofts---";
    /* Caja de la tienda web de cada país. Si la caja se cierra y se abre otra en el mismo punto de venta, se encuentra sola. */
    var CONF = {
        bolivia: { emp: "d4118f82-0b0a-44e3-8525-73df48be69db", cajas: ["e4fcf0dd-a9fb-48cd-9318-3fd6b2f5a6cf"], pv: "e05cd7f7-d32d-452c-b01f-cdabfdfb86d8" },
        paraguay: { emp: "3433c7d4-a626-44de-b825-f924334e679c", cajas: [], pv: "" }
    }[PY ? "paraguay" : "bolivia"];
    var CADA_MS = 10 * 60 * 1000;
    var $ = function (id) { return document.getElementById(id); };

    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) {
            var v = attrs[k];
            if (k === "text") e.textContent = v; else if (k === "class") e.className = v;
            else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v);
            else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v);
        });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function plata(n) { return MON + " " + Number(n || 0).toLocaleString(PY ? "es-PY" : "es-BO", { minimumFractionDigits: 0, maximumFractionDigits: PY ? 0 : 2 }); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
    function fecha(f) { if (!f) return "—"; var p = f.split("-"); return p[2] + "/" + p[1] + "/" + p[0]; }
    var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    function nombreMes(m) { return MESES[+m.slice(5, 7) - 1] + " " + m.slice(0, 4); }
    function pct(x) { return x == null ? "—" : Math.round(x * 100) + " %"; }
    function tarjeta(t) { return t ? "•••• " + t : "—"; }

    /* ---------- conexión con el ERP (solo lectura) ---------- */
    /* serp.servisofts.com tiene dos direcciones y una puede no responder: se espera y se reintenta (como en el ingreso). */
    function conectar() {
        return new Promise(function (ok, mal) {
            var ws, buffer = "", listo = false, esperando = {}, n = 0;
            var reloj = setTimeout(function () { if (!listo) { cerrar(); mal(new Error("tiempo")); } }, 45000);
            function cerrar() { try { ws.close(); } catch (e) {} }
            try { ws = new WebSocket(WS_URL); } catch (e) { clearTimeout(reloj); mal(e); return; }
            ws.onerror = function () { if (!listo) { clearTimeout(reloj); mal(new Error("conexion")); } };
            ws.onclose = function () { Object.keys(esperando).forEach(function (k) { esperando[k].mal(new Error("conexion")); }); esperando = {}; };
            ws.onmessage = function (ev) {
                buffer += String(ev.data);
                var i;
                while ((i = buffer.indexOf(MARCA)) >= 0) {
                    var crudo = buffer.slice(0, i).split("---SSkey---")[0], m;
                    buffer = buffer.slice(i + MARCA.length);
                    try { m = JSON.parse(crudo); } catch (e) { continue; }
                    if (!listo && m.component === "servicio" && m.type === "init") {
                        listo = true; clearTimeout(reloj);
                        ok({
                            pedir: function (cuerpo, ms) {
                                return new Promise(function (res, rej) {
                                    var id = "db" + Date.now().toString(36) + (n++);
                                    var t = setTimeout(function () { delete esperando[id]; rej(new Error("tiempo")); }, ms || 30000);
                                    esperando[id] = { ok: function (x) { clearTimeout(t); res(x); }, mal: function (e) { clearTimeout(t); rej(e); } };
                                    var o = { version: "1.0", estado: "cargando", _ssocket_promise: id };
                                    Object.keys(cuerpo).forEach(function (k) { o[k] = cuerpo[k]; });
                                    ws.send(JSON.stringify(o) + "\n");
                                });
                            },
                            cerrar: cerrar
                        });
                        continue;
                    }
                    var p = esperando[m._ssocket_promise];
                    if (p) { delete esperando[m._ssocket_promise]; p.ok(m); }
                }
            };
        });
    }
    function conectarConReintento(n) {
        return conectar().catch(function (e) {
            if (n < 3) { msg("Conectando con el ERP (intento " + (n + 1) + " de 3)…"); return conectarConReintento(n + 1); }
            throw e;
        });
    }
    function valores(d) { if (!d) return []; return Array.isArray(d) ? d : Object.keys(d).map(function (k) { return d[k]; }); }

    /* Movimientos de las cajas de la tienda web, la venta (con cuotas) de cada contrato y el precio de cada plan. */
    function leer() {
        var erp, precios = {};
        return conectarConReintento(1).then(function (e) {
            erp = e;
            msg("Leyendo la caja de la tienda web…");
            return CONF.pv ? erp.pedir({ service: "caja", component: "caja", type: "getAll", key_empresa: CONF.emp }, 60000).then(function (r) { return valores(r.data); }, function () { return []; }) : [];
        }).then(function (abiertas) {
            var cajas = CONF.cajas.slice();
            abiertas.forEach(function (c) { if (c && c.key_punto_venta === CONF.pv && cajas.indexOf(c.key) < 0) cajas.push(c.key); });
            return Promise.all(cajas.map(function (k) {
                return erp.pedir({ service: "caja", component: "caja_detalle", type: "getAll", key_caja: k }, 60000).then(function (r) {
                    if (r.estado !== "exito") throw new Error("El ERP no devolvió la caja de la tienda web.");
                    return valores(r.data);
                });
            }));
        }).then(function (listas) {
            var movs = [].concat.apply([], listas);
            var keys = [];
            /* Todas las ventas de la caja: los contratos (a crédito) y los débitos que el ERP anote como venta aparte. */
            movs.forEach(function (m) { if (m && m.tipo === "venta" && m.estado !== 0 && m.key_compra_venta && keys.indexOf(m.key_compra_venta) < 0) keys.push(m.key_compra_venta); });
            msg("Leyendo " + keys.length + " contratos…");
            var ventas = {}, i = 0;
            function hilo() {
                if (i >= keys.length) return Promise.resolve();
                var k = keys[i++];
                return erp.pedir({ service: "compra_venta", component: "compra_venta", type: "getJson", key: k, key_empresa: CONF.emp }, 30000)
                    .then(function (r) { var v = r.data; if (Array.isArray(v)) v = v[0]; if (v && v.key) ventas[k] = v; }, function () { /* queda «sin detalle» */ })
                    .then(hilo);
            }
            /* Precio mensual de cada plan (lo que vale cada débito), por key_modelo. */
            var prec = erp.pedir({ service: "inventario", component: "modelo", type: "getAll", key_empresa: CONF.emp }, 60000).then(function (r) {
                valores(r.data).forEach(function (x) { if (x && x.key) precios[x.key] = Number(x.precio_venta) || 0; });
            }, function () { /* sin precio: el tablero lo avisa */ });
            return Promise.all([hilo(), hilo(), hilo(), hilo(), prec]).then(function () { return { movs: movs, ventas: ventas, precios: precios }; });
        }).then(function (d) { erp.cerrar(); return d; }, function (e) { if (erp) erp.cerrar(); throw e; });
    }

    /* ---------- pantalla ---------- */
    var ESTADO = {
        al_dia: ["Al día", "is-ok"], hoy: ["Se debita hoy", "is-warn"], atrasado: ["Atrasado", "is-bad"],
        terminado: ["Terminado", "is-gris"], sin_detalle: ["Sin detalle del ERP", "is-warn"], anulado: ["Anulado", "is-gris"]
    };
    function kpi(t, v, s, c) { return el("article", { class: "op-card db-kpi " + (c || "") }, [el("h2", { text: t }), el("p", { class: "db-v", text: v }), el("p", { class: "op-muted", text: s })]); }
    function tabla(cab, filas, numericas) {
        numericas = numericas || [];
        return el("div", { class: "db-wrap" }, [el("table", { class: "op-tabla" }, [
            el("thead", {}, [el("tr", {}, cab.map(function (t, i) { return el("th", { class: numericas.indexOf(i) >= 0 ? "is-n" : "", text: t }); }))]),
            el("tbody", {}, filas.map(function (f) {
                return el("tr", {}, f.map(function (c, i) {
                    var o = c && typeof c === "object" && !c.nodeType ? c : { t: c };
                    var cls = (numericas.indexOf(i) >= 0 ? "is-n " : "") + (o.c || "");
                    return o.n ? el("td", { class: cls }, [o.n]) : el("td", { class: cls, text: o.t == null ? "" : String(o.t) });
                }));
            }))
        ])]);
    }
    function seccion(titulo, hijos, abierta) {
        return el("section", { class: "op-card" }, [el("h2", { text: titulo })].concat(hijos));
    }

    var R = null, filtro = "activos";
    function pintar() {
        var c = $("db-contenido"); c.textContent = "";
        var t = R.totales, h = hoy();
        if (!R.contratos.length) {
            c.appendChild(el("section", { class: "op-card db-aviso" }, [el("h2", { text: PY ? "Paraguay todavía no vende planes con débito automático" : "Todavía no hay contratos" }),
                el("p", { class: "op-muted", text: PY ? "En el ERP de Calistenia Paraguay no hay ninguna venta a crédito ni caja de tienda web. Cuando la tienda web de Paraguay venda el primer plan en cuotas, este tablero lo muestra igual que en Bolivia." : "La caja de la tienda web no tiene contratos de 12 cuotas." })]));
            return;
        }
        /* Aviso de arriba: lo más urgente. */
        if (t.atrasados) c.appendChild(el("section", { class: "op-card db-aviso is-bad" }, [el("h2", { text: t.atrasados + (t.atrasados === 1 ? " contrato con débito que no pasó" : " contratos con débitos que no pasaron") }),
            el("p", { text: "Vencieron " + plata(t.vencido) + " sin cobrarse. Hay que llamar al cliente para que actualice su tarjeta (lista abajo, en «Débitos que no pasaron»)." })]));
        else if (t.exito == null) c.appendChild(el("section", { class: "op-card db-aviso" }, [el("h2", { text: "Todavía no venció ningún débito" }),
            el("p", { text: "Por ahora solo se cobró la entrada de cada contrato. El primer débito automático es el " + fecha(t.proximoDebito) + ". Desde ese día este tablero muestra cuáles pasaron y cuáles no." })]));
        else c.appendChild(el("section", { class: "op-card db-aviso is-ok" }, [el("h2", { text: "Todos los débitos vencidos se cobraron" }), el("p", { class: "op-muted", text: t.debitosOk + " de " + t.debitosVencidos + " débitos." })]));

        c.appendChild(el("div", { class: "db-kpis" }, [
            kpi("Contratos activos", String(t.activos), t.terminados ? t.terminados + " terminados" : "planes web en 12 cuotas"),
            kpi("Débito por mes", plata(t.mensual), "lo que se debita cada mes"),
            kpi("Este mes", t.mes.cuotas ? plata(t.mes.cobrado) + " de " + plata(t.mes.esperado) : "—", t.mes.cuotas ? t.mes.cuotasCobradas + " de " + t.mes.cuotas + " débitos de " + nombreMes(t.mes.mes) : "no vence ningún débito en " + nombreMes(t.mes.mes), t.mes.pendiente > 0 ? "is-warn" : ""),
            kpi("Débitos que pasaron", pct(t.exito), t.debitosVencidos ? t.debitosOk + " de " + t.debitosVencidos + " vencidos" : "todavía ninguno venció", t.exito == null ? "" : t.exito >= 0.95 ? "is-ok" : t.exito >= 0.85 ? "is-warn" : "is-bad"),
            kpi("Atrasado", plata(t.vencido), t.atrasados + (t.atrasados === 1 ? " contrato" : " contratos"), t.atrasados ? "is-bad" : "is-ok"),
            kpi("Falta cobrar", plata(t.porCobrar), "de " + plata(t.contratado) + " contratados")
        ]));

        if (R.atrasos.length) c.appendChild(seccion("Débitos que no pasaron", [
            el("p", { class: "op-muted", text: "Cuotas vencidas sin cobrar. El débito fue rechazado o no se intentó: llamar al cliente para que actualice la tarjeta." }),
            tabla(["Cliente", "CI / NIT", "Plan", "Cuota", "Venció", "Días", "Monto", "Tarjeta"], R.atrasos.map(function (a) {
                return [a.cliente, a.nit, a.plan, a.n + " de " + a.de, fecha(a.vence), { t: a.dias, c: "is-bad" }, plata(a.monto), tarjeta(a.tarjeta)];
            }), [5, 6])
        ]));

        c.appendChild(seccion("Próximos débitos (30 días)", R.proximos.length ? [tabla(["Fecha", "Cliente", "Plan", "Cuota", "Monto", "Tarjeta"], R.proximos.map(function (p) {
            return [{ t: fecha(p.vence) + (p.enDias === 0 ? " · hoy" : p.enDias === 1 ? " · mañana" : ""), c: p.enDias <= 1 ? "is-warn" : "" }, p.cliente, p.plan, p.n + " de " + p.de, plata(p.monto), tarjeta(p.tarjeta)];
        }), [4]), el("p", { class: "op-muted", text: R.proximos.length + " débitos por " + plata(R.proximos.reduce(function (s, p) { return s + p.monto; }, 0)) + "." })] : [el("p", { class: "op-muted", text: "No hay débitos en los próximos 30 días." })]));

        /* Contratos, con filtro. */
        var sel = el("select", { "aria-label": "Qué contratos ver", onchange: function () { filtro = sel.value; pintar(); } }, [
            ["activos", "Activos"], ["atrasado", "Atrasados"], ["terminado", "Terminados"], ["anulado", "Anulados"], ["todos", "Todos"]
        ].map(function (o) { var x = el("option", { value: o[0], text: o[1] }); if (o[0] === filtro) x.selected = true; return x; }));
        var lista = R.contratos.filter(function (k) {
            if (filtro === "todos") return true;
            if (filtro === "activos") return !k.anulado && k.estado !== "terminado";
            return k.estado === filtro;
        }).sort(function (a, b) { return a.alta < b.alta ? 1 : -1; });
        c.appendChild(seccion("Contratos", [el("div", { class: "db-barra" }, [sel, el("span", { class: "op-muted", text: lista.length + " de " + R.contratos.length })]),
            lista.length ? tabla(["Alta", "Cliente", "Plan", "Pagadas", "Próximo débito", "Por mes", "Falta cobrar", "Tarjeta", "Estado"], lista.map(function (k) {
                var e = ESTADO[k.estado] || [k.estado, ""];
                var txt = k.estado === "atrasado" ? e[0] + " " + k.diasAtraso + " días" : k.estado === "anulado" ? e[0] + (k.motivo ? " · " + k.motivo : "") : e[0];
                return [fecha(k.alta), k.cliente || "—", k.plan || "—", k.total ? k.pagadas + " de " + k.total : "—", k.proxima ? fecha(k.proxima.vence) : "—", k.mensual ? plata(k.mensual) : "—", k.anulado ? "—" : plata(k.saldo), tarjeta(k.tarjeta), { t: txt, c: e[1] }];
            }), [5, 6]) : el("p", { class: "op-muted", text: "No hay contratos en esta lista." })]));

        c.appendChild(seccion("Por mes", [el("p", { class: "op-muted", text: "Débitos (cuota 2 en adelante) por mes de vencimiento." }),
            tabla(["Mes", "Débitos", "Se espera", "Cobrado", "Falta", "Vencido sin cobrar"], R.calendario.map(function (m) {
                return [nombreMes(m.mes), m.cuotas, plata(m.esperado), plata(m.cobrado), plata(m.pendiente), { t: m.vencido ? plata(m.vencido) : "—", c: m.vencido ? "is-bad" : "" }];
            }), [1, 2, 3, 4, 5])]));

        c.appendChild(seccion("Cobros con tarjeta", [el("p", { class: "op-muted", text: "Lo que de verdad entró, cobro por cobro (entradas y débitos). Los anulados no aparecen." }),
            tabla(["Fecha", "Cliente", "Plan", "Cuota", "Monto", "Tarjeta", "Autorización", "Comprobante"], R.cobros.slice(0, 60).map(function (x) {
                return [fecha(x.fecha) + " " + x.hora, x.cliente, x.plan, x.cuota ? x.cuota + " de " + x.de : "—", plata(x.monto), tarjeta(x.tarjeta), x.aut || "—", x.comprobante || "—"];
            }), [4])]));

        /* ERP contra lo cobrado. Desde el 19/12/2026 el ERP anota solo lo cobrado, así que tiene que coincidir. */
        var coincide = Math.abs(t.sinCobrar) < 1;
        c.appendChild(el("section", { class: "op-card" }, [el("h2", { text: coincide ? "El ERP coincide con lo cobrado" : "Por qué no coincide con los ingresos del ERP" }),
            el("div", { class: "db-erp" }, [
                el("div", {}, [el("p", { class: "op-muted", text: "El ERP anotó como venta" }), el("p", { class: "db-v", text: plata(t.erpVenta) }), el("p", { class: "op-muted", text: "en la caja de la tienda web" })]),
                el("div", {}, [el("p", { class: "op-muted", text: "Entró de verdad" }), el("p", { class: "db-v", text: plata(t.cobrado) }), el("p", { class: "op-muted", text: plata(t.entradas) + " de entradas y " + plata(t.debitosCobrados) + " de débitos" })]),
                el("div", {}, [el("p", { class: "op-muted", text: "Diferencia" }), el("p", { class: "db-v", text: plata(t.sinCobrar) }), el("p", { class: "op-muted", text: coincide ? "no hay diferencia" : "revisar con el equipo del ERP" })])
            ]),
            el("p", { class: "op-muted", text: coincide
                ? "Desde el 19/12/2026 el ERP anota solo lo que se cobra: la entrada al comprar y cada débito el día que se aprueba. Lo que falta cobrar de los contratos (" + plata(t.porCobrar) + ") no aparece en el ERP hasta que entra; está arriba, en «Falta cobrar»."
                : "El ERP anotó más (o menos) de lo que entró por la tienda web. Revisar los movimientos de la caja de la tienda web con el equipo del ERP." })
        ]));

        var an = R.contratos.filter(function (k) { return k.anulado; });
        c.appendChild(el("details", { class: "op-card" }, [el("summary", { text: "Cómo se calcula" }), el("ul", {}, [
            el("li", { text: "Se lee la caja de la tienda web del ERP: cada contrato de 12 cuotas, cada cobro con tarjeta y cada anulación." }),
            el("li", { text: "El ERP anota solo lo cobrado. El calendario de cada contrato se arma acá: la cuota 2 vence un mes después del alta, la 3 dos meses después, y así hasta la 12. Cada débito vale el precio mensual del plan en el ERP." }),
            el("li", { text: "Una cuota está pagada si el ERP ya la tiene cobrada o si hay un cobro con tarjeta de esa cuota." }),
            el("li", { text: "Débito = cuota 2 en adelante. La cuota 1 es la entrada que se paga al comprar." }),
            el("li", { text: "Atrasado = una cuota que venció y no se cobró. «Débitos que pasaron» = débitos vencidos cobrados sobre el total de débitos vencidos." }),
            el("li", { text: "Los contratos anulados no cuentan (" + t.anulados + " anulados y " + t.pruebas + " pruebas de la tienda en esta lista: " + an.length + " en total). Se ven eligiendo «Anulados» en Contratos." })
        ])]));
    }

    function cargar() {
        $("db-actualizar").disabled = true;
        msg("Conectando con el ERP…");
        leer().then(function (d) {
            R = L.analizar(d.movs, d.ventas, hoy(), d.precios);
            var sinDet = R.contratos.filter(function (k) { return k.estado === "sin_detalle"; }).length;
            msg(sinDet ? sinDet + " contratos no se pudieron leer del ERP; tocá Actualizar." : R.totales.sinPrecio ? "No se pudo leer el precio de " + R.totales.sinPrecio + " planes; tocá Actualizar." : "", sinDet || R.totales.sinPrecio ? "warn" : "");
            $("db-hora").textContent = "Actualizado " + new Date().toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit" });
            pintar();
        }).catch(function (e) {
            msg("No se pudo leer el ERP (" + ((e && e.message) || e) + "). Tocá Actualizar en un momento.", "bad");
        }).then(function () { $("db-actualizar").disabled = false; });
    }

    $("db-eyebrow").textContent = "Calistenia Company · Finanzas · " + (PY ? "Paraguay" : "Bolivia");
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    $("db-actualizar").onclick = cargar;
    if (PY && !CONF.cajas.length) { R = L.analizar([], {}, hoy()); pintar(); $("db-actualizar").hidden = true; }
    else { cargar(); setInterval(function () { if (!document.hidden) cargar(); }, CADA_MS); }
})();
