/* =====================================================================================================
   Plan de expansión · cuentas (sin pantalla). Todo en dólares. Los datos llegan de los otros módulos.
   La pregunta que manda: con lo que de verdad vende una sucursal, ¿en cuánto recupera su plata el que la compra?
   Sin contar crecimiento, impuestos ni el trabajo del dueño: es la cuenta más simple y la más honesta.
   ===================================================================================================== */
(function (raiz) {
    "use strict";
    var META = 48;   // 4 años (Dirección, 25/12/2026): meses en que el comprador debería recuperar su plata, si no se pone otro
    function r2(n) { return Math.round(n * 100) / 100; }
    function num(v, d) { if (v == null || v === "" || typeof v === "boolean") return d; var n = Number(v); return isFinite(n) && n >= 0 ? n : d; }

    /* Una sucursal vista por el que la compra. x = { venta, costo } por mes; k = { precio, cuota, regalia, marketing, meta }.
       Sin el costo de la sucursal no hay cuenta: no se inventa. */
    function sede(x, k) {
        var pct = (num(k.regalia, 0) + num(k.marketing, 0)) / 100, meta = num(k.meta, META) || META, pide = r2(num(k.precio, 0) + num(k.cuota, 0));
        var o = { n: x.n, meses12: x.meses12, venta: num(x.venta, 0), costo: x.costo == null ? null : num(x.costo, 0), pide: pide, paga: r2(num(x.venta, 0) * pct) };
        if (o.costo == null) return Object.assign(o, { queda: null, meses: null, vale: null, necesita: null, cumple: null });
        o.queda = r2(o.venta - o.paga - o.costo);
        o.meses = pide > 0 && o.queda > 0 ? Math.ceil(pide / o.queda) : null;      // null = nunca la recupera
        o.vale = r2(Math.max(0, o.queda * meta));                                   // lo máximo que puede pagar (precio + cuota)
        o.necesita = pct < 1 ? r2((pide / meta + o.costo) / (1 - pct)) : null;      // lo que tendría que vender por mes
        o.cumple = pide > 0 ? o.meses != null && o.meses <= meta : null;
        return o;
    }
    /* Todas, de la que más vende a la que menos, y el promedio de las que tienen costo. */
    function valor(lista, k) {
        var L = (lista || []).filter(function (x) { return x.venta > 0; }).map(function (x) { return sede(x, k); }).sort(function (a, b) { return b.venta - a.venta; });
        var c = L.filter(function (x) { return x.costo != null; }), s = function (q) { return c.reduce(function (a, x) { return a + x[q]; }, 0); };
        return { lista: L, conCosto: c.length, cumplen: c.filter(function (x) { return x.cumple; }).length, vale: r2(s("vale")), pide: c.length ? r2(c[0].pide * c.length) : 0,
            promedio: c.length ? sede({ n: "Promedio", venta: s("venta") / c.length, costo: s("costo") / c.length }, k) : null };
    }
    /* La sucursal modelo: hasta cuánto puede costar la obra para vender una igual, al precio que aguanta, y que nos quede GANAR % de lo que costó.
       s = los supuestos de la sucursal tipo: los intereses también salen de ahí. */
    var GANAR = 15;
    function obraMax(vale, s) {
        var i = num(s.crowd_pct, 0) / 100 * num(s.tasa, 0) / 1200 * (num(s.meses_obra, 0) + num(s.meses_venta, 0));
        return r2(num(vale, 0) / (1 + GANAR / 100 + i));
    }
    /* Qué punto conviene: para cada obra civil, a cuánto hay que vender para ganar GANAR % y cuánto tiene que vender por mes esa sucursal
       para que el comprador recupere su plata en la meta. base = lo que cuesta por mes la sucursal modelo. */
    function puntos(kit, civil, s, k, base) {
        var paso = Math.max(1000, Math.round((civil > 0 ? civil : kit) / 5 / 1000) * 1000), l = [];
        var i = num(s.crowd_pct, 0) / 100 * num(s.tasa, 0) / 1200 * (num(s.meses_obra, 0) + num(s.meses_venta, 0)), pct = (num(k.regalia, 0) + num(k.marketing, 0)) / 100;
        for (var n = 1; n <= 6; n++) { var c = paso * n, t = kit + c, pide = r2(t * (1 + GANAR / 100 + i)); l.push({ civil: c, total: t, pide: pide, venta: base != null && pct < 1 ? r2((pide / (num(k.meta, META) || META) + base) / (1 - pct)) : null }); }
        return l;
    }
    /* Las que ya están abiertas: cuánto vale lo que se invirtió (kit más obra civil) contra lo que un comprador puede pagar recuperando en la meta.
       hecha = { sucursal: obra civil escrita por Dirección }; sin escribir se usa la de la sucursal tipo (estimada). */
    function abiertas(lista, kit, tipo, hecha, k) {
        var pct = (num(k.regalia, 0) + num(k.marketing, 0)) / 100, meta = num(k.meta, META) || META;
        return (lista || []).map(function (x) {   // sin los costos de la sucursal se sabe lo invertido, pero no lo que paga un comprador
            var ok = x.costo != null, h = num((hecha || {})[x.n], null), civil = h == null ? num(tipo, null) : h, inv = civil == null ? null : r2(kit + civil);
            return { n: x.n, venta: x.venta, hecha: h, civil: civil, inversion: inv, vale: x.vale, paga: ok ? r2(Math.max(0, x.vale - kit)) : null, dif: inv == null || !ok ? null : r2(x.vale - inv),
                necesita: ok && inv != null && pct < 1 ? r2((inv / meta + x.costo) / (1 - pct)) : null };
        });
    }
    /* El mismo dato escrito en varios lugares. l = [{ donde, v }]; v null = usa el que manda. Se perdona 1 % por el redondeo del dólar. */
    function igual(manda, l) {
        var mal = (l || []).filter(function (x) { return x.v != null && Math.abs(x.v - manda) > Math.max(0.01, manda * 0.01); });
        return { ok: !mal.length, mal: mal };
    }

    /* Lo que no sale de una planilla y un franquiciante tiene que tener antes de vender. Dirección lo va tildando. */
    var BASES = [
        { id: "modelo", t: "Una sucursal modelo que ya gana lo que prometemos", d: "Doce meses seguidos con ventas y costos reales para mostrar. Es la mejor prueba para vender." },
        { id: "marca", t: "Marca registrada en el país", d: "Sin la marca a nombre de la empresa no hay nada que licenciar." },
        { id: "contrato", t: "Contrato de franquicia hecho por un abogado del país", d: "Plazo, zona, regalía, qué pasa si no paga, cómo se vende o se cierra." },
        { id: "carpeta", t: "Carpeta de información para el comprador", d: "Ventas y costos reales, inversión total, riesgos y sucursales cerradas. Se entrega y se firma antes de cobrar." },
        { id: "manual", t: "Manual de operación", d: "Clases, ventas, caja, limpieza, equipos y atención, paso a paso." },
        { id: "perfil", t: "A quién le vendemos y a quién no", d: "Plata propia mínima, tiempo que le va a dedicar y referencias." },
        { id: "zona", t: "Zonas", d: "Qué territorio le toca a cada una, para que no se saquen clientes entre ellas." },
        { id: "apertura", t: "Entrenamiento y acompañamiento de apertura", d: "Quién lo da, cuántas semanas y qué tiene que saber el dueño antes de abrir." },
        { id: "control", t: "Visitas y control de calidad", d: "Quién visita, cada cuánto y con qué lista. Es lo que justifica la regalía." },
        { id: "inversores", t: "Contrato firmado con cada inversionista de crowdfunding", d: "Monto, interés, fecha de devolución y qué pasa si la sucursal tarda en venderse." }
    ];

    /* La revisión: qué está bien, qué está mal y qué hay que pulir. Cada punto dice por qué y dónde se arregla.
       d = { k, valor, tipo (CONSTRUIR.cuenta), s (supuestos de la sucursal tipo), venta (promedio real por mes), reciente (el de los últimos 3 meses: una sucursal nueva puede estar subiendo), modelo: { ingresos }, numeros: [{ nombre, ok }], hoy: { ingreso, resultado, interes, deuda },
             migra: { sedes, cobra, gasta }, gastoFranq, vacios: [rubros en 0 de la planilla central] }. plata(n) da el texto en dólares. */
    function revision(d, plata) {
        var L = [], P = d.valor.promedio, k = d.k, mas = function (n, q, t, x, ir) { L.push({ nivel: n, id: q, t: t, x: x, ir: ir }); };
        var anios = function (m) { return m < 24 ? m + " meses" : String(Math.round(m / 12 * 10) / 10).replace(".", ",") + " años"; };
        if (!(k.precio > 0)) mas("mal", "precio", "Falta el precio de venta", "Sin precio no se puede calcular nada de la venta.", "numeros");
        else if (P) {
            if (P.cumple) mas("bien", "comprador", "Al que compra le cierra", "Con el promedio de hoy recupera su plata en " + anios(P.meses) + ".", "valor");
            else mas("mal", "comprador", "Al que compra no le cierra el precio", (P.meses ? "Con lo que vende la sucursal promedio, tarda " + anios(P.meses) + " en recuperar " + plata(P.pide) + "." : "Con lo que vende la sucursal promedio, nunca recupera " + plata(P.pide) + ".") + " Para lograrlo en " + anios(k.meta) + " tiene que vender " + plata(P.necesita) + " por mes; hoy vende " + plata(P.venta) + ".", "valor");
            if (!P.cumple && d.valor.cumplen) mas("bien", "algunas", d.valor.cumplen + " de " + d.valor.conCosto + " sucursales sí aguantan el precio", "Empezá a vender por esas.", "valor");
        } else mas("pulir", "costos", "Faltan los costos por sucursal", "Sin ellos no se sabe en cuánto recupera su plata el que compra. Tiene que estar enlazada la planilla «Punto de equilibrio»; después se abre una vez el tablero «Sedes».", "valor");
        var M = d.elegida;
        if (M && M.costo != null && k.precio > 0) mas(M.cumple ? "bien" : "pulir", "elegida", "La sucursal modelo es " + M.n, M.cumple ? "Al precio de hoy le cierra al que la compra." : "Todavía no aguanta el precio: puede pagar hasta " + plata(M.vale) + " y pedimos " + plata(M.pide) + ". O baja el precio, o " + M.n + " vende " + plata(M.necesita) + " por mes; hoy vende " + plata(M.venta) + ".", "valor");
        if (!(d.s.costo > 0)) mas("mal", "costo", "Falta el costo real de construir", "Mientras falte, no se puede decir si construir y vender deja ganancia.", "numeros");
        else if (k.precio > 0) {
            var p = d.tipo.pct;
            if (p < 0) mas("mal", "margen", "Construir para vender pierde plata", "Cada sucursal deja " + plata(d.tipo.gana) + ".", "construir");
            else if (p < 15) mas("mal", "margen", "Se vende casi a lo que cuesta", "Cada sucursal deja " + plata(d.tipo.gana) + ", el " + String(Math.round(p * 10) / 10).replace(".", ",") + " % de lo que costó. Un atraso en la obra o en la venta se lo come.", "construir");
            else mas("bien", "margen", "Construir para vender deja ganancia", "Cada sucursal deja " + plata(d.tipo.gana) + ", el " + Math.round(p) + " % de lo que costó.", "construir");
            if (!(d.s.meses_venta > 0)) mas("pulir", "plazo", "El plan supone vender el mismo día que se abre", "Poné los meses que se tarda de verdad en encontrar comprador: cada mes suma intereses.", "construir");
            if (d.s.crowd_pct >= 100) mas("pulir", "propio", "Se construye solo con plata prestada", "Si la venta se atrasa no hay con qué pagar intereses. Conviene poner una parte propia.", "construir");
        }
        var real = d.venta > 0 ? d.venta : P ? P.venta : 0;   // lo real se conoce aunque falten los costos
        if (real > 0 && d.modelo.ingresos > Math.max(real, d.reciente || 0) * 1.15) mas("mal", "promesa", "Al comprador se le muestran ventas que no son las nuestras", "La presentación usa " + plata(d.modelo.ingresos) + " por mes; el promedio real es " + plata(real) + ". Si después no se cumple, es un reclamo.", "numeros");
        var dis = d.numeros.filter(function (x) { return !x.ok; });
        if (dis.length) mas("mal", "numeros", "Hay números distintos según la pantalla", dis.map(function (x) { return x.nombre; }).join(", ") + ". Se arregla con un botón en «Los números».", "numeros");
        else mas("bien", "numeros", "Todas las pantallas usan los mismos números", "Precio, cuota, regalía, ventas y costos coinciden.", "numeros");
        var h = d.hoy;
        if (h && h.ingreso > 0) {
            if (h.interes > 0) { var q = h.interes / h.ingreso; mas(q > 0.15 ? "mal" : "bien", "interes", "Los intereses se llevan " + Math.round(q * 100) + " de cada 100 que entran", q > 0.15 ? "Cada obra nueva con crowdfunding suma sobre esto. Primero hay que bajar la deuda cara." : "Es un peso que la empresa aguanta.", "proyectado"); }
            if (h.resultado != null) mas(h.resultado < 0 ? "mal" : "bien", "resultado", h.resultado < 0 ? "Hoy la empresa pierde plata cada mes" : "Hoy la empresa gana cada mes", plata(h.resultado) + " por mes, con todas las responsabilidades y los intereses.", "proyectado");
        }
        if (d.migra && d.migra.sedes > 0 && k.precio > 0 && d.valor.conCosto) {
            if (d.valor.vale < d.valor.pide * 0.9) mas("mal", "migracion", "Vender todas las de hoy a ese precio no se sostiene", "Se cuenta con " + plata(d.valor.pide) + "; con lo que ganan hoy, un comprador puede pagar " + plata(d.valor.vale) + " entre todas.", "valor");
            if (d.migra.cobra > 0) mas(d.migra.cobra >= d.migra.gasta ? "bien" : "mal", "central", d.migra.cobra >= d.migra.gasta ? "Como franquiciante, la regalía alcanza para la oficina" : "Como franquiciante, la regalía no alcanza para la oficina", "Se cobra " + plata(d.migra.cobra) + " y se gasta " + plata(d.migra.gasta) + " por mes.", "migracion");
        }
        if ((d.vacios || []).length) mas("pulir", "central0", "La oficina del franquiciante está incompleta", "Están en cero: " + d.vacios.join(", ") + ". Sin eso no hay servicio que justifique la regalía.", "migracion");
        if (!(d.gastoFranq > 0)) mas("pulir", "atender", "Atender una franquicia figura gratis", "En «Cuántas por año» el gasto por franquicia está en 0. Poné lo que cuestan las visitas y el soporte.", "construir");
        return L;
    }
    var API = { META: META, GANAR: GANAR, obraMax: obraMax, puntos: puntos, abiertas: abiertas, BASES: BASES, sede: sede, valor: valor, igual: igual, revision: revision, r2: r2, num: num };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.PLANEXP = API;
})(typeof window !== "undefined" ? window : this);
