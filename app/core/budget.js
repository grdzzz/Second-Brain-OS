// Handwriting space estimator ("calibración de escritura").
// Pure functions, no DOM: unit-tested in tests/budget.test.mjs.
//
// Model: a handwriting profile stores two physical measures derived from
// calibration — the height of one written line (mm) and the average width of
// one character incl. spaces (mm). Any paper/margin/columns/spacing config is
// then converted into a per-page capacity in "line units" and chars per line.
// Content is costed block by block with a greedy word-wrap simulation; headings,
// formulas, tables and drawings carry extra cost. A safety margin is applied.
// It is an ESTIMATE, refined with feedback after copying a page by hand.

export const PAPER = { A4: [210, 297], A5: [148, 210], Letter: [216, 279] };
export const SIZE_FACTOR = { small: 0.85, medium: 1, large: 1.2 };

export const DEFAULT_PROFILE = {
  name: 'Mi letra',
  lineHeightMm: 8.5,     // ruled paper is ~7-8.5 mm; written line incl. gap
  charWidthMm: 2.9,      // average char incl. space, medium handwriting
  letterSize: 'medium',  // size the measurements correspond to
  headingCost: 1.6,      // a heading line costs this many lines (bigger letters + gap)
  formulaCost: 1.6,
  tableRowCost: 1.35,
  blockGap: 0.35,        // vertical gap between blocks, in lines
  safety: 0.1,           // 10 % safety margin
  calibrated: false,
  feedback: [],          // [{ts, estimatedLines, actualLines}]
};

export const DEFAULT_LAYOUT = {
  paper: 'A4', customW: 210, customH: 297,
  margins: { top: 15, bottom: 15, left: 15, right: 12 },
  columns: 1, gutter: 6, spacing: 1, letterSize: 'medium',
};

export function pageCapacity(profile, layout) {
  const p = { ...DEFAULT_PROFILE, ...profile };
  const l = { ...DEFAULT_LAYOUT, ...layout, margins: { ...DEFAULT_LAYOUT.margins, ...(layout?.margins || {}) } };
  const [W, H] = l.paper === 'custom' ? [Number(l.customW) || 210, Number(l.customH) || 297] : PAPER[l.paper] || PAPER.A4;
  const rel = (SIZE_FACTOR[l.letterSize] || 1) / (SIZE_FACTOR[p.letterSize] || 1);
  const cols = Math.max(1, Math.min(4, Math.round(l.columns) || 1));
  const usableW = Math.max(20, (W - l.margins.left - l.margins.right - l.gutter * (cols - 1)) / cols);
  const usableH = Math.max(20, H - l.margins.top - l.margins.bottom);
  const lineH = p.lineHeightMm * rel * (Number(l.spacing) || 1);
  const charsPerLine = Math.max(10, Math.floor(usableW / (p.charWidthMm * rel)));
  const linesPerCol = Math.max(4, Math.floor(usableH / lineH));
  const rawLines = linesPerCol * cols;
  const lines = Math.floor(rawLines * (1 - (p.safety ?? 0.1)));
  return { W, H, cols, charsPerLine, linesPerCol, rawLines, lines, chars: lines * charsPerLine, usableW, usableH, lineH };
}

// Greedy word wrap: number of written lines a text needs at `cpl` chars/line.
export function wrapLines(text, cpl, indent = 0) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 0;
  const width = Math.max(5, cpl - indent);
  let lines = 1, cur = 0;
  for (const w of words) {
    let len = w.length;
    if (cur === 0) { while (len > width) { lines++; len -= width; } cur = len; continue; }
    if (cur + 1 + len <= width) cur += 1 + len;
    else { lines++; while (len > width) { lines++; len -= width; } cur = len; }
  }
  return lines;
}

const stripMd = (s) => s.replace(/\*\*|__|`/g, '').replace(/(^|\s)[*_](\S)/g, '$1$2').replace(/(\S)[*_](\s|$)/g, '$1$2').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
const isFormula = (s) => /^\s*\$\$?.+\$?\$\s*$/.test(s) || /^\s*(?:\S+\s*)?=\s*\S/.test(s) && /[=^√∑∫±≈≤≥/]/.test(s) && s.length < 90 && /\d|[a-zA-Z]\s*[=^]/.test(s);

// Cost a page of (light) markdown. Returns {lines, words, chars, blocks:[{type,lines}]}
export function measure(md, cap, profile = DEFAULT_PROFILE) {
  const p = { ...DEFAULT_PROFILE, ...profile };
  const cpl = cap.charsPerLine;
  const rows = String(md || '').replace(/\r/g, '').split('\n');
  let lines = 0, words = 0, chars = 0, prevType = null;
  const blocks = [];
  const add = (type, n) => {
    if (prevType && prevType !== type && type !== 'blank') n += p.blockGap;
    lines += n; blocks.push({ type, lines: n }); prevType = type === 'blank' ? prevType : type;
  };
  let i = 0;
  while (i < rows.length) {
    const raw = rows[i];
    const t = raw.trim();
    if (!t) { i++; continue; }
    // drawing / diagram reservation: [dibujo: ... | 6 líneas] or [esquema ... 6 lineas]
    const draw = t.match(/^\[(?:dibujo|esquema|diagrama|gráfico|grafico|mapa)[^\]]*?(\d+(?:[.,]\d+)?)\s*l[ií]neas?\s*\]$/i);
    if (draw) { add('drawing', parseFloat(draw[1].replace(',', '.'))); i++; continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { add('rule', 0.5); i++; continue; }
    if (/^\|.*\|$/.test(t)) {
      const tbl = [];
      while (i < rows.length && /^\|.*\|$/.test(rows[i].trim())) { tbl.push(rows[i].trim()); i++; }
      const body = tbl.filter((r) => !/^\|[\s:|-]+\|$/.test(r));
      const ncol = Math.max(1, (body[0] || '|').split('|').length - 2);
      const cellW = Math.max(6, Math.floor(cpl / ncol) - 1);
      let n = 0.4; // rules/borders
      for (const r of body) {
        const cells = r.split('|').slice(1, -1).map((c) => stripMd(c.trim()));
        n += Math.max(1, ...cells.map((c) => wrapLines(c, cellW))) * p.tableRowCost;
        words += cells.reduce((a, c) => a + (c.match(/\S+/g) || []).length, 0);
        chars += cells.join(' ').length;
      }
      add('table', n);
      continue;
    }
    const h = t.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      const text = stripMd(h[2]);
      const big = h[1].length <= 2 ? 1.15 : 1;
      add('heading', wrapLines(text, Math.floor(cpl / big)) * p.headingCost * (h[1].length === 1 ? 1.1 : 1));
      words += (text.match(/\S+/g) || []).length; chars += text.length; i++; continue;
    }
    const li = raw.match(/^(\s*)([-*+•]|\d+[.)]|[a-z][.)]|- \[[ xX]\])\s+(.*)$/);
    let text = t, indent = 0, type = 'text';
    if (li) { text = li[3]; indent = 2 + Math.floor(li[1].replace(/\t/g, '  ').length / 2) * 2; type = 'list'; }
    if (/^>\s?/.test(t)) { text = t.replace(/^>\s?/, ''); indent = 2; type = 'quote'; }
    text = stripMd(text);
    const formula = isFormula(text);
    let n = wrapLines(text, cpl, indent);
    if (formula) { n *= p.formulaCost; type = 'formula'; }
    add(type, n);
    words += (text.match(/\S+/g) || []).length; chars += text.length;
    i++;
  }
  return { lines: Math.round(lines * 10) / 10, words, chars, blocks };
}

// Per-page validation. budget lines can be reduced per page (reserved space).
export function validatePage(md, cap, profile, reserved = 0) {
  const m = measure(md, cap, profile);
  const budget = Math.max(1, cap.lines - (reserved || 0));
  const ratio = m.lines / budget;
  return { ...m, budget, ratio, overflow: m.lines > budget, overBy: Math.max(0, Math.round((m.lines - budget) * 10) / 10), status: ratio > 1 ? 'over' : ratio > 0.92 ? 'tight' : ratio < 0.55 ? 'loose' : 'ok' };
}

// Calibration from a handwritten sample.
// Input: page format/margins used + lines written + either word count or the exact text.
export function calibrateFromSample({ layout, linesWritten, words, text, avgWordLen = 5.6, letterSize = 'medium' }) {
  const l = { ...DEFAULT_LAYOUT, ...layout, margins: { ...DEFAULT_LAYOUT.margins, ...(layout?.margins || {}) }, columns: 1, spacing: 1 };
  const [W, H] = l.paper === 'custom' ? [Number(l.customW), Number(l.customH)] : PAPER[l.paper] || PAPER.A4;
  const usableW = W - l.margins.left - l.margins.right;
  const usableH = H - l.margins.top - l.margins.bottom;
  const nLines = Math.max(1, Number(linesWritten) || 1);
  let totalChars;
  if (text && text.trim()) totalChars = text.trim().replace(/\s+/g, ' ').length;
  else totalChars = Math.max(1, Number(words) || 1) * (avgWordLen + 1); // +1 space
  const charsPerLine = totalChars / nLines;
  // lines are rarely filled to the edge: assume ~92 % fill when measuring from full lines
  const charWidthMm = (usableW * 0.92) / charsPerLine;
  const lineHeightMm = usableH / nLines;
  return { charWidthMm: round2(charWidthMm), lineHeightMm: round2(lineHeightMm), letterSize, calibrated: true, charsPerLine: Math.round(charsPerLine) };
}

// Feedback after copying a page by hand: "it needed X lines" vs estimated.
// Adjusts charWidth (density) with damping so one outlier doesn't swing the model.
export function applyFeedback(profile, { estimatedLines, actualLines }) {
  const p = { ...DEFAULT_PROFILE, ...profile };
  if (!(estimatedLines > 0 && actualLines > 0)) return p;
  const ratio = Math.max(0.6, Math.min(1.6, actualLines / estimatedLines));
  const damp = 0.5;
  const f = 1 + (ratio - 1) * damp;
  return {
    ...p,
    charWidthMm: round2(p.charWidthMm * f),
    calibrated: true,
    feedback: [...(p.feedback || []).slice(-19), { ts: Date.now(), estimatedLines, actualLines }],
  };
}

// Accuracy indicator from feedback history (mean absolute % error).
export function accuracy(profile) {
  const fb = profile?.feedback || [];
  if (!fb.length) return null;
  const e = fb.slice(-6).map((f) => Math.abs(f.actualLines - f.estimatedLines) / f.actualLines);
  return Math.round((1 - e.reduce((a, b) => a + b, 0) / e.length) * 100);
}

// Split model output into pages: "=== PÁGINA 1 DE 3 ===" markers (tolerant).
const PAGE_RE = /^\s*(?:={2,}|#{1,3})?\s*P[ÁA]GINA\s+(\d+)\s*(?:DE|\/|OF)\s*(\d+)\s*(?:={2,})?\s*$/im;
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

const round2 = (x) => Math.round(x * 100) / 100;
