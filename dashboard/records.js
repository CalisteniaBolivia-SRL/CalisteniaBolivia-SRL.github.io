/* =====================================================================================================
   Muro de récords · pantalla para la tele de cada sucursal (records.html?sede=<key>).
   Hoy muestra los récords de CONSTANCIA, que salen solos del sistema (frecuencia_asistencia por sucursal):
   los más constantes del mes, los campeones del mes pasado y los más constantes del año, con foto.
   Los récords de marcas (dominadas, muscle ups…) no existen en el sistema: se suman cuando se defina cuáles
   son y quién los carga (ver PENDIENTES).
   - Bolivia: MCP de Calistenia Bolivia. Paraguay: el ERP todavía no registra las entradas → aviso.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", $ = function (id) { return document.getElementById(id); };
    var FOTO = "https://calistenia.servisofts.com/images/usuario/", GIRO = 20000, REFRESCO = 30 * 60000;
    var MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); }
    function parse(r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } r = r || {}; if (r.error) throw new Error(typeof r.error === "string" ? r.error : r.error.message || "Error del sistema"); return r; }
    function hoyBO() { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    function finMes(m) { return m + "-" + String(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate()).padStart(2, "0"); }
    function mesAnt(m) { var y = +m.slice(0, 4), mm = +m.slice(5, 7) - 1; if (mm < 1) { mm = 12; y--; } return y + "-" + String(mm).padStart(2, "0"); }
    function nombre(n) { return String(n || "").toLowerCase().replace(/(^|\s)\S/g, function (x) { return x.toUpperCase(); }).trim(); }
    var sede = (/[?&]sede=([A-Za-z0-9_-]{1,64})/.exec(location.search) || [])[1] || null, vista = $("rc-vista");

    if (PY) $("rc-eyebrow").textContent = "Calistenia Company · Paraguay · Pantalla de sucursal";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };

    var R = window.RECORDS, suc = (/[?&]suc=([^&]+)/.exec(location.search) || [])[1]; suc = suc ? decodeURIComponent(suc).slice(0, 80) : null;
    var QP = PY ? "pais=paraguay&" : "";
    /* Marcas cargadas por los entrenadores: (py_)rec_marca. Si no se pueden leer, el muro sigue con la constancia. */
    var EST = { marcas: "", n: 0 };   // qué pasó al leer las marcas: se ve al pie de la pantalla
    function marcas() {
        var listo = window.CMFB && CMFB.listo ? CMFB.listo : Promise.resolve();
        return Promise.resolve(listo).then(function () {
            /* la sesión puede tardar unos segundos en estar lista: se espera hasta 8 s antes de rendirse */
            var t0 = Date.now();
            return new Promise(function (ok) { (function esp() { if (window.firebase && firebase.apps.length && firebase.auth().currentUser) return ok(true); if (Date.now() - t0 > 8000) return ok(false); setTimeout(esp, 400); })(); });
        }).then(function (hay) {
            /* sin sesión (la tele): las marcas se leen igual, la regla las deja abiertas para el muro */
            if (!window.firebase) { EST.marcas = "error"; return []; }
            try { if (!firebase.apps.length && window.CM_FIREBASE_CONFIG) firebase.initializeApp(window.CM_FIREBASE_CONFIG); } catch (e) {}
            if (!firebase.apps.length) { EST.marcas = "error"; return []; }
            return firebase.firestore().collection((PY ? "py_" : "") + "rec_marca").get().then(function (q) { EST.marcas = "ok"; EST.n = q.size; return q.docs.map(function (d) { return d.data(); }); });
        }).catch(function (e) { EST.marcas = e && e.code === "permission-denied" ? "sin-permiso" : "error"; return []; });
    }

    /* Clientes con paquete vigente de la sucursal (nombre → key), para poner la foto en las marcas. Una vez por día. */
    var CLI = { dia: "", idx: null };
    function clientes() {
        if (PY || !sede) return Promise.resolve(null);
        if (CLI.idx && CLI.dia === hoyBO()) return Promise.resolve(CLI.idx);
        var acc = [], pag = function (off) {
            return CM.llamar("listar_clientes_activos", { key_sucursal: sede, limite: 200, offset: off }).then(parse).then(function (r) {
                acc = acc.concat((r.filas || []).map(function (f) { return { key: f.key_usuario, nombre: f.cliente }; }));
                return r.siguiente_offset && (r.filas || []).length && acc.length < 3000 ? pag(r.siguiente_offset) : acc;
            });
        };
        return pag(0).then(function (l) { CLI = { dia: hoyBO(), idx: R.indiceClientes(l), l: l }; return CLI.idx; }).catch(function () { return CLI.idx; });
    }
    /* La lista de alumnos de la sucursal queda en la base (rec_alumnos/<sucursal>) para que el entrenador elija al
       alumno desde su celular (él no tiene acceso al sistema de clientes). Una vez por día, desde esta pantalla. */
    function publicarAlumnos(nombreSede) {
        if (PY || !CLI.l || !CLI.l.length || !nombreSede || CLI.publicado === CLI.dia) return;
        if (!window.firebase || !firebase.apps.length || !firebase.auth().currentUser) return;
        CLI.publicado = CLI.dia;
        var vistos = {}, lista = CLI.l.filter(function (c) { if (!c.key || !c.nombre || vistos[c.key]) return false; vistos[c.key] = 1; return true; }).map(function (c) { return [c.key, nombre(c.nombre)]; }).sort(function (a, b) { return a[1].localeCompare(b[1]); });
        firebase.firestore().collection("rec_alumnos").doc(R.norm(nombreSede).replace(/ /g, "-").slice(0, 60) || "x").set({ nombre: nombreSede, json: JSON.stringify(lista), n: lista.length, fecha: new Date().toISOString() }).catch(function () { CLI.publicado = ""; });
    }
    function sucursales() {
        return CM.llamar("listar_sucursales", {}).then(parse).then(function (r) {
            var l = Array.isArray(r) ? r : (r.result || r.filas || r.sucursales || []);
            var out = l.filter(function (s) { return s && !s.tipo_tienda && s.estado_app !== 0 && !/oficina/i.test(s.descripcion || s.nombre || ""); })
                .map(function (s) { return { key: s.key, nombre: String(s.descripcion || s.nombre || "").trim() }; }).filter(function (s) { return s.nombre; });
            if (out.length) return out.sort(function (a, b) { return a.nombre.localeCompare(b.nombre); });
            /* el sistema no devolvió sedes para este usuario: se usa la lista del centro de mando (sin key; la constancia necesita la key, las marcas no) */
            /* Lista oficial de sedes (records-logica.js), no los nombres de las ventas: esos traían rótulos que no son sucursales (ej. «SERP - MULTI…»). */
            return Promise.resolve((R.SEDES[PY ? "paraguay" : "bolivia"] || []).slice().sort(function (a, b) { return a.localeCompare(b); }).map(function (t) { return { key: null, nombre: String(t) }; }));
        });
    }
    function elegir() {
        msg("Leyendo las sucursales…");
        /* Paraguay: el ERP no registra entradas; las sucursales salen de las marcas cargadas. */
        (PY ? marcas().then(function (ms) { var v = {}; ms.forEach(function (m) { var k = R.norm(m.sucursal); if (k && !v[k]) v[k] = { nombre: String(m.sucursal).trim() }; }); return Object.keys(v).sort().map(function (k) { return v[k]; }); }) : sucursales()).then(function (l) {
            msg("");
            if (!l.length) { vista.appendChild(el("p", { class: "op-vacio", text: PY ? "Paraguay: todavía no hay marcas cargadas. Cuando los entrenadores carguen la primera desde «Mi entrenamiento → Récords de alumnos», acá aparece su sucursal. (La constancia no está: el ERP de Paraguay no registra las entradas.)" : "Tu usuario no tiene sucursales para mostrar." })); return; }
            vista.appendChild(el("div", { class: "rc-sucs" }, l.map(function (s) { return el("button", { type: "button", class: "rc-suc", text: s.nombre, onclick: function () { location.search = "?" + QP + (s.key ? "sede=" + encodeURIComponent(s.key) : "suc=" + encodeURIComponent(s.nombre)); } }); })));
        }, function (e) { msg("No se pudieron leer las sucursales: " + e.message, "bad"); });
    }

    function top(desde, hasta) {
        if (PY || !sede) return Promise.resolve(null);
        return CM.llamar("frecuencia_asistencia", { desde: desde, hasta: hasta, key_sucursal: sede, top: 10 }).then(parse)
            .then(function (r) { return (r.mas_constantes || []).map(function (x) { return { key: x.key_usuario, nombre: nombre(x.cliente), n: Number(x.dias_que_vino) || 0 }; }).filter(function (x) { return x.n > 0; }); }, function () { return null; });
    }
    /* Cumpleañeros del día de la sucursal (alumnos con plan activo): foto y nombre de pila, sin teléfono ni edad. */
    function cumpleanos() {
        if (PY || !sede) return Promise.resolve(null);
        var h = hoyBO(), dia = h.slice(8), md = h.slice(5), acum = [];
        var pag = function (off, n) {
            return CM.llamar("clientes_cumpleanos", { mes: h.slice(0, 7), key_sucursal: sede, limite: 200, offset: off }).then(parse).then(function (r) {
                var f = (r && r.filas) || []; acum = acum.concat(f);
                var ult = f.length ? String(f[f.length - 1].fecha_nacimiento || "").slice(8, 10) : "99";
                return f.length && r.siguiente_offset && ult <= dia && n < 25 ? pag(r.siguiente_offset, n + 1) : null;
            });
        };
        return pag(0, 0).then(function () {
            var l = acum.filter(function (x) { return x && x.activo && String(x.fecha_nacimiento || "").slice(5, 10) === md; })
                .map(function (x) { return { key: x.key_usuario, nombre: nombre(String(x.cliente || "").trim().replace(/\s+/g, " ")) }; }).filter(function (x) { return x.key && x.nombre; }).slice(0, 12);
            return l.length ? { cumples: l } : null;
        }, function () { return null; });
    }
    function tableros() {
        var h = hoyBO(), m = h.slice(0, 7), ma = mesAnt(m);
        return Promise.all([top(m + "-01", h), top(ma + "-01", finMes(ma)), top(h.slice(0, 4) + "-01-01", h)]).then(function (a) {
            return [
                { t: "Los más constantes de " + MES[+m.slice(5) - 1], sub: "días entrenados en lo que va del mes", l: a[0] },
                { t: "Campeones de " + MES[+ma.slice(5) - 1], sub: "los que más vinieron el mes pasado", l: a[1] },
                { t: "Los más constantes de " + h.slice(0, 4), sub: "días entrenados en el año", l: a[2] }
            ].filter(function (x) { return x.l && x.l.length; });
        });
    }
    function foto(a) {
        var c = el("div", { class: "rc-foto" });
        if (!a.key) { c.textContent = a.nombre.slice(0, 1); return c; }
        var img = el("img", { src: FOTO + encodeURIComponent(a.key), alt: "" });
        img.onerror = function () { img.remove(); c.textContent = a.nombre.slice(0, 1); };
        c.appendChild(img); return c;
    }
    var IR = null;   // «Anterior / Siguiente»: lo arma tele() para mirar las láminas sin esperar el cambio automático
    function pintar(nombreSede, tabs, i, leido) {
        var t = tabs[i], caja = el("div", { class: "rc-muro" });
        caja.appendChild(el("div", { class: "rc-cab" }, [el("div", {}, [el("small", { text: "Calistenia Company" }), el("h1", {}, ["Muro ", el("span", { text: "Calistenia" })])]), el("div", { class: "rc-sede", text: nombreSede })]));
        if (!t) { caja.appendChild(el("div", { class: "rc-cuerpo" }, [el("p", { class: "rc-vacio", text: "Todavía no hay récords en esta sucursal. Pedile a tu entrenador que cargue tu marca." })])); }
        else if (t.cumples) {
            caja.className += " is-cumple";
            caja.appendChild(el("h2", { class: "rc-tit" }, [R.felicidades(t.cumples), el("small", { text: "🎂 ¡Hoy cumplen años! Todo el equipo Calistenia te manda un abrazo" })]));
            caja.appendChild(el("div", { class: "rc-cumples" }, t.cumples.map(function (a) { return el("div", { class: "rc-cumple" }, [foto(a), el("b", { text: a.nombre }), el("span", { text: R.generoDe(a.nombre) === "M" ? "Bar Sister" : "Bar Brother" })]); })));
        }
        else if (t.ejercicio) {
            caja.appendChild(el("h2", { class: "rc-tit" }, ["Récord de " + t.ejercicio.nombre, el("small", { text: "las mejores marcas de la sucursal" })]));
            var cat = function (tit, l) { return el("div", { class: "rc-cat" }, [el("h3", { text: tit }), l.length ? el("ol", { class: "rc-lista" }, l.map(function (a, j) { var k = a.key || R.buscarKey(a.alumno, t.idx); return el("li", {}, [el("i", { text: (j + 1) + "." }), foto({ key: k, nombre: nombre(a.alumno) }), el("b", { text: nombre(a.alumno) }), el("span", { text: R.formato(a.marca, t.ejercicio) })]); })) : el("p", { class: "rc-sin", text: "Sin marcas todavía. ¿Quién se anima?" })]); };
            caja.appendChild(el("div", { class: "rc-cats" }, [cat("Hombres", t.H), cat("Mujeres", t.M)]));
        }
        else {
            caja.appendChild(el("h2", { class: "rc-tit" }, [t.t, el("small", { text: t.sub })]));
            var orden = [t.l[1], t.l[0], t.l[2]], puesto = [2, 1, 3];
            caja.appendChild(el("div", { class: "rc-cuerpo" }, [
                el("div", { class: "rc-podio" }, orden.map(function (a, j) { return a ? el("div", { class: "rc-top is-" + puesto[j] }, [foto(a), el("div", { class: "rc-dat" }, [el("div", { class: "rc-puesto", text: puesto[j] + ".º puesto" }), el("div", { class: "rc-nom", text: a.nombre }), el("div", { class: "rc-num" }, [String(a.n), el("small", { text: a.n === 1 ? "día" : "días" })])])]) : el("div"); })),
                el("ol", { class: "rc-lista" }, t.l.slice(3, 10).map(function (a, j) { return el("li", {}, [el("i", { text: (j + 4) + "." }), el("b", { text: a.nombre }), el("span", { text: a.n + " días" })]); }))]));
        }
        caja.appendChild(el("div", { class: "rc-pie" }, [el("span", { text: "¿Querés estar acá? Vení a entrenar y pedile a tu entrenador que cargue tu marca. Actualizado " + leido + (EST.marcas === "ok" ? (EST.sede ? "" : " · Marcas: todavía no hay cargadas para esta sucursal (" + EST.n + " en total)") : EST.marcas ? " · Marcas: no se pudieron leer (" + (EST.marcas === "sin-sesion" ? "falta ingresar con tu usuario del ERP en esta pantalla" : EST.marcas === "sin-permiso" ? "tu usuario no tiene permiso" : "error de lectura") + ")" : "") }), el("div", { class: "rc-puntos" }, tabs.map(function (_, j) { return el("i", { class: j === i ? "is-on" : "" }); }))]));
        vista.textContent = ""; vista.appendChild(caja);
        if (IR && tabs.length > 1) vista.appendChild(el("div", { class: "rc-nav" }, [
            el("button", { type: "button", text: "‹ Anterior", onclick: function () { IR(-1); } }),
            el("span", { text: (i + 1) + " / " + tabs.length }),
            el("button", { type: "button", text: "Siguiente ›", onclick: function () { IR(1); } })]));
        vista.appendChild(el("button", { type: "button", class: "rc-salir", text: "Cambiar de sucursal", onclick: function () { location.search = PY ? "?pais=paraguay" : ""; } }));
    }
    function tele() {
        document.body.classList.add("rc-tele");
        var giro = null, nombreSede = "";
        function cargar() {
            return Promise.all([nombreSede || suc ? Promise.resolve(null) : sucursales().catch(function () { return []; }), tableros(), marcas(), clientes(), cumpleanos()]).then(function (a) {
                if (suc) nombreSede = suc;
                setTimeout(function () { publicarAlumnos(nombreSede); }, 0);
                if (a[0]) { var s = a[0].filter(function (x) { return x.key === sede; })[0]; nombreSede = s ? s.nombre : ""; }
                /* una pantalla de constancia, después los récords de cada ejercicio */
                var rm = nombreSede ? R.tableros(a[2], nombreSede, 5).map(function (x) { x.idx = a[3]; return x; }) : [];
                EST.sede = rm.length;
                var tabs = (a[4] ? [a[4]] : []).concat(a[1], rm), i = 0, leido = new Intl.DateTimeFormat("es-BO", { timeZone: "America/La_Paz", hour: "2-digit", minute: "2-digit" }).format(new Date());
                msg(""); clearInterval(giro); pintar(nombreSede, tabs, 0, leido);
                var avanzar = function (d) { i = (i + d + tabs.length) % tabs.length; pintar(nombreSede, tabs, i, leido); };
                var arrancar = function () { clearInterval(giro); if (tabs.length > 1) giro = setInterval(function () { avanzar(1); }, GIRO); };
                IR = function (d) { avanzar(d); arrancar(); };   // al tocar, vuelve a contar los segundos desde cero
                arrancar();
            }, function (e) { msg("No se pudo leer: " + e.message + ". Se reintenta solo.", "bad"); });
        }
        document.addEventListener("keydown", function (e) { if (IR && (e.key === "ArrowRight" || e.key === "ArrowLeft")) IR(e.key === "ArrowRight" ? 1 : -1); });
        msg("Armando el muro…"); cargar(); setInterval(cargar, REFRESCO);
    }
    if (sede || suc) tele(); else elegir();
})();
