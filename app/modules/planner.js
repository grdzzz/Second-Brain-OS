// Academic planner: tasks (Kanban/list, subtasks, priority, estimate), calendar
// (week/month), exams with topics, weekly class schedule and an adaptive study
// plan computed locally (core/plan.js) — no AI needed.
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { on, toast, modal, popMenu, confirmDialog, formDialog, empty, fieldHtml, readFields, scheduler } from '../core/ui.js';
import { cap, esc, uid, fmtDue, fmtDate, fmtMin, dayKey, parseDayKey, startOfDay, DAY, bus } from '../core/util.js';
import { subjectChip, subjectPairs, subjectColor } from '../core/subjects.js';
import { buildPlan, missed, DEFAULT_AVAIL } from '../core/plan.js';
import { isWeak } from '../core/srs.js';
import * as xp from '../core/xp.js';

const tasks = () => store.col('tasks');
const events = () => store.col('events');
const exams = () => store.col('exams');
const sessions = () => store.col('sessions');
let el, ctx, offs = [];
const st = { tab: 'tasks', taskView: 'kanban', cal: 'week', anchor: startOfDay(), showDone: false };
try { Object.assign(st, JSON.parse(localStorage.getItem('sb-plan') || '{}'), { anchor: startOfDay() }); } catch {}
const persist = () => { try { localStorage.setItem('sb-plan', JSON.stringify({ tab: st.tab, taskView: st.taskView, cal: st.cal })); } catch {} };

const PRIO = { high: ['Alta', 'prio-high'], med: ['Media', 'prio-med'], low: ['Baja', 'prio-low'] };
const STATUS = [['todo', 'Pendiente'], ['doing', 'En curso'], ['done', 'Hecho']];
const WD = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const toInputDate = (t) => (t ? dayKey(t) : '');
const toInputDT = (t) => (t ? `${dayKey(t)}T${new Date(t).toTimeString().slice(0, 5)}` : '');
const fromInputDate = (v) => (v ? parseDayKey(v) + 12 * 3600000 : null);
const fromInputDT = (v) => (v ? new Date(v).getTime() : null);
const planMeta = () => store.meta('planner', { avail: DEFAULT_AVAIL, startHour: {} });

// ---------- dialogs ----------
async function editTask(t = {}, defaults = {}) {
  t = { status: 'todo', priority: 'med', subtasks: [], ...defaults, ...t };
  const { value } = await modal({
    title: t.id ? 'Editar tarea' : 'Nueva tarea', wide: true,
    body: `<div class="form-grid">
      ${fieldHtml({ id: 'title', label: 'Título', value: t.title || '' })}
      ${fieldHtml({ id: 'kind', label: 'Tipo', type: 'select', value: t.kind || 'task', options: [['task', 'Tarea'], ['deliverable', 'Entrega'], ['project', 'Proyecto']] })}
      ${fieldHtml({ id: 'due', label: 'Fecha límite', type: 'date', value: toInputDate(t.due) })}
      ${fieldHtml({ id: 'priority', label: 'Prioridad', type: 'select', value: t.priority, options: [['high', 'Alta'], ['med', 'Media'], ['low', 'Baja']] })}
      ${fieldHtml({ id: 'status', label: 'Estado', type: 'select', value: t.status, options: STATUS })}
      ${fieldHtml({ id: 'estimate', label: 'Tiempo estimado (min)', type: 'number', value: t.estimate || '', min: 0 })}
      ${fieldHtml({ id: 'subjectId', label: 'Asignatura', type: 'select', value: t.subjectId || '', options: subjectPairs() })}
      ${fieldHtml({ id: 'project', label: 'Proyecto', value: t.project || '', placeholder: 'Opcional' })}
      ${fieldHtml({ id: 'notes', label: 'Notas', type: 'textarea', rows: 3, value: t.notes || '' })}
      ${fieldHtml({ id: 'subtasks', label: 'Subtareas (una por línea; empieza con [x] si está hecha)', type: 'textarea', rows: 4, value: (t.subtasks || []).map((s) => (s.done ? '[x] ' : '') + s.title).join('\n') })}
    </div>`,
    actions: [...(t.id ? [{ label: 'Eliminar', kind: 'danger', value: 'delete' }] : []), { label: 'Cancelar', value: null }, { label: 'Guardar', kind: 'primary', value: (w) => readFields(w, ['title', 'kind', 'due', 'priority', 'status', 'estimate', 'subjectId', 'project', 'notes', 'subtasks'].map((id) => ({ id, type: id === 'estimate' ? 'number' : 'text' }))) }],
  });
  if (value === 'delete') { if (await confirmDialog('¿Eliminar esta tarea?', { danger: true, ok: 'Eliminar' })) tasks().remove(t.id); return; }
  if (!value) return;
  if (!value.title.trim()) return toast('La tarea necesita un título.', 'error');
  const subtasks = value.subtasks.split('\n').map((l) => l.trim()).filter(Boolean).map((l, i) => ({ id: t.subtasks?.[i]?.id || uid('st'), done: /^\[x\]/i.test(l), title: l.replace(/^\[[ x]\]\s*/i, '') }));
  const wasDone = t.status === 'done';
  tasks().put({ ...t, ...value, title: value.title.trim(), due: fromInputDate(value.due), subtasks, doneAt: value.status === 'done' ? t.doneAt || Date.now() : null });
  if (value.status === 'done' && !wasDone) xp.event('task');
}

async function editEvent(e = {}, defaults = {}) {
  e = { kind: 'event', ...defaults, ...e };
  const v = await formDialog(e.id ? 'Editar evento' : e.kind === 'class' ? 'Nueva clase' : 'Nuevo evento', e.kind === 'class' ? [
    { id: 'title', label: 'Asignatura / clase', value: e.title || '', required: true },
    { id: 'weekday', label: 'Día', type: 'select', value: String(e.weekday ?? 1), options: [1, 2, 3, 4, 5, 6, 0].map((d) => [String(d), WD[d]]) },
    { id: 'startT', label: 'Inicio', type: 'time', value: e.startT || '09:00' },
    { id: 'endT', label: 'Fin', type: 'time', value: e.endT || '10:00' },
    { id: 'location', label: 'Aula', value: e.location || '' },
    { id: 'subjectId', label: 'Asignatura vinculada', type: 'select', value: e.subjectId || '', options: subjectPairs() },
  ] : [
    { id: 'title', label: 'Título', value: e.title || '', required: true },
    { id: 'start', label: 'Inicio', type: 'datetime-local', value: toInputDT(e.start), required: true },
    { id: 'end', label: 'Fin', type: 'datetime-local', value: toInputDT(e.end) },
    { id: 'subjectId', label: 'Asignatura', type: 'select', value: e.subjectId || '', options: subjectPairs() },
    { id: 'location', label: 'Lugar', value: e.location || '' },
  ]);
  if (!v) return;
  if (e.kind === 'class') events().put({ ...e, ...v, weekday: Number(v.weekday) });
  else events().put({ ...e, ...v, start: fromInputDT(v.start), end: fromInputDT(v.end) });
}

const topicsToText = (ts) => (ts || []).map((t) => `${t.name} ; ${t.difficulty || 3} ; ${Math.round((t.mastery || 0) * 100)}${t.done ? ' ; hecho' : ''}`).join('\n');
function textToTopics(txt, prev = []) {
  return txt.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const [name, d, m, done] = l.split(';').map((x) => x.trim());
    const old = prev.find((p) => p.name === name);
    return { id: old?.id || uid('tp'), name, difficulty: Math.max(1, Math.min(5, Number(d) || 3)), mastery: Math.max(0, Math.min(1, (Number(m) || 0) / 100)), done: /hecho|done|x/i.test(done || ''), studied: old?.studied || 0 };
  });
}
async function editExam(x = {}, defaults = {}) {
  x = { ...defaults, ...x };
  const { value } = await modal({
    title: x.id ? 'Editar examen' : 'Nuevo examen', wide: true,
    body: `<div class="form-grid">
      ${fieldHtml({ id: 'title', label: 'Examen', value: x.title || '', placeholder: 'p. ej. Parcial de Biología' })}
      ${fieldHtml({ id: 'date', label: 'Fecha', type: 'date', value: toInputDate(x.date) })}
      ${fieldHtml({ id: 'subjectId', label: 'Asignatura', type: 'select', value: x.subjectId || '', options: subjectPairs() })}
      ${fieldHtml({ id: 'topics', label: 'Temario: un tema por línea → nombre ; dificultad 1-5 ; dominio 0-100 ; (hecho)', type: 'textarea', rows: 6, value: topicsToText(x.topics), placeholder: 'Tema 1 Célula ; 3 ; 20\nTema 2 Genética ; 5 ; 0' })}
      ${fieldHtml({ id: 'notes', label: 'Notas', type: 'textarea', rows: 2, value: x.notes || '' })}
    </div><p class="small dim">El plan de estudio usa la dificultad y el dominio de cada tema, tus errores y flashcards falladas de la asignatura y tu disponibilidad.</p>`,
    actions: [...(x.id ? [{ label: 'Eliminar', kind: 'danger', value: 'delete' }] : []), { label: 'Cancelar', value: null }, { label: 'Guardar', kind: 'primary', value: (w) => readFields(w, ['title', 'date', 'subjectId', 'topics', 'notes'].map((id) => ({ id }))) }],
  });
  if (value === 'delete') { if (await confirmDialog('¿Eliminar este examen y sus sesiones planificadas?', { danger: true, ok: 'Eliminar' })) { sessions().all().filter((s) => s.examId === x.id && s.status === 'planned').forEach((s) => sessions().remove(s.id)); exams().remove(x.id); } return; }
  if (!value) return;
  if (!value.title.trim() || !value.date) return toast('Indica título y fecha del examen.', 'error');
  const dateChanged = x.date && fromInputDate(value.date) !== x.date;
  exams().put({ ...x, title: value.title.trim(), date: fromInputDate(value.date), subjectId: value.subjectId || '', topics: textToTopics(value.topics, x.topics), notes: value.notes });
  if (dateChanged && sessions().all().some((s) => s.examId === x.id && s.status === 'planned')) toast('Fecha cambiada: reajusta el plan de estudio.', 'info', 5000, { label: 'Reajustar', run: replan });
}

// ---------- adaptive plan ----------
async function weakness() {
  const out = {};
  if (registry.enabled('errors')) { await store.load('mistakes'); for (const m of store.col('mistakes').all()) if (m.state !== 'mastered' && m.subjectId) out[m.subjectId] = (out[m.subjectId] || 0) + 0.08 * (m.count || 1); }
  if (registry.enabled('flashcards')) {
    await store.load('cards');
    const by = {};
    for (const c of store.col('cards').all()) if (c.subjectId) { by[c.subjectId] ||= [0, 0]; by[c.subjectId][1]++; if (isWeak(c)) by[c.subjectId][0]++; }
    for (const [k, [w, n]] of Object.entries(by)) out[k] = (out[k] || 0) + (n ? w / n : 0);
  }
  for (const k in out) out[k] = Math.min(1, out[k]);
  return out;
}
export async function replan() {
  const s = registry.settings('planner');
  const keep = sessions().all().filter((x) => x.status !== 'planned' || parseDayKey(x.date) < startOfDay());
  const { sessions: list, warnings } = buildPlan({ exams: exams().all(), avail: planMeta().avail, startHour: planMeta().startHour, sessionLen: s.sessionLen, breakLen: s.breakLen, weakness: await weakness(), keep: keep.filter((x) => parseDayKey(x.date) >= startOfDay() && x.status === 'done') });
  for (const x of sessions().all()) if (x.status === 'planned' && parseDayKey(x.date) >= startOfDay()) sessions().remove(x.id);
  for (const x of missed(sessions().all())) sessions().patch(x.id, { status: 'missed' });
  for (const x of list) sessions().put({ ...x, id: uid('ss') });
  store.setMeta('planner', { lastPlan: Date.now(), warnings });
  toast(`Plan actualizado: ${list.length} sesiones${warnings.length ? ' · falta tiempo para ' + warnings.length + ' examen(es)' : ''}`, warnings.length ? 'info' : 'ok', 4000);
  if (el?.isConnected) render();
}
function completeSession(id, done = true) {
  const s = sessions().get(id);
  sessions().patch(id, { status: done ? 'done' : 'skipped', doneAt: Date.now() });
  if (done && s.topicId) {
    const x = exams().get(s.examId);
    if (x) exams().patch(x.id, { topics: x.topics.map((t) => (t.id === s.topicId ? { ...t, studied: (t.studied || 0) + s.minutes } : t)) });
  }
}
async function availability() {
  const m = planMeta();
  const F = [1, 2, 3, 4, 5, 6, 0].flatMap((d) => [
    { id: 'a' + d, label: `${WD[d]}: minutos disponibles`, type: 'number', value: m.avail?.[d] ?? DEFAULT_AVAIL[d], min: 0, max: 900, step: 15 },
    { id: 'h' + d, label: `${WD[d]}: hora de inicio`, type: 'time', value: m.startHour?.[d] || '17:00' },
  ]);
  const v = await formDialog('Disponibilidad semanal para estudiar', F, { wide: true, intro: 'El plan reparte sesiones con descansos dentro de este tiempo. Pon 0 en los días que quieras libres.' });
  if (!v) return;
  const avail = {}, startHour = {};
  for (const d of [0, 1, 2, 3, 4, 5, 6]) { avail[d] = Number(v['a' + d]) || 0; startHour[d] = v['h' + d] || '17:00'; }
  store.setMeta('planner', { avail, startHour });
  toast('Disponibilidad guardada', 'ok', 4000, { label: 'Reajustar plan', run: replan });
}

// ---------- calendar items ----------
function itemsOn(day) {
  const k = dayKey(day);
  const wd = new Date(day).getDay();
  const out = [];
  for (const c of events().all()) {
    if (c.kind === 'class' && c.weekday === wd) out.push({ t: c.startT, title: c.title, color: subjectColor(c.subjectId), sub: c.location, ev: c.id });
    else if (c.kind !== 'class' && c.start && dayKey(c.start) === k) out.push({ t: new Date(c.start).toTimeString().slice(0, 5), title: c.title, color: subjectColor(c.subjectId), ev: c.id });
  }
  for (const x of exams().all()) if (dayKey(x.date) === k) out.push({ t: '', title: 'Examen: ' + x.title, color: 'var(--danger)', exam: x.id });
  for (const t of tasks().all()) if (t.due && dayKey(t.due) === k) out.push({ t: '', title: t.title, color: 'var(--warn)', task: t.id, done: t.status === 'done' });
  for (const s of sessions().all()) if (s.date === k && s.status !== 'skipped') out.push({ t: s.start, title: s.title, color: 'var(--accent)', sess: s.id, done: s.status === 'done', sub: fmtMin(s.minutes) });
  return out.sort((a, b) => (a.t || '99').localeCompare(b.t || '99'));
}
const evHtml = (i) => `<div class="ev ${i.done ? 'done' : ''}" style="border-left-color:${esc(i.color || 'var(--accent)')}" ${i.ev ? `data-ev="${i.ev}"` : ''}${i.exam ? `data-exam="${i.exam}"` : ''}${i.task ? `data-task="${i.task}"` : ''}${i.sess ? `data-sess="${i.sess}"` : ''}>${i.t ? `<span class="tm">${i.t}</span> ` : ''}${esc(i.title)}${i.sub ? ` <span class="tm">· ${esc(i.sub)}</span>` : ''}</div>`;

// ---------- views ----------
function tasksView() {
  const all = tasks().all();
  const card = (t) => {
    const sub = t.subtasks || [];
    const done = sub.filter((s) => s.done).length;
    return `<div class="kcard" draggable="true" data-task="${t.id}"><div class="t">${esc(t.title)}</div><div class="m">
      <span class="${PRIO[t.priority]?.[1] || ''}">● ${PRIO[t.priority]?.[0] || ''}</span>${t.kind === 'deliverable' ? '<span class="chip">Entrega</span>' : t.kind === 'project' ? '<span class="chip">Proyecto</span>' : ''}
      ${t.due ? `<span class="${t.due < Date.now() && t.status !== 'done' ? 'prio-high' : ''}">${icon('calendar', 12)} ${fmtDue(t.due)}</span>` : ''}${t.estimate ? `<span>${icon('clock', 12)} ${fmtMin(t.estimate)}</span>` : ''}
      ${sub.length ? `<span>${icon('check2', 12)} ${done}/${sub.length}</span>` : ''}${subjectChip(t.subjectId)}${t.project ? `<span class="chip">${esc(t.project)}</span>` : ''}</div></div>`;
  };
  const head = `<div class="lib-tools"><div class="seg"><button class="${st.taskView === 'kanban' ? 'on' : ''}" data-tv="kanban">${icon('columns', 14)}Kanban</button><button class="${st.taskView === 'list' ? 'on' : ''}" data-tv="list">${icon('list', 14)}Lista</button></div><button class="btn btn-primary" data-a="new-task">${icon('plus', 14)}Nueva tarea</button></div>`;
  if (!all.length) return head + empty('check2', 'Sin tareas', 'Crea tareas, entregas y proyectos con subtareas, prioridad y tiempo estimado.');
  if (st.taskView === 'kanban') return head + `<div class="kanban">${STATUS.map(([k, l]) => { const col = all.filter((t) => (t.status || 'todo') === k).sort((a, b) => (a.due || 9e15) - (b.due || 9e15)); return `<div class="kcol" data-col="${k}"><h3>${l}<span class="dim">${col.length}</span></h3>${col.map(card).join('')}</div>`; }).join('')}</div>`;
  const open = all.filter((t) => t.status !== 'done').sort((a, b) => (a.due || 9e15) - (b.due || 9e15));
  const done = all.filter((t) => t.status === 'done').sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const row = (t) => `<div class="row" data-task="${t.id}"><input type="checkbox" data-check="${t.id}" ${t.status === 'done' ? 'checked' : ''} aria-label="Hecha"><div class="grow"><div class="t" ${t.status === 'done' ? 'style="text-decoration:line-through;opacity:.6"' : ''}>${esc(t.title)}</div><div class="s">${[t.due ? fmtDue(t.due) : '', t.estimate ? fmtMin(t.estimate) : '', PRIO[t.priority]?.[0]].filter(Boolean).join(' · ')}</div></div>${subjectChip(t.subjectId)}</div>`;
  return head + `<div class="list-card">${open.map(row).join('') || '<div class="dim small" style="padding:10px">Todo hecho.</div>'}</div>${done.length ? `<details style="margin-top:12px"><summary class="muted small">Completadas (${done.length})</summary><div class="list-card" style="margin-top:8px">${done.slice(0, 100).map(row).join('')}</div></details>` : ''}`;
}

function calendarView() {
  const a = new Date(st.anchor);
  const head = `<div class="lib-tools"><div class="seg"><button class="${st.cal === 'week' ? 'on' : ''}" data-cal="week">Semana</button><button class="${st.cal === 'month' ? 'on' : ''}" data-cal="month">Mes</button></div>
    <button class="icon-btn" data-a="prev" title="Anterior">${icon('left')}</button><button class="btn btn-sm" data-a="today">Hoy</button><button class="icon-btn" data-a="next" title="Siguiente">${icon('right')}</button>
    <b>${cap(a.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }))}</b><span style="flex:1"></span>
    <button class="btn" data-a="new-event">${icon('plus', 14)}Evento</button></div>`;
  if (st.cal === 'week') {
    const mon = startOfDay(st.anchor) - ((a.getDay() + 6) % 7) * DAY;
    return head + `<div class="week">${Array.from({ length: 7 }, (_, i) => { const d = mon + i * DAY; return `<div class="wday ${d === startOfDay() ? 'today' : ''}" data-day="${d}"><h4>${new Date(d).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' })}</h4>${itemsOn(d).map(evHtml).join('')}</div>`; }).join('')}</div>`;
  }
  const first = new Date(a.getFullYear(), a.getMonth(), 1).getTime();
  const start = first - ((new Date(first).getDay() + 6) % 7) * DAY;
  return head + `<div class="month">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => `<div class="h">${d}</div>`).join('')}${Array.from({ length: 42 }, (_, i) => { const d = start + i * DAY + 3600000 * 2; const ds = startOfDay(d); const its = itemsOn(ds); return `<div class="mcell ${new Date(ds).getMonth() !== a.getMonth() ? 'out' : ''} ${ds === startOfDay() ? 'today' : ''}" data-day="${ds}"><div class="n">${new Date(ds).getDate()}</div>${its.slice(0, 3).map(evHtml).join('')}${its.length > 3 ? `<div class="dim">+${its.length - 3}</div>` : ''}</div>`; }).join('')}</div>`;
}

function examsView() {
  const list = exams().all().sort((a, b) => a.date - b.date);
  const up = list.filter((x) => x.date >= startOfDay()), past = list.filter((x) => x.date < startOfDay());
  const card = (x) => {
    const ts = x.topics || [];
    const prog = ts.length ? Math.round((ts.filter((t) => t.done).length + ts.reduce((s, t) => s + (t.mastery || 0), 0)) / (ts.length * 2) * 100) : 0;
    return `<div class="card" data-exam="${x.id}" style="cursor:pointer"><div class="card-head"><h3>${esc(x.title)}</h3>${subjectChip(x.subjectId)}<span class="act small ${x.date - Date.now() < 3 * DAY && x.date >= startOfDay() ? 'prio-high' : 'muted'}">${fmtDate(x.date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtDue(x.date)}</span></div>
      <div class="small muted" style="margin-bottom:8px">${ts.length} tema${ts.length === 1 ? '' : 's'} · preparación estimada ${prog} %</div><div class="bar"><i style="width:${prog}%"></i></div></div>`;
  };
  return `<div class="lib-tools"><button class="btn btn-primary" data-a="new-exam">${icon('plus', 14)}Nuevo examen</button>${registry.enabled('exams') ? `<button class="btn" data-a="practice">${icon('exam', 14)}Examen de práctica</button>` : ''}</div>
    ${up.length ? `<div class="grid2">${up.map(card).join('')}</div>` : empty('exam', 'Sin exámenes próximos', 'Añade fecha y temario: el planificador repartirá sesiones de estudio.')}
    ${past.length ? `<details style="margin-top:16px"><summary class="muted small">Pasados (${past.length})</summary><div class="grid2" style="margin-top:10px">${past.map(card).join('')}</div></details>` : ''}`;
}

function scheduleView() {
  const classes = events().all().filter((e) => e.kind === 'class');
  return `<div class="lib-tools"><button class="btn btn-primary" data-a="new-class">${icon('plus', 14)}Añadir clase</button></div>
    ${classes.length ? `<div class="week">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<div class="wday"><h4>${WD[d]}</h4>${classes.filter((c) => c.weekday === d).sort((a, b) => a.startT.localeCompare(b.startT)).map((c) => `<div class="ev" data-ev="${c.id}" style="border-left-color:${esc(subjectColor(c.subjectId))}"><span class="tm">${c.startT}–${c.endT}</span><br>${esc(c.title)}${c.location ? `<br><span class="tm">${esc(c.location)}</span>` : ''}</div>`).join('')}</div>`).join('')}</div>` : empty('school', 'Sin horario de clases', 'Añade tus clases semanales; aparecerán en el calendario.')}`;
}

function planView() {
  const k = dayKey();
  const all = sessions().all();
  const upcoming = all.filter((s) => s.date >= k && s.status === 'planned').sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const miss = missed(all);
  const meta = planMeta();
  const byDay = {};
  upcoming.forEach((s) => (byDay[s.date] ||= []).push(s));
  const doneMin = all.filter((s) => s.status === 'done').reduce((a, s) => a + s.minutes, 0);
  return `<div class="lib-tools"><button class="btn btn-primary" data-a="replan">${icon('refresh', 14)}${all.length ? 'Reajustar plan' : 'Crear plan de estudio'}</button><button class="btn" data-a="avail">${icon('clock', 14)}Disponibilidad</button>${meta.lastPlan ? `<span class="small dim">Actualizado ${fmtDate(meta.lastPlan)}</span>` : ''}</div>
    ${!exams().all().some((x) => x.date > Date.now()) ? `<div class="banner">${icon('info', 15)}<span>Añade exámenes con su temario para generar el plan.</span><button class="btn btn-sm" data-a="new-exam">Añadir examen</button></div>` : ''}
    ${miss.length ? `<div class="banner warn">${icon('alert', 15)}<span>${miss.length} sesión${miss.length > 1 ? 'es' : ''} sin completar. No pasa nada: reajusta y se redistribuyen.</span><button class="btn btn-sm" data-a="replan">Reajustar</button></div>` : ''}
    ${(meta.warnings || []).map((w) => `<div class="banner warn">${icon('alert', 15)}<span>${esc(w.title)}: faltan ≈ ${fmtMin(w.deficit)} de estudio para cubrir el temario con tu disponibilidad. Aumenta el tiempo disponible o prioriza temas.</span></div>`).join('')}
    <div class="stats"><div class="stat"><b>${upcoming.length}</b><span>sesiones pendientes</span></div><div class="stat"><b>${fmtMin(upcoming.reduce((a, s) => a + s.minutes, 0))}</b><span>planificado</span></div><div class="stat"><b>${fmtMin(doneMin)}</b><span>completado</span></div></div>
    ${Object.keys(byDay).length ? Object.entries(byDay).slice(0, 21).map(([d, ss]) => `<h4 style="font-size:12.5px;margin:14px 0 6px;color:var(--text2)">${d === k ? 'Hoy' : cap(new Date(parseDayKey(d)).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' }))}</h4><div class="list-card">${ss.map((s) => `<div class="row" style="cursor:default"><span class="num small muted" style="width:44px">${s.start}</span><div class="grow"><div class="t">${esc(s.title)}</div><div class="s">${fmtMin(s.minutes)} · ${esc(exams().get(s.examId)?.title || '')}${s.kind === 'review' ? ' · repaso final' : s.kind === 'mock' ? ' · simulacro' : ''}</div></div>${subjectChip(s.subjectId)}<button class="btn btn-sm" data-done-s="${s.id}">${icon('check', 13)}Hecha</button><button class="icon-btn" data-skip-s="${s.id}" title="Saltar">${icon('x', 14)}</button></div>`).join('')}</div>`).join('') : all.length ? '' : empty('calendar', 'Aún no hay plan', 'El plan se calcula en tu dispositivo según fechas, dificultad, dominio, errores y tiempo disponible.')}`;
}

function render() {
  const tabs = [['tasks', 'Tareas'], ['calendar', 'Calendario'], ['exams', 'Exámenes'], ['schedule', 'Horario'], ['plan', 'Plan de estudio']];
  const body = { tasks: tasksView, calendar: calendarView, exams: examsView, schedule: scheduleView, plan: planView }[st.tab]();
  el.innerHTML = `<div class="page"><div class="page-head"><div><h1>Planificador</h1><div class="sub">Organiza clases, exámenes, entregas y sesiones de estudio.</div></div></div>
    <div class="tabs">${tabs.map(([k, l]) => `<button class="${st.tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>${body}</div>`;
}

function wire() {
  const re = scheduler(() => { if (!document.querySelector('.modal-wrap')) render(); });
  offs.push(bus.on('store:change', ({ kind }) => { if (['tasks', 'events', 'exams', 'sessions', 'subjects'].includes(kind)) re(); }));
  on(el, 'click', '[data-tab]', (e, b) => { st.tab = b.dataset.tab; persist(); render(); });
  on(el, 'click', '[data-tv]', (e, b) => { st.taskView = b.dataset.tv; persist(); render(); });
  on(el, 'click', '[data-cal]', (e, b) => { st.cal = b.dataset.cal; persist(); render(); });
  on(el, 'change', '[data-check]', (e, c) => { const t = tasks().get(c.dataset.check); tasks().patch(t.id, { status: c.checked ? 'done' : 'todo', doneAt: c.checked ? Date.now() : null }); if (c.checked) xp.event('task'); });
  on(el, 'click', '[data-task]', (e, r) => { if (e.target.closest('input')) return; editTask(tasks().get(r.dataset.task)); });
  on(el, 'click', '[data-exam]', (e, r) => editExam(exams().get(r.dataset.exam)));
  on(el, 'click', '[data-ev]', (e, r) => { e.stopPropagation(); editEvent(events().get(r.dataset.ev)); });
  on(el, 'click', '[data-sess]', (e, r) => { e.stopPropagation(); const s = sessions().get(r.dataset.sess); popMenu(r, [{ icon: 'check', label: 'Marcar como hecha', run: () => completeSession(s.id) }, { icon: 'x', label: 'Saltar', run: () => completeSession(s.id, false) }, ...(registry.enabled('focus') ? [{ icon: 'timer', label: 'Empezar con temporizador', run: () => ctx.navigate('focus', { action: 'start', minutes: s.minutes, label: s.title, subjectId: s.subjectId }) }] : [])]); });
  on(el, 'click', '[data-done-s]', (e, b) => { completeSession(b.dataset.doneS); toast('Sesión completada', 'ok', 1500); });
  on(el, 'click', '[data-skip-s]', (e, b) => completeSession(b.dataset.skipS, false));
  on(el, 'click', '[data-day]', (e, d) => {
    if (e.target.closest('.ev')) return;
    const day = Number(d.dataset.day);
    popMenu(d, [
      { icon: 'check2', label: 'Tarea para este día', run: () => editTask({}, { due: day + 12 * 3600000 }) },
      { icon: 'calendar', label: 'Evento este día', run: () => editEvent({}, { start: day + 10 * 3600000 }) },
      { icon: 'exam', label: 'Examen este día', run: () => editExam({}, { date: day + 12 * 3600000 }) },
    ]);
  });
  on(el, 'click', '[data-a]', (e, b) => {
    const a = b.dataset.a;
    const step = st.cal === 'week' ? 7 * DAY : 0;
    if (a === 'new-task') editTask();
    if (a === 'new-event') editEvent();
    if (a === 'new-class') editEvent({}, { kind: 'class' });
    if (a === 'new-exam') editExam();
    if (a === 'replan') replan();
    if (a === 'avail') availability();
    if (a === 'practice') ctx.navigate('exams', { action: 'new' });
    if (a === 'today') { st.anchor = startOfDay(); render(); }
    if (a === 'prev' || a === 'next') {
      const d = new Date(st.anchor);
      if (step) st.anchor += a === 'next' ? step : -step; else { d.setMonth(d.getMonth() + (a === 'next' ? 1 : -1)); st.anchor = d.getTime(); }
      render();
    }
  });
  // kanban drag & drop
  let drag = null;
  on(el, 'dragstart', '.kcard', (e, c) => { drag = c.dataset.task; e.dataTransfer.effectAllowed = 'move'; });
  on(el, 'dragover', '.kcol', (e, c) => { if (drag) { e.preventDefault(); c.classList.add('over'); } });
  on(el, 'dragleave', '.kcol', (e, c) => c.classList.remove('over'));
  on(el, 'drop', '.kcol', (e, c) => {
    e.preventDefault(); c.classList.remove('over');
    if (!drag) return;
    const t = tasks().get(drag);
    const status = c.dataset.col;
    if (t && t.status !== status) { tasks().patch(t.id, { status, doneAt: status === 'done' ? Date.now() : null }); if (status === 'done') xp.event('task'); }
    drag = null;
  });
}

export default {
  mount(root, c) { el = root; ctx = c; wire(); this.onParams(c.params || {}); },
  onParams(p) {
    if (p.view === 'plan') st.tab = 'plan';
    if (p.view === 'month') { st.tab = 'calendar'; st.cal = 'month'; }
    render();
    if (p.action === 'newTask') { st.tab = 'tasks'; render(); editTask(); }
    if (p.action === 'newExam') { st.tab = 'exams'; render(); editExam(); }
    if (p.task && tasks().get(p.task)) editTask(tasks().get(p.task));
  },
  unmount() { offs.forEach((f) => f()); offs = []; },
};
