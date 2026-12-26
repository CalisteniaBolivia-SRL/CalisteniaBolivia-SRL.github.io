/* =====================================================================================================
   Plan de expansión · pantalla. La entrada de la carpeta «Expansión y franquicias».
   Usa la base de Proyectado (proyectado.js), que le pasa los datos ya leídos. No tiene cálculos propios de las otras
   pantallas: los junta, dice qué está bien y qué no, y es el único lugar donde se cambian los números que comparten.
   Guarda en (py_)pe_config/plan { meta, hecho: { id: true }, antes, obra: { sucursal: obra civil } } y, al cambiar un número, en los lugares que lo usan.
   ===================================================================================================== */
(function () {
    "use strict";
    var L = window.PLANEXP, C = window.CONSTRUIR, PY = window.CM_PAIS === "paraguay", X = null, D = { plan: {}, sup: {}, esc: {}, prog: null }, err = "", Q = PY ? "?pais=paraguay" : "";
    var PAG = { proyectado: "proyectado.html", migracion: "migracion-franquicia.html", construir: "construir-vender.html", nuevas: "vender-franquicias.html", franquicias: "franquicias.html" };
    var NOM = { valor: "Ver cuánto vale cada una", numeros: "Ir a Los números", proyectado: "Abrir Proyectado", migracion: "Abrir Migración a franquicia", construir: "Abrir Construir y vender" };
    function usd(n) { return (n < 0 ? "−" : "") + "USD " + X.fmt(Math.abs(Math.round(n))); }
    function tiempo(m) { return m == null ? "Nunca" : m < 24 ? m + " meses" : String(Math.round(m / 12 * 10) / 10).replace(".", ",") + " años"; }
    function fr(id) { return X.ref("plan").firestore.collection((PY ? "py_" : "") + "fr_franquicia").doc(id); }
    function prog() { return X.ref("plan").firestore.collection((PY ? "py_" : "") + "emb_config").doc("programa"); }
    function lee(ref) { return ref.get().then(function (d) { return d.exists ? d.data() : null; }); }
    function cargar(ref) {
        var f = ref("plan").firestore, pre = PY ? "py_" : "";
        return Promise.all([lee(ref("plan")), lee(ref("construir")), lee(f.collection(pre + "fr_franquicia").doc("_escenario")), lee(f.collection(pre + "emb_config").doc("programa")).catch(function () { return null; })])
            .then(function (a) { D = { plan: a[0] || {}, sup: (a[1] || {}).sup || {}, esc: a[2] || {}, prog: a[3] }; err = ""; }, function (e) { err = "No se pudo leer lo guardado. No cambies nada hasta que se pueda: " + (e.message || e); });
    }
    function firma(o) { return Object.assign(o, { fecha_mod: new Date().toISOString(), por: (window.CM_USUARIO && CM_USUARIO.nombre) || "" }); }
    function listo(p) { X.msg("Guardando…"); return p.then(function () { X.msg("Guardado.", "ok"); }, function (e) { X.msg("No se guardó: " + X.errTxt(e), "bad"); throw e; }); }

    /* ---------- todo lo que hace falta, junto ---------- */
    function datos() {
        var m = X.modelo, s = C.supuestos(D.sup, X.def), k = { precio: s.precio, cuota: s.cuota, regalia: s.regalia, marketing: m.marketing, meta: Number(D.plan.meta) > 0 ? Number(D.plan.meta) : L.META };
        var valor = L.valor(X.sedes, k), elegida = valor.lista.filter(function (x) { return x.n === D.plan.modelo; })[0] || null, P = valor.promedio, venta = P ? P.venta : s.venta_mes, e = function (q) { var v = D.esc[q]; return v == null || v === "" ? null : Number(v); };
        var N = [
            { id: "precio", nombre: "Precio de venta", v: k.precio, f: usd, l: [{ donde: "Franquicias › Su negocio (inversión)", v: m.inversion }, { donde: "Franquicias › Vender una sede", v: e("precio") }] },
            { id: "cuota", nombre: "Cuota de entrada", v: k.cuota, f: usd, l: [{ donde: "Franquicias › Lo que nos paga", v: m.cuota }, { donde: "Franquicias › Vender una sede", v: e("cuota") }].concat(D.prog && D.prog.cuota_franquicia != null ? [{ donde: "Embajadores", v: Number(D.prog.cuota_franquicia) }] : []) },
            { id: "regalia", nombre: "Regalía", v: k.regalia, f: pct, l: [{ donde: "Franquicias › Lo que nos paga y Liquidaciones", v: m.regalia }, { donde: "Franquicias › Vender una sede", v: e("regalia") }] }];
        if (venta > 0) N.push({ id: "venta", nombre: "Lo que vende una sucursal por mes", v: venta, f: usd, real: "Promedio real de los últimos 12 meses", l: [{ donde: "Franquicias › Su negocio", v: m.ingresos }] });
        if (P) N.push({ id: "costos", nombre: "Lo que cuesta una sucursal por mes", v: P.costo, f: usd, real: "Promedio real, de la planilla", l: [{ donde: "Franquicias › Su negocio", v: m.costos }] });
        N.forEach(function (n) { if (!(n.v > 0)) { n.ok = true; n.mal = []; return; } var r = L.igual(n.v, n.l); n.ok = r.ok; n.mal = r.mal; });
        var tipo = C.cuenta(s), rev = L.revision({ k: k, valor: valor, elegida: elegida, tipo: tipo, s: s, venta: venta, reciente: X.reciente, modelo: m, numeros: N, hoy: X.hoyEmp, migra: X.migra, gastoFranq: Number(D.sup.pr_gasto) || 0, vacios: X.vacios }, usd);
        return { k: k, s: s, elegida: elegida, valor: valor, N: N, tipo: tipo, rev: rev, venta: venta };
    }
    function pct(n) { return String(Math.round(n * 10) / 10).replace(".", ",") + " %"; }
    function ir(d) { return X.el("button", { type: "button", class: "op-link", text: NOM[d] + " →", onclick: function () { if (PAG[d]) location.href = PAG[d] + Q; else X.irA("pl_" + d); } }); }
    function kpi(t, v, s, cls) { return X.el("div", { class: "py-kpi" + (cls ? " " + cls : "") }, [X.el("span", { text: t }), X.el("b", { text: v }), s ? X.el("small", { text: s }) : null]); }
    function tabla(cab, filas) { return X.el("div", { class: "py-scroll" }, [X.el("table", { class: "py-tabla" }, [X.el("thead", {}, [X.el("tr", {}, cab.map(function (t) { return X.el("th", { text: t }); }))]), X.el("tbody", {}, filas)])]); }
    function punto(x) { return X.el("li", { class: "pl-punto is-" + x.nivel }, [X.el("div", {}, [X.el("b", { text: x.t }), X.el("p", { text: x.x })]), x.ir ? ir(x.ir) : null]); }
    function lista(l) { return X.el("ul", { class: "pl-lista" }, l.map(punto)); }

    /* ---------- empezá acá ---------- */
    function vistaInicio(w) {
        var d = datos(), P = d.valor.promedio, h = X.hoyEmp, mal = d.rev.filter(function (x) { return x.nivel === "mal"; }), hechas = L.BASES.filter(function (b) { return (D.plan.hecho || {})[b.id]; }).length;
        w.appendChild(X.bloque("Las tres preguntas", "Si las tres están en verde, a crecer. Si una está en rojo, primero se arregla esa.", [X.el("div", { class: "py-kpis" }, [
            kpi("¿Al que compra le cierra?", !P || !(d.k.precio > 0) ? "Falta un dato" : P.cumple ? "Sí" : "No", !P ? "Faltan los costos por sucursal" : !(d.k.precio > 0) ? "Falta el precio" : "Recupera su plata en: " + tiempo(P.meses).toLowerCase() + ". La meta es " + tiempo(d.k.meta), !P || !(d.k.precio > 0) ? "" : P.cumple ? "is-ok" : "is-bad"),
            kpi("¿Construir para vender nos deja?", !(d.s.costo > 0) || !(d.k.precio > 0) ? "Falta un dato" : d.tipo.pct >= 15 ? "Sí" : d.tipo.gana > 0 ? "Muy poco" : "No", !(d.s.costo > 0) ? "Falta el costo real de la obra" : !(d.k.precio > 0) ? "Falta el precio" : usd(d.tipo.gana) + " por sucursal", !(d.s.costo > 0) || !(d.k.precio > 0) ? "" : d.tipo.pct >= 15 ? "is-ok" : "is-bad"),
            kpi("¿La empresa aguanta?", !h || h.resultado == null ? "Falta un dato" : h.resultado >= 0 ? "Sí" : "No", !h || h.resultado == null ? "Falta la planilla de gastos" : usd(h.resultado) + " por mes, con deudas e intereses", !h || h.resultado == null ? "" : h.resultado >= 0 ? "is-ok" : "is-bad")])]));
        if (mal.length) w.appendChild(X.bloque("Lo primero que hay que arreglar", "En este orden.", [lista(mal.slice(0, 3)), X.el("div", { class: "op-acc" }, [X.el("button", { type: "button", class: "op-btn", text: "Ver toda la revisión (" + d.rev.length + " puntos)", onclick: function () { X.irA("pl_revision"); } })])]));
        var paso = function (n, t, x, p) { return X.el("a", { class: "pl-paso", href: PAG[p] + Q }, [X.el("i", { text: n }), X.el("span", {}, [X.el("b", { text: t }), X.el("small", { text: x })])]); };
        w.appendChild(X.bloque("El camino, paso a paso", "Cada paso es una pantalla. Todas usan los mismos números.", [X.el("div", { class: "pl-pasos" }, [
            paso("1", "Proyectado", "Cómo está la empresa hoy: lo que entra, lo que sale y la deuda.", "proyectado"),
            paso("2", "Migración a franquicia", "Vender las sucursales de hoy y pagar la deuda.", "migracion"),
            paso("3", "Construir y vender", "Hacer sucursales nuevas para venderlas.", "construir"),
            paso("4", "Vender franquicias nuevas", "Las que abre otro con su plata, y cuánto nos dejan.", "nuevas"),
            paso("5", "Franquicias", "La oferta para el que compra, los franquiciados y sus cobros.", "franquicias")])]));
        w.appendChild(X.el("p", { class: "op-muted", text: "Antes de vender: " + hechas + " de " + L.BASES.length + " cosas listas. Se tildan en «Qué corregir»." }));
    }

    /* ---------- cuánto vale cada sucursal para el que la compra ---------- */
    function vistaValor(w) {
        var d = datos(), v = d.valor, P = v.promedio, k = d.k;
        if (!v.lista.length) { w.appendChild(X.bloque("Cuánto vale cada sucursal", "", [X.el("p", { class: "op-msg is-warn", text: "Todavía no llegan las ventas por sucursal." })])); return; }
        if (P) w.appendChild(X.bloque("Cuánto puede pagar un comprador", "Para recuperar su plata en " + tiempo(k.meta) + ", con lo que cada sucursal vende y gasta hoy.", [X.el("div", { class: "py-kpis" }, [
            kpi("Por la sucursal promedio", usd(P.vale), "Precio y cuota juntos. Hoy pedimos " + usd(P.pide), "is-fuerte " + (P.cumple === false ? "is-bad" : "is-ok")),
            kpi("Tendría que vender por mes", P.pide > 0 ? usd(P.necesita) : "—", "Para pagar lo que pedimos. Hoy vende " + usd(P.venta)),
            kpi("Sucursales que aguantan el precio", v.cumplen + " de " + v.conCosto, "Entre todas valen " + usd(v.vale) + "; pedimos " + usd(v.pide))])]));
        else w.appendChild(X.bloque("Cuánto puede pagar un comprador", "", [X.el("p", { class: "op-msg is-warn", text: "Faltan los costos por sucursal: enlazá la planilla «Punto de equilibrio» y abrí una vez el tablero «Sedes»." })]));
        var pt = C.partes(D.sup), M = d.elegida, sel = X.el("select", { id: "pl-modelo" }, [X.el("option", { value: "", text: "Elegí una" })].concat(v.lista.map(function (x) { return X.el("option", { value: x.n, text: x.n, selected: !!M && x.n === M.n }); })));
        sel.addEventListener("change", function () { D.plan.modelo = sel.value; listo(X.ref("plan").set({ modelo: sel.value }, { merge: true })).catch(function () {}); X.repintar(); });
        w.appendChild(X.bloque("Sucursal modelo" + (M ? " · " + M.n : ""), "La que copiamos para construir las nuevas y la que se le muestra al que compra.", [
            X.el("div", { class: "py-form" }, [X.el("label", {}, [X.el("span", { text: "Cuál es" }), sel])]),
            !M ? null : M.costo == null ? X.el("p", { class: "op-msg is-warn", text: "Faltan los costos de " + M.n + " para saber qué precio aguanta." }) : X.el("div", { class: "py-kpis" }, [
                kpi("Vende por mes", usd(M.venta), "Le quedan " + usd(M.queda) + " al que la compra"),
                kpi("Precio más cuota, como máximo", usd(M.vale), M.pide > 0 ? "Hoy pedimos " + usd(M.pide) : "Falta el precio", M.cumple ? "is-ok" : "is-bad"),
                kpi(pt.kit ? "La obra civil no puede costar más de" : "Construirla no puede costar más de", usd(Math.max(0, L.obraMax(M.vale, d.s) - pt.kit)), (pt.kit ? "Más el kit de " + usd(pt.kit) + ". " : "") + "Así nos queda el " + L.GANAR + " %" + (d.s.costo > 0 ? ". Hoy la obra civil está en " + usd(pt.civil) : ""), d.s.costo > 0 ? (d.s.costo <= L.obraMax(M.vale, d.s) ? "is-ok" : "is-bad") : "")]),
            M && M.costo != null ? X.el("p", { class: "op-muted", text: "Vale para una sucursal nueva solo si vende y gasta como " + M.n + ". Con las ventas del promedio, el precio que aguanta es mucho menor." }) : null]));
        if (M && M.costo != null && pt.kit > 0) w.appendChild(X.bloque("Qué punto conviene", "Pedí el presupuesto de obra civil del local y buscá el renglón. En dólares.", [tabla(["Obra civil del punto", "Con el kit, cuesta", "Hay que venderla en (precio + cuota)", "Tiene que vender por mes", "¿Vendiendo como " + M.n + "?"], L.puntos(pt.kit, pt.civil, d.s, k, M.costo).map(function (x) {
            var si = M.venta >= x.venta; return X.el("tr", {}, [X.el("td", { text: X.fmt(x.civil) }), X.el("td", { text: X.fmt(x.total) }), X.el("td", { text: X.fmt(x.pide) }), X.el("td", { text: X.fmt(x.venta) }), X.el("td", { class: si ? "pos" : "neg", text: si ? "Conviene" : "No conviene" })]);
        })), X.el("p", { class: "op-muted", text: "Para que nos quede el " + L.GANAR + " % y el comprador recupere su plata en " + tiempo(k.meta) + ", gastando por mes lo mismo que " + M.n + "." })]));
        if (pt.kit > 0) {
            var A = L.abiertas(v.lista, pt.kit, pt.civil, D.plan.obra, k), suma = function (q) { return A.reduce(function (a, x) { return a + (x[q] || 0); }, 0); }, conObra = A.every(function (x) { return x.civil != null; });
            var nn = function (n) { return n == null ? "—" : X.fmt(n); }, conDif = conObra && A.every(function (x) { return x.dif != null; }), signo = function (n) { return (n < 0 ? "−" : "") + X.fmt(Math.abs(n)); };
            w.appendChild(X.bloque("Las que ya están abiertas", "Cuánto se invirtió en cada una y cuánto de eso puede pagar un comprador en " + tiempo(k.meta) + ". En dólares.", [tabla(["Sucursal", "Obra civil", "Con el kit, la inversión es", "Se puede vender en", "De obra civil paga", "Diferencia", "Tendría que vender por mes"], A.map(function (x) {
                var i = X.el("input", { type: "number", min: "0", step: "any", class: "pl-obra", "aria-label": "Obra civil de " + x.n, value: x.hecha == null ? "" : x.hecha, placeholder: pt.civil == null ? "Falta" : "≈ " + X.fmt(pt.civil) });
                i.addEventListener("change", function () {
                    var n = i.value === "" ? null : Number(i.value), o = {}; if (n != null && (!isFinite(n) || n < 0)) { X.msg("Ese número no sirve: no se guardó.", "warn"); X.repintar(); return; }
                    o[x.n] = n; D.plan.obra = Object.assign({}, D.plan.obra, o); listo(X.ref("plan").set({ obra: o }, { merge: true })).catch(function () {}); X.repintar();
                });
                return X.el("tr", {}, [X.el("td", { text: x.n }), X.el("td", {}, [i]), X.el("td", { text: nn(x.inversion) }), X.el("td", { text: nn(x.vale) }), X.el("td", { text: nn(x.paga) }), X.el("td", { class: x.dif == null ? "" : x.dif < 0 ? "neg" : "pos", text: x.dif == null ? "—" : signo(x.dif) }), X.el("td", {}, [x.necesita == null ? "—" : X.fmt(x.necesita), X.el("small", { class: "py-nota", text: "hoy " + X.fmt(x.venta) })])]);
            }).concat([X.el("tr", { class: "is-total" }, [X.el("td", { text: "Todas" }), X.el("td", { text: conObra ? X.fmt(suma("civil")) : "—" }), X.el("td", { text: conObra ? X.fmt(suma("inversion")) : "—" }), X.el("td", { text: P ? X.fmt(suma("vale")) : "—" }), X.el("td", { text: P ? X.fmt(suma("paga")) : "—" }), X.el("td", { class: conDif ? (suma("dif") < 0 ? "neg" : "pos") : "", text: conDif ? signo(suma("dif")) : "—" }), X.el("td", { text: "" })])])),
                X.el("p", { class: "op-muted", text: (pt.civil == null ? "Escribí la obra civil de cada una. " : "La obra civil con ≈ es estimada, la de la sucursal tipo: escribí la de verdad y se recalcula. ") + (P ? "" : "Para saber en cuánto se puede vender faltan los costos por sucursal. ") + "Se puede vender en: precio y cuota juntos. De obra civil paga: lo que queda después del kit de " + usd(pt.kit) + "." })]));
        }
        w.appendChild(X.bloque("Una por una", "En dólares.", [tabla(["Sucursal", "Vende por mes", "Nos paga", "Le cuesta", "Le queda por mes", "Recupera su plata en", "Lo máximo que puede pagar"], v.lista.concat(P ? [Object.assign({ tot: true }, P)] : []).map(function (x) {
            return X.el("tr", { class: x.tot ? "is-total" : "" }, [X.el("td", {}, [x.n, x.meses12 > 0 && x.meses12 < 12 ? X.el("small", { class: "py-nota", text: "Nueva: promedio de " + x.meses12 + " meses, con los de apertura" }) : null]), X.el("td", { text: X.fmt(x.venta) }), X.el("td", { text: X.fmt(x.paga) }), X.el("td", { text: x.costo == null ? "—" : X.fmt(x.costo) }), X.el("td", { class: x.queda == null ? "" : x.queda < 0 ? "neg" : "pos", text: x.queda == null ? "—" : (x.queda < 0 ? "−" : "") + X.fmt(Math.abs(x.queda)) }), X.el("td", { class: x.cumple == null ? "" : x.cumple ? "pos" : "neg", text: x.costo == null || !(x.pide > 0) ? "—" : tiempo(x.meses) }), X.el("td", { text: x.vale == null ? "—" : X.fmt(x.vale) })]);
        })), X.el("p", { class: "op-muted", text: "Vende: el promedio de los últimos 12 meses. Nos paga: regalía " + pct(k.regalia) + " y publicidad " + pct(k.marketing) + ". Le cuesta: alquiler, servicios y sueldos de esa sucursal, de la planilla. No cuenta crecimiento, impuestos ni un sueldo para el dueño." })]));
    }

    /* ---------- los números que comparten todas las pantallas ---------- */
    var CAMPOS = { precio: ["precio_usd", "inversion"], cuota: ["cuota_usd", "cuota"], regalia: ["regalia", "regalia"] };
    /* Un cambio va a todos los lugares de una sola vez (o a ninguno). */
    function ponerEnTodos(cambios, extraModelo, plan) {
        var b = X.ref("plan").firestore.batch(), mig = {}, mod = Object.assign({}, extraModelo || {}), esc = {}, borrar = firebase.firestore.FieldValue.delete();
        Object.keys(cambios).forEach(function (q) { mig[CAMPOS[q][0]] = cambios[q]; mod[CAMPOS[q][1]] = cambios[q]; if (D.esc[q] != null) esc[q] = borrar; });
        if (Object.keys(mig).length) b.set(X.ref("proyectado"), { migracion: mig }, { merge: true });
        b.set(fr("_modelo"), firma(Object.assign({}, mod)), { merge: true });
        if (Object.keys(esc).length) b.set(fr("_escenario"), firma(esc), { merge: true });
        if (cambios.cuota != null && D.prog) b.set(prog(), { cuota_franquicia: cambios.cuota }, { merge: true });
        if (plan) b.set(X.ref("plan"), firma(plan), { merge: true });
        return listo(b.commit()).then(function () {
            Object.keys(cambios).forEach(function (q) { delete D.esc[q]; }); if (cambios.cuota != null && D.prog) D.prog.cuota_franquicia = cambios.cuota;
            if (plan) Object.assign(D.plan, plan); X.aplicar(mig, mod); X.repintar();
        }, function () { X.repintar(); });
    }
    function vistaNumeros(w) {
        var d = datos(), k = d.k, dis = d.N.filter(function (n) { return !n.ok; });
        var campo = function (id, t, v, ayuda, hacer, attrs) {
            var i = X.el("input", Object.assign({ id: "pl-" + id, type: "number", min: "0", step: "any", value: v > 0 || v === 0 ? v : "" }, attrs || {}));
            i.addEventListener("change", function () { var n = Number(i.value); if (i.value === "" || !isFinite(n) || n < 0 || (attrs && attrs.max && n > Number(attrs.max))) { X.msg("Ese número no sirve: no se guardó.", "warn"); X.repintar(); return; } hacer(n); });
            return X.el("label", {}, [X.el("span", { text: t }), i, ayuda ? X.el("small", { text: ayuda }) : null]);
        };
        var pt = C.partes(D.sup), parte = function (q) { return function (n) {
            var p = C.cambiarParte(D.sup, q, n), b = X.ref("plan").firestore.batch(); D.sup.kit = p.kit; D.sup.costo = p.costo;
            b.set(X.ref("construir"), { sup: p }, { merge: true }); if (q === "kit") b.set(fr("_modelo"), firma({ kit: p.kit }), { merge: true });
            listo(b.commit()).catch(function () {}); X.repintar();
        }; };
        var uno = function (q) { return function (n) { var c = {}; c[q] = n; ponerEnTodos(c); }; };
        var grupo = function (t, l) { return X.el("fieldset", { class: "py-grupo" }, [X.el("legend", { text: t })].concat(l)); };
        w.appendChild(X.bloque("Los números de la franquicia", "Se cambian acá y cambian en todas las pantallas. Se guardan solos.", [X.el("div", { class: "py-grupos" }, [
            grupo("Lo que paga una vez", [campo("precio", "Precio de venta (USD)", k.precio || "", "La sucursal armada y funcionando.", uno("precio")), campo("cuota", "Cuota de entrada (USD)", k.cuota, "El derecho a usar la marca.", uno("cuota"))]),
            grupo("Lo que paga cada mes", [campo("regalia", "Regalía (% de sus ventas)", k.regalia, "", uno("regalia"), { max: "100" }), campo("mkt", "Publicidad de la marca (% de sus ventas)", k.marketing, "Es un fondo: entra y se gasta en publicidad.", function (n) { ponerEnTodos({}, { marketing: n }); }, { max: "100" })]),
            grupo("Lo que cuesta construirla", [campo("kit", "Kit de gimnasio (USD)", pt.kit || "", "Siempre el mismo.", parte("kit")), campo("civil", "Obra civil (USD)", pt.civil == null ? "" : pt.civil, "Depende del punto: acá va la de una sucursal tipo." + (d.s.costo > 0 ? " Con el kit, construirla cuesta " + usd(d.s.costo) + "." : " Todavía falta."), parte("civil"))]),
            grupo("La meta", [campo("meta", "El comprador recupera su plata en (meses)", k.meta, "Con esto se decide qué precio aguanta cada sucursal.", function (n) { if (!(n >= 1)) { X.repintar(); return; } D.plan.meta = n; listo(X.ref("plan").set({ meta: n }, { merge: true })).catch(function () {}); X.repintar(); }, { min: "1", max: "240" })])])]));
        w.appendChild(X.bloque("¿Dicen lo mismo en todos lados?", dis.length ? "Hay " + dis.length + (dis.length === 1 ? " número distinto." : " números distintos.") : "Sí: todas las pantallas coinciden.", [
            tabla(["Número", "El que vale", "Dónde dice otra cosa"], d.N.map(function (n) {
                return X.el("tr", {}, [X.el("td", {}, [n.nombre, n.real ? X.el("small", { class: "py-nota", text: n.real }) : null]), X.el("td", { text: n.v > 0 ? n.f(n.v) : "Falta" }), X.el("td", { class: n.ok ? "pos" : "neg pl-donde" }, n.ok ? [n.v > 0 ? "Coincide" : "—"] : n.mal.map(function (x) { return X.el("div", { text: n.f(x.v) + " · " + x.donde }); }))]);
            })),
            dis.length ? X.el("div", { class: "op-acc" }, [X.el("button", { type: "button", class: "op-btn is-fuerte", text: "Poner «El que vale» en todos lados", onclick: function (ev) {
                if (!window.confirm("Se van a cambiar " + dis.map(function (n) { return n.nombre.toLowerCase(); }).join(", ") + " en las pantallas de Franquicias. Lo de antes queda guardado y se puede volver atrás. ¿Lo hago?")) return;
                ev.currentTarget.disabled = true; var c = {}, m = {}, id = dis.map(function (n) { return n.id; });
                ["precio", "cuota", "regalia"].forEach(function (q) { if (id.indexOf(q) >= 0) c[q] = k[q]; });
                d.N.forEach(function (n) { if (n.id === "venta" && !n.ok) m.ingresos = L.r2(n.v); if (n.id === "costos" && !n.ok) m.costos = L.r2(n.v); });
                var o = X.modelo, a = { modelo: { inversion: o.inversion, cuota: o.cuota, regalia: o.regalia, ingresos: o.ingresos, costos: o.costos }, esc: {}, prog: D.prog && D.prog.cuota_franquicia != null ? D.prog.cuota_franquicia : null };
                ["precio", "cuota", "regalia"].forEach(function (q) { if (D.esc[q] != null) a.esc[q] = D.esc[q]; });
                ponerEnTodos(c, m, { antes: a });
            } })]) : null,
            D.plan.antes ? X.el("div", { class: "op-acc" }, [X.el("button", { type: "button", class: "op-link", text: "Volver a como estaba antes de unificar", onclick: function (ev) {
                var a = D.plan.antes; if (!window.confirm("Franquicias vuelve a los números que tenía antes de unificar. ¿Lo hago?")) return; ev.currentTarget.disabled = true;
                var b = X.ref("plan").firestore.batch(); b.set(fr("_modelo"), firma(Object.assign({}, a.modelo)), { merge: true }); if (Object.keys(a.esc || {}).length) b.set(fr("_escenario"), firma(Object.assign({}, a.esc)), { merge: true });
                if (a.prog != null && D.prog) b.set(prog(), { cuota_franquicia: a.prog }, { merge: true }); b.set(X.ref("plan"), { antes: firebase.firestore.FieldValue.delete() }, { merge: true });
                listo(b.commit()).then(function () { Object.assign(D.esc, a.esc || {}); if (a.prog != null && D.prog) D.prog.cuota_franquicia = a.prog; delete D.plan.antes; X.aplicar({}, a.modelo); X.repintar(); }, function () { X.repintar(); });
            } })]) : null]));
    }

    /* ---------- qué corregir ---------- */
    function vistaRevision(w) {
        var d = datos(), h = D.plan.hecho || (D.plan.hecho = {});
        [["mal", "Está mal: se arregla primero"], ["pulir", "Hay que pulirlo"], ["bien", "Está bien"]].forEach(function (g) { var l = d.rev.filter(function (x) { return x.nivel === g[0]; }); if (l.length) w.appendChild(X.bloque(g[1] + " · " + l.length, "", [lista(l)])); });
        w.appendChild(X.bloque("Antes de vender la primera", "Lo que un franquiciante tiene que tener listo. Tildá lo que ya está.", [X.el("ul", { class: "pl-lista" }, L.BASES.map(function (b) {
            var c = X.el("input", { type: "checkbox", id: "pl-b-" + b.id }); c.checked = !!h[b.id];
            c.addEventListener("change", function () { var o = { hecho: {} }; h[b.id] = o.hecho[b.id] = c.checked; listo(X.ref("plan").set(o, { merge: true })).catch(function () { h[b.id] = !c.checked; X.repintar(); }); X.repintar(); });
            return X.el("li", { class: "pl-punto" + (h[b.id] ? " is-bien" : "") }, [X.el("label", { class: "pl-chk" }, [c, X.el("span", {}, [X.el("b", { text: b.t }), X.el("small", { text: b.d })])])]);
        }))]));
    }
    window.CONSTRUIR_UI = {
        TABS: [["pl_inicio", "Empezá acá"], ["pl_valor", "Cuánto vale cada sucursal"], ["pl_numeros", "Los números"], ["pl_revision", "Qué corregir"]], PLAN: true, cargar: cargar,
        vista: function (cual, ctx) {
            X = ctx; var w = X.el("div", { style: "display:flex;flex-direction:column;gap:14px" });
            if (err) { w.appendChild(X.el("p", { class: "op-msg is-bad", text: err })); return w; }
            (cual === "pl_valor" ? vistaValor : cual === "pl_numeros" ? vistaNumeros : cual === "pl_revision" ? vistaRevision : vistaInicio)(w);
            return w;
        }
    };
})();
