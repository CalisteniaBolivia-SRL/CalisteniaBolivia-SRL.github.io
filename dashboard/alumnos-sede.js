/* Quién entrena ahora: los alumnos que entraron a una sucursal, con nombre y foto, para que el supervisor
   compruebe en la visita que los que están en clase son los que pasaron (molinete o registro manual).
   - Bolivia: detalle_asistencias del MCP de Calistenia (cada entrada del día) + la foto del alumno en el sistema.
   - Paraguay: el ERP todavía no registra entradas → aviso (nunca datos de Bolivia).
   - Se actualiza cada 8 segundos mientras la pantalla está abierta. No guarda nada.
   ALUMNOS_SEDE.vista({ sucursales:[{key,nombre,nombre_erp}], inicial:key, pais }) → elemento */
(function () {
    var FOTO = "https://calistenia.servisofts.com/images/usuario/";
    var CADA = 8000;
    var RANGOS = [["1", "Última hora"], ["2", "Últimas 2 horas"], ["dia", "Todo el día"]];

    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
        return e;
    }
    function norm(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase(); }
    function parse(r) { if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } } return r || {}; }
    function ahoraBO() {   /* fecha y hora de Bolivia, sin depender del reloj del teléfono */
        var p = {}; new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
        return { fecha: p.year + "-" + p.month + "-" + p.day, hora: Number(p.hour) % 24 };
    }
    function horaDe(iso) { var m = /T(\d\d:\d\d)/.exec(String(iso || "")); return m ? m[1] : ""; }
    function fechaCorta(iso) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(iso || "")); return m ? m[3] + "/" + m[2] : ""; }
    function esManual(s) { return !s || !s.key || /^manual-/.test(s.key); }

    /* Trae las entradas de hoy de la sucursal (hasta 600, de 200 en 200) y deja una por alumno: la última. */
    function entradas(s, rango) {
        var t = ahoraBO(), args = { desde: t.fecha, hasta: t.fecha, limite: 200 };
        if (rango !== "dia") args.hora_desde = Math.max(0, t.hora - Number(rango));   /* el corte fino por minutos se hace abajo */
        if (!esManual(s)) args.key_sucursal = s.key;
        var filas = [];
        function pagina(off) {
            return CM.llamar("detalle_asistencias", Object.assign({}, args, { offset: off })).then(parse).then(function (r) {
                if (r.error) throw new Error(typeof r.error === "string" ? r.error : r.error.message || "Error del sistema");
                filas = filas.concat(r.filas || []);
                if (r.siguiente_offset && (r.filas || []).length && filas.length < 600) return pagina(r.siguiente_offset);
            });
        }
        return pagina(0).then(function () {
            var minutos = rango === "dia" ? null : Number(rango) * 60, limite = null;
            if (minutos) { var ahora = new Date(new Intl.DateTimeFormat("sv-SE", { timeZone: "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date()).replace(" ", "T") + "Z"); limite = new Date(ahora - minutos * 60000).toISOString().slice(0, 19); }
            var nom = norm(s.nombre_erp || s.nombre), por = {};
            filas.forEach(function (f) {
                if (esManual(s) && norm(f.sucursal) !== nom) return;
                if (limite && String(f.fecha) < limite) return;
                var k = f.key_usuario || f.cliente, a = por[k];
                if (!a) por[k] = { key: f.key_usuario, nombre: f.cliente || "Sin nombre", entrada: f.fecha, paquete: f.paquete || "", vence: f.paquete_vence || "", origen: f.origen || "", veces: 1 };
                else { a.veces++; if (String(f.fecha) > String(a.entrada)) { a.entrada = f.fecha; a.paquete = f.paquete || a.paquete; a.vence = f.paquete_vence || a.vence; a.origen = f.origen || a.origen; } }
            });
            return Object.keys(por).map(function (k) { return por[k]; }).sort(function (x, y) { return String(y.entrada).localeCompare(String(x.entrada)); });
        });
    }

    function tarjeta(a, ampliar) {
        var img = el("img", { src: a.key ? FOTO + encodeURIComponent(a.key) : "", alt: "Foto de " + a.nombre, loading: "lazy" });
        img.onerror = function () { img.replaceWith(el("span", { class: "as-sinfoto", text: "Sin foto" })); };
        var vencido = a.vence && a.vence < ahoraBO().fecha;
        return el("button", { type: "button", class: "as-al", title: "Ver la foto grande", onclick: function () { ampliar(a); } }, [
            el("span", { class: "as-foto" }, [img]),
            el("span", { class: "as-txt" }, [
                el("b", { text: a.nombre }),
                el("small", { text: "Entró " + horaDe(a.entrada) + (a.origen ? " · " + (a.origen === "molinete" ? "molinete" : "manual") : "") + (a.veces > 1 ? " · " + a.veces + " entradas hoy" : "") }),
                el("small", { class: vencido ? "as-mal" : "", text: (a.paquete || "Sin paquete") + (a.vence ? (vencido ? " · VENCIDO el " + fechaCorta(a.vence) + "/" + a.vence.slice(0, 4) : " · vence " + fechaCorta(a.vence)) : "") })
            ])
        ]);
    }

    function vista(o) {
        var sucs = (o.sucursales || []).slice(), py = o.pais === "paraguay";
        var w = el("section", { class: "op-card as-caja" }, [el("h2", { text: "Quién está entrenando" }),
            el("p", { class: "op-muted", text: "Los alumnos que entraron a la sucursal, con su nombre y su foto del sistema. Mirá a los que están en clase y fijate que sean los mismos. Se actualiza solo cada 8 segundos." })]);
        if (py) { w.appendChild(el("p", { class: "op-vacio", text: "Paraguay: el sistema todavía no registra las entradas de los alumnos (molinete o registro manual). Cuando el ERP las tenga, acá aparecen con nombre y foto. La pantalla ya quedó lista." })); return w; }
        if (!window.CM || !CM.llamar) { w.appendChild(el("p", { class: "op-vacio", text: "Falta conectar el sistema de Calistenia. Volvé al centro de mando y entrá de nuevo." })); return w; }
        if (!sucs.length) { w.appendChild(el("p", { class: "op-vacio", text: "No hay sucursales cargadas en la Hoja de ruta." })); return w; }
        var estado = { suc: o.inicial && sucs.some(function (s) { return s.key === o.inicial; }) ? o.inicial : sucs[0].key, rango: "2", filtro: "", lista: null, firma: "" };
        try { var r0 = localStorage.getItem("as_rango"); if (r0 && RANGOS.some(function (x) { return x[0] === r0; })) estado.rango = r0; } catch (e) {}
        var sel = el("select", { "aria-label": "Sucursal" }, sucs.map(function (s) { return el("option", { value: s.key, text: s.nombre }); })); sel.value = estado.suc;
        var ran = el("select", { "aria-label": "Desde cuándo" }, RANGOS.map(function (x) { return el("option", { value: x[0], text: x[1] }); })); ran.value = estado.rango;
        var bus = el("input", { type: "search", placeholder: "Buscar por nombre", "aria-label": "Buscar alumno por nombre" });
        var info = el("p", { class: "op-muted as-info", role: "status", "aria-live": "polite", text: "Cargando…" });
        var grilla = el("div", { class: "as-grilla" });
        var grande = el("div", { class: "as-grande", hidden: true, onclick: function (e) { if (e.target === grande || e.target.classList.contains("as-cerrar")) grande.hidden = true; } });
        w.appendChild(el("div", { class: "as-filtros" }, [sel, ran, bus]));
        w.appendChild(info); w.appendChild(grilla); w.appendChild(grande);

        function ampliar(a) {
            grande.textContent = "";
            grande.appendChild(el("div", { class: "as-grande-in" }, [
                el("button", { type: "button", class: "op-btn as-cerrar", text: "Cerrar ✕" }),
                el("img", { src: FOTO + encodeURIComponent(a.key || ""), alt: "Foto de " + a.nombre }),
                el("b", { text: a.nombre }),
                el("small", { text: "Entró " + horaDe(a.entrada) + " · " + (a.paquete || "Sin paquete") + (a.vence ? " · vence " + fechaCorta(a.vence) : "") })
            ]));
            grande.hidden = false;
        }
        function dibujar() {
            var l = estado.lista || [], f = norm(estado.filtro);
            var ver = f ? l.filter(function (a) { return norm(a.nombre).indexOf(f) >= 0; }) : l;
            var suc = sucs.filter(function (s) { return s.key === estado.suc; })[0];
            var firma = estado.suc + "|" + estado.rango + "|" + f + "|" + ver.map(function (a) { return a.key + a.entrada; }).join(",");
            info.textContent = (l.length ? l.length + (l.length === 1 ? " alumno entró" : " alumnos entraron") : "Nadie entró") + " a " + (suc ? suc.nombre : "la sucursal") + " " + ({ "1": "en la última hora", "2": "en las últimas 2 horas", dia: "hoy" })[estado.rango] + (f ? " · " + ver.length + " con «" + estado.filtro + "»" : "") + ".";
            if (firma === estado.firma) return;   /* sin cambios: no se redibuja (las fotos no parpadean) */
            estado.firma = firma; grilla.textContent = "";
            if (!ver.length) { grilla.appendChild(el("p", { class: "op-vacio", text: l.length ? "Nadie con ese nombre." : "Todavía no hay entradas en este horario. Probá con «Todo el día»." })); return; }
            ver.forEach(function (a) { grilla.appendChild(tarjeta(a, ampliar)); });
        }
        var pedido = 0, timer = null;
        function cargar(avisar) {
            var n = ++pedido, suc = sucs.filter(function (s) { return s.key === estado.suc; })[0];
            if (avisar) { info.textContent = "Cargando…"; estado.firma = ""; grilla.textContent = ""; }
            return entradas(suc, estado.rango).then(function (l) { if (n !== pedido) return; estado.lista = l; dibujar(); }, function (e) {
                if (n !== pedido) return;
                if (!estado.lista) info.textContent = "No se pudo leer la asistencia: " + ((e && e.message) || e) + ". Revisá que tu usuario de Calistenia pueda ver clientes.";
            });
        }
        function ciclo() { timer = setTimeout(function () { if (!w.isConnected) return; if (document.hidden) return ciclo(); cargar(false).then(ciclo, ciclo); }, CADA); }
        sel.onchange = function () { estado.suc = sel.value; try { localStorage.setItem("as_suc", sel.value); } catch (e) {} estado.lista = null; cargar(true); };
        ran.onchange = function () { estado.rango = ran.value; try { localStorage.setItem("as_rango", ran.value); } catch (e) {} estado.lista = null; cargar(true); };
        bus.oninput = function () { estado.filtro = bus.value.trim(); if (estado.lista) dibujar(); };
        setTimeout(function () { cargar(true).then(ciclo, ciclo); }, 0);
        return w;
    }

    window.ALUMNOS_SEDE = { vista: vista, entradas: entradas, FOTO: FOTO, version: 2 };
})();
