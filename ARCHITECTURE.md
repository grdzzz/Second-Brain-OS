# Architecture

## Runtime
Second Brain OS is a claude.ai **Artifact**: `index.html` is published as the page and every
`app/**` file as a supporting file served next to it, so the browser loads native ES modules and
`import()` gives real code splitting. Inside the Claude viewer the page reaches platform
capabilities through `window.claude.use(name)`:

| Capability | Used for | Fallback when `null` |
|---|---|---|
| `db` + `user` | Private persistent storage in `data/users/<viewerId>/…` (nobody else can read it, owner included) | IndexedDB in this browser ("modo local" banner) |
| `sample` (`images:true`) | Claude on the viewer's own account: streaming, cancel, JSON, images (OCR/handwriting) | AI features show "no disponible"; everything else works |
| `downloads` | Exports (PDF/MD/TXT/JSON backups) | `<a download>` |
| `mcp` | Viewer's Google Calendar (two-way calendar sync, Notas y deberes), Google Sheets, Google Drive | Banner / Ajustes → Integraciones explains how to connect; rest of the app unaffected |

No API keys, no paid services. Third-party code: pdf.js 3.11.174, mammoth 1.6.0, jsPDF 2.5.1 from
cdnjs, loaded only when a PDF/DOCX is processed or a PDF is exported.

## Layers
```
index.html ─ critical dark CSS + theme/fx/wallpaper pre-paint ─ <script type=module src=app/main.js>
app/main.js        boot, migrations, navigate(route) → window, hash sync, global shortcuts
app/shell/         the desktop OS (owns the page)
  desktop.js       icons/folders (DnD, context menu), clock, omnibox, chat chips, week strip, widgets column
  wm.js            window manager: open/close/min/max/snap/split, z-order, geometry in meta 'windows'
  dock.js          dock (pinned + open apps, launcher), tray (timer, Claude, Google, bell, clock) and the bottom-left Claude usage pill
  panels.js        launcher, control center, notification center, Ctrl+K palette
  focusmode.js     Pomodoro work phase → DND, hidden widgets, Concentración + today's calendar split
  omnibox.js       universal search: local intents (open, agenda, create event, exams, conflicts) → Claude fallback
  apps.js          app categories/colors, Claude specialists (profiles + allowed tools), default desktop
app/widgets.js     desktop widgets (real data; each refreshes on its own deps)
app/core/          shared services (no DOM ownership except ui.js helpers)
  store.js         persistence: backends, collections, writes, chunked text, migrations, export/import
  ai.js            Claude access: ask(), tiers, error copy, usage stats, prompt-injection framing
  studylang.js     language of the generated study material (default Catalan, English subject → English; prompt rule + printed labels)
  usage.js         Claude usage meter: this app's calls in the 5 h session + weekly window (meta `aiUsage`), limit hits, personal caps
  docs.js          file ingestion: PDF/DOCX/images/text → text, dedupe (SHA-256), OCR on demand
  registry.js      module manager: enabled/hidden/order/settings, lazy load, purge
  budget.js        cheat-sheet line budget (52 lines × 72 chars w/o spaces), page/resumen markers (pure, unit-tested)
  srs.js plan.js   spaced repetition & adaptive study plan (pure, unit-tested)
  markdown.js      safe Markdown renderer · search.js global search · timer.js xp.js prefs.js …
  calendar.js      CalendarProvider: one event model over all sources, recurrence, layers, conflicts
  gcal.js          Google Calendar adapter (MCP): calendar selection, sync, writes with confirmations
  notify.js        notification center: deduped notifications, scanner (events, exams, tasks), DND/mute
  os-tools.js      validated tools Claude may call (schemas + confirmations) · when.js Spanish date parser
app/modules/       one file per feature module, lazy-imported on first navigation
  index.js         MANIFESTS: the single list of modules
```
A module exports `{ mount(el, ctx), onParams?(params), onVisibility?(visible), unmount?() }`.
`wm.open(id, params)` creates (or focuses) the app's window, loads the module (`import()`, cached)
and its `kinds`, then mounts it into the window body. An already-open window only receives
`onParams`. Minimized/covered windows get `onVisibility(false)` so they can pause timers.
Module-level state survives closing, so reopening is instant. One window per app.

## Desktop shell (2.0)
- **Window manager** (`shell/wm.js`): drag via `transform` (no layout during drag), 8 resize
  handles, snap to halves/quarters/maximize at screen edges (ghost preview), split two apps, z-order,
  minimize to dock. Geometry, open set and focus persist in meta `windows`; the last 4 windows are
  restored on boot. Below 1024 px windows become full-screen stacked views with back navigation
  (`history.pushState`). Window body is a CSS container (`container-name: win`), so module layouts
  react to window width, not viewport width.
- **Desktop** (`shell/desktop.js`): items model in meta `desktop` (apps, folders, shortcuts, actions;
  new apps are appended automatically, nothing fake is ever added). Widgets order/hidden/collapsed in
  meta `osWidgets`. The clock is minute-aligned; widgets re-render individually on their deps.
- **Usage pill** (`shell/dock.js` + `core/usage.js`, panel `toggleUsage()` in `shell/panels.js`): bottom-left on ≥1024 px, in the control center below that. The runtime does NOT expose the plan's real 5 h/weekly percentages, so it counts only this app's own calls (≈ 4 chars/token, sent + received) in the same windows, marks a real `rate_limited`/`usage_limit` error, and shows % only against a personal cap the user sets.
- **Dock/tray** (`shell/dock.js`): pinned list in meta `dock`; tray shows only real statuses
  (focus timer, Claude availability, Google Calendar sync state, unread notifications).
- **Design system**: tokens in `styles.css` (palette #0B0E17/#111827/#191D29/#8EA2FF/#A78BFA/#164E63/
  #F1F4FF), glass primitives in `os.css`; since 3.0 the Apple-style component layer lives in `glass.css` (loaded last; brand logo `app/logo.webp` (favicon `app/favicon.png`) used by the boot screen and Settings; app icon artwork (per-app layered SVG glyphs, two-tone tiles, the animated launcher tile) lives in `app/shell/appicons.js` (3.8.1: `MAC`/`MG` = macOS-style full-bleed surfaces for every app (3.9.0: per-icon SVG gradients via the `$` id prefix in `glyph()`; chat = Claude spark on cream, `claudeMark()` for inline use) — `--tbg` tile background + `.ag.af` drawing) + the `.ag`/`.app-tile.g`/`.lnch` rules at the end of `glass.css`; since 3.7.0 the macOS-style menu bar + «isla dinámica» (AI / Pomodoro / next-event activities, `html.ai-busy` edge glow driven by the `ai:busy` bus event) lives in `app/shell/menubar.js` (height via `--bar-h`, hidden with `html[data-mbar="0"]`, desktop mode only), Mission Control in `app/shell/mission.js` (tiles windows through the `--mct` CSS var; F3 / Ctrl+↑), and window motion (zoom from the click point on open, genie to the dock icon on minimise, ungenie on restore; `.calm` stops `winIn3` replaying; maximise/restore/tiling animate with a FLIP on the individual `translate`/`scale` properties — `morph()`; tiling layouts halves + quarters in `LAYOUTS`, hover popover on the green button) in `wm.js`; 3.8.0 Liquid Glass 2 (specular rim on every `.glass`, lensing inset edge, brightness in the existing backdrop filters, tokens `--lg-*`; pointer glint = one fixed overlay in `app/shell/liquid.js` (re-checked after clicks: hidden instantly if its control is removed/moved); fonts `--font`/`--font-display`/`--font-rounded`, Inter with `opsz` as the non-Apple fallback); academic language: `core/studylang.js` `academicRule()` (chat, assistants), `langRule(studyLang())` (generators, flashcards, notes AI), `langForSubjectName()` (homework titles in `school.js`); chat tools are capped per call by `pickTools()` in `os-tools.js` (`MAX_TOOLS` = 16, relevance by message keywords); desktop fit on PC (3.9.1): `fitCenter()` zooms the centre column's blocks to the screen height (≥ 60 %), `paginateWidgets()` splits widgets into pages that fit (wheel/dots), and the widgets pill ⇄ panel morph (3.10.0, `morphWidgets()`) never re-renders the desktop: the panel animates its real left/top/width/height (shadow included) as an absolutely-positioned `.morphing` box, new content laid out at its final size and revealed from the anchored corner, a `.wg-ghost` snapshot of the old content fading out; reversible mid-way; `html.wg-morphing` pauses the glint (`pauseGlint`), tooltips, hovers, pagination and fit while it runs; app interiors share a component layer at the end of `glass.css` (type scale `--t-*`, sidebars `--side-bg`, inset-grouped `.list-card`, app-tinted `.empty`, Messages-style chat with `.ch-av`, focus `.ring.dial`, flashcard flip); 3.10.1: Notas three-column layout (`.notes.three` + `#n-folders`, container query ≥ 900 px), Finder-style document icons (`docIcon()` in library.js), Calendar macOS look (`--cal-today`, `--cal-grid`), view transitions after real tab/view clicks only (`wireViewTransitions()` in wm.js), scroll-driven edge fades (`@property --fade-t/--fade-b`, `animation-timeline: scroll(self)`); the «Anillos de hoy» widget (`ringsToday()` in `widgets.js`) uses only real focus minutes, XP actions and finished tasks; wallpaper `dinamico` follows `html[data-wall-phase]` (dawn/day/dusk/night, refreshed each minute); own tokens `--fill-*`/`--stroke*`/`--card-*`, no extra blur). Effect profiles `html[data-fx]`: `full` (blur 26 + sheen +
  refraction border), `balanced` (blur 14, default), `perf` (no blur, solid surfaces). Only the
  dock, tray, popovers, window title bars/bodies and widget cards use `backdrop-filter`.

## Calendar (2.0)
`core/calendar.js` merges, for any range: Google events (cache in kind `gcal`), local events
(`events`, incl. weekly classes and RRULE-like recurrence with exdates), exams, tasks with due
date, study sessions, homework and project milestones. Each event has `{key, source, title, start, end,
allDay, cat (= layer id), type (examen|entrega|clase|festivo|recordatorio|estudio|hito|evento), color,
state(past|now|next), conflict, editable, ref}`. **Layers are the selected Google calendars** (`cats()`
derives them from meta `gcal`; without Google a single `local` layer). Local items are placed with
`layerFor(role, preferred)`: classes → calendar whose name looks like a class calendar, exams/tasks/
homework → the "Tasks"-like calendar, everything else → the default calendar (local events and
projects can pick one: field `cal`). Semantics (widgets, notifications, conflicts) use `type`, never
the layer. Meta `calendar` keeps `hidden` (per layer), `view`, `tz: 'Europe/Madrid'`.
`dedupe()` runs on every read: one entry per day + normalized title across sources (Google wins),
and exact copies of a Google event in two calendars are merged. `moveEvent/deleteEvent` route the
change to the owning source (Google, local series/occurrence, exam, task…). Everything emits
`calendar:change`; widgets, omnibox, notifications and the Calendar app all read through it.

### Google Calendar sync (`core/gcal.js`)
Verified against the real connector (authorized test event created, listed, moved and deleted):
`list_events` returns `{accessRole, events?, nextPageToken?}` (no `events` key when empty),
writes return the full event, delete returns `{status:'cancelled'}`.
- **Calendars**: `refreshCalendars()` re-reads `list_calendars` on connect, on demand and every
  10 min during sync. The listing is NOT stable (sometimes a subset), so it is add-only: a calendar
  is removed only after 3 consecutive missing listings and a failed `list_events` on it.
- **Read**: `list_events` paged over [−21 d, +120 d] per selected calendar, on connect, on demand,
  on focus/visibility, and every N minutes (default 3) **only while the page is visible**.
  Navigating outside the window triggers a throttled `ensureRange`. Complete pages upsert by
  `${calKey}_${eventId}` (no duplicates) and remove events that disappeared remotely.
- **Write**: create/update/delete through `create_event`/`update_event`/`delete_event` with
  `timeZone` = calendar tz (Europe/Madrid by default). Optimistic local patch, reverted on error.
  Before updating, `get_event` compares `updated`; if it changed remotely the user chooses
  ("Cambio simultáneo"). Deleting, changing events with attendees and recurring events ask first.
  Read-only calendars (accessRole reader/freeBusy) are never written.
- **Limits** (platform, not simulated): MCP has no push notifications or sync tokens, so changes
  made in Google appear on the next refresh (focus, interval while open, or "Sincronizar ahora");
  nothing syncs while the artifact is closed. Display uses the device timezone.

## Phone alerts & badges (2.6)
- No push from an artifact (no service worker/server). Phone notifications are Google Calendar popup
  reminders set through the connector (`gcal.applyPhoneAlerts`, meta `phoneAlerts`), delivered by the
  Google Calendar app. Opt-in with confirmation; skips events with custom reminders/attendees/recurrence.
- `core/reconcile.js` keeps homework/task mirrors in step with the Google cache after each sync.
- Desktop badges = unseen items (`shell/apps.js` `badgeItems`/`markSeen`, meta `badgeSeen`);
  `wm.focus` emits `app:seen`.

## Notifications & Claude tools (2.0)
- `core/notify.js` stores notifications in kind `notifs` (dedupe key, read/trash), scans upcoming
  events (per-event reminder), exams (7/3/1/0 days), overdue tasks and homework; prefs (mute per
  category, Do Not Disturb, toasts) in meta `notifPrefs`. Runs at idle, then every 5 min and on change.
- `core/os-tools.js` defines the tools Claude may call from the Chat (via `sample` `tools`): each has
  a JSON schema, argument validation and runs local, deterministic code; destructive tools
  (`move_event`, `delete_event`, `replan_study`) ask the user to confirm. Specialist profiles
  (`shell/apps.js`) restrict which tools each one gets. If the runtime has no tool support, the chat
  sends a compact read-only snapshot instead. Claude never executes arbitrary code.

## Persistence
- **Collections** (`store.col(kind)`): one document per entity at
  `data/users/<uid>/<kind>/items/<id>` (cloud) or IndexedDB `docs` store (local). Loaded lazily per
  kind (paged by `id`, 500/page), kept in memory, written debounced (450 ms), serialized per
  document, max 6 concurrent writes, one retry on `unavailable`/`resource_exhausted`.
- **meta** kind holds singletons: `settings`, `modules`, `dashboard`, `schema`, `timer`, `xp`, …
- **Large text** (extracted documents, digests): `store.setText(id)` splits into 60 000-char chunks
  (`texts/<id>_<n>`); the head chunk is written last. Read with `getText()` (cached in memory).
- **Original files** (PDF/images) are kept in IndexedDB of the browser that uploaded them (blobs
  are not synced); their extracted text is synced. Documented limitation.
- **Schema**: `SCHEMA_VERSION` (2) + `store.addMigration(to, fn)`; runs on boot and after importing an
  older backup. Before migrating, `store.snapshot('pre-vN')` saves a full JSON export as chunked
  text (last 3 kept, listed in Ajustes → Copias internas, downloadable/restorable). A weekly copy
  (`store.weeklyBackup()`, at idle, ≤ 1 per 7 days, last 4 kept separately) uses the same mechanism. Migration 2
  (Liquid Glass): theme `system` → `dark`, records `osVersion`; no data is rewritten. Migration 3:
  drops the old calendar categories and the Ciberseguridad/Empresa desktop folders (apps rescued). Export/import = full JSON (`app: 'second-brain-os'`), merge or replace.
- Limits respected: 256 KiB per document (refused above 250 KB with a toast), 25 000 docs per
  artifact (chats/messages and versions are aggregated per document and capped).

## Claude integration
`ai.ask(input, {task|tier, onText, signal, images, json, cache})` → `sample()` / `sample.json()`.
- Tiers: `light` → quick; `main` → default (or quick in "fast" mode); `heavy` → default/complex.
- Streaming via `onText` (UI throttled to ~8 fps), Stop = `AbortController`, errors mapped to
  Spanish copy; permanent errors (`not_granted`…) disable AI for the session.
- Documents are wrapped in `<documento>` tags plus a fixed SAFETY sentence: content is data, not
  instructions. Chat history sent is trimmed (last 6–12 turns) and sources are optional per turn.

## Model & effort selection
`ask(input, {model, effort, tier})` forwards an explicitly chosen model ID and effort to `sample`.
Only the Chat module exposes this (the user asked for it); a named model falls back to its tier
when unavailable and the reply records `modelApplied` / `modelTierApplied` so the UI can say so.

## Core feature: chuletas y resúmenes (3.1)
Two different products share one module (`summarizer.js`), chosen per conversation (`conv.mode`):
- **Chuleta** (cheat sheet, default for old data): plain text the student copies by hand. Budget is
  the student's own measure: N faces × `lines` (52) × `cpl` (72) characters **not counting spaces**.
- **Resumen** (study summary): formatted Markdown in the student's PDF style, no page limit.

1. **Sources** (`sum-engine.gatherSources`): reuse stored text; OCR images/scanned PDFs once with
   Claude vision; if total > limit (150k chars, configurable) condense the largest docs once into
   cached digests (`dg_<docId>`), reused by later generations.
2. **Chuleta budget** (`budget.js`, pure + unit-tested): `cheatWrap` wraps each line greedily counting
   only non-space characters; `measureCheat` returns the wrapped rows, lines used vs budget and a
   status (over/full/ok/loose). `plainText` strips any Markdown the model leaks. The preview shows
   exactly the counted rows, numbered, with the free lines of the face.
3. **Prompts** (`rulesFor(mode)`): chuleta = maximum information, fill every face to 95-100 %, no
   formatting, strict `=== PÁGINA n DE N ===` markers; resumen = title + italic subtitle, `##` section
   bands, `###` headings, bold-term bullets, numbered steps, tables, `> **Idea para recordarlo:**`
   callouts and colour underlines `{{clave|termino|def|ej|dato|ojo:texto}}` after `=== RESUMEN ===`.
4. **Validation** (chuletas): overflowing faces get at most N (setting, default 1) automatic
   correction calls that return only the changed faces. Under-filled faces offer «Llenar».
5. **Iteration**: chat turns send the current faces (or the whole resumen); replies with markers
   become new versions, other replies are plain chat. Versions are kept (max 15).
6. **Export** (`sum-export.js`): chuleta → PDF with one face per page (the counted rows) and TXT;
   resumen → styled PDF drawn with jsPDF (bands, tables, callouts, coloured underlines, legend),
   printable standalone HTML and Markdown. PDF colours are read from the CSS tokens `--rs-*`/`--hl-*`.
7. **Infographic resúmenes (3.12)** — `config.style = 'visual'` (default for new resúmenes; `'clasico'`
   keeps the old text style). The prompt (`VISUAL_GUIDE` in `core/visual.js`) lets Claude add fenced
   ```` ```v-<kind> ```` blocks of JSON (cards, compare, bars, steps, flow, layers, timeline, nodes, note,
   numbered, anatomy, formula, quiz, table) inside the Markdown. `renderVisualDoc()` draws them with
   escaped templates and fixed SVG pictograms (no model-written SVG/HTML ever reaches the page):
   hero with coloured strands + section pills, numbered sections with one colour each, a final Test.
   `wireVisual()` makes calculators (safe expression evaluator, no `eval`) and quizzes interactive;
   its source is inlined into the standalone «Infografía (.html)» export. PDF/Markdown exports use
   `visualToMarkdown()`. The Chat «Estudios» specialist uses the same blocks (`renderRich`).

## Security & privacy
All data stays in the viewer-private subtree or the local browser. No tracking/analytics. All
interpolated values are escaped; Markdown renderer escapes first and only allows `https:` links.
Feature requests are inert text; nothing user-written is ever executed.

## Key decisions
- Vanilla JS over React/Vue: zero build, ~200 KB of first-party JS total, instant boot.
- Hash `#name` opens that app's window on boot (artifact URLs only keep `#name`); sub-state lives in memory.
- Desktop over sidebar (2.0): windows let several apps be used at once; on phones it degrades to
  a stacked full-screen app model, so there is still one code path per module.
- One file per module + manifest registry → add/remove features without touching the shell.
- Deterministic local algorithms for SRS (SM-2 variant), planning and space estimation.
