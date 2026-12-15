# Agente de Hybrid y Xtreme

Corre en la computadora donde está Xperto. Lee los CSV `xperto_*.csv` de la carpeta de Documentos (solo lectura) y los
manda al centro de mando cada 10 minutos si algún archivo cambió. Nunca toca Xperto.

- **Totales** (desde la v1): por mes, por día y saldo por cobrar, sin nombres.
- **Detalle completo** (desde la v2): cada venta y cada movimiento tal como lo exporta Xperto (cliente, paquete, monto,
  vendedor…). Con esto los tableros de Calistenia funcionan para Hybrid y Xtreme hasta conectar el ERP. Lo guarda la
  colección `hy_xperto`, que solo ve Dirección General. Para no mandarlo, poner `"detalle": false` en `hx-config.json`.

1. Instalar Node.js (versión 18 o más nueva) si no está.
2. Copiar esta carpeta a la computadora. Copiar `hx-config.ejemplo.json` como `hx-config.json` y pegar el token
   (te lo pasa Dirección por privado; NO se sube a GitHub). Si ya estaba instalada, basta con reemplazar
   `hx-agente.js` y `hx-agente-logica.js` y dejar el `hx-config.json` que ya tiene.
3. Probar una vez: `node hx-agente.js --una-vez`. Debe decir «Agente de Hybrid v2», «Enviado: {"ok":true,…}» y
   «Detalle enviado: N partes».
4. Dejarlo corriendo: `node hx-agente.js` (o programarlo al iniciar Windows con el Programador de tareas).

Mientras las exportaciones de Xperto sigan siendo por tarea programada, el dato llega con ese ritmo.
