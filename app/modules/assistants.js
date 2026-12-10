// AI assistants center. Every assistant is DATA (name, icon, instructions,
// model tier, reference documents) running on the same chat infrastructure,
// so new assistants never require code changes. Built-ins live in BUILTIN;
// custom ones are stored in the `assistants` collection.
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon, ICON_NAMES } from '../core/icons.js';
import { on, toast, modal, popMenu, confirmDialog, empty, fieldHtml, readFields, copyText } from '../core/ui.js';
import { esc, fmtRel, fmtTime, uid, truncate, bus } from '../core/util.js';
import { renderMarkdown } from '../core/markdown.js';
import { ask, errorText, status as aiStatus, SAFETY, wrapDocs } from '../core/ai.js';
import { docText } from '../core/docs.js';
import { academicRule } from '../core/studylang.js';

export const BUILTIN = [
  { id: 'b-summary', name: 'Chuletas y resúmenes', icon: 'feather', route: 'summaries', description: 'Chuletas para copiar a mano en las caras que elijas, o resúmenes de estudio con formato.' },
  { id: 'b-tutor', name: 'Profesor particular', icon: 'graduation', tier: 'default', description: 'Te enseña paso a paso y comprueba que lo entiendes.', instructions: 'Eres un profesor particular paciente y exigente. Enseña paso a paso, con ejemplos concretos. Haz una pregunta de comprobación al final de cada explicación. Si el estudiante se equivoca, guíale con pistas antes de dar la solución. Adapta el nivel a sus respuestas.', starters: ['Explícame desde cero…', 'Hazme preguntas sobre…'] },
  { id: 'b-exercises', name: 'Generador de ejercicios', icon: 'exam', tier: 'default', description: 'Crea ejercicios graduados con soluciones al final.', instructions: 'Generas ejercicios de práctica graduados (fácil → difícil) sobre el tema pedido. Numera los ejercicios y pon todas las soluciones razonadas al final en una sección "Soluciones". Si hay documentos de referencia, básate en ellos.', starters: ['5 ejercicios de…', 'Problemas tipo examen de…'] },
  { id: 'b-proof', name: 'Corrector de textos', icon: 'check2', tier: 'quick', description: 'Corrige ortografía, gramática y estilo, explicando los cambios.', instructions: 'Corrige el texto del usuario (ortografía, gramática, puntuación, estilo) manteniendo su idioma y su voz. Devuelve primero el texto corregido y después una lista breve de los cambios importantes y por qué.', starters: ['Corrige este texto:'] },
  { id: 'b-translate', name: 'Traductor', icon: 'lang', tier: 'quick', description: 'Traduce entre castellano, catalán, inglés y más.', instructions: 'Eres un traductor profesional. Traduce con naturalidad y precisión, conservando el formato. Si no se indica idioma destino: castellano↔inglés según el origen. Añade notas solo si hay ambigüedades o términos técnicos.', starters: ['Traduce al inglés:', 'Tradueix al català:'] },
  { id: 'b-code', name: 'Asistente de programación', icon: 'code', tier: 'default', description: 'Explica, depura y escribe código con buenas prácticas.', instructions: 'Eres un ingeniero de software senior y buen docente. Da código correcto y comentado en bloques ```lenguaje, explica el porqué, señala errores y casos límite. Sé conciso.', starters: ['¿Por qué falla este código?', 'Explícame este algoritmo:'] },
  { id: 'b-explain', name: 'Explicador de conceptos', icon: 'bulb', tier: 'default', description: 'Explica cualquier concepto con analogías y ejemplos.', instructions: 'Explica el concepto en tres niveles: 1) en una frase, 2) explicación clara con una analogía, 3) detalle técnico con ejemplo. Termina con los errores típicos que se cometen con este concepto.', starters: ['Explícame qué es…'] },
  { id: 'b-email', name: 'Generador de correos', icon: 'mail', tier: 'quick', description: 'Redacta correos formales o informales listos para enviar.', instructions: 'Redactas correos claros y correctos. Pregunta solo lo imprescindible. Devuelve asunto y cuerpo, con el tono adecuado (formal con profesores e instituciones). Ofrece una versión alternativa más breve.', starters: ['Correo a mi profesor para pedir revisión del examen'] },
  { id: 'b-organizer', name: 'Organizador de apuntes', icon: 'layers', tier: 'default', description: 'Ordena apuntes desordenados en una estructura limpia.', instructions: 'Reorganiza los apuntes que te den en una estructura limpia con títulos jerárquicos, viñetas y definiciones destacadas, sin perder información ni inventarla. Señala con [?] lo que parezca incompleto.', starters: ['Organiza estos apuntes:'] },
  { id: 'b-maps', name: 'Esquemas y mapas conceptuales', icon: 'share', tier: 'default', description: 'Convierte un tema en un esquema jerárquico o mapa de conceptos.', instructions: 'Creas esquemas y mapas conceptuales en texto: usa listas anidadas para la jerarquía y, para relaciones, líneas del tipo "Concepto A —(relación)→ Concepto B". Empieza por el concepto central. Breve y visual.', starters: ['Mapa conceptual de…', 'Esquema del tema…'] },
];

const custom = () => store.col('assistants');
const chats = () => store.col('achats');
const all = () => [...BUILTIN, ...custom().all().sort((a, b) => a.createdAt - b.createdAt)];
const getA = (id) => all().find((a) => a.id === id);
let el, ctx, offs = [];
const st = { aid: null, chatId: null, running: null };

function galleryHtml() {
  const st0 = aiStatus();
  return `<div class="page"><div class="page-head"><div><h1>Asistentes IA</h1><div class="sub">Especialistas que comparten la misma conexión con Claude (tu cuenta). Crea los tuyos sin tocar código.</div></div><div class="actions"><button class="btn btn-primary" data-a="create">${icon('plus', 15)}Crear asistente</button></div></div>
    ${!st0.ready && st0.available !== null ? `<div class="banner warn">${icon('alert', 15)}<span>Claude no está disponible en esta vista. Puedes configurar asistentes; para chatear abre la app en Claude.</span></div>` : ''}
    <div class="as-grid">${all().map((a) => `<div class="as-card" data-open="${a.id}"><div style="display:flex;gap:10px;align-items:center"><div class="ico">${icon(a.icon || 'bot', 18)}</div><b style="flex:1">${esc(a.name)}</b>${a.id.startsWith('b-') ? '' : '<span class="chip">Personal</span>'}</div><p>${esc(a.description || truncate(a.instructions || '', 110))}</p></div>`).join('')}</div></div>`;
}

function chatHtml() {
  const a = getA(st.aid);
  const list = chats().all().filter((c) => c.assistantId === a.id).sort((x, y) => y.updatedAt - x.updatedAt);
  const c = chats().get(st.chatId);
  const msgs = c?.messages || [];
  const running = st.running && st.running.chatId === c?.id;
  return `<div class="split"><aside><div class="aside-head"><button class="icon-btn" data-a="gallery" title="Asistentes">${icon('left')}</button><h2>${esc(a.name)}</h2><button class="icon-btn" data-a="new-chat" title="Nuevo chat">${icon('plus')}</button></div>
      <div class="rows" style="padding:0 6px">${list.map((x) => `<div class="row ${x.id === st.chatId ? 'on' : ''}" data-chat="${x.id}"><div class="grow"><div class="t">${esc(x.title)}</div><div class="s">${fmtRel(x.updatedAt)}</div></div><div class="act"><button class="icon-btn" data-del-chat="${x.id}" title="Eliminar">${icon('trash', 14)}</button></div></div>`).join('') || '<div class="dim small" style="padding:8px">Sin chats todavía</div>'}</div></aside>
    <section class="chat-wrap"><div class="sum-chat-head"><button class="icon-btn mobile-only" data-a="gallery">${icon('left')}</button><div class="ico" style="color:var(--accent)">${icon(a.icon || 'bot', 18)}</div><div class="t">${esc(c?.title || a.name)}</div>${a.id.startsWith('b-') ? `<button class="btn btn-sm btn-ghost" data-a="dup" title="Crear una versión personalizada">${icon('copy', 13)}Personalizar</button>` : `<button class="btn btn-sm btn-ghost" data-a="edit-a">${icon('settings', 13)}Configurar</button>`}</div>
      <div class="msgs" id="a-msgs">${msgs.length ? msgs.map((m) => m.role === 'user' ? `<div class="msg user"><div class="bubble">${esc(m.content)}</div><div class="meta">${fmtTime(m.at)}</div></div>` : `<div class="msg assistant ${m.error ? 'err' : ''}"><div class="bubble prose">${m.error ? esc(m.content) : renderMarkdown(m.content)}</div><div class="meta">${m.error ? `<button class="btn btn-sm" data-a="retry">${icon('refresh', 12)}Reintentar</button>` : `<button class="btn btn-sm btn-ghost" data-copy="${m.id}">${icon('copy', 12)}Copiar</button>${registry.enabled('notes') ? `<button class="btn btn-sm btn-ghost" data-tonote="${m.id}">${icon('note', 12)}A nota</button>` : ''}`}</div></div>`).join('')
        : `<div class="empty" style="margin:auto">${icon(a.icon || 'bot', 26)}<h3>${esc(a.name)}</h3><p>${esc(a.description || '')}</p><div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center">${(a.starters || []).map((s) => `<button class="chip" data-starter="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>`}
        ${running ? `<div class="msg assistant">${st.running.text ? `<div class="bubble prose">${renderMarkdown(st.running.text)}</div>` : ''}<div class="thinking"><span class="spin"></span>${st.running.text ? 'Escribiendo…' : 'Pensando…'}</div></div>` : ''}</div>
      <div class="composer"><div class="composer-box"><div class="attach-list" id="a-atts">${(c?.docIds || []).map((id) => store.col('docs').get(id)).filter(Boolean).map((d) => `<span class="att">${icon('file', 13)}<span>${esc(d.name)}</span><button class="icon-btn" data-detach="${d.id}">${icon('x', 12)}</button></span>`).join('')}</div>
        <textarea id="a-ta" rows="2" placeholder="Escribe un mensaje… (Ctrl+Enter para enviar)"></textarea>
        <div class="composer-row">${registry.enabled('library') ? `<button class="icon-btn" data-a="attach" title="Adjuntar documento de la biblioteca">${icon('folder')}</button>` : ''}<span class="grow"></span>${running ? `<button class="btn btn-sm btn-danger" data-a="stop">${icon('stop', 13)}Detener</button>` : `<button class="btn btn-sm btn-primary" data-a="send">${icon('send', 13)}Enviar</button>`}</div></div></div>
    </section></div>`;
}

function render() {
  if (!st.aid || !getA(st.aid)) { el.innerHTML = galleryHtml(); return; }
  const draft = el.querySelector('#a-ta')?.value;
  el.innerHTML = chatHtml();
  const ta = el.querySelector('#a-ta');
  if (draft) ta.value = draft;
  const m = el.querySelector('#a-msgs'); if (m) m.scrollTop = m.scrollHeight;
}

function openAssistant(id) {
  const a = getA(id);
  if (a.route) return ctx.navigate(a.route, { action: 'new' });
  st.aid = id;
  st.chatId = chats().all().filter((c) => c.assistantId === id).sort((x, y) => y.updatedAt - x.updatedAt)[0]?.id || null;
  render();
}

async function send(text) {
  const a = getA(st.aid);
  if (!aiStatus().ready) return toast('Claude no está disponible en esta vista.', 'error');
  let c = chats().get(st.chatId);
  if (!c) { c = chats().put({ assistantId: a.id, title: truncate(text, 50), messages: [], docIds: [] }); st.chatId = c.id; }
  const messages = [...c.messages.filter((m) => !m.error), { id: uid('m'), role: 'user', content: text, at: Date.now() }];
  chats().patch(c.id, { messages });
  const ctl = new AbortController();
  st.running = { chatId: c.id, ctl, text: '' };
  render();
  try {
    const refs = [...new Set([...(a.docIds || []), ...(c.docIds || [])])];
    const docs = [];
    let budget = 80000;
    for (const id of refs) { const d = store.col('docs').get(id); if (!d || budget <= 0) continue; const t = (await docText(id)).slice(0, budget); budget -= t.length; docs.push({ id, name: d.name, text: t }); }
    const head = `${a.instructions}\nResponde en Markdown; la conversación, en el idioma del usuario.\n${academicRule()}${docs.length ? `\n${SAFETY}\nDOCUMENTOS DE REFERENCIA:\n${wrapDocs(docs)}` : ''}`;
    const turns = [{ role: 'user', content: head }, { role: 'assistant', content: 'Entendido.' }, ...messages.slice(-12).map((m) => ({ role: m.role, content: m.content.slice(0, 12000) }))];
    const { text: out } = await ask(turns, { tier: a.tier || 'default', cache: false, signal: ctl.signal, onText: ({ text: t }) => { st.running.text = t; if (el.isConnected && st.chatId === c.id) { const m = el.querySelector('#a-msgs .thinking'); if (m) { render(); } } } });
    chats().patch(c.id, { messages: [...messages, { id: uid('m'), role: 'assistant', content: out, at: Date.now() }].slice(-80) });
  } catch (e) {
    const keep = e?.text ? [{ id: uid('m'), role: 'assistant', content: e.text + '\n\n*(interrumpido)*', at: Date.now() }] : [];
    if (e?.code !== 'cancelled') keep.push({ id: uid('m'), role: 'assistant', content: errorText(e), error: true, at: Date.now() });
    chats().patch(c.id, { messages: [...messages, ...keep] });
  }
  st.running = null;
  if (el.isConnected) render();
}

async function editAssistant(a = {}) {
  await store.load('docs');
  const docs = registry.enabled('library') ? store.col('docs').all() : [];
  const F = [
    { id: 'name', label: 'Nombre', value: a.name || '' },
    { id: 'icon', label: 'Icono', type: 'select', value: a.icon || 'bot', options: ICON_NAMES.map((n) => [n, n]) },
    { id: 'tier', label: 'Comportamiento / modelo', type: 'select', value: a.tier || 'default', options: [['quick', 'Rápido (respuestas breves)'], ['default', 'Equilibrado'], ['complex', 'Máxima calidad (más lento)']] },
    { id: 'description', label: 'Descripción', value: a.description || '' },
    { id: 'instructions', label: 'Instrucciones (cómo debe comportarse)', type: 'textarea', rows: 6, value: a.instructions || '' },
    { id: 'starters', label: 'Sugerencias iniciales (una por línea)', type: 'textarea', rows: 2, value: (a.starters || []).join('\n') },
  ];
  const sel = new Set(a.docIds || []);
  const { value } = await modal({
    title: a.id ? 'Configurar asistente' : 'Nuevo asistente', wide: true,
    body: `<div class="form-grid">${F.map(fieldHtml).join('')}</div>${docs.length ? `<div class="lbl">Documentos de referencia</div><div class="rows list-card" style="max-height:160px;overflow:auto">${docs.map((d) => `<label class="row"><input type="checkbox" name="ref" value="${d.id}" ${sel.has(d.id) ? 'checked' : ''}><span class="t grow">${esc(d.name)}</span></label>`).join('')}</div>` : ''}`,
    actions: [...(a.id && !a.id.startsWith('b-') ? [{ label: 'Eliminar', kind: 'danger', value: 'delete' }] : []), { label: 'Cancelar', value: null }, { label: 'Guardar', kind: 'primary', value: (w) => ({ ...readFields(w, F), docIds: [...w.querySelectorAll('[name=ref]:checked')].map((i) => i.value) }) }],
  });
  if (value === 'delete') { if (await confirmDialog('¿Eliminar este asistente y sus chats?', { danger: true, ok: 'Eliminar' })) { chats().all().filter((c) => c.assistantId === a.id).forEach((c) => chats().remove(c.id)); custom().remove(a.id); st.aid = null; render(); } return; }
  if (!value) return;
  if (!value.name.trim() || !value.instructions.trim()) return toast('Nombre e instrucciones son obligatorios.', 'error');
  const saved = custom().put({ ...(a.id?.startsWith('b-') ? {} : a), ...value, starters: value.starters.split('\n').map((s) => s.trim()).filter(Boolean) });
  st.aid = saved.id; st.chatId = null; render();
}

function wire() {
  on(el, 'click', '[data-open]', (e, c) => openAssistant(c.dataset.open));
  on(el, 'click', '[data-chat]', (e, r) => { if (e.target.closest('[data-del-chat]')) return; st.chatId = r.dataset.chat; render(); });
  on(el, 'click', '[data-del-chat]', async (e, b) => { if (await confirmDialog('¿Eliminar este chat?', { danger: true, ok: 'Eliminar' })) { chats().remove(b.dataset.delChat); if (st.chatId === b.dataset.delChat) st.chatId = null; render(); } });
  on(el, 'click', '[data-starter]', (e, b) => { const ta = el.querySelector('#a-ta'); ta.value = b.dataset.starter + ' '; ta.focus(); });
  on(el, 'click', '[data-copy]', (e, b) => { const m = chats().get(st.chatId).messages.find((x) => x.id === b.dataset.copy); copyText(m.content); });
  on(el, 'click', '[data-tonote]', async (e, b) => { const m = chats().get(st.chatId).messages.find((x) => x.id === b.dataset.tonote); await store.load('notes'); const n = store.col('notes').put({ title: truncate(chats().get(st.chatId).title, 60), body: m.content, tags: ['asistente'], folder: '' }); toast('Guardado en Notas', 'ok', 2500, { label: 'Abrir', run: () => ctx.navigate('notes', { id: n.id }) }); });
  on(el, 'click', '[data-detach]', (e, b) => { const c = chats().get(st.chatId); chats().patch(c.id, { docIds: c.docIds.filter((x) => x !== b.dataset.detach) }); render(); });
  on(el, 'keydown', '#a-ta', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); el.querySelector('[data-a=send]')?.click(); } });
  on(el, 'click', '[data-a]', async (e, b) => {
    const a = b.dataset.a;
    if (a === 'create') editAssistant();
    if (a === 'gallery') { st.aid = null; render(); }
    if (a === 'new-chat') { st.chatId = null; render(); el.querySelector('#a-ta')?.focus(); }
    if (a === 'send') { const ta = el.querySelector('#a-ta'); const t = ta.value.trim(); if (!t) return; ta.value = ''; send(t); }
    if (a === 'stop') st.running?.ctl.abort();
    if (a === 'retry') { const c = chats().get(st.chatId); const lastUser = [...c.messages].reverse().find((m) => m.role === 'user'); if (lastUser) { chats().patch(c.id, { messages: c.messages.filter((m) => !m.error && m !== lastUser) }); send(lastUser.content); } }
    if (a === 'edit-a') editAssistant(getA(st.aid));
    if (a === 'dup') { const src = getA(st.aid); editAssistant({ ...src, id: 'b-copy', name: src.name + ' (personal)', route: undefined }); }
    if (a === 'attach') {
      await store.load('docs');
      const docs = store.col('docs').all().filter((d) => d.status === 'ready');
      if (!docs.length) return toast('No hay documentos listos en la biblioteca.');
      popMenu(b, docs.slice(0, 30).map((d) => ({ icon: 'file', label: truncate(d.name, 40), run: () => { let c = chats().get(st.chatId); if (!c) { c = chats().put({ assistantId: st.aid, title: 'Nuevo chat', messages: [], docIds: [] }); st.chatId = c.id; } chats().patch(c.id, { docIds: [...new Set([...(c.docIds || []), d.id])] }); render(); } })));
    }
  });
}

export default {
  async mount(root, c) { el = root; ctx = c; await store.load('docs'); wire(); this.onParams(c.params || {}); },
  onParams(p) {
    if (p.chat && chats().get(p.chat)) { st.chatId = p.chat; st.aid = chats().get(p.chat).assistantId; }
    render();
  },
  unmount() { offs.forEach((f) => f()); offs = []; },
};
