/* =====================================================================================================
   Escuela de ventas · contenido del manual. Un solo texto para Bolivia y Paraguay.
   Los nombres y precios de los productos NO están acá: salen en vivo del sistema de cada país.
   En los textos, {nombre} = cliente, {atc} = quien vende, {plan} / {precio} / {dia} = producto elegido.
   ===================================================================================================== */
(function (raiz) {
    "use strict";

    /* ---------- El método: 6 pasos, siempre en este orden ---------- */
    var METODO = [
        { n: 1, titulo: "Recibí con energía", que: "Sonreí, saludá por el nombre y presentate. Los primeros 10 segundos deciden si te escuchan.",
          decir: "«¡Hola {nombre}! Soy {atc}, de Calistenia. ¡Qué bueno que viniste! ¿Es tu primera vez con nosotros?»" },
        { n: 2, titulo: "Preguntá antes de ofrecer", que: "Dos o tres preguntas. Quien pregunta, dirige. No hables de precios todavía.",
          decir: "«¿Qué te gustaría lograr: bajar de peso, ganar fuerza o moverte más?» · «¿Entrenaste antes?» · «¿Qué horario te queda mejor?»" },
        { n: 3, titulo: "Recomendá UN plan", que: "No leas la lista. Con lo que te contó, elegí el plan que le conviene y decí por qué. Si das cinco opciones, se va a pensarlo.",
          decir: "«Por lo que me contás, a vos te conviene el {plan}, porque…» (uní el plan con lo que te dijo que quiere)." },
        { n: 4, titulo: "Mostrá el valor antes del precio", que: "Primero lo que recibe (clases con coach, todos los niveles, el grupo). Después el precio, dicho por día.",
          decir: "«Son clases de una hora con coach que te corrige, para todos los niveles. Sale {precio}, que son {dia} por día.»" },
        { n: 5, titulo: "Cerrá con dos opciones", que: "Nunca preguntes «¿lo querés?». Preguntá algo donde las dos respuestas son un sí. Después, callate y esperá.",
          decir: "«¿Lo pagás con QR o en efectivo?» · «¿Arrancás hoy o mañana?» · «¿Te anoto a la mañana o a la tarde?»" },
        { n: 6, titulo: "Sumá y pedí un referido", que: "Cuando ya pagó es el mejor momento: ofrecé algo más (agua, proteína, traer a alguien) y pedí un nombre.",
          decir: "«¿Con quién te gustaría entrenar? Si viene con tu código tiene descuento.» · «¿Te llevás un agua para la clase?»" }
    ];

    var REGLAS = [
        "Escuchá más de lo que hablás. La venta está en lo que el cliente te cuenta.",
        "Un plan recomendado, no la lista completa.",
        "El precio se dice una vez, con seguridad y por día. No pidas perdón por el precio.",
        "Después de la pregunta de cierre, silencio. El que habla primero, cede.",
        "Una objeción no es un «no»: es una pregunta que todavía no respondiste.",
        "No se inventan descuentos ni promos. Solo lo que está cargado en el sistema.",
        "Toda conversación termina en algo: pagó, quedó agendado con día y hora, o te dijo por qué no.",
        "Anotá el resultado en tu lista en el momento. Lo que no se anota, no se cobra en comisión."
    ];

    /* ---------- Manual por familia de producto ---------- */
    var FAMILIAS = [
        { id: "pase", titulo: "Pase de un día y semanal", corto: "La puerta de entrada",
          objetivo: "Que pruebe hoy y salga con el plan del mes. El pase no es la venta: es la muestra.",
          paraQuien: "El que viene por primera vez, el que «quiere ver cómo es», el que está de paso.",
          presentar: "«Perfecto, hoy probás la clase. Y te cuento algo: si al salir te gustó, lo que pagaste hoy te lo tomo a cuenta del mes.» (Solo si esa promo está activa; si no: «al salir te muestro cómo te conviene seguir».)",
          preguntas: ["¿Es tu primera vez en calistenia?", "¿Viniste a probar o ya tenés ganas de entrenar seguido?", "¿Cuántas veces por semana pensás venir?"],
          argumentos: ["Con el pase conoce al coach, al grupo y la sucursal sin compromiso.", "Hacé la cuenta con él: con {pases} pases de un día ya pagó el mes entero.", "Al terminar la clase está contento y con energía: ese es el momento de ofrecer el mes."],
          objeciones: [["Solo quiero probar", "«Claro, para eso es. Probá tranquilo y al salir te cuento cómo seguir sin pagar cada día.»"], ["Vengo poco, me conviene pagar por día", "«Hagamos la cuenta: si venís {pases} veces en el mes ya pagaste el plan mensual, y con el plan podés venir todos los días.»"]],
          cierre: "Al salir de la clase: «¿Qué te pareció? … Genial. ¿Te dejo activo el mes para que sigas esta semana, o preferís arrancar el lunes?»",
          sumar: "Agua o bebida para la clase. Y el dato para volver a llamarlo: nombre y teléfono siempre.",
          whatsapp: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Gracias por entrenar con nosotros hoy. ¿Qué te pareció la clase? Si te gustó, con el {plan} entrenás todo el mes sin pagar cada día. ¿Te lo dejo listo?",
          errores: ["Cobrar el pase y dejarlo ir sin hablarle al salir.", "No pedirle el teléfono.", "Vender el pase a alguien que ya dijo que quiere entrenar seguido."] },

        { id: "mensual", titulo: "Plan del mes", corto: "El producto principal",
          objetivo: "Que arranque hoy. Es el plan que más se vende: tenés que poder explicarlo en 20 segundos.",
          paraQuien: "El que quiere entrenar seguido, el que ya probó una clase, el que vuelve después de un tiempo.",
          presentar: "«Con el {plan} entrenás todo el mes, las veces que quieras, con coach en cada clase. Sale {precio}: son {dia} por día.»",
          preguntas: ["¿Qué querés lograr en estos primeros 30 días?", "¿Qué horario te queda mejor, mañana o tarde?", "¿Vas a venir solo o con alguien?"],
          argumentos: ["Clases de una hora, guiadas por un coach: no entrena solo ni tiene que saber qué hacer.", "Para todos los niveles: se empieza desde cero y cada uno avanza a su ritmo.", "El precio por día es menos que un almuerzo o un refresco.", "Si el plan da acceso a varias sucursales, decilo: puede entrenar cerca de la casa y del trabajo."],
          objeciones: [["Está caro", "«Te entiendo. Mirá: son {dia} por día, con coach y clases todos los días. ¿Lo dejamos activo hoy?»"], ["Lo voy a pensar", "«¡Claro! ¿Qué es lo que te hace dudar: el precio o el horario?» Resolvé eso y volvé a cerrar."], ["No sé si voy a poder", "«A todos nos pasa al principio. Empezás desde cero y el coach te acompaña. ¿Probamos este mes?»"]],
          cierre: "«¿Lo pagás con QR o en efectivo?» Si duda: «¿Arrancás hoy o mañana?»",
          sumar: "Antes de cobrar, ofrecé el plan largo: «Por un poco más te llevás dos meses y te ahorrás {ahorro}». Después de cobrar: agua, proteína y el referido.",
          whatsapp: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Te cuento: con el {plan} entrenás todo el mes con coach, las veces que quieras, por {precio} (son {dia} por día). ¿Te lo dejo activo hoy o mañana?",
          errores: ["Decir el precio antes de preguntar qué quiere lograr.", "Ofrecer tres planes parecidos a la vez.", "Terminar con «cualquier cosa me avisás»."] },

        { id: "largo", titulo: "Planes largos (2 meses, trimestral, semestral, anual)", corto: "Sube el ticket y asegura al cliente",
          objetivo: "Que el que ya decidió entrenar pague más meses hoy. Es la venta que más le sirve a él y a la sucursal.",
          paraQuien: "El que ya entrena y renueva, el que tiene una meta (bajar de peso, una fecha, un evento), el que ya dijo «quiero ser constante».",
          presentar: "«Los resultados de verdad se ven a partir del segundo mes. Por eso te conviene el {plan}: pagás {precio} y te ahorrás {ahorro} contra pagar mes a mes.»",
          preguntas: ["¿Para cuándo te gustaría ver el cambio?", "¿Te pasó de pagar un mes, cortar y volver a empezar?", "¿Preferís asegurar el precio de hoy por más tiempo?"],
          argumentos: ["El ahorro, dicho en plata: «te ahorrás {ahorro}».", "Se asegura el precio de hoy aunque después suba.", "No tiene que acordarse de renovar cada mes: no corta el ritmo.", "El compromiso hace que venga más: el que paga más meses falta menos."],
          objeciones: [["Es mucha plata junta", "«Es verdad que hoy pagás más, pero por mes te sale {mes}. ¿Lo vemos con tarjeta o QR?»"], ["¿Y si después no puedo venir?", "Explicá solo lo que la empresa permite (prórroga o congelar, según las reglas de tu sucursal). No prometas lo que no está aprobado."], ["Prefiero probar un mes", "«Perfecto. Te dejo el mes y antes de que venza te llamo para pasarte al largo con el ahorro.» Y agendalo."]],
          cierre: "«¿Te dejo el de {meses} meses con el ahorro o preferís el mensual?» (dos opciones, las dos son venta).",
          sumar: "Ofrecelo SIEMPRE antes de cobrar un mensual, y siempre en cada renovación. Es una sola frase.",
          whatsapp: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Como venís entrenando bien, te conviene el {plan}: {precio} y te ahorrás {ahorro} contra pagar mes a mes. ¿Te lo dejo listo?",
          errores: ["No ofrecerlo «porque es caro»: eso lo decide el cliente, no vos.", "Decir solo el precio total sin decir el ahorro ni cuánto sale por mes."] },

        { id: "duo", titulo: "Planes para dos, amigos y familia", corto: "Dos clientes en una venta",
          objetivo: "Que traiga a alguien. El que entrena acompañado falta menos y renueva más.",
          paraQuien: "El que viene con pareja, amigo o familiar; el que dice «no me animo solo»; el que pregunta por descuento.",
          presentar: "«¿Con quién te gustaría entrenar? Con el {plan} entran los dos por {precio}: cada uno paga {persona}.»",
          preguntas: ["¿Tenés a alguien que también quiera empezar?", "¿Venís con tu pareja, un amigo o alguien de tu familia?", "¿Le escribimos ahora para que arranquen juntos?"],
          argumentos: ["El precio por persona es más bajo que el plan individual.", "Entrenar con alguien es más divertido y cuesta menos faltar.", "Es la mejor respuesta a «está caro»: en vez de bajar el precio, sumás una persona."],
          objeciones: [["Tengo que preguntarle", "«Dale, escribile ahora y lo dejamos listo. ¿Cómo se llama?» Si no contesta: reservá con fecha y volvé a llamar."], ["Mi amigo no sabe nada de ejercicio", "«Mejor: empiezan desde cero los dos y el coach los acompaña.»"]],
          cierre: "«¿Me das el nombre y el teléfono de la otra persona y los dejo activos hoy?»",
          sumar: "Anotá siempre los datos de las dos personas: son dos clientes para renovar el mes que viene.",
          whatsapp: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 ¿Te animás a entrenar con alguien? Con el {plan} entran dos por {precio}, cada uno paga {persona}. ¿Con quién vendrías?",
          errores: ["Registrar solo al que paga y perder el contacto del acompañante.", "Venderlo a una sola persona para «hacerle precio»."] },

        { id: "fidelidad", titulo: "Planes de fidelidad", corto: "Premio al que no corta",
          objetivo: "Que renueve antes de que venza. El precio de fidelidad es un premio, no un descuento para cualquiera.",
          paraQuien: "Solo el cliente que cumple la condición del plan (viene entrenando seguido o compró varios meses). El sistema dice quién.",
          presentar: "«{nombre}, como venís entrenando constante te ganaste el precio de fidelidad: {precio} en vez del precio normal. Es para vos por ser constante.»",
          preguntas: ["¿Cómo te sentís con tus avances?", "¿Qué fue lo que más te costó este mes?", "¿Renovamos hoy para que no pierdas el precio?"],
          argumentos: ["Es un reconocimiento: se lo ganó, no se le regala a todos.", "Si corta, pierde la condición y vuelve al precio normal.", "Renovando antes no pierde ni un día de entrenamiento."],
          objeciones: [["Renuevo cuando venza", "«Si renovás antes, los días se suman: no perdés nada y asegurás tu precio.» (Decilo solo si en tu sucursal funciona así.)"], ["Este mes ando corto", "«Te entiendo. ¿Te lo reservo hasta el viernes para que no pierdas la fidelidad?» Agendá el día."]],
          cierre: "«¿Te lo renuevo ahora o pasás mañana antes de la clase?»",
          sumar: "Es el mejor cliente para ofrecerle el plan largo y pedirle referidos: ya está convencido.",
          whatsapp: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Por tu constancia tenés tu precio de fidelidad: {plan} a {precio}. Tu plan vence pronto, ¿te lo renuevo hoy para que no pierdas el beneficio?",
          errores: ["Dárselo a quien no cumple la condición: eso es una falta y se controla.", "Esperar a que venza para llamar."] },

        { id: "reactivacion", titulo: "Reactivación (el que dejó de venir)", corto: "Recuperar al que ya nos conoce",
          objetivo: "Que vuelva esta semana. Ya nos conoce: es más fácil que un cliente nuevo.",
          paraQuien: "El cliente con el plan vencido que está en tu lista. Solo para ellos: es un precio para volver.",
          presentar: "«{nombre}, ¡te extrañamos! Para que vuelvas te guardé el {plan}: {precio} por el mes. Es solo para quienes ya entrenaron con nosotros.»",
          preguntas: ["¿Qué te hizo dejar de venir?", "¿Seguís entrenando por tu cuenta?", "¿Qué tendría que pasar para que vuelvas esta semana?"],
          argumentos: ["Primero escuchá por qué se fue: ahí está la venta. No discutas.", "Lo que avanzó no se pierde del todo: en dos semanas recupera el ritmo.", "El precio es por pocos días y es personal."],
          objeciones: [["Me quedó lejos / cambié de trabajo", "«¿Por dónde andás ahora? Te busco la sucursal y el horario que te quede mejor.»"], ["Tuve una mala experiencia", "Escuchá sin interrumpir, pedí disculpas, anotá y pasáselo a tu jefa. Después: «Dame la oportunidad de que sea distinto.»"], ["Ahora no tengo plata", "«Te entiendo. ¿Para qué fecha te queda mejor? Te guardo el precio hasta ese día.» Agendá."]],
          cierre: "«¿Te reservo tu lugar para mañana o pasado?»",
          sumar: "Si vuelve con alguien, mejor: ofrecé el plan para dos.",
          whatsapp: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Hace rato no te vemos y te extrañamos. Para que vuelvas te guardé el {plan} a {precio}. ¿Te reservo tu lugar para esta semana?",
          errores: ["Ofrecer este precio a clientes nuevos o activos.", "Llamar una sola vez: la venta suele salir en el segundo o tercer contacto.", "Insistir sin escuchar por qué se fue."] },

        { id: "convenio", titulo: "Convenios con empresas y universidades", corto: "Precio por pertenecer",
          objetivo: "Vender bien el beneficio y traer a los compañeros. Un convenio bien trabajado son muchos clientes de un solo lugar.",
          paraQuien: "SOLO quien demuestra que pertenece a una empresa o institución con convenio vigente.",
          presentar: "«¿Trabajás o estudiás en alguna empresa con convenio? … ¡Buenísimo! Por ser de {empresa} tenés precio especial: {precio}.»",
          preguntas: ["¿En qué empresa o universidad estás?", "¿Tenés tu credencial o un comprobante?", "¿Cuántos compañeros tuyos podrían venir?"],
          argumentos: ["Es un beneficio que la empresa ya consiguió para ellos: solo tienen que usarlo.", "Pueden venir en grupo al salir del trabajo.", "Cada compañero que trae es un cliente más para vos."],
          objeciones: [["No tengo la credencial acá", "«No hay problema: mandame una foto y te lo dejo activo.» Sin comprobante no se vende el convenio."], ["Mi empresa no está en la lista", "«Hoy te dejo con el plan del mes y aviso para que vean un convenio con tu empresa.» Y pasá el dato a tu jefa."]],
          cierre: "«Mostrame tu credencial y te lo activo ahora. ¿QR o efectivo?»",
          sumar: "Pedí el contacto de Recursos Humanos o de un compañero: un convenio se trabaja en grupo.",
          whatsapp: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Por ser de {empresa} tenés precio de convenio: {precio} por el mes. Solo necesito tu credencial. ¿Te lo activo hoy?",
          errores: ["Venderlo sin comprobante. Es falta grave: se controla venta por venta.", "No anotar la empresa en la venta."] },

        { id: "personalizado", titulo: "Entrenamiento personalizado", corto: "El servicio de más valor",
          objetivo: "Vender el servicio más caro a quien de verdad lo necesita. No se vende por precio: se vende por resultado y atención.",
          paraQuien: "El que tiene una meta concreta y fecha, el que tuvo una lesión, el que no se anima al grupo, el que tiene poco tiempo y quiere aprovecharlo.",
          presentar: "«Para lo que vos querés lograr, lo más rápido es el personalizado: un coach solo para vos, con un plan armado para tu objetivo y corrigiéndote cada ejercicio.»",
          preguntas: ["¿Qué querés lograr y para cuándo?", "¿Tenés alguna lesión o algo que te limite?", "¿Probaste entrenar solo o en grupo? ¿Qué te faltó?"],
          argumentos: ["Atención uno a uno: todo el tiempo del coach es para él.", "Plan hecho a medida, no una clase general.", "Avanza más rápido y con menos riesgo de lastimarse.", "Presentá al coach por su nombre y su formación (está en el sistema)."],
          objeciones: [["Es mucho más caro que el grupal", "«Sí, porque es otro servicio: un coach solo para vos. ¿Probamos un mes y medimos el avance?»"], ["No sé si lo necesito", "«Empecemos por tu objetivo: ¿para cuándo lo querés? Si es para esa fecha, en grupo vas a tardar más.»"]],
          cierre: "«¿Te presento al coach hoy y coordinamos el primer horario?»",
          sumar: "Es el cliente ideal para suplementos, siempre con la recomendación del coach.",
          whatsapp: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Por lo que me contaste de tu objetivo, te conviene el entrenamiento personalizado: un coach solo para vos y un plan a tu medida. ¿Coordinamos tu primera sesión?",
          errores: ["Ofrecerlo a todos: se ofrece a quien tiene un motivo.", "Prometer resultados con fecha («bajás 10 kilos en un mes»)."] },

        { id: "ninos", titulo: "Niños y campamentos", corto: "Le vendés a los padres",
          objetivo: "Que el padre o la madre inscriba hoy. Compra el adulto: hablale de seguridad, disciplina y horario.",
          paraQuien: "Padres con hijos en la edad del programa (la edad está en la descripción del paquete).",
          presentar: "«Es un programa pensado para chicos de esa edad: aprenden disciplina, se mueven y están cuidados por coaches. Sale {precio} el mes.»",
          preguntas: ["¿Cuántos años tiene?", "¿Hizo algún deporte antes?", "¿Qué horario les queda bien a ustedes?"],
          argumentos: ["Seguridad primero: grupos por edad y coaches a cargo.", "Disciplina, coordinación y menos pantalla.", "Los cupos son limitados (decilo solo si es verdad)."],
          objeciones: [["¿No es peligroso?", "«Se trabaja con el peso del cuerpo y por edades, siempre con coach. ¿Querés venir a ver una clase?»"], ["Tengo que hablarlo en casa", "«Claro. ¿Te reservo el cupo hasta mañana y te escribo a la tarde?»"]],
          cierre: "«¿Lo inscribimos hoy para que arranque esta semana?»",
          sumar: "El padre que espera es un cliente: ofrecele su plan para entrenar a la misma hora.",
          whatsapp: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Te cuento del {plan}: actividad para chicos, con coaches, por {precio}. ¿Te reservo un cupo?",
          errores: ["Inscribir fuera de la edad indicada.", "Prometer cupo sin confirmarlo."] },

        { id: "promos", titulo: "Promociones con fecha (cumpleaños, referido, temporada)", corto: "Motivo real para decidir hoy",
          objetivo: "Usar la promo para cerrar HOY. Una promo sin fecha de fin no vende.",
          paraQuien: "Quien cumple la condición: cumple años, viene con código de referido, o estamos en la fecha de la campaña.",
          presentar: "«Justo ahora tenemos {plan}: {precio}. Es hasta {fecha}.» (La fecha tiene que ser la real de la campaña.)",
          preguntas: ["¿Te recomendó alguien? ¿Tenés su código?", "¿Cuándo cumplís años?", "¿Arrancás dentro de la fecha de la promo?"],
          argumentos: ["La fecha de fin es el motivo para decidir hoy, pero tiene que ser verdad.", "Con referido: gana el que viene y gana el que lo trajo.", "El cumpleaños es el mejor día para llamar: nadie corta a quien lo felicita."],
          objeciones: [["¿Y después cuánto sale?", "Decí el precio normal sin miedo: «Después es el plan del mes a su precio. Por eso te conviene entrar ahora.»"], ["¿Me la guardás?", "«Te la reservo hasta mañana a tal hora.» Y cumplí: llamá a esa hora."]],
          cierre: "«La promo vence el {fecha}. ¿Lo dejamos activo hoy?»",
          sumar: "Al que entra por promo, agendá la renovación desde el primer día: el segundo mes es donde se gana.",
          whatsapp: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Tenemos {plan} a {precio}, solo hasta {fecha}. ¿Te lo dejo reservado a tu nombre?",
          errores: ["Decir «última oportunidad» cuando no lo es: la gente deja de creernos.", "Usar una promo vieja que ya no está en el sistema.", "Dar la promo a quien no cumple la condición."] },

        { id: "suplementos", titulo: "Suplementos", corto: "Venta de mostrador",
          objetivo: "Sumar a la venta del plan y a cada visita. Se vende preguntando por el objetivo, no recitando la etiqueta.",
          paraQuien: "El que entrena seguido, el que pregunta «qué puedo tomar», el que sale cansado de la clase.",
          presentar: "«¿Estás tomando algo para acompañar el entrenamiento? Mucha gente que busca {objetivo} usa {producto}. Te muestro cómo se toma.»",
          preguntas: ["¿Qué buscás: ganar músculo, recuperarte mejor o tener más energía?", "¿Ya tomaste alguno? ¿Cuál te gustó?", "¿Tenés alguna alergia o tomás algún medicamento?"],
          argumentos: ["Proteína: ayuda a llegar a la proteína del día y a recuperarse después de entrenar.", "Creatina: de lo más estudiado para fuerza; se toma todos los días.", "Decí cómo se prepara y cuántas porciones trae: el precio por porción convence.", "Si no sabés algo, preguntale al coach delante del cliente: da confianza."],
          objeciones: [["Eso hace mal", "«Es un alimento, no un remedio. Si tenés alguna condición de salud, consultalo antes con tu médico.»"], ["En otro lado está más barato", "«Acá te llevás el original y te explicamos cómo tomarlo. ¿Te lo llevás hoy con la clase?»"]],
          cierre: "«¿Te llevás el de chocolate o el de vainilla?»",
          sumar: "El momento es al pagar el plan y al salir de la clase. Tené el producto a la vista.",
          whatsapp: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Para acompañar tu entrenamiento tenemos {plan} a {precio}. ¿Te lo separo para tu próxima clase?",
          regla: "Prohibido prometer que cura, previene enfermedades o reemplaza un remedio. No se recomienda a menores, embarazadas ni a quien tiene una enfermedad: «consultalo con tu médico».",
          errores: ["Leer la lista de beneficios de la etiqueta como si fueran promesas.", "Vender sin preguntar para qué lo quiere."] },

        { id: "cuidado", titulo: "Cintas, vendas y cuidado deportivo", corto: "Lo necesita cuando le duele",
          objetivo: "Tenerlo a mano en el momento justo: se vende solo cuando el cliente lo necesita.",
          paraQuien: "El que se queja de una molestia, el que entrena fuerte, el que pregunta al coach por una lesión.",
          presentar: "«Para esa molestia mucha gente usa esta cinta para sostener la zona mientras entrena. El coach te muestra cómo ponerla.»",
          preguntas: ["¿Dónde sentís la molestia?", "¿Ya lo viste con un médico o fisio?"],
          argumentos: ["Da sostén y seguridad para seguir entrenando.", "Se lo lleva en el momento, no tiene que ir a buscarlo a otro lado."],
          objeciones: [["¿Esto me cura?", "«No cura: ayuda a sostener. Si el dolor sigue, hacete ver.»"]],
          cierre: "«¿Te la llevás ahora y el coach te la coloca?»",
          sumar: "Si la molestia es seria, lo correcto es recomendar al médico. Eso también construye confianza.",
          whatsapp: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Tenemos {plan} a {precio} para acompañarte en el entrenamiento. ¿Te la separo?",
          regla: "No somos médicos: no se diagnostica ni se promete alivio. Dolor fuerte o que no pasa = «hacete ver».",
          errores: ["Hacer de médico."] },

        { id: "ropa", titulo: "Poleras y artículos de la marca", corto: "El cliente que nos lleva puestos",
          objetivo: "Que se la lleve el que ya está orgulloso de entrenar acá. Cada polera en la calle es publicidad.",
          paraQuien: "El que renueva, el que logró algo (su primera dominada), el que sube fotos entrenando, el que cumple años.",
          presentar: "«Ya sos parte del equipo, te falta la polera. ¿Cuál es tu talle?»",
          preguntas: ["¿Qué talle usás?", "¿Es para vos o para regalar?"],
          argumentos: ["Pertenencia: es la polera del equipo, no una remera cualquiera.", "Sirve de regalo.", "Si hay pocas, decilo (solo si es verdad)."],
          objeciones: [["Después la compro", "«Te separo tu talle hasta el viernes. ¿Te la llevás con la renovación?»"]],
          cierre: "«¿Te la llevás puesta o te la envuelvo?»",
          sumar: "Ofrecela junto con la renovación o el plan largo.",
          whatsapp: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Llegaron las {plan} a {precio}. ¿Te separo tu talle?",
          errores: ["Tenerlas guardadas donde nadie las ve."] }
    ];

    /* Paraguay y Bolivia venden también bebidas y snacks en caja: van como guía corta (el stock está en el tablero Snacks). */
    var SNACKS = { titulo: "Bebidas y snacks de caja", corto: "La venta más fácil del día",
        puntos: ["Se ofrece a TODOS al cobrar y al salir de la clase: «¿Te llevás un agua?». Una pregunta, sin insistir.",
            "Ofrecé de a dos: «¿Agua o isotónica?» vende más que «¿querés algo?».",
            "Lo que está a la vista y frío se vende. Lo guardado, no.",
            "Sumá al final: «¿Algo más para después de entrenar?» (proteína, barra).",
            "Cada producto que sale se cobra y se registra en el momento: el stock se controla."] };

    /* ---------- ¿Qué le ofrezco? ---------- */
    var SITUACIONES = [
        { id: "nuevo", texto: "Viene por primera vez y quiere ver cómo es", familia: "pase", luego: "mensual", consejo: "Que pruebe hoy. Tu venta es al salir de la clase: el plan del mes." },
        { id: "decidido", texto: "Es nuevo y ya quiere entrenar seguido", familia: "mensual", luego: "largo", consejo: "Plan del mes hoy. Antes de cobrar, una frase del plan largo con el ahorro." },
        { id: "acompanado", texto: "Viene con alguien o no se anima solo", familia: "duo", luego: "mensual", consejo: "Plan para dos. Pedí los datos de las dos personas." },
        { id: "renueva", texto: "Ya entrena y se le vence el plan", familia: "fidelidad", luego: "largo", consejo: "Si cumple la condición, su precio de fidelidad. Y ofrecé el plan largo: ya está convencido." },
        { id: "vencido", texto: "Dejó de venir (plan vencido)", familia: "reactivacion", luego: "duo", consejo: "Primero preguntá por qué se fue. Después, el precio para volver, con fecha." },
        { id: "pase", texto: "Viene pagando por día", familia: "mensual", luego: "pase", consejo: "Hacé la cuenta de cuántos pases pagan el mes. Es tu cliente más fácil de subir." },
        { id: "empresa", texto: "Trabaja o estudia en un lugar con convenio", familia: "convenio", luego: "duo", consejo: "Pedí el comprobante. Preguntá cuántos compañeros pueden venir." },
        { id: "meta", texto: "Tiene una meta con fecha o una lesión", familia: "personalizado", luego: "largo", consejo: "Personalizado. Si no puede pagarlo, plan largo para que tenga tiempo de lograrlo." },
        { id: "hijo", texto: "Pregunta por su hijo o hija", familia: "ninos", luego: "mensual", consejo: "Programa de niños, y el plan para el padre o la madre a la misma hora." },
        { id: "cumple", texto: "Cumple años o viene con código de referido", familia: "promos", luego: "largo", consejo: "Su promo, con la fecha real. Agendá la renovación desde hoy." }
    ];

    /* ---------- Objeciones: respuesta corta para tener a mano ---------- */
    var OBJECIONES = [
        { dice: "Está caro", idea: "No bajes el precio: achicalo.", responde: "«Te entiendo. Son {dia} por día, con coach y clases todos los días. ¿Lo dejamos activo hoy?»", plan: "Si sigue: ofrecé el plan para dos o el plan largo, donde el precio por mes baja." },
        { dice: "Lo voy a pensar", idea: "Hay una duda que no dijo. Buscala.", responde: "«¡Claro! Para ayudarte a pensarlo: ¿qué es lo que te hace dudar, el precio o el horario?»", plan: "Resolvé esa duda y cerrá otra vez. Si igual se va: día y hora para volver a hablar." },
        { dice: "No tengo tiempo", idea: "El tiempo es prioridad, no reloj.", responde: "«Justamente por eso son clases de una hora. ¿Qué horario te queda mejor, antes o después del trabajo?»", plan: "Mostrale los horarios de la sucursal que le queda cerca." },
        { dice: "Tengo que consultarlo con mi pareja", idea: "Sumá a la pareja a la venta.", responde: "«Perfecto. ¿Y si vienen los dos? Tenemos plan para dos y sale menos por persona.»", plan: "Si no: «¿Le escribimos ahora?» o reservá hasta mañana con hora." },
        { dice: "No sé si voy a poder / nunca hice ejercicio", idea: "Tiene miedo, no dudas del precio.", responde: "«A todos nos pasa al principio. Se empieza desde cero y el coach te acompaña en cada ejercicio.»", plan: "Ofrecé probar una clase hoy." },
        { dice: "Me queda lejos", idea: "Buscale una solución concreta.", responde: "«¿Por dónde vivís o trabajás? Veamos qué sucursal y horario te quedan mejor.»", plan: "Si el plan da acceso a varias sucursales, es el argumento." },
        { dice: "Ya voy a otro gimnasio", idea: "No hables mal del otro.", responde: "«¡Qué bueno que ya entrenás! Esto es distinto: clases guiadas con el peso del cuerpo. ¿Probás una clase y comparás?»", plan: "Pase de un día y llamalo al salir." },
        { dice: "Ahora no tengo plata", idea: "No es un no: es un cuándo.", responde: "«Te entiendo. ¿Para qué fecha te queda mejor? Te lo dejo agendado.»", plan: "Anotá el seguimiento con fecha. Llamá ese día." },
        { dice: "Viajo / el mes que viene empiezo", idea: "Asegurá la fecha.", responde: "«Perfecto. ¿Qué día volvés? Te llamo ese día y arrancás.»", plan: "Seguimiento con fecha. Si hay promo vigente, decí hasta cuándo dura." },
        { dice: "¿Me hacés un descuento?", idea: "No se inventan precios.", responde: "«El precio es el mismo para todos. Lo que sí puedo es mostrarte cómo te sale menos: con el plan para dos o el plan largo.»", plan: "Nunca prometas un precio que no está en el sistema." },
        { dice: "Me lesioné", idea: "Primero la persona.", responde: "«Uy, ¿qué te pasó? Lo importante es que te recuperes. ¿El médico te dijo cuándo podés volver?»", plan: "Agendá para esa fecha. Si puede entrenar adaptado: personalizado." },
        { dice: "No me contesta / me clavó el visto", idea: "Tres intentos, tres canales.", responde: "Llamada, WhatsApp y otra llamada en otro horario. Mensaje corto: «{nombre}, ¿te llamo en otro momento? Decime cuándo te queda bien.»", plan: "Después del tercer intento sin respuesta, anotá «no contesta» y seguí con el próximo." }
    ];

    /* ---------- Mensajes de WhatsApp listos ---------- */
    var MENSAJES = [
        { titulo: "Primer contacto (preguntó por redes o por la web)", texto: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Vi que preguntaste por las clases. Contame, ¿qué te gustaría lograr? Así te recomiendo el plan que más te conviene." },
        { titulo: "Después de la primera clase", texto: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 ¿Qué tal la clase de hoy? Para que sigas esta semana sin pagar cada día, te dejo el plan del mes. ¿Lo activamos?" },
        { titulo: "Renovación (vence en estos días)", texto: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Tu plan vence en estos días y venís entrenando muy bien. ¿Te lo renuevo hoy para que no cortes el ritmo?" },
        { titulo: "Se quedó pensando", texto: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Quedamos en hablar hoy. ¿Pudiste verlo? Si te quedó alguna duda del precio o los horarios, te la resuelvo ahora." },
        { titulo: "No atendió la llamada", texto: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Te llamé recién y no te encontré. ¿A qué hora te queda bien que te llame?" },
        { titulo: "Dejó de venir", texto: "¡Hola {nombre}! Soy {atc} de Calistenia 💪 Hace unos días no te vemos y queríamos saber si está todo bien. ¿Te busco un horario que te quede más cómodo?" },
        { titulo: "Pedir un referido (después de pagar)", texto: "¡Gracias por confiar en nosotros, {nombre}! 💪 ¿Con quién te gustaría entrenar? Pasale mi contacto: si viene de tu parte tiene descuento." },
        { titulo: "Cumpleaños", texto: "¡Feliz cumpleaños, {nombre}! 🎉 Todo el equipo de Calistenia te manda un abrazo. Tenemos un regalo para vos: pasá por caja o escribime y te cuento." },
        { titulo: "Bienvenida (recién pagó)", texto: "¡Bienvenido al equipo, {nombre}! 💪 Soy {atc}. Tu plan ya está activo. Cualquier cosa que necesites, me escribís a mí. ¿Qué día venís a tu primera clase?" }
    ];

    /* ---------- Práctica: situaciones reales. correcta = índice de la mejor respuesta. ---------- */
    var PRACTICA = [
        { caso: "Entra alguien nuevo y pregunta: «¿Cuánto sale el mes?»", opciones: ["Le digo el precio de todos los planes.", "«Te cuento enseguida. Antes, ¿qué te gustaría lograr?»", "«Depende, ¿cuánto querés gastar?»"], correcta: 1, porque: "Primero preguntás. Con lo que te cuente, recomendás un plan y recién ahí das el precio." },
        { caso: "El cliente dice: «Está caro».", opciones: ["Le ofrezco un descuento para que no se vaya.", "Le digo que es el precio y no se puede hacer nada.", "Le digo el precio por día y vuelvo a preguntar si lo activamos."], correcta: 2, porque: "No se inventan descuentos. El precio se achica diciéndolo por día y se vuelve a cerrar." },
        { caso: "Ya le explicaste el plan y le gustó. ¿Cómo cerrás?", opciones: ["«¿Lo pagás con QR o en efectivo?»", "«¿Te interesa?»", "«Cualquier cosa me avisás.»"], correcta: 0, porque: "Cierre con dos opciones: las dos respuestas son una venta." },
        { caso: "Dice: «Lo voy a pensar».", opciones: ["«Dale, te espero.»", "«¿Qué es lo que te hace dudar: el precio o el horario?»", "Le repito todos los beneficios otra vez."], correcta: 1, porque: "Detrás de «lo pienso» hay una duda sin decir. Hay que encontrarla y resolverla." },
        { caso: "Un cliente va a pagar el plan del mes. Antes de cobrar…", opciones: ["Cobro rápido antes de que se arrepienta.", "Le ofrezco en una frase el plan largo con el ahorro.", "Le ofrezco todos los suplementos."], correcta: 1, porque: "El plan largo se ofrece siempre antes de cobrar el mensual. Es una frase y sube el ticket." },
        { caso: "Alguien pide el precio de convenio pero no tiene credencial.", opciones: ["Se lo vendo igual, es una venta.", "Le pido una foto del comprobante; sin eso, plan normal.", "Le digo que no puede entrenar."], correcta: 1, porque: "El convenio solo se vende con comprobante. Venderlo sin comprobante es falta grave." },
        { caso: "Un cliente nuevo pregunta por el precio de reactivación que vio un amigo.", opciones: ["Se lo doy para cerrar la venta.", "Le explico que es para quienes ya entrenaron y le ofrezco el plan que le conviene.", "Le digo que esa promo no existe."], correcta: 1, porque: "Cada precio tiene su condición. Se dice la verdad y se ofrece el plan correcto." },
        { caso: "Viene pagando el pase de un día por cuarta vez.", opciones: ["Le cobro el pase, es lo que pidió.", "Le hago la cuenta: con unos pases más ya pagó el mes entero.", "Le digo que no puede pagar más por día."], correcta: 1, porque: "El que paga por día es el cliente más fácil de pasar al plan del mes." },
        { caso: "Llamás a un cliente vencido y te dice que tuvo una mala experiencia.", opciones: ["Le explico que no fue culpa nuestra.", "Escucho sin interrumpir, pido disculpas, anoto y aviso a mi jefa.", "Le ofrezco la promo rápido para cambiar de tema."], correcta: 1, porque: "Primero la persona. Sin escuchar no hay venta posible, y la queja tiene que llegar a quien la resuelve." },
        { caso: "El cliente pregunta si la creatina le cura el dolor de rodilla.", opciones: ["«Sí, ayuda con todo.»", "«No es un remedio. Para ese dolor, hacete ver. La creatina es para fuerza.»", "«No sé, llevala y probá.»"], correcta: 1, porque: "Nunca se promete que un suplemento cura. Decir la verdad es lo que da confianza." },
        { caso: "Acaba de pagar y está contento. ¿Qué hacés?", opciones: ["Le doy el recibo y paso al siguiente.", "Le pregunto con quién le gustaría entrenar y le ofrezco un agua.", "Le explico todas las reglas del gimnasio."], correcta: 1, porque: "Después de pagar es el mejor momento para el referido y la venta de mostrador." },
        { caso: "Llamaste y no atendió.", opciones: ["Lo marco como «no interesado».", "Le mando un WhatsApp corto y lo vuelvo a llamar en otro horario.", "No lo llamo más."], correcta: 1, porque: "Tres intentos por tres canales. La mayoría de las ventas sale después del segundo contacto." },
        { caso: "Terminó la conversación y no compró.", opciones: ["«Bueno, cuando quieras venís.»", "Dejo agendado día y hora para volver a hablar y lo anoto en mi lista.", "No anoto nada, no fue venta."], correcta: 1, porque: "Toda conversación termina en algo. Sin fecha y sin anotar, ese cliente se pierde." },
        { caso: "Una madre pregunta por actividad para su hijo de 10 años.", opciones: ["Le digo el precio y los horarios.", "Le hablo de seguridad, coaches y disciplina, y le ofrezco su plan a la misma hora.", "Le digo que es para adultos."], correcta: 1, porque: "Compra el adulto: seguridad primero. Y el padre que espera también es cliente." },
        { caso: "No hay ninguna promo cargada y el cliente pide una.", opciones: ["Invento una «por hoy» para cerrar.", "Le digo la verdad y le muestro cómo le sale menos: plan para dos o plan largo.", "Le digo que vuelva cuando haya promo."], correcta: 1, porque: "Solo se ofrece lo que está en el sistema. Hay formas reales de que le salga menos." }
    ];

    var API = { METODO: METODO, REGLAS: REGLAS, FAMILIAS: FAMILIAS, SNACKS: SNACKS, SITUACIONES: SITUACIONES, OBJECIONES: OBJECIONES, MENSAJES: MENSAJES, PRACTICA: PRACTICA };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.ESCUELA = API;
})(typeof window !== "undefined" ? window : this);
