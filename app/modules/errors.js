// Error notebook: learn from mistakes. Local only — categorisation, stats,
// focused review sessions and conversion to flashcards.
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { on, toast, modal, confirmDialog, empty, fieldHtml, readFields, scheduler } from '../core/ui.js';
import { esc, fmtRel, norm, bus, debounce, truncate } from '../core/util.js';
import { subjectChip, subjectPairs, subjectName, subjects } from '../core/subjects.js';
import { CATEGORIES, STATES } from '../core/mistakes.js';
import { newSrs } from '../core/srs.js';
import * as xp from '../core/xp.js';

const col = () => store.col('mistakes');
const CAT = Object.fromEntries(CATEGORIES);
const STATE = Object.fromEntries(STATES);
let el, ctx, offs = [];
const st = { q: '', subjectId: '', category: '', state: 'open', sort: 'count', review: null, tab: 'list' };

function filtered() {
  const q = norm(st.q);
  return col().all().filter((m) => (!st.subjectId || m.subjectId === st.subjectId) && (!st.category || m.category === st.category)
    && (st.state === 'all' || (st.state === 'open' ? m.state !== 'mastered' : m.state === st.state))
    && (!q || norm(`${m.question} ${m.correct} ${m.explanation} ${m.topic}`).includes(q)))
    .sort(st.sort === 'count' ? (a, b) => (b.count || 1) - (a.count || 1) || b.lastAt - a.lastAt : (a, b) => (b.lastAt || b.createdAt) - (a.lastAt || a.createdAt));
}

async function edit(m = {}) {
  const F = [
    { id: 'question', label: 'Pregunta original', type: 'textarea', rows: 2, value: m.question || '' },
    { id: 'mine', label: 'Mi respuesta', type: 'textarea', rows: 2, value: m.mine || '' },
    { id: 'correct', label: 'Respuesta correcta', type: 'textarea', rows: 2, value: m.correct || '' },
    { id: 'explanation', label: 'Explicación', type: 'textarea', rows: 3, value: m.explanation || '' },
    { id: 'reason', label: 'Motivo del error (con tus palabras)', value: m.reason || '' },
    { id: 'category', label: 'Categoría', type: 'select', value: m.category || 'knowledge', options: CATEGORIES },
    { id: 'subjectId', label: 'Asignatura', type: 'select', value: m.subjectId || '', options: subjectPairs() },
    { id: 'topic', label: 'Tema', value: m.topic || '' },
    { id: 'count', label: 'Veces cometido', type: 'number', min: 1, value: m.count || 1 },
    { id: 'state', label: 'Estado de aprendizaje', type: 'select', value: m.state || 'new', options: STATES },
  ];
  const { value } = await modal({
    title: m.id ? 'Editar error' : 'Nuevo error', wide: true,
    body: `<div class="form-grid">${F.map(fieldHtml).join('')}</div>${m.createdAt ? `<p class="small dim">Registrado ${fmtRel(m.createdAt)}${m.source?.startsWith('exam:') ? ' desde el simulador' : ''}.</p>` : ''}`,
    actions: [...(m.id ? [{ label: 'Eliminar', kind: 'danger', value: 'delete' }] : []), { label: 'Cancelar', value: null }, { label: 'Guardar', kind: 'primary', value: (w) => readFields(w, F) }],
  });
  if (value === 'delete') { if (await confirmDialog('¿Eliminar este error del cuaderno?', { danger: true, ok: 'Eliminar' })) col().remove(m.id); return; }
  if (!value) return;
  if (!value.question.trim()) return toast('Escribe la pregunta.', 'error');
  if (value.state === 'mastered' && m.state !== 'mastered') xp.event('errorMastered');
  col().put({ ...m, ...value, count: Math.max(1, value.count || 1), lastAt: m.lastAt || Date.now() });
}

function listView() {
  const list = filtered();
  return `<div class="lib-tools"><input class="input" id="er-q" placeholder="Buscar…" value="${esc(st.q)}" style="max-width:220px">
    <select class="input" id="er-s" style="width:auto">${subjectPairs('Todas las asignaturas').map(([v, l]) => `<option value="${esc(v)}" ${st.subjectId === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
    <select class="input" id="er-c" style="width:auto"><option value="">Todas las categorías</option>${CATEGORIES.map(([v, l]) => `<option value="${v}" ${st.category === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <select class="input" id="er-st" style="width:auto">${[['open', 'Por dominar'], ['all', 'Todos'], ...STATES].map(([v, l]) => `<option value="${v}" ${st.state === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <select class="input" id="er-o" style="width:auto"><option value="count" ${st.sort === 'count' ? 'selected' : ''}>Más repetidos</option><option value="recent" ${st.sort === 'recent' ? 'selected' : ''}>Recientes</option></select></div>
    ${list.length ? `<div class="list-card">${list.slice(0, 300).map((m) => `<div class="row" data-m="${m.id}" style="align-items:flex-start"><span class="chip ${m.count > 2 ? 'danger' : m.count > 1 ? 'warn' : ''}" title="Veces cometido">×${m.count || 1}</span><div class="grow"><div class="t" style="white-space:normal">${esc(truncate(m.question, 160))}</div><div class="s">${esc(CAT[m.category] || '')} · ${esc(m.topic || '')} · ${fmtRel(m.lastAt || m.createdAt)}</div></div>${subjectChip(m.subjectId)}<span class="chip ${m.state === 'mastered' ? 'ok' : ''}">${STATE[m.state] || 'Nuevo'}</span></div>`).join('')}</div>`
      : empty('target', col().all().length ? 'Nada con estos filtros' : 'Tu cuaderno de errores está vacío', 'Añade errores a mano o actívalos desde el simulador de exámenes. Repasar tus errores es de lo más eficaz para estudiar.', `<button class="btn btn-primary" data-a="new">${icon('plus', 14)}Añadir error</button>`)}`;
}

function statsView() {
  const all = col().all();
  if (!all.length) return empty('chart', 'Sin datos todavía');
  const open = all.filter((m) => m.state !== 'mastered');
  const byCat = CATEGORIES.map(([k, l]) => ({ l, n: open.filter((m) => m.category === k).length })).filter((x) => x.n);
  const maxC = Math.max(1, ...byCat.map((x) => x.n));
  const bySub = subjects().map((s) => ({ l: s.name, n: open.filter((m) => m.subjectId === s.id).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  const maxS = Math.max(1, ...bySub.map((x) => x.n));
  const topics = {};
  open.forEach((m) => { if (m.topic) topics[m.topic] = (topics[m.topic] || 0) + (m.count || 1); });
  return `<div class="stats"><div class="stat"><b>${open.length}</b><span>por dominar</span></div><div class="stat"><b>${all.filter((m) => m.state === 'mastered').length}</b><span>dominados</span></div><div class="stat"><b>${open.filter((m) => (m.count || 1) > 1).length}</b><span>recurrentes</span></div></div>
    <div class="grid2"><div class="card"><div class="card-head"><h3>Por tipo de error</h3></div><div class="hbars">${byCat.map((x) => `<div class="hbar"><span>${x.l}</span><div class="bar"><i style="width:${(x.n / maxC) * 100}%"></i></div><span class="num">${x.n}</span></div>`).join('') || '<p class="small dim">—</p>'}</div></div>
    <div class="card"><div class="card-head"><h3>Por asignatura</h3></div><div class="hbars">${bySub.map((x) => `<div class="hbar"><span>${esc(x.l)}</span><div class="bar"><i style="width:${(x.n / maxS) * 100}%"></i></div><span class="num">${x.n}</span></div>`).join('') || '<p class="small dim">Asigna asignaturas para verlo.</p>'}</div></div></div>
    <div class="card" style="margin-top:14px"><div class="card-head"><h3>Temas con más fallos</h3></div>${Object.entries(topics).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t, n]) => `<div class="mini-row"><span class="grow">${esc(t)}</span><span class="s">${n} fallos</span></div>`).join('') || '<p class="small dim">—</p>'}</div>`;
}

function reviewView() {
  const r = st.review;
  const m = col().get(r.queue[r.i]);
  if (!m) return `<div class="fc-stage">${empty('check', 'Repaso terminado', `${r.ok} de ${r.done} acertados. Los que repitas bien dos veces pasan a dominados.`, '<button class="btn btn-primary" data-a="end">Volver</button>')}</div>`;
  return `<div class="fc-stage"><div style="display:flex;align-items:center;gap:10px;margin-bottom:12px"><button class="btn btn-sm btn-ghost" data-a="end">${icon('left', 14)}Salir</button><div class="bar" style="flex:1"><i style="width:${(r.i / r.queue.length) * 100}%"></i></div><span class="small muted">${r.i + 1}/${r.queue.length}</span></div>
    <div class="fc" style="cursor:default"><span class="kind">${esc(CAT[m.category] || '')} · ×${m.count || 1}${m.subjectId ? ' · ' + esc(subjectName(m.subjectId)) : ''}</span><div class="prose">${esc(m.question)}</div>
    ${r.revealed ? `<div class="ans" style="text-align:left;font-size:15px"><div class="small muted">Tu respuesta anterior: ${esc(m.mine || '—')}</div><div style="margin:8px 0"><b>Correcta:</b> ${esc(m.correct || '')}</div>${m.explanation ? `<div class="small muted">${esc(m.explanation)}</div>` : ''}</div>` : '<textarea class="input" placeholder="Intenta responder antes de ver la solución (opcional)" rows="2" style="font-size:14px"></textarea>'}</div>
    <div style="display:flex;gap:8px;justify-content:center;margin-top:14px">${r.revealed ? `<button class="btn btn-lg" data-rv="0">${icon('x', 15)}Aún no</button><button class="btn btn-lg btn-primary" data-rv="1">${icon('check', 15)}Lo he acertado</button>` : `<button class="btn btn-lg btn-primary" data-a="reveal">Ver solución</button>`}</div></div>`;
}

function render() {
  if (st.review) { el.innerHTML = `<div class="page">${reviewView()}</div>`; return; }
  const open = col().all().filter((m) => m.state !== 'mastered');
  el.innerHTML = `<div class="page"><div class="page-head"><div><h1>Cuaderno de errores</h1><div class="sub">Aprende de lo que fallas: categoriza, repasa y conviértelo en flashcards.</div></div>
    <div class="actions">${open.length ? `<button class="btn btn-primary" data-a="review">${icon('play', 14)}Repasar recurrentes</button>${registry.enabled('flashcards') ? `<button class="btn" data-a="cards">${icon('cards', 14)}Crear flashcards</button>` : ''}` : ''}<button class="btn" data-a="new">${icon('plus', 14)}Añadir</button></div></div>
    <div class="tabs"><button class="${st.tab === 'list' ? 'on' : ''}" data-tab="list">Errores</button><button class="${st.tab === 'stats' ? 'on' : ''}" data-tab="stats">Análisis</button></div>
    ${st.tab === 'list' ? listView() : statsView()}</div>`;
}

function wire() {
  const re = scheduler(() => { if (!st.review && !document.querySelector('.modal-wrap')) render(); });
  offs.push(bus.on('store:change', ({ kind }) => { if (kind === 'mistakes') re(); }));
  on(el, 'click', '[data-tab]', (e, b) => { st.tab = b.dataset.tab; render(); });
  on(el, 'click', '[data-m]', (e, r) => edit(col().get(r.dataset.m)));
  on(el, 'input', '#er-q', debounce((e) => { st.q = e.target.value; render(); const i = el.querySelector('#er-q'); i.focus(); i.selectionStart = i.selectionEnd = i.value.length; }, 150));
  on(el, 'change', '#er-s,#er-c,#er-st,#er-o', (e, s) => { st[{ 'er-s': 'subjectId', 'er-c': 'category', 'er-st': 'state', 'er-o': 'sort' }[s.id]] = s.value; render(); });
  on(el, 'click', '[data-rv]', (e, b) => {
    const r = st.review; const m = col().get(r.queue[r.i]);
    const ok = b.dataset.rv === '1';
    const streak = ok ? (m.streak || 0) + 1 : 0;
    const mastered = streak >= 2;
    col().patch(m.id, { streak, state: mastered ? 'mastered' : 'learning', reviewedAt: Date.now() });
    if (mastered && m.state !== 'mastered') xp.event('errorMastered');
    r.done++; if (ok) r.ok++; r.i++; r.revealed = false; render();
  });
  on(el, 'click', '[data-a]', async (e, b) => {
    const a = b.dataset.a;
    if (a === 'new') edit();
    if (a === 'reveal') { st.review.revealed = true; render(); }
    if (a === 'end') { st.review = null; render(); }
    if (a === 'review') {
      const queue = filtered().filter((m) => m.state !== 'mastered').sort((x, y) => (y.count || 1) - (x.count || 1)).slice(0, 25).map((m) => m.id);
      if (!queue.length) return toast('No hay errores pendientes con estos filtros.');
      st.review = { queue, i: 0, revealed: false, done: 0, ok: 0 }; render();
    }
    if (a === 'cards') {
      const list = filtered().filter((m) => m.state !== 'mastered' && m.correct);
      if (!list.length) return toast('No hay errores con respuesta correcta para convertir.');
      ctx.navigate('flashcards', { fromMistakes: list.map((m) => ({ type: 'qa', front: m.question, back: [m.correct, m.explanation].filter(Boolean).join('\n\n'), topic: m.topic || 'Errores', subjectId: m.subjectId || '', sourceMistakeId: m.id, options: [], answer: null })) });
    }
  });
}

export default {
  mount(root, c) { el = root; ctx = c; st.review = null; wire(); this.onParams(c.params || {}); },
  onParams(p) { render(); if (p.id && col().get(p.id)) edit(col().get(p.id)); },
  unmount() { offs.forEach((f) => f()); offs = []; },
};
