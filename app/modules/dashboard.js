// Dashboard: greeting, global search and a customizable widget grid.
// Widgets are declared in WIDGETS below (see MODULES.md → "Añadir un widget").
// No AI calls happen here; everything is read from local/synced data.
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { prefs } from '../core/prefs.js';
import { icon } from '../core/icons.js';
import { on, popMenu, empty, skeleton, toast, scheduler } from '../core/ui.js';
import { parseDayKey, cap, esc, fmtRel, fmtDue, fmtDate, fmtMin, dayKey, startOfDay, DAY, debounce, truncate, bus } from '../core/util.js';
import { subjectChip } from '../core/subjects.js';
import { isDue } from '../core/srs.js';
import * as xp from '../core/xp.js';
import { openPalette } from '../main.js';
import { QUICK } from '../shell/desktop.js';

const nav = (route, params) => ctxRef.navigate(route, params);
let ctxRef;

const li = (inner, attrs = '') => `<div class="mini-row" ${attrs}>${inner}</div>`;
const none = (t) => `<div class="dim small" style="padding:6px 0">${esc(t)}</div>`;

export const WIDGETS = [
  {
    id: 'quick', title: 'Accesos rápidos', icon: 'zap', size: 'm', kinds: [],
    render: () => `<div class="qa-grid">${QUICK.filter((q) => !q.app || registry.enabled(q.app)).map((q) => `<button class="qa" data-qa="${q.id}">${icon(q.icon, 18)}<span>${esc(q.label)}</span></button>`).join('')}</div>`,
    wire: (el) => on(el, 'click', '[data-qa]', (e, b) => QUICK.find((q) => q.id === b.dataset.qa)?.run()),
  },
  {
    id: 'exams', title: 'Próximos exámenes', icon: 'exam', size: 'm', module: 'planner', kinds: ['exams'],
    render: () => {
      const list = store.col('exams').all().filter((x) => x.date >= startOfDay()).sort((a, b) => a.date - b.date).slice(0, 5);
      if (!list.length) return none('Sin exámenes próximos. Añádelos en el planificador.') + `<div><button class="btn btn-sm" data-go="planner" data-p="newExam">${icon('plus', 13)}Añadir examen</button></div>`;
      return list.map((x) => li(`<span class="grow">${esc(x.title)}</span>${subjectChip(x.subjectId)}<span class="s ${x.date - Date.now() < 3 * DAY ? 'prio-high' : ''}">${fmtDue(x.date)}</span>`, `data-go="planner"`)).join('');
    },
  },
  {
    id: 'tasks', title: 'Tareas pendientes', icon: 'check2', size: 'm', module: 'planner', kinds: ['tasks'],
    render: () => {
      const list = store.col('tasks').all().filter((t) => t.status !== 'done').sort((a, b) => (a.due || 9e15) - (b.due || 9e15)).slice(0, 6);
      if (!list.length) return none('Nada pendiente.') + `<div><button class="btn btn-sm" data-go="planner" data-p="newTask">${icon('plus', 13)}Nueva tarea</button></div>`;
      return list.map((t) => li(`<input type="checkbox" data-done="${t.id}" aria-label="Completar"><span class="grow">${esc(t.title)}</span><span class="s ${t.due && t.due < Date.now() ? 'prio-high' : ''}">${t.due ? fmtDue(t.due) : ''}</span>`)).join('');
    },
    wire: (el) => on(el, 'change', '[data-done]', (e, c) => { store.col('tasks').patch(c.dataset.done, { status: 'done', doneAt: Date.now() }); xp.event('task'); toast('Tarea completada', 'ok', 1800); }),
  },
  {
    id: 'docs', title: 'Documentos recientes', icon: 'folder', size: 'm', module: 'library', kinds: ['docs'],
    render: () => {
      const list = store.col('docs').all().sort((a, b) => (b.lastUsedAt || b.updatedAt) - (a.lastUsedAt || a.updatedAt)).slice(0, 5);
      if (!list.length) return none('Aún no hay documentos.') + `<div><button class="btn btn-sm" data-go="library" data-p="upload">${icon('upload', 13)}Subir</button></div>`;
      return list.map((d) => li(`${icon(d.kind === 'image' ? 'image' : 'file', 14)}<span class="grow">${esc(d.name)}</span><span class="s">${fmtRel(d.lastUsedAt || d.updatedAt)}</span>`, `data-go="library" data-id="${d.id}"`)).join('');
    },
  },
  {
    id: 'summaries', title: 'Chuletas y resúmenes', icon: 'feather', size: 'm', module: 'summarizer', kinds: ['summaries'],
    render: () => {
      const list = store.col('summaries').all().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);
      if (!list.length) return none('Crea tu primera chuleta o resumen.') + `<div><button class="btn btn-sm btn-primary" data-go="summaries" data-p="new">${icon('feather', 13)}Nueva</button></div>`;
      return list.map((s) => { const v = s.versions?.at(-1); return li(`<span class="grow">${esc(s.title)}</span><span class="s">${v ? (s.mode === 'resumen' ? 'resumen' : v.pages.length + (v.pages.length === 1 ? ' cara' : ' caras')) : ''} · ${fmtRel(s.updatedAt)}</span>`, `data-go="summaries" data-conv="${s.convId}"`); }).join('');
    },
  },
  {
    id: 'homework', title: 'Deberes', icon: 'graduation', size: 'm', module: 'school', kinds: ['homework'],
    render: () => {
      const k = dayKey();
      const list = store.col('homework').all().filter((h) => h.status === 'pending').sort((a, b) => (a.date || '9').localeCompare(b.date || '9')).slice(0, 6);
      if (!list.length) return none('Sin deberes pendientes.') + `<div><button class="btn btn-sm" data-go="school">${icon('graduation', 13)}Apuntar deberes o nota</button></div>`;
      return list.map((h) => li(`<span class="grow">${esc(h.summary)}</span><span class="s ${h.date && h.date < k ? 'prio-high' : ''}">${h.date === k ? 'hoy' : h.date ? fmtDue(parseDayKey(h.date) + 12 * 3600000) : ''}</span>`, 'data-go="school"')).join('');
    },
  },
  {
    id: 'quicknote', title: 'Nota rápida', icon: 'edit', size: 's', kinds: [],
    render: () => `<textarea class="quick-note" id="qn" placeholder="Apunta algo… (se guarda solo)">${esc(store.meta('quicknote', { text: '' }).text)}</textarea>${registry.enabled('notes') ? `<div><button class="btn btn-sm btn-ghost" data-qn-save>${icon('note', 13)}Guardar como nota</button></div>` : ''}`,
    wire: (el) => {
      const save = debounce((v) => store.setMeta('quicknote', { text: v }), 500);
      on(el, 'input', '#qn', (e, t) => save(t.value));
      on(el, 'click', '[data-qn-save]', () => {
        const t = el.querySelector('#qn').value.trim();
        if (!t) return;
        store.load('notes').then(() => {
          const n = store.col('notes').put({ title: truncate(t.split('\n')[0], 60), body: t, tags: ['rápida'], folder: '' });
          store.setMeta('quicknote', { text: '' }); el.querySelector('#qn').value = '';
          toast('Guardada en Notas', 'ok', 2000, { label: 'Abrir', run: () => nav('notes', { id: n.id }) });
        });
      });
    },
  },
  {
    id: 'study', title: 'Sesiones de estudio', icon: 'clock', size: 'm', module: 'planner', kinds: ['sessions'],
    render: () => {
      const k = dayKey();
      const list = store.col('sessions').all().filter((s) => s.date >= k && s.status === 'planned').sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).slice(0, 5);
      if (!list.length) return none('Sin sesiones planificadas. Crea un plan desde el planificador.') + `<div><button class="btn btn-sm" data-go="planner" data-p="plan">${icon('calendar', 13)}Plan de estudio</button></div>`;
      return list.map((s) => li(`<span class="s num">${s.date === k ? 'Hoy' : fmtDate(new Date(s.date))} ${s.start}</span><span class="grow">${esc(s.title)}</span><span class="s">${fmtMin(s.minutes)}</span>`, `data-go="planner" data-p="plan"`)).join('');
    },
  },
  {
    id: 'calendar', title: 'Calendario', icon: 'calendar', size: 's', module: 'planner', kinds: ['exams', 'events', 'tasks'],
    render: () => {
      const d = new Date(); const y = d.getFullYear(), m = d.getMonth();
      const first = new Date(y, m, 1); const startW = (first.getDay() + 6) % 7;
      const days = new Date(y, m + 1, 0).getDate();
      const marks = new Set([...store.col('exams').all().map((x) => dayKey(x.date)), ...store.col('events').all().map((x) => dayKey(x.start)), ...store.col('tasks').all().filter((t) => t.due && t.status !== 'done').map((t) => dayKey(t.due))]);
      let html = `<div class="small muted" style="margin-bottom:6px">${cap(d.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }))}</div><div class="cal-mini">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((x) => `<div class="h">${x}</div>`).join('')}`;
      for (let i = 0; i < startW; i++) html += '<div class="d out"></div>';
      for (let i = 1; i <= days; i++) { const k = dayKey(new Date(y, m, i).getTime()); html += `<div class="d ${i === d.getDate() ? 'today' : ''} ${marks.has(k) ? 'has' : ''}">${i}</div>`; }
      return html + '</div>';
    },
    wire: (el) => on(el, 'click', '.cal-mini', () => nav('planner', { view: 'month' })),
  },
  {
    id: 'favorites', title: 'Favoritos', icon: 'star', size: 'm', kinds: ['docs', 'notes', 'summaries'],
    render: () => {
      const f = [
        ...(registry.enabled('library') ? store.col('docs').all().filter((x) => x.fav).map((x) => ({ ic: 'file', t: x.name, go: 'library', id: x.id })) : []),
        ...(registry.enabled('notes') ? store.col('notes').all().filter((x) => x.fav).map((x) => ({ ic: 'note', t: x.title || 'Sin título', go: 'notes', id: x.id })) : []),
        ...(registry.enabled('summarizer') ? store.col('summaries').all().filter((x) => x.fav).map((x) => ({ ic: 'feather', t: x.title, go: 'summaries', conv: x.convId })) : []),
      ].slice(0, 7);
      if (!f.length) return none('Marca documentos, notas o resúmenes con la estrella.');
      return f.map((x) => li(`${icon(x.ic, 14)}<span class="grow">${esc(x.t)}</span>`, `data-go="${x.go}" ${x.id ? `data-id="${x.id}"` : ''} ${x.conv ? `data-conv="${x.conv}"` : ''}`)).join('');
    },
  },
  {
    id: 'flash', title: 'Flashcards para hoy', icon: 'cards', size: 's', module: 'flashcards', kinds: ['cards'],
    render: () => {
      const all = store.col('cards').all();
      const due = all.filter((c) => isDue(c)).length;
      return `<div class="big-num">${due}</div><div class="muted small" style="margin-bottom:10px">pendientes de ${all.length} tarjetas</div><div style="margin-top:auto"><button class="btn btn-sm ${due ? 'btn-primary' : ''}" data-go="flashcards" data-p="review" ${due ? '' : 'disabled'}>${icon('play', 13)}Repasar</button></div>`;
    },
  },
  {
    id: 'focus', title: 'Concentración', icon: 'timer', size: 's', module: 'focus', kinds: ['focus'],
    render: () => {
      const since = startOfDay() - ((new Date().getDay() + 6) % 7) * DAY;
      const today = store.col('focus').all().filter((f) => f.at >= startOfDay()).reduce((a, f) => a + f.minutes, 0);
      const week = store.col('focus').all().filter((f) => f.at >= since).reduce((a, f) => a + f.minutes, 0);
      const goal = registry.settings('focus').weeklyGoal || 0;
      const lv = xp.enabled() ? `<span class="chip accent">Nivel ${xp.level(xp.state().total)}</span>` : '';
      return `<div class="big-num">${fmtMin(today)}</div><div class="muted small">hoy · ${fmtMin(week)} esta semana ${lv}</div>${goal ? `<div class="bar" style="margin:10px 0"><i style="width:${Math.min(100, (week / goal) * 100)}%"></i></div>` : ''}<div style="margin-top:auto"><button class="btn btn-sm" data-go="focus" data-p="start">${icon('play', 13)}Pomodoro</button></div>`;
    },
  },
  {
    id: 'errors', title: 'Errores recurrentes', icon: 'target', size: 's', module: 'errors', kinds: ['mistakes'],
    render: () => {
      const list = store.col('mistakes').all().filter((m) => m.state !== 'mastered').sort((a, b) => (b.count || 1) - (a.count || 1)).slice(0, 4);
      if (!list.length) return none('Sin errores pendientes.');
      return list.map((m) => li(`<span class="grow">${esc(m.question)}</span><span class="s">×${m.count || 1}</span>`, 'data-go="errors"')).join('');
    },
  },
];

const DEFAULT_LAYOUT = ['quick', 'homework', 'exams', 'tasks', 'summaries', 'docs', 'calendar', 'flash', 'study', 'quicknote', 'favorites', 'focus', 'errors'];
const layout = () => {
  const l = store.meta('dashboard', { widgets: null }).widgets;
  return (l || DEFAULT_LAYOUT.map((id) => ({ id, size: WIDGETS.find((w) => w.id === id).size, hidden: false }))).filter((w) => WIDGETS.some((x) => x.id === w.id));
};
const saveLayout = (l) => store.setMeta('dashboard', { widgets: l });
const usable = (w) => !w.module || registry.enabled(w.module);

let el, editing = false, offs = [];

function greet() {
  const h = new Date().getHours();
  const name = prefs().name;
  return `${h < 6 ? 'Buenas noches' : h < 13 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches'}${name ? ', ' + esc(name) : ''}`;
}

function render() {
  const l = layout();
  const shown = l.filter((w) => (editing || !w.hidden) && usable(WIDGETS.find((x) => x.id === w.id)));
  const date = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  el.innerHTML = `<div class="page">
    <div class="page-head dash-hello"><div><h1>${greet()}</h1><div class="sub">${cap(date)}</div></div>
      <div class="actions">${editing ? `<button class="btn" data-act2="add">${icon('plus', 14)}Añadir widget</button><button class="btn" data-act2="reset">Restablecer</button><button class="btn btn-primary" data-act2="edit">Listo</button>` : `<button class="btn btn-ghost" data-act2="edit">${icon('grid', 14)}Personalizar</button>`}</div></div>
    <button class="dash-search" data-act2="search">${icon('search', 17)}<span>Buscar en todo tu segundo cerebro…</span><span class="kbd hide-sm">Ctrl K</span></button>
    <div class="widgets ${editing ? 'editing' : ''}" id="wgrid">
      ${shown.map((w) => { const def = WIDGETS.find((x) => x.id === w.id); return `<section class="w ${w.size} ${w.hidden ? 'hiddenw' : ''}" data-w="${w.id}" ${editing ? 'draggable="true"' : ''}>
        <div class="w-edit">${['left|Mover antes', 'right|Mover después', 'resize|Cambiar tamaño', (w.hidden ? 'eye|Mostrar' : 'eyeoff|Ocultar'), 'trash|Quitar'].map((s) => { const [ic, t] = s.split('|'); return `<button class="icon-btn" style="width:26px;height:26px" data-wact="${ic}" title="${t}" aria-label="${t}">${icon(ic, 14)}</button>`; }).join('')}</div>
        <div class="w-head">${icon(def.icon, 15)}<h3>${esc(def.title)}</h3></div>
        <div class="w-body" data-body="${w.id}">${skeleton(3)}</div></section>`; }).join('')}
    </div>
    ${shown.length ? '' : empty('grid', 'Tu panel está vacío', 'Añade widgets con “Personalizar”.')}
  </div>`;
  fill(shown);
}

async function fill(shown) {
  for (const w of shown) {
    const def = WIDGETS.find((x) => x.id === w.id);
    const body = el.querySelector(`[data-body="${w.id}"]`);
    const kinds = (def.kinds || []).filter((k) => store.kinds.has(k));
    const go = () => { try { body.innerHTML = def.render(); def.wire?.(body); } catch (e) { console.error(e); body.innerHTML = none('No se pudo mostrar este widget.'); } };
    if (kinds.every((k) => store.col(k).loaded)) go();
    else store.load(kinds).then(() => body.isConnected && go()).catch(() => { body.innerHTML = none('Datos no disponibles ahora mismo.'); });
  }
}

function wire() {
  on(el, 'click', '[data-act2]', (e, b) => {
    const a = b.dataset.act2;
    if (a === 'search') openPalette();
    if (a === 'edit') { editing = !editing; render(); }
    if (a === 'reset') { saveLayout(null); render(); }
    if (a === 'add') {
      const have = new Set(layout().map((w) => w.id));
      const avail = WIDGETS.filter((w) => !have.has(w.id) && usable(w));
      if (!avail.length) return toast('Ya están todos los widgets en el panel.');
      popMenu(b, avail.map((w) => ({ icon: w.icon, label: w.title, run: () => { saveLayout([...layout(), { id: w.id, size: w.size, hidden: false }]); render(); } })));
    }
  });
  on(el, 'click', '[data-wact]', (e, b) => {
    e.stopPropagation();
    const id = b.closest('[data-w]').dataset.w;
    const l = layout();
    const i = l.findIndex((w) => w.id === id);
    const a = b.dataset.wact;
    if (a === 'left' && i > 0) [l[i - 1], l[i]] = [l[i], l[i - 1]];
    if (a === 'right' && i < l.length - 1) [l[i + 1], l[i]] = [l[i], l[i + 1]];
    if (a === 'resize') l[i].size = { s: 'm', m: 'l', l: 's' }[l[i].size];
    if (a === 'eye' || a === 'eyeoff') l[i].hidden = !l[i].hidden;
    if (a === 'trash') l.splice(i, 1);
    saveLayout(l); render();
  });
  on(el, 'click', '[data-go]', (e, r) => {
    if (editing || e.target.closest('input')) return;
    const p = {};
    if (r.dataset.p) p.action = r.dataset.p;
    if (r.dataset.id) p.id = r.dataset.id;
    if (r.dataset.conv) p.conv = r.dataset.conv;
    if (r.dataset.p === 'plan') { delete p.action; p.view = 'plan'; }
    nav(r.dataset.go, p);
  });
  // drag & drop reordering while editing
  let dragId = null;
  on(el, 'dragstart', '[data-w]', (e, w) => { dragId = w.dataset.w; w.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
  on(el, 'dragend', '[data-w]', (e, w) => w.classList.remove('dragging'));
  on(el, 'dragover', '[data-w]', (e) => { if (dragId) e.preventDefault(); });
  on(el, 'drop', '[data-w]', (e, w) => {
    e.preventDefault();
    const to = w.dataset.w;
    if (!dragId || dragId === to) return;
    const l = layout();
    const from = l.findIndex((x) => x.id === dragId);
    const [item] = l.splice(from, 1);
    l.splice(l.findIndex((x) => x.id === to), 0, item);
    dragId = null; saveLayout(l); render();
  });
}

export default {
  mount(root, ctx) {
    ctxRef = ctx; el = root; editing = false;
    render(); wire();
    const re = scheduler(() => { if (!editing && !el.querySelector('#qn:focus')) render(); });
    offs = [bus.on('store:change', ({ kind }) => { if (kind !== 'meta') re(); }), bus.on('modules:change', re)];
  },
  unmount() { offs.forEach((f) => f()); offs = []; },
};
