// Minimal, safe Markdown renderer (escape first, then format).
// Supports headings, emphasis, code, fences, lists, task lists (with source
// line numbers for toggling), quotes, rules, tables, links (https only) and
// [[wiki links]] between notes.
import { esc } from './util.js';

function inline(s, opts) {
  let t = esc(s);
  const codes = [];
  t = t.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/(^|[\s(])_([^_\s][^_]*)_/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
    .replace(/==([^=]+)==/g, '<mark>$1</mark>')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, label) => `<a href="#" class="wikilink" data-wiki="${target.trim()}">${label || target}</a>`)
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  t = t.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
  return t;
}

export function renderMarkdown(src, opts = {}) {
  const lines = String(src || '').replace(/\r/g, '').split('\n');
  let html = '';
  let i = 0;
  const listStack = [];
  const closeLists = (depth = 0) => { while (listStack.length > depth) html += `</${listStack.pop()}>`; };
  while (i < lines.length) {
    const raw = lines[i];
    const t = raw.trim();
    if (t.startsWith('```')) {
      closeLists();
      const lang = t.slice(3).trim();
      const buf = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) buf.push(lines[i++]);
      i++;
      html += `<pre class="code"${lang ? ` data-lang="${esc(lang)}"` : ''}><code>${esc(buf.join('\n'))}</code></pre>`;
      continue;
    }
    if (!t) { closeLists(); i++; continue; }
    if (/^\|.*\|$/.test(t) && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
      closeLists();
      const row = (r) => r.trim().slice(1, -1).split('|').map((c) => c.trim());
      const head = row(t);
      i += 2;
      let body = '';
      while (i < lines.length && /^\|.*\|$/.test(lines[i].trim())) { body += `<tr>${row(lines[i]).map((c) => `<td>${inline(c, opts)}</td>`).join('')}</tr>`; i++; }
      html += `<div class="table-wrap"><table><thead><tr>${head.map((c) => `<th>${inline(c, opts)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
      continue;
    }
    const h = t.match(/^(#{1,6})\s+(.*)$/);
    if (h) { closeLists(); html += `<h${h[1].length}>${inline(h[2], opts)}</h${h[1].length}>`; i++; continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { closeLists(); html += '<hr>'; i++; continue; }
    if (t.startsWith('>')) {
      closeLists();
      const buf = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) buf.push(lines[i++].trim().replace(/^>\s?/, ''));
      html += `<blockquote>${buf.map((b) => inline(b, opts)).join('<br>')}</blockquote>`;
      continue;
    }
    const li = raw.match(/^(\s*)([-*+•]|\d+[.)])\s+(.*)$/);
    if (li) {
      const depth = Math.floor(li[1].replace(/\t/g, '  ').length / 2) + 1;
      const type = /\d/.test(li[2]) ? 'ol' : 'ul';
      while (listStack.length > depth) html += `</${listStack.pop()}>`;
      while (listStack.length < depth) { html += `<${type}>`; listStack.push(type); }
      const task = li[3].match(/^\[([ xX])\]\s*(.*)$/);
      if (task) html += `<li class="task"><input type="checkbox" data-line="${i}" ${task[1] !== ' ' ? 'checked' : ''} ${opts.tasks ? '' : 'disabled'}> <span>${inline(task[2], opts)}</span></li>`;
      else html += `<li>${inline(li[3], opts)}</li>`;
      i++; continue;
    }
    closeLists();
    const buf = [t];
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|>|\||\s*([-*+•]|\d+[.)])\s|-{3,}$)/.test(lines[i])) buf.push(lines[i++].trim());
    html += `<p>${buf.map((b) => inline(b, opts)).join('<br>')}</p>`;
  }
  closeLists();
  return html;
}

export function toggleTask(src, line) {
  const lines = src.split('\n');
  lines[line] = lines[line].replace(/\[([ xX])\]/, (_, c) => (c === ' ' ? '[x]' : '[ ]'));
  return lines.join('\n');
}

export const mdToText = (src) => String(src || '')
  .replace(/^#{1,6}\s+/gm, '').replace(/\*\*|__|~~|==|`/g, '').replace(/^\s*>\s?/gm, '')
  .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a, b) => b || a).replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
