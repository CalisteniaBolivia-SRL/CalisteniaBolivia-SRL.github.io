/* =====================================================================================================
   Embajadores de marca · pantalla. Bolivia y Paraguay (?pais=paraguay), el mismo módulo (emb_* / py_emb_*).
   Embajador (cualquier usuario del ERP con su código de referido): firma el contrato, ve el calendario de
   la semana, sube la captura de cada publicación, mira sus premios y vende productos y franquicias.
   Dirección, Administración y Marketing: revisan las capturas, ven quién cumple, confirman ventas,
   prospectos y canjes, y configuran el programa (contrato, calendario, premios, porcentajes, catálogo).
   Lógica en embajadores-logica.js. Seguridad real: firestore.rules.
   ===================================================================================================== */
(function () {
    "use strict";
    var PY = window.CM_PAIS === "paraguay", E = window.EMB, PAIS = PY ? "paraguay" : "bolivia", MON = PY ? "Gs" : "Bs";
    var $ = function (id) { return document.getElementById(id); };
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function msg(t, tono) { var m = $("op-estado"); m.textContent = t || ""; m.className = "op-msg" + (tono ? " is-" + tono : ""); m.hidden = !t; }
    function errTxt(e) { return e && e.code === "permission-denied" ? "El sistema todavía no tiene habilitado este módulo para guardar (falta publicar las reglas). Avisale a quien administra el centro de mando." : (e && e.message) || String(e); }
    function plata(n) { var v = Math.round(Number(n) || 0); return MON + " " + String(v).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
    function usd(n) { return "USD " + String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
    function fch(s) { return s ? String(s).slice(8, 10) + "/" + String(s).slice(5, 7) : "—"; }
    function db() { return firebase.firestore(); }
    function col(n) { return db().collection((PY ? "py_" : "") + n); }
    function hoy() { return new Intl.DateTimeFormat("en-CA", { timeZone: PY ? "America/Asuncion" : "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 10); }
    function lista(q) { return q.get().then(function (s) { return s.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }); }); }
    function chip(t, tono) { return el("span", { class: "op-chip" + (tono ? " is-" + tono : ""), text: t }); }
    function boton(t, fn, cls) { return el("button", { type: "button", class: "op-btn" + (cls ? " " + cls : ""), text: t, onclick: fn }); }
    function kpi(t, v, s, tono) { return el("div", { class: "op-kpi" + (tono ? " is-" + tono : "") }, [el("span", { text: t }), el("b", { text: v }), s ? el("small", { text: s }) : null]); }
    function tabla(cab, filas, vacio) {
        if (!filas.length) return el("p", { class: "op-vacio", text: vacio || "Todavía no hay nada." });
        return el("div", { class: "op-scroll" }, [el("table", { class: "op-tabla" }, [el("thead", {}, [el("tr", {}, cab.map(function (c) { return el("th", { text: c }); }))]),
            el("tbody", {}, filas.map(function (f) { return el("tr", {}, f.map(function (c) { return c && c.nodeType ? el("td", {}, [c]) : el("td", { text: c == null ? "" : String(c) }); })); }))])]);
    }
    function campo(rot, input, cls) { return el("label", { class: "op-campo" + (cls ? " " + cls : "") }, [rot, input]); }
    function inp(tipo, valor, extra) { var i = el("input", Object.assign({ type: tipo }, extra || {})); i.value = valor == null ? "" : valor; return i; }
    var TONO = { al_dia: "ok", riesgo: "warn", pausa: "bad", suspendido: "bad", baja: "bad", aprobada: "ok", revision: "warn", rechazada: "bad", vencida: "bad", atrasada: "bad", hoy: "warn", pendiente: "" };
    var ROT = { aprobada: "Aprobada", revision: "Subida · en revisión", rechazada: "Rechazada: volvé a subirla", vencida: "No se subió", atrasada: "Atrasada", hoy: "Toca hoy", pendiente: "Pendiente" };

    var M = { yo: "", nombre: "", admin: false, vista: "semana", cfg: E.config(null, PAIS), cfgDoc: null, emb: null, codigo: null, pruebas: [], comisiones: [], ventas: [], prospectos: [], canjes: [], A: null, sinReglas: false };

    /* ---------- vista de ejemplo (?demo=1): así ve su panel un embajador, con datos inventados y sin guardar nada ---------- */
    var DEMO = /[?&]demo=1/.test(location.search);
    function datosDemo() {
        var h = hoy(), mm = function (n) { return E.mas(h.slice(0, 7) + "-01", -30 * n).slice(0, 10); };
        M.yo = "demo"; M.nombre = "Camila Rojas"; M.admin = false; M.codigo = { codigo: "CAMILA-CAL" };
        M.emb = { key_usuario: "demo", nombre: "Camila Rojas", codigo: "CAMILA-CAL", estado: "activo", contrato_fecha: E.mas(h, -90) };
        var plan = [[5, 380, 3800], [4, 640, 6400], [3, 910, 9100], [2, 1250, 12500], [1, 1480, 14800], [0, 1730, 17300]];
        M.comisiones = []; plan.forEach(function (x) { for (var i = 0; i < 4; i++) M.comisiones.push({ estado: i % 2 ? "pagada" : "ganada", comision: x[1] / 4, cobrado: x[2] / 4, fecha_ganada: E.mas(mm(x[0]), 3 + i * 5) }); });
        M.ventas = [{ estado: "confirmada", comision: 85, total: 850, fecha_on: E.mas(mm(1), 6) }, { estado: "confirmada", comision: 120, total: 1200, fecha_on: E.mas(mm(0), 2) }];
        M.prospectos = [{ estado: "reunion", prospecto: "Ejemplo 2", ciudad: "Santa Cruz", fecha_on: E.mas(h, -6) }];
        M.canjes = []; M.pruebas = [];
        var sem = E.semanaDe(h); M.cfg.plan.forEach(function (p, n) { if (E.mas(sem, p.dia - 1) < h) M.pruebas.push({ semana: sem, pieza: n, estado: "aprobada", key_usuario: "demo" }); });
    }

    /* ---------- datos ---------- */
    function suave(p, d) { return p.then(function (x) { return x; }, function (e) { if (e && e.code === "permission-denied") M.sinReglas = true; return d; }); }
    function cargar() {
        M.sinReglas = false;
        var mio = function (c) { return suave(lista(col(c).where("key_usuario", "==", M.yo)), []); };
        return Promise.all([
            suave(col("emb_config").doc("programa").get().then(function (d) { return d.exists ? d.data() : null; }), null),
            suave(col("emb_embajador").doc(M.yo).get().then(function (d) { return d.exists ? d.data() : null; }), null),
            col("ref_codigo").doc(M.yo).get().then(function (d) { return d.exists ? d.data() : null; }, function () { return null; }),
            mio("emb_prueba"), lista(col("ref_comision").where("key_trabajador", "==", M.yo)).catch(function () { return []; }), mio("emb_venta"), mio("emb_prospecto"), mio("emb_canje")
        ]).then(function (a) {
            M.cfgDoc = a[0]; M.cfg = E.config(a[0], PAIS); M.emb = a[1]; M.codigo = a[2]; M.pruebas = a[3]; M.comisiones = a[4]; M.ventas = a[5]; M.prospectos = a[6]; M.canjes = a[7];
        });
    }
    function cargarAdmin() {
        return Promise.all(["emb_embajador", "emb_prueba", "emb_venta", "emb_prospecto", "emb_canje"].map(function (c) { return suave(lista(col(c)), []); })
            .concat([lista(col("ref_comision")).catch(function () { return null; })])).then(function (a) {
            M.A = { embajadores: a[0], pruebas: a[1], ventas: a[2], prospectos: a[3], canjes: a[4], comisiones: a[5] };
        });
    }

    /* Achica la captura a JPEG de menos de ~600 KB para guardarla. */
    function achicar(archivo) {
        return new Promise(function (ok, mal) {
            if (!archivo || !/^image\//.test(archivo.type)) return mal(new Error("Elegí una imagen (captura de pantalla)."));
            var img = new Image(), url = URL.createObjectURL(archivo);
            img.onload = function () {
                var max = 1280, k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
                c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
                var q = 0.8, d = c.toDataURL("image/jpeg", q); while (d.length > 600000 && q > 0.3) { q -= 0.1; d = c.toDataURL("image/jpeg", q); }
                URL.revokeObjectURL(url); d.length > 680000 ? mal(new Error("La imagen es muy pesada. Recortala y probá de nuevo.")) : ok(d);
            };
            img.onerror = function () { URL.revokeObjectURL(url); mal(new Error("No se pudo leer la imagen.")); };
            img.src = url;
        });
    }
    function comp() { return E.compromiso(M.emb, M.cfg.plan, M.pruebas, hoy(), M.cfg.tolerancia); }
    function recargar(t) { return cargar().then(function () { msg(t || "", t ? "ok" : ""); pintar(); }); }
    function guardarYSeguir(p, t) { if (DEMO) { msg("Vista de ejemplo: acá no se guarda nada.", "warn"); return Promise.resolve(); } msg("Guardando…"); return p.then(function () { return recargar(t || "Guardado."); }, function (e) { msg(errTxt(e), "bad"); }); }

    /* ---------- embajador: contrato ---------- */
    function vistaContrato() {
        var w = el("section", { class: "op-card is-rojo" }, [el("h2", { text: M.emb ? "Tu contrato de embajador" : "Sumate como embajador de marca" })]);
        w.appendChild(el("pre", { class: "em-contrato", text: M.cfg.contrato }));
        if (M.emb) { w.appendChild(el("p", { class: "op-muted", text: "Firmado el " + fch(M.emb.contrato_fecha) + "/" + String(M.emb.contrato_fecha).slice(0, 4) + " por " + M.emb.nombre + "." })); return w; }
        if (!M.codigo) {
            w.appendChild(el("p", { class: "op-msg is-warn", text: "Primero creá tu código de referido, acá abajo. Después firmás el contrato." }));
            w.appendChild(vistaReferidos()); return w;
        }
        var ok = el("input", { type: "checkbox" }), ig = inp("text", "", { maxlength: "60", placeholder: "@tuusuario" }), tk = inp("text", "", { maxlength: "60", placeholder: "@tuusuario" });
        w.appendChild(el("div", { class: "op-grid" }, [campo("Tu Instagram", ig), campo("Tu TikTok (si tenés)", tk)]));
        w.appendChild(el("label", { class: "em-acepto" }, [ok, " Leí el contrato y me comprometo a cumplirlo. Firma: " + M.nombre + " · código " + M.codigo.codigo]));
        w.appendChild(el("div", { class: "op-acc" }, [boton("Firmar y empezar", function () {
            if (!ok.checked) { msg("Marcá que leíste y aceptás el contrato.", "warn"); return; }
            if (ig.value.trim().length < 2) { msg("Escribí tu usuario de Instagram: ahí se revisa lo que subís.", "warn"); return; }
            guardarYSeguir(col("emb_embajador").doc(M.yo).set({ key_usuario: M.yo, nombre: M.nombre, codigo: M.codigo.codigo, telefono: M.codigo.telefono || "", instagram: ig.value.trim(), tiktok: tk.value.trim(),
                estado: "activo", contrato_fecha: hoy(), contrato_v: M.cfg.contrato_v }), "Contrato firmado. Tu calendario empieza la semana que viene; esta semana podés ir subiendo.");
        }, "is-fuerte")]));
        return w;
    }

    /* ---------- embajador: mi semana ---------- */
    function vistaSemana() {
        var w = el("div", { class: "em-col" }), c = comp(), h = hoy(), sem = E.semanaDe(h), cal = E.calendario(M.cfg.plan, sem, M.pruebas, h);
        var txt = { al_dia: "Estás al día. Tu código genera comisión.", riesgo: "Te faltó contenido la semana pasada. Si esta semana tampoco cumplís, tu código queda en pausa.",
            pausa: "Tu código está en pausa: no genera comisión hasta que cumplas una semana completa.", suspendido: "Tu participación está suspendida. Hablá con Marketing.", baja: "Tu participación fue dada de baja." }[c.estado];
        w.appendChild(el("section", { class: "op-card" + (c.activo ? "" : " is-rojo") }, [el("div", { class: "op-acc" }, [el("h2", { text: "Tu compromiso" }), chip(E.ESTADOS[c.estado], TONO[c.estado])]), el("p", { text: txt }),
            el("div", { class: "op-kpis" }, [kpi("Esta semana", c.hechas + " de " + c.total, "piezas subidas", c.hechas === c.total ? "ok" : ""), kpi("Semanas cumplidas", c.cumplidas + " de " + c.semanas.length, "desde que firmaste"),
                kpi("Tu código", M.emb.codigo, c.activo ? "activo" : "en pausa", c.activo ? "ok" : "bad")])]));
        var sec = el("section", { class: "op-card" }, [el("h2", { text: "Calendario de la semana · " + fch(sem) + " al " + fch(E.mas(sem, 6)) }),
            el("p", { class: "op-muted", text: "Subí cada pieza a tus redes el día que toca y cargá acá la captura de pantalla como comprobante. Marketing la revisa." })]);
        cal.forEach(function (p) {
            var arch = el("input", { type: "file", accept: "image/*", class: "em-file" }), enlace = inp("url", p.prueba && p.prueba.enlace, { maxlength: "300", placeholder: "Link de la publicación (opcional)" });
            var puede = !p.prueba || p.prueba.estado !== "aprobada";
            var fila = el("div", { class: "em-pieza is-" + p.estado }, [
                el("div", { class: "em-dia" }, [el("b", { text: p.diaNombre }), el("span", { text: fch(p.fecha) })]),
                el("div", { class: "em-que" }, [el("b", { text: p.tipoNombre }), el("p", { text: p.consigna }), p.prueba && p.prueba.nota ? el("p", { class: "em-nota", text: "Marketing: " + p.prueba.nota }) : null,
                    puede ? el("div", { class: "em-subir" }, [arch, enlace, boton(p.prueba ? "Subir de nuevo" : "Subir captura", function () {
                        achicar(arch.files[0]).then(function (img) {
                            var ref = col("emb_prueba").doc(E.idPrueba(M.yo, sem, p.n)), d = { img: img, enlace: enlace.value.trim(), fecha_on: new Date().toISOString(), estado: "revision", nota: "" };
                            return guardarYSeguir(p.prueba ? ref.update(d) : ref.set(Object.assign({ key_usuario: M.yo, nombre: M.nombre, semana: sem, pieza: p.n, tipo: p.tipo }, d)), "Captura subida. Queda en revisión.");
                        }, function (e) { msg(e.message, "warn"); });
                    }, "is-rojo")]) : null]),
                el("div", { class: "em-est" }, [chip(ROT[p.estado], TONO[p.estado]), p.prueba && p.prueba.img ? el("img", { src: p.prueba.img, alt: "Captura subida", class: "em-mini" }) : null])
            ]);
            sec.appendChild(fila);
        });
        if (!cal.length) sec.appendChild(el("p", { class: "op-vacio", text: "Marketing todavía no cargó el calendario." }));
        w.appendChild(sec);
        if (c.semanas.length) w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Semanas anteriores" }),
            tabla(["Semana", "Resultado"], c.semanas.map(function (s) { return [fch(s.semana) + " al " + fch(E.mas(s.semana, 6)), chip(s.cumplio ? "Cumplida" : "No cumplida", s.cumplio ? "ok" : "bad")]; }))]));
        return w;
    }

    /* ---------- embajador: premios ---------- */
    function vistaPremios() {
        var w = el("div", { class: "em-col" }), v = E.ventas(M.comisiones, M.ventas), p = E.premios(M.cfg, v, M.canjes), c = comp();
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Tus premios" }),
            el("p", { class: "op-muted", text: "Tu presupuesto para premios es el " + String(M.cfg.pct_premios).replace(".", ",") + " % de todo lo que vendiste (planes cobrados con tu código y productos confirmados). Cuando alcanza para un premio, lo pedís acá." }),
            el("div", { class: "op-kpis" }, [kpi("Vendiste", plata(v.monto), v.cierres + " planes · " + v.ventasProductos + " ventas de productos"), kpi("Presupuesto ganado", plata(p.ganado), String(M.cfg.pct_premios).replace(".", ",") + " % de lo vendido"),
                kpi("Disponible", plata(p.disponible), p.usado ? "Ya canjeaste " + plata(p.usado) : "Todavía no canjeaste", p.disponible > 0 ? "ok" : ""),
                kpi("Próximo premio", p.siguiente ? p.siguiente.nombre : "Todos alcanzados", p.siguiente ? "Te falta vender " + plata(p.siguiente.faltaVender) + (p.siguiente.faltanVentas ? " (unas " + p.siguiente.faltanVentas + " ventas)" : "") : "")])]));
        var LIN = { blanca: "Línea blanca", negra: "Línea negra", viaje: "Viajes" }, sec = el("section", { class: "op-card" }, [el("h2", { text: "Escalera de premios" })]);
        ["blanca", "negra", "viaje"].forEach(function (l) {
            var it = p.lista.filter(function (x) { return x.linea === l; }); if (!it.length) return;
            sec.appendChild(el("h3", { class: "em-h3", text: LIN[l] }));
            it.forEach(function (x) {
                sec.appendChild(el("div", { class: "em-premio" + (x.alcanzado ? " is-ok" : "") }, [
                    el("div", {}, [el("b", { text: x.nombre }), el("small", { text: "Vale aprox. " + plata(x.precio) + " · se alcanza vendiendo " + plata(x.ventasNecesarias) })]),
                    el("div", { class: "em-barra" }, [el("i", { style: "width:" + x.avance + "%" })]),
                    x.alcanzado ? boton("Pedir", function () {
                        if (!c.activo) { msg("Con el código en pausa no se pueden pedir premios. Ponete al día con el contenido.", "warn"); return; }
                        if (!confirm("¿Pedir «" + x.nombre + "»? Se descuenta " + plata(x.precio) + " de tu presupuesto.")) return;
                        guardarYSeguir(col("emb_canje").add({ key_usuario: M.yo, nombre: M.nombre, premio: x.nombre, precio: x.precio, fecha_on: new Date().toISOString(), estado: "pedido" }), "Premio pedido. Dirección te avisa cuando esté para retirar.");
                    }, "is-rojo") : el("small", { class: "em-falta", text: "Faltan " + plata(x.faltaVender) })
                ]));
            });
        });
        sec.appendChild(el("p", { class: "op-muted", text: "Los valores son aproximados, tomados de tiendas del país; el modelo exacto se define al entregar." }));
        w.appendChild(sec);
        if (M.canjes.length) w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Tus pedidos de premio" }),
            tabla(["Fecha", "Premio", "Valor", "Estado"], M.canjes.map(function (x) { return [fch(x.fecha_on), x.premio, plata(x.precio), chip(x.estado === "entregado" ? "Entregado" : x.estado === "rechazado" ? "Rechazado" : "Pedido", x.estado === "entregado" ? "ok" : x.estado === "rechazado" ? "bad" : "warn")]; }))]));
        return w;
    }

    /* ---------- embajador: vender productos ---------- */
    function vistaProductos() {
        var w = el("div", { class: "em-col" }), pct = M.cfg.pct_productos;
        var sec = el("section", { class: "op-card" }, [el("h2", { text: "Vender productos" }),
            el("p", { class: "op-muted", text: "Proteínas, suplementos y lo demás de la tienda. Por cada venta confirmada ganás el " + String(pct).replace(".", ",") + " % y suma a tus premios. El cliente paga en la sede o por QR; vos anotás la venta acá y Administración la confirma contra la caja." })]);
        sec.appendChild(tabla(["Producto", "Precio", "Ganás"], M.cfg.catalogo.map(function (p) { return [p.nombre, plata(p.precio), plata(E.comisionProducto(p.precio, pct))]; }), "Administración todavía no cargó la lista de productos."));
        w.appendChild(sec);
        if (M.cfg.catalogo.length) {
            var s = el("select", {}, M.cfg.catalogo.map(function (p, i) { return el("option", { value: String(i), text: p.nombre + " · " + plata(p.precio) }); })), cant = inp("number", 1, { min: "1", max: "99", step: "1" }), cli = inp("text", "", { maxlength: "80" }), tel = inp("tel", "", { maxlength: "20" });
            w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Anotar una venta" }), el("div", { class: "op-grid" }, [campo("Producto", s, "is-ancho"), campo("Cantidad", cant), campo("Cliente", cli), campo("Celular del cliente", tel)]),
                el("div", { class: "op-acc" }, [boton("Anotar venta", function () {
                    var p = M.cfg.catalogo[+s.value], n = Math.round(Number(cant.value));
                    if (!p || !(n >= 1) || cli.value.trim().length < 3) { msg("Elegí el producto, la cantidad y escribí el nombre del cliente.", "warn"); return; }
                    if (!comp().activo) { msg("Con el código en pausa las ventas no generan comisión. Ponete al día con el contenido.", "warn"); return; }
                    var total = E.r2(p.precio * n);
                    guardarYSeguir(col("emb_venta").add({ key_usuario: M.yo, nombre: M.nombre, producto: p.nombre, cantidad: n, precio: p.precio, total: total, cliente: cli.value.trim(), telefono: tel.value.trim(), pct: pct,
                        comision: E.comisionProducto(total, pct), fecha_on: new Date().toISOString(), estado: "por_confirmar" }), "Venta anotada. Queda por confirmar.");
                }, "is-fuerte")])]));
        }
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Tus ventas de productos" }), tabla(["Fecha", "Producto", "Cliente", "Total", "Tu comisión", "Estado"], M.ventas.slice().sort(function (a, b) { return a.fecha_on < b.fecha_on ? 1 : -1; }).map(function (v) {
            return [fch(v.fecha_on), v.cantidad + " × " + v.producto, v.cliente, plata(v.total), plata(v.comision), chip(v.estado === "confirmada" ? "Confirmada" : v.estado === "rechazada" ? "Rechazada" : "Por confirmar", v.estado === "confirmada" ? "ok" : v.estado === "rechazada" ? "bad" : "warn")];
        }), "Todavía no anotaste ventas.")]));
        return w;
    }

    /* ---------- embajador: vender franquicias ---------- */
    var EST_P = { nuevo: "Nuevo", contactado: "Contactado", reunion: "En reunión", firmado: "Firmó", descartado: "Descartado" };
    function vistaFranquicia() {
        var w = el("div", { class: "em-col" }), com = E.comisionFranquicia(M.cfg);
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Paquete franquiciado: vender una franquicia" }),
            el("div", { class: "op-kpis" }, [kpi("Tu ganancia por franquicia vendida", plata(com), M.cfg.ganancia_franquicia > 0 ? "monto fijo, cuando firma y paga" : String(M.cfg.pct_franquicia).replace(".", ",") + " % de la cuota, cuando firma y paga", "ok")]),
            M.admin ? el("p", { class: "op-muted" }, ["Dirección: el modelo completo de la franquicia está en el módulo ", el("a", { href: "franquicias.html" + (PY ? "?pais=paraguay" : ""), text: "Franquicias" }), ". Lo que ve cada embajador es solo este texto y el link al material de venta."]) : null,
            el("h3", { class: "em-h3", text: "Cómo se vende" }), el("pre", { class: "em-contrato", text: M.cfg.kit }),
            M.cfg.kit_link ? el("a", { class: "op-btn", href: M.cfg.kit_link, target: "_blank", rel: "noopener", text: "Abrir el material de venta" }) : el("p", { class: "op-muted", text: "Dirección todavía no cargó el link al material (presentación y números)." })]));
        var n = inp("text", "", { maxlength: "80" }), t = inp("tel", "", { maxlength: "20" }), ci = inp("text", "", { maxlength: "60" }), no = inp("text", "", { maxlength: "300" });
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Registrar un interesado" }), el("p", { class: "op-muted", text: "Registralo antes de la reunión: así queda a tu nombre. Dirección lo contacta y lleva la negociación." }),
            el("div", { class: "op-grid" }, [campo("Nombre", n), campo("Celular", t), campo("Ciudad", ci), campo("Qué busca o cuánto quiere invertir", no, "is-todo")]),
            el("div", { class: "op-acc" }, [boton("Registrar interesado", function () {
                if (n.value.trim().length < 3 || t.value.replace(/\D/g, "").length < 7) { msg("Escribí el nombre y el celular del interesado.", "warn"); return; }
                guardarYSeguir(col("emb_prospecto").add({ key_usuario: M.yo, nombre: M.nombre, prospecto: n.value.trim(), telefono: t.value.trim(), ciudad: ci.value.trim(), nota: no.value.trim(), fecha_on: new Date().toISOString(), estado: "nuevo" }), "Interesado registrado.");
            }, "is-fuerte")])]));
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Tus interesados" }), tabla(["Fecha", "Interesado", "Ciudad", "Estado", "Comisión"], M.prospectos.slice().sort(function (a, b) { return a.fecha_on < b.fecha_on ? 1 : -1; }).map(function (p) {
            return [fch(p.fecha_on), p.prospecto, p.ciudad || "—", chip(EST_P[p.estado] || p.estado, p.estado === "firmado" ? "ok" : p.estado === "descartado" ? "bad" : "warn"), p.estado === "firmado" ? plata(p.comision != null ? p.comision : com) : "—"];
        }), "Todavía no registraste interesados.")]));
        return w;
    }

    /* ---------- Dirección / Administración / Marketing ---------- */
    function act(c, id, datos, t) { return guardarYSeguirAdmin(col(c).doc(id).update(datos), t); }
    function guardarYSeguirAdmin(p, t) { msg("Guardando…"); return p.then(function () { return Promise.all([cargar(), cargarAdmin()]); }).then(function () { msg(t || "Guardado.", "ok"); pintar(); }, function (e) { msg(errTxt(e), "bad"); }); }
    function vistaRevisar() {
        var w = el("div", { class: "em-col" }), A = M.A, pend = A.pruebas.filter(function (p) { return p.estado === "revision"; }).sort(function (a, b) { return a.fecha_on < b.fecha_on ? -1 : 1; });
        var sec = el("section", { class: "op-card" }, [el("h2", { text: "Capturas por revisar · " + pend.length }), el("p", { class: "op-muted", text: "Mirá que la captura sea de la pieza que tocaba y que esté publicada. Si no sirve, rechazala con el motivo: el embajador la vuelve a subir." })]);
        if (!pend.length) sec.appendChild(el("p", { class: "op-vacio", text: "No hay capturas esperando." }));
        var grilla = el("div", { class: "em-grilla" });
        pend.forEach(function (p) {
            var nota = inp("text", "", { maxlength: "200", placeholder: "Motivo si se rechaza" }), pl = M.cfg.plan[p.pieza] || {};
            var rev = function (estado) { if (estado === "rechazada" && nota.value.trim().length < 3) { msg("Escribí el motivo del rechazo.", "warn"); return; }
                act("emb_prueba", p.id, { estado: estado, nota: nota.value.trim(), revisado_por: M.yo, revisado_nombre: M.nombre, fecha_revision: new Date().toISOString() }, estado === "aprobada" ? "Aprobada." : "Rechazada."); };
            grilla.appendChild(el("div", { class: "em-rev" }, [el("a", { href: p.img, target: "_blank", rel: "noopener" }, [el("img", { src: p.img, alt: "Captura de " + p.nombre })]),
                el("b", { text: p.nombre }), el("small", { text: (E.TIPOS[p.tipo] || p.tipo) + " · semana del " + fch(p.semana) + (pl.dia ? " · " + E.DIAS[pl.dia - 1] : "") }),
                p.enlace ? el("a", { href: p.enlace, target: "_blank", rel: "noopener", text: "Ver publicación" }) : null, nota,
                el("div", { class: "op-acc" }, [boton("Aprobar", function () { rev("aprobada"); }, "is-fuerte"), boton("Rechazar", function () { rev("rechazada"); })])]));
        });
        sec.appendChild(grilla); w.appendChild(sec);
        return w;
    }
    function vistaEquipo() {
        var w = el("div", { class: "em-col" }), A = M.A, t = E.tablero(A.embajadores, A.pruebas, M.cfg.plan, hoy(), M.cfg.tolerancia), porEmb = {};
        A.embajadores.forEach(function (e) { porEmb[e.key_usuario] = e; });
        var n = function (est) { return t.filter(function (x) { return x.estado === est; }).length; };
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Embajadores" }), el("div", { class: "op-kpis" }, [kpi("Con contrato", String(t.length)), kpi("Al día", String(n("al_dia")), "", "ok"), kpi("En riesgo", String(n("riesgo")), "faltaron una semana", n("riesgo") ? "warn" : ""),
            kpi("Código en pausa", String(n("pausa") + n("suspendido")), "no generan comisión", n("pausa") + n("suspendido") ? "bad" : "")]),
            tabla(["Embajador", "Código", "Redes", "Estado", "Esta semana", "Semanas cumplidas", ""], t.map(function (x) {
                var e = porEmb[x.key_usuario] || {};
                return [x.nombre, x.codigo, (e.instagram || "") + (e.tiktok ? " · " + e.tiktok : ""), chip(E.ESTADOS[x.estado], TONO[x.estado]), x.hechas + " de " + x.total, x.cumplidas + " de " + x.semanas,
                    e.estado === "suspendido" ? boton("Reactivar", function () { act("emb_embajador", x.key_usuario, { estado: "activo", fecha_edicion: new Date().toISOString() }, "Reactivado."); })
                        : boton("Suspender", function () { if (confirm("¿Suspender a " + x.nombre + "? Su código deja de generar comisión hasta que lo reactives.")) act("emb_embajador", x.key_usuario, { estado: "suspendido", fecha_edicion: new Date().toISOString() }, "Suspendido."); })];
            }), "Todavía nadie firmó el contrato."),
            el("p", { class: "op-muted", text: "Al liquidar comisiones en «Comisiones y referidos», no pagues las de quien figure en pausa o suspendido: el código no genera comisión mientras no cumple." })]));
        var vp = A.ventas.filter(function (v) { return v.estado === "por_confirmar"; });
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Ventas de productos por confirmar · " + vp.length }), tabla(["Fecha", "Embajador", "Producto", "Cliente", "Total", "Comisión", ""], vp.map(function (v) {
            return [fch(v.fecha_on), v.nombre, v.cantidad + " × " + v.producto, v.cliente + (v.telefono ? " · " + v.telefono : ""), plata(v.total), plata(v.comision),
                el("div", { class: "op-acc" }, [boton("Confirmar", function () { act("emb_venta", v.id, { estado: "confirmada", confirmado_por: M.yo, fecha_confirmacion: new Date().toISOString() }, "Venta confirmada."); }, "is-fuerte"),
                    boton("Rechazar", function () { if (confirm("¿Rechazar esta venta?")) act("emb_venta", v.id, { estado: "rechazada", confirmado_por: M.yo, fecha_confirmacion: new Date().toISOString() }, "Venta rechazada."); })])];
        }), "No hay ventas esperando. Confirmá solo las que estén cobradas en caja.")]));
        var com = E.comisionFranquicia(M.cfg);
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Interesados en franquicia" }), tabla(["Fecha", "Interesado", "Celular", "Ciudad", "Lo trajo", "Nota", "Estado"], A.prospectos.slice().sort(function (a, b) { return a.fecha_on < b.fecha_on ? 1 : -1; }).map(function (p) {
            var s = el("select", {}, Object.keys(EST_P).map(function (k) { return el("option", { value: k, text: EST_P[k] }); })); s.value = p.estado;
            s.onchange = function () { var d = { estado: s.value, fecha_edicion: new Date().toISOString() }; if (s.value === "firmado") d.comision = com; act("emb_prospecto", p.id, d, "Guardado."); };
            return [fch(p.fecha_on), p.prospecto, p.telefono, p.ciudad || "—", p.nombre, p.nota || "", s];
        }), "Todavía no hay interesados.")]));
        var cj = A.canjes.filter(function (c) { return c.estado === "pedido"; });
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Premios pedidos · " + cj.length }), tabla(["Fecha", "Embajador", "Premio", "Valor", "Presupuesto", ""], cj.map(function (c) {
            var de = function (l) { return l.filter(function (x) { return x.key_usuario === c.key_usuario || x.key_trabajador === c.key_usuario; }); };
            var pr = A.comisiones ? E.premios(M.cfg, E.ventas(de(A.comisiones), de(A.ventas)), de(A.canjes)) : null;
            return [fch(c.fecha_on), c.nombre, c.premio, plata(c.precio), pr ? chip(pr.disponible >= 0 ? "Le alcanza" : "No le alcanza: faltan " + plata(-pr.disponible), pr.disponible >= 0 ? "ok" : "bad") : "Revisalo en Mis referidos", el("div", { class: "op-acc" }, [boton("Entregado", function () { act("emb_canje", c.id, { estado: "entregado", fecha_entrega: new Date().toISOString(), entregado_por: M.yo }, "Marcado como entregado."); }, "is-fuerte"),
                boton("Rechazar", function () { if (confirm("¿Rechazar este pedido? Le vuelve el presupuesto.")) act("emb_canje", c.id, { estado: "rechazado", fecha_entrega: new Date().toISOString(), entregado_por: M.yo }, "Pedido rechazado."); })])];
        }), "No hay premios pedidos.")]));
        return w;
    }
    function vistaConfig() {
        var w = el("div", { class: "em-col" }), c = M.cfg;
        var contrato = el("textarea", { rows: "12", maxlength: "6000" }); contrato.value = c.contrato;
        var kit = el("textarea", { rows: "8", maxlength: "6000" }); kit.value = c.kit;
        var kitLink = inp("url", c.kit_link, { maxlength: "300", placeholder: "https://…" });
        var nums = {}, n = function (k, rot, paso) { nums[k] = inp("number", c[k], { min: "0", step: paso || "1" }); return campo(rot, nums[k]); };
        var plan = el("textarea", { rows: "6" }); plan.value = c.plan.map(function (p) { return p.dia + " | " + p.tipo + " | " + p.consigna; }).join("\n");
        var premios = el("textarea", { rows: "10" }); premios.value = c.premios.map(function (p) { return p.nombre + " | " + p.linea + " | " + p.precio; }).join("\n");
        var metas = el("textarea", { rows: "5" }); metas.value = c.metas.map(function (m) { return m.nombre + " | " + m.monto; }).join("\n");
        var catalogo = el("textarea", { rows: "8" }); catalogo.value = c.catalogo.map(function (p) { return p.nombre + " | " + p.precio; }).join("\n");
        function lineas(t) { return String(t.value).split("\n").map(function (l) { return l.split("|").map(function (x) { return x.trim(); }); }).filter(function (a) { return a[0]; }); }
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Reglas del programa" }), el("div", { class: "op-grid" }, [
            n("tolerancia", "Semanas seguidas sin cumplir que se perdonan"), n("pct_premios", "Presupuesto de premios (% de lo vendido)", "0.5"), n("pct_productos", "Comisión por productos (%)", "0.5"),
            n("pct_franquicia", "Comisión por franquicia (% de la cuota, si no hay monto fijo)", "0.5"), n("cuota_franquicia", "Cuota de entrada de la franquicia (USD)", "500"),
            n("ganancia_franquicia", "Ganancia fija por franquicia vendida (" + MON + "; 0 = usar el %)", "1000")])]));
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Metas por acumulado vendido" }), el("p", { class: "op-muted", text: "Una meta por renglón: premio | monto acumulado en " + MON + " (planes y productos vendidos). Al llegar, el embajador gana ese premio." }), metas]));
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Calendario de la semana" }), el("p", { class: "op-muted", text: "Una pieza por renglón: día (1 = lunes … 7 = domingo) | tipo (historia, reel, post, estado) | consigna." }), plan]));
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Premios" }), el("p", { class: "op-muted", text: "Un premio por renglón: nombre | línea (blanca, negra, viaje) | valor en " + MON + ". Los valores cargados son aproximados de tiendas del país: revisalos antes de comprar." }), premios]));
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Productos que pueden vender" }), el("p", { class: "op-muted", text: "Un producto por renglón: nombre | precio de venta en " + MON + ". Solo el precio al público." }), catalogo]));
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Paquete franquiciado: material para vender" }), kit, campo("Link al material (presentación, números)", kitLink)]));
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Contrato" }), el("p", { class: "op-muted", text: "Si lo cambiás, vale para quienes firmen desde ahora." }), contrato]));
        w.appendChild(el("div", { class: "op-acc" }, [boton("Guardar configuración", function () {
            var d = { contrato: contrato.value.trim(), contrato_v: (c.contrato_v || 1) + (contrato.value.trim() !== c.contrato ? 1 : 0), kit: kit.value.trim(), kit_link: kitLink.value.trim(),
                plan: lineas(plan).map(function (a) { return { dia: Math.round(Number(a[0])), tipo: (a[1] || "historia").toLowerCase(), consigna: a[2] || "" }; }).filter(function (p) { return p.dia >= 1 && p.dia <= 7; }),
                premios: lineas(premios).map(function (a) { return { nombre: a[0], linea: (a[1] || "blanca").toLowerCase(), precio: Number(String(a[2] || "").replace(/\./g, "").replace(",", ".")) }; }).filter(function (p) { return p.precio > 0; }),
                metas: lineas(metas).map(function (a) { return { nombre: a[0], monto: Number(String(a[1] || "").replace(/\./g, "").replace(",", ".")) }; }).filter(function (m) { return m.monto > 0; }),
                catalogo: lineas(catalogo).map(function (a) { return { nombre: a[0], precio: Number(String(a[1] || "").replace(/\./g, "").replace(",", ".")) }; }).filter(function (p) { return p.precio > 0; }),
                fecha_mod: new Date().toISOString(), por: M.nombre };
            Object.keys(nums).forEach(function (k) { var v = Number(nums[k].value); if (isFinite(v) && v >= 0) d[k] = v; });
            if (!d.plan.length) { msg("El calendario tiene que tener al menos una pieza.", "warn"); return; }
            guardarYSeguirAdmin(col("emb_config").doc("programa").set(d, { merge: true }), "Configuración guardada.");
        }, "is-fuerte")]));
        return w;
    }


    /* ---------- entrenador: mi nivel y cuánto gano ---------- */
    /* Es entrenador si está en el diamante como tal, o si su rol del ERP trae «Mi entrenamiento». */
    function cargarNivel() {
        return Promise.all([col("car_persona").where("uid", "==", M.yo).get().then(function (q) { return q.docs.map(function (x) { return Object.assign({ id: x.id }, x.data()); }).filter(function (p) { return p.activo !== false; })[0] || null; }),
            col("car_cfg").doc("general").get().then(function (x) { return x.exists ? x.data() : null; })]).then(function (a) {
            var cl = (CMFB.estado && CMFB.estado.claims) || {}, rol = ((PY ? cl.tableros_py : cl.tableros) || []).indexOf("mi_entrenamiento") >= 0;
            M.nivel = a[0] ? (window.CARRERA.tipoPersona(a[0]) === "entrenador" ? { persona: a[0], cfg: a[1] } : null) : rol && !M.admin ? { persona: null, cfg: a[1] } : null;
        }).catch(function () { M.nivel = null; });
    }
    function vistaNivel() {
        var suf = PY ? "?pais=paraguay" : "", ir = function (v) { return function () { M.vista = v; msg(""); pintar(); }; };
        return NIVEL_ENT.armar({ persona: M.nivel.persona, cfg: M.nivel.cfg, embajador: M.emb ? E.historial(M.comisiones, M.ventas, M.prospectos, M.cfg, hoy()).esteMes : 0,
            sinDatos: PY ? "En Paraguay la asistencia por entrenador todavía no está en el ERP: por ahora se mide con méritos y capacitación." : "",
            enlaces: [M.emb ? { texto: "Mis ganancias con mi código", alTocar: ir("ganancias") } : { texto: "Sumarme como embajador", alTocar: ir("contrato") }, { texto: "Premios del trabajador del mes", href: "entrenador.html" + suf + "#premios" }, { texto: "Mi clase de hoy", href: "entrenador.html" + suf }] });
    }

    /* ---------- embajador: mis ganancias, metas y «cómo ganás plata» ---------- */
    var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    function mesTxt(k) { return MESES[+k.slice(5, 7) - 1] + " " + k.slice(0, 4); }
    function vistaGanancias(abrirReferidos) {
        var w = el("div", { class: "em-col" }), h = E.historial(M.comisiones, M.ventas, M.prospectos, M.cfg, hoy()), v = E.ventas(M.comisiones, M.ventas), mt = E.metas(M.cfg, v.monto);
        var dif = h.esteMes - h.mesAnterior, racha = 0, ym = hoy().slice(0, 7), tiene = {}; h.meses.forEach(function (x) { if (x.total > 0) tiene[x.mes] = 1; });
        if (!tiene[ym]) ym = E.mas(ym + "-01", -1).slice(0, 7);
        while (tiene[ym] && racha < 60) { racha++; ym = E.mas(ym + "-01", -1).slice(0, 7); }
        var sig = mt.siguiente, tk = v.cantidad ? v.monto / v.cantidad : 0, hacia = sig && tk > 0 ? Math.ceil(sig.falta / tk) : null;
        w.appendChild(el("section", { class: "op-card em-hero" }, [el("span", { class: "em-hero-t", text: "ESTE MES GANASTE" }), el("b", { class: "em-hero-n", text: plata(h.esteMes) }),
            el("span", { class: "em-hero-s", text: h.mesAnterior ? (dif >= 0 ? "▲ " + plata(dif) + " más que el mes pasado" : "Te faltan " + plata(-dif) + " para igualar el mes pasado") : "¡Tu primer mes! Cada venta con tu código suma acá." }),
            racha > 1 ? el("span", { class: "em-hero-r", text: "🔥 " + racha + " meses seguidos ganando" }) : null,
            sig ? el("div", { class: "em-hero-m" }, [el("span", { text: "Próxima meta: " + sig.nombre + (hacia ? " · a unas " + hacia + (hacia === 1 ? " venta" : " ventas") + " de lograrla" : "") }), el("div", { class: "em-barra" }, [el("i", { style: "width:" + sig.avance + "%" })]), el("small", { text: "Llevás " + sig.avance + " %: te faltan " + plata(sig.falta) })]) : null]));
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Tus ganancias" }),
            el("div", { class: "op-kpis" }, [kpi("Este mes", plata(h.esteMes), h.mesAnterior ? (dif >= 0 ? "▲ " : "▼ ") + plata(Math.abs(dif)) + " contra el mes pasado" : "Tu primer mes suma desde ya", dif >= 0 ? "ok" : ""),
                kpi("Ganado en total", plata(h.total), h.meses.length + (h.meses.length === 1 ? " mes" : " meses") + " con ganancias"),
                kpi("Tu mejor mes", h.mejor ? plata(h.mejor.total) : "—", h.mejor ? mesTxt(h.mejor.mes) : "Todavía no hay"), kpi("Promedio por mes", plata(h.promedio), "")])]));
        // metas
        var sec = el("section", { class: "op-card" }, [el("h2", { text: "Tus metas" }), el("p", { class: "op-muted", text: "Vendiste " + plata(mt.acumulado) + " en total (planes y productos). Cada meta que alcanzás es un premio." })]);
        mt.lista.forEach(function (m) {
            sec.appendChild(el("div", { class: "em-premio" + (m.alcanzada ? " is-ok" : "") }, [el("div", {}, [el("b", { text: m.nombre }), el("small", { text: "al llegar a " + plata(m.monto) + " vendidos" })]),
                el("div", { class: "em-barra" }, [el("i", { style: "width:" + m.avance + "%" })]),
                el("span", { class: "em-falta", text: m.alcanzada ? "¡Ganado! 🎉" : "Faltan " + plata(m.falta) })]));
        });
        if (mt.siguiente) sec.appendChild(el("p", { class: "op-muted", text: "Tu próxima meta: " + mt.siguiente.nombre + ". Te faltan " + plata(mt.siguiente.falta) + "." }));
        else if (mt.lista.length) sec.appendChild(el("p", { class: "op-msg is-ok", text: "¡Alcanzaste todas las metas! Dirección te va a contactar para tus premios." }));
        w.appendChild(sec);
        // histórico
        var max = h.meses.reduce(function (a, x) { return Math.max(a, x.total); }, 1), ult = h.meses.slice(0, 12).reverse();
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Mes por mes" }),
            ult.length ? el("div", { class: "em-gr" }, ult.map(function (x) { return el("div", { class: "em-gr-c", title: mesTxt(x.mes) + ": " + plata(x.total) }, [el("i", { style: "height:" + Math.max(3, Math.round(x.total / max * 100)) + "%" }), el("span", { text: x.mes.slice(5) + "/" + x.mes.slice(2, 4) })]); })) : null,
            tabla(["Mes", "Planes", "Productos", "Franquicias", "Ganaste", "Vendiste"], h.meses.map(function (x) { return [mesTxt(x.mes), plata(x.planes), plata(x.productos), plata(x.franquicias), plata(x.total), plata(x.vendido)]; }), "Todavía no tenés ganancias. Compartí tu QR: cada venta con tu código aparece acá.")]));
        // franquicia
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Ganá más: vendé una franquicia" }), el("p", { class: "op-muted", text: "Por cada franquicia que cierre alguien que vos traigas, ganás " + plata(E.comisionFranquicia(M.cfg)) + "." }), boton("Ver cómo se vende", function () { M.vista = "franquicia"; pintar(); }, "is-fuerte")]));
        // mis referidos: escondido, se abre a pedido
        var d = el("details", { class: "em-ref" }, [el("summary", { text: "Cómo ganás plata con tus referidos: tu código, tu link y quién se anotó" }), vistaReferidos()]);
        if (abrirReferidos) d.open = true; w.appendChild(d);
        return w;
    }

    /* ---------- embajador: mi foto con mi QR (para Instagram y demás redes) ---------- */
    var FORMATOS = [["post", "Publicación de Instagram (4:5)", 1080, 1350], ["historia", "Historia o estado (9:16)", 1080, 1920], ["cuadrado", "Cuadrado (1:1)", 1080, 1080]];
    function cargarImg(src) { return new Promise(function (ok, mal) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = mal; i.src = src; }); }
    function vistaFoto() {
        var w = el("div", { class: "em-col" });
        if (!M.codigo || !window.qrcode) { w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Mi foto con mi QR" }), el("p", { class: "op-muted", text: !M.codigo ? "Todavía no tenés código de referido. Abrí «Mis ganancias» → «Cómo ganás plata con tus referidos» para generarlo." : "No se pudo cargar el generador de QR. Probá de nuevo con internet." })])); return w; }
        var cod = M.codigo.codigo, link = "https://calisteniabolivia-srl.github.io/r/?c=" + encodeURIComponent(cod) + (PY ? "&p=py" : "");
        var fmt = el("select", {}, FORMATOS.map(function (f, i) { return el("option", { value: String(i), text: f[1] }); })), nom = inp("text", M.nombre, { maxlength: "40" }), zoom = inp("range", 100, { min: "100", max: "300", step: "5" }), mx = inp("range", 50, { min: "0", max: "100" }), my = inp("range", 40, { min: "0", max: "100" });
        var arch = el("input", { type: "file", accept: "image/*" }), cv = el("canvas", { class: "em-lienzo" }), foto = null, logo = null;
        function pintarLienzo() {
            var f = FORMATOS[+fmt.value], W = f[2], H = f[3], g = cv.getContext("2d"); cv.width = W; cv.height = H;
            g.fillStyle = "#0B0B0C"; g.fillRect(0, 0, W, H);
            var m = 54, top = 150, band = f[0] === "historia" ? 430 : 330, x0 = m, y0 = top, aw = W - 2 * m, ah = H - top - band - 28;
            // foto (cubre el recuadro; zoom y posición ajustables)
            g.save(); g.beginPath(); g.rect(x0, y0, aw, ah); g.clip();
            if (foto) { var sc = Math.max(aw / foto.width, ah / foto.height) * (zoom.value / 100), dw = foto.width * sc, dh = foto.height * sc; g.drawImage(foto, x0 - (dw - aw) * (mx.value / 100), y0 - (dh - ah) * (my.value / 100), dw, dh); }
            else { g.fillStyle = "#17181B"; g.fillRect(x0, y0, aw, ah); g.fillStyle = "#6A6F77"; g.font = "600 34px Helvetica, Arial, sans-serif"; g.textAlign = "center"; g.fillText("Elegí tu foto", W / 2, y0 + ah / 2); }
            var gr = g.createLinearGradient(0, y0 + ah * 0.6, 0, y0 + ah); gr.addColorStop(0, "rgba(11,11,12,0)"); gr.addColorStop(1, "rgba(11,11,12,.55)"); g.fillStyle = gr; g.fillRect(x0, y0, aw, ah); g.restore();
            // marco fino
            g.strokeStyle = "#F2F2F2"; g.lineWidth = 3; g.strokeRect(x0 - 14, y0 - 14, aw + 28, ah + 28); g.strokeStyle = "#E30613"; g.lineWidth = 2; g.strokeRect(x0 - 26, y0 - 26, aw + 52, ah + 52);
            // logo
            g.textAlign = "center";
            if (logo) { var lh = 70, lw = logo.width * lh / logo.height; g.drawImage(logo, (W - lw) / 2, 36, lw, lh); } else { g.fillStyle = "#fff"; g.font = "800 40px Helvetica, Arial, sans-serif"; g.fillText("CALISTENIA COMPANY", W / 2, 90); }
            // franja inferior con nombre y QR
            var by = y0 + ah + 56, qs = f[0] === "historia" ? 300 : 220, qx = W - m - qs - 12;
            g.textAlign = "left"; g.fillStyle = "#E30613"; g.fillRect(m, by + 6, 46, 5);
            g.fillStyle = "#9AA0A8"; g.font = "600 26px Helvetica, Arial, sans-serif"; g.fillText("EMBAJADOR" + (/a\s*$/i.test(String(nom.value).split(" ")[0]) ? "A" : "") + " DE MARCA", m, by + 46);
            g.fillStyle = "#FFFFFF"; var nm = String(nom.value || "Tu nombre").toUpperCase(), fs = 58; g.font = "800 " + fs + "px Helvetica, Arial, sans-serif"; while (g.measureText(nm).width > qx - m - 30 && fs > 28) { fs -= 2; g.font = "800 " + fs + "px Helvetica, Arial, sans-serif"; }
            g.fillText(nm, m, by + 46 + fs + 8);
            g.fillStyle = "#C9CDD3"; g.font = "500 28px Helvetica, Arial, sans-serif"; g.fillText("Entrená conmigo y tené tu descuento", m, by + 46 + fs + 56);
            g.fillStyle = "#FFFFFF"; g.font = "700 30px Helvetica, Arial, sans-serif"; g.fillText("Código: " + String(cod).replace(/-CAL$/, ""), m, by + 46 + fs + 104);
            // QR sobre fondo blanco
            var q = qrcode(0, "M"); q.addData(link); q.make(); var n = q.getModuleCount(), pad = 14, cs = Math.floor((qs - pad * 2) / n), tam = cs * n + pad * 2;
            g.fillStyle = "#FFFFFF"; g.fillRect(qx, by, tam, tam); g.fillStyle = "#0B0B0C";
            for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) g.fillRect(qx + pad + c * cs, by + pad + r * cs, cs, cs);
            g.fillStyle = "#9AA0A8"; g.font = "600 22px Helvetica, Arial, sans-serif"; g.textAlign = "center"; g.fillText("ESCANEÁ MI QR", qx + tam / 2, by + tam + 34);
        }
        [fmt, nom, zoom, mx, my].forEach(function (e) { e.addEventListener("input", pintarLienzo); });
        arch.addEventListener("change", function () { var f = arch.files[0]; if (!f) return; var u = URL.createObjectURL(f); cargarImg(u).then(function (i) { foto = i; pintarLienzo(); }, function () { msg("No se pudo leer esa foto.", "warn"); }); });
        cargarImg("../images/calistenia-logo.webp").then(function (i) { logo = i; pintarLienzo(); }, function () {});
        var texto = "Entrená calistenia conmigo en Calistenia Company 💪 Escaneá mi QR o entrá a " + link + " y anotate con mi código " + String(cod).replace(/-CAL$/, "") + " para tener tu descuento.";
        w.appendChild(el("section", { class: "op-card" }, [el("h2", { text: "Mi foto con mi QR" }), el("p", { class: "op-muted", text: "Subí tu foto y se arma sola con el marco de Calistenia Company y tu QR de referido. Bajala y subila a tu Instagram, tus historias o tu estado de WhatsApp. La foto no se sube a ningún lado: se arma en tu celular." }),
            el("div", { class: "op-grid" }, [campo("Tu foto", arch, "is-ancho"), campo("Formato", fmt), campo("Tu nombre", nom), campo("Zoom", zoom), campo("Mover a los lados", mx), campo("Mover arriba y abajo", my)]),
            el("div", { class: "em-lienzo-caja" }, [cv]),
            el("div", { class: "op-acc" }, [boton("Bajar imagen", function () { var a = document.createElement("a"); a.href = cv.toDataURL("image/png"); a.download = "calistenia-" + FORMATOS[+fmt.value][0] + "-" + String(cod).replace(/-CAL$/, "") + ".png"; a.click(); }, "is-fuerte"),
                boton("Copiar texto para la publicación", function () { if (navigator.clipboard) navigator.clipboard.writeText(texto).then(function () { msg("Texto copiado: pegalo en tu publicación.", "ok"); }); else msg(texto); })]),
            el("p", { class: "op-muted", text: "Texto sugerido: " + texto })]));
        pintarLienzo(); return w;
    }

    /* ---------- armado ---------- */
    /* «Mis referidos» vive acá adentro: la misma página, incrustada (misma sesión del ERP, mismo país) */
    function vistaReferidos() {
        if (DEMO) return el("p", { class: "op-muted", text: "Acá el embajador ve su código, su link, su QR y quién se anotó con su código (en la vista de ejemplo no se muestra)." });
        var w = el("div", { class: "em-col" }), f = el("iframe", { src: "referidos.html?embed=1" + (PY ? "&pais=paraguay" : ""), title: "Referidos", style: "width:100%;min-height:720px;border:0;background:transparent", loading: "lazy" });
        var ajustar = function () { try { var d = f.contentDocument; if (d && d.body) f.style.height = Math.max(720, d.documentElement.scrollHeight + 8) + "px"; } catch (x) {} };
        f.addEventListener("load", function () { ajustar(); var n = 0, t = setInterval(function () { ajustar(); if (!document.body.contains(f) || ++n > 600) clearInterval(t); }, 700); });
        w.appendChild(f); return w;
    }
    function tabs() {
        var t = $("em-tabs"); t.textContent = "";
        var mias = M.emb ? [["ganancias", "Mis ganancias"], ["semana", "Mi semana"], ["foto", "Mi foto con QR"], ["productos", "Vender productos"], ["franquicia", "Vender franquicias"], ["contrato", "Contrato"]] : [["contrato", "Contrato"]];
        if (M.nivel) mias.unshift(["nivel", "Mi nivel y cuánto gano"]);
        var adm = M.admin ? [["revisar", "Revisar capturas", M.A ? M.A.pruebas.filter(function (p) { return p.estado === "revision"; }).length : 0], ["equipo", "Embajadores"], ["admref", "Comisiones y referidos"], ["config", "Configuración"]] : [];
        mias.concat(adm).forEach(function (x) {
            var b = el("button", { type: "button", role: "tab", class: M.vista === x[0] ? "is-on" : "", "aria-selected": M.vista === x[0] ? "true" : "false" }, [x[1], x[2] ? el("b", { text: String(x[2]) }) : null]);
            b.onclick = function () { M.vista = x[0]; msg(""); pintar(); }; t.appendChild(b);
        });
    }
    function pintar() {
        if (!M.emb && ["ganancias", "semana", "foto", "premios", "productos", "franquicia"].indexOf(M.vista) >= 0) M.vista = "contrato";
        tabs(); var v = $("em-vista"); v.textContent = "";
        if (M.sinReglas) v.appendChild(el("p", { class: "op-msg is-warn", text: "Este módulo todavía no está habilitado para guardar datos (falta publicar las reglas del sistema). Se puede recorrer, pero no guarda." }));
        if (M.vista === "nivel" && !M.nivel) M.vista = M.emb ? "ganancias" : "contrato";
        v.appendChild(M.vista === "nivel" ? vistaNivel() : M.vista === "admref" ? vistaReferidos() : M.vista === "referidos" ? vistaGanancias(true) : M.vista === "ganancias" ? vistaGanancias(false) : M.vista === "foto" ? vistaFoto() : M.vista === "premios" ? vistaPremios() : M.vista === "productos" ? vistaProductos() : M.vista === "franquicia" ? vistaFranquicia() : M.vista === "revisar" ? vistaRevisar() : M.vista === "equipo" ? vistaEquipo()
            : M.vista === "config" ? vistaConfig() : M.vista === "semana" ? vistaSemana() : vistaContrato());
    }

    if (PY) $("em-eyebrow").textContent = "Calistenia Company · Paraguay · Embajadores de marca";
    var qn = $("cm-quien"); if (qn && window.CM_USUARIO) qn.textContent = "Hola, " + window.CM_USUARIO.nombre;
    $("cm-salir").onclick = function () { if (window.CM) CM.cerrarSesion(); if (window.CMFB) CMFB.salir(); try { localStorage.removeItem("cb_centro_mando"); } catch (e) {} location.href = "./"; };
    if (DEMO) {
        $("em-eyebrow").textContent = "VISTA DE EJEMPLO · así ve su panel un embajador (datos inventados)";
        datosDemo(); M.vista = "ganancias"; msg("");
        /* Los montos por hora salen de la base: sin sesión, el ejemplo se ve sin montos. */
        var verNivel = function (cfg) { M.nivel = { persona: NIVEL_ENT.EJEMPLO, cfg: cfg }; if (/#nivel/.test(location.hash)) M.vista = "nivel"; pintar(); };
        CMFB.listo.then(function () { return col("car_cfg").doc("general").get(); }).then(function (x) { verNivel(x.exists ? x.data() : null); }, function () { verNivel(null); });
        return;
    }
    /* Antes de decidir si es administrador se rehacen los permisos (el token puede traer los del último ingreso, hasta 30 días). */
    CMFB.listo.then(function () { return CMFB.renovar ? CMFB.renovar() : null; }).then(function () {
        var cl = (CMFB.estado && CMFB.estado.claims) || {}, personal = !!(CMFB.estado && CMFB.estado.usuario && Number(cl.vence) > Date.now());
        if (!CMFB.sesionVigente() && !personal) {
            msg("Entrá con tu usuario del ERP para ver tu programa de embajador.", "warn");
            $("em-vista").appendChild(el("p", {}, [el("a", { class: "op-btn is-fuerte", href: "referidos.html" + (PY ? "?pais=paraguay" : ""), text: "Entrar con mi usuario del ERP" })]));
            return;
        }
        M.yo = CMFB.usuarioKey(); M.nombre = (window.CM_USUARIO && CM_USUARIO.nombre) || CMFB.nombre() || cl.nombre || "";
        M.admin = CMFB.sesionVigente() && (CMFB.tieneRolPais("direccion") || CMFB.tieneRolPais("administracion") || CMFB.tieneRolPais("marketing"));
        msg("Cargando…");
        return Promise.all([cargar(), M.admin ? cargarAdmin() : null, cargarNivel()]).then(function () {
            M.vista = /#referidos/.test(location.hash) ? "referidos" : M.nivel ? "nivel" : M.emb ? "ganancias" : M.admin ? "equipo" : "contrato"; msg(""); pintar();
        }, function (e) { msg(errTxt(e), "bad"); pintar(); });
    });
})();
