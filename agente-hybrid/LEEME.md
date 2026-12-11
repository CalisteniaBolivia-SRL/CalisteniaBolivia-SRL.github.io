# Agente de Hybrid y Xtreme

Corre en la computadora donde está Xperto. Lee los CSV `xperto_*.csv` de la carpeta de Documentos (solo lectura), calcula
totales por mes, por día y saldo por cobrar (sin nombres de clientes) y los envía al centro de mando cada 10 minutos
si algún archivo cambió. Nunca toca Xperto.

1. Instalar Node.js (versión 18 o más nueva) si no está.
2. Copiar esta carpeta a la computadora. Copiar `hx-config.ejemplo.json` como `hx-config.json` y pegar el token
   (te lo pasa Dirección por privado; NO se sube a GitHub).
3. Probar una vez: `node hx-agente.js --una-vez`. Debe decir «Enviado: {"ok":true,…}».
4. Dejarlo corriendo: `node hx-agente.js` (o programarlo al iniciar Windows con el Programador de tareas).

Mientras las exportaciones de Xperto sigan siendo por tarea programada, el dato llega con ese ritmo.
