# Pedidos a Servisofts · Centro de mando de Capital Corp / Calistenia

Documento para el equipo de Servisofts. Son pedidos de cambios en el S-ERP, en el MCP de Calistenia y en la publicación de las apps. No hace falta ningún dato privado nuestro para hacerlos.

## 1. Botón «Pagar con QR» en la venta de caja (S-ERP, Bolivia y Paraguay)

**Qué necesitamos:** al hacer una venta en caja y elegir el tipo de pago **QR**, el ERP muestra **nuestro QR de cobro**: el de la sucursal o, si no tiene, el general. El cajero confirma el pago con el número de transacción del comprobante del cliente.

**Cómo hacerlo (no necesita conexión con nuestro sistema, son páginas públicas):**

1. En la pantalla de venta, al elegir el tipo de pago «QR», abrir dentro de la venta (en un iframe o una ventana nueva) esta página, con el monto de la venta:
   - Paraguay: `https://calisteniabolivia-srl.github.io/qr/?c=general&p=py&m=<MONTO>`
   - Bolivia: `https://calisteniabolivia-srl.github.io/qr/?c=general&m=<MONTO>`
   - Para usar el QR propio de una sucursal, cambiar `c=general` por `s=<key_sucursal>`. La key es la del ERP, la misma que cargamos en nuestro tablero «Cobros QR».
2. La página muestra el QR vigente, el monto y los datos de la cuenta (banco, cuenta y titular). Si cambiamos el QR, se actualiza sola en un minuto.
3. Si prefieren dibujar el QR ustedes, el mismo dato está en JSON público (sin clave):
   - `GET https://firestore.googleapis.com/v1/projects/centro-de-comando-a57cf/databases/(default)/documents/cobro_qr/general`. En Paraguay, la colección es `py_cobro_qr`; para una sucursal, el documento es `suc_<key_sucursal>`.
   - Campos: `imagen` (data URL de la foto del QR), `banco`, `cuenta`, `titular`, `nit`, `nota` y `activo`. Si `activo` es `false`, usar el `general`.
4. Al confirmar un pago por QR, pedir como **obligatorio el número de transacción** del comprobante del cliente y guardarlo en el pago, para que Contabilidad lo cruce con el banco.

En Bolivia ya lo tenemos así en nuestra caja (`app-administracion`, botón «QR»). Lo que pedimos es lo mismo en el S-ERP.

## 2. Un solo ingreso: que el MCP de Calistenia no vuelva a pedir usuario y contraseña

**Problema:** el personal entra al centro de mando con su usuario del S-ERP. Después, para ver los datos de Calistenia (ventas, clientes, asistencia), `calistenia.servisofts.com/mcp/authorize` les pide **otra vez** usuario y contraseña. Para ellos es entrar dos veces.

**Lo que pedimos (cualquiera de las dos opciones):**

- **Opción A, inicio de sesión único (preferida):** que `/mcp/authorize` acepte la sesión del S-ERP que la persona ya tiene. Por ejemplo, un parámetro con el token de sesión del S-ERP (el mismo que devuelve `usuario/login`) o una cookie compartida de `servisofts.com`. Así concede el acceso sin mostrar el formulario.
- **Opción B, intercambio de token:** un endpoint `POST /mcp/token` con `grant_type=urn:ietf:params:oauth:grant-type:token-exchange` que reciba el token de sesión del S-ERP y devuelva el access y el refresh token del MCP. Nuestro puente de ingreso lo llamaría en el mismo momento del login, sin pedir nada más al usuario.

En los dos casos, los permisos tienen que ser los mismos del usuario (sus sucursales y su rol), igual que hoy.

## 3. Publicar la web de administración de Calistenia Bolivia (`app-administracion`)

**Problema:** el workflow `CI/CD SERVISOFTS - WEB` de `CalisteniaBolivia-SRL/app-administracion` compila bien la web pero no la puede copiar al servidor:
- Al leer los secretos, `id_rsa` y `config` dan «base64: invalid input»: la clave SSH guardada en el secreto `SECRET_KEY` está vencida o mal cargada.
- `ssh-keyscan -p 2222 servisofts.com` falla desde GitHub: el puerto 2222 no responde a los equipos de GitHub Actions, o el servidor cambió.
- Además, GitHub retiró `ubuntu-20.04`; ya lo cambiamos a `ubuntu-22.04`.

**Lo que pedimos:**
1. Actualizar el secreto `SECRET_KEY` del repositorio con la clave SSH vigente y su `config` (host, puerto y usuario).
2. Confirmar que el servidor acepta SSH desde GitHub Actions (o indicarnos el host y el puerto correctos).
3. Mientras tanto, publicar a mano la versión actual de `main` (`npm ci && npm run build` y copiar `build/` a la ruta de siempre). Trae el botón «QR» en la venta de paquetes.

## 4. Que el MCP de Calistenia entregue las huellas (plantillas) de los clientes habilitados

**Para qué:** en las sucursales sin molinete usamos un lector USB ZKTeco **ZK9500** en la computadora de atención al cliente (ya funciona en Equipetrol). Hoy cada cliente tiene que registrar su huella de nuevo en ese lector, aunque ya la tenga en los molinetes. Queremos usar las huellas que ya están en el sistema.

**Lo que hay hoy:** la herramienta `huellas_cliente` del MCP muestra las huellas registradas, pero **sin la plantilla**. Las plantillas están en la base del servidor ZKTeco (`get_all_huellas` / `usuario_huella`), y el servicio de Windows las carga en cada molinete en la tabla `templatev10` (ZKFinger 10).

**Lo que pedimos:**

1. **Una herramienta nueva del MCP, de solo lectura**, por ejemplo `huellas_sucursal`:
   - Entrada: `key_sucursal` y, opcionalmente, `desde` (fecha y hora) para traer solo lo que cambió.
   - Salida: las personas **habilitadas** en esa sucursal (la misma lista que se manda a los molinetes: clientes con paquete vigente y personal con permiso de molinete). Para cada una, `key_usuario` y sus huellas: número de dedo, `template` tal como se carga en `templatev10` (texto base64), `size` y fecha de la última actualización.
   - Si se usa `desde`, también las huellas **borradas** desde esa fecha (`key_usuario` y número de dedo), para quitarlas del lector.
2. **Un permiso aparte** para esa herramienta, que no tenga el resto de los usuarios del MCP. Solo lo usa la cuenta del centro de mando que atiende a los huelleros. Son datos biométricos: que cada consulta quede registrada (quién, cuándo, qué sucursal).
3. **Confirmar el formato:** que es ZKFinger 10.0 y si `template` es la plantilla del dispositivo sin cambios. El ZK9500 trabaja con ZKFinger 10 (`libzkfp.dll`), así que debería servir.

**Primero una prueba con una sola persona:** si les resulta más rápido, antes de la herramienta completa nos pueden pasar la plantilla de **una persona de nuestro equipo**, que nosotros indicamos. Con eso comprobamos que el ZK9500 la reconoce. Si no la reconoce, no hace falta seguir.

**Qué hacemos nosotros con las huellas:** las pide nuestro servidor y van directo a la computadora de la sucursal, que las guarda en su disco para comparar el dedo. No las guardamos en ninguna base nuestra. Cada computadora recibe solo las de su sucursal.

---
Contacto: Dirección de Capital Corp. Cualquier duda técnica, por este mismo repositorio.
