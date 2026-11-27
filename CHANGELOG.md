# Changelog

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
