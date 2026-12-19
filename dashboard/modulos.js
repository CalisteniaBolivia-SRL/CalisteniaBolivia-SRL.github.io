/* Registro ÚNICO de módulos del centro de mando, para todos los países.
   Regla del proyecto: cada módulo existe una sola vez y sirve a Bolivia y a Paraguay (cada uno con sus datos).
   Lo único que cambia por país es el CHECKLIST de qué se ve (com_config/modulos_<pais>), que edita Dirección en
   modulos.html. Un módulo oculto sigue funcionando y actualizándose; solo no aparece en el portal.
   Campos: id, tipo ("pantalla" del muro o "tablero"), nombre, que (descripción), quien/rol por país (opcional),
   href por país, permisos (basta con uno; mismos nombres en /centro_mando de cada ERP), datosPY (true si ya lee
   los datos de Paraguay; si no, en Paraguay muestra «falta conectar los datos»). */
(function () {
    "use strict";
    var PAISES = { bolivia: "Bolivia", paraguay: "Paraguay", hybrid: "Hybrid" };
    function q(pais) { return pais === "paraguay" ? "pais=paraguay" : pais === "hybrid" ? "pais=hybrid" : ""; }
    function url(base, pais, hash) { var p = q(pais); return base + (p ? (base.indexOf("?") >= 0 ? "&" : "?") + p : "") + (hash || ""); }

    var MODULOS = [
        /* ---------- Muro ---------- */
        { id: "m_resumen", datosPY: true, tipo: "pantalla", num: "1", nombre: "Resumen", que: "Ingresos del mes y de hoy, visitas, activos y alertas", permisos: ["muro"], href: function (p) { return url("muro.html", p, "#p1"); } },
        { id: "m_ventas", datosPY: true, tipo: "pantalla", num: "2", nombre: "Ventas", que: "12 meses, últimos 30 días y medios de pago", permisos: ["muro"], href: function (p) { return url("muro.html", p, "#p2"); } },
        { id: "m_sucursales", datosPY: true, tipo: "pantalla", num: "3", nombre: "Sucursales", que: "Ranking y tablero contra el mes anterior", permisos: ["muro"], href: function (p) { return url("muro.html", p, "#p3"); } },
        { id: "m_paquetes", datosPY: true, tipo: "pantalla", num: "4", nombre: "Paquetes y cajeros", que: "Qué se vende y quién lo vende", permisos: ["muro"], href: function (p) { return url("muro.html", p, "#p4"); } },
        { id: "m_asistente", datosPY: true, tipo: "pantalla", num: "5", nombre: "Capital Corp · asistente", que: "Asistente de voz con los datos del día", permisos: ["muro", "direccion"], cc: true, href: function (p) { return url("jarvis.html", p); } },
        { id: "m_asis_hoy", tipo: "pantalla", num: "5b", nombre: "Asistencia hoy", que: "Visitas por sucursal y por hora", permisos: ["muro"], href: function (p) { return url("muro.html", p, "#p5"); } },
        { id: "m_asis_30", tipo: "pantalla", num: "6", nombre: "Asistencia 30 días", que: "Horas buenas y bajas por sucursal, ocupación y frecuencia", permisos: ["muro"], href: function (p) { return url("muro.html", p, "#p6"); } },
        { id: "m_ventas_atc", datosPY: true, tipo: "pantalla", num: "7", nombre: "Ventas ATC", que: "CRM de Atención al Cliente: quién trabaja, qué lista y qué canal venden más", permisos: ["muro"], href: function (p) { return url("muro.html", p, "#p7"); } },
        { id: "m_retencion", datosPY: true, tipo: "pantalla", num: "8", nombre: "Retención", que: "Por vencer, en riesgo y vencidos por sucursal", permisos: ["muro"], href: function (p) { return url("muro.html", p, "#p8"); } },
        { id: "m_caja", tipo: "pantalla", num: "9", nombre: "Caja y molinetes", que: "Cajas abiertas, movimientos y molinetes", permisos: ["muro"], href: function (p) { return url("muro.html", p, "#p9"); } },
        { id: "m_camaras", tipo: "pantalla", num: "0", nombre: "Cámaras", que: "Todas las cámaras de todas las sucursales, girando solas", permisos: ["muro"], href: function (p) { return url("muro.html", p, "#p10"); } },
        /* ---------- Tableros ---------- */
        { id: "ejecutiva", tambien: ["direccion", "ingresos", "sedes"], tipo: "tablero", datosPY: true, nombre: "Pulso ejecutivo", quien: { bolivia: "Dirección · Accionistas · Administración", paraguay: "Dirección · Accionistas · Administración" }, rol: "Áreas, ingresos, sedes y equilibrio en un solo lugar", que: "Una sola vista con pestañas: semáforo de las áreas, ingresos en vivo, tablero de sedes y puntos de equilibrio. Cada pestaña según el permiso de cada persona", permisos: ["direccion", "accionistas", "administracion", "contabilidad"], href: function (p) { return url("ejecutiva.html", p); } },
        { id: "ingresos", tipo: "tablero", nombre: "Ingresos en vivo", quien: { bolivia: "Dirección · Accionistas", paraguay: "Dirección · Accionistas" }, rol: "Cierres semanales y mensuales", que: "Membresías, snacks y alquileres, actualizados cada 8 segundos", permisos: ["direccion", "accionistas"], datosPY: true, soloPY: false,
          href: function (p) { return p === "paraguay" ? "../accionistas-py/" : "../accionistas-py/?pais=bolivia"; } },
        { id: "sedes", tipo: "tablero", datosPY: true, nombre: "Tablero de sedes", quien: { bolivia: "Dirección · Administración · Accionistas", paraguay: "Dirección · Administración · Accionistas" }, rol: "Cada sede medida igual", que: "Alumnos, ticket, ingreso por alumno, mezcla de planes, uso, molinetes, crecimiento, año de apertura y el punto de equilibrio del mes", permisos: ["direccion", "administracion", "contabilidad", "accionistas"], href: function (p) { return url("sedes.html", p); } },
        { id: "franquicias", tipo: "tablero", datosPY: true, nombre: "Franquicias", quien: { bolivia: "Dirección · Administración", paraguay: "Dirección · Administración" }, rol: "Modelo, franquiciados y regalías", que: "Modelo en USD (cuota de entrada, regalías, fee de marketing y paquete administrativo, todo editable), franquiciados, liquidación mensual y el tablero de cada inversionista", permisos: ["direccion", "administracion"], href: function (p) { return url("franquicias.html", p); } },
        { id: "financiamiento", tipo: "tablero", datosPY: true, nombre: "Financiar franquiciados", quien: { bolivia: "Dirección · Administración", paraguay: "Dirección · Administración" }, rol: "Cómo ayudar al franquiciado a juntar la inversión", que: "Las seis salidas (cuota de entrada en cuotas, banco aliado, equipos a plazos, regalías con gracia, socio inversionista, local nuestro), simulador de cuota y cobertura, comparación de caminos y carpeta para el banco", permisos: ["direccion", "administracion"], href: function (p) { return url("financiamiento.html", p); } },
        { id: "puntos", tipo: "tablero", datosPY: true, nombre: "Puntos de equilibrio", quien: { bolivia: "Dirección · Administración", paraguay: "Dirección · Administración" }, rol: "Punto de equilibrio, crowdfunding y cuentas por pagar", que: "Planillas de Google Sheets enlazadas (punto de equilibrio, crowdfunding y un tercer archivo) leídas y ordenadas en vivo, más las cuentas por pagar del sistema, para estudiar y proyectar la empresa", permisos: ["direccion", "administracion"], href: function (p) { return url("puntos.html", p); } },
        { id: "asistente", tipo: "tablero", datosPY: true, nombre: "Asistente Capital Corp", quien: { bolivia: "Directores e inversionistas", paraguay: "Directores e inversionistas" }, rol: "Pregúntele lo que quiera, por voz", que: "Ingresos, ventas, paquetes, vencimientos y lo que necesite saber, en segundos", permisos: ["direccion", "accionistas"], href: function (p) { return url("jarvis.html", p); } },
        { id: "direccion", tipo: "tablero", nombre: "Dirección General", quien: { bolivia: "Jose Miguel Parada" }, rol: "Director", que: "Semáforo por área y de fiscalización, proyección del mes", permisos: ["direccion"], href: function (p) { return url("direccion.html", p); } },
        { id: "administracion", tipo: "tablero", nombre: "Administración", quien: { bolivia: "Luis Rodrigo Dorado" }, rol: "Administrador", que: "Cajas, control de ingreso, molinetes, sucursales y comisiones de los ATC", permisos: ["administracion"], href: function (p) { return url("administracion.html", p); } },
        { id: "contabilidad", tipo: "tablero", nombre: "Contabilidad y Fiscalización", quien: { bolivia: "Rodrigo Gomucio" }, rol: "Contabilidad", que: "Caja contra banco, precios, NIT, convenios y prórrogas", permisos: ["contabilidad"], href: function (p) { return url("contabilidad.html", p); } },
        { id: "debito", tambien: ["conciliacion", "contabilidad", "administracion", "direccion", "ejecutiva", "ingresos", "financiamiento"], tipo: "tablero", datosPY: true, nombre: "Débito automático", quien: { bolivia: "Dirección · Administración · Contabilidad", paraguay: "Dirección · Administración · Contabilidad" }, rol: "Los planes web en 12 cuotas, mes a mes", que: "Contratos de la tienda web con débito automático: quién está al día, qué se debita en los próximos 30 días, qué débito no pasó y cuánto entró de verdad contra lo que anota el ERP", permisos: ["direccion", "administracion", "contabilidad"], href: function (p) { return url("debito.html", p); } },
        { id: "conciliacion", tambien: ["contabilidad", "administracion", "direccion"], tipo: "tablero", datosPY: true, nombre: "Conciliación bancaria", quien: { bolivia: "Contabilidad · Administración · Dirección", paraguay: "Contabilidad · Administración · Dirección" }, rol: "El extracto del banco contra lo cobrado en caja", que: "Se sube el extracto del banco de cada día y se cruza solo con las ventas: lo cobrado que no llegó al banco y lo que llegó sin venta", permisos: ["contabilidad", "administracion", "direccion"], href: function (p) { return url("conciliacion.html", p); } },
        { id: "supervision", alias: "reemplazos", tipo: "tablero", datosPY: true, nombre: "Supervisores", quien: { bolivia: "Michell Riobo · Marco Paz" }, rol: "Sucursales, entrenadores, calificaciones y reemplazos", que: "Sucursales, molinetes, horas buenas y bajas, calificación de entrenadores en cada visita y el registro de reemplazos de profesores", permisos: ["supervision", "direccion", "rrhh", "administracion"], href: function (p) { return url(p === "paraguay" ? "calificaciones.html" : "supervision.html", p); } },
        { id: "ruta", tipo: "tablero", datosPY: true, nombre: "Hoja de ruta", quien: { bolivia: "Supervisores · Dirección", paraguay: "Supervisores · Dirección" }, rol: "Visitar todas las sucursales cada semana", que: "Las sucursales repartidas entre los supervisores por zona y por día, con «Cómo llegar» y el registro de cada visita", permisos: ["supervision", "direccion", "administracion"], href: function (p) { return url("ruta.html", p); } },
        { id: "ubicacion", tipo: "tablero", datosPY: true, todos: true, nombre: "Ubicación del equipo", quien: { bolivia: "Todo el equipo · Dirección", paraguay: "Todo el equipo · Dirección" }, rol: "Saber dónde está el equipo durante su jornada", que: "Cada persona empieza y termina su jornada desde el celular; Dirección ve a todos en un mapa, con su estado y a qué sucursal están más cerca", permisos: ["direccion"], href: function (p) { return url("ubicacion.html", p); } },
        { id: "clientes_app", propio: true, tipo: "tablero", datosPY: true, nombre: "Clientes de la app", quien: { bolivia: "Dirección", paraguay: "Dirección" }, rol: "Estudio de mercado: mapa de calor de los clientes de la app", que: "Mapa de calor de dónde están y por dónde se mueven los clientes que usan la app (posición aproximada, sin nombres, solo de quienes aceptaron). Sirve para estudio de mercado y para decidir dónde abrir o reforzar", permisos: ["direccion"], href: function (p) { return url("clientes_app.html", p); } },
        { id: "muro_pcs", propio: true, tipo: "tablero", datosPY: true, nombre: "Muro video wall", quien: { bolivia: "Todos los del muro · Dirección", paraguay: "Todos los del muro · Dirección" }, rol: "El muro y sus pantallas", que: "Todo el muro en un solo lugar: el botón Pantalla de muro (pasa solas las pantallas que te tocan), cada pantalla por separado y, para Dirección, el video wall: qué muestra cada computadora (por link) o tele con la app, sin ingresar", permisos: ["muro", "direccion"], tambien: ["m_resumen", "m_ventas", "m_sucursales", "m_paquetes", "m_asis_hoy", "m_asis_30", "m_ventas_atc", "m_retencion", "m_caja", "m_camaras"], href: function (p) { return url("muro_pcs.html", p); } },
        { id: "camaras_sucursales", propio: true, tipo: "tablero", datosPY: true, nombre: "Cámaras por sucursal", quien: { bolivia: "Dirección · Bolivia", paraguay: "Dirección · Paraguay" }, rol: "Ligar cada grabador y ver su estado", que: "Alta de cada sucursal con su grabador Dahua, pasos del técnico, ligar al puente de la oficina y ver qué cámaras tienen imagen", permisos: ["direccion"], href: function (p) { return url("camaras-sucursales.html", p); } },
        { id: "robos", propio: true, tipo: "tablero", datosPY: true, nombre: "Alertas de posibles robos", quien: { bolivia: "Dirección · Bolivia", paraguay: "Dirección · Paraguay" }, rol: "Asistencias sospechosas", que: "Clientes registrados en más de una sucursal el mismo día (códigos cargados a mano para que pase otra persona), quiénes se repiten y en qué sucursal se cargó", permisos: ["direccion"], href: function (p) { return url("robos.html", p); } },
        { id: "computadoras", propio: true, tambien: ["ubicacion", "direccion", "ejecutiva", "sedes", "tareas", "equipo"], tipo: "tablero", datosPY: true, nombre: "Computadoras", quien: { bolivia: "Dirección", paraguay: "Dirección" }, rol: "Abrir el panel de control remoto de las PC", que: "Abre directo el panel de control remoto, donde están las computadoras de cada sucursal. Solo Dirección", externo: true, permisos: ["direccion"], href: function (p) { return "https://34-69-126-63.sslip.io/"; } },
        { id: "entrenando", tambien: ["ruta", "supervision", "jefe_atc"], tipo: "tablero", nombre: "Quién entrena", quien: { bolivia: "Supervisores · Jefa de ATC · Dirección", paraguay: "Supervisores · Jefa de ATC · Dirección" }, rol: "Verificar en vivo quién está en clase", que: "Todas las sucursales en vivo; por hora, con la hora actual marcada, y los alumnos con nombre y foto", permisos: ["supervision", "direccion", "administracion", "jefe_atc"], href: function (p) { return url("entrenando.html", p); } },
        { id: "records", tambien: ["supervision", "direccion", "administracion", "jefe_atc", "atc"], tipo: "tablero", datosPY: true, nombre: "Muro de récords", quien: { bolivia: "Pantalla de cada sucursal", paraguay: "Pantalla de cada sucursal" }, rol: "Para la tele de la sucursal", que: "Los alumnos más constantes y las mejores marcas de cada ejercicio, por sucursal. Las marcas las cargan los entrenadores. Gira sola", permisos: ["supervision", "direccion", "administracion", "jefe_atc", "atc", "atencion"], href: function (p) { return url("records.html", p); } },
        { id: "automatizaciones", tambien: ["direccion", "administracion", "jefe_atc", "contabilidad", "supervision"], datosPY: true, tipo: "tablero", nombre: "Automatizaciones", quien: { bolivia: "Dirección · Administración · Jefa de ATC · Contabilidad · Supervisores", paraguay: "Dirección · Administración · Jefa de ATC · Contabilidad · Supervisores" }, rol: "Lo que el sistema hace solo cada día", que: "Cierre del día, renovaciones por aprobar, vencidos a la cola de las ATC, alertas de caja y molinete, caja contra banco y entrenador del mes", permisos: ["direccion", "administracion", "jefe_atc", "contabilidad", "supervision"], href: function (p) { return url("automatizaciones.html", p); } },
        { id: "equipo", propio: true, tipo: "tablero", datosPY: true, todos: true, nombre: "Equipo", quien: { bolivia: "Todo el equipo", paraguay: "Todo el equipo" }, rol: "Chat y tareas entre usuarios", que: "Chats, grupos y tareas de una persona a otra, con botón para pasarlas a Claude", permisos: [], href: function (p) { return url("equipo.html", p); } },
        { id: "tareas", propio: true, tipo: "tablero", datosPY: true, nombre: "Tareas de Administración", quien: { bolivia: "Administración · Dirección", paraguay: "Administración · Dirección" }, rol: "Qué hay por hacer y qué ya se hizo", que: "Tareas por prioridad (urgente, alta, media, baja), con su checklist, responsable, fecha límite y las decisiones de Dirección", permisos: ["administracion", "direccion"], href: function (p) { return url("tareas.html", p); } },
        { id: "cobros_qr", tipo: "tablero", datosPY: true, nombre: "Cobros QR", quien: { bolivia: "Administración · Dirección", paraguay: "Administración · Dirección" }, rol: "Los QR de cobro de cada sucursal y canal", que: "Un solo lugar para los QR: caja, pantalla de caja, referidos y Atención al Cliente los toman de acá", permisos: ["administracion", "direccion"], href: function (p) { return url("cobros-qr.html", p); } },
        { id: "mantenimiento", propio: true, tipo: "tablero", datosPY: true, nombre: "Mantenimiento", quien: { bolivia: "Mantenimiento · Administración", paraguay: "Mantenimiento · Administración" }, rol: "Checklist de cada sucursal", que: "Revisión con checklist (bien o falla), reporte al administrador por WhatsApp y fallas pendientes hasta que se arreglan", permisos: ["mantenimiento", "administracion", "supervision", "direccion"], href: function (p) { return url("mantenimiento.html", p); } },
        { id: "marketing", tipo: "tablero", nombre: "Marketing y Ventas", quien: { bolivia: "Michell Riobo · Marco Paz" }, rol: "Marketing", que: "Proyección, paquetes, campañas y horas vacías", permisos: ["marketing"], href: function (p) { return url("marketing.html", p); } },
        { id: "promociones", tambien: ["marketing", "meta", "direccion", "ejecutiva"], tipo: "tablero", datosPY: true, nombre: "Rendimiento de promociones", quien: { bolivia: "Marketing · Dirección · Administración", paraguay: "Marketing · Dirección · Administración" }, rol: "Qué promo trae gente nueva y cuál solo regala descuento", que: "Para cada promo: cuánta gente nueva o recuperada trajo, cuánto descuento se les dio a los que igual iban a renovar, cuántos renovaron después y un semáforo para repetir, ajustar o cortar", permisos: ["marketing", "direccion", "administracion"], href: function (p) { return url("promociones.html", p); } },
        { id: "meta", tipo: "tablero", datosPY: true, nombre: "Camino a la meta", quien: { bolivia: "Marketing · Dirección · Supervisión · Jefe de ATC", paraguay: "Marketing · Dirección · Supervisión · Jefe de ATC" }, rol: "Plan para llegar a la meta de ingresos", que: "Cuánto falta para la meta del mes, cuánto vender por día y por sede, y el plan de ataque: renovar a los que vencen, recuperar vencidos, referidos, subir el ticket y el día flojo", permisos: ["marketing", "direccion", "administracion", "supervision", "jefe_atc"], href: function (p) { return url("meta.html", p); } },
        { id: "redes", tipo: "tablero", nombre: "Redes sociales", quien: { bolivia: "Marketing · Bolivia", paraguay: "Marketing · Paraguay" }, rol: "Calendario, publicación y atención", que: "Agenda de hoy, calendario de publicaciones con aprobación, chats y comentarios por atender; el bot responde solo lo simple", permisos: ["marketing"], datosPY: true, href: function (p) { return "redes.html?pais=" + (p || "bolivia"); } },
        { id: "creativo", tipo: "tablero", datosPY: true, nombre: "Estudio creativo", quien: { bolivia: "Jefe de ATC · Marketing · Dirección", paraguay: "Jefe de ATC · Marketing · Dirección" }, rol: "Fábrica de contenido con IA", que: "Contás qué querés anunciar, subís una foto o videos reales y elegís la fecha: arma la pieza terminada con la plantilla de la marca (gráfica o video editado), Dirección la revisa, corrige o aprueba en el Calendario, y queda en cola para publicarse", permisos: ["marketing", "direccion", "jefe_atc"], href: function (p) { return url("creativo.html", p); } },
        { id: "carrera", tipo: "tablero", datosPY: true, nombre: "Diamante del equipo", quien: { bolivia: "Dirección · RRHH · Administración · Supervisión", paraguay: "Dirección · RRHH · Administración · Supervisión" }, rol: "Carrera del personal", que: "Cada persona en su escalón: llamadas de atención con la escala sola, méritos, capacitación, cotización y el historial que no se borra", permisos: ["direccion", "rrhh", "administracion", "supervision"], href: function (p) { return url("carrera.html", p); } },
        { id: "mi_entrenamiento", tipo: "tablero", datosPY: true, todos: true, nombre: "Mi entrenamiento", quien: { bolivia: "Entrenadores", paraguay: "Entrenadores" }, rol: "Mi clase de hoy y mis premios", que: "La clase de hoy que armó tu supervisor, ejercicio por ejercicio, tu semana, «Clase dada», los premios del mes y tu arte si sos el trabajador del mes", permisos: ["mi_entrenamiento"], href: function (p) { return url("entrenador.html", p); } },
        { id: "plan_clases", tipo: "tablero", datosPY: true, nombre: "Plan de clases", quien: { bolivia: "Supervisores · Dirección · RRHH", paraguay: "Supervisores · Dirección · RRHH" }, rol: "Head coach: clases, cumplimiento y trabajador del mes", que: "Biblioteca de clases, plan semanal para todas las sedes, quién dio cada clase, trabajador del mes por sucursal con su arte, y los premios del mes", permisos: ["supervision", "direccion", "rrhh"], href: function (p) { return url("clases.html", p); } },
        { id: "mi_carrera", tipo: "tablero", datosPY: true, todos: true, nombre: "Mi carrera", quien: { bolivia: "Todo el equipo", paraguay: "Todo el equipo" }, rol: "Dónde estoy y cuánto puedo ganar", que: "Tu escalón en el diamante, qué ganás si subís, qué te falta y tu historial", permisos: ["mi_carrera"], href: function (p) { return url("carrera.html", p, "#mi"); } },
        { id: "rrhh", tipo: "tablero", nombre: "Recursos Humanos", quien: { bolivia: "German Gallardo" }, rol: "Recursos Humanos", que: "Productividad de entrenadores y cumplimiento de cajeros", permisos: ["rrhh"], href: function (p) { return url("rrhh.html", p); } },
        { id: "huellero", propio: true, tipo: "tablero", nombre: "Huellero sin molinete", quien: { bolivia: "Dirección · Atención al Cliente", paraguay: "Dirección · Atención al Cliente" }, rol: "Entrada con huella en sucursales sin molinete", que: "Sucursales con un lector de huellas USB en la computadora de atención al cliente: quién entró hoy, cuántos días le quedan, estado de la computadora y clave para conectarla. La tele muestra a quien pone el dedo", permisos: ["direccion", "administracion", "jefe_atc", "atencion", "atc"], href: function (p) { return url("huellero.html", p); } },
        { id: "cotizaciones", propio: true, tipo: "tablero", datosPY: true, nombre: "Cotizaciones de Servisofts", quien: { bolivia: "Dirección · Administración", paraguay: "Dirección · Administración" }, rol: "Propuestas de Servisofts", que: "Las propuestas de desarrollo y servicios tecnológicos de Servisofts, con su detalle, plazos e inversión. Solo se ven acá adentro, con el usuario del ERP", permisos: ["direccion", "administracion"], href: function (p) { return url("cotizaciones.html", p); } },
        { id: "documentos", propio: true, tipo: "tablero", datosPY: true, nombre: "Documentos", quien: { bolivia: "Dirección · Administración · Legal", paraguay: "Dirección · Administración · Legal" }, rol: "Archivo de documentos de cada sucursal", que: "Documentos guardados por sucursal (y los generales de la empresa), ordenados en carpetas y subcarpetas: contratos, permisos, planos, facturas. Se suben, se abren, se descargan y se buscan por nombre", permisos: ["direccion", "administracion", "legal"], href: function (p) { return url("documentos.html", p); } },
        { id: "reclutamiento", propio: true, tipo: "tablero", datosPY: true, nombre: "Reclutamiento", quien: { bolivia: "Recursos Humanos · Dirección", paraguay: "Recursos Humanos · Dirección" }, rol: "Banco de currículums para buscar perfiles", que: "Currículums guardados con su archivo; búsqueda por palabra y filtros por cargo, estado, ciudad, experiencia, estudios, disponibilidad y calificación; estado del proceso y notas de cada postulante", permisos: ["rrhh", "direccion"], href: function (p) { return url("reclutamiento.html", p); } },
        { id: "memos", tipo: "tablero", datosPY: true, nombre: "Memos", quien: { bolivia: "Recursos Humanos · Dirección", paraguay: "Recursos Humanos · Dirección" }, rol: "Memos al personal y el file de cada uno", que: "La lista del personal para hacerle el memo al que toque (reflexión, llamada de atención o falta grave), entregárselo por WhatsApp o impreso, y el file de cada trabajador con su historial y la descarga de respaldo", permisos: ["rrhh", "direccion"], href: function (p) { return url("memos.html", p); } },
        { id: "pantallas", propio: true, tipo: "tablero", datosPY: true, nombre: "Pantallas", quien: { bolivia: "Marketing · Dirección", paraguay: "Marketing · Dirección" }, rol: "Lo que pasa en la tele de cada sucursal", que: "Cartelería digital: cada pantalla con su código, listas de imágenes, videos y avisos con horario, mandar algo ahora a una sucursal o a todas, y ver cuáles están encendidas", permisos: ["marketing", "direccion"], href: function (p) { return url("pantallas.html", p); } },
        { id: "denuncias", propio: true, tipo: "tablero", datosPY: true, nombre: "Denuncias anónimas", quien: { bolivia: "Recursos Humanos · Dirección", paraguay: "Recursos Humanos · Dirección" }, rol: "Lo que el personal denuncia sin identificarse", que: "Denuncias del personal (acoso, maltrato, robo, riesgos), respuesta a quien denunció con su código, estado y notas internas; link y QR para el personal", permisos: ["rrhh", "direccion"], href: function (p) { return url("denuncias.html", p); } },
        { id: "sugerencias", propio: true, tipo: "tablero", datosPY: true, nombre: "Buzón de sugerencias", quien: { bolivia: "German Gallardo" }, rol: "Recursos Humanos", que: "Quejas, ideas y felicitaciones que los clientes mandan desde la app", permisos: ["rrhh", "direccion"], href: function (p) { return url("sugerencias.html", p); } },
        { id: "app_prueba", tipo: "tablero", datosPY: true, nombre: "Vista previa de la app", quien: { bolivia: "Dirección", paraguay: "Dirección" }, rol: "Revisar la app antes de producción", que: "La app de clientes con los cambios que todavía no están en Play Store, dentro de un teléfono o en tu celular con un QR. Se actualiza sola cada vez que se trabaja en la app", permisos: ["direccion"], href: function (p) { return url("app-prueba.html", p); } },
        { id: "reportes", tipo: "tablero", nombre: "Reportes", quien: { bolivia: "Dirección · Administración" }, rol: "Control y auditoría", que: "Traspasos, paquetes eliminados, cambios de fecha, convenios y usuarios duplicados", permisos: ["reportes"], href: function (p) { return url("reportes.html", p); } },
        { id: "embajadores", alias: "referidos", elegible: true, tipo: "tablero", datosPY: true, todos: true, nombre: "Embajadores", quien: { bolivia: "Todo el equipo · Marketing · Dirección", paraguay: "Todo el equipo · Marketing · Dirección" }, rol: "Tus ganancias, metas, tu foto con QR y tus ventas", que: "Mirá cuánto ganás por mes y cuánto falta para tu próxima meta, armá tu foto con tu QR para tus redes, compartí tu código de referidos; firmás el contrato de embajador, subís cada semana el contenido del calendario con su captura y ganás comisión y premios por lo que vendés: planes, productos y franquicias. Marketing revisa las capturas y Dirección configura el programa", permisos: [], href: function (p) { return url("embajadores.html", p); } },
        { id: "ref_ventas", tipo: "tablero", datosPY: true, nombre: "Referidos nuevos", quien: { bolivia: "ATC · Jefe de ATC · Administración", paraguay: "ATC · Jefe de ATC · Administración" }, rol: "Venta en el momento", que: "Quienes se anotaron con un código de referido: llamarlos al instante y confirmar los pagos que mandan con comprobante; la Jefa de ATC ve y cambia el descuento al cliente y la comisión a quien refiere", permisos: ["atencion", "atc", "jefe_atc", "administracion", "direccion"], href: function (p) { return url("referidos-ventas.html", p); } },
        { id: "snacks", tipo: "tablero", datosPY: true, nombre: "Snacks", quien: { bolivia: "Jefe de ATC · Administración · Dirección", paraguay: "Jefe de ATC · Administración · Dirección" }, rol: "Ventas, stock y compras de snacks", que: "Qué se vende más, cuánto se gana, stock por sucursal, qué comprar y consejos para mover el inventario", permisos: ["jefe_atc", "administracion", "direccion"], href: function (p) { return url("snacks.html", p); } },
        { id: "jefe_atc", datosPY: true, tipo: "tablero", nombre: "Jefe de ATC", quien: { bolivia: "Eliana Aguilera" }, rol: "Dirige al equipo de atención al cliente", que: "Asigna listas y campañas, sigue cómo vende cada ATC, lo que gana, las comisiones a pagar y el control de caja", permisos: ["jefe_atc"], href: function (p) { return url("comercial.html?vista=jefe", p); } },
        { id: "atc", datosPY: true, tipo: "tablero", nombre: "Atención al Cliente", quien: { bolivia: "ATC de cada sucursal", paraguay: "ATC" }, rol: "Llamar, escribir y cerrar ventas", que: "Tu lista del día con Llamar y WhatsApp, tus seguimientos y lo que vas ganando por cada cliente que vuelve", permisos: ["atencion", "atc"], href: function (p) { return url("comercial.html?vista=atc", p); } },
        { id: "escuela_ventas", tambien: ["atc", "jefe_atc"], tipo: "tablero", datosPY: true, nombre: "Escuela de ventas", quien: { bolivia: "ATC · Jefe de ATC · Administración · Dirección", paraguay: "ATC · Jefe de ATC · Administración · Dirección" }, rol: "Aprender a vender cada plan y producto", que: "Manual por producto con los precios del sistema: qué preguntar, qué decir, respuestas a objeciones, mensajes listos y práctica con nota", permisos: ["atencion", "atc", "jefe_atc", "administracion", "direccion"], href: function (p) { return url("escuela.html", p); } },
        { id: "legal", tipo: "tablero", nombre: "Legal", quien: { bolivia: "Asesoría legal · Dirección", paraguay: "Asesoría legal · Dirección" }, rol: "Contratos, permisos y casos", que: "Vencimientos de contratos y licencias, procesos con su bitácora y calendario de plazos", permisos: ["legal"], datosPY: true, href: function (p) { return url("legal.html", p); } }
    ];
    /* Qué se ve por defecto mientras Dirección no edite el checklist: todo, en los dos países. En Paraguay, lo que todavía
       no tiene sus datos conectados se ve igual, con el aviso «Falta conectar los datos de Paraguay» (pedido del director). */
    var POR_DEFECTO = {
        bolivia: function () { return true; },
        paraguay: function () { return true; },
        hybrid: function () { return true; }
    };
    var K_CFG = "cm_modulos_cfg";
    function cfgLocal() { try { return JSON.parse(localStorage.getItem(K_CFG) || "null") || {}; } catch (e) { return {}; } }
    function visible(m, pais, cfg) {
        var c = (cfg || cfgLocal())[pais];
        /* Checklist de Paraguay guardado antes de este cambio (sin «v: 2»): ahí los módulos sin datos quedaban apagados
           solo por defecto; ahora se muestran con el aviso. Lo que Dirección guarde de ahora en más se respeta tal cual. */
        if (pais === "paraguay" && c && c.visibles && !(c.v >= 2) && !m.datosPY) return true;
        if (c && c.visibles) {
            /* Módulos fusionados: se ve si estaba marcado con cualquiera de sus nombres (ej. Supervisores = Supervisión + Reemplazos). */
            var v = c.visibles[m.id], va = m.alias ? c.visibles[m.alias] : undefined;
            if (typeof v === "boolean" || typeof va === "boolean") return v === true || va === true;
        }
        return POR_DEFECTO[pais] ? POR_DEFECTO[pais](m) : true;
    }
    /* Lee el checklist de la base (si hay sesión) y lo guarda en el equipo para mostrar el portal al instante. */
    function cargarConfig() {
        var listo = window.CMFB && CMFB.listo ? CMFB.listo : Promise.resolve();
        return listo.then(function () {
            if (!window.firebase || !firebase.apps.length || !firebase.auth().currentUser) return null;
            var db = firebase.firestore();
            return Promise.all(Object.keys(PAISES).map(function (p) { return db.collection("com_config").doc("modulos_" + p).get().then(function (x) { return [p, x.exists ? x.data() : null]; }, function () { return [p, null]; }); }))
                .then(function (l) {
                    var cfg = cfgLocal(), cambio = false;
                    l.forEach(function (x) { if (x[1] && JSON.stringify(cfg[x[0]]) !== JSON.stringify(x[1])) { cfg[x[0]] = x[1]; cambio = true; } });
                    try { localStorage.setItem(K_CFG, JSON.stringify(cfg)); } catch (e) {}
                    return cambio ? cfg : null;
                });
        }).catch(function () { return null; });
    }
    function tieneAlguno(m, permisos) { return m.todos || (permisos || []).indexOf("todo") >= 0 || m.permisos.some(function (p) { return (permisos || []).indexOf(p) >= 0; }); }
    function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

    /* Áreas del portal: cada tablero va en el espacio de su área laboral, con una sola línea que dice para qué sirve. */
    /* Seis módulos maestros (pedido de Dirección, dic 2026). Cinco agrupan los tableros; el sexto, «Torre de control», es el muro. */
    var AREAS = [
        { id: "pulso", nombre: "Pulso ejecutivo" },
        { id: "comercial", nombre: "Motor comercial" },
        { id: "retencion", nombre: "Retención y experiencia" },
        { id: "operaciones", nombre: "Operaciones y sedes" },
        { id: "talento", nombre: "Talento y desempeño" }
    ];
    var AREA_DE = { ejecutiva: "pulso", ingresos: "pulso", sedes: "pulso", direccion: "pulso", puntos: "pulso", franquicias: "pulso", financiamiento: "pulso", hybrid_franquicia: "pulso", hybrid_ventas: "pulso", xtreme_ventas: "pulso", asistente: "pulso", reportes: "pulso", contabilidad: "pulso", conciliacion: "pulso", debito: "pulso",
        marketing: "comercial", meta: "comercial", promociones: "comercial", redes: "comercial", creativo: "comercial", pantallas: "comercial", jefe_atc: "comercial", ref_ventas: "comercial", embajadores: "comercial", escuela_ventas: "comercial", snacks: "comercial",
        atc: "retencion", sugerencias: "retencion", entrenando: "retencion", records: "retencion",
        automatizaciones: "operaciones", supervision: "operaciones", ruta: "operaciones", ubicacion: "operaciones", clientes_app: "operaciones", muro_pcs: "operaciones", camaras_sucursales: "operaciones", robos: "operaciones", huellero: "operaciones", computadoras: "operaciones", plan_clases: "operaciones", mantenimiento: "operaciones", administracion: "operaciones", tareas: "operaciones", equipo: "operaciones", cobros_qr: "operaciones", legal: "operaciones", documentos: "operaciones",
        rrhh: "talento", carrera: "talento", mi_entrenamiento: "talento", mi_carrera: "talento", denuncias: "talento", reclutamiento: "talento", memos: "talento" };
    /* Pedido del director: cada módulo con su propia tarjeta, igual en Bolivia y Paraguay. (Antes Denuncias, Sugerencias,
       Tareas, ATC y Referidos nuevos se escondían dentro de otro tablero; siguen también como pestaña ahí adentro.) */
    /* Dirección General, Ingresos en vivo y Tablero de sedes viven como pestañas de la Vista ejecutiva. */
    var DENTRO = { direccion: "ejecutiva", ingresos: "ejecutiva", sedes: "ejecutiva", puntos: "ejecutiva", records: "pantallas" };
    var ORDEN = ["hybrid_franquicia", "hybrid_ventas", "xtreme_ventas", "ejecutiva", "direccion", "ingresos", "sedes", "puntos", "franquicias", "financiamiento", "contabilidad", "conciliacion", "debito", "asistente", "reportes",
        "jefe_atc", "ref_ventas", "marketing", "meta", "promociones", "redes", "creativo", "pantallas", "escuela_ventas", "snacks", "embajadores",
        "atc", "entrenando", "records", "sugerencias",
        "automatizaciones", "supervision", "ruta", "ubicacion", "clientes_app", "muro_pcs", "camaras_sucursales", "robos", "huellero", "computadoras", "plan_clases", "mantenimiento", "administracion", "equipo", "tareas", "cobros_qr", "legal", "documentos",
        "rrhh", "memos", "reclutamiento", "carrera", "mi_entrenamiento", "mi_carrera", "denuncias"];
    var CORTO = { hybrid_franquicia: "La sede, los equipos y el plan a 10 años", hybrid_ventas: "Ventas de Hybrid por mes, año y sucursal", xtreme_ventas: "Ventas de Xtreme Fitness por mes, año y sucursal", ejecutiva: "Áreas, ingresos, sedes y equilibrio", ingresos: "Lo que entra, en vivo", sedes: "Cada sede medida igual", franquicias: "Modelo, regalías e inversionistas", financiamiento: "Cómo ayudar a financiar una franquicia", puntos: "Equilibrio, préstamos y deudas", asistente: "Preguntale lo que quieras, por voz", automatizaciones: "Alertas, cierre del día y renovaciones solas", direccion: "Semáforo de todas las áreas", reportes: "Control y auditoría",
        atc: "Tu lista para llamar y vender", escuela_ventas: "Cómo vender cada plan y producto", jefe_atc: "Tu equipo, tus clientes, referidos y comisiones", ref_ventas: "Llamar y cobrar a los referidos", pantallas: "Las teles de las sucursales", snacks: "Qué se vende, stock y qué comprar", embajadores: "Tu código de referidos, contenido semanal, premios y comisiones",
        marketing: "Ventas, paquetes y campañas", meta: "Qué hacer para llegar a la meta", promociones: "Qué promo trae gente nueva y cuál solo regala", redes: "Calendario, publicación y atención", creativo: "Piezas y videos con IA",
        supervision: "Sucursales, entrenadores y reemplazos", plan_clases: "Clases de la semana y trabajador del mes", ruta: "Visitas de la semana a cada sucursal", ubicacion: "Dónde está el equipo en su jornada", computadoras: "Abrir el panel de control remoto", camaras_sucursales: "Ligar las cámaras de cada sucursal", robos: "Asistencias sospechosas para revisar", huellero: "Lector de huellas de la caja, por sucursal", clientes_app: "Mapa de calor de los clientes de la app", muro_pcs: "Pantallas del muro y video wall", entrenando: "Nombre y foto de los que están en clase", mantenimiento: "Checklist de sucursales y fallas",
        administracion: "Cajas, ingresos y comisiones", tareas: "Pendientes por prioridad", equipo: "Chat y tareas del equipo", cobros_qr: "Los QR de cada sucursal", contabilidad: "Caja contra banco y fiscalización", conciliacion: "Extracto del banco contra la caja, cada día", debito: "Planes web en cuotas: al día, próximos y rechazados", legal: "Contratos, permisos y casos", documentos: "Documentos de cada sucursal en carpetas",
        rrhh: "Entrenadores y cajeros", carrera: "Quién sube, quién baja y por qué", mi_entrenamiento: "Tu clase de hoy y tus premios", mi_carrera: "Tu escalón y lo que podés ganar", denuncias: "Lo que denuncia el personal", reclutamiento: "Currículums y búsqueda de perfiles", memos: "Memos y el file de cada uno", sugerencias: "Lo que dicen los clientes" };

    /* Hybrid todavía no tiene sus datos conectados en ningún módulo; Paraguay, solo los que no son datosPY. */
    function sinDatos(pais, m) { if (m.propio) return false; return pais === "hybrid" || (pais === "paraguay" && !m.datosPY); }

    /* Módulos que solo existen en Hybrid y guardan sus propios datos (no leen el ERP): no aparecen en Bolivia ni en Paraguay. */
    var PROPIOS_HYBRID = [
        { id: "hybrid_franquicia", propio: true, tipo: "tablero", nombre: "Franquicia y equipos", quien: { hybrid: "Dirección General" }, rol: "Central de franquicias y venta de equipos", que: "La sede, el paquete de equipos, lo que deja una sede y el plan a 10 años. Todo lo cargás vos.", permisos: ["direccion"], href: function () { return "hybrid.html"; } },
        { id: "hybrid_ventas", propio: true, tipo: "tablero", nombre: "Ventas de Hybrid", quien: { hybrid: "Dirección General" }, rol: "Ventas por sucursal, mes y año", que: "Los totales de Xperto por mes, año y sucursal. Se cargan acá, sin nombres de clientes.", permisos: ["direccion"], href: function () { return "hybrid-xtreme.html?empresa=hybrid"; } },
        { id: "xtreme_ventas", propio: true, tipo: "tablero", nombre: "Ventas de Xtreme Fitness", quien: { hybrid: "Dirección General" }, rol: "Ventas por sucursal, mes y año", que: "Los totales de Xperto de Xtreme Fitness por mes, año y sucursal. Se cargan acá, sin nombres de clientes.", permisos: ["direccion"], href: function () { return "hybrid-xtreme.html?empresa=xtreme"; } }
    ];

    /* Qué módulos ve esta persona (permisos + checklist del país + roles). Lo usa el portal para pintar y para saber si necesita los datos de Calistenia. */
    function filtrar(opc) {
        var pais = opc.pais, perms = opc.permisos || [], cfg = opc.cfg;
        /* Si Dirección eligió los módulos de alguno de los roles del ERP de esta persona (roles.html), ve solo esos. */
        var porRol = Array.isArray(opc.modulos) ? opc.modulos : null;
        /* «tambien»: módulo nuevo que acompaña a otros: lo ve el rol que ya ve cualquiera de ellos (sin reconfigurar roles). */
        var esDir = perms.indexOf("direccion") >= 0 || perms.indexOf("todo") >= 0;
        /* Lo exclusivo de Dirección (Ubicación, Clientes de la app) no se esconde por la configuración de roles: si es Dirección, lo ve. */
        var deRol = function (m) { return !porRol || (esDir && (m.id === "ubicacion" || m.id === "clientes_app" || m.id === "computadoras" || m.id === "muro_pcs" || m.id === "camaras_sucursales" || m.id === "robos" || m.id === "huellero" || m.id === "debito" || m.id === "promociones")) || (m.todos && !m.elegible) || porRol.indexOf(m.id) >= 0 || (m.alias && porRol.indexOf(m.alias) >= 0) || (m.tambien || []).some(function (t) { return porRol.indexOf(t) >= 0; }); };
        var pant = MODULOS.filter(function (m) { return m.tipo === "pantalla" && tieneAlguno(m, perms) && visible(m, pais, cfg) && deRol(m); });
        var tabs = MODULOS.concat(pais === "hybrid" ? PROPIOS_HYBRID : []).filter(function (m) { return m.tipo === "tablero" && tieneAlguno(m, perms) && visible(m, pais, cfg) && deRol(m); });
        return { pais: pais, perms: perms, pant: pant, tabs: tabs };
    }

    /* Arma en el portal la lista del muro y las tarjetas de tableros de ese país, según permisos y checklist. */
    function pintar(opc) {
        var F = filtrar(opc), pais = F.pais, perms = F.perms, cfg = opc.cfg, pant = F.pant, tabs = F.tabs;
        if (opc.pantallas) {
            opc.pantallas.textContent = "";
            pant.forEach(function (m, i) {
                var li = el("li"), a = el("a", "cm-screen");
                a.href = m.href(pais);
                a.appendChild(el("span", "cm-num", String(i + 1)));   /* numeración seguida según lo visible */ a.appendChild(el("span", "cm-name", m.nombre)); a.appendChild(el("span", "cm-desc", m.que));
                if (sinDatos(pais, m)) a.appendChild(el("span", "cm-prox", "Falta conectar los datos de " + PAISES[pais]));
                li.appendChild(a); opc.pantallas.appendChild(li);
            });
            /* El muro ya no es un bloque suelto del portal: vive adentro del módulo «Muro» (muro_pcs.html). */
            if (opc.bloqueMuro) opc.bloqueMuro.hidden = true;
            var n = pant.length;
            if (opc.cuentaMuro) opc.cuentaMuro.textContent = n + (n === 1 ? " pantalla" : " pantallas");
        }
        if (opc.tableros) {
            opc.tableros.textContent = "";
            /* «Mis referidos» es de todo el personal: va en el menú de arriba; acá solo si no hay otro tablero. */
            /* Lo que ya está adentro de otro tablero (como pestaña) no se repite como tarjeta, si ese tablero está a la vista. */
            var porId = {}; tabs.forEach(function (m) { porId[m.id] = m; });
            var propios = tabs.filter(function (m) {
                /* «Mis referidos» dejó la barra de arriba: vive en Motor comercial. Lo demás de todo el personal, solo si no hay otro tablero. */
                if (m.id === "ubicacion") return perms.indexOf("direccion") >= 0 || perms.indexOf("todo") >= 0;   /* la tarjeta de Ubicación la ve solo Dirección; el resto entra a su jornada por su propio link */
                if (m.todos && m.id !== "embajadores" && m.id !== "equipo") return false;
                var padre = porId[DENTRO[m.id]];
                return !(padre && (pais !== "paraguay" || padre.datosPY));
            });
            var lista = propios.length ? propios : tabs;
            /* Dirección ve primero su área; dentro de cada área, primero lo de todos los días. */
            var areas = AREAS;   /* el mismo orden para todos: cada persona ve solo los maestros donde tiene algo */
            var pos = function (m) { var i = ORDEN.indexOf(m.id); return i < 0 ? 99 : i; };
            areas.forEach(function (ar) {
                var deArea = lista.filter(function (m) { return (AREA_DE[m.id] || "pulso") === ar.id; }).sort(function (a, b) { return pos(a) - pos(b); });
                if (!deArea.length) return;
                var g = el("section", "cm-area-grupo");
                if (propios.length > 3) g.appendChild(el("h3", "cm-area-tit", ar.nombre));
                var grilla = el("div", "cm-team cm-team--corto");
                deArea.forEach(function (m) {
                    var a = el("a", "cm-card cm-card--corta"); a.href = m.href(pais); a.title = m.que || ""; if (m.externo) { a.target = "_blank"; a.rel = "noopener"; }
                    a.appendChild(el("span", "cm-area", m.nombre));
                    a.appendChild(el("span", "cm-what", CORTO[m.id] || m.rol || ""));
                    if (sinDatos(pais, m)) a.appendChild(el("span", "cm-prox", "Falta conectar los datos de " + PAISES[pais]));
                    grilla.appendChild(a);
                });
                g.appendChild(grilla);
                opc.tableros.appendChild(g);
            });
            if (opc.bloqueTableros) opc.bloqueTableros.hidden = !tabs.length;
        }
        return { pantallas: pant.length, tableros: tabs.length };
    }

    window.CM_MODULOS = { AREAS: AREAS, AREA_DE: AREA_DE, ORDEN: ORDEN, CORTO: CORTO, PAISES: PAISES, lista: MODULOS, visible: visible, cargarConfig: cargarConfig, pintar: pintar, filtrar: filtrar, porDefecto: POR_DEFECTO, tieneAlguno: tieneAlguno };
})();
