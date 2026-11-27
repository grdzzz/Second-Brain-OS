// Export a summary version to Markdown, plain text or PDF (jsPDF loaded lazily).
import { joinPages, PAPER } from '../core/budget.js';
import { mdToText } from '../core/markdown.js';
import { loadScript } from '../core/util.js';
import { saveFile } from '../core/ui.js';

const JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const safeName = (s) => String(s || 'resumen').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'resumen';

export function exportMarkdown(title, version) {
  const body = `# ${title}\n\n${joinPages(version.pages)}${version.notes ? `\n\n=== NOTAS ===\n${version.notes}` : ''}\n`;
  return saveFile(safeName(title) + '.md', body, 'text/markdown');
}
export function exportText(title, version) {
  const body = version.pages.map((p, i) => `PÁGINA ${i + 1} DE ${version.pages.length}\n\n${mdToText(p)}`).join('\n\n----------------------------------------\n\n');
  return saveFile(safeName(title) + '.txt', `${title}\n\n${body}\n`, 'text/plain');
}

// Standard PDF fonts only cover Latin-1: map common symbols, drop the rest.
const MAP = { '→': '->', '←': '<-', '↔': '<->', '⇒': '=>', '⇔': '<=>', '≈': '~', '≤': '<=', '≥': '>=', '≠': '!=', '∑': 'Sum', '√': 'raiz', '∞': 'inf', '∆': 'Delta', 'Δ': 'Delta', 'π': 'pi', 'α': 'alfa', 'β': 'beta', 'γ': 'gamma', 'λ': 'lambda', 'μ': 'mu', 'σ': 'sigma', 'θ': 'theta', 'Ω': 'Omega', 'ω': 'omega', '∴': 'por tanto', '↑': '(sube)', '↓': '(baja)', '•': '·', '–': '-', '—': '-', '“': '"', '”': '"', '‘': "'", '’': "'", '…': '...', '✓': 'v', '×': 'x' };
const latin1 = (s) => String(s).replace(/[^\u0000-ÿ]/g, (c) => MAP[c] ?? '');

export async function exportPdf(title, version, cfg) {
  await loadScript(JSPDF);
  const { jsPDF } = window.jspdf;
  const [W, H] = cfg.paper === 'custom' ? [Number(cfg.customW) || 210, Number(cfg.customH) || 297] : PAPER[cfg.paper] || PAPER.A4;
  const m = cfg.margins || { top: 15, bottom: 15, left: 15, right: 12 };
  const cols = Math.max(1, cfg.columns || 1), gutter = 6;
  const colW = (W - m.left - m.right - gutter * (cols - 1)) / cols;
  const doc = new jsPDF({ unit: 'mm', format: [W, H], orientation: W > H ? 'l' : 'p' });
  const base = 10.5;
  const lh = (pt) => pt * 0.3528 * 1.35;
  version.pages.forEach((page, pi) => {
    if (pi) doc.addPage([W, H], W > H ? 'l' : 'p');
    let col = 0, y = m.top;
    const x0 = () => m.left + col * (colW + gutter);
    const nextLine = (h) => { y += h; if (y > H - m.bottom) { col++; y = m.top + h; if (col >= cols) { col = 0; doc.setTextColor(200, 40, 50); doc.setFontSize(7); doc.text('(continúa: excede la página)', m.left, H - 4); doc.setTextColor(0); doc.addPage([W, H], W > H ? 'l' : 'p'); y = m.top + h; } } };
    doc.setFontSize(7); doc.setTextColor(140); doc.text(latin1(`${title} · Página ${pi + 1}/${version.pages.length}`), m.left, Math.max(5, m.top - 6)); doc.setTextColor(0);
    for (const raw of page.split('\n')) {
      const t = raw.trimEnd();
      if (!t.trim()) { nextLine(lh(base) * 0.4); continue; }
      const h = t.match(/^(#{1,6})\s+(.*)$/);
      const li = t.match(/^(\s*)([-*+•]|\d+[.)])\s+(.*)$/);
      let text = t.trim(), size = base, bold = false, indent = 0, bullet = '';
      if (h) { text = h[2]; size = h[1].length === 1 ? base + 3 : h[1].length === 2 ? base + 1.5 : base + 0.5; bold = true; }
      else if (li) { indent = 3 + Math.floor(li[1].length / 2) * 3; bullet = /\d/.test(li[2]) ? li[2] : '·'; text = li[3]; }
      else if (/^\|[\s:|-]+\|$/.test(text)) continue;
      else if (/^\|.*\|$/.test(text)) text = text.slice(1, -1).split('|').map((c) => c.trim()).join('  |  ');
      text = latin1(text.replace(/\*\*|__|`/g, ''));
      doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size);
      const lines = doc.splitTextToSize(text, colW - indent);
      lines.forEach((ln, k) => {
        nextLine(lh(size));
        if (bullet && k === 0) doc.text(latin1(bullet), x0() + indent - 2.6, y);
        doc.text(ln, x0() + indent, y);
      });
    }
  });
  const blob = doc.output('blob');
  return saveFile(safeName(title) + '.pdf', blob, 'application/pdf');
}
