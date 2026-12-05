/* =====================================================================================================
   Escuela de ventas · pantalla. Bolivia y Paraguay usan lo mismo; cada país con sus precios.
   - Precios: en vivo si la persona tiene datos conectados; si no, la última lista guardada por la Jefa
     (com_config/catalogo_ventas, o py_com_config en Paraguay). Ningún precio vive en el código.
   - Práctica: se guarda en este equipo y, cuando la regla esté publicada, en com_escuela/<usuario>.
   ===================================================================================================== */
(function () {
    "use strict";
    var L = window.ESCUELA_LOGICA, C = window.ESCUELA, S = window.CM_USUARIO || {};
    var PY = window.CM_PAIS === "paraguay", JEFE = !!window.ESC_JEFE;
    var cat = [], ref = { diario: null, mensual: null }, elegido = {}, tab = "metodo", fam = "mensual", situacion = null, filtro = "";
    var quiz = { resp: [], listo: false };
    var $ = function (id) { return document.getElementById(id); };

    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) {
            var v = attrs[k]; if (v == null || v === false) return;
            if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.slice(0, 2) === "on") e[k] = v; else e.setAttribute(k, v === true ? "" : v);
        });
        (hijos || []).forEach(function (h) { if (h) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function plata(n) {
        if (n == null || !isFinite(n)) return null;
        if (PY) return "Gs " + Math.round(n).toLocaleString("es-PY");
        var r = Math.round(n * 100) / 100;
        return "Bs " + (r % 1 ? r.toFixed(2).replace(".", ",") : String(r));
    }
    function primerNombre(t) { t = String(t || "").trim().split(/\s+/)[0] || ""; return t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : ""; }
    function estado(t, clase) { var e = $("op-estado"); e.textContent = t || ""; e.className = "op-msg" + (clase ? " " + clase : ""); }

    /* Datos para rellenar las frases: cliente, vendedora y el producto elegido de la familia. */
    function datos(f) {
        var p = elegido[f] || L.deFamilia(cat, f).filter(function (x) { return x.caja; })[0] || L.deFamilia(cat, f)[0] || null;
        var d = { nombre: primerNombre($("es-cliente").value), atc: primerNombre(S.nombre) };
        if (ref.mensual) { d.mes = plata(ref.mensual.precio); }
        if (!p) { if (ref.mensual && ref.diario && ref.diario.precio > 0) d.pases = Math.ceil(ref.mensual.precio / ref.diario.precio); return d; }
        var c = L.cuentas(p, ref);
        d.plan = p.nombre; d.producto = p.nombre; d.precio = plata(p.precio);
        d.dia = plata(c.porDia); d.persona = plata(c.porPersona); d.ahorro = plata(c.ahorro); d.meses = c.meses;
        d.pases = c.pasesQueLoPagan || (ref.mensual && ref.diario && ref.diario.precio > 0 ? Math.ceil(ref.mensual.precio / ref.diario.precio) : null);
        return d;
    }
    function copiar(texto, boton) {
        function hecho() { var a = boton.textContent; boton.textContent = "Copiado"; boton.classList.add("is-ok"); setTimeout(function () { boton.textContent = a; boton.classList.remove("is-ok"); }, 1400); }
        if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(texto).then(hecho, function () {}); return; }
        var t = el("textarea", {}); t.value = texto; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); hecho(); } catch (e) {} t.remove();
    }
    /* Una frase lista para decir o mandar: texto con los datos puestos + Copiar (+ WhatsApp). */
    function frase(texto, f, conWa, ruta) { return editable(frase0(texto, f, conWa), ruta); }
    function frase0(texto, f, conWa) {
        var t = L.rellenar(texto, datos(f)), limpio = t.replace(/^«|»$/g, "");
        var b = el("button", { type: "button", class: "es-mini", text: "Copiar" }); b.onclick = function () { copiar(limpio, b); };
        return el("div", { class: "es-frase" }, [el("span", { text: t }), el("div", {}, [b,
            conWa ? el("a", { class: "es-mini", href: "https://wa.me/?text=" + encodeURIComponent(limpio), target: "_blank", rel: "noopener", text: "WhatsApp" }) : null])]);
    }
    /* ---------- Textos editables por la Jefa de ATC (com_config/escuela_textos; py_com_config en Paraguay) ---------- */
    var EDITA = !!window.ESC_EDITA, editando = false, abierto = null, textos = {}, ORIG = JSON.parse(JSON.stringify(C));
    /* "FAMILIAS.mensual.presentar", "OBJECIONES.3.responde", "REGLAS"… → dónde vive ese texto. */
    function lugar(raiz, ruta) {
        var ps = ruta.split("."), o = raiz;
        for (var i = 0; i < ps.length - 1 && o; i++) {
            var k = ps[i];
            o = Array.isArray(o) && !/^\d+$/.test(k) ? o.filter(function (x) { return x && x.id === k; })[0] : o[k];
        }
        return o ? { o: o, k: ps[ps.length - 1] } : null;
    }
    function valor(raiz, ruta) { var l = lugar(raiz, ruta); return l ? l.o[l.k] : undefined; }
    function poner(ruta, v) { var l = lugar(C, ruta); if (l && l.o[l.k] !== undefined && Array.isArray(l.o[l.k]) === Array.isArray(v)) l.o[l.k] = v; }
    function aplicarTextos() { Object.keys(textos).forEach(function (r) { poner(r, textos[r]); }); }
    function guardarTextos() {
        return window.CMFB.listo.then(function () { return col("com_config").doc("escuela_textos").set({ textos: textos, fecha: Date.now(), por: S.nombre || "" }); });
    }
    /* Envuelve un texto del manual: en modo edición le suma «Editar» y, al tocarlo, el cuadro para cambiarlo. */
    function editable(nodo, ruta) {
        if (!editando || !ruta) return nodo;
        var cambiado = textos[ruta] !== undefined;
        if (abierto !== ruta) {
            var b = el("button", { type: "button", class: "es-mini es-no-print", text: cambiado ? "Editar (cambiado)" : "Editar" });
            b.onclick = function () { abierto = ruta; pintar(); };
            return el("div", { class: "es-edit" }, [nodo, b]);
        }
        var act = valor(C, ruta), esLista = Array.isArray(act);
        var ta = el("textarea", { class: "es-area", rows: String(esLista ? Math.max(4, act.length + 1) : 4) }); ta.value = esLista ? act.join("\n") : String(act || "");
        var aviso = el("span", { class: "op-msg" });
        function cerrar() { abierto = null; pintar(); }
        function guardar(v) {
            var antes = textos[ruta];
            if (v === null) delete textos[ruta]; else textos[ruta] = v;
            aviso.textContent = "Guardando…";
            guardarTextos().then(function () { poner(ruta, v === null ? JSON.parse(JSON.stringify(valor(ORIG, ruta))) : v); cerrar(); },
                function () { if (antes === undefined) delete textos[ruta]; else textos[ruta] = antes; aviso.textContent = "No se pudo guardar. Solo la Jefa de ATC puede cambiar los textos."; aviso.className = "op-msg is-bad"; });
        }
        var bg = el("button", { type: "button", class: "op-btn is-fuerte", text: "Guardar" });
        bg.onclick = function () {
            var t = ta.value.replace(/\r/g, "").trim();
            if (!t) { aviso.textContent = "No puede quedar vacío."; aviso.className = "op-msg is-bad"; return; }
            if (t.length > 3000) { aviso.textContent = "Es muy largo (máximo 3000 letras)."; aviso.className = "op-msg is-bad"; return; }
            guardar(esLista ? t.split("\n").map(function (x) { return x.trim(); }).filter(Boolean) : t);
        };
        var bc = el("button", { type: "button", class: "op-btn", text: "Cancelar" }); bc.onclick = cerrar;
        var bo = cambiado ? el("button", { type: "button", class: "op-btn", text: "Volver al original" }) : null; if (bo) bo.onclick = function () { guardar(null); };
        return el("div", { class: "es-edit is-abierto" }, [ta,
            el("p", { class: "op-muted", text: (esLista ? "Un punto por renglón. " : "") + "Podés usar {nombre} (cliente), {atc} (vos), {plan}, {precio}, {dia} (precio por día), {pases}, {ahorro}, {mes}: se completan solos. No escribas precios a mano." }),
            el("div", { class: "es-fila" }, [bg, bc, bo, aviso])]);
    }

    function bloque(titulo, hijos) { return el("div", { class: "op-card es-card" }, [titulo ? el("h3", { text: titulo }) : null].concat(hijos)); }
    function lista(items, f, ruta) { return editable(el("ul", {}, items.map(function (t) { return el("li", { text: L.rellenar(t, datos(f)) }); })), ruta); }
    function parrafo(texto, ruta, f) { return editable(el("p", { text: f ? L.rellenar(texto, datos(f)) : texto }), ruta); }
    function titulo(t) { return el("h2", { class: "es-print-h", text: t }); }

    /* ---------- Método ---------- */
    function vMetodo() {
        var pasos = el("div", { class: "es-grid" }, C.METODO.map(function (m, i) {
            return el("div", { class: "op-card es-card" }, [el("h2", {}, [el("span", { class: "es-num", text: String(m.n) }), m.titulo]), parrafo(m.que, "METODO." + i + ".que"), frase(m.decir, "mensual", false, "METODO." + i + ".decir")]);
        }));
        return [titulo("El método: 6 pasos"), el("p", { class: "op-muted", text: "Toda venta sigue estos 6 pasos, en este orden. Si te saltás uno, el cliente dice «lo voy a pensar»." }), pasos,
            bloque("Reglas de oro", [lista(C.REGLAS, "mensual", "REGLAS")])];
    }

    /* ---------- Manual por producto ---------- */
    function tablaProductos(f) {
        var ps = L.deFamilia(cat, f);
        if (!ps.length) return el("p", { class: "op-muted", text: cat.length ? "Hoy no hay productos de este tipo cargados en el sistema. El precio se consulta en caja." : "La lista de precios todavía no está cargada. Consultá el precio en caja antes de decirlo." });
        var act = elegido[f] || ps.filter(function (x) { return x.caja; })[0] || ps[0];
        if (ps.every(function (p) { return p.tienda; })) return el("div", { class: "op-scroll" }, [el("table", { class: "es-tabla" }, [
            el("thead", {}, [el("tr", {}, [el("th", { text: "Producto" }), el("th", { class: "n", text: "Precio" })])]),
            el("tbody", {}, ps.slice().sort(function (a, b) { return a.nombre.localeCompare(b.nombre); }).map(function (p) {
                var tr = el("tr", { class: p === act && f !== "snacks" ? "is-on" : "" }, [el("td", { text: p.nombre }), el("td", { class: "n", text: plata(p.precio) })]);
                tr.onclick = function () { elegido[f] = p; pintar(); }; return tr;
            }))])]);
        return el("div", { class: "op-scroll" }, [el("table", { class: "es-tabla" }, [
            el("thead", {}, [el("tr", {}, [el("th", { text: "Producto" }), el("th", { class: "n", text: "Precio" }), el("th", { class: "n", text: "Por día" }), el("th", { text: "Cómo decirlo" })])]),
            el("tbody", {}, ps.map(function (p) {
                var c = L.cuentas(p, ref), dicho = [];
                if (c.porPersona) dicho.push(plata(c.porPersona) + " cada uno");
                if (c.pasesQueLoPagan && ref.diario && p.familia !== "pase") dicho.push("con " + c.pasesQueLoPagan + " pases de un día ya lo pagó");
                if (c.ahorro) dicho.push("ahorra " + plata(c.ahorro) + " contra pagar " + c.meses + " meses sueltos");
                var tr = el("tr", { class: p === act ? "is-on" : "", title: "Tocá para usar este producto en las frases" }, [
                    el("td", {}, [p.nombre, el("small", { text: (p.dias ? p.dias + (p.dias === 1 ? " día" : " días") : "") + (p.personas > 1 ? " · " + p.personas + " personas" : "") + (!p.caja ? " · no se vende en caja" : "") })]),
                    el("td", { class: "n", text: plata(p.precio) }), el("td", { class: "n", text: plata(c.porDia) || "—" }), el("td", { text: dicho.join(" · ") || "—" })]);
                tr.onclick = function () { elegido[f] = p; pintar(); };
                return tr;
            }))])]);
    }
    function fichaFamilia(F) {
        var f = F.id, R = "FAMILIAS." + f + ".";
        return [el("div", { class: "op-card es-card is-rojo" }, [el("h2", { text: F.titulo }), parrafo(F.objetivo, R + "objetivo"), editable(el("p", {}, [el("b", { text: "Para quién: " }), F.paraQuien]), R + "paraQuien"),
                F.regla ? editable(el("p", { class: "es-regla", text: F.regla }), R + "regla") : null]),
            bloque("Precios de hoy y cómo decirlos", [tablaProductos(f)]),
            bloque("1 · Preguntá antes de ofrecer", [lista(F.preguntas, f, R + "preguntas")]),
            bloque("2 · Presentalo así", [frase(F.presentar, f, false, R + "presentar")]),
            bloque("3 · Por qué le conviene", [lista(F.argumentos, f, R + "argumentos")]),
            bloque("4 · Si te dice que no", F.objeciones.map(function (o, i) { return el("div", { class: "es-obj" }, [editable(el("b", { text: "«" + o[0] + "»" }), R + "objeciones." + i + ".0"), frase(o[1], f, false, R + "objeciones." + i + ".1")]); })),
            bloque("5 · Cerrá", [frase(F.cierre, f, false, R + "cierre")]),
            bloque("6 · Sumá a la venta", [parrafo(F.sumar, R + "sumar", f)]),
            bloque("Mensaje de WhatsApp", [frase(F.whatsapp, f, true, R + "whatsapp")]),
            bloque("Errores que hacen perder la venta", [lista(F.errores, f, R + "errores")])];
    }
    function fichaSnacks() { return [el("div", { class: "op-card es-card is-rojo" }, [el("h2", { text: C.SNACKS.titulo }), el("p", { text: C.SNACKS.corto })]), bloque("Cómo se vende", [lista(C.SNACKS.puntos, "mensual", "SNACKS.puntos")]), bloque("Precios de hoy", [tablaProductos("snacks")])]; }
    function vManual() {
        var items = C.FAMILIAS.map(function (F) { return { id: F.id, titulo: F.titulo, corto: F.corto }; }).concat([{ id: "snacks", titulo: C.SNACKS.titulo, corto: C.SNACKS.corto }]);
        var menu = el("div", { class: "es-menu" }, items.map(function (i) {
            var n = L.deFamilia(cat, i.id).length;
            var b = el("button", { type: "button", class: i.id === fam ? "is-on" : "" }, [el("b", { text: i.titulo }), el("small", { text: i.corto + (n ? " · " + n + (n === 1 ? " producto" : " productos") : "") })]);
            b.onclick = function () { fam = i.id; pintar(); window.scrollTo(0, 0); }; return b;
        }));
        var F = C.FAMILIAS.filter(function (x) { return x.id === fam; })[0];
        return [el("div", { class: "es-dos" }, [menu, el("div", { class: "op", style: "padding:0;gap:12px" }, F ? fichaFamilia(F) : fichaSnacks())])];
    }

    /* ---------- ¿Qué le ofrezco? ---------- */
    function nombreFam(id) { var F = C.FAMILIAS.filter(function (x) { return x.id === id; })[0]; return F ? F.titulo : id; }
    function vOfrezco() {
        var out = [el("p", { class: "op-muted", text: "Elegí la situación del cliente y te digo qué ofrecerle primero y qué después." }),
            el("div", { class: "es-grid" }, C.SITUACIONES.map(function (s) {
                var b = el("button", { type: "button", class: "es-op" + (situacion === s.id ? " is-bien" : ""), text: s.texto }); b.onclick = function () { situacion = s.id; pintar(); }; return b;
            }))];
        var s = C.SITUACIONES.filter(function (x) { return x.id === situacion; })[0];
        if (s) {
            var ir = function (id) { var b = el("button", { type: "button", class: "op-btn", text: "Ver cómo venderlo" }); b.onclick = function () { fam = id; tab = "manual"; pintar(); window.scrollTo(0, 0); }; return b; };
            out.push(el("div", { class: "op-card es-card is-rojo" }, [el("h3", { text: "Ofrecé primero" }), el("h2", { text: nombreFam(s.familia) }), el("p", { text: s.consejo }), tablaProductos(s.familia), el("div", {}, [ir(s.familia)])]));
            if (s.luego) out.push(el("div", { class: "op-card es-card" }, [el("h3", { text: "Si no lo toma, o para sumar" }), el("h2", { text: nombreFam(s.luego) }), tablaProductos(s.luego), el("div", {}, [ir(s.luego)])]));
        }
        return out;
    }

    /* ---------- Objeciones ---------- */
    function vObjeciones() {
        var inp = el("input", { type: "search", class: "es-buscar es-no-print", placeholder: "Buscar: caro, pensar, tiempo…", value: filtro });
        inp.oninput = function () { filtro = inp.value; var c = $("es-obj-lista"); c.replaceWith(listaObj()); };
        function listaObj() {
            var q = L.norm(filtro);
            var v = C.OBJECIONES.filter(function (o) { return !q || L.norm(o.dice + " " + o.idea + " " + o.responde).indexOf(q) >= 0; });
            return el("div", { class: "es-grid", id: "es-obj-lista" }, v.length ? v.map(function (o) {
                var R = "OBJECIONES." + C.OBJECIONES.indexOf(o) + ".";
                return el("div", { class: "op-card es-card" }, [el("h2", { text: "«" + o.dice + "»" }), editable(el("p", {}, [el("b", { text: "La idea: " }), o.idea]), R + "idea"), frase(o.responde, "mensual", false, R + "responde"), editable(el("p", { class: "op-muted", text: L.rellenar(o.plan, datos("mensual")) }), R + "plan")]);
            }) : [el("p", { class: "op-vacio", text: "No hay una respuesta con esa palabra. Probá con otra." })]);
        }
        return [titulo("Respuestas a objeciones"), el("p", { class: "op-muted", text: "Una objeción no es un «no»: es una duda. Escuchá, dale la razón, respondé y volvé a cerrar." }), inp, listaObj()];
    }

    /* ---------- Mensajes ---------- */
    function vMensajes() {
        return [titulo("Mensajes de WhatsApp"), el("p", { class: "op-muted", text: "Escribí arriba el nombre del cliente y el mensaje sale listo. Copialo o abrilo en WhatsApp." }),
            el("div", { class: "es-grid" }, C.MENSAJES.map(function (m, i) { return el("div", { class: "op-card es-card" }, [el("h2", { text: m.titulo }), frase(m.texto, "mensual", true, "MENSAJES." + i + ".texto")]); }))];
    }

    /* ---------- Práctica ---------- */
    var CLAVE = "cm_escuela_" + (PY ? "py" : "bo") + "_" + (S.key_usuario || "yo");
    function leerProgreso() { try { return JSON.parse(localStorage.getItem(CLAVE) || "null") || {}; } catch (e) { return {}; } }
    function col(n) { return window.CMFB.util.db().collection((PY ? "py_" : "") + n); }
    function guardarProgreso(n) {
        var p = leerProgreso(), reg = { nombre: S.nombre || "", pct: n.pct, bien: n.bien, total: n.total, aprobado: n.aprobado, mejor: Math.max(n.pct, p.mejor || 0), intentos: (p.intentos || 0) + 1, fecha: Date.now() };
        try { localStorage.setItem(CLAVE, JSON.stringify(reg)); } catch (e) {}
        if (!window.CMFB) return;
        window.CMFB.listo.then(function () { var u = window.CMFB.usuarioKey(); if (u) return col("com_escuela").doc(u).set(reg); }).catch(function () {});
    }
    function vPractica() {
        var P = C.PRACTICA, prog = leerProgreso(), hechas = quiz.resp.filter(function (x) { return x != null; }).length;
        var out = [el("p", { class: "op-muted", text: "15 situaciones reales. Elegí qué harías. Con 80 % o más quedás certificada. Podés repetirla las veces que quieras." })];
        if (prog.intentos) out.push(el("p", { class: "op-msg " + (prog.mejor >= 80 ? "is-ok" : "is-warn"), text: "Tu mejor nota: " + prog.mejor + " % · " + prog.intentos + (prog.intentos === 1 ? " intento" : " intentos") + (prog.mejor >= 80 ? " · Certificada" : " · Te falta llegar a 80 %") }));
        if (quiz.listo) {
            var n = L.nota(quiz.resp, P);
            var otra = el("button", { type: "button", class: "op-btn is-fuerte", text: "Hacerla de nuevo" }); otra.onclick = function () { quiz = { resp: [], listo: false }; pintar(); window.scrollTo(0, 0); };
            out.push(el("div", { class: "op-card es-card is-rojo" }, [el("h3", { text: "Tu resultado" }), el("div", { class: "es-nota", text: n.pct + " %" }),
                el("p", { text: n.bien + " de " + n.total + " bien. " + (n.aprobado ? "¡Certificada! Ahora llevalo al mostrador." : "Todavía no. Repasá abajo las que fallaste y probá de nuevo.") }), el("div", {}, [otra])]));
        } else out.push(el("div", { class: "es-pista" }, [el("i", { style: "width:" + Math.round(hechas * 100 / P.length) + "%" })]));
        P.forEach(function (q, i) {
            var r = quiz.resp[i], resuelta = r != null;
            /* Las opciones salen en otro orden en cada intento: se aprueba sabiendo, no de memoria. */
            if (!quiz.orden) quiz.orden = [];
            if (!quiz.orden[i]) quiz.orden[i] = q.opciones.map(function (_, j) { return j; }).sort(function () { return Math.random() - .5; });
            out.push(el("div", { class: "op-card es-card" }, [el("h3", { text: "Caso " + (i + 1) + " de " + P.length }), el("p", { text: q.caso })].concat(quiz.orden[i].map(function (j) {
                var o = q.opciones[j];
                var b = el("button", { type: "button", class: "es-op" + (resuelta && j === q.correcta ? " is-bien" : resuelta && j === r ? " is-mal" : ""), text: o, disabled: resuelta });
                b.onclick = function () { quiz.resp[i] = j; var faltan = P.some(function (_, k) { return quiz.resp[k] == null; }); if (!faltan) { quiz.listo = true; guardarProgreso(L.nota(quiz.resp, P)); } pintar(); if (!faltan) window.scrollTo(0, 0); };
                return b;
            })).concat([resuelta ? el("p", { class: "op-msg " + (r === q.correcta ? "is-ok" : "is-bad"), text: (r === q.correcta ? "Bien. " : "No. ") + q.porque }) : null])));
        });
        return out;
    }

    /* ---------- Equipo (Jefe de ATC, Administración, Dirección) ---------- */
    var equipo = null;
    function vEquipo() {
        if (equipo == null) {
            equipo = "cargando";
            window.CMFB.listo.then(function () { return col("com_escuela").get(); }).then(function (q) { equipo = q.docs.map(function (d) { return d.data(); }); }, function () { equipo = "sin"; }).then(function () { if (tab === "equipo") pintar(); });
        }
        if (equipo === "cargando") return [el("p", { class: "op-muted", text: "Cargando…" })];
        if (equipo === "sin") return [el("p", { class: "op-msg is-warn", text: "El avance del equipo todavía no está activado (falta publicar un permiso de datos). Mientras tanto, cada ATC ve su nota en la pestaña Práctica." })];
        if (!equipo.length) return [el("p", { class: "op-vacio", text: "Todavía nadie hizo la práctica." })];
        equipo.sort(function (a, b) { return (b.mejor || 0) - (a.mejor || 0); });
        var cert = equipo.filter(function (x) { return x.mejor >= 80; }).length;
        return [el("p", { class: "op-muted", text: cert + " de " + equipo.length + " certificadas (80 % o más)." }),
            el("div", { class: "op-card" }, [el("div", { class: "op-scroll" }, [el("table", { class: "es-tabla" }, [
                el("thead", {}, [el("tr", {}, [el("th", { text: "ATC" }), el("th", { class: "n", text: "Mejor nota" }), el("th", { class: "n", text: "Última" }), el("th", { class: "n", text: "Intentos" }), el("th", { text: "Estado" }), el("th", { text: "Última vez" })])]),
                el("tbody", {}, equipo.map(function (x) {
                    return el("tr", {}, [el("td", { text: x.nombre || "—" }), el("td", { class: "n", text: (x.mejor || 0) + " %" }), el("td", { class: "n", text: (x.pct || 0) + " %" }), el("td", { class: "n", text: String(x.intentos || 0) }),
                        el("td", {}, [el("span", { class: "op-chip " + (x.mejor >= 80 ? "is-ok" : "is-warn"), text: x.mejor >= 80 ? "Certificada" : "En práctica" })]), el("td", { text: x.fecha ? new Date(x.fecha).toLocaleDateString("es") : "—" })]);
                }))])])])];
    }

    /* ---------- armado ---------- */
    var TABS = [["metodo", "Método", vMetodo], ["manual", "Manual por producto", vManual], ["ofrezco", "¿Qué le ofrezco?", vOfrezco], ["objeciones", "Objeciones", vObjeciones], ["mensajes", "Mensajes", vMensajes], ["practica", "Práctica", vPractica]]
        .concat(JEFE ? [["equipo", "Equipo", vEquipo]] : []);
    function pintar() {
        var nav = $("es-tabs"); nav.textContent = "";
        TABS.forEach(function (t) { var b = el("button", { type: "button", class: t[0] === tab ? "is-on" : "", text: t[1] }); b.onclick = function () { tab = t[0]; pintar(); }; nav.appendChild(b); });
        var c = $("es-cuerpo"); c.textContent = ""; c.className = "op"; c.style.padding = "0";
        TABS.filter(function (t) { return t[0] === tab; })[0][2]().forEach(function (n) { if (n) c.appendChild(n); });
    }
    /* Imprimir: el manual entero (método, todas las familias, objeciones y mensajes) en una sola tirada. */
    function imprimir() {
        var c = $("es-cuerpo"), antes = fam; c.textContent = ""; editando = false; abierto = null; botonEditar();
        vMetodo().forEach(function (n) { c.appendChild(n); });
        C.FAMILIAS.forEach(function (F) { fam = F.id; c.appendChild(titulo(F.titulo)); fichaFamilia(F).forEach(function (n) { if (n) c.appendChild(n); }); });
        c.appendChild(titulo(C.SNACKS.titulo)); fichaSnacks().forEach(function (n) { c.appendChild(n); });
        vObjeciones().concat(vMensajes()).forEach(function (n) { c.appendChild(n); });
        fam = antes; window.print(); setTimeout(pintar, 400);
    }

    /* ---------- precios ---------- */
    function usar(lista, origen, fecha) {
        cat = lista || []; ref = L.referencias(cat); elegido = {};
        var o = $("es-origen");
        o.textContent = !cat.length ? "" : origen === "vivo" ? "Precios del sistema, al día." : "Precios guardados" + (fecha ? " el " + new Date(fecha).toLocaleDateString("es") : "") + ". Si cambió algo, confirmá en caja.";
        pintar();
    }
    function filas(r) { return Array.isArray(r) ? r : r && (r.filas || r.result || r.paquetes || r.data) || []; }
    /* Tipos de producto del ERP que se venden en caja (bebidas, snacks, suplementos, ropa), por país. */
    var TIPOS_TIENDA = PY ? { "1bf01e71-083c-446d-b09a-d7dc61a3d6e2": 1, "db414590-f5cc-4d6e-8441-fa61b3a1aaac": 1, "c4b02287-3626-4d2f-bba7-6e9f3c0a0c16": 1 }
        : { "dc95dfb6-5908-4621-98c5-1e00316694cb": 1, "86835887-f3a8-4b6b-b2ce-66376cbc46ec": 1, "5ac86232-f2d7-41fd-8f95-cb82c50c21df": 1, "3afe5e2a-14c1-45f1-b72a-65dd2b0211ee": 1 };
    function tiendaERP() {
        var E = window.ERP; if (!E || !E.pedir || !S.key_usuario) return Promise.resolve([]);
        return E.pedir({ version: "1.0", service: "inventario", component: "modelo", type: "getAll", key_empresa: E.KEY_EMPRESA, key_usuario: S.key_usuario }, 60000).then(function (m) {
            var d = m && m.data || {}, l = Array.isArray(d) ? d : Object.keys(d).map(function (k) { return d[k]; });
            return L.deInventario(l, TIPOS_TIENDA);
        }).catch(function () { return []; });
    }
    function cargar() {
        var CM = window.CM, FB = window.CMFB;
        var guardado = FB ? FB.listo.then(function () { return col("com_config").doc("catalogo_ventas").get(); }).then(function (d) { return d.exists ? d.data() : null; }).catch(function () { return null; }) : Promise.resolve(null);
        var planes = CM && CM.conSesion && CM.conSesion() ? CM.llamar("listar_paquetes", {}).then(filas).catch(function () { return []; }) : Promise.resolve([]);
        guardado.then(function (g) { if (g && Array.isArray(g.items) && !cat.length) usar(g.items, "guardado", g.fecha); });
        Promise.all([planes, tiendaERP(), guardado]).then(function (a) {
            var p = L.limpiar(a[0]), t = L.limpiar(a[1]), g = a[2] && Array.isArray(a[2].items) ? a[2].items : [];
            /* Lo que no llegó en vivo se completa con la lista guardada: planes por un lado, productos de caja por otro. */
            var gp = g.filter(function (x) { return !x.tienda; }), gt = g.filter(function (x) { return x.tienda; });
            var todo = (p.length ? p : gp).concat(t.length ? t : gt);
            if (todo.length) {
                usar(todo, p.length ? "vivo" : "guardado", a[2] && a[2].fecha); estado("");
                /* Quien dirige al equipo deja la lista guardada para las ATC que no tienen los datos conectados. */
                if (JEFE && FB && p.length) FB.listo.then(function () { return col("com_config").doc("catalogo_ventas").set({ items: todo, fecha: Date.now(), por: S.nombre || "" }); }).catch(function () {});
            }
            if (p.length || gp.length) return;
            var conectar = JEFE && !PY && CM && !CM.conSesion();
            estado("La lista de precios de los planes todavía no está cargada: el manual se puede usar igual, y el precio se confirma en caja." + (conectar ? " Para cargarla, conectá los datos de Calistenia." : JEFE ? "" : " Avisale a tu Jefa de ATC para que abra esta pantalla y quede cargada."), "is-warn");
            if (conectar) { var b = el("button", { type: "button", class: "es-mini", text: "Conectar datos", style: "margin-left:8px" }); b.onclick = function () { CM.iniciarSesion("escuela.html"); }; $("op-estado").appendChild(b); }
        });
    }

    function botonEditar() {
        var b = $("es-editar"); if (!b) return;
        b.hidden = !EDITA; b.textContent = editando ? "Terminar de editar" : "Editar textos"; b.className = "op-btn" + (editando ? " is-rojo" : "");
        var a = $("es-edit-aviso"); if (a) a.hidden = !editando;
    }
    function cargarTextos() {
        if (!window.CMFB) return;
        window.CMFB.listo.then(function () { return col("com_config").doc("escuela_textos").get(); }).then(function (d) {
            var t = d.exists && d.data().textos; if (!t || typeof t !== "object") return;
            textos = t; aplicarTextos(); if (!abierto) pintar();
        }).catch(function () {});
    }

    document.addEventListener("DOMContentLoaded", function () {
        if ($("es-editar")) $("es-editar").onclick = function () { editando = !editando; abierto = null; botonEditar(); pintar(); };
        botonEditar(); cargarTextos();
        $("cm-quien").textContent = S.nombre || "";
        $("es-imprimir").onclick = imprimir;
        $("es-cliente").oninput = function () { if (tab !== "practica" && tab !== "equipo" && !abierto) pintar(); };
        var h = (location.hash || "").slice(1); if (TABS.some(function (t) { return t[0] === h; })) tab = h;
        pintar(); cargar();
    });
})();
