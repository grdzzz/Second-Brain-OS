# CLAUDE.md — Second Brain OS

Personal study/productivity OS that runs as a **claude.ai Artifact** (multi-file page) with
Claude integrated through the artifact runtime. UI language: **Spanish**. Code/comments: English.
Since 2.0 the UI is a "Liquid Glass" desktop: icons/folders + clock/search + widgets, every app in a
window (window manager), dock + tray, control/notification centers, and a system-wide calendar
(local layers + two-way Google Calendar sync).

Read in this order when starting a session: this file → `ARCHITECTURE.md` → `MODULES.md`.
`PERFORMANCE.md` before touching rendering/storage; `CHANGELOG.md` for recent history.

## Hard rules
1. **No build step, no framework.** Vanilla ES modules served as-is. `index.html` + `app/**`.
2. **Priorities:** speed > real functionality > simplicity > scalability > looks.
3. **Every feature is a module** declared in `app/modules/index.js`. Never hard-wire a module
   into the shell; use the manifest (`route`, `kinds`, `deps`, `settings`, `commands`).
4. **Storage only via `app/core/store.js`** (`store.col(kind)`, `store.meta(id)`, `store.getText/setText`).
   Never use localStorage for real data (only per-device UI conveniences, wrapped in try/catch).
   Document bodies must stay < 250 KB (store refuses bigger); large text goes through `setText` (chunked).
5. **AI only via `app/core/ai.js` `ask()`**, only on an explicit user action (never on load or
   navigation, never in loops). Wrap user documents with `wrapDocs()` + `SAFETY`.
   Use `task:'light'` (quick tier) for small jobs, `'main'`/`'heavy'` otherwise. One batched call
   beats many small ones. Handle every error code via `errorText(e)`; never auto-retry.
6. **Escape all data** put into HTML with `esc()` (util.js). Markdown goes through `renderMarkdown()` (safe).
7. External scripts only from `cdnjs.cloudflare.com`, pinned versions, loaded lazily with `loadScript()`.
   No analytics, no third-party services, no secrets in the frontend.
8. Local logic first (planning, SRS, stats, page-space estimation are deterministic JS).
9. Disabling a module must **never delete data**. Only "Desinstalar → borrar datos" (double confirm) does.
10. After significant changes: run tests, update `CHANGELOG.md` and the relevant doc, republish.
11. Apps open in windows: navigate with `ctx.navigate(route, params)` / `wm.open(id, params)`; never
    assume a module owns the page. Size responsive rules with `@container win` (see os.css).
12. Dark theme is the default; colors/glass only through tokens (`styles.css` :root, `os.css`).
    `backdrop-filter` only on the few layers that already use `.glass`; `data-fx=perf` must stay blur-free.
13. Calendar data goes through `core/calendar.js` (never read gcal/events kinds directly in UI);
    Google writes only through `core/gcal.js` (confirmations, conflict check, no duplicates).
14. Claude actions on data only via validated tools in `core/os-tools.js` (destructive ones confirm).
15. Before a schema migration the store snapshots everything (`store.snapshot`); keep it that way.

## Commands
```bash
npm test                         # unit tests (pure logic: budget, srs, plan, markdown)
node tests/smoke.mjs             # e2e: every module mounts, summarizer flow, persistence, mobile widths
node tests/flows.mjs [shotsDir]  # e2e: phase 2/3 flows, large docs, 2000-doc scale, screenshots
node tests/school-chat.mjs       # e2e: Notas y deberes (mocked Google connectors) + Chat model/effort
node tests/os.mjs                # e2e: desktop, windows, omnibox, calendar, Google sync both ways, notifications, tools
MOCKDB=1 node tests/smoke.mjs    # same, against an in-memory mock of the cloud `db` capability
node tools/serve.mjs 5173        # local dev server (no Claude runtime: IndexedDB + "IA no disponible")
```
e2e tests inject `tests/mock-claude.js` (dev-only, never published). cdnjs is blocked in some
sandboxes: set `CDN_LIBS=<dir with node_modules of jspdf@2.5.1 pdfjs-dist@3.11.174 mammoth@1.6.0>`
to serve those libraries from npm copies during tests.

## Publishing (Artifact tool)
Publish `index.html` with `files` = every file under `app/` at the same relative path, and
`capabilities` = `{"db":{}, "user":{}, "sample":{"images":true}, "downloads":true, "mcp":{"servers":[
{"server":"Google Calendar","tools":["list_calendars","list_events","get_event","create_event","update_event","delete_event"]},
{"server":"Google Sheets","tools":["get_spreadsheet","get_values","update_values"]},
{"server":"Google Drive","tools":["search_files"]},
{"server":"host:claude_browser","tools":["preview_start","navigate","get_page_text","read_page","find"]}]}}` — a non-empty declaration replaces the whole
set, so always restate all of it. Adding a connector tool = add it here AND in the publish call.
Republish to the SAME artifact URL (pass `url`) so users keep their data (db is per artifact).
Artifact URL: https://claude.ai/artifact/VaKWpbFTzkMfSsPKURhw1F (republish to this URL).

## Map
- `app/main.js` boot, migrations, navigate→window, shortcuts · `app/styles.css` tokens + components · `app/os.css` glass/desktop/windows/dock/calendar · `app/glass.css` 3.0 design layer (loaded last; tokens `--fill-*`, `--stroke*`, `--card-*`)
- `app/shell/*` desktop (icons, folders, clock, week, widgets), wm (window manager), dock (+tray), panels (launcher, control center, notifications, palette), omnibox (universal search), apps (categories, Claude specialists, default desktop), focusmode (Pomodoro focus mode), appicons (per-app glyph artwork + launcher tile), menubar (top menu bar, isla dinámica, Claude edge glow), mission (Mission Control), liquid (Liquid Glass pointer glint)
- `app/widgets.js` desktop widgets (real data only)
- `app/core/*` shared services (store, ai, connectors, docs, registry, ui, icons, budget, srs, plan, markdown, search, timer, xp, prefs, subjects, mistakes, calendar, gcal, notify, os-tools, when, usage, studylang, jarvis-brain, visual = infographic blocks for resúmenes/chat)
- `app/modules/*` feature modules; `summarizer.js` + `sum-engine.js` + `sum-export.js` = core feature (chuletas = plain text with a line budget; resúmenes = formatted, no limit)
