/* Estudio de mercado interno: quién compra, mes a mes. El servidor (función «crm», acción «mercado») manda solo cantidades. */
(function () {
    "use strict";
    var D = null, PL = {}, S = { tab: "mes", mes: null, sucursal: "", sexo: "", edad: "", medida: "clientes", por: "sexo", rango: 13 };
    var $ = CRMD.$, el = CRMD.el, msg = CRMD.msg, plata = CRMD.plata, L = MI;
    var n0 = function (v) { return Math.round(v).toLocaleString("es-BO"); }, por = function (v) { return v == null ? "—" : n0(v) + " %"; };
    var TABS = [["mes", "Un mes"], ["meses", "Mes a mes"], ["sucursal", "Por sucursal"], ["planes", "Planes"], ["como", "Cómo se calcula"]];
    var f = function () { return { sucursal: S.sucursal, sexo: S.sexo, edad: S.edad }; }, meses = function () { return Object.keys(D.meses).sort(); };
    var celdas = function (m, x) { return L.filtrar(D.meses[m] && D.meses[m].c, x || f()); }, enCurso = function (m) { return m >= D.hoy.slice(0, 7); };
    function val(k, v) { var M = L.MEDIDA[k]; return v == null ? "—" : M.plata ? plata(v) : M.por ? por(v) : n0(v); }
    function tarjeta(t, h, nota) { return el("section", { class: "op-card" }, [el("h2", { text: t }), nota ? el("p", { class: "op-muted", text: nota }) : null].concat(h)); }
    function tabla(cab, filas, titulo) {
        return el("div", { class: "op-scroll", tabindex: "0", role: "region", "aria-label": titulo }, [el("table", { class: "op-tabla mi-tabla" }, [el("thead", {}, [el("tr", {}, cab.map(function (c, i) { return el("th", { scope: "col", class: i ? "is-n" : "", text: c }); }))]),
            el("tbody", {}, filas.map(function (r) { return el("tr", {}, r.map(function (c, i) { return el(i ? "td" : "th", i ? { class: "is-n", text: c } : { scope: "row", text: c }); })); }))])]);
    }
    function elegir(id, rot, ops, k) {
        var s = el("select", { id: id, onchange: function () { S[k] = k === "rango" ? +s.value : s.value; pintar(); var x = $(id); if (x) x.focus(); } }, ops.map(function (o) { return el("option", { value: o[0], text: o[1] }); }));
        s.value = String(S[k]); return el("label", {}, [rot, s]);
    }
    function filtros() {
        var ms = meses().reverse(), suc = {}; ms.forEach(function (m) { D.meses[m].c.forEach(function (x) { suc[x[0]] = 1; }); });
        var l = [S.tab === "meses" ? elegir("mi-rango", "Desde cuándo", [[13, "Últimos 13 meses"], [25, "Últimos 25 meses"], [999, "Toda la historia"]], "rango") : elegir("mi-mes", "Mes", ms.map(function (m) { return [m, L.mesTxt(m) + (enCurso(m) ? " (en curso)" : "")]; }), "mes")];
        if (S.tab !== "sucursal") l.push(elegir("mi-suc", "Sucursal", [["", "Todas"]].concat(Object.keys(suc).sort().map(function (s) { return [s, s]; })), "sucursal"));
        var ops = function (o) { return [["", "Todos"]].concat(Object.keys(o).map(function (k) { return [k, o[k]]; })); };
        l.push(elegir("mi-sexo", "Género", ops(L.SEXO), "sexo"), elegir("mi-edad", "Edad", ops(L.EDAD), "edad"));
        return el("div", { class: "mi-filtros", role: "group", "aria-label": "Filtros" }, l);
    }
    function dato(rot, v, k, r, ant, anio) {
        var c = function (x, t) { if (x == null || enCurso(S.mes)) return null; var q = L.cambio(L.MEDIDA[k].de(r), L.MEDIDA[k].de(x)); return q == null ? null : el("small", { text: (Math.abs(q) < 0.5 ? "Igual que " : (q > 0 ? "▲ " : "▼ ") + n0(Math.abs(q)) + " % contra ") + t }); };
        return el("div", { class: "cd-dato" }, [el("span", { text: rot }), el("b", { text: v }), c(ant, L.mesTxt(L.mover(S.mes, -1), true)), c(anio, L.mesTxt(L.mover(S.mes, -12), true))]);
    }
    /* Barras de un reparto: cuántos y qué parte de los que tienen el dato. «Sin dato» va aparte, en gris. */
    function reparto(o, nombres, colores) {
        var ks = Object.keys(nombres).filter(function (k) { return o[k] && o[k].clientes; }), sin = function (k) { return k === "?" || k === "sd"; };
        var tot = ks.reduce(function (a, k) { return a + (sin(k) ? 0 : o[k].clientes); }, 0), max = Math.max.apply(null, ks.map(function (k) { return o[k].clientes; }).concat(1));
        if (!ks.length) return el("p", { class: "op-muted", text: "No hay compras con estos filtros." });
        return el("ul", { class: "mi-barras" }, ks.map(function (k) {
            return el("li", {}, [el("span", { text: nombres[k] }), el("i", { "aria-hidden": "true" }, [el("em", { style: "width:" + (o[k].clientes / max * 100) + "%;background:" + (sin(k) ? "var(--mi-sd)" : colores[k] || "var(--mi-1)") })]), el("b", { text: n0(o[k].clientes) }), el("small", { text: sin(k) ? "" : por(L.parte(o[k].clientes, tot)) })]);
        }));
    }
    /* Edad × género: más intenso = más clientes. */
    function cruce(c) {
        var o = {}, max = 1; c.forEach(function (x) { var k = x[2] + "|" + x[1]; o[k] = (o[k] || 0) + x[4]; if (x[2] !== "sd" && x[1] !== "?") max = Math.max(max, o[k]); });
        var es = Object.keys(L.EDAD).filter(function (e) { return e !== "sd"; });
        return el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla mi-cruce" }, [el("thead", {}, [el("tr", {}, ["Edad", "Mujeres", "Hombres"].map(function (t) { return el("th", { scope: "col", text: t }); }))]),
            el("tbody", {}, es.map(function (e) { return el("tr", {}, [el("th", { scope: "row", text: L.EDAD[e] })].concat(["F", "M"].map(function (g) { var v = o[e + "|" + g] || 0; return el("td", {}, [el("i", { "aria-hidden": "true", style: "opacity:" + (v / max * 0.55).toFixed(2) }), el("b", { text: n0(v) })]); }))); }))])]);
    }
    function vMes() {
        var c = celdas(S.mes), r = L.sumar(c), ds = D.meses[S.mes], a = D.meses[L.mover(S.mes, -1)], y = D.meses[L.mover(S.mes, -12)], A = a && L.sumar(L.filtrar(a.c, f())), Y = y && L.sumar(L.filtrar(y.c, f()));
        var m = function (k) { return L.MEDIDA[k].de(r, ds && ds.rep); }, lec = L.lecturas(D, S.mes, f(), plata), sg = L.grupos(c, "sexo"), ed = L.grupos(c, "edad"), hayS = r.F + r.M > 0, hayE = Object.keys(ed).some(function (k) { return k !== "sd"; });
        var sinS = (sg["?"] || {}).clientes || 0, sinE = (ed.sd || {}).clientes || 0;
        return [
            enCurso(S.mes) ? el("p", { class: "op-msg is-warn", text: "Este mes todavía no terminó: va hasta el " + CRMD.fecha(D.hoy) + " y no se compara con otros." }) : null,
            el("div", { class: "cd-datos" }, [dato("Clientes que compraron", n0(r.clientes), "clientes", r, A, Y), dato("Vendido en membresías", plata(r.monto), "monto", r, A, Y), dato("Gasto por compra", val("compra", m("compra")), "compra", r, A, Y), dato("Clientes nuevos", val("nuevos", m("nuevos")), "nuevos", r, A, Y),
                el("div", { class: "cd-dato" }, [el("span", { text: "Volvieron a comprar" }), el("b", { text: por(m("recompra")) }), el("small", { text: ds && ds.rep ? "En los 100 días siguientes" : "Se sabe 100 días después" })])]),
            lec.length ? tarjeta("Lo que dice este mes", [el("ul", { class: "mi-lec" }, lec.map(function (t) { return el("li", { text: t }); }))]) : null,
            el("div", { class: "mi-dos" }, [
                tarjeta("Género", [hayS ? reparto(sg, L.SEXO, { F: "var(--mi-2)", M: "var(--mi-1)" }) : el("p", { class: "op-msg is-warn", text: "Sin dato: las fichas del sistema no tienen el género bien cargado." })], hayS && sinS ? "Los porcentajes son sobre quienes tienen el dato. A " + n0(sinS) + " les falta en su ficha." : ""),
                tarjeta("Edad", [hayE ? reparto(ed, L.EDAD, {}) : el("p", { class: "op-msg is-warn", text: "Sin dato: las fichas del sistema no tienen la fecha de nacimiento." })], hayE && sinE ? "Edad que tenían ese mes. A " + n0(sinE) + " les falta la fecha de nacimiento." : ""),
                hayS && hayE ? tarjeta("Edad y género juntos", [cruce(c)], "Más color, más clientes.") : null,
                tarjeta("¿Son nuevos o ya eran clientes?", [r["?"] ? el("p", { class: "op-msg is-warn", text: "Se está terminando de traer la historia. Cuando esté completa, aparece acá." }) : reparto(L.grupos(c, "tipo"), L.TIPO, {})])])];
    }
    function columnas(ms, vals, k) {
        var max = Math.max.apply(null, vals.map(function (v) { return v || 0; }).concat(0)) || 1, lee = el("p", { class: "mi-lee", "aria-live": "polite" });
        var decir = function (i) { lee.textContent = L.mesTxt(ms[i]) + ": " + val(k, vals[i]) + (enCurso(ms[i]) ? " (en curso)" : ""); };
        var g = el("div", { class: "mi-cols" + (ms.length <= 13 ? " is-corta" : "") }, ms.map(function (m, i) {
            var b = el("button", { type: "button", "aria-label": L.mesTxt(m) + ": " + val(k, vals[i]) + ". Ver ese mes", onclick: function () { S.mes = m; S.tab = "mes"; pintar(); }, onmouseenter: function () { decir(i); }, onfocus: function () { decir(i); } }, [el("i", { class: enCurso(m) ? "is-curso" : "", style: "height:" + ((vals[i] || 0) / max * 100) + "%" })]);
            return el("div", {}, [b, el("span", { text: ms.length <= 13 || i % 6 === 0 ? L.mesTxt(m, true) : "" })]);
        }));
        decir(ms.length - 1); return [lee, el("div", { class: "op-scroll" }, [g]), el("p", { class: "op-muted", text: "Tocá una columna para abrir ese mes." })];
    }
    function vMeses() {
        var ms = meses().slice(-S.rango), k = S.medida, M = L.MEDIDA[k], NOM = { sexo: L.SEXO, edad: L.EDAD, tipo: L.TIPO }[S.por];
        var g = ms.map(function (m) { return L.grupos(celdas(m), S.por); }), ks = NOM ? Object.keys(NOM) : null;
        if (!ks) { var u = {}; g.forEach(function (x) { Object.keys(x).forEach(function (s) { u[s] = (u[s] || 0) + x[s].clientes; }); }); ks = Object.keys(u).sort(function (a, b) { return u[b] - u[a]; }); }
        ks = ks.filter(function (x) { return g.some(function (y) { return y[x] && y[x].clientes; }); });
        var tot = ms.map(function (m) { return M.de(L.sumar(celdas(m)), D.meses[m].rep); }), inv = ms.map(function (m, i) { return i; }).reverse();
        var MED = Object.keys(L.MEDIDA).map(function (x) { return [x, L.MEDIDA[x].n]; });
        return [el("div", { class: "mi-filtros" }, [elegir("mi-med", "Qué mirar", MED, "medida"), elegir("mi-por", "Separar la tabla por", [["sexo", "Género"], ["edad", "Edad"], ["sucursal", "Sucursal"], ["tipo", "Nuevos y viejos"]], "por")]),
            tarjeta(M.n + ", mes a mes", columnas(ms, tot, k)),
            tarjeta("La misma medida, separada", [tabla(["Mes", "Total"].concat(ks.map(function (x) { return NOM ? NOM[x] : x; })), inv.map(function (i) { return [L.mesTxt(ms[i], true) + (enCurso(ms[i]) ? " *" : ""), val(k, tot[i])].concat(ks.map(function (x) { return g[i][x] ? val(k, M.de(g[i][x], D.meses[ms[i]].rep)) : "—"; })); }), M.n)], enCurso(ms[ms.length - 1]) ? "* Mes en curso, todavía incompleto." : "")];
    }
    function vSucursal() {
        var x = { sexo: S.sexo, edad: S.edad }, c = celdas(S.mes, x), o = L.grupos(c, "sucursal"), a = L.mover(S.mes, -1), b = D.meses[a] ? L.grupos(celdas(a, x), "sucursal") : {}, y = L.mover(S.mes, -12), z = D.meses[y] ? L.grupos(celdas(y, x), "sucursal") : {};
        var ks = Object.keys(o).sort(function (p, q) { return o[q].clientes - o[p].clientes; }), cur = enCurso(S.mes);
        var dif = function (n, v) { var q = cur || !v ? null : L.cambio(n, v.clientes); return q == null ? "—" : Math.abs(q) < 0.5 ? "0 %" : (q > 0 ? "+" : "−") + n0(Math.abs(q)) + " %"; };
        var filas = ks.map(function (s) {
            var r = o[s], e = L.grupos(c.filter(function (q) { return q[0] === s; }), "edad"), ma = L.mayor(e, "sd");
            return [s, n0(r.clientes), dif(r.clientes, b[s]), dif(r.clientes, z[s]), por(L.parte(r.F, r.F + r.M)), ma ? L.EDAD[ma] : "—", r["?"] ? "—" : n0(r.N), r["?"] ? "—" : n0(r.V), plata(r.monto), r.ventas ? plata(r.monto / r.ventas) : "—"];
        });
        return [tarjeta("Sucursales en " + L.mesTxt(S.mes), [filas.length ? tabla(["Sucursal", "Clientes", "Contra mes anterior", "Contra hace un año", "Mujeres", "Edad más común", "Nuevos", "Volvieron", "Vendido", "Por compra"], filas, "Sucursales") : el("p", { class: "op-muted", text: "No hay compras con estos filtros." })], "Cada cliente cuenta en la sucursal de su última compra del mes. Mujeres y edad, sobre quienes tienen el dato.")];
    }
    function vPlanes() {
        var d = PL[S.mes]; if (!d) { traerPlanes(S.mes); return [el("p", { class: "op-msg", text: "Cargando los planes…" })]; }
        if (d.error) return [el("p", { class: "op-msg is-bad", text: d.error })];
        var l = L.planes(d.p, f()), tot = l.reduce(function (a, x) { return a + x.ventas; }, 0);
        return [tarjeta("Planes más comprados en " + L.mesTxt(S.mes), [l.length ? tabla(["Plan", "Compras", "Parte del total", "Mujeres", "Vendido", "Por compra"], l.slice(0, 40).map(function (x) { return [x.plan, n0(x.ventas), por(L.parte(x.ventas, tot)), por(L.parte(x.F, x.F + x.M)), plata(x.monto), x.ventas ? plata(x.monto / x.ventas) : "—"]; }), "Planes") : el("p", { class: "op-muted", text: "No hay compras con estos filtros." })], l.length > 40 ? "Los 40 más comprados de " + l.length + "." : "")];
    }
    function traerPlanes(m) { CRMD.pedir("mercado", { mes: m }).then(function (r) { PL[m] = r; }, function (e) { PL[m] = { error: e.message }; }).then(function () { if (S.tab === "planes" && S.mes === m) pintar(); if (PL[m].error) delete PL[m]; }); }
    function vComo() {
        var t = ["Cuenta solo ventas de membresías con precio, sin bebidas, alquileres ni ventas anuladas.", "Cada cliente cuenta una vez por mes, aunque compre dos veces. Es quien compró ese mes, no quien entrenó: quien pagó varios meses juntos aparece en el mes en que pagó.",
            "Nuevo: su primera compra registrada. Sigue comprando: había comprado en los 120 días anteriores. Volvió: había pasado más tiempo. Quien tiene un plan largo (semestral, anual) puede figurar como que volvió.", "Volvieron a comprar: qué parte compró de nuevo en los 100 días siguientes. Por eso los últimos meses no lo muestran.",
            "Género y edad salen de la ficha del cliente en el sistema. Si falta, dice «sin dato»: nunca se adivina por el nombre.", "Se actualiza solo cuatro veces por día. Acá no hay nombres ni datos de ninguna persona, solo cantidades."];
        if (D.dudoso) t.splice(5, 0, "En este país todas las fichas dicen el mismo género: es un valor que se puso solo, así que no se usa. Para tenerlo, hay que cargar género y fecha de nacimiento al registrar a cada cliente.");
        return [tarjeta("Cómo se calcula", [el("ul", { class: "mi-lec" }, t.map(function (x) { return el("li", { text: x }); }))])];
    }
    function pintar() {
        var t = $("mi-tabs"), v = $("cd-vista"); t.textContent = ""; v.textContent = "";
        TABS.forEach(function (x) { t.appendChild(el("button", { type: "button", class: S.tab === x[0] ? "is-on" : "", "aria-pressed": S.tab === x[0] ? "true" : "false", text: x[1], onclick: function () { S.tab = x[0]; pintar(); } })); });
        (S.tab === "como" ? vComo() : [filtros()].concat(S.tab === "meses" ? vMeses() : S.tab === "sucursal" ? vSucursal() : S.tab === "planes" ? vPlanes() : vMes())).forEach(function (x) { if (x) v.appendChild(x); });
        avisar();
    }
    function avisar() {
        var a = [];
        if (D.faltan) a.push("Trayendo la historia: faltan " + D.faltan + (D.faltan === 1 ? " mes" : " meses") + ". Con esta página abierta va más rápido.");
        if (D.error) a.push("La última actualización quedó a medias: " + D.error);
        if (D.dudoso && !D.nacimiento) a.push("El sistema no tiene cargados el género ni la edad de los clientes: esa parte sale «sin dato».");
        msg(a.join(" ") || "Actualizado el " + new Date(D.al).toLocaleString("es-BO", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }), a.length ? "warn" : "");
    }
    function cargar() { return CRMD.pedir("mercado").then(function (r) { if (r.vacio) return false; D = r; PL = {}; var ms = meses(); if (!S.mes || ms.indexOf(S.mes) < 0) S.mes = L.cerrado(ms, D.hoy); pintar(); return true; }); }
    /* Sigue trayendo mientras falte historia; si un pedido no avanza, se detiene (la vuelta automática continúa después). */
    function seguir(antes) {
        return CRMD.pedir("mercado_traer").then(function (r) {
            return cargar().then(function (hay) { if (!hay) { msg("Todavía no hay ventas de membresías para estudiar.", "warn"); return; } if (r.faltan && !r.error && (antes == null || r.faltan < antes)) return seguir(r.faltan); });
        });
    }
    cargar().then(function (hay) { if (!hay) { msg("Primera vez: trayendo las ventas del sistema. Tarda alrededor de un minuto en mostrar los primeros meses…"); return seguir(null); } if (D.faltan) return seguir(D.faltan + 1); })
        .catch(function (e) { msg(e.message, "bad"); });
})();
