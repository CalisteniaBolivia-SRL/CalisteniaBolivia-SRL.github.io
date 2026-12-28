/* =====================================================================================================
   Pantalla · lo que corre en la tele de cada sucursal (Bolivia y Paraguay). Sin usuario: se abre una vez
   pantalla.html, se escribe el código de la pantalla y queda guardado en el aparato.
   - Escucha en vivo su documento (tv_pantalla/<código>) y su lista (tv_lista/<id>): lo que Marketing cambia en el
     centro de mando aparece en segundos, sin tocar la tele.
   - Pasa la lista en bucle (imagen, video, aviso con texto, página web). Lo mandado «ahora» tapa la lista hasta que vence.
   - Lo de la sucursal (quien pasa, cumpleaños, constancia, packs por vencer) lo lee con una sesión propia de este aparato,
     que Marketing o Dirección habilita una vez en Pantallas («Dar permiso»).
   - Avisa cada minuto que está encendida (campo «visto») para que el panel muestre cuáles están en línea.
   La misma dirección sirve para una app propia (APK) o un navegador en modo kiosko: la app solo tiene que abrirla.
   ===================================================================================================== */
(function () {
    "use strict";
    var L = window.PantallasLogica, K = "cm_tv";
    var $ = function (id) { return document.getElementById(id); };
    var q = new URLSearchParams(location.search);
    var guardado = null; try { guardado = JSON.parse(localStorage.getItem(K) || "null"); } catch (e) {}
    /* Copia en una cookie larga: si el aparato (tele, TV box) limpia el almacenamiento al reiniciarse, la pantalla sigue enlazada. */
    function leerCookie() { var m = /(?:^|; )cm_tv=([^;]*)/.exec(document.cookie || ""); try { return m ? JSON.parse(decodeURIComponent(m[1])) : null; } catch (e) { return null; } }
    function guardarCookie(v) { try { document.cookie = "cm_tv=" + (v ? encodeURIComponent(JSON.stringify(v)) : "") + "; max-age=" + (v ? 315360000 : 0) + "; path=/; SameSite=Lax"; } catch (e) {} }
    if (!guardado) guardado = leerCookie();
    var pais = q.get("pais") || (guardado && guardado.pais) || window.CM_PAIS || "bolivia";
    if (pais !== "paraguay" && pais !== "hybrid") pais = "bolivia";
    var codigo = L.normCodigo(q.get("c") || (guardado && guardado.codigo) || "");
    var E = { pantalla: null, lista: null, listaId: null, bajaLista: null, firma: "", items: [], i: -1, reloj: null, medios: {}, capa: null, urgente: false };

    /* La tele no pasa por el ingreso del centro de mando: acá se enciende Firebase con la configuración del proyecto. */
    function db() { if (firebase.apps && !firebase.apps.length && window.CM_FIREBASE_CONFIG) firebase.initializeApp(window.CM_FIREBASE_CONFIG); return firebase.firestore(); }
    function col(n) { return db().collection((pais === "paraguay" ? "py_" : pais === "hybrid" ? "hy_" : "") + n); }
    function el(tag, clase, texto) { var e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; }

    /* ---------- primera vez: la tele muestra SU código y espera a que la enlacen desde el centro de mando ---------- */
    var ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", KP = "cm_tv_pend", bajas = [];
    function nuevoCodigo() { var a = new Uint32Array(4), t = ""; (window.crypto || window.msCrypto).getRandomValues(a); for (var i = 0; i < 4; i++) t += ABC.charAt(a[i] % ABC.length); return t; }
    function docs(c) { return [["bolivia", db().collection("tv_pantalla").doc(c)], ["paraguay", db().collection("py_tv_pantalla").doc(c)], ["hybrid", db().collection("hy_tv_pantalla").doc(c)]]; }
    function entrar(c, p) { guardarCookie({ codigo: c, pais: p }); try { localStorage.setItem(K, JSON.stringify({ codigo: c, pais: p })); localStorage.removeItem(KP); } catch (e) {} location.replace("pantalla.html?pais=" + p + "&c=" + c); }
    function esperar(c) {
        try { localStorage.setItem(KP, c); } catch (e) {}
        $("tv-mio").textContent = c.split("").join(" "); $("tv-estado").textContent = "Esperando que la enlacen…";
        bajas.forEach(function (b) { b(); }); bajas = [];
        docs(c).forEach(function (x) { bajas.push(x[1].onSnapshot(function (d) { if (d.exists) entrar(c, x[0]); }, function () { $("tv-estado").textContent = "Sin internet. Se vuelve a intentar sola."; setTimeout(function () { esperar(c); }, 10000); })); });
    }
    /* Un código recién inventado tiene que estar libre en los dos países; uno que ya se estaba mostrando se conserva
       (si lo enlazaron con la tele apagada, entra apenas prende). */
    function elegir(c, propio, n) {
        Promise.all(docs(c).map(function (x) { return x[1].get(); })).then(function (r) {
            var usado = r[0].exists ? "bolivia" : r[1].exists ? "paraguay" : r[2].exists ? "hybrid" : "";
            if (usado && propio) { entrar(c, usado); return; }
            if (usado && n < 6) { elegir(nuevoCodigo(), false, n + 1); return; }
            esperar(c);
        }, function () { $("tv-mio").textContent = "· · · ·"; $("tv-estado").textContent = "Sin internet. Revisá la conexión de la pantalla; se vuelve a intentar sola."; setTimeout(function () { elegir(c, propio, n); }, 10000); });
    }
    function pedirCodigo(aviso) {
        $("tv-inicio").hidden = false; document.body.style.cursor = "auto";
        $("tv-pais").value = pais; $("tv-codigo").value = ""; $("tv-error").textContent = aviso || "";
        var pend = ""; try { pend = L.normCodigo(localStorage.getItem(KP) || ""); } catch (e) {}
        if (/^[A-Z0-9]{4}$/.test(pend)) elegir(pend, true, 0); else elegir(nuevoCodigo(), false, 0);
    }
    $("tv-tengo").addEventListener("click", function () { $("tv-form").hidden = false; $("tv-tengo").hidden = true; $("tv-codigo").focus(); });
    $("tv-form").addEventListener("submit", function (ev) {
        ev.preventDefault();
        var c = L.normCodigo($("tv-codigo").value), p = $("tv-pais").value;
        if (!L.codigoValido(c)) { $("tv-error").textContent = "El código tiene de 3 a 12 letras o números."; return; }
        $("tv-error").textContent = "Buscando la pantalla…";
        pais = p;
        col("tv_pantalla").doc(c).get().then(function (d) {
            if (!d.exists) { $("tv-error").textContent = "No hay ninguna pantalla con el código " + c + " en " + (p === "paraguay" ? "Paraguay" : p === "hybrid" ? "Hybrid" : "Bolivia") + ". Revisalo en el centro de mando → Pantallas."; return; }
            entrar(c, p);
        }, function () { $("tv-error").textContent = "No se pudo conectar. Revisá el internet de la pantalla y probá de nuevo."; });
    });

    /* ---------- mostrar ---------- */
    function espera(titulo, sub) {
        var c = el("div", "tv-espera"); var img = el("img"); img.src = "../images/capital-corp-simbolo.png"; img.alt = ""; img.onerror = function () { img.remove(); };
        c.appendChild(img); c.appendChild(el("b", "", titulo)); if (sub) c.appendChild(el("span", "", sub));
        return c;
    }
    function poner(nodo) {
        var tv = $("tv"), capa = el("div", "tv-capa"), vieja = E.capa;
        capa.appendChild(nodo); tv.appendChild(capa);
        requestAnimationFrame(function () { requestAnimationFrame(function () { capa.classList.add("is-on"); }); });
        E.capa = capa;
        if (vieja) { vieja.classList.remove("is-on"); setTimeout(function () { var v = vieja.querySelector("video"); if (v) { try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {} } vieja.remove(); }, 700); }
    }
    function medio(id) {
        if (E.medios[id]) return Promise.resolve(E.medios[id]);
        return col("tv_medio").doc(id).get().then(function (d) { if (!d.exists) throw new Error("sin imagen"); var u = d.data().datos; var k = Object.keys(E.medios); if (k.length > 30) delete E.medios[k[0]]; E.medios[id] = u; return u; });
    }
    function avanzar() { clearTimeout(E.reloj); E.i = L.siguiente(E.i, E.items.length); mostrar(); }
    function mostrar() {
        if (E.enClase) return;   // el entrenador está dando una clase: la lista espera (ver clase-tv.js)
        try { mostrar1(); } catch (e) {
            /* Nunca quedarse en «Conectando»: se muestra qué pasó y se reintenta solo. */
            poner(espera("No se pudo mostrar el contenido", "Pantalla " + codigo + " · " + String((e && e.message) || e).slice(0, 80)));
            clearTimeout(E.reloj); E.reloj = setTimeout(function () { if (E.items.length > 1) avanzar(); else mostrar(); }, 30000);
        }
    }
    function mostrar1() {
        clearTimeout(E.reloj);
        if (!E.items.length) {
            var p = E.pantalla || {};
            poner(espera(p.nombre || "Calistenia Company", p.pausada ? "Pantalla en pausa" : "Sin contenido por ahora · pantalla " + codigo));
            return;
        }
        if (E.i < 0 || E.i >= E.items.length) E.i = 0;
        var it = E.items[E.i], seg = L.segundos(it.seg), solo = E.items.length === 1;
        var luego = function (s) { if (!solo || it.tipo === "video") E.reloj = setTimeout(avanzar, s * 1000); };
        var fallo = function () { if (solo) { poner(espera("No se pudo mostrar el contenido", "Pantalla " + codigo)); E.reloj = setTimeout(mostrar, 30000); } else E.reloj = setTimeout(avanzar, 1500); };
        if (it.tipo === "texto") {
            var t = el("div", "tv-texto" + (E.urgente ? " is-urgente" : ""));
            t.appendChild(el("small", "", E.urgente ? "Aviso" : "Calistenia Company")); t.appendChild(el("h1", "", it.titulo)); if (it.texto) t.appendChild(el("p", "", it.texto));
            poner(t); luego(seg);
        } else if (it.tipo === "imagen") {
            (it.medio ? medio(it.medio) : Promise.resolve(it.url)).then(function (src) {
                var img = new Image(); img.alt = it.titulo || "";
                img.onload = function () { poner(img); luego(seg); }; img.onerror = fallo; img.src = src;
            }, fallo);
        } else if (it.tipo === "video") {
            var v = document.createElement("video"); v.muted = !it.sonido; v.autoplay = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.preload = "auto"; v.loop = solo;
            var listo = false;
            v.addEventListener("playing", function () { if (listo) return; listo = true; poner(v); if (!solo) E.reloj = setTimeout(avanzar, 15 * 60000); });   // tope por si el video no avisa que terminó
            v.addEventListener("ended", avanzar); v.addEventListener("error", fallo);
            v.src = it.url; var pr = v.play(); if (pr && pr.catch) pr.catch(function () { v.muted = true; v.play().catch(fallo); });
            E.reloj = setTimeout(function () { if (!listo) fallo(); }, 20000);
        } else if (it.tipo === "web") {
            var f = document.createElement("iframe"); f.src = it.url; f.setAttribute("sandbox", "allow-scripts allow-same-origin"); f.setAttribute("referrerpolicy", "no-referrer");
            poner(f); luego(Math.max(seg, 15));
        } else if (it.tipo === "muro") {
            muroTv(it, seg, poner, luego);
        } else if (it.tipo === "records") {
            muroRecords(seg, poner, avanzar, fallo, luego);
        } else if (it.tipo === "cumples") {
            cumplesTv(seg, poner, avanzar, luego);
        } else if (it.tipo === "vencer") {
            vencerTv(seg, poner, avanzar, luego);
        } else fallo();
    }
    /* Pantalla del muro de gestión (Resumen, Ventas… o todas girando). Corre adentro de un marco: comparte la sesión del navegador
       de esta tele, así que la tele tiene que haber entrado UNA vez al centro de mando con un usuario con permiso de muro. */
    function muroTv(it, seg, poner, luego) {
        var s = null; try { s = JSON.parse(localStorage.getItem("cb_centro_mando") || "null"); } catch (e) {}
        if (!s || !(s.vence > Date.now())) {
            var c = el("div", "tv-texto"); c.appendChild(el("small", "", "Pantalla del muro"));
            c.appendChild(el("h1", "", "Falta entrar una vez"));
            c.appendChild(el("p", "", "Esta tele necesita entrar al centro de mando UNA vez con un usuario que tenga permiso de muro. Después volvé a abrir esta pantalla y queda sola."));
            var a = el("a", "", "Entrar ahora"); a.href = "./"; a.target = "_top"; a.style.cssText = "display:inline-block;margin-top:18px;padding:14px 26px;border:2px solid #fff;color:#fff;font-size:1.4rem;text-decoration:none";
            c.appendChild(a); poner(c); luego(30); return;
        }
        var base = "muro.html?" + (pais === "bolivia" ? "" : "pais=" + pais + "&") + "kiosco=1";
        var f = document.createElement("iframe");
        f.src = base + (it.muro === "gira" ? "&gira=p1,p2,p3,p4,p5,p6,p7,p8,p9,p10&seg=20" : "#" + it.muro);
        f.setAttribute("sandbox", "allow-scripts allow-same-origin"); f.setAttribute("referrerpolicy", "no-referrer");
        poner(f); luego(Math.max(seg, 15));
    }
    /* ---------- Muro video wall en una tele con la app: SIN ingreso y sin mostrar el sitio (igual que una pantalla común) ----------
       La tele tiene un secreto propio (queda en el aparato) y publica su huella en «info». Dirección, al enlazarla en el módulo
       «Muro video wall», copia esa huella a «llave»: desde ahí la función muroTv le da a ESTE aparato una sesión solo-muro y la tele
       abre su muro (muro.html?pc=CÓDIGO) a pantalla completa. Si la quitan del video wall, vuelve a ser una pantalla común. */
    var KS = "cm_tv_s", MURO_TV = window.CM_MURO_TV || ("https://southamerica-east1-" + ((window.CM_FIREBASE_CONFIG && window.CM_FIREBASE_CONFIG.projectId) || "centro-de-comando-a57cf") + ".cloudfunctions.net/muroTv");
    function secretoTv() {
        var s = ""; try { s = localStorage.getItem(KS) || ""; } catch (e) {}
        if (!s) { var m = /(?:^|; )cm_tv_s=([A-Za-z0-9_-]{40,})/.exec(document.cookie || ""); if (m) s = m[1]; }
        if (!/^[A-Za-z0-9_-]{40,}$/.test(s)) { var a = new Uint8Array(36); (window.crypto || window.msCrypto).getRandomValues(a); s = btoa(String.fromCharCode.apply(null, a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
        try { localStorage.setItem(KS, s); } catch (e) {}
        try { document.cookie = "cm_tv_s=" + s + "; max-age=315360000; path=/; SameSite=Lax"; } catch (e) {}
        return s;
    }
    function huellaTv(s) {
        return crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)).then(function (b) {
            return "k" + btoa(String.fromCharCode.apply(null, new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "").slice(0, 39);
        });
    }
    function videowallTv() {
        clearTimeout(E.reloj);
        if (q.get("vista")) { poner(espera((E.pantalla && E.pantalla.nombre) || "Muro video wall", "Esta pantalla muestra el muro video wall · " + codigo)); return; }
        var otra = function (seg) { E.reloj = setTimeout(function () { E.firma = null; reprogramar(); }, seg * 1000); };
        if (!window.crypto || !crypto.subtle || !firebase.auth) { poner(espera("Muro video wall", "Esta tele necesita la app actualizada · " + codigo)); otra(60); return; }
        var s = secretoTv();
        huellaTv(s).then(function (h) {
            E.huella = h;
            if (!E.pantalla || !E.pantalla.videowall) return;
            if (E.pantalla.llave !== h) {
                /* Todavía no la autorizó Dirección (o es otro aparato con el mismo código): publica su huella y espera. */
                col("tv_pantalla").doc(codigo).update({ visto: firebase.firestore.FieldValue.serverTimestamp(), info: h }).catch(function () {});
                poner(espera((E.pantalla && E.pantalla.nombre) || "Muro video wall", "Esperando la autorización de Dirección · " + codigo)); otra(20); return;
            }
            poner(espera("Calistenia Company", "Abriendo el muro video wall · " + codigo));
            return fetch(MURO_TV, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: "entrar", pais: pais, codigo: codigo, secreto: s }) })
                .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || !d.token) throw new Error(d.error || ("servidor " + r.status)); return d; }); })
                .then(function (d) {
                    return firebase.auth().signInWithCustomToken(d.token).then(function () {
                        /* Sesión del portal solo-muro para esta tele (la lee muro.html). No es una persona: no abre nada más. */
                        try { localStorage.setItem("cb_centro_mando", JSON.stringify({ nombre: d.nombre || "Video wall", usuario: "tv", key_usuario: d.uid, tableros: ["muro"], tableros_py: ["muro"], vence: d.vence, tv: { pais: pais, codigo: codigo } })); } catch (e) {}
                        location.replace("muro.html?" + (pais === "bolivia" ? "" : "pais=" + pais + "&") + "kiosco=1&tv=1&pc=" + encodeURIComponent(codigo));
                    });
                });
        }).catch(function (e) {
            var m = String((e && e.message) || e);
            poner(espera((E.pantalla && E.pantalla.nombre) || "Muro video wall", m === "sin_autorizar" ? "Esperando la autorización de Dirección · " + codigo : "No se pudo abrir el muro. Se reintenta sola · " + codigo));
            otra(30);
        });
    }
    /* Pantalla propia de cumpleaños: la lámina del día; sin cumpleañeros se la salta (o, si es lo único que pasa, avisa). */
    function cumplesTv(seg, poner, avanzar, luego) {
        var sede = (E.pantalla && E.pantalla.sucursal) || "Calistenia Company", ini = E.i;
        leerConstancia().then(function (c) {
            if (E.i !== ini) return;
            var t = slidesConstancia(c).filter(function (x) { return x.cumples; })[0];
            if (t) { poner(cajaRecords(sede, t)); E.reloj = setTimeout(E.items.length === 1 ? function () { mostrar(); } : avanzar, seg * 1000); return; }
            if (E.items.length > 1) { E.reloj = setTimeout(avanzar, 800); return; }
            poner(espera(sede, pais !== "bolivia" ? "Cumpleaños: todavía no disponible en " + (pais === "hybrid" ? "Hybrid" : "Paraguay") : !(E.pantalla && E.pantalla.acceso_sucursal) ? "Elegí el molinete de esta pantalla para ver los cumpleaños" : sinPermiso() || "Hoy no cumple años nadie en la sucursal. ¡Buen entrenamiento!"));
            E.reloj = setTimeout(mostrar, 60000);
        }, function () { E.reloj = setTimeout(E.items.length > 1 ? avanzar : mostrar, 30000); });
    }
    /* ---------- Packs por vencer: los que vencen en 7 días en la sucursal de esta pantalla (lista para hablar con la clienta) ---------- */
    function cajaVencer(sede, filas) {
        var caja = el("div", "rc-muro"), cab = el("div", "rc-cab"), izq = el("div", "");
        izq.appendChild(el("small", "", "Calistenia Company")); var h1 = el("h1", "", "Packs "); h1.appendChild(el("span", "", "por vencer")); izq.appendChild(h1);
        cab.appendChild(izq); cab.appendChild(el("div", "rc-sede", sede)); caja.appendChild(cab);
        var cu = el("div", "rc-cuerpo"), ul = el("ol", "rc-lista");
        filas.slice(0, 12).forEach(function (f) {
            var li = el("li", "");
            li.appendChild(el("b", "", f.nombre)); li.appendChild(el("span", "", f.paquete + " · " + (f.dias === 0 ? "vence hoy" : f.dias === 1 ? "queda 1 día" : "quedan " + f.dias + " días")));
            ul.appendChild(li);
        });
        cu.appendChild(ul); caja.appendChild(cu);
        return caja;
    }
    function vencerTv(seg, poner, avanzar, luego) {
        var sede = (E.pantalla && E.pantalla.sucursal) || "Calistenia Company", ini = E.i;
        leerConstancia().then(function (c) {
            if (E.i !== ini) return;
            if (c && c.vencer && c.vencer.length) { poner(cajaVencer(sede, c.vencer)); E.reloj = setTimeout(E.items.length === 1 ? function () { mostrar(); } : avanzar, seg * 1000); return; }
            if (E.items.length > 1) { E.reloj = setTimeout(avanzar, 800); return; }
            poner(espera(sede, pais !== "bolivia" ? "Packs por vencer: todavía no disponible en " + (pais === "hybrid" ? "Hybrid" : "Paraguay") : !(E.pantalla && E.pantalla.acceso_sucursal) ? "Elegí la sucursal de esta pantalla para ver los packs por vencer" : sinPermiso() || "Ningún pack vence en los próximos 7 días."));
            E.reloj = setTimeout(mostrar, 60000);
        }, function () { E.reloj = setTimeout(E.items.length > 1 ? avanzar : mostrar, 30000); });
    }
    /* ---------- sesión propia de esta pantalla: para leer lo de su sucursal ----------
       Va en una conexión aparte («tele») para no tocar la sesión de una persona que haya entrado al centro de mando en este mismo
       aparato. Si falla, la pantalla sigue pasando su lista: solo faltan las láminas de la sucursal, y se reintenta sola. */
    var T = { app: null, ok: false, control: "", probado: false, pruebaMs: 0, negado: false, activa: false, reloj: null };
    function usaSesion() { return !!(pais === "bolivia" && !q.get("vista") && E.pantalla && E.pantalla.acceso_sucursal && !E.pantalla.videowall && firebase.auth); }
    function dbSucursal() { return T.ok ? T.app.firestore() : db(); }
    function appTele() { if (!T.app) T.app = firebase.initializeApp(firebase.app().options, "tele"); return T.app; }
    function sesionLista() {
        var antes = T.ok; T.ok = true; T.control = ""; T.negado = false;
        if (!antes) { RC.t = 0; var s = A.suc; A.suc = null; escucharAcceso(s); }   // vuelve a escuchar, ahora con su sesión
        probarSesion(true);
    }
    /* Lee algo que solo se abre con el permiso: así Pantallas sabe que esta tele quedó lista de verdad. */
    function probarSesion(ya) {
        if (!T.ok || !usaSesion() || (!ya && T.probado && Date.now() - T.pruebaMs < 600000)) return;
        var suc = E.pantalla.acceso_sucursal; T.pruebaMs = Date.now();
        T.app.firestore().collection("tv_prueba").doc(suc).get({ source: "server" }).then(function () { var antes = T.probado; T.probado = true; if (!antes) latido(); }, function (e) { if (e && e.code === "permission-denied") T.probado = false; });
    }
    function pedirSesion() {
        clearTimeout(T.reloj);
        var otra = function (seg) { clearTimeout(T.reloj); T.reloj = setTimeout(pedirSesion, seg * 1000); };
        if (!usaSesion()) { T.activa = false; T.control = ""; return; }   // si después le eligen sucursal, arranca de nuevo
        T.activa = true;
        fetch(MURO_TV, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: "pantalla", pais: pais, codigo: codigo, secreto: secretoTv() }) })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) {
                if (r.ok && d.token) return appTele().auth().signInWithCustomToken(d.token).then(function () { sesionLista(); otra(3 * 3600); });   // dura 12 horas: se renueva cada 3
                if (d.error === "sin_autorizar") { T.control = d.control || ""; T.probado = false; T.ok = false; otra(30); } else otra(300);
                pie();
            }); }).catch(function () { otra(60); });
    }
    function iniciarSesionTele() {
        if (T.activa || !usaSesion()) return;
        T.activa = true;
        /* La sesión de la vez anterior sirve mientras llega la nueva (la tele prende y ya muestra a quien pasa). */
        var baja = appTele().auth().onAuthStateChanged(function (u) { baja(); if (u && u.uid === "pantalla_" + codigo && !T.ok) sesionLista(); pedirSesion(); });
    }
    function pie() {
        var p = $("tv-pie"), c = T.control && usaSesion() ? T.control : "";
        p.className = c ? "is-control" : "";
        p.textContent = (E.pantalla && E.pantalla.nombre ? E.pantalla.nombre + " · " : "") + codigo + (c ? " · control " + c : "");
    }
    /* Si la base no le deja leer lo de la sucursal, lo dice claro en vez de «no hay nadie». */
    function sinPermiso() { return T.negado ? "Falta darle permiso a esta pantalla en el centro de mando → Pantallas" + (T.control ? " · control " + T.control : "") : ""; }
    function negada(e) { if (e && e.code === "permission-denied") T.negado = true; }
    /* ---------- Muro de récords: las mejores marcas de la sucursal de esta pantalla (una pantalla por ejercicio) ---------- */
    var RM = { t: 0, marcas: null };
    function leerMarcas() {
        if (RM.marcas && Date.now() - RM.t < 600000) return Promise.resolve(RM.marcas);
        return col("rec_marca").get().then(function (q) { RM.marcas = q.docs.map(function (d) { return d.data(); }); RM.t = Date.now(); return RM.marcas; }, function () { return RM.marcas || []; });
    }
    /* Constancia de la sucursal: la prepara el servidor (tv_constancia/<key del molinete>); solo Bolivia */
    var RC = { t: 0, k: "", d: null };
    function leerConstancia() {
        var k = E.pantalla && E.pantalla.acceso_sucursal;
        if (pais !== "bolivia" || !k) return Promise.resolve(null);
        if (RC.k === k && Date.now() - RC.t < 600000) return Promise.resolve(RC.d);
        return dbSucursal().collection("tv_constancia").doc(k).get().then(function (d) { T.negado = false; RC = { t: Date.now(), k: k, d: d.exists ? d.data() : null }; return RC.d; }, function (e) { negada(e); return RC.k === k ? RC.d : null; });
    }
    function slidesConstancia(c) {
        if (!c) return [];
        var hoy = new Date(), pd = function (n) { return (n < 10 ? "0" : "") + n; }, dia = hoy.getFullYear() + "-" + pd(hoy.getMonth() + 1) + "-" + pd(hoy.getDate());
        var cum = c.cumplesDia === dia && c.cumples && c.cumples.length ? [{ cumples: c.cumples.slice(0, 12) }] : [];
        return cum.concat([
            { t: "Los más constantes de " + (c.mesTxt || "este mes"), sub: "días entrenados en lo que va del mes", l: c.mes },
            { t: "Campeones de " + (c.anteriorTxt || "el mes pasado"), sub: "los que más vinieron el mes pasado", l: c.anterior },
            { t: "Los más constantes de " + (c.anioTxt || "este año"), sub: "días entrenados en el año", l: c.anio }
        ].filter(function (x) { return x.l && x.l.length; }));
    }
    function fotoRc(key, nom) {
        var fo = el("div", "rc-foto", (nom || "?").slice(0, 1).toUpperCase());
        if (key) { var im = new Image(); im.alt = ""; im.onload = function () { fo.textContent = ""; fo.appendChild(im); }; im.src = "https://calistenia.servisofts.com/images/usuario/" + encodeURIComponent(key); }
        return fo;
    }
    function cajaRecords(sede, t) {
        var R = window.RECORDS, caja = el("div", "rc-muro");
        var cab = el("div", "rc-cab"), izq = el("div", ""); izq.appendChild(el("small", "", "Calistenia Company")); var h1 = el("h1", "", "Muro "); h1.appendChild(el("span", "", "Calistenia")); izq.appendChild(h1);
        cab.appendChild(izq); cab.appendChild(el("div", "rc-sede", sede)); caja.appendChild(cab);
        if (t.vacio) {
            var cv = el("div", "rc-cuerpo"); cv.appendChild(el("p", "rc-vacio", "Todavía no hay récords en esta sucursal. Pedile a tu entrenador que cargue tu marca.")); caja.appendChild(cv);
        } else if (t.cumples) {
            caja.className += " is-cumple";
            var tc = el("h2", "rc-tit", R.felicidades(t.cumples)); tc.appendChild(el("small", "", "🎂 ¡Hoy cumplen años! Todo el equipo Calistenia te manda un abrazo")); caja.appendChild(tc);
            var cc = el("div", "rc-cumples");
            t.cumples.forEach(function (a) { var it = el("div", "rc-cumple"); it.appendChild(fotoRc(a.key, a.nombre)); it.appendChild(el("b", "", a.nombre)); it.appendChild(el("span", "", R.generoDe(a.nombre) === "M" ? "Bar Sister" : "Bar Brother")); cc.appendChild(it); });
            caja.appendChild(cc);
        } else if (t.ejercicio) {
            var tit = el("h2", "rc-tit", "Récord de " + t.ejercicio.nombre); tit.appendChild(el("small", "", "las mejores marcas de la sucursal")); caja.appendChild(tit);
            var cats = el("div", "rc-cats");
            [["Hombres", t.H], ["Mujeres", t.M]].forEach(function (c) {
                var cat = el("div", "rc-cat"); cat.appendChild(el("h3", "", c[0]));
                if (!c[1].length) cat.appendChild(el("p", "rc-sin", "Todavía no hay marcas"));
                else { var ol = el("ol", "rc-lista"); c[1].forEach(function (a, j) { var li = el("li", ""); li.appendChild(el("i", "", (j + 1) + ".")); li.appendChild(fotoRc(a.key, a.alumno)); li.appendChild(el("b", "", a.alumno)); li.appendChild(el("span", "", R.formato(a.marca, t.ejercicio))); ol.appendChild(li); }); cat.appendChild(ol); }
                cats.appendChild(cat);
            });
            caja.appendChild(cats);
        } else {
            var tt = el("h2", "rc-tit", t.t); tt.appendChild(el("small", "", t.sub)); caja.appendChild(tt);
            var cuerpo = el("div", "rc-cuerpo"), podio = el("div", "rc-podio");
            [t.l[1], t.l[0], t.l[2]].forEach(function (a, j) {
                var pu = [2, 1, 3][j];
                if (!a) { podio.appendChild(el("div", "")); return; }
                var top = el("div", "rc-top is-" + pu), dat = el("div", "rc-dat"), num = el("div", "rc-num", String(a.n));
                num.appendChild(el("small", "", a.n === 1 ? "día" : "días"));
                dat.appendChild(el("div", "rc-puesto", pu + ".º puesto")); dat.appendChild(el("div", "rc-nom", a.nombre)); dat.appendChild(num);
                top.appendChild(fotoRc(a.key, a.nombre)); top.appendChild(dat); podio.appendChild(top);
            });
            cuerpo.appendChild(podio);
            var ol2 = el("ol", "rc-lista"); t.l.slice(3, 10).forEach(function (a, j) { var li = el("li", ""); li.appendChild(el("i", "", (j + 4) + ".")); li.appendChild(el("b", "", a.nombre)); li.appendChild(el("span", "", a.n + " días")); ol2.appendChild(li); });
            cuerpo.appendChild(ol2); caja.appendChild(cuerpo);
        }
        var pie = el("div", "rc-pie"); pie.appendChild(el("span", "", "¿Querés estar acá? Vení a entrenar y pedile a tu entrenador que cargue tu marca.")); caja.appendChild(pie);
        return caja;
    }
    function muroRecords(seg, poner, avanzar, fallo, luego) {
        var R = window.RECORDS, sede = (E.pantalla && E.pantalla.sucursal) || "Calistenia Company";
        if (!R) { fallo(); return; }
        Promise.all([leerMarcas(), leerConstancia()]).then(function (a) {
            var tabs = slidesConstancia(a[1]).concat(R.tableros(a[0], sede, 5));
            /* Sin marcas ni constancia todavía: se muestra el muro vacío (nunca un error en la tele) */
            if (!tabs.length) tabs = [{ vacio: true }];
            var i = 0, ini = E.i;
            (function paso() {
                if (E.i !== ini) return;   // ya cambió el contenido
                poner(cajaRecords(sede, tabs[i]));
                i++;
                if (i < tabs.length) E.reloj = setTimeout(paso, seg * 1000); else E.reloj = setTimeout(E.items.length === 1 ? function () { i = 0; paso(); } : avanzar, seg * 1000);
            })();
        }, fallo);
    }
    /* Vuelve a calcular qué toca. Si el programa no cambió, no corta lo que se está pasando. */
    function reprogramar() {
        /* Fuera del horario de la pantalla: negro y sin sonido. Si el APK nuevo la acompaña, también le avisa para dormir la tele. */
        var dorm = L.dormida(E.pantalla, Date.now(), new Date());
        if (dorm !== !!E.dormida) {
            E.dormida = dorm; E.firma = null;
            try { if (window.CalisteniaTV && window.CalisteniaTV.dormir) window.CalisteniaTV.dormir(dorm); } catch (e) {}
            if (dorm) { clearTimeout(E.reloj); poner(el("div", "tv-negra")); } else { var q = document.querySelector(".tv-negra"); if (q) q.remove(); }
        }
        if (dorm) { $("tv-pie").textContent = ""; return; }
        if (E.enClase) return;
        /* Pantalla del «Muro video wall»: no pasa listas; muestra fija las pantallas del muro que Dirección le eligió (por su código). */
        if (E.pantalla && E.pantalla.videowall) { $("tv-pie").textContent = ""; var fv = "videowall:" + (E.pantalla.llave || ""); if (E.firma !== fv) { E.firma = fv; E.items = []; videowallTv(); } return; }
        var prog = L.programa(E.pantalla, E.lista, Date.now(), new Date()), f = L.firma(prog) + (E.pantalla && E.pantalla.pausada ? "p" : "") + ((E.pantalla && E.pantalla.nombre) || "");
        pie();
        if (f === E.firma) return;
        E.firma = f; E.items = prog.items; E.urgente = !!prog.urgente; E.i = 0; mostrar();
    }
    function escucharLista(id) {
        if (id === E.listaId) return;
        if (E.bajaLista) { E.bajaLista(); E.bajaLista = null; }
        E.listaId = id; E.lista = null;
        if (!id) { reprogramar(); return; }
        E.bajaLista = col("tv_lista").doc(id).onSnapshot(function (d) { E.lista = d.exists ? d.data() : null; reprogramar(); }, function () {});
    }
    function latido() {
        if (q.get("vista")) return;   // «Ver cómo se ve» desde el panel: es una vista previa, no cuenta como tele encendida
        /* Una tele del video wall publica su huella (para que Dirección la autorice); las demás, el tamaño de pantalla. */
        var info = E.pantalla && E.pantalla.videowall && E.huella ? E.huella : (screen.width || 0) + "x" + (screen.height || 0) + (T.ok && T.probado ? " permiso ok" : "") + (A.visto ? " reloj " + Math.round(A.desfase / 1000) + "s" : "");   // reloj = cuánto está corrido el de la tele
        col("tv_pantalla").doc(codigo).update({ visto: firebase.firestore.FieldValue.serverTimestamp(), info: info.slice(0, 40) }).catch(function () {});
        probarSesion();
    }

    /* ---------- molinete: quien acaba de pasar ---------- */
    var A = { suc: null, baja: null, reloj: null, ultima: "", desfase: 0, visto: 0 };
    /* El reloj de la tele puede estar corrido (aparatos sin hora de internet): se mide contra el servidor con el «visto» que la propia tele
       escribe cada minuto (hora del servidor). desfase = hora del servidor − hora de la tele; así un paso no se descarta por un reloj mal puesto. */
    function medirDesfase(d) {
        if (!d || !d.exists || d.metadata.hasPendingWrites || d.metadata.fromCache) return;
        var v = ms(d.data().visto); if (!v || v === A.visto) return;
        var primeraVez = !A.visto; A.visto = v; if (primeraVez) return;   // el primero puede ser el de hace un minuto: se mide con el siguiente, recién escrito
        A.desfase = v - Date.now();
    }
    function ahoraServidor() { return Date.now() + A.desfase; }
    function ms(t) { return t && t.toMillis ? t.toMillis() : 0; }
    function recuadro(d) {
        var capa = el("div", "tv-pasa"), card = el("div", "tv-pasa-card"), foto = el("div", "tv-pasa-foto"), datos = el("div", "tv-pasa-datos");
        var ini = el("b", "", ((d.nombre || "?").charAt(0) + (d.apellido || "").charAt(0)).toUpperCase());
        foto.appendChild(ini);
        if (d.foto) { var im = new Image(); im.alt = ""; im.onload = function () { ini.remove(); foto.appendChild(im); }; im.src = d.foto; }   // viene dentro del dato: carga al instante
        datos.appendChild(el("small", "", d.personal ? "Equipo Calistenia" : d.sentido === "salida" ? "Hasta pronto" : "Bienvenido"));
        datos.appendChild(el("h1", "", d.nombre || d.cargo || "Equipo Calistenia")); if (d.apellido) datos.appendChild(el("h2", "", d.apellido));
        var n = d.dias, dias = el("div", "tv-pasa-dias" + (n != null && n >= 0 && n <= 3 ? " is-poco" : ""));
        if (d.pendiente) { dias.appendChild(el("span", "", "· · ·")); }
        else if (n == null && !d.personal && d.sinDatos) { /* el ERP no respondió: solo el nombre */ }
        else if (n == null && !d.personal) dias.appendChild(el("span", "", "Sin paquete vigente · acercate a recepción"));
        else if (d.personal || n == null) { dias.className = "tv-pasa-dias is-personal"; dias.appendChild(el("b", "", "Funcionario")); dias.appendChild(el("span", "", "de la empresa" + (d.cargo && d.nombre ? " · " + d.cargo : ""))); }
        else if (n < 0) dias.appendChild(el("span", "", "Paquete vencido · acercate a recepción"));
        else if (n === 0) { dias.className += " is-aviso"; dias.appendChild(el("span", "", "HOY VENCE TU MENSUALIDAD")); dias.appendChild(el("em", "", "RENOVALA HOY EN RECEPCIÓN")); }
        else {
            dias.className += " is-aviso";
            dias.appendChild(el("span", "", n === 1 ? "FALTA" : "FALTAN")); dias.appendChild(el("b", "", String(n))); dias.appendChild(el("span", "", (n === 1 ? "DÍA" : "DÍAS") + " PARA QUE VENZA TU MENSUALIDAD"));
            if (n <= 3) dias.appendChild(el("em", "", "RENOVALA YA EN RECEPCIÓN"));
        }
        datos.appendChild(dias);
        card.appendChild(foto); card.appendChild(datos); capa.appendChild(card);
        var iso = new Image(); iso.className = "tv-pasa-iso"; iso.alt = ""; iso.src = "../images/capital-corp-simbolo.png"; iso.onerror = function () { iso.remove(); }; capa.appendChild(iso);
        return capa;
    }
    function mostrarAcceso(d) {
        if (E.dormida) return;
        var tv = $("tv"), viejo = tv.querySelector(".tv-pasa");
        /* Mismo paso con datos completos: se completa el recuadro en el lugar, sin parpadear ni reiniciar el tiempo. */
        if (viejo && viejo.getAttribute("data-m") === d.marca) { var nuevo = recuadro(d); viejo.innerHTML = ""; while (nuevo.firstChild) viejo.appendChild(nuevo.firstChild); return; }
        if (viejo) viejo.remove();
        clearTimeout(A.reloj);
        A.reloj = setTimeout(function () { var c = tv.querySelector(".tv-pasa"); if (c) { c.classList.remove("is-on"); setTimeout(function () { c.remove(); }, 500); } }, 9000);   // primero el reloj: pase lo que pase, el recuadro se va
        var capa = recuadro(d); capa.setAttribute("data-m", d.marca); capa.setAttribute("data-t", String(Date.now())); tv.appendChild(capa);
        requestAnimationFrame(function () { capa.classList.add("is-on"); });
        setTimeout(function () { capa.classList.add("is-on"); }, 60);   // si la tele no dispara animaciones, igual se ve
    }
    /* Barrido de seguridad: ningún recuadro de molinete vive más de 12 s, aunque la tele pierda un temporizador. */
    setInterval(function () { var t = Date.now(); Array.prototype.forEach.call(document.querySelectorAll(".tv-pasa"), function (c) { var n = Number(c.getAttribute("data-t") || 0); if (!n || t - n > 12000) c.remove(); }); }, 1000);
    /* Escucha el último acceso de la sucursal enlazada. Solo se muestra un paso reciente (no el de hace rato al prender). */
    function escucharAcceso(suc) {
        if (suc === A.suc) return;
        clearTimeout(A.otra); T.probado = false;
        if (A.baja) { A.baja(); A.baja = null; } A.suc = suc; A.ultima = "";
        if (!suc || pais !== "bolivia") return;
        A.baja = dbSucursal().collection("tv_acceso").doc(suc).onSnapshot(function (d) {
            if (!d.exists) return; var x = d.data();
            var misma = x.marca === A.ultima && !!x.pendiente === A.pend; if (misma) return;
            var primera = !A.ultima; A.ultima = x.marca; A.pend = !!x.pendiente;
            if (d.metadata.hasPendingWrites || !x.recibido) return;   // la hora del servidor todavía no llegó
            var edad = ahoraServidor() - ms(x.recibido);
            if (edad > 20000 || (primera && edad > 8000)) return;
            mostrarAcceso(x);
        }, function (e) {
            /* La base cortó la escucha (sin permiso o un tropiezo): se vuelve a intentar sola, no queda sorda hasta reiniciar la tele. */
            negada(e); A.baja = null; A.otra = setTimeout(function () { var s = A.suc; A.suc = null; escucharAcceso(s); }, 60000);
        });
    }

    /* ---------- clase en pantalla: el entrenador da la clase desde la app y la tele muestra ejercicio y contador ---------- */
    var CLASE_TV = window.CM_CLASE_TV || ("https://southamerica-east1-" + ((window.CM_FIREBASE_CONFIG && window.CM_FIREBASE_CONFIG.projectId) || "centro-de-comando-a57cf") + ".cloudfunctions.net/claseTv");
    function claseCambia(activa) {
        if (activa === !!E.enClase) return;
        E.enClase = activa;
        if (activa) { clearTimeout(E.reloj); Array.prototype.forEach.call(document.querySelectorAll("#tv video"), function (v) { try { v.pause(); } catch (e) {} }); return; }
        /* Terminó la clase: la lista sigue donde estaba (si no cambió mientras tanto). */
        var f0 = E.firma; reprogramar(); if (E.firma === f0) mostrar();
    }
    function iniciarClase() {
        if (E.claseLista || !window.ClaseTv || (E.pantalla && E.pantalla.videowall)) return;
        E.claseLista = true;
        window.ClaseTv.iniciar({ doc: col("tv_clase").doc(codigo), funcion: CLASE_TV, pais: pais, codigo: codigo, vista: !!q.get("vista"), secreto: secretoTv, desfase: function () { return A.desfase; }, alCambiar: claseCambia });
    }
    /* Demo para mostrar cómo se ve, sin Firebase ni código: pantalla.html?demo=clase (o ?demo=pin). */
    if ((q.get("demo") === "clase" || q.get("demo") === "pin") && window.ClaseTv) { window.ClaseTv.demo(q.get("demo")); return; }

    /* ---------- arranque ---------- */
    if (!window.firebase || !firebase.firestore) { document.body.appendChild(el("p", "", "Esta pantalla no tiene internet. Revisá la conexión.")); return; }
    if (!L.codigoValido(codigo)) { pedirCodigo(""); return; }
    guardarCookie({ codigo: codigo, pais: pais }); try { localStorage.setItem(K, JSON.stringify({ codigo: codigo, pais: pais })); } catch (e) {}
    poner(espera("Calistenia Company", "Conectando la pantalla " + codigo + "…"));
    var primera = true;
    col("tv_pantalla").doc(codigo).onSnapshot({ includeMetadataChanges: true }, function (d) {
        medirDesfase(d);
        /* Sin internet (apagón, cambio de wifi) Firestore avisa «no existe» desde su memoria vacía. Eso NO es un borrado:
           solo se la da por borrada si lo confirma el servidor. La pantalla queda enlazada hasta entonces. */
        if (!d.exists && d.metadata.fromCache) { if (primera) poner(espera("Sin conexión", "La pantalla " + codigo + " vuelve sola cuando haya internet")); return; }
        if (d.metadata.fromCache && d.exists && !primera) return;
        /* «No existe» confirmado por el servidor una sola vez puede ser un tropiezo: se verifica 3 veces (cada 20 s) antes de desenlazar,
           y mientras tanto la pantalla sigue con lo último que tenía. */
        if (!d.exists && primera && !E.dudas) { E.dudas = 1; poner(espera("Calistenia Company", "Verificando la pantalla " + codigo + "…")); var chequeo = function () {
            col("tv_pantalla").doc(codigo).get({ source: "server" }).then(function (r) {
                if (r.exists) { location.reload(); return; }
                if (++E.dudas > 3) { E.dudas = 99; guardarCookie(null); try { localStorage.removeItem(K); } catch (e) {} pedirCodigo("La pantalla " + codigo + " se borró del centro de mando. Enlazala de nuevo con este código."); } else setTimeout(chequeo, 20000);
            }, function () { setTimeout(chequeo, 20000); }); }; setTimeout(chequeo, 20000); return; }
        if (E.dudas && !d.exists) return;
        if (!d.exists) { if (primera) { guardarCookie(null); try { localStorage.removeItem(K); } catch (e) {} pedirCodigo("La pantalla " + codigo + " se borró del centro de mando. Enlazala de nuevo con este código."); } else if (!E.borrada) {
            /* Borrada con la tele prendida: antes quedaba en «Sin contenido» hasta que alguien la reiniciaba.
               Se confirma con el servidor 3 veces (cada 20 s) y recién ahí se desenlaza y muestra el código para enlazarla de nuevo. */
            E.borrada = 1; E.pantalla = null; escucharLista(null); reprogramar();
            var confirmar = function () {
                col("tv_pantalla").doc(codigo).get({ source: "server" }).then(function (r) {
                    if (r.exists) { E.borrada = 0; return; }
                    if (++E.borrada > 3) { guardarCookie(null); try { localStorage.removeItem(K); } catch (e) {} location.replace("pantalla.html?pais=" + pais); } else setTimeout(confirmar, 20000);
                }, function () { setTimeout(confirmar, 20000); });
            }; setTimeout(confirmar, 20000);
        } primera = false; return; }
        E.borrada = 0; var antes = E.pantalla; E.pantalla = d.data();
        /* «Recargar» desde el panel: la pantalla vuelve a abrir la página (toma la última versión). */
        if (!primera && antes && E.pantalla.recargar && E.pantalla.recargar !== antes.recargar) { location.reload(); return; }
        if (primera) { primera = false; latido(); setInterval(latido, 60000); }
        iniciarClase();
        escucharLista(E.pantalla.lista || null); escucharAcceso(E.pantalla.acceso_sucursal || null); iniciarSesionTele(); reprogramar();
    }, function () { poner(espera("Sin conexión", "La pantalla " + codigo + " vuelve sola cuando haya internet")); });
    /* Cada medio minuto revisa horarios y avisos vencidos; de madrugada se recarga para tomar la última versión. */
    setInterval(function () { reprogramar(); var h = new Date(); if (h.getHours() === 4 && h.getMinutes() === 0 && performance.now() > 3600000) location.reload(); }, 30000);
    /* Versión nueva del programa: cada 5 minutos mira cuál es el script vigente y, si cambió, la tele se recarga sola
       (así no hace falta tocar «Recargar» en cada pantalla después de una mejora). */
    var VER = (function () { var sc = document.querySelector('script[src*="pantalla.js"]'), m = sc && /[?&]v=(\d+)/.exec(sc.getAttribute("src") || ""); return m ? m[1] : ""; })();
    if (VER) setInterval(function () {
        fetch("pantalla.html?_=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) {
            var m = /pantalla\.js\?v=(\d+)/.exec(t || ""); if (m && m[1] !== VER) location.reload();
        }, function () {});
    }, 300000);
    /* Red de seguridad: si la tele acumula errores o se queda sin datos de su pantalla por mucho rato, se recarga sola (máx. una vez cada 10 min). */
    var errores = 0, sinDatos = 0;
    function recargarSegura() { try { var u = Number(sessionStorage.getItem("cm_tv_rec") || 0); if (Date.now() - u < 600000) return; sessionStorage.setItem("cm_tv_rec", String(Date.now())); } catch (e) {} location.reload(); }
    window.addEventListener("error", function () { errores++; });
    window.addEventListener("unhandledrejection", function () { errores++; });
    setInterval(function () { if (errores >= 5) recargarSegura(); errores = 0; if (!E.pantalla && !E.dudas && navigator.onLine !== false) { if (++sinDatos >= 5) recargarSegura(); } else sinDatos = 0; }, 60000);
    window.addEventListener("online", function () { reprogramar(); });
    document.addEventListener("keydown", function (e) { if (e.key === "ArrowRight" && E.items.length > 1) avanzar(); });
})();
