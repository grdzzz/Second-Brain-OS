// Export: cheat sheets (plain text, one face per PDF page) and study summaries
// (styled PDF like the student's own summaries, printable HTML, Markdown).
// jsPDF is loaded lazily from cdnjs only when a PDF is requested.
import { measureCheat, HL, HL_RE, hlKey, stripHl } from '../core/budget.js';
import { l10n } from '../core/studylang.js';
import { langOf } from './sum-engine.js';
import { loadScript } from '../core/util.js';
import { saveFile } from '../core/ui.js';
import { VISUAL_CSS, wireVisual } from '../core/visual.js';

const JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const safeName = (s) => String(s || 'resumen').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'resumen';

// Standard PDF fonts only cover Latin-1: map common symbols, drop the rest.
const MAP = { '→': '->', '←': '<-', '↔': '<->', '⇒': '=>', '⇔': '<=>', '≈': '~', '≤': '<=', '≥': '>=', '≠': '!=', '∑': 'Sum', '√': 'sqrt', '∞': 'inf', '∆': 'Delta', 'Δ': 'Delta', 'π': 'pi', 'α': 'alfa', 'β': 'beta', 'γ': 'gamma', 'λ': 'lambda', 'μ': 'mu', 'σ': 'sigma', 'θ': 'theta', 'Ω': 'Omega', 'ω': 'omega', '∴': '=>', '↑': '(+)', '↓': '(-)', '•': '·', '–': '-', '—': '-', '“': '"', '”': '"', '‘': "'", '’': "'", '…': '...', '✓': 'v', '×': 'x' };
const latin1 = (s) => String(s).replace(/[^\u0000-ÿ]/g, (c) => MAP[c] ?? '');

// Colours come from the CSS tokens (styles.css :root) so UI and PDF match.
const hex = (h) => { const m = String(h).trim().match(/^#?([0-9a-f]{6})$/i); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null; };
function tokens() {
  const cs = getComputedStyle(document.documentElement);
  const t = (name, fb) => hex(cs.getPropertyValue(name)) || fb;
  return {
    band: t('--rs-band', [31, 78, 121]), head: t('--rs-head', [42, 93, 143]), ink: [29, 35, 48], muted: [128, 134, 146],
    zebra: t('--rs-zebra', [232, 238, 246]), call: t('--rs-call', [230, 238, 248]), border: [159, 179, 204],
    hl: Object.fromEntries(Object.keys(HL).map((k) => [k, t('--hl-' + k, [140, 140, 140])])),
  };
}

// ---------- text / markdown ----------
export function exportCheatText(title, version) {
  const body = version.pages.map((p, i) => `CARA ${i + 1} DE ${version.pages.length}\n\n${p}`).join('\n\n----------------------------------------\n\n');
  return saveFile(safeName(title) + '.txt', `${title}\n\n${body}\n`, 'text/plain');
}
export function exportMarkdown(title, md) {
  return saveFile(safeName(title) + '.md', md.endsWith('\n') ? md : md + '\n', 'text/markdown');
}

async function newDoc() {
  await loadScript(JSPDF);
  const { jsPDF } = window.jspdf;
  return new jsPDF({ unit: 'mm', format: 'a4', orientation: 'p' });
}
const PT = 0.3528; // mm per point

// ---------- cheat sheet PDF: one face per page, exactly the counted lines ----------
export async function exportCheatPdf(title, version, cfg) {
  const doc = await newDoc();
  const W = 210, H = 297, mx = 14, top = 16, bottom = 12;
  const L = Number(cfg.lines) || 52;
  const lh = (H - top - bottom) / L;
  const size = Math.min(10.5, (lh / PT) / 1.3);
  version.pages.forEach((page, pi) => {
    if (pi) doc.addPage('a4', 'p');
    const v = measureCheat(page, { lines: cfg.lines, cpl: cfg.cpl });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(150);
    doc.text(latin1(`${title} · ${l10n(langOf(cfg)).face} ${pi + 1}/${version.pages.length}`), mx, 9);
    v.rows.forEach((r, k) => {
      const y = top + (k + 1) * lh - lh * 0.28;
      if (k >= L) { doc.setTextColor(200, 40, 50); if (k === L) { doc.setFontSize(7); doc.text('(sigue: se pasa del espacio)', mx, y - lh + 1); } }
      doc.setFontSize(6); doc.setTextColor(k >= L ? 200 : 175, k >= L ? 40 : 175, k >= L ? 50 : 175); doc.text(String(k + 1), mx - 2, y, { align: 'right' });
      doc.setFontSize(size); doc.setTextColor(k >= L ? 200 : 20, k >= L ? 40 : 20, k >= L ? 50 : 20);
      doc.text(latin1(r), mx + 1, y);
    });
  });
  return saveFile(safeName(title) + '.pdf', doc.output('blob'), 'application/pdf');
}

// ---------- study summary PDF (styled) ----------
// inline Markdown → runs [{t, b, i, hl}]
function runs(s) {
  let src = String(s).replace(/`/g, '').replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1').replace(new RegExp(HL_RE.source, 'gi'), (_, k, t) => `\u0001${hlKey(k)}\u0002${t}\u0003`);
  const out = [];
  let b = false, it = false, hl = null, buf = '';
  const flush = () => { if (buf) out.push({ t: buf, b, i: it, hl }); buf = ''; };
  for (let k = 0; k < src.length; k++) {
    const c = src[k];
    if ((c === '*' && src[k + 1] === '*') || (c === '_' && src[k + 1] === '_')) { flush(); b = !b; k++; continue; }
    if (c === '*' && (it || /\S/.test(src[k + 1] || ''))) { flush(); it = !it; continue; }
    if (c === '\u0001') { flush(); const e = src.indexOf('\u0002', k); hl = src.slice(k + 1, e); k = e; continue; }
    if (c === '\u0003') { flush(); hl = null; continue; }
    buf += c;
  }
  flush();
  return out;
}

function makeLayout(doc, C) {
  const font = (r) => doc.setFont('helvetica', r.b && r.i ? 'bolditalic' : r.b ? 'bold' : r.i ? 'italic' : 'normal');
  // break runs into lines that fit `width` (mm) at `size` (pt)
  function layout(rs, width, size) {
    doc.setFontSize(size);
    const frags = [];
    for (const r of rs) for (const part of latin1(r.t).split(/(\s+)/)) if (part) frags.push({ ...r, t: /^\s+$/.test(part) ? ' ' : part, sp: /^\s+$/.test(part) });
    const lines = [];
    let line = [], w = 0, word = [], ww = 0;
    const widthOf = (f) => { font(f); return doc.getTextWidth(f.t); };
    const pushWord = () => {
      if (!word.length) return;
      if (w + ww > width && line.some((f) => !f.sp)) { while (line.length && line[line.length - 1].sp) line.pop(); lines.push(line); line = []; w = 0; }
      for (const f of word) { line.push(f); w += f.w; }
      word = []; ww = 0;
    };
    for (const f of frags) {
      f.w = widthOf(f);
      if (f.sp) { pushWord(); if (line.length) { line.push(f); w += f.w; } } else { word.push(f); ww += f.w; }
    }
    pushWord();
    while (line.length && line[line.length - 1].sp) line.pop();
    if (line.length) lines.push(line);
    return lines;
  }
  function draw(lines, x, y, size, lh, color) {
    doc.setFontSize(size);
    lines.forEach((ln, k) => {
      let cx = x;
      const yy = y + k * lh;
      ln.forEach((f, j) => {
        font(f); doc.setTextColor(...(f.color || color || C.ink));
        if (!f.sp) doc.text(f.t, cx, yy);
        const nextHl = ln[j + 1]?.hl;
        if (f.hl && (!f.sp || nextHl === f.hl)) { doc.setDrawColor(...(C.hl[f.hl] || C.muted)); doc.setLineWidth(0.55); doc.line(cx, yy + 0.9, cx + f.w, yy + 0.9); }
        cx += f.w;
      });
    });
    return y + lines.length * lh;
  }
  return { layout, draw };
}

function parseBlocks(md) {
  const L = String(md || '').replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0;
  while (i < L.length) {
    const t = L[i].trim();
    if (!t) { i++; continue; }
    if (/^\|.*\|$/.test(t)) {
      const rows = [];
      while (i < L.length && /^\|.*\|$/.test(L[i].trim())) { const r = L[i].trim(); if (!/^\|[\s:|-]+\|$/.test(r)) rows.push(r.slice(1, -1).split('|').map((c) => c.trim())); i++; }
      out.push({ type: 'table', rows }); continue;
    }
    const h = t.match(/^(#{1,4})\s+(.*)$/);
    if (h) { out.push({ type: 'h' + Math.min(3, h[1].length), text: h[2] }); i++; continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { out.push({ type: 'hr' }); i++; continue; }
    if (t.startsWith('>')) { const buf = []; while (i < L.length && L[i].trim().startsWith('>')) buf.push(L[i++].trim().replace(/^>\s?/, '')); out.push({ type: 'quote', text: buf.join(' ') }); continue; }
    const li = L[i].match(/^(\s*)([-*+•]|\d+[.)])\s+(.*)$/);
    if (li) { out.push({ type: 'li', depth: Math.floor(li[1].replace(/\t/g, '  ').length / 2), num: /\d/.test(li[2]) ? li[2].replace(/[.)]/, '') : null, text: li[3] }); i++; continue; }
    const buf = [t]; i++;
    while (i < L.length && L[i].trim() && !/^(#{1,6}\s|>|\||\s*([-*+•]|\d+[.)])\s|-{3,}$)/.test(L[i])) buf.push(L[i++].trim());
    out.push({ type: 'p', text: buf.join(' ') });
  }
  return out;
}

export async function exportSummaryPdf(title, version, lang) {
  const T = l10n(lang);
  const doc = await newDoc();
  const C = tokens();
  const { layout, draw } = makeLayout(doc, C);
  const W = 210, H = 297, mx = 18, top = 22, bottom = 20, CW = W - mx * 2;
  const base = 10, lhOf = (pt) => pt * PT * 1.42;
  let y = top;
  const ensure = (h) => { if (y + h > H - bottom) { doc.addPage('a4', 'p'); y = top; } };
  // colour legend (like the student's PDFs)
  doc.setFontSize(7.5);
  let lx = mx;
  for (const [k, l] of Object.entries(T.hl)) { doc.setDrawColor(...C.hl[k]); doc.setLineWidth(1.1); doc.line(lx, 12, lx + 6, 12); doc.setFont('helvetica', 'normal'); doc.setTextColor(...C.muted); doc.text(latin1(l), lx + 8, 12.6); lx += 10 + doc.getTextWidth(latin1(l)) + 6; }
  // write wrapped lines from the cursor, one by one (page breaks between lines)
  const lines = (ls, x, size, color) => { const lh = lhOf(size); for (const l of ls) { ensure(lh); draw([l], x, y + size * PT, size, lh, color); y += lh; } };
  const bold = (f) => ({ ...f, b: true });
  const white = (f) => ({ ...f, b: true, color: [255, 255, 255] });
  const blocks = parseBlocks(version.pages[0]);
  let afterTitle = false;
  const rule = () => { doc.setDrawColor(...C.band); doc.setLineWidth(0.6); doc.line(mx, y + 1, W - mx, y + 1); y += 5; };
  for (const b of blocks) {
    if (b.type === 'h1') { y += 4; lines(layout(runs(b.text).map(bold), CW, 20), mx, 20, C.band); afterTitle = true; continue; }
    if (afterTitle) {
      afterTitle = false;
      if (b.type === 'p' && /^\*[^*].*\*$/.test(b.text)) { y += 1; lines(layout(runs(b.text.slice(1, -1)), CW, 10.5), mx, 10.5, C.muted); rule(); continue; }
      rule();
    }
    if (b.type === 'h2') {
      const ls = layout(runs(b.text).map(white), CW - 6, 13); const h = ls.length * lhOf(13) + 3.5;
      ensure(h + 14); y += 3;
      doc.setFillColor(...C.band); doc.rect(mx - 1, y, CW + 2, h, 'F');
      y += 1.6; lines(ls, mx + 2.5, 13); y += 4.5; continue;
    }
    if (b.type === 'h3') { const ls = layout(runs(b.text).map(bold), CW, 12); ensure(ls.length * lhOf(12) + 10); y += 2.5; lines(ls, mx, 12, C.head); y += 0.5; continue; }
    if (b.type === 'hr') { ensure(4); doc.setDrawColor(...C.border); doc.setLineWidth(0.3); doc.line(mx, y + 1.5, W - mx, y + 1.5); y += 4; continue; }
    if (b.type === 'p') { lines(layout(runs(b.text), CW, base), mx, base); y += 2.2; continue; }
    if (b.type === 'li') {
      const ind = 5 + b.depth * 5, x = mx + ind;
      ensure(lhOf(base));
      doc.setTextColor(...C.ink);
      if (b.num) { doc.setFont('helvetica', 'bold'); doc.setFontSize(base); doc.text(b.num, x - 4.5, y + base * PT); }
      else { doc.setFillColor(...C.ink); doc.circle(x - 3, y + base * PT - 1.1, 0.55, 'F'); }
      lines(layout(runs(b.text), CW - ind, base), x, base); y += 1.2; continue;
    }
    if (b.type === 'quote') {
      const ls = layout(runs(b.text), CW - 10, base); const h = ls.length * lhOf(base) + 7;
      ensure(h + 2); y += 2;
      doc.setFillColor(...C.call); doc.rect(mx - 1, y, CW + 2, h, 'F');
      y += 3.5; lines(ls, mx + 4, base); y += 7.5; continue;
    }
    if (b.type === 'table' && b.rows.length) {
      const ncol = Math.max(...b.rows.map((r) => r.length));
      const len = Array.from({ length: ncol }, (_, c) => Math.max(6, ...b.rows.map((r) => Math.min(60, stripHl(r[c] || '').length))));
      const tot = len.reduce((a, x) => a + x, 0);
      const cw = len.map((x) => (x / tot) * CW);
      const fs = 9, pad = 2.2, lh = lhOf(fs);
      y += 2;
      b.rows.forEach((r, ri) => {
        const cells = cw.map((w, c) => layout(ri === 0 ? runs(r[c] || '').map(white) : runs(r[c] || ''), w - pad * 2, fs));
        const h = Math.max(...cells.map((l) => l.length)) * lh + pad * 1.6;
        ensure(h);
        let cx = mx;
        cells.forEach((ls, c) => {
          if (ri === 0) { doc.setFillColor(...C.band); doc.rect(cx, y, cw[c], h, 'F'); }
          else if (ri % 2 === 0) { doc.setFillColor(...C.zebra); doc.rect(cx, y, cw[c], h, 'F'); }
          doc.setDrawColor(...C.border); doc.setLineWidth(0.2); doc.rect(cx, y, cw[c], h, 'S');
          draw(ls, cx + pad, y + pad * 0.8 + fs * PT, fs, lh);
          cx += cw[c];
        });
        y += h;
      });
      y += 4;
    }
  }
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    doc.setPage(p); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...C.muted);
    doc.text(latin1(title), mx, H - 9); doc.text(latin1(`${T.page} ${p}`), W - mx, H - 9, { align: 'right' });
  }
  return saveFile(safeName(title) + '.pdf', doc.output('blob'), 'application/pdf');
}

// ---------- study summary as a standalone, printable HTML page ----------
export function exportSummaryHtml(title, version, bodyHtml, legend, lang) {
  const C = tokens();
  const rgb = (a) => `rgb(${a.join(',')})`;
  const css = `body{margin:0;background:#eef1f6;font:14px/1.55 -apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:${rgb(C.ink)}}
.rs-doc{max-width:760px;margin:24px auto;background:#fff;padding:34px 40px;box-shadow:0 4px 24px rgba(0,0,0,.1)}
.rs-legend{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:11px;color:#777;margin-bottom:18px}.rs-legend i{display:inline-block;width:18px;height:3px;border-radius:2px;margin-right:6px;vertical-align:middle}
h1{color:${rgb(C.band)};font-size:28px;margin:0 0 4px}h1+p{color:#888;margin:0 0 14px;padding-bottom:12px;border-bottom:2px solid ${rgb(C.band)}}
h2{background:${rgb(C.band)};color:#fff;font-size:18px;padding:8px 12px;margin:26px -6px 12px}h3{color:${rgb(C.head)};font-size:16px;margin:18px 0 6px}
ul,ol{padding-left:22px}li{margin:3px 0}table{border-collapse:collapse;width:100%;margin:10px 0 14px;font-size:13px}th{background:${rgb(C.band)};color:#fff;text-align:left}
th,td{border:1px solid ${rgb(C.border)};padding:7px 9px}tbody tr:nth-child(even){background:${rgb(C.zebra)}}blockquote{background:${rgb(C.call)};margin:14px 0;padding:12px 16px}
u.hl{text-decoration:underline;text-decoration-thickness:3px;text-underline-offset:3px}${Object.keys(HL).map((k) => `.hl-${k}{text-decoration-color:${rgb(C.hl[k])}}.rs-legend i.hl-${k}{background:${rgb(C.hl[k])}}`).join('')}
@media print{body{background:#fff}.rs-doc{box-shadow:none;margin:0;max-width:none;padding:0}h2,th,blockquote,tbody tr{-webkit-print-color-adjust:exact;print-color-adjust:exact}h2,h3{break-after:avoid}tr,blockquote{break-inside:avoid}}`;
  const html = `<!doctype html><html lang="${l10n(lang).html}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title.replace(/</g, '&lt;')}</title><style>${css}</style></head><body><article class="rs-doc">${legend}${bodyHtml}</article></body></html>`;
  return saveFile(safeName(title) + '.html', html, 'text/html');
}

// ---------- infographic summary: standalone page, same drawing + its interactive quiz/calculators ----------
export function exportVisualHtml(title, bodyHtml, lang) {
  const fonts = 'https://fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:wght@600;700&family=IBM+Plex+Sans:wght@400;600&display=swap';
  const css = `body{margin:0;background:#eef1f6}.page{max-width:880px;margin:24px auto;background:#fff;padding:30px 36px;border-radius:16px;box-shadow:0 6px 30px rgba(0,0,0,.08)}.rs-legend{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:11px;color:#777;margin:10px 0}.rs-legend i{display:inline-block;width:18px;height:3px;border-radius:2px;margin-right:6px;vertical-align:middle}u.hl{text-decoration:underline;text-decoration-thickness:3px;text-underline-offset:3px}.hl-clave{text-decoration-color:#e53935}.hl-termino{text-decoration-color:#1e88e5}.hl-def{text-decoration-color:#43a047}.hl-ej{text-decoration-color:#8e24aa}.hl-dato{text-decoration-color:#fb8c00}.hl-ojo{text-decoration-color:#fdd835}.rs-legend i.hl-clave{background:#e53935}.rs-legend i.hl-termino{background:#1e88e5}.rs-legend i.hl-def{background:#43a047}.rs-legend i.hl-ej{background:#8e24aa}.rs-legend i.hl-dato{background:#fb8c00}.rs-legend i.hl-ojo{background:#fdd835}@media print{body{background:#fff}.page{box-shadow:none;margin:0;max-width:none;padding:0}}${VISUAL_CSS}`;
  const html = `<!doctype html><html lang="${l10n(lang).html}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${String(title).replace(/</g, '&lt;')}</title><link rel="stylesheet" href="${fonts}"><style>${css}</style></head><body><main class="page">${bodyHtml}</main><script>(${wireVisual.toString()})(document.body)</script></body></html>`;
  return saveFile(safeName(title) + '.html', html, 'text/html');
}
