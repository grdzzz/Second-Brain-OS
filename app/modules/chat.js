// Chat with Claude, choosing model and effort at any time (per message).
// Runs on the viewer's own Claude account via the `sample` capability. Each
// reply records which model actually answered (the platform may fall back to a
// tier when a named model is not available on the viewer's plan).
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { on, toast, popMenu, confirmDialog, promptDialog, copyText } from '../core/ui.js';
import { esc, uid, fmtRel, fmtTime, truncate, debounce } from '../core/util.js';
import { renderMarkdown } from '../core/markdown.js';
import { ask, errorText, status as aiStatus, SAFETY, wrapDocs, bytesOf } from '../core/ai.js';
import { docText, compressImage } from '../core/docs.js';
import { SPECIALISTS, specialist } from '../shell/apps.js';
import { appTile, claudeMark } from '../shell/appicons.js';
import { toolsFor, snapshot } from '../core/os-tools.js';
import { academicRule } from '../core/studylang.js';
import { renderRich, hasVisual, wireVisual, ensureVisualCss, VISUAL_GUIDE } from '../core/visual.js';

export const MODELS = [
  { v: 'tier:default', label: 'Automático · equilibrado' },
  { v: 'tier:quick', label: 'Automático · rápido' },
  { v: 'tier:complex', label: 'Automático · el más capaz' },
  { v: 'tier:inherit', label: 'El modelo de mi chat de Claude', inherit: true },
  { v: 'claude-opus-5-5', label: 'Claude Opus 5.5', tier: 'complex' },
  { v: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', tier: 'default' },
  { v: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', tier: 'quick' },
  { v: 'claude-fable-5-2', label: 'Claude Fable 5.2', tier: 'complex' },
];
export const EFFORTS = [['', 'Esfuerzo automático'], ['low', 'Esfuerzo bajo'], ['medium', 'Esfuerzo medio'], ['high', 'Esfuerzo alto']];
const modelLabel = (v) => MODELS.find((m) => m.v === v)?.label || v;
const TIER_NAME = { quick: 'rápido', default: 'equilibrado', complex: 'el más capaz' };

const chats = () => store.col('chats');
let el, ctx;
const st = { id: null, running: null, images: [], showList: false };
const prefs = () => store.meta('chatUI', { model: 'tier:default', effort: '' });

function available() {
  const tiers = aiStatus().modelTiers;
  return MODELS.filter((m) => !m.inherit || tiers?.includes('inherit'));
}
function optsFor(model, effort) {
  const o = {};
  if (model.startsWith('tier:')) o.tier = model.slice(5);
  else { o.model = model; o.tier = MODELS.find((m) => m.v === model)?.tier || 'default'; }
  if (effort) o.effort = effort;
  return o;
}
function answeredBy(m) {
  if (!m.model) return '';
  const asked = modelLabel(m.model);
  const eff = m.effort ? ' · ' + EFFORTS.find((e) => e[0] === m.effort)[1].toLowerCase() : '';
  if (!m.model.startsWith('tier:') && m.modelApplied !== m.model) return `${asked} no estaba disponible · respondió el nivel ${TIER_NAME[m.tierApplied] || m.tierApplied || '?'}${eff}`;
  if (m.model.startsWith('tier:') && m.tierApplied && m.model !== 'tier:inherit' && m.tierApplied !== m.model.slice(5)) return `${asked} → respondió el nivel ${TIER_NAME[m.tierApplied]}${eff}`;
  return asked + eff;
}

function listHtml() {
  const list = chats().all().sort((a, b) => b.updatedAt - a.updatedAt);
  return `<div class="aside-head"><h2>Chats</h2><button class="icon-btn" data-c="new" title="Nuevo chat">${icon('plus')}</button><button class="icon-btn mobile-only" data-c="list">${icon('x')}</button></div>
    <div class="rows" style="padding:0 6px 10px">${list.map((c) => `<div class="row ${c.id === st.id ? 'on' : ''}" data-open="${c.id}"><div class="grow"><div class="t">${esc(c.title)}</div><div class="s"><span style="color:${specialist(c.profile).color}">●</span> ${esc(specialist(c.profile).name)} · ${fmtRel(c.updatedAt)}</div></div><div class="act"><button class="icon-btn" data-del="${c.id}" title="Eliminar">${icon('trash', 14)}</button></div></div>`).join('') || '<div class="dim small" style="padding:8px">Sin chats todavía</div>'}</div>`;
}

function msgsHtml(c) {
  const msgs = c?.messages || [];
  let html = msgs.map((m) => m.role === 'user'
    ? `<div class="msg user"><div class="bubble">${esc(m.content)}${m.images ? `<div class="small" style="opacity:.7;margin-top:4px">${icon('image', 12)} ${m.images} imagen${m.images > 1 ? 'es' : ''}</div>` : ''}</div><div class="meta">${fmtTime(m.at)}</div></div>`
    : `<div class="msg assistant ${m.error ? 'err' : ''}"><span class="ch-av" aria-hidden="true">${claudeMark(15)}</span><div class="bubble ${m.error ? '' : 'prose'}" ${m.error ? 'style="border:1px solid;padding:9px 12px;border-radius:12px"' : ''}>${m.error ? esc(m.content) : hasVisual(m.content) ? `<div class="vx vx-inline">${renderRich(m.content)}</div>` : renderMarkdown(m.content)}</div><div class="meta">${m.error ? `<button class="btn btn-sm" data-c="retry">${icon('refresh', 12)}Reintentar</button>` : `<span>${esc(answeredBy(m))}</span><button class="btn btn-sm btn-ghost" data-copy="${m.id}">${icon('copy', 12)}Copiar</button>${registry.enabled('notes') ? `<button class="btn btn-sm btn-ghost" data-note="${m.id}">${icon('note', 12)}A nota</button>` : ''}`}${m.truncated ? '<span class="chip warn">cortada por longitud</span>' : ''}</div></div>`).join('');
  if (st.running && st.running.id === c?.id) html += `<div class="msg assistant"><span class="ch-av" aria-hidden="true">${claudeMark(15)}</span>${st.running.text ? `<div class="bubble prose">${hasVisual(st.running.text) ? `<div class="vx vx-inline">${renderRich(st.running.text)}</div>` : renderMarkdown(st.running.text)}</div>` : ''}<div class="thinking"><span class="spin"></span>${esc(st.running.status || (st.running.text ? 'Escribiendo…' : `Pensando con ${modelLabel(st.running.model)}…`))}</div></div>`;
  if (!msgs.length && !st.running) { const sp = specialist(c?.profile || st.profile); const tools = aiStatus().tools; html = `<div class="empty" style="margin:auto">${appTile(sp.id === 'so' ? 'chat' : 'chat:' + sp.icon, { color: sp.color, css: '--icon:64px;margin-bottom:8px' })}<h3>${esc(sp.name)}</h3><p>${esc(sp.instructions.split('.')[0])}.</p><p class="small dim">${tools ? 'Puede consultar y modificar tus datos con herramientas controladas (te pide confirmación para mover o borrar).' : 'En esta vista Claude no puede usar herramientas: recibirá un resumen de tu agenda para no inventar datos.'} Modelo y esfuerzo se eligen abajo.</p></div>`; }
  return html;
}

function render() {
  const c = chats().get(st.id);
  const model = c?.model || prefs().model;
  const effort = c?.effort ?? prefs().effort;
  const ai = aiStatus();
  const docs = (c?.docIds || []).map((id) => store.col('docs').get(id)).filter(Boolean);
  const draft = el.querySelector('#ch-ta')?.value ?? c?.draft ?? '';
  el.innerHTML = `<div class="split ${st.showList ? 'show-aside' : ''}"><aside>${listHtml()}</aside>
    <section class="chat-wrap"><div class="sum-chat-head"><button class="icon-btn" data-c="list" title="Chats">${icon('sidebar')}</button><div class="t">${esc(c?.title || 'Nuevo chat')}</div>
      <select class="input" id="ch-profile" title="Chat especializado" style="width:auto;height:28px;font-size:12.5px">${SPECIALISTS.map((s) => `<option value="${s.id}" ${s.id === (c?.profile || st.profile || 'so') ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
      ${c ? `<button class="btn btn-sm btn-ghost" data-c="system" title="Instrucciones para este chat">${icon('settings', 13)}<span class="hide-sm">Instrucciones${c.system ? ' ✓' : ''}</span></button><button class="icon-btn" data-c="rename" title="Renombrar">${icon('edit', 15)}</button>` : ''}</div>
      ${!ai.ready && ai.available !== null ? `<div class="banner warn" style="margin:10px 12px 0">${icon('alert', 15)}<span>${esc(ai.disabled ? errorText({ code: ai.disabled }) : 'Claude no está disponible en esta vista. Abre la app dentro de claude.ai.')}</span></div>` : ''}
      <div class="msgs" id="ch-msgs">${msgsHtml(c)}</div>
      <div class="composer"><div class="composer-box">
        <div class="attach-list" ${docs.length || st.images.length ? '' : 'hidden'}>${docs.map((d) => `<span class="att">${icon('file', 13)}<span>${esc(d.name)}</span><button class="icon-btn" data-detach="${d.id}" aria-label="Quitar">${icon('x', 12)}</button></span>`).join('')}${st.images.map((im, i) => `<span class="att">${icon('image', 13)}<span>${esc(im.name)}</span><button class="icon-btn" data-unimg="${i}" aria-label="Quitar">${icon('x', 12)}</button></span>`).join('')}</div>
        <textarea id="ch-ta" rows="2" placeholder="Escribe a Claude… (Enter para enviar, Mayús+Enter para salto de línea)">${esc(draft)}</textarea>
        <div class="composer-row">
          ${registry.enabled('library') ? `<button class="icon-btn" data-c="attach" title="Adjuntar documento de la biblioteca">${icon('folder')}</button>` : ''}
          ${ai.images ? `<button class="icon-btn" data-c="image" title="Adjuntar imagen">${icon('image')}</button>` : ''}
          <select class="input" id="ch-model" title="Modelo" style="width:auto;height:28px;font-size:12.5px;max-width:190px">${available().map((m) => `<option value="${m.v}" ${m.v === model ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select>
          <select class="input" id="ch-effort" title="Esfuerzo (cuánto piensa antes de responder)" style="width:auto;height:28px;font-size:12.5px">${EFFORTS.map(([v, l]) => `<option value="${v}" ${v === effort ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <span class="grow"></span>
          ${st.running && st.running.id === c?.id ? `<button class="btn btn-sm btn-danger" data-c="stop">${icon('stop', 13)}Detener</button>` : `<button class="btn btn-sm btn-primary" data-c="send">${icon('send', 13)}Enviar</button>`}
        </div></div></div>
    </section></div>`;
  const m = el.querySelector('#ch-msgs'); if (m) m.scrollTop = m.scrollHeight;
}

function ensureChat() {
  let c = chats().get(st.id);
  if (!c) { c = chats().put({ title: 'Nuevo chat', messages: [], model: prefs().model, effort: prefs().effort, system: '', docIds: [], profile: el.querySelector('#ch-profile')?.value || st.profile || 'so' }); st.id = c.id; store.setMeta('chatUI', { last: c.id }); }
  return c;
}

async function send(text) {
  if (!aiStatus().ready) return toast('Claude no está disponible en esta vista.', 'error');
  const c0 = ensureChat();
  const model = el.querySelector('#ch-model')?.value || c0.model || 'tier:default';
  const effort = el.querySelector('#ch-effort')?.value ?? '';
  const images = st.images.map((x) => x.blob);
  st.images = [];
  let messages = [...(c0.messages || []).filter((m) => !m.error), { id: uid('m'), role: 'user', content: text, at: Date.now(), images: images.length || undefined }];
  const title = c0.messages?.length ? c0.title : truncate(text.replace(/\s+/g, ' '), 50);
  chats().patch(c0.id, { messages, model, effort, title, draft: '' });
  const ctl = new AbortController();
  st.running = { id: c0.id, ctl, text: '', model };
  render();
  try {
    const docs = [];
    let budget = 80000;
    for (const id of c0.docIds || []) { const d = store.col('docs').get(id); if (!d || budget <= 0) continue; const t = (await docText(id)).slice(0, budget); budget -= t.length; docs.push({ id, name: d.name, text: t }); }
    const sp = specialist(c0.profile);
    const canTools = !!aiStatus().tools && sp.tools !== undefined;
    const ctxData = !canTools && ['so', 'calendario', 'estudios', 'avisos'].includes(sp.id) ? await snapshot().catch(() => '') : '';
    const head = `Eres Claude, dentro de «Second Brain OS», el sistema operativo personal de un estudiante. Chat especializado: ${sp.name}. ${sp.instructions}\nResponde en Markdown, con claridad; la conversación, en su idioma.\n${academicRule()}${sp.id === 'estudios' ? `\nCuando expliques un tema o resumas apuntes, hazlo VISUAL (estilo infografía): poco texto y bloques que se entiendan de un vistazo.\n${VISUAL_GUIDE}` : ''} Hoy es ${new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.${canTools ? '\nTienes herramientas para leer y modificar sus datos: úsalas en lugar de suponer. Para cambiar o borrar algo, el sistema le pedirá confirmación.' : ctxData ? `\nDATOS ACTUALES (no tienes herramientas en esta vista; no inventes nada fuera de esto):\n${ctxData}` : ''}${c0.system ? `\nInstrucciones del estudiante para este chat: ${c0.system}` : ''}${docs.length ? `\n${SAFETY}\nDOCUMENTOS ADJUNTOS:\n${wrapDocs(docs)}` : ''}`;
    // history: newest turns first until ~180 KB, oldest dropped (never the head)
    const hist = [];
    let size = bytesOf(head);
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      const content = m.content.slice(0, 20000) + (m.images && i !== messages.length - 1 ? '\n[El estudiante adjuntó imágenes en este mensaje]' : '');
      size += bytesOf(content);
      if (size > 180000 && hist.length) break;
      hist.unshift({ role: m.role, content });
    }
    const turns = [{ role: 'user', content: head }, { role: 'assistant', content: 'De acuerdo.' }, ...hist];
    const tools = canTools ? toolsFor(sp.tools, (name) => { st.running.status = 'Usando ' + name.replace(/_/g, ' ') + '…'; const b = el.querySelector('#ch-msgs .thinking'); if (b) b.lastChild.textContent = st.running.status; }, messages.filter((m) => m.role === 'user').slice(-2).map((m) => m.content).join('\n'), aiStatus().tools?.maxCount) : undefined;
    const res = await ask(turns, { ...optsFor(model, effort), cache: false, signal: ctl.signal, tools, images: images.length ? images : undefined, onText: ({ text: t }) => { st.running.text = t; if (el.isConnected && st.id === c0.id) { const b = el.querySelector('#ch-msgs'); if (b) { b.innerHTML = msgsHtml(chats().get(c0.id)); b.scrollTop = b.scrollHeight; } } } });
    messages = [...messages, { id: uid('m'), role: 'assistant', content: res.text, at: Date.now(), model, effort, modelApplied: res.modelApplied || null, tierApplied: res.modelTierApplied || null, truncated: res.truncated || undefined }];
  } catch (e) {
    if (e?.text) messages = [...messages, { id: uid('m'), role: 'assistant', content: e.text + '\n\n*(interrumpido)*', at: Date.now(), model, effort }];
    if (e?.code !== 'cancelled') messages = [...messages, { id: uid('m'), role: 'assistant', content: errorText(e), error: true, at: Date.now() }];
  }
  while (messages.length > 4 && JSON.stringify(messages).length > 200000) messages.shift();
  chats().patch(c0.id, { messages: messages.slice(-120) });
  st.running = null;
  if (el.isConnected) render();
}

function wire() {
  const saveDraft = debounce((id, v) => { if (chats().get(id)) chats().patch(id, { draft: v }); }, 800);
  on(el, 'input', '#ch-ta', (e, t) => { if (st.id) saveDraft(st.id, t.value); });
  on(el, 'keydown', '#ch-ta', (e, t) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); el.querySelector('[data-c=send]')?.click(); } });
  on(el, 'change', '#ch-profile', (e, s) => { st.profile = s.value; const c = chats().get(st.id); if (c && !c.messages?.length) chats().patch(c.id, { profile: s.value }); else if (c) { st.id = null; } render(); });
  on(el, 'change', '#ch-model,#ch-effort', () => {
    const model = el.querySelector('#ch-model').value, effort = el.querySelector('#ch-effort').value;
    store.setMeta('chatUI', { model, effort });
    if (chats().get(st.id)) chats().patch(st.id, { model, effort });
  });
  on(el, 'click', '[data-open]', (e, r) => { if (e.target.closest('[data-del]')) return; st.id = r.dataset.open; st.showList = false; store.setMeta('chatUI', { last: st.id }); render(); });
  on(el, 'click', '[data-del]', async (e, b) => { if (await confirmDialog('¿Eliminar este chat?', { danger: true, ok: 'Eliminar' })) { chats().remove(b.dataset.del); if (st.id === b.dataset.del) st.id = null; render(); } });
  on(el, 'click', '[data-copy]', (e, b) => copyText(chats().get(st.id).messages.find((m) => m.id === b.dataset.copy).content));
  on(el, 'click', '[data-note]', async (e, b) => { const m = chats().get(st.id).messages.find((x) => x.id === b.dataset.note); await store.load('notes'); const n = store.col('notes').put({ title: truncate(chats().get(st.id).title, 60), body: m.content, tags: ['chat'], folder: '' }); toast('Guardado en Notas', 'ok', 2500, { label: 'Abrir', run: () => ctx.navigate('notes', { id: n.id }) }); });
  on(el, 'click', '[data-detach]', (e, b) => { const c = chats().get(st.id); chats().patch(c.id, { docIds: c.docIds.filter((x) => x !== b.dataset.detach) }); render(); });
  on(el, 'click', '[data-unimg]', (e, b) => { st.images.splice(+b.dataset.unimg, 1); render(); });
  on(el, 'click', '[data-c]', async (e, b) => {
    const a = b.dataset.c;
    if (a === 'new') { if (st.running) return toast('Espera a que termine la respuesta o pulsa Detener.'); st.id = null; st.showList = false; render(); el.querySelector('#ch-ta')?.focus(); }
    if (a === 'list') { st.showList = !st.showList; el.querySelector('.split').classList.toggle('show-aside', st.showList); }
    if (a === 'send') { if (st.running) return; const ta = el.querySelector('#ch-ta'); const t = ta.value.trim(); if (!t) return ta.focus(); ta.value = ''; send(t); }
    if (a === 'stop') st.running?.ctl.abort();
    if (a === 'retry') { const c = chats().get(st.id); const last = [...c.messages].reverse().find((m) => m.role === 'user'); if (last) { chats().patch(c.id, { messages: c.messages.filter((m) => !m.error && m !== last) }); send(last.content); } }
    if (a === 'rename') { const c = chats().get(st.id); const t = await promptDialog('Nombre del chat', { value: c.title }); if (t) { chats().patch(c.id, { title: t }); render(); } }
    if (a === 'system') { const c = chats().get(st.id); const t = await promptDialog('Instrucciones para este chat', { value: c.system || '', multiline: true, placeholder: 'p. ej. «Respóndeme siempre en catalán y con ejemplos de SMR»' }); if (t != null) { chats().patch(c.id, { system: t }); render(); } }
    if (a === 'image') {
      const i = Object.assign(document.createElement('input'), { type: 'file', accept: (aiStatus().images?.mediaTypes || ['image/*']).join(','), multiple: true });
      i.onchange = async () => { for (const f of [...i.files].slice(0, aiStatus().images?.maxCount || 5)) { const { blob } = await compressImage(f, 1600, 0.85); st.images.push({ name: f.name, blob }); } render(); };
      i.click();
    }
    if (a === 'attach') {
      await store.load('docs');
      const docs = store.col('docs').all().filter((d) => d.status === 'ready').sort((x, y) => (y.lastUsedAt || 0) - (x.lastUsedAt || 0));
      if (!docs.length) return toast('No hay documentos listos en la biblioteca.');
      popMenu(b, docs.slice(0, 30).map((d) => ({ icon: 'file', label: truncate(d.name, 40), run: () => { const c = ensureChat(); chats().patch(c.id, { docIds: [...new Set([...(c.docIds || []), d.id])] }); render(); } })));
    }
  });
}

export default {
  async mount(root, c) {
    el = root; ctx = c;
    ensureVisualCss(); wireVisual(root);
    await store.load('docs');
    if (!chats().get(st.id)) st.id = store.meta('chatUI', {}).last && chats().get(store.meta('chatUI', {}).last) ? store.meta('chatUI', {}).last : null;
    wire(); this.onParams(c.params || {});
  },
  onParams(p) {
    if (p.id && chats().get(p.id)) st.id = p.id;
    if (p.profile) st.profile = p.profile;
    if (p.action === 'new') st.id = null;
    render();
    if (p.text && !st.running) send(String(p.text));
  },
};
