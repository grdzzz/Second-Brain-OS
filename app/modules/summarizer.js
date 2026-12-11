// Chuletas y resúmenes: conversations (chat) + live preview for two products.
// - Chuleta: plain text for copying by hand, N faces × L lines × C chars (no spaces).
// - Resumen: formatted study summary (section bands, tables, colour underlines), no page limit.
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { status as aiStatus, errorText, ask } from '../core/ai.js';
import { icon } from '../core/icons.js';
import { on, toast, modal, popMenu, confirmDialog, promptDialog, empty, fieldHtml, readFields, copyText } from '../core/ui.js';
import { esc, uid, debounce, fmtRel, fmtTime, fmtDate, bus, truncate, norm, startOfDay, dateGroups } from '../core/util.js';
import { renderMarkdown, mdToText } from '../core/markdown.js';
import { splitPages, splitResumen, plainText, HL, HL_RE, hlKey, stripHl, CHEAT_DEFAULT } from '../core/budget.js';
import { addFiles, addPastedText, ACCEPT, touchDoc } from '../core/docs.js';
import { subjectPairs, subjectChip } from '../core/subjects.js';
import * as xp from '../core/xp.js';
import { l10n, LANG_CHOICES } from '../core/studylang.js';
import { MODES, modeOf, langOf, DEFAULT_CONFIG, faces, validateAll, gatherSources, generate, fixOverflow, chatInput, mergePages, QUICK_ACTIONS } from './sum-engine.js';
import { exportCheatText, exportCheatPdf, exportSummaryPdf, exportSummaryHtml, exportMarkdown, exportVisualHtml } from './sum-export.js';
import { renderVisualDoc, visualToMarkdown, hasVisual, wireVisual, ensureVisualCss } from '../core/visual.js';

const convs = () => store.col('convs');
const sums = () => store.col('summaries');
let el, ctx, q = '', convId = null, page = 0, editing = false, viewIdx = null, running = null, mobTab = 'chat', showList = false, offs = [], drafts = {};

// ---------- data helpers ----------
const conv = () => (convId ? convs().get(convId) : null);
const summaryOf = (c) => (c?.summaryId ? sums().get(c.summaryId) : null);
const DEF_KEY = { chuleta: 'cheatDefaults', resumen: 'summaryDefaults' };
const cfgOf = (c, mode = modeOf(c)) => ({ ...DEFAULT_CONFIG, ...store.meta(DEF_KEY[mode], {}), ...(c?.config || {}), include: { ...DEFAULT_CONFIG.include, ...(c?.config?.include || {}) } });
const isRes = (c) => modeOf(c) === 'resumen';
const noun = (c, { art = false } = {}) => (isRes(c) ? (art ? 'el resumen' : 'resumen') : (art ? 'la chuleta' : 'chuleta'));
const listMode = () => store.meta('summarizer', {}).listMode || 'all';
function shownVersion(s) { if (!s?.versions?.length) return null; const i = viewIdx ?? s.current ?? s.versions.length - 1; return { v: s.versions[Math.min(i, s.versions.length - 1)], i: Math.min(i, s.versions.length - 1) }; }
function newConv(mode = 'chuleta', extra = {}) {
  const c = convs().put({ mode, title: mode === 'resumen' ? 'Nuevo resumen' : 'Nueva chuleta', docIds: [], messages: [], config: cfgOf(null, mode), includeSources: true, draft: '', ...extra });
  convId = c.id; page = 0; viewIdx = null; editing = false;
  store.setMeta('summarizer', { lastConv: c.id });
  return c;
}
function patchConv(p) { return convs().patch(convId, p); }
function addMsg(m) {
  const c = conv();
  let messages = [...(c.messages || []), { id: uid('m'), at: Date.now(), ...m }];
  if (messages.length > 120) messages = messages.slice(-120);
  // keep the conversation document comfortably below the 256 KB limit
  while (JSON.stringify(messages).length > 180000 && messages.length > 4) messages.shift();
  patchConv({ messages });
}
function saveVersion(pages, notes, reason, extra = {}) {
  const c = conv();
  let s = summaryOf(c);
  const version = { at: Date.now(), pages, notes: notes || '', reason: truncate(reason || '', 120), ...extra };
  if (!s) s = sums().put({ convId: c.id, mode: modeOf(c), title: c.title, subjectId: c.config?.subjectId || '', docIds: c.docIds, versions: [version], current: 0, fav: false });
  else {
    let versions = [...s.versions, version];
    while (versions.length > 15) versions.splice(1, 1);
    while (JSON.stringify(versions).length > 200000 && versions.length > 2) versions.splice(1, 1);
    s = sums().patch(s.id, { versions, current: versions.length - 1, title: c.title, docIds: c.docIds, mode: modeOf(c) });
  }
  if (!c.summaryId) patchConv({ summaryId: s.id });
  viewIdx = null; page = Math.min(page, pages.length - 1);
  return s.versions.length - 1;
}

// "hazlo en dos caras" → update config (cheat sheets only; a sheet = 2 faces)
const NUM = { una: 1, un: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, one: 1, two: 2, three: 3, four: 4, five: 5 };
function parsePages(text) {
  const m = String(text).toLowerCase().match(/\b(\d{1,2}|una|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|one|two|three|four|five)\s+(p[áa]ginas?|p[àa]gines?|caras?|cares|hojas?|fulls?|pages?|sides?|sheets?)\b/);
  if (!m) return null;
  const n = Number(m[1]) || NUM[m[1]];
  const total = n * (/^(hoja|full|sheet)/.test(m[2]) ? 2 : 1);
  if (!n || total > 20) return null;
  return { pages: total };
}

// summary Markdown → HTML with colour-coded underlines (renderMarkdown escapes first)
// infographic summaries: the conversation's style (new ones default to «visual»), or any text that already has v-blocks
const isVisual = (c, md) => (c?.config?.style ? c.config.style === 'visual' : false) || hasVisual(md);
export const summaryHtml = (md) => renderMarkdown(md).replace(new RegExp(HL_RE.source, 'gi'), (_, k, t) => `<u class="hl hl-${hlKey(k)}">${t}</u>`);
const legendHtml = (lang) => `<div class="rs-legend">${Object.entries(l10n(lang).hl).map(([k, l]) => `<span><i class="hl-${k}"></i>${esc(l)}</span>`).join('')}</div>`;

// ---------- rendering ----------
function render() {
  const c = conv();
  if (!c) { el.innerHTML = renderWelcome(); return; }
  el.innerHTML = `<div style="display:flex;flex-direction:column;height:100%">
    <div class="mob-tabs"><button class="btn btn-sm ${mobTab === 'chat' ? 'btn-primary' : ''}" data-a="tab" data-t="chat">Chat</button><button class="btn btn-sm ${mobTab === 'preview' ? 'btn-primary' : ''}" data-a="tab" data-t="preview">${isRes(c) ? 'Resumen' : 'Caras'}</button></div>
    <div class="sum tab-${mobTab} ${showList ? 'show-list' : ''} ${store.meta('summarizer', {}).hideList ? 'no-list' : ''}" id="sum" style="flex:1;min-height:0">
      <aside class="sum-list" id="sum-list"></aside>
      <section class="sum-chat" id="sum-chat"></section>
      <section class="sum-preview" id="sum-preview"></section>
    </div></div>`;
  renderList(); renderChat(); renderPreview();
}

// mini drawings of what each product looks like (pure CSS, decorative)
const MINI = {
  chuleta: `<div class="sm-mini" aria-hidden="true"><div class="sm-paper sm-p-ch">${[96, 88, 93, 72, 97, 84, 90, 66, 95, 81, 58].map((w) => `<i style="width:${w}%"></i>`).join('')}</div></div>`,
  resumen: `<div class="sm-mini" aria-hidden="true"><div class="sm-paper sm-p-rs"><b></b><s></s><div class="sm-p-row"><div class="sm-p-strands"><i style="--c:#1f6fd1"></i><i style="--c:#e0701a"></i><i style="--c:#1e8e4a"></i><i style="--c:#8e44c8"></i></div><div class="sm-p-bars"><i style="height:40%"></i><i style="height:65%"></i><i style="height:90%"></i></div></div></div></div>`,
};
function modeCard(mode) {
  const cd = { ...CHEAT_DEFAULT, ...store.meta('cheatDefaults', {}) };
  const facts = mode === 'chuleta'
    ? ['Texto plano para copiarla a mano', `Tú eliges las caras · ${cd.lines} líneas × ${cd.cpl} car.`, 'Claude la llena al máximo y comprueba que quepa']
    : ['Infografía: dibujos, diagramas y colores', 'Sin límite de páginas', 'Calculadoras y test para repasar'];
  return `<div class="card sm-mode" style="--c:${MODES[mode].color}">
    ${MINI[mode]}
    <div class="sm-mode-top"><span class="app-tile sm-mode-ic" style="--c:${MODES[mode].color}">${icon(MODES[mode].icon, 20)}</span><div><h3>${mode === 'chuleta' ? 'Chuleta' : 'Resumen'}</h3><div class="small muted">${mode === 'chuleta' ? 'Máxima información en el espacio que elijas' : 'Para entender y estudiar el tema'}</div></div></div>
    <ul class="sm-facts">${facts.map((f) => `<li>${icon('check', 13)}<span>${esc(f)}</span></li>`).join('')}</ul>
    <button class="btn btn-primary" data-a="new" data-mode="${mode}">${icon('plus', 15)}${mode === 'chuleta' ? 'Nueva chuleta' : 'Nuevo resumen'}</button>
  </div>`;
}

const when = (t) => (t >= startOfDay() ? fmtTime(t) : fmtDate(t));
function convRow(c, cls = '') {
  const m = modeOf(c); const n = summaryOf(c)?.versions?.length || 0;
  return `<div class="row sm-row ${cls}" data-a="open" data-id="${c.id}"><span class="sm-kind k-${m}" title="${MODES[m].label}">${icon(MODES[m].icon, 13)}</span><div class="grow"><div class="t">${esc(c.title)}</div><div class="s">${MODES[m].label} · ${n ? `${n} ${n === 1 ? 'versión' : 'versiones'}` : 'sin generar'}</div></div><span class="ch-when">${esc(when(c.updatedAt))}</span><div class="act"><button class="icon-btn" data-a="conv-menu" data-id="${c.id}" title="Más">${icon('more', 15)}</button></div></div>`;
}
const filtered = () => { const f = listMode(); const qq = norm(q.trim()); return convs().all().filter((c) => (f === 'all' || modeOf(c) === f) && (!qq || norm(c.title).includes(qq))).sort((a, b) => b.updatedAt - a.updatedAt); };
const filterSeg = () => `<div class="seg sm-seg">${[['all', 'Todo'], ['chuleta', 'Chuletas'], ['resumen', 'Resúmenes']].map(([k, l]) => `<button class="${listMode() === k ? 'on' : ''}" data-a="filter" data-f="${k}">${l}</button>`).join('')}</div>`;
function rowsHtml() {
  const list = filtered();
  if (!list.length) return `<p class="ch-none">${convs().all().length ? 'Nada coincide.' : 'Aquí aparecerán tus chuletas y resúmenes.'}</p>`;
  return dateGroups(list).map((g) => `<div class="ch-grp">${esc(g.label)}</div>${g.items.map((c) => convRow(c, c.id === convId ? 'on' : '')).join('')}`).join('');
}
function listInner() {
  return `<div class="aside-head"><h2>Mis hojas</h2><button class="icon-btn mobile-only" data-a="toggle-list" title="Cerrar">${icon('x')}</button></div>
    <div class="ch-side-top"><button class="btn btn-primary ch-newbtn" data-a="home">${icon('plus', 15)}Nueva hoja</button>
      <label class="ch-search">${icon('search', 14)}<input id="sm-q" type="search" placeholder="Buscar por título" value="${esc(q)}" aria-label="Buscar chuletas y resúmenes"></label>${filterSeg()}</div>
    <div class="rows sm-rows">${rowsHtml()}</div>`;
}

function renderWelcome() {
  const st = aiStatus();
  const recent = filtered().slice(0, 6);
  return `<div class="split sm-home"><aside class="sum-list">${listInner()}</aside><section class="sm-start">
    <div class="sm-start-in">
    <div class="sm-hero"><h1>¿Qué preparamos hoy?</h1><p>Sube tus apuntes y Claude te hace una <b>chuleta</b> para copiar a mano o un <b>resumen</b> visual para estudiar.</p></div>
    ${st.available === false || st.disabled ? `<div class="banner warn">${icon('alert', 15)}<span>${esc(st.disabled ? errorText({ code: st.disabled }) : 'Claude no está disponible en esta vista. Puedes preparar documentos y configuración; para generar, abre la app dentro de Claude.')}</span></div>` : ''}
    <div class="sm-modes">${modeCard('chuleta')}${modeCard('resumen')}</div>
    <ol class="sm-how"><li><b>1</b><span><strong>Adjunta</strong> tus apuntes: PDF, Word, fotos o texto</span></li><li><b>2</b><span><strong>Genera</strong> y mira el resultado al lado</span></li><li><b>3</b><span><strong>Pide cambios</strong> o descárgalo</span></li></ol>
    ${recent.length ? `<div class="sm-recent-m"><div class="ch-grp">Recientes</div><div class="list-card">${recent.map((c) => convRow(c)).join('')}</div></div>` : ''}
    </div></section></div>`;
}

function renderList() {
  const box = el.querySelector('#sum-list');
  if (!box) return;
  box.innerHTML = listInner();
}

function cfgSummary(c, cfg) {
  if (isRes(c)) return `Sin límite de páginas · detalle ${cfg.detail || 'normal'}`;
  const N = faces(cfg);
  return `${N} ${N === 1 ? 'cara' : 'caras'} · ${cfg.lines} líneas × ${cfg.cpl} car.`;
}

function renderChat() {
  const box = el.querySelector('#sum-chat');
  if (!box) return;
  const c = conv();
  const cfg = cfgOf(c);
  const s = summaryOf(c);
  const mode = modeOf(c);
  const other = mode === 'resumen' ? 'chuleta' : 'resumen';
  box.innerHTML = `<div class="sum-chat-head">
      <button class="icon-btn" data-a="toggle-list" title="Lista">${icon('sidebar')}</button>
      <span class="sm-kind k-${mode}" title="${MODES[mode].label}">${icon(MODES[mode].icon, 13)}</span>
      <div class="t" title="${esc(c.title)}">${esc(c.title)}</div>
      <button class="icon-btn" data-a="rename" title="Renombrar">${icon('edit', 15)}</button>
      <button class="btn btn-sm" data-a="config" title="Configuración">${icon('settings', 14)}<span class="hide-sm">${esc(cfgSummary(c, cfg))}</span></button>
    </div>
    <div class="msgs" id="msgs"></div>
    <div class="composer" id="composer">
      ${s ? `<div class="qchips">${QUICK_ACTIONS[mode].map((q) => `<button class="chip" data-a="qa" data-id="${q.id}" ${running ? 'disabled' : ''}>${esc(q.label)}</button>`).join('')}<button class="chip accent" data-a="make-other">${icon(MODES[other].icon, 12)}Hacer ${other === 'chuleta' ? 'chuleta' : 'resumen'} de estos apuntes</button>${registry.enabled('flashcards') ? `<button class="chip accent" data-a="to-cards">${icon('cards', 12)}Crear flashcards</button>` : ''}</div>` : ''}
      <div class="composer-box">
        <div class="attach-list" id="atts"></div>
        <textarea id="ta" rows="2" placeholder="${s ? (mode === 'resumen' ? 'Pide cambios: «explica mejor el cableado estructurado», «añade una tabla comparativa»…' : 'Pide cambios: «la cara 2 se pasa», «mete más datos del tema 3»…') : 'Instrucciones opcionales (p. ej. «céntrate en el tema 3»)…'}">${esc(drafts[c.id] ?? c.draft ?? '')}</textarea>
        <div class="composer-row">
          <button class="icon-btn" data-a="attach" title="Adjuntar archivos">${icon('upload')}</button>
          <button class="icon-btn" data-a="pick" title="Desde la biblioteca">${icon('folder')}</button>
          <button class="icon-btn" data-a="paste" title="Pegar texto como documento">${icon('copy')}</button>
          ${s ? `<label class="chip" style="cursor:pointer" title="Enviar también los apuntes originales (más preciso, más consumo)"><input type="checkbox" id="inc-src" ${c.includeSources ? 'checked' : ''} style="width:12px;height:12px"> apuntes</label>` : ''}
          <span class="grow"></span>
          ${running ? `<button class="btn btn-sm btn-danger" data-a="stop">${icon('stop', 13)}Detener</button>` : s ? `<button class="icon-btn" data-a="regen" title="Regenerar desde los apuntes">${icon('refresh', 15)}</button><button class="btn btn-sm btn-primary" data-a="send" title="Enviar (Ctrl+Enter)">${icon('send', 13)}Enviar</button>` : `<button class="btn btn-sm btn-primary" data-a="generate" title="Ctrl+Enter">${icon(MODES[mode].icon, 13)}Generar ${noun(c)}</button>`}
        </div>
      </div>
    </div>`;
  renderAtts(); renderMsgs();
  autoGrow(box.querySelector('#ta'));
}
const autoGrow = (ta) => { if (!ta) return; ta.style.height = 'auto'; ta.style.height = Math.min(180, ta.scrollHeight) + 'px'; };

function renderAtts() {
  const box = el.querySelector('#atts');
  if (!box) return;
  const c = conv();
  const docs = (c.docIds || []).map((id) => store.col('docs').get(id)).filter(Boolean);
  box.innerHTML = docs.map((d) => `<span class="att ${d.status === 'needs_ocr' ? 'warn' : ''}" title="${esc(d.name)} · ${d.status === 'needs_ocr' ? 'se transcribirá con Claude al generar' : (d.words || 0) + ' palabras'}">${icon(d.kind === 'image' ? 'image' : 'file', 13)}<span>${esc(d.name)}</span><button class="icon-btn" data-a="detach" data-id="${d.id}" aria-label="Quitar">${icon('x', 12)}</button></span>`).join('');
  box.hidden = !docs.length;
}

function renderMsgs() {
  const box = el.querySelector('#msgs');
  if (!box) return;
  const c = conv();
  const res = isRes(c);
  const msgs = c.messages || [];
  let html = msgs.map((m) => {
    if (m.kind === 'info') return `<div class="msg"><div class="meta">${icon('info', 12)}${esc(m.content)}</div></div>`;
    if (m.role === 'user') return `<div class="msg user"><div class="bubble">${esc(m.content)}</div><div class="meta">${fmtTime(m.at)}</div></div>`;
    if (m.kind === 'summary') {
      const what = res ? 'Resumen' : `${m.pages} ${m.pages === 1 ? 'cara' : 'caras'}`;
      return `<div class="msg assistant"><div class="version-card" data-a="show-version" data-v="${m.version}">${icon(MODES[modeOf(c)].icon, 16)}<div class="grow"><b>Versión ${m.version + 1}</b> · ${what}<div class="small muted">${esc(m.stats || '')}</div></div>${icon('right', 15)}</div>
        ${m.content ? `<div class="bubble prose small">${renderMarkdown(m.content)}</div>` : ''}<div class="meta">${fmtTime(m.at)}</div></div>`;
    }
    if (m.kind === 'error') return `<div class="msg assistant err"><div class="bubble" style="border:1px solid;padding:9px 12px;border-radius:12px">${icon('alert', 14)} ${esc(m.content)}${m.partial ? `<details style="margin-top:6px"><summary class="small muted">Texto parcial</summary><div class="small" style="white-space:pre-wrap">${esc(m.partial)}</div></details>` : ''}</div><div class="meta">${m.retry ? `<button class="btn btn-sm" data-a="retry" data-id="${m.id}">${icon('refresh', 12)}Reintentar</button>` : ''}</div></div>`;
    return `<div class="msg assistant"><div class="bubble prose">${renderMarkdown(m.content)}</div><div class="meta">${fmtTime(m.at)}<button class="btn btn-sm btn-ghost" data-a="copy-msg" data-id="${m.id}">${icon('copy', 12)}Copiar</button></div></div>`;
  }).join('');
  if (running && running.convId === c.id) {
    let prog = '', isChatText = false;
    if (res) {
      const hasMarker = /={2,}\s*RESUMEN\s*={2,}/i.test(running.text || '');
      prog = running.text && (hasMarker || running.kind === 'generate') ? 'Escribiendo el resumen…' : '';
      isChatText = running.text && running.kind === 'chat' && !hasMarker;
    } else {
      const parsed = running.text ? splitPages(running.text) : null;
      prog = parsed?.items.length ? `Escribiendo cara ${parsed.items.length}${parsed.items[0].of ? ' de ' + parsed.items[0].of : ''}…` : '';
      isChatText = running.text && !parsed?.items.length && running.kind === 'chat';
    }
    html += `<div class="msg assistant">${isChatText ? `<div class="bubble prose">${renderMarkdown(running.text)}</div>` : ''}<div class="thinking"><span class="spin"></span>${esc(running.status || prog || 'Pensando…')}</div></div>`;
  }
  if (!msgs.length && !running) {
    const st = aiStatus();
    const cfg = cfgOf(c);
    const nd = (c.docIds || []).length;
    html = `<div class="sm-steps">
      <div class="sm-step ${nd ? 'done' : 'now'}"><b>${nd ? icon('check', 13) : '1'}</b><div><h4>Añade tus apuntes</h4><p>${nd ? `${nd} ${nd === 1 ? 'documento adjunto' : 'documentos adjuntos'}. Puedes añadir más.` : 'PDF, Word, fotos o texto. También puedes arrastrarlos aquí.'}</p><div class="sm-step-b"><button class="btn btn-sm" data-a="attach">${icon('upload', 13)}Subir archivo</button><button class="btn btn-sm" data-a="pick">${icon('folder', 13)}Biblioteca</button><button class="btn btn-sm" data-a="paste">${icon('copy', 13)}Pegar texto</button></div></div></div>
      <div class="sm-step"><b>2</b><div><h4>${res ? 'Elige el estilo' : 'Elige cuántas caras'}</h4><p>${res ? `Ahora: <b>${cfg.style === 'clasico' ? 'clásico (texto con colores)' : 'infografía visual'}</b> · detalle ${esc(cfg.detail || 'normal')}.` : `Ahora: <b>${faces(cfg)} ${faces(cfg) === 1 ? 'cara' : 'caras'}</b> de ${cfg.lines} líneas × ${cfg.cpl} caracteres sin espacios.`}</p><div class="sm-step-b"><button class="btn btn-sm" data-a="config">${icon('settings', 13)}Cambiar</button></div></div></div>
      <div class="sm-step ${nd ? 'now' : ''}"><b>3</b><div><h4>Pulsa «Generar ${noun(c)}»</h4><p>Si quieres, escribe abajo qué es lo más importante (p. ej. «céntrate en el tema 3»).</p></div></div>
      ${!st.ready && st.available !== null ? `<p class="small" style="color:var(--warn)">Claude no está disponible ahora mismo en esta vista.</p>` : ''}</div>`;
  }
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  box.innerHTML = html;
  if (atBottom || running) box.scrollTop = box.scrollHeight;
}

// ---------- preview ----------
function livePages(c, s) {
  if (!(running && running.convId === c.id && running.text && running.kind !== 'fix')) return null;
  if (isRes(c)) {
    const r = splitResumen(running.text, { requireMarker: running.kind === 'chat' });
    return r ? { pages: [r.body] } : null;
  }
  const base = running.kind === 'chat' ? shownVersion(s)?.v.pages : null;
  const p = mergePages(base, running.text, base?.length);
  if (p) page = (p.changed.at(-1) || p.pages.length) - 1;
  return p ? { pages: p.pages } : null;
}

const toolbar = (s, vinfo, live, extra = '') => live ? '<span class="chip accent"><span class="spin" style="width:10px;height:10px"></span>Escribiendo…</span>' : `
  ${extra}
  ${(s?.versions || []).length > 1 ? `<select class="input" style="width:auto;height:28px;font-size:12.5px" data-a="version" title="Historial de versiones">${s.versions.map((x, i) => `<option value="${i}" ${vinfo?.i === i ? 'selected' : ''}>v${i + 1}${i === s.current ? ' (actual)' : ''} · ${fmtTime(x.at)} · ${esc(truncate(x.reason || '', 26))}</option>`).join('')}</select>` : ''}
  <button class="icon-btn ${editing ? 'on' : ''}" data-a="edit" title="${editing ? 'Ver' : 'Editar el texto'}">${icon(editing ? 'eye' : 'edit')}</button>
  <button class="icon-btn ${s?.fav ? 'on' : ''}" data-a="fav" title="Favorito">${icon('star')}</button>
  <button class="icon-btn" data-a="export" title="Exportar">${icon('download')}</button>`;
const versionBanner = (s, vinfo) => (vinfo && s && vinfo.i !== s.current ? `<div class="banner" style="width:100%;max-width:640px;margin:0">${icon('history', 15)}<span class="grow" style="flex:1">Estás viendo la versión ${vinfo.i + 1}.</span><button class="btn btn-sm" data-a="restore">Restaurar</button><button class="btn btn-sm btn-ghost" data-a="latest">Ver actual</button></div>` : '');
const notesBox = (notes) => (notes ? `<div class="sum-notes"><h4>Notas de Claude</h4><div class="prose small">${renderMarkdown(notes)}</div></div>` : '');

function renderPreview() {
  const box = el.querySelector('#sum-preview');
  if (!box) return;
  const c = conv();
  const cfg = cfgOf(c);
  const s = summaryOf(c);
  let pages, notes = '', vinfo = null;
  const lp = livePages(c, s);
  const live = !!lp;
  if (lp) pages = lp.pages;
  else { const sv = shownVersion(s); if (sv) { pages = sv.v.pages; notes = sv.v.notes; vinfo = sv; } }
  if (isRes(c)) return renderSummaryPreview(box, { pages, notes, vinfo, live, s });
  if (!pages?.length) {
    box.innerHTML = `<div class="pv-head"><b>Vista previa</b></div><div class="pv-body">${empty('feather', 'Aquí aparecerá tu chuleta', `${faces(cfg)} ${faces(cfg) === 1 ? 'cara' : 'caras'} · cada cara ${cfg.lines} líneas · cada línea ${cfg.cpl} caracteres sin contar espacios. Verás cada línea numerada tal como la copiarás.`)}</div>`;
    return;
  }
  page = Math.max(0, Math.min(page, pages.length - 1));
  const val = validateAll(pages, cfg);
  const v = val[page];
  const label = { over: 'No cabe', full: 'Llena', ok: 'Cabe', loose: 'Le sobra sitio' }[v.status];
  const chip = { over: 'danger', full: 'ok', ok: 'ok', loose: 'warn' }[v.status];
  box.innerHTML = `<div class="pv-head">
      <span class="small muted" style="margin-right:2px">Cara</span>
      <div class="pv-pages">${pages.map((_, i) => `<button class="${i === page ? 'on' : ''} ${val[i].overflow ? 'over' : ''}" data-a="page" data-i="${i}" title="Cara ${i + 1}: ${val[i].lines}/${val[i].budget} líneas">${i + 1}</button>`).join('')}</div>
      <span class="grow" style="flex:1"></span>
      ${toolbar(s, vinfo, live)}
    </div>
    <div class="pv-body" id="pv-body">
      ${versionBanner(s, vinfo)}
      <div class="occ">
        <div class="occ-row"><span class="chip ${chip}">${label}</span>
          <span><b>${v.lines}</b> de <b>${v.budget}</b> líneas</span>
          <span class="dim">${v.chars} de ≈${v.capacity} caracteres (sin espacios)</span></div>
        <div class="bar ${v.status === 'over' ? 'danger' : v.status === 'loose' ? 'warn' : ''}"><i style="width:${Math.min(100, v.ratio * 100)}%"></i></div>
        ${v.overflow ? `<div class="occ-row" style="color:var(--danger)">${icon('alert', 13)}Se pasa ${v.overBy} ${v.overBy === 1 ? 'línea' : 'líneas'}. <button class="btn btn-sm" data-a="fix-page" ${running ? 'disabled' : ''}>Ajustar con Claude</button></div>` : ''}
        ${!live && v.status === 'loose' ? `<div class="occ-row">${icon('info', 13)}Quedan ${v.free} líneas libres. <button class="btn btn-sm" data-a="fill-page" ${running ? 'disabled' : ''}>Llenar con más información</button></div>` : ''}
      </div>
      ${editing ? `<textarea class="input page-edit" id="page-edit" spellcheck="true">${esc(pages[page])}</textarea><div class="small dim" style="max-width:640px;width:100%">Texto plano: cada salto de línea es una línea nueva. Los cambios se guardan como una versión «Edición manual».</div>` : cheatSheetHtml(v, page, pages.length)}
      ${live ? '' : `<div class="small dim" style="max-width:640px;width:100%">Cada fila es una línea de tu hoja (máx. ${cfg.cpl} caracteres sin contar espacios). Cambia caras, líneas o caracteres en ${icon('settings', 11)} Configuración.</div>`}
      ${notesBox(notes)}
    </div>`;
}

function cheatSheetHtml(v, i, n) {
  const rows = v.rows.map((r, k) => `<li class="${k >= v.budget ? 'over' : ''}"><span class="n">${k + 1}</span><span class="t">${esc(r) || '&nbsp;'}</span></li>`).join('');
  const blank = Array.from({ length: Math.max(0, v.budget - v.rows.length) }, (_, k) => `<li class="blank"><span class="n">${v.rows.length + k + 1}</span><span class="t">&nbsp;</span></li>`).join('');
  return `<div class="cheat-sheet"><div class="cs-tag">Cara ${i + 1}/${n}</div><ol>${rows}${blank}</ol></div>`;
}

function renderSummaryPreview(box, { pages, notes, vinfo, live, s }) {
  if (!pages?.length) {
    box.innerHTML = `<div class="pv-head"><b>Vista previa</b></div><div class="pv-body">${empty('note', 'Aquí aparecerá tu resumen', cfgOf(conv()).style === 'clasico' ? 'Con el estilo de tus resúmenes: título, secciones en banda de color, tablas, «Idea para recordarlo» y subrayado por colores. Sin límite de páginas.' : 'Como una infografía: secciones de colores, dibujos y diagramas, calculadoras y un test al final. Sin límite de páginas.')}</div>`;
    return;
  }
  const md = pages[0];
  const words = (stripHl(mdToText(md)).match(/\S+/g) || []).length;
  box.innerHTML = `<div class="pv-head"><b>Resumen</b><span class="small dim">${words} palabras · ≈${Math.max(1, Math.round(words / 330))} min de lectura</span><span class="grow" style="flex:1"></span>${toolbar(s, vinfo, live)}</div>
    <div class="pv-body" id="pv-body">
      ${versionBanner(s, vinfo)}
      ${editing ? `<textarea class="input page-edit rs-edit" id="page-edit" spellcheck="true">${esc(md)}</textarea><div class="small dim" style="max-width:760px;width:100%">Markdown: # título, ## sección, ### apartado, tablas, «> **Idea para recordarlo:** …». Subrayado: {{clave:…}} {{termino:…}} {{def:…}} {{ej:…}} {{dato:…}} {{ojo:…}}.</div>`
        : isVisual(conv(), md) ? `<article class="rs-doc vx-doc" lang="${l10n(langOf(cfgOf(conv()))).html}">${renderVisualDoc(md, { legend: legendHtml(langOf(cfgOf(conv()))) })}</article>`
        : `<article class="rs-doc" lang="${l10n(langOf(cfgOf(conv()))).html}">${legendHtml(langOf(cfgOf(conv())))}${summaryHtml(md)}</article>`}
      ${notesBox(notes)}
    </div>`;
}

// ---------- actions ----------
const ctlErr = (e) => e?.code === 'cancelled';
const busy = () => { if (!running) return false; toast('Espera a que termine o pulsa Detener.', 'info'); return true; };
function aiGuard() {
  const st = aiStatus();
  if (st.ready) return true;
  toast(st.disabled ? errorText({ code: st.disabled }) : 'Claude no está disponible en esta vista. Abre la app dentro de Claude para generar.', 'error', 5000);
  return false;
}
const autoFix = () => Number(registry.settings('summarizer').autoFix) || 0;
const maxChars = () => registry.settings('summarizer').maxSourceChars;

async function runGenerate(extraInstr = '') {
  const c = conv();
  if (!c.docIds?.length) return toast('Adjunta al menos un documento o pega texto.', 'error');
  if (!aiGuard()) return;
  const pg = !isRes(c) && parsePages(extraInstr);
  if (pg) patchConv({ config: { ...cfgOf(c), ...pg } });
  const cfg = cfgOf(conv());
  addMsg({ role: 'user', content: (extraInstr ? extraInstr + '\n' : '') + `↳ Generar ${noun(c)} · ${cfgSummary(c, cfg)}`, kind: 'request', extra: extraInstr });
  if (/^Nuev[ao] (chuleta|resumen)$/.test(c.title)) {
    const d = store.col('docs').get(c.docIds[0]);
    if (d) patchConv({ title: truncate(d.name.replace(/\.[a-z0-9]+$/i, ''), 60) });
  }
  const ctl = new AbortController();
  running = { ctl, convId: c.id, kind: 'generate', text: '', status: 'Preparando apuntes…' };
  refreshLive(true);
  try {
    const { sources, warnings } = await gatherSources(c.docIds, { signal: ctl.signal, maxChars: maxChars(), onStatus: (t) => { running.status = t; refreshLive(); } });
    if (!sources.length) throw { code: 'nosrc', message: 'No hay texto utilizable en los documentos adjuntos.' };
    sources.forEach((s) => touchDoc(s.id));
    running.status = 'Claude está analizando tus apuntes…';
    refreshLive();
    const convNow = { ...conv(), config: extraInstr ? { ...cfg, priorities: [cfg.priorities, extraInstr].filter(Boolean).join('. ') } : cfg };
    const res = await generate({ conv: convNow, sources, signal: ctl.signal, attempts: autoFix(),
      onStatus: (t) => { running.status = t; running.kind = 'fix'; refreshLive(); },
      onText: ({ text }) => { running.text = text; running.status = ''; refreshLive(); } });
    page = 0;
    finishVersion(res.pages, res.notes, extraInstr || 'Generado desde los apuntes', [...warnings, res.truncated ? 'La respuesta se cortó por longitud: revisa el final.' : '', res.mismatch ? `Claude devolvió ${res.pages.length} caras en lugar de ${faces(cfg)}.` : ''].filter(Boolean));
    xp.event('summary');
  } catch (e) {
    handleError(e, { kind: 'generate', extra: extraInstr });
  } finally { running = null; refreshLive(true); }
}

function versionStats(c, pages) {
  if (isRes(c)) {
    const md = pages[0] || '';
    const words = (stripHl(mdToText(md)).match(/\S+/g) || []).length;
    const secs = (md.match(/^##\s/gm) || []).length;
    return `${words} palabras · ${secs} ${secs === 1 ? 'sección' : 'secciones'}`;
  }
  const val = validateAll(pages, cfgOf(c));
  const over = val.filter((x) => x.overflow).length;
  return val.map((x, i) => `cara ${i + 1}: ${x.lines}/${x.budget}`).join(' · ') + (over ? ` · ${over} no cabe${over > 1 ? 'n' : ''}` : '');
}

function finishVersion(pages, notes, reason, warnings = []) {
  const c = conv();
  if (!isRes(c)) pages = pages.map(plainText);
  const vi = saveVersion(pages, notes, reason);
  addMsg({ role: 'assistant', kind: 'summary', version: vi, pages: pages.length, stats: versionStats(c, pages), content: [warnings.map((w) => '- ⚠ ' + w).join('\n'), notes].filter(Boolean).join('\n') });
  mobTab = 'preview';
}

function handleError(e, retry) {
  if (ctlErr(e)) { addMsg({ role: 'assistant', kind: 'info', content: 'Generación cancelada.' }); return; }
  console.warn('summarizer', e?.code, e?.message);
  addMsg({ role: 'assistant', kind: 'error', content: e?.code === 'format' || e?.code === 'nosrc' || e?.code === 'missing_blob' ? e.message : errorText(e), partial: e?.text ? String(e.text).slice(0, 20000) : '', retry: ['upstream_error', 'rate_limited', 'format', 'empty_completion', 'invalid_json', undefined].includes(e?.code) ? retry : null });
}

async function sendChat(text, { forceSources = false, label = null } = {}) {
  const c = conv();
  const s = summaryOf(c);
  if (!s) return runGenerate(text);
  if (!aiGuard()) return;
  const res = isRes(c);
  const pg = !res && parsePages(text);
  if (pg) { patchConv({ config: { ...cfgOf(c), ...pg } }); addMsg({ role: 'assistant', kind: 'info', content: `Configuración actualizada: ${faces(cfgOf(conv()))} caras.` }); }
  const history = (conv().messages || []).filter((m) => m.kind !== 'info' && m.kind !== 'error');
  addMsg({ role: 'user', content: label || text });
  const ctl = new AbortController();
  running = { ctl, convId: c.id, kind: 'chat', text: '', status: '' };
  refreshLive(true);
  try {
    const cfg = cfgOf(conv());
    const cur = s.versions[s.current ?? s.versions.length - 1];
    let sources = [];
    if (forceSources || conv().includeSources) {
      running.status = 'Preparando apuntes…'; refreshLive();
      sources = (await gatherSources(c.docIds || [], { signal: ctl.signal, maxChars: maxChars(), onStatus: (t) => { running.status = t; refreshLive(); } })).sources;
      running.status = '';
    }
    const input = chatInput({ conv: { ...conv(), config: cfg }, summaryPages: cur.pages, sources, history, message: text, page: page + 1 });
    const out = await ask(input, { task: 'main', signal: ctl.signal, cache: false, onText: ({ text: t }) => { running.text = t; refreshLive(); } });
    const trunc = out.truncated ? ['La respuesta se cortó por longitud.'] : [];
    if (res) {
      const r = splitResumen(out.text, { requireMarker: true });
      if (r) finishVersion([r.body], r.notes, label || text, trunc);
      else addMsg({ role: 'assistant', kind: 'chat', content: out.text });
      return;
    }
    const m = mergePages(cur.pages, out.text, pg ? faces(cfg) : cur.pages.length);
    if (m) {
      let pages = m.pages.map(plainText);
      if (autoFix() && validateAll(pages, cfg).some((x) => x.overflow)) {
        running.kind = 'fix';
        pages = await fixOverflow(pages, cfg, { attempts: autoFix(), signal: ctl.signal, onStatus: (t) => { running.status = t; refreshLive(); } });
      }
      finishVersion(pages, m.notes, label || text, trunc);
    } else {
      addMsg({ role: 'assistant', kind: 'chat', content: out.text });
    }
  } catch (e) {
    handleError(e, { kind: 'chat', text, forceSources, label });
  } finally { running = null; refreshLive(true); }
}

let liveT = 0;
function refreshLive(full = false) {
  if (!el.isConnected) return;
  if (full) { render(); return; }
  const now = performance.now();
  if (now - liveT < 120) { clearTimeout(refreshLive.t); refreshLive.t = setTimeout(() => refreshLive(), 130); return; }
  liveT = now;
  renderMsgs(); renderPreview();
}

async function attachFiles(files) {
  if (!files?.length) return;
  let c = conv() || newConv(listMode() === 'resumen' ? 'resumen' : 'chuleta');
  toast(`Procesando ${files.length} archivo${files.length > 1 ? 's' : ''}…`, 'info', 1800);
  const res = await addFiles([...files], { subjectId: c.config?.subjectId || null });
  const ids = res.filter((r) => r.doc).map((r) => r.doc.id);
  res.filter((r) => r.error).forEach((r) => toast(r.error, 'error', 5000));
  const dups = res.filter((r) => r.duplicate).length;
  if (dups) toast(`${dups} archivo${dups > 1 ? 's ya estaban' : ' ya estaba'} en la biblioteca: se reutiliza${dups > 1 ? 'n' : ''} sin volver a procesar.`, 'info', 4000);
  c = conv();
  patchConv({ docIds: [...new Set([...(c.docIds || []), ...ids])] });
  if (el.querySelector('#sum')) { renderAtts(); renderMsgs(); } else render();
}

async function pickFromLibrary() {
  await store.load('docs');
  const docs = store.col('docs').all().sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
  if (!docs.length) return toast('La biblioteca está vacía. Sube archivos primero.');
  const cur = new Set(conv()?.docIds || []);
  const { value } = await modal({
    title: 'Elegir documentos de la biblioteca', wide: true,
    body: `<input class="input" id="lib-q" placeholder="Filtrar…" style="margin-bottom:10px"><div class="rows" id="lib-l" style="max-height:50vh;overflow:auto">${docs.map((d) => `<label class="row" data-name="${esc(d.name.toLowerCase())}"><input type="checkbox" value="${d.id}" ${cur.has(d.id) ? 'checked' : ''}>${icon(d.kind === 'image' ? 'image' : 'file', 15)}<div class="grow"><div class="t">${esc(d.name)}</div><div class="s">${d.status === 'needs_ocr' ? 'pendiente de transcribir' : (d.words || 0) + ' palabras'} · ${fmtRel(d.lastUsedAt || d.updatedAt)}</div></div>${subjectChip(d.subjectId)}</label>`).join('')}</div>`,
    actions: [{ label: 'Cancelar', value: null }, { label: 'Usar seleccionados', kind: 'primary', value: (w) => [...w.querySelectorAll('#lib-l input:checked')].map((i) => i.value) }],
    onMount: (w) => on(w, 'input', '#lib-q', (e, i) => { const q = i.value.toLowerCase(); w.querySelectorAll('#lib-l [data-name]').forEach((r) => { r.hidden = !r.dataset.name.includes(q); }); }),
  });
  if (!value) return;
  if (!conv()) newConv();
  patchConv({ docIds: value });
  render();
}

async function pasteText() {
  const t = await promptDialog('Pegar texto de apuntes', { multiline: true, placeholder: 'Pega aquí el texto…', ok: 'Añadir' });
  if (!t) return;
  if (!conv()) newConv();
  const d = await addPastedText(t, 'Texto pegado ' + fmtDate(Date.now(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }));
  patchConv({ docIds: [...(conv().docIds || []), d.id] });
  render();
}

async function configDialog() {
  const c = conv();
  const cfg = cfgOf(c);
  const res = isRes(c);
  const content = [
    { id: 'language', label: 'Idioma del material', type: 'select', value: cfg.language || 'auto', options: LANG_CHOICES },
    { id: 'subjectId', label: 'Asignatura', type: 'select', value: cfg.subjectId, options: subjectPairs() },
    { id: 'priorities', label: 'Temas prioritarios', type: 'textarea', rows: 2, value: cfg.priorities, placeholder: 'p. ej. tema 3, cableado estructurado…' },
    { id: 'mandatory', label: 'Tiene que aparecer', type: 'textarea', rows: 2, value: cfg.mandatory },
    { id: 'exclude', label: 'Dejar fuera', type: 'textarea', rows: 2, value: cfg.exclude },
  ];
  const F = res ? [
    { sec: 'Resumen (sin límite de páginas)' },
    { id: 'style', label: 'Estilo', type: 'select', value: cfg.style || 'visual', options: [['visual', 'Infografía visual (dibujos, diagramas, test)'], ['clasico', 'Clásico (texto con bandas de color)']] },
    { id: 'detail', label: 'Nivel de detalle', type: 'select', value: cfg.detail, options: [['breve', 'Breve'], ['normal', 'Normal'], ['completo', 'Completo']] },
    { id: 'examples', label: 'Ejemplos y analogías', type: 'checkbox', value: cfg.include.examples },
    { id: 'tables', label: 'Tablas comparativas', type: 'checkbox', value: cfg.include.tables },
    { sec: 'Contenido' }, ...content,
  ] : [
    { sec: 'Espacio de la chuleta' },
    { id: 'pages', label: 'Número de caras', type: 'number', min: 1, max: 20, value: cfg.pages },
    { id: 'lines', label: 'Líneas por cara', type: 'number', min: 10, max: 150, value: cfg.lines },
    { id: 'cpl', label: 'Caracteres por línea (sin espacios)', type: 'number', min: 20, max: 200, value: cfg.cpl },
    { id: 'abbreviations', label: 'Abreviaturas', type: 'select', value: cfg.abbreviations, options: [['no', 'Casi ninguna'], ['moderadas', 'Moderadas'], ['intensas', 'Muchas (más información)']] },
    { sec: 'Contenido' }, ...content,
  ];
  F.push({ sec: '' }, { id: 'asDefault', label: `Usar como configuración predeterminada para ${res ? 'nuevos resúmenes' : 'nuevas chuletas'}`, type: 'checkbox', value: false });
  const fields = F.filter((f) => f.id);
  const clamp = (x, a, b, d) => Math.max(a, Math.min(b, Number(x) || d));
  const read = (w) => {
    const v = readFields(w, fields);
    const base = { ...cfg, language: v.language, subjectId: v.subjectId, priorities: v.priorities, mandatory: v.mandatory, exclude: v.exclude, _default: v.asDefault };
    return res ? { ...base, style: v.style === 'clasico' ? 'clasico' : 'visual', detail: v.detail, include: { ...cfg.include, examples: v.examples, tables: v.tables } }
      : { ...base, pages: clamp(v.pages, 1, 20, 1), lines: clamp(v.lines, 10, 150, CHEAT_DEFAULT.lines), cpl: clamp(v.cpl, 20, 200, CHEAT_DEFAULT.cpl), abbreviations: v.abbreviations };
  };
  const capHtml = (cf) => (res ? '<span>Sin límite de páginas: Claude usa las palabras necesarias para que se entienda todo, con el estilo de tus resúmenes.</span>'
    : `<span><b>${faces(cf)}</b> ${faces(cf) === 1 ? 'cara' : 'caras'} × <b>${cf.lines}</b> líneas × <b>${cf.cpl}</b> caracteres</span><span>≈ <b>${(faces(cf) * cf.lines * cf.cpl).toLocaleString('es')}</b> caracteres sin espacios en total</span>`);
  const { value } = await modal({
    title: res ? 'Configuración del resumen' : 'Configuración de la chuleta', wide: true,
    body: `<div class="cap-box" id="cfg-cap">${capHtml(cfg)}</div><div class="cfg-grid">${F.map((f) => (f.sec !== undefined ? `<div class="cfg-sec">${f.sec}</div>` : fieldHtml(f))).join('')}</div>`,
    actions: [{ label: 'Cancelar', value: null }, { label: 'Aplicar', kind: 'primary', value: read }],
    onMount: (w) => { const upd = () => { w.querySelector('#cfg-cap').innerHTML = capHtml(read(w)); }; w.addEventListener('input', upd); w.addEventListener('change', upd); },
  });
  if (!value) return;
  const { _default, ...cf } = value;
  patchConv({ config: cf });
  if (_default) { const { subjectId, priorities, mandatory, exclude, ...def } = cf; store.setMeta(DEF_KEY[modeOf(c)], def); toast('Guardado como predeterminado', 'ok'); }
  render();
}

function currentPages() { const sv = shownVersion(summaryOf(conv())); return sv ? sv.v.pages : null; }

function saveManualEdit(text) {
  const s = summaryOf(conv());
  const sv = shownVersion(s);
  if (!sv || sv.v.pages[page] === text) return;
  const pages = [...sv.v.pages];
  pages[page] = text;
  const last = s.versions[s.versions.length - 1];
  if (last.manual && sv.i === s.versions.length - 1) {
    const versions = [...s.versions];
    versions[versions.length - 1] = { ...last, pages, at: Date.now() };
    sums().patch(s.id, { versions, current: versions.length - 1 });
  } else {
    saveVersion(pages, sv.v.notes, 'Edición manual', { manual: true });
  }
}

function exportMenu(b, c) {
  const s = summaryOf(c); const sv = shownVersion(s); if (!sv) return;
  const fail = (err) => toast('No se pudo crear el PDF: ' + (err?.message || err), 'error');
  const toNote = registry.enabled('notes') ? [{ icon: 'note', label: 'Guardar como nota', run: async () => {
    await store.load('notes');
    const body = isRes(c) ? sv.v.pages[0].replace(new RegExp(HL_RE.source, 'gi'), '==$2==') : sv.v.pages.map((p, i) => `## ${l10n(langOf(cfgOf(c))).face} ${i + 1}\n\n${p.split('\n').join('  \n')}`).join('\n\n---\n\n');
    const n = store.col('notes').put({ title: s.title, body, tags: [isRes(c) ? 'resumen' : 'chuleta'], folder: '' });
    toast('Nota creada', 'ok', 2500, { label: 'Abrir', run: () => ctx.navigate('notes', { id: n.id }) });
  } }] : [];
  popMenu(b, isRes(c) ? [
    ...(isVisual(c, sv.v.pages[0]) ? [{ icon: 'globe', label: 'Infografía (.html, para ver o imprimir a PDF)', run: () => exportVisualHtml(s.title, renderVisualDoc(sv.v.pages[0], { legend: legendHtml(langOf(cfgOf(c))) }), langOf(cfgOf(c))) }] : []),
    { icon: 'file', label: isVisual(c, sv.v.pages[0]) ? 'PDF solo texto' : 'PDF con formato', run: () => exportSummaryPdf(s.title, { ...sv.v, pages: [visualToMarkdown(sv.v.pages[0])] }, langOf(cfgOf(c))).catch(fail) },
    ...(isVisual(c, sv.v.pages[0]) ? [] : [{ icon: 'globe', label: 'Página web (.html, para imprimir)', run: () => exportSummaryHtml(s.title, sv.v, summaryHtml(sv.v.pages[0]), legendHtml(langOf(cfgOf(c))), langOf(cfgOf(c))) }]),
    { icon: 'note', label: 'Markdown (.md)', run: () => exportMarkdown(s.title, visualToMarkdown(sv.v.pages[0])) },
    '-',
    { icon: 'copy', label: 'Copiar texto', run: () => copyText(stripHl(mdToText(sv.v.pages[0]))) },
    ...toNote,
  ] : [
    { icon: 'file', label: 'PDF (una cara por página)', run: () => exportCheatPdf(s.title, sv.v, cfgOf(c)).catch(fail) },
    { icon: 'file', label: 'Texto (.txt)', run: () => exportCheatText(s.title, sv.v) },
    '-',
    { icon: 'copy', label: `Copiar la cara ${page + 1}`, run: () => copyText(sv.v.pages[page]) },
    ...toNote,
  ]);
}

// ---------- wiring ----------
function wire() {
  const saveDraft = debounce((id, v) => { if (convs().get(id)) convs().patch(id, { draft: v }); }, 700);
  on(el, 'input', '#ta', (e, ta) => {
    autoGrow(ta);
    const c = conv(); if (!c) return;
    drafts[c.id] = ta.value; saveDraft(c.id, ta.value);
  });
  on(el, 'paste', '#ta', async (e) => {
    const t = e.clipboardData?.getData('text') || '';
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); attachFiles(files); return; }
    if (t.length > 2500) {
      e.preventDefault();
      const d = await addPastedText(t, 'Texto pegado ' + fmtTime(Date.now()));
      patchConv({ docIds: [...(conv().docIds || []), d.id] });
      renderAtts(); renderMsgs(); toast('Texto largo añadido como documento adjunto.', 'ok');
    }
  });
  on(el, 'keydown', '#ta', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); el.querySelector('[data-a=send],[data-a=generate]')?.click(); }
  });
  on(el, 'input', '#sm-q', (e, i) => { q = i.value; const r = el.querySelector('.sm-rows'); if (r) r.innerHTML = rowsHtml(); });
  on(el, 'change', '#inc-src', (e, i) => patchConv({ includeSources: i.checked }));
  on(el, 'input', '#page-edit', debounce((e) => { saveManualEdit(e.target.value); refreshEditing(); }, 400));
  on(el, 'change', '[data-a=version]', (e, s) => { viewIdx = Number(s.value); editing = false; renderPreview(); });
  on(el, 'click', '[data-a]', async (e, b) => {
    const a = b.dataset.a;
    if (b.tagName === 'SELECT') return;
    const c = conv();
    switch (a) {
      case 'new': if (busy()) return; newConv(b.dataset.mode || (listMode() === 'resumen' ? 'resumen' : 'chuleta')); mobTab = 'chat'; render(); el.querySelector('#ta')?.focus(); break;
      case 'new-menu': popMenu(b, [
        { icon: 'feather', label: 'Nueva chuleta', run: () => { if (busy()) return; newConv('chuleta'); mobTab = 'chat'; render(); } },
        { icon: 'note', label: 'Nuevo resumen', run: () => { if (busy()) return; newConv('resumen'); mobTab = 'chat'; render(); } },
      ]); break;
      case 'home': if (busy()) return; convId = null; showList = false; store.setMeta('summarizer', { lastConv: null }); render(); break;
      case 'filter': store.setMeta('summarizer', { listMode: b.dataset.f }); { const r = el.querySelector('.sm-rows'); if (r) { r.innerHTML = rowsHtml(); el.querySelectorAll('.sm-seg button').forEach((x) => x.classList.toggle('on', x.dataset.f === b.dataset.f)); } else render(); } break;
      case 'upload-new': case 'attach': pickFiles(); break;
      case 'open': if (busy()) return; convId = b.dataset.id; page = 0; viewIdx = null; editing = false; showList = false; store.setMeta('summarizer', { lastConv: convId }); render(); break;
      case 'toggle-list': if (innerWidth > 1100) store.setMeta('summarizer', { hideList: !store.meta('summarizer', {}).hideList }), el.querySelector('#sum').classList.toggle('no-list'); else { showList = !showList; el.querySelector('#sum').classList.toggle('show-list', showList); } break;
      case 'tab': mobTab = b.dataset.t; render(); break;
      case 'pick': pickFromLibrary(); break;
      case 'paste': pasteText(); break;
      case 'detach': patchConv({ docIds: c.docIds.filter((x) => x !== b.dataset.id) }); renderAtts(); renderMsgs(); break;
      case 'config': configDialog(); break;
      case 'rename': { const t = await promptDialog('Nombre', { value: c.title }); if (t) { patchConv({ title: t }); const s = summaryOf(conv()); if (s) sums().patch(s.id, { title: t }); render(); } break; }
      case 'conv-menu': popMenu(b, [
        { icon: 'edit', label: 'Renombrar', run: async () => { const cv = convs().get(b.dataset.id); const t = await promptDialog('Nombre', { value: cv.title }); if (t) { convs().patch(cv.id, { title: t }); render(); } } },
        { icon: 'copy', label: 'Duplicar configuración', run: () => { const cv = convs().get(b.dataset.id); newConv(modeOf(cv), { config: cv.config, docIds: cv.docIds, title: cv.title + ' (copia)' }); render(); } },
        '-',
        { icon: 'trash', label: 'Eliminar', danger: true, run: async () => { const cv = convs().get(b.dataset.id); if (!(await confirmDialog(`Se eliminará ${noun(cv, { art: true })} y todas sus versiones. Los documentos se conservan en la biblioteca.`, { danger: true, ok: 'Eliminar' }))) return; if (cv.summaryId) sums().remove(cv.summaryId); convs().remove(cv.id); if (convId === cv.id) convId = null; render(); } },
      ]); break;
      case 'generate': { const ta = el.querySelector('#ta'); const t = ta.value.trim(); ta.value = ''; drafts[c.id] = ''; patchConv({ draft: '' }); runGenerate(t); break; }
      case 'regen': if (await confirmDialog('Se generará una versión nueva desde los apuntes (la actual queda en el historial).', { ok: 'Regenerar' })) runGenerate(''); break;
      case 'send': { const ta = el.querySelector('#ta'); const t = ta.value.trim(); if (!t) return ta.focus(); ta.value = ''; drafts[c.id] = ''; patchConv({ draft: '' }); sendChat(t); break; }
      case 'stop': running?.ctl.abort(); break;
      case 'qa': {
        const q = QUICK_ACTIONS[modeOf(c)].find((x) => x.id === b.dataset.id);
        const p = q.id === 'page' ? q.prompt(page + 1) : typeof q.prompt === 'function' ? q.prompt(modeOf(c)) : q.prompt;
        sendChat(p, { forceSources: !!q.sources, label: q.label + (q.id === 'page' ? ` (cara ${page + 1})` : '') });
        break;
      }
      case 'make-other': { if (busy()) return; const m = isRes(c) ? 'chuleta' : 'resumen'; newConv(m, { docIds: [...(c.docIds || [])], title: truncate(c.title, 50) + (m === 'chuleta' ? ' · chuleta' : ' · resumen') }); mobTab = 'chat'; render(); toast(`${m === 'chuleta' ? 'Chuleta' : 'Resumen'} creado con los mismos apuntes. Pulsa Generar.`, 'ok'); break; }
      case 'retry': {
        const m = (c.messages || []).find((x) => x.id === b.dataset.id);
        if (!m?.retry) return;
        patchConv({ messages: c.messages.filter((x) => x.id !== m.id) });
        if (m.retry.kind === 'generate') runGenerate(m.retry.extra || ''); else sendChat(m.retry.text, m.retry);
        break;
      }
      case 'copy-msg': { const m = (c.messages || []).find((x) => x.id === b.dataset.id); if (m) copyText(m.content); break; }
      case 'show-version': viewIdx = Number(b.dataset.v); editing = false; mobTab = 'preview'; if (innerWidth <= 760) render(); else renderPreview(); break;
      case 'page': page = Number(b.dataset.i); renderPreview(); break;
      case 'edit': editing = !editing; renderPreview(); if (editing) el.querySelector('#page-edit')?.focus(); break;
      case 'restore': { const s = summaryOf(c); sums().patch(s.id, { current: viewIdx }); viewIdx = null; toast('Versión restaurada como actual', 'ok'); renderPreview(); break; }
      case 'latest': viewIdx = null; renderPreview(); break;
      case 'fav': { const s = summaryOf(c); if (s) { sums().patch(s.id, { fav: !s.fav }); renderPreview(); } break; }
      case 'fix-page': { if (!currentPages() || !aiGuard()) return; sendChat(`La cara ${page + 1} se pasa de líneas: compáctala para que quepa sin perder información y sin cambiar las demás caras.`, { label: `Ajustar la cara ${page + 1} al espacio` }); break; }
      case 'fill-page': { if (!currentPages() || !aiGuard()) return; sendChat(`A la cara ${page + 1} le sobran líneas: llénala al 95-100 % con más información importante de los apuntes, sin pasarte y sin cambiar las demás caras.`, { forceSources: true, label: `Llenar la cara ${page + 1}` }); break; }
      case 'export': exportMenu(b, c); break;
      case 'to-cards': { const s = summaryOf(c); ctx.navigate('flashcards', { action: 'generate', summaryId: s.id }); break; }
    }
  });
  // drag & drop files anywhere in the module
  let dragDepth = 0;
  el.addEventListener('dragenter', (e) => { if (!e.dataTransfer?.types?.includes('Files')) return; dragDepth++; if (!el.querySelector('.drop-hint')) { const d = document.createElement('div'); d.className = 'drop-hint'; d.textContent = 'Suelta para adjuntar tus apuntes'; el.style.position = 'relative'; el.append(d); } });
  el.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) el.querySelector('.drop-hint')?.remove(); });
  el.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
  el.addEventListener('drop', (e) => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); dragDepth = 0; el.querySelector('.drop-hint')?.remove(); attachFiles(e.dataTransfer.files); });
}

function refreshEditing() {
  // re-render the preview while editing, keeping the caret
  const ta = el.querySelector('#page-edit');
  const focused = document.activeElement === ta;
  const pos = ta?.selectionStart;
  renderPreview();
  const nta = el.querySelector('#page-edit');
  if (focused && nta) { nta.focus(); nta.selectionStart = nta.selectionEnd = pos; }
}

function pickFiles() {
  const i = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: ACCEPT });
  i.onchange = () => attachFiles(i.files);
  i.click();
}

export default {
  async mount(root, c) {
    el = root; ctx = c;
    ensureVisualCss(); wireVisual(el); // quiz answers and calculators inside infographic summaries
    await store.load(['docs', 'convs', 'summaries']);
    // opening the app always starts on «Nueva hoja» (old ones stay in the list); only a
    // generation still running keeps its sheet on screen
    convId = running && convs().get(running.convId) ? running.convId : null; q = ''; showList = false;
    wire();
    this.onParams(c.params || {});
    offs = [bus.on('ai:status', () => !running && el.isConnected && render())];
  },
  onParams(p) {
    const mode = p.mode === 'resumen' ? 'resumen' : 'chuleta';
    if (p.action === 'new') { newConv(p.mode ? mode : (listMode() === 'resumen' ? 'resumen' : 'chuleta')); mobTab = 'chat'; }
    else if (p.action === 'home') { convId = null; }
    else if (p.conv && convs().get(p.conv)) { convId = p.conv; viewIdx = null; page = 0; }
    else if (p.docIds) { newConv(mode, { docIds: p.docIds, ...(p.pages ? { config: { ...cfgOf(null, mode), pages: Math.max(1, Math.min(20, Number(p.pages) || 1)) } } : {}) }); }
    render();
  },
  unmount() { offs.forEach((f) => f()); offs = []; },
};
