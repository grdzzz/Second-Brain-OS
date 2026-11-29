# Roadmap

Ideas ordered by expected value. Add new ones from the in-app "Solicitudes de funcionalidades".

## Next
- Sync original files across devices using the artifact `assets` capability (today originals stay
  in the uploading browser; extracted text is synced).
- Per-page "ya la he copiado" feedback aggregated per paper/layout (separate calibration per pen/notebook).
- Summary templates per subject (e.g. formulas-first for physics, timelines for history).
- Visual drawing reservation editor (drag a box on the page preview instead of typing `[esquema | N líneas]`).
- PDF export with an embedded Unicode font (math symbols, Greek) — today standard Latin-1 fonts.

- Completing a calendar-linked task in the Planner should also gray it in Google Calendar.
- Calendar: drag between all-day row and time grid; ICS import/export; per-calendar colors from Google.
- Display events in the calendar's timezone (today: device timezone; writes use Europe/Madrid).
- Desktop: free icon positions (today grid order) and multiple desktops.
- Exams pending ("tengo examen el jueves") could also create a planner exam with topics.

## Later
- Weekly review screen (what was studied, plan adherence, upcoming exams).
- Import from Anki (CSV) and export flashcards to CSV.
- Optional dictation (`dictation` capability) for notes and chat.
- More modules: certificates & courses, English vocabulary, programming projects, reading list.

## Known limitations
- Google Calendar sync is periodic (on open, focus, every few minutes while visible, or on demand):
  the connector has no push/sync tokens and nothing runs while the artifact is closed.
- AI requires opening the app inside Claude (the `sample` capability); outside, local features work.
- Page fit is an estimate (calibrable), not a guarantee; very irregular handwriting needs feedback rounds.
- Word: only `.docx` (not legacy `.doc`); images inside DOCX are ignored.
- Scanned PDFs: OCR covers the first 40 pages per document.
