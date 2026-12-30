/* Estudio de mercado: muestra el análisis que el servidor rehace cada mañana (functions/mercado.js).
   Lee merc_estado/ultimo y merc_hist/AAAA-MM. Es el mismo estudio para Bolivia y Paraguay. */
(function () {
    "use strict";
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, a, hijos) {
        var e = document.createElement(tag);
        Object.keys(a || {}).forEach(function (k) { var v = a[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v); });
        (hijos || []).forEach(function (h) { if (h != null) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tipo) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tipo ? " is-" + tipo : ""); m.hidden = !t; }
    var hay = function (v) { return v !== null && v !== undefined; };
    var miles = function (v, d) { return Number(v).toLocaleString("es-BO", { maximumFractionDigits: d || 0, minimumFractionDigits: 0 }); };
    var usd = function (v) { return hay(v) ? (v < 0 ? "− " : "") + "USD " + miles(Math.abs(v)) : "sin dato"; };
    var por = function (v, signo) { return hay(v) ? (signo && v > 0 ? "+" : "") + miles(v, 1).replace("-", "−") + " %" : "sin dato"; };
    var meses = function (v) { return v > 120 ? "más de 10 años" : Math.round(v) + " meses"; };
    var fecha = function (f) { var p = String(f || "").split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : ""; };
    var OBJ = { fr: "Vender franquicias", su: "Sucursal propia", mo: "Aprovechar el cambio" };
    var VER = { ya: "Ir primero", preparar: "Preparar", mirar: "Seguir mirando", no: "No entrar" };
    var REG = { "": "Toda América", S: "Sudamérica", C: "Centroamérica", N: "Norteamérica", K: "Caribe" };
    var PARTE = { negocio: "Negocio", mercado: "Mercado", moneda: "Moneda", estabilidad: "Estabilidad", impuestos: "Impuestos", rapidez: "Rapidez", barato: "Precio bajo", abarato: "Se abarató" };
    var IDI = { es: "Español", pt: "Portugués", en: "Inglés", ot: "Otro" };
    var D = null, H = [], S = { tab: /[?&]tab=ciudades\b/.test(location.search) ? "ciudades" : "fr", reg: "", abierto: null };

    function barra(v) { return el("span", { class: "em-barra" }, [el("i", { style: "width:" + Math.max(0, Math.min(100, v || 0)) + "%" })]); }
    function tarjeta(t, hijos, extra) { return el("section", { class: "op-card" + (extra || "") }, [t ? el("h2", { text: t }) : null].concat(hijos)); }
    function dl(pares) { var d = el("dl", { class: "em-dl" }); pares.forEach(function (p) { if (!p) return; d.appendChild(el("dt", { text: p[0] })); d.appendChild(el("dd", { text: p[1] })); }); return d; }
    function lista(l, clase, signo) { return el("ul", { class: "em-lista em-nov" }, l.map(function (t) { return el("li", {}, [el("span", { class: clase, "aria-hidden": "true", text: signo }), el("span", { text: t })]); })); }

    /* Una sola línea en el tiempo; al pasar o tocar se lee la fecha y el valor. pts: [{ f, v }] */
    function linea(pts, etiqueta, leer) {
        var W = 600, A = 120, t0 = Date.parse(pts[0].f), t1 = Date.parse(pts[pts.length - 1].f) || t0 + 1, vs = pts.map(function (p) { return p.v; });
        var a = Math.min.apply(null, vs), b = Math.max.apply(null, vs), m = (b - a) * 0.1 || Math.abs(b) * 0.05 || 1; a -= m; b += m;
        var x = function (p) { return (Date.parse(p.f) - t0) / ((t1 - t0) || 1) * W; }, y = function (p) { return A - (p.v - a) / (b - a) * A; };
        var NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), pa = document.createElementNS(NS, "path"), li = document.createElementNS(NS, "line");
        s.setAttribute("viewBox", "0 0 " + W + " " + A); s.setAttribute("preserveAspectRatio", "none"); s.setAttribute("role", "img"); s.setAttribute("aria-label", etiqueta);
        pa.setAttribute("d", pts.map(function (p, i) { return (i ? "L" : "M") + x(p).toFixed(1) + " " + y(p).toFixed(1); }).join(""));
        li.setAttribute("y1", 0); li.setAttribute("y2", A); li.setAttribute("visibility", "hidden"); s.appendChild(li); s.appendChild(pa);
        var ult = pts[pts.length - 1], lee = el("div", { class: "em-lee", text: fecha(ult.f) + ": " + leer(ult) });
        function mover(e) {
            var r = s.getBoundingClientRect(), q = (e.clientX - r.left) / r.width * W, c = pts[0];
            pts.forEach(function (p) { if (Math.abs(x(p) - q) < Math.abs(x(c) - q)) c = p; });
            li.setAttribute("x1", x(c)); li.setAttribute("x2", x(c)); li.setAttribute("visibility", "visible"); lee.textContent = fecha(c.f) + ": " + leer(c);
        }
        s.addEventListener("pointermove", mover); s.addEventListener("pointerdown", mover);
        s.addEventListener("pointerleave", function () { li.setAttribute("visibility", "hidden"); lee.textContent = fecha(ult.f) + ": " + leer(ult); });
        return el("div", { class: "em-graf" }, [s, el("div", { class: "em-ejes" }, [el("span", { text: fecha(pts[0].f) }), el("span", { text: fecha(ult.f) })]), lee]);
    }
    var cotiza = function (P, v) { return P.m + " " + miles(v, v < 100 ? 2 : 0) + " por dólar"; };

    function plata(P, k) {
        if (k === "fr") return [usd(P.neg.fr.anio1), "nos deja cada una, primer año"];
        if (k === "su") return P.neg.su.mes > 0 ? [usd(P.neg.su.mes) + " por mes", "se paga en " + meses(P.neg.su.recupera)] : ["Daría pérdida", "con la sede tipo"];
        return [hay(P.eco.caro) ? Math.abs(P.eco.caro) + " % más " + (P.eco.caro < 0 ? "barato" : "caro") : "sin dato", "de lo normal para su ingreso"];
    }
    function detalle(P, k) {
        var c = P.cambio, e = P.eco, F = P.neg.fr, U = P.neg.su, pe = D.pesos[k], evo = H.filter(function (h) { return h.foto && h.foto[P.c]; }).map(function (h) { return { f: h.f, v: h.foto[P.c][k] }; });
        return el("div", { class: "em-det" }, [
            el("div", {}, [el("h3", { text: "A favor" }), P.pro.length ? lista(P.pro, "em-bien", "+") : el("p", { class: "em-chico", text: "Nada que se destaque." })]),
            el("div", {}, [el("h3", { text: "En contra" }), P.contra.length ? lista(P.contra, "em-mal", "−") : el("p", { class: "em-chico", text: "Nada grave." })]),
            el("div", {}, [el("h3", { text: "De qué sale la nota" })].concat(Object.keys(pe).map(function (q) { return el("div", { class: "em-parte" }, [el("span", { text: PARTE[q] }), barra(P.partes[k][q]), el("span", { text: String(P.partes[k][q]) })]); }))),
            el("div", {}, [el("h3", { text: "Si vendemos una franquicia (estimado)" }), dl([["Cuota de entrada, limpia", usd(F.cuota)], ["Regalías y administración por mes", usd(F.mes)], ["Primer año", usd(F.anio1)], ["En 5 años", usd(F.anios5)], ["Le queda al franquiciado por mes", usd(F.quedaFranq)], ["Recupera lo que puso en", meses(F.recupera)]])]),
            el("div", {}, [el("h3", { text: "Si abrimos sucursal propia (estimado)" }), dl([["Inversión", usd(P.neg.inversion)], ["Vendería por mes", usd(P.neg.ingresos)], ["Queda por mes, con impuestos pagos", usd(U.mes)], ["Queda por año", usd(U.anio)], ["Se paga en", U.mes > 0 ? meses(U.recupera) : "no se paga"], ["Sedes posibles (orden de magnitud)", miles(e.sedes)]])]),
            el("div", {}, [el("h3", { text: "Impuestos y país" }), dl([["Impuesto a la ganancia", por(P.imp.cit)], ["Retención a regalías", hay(P.imp.reg) ? por(P.imp.reg) : "sin confirmar"], ["Retención a dividendos", hay(P.imp.div) ? por(P.imp.div) : "sin confirmar"], ["Gente en ciudades", miles(e.urb / 1e6, 1) + " millones"], ["Ingreso por habitante al año", usd(e.ingreso)], ["Inflación prevista", por(e.inflProx)], ["Riesgo de seguridad (1 a 4)", P.riesgo.nivel ? String(P.riesgo.nivel) : "sin dato"], ["Idioma", IDI[P.idioma]]])]),
            P.aviso ? el("p", { class: "em-chico em-ancho", text: P.aviso }) : null,
            c.serie.length > 2 ? el("div", { class: "em-ancho" }, [el("h3", { text: "Cuántos " + P.m + " cuesta un dólar (si sube, la moneda pierde valor)" }), linea(c.serie, "Cotización de " + P.n + " en un año", function (p) { return cotiza(P, p.v); })]) : null,
            evo.length > 1 ? el("div", { class: "em-ancho" }, [el("h3", { text: "Nota día por día · " + OBJ[k] }), linea(evo, "Nota de " + P.n, function (p) { return miles(p.v, 1) + " puntos"; })]) : null
        ]);
    }
    function ranking(k) {
        var L = D.paises.slice().sort(function (a, b) { return b.nota[k] - a.nota[k] || (a.n < b.n ? -1 : 1); }), n = 0;
        L.forEach(function (P) { P._p = P.ya ? null : ++n; });
        var caja = el("div", { style: "display:flex;flex-direction:column;gap:8px" });
        L.filter(function (P) { return !S.reg || P.r === S.reg; }).forEach(function (P) {
            var ab = S.abierto === P.c, pl = plata(P, k);
            var b = el("button", { type: "button", "aria-expanded": ab ? "true" : "false", onclick: function () { S.abierto = ab ? null : P.c; pintar(); var x = document.querySelector('[data-c="' + P.c + '"] > button'); if (x) x.focus({ preventScroll: true }); } }, [
                el("span", { class: "em-num", text: P._p ? String(P._p) : "·" }),
                el("span", { class: "em-nom" }, [el("b", { text: P.n }), el("small", { text: REG[P.r] + " · " + P.m })]),
                el("span", { class: "em-nota", title: "Nota de 0 a 100" }, [barra(P.nota[k]), el("span", { text: String(Math.round(P.nota[k])) })]),
                el("span", { class: "em-ver " + (P.ya ? "" : P.ver[k]), text: P.ya ? "Ya estamos" : VER[P.ver[k]] }),
                el("span", { class: "em-plata" }, [pl[0], el("small", { text: pl[1] })])]);
            caja.appendChild(el("article", { class: "em-pais", "data-c": P.c }, [b, ab ? detalle(P, k) : null]));
        });
        return caja;
    }
    function filtros() { return el("div", { class: "em-filtros", role: "group", "aria-label": "Región" }, Object.keys(REG).map(function (r) { return el("button", { type: "button", "aria-pressed": S.reg === r ? "true" : "false", text: REG[r], onclick: function () { S.reg = r; pintar(); } }); })); }
    function novedades(l) { return el("ul", { class: "em-lista em-nov" }, l.map(function (x) { return el("li", {}, [el("span", { class: x.tipo === "bien" ? "em-bien" : x.tipo === "mal" ? "em-mal" : "em-neu", "aria-hidden": "true", text: x.tipo === "bien" ? "▲" : x.tipo === "mal" ? "▼" : "●" }), el("span", { text: x.t })]); })); }

    function vObjetivo(k) {
        return [el("div", { class: "em-dos" }, [
            tarjeta("Análisis del " + fecha(D.dia), [el("ul", { class: "em-lista" }, D.resumen.map(function (t) { return el("li", { text: t }); }))], " is-rojo"),
            tarjeta(D.contra ? "Qué cambió desde el " + fecha(D.contra) : "Qué cambió", [D.nov.length ? novedades(D.nov.slice(0, 6)) : el("p", { class: "em-chico", text: D.contra ? "Sin movimientos importantes." : "Este es el primer análisis. Desde mañana se ve acá qué cambió." })])]),
            filtros(), ranking(k), el("p", { class: "em-chico", text: "Los montos son estimaciones en dólares, a partir de " + (real().venta ? "lo que venden de verdad nuestras sucursales de Bolivia" + (real().costo ? "" : " (los costos todavía son estimados)") + ". Montar una sede se toma en " + usd(D.sede.inversion) + ", el dato de Franquicias" : "la sede tipo del módulo Franquicias") + ". Sirven para elegir qué países estudiar primero, no para firmar." })];
    }
    function vMonedas() {
        var f = function (v) { return el("td", { class: "is-n" }, [el("span", { class: !hay(v) || Math.abs(v) < 0.05 ? "" : v > 0 ? "em-bien" : "em-mal", text: por(v, true) })]); }, L = D.paises.filter(function (P) { return !S.reg || P.r === S.reg; }).sort(function (a, b) { return (hay(a.cambio.d365) ? a.cambio.d365 : 0) - (hay(b.cambio.d365) ? b.cambio.d365 : 0); });
        return [filtros(), tarjeta("Monedas contra el dólar", [el("p", { class: "em-chico", text: "En rojo, la moneda perdió valor; en verde, ganó. Arriba, las que más perdieron en un año." }), el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla em-tabla" }, [
            el("thead", {}, [el("tr", {}, ["País", "Por dólar", "1 día", "30 días", "1 año", "Sube y baja al año", "Dólar de la calle", "Inflación prevista", "Precios contra EE. UU."].map(function (t, i) { return el("th", { class: i ? "is-n" : "", scope: "col", text: t }); }))]),
            el("tbody", {}, L.map(function (P) { var c = P.cambio; return el("tr", {}, [el("td", { text: P.n }), el("td", { class: "is-n", text: P.m === "USD" ? "usa dólares" : hay(c.hoy) ? P.m + " " + miles(c.hoy, c.hoy < 100 ? 2 : 0) : "sin dato" }), f(c.d1), f(c.d30), f(c.d365), el("td", { class: "is-n", text: por(c.vol) }), el("td", { class: "is-n", text: P.m === "USD" ? "no aplica" : hay(c.brecha) ? por(c.brecha, true) : "sin dato" }), el("td", { class: "is-n", text: por(P.eco.inflProx) }), el("td", { class: "is-n", text: P.eco.nivel + " %" + (P.estimado ? " (aprox.)" : "") })]); }))])])])];
    }
    function vDias() {
        var l = H.slice().reverse();
        return l.length ? l.map(function (h) { return tarjeta(fecha(h.f), [el("ul", { class: "em-lista" }, (h.resumen || []).map(function (t) { return el("li", { text: t }); })), (h.nov || []).length ? novedades(h.nov) : null]); }) : [el("p", { class: "op-muted", text: "Todavía no hay días anteriores." })];
    }
    function real() { return D.origen || {}; }
    var MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    var mesTxt = function (m) { return m ? MES[+m.slice(5) - 1] + " de " + m.slice(0, 4) : "sin fecha"; };
    /* La sede tipo, número por número, con su origen a la vista */
    function sedeTipo() {
        var s = D.sede, o = real(), V = o.venta, C = o.costo, K = D.control, F = "Franquicias (dato cargado, no medido)", q = [];
        var fila = function (t, v, de) { return el("tr", {}, [el("td", { text: t }), el("td", { class: "is-n", text: v }), el("td", { text: de })]); };
        q.push(el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla em-sede" }, [
            el("thead", {}, [el("tr", {}, [el("th", { scope: "col", text: "Dato" }), el("th", { class: "is-n", scope: "col", text: "Sede tipo" }), el("th", { scope: "col", text: "De dónde sale" })])]),
            el("tbody", {}, [
                fila("Vende por mes", usd(s.ingresos), V ? "Real: promedio de " + V.n + " sucursales de Bolivia, " + mesTxt(V.desde) + " a " + mesTxt(V.hasta) + ", a Bs " + miles(o.tc, 2) + " por dólar" + (V.viejo ? ". Hoy el ERP no respondió: es lo último guardado" : "") : F),
                fila("Gasta por mes", usd(s.costos), C ? "Real: costo propio de " + C.n + (C.n === 1 ? " sucursal" : " sucursales") + " con alquiler y sueldos leídos, " + mesTxt(C.mes) + (C.viejo ? " (lo último completo)" : "") : V ? "Estimado: la misma proporción que en Franquicias, porque faltan costos completos en el Tablero de sedes" : F),
                fila("Administración propia por mes", usd(s.admin_propia), V ? "Estimado: la misma proporción que en Franquicias" : F),
                fila("Cuesta montarla", usd(s.inversion), F),
                fila("Cuota de entrada", usd(s.cuota), "Franquicias"),
                fila("Regalía" + (s.backoffice_on ? " y paquete administrativo" : ""), s.regalia + " %" + (s.backoffice_on ? " + " + miles(s.backoffice, 1) + " %" : ""), "Franquicias")
            ])])]));
        if (C && C.comun > 0) q.push(el("p", { class: "op-muted", text: "Aparte, a cada sede le tocan hoy " + usd(C.comun) + " por mes de gastos comunes de la empresa (oficina, créditos, préstamos). No se suman, porque ya existen aunque no se abra en otro país." }));
        if (K) q.push(el("p", { class: "op-muted", text: "Control con Paraguay: el estudio le estima " + usd(K.estima) + " por mes a una sede y la nuestra vende de verdad " + usd(K.real) + " (promedio de " + K.meses + " meses, hasta " + mesTxt(K.hasta) + "). " + (Math.abs(K.real / K.estima - 1) < 0.1 ? "El cálculo le acierta." : "El cálculo se queda " + (K.real > K.estima ? "corto" : "largo") + ": la realidad es " + miles(Math.abs(K.real / K.estima - 1) * 100) + " % " + (K.real > K.estima ? "mayor" : "menor") + ". Es una sola sede, así que no se corrige a los demás países con eso.") }));
        q.push(el("p", { class: "op-muted", text: "Se toman como los números de Bolivia y se ajustan a los precios, los sueldos y lo que puede pagar la gente de cada país. Si la inversión tarda más de 5 años en volver, el país queda como mucho en «Seguir mirando». Los países con menos de 600.000 personas en ciudades tienen un tope de 45 puntos: entran una o dos sedes." }));
        return tarjeta("La sede tipo", q);
    }
    function vComo() {
        var a = function (t, u) { return el("a", { href: u, target: "_blank", rel: "noopener", style: "color:inherit", text: t }); }, li = function (h) { return el("li", {}, h); };
        return [tarjeta("Cuánto pesa cada parte", [el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Objetivo" }), el("th", { text: "Partes de la nota" })])]), el("tbody", {}, Object.keys(OBJ).map(function (k) { return el("tr", {}, [el("td", { text: OBJ[k] }), el("td", { text: Object.keys(D.pesos[k]).sort(function (x, y) { return D.pesos[k][y] - D.pesos[k][x]; }).map(function (q) { return PARTE[q] + " " + D.pesos[k][q] + " %"; }).join(" · ") })]); }))])])]),
            sedeTipo(),
            tarjeta("De dónde salen los datos", [el("ul", { class: "em-lista" }, [
                li(["Monedas, cada día: ", a("Rates By Exchange Rate API", "https://www.exchangerate-api.com"), "; historia de 12 meses: ", a("currency-api", "https://github.com/fawazahmed0/exchange-api"), "."]),
                li(["Dólar de la calle, cada día: ", a("DolarApi", "https://dolarapi.com"), " (Argentina, Bolivia y Venezuela; en los demás no hay dato)."]),
                li(["Población, ingreso, precios y gobierno, una vez por año: ", a("Banco Mundial", "https://data.worldbank.org"), ". Se revisa cada día por si publican algo nuevo."]),
                li(["Inflación prevista, dos veces por año: ", a("Fondo Monetario Internacional", "https://www.imf.org/external/datamapper/PCPIPCH"), "."]),
                li(["Seguridad, cuando cambia: ", a("Departamento de Estado de EE. UU.", "https://travel.state.gov"), "."]),
                li(["Impuestos: tablas 2026 de ", a("PwC", "https://taxsummaries.pwc.com/quick-charts/withholding-tax-wht-rates"), " y Deloitte, cargadas a mano el 24/12/2026. No se actualizan solas. Sin convenio entre países, que podría bajarlas."])])]),
            tarjeta("Lo que no mira", [el("p", { class: "op-muted", text: "Alquileres por ciudad (la competencia y las zonas de cada ciudad están en «Dónde abrir»), trámites, noticias del día ni permisos para sacar divisas. Eso hay que averiguarlo en cada país antes de invertir." })])];
    }
    var TABS = [["fr", OBJ.fr], ["su", OBJ.su], ["mo", OBJ.mo], ["ciudades", "Dónde abrir"], ["monedas", "Monedas"], ["dias", "Días anteriores"], ["como", "Cómo se calcula"]];
    function pintar() {
        var t = $("em-tabs"); t.textContent = "";
        TABS.forEach(function (x) { t.appendChild(el("button", { type: "button", role: "tab", "aria-selected": S.tab === x[0] ? "true" : "false", class: S.tab === x[0] ? "is-on" : "", text: x[1], onclick: function () { S.tab = x[0]; pintar(); } })); });
        var v = $("em-vista"); v.textContent = "";
        (S.tab === "ciudades" ? [window.ESTUDIO_CIUDADES.vista()] : S.tab === "monedas" ? vMonedas() : S.tab === "dias" ? vDias() : S.tab === "como" ? vComo() : vObjetivo(S.tab)).forEach(function (x) { if (x) v.appendChild(x); });
    }
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    if (window.CM_USUARIO) $("cm-quien").textContent = window.CM_USUARIO.nombre || "";

    CMFB.listo.then(function () {
        if (!CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a ingresar con tu usuario del ERP para ver el estudio.", "warn"); return; }
        var db = firebase.firestore();
        return db.collection("merc_estado").doc("ultimo").get().then(function (d) {
            if (!d.exists) { msg("Todavía no hay ningún análisis. Se hace solo cada mañana a las 6:40.", "warn"); return; }
            D = d.data();
            var ms = [0, 1, 2, 3].map(function (i) { return new Date(Date.UTC(+D.dia.slice(0, 4), +D.dia.slice(5, 7) - 1 - i, 1)).toISOString().slice(0, 7); }).reverse();
            return Promise.all(ms.map(function (m) { return db.collection("merc_hist").doc(m).get().then(function (x) { var q = x.exists ? x.data().dias || {} : {}; return Object.keys(q).sort().map(function (k) { return Object.assign({ f: m + "-" + k }, q[k]); }); }); })).then(function (r) {
                H = [].concat.apply([], r).slice(-90);
                var dias = Math.floor((Date.now() - Date.parse(D.actualizado)) / 864e5), av = [];
                if (dias >= 2) av.push("El último análisis es del " + fecha(D.dia) + ": hace " + dias + " días que no se renueva.");
                if (!real().venta) av.push("Todavía sin ventas reales de las sucursales: se usa la sede tipo de Franquicias.");
                if (D.fallas.length) av.push("Fuentes que no respondieron: " + D.fallas.join(" · ") + ".");
                msg(av.join(" "), av.length ? "warn" : ""); pintar();
            });
        });
    }).catch(function (e) { msg(e && e.code === "permission-denied" ? "No tenés permiso para ver el estudio (solo Dirección y Administración)." : (e && e.message) || String(e), "bad"); });
})();
