# Prompt para la próxima sesión: ventanas por dentro + animación de widgets

Pega esto tal cual en Claude Code, en una sesión sobre este repositorio (rama `claude/pensive-maxwell-0cjklt`).

---

Lee primero `CLAUDE.md`, `ARCHITECTURE.md` y `MODULES.md` y respeta todas sus reglas:
- vanilla JS, sin framework;
- colores solo con tokens;
- ningún `backdrop-filter` nuevo y `data-fx=perf` sin desenfoque;
- `esc()` para todo lo que entra en HTML;
- interfaz en castellano y todo lo académico que escriba Claude en catalán;
- al acabar: tests, `CHANGELOG.md`, docs y republicar en la MISMA URL con todos los archivos de `app/` y las capacidades completas.

Antes de tocar nada, cuéntame en 2 o 3 frases el plan. Después hazlo todo de una vez.

## 1. Animación de los widgets: más fluida y sin que se dispare nada más

Hoy (3.9.1) la pastilla «Widgets» se transforma en el panel animando el `clip-path` del panel
`#d-widgets` en `app/shell/desktop.js` (`openFromPill`, `closeToPill`, `playOpen`, `playPill`,
`slideCenter`, `paginateWidgets`) y CSS en `app/glass.css` (bloque «3.9.1»). Quiero que sea
**perfectamente fluida y que durante la transformación no se dispare ninguna otra animación ni
efecto**. Problemas conocidos que tienes que resolver:

- **Re-render completo del escritorio.** Plegar o desplegar llama a `setAppearance({ widgetsCollapsed })`,
  que cambia `struct()` y redibuja TODO el escritorio. Eso hace que:
  - se repitan las animaciones de entrada de iconos, chips y widgets (`.wg{animation:rise}` en `os.css`);
  - parpadeen los iconos.

  Haz que plegar o desplegar solo cambie el panel y las clases del `#desk` (`wcol`), sin reconstruir el
  resto, y guarda la preferencia sin provocar el re-render (o sácala de `struct()`).
- **Animaciones que se pisan.** La CSS `rise` de `.wg` se pisa con las WAAPI de `playOpen`. Desactívala
  mientras dure el morph (por ejemplo, con una clase `.morphing` en `#d-widgets`).
- **Efectos que se disparan durante el morph.** Mientras dure, desactiva:
  - el brillo del ratón (`app/shell/liquid.js`, añade una pausa);
  - las etiquetas (tooltips);
  - el `:hover` con escala de la pastilla (`.desk-widgets.collapsed:hover`);
  - los `:hover` de lo que pasa por debajo, con `pointer-events:none` temporal;
  - la paginación y los observadores (`scheduleFit`, `MutationObserver`).

  Vuelve a activarlo todo al terminar.
- **Sombra.** El `clip-path` recorta la sombra del panel, que «salta» al acabar. Busca una solución sin
  ese salto, por ejemplo:
  - animar `width`/`height`/`top`/`right` reales del contenedor con un contenido interior que se revela;
  - o una capa de sombra hermana que acompañe al rectángulo.

  Sin capas de desenfoque nuevas.
- **Tamaño de la pastilla al cerrar.** `closeToPill` estima ese tamaño con `lastPill`. Mídelo de verdad,
  por ejemplo renderizando la pastilla invisible antes, para que el final del encogimiento coincida al
  píxel con la pastilla.
- **Una sola línea de tiempo.** Panel, contenido (fade y desplazamiento escalonados) y deslizamiento de
  la columna central (`slideCenter`) deben empezar a la vez y usar la misma curva, la «fluida» de Apple,
  `cubic-bezier(.32,.72,0,1)`, o un muelle hecho con WAAPI. Revisa duraciones: abrir ≈ 500–600 ms,
  cerrar ≈ 380–450 ms. Que no haya ningún fotograma con el contenido fuera de sitio.
- **Interrupciones.** Si se pulsa mientras anima, invierte la animación en curso desde donde está; no
  la reinicies.
- **Movimiento reducido.** Con `data-motion=off`, `data-fx=perf` o `prefers-reduced-motion`, cambio
  instantáneo.
- **Prueba (Playwright).** Durante el morph no debe haber:
  - ninguna animación activa en iconos, chips ni dock (`document.getAnimations()` filtrado);
  - el `.lg-light` visible;
  - ningún `.tip`.

  Además, al terminar el `#d-widgets` debe tener exactamente el rectángulo final. Añádelo a
  `tests/os.mjs` (busca «widgets fold/unfold»).

## 2. Mejorar las ventanas de las apps por dentro (Liquid Glass, estilo macOS)

Ahora el exterior (dock, barra de menús, iconos, Ajustes) es muy macOS, pero el interior de muchas
apps sigue siendo genérico. Quiero que cada ventana por dentro parezca una app nativa de macOS
Tahoe. Hazlo así:

1. **Auditoría.** Abre cada app en una ventana de unos 1100×700 y a pantalla completa, y en móvil
   (390 px). Haz capturas (a escala 1, solo para ti) y apunta lo que desentona:
   - espaciados irregulares;
   - cabeceras distintas;
   - tarjetas sin jerarquía;
   - listas sin estados de hover o selección;
   - estados vacíos pobres;
   - contenido que hace scroll innecesario.

   Apps: Calendario, Chuletas y resúmenes, Biblioteca, Planificador, Notas y deberes, Calificaciones,
   Flashcards, Simulador, Retos, Errores, Notas, Proyectos, Finanzas, Chat con Claude, Asistentes,
   Rutina, Navegador, Concentración, Módulos (Ajustes ya está hecho y sirve de referencia: `.st-*`).
2. **Sistema de componentes compartido** (sobre todo en `app/glass.css`, para que llegue a todos los
   módulos sin tocar su lógica). Unifica:
   - **Barra de herramientas unificada** tipo macOS: título de la vista, acciones principales a la
     derecha y buscador en la barra cuando la app tenga búsqueda. Unifica `.page-head` y sus
     `.actions`.
   - **Barras laterales** como en Notas, Biblioteca o Chat: fondo translúcido con tokens (sin blur
     nuevo), filas con icono y selección con el color de acento (como `.st-nav`), y secciones con
     título pequeño en gris.
   - **Tarjetas, listas y filas**:
     - `.card`, `.list-card`, `.row`, `.mini-row` con radios concéntricos, separadores finos y hover
       suave;
     - selección clara;
     - lista de contenido agrupada al estilo «inset grouped» de iOS y macOS.
   - **Controles**: segmentados, pestañas, chips, campos y botones coherentes entre apps; tamaños de
     toque correctos.
   - **Tipografía**: escala de títulos (Large Title, Title, Headline, Body, Caption) con
     `--font-display` y `--font`, y cifras con `--font-rounded`.
   - **Estados vacíos y de carga**: ilustraciones con el estilo de los iconos nuevos, en lugar del
     icono de línea, y esqueletos de carga elegantes.
   - **Transiciones dentro de la app**: al cambiar de pestaña o vista, fundido y desplazamiento corto;
     sin saltos de layout.
   - **Barras de scroll** finas y un degradado de borde cuando hay más contenido.
3. **Ajustes por app** donde haga falta:
   - Calendario: estilo Calendario de macOS.
   - Notas: tres columnas (carpetas, lista y editor).
   - Biblioteca: como el Finder, con barra lateral y vista de iconos/lista.
   - Chat: burbujas tipo Mensajes, con Claude a la izquierda y la marca de Claude.
   - Planificador: kanban con tarjetas tipo Recordatorios.
   - Finanzas: gráficos limpios.
   - Concentración: esfera grande como el Reloj.
   - Flashcards: tarjeta con volteo 3D suave.

   No cambies la funcionalidad ni los datos: solo presentación. Todo responsivo con
   `@container win`.
4. **Que no haga falta hacer scroll en la ventana a tamaño normal** cuando el contenido quepa
   razonablemente (cabeceras compactas, columnas que se adaptan).
5. **Comprobación.** Capturas antes/después de cada app (enséñame las 4–5 más cambiadas a escala 2),
   y todas las suites: `npm test`, `tests/smoke.mjs`, `tests/os.mjs`, `tests/school-chat.mjs`,
   `MOCKDB=1 tests/smoke.mjs` y `tests/flows.mjs` con `CDN_LIBS`, con 0 errores de consola. Si cambias
   selectores que usan los tests, actualiza los tests; no quites comprobaciones.

## 3. Cierre

- Sube la versión: `APP_VERSION` en `app/modules/settings.js`, por ejemplo a 3.10.0.
- Escribe la entrada del `CHANGELOG.md` en castellano, explicando qué ha cambiado en cada app.
- Actualiza `ARCHITECTURE.md` con el nuevo sistema de componentes.
- Republica en https://claude.ai/artifact/VaKWpbFTzkMfSsPKURhw1F con todos los archivos de `app/`
  (sácalos con `find app -type f | sort`) y las capacidades completas de `CLAUDE.md`.
- Haz commit y push a `claude/pensive-maxwell-0cjklt`.
- Respóndeme en castellano con un resumen corto de lo que se ve distinto.
