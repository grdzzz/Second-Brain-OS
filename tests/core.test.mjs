// Unit tests for pure logic: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { pageCapacity, measure, validatePage, wrapLines, calibrateFromSample, applyFeedback, splitPages, joinPages, DEFAULT_PROFILE } from '../app/core/budget.js';
import { schedule, newSrs, isDue } from '../app/core/srs.js';
import { buildPlan, topicNeed } from '../app/core/plan.js';
import { renderMarkdown, toggleTask } from '../app/core/markdown.js';

test('capacity: A4 default is a plausible handwritten page', () => {
  const c = pageCapacity(DEFAULT_PROFILE, { paper: 'A4' });
  assert.ok(c.charsPerLine > 50 && c.charsPerLine < 75, 'cpl ' + c.charsPerLine);
  assert.ok(c.rawLines >= 28 && c.rawLines <= 36, 'lines ' + c.rawLines);
  assert.ok(c.lines < c.rawLines, 'safety margin applied');
});

test('capacity: A5, 2 columns, big letters and spacing shrink capacity', () => {
  const a4 = pageCapacity(DEFAULT_PROFILE, { paper: 'A4' });
  const a5 = pageCapacity(DEFAULT_PROFILE, { paper: 'A5' });
  const big = pageCapacity(DEFAULT_PROFILE, { paper: 'A4', letterSize: 'large', spacing: 1.3 });
  const cols = pageCapacity(DEFAULT_PROFILE, { paper: 'A4', columns: 2 });
  assert.ok(a5.chars < a4.chars * 0.6);
  assert.ok(big.chars < a4.chars * 0.7);
  assert.ok(cols.charsPerLine < a4.charsPerLine / 1.8 && cols.lines > a4.lines * 1.8);
});

test('wrapLines greedy wrap', () => {
  assert.equal(wrapLines('', 10), 0);
  assert.equal(wrapLines('hola', 10), 1);
  assert.equal(wrapLines('aaaa bbbb cccc', 9), 2);
  assert.equal(wrapLines('x'.repeat(25), 10), 3);
});

test('measure: headings, formulas, tables and drawings cost more', () => {
  const cap = pageCapacity(DEFAULT_PROFILE, { paper: 'A4' });
  const plain = measure('Texto corto', cap).lines;
  const head = measure('# Texto corto', cap).lines;
  const formula = measure('E = m·c^2', cap).lines;
  const draw = measure('[dibujo: ciclo celular | 6 líneas]', cap).lines;
  const table = measure('| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |', cap).lines;
  assert.ok(head > plain && formula > plain);
  assert.equal(draw, 6);
  assert.ok(table > 2.5);
});

test('validatePage flags overflow and reserved space', () => {
  const cap = pageCapacity(DEFAULT_PROFILE, { paper: 'A5' });
  const long = Array.from({ length: 80 }, (_, i) => `- Punto número ${i} con algo de texto explicativo`).join('\n');
  const v = validatePage(long, cap, DEFAULT_PROFILE);
  assert.equal(v.overflow, true);
  assert.ok(v.overBy > 0);
  const short = validatePage('- uno\n- dos', cap, DEFAULT_PROFILE, 3);
  assert.equal(short.overflow, false);
  assert.equal(short.budget, cap.lines - 3);
});

test('calibration from a sample round-trips to similar capacity', () => {
  const cal = calibrateFromSample({ layout: { paper: 'A4' }, linesWritten: 30, words: 330 });
  const cap = pageCapacity({ ...DEFAULT_PROFILE, ...cal, safety: 0 }, { paper: 'A4' });
  assert.equal(cap.rawLines, 30);
  const words = (cap.chars * 0.92) / 6.6;
  assert.ok(Math.abs(words - 330) / 330 < 0.1, 'words ' + words);
});

test('feedback adjusts density with damping', () => {
  const p = applyFeedback(DEFAULT_PROFILE, { estimatedLines: 30, actualLines: 36 });
  assert.ok(p.charWidthMm > DEFAULT_PROFILE.charWidthMm);
  assert.ok(p.charWidthMm < DEFAULT_PROFILE.charWidthMm * 1.2);
  assert.equal(p.feedback.length, 1);
});

test('splitPages parses page markers and notes', () => {
  const s = 'Intro\n=== PÁGINA 1 DE 2 ===\n# A\n- x\n=== PAGINA 2 DE 2 ===\nB\n=== NOTAS ===\n- aviso';
  const r = splitPages(s);
  assert.deepEqual(r.pages, ['# A\n- x', 'B']);
  assert.equal(r.notes, '- aviso');
  assert.equal(splitPages(joinPages(['a', 'b'])).pages.length, 2);
});

test('srs schedule progression', () => {
  let s = newSrs();
  assert.ok(isDue({ srs: s }));
  s = schedule(s, 2); assert.equal(s.interval, 1);
  s = schedule(s, 2); assert.equal(s.interval, 3);
  s = schedule(s, 2); assert.ok(s.interval >= 7);
  const lapse = schedule(s, 0);
  assert.equal(lapse.interval, 0); assert.equal(lapse.lapses, 1); assert.ok(lapse.ease < s.ease);
});

test('study plan fits availability and prioritises urgent exams', () => {
  const today = new Date(2026, 10, 2).getTime();
  const DAYMS = 86400000;
  const exams = [
    { id: 'e1', title: 'Historia', date: today + 4 * DAYMS, topics: [{ id: 't1', name: 'Tema 1', difficulty: 4 }, { id: 't2', name: 'Tema 2', difficulty: 2 }] },
    { id: 'e2', title: 'Física', date: today + 12 * DAYMS, topics: [{ id: 't3', name: 'Cinemática', difficulty: 5 }] },
  ];
  const { sessions, warnings } = buildPlan({ exams, today, avail: { 0: 90, 1: 90, 2: 90, 3: 90, 4: 90, 5: 90, 6: 90 } });
  assert.ok(sessions.length > 3);
  const perDay = {};
  sessions.forEach((s) => (perDay[s.date] = (perDay[s.date] || 0) + s.minutes));
  Object.values(perDay).forEach((m) => assert.ok(m <= 90, 'day over capacity ' + m));
  assert.ok(sessions.some((s) => s.kind === 'review' && s.examId === 'e1'));
  assert.ok(sessions.filter((s) => s.examId === 'e1').every((s) => new Date(s.date).getTime() < exams[0].date));
  assert.ok(Array.isArray(warnings));
  assert.equal(topicNeed({ done: true }), 0);
});

test('markdown is safe and supports tasks/tables', () => {
  const html = renderMarkdown('# T\n<script>x</script>\n- [ ] a\n- [x] b\n\n| a | b |\n|---|---|\n| 1 | 2 |\n[l](javascript:alert(1))');
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('type="checkbox"'));
  assert.ok(html.includes('<table>'));
  assert.ok(!html.includes('href="javascript'));
  assert.equal(toggleTask('- [ ] a', 0), '- [x] a');
});

import { parseWhen } from '../app/core/when.js';
test('parseWhen: Spanish dates and times', () => {
  const now = new Date(2026, 10, 29, 16, 49).getTime(); // Sunday 29 Nov 2026 16:49
  const d = (ms) => { const x = new Date(ms); return `${x.getMonth() + 1}/${x.getDate()} ${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };
  let r = parseWhen('Crea un evento mañana a las 17:00 dentista', now);
  assert.equal(d(r.start), '11/30 17:00'); assert.equal(d(r.end), '11/30 18:00'); assert.equal(r.title, 'dentista'); assert.equal(r.allDay, false);
  r = parseWhen('añade una sesión de inglés el martes de 10 a 11:30', now);
  assert.equal(d(r.start), '12/1 10:00'); assert.equal(d(r.end), '12/1 11:30'); assert.match(r.title, /inglés/);
  r = parseWhen('examen el 3 de diciembre', now);
  assert.equal(d(r.start), '12/3 00:00'); assert.equal(r.allDay, true);
  r = parseWhen('reunión a las 10 de la mañana el viernes', now);
  assert.equal(d(r.start), '12/4 10:00');
  r = parseWhen('quedar a las 5 de la tarde', now);
  assert.equal(d(r.start), '11/29 17:00');
  assert.equal(parseWhen('abre el calendario', now), null);
});
