// Desktop widgets (WidgetContainer content). Each widget renders from REAL data
// and refreshes independently when one of its `deps` (store kinds or bus events) changes.
// Add a widget: append an object here (see MODULES.md → "Añadir un widget").
import { store } from './core/store.js';
import { registry } from './core/registry.js';
import { icon } from './core/icons.js';
import { esc, fmtTime, fmtDue, fmtRel, fmtMin, dayKey, startOfDay, DAY, parseDayKey, debounce, truncate } from './core/util.js';
import * as cal from './core/calendar.js';
import * as notify from './core/notify.js';
import * as xp from './core/xp.js';

const none = (t) => `<div class="wg-sub wg-empty">${esc(t)}</div>`;
const row = (inner, attrs = '') => `<div class="mini-row" ${attrs}>${inner}</div>`;
const col = (k) => (store.kinds.has(k) && store.col(k).loaded ? store.col(k).all() : []);
const nk = (n) => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// "llevas 8,69" for the exam's subject when the grade book has been read (Calificaciones)
const gradeOf = (title) => { const g = store.meta('gradesCache', { subjects: [] }); const t = nk(title); const s = (g.subjects || []).find((x) => x.final != null && t.includes(nk(x.name))); return s ? ` · llevas un ${s.final.toLocaleString('es-ES', { maximumFractionDigits: 2 })} en ${esc(s.name)}` : ''; };
const until = (t) => { const m = Math.round((t - Date.now()) / 60000); return m < 60 ? `en ${Math.max(0, m)} min` : m < 1440 ? `en ${Math.floor(m / 60)} h ${m % 60 ? (m % 60) + ' min' : ''}` : fmtDue(t); };

// Apple-Watch-style rings from today's real activity (3.7.0)
export const RING_GOALS = { focus: 50, study: 12, tasks: 3 };
export function ringsToday() {
  const t0 = startOfDay();
  const focusMin = col('focus').filter((f) => f.at >= t0).reduce((a, f) => a + (f.minutes || 0), 0);
  const study = (xp.state().activity || {})[dayKey()] || 0;
  const tasks = col('tasks').filter((t) => t.status === 'done' && t.doneAt >= t0).length;
  return [
    { k: 'focus', label: 'Concentración', v: focusMin, goal: RING_GOALS.focus, unit: 'min', c1: 'var(--ring-1a)', c2: 'var(--ring-1b)' },
    { k: 'study', label: 'Estudio', v: study, goal: RING_GOALS.study, unit: 'acciones', c1: 'var(--ring-2a)', c2: 'var(--ring-2b)' },
    { k: 'tasks', label: 'Tareas', v: tasks, goal: RING_GOALS.tasks, unit: 'hechas', c1: 'var(--ring-3a)', c2: 'var(--ring-3b)' },
  ];
}
export function ringsSvg(rings, size = 96) {
  const sw = 10, gap = 2.5;
  return `<svg class="rings" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><defs>${rings.map((r, i) => `<linearGradient id="rg${i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:${r.c1}"/><stop offset="1" style="stop-color:${r.c2}"/></linearGradient>`).join('')}</defs>${rings.map((r, i) => {
    const rad = size / 2 - sw / 2 - i * (sw + gap), C = 2 * Math.PI * rad, p = Math.min(r.v / r.goal, 1);
    return `<circle class="rg-bg" cx="${size / 2}" cy="${size / 2}" r="${rad}" stroke-width="${sw}" style="stroke:${r.c1}"/><circle class="rg-v" cx="${size / 2}" cy="${size / 2}" r="${rad}" stroke-width="${sw}" stroke="url(#rg${i})" stroke-dasharray="${(p * C).toFixed(1)} ${C.toFixed(1)}" style="--len:${C.toFixed(1)}"/>`;
  }).join('')}</svg>`;
}

export const OS_WIDGETS = [
  {
    id: 'rings', title: 'Anillos de hoy', deps: ['focus', 'tasks', 'xp:change'],
    render() {
      const R = ringsToday();
      const all = R.every((r) => r.v >= r.goal);
      return `<div class="wg-t"><span>Anillos de hoy</span><span>${all ? '¡Cerrados! 🎉' : ''}</span></div><div class="rings-wg">${ringsSvg(R)}<div class="rings-l">${R.map((r) => `<div class="rl rl-${r.k}"><span>${r.label}</span><b class="num">${r.v}<small>/${r.goal} ${r.unit}</small></b></div>`).join('')}</div></div>`;
    },
  },
  {
    id: 'next', title: 'Lo siguiente', deps: ['calendar:change', ...cal.KINDS],
    render() {
      const e = cal.nextEvent();
      if (!e) return `<div class="wg-t"><span>Lo siguiente</span></div>${none('Nada en el calendario en los próximos 30 días.')}`;
      return `<div data-open="calendar" data-date="${e.start}" style="cursor:pointer"><div class="wg-t"><span>Lo siguiente</span><span>${e.start <= Date.now() ? 'ahora' : until(e.start)}</span></div><div class="wg-big">${fmtTime(e.start)} ${esc(e.title)}</div><div class="wg-sub"><i class="swatch" style="background:${esc(e.color)}"></i> ${esc(cal.cat(e.cat).name)} · ${fmtMin((e.end - e.start) / 60000)}${e.location ? ' · ' + esc(e.location) : ''}</div></div>`;
    },
  },
  {
    // Exams from EVERY source through the CalendarProvider: Google calendars (e.g. "examenes"),
    // exams written in Notas y deberes, and planner exams. Before, only planner exams were read.
    id: 'exam', title: 'Próximo examen', deps: ['calendar:change', 'grades:change', ...cal.KINDS],
    render() {
      const t0 = startOfDay();
      const list = cal.events(t0, t0 + 120 * DAY, { includeHidden: true }).filter((e) => e.type === 'examen' && !/^[✅✔]/u.test(e.title) && e.end > Date.now());
      const x = list[0];
      if (!x) return `<div class="wg-t"><span>Próximo examen</span></div>${none('Sin exámenes en los próximos 4 meses.')}`;
      const d = Math.round((startOfDay(x.start) - t0) / DAY);
      const p = Math.max(0.04, Math.min(1, 1 - d / 30));
      const C = 2 * Math.PI * 26;
      const planner = x.source === 'exam' ? col('exams').find((e) => e.id === x.ref?.id) : null;
      const when = new Date(x.start).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }) + (x.allDay ? '' : ' · ' + fmtTime(x.start));
      const more = list.slice(1, 3);
      return `<div style="display:flex;gap:12px;align-items:center;cursor:pointer" data-open="calendar" data-date="${x.start}"><div class="ring-s"><svg viewBox="0 0 62 62"><circle cx="31" cy="31" r="26" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="5"/><circle cx="31" cy="31" r="26" fill="none" stroke="${d <= 2 ? 'var(--danger)' : d <= 7 ? 'var(--warn)' : 'var(--violet)'}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - p)}"/></svg><b>${d === 0 ? 'HOY' : d}<small>${d === 0 ? '' : d === 1 ? 'día' : 'días'}</small></b></div>
        <div style="min-width:0"><div class="wg-t"><span>Próximo examen</span></div><div class="wg-big">${esc(x.title.replace(/^examen:\s*/i, ''))}</div><div class="wg-sub">${esc(when)}${planner?.topics?.length ? ` · ${planner.topics.length} temas` : ''}${gradeOf(x.title)}</div></div></div>
        ${more.length ? `<div style="margin-top:8px">${more.map((e) => row(`<span class="grow">${esc(e.title.replace(/^examen:\s*/i, ''))}</span><span class="s">${fmtDue(e.start)}</span>`, `data-open="calendar" data-date="${e.start}"`)).join('')}</div>` : ''}`;
    },
  },
  {
    id: 'grades', title: 'Mis notas', module: 'grades', deps: ['grades:change', 'subjects'],
    render() {
      const g = store.meta('gradesCache', { at: 0, subjects: [], min: 5 });
      const list = (g.subjects || []).filter((x) => x.final != null);
      if (!list.length) return `<div data-open="grades" style="cursor:pointer"><div class="wg-t"><span>Mis notas</span></div>${none(g.at ? 'Tu hoja aún no tiene notas.' : 'Abre Calificaciones para leer tu hoja de notas.')}</div>`;
      const f = (n) => n.toLocaleString('es-ES', { maximumFractionDigits: 2 });
      const low = list.slice().sort((a, b) => a.final - b.final).slice(0, 3);
      return `<div data-open="grades" style="cursor:pointer"><div class="wg-t"><span>Mis notas</span><span>${list.filter((x) => x.final >= g.min).length}/${list.length} aprobando</span></div><div class="wg-big num">${g.avg != null ? f(g.avg) : '—'} <small class="dim" style="font-size:12px;font-weight:500">media</small></div>${low.map((x) => row(`<span class="grow">${esc(x.name)}</span><b class="num" style="color:${x.final >= g.min ? 'var(--ok)' : 'var(--danger)'}">${f(x.final)}</b>`)).join('')}</div>`;
    },
  },
  {
    // tick habits straight from the desktop (no need to open the app)
    id: 'routine', title: 'Rutina de hoy', module: 'routine', deps: ['habits', 'habitlog', 'routine:change'],
    async render() {
      const R = await import('./core/routine.js');
      const l = R.slotsFor(); const { done, total } = R.progress();
      if (!total) return `<div data-open="routine" style="cursor:pointer"><div class="wg-t"><span>Rutina de hoy</span></div>${none('Abre Rutina para empezar tu checklist diario.')}</div>`;
      const nowM = new Date().getHours() * 60 + new Date().getMinutes();
      const show = l.filter((x) => !x.done).sort((a, b) => (a.from <= nowM ? -1 : 0) - (b.from <= nowM ? -1 : 0) || a.from - b.from).slice(0, 4);
      return `<div class="wg-t"><span>Rutina de hoy</span><span>${done}/${total}</span></div><div class="bar" style="margin:6px 0 8px"><i style="width:${(done / total) * 100}%;background:${done === total ? 'var(--ok)' : 'var(--accent)'}"></i></div>
        ${show.length ? show.map((x) => `<button class="rt-wg-item" data-rtchk="${esc(x.h.id)}:${esc(x.s.id)}"><span class="rt-wg-box"></span><span class="grow">${esc(x.h.emoji || '')} ${esc(x.h.name)}${(x.h.slots || []).length > 1 ? ` <small class="dim">· ${esc(x.s.label.toLowerCase())}</small>` : ''}</span></button>`).join('') : `<div class="wg-sub" style="color:var(--ok)">¡Todo hecho hoy! 🎉</div>`}
        <button class="btn btn-sm btn-ghost" data-open="routine" style="margin-top:4px">Abrir Rutina</button>`;
    },
    wire(el) {
      if (el.__rtWired) return; // the section survives re-renders: attach the listener once
      el.__rtWired = true;
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-rtchk]'); if (!b) return;
        e.stopPropagation();
        const R = await import('./core/routine.js');
        const [hid, sid] = b.dataset.rtchk.split(':'); const h = R.habits().find((x) => x.id === hid); const s = h?.slots.find((x) => x.id === sid);
        if (h && s) { b.classList.add('ticked'); R.toggle(h, s); try { navigator.vibrate?.(15); } catch {} }
      });
    },
  },
  {
    id: 'today', title: 'Agenda de hoy', deps: ['calendar:change', ...cal.KINDS],
    render() {
      const list = cal.dayEvents(Date.now());
      return `<div class="wg-t"><span>Agenda de hoy</span><span>${list.length}</span></div>${list.length ? list.slice(0, 7).map((e) => row(`<i class="swatch" style="background:${esc(e.color)}"></i><span class="grow" style="${e.state === 'past' ? 'opacity:.5' : ''}">${esc(e.title)}</span><span class="s">${e.allDay ? 'todo el día' : fmtTime(e.start)}</span>`, `data-open="calendar" data-date="${e.start}"`)).join('') : none('Nada en el calendario hoy.')}`;
    },
  },
  {
    id: 'urgent', title: 'Tareas urgentes', module: 'planner', deps: ['tasks'],
    render() {
      const lim = startOfDay() + 3 * DAY;
      const list = col('tasks').filter((t) => t.status !== 'done' && ((t.due && t.due < lim) || t.priority === 'high')).sort((a, b) => (a.due || 9e15) - (b.due || 9e15)).slice(0, 5);
      return `<div class="wg-t"><span>Tareas urgentes</span><span>${list.length}</span></div>${list.length ? list.map((t) => row(`<span class="grow">${esc(t.title)}</span><span class="s ${t.due && t.due < Date.now() ? 'prio-high' : ''}">${t.due ? fmtDue(t.due) : 'prioridad alta'}</span>`, `data-open="planner" data-task="${t.id}"`)).join('') : none('Nada urgente.')}`;
    },
  },
  {
    id: 'due', title: 'Entregas pendientes', deps: ['calendar:change', ...cal.KINDS],
    render() {
      const list = cal.events(Date.now() - DAY, Date.now() + 21 * DAY, { includeHidden: true }).filter((e) => (e.type === 'entrega' || e.type === 'examen') && !/^✅/.test(e.title) && e.end > Date.now()).slice(0, 5);
      return `<div class="wg-t"><span>Entregas</span><span>${list.length}</span></div>${list.length ? list.map((e) => row(`<span class="grow">${esc(e.title)}</span><span class="s">${fmtDue(e.start)}</span>`, `data-open="calendar" data-date="${e.start}"`)).join('') : none('Sin entregas en las próximas 3 semanas.')}`;
    },
  },
  {
    id: 'projects', title: 'Proyectos', module: 'projects', deps: ['projects'],
    render() {
      const list = col('projects').filter((p) => p.status !== 'archived' && p.status !== 'done').slice(0, 4);
      if (!list.length) return `<div class="wg-t"><span>Proyectos</span></div>${none('Sin proyectos activos.')}`;
      return `<div class="wg-t"><span>Proyectos</span><span>${list.length}</span></div>${list.map((p) => { const ms = p.milestones || []; const pc = ms.length ? Math.round((ms.filter((m) => m.done).length / ms.length) * 100) : 0; const next = ms.filter((m) => !m.done).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'))[0]; return `<div style="margin:8px 0;cursor:pointer" data-open="projects" data-id="${p.id}"><div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600"><span>${esc(p.name)}</span><span class="num">${pc} %</span></div>${next ? `<div class="wg-sub">Hito: ${esc(next.title)}${next.date ? ' · ' + fmtDue(parseDayKey(next.date)) : ''}</div>` : ''}<div class="bar" style="margin-top:6px"><i style="width:${pc}%;background:${esc(cal.cat(cal.layerFor(null, p.cal)).color)}"></i></div></div>`; }).join('')}`;
    },
  },
  {
    id: 'notifs', title: 'Avisos', deps: ['notifs', 'notifs:bus'],
    render() {
      const list = col('notifs').filter((n) => !n.read && !notify.prefs().muted[n.cat]).sort((a, b) => b.at - a.at).slice(0, 3);
      return `<div class="wg-t"><span>Avisos</span><span>${notify.unread()} sin leer</span></div>${list.length ? list.map((n) => row(`<span class="grow">${esc(n.title)}</span><span class="s">${fmtRel(n.at)}</span>`, `data-notif="${n.id}"`)).join('') : none('Todo al día.')}`;
    },
  },
  {
    id: 'finance', title: 'Finanzas', module: 'finance', deps: ['money', 'recurring'],
    async render() {
      const { summary } = await import('./modules/finance.js');
      if (!col('money').length && !col('recurring').length) return `<div class="wg-t"><span>Finanzas</span></div>${none('Sin movimientos registrados. Apunta ingresos y gastos en Finanzas.')}`;
      const s = summary();
      return `<div data-open="finance" style="cursor:pointer"><div class="wg-t"><span>Dinero libre</span><span>${esc(s.monthName)}</span></div><div class="wg-big num">${s.fmt(s.free)}</div><div class="wg-sub">Gastado este mes: ${s.fmt(s.spentMonth)}${s.nextPayment ? ` · próximo pago: ${esc(s.nextPayment.concept)}, ${fmtDue(parseDayKey(s.nextPayment.date))}` : ''}${s.nextIncome ? ` · próximo ingreso: ${esc(s.nextIncome.concept)} ${s.fmt(s.nextIncome.amount)}, ${fmtDue(parseDayKey(s.nextIncome.date))}` : ''}</div></div>`;
    },
  },
  {
    id: 'quicknote', title: 'Nota rápida', deps: [],
    render: () => `<div class="wg-t"><span>Nota rápida</span></div><textarea class="quick-note" id="wg-qn" placeholder="Apunta algo… (se guarda solo)" style="min-height:70px">${esc(store.meta('quicknote', { text: '' }).text)}</textarea>`,
    wire(el) { const save = debounce((v) => store.setMeta('quicknote', { text: v }), 500); el.querySelector('#wg-qn')?.addEventListener('input', (e) => save(e.target.value)); },
  },
  {
    id: 'recent', title: 'Actividad reciente', deps: ['docs', 'notes', 'summaries', 'chats', 'quizzes'],
    render() {
      const items = [
        ...col('docs').map((x) => ({ t: x.lastUsedAt || x.updatedAt, label: x.name, ic: 'file', app: 'library', id: x.id })),
        ...col('notes').filter((x) => !x.isTemplate).map((x) => ({ t: x.updatedAt, label: x.title || 'Nota', ic: 'note', app: 'notes', id: x.id })),
        ...col('summaries').map((x) => ({ t: x.updatedAt, label: x.title, ic: 'feather', app: 'summarizer', conv: x.convId })),
        ...col('chats').map((x) => ({ t: x.updatedAt, label: x.title, ic: 'chat', app: 'chat', id: x.id })),
      ].filter((x) => registry.enabled(x.app)).sort((a, b) => b.t - a.t).slice(0, 5);
      return `<div class="wg-t"><span>Actividad reciente</span></div>${items.length ? items.map((x) => row(`${icon(x.ic, 13)}<span class="grow">${esc(truncate(x.label || '', 40))}</span><span class="s">${fmtRel(x.t)}</span>`, `data-open="${x.app}" ${x.id ? `data-id="${x.id}"` : ''} ${x.conv ? `data-conv="${x.conv}"` : ''}`)).join('') : none('Aún no hay actividad.')}`;
    },
  },
  {
    id: 'focus', title: 'Concentración', module: 'focus', deps: ['focus'],
    render() {
      const today = col('focus').filter((f) => f.at >= startOfDay()).reduce((a, f) => a + f.minutes, 0);
      return `<div data-open="focus" style="cursor:pointer"><div class="wg-t"><span>Concentración</span>${xp.enabled() ? `<span>Nivel ${xp.level(xp.state().total)}</span>` : ''}</div><div class="wg-big">${fmtMin(today)} hoy</div></div>`;
    },
  },
];
export const DEFAULT_OS_WIDGETS = ['rings', 'routine', 'next', 'exam', 'grades', 'today', 'due', 'urgent', 'notifs', 'projects', 'finance', 'quicknote', 'recent'];
export const usableWidget = (w) => !w.module || registry.enabled(w.module);
export const widgetKinds = () => [...new Set(OS_WIDGETS.flatMap((w) => w.deps).filter((d) => store.kinds.has(d)))];
void dayKey;
