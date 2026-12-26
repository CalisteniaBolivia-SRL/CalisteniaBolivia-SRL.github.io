/* Reglamentación para urbanizar, por país. La muestra buscador-inmuebles.html?m=urb («Reglas y mínimos»).
   Cada regla: [tema, qué dice, de dónde sale, link, firme]. firme = true si se leyó en la norma; false = por confirmar con abogado, contador o municipalidad.
   Lo que entra en la cuenta (lote mínimo y lo que se cede) está en PAISES.<país>.urb de buscador-logica.js. Leído el 26/12/2026. */
(function () {
    "use strict";
    var PY = "https://paraguay.justia.com/nacionales/leyes/ley-3966-feb-8-2010/gdoc", SC = "https://www.gmsantacruz.gob.bo/pdf/Codigo_de_Urbanismo_y_Obras_TOMO_II.pdf";
    window.URB_LEYES = {
        py: { ambito: "Rige en todo el país. Cada municipalidad puede pedir más.", reglas: [
            ["Lote mínimo", "360 m² en zona urbana. La municipalidad puede exigir lotes más grandes.", "Ley 3966/10, art. 227", PY, true],
            ["Calles", "Calles de 16 m de ancho y avenidas de 32 m como mínimo, con veredas. Frente a una ruta nacional, calle paralela.", "Ley 3966/10, art. 229", PY, true],
            ["Lo que se cede", "Además de las calles, para plazas y edificios públicos: 7 % desde 3 hectáreas.", "Ley 3966/10, art. 247, modificado por la Ley 4198/10", PY, true],
            ["Entre 2 y 3 hectáreas", "Se cede 5 %: figura en el texto original; falta confirmar que la modificación lo mantuvo. La cuenta lo usa.", "Ley 4198/10", null, false],
            ["Qué se presenta", "Título, condiciones de dominio, impuesto inmobiliario al día, informe pericial, planos y estudio ambiental (Ley 294/93).", "Ley 3966/10, arts. 241 y 242", PY, true],
            ["Quién aprueba", "Primero la Intendencia, en forma provisoria, y después la Junta Municipal. La Ley 5346/14 da 60 días a cada una; en la práctica puede tardar más.", "Ley 3966/10, arts. 245 y 246", PY, true],
            ["Obras a cargo nuestro", "Marcar los lotes, abrir las calles, desagüe y transferir las áreas públicas.", "Ley 3966/10, art. 246", PY, true],
            ["Vender en cuotas", "Solo con el loteamiento aprobado. El contrato lleva los datos de esa aprobación.", "Ley 3966/10, art. 250", PY, true],
            ["Agua y luz", "Qué servicios exige cada municipalidad antes de vender.", "Consultar en la municipalidad", null, false],
            ["Impuestos", "IVA de los inmuebles: 5 % sobre el 30 % del precio, o sea 1,5 % de cada venta.", "Ley 6380/19, arts. 85 y 90", "https://impuestospy.com/impuestos/ley-n-6380-2019-8/", true],
            ["Impuesto a la ganancia", "La cuenta usa 10 % (IRE). Confirmar el régimen que corresponde.", "Confirmar con el contador", null, false]] },
        bo: { ambito: "Son las reglas del municipio de Santa Cruz de la Sierra. Warnes, Cotoca, La Guardia, Porongo, Montero, El Torno y Portachuelo tienen las suyas: no las encontramos publicadas, hay que pedirlas en cada alcaldía.", reglas: [
            ["Dónde se puede", "Solo dentro del área urbana homologada. Tierra rural hay que incorporarla antes al área urbana.", "Código de Urbanismo y Obras, Tomo II, arts. 253 a 279", SC, true],
            ["Lo que se cede", "Como máximo 40 % del terreno entre calles y áreas públicas: 17 % para áreas verdes y equipamiento (nunca menos de 12 %) y el resto para vías.", "Código de Urbanismo, modificado por la Ley 1869/2026", SC, true],
            ["Lote mínimo", "150 m² con 6 m de frente en media densidad (Z4.1); 300 m² con 10 m de frente en baja densidad (Z4.2). En esquina, 250 y 450 m².", "Código de Urbanismo, art. 307", SC, true],
            ["Tamaño del proyecto", "Menor hasta 10 hectáreas, mediana de 10 a 15 y mayor desde 15. Los más grandes piden más estudios.", "Código de Urbanismo, arts. 253 a 279", SC, true],
            ["Terrenos de hasta 10.000 m²", "Si están en zona ya consolidada siguen un trámite especial.", "Código de Urbanismo, arts. 253 a 279", SC, true],
            ["Obras a cargo nuestro", "Luz, agua, cloaca o planta de tratamiento, desagüe pluvial, hidrantes, calles abiertas y niveladas, y árboles.", "Código de Urbanismo, art. 276", SC, true],
            ["Manzanos", "Entre 50 y 300 m por lado.", "Código de Urbanismo, arts. 253 a 279", SC, true],
            ["Impuesto a las transacciones", "La cuenta usa 3 % de cada venta (IT). Confirmar cuál corresponde a la venta de lotes.", "Confirmar con el contador", null, false],
            ["Impuesto a la ganancia", "La cuenta usa 25 % (IUE).", "Confirmar con el contador", null, false]] }
    };
})();
