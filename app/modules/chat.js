// Chat with Claude, choosing model and effort at any time (per message).
// Runs on the viewer's own Claude account via the `sample` capability. Each
// reply records which model actually answered (the platform may fall back to a
// tier when a named model is not available on the viewer's plan).
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { on, toast, popMenu, confirmDialog, promptDialog, copyText } from '../core/ui.js';
import { esc, uid, fmtTime, fmtDate, startOfDay, truncate, debounce, norm, dateGroups } from '../core/util.js';
import { renderMarkdown } from '../core/markdown.js';
import { ask, errorText, status as aiStatus, SAFETY, wrapDocs, bytesOf } from '../core/ai.js';
import { docText, compressImage } from '../core/docs.js';
import { SPECIALISTS, specialist } from '../shell/apps.js';
import { claudeMark } from '../shell/appicons.js';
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
const st = { id: null, running: null, images: [], showList: false, q: '' };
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

// Starter prompts for a new chat, per specialist (clicking one sends it: an explicit user action)
const SUGGEST = {
  so: ['¿Qué tengo hoy y mañana?', 'Organízame la semana', '¿Qué entregas tengo pronto?', 'Resume mis avisos'],
  calendario: ['Planifica mi semana con descansos', '¿Tengo algún conflicto esta semana?', 'Busca un hueco de 1 h para estudiar mañana'],
  estudios: ['Explícame el subnetting con un ejemplo', 'Prepárame para mi próximo examen', 'Hazme un test de 5 preguntas del tema'],
  chuletas: ['Hazme una chuleta de 1 cara de mis últimos apuntes', 'Hazme un resumen visual del tema'],
  ideas: ['Ayúdame a ordenar estas ideas', 'Dame 5 ideas de proyecto para clase'],
  ingles: ["Let's practise: ask me 3 questions", 'Corrígeme este texto en inglés', 'Explícame el present perfect'],
  finanzas: ['¿Cuánto he gastado este mes?', '¿En qué gasto más?'],
  avisos: ['¿Qué es lo más urgente?', 'Resume mis avisos de esta semana'],
};
const BLURB = {
  so: 'Pregunta por tu agenda, tareas, exámenes o lo que necesites: mira tus datos reales.',
  calendario: 'Organiza tu agenda con tus eventos, exámenes y tareas reales.',
  estudios: 'Te explica los temas de forma visual y te prepara para los exámenes.',
  chuletas: 'Te ayuda a crear chuletas y resúmenes a partir de tus apuntes.',
  ideas: 'Lluvia de ideas: desarrolla, ordena y prioriza.',
  ingles: 'Practica inglés: conversación, correcciones y ejercicios.',
  finanzas: 'Tus gastos e ingresos, con los movimientos que tienes apuntados.',
  avisos: 'Tus avisos y entregas, ordenados por urgencia.',
};
const visibleChats = () => chats().all().filter((c) => c.messages?.length || c.id === st.id).sort((a, b) => b.updatedAt - a.updatedAt);
const lastText = (c) => { const m = [...(c.messages || [])].reverse().find((x) => !x.error); return m ? m.content.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/[#*_>`|{}]/g, '').replace(/\s+/g, ' ').trim() : ''; };
const when = (t) => (t >= startOfDay() ? fmtTime(t) : fmtDate(t));
const spIcon = (sp, n = 13) => `<span class="ch-sp-ic" style="--c:${sp.color}">${sp.id === 'so' ? claudeMark(n) : icon(sp.icon, n)}</span>`;
function rowsHtml() {
  const q = norm(st.q.trim());
  const list = visibleChats().filter((c) => !q || norm(c.title).includes(q) || norm(lastText(c)).includes(q));
  if (!list.length) return `<div class="ch-none">${q ? 'Ningún chat coincide.' : 'Aquí aparecerán tus chats.'}</div>`;
  return dateGroups(list).map((g) => `<div class="ch-grp">${esc(g.label)}</div>${g.items.map((c) => { const sp = specialist(c.profile); return `<div class="row ch-row ${c.id === st.id ? 'on' : ''}" data-open="${c.id}">${spIcon(sp)}<div class="grow"><div class="t">${esc(c.title)}</div><div class="s">${esc(truncate(lastText(c) || sp.name, 70))}</div></div><span class="ch-when">${esc(when(c.updatedAt))}</span><div class="act"><button class="icon-btn" data-del="${c.id}" title="Eliminar">${icon('trash', 14)}</button></div></div>`; }).join('')}`).join('');
}
function listHtml() {
  return `<div class="aside-head"><h2>Chats</h2><button class="icon-btn mobile-only" data-c="list">${icon('x')}</button></div>
    <div class="ch-side-top"><button class="btn btn-primary ch-newbtn" data-c="new">${icon('plus', 15)}Nuevo chat</button>
      <label class="ch-search">${icon('search', 14)}<input id="ch-q" type="search" placeholder="Buscar en tus chats" value="${esc(st.q)}" aria-label="Buscar en tus chats"></label></div>
    <div class="rows ch-rows">${rowsHtml()}</div>`;
}
function welcomeHtml() {
  const sp = specialist(st.profile || 'so'); const tools = aiStatus().tools;
  const name = (store.meta('settings', {}).name || '').trim().split(/\s+/)[0];
  const recent = visibleChats().filter((c) => c.id !== st.id).slice(0, 3);
  return `<div class="ch-hello">
    <div class="ch-hello-mark">${claudeMark(30)}</div>
    <h2>¿En qué te ayudo${name ? ', ' + esc(name) : ''}?</h2>
    <div class="ch-sp-row" role="radiogroup" aria-label="Tipo de chat">${SPECIALISTS.map((x) => `<button class="ch-sp ${x.id === sp.id ? 'on' : ''}" data-sp="${x.id}" role="radio" aria-checked="${x.id === sp.id}" style="--c:${x.color}">${spIcon(x, 12)}${esc(x.name)}</button>`).join('')}</div>
    <p class="ch-hello-sub">${esc(BLURB[sp.id] || sp.instructions.split('.')[0] + '.')}</p>
    <div class="ch-sugg">${(SUGGEST[sp.id] || SUGGEST.so).map((t) => `<button class="ch-sugg-b" data-sugg="${esc(t)}"><span>${esc(t)}</span>${icon('right', 13)}</button>`).join('')}</div>
    ${recent.length ? `<div class="ch-recent"><div class="ch-grp">Seguir con…</div><div class="ch-recent-g">${recent.map((c) => `<button class="ch-rc" data-open="${c.id}">${spIcon(specialist(c.profile))}<span class="t">${esc(c.title)}</span><span class="s">${esc(when(c.updatedAt))}</span></button>`).join('')}</div></div>` : ''}
    <p class="ch-hello-note">${tools ? 'Puede consultar y cambiar tus datos con herramientas controladas: te pide confirmación antes de mover o borrar.' : 'En esta vista Claude no usa herramientas: recibe un resumen de tu agenda para no inventar datos.'}</p>
  </div>`;
}

function msgsHtml(c) {
  const msgs = c?.messages || [];
  let html = msgs.map((m) => m.role === 'user'
    ? `<div class="msg user"><div class="bubble">${esc(m.content)}${m.images ? `<div class="small" style="opacity:.7;margin-top:4px">${icon('image', 12)} ${m.images} imagen${m.images > 1 ? 'es' : ''}</div>` : ''}</div><div class="meta">${fmtTime(m.at)}</div></div>`
    : `<div class="msg assistant ${m.error ? 'err' : ''}"><span class="ch-av" aria-hidden="true">${claudeMark(15)}</span><div class="bubble ${m.error ? '' : 'prose'}" ${m.error ? 'style="border:1px solid;padding:9px 12px;border-radius:12px"' : ''}>${m.error ? esc(m.content) : hasVisual(m.content) ? `<div class="vx vx-inline">${renderRich(m.content)}</div>` : renderMarkdown(m.content)}</div><div class="meta">${m.error ? `<button class="btn btn-sm" data-c="retry">${icon('refresh', 12)}Reintentar</button>` : `<span>${esc(answeredBy(m))}</span><button class="btn btn-sm btn-ghost" data-copy="${m.id}">${icon('copy', 12)}Copiar</button>${registry.enabled('notes') ? `<button class="btn btn-sm btn-ghost" data-note="${m.id}">${icon('note', 12)}A nota</button>` : ''}`}${m.truncated ? '<span class="chip warn">cortada por longitud</span>' : ''}</div></div>`).join('');
  if (st.running && st.running.id === c?.id) html += `<div class="msg assistant"><span class="ch-av" aria-hidden="true">${claudeMark(15)}</span>${st.running.text ? `<div class="bubble prose">${hasVisual(st.running.text) ? `<div class="vx vx-inline">${renderRich(st.running.text)}</div>` : renderMarkdown(st.running.text)}</div>` : ''}<div class="thinking"><span class="spin"></span>${esc(st.running.status || (st.running.text ? 'Escribiendo…' : `Pensando con ${modelLabel(st.running.model)}…`))}</div></div>`;
  if (!msgs.length && !st.running) html = welcomeHtml();
  return html;
}

function render() {
  const c = chats().get(st.id);
  const model = c?.model || prefs().model;
  const effort = c?.effort ?? prefs().effort;
  const ai = aiStatus();
  const docs = (c?.docIds || []).map((id) => store.col('docs').get(id)).filter(Boolean);
  const draft = el.querySelector('#ch-ta')?.value ?? c?.draft ?? '';
  const sp = specialist(c?.profile || st.profile || 'so');
  el.innerHTML = `<div class="split ${st.showList ? 'show-aside' : ''}"><aside>${listHtml()}</aside>
    <section class="chat-wrap"><div class="sum-chat-head ch-head"><button class="icon-btn" data-c="list" title="Mostrar u ocultar la lista de chats">${icon('sidebar')}</button>${spIcon(sp, 13)}<div class="t">${esc(c?.messages?.length ? c.title : 'Nuevo chat')}</div>
      ${c?.messages?.length ? `<select class="input ch-sel" id="ch-profile" title="Tipo de chat (cambiarlo empieza un chat nuevo)">${SPECIALISTS.map((s) => `<option value="${s.id}" ${s.id === sp.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>` : ''}
      ${c ? `<button class="icon-btn" data-c="system" title="Instrucciones para este chat${c.system ? ' (activas)' : ''}">${icon('settings', 15)}${c.system ? '<i class="ch-dot"></i>' : ''}</button><button class="icon-btn" data-c="rename" title="Renombrar">${icon('edit', 15)}</button>` : ''}<button class="icon-btn" data-c="new" title="Nuevo chat (empieza de cero)">${icon('plus', 16)}</button></div>
      ${!ai.ready && ai.available !== null ? `<div class="banner warn" style="margin:10px 12px 0">${icon('alert', 15)}<span>${esc(ai.disabled ? errorText({ code: ai.disabled }) : 'Claude no está disponible en esta vista. Abre la app dentro de claude.ai.')}</span></div>` : ''}
      <div class="msgs" id="ch-msgs">${msgsHtml(c)}</div>
      <div class="composer"><div class="composer-box">
        <div class="attach-list" ${docs.length || st.images.length ? '' : 'hidden'}>${docs.map((d) => `<span class="att">${icon('file', 13)}<span>${esc(d.name)}</span><button class="icon-btn" data-detach="${d.id}" aria-label="Quitar">${icon('x', 12)}</button></span>`).join('')}${st.images.map((im, i) => `<span class="att">${icon('image', 13)}<span>${esc(im.name)}</span><button class="icon-btn" data-unimg="${i}" aria-label="Quitar">${icon('x', 12)}</button></span>`).join('')}</div>
        <textarea id="ch-ta" rows="2" placeholder="${c?.messages?.length ? 'Responde a Claude' : 'Pregunta lo que quieras a ' + (sp.id === 'so' ? 'Claude' : 'tu chat de ' + sp.name)}… (Enter envía · Mayús+Enter, salto de línea)">${esc(draft)}</textarea>
        <div class="composer-row">
          ${registry.enabled('library') ? `<button class="icon-btn" data-c="attach" title="Adjuntar documento de la biblioteca">${icon('folder')}</button>` : ''}
          ${ai.images ? `<button class="icon-btn" data-c="image" title="Adjuntar imagen">${icon('image')}</button>` : ''}
          <select class="input ch-sel" id="ch-model" title="Modelo" style="max-width:190px">${available().map((m) => `<option value="${m.v}" ${m.v === model ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select>
          <select class="input ch-sel" id="ch-effort" title="Esfuerzo (cuánto piensa antes de responder)">${EFFORTS.map(([v, l]) => `<option value="${v}" ${v === effort ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <span class="grow"></span>
          ${st.running && st.running.id === c?.id ? `<button class="btn btn-sm btn-danger" data-c="stop">${icon('stop', 13)}Detener</button>` : `<button class="btn btn-sm btn-primary" data-c="send">${icon('send', 13)}Enviar</button>`}
        </div></div></div>
    </section></div>`;
  const m = el.querySelector('#ch-msgs'); if (m && !m.querySelector('.ch-hello')) m.scrollTop = m.scrollHeight; // a new chat starts at the top
}

function ensureChat() {
  let c = chats().get(st.id);
  if (!c) { c = chats().put({ title: 'Nuevo chat', messages: [], model: prefs().model, effort: prefs().effort, system: '', docIds: [], profile: st.profile || el.querySelector('#ch-profile')?.value || 'so' }); st.id = c.id; }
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
  const setProfile = (v) => { st.profile = v; const c = chats().get(st.id); if (c && !c.messages?.length) chats().patch(c.id, { profile: v }); else if (c) { st.id = null; } render(); el.querySelector('#ch-ta')?.focus(); };
  on(el, 'change', '#ch-profile', (e, s) => setProfile(s.value));
  on(el, 'click', '[data-sp]', (e, b) => setProfile(b.dataset.sp));
  on(el, 'click', '[data-sugg]', (e, b) => { if (!st.running) send(b.dataset.sugg); });
  on(el, 'input', '#ch-q', (e, t) => { st.q = t.value; const r = el.querySelector('.ch-rows'); if (r) r.innerHTML = rowsHtml(); });
  on(el, 'change', '#ch-model,#ch-effort', () => {
    const model = el.querySelector('#ch-model').value, effort = el.querySelector('#ch-effort').value;
    store.setMeta('chatUI', { model, effort });
    if (chats().get(st.id)) chats().patch(st.id, { model, effort });
  });
  on(el, 'click', '[data-open]', (e, r) => { if (e.target.closest('[data-del]')) return; st.id = r.dataset.open; st.showList = false; st.profile = chats().get(st.id)?.profile; render(); });
  on(el, 'click', '[data-del]', async (e, b) => { if (await confirmDialog('¿Eliminar este chat?', { danger: true, ok: 'Eliminar' })) { chats().remove(b.dataset.del); if (st.id === b.dataset.del) st.id = null; render(); } });
  on(el, 'click', '[data-copy]', (e, b) => copyText(chats().get(st.id).messages.find((m) => m.id === b.dataset.copy).content));
  on(el, 'click', '[data-note]', async (e, b) => { const m = chats().get(st.id).messages.find((x) => x.id === b.dataset.note); await store.load('notes'); const n = store.col('notes').put({ title: truncate(chats().get(st.id).title, 60), body: m.content, tags: ['chat'], folder: '' }); toast('Guardado en Notas', 'ok', 2500, { label: 'Abrir', run: () => ctx.navigate('notes', { id: n.id }) }); });
  on(el, 'click', '[data-detach]', (e, b) => { const c = chats().get(st.id); chats().patch(c.id, { docIds: c.docIds.filter((x) => x !== b.dataset.detach) }); render(); });
  on(el, 'click', '[data-unimg]', (e, b) => { st.images.splice(+b.dataset.unimg, 1); render(); });
  on(el, 'click', '[data-c]', async (e, b) => {
    const a = b.dataset.c;
    if (a === 'new') { if (st.running) return toast('Espera a que termine la respuesta o pulsa Detener.'); st.id = null; st.images = []; st.showList = false; render(); el.querySelector('#ch-ta')?.focus(); }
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
    // Opening the app always starts a NEW chat (old ones stay in the list); only a reply still
    // being written keeps its chat on screen. Empty leftovers (never sent) are cleaned up.
    st.id = st.running ? st.running.id : null; st.profile = null; st.q = ''; st.showList = false;
    for (const x of chats().all()) if (!x.messages?.length && !x.system && x.id !== st.id) chats().remove(x.id);
    wire(); this.onParams(c.params || {});
  },
  onParams(p) {
    if (p.id && chats().get(p.id)) st.id = p.id;
    if (p.profile) { st.profile = p.profile; if (!p.id && !st.running) st.id = null; }
    if (p.action === 'new' && !st.running) st.id = null;
    render();
    if (p.text && !st.running) send(String(p.text));
  },
};
