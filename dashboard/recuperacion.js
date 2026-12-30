/* Plan de hoy de el Jefe de ATC.
   - Propone grupos de clientes para recuperar o cuidar (vencen pronto, vencidos por rango de fechas,
     pases diarios, en riesgo, pagaron y no vinieron, cumpleañeros sin plan), cada uno con su promoción
     y su mensaje de WhatsApp.
   - Ella elige qué grupos trabajar y, por cada sucursal, descarga 2 listas en Excel (una por cada ATC).
   - Datos: MCP de Calistenia (clientes_por_vencer, clientes_vencidos, clientes_sin_asistir,
     clientes_cumpleanos, listar_paquetes). Sus elecciones se recuerdan en este navegador.
   Se monta desde comercial.js: window.ATC_plan.montar(contenedor). */
(function () {
    "use strict";

    /* ---------- utilidades ---------- */
    function el(tag, attrs, hijos) {
        var e = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) {
            var v = attrs[k];
            if (k === "text") e.textContent = v;
            else if (k === "class") e.className = v;
            else if (k.indexOf("on") === 0 && typeof v === "function") e.addEventListener(k.slice(2), v);
            else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v);
        });
        (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === "string" || typeof h === "number" ? document.createTextNode(String(h)) : h); });
        return e;
    }
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
    function aFecha(s) { var p = String(s || "").slice(0, 10).split("-"); return p.length === 3 ? new Date(+p[0], +p[1] - 1, +p[2]) : null; }
    function sumar(s, dias) { var d = aFecha(s); d.setDate(d.getDate() + dias); return iso(d); }
    function dif(a, b) { var x = aFecha(a), y = aFecha(b); return x && y ? Math.round((x - y) / 86400000) : null; }
    function corta(s) { var d = aFecha(s); return d ? pad(d.getDate()) + "/" + pad(d.getMonth() + 1) : "—"; }
    function larga(s) { var d = aFecha(s); return d ? pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + "/" + d.getFullYear() : "—"; }
    var hoy = function () { return iso(new Date()); };
    var miles = function (n) { return Number(n || 0).toLocaleString("es-BO"); };
    function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim(); }
    function primerNombre(n) { var w = String(n || "").trim().split(/\s+/)[0] || ""; return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(); }
    function nombreBonito(n) { return String(n || "").toLowerCase().replace(/(^|\s)\S/g, function (m) { return m.toUpperCase(); }).trim(); }
    function sucursalDe(s) { var t = String(s || "").trim(); return t || "Sin sucursal"; }
    function telefonoWa(t) {
        var d = String(t || "").replace(/\D/g, "");
        if (window.CM_PAIS === "paraguay") { if (d.indexOf("595") !== 0) { d = d.replace(/^0+/, ""); if (d.length === 9) d = "595" + d; } return d.length >= 11 ? d : ""; }
        if (d.length === 8) d = "591" + d;
        return d.length >= 10 ? d : "";
    }
    var esPase = function (p) { return /\b(plan\s+)?(diari|semanal|pase)/i.test(String(p || "")); };

    /* ---------- lo que la página recuerda en este navegador ---------- */
    var CLAVE = "atc_plan_v1" + (window.CM_PAIS === "paraguay" ? "_py" : "");
    function leerPrefs() { try { return JSON.parse(localStorage.getItem(CLAVE) || "null") || {}; } catch (e) { return {}; } }
    function guardarPrefs() { try { localStorage.setItem(CLAVE, JSON.stringify(P.prefs)); } catch (e) {} }

    /* ---------- grupos que se proponen (en orden de prioridad) ---------- */
    var PRIORIDAD = { urgente: ["Urgente", "is-urgente"], alta: ["Alta", "is-alta"], media: ["Media", "is-media"], baja: ["Baja", "is-baja"] };
    var SEGS = [
        { id: "vencen", fuente: "porVencer", prioridad: "urgente", titulo: "Vencen en los próximos 7 días",
          porque: "Siguen entrenando: es la renovación más fácil. Hay que hablarles antes de que se les termine el plan.",
          rango: function (h) { return "Vencen entre el " + corta(h) + " y el " + corta(sumar(h, 7)); },
          promo: "renovación anticipada con el PLAN TRIMESTRAL a Bs 690 (sale Bs 230 por mes) o la PROMO DE LOCURA 2 MESES a Bs 380.",
          mensaje: "¡Hola {nombre}! 👋 Te escribe {atc} de Calistenia {sucursal}. Vi que tu plan vence el {fecha} y no quiero que cortes la racha que venís haciendo 💪 Si renovás antes, te guardo la {promo} Así seguís entrenando sin pausa y pagás menos. ¿Te lo dejo listo hoy o preferís pasar mañana por caja?",
          filtro: function () { return true; },
          fecha: function (c) { return c.fecha_fin; },
          dato: function (c, h) { var d = dif(c.fecha_fin, h); return "Vence el " + corta(c.fecha_fin) + (d === 0 ? " (hoy)" : d === 1 ? " (mañana)" : " (en " + d + " días)"); },
          orden: function (c) { return c.fecha_fin || ""; } },
        { id: "nunca", fuente: "sinAsistir", prioridad: "urgente", titulo: "Pagaron y todavía no vinieron",
          porque: "Ya pagaron, pero no vinieron ni una vez con este plan. Si no los traemos esta semana, no renuevan.",
          rango: function () { return "Plan vigente, ninguna visita desde que lo compraron"; },
          promo: "",
          mensaje: "¡Hola {nombre}! 👋 Te escribe {atc} de Calistenia {sucursal}. Tu plan ya está activo (hasta el {fecha}) y te estamos esperando 🙌 Sé que arrancar es lo más difícil, por eso te quiero ayudar: te anoto en el horario que mejor te quede y el coach te recibe personalmente en tu primera clase. ¿Te acomoda más en la mañana o en la tarde?",
          filtro: function (c, h) { return c.no_vino_con_este_paquete === true && c.fecha_inicio && dif(h, c.fecha_inicio) >= 2; },
          fecha: function (c) { return c.fecha_fin; },
          dato: function (c) { return "Pagó el plan del " + corta(c.fecha_inicio) + " y no vino"; },
          orden: function (c) { return c.fecha_inicio || ""; } },
        { id: "sin_compra", fuente: "vencidos", propio: true, prioridad: "alta", titulo: "Clientes que no adquirieron paquetes o no respondieron",
          porque: "Una ATC ya los contactó hace más de 15 días (el plazo de la comisión) y no compraron: no les interesó, lo iban a pensar o no respondieron. Vale la pena volver a escribirles con otra propuesta.",
          rango: function (h) { return "Contactados entre el " + corta(sumar(h, -120)) + " y el " + corta(sumar(h, -15)) + ", y siguen sin plan"; },
          promo: "PROMO DE LOCURA 2 MESES a Bs 380 (sale Bs 190 por mes).",
          mensaje: "¡Hola {nombre}! 👋 Te escribe {atc} de Calistenia {sucursal}. Hace unos días te escribimos y quizás no era el momento 😊 Queremos que vuelvas a entrenar con nosotros, así que te preparamos la {promo} ¿Te la reservo?",
          filtro: function (c, h) { var g = CONTACTADOS[String(c.key_usuario || "").replace(/\//g, "-")]; if (!g) return false; var d = dif(h, g.fecha_on); return d >= 15 && d <= 120 && g.resultado !== "ya_activo"; },
          fecha: function (c) { return c.fecha_fin; },
          dato: function (c, h) { var g = CONTACTADOS[String(c.key_usuario || "").replace(/\//g, "-")] || {};
              return "Lo contactó " + (g.ejecutiva && g.ejecutiva !== g.key_ejecutiva ? String(g.ejecutiva).split(" ")[0] : "una ATC") + " el " + corta(g.fecha_on) + (g.contactos > 1 ? " (" + g.contactos + " veces)" : "") + ": " + (RES_TXT[g.resultado] || g.resultado || "—") + " · venció el " + corta(c.fecha_fin); },
          orden: function (c, h) { var g = CONTACTADOS[String(c.key_usuario || "").replace(/\//g, "-")] || {}; return ("00000" + dif(h, g.fecha_on || h)).slice(-5); } },
        { id: "v1", fuente: "vencidos", prioridad: "alta", titulo: "Vencieron hace 1 a 15 días",
          porque: "Recién dejaron de venir y todavía tienen el hábito. Es el grupo que más vuelve.",
          rango: function (h) { return "Vencieron entre el " + corta(sumar(h, -15)) + " y el " + corta(sumar(h, -1)); },
          desde: 1, hasta: 15,
          promo: "PROMO DE LOCURA 2 MESES a Bs 380 (sale Bs 190 por mes), o el PLAN MENSUAL a Bs 250.",
          mensaje: "¡Hola {nombre}! 👋 Te escribe {atc} de Calistenia {sucursal}. ¡Te extrañamos en las clases! 💪 Tu plan terminó el {fecha} y sería una pena perder todo lo que avanzaste. Para que vuelvas esta misma semana te guardé la {promo} Los cupos son limitados. ¿Te reservo tu lugar para mañana?" },
        { id: "pases", fuente: "vencidos", prioridad: "alta", titulo: "Vinieron con pase diario o semanal",
          porque: "Probaron el gimnasio pagando por día o por semana. Se les ofrece pasar a un plan mensual.",
          rango: function (h) { return "Su pase terminó entre el " + corta(sumar(h, -60)) + " y el " + corta(sumar(h, -1)); },
          desde: 1, hasta: 60, pases: true,
          promo: "PLAN MENSUAL a Bs 250: un mes entero por poco más de lo que cuestan 6 pases diarios.",
          mensaje: "¡Hola {nombre}! 👋 Te escribe {atc} de Calistenia {sucursal}. ¡Gracias por venir a entrenar con nosotros! 🙌 Te cuento un dato que te va a convenir: con el {promo} Entrenás todo el mes sin pensar en pagar cada día, y los resultados se notan de verdad. ¿Te lo activo para que arranques esta semana?" },
        { id: "v16", fuente: "vencidos", prioridad: "alta", titulo: "Vencieron hace 16 a 45 días",
          porque: "Ya perdieron el ritmo, pero todavía se acuerdan de nosotros. Una promo de regreso los mueve. Ojo: la Promo Reactívate hoy está cargada solo en Berea, Chonta, Guaracachi, Industrial y Pirai.",
          rango: function (h) { return "Vencieron entre el " + corta(sumar(h, -45)) + " y el " + corta(sumar(h, -16)); },
          desde: 16, hasta: 45,
          promo: "Promo Reactívate: 30 días a Bs 219.",
          mensaje: "¡Hola {nombre}! 👋 Te escribe {atc} de Calistenia {sucursal}. Hace unas semanas que no te vemos y el grupo te extraña 💪 Tenemos una promo solo para quienes ya entrenaron con nosotros: {promo} Es por pocos días. ¿Te la reservo a tu nombre?" },
        { id: "riesgo", fuente: "sinAsistir", prioridad: "media", titulo: "Con plan vigente y 14 días o más sin venir",
          porque: "Todavía tienen plan, pero dejaron de venir. Si no los llamamos, no renuevan. No se les vende nada: se les ayuda a volver.",
          rango: function () { return "Última visita hace 14 días o más"; },
          promo: "",
          mensaje: "¡Hola {nombre}! 👋 Te escribe {atc} de Calistenia {sucursal}. Hace unos días que no te vemos y quería saber cómo estás 😊 Tu plan sigue activo hasta el {fecha}, ¡aprovechémoslo! Si el horario se te complicó, te ayudo a encontrar uno que te quede cómodo. ¿Te anoto para esta semana en la mañana o en la tarde?",
          filtro: function (c) { return c.no_vino_con_este_paquete !== true; },
          fecha: function (c) { return c.fecha_fin; },
          dato: function (c) { return "No viene hace " + (c.dias_sin_venir || "14+") + " días · plan hasta " + corta(c.fecha_fin); },
          orden: function (c) { return pad(Math.min(99, Number(c.dias_sin_venir) || 0)); } },
        { id: "cumple", fuente: "cumple", prioridad: "media", titulo: "Cumplen años este mes y no tienen plan",
          porque: "Un saludo de cumpleaños abre la conversación. Solo entran clientes cuyo último plan terminó hace menos de un año.",
          rango: function (h) { var d = aFecha(h); return "Cumpleaños del 1 al " + new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() + " de " + d.toLocaleDateString("es-BO", { month: "long" }); },
          promo: "Promo Fidelidad: 30 días a Bs 199.",
          mensaje: "¡Feliz cumpleaños, {nombre}! 🎉🎂 Te escribe {atc} de Calistenia {sucursal}. Todo el equipo te desea un año increíble, y queremos celebrarte con un regalo: {promo} Es nuestra forma de decirte que te queremos de vuelta 💪 ¿Te lo activo para que lo estrenes esta semana?",
          filtro: function (c, h) { return c.activo === false && c.fecha_fin && dif(h, c.fecha_fin) <= 365; },
          fecha: function (c, h) { return h.slice(0, 8) + String(c.fecha_nacimiento || "").slice(8, 10); },
          dato: function (c, h) { var f = h.slice(0, 8) + String(c.fecha_nacimiento || "").slice(8, 10), d = dif(f, h); return "Cumple el " + corta(f) + (d === 0 ? " (hoy)" : d < 0 ? " (ya pasó)" : "") + " · último plan hasta " + corta(c.fecha_fin); },
          orden: function (c, h) { var d = dif(h.slice(0, 8) + String(c.fecha_nacimiento || "").slice(8, 10), h); return d < 0 ? "9" + pad(99 + d) : "0" + pad(d); } },
        { id: "v46", fuente: "vencidos", prioridad: "media", titulo: "Vencieron hace 46 a 90 días",
          porque: "Hace uno a tres meses que no vienen. Conviene ofrecerles venir acompañados.",
          rango: function (h) { return "Vencieron entre el " + corta(sumar(h, -90)) + " y el " + corta(sumar(h, -46)); },
          desde: 46, hasta: 90,
          promo: "Promo Reactívate: 30 días a Bs 219, o el PLAN AMIGOS X3: 3 personas por Bs 500.",
          mensaje: "¡Hola {nombre}! 👋 Te escribe {atc} de Calistenia {sucursal}. ¡Cuánto tiempo! Nos encantaría verte de nuevo entrenando 💪 Para que la vuelta sea más fácil (y más divertida) tenemos: {promo} Si venís con alguien, mejor todavía. ¿Te cuento cómo funciona?" },
        { id: "v91", fuente: "vencidos", prioridad: "baja", titulo: "Vencieron hace 91 a 180 días",
          porque: "Hace más de 3 meses que no vienen. Es el grupo más difícil: conviene trabajarlo cuando sobre tiempo.",
          rango: function (h) { return "Vencieron entre el " + corta(sumar(h, -180)) + " y el " + corta(sumar(h, -91)); },
          desde: 91, hasta: 180,
          promo: "PLAN AMIGOS X3: 3 personas por Bs 500 (dos que ya entrenaron y uno nuevo).",
          mensaje: "¡Hola {nombre}! 👋 Te escribe {atc} de Calistenia {sucursal}. Estamos invitando a quienes ya entrenaron con nosotros a volver, y me acordé de vos 😊 Tenemos el {promo} Es ideal para volver con amigos y motivarse juntos. ¿Te paso los detalles?" }
        ,
        /* Cuando una sucursal se queda sin clientes para llamar: más fuentes (pedido del director, dic. 2026). */
        { id: "renovar", fuente: "porVencer60", prioridad: "media", titulo: "Plan vigente: vence en 8 a 30 días",
          porque: "Siguen entrenando. Ofrecerles renovar ya y pasarse a un plan más largo: el alumno se asegura el precio y la sucursal no lo pierde.",
          rango: function (h) { return "Vencen entre el " + corta(sumar(h, 8)) + " y el " + corta(sumar(h, 30)); },
          promo: "renovación anticipada con el PLAN TRIMESTRAL a Bs 690 (sale Bs 230 por mes) o la PROMO DE LOCURA 2 MESES a Bs 380.",
          mensaje: "¡Hola {nombre}! 👋 Te escribe {atc} de Calistenia {sucursal}. ¡Qué bueno verte entrenando! 💪 Tu plan vence el {fecha} y te quería ofrecer algo antes: {promo} Así no te preocupás por renovar cada mes y pagás menos. ¿Te lo dejo reservado?",
          filtro: function (c, h) { var d = dif(c.fecha_fin, h); return d >= 8 && d <= 30 && !esPase(c.paquete); },
          fecha: function (c) { return c.fecha_fin; },
          dato: function (c, h) { return "Vence el " + corta(c.fecha_fin) + " (en " + dif(c.fecha_fin, h) + " días) · " + nombreBonito(c.paquete); },
          orden: function (c) { return c.fecha_fin || ""; } },
        { id: "amigo", fuente: "porVencer60", prioridad: "baja", titulo: "Plan vigente (vence en 31 a 60 días): traé un amigo",
          porque: "Recién compraron y están motivados: es el mejor momento para que traigan a alguien. Cada amigo es una venta nueva.",
          rango: function (h) { return "Vencen entre el " + corta(sumar(h, 31)) + " y el " + corta(sumar(h, 60)); },
          promo: "PROMO DE LOCURA 2 PERSONAS: 30 días a Bs 380 para los dos (Bs 190 cada uno) en su próxima renovación.",
          mensaje: "¡Hola {nombre}! 👋 Te escribe {atc} de Calistenia {sucursal}. ¡Gracias por entrenar con nosotros! 💪 ¿Tenés un amigo o familiar que quiera arrancar? Si vienen juntos tienen la {promo} Entrenar acompañado se disfruta el doble. ¿A quién invitarías?",
          filtro: function (c, h) { var d = dif(c.fecha_fin, h); return d >= 31 && d <= 60 && !esPase(c.paquete); },
          fecha: function (c) { return c.fecha_fin; },
          dato: function (c, h) { return "Plan hasta el " + corta(c.fecha_fin) + " · " + nombreBonito(c.paquete); },
          orden: function (c) { return c.fecha_fin || ""; } },
        { id: "v181", fuente: "vencidosViejos", prioridad: "baja", titulo: "Vencieron hace 6 meses a 1 año",
          porque: "Hace medio año o más que no vienen, pero todavía se acuerdan del gimnasio. Sirve cuando una sucursal se queda sin clientes para llamar.",
          rango: function (h) { return "Vencieron entre el " + larga(sumar(h, -365)) + " y el " + larga(sumar(h, -181)); },
          desde: 181, hasta: 365,
          promo: "Promo Reactívate: 30 días a Bs 219, o el PLAN AMIGOS X3: 3 personas por Bs 500.",
          mensaje: "¡Hola {nombre}! 👋 Te escribe {atc} de Calistenia {sucursal}. ¡Hace tiempo que no te vemos! El grupo sigue con las mismas ganas de entrenar 💪 Para que vuelvas tenemos: {promo} ¿Te animás a una clase esta semana?" },
        { id: "v366", fuente: "vencidosViejos", prioridad: "baja", titulo: "Vencieron hace 1 a 2 años",
          porque: "Hace más de un año que no vienen. Hay que contarles qué cambió y darles una buena razón para volver.",
          rango: function (h) { return "Vencieron entre el " + larga(sumar(h, -730)) + " y el " + larga(sumar(h, -366)); },
          desde: 366, hasta: 730,
          promo: "Promo Reactívate: 30 días a Bs 219, o el PLAN AMIGOS X3: 3 personas por Bs 500.",
          mensaje: "¡Hola {nombre}! 👋 Te escribe {atc} de Calistenia {sucursal}. ¡Hace más de un año que no te vemos! Mucho cambió: más horarios, más coaches y nuevas sucursales 💪 Para que vuelvas tenemos: {promo} ¿Te animás a una clase de prueba esta semana?" },
        { id: "v731", fuente: "vencidosMuyViejos", prioridad: "baja", titulo: "Vencieron hace más de 2 años",
          porque: "Los clientes más antiguos, desde que se abrió el sistema. Es una lista grande para cuando no queda nadie más: muchos no van a contestar, pero cada uno que vuelve es una venta.",
          rango: function (h) { return "Vencieron desde el inicio del sistema hasta el " + larga(sumar(h, -731)); },
          desde: 731, hasta: 100000,
          promo: "Promo Reactívate: 30 días a Bs 219, o el PLAN AMIGOS X3: 3 personas por Bs 500.",
          mensaje: "¡Hola {nombre}! 👋 Te escribe {atc} de Calistenia {sucursal}. ¡Hace mucho que no entrenás con nosotros y nos acordamos de vos! Hoy somos más sucursales, con más horarios y coaches 💪 Para tu regreso tenemos: {promo} ¿Te paso los detalles?" }
    ];
    /* Paraguay: mismas listas, con sus paquetes y precios en guaraníes (se pueden editar en cada grupo). */
    if (window.CM_PAIS === "paraguay") {
        var PROMO_PY = {
            vencen: "renovación anticipada con el PAQUETE TRIMESTRAL a Gs 750.000 (sale Gs 250.000 por mes) o la PROMO 2 MESES a Gs 499.000.",
            v1: "PROMO 2 MESES a Gs 499.000, o el PAQUETE MENSUAL.",
            pases: "PAQUETE MENSUAL: un mes entero de entrenamiento.",
            v16: "PROMO AMISTAD a Gs 299.000.",
            sin_compra: "PROMO 2 MESES a Gs 499.000.",
            cumple: "PLAN CUMPLEAÑERO a Gs 150.000.",
            v46: "PROMO AMISTAD a Gs 299.000: mejor si venís con alguien.",
            v91: "PROMO AMISTAD a Gs 299.000 para volver con un amigo.",
            renovar: "renovación anticipada con el PAQUETE TRIMESTRAL a Gs 750.000 (sale Gs 250.000 por mes).",
            amigo: "PROMO 2 PERSONAS a Gs 499.000 para los dos en su próxima renovación.",
            v181: "PROMO AMISTAD a Gs 299.000 para volver.",
            v366: "PROMO AMISTAD a Gs 299.000 para volver.",
            v731: "PROMO AMISTAD a Gs 299.000 para volver."
        };
        SEGS.forEach(function (x) { if (PROMO_PY[x.id] != null) x.promo = PROMO_PY[x.id]; x.porque = String(x.porque).replace(/ Ojo:.*$/, ""); });
    }
    /* Los clientes que todavía tienen plan (vencen en 7 días, pagaron y no vinieron, en riesgo) NO se reparten a las ATC:
       los atiende la Jefa de ATC en «Mi atención directa · Seguimiento de clientes» (fidelizacion.js). */
    var SOLO_JEFA = ["vencen", "nunca", "riesgo"];
    SEGS = SEGS.filter(function (s) { return SOLO_JEFA.indexOf(s.id) < 0; });
    /* Grupos de vencidos: mismo filtro, fecha y orden (salvo los que tienen el suyo propio). */
    SEGS.forEach(function (s, i) {
        s.n = i + 1;
        if (["vencidos", "vencidosViejos", "vencidosMuyViejos"].indexOf(s.fuente) < 0 || s.propio) return;
        s.filtro = function (c, h) { var d = dif(h, c.fecha_fin); return d >= s.desde && d <= s.hasta && (s.pases ? esPase(c.paquete) : !esPase(c.paquete)); };
        s.fecha = function (c) { return c.fecha_fin; };
        s.dato = function (c, h) { return (s.pases ? "Su pase terminó el " : "Venció el ") + corta(c.fecha_fin) + " (hace " + dif(h, c.fecha_fin) + " días) · " + nombreBonito(c.paquete); };
        s.orden = function (c, h) { return ("00000" + dif(h, c.fecha_fin)).slice(-5); };   // los que vencieron hace menos, primero
    });
    var SEG = {}; SEGS.forEach(function (s) { SEG[s.id] = s; });
    var POR_DEFECTO = ["sin_compra", "v1", "pases", "v16"];
    var SIN_REPETIR = 15;   // días: un cliente contactado no vuelve a las listas hasta pasado el plazo de la comisión
    /* Último contacto de cada cliente (CRM) para el grupo «no adquirieron o no respondieron». */
    var CONTACTADOS = {};
    var RES_TXT = { no_contesta: "no contestó", interesado: "lo iba a pensar", agendado: "dijo que compraba", no_interesado: "no le interesó", numero_errado: "número equivocado", otro: "otro" };

    /* ---------- estado ---------- */
    var P = {
        prefs: leerPrefs(), cargando: false, cargado: false, avance: "", errores: {},
        datos: { porVencer: [], porVencer60: [], vencidos: [], vencidosViejos: [], vencidosMuyViejos: [], sinAsistir: [], cumple: [] }, paquetes: [], fecha: null,
        editando: null, viendo: null, cont: null
    };
    if (!Array.isArray(P.prefs.sel)) P.prefs.sel = POR_DEFECTO.slice();
    P.prefs.sel = P.prefs.sel.filter(function (id) { return !!SEG[id]; });
    if (!P.prefs.vioSinCompra) { P.prefs.vioSinCompra = true; if (P.prefs.sel.indexOf("sin_compra") < 0) P.prefs.sel.unshift("sin_compra"); }
    if (!P.prefs.sel.length) P.prefs.sel = POR_DEFECTO.slice();
    if (!P.prefs.textos) P.prefs.textos = {};
    if (!P.prefs.bajadas) P.prefs.bajadas = {};
    /* Hasta 40 clientes por ATC (atc-cupo.js): si había guardado «todos» o un número mayor, queda en 40. */
    P.prefs.max = Math.min(ATC_cupo.TOPE, Number(P.prefs.max) || ATC_cupo.TOPE);

    function texto(seg, campo) {
        var t = P.prefs.textos[seg.id], v = t && t[campo] != null ? t[campo] : seg[campo];
        return campo === "mensaje" && !String(v || "").trim() ? seg.mensaje : v;   // siempre hay un mensaje
    }
    /* La promoción va en minúscula dentro del mensaje («tenemos para vos una renovación…»), pero en la tarjeta y el Excel empieza en mayúscula. */
    function exclusivo(s) { var t = P.prefs.textos[s.id]; return t && t.paquete ? t.paquete : null; }
    function promoVisible(s) { var p = texto(s, "promo"); return p ? p.charAt(0).toUpperCase() + p.slice(1) : ""; }
    function elegido(id) { return P.prefs.sel.indexOf(id) >= 0; }

    /* ---------- datos del MCP ---------- */
    function llamar(tool, args) {
        return window.CM.llamar(tool, args || {}).then(function (r) {
            if (typeof r === "string") { try { r = JSON.parse(r); } catch (e) { r = {}; } }
            if (r && r.estado === "error") throw new Error(r.error || "error del servidor");
            return r || {};
        });
    }
    function filas(r) { return Array.isArray(r) ? r : (r && (r.filas || r.result || r.data)) || []; }
    /* Trae todas las páginas (200 por página), de a 4 pedidos a la vez. */
    function todas(tool, args, nombre) {
        return llamar(tool, Object.assign({}, args, { limite: 200, offset: 0 })).then(function (r) {
            var acc = filas(r).slice(), total = Number(r.total) || acc.length, offsets = [];
            for (var o = acc.length; o < Math.min(total, 6000); o += 200) offsets.push(o);
            var i = 0;
            function avisar() { P.avance = "Leyendo " + nombre + ": " + miles(Math.min(acc.length, total)) + " de " + miles(total) + "…"; pintarAvance(); }
            avisar();
            function siguiente() {
                if (i >= offsets.length) return Promise.resolve();
                var off = offsets[i++];
                return llamar(tool, Object.assign({}, args, { limite: 200, offset: off })).then(function (x) { acc = acc.concat(filas(x)); avisar(); return siguiente(); });
            }
            return Promise.all([siguiente(), siguiente(), siguiente(), siguiente()]).then(function () { return acc; });
        });
    }
    var FUENTES_EXTRA = {
        porVencer60: function (h) { return todas("clientes_por_vencer", { dias: 60 }, "planes vigentes que vencen en 60 días"); },
        vencidosViejos: function (h) { return todas("clientes_vencidos", { desde: sumar(h, -730), hasta: sumar(h, -181), dias: 730 }, "clientes antiguos (6 meses a 2 años)"); },
        /* Más de 2 años: desde el inicio del sistema, en tramos de hasta 2 años (lo máximo que acepta el sistema por consulta). */
        vencidosMuyViejos: function (h) {
            var inicio = window.CM_PAIS === "paraguay" ? "2026-04-01" : "2021-08-01", fin = sumar(h, -731), tramos = [], d = inicio;
            while (d <= fin) { var hasta = sumar(d, 729); if (hasta > fin) hasta = fin; tramos.push([d, hasta]); d = sumar(hasta, 1); }
            return tramos.reduce(function (p, t) { return p.then(function (acc) { return todas("clientes_vencidos", { desde: t[0], hasta: t[1], dias: 730 }, "clientes de hace más de 2 años").then(function (l) { return acc.concat(l); }); }); }, Promise.resolve([]))
                .then(function (l) { var ult = {}; l.forEach(function (c) { var k = c.key_usuario || c.cliente; if (!ult[k] || c.fecha_fin > ult[k].fecha_fin) ult[k] = c; }); return Object.keys(ult).map(function (k) { return ult[k]; }); });
        }
    };
    /* Copia guardada en el navegador (IndexedDB): al abrir se muestra al toque y se actualiza sola cada 3 horas
       o al tocar «Actualizar datos». Así no se vuelve a leer todo el sistema cada vez que se abre la pantalla. */
    var COPIA_HORAS = 3, BD_NOMBRE = "atc_recuperacion", BD_TIENDA = "datos";
    function claveCopia(f) { return (window.CM_PAIS || "bolivia") + "|" + f + "|v1"; }
    function bd() {
        return new Promise(function (ok, mal) {
            var r = indexedDB.open(BD_NOMBRE, 1);
            r.onupgradeneeded = function () { r.result.createObjectStore(BD_TIENDA); };
            r.onsuccess = function () { ok(r.result); };
            r.onerror = function () { mal(r.error); };
        });
    }
    function leerCopia(clave) {
        return bd().then(function (db) { return new Promise(function (ok, mal) {
            var q = db.transaction(BD_TIENDA).objectStore(BD_TIENDA).get(clave);
            q.onsuccess = function () { ok(q.result || null); }; q.onerror = function () { mal(q.error); };
        }); }).catch(function () { return null; });
    }
    function guardarCopia(clave, valor) {
        return bd().then(function (db) { return new Promise(function (ok, mal) {
            var t = db.transaction(BD_TIENDA, "readwrite"); t.objectStore(BD_TIENDA).put(valor, clave);
            t.oncomplete = function () { ok(); }; t.onerror = function () { mal(t.error); };
        }); }).catch(function () {});
    }
    function copiaVigente(c, h) { return !!c && c.fecha === h && (Date.now() - c.cuando) < COPIA_HORAS * 3600000; }
    /* Trae una fuente: si hay copia vigente la usa; si no, muestra la copia vieja (si hay) y la actualiza. */
    function traerFuente(f, fn, forzar) {
        var h = P.fecha || hoy();
        P.copia = P.copia || {};
        return leerCopia(claveCopia(f)).then(function (c) {
            if (c && !forzar) {
                P.datos[f] = c.filas || []; P.copia[f] = c.cuando; P.cargado = true; calcular(); pintar();
                if (copiaVigente(c, h)) return;
            }
            return fn().then(function (l) {
                P.datos[f] = l; P.copia[f] = Date.now(); P.cargado = true;
                guardarCopia(claveCopia(f), { filas: l, cuando: Date.now(), fecha: h });
                calcular(); pintar();
            });
        });
    }
    function textoCopia() {
        var v = Object.keys(P.copia || {}).map(function (k) { return P.copia[k]; });
        if (!v.length) return "";
        var t = new Date(Math.min.apply(null, v)), hh = pad(t.getHours()) + ":" + pad(t.getMinutes());
        return "Datos guardados a las " + hh + " · se actualizan solos cada " + COPIA_HORAS + " horas.";
    }
    /* Al tildar un grupo cuya fuente todavía no se leyó, se lee en ese momento (o se usa la copia). */
    function cargarFuente(f) {
        if (!FUENTES_EXTRA[f] || (P.leidas && P.leidas[f]) || P.cargando) return;
        P.leidas = P.leidas || {}; P.leidas[f] = true; P.cargando = true; pintar();
        traerFuente(f, function () { return FUENTES_EXTRA[f](P.fecha || hoy()); }, false)
            .catch(function (e) { P.errores[f] = (e && e.message) || String(e); P.datos[f] = []; })
            .then(function () { P.cargando = false; P.avance = ""; calcular(); pintar(); });
    }
    function cargar(forzar) {
        if (P.cargando) return;
        P.cargando = true; P.errores = {}; P.fecha = hoy();
        var h = P.fecha;
        var tareas = [
            ["porVencer", function () { return todas("clientes_por_vencer", { dias: 7 }, "clientes por vencer"); }],
            ["sinAsistir", function () { return todas("clientes_sin_asistir", { dias: 14 }, "clientes sin venir"); }],
            ["vencidos", function () { return todas("clientes_vencidos", { dias: 180 }, "clientes vencidos"); }],
            ["cumple", function () { return todas("clientes_cumpleanos", { mes: h.slice(0, 7) }, "cumpleaños del mes"); }]
        ];
        /* Las fuentes grandes se leen solo si su grupo está tildado (así el Plan de hoy carga igual de rápido). */
        P.leidas = {};
        Object.keys(FUENTES_EXTRA).forEach(function (f) { if (SEGS.some(function (s) { return s.fuente === f && elegido(s.id); })) tareas.push([f, function () { P.leidas[f] = true; return FUENTES_EXTRA[f](h); }]); });
        var pPaq = llamar("listar_paquetes", {}).then(function (r) {
            P.paquetes = filas(r).filter(function (p) { return p.usa_molinete && Number(p.precio) > 0 && Number(p.dias) > 0 && !/prueba|borrar|no tocar/i.test(p.descripcion || ""); })
                .map(function (p) { return { key: p.key || p.key_paquete || null, nombre: String(p.descripcion || "").trim(), precio: Number(p.precio), dias: Number(p.dias), caja: p.vendible_en_caja === true, sucursales: (p.sucursales || []).map(function (x) { return String(x.nombre || x.descripcion || x.key || "").trim(); }).filter(Boolean) }; })
                .sort(function (a, b) { return a.precio - b.precio; });
        }).catch(function () { P.paquetes = []; });
        var cadena = Promise.resolve();
        tareas.forEach(function (t) {
            cadena = cadena.then(function () {
                return traerFuente(t[0], t[1], !!forzar).catch(function (e) {
                    if (e && e.sinSesion) { var av = document.getElementById("cm-sesion"); if (av) av.hidden = false; }
                    P.errores[t[0]] = (e && e.message) || String(e); P.datos[t[0]] = [];
                });
            });
        });
        pintar();
        Promise.all([cadena, pPaq]).then(function () { P.cargando = false; P.cargado = true; P.avance = ""; calcular(); pintar(); });
    }

    /* ---------- armado de grupos y listas ---------- */
    var GRUPOS = {};   // id -> [{key, cliente, telefono, sucursal, paquete, fecha, dato, orden, seg}]
    function calcular() {
        var h = P.fecha || hoy();
        GRUPOS = {}; CONTACTADOS = {};
        ((P.ctx && P.ctx.ultimas) || []).forEach(function (g) { var k = String(g.key_cliente || ""); if (k && (!CONTACTADOS[k] || String(g.fecha_on) > String(CONTACTADOS[k].fecha_on))) CONTACTADOS[k] = g; });
        SEGS.forEach(function (s) {
            var vistos = {}, l = [];
            (P.datos[s.fuente] || []).forEach(function (c) {
                if (!s.filtro(c, h)) return;
                var k = String(c.key_usuario || c.key_cliente || (c.cliente + "|" + c.telefono));
                if (vistos[k]) return; vistos[k] = 1;
                l.push({ key: k, cliente: nombreBonito(c.cliente), telefono: String(c.telefono || "").trim(), sucursal: sucursalDe(c.sucursal),
                    paquete: nombreBonito(c.paquete), fecha: s.fecha(c, h), dato: s.dato(c, h), orden: s.orden(c, h), seg: s.id });
            });
            l.sort(function (a, b) { return a.orden < b.orden ? -1 : a.orden > b.orden ? 1 : a.cliente.localeCompare(b.cliente); });
            GRUPOS[s.id] = l;
        });
    }
    /* Clientes de los grupos elegidos, por sucursal, sin repetir (queda el grupo más prioritario),
       repartidos en 2 listas alternando para que las dos reciban clientes igual de buenos. */
    function listasPorSucursal() {
        var porSuc = {};
        /* No se repiten clientes: quien ya fue contactado en los últimos 15 días (plazo de la comisión) no vuelve a entrar en las listas ni en la cola. */
        var lim = sumar(P.fecha || hoy(), -SIN_REPETIR), contactado = {};
        /* «No contestó»: segunda vuelta a los 7 días (los que respondieron esperan los 15). */
        var lim7 = sumar(P.fecha || hoy(), -7);
        ((P.ctx && P.ctx.ultimas) || []).forEach(function (g) { var f = String(g.fecha_on).slice(0, 10); if (f >= lim && !(g.resultado === "no_contesta" && f <= lim7)) contactado[g.key_cliente] = g.resultado === "no_contesta" ? sumar(f, 7 - SIN_REPETIR) : f; });
        P.omitidos = 0;
        SEGS.forEach(function (s) {
            if (!elegido(s.id)) return;
            (GRUPOS[s.id] || []).forEach(function (c) {
                var x = porSuc[c.sucursal] || (porSuc[c.sucursal] = { sucursal: c.sucursal, todos: [], vistos: {}, porSeg: {}, omitidos: 0, vuelve: null });
                if (x.vistos[c.key]) return;
                var cf = contactado[String(c.key).replace(/\//g, "-").slice(0, 120)] || contactado[c.key];
                if (cf) { x.vistos[c.key] = 1; P.omitidos++; x.omitidos++; var v = sumar(cf, SIN_REPETIR); if (!x.vuelve || v < x.vuelve) x.vuelve = v; return; }
                x.vistos[c.key] = 1; x.todos.push(c); x.porSeg[s.id] = (x.porSeg[s.id] || 0) + 1;
            });
        });
        var max = Number(P.prefs.max) || 0;
        return Object.keys(porSuc).sort(function (a, b) { return a === "Sin sucursal" ? 1 : b === "Sin sucursal" ? -1 : a.localeCompare(b); }).map(function (k) {
            var x = porSuc[k], l1 = [], l2 = [];
            x.todos.forEach(function (c, i) { (i % 2 ? l2 : l1).push(c); });
            if (max > 0) { l1 = l1.slice(0, max); l2 = l2.slice(0, max); }
            x.listas = [l1, l2];
            x.quedan = x.todos.length - l1.length - l2.length;
            return x;
        });
    }
    /* {atc}: en la lista de cada ATC se completa con su nombre; en el Excel y la vista previa, «el equipo». */
    function mensajePara(c, dejarAtc) {
        var s = SEG[c.seg], promo = texto(s, "promo");
        return texto(s, "mensaje").replace(/\{atc\}/g, dejarAtc ? "{atc}" : "el equipo").replace(/\{nombre\}/g, primerNombre(c.cliente)).replace(/\{sucursal\}/g, c.sucursal === "Sin sucursal" ? "" : c.sucursal)
            .replace(/\{fecha\}/g, corta(c.fecha)).replace(/\{promo\}/g, promo).replace(/\s+([,.?!])/g, "$1").replace(/\s{2,}/g, " ").trim();
    }
    function linkWa(c) { var t = telefonoWa(c.telefono); return t ? "https://wa.me/" + t + "?text=" + encodeURIComponent(mensajePara(c)) : ""; }

    /* ---------- Excel ---------- */
    var cargaXlsx = null;
    function xlsx() {
        if (window.XLSX) return Promise.resolve(window.XLSX);
        if (cargaXlsx) return cargaXlsx;
        cargaXlsx = new Promise(function (ok, mal) {
            var s = document.createElement("script");
            s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
            s.onload = function () { window.XLSX ? ok(window.XLSX) : mal(new Error("sin XLSX")); };
            s.onerror = function () { cargaXlsx = null; mal(new Error("No se pudo cargar el generador de Excel.")); };
            document.head.appendChild(s);
        });
        return cargaXlsx;
    }
    var COLS = ["N°", "Grupo", "Cliente", "Teléfono", "WhatsApp", "Dato", "Promoción a ofrecer", "Mensaje sugerido", "Resultado", "Observaciones", "Correo"];
    function hojaLista(X, lista, titulo) {
        var filasHoja = [[titulo], ["Preparada por Atención al Cliente el " + larga(P.fecha) + ". Resultado: Compró · Lo va a pensar · No contesta · No le interesa · Número equivocado."], [], COLS];
        lista.forEach(function (c, i) {
            var s = SEG[c.seg];
            filasHoja.push([i + 1, s.n + ". " + s.titulo, c.cliente, c.telefono, linkWa(c) ? "Abrir chat" : "Sin número válido", c.dato, promoVisible(s) || "Sin promoción (seguimiento)", mensajePara(c), "", "", (P.correos && P.correos[String(c.key)]) || ""]);
        });
        var ws = X.utils.aoa_to_sheet(filasHoja);
        lista.forEach(function (c, i) {
            var url = linkWa(c), ref = X.utils.encode_cell({ r: 4 + i, c: 4 });
            if (url && ws[ref]) ws[ref].l = { Target: url, Tooltip: "Abre WhatsApp con el mensaje escrito" };
        });
        ws["!cols"] = [{ wch: 4 }, { wch: 30 }, { wch: 30 }, { wch: 15 }, { wch: 12 }, { wch: 40 }, { wch: 40 }, { wch: 70 }, { wch: 18 }, { wch: 30 }];
        ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 9 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: 9 } }];
        if (lista.length) ws["!autofilter"] = { ref: "A4:J" + (4 + lista.length) };
        return ws;
    }
    function hojasComunes(X, wb) {
        var promos = [["Grupo", "Por qué", "Promoción", "Mensaje (plantilla)"]];
        SEGS.forEach(function (s) { if (elegido(s.id)) promos.push([s.n + ". " + s.titulo, s.porque, promoVisible(s) || "Sin promoción (seguimiento)", texto(s, "mensaje")]); });
        var wp = X.utils.aoa_to_sheet(promos); wp["!cols"] = [{ wch: 40 }, { wch: 60 }, { wch: 50 }, { wch: 90 }];
        X.utils.book_append_sheet(wb, wp, "Promociones");
        var como = [["Cómo trabajar tu lista"], [],
            ["1. Empezá por arriba: la lista ya está ordenada por prioridad."],
            ["2. Tocá «Abrir chat» en la columna WhatsApp: se abre el chat con el mensaje escrito. Revisalo y envialo."],
            ["3. Si podés, llamá primero por WhatsApp; si no atiende, mandá el mensaje."],
            ["4. Anotá el resultado en la columna Resultado: Compró · Lo va a pensar · No contesta · No le interesa · Número equivocado."],
            ["5. Si compra, registrá la venta en caja como siempre y anotalo aquí."],
            ["6. Al terminar el día, devolvé esta planilla a Atención al Cliente."]];
        var wc = X.utils.aoa_to_sheet(como); wc["!cols"] = [{ wch: 110 }];
        X.utils.book_append_sheet(wb, wc, "Cómo trabajar");
    }
    function nombreHoja(s) { return String(s).replace(/[\\\/\?\*\[\]:]/g, "").slice(0, 31); }
    function bajar(wb, X, archivo) { X.writeFile(wb, archivo, { compression: true }); }
    function marcarBajada(suc, n) {
        P.prefs.bajadas[P.fecha + "|" + suc + "|" + n] = new Date().toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit" });
        Object.keys(P.prefs.bajadas).forEach(function (k) { if (k.slice(0, 10) < sumar(P.fecha, -7)) delete P.prefs.bajadas[k]; });
        guardarPrefs();
    }
    function descargarLista(x, n, boton) {
        var lista = x.listas[n - 1];
        if (!lista.length) return;
        boton.disabled = true;
        xlsx().then(function (X) {
            var wb = X.utils.book_new();
            X.utils.book_append_sheet(wb, hojaLista(X, lista, "Calistenia " + x.sucursal + " · Lista " + n + " (ATC " + n + ") · " + lista.length + " clientes"), "Lista " + n);
            hojasComunes(X, wb);
            bajar(wb, X, "ATC-" + norm(x.sucursal).replace(/\s+/g, "-") + "-lista" + n + "-" + P.fecha + ".xlsx");
            marcarBajada(x.sucursal, n); pintar();
        }).catch(function (e) { descargarCsv(lista, x.sucursal, n); avisar("No se pudo armar el Excel (" + e.message + "): se descargó en CSV.", "warn"); })
          .then(function () { boton.disabled = false; });
    }
    function descargarTodas(listas, boton) {
        boton.disabled = true;
        xlsx().then(function (X) {
            var wb = X.utils.book_new();
            listas.forEach(function (x) {
                [1, 2].forEach(function (n) {
                    if (!x.listas[n - 1].length) return;
                    X.utils.book_append_sheet(wb, hojaLista(X, x.listas[n - 1], "Calistenia " + x.sucursal + " · Lista " + n + " (ATC " + n + ")"), nombreHoja(x.sucursal + " L" + n));
                    marcarBajada(x.sucursal, n);
                });
            });
            hojasComunes(X, wb);
            bajar(wb, X, "ATC-todas-las-sucursales-" + P.fecha + ".xlsx");
            pintar();
        }).catch(function (e) { avisar("No se pudo armar el Excel: " + e.message, "bad"); }).then(function () { boton.disabled = false; });
    }
    function descargarCsv(lista, suc, n) {
        var esc = function (v) { var s = v == null ? "" : String(v); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
        var out = [COLS.slice(0, 4).concat(["WhatsApp (link)"], COLS.slice(5))].concat(lista.map(function (c, i) {
            var s = SEG[c.seg]; return [i + 1, s.n + ". " + s.titulo, c.cliente, c.telefono, linkWa(c), c.dato, promoVisible(s), mensajePara(c), "", ""];
        }));
        var blob = new Blob(["﻿" + out.map(function (f) { return f.map(esc).join(";"); }).join("\r\n")], { type: "text/csv;charset=utf-8" });
        var a = el("a", { href: URL.createObjectURL(blob), download: "ATC-" + norm(suc).replace(/\s+/g, "-") + "-lista" + n + "-" + P.fecha + ".csv" });
        document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        marcarBajada(suc, n);
    }

    /* ---------- pintar ---------- */
    /* Los errores quedan 30 s a la vista (los demás avisos, 9 s), salvo que se indique otro tiempo. */
    function avisar(t, tono, ms) { var m = document.getElementById("co-aviso"); if (!m) return; m.textContent = t; m.className = "co-msg is-" + (tono || "ok"); clearTimeout(avisar.t); avisar.t = setTimeout(function () { m.textContent = ""; }, ms || (tono === "bad" ? 30000 : 9000)); }
    function pintarAvance() { var n = P.cont && P.cont.querySelector(".pl-avance"); if (n) n.textContent = P.avance || "Cargando…"; }
    function chipPrioridad(s) { var p = PRIORIDAD[s.prioridad]; return el("span", { class: "pl-prio " + p[1], text: p[0] }); }

    function emergencias() {
        var h = P.fecha, cumple = (P.datos.cumple || []);
        /* Vencen y no vinieron: clientes con plan, los atiende la Jefa en «Seguimiento de clientes» (no van a las ATC). */
        var vencenYa = (P.datos.porVencer || []).filter(function (c) { return dif(c.fecha_fin, h) <= 1; }).length;
        var nunca = (P.datos.sinAsistir || []).filter(function (c) { return c.no_vino_con_este_paquete === true && c.fecha_inicio && dif(h, c.fecha_inicio) >= 2; });
        var aJefa = function () { if (P.ctx && P.ctx.irA) P.ctx.irA("fidel"); };
        var ayer = (P.datos.vencidos || []).filter(function (c) { return dif(h, c.fecha_fin) === 1 && !esPase(c.paquete); }).length;
        var cumpleHoy = cumple.filter(function (c) { return String(c.fecha_nacimiento || "").slice(5, 10) === h.slice(5, 10); }).length;
        var item = function (n, titulo, sub, tono, seg) {
            return el("button", { type: "button", class: "pl-emerg" + (tono ? " is-" + tono : ""), onclick: typeof seg === "function" ? seg : seg ? function () { var t = P.cont.querySelector("#pl-seg-" + seg); if (t) { t.scrollIntoView({ behavior: "smooth", block: "center" }); t.classList.add("is-flash"); setTimeout(function () { t.classList.remove("is-flash"); }, 1600); } } : null },
                [el("span", { class: "pl-emerg-v", text: miles(n) }), el("span", { class: "pl-emerg-t", text: titulo }), el("span", { class: "pl-emerg-s", text: sub })]);
        };
        return el("section", { class: "pl-bloque", "aria-labelledby": "pl-h-urg" }, [
            el("h2", { class: "co-h2", id: "pl-h-urg", text: "Lo urgente de hoy" }),
            el("div", { class: "pl-emergs" }, [
                item(vencenYa, "Vencen hoy o mañana", "Los atiende la Jefa de ATC · Seguimiento", vencenYa ? "rojo" : null, aJefa),
                item(nunca.length, "Pagaron y no vinieron", "Los atiende la Jefa de ATC · Seguimiento", nunca.length ? "rojo" : null, aJefa),
                item(ayer, "Vencieron ayer", "Todavía tienen el hábito", ayer ? "ambar" : null, "v1"),
                item(cumpleHoy, "Cumplen años hoy", "Clientes y exclientes: saludarlos", cumpleHoy ? "ambar" : null, "cumple")
            ])
        ]);
    }

    function formularioTextos(s) {
        var promo = el("textarea", { rows: "2", maxlength: "300" }); promo.value = texto(s, "promo");
        var msj = el("textarea", { rows: "4", maxlength: "700" }); msj.value = texto(s, "mensaje");
        var ejemplo = el("p", { class: "pl-ejemplo" });
        /* Paquete exclusivo: solo los clientes de esta lista pueden comprarlo (el control de caja avisa si se vende a otros). */
        var actualPaq = (P.prefs.textos[s.id] || {}).paquete || null;
        var selPaq = el("select", {}, [el("option", { value: "", text: "Ninguno (se puede ofrecer cualquier paquete)" })].concat(P.paquetes.filter(function (p) { return p.key; }).map(function (p) {
            return el("option", { value: p.key, selected: actualPaq && actualPaq.key === p.key, text: p.nombre + " · Bs " + miles(p.precio) + " · " + p.dias + " días" });
        })));
        function paqElegido() { var k = selPaq.value; var p = P.paquetes.filter(function (x) { return x.key === k; })[0]; return p ? { key: p.key, nombre: p.nombre, precio: p.precio, dias: p.dias } : null; }
        var muestra = (GRUPOS[s.id] || [])[0] || { cliente: "María Pérez", sucursal: "Berea", fecha: P.fecha, seg: s.id };
        function previa() {
            var guardado = P.prefs.textos[s.id];
            P.prefs.textos[s.id] = { promo: promo.value.trim(), mensaje: msj.value.trim() };
            ejemplo.textContent = mensajePara(muestra);
            if (guardado) P.prefs.textos[s.id] = guardado; else delete P.prefs.textos[s.id];
        }
        promo.addEventListener("input", previa); msj.addEventListener("input", previa); previa();
        var chips = P.paquetes.length ? el("div", { class: "pl-paqs" }, [el("span", { class: "co-muted", text: "Paquetes cargados hoy (tocá uno para agregarlo a la promoción):" })].concat(
            P.paquetes.filter(function (p) { return /promo|plan|fidelidad|reactiv|amigos|black|trimestral|mensual/i.test(p.nombre); }).map(function (p) {
                return el("button", { type: "button", class: "co-btn pl-paq", title: (p.caja ? "Se vende en caja" : "No figura como vendible en caja") + " · " + (p.sucursales.length >= 11 ? "todas las sucursales" : p.sucursales.join(", ")),
                    text: p.nombre + " · Bs " + miles(p.precio) + " · " + p.dias + " días", onclick: function () { promo.value = (promo.value ? promo.value.replace(/\.?\s*$/, ". ") : "") + p.nombre + ": " + p.dias + " días a Bs " + miles(p.precio) + "."; previa(); promo.focus(); } });
            }))) : null;
        var f = el("form", { class: "co-card co-form pl-form", novalidate: true }, [
            el("h3", { class: "co-h3 co-ancho", text: "Promoción y mensaje del grupo " + s.n }),
            el("label", { class: "co-ancho" }, ["Promoción que se ofrece (va dentro del mensaje donde dice {promo})", promo]),
            chips ? el("div", { class: "co-ancho" }, [chips]) : null,
            el("label", { class: "co-ancho" }, ["Mensaje de WhatsApp. Se completan solos: {nombre} {atc} (el nombre de la ATC) {sucursal} {fecha} {promo}", msj]),
            P.paquetes.some(function (p) { return p.key; }) ? el("label", { class: "co-ancho pl-exclusivo" }, ["Paquete exclusivo de esta lista (solo estos clientes lo pueden comprar; si en caja se vende a otra persona, aparece en el control)", selPaq]) : null,
            el("div", { class: "co-ancho pl-ejemplo-box" }, [el("span", { class: "co-muted", text: "Así le llega a " + (muestra.cliente || "un cliente") + ":" }), ejemplo]),
            el("div", { class: "co-ancho co-acciones" }, [
                el("button", { type: "submit", class: "co-primario", text: "Guardar" }),
                el("button", { type: "button", class: "co-btn", text: "Volver a la propuesta", onclick: function () { delete P.prefs.textos[s.id]; guardarPrefs(); P.editando = null; pintar(); avisar("Se volvió a la propuesta original del grupo " + s.n + "."); } }),
                el("button", { type: "button", class: "co-btn", text: "Cancelar", onclick: function () { P.editando = null; pintar(); } })
            ])
        ]);
        f.addEventListener("submit", function (ev) {
            ev.preventDefault();
            if (!msj.value.trim()) { msj.focus(); return; }
            P.prefs.textos[s.id] = { promo: promo.value.trim(), mensaje: msj.value.trim(), paquete: paqElegido() };
            guardarPrefs(); P.editando = null; pintar(); avisar("Guardado: el grupo " + s.n + " usa tu promoción y tu mensaje" + (P.prefs.textos[s.id].paquete ? ", con paquete exclusivo." : "."));
        });
        return f;
    }

    function tarjeta(s) {
        var l = GRUPOS[s.id] || [], on = elegido(s.id), err = P.errores[s.fuente];
        var sucs = {}; l.forEach(function (c) { sucs[c.sucursal] = 1; });
        var promo = promoVisible(s);
        var t = el("article", { class: "pl-seg" + (on ? " is-on" : "") + (l.length ? "" : " is-vacio"), id: "pl-seg-" + s.id }, [
            el("div", { class: "pl-seg-cab" }, [el("span", { class: "pl-num", text: String(s.n) }), chipPrioridad(s),
                el("label", { class: "pl-incluir" }, [el("input", { type: "checkbox", checked: on, disabled: !l.length && !(FUENTES_EXTRA[s.fuente] && !(P.leidas && P.leidas[s.fuente])), onchange: function (e) {
                    var i = P.prefs.sel.indexOf(s.id); if (e.target.checked && i < 0) P.prefs.sel.push(s.id); if (!e.target.checked && i >= 0) P.prefs.sel.splice(i, 1);
                    guardarPrefs(); if (e.target.checked && FUENTES_EXTRA[s.fuente] && !(P.leidas && P.leidas[s.fuente])) cargarFuente(s.fuente); else pintar();
                } }), on ? "En las listas" : "Agregar a las listas"])]),
            el("h3", { class: "pl-seg-t", text: s.titulo }),
            (FUENTES_EXTRA[s.fuente] && !(P.leidas && P.leidas[s.fuente])) ? el("p", { class: "pl-seg-v" }, [el("span", { class: "co-muted", text: "Tildalo y se buscan estos clientes en el sistema." })]) : el("p", { class: "pl-seg-v" }, [el("b", { text: err ? "—" : miles(l.length) }), err ? " no se pudo leer" : l.length === 1 ? " cliente" : " clientes", !err && l.length ? el("span", { class: "co-muted", text: " en " + Object.keys(sucs).length + " sucursales" }) : null]),
            el("p", { class: "pl-rango", text: s.rango(P.fecha) }),
            el("p", { class: "pl-porque", text: s.porque }),
            el("div", { class: "pl-promo" }, [el("span", { class: "pl-promo-k", text: promo ? "Promoción propuesta" : "Qué hacer" }), el("span", { text: promo || "Sin promoción: llamar y ayudarlo a volver a entrenar." }),
                P.prefs.textos[s.id] ? el("span", { class: "co-chip co-ok", text: "editada" }) : null,
                exclusivo(s) ? el("span", { class: "co-chip co-warn", title: "Solo los clientes de esta lista lo pueden comprar", text: "Paquete exclusivo: " + exclusivo(s).nombre }) : null]),
            el("button", { type: "button", class: "co-btn pl-editar", text: "Cambiar promoción y mensaje", onclick: function () { P.editando = P.editando === s.id ? null : s.id; pintar(); var f = P.cont.querySelector(".pl-form textarea"); if (f) f.focus(); } }),
            bloqueArte(s)
        ]);
        if (err) t.appendChild(el("p", { class: "co-msg is-bad", text: err }));
        return t;
    }

    /* ---------- asignar listas a las ATC (necesita el rol de Jefe de ATC) ---------- */
    function activa(e) { return Number(e.estado == null ? 1 : e.estado) > 0; }
    function equipoDe(suc) {
        var act = ((P.ctx && P.ctx.equipo) || []).filter(activa), k = norm(suc);
        /* A quien se sacó de la sucursal no se le da lista sola; la Jefa la puede elegir a mano y vale de nuevo. */
        var de = act.filter(function (e) { return !quitadaDe(e.key, suc) && (e.sucursales || []).some(function (s) { return norm(s) === k; }); });
        return { de: de, otras: act.filter(function (e) { return de.indexOf(e) < 0; }) };
    }
    function quitadaDe(key, suc) { return Object.keys((P.ctx && P.ctx.quitadas) || {}).some(function (q) { var i = q.indexOf("|"); return q.slice(0, i) === key && norm(q.slice(i + 1)) === norm(suc); }); }
    /* Elecciones hechas a mano desde que se abrió la pantalla (las guardadas de antes no reviven a quien ya se sacó). */
    P.aMano = {};
    function nombreAtc(key) { var e = ((P.ctx && P.ctx.equipo) || []).filter(function (x) { return x.key === key; })[0]; return e ? e.nombre : key; }
    /* Lo que ya está asignado en una sucursal: por ATC, cuántos clientes y cuántos ya contactó. */
    function asignadoEn(suc) {
        var ult = {}; ((P.ctx && P.ctx.ultimas) || []).forEach(function (g) { ult[g.key_cliente] = g; });
        var por = {}, h = P.fecha || hoy();
        ((P.ctx && P.ctx.asignaciones) || []).forEach(function (a) {
            if (!a.lote || a.sucursal !== suc || !a.key_ejecutiva) return;
            var x = por[a.key_ejecutiva] || (por[a.key_ejecutiva] = { key: a.key_ejecutiva, n: 0, contactados: 0, lote: a.lote, lista_n: a.lista_n });
            x.n++; if (a.lote > x.lote) x.lote = a.lote;
            var g = ult[a.key_cliente]; if (g && String(g.fecha_on) >= String(a.fecha_on)) x.contactados++;
        });
        /* Lo de hoy, con el tope de 40 por ATC: el mismo número que ella ve en «Mi lista». */
        Object.keys(por).forEach(function (k) {
            var d = ATC_cupo.dia(P.ctx.asignaciones, ult, h, k), de = function (l) { return l.filter(function (a) { return a.sucursal === suc; }).length; };
            por[k].hoyHechos = de(d.hechos); por[k].hoyN = por[k].hoyHechos + de(d.pendientes); por[k].espera = de(d.espera);
        });
        return por;
    }
    function elegidaPara(suc, n) {
        var k = suc + "|" + n, p = P.prefs.atc && P.prefs.atc[k];
        var eq = equipoDe(suc), todas = eq.de.concat(eq.otras);
        if (p && todas.some(function (e) { return e.key === p; }) && (P.aMano[k] === p || !quitadaDe(p, suc))) return p;
        var ya = asignadoEn(suc), previa = Object.keys(ya).filter(function (key) { return ya[key].lista_n === n; })[0];
        if (previa && !quitadaDe(previa, suc) && todas.some(function (e) { return e.key === previa; })) return previa;
        return eq.de[n - 1] ? eq.de[n - 1].key : "";
    }
    function paquete(lista, base) {
        return lista.map(function (c, i) {
            var s = SEG[c.seg];
            return { key_cliente: String(c.key).replace(/\//g, "-").slice(0, 120), cliente: c.cliente, telefono: c.telefono, sucursal: c.sucursal, grupo: s.id, grupo_n: s.n,
                grupo_titulo: s.titulo, dato: c.dato, promo: promoVisible(s), mensaje: mensajePara(c, true), orden: base + i,
                campana_id: exclusivo(s) ? P.fecha + "_" + s.id : null, paquete_key: exclusivo(s) ? exclusivo(s).key : null, paquete_nombre: exclusivo(s) ? exclusivo(s).nombre : null };
        });
    }
    /* Busca el correo en la ficha del ERP (ver_cliente), 6 a la vez, una sola vez por cliente en esta carga.
       Es un extra: la asignación lo espera pocos segundos y nunca se frena por él. Lo que llega tarde se completa después. */
    P.correos = {}; P.esperaCorreos = 5000;
    function conCorreos(lista) {
        var faltan = lista.filter(function (c) { return !(c.key_cliente in P.correos); }), i = 0;
        function sig() {
            if (i >= faltan.length) return Promise.resolve();
            var c = faltan[i++];
            return llamar("ver_cliente", { key_usuario: c.key_cliente }).then(function (r) { var cl = (r && (r.cliente || (r.result && r.result.cliente))) || {}; P.correos[c.key_cliente] = String(cl.correo || "").trim(); },
                function () { P.correos[c.key_cliente] = ""; }).then(sig);
        }
        var espera = P.esperaCorreos, todo = Promise.all([sig(), sig(), sig(), sig(), sig(), sig()]);
        return Promise.race([todo.then(function () { return true; }), new Promise(function (ok) { setTimeout(function () { ok(false); }, espera); })]).then(function (completo) {
            if (!completo) P.esperaCorreos = 0;   // el ERP está lento: las próximas sucursales no esperan
            lista.forEach(function (c) { if (P.correos[c.key_cliente]) c.correo = P.correos[c.key_cliente]; });
            return completo ? null : { todo: todo };   // envuelta: devuelta sola, se la esperaría
        });
    }
    function completarCorreos(todo, clientes) {
        if (!todo || !clientes.length) return;
        var faltan = clientes.filter(function (c) { return !c.correo; }), llamarJefe = P.ctx.llamar;
        todo.then(function () {
            return faltan.filter(function (c) { return P.correos[c.key_cliente]; }).reduce(function (p, c) {
                return p.then(function () { return llamarJefe("comercial_correo_guardar", { key_cliente: c.key_cliente, correo: P.correos[c.key_cliente] }).catch(function () {}); });
            }, Promise.resolve());
        });
    }
    /* Asigna las 2 listas de una sucursal. Si la misma ATC tiene las dos, se le asignan juntas. */
    /* ATC que reciben lista en una sucursal: las elegidas en la tabla y, con «Repartir entre todas», además todas las
       ATC activas que tienen esa sucursal en Equipo (antes solo había 2 listas por sucursal y la tercera ATC quedaba sin nada). */
    function repartir() { return P.prefs.repartir !== false; }
    function atcsDe(x) {
        var a1 = elegidaPara(x.sucursal, 1), a2 = elegidaPara(x.sucursal, 2), out = [];
        var base = repartir() ? [a1, a2].concat(equipoDe(x.sucursal).de.map(function (e) { return e.key; })) : [a1, a2];
        base.forEach(function (k) { if (k && out.indexOf(k) < 0) out.push(k); });
        return out;
    }
    /* Qué clientes le tocan a cada ATC de la sucursal: alternados y sin pasar de 40 por persona (sumando sus otras sucursales y lo que
       ya tiene pendiente). Es lo que se ve en la tabla y lo mismo que se asigna. */
    function repartoDe(x) {
        var atcs = atcsDe(x); if (!P.ctx || !atcs.length) return [];
        var sucs = (P.listas || [x]).map(function (y) { return { sucursal: y.sucursal, atcs: atcsDe(y), n: y.todos.length }; });
        var c = ATC_cupo.cuotas({ sucs: sucs, max: P.prefs.max, asignaciones: P.ctx.asignaciones, ult: ATC_cupo.indice(P.ctx.ultimas), hoy: P.fecha || hoy(), reemplazar: P.prefs.reemplazar });
        return ATC_cupo.repartir(x.todos, atcs, function (k) { return c[k + "|" + x.sucursal] || 0; }).map(function (l, j) { return { ej: atcs[j], n: j + 1, lista: l }; });
    }
    /* soloEj: asigna solo la lista de esa ATC (botón individual); las partes de las demás no van a la cola. */
    function asignarSucursal(x, soloEj) {
        var pedidos = repartoDe(x).filter(function (q) { return q.lista.length; }).map(function (q) { return { ej: q.ej, n: q.n, clientes: paquete(q.lista, 0) }; });
        /* Lo que no entró en las listas queda en la cola de la sucursal, en el mismo orden de prioridad:
           cuando una ATC termina su lista, se le carga sola la tanda siguiente. */
        var asignados = {}; pedidos.forEach(function (q) { q.clientes.forEach(function (c) { asignados[c.key_cliente] = 1; }); });
        if (soloEj) pedidos = pedidos.filter(function (q) { return q.ej === soloEj; });
        var resto = x.todos.filter(function (c) { return !asignados[String(c.key).replace(/\//g, "-").slice(0, 120)]; });
        var hechos = [], restoPaq = paquete(resto, 0);
        /* Correo de cada cliente (de su ficha del ERP): para los de las listas y los primeros de la cola. */
        var paraCorreo = []; pedidos.forEach(function (q) { paraCorreo = paraCorreo.concat(q.clientes); });
        /* Si una ATC no puede recibir la lista, las demás de la sucursal la reciben igual; al final se dice cuál faltó. */
        var tarde = null, fallas = [], recibieron = [], dados = [], cortar = false;
        return conCorreos(paraCorreo.concat(restoPaq.slice(0, 120))).then(function (t) { tarde = t; return pedidos.reduce(function (p, q) {
            return p.then(function () {
                if (cortar) return;
                return P.ctx.llamar("comercial_plan_asignar", { key_ejecutiva: q.ej, sucursal: x.sucursal, lista_n: q.n, clientes: q.clientes, nota: P.prefs.nota || "", reemplazar: P.prefs.reemplazar !== false, elegida: P.aMano[x.sucursal + "|1"] === q.ej || P.aMano[x.sucursal + "|2"] === q.ej })
                    .then(function () { hechos.push(nombreAtc(q.ej) + " (" + q.clientes.length + ")"); recibieron.push(q.ej); dados = dados.concat(q.clientes); }, function (e) {
                        var m = (e && e.message) || String(e); fallas.push(nombreAtc(q.ej) + ": " + m); if (/permiso|vuelve a ingresar|vuelvas a ingresar/i.test(m)) cortar = true;
                    });
            });
        }, Promise.resolve()); }).then(function () {
            completarCorreos(tarde && tarde.todo, dados);
            P.enCola = soloEj ? 0 : P.enCola;
            if (!hechos.length) return;
            return P.ctx.llamar("comercial_cola_guardar", { sucursal: x.sucursal, clientes: restoPaq, tanda: Number(P.prefs.max) || 40, nota: P.prefs.nota || "" })
                .then(function () { P.enCola = (P.enCola || 0) + resto.length; }, function () {});
        }).then(function () {
            if (fallas.length) throw Object.assign(new Error(fallas.join(" · ")), { hechos: hechos, recibieron: recibieron });
            return hechos;
        });
    }
    /* Mensaje cuando falló una parte: también dice a quién sí le llegó. */
    function avisarFalla(x, err) { var h = (err && err.hechos) || []; avisar(x.sucursal + ": " + (h.length ? "lista asignada a " + h.join(", ") + ". No se pudo con " : "no se pudo asignar. ") + ((err && err.message) || err), "bad"); if (h.length) P.ctx.recargar(); }
    function asignarVarias(listas, boton) {
        var conAtc = listas.filter(function (x) { return atcsDe(x).length > 0; });
        var sinAtc = listas.filter(function (x) { return !atcsDe(x).length && x.todos.length; }).map(function (x) { return x.sucursal; });
        if (!conAtc.length) { avisar("Elige al menos una ATC en la tabla." + (sinAtc.length ? " Sin ATC: " + sinAtc.join(", ") + "." : ""), "warn"); return; }
        var recibieron = {}; P.enCola = 0;
        var textoBoton = boton.textContent;
        boton.disabled = true;
        var hechos = [], fallas = [], i = 0, cortar = false;
        /* Si una sucursal falla, se anota el motivo y se sigue con las demás; solo se corta si es un problema de permiso
           o de sesión (las siguientes fallarían igual). */
        function sig() {
            if (cortar || i >= conAtc.length) return Promise.resolve();
            var x = conAtc[i++];
            boton.textContent = "Asignando " + x.sucursal + " (" + i + " de " + conAtc.length + ")…";
            return asignarSucursal(x).then(function (h) { hechos = hechos.concat(h); atcsDe(x).forEach(function (k) { recibieron[k] = 1; }); }, function (e) {
                var m = (e && e.message) || String(e);
                hechos = hechos.concat((e && e.hechos) || []); ((e && e.recibieron) || []).forEach(function (k) { recibieron[k] = 1; });
                fallas.push(x.sucursal + ": " + m);
                if (/permiso|vuelve a ingresar|vuelvas a ingresar/i.test(m)) cortar = true;
            }).then(sig);
        }
        sig().then(function () {
            boton.textContent = textoBoton; boton.disabled = false;
            /* Quién quedó afuera y por qué: sucursales sin ATC y ATC activas sin lista (casi siempre, sin sucursal en Equipo). */
            var sinLista = ((P.ctx && P.ctx.equipo) || []).filter(activa).filter(function (e) { return !recibieron[e.key]; })
                .map(function (e) { return e.nombre + ((e.sucursales || []).length ? " (" + e.sucursales.join(", ") + ": tiene " + ATC_cupo.TOPE + " sin terminar o no hay clientes en los grupos elegidos)" : " (no tiene sucursal en Equipo)"); });
            var extra = (sinAtc.length ? " Sucursales sin ATC: " + sinAtc.join(", ") + "." : "") + (sinLista.length ? " ATC sin lista: " + sinLista.join(" · ") + "." : "");
            if (fallas.length) avisar(hechos.length + " listas asignadas. No se pudo asignar → " + fallas.join(" · ") + extra, "bad");
            else avisar("Listo: " + hechos.length + " listas asignadas: " + hechos.join(", ") + ". Cada ATC ya la ve en «Mi lista»." + (P.enCola ? " Quedan " + miles(P.enCola) + " clientes en cola: entran solos, de a " + ATC_cupo.TOPE + ", cuando cada ATC termina los suyos." : "") + (P.omitidos ? " Se saltearon " + miles(P.omitidos) + " ya contactados en los últimos " + SIN_REPETIR + " días." : "") + extra, extra ? "warn" : "ok", extra ? 60000 : 15000);
            if (hechos.length) return P.ctx.recargar();
        }).catch(function (e) { boton.textContent = textoBoton; boton.disabled = false; avisar("Se cortó la asignación: " + ((e && e.message) || e) + ". Lo asignado hasta ahí quedó guardado.", "bad"); });
    }

    function celdaAtc(x, n) {
        var eq = equipoDe(x.sucursal), val = elegidaPara(x.sucursal, n);
        var sel = el("select", { class: "dash-select pl-atc", "aria-label": "ATC para la lista " + n + " de " + x.sucursal, onchange: function (e) {
            P.prefs.atc = P.prefs.atc || {}; P.prefs.atc[x.sucursal + "|" + n] = P.aMano[x.sucursal + "|" + n] = e.target.value; guardarPrefs(); pintar();
        } }, [el("option", { value: "", text: "— Sin asignar —" })]
            .concat(eq.de.length ? [el("optgroup", { label: "De " + x.sucursal }, eq.de.map(function (e) { return el("option", { value: e.key, text: e.nombre, selected: e.key === val }); }))] : [])
            .concat(eq.otras.length ? [el("optgroup", { label: "Otras sucursales" }, eq.otras.map(function (e) { return el("option", { value: e.key, text: e.nombre, selected: e.key === val }); }))] : []));
        return el("div", { class: "pl-atc-celda" }, [sel, el("span", { class: "co-muted pl-atc-n", text: x.listas[n - 1].length + " clientes" })]);
    }
    /* Arte gráfico del grupo (su promoción y mensaje): se sube aquí y cada ATC lo baja desde «Mi lista» para el WhatsApp. */
    function bloqueArte(s) {
        if (!window.ATC_fotos) return el("p", { class: "co-muted", text: "Arte: recargá la página para cargarlo." });
        var f = ATC_fotos.fotoGrupo(s.id);
        var inp = el("input", { type: "file", accept: "image/*", style: "display:none", "aria-hidden": "true" });
        var aviso = el("span", { class: "co-muted", text: "" });
        var btn = el("button", { "data-op": "atencion", type: "button", class: "co-btn", text: f ? "Cambiar arte" : "Cargar arte / imagen", onclick: function () { inp.click(); } });
        inp.addEventListener("change", function () {
            var a = inp.files && inp.files[0]; if (!a) return;
            btn.disabled = true; aviso.textContent = "Subiendo…";
            ATC_fotos.subirGrupo(s.id, a).then(function () { aviso.textContent = "Arte guardado."; })
                .catch(function (e) { aviso.textContent = ""; alert("No se pudo guardar el arte: " + ((e && e.message) || e)); })
                .then(function () { btn.disabled = false; inp.value = ""; });
        });
        return el("div", { class: "pl-foto" }, [
            el("span", { class: "pl-promo-k", text: "Arte gráfico para enviar con el texto" }),
            f ? el("img", { src: f, alt: "Arte de " + s.titulo, style: "display:block;max-width:100%;max-height:160px;margin:8px 0;object-fit:contain" }) : null,
            el("div", {}, [btn, inp, aviso, f ? el("button", { "data-op": "atencion", type: "button", class: "co-btn", text: "Quitar arte", onclick: function () { ATC_fotos.quitarGrupo(s.id).catch(function (e) { alert("No se pudo quitar: " + ((e && e.message) || e)); }); } }) : null])
        ]);
    }
    function celdaAvance(x) {
        var ya = asignadoEn(x.sucursal), keys = Object.keys(ya);
        if (!keys.length) return el("span", { class: "co-muted", text: "Sin listas asignadas" });
        return el("div", { class: "pl-avances" }, keys.map(function (k) {
            var a = ya[k], pct = a.hoyN ? Math.round(a.hoyHechos / a.hoyN * 100) : 0, d = aFecha(String(a.lote).slice(0, 10));
            return el("div", { class: "pl-avance-atc" }, [
                el("span", {}, [el("b", { text: nombreAtc(k) }), " · " + (a.hoyN ? a.hoyHechos + " de " + a.hoyN + " contactados hoy" : "sin pendientes para hoy")]),
                a.espera ? el("span", { class: "co-muted", text: a.espera + " más quedan en espera: entran solos cuando termina los " + ATC_cupo.TOPE + " que tiene" }) : null,
                el("span", { class: "co-meta", title: pct + "%" }, [el("span", { style: "width:" + pct + "%" })]),
                el("span", { class: "co-muted", text: "Asignada el " + (d ? corta(iso(d)) : "—") + (String(a.lote).slice(0, 10) === P.fecha ? " (hoy)" : "") })
            ]);
        }));
    }

    function bloqueListas() {
        var listas = listasPorSucursal(), asignar0 = P.ctx && (P.ctx.equipo || []).filter(activa).length > 0;
        P.listas = listas;
        /* Con equipo, las listas de la tabla son las que se van a asignar de verdad. */
        if (asignar0) listas.forEach(function (x) {
            var r = repartoDe(x); x.reparto = r; if (!r.length) return;
            x.listas = [r[0].lista, r[1] ? r[1].lista : []]; x.quedan = x.todos.length - r.reduce(function (n, q) { return n + q.lista.length; }, 0);
        });
        var elegidos = SEGS.filter(function (s) { return elegido(s.id); });
        var total = listas.reduce(function (a, x) { return a + x.todos.length - x.quedan; }, 0);
        var quedan = listas.reduce(function (a, x) { return a + x.quedan; }, 0);
        var conEquipo = P.ctx && ((P.ctx.equipo || []).filter(activa).length > 0);
        var max = el("input", { type: "number", min: "5", max: String(ATC_cupo.TOPE), step: "5", value: String(P.prefs.max), class: "pl-max", onchange: function (e) {
            P.prefs.max = Math.max(1, Math.min(ATC_cupo.TOPE, parseInt(e.target.value, 10) || ATC_cupo.TOPE)); guardarPrefs(); pintar();
        } });
        var partes = [];
        if (!P.ctx) partes.push(el("div", { class: "co-aviso is-warn" }, [el("strong", { text: "Solo descarga en Excel" }), el("p", { text: "Para asignar las listas dentro del sistema, sal del centro de mando y vuelve a ingresar con el usuario de Jefe de ATC del ERP (permiso «jefe_atc»). Mientras tanto puedes descargarlas en Excel." })]));
        else if (!conEquipo) partes.push(el("div", { class: "co-aviso is-warn" }, [el("strong", { text: "Primero agrega a las ATC" }),
            el("p", { text: "Todavía no hay ATC en tu equipo. Cada ATC aparece en la pestaña Equipo la primera vez que entra al centro de mando con su usuario del ERP (permiso «atencion» en /centro_mando); ahí le asignas su sucursal y después aparece aquí para darle su lista." }),
            el("button", { type: "button", class: "co-btn co-btn-fuerte", text: "Ir a Equipo", onclick: function () { P.ctx.irA("equipo"); } })]));
        if (P.ctx && conEquipo) {
            var nota = el("textarea", { rows: "2", maxlength: "600", placeholder: "Ej.: Hoy prioricen los que vencen mañana. Si no atienden, manden el mensaje y anoten «No contesta»." });
            nota.value = P.prefs.nota || "";
            nota.addEventListener("change", function () { P.prefs.nota = nota.value.trim(); guardarPrefs(); });
            var reemp = el("input", { type: "checkbox", checked: P.prefs.reemplazar !== false, onchange: function (e) { P.prefs.reemplazar = e.target.checked; guardarPrefs(); } });
            var repart = el("input", { type: "checkbox", checked: repartir(), onchange: function (e) { P.prefs.repartir = e.target.checked; guardarPrefs(); pintar(); } });
            partes.push(el("div", { class: "co-card pl-nota" }, [
                el("label", {}, ["Mensaje para las ATC (lo ven arriba de su lista)", nota]),
                el("label", { class: "co-check" }, [reemp, "Al asignar, reemplazar la lista anterior de cada ATC en esa sucursal (lo que ya contactaron queda registrado)"]),
                el("label", { class: "co-check" }, [repart, "Repartir entre todas las ATC de cada sucursal (si una sucursal tiene 3 o más ATC, todas reciben su parte)"])
            ]));
        }
        partes.push(el("div", { class: "pl-listas-cab" }, [
            el("label", {}, [asignar0 ? "Clientes por ATC (hasta " + ATC_cupo.TOPE + ")" : "Clientes por lista (hasta " + ATC_cupo.TOPE + ")", max]),
            el("p", { class: "co-muted pl-resumen" }, [elegidos.length ? (miles(total) + " clientes en " + listas.length + " sucursales, " + (repartir() ? "repartidos entre las ATC de cada sucursal" : "en 2 listas por sucursal") + (quedan ? ". Quedan " + miles(quedan) + " en la cola para los próximos días." : ".")) : "Elige al menos un grupo arriba para armar las listas."]),
            P.ctx && conEquipo ? el("button", { "data-tot": "atencion", type: "button", class: "co-primario", text: "Asignar todas las sucursales", disabled: !total, onclick: function (e) { asignarVarias(listas, e.currentTarget); } }) : null,
            el("button", { type: "button", class: P.ctx && conEquipo ? "co-btn" : "co-primario", text: "Descargar todo en Excel", disabled: !total, onclick: function (e) { descargarTodas(listas, e.currentTarget); } })
        ]));
        var asignar = P.ctx && conEquipo;
        var cols = ["Sucursal"].concat(elegidos.map(function (s) { return String(s.n); }), ["Total"], asignar ? ["Lista 1 → ATC", "Lista 2 → ATC", "", "Avance de las ATC"] : ["Lista 1", "Lista 2", ""]);
        var tb = el("tbody");
        if (!listas.length) tb.appendChild(el("tr", {}, [el("td", { colspan: cols.length, class: "co-vacio", text: elegidos.length ? "Ningún cliente en los grupos elegidos." : "Todavía no elegiste grupos." })]));
        listas.forEach(function (x) {
            var excel = function (n) {
                var l = x.listas[n - 1], bajada = P.prefs.bajadas[P.fecha + "|" + x.sucursal + "|" + n];
                return el("span", { class: "pl-bajar" }, [el("button", { type: "button", class: "co-btn", disabled: !l.length, text: asignar ? "Excel " + n : "Descargar " + l.length, title: "Lista " + n + " de " + x.sucursal + " en Excel",
                    onclick: function (e) { descargarLista(x, n, e.currentTarget); } }), bajada && !asignar ? el("span", { class: "co-chip co-ok", text: "bajada " + bajada }) : null]);
            };
            /* Un botón por ATC: a cada una se le da su lista con su propio clic. */
            var individuales = asignar ? atcsDe(x).map(function (k) {
                var nom = String(nombreAtc(k) || "").split(" ")[0];
                return el("button", { "data-tot": "atencion", type: "button", class: "co-btn co-btn-fuerte", text: "Dar lista a " + nom, disabled: !x.todos.length, title: "Asignar solo la lista de " + nombreAtc(k) + " en " + x.sucursal, onclick: function (e) {
                    var b = e.currentTarget; b.disabled = true; b.textContent = "Asignando…";
                    asignarSucursal(x, k).then(function (h) { avisar(x.sucursal + ": " + (h.length ? "lista asignada a " + h.join(", ") + "." : nombreAtc(k) + " todavía tiene " + ATC_cupo.TOPE + " clientes sin terminar, o no hay clientes nuevos para darle.") + (P.enCola ? " Quedan " + miles(P.enCola) + " en cola." : "")); b.textContent = "✓ " + nom; return P.ctx.recargar(); })
                        .catch(function (err) { avisarFalla(x, err); b.disabled = false; b.textContent = "Dar lista a " + nom; });
                } });
            }) : [];
            var acciones = el("div", { class: "co-acciones" }, individuales.concat([
                asignar && individuales.length > 1 ? el("button", { "data-tot": "atencion", type: "button", class: "co-btn", text: "Asignar a todas", disabled: !x.todos.length, onclick: function (e) {
                    var b = e.currentTarget; b.disabled = true; b.textContent = "Asignando…";
                    asignarSucursal(x).then(function (h) { avisar(x.sucursal + ": " + (h.length ? "lista asignada a " + h.join(" y ") + "." : "sus ATC todavía tienen " + ATC_cupo.TOPE + " clientes sin terminar.")); return P.ctx.recargar(); })
                        .catch(function (err) { avisarFalla(x, err); b.disabled = false; b.textContent = "Asignar a todas"; });
                } }) : null,
                asignar ? excel(1) : null, asignar ? excel(2) : null,
                el("button", { type: "button", class: "co-btn", text: P.viendo === x.sucursal ? "Ocultar" : "Ver", "aria-expanded": P.viendo === x.sucursal ? "true" : "false", onclick: function () { P.viendo = P.viendo === x.sucursal ? null : x.sucursal; pintar(); } })
            ]));
            var celdas = [el("td", { class: "pl-suc" }, [el("b", { text: x.sucursal })])].concat(
                elegidos.map(function (s) { return el("td", { class: "co-num", text: x.porSeg[s.id] ? miles(x.porSeg[s.id]) : "·" }); }),
                [el("td", { class: "co-num" }, [el("b", { text: miles(x.todos.length) })])]);
            if (asignar) {
                var ats = atcsDe(x), nota = !x.todos.length && x.omitidos ? el("p", { class: "co-msg is-warn pl-reparto", text: "Sin clientes nuevos: los " + miles(x.omitidos) + " de " + x.sucursal + " en estos grupos ya fueron contactados en los últimos " + SIN_REPETIR + " días" + (x.vuelve ? " (los primeros vuelven a entrar el " + x.vuelve.slice(8, 10) + "/" + x.vuelve.slice(5, 7) + ")" : "") + ". Para darles lista hoy, sumá otro grupo arriba: los vencidos de hace 6 meses a 1 año, de 1 a 2 años o de más de 2 años, «Plan vigente: vence en 8 a 30 días» o «Traé un amigo»." })
                    : x.todos.length && x.todos.length < 15 && x.omitidos ? el("p", { class: "co-msg is-warn pl-reparto", text: "Quedan pocos clientes nuevos (" + x.todos.length + "). Sumá otro grupo arriba para que mañana no se quede sin lista." })
                    : !ats.length ? el("p", { class: "co-muted pl-reparto", text: "Sin ATC: elige una o carga la sucursal en Equipo." })
                    : repartir() && ats.length > 2 ? el("p", { class: "co-muted pl-reparto", text: "Se reparte entre " + ats.length + " ATC: " + ats.map(nombreAtc).join(", ") + "." }) : null;
                celdas = celdas.concat([el("td", {}, [celdaAtc(x, 1)]), el("td", {}, [celdaAtc(x, 2), nota]), el("td", {}, [acciones]), el("td", {}, [celdaAvance(x)])]);
            }
            else celdas = celdas.concat([el("td", {}, [excel(1)]), el("td", {}, [excel(2)]), el("td", {}, [acciones])]);
            tb.appendChild(el("tr", {}, celdas));
            if (P.viendo === x.sucursal) {
                var col = function (n) {
                    var l = x.listas[n - 1], quien = asignar ? elegidaPara(x.sucursal, n) : "";
                    return el("div", { class: "pl-prev-col" }, [el("h4", { text: "Lista " + n + (quien ? " · " + nombreAtc(quien) : "") + " · " + l.length + " clientes" }), el("ol", { class: "pl-prev" }, l.slice(0, 60).map(function (c) {
                        var url = linkWa(c);
                        return el("li", {}, [el("span", { class: "pl-prev-n", text: c.cliente }), el("span", { class: "pl-prev-g", text: SEG[c.seg].n + " · " + c.dato }),
                            url ? el("a", { class: "co-btn co-wa", href: url, target: "_blank", rel: "noopener", text: "WhatsApp" }) : null]);
                    })), l.length > 60 ? el("p", { class: "co-muted", text: "… y " + (l.length - 60) + " más." }) : null]);
                };
                tb.appendChild(el("tr", { class: "co-subfila" }, [el("td", { colspan: cols.length }, [el("div", { class: "pl-prev-grid" }, [col(1), col(2)])])]));
            }
        });
        partes.push(el("div", { class: "co-tablewrap pl-tabla" }, [el("table", { class: "co-table" }, [
            el("thead", {}, [el("tr", {}, cols.map(function (c, i) { return el("th", { scope: "col", class: i > 0 && i <= elegidos.length + 1 ? "co-num" : null, text: c, title: i > 0 && i <= elegidos.length ? SEG[elegidos[i - 1].id].titulo : null }); }))]), tb])]));
        return el("section", { class: "pl-bloque", "aria-labelledby": "pl-h-2" }, [
            el("h2", { class: "co-h2", id: "pl-h-2" }, [el("span", { class: "pl-paso", text: "2" }), asignar ? "Asigna las 2 listas de cada sucursal a sus ATC" : "Descarga las 2 listas de cada sucursal"]),
            el("p", { class: "co-muted", text: asignar
                ? "Elige qué ATC atiende cada lista y tocá «Dar lista a …» en cada una (o «Asignar a todas»). Cada ATC la ve en su pestaña «Mi lista», con botones para llamar, mandar el WhatsApp ya escrito y anotar cómo le fue. Los clientes se reparten alternando, así las dos listas son igual de buenas; un cliente aparece una sola vez, en su grupo más urgente."
                : "Cada sucursal tiene 2 listas, una para cada ATC. Los clientes se reparten alternando, así las dos reciben clientes igual de prioritarios. Un cliente aparece una sola vez, en su grupo más urgente. Las columnas con número son los grupos de arriba." })
        ].concat(partes));
    }

    function pintar() {
        var c = P.cont;
        if (!c) return;
        c.textContent = "";
        var asignar = !!P.ctx;
        c.appendChild(el("section", { class: "pl-intro" }, [
            el("div", {}, [el("h2", { class: "co-h2", text: "Tu plan de hoy" }), el("p", { class: "co-muted", text: "Clientes para recuperar y cuidar, con datos de hoy " + larga(P.fecha || hoy()) + ". El sistema propone los grupos y la promoción; tú eliges qué se trabaja y le das a cada ATC su lista." })]),
            el("ol", { class: "pl-pasos" }, [
                el("li", {}, [el("b", { text: "Elige los grupos" }), " que se trabajan hoy (vienen marcados los más urgentes)."]),
                el("li", {}, [el("b", { text: "Revisa la promoción y el mensaje" }), " de cada grupo: es el WhatsApp que les llega ya escrito a las ATC."]),
                el("li", {}, asignar ? [el("b", { text: "Asigna las 2 listas de cada sucursal" }), " a sus ATC. Ellas las ven en «Mi lista» y tú ves su avance aquí."]
                    : [el("b", { text: "Descarga 2 listas por sucursal" }), " y mándalas a sus 2 ATC."])
            ]),
            el("button", { type: "button", class: "co-btn", text: P.cargando ? "Actualizando…" : "Actualizar datos", disabled: P.cargando, onclick: function () { cargar(true); } }),
            el("span", { class: "co-muted", text: textoCopia() })
        ]));
        if (!P.cargado) { c.appendChild(el("div", { class: "co-card pl-cargando" }, [el("span", { class: "pl-spin", "aria-hidden": "true" }), el("p", { class: "pl-avance", role: "status", text: P.avance || "Cargando…" })])); return; }
        var faltan = Object.keys(P.errores);
        if (faltan.length) c.appendChild(el("div", { class: "co-aviso is-warn", role: "status" }, [el("strong", { text: "Algunos datos no se pudieron leer" }), el("p", { text: "Los grupos afectados dicen «no se pudo leer». Prueba «Actualizar datos» en un momento." })]));
        c.appendChild(emergencias());
        var grid = el("div", { class: "pl-segs" });
        SEGS.forEach(function (s) { grid.appendChild(tarjeta(s)); if (P.editando === s.id) grid.appendChild(formularioTextos(s)); });
        c.appendChild(el("section", { class: "pl-bloque", "aria-labelledby": "pl-h-1" }, [
            el("h2", { class: "co-h2", id: "pl-h-1" }, [el("span", { class: "pl-paso", text: "1" }), "Elige qué se trabaja hoy"]),
            el("p", { class: "co-muted", text: "Grupos ordenados de más a menos urgente. Marca los que quieres en las listas de hoy. Lo que elijas queda guardado en este navegador para mañana." }),
            grid
        ]));
        c.appendChild(bloqueListas());
    }

    window.ATC_plan = {
        /* ctx (opcional, solo con el rol de Jefe de ATC): { equipo, asignaciones, ultimas, llamar(tool, args), recargar(), irA(pestaña) } */
        montar: function (cont, ctx) {
            P.cont = cont; P.ctx = ctx || null;
            if (!P.fotosOn) { P.fotosOn = true; if (window.ATC_fotos) { ATC_fotos.iniciar(); ATC_fotos.alCambiar(function () { pintar(); }); } }
            if (!P.cargado && !P.cargando) cargar(); else pintar();
        },
        /* para pruebas */
        _interno: { SEGS: SEGS, P: P, calcular: calcular, listasPorSucursal: listasPorSucursal, mensajePara: mensajePara, linkWa: linkWa, GRUPOS: function () { return GRUPOS; }, asignarSucursal: asignarSucursal }
    };
})();
