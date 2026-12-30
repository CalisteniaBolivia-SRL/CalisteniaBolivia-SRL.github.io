/* Virales · panel (Bolivia y Paraguay, el mismo módulo). Todo pasa por la función «virales»: acá no hay claves ni lectura directa de la base. */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", PAIS = PY ? "paraguay" : "bolivia", CFG = window.CM_FIREBASE_CONFIG, U = window.CM_USUARIO;
    if (!U) return;
    var URL_FN = window.CM_VIRALES_URL || (CFG ? "https://southamerica-east1-" + CFG.projectId + ".cloudfunctions.net/virales" : null);
    var ESTADOS = [["por_hacer", "Por hacer"], ["grabando", "Grabando"], ["editando", "Editando"], ["publicado", "Publicado"], ["descartado", "Descartado"]];
    var FORMATOS = { tutorial: "Tutorial", reto: "Reto", humor: "Humor", demostracion: "Demostración", rutina: "Rutina", error_comun: "Error común", transformacion: "Transformación", motivacion: "Motivación", opinion: "Opinión", otro: "Otro" };
    var M = { vista: "hoy", d: null, t: null, busca: false }, $ = function (i) { return document.getElementById(i); };
    function esAdmin() { return !!window.CMFB && (CMFB.tieneRolPais("direccion") || CMFB.tieneRol("administracion") || CMFB.tieneRolPais("administracion")); }

    function el(tag, at, hijos) {
        var e = document.createElement(tag);
        Object.keys(at || {}).forEach(function (k) { var v = at[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "object" ? h : document.createTextNode(String(h))); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function nota() { return $("vi-nota"); }
    function decir(t, tono) { var n = nota(); if (n) { n.textContent = t || ""; n.className = "op-msg" + (tono ? " is-" + tono : ""); } else msg(t, tono); }
    function sd() { return el("span", { class: "vi-sd", text: "sin dato" }); }
    function num(n) { return n == null ? sd() : n >= 1e6 ? (n / 1e6).toLocaleString("es-BO", { maximumFractionDigits: 1 }) + " M" : n >= 10000 ? Math.round(n / 1000).toLocaleString("es-BO") + " mil" : Math.round(n).toLocaleString("es-BO"); }
    function dec(n, s) { return n == null ? sd() : n.toLocaleString("es-BO", { maximumFractionDigits: 1 }) + (s || ""); }
    function usd(n) { return "US$ " + (n || 0).toLocaleString("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    function fecha(v, hora) { if (!v) return null; var d = typeof v === "string" ? new Date(v + "T12:00:00") : new Date(v); return d.toLocaleDateString("es-BO", { day: "2-digit", month: "2-digit" }) + (hora ? " " + d.toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit", hour12: false }) : ""); }
    function seg(n) { return n == null ? "" : (Math.round(n * 10) / 10).toLocaleString("es-BO"); }
    function enlace(u, t) { return /^https:\/\//.test(u || "") ? el("a", { href: u, target: "_blank", rel: "noopener noreferrer", class: "op-link", text: t }) : null; }
    function dato(t, v) { return el("div", {}, [el("dt", { text: t }), el("dd", {}, [v == null || v === "" ? sd() : v])]); }
    function boton(t, fn, clase) { return el("button", { type: "button", class: "op-btn" + (clase ? " " + clase : ""), text: t, onclick: fn }); }
    function card(t, h, clase) { return el("section", { class: "op-card" + (clase ? " " + clase : "") }, [t && el("h3", { text: t })].concat(h)); }
    function ul(l) { return el("ul", { class: "vi-ul" }, (l || []).map(function (x) { return el("li", { text: x }); })); }
    function campo(t, i) { return el("label", { class: "op-campo" }, [t, i]); }

    var SIN_ACTIVAR = "Virales todavía no está activado: falta la clave de ScrapeCreators (el servicio que busca los videos) y publicar su servidor. No es un problema de tu computadora ni de tu usuario. Si ya venía funcionando, probá de nuevo en un momento.";
    function api(c) {
        var u = firebase.auth().currentUser;
        if (!u || !URL_FN) return Promise.reject(new Error("Se cerró tu sesión. Volvé a entrar al centro de mando."));
        return u.getIdToken().then(function (tk) { return fetch(URL_FN, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + tk }, body: JSON.stringify(Object.assign({ pais: PAIS }, c)) }); })
            .catch(function (e) { throw e instanceof TypeError ? new Error(navigator.onLine === false ? "Estás sin internet. Conectate y probá de nuevo." : SIN_ACTIVAR) : e; })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || (r.status === 404 ? SIN_ACTIVAR : "El servidor no respondió (" + r.status + ").")); return d; }); });
    }
    /* Corre una acción con el botón apagado y muestra el error al lado. */
    function correr(b, texto, c, luego) {
        var t = b.textContent; b.disabled = true; b.textContent = texto; decir("");
        return api(c).then(function (d) { b.disabled = false; b.textContent = t; if (luego) luego(d); }, function (e) { b.disabled = false; b.textContent = t; decir(e.message, "mal"); });
    }
    function guardar(t) { var l = M.d.tareas, i = l.findIndex(function (x) { return x.id === t.id; }); if (i >= 0) l[i] = Object.assign(l[i], t); else l.unshift(t); }
    function cargar() { return api({ accion: "tablero" }).then(function (d) { M.d = d; msg(""); pintar(); }, function (e) { $("vi-buscar").disabled = true; msg(e.message, "mal"); }); }

    /* ---------- búsqueda y análisis ---------- */
    function buscar() {
        if (M.busca) return; M.busca = true; $("vi-buscar").disabled = true; msg("Buscando en TikTok e Instagram… tarda 1 a 3 minutos.");
        api({ accion: "buscar" }).then(function (r) { return cargar().then(function () { M.vista = "hoy"; pintar(); if (!r.elegidos) { msg("No apareció ningún video nuevo que sirva. Sumá palabras o cuentas en Ajustes."); return; } return analizarTodo(r.ids || []); }); })
            .catch(function (e) { return cargar().then(function () { msg(e.message, "mal"); }); }).then(function () { M.busca = false; $("vi-buscar").disabled = !!(M.d && M.d.gasto.pausado); });
    }
    function analizarTodo(ids) {
        var cola = ids.slice(), hechos = 0, errores = 0, corta = false;
        function sigue() {
            var id = cola.shift(); if (!id || corta) return Promise.resolve();
            msg("Analizando y escribiendo guiones: " + hechos + " de " + ids.length + " listos. Podés dejar esta página abierta y seguir en otra.");
            return api({ accion: "analizar", id: id }).then(function (t) { hechos++; guardar(t); }, function (e) { errores++; var x = M.d.tareas.find(function (y) { return y.id === id; }); if (x) x.ia = { estado: "error", error: e.message }; if (/tope de gasto|sin créditos/.test(e.message)) corta = true; }).then(function () { pintar(); return sigue(); });
        }
        return Promise.all([sigue(), sigue()]).then(function () { return cargar(); }).then(function () { msg(hechos + " guiones listos" + (errores ? " y " + errores + " con error (tocá «Analizar» en cada uno para reintentar)" : "") + ".", errores ? "mal" : "ok"); });
    }

    /* ---------- vistas ---------- */
    function tabs() {
        var n = M.d ? M.d.tareas : [], c = function (f) { return n.filter(f).length; }, t = $("vi-tabs"); t.textContent = "";
        [["hoy", "Propuestas", c(function (x) { return x.estado === "propuesto"; })], ["tareas", "Tareas", c(function (x) { return ["por_hacer", "grabando", "editando"].indexOf(x.estado) >= 0; })], ["resultados", "Resultados", 0], ["ajustes", "Ajustes y gasto", 0]].forEach(function (x) {
            t.appendChild(el("button", { type: "button", role: "tab", "aria-selected": M.vista === x[0] ? "true" : "false", class: M.vista === x[0] ? "is-on" : "", onclick: function () { M.vista = x[0]; msg(""); pintar(); } }, [x[1], x[2] ? el("b", { text: x[2] }) : null]));
        });
    }
    function pintar() {
        tabs(); var v = $("vi-vista"); v.textContent = ""; if (!M.d) return; $("vi-buscar").disabled = M.busca || M.d.gasto.pausado;
        if (M.d.gasto.pausado) v.appendChild(el("p", { class: "vi-aviso is-mal", text: "En pausa: este mes se gastaron " + usd(M.d.gasto.usd) + " de un tope de " + usd(M.d.gasto.tope) + ". Sigue el mes que viene o cuando Dirección suba el tope en Ajustes." }));
        ({ hoy: hoy, tareas: tareas, resultados: resultados, ajustes: ajustes })[M.vista](v);
    }
    function corrida(v) {
        var c = M.d.corrida; if (!c) return;
        var red = function (k, n) { var f = (c.fuentes || {})[k]; return f ? n + ": " + (f.bien ? f.videos + " videos" + (f.bien < f.pedidos ? " (" + (f.pedidos - f.bien) + " búsquedas fallaron)" : "") : f.pedidos ? "no respondió" : "sin búsquedas") : n + ": sin dato"; };
        var linea = "Última búsqueda " + fecha(c.hasta || c.desde, true) + " · " + (c.quien || "") + ". " + red("tiktok", "TikTok") + " · " + red("instagram", "Instagram") + (c.elegidos != null ? ". Elegidos: " + c.elegidos + (c.revisados ? " de " + c.revisados + " revisados a fondo" : "") : "") + ".";
        var q = c.quitados, fallas = c.fallas || [];
        if (c.estado === "en_curso") linea = "Hay una búsqueda en curso desde las " + fecha(c.desde, true) + ".";
        if (!fallas.length && !c.error && !q) { v.appendChild(el("p", { class: "op-muted", text: linea })); return; }
        v.appendChild(el("details", { class: "vi-aviso" + (fallas.length || c.error ? " is-mal" : "") }, [el("summary", { text: linea + (c.error ? " " + c.error : "") }), el("ul", {}, [q && el("li", { text: "Se descartaron: " + q.viejo + " viejos, " + q.anuncio + " anuncios, " + q.repetido + " repetidos, " + q.ya_estaba + " que ya estaban, " + q.sin_fecha + " sin fecha." })].concat(fallas.map(function (f) { return el("li", { text: (f.red === "tiktok" ? "TikTok" : f.red === "instagram" ? "Instagram" : "IA") + ", " + f.que + ": " + f.error }); })))]));
    }
    function mini(t) { return t.miniatura ? el("img", { class: "vi-mini", src: t.miniatura, alt: "Miniatura del video de @" + t.video.autor, loading: "lazy" }) : el("div", { class: "vi-mini", text: "sin miniatura" }); }
    function metricas(t) {
        var p = t.puntaje || {}, v = t.video;
        return el("dl", { class: "vi-dat" }, [dato("Contra lo normal de la cuenta", p.multiplo == null ? null : dec(p.multiplo, " veces")), dato("Vistas", num(v.vistas)), dato("Vistas por día", num(p.vistas_dia)), dato("Interacción", dec(p.interaccion, " %")), dato("Me gusta", num(v.likes)), dato("Comentarios", num(v.comentarios)), dato("Compartidos", num(v.compartidos)), dato("Facilidad de grabar", t.facilidad == null ? null : t.facilidad + " de 100")]);
    }
    function puntos(t) { var p = t.puntaje || {}; return el("div", { class: "vi-pts" }, [p.total == null ? "–" : p.total, el("small", { text: "de 100" })]); }
    function autor(t) { return el("p", { class: "vi-txt" }, [(t.video.plataforma === "tiktok" ? "TikTok" : "Instagram") + " · @" + t.video.autor + " · " + fecha(t.video.publicado) + (t.video.duracion ? " · " + Math.round(t.video.duracion) + " s" : "") + " · " + (FORMATOS[t.formato] || "Otro") + " · ", enlace(t.video.enlace, "Ver original")]); }
    function hoy(v) {
        corrida(v); var l = M.d.tareas.filter(function (t) { return t.estado === "propuesto"; }).sort(function (a, b) { return a.dia < b.dia ? 1 : a.dia > b.dia ? -1 : ((b.puntaje || {}).total || 0) - ((a.puntaje || {}).total || 0); });
        if (!l.length) { v.appendChild(el("p", { class: "op-vacio", text: M.d.corrida ? "No quedan propuestas por revisar. Tocá «Buscar ahora» para traer nuevas." : "Todavía no se hizo ninguna búsqueda. Tocá «Buscar ahora» para traer los primeros 5 videos." })); return; }
        v.appendChild(el("div", { class: "vi-lista" }, l.map(function (t) {
            var e = (t.ia || {}).estado, listo = !!(t.guion && t.guion.titulo);
            return el("article", { class: "vi-t" }, [mini(t), el("div", { class: "vi-cu" }, [el("div", { class: "vi-cab" }, [el("h2", { text: listo ? t.guion.titulo : t.video.titulo.slice(0, 90) || "Sin título" }), puntos(t)]), autor(t), metricas(t)]),
                el("div", { class: "vi-pie" }, [listo ? boton("Ver guion", function () { abrir(t.id); }, "is-fuerte") : e === "en_curso" ? el("span", { class: "op-msg", text: "Escribiendo el guion…" }) : boton("Analizar", function (ev) { correr(ev.target, "Analizando… 1 a 3 min", { accion: "analizar", id: t.id }, function (d) { guardar(d); pintar(); }).then(cargar); }, "is-fuerte"),
                    boton("Descartar", function (ev) { correr(ev.target, "Descartando…", { accion: "descartar", id: t.id }, function (d) { guardar(d); pintar(); }); }), t.guion && t.guion.riesgo && t.guion.riesgo.hay ? el("span", { class: "op-chip", text: "Ejercicio con riesgo" }) : null, !listo && e !== "en_curso" && t.ia && t.ia.error ? el("span", { class: "vi-mal", text: t.ia.error }) : null])]);
        })));
    }
    function tareas(v) {
        v.appendChild(el("div", { class: "vi-tab" }, ESTADOS.map(function (e) {
            var l = M.d.tareas.filter(function (t) { return t.estado === e[0]; }).sort(function (a, b) { return String(a.fecha_limite || "9").localeCompare(String(b.fecha_limite || "9")); });
            return el("section", { class: "vi-col" }, [el("h2", {}, [e[1], el("span", { text: l.length })])].concat(l.length ? l.slice(0, 40).map(function (t) {
                var tarde = t.fecha_limite && t.fecha_limite < M.d.hoy && ["publicado", "descartado"].indexOf(e[0]) < 0;
                return el("button", { type: "button", class: "vi-k", onclick: function () { abrir(t.id); } }, [el("b", { text: (t.guion && t.guion.titulo) || t.video.titulo.slice(0, 80) || "Sin título" }), t.responsable ? el("small", { text: t.responsable + " · " + t.sucursal }) : null, t.fecha_limite ? el("small", { class: tarde ? "vi-mal" : "", text: (tarde ? "Atrasada: era para el " : "Para el ") + fecha(t.fecha_limite) }) : null]);
            }) : [el("p", { class: "op-vacio", text: "Vacío" })]));
        })));
    }
    function resultados(v) {
        var l = M.d.tareas.filter(function (t) { return t.estado === "publicado" && t.resultado; }), f = M.d.formatos;
        if (!l.length) { v.appendChild(el("p", { class: "op-vacio", text: "Cuando publiques un video y pegues su enlace, acá vas a ver cómo le fue a las 24 horas, a las 72 horas y a los 7 días." })); return; }
        v.appendChild(card("Qué formatos funcionan mejor", [el("p", { class: "op-muted", text: "Compara las vistas a 7 días. Desde 3 videos medidos, el formato suma o resta hasta 15 % en el puntaje de las próximas búsquedas." }), el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, ["Formato", "Publicados", "Mediana a 7 días", "Contra el promedio", "Efecto en el puntaje"].map(function (x, i) { return el("th", { class: i ? "is-n" : "", text: x }); }))]), el("tbody", {}, f.map(function (x) { return el("tr", {}, [el("td", { text: FORMATOS[x.formato] || x.formato }), el("td", { class: "is-n", text: x.publicados }), el("td", { class: "is-n" }, [num(x.mediana_7d)]), el("td", { class: "is-n" }, [dec(x.contra_promedio, " veces")]), el("td", { class: "is-n", text: x.ajuste === 1 ? "Ninguno todavía" : (x.ajuste > 1 ? "+" : "") + Math.round((x.ajuste - 1) * 100) + " %" })]); }))])])]));
        v.appendChild(card("Nuestros videos", [el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, ["Video", "Publicado", "24 h", "72 h", "7 días", ""].map(function (x, i) { return el("th", { class: i > 1 && i < 5 ? "is-n" : "", text: x }); }))]), el("tbody", {}, l.map(function (t) { return el("tr", {}, [el("td", {}, [boton2(t)]), el("td", { text: fecha(t.resultado.publicado) })].concat(["h24", "h72", "d7"].map(function (k) { return el("td", { class: "is-n" }, [medida(t, k)]); })).concat([el("td", {}, [enlace(t.resultado.enlace, "Ver"), t.resultado.error ? el("div", { class: "vi-mal", text: t.resultado.error }) : null])])); }))])])]));
    }
    function boton2(t) { return el("button", { type: "button", class: "op-link", text: (t.guion && t.guion.titulo) || "Sin título", onclick: function () { abrir(t.id); } }); }
    function medida(t, k) { var m = (t.resultado.medidas || {})[k]; return !m ? el("span", { class: "vi-sd", text: "pendiente" }) : m.vistas == null ? sd() : num(m.vistas); }
    function ajustes(v) {
        var admin = esAdmin(), c = M.d.config, g = M.d.gasto, pct = g.tope ? Math.min(100, g.usd / g.tope * 100) : 100, area = function (l) { return el("textarea", { rows: 5, disabled: !admin }, [l.join("\n")]); };
        var pal = area(c.palabras), has = area(c.hashtags), tt = area(c.cuentas_tiktok), ig = area(c.cuentas_instagram), n = function (x, a, z) { return el("input", { type: "number", min: a, max: z, value: x, disabled: !admin, inputmode: "numeric" }); }, tope = n(c.tope_usd, 0, 1000), dia = n(c.por_dia, 1, 10), dias = n(c.dias, 7, 90), act = el("input", { type: "checkbox", disabled: !admin }); act.checked = c.activo;
        v.appendChild(card("Gasto de este mes", [el("div", { class: "op-kpis" }, [["Gastado", usd(g.usd), "de un tope de " + usd(g.tope)], ["Inteligencia artificial", usd(g.ia), "análisis y guiones"], ["Búsquedas", usd(g.fuente), (g.creditos || 0).toLocaleString("es-BO") + " créditos usados"], ["Créditos que quedan", g.creditos_quedan == null ? "sin dato" : g.creditos_quedan.toLocaleString("es-BO"), "en ScrapeCreators"]].map(function (k) { return el("div", { class: "op-kpi" }, [el("span", { text: k[0] }), el("b", { text: k[1] }), el("small", { text: k[2] })]); })), el("div", { class: "vi-barra", role: "progressbar", "aria-label": "Gasto del mes", "aria-valuenow": Math.round(pct), "aria-valuemin": 0, "aria-valuemax": 100 }, [el("i", { style: "width:" + pct + "%" })]), el("p", { class: "op-muted", text: "Es un cálculo con los precios de lista. Al llegar al tope se frena todo antes de gastar un pedido más." })]));
        var lin = function (t) { return t.value.split(/[\n,]+/).map(function (x) { return x.trim(); }).filter(Boolean); };
        v.appendChild(card("Qué buscar", [admin ? null : el("p", { class: "op-muted", text: "Los ajustes los cambia Dirección o Administración." }), el("p", { class: "op-muted", text: "Uno por renglón, hasta 20 de cada uno. Las palabras se buscan en TikTok y en los reels de Instagram; los hashtags, en Instagram." }),
            el("div", { class: "vi-form", style: "align-items:start" }, [campo("Palabras", pal), campo("Hashtags", has), campo("Cuentas de TikTok", tt), campo("Cuentas de Instagram", ig)]), el("div", { class: "vi-form" }, [campo("Tope de gasto por mes (US$)", tope), campo("Videos por día", dia), campo("Antigüedad máxima (días)", dias)]),
            el("label", { class: "vi-txt" }, [act, " Buscar solo todos los días a las 05:00 (hora de Bolivia)"]), el("p", { id: "vi-nota", class: "op-msg", role: "status" }),
            admin && el("div", { class: "op-acc" }, [boton("Guardar ajustes", function (ev) { correr(ev.target, "Guardando…", { accion: "config", config: { palabras: lin(pal), hashtags: lin(has), cuentas_tiktok: lin(tt), cuentas_instagram: lin(ig), tope_usd: tope.value, por_dia: dia.value, dias: dias.value, activo: act.checked } }, function (d) { M.d.config = d.config; cargar().then(function () { decir("Ajustes guardados.", "ok"); }); }); }, "is-fuerte")])]));
    }

    /* ---------- ficha de una tarea ---------- */
    function cerrar() { M.t = null; $("vi-capa").textContent = ""; document.body.style.overflow = ""; if (location.hash.indexOf("#t=") === 0) history.replaceState(null, "", location.pathname + location.search); if (M.d) pintar(); }
    function abrir(id, grabar) {
        document.body.style.overflow = "hidden"; var c = $("vi-capa"); c.textContent = ""; c.appendChild(marco([el("div", { class: "vi-fcab" }, [el("p", { class: "op-msg", id: "vi-nota", text: "Abriendo…" }), boton("Cerrar", cerrar)])]));
        history.replaceState(null, "", location.pathname + location.search + "#t=" + id);
        return api({ accion: "tarea", id: id }).then(function (t) { M.t = t; guardar(t); if (grabar) graba(primera(t)); else ficha(); }, function (e) { decir(e.message, "mal"); });
    }
    function marco(h) { return el("div", { class: "vi-ficha", role: "dialog", "aria-modal": "true", "aria-label": "Tarea", onclick: function (e) { if (e.target === e.currentTarget) cerrar(); } }, [el("div", {}, h)]); }
    function listo(d) { M.t = Object.assign(M.t, d); guardar(M.t); ficha(); }
    function hacer(texto, c, ok) { return function (ev) { correr(ev.target, texto, Object.assign({ id: M.t.id }, c), function (d) { listo(d); if (ok) decir(ok, "ok"); }); }; }
    function ficha() {
        var t = M.t, g = t.guion, a = t.analisis, capa = $("vi-capa"), prev = capa.querySelector(".vi-ficha > div"), y = prev ? prev.scrollTop : 0, h = [];
        h.push(el("div", { class: "vi-fcab" }, [el("div", {}, [el("h2", { text: (g && g.titulo) || t.video.titulo.slice(0, 120) || "Sin título" }), autor(t)]), boton("Cerrar", cerrar)]), el("p", { id: "vi-nota", class: "op-msg", role: "status" }));
        if (g) {
            var asignada = ["por_hacer", "grabando", "editando"].indexOf(t.estado) >= 0; h.push(asignar(t, asignada));
            h.push(guion(t, g)); if (t.estado !== "propuesto" && t.estado !== "descartado") h.push(publicar(t));
        } else h.push(el("div", { class: "op-acc" }, [boton("Analizar", hacer("Analizando… 1 a 3 min", { accion: "analizar" }), "is-fuerte"), t.ia && t.ia.error ? el("span", { class: "vi-mal", text: t.ia.error }) : null]));
        h.push(comentarios(t)); h.push(card("Por qué se eligió", [el("div", { class: "vi-t", style: "border:0;padding:0" }, [mini(t), el("div", { class: "vi-cu" }, [el("div", { class: "vi-cab" }, [el("p", { class: "vi-txt", text: t.facilidad_motivo || "" }), puntos(t)]), metricas(t), (t.puntaje.faltan || []).length ? el("p", { class: "op-muted", text: "Al puntaje le falta un dato, por eso vale un poco menos." }) : null])])]));
        if (a) h.push(analisis(t, a), permiso(t));
        capa.textContent = ""; capa.appendChild(marco(h)); capa.querySelector(".vi-ficha > div").scrollTop = y;
    }
    function asignar(t, ya) {
        var lista = el("datalist", { id: "vi-per" }, M.d.personas.map(function (p) { return el("option", { value: p }); })), r = el("input", { list: "vi-per", value: t.responsable || "", placeholder: "Nombre", autocomplete: "off" }), s = el("select", {}, [el("option", { value: "", text: "Elegí" })].concat(M.d.sucursales.map(function (x) { return el("option", { value: x, text: x, selected: t.sucursal === x }); }))), f = el("input", { type: "date", value: t.fecha_limite || "" });
        var pide = boton("Rehacer guion", function () { caja.hidden = !caja.hidden; if (!caja.hidden) ind.focus(); }), ind = el("textarea", { rows: 2, placeholder: "Qué cambiar (si lo dejás vacío, propone otra versión)" }), caja = el("div", { class: "vi-cu" }, [ind, el("div", {}, [boton("Escribir de nuevo", function (ev) { correr(ev.target, "Escribiendo… 1 a 2 min", { accion: "rehacer", id: t.id, indicaciones: ind.value }, function (d) { listo(d); decir("Guion nuevo listo.", "ok"); }); }, "is-fuerte")])]); caja.hidden = true;
        var mover = ya ? el("select", { "aria-label": "Estado", onchange: function (e) { api({ accion: "mover", id: t.id, estado: e.target.value }).then(listo, function (x) { ficha(); decir(x.message, "mal"); }); } }, ESTADOS.slice(0, 3).map(function (e) { return el("option", { value: e[0], text: e[1], selected: t.estado === e[0] }); })) : null;
        return card(ya ? "Asignación" : t.estado === "publicado" ? "Publicado" : t.estado === "descartado" ? "Descartada" : "Aprobar y asignar", [t.estado === "publicado" ? el("p", { class: "vi-txt", text: t.responsable + " · " + t.sucursal }) : el("div", { class: "vi-form" }, [campo("Responsable", r), campo("Sucursal", s), campo("Fecha límite", f), mover && campo("Estado", mover), lista]),
            el("div", { class: "op-acc" }, [ya ? boton("Grabar en el celular", function () { graba(primera(t)); }, "is-rojo") : null, t.estado === "publicado" ? null : boton(ya ? "Guardar asignación" : "Aprobar y asignar", function (ev) { correr(ev.target, "Guardando…", { accion: "aprobar", id: t.id, responsable: r.value, sucursal: s.value, fecha_limite: f.value }, function (d) { listo(d); decir("Asignada a " + d.responsable + ".", "ok"); }); }, "is-fuerte"), t.estado === "publicado" ? null : pide, ["publicado", "descartado"].indexOf(t.estado) >= 0 ? null : boton("Descartar", hacer("Descartando…", { accion: "descartar" }, "Descartada. La encontrás en Tareas."))]), caja], "is-rojo");
    }
    function guion(t, g) {
        var filas = (t.escenas || []).map(function (e, i) { var c = [["Escena", e.escena || i + 1], ["Segundos", seg(e.inicio) + " a " + seg(e.fin)], ["Plano", e.plano], ["Acción", e.accion], ["Diálogo", e.dialogo], ["Texto en pantalla", e.texto_pantalla]]; return el("tr", {}, c.map(function (x) { return el("td", { "data-t": x[0], text: x[1] || "" }); })); });
        return card(t.usar_original && t.permiso ? "Guion con el texto original (con permiso del autor)" : "Guion para grabar", [
            g.riesgo && g.riesgo.hay ? el("p", { class: "vi-aviso is-mal" }, [el("b", { text: "Ejercicio con riesgo. " }), g.riesgo.aviso + " ", el("b", { text: "Versión segura: " }), g.riesgo.version_segura]) : null,
            el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla vi-guion" }, [el("thead", {}, [el("tr", {}, ["Escena", "Segundos", "Plano", "Acción", "Diálogo", "Texto en pantalla"].map(function (x) { return el("th", { text: x }); }))]), el("tbody", {}, filas)])]),
            el("dl", { class: "vi-dat" }, [dato("Personas", g.personas), dato("Tiempo de grabación", g.tiempo_grabacion), dato("Equipo", (g.equipo || []).join(", "))]), el("h3", { text: "Otros ganchos para probar" }), ul(g.ganchos), el("h3", { text: "Descripción y hashtags" }), el("p", { class: "vi-txt", style: "white-space:pre-line", text: g.descripcion + "\n" + (g.hashtags || []).join(" ") }),
            el("div", {}, [boton("Copiar descripción", function (ev) { var b = ev.target; navigator.clipboard.writeText(g.descripcion + "\n\n" + (g.hashtags || []).join(" ")).then(function () { b.textContent = "Copiado"; setTimeout(function () { b.textContent = "Copiar descripción"; }, 1500); }, function () { decir("Tu navegador no dejó copiar. Seleccioná el texto a mano.", "mal"); }); })])]);
    }
    function publicar(t) {
        var r = t.resultado, i = el("input", { type: "url", placeholder: "https://", value: (r && r.enlace) || "", inputmode: "url" });
        return card("Resultado", [r ? el("dl", { class: "vi-dat" }, [dato("A las 24 horas", medida(t, "h24")), dato("A las 72 horas", medida(t, "h72")), dato("A los 7 días", medida(t, "d7")), dato("Publicado", fecha(r.publicado, true))]) : el("p", { class: "op-muted", text: "Cuando lo publiques, pegá acá el enlace de nuestro video. Se mide solo a las 24 horas, 72 horas y 7 días." }), r && r.fecha_estimada ? el("p", { class: "op-muted", text: "La red todavía no dio la fecha exacta: se cuenta desde que pegaste el enlace." }) : null,
            el("div", { class: "vi-form" }, [campo("Enlace de nuestro video", i), boton(r ? "Cambiar enlace" : "Marcar como publicado", function (ev) { if (r && r.enlace === i.value.trim()) return; correr(ev.target, "Guardando…", { accion: "publicar", id: t.id, enlace: i.value }, function (d) { listo(d); decir("Publicado. Empieza la medición.", "ok"); }); })])]);
    }
    function comentarios(t) {
        var i = el("input", { placeholder: "Escribí un comentario", maxlength: 600, "aria-label": "Comentario" }), env = function (ev) { ev.preventDefault(); if (i.value.trim()) correr(b, "Enviando…", { accion: "comentar", id: t.id, texto: i.value }, listo); }, b = el("button", { class: "op-btn", text: "Comentar" });
        return card("Comentarios", [(t.comentarios || []).length ? el("ul", { class: "vi-ul" }, t.comentarios.map(function (c) { return el("li", {}, [el("b", { text: c.autor }), " (" + fecha(c.fecha, true) + "): " + c.texto]); })) : null, el("form", { class: "vi-form", onsubmit: env }, [i, b])]);
    }
    function analisis(t, a) {
        var fr = a.transcripcion && a.transcripcion.frases, li = function (x) { return el("li", {}, [el("span", { text: x.inicio == null ? "sin tiempo" : seg(x.inicio) + (x.fin == null ? "" : " a " + seg(x.fin)) + " s" }), el("div", { text: x.texto })]); };
        return card("Análisis del video original", [el("div", {}, [el("span", { class: "vi-ref", text: "Referencia interna, no publicar" })]), el("h3", { text: "Gancho de los primeros 3 segundos" }), el("p", { class: "vi-txt", text: a.gancho.que_pasa + " Tipo: " + a.gancho.tipo + ". Por qué funcionó: " + a.gancho.por_que }), el("p", { class: "vi-txt", text: "Estructura: " + a.estructura }), el("p", { class: "vi-txt", text: "Ritmo: " + a.ritmo }), el("p", { class: "vi-txt", text: "Remate: " + a.remate }),
            el("h3", { text: "Escena por escena" }), el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla vi-guion" }, [el("thead", {}, [el("tr", {}, ["Segundos", "Plano", "Cámara", "Acción", "Corte"].map(function (x) { return el("th", { text: x }); }))]), el("tbody", {}, a.escenas.map(function (e) { return el("tr", {}, [["Segundos", seg(e.inicio) + " a " + seg(e.fin)], ["Plano", e.plano], ["Cámara", e.camara], ["Acción", e.accion], ["Corte", e.corte]].map(function (x) { return el("td", { "data-t": x[0], text: x[1] }); })); }))])]),
            el("h3", { text: "Transcripción" }), fr ? el("ul", { class: "vi-frases" }, fr.map(li)) : el("p", { class: "vi-txt" }, [a.sin_voz ? "El video no tiene voz." : sd()]), fr ? el("p", { class: "op-muted", text: (a.transcripcion.origen === "subtitulos" ? "Tomada de los subtítulos del video." : "Transcripción automática: puede tener errores.") + (a.transcripcion.con_tiempos ? "" : " La red no dio los tiempos.") }) : null,
            el("h3", { text: "Texto en pantalla" }), a.texto_pantalla.length ? el("ul", { class: "vi-frases" }, a.texto_pantalla.map(li)) : el("p", { class: "vi-txt", text: "No tiene." }), el("h3", { text: "Audio usado" }), el("p", { class: "vi-txt" }, [a.audio_usado ? a.audio_usado.titulo + (a.audio_usado.autor ? " · " + a.audio_usado.autor : "") + ". " : "Canción: sin dato. ", a.audio]), (a.avisos || []).length ? ul(a.avisos) : null]);
    }
    function permiso(t) {
        var p = t.permiso, f = el("input", { type: "file", accept: "image/jpeg,image/png,application/pdf", "aria-label": "Comprobante" }), ch = el("input", { type: "checkbox", disabled: !p, onchange: function () { api({ accion: "original", id: t.id, usar: ch.checked }).then(listo, function (e) { ch.checked = !ch.checked; decir(e.message, "mal"); }); } }); ch.checked = !!t.usar_original;
        var sube = function (ev) { var a = f.files[0], b = ev.target; if (!a) { decir("Elegí la captura o el PDF con la autorización del autor.", "mal"); return; } if (a.size > 6e6) { decir("El comprobante pesa más de 6 MB.", "mal"); return; } var r = new FileReader(); r.onload = function () { correr(b, "Subiendo…", { accion: "permiso", id: t.id, tipo: a.type, nombre: a.name, datos: String(r.result).split(",")[1] }, function (d) { listo(d); decir("Permiso cargado.", "ok"); }); }; r.readAsDataURL(a); };
        return card("Permiso del autor", [el("p", { class: "op-muted", text: "Si el autor nos autorizó, cargá el comprobante. Solo así se puede usar su texto original como guion. Sus imágenes y su audio no se usan nunca." }), p ? el("p", { class: "vi-txt" }, [enlace(p.archivo, p.nombre), " · cargado por " + p.por + " el " + fecha(p.fecha)]) : el("div", { class: "vi-form" }, [f, boton("Subir comprobante", sube)]), el("label", { class: "vi-txt" }, [ch, " Usar el texto original como guion" + (p ? "" : " (se habilita con el comprobante)")]), p ? el("div", {}, [boton("Quitar permiso", hacer("Quitando…", { accion: "permiso_quitar" }, "Permiso quitado: vuelve el guion propio."))]) : null]);
    }

    /* ---------- vista para grabar: una escena por pantalla ---------- */
    function primera(t) { var i = (t.escenas || []).findIndex(function (e, n) { return !(t.listas || {})[n + 1]; }); return i < 0 ? 0 : i; }
    function graba(i) {
        var t = M.t, l = t.escenas, e = l[i], n = i + 1, c = $("vi-capa"), hechas = l.filter(function (_, k) { return (t.listas || {})[k + 1]; }).length, ch = el("input", { type: "checkbox" }), r = t.guion.riesgo; ch.checked = !!(t.listas || {})[n];
        var bloque = function (tit, x, cl) { return x ? el("div", {}, [el("small", { text: tit }), el("p", { class: cl || "", text: x })]) : null; };
        ch.addEventListener("change", function () { var v = ch.checked; t.listas = Object.assign({}, t.listas); t.listas[n] = v; api({ accion: "lista", id: t.id, escena: n, lista: v }).catch(function (x) { t.listas[n] = !v; graba(i); var a = document.querySelector(".vi-esc"); if (a) a.insertBefore(el("p", { class: "vi-mal", text: "No se guardó: " + x.message }), a.firstChild); }); graba(v && i + 1 < l.length ? i + 1 : i); });
        c.textContent = ""; c.appendChild(el("div", { class: "vi-graba", role: "dialog", "aria-modal": "true", "aria-label": "Grabar" }, [el("header", {}, [el("span", { text: hechas + " de " + l.length + " listas" }), boton("Volver", ficha)]),
            el("div", { class: "vi-esc" }, [el("h2", { text: "Escena " + n + " de " + l.length }), el("p", { text: seg(e.inicio) + " a " + seg(e.fin) + " segundos" }), i === 0 && r && r.hay ? el("p", { class: "vi-aviso is-mal", style: "background:#16181B;color:#FFFFFF;font-size:16px" }, [el("b", { text: "Cuidado: " }), r.aviso + " ", el("b", { text: "Versión segura: " }), r.version_segura]) : null, bloque("Qué decir", e.dialogo, "is-voz"), bloque("Qué hacer", e.accion), bloque("Cómo filmar", e.plano), bloque("Texto en pantalla", e.texto_pantalla)]),
            el("footer", {}, [el("label", { class: "vi-listo" + (ch.checked ? " is-on" : "") }, [ch, "Listo"]), el("div", { class: "vi-nav" }, [el("button", { type: "button", text: "Anterior", disabled: i === 0, onclick: function () { graba(i - 1); } }), el("button", { type: "button", text: "Siguiente", disabled: i + 1 >= l.length, onclick: function () { graba(i + 1); } })])])]));
    }

    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && $("vi-capa").firstChild) { if (document.querySelector(".vi-graba")) ficha(); else cerrar(); } });
    $("vi-pais").textContent = "Calistenia Company " + (PY ? "Paraguay" : "Bolivia") + " · Marketing"; $("cm-quien").textContent = U.nombre || "";
    $("cm-salir").addEventListener("click", function () { if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; });
    $("vi-buscar").addEventListener("click", buscar); $("vi-buscar").disabled = true; tabs();
    (window.CMFB ? CMFB.listo : Promise.resolve()).then(function () {
        if (!window.CMFB || !CMFB.sesionVigente()) { msg("Salí del centro de mando y volvé a entrar con tu usuario del ERP para usar este módulo.", "mal"); return; }
        if (!["marketing", "direccion", "jefe_atc"].some(CMFB.tieneRolPais)) { msg("Este módulo es de Marketing, Jefe de ATC y Dirección" + (PY ? " de Paraguay" : "") + ". Tu usuario del ERP no tiene ese permiso.", "mal"); return; }
        return cargar().then(function () { var m = /^#t=((?:tt|ig)_[\w-]+)$/.exec(location.hash); if (m && M.d) abrir(m[1]); });
    });
})();
