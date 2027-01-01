/* =====================================================================================================
   Inmobiliarias del grupo · lógica (sin pantalla; se prueba en pruebas/inmuebles.test.js).
   Empresas que viven de alquilar:
   - Pavel Corp (Bolivia: Pavelcorp SRL · Paraguay: Proverbios EAS): inmuebles propios alquilados a terceros.
   - S&P (Paraguay y Bolivia): plazas comerciales, propias o alquiladas a un dueño, que se desarrollan y se alquilan
     por local.
   El mismo módulo sirve a todas; cada una guarda sus datos aparte (inm/<empresa>/…) y nunca se mezclan.
   Datos:
     propiedad: { id, nombre, direccion, ciudad, tenencia: "propia" | "alquilada", costoAlquiler, costoFijo, finTenencia }
     unidad:    { id, propiedad, nombre, tipo, m2, rentaLista }          (lo que se alquila: un local, un depto, una casa)
     contrato:  { id, unidad, inquilino, telefono, monto, moneda: "local" | "USD", diaPago, inicio, fin, garantia, ajuste, estado }
     cobro:     { id, contrato, mes: "AAAA-MM", monto, fecha, forma, nota }
   Fechas en "AAAA-MM-DD". Los montos en dólares se muestran aparte: no se suman con la moneda local.
   ===================================================================================================== */
(function (raiz) {
    "use strict";

    var EMPRESAS = {
        "pavel-bo": { id: "pavel-bo", deptos: true, logo: "pavelcorp-logo.webp", grupo: "Pavel Corp", nombre: "Pavel Corp · Bolivia", razon: "Pavelcorp SRL", pais: "bolivia", moneda: "Bs", rubro: "inmuebles", erp: "ae537242-6516-4b36-bcab-0be659f654e4" },
        "pavel-py": { id: "pavel-py", deptos: true, logo: "proverbios-logo.webp", grupo: "Pavel Corp", nombre: "Pavel Corp · Paraguay", razon: "Proverbios EAS", pais: "paraguay", moneda: "Gs", rubro: "inmuebles", erp: "d15b47c3-7eb4-44c8-b18e-b350bf0b62d2" },
        /* S&P Desarrolladora y SIP son la misma empresa (director, 25/12/2026). */
        "sp-py": { id: "sp-py", logo: "sp-logo.webp", grupo: "S&P", nombre: "S&P · Paraguay", razon: "S&P", pais: "paraguay", moneda: "Gs", rubro: "plazas", erp: "0e6be641-9ab9-46e0-977c-ccb132342bdc", buscador: "py" },
        /* Pedida por el director el 25/12/2026. Falta crear la empresa en el ERP: cuando exista, poner su key en «erp». */
        "sp-bo": { id: "sp-bo", logo: "sp-logo.webp", grupo: "S&P", nombre: "S&P · Bolivia", razon: "S&P", pais: "bolivia", moneda: "Bs", rubro: "plazas", erp: null, buscador: "bo" }
    };
    /* Palabras de cada rubro: en Pavel Corp se habla de inmuebles; en S&P, de plazas y locales. */
    var TEXTOS = {
        inmuebles: { propiedad: "Inmueble", propiedades: "Inmuebles", unidad: "Unidad", unidades: "Unidades", tipos: ["Casa", "Departamento", "Local comercial", "Oficina", "Galpón", "Terreno", "Otro"] },
        plazas: { propiedad: "Plaza", propiedades: "Plazas", unidad: "Local", unidades: "Locales", tipos: ["Local comercial", "Isla o góndola", "Patio de comidas", "Oficina", "Depósito", "Estacionamiento", "Otro"] }
    };
    var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

    function empresa(id) { return EMPRESAS[String(id || "")] || null; }
    function textos(e) { return TEXTOS[(e && e.rubro) || "inmuebles"]; }
    function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
    function r2(n) { return Math.round(num(n) * 100) / 100; }
    function mesDe(iso) { return String(iso || "").slice(0, 7); }
    function mesTexto(m) { var p = String(m || "").split("-"); return MESES[+p[1] - 1] ? MESES[+p[1] - 1] + " " + p[0] : m; }
    function diasMes(anio, mes) { return new Date(Date.UTC(anio, mes, 0)).getUTCDate(); }
    function mesMas(m, n) { var a = +m.slice(0, 4), b = +m.slice(5, 7) - 1 + n; a += Math.floor(b / 12); b = ((b % 12) + 12) % 12; return a + "-" + String(b + 1).padStart(2, "0"); }
    function dias(a, b) { return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5); }

    /* ¿El contrato corre en ese mes? Cuenta si el mes toca el período del contrato y no está terminado antes. */
    function vigenteEnMes(c, mes) {
        if (!c || !c.inicio) return false;
        if (mesDe(c.inicio) > mes) return false;
        var fin = c.estado === "terminado" ? (c.terminado || c.fin || "") : (c.fin || "");
        return !fin || mesDe(fin) >= mes;
    }
    function vigenteHoy(c, hoy) {
        if (!c || !c.inicio || c.estado === "terminado" || c.inicio > hoy) return false;
        return !c.fin || c.fin >= hoy;
    }
    /* Día en que vence la cuota de un mes (si el día de pago no existe en ese mes, el último día). */
    function vence(c, mes) {
        var a = +mes.slice(0, 4), m = +mes.slice(5, 7), d = Math.min(Math.max(1, Math.round(num(c.diaPago)) || 5), diasMes(a, m));
        return mes + "-" + String(d).padStart(2, "0");
    }

    /* Suma por moneda: { local, usd }. Nunca se mezclan. */
    function bolsa() { return { local: 0, usd: 0 }; }
    function sumar(b, moneda, monto) { if (moneda === "USD") b.usd = r2(b.usd + num(monto)); else b.local = r2(b.local + num(monto)); return b; }

    /* Cuotas de un mes: una por contrato vigente → { contrato, unidad, propiedad, inquilino, moneda, debe, cobrado, saldo, vence, estado }
       estado: "pagado" | "parcial" | "atrasado" (venció y debe) | "pendiente". */
    function cuotasMes(d, mes, hoy) {
        var un = indice(d.unidades), pr = indice(d.propiedades), porContrato = {};
        (d.cobros || []).forEach(function (x) { if (x.mes === mes) porContrato[x.contrato] = r2((porContrato[x.contrato] || 0) + num(x.monto)); });
        return (d.contratos || []).filter(function (c) { return vigenteEnMes(c, mes); }).map(function (c) {
            var u = un[c.unidad] || {}, p = pr[u.propiedad] || {}, debe = r2(c.monto), cob = r2(porContrato[c.id] || 0), saldo = r2(Math.max(0, debe - cob)), v = vence(c, mes);
            var estado = saldo <= 0.005 ? "pagado" : v < hoy ? "atrasado" : cob > 0 ? "parcial" : "pendiente";
            return { contrato: c.id, unidad: u.nombre || "", propiedad: p.nombre || "", inquilino: c.inquilino || "", telefono: c.telefono || "", moneda: c.moneda === "USD" ? "USD" : "local",
                debe: debe, cobrado: cob, saldo: saldo, vence: v, estado: estado, diasAtraso: estado === "atrasado" ? dias(v, hoy) : 0 };
        }).sort(function (a, b) { return a.vence < b.vence ? -1 : a.vence > b.vence ? 1 : a.inquilino.localeCompare(b.inquilino); });
    }
    function indice(l) { var m = {}; (l || []).forEach(function (x) { if (x && x.id) m[x.id] = x; }); return m; }

    /* Lo que quedó sin cobrar de meses anteriores (hasta 12 meses atrás). */
    function atrasados(d, hoy, mesesAtras) {
        var out = [], mes = mesDe(hoy);
        for (var i = 1; i <= (mesesAtras || 12); i++) cuotasMes(d, mesMas(mes, -i), hoy).forEach(function (q) { if (q.saldo > 0.005) out.push(Object.assign({ mes: mesMas(mes, -i) }, q)); });
        return out.sort(function (a, b) { return a.vence < b.vence ? -1 : 1; });
    }

    /* Ocupación: una unidad está ocupada si tiene un contrato vigente hoy. */
    function ocupacion(d, hoy) {
        var ocupadas = {}; (d.contratos || []).forEach(function (c) { if (vigenteHoy(c, hoy)) ocupadas[c.unidad] = c; });
        var pr = indice(d.propiedades), lista = (d.unidades || []).map(function (u) {
            var c = ocupadas[u.id] || null;
            return { id: u.id, nombre: u.nombre || "", propiedad: (pr[u.propiedad] || {}).nombre || "", idPropiedad: u.propiedad || "", tipo: u.tipo || "", m2: num(u.m2), rentaLista: num(u.rentaLista),
                ocupada: !!c, inquilino: c ? c.inquilino || "" : "", monto: c ? num(c.monto) : 0, moneda: c && c.moneda === "USD" ? "USD" : "local", fin: c ? c.fin || "" : "" };
        });
        var total = lista.length, oc = lista.filter(function (x) { return x.ocupada; }).length, m2 = 0, m2oc = 0;
        lista.forEach(function (x) { m2 += x.m2; if (x.ocupada) m2oc += x.m2; });
        return { unidades: lista, total: total, ocupadas: oc, vacias: total - oc, pct: total ? Math.round(oc / total * 100) : null, m2: m2, m2Ocupados: m2oc,
            rentaPerdida: r2(lista.filter(function (x) { return !x.ocupada; }).reduce(function (a, x) { return a + x.rentaLista; }, 0)) };
    }

    /* Contratos de alquiler que terminan pronto (y los que ya terminaron y siguen figurando activos). */
    function porVencer(d, hoy, diasAviso) {
        var un = indice(d.unidades), pr = indice(d.propiedades), out = [];
        (d.contratos || []).forEach(function (c) {
            if (c.estado === "terminado" || !c.fin) return;
            var faltan = dias(hoy, c.fin); if (faltan > (diasAviso || 90)) return;
            var u = un[c.unidad] || {};
            out.push({ tipo: "contrato", id: c.id, que: (u.nombre || "") + " · " + (c.inquilino || ""), propiedad: (pr[u.propiedad] || {}).nombre || "", fin: c.fin, faltan: faltan, vencido: faltan < 0 });
        });
        /* plazas o inmuebles que alquilamos nosotros: cuándo termina nuestro contrato con el dueño */
        (d.propiedades || []).forEach(function (p) {
            if (p.tenencia !== "alquilada" || !p.finTenencia) return;
            var faltan = dias(hoy, p.finTenencia); if (faltan > Math.max(diasAviso || 90, 180)) return;
            out.push({ tipo: "tenencia", id: p.id, que: "Nuestro contrato con el dueño", propiedad: p.nombre || "", fin: p.finTenencia, faltan: faltan, vencido: faltan < 0 });
        });
        return out.sort(function (a, b) { return a.faltan - b.faltan; });
    }

    /* Resultado por propiedad (plaza o inmueble): lo contratado por mes contra lo que cuesta tenerla. Solo moneda local;
       lo contratado en dólares se informa aparte. */
    function porPropiedad(d, hoy) {
        var oc = ocupacion(d, hoy);
        return (d.propiedades || []).map(function (p) {
            var us = oc.unidades.filter(function (u) { return u.idPropiedad === p.id; }), renta = bolsa();
            us.forEach(function (u) { if (u.ocupada) sumar(renta, u.moneda, u.monto); });
            var costo = r2((p.tenencia === "alquilada" ? num(p.costoAlquiler) : 0) + num(p.costoFijo));
            return { id: p.id, nombre: p.nombre || "", tenencia: p.tenencia === "alquilada" ? "alquilada" : "propia", unidades: us.length, ocupadas: us.filter(function (u) { return u.ocupada; }).length,
                pct: us.length ? Math.round(us.filter(function (u) { return u.ocupada; }).length / us.length * 100) : null,
                renta: renta.local, rentaUsd: renta.usd, costo: costo, margen: r2(renta.local - costo) };
        }).sort(function (a, b) { return b.renta - a.renta; });
    }

    /* Tablero del mes. */
    function resumen(d, hoy) {
        var mes = mesDe(hoy), cuotas = cuotasMes(d, mes, hoy), oc = ocupacion(d, hoy), atr = atrasados(d, hoy);
        var contratado = bolsa(), cobrado = bolsa(), porCobrar = bolsa(), vencido = bolsa();
        cuotas.forEach(function (q) { sumar(contratado, q.moneda, q.debe); sumar(cobrado, q.moneda, Math.min(q.cobrado, q.debe)); sumar(porCobrar, q.moneda, q.saldo); if (q.estado === "atrasado") sumar(vencido, q.moneda, q.saldo); });
        atr.forEach(function (q) { sumar(vencido, q.moneda, q.saldo); });
        var props = porPropiedad(d, hoy), costo = r2(props.reduce(function (a, p) { return a + p.costo; }, 0));
        return { mes: mes, cuotas: cuotas, ocupacion: oc, contratado: contratado, cobrado: cobrado, porCobrar: porCobrar, vencido: vencido,
            morosos: unicos(cuotas.filter(function (q) { return q.estado === "atrasado"; }).concat(atr).map(function (q) { return q.contrato; })).length,
            pctCobrado: contratado.local > 0 ? Math.round(cobrado.local / contratado.local * 100) : null,
            costo: costo, margen: r2(contratado.local - costo), propiedades: props, porVencer: porVencer(d, hoy, 90), atrasados: atr };
    }
    function unicos(l) { var m = {}; return l.filter(function (x) { if (m[x]) return false; m[x] = 1; return true; }); }

    /* Revisa un formulario antes de guardar. Devuelve el texto del error o "". */
    function validar(tipo, x, d) {
        x = x || {};
        if (tipo === "propiedad") {
            if (!String(x.nombre || "").trim()) return "Falta el nombre.";
            if (x.tenencia === "alquilada" && !(num(x.costoAlquiler) > 0)) return "Si es alquilada, poné cuánto pagamos de alquiler por mes.";
        }
        if (tipo === "unidad") {
            if (!x.propiedad) return "Elegí a qué pertenece.";
            if (!String(x.nombre || "").trim()) return "Falta el nombre o número.";
        }
        if (tipo === "contrato") {
            if (!x.unidad) return "Elegí qué se alquila.";
            if (!String(x.inquilino || "").trim()) return "Falta el nombre del inquilino.";
            if (!(num(x.monto) > 0)) return "Falta el monto del alquiler.";
            if (!/^\d{4}-\d{2}-\d{2}$/.test(x.inicio || "")) return "Falta la fecha de inicio.";
            if (x.fin && x.fin < x.inicio) return "La fecha de fin es anterior al inicio.";
            var d1 = Math.round(num(x.diaPago)); if (!(d1 >= 1 && d1 <= 31)) return "El día de pago va del 1 al 31.";
            /* una unidad no puede tener dos contratos activos que se pisen */
            var choque = ((d && d.contratos) || []).filter(function (c) { return c.id !== x.id && c.unidad === x.unidad && c.estado !== "terminado" && (!c.fin || c.fin >= x.inicio) && (!x.fin || c.inicio <= x.fin); })[0];
            if (choque) return "Esa unidad ya tiene un contrato activo en esas fechas (" + (choque.inquilino || "") + "). Terminá ese contrato primero.";
        }
        if (tipo === "cobro") {
            if (!x.contrato) return "Falta el contrato.";
            if (!/^\d{4}-\d{2}$/.test(x.mes || "")) return "Falta el mes que se cobra.";
            if (!(num(x.monto) > 0)) return "Falta el monto cobrado.";
            if (!/^\d{4}-\d{2}-\d{2}$/.test(x.fecha || "")) return "Falta la fecha del cobro.";
        }
        return "";
    }

    function plata(n, moneda) { return (moneda || "") + " " + Math.round(num(n)).toLocaleString("es-BO"); }
    /* "Bs 12.000 + USD 500" */
    function bolsaTexto(b, moneda) { var t = []; if (b.local || !b.usd) t.push(plata(b.local, moneda)); if (b.usd) t.push(plata(b.usd, "USD")); return t.join(" + "); }

    var API = { EMPRESAS: EMPRESAS, empresa: empresa, textos: textos, MESES: MESES, mesDe: mesDe, mesTexto: mesTexto, mesMas: mesMas, dias: dias, vence: vence, vigenteEnMes: vigenteEnMes, vigenteHoy: vigenteHoy,
        cuotasMes: cuotasMes, atrasados: atrasados, ocupacion: ocupacion, porVencer: porVencer, porPropiedad: porPropiedad, resumen: resumen, validar: validar, plata: plata, bolsaTexto: bolsaTexto, r2: r2 };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.INM = API;
})(this);
