/* Lista de clientes de cada ATC (Atención al Cliente): los que le asignó el Jefe de ATC en el Plan de hoy.
   Pantalla simple, pensada para el celular: avance del día, lo que reportó en el mes, y por cliente
   Llamar, Mandar mensaje (WhatsApp con el texto y su nombre), guion, y «¿Cómo te fue?».
   Se monta desde comercial.js: window.ATC_milista.montar(contenedor, ctx)
   ctx = { yo, asignaciones, ultimas, gestiones, guiones, tareas, comisiones, llamar(tool, args), avisar(texto, tono), soloVer } */
(function () {
    "use strict";
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) {
            var v = attrs[k];
            if (k === "text") e.textContent = v;
            else if (k === "class") e.className = v;
            else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v);
            else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v);
        });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" || typeof h === "number" ? document.createTextNode(String(h)) : h); });
        return e;
    }
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
    function masDias(n) { var d = new Date(); d.setDate(d.getDate() + n); return iso(d); }
    var hoy = function () { return iso(new Date()); };
    function corta(s) { var p = String(s || "").slice(0, 10).split("-"); return p.length === 3 ? p[2] + "/" + p[1] : "—"; }
    function hora(s) { var d = new Date(String(s || "")); return isNaN(d) ? "" : pad(d.getHours()) + ":" + pad(d.getMinutes()); }
    /* Teléfono para llamar y WhatsApp, con el código de cada país: Bolivia 591 (8 dígitos), Paraguay 595 (09xx xxx xxx). */
    function digitos(t) {
        var d = String(t || "").replace(/\D/g, "");
        if (!d) return "";
        if (window.CM_PAIS === "paraguay") {
            if (d.indexOf("595") !== 0) { d = d.replace(/^0+/, ""); if (d.length === 9) d = "595" + d; }
            return d.length >= 11 && d.length <= 15 ? d : "";
        }
        if (d.length === 8) d = "591" + d;
        return d.length >= 10 ? d : "";
    }
    function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
    function fechaLarga() { var t = new Date().toLocaleDateString("es-BO", { weekday: "long", day: "numeric", month: "long" }); return t.charAt(0).toUpperCase() + t.slice(1); }
    /* Ícono (iconos.js); si no cargó, nada. */
    function ico(n, c) { return window.CMI ? window.CMI(n, c) : null; }
    /* Con la regla nueva (atc-regla.js) cada venta paga según el tipo de cliente: ya no hay un monto fijo por venta. */
    function reglaNueva() { return !!window.ATC_regla && ATC_regla.rige(hoy()); }
    /* Período de pago de comisiones: del 26 del mes anterior al 25 (se cobra lo confirmado hasta el 25). */
    var COMISION = window.CM_COMISION || 5;
    function periodoPago(base) {
        var d = base ? new Date(base + "T12:00:00") : new Date(), y = d.getFullYear(), m = d.getMonth();
        var ini = d.getDate() <= 25 ? new Date(y, m - 1, 26) : new Date(y, m, 26), fin = d.getDate() <= 25 ? new Date(y, m, 25) : new Date(y, m + 1, 25);
        return { desde: iso(ini), hasta: iso(fin) };
    }
    var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    function fechaCorta(s) { var p = String(s).split("-"); return Number(p[2]) + " de " + MESES[Number(p[1]) - 1]; }
    /* El monto ganado sube contando (como un marcador) cuando aumenta. */
    function contar(nodo, hasta) {
        var desde = M.mostrado == null ? hasta : M.mostrado; M.mostrado = hasta;
        if (desde === hasta || window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) { nodo.textContent = (window.CM_MONEDA || "Bs") + " " + hasta.toLocaleString("es-BO"); return; }
        var t0 = null, dur = 1200;
        (function paso(t) { t0 = t0 || t; var k = Math.min(1, (t - t0) / dur), v = Math.round(desde + (hasta - desde) * (1 - Math.pow(1 - k, 3)));
            nodo.textContent = (window.CM_MONEDA || "Bs") + " " + v.toLocaleString("es-BO"); if (k < 1) requestAnimationFrame(paso); else if (hasta > desde) { nodo.classList.add("is-sube"); setTimeout(function () { nodo.classList.remove("is-sube"); }, 900); } })(performance.now());
    }
    var bs = function (n) { return (window.CM_MONEDA || "Bs") + " " + Math.round(Number(n) || 0).toLocaleString("es-BO"); };

    /* «¿Cómo te fue?» → resultado del CRM y cuándo vuelve a aparecer. */
    var RES = [
        { id: "agendado", texto: "Compró o va a pagar" + (reglaNueva() ? "" : " · +" + bs(COMISION) + " para vos"), final: true, grande: true, ico: "check" },
        { id: "interesado", texto: "Lo va a pensar", seguir: 2, ico: "reloj" },
        { id: "no_contesta", texto: "Sin respuesta, le escribí", seguir: 1, ico: "mensaje" },
        { id: "no_interesado", texto: "No le interesa", final: true, ico: "x" },
        { id: "ya_activo", texto: "Ya estaba activo antes de contactarlo", final: true, ico: "usuarioOk" },
        { id: "numero_errado", texto: "No contactar (lo pidió o número equivocado)", final: true, ancho: true, ico: "prohibido" }
    ];
    var RESX = {}; RES.forEach(function (r) { RESX[r.id] = r; });
    var LISTA_CRM = { vencen: "por_vencer", nunca: "en_riesgo", riesgo: "en_riesgo", v1: "vencidos", v16: "vencidos", v46: "vencidos", v91: "vencidos", pases: "vencidos", cumple: "otro" };
    var INTENTO = ["Primer contacto", "Segundo contacto", "Tercer contacto", "Cuarto contacto"];

    var M = { cont: null, ctx: null, canal: {}, filtro: "pendientes", guardando: {}, buscar: "", abierto: {}, ver: 10, correos: {}, editCorreo: {} };
    /* Listas del día (las reparte el servidor, functions/auto.js «basicas»). El bloque sale de la fecha de vencimiento y del día de hoy. */
    var BLOQUES = [["hoy", "Vencen hoy"], ["ayer", "Vencieron ayer"], ["semana", "Vencieron en la semana"], ["prox", "Vencen mañana y pasado"], ["volver", "Volver a llamar"], ["jefa", "Lista de la Jefa"]];
    function bloqueDe(c) {
        if (c.vence) {
            var d = Math.round((Date.parse(c.vence + "T12:00:00Z") - Date.parse(hoy() + "T12:00:00Z")) / 864e5);
            if (d === 0) return "hoy"; if (d === -1) return "ayer"; if (d < 0 && d >= -7) return "semana"; if (d > 0 && d <= 2) return "prox";
        }
        return c.estado === "seguir" ? "volver" : "jefa";
    }
    var DE_A = 10; /* tarjetas por tanda: se ven 10 y se cargan 10 más al bajar (o con «Ver más») */

    function misClientes() {
        var ctx = M.ctx, yo = ctx.yo && ctx.yo.key, ult = {};
        (ctx.ultimas || []).forEach(function (g) { ult[g.key_cliente] = g; });
        return (ctx.asignaciones || []).filter(function (a) { return a.lote && a.key_ejecutiva === yo && Number(a.estado == null ? 1 : a.estado) > 0 && !a.renovo; }).map(function (a) {
            var g = ult[a.key_cliente], tocado = g && String(g.fecha_on) >= String(a.fecha_on);
            var r = tocado ? RESX[g.resultado] : null, estado = "pendiente";
            if (tocado) {
                if (r && r.final) estado = "hecho";
                else if (g.proximo_seguimiento && g.proximo_seguimiento <= hoy()) estado = "seguir";
                else if (g.proximo_seguimiento) estado = "espera";
                else estado = "hecho";
            }
            var c = Object.assign({}, a, { ultima: tocado ? g : null, estado: estado, intentos: tocado ? (g.contactos || 1) : 0 });
            c.bloque = bloqueDe(c); c.nb = BLOQUES.map(function (b) { return b[0]; }).indexOf(c.bloque); return c;
        }).sort(function (x, y) { return x.nb - y.nb || (x.estado === "seguir" ? 0 : 1) - (y.estado === "seguir" ? 0 : 1) || (x.orden || 0) - (y.orden || 0); });
    }

    /* ---------- Correo ---------- */
    function correoDe(c) { return M.correos[c.key_cliente] || c.correo || ""; }
    function mailto(c, msj) {
        var asunto = "Calistenia Company" + (c.sucursal ? " " + c.sucursal : "") + " · " + (String(c.cliente || "").split(" ")[0] || "Hola");
        return "mailto:" + encodeURIComponent(correoDe(c)) + "?subject=" + encodeURIComponent(asunto) + "&body=" + encodeURIComponent(msj || "");
    }
    function filaCorreo(c) {
        var k = c.key_cliente, co = correoDe(c);
        if (co && !M.editCorreo[k]) return el("p", { class: "ml-correo-t" }, [ico("correo"), " " + co + " ", !M.ctx.soloVer ? el("button", { type: "button", class: "ml-link", text: "Cambiar", onclick: function () { M.editCorreo[k] = true; pintar(); } }) : null]);
        if (M.ctx.soloVer && !M.ctx.gestionar) return null;
        if (!M.editCorreo[k]) return el("p", { class: "ml-correo-t" }, [el("button", { type: "button", class: "ml-link", text: "+ Agregar correo", onclick: function () { M.editCorreo[k] = true; pintar(); } })]);
        var inp = el("input", { type: "email", class: "ml-correo-in", placeholder: "nombre@gmail.com", value: co, maxlength: "120", "aria-label": "Correo de " + (c.cliente || "") });
        var guardar = function () {
            var v = inp.value.trim();
            M.ctx.llamar("comercial_correo_guardar", { key_cliente: k, correo: v }).then(function (x) {
                M.correos[k] = (x && x.data && x.data.correo) || v.toLowerCase(); M.editCorreo[k] = false; M.ctx.avisar("Correo guardado: " + M.correos[k]); pintar();
            }, function (e) { M.ctx.avisar((e && e.message) || "No se pudo guardar el correo.", "bad"); });
        };
        inp.addEventListener("keydown", function (e) { if (e.key === "Enter") guardar(); });
        return el("p", { class: "ml-correo-t is-edit" }, [inp, el("button", { type: "button", class: "ml-btn", text: "Guardar", onclick: guardar }), el("button", { type: "button", class: "ml-link", text: "Cancelar", onclick: function () { M.editCorreo[k] = false; pintar(); } })]);
    }

    function registrar(c, res) {
        if (M.guardando[c.key_cliente] || M.ctx.soloVer) return;
        M.guardando[c.key_cliente] = true;
        var r = RESX[res], canal = M.canal[c.key_cliente] || "llamada";
        var args = { key_cliente: c.key_cliente, cliente: c.cliente, sucursal: c.sucursal, lista: LISTA_CRM[c.grupo] || "otro", canal: canal, resultado: res,
            nota: res === "agendado" ? "Compró o va a pagar" : null, proximo_seguimiento: r.seguir ? masDias(r.seguir) : null };
        pintar();
        M.ctx.llamar("comercial_gestion_registrar", args).then(function (x) {
            var g = Object.assign({ key_cliente: c.key_cliente, fecha_on: new Date().toISOString(), contactos: (c.intentos || 0) + 1, key_ejecutiva: M.ctx.yo.key }, (x && x.data) || args);
            var arr = M.ctx.ultimas || (M.ctx.ultimas = []);
            for (var i = arr.length - 1; i >= 0; i--) if (arr[i].key_cliente === c.key_cliente) arr.splice(i, 1);
            arr.push(g);
            (M.ctx.gestiones || (M.ctx.gestiones = [])).push(g);
            M.ctx.avisar(res === "agendado" ? "¡Bien! " + c.cliente + " compra. " + (reglaNueva() ? "Cobralo en tu caja y se suma a tu comisión." : "Cuando se registre la venta, suman " + bs(COMISION) + " a tu comisión.")
                : c.cliente + ": " + r.texto + (r.seguir ? ". Vuelve a aparecer el " + corta(masDias(r.seguir)) + "." : "."), "ok");
        }).catch(function (e) {
            M.ctx.avisar("No se guardó (" + c.cliente + "): " + ((e && e.message) || e), "bad");
        }).then(function () { M.guardando[c.key_cliente] = false; pintar(); });
    }

    function rellenar(t, c) {
        var nombre = String(c.cliente || "").trim().split(/\s+/)[0] || "";
        nombre = nombre.charAt(0).toUpperCase() + nombre.slice(1).toLowerCase();
        return String(t || "").replace(/\{nombre\}/g, nombre).replace(/\{sucursal\}/g, c.sucursal || "").replace(/\{promo\}/g, promoEnFrase(c.promo)).replace(/\{atc\}/g, nombreAtc());
    }
    /* «Promo Reactívate…» dentro de una frase va en minúscula; «PLAN MENSUAL…» queda igual. */
    function promoEnFrase(p) { p = String(p || ""); return /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]/.test(p) && !/^(Promo|Plan)\b/.test(p) ? p.charAt(0).toLowerCase() + p.slice(1) : p; }
    function nombreAtc() {
        var n = String((M.ctx.yo && M.ctx.yo.nombre) || "").trim().split(/\s+/)[0] || "";
        return n ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : "el equipo";
    }
    /* Guion de llamada de cada grupo (vendedor de primera: saludo con energía, conexión, oferta, cierre con dos opciones
       y respuestas a las objeciones típicas). Si el Jefe de ATC escribió un guion propio, se muestra además. */
    var CIERRE = "\n\nSi dice «lo voy a pensar»: «¡Claro! ¿Qué es lo que te hace dudar: el precio o el horario?» Resolvé eso y volvé a cerrar.\nSi dice «no tengo tiempo»: «Justamente por eso tenemos clases de una hora en varios horarios. ¿Cuál te queda mejor?»\n{caro}Cerrá siempre con dos opciones (¿hoy o mañana?, ¿mañana o tarde?), nunca con un «¿sí o no?».";
    var GUIONES = {
        vencen: "1. «¡Hola {nombre}! Te habla {atc} de Calistenia {sucursal}, ¿cómo estás? ¿Tenés un minutito?»\n2. «Te llamo porque tu plan vence pronto y me encanta cómo venís entrenando. ¿Cómo te sentís con tus avances?» (Escuchá y felicitá su avance.)\n3. «Para que no cortes el ritmo, si renovás antes tenés {promo}»\n4. Cierre: «¿Te lo dejo listo hoy o preferís pasar mañana por caja?»",
        nunca: "1. «¡Hola {nombre}! Te habla {atc} de Calistenia {sucursal}. ¡Qué bueno tenerte con nosotros! ¿Cómo estás?»\n2. «Vi que tu plan ya está activo y todavía no pudiste venir. ¿Qué te complicó?» (Escuchá: horario, miedo a no poder, trabajo.)\n3. «Tranqui, a todos nos pasa al principio. Las clases son para todos los niveles y el coach te acompaña desde cero.»\n4. Cierre: «¿Te anoto para mañana en la mañana o en la tarde?»",
        v1: "1. «¡Hola {nombre}! Te habla {atc} de Calistenia {sucursal}. ¡Te extrañamos!»\n2. «Tu plan terminó hace poquito y sería una pena perder lo que avanzaste. ¿Qué te gustó más de entrenar con nosotros?»\n3. «Para que vuelvas esta semana te guardé {promo}»\n4. Cierre: «¿Te reservo tu lugar para mañana o pasado?»",
        pases: "1. «¡Hola {nombre}! Te habla {atc} de Calistenia {sucursal}. ¡Gracias por venir a entrenar con nosotros!»\n2. «¿Qué te pareció la clase?» (Escuchá y reforzá lo bueno.)\n3. «Te cuento algo que te conviene: con {promo} Entrenás todo el mes sin pagar cada día.»\n4. Cierre: «¿Te lo activo hoy para que arranques esta semana?»",
        v16: "1. «¡Hola {nombre}! Te habla {atc} de Calistenia {sucursal}. ¡Hace rato no te vemos!»\n2. «¿Cómo estás? ¿Seguís entrenando por tu cuenta?» (Escuchá.)\n3. «Tenemos una promo solo para quienes ya entrenaron con nosotros: {promo} Es por pocos días.»\n4. Cierre: «¿Te la reservo a tu nombre para que pases esta semana?»",
        riesgo: "1. «¡Hola {nombre}! Te habla {atc} de Calistenia {sucursal}. ¿Cómo estás?»\n2. «Hace unos días que no te vemos y queríamos saber si está todo bien.» (Escuchá con interés de verdad.)\n3. «Tu plan sigue activo, ¡aprovechémoslo! Si el horario se te complicó, te busco uno que te acomode.»\n4. Cierre: «¿Te anoto esta semana en la mañana o en la tarde?»",
        cumple: "1. «¡Hola {nombre}! Te habla {atc} de Calistenia {sucursal}. ¡Feliz cumpleaños!» (Con mucha alegría.)\n2. «Todo el equipo te manda un abrazo. ¿Lo vas a celebrar?»\n3. «Queremos regalarte algo: {promo}»\n4. Cierre: «¿Te lo activo para que lo estrenes esta semana?»",
        v46: "1. «¡Hola {nombre}! Te habla {atc} de Calistenia {sucursal}. ¡Cuánto tiempo!»\n2. «¿Cómo estás? ¿Qué te hizo dejar de venir?» (Escuchá y no discutas.)\n3. «Para que la vuelta sea más fácil tenemos {promo} Si venís con alguien, mejor todavía.»\n4. Cierre: «¿Te animás a venir esta semana? ¿Con alguien o te anoto primero a vos?»",
        v91: "1. «¡Hola {nombre}! Te habla {atc} de Calistenia {sucursal}. Estamos invitando a quienes ya entrenaron con nosotros a volver y me acordé de vos.»\n2. «¿Seguís haciendo ejercicio?» (Escuchá.)\n3. «Tenemos {promo} Es ideal para volver con alguien y motivarse juntos.»\n4. Cierre: «¿Con quién te animarías a venir?»"
    };
    /* Listas del día: van sin promo cargada, así que el guion no promete ninguna. */
    var SIN_PROMO = {
        vencen: "1. «¡Hola {nombre}! Te habla {atc} de Calistenia {sucursal}, ¿cómo estás? ¿Tenés un minutito?»\n2. «Tu plan está por vencer y no quiero que cortes el ritmo. ¿Cómo te sentís con tus avances?» (Escuchá y felicitá.)\n3. «Te cuento los planes que tenemos ahora y vemos cuál te conviene.»\n4. Cierre: «¿Lo renovamos hoy o cuando vengas a tu próxima clase?»",
        v1: "1. «¡Hola {nombre}! Te habla {atc} de Calistenia {sucursal}. ¡Te extrañamos!»\n2. «Tu plan terminó hace poquito y sería una pena perder lo que avanzaste. ¿Qué pasó, se te complicó algo?» (Escuchá.)\n3. «Te cuento los planes que tenemos ahora y te busco un horario que te quede bien.»\n4. Cierre: «¿Te espero mañana o pasado?»",
        pases: "1. «¡Hola {nombre}! Te habla {atc} de Calistenia {sucursal}. ¡Gracias por venir a entrenar con nosotros!»\n2. «¿Qué te pareció la clase?» (Escuchá y reforzá lo bueno.)\n3. «Con un plan mensual entrenás todo el mes sin pagar cada día. ¿Te cuento cuáles tenemos?»\n4. Cierre: «¿Te lo activo hoy o mañana?»"
    };
    function guionPara(c) {
        if (!c.promo && SIN_PROMO[c.grupo]) return rellenar(SIN_PROMO[c.grupo] + CIERRE.replace("{caro}", ""), c);
        var base = GUIONES[c.grupo] || GUIONES.v1, yaPago = c.grupo === "nunca" || c.grupo === "riesgo";
        var cierre = CIERRE.replace("{caro}", yaPago ? "" : "Si dice «está caro»: «Sale menos de " + (window.CM_PAIS === "paraguay" ? "Gs 14.000" : "Bs 9") + " por día, menos que un refresco. Y la promo es solo por estos días.»\n");
        return rellenar(base + cierre, c).replace(/\s+([,.?!])/g, "$1");
    }
    function guionJefe(c) {
        var g = (M.ctx.guiones || [])[0];
        return g && g.guion_llamada ? rellenar(g.guion_llamada, c) : "";
    }
    function mensajeDe(c) { return rellenar(c.mensaje || "", c); }

    /* El arte del grupo se pega en el WhatsApp: el enlace de WhatsApp solo lleva texto, así que la imagen va al portapapeles. */
    function nombreArte(c) {
        return "calistenia-" + String(c.grupo_titulo || c.grupo || "arte").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() + ".jpg";
    }
    function copiarArte(f, avisar) {
        if (!navigator.clipboard || !window.ClipboardItem) { avisar("Este navegador no copia imágenes: tocá «Bajar el arte» y adjuntalo."); return; }
        var png = new Promise(function (ok, mal) {
            var im = new Image();
            im.onload = function () {
                var cv = document.createElement("canvas");
                cv.width = im.naturalWidth; cv.height = im.naturalHeight;
                cv.getContext("2d").drawImage(im, 0, 0);
                cv.toBlob(function (b) { if (b) ok(b); else mal(new Error("sin imagen")); }, "image/png");
            };
            im.onerror = function () { mal(new Error("sin imagen")); };
            im.src = f;
        });
        navigator.clipboard.write([new ClipboardItem({ "image/png": png })]).then(function () {
            avisar("Arte copiado. En WhatsApp tocá el clip o pegá con Ctrl+V (Cmd+V) y mandalo con el mensaje.");
        }, function () {
            avisar("No se pudo copiar el arte. Tocá «Bajar el arte» y adjuntalo.");
        });
    }
    function tarjeta(c) {
        var tel = digitos(c.telefono), wa = tel ? "https://wa.me/" + tel : "", g = c.ultima, guardando = M.guardando[c.key_cliente];
        var marcar = function (canal) { return function () { M.canal[c.key_cliente] = canal; }; };
        var arte = window.ATC_fotos && c.grupo ? ATC_fotos.fotoGrupo(c.grupo) : null;
        var avisoArte = el("span", { class: "ml-dato" });
        var avisar = function (t) { avisoArte.textContent = t; };
        var guion = guionPara(c), propio = guionJefe(c), msj = mensajeDe(c);
        var hecho = c.estado === "hecho" || c.estado === "espera";
        var cuerpo = [
            el("div", { class: "ml-cab" }, [el("span", { class: "ml-intento" + (c.intentos ? " is-repite" : ""), text: INTENTO[Math.min(c.intentos, 3)] }), c.sucursal ? el("span", { class: "ml-suc" }, [ico("lugar"), c.sucursal]) : null]),
            el("h3", { class: "ml-nombre", text: c.cliente || "Cliente" }),
            el("p", { class: "ml-dato", text: [c.dato ? c.dato.charAt(0).toUpperCase() + c.dato.slice(1) : null, c.grupo_titulo].filter(Boolean).join(" · ") }),
            c.promo || c.paquete_nombre ? el("div", { class: "ml-oferta" }, [
                c.promo ? el("p", { class: "ml-ofrece" }, [ico("etiqueta"), el("span", {}, [el("b", { text: "Ofrecé " }), c.promo])]) : null,
                c.paquete_nombre ? el("p", { class: "ml-exclusivo" }, [ico("candado"), el("span", {}, [el("b", { text: "Paquete exclusivo " }), c.paquete_nombre])]) : null
            ]) : null
        ];
        if (hecho && !M.abierto[c.key_cliente]) {
            cuerpo.push(el("div", { class: "ml-hecho" }, [
                el("span", { class: "ml-res-chip is-" + (g && g.resultado === "agendado" ? "ok" : "muted") }, [ico(g && RESX[g.resultado] ? RESX[g.resultado].ico : "check"), (g ? (RESX[g.resultado] || { texto: g.resultado }).texto : "") + (g ? " · " + corta(g.fecha_on) + " " + hora(g.fecha_on) : "")]),
                c.estado === "espera" && g && g.proximo_seguimiento ? el("span", { class: "ml-dato", text: "Vuelve a aparecer el " + corta(g.proximo_seguimiento) }) : null,
                !M.ctx.soloVer ? el("button", { type: "button", class: "ml-link", text: "Cambiar", onclick: function () { M.abierto[c.key_cliente] = true; pintar(); } }) : null
            ]));
            if (M.ctx.gestionar) cuerpo.push(barraJefe(c));
            return el("article", { class: "ml-cli is-hecho" }, cuerpo);
        }
        cuerpo.push(
            el("p", { class: "ml-paso", text: "Llamá primero. Si no atiende, mandá el mensaje por WhatsApp o por correo." }),
            el("div", { class: "ml-acc" }, [
                tel ? el("a", { class: "ml-btn ml-llamar", href: "tel:+" + tel, onclick: marcar("llamada") }, [ico("telefono"), "Llamar"]) : el("span", { class: "ml-dato", text: "Sin teléfono válido" }),
                wa ? el("a", { class: "ml-btn ml-wa", href: wa + "?text=" + encodeURIComponent(msj), target: "_blank", rel: "noopener", onclick: function () { marcar("whatsapp")(); if (arte) copiarArte(arte, avisar); } }, [ico("whatsapp", "cmi-wa"), "WhatsApp"]) : null,
                correoDe(c) ? el("a", { class: "ml-btn ml-correo", href: mailto(c, msj), onclick: marcar("correo") }, [ico("correo"), "Correo"]) : null
            ]),
            arte ? el("div", { class: "ml-arte-cli", style: "display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:8px 0" }, [
                el("img", { src: arte, alt: "Arte de " + (c.grupo_titulo || c.grupo), style: "width:96px;height:96px;object-fit:contain" }),
                el("div", { style: "display:flex;gap:6px;flex-wrap:wrap" }, [
                    el("button", { type: "button", class: "ml-btn", text: "Copiar arte para WhatsApp", onclick: function () { copiarArte(arte, avisar); } }),
                    el("a", { class: "ml-btn", href: arte, download: nombreArte(c), text: "Bajar el arte" })
                ]),
                avisoArte
            ]) : null,
            filaCorreo(c),
            guion ? el("details", { class: "ml-det" }, [el("summary", {}, [ico("guion"), "Guion de la llamada", ico("flecha", "ml-chev")]), el("p", { text: guion })]) : null,
            propio ? el("details", { class: "ml-det" }, [el("summary", {}, [ico("nota"), "Guion del Jefe de ATC", ico("flecha", "ml-chev")]), el("p", { text: propio })]) : null,
            msj ? el("details", { class: "ml-det ml-det-wa" }, [el("summary", {}, [ico("whatsapp"), "Mensaje que se envía", ico("flecha", "ml-chev")]), el("p", { class: "ml-burbuja", text: msj })]) : null
        );
        if (!M.ctx.soloVer) cuerpo.push(el("div", { class: "ml-res" }, [
            el("p", { class: "ml-res-t", text: "¿Cómo te fue?" }),
            el("div", { class: "ml-res-b" }, RES.map(function (r) {
                return el("button", { type: "button", class: "ml-r" + (r.grande ? " is-compra" : "") + (r.ancho ? " is-ancho" : ""), disabled: guardando, onclick: function () { M.abierto[c.key_cliente] = false; registrar(c, r.id); } }, [ico(r.ico), el("span", { text: r.texto })]);
            }))
        ]));
        if (M.ctx.gestionar) cuerpo.push(barraJefe(c));
        return el("article", { class: "ml-cli" + (c.intentos ? " is-repite" : "") }, cuerpo);
    }

    /* Tarjeta de incentivo: lo que lleva ganado hasta el corte del 25, lo que falta confirmar, su meta y los días que quedan. */
    function incentivo(ctx, per, reportadas, conf, confHoy) {
        var ganado = conf * COMISION, porConf = Math.max(0, reportadas - conf), metaV = Math.max(0, Number(ctx.yo.meta_mensual) || 0);
        var dias = Math.max(0, Math.round((new Date(per.hasta + "T12:00:00") - new Date(hoy() + "T12:00:00")) / 864e5));
        var monto = el("b", { class: "ml-inc-monto" }); contar(monto, ganado);
        var partes = [
            el("div", { class: "ml-inc-top" }, [
                el("div", {}, [el("span", { class: "ml-inc-lbl", text: ctx.soloVer ? "Lleva ganado" : "Llevás ganado" }), monto,
                    el("span", { class: "ml-inc-sub", text: conf + (conf === 1 ? " venta confirmada" : " ventas confirmadas") + (confHoy ? " · +" + bs(confHoy * COMISION) + " hoy" : "") })]),
                el("div", { class: "ml-inc-corte" }, [el("span", { text: "Corte" }), el("b", { text: fechaCorta(per.hasta) }), el("small", { text: dias === 0 ? "es hoy" : dias === 1 ? "falta 1 día" : "faltan " + dias + " días" })])
            ]),
            el("p", { class: "ml-inc-regla" }, [el("b", { text: "Cada venta: +" + bs(COMISION) + ". " }), "Se cobra todo lo confirmado del " + fechaCorta(per.desde) + " al " + fechaCorta(per.hasta) + ". Sin tope: cuanto más vendés, más acumulás."])
        ];
        if (porConf) partes.push(el("p", { class: "ml-inc-pend" }, ["Por confirmar: ", el("b", { text: "+" + bs(porConf * COMISION) }), " (" + porConf + (porConf === 1 ? " venta reportada: se suma cuando se cobre en caja)." : " ventas reportadas: se suman cuando se cobren en caja).")]));
        if (metaV) {
            var p = Math.min(100, Math.round(conf / metaV * 100)), falta = Math.max(0, metaV - conf);
            partes.push(el("div", { class: "ml-inc-meta" }, [
                el("div", { class: "ml-inc-meta-t" }, [el("span", { text: "Meta: " + metaV + " ventas" }), el("b", { text: falta ? "Te faltan " + falta : "¡Meta cumplida!" })]),
                el("span", { class: "ml-inc-barra" }, [el("i", { style: "width:" + p + "%" })]),
                el("small", { text: falta ? (dias > 0 ? "Son unas " + Math.ceil(falta / Math.max(1, dias)) + " por día hasta el corte. " : "") + "Con la meta llegás a " + bs(metaV * COMISION) + "." : "Todo lo que vendas de acá al corte sigue sumando." })
            ]));
        }
        return el("section", { class: "ml-inc" + (metaV && conf >= metaV ? " is-meta" : "") }, partes);
    }

    /* Solo para el Jefe de ATC en «Ver una lista»: quitar al cliente o pasarlo a otra chica. */
    function barraJefe(c) {
        var g = M.ctx.gestionar, otras = (g.equipo || []).filter(function (e) { return e.key !== M.ctx.yo.key; });
        var sel = el("select", { class: "ml-pasar", "aria-label": "Pasar a otra ATC", onchange: function (e) {
            var k = e.target.value; if (!k) return;
            var quien = otras.filter(function (x) { return x.key === k; })[0];
            if (!confirm("¿Pasar a " + c.cliente + " a la lista de " + quien.nombre + "?")) { e.target.value = ""; return; }
            g.pasar(c, k);
        } }, [el("option", { value: "", text: "Pasar a otra ATC…" })].concat(otras.map(function (e) { return el("option", { value: e.key, text: e.nombre + ((e.sucursales || []).length ? " · " + e.sucursales.join(", ") : "") }); })));
        return el("div", { class: "ml-jefe" }, [
            el("button", { type: "button", class: "ml-quitar", onclick: function () { if (confirm("¿Quitar a " + c.cliente + " de la lista de " + M.ctx.yo.nombre + "?")) g.quitar(c); } }, [ico("x"), "Quitar de la lista"]),
            otras.length ? sel : null
        ]);
    }

    /* Clientes que ella marcó «compró» y todavía no aparecen cobrados. */
    function porConfirmar(mias, conf, per) {
        var ya = {}, n = {}; conf.forEach(function (c) { ya[c.key_cliente] = 1; });
        mias.forEach(function (g) { if (g.resultado === "agendado" && String(g.fecha_on).slice(0, 10) >= per.desde && !ya[g.key_cliente]) n[g.key_cliente] = 1; });
        return Object.keys(n).length;
    }

    function pintar() {
        var cont = M.cont; if (!cont) return;
        var ctx = M.ctx, y = window.scrollY;
        cont.textContent = "";
        var todos = misClientes(), h = hoy();
        /* Hasta 40 por día (atc-cupo.js): lo demás espera y entra solo otro día. */
        var cupo = ATC_cupo.dia(ctx.asignaciones, ATC_cupo.indice(ctx.ultimas), h, ctx.yo.key), deHoy = {};
        cupo.pendientes.forEach(function (a) { deHoy[a.key_cliente] = 1; });
        var pend = todos.filter(function (c) { return (c.estado === "pendiente" || c.estado === "seguir") && deHoy[c.key_cliente]; });
        var completo = cupo.contactos >= ATC_cupo.TOPE;
        var hechos = todos.filter(function (c) { return c.estado === "hecho" || c.estado === "espera"; });
        var mias = (ctx.gestiones || []).filter(function (g) { return g.key_ejecutiva === ctx.yo.key; });
        var hoyG = mias.filter(function (g) { return String(g.fecha_on).slice(0, 10) === h; });
        var clientesHoy = {}; hoyG.forEach(function (g) { clientesHoy[g.key_cliente] = 1; });
        var contactosHoy = Object.keys(clientesHoy).length, ventasHoy = hoyG.filter(function (g) { return g.resultado === "agendado"; }).length;
        var per = periodoPago(), hastaHoy = h < per.hasta ? h : per.hasta;
        var reportadas = mias.filter(function (g) { return g.resultado === "agendado" && String(g.fecha_on).slice(0, 10) >= per.desde && String(g.fecha_on).slice(0, 10) <= hastaHoy; }).length;
        var confirmadas = (ctx.comisiones || []).filter(function (x) { return !x.anulada && x.key_ejecutiva === ctx.yo.key && String(x.fecha_venta).slice(0, 10) >= per.desde && String(x.fecha_venta).slice(0, 10) <= per.hasta; });
        var confHoy = confirmadas.filter(function (x) { return String(x.fecha_venta).slice(0, 10) === h; }).length;
        var meta = contactosHoy + pend.length || ATC_cupo.TOPE;
        var lista0 = todos[0] || {};

        /* Encabezado: quién, qué día y cómo va */
        cont.appendChild(el("header", { class: "ml-top" }, [
            el("div", { class: "ml-quien" }, [el("b", { text: "Calistenia · Atención al Cliente" }), el("span", { text: [String(ctx.yo.nombre || "").toUpperCase(), lista0.sucursal, lista0.lista_n ? (lista0.lista_n === 2 ? "tarde" : "mañana") : null].filter(Boolean).join(", ") })]),
            el("h2", { class: "ml-fecha", text: fechaLarga() }),
            el("div", { class: "ml-segs", "aria-hidden": "true" }, Array.from({ length: Math.min(meta, 60) }, function (_, i) { return el("i", { class: i < Math.round(Math.min(contactosHoy, meta) / meta * Math.min(meta, 60)) ? "is-on" : "" }); })),
            el("div", { class: "ml-cuenta" }, [el("span", {}, [el("b", { text: String(contactosHoy) }), " de " + meta + " contactos hechos hoy"]), el("span", { text: ventasHoy + (ventasHoy === 1 ? " venta hoy" : " ventas hoy") })]),
            window.ATC_tablero ? ATC_tablero.armar({ yo: ctx.yo, comisiones: (ctx.comisiones || []).filter(function (x) { return x.key_ejecutiva === ctx.yo.key; }), periodo: per, hoy: h, avance: ctx.avance, fijo: ctx.fijo, soloVer: ctx.soloVer, pendientes: pend.length,
                porConfirmar: porConfirmar(mias, confirmadas, per) }) : incentivo(ctx, per, reportadas, confirmadas.length, confHoy)
        ]));

        var nota = todos.map(function (c) { return c.nota_jefa; }).filter(Boolean)[0];
        if (nota) cont.appendChild(el("div", { class: "ml-nota" }, [ico("nota"), el("div", {}, [el("b", { text: "Del Jefe de ATC" }), el("span", { text: nota })])]));
        var tareas = (ctx.tareas || []).filter(function (t) { return !t.hecha; });
        tareas.forEach(function (t) {
            cont.appendChild(el("div", { class: "ml-nota is-tarea" }, [ico("lista"), el("div", {}, [el("b", { text: "Tarea" }), el("span", { text: t.titulo + (t.indicaciones ? " — " + t.indicaciones : "") })]),
                !ctx.soloVer ? el("button", { type: "button", class: "ml-tarea-ok", text: "Marcar hecha", onclick: function () { ctx.llamar("comercial_tarea_completar", { key: t.key }).then(function () { t.hecha = true; pintar(); ctx.avisar("Tarea hecha."); }, function (e) { ctx.avisar((e && e.message) || "No se pudo", "bad"); }); } }) : null]));
        });
        /* Cola automática: cuando la ATC termina su lista (o no tiene), se le cargan solos los siguientes clientes de su sucursal. */
        if (pend.length) { M.cola = null; }
        else if (!ctx.soloVer && !M.cola && !completo) pedirCola();
        if (!pend.length && M.cola === "buscando") {
            cont.appendChild(el("div", { class: "co-urgente", role: "status" }, [el("b", { text: todos.length ? "¡Terminaste tu lista!" : "Buscando tu lista…" }), " Cargando tus próximos clientes…"]));
            if (!todos.length) return;
        }
        var ayuda = !ctx.soloVer && M.cola === "vacia" && !completo ? el("button", { type: "button", class: "co-btn co-btn-fuerte", style: "margin-top:8px", text: "Ayudar a otra sucursal (" + Math.min(20, ATC_cupo.TOPE - cupo.contactos) + " clientes)", onclick: function (ev) { ev.currentTarget.disabled = true; pedirCola(true); } }) : null;
        if (!todos.length) {
            if (ayuda) cont.appendChild(ayuda);
            cont.appendChild(el("div", { class: "co-urgente", role: "alert" }, [el("b", { text: "No tienes lista para hoy." }), M.cola === "vacia" ? " Ya no quedan clientes en la cola de tu sucursal. Avísale al Jefe de ATC: cada cliente que compra suma a tu comisión." : " Avísale al Jefe de ATC: cada cliente que compra suma a tu comisión."]));
            return;
        }
        if (!pend.length && M.cola !== "buscando" && ayuda) cont.appendChild(ayuda);
        if (!pend.length && completo) cont.appendChild(el("div", { class: "co-urgente", role: "status" }, [el("b", { text: "¡Completaste tus " + ATC_cupo.TOPE + " clientes de hoy!" }), " Mañana se te cargan los siguientes."]));
        else if (!pend.length && M.cola !== "buscando") cont.appendChild(el("div", { class: "co-urgente", role: "alert" }, [el("b", { text: "¡Terminaste tu lista!" }), M.cola === "vacia" ? " Ya no quedan clientes en la cola de tu sucursal: avísale al Jefe de ATC para que cargue más." : " Pídele más clientes al Jefe de ATC: más contactos, más comisión."]));
        else if (pend.length && pend.length < 5 && contactosHoy + pend.length < ATC_cupo.TOPE) cont.appendChild(el("div", { class: "co-urgente", role: "alert" }, [el("b", { text: "Te quedan " + pend.length + " clientes." }), " Avísale al Jefe de ATC para que te cargue más."]));

        var F = [["pendientes", "Pendientes (" + pend.length + ")"], ["hechos", "Hechos (" + hechos.length + ")"], ["ventas", "Mis ventas (" + confirmadas.filter(function (x) { return x.tipo !== "bono"; }).length + ")"], ["buscar", "Buscar"]];
        cont.appendChild(el("div", { class: "ml-tabs", role: "tablist" }, F.map(function (f) {
            return el("button", { type: "button", role: "tab", class: M.filtro === f[0] ? "is-on" : "", "aria-selected": M.filtro === f[0] ? "true" : "false", text: f[1], onclick: function () { M.filtro = f[0]; M.ver = DE_A; pintar(); } });
        })));
        if (M.filtro === "ventas") { cont.appendChild(misVentas(ctx, per, mias)); window.scrollTo(0, y); return; }
        var lista = M.filtro === "pendientes" ? pend : M.filtro === "hechos" ? hechos : [];
        if (M.filtro === "buscar") {
            var inp = el("input", { type: "search", class: "ml-buscar", placeholder: "Nombre, teléfono o correo", value: M.buscar, "aria-label": "Buscar cliente" });
            inp.addEventListener("input", function () { M.buscar = inp.value; M.ver = DE_A; clearTimeout(M.t); M.t = setTimeout(function () { pintar(); var b = M.cont.querySelector(".ml-buscar"); if (b) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); } }, 250); });
            cont.appendChild(inp);
            var q = norm(M.buscar).trim();
            lista = q ? todos.filter(function (c) { return norm(c.cliente + " " + c.telefono + " " + (c.correo || "")).indexOf(q) >= 0; }) : [];
        }
        if (!lista.length) cont.appendChild(el("p", { class: "ml-vacio", text: M.filtro === "pendientes" ? "No te quedan clientes pendientes." : M.filtro === "hechos" ? "Todavía no contactaste a nadie de esta lista." : (M.buscar ? "No hay clientes con ese nombre o teléfono." : "Escribe un nombre o un teléfono.") }));
        /* Bloques del día: la barra dice cuántos faltan en cada uno; tocando uno se ve solo ese. */
        if (M.filtro === "pendientes" && pend.length) {
            var cuantos = {}; pend.forEach(function (c) { cuantos[c.bloque] = (cuantos[c.bloque] || 0) + 1; });
            var hayDia = todos.some(function (c) { return c.vence; });
            var bs2 = BLOQUES.filter(function (b, i) { return cuantos[b[0]] || (hayDia && i < 4); });
            var hayEn = {}; todos.forEach(function (c) { hayEn[c.bloque] = 1; });
            if (M.bloque && !cuantos[M.bloque]) M.bloque = null;
            if (bs2.length > 1) cont.appendChild(el("div", { class: "ml-bloques", role: "group", "aria-label": "Listas del día" }, [["", "Todas"]].concat(bs2).map(function (b) {
                var n = b[0] ? cuantos[b[0]] || 0 : pend.length, on = (M.bloque || "") === b[0];
                return el("button", { type: "button", class: (on ? "is-on" : "") + (b[0] === "hoy" && n ? " is-hoy" : ""), "aria-pressed": on ? "true" : "false", disabled: !n, onclick: function () { M.bloque = b[0] || null; M.ver = DE_A; pintar(); } }, [el("b", { text: n ? String(n) : hayEn[b[0]] ? "✓" : "0" }), el("span", { text: b[1] })]);
            })));
            if (M.bloque) lista = pend.filter(function (c) { return c.bloque === M.bloque; });
        }
        var ul = el("div", { class: "ml-lista" }), previo = null;
        var visibles = lista.slice(0, M.ver);
        visibles.forEach(function (c) {
            if (M.filtro === "pendientes" && c.bloque !== previo) { previo = c.bloque; ul.appendChild(el("h3", { class: "ml-bloque-t", text: BLOQUES[c.nb][1] + " (" + lista.filter(function (x) { return x.bloque === c.bloque; }).length + ")" })); }
            ul.appendChild(tarjeta(c));
        });
        cont.appendChild(ul);
        if (lista.length > visibles.length) {
            var faltan = lista.length - visibles.length;
            var mas = el("button", { type: "button", class: "ml-mas", onclick: verMas }, ["Ver " + Math.min(DE_A, faltan) + " más ", el("span", { text: "(" + visibles.length + " de " + lista.length + ")" })]);
            cont.appendChild(mas);
            /* Al llegar al final de la lista se cargan solas las 10 siguientes. */
            if (window.IntersectionObserver) {
                if (M.obs) M.obs.disconnect();
                M.obs = new IntersectionObserver(function (e) { if (e[0].isIntersecting) { M.obs.disconnect(); verMas(); } }, { rootMargin: "200px" });
                M.obs.observe(mas);
            }
        } else if (lista.length > DE_A) cont.appendChild(el("p", { class: "ml-fin", text: "Son todos: " + lista.length + " clientes." }));
        window.scrollTo(0, y);
    }

    function verMas() { M.ver += DE_A; pintar(); }
    function pedirCola(ayudar) {
        var ctx = M.ctx; if (!ctx || !ctx.llamar) return;
        M.cola = "buscando";
        var cupo = ATC_cupo.dia(ctx.asignaciones, ATC_cupo.indice(ctx.ultimas), hoy(), ctx.yo.key).libre;   // solo lo que falta para llegar a 40
        if (!cupo) { M.cola = null; return; }
        ctx.llamar("comercial_cola_tomar", ayudar ? { ayudar: true, cupo: cupo } : { cupo: cupo }).then(function (r) {
            var d = (r && r.data) || r || {};
            if (d.tomados > 0) {
                M.cola = "cargada"; M.filtro = "pendientes"; M.ver = DE_A;
                if (ctx.avisar) ctx.avisar(d.ayuda ? "¡Gracias por ayudar! Se te cargaron " + d.tomados + " clientes de " + d.sucursal + ": las ventas y la comisión son tuyas." : "¡Nueva tanda! Se te cargaron " + d.tomados + " clientes más" + (d.sucursal ? " de " + d.sucursal : "") + ".");
                return ctx.recargar ? ctx.recargar() : null;
            }
            M.cola = "vacia"; pintar();
        }, function () { M.cola = "vacia"; pintar(); });
    }

    /* Mis ventas: quién compró (cliente y paquete), cuándo y quién lo cobró en caja; y lo reportado que todavía no se cobró. */
    function misVentas(ctx, per, mias) {
        var conf = (ctx.comisiones || []).filter(function (x) { var f = String(x.fecha_venta).slice(0, 10); return x.key_ejecutiva === ctx.yo.key && f >= per.desde && f <= per.hasta; })
            .sort(function (a, b) { return String(b.fecha_venta).localeCompare(String(a.fecha_venta)); });
        var ya = {}; conf.forEach(function (c) { ya[c.key_cliente] = 1; });
        var pend = mias.filter(function (g) { var f = String(g.fecha_on).slice(0, 10); return g.resultado === "agendado" && f >= per.desde && !ya[g.key_cliente]; })
            .sort(function (a, b) { return String(b.fecha_on).localeCompare(String(a.fecha_on)); });
        var tabla = function (cols, filas) {
            return el("div", { class: "ml-ventas-scroll" }, [el("table", { class: "ml-ventas" }, [el("thead", {}, [el("tr", {}, cols.map(function (c) { return el("th", { text: c }); }))]),
                el("tbody", {}, filas.map(function (f) { return el("tr", {}, f.map(function (v) { return el("td", { text: String(v) }); })); }))])]);
        };
        var box = el("div", { class: "ml-ventas-box" });
        box.appendChild(el("p", { class: "ml-vacio", text: "Ventas confirmadas del " + fechaCorta(per.desde) + " al " + fechaCorta(per.hasta) + ": " + conf.filter(function (c) { return !c.anulada && c.tipo !== "bono"; }).length + "." }));
        if (conf.length) box.appendChild(tabla(["Fecha", "Cliente", "Tipo", "Paquete", "Sucursal", "Cobró en caja", "Comisión"], conf.map(function (c) {
            return [fechaCorta(String(c.fecha_venta).slice(0, 10)), c.cliente || "—", window.ATC_regla && ATC_regla.TIPOS[c.tipo] || "Contactado", c.paquete || "—", c.sucursal || "—", c.cajero || "—", c.anulada ? "Anulada" + (c.motivo_anulacion ? ": " + c.motivo_anulacion : "") : bs(c.comision || COMISION)];
        })));
        if (pend.length) {
            box.appendChild(el("p", { class: "ml-vacio", text: "Reportadas por vos, esperando el cobro en caja (" + pend.length + "):" }));
            /* Los contactos traen solo la clave del cliente: el nombre y la sucursal salen de la lista asignada. */
            var asig = {}; (ctx.asignaciones || []).forEach(function (a) { asig[a.key_cliente || a.key] = a; });
            box.appendChild(tabla(["Reportada", "Cliente", "Sucursal", "Canal"], pend.map(function (g) { var a = asig[g.key_cliente] || {};
                return [fechaCorta(String(g.fecha_on).slice(0, 10)), g.cliente || a.cliente || "—", g.sucursal || a.sucursal || "—", g.canal || "—"]; })));
        }
        if (!conf.length && !pend.length) box.appendChild(el("p", { class: "ml-vacio", text: "Todavía no tenés ventas en este período." }));
        return box;
    }

    window.ATC_milista = {
        montar: function (cont, ctx) {
            if (!M.ctx || !ctx || (M.ctx.yo || {}).key !== (ctx.yo || {}).key) M.ver = DE_A;
            M.cont = cont; M.ctx = ctx;
            if (window.ATC_fotos && !M.fotosOn) { M.fotosOn = true; ATC_fotos.iniciar(); ATC_fotos.alCambiar(function () { if (M.cont) pintar(); }); }
            pintar();
        },
        RES: RES,
        periodoPago: periodoPago,
        _interno: { M: M, misClientes: misClientes, registrar: registrar }
    };
})();
