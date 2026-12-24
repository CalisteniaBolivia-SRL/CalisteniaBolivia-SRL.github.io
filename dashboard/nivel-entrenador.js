/* Nivel y ganancia del entrenador: la pirámide de cinco niveles con lo que paga la hora en cada uno, en cuál está, el
   velocímetro hacia el siguiente y qué le falta. Lo usan Embajadores (pestaña «Mi nivel y cuánto gano») y «Mi carrera».
   Solo dibuja: los cálculos están en carrera-logica.js y los montos por hora en la base (car_cfg/general, campo «hora»). */
(function () {
    "use strict";
    var C = window.CARRERA; if (!C) return;
    var SVG = "http://www.w3.org/2000/svg", COL = { rojo: "#E5736B", amarillo: "#D9AE5B", verde: "#6FBF95" };
    function el(t, a, h) {
        var e = document.createElement(t);
        Object.keys(a || {}).forEach(function (k) { if (k === "text") e.textContent = a[k]; else if (typeof a[k] === "function") e.addEventListener(k.slice(2), a[k]); else if (a[k] != null && a[k] !== false) e.setAttribute(k, a[k]); });
        (h || []).forEach(function (x) { if (x != null && x !== false) e.appendChild(typeof x === "string" ? document.createTextNode(x) : x); });
        return e;
    }
    function s(t, a) { var e = document.createElementNS(SVG, t); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); return e; }
    function plata(n) { return (window.CM_MONEDA || "Bs") + " " + Math.round(Number(n) || 0).toLocaleString("es-BO"); }
    function corto(n) { return String(n.nombre).split(" · ")[0]; }
    function met(id, v) { return v == null ? "—" : id === "crecimiento" ? (v > 0 ? "+" : "") + v + " %" : String(v).replace(".", ","); }

    function punto(r, p) { var a = Math.PI * (1 - p / 100); return [(100 + r * Math.cos(a)).toFixed(2), (100 - r * Math.sin(a)).toFixed(2)]; }
    function arco(p0, p1) { var a = punto(80, p0), b = punto(80, p1); return "M" + a.join(" ") + " A80 80 0 0 1 " + b.join(" "); }
    function zona(v) { return v < 50 ? "rojo" : v < 100 ? "amarillo" : "verde"; }
    function velocimetro(v, etiqueta) {
        var g = s("svg", { viewBox: "0 0 200 134", role: "img", "aria-label": etiqueta + ": " + (v == null ? "sin dato" : v + " de 100") });
        g.appendChild(s("path", { d: arco(0, 100), class: "pista", "stroke-width": 16, fill: "none" }));
        if (v) g.appendChild(s("path", { d: arco(0, v), stroke: COL[zona(v)], "stroke-width": 16, fill: "none" }));
        if (v != null) { var p = punto(64, v); g.appendChild(s("line", { x1: 100, y1: 100, x2: p[0], y2: p[1], class: "aguja", "stroke-width": 4 })); }
        g.appendChild(s("circle", { cx: 100, cy: 100, r: 7, class: "eje" }));
        var t = s("text", { x: 100, y: 131, "text-anchor": "middle", class: "num", "font-size": 24 }); t.textContent = v == null ? "—" : v; g.appendChild(t);
        return g;
    }

    /* d: { persona (o null si todavía no lo ubicaron), cfg, sinDatos (texto), embajador (ganado este mes con su código), enlaces: [{texto, href | alTocar}] } */
    function armar(d) {
        var T = C.tableroEntrenador(d.persona, d.cfg), n = T.nivel, sig = T.siguiente, caja = el("section", { class: "ne", "aria-label": "Tu nivel y cuánto ganás" });
        var hay = T.hora != null;
        caja.appendChild(el("div", { class: "ne-cab" }, [
            el("div", {}, [el("span", { class: "ne-lbl", text: "Tu nivel" }), el("h2", { text: corto(n) }),
                hay ? el("b", { class: "ne-num" }, [plata(T.hora), el("small", { text: " por hora" })]) : el("p", { text: "Dirección todavía no cargó el pago por hora de cada nivel." }),
                !d.persona ? el("p", { text: "Todos arrancan en la base. Cuando RRHH te ubique, acá aparecen tu nivel y tus números." }) : T.enMejora ? el("p", { text: "Estás en plan de mejora: cumpliéndolo volvés a la base y a subir." }) : null,
                sig && T.horaSiguiente != null && hay && T.horaSiguiente > T.hora ? el("span", { class: "ne-sube", text: "Si subís a " + corto(sig) + ": " + plata(T.horaSiguiente) + " por hora (+" + plata(T.horaSiguiente - T.hora) + ")" }) : !sig ? el("span", { class: "ne-sube", text: "Estás en el nivel más alto." }) : null]),
            el("div", { class: "ne-vel" }, [velocimetro(sig ? T.puntaje : d.persona ? 100 : null, "Puntaje"), el("span", { class: "ne-lbl", text: sig ? "Tu puntaje para " + corto(sig) : "Tu puntaje" })])
        ]));

        var pir = el("div", { class: "ne-pir" }), det = el("div", { "aria-live": "polite" }), botones = {};
        T.escalera.forEach(function (x, i) {
            var b = el("button", { type: "button", class: "ne-esc is-" + x.estado, style: "width:" + (52 + i * 12) + "%", onclick: function () { ver(x.id); } }, [
                el("span", {}, [corto(x.nivel), el("small", { text: x.estado === "actual" ? "Estás acá" : x.estado === "logrado" ? "Superado" : x.estado === "sigue" ? "Tu próximo nivel" : "" })]), x.hora != null ? el("b", { text: plata(x.hora) }) : null]);
            botones[x.id] = b; pir.appendChild(b);
        });
        caja.appendChild(el("div", {}, [el("span", { class: "ne-lbl", style: "margin-bottom:10px", text: "Los cinco niveles · pago al mes por cada hora fija diaria · tocá uno para ver qué pide" }), pir]));
        function ver(id) {
            Object.keys(botones).forEach(function (k) { botones[k].setAttribute("aria-pressed", k === id ? "true" : "false"); });
            var x = T.escalera.filter(function (e) { return e.id === id; })[0], pide = C.puntaje(T.valor, d.cfg, id);
            det.textContent = "";
            var izq = el("div", {}, [el("h3", { text: "Qué pide " + corto(x.nivel) })]);
            if (pide.indicadores.length) {
                izq.appendChild(el("span", { class: "ne-lbl", style: "margin-top:6px", text: "Tus números · últimos 90 días" }));
                pide.indicadores.forEach(function (m) {
                    izq.appendChild(el("div", { class: "ne-ind" + (m.ok ? " is-ok" : "") }, [el("span", { text: m.nombre }), el("b", { text: (m.ok ? "✓ " : "") + met(m.id, m.valor) + " de " + met(m.id, m.meta) }), el("i", {}, [el("s", { style: "width:" + (m.puntos || 0) + "%" })])]));
                });
                if (!T.valor) izq.appendChild(el("p", { text: d.sinDatos || "Tus números aparecen cuando RRHH o Dirección abren el diamante." }));
            }
            var req = x.nivel.requisitos || [];
            if (req.length) { izq.appendChild(el("span", { class: "ne-lbl", style: "margin-top:8px", text: "Además · lo confirma tu supervisor" })); izq.appendChild(el("ul", {}, req.map(function (t) { return el("li", { text: t }); }))); }
            if (!req.length && !pide.indicadores.length) izq.appendChild(el("p", { text: "Es el punto de partida de todos." }));
            det.appendChild(el("div", { class: "ne-dos" }, [izq, el("div", {}, [el("h3", { text: "Qué te da" }), el("ul", {}, (x.hora != null ? [plata(x.hora) + " por hora"] : []).concat((x.nivel.beneficios || []).filter(function (t) { return !/^pago por nivel$/i.test(t); })).map(function (t) { return el("li", { text: t }); }))])]));
        }
        caja.appendChild(det); ver(sig ? sig.id : n.id);

        if (hay) {
            var h = el("input", { type: "range", min: "1", max: "10", value: "4", "aria-label": "Horas fijas por día" }), o = el("output"), tot = el("b", { class: "ne-num" }), sub = el("p"), extra = Number(d.embajador) || 0;
            var calc = function () {
                var k = Number(h.value); o.textContent = k + (k === 1 ? " hora" : " horas"); tot.textContent = plata(k * T.hora + extra);
                sub.textContent = k + " × " + plata(T.hora) + (extra ? " + " + plata(extra) + " de tu código de embajador" : "") + (T.horaSiguiente > T.hora ? ". Con las mismas horas en " + corto(sig) + ": " + plata(k * T.horaSiguiente + extra) + "." : ".");
            };
            h.addEventListener("input", calc);
            caja.appendChild(el("div", { class: "ne-cta" }, [el("div", {}, [el("span", { class: "ne-lbl", text: "Hacé tu cuenta" }), el("label", {}, ["Horas fijas que das por día", o, h]), sub]), el("div", {}, [el("span", { class: "ne-lbl", text: "Al mes" }), tot])]));
            calc();
        }
        if ((d.enlaces || []).length) caja.appendChild(el("div", {}, [el("span", { class: "ne-lbl", style: "margin-bottom:8px", text: "Sumá más, además de tus horas" }), el("div", { class: "ne-mas" }, d.enlaces.map(function (x) {
            return x.href ? el("a", { class: "op-btn", href: x.href, text: x.texto }) : el("button", { type: "button", class: "op-btn", text: x.texto, onclick: x.alTocar });
        }))]));
        return caja;
    }
    /* Persona inventada para mostrar la pantalla. */
    var EJEMPLO = { id: "ejemplo", nombre: "Entrenador Ejemplo", cargo: "Entrenador", nivel: "profesional", num: { tipo: "entrenador", alumnos: 268, promedio: 10.5, crecimiento: -2 } };
    window.NIVEL_ENT = { armar: armar, EJEMPLO: EJEMPLO };
})();
