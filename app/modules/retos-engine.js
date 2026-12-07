// Pure logic for "Retos de repaso" (study mini-games): validation of Claude's JSON,
// shuffled layouts, scoring and solution text. No DOM, no store: unit-tested in Node.
// Claude is called ONCE to generate a set; playing and grading are 100 % local.

export const TYPES = {
  match: { label: 'Emparejar', icon: 'link', hint: 'Une cada elemento de la izquierda con su pareja.' },
  order: { label: 'Ordenar', icon: 'list', hint: 'Pon los pasos en el orden correcto.' },
  classify: { label: 'Clasificar', icon: 'columns', hint: 'Pon cada elemento en su grupo.' },
  cloze: { label: 'Completar', icon: 'edit', hint: 'Rellena los huecos con las palabras del banco.' },
  odd: { label: 'El intruso', icon: 'target', hint: 'Encuentra el elemento que no encaja.' },
};
export const TYPE_IDS = Object.keys(TYPES);

const str = (v) => String(v ?? '').trim();
const uniq = (a) => [...new Set(a)];
export const normWord = (s) => str(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
const BLANK_RE = /\[\[([^\]]+)\]\]/g;

/** Validate and clean one round from Claude. Returns null if unusable. */
export function normalizeRound(r) {
  if (!r || !TYPES[r.type]) return null;
  const base = { type: r.type, prompt: str(r.prompt) || TYPES[r.type].label, topic: str(r.topic) || 'General', explanation: str(r.explanation) };
  if (r.type === 'match') {
    const pairs = (Array.isArray(r.pairs) ? r.pairs : []).map((p) => ({ a: str(p?.a ?? p?.[0]), b: str(p?.b ?? p?.[1]) })).filter((p) => p.a && p.b);
    const ok = pairs.filter((p, i) => pairs.findIndex((q) => normWord(q.a) === normWord(p.a) || normWord(q.b) === normWord(p.b)) === i).slice(0, 8);
    return ok.length >= 3 ? { ...base, pairs: ok } : null;
  }
  if (r.type === 'order') {
    const items = uniq((Array.isArray(r.items) ? r.items : []).map(str).filter(Boolean)).slice(0, 9);
    return items.length >= 3 ? { ...base, items } : null;
  }
  if (r.type === 'classify') {
    const seen = new Set();
    const groups = (Array.isArray(r.groups) ? r.groups : []).map((g) => ({ name: str(g?.name), items: (Array.isArray(g?.items) ? g.items : []).map(str).filter((t) => t && !seen.has(normWord(t)) && seen.add(normWord(t))) })).filter((g) => g.name && g.items.length);
    const n = groups.reduce((a, g) => a + g.items.length, 0);
    return groups.length >= 2 && groups.length <= 4 && n >= 4 ? { ...base, groups: groups.map((g) => ({ ...g, items: g.items.slice(0, 6) })) } : null;
  }
  if (r.type === 'cloze') {
    const text = str(r.text);
    const answers = [...text.matchAll(BLANK_RE)].map((m) => str(m[1]));
    if (answers.length < 2 || answers.length > 8 || answers.some((a) => !a)) return null;
    const distractors = uniq((Array.isArray(r.distractors) ? r.distractors : []).map(str).filter((d) => d && !answers.some((a) => normWord(a) === normWord(d)))).slice(0, 4);
    return { ...base, text, answers, distractors };
  }
  if (r.type === 'odd') {
    const items = uniq((Array.isArray(r.items) ? r.items : []).map(str).filter(Boolean)).slice(0, 6);
    const odd = Number(r.odd);
    return items.length >= 3 && Number.isInteger(odd) && odd >= 0 && odd < items.length ? { ...base, items, odd, why: str(r.why) } : null;
  }
  return null;
}

/** Clean a whole set; avoids two rounds of the same type in a row when possible. */
export function normalizeSet(out, types = TYPE_IDS) {
  const rounds = (Array.isArray(out?.rounds) ? out.rounds : []).map(normalizeRound).filter((r) => r && types.includes(r.type));
  for (let i = 1; i < rounds.length; i++) {
    if (rounds[i].type !== rounds[i - 1].type) continue;
    const j = rounds.findIndex((r, k) => k > i && r.type !== rounds[i - 1].type);
    if (j > 0) [rounds[i], rounds[j]] = [rounds[j], rounds[i]];
  }
  return { title: str(out?.title), rounds };
}

export function shuffle(a, rnd = Math.random) {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; }
  return x;
}
/** A shuffled index permutation that differs from the identity (when n > 1). */
export function scrambled(n, rnd = Math.random) {
  const idx = Array.from({ length: n }, (_, i) => i);
  if (n < 2) return idx;
  for (let t = 0; t < 8; t++) { const s = shuffle(idx, rnd); if (s.some((v, i) => v !== i)) return s; }
  return [...idx.slice(1), idx[0]];
}

/** Per-attempt presentation (shuffles) and empty answer for a round. */
export function layoutFor(r, rnd = Math.random) {
  if (r.type === 'match') return { right: scrambled(r.pairs.length, rnd) };
  if (r.type === 'order') return { seq: scrambled(r.items.length, rnd) }; // the answer IS the current order
  if (r.type === 'classify') return { items: shuffle(r.groups.flatMap((g, gi) => g.items.map((t) => ({ t, g: gi }))), rnd) };
  if (r.type === 'cloze') return { bank: shuffle([...r.answers, ...r.distractors], rnd) };
  if (r.type === 'odd') return { items: scrambled(r.items.length, rnd) };
  return {};
}
export function emptyAnswer(r, layout) {
  if (r.type === 'match') return { map: {} };          // left index -> pair index chosen on the right
  if (r.type === 'order') return { seq: [...layout.seq] };
  if (r.type === 'classify') return { pick: {} };      // item index (in layout) -> group index
  if (r.type === 'cloze') return { fill: {} };         // blank index -> word
  if (r.type === 'odd') return { pick: null };         // original item index
  return {};
}
/** Whether every slot has an answer (enables "Comprobar"). */
export function isComplete(r, ans, layout) {
  if (r.type === 'match') return r.pairs.every((_, i) => ans.map[i] != null);
  if (r.type === 'order') return true;
  if (r.type === 'classify') return layout.items.every((_, i) => ans.pick[i] != null);
  if (r.type === 'cloze') return r.answers.every((_, i) => str(ans.fill[i]));
  if (r.type === 'odd') return ans.pick != null;
  return false;
}

/** Score 0..1 plus per-slot correctness for feedback. */
export function scoreRound(r, ans, layout) {
  let marks = [];
  if (r.type === 'match') marks = r.pairs.map((_, i) => ans.map[i] === i);
  if (r.type === 'order') marks = ans.seq.map((v, k) => v === k);
  if (r.type === 'classify') marks = layout.items.map((it, i) => ans.pick[i] === it.g);
  if (r.type === 'cloze') marks = r.answers.map((a, i) => normWord(ans.fill[i]) === normWord(a));
  if (r.type === 'odd') marks = [ans.pick === r.odd];
  const score = marks.length ? marks.filter(Boolean).length / marks.length : 0;
  return { score, marks };
}

/** Points for a round: 100 × score, + up to 50 for speed in contrarreloj (only if fully right). */
export const roundPoints = (score, secsLeft = 0, limit = 0) => Math.round(score * 100 + (limit && score === 1 ? (50 * Math.max(0, secsLeft)) / limit : 0));

/** Plain-text solution (results screen and the mistakes notebook). */
export function solutionText(r) {
  if (r.type === 'match') return r.pairs.map((p) => `${p.a} → ${p.b}`).join('\n');
  if (r.type === 'order') return r.items.map((t, i) => `${i + 1}. ${t}`).join('\n');
  if (r.type === 'classify') return r.groups.map((g) => `${g.name}: ${g.items.join(', ')}`).join('\n');
  if (r.type === 'cloze') return r.text.replace(BLANK_RE, (_, a) => a);
  if (r.type === 'odd') return `${r.items[r.odd]}${r.why ? ' — ' + r.why : ''}`;
  return '';
}
/** Plain-text version of what the student answered. */
export function answerText(r, ans, layout) {
  if (r.type === 'match') return r.pairs.map((p, i) => `${p.a} → ${ans.map[i] != null ? r.pairs[ans.map[i]].b : '—'}`).join('\n');
  if (r.type === 'order') return ans.seq.map((v, k) => `${k + 1}. ${r.items[v]}`).join('\n');
  if (r.type === 'classify') return r.groups.map((g, gi) => `${g.name}: ${layout.items.filter((_, i) => ans.pick[i] === gi).map((it) => it.t).join(', ') || '—'}`).join('\n');
  if (r.type === 'cloze') { let k = 0; return r.text.replace(BLANK_RE, () => `[${str(ans.fill[k++]) || '—'}]`); }
  if (r.type === 'odd') return ans.pick != null ? r.items[ans.pick] : '—';
  return '';
}
/** Split a cloze text into literal parts and blank indexes for rendering. */
export function clozeParts(text) {
  const parts = []; let last = 0, k = 0;
  for (const m of text.matchAll(BLANK_RE)) { parts.push({ t: text.slice(last, m.index) }); parts.push({ blank: k++ }); last = m.index + m[0].length; }
  parts.push({ t: text.slice(last) });
  return parts;
}
