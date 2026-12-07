// Flashcards with local spaced repetition (core/srs.js). Claude is only used to
// GENERATE cards (one batched call); reviewing never calls the AI.
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { on, toast, modal, confirmDialog, empty, fieldHtml, readFields, virtualList, scheduler, popMenu } from '../core/ui.js';
import { esc, uid, dayKey, startOfDay, DAY, norm, bus, debounce, truncate, sum } from '../core/util.js';
import { schedule, previewInterval, isDue, mastery, isWeak, newSrs, GRADES } from '../core/srs.js';
import { renderMarkdown } from '../core/markdown.js';
import { ask, errorText, SAFETY, wrapDocs, status as aiStatus } from '../core/ai.js';
import { docText } from '../core/docs.js';
import { stripHl } from '../core/budget.js';
import { subjectChip, subjectPairs, subjectName, subjects } from '../core/subjects.js';
import * as xp from '../core/xp.js';

const cards = () => store.col('cards');
let el, ctx, offs = [];
const st = { tab: 'decks', q: '', filter: { subjectId: '', topic: '', weak: false }, session: null };
const TYPES = { qa: 'Pregunta', definition: 'Definición', cloze: 'Completar', tf: 'Verdadero/Falso', mcq: 'Opción múltiple', formula: 'Fórmula', vocab: 'Vocabulario' };

const stats = () => store.meta('fcStats', { byDay: {} });
function logReview(correct) {
  const s = stats(); const k = dayKey();
  const d = s.byDay[k] || { n: 0, ok: 0 };
  const byDay = { ...s.byDay, [k]: { n: d.n + 1, ok: d.ok + (correct ? 1 : 0) } };
  for (const key of Object.keys(byDay).sort().slice(0, -120)) delete byDay[key];
  store.setMeta('fcStats', { byDay });
}
const newToday = () => cards().all().filter((c) => c.srs?.firstAt && startOfDay(c.srs.firstAt) === startOfDay()).length;

// ---------- queue ----------
function buildQueue(f = st.filter) {
  const limitNew = Math.max(0, (registry.settings('flashcards').dailyNew ?? 20) - newToday());
  const pool = cards().all().filter((c) => (!f.subjectId || c.subjectId === f.subjectId) && (!f.topic || c.topic === f.topic) && (!f.weak || isWeak(c)) && (!f.doc || c.sourceDocId === f.doc));
  const due = pool.filter((c) => c.srs?.last && isDue(c)).sort((a, b) => (a.srs.due || 0) - (b.srs.due || 0));
  const fresh = pool.filter((c) => !c.srs?.last).slice(0, f.weak ? 999 : limitNew);
  return [...due, ...fresh].map((c) => c.id);
}

// ---------- views ----------
function decksView() {
  const all = cards().all();
  if (!all.length) return empty('cards', 'Aún no tienes flashcards', 'Créalas a mano o genéralas con Claude desde tus apuntes y resúmenes.', `<div style="display:flex;gap:8px"><button class="btn btn-primary" data-a="generate">${icon('wand', 14)}Generar con Claude</button><button class="btn" data-a="new">${icon('plus', 14)}Crear tarjeta</button></div>`);
  const groups = new Map();
  for (const c of all) { const k = (c.subjectId || '') + '|' + (c.topic || ''); groups.set(k, [...(groups.get(k) || []), c]); }
  const dueAll = buildQueue({}).length;
  return `<div class="stats"><div class="stat"><b>${dueAll}</b><span>para repasar hoy</span></div><div class="stat"><b>${all.length}</b><span>tarjetas</span></div><div class="stat"><b>${all.filter((c) => mastery(c) >= 1).length}</b><span>dominadas</span></div><div class="stat"><b>${all.filter(isWeak).length}</b><span>que no dominas</span></div></div>
    <div class="lib-tools"><button class="btn btn-primary" data-a="review-all" ${dueAll ? '' : 'disabled'}>${icon('play', 14)}Repasar todo (${dueAll})</button>${all.some(isWeak) ? `<button class="btn" data-a="review-weak">${icon('target', 14)}Repasar las que fallo</button>` : ''}<button class="btn" data-a="generate">${icon('wand', 14)}Generar con Claude</button><button class="btn" data-a="new">${icon('plus', 14)}Crear</button></div>
    <div class="grid3">${[...groups.entries()].sort((a, b) => b[1].length - a[1].length).map(([k, cs]) => {
      const [sid, topic] = k.split('|');
      const due = buildQueue({ subjectId: sid, topic }).length;
      const m = Math.round((sum(cs.map(mastery)) / cs.length) * 100);
      return `<div class="card" style="cursor:pointer" data-deck="${esc(k)}"><div class="card-head"><h3>${esc(topic || subjectName(sid) || 'General')}</h3><span class="act">${subjectChip(sid)}</span></div><div class="small muted">${cs.length} tarjetas · ${due} para hoy</div><div class="bar" style="margin-top:10px"><i style="width:${m}%"></i></div><div class="small dim" style="margin-top:4px">Dominio ${m} %</div></div>`;
    }).join('')}</div>`;
}

function clozeFront(t) { return esc(t).replace(/\{\{([^}]+)\}\}/g, '<span class="chip accent">[ … ]</span>'); }
function clozeBack(t) { return esc(t).replace(/\{\{([^}]+)\}\}/g, '<mark>$1</mark>'); }

function reviewView() {
  const s = st.session;
  if (!s) return '';
  const id = s.queue[s.i];
  if (!id) {
    const acc = s.done ? Math.round((s.ok / s.done) * 100) : 0;
    return `<div class="fc-stage">${empty('check', 'Sesión terminada', `${s.done} repasos · ${acc} % de aciertos. Las tarjetas falladas volverán pronto.`, `<button class="btn btn-primary" data-a="back">Volver</button>`)}</div>`;
  }
  const c = cards().get(id);
  if (!c) { s.i++; return reviewView(); }
  const front = c.type === 'cloze' ? clozeFront(c.front) : renderMarkdown(c.front);
  const back = c.type === 'cloze' ? clozeBack(c.front) + (c.back ? `<div class="small muted" style="margin-top:8px">${renderMarkdown(c.back)}</div>` : '') : renderMarkdown(c.back || '');
  let body;
  if (c.type === 'mcq' && Array.isArray(c.options)) {
    body = `<div class="fc" style="cursor:default"><span class="kind">${TYPES[c.type]}</span><div class="prose">${front}</div></div><div style="margin-top:12px">${c.options.map((o, i) => `<button class="opt ${s.picked != null ? (i === Number(c.answer) ? 'right' : i === s.picked ? 'wrong' : '') : ''}" data-pick="${i}" ${s.picked != null ? 'disabled' : ''}><b>${'ABCDEF'[i]}</b> ${esc(o)}</button>`).join('')}</div>`;
  } else if (c.type === 'tf') {
    body = `<div class="fc" style="cursor:default"><span class="kind">${TYPES[c.type]}</span><div class="prose">${front}</div></div><div class="grid2" style="margin-top:12px">${[[true, 'Verdadero'], [false, 'Falso']].map(([v, l]) => `<button class="opt ${s.picked != null ? (v === (c.answer === true || c.answer === 'true') ? 'right' : v === s.picked ? 'wrong' : '') : ''}" data-tf="${v}" ${s.picked != null ? 'disabled' : ''}>${l}</button>`).join('')}</div>`;
  } else {
    body = `<div class="fc" data-a="reveal"><span class="kind">${TYPES[c.type] || 'Tarjeta'}${c.topic ? ' · ' + esc(c.topic) : ''}</span><div class="prose" style="font-size:${c.type === 'formula' ? '20px' : '18px'}">${front}</div>${s.revealed ? `<div class="ans prose">${back}</div>` : '<div class="small dim">Pulsa o usa espacio para ver la respuesta</div>'}</div>`;
  }
  const auto = (c.type === 'mcq' || c.type === 'tf') && s.picked != null;
  const showGrades = s.revealed || auto;
  return `<div class="fc-stage"><div style="display:flex;align-items:center;gap:10px;margin-bottom:12px"><button class="btn btn-sm btn-ghost" data-a="back">${icon('left', 14)}Salir</button><div class="bar" style="flex:1"><i style="width:${(s.i / s.queue.length) * 100}%"></i></div><span class="small muted num">${s.i + 1}/${s.queue.length}</span><button class="icon-btn" data-a="edit-cur" title="Editar tarjeta">${icon('edit', 15)}</button></div>
    ${body}
    ${auto && c.back ? `<div class="card prose small" style="margin-top:10px">${renderMarkdown(c.back)}</div>` : ''}
    ${showGrades ? `<div class="grade-row">${GRADES.map((g) => `<button class="btn ${g.g === (auto ? (s.correct ? 2 : 0) : 2) ? 'btn-primary' : ''}" data-grade="${g.g}">${g.label}<small>${previewInterval(c.srs, g.g)} · ${g.key}</small></button>`).join('')}</div>` : ''}</div>`;
}

function listView() {
  const q = norm(st.q);
  const list = cards().all().filter((c) => !q || norm(c.front + ' ' + c.back + ' ' + (c.topic || '')).includes(q)).sort((a, b) => b.updatedAt - a.updatedAt);
  return `<div class="lib-tools"><input class="input" id="fc-q" placeholder="Buscar tarjetas…" value="${esc(st.q)}"><button class="btn btn-primary" data-a="new">${icon('plus', 14)}Crear</button><button class="btn" data-a="generate">${icon('wand', 14)}Generar</button></div>
    ${list.length ? `<div class="list-card"><div id="fc-list" style="max-height:calc(100vh - 260px)"></div></div>` : empty('cards', 'Sin tarjetas')}`;
}
const cardRow = (c) => `<div class="row" data-card="${c.id}" style="height:50px"><span class="chip" style="width:92px;justify-content:center">${TYPES[c.type] || c.type}</span><div class="grow"><div class="t">${esc(truncate(c.front.replace(/\{\{|\}\}/g, ''), 120))}</div><div class="s">${esc(truncate(c.back || '', 120))}</div></div>${isWeak(c) ? '<span class="chip danger">Fallo</span>' : ''}<span class="small dim num" style="width:70px;text-align:right">${c.srs?.reps ? Math.round(mastery(c) * 100) + ' %' : 'nueva'}</span></div>`;

function statsView() {
  const all = cards().all();
  const by = stats().byDay;
  const days = Array.from({ length: 14 }, (_, i) => dayKey(Date.now() - (13 - i) * DAY));
  const max = Math.max(1, ...days.map((d) => by[d]?.n || 0));
  const last30 = Object.entries(by).filter(([k]) => k >= dayKey(Date.now() - 30 * DAY)).map(([, v]) => v);
  const ret = sum(last30.map((v) => v.n)) ? Math.round((sum(last30.map((v) => v.ok)) / sum(last30.map((v) => v.n))) * 100) : null;
  const subj = subjects().map((s) => { const cs = all.filter((c) => c.subjectId === s.id); return { s, n: cs.length, m: cs.length ? sum(cs.map(mastery)) / cs.length : 0 }; }).filter((x) => x.n);
  const weak = all.filter(isWeak).sort((a, b) => (b.srs?.lapses || 0) - (a.srs?.lapses || 0)).slice(0, 12);
  return `<div class="stats"><div class="stat"><b>${ret ?? '—'}${ret != null ? ' %' : ''}</b><span>aciertos (30 días)</span></div><div class="stat"><b>${sum(last30.map((v) => v.n))}</b><span>repasos (30 días)</span></div><div class="stat"><b>${all.filter((c) => mastery(c) >= 1).length}/${all.length}</b><span>dominadas</span></div><div class="stat"><b>${cards().all().filter((c) => c.srs?.due && c.srs.due < startOfDay() + 8 * DAY && c.srs.due > Date.now()).length}</b><span>próximos 7 días</span></div></div>
    <div class="grid2"><div class="card"><div class="card-head"><h3>Repasos por día</h3></div><div class="vbars">${days.map((d) => `<div class="vb ${d === dayKey() ? 'today' : ''}" title="${d}: ${by[d]?.n || 0}"><i style="height:${((by[d]?.n || 0) / max) * 100}%"></i><span>${Number(d.slice(8))}</span></div>`).join('')}</div></div>
    <div class="card"><div class="card-head"><h3>Dominio por asignatura</h3></div>${subj.length ? `<div class="hbars">${subj.map((x) => `<div class="hbar"><span>${esc(x.s.name)}</span><div class="bar"><i style="width:${x.m * 100}%"></i></div><span class="num">${Math.round(x.m * 100)} %</span></div>`).join('')}</div>` : '<p class="small dim">Asigna asignaturas a tus tarjetas para ver su dominio.</p>'}</div></div>
    <div class="card" style="margin-top:14px"><div class="card-head"><h3>Conceptos que aún no dominas</h3>${weak.length ? `<span class="act"><button class="btn btn-sm" data-a="review-weak">Repasarlos</button></span>` : ''}</div>${weak.length ? weak.map((c) => `<div class="mini-row" data-card="${c.id}"><span class="grow">${esc(truncate(c.front.replace(/\{\{|\}\}/g, ''), 100))}</span><span class="s">${c.srs.lapses} fallos</span></div>`).join('') : '<p class="small dim">Nada por ahora.</p>'}</div>`;
}

function render() {
  if (st.session) { el.innerHTML = `<div class="page">${reviewView()}</div>`; return; }
  const tabs = [['decks', 'Mazos'], ['list', 'Tarjetas'], ['stats', 'Estadísticas']];
  el.innerHTML = `<div class="page"><div class="page-head"><div><h1>Flashcards</h1><div class="sub">Repetición espaciada calculada en tu dispositivo.</div></div></div>
    <div class="tabs">${tabs.map(([k, l]) => `<button class="${st.tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
    ${st.tab === 'decks' ? decksView() : st.tab === 'list' ? listView() : statsView()}</div>`;
  if (st.tab === 'list') {
    const box = el.querySelector('#fc-list');
    if (box) { const q = norm(st.q); virtualList(box, { rowH: 52, render: cardRow }).update(cards().all().filter((c) => !q || norm(c.front + ' ' + c.back + ' ' + (c.topic || '')).includes(q)).sort((a, b) => b.updatedAt - a.updatedAt)); }
  }
}

// ---------- editing ----------
async function editCard(c = {}) {
  c = { type: 'qa', ...c };
  const { value } = await modal({
    title: c.id ? 'Editar tarjeta' : 'Nueva tarjeta', wide: true,
    body: `<div class="form-grid">
      ${fieldHtml({ id: 'type', label: 'Tipo', type: 'select', value: c.type, options: Object.entries(TYPES) })}
      ${fieldHtml({ id: 'subjectId', label: 'Asignatura', type: 'select', value: c.subjectId || '', options: subjectPairs() })}
      ${fieldHtml({ id: 'topic', label: 'Tema / mazo', value: c.topic || '' })}
      ${fieldHtml({ id: 'front', label: 'Anverso (pregunta). Para completar usa {{respuesta}}', type: 'textarea', rows: 3, value: c.front || '' })}
      ${fieldHtml({ id: 'back', label: 'Reverso (respuesta / explicación)', type: 'textarea', rows: 3, value: c.back || '' })}
      ${fieldHtml({ id: 'options', label: 'Opciones (solo opción múltiple, una por línea)', type: 'textarea', rows: 3, value: (c.options || []).join('\n') })}
      ${fieldHtml({ id: 'answer', label: 'Respuesta correcta (nº de opción desde 1, o verdadero/falso)', value: c.type === 'mcq' ? Number(c.answer) + 1 : c.type === 'tf' ? (c.answer === true || c.answer === 'true' ? 'verdadero' : 'falso') : '' })}
    </div>`,
    actions: [...(c.id ? [{ label: 'Eliminar', kind: 'danger', value: 'delete' }, { label: 'Reiniciar progreso', value: 'reset' }] : []), { label: 'Cancelar', value: null }, { label: 'Guardar', kind: 'primary', value: (w) => readFields(w, ['type', 'subjectId', 'topic', 'front', 'back', 'options', 'answer'].map((id) => ({ id }))) }],
  });
  if (value === 'delete') { if (await confirmDialog('¿Eliminar la tarjeta?', { danger: true, ok: 'Eliminar' })) cards().remove(c.id); return; }
  if (value === 'reset') { cards().patch(c.id, { srs: newSrs() }); return; }
  if (!value) return;
  if (!value.front.trim()) return toast('El anverso no puede estar vacío.', 'error');
  const options = value.options.split('\n').map((x) => x.trim()).filter(Boolean);
  const answer = value.type === 'mcq' ? Math.max(0, (Number(value.answer) || 1) - 1) : value.type === 'tf' ? /^v|true|s[ií]/i.test(value.answer) : null;
  return cards().put({ ...c, ...value, options, answer, srs: c.srs || newSrs() });
}

// ---------- AI generation ----------
async function generateDialog(pre = {}) {
  if (!aiStatus().ready) return toast('Claude no está disponible en esta vista. Puedes crear tarjetas a mano.', 'error', 5000);
  await store.load(['docs', 'summaries', 'mistakes'].filter((k) => store.kinds.has(k)));
  const docs = registry.enabled('library') ? store.col('docs').all().filter((d) => d.status === 'ready') : [];
  const sums = registry.enabled('summarizer') ? store.col('summaries').all() : [];
  const srcOpts = [['', '— Texto pegado —'], ...sums.map((s) => ['s:' + s.id, 'Resumen: ' + s.title]), ...docs.map((d) => ['d:' + d.id, 'Documento: ' + d.name])];
  const preSrc = pre.summaryId ? 's:' + pre.summaryId : pre.docId ? 'd:' + pre.docId : '';
  const { value } = await modal({
    title: 'Generar flashcards con Claude', wide: true,
    body: `<div class="form-grid">
      ${fieldHtml({ id: 'src', label: 'Fuente', type: 'select', value: preSrc, options: srcOpts })}
      ${fieldHtml({ id: 'count', label: 'Número de tarjetas', type: 'number', value: 15, min: 3, max: 60 })}
      ${fieldHtml({ id: 'subjectId', label: 'Asignatura', type: 'select', value: '', options: subjectPairs() })}
      ${fieldHtml({ id: 'topic', label: 'Tema / mazo', value: '' })}
      ${fieldHtml({ id: 'text', label: 'Texto (si eliges “Texto pegado”)', type: 'textarea', rows: 4 })}
    </div>
    <div class="lbl">Tipos</div><div style="display:flex;gap:12px;flex-wrap:wrap">${Object.entries(TYPES).map(([k, l]) => `<label class="check-row"><input type="checkbox" name="types" value="${k}" ${['qa', 'definition', 'cloze', 'mcq'].includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div>`,
    actions: [{ label: 'Cancelar', value: null }, { label: 'Generar', kind: 'primary', value: (w) => ({ ...readFields(w, [{ id: 'src' }, { id: 'count', type: 'number' }, { id: 'subjectId' }, { id: 'topic' }, { id: 'text' }]), types: [...w.querySelectorAll('[name=types]:checked')].map((i) => i.value) }) }],
  });
  if (!value) return;
  let source = value.text, name = 'Texto', srcRef = {};
  if (value.src.startsWith('s:')) { const s = store.col('summaries').get(value.src.slice(2)); const v = s.versions[s.current ?? s.versions.length - 1]; source = stripHl(v.pages.join('\n\n')); name = s.title; srcRef = { sourceSummaryId: s.id }; if (!value.subjectId) value.subjectId = s.subjectId || ''; }
  if (value.src.startsWith('d:')) { const d = store.col('docs').get(value.src.slice(2)); source = (await docText(d.id)).slice(0, 120000); name = d.name; srcRef = { sourceDocId: d.id }; if (!value.subjectId) value.subjectId = d.subjectId || ''; }
  if (!source?.trim()) return toast('No hay texto de origen.', 'error');
  const types = value.types.length ? value.types : ['qa'];
  const prog = toast('Generando tarjetas con Claude…', 'info', 2500);
  try {
    const out = await ask(`Crea ${value.count} flashcards de estudio de alta calidad a partir del material. Tipos permitidos: ${types.join(', ')} (reparte entre ellos).
Reglas: una idea por tarjeta; preguntas precisas; respuestas breves; no inventes datos que no estén en el material; idioma del material.
- qa/definition/formula/vocab: "front" pregunta o término, "back" respuesta.
- cloze: "front" es una frase con la parte a recordar entre {{dobles llaves}}, "back" una explicación breve opcional.
- tf: "front" una afirmación, "answer" true o false, "back" justificación breve.
- mcq: "front" la pregunta, "options" 4 opciones, "answer" índice (0-3) de la correcta, "back" explicación breve.
Responde solo con un array JSON: [{"type","front","back","options","answer","topic"}].
${SAFETY}

${wrapDocs([{ id: 'src', name, text: source }])}`, { task: 'main', json: true });
    if (!Array.isArray(out) || !out.length) throw { code: 'invalid_json' };
    const clean = out.filter((c) => c && typeof c.front === 'string' && c.front.trim()).map((c) => ({ type: TYPES[c.type] ? c.type : 'qa', front: String(c.front), back: String(c.back ?? ''), options: Array.isArray(c.options) ? c.options.map(String).slice(0, 6) : [], answer: c.type === 'tf' ? c.answer === true || c.answer === 'true' : Number(c.answer) || 0, topic: value.topic || String(c.topic || '') }));
    await previewGenerated(clean, { subjectId: value.subjectId, ...srcRef });
  } catch (e) { toast(errorText(e), 'error', 5000); }
}
async function previewGenerated(list, extra) {
  const { value } = await modal({
    title: `Revisa ${list.length} tarjetas generadas`, wide: true,
    body: `<p class="small muted">Desmarca las que no quieras guardar. Podrás editarlas después.</p><div class="rows" style="max-height:55vh;overflow:auto">${list.map((c, i) => `<label class="row" style="align-items:flex-start"><input type="checkbox" checked data-i="${i}" style="margin-top:4px"><div class="grow"><div class="t" style="white-space:normal">${esc(c.front)}</div><div class="s" style="white-space:normal">${c.type === 'mcq' ? esc(c.options.map((o, j) => (j === c.answer ? '✓ ' : '') + o).join(' · ')) : c.type === 'tf' ? (c.answer ? 'Verdadero' : 'Falso') : esc(c.back)}</div></div><span class="chip">${TYPES[c.type]}</span></label>`).join('')}</div>`,
    actions: [{ label: 'Descartar', value: null }, { label: 'Guardar seleccionadas', kind: 'primary', value: (w) => [...w.querySelectorAll('[data-i]:checked')].map((i) => +i.dataset.i) }],
  });
  if (!value?.length) return;
  for (const i of value) cards().put({ ...list[i], ...extra, srs: newSrs() });
  toast(`${value.length} tarjetas guardadas`, 'ok');
  st.tab = 'decks'; render();
}

// ---------- review handling ----------
function startReview(filter) {
  const queue = buildQueue(filter);
  if (!queue.length) return toast('No hay tarjetas pendientes con este filtro.');
  st.session = { queue, i: 0, revealed: false, picked: null, correct: null, done: 0, ok: 0 };
  render();
}
function grade(g) {
  const s = st.session;
  const c = cards().get(s.queue[s.i]);
  if (!c) return;
  const srs = schedule(c.srs || newSrs(), g);
  if (!c.srs?.firstAt) srs.firstAt = Date.now(); else srs.firstAt = c.srs.firstAt;
  cards().patch(c.id, { srs });
  const correct = g >= 2 || (g === 1 && s.correct !== false);
  logReview(correct);
  xp.event('review');
  s.done++; if (correct) s.ok++;
  if (g === 0 && s.queue.length - s.i < 40) s.queue.push(c.id); // see it again this session
  s.i++; s.revealed = false; s.picked = null; s.correct = null;
  render();
}

function wire() {
  const re = scheduler(() => { if (!st.session && !document.querySelector('.modal-wrap')) render(); });
  offs.push(bus.on('store:change', ({ kind }) => { if (kind === 'cards') re(); }));
  on(el, 'click', '[data-tab]', (e, b) => { st.tab = b.dataset.tab; render(); });
  on(el, 'click', '[data-deck]', (e, d) => { const [subjectId, topic] = d.dataset.deck.split('|'); startReview({ subjectId, topic }); });
  on(el, 'click', '[data-card]', (e, r) => editCard(cards().get(r.dataset.card)));
  on(el, 'input', '#fc-q', debounce((e) => { st.q = e.target.value; render(); const i = el.querySelector('#fc-q'); i.focus(); i.selectionStart = i.selectionEnd = i.value.length; }, 150));
  on(el, 'click', '[data-grade]', (e, b) => grade(Number(b.dataset.grade)));
  on(el, 'click', '[data-pick]', (e, b) => { const s = st.session; const c = cards().get(s.queue[s.i]); s.picked = Number(b.dataset.pick); s.correct = s.picked === Number(c.answer); render(); });
  on(el, 'click', '[data-tf]', (e, b) => { const s = st.session; const c = cards().get(s.queue[s.i]); s.picked = b.dataset.tf === 'true'; s.correct = s.picked === (c.answer === true || c.answer === 'true'); render(); });
  on(el, 'click', '[data-a]', (e, b) => {
    const a = b.dataset.a;
    if (a === 'reveal' && st.session) { st.session.revealed = true; render(); }
    if (a === 'back') { st.session = null; render(); }
    if (a === 'new') editCard();
    if (a === 'generate') generateDialog();
    if (a === 'review-all') startReview({});
    if (a === 'review-weak') startReview({ weak: true });
    if (a === 'edit-cur') { const s = st.session; editCard(cards().get(s.queue[s.i])).then(() => render()); }
  });
  const key = (e) => {
    if (!st.session || !el.isConnected || document.querySelector('.modal-wrap') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    const s = st.session;
    if (e.key === ' ' && !s.revealed) { e.preventDefault(); s.revealed = true; render(); }
    else if (/^[1-4]$/.test(e.key) && (s.revealed || s.picked != null)) grade(Number(e.key) - 1);
  };
  addEventListener('keydown', key);
  offs.push(() => removeEventListener('keydown', key));
}

export default {
  mount(root, c) { el = root; ctx = c; st.session = null; wire(); this.onParams(c.params || {}); },
  onParams(p) {
    render();
    if (p.action === 'review') startReview({});
    if (p.action === 'newCard') editCard();
    if (p.action === 'generate') generateDialog(p);
    if (p.doc) startReview({ doc: p.doc });
    if (p.id && cards().get(p.id)) editCard(cards().get(p.id));
    if (p.fromMistakes) previewGenerated(p.fromMistakes, {});
  },
  unmount() { offs.forEach((f) => f()); offs = []; },
};
