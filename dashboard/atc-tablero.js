/* Tablero de la ejecutiva comercial (ATC): lo que lleva ganado, de dónde sale, el bono de su sucursal y sus últimas ventas.
   Lo usan «Mi lista» (mi-lista.js), «Ver una lista» del Jefe de ATC y la presentación atc-como-gano.html. Solo dibuja: la
   regla y los cálculos están en atc-regla.js. */
(function () {
    "use strict";
    var R = window.ATC_regla; if (!R) return;
    function el(t, a, h) {
        var e = document.createElement(t);
        Object.keys(a || {}).forEach(function (k) { if (k === "text") e.textContent = a[k]; else if (a[k] != null && a[k] !== false) e.setAttribute(k === "class" ? "class" : k, a[k]); });
        (h || []).forEach(function (x) { if (x != null && x !== false) e.appendChild(typeof x === "string" ? document.createTextNode(x) : x); });
        return e;
    }
    var bs = function (n) { return (window.CM_MONEDA || "Bs") + " " + Math.round(Number(n) || 0).toLocaleString("es-BO"); };
    var MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    function dia(f) { var p = String(f).slice(0, 10).split("-"); return Number(p[2]) + " de " + MES[Number(p[1]) - 1]; }
    function cuando(f, hoy) { return String(f).slice(0, 10) === hoy ? (String(f).slice(11, 16) || "Hoy") : dia(f); }
    function nombre(s) { return String(s || "").trim().toLowerCase().replace(/(^|\s)\S/g, function (x) { return x.toUpperCase(); }); }
    var ultimo = {};
    /* El monto sube contando cuando entra una venta. */
    function contar(nodo, hasta, clave) {
        var de = ultimo[clave] == null ? hasta : ultimo[clave]; ultimo[clave] = hasta; nodo.textContent = bs(hasta);
        if (hasta <= de || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
        var t0 = null; nodo.classList.add("is-sube");
        (function paso(t) { t0 = t0 || t; var k = Math.min(1, (t - t0) / 1200); nodo.textContent = bs(de + (hasta - de) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(paso); else setTimeout(function () { nodo.classList.remove("is-sube"); }, 900); })(performance.now());
    }
    function tarifas(r) {
        return el("div", { class: "at-tar" }, [["renovacion", "Renueva a tiempo"], ["nuevo", "Cliente nuevo"], ["recuperado", "Vuelve un antiguo"], ["bono", "Bono de sucursal"]].map(function (x) {
            return el("div", { class: "at-tar-i is-" + x[0] }, [el("b", { text: "+" + bs(r[x[0]]) }), el("span", { text: x[1] })]);
        }));
    }

    /* La barra: lo logrado y una marca blanca donde convendría ir hoy. */
    function barra(b) {
        return el("span", { class: "at-barra is-bono", role: "progressbar", "aria-label": "Avance del bono", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(b.pct || 0) },
            [el("i", { style: "width:" + (b.pct || 0) + "%" }), b.estado === "gano" || b.estado === "calculando" ? null : el("em", { style: "left:" + Math.min(99, b.ideal) + "%", title: "Por dónde convendría ir hoy: " + b.ideal + "%" })]);
    }
    /* Bono de sucursal: cuánto lleva logrado, si va a buen ritmo y cuántas ventas faltan. b: ATC_regla.ritmoBono */
    function bono(b, r) {
        var gano = b.estado === "gano", dias = b.quedan === 1 ? "hoy es el último día" : "quedan " + b.quedan + " días";
        var frase = gano ? "¡Bono ganado! Ya está sumado en tu ganancia." : b.estado === "calculando" ? "Todavía no hay datos de tu sucursal en este período. Aparece cuando se lean las ventas de caja."
            : b.estado === "casi" ? "¡Ya casi! Un último empujón y el bono es tuyo." : b.estado === "bien" ? "¡Van a buen ritmo! Sigan así y llegan al bono." : "Hay que acelerar: hoy convendría ir en " + b.ideal + "%. Se puede, " + dias + ".";
        return el("div", { class: "at-bono is-" + b.estado }, [
            el("div", { class: "at-bono-c" }, [el("b", { class: "at-bono-p", text: b.pct == null ? "—" : b.pct + "%" }),
                el("div", { class: "at-bono-t" }, [el("b", { text: gano ? "Bono de sucursal: ¡ganado!" : "Logrado para ganar el bono de " + bs(r.bono) }), el("span", { text: frase })])]),
            barra(b),
            el("div", { class: "at-bono-e", "aria-hidden": "true" }, [el("span", { text: "0%" }), el("span", { text: "100% = +" + bs(r.bono) })]),
            b.faltan ? el("p", { class: "at-bono-f" }, ["Faltan unas ", el("b", { text: b.faltan + (b.faltan === 1 ? " venta" : " ventas") }), " de toda la sucursal: ", el("b", { text: b.porDia + " por día" }), " hasta el corte."]) : null,
            el("small", { text: (gano ? "" : "Todavía no está ganado: se suma solo al llegar al 100%. ") + "La meta es el promedio mensual de tu sucursal en los últimos 12 meses; no compite con las otras." + (gano || b.pct == null ? "" : " La marca en la barra es por dónde convendría ir hoy.") })]);
    }
    /* Todas las sucursales, de la que va mejor a la que va peor (Jefe de ATC y Dirección). */
    function bonoSucursales(avance, per, hoy) {
        var av = avance && avance.desde === per.desde ? avance.sucursales || {} : {}, fal = (avance && avance.faltan) || {}, ks = Object.keys(av).sort(function (a, b) { return av[b] - av[a]; });
        if (!ks.length) return null;
        return el("div", { class: "at at-sucs" }, ks.map(function (k) {
            var gano = fal[k] === 0 || av[k] > 100, b = R.ritmoBono(av[k], fal[k], per, hoy, gano);
            return el("div", { class: "at-suc at-bono is-" + b.estado }, [el("b", { text: nombre(k) }), barra(b), el("b", { class: "at-suc-p", text: b.pct + "%" }),
                el("small", { text: gano ? "Bono ganado" : b.faltan ? "faltan unas " + b.faltan + (b.faltan === 1 ? " venta" : " ventas") + " · " + b.porDia + " por día" : "" })]);
        }));
    }

    /* d: { yo, comisiones, periodo, hoy, avance {desde, sucursales}, fijo (honorario mensual, 0 = no se muestra), porConfirmar, recuperables, soloVer, ejemplo } */
    function armar(d) {
        var r = d.regla || R.regla(), nueva = R.rige(d.periodo.desde, r), viene = !nueva && !!r.desde, s = R.resumen(d.comisiones, d.periodo, d.hoy);
        var sucs = (d.yo.sucursales || []).map(nombre), ini = nombre(d.yo.nombre).split(" ").slice(0, 2).map(function (x) { return x.charAt(0); }).join("");
        var monto = el("b", { class: "at-monto" }); var fijo = Number(d.fijo) || 0; contar(monto, fijo + s.total, d.yo.key || "x");
        var caja = el("section", { class: "at", "aria-label": "Tu tablero de ventas" }, [
            el("div", { class: "at-cab" }, [el("span", { class: "at-avatar", "aria-hidden": "true", text: ini }),
                el("div", { class: "at-quien" }, [el("span", { class: "at-cargo", text: "Ejecutiva/o Comercial" }), el("b", { text: nombre(d.yo.nombre) }), el("span", { text: sucs.length ? "Sucursal " + sucs.join(", ") : "Sin sucursal asignada" })]),
                el("div", { class: "at-corte" }, [el("span", { text: "Corte del período" }), el("b", { text: dia(d.periodo.hasta) }), el("span", { text: s.faltan === 0 ? "cierra hoy" : s.faltan === 1 ? "falta 1 día" : "faltan " + s.faltan + " días" })])]),
            el("div", { class: "at-grande" }, [
                el("div", {}, [el("span", { class: "at-lbl", text: fijo ? "Ganancia de este período" : d.soloVer ? "Comisión que lleva generada" : "Comisión que llevás generada" }), monto,
                    el("span", { class: "at-sub", text: s.ventas + (s.ventas === 1 ? " venta cerrada" : " ventas cerradas") + (s.ritmo ? " · a este ritmo cierra en " + bs(fijo + s.ritmo) : "") })]),
                el("div", { class: "at-hoy" + (s.ventasHoy ? " is-on" : "") }, [el("span", { class: "at-lbl", text: "Hoy" }), el("b", { text: "+" + bs(s.hoy) }), el("span", { class: "at-sub", text: s.ventasHoy + (s.ventasHoy === 1 ? " venta" : " ventas") })])])
        ]);
        if (fijo) caja.appendChild(el("div", { class: "at-suma" }, [el("div", {}, [el("span", { text: "Honorario fijo por prestación de servicios" }), el("b", { text: bs(fijo) })]), el("div", {}, [el("span", { text: "Comisiones y bono" }), el("b", { class: "at-mas", text: "+" + bs(s.total) })])]));
        if (nueva) {
            caja.appendChild(el("div", { class: "at-tipos" }, [["renovacion", "Renovaciones"], ["nuevo", "Clientes nuevos"], ["recuperado", "Recuperados"]].map(function (x) {
                return el("div", { class: "at-tipo is-" + x[0] }, [el("span", { text: x[1] }), el("b", { text: String(s.por[x[0]].n) }), el("small", { text: bs(s.por[x[0]].total) + " · " + bs(r[x[0]]) + " cada venta" })]);
            })));
            var hay = d.avance && d.avance.desde === d.periodo.desde ? d.avance : {}, av = hay.sucursales || {}, fal = hay.faltan || {}, mejor = null;
            (d.yo.sucursales || []).forEach(function (x) { var k = R.norm(x); if (av[k] != null && (mejor == null || av[k] > av[mejor])) mejor = k; });
            caja.appendChild(bono(R.ritmoBono(mejor == null ? null : av[mejor], mejor == null ? null : fal[mejor], d.periodo, d.hoy, s.por.bono.n > 0), r));
        } else if (viene) {
            caja.appendChild(el("div", { class: "at-viene" }, [el("b", { text: "Desde el " + dia(r.desde) + " ganás por cada venta que cobres en tu caja" }), tarifas(r)]));
        } else caja.appendChild(el("p", { class: "at-nota", text: "Ganás " + bs(window.CM_COMISION) + " por cada cliente que compra dentro de los 15 días de tu contacto." }));
        if (s.ultimas.length) caja.appendChild(el("div", { class: "at-ult" }, [el("span", { class: "at-lbl", text: "Últimas ventas" })].concat(s.ultimas.slice(0, 5).map(function (c) {
            return el("div", { class: "at-fila" }, [el("time", { text: cuando(c.fecha_venta, d.hoy) }), el("span", { class: "at-cli" }, [el("b", { text: c.tipo === "bono" ? "Bono de sucursal" : nombre(c.cliente) || "Cliente" }), el("small", { text: c.paquete || "" })]),
                c.tipo && c.tipo !== "bono" ? el("span", { class: "at-chip is-" + c.tipo, text: R.TIPOS[c.tipo] }) : el("span"), el("b", { class: "at-mas", text: "+" + bs(c.comision) })]);
        }))));
        var pie = [];
        if (d.porConfirmar) pie.push(d.porConfirmar + (d.porConfirmar === 1 ? " venta reportada espera" : " ventas reportadas esperan") + " el cobro en caja.");
        if (d.pendientes && !d.soloVer) pie.push("Tenés " + d.pendientes + (d.pendientes === 1 ? " cliente" : " clientes") + " por contactar" + (nueva ? ": cada antiguo que vuelve suma " + bs(r.recuperado) + "." : "."));
        caja.appendChild(el("div", { class: "at-pie" }, [el("span", { text: pie.join(" ") }), d.ejemplo ? null : el("a", { href: "atc-como-gano.html" + (window.CM_PAIS === "paraguay" ? "?pais=paraguay" : ""), text: "Cómo gano →" })]));
        return caja;
    }
    window.ATC_tablero = { armar: armar, bonoSucursales: bonoSucursales, tarifas: tarifas, bs: bs, dia: dia };
})();
