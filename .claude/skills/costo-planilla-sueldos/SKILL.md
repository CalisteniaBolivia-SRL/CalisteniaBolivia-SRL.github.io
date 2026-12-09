---
name: costo-planilla-sueldos
description: Cómo sacar, mes por mes y por sucursal, el costo de la planilla de sueldos y salarios (Oficina, Atc, Entrenadores, Limpieza) desde la planilla principal del punto de equilibrio (P.E.). Usar cuando Dirección o Administración pidan el costo de sueldos, el costo por sede, el punto de equilibrio por sucursal, o cuando haya que revisar/arreglar el lector de sueldos del Tablero de sedes (dashboard/puntos-logica.js, dashboard/sedes.js).
---

# Costo de la planilla de sueldos, mes por mes (y por sucursal)

Palabras del director: en la planilla principal del P.E., en la **cuarta hoja** («3.Planilla Sueldo») hay arriba hipervínculos.
**El primero («Link de Detalle») se obvia.** Los demás (Oficina, Atc, Entrenadores, Limpieza) llevan al detalle de cada
planilla: ahí hay que escarbar y buscar el dato para sacar cuánto cuesta cada mes.

## REGLAS (no se rompen)
- **Nada de esto va al repositorio (es público):** ni IDs de planillas o carpetas de Drive, ni enlaces, ni nombres de
  personas, ni montos. Se leen en el momento y se muestran; en Firestore solo se guardan montos por sucursal.
- Bolivia y Paraguay son gemelas: el mismo lector sirve a los dos; cada país tiene su propia planilla P.E. (`pe_config/archivos`
  y `py_pe_config/archivos`). Si Paraguay no tiene el mismo formato, queda el aviso.
- Solo se lee. Nunca se edita una planilla de Administración.

## Pasos
1. **Abrir la planilla P.E.** (la que tiene Dirección en Drive; buscar por título «P.E. Calistenia Company Bolivia 2026»,
   o la que esté enlazada en el centro de mando). Ir a la hoja **«3.Planilla Sueldo»**.
   - Esa hoja trae una fila por área (Oficina, Atc, Entrenadores, Limpieza) y una columna por mes (Enero…Diciembre).
     Es lo que **falta pagar**, no siempre el costo real: por eso se baja al detalle.
2. **Sacar los hipervínculos de las filas de arriba** (están en celdas de las primeras 8 filas, en orden, con rótulos
   «Link de Detalle», «Link Oficina», «Link Atc», «Link Entrenadores», «Link Limpieza»). Ignorar el primero. En el código:
   `PUNTOS.areasDe(filas)` los empareja por orden.
2b. **Atajo (lo primero que se prueba): la pestaña «Resumen» de cada enlace** (Oficina, Atc, Entrenadores). Tiene una fila por
   mes (Importe bruto, Neto a pagar o Planilla total) y, en Atc y Entrenadores, **una columna por sucursal** a la derecha.
   Es el costo mes por mes ya armado. En el código: `PUNTOS.resumenSueldos(grilla, sedes, hoy)` (el mes de hoy o el último
   anterior con dato). Oficina no trae sucursales: queda como común. Limpieza puede traer su «Hoja 1» vacía.
   Si el área no tiene «Resumen», se sigue con el Historial (paso 3).
3. **Cada enlace abre un índice (pestaña «Historial», a veces escrita «Histrorial»)** con una fila por mes:
   `Mes · N° · ID archivo (Google Sheets) · Hoja planilla · Col. importe · Col. neto a pagar · Hoja pagos · Columnas de pago · Pagado manual`.
   Solo los meses con ID tienen archivo. En el código: `PUNTOS.indiceMeses(grilla)` y `PUNTOS.mesDelIndice(idx, hoy)`
   (el mes de hoy; si no está, el último anterior).
4. **Abrir el archivo del mes** y leer la hoja que dice el índice. Cambia por mes («Pago final», «Pagos», «Consolidado»,
   «Sueldos»…). Cada fila es una persona con su **sucursal** (Atc, Limpieza) o su monto por sucursal (Entrenadores).
   El costo del mes = suma de la columna de **neto a pagar** (letra indicada en el índice; si falta, la de importe).
   En el código: `PUNTOS.sueldosMes(grilla, sedes, colNeto, colImporte)` → `{ porSede, comun }`.
5. **Armar el costo por sucursal:** si el mes tiene archivo, se usa lo del archivo (los reemplazos sin sucursal quedan
   como común del área); si todavía no, se toma el total del área del P.E. y se reparte con la proporción del último mes
   leído. En el código: `PUNTOS.aplicarSueldos(filas, resultados)`; la orquestación está en `leerPlanilla` de `dashboard/sedes.js`.
6. **Mes por mes:** repetir para cada mes con archivo en el índice y sumar las cuatro áreas. Lo común (Oficina, sin
   sucursal) se reparte en partes iguales entre las sucursales (`PUNTOS.repartirPE`).

## Cómo leer los archivos desde una sesión de Claude
- Con el conector **Google Drive**: `search_files` con `'<idCarpeta>' in parents and trashed = false` lista los archivos; el
  `contentSnippet` trae las pestañas casi completas (`read_file_content` solo da muestras de las hojas grandes). La carpeta
  de sueldos tiene una subcarpeta por área (Oficina, Atención al Cliente, Entrenadores, Limpieza) con un archivo por mes.
- En el navegador del centro de mando solo se leen los archivos compartidos como **«Cualquier persona con el enlace · Lector»**
  (CSV de Google: `…/gviz/tq?tqx=out:csv&sheet=<hoja>`). Si no abre, el tablero avisa y esa área se reparte en partes iguales.

## Particularidades de cada área (vistas en la planilla de oct–dic 2026)
- **Oficina:** sin sucursales. Hoja de pagos con cargos (director, gerentes, administración, contabilidad, etc.). Todo es común.
- **Atc (Atención al Cliente):** hoja de sueldos con columnas `N°, Sucursal, Datos de Personal, Básico, Adelanto, Bono, Abono de Reemplazo,
  Descuento, Multa, Snack, Sueldo, Bono Viático, Total`. Hay filas «Reemplazo» sin sucursal. Una hoja «Resumen» trae prorrateos, descuentos y multas (no sumar).
- **Limpieza:** archivo semanal (Semana 1…5) con un cuadro «Sucursal · Monto · Porcentaje» por mes y el total del mes arriba (consolidado).
  Hay un cuadro por semana: usar el consolidado del mes, no sumar semanas y consolidado a la vez.
- **Entrenadores:** hojas «Consolidado» (por entrenador, sin sucursal) y **«Mancomunado»**: `ENTRENADOR · MONTO · SUCURSAL · Importe Total`,
  y a la derecha el resumen por sucursal. **El costo por sucursal de Entrenadores sale de «Mancomunado», no de «Consolidado».**
  El lector ya lo hace: si la hoja del índice no trae sucursales, prueba «Mancomunado» y luego «Hoja 1» (resumen por sucursal) con `PUNTOS.sueldosMancomunado`.
- Los totales («Total», «TOTAL») y los renglones sin importe no se suman.

## Al terminar
Informar al director cómo quedó en cada país (Bolivia / Paraguay), qué áreas se pudieron dividir por sucursal y cuáles
quedaron repartidas en partes iguales (y por qué: archivo sin compartir, mes sin cargar). Pendientes en `dashboard/PENDIENTES.md`.
