/* =====================================================================================================
   Puntos de equilibrio · lógica (sin pantalla; se prueba en pruebas/puntos.test.js).
   Lee una planilla de Google Sheets (CSV), la limpia y la ordena: encabezados, filas sin vacíos, columnas con números,
   totales y las cifras clave (punto de equilibrio, costos fijos, préstamos, intereses…).
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    /* ---------- enlace de Google Sheets → dirección del CSV ---------- */
    function idDe(url) { var m = /\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/.exec(String(url || "")); return m ? m[1] : null; }
    function gidDe(url) { var m = /[#?&]gid=(\d+)/.exec(String(url || "")); return m ? m[1] : null; }
    function urlCsv(url) {
        var id = idDe(url); if (!id) return null; var gid = gidDe(url);
        return "https://docs.google.com/spreadsheets/d/" + id + "/gviz/tq?tqx=out:csv" + (gid ? "&gid=" + gid : "");
    }
    /* Uno o varios enlaces (uno por línea: cada pestaña de la planilla tiene su propio enlace con #gid=). */
    function enlaces(txt) {
        var vistos = {};
        return String(txt || "").split(/[\s,]+/).map(function (x) { return x.trim(); }).filter(function (x) {
            var k = idDe(x) && (idDe(x) + "|" + (gidDe(x) || "")); if (!k || vistos[k]) return false; vistos[k] = 1; return true;
        });
    }

    /* ---------- CSV ---------- */
    function csv(t) {
        var filas = [], fila = [], c = "", q = false, s = String(t || "");
        for (var i = 0; i < s.length; i++) {
            var ch = s[i];
            if (q) { if (ch === '"') { if (s[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
            else if (ch === '"') q = true;
            else if (ch === ",") { fila.push(c); c = ""; }
            else if (ch === "\n" || ch === "\r") { if (ch === "\r" && s[i + 1] === "\n") i++; fila.push(c); filas.push(fila); fila = []; c = ""; }
            else c += ch;
        }
        if (c !== "" || fila.length) { fila.push(c); filas.push(fila); }
        /* Google junta en el título lo que hay arriba: la leyenda de colores queda pegada al mes («Color Negro  Junio (2026)») */
        if (filas.length) filas[0] = filas[0].map(function (x) { var m = LEYENDA.exec(x); return m ? m[1] : x; });
        return filas;
    }
    var LEYENDA = /^\s*(?:(?:color\s+[a-záéíóúñ]+|pagad[oa]s?|pendientes?|aproximad[oa]s?)\s+)+((?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\s*\(\s*20\d\d\s*\)\s*)$/i;

    /* ---------- números: "Bs 1.234,56", "$1,234.56", "12%", "(500)", "-1.200" ---------- */
    function numero(v) {
        var t = String(v == null ? "" : v).trim(); if (!t) return null;
        if (/^\d{4}-\d{1,2}-\d{1,2}|^\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}$/.test(t)) return null;   // fechas
        var pct = /%\s*$/.test(t), neg = /^\(.*\)$/.test(t) || /^-|^−/.test(t.replace(/^[^\d(−-]*/, ""));
        var d = t.replace(/[^\d.,]/g, "");
        if (!/\d/.test(d)) return null;
        if (/[a-zA-Z]{4,}/.test(t.replace(/(usd|bs|gs|pyg|bob|us\$)/gi, ""))) return null;   // texto con algún número adentro
        var p = d.lastIndexOf("."), c = d.lastIndexOf(",");
        if (p >= 0 && c >= 0) d = p > c ? d.replace(/,/g, "") : d.replace(/\./g, "").replace(",", ".");
        else if (c >= 0) d = /^\d{1,3}(,\d{3})+$/.test(d) ? d.replace(/,/g, "") : d.replace(/,/g, ".");
        else if (p >= 0 && /^\d{1,3}(\.\d{3})+$/.test(d)) d = d.replace(/\./g, "");
        var n = Number(d); if (!isFinite(n)) return null;
        n = neg ? -n : n;
        return { n: n, pct: pct };
    }

    /* ---------- ordenar una hoja ---------- */
    function ordenar(filas) {
        /* «-», «–» o «—» solo es como la planilla escribe un mes sin monto: vale vacío (si no, la columna no se toma como números) */
        filas = (filas || []).map(function (f) { return f.map(function (x) { var t = String(x == null ? "" : x).trim(); return /^[-–—]+$/.test(t) ? "" : t; }); })
            .filter(function (f) { return f.some(function (x) { return x !== ""; }); });
        if (!filas.length) return { titulo: "", cab: [], filas: [], num: [], totales: [], prom: [], claves: [] };
        var ancho = Math.max.apply(null, filas.map(function (f) { return f.length; }));
        filas = filas.map(function (f) { while (f.length < ancho) f.push(""); return f; });
        /* columnas vacías fuera */
        var usar = []; for (var j = 0; j < ancho; j++) if (filas.some(function (f) { return f[j] !== ""; })) usar.push(j);
        filas = filas.map(function (f) { return usar.map(function (j) { return f[j]; }); });
        /* título: una primera fila con un solo texto */
        var titulo = "";
        if (filas.length > 2 && filas[0].filter(function (x) { return x; }).length === 1 && !numero(filas[0].filter(function (x) { return x; })[0])) titulo = filas.shift().filter(function (x) { return x; })[0];
        /* encabezado: la primera fila que es casi toda texto */
        var cab = filas[0], esCab = cab.filter(function (x) { return x && !numero(x); }).length >= Math.max(1, Math.ceil(cab.filter(function (x) { return x; }).length * 0.6));
        if (esCab && filas.length > 1) filas = filas.slice(1); else cab = cab.map(function (x, i) { return i === 0 ? "Concepto" : "Columna " + (i + 1); });
        /* encabezado limpio: sin el enlace de la planilla de detalle ni los rótulos «Link de Detalle», «Link Oficina»… */
        cab = cab.map(function (x) { return String(x || "").replace(/^.*\bNIT\s*[:.]?\s*\d+\s*/i, "").replace(/https?:\/\/\S+/g, " ").replace(/\blink\s+(de\s+detalle|oficina|atc|entrenadores|limpieza)\b/gi, " ").replace(/\s+/g, " ").trim(); });
        var sinTit = cab.map(function (x) { return !x; });
        cab = cab.map(function (x, i) { return x || (i === 0 ? "Concepto" : "Columna " + (i + 1)); });
        /* columnas numéricas: más de la mitad de sus celdas con valor son números */
        var num = cab.map(function (_, j) {
            /* columna de un mes (o el total) sin ningún monto todavía: igual es de montos (se alinea con las demás) */
            var con = filas.filter(function (f) { return f[j] !== ""; }); if (!con.length) return /enero|febrero|marzo|abril|mayo|junio|julio|agosto|sept?iembre|octubre|noviembre|diciembre|^\s*total/i.test(cab[j]);
            if (SIN_SUMA.test(cab[j])) return false;   // teléfonos, NIT, C.I., N° de fila: no son montos
            return con.filter(function (f) { return numero(f[j]); }).length / con.length >= 0.6;
        });
        /* columna sin título que no es de montos (la marca «ok» de control de la planilla): fuera */
        var queda = cab.map(function (_, j) { return !(j && sinTit[j] && !num[j]); });
        if (queda.some(function (q) { return !q; })) {
            var sel = function (l) { return l.filter(function (_, j) { return queda[j]; }); };
            cab = sel(cab); num = sel(num); filas = filas.map(sel).filter(function (f) { return f.some(function (x) { return x !== ""; }); });
        }
        /* un número suelto sin ningún texto en la fila (anotación fuera de la tabla): no es una cuenta */
        filas = filas.filter(function (f) { return f.some(function (x, j) { return x !== "" && !(j && num[j]); }); });
        /* las filas que ya son «Total» no se suman otra vez (el «TOTAL» puede estar en la 2.ª o 3.ª columna) */
        /* Lista numerada (columna «N°»): una fila sin número que trae montos es el subtotal de un grupo
           («Interes Fijos», «Interes Compuestos»…): se muestra, pero no se suma otra vez. */
        var numerada = /^\s*(n[°ºo]\.?|nro\.?|#)\s*$/i.test(cab[0] || "") && filas.filter(function (f) { return /^\d+$/.test(String(f[0]).trim()); }).length >= 3;
        var esSub = function (f) { return numerada && !String(f[0]).trim() && f.some(function (x, j) { return j && num[j] && numero(x) && numero(x).n; }); };
        var esTotal = function (f) { return esFilaTotal(f, num) || esSub(f); };
        /* Solo se suma una lista de cosas parecidas (préstamos, gastos); no una hoja de conceptos (ingresos, costos, equilibrio). */
        var lista = !filas.some(function (f) { return !esTotal(f) && CLAVE_FILA.test(f[0] || ""); });
        var cuerpo = filas.filter(function (f) { return !esTotal(f); });
        /* columna de lo que puso cada uno (capital, monto, préstamo…): pesa en la tasa promedio */
        var capCols = []; cab.forEach(function (h, j) { if (j && num[j] && /capital|monto|pr[eé]stamo|aporte|invers/i.test(h) && !/tasa|%|inter/i.test(h)) capCols.push(j); });
        var peso = capCols.length ? capCols[0] : -1;
        /* lo que puso cada uno en la moneda del país: los dólares al tipo de cambio del día del banco central
           (BCB en Bolivia, BCP en Paraguay; TC.v), siempre el mismo para todos. Sin ese dato: 6,96 / 7.300. */
        var jTc = -1; cab.forEach(function (h, j) { if (jTc < 0 && /^\s*t\s*\/?\s*c\s*$|tipo de cambio/i.test(h)) jTc = j; });
        var LOC = TC.moneda || "Bs", tcV = TC.v > 0 ? TC.v : (LOC === "Gs" ? 7300 : 6.96);
        var capLocal = function (f) { return capCols.reduce(function (a, j) { var x = numero(f[j]); if (!x || x.pct) return a; return a + (monedaDe(cab[j], f[j], LOC) === "USD" ? x.n * tcV : x.n); }, 0); };
        var prom = cab.map(function () { return false; });
        var totales = cab.map(function (_, j) {
            if (!lista || !num[j] || j === 0 || j === jTc) return null;   // el tipo de cambio no se suma
            var l = cuerpo.map(function (f) { return { x: numero(f[j]), f: f }; }).filter(function (o) { return o.x; });
            if (!l.length) return null;
            /* Tasas (%): no se suman; va el promedio, ponderado por el capital si lo hay. */
            if (l.every(function (o) { return o.x.pct; }) || /tasa/i.test(cab[j])) {
                var sp = 0, sw = 0;
                l.forEach(function (o) { var w = capCols.length ? capLocal(o.f) : 1; if (capCols.length && !w) return; sp += o.x.n * w; sw += w; });
                if (!sw) return null; prom[j] = true;
                return Math.round(sp / sw * 100) / 100;
            }
            return Math.round(l.reduce(function (a, o) { return a + o.x.n; }, 0) * 100) / 100;
        });
        var cl = claves(cab, filas.filter(function (f) { return !esSub(f); }), num, titulo);
        /* Tasa promedio de los inversionistas y lo que en teoría se paga al año de intereses: cada monto (capital en
           dólares, en bolivianos…) por la tasa promedio. Si la tasa es mensual, ×12. */
        /* con dólares y bolivianos: el total de todo en la moneda del país */
        var hayUsd = capCols.some(function (j) { return monedaDe(cab[j], "", LOC) === "USD"; }), hayLoc = capCols.some(function (j) { return monedaDe(cab[j], "", LOC) !== "USD"; });
        if (lista && hayUsd && hayLoc) {
            var todo = Math.round(cuerpo.reduce(function (a, f) { return a + capLocal(f); }, 0) * 100) / 100, enUsd = Math.round(todo / tcV * 100) / 100;
            var tcTxt = fmt(tcV) + (TC.v > 0 ? " (" + (TC.fuente || "banco central") + (TC.fecha ? ", " + TC.fecha.split("-").reverse().join("/") : "") + ")" : " (sin el dato del día: valor fijo)");
            cl.push({ t: "Total invertido", n: todo, txt: LOC + " " + fmt(todo) + " · USD " + fmt(enUsd), suma: true, fuerte: true,
                nota: (LOC === "Gs" ? "Guaraníes" : "Bolivianos") + " + dólares, al tipo de cambio del día " + tcTxt });
            cl.push({ t: "Tipo de cambio del día", n: tcV, txt: LOC + " " + fmt(tcV) + " por dólar",
                nota: TC.v > 0 ? "Oficial del " + (TC.fuente || "banco central") + (TC.fecha ? ", " + TC.fecha.split("-").reverse().join("/") : "") : "Todavía sin el dato del banco central: valor fijo" });
        }
        var tasa = -1; prom.forEach(function (p, j) { if (p && tasa < 0) tasa = j; });
        if (tasa >= 0) {
            var t = totales[tasa], mensual = /mensual|mes\b/i.test(cab[tasa]);
            cl.push({ t: "Tasa de interés promedio" + (mensual ? " (mensual)" : ""), n: t, pct: true, col: cab[tasa], suma: true, prom: true, fuerte: true });
            cab.forEach(function (h, j) {
                if (!j || !num[j] || prom[j] || totales[j] == null || !/capital|monto|pr[eé]stamo|aporte|invers/i.test(h) || /tasa|%|inter/i.test(h)) return;
                /* cada uno con su propia tasa (no el promedio) */
                var ia = cuerpo.reduce(function (a, f) { var c = numero(f[j]), r = numero(f[tasa]); return c && r && !c.pct ? a + c.n * r.n / 100 * (mensual ? 12 : 1) : a; }, 0);
                var mo = monedaDe(h, "", null);
                cl.push({ t: "Interés al año · " + h, n: Math.round(ia * 100) / 100, txt: mo ? mo + " " + fmt(Math.round(ia * 100) / 100) : null, col: h, suma: true, fuerte: true,
                    nota: "Capital × la tasa de cada inversionista" + (mensual ? " × 12" : "") });
            });
        }
        return { titulo: titulo, cab: cab, filas: filas, num: num, totales: totales, prom: prom, claves: cl };
    }

    /* Fila de total: «Total…» o «Subtotal…» en una de las primeras columnas de texto. */
    function esFilaTotal(f, num) { for (var j = 0; j < Math.min((f || []).length, 4); j++) { if (num && j && num[j]) break; if (/^\s*(sub)?total\b/i.test(f[j] || "")) return true; } return false; }
    var SIN_SUMA = /fecha|d[ií]a de (pago|corte)|contacto|tel[eé]fono|celular|whatsapp|\bnit\b|\bc\.?i\.?\b|carnet|c[oó]digo|^n[°ºo]\.?$|^#$|n[uú]mero de|nro|cuenta bancaria|^a[nñ]o$/i;
    /* Cifras clave: filas cuyo concepto es importante (primera columna) y columnas importantes (sumadas). */
    var CLAVE_FILA = /punto de equilibrio|equilibrio|costos? fijos?|gastos? fijos?|costos? variables?|margen|contribuci[oó]n|ventas|ingresos|utilidad|resultado|p[eé]rdida|ganancia|total/i;
    var CLAVE_COL = /saldo|capital|monto|pr[eé]stamo|inter[eé]s|intereses|cuota|deuda|aporte|invers/i;
    function claves(cab, filas, num, titulo) {
        var out = [], hoy = new Date(), jMes = -1;
        columnasFecha(cab, hoy, 0, titulo).forEach(function (x) { if (jMes < 0 && !x.f.d && x.f.y === hoy.getFullYear() && x.f.m === hoy.getMonth() + 1) jMes = x.j; });
        filas.forEach(function (f) {
            if (!CLAVE_FILA.test(f[0] || "") || out.length >= 8) return;
            /* planilla con un mes por columna: el número del mes en que estamos, si lo tiene */
            if (jMes > 0) { var xm = numero(f[jMes]); if (xm) { out.push({ t: f[0], n: xm.n, pct: xm.pct, col: cab[jMes] }); return; } }
            for (var j = 1; j < f.length; j++) { var x = numero(f[j]); if (x) { out.push({ t: f[0], n: x.n, pct: x.pct, col: cab[j] }); break; } }
        });
        cab.forEach(function (h, j) {
            if (j === 0 || !num[j] || !CLAVE_COL.test(h) || /tasa|%/i.test(h)) return;
            var l = filas.filter(function (f) { return !esFilaTotal(f, num); }).map(function (f) { return numero(f[j]); }).filter(Boolean);
            var tot = Math.round(l.reduce(function (a, x) { return a + x.n; }, 0) * 100) / 100, mo = monedaDe(h, "", null);
            if (l.length && !l.every(function (x) { return x.pct; })) out.push({ t: "Total " + h.toLowerCase(), n: tot, txt: mo ? mo + " " + fmt(tot) : null, col: h, suma: true, fuerte: /capital|monto|pr[eé]stamo|aporte|invers/i.test(h) && !/inter/i.test(h) });
        });
        return out;
    }


    /* ---------- columna del detalle (la que queda fija al recorrer la tabla) ---------- */
    var DETALLE = /detalle|concepto|descripci|motivo|glosa|raz[oó]n|inversor|inversionista|acreedor|prestamista|proveedor|nombre|gasto|cuenta|[ií]tem/i;
    /* Columna que queda quieta en la tabla y donde busca el filtro: el nombre de la persona (inversionista, acreedor)
       si la planilla lo tiene, aunque también haya «Motivo»; si no, la del detalle. */
    function fijaTabla(cab) {
        for (var j = 0; j < (cab || []).length; j++) if (/nombre|apellido|inversionista|inversor|acreedor|prestamista/i.test(cab[j])) return j;
        return fija(cab);
    }
    function fija(cab) {
        /* «Detalle interes» (Mensual/Trimestral) no es el detalle: es el tipo de pago; ahí manda el nombre */
        for (var j = 0; j < (cab || []).length; j++) if (/detalle|concepto|descripci|motivo|glosa/i.test(cab[j]) && !/detalle\s+(de\s+)?inter/i.test(cab[j])) return j;
        for (j = 0; j < (cab || []).length; j++) if (DETALLE.test(cab[j]) && !/detalle\s+(de\s+)?inter/i.test(cab[j])) return j;
        return 0;
    }

    /* ---------- cuentas por pagar: todo lo que la planilla muestra como debido hasta hoy ----------
       - Planilla con un mes (o una fecha) por columna (punto de equilibrio, cuotas del crowdfunding): cada número de un
         mes que ya llegó (hasta el mes y el día de hoy) es una cuenta por pagar: «Alquiler · Octubre 2026».
       - Planilla con una columna «Saldo» / «Pendiente» / «Por pagar» (crowdfunding): lo que queda por debitar.
       - Planilla con una fecha por fila (cuotas): las cuotas con fecha hasta hoy que no digan «pagado».
       - Si no hay fechas ni saldo: el monto de cada fila de gasto.
       No entran los totales ni los resultados (punto de equilibrio, margen, ventas, utilidad). */
    /* Filas de resultados (no son pagos): las que EMPIEZAN con esas palabras. «Comisiones sobre ventas» o «IT sobre
       ingresos» sí son pagos. */
    var NO_PAGO = /^\s*(punto de equilibrio|equilibrio|margen|contribuci[oó]n|ventas?|ingresos?|utilidad|resultado|ganancia|p[eé]rdida|rentabilidad|flujo|saldo (inicial|final))\b/i;
    var RESUMEN = /^\s*(total\s+)?(costos?|gastos?|egresos?)(\s+(fijos?|variables?|totales?|mensual(es)?))*\s*$/i;
    var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    function norm(s) { return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    /* Un encabezado o una celda que es un mes o una fecha → { y, m (1-12), d|null }. «Octubre», «oct-26», «Octubre 2026»,
       «10/2026», «2026-10», «15/10/2026», «2026-10-15». Sin año: el año de hoy. */
    function fechaDe(t, hoy) {
        var x = norm(t), y = hoy.getFullYear(), r;
        if (!x) return null;
        if ((r = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?/.exec(x))) return ok(+r[1], +r[2], r[3] ? +r[3] : null);
        if ((r = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/.exec(x))) return ok(anio(+r[3]), +r[2], +r[1]);
        if ((r = /^(\d{1,2})[\/-](\d{4})$/.exec(x))) return ok(+r[2], +r[1], null);
        var mm = -1;
        MESES.forEach(function (n, i) { if (mm < 0 && (x.indexOf(n) === 0 || new RegExp("^" + n.slice(0, 3) + "(\\b|[^a-z]|$)").test(x) || (n === "septiembre" && /^set/.test(x)))) mm = i + 1; });
        if (mm < 0) return null;
        if (x.replace(/[^a-z]/g, "").length > MESES[mm - 1].length + 4) return null;   // «Marzo nuevo local» no es un mes
        r = /(\d{4}|\d{2})\s*$/.exec(x);
        var f = ok(r ? anio(+r[1]) : y, mm, null); if (f && !r) f.sinAnio = true; return f;
        function anio(n) { return n < 100 ? 2000 + n : n; }
        function ok(a, m, d) { return m >= 1 && m <= 12 && (!d || (d >= 1 && d <= 31)) ? { y: a, m: m, d: d } : null; }
    }
    /* Columnas que son meses o fechas, con el año resuelto. Un mes sin año («Enero») toma el año de la columna de al lado:
       si viene después de «Diciembre 2026» o de un mes mayor, es del año siguiente. Si ninguna columna dice el año, se
       ubica la secuencia para que el mes en que estamos caiga en el año de hoy (o se usa el año del título). */
    function columnasFecha(cab, hoy, excluir, titulo) {
        var cols = cab.map(function (t, j) { return { j: j, f: j === excluir || !j && excluir !== 0 ? null : fechaDe(t, hoy) }; }).filter(function (x) { return x.f; });
        if (!cols.some(function (x) { return x.f.sinAnio; })) return cols;
        /* año relativo de cada columna: sube 1 cada vez que el mes vuelve para atrás */
        var rel = 0, ant = null;
        cols.forEach(function (x) { if (ant && x.f.m < ant.m && !(x.f.d && x.f.m === ant.m)) rel++; x.rel = rel; ant = x.f; });
        var conAnio = cols.filter(function (x) { return !x.f.sinAnio; })[0], base;
        if (conAnio) base = conAnio.f.y - conAnio.rel;
        else {
            var hm = hoy.getMonth() + 1, aqui = cols.filter(function (x) { return x.f.m === hm; })[0], tY = /(20\d\d)/.exec(titulo || "");
            base = aqui ? hoy.getFullYear() - aqui.rel : tY ? +tY[1] : hoy.getFullYear();
        }
        cols.forEach(function (x) { if (x.f.sinAnio) x.f = { y: base + x.rel, m: x.f.m, d: x.f.d }; });
        return cols;
    }
    function llego(f, hoy) {   // ¿ya llegó ese mes o esa fecha?
        var h = hoy.getFullYear() * 100 + hoy.getMonth() + 1, v = f.y * 100 + f.m;
        if (v !== h) return v < h;
        return !f.d || f.d <= hoy.getDate();
    }
    function etiqueta(f) { return (f.d ? f.d + " " : "") + MESES[f.m - 1].charAt(0).toUpperCase() + MESES[f.m - 1].slice(1) + " " + f.y; }
    function iso(f) { return f.y + "-" + pad(f.m) + "-" + pad(f.d || 1); }

    function pagos(h, hoja, opts) {
        if (!h || !h.cab || !h.filas.length) return [];
        opts = opts || {};
        var hoy = opts.hoy || new Date(), cab = h.cab, c = fija(cab), g = -1, out = [], vistos = {}, grupo = "";
        cab.forEach(function (t, j) { if (g < 0 && j !== c && /categor|rubro|grupo|tipo|clasif/i.test(t) && !h.num[j]) g = j; });
        /* nombre de la fila: el detalle y, si es otra columna, también la primera (por ejemplo «Ana Pérez · Equipamiento») */
        var nombre = function (f) { var a = (f[0] || "").trim(), b = (f[c] || "").trim(); return c > 0 && a && !numero(a) && a !== b ? a + (b ? " · " + b : "") : b || a; };
        var noEs = function (t) { return !t || /^\s*(sub)?total/i.test(t) || NO_PAGO.test(t); };
        var MON = opts.moneda || "Bs";
        function agregar(f, t, monto, col, fch, celda) {
            var k = (hoja || "0") + "|" + norm(t) + (fch ? "|" + iso(fch) : ""); if (vistos[k]) k += "#" + (++vistos[k]); else vistos[k] = 1;
            out.push({ k: k, concepto: t, grupo: g >= 0 && f[g] ? f[g] : grupo, monto: Math.round(monto * 100) / 100, moneda: monedaDe(col, celda, monedaDe(h.titulo, "", MON)), col: col, periodo: fch ? etiqueta(fch) : "", fecha: fch ? iso(fch) : "", resumen: RESUMEN.test(t) });
        }
        var esGrupo = function (f) { var t = (f[c] || f[0] || "").trim(); return t && !f.some(function (v, j) { return j !== c && j !== 0 && numero(v); }) && !numero(t); };

        /* A) un mes o una fecha por columna */
        var cols = columnasFecha(cab, hoy, c, h.titulo);
        if (cols.length) {
            h.filas.forEach(function (f) {
                if (esGrupo(f)) { grupo = (f[c] || f[0]).trim(); return; }
                var t = nombre(f); if (noEs(t) || noEs(f[0] || "")) return;
                cols.forEach(function (x) { var v = numero(f[x.j]); if (v && !v.pct && v.n > 0 && (opts.todo || llego(x.f, hoy))) agregar(f, t, v.n, cab[x.j], x.f, f[x.j]); });
            });
        } else {
            var cand = cab.map(function (_, j) { return j; }).filter(function (j) { return j !== c && h.num[j] && !/tasa|%|d[ií]as|cantidad/i.test(cab[j]); });
            var saldo = cand.filter(function (j) { return /saldo|pendiente|por pagar|por debitar|adeudado|deuda/i.test(cab[j]); })[0];
            var fcol = -1; cab.forEach(function (t, j) { if (fcol < 0 && /fecha|vence|vencimiento|pago|d[ií]a de/i.test(t) && h.filas.some(function (f) { return fechaDe(f[j], hoy); })) fcol = j; });
            var est = -1; cab.forEach(function (t, j) { if (est < 0 && /estado|pagad|situaci/i.test(t)) est = j; });
            var m = -1;
            cand.forEach(function (j) { if (m < 0 && /cuota|monto|importe|total|mensual|costo|valor|pagar|bs|usd|gs|\$/i.test(cab[j])) m = j; });
            if (m < 0 && cand.length) m = cand[0];
            h.filas.forEach(function (f) {
                if (esGrupo(f)) { grupo = (f[c] || f[0]).trim(); return; }
                var t = nombre(f); if (noEs(t)) return;
                if (saldo != null) {   // B) lo que queda por debitar
                    var s = numero(f[saldo]); if (s && !s.pct && s.n > 0) agregar(f, t, s.n, cab[saldo], null, f[saldo]); return;
                }
                if (m < 0) return;
                var v = numero(f[m]); if (!v || v.pct || v.n <= 0) return;
                if (fcol >= 0) {   // C) una fecha por fila: solo hasta hoy y sin «pagado»
                    var fe = fechaDe(f[fcol], hoy);
                    if (!fe || !llego(fe, hoy) || (est >= 0 && /pagad|cancelad|abonad|debitad/i.test(f[est] || ""))) return;
                    agregar(f, t, v.n, cab[m], fe, f[m]); return;
                }
                agregar(f, t, v.n, cab[m], null, f[m]);   // D) el monto de la fila
            });
        }
        /* Si hay filas de detalle, las de resumen («Costos fijos 45.000») sobran: ya están sumadas en el detalle. */
        if (out.some(function (p) { return !p.resumen; })) out = out.filter(function (p) { return !p.resumen; });
        return out.map(function (p) { delete p.resumen; return p; });
    }

    function P_fmtN(n) { return fmt(n); }
    /* Moneda de un monto: la de la celda («$1.000», «Bs 500») o la del encabezado («Capital USD»); si no dice, la del país. */
    function monedaDe(enc, celda, def) {
        /* lo que dice el encabezado manda: una celda «$2.604.899» en la columna «Inversion (Bs)» es en bolivianos */
        var e = String(enc || "");
        if (/\bbs\.?\b|\bbob\b|bolivian/i.test(e) && !/us\$|usd|d[oó]lar|\$u/i.test(e)) return "Bs";
        if (/\bgs\.?\b|\bpyg\b|guaran/i.test(e) && !/us\$|usd|d[oó]lar|\$u/i.test(e)) return "Gs";
        var t = String(celda || "") + " " + e;
        if (/us\$|usd|d[oó]lar|\$/i.test(t)) return "USD";
        if (/\bbs\.?\b|\bbob\b|bolivian/i.test(t)) return "Bs";
        if (/\bgs\.?\b|\bpyg\b|guaran/i.test(t)) return "Gs";
        return def;
    }
    /* Suma por moneda: «Bs 75.700 + USD 13.000». */
    function sumaMonedas(l) {
        var por = {}, orden = [];
        (l || []).forEach(function (p) { var m = p.moneda || "Bs"; if (!(m in por)) { por[m] = 0; orden.push(m); } por[m] += p.monto; });
        return orden.map(function (m) { return { moneda: m, total: Math.round(por[m] * 100) / 100 }; });
    }
    function textoMonedas(l) { var s = sumaMonedas(l); return s.length ? s.map(function (x) { return x.moneda + " " + fmt(x.total); }).join(" + ") : "0"; }
    /* Total del mes en curso de la planilla del punto de equilibrio (suma de los gastos de la columna de este mes). */
    function totalMes(h, hoy, hoja, pagados, moneda) {
        hoy = hoy || new Date();
        var todo = pagos(h, hoja || "0", { hoy: hoy, moneda: moneda }), clave = hoy.getFullYear() + "-" + pad(hoy.getMonth() + 1);
        if (!todo.some(function (p) { return p.fecha && p.fecha.slice(0, 7) === clave; })) return null;   // la planilla no tiene este mes
        var l = todo.filter(function (p) { return !(pagados && pagados[p.k]); });   // lo pagado ya no suma
        var del = l.filter(function (p) { return p.fecha && p.fecha.slice(0, 7) === clave; });
        var antes = l.filter(function (p) { return p.fecha && p.fecha.slice(0, 7) < clave; });
        function nombreMes(d) { return MESES[d.getMonth()].charAt(0).toUpperCase() + MESES[d.getMonth()].slice(1) + " " + d.getFullYear(); }
        return { periodo: MESES[hoy.getMonth()].charAt(0).toUpperCase() + MESES[hoy.getMonth()].slice(1) + " " + hoy.getFullYear(), total: Math.round(del.reduce(function (a, p) { return a + p.monto; }, 0) * 100) / 100, n: del.length,
            arrastre: Math.round(antes.reduce(function (a, p) { return a + p.monto; }, 0) * 100) / 100, nArr: antes.length,
            totalTxt: textoMonedas(del), arrastreTxt: textoMonedas(antes),
            anterior: nombreMes(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)),
            desde: antes.length ? nombreMes(new Date(+antes.map(function (p) { return p.fecha; }).sort()[0].slice(0, 4), +antes.map(function (p) { return p.fecha; }).sort()[0].slice(5, 7) - 1, 1)) : "" };
    }

    function fmt(n, pct) {
        if (n == null || !isFinite(n)) return "—";
        var neg = n < 0, v = Math.abs(n), dec = pct || (v < 100 && v % 1) ? 2 : 0;
        var s = v.toFixed(dec).split("."), ent = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
        var t = ent + (s[1] && Number(s[1]) ? "," + s[1].replace(/0+$/, "") : "");
        return (neg ? "−" : "") + t + (pct ? " %" : "");
    }

    /* ---------- egresos por sede, de la planilla de punto de equilibrio ----------
       Lee la grilla tal cual viene (filas de textos) y busca lo que cuesta cada sede por mes:
       A) una columna por sede: toma la fila «Total egresos / gastos / costos»; si no hay, suma las filas de gasto
          (sin ingresos, ventas, márgenes ni totales).
       B) una fila por sede: toma la columna de egresos / gastos / costos (la que diga «total», si hay).
       sedes: [{ clave, nombre }]. Devuelve { clave: { monto, de } } solo para las sedes que encontró. */
    var TOTAL_EGR = /^\s*(total\s+(de\s+)?)?(egresos?|gastos?|costos?)(\s+(totales?|mensual(es)?|del mes|operativos?|fijos? y variables?))*\s*:?\s*$/i;
    var COL_EGR = /egreso|gasto|costo/i;
    function egresosPorSede(grillas, sedes) {
        var out = {}, lista = (sedes || []).map(function (x) { return { clave: x.clave, n: norm(x.nombre) }; }).filter(function (x) { return x.n.length >= 3; });
        function sedeDe(t) {
            var v = norm(t); if (!v || v.length > 45 || numero(t)) return null;
            var m = lista.filter(function (x) { return v === x.n || (" " + v + " ").indexOf(" " + x.n + " ") >= 0; });
            return m.length === 1 ? m[0].clave : null;
        }
        function rotulo(f) { for (var j = 0; j < f.length; j++) { var t = String(f[j] || "").trim(); if (t && !numero(t)) return t; } return ""; }
        function poner(k, monto, de) { if (monto > 0 && !out[k]) out[k] = { monto: Math.round(monto), de: de }; }
        (grillas || []).forEach(function (g) {
            var filas = (g || []).map(function (f) { return (f || []).map(function (x) { return String(x == null ? "" : x).trim(); }); });
            for (var i = 0; i < filas.length; i++) {
                var cols = {}, n = 0;
                filas[i].forEach(function (t, j) { var k = sedeDe(t); if (k && j > 0 && cols[k] == null) { cols[k] = j; n++; } });
                if (!n) continue;
                /* A) columnas por sede: filas de abajo hasta el próximo encabezado de sedes */
                var fin = filas.length;
                for (var q = i + 1; q < filas.length; q++) if (filas[q].some(function (t, j) { return j > 0 && sedeDe(t); })) { fin = q; break; }
                var tot = null, suma = {}, hubo = false;
                for (q = i + 1; q < fin; q++) {
                    var r = rotulo(filas[q]); if (!r) continue;
                    if (TOTAL_EGR.test(r)) { if (!tot || /^\s*total/i.test(r)) tot = { f: filas[q], r: r }; continue; }
                    if (/^\s*(sub)?total/i.test(r) || NO_PAGO.test(r) || /alumn|ticket|precio|%/i.test(r)) continue;
                    Object.keys(cols).forEach(function (k) { var v = numero(filas[q][cols[k]]); if (v && !v.pct && v.n > 0) { suma[k] = (suma[k] || 0) + v.n; hubo = true; } });
                }
                Object.keys(cols).forEach(function (k) {
                    var v = tot && numero(tot.f[cols[k]]);
                    if (v && !v.pct && v.n > 0) poner(k, v.n, "fila «" + tot.r + "»");
                    else if (!tot && hubo && suma[k]) poner(k, suma[k], "suma de las filas de gasto");
                });
            }
            /* B) una fila por sede */
            var cab = -1, col = -1;
            for (i = 0; i < filas.length; i++) {
                var cs = []; filas[i].forEach(function (t, j) { if (j > 0 && COL_EGR.test(t) && !numero(t)) cs.push(j); });
                if (cs.length) { cab = i; col = cs.filter(function (j) { return /total/i.test(filas[i][j]); })[0]; if (col == null) col = cs[cs.length - 1]; continue; }
                if (cab < 0) continue;
                var k = sedeDe(filas[i][0]) || sedeDe(rotulo(filas[i]));
                if (k) { var v = numero(filas[i][col]); if (v && !v.pct && v.n > 0) poner(k, v.n, "columna «" + filas[cab][col] + "»"); }
            }
        });
        return out;
    }

    /* ---------- planilla «P.E.» con una pestaña por rubro (el formato que usa Administración) ----------
       Pestañas: 1.Alquileres y 2.Servicios Basicos traen una fila por sucursal; 3.Planilla Sueldo, una fila por área
       (Oficina, Atc, Entrenadores, Limpieza); las demás (proveedores, dietas, créditos, préstamos), una fila por
       proveedor, sin sucursal. Cada pestaña tiene una columna por mes.
       filasPE: lee el mes de hoy de cada pestaña → [{ k, tab, sede (clave) | null, comun: texto | null, concepto, monto }]
       repartirPE: lo de una sucursal va a esa sucursal; lo demás (oficina, planillas por área, proveedores sin
       sucursal) se reparte en partes iguales entre todas las sucursales. */
    var TABS_PE = ["1.Alquileres", "2.Servicios Basicos", "3.Planilla Sueldo", "4.Proveedores Fijos", "5.Proveedores Temporales", "6.Dieta o Remuneracion", "7.Creditos Bancarios", "8.Prestamos por Pagar", "9.Finiquito"];
    function urlTab(url, tab) { var id = idDe(url); return id ? "https://docs.google.com/spreadsheets/d/" + id + "/gviz/tq?tqx=out:csv&sheet=" + encodeURIComponent(tab) : null; }
    function hashK(t) { var h = 5381; for (var i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) >>> 0; return "k" + h.toString(36); }
    function filasPE(tabs, sedes, hoy, conCeros) {
        hoy = hoy || new Date();
        var mes = MESES[hoy.getMonth()], anio = String(hoy.getFullYear()), out = [];
        var lista = (sedes || []).map(function (x) { return { clave: x.clave, n: norm(x.nombre) }; }).filter(function (x) { return x.n.length >= 3; });
        function sedeDe(t) { var v = norm(t); if (!v || v.length > 40) return null; var m = lista.filter(function (x) { return v === x.n; }); return m.length === 1 ? m[0].clave : null; }
        (tabs || []).forEach(function (tb) {
            var g = (tb.filas || []).map(function (f) { return (f || []).map(function (x) { return String(x == null ? "" : x).trim(); }); });
            if (!g.length) return;
            /* la pestaña pedida no existe: Google devuelve la primera (el resumen «DETALLE») */
            if (/^detalle$/i.test(g[0][0] || "")) return;
            var col = -1, primerMes = -1;
            for (var i = 0; i < Math.min(g.length, 4) && col < 0; i++) g[i].forEach(function (t, j) {
                var v = norm(t); if (primerMes < 0 && MESES.some(function (m) { return v.indexOf(m) >= 0; })) primerMes = j;
                if (col < 0 && v.indexOf(mes) >= 0 && (v.indexOf(anio) >= 0 || !/\d{4}/.test(v))) col = j;
            });
            if (col < 0 || primerMes < 0) return;
            var nt = norm(tb.nombre), tipo = /alquiler/.test(nt) ? "alquiler" : /servicio/.test(nt) ? "servicio" : /planilla|sueldo/.test(nt) ? "planilla" : "otro";
            var titulo = String(tb.nombre).replace(/^\d+\./, "").trim(), sub = null;
            g.forEach(function (f, fi) {
                var txt = f.slice(0, primerMes).filter(function (t) { return t && !numero(t) && !/^https?:/i.test(t) && !MESES.some(function (m) { return norm(t).indexOf(m) >= 0; }); });
                if (!txt.length || txt.some(function (t) { return /^\s*total\b/i.test(t); })) return;
                /* en Servicios, un renglón con una sola palabra (Agua, Luz, Internet) abre el grupo de los que siguen */
                if (tipo === "servicio" && fi > 0 && txt.length === 1 && !sedeDe(txt[0]) && !/oficina|corporativ/i.test(txt[0])) sub = txt[0];
                var v = numero(f[col]); if (!v || v.pct || !(v.n > 0)) { if (!conCeros) return; v = { n: 0 }; }
                var sede = null; txt.forEach(function (t) { if (!sede) sede = sedeDe(t); });
                var todo = norm(txt.join(" ")), comun = null, concepto = titulo;
                if (!sede) {
                    if (tipo === "alquiler") return;
                    if (tipo === "servicio") { if (!/oficina|corporativ/.test(todo)) return; comun = "Servicios de oficina"; }   // sin sucursal ni oficina: es el subtotal de Agua / Luz / Internet
                    else if (tipo === "planilla") { var area = txt[txt.length - 1]; comun = "Planilla · " + area; }
                    else if (/dieta|remunera/.test(nt)) comun = titulo;
                    else comun = titulo + " · " + (txt.filter(function (t) { return !/^\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}$/.test(t); })[0] || txt[0]);
                }
                out.push({ k: hashK(nt + "|" + todo), tab: titulo, sede: sede, comun: comun, concepto: concepto, sub: tipo === "servicio" ? sub : null, monto: Math.round(v.n * 100) / 100 });
            });
        });
        return out;
    }
    /* Renglón del resumen del punto de equilibrio («Alquileres», «Servicios básicos», «Planilla de sueldos»…) → la pestaña
       de la planilla con su detalle (1.Alquileres, 2.Servicios Basicos…). Se compara por raíz de palabra (5 letras), así
       «Alquiler» encuentra «1.Alquileres». Si dos pestañas empatan, no se elige ninguna. Los totales no se abren. */
    function tabDeFila(texto, tabs) {
        var t = norm(texto).replace(/^\d+\s*[.)-]?\s*/, ""); if (!t || /^(sub)?total\b/.test(t)) return null;
        var raices = function (x) { return norm(x).replace(/^\d+\s*[.)-]?\s*/, "").split(/[^a-z0-9]+/).filter(function (w) { return w.length >= 4; }).map(function (w) { return w.slice(0, 5); }); };
        var mias = raices(t); if (!mias.length) return null;
        var mejor = null, max = 0, empate = false;
        (tabs || TABS_PE).forEach(function (tb) {
            var n = 0; raices(tb).forEach(function (r) { if (mias.indexOf(r) >= 0) n++; });
            if (n > max) { max = n; mejor = tb; empate = false; } else if (n && n === max) empate = true;
        });
        return max && !empate ? mejor : null;
    }
    /* Detalle de un renglón dentro de la MISMA tabla: cada monto del detalle va a la columna de su mes en la tabla de
       arriba (y el total al total), así hay un solo encabezado de meses y una sola barra. Devuelve por fila
       { tipo, titulo, sub[], val: { columnaDeArriba: monto } }. Lo que no tiene columna arriba se dice en «sub»
       (otros montos) o en «fuera» (meses que la tabla de arriba no muestra). */
    function alinearDetalle(hp, hd, hoy) {
        hoy = hoy || new Date();
        var claves = function (h) {
            var d = fijaTabla(h.cab), k = {}, cols = [];
            try { cols = columnasFecha(h.cab, hoy, d > 0 ? d : undefined, h.titulo); } catch (e) {}
            cols.forEach(function (c) { if (h.num[c.j]) k[c.j] = c.f.y * 100 + c.f.m; });
            h.cab.forEach(function (c, j) { if (j && h.num[j] && !(j in k) && /^\s*total\b/i.test(c)) k[j] = "total"; });
            return k;
        };
        var kp = claves(hp), kd = claves(hd), donde = {};
        Object.keys(kp).forEach(function (j) { if (!(kp[j] in donde)) donde[kp[j]] = +j; });
        var esFecha = function (j) { return /fecha|vence|d[ií]a/i.test(hd.cab[j]); }, esNro = function (j) { return /^\s*(n[°ºro.]*|#|nro\.?|num\.?)\s*$/i.test(hd.cab[j]); };
        var idx = hd.cab.map(function (_, j) { return j; });
        var textos = idx.filter(function (j) { return !(j in kd) && !hd.num[j] && !esFecha(j) && !esNro(j); });
        var fechas = idx.filter(function (j) { return !(j in kd) && !hd.num[j] && esFecha(j); });
        var otros = idx.filter(function (j) { return hd.num[j] && (!(j in kd) || !(kd[j] in donde)) && kd[j] !== "total"; });
        var sinCol = otros.filter(function (j) { return j in kd; }); otros = otros.filter(function (j) { return !(j in kd); });
        var val = function (f, j) { return String(f[j] == null ? "" : f[j]).trim(); };
        var fuera = sinCol.filter(function (j) { return hd.filas.some(function (f) { var x = numero(f[j]); return x && x.n; }); }).map(function (j) { return hd.cab[j]; });
        var cuantos = function (f) { return textos.concat(fechas).filter(function (j) { return val(f, j); }).length; };
        var cs = hd.filas.map(cuantos).filter(Boolean).sort(function (a, b) { return a - b; }), tipico = cs.length ? cs[Math.floor(cs.length / 2)] : 1;
        var filas = hd.filas.map(function (f) {
            var llenas = f.filter(function (v) { return String(v == null ? "" : v).trim(); });
            if (!llenas.length) return null;
            if (llenas.length === 1 && !numero(llenas[0])) return { tipo: "seccion", titulo: String(llenas[0]).trim(), sub: [], val: {} };
            var v = {}; Object.keys(kd).forEach(function (j) { var x = numero(f[j]), a = donde[kd[j]]; if (x && a != null) v[a] = (v[a] || 0) + x.n; });
            var t = textos.map(function (j) { return val(f, j); }).filter(Boolean);
            var sub = fechas.filter(function (j) { return val(f, j); }).map(function (j) { var x = val(f, j); return /pago|vence/i.test(hd.cab[j]) && /^\d{1,2}$/.test(x) ? "Paga el " + x : hd.cab[j] + ": " + x; })
                .concat(otros.map(function (j) { var x = numero(f[j]); return x && x.n ? hd.cab[j] + ": " + fmt(x.n, x.pct) : ""; }).filter(Boolean));
            var tipo = esFilaTotal(f, hd.num) ? "total" : cuantos(f) === 1 && tipico > 1 && !fechas.some(function (j) { return val(f, j); }) ? "grupo" : "fila";
            return { tipo: tipo, titulo: t.slice(0, 2).join(" · ") || sub.shift() || "Sin nombre", sub: t.slice(2).concat(sub), val: v };
        }).filter(Boolean);
        return { filas: filas, fuera: fuera, alineado: filas.some(function (f) { return Object.keys(f.val).length; }) };
    }
    /* Enlace a la planilla de detalle que cada pestaña trae arriba («Link de Detalle»). */
    function detalleDe(filas) {
        for (var i = 0; i < Math.min((filas || []).length, 3); i++) for (var j = 0; j < filas[i].length; j++) { var m = /https?:\/\/docs\.google\.com\/spreadsheets\/d\/[a-zA-Z0-9_-]{20,}/.exec(String(filas[i][j] || "")); if (m) return m[0]; }
        return null;
    }
    /* Una pestaña puede traer varios enlaces arriba (Sueldos: «Link de Detalle», «Link Oficina», «Link Atc»…).
       Devuelve todos, sin repetir, en el orden en que aparecen. */
    function detallesDe(filas) {
        var out = [], re = /https?:\/\/docs\.google\.com\/spreadsheets\/d\/[a-zA-Z0-9_-]{20,}/g;
        for (var i = 0; i < Math.min((filas || []).length, 8); i++) for (var j = 0; j < filas[i].length; j++) { var m = String(filas[i][j] || "").match(re); (m || []).forEach(function (u) { if (out.indexOf(u) < 0) out.push(u); }); }
        return out;
    }
    /* La pestaña principal muestra lo que FALTA PAGAR; el costo real del mes está en la pestaña «Historial» de la
       planilla de detalle. Se usa el Historial solo si es la misma lista (la mitad o más de los renglones coinciden)
       y suma igual o más que lo pendiente. candidatos: grillas leídas del detalle (Historial, Histrorial…). */
    function elegirPE(tab, candidatos, sedes, hoy) {
        var base = filasPE([tab], sedes, hoy, true), kb = {}, nb = 0, sb = 0;
        var areas = {};
        base.forEach(function (f) { if (!kb[f.k]) { kb[f.k] = 1; nb++; } sb += f.monto; if (f.comun) areas[norm(f.comun)] = 1; });
        var mejor = null;
        (candidatos || []).forEach(function (g) {
            var c = filasPE([{ nombre: tab.nombre, filas: g }], sedes, hoy, true), comun = 0, vistos = {}, sc = 0;
            c.forEach(function (f) { sc += f.monto; if (kb[f.k] && !vistos[f.k]) { vistos[f.k] = 1; comun++; } });
            /* Sueldos: la pestaña principal los trae por área y el Historial puede traerlos por sucursal y área (una fila
               por cada una). Vale si la mitad o más de sus filas nombran una sucursal o un área de la pestaña principal. */
            var propia = false;
            if (/planilla|sueldo/.test(norm(tab.nombre)) && c.length && nb) {
                var n = 0; c.forEach(function (f) { if (f.sede || (f.comun && areas[norm(f.comun)])) n++; });
                propia = n >= Math.ceil(c.length / 2) && c.some(function (f) { return f.sede; });
            }
            if (!c.length || !nb || (!propia && comun < Math.ceil(nb / 2)) || sc < sb - 0.5) return;
            if (!mejor || sc > mejor.suma) mejor = { suma: sc, filas: c.filter(function (f) { return f.monto > 0; }) };
        });
        return mejor ? { real: true, filas: mejor.filas } : { real: false, filas: base.filter(function (f) { return f.monto > 0; }) };
    }
    /* ---------- sueldos por sucursal: el índice de planillas mensuales de cada área ----------
       La pestaña «3.Planilla Sueldo» trae un enlace por área («Link Oficina», «Link Atc», «Link Entrenadores»,
       «Link Limpieza»). Cada enlace abre un índice (pestaña «Historial») con una fila por mes: el ID del archivo del mes,
       la hoja con el pago final y las letras de las columnas de importe y de neto a pagar. Ese archivo del mes trae una fila
       por persona CON su sucursal. Acá solo se suma por sucursal: los nombres de las personas nunca se guardan. */
    function colIdx(l) { l = String(l || "").trim().toUpperCase(); if (!/^[A-Z]{1,2}$/.test(l)) return -1; var n = 0; for (var i = 0; i < l.length; i++) n = n * 26 + (l.charCodeAt(i) - 64); return n - 1; }
    /* Pares «área → enlace» de lo que la pestaña trae arriba: «Link de Detalle  Link Oficina Link Atc…» en el mismo orden que los enlaces. */
    function areasDe(filas) {
        var rot = [], urls = [], re = /https?:\/\/docs\.google\.com\/spreadsheets\/d\/[a-zA-Z0-9_-]{20,}/g;
        for (var i = 0; i < Math.min((filas || []).length, 8); i++) (filas[i] || []).forEach(function (c) {
            c = String(c || ""); var m = c.match(re); (m || []).forEach(function (u) { if (urls.indexOf(u) < 0) urls.push(u); });
            var r; var rl = /link\s+(?:de\s+)?([a-záéíóúñ]+)/gi; while ((r = rl.exec(c))) rot.push(r[1]);
        });
        if (!urls.length || rot.length !== urls.length) return [];
        return urls.map(function (u, i) { return { area: rot[i], url: u }; });
    }
    /* Índice mensual: [{ mes, id, hoja, colImporte, colNeto }] solo de los meses que ya tienen archivo. */
    function indiceMeses(g) {
        var cab = -1, c = {};
        for (var i = 0; i < Math.min((g || []).length, 4) && cab < 0; i++) (g[i] || []).forEach(function (t, j) {
            var v = norm(t); if (/^id archivo/.test(v)) c.id = j; else if (/^hoja planilla/.test(v)) c.hoja = j; else if (/^col\.? importe/.test(v)) c.imp = j; else if (/^col\.? neto/.test(v)) c.neto = j; else if (v === "mes") c.mes = j;
            if (c.id != null && c.mes != null) cab = i;
        });
        if (cab < 0) return [];
        var out = [];
        for (var k = cab + 1; k < g.length; k++) {
            var f = g[k] || [], id = String(f[c.id] || "").trim();
            if (!/^[a-zA-Z0-9_-]{20,}$/.test(id)) continue;
            out.push({ mes: norm(f[c.mes]), id: id, hoja: String(f[c.hoja] || "").trim(), colImporte: String(f[c.imp] || "").trim(), colNeto: String(f[c.neto] || "").trim() });
        }
        return out;
    }
    /* Qué mes leer: el de hoy si ya tiene archivo; si no, el último anterior que lo tenga (exacto: false). */
    function mesDelIndice(idx, hoy) {
        hoy = hoy || new Date(); var cur = hoy.getMonth(), exacto = null, previo = null;
        (idx || []).forEach(function (m) { var n = MESES.indexOf(m.mes); if (n < 0) return; if (n === cur) exacto = m; else if (n < cur) previo = m; });
        return exacto ? { m: exacto, exacto: true } : previo ? { m: previo, exacto: false } : null;
    }
    /* Archivo del mes → suma por sucursal ({ porSede: { clave: monto }, comun, filas }). Una fila cuenta si trae un número
       en la columna de neto (o de importe) y no es un total; si nombra una sucursal va a ella, si no (reemplazos) es común. */
    function sueldosMes(grilla, sedes, colNeto, colImporte) {
        var lista = (sedes || []).map(function (x) { return { clave: x.clave, n: norm(x.nombre) }; }).filter(function (x) { return x.n.length >= 3; });
        function sedeDe(t) { var v = norm(t); if (!v || v.length > 40) return null; var m = lista.filter(function (x) { return v === x.n; }); return m.length === 1 ? m[0].clave : null; }
        var ci = colIdx(colNeto); if (ci < 0) ci = colIdx(colImporte);
        var out = { porSede: {}, comun: 0, filas: 0 };
        if (ci < 0) return out;
        (grilla || []).forEach(function (f) {
            f = (f || []).map(function (x) { return String(x == null ? "" : x).trim(); });
            if (f.some(function (t) { return /^\s*total\b/i.test(t); })) return;
            var v = numero(f[ci]); if (!v || v.pct || !(v.n > 0)) return;
            var txt = f.slice(0, ci).filter(function (t) { return t && !numero(t); }); if (!txt.length) return;
            var sede = null; txt.forEach(function (t) { if (!sede) sede = sedeDe(t); });
            if (sede) out.porSede[sede] = Math.round(((out.porSede[sede] || 0) + v.n) * 100) / 100; else out.comun = Math.round((out.comun + v.n) * 100) / 100;
            out.filas++;
        });
        return out;
    }
    /* Pestaña «Resumen» del detalle de cada área (Oficina, Atc, Entrenadores): una fila por mes con el total a pagar y,
       a la derecha, una columna por sucursal. Devuelve el mes de hoy (exacto) o el último anterior con dato:
       { mes, exacto, total, porSede, comun, meses: [{ mes, total, porSede }] }; null si la pestaña no tiene ese formato. */
    function resumenSueldos(grilla, sedes, hoy) {
        var lista = (sedes || []).map(function (x) { return { clave: x.clave, n: norm(x.nombre) }; }).filter(function (x) { return x.n.length >= 3; });
        function sedeDe(t) { var v = norm(t); if (!v || v.length > 40 || numero(t)) return null; var m = lista.filter(function (x) { return v === x.n; }); return m.length === 1 ? m[0].clave : null; }
        var g = grilla || [], cab = -1;
        for (var i = 0; i < Math.min(g.length, 4) && cab < 0; i++) if ((g[i] || []).some(function (t, j) { return j === 0 && norm(t) === "mes"; })) cab = i;
        if (cab < 0) return null;
        var h = (g[cab] || []), ct = -1, cs = {};
        h.forEach(function (t, j) { var v = norm(t); if (ct < 0 && /^(neto a pagar|planilla total)/.test(v)) ct = j; else { var k = sedeDe(t); if (k && cs[k] == null) cs[k] = j; } });
        if (ct < 0) return null;
        var meses = [];
        for (var r = cab + 1; r < g.length; r++) {
            var f = g[r] || [], n = MESES.indexOf(norm(f[0])); if (n < 0) continue;
            var t = numero(f[ct]); if (!t || t.pct || !(t.n > 0)) continue;
            var ps = {}; Object.keys(cs).forEach(function (k) { var v = numero(f[cs[k]]); if (v && !v.pct && v.n > 0) ps[k] = v.n; });
            meses.push({ mes: MESES[n], n: n, total: t.n, porSede: ps });
        }
        if (!meses.length) return null;
        hoy = hoy || new Date(); var cur = hoy.getMonth(), exacto = null, previo = null;
        meses.forEach(function (m) { if (m.n === cur) exacto = m; else if (m.n < cur) previo = m; });
        var q = exacto || previo; if (!q) return null;
        var suma = Object.keys(q.porSede).reduce(function (a, k) { return a + q.porSede[k]; }, 0);
        return { mes: q.mes, exacto: !!exacto, total: q.total, porSede: q.porSede, comun: Math.max(0, Math.round((q.total - suma) * 100) / 100), meses: meses };
    }
    /* Hoja «Mancomunado» de Entrenadores: una fila por entrenador con su monto y la SUCURSAL a la derecha del monto
       («ENTRENADOR · MONTO · SUCURSAL»). Se suma el número que está justo antes de cada celda con una sucursal.
       Si la hoja es solo un resumen («Hoja 1»: sucursal y, a su derecha, el total), se toma ese total. */
    function sueldosMancomunado(grilla, sedes) {
        var lista = (sedes || []).map(function (x) { return { clave: x.clave, n: norm(x.nombre) }; }).filter(function (x) { return x.n.length >= 3; });
        function sedeDe(t) { var v = norm(t); if (!v || v.length > 40 || numero(t)) return null; var m = lista.filter(function (x) { return v === x.n; }); return m.length === 1 ? m[0].clave : null; }
        var a = { porSede: {}, comun: 0, filas: 0 }, b = { porSede: {}, comun: 0, filas: 0 };
        (grilla || []).forEach(function (f) {
            f = (f || []).map(function (x) { return String(x == null ? "" : x).trim(); });
            if (f.some(function (t) { return /^\s*total\b/i.test(t); })) return;
            for (var j = 0; j < f.length; j++) {
                var k = sedeDe(f[j]); if (!k) continue;
                var izq = j > 0 ? numero(f[j - 1]) : null, der = numero(f[j + 1]);
                if (izq && !izq.pct && izq.n > 0) { a.porSede[k] = Math.round(((a.porSede[k] || 0) + izq.n) * 100) / 100; a.filas++; }
                else if (der && !der.pct && der.n > 0) { b.porSede[k] = Math.round(((b.porSede[k] || 0) + der.n) * 100) / 100; b.filas++; }
                break;
            }
        });
        return Object.keys(a.porSede).length ? a : b;
    }
    /* Pone los sueldos por sucursal en lugar de la fila por área de la pestaña principal.
       filas: lo que dio filasPE/elegirPE; res: [{ area, porSede, comun, exacto, mes }] (una por área leída).
       - Mes con archivo: se usa lo que dice el archivo (por sucursal; los reemplazos sin sucursal quedan como común del área).
       - Mes sin archivo todavía: el total del área que dice el P.E. se reparte con la proporción del último mes leído.
       No toca nada si la pestaña ya trae sueldos por sucursal, ni las áreas cuyo archivo no nombra ninguna sucursal (Oficina). */
    function aplicarSueldos(filas, res) {
        filas = filas || [];
        if (filas.some(function (f) { return f.sede && /planilla|sueldo/i.test(f.tab || ""); })) return filas;
        var out = filas.slice(), usadas = [];
        (res || []).forEach(function (r) {
            var claves = Object.keys(r.porSede || {}); if (!claves.length) return;
            var rot = "Planilla · " + r.area, na = norm(rot), idx = -1;
            out.forEach(function (f, i) { if (f.comun && norm(f.comun) === na) idx = i; });
            var suma = claves.reduce(function (a, k) { return a + r.porSede[k]; }, 0) + (r.comun || 0);
            var total = r.exacto ? suma : (idx >= 0 ? out[idx].monto : 0);
            if (!(total > 0)) return;
            var nuevas = [];
            claves.forEach(function (k) {
                var m = r.exacto ? r.porSede[k] : total * r.porSede[k] / suma;
                nuevas.push({ k: hashK("sueldo|" + na + "|" + k), tab: "Planilla Sueldo", sede: k, comun: null, concepto: "Planilla Sueldo", sub: null, monto: Math.round(m * 100) / 100, origen: r.exacto ? "archivo" : "proporcion", mesRef: r.exacto ? "" : r.mes });
            });
            var resto = Math.round((total - nuevas.reduce(function (a, f) { return a + f.monto; }, 0)) * 100) / 100;
            if (resto > 0.5) nuevas.push({ k: hashK("sueldo|" + na + "|comun"), tab: "Planilla Sueldo", sede: null, comun: rot, concepto: "Planilla Sueldo", sub: null, monto: resto });
            if (idx >= 0) out.splice(idx, 1);
            out = out.concat(nuevas); usadas.push(r.area);
        });
        out.usadas = usadas;
        return out;
    }

    /* Alquiler que la planilla no trae este mes (ya pagado, o sin cargar): se completa con lo que Dirección anotó
       para esa sede (manual) o, si no hay, con el último alquiler que se leyó de la planilla (memoria: { sede: { monto, mes } }).
       No toca los renglones leídos; devuelve la lista con los renglones agregados (origen: "manual" | "anterior"). */
    function esAlquiler(f) { return /alquiler/i.test(String((f && f.tab) || "")); }
    function completarAlquiler(filas, sedes, manual, memoria) {
        var out = (filas || []).slice(), con = {};
        out.forEach(function (f) { if (f.sede && esAlquiler(f) && f.monto > 0) con[f.sede] = 1; });
        (sedes || []).forEach(function (x) {
            var k = x.clave; if (con[k]) return;
            var mn = Number(manual && manual[k] && manual[k].alquiler) || 0, me = memoria && memoria[k];
            if (mn > 0) out.push({ k: "alqm_" + k, tab: "Alquileres", sede: k, comun: null, concepto: "Alquileres", sub: null, monto: mn, origen: "manual" });
            else if (me && me.monto > 0) out.push({ k: "alqa_" + k, tab: "Alquileres", sede: k, comun: null, concepto: "Alquileres", sub: null, monto: me.monto, origen: "anterior", mesRef: me.mes || "" });
        });
        return out;
    }
    function memoriaAlquiler(previa, filas, mes) {
        var m = {}; Object.keys(previa || {}).forEach(function (k) { m[k] = previa[k]; });
        (filas || []).forEach(function (f) { if (f.sede && esAlquiler(f) && f.monto > 0 && !f.origen) m[f.sede] = { monto: f.monto, mes: mes }; });
        return m;
    }
    function repartirPE(filas, sedes) {
        var r = { sedes: {}, comunes: [], totalComun: 0, total: 0, porSede: 0 }, cm = {};
        (sedes || []).forEach(function (x) { r.sedes[x.clave] = { directo: 0, repartido: 0, monto: 0, rubros: {}, lineas: [] }; });
        (filas || []).forEach(function (f) {
            r.total += f.monto;
            if (f.sede && r.sedes[f.sede]) { var s = r.sedes[f.sede]; s.directo += f.monto; s.rubros[f.concepto] = (s.rubros[f.concepto] || 0) + f.monto;
                var rb = esAlquiler(f) ? "Alquiler" : /planilla|sueldo/i.test(f.tab || "") ? "Sueldos" : (f.sub || f.concepto), l = s.lineas.filter(function (y) { return y.rubro === rb; })[0];
                if (!l) { l = { rubro: rb, monto: 0 }; s.lineas.push(l); }
                l.monto = Math.round((l.monto + f.monto) * 100) / 100; if (f.origen) { l.origen = f.origen; if (f.mesRef) l.mesRef = f.mesRef; } }
            else { var c = f.comun || f.concepto; cm[c] = (cm[c] || 0) + f.monto; r.totalComun += f.monto; }
        });
        var n = Object.keys(r.sedes).length;
        r.porSede = n ? r.totalComun / n : 0;
        Object.keys(r.sedes).forEach(function (k) { var s = r.sedes[k]; s.repartido = Math.round(r.porSede); s.directo = Math.round(s.directo); s.monto = s.directo + s.repartido; });
        r.comunes = Object.keys(cm).map(function (c) { return { concepto: c, monto: Math.round(cm[c]) }; }).sort(function (a, b) { return b.monto - a.monto; });
        r.total = Math.round(r.total); r.totalComun = Math.round(r.totalComun); r.porSede = Math.round(r.porSede);
        return r;
    }

    /* ---------- ingresos contra el punto de equilibrio: real (desde que arrancó el sistema) y proyectado ----------
       Tres pisos, como los pidió Dirección:
         1) Punto de equilibrio de sucursal: lo que cuesta tener abiertas las sucursales (alquileres, servicios
            básicos, sueldos y proveedores fijos).
         2) Punto de equilibrio + responsabilidades: además, lo que no es de una sucursal (proveedores temporales,
            dietas, créditos bancarios, préstamos y finiquitos).
         3) Punto de equilibrio + responsabilidades + crowdfunding: además, las cuotas del crowdfunding.
       Los costos salen de la planilla (una columna por mes); los ingresos, del sistema de cada país. */
    var PISO_SUC = ["1.Alquileres", "2.Servicios Basicos", "3.Planilla Sueldo", "4.Proveedores Fijos"];
    function claveMes(y, m) { return y + "-" + pad(m); }
    function sumarMes(k, n) { var y = +k.slice(0, 4), m = +k.slice(5, 7) - 1 + n; return claveMes(y + Math.floor(m / 12), ((m % 12) + 12) % 12 + 1); }
    function diasDelMes(k) { return new Date(+k.slice(0, 4), +k.slice(5, 7), 0).getDate(); }
    /* Costos de cada mes de la planilla del punto de equilibrio (pestaña resumen): { 'AAAA-MM': { suc, resp, rubros } }. */
    function costosPorMes(h, hoy) {
        var out = {}; if (!h || !h.cab || !h.filas) return out;
        hoy = hoy || new Date();
        var d = fija(h.cab), cols = columnasFecha(h.cab, hoy, d > 0 ? d : undefined, h.titulo).filter(function (c) { return !c.f.d; });
        h.filas.forEach(function (f) {
            if (esFilaTotal(f, h.num)) return;
            var nom = [f[0], d > 0 ? f[d] : ""].filter(function (t) { return t && !numero(t); }).join(" ").trim();
            if (!nom || NO_PAGO.test(nom) || RESUMEN.test(nom)) return;
            var tab = tabDeFila(nom), piso = tab && PISO_SUC.indexOf(tab) >= 0 ? "suc" : "resp", rubro = tab ? tab.replace(/^\d+\.\s*/, "") : nom;
            cols.forEach(function (c) {
                var v = numero(f[c.j]); if (!v || v.pct) return;
                var k = claveMes(c.f.y, c.f.m), o = out[k] || (out[k] = { suc: 0, resp: 0, rubros: {} });
                o[piso] += v.n; o.rubros[rubro] = (o.rubros[rubro] || 0) + v.n;
            });
        });
        return out;
    }
    /* Costo de cada mes de UNA pestaña (1.Alquileres, 2.Servicios Basicos…) o de su «Historial»: la fila TOTAL de cada
       columna de mes; si no tiene, la suma de los renglones (sin los subtotales de grupo). { 'AAAA-MM': monto } */
    function costosTab(g, hoy) {
        var h = ordenar(g || []), out = {}; if (!h.filas.length) return out;
        var d = fija(h.cab), cols = columnasFecha(h.cab, hoy || new Date(), d > 0 ? d : undefined, h.titulo).filter(function (c) { return !c.f.d; });
        if (!cols.length) return out;
        var tot = h.filas.filter(function (f) { return esFilaTotal(f, h.num); })[0];
        var textos = function (f) { return f.filter(function (v, j) { return v !== "" && !(j && h.num[j]); }).length; };
        var cu = h.filas.map(textos).filter(function (n) { return n > 0; }).sort(function (a, b) { return a - b; }), tip = cu.length ? cu[Math.floor(cu.length / 2)] : 1;
        cols.forEach(function (c) {
            var n = 0;
            if (tot) { var v = numero(tot[c.j]); n = v && !v.pct ? v.n : 0; }
            else h.filas.forEach(function (f) { if (tip > 1 && textos(f) === 1) return; var x = numero(f[c.j]); if (x && !x.pct && x.n > 0) n += x.n; });
            if (n > 0) { var k = claveMes(c.f.y, c.f.m); out[k] = Math.max(out[k] || 0, Math.round(n * 100) / 100); }
        });
        return out;
    }
    /* Junta lo leído de las pestañas, de sus Historiales y lo guardado antes: de cada rubro y mes, lo más alto
       (la planilla pone en 0 lo que ya se pagó; el costo del mes es lo más alto que se vio). lista: [{ tab, meses }] */
    function unirCostos(lista, previo) {
        var out = {};
        var poner = function (k, tab, n) { if (!(n > 0)) return; var o = out[k] || (out[k] = {}); if (!(o[tab] >= n)) o[tab] = n; };
        Object.keys(previo || {}).forEach(function (k) { Object.keys(previo[k] || {}).forEach(function (tab) { poner(k, tab, Number(previo[k][tab])); }); });
        (lista || []).forEach(function (x) { Object.keys(x.meses || {}).forEach(function (k) { poner(k, x.tab, x.meses[k]); }); });
        return out;
    }
    /* Sueldos: la pestaña principal trae solo lo que falta pagar. El costo de cada mes está en la pestaña «Resumen» del
       enlace de cada área (Oficina, Atc, Entrenadores). Arma una hoja igual a la principal (una fila por área, una columna
       por mes) con lo más alto entre las dos. Con «Importe bruto» se usa ese: el neto ya viene sin los adelantos, que
       también se pagaron. El «Resumen» no dice el año: es el de la primera columna de mes de la pestaña principal.
       areas: [{ area, g }] → grilla o null */
    function sueldosHistorial(g, areas, hoy) {
        var h = ordenar(g || []); if (!h.filas.length) return null;
        var d = fija(h.cab), cols = columnasFecha(h.cab, hoy || new Date(), d > 0 ? d : undefined, h.titulo).filter(function (c) { return !c.f.d; }); if (!cols.length) return null;
        var anio = cols[0].f.y, por = {}, nom = {}, ks = {}, hay = false, l = (areas || []).filter(function (a) { return a && a.area; });
        var poner = function (n, k, v) { var c = norm(n); nom[c] = nom[c] || String(n).trim(); var o = por[c] || (por[c] = {}); ks[k] = 1; if (!(o[k] >= v)) o[k] = v; };
        h.filas.forEach(function (f) {
            if (esFilaTotal(f, h.num)) return;
            var a = l.filter(function (x) { return f.some(function (t) { return norm(t) === norm(x.area); }); })[0], t = f.filter(function (v, j) { return v && !h.num[j] && !numero(v); });
            var n = a ? a.area : t[t.length - 1]; if (!n) return;
            cols.forEach(function (c) { var v = numero(f[c.j]); if (v && !v.pct && v.n > 0) poner(n, claveMes(c.f.y, c.f.m), v.n); });
        });
        l.forEach(function (a) {
            var q = a.g || [], cab = -1, ct = -1, cb = -1;
            for (var i = 0; i < Math.min(q.length, 4) && cab < 0; i++) if (norm((q[i] || [])[0]) === "mes") cab = i;
            if (cab < 0) return;
            q[cab].forEach(function (t, j) { var v = norm(t); if (cb < 0 && /^importe bruto/.test(v)) cb = j; if (ct < 0 && /^(neto a pagar|planilla total)/.test(v)) ct = j; });
            for (var r = cab + 1; r < q.length; r++) {
                var m = MESES.indexOf(norm(q[r][0])); if (m < 0) continue;
                [cb, ct].forEach(function (j) { var v = j < 0 ? null : numero(q[r][j]); if (v && !v.pct && v.n > 0) { poner(a.area, claveMes(anio, m + 1), v.n); hay = true; } });
            }
        });
        if (!hay) return null;
        var meses = Object.keys(ks).sort();
        return [["Servicio"].concat(meses.map(function (k) { var t = MESES[+k.slice(5) - 1]; return t.charAt(0).toUpperCase() + t.slice(1) + " (" + k.slice(0, 4) + ")"; }))]
            .concat(Object.keys(por).map(function (c) { return [nom[c]].concat(meses.map(function (k) { return por[c][k] > 0 ? por[c][k].toFixed(2).replace(".", ",") : ""; })); }));
    }
    /* Historial que Dirección carga de los archivos que no abren con el enlace. Dos formas:
       - un archivo con varias hojas: cada una empieza con una línea «### 5.Proveedores Temporales»;
       - una hoja copiada de Google Sheets y pegada (tab = la pestaña elegida).
       { tabs: { pestaña: grilla }, mal: [nombres sin meses o que no son una pestaña] } */
    function leerHistoriales(texto, tab, hoy) {
        var t = String(texto || "").replace(/^\ufeff/, ""), g = t.indexOf("\t") >= 0 ? t.split(/\r?\n/).map(function (f) { return f.split("\t").map(function (c) { return c.replace(/^"([\s\S]*)"$/, "$1").replace(/""/g, '"'); }); }) : csv(t), out = { tabs: {}, mal: [] }, cur = tab || null, por = {};
        g.forEach(function (f) {
            var m = /^\s*###\s*(.+?)\s*$/.exec(String(f[0] || "")); if (m) { cur = TABS_PE.filter(function (x) { return norm(x) === norm(m[1]); })[0] || null; if (!cur) out.mal.push(m[1]); return; }
            if (cur && f.some(function (c) { return String(c || "").trim(); })) (por[cur] = por[cur] || []).push(f.map(function (c) { return String(c || "").trim(); }));
        });
        Object.keys(por).forEach(function (k) { if (Object.keys(costosTab(por[k], hoy)).length) out.tabs[k] = por[k]; else out.mal.push(k); });
        return out;
    }
    /* { mes: { rubro: monto } } → { mes: { suc, resp, rubros } } */
    function pisos(mesTab) {
        var out = {};
        Object.keys(mesTab || {}).forEach(function (k) {
            var o = out[k] = { suc: 0, resp: 0, rubros: {} };
            Object.keys(mesTab[k]).forEach(function (tab) { var n = mesTab[k][tab]; o[PISO_SUC.indexOf(tab) >= 0 ? "suc" : "resp"] += n; o.rubros[tab.replace(/^\d+\.\s*/, "")] = n; });
        });
        return out;
    }
    /* Costo de un mes que viene: de cada rubro, lo más alto de los últimos 3 meses (hasta el de hoy). */
    function baseCostos(mesTab, mesHoy) {
        var por = {}, ks = Object.keys(mesTab || {}).filter(function (k) { return k <= mesHoy && k > sumarMes(mesHoy, -3); });
        ks.forEach(function (k) { Object.keys(mesTab[k]).forEach(function (tab) { por[tab] = Math.max(por[tab] || 0, mesTab[k][tab]); }); });
        if (!Object.keys(por).length) return null;
        return pisos({ x: por }).x;
    }
    /* Cuotas del crowdfunding por mes, en la moneda del país; lo que está en otra moneda se cuenta aparte (no se convierte). */
    function cuotasPorMes(h, moneda, hoy) {
        var out = {}, otras = {};
        pagos(h, "cf", { hoy: hoy || new Date(), todo: true, moneda: moneda }).forEach(function (p) {
            if (!p.fecha) return; var k = p.fecha.slice(0, 7);
            if (p.moneda === moneda) out[k] = (out[k] || 0) + p.monto; else otras[p.moneda] = (otras[p.moneda] || 0) + p.monto;
        });
        return { meses: out, otras: otras };
    }
    /* Proyección de los meses que vienen con el histórico:
       - con dos años de historia: el mismo mes del año pasado × la tendencia (últimos 12 meses ÷ los 12 anteriores,
         entre 0,7 y 1,3);
       - si no: el promedio de los últimos 3 meses cerrados.
       El mes en curso cierra al ritmo de lo que va (lo cobrado ÷ días que pasaron × días del mes). */
    function proyectarIngresos(meses, hoyISO, nFut) {
        var mesHoy = hoyISO.slice(0, 7), dia = +hoyISO.slice(8, 10), ks = Object.keys(meses || {}).filter(function (k) { return k <= mesHoy && meses[k] > 0; }).sort();
        if (!ks.length) return { filas: [], metodo: null, tendencia: null };
        var val = {}, filas = [], cerr = [];
        for (var k = ks[0]; k < mesHoy; k = sumarMes(k, 1)) { val[k] = meses[k] || 0; cerr.push(k); filas.push({ mes: k, tipo: "real", real: val[k], ing: val[k] }); }
        var rHoy = meses[mesHoy] || 0, dm = diasDelMes(mesHoy), cierre = dia > 0 && dia < dm ? Math.round(rHoy / dia * dm) : rHoy;
        val[mesHoy] = cierre; filas.push({ mes: mesHoy, tipo: "curso", real: rHoy, ing: cierre });
        var u12 = cerr.slice(-12), p12 = cerr.slice(-24, -12), suma = function (l) { return l.reduce(function (a, x) { return a + val[x]; }, 0); };
        var tend = u12.length === 12 && p12.length === 12 && suma(p12) > 0 ? Math.min(1.3, Math.max(0.7, suma(u12) / suma(p12))) : null;
        var u3 = cerr.slice(-3), prom3 = u3.length ? suma(u3) / u3.length : cierre;
        for (var i = 1; i <= (nFut == null ? 12 : nFut); i++) {
            var m = sumarMes(mesHoy, i), base = val[sumarMes(m, -12)], p = tend != null && base > 0 ? base * tend : prom3;
            val[m] = Math.round(p); filas.push({ mes: m, tipo: "proy", real: null, ing: val[m] });
        }
        return { filas: filas, metodo: tend != null ? "anual" : "promedio", tendencia: tend };
    }
    /* Une ingresos, costos y crowdfunding mes por mes. o.costos: { mes: { suc, resp } }; o.base: el costo de un mes que
       viene (baseCostos). Los meses que vienen toman lo más alto entre lo que trae la planilla y la base; el crowdfunding
       que la planilla todavía no trae, el promedio de sus últimos 3 meses. Antes de la planilla, el mes queda sin costo. */
    function proyeccionPE(o) {
        var ing = o.ingresos || { filas: [] }, cos = o.costos || {}, cf = o.cuotas || {}, base = o.base || null;
        var kc = Object.keys(cos).filter(function (k) { return cos[k].suc + cos[k].resp > 0; }).sort(), kf = Object.keys(cf).filter(function (k) { return cf[k] > 0; }).sort();
        var promCf = function () { var l = kf.slice(-3); return l.length ? l.reduce(function (a, k) { return a + cf[k]; }, 0) / l.length : 0; };
        return ing.filas.map(function (f) {
            var c = cos[f.mes], cEst = false, q = cf[f.mes], qEst = false;
            if (f.tipo === "proy" && base) { var s = c ? c.suc : 0, rp = c ? c.resp : 0; if (base.suc > s || base.resp > rp) cEst = true; c = { suc: Math.max(s, base.suc), resp: Math.max(rp, base.resp) }; }
            if (c && !(c.suc + c.resp > 0)) c = null;
            if (!c && kc.length && f.mes < kc[0]) c = null;
            if (q == null && kf.length && f.mes > kf[kf.length - 1]) { q = promCf(); qEst = true; }
            var r = { mes: f.mes, tipo: f.tipo, real: f.real, ing: f.ing, costoEstimado: cEst, cfEstimado: qEst };
            if (c) {
                r.pe1 = Math.round(c.suc); r.pe2 = Math.round(c.suc + c.resp); r.cf = Math.round(q || 0); r.pe3 = r.pe2 + r.cf;
                r.res1 = Math.round(f.ing - r.pe1); r.res2 = Math.round(f.ing - r.pe2); r.res3 = Math.round(f.ing - r.pe3);
            }
            return r;
        });
    }
    /* Ingresos por mes de la respuesta de reporte_ventas (agrupado por mes). */
    function ingresosDe(r) {
        if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = null; } }
        if (r && r.result && !r.filas) r = r.result;
        var o = {}; ((r && r.filas) || []).forEach(function (f) { var k = String(f.grupo || "").slice(0, 7); if (/^\d{4}-\d{2}$/.test(k)) o[k] = (o[k] || 0) + (Number(f.total) || 0); });
        return o;
    }

    /* Tipo de cambio del día del banco central (lo pone la página al abrir): { v, fecha, fuente, moneda } */
    var TC = { v: 0, fecha: "", fuente: "", moneda: "Bs" };
    function ponerTc(o) { Object.keys(o || {}).forEach(function (k) { TC[k] = o[k]; }); }
    /* La lista de inversionistas del crowdfunding («Nombre y Apellido», «Inversion (USD)», «Inversion (Bs)», «Interes Anual»)
       como préstamos, con el mismo criterio que muestra Puntos de equilibrio: una fila numerada por préstamo, el grupo sale
       del subtotal de arriba («Interes Fijos»…) y no se suman subtotales ni totales. Si una fila trae las dos monedas, son dos.
       Mismo formato que FRANQ.prestamos: [{ id, n, grupo, acreedor, moneda, saldo, atrasos, tasa, frecuencia, cuotas }] */
    /* Préstamos sin NADA anotado en los meses del calendario de pagos (ni un monto ni un guion): Dirección decidió (29/12/2026)
       que su interés no va en el gasto de cada mes, se muestra aparte porque se acumula. Al anotar un pago (o un guion) vuelve solo.
       Sin calendario, o si nadie tiene nada anotado, no se aparta a ninguno. Devuelve { "n|nombre|saldo": anotado }. */
    var MES_COL = /^\s*(enero|febrero|marzo|abril|mayo|junio|julio|agosto|sept?iembre|octubre|noviembre|diciembre)\b/i;
    function claveInv(n, nom) { return String(n || "").trim() + "|" + norm(nom).replace(/\s+/g, " ").trim(); }
    function pagosAnotados(filas) {
        var o = {}, alguno = false, jN = -1, js = [];
        for (var i = 0; i < (filas || []).length; i++) {
            var f = filas[i], c = -1; f.forEach(function (x, j) { if (c < 0 && /nombre y apellido|inversionista/i.test(x || "")) c = j; });
            if (c >= 0) { if (jN >= 0) break; jN = c; f.forEach(function (x, j) { if (j > c && MES_COL.test(x || "")) js.push(j); }); if (!js.length) return {}; continue; }
            if (jN < 0 || !String(f[jN] || "").trim() || !/^\d+$/.test(String(f[0] || "").trim())) continue;
            var v = js.some(function (j) { return String(f[j] == null ? "" : f[j]).trim() !== ""; }), k = claveInv(f[0], f[jN]); o[k] = o[k] || v; alguno = alguno || v;
        }
        return alguno ? o : {};
    }
    function inversionistas(filas) {
        var anotado = pagosAnotados(filas);
        var h = ordenar(filas), cab = h.cab, out = [], jNom = -1;
        cab.forEach(function (c, j) { if (jNom < 0 && /nombre|apellido|inversionista|inversor|acreedor|prestamista/i.test(c)) jNom = j; });
        if (jNom < 0) return out;
        var caps = []; cab.forEach(function (c, j) { if (j !== jNom && h.num[j] && /capital|monto|pr[eé]stamo|aporte|invers/i.test(c) && !/tasa|%|inter/i.test(c)) caps.push(j); });
        var sinSaldo = caps.filter(function (j) { return !/saldo/i.test(cab[j]); }); if (sinSaldo.length) caps = sinSaldo;   // el «Saldo Capital» repite lo invertido
        var tasaCol = function (re) { for (var j = 0; j < cab.length; j++) if (h.num[j] && re.test(cab[j])) return j; return -1; };
        var tasas = [[tasaCol(/inter[eé]s anual|tasa anual/i), 1], [tasaCol(/inter[eé]s trimestral|tasa trimestral/i), 4], [tasaCol(/inter[eé]s mensual|tasa mensual/i), 12]].filter(function (t) { return t[0] >= 0; });
        if (!caps.length || !tasas.length) return out;
        var jTipo = -1; cab.forEach(function (c, j) { if (jTipo < 0 && /detalle\s+(de\s+)?inter|forma de pago|frecuencia|modalidad/i.test(c)) jTipo = j; });
        var conN = /^\s*n/i.test(cab[0] || ""), grupo = "";
        for (var i = 0; i < h.filas.length; i++) {
            var f = h.filas[i], nom = String(f[jNom] || "").trim(), n = String(f[0]).trim();
            if (/nombre y apellido/i.test(nom)) break;   // otra tabla más abajo (devolución de capital): repite a los mismos
            if (esFilaTotal(f, h.num)) continue;
            if (conN && !/^\d+$/.test(n)) { var t = f.filter(function (x, j) { return j && !h.num[j] && x; })[0]; if (t) grupo = t; continue; }
            if (!nom) continue;
            var tasa = null; tasas.some(function (x) { var v = numero(f[x[0]]); if (v && v.n > 0) tasa = Math.round(v.n * x[1] * 100) / 100; return tasa != null; });
            caps.forEach(function (j) {
                var x = numero(f[j]); if (!x || x.pct || !(x.n > 0)) return;
                var usd = monedaDe(cab[j], f[j], TC.moneda || "Bs") === "USD";
                var reg = { id: "i" + i + "_" + j, n: Number(n) || i + 1, grupo: grupo, acreedor: nom.replace(/\s+/g, " "), moneda: usd ? "USD" : "LOCAL", saldo: x.n, atrasos: 0, tasa: tasa, frecuencia: jTipo >= 0 ? f[jTipo] : "", cuotas: {} }, an = anotado[claveInv(n, nom)];
                if (an != null) reg.sinPago = !an;
                out.push(reg);
            });
        }
        return out;
    }
    /* El id no depende de la fila: si agregan inversionistas arriba, lo que ya estaba marcado sigue siendo del mismo préstamo */
    function idInv(x, vez) { return "v_" + norm(x.acreedor).replace(/[^a-z0-9]+/g, "").slice(0, 40) + "_" + x.moneda + "_" + Math.round(x.saldo * 100) + "_" + vez; }
    /* Esta planilla no trae un plan de cuotas: por cada mes desde «desde» (AAAA-MM) va el interés, capital × tasa anual ÷ 12 */
    function cuotasInteres(lista, desde, n) {
        return (lista || []).map(function (x) {
            var c = {}, v = Math.round(x.saldo * (x.tasa || 0) / 12) / 100;
            if (v > 0 && !x.sinPago) for (var i = 0; i < n; i++) c[sumarMes(desde, i)] = v;
            return Object.assign({}, x, { cuotas: c });
        });
    }
    /* Varias pestañas enlazadas repiten a los mismos inversionistas (el resumen y el detalle): cada préstamo va una sola vez.
       Dos préstamos iguales de la misma persona en la misma pestaña sí son dos. */
    function unirInversionistas(listas) {
        var out = [], hay = {};
        (listas || []).slice().sort(function (a, b) { return b.length - a.length; }).forEach(function (l) {
            var va = {};
            l.forEach(function (x) {
                var k = norm(x.acreedor) + "|" + x.moneda + "|" + x.saldo, id; va[k] = (va[k] || 0) + 1; id = idInv(x, va[k]);
                if (va[k] > (hay[k] || 0)) { hay[k] = va[k]; out.push(Object.assign({}, x, { id: id })); return; }
                /* el mismo préstamo en otra pestaña: vale la que trae el calendario, y con un solo pago anotado alcanza */
                if (x.sinPago != null) out.forEach(function (y) { if (y.id === id) y.sinPago = y.sinPago == null ? x.sinPago : y.sinPago && x.sinPago; });
            });
        });
        return out;
    }
    /* Tipo de cambio del día del banco central (BCB en Bolivia, BCP en Paraguay). El servidor lo baja tres veces por día
       a hold_tc/AAAA-MM (solo lo lee Dirección General); quien lo lee deja una copia en (py_)pe_config/cambio para que
       Administración vea lo mismo. */
    function leerTc(db, PY) {
        var MON = PY ? "Gs" : "Bs", hoy = new Date(), campo = PY ? "py" : "bo", p2 = function (n) { return ("0" + n).slice(-2); };
        var mes = function (d) { return d.getFullYear() + "-" + p2(d.getMonth() + 1); }, ant = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
        var copia = db.collection((PY ? "py_" : "") + "pe_config").doc("cambio");
        var ultimo = function (docs) {
            var mejor = null;
            docs.forEach(function (d) { if (!d || !d.exists) return; var dias = (d.data() || {}).dias || {}; Object.keys(dias).forEach(function (dd) {
                var x = dias[dd] || {}, v = Number(x[campo]) || (!PY && Number(x.br)) || 0, f = d.id + "-" + p2(dd);
                if (v > 0 && f <= mes(hoy) + "-" + p2(hoy.getDate()) && (!mejor || f > mejor.fecha)) mejor = { v: v, fecha: f };
            }); });
            return mejor;
        };
        return Promise.all([mes(hoy), mes(ant)].map(function (k) { return db.collection("hold_tc").doc(k).get(); })).then(function (docs) {
            var m = ultimo(docs); if (!m) throw new Error("sin dato");
            var o = { v: m.v, fecha: m.fecha, fuente: PY ? "BCP" : "BCB", moneda: MON };
            copia.set(o).catch(function () {});
            return o;
        }).catch(function () {
            return copia.get().then(function (d) { var o = d.exists ? d.data() : null; return o && o.v > 0 ? { v: o.v, fecha: o.fecha, fuente: o.fuente, moneda: MON } : { moneda: MON }; }, function () { return { moneda: MON }; });
        }).then(function (o) { ponerTc(o); });
    }
    /* gid de las pestañas visibles, leídos de la vista web (htmlview) de la planilla: las ocultas no aparecen ahí */
    function gidsVisibles(html) { var out = [], re = /items\.push\(\{name:\s*"[^"]*"[^}]*?gid:\s*"(\d+)"/g, m; while ((m = re.exec(String(html || "")))) out.push(m[1]); return out; }
    var API = { alinearDetalle: alinearDetalle, sueldosHistorial: sueldosHistorial, leerHistoriales: leerHistoriales, inversionistas: inversionistas, pagosAnotados: pagosAnotados, unirInversionistas: unirInversionistas, cuotasInteres: cuotasInteres, leerTc: leerTc, ponerTc: ponerTc, TC: TC, gidsVisibles: gidsVisibles, detalleDe: detalleDe, detallesDe: detallesDe, areasDe: areasDe, indiceMeses: indiceMeses, mesDelIndice: mesDelIndice, sueldosMes: sueldosMes, sueldosMancomunado: sueldosMancomunado, resumenSueldos: resumenSueldos, aplicarSueldos: aplicarSueldos, elegirPE: elegirPE, HIST_PE: ["Historial", "Histrorial", "Histórico", "Historico"], TABS_PE: TABS_PE, tabDeFila: tabDeFila, urlTab: urlTab, filasPE: filasPE, repartirPE: repartirPE, completarAlquiler: completarAlquiler, memoriaAlquiler: memoriaAlquiler, egresosPorSede: egresosPorSede,  idDe: idDe, gidDe: gidDe, urlCsv: urlCsv, enlaces: enlaces, csv: csv, numero: numero, ordenar: ordenar, esFilaTotal: esFilaTotal, fmt: fmt, fija: fija, fijaTabla: fijaTabla, pagos: pagos, norm: norm, fechaDe: fechaDe, totalMes: totalMes, columnasFecha: columnasFecha, monedaDe: monedaDe, sumaMonedas: sumaMonedas, textoMonedas: textoMonedas, PISO_SUC: PISO_SUC, costosPorMes: costosPorMes, cuotasPorMes: cuotasPorMes, proyectarIngresos: proyectarIngresos, proyeccionPE: proyeccionPE, ingresosDe: ingresosDe, sumarMes: sumarMes, costosTab: costosTab, unirCostos: unirCostos, pisos: pisos, baseCostos: baseCostos };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.PUNTOS = API;
})(this);
