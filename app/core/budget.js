// Space budget for cheat sheets ("chuletas").
// Pure functions, no DOM: unit-tested in tests/core.test.mjs.
//
// The student copies a cheat sheet by hand on paper. Each face holds about
// `lines` written lines and each line about `cpl` characters NOT counting
// spaces (the student's own measure: ~52 lines × ~72 characters). A cheat
// sheet is plain text: every newline is a new written line and a line longer
// than `cpl` (spaces excluded) wraps onto the next one.

export const CHEAT_DEFAULT = { lines: 52, cpl: 72 };

// Remove Markdown leftovers so a cheat sheet stays plain text.
export function plainText(s) {
  return String(s || '').replace(/\r/g, '').split('\n')
    .filter((ln) => !/^\s*\|[\s:|-]+\|\s*$/.test(ln))                       // table separator rows
    .map((ln) => {
      let t = ln.replace(/\s+$/, '');
      if (/^\s*\|.*\|\s*$/.test(t)) t = t.trim().slice(1, -1).split('|').map((c) => c.trim()).join(' | ');
      return t.replace(/^\s*#{1,6}\s+/, '').replace(/^\s*>\s?/, '').replace(/\*\*|__|`/g, '').replace(/(^|\s)[*_](\S)/g, '$1$2').replace(/(\S)[*_](\s|$)/g, '$1$2');
    })
    .join('\n').replace(/^\n+|\n+$/g, '');
}

const nonSpace = (s) => s.replace(/\s/g, '').length;

// Greedy wrap where the width counts only non-space characters.
// Returns the written lines exactly as they are counted.
export function cheatWrap(text, cpl = CHEAT_DEFAULT.cpl) {
  const width = Math.max(5, Number(cpl) || CHEAT_DEFAULT.cpl);
  const out = [];
  for (const src of String(text || '').replace(/\r/g, '').split('\n')) {
    const words = src.trim().split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let cur = '', n = 0;
    for (let w of words) {
      if (n && n + w.length <= width) { cur += ' ' + w; n += w.length; continue; }
      if (n) out.push(cur);
      while (w.length > width) { out.push(w.slice(0, width)); w = w.slice(width); }
      cur = w; n = w.length;
    }
    out.push(cur);
  }
  // trailing blank lines do not use paper
  while (out.length && out[out.length - 1] === '') out.pop();
  return out;
}

// Measure one face. Returns the wrapped rows plus budget status.
export function measureCheat(text, opts = {}) {
  const budget = Math.max(1, Number(opts.lines) || CHEAT_DEFAULT.lines);
  const plain = plainText(text);
  const rows = cheatWrap(plain, opts.cpl);
  const lines = rows.length;
  const ratio = lines / budget;
  return {
    rows, lines, budget, ratio,
    chars: nonSpace(plain),
    words: (plain.match(/\S+/g) || []).length,
    capacity: budget * (Number(opts.cpl) || CHEAT_DEFAULT.cpl),
    overflow: lines > budget,
    overBy: Math.max(0, lines - budget),
    free: Math.max(0, budget - lines),
    status: ratio > 1 ? 'over' : ratio >= 0.9 ? 'full' : ratio >= 0.7 ? 'ok' : 'loose',
  };
}

// Split model output into pages: "=== PÁGINA 1 DE 3 ===" markers (tolerant; also CARA).
const PAGE_RE = /^\s*(?:={2,}|#{1,3})?\s*(?:P[ÁA]GINA|CARA)\s+(\d+)\s*(?:DE|\/|OF)\s*(\d+)\s*(?:={2,})?\s*$/im;
export function splitPages(text) {
  const src = String(text || '').replace(/\r/g, '');
  const lines = src.split('\n');
  const pages = [];
  let cur = null, notes = [], inNotes = false, preamble = [];
  for (const ln of lines) {
    const pm = ln.match(PAGE_RE);
    if (pm) { inNotes = false; cur = { n: +pm[1], of: +pm[2], content: [] }; pages.push(cur); continue; }
    if (/^\s*(?:={2,}|#{1,3})?\s*(NOTAS|AVISOS|NOTES)\b.*$/i.test(ln) && /={2,}|#/.test(ln)) { inNotes = true; cur = null; continue; }
    if (inNotes) notes.push(ln);
    else if (cur) cur.content.push(ln);
    else preamble.push(ln);
  }
  return {
    items: pages.map((p) => ({ n: p.n, of: p.of, content: p.content.join('\n').trim() })),
    pages: pages.map((p) => p.content.join('\n').trim()),
    notes: notes.join('\n').trim(),
    preamble: preamble.join('\n').trim(),
  };
}
export const joinPages = (pages) => pages.map((p, i) => `=== PÁGINA ${i + 1} DE ${pages.length} ===\n${p}`).join('\n\n');

// Study summaries ("resúmenes") have no page limit: one Markdown body after
// "=== RESUMEN ===", optional "=== NOTAS ===" after it.
const RES_RE = /^\s*={2,}\s*RESUMEN\s*={2,}\s*$/im;
const NOTES_RE = /^\s*={2,}\s*(NOTAS|AVISOS|NOTES)\s*={2,}\s*$/im;
export function splitResumen(text, { requireMarker = false } = {}) {
  const src = String(text || '').replace(/\r/g, '');
  const m = src.match(RES_RE);
  if (!m && requireMarker) return null;
  let body = m ? src.slice(m.index + m[0].length) : src;
  let notes = '';
  const n = body.match(NOTES_RE);
  if (n) { notes = body.slice(n.index + n[0].length).trim(); body = body.slice(0, n.index); }
  body = body.trim();
  if (!body) return null;
  if (!m && !/^#{1,3}\s/m.test(body)) return null; // no marker and no headings: not a summary
  return { body, notes };
}

// Colour-coded underline marks used in study summaries: {{clave:texto}}.
export const HL = {
  clave: 'Idea clave', termino: 'Término', def: 'Definición', ej: 'Ejemplo', dato: 'Fórmula / dato', ojo: '¡Ojo!',
};
export const HL_RE = /\{\{\s*(clave|termino|término|def|ej|dato|ojo)\s*:\s*([^{}]*?)\}\}/gi;
export const hlKey = (k) => (k.toLowerCase() === 'término' ? 'termino' : k.toLowerCase());
export const stripHl = (s) => String(s || '').replace(HL_RE, '$2');
