/* =====================================================================================================
   Extreme Nutrition · la app (pantalla + Firestore). Empresa independiente: sin ERP, con sus propias cuentas
   (correo y contraseña de Firebase que crea Administración) y sus propias colecciones con prefijo xn_.
   Roles: admin (Administración, ve todo), supervisor (inventario, control de tiendas, ventas y banco) y vendedor
   (vende en su tienda, sus clientes, su seguimiento). Dirección General entra también con su sesión del centro de mando.
   La seguridad real está en firestore.rules (bloque «Extreme Nutrition»). La lógica pura, en xn-logica.js y xn-voz.js.
   ===================================================================================================== */
(function () {
    "use strict";
    var CFG = window.CM_FIREBASE_CONFIG;
    var DUENO = "8f44fa04-0d56-453d-98a9-7af3fc13862d";          // Dirección General (usuario del ERP), igual que en firestore.rules
    var X = window.XN, V = window.XN_VOZ;
    var $ = function (id) { return document.getElementById(id); };
    if (!CFG || !window.firebase) { document.body.innerHTML = "<p style='padding:20px'>No se pudo cargar Firebase. Revisá la conexión y recargá.</p>"; return; }
    /* Dos conexiones: «extreme» (las cuentas propias de Extreme Nutrition) y la del centro de mando (solo para reconocer
       a Dirección General si ya entró allá). Así entrar o salir acá nunca cierra la sesión del centro de mando. */
    var appX = firebase.initializeApp(CFG, "extreme"), appC = firebase.initializeApp(CFG);
    var auth = appX.auth(), db = appX.firestore(), FV = firebase.firestore.FieldValue;

    /* ---------- estado ---------- */
    var S = { yo: null, cfg: X.config({}), cfgRaw: {}, productos: [], lotes: [], clientes: [], ventas: [], contactos: [], usuarios: [], campanas: [], gastos: [], cierres: {}, vista: "", sub: {}, carrito: null, subs: [] };
    var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
    var bs = function (n) { return "Bs " + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString("es-BO", { minimumFractionDigits: 0, maximumFractionDigits: 2 }); };
    var hoy = function () { return X.hoyBO(); };
    /* Fecha y hora de Bolivia (UTC-4) de una marca ISO guardada en UTC: «AAAA-MM-DD HH:MM». */
    function horaBO(isoTxt) { var d = new Date(isoTxt); if (isNaN(d)) return ""; return new Date(d.getTime() - 4 * 3600000).toISOString().slice(0, 16).replace("T", " "); }
    function toast(t, ms) { var e = $("toast"); e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { e.hidden = true; }, ms || 3200); }
    function fallo(e) { console.error(e); var m = e && e.code === "permission-denied" ? "No tenés permiso para esto." : (e && e.message) || String(e); toast("Error: " + m, 6000); }
    function modal(html) { $("modal-caja").innerHTML = html; $("modal").hidden = false; }
    function cerrarModal() { $("modal").hidden = true; $("modal-caja").innerHTML = ""; }
    $("modal").addEventListener("click", function (e) { if (e.target.id === "modal" || e.target.hasAttribute("data-cerrar")) cerrarModal(); });

    /* ---------- tema ---------- */
    function ponerTema(t) { document.documentElement.setAttribute("data-theme", t); $("tema").textContent = t === "light" ? "☾" : "☀"; var m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t === "light" ? "#F4F5F7" : "#09090A"; }
    ponerTema(document.documentElement.getAttribute("data-theme") || "dark");
    $("tema").onclick = function () { var n = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light"; try { localStorage.setItem("cm_tema_v2", n === "light" ? "blanco" : "oscuro"); } catch (e) {} ponerTema(n); };

    /* ---------- helpers de datos ---------- */
    function rol() { return S.yo ? S.yo.rol : ""; }
    function esAdmin() { return rol() === "admin"; }
    function esSup() { return rol() === "admin" || rol() === "supervisor"; }
    function sucursales() { return S.cfg.sucursales.filter(function (s) { return s.activa !== false; }); }
    function tiendas() { return sucursales().filter(function (s) { return s.tipo !== "almacen"; }); }
    function nomSuc(id) { var s = S.cfg.sucursales.filter(function (x) { return x.id === id; })[0]; return s ? s.nombre : id || "—"; }
    function mapaTiendas() { var o = {}; S.cfg.sucursales.forEach(function (s) { o[s.id] = s.nombre; }); return o; }
    function prod(id) { return S.productos.filter(function (p) { return p.id === id; })[0]; }
    function etq(p) { return p ? V.etiqueta(p) : "(producto borrado)"; }
    function nomUsuario(id) { var u = S.usuarios.filter(function (x) { return x.id === id; })[0]; return u ? u.nombre || u.id : id === DUENO ? "Dirección" : id || "—"; }
    function optsSuc(sel, lista) { return (lista || sucursales()).map(function (s) { return "<option value='" + esc(s.id) + "'" + (s.id === sel ? " selected" : "") + ">" + esc(s.nombre) + "</option>"; }).join(""); }
    function stock() { return X.stockPor(S.lotes); }
    function lotesDe(suc, p) { return S.lotes.filter(function (l) { return l.sucursal === suc && l.producto === p && l.cantidad > 0; }); }
    function sucPropia() { return S.yo && S.yo.sucursal && S.cfg.sucursales.some(function (s) { return s.id === S.yo.sucursal; }) ? S.yo.sucursal : ""; }

    /* ---------- dictado por voz (Web Speech API del navegador) ---------- */
    var Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    function botonMic(idTexto) { return Rec ? "<button type='button' class='xn-mic' data-mic='" + idTexto + "' title='Dictar con la voz'>🎤 Dictar</button>" : ""; }
    var recActual = null;
    document.addEventListener("click", function (e) {
        var b = e.target.closest && e.target.closest("[data-mic]");
        if (!b) return;
        if (recActual) { recActual.stop(); return; }
        var area = $(b.getAttribute("data-mic")); if (!area) return;
        var r = new Rec(); r.lang = "es-BO"; r.continuous = true; r.interimResults = true;
        var base = area.value ? area.value.replace(/\s*$/, " ") : "";
        r.onresult = function (ev) {
            var fin = "", tmp = "";
            for (var i = 0; i < ev.results.length; i++) { if (ev.results[i].isFinal) fin += ev.results[i][0].transcript + " "; else tmp += ev.results[i][0].transcript; }
            area.value = (base + fin + tmp).replace(/\s+/g, " ").trimStart();
            area.dispatchEvent(new Event("input", { bubbles: true }));
        };
        r.onerror = function (ev) { if (ev.error === "not-allowed") toast("El navegador no dejó usar el micrófono: permitilo y probá de nuevo."); else if (ev.error !== "no-speech" && ev.error !== "aborted") toast("Dictado: " + ev.error); };
        r.onend = function () { b.classList.remove("on"); b.textContent = "🎤 Dictar"; recActual = null; area.dispatchEvent(new Event("change", { bubbles: true })); };
        try { r.start(); recActual = r; b.classList.add("on"); b.textContent = "■ Parar"; } catch (er) { toast("No se pudo iniciar el dictado."); }
    });

    /* =================================================================================================
       INGRESO (cuentas propias) Y SESIÓN
       ================================================================================================= */
    function mostrar(id) { ["ingreso", "sin-acceso", "app", "nav"].forEach(function (x) { $(x).hidden = x !== id && !(id === "app" && x === "nav"); }); }
    $("f-ingreso").onsubmit = function (e) {
        e.preventDefault();
        var em = $("in-email").value.trim().toLowerCase(), cl = $("in-clave").value;
        $("in-error").textContent = ""; $("in-btn").disabled = true;
        auth.signInWithEmailAndPassword(em, cl).then(function () { location.reload(); }).catch(function (er) {
            $("in-error").textContent = /invalid|wrong|not-found|credential/.test(er.code || "") ? "Correo o contraseña incorrectos." : er.code === "auth/too-many-requests" ? "Demasiados intentos. Esperá unos minutos." : "No se pudo entrar: " + (er.message || er.code);
            $("in-btn").disabled = false;
        });
    };
    $("in-olvide").onclick = function () {
        var em = $("in-email").value.trim().toLowerCase();
        if (!em) { $("in-error").textContent = "Escribí tu correo arriba y tocá de nuevo."; return; }
        auth.sendPasswordResetEmail(em).then(function () { $("in-error").textContent = "Te mandamos un correo para elegir una contraseña nueva."; }).catch(function () { $("in-error").textContent = "Te mandamos un correo para elegir una contraseña nueva (si la cuenta existe)."; });
    };
    /* Cambiar la contraseña desde la app, sin correo: hay que escribir la actual (así no la cambia alguien que pase con la sesión abierta). */
    function cambiarClave() {
        modal("<h2>Cambiar mi contraseña</h2><p class='xn-nota'>Escribí tu contraseña actual y después la nueva (mínimo 6 caracteres).</p>" +
            "<div class='xn-fila'><label>Contraseña actual<input id='cc-act' type='password' autocomplete='current-password'></label></div>" +
            "<div class='xn-fila'><label>Contraseña nueva<input id='cc-nue' type='password' autocomplete='new-password'></label><label>Repetir la nueva<input id='cc-rep' type='password' autocomplete='new-password'></label></div>" +
            "<p id='cc-err' class='xn-nota' style='color:#F97316'></p>" +
            "<div class='xn-botones'><button type='button' class='xn-btn xn-btn--rojo' id='cc-guardar'>Cambiar</button><button type='button' class='xn-btn' data-cerrar>Cancelar</button></div>");
        $("cc-guardar").onclick = function () {
            var act = $("cc-act").value, nue = $("cc-nue").value, rep = $("cc-rep").value, u = auth.currentUser;
            $("cc-err").textContent = "";
            if (!u || !u.email) { $("cc-err").textContent = "Volvé a entrar y probá de nuevo."; return; }
            if (!act) { $("cc-err").textContent = "Escribí tu contraseña actual."; return; }
            if (nue.length < 6) { $("cc-err").textContent = "La contraseña nueva necesita al menos 6 caracteres."; return; }
            if (nue !== rep) { $("cc-err").textContent = "Las dos contraseñas nuevas no coinciden."; return; }
            if (nue === act) { $("cc-err").textContent = "La contraseña nueva tiene que ser distinta de la actual."; return; }
            $("cc-guardar").disabled = true;
            var cred = firebase.auth.EmailAuthProvider.credential(u.email, act);
            u.reauthenticateWithCredential(cred).then(function () { return u.updatePassword(nue); }).then(function () {
                cerrarModal(); toast("Contraseña cambiada. La próxima vez entrá con la nueva.", 6000);
            }).catch(function (e) {
                $("cc-guardar").disabled = false;
                $("cc-err").textContent = e && (e.code === "auth/wrong-password" || e.code === "auth/invalid-credential") ? "La contraseña actual no es correcta." :
                    e && e.code === "auth/weak-password" ? "La contraseña nueva es muy débil: elegí otra." :
                    e && e.code === "auth/too-many-requests" ? "Demasiados intentos. Esperá unos minutos." :
                    e && e.code === "auth/requires-recent-login" ? "Por seguridad, salí y volvé a entrar, y después cambiá la contraseña." : "No se pudo cambiar. Probá de nuevo.";
            });
        };
    }
    /* Salir cierra solo la cuenta de Extreme Nutrition (la sesión del centro de mando queda como estaba). */
    function salir() {
        S.subs.forEach(function (u) { try { u(); } catch (e) {} }); S.subs = [];
        try { sessionStorage.setItem("xn_sin_dueno", "1"); } catch (e) {}
        auth.signOut().then(function () { location.reload(); });
    }
    $("sin-salir").onclick = salir;
    function primerEstado(a) { return new Promise(function (ok) { var off = a.onAuthStateChanged(function (u) { off(); ok(u); }); }); }

    Promise.all([primerEstado(auth), primerEstado(appC.auth())]).then(function (us) {
        var u = us[0], uc = us[1], sinDueno = false;
        try { sinDueno = sessionStorage.getItem("xn_sin_dueno") === "1"; } catch (e) {}
        if (!u && uc && uc.uid === DUENO && !sinDueno) {
            /* Dirección General con su sesión del centro de mando (mismo sitio): entra como Administración. */
            return uc.getIdTokenResult().then(function (t) {
                var c = t.claims || {};
                if (!(c.cm === 1 && Number(c.vence) > Date.now())) return null;
                db = appC.firestore();
                return { id: DUENO, nombre: c.nombre || "Dirección General", rol: "admin", sucursal: "", activo: true, dueno: true };
            }).then(function (yo) { return { u: uc, yo: yo }; });
        }
        if (!u) return { u: null };
        var em = (u.email || "").toLowerCase();
        return db.collection("xn_usuario").doc(em).get().then(function (d) { return { u: u, yo: d.exists && d.data().activo !== false ? Object.assign({ id: em }, d.data()) : null }; }).catch(function () { return { u: u, yo: null }; });
    }).then(function (r) {
        var u = r.u, yo = r.yo;
        if (!u) { S.yo = null; mostrar("ingreso"); $("quien").textContent = ""; return; }
        {
            if (!yo || !X.ROLES[yo.rol]) {
                $("sin-texto").textContent = u.email ? "La cuenta " + u.email + " existe, pero Administración todavía no le asignó un rol en Extreme Nutrition (o está desactivada)." : "Tu sesión del centro de mando venció. Entrá de nuevo allá o usá tu correo de Extreme Nutrition.";
                mostrar("sin-acceso"); return;
            }
            S.yo = yo;
            $("quien").innerHTML = "<b>" + esc(yo.nombre || yo.id) + "</b> · " + esc(X.ROLES[yo.rol]) + (yo.sucursal ? " · <span id='quien-suc'></span>" : "") + " <button type='button' class='xn-btn xn-btn--chico' id='mi-clave'>Mi contraseña</button> <button type='button' class='xn-btn xn-btn--chico' id='salir'>Salir</button>";
            $("salir").onclick = salir;
            $("mi-clave").onclick = cambiarClave;
            mostrar("app");
            escuchar();
        }
    }).catch(fallo);

    /* ---------- lectura en vivo de los datos ---------- */
    var pintar = (function () { var t; return function () { clearTimeout(t); t = setTimeout(render, 60); }; })();
    function lista(snap) { return snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }); }
    function escuchar() {
        var s = S.subs, yo = S.yo;
        s.push(db.collection("xn_config").doc("general").onSnapshot(function (d) {
            S.cfgRaw = d.exists ? d.data() : {};
            var c = Object.assign({}, S.cfgRaw);
            var suc = Array.isArray(c.sucursales) ? c.sucursales.slice() : [];
            if (!suc.some(function (x) { return x.id === X.ALMACEN; })) suc.unshift({ id: X.ALMACEN, nombre: "Almacén central", tipo: "almacen" });
            c.sucursales = suc;
            S.cfg = X.config(c);
            if ($("quien-suc")) $("quien-suc").textContent = nomSuc(yo.sucursal);
            pintar();
        }, fallo));
        s.push(db.collection("xn_producto").onSnapshot(function (q) { S.productos = lista(q).sort(function (a, b) { return etq(a).localeCompare(etq(b)); }); pintar(); }, fallo));
        s.push(db.collection("xn_lote").where("cantidad", ">", 0).onSnapshot(function (q) { S.lotes = lista(q); pintar(); }, fallo));
        s.push(db.collection("xn_cliente").onSnapshot(function (q) { S.clientes = lista(q).sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); }); pintar(); }, fallo));
        s.push(db.collection("xn_campana").onSnapshot(function (q) { S.campanas = lista(q); pintar(); }, fallo));
        var desde = X.sumarDias(hoy(), -62);
        if (esSup()) {
            s.push(db.collection("xn_venta").where("dia", ">=", desde).onSnapshot(function (q) { S.ventas = lista(q); pintar(); }, fallo));
            s.push(db.collection("xn_contacto").where("dia", ">=", X.sumarDias(hoy(), -120)).onSnapshot(function (q) { S.contactos = lista(q); pintar(); }, fallo));
            s.push(db.collection("xn_usuario").onSnapshot(function (q) { S.usuarios = lista(q); pintar(); }, function () {}));
            s.push(db.collection("xn_gasto").where("dia", ">=", desde).onSnapshot(function (q) { S.gastos = lista(q); pintar(); }, fallo));
            s.push(db.collection("xn_cierre").where("dia", ">=", desde).onSnapshot(function (q) { S.cierres = {}; lista(q).forEach(function (c) { S.cierres[c.id] = c; }); pintar(); }, fallo));
        } else {
            s.push(db.collection("xn_venta").where("vendedor", "==", yo.id).onSnapshot(function (q) { S.ventas = lista(q).filter(function (v) { return v.dia >= desde; }); pintar(); }, fallo));
            s.push(db.collection("xn_contacto").where("vendedor", "==", yo.id).onSnapshot(function (q) { S.contactos = lista(q); pintar(); }, fallo));
        }
        armarNav();
    }

    /* =================================================================================================
       NAVEGACIÓN
       ================================================================================================= */
    var VISTAS = [
        { id: "vender", t: "Vender", roles: ["admin", "supervisor", "vendedor"] },
        { id: "seguimiento", t: "Seguimiento", roles: ["admin", "supervisor", "vendedor"] },
        { id: "clientes", t: "Clientes", roles: ["admin", "supervisor", "vendedor"] },
        { id: "inventario", t: "Inventario", roles: ["admin", "supervisor", "vendedor"] },
        { id: "vencimientos", t: "Vencimientos", roles: ["admin", "supervisor", "vendedor"] },
        { id: "productos", t: "Productos", roles: ["admin", "supervisor"] },
        { id: "control", t: "Control diario", roles: ["admin", "supervisor"] },
        { id: "reportes", t: "Ventas y utilidad", roles: ["admin", "supervisor"] },
        { id: "config", t: "Configuración", roles: ["admin"] },
        { id: "ayuda", t: "Ayuda", roles: ["admin", "supervisor", "vendedor"] }
    ];
    function armarNav() {
        var vs = VISTAS.filter(function (v) { return v.roles.indexOf(rol()) >= 0; });
        var pedida = (location.hash || "").replace("#", "");
        S.vista = vs.some(function (v) { return v.id === pedida; }) ? pedida : vs[0].id;
        $("nav").innerHTML = vs.map(function (v) { return "<button type='button' data-vista='" + v.id + "'>" + v.t + "<span class='xn-badge' data-badge='" + v.id + "' hidden></span></button>"; }).join("");
        $("nav").onclick = function (e) { var b = e.target.closest("[data-vista]"); if (!b) return; S.vista = b.getAttribute("data-vista"); history.replaceState(null, "", "#" + S.vista); render(); window.scrollTo(0, 0); };
        render();
    }
    function badges() {
        var t = misTareas().length, v = misAlertas().filter(function (a) { return a.nivel <= (S.cfg.alerta_meses[S.cfg.alerta_meses.length - 1] || 1); }).length;
        [["seguimiento", t], ["vencimientos", v]].forEach(function (x) { var b = document.querySelector("[data-badge='" + x[0] + "']"); if (b) { b.textContent = x[1]; b.hidden = !x[1]; } });
    }
    function render() {
        if (!S.yo) return;
        document.querySelectorAll("#nav [data-vista]").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-vista") === S.vista); });
        var foco = document.activeElement && document.activeElement.id, sel = foco && document.activeElement.selectionStart;
        var f = VISTA[S.vista]; if (f) f($("app"));
        badges();
        if (foco && $(foco) && $(foco) !== document.activeElement) { $(foco).focus(); try { if (sel != null) $(foco).setSelectionRange(sel, sel); } catch (e) {} }
    }
    function subNav(vista, opciones) {
        var act = S.sub[vista] && opciones.some(function (o) { return o[0] === S.sub[vista]; }) ? S.sub[vista] : opciones[0][0];
        S.sub[vista] = act;
        return { act: act, html: "<div class='xn-sub'>" + opciones.map(function (o) { return "<button type='button' data-sub='" + vista + ":" + o[0] + "' class='" + (o[0] === act ? "on" : "") + "'>" + o[1] + "</button>"; }).join("") + "</div>" };
    }
    document.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-sub]"); if (!b) return; var p = b.getAttribute("data-sub").split(":"); S.sub[p[0]] = p[1]; render(); });
    var VISTA = {};

    /* =================================================================================================
       VENDER
       ================================================================================================= */
    function carritoNuevo() { return { sucursal: sucPropia() || (tiendas()[0] || {}).id || X.ALMACEN, items: [], cliente: null, tel: "", nombreNuevo: "", desc: { tipo: "%", valor: "" }, pago: "", busca: "" }; }
    VISTA.vender = function (el) {
        if (!S.carrito) S.carrito = carritoNuevo();
        var c = S.carrito, st = stock(), fija = rol() === "vendedor" && sucPropia();
        if (fija) c.sucursal = sucPropia();
        /* Si la configuración llegó después de abrir la pantalla, arranca en la primera tienda (no en el almacén). */
        else if (!c.elegida && !c.items.length && c.sucursal === X.ALMACEN && tiendas().length) c.sucursal = tiendas()[0].id;
        if (!S.productos.length) { el.innerHTML = "<div class='xn-vacio'>Todavía no hay productos cargados." + (esSup() ? " Cargalos en <b>Productos</b> (escribiendo o dictando)." : " Pedile a Administración que los cargue.") + "</div>"; return; }
        var q = c.busca.trim(), res = q ? V.buscarProducto(q, S.productos).slice(0, 8).map(function (r) { return r.producto; }) : [];
        var tot = X.totalVenta(c.items.map(function (i) { return { cantidad: i.cantidad, precio: i.precio }; }), { tipo: c.desc.tipo, valor: c.desc.valor });
        var cli = c.cliente ? S.clientes.filter(function (x) { return x.id === c.cliente; })[0] : null;
        var pts = X.puntosDe(tot.total, S.cfgRaw);
        el.innerHTML =
            "<div class='xn-grid xn-grid2'>" +
            "<section class='xn-panel'><h2>Productos <span class='xn-fila fijo' style='flex:0 0 auto'>" + (fija ? "<span class='xn-et'>" + esc(nomSuc(c.sucursal)) + "</span>" : "<select id='v-suc' style='width:auto'>" + optsSuc(c.sucursal) + "</select>") + "</span></h2>" +
            "<div class='xn-fila'><input id='v-busca' placeholder='Buscar: marca, nombre, sabor…' value='" + esc(c.busca) + "' autocomplete='off'>" + botonMic("v-busca") + "</div>" +
            "<div class='xn-lista' style='margin-top:10px'>" + (q ? (res.length ? res.map(function (p) {
                var n = st.de(c.sucursal, p.id);
                return "<div class='xn-item clic' data-agregar='" + p.id + "'><div><div class='xn-item__t'>" + esc(etq(p)) + "</div><div class='xn-item__d'>" + bs(p.precio) + " · " + (n > 0 ? n + " en esta tienda" : "<span style='color:var(--rojo)'>sin stock en esta tienda</span>") + "</div></div><button type='button' class='xn-btn xn-btn--chico'>+ Agregar</button></div>";
            }).join("") : "<div class='xn-vacio'>No encontré ese producto.</div>") : "<p class='xn-tenue'>Escribí o dictá el producto. Tocá para agregarlo.</p>") + "</div></section>" +
            "<section class='xn-panel'><h2>Venta</h2>" +
            (c.items.length ? "<div class='xn-tabla-envoltura'><table class='xn-tabla xn-carrito'><tbody>" + c.items.map(function (i, k) {
                var p = prod(i.producto), n = st.de(c.sucursal, i.producto);
                return "<tr><td>" + esc(etq(p)) + (i.cantidad > n ? "<div class='xn-tenue' style='color:var(--amarillo)'>Stock en sistema: " + n + " (se avisa al supervisor)</div>" : "") + "</td>" +
                    "<td><span class='xn-cant'><button type='button' data-menos='" + k + "'>−</button><b>" + i.cantidad + "</b><button type='button' data-mas='" + k + "'>+</button></span></td>" +
                    "<td class='n'>" + (esSup() ? "<input type='number' min='0' step='0.5' data-precio='" + k + "' value='" + i.precio + "' style='width:90px'>" : bs(i.precio)) + "</td>" +
                    "<td class='n'>" + bs(i.precio * i.cantidad) + "</td><td><button type='button' class='xn-btn xn-btn--chico' data-quitar='" + k + "' title='Quitar'>✕</button></td></tr>";
            }).join("") + "</tbody></table></div>" : "<div class='xn-vacio'>Buscá y agregá productos arriba.</div>") +
            "<h3 style='margin-top:14px'>Cliente</h3>" +
            (cli ? "<div class='xn-item'><div><div class='xn-item__t'>" + esc(cli.nombre) + "</div><div class='xn-item__d'>" + esc(cli.telefono || "") + " · " + (Number(cli.puntos) || 0) + " puntos</div></div><button type='button' class='xn-btn xn-btn--chico' id='v-sin-cli'>Cambiar</button></div>"
                : "<div class='xn-fila'><input id='v-tel' inputmode='tel' placeholder='Celular del cliente' value='" + esc(c.tel) + "'><input id='v-nom' placeholder='Nombre (si es nuevo)' value='" + esc(c.nombreNuevo) + "'></div>" + candidatosCliente(c.tel) +
                  "<p class='xn-tenue'>Con su celular suma puntos y el sistema le hace el seguimiento. Si no quiere dejar datos, vendé igual.</p>") +
            "<h3 style='margin-top:14px'>Descuento</h3><div class='xn-fila'><select id='v-dt' class='fijo' style='width:80px'><option value='%'" + (c.desc.tipo === "%" ? " selected" : "") + ">%</option><option value='bs'" + (c.desc.tipo === "bs" ? " selected" : "") + ">Bs</option></select><input id='v-dv' type='number' min='0' step='0.5' placeholder='0' value='" + esc(c.desc.valor) + "'></div>" +
            "<h3 style='margin-top:14px'>Cobro</h3><div class='xn-pagos'>" + Object.keys(X.PAGOS).map(function (k) { return "<button type='button' data-pago='" + k + "' class='" + (c.pago === k ? "on" : "") + "'>" + X.PAGOS[k] + "</button>"; }).join("") + "</div>" +
            "<div style='margin-top:14px;display:flex;justify-content:space-between;align-items:end;gap:10px;flex-wrap:wrap'><div><div class='xn-tenue'>Subtotal " + bs(tot.subtotal) + (tot.descuento ? " · descuento " + bs(tot.descuento) : "") + "</div><div class='xn-total'>" + bs(tot.total) + "</div>" + (pts ? "<div class='xn-tenue'>Suma " + pts + " puntos</div>" : "") + "</div>" +
            "<button type='button' class='xn-btn xn-btn--rojo xn-btn--grande' id='v-cobrar'" + (c.items.length && c.pago ? "" : " disabled") + ">Cobrar</button></div></section></div>" +
            ventasDeHoy();
        var on = function (id, ev, fn) { var x = $(id); if (x) x.addEventListener(ev, fn); };
        on("v-suc", "change", function () { c.sucursal = this.value; c.elegida = true; render(); });
        on("v-busca", "input", function () { c.busca = this.value; pintar(); });
        on("v-tel", "input", function () { c.tel = this.value; pintar(); });
        on("v-nom", "input", function () { c.nombreNuevo = this.value; });
        on("v-dt", "change", function () { c.desc.tipo = this.value; render(); });
        on("v-dv", "input", function () { c.desc.valor = this.value; pintar(); });
        on("v-sin-cli", "click", function () { c.cliente = null; render(); });
        on("v-cobrar", "click", cobrar);
        el.querySelectorAll("[data-agregar]").forEach(function (b) { b.onclick = function () {
            var p = prod(b.getAttribute("data-agregar")), ya = c.items.filter(function (i) { return i.producto === p.id; })[0];
            if (ya) ya.cantidad++; else c.items.push({ producto: p.id, cantidad: 1, precio: Number(p.precio) || 0 });
            c.busca = ""; render(); if ($("v-busca")) $("v-busca").focus();
        }; });
        el.querySelectorAll("[data-mas]").forEach(function (b) { b.onclick = function () { c.items[+b.getAttribute("data-mas")].cantidad++; render(); }; });
        el.querySelectorAll("[data-menos]").forEach(function (b) { b.onclick = function () { var i = c.items[+b.getAttribute("data-menos")]; if (i.cantidad > 1) i.cantidad--; render(); }; });
        el.querySelectorAll("[data-quitar]").forEach(function (b) { b.onclick = function () { c.items.splice(+b.getAttribute("data-quitar"), 1); render(); }; });
        el.querySelectorAll("[data-precio]").forEach(function (b) { b.onchange = function () { c.items[+b.getAttribute("data-precio")].precio = Number(b.value) || 0; render(); }; });
        el.querySelectorAll("[data-pago]").forEach(function (b) { b.onclick = function () { c.pago = b.getAttribute("data-pago"); render(); }; });
        el.querySelectorAll("[data-elegir-cli]").forEach(function (b) { b.onclick = function () { c.cliente = b.getAttribute("data-elegir-cli"); render(); }; });
    };
    function candidatosCliente(tel) {
        var d = String(tel || "").replace(/\D/g, "");
        if (d.length < 4) return "";
        var m = S.clientes.filter(function (x) { return String(x.telefono || "").replace(/\D/g, "").indexOf(d) >= 0; }).slice(0, 4);
        return m.length ? "<div class='xn-lista' style='margin-top:6px'>" + m.map(function (x) { return "<div class='xn-item clic' data-elegir-cli='" + x.id + "'><div><div class='xn-item__t'>" + esc(x.nombre) + "</div><div class='xn-item__d'>" + esc(x.telefono) + " · " + (Number(x.puntos) || 0) + " puntos</div></div><span class='xn-btn xn-btn--chico'>Elegir</span></div>"; }).join("") + "</div>" : (d.length >= 8 ? "<p class='xn-tenue'>Cliente nuevo: escribí su nombre y queda registrado al cobrar.</p>" : "");
    }
    function ventasDeHoy() {
        var c = S.carrito, d = hoy();
        var v = S.ventas.filter(function (x) { return x.dia === d && x.sucursal === c.sucursal && !x.anulada && (esSup() || x.vendedor === S.yo.id); }).sort(function (a, b) { return String(b.fecha).localeCompare(String(a.fecha)); });
        if (!v.length) return "";
        var t = X.cierreDia(v, c.sucursal, d);
        return "<section class='xn-panel'><h2>Hoy en " + esc(nomSuc(c.sucursal)) + " <span class='xn-tenue'>" + t.ventas + " ventas · efectivo " + bs(t.efectivo) + " · tarjeta " + bs(t.tarjeta) + " · QR " + bs(t.qr) + " · <b>" + bs(t.total) + "</b></span></h2>" +
            "<div class='xn-tabla-envoltura'><table class='xn-tabla'><thead><tr><th>Hora</th><th>Cliente</th><th>Detalle</th><th>Pago</th><th class='n'>Total</th></tr></thead><tbody>" +
            v.slice(0, 30).map(function (x) { return "<tr><td>" + esc(horaBO(x.fecha).slice(11)) + "</td><td>" + esc(x.cliente_nombre || "—") + "</td><td>" + esc((x.items || []).map(function (i) { return i.cantidad + "× " + i.etiqueta; }).join(", ")) + "</td><td>" + esc(X.PAGOS[x.pago] || x.pago) + "</td><td class='n'>" + bs(x.total) + "</td></tr>"; }).join("") + "</tbody></table></div></section>";
    }
    function cobrar() {
        var c = S.carrito, btn = $("v-cobrar");
        var tel = String(c.tel || "").replace(/\D/g, ""), nom = String(c.nombreNuevo || "").trim();
        if (!c.cliente && tel) {
            var ya = S.clientes.filter(function (x) { return String(x.telefono || "").replace(/\D/g, "") === tel; })[0];
            if (ya) c.cliente = ya.id;
            else if (tel.length < 7) { toast("El celular parece incompleto."); return; }
            else if (!nom) { toast("Escribí el nombre del cliente nuevo."); return; }
        }
        btn.disabled = true; btn.textContent = "Guardando…";
        var dia = hoy(), ahora = new Date().toISOString(), ventaRef = db.collection("xn_venta").doc();
        var cliRef = c.cliente ? db.collection("xn_cliente").doc(c.cliente) : tel ? db.collection("xn_cliente").doc() : null;
        var lotesIds = {}; c.items.forEach(function (i) { lotesIds[i.producto] = lotesDe(c.sucursal, i.producto).map(function (l) { return l.id; }); });
        db.runTransaction(function (tx) {
            var lecturas = [];
            c.items.forEach(function (i) { lotesIds[i.producto].forEach(function (id) { lecturas.push(tx.get(db.collection("xn_lote").doc(id))); }); });
            if (cliRef && c.cliente) lecturas.push(tx.get(cliRef));
            return Promise.all(lecturas).then(function (docs) {
                var frescos = {}, cliDoc = null;
                docs.forEach(function (d) { if (d.ref.parent.id === "xn_lote") { if (d.exists) frescos[d.id] = Object.assign({ id: d.id }, d.data()); } else cliDoc = d; });
                var items = [], sinStock = false;
                c.items.forEach(function (i) {
                    var p = prod(i.producto) || {}, mis = lotesIds[i.producto].map(function (id) { return frescos[id]; }).filter(Boolean);
                    var f = X.tomarFEFO(mis, i.cantidad);
                    f.partes.forEach(function (pt) { tx.update(db.collection("xn_lote").doc(pt.id), { cantidad: FV.increment(-pt.cantidad), actualizado: ahora }); });
                    var costoFalta = f.falta * (Number(p.costo_ref) || 0);
                    if (f.falta > 0) sinStock = true;
                    items.push({ producto: i.producto, etiqueta: etq(p), cantidad: i.cantidad, precio: i.precio, costo_total: X.r2(f.costo + costoFalta), partes: f.partes.map(function (pt) { return { id: pt.id, cantidad: pt.cantidad }; }), sin_stock: f.falta });
                });
                var t = X.totalVenta(items, { tipo: c.desc.tipo, valor: c.desc.valor });
                var pts = cliRef ? X.puntosDe(t.total, S.cfgRaw) : 0;
                var cliNombre = cliDoc && cliDoc.exists ? cliDoc.data().nombre : nom;
                var venta = { dia: dia, fecha: ahora, sucursal: c.sucursal, vendedor: S.yo.id, vendedor_nombre: S.yo.nombre || S.yo.id, cliente: cliRef ? cliRef.id : "", cliente_nombre: cliRef ? cliNombre : "",
                    items: items, subtotal: t.subtotal, descuento: t.descuento, desc_tipo: c.desc.tipo, desc_valor: Number(c.desc.valor) || 0, total: t.total, costo: t.costo, pago: c.pago, puntos: pts, anulada: false, sin_stock: sinStock };
                tx.set(ventaRef, venta);
                if (cliRef) {
                    var ant = cliDoc && cliDoc.exists ? cliDoc.data() : null;
                    var principal = items.slice().sort(function (a, b) { return b.precio * b.cantidad - a.precio * a.cantidad; })[0];
                    var compras = ((ant && ant.compras) || []).concat([{ dia: dia, detalle: items.map(function (i) { return i.cantidad + "× " + i.etiqueta; }).join(", ").slice(0, 300), total: t.total, venta: ventaRef.id }]).slice(-15);
                    var datos = { puntos: FV.increment(pts), total_compras: FV.increment(t.total), compras_n: FV.increment(1), ultima_compra: dia, ultima_venta: ventaRef.id,
                        ultimo_producto: principal ? [prod(principal.producto) && prod(principal.producto).nombre, prod(principal.producto) && prod(principal.producto).sabor].filter(Boolean).join(" ") : "",
                        proxima_recompra: X.proximaRecompra(dia, items, S.productos, S.cfgRaw), compras: compras, actualizado: ahora };
                    if (ant) tx.update(cliRef, datos);
                    else tx.set(cliRef, Object.assign(datos, { nombre: nom, telefono: tel, vendedor: S.yo.id, sucursal: c.sucursal, canjes: 0, no_molestar: false, creado: ahora, puntos: pts, total_compras: t.total, compras_n: 1 }));
                }
                var ptsTotal = (cliDoc && cliDoc.exists ? Number(cliDoc.data().puntos) || 0 : 0) + pts;
                return { venta: venta, cliente: cliRef ? cliRef.id : "", telefono: cliDoc && cliDoc.exists ? cliDoc.data().telefono : tel, puntosTotal: ptsTotal };
            });
        }).then(function (r) {
            S.carrito = carritoNuevo(); if (!sucPropia()) { S.carrito.sucursal = r.venta.sucursal; S.carrito.elegida = true; }
            render();
            var cli = r.cliente ? { nombre: r.venta.cliente_nombre, telefono: r.telefono } : null;
            var msg = cli ? X.mensaje(S.cfg.plantillas.bienvenida, { nombre: X.primerNombre(cli.nombre), tienda: nomSuc(r.venta.sucursal), puntos: r.puntosTotal, meta: S.cfg.puntos.meta, premio: S.cfg.puntos.premio }) : "";
            var wa = cli ? X.linkWhatsApp(cli.telefono, msg, S.cfg.prefijo_tel) : "";
            modal("<h2>Venta guardada · " + bs(r.venta.total) + "</h2><p class='xn-nota'>" + esc(X.PAGOS[r.venta.pago]) + (r.venta.descuento ? " · descuento " + bs(r.venta.descuento) : "") + (r.venta.puntos ? " · sumó <b>" + r.venta.puntos + " puntos</b>" : "") + "</p>" +
                (r.venta.sin_stock ? "<p class='xn-nota' style='color:var(--amarillo)'>Algún producto no tenía stock en el sistema: quedó avisado al supervisor para revisar el inventario.</p>" : "") +
                (wa ? "<label>Mensaje de bienvenida (opcional)<textarea id='m-bienv'>" + esc(msg) + "</textarea></label><a class='xn-btn xn-btn--verde' id='m-wa' href='" + esc(wa) + "' target='_blank' rel='noopener'>Mandar por WhatsApp</a>" : "") +
                "<button type='button' class='xn-btn' data-cerrar>Listo, otra venta</button>");
            var mb = $("m-bienv"); if (mb) mb.oninput = function () { $("m-wa").href = X.linkWhatsApp(cli.telefono, mb.value, S.cfg.prefijo_tel); };
        }).catch(function (e) { fallo(e); btn.disabled = false; btn.textContent = "Cobrar"; });
    }

    /* =================================================================================================
       SEGUIMIENTO (lo arma el sistema; el vendedor solo manda y marca qué pasó)
       ================================================================================================= */
    function misTareas(quien) {
        var q = quien !== undefined ? quien : (rol() === "vendedor" ? S.yo.id : null);
        var vend = {}; S.usuarios.forEach(function (u) { vend[u.id] = X.primerNombre(u.nombre); }); vend[S.yo.id] = X.primerNombre(S.yo.nombre);
        return X.tareasSeguimiento(S.clientes, S.contactos, S.cfgRaw, hoy(), q, { tiendas: mapaTiendas(), vendedores: vend, campanas: S.campanas });
    }
    VISTA.seguimiento = function (el) {
        var filtro = S.sub.segVend || "";
        var todas = misTareas(), ts = esSup() && filtro ? todas.filter(function (t) { return t.vendedor === filtro; }) : todas;
        var resumen = "";
        if (esSup()) {
            var desde = X.sumarDias(hoy(), -7), por = {};
            todas.forEach(function (t) { var k = t.vendedor || "?"; por[k] = por[k] || { pend: 0, hechos: 0, resp: 0 }; por[k].pend++; });
            S.contactos.forEach(function (k) { if (k.dia < desde) return; var v = k.vendedor || "?"; por[v] = por[v] || { pend: 0, hechos: 0, resp: 0 }; por[v].hechos++; if (k.resultado === "respondio") por[v].resp++; });
            resumen = "<section class='xn-panel'><h2>Quién hace el seguimiento <span class='xn-tenue'>últimos 7 días</span></h2><div class='xn-tabla-envoltura'><table class='xn-tabla'><thead><tr><th>Vendedor</th><th class='n'>Pendientes hoy</th><th class='n'>Mensajes mandados</th><th class='n'>Respondieron</th><th></th></tr></thead><tbody>" +
                Object.keys(por).map(function (k) { var o = por[k]; return "<tr><td>" + esc(nomUsuario(k)) + "</td><td class='n'>" + (o.pend ? "<b style='color:var(--rojo)'>" + o.pend + "</b>" : 0) + "</td><td class='n'>" + o.hechos + "</td><td class='n'>" + o.resp + "</td><td><button type='button' class='xn-btn xn-btn--chico' data-segvend='" + esc(k) + "'>Ver</button></td></tr>"; }).join("") +
                "</tbody></table></div>" + (filtro ? "<p><button type='button' class='xn-link' data-segvend=''>Ver todos los vendedores</button></p>" : "") + "</section>";
        }
        el.innerHTML = resumen + "<section class='xn-panel'><h2>Para hoy" + (filtro ? " · " + esc(nomUsuario(filtro)) : "") + " <span class='xn-tenue'>" + ts.length + (ts.length === 1 ? " mensaje listo" : " mensajes listos") + "</span></h2>" +
            "<p class='xn-nota' style='margin-bottom:10px'>El sistema arma la lista solo. Tocá <b>WhatsApp</b> (el mensaje ya está escrito, podés cambiarlo) y después marcá qué pasó. Si te deja en visto, vuelve a aparecer en " + S.cfg.seguimiento.reintento_dias + " días.</p>" +
            (ts.length ? "<div class='xn-lista'>" + ts.map(function (t, k) {
                return "<div class='xn-tarea' id='t-" + k + "'><div class='xn-tarea__cab'><div><b>" + esc(t.nombre) + "</b> <span class='xn-tenue'>" + esc(t.telefono) + "</span></div><div><span class='xn-et" + (t.tipo === "premio" ? " xn-et--verde" : t.tipo === "reintento" ? " xn-et--amarillo" : "") + "'>" + esc(t.titulo) + (t.intento > 1 ? " · intento " + t.intento : "") + "</span>" + (t.atraso ? " <span class='xn-et xn-et--rojo'>" + t.atraso + " días tarde</span>" : "") + (esSup() ? " <span class='xn-tenue'>" + esc(nomUsuario(t.vendedor)) + "</span>" : "") + "</div></div>" +
                    "<textarea data-msg='" + k + "'>" + esc(t.mensaje) + "</textarea><div class='xn-botones'><a class='xn-btn xn-btn--verde' data-wa='" + k + "' href='" + esc(t.whatsapp) + "' target='_blank' rel='noopener'>WhatsApp</a>" +
                    "<button type='button' class='xn-btn' data-res='" + k + ":enviado'>Ya le escribí</button><button type='button' class='xn-btn' data-res='" + k + ":respondio'>Respondió ✓</button><button type='button' class='xn-btn' data-res='" + k + ":visto'>Dejó en visto</button>" +
                    "<button type='button' class='xn-btn xn-btn--chico' data-res='" + k + ":sin_whatsapp'>Número malo</button><button type='button' class='xn-btn xn-btn--chico' data-res='" + k + ":no_molestar'>No quiere mensajes</button></div></div>";
            }).join("") + "</div>" : "<div class='xn-vacio'>¡Al día! No hay mensajes pendientes para hoy.</div>") + "</section>";
        el.querySelectorAll("[data-segvend]").forEach(function (b) { b.onclick = function () { S.sub.segVend = b.getAttribute("data-segvend"); render(); }; });
        el.querySelectorAll("[data-msg]").forEach(function (a) { a.oninput = function () { var t = ts[+a.getAttribute("data-msg")]; el.querySelector("[data-wa='" + a.getAttribute("data-msg") + "']").href = X.linkWhatsApp(t.telefono, a.value, S.cfg.prefijo_tel); }; });
        el.querySelectorAll("[data-wa]").forEach(function (a) { a.addEventListener("click", function () { a.closest(".xn-tarea").setAttribute("data-abierto", "1"); }); });
        el.querySelectorAll("[data-res]").forEach(function (b) { b.onclick = function () {
            var p = b.getAttribute("data-res").split(":"), t = ts[+p[0]], res = p[1];
            b.closest(".xn-tarea").classList.add("xn-tarea--hecha");
            var ahora = new Date().toISOString(), batch = db.batch();
            batch.set(db.collection("xn_contacto").doc(), { clave: t.clave, cliente: t.cliente, cliente_nombre: t.nombre, tipo: t.tipo, origen: t.origen, intento: t.intento, resultado: res, dia: hoy(), fecha: ahora, vendedor: t.vendedor || S.yo.id, por: S.yo.id });
            if (res === "no_molestar") batch.update(db.collection("xn_cliente").doc(t.cliente), { no_molestar: true, actualizado: ahora });
            batch.commit().then(function () { toast(res === "respondio" ? "¡Bien! Seguimiento cerrado." : res === "visto" || res === "enviado" ? "Anotado. Si no responde, vuelve en " + S.cfg.seguimiento.reintento_dias + " días." : "Anotado."); }).catch(fallo);
        }; });
    };

    /* =================================================================================================
       CLIENTES Y CLUB DE PUNTOS
       ================================================================================================= */
    VISTA.clientes = function (el) {
        var q = V.norm(S.sub.cliBusca || ""), solo = rol() === "vendedor" && !S.sub.cliTodos;
        var ls = S.clientes.filter(function (c) {
            if (solo && c.vendedor !== S.yo.id) return false;
            return !q || V.norm(c.nombre + " " + c.telefono).indexOf(q) >= 0;
        });
        var meta = S.cfg.puntos.meta, premios = S.clientes.filter(function (c) { return (Number(c.puntos) || 0) >= meta; }).length;
        el.innerHTML = "<div class='xn-kpis'><div class='xn-kpi'><span>Clientes</span><b>" + S.clientes.length + "</b></div><div class='xn-kpi'><span>Llegaron a la meta</span><b>" + premios + "</b></div><div class='xn-kpi'><span>Meta del club</span><b>" + meta.toLocaleString("es-BO") + " pts</b></div><div class='xn-kpi'><span>Premio</span><b style='font-size:16px'>" + esc(S.cfg.puntos.premio) + "</b></div></div>" +
            "<section class='xn-panel'><h2>Clientes <button type='button' class='xn-btn xn-btn--chico' id='c-nuevo'>+ Cliente</button></h2><div class='xn-fila'><input id='c-busca' placeholder='Buscar por nombre o celular' value='" + esc(S.sub.cliBusca || "") + "'>" +
            (rol() === "vendedor" ? "<label class='fijo' style='display:flex;gap:6px;align-items:center'><input type='checkbox' id='c-todos'" + (S.sub.cliTodos ? " checked" : "") + "> Ver todos</label>" : "") + "</div>" +
            "<div class='xn-tabla-envoltura' style='margin-top:10px'><table class='xn-tabla'><thead><tr><th>Nombre</th><th>Celular</th><th class='n'>Puntos</th><th class='xn-ocultar-cel'>Última compra</th><th class='xn-ocultar-cel'>Vuelve</th><th class='xn-ocultar-cel'>Vendedor</th></tr></thead><tbody>" +
            ls.slice(0, 300).map(function (c) { var p = Number(c.puntos) || 0; return "<tr class='clic' data-cli='" + c.id + "'><td>" + esc(c.nombre) + (c.no_molestar ? " <span class='xn-et'>sin mensajes</span>" : "") + "</td><td>" + esc(c.telefono) + "</td><td class='n'>" + (p >= meta ? "<span class='xn-et xn-et--verde'>" + p + " 🎁</span>" : p) + "</td><td class='xn-ocultar-cel'>" + esc(c.ultima_compra || "") + "</td><td class='xn-ocultar-cel'>" + esc(c.proxima_recompra || "") + "</td><td class='xn-ocultar-cel'>" + esc(nomUsuario(c.vendedor)) + "</td></tr>"; }).join("") +
            "</tbody></table></div>" + (ls.length > 300 ? "<p class='xn-tenue'>Mostrando 300 de " + ls.length + ". Buscá para encontrar al resto.</p>" : "") + (!ls.length ? "<div class='xn-vacio'>Sin clientes" + (q ? " con esa búsqueda" : " todavía: se registran solos al vender con el celular") + ".</div>" : "") + "</section>";
        $("c-busca").oninput = function () { S.sub.cliBusca = this.value; pintar(); };
        if ($("c-todos")) $("c-todos").onchange = function () { S.sub.cliTodos = this.checked; render(); };
        $("c-nuevo").onclick = function () { fichaCliente(null); };
        el.querySelectorAll("[data-cli]").forEach(function (r) { r.onclick = function () { fichaCliente(r.getAttribute("data-cli")); }; });
    };
    function fichaCliente(id) {
        var c = id ? S.clientes.filter(function (x) { return x.id === id; })[0] : { nombre: "", telefono: "", puntos: 0, vendedor: S.yo.id, sucursal: sucPropia() };
        if (!c) return;
        var e = X.estadoPuntos(c.puntos, S.cfgRaw), hist = S.contactos.filter(function (k) { return k.cliente === id; }).sort(function (a, b) { return String(b.fecha).localeCompare(String(a.fecha)); });
        var vendedores = S.usuarios.filter(function (u) { return u.activo !== false; });
        modal("<h2>" + (id ? esc(c.nombre) : "Cliente nuevo") + "</h2>" +
            "<div class='xn-fila'><label>Nombre<input id='f-nom' value='" + esc(c.nombre) + "'></label><label>Celular<input id='f-tel' inputmode='tel' value='" + esc(c.telefono) + "'></label></div>" +
            (esSup() ? "<div class='xn-fila'><label>Vendedor a cargo<select id='f-vend'><option value=''>—</option>" + vendedores.map(function (u) { return "<option value='" + esc(u.id) + "'" + (u.id === c.vendedor ? " selected" : "") + ">" + esc(u.nombre || u.id) + "</option>"; }).join("") + (c.vendedor && !vendedores.some(function (u) { return u.id === c.vendedor; }) ? "<option value='" + esc(c.vendedor) + "' selected>" + esc(nomUsuario(c.vendedor)) + "</option>" : "") + "</select></label><label>Tienda<select id='f-suc'><option value=''>—</option>" + optsSuc(c.sucursal) + "</select></label></div>" : "") +
            "<label>Nota<input id='f-nota' value='" + esc(c.nota || "") + "' placeholder='Ej.: entrena para competir, prefiere vainilla'></label>" +
            "<label style='display:flex;gap:8px;align-items:center'><input type='checkbox' id='f-nm'" + (c.no_molestar ? " checked" : "") + "> No quiere recibir mensajes</label>" +
            (id ? "<div><h3>Club de puntos</h3><div class='xn-barra'><i style='width:" + e.avance + "%'></i></div><p class='xn-nota'>" + e.puntos + " de " + e.meta + " puntos" + (e.llego ? " · <b style='color:var(--verde)'>¡Llegó! Le toca " + esc(e.premio) + "</b>" : " · le faltan " + e.faltan) + "</p>" +
                (e.llego ? "<button type='button' class='xn-btn xn-btn--verde' id='f-canje'>Entregar premio (descuenta " + e.meta + " puntos)</button>" : "") + ((c.premios || []).length ? "<p class='xn-tenue'>Premios entregados: " + c.premios.map(function (p) { return esc(p.dia + " " + p.premio); }).join(" · ") + "</p>" : "") + "</div>" +
                "<div><h3>Compras</h3>" + ((c.compras || []).length ? "<div class='xn-lista'>" + c.compras.slice().reverse().map(function (k) { return "<div class='xn-item'><div><div class='xn-item__t'>" + esc(k.dia) + " · " + bs(k.total) + "</div><div class='xn-item__d'>" + esc(k.detalle) + "</div></div></div>"; }).join("") + "</div>" : "<p class='xn-tenue'>Sin compras.</p>") +
                (c.proxima_recompra ? "<p class='xn-nota'>Le toca volver a comprar alrededor del <b>" + esc(c.proxima_recompra) + "</b>.</p>" : "") + "</div>" +
                (hist.length ? "<div><h3>Seguimiento</h3><div class='xn-lista'>" + hist.slice(0, 10).map(function (k) { return "<div class='xn-item'><div class='xn-item__d'>" + esc(k.dia) + " · " + esc(X.TIPOS_TAREA[k.tipo] || k.tipo) + " · <b>" + esc({ enviado: "le escribió", respondio: "respondió", visto: "dejó en visto", sin_whatsapp: "número malo", no_molestar: "no quiere mensajes" }[k.resultado] || k.resultado) + "</b> · " + esc(nomUsuario(k.vendedor)) + "</div></div>"; }).join("") + "</div></div>" : "") : "") +
            "<div class='xn-botones'><button type='button' class='xn-btn xn-btn--rojo' id='f-guardar'>Guardar</button><button type='button' class='xn-btn' data-cerrar>Cerrar</button>" + (id && esAdmin() ? "<button type='button' class='xn-btn xn-btn--chico' id='f-borrar' style='margin-left:auto'>Borrar cliente</button>" : "") + "</div>");
        $("f-guardar").onclick = function () {
            var d = { nombre: $("f-nom").value.trim(), telefono: $("f-tel").value.replace(/[^\d+]/g, ""), nota: $("f-nota").value.trim().slice(0, 300), no_molestar: $("f-nm").checked, actualizado: new Date().toISOString() };
            if (!d.nombre) { toast("Falta el nombre."); return; }
            if (esSup()) { d.vendedor = $("f-vend").value; d.sucursal = $("f-suc").value; }
            var dup = S.clientes.filter(function (x) { return x.id !== id && d.telefono && String(x.telefono).replace(/\D/g, "") === d.telefono.replace(/\D/g, ""); })[0];
            if (dup) { toast("Ese celular ya es de " + dup.nombre + "."); return; }
            var p = id ? db.collection("xn_cliente").doc(id).update(d) : db.collection("xn_cliente").add(Object.assign({ vendedor: S.yo.id, sucursal: sucPropia(), puntos: 0, total_compras: 0, compras_n: 0, canjes: 0, compras: [], creado: d.actualizado }, d));
            p.then(function () { cerrarModal(); toast("Cliente guardado."); }).catch(fallo);
        };
        if ($("f-canje")) $("f-canje").onclick = function () {
            if (!confirm("¿Entregaste " + e.premio + " a " + c.nombre + "? Se descuentan " + e.meta + " puntos.")) return;
            db.collection("xn_cliente").doc(id).update({ puntos: FV.increment(-e.meta), canjes: FV.increment(1), premios: FV.arrayUnion({ dia: hoy(), premio: e.premio, por: S.yo.id }), actualizado: new Date().toISOString() })
                .then(function () { cerrarModal(); toast("Premio entregado y anotado."); }).catch(fallo);
        };
        if ($("f-borrar")) $("f-borrar").onclick = function () { if (confirm("¿Borrar a " + c.nombre + "? No se puede deshacer.")) db.collection("xn_cliente").doc(id).delete().then(function () { cerrarModal(); toast("Cliente borrado."); }).catch(fallo); };
    }

    /* =================================================================================================
       PRODUCTOS (carga escribiendo o dictando)
       ================================================================================================= */
    var borradorProd = [];
    VISTA.productos = function (el) {
        var q = V.norm(S.sub.prodBusca || "");
        var ls = S.productos.filter(function (p) { return p.activo !== false && (!q || V.norm(etq(p) + " " + (p.categoria || "") + " " + (p.codigo || "")).indexOf(q) >= 0); });
        var st = stock();
        el.innerHTML = "<section class='xn-panel'><h2>Cargar productos</h2><p class='xn-nota'>Escribí o dictá uno o varios. Ejemplo: <i>«proteína de 2 libras, marca Muscle Farm, sabor chocolate, nombre My Way, precio 350»</i>. Para el siguiente decí <b>«siguiente»</b>.</p>" +
            "<div class='xn-fila' style='margin-top:8px'><textarea id='p-dicta' placeholder='Dictá o escribí acá…'>" + esc(S.sub.prodTexto || "") + "</textarea></div><div class='xn-botones' style='margin-top:8px'>" + botonMic("p-dicta") + "<button type='button' class='xn-btn' id='p-leer'>Leer</button><button type='button' class='xn-btn' id='p-vacio'>+ Fila vacía</button></div>" +
            (borradorProd.length ? "<div class='xn-tabla-envoltura' style='margin-top:12px'><table class='xn-tabla'><thead><tr><th>Categoría</th><th>Marca</th><th>Nombre</th><th>Presentación</th><th>Sabor</th><th>Precio</th><th>Dura (días)</th><th></th></tr></thead><tbody>" +
                borradorProd.map(function (b, k) { var dup = duplicado(b); return "<tr>" + ["categoria", "marca", "nombre", "presentacion", "sabor"].map(function (f) { return "<td><input data-bp='" + k + ":" + f + "' value='" + esc(b[f] || "") + "'></td>"; }).join("") + "<td><input type='number' min='0' step='0.5' data-bp='" + k + ":precio' value='" + esc(b.precio == null ? "" : b.precio) + "' style='width:90px'></td><td><input type='number' min='0' data-bp='" + k + ":duracion_dias' value='" + esc(b.duracion_dias || "") + "' style='width:70px' placeholder='" + S.cfg.seguimiento.recompra_dias + "'></td><td><button type='button' class='xn-btn xn-btn--chico' data-bq='" + k + "'>✕</button>" + (dup ? "<div class='xn-tenue' style='color:var(--amarillo)'>Ya existe</div>" : "") + "</td></tr>"; }).join("") +
                "</tbody></table></div><div class='xn-botones' style='margin-top:8px'><button type='button' class='xn-btn xn-btn--rojo' id='p-guardar'>Guardar " + borradorProd.length + " producto(s)</button><button type='button' class='xn-btn' id='p-descartar'>Descartar</button></div>" : "") + "</section>" +
            "<section class='xn-panel'><h2>Productos <span class='xn-tenue'>" + ls.length + "</span></h2><input id='p-busca' placeholder='Buscar' value='" + esc(S.sub.prodBusca || "") + "'>" +
            "<div class='xn-tabla-envoltura' style='margin-top:10px'><table class='xn-tabla'><thead><tr><th>Producto</th><th class='xn-ocultar-cel'>Categoría</th><th class='n'>Precio</th><th class='n'>Último costo</th><th class='n'>Margen</th><th class='n'>Stock total</th></tr></thead><tbody>" +
            ls.map(function (p) { var m = p.precio && p.costo_ref ? Math.round((p.precio - p.costo_ref) / p.precio * 100) + " %" : ""; return "<tr class='clic' data-prod='" + p.id + "'><td>" + esc(etq(p)) + "</td><td class='xn-ocultar-cel'>" + esc(p.categoria || "") + "</td><td class='n'>" + bs(p.precio) + "</td><td class='n'>" + (p.costo_ref ? bs(p.costo_ref) : "—") + "</td><td class='n'>" + m + "</td><td class='n'>" + (st.producto[p.id] || 0) + "</td></tr>"; }).join("") +
            "</tbody></table></div>" + (!ls.length ? "<div class='xn-vacio'>Sin productos todavía.</div>" : "") + "</section>";
        $("p-dicta").oninput = function () { S.sub.prodTexto = this.value; };
        $("p-leer").onclick = function () {
            var partes = V.separarProductos($("p-dicta").value);
            if (!partes.length) { toast("Escribí o dictá un producto primero."); return; }
            partes.forEach(function (t) { borradorProd.push(V.leerProducto(t)); });
            S.sub.prodTexto = ""; render();
        };
        $("p-vacio").onclick = function () { borradorProd.push({ categoria: "", marca: "", nombre: "", presentacion: "", sabor: "", precio: null }); render(); };
        $("p-busca").oninput = function () { S.sub.prodBusca = this.value; pintar(); };
        el.querySelectorAll("[data-bp]").forEach(function (i) { i.onchange = function () { var p = i.getAttribute("data-bp").split(":"); borradorProd[+p[0]][p[1]] = i.type === "number" ? (i.value === "" ? null : Number(i.value)) : i.value.trim(); }; });
        el.querySelectorAll("[data-bq]").forEach(function (b) { b.onclick = function () { borradorProd.splice(+b.getAttribute("data-bq"), 1); render(); }; });
        if ($("p-descartar")) $("p-descartar").onclick = function () { borradorProd = []; render(); };
        if ($("p-guardar")) $("p-guardar").onclick = function () {
            var malos = borradorProd.filter(function (b) { return !b.nombre && !b.marca; });
            if (malos.length) { toast("Cada producto necesita al menos nombre o marca."); return; }
            var batch = db.batch(), ahora = new Date().toISOString(), n = 0;
            borradorProd.forEach(function (b) { if (duplicado(b)) return; n++; batch.set(db.collection("xn_producto").doc(), { categoria: b.categoria || "", marca: b.marca || "", nombre: b.nombre || "", presentacion: b.presentacion || "", sabor: b.sabor || "", precio: Number(b.precio) || 0, costo_ref: Number(b.costo) || 0, duracion_dias: Number(b.duracion_dias) || 0, codigo: "", activo: true, creado: ahora, por: S.yo.id }); });
            if (!n) { toast("Todos ya existían."); borradorProd = []; render(); return; }
            batch.commit().then(function () { toast(n + " producto(s) guardado(s)."); borradorProd = []; render(); }).catch(fallo);
        };
        el.querySelectorAll("[data-prod]").forEach(function (r) { r.onclick = function () { fichaProducto(r.getAttribute("data-prod")); }; });
    };
    function clave(p) { return [p.marca, p.nombre, p.presentacion, p.sabor].map(V.norm).join("|"); }
    function duplicado(b) { var k = clave(b); return S.productos.some(function (p) { return p.activo !== false && clave(p) === k; }); }
    function fichaProducto(id) {
        var p = prod(id); if (!p) return;
        var ls = S.lotes.filter(function (l) { return l.producto === id; }).sort(function (a, b) { return a.sucursal.localeCompare(b.sucursal) || String(a.vence).localeCompare(String(b.vence)); });
        modal("<h2>" + esc(etq(p)) + "</h2><div class='xn-fila'>" + [["categoria", "Categoría"], ["marca", "Marca"], ["nombre", "Nombre"]].map(function (f) { return "<label>" + f[1] + "<input id='fp-" + f[0] + "' value='" + esc(p[f[0]] || "") + "'></label>"; }).join("") + "</div>" +
            "<div class='xn-fila'>" + [["presentacion", "Presentación"], ["sabor", "Sabor"], ["codigo", "Código de barras"]].map(function (f) { return "<label>" + f[1] + "<input id='fp-" + f[0] + "' value='" + esc(p[f[0]] || "") + "'></label>"; }).join("") + "</div>" +
            "<div class='xn-fila'><label>Precio de venta (Bs)<input id='fp-precio' type='number' min='0' step='0.5' value='" + esc(p.precio || 0) + "'></label><label>Último costo (Bs)<input id='fp-costo' type='number' min='0' step='0.01' value='" + esc(p.costo_ref || 0) + "'></label><label>Le dura al cliente (días)<input id='fp-dur' type='number' min='0' value='" + esc(p.duracion_dias || "") + "' placeholder='" + S.cfg.seguimiento.recompra_dias + "'></label></div>" +
            "<div><h3>Stock por lote</h3>" + (ls.length ? "<table class='xn-tabla'><thead><tr><th>Sucursal</th><th>Vence</th><th class='n'>Costo</th><th class='n'>Cantidad</th></tr></thead><tbody>" + ls.map(function (l) { return "<tr><td>" + esc(nomSuc(l.sucursal)) + "</td><td>" + esc(l.vence || "—") + "</td><td class='n'>" + bs(l.costo) + "</td><td class='n'>" + l.cantidad + "</td></tr>"; }).join("") + "</tbody></table>" : "<p class='xn-tenue'>Sin stock.</p>") + "</div>" +
            "<div class='xn-botones'><button type='button' class='xn-btn xn-btn--rojo' id='fp-guardar'>Guardar</button><button type='button' class='xn-btn' data-cerrar>Cerrar</button><button type='button' class='xn-btn xn-btn--chico' id='fp-baja' style='margin-left:auto'>Dar de baja</button></div>");
        $("fp-guardar").onclick = function () {
            var d = { actualizado: new Date().toISOString() };
            ["categoria", "marca", "nombre", "presentacion", "sabor", "codigo"].forEach(function (f) { d[f] = $("fp-" + f).value.trim(); });
            d.precio = Number($("fp-precio").value) || 0; d.costo_ref = Number($("fp-costo").value) || 0; d.duracion_dias = Number($("fp-dur").value) || 0;
            db.collection("xn_producto").doc(id).update(d).then(function () { cerrarModal(); toast("Producto guardado."); }).catch(fallo);
        };
        $("fp-baja").onclick = function () { if (confirm("¿Dar de baja " + etq(p) + "? Deja de aparecer para vender (el historial queda).")) db.collection("xn_producto").doc(id).update({ activo: false }).then(function () { cerrarModal(); toast("Producto dado de baja."); }).catch(fallo); };
    }

    /* =================================================================================================
       INVENTARIO: stock, ingreso de mercadería, traspasos y conteo
       ================================================================================================= */
    VISTA.inventario = function (el) {
        var ops = [["stock", "Stock por sucursal"]];
        if (esSup()) ops.push(["ingreso", "Llegó mercadería"], ["traspaso", "Traspaso"], ["conteo", "Conteo"], ["movs", "Movimientos"]);
        var n = subNav("inventario", ops);
        el.innerHTML = n.html + "<div id='inv'></div>";
        ({ stock: invStock, ingreso: invIngreso, traspaso: invTraspaso, conteo: invConteo, movs: invMovs })[n.act]($("inv"));
    };
    function invStock(el) {
        var st = stock(), sucs = sucursales(), q = V.norm(S.sub.stockBusca || "");
        var ls = S.productos.filter(function (p) { return p.activo !== false && (!q || V.norm(etq(p) + " " + (p.categoria || "")).indexOf(q) >= 0); });
        el.innerHTML = "<div class='xn-kpis'>" + sucs.map(function (s) { return "<div class='xn-kpi'><span>" + esc(s.nombre) + "</span><b>" + Object.keys(st.por).filter(function (k) { return k.indexOf(s.id + "|") === 0; }).reduce(function (a, k) { return a + st.por[k]; }, 0) + " u.</b>" + (esSup() ? "<span>" + bs(st.valor[s.id] || 0) + " al costo</span>" : "") + "</div>"; }).join("") + "</div>" +
            "<section class='xn-panel'><input id='s-busca' placeholder='Buscar producto' value='" + esc(S.sub.stockBusca || "") + "'><div class='xn-tabla-envoltura' style='margin-top:10px;max-height:70vh'><table class='xn-tabla'><thead><tr><th>Producto</th>" + sucs.map(function (s) { return "<th class='n'>" + esc(s.nombre) + "</th>"; }).join("") + "<th class='n'>Total</th></tr></thead><tbody>" +
            ls.map(function (p) { return "<tr class='clic' data-prod='" + p.id + "'><td>" + esc(etq(p)) + "</td>" + sucs.map(function (s) { var v = st.de(s.id, p.id); return "<td class='n'" + (v ? "" : " style='color:var(--tenue)'") + ">" + v + "</td>"; }).join("") + "<td class='n'><b>" + (st.producto[p.id] || 0) + "</b></td></tr>"; }).join("") + "</tbody></table></div></section>";
        $("s-busca").oninput = function () { S.sub.stockBusca = this.value; pintar(); };
        el.querySelectorAll("[data-prod]").forEach(function (r) { r.onclick = function () { if (esSup()) fichaProducto(r.getAttribute("data-prod")); }; });
    }
    /* Ítems cargados por voz o a mano, compartidos por ingreso, traspaso y conteo. */
    var borrador = { ingreso: [], traspaso: [], conteo: null };
    function filasDictadas(texto) {
        return V.leerCantidades(texto).map(function (it) {
            var cand = V.buscarProducto(it.texto, S.productos).slice(0, 6), e = V.elegido(cand);
            return { texto: it.texto, cantidad: it.cantidad, vence: it.vence || "", costo: it.costo != null ? it.costo : "", producto: e ? e.id : "", opciones: cand.map(function (c) { return c.producto.id; }) };
        });
    }
    function selProducto(attr, sel, opciones) {
        var ids = (opciones && opciones.length ? opciones : []).slice();
        if (sel && ids.indexOf(sel) < 0) ids.unshift(sel);
        var resto = S.productos.filter(function (p) { return p.activo !== false && ids.indexOf(p.id) < 0; });
        return "<select " + attr + "><option value=''>— Elegí el producto —</option>" + ids.map(function (id) { return "<option value='" + id + "'" + (id === sel ? " selected" : "") + ">" + esc(etq(prod(id))) + "</option>"; }).join("") +
            (resto.length ? "<optgroup label='Todos'>" + resto.map(function (p) { return "<option value='" + p.id + "'" + (p.id === sel ? " selected" : "") + ">" + esc(etq(p)) + "</option>"; }).join("") + "</optgroup>" : "") + "</select>";
    }
    function invIngreso(el) {
        var b = borrador.ingreso, dest = S.sub.ingDest || X.ALMACEN, gastos = Number(S.sub.ingGastos) || 0;
        /* Se recalcula al guardar: los costos de la tabla pueden haber cambiado después de dibujarla. */
        function calcular() { var pr = X.prorratear(b.map(function (i) { return { cantidad: Number(i.cantidad) || 0, costo: Number(i.costo) || 0 }; }), Number(S.sub.ingGastos) || 0), t = 0; pr.forEach(function (i) { t += i.cantidad * i.costo_final; }); return { pr: pr, total: t }; }
        var total = calcular().total;
        el.innerHTML = "<section class='xn-panel'><h2>Llegó mercadería · inventario inicial</h2><p class='xn-nota'>Dictá cantidades, costo y vencimiento: <i>«10 de My Way chocolate vence marzo 2027 a 250, 5 de Animal Pak vence junio 2027 a 380»</i>. El vencimiento va por lote: si llegan dos fechas del mismo producto, decilas por separado.</p>" +
            "<div class='xn-fila' style='margin-top:8px'><label>Entra a<select id='i-dest'>" + optsSuc(dest) + "</select></label><label>Proveedor<input id='i-prov' value='" + esc(S.sub.ingProv || "") + "'></label><label>Factura / nota<input id='i-fac' value='" + esc(S.sub.ingFac || "") + "'></label><label>Gastos extra (flete, aduana) Bs<input id='i-gastos' type='number' min='0' step='0.01' value='" + esc(S.sub.ingGastos || "") + "'></label></div>" +
            "<textarea id='i-dicta' style='margin-top:8px' placeholder='Dictá o escribí las cantidades…'>" + esc(S.sub.ingTexto || "") + "</textarea><div class='xn-botones' style='margin-top:8px'>" + botonMic("i-dicta") + "<button type='button' class='xn-btn' id='i-leer'>Leer</button><button type='button' class='xn-btn' id='i-fila'>+ Fila</button></div>" +
            tablaItems(b, "i", true) +
            (b.length ? "<p class='xn-nota'>Costo total del ingreso: <b>" + bs(total) + "</b>" + (gastos ? " (incluye " + bs(gastos) + " de gastos repartidos según el valor de cada producto)" : "") + "</p><div class='xn-botones'><button type='button' class='xn-btn xn-btn--rojo' id='i-guardar'>Registrar ingreso a " + esc(nomSuc(dest)) + "</button><button type='button' class='xn-btn' id='i-limpiar'>Vaciar</button></div>" : "") + "</section>";
        $("i-dest").onchange = function () { S.sub.ingDest = this.value; render(); };
        $("i-prov").oninput = function () { S.sub.ingProv = this.value; };
        $("i-fac").oninput = function () { S.sub.ingFac = this.value; };
        $("i-gastos").onchange = function () { S.sub.ingGastos = this.value; render(); };
        $("i-dicta").oninput = function () { S.sub.ingTexto = this.value; };
        $("i-leer").onclick = function () { var f = filasDictadas($("i-dicta").value); if (!f.length) { toast("No entendí cantidades. Ej.: «5 de My Way chocolate»"); return; } borrador.ingreso = b.concat(f); S.sub.ingTexto = ""; render(); };
        $("i-fila").onclick = function () { b.push({ texto: "", cantidad: 1, vence: "", costo: "", producto: "", opciones: [] }); render(); };
        enlazarItems(el, b, "i");
        if ($("i-limpiar")) $("i-limpiar").onclick = function () { borrador.ingreso = []; render(); };
        if ($("i-guardar")) $("i-guardar").onclick = function () {
            if (b.some(function (i) { return !i.producto || !(Number(i.cantidad) > 0); })) { toast("Falta elegir el producto o la cantidad en alguna fila."); return; }
            if (b.some(function (i) { return !i.vence; }) && !confirm("Hay productos sin fecha de vencimiento. ¿Registrar igual?")) return;
            var batch = db.batch(), ahora = new Date().toISOString(), items = [], cal = calcular(), pr = cal.pr; total = cal.total; gastos = Number(S.sub.ingGastos) || 0;
            b.forEach(function (i, k) {
                var cf = pr[k].costo_final, id = X.idLote(dest, i.producto, i.vence, cf);
                batch.set(db.collection("xn_lote").doc(id), { producto: i.producto, sucursal: dest, vence: i.vence || "", costo: cf, cantidad: FV.increment(Number(i.cantidad)), actualizado: ahora }, { merge: true });
                if (cf > 0) batch.update(db.collection("xn_producto").doc(i.producto), { costo_ref: cf });
                items.push({ producto: i.producto, etiqueta: etq(prod(i.producto)), cantidad: Number(i.cantidad), costo: Number(i.costo) || 0, costo_final: cf, vence: i.vence || "", lote: id });
            });
            batch.set(db.collection("xn_mov").doc(), { tipo: "ingreso", dia: hoy(), fecha: ahora, por: S.yo.id, destino: dest, proveedor: (S.sub.ingProv || "").slice(0, 120), factura: (S.sub.ingFac || "").slice(0, 120), gastos: gastos, total: X.r2(total), items: items });
            batch.commit().then(function () { toast("Ingreso registrado: " + items.length + " producto(s) a " + nomSuc(dest) + "."); borrador.ingreso = []; S.sub.ingGastos = ""; S.sub.ingProv = ""; S.sub.ingFac = ""; render(); }).catch(fallo);
        };
    }
    function tablaItems(b, pre, conCosto, origen) {
        if (!b.length) return "";
        var st = stock();
        return "<div class='xn-tabla-envoltura' style='margin-top:12px'><table class='xn-tabla'><thead><tr><th>Dictado</th><th>Producto</th><th class='n'>Cantidad</th>" + (conCosto ? "<th>Vence</th><th class='n'>Costo unit. Bs</th>" : "<th class='n'>Hay en origen</th>") + "<th></th></tr></thead><tbody>" +
            b.map(function (i, k) { return "<tr><td class='xn-tenue'>" + esc(i.texto || "") + "</td><td>" + selProducto("data-ip='" + pre + ":" + k + ":producto'", i.producto, i.opciones) + "</td><td class='n'><input type='number' min='0' data-ip='" + pre + ":" + k + ":cantidad' value='" + esc(i.cantidad) + "' style='width:75px'></td>" +
                (conCosto ? "<td><input type='date' data-ip='" + pre + ":" + k + ":vence' value='" + esc(i.vence) + "'></td><td class='n'><input type='number' min='0' step='0.01' data-ip='" + pre + ":" + k + ":costo' value='" + esc(i.costo) + "' style='width:95px'></td>" : "<td class='n'>" + (i.producto ? st.de(origen, i.producto) : "") + "</td>") +
                "<td><button type='button' class='xn-btn xn-btn--chico' data-iq='" + pre + ":" + k + "'>✕</button></td></tr>"; }).join("") + "</tbody></table></div>";
    }
    function enlazarItems(el, b, pre) {
        el.querySelectorAll("[data-ip^='" + pre + ":']").forEach(function (i) { i.onchange = function () { var p = i.getAttribute("data-ip").split(":"); b[+p[1]][p[2]] = i.value; if (p[2] === "producto" || pre !== "i") render(); }; });
        el.querySelectorAll("[data-iq^='" + pre + ":']").forEach(function (x) { x.onclick = function () { b.splice(+x.getAttribute("data-iq").split(":")[1], 1); render(); }; });
    }
    function invTraspaso(el) {
        var b = borrador.traspaso, sucs = sucursales(), org = S.sub.trOrg || X.ALMACEN, dst = S.sub.trDst || ((tiendas()[0] || {}).id || "");
        el.innerHTML = "<section class='xn-panel'><h2>Traspaso</h2><p class='xn-nota'>Del almacén a una tienda o de tienda a tienda. Sale primero lo que vence antes. Dictá: <i>«3 de My Way chocolate y 2 de Animal Pak»</i>.</p>" +
            "<div class='xn-fila' style='margin-top:8px'><label>Desde<select id='t-org'>" + optsSuc(org, sucs) + "</select></label><label>Hacia<select id='t-dst'>" + optsSuc(dst, sucs) + "</select></label><label>Nota<input id='t-nota' value='" + esc(S.sub.trNota || "") + "'></label></div>" +
            "<textarea id='t-dicta' style='margin-top:8px' placeholder='Dictá o escribí…'>" + esc(S.sub.trTexto || "") + "</textarea><div class='xn-botones' style='margin-top:8px'>" + botonMic("t-dicta") + "<button type='button' class='xn-btn' id='t-leer'>Leer</button><button type='button' class='xn-btn' id='t-fila'>+ Fila</button></div>" +
            tablaItems(b, "t", false, org) +
            (b.length ? "<div class='xn-botones'><button type='button' class='xn-btn xn-btn--rojo' id='t-guardar'>Hacer traspaso</button><button type='button' class='xn-btn' id='t-limpiar'>Vaciar</button></div>" : "") + "</section>";
        $("t-org").onchange = function () { S.sub.trOrg = this.value; render(); };
        $("t-dst").onchange = function () { S.sub.trDst = this.value; render(); };
        $("t-nota").oninput = function () { S.sub.trNota = this.value; };
        $("t-dicta").oninput = function () { S.sub.trTexto = this.value; };
        $("t-leer").onclick = function () { var f = filasDictadas($("t-dicta").value); if (!f.length) { toast("No entendí cantidades."); return; } borrador.traspaso = b.concat(f); S.sub.trTexto = ""; render(); };
        $("t-fila").onclick = function () { b.push({ texto: "", cantidad: 1, producto: "", opciones: [] }); render(); };
        enlazarItems(el, b, "t");
        if ($("t-limpiar")) $("t-limpiar").onclick = function () { borrador.traspaso = []; render(); };
        if ($("t-guardar")) $("t-guardar").onclick = function () {
            if (org === dst) { toast("Elegí dos sucursales distintas."); return; }
            if (b.some(function (i) { return !i.producto || !(Number(i.cantidad) > 0); })) { toast("Falta el producto o la cantidad en alguna fila."); return; }
            moverStock(org, dst, b.map(function (i) { return { producto: i.producto, cantidad: Number(i.cantidad) }; }), "traspaso", S.sub.trNota || "")
                .then(function (r) { toast("Traspaso hecho: " + r.length + " producto(s) de " + nomSuc(org) + " a " + nomSuc(dst) + "."); borrador.traspaso = []; S.sub.trNota = ""; render(); }).catch(fallo);
        };
    }
    /* Saca de los lotes del origen (FEFO) y los suma a lotes iguales del destino (mismo vencimiento y costo). destino null = ajuste en contra. */
    function moverStock(org, dst, items, tipo, nota) {
        var ids = {}; items.forEach(function (i) { ids[i.producto] = lotesDe(org, i.producto).map(function (l) { return l.id; }); });
        var ahora = new Date().toISOString();
        return db.runTransaction(function (tx) {
            var lect = []; items.forEach(function (i) { ids[i.producto].forEach(function (id) { lect.push(tx.get(db.collection("xn_lote").doc(id))); }); });
            return Promise.all(lect).then(function (docs) {
                var fres = {}; docs.forEach(function (d) { if (d.exists) fres[d.id] = Object.assign({ id: d.id }, d.data()); });
                var hechos = [];
                items.forEach(function (i) {
                    var f = X.tomarFEFO(ids[i.producto].map(function (id) { return fres[id]; }).filter(Boolean), i.cantidad);
                    if (f.falta > 0) throw new Error("No alcanza " + etq(prod(i.producto)) + " en " + nomSuc(org) + ": faltan " + f.falta + ".");
                    f.partes.forEach(function (p) {
                        tx.update(db.collection("xn_lote").doc(p.id), { cantidad: FV.increment(-p.cantidad), actualizado: ahora });
                        if (dst) tx.set(db.collection("xn_lote").doc(X.idLote(dst, i.producto, p.vence, p.costo)), { producto: i.producto, sucursal: dst, vence: p.vence, costo: p.costo, cantidad: FV.increment(p.cantidad), actualizado: ahora }, { merge: true });
                    });
                    hechos.push({ producto: i.producto, etiqueta: etq(prod(i.producto)), cantidad: i.cantidad, costo: f.costo, partes: f.partes });
                });
                tx.set(db.collection("xn_mov").doc(), { tipo: tipo, dia: hoy(), fecha: ahora, por: S.yo.id, origen: org, destino: dst || "", nota: String(nota || "").slice(0, 200), items: hechos });
                return hechos;
            });
        });
    }
    function invConteo(el) {
        var suc = S.sub.ctSuc || (tiendas()[0] || {}).id || X.ALMACEN, st = stock();
        if (!borrador.conteo || borrador.conteo.suc !== suc) borrador.conteo = { suc: suc, val: {} };
        var cv = borrador.conteo.val, q = V.norm(S.sub.ctBusca || "");
        var ls = S.productos.filter(function (p) { return p.activo !== false && (!q || V.norm(etq(p)).indexOf(q) >= 0); });
        var dif = X.diferenciasConteo(ls.reduce(function (o, p) { o[p.id] = st.de(suc, p.id); return o; }, {}), cv);
        el.innerHTML = "<section class='xn-panel'><h2>Conteo de inventario</h2><p class='xn-nota'>Contá lo que hay en la estantería y anotalo (o dictá: <i>«4 de My Way chocolate, 0 de Animal Pak»</i>). Al final se ajusta solo lo que no coincide y queda registrado quién y cuándo.</p>" +
            "<div class='xn-fila' style='margin-top:8px'><label>Sucursal<select id='ct-suc'>" + optsSuc(suc) + "</select></label><label>Buscar<input id='ct-busca' value='" + esc(S.sub.ctBusca || "") + "'></label></div>" +
            "<div class='xn-fila' style='margin-top:8px'><textarea id='ct-dicta' placeholder='Dictá lo contado…'></textarea></div><div class='xn-botones' style='margin-top:8px'>" + botonMic("ct-dicta") + "<button type='button' class='xn-btn' id='ct-leer'>Leer</button></div>" +
            "<div class='xn-tabla-envoltura' style='margin-top:12px;max-height:60vh'><table class='xn-tabla'><thead><tr><th>Producto</th><th class='n'>Sistema</th><th class='n'>Contado</th><th class='n'>Diferencia</th></tr></thead><tbody>" +
            ls.map(function (p) { var s = st.de(suc, p.id), c = cv[p.id], d = c === undefined || c === "" ? "" : Number(c) - s; return "<tr><td>" + esc(etq(p)) + "</td><td class='n'>" + s + "</td><td class='n'><input type='number' min='0' data-ct='" + p.id + "' value='" + esc(c == null ? "" : c) + "' style='width:75px'></td><td class='n'" + (d ? " style='color:" + (d < 0 ? "var(--rojo)" : "var(--amarillo)") + ";font-weight:700'" : "") + ">" + (d === "" ? "" : (d > 0 ? "+" : "") + d) + "</td></tr>"; }).join("") +
            "</tbody></table></div><div class='xn-botones' style='margin-top:10px'><button type='button' class='xn-btn xn-btn--rojo' id='ct-aplicar'" + (dif.length ? "" : " disabled") + ">Ajustar " + dif.length + " diferencia(s)</button><button type='button' class='xn-btn' id='ct-limpiar'>Empezar de nuevo</button></div></section>";
        $("ct-suc").onchange = function () { S.sub.ctSuc = this.value; render(); };
        $("ct-busca").oninput = function () { S.sub.ctBusca = this.value; pintar(); };
        $("ct-leer").onclick = function () { var f = filasDictadas($("ct-dicta").value), sin = 0; f.forEach(function (i) { if (i.producto) cv[i.producto] = i.cantidad; else sin++; }); if (sin) toast(sin + " producto(s) no se reconocieron: cargalos a mano."); render(); };
        el.querySelectorAll("[data-ct]").forEach(function (i) { i.onchange = function () { cv[i.getAttribute("data-ct")] = i.value; render(); }; });
        $("ct-limpiar").onclick = function () { borrador.conteo = null; render(); };
        $("ct-aplicar").onclick = function () {
            if (!confirm("Se van a ajustar " + dif.length + " producto(s) en " + nomSuc(suc) + ". ¿Seguir?")) return;
            var menos = dif.filter(function (d) { return d.diferencia < 0; }).map(function (d) { return { producto: d.producto, cantidad: -d.diferencia }; });
            var mas = dif.filter(function (d) { return d.diferencia > 0; });
            var ahora = new Date().toISOString();
            (menos.length ? moverStock(suc, null, menos, "ajuste", "Conteo: faltante") : Promise.resolve()).then(function () {
                if (!mas.length) return;
                var batch = db.batch();
                mas.forEach(function (d) { var p = prod(d.producto) || {}, c = Number(p.costo_ref) || 0; batch.set(db.collection("xn_lote").doc(X.idLote(suc, d.producto, "", c)), { producto: d.producto, sucursal: suc, vence: "", costo: c, cantidad: FV.increment(d.diferencia), actualizado: ahora }, { merge: true }); });
                batch.set(db.collection("xn_mov").doc(), { tipo: "ajuste", dia: hoy(), fecha: ahora, por: S.yo.id, origen: "", destino: suc, nota: "Conteo: sobrante (sin fecha de vencimiento)", items: mas.map(function (d) { return { producto: d.producto, etiqueta: etq(prod(d.producto)), cantidad: d.diferencia }; }) });
                return batch.commit();
            }).then(function () {
                return db.collection("xn_conteo").add({ sucursal: suc, dia: hoy(), fecha: ahora, por: S.yo.id, diferencias: dif.map(function (d) { return Object.assign({ etiqueta: etq(prod(d.producto)) }, d); }) });
            }).then(function () { toast("Conteo aplicado."); borrador.conteo = null; render(); }).catch(fallo);
        };
    }
    function invMovs(el) {
        el.innerHTML = "<section class='xn-panel'><h2>Movimientos de inventario</h2><div id='mv-lista' class='xn-tenue'>Cargando…</div></section>";
        db.collection("xn_mov").where("dia", ">=", X.sumarDias(hoy(), -45)).get().then(function (q) {
            var ls = lista(q).sort(function (a, b) { return String(b.fecha).localeCompare(String(a.fecha)); });
            var T = { ingreso: "Ingreso", traspaso: "Traspaso", ajuste: "Ajuste", anulacion: "Venta anulada" };
            $("mv-lista").innerHTML = ls.length ? "<div class='xn-tabla-envoltura'><table class='xn-tabla'><thead><tr><th>Fecha</th><th>Tipo</th><th>Desde → hacia</th><th>Detalle</th><th>Quién</th></tr></thead><tbody>" +
                ls.map(function (m) { return "<tr><td>" + esc(horaBO(m.fecha)) + "</td><td>" + esc(T[m.tipo] || m.tipo) + "</td><td>" + esc((m.origen ? nomSuc(m.origen) : m.proveedor || "—") + " → " + (m.destino ? nomSuc(m.destino) : "—")) + "</td><td>" + esc((m.items || []).map(function (i) { return i.cantidad + "× " + i.etiqueta; }).join(", ")) + (m.nota ? " <i>" + esc(m.nota) + "</i>" : "") + (m.total ? " · " + bs(m.total) : "") + "</td><td>" + esc(nomUsuario(m.por)) + "</td></tr>"; }).join("") + "</tbody></table></div>" : "<div class='xn-vacio'>Sin movimientos en los últimos 45 días.</div>";
        }).catch(fallo);
    }

    /* =================================================================================================
       VENCIMIENTOS
       ================================================================================================= */
    function misAlertas() {
        var a = X.alertasVencimiento(S.lotes, hoy(), S.cfg.alerta_meses);
        return rol() === "vendedor" && sucPropia() ? a.filter(function (x) { return x.sucursal === sucPropia(); }) : a;
    }
    VISTA.vencimientos = function (el) {
        var a = misAlertas(), meses = S.cfg.alerta_meses.slice().sort(function (x, y) { return x - y; });
        var grupos = [{ n: 0, t: "Vencidos: sacalos de la venta" }].concat(meses.map(function (m) { return { n: m, t: "Vencen en menos de " + m + (m === 1 ? " mes" : " meses") }; }));
        el.innerHTML = "<p class='xn-nota' style='margin-bottom:12px'>Avisos configurados: " + meses.map(function (m) { return m + (m === 1 ? " mes" : " meses"); }).join(", ") + " antes" + (esAdmin() ? " (se cambian en Configuración)" : "") + ". Lo que está por vencer conviene pasarlo a la tienda que más lo vende o ponerlo en promoción.</p>" +
            (a.length ? grupos.map(function (g) {
                var ls = a.filter(function (x) { return x.nivel === g.n; }); if (!ls.length) return "";
                var valor = ls.reduce(function (s, x) { return s + x.valor; }, 0);
                return "<section class='xn-panel'><h2>" + esc(g.t) + " <span class='xn-et " + (g.n === 0 ? "xn-et--rojo" : g.n === meses[0] ? "xn-et--amarillo" : "") + "'>" + ls.length + " lote(s)" + (esSup() ? " · " + bs(valor) : "") + "</span></h2><div class='xn-tabla-envoltura'><table class='xn-tabla'><thead><tr><th>Producto</th><th>Sucursal</th><th>Vence</th><th class='n'>Días</th><th class='n'>Cantidad</th><th class='xn-ocultar-cel'>Dónde se vende más</th></tr></thead><tbody>" +
                    ls.map(function (x) { return "<tr><td>" + esc(etq(prod(x.producto))) + "</td><td>" + esc(nomSuc(x.sucursal)) + "</td><td>" + esc(x.vence) + "</td><td class='n'>" + x.dias + "</td><td class='n'>" + x.cantidad + "</td><td class='xn-ocultar-cel'>" + esc(dondeSeVende(x.producto)) + "</td></tr>"; }).join("") + "</tbody></table></div></section>";
            }).join("") : "<div class='xn-vacio'>No hay nada por vencer dentro de " + meses[meses.length - 1] + " meses. " + (S.lotes.some(function (l) { return !l.vence; }) ? "Ojo: hay " + S.lotes.filter(function (l) { return !l.vence; }).length + " lote(s) sin fecha de vencimiento cargada." : "") + "</div>");
    };
    function dondeSeVende(p) {
        var c = {}; S.ventas.forEach(function (v) { if (v.anulada) return; (v.items || []).forEach(function (i) { if (i.producto === p) c[v.sucursal] = (c[v.sucursal] || 0) + (Number(i.cantidad) || 0); }); });
        var k = Object.keys(c).sort(function (a, b) { return c[b] - c[a]; })[0];
        return k ? nomSuc(k) + " (" + c[k] + " en 2 meses)" : "sin ventas recientes";
    }

    /* =================================================================================================
       CONTROL DIARIO DEL SUPERVISOR: ventas por tienda y medio de pago contra el banco
       ================================================================================================= */
    VISTA.control = function (el) {
        var dia = S.sub.ctlDia || X.sumarDias(hoy(), -1);
        var filas = tiendas().map(function (t) { var k = t.id + "_" + dia, g = S.cierres[k] || {}; return { t: t, c: X.cierreDia(S.ventas, t.id, dia, g.deposito), g: g, k: k }; });
        var sinStock = S.ventas.filter(function (v) { return v.sin_stock && !v.anulada && v.dia >= X.sumarDias(hoy(), -14); }).sort(function (a, b) { return String(b.fecha).localeCompare(String(a.fecha)); });
        var pend = [];
        for (var i = 1; i <= 7; i++) { var d = X.sumarDias(hoy(), -i); tiendas().forEach(function (t) { var c = X.cierreDia(S.ventas, t.id, d); if (c.efectivo > 0 && !(S.cierres[t.id + "_" + d] || {}).deposito && (S.cierres[t.id + "_" + d] || {}).deposito !== 0) pend.push(nomSuc(t.id) + " " + d.slice(5) + " (" + bs(c.efectivo) + ")"); }); }
        el.innerHTML = (pend.length ? "<section class='xn-panel' style='border-color:var(--amarillo)'><h2>Efectivo sin depósito registrado <span class='xn-tenue'>últimos 7 días</span></h2><p class='xn-nota'>" + esc(pend.join(" · ")) + "</p></section>" : "") +
            "<section class='xn-panel'><h2>Cierre del día <input type='date' id='ctl-dia' value='" + esc(dia) + "' style='width:auto'></h2><p class='xn-nota'>Revisá lo vendido en cada tienda y anotá cuánto del efectivo entró al banco (con el número de depósito). La tarjeta y el QR llegan solos al banco: confirmalos con el extracto.</p>" +
            "<div class='xn-tabla-envoltura' style='margin-top:10px'><table class='xn-tabla'><thead><tr><th>Tienda</th><th class='n'>Ventas</th><th class='n'>Efectivo</th><th class='n'>Tarjeta</th><th class='n'>QR</th><th class='n'>Total</th><th>Depósito banco Bs</th><th>N.º depósito / nota</th><th class='n'>Diferencia</th><th></th></tr></thead><tbody>" +
            filas.map(function (f) { var c = f.c; return "<tr><td>" + esc(f.t.nombre) + "</td><td class='n'>" + c.ventas + "</td><td class='n'>" + bs(c.efectivo) + "</td><td class='n'>" + bs(c.tarjeta) + "</td><td class='n'>" + bs(c.qr) + "</td><td class='n'><b>" + bs(c.total) + "</b></td>" +
                "<td><input type='number' step='0.01' min='0' data-dep='" + f.k + "' value='" + esc(f.g.deposito == null ? "" : f.g.deposito) + "' style='width:110px'></td><td><input data-ref='" + f.k + "' value='" + esc(f.g.referencia || "") + "'></td>" +
                "<td class='n'>" + (c.diferencia == null ? "—" : c.ok ? "<span class='xn-et xn-et--verde'>OK</span>" : "<span class='xn-et xn-et--rojo'>" + bs(c.diferencia) + "</span>") + "</td><td><button type='button' class='xn-btn xn-btn--chico' data-guardar-cierre='" + f.k + "'>Guardar</button>" + (f.g.por ? "<div class='xn-tenue'>" + esc(nomUsuario(f.g.por)) + "</div>" : "") + "</td></tr>"; }).join("") +
            "</tbody></table></div>" + (!tiendas().length ? "<div class='xn-vacio'>Cargá las tiendas en Configuración.</div>" : "") + "</section>" +
            "<section class='xn-panel'><h2>Vendido sin stock en el sistema <span class='xn-tenue'>últimos 14 días</span></h2><p class='xn-nota'>Cada una es una diferencia de inventario para revisar (o un ingreso que no se cargó).</p>" +
            (sinStock.length ? "<div class='xn-tabla-envoltura'><table class='xn-tabla'><thead><tr><th>Fecha</th><th>Tienda</th><th>Vendedor</th><th>Producto</th></tr></thead><tbody>" + sinStock.map(function (v) { return "<tr><td>" + esc(v.dia) + "</td><td>" + esc(nomSuc(v.sucursal)) + "</td><td>" + esc(v.vendedor_nombre || nomUsuario(v.vendedor)) + "</td><td>" + esc((v.items || []).filter(function (i) { return i.sin_stock > 0; }).map(function (i) { return i.sin_stock + "× " + i.etiqueta; }).join(", ")) + "</td></tr>"; }).join("") + "</tbody></table></div>" : "<div class='xn-vacio'>Nada: el inventario coincide con lo vendido.</div>") + "</section>";
        $("ctl-dia").onchange = function () { S.sub.ctlDia = this.value; render(); };
        el.querySelectorAll("[data-guardar-cierre]").forEach(function (b) { b.onclick = function () {
            var k = b.getAttribute("data-guardar-cierre"), f = filas.filter(function (x) { return x.k === k; })[0];
            var depV = el.querySelector("[data-dep='" + k + "']").value, c = X.cierreDia(S.ventas, f.t.id, dia, depV);
            db.collection("xn_cierre").doc(k).set({ dia: dia, sucursal: f.t.id, efectivo: c.efectivo, tarjeta: c.tarjeta, qr: c.qr, total: c.total, deposito: depV === "" ? null : Number(depV), diferencia: c.diferencia, ok: c.ok, referencia: el.querySelector("[data-ref='" + k + "']").value.trim().slice(0, 120), por: S.yo.id, fecha: new Date().toISOString() })
                .then(function () { toast("Cierre de " + f.t.nombre + " guardado."); }).catch(fallo);
        }; });
    };

    /* =================================================================================================
       VENTAS Y UTILIDAD (contabilidad interna simple)
       ================================================================================================= */
    VISTA.reportes = function (el) {
        var h = hoy(), per = S.sub.repPer || "30", rangos = { hoy: [h, h], "7": [X.sumarDias(h, -6), h], "30": [X.sumarDias(h, -29), h], mes: [h.slice(0, 8) + "01", h], ant: [X.sumarMeses(h.slice(0, 8) + "01", -1), X.sumarDias(h.slice(0, 8) + "01", -1)] };
        var r0 = rangos[per] || rangos["30"], R = X.resumenVentas(S.ventas, r0[0], r0[1]);
        var gastos = S.gastos.filter(function (g) { return g.dia >= r0[0] && g.dia <= r0[1]; }), totG = gastos.reduce(function (s, g) { return s + (Number(g.monto) || 0); }, 0);
        function tabla(obj, nombre, tit) {
            var ks = Object.keys(obj).sort(function (a, b) { return obj[b].total - obj[a].total; });
            return "<section class='xn-panel'><h2>" + tit + "</h2><div class='xn-tabla-envoltura'><table class='xn-tabla'><thead><tr><th></th><th class='n'>Ventas</th><th class='n'>Total</th><th class='n'>Utilidad</th><th class='n'>%</th></tr></thead><tbody>" +
                ks.map(function (k) { var o = obj[k]; return "<tr><td>" + esc(nombre(k)) + "</td><td class='n'>" + o.ventas + "</td><td class='n'>" + bs(o.total) + "</td><td class='n'>" + bs(o.utilidad) + "</td><td class='n'>" + (R.total ? Math.round(o.total / R.total * 100) : 0) + " %</td></tr>"; }).join("") + "</tbody></table></div></section>";
        }
        var listaV = S.ventas.filter(function (v) { return v.dia >= r0[0] && v.dia <= r0[1]; }).sort(function (a, b) { return String(b.fecha).localeCompare(String(a.fecha)); });
        el.innerHTML = "<div class='xn-sub'>" + [["hoy", "Hoy"], ["7", "7 días"], ["30", "Último mes"], ["mes", "Este mes"], ["ant", "Mes pasado"]].map(function (o) { return "<button type='button' data-per='" + o[0] + "' class='" + (o[0] === per ? "on" : "") + "'>" + o[1] + "</button>"; }).join("") + "</div>" +
            "<div class='xn-kpis'><div class='xn-kpi'><span>Ventas</span><b>" + bs(R.total) + "</b><span>" + R.cantidad + " ventas · ticket " + bs(R.ticket) + "</span></div><div class='xn-kpi'><span>Costo de lo vendido</span><b>" + bs(R.costo) + "</b></div><div class='xn-kpi'><span>Utilidad bruta</span><b>" + bs(R.utilidad) + "</b><span>margen " + String(R.margen).replace(".", ",") + " %</span></div><div class='xn-kpi'><span>Descuentos dados</span><b>" + bs(R.descuentos) + "</b></div><div class='xn-kpi'><span>Gastos</span><b>" + bs(totG) + "</b></div><div class='xn-kpi'><span>Utilidad neta</span><b style='color:" + (R.utilidad - totG >= 0 ? "var(--verde)" : "var(--rojo)") + "'>" + bs(R.utilidad - totG) + "</b></div></div>" +
            "<div class='xn-grid'>" + tabla(R.porSucursal, nomSuc, "Por tienda") + tabla(R.porPago, function (k) { return X.PAGOS[k] || k; }, "Por medio de pago") + tabla(R.porVendedor, nomUsuario, "Por vendedor") + "</div>" +
            "<section class='xn-panel'><h2>Lo más vendido</h2><div class='xn-tabla-envoltura'><table class='xn-tabla'><thead><tr><th>Producto</th><th class='n'>Unidades</th><th class='n'>Vendido</th><th class='n'>Utilidad</th></tr></thead><tbody>" + R.top.slice(0, 15).map(function (t) { return "<tr><td>" + esc(t.etiqueta || etq(prod(t.producto))) + "</td><td class='n'>" + t.cantidad + "</td><td class='n'>" + bs(t.total) + "</td><td class='n'>" + bs(t.total - t.costo) + "</td></tr>"; }).join("") + "</tbody></table></div></section>" +
            "<section class='xn-panel'><h2>Gastos <span class='xn-tenue'>alquiler, sueldos, servicios…</span></h2><div class='xn-fila'><label>Fecha<input type='date' id='g-dia' value='" + h + "'></label><label>Tienda<select id='g-suc'><option value=''>General</option>" + optsSuc("") + "</select></label><label>Concepto<input id='g-con'></label><label>Monto Bs<input type='number' min='0' step='0.01' id='g-monto'></label><button type='button' class='xn-btn xn-btn--rojo' id='g-add'>Agregar</button></div>" +
            (gastos.length ? "<div class='xn-tabla-envoltura' style='margin-top:10px'><table class='xn-tabla'><tbody>" + gastos.sort(function (a, b) { return b.dia.localeCompare(a.dia); }).map(function (g) { return "<tr><td>" + esc(g.dia) + "</td><td>" + esc(g.sucursal ? nomSuc(g.sucursal) : "General") + "</td><td>" + esc(g.concepto) + "</td><td class='n'>" + bs(g.monto) + "</td><td>" + (esAdmin() ? "<button type='button' class='xn-btn xn-btn--chico' data-gborrar='" + g.id + "'>✕</button>" : "") + "</td></tr>"; }).join("") + "</tbody></table></div>" : "") + "</section>" +
            "<section class='xn-panel'><h2>Ventas del período <span class='xn-tenue'>" + listaV.length + "</span></h2><div class='xn-tabla-envoltura' style='max-height:60vh'><table class='xn-tabla'><thead><tr><th>Fecha</th><th>Tienda</th><th>Vendedor</th><th>Cliente</th><th>Detalle</th><th>Pago</th><th class='n'>Desc.</th><th class='n'>Total</th><th></th></tr></thead><tbody>" +
            listaV.slice(0, 400).map(function (v) { return "<tr" + (v.anulada ? " style='opacity:.45;text-decoration:line-through'" : "") + "><td>" + esc(horaBO(v.fecha)) + "</td><td>" + esc(nomSuc(v.sucursal)) + "</td><td>" + esc(v.vendedor_nombre || nomUsuario(v.vendedor)) + "</td><td>" + esc(v.cliente_nombre || "—") + "</td><td>" + esc((v.items || []).map(function (i) { return i.cantidad + "× " + i.etiqueta; }).join(", ")) + "</td><td>" + esc(X.PAGOS[v.pago] || v.pago) + "</td><td class='n'>" + (v.descuento ? bs(v.descuento) : "") + "</td><td class='n'>" + bs(v.total) + "</td><td>" + (!v.anulada ? "<button type='button' class='xn-btn xn-btn--chico' data-anular='" + v.id + "'>Anular</button>" : "") + "</td></tr>"; }).join("") + "</tbody></table></div></section>";
        el.querySelectorAll("[data-per]").forEach(function (b) { b.onclick = function () { S.sub.repPer = b.getAttribute("data-per"); render(); }; });
        $("g-add").onclick = function () {
            var m = Number($("g-monto").value), c = $("g-con").value.trim();
            if (!(m > 0) || !c) { toast("Escribí concepto y monto."); return; }
            db.collection("xn_gasto").add({ dia: $("g-dia").value || h, sucursal: $("g-suc").value, concepto: c.slice(0, 120), monto: m, por: S.yo.id, fecha: new Date().toISOString() }).then(function () { toast("Gasto agregado."); }).catch(fallo);
        };
        el.querySelectorAll("[data-gborrar]").forEach(function (b) { b.onclick = function () { if (confirm("¿Borrar este gasto?")) db.collection("xn_gasto").doc(b.getAttribute("data-gborrar")).delete().catch(fallo); }; });
        el.querySelectorAll("[data-anular]").forEach(function (b) { b.onclick = function () { anularVenta(b.getAttribute("data-anular")); }; });
    };
    /* Anular: devuelve el stock a los mismos lotes y le saca los puntos al cliente. */
    function anularVenta(id) {
        var v = S.ventas.filter(function (x) { return x.id === id; })[0]; if (!v) return;
        var motivo = prompt("¿Por qué se anula la venta de " + bs(v.total) + "? (queda registrado)"); if (motivo === null) return;
        var ahora = new Date().toISOString();
        db.runTransaction(function (tx) {
            var ref = db.collection("xn_venta").doc(id);
            return tx.get(ref).then(function (d) {
                if (!d.exists || d.data().anulada) throw new Error("La venta ya estaba anulada.");
                (d.data().items || []).forEach(function (i) { (i.partes || []).forEach(function (p) { tx.set(db.collection("xn_lote").doc(p.id), { cantidad: FV.increment(p.cantidad), actualizado: ahora }, { merge: true }); }); });
                tx.update(ref, { anulada: true, anulada_por: S.yo.id, anulada_fecha: ahora, anulada_motivo: String(motivo).slice(0, 200) });
                if (d.data().cliente) tx.update(db.collection("xn_cliente").doc(d.data().cliente), { puntos: FV.increment(-(Number(d.data().puntos) || 0)), total_compras: FV.increment(-(Number(d.data().total) || 0)), actualizado: ahora });
                tx.set(db.collection("xn_mov").doc(), { tipo: "anulacion", dia: hoy(), fecha: ahora, por: S.yo.id, origen: "", destino: d.data().sucursal, nota: String(motivo).slice(0, 200), items: (d.data().items || []).map(function (i) { return { producto: i.producto, etiqueta: i.etiqueta, cantidad: i.cantidad }; }) });
            });
        }).then(function () { toast("Venta anulada: el stock volvió a la tienda."); }).catch(fallo);
    }

    /* =================================================================================================
       CONFIGURACIÓN (Administración): sucursales, usuarios, avisos, puntos, seguimiento, mensajes, promociones
       ================================================================================================= */
    VISTA.config = function (el) {
        var n = subNav("config", [["usuarios", "Usuarios"], ["sucursales", "Sucursales"], ["alertas", "Avisos y puntos"], ["mensajes", "Seguimiento y mensajes"], ["promos", "Promociones"]]);
        el.innerHTML = n.html + "<div id='cf'></div>";
        ({ usuarios: cfUsuarios, sucursales: cfSucursales, alertas: cfAlertas, mensajes: cfMensajes, promos: cfPromos })[n.act]($("cf"));
    };
    function guardarCfg(datos, ok) {
        return db.collection("xn_config").doc("general").set(Object.assign({}, datos, { actualizado: new Date().toISOString(), por: S.yo.id }), { merge: true }).then(function () { toast(ok || "Guardado."); }).catch(fallo);
    }
    function cfUsuarios(el) {
        el.innerHTML = "<section class='xn-panel'><h2>Dar de alta a una persona</h2><p class='xn-nota'>Vos elegís la contraseña y se la das en persona. Cada uno puede cambiarla después con «Olvidé mi contraseña».</p>" +
            "<div class='xn-fila' style='margin-top:8px'><label>Nombre<input id='u-nom'></label><label>Correo<input id='u-em' type='email' autocomplete='off'></label><label>Contraseña (mín. 6)<input id='u-cl' type='text' autocomplete='new-password'></label></div>" +
            "<div class='xn-fila' style='margin-top:8px'><label>Rol<select id='u-rol'>" + Object.keys(X.ROLES).map(function (k) { return "<option value='" + k + "'" + (k === "vendedor" ? " selected" : "") + ">" + X.ROLES[k] + "</option>"; }).join("") + "</select></label><label>Tienda<select id='u-suc'><option value=''>Todas</option>" + optsSuc("") + "</select></label><button type='button' class='xn-btn xn-btn--rojo' id='u-alta'>Crear cuenta</button></div>" +
            "<p class='xn-tenue' style='margin-top:8px'>Vendedor: vende en su tienda, ve sus clientes y su seguimiento. Supervisor: inventario, traspasos, conteos, control diario y ventas de todas las tiendas. Administración: todo, más esta configuración.</p></section>" +
            "<section class='xn-panel'><h2>Personas</h2><div class='xn-tabla-envoltura'><table class='xn-tabla'><thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Tienda</th><th>Activo</th><th></th></tr></thead><tbody>" +
            S.usuarios.sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); }).map(function (u) { return "<tr><td><input data-u='" + esc(u.id) + ":nombre' value='" + esc(u.nombre || "") + "'></td><td>" + esc(u.id) + "</td><td><select data-u='" + esc(u.id) + ":rol'>" + Object.keys(X.ROLES).map(function (k) { return "<option value='" + k + "'" + (k === u.rol ? " selected" : "") + ">" + X.ROLES[k] + "</option>"; }).join("") + "</select></td><td><select data-u='" + esc(u.id) + ":sucursal'><option value=''>Todas</option>" + optsSuc(u.sucursal) + "</select></td><td><input type='checkbox' data-u='" + esc(u.id) + ":activo'" + (u.activo !== false ? " checked" : "") + "></td><td><input type='password' data-clave-nueva='" + esc(u.id) + "' placeholder='Nueva contraseña' autocomplete='new-password' style='width:150px'> <button type='button' class='xn-btn xn-btn--chico' data-clave='" + esc(u.id) + "'>Guardar clave</button> <button type='button' class='xn-btn xn-btn--chico' data-borrar='" + esc(u.id) + "'>Eliminar</button></td></tr>"; }).join("") +
            "</tbody></table></div>" + (!S.usuarios.length ? "<div class='xn-vacio'>Todavía no hay nadie. Empezá por los vendedores de cada tienda.</div>" : "") + "</section>";
        $("u-alta").onclick = function () {
            var nom = $("u-nom").value.trim(), em = $("u-em").value.trim().toLowerCase(), cl = $("u-cl").value, r = $("u-rol").value, suc = $("u-suc").value;
            if (!nom || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { toast("Escribí nombre y un correo válido."); return; }
            if (cl.length < 6) { toast("La contraseña necesita al menos 6 caracteres."); return; }
            if (r === "vendedor" && !suc) { toast("Elegí la tienda del vendedor."); return; }
            var btn = $("u-alta"); btn.disabled = true;
            /* La cuenta se crea con una segunda conexión de Firebase, así Administración no pierde su propia sesión. */
            var app2 = firebase.apps.filter(function (a) { return a.name === "xn-alta"; })[0] || firebase.initializeApp(CFG, "xn-alta");
            var aviso = "";
            app2.auth().setPersistence(firebase.auth.Auth.Persistence.NONE).catch(function () {}).then(function () { return app2.auth().createUserWithEmailAndPassword(em, cl); }).catch(function (e) {
                if (e.code === "auth/email-already-in-use") { aviso = "La cuenta ya existía: queda con su contraseña de antes."; return; }
                if (e.code === "auth/admin-restricted-operation" || e.code === "auth/operation-not-allowed") { aviso = "Firebase no deja crear cuentas desde acá: hay que crearla una vez en la consola de Firebase (Authentication → Agregar usuario) con este mismo correo."; return; }
                throw e;
            }).then(function () { return app2.auth().signOut().catch(function () {}); })
                .then(function () { return db.collection("xn_usuario").doc(em).set({ nombre: nom, rol: r, sucursal: suc, activo: true, creado: new Date().toISOString(), por: S.yo.id }, { merge: true }); })
                .then(function () { toast(aviso || "Cuenta creada para " + nom + ". Entra en esta misma dirección con su correo y la contraseña que elegiste.", aviso ? 9000 : 5000); render(); })
                .catch(fallo).then(function () { btn.disabled = false; });
        };
        el.querySelectorAll("[data-u]").forEach(function (i) { i.onchange = function () {
            var p = i.getAttribute("data-u").split(":"), d = {}; d[p[1]] = i.type === "checkbox" ? i.checked : i.value;
            db.collection("xn_usuario").doc(p[0]).update(d).then(function () { toast("Guardado."); }).catch(fallo);
        }; });
        /* Eliminar: se quita el rol de la persona (la app deja de dejarla entrar). Su cuenta de Firebase Authentication se borra aparte, en la consola. */
        el.querySelectorAll("[data-borrar]").forEach(function (b) { b.onclick = function () {
            var em = b.getAttribute("data-borrar");
            if (em === S.yo.id) { toast("No podés eliminarte a vos mismo."); return; }
            if (!confirm("¿Eliminar a " + em + "? Deja de poder entrar a Extreme Nutrition. Su historial de ventas queda.")) return;
            db.collection("xn_usuario").doc(em).delete().then(function () { toast("Eliminado. Si además querés borrar su cuenta de acceso, hacelo en la consola de Firebase (Authentication)."); }).catch(fallo);
        }; });
        /* Cambiar la contraseña de otra persona: la hace el servidor (xnClave), porque el navegador no puede cambiar la de otros. */
        el.querySelectorAll("[data-clave]").forEach(function (b) { b.onclick = function () {
            var em = b.getAttribute("data-clave"), campo = el.querySelector("[data-clave-nueva='" + em + "']"), clave = campo ? campo.value : "";
            if (clave.length < 6) { toast("La contraseña nueva necesita al menos 6 caracteres."); return; }
            if (!confirm("¿Cambiar la contraseña de " + em + "? Tiene que entrar con la nueva.")) return;
            b.disabled = true;
            var u = auth.currentUser;
            (u ? u.getIdToken() : Promise.reject({ message: "Volvé a entrar." })).then(function (tok) {
                return fetch("https://southamerica-east1-" + CFG.projectId + ".cloudfunctions.net/xnClave", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok }, body: JSON.stringify({ email: em, password: clave }) });
            }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (r) {
                if (!r.ok) { toast((r.j && r.j.error) || "No se pudo cambiar la contraseña.", 7000); return; }
                if (campo) campo.value = ""; toast("Contraseña cambiada para " + em + ".");
            }).catch(function (e) { toast("No se pudo cambiar la contraseña: " + ((e && e.message) || "sin conexión"), 7000); }).then(function () { b.disabled = false; });
        }; });
    }
    function cfSucursales(el) {
        var suc = S.cfg.sucursales;
        el.innerHTML = "<section class='xn-panel'><h2>Sucursales</h2><p class='xn-nota'>El almacén central siempre está. Agregá las tiendas (y las que vayas abriendo). Una tienda cerrada se desactiva: su historial queda.</p>" +
            "<div class='xn-tabla-envoltura' style='margin-top:10px'><table class='xn-tabla'><thead><tr><th>Nombre</th><th>Tipo</th><th>Dirección / nota</th><th>Activa</th></tr></thead><tbody>" +
            suc.map(function (s, k) { return "<tr><td><input data-s='" + k + ":nombre' value='" + esc(s.nombre) + "'></td><td>" + (s.tipo === "almacen" ? "Almacén central" : "Tienda") + "</td><td><input data-s='" + k + ":nota' value='" + esc(s.nota || "") + "'></td><td>" + (s.tipo === "almacen" ? "Siempre" : "<input type='checkbox' data-s='" + k + ":activa'" + (s.activa !== false ? " checked" : "") + ">") + "</td></tr>"; }).join("") +
            "</tbody></table></div><div class='xn-fila' style='margin-top:10px'><input id='s-nueva' placeholder='Nombre de la tienda nueva (ej.: Equipetrol)'><button type='button' class='xn-btn xn-btn--rojo' id='s-agregar'>Agregar tienda</button></div>" +
            "<div class='xn-botones' style='margin-top:10px'><button type='button' class='xn-btn' id='s-guardar'>Guardar cambios</button></div></section>";
        var copia = suc.map(function (s) { return Object.assign({}, s); });
        el.querySelectorAll("[data-s]").forEach(function (i) { i.onchange = function () { var p = i.getAttribute("data-s").split(":"); copia[+p[0]][p[1]] = i.type === "checkbox" ? i.checked : i.value.trim(); }; });
        $("s-guardar").onclick = function () { guardarCfg({ sucursales: copia }, "Sucursales guardadas."); };
        $("s-agregar").onclick = function () {
            var n = $("s-nueva").value.trim(); if (!n) return;
            var id = V.norm(n).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "tienda";
            while (copia.some(function (s) { return s.id === id; })) id += "-2";
            copia.push({ id: id, nombre: n, tipo: "tienda", activa: true });
            guardarCfg({ sucursales: copia }, "Tienda «" + n + "» agregada.");
        };
    }
    function cfAlertas(el) {
        var c = S.cfg;
        el.innerHTML = "<section class='xn-panel'><h2>Avisos de vencimiento</h2><div class='xn-fila'><label>Avisar cuando falten (meses, separados por coma)<input id='a-meses' value='" + esc(c.alerta_meses.join(", ")) + "'></label></div><p class='xn-tenue'>Ejemplo: «6, 3, 1» avisa a los 6 meses, a los 3 y al último mes.</p></section>" +
            "<section class='xn-panel'><h2>Club de puntos</h2><div class='xn-fila'><label>Puntos por cada Bs 1<input id='a-pbs' type='number' min='0' step='0.1' value='" + esc(c.puntos.por_bs) + "'></label><label>Meta (puntos)<input id='a-meta' type='number' min='1' value='" + esc(c.puntos.meta) + "'></label><label>Premio<input id='a-premio' value='" + esc(c.puntos.premio) + "'></label></div><p class='xn-tenue'>Con 1 punto por Bs: Bs 500 = 500 puntos. Al llegar a la meta, el vendedor recibe la tarea de avisarle al cliente.</p></section>" +
            "<button type='button' class='xn-btn xn-btn--rojo' id='a-guardar'>Guardar</button>";
        $("a-guardar").onclick = function () {
            var meses = $("a-meses").value.split(/[,; ]+/).map(Number).filter(function (x) { return x > 0 && x <= 36; });
            if (!meses.length) { toast("Poné al menos un mes."); return; }
            guardarCfg({ alerta_meses: meses, puntos: { por_bs: Number($("a-pbs").value) || 0, meta: Number($("a-meta").value) || 10000, premio: $("a-premio").value.trim() || "un regalo" } });
        };
    }
    function cfMensajes(el) {
        var s = S.cfg.seguimiento, p = S.cfg.plantillas;
        var campos = [["post_venta_dias", "Preguntar cómo le fue a los (días)"], ["recompra_aviso_dias", "Avisar recompra (días antes)"], ["recompra_dias", "Si el producto no dice cuánto dura (días)"], ["reintento_dias", "Si deja en visto, volver a escribir a los (días)"], ["max_reintentos", "Reintentos máximos"], ["inactivo_dias", "Cliente que no vuelve después de (días)"], ["semanal_dias", "Mensaje semanal cada (días)"]];
        var nombres = { post_venta: "¿Cómo le fue? (después de la venta)", recompra: "Le toca volver a comprar", reintento: "Volver a escribir (dejó en visto)", premio: "Llegó a la meta de puntos", inactivo: "No vuelve hace rato", semanal: "Mensaje semanal", bienvenida: "Bienvenida (al cobrar)" };
        el.innerHTML = "<section class='xn-panel'><h2>Cuándo escribir</h2><div class='xn-grid'>" + campos.map(function (f) { return "<label>" + f[1] + "<input type='number' min='0' id='m-" + f[0] + "' value='" + esc(s[f[0]]) + "'></label>"; }).join("") + "</div><label style='display:flex;gap:8px;align-items:center;margin-top:10px'><input type='checkbox' id='m-semanal'" + (s.semanal ? " checked" : "") + "> Mandar un mensaje semanal a todos los clientes del último año</label></section>" +
            "<section class='xn-panel'><h2>Mensajes listos</h2><p class='xn-nota'>Se completan solos: {nombre}, {producto}, {puntos}, {meta}, {premio}, {tienda}, {vendedor}.</p>" + Object.keys(nombres).map(function (k) { return "<label style='margin-top:10px'>" + nombres[k] + "<textarea id='m-p-" + k + "'>" + esc(p[k]) + "</textarea></label>"; }).join("") + "</section>" +
            "<button type='button' class='xn-btn xn-btn--rojo' id='m-guardar'>Guardar</button>";
        $("m-guardar").onclick = function () {
            var seg = { semanal: $("m-semanal").checked }; campos.forEach(function (f) { seg[f[0]] = Number($("m-" + f[0]).value) || 0; });
            var pl = {}; Object.keys(nombres).forEach(function (k) { pl[k] = $("m-p-" + k).value.trim().slice(0, 600); });
            guardarCfg({ seguimiento: seg, plantillas: pl });
        };
    }
    function cfPromos(el) {
        el.innerHTML = "<section class='xn-panel'><h2>Nueva promoción</h2><p class='xn-nota'>Cada vendedor recibe la tarea de mandársela a sus clientes (una vez por cliente) mientras dure.</p><label style='margin-top:8px'>Mensaje<textarea id='pr-texto' placeholder='Hola {nombre}, esta semana 15% en todas las proteínas…'></textarea></label>" +
            "<div class='xn-fila' style='margin-top:8px'><label>Desde<input type='date' id='pr-desde' value='" + hoy() + "'></label><label>Hasta<input type='date' id='pr-hasta' value='" + X.sumarDias(hoy(), 7) + "'></label><label>Solo clientes de<select id='pr-suc'><option value=''>Todas las tiendas</option>" + optsSuc("", tiendas()) + "</select></label><button type='button' class='xn-btn xn-btn--rojo' id='pr-crear'>Crear</button></div></section>" +
            "<section class='xn-panel'><h2>Promociones</h2>" + (S.campanas.length ? "<div class='xn-lista'>" + S.campanas.sort(function (a, b) { return String(b.desde).localeCompare(String(a.desde)); }).map(function (c) { var viva = c.activa !== false && (!c.hasta || c.hasta >= hoy()); return "<div class='xn-item'><div><div class='xn-item__t'>" + esc(c.desde) + " → " + esc(c.hasta) + (c.sucursal ? " · " + esc(nomSuc(c.sucursal)) : "") + " <span class='xn-et" + (viva ? " xn-et--verde" : "") + "'>" + (viva ? "activa" : "terminada") + "</span></div><div class='xn-item__d'>" + esc(c.texto) + "</div></div>" + (viva ? "<button type='button' class='xn-btn xn-btn--chico' data-pr-fin='" + c.id + "'>Terminar</button>" : "") + "</div>"; }).join("") + "</div>" : "<div class='xn-vacio'>Sin promociones.</div>") + "</section>";
        $("pr-crear").onclick = function () {
            var t = $("pr-texto").value.trim(); if (!t) { toast("Escribí el mensaje."); return; }
            db.collection("xn_campana").add({ texto: t.slice(0, 600), desde: $("pr-desde").value || hoy(), hasta: $("pr-hasta").value || "", sucursal: $("pr-suc").value, activa: true, creado: new Date().toISOString(), por: S.yo.id }).then(function () { toast("Promoción creada: ya aparece en el seguimiento de los vendedores."); }).catch(fallo);
        };
        el.querySelectorAll("[data-pr-fin]").forEach(function (b) { b.onclick = function () { db.collection("xn_campana").doc(b.getAttribute("data-pr-fin")).update({ activa: false }).catch(fallo); }; });
    }

    /* =================================================================================================
       AYUDA
       ================================================================================================= */
    VISTA.ayuda = function (el) {
        var r = rol();
        var secciones = [
            ["Vender", "Buscá el producto escribiendo o con 🎤, tocá para agregarlo, poné el celular del cliente (si es nuevo, también su nombre), el descuento si hay, elegí efectivo, tarjeta o QR y tocá <b>Cobrar</b>. El cliente suma puntos solo. Si el sistema dice que no hay stock, vendé igual: queda avisado al supervisor."],
            ["Seguimiento", "Todos los días el sistema arma tu lista: preguntar cómo le fue, avisar que le toca volver a comprar, avisar del premio por puntos, promociones y clientes que no vuelven. Tocá <b>WhatsApp</b> (el mensaje ya está escrito) y después marcá qué pasó. Si te deja en visto, vuelve a aparecer a los días para insistir."],
            ["Clientes y puntos", "Cada compra suma puntos (por defecto Bs 1 = 1 punto). Al llegar a la meta, entregá el premio desde la ficha del cliente: se descuentan los puntos y queda anotado."],
            ["Vencimientos", "Lista de lo que vence pronto en cada sucursal, con los avisos de meses que eligió Administración. Lo vencido sale primero: sacalo de la venta."]
        ];
        if (r !== "vendedor") secciones.push(
            ["Productos", "Dictá o escribí: «proteína de 2 libras, marca Muscle Farm, sabor chocolate, nombre My Way, precio 350». Para varios, decí «siguiente» entre uno y otro. Revisá la tabla y tocá Guardar. En la ficha de cada producto ponés cuántos días le dura al cliente (así el sistema sabe cuándo avisarle que vuelva)."],
            ["Llegó mercadería / inventario inicial", "Inventario → Llegó mercadería. Elegí a dónde entra (normalmente el almacén central), dictá «10 de My Way chocolate vence marzo 2027 a 250…» y revisá. Los gastos extra (flete, aduana) se reparten solos en el costo. Para el inventario inicial de cada tienda, hacé lo mismo eligiendo la tienda."],
            ["Traspasos", "Del almacén a una tienda o entre tiendas. Sale primero lo que vence antes, y el vencimiento y el costo viajan con el producto."],
            ["Conteo", "Contá la estantería, anotá o dictá lo contado y ajustá: solo cambian las diferencias, y queda registrado quién lo hizo."],
            ["Control diario", "Para cada tienda y día: lo vendido en efectivo, tarjeta y QR. Anotá el depósito del banco y el sistema marca la diferencia. Arriba avisa qué días tienen efectivo sin depósito y abajo lo vendido sin stock."],
            ["Ventas y utilidad", "Ventas, costo, utilidad, descuentos y gastos del período, por tienda, medio de pago, vendedor y producto. Desde ahí se anula una venta (el stock vuelve solo)."]);
        if (r === "admin") secciones.push(["Configuración", "Usuarios (correo y contraseña que elegís vos), sucursales, avisos de vencimiento, club de puntos, cuándo escribir a los clientes, los mensajes listos y las promociones."]);
        el.innerHTML = "<section class='xn-panel'><h2>Cómo se usa</h2><p class='xn-nota'>Extreme Nutrition funciona aparte del ERP, con su propia contabilidad. Se puede instalar en el celular: menú del navegador → «Agregar a la pantalla de inicio».</p></section>" +
            secciones.map(function (s) { return "<section class='xn-panel'><h2>" + s[0] + "</h2><p class='xn-nota'>" + s[1] + "</p></section>"; }).join("");
    };
})();
