// Notes: fast Markdown notes with autosave, folders, tags, task lists, tables,
// code, templates, [[wiki links]] + backlinks, favourites, instant search and
// optional AI actions (only when you click them).
import { store } from '../core/store.js';
import { icon } from '../core/icons.js';
import { on, toast, modal, popMenu, confirmDialog, promptDialog, empty, copyText, saveFile } from '../core/ui.js';
import { esc, debounce, fmtRel, norm, bus, truncate } from '../core/util.js';
import { renderMarkdown, toggleTask } from '../core/markdown.js';
import { ask, errorText, status as aiStatus, SAFETY } from '../core/ai.js';
import * as xp from '../core/xp.js';
import { langForSubjectName, langRule } from '../core/studylang.js';

const notes = () => store.col('notes');
let el, ctx, offs = [], curId = null;
const st = { q: '', filter: 'all', mode: 'edit', showAside: false };
try { st.mode = localStorage.getItem('sb-notes-mode') || 'edit'; } catch {}

const TEMPLATES = [
  { name: 'Apuntes de clase', body: '## Tema\n\n**Fecha:** \n**Asignatura:** \n\n### Ideas clave\n- \n\n### Definiciones\n- **Término**: \n\n### Dudas\n- [ ] \n' },
  { name: 'Método Cornell', body: '| Preguntas / claves | Notas |\n|---|---|\n|  |  |\n|  |  |\n\n### Resumen\n\n' },
  { name: 'Lista de tareas', body: '## Hoy\n- [ ] \n- [ ] \n\n## Esta semana\n- [ ] \n' },
  { name: 'Diario de estudio', body: '## Qué he estudiado\n- \n\n## Qué me ha costado\n- \n\n## Mañana\n- [ ] \n' },
  { name: 'Hoja de fórmulas', body: '## Fórmulas\n\n| Fórmula | Significado | Unidades |\n|---|---|---|\n|  |  |  |\n' },
  { name: 'Código', body: '## Problema\n\n## Solución\n\n```js\n\n```\n\n## Notas\n- \n' },
];
const userTemplates = () => notes().all().filter((n) => n.isTemplate);

function visible() {
  const q = norm(st.q);
  let list = notes().all().filter((n) => !n.isTemplate);
  if (st.filter === 'fav') list = list.filter((n) => n.fav);
  else if (st.filter.startsWith('tag:')) list = list.filter((n) => (n.tags || []).includes(st.filter.slice(4)));
  else if (st.filter.startsWith('folder:')) list = list.filter((n) => (n.folder || '') === st.filter.slice(7));
  if (q) list = list.filter((n) => norm(n.title + ' ' + n.body).includes(q));
  return list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt);
}

// third column (wide windows): Notas-style sources — all, favourites, folders and tags with counts
function foldersHtml() {
  const all = notes().all().filter((n) => !n.isTemplate);
  const tags = [...new Set(all.flatMap((n) => n.tags || []))].sort();
  const folders = [...new Set(all.map((n) => n.folder).filter(Boolean))].sort();
  const item = (v, label, ic, n) => `<a class="${st.filter === v ? 'on' : ''}" data-nf="${esc(v)}">${icon(ic, 15)}<span>${esc(label)}</span><span class="cnt">${n}</span></a>`;
  return `<div class="nf-sec">Notas</div>${item('all', 'Todas', 'note', all.length)}${item('fav', 'Favoritas', 'star', all.filter((n) => n.fav).length)}
    ${folders.length ? `<div class="nf-sec">Carpetas</div>${folders.map((f) => item('folder:' + f, f, 'folder', all.filter((n) => n.folder === f).length)).join('')}` : ''}
    ${tags.length ? `<div class="nf-sec">Etiquetas</div>${tags.map((t) => item('tag:' + t, '#' + t, 'tag', all.filter((n) => (n.tags || []).includes(t)).length)).join('')}` : ''}`;
}
function listHtml() {
  const all = notes().all().filter((n) => !n.isTemplate);
  const tags = [...new Set(all.flatMap((n) => n.tags || []))].sort();
  const folders = [...new Set(all.map((n) => n.folder).filter(Boolean))].sort();
  const opts = [['all', 'Todas'], ['fav', 'Favoritas'], ...folders.map((f) => ['folder:' + f, 'Carpeta: ' + f]), ...tags.map((t) => ['tag:' + t, '#' + t])];
  const list = visible();
  return `<div class="aside-head"><h2>Notas</h2><button class="icon-btn" data-a="new" title="Nueva nota">${icon('plus')}</button><button class="icon-btn" data-a="template" title="Desde plantilla">${icon('layers')}</button><button class="icon-btn mobile-only" data-a="aside">${icon('x')}</button></div>
    <div style="padding:0 10px 8px;display:flex;flex-direction:column;gap:6px"><input class="input" id="n-q" placeholder="Buscar en notas…" value="${esc(st.q)}"><select class="input" id="n-f">${opts.map(([v, l]) => `<option value="${esc(v)}" ${st.filter === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
    <div class="list rows">${list.map((n) => `<div class="row ${n.id === curId ? 'on' : ''}" data-n="${n.id}"><div class="grow"><div class="t">${n.fav ? '★ ' : ''}${esc(n.title || 'Sin título')}</div><div class="s">${fmtRel(n.updatedAt)} · ${esc(truncate((n.body || '').replace(/[#*`>\-[\]|]/g, '').replace(/\s+/g, ' ').trim(), 60))}</div></div></div>`).join('') || `<div class="dim small" style="padding:10px">${st.q ? 'Sin resultados' : 'Sin notas'}</div>`}</div>`;
}

function backlinks(n) {
  const t = norm(n.title);
  if (!t) return [];
  return notes().all().filter((x) => x.id !== n.id && !x.isTemplate && [...(x.body || '').matchAll(/\[\[([^\]|]+)/g)].some((m) => norm(m[1].trim()) === t));
}

function editorHtml() {
  const n = notes().get(curId);
  if (!n) return `<div class="page">${empty('note', 'Elige o crea una nota', 'Markdown con autoguardado: listas de tareas (- [ ]), tablas, código, y enlaces entre notas con [[Título]].', `<button class="btn btn-primary" data-a="new">${icon('plus', 14)}Nueva nota</button> <button class="btn mobile-only" data-a="aside">${icon('list', 14)}Ver notas</button>`)}</div>`;
  const bl = backlinks(n);
  return `<div class="note-ed">
    <div class="note-bar"><button class="icon-btn mobile-only" data-a="aside" title="Notas">${icon('list')}</button>
      <div class="seg"><button class="${st.mode === 'edit' ? 'on' : ''}" data-mode="edit">Editar</button><button class="${st.mode === 'preview' ? 'on' : ''}" data-mode="preview">Ver</button></div>
      <span class="small dim" id="n-saved">Guardado</span><span style="flex:1"></span>
      <button class="icon-btn ${n.fav ? 'on' : ''}" data-a="fav" title="Favorita">${icon('star')}</button>
      <button class="icon-btn" data-a="meta" title="Carpeta y etiquetas">${icon('tag')}</button>
      ${aiStatus().ready ? `<button class="btn btn-sm" data-a="ai">${icon('wand', 13)}IA</button>` : ''}
      <button class="icon-btn" data-a="more" title="Más">${icon('more')}</button></div>
    <div class="note-body">
      <input class="note-title" id="n-title" value="${esc(n.title || '')}" placeholder="Título">
      <div class="small dim" style="margin-bottom:10px">${n.folder ? icon('folder', 12) + ' ' + esc(n.folder) + ' · ' : ''}${(n.tags || []).map((t) => '#' + esc(t)).join(' ')}</div>
      ${st.mode === 'edit' ? `<textarea class="note-text" id="n-body" placeholder="Escribe en Markdown…">${esc(n.body || '')}</textarea>` : `<div class="prose" id="n-prev">${renderMarkdown(n.body || '', { tasks: true }) || '<p class="dim">Nota vacía.</p>'}</div>`}
      ${bl.length ? `<div class="backlinks"><div class="small muted" style="margin-bottom:6px">${icon('link', 12)} Enlazada desde</div>${bl.map((x) => `<a href="#" class="wikilink" data-n="${x.id}" style="margin-right:12px">${esc(x.title)}</a>`).join('')}</div>` : ''}
    </div></div>`;
}

function render() {
  el.innerHTML = `<div class="notes three ${st.showAside ? 'show-aside' : ''}"><nav class="n-folders tree" id="n-folders" aria-label="Carpetas y etiquetas">${foldersHtml()}</nav><aside id="n-aside">${listHtml()}</aside><section style="min-height:0;overflow:hidden" id="n-main">${editorHtml()}</section></div>`;
  const ta = el.querySelector('#n-body');
  if (ta) autosize(ta);
}
const renderList = () => { const a = el.querySelector('#n-aside'); if (a) a.innerHTML = listHtml(); const f = el.querySelector('#n-folders'); if (f) f.innerHTML = foldersHtml(); };
const autosize = (ta) => { ta.style.height = 'auto'; ta.style.height = Math.max(ta.scrollHeight, innerHeight * 0.6) + 'px'; };

function open(id) { curId = id; st.showAside = false; store.setMeta('notesUI', { last: id }); render(); }
function create(body = '', title = '') {
  const n = notes().put({ title, body, tags: [], folder: st.filter.startsWith('folder:') ? st.filter.slice(7) : '', fav: false });
  xp.event('note');
  open(n.id);
  el.querySelector(title ? '#n-body' : '#n-title')?.focus();
  return n;
}

let pending = {};
function flushSave() {
  const p = pending; pending = {};
  for (const [id, part] of Object.entries(p)) if (notes().get(id)) notes().patch(id, part);
  const s = el?.querySelector('#n-saved'); if (s) s.textContent = 'Guardado';
  if (Object.keys(p).length && el?.isConnected) renderList();
}
const dSave = debounce(flushSave, 600);
const save = (id, part) => { pending[id] = { ...pending[id], ...part }; dSave(); };
save.flush = () => { dSave.cancel(); flushSave(); };

async function aiAction(kind) {
  const n = notes().get(curId);
  if (!n?.body?.trim()) return toast('La nota está vacía.');
  const prompts = {
    summarize: 'Resume esta nota en pocas viñetas claras conservando lo esencial.',
    reorganize: 'Reorganiza esta nota en una estructura clara con títulos y viñetas, sin perder información.',
    explain: 'Explica de forma sencilla y didáctica los conceptos de esta nota, con un ejemplo si ayuda.',
    improve: 'Mejora la redacción, claridad y ortografía de esta nota sin cambiar su contenido ni su idioma.',
  };
  const box = await modal({ title: 'Asistente de notas', wide: true, body: '<div class="thinking" id="ai-out"><span class="spin"></span>Claude está trabajando…</div>', actions: [], dismissable: true, onMount: (w, close) => run(w, close) });
  async function run(w, close) {
    const ctl = new AbortController();
    w.querySelector('[data-close]').addEventListener('click', () => ctl.abort());
    try {
      // academic notes come back in the study language (English notes about English stay English); «improve» never translates
      const lr = kind === 'improve' ? '' : `\nSi la nota es académica (apuntes, temario, deberes, estudio): ${langRule(langForSubjectName(n.title + ' ' + (n.tags || []).join(' ')))} Si no es académica, mantén su idioma.`;
      const { text } = await ask(`${prompts[kind]} Responde solo con el resultado en Markdown.${lr}\n${SAFETY}\n\n<documento id="nota" nombre="${esc(n.title)}">\n${n.body.slice(0, 60000)}\n</documento>`, { task: kind === 'explain' ? 'main' : 'light', signal: ctl.signal, onText: ({ text: t }) => { const o = w.querySelector('#ai-out'); if (o) { o.className = 'prose'; o.innerHTML = renderMarkdown(t); } } });
      const foot = document.createElement('div');
      foot.className = 'modal-foot';
      foot.innerHTML = '<button class="btn" data-r="copy">Copiar</button><button class="btn" data-r="append">Añadir al final</button><button class="btn btn-primary" data-r="replace">Reemplazar nota</button>';
      w.querySelector('.modal').append(foot);
      foot.onclick = async (e) => {
        const r = e.target.closest('[data-r]')?.dataset.r;
        if (r === 'copy') copyText(text);
        if (r === 'append') { notes().patch(n.id, { body: n.body + '\n\n---\n\n' + text }); close(null); render(); }
        if (r === 'replace' && (await confirmDialog('Se reemplazará el contenido (puedes deshacer desde el aviso).', { ok: 'Reemplazar' }))) {
          const prev = n.body; notes().patch(n.id, { body: text }); close(null); render();
          toast('Nota reemplazada', 'ok', 6000, { label: 'Deshacer', run: () => { notes().patch(n.id, { body: prev }); render(); } });
        }
      };
    } catch (e) { const o = w.querySelector('#ai-out'); if (o && e.code !== 'cancelled') { o.className = ''; o.textContent = errorText(e); } }
  }
  return box;
}

function wire() {
  on(el, 'input', '#n-title', (e, i) => { const s = el.querySelector('#n-saved'); if (s) s.textContent = 'Guardando…'; save(curId, { title: i.value }); });
  on(el, 'input', '#n-body', (e, t) => { autosize(t); const s = el.querySelector('#n-saved'); if (s) s.textContent = 'Guardando…'; save(curId, { body: t.value }); });
  on(el, 'keydown', '#n-body', (e, t) => {
    if (e.key === 'Tab') { e.preventDefault(); const s = t.selectionStart; t.setRangeText('  ', s, t.selectionEnd, 'end'); save(curId, { body: t.value }); }
    if (e.key === 'Enter') { // continue lists
      const s = t.selectionStart; const line = t.value.slice(t.value.lastIndexOf('\n', s - 1) + 1, s);
      const m = line.match(/^(\s*)([-*+]|\d+\.)\s(\[[ xX]\]\s)?/);
      if (m) {
        if (line.trim() === m[0].trim()) { e.preventDefault(); t.setRangeText('', s - line.length, s, 'end'); return; }
        e.preventDefault();
        const bullet = /\d/.test(m[2]) ? `${Number(m[2]) + 1}.` : m[2];
        t.setRangeText(`\n${m[1]}${bullet} ${m[3] ? '[ ] ' : ''}`, s, t.selectionEnd, 'end');
        save(curId, { body: t.value });
      }
    }
  });
  on(el, 'input', '#n-q', debounce((e) => { st.q = e.target.value; renderList(); const i = el.querySelector('#n-q'); i.focus(); i.selectionStart = i.selectionEnd = i.value.length; }, 100));
  on(el, 'change', '#n-f', (e, s) => { st.filter = s.value; renderList(); });
  on(el, 'click', '[data-nf]', (e, a) => { st.filter = a.dataset.nf; renderList(); });
  on(el, 'click', '[data-n]', (e, r) => { e.preventDefault(); save.flush?.(); open(r.dataset.n); });
  on(el, 'click', '[data-mode]', (e, b) => { save.flush?.(); st.mode = b.dataset.mode; try { localStorage.setItem('sb-notes-mode', st.mode); } catch {} render(); });
  on(el, 'change', '#n-prev input[type=checkbox]', (e, c) => { const n = notes().get(curId); notes().patch(n.id, { body: toggleTask(n.body, Number(c.dataset.line)) }); });
  on(el, 'click', '#n-prev .wikilink', (e, a) => {
    e.preventDefault();
    const t = a.dataset.wiki;
    const target = notes().all().find((n) => norm(n.title) === norm(t));
    if (target) open(target.id); else create('', t);
  });
  on(el, 'click', '[data-a]', async (e, b) => {
    const a = b.dataset.a;
    const n = notes().get(curId);
    if (a === 'new') create();
    if (a === 'aside') { st.showAside = !st.showAside; el.querySelector('.notes').classList.toggle('show-aside', st.showAside); }
    if (a === 'fav') { notes().patch(n.id, { fav: !n.fav }); render(); }
    if (a === 'template') popMenu(b, [...TEMPLATES.map((t) => ({ icon: 'note', label: t.name, run: () => create(t.body, t.name) })), ...(userTemplates().length ? ['-'] : []), ...userTemplates().map((t) => ({ icon: 'star', label: t.title, run: () => create(t.body, '') }))]);
    if (a === 'meta') {
      const v = await promptDialog('Carpeta y etiquetas', { value: `${n.folder || ''} | ${(n.tags || []).join(', ')}`, label: 'Formato: carpeta | etiqueta1, etiqueta2' });
      if (v == null) return;
      const [folder, tags] = v.split('|');
      notes().patch(n.id, { folder: (folder || '').trim(), tags: (tags || '').split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean) });
      render();
    }
    if (a === 'ai') popMenu(b, [['summarize', 'Resumir', 'layers'], ['reorganize', 'Reorganizar', 'list'], ['explain', 'Explicar', 'bulb'], ['improve', 'Mejorar redacción', 'wand']].map(([k, l, ic]) => ({ icon: ic, label: l, run: () => aiAction(k) })));
    if (a === 'more') popMenu(b, [
      { icon: 'copy', label: 'Duplicar', run: () => create(n.body, n.title + ' (copia)') },
      { icon: 'star', label: 'Guardar como plantilla', run: () => { notes().put({ title: n.title || 'Plantilla', body: n.body, isTemplate: true }); toast('Plantilla guardada', 'ok'); } },
      { icon: 'download', label: 'Exportar .md', run: () => saveFile((n.title || 'nota').replace(/[^\p{L}\p{N} _-]+/gu, '') + '.md', `# ${n.title}\n\n${n.body}`, 'text/markdown') },
      '-',
      { icon: 'trash', label: 'Eliminar', danger: true, run: async () => { if (!(await confirmDialog('¿Eliminar esta nota?', { danger: true, ok: 'Eliminar' }))) return; const copy = { ...n }; notes().remove(n.id); curId = null; render(); toast('Nota eliminada', 'info', 6000, { label: 'Deshacer', run: () => { notes().put(copy); open(copy.id); } }); } },
    ]);
  });
  offs.push(bus.on('store:change', ({ kind, id }) => { if (kind === 'notes' && id !== curId && el.isConnected) renderList(); }));
}

export default {
  mount(root, c) {
    el = root; ctx = c;
    curId = curId && notes().get(curId) ? curId : store.meta('notesUI', {}).last;
    if (!notes().get(curId)) curId = visible()[0]?.id || null;
    wire(); this.onParams(c.params || {});
  },
  onParams(p) {
    if (p.id && notes().get(p.id)) curId = p.id;
    render();
    if (p.action === 'new') create();
  },
  unmount() { save.flush?.(); offs.forEach((f) => f()); offs = []; },
};
