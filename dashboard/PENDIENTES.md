# Pendientes del centro de mando

Lista de trabajo para retomar (sin contraseñas ni datos privados: esos nunca van al repositorio).

## Mejora visual en seis pasos (29/12/2026) · `visual.css`
Pedido del director: aplicar a todo el centro de mando, de a uno, los seis pedidos de un video de diseño. Todo va en `visual.css` (se carga antes de `tema.css`); cada paso es un PR aparte y se puede deshacer solo.
- ✓ **1 Jerarquía**: en cada fila de cifras manda una (la que lleva `is-fuerte`; si ninguna, la primera). En el portal manda «Hoy».
- ✓ **2 Cuadrícula de 8 puntos**: espacios de 8, 16, 24, 32 y 48 (4 entre texto y aclaración; 12 solo en celdas de tabla). Lo nuevo usa esa escala (`--e-1` a `--e-6` en `visual.css`). Las teles no se tocan.
- ✓ **3 Escala de letra**: 13, 16, 24 y 32 (la cifra principal crece si tiene lugar). Lo nuevo usa solo esos cuatro (`--l-1` a `--l-4` en `visual.css`). Gráficos, impresión y teles no se tocan.
- ✗ **4 Imagen a pantalla completa**: se probó y el director la descartó el 29/12/2026. Sin fotos de fondo.
- ✓ **5 Vidrio en capas**: fichas translúcidas sobre el fondo, la protagonista una capa más clara (`--v-1`, `--v-2`); desenfoque solo en las barras pegadas. Sin foto y con esquinas rectas.
- ✓ **6 Luz ambiental**: luz gris y roja muy tenue detrás de todo (`--v-luz`), en negro y en blanco. No va en teles, muro, impresión ni páginas embebidas.

## Estudio de mercado · «Dónde abrir» (30/12/2026) · `estudio-ciudades.{js,css}` + `ciudades-logica.js` + `ciudades-america.json`
Pestaña de `estudio-mercado.html` (`?tab=ciudades`): mapa de calor por ciudad, 2.648 ciudades de 35 países. Todo se calcula en el navegador con datos públicos (WorldPop, OpenStreetMap, GeoNames); no escribe en la base ni usa funciones. Prueba: `pruebas/ciudades.test.js`.
- Acierto al ubicar cadenas escondidas: Santa Cruz 93 %, Asunción 86 %, Lima 84 %, Ciudad de México 79 %.
- La nota no es un pronóstico de ventas: con nuestras sucursales la relación es débil. No agregar uno sin más datos.
- Las ubicaciones del Mapa del grupo son exactas (revisadas con Google Maps el 30/12/2026); las del ERP tienen 2 decimales y no se usan acá. Falta: alquiler y poder de compra por barrio (no hay dato público).

## GPS propio para el estudio de mercado (01/01/2027) · PARA DESPUÉS, no empezado
Pedido del director: un GPS nuestro para salir a recorrer las zonas de «Dónde abrir», que marque el radio y se pueda usar en la pantalla del auto (Apple CarPlay en iPhone, Android Auto en Android). Bolivia y Paraguay, el mismo módulo.
- **Recorrido**: un botón «Recorrer» en «Dónde abrir» arma la ruta con las zonas elegidas. Tiene que ir POR la avenida (entrada y salida de cada una), no solo llegar al punto; sin volver por la misma avenida; empezar donde está la persona; sacar paradas o arrancar desde cualquiera, y rehacer el orden solo.
- **Radio**: círculos de 600 m (cadenas) y 1,5 km (gente y gimnasios) alrededor del auto y de cada zona, con la nota, la gente, las cadenas y los gimnasios que caen adentro, al día mientras se mueve.
- **En la parada**: guardar foto del local, teléfono, precio, metros y nota de voz con su ubicación. Son datos privados: Firestore con reglas, nunca en el repositorio.
- **Etapa 1, en el celular**: módulo web con mapa, ruta, radio y voz. Límite: la web solo sigue la ubicación con la pantalla prendida y no puede aparecer en CarPlay ni en Android Auto.
- **Etapa 2, en el auto**: hace falta una app propia instalada. CarPlay pide un permiso especial de Apple para apps de navegación (se solicita y Apple decide); Android Auto pide la revisión de Google Play para apps de auto. Ver si va en la app de supervisores o en una aparte; no en la de clientes.
- **Por decidir antes de empezar**: qué servicio calcula las rutas y da el tráfico (con costo por uso) o si se usa un mapa libre sin tráfico en vivo.
- **Mientras tanto**: links de Google Maps. Hasta 9 paradas intermedias en la app; en el navegador del celular, 3.

## Estudio de mercado interno (29/12/2026) · `mercado-interno.{html,js,css}` + `mercado-interno-logica.js` + `functions/crm-mercado.js`
Quién compra, mes a mes, por sucursal, género, edad, plan y si es nuevo. Bolivia y Paraguay. No es `estudio-mercado` (compara países).
- Vive dentro de la función `crm` (acciones `mercado` y `mercado_traer`, Dirección y Administración) y de `crmVuelta` (cuatro veces por día): no hay función nueva. `(py_)crm_mercado_base` (ventas sin nombres) y `(py_)crm_mercado` (cantidades) solo las toca el servidor.
- La historia de Bolivia (desde 08/2021) se baja una sola vez, de a poco: en la vuelta automática o con la página abierta. Hasta completarla no dice quién es nuevo.
- Paraguay: el ERP no tiene fecha de nacimiento y el género viene siempre con el mismo valor, así que esas dos partes salen «sin dato» hasta que se carguen en las fichas.

## CRM (29/12/2026) · `dashboard/crm.{html,js,css}` + `crm-logica.js` + `embebido.js`
Un solo CRM que reúne los módulos que ya existen (pestañas embebidas), en Bolivia y Paraguay. Por fases; cada una se publica y se prueba antes de seguir.
- **Fase 1, hecha**: secciones y pestañas con los módulos actuales, menú de celular, tarjetas sueltas ocultas solo a quien ve el CRM (`DENTRO` en `modulos.js`). No se elige en Roles (`auto`): acompaña a los módulos que reúne.
- **Fase 2, hecha en el código** (`crm-contactos.*`, `crm-embudo.*`, `crm-datos.*`, `functions/crm.js` + `functions/crm-logica.js`, colecciones `(py_)crm_indice|prospecto|duplicado|consentimiento|estado`, solo servidor): buscador y ficha única, posibles duplicados sin fusión, consentimiento y embudo único. Los interesados sin tomar los ve toda ATC en el embudo y con aviso en el menú (no van a `com_cola`, que es de clientes vencidos y paga comisión).
  - ✓ `crm` y `crmVuelta` publicadas y Contactos y Embudo encendidos el 29/12/2026 en los dos países, probados con datos reales (solo lectura). `crm` no pide permiso de Google para llamarla (`gcloud run services update crm --no-invoker-iam-check`, igual que `auto` o `erpLogin`): revisa la sesión ella misma.
  - Una función nueva que llame la página necesita ese mismo paso: la política de la organización no deja abrirla con `allUsers`.
  - ✓ `adsSync` publicada el 29/12/2026 (cada hora).
  - «Publicar funciones de Firebase» fallaba por los secretos que faltan (`SCRAPECREATORS_API_KEY`, `BIRD_API_KEY`): `preparar-funciones.js` ahora saca de su copia las funciones que nunca se publicaron.
  - Paraguay: sin asistencias en el ERP; cerca de la mitad de los clientes no tiene teléfono cargado, y sin teléfono ni CI no se puede unir un interesado con su compra.
- **Fase 3**: «Mi día», hecha (`mi-dia.*`, `mi-dia-logica.js`): lee com_tarea, adm_tarea y eq_tarea con sus reglas de siempre, sin copiar nada; los pagos se cierran en su módulo. **Correo masivo**, encendido el 30/12/2026 en los dos países (`functions/crm-correo*.js`, `crm-correo.*`): `crmCorreo` y `crmCorreoVuelta` publicadas, `BIRD_API_KEY` en Google (de la cuenta de Bird donde el dominio está verificado). El tope arranca en 50 por día, el del plan gratis de Bird; subirlo en Ajustes al contratar un plan. Abiertos y clics: falta el CNAME `links` del dominio. Paraguay no tiene correos en el ERP. **Fase 4**: bandeja única, avisos sin repetir canal, reclamos y portada de reportes. **Fase 5**: niveles Lectura / Operar / Total en las reglas.
- **Fase 4, hecha en el código**: «Resumen», portada de Reportes, funcionando en los dos países (`crm-resumen.*`, solo lectura). Programados y ocultos:
  - ✓ **Reclamos** (`crm-reclamos.*`, `(py_)crm_reclamo`): reglas publicadas y encendido el 29/12/2026 en los dos países.
  - **Aviso de vencimiento por correo** (`avisos` en `functions/crm-correo.js`): va con la publicación del correo masivo; apagado hasta que Dirección lo encienda en Ajustes. En Paraguay no tiene a quién hasta que el ERP cargue correos.
  - ✓ «Buscar su ficha» en los chats (Contactos ya está encendido).
  - ✓ 30/12/2026: los reclamos salen en la ficha del cliente (por teléfono; por nombre exacto si falta el teléfono), y los reclamos y propuestas a cargo de cada persona, en «Mi día».
- **Fase 5, hecha en el código** (niveles Lectura, Operar y Total por sección; `crm-niveles.js` igual en `functions/` y `dashboard/`, `crm-nivel-pantalla.js`): se eligen en `roles.html` y quedan en `cm_rol_cfg/<rol>.niveles`; la sesión los lleva en `niv` y `niv_py`, y los aplican `firestore.rules` y las funciones. Sin elegir es Total. Dirección siempre Total. Con varios roles vale el más alto.
  - ✓ En vigor desde el 30/12/2026: reglas y funciones publicadas. El selector está en Roles.
  - Una colección nueva del CRM: agregar su nivel en `firestore.rules` (los dos países) y en la tabla de `crm-nivel-pantalla.js`; un botón que guarda lleva `data-op` o `data-tot` con su sección.
  - ✓ **Propuestas para empresas** (sección 8; `crm-propuestas.*`, `(py_)crm_propuesta`): reglas publicadas y encendida el 29/12/2026 en los dos países. No escribe en el ERP ni manda mensajes.
  - «Publicar funciones» falla a veces por el límite de CPU de Google: ahora reintenta de a una y solo las que fallaron.
- ✓ Decidido por Dirección (30/12/2026): el WhatsApp de Bolivia sigue con **ManyChat**; MyChatBot queda apagado y sin plan (el número conectado ahí empieza con +1, no es boliviano). Falta, y lo hace Dirección porque es su cuenta: ManyChat plan Pro (la clave de la API no anda en la prueba gratis), conectar el número de atención, crear la plantilla de vencimiento y esperar que Meta la apruebe, y pegar en Redes → Configuración la cuenta, la clave y el código del mensaje. Recién entonces se activa el recordatorio de las 9:00, primero con una prueba a un número propio.
- ✓ 30/12/2026 (los dos países): los envíos por ManyChat dejan afuera a quien marcó «no» a WhatsApp en su ficha; si no se puede revisar esa lista, no sale nada. Funciones publicadas.
- ✓ 30/12/2026 (los dos países): baja sola por WhatsApp. ManyChat avisa con la acción `baja` (el enlace está en Redes → Configuración → ManyChat) y queda en `(py_)crm_consentimiento/tel_<número>`; se ve en la ficha y vale para todos los envíos. La plantilla tiene que llevar el botón «No recibir más». Funciones publicadas.
- Punto de equilibrio de Bolivia corregido a Bs 700.000 en `meta.js` y `sedes.js` (era 600.000).

## ATC: 40 por día, chat solo con la Jefa (29/12/2026) · `atc-cupo.js`, `equipo-regla.js`, `atc-jefa.js`
- ✓ (30/12/2026) El 40 es por tanda, no por día: al terminar se abre otra y la Jefa puede asignar más.
- ✓ Tope de 40 clientes por ATC a la vez en Bolivia y Paraguay (misma cuenta en «Mi lista», Plan de hoy, Panel y tablero). Lo demás queda en espera; no se borra nada.
- ✓ Chat: la pantalla de «Equipo» deja a la ATC escribirse solo con la Jefa (`(py_)com_config/atc_jefa`).
- ✓ Reglas publicadas el 29/12/2026 (`soloATC`, `chatATC`, `atc_jefa`; pruebas en `pruebas/equipo-atc.reglas.test.mjs`).

## Virales (29/12/2026) · `dashboard/virales.*` + `functions/virales.js` + `virales-logica.js`
Hecho en los dos países: búsqueda, puntaje, análisis, guion, tareas, vista para grabar, resultados y tope de gasto. 23 pruebas en `pruebas/virales.test.js`.
Falta para ponerlo en marcha:
1. Secreto `SCRAPECREATORS_API_KEY` en Google y primera publicación a mano de `virales` y `viralesHora` (después las mantiene el flujo automático).
2. Correr 5 videos reales, mostrárselos a Dirección con su guion y recién ahí prender la búsqueda diaria (Ajustes y gasto).
3. Con los primeros videos reales, revisar el costo por guion y las escalas del puntaje (`puntaje` en la lógica).
- El video original no se guarda: se baja, se miden los cortes y se borra. Quedan la miniatura y el análisis, solo como referencia interna.

## Puertas de los módulos (28/12/2026) · `aviso-permiso.js` + `pruebas/puertas-modulos.test.js`
- ✓ «Supervisores» ya no devuelve al portal a los roles que también tienen RRHH; si un módulo no abre, el portal dice qué permiso falta.
- Falta: en Paraguay, Dirección, Administración, Contabilidad, RRHH, Reportes y Legal miran solo los permisos de Bolivia: una persona que tenga permisos únicamente en Paraguay vuelve al portal. Revisar a la vez que no le pidan la sesión de datos de Bolivia.

## Listas del día de cada ATC (28/12/2026) · `functions/auto.js` «basicas» + `mi-lista.js`
Hecho en los dos países: vencen hoy, ayer, la semana, mañana y pasado, repartidas solas por sucursal (`(py_)com_asignacion`, campo `vence`).
- ✓ Control en Atención al Cliente › Resumen del día › «Listas del día»: cuántos clientes tiene cada ATC, quién no tiene y por qué, y sucursales sin ATC.
- Paraguay depende de las ventas guardadas en `py_ventas`: si no están al día, la lista tampoco.

## Tesorería a 13 semanas y resultado por sede (24/12/2026) · `tesoreria-logica.js` + `puntos.js` + `sedes.js`
Hecho en los dos países. Tesorería es una pestaña de Puntos de equilibrio; el resultado por sede está en Tablero de sedes › Costos mensuales por sede.
Falta:
1. Administración confirma qué saldos atrasados se deben de verdad (la planilla muestra como pendiente lo que se pagó y no se anotó).
2. Cargar cada lunes la caja y bancos (`(py_)pe_config/tesoreria`). Más adelante, sacarla de Conciliación bancaria.
3. Fecha real de pago de los intereses de inversionistas y calendario de devolución de capital: hoy los intereses van a fin de mes y el capital no se incluye.

## Rendimiento por persona (22/12/2026) · `dashboard/rendimiento.html` + `rendimiento.js` + `rendimiento-logica.js`
- ✓ Medidor 1–100 por persona y del equipo. Cajeros (ventas del mes proporcional a los días, % sin NIT) y entrenadores (alumnos por turno). Metas en Firestore `config/rendimiento_<pais>` (las cambia Dirección; iniciales 60 ventas, 20 % sin NIT, 15 por turno).
- Falta: ATC (ventas del CRM) y el resto del personal sin indicador en el ERP; Paraguay sin NIT por venta ni turnos de entrenadores. Ponderaciones: hoy todos los indicadores pesan igual (decide el director si cambia).

## Rendimiento por equipo (19/12/2026) · PARA DESPUÉS, no empezado
Pedido del director: después del módulo de rendimiento por persona (medidor 1 a 100 con aguja, meta fija, todo el personal con usuario), crear otro módulo que mida el rendimiento **por equipo**. Mismo estilo de medidor, pero el número sale del conjunto de cada equipo, no de cada persona. Pendiente: definir qué es un equipo (por sucursal, por rol o por supervisor) y sus metas, con el director.

## Rendimiento de promociones (19/12/2026) · `dashboard/promociones.html` + `promociones.js` + `promociones-logica.js`
24/12/2026: se sumó «Qué se vende hoy en caja» (`enCaja` en la lógica): precio por persona y mes, gente que tiene que traer y avisos. Los meses de cada promo están en `TEMPORADAS`.
Hecho en los dos países (Bolivia: MCP de Calistenia; Paraguay: su ERP por `py-datos.js`). Lee 12 meses de ventas; los meses cerrados quedan en el navegador (IndexedDB `cm_promociones`, solo claves de cliente).
Falta:
1. Revisar con Marketing las reglas del semáforo (`REGLAS` en `promociones-logica.js`) después del primer mes de uso.
2. El Plan Trimestral y otros planes largos cuentan como promo porque salen menos por mes que el Plan Mensual. Si Marketing prefiere verlos aparte, agregar una lista de «planes largos de precio normal».
3. Hybrid: no está en `LISTOS_HY` (muestra el aviso) hasta conectar su ERP.

## Débito automático (19/12/2026) · `dashboard/debito.html` + `debito.js` + `debito-logica.js`
Hecho en los dos países: lee en vivo la caja de la tienda web del ERP (contratos de 12 cuotas, cobros con tarjeta, anulaciones) y las cuotas de cada venta. Solo lectura, sin funciones nuevas.
Falta:
1. El ERP anota el contrato entero como venta el día de la compra; se pidió al equipo del ERP que cada cuota se anote al aprobarse el débito. Cuando lo cambien, revisar el recuadro «Por qué no coincide».
2. Primer débito real: 01/01/2027. Ese día revisar que el cobro aparezca en la misma caja de la tienda web (si el ERP lo anota en otra caja, el estado de la cuota igual sale bien, pero falta en «Cobros con tarjeta»).
3. Paraguay no tiene tienda web en cuotas: cuando abra su caja, agregar su clave en `CONF.paraguay` de `debito.js`.

## Extreme Nutrition: sistema propio de la tienda de suplementos (15/12/2026) · `extreme/` + `pruebas/xn*.test.js`
- Pedido del director: empresa nueva, independiente, SIN ERP y con su propia contabilidad. Decidió (15/12): **cuentas propias** (correo y contraseña de Firebase que crea Administración; excepción a «siempre con el usuario del ERP», solo para esta empresa), **Bolivia / Bs** y **app aparte** (`calisteniabolivia-srl.github.io/extreme`, instalable en el celular; no es tarjeta del portal). Dirección General entra también con su sesión del centro de mando (conexión de Firebase separada: entrar o salir de Extreme no cierra la del centro de mando).
- Hecho: productos por voz o texto (`xn-voz.js`, varios con «siguiente»), inventario por **lotes** (producto + sucursal + vencimiento + costo) en almacén central y tiendas, ingreso de mercadería con gastos prorrateados, traspasos (sale primero lo que vence antes), conteo con ajuste, movimientos, alertas de vencimiento configurables (6/3/1 meses), venta con efectivo/tarjeta/QR y descuento % o Bs, clientes con club de puntos (Bs 1 = 1 punto, meta y premio configurables, canje), seguimiento automático del vendedor con mensajes listos y enlace de WhatsApp (reintento si deja en visto, máx. 2), promociones, control diario del supervisor (efectivo contra depósito, ventas sin stock), ventas y utilidad con gastos, anulación con devolución de stock, usuarios y roles (admin, supervisor, vendedor).
- Datos solo en Firestore, colecciones `xn_*` (config, usuario, producto, lote, venta, cliente, contacto, campana, mov, conteo, cierre, gasto). Reglas por rol en `firestore.rules` (bloque «Extreme Nutrition»): el vendedor solo descuenta stock de su tienda y nunca queda negativo; ve solo sus ventas y su seguimiento.
- Probado: 24 pruebas de la lógica (`node --test pruebas/xn.test.js pruebas/xn-voz.test.js`) y la app completa en el navegador con un Firebase simulado (alta de vendedor, productos dictados, ingreso, traspaso, venta, seguimiento, conteo, anulación, control y reportes). **Sin probar contra Firestore real**: las reglas se publican solas al hacer merge; revisar que el flujo «Publicar reglas de Firestore» haya quedado en verde.
- FALTA (director): nombres de las 5 tiendas (se cargan en Configuración → Sucursales), la primera cuenta de cada vendedor/supervisor, la duración de cada producto (para el aviso de recompra) y el premio del club.
- FALTA (técnico): si Firebase tiene cerrado el alta de cuentas desde el navegador, «Crear cuenta» avisa y hay que crearla una vez en la consola (Authentication → Agregar usuario); el rol se guarda igual. El dictado usa el reconocimiento de voz del navegador (Chrome/Edge en Android y PC; en iPhone, Safari): falta probarlo en el celular de la tienda.
- Para después: WhatsApp automático (hoy el vendedor toca el botón con el mensaje escrito; con la API de WhatsApp o ManyChat podría salir solo), contabilidad completa (cuentas por pagar a proveedores, libro diario, impuestos/facturación), interpretar el dictado con Gemini (`functions/`) cuando se publiquen funciones, lector de código de barras, precios por mayor, cumpleaños de clientes, reportes por categoría, que el vendedor pida traspasos, y tarjeta en el portal si el director la quiere.
- El vendedor puede tocar puntos y datos de clientes (no el vendedor a cargo): si hace falta más control, limitarlo en reglas.

## Conciliación bancaria · todas las cuentas (29/12/2026)
- Hecho: las cuentas salen en vivo del plan contable del ERP nuevo (`serp-lectura.js`), en los dos países; las del sistema anterior ya no se muestran (sus extractos no se borran). Las cuentas mixtas se cruzan con el libro mayor. No escribir números de cuenta en el repositorio.
- FALTA (Contabilidad): confirmar qué cuentas siguen abiertas; las cerradas se dan de baja en el plan contable y desaparecen solas.

## Conciliación bancaria · cuentas de Cupos día por día (16/12/2026)
- Pedido del director (agente de conciliación): Cupos cobra 0,8 % sobre QR y 1,8 % sobre tarjeta y deposita lo del día D el día hábil siguiente; el efectivo queda pendiente hasta su depósito y se asigna al día de venta. Nuevo tipo de cuenta `cupos` en `conciliacion.html` con tabla día por día (las columnas que pidió), resumen, alertas, partidas abiertas y no identificados. Ajustes por cuenta en `(py_)conc_cuenta` (com_qr, com_tarjeta, tolerancia, efectivo_dias, patron, feriados, con_efectivo). Lógica en `conciliacion-logica.js` (`conciliarCupos`, feriados de Bolivia y Paraguay con Pascua calculada), 6 pruebas nuevas.
- Cruza: un depósito = un día; varios días juntos; un día partido en 2 o 3; si no cuadra, DIFERENCIA con explicación probable; NO RECIBIDO solo si el extracto ya cubre el día esperado.
- FALTA: probar con un extracto real que tenga depósitos de Cupos y ver cómo aparece en la glosa (por defecto busca «CUPOS»; si no lo encuentra, avisa y toma los ingresos que no son efectivo). No hay reporte de la pasarela Cupos (si Cupos da un archivo o una API, sumarlo para cruzar transacción por transacción). Las partidas abiertas se buscan 31 días atrás; no hay registro guardado de conciliaciones cerradas (se recalcula cada vez desde el extracto guardado).

## Conciliación bancaria contra el extracto del banco (15/12/2026)
- Pedido del director: cargar el extracto del banco y que se concilie solo todos los días contra lo cobrado. Módulo nuevo `conciliacion.html` (Contabilidad, Administración, Dirección; Bolivia y Paraguay). Enlace también desde Contabilidad → Conciliación caja contra banco.
- Las cuentas del ERP (`movimientos_banco`) solo copian lo que registran los cajeros: no sirven como control. Se cruza el extracto real contra `listar_ventas` por medio de pago (transferencia y QR uno a uno; efectivo por sucursal y día; tarjeta por venta o por lote con hasta 6 % de comisión).
- Lee Excel (SheetJS) y CSV/TXT propio (separador «;», «,», tabulación; acentos UTF-8 o Windows-1252); detecta solas las columnas. Guarda por día en `(py_)conc_banco/<cuenta>_<fecha>`; cuentas en `(py_)conc_cuenta`; justificaciones en `(py_)conc_nota`. Reglas: `vePagos`.
- Probado con datos de ejemplo (ERP y base simulados) en el navegador y 9 pruebas (`pruebas/conciliacion.test.js`). FALTA: probar con un extracto real de cada banco (Banco Ganadero, Fassil) y ajustar si las columnas tienen otros nombres; no se compilaron las reglas desde esta PC (credenciales de Firebase vencidas): las compila el flujo al publicar.
- Paraguay: el adaptador del ERP de Paraguay no trae el medio de pago de cada venta: se guarda el extracto pero no se cruza venta por venta.
- Próximo paso para que sea 100 % automático: que el banco mande el extracto diario por correo y una función lo lea sola (hoy el contador lo sube a mano; arriba dice qué cuenta no tiene el extracto de ayer).

## Aviso «La app se actualizó» (13/12/2026)
- Pedido del director: enterarse cada vez que se cambia la app. Franja en el portal para Dirección (`app-prueba-aviso.js`, compara `app-prueba/version.json` con lo último visto en ese navegador), marca «Nuevo» en la vista previa y aviso al teléfono (`appPreviaAviso`, cada 10 min, a quien activó los avisos en Automatizaciones). Regla anotada en CLAUDE.md.
- La app de Paraguay todavía no existe en el repositorio: el aviso es el mismo para los dos países.

## Muro video wall: UN solo módulo (13/12/2026)
- Pedido del director: no quiere «Muro» y «Muro video wall» por separado. Queda un solo módulo, «Muro video wall» (id `muro_pcs`, página `muro_pcs.html`): arriba el botón y las pantallas del muro para todos los del muro; abajo, solo Dirección, las pantallas del video wall (lo arma `videowall.js` en la misma página). `videowall.html` quedó como puerta vieja que redirige. No volver a separarlos.

## App de clientes: Google Play ya NO acepta el código viejo (12/12/2026)
- La compilación de `main` (app-red-social) sube bien el archivo, pero al publicarlo Play responde **«Target SDK of artifact is too low»**: `main` apunta a Android 13 (targetSdk 33, React Native 0.64, Gradle 6.7) y Play exige uno más nuevo. Las 2.1.0, 2.1.1 y 2.1.2 quedaron como borrador y por eso no se notaba; ninguna se puede publicar.
- Desde el 12/12 la publicación usa `status: completed` (pista interna): si Play la rechaza, la compilación queda en rojo en el paso «Publish to Play Store» en vez de dejar un borrador que no sirve.
- No subir el targetSdk «a ciegas» en `main`: con React Native 0.64 la app se cierra en Android 14+ (receptores sin la marca exported) y no hay cómo probarlo acá.
- Camino real: publicar desde la línea `node-18` / `diseno` (targetSdk 36, React Native 0.71), que es donde está el rediseño. Falta la contraseña de sus archivos cifrados como secreto `SECRET_KEY_NODE18` en GitHub (la tiene quien los cifró, Servisofts). Lo hecho en `main` (ubicación por red y GPS, sucursal más cercana, estudio de mercado) hay que llevarlo a esa línea.

## Alertas de posibles robos (12/12/2026) · `dashboard/robos.{html,js}` + `functions/robos.js` + `robos-logica.js`
- Pedido del director. Primera alerta: mismo cliente con asistencia en más de una sucursal el mismo día (códigos cargados a mano para que pase otra persona). Segunda: dos registros el mismo día en la misma sucursal con ≥2 h de diferencia y algo a mano.
- Servidor: `robosDiario` (6:00, revisa ayer y anteayer con la conexión de Automatizaciones) y la acción `robos_revisar` de la función `auto` (Dirección pide un período, hasta 7 días por pedido). Guarda en `rob_alerta` (sin pisar estado/nota) y `rob_estado/<pais>`. Solo Dirección (reglas).
- Bolivia: con datos. Paraguay: aviso (una sola sucursal y sin detalle de asistencias por registro); el módulo queda listo.
- 30/12/2026: cada registro lleva `q` = quién tenía la caja abierta (`listar_cajas`), ranking por ATC y planilla de evidencia. Los días viejos se completan solos al abrir el mes (`robos_turnos` de la función `auto`).
- ✓ 30/12/2026 (Dirección): la jefatura de ATC NO se cuenta en estas alertas: carga becas a distancia. El servidor la reconoce (`com_config/atc_jefa`, rol del ERP en `rh_personal` o uso de cajas: `L.JEFA`), la saca antes de buscar y queda la ATC que estaba. Los días viejos se rehacen solos (`turnos: 2`). Idea: alerta de becas (paquetes de Bs 0) por persona y sucursal.
- Para saber el AUTOR exacto: la app de administración manda `key_usuario` de quien carga, pero el servidor (`server`, `Asistencia.registro`) no lo guarda (la línea de `historico` está comentada). Falta que Servisofts lo guarde y lo devuelva en `detalle_asistencias`; hacia atrás solo existe `entrenamiento.key_usuario` (quien cargó el primer registro a mano de esa sucursal y hora).
- Falta / ideas: el MCP de Calistenia no dice QUÉ usuario cargó la asistencia manual (solo la sucursal) → pedir a Servisofts ese campo en `detalle_asistencias`. Otras alertas posibles: asistencia con paquete vencido, anulaciones de venta, cambios de fecha de paquete, prórrogas repetidas, cajas con faltante.

## Estado al cierre del 12/12/2026 (madrugada) · para retomar
- **Video wall en teles sin ingreso**: ✓ función `muroTv` instalada y abierta a las teles (servicio `murotv` sin control de invocación, igual que `appubic`; quien no es una tele autorizada recibe 403). Falta: enlazar una tele real desde «Muro video wall» y revisar qué pantallas del muro salen vacías con la sesión solo-muro.
- **App de clientes en producción (rama `main` de `app-red-social`, código viejo)**: versión 2.1.2 compilada y subida como borrador a la pista interna de Play. Trae: la ubicación del estudio de mercado ahora prueba red y GPS (hasta el 12/12 no había llegado NINGÚN registro a `app_ubic_ev`: la app pedía la posición solo por red y no respondía) y la lista de sucursales ordenada por cercanía con distancia. Sin probar en un teléfono. Hay que publicar el borrador en Play Console para que llegue a los probadores.
- **OJO**: `main` de la app es el código VIEJO (sin el rediseño). El rediseño (`diseno` / `prueba-apk`: puntos, canje, balanza, ruleta, entrenador personal) NO está en `main` y no se mezcló: son ramas separadas desde 2024 (269 archivos), sus archivos cifrados usan otra contraseña (`SECRET_KEY_NODE18`, sin cargar) y dependen del servidor nuevo sin instalar. Llevarlo a producción es una decisión aparte.
- **Clientes de la app**: la pantalla pedía 20.000 registros (máximo 10.000) y fallaba; corregido. Las reglas ya estaban publicadas.

## Cámaras por sucursal: alta y estado de cada grabador (12/12/2026) · `dashboard/camaras-sucursales.{html,js}` + `-logica.js`
- ✓ Bolivia y Paraguay en la misma lista (cada sucursal con su país). Ficha en `com_config/camaras.sucursales` (sin usuario ni clave). Solo Dirección edita (regla existente).
- «Ligar al puente»: la página le pide al puente go2rtc (por Tailscale) `PUT /api/streams?name=…&src=rtsp://…` por cada cámara; el puente lo guarda en su archivo. Estado con `GET /api/streams` y `api/frame.jpeg`.
- Sin probar contra un puente ni un grabador reales: probado con un puente simulado. Si el puente real rechaza el PUT desde el navegador (CORS), la pantalla arma las líneas para pegar a mano en `go2rtc.yaml`.
- Sigue pendiente lo de siempre: IP fija de la oficina, puente instalado con Tailscale y los pasos del técnico en cada grabador.

## Muro video wall: módulo aparte (12/12/2026) · `dashboard/videowall.{html,js}`
- ✓ Bolivia, Paraguay y Hybrid (mismo módulo). Pedido del director: el video wall NO va dentro de Pantallas ni como contenido «Pantalla del muro»; es un módulo propio, copia del modelo de Pantallas (código por pantalla).
- Computadora: código + link `muro.html?pc=CÓDIGO`. Tele con la app «Pantalla Calistenia»: se enlaza con el código que muestra; queda `videowall: true` en `tv_pantalla/<código>` y `pantalla.js` abre su muro a pantalla completa. Lo que muestra cada una sigue en `com_config/modulos_<pais>.muro_pcs`.
- Pantallas ya no ofrece el tipo «Pantalla del muro» (lo ya cargado sigue andando) ni lista las teles del video wall.
- **Teles sin ingreso (12/12, pedido del director: «tal cual las pantallas»)**: la tele no abre el sitio ni pide usuario. Guarda un secreto propio y publica su huella en `tv_pantalla.info`; el módulo la copia a `llave` al enlazarla (autorización de Dirección). La función `muroTv` (`functions/muro-tv.js`) le da a ese aparato una sesión solo-muro de 12 h y consultas de solo lectura (lista cerrada) con la conexión del servidor de Automatizaciones. Paraguay/Hybrid leen de Firestore con esa sesión. **Hay que publicar `muroTv`** (código de Google) y tener conectado «Automatizaciones → Conectar con Calistenia» para los datos de Bolivia. Pantallas del muro que piden otros permisos (ej. Ventas ATC) pueden salir vacías en la tele.
- Arreglo 12/12: al pedir el ingreso, `muro.html` volvía sin `?pc=` (se perdía el código y el video wall no giraba); ahora vuelve con la dirección completa, también después del ingreso al portal (`cm_volver`). La tele ya no usa un marco: abre `muro.html?kiosco=1&tv=1&pc=` como página entera y `muro-gira.js` hace el latido, la recarga y la vuelta a `pantalla.html` si la quitan.
- Sin probar en una tele real con la app: probado en navegador con datos simulados. La tele necesita haber entrado una vez al centro de mando (igual que una computadora).

## Página de entrada (09/12/2026): la raíz del sitio es el isologo palpitando + «Entrar» → `dashboard/`. La página de Calistenia Company pasó a `inicio/` (link al pie). Las cotizaciones vuelven a `inicio/`.

- Pantallas que se «desenlazaban» (09/12/2026): al prender sin internet Firestore daba «no existe» desde su caché vacía y la tele olvidaba su código. Ahora solo se da por borrada si el servidor lo confirma, y el código queda también en una cookie larga.

- Busch (28/12/2026): el servidor, el molinete y los datos de esa tele estaban bien. Arreglado: en televisores con navegador viejo la pantalla quedaba achicada a un costado, y tras un corte de la computadora la tele saludaba a gente que había pasado antes. La causa de lo que se veía («dos personas saliendo a cada rato»): quedaban anotadas en el mismo segundo y la tele las alternaba; ahora solo saluda un paso posterior al último (`esNueva`). Falta: revisar en la sucursal los cortes de la computadora del molinete (luz, internet o suspensión).

## Pantallas ↔ molinetes (09/12/2026) · `functions/molinetes-vivo.js`, `pantalla.js`, `pantallas.js`
- Cada pantalla elige su sucursal de molinete (`acceso_sucursal`); el servidor (cada minuto, solo lectura, MCP propio) guarda el último acceso en `tv_acceso/<sucursal>` y la tele muestra el recuadro (foto, nombre, días).
- Sin molinete elegido en la pantalla no se lee nada: elegirlo en Pantallas → «Molinete que muestra».
- La foto sale de `calistenia.servisofts.com/images/usuario/<key>`; si un cliente no tiene foto, se ven sus iniciales.
- Paraguay: sin datos de molinete en el ERP todavía; queda el aviso.
- APK Capitalcorp 1.1.0 (ícono nuevo) compilada y publicada; `version.json` en 2: quien tenga la 1 ve el aviso «Hay una versión nueva».
- Función `molinetesVivo` y reglas (`tv_acceso`, `srv_molinetes`) publicadas el 09/12/2026.

## Hybrid y Xtreme con los tableros de Calistenia (provisorio, 14/12/2026) · `dashboard/hy-datos.js` + agente v2
- Pedido del director: mientras no se conecte el ERP de Hybrid, simular los mismos tableros de Calistenia con los datos de Xperto. `hy-datos.js` responde las consultas del MCP de Calistenia (reporte_ventas, listar_ventas, listar_paquetes, clientes activos/por vencer/vencidos, sucursales) con Xperto. Nada de Calistenia se muestra en Hybrid: lo que Xperto no tiene sale vacío.
- Habilitados en el portal de Hybrid: Dirección, Ejecutiva, Reportes y Marketing. Siguen con el aviso los que leen otras colecciones (Administración, Comercial, etc.).
- Sedes de la simulación: Hybrid, Hybrid Central y Xtreme Paraguá, las tres dentro del portal de Hybrid.
- **Agente v2** (`agente-hybrid/`): además de los totales, manda cada venta y cada movimiento con la cabecera de Xperto → `hy_xperto` (solo Dirección General; lleva nombres de clientes). **Falta instalarlo en la computadora de Xperto** (reemplazar `hx-agente.js` y `hx-agente-logica.js`). El agente no manda nada desde el 12/12 01:51: revisar que esa computadora esté encendida y con el agente corriendo.
- Mientras no llegue el detalle: ventas por día/mes/sucursal salen de los totales (`hx_diario`, `hx_mensual`); clientes, paquetes y vencimientos quedan vacíos.
- **Cuando llegue el detalle: revisar las columnas** (`hy_xperto`.cabecera). Cliente, CI, paquete, vendedor y vencimiento se buscan por el nombre de la columna (`columnas()` en `hy-datos.js`); si Xperto los llama distinto, ajustar ahí. Sin fecha de vencimiento, se calcula por el nombre del paquete (mensual 30 días, trimestral 90…).
- Avisos de tareas, reconocimientos y propuestas ahora usan el prefijo de cada empresa (`CM_PREF`), y `bo-snacks.js` no corre en Hybrid: antes habrían mostrado datos de Calistenia Bolivia en Hybrid.
- Sin probar en el navegador con la sesión de Dirección (la lógica tiene pruebas: `pruebas/hy-datos.test.js`).
- **Al desplegar `hxIngesta`**: su variable `HX_TOKEN_SHA256` (huella del token del agente) NO está en el repo. Un despliegue con un `.env` que no la traiga la borra y el agente queda rechazado (pasó el 14/12 y se repuso desde la revisión anterior de Cloud Run). Incluirla siempre, copiada de la revisión vigente.

## Hybrid: franquicia y venta de equipos (09/12/2026) · `dashboard/hybrid*.{html,js}`
- **Portal de Hybrid con los mismos módulos que Calistenia (09/12):** tarjeta → «Módulos →» abre `portal-hy` (`?pais=hybrid`, moneda Bs), con todos los módulos de `modulos.js`. Solo Dirección General. Cada módulo muestra «Falta conectar los datos de Hybrid» (nunca datos de Calistenia) hasta que se conecte su ERP: falta `erpLogin`/`cmRenovar` con la tercera empresa (requiere publicar funciones: espera el login de Google), permisos de `/centro_mando` de Hybrid y datos reales (sucursales, paquetes, ventas). Al conectar un módulo, agregarlo a `LISTOS_HY` en `pais.js`. «Franquicia y equipos» ya es el primer módulo del portal de Hybrid (módulo propio en `PROPIOS_HYBRID` de `modulos.js`, sin aviso: guarda sus datos en Firestore). **Estado del ERP de Hybrid (09/12):** 0 ventas, 0 compras, dos sucursales «Casa Matriz» repetidas y sin sucursales reales: no hay nada que leer todavía.
- **Hybrid con módulos propios (11/12):** Computadoras, Tareas, Pantallas (tele), Documentos, Mantenimiento, Reclutamiento, Denuncias y Buzón de sugerencias ya funcionan en Hybrid sin ERP: guardan en Firestore con prefijo `hy_` (`window.CM_PREF` en `pais.js`) y solo los ve Dirección (reglas `hy_*`). **Equipo** (chat y tareas, `hy_eq_*`) también funciona en Hybrid. Siguen sin Hybrid porque dependen del ERP: Memos, Ubicación, Legal, Records/Muro y los cumpleaños/molinetes de las teles.
- Modelo de central de franquicias para Hybrid: la sede, el paquete de equipos, lo que deja una sede y el plan a 10 años. Solo Dirección General.
- Pedido del director: **todo es variable y lo carga él**. Ningún número viene puesto (ni de Calistenia ni de ejemplo); moneda a elección (USD o Bs).
- **Falta publicar la regla** `hy_modelo` (con el ingreso temporal de Google del director). Hasta entonces calcula todo pero no guarda.
- Hybrid existe solo en Bolivia: no hay gemela en Paraguay. Si se abre Hybrid Paraguay, el mismo módulo se abre por país.
- El resto de Hybrid (ingreso con su ERP y los módulos de gimnasio) sigue como está más abajo.

## Embajadores de marca (09/12/2026) · `dashboard/embajadores*.{html,js}` + Franquicias → «Paquete franquiciado»
- ✓ Reglas `emb_*` y `py_emb_*` verificadas el 09/12: lo publicado en Firebase es idéntico a `firestore.rules`.
- ✓ «Mis referidos» es una pestaña dentro de Embajadores de marca (la misma página incrustada, con la misma sesión); la tarjeta «Mis referidos» del portal abre esa pestaña. Título del módulo: «Embajadores de marca».
- Los **precios de los premios** son de referencia (algunos de tiendas en internet, otros estimados): Dirección los corrige en Configuración antes de entregar.
- La **lista de productos** arranca vacía: Administración carga nombre y precio al público (no se trae sola del inventario del ERP todavía).
- La pausa del código por no cumplir es un **aviso** (el embajador y Marketing lo ven); la liquidación de «Mis referidos» no la bloquea sola. Decide el director si se bloquea automático y si los códigos del personal actual pasan a depender del contenido.
- Contrato, calendario, tolerancia y porcentajes (5 % premios, 10 % productos, 5 % de la cuota por franquicia) son valores por defecto a confirmar.

## Memos de Recursos Humanos (08/12/2026) · `dashboard/memos*.{html,js}`
- ✓ Bolivia y Paraguay (mismo módulo; `rh_memo` / `py_rh_memo`, personal de `car_persona`). Lista del personal, memo en tres pasos (reflexión, llamada de atención, falta grave) con el texto armado, entrega por WhatsApp o impreso, «Leí y recibí» del trabajador con su usuario del ERP, foto del memo firmado, file de cada uno y respaldo en PDF (Excel solo Dirección, por el candado de descargas). No se editan ni se borran; anula solo Dirección.
- ✓ Reglas de Firestore publicadas el 08/12/2026 y probadas con el simulador.
- Falta: probar con un usuario real de RRHH; revisar con Legal el texto de los tres memos; decidir si «Mis memos» va también como tarjeta del portal para todo el personal (hoy se entra por el enlace).

## Pantallas: cartelería digital de las sucursales (07/12/2026) · `dashboard/pantallas*.{html,js}` + `dashboard/pantalla.{html,js}`
- ✓ Bolivia y Paraguay (mismo módulo; `tv_pantalla`, `tv_lista`, `tv_medio` / con `py_`). Marketing y Dirección registran cada tele con un código, arman listas (imagen, video por enlace, aviso con texto, página web; segundos y horario por contenido), asignan lista por pantalla, ven cuáles están en línea, pausan, recargan y «mandan ahora» a una o a todas. La tele abre `pantalla.html`, escribe su código una vez y escucha los cambios en vivo.
- ✓ Reglas de Firestore publicadas el 07/12/2026 y probadas con el simulador. Falta: probar en una tele real y, si se quiere control del aparato, un MDM.
- ✓ Enlace simple (08/12/2026): la tele muestra sola un código de 4 letras y números y se enlaza desde Pantallas → «Enlazar una pantalla»; en la tele no se escribe nada ni se elige país. Falta probarlo en la tele real.
- ✓ App propia «Pantalla Calistenia» (07/12/2026): `app-pantalla/` (fuente) y `dashboard/app/pantalla-calistenia.apk`; se baja en la tele desde `/tv`. Arranca al prender, vuelve al frente al salir del reposo, no se cierra con «Atrás». Misma app para Bolivia y Paraguay. Falta: probarla en una tele real de cada tipo (Android TV / Google TV / TV Box); en Android 10+ necesita «Mostrar sobre otras apps». La clave de firma ya está en Secret Manager (`TV_FIRMA_JKS`, `TV_FIRMA_CLAVE`).
- Para después: datos en vivo en la tele (asistencia del día, ranking de sucursales, cumpleañeros, reto del mes): necesita una función del servidor que publique un resumen sin datos privados, porque la tele no tiene usuario del ERP. Subir videos desde el panel (hoy van por enlace .mp4). Elegir piezas del Calendario de Redes con un clic.

## Referidos nuevos: porcentajes a la vista y editables por la Jefa de ATC (07/12/2026) · `dashboard/referidos-ventas.js`
- ✓ Bolivia y Paraguay. Arriba del módulo se ven el descuento al cliente (`ref_publico/oferta.desc`) y la comisión a quien refiere (`ref_config/global.pct`); Jefa de ATC, Administración y Dirección los cambian ahí. El campo de descuento salió de la pestaña Cobro (quedó un solo lugar).
- ✓ Reglas de Firestore publicadas el 07/12/2026: la Jefa de ATC ya guarda también la comisión (solo el porcentaje general, de 0 a 50).

## Reclutamiento: banco de currículums de RRHH (06/12/2026) · `dashboard/reclutamiento*.{html,js}`
- ✓ Bolivia y Paraguay (mismo módulo; `rh_candidato` / `py_rh_candidato`). RRHH y Dirección cargan perfiles con el archivo del currículum (PDF, Word o foto, hasta 5 MB, guardado en partes en `cv/{n}`), buscan por palabra y filtran por cargo, estado, ciudad, colegio, universidad, experiencia, estudios, disponibilidad y calificación; estado del proceso, calificación y notas por perfil.
- ✓ Reglas de Firestore publicadas el 06/12/2026 y probadas con el simulador de reglas (RRHH y Dirección entran; otros roles y el otro país, no). Falta la primera carga real hecha por RRHH.
- Ideas para después: formulario público «Trabajá con nosotros» que cargue el perfil solo (como el de denuncias), leer el PDF con IA para completar los datos, y pasar al contratado directo al legajo de RRHH.

## Redes sociales: flujo completo + publicador automático (06/12/2026) · `dashboard/redes*.{js,css}` + `functions/creativo-fabrica.js` + `functions/auto.js`
- ✓ Bolivia y Paraguay (mismo módulo). Pantalla publicada: 4 pestañas — **Operación diaria** (agenda de hoy, «Descargar para Estado», aviso de mañana, semáforo), **Calendario** (semana/mes/lista, colores por estado, panel lateral por rol), **Atención** (chats, comentarios con la pieza de la que vienen, TikTok, historial) y **Configuración** (solo Dirección/Administración: cuentas, publicador, claves, ManyChat, reglas del bot). El Estudio creativo manda la pieza directo a Redes → Calendario.
- ✓ Código listo y probado acá: publicador por país (Ayrshare o webhook propio; clave guardada del lado del servidor en `mkt_publicador/<pais>`, el navegador nunca la lee), guarda id y link por red; acción `editar` (ATC ajusta texto); recordatorio de vencimientos desde el servidor a las 9:00 (`autoRecordatorio`, deja constancia en `mc_corrida` para no repetir).
- ✓ Publicadas el 06/12/2026 las funciones `creativo`, `creativoFabrica`, `creativoPublicar` (cada 5 min), `creativoProduccion`, `auto`, `autoAgenda`, `autoRecordatorio` (cada hora; manda a las 9:00 de cada país) y `firestore.rules`. Falta la primera pieza real de prueba por país.
- **Meta directo (06/12/2026)**: tercer publicador, sin servicio pago. «Conectar para publicar» pide además `pages_manage_posts` e `instagram_content_publish`; el servidor anota en `rs_token.publica` si se aceptaron. Publica foto o reel en Instagram y foto o video en la página, guarda id y enlace. Candado `publicando` para que una pasada cortada no publique dos veces.
- **Línea gráfica y los cuatro estilos de la marca (06/12/2026)**: Dirección fijó la línea (referencia PNP, sin copiar marca: 80 % blanco y negro, un solo rojo #E30613, luz dura, calle) y eligió, entre diez, los CUATRO estilos de pieza que valen para siempre: «heroico» (Anton gigante), «equipo» (Graduate con sombra roja y número), «torre» (Six Caps) y «calle» (esténcil + marcador). Están en la skill `director-creativo` y en `functions/creativo-plantilla.js` (campo `estilo` del copy; la fábrica elige y se puede pedir en una corrección). Toda foto y video sale en blanco y negro con grano. Falta: publicar `creativo`, `creativoFabrica` y `creativoProduccion`; ver con Dirección las primeras piezas reales; llevar los estilos a los subtítulos y la placa de cierre de los videos (hoy van en Anton); selector de estilo en la pantalla de Redes.
- **Publicar gratis con Make (06/12/2026)**: Meta rechaza Instagram con nuestra app («(#10) Requires instagram_content_publish»; Facebook sí publica). Camino elegido por Dirección: Make.com plan gratis con el proveedor «Webhook propio». Escenario para importar: `dashboard/make-publicador.json` (webhook → Instagram + página, foto o reel → responde ids). Falta: que Dirección lo importe, conecte su Facebook, elija cuenta y página, y pegue la dirección del webhook en Redes → Configuración; probar con una pieza real; Paraguay con el usuario que administra su Instagram. Límite conocido: el escenario publica siempre en las dos redes.
- **Lo hace Dirección**: en cada país, Redes → Configuración → Publicador automático → «Conectar para publicar» → elegir cuentas → «Guardar y probar». Bolivia no tiene Instagram conectado (solo páginas): al conectar con el Facebook que administra la página vinculada, aparece. En roles.html, tildar «Redes sociales» al rol Jefa de ATC.
- **Facebook rechazó `pages_manage_posts`** («Invalid Scopes», 06/12): la app de Meta no tiene ese permiso. Se separó: «Conectar para publicar» pide solo `instagram_content_publish` (Instagram); «Sumar también la página de Facebook» pide además `pages_manage_posts` y recién va a andar cuando se agregue ese permiso a la app en developers.facebook.com (caso de uso de páginas / revisión de la app).
- **Bolivia sin cargar**: cuenta de ManyChat, página de Facebook, usuario de TikTok y mensaje del recordatorio (el semáforo lo marca).
- Sin probar con una publicación real: ni Meta directo ni Ayrshare. Hacer una pieza de prueba por país al conectar. En Facebook el video sale como video de la página (no por la API de Reels).
- El candado de Configuración es de pantalla. Para cerrarlo también en el servidor: reglas de `mc_clave`, `mc_cfg.flujos`, `rs_cuenta` y `rs_config` (reglas del bot) solo para direccion/administracion, dejando a marketing el recordatorio.
- No hecho: subir un video crudo desde el panel del Calendario (se hace desde el Estudio creativo), contador de leads por pieza (hoy cuenta comentarios), bandeja de TikTok por API (sigue copiar y pegar; con Ayrshare se publica, no se responde).

## Estudio creativo → fábrica de contenido (06/12/2026) · `dashboard/creativo.*` + `functions/creativo-*.js`
- ✓ Bolivia y Paraguay (mismo módulo). Pantalla publicada: formulario rápido para ATC + «Opciones avanzadas», pestaña **Calendario** (Pendiente → Corregir → Aprobado → Publicado), acceso para `jefe_atc`.
- ✓ Código listo y probado acá: plantilla fija de marca (`creativo-plantilla.js`, logo en `functions/marca/`), editor automático de clips reales, correcciones parciales, aprobación solo de Dirección, cola de publicación.
- ✓ Funciones y reglas publicadas el 06/12/2026.
- Al publicar: revisar que la cuenta de servicio de las funciones pueda crear subidas en el bucket (`createResumableUpload`) y hacer una pieza de prueba real en cada país (foto IA, foto real, 2 clips).
- **Publicación automática**: ya no va por variable del servidor; se conecta por país desde Redes → Configuración (ver abajo).
- Subtítulos: hoy salen del guion (texto por bloque). Si se quiere subtitular lo que la persona dice en el clip, falta sumar transcripción (Speech-to-Text).
- Costos por pieza (Google/Anthropic): gráfica ≈ 1 llamada de texto + 1 imagen; video con clips reales ≈ texto + voz + música; sin clips suma 3 a 5 imágenes.

## Vista previa de la app (06/12/2026) · `dashboard/app-prueba.html` + `app-prueba/`
- ✓ Tablero para Dirección con la app de clientes (versión web) antes de producción: teléfono, QR, versión, cambios e historial. Bolivia.
- ✓ En la app (`app-red-social`): flujo `.github/workflows/vista-previa.yml` (cada push a `prueba-apk`) y `scripts/vista-previa/`.
- Falta: secreto `VISTA_PREVIA_TOKEN` en `app-red-social` (token con escritura en este repositorio) para que se publique solo. Mientras tanto se publica a mano.
- Paraguay: falta la app de clientes de Paraguay en el repositorio; el módulo muestra el aviso.
- ✓ (06/12) En la vista previa: **Explorar → Entrenador personal** (qué incluye, entrenadores por sucursal, horarios y pago de ejemplo con tarjeta o QR). Para producción falta: instalar el servidor (`listo-para-instalar`), que cada entrenador cargue sus horarios y **publicar el paquete Personalizado en la tienda web de S-ERP** para cobrar con tarjeta (el QR usa el cobro que ya existe).
- Cada versión pesa ~30 MB en este repositorio: si crece mucho, mover la vista previa a otro repositorio o a Firebase Hosting.

## Automatizaciones (dic 2026) · `dashboard/automatizaciones.html` + `functions/auto.js`
Hecho, en los dos países: alertas de caja y molinete (cada 15 min), renovaciones por aprobar + vencidos de 30 días a la
cola de las ATC (07:30), caja contra banco por sucursal como tareas (07:30), cierre del día (22:30) y entrenador del mes
(día 1, con la propuesta dentro de Plan de clases). Nada sale a un cliente sin el «sí» de Dirección o la Jefa de ATC.
Falta:
1. **Conectar el servidor con Calistenia** (Dirección, una vez): Automatizaciones → «Conectar con Calistenia». Sin eso, en Bolivia no corren.
2. **ManyChat**: con la clave y los flujos cargados en Redes, las renovaciones se aprueban todas juntas. Mientras, botón WhatsApp uno por uno.
   Si se activa además el «recordatorio automático» de Redes, un cliente podría recibir los dos mensajes: usar uno solo.
3. **Canal de alertas**: hoy se ven en la pantalla. Cuando ManyChat esté conectado, mandar las alertas y el cierre por WhatsApp al director.
4. **Paraguay**: molinetes, caja contra banco y entrenador del mes esperan la asistencia y los movimientos de banco en el ERP (ya quedan con el aviso).
   Las renovaciones de Paraguay salen de `py_ventas`, que se pone al día cuando Dirección abre un tablero de Paraguay.

## El asistente que avisa solo (dic 2026) · Automatizaciones + Capital
Hecho, en los dos países: mandato del asistente, avisos al teléfono (notificaciones del navegador), vigía cada hora
(ventas flojas o sin cargar, anulaciones, cambios de fecha grandes, cajas cerradas en 0, decisiones vencidas), resumen
de la mañana con proyección, clientes en riesgo, bitácora de decisiones (memoria de Capital). (El campo para escribirle a Capital se quitó: Capital es solo voz.)
Falta:
1. **Publicar funciones y reglas** (`auto`, `autoAgenda`, `liveToken` y `firestore.rules`): necesita el código de Google.
   Sin eso la pantalla se ve pero el servidor no corre el vigía, la mañana ni el riesgo, y la bitácora no guarda.
2. **Activar los avisos** en el teléfono del director (Automatizaciones → «Recibir avisos en este equipo»), uno por país.
3. **Paraguay**: clientes en riesgo y comparación de ventas esperan la asistencia y la carga de ventas en el ERP (ya con aviso).
4. **Lo que todavía no ve**: gastos (los dos ERP), banco y asistencia de Paraguay, sueldos, Meta, Proverbios (reconectar el ERP).

## Hoja de ruta «como Smart Fit» (adaptada a Calistenia, nov 2026)
Hecho: **Tablero de sedes** (`dashboard/sedes.html`): cada sede medida igual (alumnos, ticket, ingreso por alumno, mezcla
de planes, visitas por alumno, molinete, crecimiento, año de apertura y punto de equilibrio Bs 700.000 del mes).

Sigue, en orden de impacto:
1. ✓ (tablero) **Margen por sede**: ya se cargan los costos por sede en el Tablero de sedes. Más adelante, tomarlos del S-ERP: cargar los costos de cada sede (alquiler, sueldos, servicios) como centro de costo en
   el S-ERP; con eso el tablero suma margen y punto de equilibrio por sede. Punto de equilibrio de Paraguay: Gs 55.000.000 por mes.
2. ✓ **Cancelación mensual**: en el Tablero de sedes (vencidos 30 días sin renovar ÷ activos + esos). Antes: alumnos que vencen y no renuevan en 30 días, por sede. Se puede calcular con
   `clientes_vencidos` + `historial_paquetes_cliente`; falta una consulta por mes en el MCP para no pedir cliente por cliente.
3. ✓ (venta online) **Venta online**: `/inscribite/` (Bolivia) y `/inscribite/?pais=paraguay`: el cliente deja sus datos, elige un paquete (los elegidos en Referidos nuevos → Cobro, a precio de lista), paga con el QR («Venta online» o el general en Cobros QR) y manda el comprobante; le llega a Atención al Cliente en «Para llamar» y «Pagos por confirmar». Falta el **cobro recurrente** (app-red-social + Servisofts): inscripción y pago desde el celular con QR del banco y
   reintento automático; necesita que el banco permita cobro recurrente (débito o QR programado). Ver `docs/pedidos-servisofts.md`.
4. ✗ **App del cliente — sección «Entrenar»**: descartada por el director (29/11/2026). Ya hay una app integrada; se borró la rama de prueba, la APK y el módulo «Contenido de la app». No volver a tocar app-red-social sin pedido.
   su código de referido. Base: repo `app-red-social`.
5. ✓ (revisión) **Seguridad de molinetes**: el tablero avisa si alguno tiene IP pública (hoy ninguno). Falta: revisar con el técnico que ningún molinete ni lector de huella tenga IP pública ni puerto
   abierto a internet, y activar doble factor (MFA) en el sistema y en el S-ERP. 6 de 11 sedes registran todo a mano:
   reparar o instalar molinetes en Berea, Santos Dumont, Equipetrol, Sur, Piraí y Guaracachi.
6. ✓ (sistema) **Franquicias**: `franquicias.html` con el modelo (USD 25.000 + 10 % regalías + 5,5 % back office), simulador, franquiciados, liquidación mensual y tablero del inversionista. Modelo con la parte 3 «El inmueble» (compra con banco + renta = mayor entre base y % de ingresos, formato McDonald's). Falta: manual de operación para el franquiciado; definir con Dirección los valores reales (rendimiento exigido, % de renta, tasa del banco por país) y, cuando haya un local comprado, cargar la renta por franquicia para que entre en la liquidación mensual (la fórmula `liquidacion(…, inm)` ya está). Antes: el mismo centro de mando por franquicia (un «país» más en `pais.js`), con el Tablero de
   sedes comparable desde el primer día y un manual de operación.
7. ✓ (datos) **Convenios corporativos tipo TotalPass**: el tablero muestra ventas, renovación y empresas que más compran. Falta: el reporte de convenios ya existe; armar la oferta para empresas y medir
   check-ins por convenio.

- Redes por país (29/11): pestaña «Instagram y WhatsApp» con accesos y recorrido; reglas por país (marketingDe) e índices pais+fecha en rs_conversacion y rs_comentario. Publicar reglas e índices ANTES de las pantallas.

## Entrenadores (30/11/2026)
- ✓ Etapa 1: «Plan de clases» (supervisores: biblioteca, plan semanal de 1 a 4 semanas para todas las sedes, cumplimiento, trabajador del mes por sucursal con arte historia/post/impreso, premios del mes) y «Mi entrenamiento» (entrenador: hoy, semana, Clase dada, premios, su arte, su foto). Bolivia y Paraguay.
- Falta: etapa 2 (puntaje mensual automático: alumnos por entrenador, renovaciones, calificación, comunidad; ranking por sucursal) y que el sistema proponga al trabajador del mes. Crear usuario del ERP a los entrenadores que no tienen.

## Camino a la meta (Comercial y Marketing, 29/11/2026)
- ✓ `meta.html`: meta del mes, ritmo, plan de ataque por palancas, día flojo y meta por sede. Bolivia y Paraguay.
- Falta: publicar la regla `com_meta` (necesita código de Google) para que Dirección/Administración guarden la meta; mientras tanto usa el punto de equilibrio.

## ManyChat (un ManyChat por país, 29/11/2026)
- ✓ Función `manychat` (datos de la marca, interesados → Referidos nuevos con código IG, casos → Por atender) y clave por país en Redes → Configuración → ManyChat.
- ✓ Publicadas la función y las reglas. WhatsApp agregado (campo «canal»): falta publicar esa versión de la función (código de Google).
- Falta: crear las cuentas de ManyChat (Pro), conectar Instagram y WhatsApp de cada país y pegar clave + enlaces en sus «Solicitudes externas». El WhatsApp de Bolivia hoy está conectado a MyChatBot: un número va en un solo proveedor.

## Cámaras de las sucursales (en curso)
Decidido: **opción A** (acceso directo a cada grabador Dahua desde la oficina, sin P2P).

Ya hecho:
- Pantalla **0 · Cámaras** del muro (`dashboard/camaras.js`, `camaras.css`): agrupa por sucursal según el nombre «Sucursal - Cámara», cuadrícula con todas las cámaras, gira sola (segundos configurables), anterior / pausar / siguiente.
- Configuración de la dirección del puente desde la misma pantalla (Dirección o Jefe de ATC) → `com_config/camaras`.
- Archivos del puente: `dashboard/kiosco/camaras/go2rtc.yaml` (ejemplo) e `iniciar-puente.bat`.

Falta (lo está gestionando el director):
1. IP pública **fija** de la oficina (proveedor de internet).
2. Técnico, en cada sucursal: usuario «centromando» solo vista en vivo, DDNS, puerto 554 (RTSP) redirigido, filtro IP solo con la IP de la oficina; cargar las cámaras en `C:\camaras\go2rtc.yaml` en la computadora de la oficina.
3. Computadora de la oficina (siempre prendida): go2rtc en `C:\camaras` + inicio automático; Tailscale con la cuenta de Capital Corp, MagicDNS y HTTPS activados, `tailscale serve --bg 1984`.
4. Tailscale en la computadora del muro y en el celular del director.
5. Muro → Cámaras → Configurar → pegar la dirección `https://….ts.net`.

Después:
6. **Arqueo de personas y alerta de asistencia**: identificar las cámaras de entrenamiento de cada sucursal; cada pocos minutos contar personas en esas cámaras (foto + conteo) y comparar con las entradas registradas en el ERP (molinete y manuales) de esa sucursal en la última hora; si hay más personas que registros, alerta con la foto (posible clase sin registrar). Mostrarlo en el muro.

- ✓ Snacks Bolivia: desde nov-2026 el ERP también registra los paquetes (tipo «PAQUETES DE CALISTENIA», clase servicio). La suma de snacks ahora toma solo productos de clase inventario (o tipos con «snack» en el nombre) y aparte los alquileres; los paquetes se marcan con 2 y no se suman (ya salen del sistema de Calistenia).

## Paraguay: mismo centro de mando que Bolivia, a su escala (en curso)
- «Quién está entrenando» (Hoja de ruta): en Paraguay muestra el aviso hasta que el ERP registre las entradas de los alumnos (molinete o manual) con su foto.
Decidido por el director: misma línea, mismos módulos, al nivel de Paraguay (1 sucursal). En Paraguay **sí** se registra asistencia en el ERP y **sí** va a tener Atención al Cliente.

Ya hecho:
- Ingresos de Paraguay (`accionistas-py/`) abre al instante: memoria local + compartida en Firestore (`py_ventas/AAAA-MM`, solo Dirección), y se pone al día cada 8 s.
- Logo de Capital Corp Holdings (`images/capital-corp-logo.png`, `capital-corp-simbolo.png`).

Falta (necesita revisar el ERP de Paraguay con mcp_serp, que estaba caído):
1. Ver en el ERP de Paraguay de dónde salen asistencia (molinete/manual), clientes y vencimientos.
2. Muro de Paraguay con el mismo diseño del muro de Bolivia: Resumen, Ventas (cierres semanales y mensuales), Ingresos por tipo (membresías, snacks, alquileres), Caja, Asistencia hoy, Asistencia 30 días (horas buenas y bajas), Retención, Ventas ATC, Cámaras.
3. Atención al Cliente de Paraguay con el mismo sistema (listas, Panel de la Jefa, incentivo con corte el 25), datos separados por país.
4. Portal de Paraguay con la misma estructura que Bolivia (Muro de N pantallas + Tus tableros + Manual).


- ERP: rol **«Atención al Cliente · CM»** con permiso `atencion` en /centro_mando (las 18 ATC) y rol **«Jefe de ATC · CM»** con `jefe_atc` (Eliana, José Miguel Parada, Rodrigo Dorado). Lo hace un administrador del ERP.
- Redes sociales: crear la app de Meta y cargar sus claves como secretos; publicar las funciones de redes (metaWebhook, rs*). TikTok: falta acceso a la documentación de su API.
- Servisofts: crear el permiso «mantenimiento» en la página /centro_mando del ERP (Bolivia y Paraguay) para la persona de mantenimiento. Mientras tanto cargan revisiones Supervisión y Administración.
- Paraguay: separar Atención al Cliente por país (listas de clientes del ERP de Paraguay); páginas /accionistas y /centro_mando en el ERP de Paraguay (Servisofts).
- Servisofts: clientes vencidos de más de 180 días en el MCP; bloquear en caja el paquete exclusivo de campaña.
- Comisiones 100 % en el servidor (sin depender del Panel abierto): necesita un usuario del ERP solo lectura de ventas, con su clave como secreto.
- Logo de Capital Corp y empresa «S&P» en la entrada del grupo.
- Mantener la alerta de gasto de Google (1 USD) y revisar el consumo de Claude y de la voz.

## Códigos de referido
- Publicado el 22/11: función erpLogin (sesión «ref» para cualquier usuario del ERP y permiso «accionistas») y reglas ref_* / py_ref_*.
- Crear en el ERP de Bolivia el paquete con descuento para referidos (ej. «PROMO REFERIDO»): la comisión se calcula sobre lo cobrado.
- Paraguay: el módulo y las colecciones py_ref_* están listos; falta que el ERP de Paraguay permita buscar clientes por cédula y ver el recibo de cada venta (hoy el cruce muestra el aviso).
- A futuro: % por nivel del trabajador (hoy: global y por paquete).

## Buzón de sugerencias
- Publicar `firestore.rules` para que la app pueda enviar y RRHH leer.
- App de clientes de Paraguay: cuando exista en el repositorio, sumar la misma pantalla enviando a `py_rh_sugerencia` (el buzón de Paraguay ya está listo).

- Roles del ERP (roles.html): confirmar con el primer ingreso real que llega la lista de roles (cm_roles/bolivia y cm_roles/paraguay). Si queda vacía, revisar la forma de la respuesta de `rol getAll` / `usuarioRol getAllByUsuarios` en functions/index.js (rolesDelERP).

## Cobros QR (para retomar)
- **Caja de Bolivia (app-administracion):** el botón «QR» ya está en `main` (PR #30). El workflow ya usa `ubuntu-22.04` (PR #31), pero falla al copiar al servidor de Servisofts: la clave SSH del secreto está mal y `servisofts.com:2222` no responde. Pedido 3 en `docs/pedidos-servisofts.md`.
- **Cargar el QR general** (y los de cada sucursal que cobre con otra cuenta) en `dashboard/cobros-qr.html`.
- **Pagos QR por verificar:** tablero que cruce los cobros por QR del día (número de transacción y monto) con los movimientos del banco y marque «Llegó / Por verificar»; Administración acepta a mano los dudosos. Falta revisar la forma de los datos con el MCP.
- **Servisofts:** pedidos en `docs/pedidos-servisofts.md`:
  1. QR en la venta del S-ERP.
  2. Un solo ingreso al MCP.

  El director ya habló con ellos.

## Un solo ingreso (en curso)
- Hoy el MCP de Calistenia (`calistenia.servisofts.com/mcp/authorize`) pide usuario y contraseña después del portal. Es de Servisofts (pedido 2 en `docs/pedidos-servisofts.md`).
- Alternativa propia: un puente en Firebase que lea el MCP con un usuario de Calistenia solo lectura, guardado como secreto, y entregue a cada persona solo lo de sus permisos. Así nadie vuelve a ingresar. Necesita que Dirección cree ese usuario y lo autorice una vez.

## Capital Corp · Vista general (holding.html)
- ✓ 30/12/2026: ya no queda en blanco. Antes esperaba a TODAS las empresas (una colgada tapaba al resto); ahora cada una se pinta al llegar, con tiempo límite, lo guardado se lee sin esperar a `snacksSync` y se avisa sesión vencida o conexión de Calistenia vencida (botón).
- Hecho: grupo en USD + una fila por empresa (Calistenia Bolivia, Calistenia Paraguay, S&P), solo para Dirección General (usuario del ERP), tipo de cambio editable (hold_cfg/general).
- Empresas: Calistenia Bolivia, Calistenia Paraguay, S&P Desarrolladora (ERP) y Pavelcorp (dic 2026, sin fuente: no está en el ERP).
- Falta: S&P Desarrolladora todavía no tiene ventas ni cajas en el ERP (la fila lo avisa). Pavelcorp: crear su empresa en el ERP o definir de dónde salen sus números, y su moneda (quedó en USD).
- Tipo de cambio (dic 2026): el servidor (`functions/cambio.js`, función `cambioDia`, 9:10, 14:10 y 20:10) guarda en `hold_tc/AAAA-MM` el cambio de cada día del BCB (oficial; referencial de venta hasta el 26/06/2026) y del BCP (referencial). Cada venta se convierte con el cambio de su día; sección «Tipo de cambio y su efecto» (crecimiento en moneda local, en dólares, efecto en plata, promedio y cierre de cada mes). Sucursales de Bolivia y de Paraguay.
- Publicado el 05/12: `cambioDia` y las reglas; el servidor de Google lee bien los dos bancos. Falta (tipo de cambio): Saldos (caja, bancos, deudas) valuados al cierre de mes y resultado por diferencia de cambio: hoy la vista solo tiene ingresos. Gastos y ganancia por empresa. Si el BCP bloquea al servidor (Cloudflare), sumar un respaldo marcado como no oficial.

## Rediseño «Sala de control» (dirección A, dic 2026) · `dashboard/sala.css` + `dashboard/sala.js`
- Hecho: portal (Bolivia y Paraguay) y vista del grupo: barra lateral de secciones, Resumen con 4 números y su comparación escrita, pendientes en filas con el rojo solo en lo urgente.
- Hecho (2.ª etapa): las fichas de números de todos los tableros y del muro con el mismo formato (sala.css en todas las páginas).
- Falta: revisar módulo por módulo títulos y textos largos para que lo primero que se lea sea la conclusión.

## Escuela de ventas (escuela.html, dic 2026)
- Hecho: manual de ventas por producto para ATC en Bolivia y Paraguay (método, 13 familias, objeciones, mensajes, práctica con nota, imprimir). Precios en vivo o la última lista guardada por la Jefa (`com_config/catalogo_ventas`, `py_com_config/catalogo_ventas`).
- Hecho (05/12): publicadas las reglas `com_escuela` / `py_com_escuela`. La nota de cada ATC se guarda al terminar la práctica y la pestaña «Equipo» la muestra a Jefe de ATC, Administración y Dirección.
- Hecho (05/12): bebidas, snacks, suplementos y ropa salen del inventario del ERP de cada país (Paraguay: tipo «Snacks y Bebidas»; Bolivia: Bebida, SNACK, Proteinas y Tienda).
- Hecho (05/12): la Jefa de ATC edita los textos del manual desde la pantalla (`com_config/escuela_textos`, `py_com_config/escuela_textos`; cada país los suyos). No se editan los títulos ni la práctica.
- Idea: sumar el producto estrella del mes, y que la Jefa pueda agregar casos a la práctica.

## Revisión del portal (dic 2026): qué se hizo y qué queda
- Hecho: «urgentes» del Resumen y del menú cuentan las cosas urgentes (no los renglones), así coincide con «Hoy». Cada pendiente de «Hoy» dice quién lo resuelve y hace cuánto espera el más viejo; en rojo si pasó su plazo (referidos 1 h; pagos, tareas urgentes y denuncias 24 h; decisiones 48 h; fallas y sugerencias 72 h). El número de «Hoy» del Resumen explica qué parte cambió (planes, snacks, alquileres) y cuántas ventas hubo.
- Falta: escalamiento automático cuando un pendiente pasa su plazo (aviso al jefe por push desde `functions/auto.js`).
- Hecho (06/12): Retención y Bajas de 30 días en el Resumen del portal (Bolivia: clientes activos y vencidos de Calistenia; Paraguay: último plan de cada cliente en `py_ventas`).
- Falta (retención): las bajas cuentan también pases de un día, semanales y becas que vencieron; separar «planes del mes o más» para un número más justo. En Paraguay `py_ventas` solo lo lee Dirección: los demás roles no ven esas dos fichas.
- Hecho (05/12): «Vista ejecutiva» (`ejecutiva.html`): Dirección General, Ingresos en vivo y Tablero de sedes como pestañas de una sola vista; en el portal queda una sola tarjeta. Las tres páginas siguen existiendo (enlaces viejos funcionan).
- Falta (Vista ejecutiva): el Semáforo de áreas no tiene datos de Paraguay (en Paraguay esa pestaña no aparece). Filtros comunes a las tres pestañas (período, sede).
- Falta decidir (Dirección): unir Marketing con Ventas en un flujo Adquisición → Cierre → Retención. Cambia lo que ve cada rol.
- Falta: muro «por excepción» (neutro cuando todo está bien, rojo solo lo que rompe su umbral): hay que definir el umbral de cada número.
- Falta dato: MRR (no hay cobro recurrente: todo plan es una venta manual), CAC (no está el gasto de publicidad por sede en el ERP) y LTV. Puntaje de salud por sede 0–100: hay que definir los pesos.

## Seis módulos maestros (dic 2026)
- Hecho (06/12): el portal agrupa todo en Pulso ejecutivo, Motor comercial, Retención y experiencia, Operaciones y sedes, Talento y desempeño, y Torre de control (el muro). Pulso ejecutivo suma la pestaña Puntos de equilibrio y el acceso a Capital Corp (USD). «Mis referidos» salió de la barra de arriba (vive en Motor comercial). Referidos sin asignar: plazo de 5 minutos.
- Falta (cada maestro como UNA pantalla con pestañas, como Pulso ejecutivo): Motor comercial (embudo único Lead → Contacto → Cierre), Retención, Operaciones, Talento. Hoy son grupos de tarjetas.
- Falta (Torre de control): muro por excepción (neutro y rojo solo al romper un umbral) y cámaras a pedido; definir umbrales.
- Falta dato o definición: MRR y cobro recurrente (no existe: cada plan es una venta manual), CAC (gasto de publicidad por sede), LTV, Score de salud 0–100 (pesos), bonos atados al score, selector hasta nivel Sede en Pulso ejecutivo.
- Falta: escalamiento automático al vencer un plazo; vistas por rol las decide Dirección en roles.html (ya filtra los maestros).

## Matriz de permisos y score con bono (dic 2026)
- Hecho (06/12): plantillas por rol en roles.html (Dirección, Supervisor, ATC / Ventas, Coach) según la matriz de privilegio mínimo. Candado de descargas: solo Dirección baja CSV / Excel (pais.js; es un freno en pantalla, no impide leer los datos a quien ya los ve). Escala del score con bono cargada (holding-logica `estadoScore`).
- Falta decidir (Dirección): los pilares del Score de salud y cuánto pesa cada uno. Sin eso no se calcula ni se paga bono.
- Falta: alcance por zona (supervisor = sus 4 sedes; ATC y coach = su sede). Hoy cada tablero filtra por sucursal a su manera; hace falta la tabla supervisor → sedes y aplicarla en todos.
- Niveles Lectura / Operar / Total: hechos para las secciones del CRM (fase 5). El resto de los módulos sigue con ver o no ver.
- Falta: en la plantilla Supervisor, Pulso ejecutivo queda bloqueado hasta que exista la vista «solo Score de mis sedes».
- Cero borrado: en Firestore el historial ya no se borra (reglas). Caja y bajas de alumnos viven en el ERP de Servisofts: el registro de correcciones depende de ellos.
- Bandeja HOY por rol: hoy filtra por permisos; falta «solo escalados» para Dirección y clases del día para el coach.

## Radar de bajas (dic 2026)
- Hecho (06/12): en ATC → Mis clientes, la lista «14 días sin venir» pasó a «Radar de bajas · 7 días o más»: amarillo 7–9 (WhatsApp), naranja 10–13 (llamar, plazo 24 h), rojo 14+ (supervisor). Rojo primero. Mensaje sugerido del día 7 y guiones de los tres niveles a la vista. El motivo ya era obligatorio al cerrar un «no renueva». Si el alumno vuelve al molinete sale solo de la lista.
- Falta: envío automático del WhatsApp del día 7 (hoy lo manda la ATC con un toque). Necesita un número de WhatsApp Business conectado (ManyChat / MyChatBot) y decidir el horario; ahí va también el «no repetir en 21 días» y los botones de respuesta.
- Falta dato del ERP: fecha de alta del alumno (para el umbral de 5 días de los nuevos), cuentas congeladas o en pausa médica, y promedio de visitas por alumno (caída del 50 %). El MCP hoy da solo días sin venir.
- Falta: tarea con reloj de 24 h en la Bandeja HOY y subida automática al supervisor (necesita la tabla supervisor → sedes); aviso al coach; puntos «Rescatado» para el pilar de Retención del score.
- Cobro recurrente: no existe (cada plan es una venta manual), así que «falla el primer cobro» no aplica todavía.
- Paraguay: el radar quedó igual, pero el ERP de Paraguay todavía no entrega asistencias; muestra el aviso y se llena solo cuando lleguen.

## Ingresos en vivo (dic 2026)
- Hecho (06/12): «Mes a mes» ya no queda cargando (pedía 26 veces los nombres de sucursal al ERP; ahora una, con tope de 8 s, y muestra el error si falla). Comparador «el mes anterior» (por defecto cuando no hay año previo, como Paraguay). La tarjeta «Total desde el inicio» pasó a «Bajas del mes» (el total quedó en la línea de fecha). Tabla «Altas y bajas por mes». La semana muestra el monto sin alquileres. Una categoría que pesa menos del 1 % (snacks en Paraguay) se suma a «Otros».
- Falta (Bolivia): altas nuevas por mes; el sistema de Calistenia no las entrega. Bolivia muestra bajas de 30 días (incluye pases del día).
- Falta: % de cobro automático (no existe cobro recurrente).
- Ojo: altas y bajas de Paraguay salen de las ventas del ERP con cliente y días de plan; una venta sin esos datos no cuenta.

## Costo por sede desde la planilla de punto de equilibrio (dic 2026)
- Hecho (06/12): el Tablero de sedes (y Pulso ejecutivo → Sedes) lee solo los egresos por sucursal de la planilla «Punto de equilibrio» cada vez que Dirección o Administración lo abren, y con eso calcula margen y alumnos de equilibrio. Lo leído queda en (py_)sede_costo/planilla para Contabilidad y Accionistas. Donde la planilla trae la sede, manda la planilla; si no, lo cargado a mano.
- Formatos que entiende: una columna por sede (toma «Total egresos / gastos / costos», o suma las filas de gasto) o una fila por sede con columna de egresos. No entiende todavía: un mes por columna con las sedes en bloques, ni una pestaña por sede.
- Falta verificar con la planilla real (no se pudo abrir desde acá: el enlace está en la base y es solo de Dirección/Administración). Si alguna sede no aparece, el tablero dice cuál.
- Falta: llevar el mismo costo a Ingresos en vivo (resultado por sucursal) y al Score de salud.

## Costo por sede · lector de la planilla P.E. por pestañas (dic 2026)
- Hecho (06/12): el Tablero de sedes lee la planilla «P.E.» de Administración pestaña por pestaña (1.Alquileres, 2.Servicios Basicos, 3.Planilla Sueldo, 4 y 5 Proveedores, 6.Dieta, 7.Créditos, 8.Préstamos) y toma el mes en curso. Alquiler y servicios van a su sucursal; oficina, planillas por área, proveedores, dietas y créditos se reparten en partes iguales entre las sedes. Verificado contra la planilla real de Bolivia: la suma coincide con el total de «Mancomunado» del mes.
- Ojo: la planilla muestra lo pendiente de pago (lo pagado pasa a 0). El tablero guarda lo más alto leído en el mes por renglón; botón «Volver a leer la planilla de cero» para corregir un error de tipeo.
- Para acomodar en la planilla (pedir a Administración): planilla de Entrenadores, ATC y Limpieza por sucursal (hoy es un solo renglón por área); sucursal de cada proveedor fijo o temporal cuando corresponda a una sola sede; llenar 7.Créditos y 8.Préstamos (vacías); Cusis sin alquiler.
- Los archivos de detalle (un proveedor por pestaña) son privados: el tablero no los puede leer; alcanza con el archivo principal.
- Falta: reparto por ingresos o por alumnos en vez de partes iguales (si Dirección lo prefiere); Paraguay necesita su planilla con las mismas pestañas; reemplazar todo cuando el ERP entregue los costos reales.

## Costo real por sede (Historial) y resultado por sucursal en Ingresos en vivo (dic 2026)
- Hecho (06/12): Ingresos en vivo muestra «Resultado por sucursal · mes en curso» (ingresos del mes a hoy contra el costo del mes de la planilla). Bolivia y Paraguay.
- Hecho: el Tablero de sedes ya no tiene carga manual de costos; el costo sale solo de la planilla.
- Hecho: el lector busca el costo real en la pestaña «Historial» de la planilla de detalle de cada rubro (ahí figura lo ya pagado, p. ej. el alquiler de Cusis). Si no la puede leer, usa lo pendiente y avisa de qué rubros.
- Falta (Administración): compartir las planillas de detalle (Alquileres, Servicios, Proveedores Fijos, Proveedores Temporales, Dieta) como «Cualquier persona con el enlace · Lector». Hoy son privadas y el tablero no las puede leer.
- Falta: Paraguay necesita su planilla P.E. con las mismas pestañas; hasta entonces el resultado por sucursal muestra el aviso.

## Capital Corp · vista general: cuatro ajustes (dic 2026)
- Hecho (06/12): alerta de precios cuando una moneda pierde más de 10 % contra el dólar (30 días o contra el promedio del primer mes mostrado). Falta: que llegue también al teléfono (push desde `functions/cambio.js`).
- Hecho: columnas «Costo del mes» y «Margen a hoy» por sucursal cuando hay planilla de costos (Bolivia). Paraguay las muestra cuando tenga su planilla. Falta: Score de salud (pilares y pesos sin definir).
- Hecho: renovaciones sin aprobación manual. La pantalla de Automatizaciones manda sola la cola cuando el envío automático está encendido en Redes. El envío desde el servidor (07:30, sin que nadie abra nada) quedó desplegado el 06/12 (`autoAgenda` y `auto`).
- Falta confirmar: que ManyChat tenga la clave y un mensaje aprobado cargados en Redes para cada país, y el envío automático encendido.
- Hecho: cabecera con MRR en USD (aprox.: membresías cobradas en 30 días; un plan de varios meses cuenta entero el mes que se cobra) en lugar del ticket promedio; proyección corregida por calendario (peso de cada día de la semana). Falta: MRR exacto prorrateando planes de varios meses.

## Muro de récords · pantalla de cada sucursal (dic 2026)
- Hecho (06/12): `records.html?sede=<key>` para la tele de la sucursal: los más constantes del mes, campeones del mes pasado y del año, con foto (frecuencia_asistencia por sucursal). Bolivia. Paraguay muestra el aviso: el ERP no registra entradas.
- Falta decidir (Dirección): récords de marcas (dominadas, muscle ups, fondos, plancha…): cuáles ejercicios, categorías (hombres/mujeres, niveles) y quién los carga (entrenadores). El sistema no guarda marcas: hay que crear la carga y publicar reglas de Firestore.
- Falta decidir: si los alumnos deben autorizar aparecer con nombre y foto en la pantalla.
- Falta probar en una tele real con el usuario de una ATC (permiso del módulo de asistencia en el ERP).

## Muro de récords · marcas cargadas por el entrenador (dic 2026)
- Hecho (06/12): «Mi entrenamiento → Récords de alumnos» (celular): alumno, categoría, ejercicio, marca, sucursal. El muro muestra una pantalla por ejercicio con top 5 hombres y top 5 mujeres. Bolivia y Paraguay (colecciones `rec_marca` / `py_rec_marca`).
- Hecho (06/12): reglas de Firestore publicadas (`rec_marca` / `py_rec_marca`). Falta que un entrenador cargue la primera marca real para confirmar.
- Ejercicios y categorías puestos por defecto (dominadas, fondos, flexiones, muscle ups, plancha, parada de manos, L-sit; hombres/mujeres): Dirección puede cambiarlos.
- Falta: buscar al alumno en el sistema al cargar (hoy se escribe el nombre) para mostrar su foto y evitar nombres duplicados; lista de sucursales de Paraguay para el desplegable; autorización del alumno para aparecer.

## Muro de récords · foto en las marcas (dic 2026)
- Hecho (06/12): cada marca sale con la foto del alumno (se busca por nombre entre los clientes vigentes de la sucursal; sin coincidencia única, la inicial). Bolivia.
- Paraguay: sin foto (el ERP de Paraguay no tiene de dónde leerla todavía); sale la inicial.
- Falta: alumnos con paquete vencido o vendido en otra sucursal no se encuentran → sin foto. Mejor a futuro: que el entrenador elija al alumno de una lista al cargar.

## Muro de récords · el entrenador elige al alumno de una lista (dic 2026)
- Hecho (06/12): al cargar una marca el entrenador elige sucursal y busca al alumno en la lista de clientes vigentes de esa sucursal (`rec_alumnos/<sucursal>`, la publica el Muro de récords una vez por día al abrirse en la tele). La marca guarda la key → foto segura. Si no está, se escribe a mano (sin foto).
- Paraguay: sin lista (el ERP no la entrega todavía); el entrenador escribe el nombre.
- Ojo: la lista de una sucursal aparece recién cuando alguien abre el muro de esa sucursal.
- Hecho (08/12): Tablero de sedes, «Costos mensuales por sede»: clic en la sede abre el detalle por renglón (alquiler, agua, luz, internet, común). Si la planilla trae el alquiler vacío, avisa «sin alquiler» y deja anotarlo a mano (`(py_)sede_costo/general`); también recuerda el último alquiler leído. Pendiente de Administración: cargar en la planilla el alquiler de las sedes que figuran vacías, o compartir las planillas de detalle (pestaña Historial) como lector.
- Hecho (08/12): Franquicias → pestaña «Vender una sede»: escenario a 12 meses de vender una sede propia como franquicia (consolidado arriba, préstamos de la planilla «Crowdfunding» abajo, se marcan los que se pagan con la venta). Guarda en `(py_)fr_franquicia/_escenario`. Falta: validar con la planilla real de préstamos que se lea bien (probado con datos de ejemplo del mismo formato); los sueldos de la sede hoy se cargan a mano en «Otros costos» hasta que exista el resumen de sueldos por sucursal.
- Pendiente (pausado por Dirección el 08/12): armar «Sueldos 2026 · Resumen» (Historial por sucursal y área) a partir de las planillas mensuales de la carpeta «4.Planilla de Sueldo», y ajustar la lectura del Tablero de sedes.
- Hecho (08/12): «Vender una sede» → sección 5 «Cómo le queda al franquiciado»: payback, margen, ROI por año, TIR y VAN, estado proyectado a 12 meses y año por año. Igual en Bolivia y Paraguay. Supuestos: ingresos y costos parejos, sin valor de reventa ni impuestos.
- Hecho (08/12): «Pagos y compromisos» (Contabilidad, Administración y Puntos de equilibrio → Cuentas por pagar; Bolivia y Paraguay): lista por día, semana y calendario, avisos al teléfono (cm_push_pagos) y registro de pagos que se anota en la planilla de Google Sheets (funciones `pagos` y `pagosAviso`, lógica en `functions/pagos-logica.js`).
  - Falta para prenderlo: publicar las funciones `pagos` y `pagosAviso` y las reglas nuevas (pago_compromiso, pago_registro, cm_push_pagos); habilitar la API de Google Sheets en el proyecto; compartir cada archivo de detalle como Editor con la cuenta del servidor.
  - Préstamos (crowdfunding): es un Excel (.xlsx) que calcula todo con fórmulas y no tiene dónde anotar pagos; hoy solo se lee y sus pagos quedan en el historial. Decidir con Dirección: pasarlo a Hoja de Google con una hoja «Historial de pagos».
  - Supuesto a confirmar con Administración: servicios con «fecha de corte» vencen ese día del mes siguiente al consumo.
  - Paraguay: funciona igual cuando enlacen su planilla de punto de equilibrio con el mismo formato de archivos de detalle.
- Hecho (08/12): la pestaña «3.Planilla Sueldo» ahora trae cinco enlaces. El servidor de pagos toma como fuente el archivo del IMPORTRANGE (una hoja por área, cuadro con «Saldo» y hasta 11 fechas de pago) y revisa los enlaces por área; el Tablero de sedes busca el Historial en todos los enlaces. Bolivia y Paraguay.
- Falta (Administración): compartir los archivos de sueldos. El resumen («Planilla Sueldo Gestion 2026») y los cuatro por área (Oficina, Atc, Entrenadores, Limpieza) no abren con el enlace; los cuatro por área tampoco están compartidos con Dirección. Además el «Link de Detalle» de esa pestaña apunta al archivo de Proveedores Fijos: debería apuntar al resumen de sueldos.
- Hecho (09/12): sueldos por sucursal. El lector toma cada «Link Atc / Entrenadores / Limpieza / Oficina» de la pestaña «3.Planilla Sueldo», lee su índice (pestaña «Historial»: mes, ID del archivo, hoja y columnas) y suma el neto por sucursal del archivo del mes (o, si el mes aún no está, reparte el total del P.E. con la proporción del último mes). Solo se guardan montos por sucursal. Bolivia y Paraguay usan el mismo lector.
- Falta (Administración): el índice de Oficina ya abre con el enlace; los de Atc, Entrenadores y Limpieza (y los archivos mensuales de cada uno) hay que compartirlos como «Cualquier persona con el enlace · Lector». Hasta entonces el tablero avisa y reparte esas áreas en partes iguales. Además faltan los archivos de noviembre y diciembre en los índices.
- Hecho (09/12): velocidad. Con un tablero abierto se pedían al sistema de Calistenia tres reportes de ventas cada 8 segundos (uno del año entero), aunque el anterior no hubiera vuelto. Ahora: cada 8 s solo el día; el mes, si entró una venta o pasó un minuto; el año, solo si cambiaron los snacks. Como mucho 6 consultas a la vez, las repetidas salen una sola vez y las listas que no cambian (clientes activos, ocupación, frecuencia, períodos cerrados) se guardan unos minutos. Logo del portal: de 460 KB a 9 KB.
- Falta: el muro (pantallas) sigue refrescando todo cada 8 segundos por regla de Dirección; si el servidor de Calistenia sigue lento, es lo siguiente a revisar.

## Hybrid Bolivia: empresa nueva en el centro de mando (pedido del 09/12, en espera)
Pedido del director: crear la empresa Hybrid, conectarla al ERP y que tenga los mismos módulos que Calistenia.
Es un gimnasio en Bolivia (Bs) que funciona igual que Calistenia y **todavía no abrió**.

**Hecho**
- Tarjeta «Hybrid Bolivia · En preparación» en el portal (`dashboard/index.html`, `#cc-hybrid`, deshabilitada).
- Se ubicó la empresa en el ERP S-ERP: «Hybrid Bolivia», key `4ea79b6d-638b-4855-ba60-9e176d38d548`, creada en septiembre de 2025.
- Estado al 09/12: 2 sucursales llamadas «Casa Matriz» (repetidas), 7 usuarios, un solo rol («Administrador»), sin productos, sin formas de pago, sin movimientos de caja en 2026 y sin la página `/centro_mando`.
- Se le dio al director el prompt para cargar la empresa en el ERP desde otra sesión.

**En espera (lo destraba el director)**
1. Que el conector de S-ERP incluya Hybrid Bolivia (el director pidió esa integración). La conexión del 01/12 tiene cuatro empresas y Hybrid no entró: no se puede escribir en ella.
2. Datos a cargar: sucursales reales, paquetes con duración y precio, formas de pago, quién va en cada rol, snacks si aplica.
3. Definir dónde van clientes, asistencia y molinetes: en el ERP (como Paraguay) o en el sistema de gimnasios de Calistenia (como Bolivia). De eso depende dónde van los paquetes.
4. Ingreso de Google del director para desplegar funciones y reglas (el mismo que falta para «Pagos y compromisos»).

**Cuando vuelva el director con la integración, seguir en este orden**
1. Verificar con `serp_sesion` que Hybrid aparece y que se puede escribir. Cargar en el ERP, con vista previa y OK del director: sucursales, roles y permisos copiados de Calistenia Bolivia (incluida `/centro_mando`), formas de pago, tipos de producto con sus cuentas, paquetes y plan de cuentas. Solo configuración: nunca copiar clientes, ventas ni saldos.
2. Portal: habilitar la tarjeta de Hybrid con el mismo ingreso por usuario del ERP y los permisos de `/centro_mando` de Hybrid (`erpLogin` y `cmRenovar` tienen que leer una tercera empresa).
3. Datos separados: colecciones propias de Hybrid en Firestore y sus reglas. Nunca mezclar con Calistenia.
4. Módulos: los mismos de `modulos.js`, leyendo del ERP de Hybrid. Primero los que salen directo del ERP (ingresos en vivo, ventas, cajas, sedes, puntos de equilibrio, pagos); después clientes y asistencia según el punto 3 de arriba. Sin datos, cada módulo muestra el aviso, como Paraguay al principio.
5. `roles.html` y el checklist de módulos tienen que incluir a Hybrid sin configurar dos veces.
6. Manual y pruebas.

**Tamaño del trabajo:** hoy la distinción «Bolivia o Paraguay» está escrita en unos 125 archivos (`pais.js`, prefijo `py_`, `tableros_py`, funciones). Hybrid obliga a sumar la empresa como una dimensión más, no a copiar una carpeta.

## Conector S-ERP ampliado (09/12, noche): estado de las empresas nuevas
El director avisó que el conector ya está. Verificado con `serp_sesion`: 6 empresas con escritura (Calistenia Bolivia, Calistenia Paraguay, TEST, S&P, Proverbios EAS y Hybrid Bolivia). **Pavelcorp SRL no entró.**
- Las tres nuevas ya tienen la página `/centro_mando` con los mismos permisos que Calistenia (direccion, administracion, contabilidad, etc.).
- Hybrid Bolivia: sin moneda base, sin plan de cuentas, sin tipos de producto ni productos, dos sucursales «Casa Matriz» repetidas.
- Proverbios EAS: plan de cuentas cargado (304 cuentas), sin productos, dos «Casa Matriz» repetidas, zona horaria de Bolivia (es de Paraguay).
- S&P: un producto («Local #1», alquiler), una «Casa Matriz», zona horaria de Bolivia (es de Paraguay).
- Con el OK del director (09/12) se cargó por el conector: zona horaria America/Asuncion en Proverbios EAS y S&P; en Hybrid Bolivia, moneda base Boliviano y dólar referencial (6,96).
- **Plan de cuentas de Hybrid: cargado (09/12).** Se crearon 361 cuentas una por una (`conta_cuenta_crear`), con la estructura de Calistenia Bolivia pero sin datos propios de Calistenia (bancos, socios, préstamos, cajas de sedes). Incluye snack. Banco MN genérico en 1.1.01.02.001. Faltan: los bancos de Hybrid (nombre y moneda), las cajas de cada sede, las cuentas en moneda extranjera (hace falta la clave de la moneda) y asignar cuentas a formas de pago y tipos de producto.
- Dólar referencial mal cargado en Paraguay: Proverbios tiene 7 y S&P tiene 1 guaraní por dólar. Falta el valor que quiere el director.
- Siguen faltando los datos de Hybrid (sucursales reales, paquetes y precios, formas de pago, roles), dar de baja la «Casa Matriz» repetida en Hybrid y Proverbios, y Pavelcorp SRL en el conector. Logos: ya cargados (PR #273).

## Pavel Corp: departamentos con compromiso de compra (pedido del 31/12/2026)
Hecho (Bolivia y Paraguay): `dashboard/deptos.html?e=pavel-bo|pavel-py`, lógica en `deptos-logica.js` (copia exacta en `functions/`), servidor `functions/deptos-buscador.js` dentro de `inmueblesDia` e `inmueblesOrden`
(sin funciones nuevas). Avisos en `inb_estado/deptos*` (Bolivia `inb_bo_estado`), operaciones y supuestos en `inm/<empresa>/propiedad` con `etapa` (sin reglas nuevas). Pruebas en `pruebas/deptos.test.js`.
- Falta confirmar: cuánto presta un banco a la empresa para comprar un departamento, tasa y plazo (en los dos países); impuestos reales de alquilar en Airbnb; expensas; costo de amoblar.
- Falta: modelo de contrato revisado por un abogado de cada país.
- El precio por noche y la ocupación son promedios publicados: cuando haya un departamento propio en Airbnb, reemplazarlos por los reales.

## S&P (SIP): Buscador de inmuebles (pedido del 25/12)
Hecho:
- SIP y S&P Desarrolladora son la misma empresa (`sp-py`); el buscador se abre desde su tablero: `dashboard/buscador-inmuebles.html` (lógica en `buscador-logica.js`, copia exacta en `functions/`; pruebas en
  `pruebas/buscador-inmuebles.test.js`). Servidor: `functions/inmuebles-buscador.js` (`inmueblesDia`, `inmueblesOrden`). Datos en `inb_*`, solo Dirección General.
- Fuentes automáticas: Clasipar y **UbicaProp** (desde el 26/12/2026: robots.txt abierto y condiciones sin prohibición; se leen a la vez y se reparten el tope de la corrida; las ventas de UbicaProp siguen donde quedaron, `inb_estado/marca`).
  Facebook cierra todo el sitio en robots.txt. Términos revisados el 25/12/2026: InfoCasas y RE/MAX prohíben la lectura automática; MercadoLibre responde 403;
  Century 21 cierra `/busqueda` en robots.txt; Properati no tiene sitio en Paraguay. No se saltean: esos avisos se cargan a mano.
- Las novedades van solo al panel. Con «Sí va» se arma la propuesta; por correo la manda `inmueblesOrden` (secreto `INM_CORREO_CLAVE`), por WhatsApp con link.
- Ubicación: punto GPS + OpenStreetMap; lo rural o sin tráfico no se muestra.
- **Bolivia** (pedido del 25/12): `sp-bo` en el tablero y `buscador-inmuebles.html?p=bo`; datos en `inb_bo_*`, pedidos en `inb_orden` con `pais`. Fuente automática: RE/MAX Bolivia (robots.txt abierto, sin condiciones publicadas; revisado el 25/12/2026).
- **Dos módulos** (pedido del 26/12): `modulo(aviso)` separa plazas (menos de 10.000 m²) y urbanización (`&m=urb`, 1 ha o más). Mismas colecciones; reglas en `inb_cfg/reglas.urb`; precios por zona en `inb_estado/mercado`
  (salen de los avisos leídos, 60 días). Leyes en `urbanizacion-leyes.js`; lo que entra en la cuenta, en `PAISES.<país>.urb`. La urbanización tiene lecturas aparte (`urb.lecturas`).
- **Sitios que no se pueden leer**: se pega el texto del aviso y `leerPegado` completa los datos. No se saltea ningún bloqueo.
- **Otro país**: sumarlo en `PAISES` de `buscador-logica.js`, darle una fuente permitida en `FUENTES` del servidor y habilitar sus colecciones en las reglas.
- ✓ Ciudad equivocada (26/12): si el aviso dice otra ciudad que la del portal, queda en SIN DATOS y no entra en los precios de la zona (`otraCiudad` en `buscador-logica.js`).
  Hacen falta zonas, moneda y tipo de cambio, impuestos, renta, costo de obra y revisión legal del modelo de opción.
Falta (del director):
- Urbanización: cotización real de la obra por m² en cada país, ritmo de venta real, abogado y contador por país, y las normas de Warnes, Cotoca, La Guardia, Porongo, Montero, El Torno y Portachuelo.
- Aprobar las cartas para pedir permiso de lectura a InfoCasas, RE/MAX Paraguay, Century 21 y MercadoLibre.
- S&P Bolivia: crear la empresa en el ERP (el conector no puede), confirmar razón social y NIT; después, poner su key en `inmuebles-logica.js` y sumarla a la vista del grupo.
- S&P Bolivia: renta, costo de obra, prima y crédito reales (arrancan con los de Paraguay) y revisión legal del modelo de opción.
- Cargar las rentas reales por zona y el costo de remodelación de los locales que interesen.
- Si quiere InfoCasas o RE/MAX automáticos: pedirles permiso por escrito.
- Otros portales de Paraguay que se podrían sumar (26/12): TuCasaPy (robots.txt abierto en sus listas; 45 locales y 14 terrenos en alquiler) y NIP (una inmobiliaria, pocos avisos).

## Inmobiliarias: Pavel Corp (Bolivia y Paraguay) y S&P (Paraguay) (pedido del 09/12)
Hecho:
- Tablero `dashboard/inmuebles.html?e=pavel-bo|pavel-py|sp-py` (lógica en `inmuebles-logica.js`, pruebas en `pruebas/inmuebles.test.js`):
  Resumen, Inmuebles / Plazas y locales, Contratos, Cobranza y Vencimientos. Tarjetas en el portal (`#cc-pavel`, `#cc-sp`), solo Dirección General.
- Reglas `inm/{empresa}/{propiedad|unidad|contrato|cobro}` escritas en `firestore.rules`.
- Las tres empresas existen en el ERP S-ERP (Pavelcorp SRL, Proverbios EAS, S&P) pero están vacías: un solo rol, sin movimientos de caja en 2026 y sin página /centro_mando.
Falta:
- **Publicar las reglas de Firestore** (necesita el ingreso temporal de Google del director). Hasta entonces la pantalla se recorre pero no guarda.
- Logos: el director los mandó por chat como imagen, no llegaron como archivo. Cuando lleguen (archivo adjunto o Drive), ponerlos en las tarjetas y en el encabezado. Lo mismo el de Hybrid.
- Que el conector S-ERP incluya Pavelcorp, Proverbios y (ya está) S&P para cargarles configuración; crear en cada una la página /centro_mando y sus roles, y recién ahí abrir el acceso por rol en vez de solo Dirección General.
- Cuando las empresas registren cobros en la caja del ERP: mostrar la caja en vivo al lado de la cobranza y sumar Pavel Corp a la vista general del grupo (S&P ya está).
- Siguientes módulos posibles: gastos y mantenimiento por inmueble, expensas de las plazas, documentos del contrato, aviso por WhatsApp al inquilino atrasado.

- Hecho (09/12): las pantallas (tele) se actualizan solas: cada 5 minutos miran la versión vigente y se recargan si cambió. Caso Aylin (foto y «Funcionario»): el servidor y la foto (JPEG de 51 KB) están bien; la tele estaba con una versión vieja guardada. Se arregla al tocar «Recargar» en Pantallas o a las 04:00; de ahora en más, solo.
- Hecho (09/12): lector de molinetes sin hueco entre minuto y minuto: dos vueltas se solapan unos segundos y una transacción evita escribir dos veces el mismo paso. Función publicada. Medido: del paso en el ERP a la base ≈ 1 s.
- Hecho (09/12): el lector de molinetes pregunta cada 0,3 s (antes 2 s). Función publicada.
- Hecho (09/12): Entrenadores se divide por sucursal con la hoja «Mancomunado» (o su resumen «Hoja 1») del archivo del mes. Falta que el índice de Entrenadores esté compartido como Lector.
- Hecho (09/12): las listas de sucursales (Calificación de entrenadores y demás) ahora traen las sedes reales del ERP (sin tiendas ni sedes dadas de baja), con el nombre bien escrito. Antes salían solo las dos de la configuración.
- Hecho (09/12): Mantenimiento «Guardar y enviar»: avisa si la conexión está lenta (6 s y 25 s) y pide no recargar; ya no espera la recarga de datos para confirmar. Bolivia y Paraguay igual (mismo módulo). Si el error persiste en una sucursal, revisar su señal y que el usuario tenga permiso de Mantenimiento/Supervisión en /centro_mando.
- Hecho (09/12): arreglo de «TVs apagadas estando prendidas»: la pantalla (v10) mandaba un dato extra en su latido y las reglas lo rechazaban, entonces el panel creía que estaban apagadas. v11 vuelve al latido permitido; las teles se recargan solas en ≤5 min. Bolivia y Paraguay.
- Hecho (09/12): Calificación de entrenadores: los avisos de «falta calificar…» ahora te llevan a verlos (antes quedaban arriba, fuera de pantalla, y parecía que no dejaba guardar), y muestra «Guardando…» con aviso de conexión lenta. Pendiente a decidir: opción «clase sin alumnos» que no cuente en el promedio. Bolivia y Paraguay.
- Hecho (09/12): Calificación de entrenadores: opción «Clase sin alumnos / no se pudo evaluar» (no cuenta en promedios ni ranking). Se guarda con promedio 1 y marca sin_alumnos porque las reglas piden promedio ≥ 1.
- Hecho (09/12): pantalla (TV) v12: no se desenlaza por un «no existe» suelto (verifica 3 veces con el servidor, cada 20 s) y se recarga sola si acumula errores o queda sin datos (máx. 1 vez cada 10 min). Bolivia y Paraguay.
- Hecho (09/12): pantalla v13: el recuadro del molinete se quita siempre (reloj armado antes de dibujar + barrido cada 1 s que borra todo recuadro de más de 12 s). Caso: la persona se quedó fija en la tele. Bolivia.
- Hecho (09/12): Sueldos por sucursal: el Tablero de sedes lee primero la pestaña «Resumen» del detalle de cada área (Atc, Entrenadores: mes por mes y una columna por sucursal; Oficina: total común). Si el área no la tiene, sigue con el Historial. Falta: Limpieza (su «Hoja 1» está vacía) y noviembre/diciembre de Oficina. Bolivia y Paraguay (mismo lector).
- Hecho (09/12): Tablero de sedes: el aviso «Sueldos: dato en corrección» ya no sale cuando Atc/Entrenadores se reparten por sucursal con el Resumen. Sigue como común Oficina (central) y Limpieza (archivo vacío).
- Hecho (09/12): Muro de récords: las marcas de la sucursal esperan hasta 8 s a que la sesión esté lista y, si no se pueden leer o no hay marcas de esa sucursal, el pie de la pantalla lo dice (antes fallaba en silencio y solo salía la constancia). Bolivia y Paraguay.
- Hecho (09/12): Muro de récords: «Tu usuario no tiene sucursales para mostrar» — el lector no entendía la respuesta del sistema cuando venía como lista; ahora la entiende y, si no trae sedes, usa la lista del centro de mando. Bolivia y Paraguay.
- Hecho (09/12): reglas publicadas: las marcas (rec_marca / py_rec_marca) se leen sin sesión para la tele del muro; escribir sigue pidiendo sesión del ERP. La constancia del muro sí necesita sesión.
- Hecho (09/12): el «Muro de récords» es un tipo de contenido más de las listas de Pantallas (Listas → Agregar → «Muro de récords»): muestra las marcas de la sucursal de la pantalla, un ejercicio por vez, y se salta solo si la sucursal no tiene marcas. Estilos compartidos en `records-muro.css`. La constancia se agregó después (ver abajo). Bolivia y Paraguay.
- Hecho (09/12): el «Muro de récords» ya no es una tarjeta aparte del portal: es una pestaña dentro de Pantallas (`records.html?embed=1` incrustado). Quien solo tenía permisos de ATC/Supervisión y no ve Pantallas (Marketing · Dirección) entra por el link directo `records.html`. Bolivia y Paraguay igual.
- Hecho (09/12): la constancia (más constantes del mes, campeones del mes pasado, más constantes del año) también pasa en la tele dentro del contenido «Muro de récords», antes de las marcas. La prepara el servidor (`constanciaTv`, cada 30 min, solo lectura) en `tv_constancia/<sucursal del molinete>` y la tele la lee sin sesión. Pide que la pantalla tenga elegido su molinete («acceso_sucursal»). Bolivia: sí. Paraguay: solo marcas (su ERP no registra entradas).
- **Falta publicar** reglas (`tv_constancia`) y desplegar la función `constanciaTv` (requiere ingreso de Google del director); hasta entonces la tele muestra solo las marcas.
- Hecho (09/12): el portal abre más rápido: el «Resumen» (hoy, mes, proyección, retención) muestra al instante lo último guardado de hoy y se actualiza solo cuando llegan los datos frescos; ya no espera hasta 8 s la sincronización de snacks y la espera de la sesión pasó de 1,5 s a 0,4 s. Bolivia y Paraguay igual. Falta medir en uso real; si sigue lento, el paso siguiente es guardar también la lista de «Pendientes».
- Hecho (09/12): «Mandar ahora» con el Muro de récords ya no muestra «No se pudo mostrar el contenido» en la tele cuando la sucursal todavía no tiene marcas ni constancia: muestra el muro vacío. Si la pantalla no tiene molinete elegido, no hay constancia (solo marcas). Bolivia y Paraguay igual.
- Hecho (09/12): pestaña «Muro de récords» de Pantallas: el marco tiene alto fijo (antes crecía sin parar al elegir sucursal y sacaba del módulo). Bolivia y Paraguay igual.
- Hecho (09/12): cada pantalla sabe SOLA en qué sucursal está: nombre y molinete van de a par. Al abrir Pantallas se completa lo que falte (sucursal por molinete o molinete por nombre), al elegir molinete se pone la sucursal, y al enlazar una pantalla la sucursal se elige de la lista del ERP. El Muro de récords (en una lista o con «Mandar ahora») muestra siempre los datos de la sucursal de esa tele. Paraguay: la sucursal se escribe a mano (marcas por nombre).
- Hecho (10/12): corregido el error que impedía que el Muro de récords apareciera en la tele (la lectura de la constancia usaba una variable que no existe en la pantalla). Probado con una simulación: sale el muro con la constancia de la sucursal. Bolivia y Paraguay igual.
- Hecho (10/12): la tele ya no se queda en «Conectando la pantalla…» si el contenido falla: muestra el motivo y reintenta sola. Las teles se recargan solas en hasta 5 minutos al publicarse una versión nueva.
- Hecho (10/12): Capital Corp (holding) tiene un «Mapa del grupo» con un chinche por lugar y color por empresa (Calistenia rojo, Hybrid blanco, otras gris; los colores se cambian en holding-mapa.js). Bolivia sale del ERP; Paraguay, Hybrid y otras se agregan a mano (hold_mapa). **Falta publicar las reglas de hold_mapa** (requiere ingreso de Google del director) para poder agregar/quitar lugares; el mapa con las sucursales de Bolivia ya se ve.
- Revertido (10/12): a pedido del director se deshicieron los rediseños de paleta (oscuro profesional y claro ergonómico); el centro de mando volvió a su paleta original negro/gris/blanco con rojo #E30613.

- Hecho (10/12): tema blanco (por defecto) y oscuro con botón flotante en todas las páginas del centro de mando; Bolivia y Paraguay iguales. Si una página se ve rara en blanco (texto claro sobre blanco), avisar cuál.

- Hecho (10/12): módulo «Financiar franquiciados» (financiamiento.html): seis salidas, simulador de cuota y cobertura, comparación de caminos y carpeta para el banco. Bolivia y Paraguay iguales, en USD; no guarda datos. Pendiente de Dirección: confirmar con qué banco o cooperativa se firma convenio y las condiciones reales (tasa, plazo, garantías) para cargarlas como ejemplo.

- Hecho (10/12): mapa del grupo editable: cada chinche se edita (nombre, ubicación, dirección), las sucursales del ERP se pueden mover o esconder, y cada empresa tiene nombre y color editables (se pueden sumar empresas). Falta publicar la regla de Firestore `hold_mapa` (incluye `_empresas`): necesita un código nuevo de Google de Dirección.

- ✓ Horario de pantallas (10/12/2026): cada tele tiene «Prende a las / Se apaga a las» en Pantallas (`tv_pantalla.horario`, Bolivia y Paraguay); fuera de horario queda en negro y sin sonido (`pantalla.js` v19, `L.dormida`). Pendiente: APK nuevo que además duerma/despierte la tele de verdad (alarma + WakeLock; la tele no se apaga sola por software sin CEC o enchufe programable). Rearmar el APK pide el SDK de Android y la clave de firma (Secret Manager): hace falta un acceso de Google del director.
- ✓ Cumpleañeros del día en el Muro de récords (10/12/2026): `functions/constancia-tv.js` guarda `cumples` + `cumplesDia` en `tv_constancia/<sucursal>` (solo nombre de pila y key, alumnos activos); la tele muestra la lámina (`pantalla.js` v20). Bolivia con datos; Paraguay listo, espera datos del ERP. Hay que desplegar la función `constanciaTv`.
- ✓ Muro Calistenia: botones Anterior/Siguiente (y flechas del teclado) para ver las láminas sin esperar los 20 s (records.js v11).
- ✓ Tipo de contenido «Cumpleaños de hoy» para listas de Pantallas (pantalla.js v22): láminas solo de cumpleaños; se saltea si nadie cumple. Bolivia con datos; Paraguay a la espera del ERP.
- ✓ «Mis referidos» y «Embajadores de marca» son UN solo módulo, «Embajadores y referidos» (10/12/2026): ahora se puede asignar por rol en roles.html (antes, al ser «de todos», no aparecía). Sin rol configurado lo siguen viendo todos. Bolivia y Paraguay.
- ✓ Roles: asignación rápida por 7 perfiles (Dirección, Administración, Comercial, Marketing, Supervisión, Entrenadores, Talento), copiar de otro rol, marcar toda un área y buscador «¿Qué ve cada persona?» en roles.html (10/12/2026). Bolivia y Paraguay. Los módulos de cada perfil son una propuesta: se ajustan en roles.html.
- ✓ Lámina de cumpleaños: «Bar Brother / Bar Sister / Bar Brothers y Bar Sisters», nombre completo y fondo de globos/cohetes (cumple-fondo.svg). Género deducido del nombre de pila (records-logica.js generoDe). Hay que redesplegar constanciaTv para que la tele (pantalla.js) reciba el nombre completo.
- ✓ Entrenadores entran solo con el ERP (10/12/2026): el ingreso ya no los manda al sistema de Calistenia si solo ven Mi entrenamiento, Mi carrera o Mantenimiento (acceso.js v38); perfil «Entrenadores» sin módulos que lean Calistenia. Bolivia y Paraguay. Función constanciaTv redesplegada con el nombre completo de los cumpleañeros.
- ✓ Acceso base al centro de mando (10/12/2026): en el ERP alcanza con darle la página /centro_mando (sin elegir áreas). Entra a todo y lo que ve lo deciden sus roles en roles.html; hasta que Dirección configure su rol no ve nada. Si el ERP trae áreas elegidas o «todo», valen como antes. Requiere redesplegar erpLogin y cmRenovar (puente) — pendiente de código de Google.
- ✓ Roles: se quitó la tabla «Asignación rápida por perfil»; queda solo el ajuste fino por rol (10/12/2026).
- ✓ Comisiones (Administración): cortes. «Hacer corte (pagué todo)» guarda el período pagado (com_corte / py_com_corte) y empieza de cero; historial de cortes. Requiere publicar reglas de Firestore (pendiente de código de Google).
- ✓ Muro Calistenia: la lámina de cumpleaños ocupa toda la pantalla de la tele (antes quedaba angosta y centrada).
- ✓ Módulo «Documentos»: archivo por sucursal (más General) con carpetas y subcarpetas, subir/abrir/descargar/borrar/buscar. Firestore doc_carpeta, doc_archivo (+datos), doc_sucursal (py_ en Paraguay). Requiere publicar reglas de Firestore (pendiente de código de Google).
- ✓ Embajadores: se quitó el aviso «Te dieron permisos nuevos en el ERP… Volver a ingresar» para embajadores/as sin permisos del centro de mando (10/12/2026).
- ✓ Muro Calistenia: records.html (la vista del módulo Pantallas y la tele web) tenía estilos viejos propios sin la lámina de cumpleaños; ahora carga records-muro.css. Pantalla vertical sin pisar fotos (10/12/2026).
- ✓ Mapa del grupo: se pueden agregar chinches a mano de cualquier empresa (también Calistenia Bolivia, sin depender del ingreso a Calistenia) y se sumó la empresa MCP (10/12/2026).
- ✓ Hybrid: Dirección puede ocultar módulos de Hybrid desde «Módulos» (regla com_config/modulos_hybrid). Requiere publicar reglas.
- ✓ Hybrid y Xtreme: módulo «Ventas de Hybrid y Xtreme» (hybrid-xtreme.html) con totales de Xperto por mes/año/sucursal, cargados desde CSV a Firestore hx_mensual/hx_estado (solo Dirección General). Xtreme es una empresa más del selector, sin ERP por ahora. Requiere publicar reglas y cargar mensual.csv. Pendiente: carga diaria automática, saldos por cobrar, egresos reales desde el ERP (11/12/2026).
- ✓ Módulo «Equipo» (10/12/2026): chat general, privados y grupos, tareas entre usuarios y botón «Pasar a Claude» (equipo.html/js/css; Firestore eq_persona, eq_chat, eq_tarea; py_ en Paraguay). **Falta publicar las reglas de Firestore** (ingreso de Google del director); hasta entonces no guarda. Reglas sin probar en el emulador. Siguiente paso posible: que Claude conteste dentro del chat (función con ANTHROPIC_API_KEY).
- ✓ Hybrid y Xtreme en vivo: agente-hybrid/ (corre en la computadora de Xperto, lee los CSV y empuja totales por mes/día y saldo por cobrar) + función hxIngesta (token propio, solo guarda huella) + hx_diario. Falta: instalarlo en esa computadora y programarlo al iniciar Windows; con acceso directo a la base de Xperto se podría bajar a segundos (11/12/2026).
- ✓ Módulo «Embajadores» (antes «Embajadores y referidos»): Mis ganancias con histórico mensual y metas por acumulado (25.000 / 65.000 / 120.000, Dirección las edita), Mi foto con QR (marco de marca, 3 formatos), franquicia con ganancia fija (Bs 35.000; Paraguay 38.000.000 Gs a confirmar) y «Mis referidos» plegado. Pendiente: valor y premio de la 4.ª meta; qué se muestra de la franquicia (11/12/2026).
- ✓ Embajadores y Mis referidos son un solo módulo: referidos.html ahora redirige a Embajadores al entrar; Dirección ve «Comisiones y referidos»; vista de ejemplo embajadores.html?demo=1 con panel tipo hero (ganancia del mes, racha, próxima meta) (11/12/2026).
- ✓ Ventas de Hybrid y Xtreme: años calendario con meses por nombre y comparación contra el mismo mes del año anterior; Hybrid y Xtreme sumados al Holding (fuente hx_mensual/hx_diario) (11/12/2026).
- Holding: Hybrid y Xtreme aparecen en «Últimos 12 meses» con el histórico mensual; «Hoy» y «Mes a la fecha» esperan los días que manda el agente de la PC de Xperto (aviso en pantalla).
- Ubicación de supervisores (Hoja de ruta): «Mi jornada» (supervisor) y «Dónde están» + visitas en el mapa (Dirección/Administración), Bolivia y Paraguay. Seguimiento con la pantalla bloqueada: solo con la app instalada (APK).
- App iPhone «Capitalcorp Equipo» (24/12, app-iphone/): armada y compilando en GitHub (workflow «App iPhone»). Falta la cuenta de Apple Developer para firmar y subir a TestFlight: el director le pide a Servisofts una clave de API de App Store Connect (rol App Manager). Con eso se agrega el paso de firma al workflow.
- App Android «Capitalcorp Equipo» (24/12, app-equipo/): ubicación con la pantalla apagada. La clave de firma está en el Drive del director («Firma app Capitalcorp Equipo (NO COMPARTIR).zip»); pasarla a Secret Manager (APK_EQUIPO_JKS / APK_EQUIPO_CLAVE) cuando vuelva la facturación.
- Registro por supervisor (30/12/2026): segunda vista del Tracker en vivo, en los dos países; lee los recorridos ya guardados en `ub_rec` / `py_ub_rec` de a dos semanas (`registroDia` en `ruta-vivo-logica.js`). Sin reglas nuevas.
- Tracker en vivo de supervisores (24/12): posición cada 10-30 s y recorrido del día (ub_rec / py_ub_rec). Reglas achicadas (9 grupos de colecciones por país unidos en una sola regla) para entrar en el límite de 256.000 bytes de Google.
- Ubicación del equipo (módulo nuevo, todos): cada persona empieza su jornada y Dirección ve el mapa del equipo con filtro por cargo (ub_vivo / py_ub_vivo). Reglas nuevas por publicar (código de Google). Con la pantalla bloqueada se corta: seguimiento real solo con la app (APK).
- Tareas de Administración: filtro por tipo (Pagos, Solicitudes a Dirección, Otras). «Solicitud» = tarea marcada «necesita una decisión de Dirección»; si querés otro criterio, se cambia.
- Registro de ingreso (todo el equipo): al abrir el portal pide registrar el ingreso del día y empieza la jornada (jornada-global.js, se carga desde cm-firebase.js en todas las pantallas). Guarda ub_ingreso / py_ub_ingreso (una vez por día) + ub_vivo. Reglas por publicar. Solo funciona con una página abierta (app/APK para segundo plano).
- Maestro de ubicaciones: el Mapa del grupo (holding.html) publica ub_sedes/<pais> y la Hoja de ruta, Ubicación del equipo y el registro de ingreso leen de ahí. Se publica al abrir el Mapa del grupo con el usuario de Dirección General; hasta entonces cada módulo usa su lista anterior.
- Computadoras (control remoto, 11/12/2026): servidor MeshCentral propio en Google Cloud (e2-micro, IP fija) y tarjeta «Computadoras» que abre directo el panel (sin página propia) solo para Dirección, Bolivia y Paraguay. Falta: crear el grupo de equipos en el panel con aviso visible, instalar el agente en la primera PC de cada sucursal y cargarla en el módulo. Reglas nuevas (pc_lista, pc_registro) por publicar. Costo: la IP externa puede cobrar unos USD 3,6/mes aunque la máquina sea gratis; hay alerta de USD 1.
- Snacks de Bolivia sin actualizar (11/12/2026): el documento del mes (snk_bo/2026-12) pasó el máximo de entradas de índice y luego el 1 MB, porque desde noviembre el ERP también registra los paquetes. Arreglado: índice del campo ventas/otros desactivado (snk_bo y snk_py) y el servidor ya no guarda ventas que son solo paquetes. Hybrid: Computadoras y Tareas ya funcionan (solo Dirección); falta darle su propio espacio a Pantallas, Equipo y los demás.
- Clientes de la app (estudio de mercado, 12/12/2026): la app (`app-red-social`, rama `ubicacion-clientes-estudio`) pide permiso y manda 1 vez al día la zona aproximada (~1 km) a la función `appUbic` → `app_ubic` (solo Dirección). Falta: publicar la función y las reglas, y sacar la versión nueva de la app (Android; iOS no tiene el texto de permiso de ubicación en el proyecto). Hybrid no tiene app de clientes.
- Clientes de la app, ubicación en vivo (12/12/2026): la app (rama `ubicacion-en-vivo`) manda posición ~100 m al abrirla y cada 5 min si se mueve, solo con la app abierta y con aviso nuevo (v2); función `appUbic` guarda en `app_ubic_ev` con id que cambia cada día. NO se hizo seguimiento con la app cerrada (Google Play pide revisión especial y es otra decisión). Falta: publicar función y regla, probar en un Android y unir la rama.

- Muro (12/12/2026): botón único «Pantalla de muro» en el portal (gira solo las pantallas de cada persona) y módulo «Computadoras del muro» (muro_pcs.html: código por computadora y pantallas elegidas por Dirección, en com_config/modulos_<pais>.muro_pcs). Pendiente: saber si cada computadora está encendida (aviso de vida como en Pantallas, requiere regla de escritura) y que el asistente de voz (jarvis.html) gire con las demás.
- Pantallas con muro (12/12/2026): nuevo tipo de contenido «Pantalla del muro» en Pantallas (cada pantalla del muro o todas girando), para el APK y el navegador. Cada tele debe entrar UNA vez al centro de mando con un usuario con permiso de muro (sesión compartida con el marco). Pendiente: verificar en una tele real; la sesión puede vencer (se renueva al abrir el portal) y ahí la tele vuelve a pedir entrar. Idea: usuario propio «tele» del ERP por sucursal.
- Ubicación obligatoria (12/12/2026): todo el centro de mando (portal y módulos) pide permiso de ubicación a quien tiene sesión iniciada (compuerta-ubicacion.js, cargada desde tema.js). No guarda posición, solo comprueba el permiso. No se aplica a teles/video wall (?kiosco, ?gira, ?pc) ni a marcos. Corregido el 12/12/2026: alcanza con que el permiso esté en «Permitir» (no hace falta que la PC tenga GPS), el cartel se saca solo al dar el permiso y tiene botón «Ya lo permití: recargar».
- Ubicación (15/12/2026): el cartel a pantalla completa dejó afuera a todos (en Windows Chrome dice «denegado» aunque se haya tocado Permitir, y hay PCs sin GPS). El director lo hizo apagar. Ahora es una FRANJA arriba que pide el permiso (Dar permiso, ayuda según el aparato, Ocultar) y deja trabajar; quien entra sin ubicación queda anotado en el registro de ingreso. No volver a bloquear la pantalla sin probar antes en una PC con Windows y en celulares.
- Tema (12/12/2026): el centro de mando arranca SIEMPRE en negro (clave cm_tema_v2 reinicia a todos); blanco solo si la persona toca el botón. Arreglado el cartel de ubicación que salía con texto invisible (colores mezclados) en el usuario de Jefa de ATC.
- Quién ve qué (12/12/2026): un entrenador veía todo y le pedía un segundo ingreso a Calistenia. Corregido: el portal lee los roles guardados en el equipo antes de pintar (no muestra todo mientras llegan), el segundo ingreso se pide solo si de verdad ve módulos que leen Calistenia, y en Roles sale un aviso con los roles con gente sin módulos elegidos. Falta que Dirección elija los módulos de cada rol (Entrenadores: plantilla 6).

## Canje de puntos en la app (plan, 12/12/2026) · aún sin construir
- Hoy (ramas `diseno`/`prueba-apk` de la app, no en `main`): los puntos se calculan en el teléfono con las asistencias; el canje es solo un cupón visual (sin descuento de puntos ni validación). El ERP no tiene puntos ni canjes.
- Plan: libro de movimientos en Firebase (`pt_*`): saldo = ganados (los calcula el servidor con las asistencias del ERP) − canjeados. El cliente pide el canje → se reserva con código de un solo uso con vencimiento (si vence, vuelven los puntos) → el ATC lo valida en un tablero nuevo «Canjes» (Bolivia y Paraguay) → queda entregado, con quién, cuándo y dónde.
- Membresías: decisión del director (12/12): **se cargan solas** en el ERP. Lo que exige el ERP: la venta se hace en una caja abierta, la suma de pagos debe ser igual al precio y no existe un tipo de pago «puntos». Camino propuesto: 3 paquetes «por puntos» (1, 7 y 30 días) a Bs 0, y un usuario de servicio del ERP (clave la pone el director) con permiso de vender. Falta aprobar esas dos altas en el ERP y probar que el ERP acepte una venta de Bs 0.
- Antes de que valga: que el cliente se identifique con su usuario del ERP (puente tipo erpLogin para clientes) y que el rediseño llegue a producción.
- Canje de puntos · avance 12/12/2026: creados en el ERP de Bolivia los paquetes «Canje por puntos · 1 día», «· 7 días» y «· 30 días» (Bs 0, servicio Calistenia Company, 12 sucursales de gimnasio, no vendibles en caja, no visibles en la app). Ya existían becas a Bs 0 (BECA 10 y 26 días), así que el ERP acepta paquetes gratis. Falta: probar UNA venta de Bs 0 de uno de esos paquetes (necesita una caja abierta y un cliente de prueba que indique el director; se anula después), el usuario de servicio del ERP (clave la pone el director) y construir el servidor del canje. Paraguay: repetir cuando se confirme que su ERP funciona igual.

## Control de accesos: el ERP manda (12/12/2026)
- Sin la página /centro_mando vigente en el ERP (ni áreas ni acceso base), lo que Dirección configura en roles.html ya no suma nada (portal `acceso.js` y puente `sesionDe`).
- Embajadores rehace la sesión (`CMFB.renovar`) antes de decidir si la persona es administrador.
- Falta: publicar las funciones (`cmRenovar`/`erpLogin`) — necesita el código de Google de un solo uso — y definir cada cuánto se vuelve a pedir la contraseña, porque los permisos del ERP solo se releen al ingresar con contraseña.

## Cotizaciones de Servisofts dentro del centro de mando (13/12/2026)
- La página pública de Calistenia (`/inicio/`) y `/cotizaciones/` salieron del sitio público. Las cotizaciones (precios y plazos) ahora son el módulo «Cotizaciones de Servisofts» (`cotizaciones.html`), solo Dirección y Administración, leyendo Firestore `cotizaciones` (regla en `firestore.rules`).
- Falta: publicar las reglas y cargar las 4 cotizaciones en Firestore (necesita el código de Google de un solo uso). Hasta entonces el módulo muestra «sin permiso / falta publicar las reglas».
- El historial de git conserva las páginas viejas (el repo es público); si se quiere borrarlas del historial hay que reescribirlo.
- Portada (`index.html`): solo el isologo y un acceso discreto «Acceso del personal» con Sistema y Centro de comando.

## Mis referidos: solo clientes nuevos (13/12/2026)
- Quien ya es cliente de Calistenia (compras antes de anotarse) se rechaza con «Ya es cliente» y no genera venta ni comisión (`referidos-logica.js`, `fb-referidos.js`). La página del link (`r/`) avisa que la oferta es solo para clientes nuevos.
- Falta decidir: las comisiones que ya se ganaron antes de este cambio por clientes que ya compraban quedan congeladas; hay que revisar si se revierten.
- Falta (límite): la página pública no puede decirle al instante «ya estás registrado» porque no consulta el ERP; el rechazo se hace al sincronizar y lo ve el equipo.

## Cámaras por P2P (número de serie), sin tocar los módems (13/12/2026)
- Armado: cada sucursal puede ir «Directo» (como antes) o «P2P» (número de serie Dahua). En P2P la computadora de la oficina abre un túnel por sucursal (`dh-p2p`, prueba de concepto de código abierto) y el puente (go2rtc) lee `127.0.0.1:<puerto>` (`camaras-sucursales*.js`, `kiosco/camaras/iniciar-tuneles-p2p.bat`, `probar-p2p.ps1`). Bolivia y Paraguay, igual.
- PROBADO el 13/12/2026 con un grabador real (Cristo): «RTSP responde», video en H.265 (7 cámaras) y arranque solo después de reiniciar. El túnel se puede colgar sin reintentar: lo reinicia `vigilar-tunel.ps1`. Faltan las demás sucursales (usuario y clave de cada grabador) y Tailscale en la PC puente para ligar desde el centro de mando. En la PC de la prueba hubo que desactivar el Control inteligente de aplicaciones de Windows, que bloqueaba `dh-p2p.exe`.
- Riesgos: el túnel pasa por la nube de Dahua; si cambian el servicio puede dejar de andar; la imagen puede ir más lenta que en directo.

## Avisos de vencimiento al cliente (app)
- Hecho en el servidor de la app (repo `server`, rama `listo-para-instalar`, `docs/aviso-vencimiento.md`): aviso al teléfono a 7, 3 y 1 día del vencimiento y al día siguiente de vencer.
- Falta: que Servisofts lo instale (ejecutar `db/aviso-vencimiento.sql` y desplegar el `server.jar`). Hasta entonces no sale ningún aviso.
- Paraguay: confirmar con Servisofts si la app de Paraguay usa otro servidor; si es así, instalar lo mismo ahí.

- Cámaras P2P (13/12): Cristo estable con las 7 cámaras usando dh-p2p corregido (kiosco/camaras/dh-p2p-estable.patch → dh-p2p-v2.exe en la PC puente). Faltan las otras sucursales: hay que escribir la clave de cada grabador (AGREGAR-CAMARAS en la PC puente).

## Huellero sin molinete: lector USB ZK9500 en Equipetrol y otras sucursales (14/12/2026)
Pedido del director: en sucursales sin molinete, el cliente pone la huella en un lector USB de la computadora de atención al cliente, sin interrumpirla, y la tele muestra quién entró y cuántos días le quedan.
- ✓ Servidor: `functions/huellero.js` (`huelleroIngesta` con clave propia por sucursal, `huelleroClave` solo Dirección) + reglas puras `huellero-logica.js` (probadas). Escribe `tv_acceso/<sucursal>` (la tele no cambia) y `hu_asistencia`.
- ✓ Tablero `dashboard/huellero.html` (activar sucursal, clave de la computadora, estado y entradas de hoy), en el manual. Bolivia; Paraguay muestra el aviso (su ERP no entrega datos de clientes a este módulo).
- ✓ Programa de la computadora: `dashboard/kiosco/huellero/` (PowerShell + `libzkfp.dll` de ZKTeco): `-Probar`, `-Registrar`, modo de fondo con cola sin internet. Las huellas quedan solo en `C:\huellero\huellas.json`.
- ✓ **Lector real probado en Equipetrol** (14/12/2026, computadora DESKTOP-QEO1MHU): ZK9500 detectado, `libzkfp.dll` en System32, imagen 300x375, `-Probar` dijo «LISTO» (plantilla de 970 bytes); `-Estado`: sucursal Equipetrol, el servidor responde y la clave es válida. `huellero.ps1` funciona sin cambios.
- ✓ **Funciona de punta a punta en Equipetrol** (14/12/2026): primera huella registrada (la del director, fid=1); el programa de fondo la reconoció, el servidor respondió «entrada ok» (estado «personal», por tener cargo en el ERP) y el director confirmó que la tele de Equipetrol mostró la entrada.
- ✓ Arranque automático en la computadora de Equipetrol (14/12/2026): acceso directo `Huellero.lnk` → `C:\huellero\iniciar-huellero.bat` en la carpeta de inicio de Windows del usuario.
- ✓ **En vivo** (v1.1, 14/12/2026, pedido del director: «lo más en vivo que pueda»): la computadora suena y avisa apenas reconoce el dedo, sin esperar la respuesta (conexión abierta y reusada); el servidor pone a la persona en la tele AL INSTANTE con el nombre guardado al registrar (salió del ERP) y «· · ·», y después completa días, foto y cargo desde el ERP (foto y cargo con tope de 2,5 s). Medido: el ERP tarda 0,9–2,7 s por consulta; antes la tele esperaba todo eso. Las entradas viejas de la cola (sin internet) cuentan asistencia pero no salen en la tele.
- ✓ **Datos del ERP traídos de antemano** (v1.2, 14/12/2026; con v1.1 la tele igual tardaba 2,6–4,6 s porque el ERP responde lento): el latido de cada minuto manda las keys de quienes tienen huella en esa computadora (nunca la huella) y el servidor mantiene sus datos del ERP al día en `hu_ficha/<key>` (solo servidor; vale el mismo día y se refresca cada 10 min, hasta 12 por latido). Al poner el dedo la tele muestra TODO al instante (nombre, días, foto, cargo) y después se confirma con el ERP; si cambió algo (ej.: renovó), se vuelve a mostrar corregido. Medido: dedo → tele completa en ~0,9 s (antes 2,6–4,6 s); el director confirmó que ahora sí sale rápido y con sus datos.
- ✓ Registro: si el ERP tiene varias fichas con el mismo CI (pasa), las muestra todas (con o sin paquete vigente) para elegir la correcta.
- Datos: nombre, días, paquete, foto y cargo salen SIEMPRE del ERP de Calistenia Bolivia (MCP). Lo único propio son las plantillas de huella: el ERP sí guarda huellas (las de los molinetes), pero el MCP no entrega la plantilla («sin la plantilla»). ⏳ Para no registrar de nuevo a cada cliente: pedir a Servisofts que entregue las plantillas (formato ZKTeco) a esta computadora, o confirmar que son compatibles con el ZK9500.
- ⏳ Falta: registrar las huellas de los clientes de Equipetrol (o traerlas del ERP, ver arriba).
- ✓ Funciones `huelleroIngesta` y `huelleroClave` desplegadas (14/12/2026: responden desde su propio código). ✓ Reglas de Firestore publicadas: el ruleset vigente (`fc699e29-…`, 14/12/2026) es idéntico a `firestore.rules` de main e incluye `hu_equipo` y `hu_asistencia`. La acción «Publicar reglas de Firestore» ahora entra a Google sin claves (Workload Identity Federation: pool `github`, proveedor `centro-de-comando`, solo este repo y la rama main) como `github-reglas-firestore` (solo «Administrador de reglas de Firebase»); ya no necesita el secreto `FIREBASE_SERVICE_ACCOUNT`.
- ✓ (16/12, código listo, sin desplegar) **Asistencia en el ERP**: `huelleroIngesta` marca cada entrada con paquete vigente como asistencia del ERP con el MCP (`preparar_registro_asistencia` + `confirmar_operacion`), una por persona/sucursal/hora. Resultado en `hu_asistencia.erp_estado` (columna «En el ERP» del tablero); los errores de red se reintentan desde el latido (20 min, misma hora, 3 intentos). Interruptor por sucursal: `hu_equipo/<sucursal>.asistencia_erp = false`. Pruebas 19/19.
- ⏳ Falta: desplegar `huelleroIngesta` con el cambio de arriba y probar con una entrada real que salga «Registrada» (confirmar que la cuenta del MCP del servidor tiene permiso de registrar asistencia); registrar las huellas de los clientes de Equipetrol; elegir la sucursal en la tele (Pantallas → Molinete).
- ✓ Pantallas: el menú de la tele ahora es «Sucursal» y lista TODAS las del gimnasio con su tipo (con molinete / huellero USB / sin molinete). ✓ `molinetesVivo` desplegada (14/12/2026, revisión `molinetesvivo-00007`, desde main `c9dde65`): en su primera vuelta rehace `srv_molinetes/catalogo` con la lista completa (`todas`). Confirmado por el director: Equipetrol aparece en Pantallas → Sucursal.
- ✓ Acceso público de `huelleroIngesta` y `huelleroClave` (14/12/2026): etiqueta `acceso-publico = si` solo en esas dos funciones, excepción en el proyecto `centro-de-comando-a57cf` para lo que tenga esa etiqueta (el resto sigue solo para cuentas de Capital Corp; la política de la organización no cambió) e «Invocador de Cloud Run» para allUsers. Comprobado: GET → 405 y POST sin clave → 401 («Falta la clave.» / «Falta la sesión.»), respuestas del propio código. Para que otra función sea pública alcanza con ponerle esa etiqueta.
- ✓ (16/12, código listo, sin desplegar) **Quitar y actualizar huellas desde el tablero**: Dirección y Administración ven las huellas guardadas en cada computadora y apretan «Quitar huella»; la orden (`hu_comando`, función `huelleroComando`) la recibe la computadora en su latido y borra la plantilla de su archivo (programa v1.3). «Actualizar» = volver a registrar con `-Registrar` (reemplaza la anterior). Pruebas: `pruebas/huellero.test.js` (14/14).
- ⏳ Falta: desplegar `huelleroIngesta` (cambió: latido y «comando_hecho») y `huelleroComando` (nueva); copiar `huellero.ps1` v1.3 a la PC de Equipetrol y reiniciar el programa; probar «Quitar huella» con una persona de prueba.
- ✓ (16/12, código listo, sin copiar a Equipetrol) **Huellas cifradas en la computadora** (programa v1.4): las plantillas pasan de `C:\huellero\huellas.json` (texto) a `C:\huellero\huellas.dat`, cifrado con DPAPI de Windows (alcance de la máquina). El archivo viejo se convierte solo una vez y se borra. Lo pidió Servisofts para entregar las huellas de los molinetes (pedido 4) y protege también las que registramos nosotros. ⏳ Falta: copiar `huellero.ps1` v1.4 a la PC de Equipetrol, reiniciar el programa y confirmar en `huellero.log` la línea «huellas cifradas: N pasadas a huellas.dat».
- ✓ (17/12, código listo, sin copiar a Equipetrol) **Huellas del sistema en el huellero** (programa v1.5): trae de Servisofts las huellas de los clientes habilitados de la sucursal (completo cada 6 h, cambios cada 10 min) y borra las de quienes ya no están habilitados. La llave de servicio se guarda cifrada en la PC con `guardar-llave.bat` (nunca en el chat ni en el repositorio). Las huellas registradas en la PC no se tocan. ⏳ Falta: (1) Servisofts vuelve a emitir la llave de prueba (la primera se pegó en un chat); (2) en Equipetrol: copiar `huellas.dat` de respaldo, instalar v1.5, borrar la huella local de prueba, `guardar-llave.bat`, `sincronizar-huellas.bat` y probar el dedo; (3) si el lector reconoce, pedir a Servisofts la sucursal completa.
- ✓ (17/12, código listo, sin copiar a Equipetrol) **Huellero como servicio de Windows** (programa v1.6): `instalar-servicio.bat` (como administrador, una vez) lo deja corriendo con la cuenta del sistema; la carpeta de las huellas (`C:\huellero\datos`) queda cerrada para los usuarios y la caja sigue con el pitido y registra huellas sin clave de administrador. ⏳ Falta: en Equipetrol, después de probar la v1.5, abrir `instalar-servicio.bat` como administrador, reiniciar, y comprobar el pitido, `registrar-huella.bat` y que la cajera no pueda abrir `C:\huellero\datos`. El usuario de Windows de la cajera no tiene que ser administrador.

## Extreme: cambiar la contraseña desde la app, sin correo (16/12/2026)
- Pedido del director: poder cambiar la contraseña sin mandar correo. Botón «Mi contraseña» junto a Salir: pide la contraseña actual, reautentica y cambia la contraseña (Firebase `updatePassword`).
- FALTA probar en el navegador con una cuenta de prueba.
- ✓ (16/12) Configuración → Usuarios: se quitó «Mandar cambio de clave» (correo). Ahora cada persona tiene un campo «Nueva contraseña» + «Guardar clave», que llama a la función `xnClave` (`functions/xn-clave.js`, solo Administración y Dirección General; no toca la de Dirección General).
- ⏳ FALTA desplegar `xnClave` (necesita código de Google) y que la política de la organización permita el acceso público a esa función: si no, el botón «Guardar clave» dará error hasta que se permita.

- Hecho (21/12): «Financiar franquiciados» dejó de ser un módulo aparte: es la pestaña «Financiar al franquiciado» dentro de Franquicias. En el portal queda una sola tarjeta «Franquicias»; el link viejo financiamiento.html lleva solo a esa pestaña.

## Proyectado a 12 años (22/12/2026)
- Pestaña «Proyectado» en el Pulso ejecutivo (`proyectado.html`): limpio, normal y normal + crowdfunding. Historial en `(py_)pe_config/proyectado`.
- Bolivia: ingresos = venta de paquetes del ERP (sin snacks ni alquileres). Si el director quiere sumar otros ingresos, agregarlos.
- Crowdfunding: los intereses salen de la planilla «Crowdfunding» (capital × tasa). Si está en dólares hace falta el tipo de cambio en Ajustes.
- Paraguay: falta que la planilla «Punto de equilibrio» de Paraguay esté enlazada en Puntos de equilibrio (py_pe_config/archivos) para los egresos.

## Legajos del personal (22/12/2026)
- `legajos.html` (dentro de RRHH): personal del ERP por rol con hoja de vida, contrato por servicio, carnet, factura, ubicación GPS, garantía (boleta o pagaré) y antecedentes. Firestore: `rh_personal` (lo escribe erpLogin al entrar Dirección), `rh_doc` / `py_rh_doc`.
- Falta: trabajadores sin usuario del ERP (si algún entrenador no tiene usuario, hoy no aparece). Ver si se agregan a mano.
- Pendiente para después: sumar snacks y alquileres a los ingresos del Proyectado (pedido del director).

## Fondo de inversión: quitado (23/12/2026)
- Pedido del director: el módulo «Fondo de inversión» se eliminó. El crowdfunding se ve en Puntos de equilibrio.
- Puntos de equilibrio · Crowdfunding: no suma dos veces los subtotales de grupo ni la fila TOTAL; la moneda la dice el encabezado (Bs aunque la celda tenga «$»); interés al año con la tasa de cada uno; total en Bs con los dólares al T/C.

## Retorno de la publicidad (22/12/2026)
- `publicidad.html`: inversión de Meta por campaña, leads de formularios cruzados con el sistema (buscar_cliente + historial_paquetes_cliente; Paraguay los responde `py-datos.js` con el CRM del ERP), costo por venta real, ROAS/ROI y CRM de leads con planilla. Firestore `(py_)ads_dia`, `(py_)ads_lead`, `(py_)ads_estado`, `(py_)ads_config`; `ads_token` solo servidor.
- Servidor: `functions/publicidad.js` (adsSync cada hora: publicada el 29/12/2026; falta conectar la publicidad de Meta en los dos países; el tablero también trae de Meta al abrirse si pasó más de una hora; «Traer ahora» por igConectar accion publicidad_sync). Conexión: igConectar con `publicar: "publicidad"` pide además ads_read, leads_retrieval, pages_manage_ads.
- **Falta (Dirección, una vez por país):** tocar «Conectar publicidad de Meta» y entrar con el Facebook que administra la página y la cuenta publicitaria. Si Facebook responde «Invalid Scopes», hay que habilitar en la app de Meta (developers.facebook.com) los casos de uso de Marketing API (ads_read) y de leads (leads_retrieval).
- Después: llevar los leads sin compra a la cola de ATC (comercial) para que los llamen.

## Carpeta «Expansión y franquicias» (25/12/2026)
- Hecho: primera carpeta del portal, en Bolivia y Paraguay, con Proyectado (salió del Pulso ejecutivo), Migración a franquicia (salió de Proyectado; `migracion-franquicia.html`), Franquicias y Vender franquicias nuevas. Mismos cálculos y mismos datos guardados.
- Hecho: «Construir y vender» (`construir-vender.html`, `construir.js`, `construir-logica.js`): una sucursal tipo y la ficha de cada sucursal, de la obra a la venta. Se guarda en `(py_)pe_config/construir`. El precio de venta es uno solo, el de Migración a franquicia; «Vender una sede» lo toma de ahí.
- Hecho: pestaña «Cuántas por año» en Construir y vender: cuántas sucursales se construyen con la plata que vuelve de cada venta.
- Hecho: «Plan de expansión» (`plan-expansion.html`, `plan-expansion.js`, `plan-expansion-logica.js`): entrada de la carpeta, un solo lugar para precio, cuota, regalía y costo, cuánto vale cada sucursal para el que la compra y la revisión. Se guarda en `(py_)pe_config/plan`. Barra de pasos en las seis pantallas (`expansion-barra.js`) y pestañas de Franquicias en cinco grupos.
- Falta: que Dirección decida el precio y toque «Poner el que vale en todos lados»; costo real de construir en Paraguay; retirar las dos simulaciones repetidas de Franquicias («Vender una sede» y la red con inmuebles) si no se usan.

## Acceso: el ERP solo dice sí o no (28/12/2026)
- Hecho: interruptor por país en roles.html (`cm_rol_cfg/_solo_entrada_<pais>`), aplicado por el puente (`soloEntrada` en functions/index.js). Requiere publicar `erpLogin` y `cmRenovar`.
- Falta (Servisofts): en la página /centro_mando del ERP dejar una sola opción («Entrar»). Las opciones de áreas no se pueden borrar desde el conector S-ERP. El centro de mando ya toma cualquier opción como «sí».

## ATC por sucursal (28/12/2026)
- Hecho: `atc-puestos.js` en Atención al Cliente › Mi equipo (Bolivia y Paraguay): poner, cambiar y sacar; los clientes pasan solos (`comercial_atc_sucursal`). La baja de una sucursal queda en `(py_)com_config/plan_quitadas`.
- Falta: que Dirección o la Jefa ubiquen a las que hoy figuran «Sin sucursal».

## Crowdfunding: intereses sin pagos anotados, aparte (29/12/2026)
- Decisión del director: los préstamos sin nada anotado en los meses de la planilla «Crowdfunding» salen del gasto mensual y se muestran aparte (Proyectado, migración, Tesorería, Costos por sede y Vender una sede; Bolivia y Paraguay). Al anotar un pago o un guion vuelven solos.
- OJO en enero: si Administración arranca columnas nuevas, poner guion en los préstamos que se pagan pero todavía no toca, para que no queden aparte.

## Proyectado: historial completo de egresos (29/12/2026)
- Hecho (Bolivia y Paraguay, mismo código): los sueldos de cada mes salen del «Resumen» de cada área; se corrigió la lectura de los meses con la leyenda de colores pegada al título; tabla «Historial de egresos · mes por mes» y «Cargar historial» para los archivos privados (`(py_)pe_config/historiales`).
- Falta (Administración): compartir por enlace, o cargar en Proyectado, los archivos de Planilla de sueldos, Proveedores temporales, Dieta, Créditos bancarios, Préstamos por pagar y Finiquitos.
- Falta (Administración): dos «Link de Detalle» apuntan a otro archivo (Sueldos y Finiquito); alquiler de Berea vacío desde septiembre; Limpieza sin datos de enero a octubre; Oficina sin archivo de noviembre y diciembre; diciembre de Atc y Entrenadores.
- Falta (Paraguay): enlazar una planilla «Punto de equilibrio» con las mismas pestañas; sin ella la tabla no aparece.

## Copia de respaldo en Firebase Hosting (30/12/2026)
https://centro-de-comando-a57cf.web.app/dashboard/ muestra lo mismo que la página de siempre, para cuando GitHub no publica. No se actualiza sola: `firebase deploy --only hosting` desde una copia limpia de `main`. Las direcciones que pueden llamar a las funciones están en `functions/origenes.js`.
