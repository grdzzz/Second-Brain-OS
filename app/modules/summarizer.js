// Handwritten summary generator: conversations (chat) + live physical-page preview.
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { status as aiStatus, errorText } from '../core/ai.js';
import { icon } from '../core/icons.js';
import { on, toast, modal, popMenu, confirmDialog, promptDialog, empty, fieldHtml, readFields, copyText } from '../core/ui.js';
import { esc, uid, debounce, fmtRel, fmtTime, fmtDate, countWords, bus, truncate } from '../core/util.js';
import { renderMarkdown, mdToText } from '../core/markdown.js';
import { PAPER, applyFeedback, splitPages, DEFAULT_LAYOUT } from '../core/budget.js';
import { addFiles, addPastedText, ACCEPT, touchDoc } from '../core/docs.js';
import { subjectPairs, subjectChip } from '../core/subjects.js';
import * as xp from '../core/xp.js';
import { DEFAULT_CONFIG, physicalPages, capacityOf, validateAll, activeProfile, gatherSources, generate, fixOverflow, chatInput, mergePages, QUICK_ACTIONS } from './sum-engine.js';
import { ask } from '../core/ai.js';
import { openCalibration, ensureProfile, feedbackDialog } from './sum-calibrate.js';
import { exportMarkdown, exportText, exportPdf } from './sum-export.js';

const convs = () => store.col('convs');
const sums = () => store.col('summaries');
let el, ctx, convId = null, page = 0, editing = false, viewIdx = null, running = null, mobTab = 'chat', showList = false, offs = [], drafts = {};

// ---------- data helpers ----------
const conv = () => (convId ? convs().get(convId) : null);
const summaryOf = (c) => (c?.summaryId ? sums().get(c.summaryId) : null);
const cfgOf = (c) => ({ ...DEFAULT_CONFIG, ...store.meta('sumDefaults', {}), ...(c?.config || {}), margins: { ...DEFAULT_CONFIG.margins, ...(c?.config?.margins || {}) }, include: { ...DEFAULT_CONFIG.include, ...(c?.config?.include || {}) } });
function shownVersion(s) { if (!s?.versions?.length) return null; const i = viewIdx ?? s.current ?? s.versions.length - 1; return { v: s.versions[Math.min(i, s.versions.length - 1)], i: Math.min(i, s.versions.length - 1) }; }
function newConv(extra = {}) {
  const c = convs().put({ title: 'Nuevo resumen', docIds: [], messages: [], config: cfgOf(null), includeSources: true, draft: '', ...extra });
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
  if (!s) s = sums().put({ convId: c.id, title: c.title, subjectId: c.config?.subjectId || '', docIds: c.docIds, versions: [version], current: 0, fav: false });
  else {
    let versions = [...s.versions, version];
    while (versions.length > 15) versions.splice(1, 1);
    while (JSON.stringify(versions).length > 200000 && versions.length > 2) versions.splice(1, 1);
    s = sums().patch(s.id, { versions, current: versions.length - 1, title: c.title, docIds: c.docIds });
  }
  if (!c.summaryId) patchConv({ summaryId: s.id });
  viewIdx = null; page = Math.min(page, pages.length - 1);
  return s.versions.length - 1;
}

// "hazlo en dos páginas" → update config
const NUM = { una: 1, un: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, one: 1, two: 2, three: 3, four: 4, five: 5 };
function parsePages(text) {
  const m = String(text).toLowerCase().match(/\b(\d{1,2}|una|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|one|two|three|four|five)\s+(p[áa]ginas?|p[àa]gines?|caras?|cares|hojas?|fulls?|pages?|sides?|sheets?)\b/);
  if (!m) return null;
  const n = Number(m[1]) || NUM[m[1]];
  if (!n || n > 40) return null;
  return { pages: n, sided: /^(hoja|full|sheet)/.test(m[2]) ? 'sheets' : 'faces' };
}

// ---------- rendering ----------
function render() {
  const c = conv();
  if (!c) {
    el.innerHTML = renderWelcome();
    return;
  }
  el.innerHTML = `<div style="display:flex;flex-direction:column;height:100%">
    <div class="mob-tabs"><button class="btn btn-sm ${mobTab === 'chat' ? 'btn-primary' : ''}" data-a="tab" data-t="chat">Chat</button><button class="btn btn-sm ${mobTab === 'preview' ? 'btn-primary' : ''}" data-a="tab" data-t="preview">Hojas</button></div>
    <div class="sum tab-${mobTab} ${showList ? 'show-list' : ''} ${store.meta('summarizer', {}).hideList ? 'no-list' : ''}" id="sum" style="flex:1;min-height:0">
      <aside class="sum-list" id="sum-list"></aside>
      <section class="sum-chat" id="sum-chat"></section>
      <section class="sum-preview" id="sum-preview"></section>
    </div></div>`;
  renderList(); renderChat(); renderPreview();
}

function renderWelcome() {
  const p = activeProfile({});
  const st = aiStatus();
  const list = convs().all().sort((a, b) => b.updatedAt - a.updatedAt);
  return `<div class="page" style="max-width:860px">
    <div class="page-head"><div><h1>Resúmenes manuscritos</h1><div class="sub">Convierte tus apuntes en hojas que caben a mano en el número de páginas que elijas.</div></div></div>
    ${st.available === false || st.disabled ? `<div class="banner warn">${icon('alert', 15)}<span>${esc(st.disabled ? errorText({ code: st.disabled }) : 'Claude no está disponible en esta vista. Puedes preparar documentos y configuración; la generación necesita abrir la app en Claude.')}</span></div>` : ''}
    <div class="dropzone" data-a="upload-new" id="welcome-drop">${icon('upload', 22)}<div style="margin-top:8px;font-weight:600">Arrastra tus apuntes aquí o haz clic para subirlos</div><div class="small dim">PDF, Word (.docx), fotos de apuntes, capturas, TXT, Markdown · varios a la vez</div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:22px">
      <button class="btn btn-primary" data-a="new">${icon('plus', 15)}Nuevo resumen</button>
      <button class="btn" data-a="new-library">${icon('folder', 15)}Usar documentos de la biblioteca</button>
      <button class="btn" data-a="new-paste">${icon('copy', 15)}Pegar texto</button>
      <button class="btn btn-ghost" data-a="calibrate">${icon('ruler', 15)}${p.calibrated ? 'Perfil de escritura' : 'Calibrar mi escritura'}</button>
    </div>
    <div class="grid3" style="margin-bottom:24px">
      ${[['file', '1. Adjunta tus apuntes', 'Se procesan una vez y se guardan en la biblioteca para reutilizarlos.'], ['ruler', '2. Elige el espacio', 'Páginas, papel, márgenes, columnas y tu letra calibrada.'], ['feather', '3. Genera y ajusta', 'Cada página se valida por separado. Pide cambios en el chat.']].map(([ic, t, d]) => `<div class="card">${icon(ic, 18)}<h3 style="font-size:14px;margin:8px 0 4px">${t}</h3><p class="small muted" style="margin:0">${d}</p></div>`).join('')}
    </div>
    ${list.length ? `<h3 style="font-size:13px;margin-bottom:8px" class="muted">Recientes</h3><div class="list-card">${list.slice(0, 8).map((c) => `<div class="row" data-a="open" data-id="${c.id}">${icon('feather', 15)}<div class="grow"><div class="t">${esc(c.title)}</div><div class="s">${(c.docIds || []).length} documentos · ${fmtRel(c.updatedAt)}</div></div></div>`).join('')}</div>` : ''}
  </div>`;
}

function renderList() {
  const box = el.querySelector('#sum-list');
  if (!box) return;
  const list = convs().all().sort((a, b) => b.updatedAt - a.updatedAt);
  box.innerHTML = `<div class="aside-head"><h2>Resúmenes</h2><button class="icon-btn" data-a="new" title="Nuevo resumen">${icon('plus')}</button><button class="icon-btn" data-a="calibrate" title="Perfil de escritura">${icon('ruler')}</button></div>
    <div class="rows" style="padding:0 6px 10px">${list.map((c) => `<div class="row ${c.id === convId ? 'on' : ''}" data-a="open" data-id="${c.id}"><div class="grow"><div class="t">${esc(c.title)}</div><div class="s">${fmtRel(c.updatedAt)}</div></div><div class="act"><button class="icon-btn" data-a="conv-menu" data-id="${c.id}" title="Más">${icon('more', 15)}</button></div></div>`).join('')}</div>`;
}

function cfgSummary(cfg) {
  const N = physicalPages(cfg);
  const cap = capacityOf(cfg);
  return `${N} ${N === 1 ? 'página' : 'páginas'}${cfg.sided === 'sheets' ? ` (${cfg.pages} hoja${cfg.pages > 1 ? 's' : ''})` : ''} · ${cfg.paper === 'custom' ? `${cfg.customW}×${cfg.customH}` : cfg.paper} · ${cap.cols > 1 ? cap.cols + ' col · ' : ''}≈${Math.round((cap.chars * 0.9) / 6.4)} pal./pág.`;
}

function renderChat() {
  const box = el.querySelector('#sum-chat');
  if (!box) return;
  const c = conv();
  const cfg = cfgOf(c);
  const s = summaryOf(c);
  box.innerHTML = `<div class="sum-chat-head">
      <button class="icon-btn" data-a="toggle-list" title="Lista de resúmenes">${icon('sidebar')}</button>
      <div class="t" title="${esc(c.title)}">${esc(c.title)}</div>
      <button class="icon-btn" data-a="rename" title="Renombrar">${icon('edit', 15)}</button>
      <button class="btn btn-sm" data-a="config" title="Configuración del resumen">${icon('settings', 14)}<span class="hide-sm">${esc(cfgSummary(cfg))}</span></button>
    </div>
    <div class="msgs" id="msgs"></div>
    <div class="composer" id="composer">
      ${s ? `<div class="qchips">${QUICK_ACTIONS.map((q) => `<button class="chip" data-a="qa" data-id="${q.id}" ${running ? 'disabled' : ''}>${esc(q.label)}</button>`).join('')}${registry.enabled('flashcards') ? `<button class="chip accent" data-a="to-cards">${icon('cards', 12)}Crear flashcards</button>` : ''}</div>` : ''}
      <div class="composer-box">
        <div class="attach-list" id="atts"></div>
        <textarea id="ta" rows="2" placeholder="${s ? 'Pide cambios: «la página 2 tiene demasiado texto», «dale más importancia al tema 3»…' : 'Instrucciones opcionales (p. ej. «céntrate en el tema 3»)…'}">${esc(drafts[c.id] ?? c.draft ?? '')}</textarea>
        <div class="composer-row">
          <button class="icon-btn" data-a="attach" title="Adjuntar archivos">${icon('upload')}</button>
          <button class="icon-btn" data-a="pick" title="Desde la biblioteca">${icon('folder')}</button>
          <button class="icon-btn" data-a="paste" title="Pegar texto como documento">${icon('copy')}</button>
          ${s ? `<label class="chip" style="cursor:pointer" title="Enviar también los apuntes originales (más preciso, más consumo)"><input type="checkbox" id="inc-src" ${c.includeSources ? 'checked' : ''} style="width:12px;height:12px"> apuntes</label>` : ''}
          <span class="grow"></span>
          ${running ? `<button class="btn btn-sm btn-danger" data-a="stop">${icon('stop', 13)}Detener</button>` : s ? `<button class="icon-btn" data-a="regen" title="Regenerar desde los apuntes">${icon('refresh', 15)}</button><button class="btn btn-sm btn-primary" data-a="send" title="Enviar (Ctrl+Enter)">${icon('send', 13)}Enviar</button>` : `<button class="btn btn-sm btn-primary" data-a="generate" title="Ctrl+Enter">${icon('feather', 13)}Generar resumen</button>`}
        </div>
      </div>
    </div>`;
  renderAtts(); renderMsgs();
  const ta = box.querySelector('#ta');
  autoGrow(ta);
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
  const msgs = c.messages || [];
  let html = msgs.map((m) => {
    if (m.kind === 'info') return `<div class="msg"><div class="meta">${icon('info', 12)}${esc(m.content)}</div></div>`;
    if (m.role === 'user') return `<div class="msg user"><div class="bubble">${esc(m.content)}</div><div class="meta">${fmtTime(m.at)}</div></div>`;
    if (m.kind === 'summary') {
      return `<div class="msg assistant"><div class="version-card" data-a="show-version" data-v="${m.version}">${icon('feather', 16)}<div class="grow"><b>Versión ${m.version + 1}</b> · ${m.pages} ${m.pages === 1 ? 'página' : 'páginas'}<div class="small muted">${esc(m.stats || '')}</div></div>${icon('right', 15)}</div>
        ${m.content ? `<div class="bubble prose small">${renderMarkdown(m.content)}</div>` : ''}<div class="meta">${fmtTime(m.at)}</div></div>`;
    }
    if (m.kind === 'error') return `<div class="msg assistant err"><div class="bubble" style="border:1px solid;padding:9px 12px;border-radius:12px">${icon('alert', 14)} ${esc(m.content)}${m.partial ? `<details style="margin-top:6px"><summary class="small muted">Texto parcial</summary><div class="small" style="white-space:pre-wrap">${esc(m.partial)}</div></details>` : ''}</div><div class="meta">${m.retry ? `<button class="btn btn-sm" data-a="retry" data-id="${m.id}">${icon('refresh', 12)}Reintentar</button>` : ''}</div></div>`;
    return `<div class="msg assistant"><div class="bubble prose">${renderMarkdown(m.content)}</div><div class="meta">${fmtTime(m.at)}<button class="btn btn-sm btn-ghost" data-a="copy-msg" data-id="${m.id}">${icon('copy', 12)}Copiar</button></div></div>`;
  }).join('');
  if (running && running.convId === c.id) {
    const parsed = running.text ? splitPages(running.text) : null;
    const prog = parsed?.items.length ? `Escribiendo página ${parsed.items.length}${parsed.items[0].of ? ' de ' + parsed.items[0].of : ''}…` : '';
    const isChatText = running.text && !parsed?.items.length && running.kind === 'chat';
    html += `<div class="msg assistant">${isChatText ? `<div class="bubble prose">${renderMarkdown(running.text)}</div>` : ''}<div class="thinking"><span class="spin"></span>${esc(running.status || prog || 'Pensando…')}</div></div>`;
  }
  if (!msgs.length && !running) {
    const st = aiStatus();
    html = `<div class="empty" style="margin:auto">${icon('feather', 26)}<h3>Prepara tu resumen</h3><p>Adjunta apuntes (o arrástralos aquí), revisa la configuración de páginas y pulsa <b>Generar resumen</b>.</p>${!st.ready && st.available !== null ? `<p class="small" style="color:var(--warn)">Claude no está disponible ahora mismo en esta vista.</p>` : ''}${!activeProfile({}).calibrated ? `<button class="btn btn-sm" data-a="calibrate">${icon('ruler', 13)}Calibrar mi escritura (recomendado)</button>` : ''}</div>`;
  }
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  box.innerHTML = html;
  if (atBottom || running) box.scrollTop = box.scrollHeight;
}

// physical page preview
function renderPreview() {
  const box = el.querySelector('#sum-preview');
  if (!box) return;
  const c = conv();
  const cfg = cfgOf(c);
  const s = summaryOf(c);
  let pages, notes = '', live = false, vinfo = null;
  if (running && running.convId === c.id && running.text && running.kind !== 'fix') {
    const base = running.kind === 'chat' ? shownVersion(s)?.v.pages : null;
    const p = mergePages(base, running.text, base?.length);
    if (p) { pages = p.pages; live = true; page = (p.changed.at(-1) || pages.length) - 1; }
  }
  if (!pages) { const sv = shownVersion(s); if (sv) { pages = sv.v.pages; notes = sv.v.notes; vinfo = sv; } }
  if (!pages?.length) {
    const cap = capacityOf(cfg);
    box.innerHTML = `<div class="pv-head"><b>Vista previa</b></div><div class="pv-body">${empty('file', 'Aquí aparecerán tus hojas', `Cada página: ≈${cap.lines} renglones de ≈${cap.charsPerLine} caracteres (${cfg.paper}, ${cap.cols} col., margen de seguridad incluido).`)}</div>`;
    return;
  }
  page = Math.max(0, Math.min(page, pages.length - 1));
  const val = validateAll(pages, { ...cfg });
  const v = val[page];
  const cap = capacityOf(cfg);
  const prof = activeProfile(cfg);
  const versions = s?.versions || [];
  box.innerHTML = `<div class="pv-head">
      <div class="pv-pages">${pages.map((_, i) => `<button class="${i === page ? 'on' : ''} ${val[i].overflow ? 'over' : ''}" data-a="page" data-i="${i}" title="Página ${i + 1}: ${Math.round(val[i].ratio * 100)} %">${i + 1}</button>`).join('')}</div>
      <span class="grow" style="flex:1"></span>
      ${live ? '<span class="chip accent"><span class="spin" style="width:10px;height:10px"></span>Escribiendo…</span>' : `
      ${versions.length > 1 ? `<select class="input" style="width:auto;height:28px;font-size:12.5px" data-a="version" title="Historial de versiones">${versions.map((x, i) => `<option value="${i}" ${vinfo?.i === i ? 'selected' : ''}>v${i + 1}${i === s.current ? ' (actual)' : ''} · ${fmtTime(x.at)} · ${esc(truncate(x.reason || '', 26))}</option>`).join('')}</select>` : ''}
      <button class="icon-btn ${editing ? 'on' : ''}" data-a="edit" title="${editing ? 'Ver hoja' : 'Editar texto de la página'}">${icon(editing ? 'eye' : 'edit')}</button>
      <button class="icon-btn ${s?.fav ? 'on' : ''}" data-a="fav" title="Favorito">${icon('star')}</button>
      <button class="icon-btn" data-a="export" title="Exportar">${icon('download')}</button>`}
    </div>
    <div class="pv-body" id="pv-body">
      ${vinfo && s && vinfo.i !== s.current ? `<div class="banner" style="width:100%;max-width:560px;margin:0">${icon('history', 15)}<span class="grow" style="flex:1">Estás viendo la versión ${vinfo.i + 1}.</span><button class="btn btn-sm" data-a="restore">Restaurar</button><button class="btn btn-sm btn-ghost" data-a="latest">Ver actual</button></div>` : ''}
      <div class="occ">
        <div class="occ-row"><span class="chip ${v.status === 'over' ? 'danger' : v.status === 'tight' ? 'warn' : 'ok'}">${v.status === 'over' ? 'No cabe' : v.status === 'tight' ? 'Justo' : v.status === 'loose' ? 'Holgada' : 'Cabe'}</span>
          <span>Ocupación estimada <b>${Math.round(v.ratio * 100)} %</b> · <b>${v.lines}</b> de <b>${v.budget}</b> renglones</span>
          <span class="dim">${v.words} palabras · ${v.chars} caracteres</span></div>
        <div class="bar ${v.status === 'over' ? 'danger' : v.status === 'tight' ? 'warn' : ''}"><i style="width:${Math.min(100, v.ratio * 100)}%"></i></div>
        ${v.overflow ? `<div class="occ-row" style="color:var(--danger)">${icon('alert', 13)}Sobran ≈ ${v.overBy} renglones en esta página. <button class="btn btn-sm" data-a="fix-page" ${running ? 'disabled' : ''}>Ajustar con Claude</button></div>` : ''}
      </div>
      ${editing ? `<textarea class="input page-edit" id="page-edit" spellcheck="true">${esc(pages[page])}</textarea><div class="small dim" style="max-width:560px;width:100%">Markdown ligero. Los cambios se guardan como una nueva versión “Edición manual”. Reserva espacio para dibujos con: [esquema: descripción | 6 líneas]</div>` : paperHtml(pages[page], cfg, cap, v, page, pages.length)}
      ${live ? '' : `<div class="occ"><div class="occ-row">
        <label class="small muted" for="reserve">Espacio reservado en esta página</label>
        <input class="input" id="reserve" type="number" min="0" max="${cap.lines - 4}" value="${Number(cfg.reserved?.[page]) || 0}" style="width:70px;height:28px"> <span class="small dim">renglones (dibujos, cabecera…)</span>
        <span class="grow" style="flex:1"></span>
        <button class="btn btn-sm btn-ghost" data-a="feedback" title="Corrige la estimación después de copiar la página a mano">${icon('check', 13)}Ya la he copiado</button>
      </div><div class="small dim">Estimación calibrable · perfil “${esc(prof.name)}”${prof.calibrated ? '' : ' (sin calibrar)'} · ${cap.linesPerCol} renglones × ${cap.cols} col. × ${cap.charsPerLine} car. · margen de seguridad ${Math.round((prof.safety ?? 0.1) * 100)} %</div></div>`}
      ${notes ? `<div class="sum-notes"><h4>Notas de Claude</h4><div class="prose small">${renderMarkdown(notes)}</div></div>` : ''}
    </div>`;
}

// reserved drawing space renders as a dashed box N lines tall
const paperMd = (md) => renderMarkdown(md).replace(/\[((?:esquema|dibujo|diagrama|gr[áa]fico|mapa)[^\]|]*)\|\s*(\d+(?:[.,]\d+)?)\s*l[ií]neas?\s*\]/gi, (_, d, n) => `<span class="draw-box" style="height:calc(var(--lh) * ${parseFloat(n.replace(',', '.'))})">${d.trim()}</span>`);

function paperHtml(md, cfg, cap, v, i, n) {
  const box = el.querySelector('#sum-preview');
  const avail = Math.max(260, Math.min(560, (box?.clientWidth || 560) - 40));
  const [W, H] = [cap.W, cap.H];
  const k = avail / W;
  const m = cfg.margins;
  const lh = cap.lineH * k;
  const over = v.overflow ? Math.min(0.5, (v.lines - v.budget) / v.budget) : 0;
  return `<div class="paper" style="max-width:${avail}px;height:${H * k}px;aspect-ratio:${W}/${H}">
    <div class="paper-margin" style="left:${m.left * k}px;right:${m.right * k}px;top:${m.top * k}px;bottom:${m.bottom * k}px"></div>
    <div class="paper-inner" style="left:${m.left * k}px;right:${m.right * k}px;top:${m.top * k}px;bottom:${m.bottom * k}px;--lh:${lh}px;--fs:${Math.max(7, lh * 0.66)}px;--gap:${6 * k}px;column-count:${cap.cols};column-fill:auto">
      <div class="pc">${paperMd(md)}</div>
    </div>
    ${over ? `<div class="paper-over" style="height:${Math.max(10, over * 100)}%"></div>` : ''}
    <div class="paper-tag">${i + 1}/${n}</div>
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

async function runGenerate(extraInstr = '') {
  const c = conv();
  if (!c.docIds?.length) return toast('Adjunta al menos un documento o pega texto.', 'error');
  if (!aiGuard()) return;
  const pg = parsePages(extraInstr);
  if (pg) { patchConv({ config: { ...cfgOf(c), ...pg } }); }
  const cfg = cfgOf(conv());
  const attempts = Number(registry.settings('summarizer').autoFix) || 0;
  addMsg({ role: 'user', content: (extraInstr ? extraInstr + '\n' : '') + `↳ Generar resumen · ${cfgSummary(cfg)}`, kind: 'request', extra: extraInstr });
  if (c.title === 'Nuevo resumen') {
    const d = store.col('docs').get(c.docIds[0]);
    if (d) patchConv({ title: truncate(d.name.replace(/\.[a-z0-9]+$/i, ''), 60) });
  }
  const ctl = new AbortController();
  running = { ctl, convId: c.id, kind: 'generate', text: '', status: 'Preparando apuntes…' };
  refreshLive(true);
  try {
    const { sources, warnings } = await gatherSources(c.docIds, { signal: ctl.signal, maxChars: registry.settings('summarizer').maxSourceChars, onStatus: (t) => { running.status = t; refreshLive(); } });
    if (!sources.length) throw { code: 'nosrc', message: 'No hay texto utilizable en los documentos adjuntos.' };
    sources.forEach((s) => touchDoc(s.id));
    running.status = 'Claude está analizando tus apuntes…';
    refreshLive();
    const convNow = { ...conv(), config: cfg };
    if (extraInstr) convNow.config = { ...cfg, priorities: [cfg.priorities, extraInstr].filter(Boolean).join('. ') };
    const res = await generate({ conv: convNow, sources, signal: ctl.signal, attempts,
      onStatus: (t) => { running.status = t; running.kind = 'fix'; refreshLive(); },
      onText: ({ text }) => { running.text = text; running.status = ''; refreshLive(); } });
    finishVersion(res.pages, res.notes, extraInstr || 'Generado desde los apuntes', [...warnings, res.truncated ? 'La respuesta se cortó por longitud: revisa la última página.' : '', res.mismatch ? `Claude devolvió ${res.pages.length} páginas en lugar de ${physicalPages(cfg)}.` : ''].filter(Boolean));
    xp.event('summary');
  } catch (e) {
    handleError(e, { kind: 'generate', extra: extraInstr });
  } finally { running = null; refreshLive(true); }
}

function finishVersion(pages, notes, reason, warnings = []) {
  const c = conv();
  const cfg = cfgOf(c);
  const vi = saveVersion(pages, notes, reason);
  const val = validateAll(pages, cfg);
  const over = val.filter((x) => x.overflow).length;
  const stats = val.map((x, i) => `p${i + 1}: ${Math.round(x.ratio * 100)} %`).join(' · ') + (over ? ` · ${over} no cabe${over > 1 ? 'n' : ''}` : '');
  addMsg({ role: 'assistant', kind: 'summary', version: vi, pages: pages.length, stats, content: [warnings.map((w) => '- ⚠ ' + w).join('\n'), notes].filter(Boolean).join('\n') });
  mobTab = 'preview';
}

function handleError(e, retry) {
  if (ctlErr(e)) { addMsg({ role: 'assistant', kind: 'info', content: 'Generación cancelada.' }); return; }
  console.warn('summarizer', e?.code, e?.message);
  addMsg({ role: 'assistant', kind: 'error', content: e?.code === 'format' || e?.code === 'nosrc' || e?.code === 'missing_blob' ? e.message : errorText(e), partial: e?.text ? String(e.text).slice(0, 20000) : '', retry: ['upstream_error', 'rate_limited', 'format', 'empty_completion', 'invalid_json', undefined].includes(e?.code) ? retry : null });
}

async function sendChat(text, { forceSources = false, page: pageNo = null, label = null } = {}) {
  const c = conv();
  const s = summaryOf(c);
  if (!s) return runGenerate(text);
  if (!aiGuard()) return;
  const pg = parsePages(text);
  if (pg) { patchConv({ config: { ...cfgOf(c), ...pg } }); addMsg({ role: 'assistant', kind: 'info', content: `Configuración actualizada: ${physicalPages(cfgOf(conv()))} páginas.` }); }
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
      sources = (await gatherSources(c.docIds || [], { signal: ctl.signal, maxChars: registry.settings('summarizer').maxSourceChars, onStatus: (t) => { running.status = t; refreshLive(); } })).sources;
      running.status = '';
    }
    const input = chatInput({ conv: { ...conv(), config: cfg }, summaryPages: cur.pages, sources, history, message: text, page: page + 1 });
    const res = await ask(input, { task: 'main', signal: ctl.signal, cache: false, onText: ({ text: t }) => { running.text = t; refreshLive(); } });
    const targetN = pg ? physicalPages(cfg) : cur.pages.length;
    const m = mergePages(cur.pages, res.text, targetN);
    if (m) {
      let pages = m.pages;
      const attempts = Number(registry.settings('summarizer').autoFix) || 0;
      if (attempts && validateAll(pages, cfg).some((x) => x.overflow)) {
        running.kind = 'fix';
        pages = await fixOverflow(pages, cfg, { attempts, signal: ctl.signal, onStatus: (t) => { running.status = t; refreshLive(); } });
      }
      finishVersion(pages, m.notes, label || text, res.truncated ? ['La respuesta se cortó por longitud.'] : []);
    } else {
      addMsg({ role: 'assistant', kind: 'chat', content: res.text });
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
  let c = conv() || newConv();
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
  const F = [
    { sec: 'Espacio' },
    { id: 'pages', label: 'Número máximo de páginas', type: 'number', min: 1, max: 20, value: cfg.pages },
    { id: 'sided', label: 'Las páginas son…', type: 'select', value: cfg.sided, options: [['faces', 'Caras (una cara = una página)'], ['sheets', 'Hojas por ambas caras (×2)']] },
    { id: 'paper', label: 'Papel', type: 'select', value: cfg.paper, options: [['A4', 'A4 (210×297)'], ['A5', 'A5 (148×210)'], ['Letter', 'Carta'], ['custom', 'Personalizado']] },
    { id: 'customW', label: 'Ancho personalizado (mm)', type: 'number', value: cfg.customW },
    { id: 'customH', label: 'Alto personalizado (mm)', type: 'number', value: cfg.customH },
    { id: 'letterSize', label: 'Tamaño de mi letra', type: 'select', value: cfg.letterSize, options: [['small', 'Pequeña'], ['medium', 'Mediana'], ['large', 'Grande']] },
    { id: 'columns', label: 'Columnas', type: 'select', value: String(cfg.columns), options: [['1', '1'], ['2', '2'], ['3', '3']] },
    { id: 'spacing', label: 'Interlineado', type: 'select', value: String(cfg.spacing), options: [['0.85', 'Compacto'], ['1', 'Normal'], ['1.25', 'Amplio'], ['1.5', 'Muy amplio']] },
    { id: 'mt', label: 'Margen superior (mm)', type: 'number', value: cfg.margins.top },
    { id: 'mb', label: 'Margen inferior (mm)', type: 'number', value: cfg.margins.bottom },
    { id: 'ml', label: 'Margen izquierdo (mm)', type: 'number', value: cfg.margins.left },
    { id: 'mr', label: 'Margen derecho (mm)', type: 'number', value: cfg.margins.right },
    { sec: 'Contenido' },
    { id: 'language', label: 'Idioma', type: 'select', value: cfg.language, options: [['auto', 'Automático'], ['es', 'Castellano'], ['ca', 'Catalán'], ['en', 'Inglés']] },
    { id: 'compression', label: 'Nivel de compresión', type: 'select', value: cfg.compression, options: [['baja', 'Baja'], ['media', 'Media'], ['alta', 'Alta'], ['maxima', 'Máxima']] },
    { id: 'depth', label: 'Profundidad', type: 'select', value: cfg.depth, options: [['esencial', 'Esencial'], ['media', 'Media'], ['detallada', 'Detallada']] },
    { id: 'abbreviations', label: 'Abreviaturas', type: 'select', value: cfg.abbreviations, options: [['no', 'No'], ['moderadas', 'Moderadas'], ['intensas', 'Intensas']] },
    { id: 'subjectId', label: 'Asignatura', type: 'select', value: cfg.subjectId, options: subjectPairs() },
    { id: 'priorities', label: 'Temas prioritarios', type: 'textarea', rows: 2, value: cfg.priorities, placeholder: 'p. ej. Tema 3, ciclo de Krebs…' },
    { id: 'mandatory', label: 'Contenido obligatorio', type: 'textarea', rows: 2, value: cfg.mandatory },
    { id: 'exclude', label: 'Contenido a excluir', type: 'textarea', rows: 2, value: cfg.exclude },
    { id: 'examples', label: 'Incluir ejemplos', type: 'checkbox', value: cfg.include.examples },
    { id: 'formulas', label: 'Incluir fórmulas', type: 'checkbox', value: cfg.include.formulas },
    { id: 'tables', label: 'Incluir tablas', type: 'checkbox', value: cfg.include.tables },
    { id: 'diagrams', label: 'Incluir esquemas para dibujar', type: 'checkbox', value: cfg.include.diagrams },
    { sec: '' },
    { id: 'asDefault', label: 'Usar como configuración predeterminada para nuevos resúmenes', type: 'checkbox', value: false },
  ];
  const fields = F.filter((f) => f.id);
  const read = (w) => {
    const v = readFields(w, fields);
    return {
      ...cfg, pages: Math.max(1, Math.min(20, v.pages || 1)), sided: v.sided, paper: v.paper, customW: v.customW || 210, customH: v.customH || 297,
      letterSize: v.letterSize, columns: Number(v.columns), spacing: Number(v.spacing),
      margins: { top: v.mt ?? 15, bottom: v.mb ?? 15, left: v.ml ?? 15, right: v.mr ?? 12 },
      language: v.language, compression: v.compression, depth: v.depth, abbreviations: v.abbreviations, subjectId: v.subjectId,
      priorities: v.priorities, mandatory: v.mandatory, exclude: v.exclude,
      include: { examples: v.examples, formulas: v.formulas, tables: v.tables, diagrams: v.diagrams }, _default: v.asDefault,
    };
  };
  const capHtml = (cf) => { const cap = capacityOf(cf); return `<b>${physicalPages(cf)}</b> páginas · cada una ≈ <b>${cap.lines}</b> renglones × <b>${cap.charsPerLine}</b> car. ≈ <b>${Math.round((cap.chars * 0.9) / 6.4)}</b> palabras · total ≈ <b>${Math.round((cap.chars * 0.9 * physicalPages(cf)) / 6.4)}</b> palabras`; };
  const { value } = await modal({
    title: 'Configuración del resumen', wide: true,
    body: `<div class="cap-box" id="cfg-cap">${capHtml(cfg)}</div><div class="cfg-grid">${F.map((f) => (f.sec !== undefined ? `<div class="cfg-sec">${f.sec}</div>` : fieldHtml(f))).join('')}</div>
      <p class="small dim">Perfil de escritura: “${esc(activeProfile(cfg).name)}”${activeProfile(cfg).calibrated ? '' : ' (sin calibrar)'} · <a href="#" data-cal>calibrar</a></p>`,
    actions: [{ label: 'Cancelar', value: null }, { label: 'Aplicar', kind: 'primary', value: read }],
    onMount: (w, close) => {
      const upd = () => { w.querySelector('#cfg-cap').innerHTML = capHtml(read(w)); };
      w.addEventListener('input', upd); w.addEventListener('change', upd);
      on(w, 'click', '[data-cal]', (e) => { e.preventDefault(); close(null); openCalibration().then(() => render()); });
    },
  });
  if (!value) return;
  const { _default, ...cf } = value;
  patchConv({ config: cf });
  if (_default) { const { reserved, profileId, subjectId, priorities, mandatory, exclude, ...def } = cf; store.setMeta('sumDefaults', def); toast('Guardado como predeterminado', 'ok'); }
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
      renderAtts(); toast('Texto largo añadido como documento adjunto.', 'ok');
    }
  });
  on(el, 'keydown', '#ta', (e, ta) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); el.querySelector('[data-a=send],[data-a=generate]')?.click(); }
  });
  on(el, 'change', '#inc-src', (e, i) => patchConv({ includeSources: i.checked }));
  on(el, 'input', '#page-edit', debounce((e) => { saveManualEdit(e.target.value); renderOcc(); }, 400));
  on(el, 'change', '#reserve', (e, i) => {
    const cfg = cfgOf(conv());
    const reserved = [...(cfg.reserved || [])];
    reserved[page] = Math.max(0, Number(i.value) || 0);
    patchConv({ config: { ...cfg, reserved } });
    renderPreview();
  });
  on(el, 'change', '[data-a=version]', (e, s) => { viewIdx = Number(s.value); editing = false; renderPreview(); });
  on(el, 'click', '[data-a]', async (e, b) => {
    const a = b.dataset.a;
    if (b.tagName === 'SELECT') return;
    const c = conv();
    switch (a) {
      case 'new': if (busy()) return; newConv(); mobTab = 'chat'; render(); el.querySelector('#ta')?.focus(); break;
      case 'new-library': pickFromLibrary(); break;
      case 'new-paste': pasteText(); break;
      case 'upload-new': case 'attach': pickFiles(); break;
      case 'calibrate': openCalibration().then(() => el.isConnected && render()); break;
      case 'open': if (busy()) return; convId = b.dataset.id; page = 0; viewIdx = null; editing = false; showList = false; store.setMeta('summarizer', { lastConv: convId }); render(); break;
      case 'toggle-list': if (innerWidth > 1100) store.setMeta('summarizer', { hideList: !store.meta('summarizer', {}).hideList }), el.querySelector('#sum').classList.toggle('no-list'); else { showList = !showList; el.querySelector('#sum').classList.toggle('show-list', showList); } break;
      case 'tab': mobTab = b.dataset.t; render(); break;
      case 'pick': pickFromLibrary(); break;
      case 'paste': pasteText(); break;
      case 'detach': patchConv({ docIds: c.docIds.filter((x) => x !== b.dataset.id) }); renderAtts(); break;
      case 'config': configDialog(); break;
      case 'rename': { const t = await promptDialog('Nombre del resumen', { value: c.title }); if (t) { patchConv({ title: t }); const s = summaryOf(conv()); if (s) sums().patch(s.id, { title: t }); render(); } break; }
      case 'conv-menu': popMenu(b, [
        { icon: 'edit', label: 'Renombrar', run: async () => { const cv = convs().get(b.dataset.id); const t = await promptDialog('Nombre', { value: cv.title }); if (t) { convs().patch(cv.id, { title: t }); render(); } } },
        { icon: 'copy', label: 'Duplicar configuración', run: () => { const cv = convs().get(b.dataset.id); newConv({ config: cv.config, docIds: cv.docIds, title: cv.title + ' (copia)' }); render(); } },
        '-',
        { icon: 'trash', label: 'Eliminar', danger: true, run: async () => { if (!(await confirmDialog('Se eliminará la conversación y su resumen (todas las versiones). Los documentos se conservan en la biblioteca.', { danger: true, ok: 'Eliminar' }))) return; const cv = convs().get(b.dataset.id); if (cv.summaryId) sums().remove(cv.summaryId); convs().remove(cv.id); if (convId === cv.id) convId = null; render(); } },
      ]); break;
      case 'generate': { const ta = el.querySelector('#ta'); const t = ta.value.trim(); ta.value = ''; drafts[c.id] = ''; patchConv({ draft: '' }); runGenerate(t); break; }
      case 'regen': if (await confirmDialog('Se generará una versión nueva desde los apuntes (la actual queda en el historial).', { ok: 'Regenerar' })) runGenerate(''); break;
      case 'send': { const ta = el.querySelector('#ta'); const t = ta.value.trim(); if (!t) return ta.focus(); ta.value = ''; drafts[c.id] = ''; patchConv({ draft: '' }); sendChat(t); break; }
      case 'stop': running?.ctl.abort(); break;
      case 'qa': { const q = QUICK_ACTIONS.find((x) => x.id === b.dataset.id); const p = typeof q.prompt === 'function' ? q.prompt(page + 1) : q.prompt; sendChat(p, { forceSources: !!q.sources, label: q.label + (q.id === 'page' ? ` (página ${page + 1})` : '') }); break; }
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
      case 'fix-page': { const pages = currentPages(); if (!pages || !aiGuard()) return; sendChat(`La página ${page + 1} no cabe: compacta su contenido para que quepa sin cambiar las demás.`, { label: `Ajustar página ${page + 1} al espacio` }); break; }
      case 'feedback': {
        const pages = currentPages(); if (!pages) return;
        const v = validateAll(pages, cfgOf(c))[page];
        const actual = await feedbackDialog(v.lines, v.budget);
        if (!actual) return;
        const prof = ensureProfile();
        const next = applyFeedback(prof, { estimatedLines: v.lines, actualLines: actual });
        store.col('profiles').put(next);
        toast('Perfil ajustado. Las próximas estimaciones serán más precisas.', 'ok');
        renderPreview();
        break;
      }
      case 'export': {
        const s = summaryOf(c); const sv = shownVersion(s); if (!sv) return;
        popMenu(b, [
          { icon: 'file', label: 'PDF', run: () => exportPdf(s.title, sv.v, cfgOf(c)).catch((err) => toast('No se pudo crear el PDF: ' + (err.message || err), 'error')) },
          { icon: 'note', label: 'Markdown (.md)', run: () => exportMarkdown(s.title, sv.v) },
          { icon: 'file', label: 'Texto (.txt)', run: () => exportText(s.title, sv.v) },
          '-',
          { icon: 'copy', label: 'Copiar esta página', run: () => copyText(mdToText(sv.v.pages[page])) },
          ...(registry.enabled('notes') ? [{ icon: 'note', label: 'Guardar como nota', run: async () => { await store.load('notes'); const n = store.col('notes').put({ title: s.title, body: sv.v.pages.map((p, i) => `## Página ${i + 1}\n\n${p}`).join('\n\n---\n\n'), tags: ['resumen'], folder: '' }); toast('Nota creada', 'ok', 2500, { label: 'Abrir', run: () => ctx.navigate('notes', { id: n.id }) }); } }] : []),
        ]);
        break;
      }
      case 'to-cards': { const s = summaryOf(c); ctx.navigate('flashcards', { action: 'generate', summaryId: s.id }); break; }
    }
  });
  // drag & drop files anywhere in the module
  let dragDepth = 0;
  el.addEventListener('dragenter', (e) => { if (!e.dataTransfer?.types?.includes('Files')) return; dragDepth++; if (!el.querySelector('.drop-hint')) { const d = document.createElement('div'); d.className = 'drop-hint'; d.textContent = 'Suelta para adjuntar a este resumen'; el.style.position = 'relative'; el.append(d); } });
  el.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) el.querySelector('.drop-hint')?.remove(); });
  el.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
  el.addEventListener('drop', (e) => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); dragDepth = 0; el.querySelector('.drop-hint')?.remove(); attachFiles(e.dataTransfer.files); });
}

function renderOcc() {
  // light update of the occupancy indicators while editing
  const box = el.querySelector('#sum-preview .occ');
  if (!box) return;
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
    await store.load(['docs', 'profiles', 'convs', 'summaries']);
    ensureProfile();
    const meta = store.meta('summarizer', {});
    convId = convId && convs().get(convId) ? convId : (meta.lastConv && convs().get(meta.lastConv) ? meta.lastConv : null);
    wire();
    this.onParams(c.params || {});
    offs = [bus.on('ai:status', () => !running && el.isConnected && render())];
    const ro = new ResizeObserver(debounce(() => !editing && el.isConnected && el.querySelector('.paper') && renderPreview(), 150));
    ro.observe(el); offs.push(() => ro.disconnect());
  },
  onParams(p) {
    if (p.action === 'new') { newConv(); mobTab = 'chat'; }
    else if (p.conv && convs().get(p.conv)) { convId = p.conv; viewIdx = null; page = 0; }
    else if (p.docIds) { newConv({ docIds: p.docIds, ...(p.pages ? { config: { ...cfgOf(null), pages: Number(p.pages) } } : {}) }); }
    render();
    if (p.action === 'calibrate') openCalibration().then(() => el.isConnected && render());
  },
  unmount() { offs.forEach((f) => f()); offs = []; },
};
