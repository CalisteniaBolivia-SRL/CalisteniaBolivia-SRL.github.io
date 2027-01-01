/* =====================================================================================================
   Departamentos con compromiso de compra (Pavel Corp Bolivia y Paraguay) · lógica, sin pantalla.
   El negocio (pedido del director, 31/12/2026):
     1. Le alquilamos el departamento al dueño por 18 meses, con compromiso de compra a un precio fijo.
     2. En vez del alquiler pagamos el DOBLE, y todo lo pagado descuenta del precio.
     3. Mientras tanto lo ponemos en Airbnb.
     4. Al final un banco paga el saldo y el departamento queda a nuestro nombre con un crédito.
   Este archivo está dos veces, idéntico: dashboard/ y functions/ (lo controla pruebas/deptos.test.js).
   Montos en dólares. Aviso (corto, porque se guardan muchos juntos):
     { i: id, l: link, o: "v" venta | "a" alquiler, d: dormitorios, m: m², p: precio en su moneda, c: moneda, u: precio en USD, z: ciudad,
       b: barrio, t: título, f: foto, s: sitio, k: contacto, w: teléfono, x: 1 si está en construcción, v1/v2: primera y última vez visto, h: [[fecha, USD]] }
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    /* Supuestos de arranque. Los de Airbnb salen de promedios publicados (AirROI, AirDNA, Airbtics, BnbCalc; consultados el 31/12/2026); los demás
       son estimaciones para confirmar con el banco, el edificio y el contador. Se cambian en la pestaña Supuestos. */
    var COMUN = { meses: 18, veces: 2, rebaja: 0, inicial: 0, noches: 3, limpieza: 8, servicios: 50, expensaM2: 0.6, amoblarBase: 2500, amoblarDorm: 1500, comision: 15.5, financia: 80, anios: 20, mas2: 35, mas3: 70, fuera: 30 };
    var PAISES = {
        bo: { id: "bo", nombre: "Bolivia", empresa: "pavel-bo", pre: "inb_bo_", ciudad: "Santa Cruz de la Sierra", zonas: ["Santa Cruz de la Sierra"], moneda: "BOB", simbolo: "Bs", tc: "bo", tel: "591", telLocal: /^0?([67]\d{7})$/, sitios: "RE/MAX Bolivia",
            sup: { tarifa: 33, ocupacion: 40, impuesto: 16, tasa: 10, cierre: 4 } },
        py: { id: "py", nombre: "Paraguay", empresa: "pavel-py", pre: "inb_", ciudad: "Asunción", zonas: ["Asunción", "Lambaré", "Fernando de la Mora", "San Lorenzo", "Luque", "Mariano Roque Alonso"], moneda: "PYG", simbolo: "Gs", tc: "py", tel: "595", telLocal: /^0?(9\d{8})$/, sitios: "UbicaProp y Clasipar",
            sup: { tarifa: 48, ocupacion: 50, impuesto: 9, tasa: 9.5, cierre: 4 } }
    };
    /* [clave, rótulo, mínimo, máximo, grupo] */
    var CAMPOS = [
        ["meses", "Meses hasta que entra el banco", 1, 60, "El acuerdo con el dueño"], ["veces", "Cuántas veces el alquiler se paga por mes", 1, 10, "El acuerdo con el dueño"], ["rebaja", "Rebaja que se consigue sobre el precio (%)", 0, 60, "El acuerdo con el dueño"], ["inicial", "Pago inicial al firmar (USD)", 0, 1000000, "El acuerdo con el dueño"],
        ["tarifa", "Precio por noche, 1 dormitorio (USD)", 1, 2000, "Airbnb"], ["mas2", "Cuánto más por noche con 2 dormitorios (%)", 0, 300, "Airbnb"], ["mas3", "Cuánto más por noche con 3 o más (%)", 0, 400, "Airbnb"], ["fuera", "Cuánto menos por noche fuera de la ciudad principal (%)", 0, 90, "Airbnb"], ["ocupacion", "Noches ocupadas de cada 100", 1, 100, "Airbnb"], ["comision", "Comisión de Airbnb (%)", 0, 40, "Airbnb"], ["impuesto", "Impuestos sobre lo que entra (%)", 0, 50, "Airbnb"],
        ["noches", "Noches por estadía", 1, 60, "Airbnb"], ["limpieza", "Limpieza y lavandería por estadía (USD)", 0, 500, "Airbnb"], ["servicios", "Luz, agua e internet por mes (USD)", 0, 2000, "Airbnb"], ["expensaM2", "Expensas por m² por mes (USD)", 0, 20, "Airbnb"], ["amoblarBase", "Amoblar: base (USD)", 0, 100000, "Airbnb"], ["amoblarDorm", "Amoblar: por dormitorio (USD)", 0, 50000, "Airbnb"],
        ["financia", "Hasta cuánto del precio presta el banco (%)", 0, 100, "El banco"], ["tasa", "Interés del banco por año (%)", 0, 40, "El banco"], ["anios", "Años del crédito", 1, 35, "El banco"], ["cierre", "Impuesto de compra, escritura y gastos (% del precio)", 0, 20, "El banco"]
    ];
    var ETAPAS = [["elegido", "Elegido"], ["contactado", "Contactado"], ["visitado", "Visitado"], ["negociando", "Negociando"], ["firmado", "Contrato firmado"], ["banco", "En trámite con el banco"], ["comprado", "Comprado"], ["descartado", "Descartado"]];
    var VER = { cierra: ["Se paga solo", "ok"], aporte: ["Sirve, poniendo plata", "warn"], no: ["No cierra", "bad"], sin: ["Faltan datos", ""] };

    function pais(id) { return PAISES[id] || PAISES.bo; }
    function num(v) { if (v === "" || v == null) return null; var n = Number(v); return isFinite(n) ? n : null; }
    function r2(n) { return Math.round(n * 100) / 100; }
    function sinTildes(t) { return String(t == null ? "" : t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }
    function usd(n) { return num(n) == null ? "sin dato" : (n < 0 ? "−" : "") + "USD " + String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
    function pct(n) { return num(n) == null ? "—" : String(Math.round(n * 10) / 10).replace(".", ",") + " %"; }
    function dias(a, b) { return Math.round((Date.parse(String(b).slice(0, 10) + "T00:00:00Z") - Date.parse(String(a).slice(0, 10) + "T00:00:00Z")) / 864e5); }
    function mediana(l) { if (!l.length) return null; var s = l.slice().sort(function (a, b) { return a - b; }), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
    function sumarMeses(iso, n) { var a = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n, d = +iso.slice(8, 10); a += Math.floor(m / 12); m = ((m % 12) + 12) % 12; var t = new Date(Date.UTC(a, m + 1, 0)).getUTCDate(); return a + "-" + String(m + 1).padStart(2, "0") + "-" + String(Math.min(d, t)).padStart(2, "0"); }

    function supuestos(guardado, id) {
        var s = Object.assign({}, COMUN, pais(id).sup); CAMPOS.forEach(function (c) { var v = num(guardado && guardado[c[0]]); if (v != null && v >= c[2] && v <= c[3]) s[c[0]] = v; }); return s;
    }
    function cuota(monto, tasa, anios) { var i = tasa / 1200, n = anios * 12; return monto <= 0 ? 0 : i > 0 ? monto * i / (1 - Math.pow(1 + i, -n)) : monto / n; }
    function tarifaDe(dorm, s, fuera) { return s.tarifa * (1 + (dorm >= 3 ? s.mas3 : dorm === 2 ? s.mas2 : 0) / 100) * (fuera ? 1 - s.fuera / 100 : 1); }

    /* Lo que deja Airbnb en un mes promedio. */
    function airbnb(x, s, ocup) {
        var noches = 365 / 12 * (ocup == null ? s.ocupacion : ocup) / 100, tarifa = num(x.tarifa) || tarifaDe(num(x.dorm) || 1, s, x.fuera), bruto = noches * tarifa, fijo = s.servicios + (num(x.expensas) != null ? num(x.expensas) : (num(x.m2) || 50) * s.expensaM2);
        var porNoche = tarifa * (1 - (s.comision + s.impuesto) / 100) - s.limpieza / s.noches;
        return { noches: noches, tarifa: tarifa, bruto: bruto, comision: bruto * s.comision / 100, impuesto: bruto * s.impuesto / 100, limpieza: noches / s.noches * s.limpieza, fijo: fijo, neto: noches * porNoche - fijo, porNoche: porNoche };
    }
    /* ¿Con cuántas noches de cada 100 se cubre un pago? null si ni llenándolo todo el mes. */
    function ocupacionPara(pago, x, s) { var a = airbnb(x, s, 100), o = a.porNoche > 0 ? (pago + a.fijo) / (a.porNoche * 365 / 12) * 100 : null; return o != null && o <= 100 ? Math.max(0, o) : null; }

    /* x: { precio, renta, dorm, m2, tarifa, expensas, amoblar, inicial, fuera: true si no está en la ciudad principal } en USD. */
    function calcular(x, s) {
        var lista = num(x.precio), renta = num(x.renta); if (!(lista > 0) || !(renta > 0)) return { veredicto: "sin", motivos: [!(lista > 0) ? "Falta el precio de venta." : "Falta cuánto se pagaría de alquiler."] };
        var precio = lista * (1 - s.rebaja / 100), inicial = Math.min(num(x.inicial) != null ? num(x.inicial) : s.inicial, precio), pago = renta * s.veces;
        var mesesPago = Math.min(s.meses, Math.ceil((precio - inicial) / pago)), pagado = Math.min(pago * s.meses, precio - inicial), saldo = precio - inicial - pagado, tope = precio * s.financia / 100, presta = Math.min(saldo, tope), falta = saldo - presta;
        var gastos = precio * s.cierre / 100, cb = cuota(presta, s.tasa, s.anios), a = airbnb(x, s), amoblar = num(x.amoblar) != null ? num(x.amoblar) : s.amoblarBase + s.amoblarDorm * Math.max(1, num(x.dorm) || 1);
        var flujo = a.neto - pago, aporteMes = Math.max(0, -flujo), antes = amoblar + inicial + aporteMes * mesesPago, final = falta + gastos, total = antes + final, propio = inicial + pagado, despues = a.neto - cb;
        var o = { precio: precio, rebajaUsd: lista - precio, renta: renta, pago: pago, inicial: inicial, pagado: pagado, mesesPago: mesesPago, propio: propio, propioPct: propio / precio * 100, saldo: saldo, saldoPct: saldo / precio * 100, presta: presta, falta: falta, gastos: gastos, cuotaBanco: cb, airbnb: a, amoblar: amoblar,
            flujo: flujo, aporteMes: aporteMes, antes: antes, final: final, total: total, despues: despues, ocupPago: ocupacionPara(pago, x, s), ocupBanco: ocupacionPara(cb, x, s), rinde: renta * 12 / precio * 100,
            /* cuántas veces el alquiler puede pagar Airbnb solo */
            aguanta: Math.max(0, a.neto / renta),
            /* lo que dejaría con un inquilino normal (paga sus servicios; las expensas, nosotros) */
            tradicional: renta - (a.fijo - s.servicios),
            /* si al final no se compra y el contrato no dice que devuelven, se pierde todo lo que superó al alquiler normal */
            riesgo: propio - renta * mesesPago, mesesBanco: Math.max(0, Math.ceil((precio * (1 - s.financia / 100) - inicial) / pago)) };
        var m = [];
        if (falta > precio * 0.005) m.push("A los " + s.meses + " meses el saldo es " + pct(o.saldoPct) + " del precio y el banco presta hasta " + pct(s.financia) + ": faltan " + usd(falta) + " de contado, o " + o.mesesBanco + " meses pagando.");
        else m.push("A los " + s.meses + " meses ya pagamos " + pct(o.propioPct) + " del precio y el saldo (" + pct(o.saldoPct) + ") entra en lo que presta el banco.");
        m.push(flujo >= 0 ? "Airbnb cubre el pago al dueño y sobran " + usd(flujo) + " por mes." : "Airbnb no alcanza para el pago al dueño: hay que poner " + usd(-flujo) + " por mes. Solo alcanza para pagar " + String(Math.round(o.aguanta * 10) / 10).replace(".", ",") + " veces el alquiler.");
        m.push(despues >= 0 ? "Con el banco, Airbnb cubre la cuota y quedan " + usd(despues) + " por mes." : "Con el banco, Airbnb no cubre la cuota: faltan " + usd(-despues) + " por mes.");
        if (o.tradicional > a.neto) m.push("Con estos supuestos, un inquilino normal dejaría " + usd(o.tradicional) + " por mes: más que Airbnb (" + usd(a.neto) + ").");
        o.motivos = m;
        /* sirve si el banco cubre el saldo (se tolera un 5 % de contado) y lo que ponemos antes de comprar es menos que lo que ya es nuestro del departamento */
        o.veredicto = falta <= precio * 0.005 && flujo >= 0 && despues >= 0 ? "cierra" : falta <= precio * 0.05 && antes + falta + gastos < propio && despues >= -0.15 * cb ? "aporte" : "no";
        return o;
    }
    /* Mes a mes: qué se paga, qué saldo queda y cuánta plata nuestra lleva puesta. */
    function planPagos(c) {
        var l = [], saldo = c.precio - c.inicial, puesto = c.amoblar + c.inicial;
        for (var i = 1; i <= c.mesesPago; i++) { var p = Math.min(c.pago, saldo); saldo -= p; puesto += Math.max(0, p - c.airbnb.neto); l.push({ mes: i, pago: p, airbnb: c.airbnb.neto, saldo: saldo, puesto: puesto }); }
        return l;
    }

    /* ---------- lectura de avisos ---------- */
    function dormDe(t) {
        var s = sinTildes(t), m = /(\d)\s*(?:y medio\s*)?(?:dorm|dor\b|habitaci|hab\b|suite|recamara|cuarto)/.exec(s); if (m && +m[1] > 0) return +m[1];
        var p = /\b(un|una|dos|tres|cuatro)\s+(?:dorm|habitaci|suite)/.exec(s); if (p) return { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4 }[p[1]];
        return /monoamb|mono ambiente|loft|estudio\b/.test(s) ? 1 : null;
    }
    function enObra(t) { return /en pozo|preventa|pre venta|pre-venta|en construccion|desde el pozo|entrega (?:en )?20\d\d/.test(sinTildes(t)); }
    function aUsd(p, moneda, tc) { p = num(p); return !(p > 0) ? null : moneda === "USD" ? p : (moneda === "PYG" || moneda === "BOB") && tc > 0 ? p / tc : null; }
    /* ¿El precio es creíble para un departamento? Lo que no, no se usa ni para calcular ni para promediar. */
    function creible(a) { var u = a.u, k = a.m > 0 ? u / a.m : null; return !(u > 0) ? false : a.o === "v" ? u >= 12000 && u <= 2000000 && (k == null || (k >= 250 && k <= 6000)) : u >= 80 && u <= 8000 && (k == null || (k >= 1.5 && k <= 60)); }

    /* A cuánto se alquilan y a cuánto se venden, por dormitorios: en el barrio y en la ciudad. */
    function mercado(l) {
        var g = {}; (l || []).forEach(function (a) { if (!a.d || a.x || !creible(a)) return; var d = Math.min(a.d, 4); [sinTildes(a.z) + "|" + d, sinTildes(a.z) + "|" + sinTildes(a.b) + "|" + d].forEach(function (k, i) { if (i && !a.b) return; var o = g[k] = g[k] || { a: [], v: [] }; o[a.o].push(a.u); }); });
        var o = {}; Object.keys(g).forEach(function (k) { if (g[k].a.length >= 4) o[k] = { v: Math.round(mediana(g[k].a)), n: g[k].a.length, venta: g[k].v.length >= 4 ? mediana(g[k].v) : null }; }); return o;
    }
    /* El alquiler del medio de su zona, corrido según si el departamento es más caro o más barato que los de su tipo (uno de la mitad de precio no se alquila igual). */
    function rentaDe(a, m) {
        if (!a.d) return null; var d = Math.min(a.d, 4), z = sinTildes(a.z), b = a.b && m[z + "|" + sinTildes(a.b) + "|" + d], x = b || m[z + "|" + d]; if (!x) return null;
        var f = a.u && x.venta ? Math.min(1.5, Math.max(0.6, Math.sqrt(a.u / x.venta))) : 1;
        return { v: Math.round(x.v * f / 5) * 5, medio: x.v, n: x.n, de: b ? a.b : a.z };
    }
    /* Las ventas con sus números, primero las que mejor cierran. */
    function evaluar(l, s, id) {
        var m = mercado(l), P = { cierra: 0, aporte: 1, no: 2, sin: 3 }, ciudad = sinTildes(pais(id).ciudad), vistos = {};
        return l.filter(function (a) {
            if (a.o !== "v") return false; /* el mismo departamento publicado varias veces se muestra una sola */
            var k = [sinTildes(a.z), sinTildes(a.b), a.d, a.m, Math.round(a.u || 0), a.m ? "" : sinTildes(a.t)].join("|"); if (a.u && vistos[k]) { vistos[k].rep = (vistos[k].rep || 1) + 1; return false; } vistos[k] = a; a.rep = 1; return true;
        }).map(function (a) {
            var r = rentaDe(a, m), ok = creible(a) && !a.x, c = ok ? calcular({ precio: a.u, renta: r && r.v, dorm: a.d, m2: a.m, fuera: sinTildes(a.z) !== ciudad }, s) : { veredicto: "sin", motivos: [a.x ? "Está en construcción: no se puede alquilar todavía." : "El precio del aviso no es creíble o falta."] };
            if (ok && !a.d) c.motivos = ["El aviso no dice cuántos dormitorios tiene: abrilo y cargalo en la calculadora."];
            return { a: a, renta: r, c: c };
        }).sort(function (x, y) { return P[x.c.veredicto] - P[y.c.veredicto] || (x.c.propio ? (x.c.antes + x.c.falta) / x.c.propio : 9) - (y.c.propio ? (y.c.antes + y.c.falta) / y.c.propio : 9); });
    }
    /* Razones por las que un dueño escucharía la oferta. */
    function pistas(a, hoy) {
        var o = [], h = a.h || [], a0 = h.length > 1 ? h[0][1] : null; if (a0 && a.u < a0 * 0.99) o.push("bajó de precio " + pct((a0 - a.u) / a0 * 100)); var d = a.pub || a.v1, n = d && hoy ? dias(d, hoy) : 0; if (n > 120) o.push("publicado hace " + Math.round(n / 30) + " meses"); return o;
    }
    /* Junta lo leído hoy con lo guardado. completos: sitios leídos enteros (lo que no apareció ya no está). */
    function juntar(previos, leidos, hoy, completos) {
        var m = {}; (previos || []).forEach(function (a) { m[a.i] = a; });
        leidos.forEach(function (n) { var p = m[n.i], h = (p && p.h) || [], u = h.length ? h[h.length - 1][1] : null; if (n.u && (!u || Math.abs(n.u - u) / u > 0.02)) h = h.concat([[hoy, Math.round(n.u)]]).slice(-6); m[n.i] = Object.assign({}, p, n, { v1: (p && p.v1) || hoy, v2: hoy, h: h }); });
        return Object.keys(m).map(function (k) { return m[k]; }).filter(function (a) { return dias(a.v2, hoy) <= ((completos || {})[a.s + a.o] ? 2 : 30); });
    }

    /* ---------- operaciones (se guardan en inm/<empresa>/propiedad) ---------- */
    function etapa(id) { return (ETAPAS.filter(function (e) { return e[0] === id; })[0] || ETAPAS[0])[1]; }
    /* Cómo va un contrato firmado: pagos hechos contra lo pactado, saldo real, Airbnb real y cuánto falta para el banco. */
    function avance(op, hoy) {
        var c = calcular(op.x, op.s), pagos = (op.pagos || []).reduce(function (a, p) { return a + num(p.m); }, 0), entro = (op.ingresos || []).reduce(function (a, p) { return a + num(p.m); }, 0), o = { c: c, pagado: pagos, entro: entro, saldo: Math.max(0, (c.precio || 0) - pagos), nIngresos: (op.ingresos || []).length };
        if (op.firma) { o.fin = sumarMeses(op.firma, op.s.meses); o.faltan = dias(hoy, o.fin); var n = 0; while (n < op.s.meses && sumarMeses(op.firma, n) <= hoy) n++; o.debia = Math.min((c.inicial || 0) + n * (c.pago || 0), c.precio || 0); o.atraso = Math.max(0, r2(o.debia - pagos)); o.avisoBanco = op.etapa === "firmado" && o.faltan <= 180; }
        return o;
    }
    /* Lo que se guarda: un documento más de los inmuebles de Pavel Corp, marcado con su etapa. inmuebles.js no lo mezcla con los inmuebles alquilados a terceros. */
    function aPropiedad(op) {
        return { nombre: String(op.nombre || "Departamento").slice(0, 80), direccion: String(op.zona || "").slice(0, 160), ciudad: String(op.ciudad || "").slice(0, 60), tenencia: "compromiso", etapa: op.etapa || "elegido",
            compromiso: JSON.stringify({ x: op.x, s: op.s, firma: op.firma || "", link: op.link || "", foto: op.foto || "", contacto: op.contacto || "", tel: op.tel || "", nota: op.nota || "", pagos: op.pagos || [], ingresos: op.ingresos || [] }) };
    }
    function deDoc(id, d) { var j = {}; try { j = JSON.parse(d.compromiso || "{}"); } catch (e) { /* queda vacío */ } return Object.assign({ x: {}, s: {}, pagos: [], ingresos: [] }, j, { id: id, nombre: d.nombre, zona: d.direccion, ciudad: d.ciudad, etapa: d.etapa || "elegido", actualizado: d.actualizado }); }

    function telWa(t, id) { var p = pais(id), d = String(t || "").replace(/\D/g, "").replace(/^00/, ""), m = p.telLocal.exec(d); if (m) d = p.tel + m[1]; return /^\d{10,15}$/.test(d) ? d : null; }
    /* Mensaje para el dueño. Solo arma el texto: lo manda la persona desde su WhatsApp. */
    function propuesta(op, firma) {
        var c = calcular(op.x, op.s), n = op.s.meses; if (!c.precio) return "";
        return "Hola" + (op.contacto ? ", " + String(op.contacto).split(" · ")[0] : "") + ". Le escribo de " + (firma || "Pavel Corp") + " por el departamento" + (op.zona ? " en " + op.zona : "") + ".\n\nNos interesa comprarlo y le proponemos una forma que le asegura un ingreso desde el primer mes:\n\n" +
            "• Precio de venta acordado: " + usd(c.precio) + ", fijo.\n" + (c.inicial ? "• Al firmar: " + usd(c.inicial) + ".\n" : "") +
            "• Durante " + n + " meses le pagamos " + usd(c.pago) + " por mes, más que un alquiler normal. Todo lo pagado se descuenta del precio: son " + usd(c.pagado) + ".\n" +
            "• Al mes " + n + " le pagamos el saldo, " + usd(c.saldo) + ", con un crédito del banco.\n• Mientras tanto el departamento queda a nuestro cuidado y nosotros pagamos expensas y servicios.\n• El contrato nos permite alquilarlo por estadías cortas.\n\n¿Podemos coordinar una visita esta semana para conversarlo?";
    }
    var CONTRATO = [
        "Precio de venta fijo y en qué moneda se paga, para que no suba en los 18 meses.", "Que cada pago descuenta del precio, con recibo que lo diga.", "Permiso escrito para subalquilar por noches (Airbnb), y que el reglamento del edificio lo acepte.",
        "Qué pasa si el banco no aprueba: cuánto devuelve el dueño y en qué plazo, o más meses para pagar.", "Qué pasa si el dueño se arrepiente: devolución de todo lo pagado más una multa.", "Que el dueño no pueda venderlo ni hipotecarlo, y dejarlo anotado en el registro de la propiedad.",
        "Certificado de que no tiene hipoteca, embargo ni deudas de impuestos o expensas.", "Una preaprobación del banco a nombre de la empresa antes de firmar."
    ];
    var API = { PAISES: PAISES, pais: pais, CAMPOS: CAMPOS, ETAPAS: ETAPAS, VER: VER, CONTRATO: CONTRATO, supuestos: supuestos, cuota: cuota, tarifaDe: tarifaDe, airbnb: airbnb, ocupacionPara: ocupacionPara, calcular: calcular, planPagos: planPagos, dormDe: dormDe, enObra: enObra, aUsd: aUsd, creible: creible, mercado: mercado, rentaDe: rentaDe,
        evaluar: evaluar, pistas: pistas, juntar: juntar, etapa: etapa, avance: avance, aPropiedad: aPropiedad, deDoc: deDoc, telWa: telWa, propuesta: propuesta, usd: usd, pct: pct, num: num, dias: dias, sumarMeses: sumarMeses, mediana: mediana, sinTildes: sinTildes };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.DEPTOS = API;
})(this);
