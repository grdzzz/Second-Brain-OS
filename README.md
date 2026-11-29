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
- **Resúmenes manuscritos (función principal)**: chat con Claude que convierte PDF, Word, fotos de
  apuntes, capturas, TXT/MD o texto pegado en hojas que **caben a mano** en el número de páginas
  elegido. Perfil de escritura calibrable, presupuesto de espacio por página, validación página a
  página, corrección automática limitada, vista previa de hoja física con ocupación estimada,
  editor, versiones, acciones rápidas y exportación PDF/Markdown/TXT.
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
2. Recomendado: **Resúmenes → Calibrar mi escritura** con una página que ya hayas escrito.
3. Adjunta apuntes, revisa la configuración (páginas, papel, márgenes…) y pulsa **Generar resumen**.
   Después pide cambios en el chat: «la página 2 tiene demasiado texto», «hazlo en dos páginas»…
4. Tras copiar una página a mano, pulsa **Ya la he copiado** para afinar la estimación.

La estimación de espacio es **aproximada y calibrable**, no exacta.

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
