/* Datos de Hybrid y Xtreme para los módulos compartidos del centro de mando (provisorio, pedido del director 14/12/2026).
   Mientras Hybrid no tenga su ERP conectado, este adaptador responde las mismas consultas que el MCP de Calistenia
   Bolivia (reporte_ventas, listar_ventas, clientes_por_vencer…) con lo que exporta Xperto:
   - hy_xperto: detalle de cada venta (cliente, paquete, monto…), lo manda el agente v2 de la computadora de Xperto.
   - hx_diario / hx_mensual: totales por día y por mes (agente v1), para los meses que todavía no tienen detalle.
   Lo que Xperto no tiene (asistencia, molinetes…) responde vacío: NUNCA datos de Calistenia. Solo Dirección General
   puede leer estas colecciones (reglas). La lógica sin pantalla está en HY_LOGICA (se prueba en pruebas/hy-datos.test.js). */
(function (raiz) {
    "use strict";
    var SUCURSALES = ["Hybrid", "Hybrid Central", "Xtreme Paraguá"];
    var llano = function (s) { return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); };
    var slug = function (s) { return llano(s).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, ""); };
    var num = function (s) { var n = Number(String(s == null ? "" : s).replace(/,/g, "")); return isFinite(n) ? n : 0; };
    var iso = function (s) { var m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s || ""); return m ? m[3] + "-" + m[2] + "-" + m[1] : (/^\d{4}-\d{2}-\d{2}/.test(s || "") ? String(s).slice(0, 10) : null); };

    /* Días que dura un paquete según su nombre (mismo criterio que Paraguay). */
    function duracion(nombre) {
        var n = llano(nombre);
        if (/anual|12 meses|1 ano/.test(n)) return 365;
        if (/semestr|6 meses/.test(n)) return 180;
        if (/trimestr|3 meses/.test(n)) return 90;
        if (/2 meses|bimestr/.test(n)) return 60;
        if (/quincen|15 dias/.test(n)) return 15;
        if (/semana|7 dias/.test(n)) return 7;
        if (/\bdia\b|diario|pase|clase suelta|1 dia/.test(n)) return 1;
        return 30;
    }
    /* Columnas del «Registro general de ventas»: número, fecha, monto y saldo tienen lugar fijo (como en el agente);
       el resto se busca por el nombre de la cabecera. */
    function columnas(cab) {
        var c = (cab || []).map(llano), busca = function (re, no) { for (var i = 0; i < c.length; i++) if (c[i] && re.test(c[i]) && !(no && no.test(c[i]))) return i; return -1; };
        return {
            numero: 9, fecha: 11, monto: 13, saldo: 15,
            cliente: busca(/cliente|socio|nombre|razon social|alumno/, /vendedor|usuario|cajer|producto|sucursal/),
            ci: busca(/^c\.?i\.?$|carnet|documento|nit|cedula|cod(igo)? cliente/),
            paquete: busca(/producto|paquete|plan|membres|descrip|concepto|servicio|articulo|detalle/, /cliente/),
            cajero: busca(/vendedor|usuario|cajer|atendid|responsable|registrad/),
            inicio: busca(/inicio|desde|fecha ini/),
            fin: busca(/venc|hasta|fecha fin|expira|termina/),
            telefono: busca(/telef|celular|movil|whatsapp/)
        };
    }
    /* Docs de hy_xperto (tipo ventas) → lista de ventas { k, f, suc, t, saldo, cl, cn, paq, caj, fin, tel }. */
    function ventasDe(docs) {
        var out = {};
        (docs || []).forEach(function (d) {
            if (!d || d.tipo !== "ventas") return;
            var col = columnas(d.cabecera), val = function (r, i) { return i >= 0 ? String(r[i] || "").trim() : ""; };
            (d.filas || []).forEach(function (txt) {
                var r; try { r = typeof txt === "string" ? JSON.parse(txt) : txt; } catch (e) { return; }
                var f = iso(r[col.fecha]); if (!f || !/^\d+$/.test(val(r, col.numero))) return;
                var cn = val(r, col.cliente), ci = val(r, col.ci), paq = val(r, col.paquete) || "Venta";
                var dur = duracion(paq), fin = iso(val(r, col.fin));
                if (!fin) { var x = new Date(iso(val(r, col.inicio)) || f); x.setUTCDate(x.getUTCDate() + dur); fin = x.toISOString().slice(0, 10); }
                out[d.sucursal + "|" + val(r, col.numero)] = { k: d.sucursal + "|" + val(r, col.numero), f: f, suc: d.sucursal, t: num(r[col.monto]), saldo: num(r[col.saldo]),
                    cl: ci || (cn ? slug(cn) : null), cn: cn || null, paq: paq, caj: val(r, col.cajero) || null, fin: fin, tel: val(r, col.telefono) || null };
            });
        });
        return Object.keys(out).map(function (k) { return out[k]; }).sort(function (a, b) { return a.f.localeCompare(b.f); });
    }
    /* Ventas "de resumen" para los días y meses sin detalle: una fila por día y sucursal (hx_diario) o por mes (hx_mensual). */
    function conResumen(ventas, diario, mensual) {
        var conDet = {}; ventas.forEach(function (v) { conDet[v.suc + "|" + v.f.slice(0, 7)] = 1; });
        var dias = {}, out = ventas.slice();
        (diario || []).forEach(function (d) {
            if (!d || !d.fecha || conDet[d.sucursal + "|" + d.fecha.slice(0, 7)]) return;
            dias[d.sucursal + "|" + d.fecha.slice(0, 7)] = 1;
            out.push({ k: "dia|" + d.sucursal + "|" + d.fecha, f: d.fecha, suc: d.sucursal, t: num(d.ingresos), n: Math.max(1, d.ventas || 0), resumen: 1 });
        });
        (mensual || []).forEach(function (m) {
            if (!m || !m.mes || conDet[m.sucursal + "|" + m.mes] || dias[m.sucursal + "|" + m.mes]) return;
            out.push({ k: "mes|" + m.sucursal + "|" + m.mes, f: m.mes + "-01", suc: m.sucursal, t: num(m.ingresos), n: 0, resumen: 1, soloMes: 1 });
        });
        return out.sort(function (a, b) { return a.f.localeCompare(b.f); });
    }
    function reporteVentas(lista, a, hoy) {
        var por = a.agrupar_por || "dia", desde = String(a.desde || "2000-01-01"), hasta = String(a.hasta || hoy), g = {}, tot = { total: 0, ventas: 0 };
        lista.forEach(function (v) {
            if (v.f < desde.slice(0, v.soloMes ? 7 : 10) + (v.soloMes ? "-01" : "") || v.f > hasta) return;
            if (v.soloMes && por === "dia") return;      // un mes sin días no se reparte entre días
            var n = v.resumen ? (v.n || 0) : 1, k = por === "mes" ? v.f.slice(0, 7) : por === "sucursal" ? v.suc : por === "paquete" ? (v.paq || "Sin detalle") : por === "cajero" ? (v.caj || "Sin cajero") : v.f;
            var x = g[k] || (g[k] = { grupo: k, ventas: 0, total: 0, efectivo: 0, tarjeta: 0, transferencia: 0, cheque: 0, qr: 0 });
            x.ventas += n; x.total += v.t; tot.total += v.t; tot.ventas += n;
        });
        var filas = Object.keys(g).map(function (k) { g[k].total = Math.round(g[k].total); return g[k]; });
        filas.sort(function (x, y) { return por === "dia" || por === "mes" ? String(x.grupo).localeCompare(String(y.grupo)) : y.total - x.total; });
        return { desde: a.desde, hasta: a.hasta, agrupado_por: por, moneda: "Bs", totales: { total: Math.round(tot.total), ventas: tot.ventas }, filas: filas };
    }
    /* La última membresía de cada cliente (solo ventas con detalle y cliente). */
    function membresias(ventas) {
        var por = {};
        ventas.forEach(function (v) {
            if (v.resumen || !v.cl || !(v.t > 0)) return;
            var x = { key_usuario: v.cl, cliente: v.cn || "Cliente", sucursal: v.suc, paquete: v.paq, fecha_inicio: v.f, fecha_fin: v.fin, telefono: v.tel, correo: null };
            if (!por[v.cl] || por[v.cl].fecha_fin < x.fecha_fin) por[v.cl] = x;
        });
        return Object.keys(por).map(function (k) { return por[k]; });
    }
    function dif(a, b) { return Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 864e5); }
    function pagina(lista, a) { var off = Number(a.offset) || 0, lim = Number(a.limite) || 50; return { total: lista.length, filas: lista.slice(off, off + lim), siguiente_offset: off + lim < lista.length ? off + lim : null }; }
    function herramientas(estado, hoy) {
        var V = function () { return estado.ventas; }, T = function () { return estado.todas; };
        return {
            listar_sucursales: function () { return { result: SUCURSALES.map(function (s) { return { key: "hy-" + slug(s), descripcion: s }; }) }; },
            reporte_ventas: function (a) { return reporteVentas(T(), a, hoy()); },
            listar_ventas: function (a) {
                var d = String(a.desde || "2000-01-01"), h = String(a.hasta || hoy());
                return pagina(V().filter(function (v) { return v.f >= d && v.f <= h; }).map(function (v) {
                    return { key_paquete_venta: v.k, fecha: v.f + " 12:00:00", paquete: v.paq, sucursal: v.suc, precio: Math.round(v.t), cajero: v.caj,
                        clientes: v.cl ? [{ key_usuario: v.cl, cliente: v.cn }] : [], key_usuario: v.cl, cliente: v.cn };
                }), a);
            },
            listar_paquetes: function () {
                var p = {}; V().forEach(function (v) { if (v.t > 0) { var x = p[v.paq] || (p[v.paq] = { precios: {} }); x.precios[Math.round(v.t)] = (x.precios[Math.round(v.t)] || 0) + 1; x.suc = x.suc || {}; x.suc[v.suc] = 1; } });
                return { filas: Object.keys(p).map(function (k) { var pr = Object.keys(p[k].precios).sort(function (a, b) { return p[k].precios[b] - p[k].precios[a]; })[0];
                    return { key: "hy-" + slug(k), descripcion: k, precio: Number(pr) || 0, dias: duracion(k), usa_molinete: false, vendible_en_caja: true, sucursales: Object.keys(p[k].suc) }; }) };
            },
            listar_clientes_activos: function () {
                var h = hoy(), act = membresias(V()).filter(function (m) { return m.fecha_fin >= h; }), ps = {};
                act.forEach(function (m) { ps[m.sucursal] = (ps[m.sucursal] || 0) + 1; });
                return { total: act.length, clientes_por_sucursal: Object.keys(ps).map(function (s) { return { sucursal: s, clientes: ps[s] }; }), filas: [] };
            },
            clientes_por_vencer: function (a) { var h = hoy(), d = Number(a.dias) || 7; return pagina(membresias(V()).filter(function (m) { var x = dif(m.fecha_fin, h); return x >= 0 && x <= d; }).map(function (m) { return Object.assign({ dias_para_vencer: dif(m.fecha_fin, h) }, m); }).sort(function (x, y) { return x.fecha_fin.localeCompare(y.fecha_fin); }), a); },
            clientes_vencidos: function (a) { var h = hoy(), d = Number(a.dias) || 30; return pagina(membresias(V()).filter(function (m) { var x = dif(h, m.fecha_fin); if (a.desde || a.hasta) return x > 0 && (!a.desde || m.fecha_fin >= a.desde) && (!a.hasta || m.fecha_fin <= a.hasta); return x > 0 && x <= d; }).map(function (m) { return Object.assign({ dias_vencido: dif(h, m.fecha_fin) }, m); }).sort(function (x, y) { return y.fecha_fin.localeCompare(x.fecha_fin); }), a); }
        };
    }
    var L = { SUCURSALES: SUCURSALES, duracion: duracion, columnas: columnas, ventasDe: ventasDe, conResumen: conResumen, reporteVentas: reporteVentas, membresias: membresias, herramientas: herramientas };
    if (typeof module === "object" && module.exports) { module.exports = L; return; }
    raiz.HY_LOGICA = L;

    if (raiz.CM_PAIS !== "hybrid") return;

    /* ---------- en la página: carga de Firestore e instalación sobre CM.llamar ---------- */
    function hoy() { try { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); } catch (e) { return new Date().toISOString().slice(0, 10); } }
    var estado = { ventas: [], todas: [] }, promesa = null;
    function leer(db, col) { return db.collection(col).get().then(function (q) { var l = []; q.forEach(function (d) { l.push(d.data()); }); return l; }, function () { return []; }); }
    function listo() {
        if (promesa) return promesa;
        var esperar = raiz.CMFB && CMFB.listo ? CMFB.listo : Promise.resolve();
        promesa = esperar.then(function () {
            if (!(raiz.firebase && firebase.apps.length && firebase.auth().currentUser)) return;
            var db = firebase.firestore();
            return Promise.all([leer(db, "hy_xperto"), leer(db, "hx_diario"), leer(db, "hx_mensual")]).then(function (r) {
                estado.ventas = ventasDe(r[0]); estado.todas = conResumen(estado.ventas, r[1], r[2]);
                setTimeout(function () { promesa = null; }, 10 * 60000);   // vuelve a leer cada 10 minutos
            });
        }).catch(function () {});
        return promesa;
    }
    var HERR = herramientas(estado, hoy);
    function vacio(t) { return { filas: [], total: 0, sin_datos_hybrid: true, herramienta: t }; }
    function instalar() {
        var CM = raiz.CM; if (!CM || CM.__hy) return;
        var original = CM.llamar;
        CM.llamar = function (nombre, args) {
            if (/^comercial_|^legal_|^cuentas_por_pagar_/.test(nombre)) return original.call(CM, nombre, args);   // datos propios (Firestore)
            var h = HERR[nombre]; if (!h) return Promise.resolve(vacio(nombre));
            return listo().then(function () { return h(args || {}); });
        };
        CM.conSesion = function () { return true; };      // Hybrid no usa la sesión del MCP de Calistenia
        CM.iniciarSesion = function () {};
        CM.__hy = true;
    }
    instalar();
    document.addEventListener("DOMContentLoaded", function () { if (raiz.CM && !raiz.CM.__hy) instalar(); });
    raiz.HY_DATOS = { listo: listo, estado: estado };
})(typeof window !== "undefined" ? window : this);
