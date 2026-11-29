# Performance

Priority order of the project: **speed > functionality > simplicity > scalability > looks**.

## Measured (local dev server, Chromium headless, this repo at v1.0.0)
Numbers come from `tests/smoke.mjs`, `tests/flows.mjs` and a timing script (`perf` export of
`app/main.js` exposes `boot` and per-module mount times; Ajustes → Rendimiento shows them live).

| Metric | Result | Target |
|---|---|---|
| First contentful paint | ~400 ms | usable UI < 2 s |
| App boot (store init → dashboard mounted) | 41–48 ms | — |
| First mount of a module (code already fetched) | 4–38 ms (dashboard 38) | instant feel |
| Re-visiting a module | 1–7 ms | ~instant |
| Ingest 789 KB text file (hash, store, 14 chunks) | ~200 ms | non-blocking |
| Library with 2 000 documents | 21 DOM rows (virtualized), render < 60 ms | — |
| Search over 2 000 docs (incl. 150 ms debounce) | ~165 ms; palette ~200 ms | — |
| First-party code | core 104 KB + modules 280 KB (lazy) + CSS 38 KB, unminified | — |

Not measured here (outside our control): Claude response latency (depends on the service; quick
tier answers in seconds, default/complex think first), `db` round-trips in the real viewer, CDN
download of pdf.js/mammoth/jsPDF (only when used).

## 2.0 Liquid Glass desktop: before / after
Same machine and method (Chromium headless, local server, mocked Claude, 3 cold runs).

| Metric | 1.1.1 (sidebar shell) | 2.0.0 (desktop + windows) |
|---|---|---|
| First contentful paint | ~400 ms | 60–212 ms |
| App boot (store init → shell ready) | 41–48 ms | 26–29 ms (desktop + widgets) |
| Open an app window (first time, code fetched) | — | 20–49 ms (calendar 33–40, summarizer 21–43) |
| Re-open a closed window | 1–7 ms (revisit) | 7–14 ms |
| Initial transfer (uncompressed, no CDN libs) | — | 289–362 KB |
| First-party code | core 104 KB · modules 280 KB · CSS 38 KB | core 200 KB · modules 448 KB (lazy) · shell+widgets 100 KB · CSS 72 KB |

Why it stayed fast: the desktop loads no module code except pinned apps' code at idle; widgets load
only their own kinds; windows move with `transform` (no layout per frame); clock updates once per
minute (seconds only if enabled); widgets re-render individually; Google sync runs only while the
page is visible.

### Effect profiles
`html[data-fx]` — `full`: blur 26 px + sheen + refraction border; `balanced` (default): blur 14 px;
`perf`: no `backdrop-filter`, solid surfaces, no shadows/animations on windows. Blur is limited to
dock, tray, popovers, window chrome and widget cards (never per list row). `prefers-reduced-motion`
and the Motion setting disable transitions. On weak devices use Centro de control → Modo rendimiento.

## Techniques in place
- No framework, no build: native ES modules; each feature module is `import()`ed on first visit,
  then prefetched in idle time; modules keep state so revisits are instant.
- Data loaded lazily per collection (only the kinds a module/widget declares); large text in
  separate chunked documents, fetched on demand and cached.
- Heavy libraries lazy-loaded from cdnjs only when a PDF/DOCX is processed or a PDF exported.
- Debounced writes (450 ms) + per-document serialization + max 6 concurrent writes; debounced
  search (90–150 ms) and autosave (500–700 ms); rAF-batched re-renders (`scheduler()`).
- Virtualized lists (library > 120 docs, flashcards list); grid view capped at 400 items.
- Streaming UI updates throttled (~8/s); paper preview re-render on resize debounced.
- Images downscaled to ≤1600 px JPEG before storage/AI; thumbnails 240 px.
- Fonts stylesheet non-blocking; critical CSS + theme applied before first paint.

## Claude usage optimisation
- Zero AI calls on load or navigation; all calls are explicit user actions.
- Documents processed once: extracted/OCR'd text and digests are stored and reused (verified by
  `flows.mjs`: "digest reused on regenerate").
- Oversized notes condensed once into cached digests instead of resent every time.
- Chat sends only the current pages + trimmed history; original notes optional per message.
- Overflow fixes return only the changed pages; max automatic attempts configurable (default 1).
- Batched calls: whole flashcard sets, whole exams, all open answers graded in one call.
- Quick tier for small tasks (note actions, translations, corrections); deterministic local code for
  SRS, plans, stats and page-space estimation.

## Avoiding regressions
- Run `npm test`, `node tests/smoke.mjs`, `node tests/flows.mjs`, `node tests/school-chat.mjs`, `node tests/os.mjs` before publishing. The suites fail on
  any console error, mobile overflow (390 px) or broken flow.
- Never subscribe/load data inside render functions; never call `ask()` from render, timers or loops.
- New lists that can exceed ~150 rows must use `virtualList()`.
- Keep per-module files lazy; do not import feature modules from `main.js` or `core/`.
- Do not add `backdrop-filter` to new elements; reuse `.glass` on a container instead.
- Widgets/timers must not poll faster than once a minute (except the running focus timer).
