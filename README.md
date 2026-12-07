# Second Brain OS

Sistema operativo personal para estudiar: centraliza apuntes, resúmenes, planificación,
repaso y herramientas de IA en una sola app que funciona como **Artifact de Claude** y usa
**tu cuenta de Claude** para la IA (sin claves ni servicios de pago adicionales).

**Artifact publicado:** https://claude.ai/artifact/VaKWpbFTzkMfSsPKURhw1F (privado: solo tú puedes abrirlo)

## Qué incluye
- **Escritorio Liquid Glass (2.0)**: iconos y carpetas (arrastrar, renombrar, colores, favoritos),
  reloj, búsqueda universal (abre apps, «¿qué tengo mañana?», «crea un evento el jueves a las 17»,
  o pregunta a Claude), chats con especialistas, semana, accesos rápidos y widgets con tus datos
  reales. Cada app en su ventana (mover, redimensionar, minimizar, maximizar, encajar, dividir),
  dock, centro de control, centro de notificaciones y tema oscuro con efectos configurables.
- **Calendario central**: día, semana, mes, año, agenda y próximos; capas por calendario,
  arrastrar para crear/mover/redimensionar, repeticiones, conflictos y línea de «ahora». Las capas
  son tus calendarios de Google (los nuevos aparecen solos). Reúne
  clases, exámenes, tareas, sesiones de estudio, deberes, hitos de proyectos y **Google Calendar
  sincronizado en ambos sentidos** (Ajustes → Integraciones).
- **Chuletas y resúmenes (función principal)**, dos herramientas distintas a partir de PDF, Word,
  fotos de apuntes, capturas, TXT/MD o texto pegado:
  - **Chuleta**: texto plano para copiar a mano, con la máxima información en las caras que elijas
    (cada cara ≈ 52 líneas de ≈ 72 caracteres sin contar espacios, configurable). Vista línea a
    línea, contador por cara, ajuste automático si no cabe, exportación PDF/TXT.
  - **Resumen**: documento de estudio con formato (secciones, tablas, «Idea para recordarlo» y
    subrayado por colores), sin límite de páginas. Exportación PDF con formato, HTML y Markdown.
- **Biblioteca**: carpetas, asignaturas, etiquetas, favoritos, papelera, previsualización,
  duplicados, relaciones con resúmenes/flashcards/exámenes. Cada archivo se procesa una sola vez.
- **Planificador**: tareas Kanban/lista con subtareas, calendario semanal/mensual, exámenes con
  temario, horario de clases y **plan de estudio adaptativo** calculado en tu dispositivo.
- **Flashcards** con repetición espaciada local (7 tipos), **simulador de exámenes**,
  **cuaderno de errores**, **notas** Markdown con enlaces, **asistentes IA** personalizables y
  **modo concentración** con gamificación opcional.
- **Notas y deberes**: escribe «un 10 en el examen de Programació del RA2» o «tengo deberes de
  Xarxes para el martes» y se apunta en tu Google Sheets / Google Calendar (a la hora de la clase,
  en amarillo); al terminarlos pasan a gris con ✅. Requiere los conectores de Google en claude.ai.
- **Chat con Claude** eligiendo modelo y esfuerzo en cada mensaje.
- Dashboard con widgets personalizables, Ctrl+K (búsqueda y comandos), tema claro/oscuro, acento
  personalizable, diseño responsive, gestor de módulos y copias de seguridad.

## Uso
1. Abre el enlace del artifact dentro de Claude. La primera vez que uses la IA, Claude te pedirá
   permiso (usa tu propio plan).
2. Abre **Chuletas y resúmenes** y elige **Nueva chuleta** o **Nuevo resumen**.
3. Adjunta apuntes y pulsa **Generar**. En chuletas, elige antes cuántas caras en ⚙.
   Después pide cambios en el chat: «la cara 2 se pasa», «mete más datos del tema 3»…

Las líneas de una chuleta se cuentan como tú las escribes: cada salto de línea es una línea y una
línea con más de 72 caracteres (sin contar espacios) ocupa dos.

## Datos y privacidad
Los datos se guardan en el almacenamiento privado del artifact (subárbol por usuario: nadie más
puede leerlo). Los archivos originales (PDF/fotos) quedan en el navegador donde los subiste; su
texto extraído sí se sincroniza. Exporta copias desde **Ajustes → Datos**. Sin analítica ni
servicios externos (solo las librerías pdf.js, mammoth y jsPDF desde cdnjs, cuando se usan).

## Desarrollo
Sin build ni dependencias de ejecución. Ver `CLAUDE.md` (reglas y comandos), `ARCHITECTURE.md`,
`MODULES.md` (cómo añadir módulos, widgets y asistentes), `PERFORMANCE.md`, `ROADMAP.md`, `CHANGELOG.md`.

```bash
npm test
```
```bash
node tests/smoke.mjs
```
```bash
node tools/serve.mjs 5173
```
