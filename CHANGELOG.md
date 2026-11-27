# Changelog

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
