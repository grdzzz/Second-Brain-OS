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
| `mcp` | Viewer's Google Calendar, Google Sheets, Google Drive connectors (Notas y deberes) | Banner explaining how to connect; rest of the app unaffected |

No API keys, no paid services. Third-party code: pdf.js 3.11.174, mammoth 1.6.0, jsPDF 2.5.1 from
cdnjs, loaded only when a PDF/DOCX is processed or a PDF is exported.

## Layers
```
index.html ─ critical CSS + theme pre-paint ─ <script type=module src=app/main.js>
app/main.js        shell: sidebar, top bar, router (#route), command palette, shortcuts, timer pill
app/core/          shared services (no DOM ownership except ui.js helpers)
  store.js         persistence: backends, collections, writes, chunked text, migrations, export/import
  ai.js            Claude access: ask(), tiers, error copy, usage stats, prompt-injection framing
  docs.js          file ingestion: PDF/DOCX/images/text → text, dedupe (SHA-256), OCR on demand
  registry.js      module manager: enabled/hidden/order/settings, lazy load, purge
  budget.js        handwriting space estimator + calibration (pure, unit-tested)
  srs.js plan.js   spaced repetition & adaptive study plan (pure, unit-tested)
  markdown.js      safe Markdown renderer · search.js global search · timer.js xp.js prefs.js …
app/modules/       one file per feature module, lazy-imported on first navigation
  index.js         MANIFESTS: the single list of modules
```
A module exports `{ mount(el, ctx), onParams?(params), unmount?() }`. The router unmounts the
current view, loads the module (`import()`, cached), loads its `kinds` from storage, then mounts.
Module-level state survives navigation, so returning to a module is instant.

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
- **Schema**: `SCHEMA_VERSION` + `store.addMigration(to, fn)`; runs on boot and after importing an
  older backup. Export/import = full JSON (`app: 'second-brain-os'`), merge or replace.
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

## Core feature: handwritten summaries
1. **Sources** (`sum-engine.gatherSources`): reuse stored text; OCR images/scanned PDFs once with
   Claude vision; if total > limit (150k chars, configurable) condense the largest docs once into
   cached digests (`dg_<docId>`), reused by later generations.
2. **Budget** (`budget.js`): profile (line height mm, avg char width mm, costs of headings/
   formulas/table rows, safety %) × layout (paper, margins, columns, spacing, letter size) →
   per-page capacity in lines and chars/line. Per-page reserved lines are subtracted.
3. **Prompt** tells Claude the per-page budget and costs, and a strict `=== PÁGINA n DE N ===` format.
4. **Validation**: each page is measured with a greedy word-wrap simulation (headings, formulas,
   tables, drawing boxes cost extra). Overflowing pages get at most N (setting, default 1)
   automatic correction calls that return only the changed pages.
5. **Iteration**: chat turns send the current pages + occupancy; replies with page markers become
   new versions (merged by page number), other replies are plain chat. Versions are kept (max 15).
6. **Calibration**: from a handwritten sample (lines + words or exact text), optional photo analysis
   by Claude, and feedback after copying a page (damped adjustment of char width).

## Security & privacy
All data stays in the viewer-private subtree or the local browser. No tracking/analytics. All
interpolated values are escaped; Markdown renderer escapes first and only allows `https:` links.
Feature requests are inert text; nothing user-written is ever executed.

## Key decisions
- Vanilla JS over React/Vue: zero build, ~200 KB of first-party JS total, instant boot.
- Hash routing with plain `#name` (artifact URLs only keep `#name`); sub-state lives in memory.
- One file per module + manifest registry → add/remove features without touching the shell.
- Deterministic local algorithms for SRS (SM-2 variant), planning and space estimation.
