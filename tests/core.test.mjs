// Unit tests for pure logic: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { measureCheat, cheatWrap, plainText, splitPages, joinPages, splitResumen, stripHl, CHEAT_DEFAULT } from '../app/core/budget.js';
import { schedule, newSrs, isDue } from '../app/core/srs.js';
import { buildPlan, topicNeed } from '../app/core/plan.js';
import { renderMarkdown, toggleTask } from '../app/core/markdown.js';

test('cheat sheet defaults: 52 lines × 72 characters without spaces', () => {
  assert.deepEqual(CHEAT_DEFAULT, { lines: 52, cpl: 72 });
});

test('cheatWrap counts characters without spaces', () => {
  assert.deepEqual(cheatWrap('', 10), []);
  assert.deepEqual(cheatWrap('hola', 10), ['hola']);
  // 3 words of 4 = 12 non-space chars > 10 → wraps after two words (8 chars)
  assert.deepEqual(cheatWrap('aaaa bbbb cccc', 10), ['aaaa bbbb', 'cccc']);
  // spaces do not count: 10 one-letter words fit in a 10-char line
  assert.equal(cheatWrap('a b c d e f g h i j', 10).length, 1);
  assert.equal(cheatWrap('a b c d e f g h i j k', 10).length, 2);
  assert.deepEqual(cheatWrap('x'.repeat(25), 10), ['x'.repeat(10), 'x'.repeat(10), 'x'.repeat(5)]);
  assert.deepEqual(cheatWrap('uno\n\ndos\n\n', 10), ['uno', '', 'dos'], 'inner blank lines count, trailing do not');
});

test('measureCheat: budget, overflow and status', () => {
  const line = 'x'.repeat(72);
  const full = Array.from({ length: 52 }, () => line).join('\n');
  const v = measureCheat(full);
  assert.equal(v.lines, 52); assert.equal(v.overflow, false); assert.equal(v.status, 'full');
  const over = measureCheat(full + '\n' + 'y');
  assert.equal(over.overflow, true); assert.equal(over.overBy, 1); assert.equal(over.status, 'over');
  const loose = measureCheat('poco texto', { lines: 52, cpl: 72 });
  assert.equal(loose.status, 'loose'); assert.equal(loose.free, 51);
  assert.equal(measureCheat('a b', { lines: 10, cpl: 20 }).chars, 2);
});

test('plainText strips Markdown so cheat sheets stay unformatted', () => {
  assert.equal(plainText('# Título\n- **Rack:** 19 pulgadas\n> nota\n| a | b |\n|---|---|\n| 1 | 2 |'), 'Título\n- Rack: 19 pulgadas\nnota\na | b\n1 | 2');
});

test('splitResumen and colour marks', () => {
  const r = splitResumen('blah\n=== RESUMEN ===\n# Resumen: X\n## A\n- **{{dato:19 pulgadas}}** {{termino:rack}}\n=== NOTAS ===\n- nota');
  assert.equal(r.body.startsWith('# Resumen: X'), true);
  assert.equal(r.notes, '- nota');
  assert.equal(splitResumen('Solo una respuesta normal', { requireMarker: true }), null);
  assert.equal(splitResumen('Solo una respuesta normal'), null);
  assert.equal(stripHl('**{{dato:19 pulgadas}}** {{Término:rack}}'), '**19 pulgadas** rack');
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

import { addCall, view, weekAnchor, SESSION_MS, WEEK_MS, estTokens } from '../app/core/usage.js';
test('usage meter: 5 h session, weekly window, limit hit', () => {
  const t0 = new Date(2026, 11, 7, 10, 0).getTime(); // Monday 10:00
  let u = addCall({}, 100, t0);
  u = addCall(u, 50, t0 + 3600e3);
  let v = view(u, t0 + 2 * 3600e3);
  assert.equal(v.sess.tok, 150); assert.equal(v.sess.calls, 2); assert.equal(v.sess.reset, t0 + SESSION_MS);
  assert.equal(v.week.reset, t0 + WEEK_MS);
  // after 5 h a new session starts with the next call; the week keeps adding
  u = addCall(u, 30, t0 + 6 * 3600e3);
  v = view(u, t0 + 6 * 3600e3);
  assert.equal(v.sess.tok, 30); assert.equal(v.sess.start, t0 + 6 * 3600e3); assert.equal(v.week.tok, 180);
  assert.equal(view(u, t0 + 12 * 3600e3).sess.live, false);
  // fixed weekly reset (Thursday 09:00) and personal caps → percentages
  u = { ...u, resetDow: 4, resetHour: 9, sessCap: 60, weekCap: 1000 };
  const a = weekAnchor(u, t0);
  assert.equal(new Date(a).getDay(), 4); assert.ok(a <= t0 && t0 - a < WEEK_MS);
  v = view(u, t0 + 6 * 3600e3);
  assert.equal(v.sess.pct, 50); assert.equal(v.week.pct, 18); assert.equal(new Date(v.week.reset).getDay(), 4);
  // limit hit inside the session lasts until the session resets
  v = view({ ...u, limitAt: t0 + 7 * 3600e3 }, t0 + 8 * 3600e3);
  assert.equal(v.limit.until, t0 + 6 * 3600e3 + SESSION_MS);
  assert.equal(view({ ...u, limitAt: t0 + 7 * 3600e3 }, t0 + 12 * 3600e3).limit, null);
  assert.equal(estTokens(400, 400), 200);
});

import { studyLang, langRule, l10n, ENGLISH_RE } from '../app/core/studylang.js';
test('study material language: Catalan by default, English subject in English', () => {
  assert.equal(studyLang('', 'auto', 'ca'), 'ca');
  assert.equal(studyLang('', 'es', 'ca'), 'es');
  assert.ok(ENGLISH_RE.test('Anglès') && ENGLISH_RE.test('Inglés') && ENGLISH_RE.test('English B1') && !ENGLISH_RE.test('Xarxes locals'));
  assert.match(langRule('ca'), /TODO en catalán/);
  assert.match(langRule('en'), /inglés/);
  assert.equal(l10n('ca').hl.clave, 'Idea clau');
  assert.equal(l10n('ca').true, 'Cert');
});

import * as R from '../app/modules/retos-engine.js';
test('retos: validation, layouts and scoring of each mini-game', () => {
  const rnd = (() => { let s = 7; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); })();
  const set = R.normalizeSet({ title: 'T', rounds: [
    { type: 'match', prompt: 'P', pairs: [{ a: 'TCP', b: 'fiable' }, { a: 'UDP', b: 'ràpid' }, { a: 'IP', b: 'adreces' }, { a: 'x', b: '' }] },
    { type: 'match', prompt: 'P2', pairs: [{ a: 'a', b: 'b' }, { a: 'c', b: 'd' }, { a: 'e', b: 'f' }] },
    { type: 'order', items: ['1', '2', '3', '4'] },
    { type: 'classify', groups: [{ name: 'G1', items: ['a', 'b'] }, { name: 'G2', items: ['c', 'd', 'a'] }] },
    { type: 'cloze', text: 'El [[router]] uneix [[xarxes]].', distractors: ['switch', 'router'] },
    { type: 'odd', items: ['a', 'b', 'c', 'd'], odd: 2, why: 'w' },
    { type: 'odd', items: ['a', 'b'], odd: 5 }, { type: 'nope' },
  ] });
  assert.equal(set.rounds.length, 6);
  assert.notEqual(set.rounds[0].type, set.rounds[1].type, 'no two games of the same type in a row');
  const m = set.rounds.find((r) => r.type === 'match' && r.prompt === 'P');
  assert.equal(m.pairs.length, 3);
  const c = set.rounds.find((r) => r.type === 'classify');
  assert.deepEqual(c.groups[1].items, ['c', 'd'], 'duplicate items across groups are dropped');
  const z = set.rounds.find((r) => r.type === 'cloze');
  assert.deepEqual(z.answers, ['router', 'xarxes']); assert.deepEqual(z.distractors, ['switch']);
  for (const r of set.rounds) {
    const lay = R.layoutFor(r, rnd), ans = R.emptyAnswer(r, lay);
    if (r.type === 'order') { assert.ok(ans.seq.some((v, i) => v !== i), 'order starts scrambled'); ans.seq = [0, 1, 2, 3]; }
    if (r.type === 'match') r.pairs.forEach((_, i) => { ans.map[i] = i; });
    if (r.type === 'classify') lay.items.forEach((it, i) => { ans.pick[i] = it.g; });
    if (r.type === 'cloze') { ans.fill = { 0: 'Router', 1: 'xarxes' }; }
    if (r.type === 'odd') ans.pick = r.odd;
    assert.ok(R.isComplete(r, ans, lay));
    assert.equal(R.scoreRound(r, ans, lay).score, 1, r.type);
  }
  const lay = R.layoutFor(m, rnd), ans = { map: { 0: 0, 1: 2, 2: 1 } };
  assert.equal(Math.round(R.scoreRound(m, ans, lay).score * 3), 1);
  assert.equal(R.roundPoints(1, 30, 60), 125); assert.equal(R.roundPoints(0.5, 30, 60), 50); assert.equal(R.roundPoints(1), 100);
  assert.match(R.solutionText(z), /El router uneix xarxes\./);
  assert.match(R.answerText(m, ans, lay), /UDP → adreces/);
});
