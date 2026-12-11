# Modules

| id | Name | Route | Storage kinds | Notes |
|---|---|---|---|---|
| calendar | Calendario | `#calendar` | events, gcal (+ meta `calendar`, `gcal`) | provider `core/calendar.js`, Google adapter `core/gcal.js` |
| dashboard | Panel clásico | `#panel` | — (meta `dashboard`) | the 1.x grid dashboard, kept as an app |
| summarizer | Chuletas y resúmenes | `#summaries` | convs, summaries, profiles (legacy, kept) | requires library; `conv.mode` = chuleta \| resumen; material language via `core/studylang.js` (Catalan by default, English subject in English; `config.language` overrides); `config.style` visual (default, `core/visual.js` infographic blocks) \| clasico; opening the app always lands on «Nueva hoja» (no lastConv restore; a running generation keeps its sheet) |
| library | Biblioteca | `#library` | docs, folders | + chunked `texts` |
| planner | Planificador | `#planner` | tasks, events, exams, sessions | local study-plan algorithm |
| school | Notas y deberes | `#school` | homework, grades (+ meta `school` config) | Google Calendar/Sheets/Drive via `mcp`; see below |
| grades | Calificaciones | `#grades` | — (meta `gradesCache`) | read-only Google Sheets grade book; `parseSummary()` (skips header rows / non-tab rows), `parseTab()`, `needed()` pure |
| chat | Chat con Claude | `#chat` | chats | model + effort per message; opening the app always starts a NEW chat (welcome with specialist pills + starter prompts; empty never-sent chats are cleaned up); list grouped with `util.dateGroups` + search |
| flashcards | Flashcards | `#flashcards` | cards, decks | local SM-2; Mazos grouped by subject → topic (deck = `subjectId|topic`): subject filter chips (per-device), review a subject / one topic / several picked topics, rename or move a topic; card list filters by subject and topic |
| exams | Simulador | `#exams` | quizzes | requires library; `quiz.lang` (questions, options, Cert/Fals, Claude feedback) from `core/studylang.js`; open/short answers graded by Claude in one call (`gradeOpen()`: numbered questions, bare or wrapped array, scores in quarters, `ai:true`), retry from the result view (`gradePending()`), self-grading only as fallback |
| retos | Retos | `#retos` | challenges | requires library; ONE Claude call per set (`task:'main'`, JSON) → mini-games emparejar (concept rows + slot, definitions pool)/ordenar/clasificar/completar/intruso; CSS prefix `rx-` (`rt-` belongs to Rutina); validation, shuffles and scoring are pure (`retos-engine.js`, unit-tested); optional contrarreloj (60 s/reto, speed bonus); rounds < 75 % go to the mistakes notebook; uploads go through `core/docs.js addFiles` (they land in the Biblioteca); language via `core/studylang.js` |
| errors | Errores | `#errors` | mistakes | |
| notes | Notas | `#notes` | notes | |
| projects | Proyectos | `#projects` | projects | milestones appear in the calendar |
| finance | Finanzas | `#finance` | money, recurring | `summary()` feeds the desktop widget; recurring rules → `occurrences()` / `applyRecurring()` |
| assistants | Asistentes IA | `#assistants` | assistants, achats | |
| routine | Rutina | `#rutina` | habits, habitlog | logic in `core/routine.js` (slots, seeded reminder times, streaks); widget `routine` |
| jarvis | Jarvis | `#jarvis` | jmemory (+ meta `jarvisChat`, `jarvisProfile`) | LOCAL assistant, never calls Claude: `core/jarvis-brain.js` = pure intent parser (unit-tested in `tests/jarvis.test.mjs`); reads via `core/calendar.js`/store, writes via `os-tools` (`create_task`, `complete_task`, `search`) and `cal.createLocal`; memory refuses passwords/banking/health (`isSensitive`), forgetting asks first; «Preguntar a Claude (usa tokens)» only on an explicit click |
| browser | Navegador | `#navegador` | browse (`hist` + `research` docs) | desktop app → `host:claude_browser` + `sample` agent with page tools; elsewhere Google tab / `claude.ai/new?q=` fallback |
| workout | Entreno | `#entreno` | workouts (+ meta `workoutRest`) | routines are data in `workout.js` (`ROUTINES`); doc `cur_<routine>` = session in progress |
| focus | Concentración | `#focus` | focus | timer service in `core/timer.js`; focus mode in `shell/focusmode.js`; Pomodoros logged as `sessions` (source `focus`) |
| modules | Módulos | `#modules` | requests | core |
| settings | Ajustes | `#settings` | notifs | core; System-Settings layout: `PANES` sidebar + search, one pane at a time (`section` param = pane id: perfil, personalizacion, escritorio, ia, integraciones, movil, asignaturas, datos, rendimiento, acerca) |

Every module opens in a window (`shell/wm.js`). Manifest fields (see the header of
`app/modules/index.js`): `id, name, icon, description, version, route, load, kinds, deps, settings,
core, category` (desktop folder family), `color` (icon), `widgets` (desktop widget ids it feeds),
`claudeActions` (OS tools Claude may use for it), `permissions` (connectors), `commands` (palette).
A new app is appended to the desktop automatically and appears in the launcher and search.

## Add a module (e.g. "gestor de certificados y cursos")
1. Create `app/modules/courses.js`:
   ```js
   import { store } from '../core/store.js';
   import { esc } from '../core/util.js';
   import { on, empty } from '../core/ui.js';
   const col = () => store.col('courses');
   let el, ctx;
   function render() { el.innerHTML = `<div class="page"><div class="page-head"><h1>Cursos</h1></div>${col().all().length ? '…' : empty('graduation', 'Sin cursos')}</div>`; }
   export default {
     mount(root, c) { el = root; ctx = c; render(); on(el, 'click', '[data-a]', (e, b) => { /* … */ }); },
     onParams(p) { render(); },   // optional: called when navigated to while mounted
     unmount() {},                // optional: remove bus listeners / timers
   };
   ```
2. Add its manifest to `MANIFESTS` in `app/modules/index.js`:
   ```js
   { id: 'courses', name: 'Cursos', icon: 'graduation', version: '1.0.0', route: 'courses', group: 'study',
     description: 'Certificados y cursos.', load: () => import('./courses.js'), kinds: ['courses'], deps: [],
     settings: [{ id: 'reminder', label: 'Recordatorio (días)', type: 'number', default: 7 }],
     commands: [{ label: 'Nuevo curso', icon: 'plus', params: { action: 'new' } }] }
   ```
   That's all: desktop icon, launcher, palette commands, module center, settings form, export/backup and
   storage registration come from the manifest. Pick `icon` from `ICON_NAMES` in `core/icons.js`.
3. Optional global search: add `search: {kind, label, icon, title(x), text(x), sub(x), params(x)}` to
   the manifest (see `core/search.js`).
4. Add it to the publish `files` list, add a mount check in `tests/smoke.mjs`, update this table and CHANGELOG.

Manifest fields: `id` (unique, never reuse), `name`, `icon`, `description`, `version`, `route`
(letters/digits/hyphens), `load`, `kinds` (collections it owns → used for export & purge),
`deps` (enabling it enables deps; disabling a dep disables dependants), `settings` (schema
rendered by the module center: `text|number|select|checkbox|textarea`, with `default`),
`core` (cannot be disabled), `group` (`main|study|tools|system`), `commands` (palette).
Read settings with `ctx.settings()` or `registry.settings(id)`.

## Remove / disable a module without losing data
- From the UI: Módulos → switch off (data kept) or Desinstalar → "Solo desactivar".
- In code: removing the manifest hides the module but its collections stay in the store. Keep the
  kind names reserved, or write a migration (`store.addMigration`) if you rename/move data.
  To really delete: Desinstalar → "Desactivar y borrar datos" (double confirmation) or
  `registry.purgeData(id)`.

## Add a desktop widget (2.0)
Append to `OS_WIDGETS` in `app/widgets.js`:
```js
{ id: 'streak', title: 'Racha', module: 'focus', deps: ['focus'],   // deps: store kinds and/or bus events
  render: () => `<div class="wg-t"><span>Racha</span></div>…`,      // real data only; escape with esc()
  wire: (el) => {} }                                                // optional
```
It re-renders only when one of its `deps` changes. `data-open="<appId>"` (+ `data-*` params) opens
an app. Add the id to `DEFAULT_OS_WIDGETS` to show it by default; users reorder/hide/collapse it
from the widget panel. Never render placeholder/fake numbers: show an empty state instead.

## Add a classic dashboard widget
Append to `WIDGETS` in `app/modules/dashboard.js`:
```js
{ id: 'streak', title: 'Racha', icon: 'flame', size: 's', module: 'focus', kinds: ['focus'],
  render: () => `<div class="big-num">…</div>`,            // pure HTML string, escape data with esc()
  wire: (el) => on(el, 'click', '[data-x]', () => {}) }   // optional
```
`module` hides it when that module is disabled; `kinds` are loaded before `render`. Use
`data-go="<route>" data-p="<action>"` on elements to navigate. Users add/resize/hide/reorder via
"Personalizar"; new widgets appear in "Añadir widget" (not in existing layouts automatically).

## Create an AI assistant
- Without code: Asistentes IA → "Crear asistente" (name, icon, instructions, model tier, reference docs).
- Built-in: add an object to `BUILTIN` in `app/modules/assistants.js`
  (`{id:'b-…', name, icon, tier, description, instructions, starters}`), or `route` to open a module.

## Claude specialists and OS tools (2.0)
- Specialists (`SPECIALISTS` in `app/shell/apps.js`): `{id, name, icon, tools:[…], instructions}`.
  They appear as chips on the desktop and in the Chat profile selector.
- Tools (`TOOLS` in `app/core/os-tools.js`): `{name, description, input_schema, confirm?, run(args)}`.
  `run` must validate its arguments and only touch data through `store` / `calendar` / module APIs;
  set `confirm` for anything destructive or that affects Google. Give a specialist access by adding
  the tool name to its `tools` list.

## Calendar sources
To show another kind of item in the calendar, add its kind to `KINDS` and a mapping block in
`events()` of `app/core/calendar.js` (return the common event shape), plus routing in `moveEvent`
/ `deleteEvent` if it is editable. Give it a `type` and a layer via `L(role, preferred)` — layers
are the user's Google calendars, never hard-coded categories.

## Connectors (Google Calendar / Sheets / Drive)
`app/core/connectors.js` wraps the `mcp` capability: `call(server, tool, input, {read})` returns the
tool payload, retries ONE time only for reads stamped `retryable`, never retries writes, and
`connectorError(e)` maps every error code to its specific fix. Server names are the claude.ai
display names in `SERVERS`. Tools must be declared in the publish manifest (see CLAUDE.md) or calls
reject `not_in_manifest`. Never embed the user's calendar/sheet IDs in code: discover them at
runtime and store them in `meta`.

`school.js` flow: Claude (quick tier, one JSON call) classifies the sentence → deterministic reads
locate the target (RA block on row 4 + first free/placeholder row 9-48 of the subject tab; class
time from the class calendar; duplicate check on the homework calendar) → preview → write → read
back. Colors: created `colorId '5'` (yellow), done `'8'` (graphite) + `✅ ` title prefix. With a
«cosas hechas» calendar configured (`doneCal`), done = copy there + delete original (`moveToDone`).

## Cross-module conventions
- Navigate with `ctx.navigate(route, params)` (opens/focuses that app's window); modules read
  `params.action`, `params.id`, etc. Existing entry points:
  `calendar {date, view:'day'|'week'|'month'|'year'|'agenda'|'upcoming', action:'new', create:{start,end,allDay,title}}`,
  `chat {profile, text}` (text is sent automatically), `summaries {action:'new'|'home', mode:'chuleta'|'resumen', conv, docIds, pages}`,
  `library {action:'upload', id}`, `planner {action:'newTask'|'newExam', view:'plan'|'month', task}`,
  `flashcards {action:'review'|'newCard'|'generate', summaryId, docId, doc, fromMistakes}`,
  `exams {action:'new', docIds, id}`, `notes {action:'new', id}`, `focus {action:'start', minutes, label}`,
  `settings {action:'export'}`, `modules {configure}`.
- Shared helpers: subjects (`core/subjects.js`), mistakes (`core/mistakes.js`), XP events
  (`xp.event('review'|'summary'|…)`), documents (`core/docs.js`).
- React to data changes with `bus.on('store:change', ({kind,id}) => …)` and re-render through
  `scheduler()`; unsubscribe in `unmount`.
