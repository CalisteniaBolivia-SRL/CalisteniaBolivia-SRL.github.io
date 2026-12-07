/* =====================================================================================================
   Calendario de publicaciones (Bolivia y Paraguay): el puente entre el Estudio creativo y Redes sociales.
   El Estudio creativo produce la pieza; acá se organiza, se revisa y se aprueba; al llegar su hora se publica
   (sola, si el Admin conectó el publicador; si no, se descarga y se marca publicada).
   Colores: gris = borrador (armándose) · amarillo = en revisión · rojo = corregir · azul = aprobado · verde = publicado.
   Todo pasa por la función «creativo» (acciones calendario, corregir, editar, aprobar, reprogramar, publicado…).
   Uso: var cal = CMCalendario.crear({ pais, avisar, comentarios }); cal.vista(cont); cal.agendaHoy(cont); cal.piezaDe(id).
   ===================================================================================================== */
(function () {
    "use strict";
    var CFG = window.CM_FIREBASE_CONFIG;
    var URL_FN = window.CM_CREATIVO_URL || (CFG ? "https://southamerica-east1-" + CFG.projectId + ".cloudfunctions.net/creativo" : null);
    var REDES = [["instagram", "Instagram", "IG"], ["facebook", "Facebook", "FB"], ["tiktok", "TikTok", "TT"], ["youtube", "YouTube Shorts", "YT"], ["whatsapp", "Estados de WhatsApp", "WA"]];
    var ESTADOS = { generando: ["Borrador", "borrador"], error: ["Borrador · se trabó", "borrador"], pendiente: ["En revisión", "revision"], corregir: ["Corregir", "corregir"], aprobado: ["Aprobado", "aprobado"], publicado: ["Publicado", "publicado"] };
    var DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"], MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) {
            var v = attrs[k];
            if (k === "text") e.textContent = v; else if (k === "class") e.className = v;
            else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v);
            else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v);
        });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" || typeof h === "number" ? document.createTextNode(String(h)) : h); });
        return e;
    }
    function dd(n) { return (n < 10 ? "0" : "") + n; }
    function hora(ms) { var d = new Date(ms); return dd(d.getHours()) + ":" + dd(d.getMinutes()); }
    function fh(ms) { if (!ms) return "Sin fecha"; var d = new Date(ms); return dd(d.getDate()) + "/" + dd(d.getMonth() + 1) + " " + hora(ms); }
    function dia0(ms) { var d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
    function red(r, corto) { var x = REDES.filter(function (y) { return y[0] === r; })[0]; return x ? x[corto ? 2 : 1] : r; }
    function enFabrica(p) { return p.estado === "generando" || p.estado === "corregir"; }

    function crear(o) {
        var M = { datos: null, error: "", abierta: null, modo: "mes", ancla: dia0(Date.now()), fRed: "", fEstado: "", reloj: null, cont: null, oyentes: [] };
        /* Pedido de Dirección: el calendario abre siempre en el mes (también en el teléfono). Semana y Lista quedan a un toque. */
        var avisar = o.avisar || function () {};
        function api(cuerpo) {
            if (!URL_FN) return Promise.reject(new Error("Falta configurar Firebase."));
            return firebase.auth().currentUser.getIdToken().then(function (tk) {
                return fetch(URL_FN, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + tk }, body: JSON.stringify(Object.assign({ pais: o.pais }, cuerpo)) });
            }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) {
                if (!r.ok) throw new Error(r.status === 404 || d.error === "Escribí qué necesitás." ? "El calendario todavía no está instalado en el servidor (falta publicar las funciones)." : d.error || "El servidor no respondió (" + r.status + ").");
                return d;
            }); });
        }
        function toca(p) { return p.estado === "aprobado" && p.fecha_publicacion && p.fecha_publicacion <= Date.now(); }
        function chip(p) { var e = ESTADOS[p.estado] || [p.estado, "borrador"]; return el("span", { class: "cp-chip is-" + e[1] + (toca(p) ? " is-toca" : ""), text: toca(p) ? "Toca publicar" : e[0] }); }
        function piezas() { return (M.datos && M.datos.piezas) || []; }
        /* Comentarios que generó una pieza publicada (de los últimos cargados en Atención). */
        function idsDe(p) { var ids = (p.publicado && p.publicado.ids) || {}; return Object.keys(ids).filter(function (k) { return k[0] !== "_"; }).map(function (k) { return String(ids[k]); }); }
        function comentariosDe(p) {
            var ids = idsDe(p); if (!ids.length || !o.comentarios) return 0;
            return o.comentarios().filter(function (c) { return c.publicacion_id && ids.some(function (i) { return i === c.publicacion_id || i.split("_").pop() === String(c.publicacion_id).split("_").pop(); }); }).length;
        }
        function piezaDe(publicacionId) {
            if (!publicacionId) return null; var fin = String(publicacionId).split("_").pop();
            return piezas().filter(function (p) { return idsDe(p).some(function (i) { return i === publicacionId || i.split("_").pop() === fin; }); })[0] || null;
        }
        function avisarOyentes() { M.oyentes.forEach(function (f) { try { f(); } catch (e) {} }); }
        function cargar(silencio) {
            clearTimeout(M.reloj); M.reloj = null;
            return api({ accion: "calendario" }).then(function (r) { M.datos = r; M.error = ""; }, function (e) { M.error = e.message || String(e); })
                .then(function () {
                    var a = document.activeElement, escribiendo = silencio && a && /^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName) && M.cont && (M.cont.contains(a) || (M.panel && M.panel.contains(a)));
                    if (!escribiendo) { repintar(); avisarOyentes(); }
                    programar();
                });
        }
        function programar() {
            clearTimeout(M.reloj);
            if (!M.datos) return;
            M.reloj = setTimeout(function () { if (document.hidden) programar(); else cargar(true); }, piezas().some(enFabrica) ? 6000 : 90000);
        }
        function hacer(cuerpo, btn, ok) {
            if (btn) btn.disabled = true;
            return api(cuerpo).then(function () { if (ok) avisar(ok, "ok"); return cargar(); }, function (e) { avisar(e.message || String(e), "bad"); if (btn) btn.disabled = false; });
        }
        function abrir(id) { M.abierta = id; var q = ((M.datos && M.datos.piezas) || []).filter(function (x) { return x.id === id; })[0]; if (q && q.fecha_publicacion && M.modo !== "lista") M.ancla = dia0(q.fecha_publicacion); repintar(); }
        function repintar() { if (M.cont && document.body.contains(M.cont)) vista(M.cont); pintarPanel(); }

        /* ---------- tarjeta ---------- */
        function tarjeta(p, compacta) {
            var A = p.archivos || {}, mini = (A.tapa || A.feed || {}).url, n = p.estado === "publicado" ? comentariosDe(p) : 0, e = (ESTADOS[p.estado] || ["", "borrador"])[1];
            return el("button", { type: "button", class: "cp-tarjeta is-" + e + (toca(p) ? " is-toca" : "") + (compacta ? " is-compacta" : ""), title: p.titulo, onclick: function () { abrir(p.id); } }, [
                !compacta ? (mini ? el("img", { src: mini, alt: "", loading: "lazy" }) : el("span", { class: "cp-sinimg", text: enFabrica(p) ? "…" : "—" })) : null,
                el("span", { class: "cp-t" }, [
                    el("small", { text: (p.fecha_publicacion ? hora(p.fecha_publicacion) : "—") + " · " + p.redes.map(function (r) { return red(r, true); }).join(" ") }),
                    el("b", { text: p.titulo || p.idea.slice(0, 60) }),
                    compacta ? null : chip(p),
                    n ? el("small", { class: "cp-n", text: n + (n === 1 ? " comentario" : " comentarios") }) : null
                ])
            ]);
        }

        /* ---------- vista del calendario ---------- */
        function vista(cont) {
            M.cont = cont; cont.textContent = ""; cont.classList.add("cp");
            if (!M.datos) {
                if (M.error) { cont.appendChild(el("p", { class: "lg-msg is-bad", text: M.error })); cont.appendChild(el("button", { type: "button", class: "lg-btn", text: "Reintentar", onclick: function () { M.error = ""; vista(cont); cargar(); } })); return; }
                cont.appendChild(el("p", { class: "lg-muted", text: "Cargando el calendario…" })); if (!M.reloj && !M.cargando) { M.cargando = true; cargar().then(function () { M.cargando = false; }); } return;
            }
            var todas = piezas(), lista = todas.filter(function (p) { return (!M.fRed || p.redes.indexOf(M.fRed) >= 0) && (!M.fEstado || (ESTADOS[p.estado] || [])[1] === M.fEstado); });
            var sel = function (ops, v, f) { var s = el("select", { onchange: function () { f(s.value); vista(cont); } }, ops.map(function (x) { return el("option", { value: x[0], text: x[1], selected: x[0] === v }); })); return s; };
            var ini = new Date(M.ancla), tit;
            if (M.modo === "mes") { ini.setDate(1); tit = MESES[ini.getMonth()] + " " + ini.getFullYear(); }
            else { ini.setDate(ini.getDate() - ((ini.getDay() + 6) % 7)); var fin = new Date(ini.getTime()); fin.setDate(fin.getDate() + 6); tit = dd(ini.getDate()) + "/" + dd(ini.getMonth() + 1) + " al " + dd(fin.getDate()) + "/" + dd(fin.getMonth() + 1); }
            var mover = function (s) { var d = new Date(M.ancla); if (M.modo === "mes") d.setMonth(d.getMonth() + s, 1); else d.setDate(d.getDate() + 7 * s); M.ancla = d.getTime(); vista(cont); };
            var modo = function (m, t) { return el("button", { type: "button", class: "lg-tab" + (M.modo === m ? " is-on" : ""), text: t, onclick: function () { M.modo = m; vista(cont); } }); };
            cont.appendChild(el("div", { class: "cp-barra" }, [
                el("div", { class: "cp-grupo" }, [modo("mes", "Mes"), modo("semana", "Semana"), modo("lista", "Lista")]),
                M.modo !== "lista" ? el("div", { class: "cp-grupo" }, [el("button", { type: "button", class: "lg-btn", text: "←", "aria-label": "Anterior", onclick: function () { mover(-1); } }), el("b", { class: "cp-tit", text: tit }),
                    el("button", { type: "button", class: "lg-btn", text: "→", "aria-label": "Siguiente", onclick: function () { mover(1); } }), el("button", { type: "button", class: "lg-btn", text: "Hoy", onclick: function () { M.ancla = dia0(Date.now()); vista(cont); } })]) : null,
                el("div", { class: "cp-grupo" }, [
                    sel([["", "Todas las redes"]].concat(REDES.map(function (r) { return [r[0], r[1]]; })), M.fRed, function (v) { M.fRed = v; }),
                    sel([["", "Todos los estados"], ["borrador", "Borrador"], ["revision", "En revisión"], ["corregir", "Corregir"], ["aprobado", "Aprobado"], ["publicado", "Publicado"]], M.fEstado, function (v) { M.fEstado = v; }),
                    o.nuevo ? el("a", { class: "lg-primario cp-nuevo", href: o.nuevo, text: "+ Nueva pieza" }) : null
                ])
            ]));
            var nRev = todas.filter(function (p) { return p.estado === "pendiente"; }).length, nToca = todas.filter(toca).length;
            if (M.datos.aprueba && nRev) cont.appendChild(el("p", { class: "lg-msg is-warn", text: "Tenés " + nRev + (nRev === 1 ? " pieza esperando" : " piezas esperando") + " tu aprobación (amarillo)." }));
            if (nToca) cont.appendChild(el("p", { class: "lg-msg is-bad", text: nToca + (nToca === 1 ? " pieza aprobada ya llegó a su hora y no salió sola: abrila y publicala." : " piezas aprobadas ya llegaron a su hora y no salieron solas: abrilas y publicalas.") }));
            if (M.error) cont.appendChild(el("p", { class: "lg-msg is-bad", text: M.error }));
            cont.appendChild(el("p", { class: "cp-leyenda" }, ["borrador", "revision", "corregir", "aprobado", "publicado"].map(function (k) { return el("span", { class: "cp-chip is-" + k, text: { borrador: "Borrador", revision: "En revisión", corregir: "Corregir", aprobado: "Aprobado", publicado: "Publicado" }[k] }); })));
            if (!todas.length) { cont.appendChild(el("p", { class: "lg-vacio", text: "Todavía no hay piezas. Se crean en el Estudio creativo («+ Nueva pieza») y aterrizan acá." })); return; }
            var hoy = dia0(Date.now()), porDia = {};
            lista.forEach(function (p) { var k = dia0(p.fecha_publicacion || 0); (porDia[k] = porDia[k] || []).push(p); });
            if (M.modo === "lista") {
                var ks = Object.keys(porDia).map(Number).sort(function (a, b) { var fa = a >= hoy, fb = b >= hoy; return fa !== fb ? (fa ? -1 : 1) : fa ? a - b : b - a; });
                if (!ks.length) cont.appendChild(el("p", { class: "lg-vacio", text: "No hay piezas con ese filtro." }));
                ks.forEach(function (k) { var d = new Date(k); cont.appendChild(el("h3", { class: "cp-dia-t", text: (k === hoy ? "Hoy · " : "") + DIAS[d.getDay()] + " " + dd(d.getDate()) + "/" + dd(d.getMonth() + 1) })); cont.appendChild(el("div", { class: "cp-lista" }, porDia[k].map(function (p) { return tarjeta(p); }))); });
                return;
            }
            var celdas = [], d0 = new Date(ini.getTime()), n = 7;
            if (M.modo === "mes") { var mes = d0.getMonth(); d0.setDate(d0.getDate() - ((d0.getDay() + 6) % 7)); var ult = new Date(ini.getFullYear(), mes + 1, 0); n = Math.ceil(((ult.getTime() - d0.getTime()) / 86400000 + 1) / 7) * 7; }
            for (var i = 0; i < n; i++) {
                var d = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + i), k = d.getTime(), l = porDia[k] || [];
                celdas.push(el("div", { class: "cp-celda" + (k === hoy ? " is-hoy" : "") + (M.modo === "mes" && d.getMonth() !== ini.getMonth() ? " is-fuera" : "") }, [
                    el("div", { class: "cp-celda-t", text: DIAS[d.getDay()] + " " + d.getDate() })
                ].concat(l.map(function (p) { return tarjeta(p, M.modo === "mes"); }))));
            }
            cont.appendChild(el("div", { class: "cp-grilla is-" + M.modo }, celdas));
        }

        /* ---------- panel lateral ---------- */
        function pintarPanel() {
            if (M.panel) { M.panel.remove(); M.panel = null; }
            var p = M.abierta && piezas().filter(function (x) { return x.id === M.abierta; })[0];
            if (!p) { M.abierta = null; return; }
            var A = p.archivos || {}, c = p.copy || {}, aprueba = M.datos.aprueba, auto = M.datos.publicacion_automatica;
            var cerrar = function () { M.abierta = null; pintarPanel(); };
            var cuerpo = el("div", { class: "cp-panel-c" });
            var bajar = function (url, nombre, texto) { return el("a", { class: "lg-btn", href: url, download: nombre, target: "_blank", rel: "noopener", text: texto }); };
            cuerpo.appendChild(el("div", { class: "cp-panel-cab" }, [el("div", {}, [chip(p), el("h3", { text: p.titulo || "Pieza" })]), el("button", { type: "button", class: "lg-btn", text: "Cerrar ✕", onclick: cerrar })]));
            /* vista previa exacta */
            if (A.video) { cuerpo.appendChild(el("video", { class: "cp-video", src: A.video.url, poster: A.tapa ? A.tapa.url : null, controls: true, playsinline: true, preload: "metadata" })); cuerpo.appendChild(el("div", { class: "cp-acc" }, [bajar(A.video.url, "pieza.mp4", "Descargar video")])); }
            else if (A.feed) {
                cuerpo.appendChild(el("div", { class: "cp-imgs" }, [el("img", { src: A.feed.url, alt: "Pieza para el feed" }), A.historia ? el("img", { class: "is-historia", src: A.historia.url, alt: "Pieza para historias" }) : null]));
                cuerpo.appendChild(el("div", { class: "cp-acc" }, [bajar(A.feed.url, "pieza-feed.jpg", "Descargar feed"), A.historia ? bajar(A.historia.url, "pieza-historia.jpg", "Descargar para Estado") : null]));
            } else if (enFabrica(p)) { var paso = p.paso || [1, 1]; cuerpo.appendChild(el("div", { class: "cp-caja" }, [el("p", { text: (p.avance || "Trabajando") + "…" }), el("div", { class: "cp-prog" }, [el("i", { style: "width:" + Math.round((paso[0] - 0.5) / paso[1] * 100) + "%" })]), el("p", { class: "lg-muted", text: "Paso " + paso[0] + " de " + paso[1] + ". Sigue sola aunque cierres." })])); }
            cuerpo.appendChild(el("p", { class: "cp-cuando" }, [el("b", { text: "Se publica: " }), fh(p.fecha_publicacion) + " · " + p.redes.map(function (r) { return red(r); }).join(", ")]));
            cuerpo.appendChild(el("p", { class: "lg-muted", text: "Pedido de " + (p.autor || "—") + ": «" + p.idea + "»" + (p.version > 1 ? " · versión " + p.version : "") }));
            if (enFabrica(p) && (A.video || A.feed)) cuerpo.appendChild(el("p", { class: "lg-msg is-warn", text: (p.avance || "Aplicando la corrección") + "… Lo que ves es la versión anterior." }));
            if (p.estado === "error") cuerpo.appendChild(el("div", { class: "cp-caja is-mal" }, [el("p", { text: "La fábrica se trabó: " + p.error }), el("div", { class: "cp-acc" }, [el("button", { type: "button", class: "lg-primario", text: "Reintentar", onclick: function (e) { hacer({ accion: "reintentar", id: p.id }, e.currentTarget, "Reintentando…"); } })])]));
            var completo = (c.texto || "") + (c.hashtags && c.hashtags.length ? "\n\n" + c.hashtags.join(" ") : "");
            var editable = p.estado === "pendiente" && !aprueba;
            if (c.texto && !editable) cuerpo.appendChild(el("div", { class: "cp-caja" }, [el("div", { class: "cp-acc is-entre" }, [el("b", { text: "Texto de la publicación" }), el("button", { type: "button", class: "lg-btn", text: "Copiar", onclick: function (e) { var b = e.currentTarget; (navigator.clipboard ? navigator.clipboard.writeText(completo) : Promise.reject()).then(function () { b.textContent = "Copiado"; }, function () { window.prompt("Copiá:", completo); }); } })]), el("pre", { class: "cp-copy", text: completo })]));
            if (c.supuestos && c.supuestos.length && p.estado !== "publicado") cuerpo.appendChild(el("div", { class: "cp-caja is-aviso" }, [el("b", { text: "Lo que asumió la fábrica (revisalo)" }), el("ul", {}, c.supuestos.map(function (x) { return el("li", { text: x }); }))]));
            if (p.correcciones && p.correcciones.length) cuerpo.appendChild(el("div", { class: "cp-caja" }, [el("b", { text: "Correcciones pedidas" }), el("ul", {}, p.correcciones.map(function (x) { return el("li", { text: "«" + x.texto + "» — " + x.por + ", " + fh(x.fecha) }); }))]));
            /* acciones según estado y rol */
            var acc = el("div", { class: "cp-caja cp-acciones" });
            var campoCorr = function (ph) { return el("textarea", { rows: "2", maxlength: "1000", placeholder: ph || "Ej.: cambiá el precio a " + (o.pais === "paraguay" ? "Gs 250.000" : "Bs 250") + " · titular más corto · otra foto" }); };
            var enviarCorr = function (t, btn) { if (t.value.trim().length < 3) { avisar("Escribí qué hay que cambiar.", "bad"); t.focus(); return; } hacer({ accion: "corregir", id: p.id, texto: t.value.trim() }, btn, "Corrección enviada: se rehace solo esa parte."); };
            var reprogramar = function () {
                var d = new Date(p.fecha_publicacion || Date.now()), di = el("input", { type: "date" }), ho = el("input", { type: "time" });
                di.value = d.getFullYear() + "-" + dd(d.getMonth() + 1) + "-" + dd(d.getDate()); ho.value = hora(d.getTime());
                return el("div", { class: "cp-fecha" }, [el("span", { class: "lg-muted", text: "Fecha y hora:" }), di, ho, el("button", { type: "button", class: "lg-btn", text: "Guardar fecha", onclick: function (e) { if (di.value && ho.value) hacer({ accion: "reprogramar", id: p.id, fecha: new Date(di.value + "T" + ho.value + ":00").toISOString() }, e.currentTarget, "Fecha cambiada."); } })]);
            };
            var borrar = function () { return el("button", { type: "button", class: "lg-btn", text: "Borrar la pieza", onclick: function (e) { if (window.confirm("¿Borrar esta pieza del calendario?")) hacer({ accion: "eliminar", id: p.id }, e.currentTarget, "Pieza borrada."); } }); };
            if (p.estado === "pendiente" && aprueba) {
                /* Admin: dos botones grandes. */
                var t1 = campoCorr();
                acc.appendChild(el("button", { type: "button", class: "lg-primario cp-grande", text: "Aprobar y programar", onclick: function (e) { hacer({ accion: "aprobar", id: p.id }, e.currentTarget, "Aprobada: queda bloqueada y en cola para " + fh(p.fecha_publicacion) + "."); } }));
                acc.appendChild(t1);
                acc.appendChild(el("button", { type: "button", class: "lg-btn cp-grande", text: "Pedir corrección", onclick: function (e) { enviarCorr(t1, e.currentTarget); } }));
                acc.appendChild(el("details", {}, [el("summary", { text: "Cambiar fecha o borrar" }), reprogramar(), el("div", { class: "cp-acc" }, [borrar()])]));
            } else if (p.estado === "pendiente") {
                /* ATC: ajusta fecha y texto, o pide un cambio a la IA; aprueba Dirección. */
                var tx = el("textarea", { rows: "6", maxlength: "2200" }); tx.value = c.texto || "";
                var hs = el("input", { type: "text", maxlength: "300" }); hs.value = (c.hashtags || []).join(" ");
                var t2 = campoCorr("Pedile un cambio a la IA. Ej.: titular más corto · otra foto");
                acc.appendChild(el("b", { text: "En revisión: la aprueba Dirección" }));
                acc.appendChild(reprogramar());
                acc.appendChild(el("label", {}, ["Texto de la publicación", tx])); acc.appendChild(el("label", {}, ["Hashtags", hs]));
                acc.appendChild(el("div", { class: "cp-acc" }, [el("button", { type: "button", class: "lg-btn", text: "Guardar texto", onclick: function (e) { hacer({ accion: "editar", id: p.id, texto: tx.value, hashtags: hs.value }, e.currentTarget, "Texto guardado."); } })]));
                acc.appendChild(el("label", {}, ["Cambiar la imagen o el video", t2]));
                acc.appendChild(el("div", { class: "cp-acc" }, [el("button", { type: "button", class: "lg-btn", text: "Pedir el cambio", onclick: function (e) { enviarCorr(t2, e.currentTarget); } }), borrar()]));
            } else if (p.estado === "aprobado") {
                acc.appendChild(el("b", { text: "Aprobada por " + (p.aprobado_por || "Dirección") + " · bloqueada" }));
                var conApi = p.redes.filter(function (r) { return r !== "whatsapp"; });
                if (auto && conApi.length && !toca(p)) acc.appendChild(el("p", { class: "lg-muted", text: "Sale sola el " + fh(p.fecha_publicacion) + " en " + conApi.map(function (r) { return red(r); }).join(", ") + "." }));
                if (p.publicacion_error) acc.appendChild(el("p", { class: "lg-msg is-bad", text: "El publicador falló: " + p.publicacion_error }));
                if (p.redes.indexOf("whatsapp") >= 0) acc.appendChild(el("p", { class: "lg-muted", text: "Estados de WhatsApp: se sube a mano desde el celular con «Descargar para Estado»." }));
                /* Con el publicador conectado sale sola (pasa cada 5 minutos): no se pide nada. El formulario a mano queda
                   a la vista solo si no hay publicador o si falló; si no, plegado por si alguien ya la subió. */
                var saleSola = auto && conApi.length && !p.publicacion_error;
                if (saleSola && toca(p)) acc.appendChild(el("p", { class: "lg-msg is-ok", text: "Ya es la hora: está saliendo sola en " + conApi.map(function (r) { return red(r); }).join(", ") + ". El publicador pasa cada 5 minutos; no hace falta hacer nada." }));
                if (!auto && conApi.length) acc.appendChild(el("p", { class: "lg-msg is-warn", text: "No sale sola porque en este país todavía no está conectado el publicador automático. Se conecta una sola vez en Configuración → Publicador automático → «Conectar para publicar». Mientras tanto se publica a mano." }));
                if (conApi.length) {
                    var mano = el("div", { class: "cp-caja-mano" });
                    if (!saleSola) mano.appendChild(el("p", { class: "lg-muted", text: (toca(p) ? "Ya es la hora. " : "Cuando llegue la hora: ") + "descargá la pieza, copiá el texto y publicala. Si querés, pegá acá el enlace de la publicación ya subida para que quede guardado (no es obligatorio)." }));
                    conApi.forEach(function (r) { mano.appendChild(el("label", {}, ["Enlace de la publicación ya subida en " + red(r) + " (opcional)", el("input", { type: "url", placeholder: "https://…", "data-red": r })])); });
                    mano.appendChild(el("button", { type: "button", class: "lg-primario", text: "Marcar como publicada", onclick: function (e) {
                        var links = {}; Array.prototype.forEach.call(acc.querySelectorAll("input[data-red]"), function (i) { if (i.value.trim()) links[i.getAttribute("data-red")] = i.value.trim(); });
                        hacer({ accion: "publicado", id: p.id, links: links }, e.currentTarget, "Marcada como publicada.");
                    } }));
                    acc.appendChild(saleSola ? el("details", {}, [el("summary", { text: "Ya la publiqué a mano" }), mano]) : mano);
                }
                if (aprueba) { acc.appendChild(el("div", { class: "cp-acc" }, [el("button", { type: "button", class: "lg-btn", text: "Devolver a revisión", onclick: function (e) { hacer({ accion: "desaprobar", id: p.id }, e.currentTarget, "Volvió a revisión."); } })])); acc.appendChild(reprogramar()); }
            } else if (p.estado === "publicado") {
                var pu = p.publicado || {}, links = pu.links || {}, n = comentariosDe(p);
                var noSalio = Object.keys(pu.fallas || {}).filter(function (k) { return k[0] !== "_"; }), siSalio = Object.keys(links);
                acc.appendChild(el("b", { text: (noSalio.length ? "Salió solo en " + (siSalio.map(function (k) { return red(k); }).join(", ") || "parte de las redes") + " · NO salió en " + noSalio.map(function (k) { return red(k); }).join(", ") : "Publicada") + " · " + fh(pu.fecha) + (pu.modo === "automatico" ? (noSalio.length ? "" : " · salió sola") : " · a mano") }));
                if (noSalio.length) acc.appendChild(el("p", { class: "lg-msg is-bad", text: "Falta subir a mano en " + noSalio.map(function (k) { return red(k); }).join(", ") + ": descargá la pieza y copiá el texto de arriba." }));
                Object.keys(links).forEach(function (k) { acc.appendChild(el("p", {}, [red(k) + ": ", el("a", { href: links[k], target: "_blank", rel: "noopener", text: "ver la publicación ↗" })])); });
                Object.keys(pu.fallas || {}).forEach(function (k) { acc.appendChild(el("p", { class: "lg-msg is-warn", text: red(k) + " no salió: " + pu.fallas[k] })); });
                if (idsDe(p).length) acc.appendChild(el("p", { class: "lg-muted", text: n ? n + (n === 1 ? " comentario" : " comentarios") + " de esta pieza en Atención." : "Todavía sin comentarios en Atención." }));
                if (p.redes.indexOf("whatsapp") >= 0) acc.appendChild(el("p", { class: "lg-muted", text: "Si falta el Estado de WhatsApp, descargalo arriba y subilo desde el celular." }));
            } else { acc.appendChild(el("p", { class: "lg-muted", text: "La fábrica está armando esta pieza." })); if (p.estado === "error") acc.appendChild(el("div", { class: "cp-acc" }, [borrar()])); }
            cuerpo.appendChild(acc);
            M.panel = el("aside", { class: "cp-panel", role: "dialog", "aria-label": "Pieza" }, [cuerpo]);
            M.panel.addEventListener("keydown", function (e) { if (e.key === "Escape") cerrar(); });
            document.body.appendChild(M.panel);
        }

        /* ---------- franja «Publicaciones de hoy» para Operación diaria ---------- */
        function agendaHoy(cont) {
            cont.textContent = "";
            if (!M.datos) { cont.appendChild(el("p", { class: "lg-muted", text: M.error || "Cargando las publicaciones de hoy…" })); return; }
            var hoy = dia0(Date.now()), man = hoy + 86400000, pas = man + 86400000;
            var deHoy = piezas().filter(function (p) { return p.fecha_publicacion >= hoy && p.fecha_publicacion < man; });
            var trabadas = piezas().filter(function (p) { return p.fecha_publicacion >= man && p.fecha_publicacion < pas && p.estado !== "aprobado" && p.estado !== "publicado"; });
            var sinManana = !piezas().some(function (p) { return p.fecha_publicacion >= man && p.fecha_publicacion < pas; });
            if (!deHoy.length) cont.appendChild(el("p", { class: "lg-vacio", text: "Hoy no hay publicaciones programadas." }));
            else cont.appendChild(el("div", { class: "cp-hoy" }, deHoy.map(function (p) {
                var A = p.archivos || {}, links = (p.publicado && p.publicado.links) || {}, k = Object.keys(links)[0];
                var que = p.estado === "publicado" ? "Publicado en " + p.redes.filter(function (r) { return r !== "whatsapp"; }).map(function (r) { return red(r, true); }).join("/") : toca(p) ? "Toca publicar" : p.estado === "aprobado" ? "Programado" : (ESTADOS[p.estado] || [p.estado])[0];
                var n = p.estado === "publicado" ? comentariosDe(p) : 0;
                return el("div", { class: "cp-hoy-f is-" + (ESTADOS[p.estado] || ["", "borrador"])[1] + (toca(p) ? " is-toca" : "") }, [
                    el("b", { class: "cp-hoy-h", text: hora(p.fecha_publicacion) }),
                    el("button", { type: "button", class: "cp-hoy-t", onclick: function () { abrir(p.id); } }, [(p.tipo === "video" ? "Video" : "Gráfica") + " · " + (p.titulo || p.idea.slice(0, 60))]),
                    el("span", { class: "cp-hoy-e", text: que + (n ? " · " + n + (n === 1 ? " comentario" : " comentarios") : "") }),
                    k ? el("a", { class: "lg-btn", href: links[k], target: "_blank", rel: "noopener", text: "Ver ↗" }) : null,
                    p.redes.indexOf("whatsapp") >= 0 && (A.historia || A.video) && (p.estado === "aprobado" || p.estado === "publicado") ? el("a", { class: "lg-btn", href: (A.video || A.historia).url, download: A.video ? "estado.mp4" : "estado.jpg", target: "_blank", rel: "noopener", text: "Descargar para Estado" }) : null
                ]);
            })));
            if (trabadas.length) cont.appendChild(el("p", { class: "lg-msg is-warn", text: "Para mañana hay " + trabadas.length + (trabadas.length === 1 ? " pieza que todavía no está aprobada" : " piezas que todavía no están aprobadas") + ": " + trabadas.map(function (p) { return "«" + (p.titulo || p.idea.slice(0, 40)) + "» (" + (ESTADOS[p.estado] || [p.estado])[0].toLowerCase() + ")"; }).join(", ") + ". Si no se aprueban, mañana queda un bache." }));
            else if (sinManana) cont.appendChild(el("p", { class: "lg-muted", text: "Mañana no hay nada programado." }));
        }
        return { vista: vista, agendaHoy: agendaHoy, cargar: cargar, abrir: abrir, piezaDe: piezaDe, api: api, datos: function () { return M.datos; }, error: function () { return M.error; }, alCambiar: function (f) { M.oyentes.push(f); }, redNombre: red };
    }
    window.CMCalendario = { crear: crear, REDES: REDES };
})();
