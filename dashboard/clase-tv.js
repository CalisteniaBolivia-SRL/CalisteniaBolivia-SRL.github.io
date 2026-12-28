/* =====================================================================================================
   Clase en pantalla · lo que muestra la tele mientras el entrenador da una clase por intervalos desde la app.
   - Escucha tv_clase/<código> (lo escribe la función claseTv cuando el entrenador aprieta play/pausa/parar).
   - Cuenta sola con el reloj del servidor: el documento dice en qué instante fue t = 0 (no se manda cada segundo).
   - Si alguien pidió conectarse desde la app, le pide a claseTv un PIN con el secreto del aparato y lo muestra.
   - Mientras hay clase, pantalla.js frena su lista; al parar, la retoma.
   Demo sin Firebase para mostrar cómo se ve: pantalla.html?demo=clase (o ?demo=pin). Usa ClaseLogica (clase-logica.js).
   ===================================================================================================== */
(function () {
    "use strict";
    var L = window.ClaseLogica;
    var NOMBRES = { prep: "Preparate", trabajo: "¡Dale!", descanso: "Descanso", descanso_ronda: "Descanso entre rondas", fin: "Clase terminada" };
    var COLOR = { prep: ["#FACC15", "#0A0A0B"], trabajo: ["#16A34A", "#FFFFFF"], descanso: ["#E30613", "#FFFFFF"], descanso_ronda: ["#E30613", "#FFFFFF"], fin: ["#0A0A0B", "#FFFFFF"] };
    var FIN_MAX_MS = 120000;     // terminada: el cartel queda 2 minutos y la tele vuelve a su lista aunque nadie apriete parar

    function el(tag, clase, texto) { var e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; }
    function ms(t) { return t == null ? 0 : typeof t === "number" ? t : t.toMillis ? t.toMillis() : 0; }

    var S = { doc: null, offset: null, desfase: function () { return 0; }, prevT: null, prevIdx: null, finDesde: 0, activa: false, alCambiar: null, video: "", pinPara: 0, pinPidiendo: false, pin: null, reloj: null, horaReloj: null, opts: {} };
    function ahoraServidor() { return Date.now() + (S.offset != null ? S.offset : S.desfase()); }

    /* ---------- pantalla de clase ---------- */
    var R = null;
    function armar() {
        if (R) return R;
        var c = el("div"); c.id = "clase"; c.hidden = true; c.setAttribute("aria-live", "off");
        var izq = el("div", "cl-izq"), v = document.createElement("video");
        v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.setAttribute("muted", ""); v.preload = "auto"; v.hidden = true;
        var nada = el("div", "cl-nada"), iso = new Image(); iso.alt = ""; iso.src = "../images/capital-corp-simbolo.png"; iso.onerror = function () { iso.remove(); };
        var nadaNom = el("b"); nada.appendChild(iso); nada.appendChild(nadaNom);
        var tag = el("div", "cl-tag", "Sigue"); tag.hidden = true;
        izq.appendChild(nada); izq.appendChild(v); izq.appendChild(tag);
        var der = el("div", "cl-der"), fase = el("div", "cl-fase"), nom = el("div", "cl-nombre"), num = el("div", "cl-num"), meta = el("div", "cl-meta");
        var ronda = el("span"), ej = el("span"); meta.appendChild(ronda); meta.appendChild(ej);
        var sigue = el("div", "cl-sigue"), barra = el("div", "cl-barra"), bi = el("i"), pie = el("div", "cl-pie");
        barra.appendChild(bi);
        [fase, nom, num, meta, sigue, barra, pie].forEach(function (x) { der.appendChild(x); });
        var total = el("div", "cl-total"), ti = el("i"); total.appendChild(ti);
        var pausa = el("div", "cl-pausa"); pausa.appendChild(el("b", "", "PAUSA")); pausa.hidden = true;
        c.appendChild(izq); c.appendChild(der); c.appendChild(total); c.appendChild(pausa);
        v.addEventListener("error", function () { v.hidden = true; nada.hidden = false; });
        v.addEventListener("playing", function () { nada.hidden = true; v.hidden = false; });
        document.body.appendChild(c);
        R = { c: c, v: v, nada: nada, nadaNom: nadaNom, tag: tag, fase: fase, nom: nom, num: num, ronda: ronda, ej: ej, sigue: sigue, bi: bi, pie: pie, ti: ti, pausa: pausa };
        return R;
    }
    function poner(nodo, txt) { if (nodo.textContent !== txt) nodo.textContent = txt; }
    function ponerVideo(url, nombre) {
        poner(R.nadaNom, nombre || "");
        if ((url || "") === S.video) return;
        S.video = url || "";
        if (!url) { try { R.v.pause(); R.v.removeAttribute("src"); R.v.load(); } catch (e) {} R.v.hidden = true; R.nada.hidden = false; return; }
        R.v.src = url; var p = R.v.play(); if (p && p.catch) p.catch(function () { R.v.hidden = true; R.nada.hidden = false; });
    }
    function dibujar(d, t) {
        armar();
        var plan = d.plan, f = L.fase(plan, t), bl = plan.bloques, tipo = f.tipo, col = COLOR[tipo] || COLOR.trabajo;
        R.c.style.setProperty("--cl-c", col[0]); R.c.style.setProperty("--cl-t", col[1]);
        R.c.classList.toggle("is-fin", tipo === "fin");
        poner(R.fase, NOMBRES[tipo] || "");
        if (tipo === "fin") {
            poner(R.nom, "¡Buen trabajo!"); poner(R.num, L.reloj(f.total)); R.num.classList.add("is-largo");
            poner(R.ronda, (plan.rondas > 1 ? plan.rondas + " rondas · " : "") + bl.length + (bl.length === 1 ? " ejercicio" : " ejercicios")); poner(R.ej, "");
            R.ti.style.width = "100%"; R.pausa.hidden = true; ponerVideo("", "");
            poner(R.pie, [plan.titulo, d.entrenador].filter(Boolean).join(" · "));
            return f;
        }
        /* En trabajo se ve el ejercicio que se hace; en preparación y descanso, el que viene (para ir mirando el video). */
        var ref = tipo === "trabajo" ? bl[f.bloque] : (f.siguiente ? bl[f.siguiente.bloque] : null);
        poner(R.nom, tipo === "trabajo" ? ref.nombre : (ref ? "Sigue: " + ref.nombre : ""));
        var txt = L.reloj(f.restante); poner(R.num, txt); R.num.classList.toggle("is-largo", txt.length > 2);
        var r = tipo === "prep" ? 1 : f.ronda, nEj = (tipo === "prep" ? 0 : f.bloque) + 1;
        poner(R.ronda, plan.rondas > 1 ? "Ronda " + r + " de " + plan.rondas : "");
        poner(R.ej, tipo === "trabajo" ? "Ejercicio " + nEj + " de " + bl.length : "");
        var sig = tipo === "trabajo" && f.siguiente ? f.siguiente.nombre : "";
        R.sigue.hidden = !sig; if (sig) { R.sigue.textContent = "Sigue: "; R.sigue.appendChild(el("b", "", sig)); }
        R.tag.hidden = tipo === "trabajo" || !ref; poner(R.tag, "Sigue");
        R.bi.style.width = Math.max(0, Math.min(100, (1 - f.restante / f.dur) * 100)).toFixed(2) + "%";
        R.ti.style.width = Math.max(0, Math.min(100, (t / f.total) * 100)).toFixed(2) + "%";
        R.pausa.hidden = d.estado !== "pausada";
        var falta = f.total - t;
        poner(R.pie, [plan.titulo, d.entrenador, "faltan " + L.reloj(falta) + (falta >= 60 ? "" : " s")].filter(Boolean).join(" · "));
        ponerVideo(ref ? ref.video : "", ref ? ref.nombre : "");
        return f;
    }

    /* ---------- pitidos (WebAudio, solo si el entrenador eligió sonido en la tele) ---------- */
    var AC = null;
    function tono(f, dur, cuando) {
        try {
            if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
            if (AC.state === "suspended") AC.resume();
            var t0 = AC.currentTime + (cuando || 0), o = AC.createOscillator(), g = AC.createGain();
            o.type = "sine"; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.6, t0 + 0.01); g.gain.setValueAtTime(0.6, t0 + dur - 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            o.connect(g); g.connect(AC.destination); o.start(t0); o.stop(t0 + dur + 0.02);
        } catch (e) {}
    }
    function pitido(tipo) {
        if (tipo === "corto") tono(880, 0.16);
        else if (tipo === "largo") tono(1320, 0.55);
        else if (tipo === "fin") { tono(1320, 0.3); tono(1320, 0.3, 0.42); tono(1760, 0.7, 0.84); }
    }

    /* ---------- ciclo ---------- */
    function tActual(d) {
        if (d.estado === "pausada") return Number(d.pausa_en) || 0;
        return (ahoraServidor() - ms(d.inicio)) / 1000;
    }
    function hayClase(d) { return !!(d && d.plan && d.plan.bloques && d.plan.bloques.length && (d.estado === "corriendo" || d.estado === "pausada") && (d.estado === "pausada" || ms(d.inicio) || d.demo)); }
    function tick() {
        var d = S.doc, activa = hayClase(d);
        if (activa) {
            var t = tActual(d), f = L.fase(d.plan, t);
            if (f.tipo === "fin") { if (!S.finDesde) S.finDesde = Date.now(); if (Date.now() - S.finDesde > FIN_MAX_MS) activa = false; } else S.finDesde = 0;
            if (activa) {
                dibujar(d, t);
                if (d.estado === "corriendo" && d.sonido_tv && S.prevT != null && t - S.prevT > 0 && t - S.prevT < 2) L.eventos(d.plan, S.prevT, t).forEach(function (e) { pitido(e.tipo); });
                S.prevT = d.estado === "corriendo" ? t : null;
            }
        } else S.prevT = null;
        if (activa !== S.activa) {
            S.activa = activa; armar();
            if (activa) { R.c.hidden = false; requestAnimationFrame(function () { R.c.classList.add("is-on"); }); medirHora(); }
            else { R.c.classList.remove("is-on"); setTimeout(function () { if (!S.activa) { R.c.hidden = true; ponerVideo("", ""); } }, 450); }
            if (S.alCambiar) try { S.alCambiar(activa); } catch (e) {}
        }
        revisarPin();
    }
    /* Reloj del servidor: la función devuelve su hora; se corrige por la mitad de lo que tardó la respuesta. */
    function medirHora() {
        if (!S.opts.funcion) return;
        var t0 = Date.now();
        fetch(S.opts.funcion, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: "hora" }) })
            .then(function (r) { return r.json(); }).then(function (j) { var t1 = Date.now(); if (j && j.ahora && t1 - t0 < 5000) S.offset = j.ahora + (t1 - t0) / 2 - t1; }, function () {});
    }

    /* ---------- PIN para conectar la app ---------- */
    var P = null;
    function cajaPin() {
        if (P) return P;
        P = el("div"); P.id = "clase-pin"; P.hidden = true; P.setAttribute("role", "status");
        P.appendChild(el("small", "", "Conectar la clase desde la app"));
        P.appendChild(el("b", "", "· · · ·")); P.appendChild(el("span", "", ""));
        document.body.appendChild(P); return P;
    }
    function mostrarPin(pin) {
        cajaPin(); S.pin = pin;
        if (!pin) { P.hidden = true; return; }
        P.querySelector("b").textContent = pin.pin;
        P.querySelector("span").textContent = "Escribilo en la app · pantalla " + (S.opts.codigo || "");
        P.hidden = false;
    }
    function revisarPin() {
        var d = S.doc, ahora = ahoraServidor();
        if (S.opts.vista || !d) { if (S.pin) mostrarPin(null); return; }
        var ped = ms(d.pedido), con = ms(d.conectado), quiere = ped && ahora - ped < 180000 && (!con || con < ped);
        if (!quiere) { if (S.pin) mostrarPin(null); return; }
        if (S.pin && S.pinPara === ped && S.pin.vence > ahora) return;
        if (S.pinPidiendo || !S.opts.funcion || !S.opts.secreto) return;
        if (S.pinFallo && Date.now() - S.pinFallo < 15000) return;
        S.pinPidiendo = true;
        fetch(S.opts.funcion, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: "pin", pais: S.opts.pais, codigo: S.opts.codigo, secreto: S.opts.secreto() }) })
            .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.pin) throw new Error(j.error || "sin PIN"); return j; }); })
            .then(function (j) { S.pinPidiendo = false; S.pinPara = ped; if (j.ahora) S.offset = j.ahora - Date.now(); mostrarPin({ pin: j.pin, vence: j.vence }); },
                function () { S.pinPidiendo = false; S.pinFallo = Date.now(); });
    }

    /* ---------- arranque ---------- */
    function iniciar(o) {
        S.opts = o || {}; S.alCambiar = o.alCambiar || null; if (o.desfase) S.desfase = o.desfase;
        if (!L) return;
        o.doc.onSnapshot(function (d) {
            var antes = S.doc; S.doc = d.exists ? d.data() : null;
            if (!antes || !S.doc || ms(antes.inicio) !== ms(S.doc.inicio) || antes.estado !== S.doc.estado) S.prevT = null;   // saltos y play: sin ráfagas de pitidos
            tick();
        }, function () {});
        clearInterval(S.reloj); S.reloj = setInterval(tick, 100);
        clearInterval(S.horaReloj); S.horaReloj = setInterval(function () { if (S.activa) medirHora(); }, 300000);
    }

    /* Demo para Dirección: una clase de ejemplo corriendo, sin Firebase ni código. ?t=segundos arranca más adelante; ?pausa=1 en pausa. */
    function demo(modo) {
        var q = new URLSearchParams(location.search), t0 = Number(q.get("t") || 0);
        S.opts = { codigo: "DEMO" };
        var plan = L.normalizarPlan({ titulo: "Clase de ejemplo", prep: 5, rondas: 2, descanso_ronda: 0, bloques: [
            { nombre: "Burpees", trabajo: 20, descanso: 10, video: q.get("video") || null },
            { nombre: "Sentadillas con salto", trabajo: 20, descanso: 10, video: q.get("video") || null },
            { nombre: "Flexiones", trabajo: 20, descanso: 10, video: q.get("video") || null }] });
        if (modo === "pin") {
            var fondo = el("div", ""); fondo.style.cssText = "position:fixed;top:0;left:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#0A0A0B;color:#8F949B;font:4vh 'Segoe UI',Roboto,Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase";
            fondo.textContent = "Calistenia Company"; document.body.appendChild(fondo);
            S.opts.codigo = "SALA1"; mostrarPin({ pin: "4812", vence: Date.now() + 180000 });
            return;
        }
        S.doc = { demo: true, estado: q.get("pausa") ? "pausada" : "corriendo", plan: plan, pausa_en: t0, sonido_tv: q.get("sonido") === "1", entrenador: "Entrenadora Carla", inicio: Date.now() - t0 * 1000 };
        S.offset = 0;
        tick(); S.reloj = setInterval(function () {
            if (S.doc.estado === "corriendo" && L.fase(plan, tActual(S.doc)).tipo === "fin" && Date.now() - (S.finDesde || Date.now()) > 8000) { S.doc.inicio = Date.now(); S.finDesde = 0; }   // la demo vuelve a empezar
            tick();
        }, 100);
    }

    window.ClaseTv = { iniciar: iniciar, demo: demo };
})();
