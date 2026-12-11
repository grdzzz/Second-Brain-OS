# Changelog

## 3.12.1 — Chats y hojas siempre empiezan de cero, más claros y ordenados
- **Arreglado: el recuadro fantasma en los widgets.** Al pasar de página con la rueda del ratón, el
  brillo de la tarjeta que tenías debajo se quedaba dibujado encima de la página nueva. Ahora el
  brillo sigue a la tarjeta que de verdad está bajo el puntero, o desaparece.
- **Chat con Claude:**
  - **Al abrirlo siempre empieza un chat nuevo.** Los anteriores siguen en la lista de la izquierda.
  - **Pantalla de inicio:** «¿En qué te ayudo?», botones para elegir el tipo de chat (Todo el SO,
    Calendario, Estudios…), preguntas de ejemplo que se envían con un clic y «Seguir con…» con tus
    3 últimos chats.
  - **Lista ordenada por fechas** (Hoy, Ayer, Últimos 7 días…), con buscador, botón grande «Nuevo
    chat», icono de color de cada tipo y la última frase de cada chat.
  - Cabecera más limpia: tipo de chat, instrucciones, renombrar y «+» para empezar otro.
- **Chuletas y resúmenes:**
  - **Al abrirlo siempre empieza en «Nueva hoja»** con las dos opciones: chuleta o resumen. Cada
    una lleva un dibujo de cómo queda.
  - **«Mis hojas» siempre a la izquierda,** ordenada por fechas, con buscador y filtro Todo /
    Chuletas / Resúmenes. Cada hoja dice cuántas versiones tiene.
  - **Hoja nueva en 3 pasos:** 1. añade tus apuntes (subir, biblioteca o pegar), 2. elige las caras o
    el estilo, 3. genera. El paso en el que estás se marca en color.

## 3.12.0 — Resúmenes en infografía (como el PDF de «Muntatge físic de la xarxa»)
- **Los resúmenes ahora son visuales.** Claude ya no solo escribe texto: también usa dibujos,
  diagramas y bloques de colores, y la app los dibuja con su propio motor, así que se ven siempre
  igual y no se pueden romper.
  - **Portada:** título grande, subtítulo, unos cables de colores que se abren hacia cada sección y
    botones para saltar a cada una.
  - **Secciones numeradas con un color cada una** y un icono de onda, igual que en el PDF.
  - **Bloques:** tarjetas con mini dibujos (cable, fibra, ondas, wifi, servidor…), comparaciones
    lado a lado, barras (por ejemplo categorías Cat), pasos con barra de color, diagramas de nodos
    (unicast, broadcast, estrella, anillo…), capas, línea de tiempo, «anatomía» de un nombre como
    100BASE-TX, avisos de idea, cuidado y truco, y tablas.
  - **Calculadoras que funcionan:** por ejemplo la de canaletas (te da 280,33 mm² como el PDF);
    cambias los números y el resultado se recalcula al momento.
  - **Test al final:** de 6 a 8 preguntas; pulsas una respuesta y te marca si está bien o mal y te
    explica por qué.
- **Exportar «Infografía (.html)»:** se abre en cualquier navegador con el test y las calculadoras
  funcionando, y se puede imprimir a PDF. El PDF y el Markdown de siempre siguen disponibles (solo
  texto).
- **Puedes volver al estilo de antes:** en los ajustes del resumen, «Estilo» → «Clásico».
- **Chat con Claude (Estudios):** cuando le pides que te explique algo, también usa estos bloques
  visuales.

## 3.11.0 — Jarvis, tu IA local (sin gastar tokens)
- **Nueva app: Jarvis.** Un asistente personal que vive dentro del Segundo Ordenador y **no llama a
  Claude**: todo lo responde con código local a partir de tus datos reales, así que no gasta tokens.
  - **Tu día:** «qué tengo hoy / mañana / esta semana / el viernes». Al abrirlo te hace un resumen:
    lo siguiente que tienes, entregas próximas, próximo examen y media.
  - **Deberes y tareas:** lo pendiente del Planificador y de tus deberes de Google Calendar.
    - «Apunta una tarea de Xarxes para el viernes» la crea con fecha.
    - «He hecho la tarea de Xarxes» la marca como hecha. Si es un deber de Google, te lleva a Notas y
      deberes para ponerlo en gris con ✅.
  - **Exámenes y notas:** próximos exámenes (Planificador y calendario), tu media y tu nota por
    asignatura desde la hoja de Calificaciones.
  - **Calendario y notas:** «crea un evento quedada el sábado a las 17:00», «apunta una idea: …»,
    «busca subnetting».
  - **Memoria a largo plazo:** «recuerda que…», «qué recuerdas de mí», «olvida que…». Nunca guarda
    contraseñas, datos bancarios ni de salud, y para olvidar pide confirmación. Tiene un panel
    «Perfil y memoria» con tu edad, estudios, centro e intereses, que rellenas tú.
  - **Te cuida:** si dices que estás agobiado o cansado, primero te pregunta cómo estás y te ofrece
    ver solo lo urgente o una pausa de 5 minutos.
  - **Atajos:** abre apps («abre el calendario») y arranca un Pomodoro («pon un pomodoro de 25 min
    de Xarxes»).
  - **Voz opcional:** lee las respuestas en voz alta con la voz de tu propio equipo, sin internet.
  - Si algo no se puede responder con tus datos, lo dice y te ofrece «Preguntar a Claude (usa
    tokens)». Solo se usa si lo pulsas tú.
  - Nunca se inventa fechas, notas ni exámenes: si no está en tus datos, lo dice.

## 3.10.1 — Notas en tres columnas, Biblioteca tipo Finder y Calendario macOS
- **Notas en tres columnas** (en ventanas anchas), como la app Notas: a la izquierda Todas, Favoritas,
  tus carpetas y etiquetas con su número de notas; en medio la lista; a la derecha el editor. En
  ventanas estrechas vuelve a dos columnas con el selector de siempre.
- **Biblioteca tipo Finder**: en la vista de iconos, cada documento es una hoja con la esquina doblada
  y una franja de color con su tipo (PDF en rojo, Word en azul, imagen, texto); las fotos muestran su
  miniatura. El nombre va debajo, en dos líneas. La vista de lista usa los mismos iconos en pequeño.
- **Calendario estilo macOS**: el día de hoy en un círculo rojo, cuadrícula más fina, días en
  minúscula con el número debajo, línea de «ahora» roja y eventos con barra de color y título del
  mismo color. En la vista Mes, los números van arriba a la derecha y los días de otros meses salen
  atenuados.
- **Transiciones al cambiar de pestaña o de vista** (Planificador, Flashcards, Errores, Módulos,
  vistas del Calendario): el contenido entra con un fundido y un pequeño desplazamiento. Solo cuando
  cambias de pestaña de verdad, nunca en los redibujados normales.
- **Degradado en los bordes con scroll**: las listas, el chat y las páginas se desvanecen suavemente
  por el borde cuando hay más contenido por ver, y el degradado desaparece al llegar al final. Las
  zonas con cabecera fija solo se desvanecen por abajo.
- **Centro de control**: los selectores de Efectos y Animaciones ya no se montan ni se cortan. Van
  debajo de su etiqueta y ocupan todo el ancho, con tres botones iguales.

## 3.10.0 — Widgets perfectamente fluidos y apps con interior macOS
- **Widgets, transformación nueva**:
  - Plegar o desplegar el panel ya no redibuja el escritorio: los iconos, los chips y los widgets no
    repiten su animación ni parpadean.
  - El mismo panel de cristal cambia de posición y tamaño reales, con su sombra (antes se recortaba y
    «saltaba» al final). El contenido nuevo se revela desde la esquina y el anterior se desvanece.
    Todo va en una sola línea de tiempo con la curva fluida de Apple (abrir ≈ 560 ms, cerrar ≈ 420 ms).
  - Si pulsas a mitad, la animación se invierte desde donde está.
  - Mientras dura no se dispara nada más: el brillo del ratón se pausa, no salen etiquetas, se
    desactivan los efectos al pasar el ratón por debajo y la paginación y el ajuste a pantalla esperan.
  - La columna central mantiene su ancho con el panel plegado, así que no se recoloca nada.
  - Con animaciones desactivadas, el cambio es instantáneo.
- **Interior de las apps al estilo macOS** (sistema de componentes común):
  - Cabeceras con escala tipográfica de Apple (título grande, título, encabezado, cuerpo y pie).
  - Barras laterales translúcidas en Notas, Biblioteca, Chat y Asistentes, con la fila seleccionada
    en el color de acento.
  - Listas agrupadas con separadores finos, cifras redondeadas en las estadísticas y barras de
    desplazamiento finas.
  - Estados vacíos con un icono brillante del color de cada app.
- **Por app**:
  - **Chat**: burbujas tipo Mensajes; Claude a la izquierda, con su marca, en una tarjeta de cristal.
  - **Concentración**: el temporizador es una esfera de reloj con 60 marcas. Cabe entera sin scroll.
  - **Flashcards**: la tarjeta da la vuelta al mostrar la respuesta.
  - **Planificador**: columnas y tarjetas tipo Recordatorios.

## 3.9.1 — Widgets que se transforman y escritorio sin scroll
- **El botón de widgets se transforma en el panel**: ya no aparece un panel nuevo. El mismo cristal
  crece de forma fluida desde la pastilla hasta el tamaño final (curva «fluida» de Apple), con los
  widgets apareciendo mientras crece, y al plegarlo se encoge de vuelta hasta la pastilla. La
  columna central se desliza a su sitio en vez de saltar. Quitado el icono de los cuatro cuadros:
  la pastilla es ahora «Widgets · N activos» con su flecha, y crece un poco al pasar el ratón.
- **Escritorio sin scroll en el ordenador**: la columna central (reloj, buscador, chats, semana y
  accesos rápidos) se ajusta sola al alto de la pantalla, reduciéndose en proporción si hace falta.
  Los widgets se agrupan en **páginas que caben enteras** (como las pilas de widgets de Apple): se
  cambia de página con la rueda del ratón o con los puntos, con un deslizamiento vertical.
- **Arreglado**: al pulsar un botón que desaparece (cerrar un panel, redibujar una lista, abrir una
  ventana encima), el brillo que sigue al ratón se quedaba un momento flotando en el sitio antiguo.
  Ahora se va al instante y salta al botón que de verdad queda bajo el ratón. Lo mismo con las
  etiquetas de la bandeja, que se redibuja cada segundo.

## 3.9.0 — Todos los iconos estilo macOS, Ajustes nuevos y widgets animados
- **Todos los iconos al estilo macOS**, dibujados con volumen (degradados, luces y sombras):
  - **Chats con Claude** usa el destello naranja de Claude sobre fondo crema, como la app de Claude
    para Mac. La marca de Claude sale también en el título «Chats con Claude» del escritorio, en la
    barra de menús y en la isla dinámica.
  - Chuletas (hoja con subrayador), Notas y deberes (birrete), Flashcards (fichas rayadas), Simulador
    (examen con marca verde), Retos (puzle con rayo), Asistentes IA (robot), Entreno (mancuerna),
    Módulos (cuadrícula de colores), Avisos (campana) y Panel clásico (tarjetas con gráficos).
  - Cada icono tiene sus propios degradados, así no se rompen cuando una ventana está minimizada.
- **Ajustes rediseñados como los Ajustes del Sistema de macOS**: barra lateral con buscador y
  secciones con iconos de colores (Perfil, Apariencia, Escritorio y dock, Claude e IA, Google
  Calendar, Móvil y avisos, Asignaturas, Datos y copias, Rendimiento, Acerca de). Se ve una sección
  a la vez con su cabecera. El buscador encuentra ajustes por palabras («zona horaria», «idioma»,
  «copias»…) y con Intro abre el primero. En ventanas estrechas las secciones pasan a una fila arriba.
- **Botón de widgets nuevo**: cuando el panel está plegado, una pastilla de cristal con cuatro
  cuadritos de colores que laten, el número de widgets activos y una flecha. Al pasar el ratón se
  separan y se vuelven círculos. Al abrir, el panel entra con un muelle y los widgets aparecen en
  cascada; al plegarlo, sale deslizándose.
- **Arreglado Calificaciones**: salía una asignatura falsa «Asignatura» con el error «Unable to parse
  range: 'Asignatura'!A4:AJ48». Era la fila de cabecera repetida de la hoja Resumen. Ahora se saltan
  las cabeceras y cualquier fila que no sea una pestaña de asignatura (y se limpia de la caché).

## 3.8.2 — Claude corrige las preguntas abiertas y más iconos macOS
- **Simulador de exámenes**: Claude corrige tus respuestas abiertas y cortas. Da nota parcial (en
  cuartos), acepta respuestas correctas redactadas de otra forma y te dice qué está bien y qué
  falta, marcado como «Claude:». La corrección es ahora más robusta: las preguntas van numeradas y
  se acepta la respuesta de Claude aunque llegue envuelta en un objeto (antes, en ese caso, todas
  quedaban para autocorregir).
- Si Claude no puede corregir al entregar (sin conexión, límite, vista sin Claude), el resultado
  muestra **«Corregir con Claude»** para reintentarlo. Autocorregir queda solo como alternativa.
- **Más iconos al estilo macOS**: Biblioteca (libro abierto sobre naranja), Finanzas (tarjeta y
  moneda de euro sobre negro), Navegador (globo azul con cursor sobre cielo claro), Calificaciones
  (barras de colores sobre blanco), Rutina (amanecer sobre el horizonte), Errores (diana con dardo)
  y Proyectos (tablero con notas de colores).

## 3.8.1 — Iconos estilo macOS
- **Calendario** como el de macOS: icono blanco con el día de la semana en rojo y el número del día
  grande y fino (se actualiza solo cada día).
- **Planificador** como una lista de recordatorios (círculos azul, rojo y naranja con sus líneas),
  **Notas** como un bloc con la cabecera amarilla y papel rayado, **Concentración** como una esfera
  de reloj sobre negro con el tiempo del Pomodoro marcado, y **Ajustes** con un engranaje metálico
  sobre gris.
- Estos iconos ocupan todo el cuadrado, como los del sistema, y salen iguales en el dock, el
  escritorio, el lanzador, las carpetas, la barra de menús y la barra de cada ventana.
- Todas las esquinas de los iconos usan ahora la curvatura de macOS (≈22,5 %).

## 3.8.0 — Liquid Glass 2, tipografía Apple y todo lo académico en catalán
- **Todo lo académico que escribe Claude va en catalán** (lo de Inglés, en inglés). Ya lo hacían
  las chuletas, los resúmenes, los exámenes y los retos; ahora también:
  - **Notas y deberes**: lo que apunta en Google Calendar y en tu hoja va en catalán
    (p. ej. «Programació - Exercicis de bucles»; si no hay título, «Deures»).
  - **Flashcards** generadas, en el idioma de la asignatura.
  - **Chats con Claude** y **Asistentes IA**: las explicaciones, los resúmenes y ejercicios, y los
    títulos de deberes, tareas, exámenes o eventos académicos que crea con sus herramientas. La
    charla no académica puede seguir en castellano.
  - **Asistente de notas** (resumir, reorganizar, explicar) en notas académicas. «Mejorar» nunca traduce.
  - Títulos del **plan de estudio** («Repàs final», «Simulacre», «Repàs general») y la sesión de
    Pomodoro sin asignatura («Sessió d'estudi»).
  - Se cambia en Ajustes → «Idioma de todo lo académico» (catalán por defecto).
- **Liquid Glass 2**: cristal más claro, más vivo y luminoso. Todas las superficies de cristal tienen
  ahora el borde especular (antes solo en «completo») y un canto inferior que capta la luz. El dock
  y la barra de menús son más transparentes, como en macOS Tahoe. Las ventanas tienen esquinas más
  redondeadas.
- **Brillo que sigue al ratón**: al pasar por botones, chips, días de la semana, widgets y la
  bandeja, una luz suave sigue al cursor y el borde se ilumina donde la toca. Se desactiva en el
  modo rendimiento y con animaciones desactivadas.
- **Tipografía Apple**: SF Pro en Mac, iPhone e iPad (Text y Display según el tamaño, Rounded en el
  reloj y en las cifras). En los demás equipos, Inter con tamaños ópticos y el espaciado de SF.

## 3.7.3 — Ventanas más fluidas y chat «Todo el SO» arreglado
- **Arreglado «Chats con Claude» → Todo el SO**: fallaba con «at most 16 tools per call (got 22)»
  porque le pasaba todas las herramientas del sistema y Claude acepta como mucho 16 por mensaje.
  Ahora se eligen hasta 16 según lo que preguntas (calendario, tareas, estudio, avisos, notas o
  finanzas) más las básicas (fecha, buscar, abrir app). El simulador de pruebas aplica el mismo límite.
- **Maximizar, restaurar y encajar con animación** suave (antes la ventana saltaba de golpe).
- **Mosaico en cuartos**: arrastra una ventana a una esquina de la pantalla para ocupar un cuarto,
  a un lado para la mitad o arriba del todo para llenar la pantalla. La vista previa sale de la
  propia ventana y se desliza a su sitio.
- **Botón verde como en macOS**: deja el ratón encima y aparece «Mover y redimensionar» con mitades,
  llenar y los cuatro cuartos, y «Volver al tamaño anterior».
- Al arrastrar, la ventana se eleva con una sombra más profunda. Cerrar tiene una animación más
  suave (y ya no se la saltan las ventanas que acababan de abrirse).
- Nuevo atajo **Ctrl+Alt+↓**: volver al tamaño anterior. También en el menú de la app de la barra.
  Las ventanas encajadas se recolocan solas si cambia el tamaño de la pantalla.

## 3.7.2 — Dock nítido y con nombres
- **Iconos del dock nítidos al ampliarse**: cada icono se dibuja al tamaño máximo y se reduce (antes
  se dibujaba pequeño y se estiraba, por eso se veía borroso).
- **Vuelve el nombre de la app**, ahora como en macOS: una etiqueta encima del icono ampliado que se
  mueve con él. Al pasar de un icono a otro solo cambia el texto (no parpadea). Se oculta al abrir
  el menú contextual de un icono y al salir del dock.

## 3.7.1 — Dock mucho más fluido
- **Ampliación del dock como en macOS**: los iconos crecen de forma continua según lo cerca que
  esté el ratón (no a saltos), siguiéndolo con suavidad. Los vecinos se apartan para no taparse y el
  dock se ensancha con ellos. Al salir, todo vuelve a su tamaño con suavidad.
- Ya no aparece la etiqueta con el nombre de la app al pasar el ratón por el dock.
- El saltito al abrir una app se suma al aumento (ya no «salta» de tamaño al terminar).
- Sin tirones: los iconos se miden en su posición de reposo, así que crecer no cambia lo que se
  mide. Solo con ratón; con animaciones desactivadas no se amplía.

## 3.7.0 — Más Apple: barra de menús, isla dinámica y Mission Control
- **Barra de menús** arriba, como en macOS: logo (Acerca de, Ajustes, Módulos, Mission Control,
  Mostrar escritorio, Cerrar todas), el nombre de la app activa con su menú (minimizar, maximizar,
  mitad izquierda/derecha, cerrar), **Ir** (tus apps), **Ventana** (ventanas abiertas) y **Ayuda**
  (atajos de teclado). A la derecha: estado de Claude, buscar, Mission Control, Centro de control y
  la fecha y hora (abre las notificaciones). Se puede ocultar en Ajustes → «Barra de menús e isla».
- **Isla dinámica** en el centro de la barra: muestra a Claude pensando (con segundos y ondas), el
  Pomodoro en marcha (anillo y cuenta atrás) o el próximo evento si empieza en menos de 15 minutos.
  Al pulsarla abre Concentración o el Calendario.
- **Brillo de Claude**: mientras Claude trabaja, los bordes de la pantalla se iluminan con un
  degradado de colores (no aparece en el modo rendimiento ni con animaciones desactivadas).
- **Mission Control** (F3, Ctrl/⌘+↑ o el botón de la barra): todas las ventanas en mosaico con su
  nombre; pulsa una para ir a ella o Esc para salir.
- **Animaciones de ventanas**: se abren creciendo desde donde pulsaste, se minimizan con efecto
  «genio» hacia su icono del dock y vuelven igual; el icono del dock da un saltito al abrir la app.
- **Anillos de hoy** (widget nuevo, el primero): minutos de concentración, acciones de estudio y
  tareas hechas hoy, en tres anillos de colores. Solo datos reales.
- **Fondo «Dinámico»** (nuevo y primero de la lista): cambia con la hora del día (amanecer, día,
  atardecer y noche estrellada).
- Pulido general: foco de teclado visible, selección de texto con el color de acento, botones que
  se hunden al pulsar y ventanas inactivas con el título atenuado.
- Arreglado: la animación de entrada de una ventana ya no se repite al acabar el zoom o al restaurarla.

## 3.6.0 — Iconos nuevos y botón «Todas las aplicaciones»
- **Iconos rediseñados** para todas las apps: cada una tiene su propio dibujo a color por capas
  (ya no un símbolo de línea) sobre un fondo de dos tonos con brillo de cristal. Calendario muestra
  el día y la fecha de hoy; Chuletas, una hoja subrayada; Biblioteca, libros en su estante; Retos, una
  pieza de puzle con un rayo; Concentración, un cronómetro con el tiempo; Ajustes, un engranaje…
- Los mismos iconos salen en el dock, el escritorio, las carpetas, el lanzador, la barra de cada
  ventana y Módulos. Los chats especializados del escritorio llevan un bocadillo con su símbolo.
  Si cambias el icono o el color de un elemento, se respeta tu elección.
- **«Todas las aplicaciones»** en el dock (antes el logo): una cuadrícula 3×3 con los colores de tus
  apps que «respira» en reposo, crece al pasar el ratón y se convierte en una ✕ mientras el menú de
  aplicaciones está abierto. En el modo rendimiento no se anima.
- El logo sigue en la pantalla de carga y en Ajustes.

## 3.5.1 — Retos más claros, dock estable y logo integrado
- **Retos → Emparejar** rediseñado: cada concepto es una fila con su casilla al lado; las
  definiciones esperan abajo y, al pulsar una, se coloca en el concepto marcado (y salta al siguiente
  vacío). Pulsar una casilla llena la devuelve abajo; pulsar un concepto lo marca para elegir otra.
  Al comprobar, cada fila sale en verde o rojo y las falladas muestran la pareja correcta.
- **Retos → Clasificar**: al elegir un grupo ya no se «re-animan» los botones que ya estaban
  marcados (solo se anima el que acabas de pulsar), y los botones quedan alineados.
- Las clases de Retos pasan a `rx-*`: chocaban con las de Rutina (`rt-slot`, `rt-actions`).
- **Dock**: el efecto de zoom ya no tiembla al dejar el ratón en el borde de un icono (se escala el
  icono, no la zona que detecta el ratón) y la etiqueta sale por encima del icono ampliado.
- **Logo integrado**: versión con fondo transparente (`app/logo.webp`, favicon `app/favicon.png`)
  sobre un icono de cristal propio en el dock y en Ajustes, y flotando en la pantalla de carga, sin
  el cuadrado negro.

## 3.5.0 — Nueva app: Retos de repaso
- **Retos** (en Estudios, en el dock y en la Biblioteca → «Retos»): una partida de minijuegos creada
  con Claude a partir de uno o varios PDF. Subes los PDF (o eliges apuntes de la Biblioteca), escoges
  cuántos retos, la dificultad, el modo, la asignatura, el idioma y los tipos, y empieza a jugar.
- Cinco tipos de reto, pensados para entender y relacionar (no para memorizar frases):
  **Emparejar** (concepto ↔ definición, función o dato), **Ordenar** (fases, pasos, capas…),
  **Clasificar** (cada elemento en su grupo), **Completar** (texto con huecos y banco de palabras con
  trampas) y **El intruso** (cuál no encaja y por qué).
- Tras cada reto: «Comprobar», qué tienes bien y mal, la solución y una explicación. Puntos, racha
  de retos perfectos y modo **contrarreloj** opcional (60 s por reto, puntos extra por rapidez).
- Al final: % de aciertos, puntos, temas a repasar y el detalle de cada reto. Los retos por debajo
  del 75 % van al cuaderno de **Errores**. «Jugar otra vez» vuelve a barajar todo sin gastar Claude.
- Solo se llama a Claude una vez por set (al crearlo); jugar y corregir se hace en el dispositivo.
  El contenido sale en catalán (o en inglés en la asignatura de Inglés).

## 3.4.0 — Flashcards ordenadas por asignatura y tema
- **Mazos** ahora agrupa las tarjetas por asignatura y, dentro, por tema. Arriba hay un filtro por
  asignatura (Todas · cada asignatura · Sin asignatura) con cuántas tarjetas tiene y cuántas tocan
  hoy; la app recuerda el último filtro en ese dispositivo.
- Repasar como quieras: **una asignatura entera** («Repasar asignatura»), **un solo tema** (pulsa
  su tarjeta) o **varios temas juntos** (márcalos con la casilla → «Repasar selección»). «Repasar
  las que fallo» también respeta la asignatura elegida. Durante el repaso se ve qué estás repasando.
- Para ordenarlas: en el «⋯» de cada tema, **Renombrar tema** (si pones el nombre de otro tema se
  juntan), **Mover a otra asignatura** y **Ver sus tarjetas**.
- En **Tarjetas** hay filtros por asignatura y tema, con «Repasar estas».

## 3.3.0 — Material de estudio en catalán
- Las **chuletas**, los **resúmenes** y los **exámenes de práctica** se escriben enteros en
  catalán, aunque los apuntes estén en castellano: títulos («# Resum: …»), apartados, ejemplos,
  tablas, «Idea per recordar-ho», abreviaturas (q=que, x=per, tb=també…), enunciados, opciones,
  Cert/Fals, la corrección de Claude y las respuestas del chat de la chuleta o el resumen.
- Lo de la asignatura de **Inglés** (Anglès / Inglés / English) se escribe en inglés.
- Lo que se imprime dentro del material también va en catalán: la leyenda del subrayado (Idea clau,
  Terme, Definició, Exemple, Fórmula / dada, Compte!), el pie «Pàgina n» del PDF y la cabecera
  «Cara n» de la chuleta. Los símbolos que el PDF no puede dibujar ya no salen en castellano.
- Ajustes → Inteligencia artificial → **Idioma del material de estudio**: Catalán (predeterminado),
  Castellano o el mismo de los apuntes. Cada chuleta, resumen o examen puede cambiarlo («Idioma del
  material» en ⚙ / «Idioma del examen» al crearlo). Los menús de la app siguen en castellano.

## 3.2.0 — Uso de Claude, siempre a la vista
- Nuevo indicador abajo a la izquierda (como en Claude desktop) con dos filas: **5 h** (sesión
  actual) y **Sem.** (semana), cada una con lo gastado y cuándo se restablece (↻). Al pulsarlo se
  abre el panel «Uso de Claude» con el detalle (peticiones, tokens estimados, a qué hora empezó la
  sesión y cuándo se restablece) y un enlace al uso oficial en claude.ai.
- Claude no deja que las apps lean el porcentaje real de tu plan, así que se cuenta lo que gasta
  esta app (≈ 4 caracteres = 1 token, lo enviado más lo recibido) en las mismas ventanas: una
  sesión de 5 h que empieza con la primera petición y una semana de 7 días, o el día y la hora de
  restablecimiento que pongas en «Ajustar el contador» (los ves en claude.ai → Ajustes → Uso).
- Si pones un tope propio (por sesión o semanal), las filas muestran una barra con el %. Si Claude
  devuelve de verdad «límite de uso alcanzado», el indicador se pone en rojo hasta que se restablece.
- En pantallas de menos de 1024 px el indicador no cabe junto al dock: el uso sale en el Centro de
  control («Uso de Claude», que abre el mismo panel).

## 3.1.1 — Logo nuevo
- Nuevo logo: un cerebro de cristal con capas de notas dentro y un anillo de luz (`app/logo.webp`,
  favicon `app/favicon.png`, icono de iPhone `assets/iphone-icon.png`). Sale en la pantalla de carga
  (con el halo en tonos cian a juego), en el botón de Aplicaciones del dock y en Ajustes.
- Se quitan el logo anterior (`app/logo.svg`) y sus variantes de `assets/`.

## 3.1.0 — Chuletas y resúmenes, separados
La app «Resúmenes» pasa a llamarse **Chuletas y resúmenes** y ofrece dos herramientas distintas:
- **Chuleta**: texto plano, sin ningún formato, para copiar a mano. Tú eliges las caras; cada cara
  tiene como máximo 52 líneas y cada línea 72 caracteres **sin contar espacios** (las tres cifras
  se pueden cambiar en ⚙ y guardar como predeterminadas). Claude la llena al 95-100 % con la máxima
  información. La vista previa muestra cada cara línea a línea, numerada, tal como se cuenta
  (lo que se pasa sale en rojo y las líneas libres quedan a la vista), con «Ajustar con Claude» si
  no cabe y «Llenar con más información» si sobra sitio. Exporta a PDF (una cara por página) y TXT.
- **Resumen**: documento de estudio con el estilo de los PDF del estudiante: título y subtítulo,
  secciones en banda azul, apartados, viñetas con el término en negrita, analogías, tablas con
  cabecera azul y filas alternas, pasos numerados, recuadro «Idea para recordarlo» y subrayado
  por colores (idea clave, término, definición, ejemplo, fórmula/dato, ¡ojo!) con su leyenda.
  Sin límite de páginas: las palabras necesarias para entender todos los conceptos y métodos.
  Exporta a PDF con formato, página web (.html imprimible) y Markdown.
- Pantalla de inicio con las dos opciones explicadas, lista filtrable (Todo / Chuletas /
  Resúmenes), acciones rápidas propias de cada tipo y «Hacer chuleta/resumen de estos apuntes».
- Biblioteca: «Crear chuleta» y «Crear resumen». Claude (`open_summarizer`) recibe `mode`.
- Se elimina la calibración de letra manuscrita (el espacio ahora es el que indica el estudiante).
  Los datos anteriores se conservan y se abren como chuletas.

## 3.0.3 — Arreglo: Simulador de exámenes
- Las respuestas elegidas en los exámenes de práctica volvían a no verse: desde 3.0 la regla de superficie de tarjetas de `glass.css` (`.win-body :is(…,.opt,…)`) pisaba `.opt.sel/.right/.wrong`, así que la opción se guardaba pero no se resaltaba. Ahora la elegida se marca con el acento y la letra (A–D) en una pastilla de color; en Tarjetas se ven otra vez acierto/fallo en verde/rojo. También se restauran `.doc-card.sel` y `.wday.today` dentro de ventanas.
- Test e2e nuevo (`tests/os.mjs` 8f) que comprueba que la selección se ve.

## 3.0.2 — Logo integrado
- Nuevo logo de la app (`app/logo.svg`, el mismo que el icono de iPhone de `assets/`).
- Pantalla de carga rediseñada: logo con brillo suave y ligera flotación, nombre «Second Brain», barra de progreso animada y el mensaje de estado (respeta «reducir movimiento»).
- El botón «Aplicaciones» del dock usa el logo; la cabecera de Ajustes lo muestra junto a la versión; favicon SVG.

## 3.0.1 — 2026-12-05
- «Chat con Claude» has its own icon (`chatspark`: speech bubble with a sparkle) and a multi-colour
  tile (indigo → violet → pink → peach) everywhere: desktop, dock, launcher, window title
  (`tileCls()` in shell/apps.js → `.t-chat`).
- Folders redone iOS-style: tinted glass square showing mini icons (real colour + glyph) of the
  first four apps inside, empty slots as faint squares; light-theme variant.

## 3.0.0 — 2026-12-05 — Liquid Glass redesign
- New design layer `app/glass.css` (loaded last): Apple-style look for every app without touching
  module logic. Colours only through new tokens (`--fill-1..3`, `--stroke`, `--stroke-2`, `--hi`,
  `--well`, `--seg-on`, `--card-bg`, `--card-shadow`) for dark and light. No new backdrop-filter
  (perf mode stays blur-free).
- Windows: macOS traffic lights on the LEFT (close · minimise · zoom, glyphs on hover, grey when the
  window is inactive), icon + title centred, deeper shadow, spring open animation.
- Controls: capsule buttons (glass secondary, gradient primary with glow, press-in), rounded inputs
  with focus ring, custom select chevron, Apple check boxes, iOS switches, segmented controls and
  tabs as iOS pills (the chosen pill pops right after a click — `html.seg-anim`, ui.js).
- Surfaces: glass cards with top highlight, larger titles, empty states with a tinted icon tile,
  rounder dialogs (sheet animation), menus and palette.
- Toasts: small capsules at the top centre like iOS, at most two at a time.
- Desktop: widgets with an icon badge + colour per widget and big numbers, «Lo siguiente» empty
  state with its title, phone carousel dots; quick actions and Claude chats as glass capsules with
  coloured icon badges; glossier app icons; dock magnification (macOS-style); clock gradient.
- Icons: optical stroke weight by size (bolder small, finer large).
- Notas y deberes: Google setup laid out as step tiles.
- Removed the «Ciberseguridad» and «Empresa» Claude chats (old chats with them keep working with the
  general profile).

## 2.12.0 — 2026-12-05
- **Navegador** (new app, kind `browse`): Safari/Google-style start page in Liquid Glass (gradient
  wordmark, glass search pill, Google | Preguntar a Claude toggle, favourite tiles, recent searches,
  saved research), browser toolbar (back/forward/home, address pill, Claude/Google mode button).
- In the **Claude desktop app** it drives the app's real built-in browser through the host MCP server
  `host:claude_browser` (`preview_start` opens a tab and returns its `tabId`; `navigate` and
  `get_page_text` act on that tab). «Preguntar a Claude» runs a `sample` agent with two page tools
  (`buscar_en_google`, `abrir_pagina`, https only, read-only: no forms/sign-ins/purchases), shows the
  steps live, streams the answer, lists the sources it really opened, saves it as research and to
  Notas. Typing a URL or tapping a favourite opens it in the built-in browser plus a reading view
  («Resumir con Claude», «Guardar en Notas»). The person can use that browser pane themselves.
- Everywhere else (phone, claude.ai in a browser) host servers are not available: searches open
  Google in a new tab and «Preguntar a Claude» opens a Claude chat (`claude.ai/new?q=`) asking for a
  web search with cited sources; the answer can be pasted back to save it.
- Manifest: new mcp entry `host:claude_browser` (preview_start, navigate, get_page_text, read_page, find).

## 2.11.0 — 2026-12-04
- **Rutina** (new app, mobile first; kinds `habits` + `habitlog`): daily checklist grouped Mañana /
  Tarde / Noche with big tap targets, progress ring, «hecho a las…» (and «¡a tu hora!» for habits with a
  target time), 7-day history with streaks 🔥, «Añadir hábito» (name, emoji, colour, target time, days,
  several times per day each with its own window), edit / delete (history kept). Defaults: levantarse
  a tu hora (07:00), lavarse la cara ×2 (mañana, noche), lavarse los dientes ×2 (después de comer,
  antes de dormir).
- Reminders (`core/routine.js`): 1–3 per slot at pseudo-random times inside its window that change
  every day (seeded by date+habit+slot), only while the slot is unticked; shown by the notifier
  (category «Rutina diaria»).
- Easy access: «Rutina de hoy» widget first in the widget panel/phone row, with tick boxes that work
  right there; pinned to the dock (one time); desktop icon; Ctrl+K «Rutina de hoy».
- Phone dock icons slightly smaller so 9 apps fit.

## 2.10.0 — 2026-12-04
- Notas y deberes → «hecho» (checkbox or sentence) now MOVES the event to the completed calendar
  (new setting «2c. Calendario de cosas hechas», auto-picked once if a calendar like «Cosas
  Completadas» exists): get_event → create a ✅ graphite copy there (same times, description,
  location) → delete the original. Safe order; if the delete fails the copy is removed and it falls
  back to graying the original with ✅. Events with guests or recurring ones are only grayed. The
  local record follows the moved event; the calendar cache drops the original at once.

## 2.9.0 — 2026-12-04
- Exam widget ring: number and «días» stacked and centred (were split into two grid rows); ring colour
  by urgency (≤ 2 days red, ≤ 7 amber, else violet).
- Desktop clock, date and week strip always in Spanish (were following the browser locale).
- Week strip: no more truncated event titles; coloured dots per day and a small «Examen» / «Entrega»
  tag (red/amber) only on days that matter.
- Calendar opens scrolled to the first class or one hour before now (it opened at 00:00/01:00), and
  keeps its scroll position across re-renders (sync, edits).
- Narrow windows / phone: calendar views in one swipeable line, search on its own row; agenda shows
  time over title with full width (titles were squeezed into a narrow column).
- Phone: quick actions as icon-over-label tiles in a 4-column grid.

## 2.8.0 — 2026-12-04
- 10 new wallpapers (pure CSS, no images): Lavanda, Amatista, Galaxia (with stars), Synthwave, Iris,
  Sakura, Boreal, Medianoche, Ascuas, Bosque. Each wallpaper is defined once (`html[data-wall=x] .os-wall,
  .wp-x`), so the Settings previews are exactly the real wallpaper.

## 2.7.1 — 2026-12-04
- More inner spacing in «Chats con Claude» (block padding, taller chips, wider gaps).
- Phone: the sticky top status bar has a background, so content no longer shows through it.

## 2.7.0 — 2026-12-04
- Phone layout (≤ 1023 px): the desktop and app windows end above the dock (+ iPhone home-indicator
  safe area), so nothing scrolls or hides under it. Order: clock → search → widgets → week →
  quick actions → apps → chats. Widgets are a horizontal, snap-scrolling row of cards right below
  the search box (swipe sideways); the panel header keeps edit/fold.
- "Chats con Claude" compacted everywhere (smaller chips, no subtitle); on the phone it is a single
  swipeable line at the end.
- Verified the Claude scheduled task «Avisos de exámenes y deberes»: it read the three calendars and
  sent the push notification to the Claude app.

## 2.6.1 — 2026-12-04
- iPhone shortcut guide corrected after checking claude.ai's apple-app-site-association: `/artifact/*`
  is a universal link of the Claude iOS app, so a Shortcuts «Abrir URL» home-screen icon opens the
  artifact directly inside the Claude app (recommended). Safari alternative: «Añadir a pantalla de
  inicio» with «Abrir como app web» OFF (a standalone web app has its own login and may land on the
  claude.ai home). The artifact page has no web manifest of its own.
- Phone alerts section explains both real routes: a Claude scheduled task with push notifications to
  the Claude app (managed in claude.ai, outside the artifact) and Google Calendar reminders.

## 2.6.0 — 2026-12-04
- **Badges that could not be cleared** (Notas y deberes, Planificador): desktop badges now count only
  items not yet seen; opening/focusing the app clears them (meta `badgeSeen`) and they return only
  for new items. The Planner badge ignores mirrored tasks whose Google event was deleted/moved.
- **Local mirrors follow Google** (`core/reconcile.js`, after every sync, cache only, no extra calls):
  homework/tasks whose Google event is ✅ / graphite, or whose item appears done in a "completed"
  calendar, become done; mirrors of deleted/moved events become `gone` / `linkGone` (kept, hidden).
  Verified against the real data that caused the stuck badges.
- **Avisos al móvil** (Ajustes → En el móvil): an artifact cannot send push notifications, so — with
  explicit opt-in and a confirmation — exams (2 d, 1 d, 1 h) and homework/reminders (1 d, 1 h) in the
  user's own writable calendars get Google Calendar popup reminders, which the Google Calendar app
  delivers as native iPhone notifications. Configurable; never touches events with the user's own
  reminders, attendees or recurrence; ≤ 8 updates per sync; switching off restores default reminders.
  New Google events created from the Calendar use the «Recordatorio» field as a phone reminder, and
  Notas y deberes adds them to new homework/exams.
- **iPhone home-screen shortcut**: step-by-step guide + «Copiar enlace» in the same section.

## 2.5.0 — 2026-12-03
- **Entreno** (new app, mobile first): the user's home routines PUSH and PIERNA as tabs, with the
  exact data they wrote. Per exercise: ES/EN name, sets×reps, RIR, rest, starting weight; one row per
  set with a big tick box and kg / reps fields (saved as you type, kind `workouts`) and "antes X×Y"
  from the last session. Ticking a set starts the rest timer with that exercise's time (timestamp
  based: survives minimising and reloading; beep + vibration; +30 s / skip). Collapsible muscles,
  technique, mistakes, alternative and a YouTube "<English name> form" search link. Warm-up
  checklist, summary table, weekly volume, progression rule (hint "sube el peso mínimo" when every
  set reached the top of the range last time), recovery and safety notes, 48 h warning, finish
  (history) and reset (confirm). No AI, no new libraries.

## 2.4.0 — 2026-11-30
- **Calificaciones** (new app + "Mis notas" widget): reads the real grade book configured in Notas y
  deberes (Google Sheets, read-only, no AI): Resumen + one read per subject tab, on open (if the copy
  is > 6 h old) or «Actualizar». Per subject: final grade, RA bars with weights, and locally computed
  "para el 5 te basta un X de media en lo que queda" (weighted, same rule as the sheet); per RA the
  activities and what is needed in the named pending ones (template rows «Actividad N» without a
  grade are ignored). The exam widget adds "llevas un X en <asignatura>".
- **Subjects created automatically** from the grade book tabs (migration 4, never duplicated); the
  Pomodoro shows them as one-tap chips and preselects the subject of the next exam (≤ 10 days).
- **Focus mode**: starting a Pomodoro silences notifications (DND, restored after), hides the widget
  panel and badges, and opens Concentración + today's calendar side by side (desktop). Each Pomodoro
  is logged as a study session ("🍅 Asignatura · tarea") that appears in the calendar. All three
  behaviours can be switched off in Concentración → Ajustes.
- **Weekly automatic backup** inside the artifact (≤ 1 per 7 days, last 4 kept, separate from the
  pre-update copies), with «Hacer copia ahora», download and restore in Ajustes → Datos.

## 2.3.1 — 2026-11-30
- Fix: "Próximo examen" widget only read Planner exams, so exams in Google calendars (e.g.
  "examenes") or written in Notas y deberes never appeared. It now reads every source through the
  CalendarProvider (type `examen`, ✅ excluded), shows the countdown ring (HOY on the day) plus the
  next two exams, and opens the calendar on that day.

## 2.3.0 — 2026-11-29
- **Finanzas: sueldos y pagos recurrentes** (new kind `recurring`). Monthly, weekly, every 2 weeks,
  quarterly or yearly; optional end date; pause/resume. Mode "automático" writes the real movement
  on its date (salary, direct debits); mode "lo confirmo yo" leaves it as planned with
  «Pagado»/«Cobrado». Due occurrences are written when Finanzas opens, with deterministic ids
  (never twice); until then, and for the next 30 days, they count virtually in the balance,
  "dinero libre", the month list and the desktop widget (which now also shows the next income).
  Day 29–31 rules fall on the last day of shorter months. New rules with a past start ask whether
  to back-fill. Deleting a rule keeps already-recorded movements.

## 2.2.1 — 2026-11-29
- Widgets panel: when folded it shows a clear «Widgets» button (the whole pill is clickable) that
  brings it back; before, the expand button was clipped and the panel could not be reopened.
- Clock, search and the rest of the centre are now centred on the screen with the panel open,
  folded, on the left or on the right (equal side columns; folded panel floats in the corner).

## 2.2.0 — 2026-11-29
- **No more duplicated events.** Diagnosed on real data: homework/exams moved in Google from
  "Tasks" to new "deberes"/"examenes" calendars still had local mirrors (Notas y deberes) and
  mirrored planner tasks pointing to the deleted events → each item appeared 2–3 times. Now the
  CalendarProvider shows an item once per day+title (priority Google > local > homework > exam >
  task > session > milestone) and merges exact copies across Google calendars (prefers the ✅ one).
  Measured with the real data: 6 duplicated items → 0.
- **Calendar list is stable.** The connector's `list_calendars` sometimes returns a subset; calendars
  are no longer dropped on one missing listing (removed only after 3 misses + a failed read).
  Cache of unknown calendars is purged during sync.
- **Notas y deberes**: optional exams calendar (exams/controls go there), auto-uses calendars named
  "deberes"/"examenes" once (changeable in Configurar), marks done in the event's own calendar, and
  marks local mirrors whose Google event was deleted/moved as `gone` (kept, not shown).
- Calendars named like "Cosas Completadas" are treated as done items (not counted as pending).
- Notifications: a homework and its mirrored planner task notify once.

## 2.1.2 — 2026-11-29
- Fix: the app did not open after 2.1 ("Cannot assign to read only property 'items'"): the cloud
  db returns frozen objects and migration 3 mutated one. The store now clones every cloud read
  (no module can hit this again) and the migration builds new objects. The mock db now freezes
  its reads like the real one, so tests catch this class of bug.

## 2.1.1 — 2026-11-29
- Boot never hangs silently: status text while opening data / saving the pre-update backup, a
  15 s watchdog that shows captured errors, and "Abrir en modo seguro" (no window restore, no
  background Google sync for that start). Errors while drawing the desktop are shown, not swallowed.

## 2.1.0 — 2026-11-29
- **Calendar layers = your Google calendars.** The old categories (Clases, Estudios, Ciberseguridad,
  Empresa…) were removed; the layer bar shows only the Google calendars selected in Ajustes →
  Integraciones (or a single "Este dispositivo" layer without Google). Local items are shown inside
  the matching calendar (homework/exams/tasks → the "Tasks"-like calendar, classes → the class
  calendar, the rest → the default calendar). No event was deleted. Color per calendar is editable.
- **New Google calendars are picked up automatically** (calendar list re-read on open and every
  10 min during sync, plus "Actualizar lista de calendarios"); removed ones disappear with their cache.
- New event editor: choose the calendar; events go to Google when it is writable (option to keep
  them only on this device).
- **Month view fixed**: time and title no longer overlap (timed events = dot + time + title with
  ellipsis; all-day = filled bar); the grid fills the window height.
- Desktop: removed the "Ciberseguridad" and "Empresa" folders (Proyectos moved to "Personal").
- Schema 3 migration (automatic snapshot first). Tests: os.mjs 53 checks.

## 2.0.0 — 2026-11-29 · Liquid Glass OS
Your data is preserved: on first boot a full snapshot (`pre-v2`) is stored before migrating
(Ajustes → Copias internas). No module or feature was removed.
- **Desktop shell** replaces the sidebar: icons and folders (DnD, context menu, rename, color,
  favorites, hide, shortcuts), real clock/date/greeting, universal search (local intents + Claude
  fallback), specialist chat chips, week strip, quick actions, collapsible widget column with real data.
- **Window manager**: move, resize (8 handles), minimize, maximize, snap (halves/quarters), split,
  z-order, remembered geometry and session; full-screen stacked apps on phones.
- **Dock + tray** (pinned/open apps, launcher, focus timer, Claude and Google status, notifications),
  **control center** (theme, focus, DND, performance mode, effects, blur/opacity), **notification
  center** (grouped, mute per category, DND).
- **Design system**: dark by default, centralized tokens with the new palette, glass primitives,
  wallpapers, three effect profiles (full / balanced / performance), container-query layouts.
- **Calendar app** + system-wide CalendarProvider: day/week/month/year/agenda/upcoming, layers,
  drag create/move/resize, recurrence, popover, editor, conflicts, now line; shows classes, exams,
  tasks, sessions, homework and project milestones.
- **Google Calendar two-way sync** (real MCP connector): calendar selection, category per calendar,
  default calendar, refresh interval, Europe/Madrid, confirmations for deletes/attendees/recurring,
  concurrent-change check, no duplicates, read-only calendars respected.
- **Claude as system assistant**: validated OS tools (events, tasks, exams, plan, notes, projects,
  finance, search, open apps) with confirmations; specialist profiles; fallback context snapshot.
- New apps: **Proyectos** (milestones in the calendar), **Finanzas** (movements, free money widget).
  The old dashboard stays available as **Panel clásico**.
- Notifications for upcoming events, exams, overdue tasks and homework.
- Palette: keys typed while it opens are no longer lost into the focused field.
- Tests: new `tests/os.mjs` (47 checks); older suites adapted to windows.

## 1.1.1 — 2026-11-27
- Accent color: 12 named presets + any custom color (Ajustes → Apariencia, or Ctrl+K "acento <color>"); button text switches to dark/white automatically for contrast.
- Command palette matches commands word by word.

## 1.1.0 — 2026-11-27
- **Notas y deberes** (new module): write sentences like in a chat — «un 10 en el examen de
  Programació del RA2» writes the grade in the right RA block/row of the Google Sheets grade book
  (reads back the recomputed RA grade); «tengo deberes de programación para el martes» creates a
  yellow event in the homework calendar at that subject's class time (duplicate guard, asks for the
  time if there is no class); «ya los he hecho» (or the list checkbox) turns it gray (Graphite) with
  ✅. Mirrors the planner task. Calendars and sheet are discovered at runtime, preview before writing.
- **Chat con Claude** (new module): choose model (Opus/Sonnet/Haiku/Fable 5.x or automatic tiers)
  and effort (auto/low/medium/high) on any message; replies show which model really answered.
- Connectors service (`core/connectors.js`) with per-error-code guidance; `ask()` accepts model/effort.
- Fix found by tests: an empty weight no longer overwrites the sheet's weight with 0 %.

## 1.0.0 — 2026-11-27
First complete version (phases 1–3).

**Core**
- Modular architecture: manifest registry, lazy modules, module center (enable/disable without
  data loss, hide, reorder, per-module settings, reset, uninstall with optional data deletion),
  feature-request inbox with "copy for Claude Code".
- Persistence on the artifact's private per-user store (IndexedDB fallback), chunked text,
  schema versioning/migrations, JSON export/import (merge/replace), demo data flagged and removable.
- Shell: collapsible sidebar, command palette (Ctrl+K) with global search, shortcuts, quick-add
  menu, save/AI status, dark/light/system theme, custom accent, responsive (phone drawer).

**Handwritten summary generator** (main feature)
- Chat with Claude (streaming, stop, retry, drafts), attachments (PDF, DOCX, images, TXT/MD, paste,
  drag & drop, library reuse), OCR of handwriting/scans once, digests for oversized notes.
- Full configuration (pages, faces/sheets, paper A4/A5/custom, letter size, margins, columns,
  spacing, language, compression, depth, abbreviations, subject, priorities, mandatory/excluded
  content, examples/formulas/tables/diagrams).
- Calibrable handwriting profile (sample page, optional photo analysis, feedback after copying),
  per-page budgets with reserved space, per-page validation, bounded automatic overflow fixes.
- Physical page preview (paper, margins, ruled lines, occupancy, overflow), page editor,
  version history/restore, quick actions, exports PDF/MD/TXT, to notes, to flashcards.

**Study tools**: library (folders, subjects, tags, favourites, trash, previews, relations,
duplicates); planner (Kanban/list tasks with subtasks, week/month calendar, exams with topics,
class schedule, adaptive local study plan with re-planning); flashcards (7 card types, SM-2,
AI generation, stats, weak concepts); exam simulator (generation, timer, local + batched AI
grading, self-grading fallback, weak points, history); error notebook (categories, recurrence,
review sessions, to flashcards); notes (Markdown, autosave, wiki links/backlinks, templates, AI
actions); AI assistants (10 built-in + custom without code); focus (Pomodoro/stopwatch across
views, goals, weekly stats, optional XP/levels/achievements/streaks).
