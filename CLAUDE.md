# Centro de mando · Capital Corp / Calistenia Company

Sitio estático (GitHub Pages) en `dashboard/`, con Firebase (proyecto `centro-de-comando-a57cf`) para sesión, datos propios y funciones.
El acceso es SIEMPRE con el usuario y la contraseña del ERP (S-ERP de Servisofts) y los permisos de la página
`/centro_mando` de cada ERP. No inventar otros mecanismos de acceso.

## Excepción: Extreme Nutrition (`extreme/`) tiene cuentas propias
**Mudanza (16/12/2026):** la app ahora vive en el repositorio `Capitalcorp-Holdings/extreme-nutrition` (publicada en https://capitalcorp-holdings.github.io/extreme-nutrition/).
Los cambios se hacen allá; la carpeta `extreme/` de acá queda solo hasta comprobar el ingreso en la dirección nueva. Las reglas
`xn_*` y la función `xnClave` se siguen publicando desde este repositorio.
Decisión del director (15/12/2026): Extreme Nutrition es una empresa independiente, sin ERP. Su app aparte usa cuentas propias
(correo y contraseña de Firebase que crea su Administración; roles en `xn_usuario/<correo>`) y colecciones `xn_*`. Es la única
excepción a la regla de acceso con el usuario del ERP; el resto del centro de mando sigue igual. Ver `dashboard/PENDIENTES.md`.

## Qué ve cada persona: roles del ERP (roles.html)
Pedido del director: los roles del ERP se traen solos al centro de mando y Dirección elige ahí qué módulos ve cada rol.
- El puente `erpLogin` lee en cada ingreso los roles de las dos empresas (`roles_permisos/rol getAll`) y los del usuario
  (`usuarioRol getAllByUsuarios`), y guarda `cm_roles/<pais>` y `cm_usuario/<uid>` (permisos del ERP + sus roles).
- Dirección elige en `dashboard/roles.html` los módulos de cada rol (`cm_rol_cfg/<key_rol>`: modulos + tableros que
  necesitan). Se suman a los permisos de /centro_mando; si un rol suyo está configurado, el portal muestra solo esos.
- **Regla del director (24/12/2026): en el ERP se da a cada usuario «Centro de mando» con «ver todo», solo para que entre.**
  Si su rol del ERP está configurado en roles.html, **manda el rol** (las áreas del ERP no suman: `sesionDe` en
  functions/index.js y `conRol` en acceso.js). Rol sin configurar = vale lo del ERP (roles.html avisa quién ve todo por eso).
  El dueño (Dirección General) conserva todo siempre. «Control de las ATC» en roles.html dice quién ve su lista y por qué no.
- `cmRenovar` rehace la sesión sin contraseña cada vez que se abre el portal, así el cambio se ve enseguida.
- Todo módulo nuevo aparece solo en roles.html (sale de `modulos.js`). El acceso sigue siendo con usuario del ERP.

## LEY: Bolivia y Paraguay son APPS GEMELAS
Palabras del director: «Cuando yo modifique algo, tiene que modificarse en los dos lugares. No quiero estar configurando
dos veces. Prácticamente siempre son apps gemelas.»
- Todo pedido, mejora o corrección se aplica **automáticamente en Bolivia y Paraguay**, aunque el pedido nombre un solo
  país. No preguntar si hacerlo en el otro: hacerlo.
- Si algo existe en un país y no en el otro, se construye en el otro con el mismo formato (ej.: «Ingresos en vivo»).
- Al terminar, el informe al director dice siempre **cómo quedó en cada país** (Bolivia / Paraguay) y, si en uno falta
  un dato del ERP, qué falta y que el módulo ya quedó listo con el aviso.
- Nunca hace falta configurar dos veces: lo configurable por país se limita al checklist de módulos visibles.

## Regla permanente: un solo centro de mando para todos los países
- **Bolivia y Paraguay usan los mismos módulos.** Cada módulo existe UNA vez (registro en `dashboard/modulos.js`) y se
  abre por país con `?pais=bolivia|paraguay` (`dashboard/pais.js` define `window.CM_PAIS`).
- **Toda mejora o corrección de un módulo se hace para todos los países a la vez**, respetando que cada país lee
  sus propios datos (Bolivia: MCP de Calistenia Bolivia + Firestore; Paraguay: ERP de Calistenia Paraguay
  `3433c7d4-…` + Firestore con el campo/colección del país). Nunca mostrar datos de un país en otro.
- **Lo único que cambia por país es qué se ve**: el checklist de Dirección en `dashboard/modulos.html`
  (Firestore `com_config/modulos_<pais>`). Un módulo oculto sigue funcionando; solo no aparece en el portal.
- Un módulo nuevo: agregarlo a `modulos.js` (con `datosPY: true` cuando ya lea los datos de Paraguay) y a la lista
  `LISTOS` de `pais.js` cuando corresponda. Sin datos de Paraguay conectados, en Paraguay muestra el aviso.
- Ver la skill `.claude/skills/centro-de-mando-paises/SKILL.md` para el paso a paso.

## Regla permanente: publicar solo, sin pedirle nada al director
Palabras del director: «Nunca más me pidas hacerlo. Vos tenés como regla hacerlo siempre automáticamente.»
- Al terminar un cambio: commit, push a la rama de trabajo, crear el PR y **aceptarlo (merge) uno mismo** con
  `gh api repos/CalisteniaBolivia-SRL/CalisteniaBolivia-SRL.github.io/pulls...` (permitido en `.claude/settings.json`).
- No pedirle al director que entre a GitHub ni que apriete «Merge». Después se verifica que `main` tenga el cambio.
- Si el sistema igual bloquea el merge, decírselo claro en una línea (qué PR quedó esperando); no buscar otro camino.

## Regla permanente: lo técnico lo hago yo, nunca se lo pido al director
Palabras del director: «Guardarlo automáticamente, que lo tenés que hacer vos siempre, toda la vida.»
- Servidores, cuentas, claves de acceso de equipo, configuraciones en Google Cloud / Firebase / ERP: las hago yo. No le pido
  al director pegar comandos ni entrar a consolas; solo le pido lo que es imposible sin él (código de Google de un solo uso,
  login de una cuenta suya) y siempre con el link directo.
- Contraseñas: las pone o las cambia el director por su cuenta; nunca van al repositorio ni se muestran en el chat.

## Regla permanente: todo cambio de la app pasa por «Vista previa de la app»
Palabras del director: «Siempre que actualicemos algo de la app, tiene que salir ahí o llegar una notificación, para que yo pueda entrar y revisar cada vez que modifiquemos algo.»
- Todo cambio de la app de clientes (`app-red-social`) se integra en la rama `prueba-apk`: eso publica la vista previa web en `app-prueba/` y el tablero «Vista previa de la app» (`dashboard/app-prueba.html`) la muestra.
- Dirección se entera sola: franja «La app se actualizó» en el portal (`dashboard/app-prueba-aviso.js`), marca «Nuevo» en la lista de cambios y aviso al teléfono (`functions/app-previa-aviso.js`, cada 10 min).
- El mensaje del último commit es lo que lee el director en el aviso: escribirlo en español simple, diciendo qué cambió para el cliente.
- Si un cambio de la app se hace en otra línea (ej. `main`), llevarlo también a `prueba-apk` para que se pueda revisar ahí.

## Otras reglas
- Datos de clientes y cifras: nunca en el repositorio (es público). Van en Firestore con reglas (`firestore.rules`).
- Reglas de Firestore: se publican con la API de firebaserules (ruleset + release `cloud.firestore`).
- Diseño: dos temas, **oscuro (negro) por defecto, SIEMPRE** (pedido del director, 12/2026: la paleta original, negro, gris, blanco, rojo #E30613 como acento) y **blanco** (fondo #F4F5F7, tarjetas blancas, texto #1A1D21). Cada persona pasa a blanco con el botón de abajo a la derecha (`dashboard/tema.js`, clave `cm_tema_v2`, se acuerda en su navegador). Cualquier cartel o capa propia (como la compuerta de ubicación) debe fijar sus colores según `data-theme` y nunca mezclar variables de un tema con las del otro (texto oscuro sobre fondo oscuro). Todo color gris o de estado que se escriba en un módulo nuevo debe usar las fichas `--kt-/--kb-/--kl-HEX` de `dashboard/tema.css` (texto/fondo/borde; valor oscuro = el hex original) o las variables `--s-*` de `sobrio.css`, para que el tema blanco funcione; los módulos nuevos cargan `tema.css` y `tema.js` al final del `<head>`. Esquinas rectas. Excepción: las teles (`pantalla.*`, muro de récords) y el chinche rojo del mapa quedan siempre en su estilo de marca.
- Texto para el usuario en español rioplatense/boliviano, simple y directo. Cada tablero tiene su parte en `dashboard/manual.html`.
- Pendientes en `dashboard/PENDIENTES.md`.
