// Visual («infografía») study summaries. Claude never writes HTML: it writes Markdown plus fenced
// blocks ```v-<kind> holding JSON data, and THIS file draws them with fixed, escaped templates:
// hero with coloured strands (one per section) + section pills, numbered coloured sections,
// cards, comparisons, bars, steps, flow, network-node diagrams, notes, numbered checks, «anatomy»
// of a name, interactive formula calculators and a self-correcting quiz. Plain Markdown in
// between (lists, tables, quotes, {{clave:…}} colour underlines) still works.
// Pure string builders + one self-contained `wireVisual()` (also inlined into HTML exports).
import { renderMarkdown } from './markdown.js';
import { esc } from './util.js';
import { HL_RE, hlKey } from './budget.js';

export const SECTION_COLORS = ['#1f6fd1', '#e0701a', '#1e8e4a', '#7a4a20', '#8e44c8', '#0f9aa0', '#c2334d', '#4b5bd6'];
const hl = (html) => html.replace(new RegExp(HL_RE.source, 'gi'), (_, k, t) => `<u class="hl hl-${hlKey(k)}">${t}</u>`);
/** Inline text: escaped, then **bold**, *italic*, `code`, {{clave:…}} marks. */
export function inline(s) {
  return hl(esc(String(s ?? ''))
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '<code>$1</code>'));
}
const md = (s) => hl(renderMarkdown(String(s ?? '')));
const arr = (x) => (Array.isArray(x) ? x : []);
const num = (x) => (Number.isFinite(+x) ? +x : 0);

// ---------- small built-in pictograms for cards (SVG, colour = current section) ----------
const ART = {
  wave: '<path d="M6 30c8-16 16-16 24 0s16 16 24 0 16-16 24 0" fill="none" stroke="var(--sc)" stroke-width="3" stroke-linecap="round"/>',
  digital: '<path d="M4 40V16h14v24h14V16h14v24h14V16h14" fill="none" stroke="var(--sc)" stroke-width="3" stroke-linejoin="round"/>',
  cable: '<rect x="6" y="14" width="76" height="26" rx="13" fill="#2b3038"/><rect x="20" y="19" width="62" height="16" rx="8" fill="#e6e9ef"/><rect x="38" y="24" width="44" height="6" rx="3" fill="var(--sc)"/>',
  fiber: '<rect x="4" y="16" width="80" height="22" rx="6" fill="color-mix(in srgb,var(--sc) 18%,#fff)" stroke="var(--sc)" stroke-width="1.6"/><path d="M4 33 16 21l12 12 12-12 12 12 12-12 12 12" fill="none" stroke="#f2b400" stroke-width="2.4"/>',
  target: '<circle cx="44" cy="27" r="22" fill="none" stroke="var(--sc)" stroke-opacity=".3" stroke-width="2"/><circle cx="44" cy="27" r="14" fill="none" stroke="var(--sc)" stroke-opacity=".55" stroke-width="2"/><circle cx="44" cy="27" r="6" fill="var(--sc)"/>',
  layers: '<g fill="var(--sc)"><rect x="18" y="6" width="52" height="11" rx="3" opacity=".35"/><rect x="18" y="21" width="52" height="11" rx="3" opacity=".65"/><rect x="18" y="36" width="52" height="11" rx="3"/></g>',
  lock: '<rect x="28" y="24" width="32" height="24" rx="5" fill="var(--sc)"/><path d="M34 24v-6a10 10 0 0 1 20 0v6" fill="none" stroke="var(--sc)" stroke-width="4"/><circle cx="44" cy="35" r="3.5" fill="#fff"/>',
  server: '<g fill="var(--sc)"><rect x="24" y="6" width="40" height="12" rx="3"/><rect x="24" y="21" width="40" height="12" rx="3" opacity=".75"/><rect x="24" y="36" width="40" height="12" rx="3" opacity=".5"/></g><g fill="#fff"><circle cx="31" cy="12" r="2"/><circle cx="31" cy="27" r="2"/><circle cx="31" cy="42" r="2"/></g>',
  wifi: '<g fill="none" stroke="var(--sc)" stroke-width="3.4" stroke-linecap="round"><path d="M22 22a32 32 0 0 1 44 0"/><path d="M29 30a21 21 0 0 1 30 0"/><path d="M36 38a10 10 0 0 1 16 0"/></g><circle cx="44" cy="45" r="3.4" fill="var(--sc)"/>',
  chip: '<rect x="28" y="12" width="32" height="32" rx="5" fill="var(--sc)"/><rect x="36" y="20" width="16" height="16" rx="2" fill="#fff" opacity=".85"/><path d="M34 6v6M44 6v6M54 6v6M34 44v6M44 44v6M54 44v6M22 18h6M22 28h6M22 38h6M60 18h6M60 28h6M60 38h6" stroke="var(--sc)" stroke-width="2.4"/>',
  code: '<g fill="none" stroke="var(--sc)" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M32 16 20 28l12 12M56 16l12 12-12 12"/><path d="M48 12 40 44" opacity=".6"/></g>',
  check: '<circle cx="44" cy="27" r="20" fill="color-mix(in srgb,var(--sc) 16%,#fff)" stroke="var(--sc)" stroke-width="2"/><path d="m35 27 6 6 12-13" fill="none" stroke="var(--sc)" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>',
  warning: '<path d="M44 8 70 48H18z" fill="color-mix(in srgb,#e0a100 22%,#fff)" stroke="#d48a00" stroke-width="2.4" stroke-linejoin="round"/><path d="M44 22v13" stroke="#b36b00" stroke-width="3.4" stroke-linecap="round"/><circle cx="44" cy="41" r="2.2" fill="#b36b00"/>',
  idea: '<path d="M44 8a14 14 0 0 1 8 25.5V40H36v-6.5A14 14 0 0 1 44 8z" fill="color-mix(in srgb,#f2b400 30%,#fff)" stroke="#d99a00" stroke-width="2.4"/><path d="M37 45h14" stroke="#d99a00" stroke-width="3" stroke-linecap="round"/>',
  globe: '<circle cx="44" cy="27" r="20" fill="none" stroke="var(--sc)" stroke-width="2.6"/><ellipse cx="44" cy="27" rx="9" ry="20" fill="none" stroke="var(--sc)" stroke-width="2"/><path d="M24 27h40M27 17h34M27 37h34" stroke="var(--sc)" stroke-width="1.6" opacity=".7"/>',
  arrow: '<path d="M10 27h60" stroke="var(--sc)" stroke-width="3.4" stroke-linecap="round"/><path d="m62 18 10 9-10 9" fill="none" stroke="var(--sc)" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>',
  duplex: '<path d="M14 21h56m0 0-8-7m8 7-8 7M74 35H18m0 0 8-7m-8 7 8 7" fill="none" stroke="var(--sc)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
};
export const ART_NAMES = Object.keys(ART);
const art = (name) => (ART[name] ? `<svg class="vx-art" viewBox="0 0 88 54" aria-hidden="true">${ART[name]}</svg>` : '');

// ---------- network-node diagrams (unicast, broadcast, multicast, anycast, star, bus, ring, mesh) ----------
function nodes(b) {
  const kind = String(b.kind || 'one');
  const pts = [[78, 18], [92, 46], [70, 70], [40, 72], [22, 46], [36, 18]];
  const src = [16, 26];
  const on = { one: [1], all: [0, 1, 2, 3, 4, 5], group: [0, 1, 2], nearest: [3] }[kind];
  let svg = '';
  if (on) {
    svg += on.map((i) => `<line x1="${src[0]}" y1="${src[1]}" x2="${pts[i][0]}" y2="${pts[i][1]}" stroke="var(--sc)" stroke-width="2"/>`).join('');
    svg += pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="6" fill="${on.includes(i) ? 'var(--sc)' : '#dfe3ea'}"/>`).join('');
    svg += `<circle cx="${src[0]}" cy="${src[1]}" r="6.5" fill="#e0701a"/>`;
  } else {
    const ring = Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2 - Math.PI / 2; return [56 + 30 * Math.cos(a), 46 + 30 * Math.sin(a)]; });
    if (kind === 'star') svg += ring.map((p) => `<line x1="56" y1="46" x2="${p[0]}" y2="${p[1]}" stroke="var(--sc)" stroke-width="2"/>`).join('') + '<rect x="47" y="38" width="18" height="16" rx="3" fill="var(--sc)"/>';
    if (kind === 'ring') svg += `<polygon points="${ring.map((p) => p.join(',')).join(' ')}" fill="none" stroke="var(--sc)" stroke-width="2"/>`;
    if (kind === 'mesh') for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) svg += `<line x1="${ring[i][0]}" y1="${ring[i][1]}" x2="${ring[j][0]}" y2="${ring[j][1]}" stroke="var(--sc)" stroke-width="1.2" opacity=".7"/>`;
    if (kind === 'bus') { svg += '<line x1="8" y1="46" x2="104" y2="46" stroke="var(--sc)" stroke-width="3"/>'; ring.splice(0, 6, ...[0, 1, 2, 3, 4].map((i) => [16 + i * 20, i % 2 ? 66 : 26])); svg += ring.map((p) => `<line x1="${p[0]}" y1="${p[1]}" x2="${p[0]}" y2="46" stroke="var(--sc)" stroke-width="2"/>`).join(''); }
    svg += ring.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="6" fill="var(--sc)"/>`).join('');
  }
  return `<svg class="vx-nodes" viewBox="0 0 112 92" aria-hidden="true">${svg}</svg>`;
}

// ---------- components ----------
const C = {
  cards(b) {
    const items = arr(b.items || b);
    const cols = Math.min(3, Math.max(1, num(b.cols) || (items.length % 3 === 0 && items.length > 2 ? 3 : 2)));
    return `<div class="vx-grid c${cols}">${items.map((x) => `<div class="vx-card">${x.badge ? `<span class="vx-badge">${inline(x.badge)}</span>` : ''}<h4>${inline(x.title)}</h4>${art(x.art)}${x.text ? `<div class="vx-t">${md(x.text)}</div>` : ''}${arr(x.points).length ? `<ul>${arr(x.points).map((p) => `<li>${inline(p)}</li>`).join('')}</ul>` : ''}</div>`).join('')}</div>`;
  },
  compare(b) {
    const side = (x, cls) => `<div class="vx-card ${cls}"><h4>${inline(x?.title)}${x?.tag ? ` <span class="vx-badge">${inline(x.tag)}</span>` : ''}</h4>${art(x?.art)}${x?.text ? `<div class="vx-t">${md(x.text)}</div>` : ''}<ul>${arr(x?.points).map((p) => `<li>${inline(p)}</li>`).join('')}</ul></div>`;
    return `${b.title ? `<h4 class="vx-h">${inline(b.title)}</h4>` : ''}<div class="vx-compare">${side(b.a, 'a')}<span class="vx-vs">vs</span>${side(b.b, 'b')}</div>`;
  },
  bars(b) {
    const items = arr(b.items);
    const vals = items.map((x) => Math.max(0, num(x.value)));
    const max = Math.max(1e-9, ...vals);
    const scale = (v) => (b.log ? Math.log10(1 + v) / Math.log10(1 + max) : v / max);
    return `<div class="vx-card vx-bars">${b.title ? `<h4>${inline(b.title)}</h4>` : ''}${b.note ? `<div class="vx-muted">${inline(b.note)}</div>` : ''}${items.map((x, i) => `<div class="vx-bar"><span>${inline(x.label)}</span><i><b style="width:${Math.max(3, scale(vals[i]) * 100).toFixed(1)}%"></b></i><em>${inline(x.text ?? x.value)}</em></div>`).join('')}</div>`;
  },
  steps(b) {
    const items = arr(b.items || b);
    return `${b.title ? `<h4 class="vx-h">${inline(b.title)}</h4>` : ''}<div class="vx-steps">${items.map((x, i) => `<div class="vx-step"><b>${i + 1} · ${inline(x.title)}</b><div>${inline(x.text)}</div></div>`).join('')}</div>`;
  },
  flow(b) {
    const items = arr(b.items || b);
    return `${b.title ? `<h4 class="vx-h">${inline(b.title)}</h4>` : ''}<div class="vx-flow">${items.map((x, i) => `${i ? '<span class="vx-arrow" aria-hidden="true">→</span>' : ''}<div class="vx-fbox"><b>${inline(x.title)}</b>${x.text ? `<div>${inline(x.text)}</div>` : ''}</div>`).join('')}</div>`;
  },
  layers(b) {
    const items = arr(b.items || b);
    return `${b.title ? `<h4 class="vx-h">${inline(b.title)}</h4>` : ''}<div class="vx-layers">${items.map((x, i) => `<div class="vx-layer" style="--o:${(1 - i / Math.max(1, items.length) * 0.65).toFixed(2)}"><b>${inline(x.title)}</b><span>${inline(x.text)}</span></div>`).join('')}</div>`;
  },
  timeline(b) {
    const items = arr(b.items || b);
    return `${b.title ? `<h4 class="vx-h">${inline(b.title)}</h4>` : ''}<div class="vx-tl">${items.map((x) => `<div class="vx-tli"><span class="vx-when">${inline(x.when)}</span><b>${inline(x.title)}</b><div>${inline(x.text)}</div></div>`).join('')}</div>`;
  },
  nodes(b) {
    const items = arr(b.items || [b]);
    return `${b.title ? `<h4 class="vx-h">${inline(b.title)}</h4>` : ''}<div class="vx-grid c${Math.min(4, Math.max(2, items.length))}">${items.map((x) => `<div class="vx-card vx-node">${nodes(x)}<b>${inline(x.label)}</b><div class="vx-muted">${inline(x.caption)}</div></div>`).join('')}</div>`;
  },
  note(b) {
    const kind = ['info', 'warn', 'tip', 'key'].includes(b.kind) ? b.kind : 'info';
    return `<div class="vx-note ${kind}">${md(b.text)}</div>`;
  },
  numbered(b) {
    return `<div class="vx-card">${b.title ? `<h4>${inline(b.title)}</h4>` : ''}<ol class="vx-num">${arr(b.items).map((x) => `<li>${inline(x)}</li>`).join('')}</ol>${b.footer ? `<div class="vx-t">${md(b.footer)}</div>` : ''}</div>`;
  },
  anatomy(b) {
    const parts = arr(b.parts);
    return `${b.title ? `<h4 class="vx-h">${inline(b.title)}</h4>` : ''}<div class="vx-anat">${parts.map((p, i) => `<span class="vx-ap" style="--pc:${SECTION_COLORS[(i + 2) % SECTION_COLORS.length]}">${esc(p.text)}</span>`).join('')}</div><ul class="vx-anat-l">${parts.map((p, i) => `<li><b style="color:${SECTION_COLORS[(i + 2) % SECTION_COLORS.length]}">${esc(p.text)}</b> → ${inline(p.meaning)}</li>`).join('')}</ul>`;
  },
  formula(b) {
    const vars = arr(b.vars).filter((v) => /^[a-zA-Z_]\w{0,20}$/.test(String(v.id || '')));
    const expr = String(b.expr || '').slice(0, 200);
    return `<div class="vx-card vx-formula" data-vf data-expr="${esc(expr)}">${b.title ? `<h4>${inline(b.title)}</h4>` : ''}${b.formula ? `<div class="vx-ff">${inline(b.formula)}</div>` : ''}${b.note ? `<div class="vx-muted">${inline(b.note)}</div>` : ''}
      <div class="vx-fvars">${vars.map((v) => `<label><span>${inline(v.label || v.id)}</span><input type="number" step="any" data-var="${esc(v.id)}" value="${esc(num(v.value))}"></label>`).join('')}</div>
      <div class="vx-fres"><span class="vx-muted">${inline(b.result || 'Resultado')}</span><b data-out>—</b>${b.unit ? `<em>${inline(b.unit)}</em>` : ''}</div></div>`;
  },
  quiz(b) {
    const qs = arr(b.items || b);
    return `<div class="vx-quiz">${qs.map((q, i) => `<div class="vx-q" data-vq data-ok="${Math.max(0, Math.floor(num(q.answer)))}"><b>${i + 1}. ${inline(q.q)}</b><div class="vx-opts">${arr(q.options).map((o, j) => `<button type="button" data-o="${j}">${inline(o)}</button>`).join('')}</div>${q.why ? `<div class="vx-why">${inline(q.why)}</div>` : ''}</div>`).join('')}</div>`;
  },
};
C.table = (b) => `<table><thead><tr>${arr(b.head).map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead><tbody>${arr(b.rows).map((r) => `<tr>${arr(r).map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
export const VISUAL_KINDS = Object.keys(C);

/** One ```v-kind block → HTML ('' when the JSON is unusable: never show raw JSON). */
export function renderBlock(kind, json) {
  const f = C[kind]; if (!f) return '';
  let data; try { data = JSON.parse(json); } catch { return ''; }
  if (data == null || typeof data !== 'object') return '';
  try { return f(data); } catch { return ''; }
}
const FENCE = /```v-([a-z]+)\s*\n([\s\S]*?)```/g;
/** Markdown with ```v-*``` blocks → HTML (blocks drawn, the rest through renderMarkdown). Open fences
 *  (still streaming) are hidden until they close. */
export function renderRich(src) {
  const s = String(src || '').replace(/```v-[a-z]+[^`]*$/, ''); // drop an unfinished block while streaming
  let out = '', last = 0, m;
  FENCE.lastIndex = 0;
  while ((m = FENCE.exec(s))) { out += md(s.slice(last, m.index)); out += renderBlock(m[1], m[2]); last = FENCE.lastIndex; }
  return out + md(s.slice(last));
}
export const hasVisual = (src) => /```v-[a-z]+/.test(String(src || ''));

// ---------- whole document: hero + sections ----------
function strands(sections) {
  const n = sections.length; if (!n) return '';
  const H = 40 + n * 52, mid = H / 2;
  const paths = sections.map((s, i) => {
    const y = 26 + i * 52, c = SECTION_COLORS[i % SECTION_COLORS.length];
    const d = `M190 ${mid} C 270 ${mid}, 300 ${y}, 380 ${y} L 470 ${y}`;
    return `<path d="${d}" stroke="${c}" stroke-width="9" fill="none" stroke-linecap="round"/><path d="${d}" stroke="#fff" stroke-width="3" fill="none" stroke-dasharray="5 9" stroke-linecap="round" opacity=".85"/><circle cx="474" cy="${y}" r="7" fill="${c}"/><text x="492" y="${y + 5}" fill="${c}" font-size="15" font-weight="700">${i + 1} · ${esc(s.title.slice(0, 34))}</text>`;
  }).join('');
  return `<svg class="vx-strands" viewBox="0 0 760 ${H}" role="img" aria-label="Secciones"><rect x="20" y="${mid - 22}" width="190" height="44" rx="22" fill="url(#vxg)"/><defs><linearGradient id="vxg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#5b8fe0"/><stop offset="1" stop-color="#3466b8"/></linearGradient></defs><text x="115" y="${mid + 5}" fill="#fff" font-size="12.5" font-weight="700" text-anchor="middle" letter-spacing=".06em">${n} ${n === 1 ? 'SECCIÓN' : 'SECCIONES'}</text>${paths}</svg>`;
}
const waveIcon = '<svg class="vx-si" viewBox="0 0 40 24" aria-hidden="true"><path d="M2 8c6-6 12-6 18 0s12 6 18 0" fill="none" stroke="var(--sc)" stroke-width="3.2" stroke-linecap="round"/><path d="M2 17c6-6 12-6 18 0s12 6 18 0" fill="none" stroke="var(--sc)" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="3 4"/></svg>';

/** Full infographic document from a resumen in Markdown (+ v-blocks). */
export function renderVisualDoc(src, { legend = '' } = {}) {
  const text = String(src || '').replace(/\r/g, '');
  const lines = text.split('\n');
  let title = '', subtitle = '';
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  if (/^#\s+/.test(lines[i] || '')) { title = lines[i].replace(/^#\s+/, '').trim(); i++; }
  while (i < lines.length && !lines[i].trim()) i++;
  if (/^\*[^*].*\*$|^_[^_].*_$/.test((lines[i] || '').trim())) { subtitle = lines[i].trim().replace(/^[*_]|[*_]$/g, ''); i++; }
  const intro = [], sections = [];
  let cur = null;
  for (; i < lines.length; i++) {
    const m = lines[i].match(/^##\s+(.+)/);
    if (m && !/^###/.test(lines[i])) { cur = { title: m[1].replace(/^\d+\s*[·.)-]\s*/, '').trim(), body: [] }; sections.push(cur); continue; }
    (cur ? cur.body : intro).push(lines[i]);
  }
  const pills = sections.length > 1 ? `<nav class="vx-pills">${sections.map((s, k) => `<a href="#vx-s${k}" style="--sc:${SECTION_COLORS[k % SECTION_COLORS.length]}">${k + 1} · ${inline(s.title)}</a>`).join('')}${/\bv-quiz\b/.test(intro.join('\n')) ? '<a href="#vx-quiz" style="--sc:#555">Test</a>' : ''}</nav>` : '';
  const head = `<header class="vx-hero">${title ? `<h1>${hl(esc(title))}</h1>` : ''}${subtitle ? `<p class="vx-sub">${inline(subtitle)}</p>` : ''}${sections.length > 1 ? strands(sections) : ''}${pills}</header>`;
  const body = sections.map((s, k) => {
    const raw = s.body.join('\n');
    return `<section class="vx-sec${k % 2 ? ' alt' : ''}" id="vx-s${k}" style="--sc:${SECTION_COLORS[k % SECTION_COLORS.length]}"><h2>${waveIcon}<span>${k + 1} · ${inline(s.title)}</span></h2>${raw.includes('```v-quiz') ? renderRich(raw).replace('<div class="vx-quiz">', '<div class="vx-quiz" id="vx-quiz">') : renderRich(raw)}</section>`;
  }).join('');
  return `<div class="vx">${head}${legend}${intro.join('\n').trim() ? `<div class="vx-intro">${renderRich(intro.join('\n'))}</div>` : ''}${body}</div>`;
}

/** v-blocks → plain Markdown (for the text/PDF exports, which cannot draw). */
export function visualToMarkdown(src) {
  return String(src || '').replace(FENCE, (all, kind, json) => {
    let b; try { b = JSON.parse(json); } catch { return ''; }
    const items = arr(b.items || (Array.isArray(b) ? b : []));
    const li = (x) => `- **${x.title || x.label || x.q || ''}**${x.text || x.caption || x.meaning ? ': ' + (x.text || x.caption || x.meaning) : ''}`;
    switch (kind) {
      case 'compare': return `\n- **${b.a?.title || ''}:** ${arr(b.a?.points).join('; ')}\n- **${b.b?.title || ''}:** ${arr(b.b?.points).join('; ')}\n`;
      case 'bars': return `\n${b.title ? `**${b.title}**\n` : ''}${items.map((x) => `- ${x.label}: ${x.text ?? x.value}`).join('\n')}\n`;
      case 'steps': case 'flow': case 'layers': case 'timeline': return `\n${b.title ? `**${b.title}**\n` : ''}${items.map((x, k) => `${k + 1}. **${x.title || ''}**${x.text ? ': ' + x.text : ''}`).join('\n')}\n`;
      case 'note': return `\n> ${String(b.text || '').replace(/\n/g, '\n> ')}\n`;
      case 'numbered': return `\n${b.title ? `**${b.title}**\n` : ''}${arr(b.items).map((x, k) => `${k + 1}. ${x}`).join('\n')}\n`;
      case 'anatomy': return `\n${arr(b.parts).map((p) => `- **${p.text}** → ${p.meaning}`).join('\n')}\n`;
      case 'formula': return `\n**${b.title || 'Fórmula'}:** ${b.formula || b.expr || ''}\n`;
      case 'table': return `\n| ${arr(b.head).join(' | ')} |\n|${arr(b.head).map(() => '---').join('|')}|\n${arr(b.rows).map((r) => `| ${arr(r).join(' | ')} |`).join('\n')}\n`;
      case 'quiz': return `\n${items.map((q, k) => `${k + 1}. ${q.q} — **${arr(q.options)[num(q.answer)] ?? ''}**`).join('\n')}\n`;
      default: return `\n${items.map(li).join('\n')}\n`;
    }
  });
}

// ---------- interactivity (self-contained: also inlined, via toString(), into HTML exports) ----------
export function wireVisual(root) {
  // tiny safe arithmetic evaluator: numbers, variables, + - * / ^ ( ), sqrt/abs/round/min/max, pi
  function evaluate(src, vars) {
    const s = String(src); let i = 0;
    const peek = () => s[i], ws = () => { while (/\s/.test(s[i] || '')) i++; };
    function prim() {
      ws(); const c = peek();
      if (c === '(') { i++; const v = add(); ws(); if (s[i] !== ')') throw 0; i++; return v; }
      if (c === '-') { i++; return -prim(); }
      if (c === '+') { i++; return prim(); }
      let m = /^\d+(?:[.,]\d+)?/.exec(s.slice(i)); if (m) { i += m[0].length; return parseFloat(m[0].replace(',', '.')); }
      m = /^[a-zA-Z_]\w*/.exec(s.slice(i)); if (m) {
        i += m[0].length; const id = m[0]; ws();
        const fn = { sqrt: Math.sqrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil, log: Math.log10, ln: Math.log, min: Math.min, max: Math.max }[id];
        if (fn && s[i] === '(') { i++; const args = [add()]; ws(); while (s[i] === ',') { i++; args.push(add()); ws(); } if (s[i] !== ')') throw 0; i++; return fn(...args); }
        if (id === 'pi') return Math.PI;
        if (Object.prototype.hasOwnProperty.call(vars, id)) return +vars[id];
        throw 0;
      }
      throw 0;
    }
    function pow() { let b = prim(); ws(); if (s[i] === '^') { i++; b = Math.pow(b, pow()); } return b; }
    function mul() { let v = pow(); ws(); while (s[i] === '*' || s[i] === '/' || s[i] === '×' || s[i] === '·') { const o = s[i++]; const r = pow(); v = o === '/' ? v / r : v * r; ws(); } return v; }
    function add() { let v = mul(); ws(); while (s[i] === '+' || s[i] === '-') { const o = s[i++]; const r = mul(); v = o === '+' ? v + r : v - r; ws(); } return v; }
    try { const v = add(); ws(); return i === s.length ? v : NaN; } catch { return NaN; }
  }
  if (root === 'eval') return evaluate; // test hook
  if (!root || root.__vx) return; root.__vx = true;
  const calc = (box) => {
    const vars = {}; box.querySelectorAll('[data-var]').forEach((inp) => { vars[inp.dataset.var] = parseFloat(String(inp.value).replace(',', '.')) || 0; });
    const v = evaluate(box.dataset.expr || '', vars);
    const out = box.querySelector('[data-out]'); if (out) out.textContent = Number.isFinite(v) ? (Math.round(v * 100) / 100).toLocaleString('es-ES') : '—';
  };
  root.querySelectorAll('[data-vf]').forEach(calc);
  root.addEventListener('input', (e) => { const box = e.target.closest && e.target.closest('[data-vf]'); if (box) calc(box); });
  root.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-vq] [data-o]'); if (!b) return;
    const q = b.closest('[data-vq]'); if (q.classList.contains('done')) return;
    q.classList.add('done');
    const ok = +q.dataset.ok;
    q.querySelectorAll('[data-o]').forEach((x) => { if (+x.dataset.o === ok) x.classList.add('ok'); });
    if (+b.dataset.o !== ok) b.classList.add('bad');
  });
  // calculators rendered later (streaming / re-render): compute them as they appear
  if (typeof MutationObserver !== 'undefined') new MutationObserver(() => root.querySelectorAll('[data-vf]').forEach((box) => { if (!box.__c) { box.__c = 1; calc(box); } })).observe(root, { childList: true, subtree: true });
}
export const evalExpr = (src, vars = {}) => wireVisual('eval')(src, vars);

// ---------- styles (shared by the app view and the standalone HTML export) ----------
export const VISUAL_CSS = `.vx{--ink:#1d2330;--muted:#6b7280;--card:#f5f6f8;--line:#e2e5ea;font:15px/1.6 "IBM Plex Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;color:var(--ink)}
.vx h1,.vx h2,.vx h3,.vx h4,.vx-pills a,.vx-strands text{font-family:"Barlow Semi Condensed","Barlow",-apple-system,BlinkMacSystemFont,Inter,sans-serif}
.vx-hero{padding:8px 0 18px;border-bottom:1px solid var(--line);margin-bottom:8px}
.vx-hero h1{font-size:clamp(30px,5vw,44px);line-height:1.05;margin:6px 0 8px;font-weight:700;letter-spacing:-.01em;color:var(--ink)}
.vx-sub{color:var(--muted);max-width:620px;margin:0 0 12px}
.vx-strands{width:100%;max-width:760px;height:auto;display:block;margin:6px 0 10px}
.vx-pills{display:flex;flex-wrap:wrap;gap:8px}
.vx-pills a{border:1.5px solid var(--sc);color:var(--ink);text-decoration:none;border-radius:999px;padding:5px 14px;font-weight:600;font-size:14px;background:#fff}
.vx-pills a:hover{background:color-mix(in srgb,var(--sc) 10%,#fff)}
.vx-sec{padding:22px 0 10px}
.vx-sec.alt{background:color-mix(in srgb,var(--sc) 6%,#fff);margin:0 -24px;padding:22px 24px 14px;border-radius:14px}
.vx-sec h2{display:flex;align-items:center;gap:12px;font-size:clamp(24px,3.6vw,32px);font-weight:700;margin:4px 0 16px;color:var(--ink);background:none;padding:0}
.vx-si{width:38px;height:24px;flex:none}
.vx-sec h3{font-family:"Barlow Semi Condensed",-apple-system,Inter,sans-serif;font-size:21px;margin:22px 0 8px}
.vx-h{font-size:19px;margin:18px 0 10px}
.vx-grid{display:grid;gap:16px;margin:12px 0}
.vx-grid.c2{grid-template-columns:repeat(auto-fit,minmax(250px,1fr))}
.vx-grid.c3{grid-template-columns:repeat(auto-fit,minmax(190px,1fr))}
.vx-grid.c4{grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}
.vx-card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 18px;position:relative}
.vx-card h4{font-size:19px;margin:0 0 8px;font-weight:700}
.vx-card ul,.vx-card ol{padding-left:20px;margin:8px 0 0}.vx-card li{margin:3px 0}
.vx-t p{margin:6px 0}
.vx-badge{display:inline-block;font-family:"IBM Plex Sans",Inter,sans-serif;font-size:12px;font-weight:600;color:#fff;background:var(--sc);border-radius:999px;padding:1px 9px;vertical-align:middle}
.vx-card>.vx-badge{position:absolute;top:14px;right:14px}
.vx-art{display:block;width:120px;height:74px;margin:6px 0 8px}
.vx-muted{color:var(--muted);font-size:13px}
.vx-compare{display:grid;grid-template-columns:1fr auto 1fr;gap:14px;align-items:stretch;margin:12px 0}
.vx-vs{align-self:center;font-family:"Barlow Semi Condensed",sans-serif;font-weight:700;color:#fff;background:var(--sc);border-radius:50%;width:38px;height:38px;display:grid;place-items:center}
.vx-compare .b{border-color:color-mix(in srgb,var(--sc) 35%,var(--line))}
.vx-bar{display:grid;grid-template-columns:minmax(70px,auto) 1fr auto;gap:12px;align-items:center;margin:8px 0;font-size:14px}
.vx-bar>span{font-weight:600}.vx-bar i{height:18px;background:#e3e6eb;border-radius:6px;overflow:hidden}.vx-bar i b{display:block;height:100%;background:var(--sc);border-radius:6px}.vx-bar em{font-style:normal;font-weight:700;white-space:nowrap}
.vx-steps{display:flex;flex-direction:column;gap:12px;margin:12px 0}
.vx-step{background:var(--card);border:1px solid var(--line);border-top:5px solid var(--sc);border-radius:12px;padding:10px 16px}
.vx-step b{color:var(--sc);font-family:"Barlow Semi Condensed",sans-serif;font-size:18px}
.vx-flow{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0}
.vx-fbox{background:var(--card);border:1.5px solid color-mix(in srgb,var(--sc) 45%,var(--line));border-radius:12px;padding:10px 14px;min-width:120px;flex:1}
.vx-fbox b{color:var(--sc)}.vx-arrow{font-size:22px;color:var(--sc);font-weight:700}
.vx-layers{display:flex;flex-direction:column;gap:6px;margin:12px 0}
.vx-layer{display:grid;grid-template-columns:minmax(120px,auto) 1fr;gap:14px;align-items:center;border-radius:10px;padding:10px 14px;background:color-mix(in srgb,var(--sc) calc(var(--o) * 22%),#fff);border-left:6px solid var(--sc)}
.vx-tl{border-left:3px solid var(--sc);margin:12px 0 12px 8px;padding-left:18px;display:flex;flex-direction:column;gap:12px}
.vx-tli{position:relative}.vx-tli::before{content:"";position:absolute;left:-26px;top:5px;width:13px;height:13px;border-radius:50%;background:var(--sc);border:2px solid #fff}
.vx-when{display:block;font-size:12.5px;font-weight:700;color:var(--sc)}
.vx-node{text-align:center}.vx-nodes{width:110px;height:90px;display:block;margin:0 auto 6px}
.vx-note{border-radius:12px;padding:12px 16px;margin:14px 0;border:1.5px solid}
.vx-note p{margin:4px 0}
.vx-note.info{background:#e6eefb;border-color:#9fbbe8}.vx-note.warn{background:#fdf5dc;border-color:#ecc95e}.vx-note.tip{background:#e3f3e8;border-color:#8ccaa0}.vx-note.key{background:#fbe8de;border-color:#eba57d;color:#a4460f;font-weight:600}
.vx-num{list-style:none;padding:0!important;counter-reset:n}
.vx-num li{counter-increment:n;display:flex;gap:10px;align-items:baseline;margin:7px 0}
.vx-num li::before{content:counter(n);flex:none;width:22px;height:22px;border-radius:50%;background:var(--sc);color:#fff;font-size:12px;font-weight:700;display:grid;place-items:center}
.vx-anat{display:flex;gap:6px;margin:10px 0}
.vx-ap{background:var(--pc);color:#fff;font-family:"Barlow Semi Condensed",sans-serif;font-weight:700;font-size:clamp(28px,6vw,44px);padding:4px 12px;border-radius:8px;line-height:1.1}
.vx-anat-l{list-style:none;padding:0}
.vx-formula .vx-ff{font-family:"Barlow Semi Condensed",sans-serif;font-size:22px;font-weight:700;margin:2px 0 6px}
.vx-fvars{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:12px 0}
.vx-fvars label{display:flex;flex-direction:column;gap:4px;font-size:13px;color:var(--muted)}
.vx-fvars input{font:inherit;font-size:15px;color:var(--ink);padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:#fff}
.vx-fres{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.vx-fres b{font-family:"Barlow Semi Condensed",sans-serif;font-size:38px;color:var(--sc)}.vx-fres em{font-style:normal;font-weight:700;color:var(--sc)}
.vx-quiz{display:flex;flex-direction:column;gap:14px;margin:12px 0}
.vx-q{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px}
.vx-opts{display:flex;flex-direction:column;gap:6px;margin-top:10px}
.vx-opts button{font:inherit;text-align:left;padding:8px 12px;border-radius:10px;border:1.5px solid var(--line);background:#fff;color:var(--ink);cursor:pointer}
.vx-opts button:hover{border-color:var(--sc)}
.vx-opts button.ok{background:#e3f3e8;border-color:#2f9e5a}.vx-opts button.bad{background:#fbe4e4;border-color:#d64545}
.vx-why{display:none;margin-top:8px;font-size:14px;color:var(--muted)}.vx-q.done .vx-why{display:block}
.vx table{border-collapse:collapse;width:100%;margin:10px 0;font-size:14px;background:#fff;border-radius:10px;overflow:hidden}
.vx th{background:none;color:var(--muted);font-weight:600;text-align:left;font-size:13px;border-bottom:1px solid var(--line);padding:8px 10px}
.vx td{border-bottom:1px solid var(--line);padding:9px 10px;vertical-align:top}
.vx blockquote{background:#e6eefb;border:1.5px solid #9fbbe8;border-radius:12px;margin:14px 0;padding:10px 16px;color:var(--ink)}
.vx code{background:#eef1f5;border-radius:5px;padding:1px 5px;font-size:.92em}
@media (max-width:620px){.vx-compare{grid-template-columns:1fr}.vx-vs{justify-self:center}.vx-sec.alt{margin:0 -14px;padding:20px 14px 12px}.vx-bar{grid-template-columns:70px 1fr auto}}
@media print{.vx-sec,.vx-card,.vx-step,.vx-note,.vx-q{break-inside:avoid}.vx-sec.alt,.vx-card,.vx-note,.vx-bar b,.vx-step,.vx-ap,.vx-badge,.vx-vs{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`;

/** Inject the infographic stylesheet once (app view). */
export function ensureVisualCss() { if (typeof document === 'undefined' || document.getElementById('vx-css')) return; const st = document.createElement('style'); st.id = 'vx-css'; st.textContent = VISUAL_CSS; document.head.append(st); }

// ---------- the guide Claude follows (shared by Resúmenes and the Estudios chat) ----------
export const VISUAL_GUIDE = `BLOQUES VISUALES (infografía). Además de Markdown, dibuja con bloques de código cuyo lenguaje es v-<tipo> y cuyo contenido es JSON VÁLIDO en una sola pieza (comillas dobles, sin comentarios). La app los dibuja; tú nunca escribes HTML.
- v-cards: {"cols":2,"items":[{"title":"…","text":"Markdown breve","points":["…"],"badge":"el más común","art":"wave|digital|cable|fiber|target|layers|lock|server|wifi|chip|code|check|warning|idea|globe|arrow|duplex"}]}  (conceptos en tarjetas; "art" opcional, elige el pictograma que encaje)
- v-compare: {"title":"…","a":{"title":"…","points":["…"],"art":"…"},"b":{"title":"…","points":["…"]}}  (X vs Y)
- v-bars: {"title":"…","note":"…","log":false,"items":[{"label":"Cat. 5","value":1000,"text":"1 Gbps"}]}  (cifras comparables; log:true si van de 10 a 40000)
- v-steps: {"title":"…","items":[{"title":"Escucha","text":"…"}]}  (procedimientos y fases)
- v-flow: {"items":[{"title":"A","text":"…"},{"title":"B"}]}  (proceso A → B → C)
- v-layers: {"title":"…","items":[{"title":"Capa 7 · Aplicación","text":"…"}]}  (pilas y niveles)
- v-timeline: {"items":[{"when":"1969","title":"…","text":"…"}]}
- v-nodes: {"title":"…","items":[{"kind":"one|all|group|nearest|star|bus|ring|mesh","label":"Unicast","caption":"Solo a uno"}]}  (envíos y topologías de red)
- v-note: {"kind":"info|warn|tip|key","text":"Markdown"}  (info = dato importante, warn = «¡Ojo!», tip = truco, key = la gran idea)
- v-numbered: {"title":"Fibra si…","items":["…"],"footer":"Si no: …"}
- v-anatomy: {"title":"Cómo se lee el nombre","parts":[{"text":"100","meaning":"velocidad en Mbps"},{"text":"BASE","meaning":"…"}]}
- v-formula: {"title":"…","formula":"S = a × b","vars":[{"id":"a","label":"Diámetro (mm)","value":5.1}],"expr":"a^2*2","result":"Sección mínima","unit":"mm²"}  (calculadora interactiva; expr solo con números, variables, + - * / ^ ( ) y sqrt)
- v-quiz: {"items":[{"q":"…","options":["…","…","…"],"answer":0,"why":"…"}]}  (test final autocorregible)
- v-table: {"head":["…"],"rows":[["…"]]}  (o tabla Markdown normal)
Reglas: usa 1-3 bloques por apartado y alterna tipos; nada de JSON incompleto; dentro de los textos puedes usar **negrita** y {{clave:…}}.`;
