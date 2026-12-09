// OS tools Claude can call from the chat (sample capability `tools`).
// Every tool is a validated page function: Claude never runs code. Reads and
// creations run directly (creations are reversible); moving/deleting events and
// re-planning ask the user to confirm in a dialog first. Results are small JSON.
import { store } from './store.js';
import { registry } from './registry.js';
import { bus, dayKey, parseDayKey, startOfDay, DAY, uid, truncate } from './util.js';
import { confirmDialog } from './ui.js';
import * as cal from './calendar.js';

const D = /^\d{4}-\d{2}-\d{2}$/, T = /^\d{1,2}:\d{2}$/;
const iso = (t) => { const d = new Date(t); return `${dayKey(t)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const at = (date, time) => { if (!D.test(String(date))) throw new Error('date debe ser YYYY-MM-DD'); const t = parseDayKey(date); if (!time) return t; if (!T.test(String(time))) throw new Error('hora debe ser HH:MM'); const [h, m] = String(time).split(':').map(Number); const d = new Date(t); d.setHours(h, m, 0, 0); return d.getTime(); };
const need = async (...kinds) => store.load(kinds.filter((k) => store.kinds.has(k)));
const open = (app, params) => import('../shell/wm.js').then((wm) => wm.open(app, params));
const evOut = (e) => ({ key: e.key, title: e.title, start: e.allDay ? dayKey(e.start) : iso(e.start), end: e.allDay ? dayKey(e.end - 1) : iso(e.end), all_day: e.allDay, calendar: cal.cat(e.cat).name, type: e.type, source: e.source, ...(e.location ? { location: e.location } : {}), ...(e.conflict ? { conflict: true } : {}) });
const s = (p) => ({ type: 'object', properties: p });

export const TOOLS = {
  now: { description: 'Fecha y hora actuales del estudiante. Úsala antes de interpretar "hoy", "mañana" o días de la semana.', exec: () => { const n = new Date(); return { date: dayKey(), time: iso(Date.now()).slice(11), weekday: n.toLocaleDateString('es-ES', { weekday: 'long' }), timezone: cal.calMeta().tz }; } },
  list_events: { description: 'Lista los eventos reales del calendario (clases, exámenes, entregas, sesiones, Google Calendar…) entre dos fechas (YYYY-MM-DD, máx. 120 días). Devuelve key, título, inicio, fin y categoría.', schema: s({ from: { type: 'string' }, to: { type: 'string' }, query: { type: 'string' } }),
    exec: async ({ from, to, query }) => { await cal.ensureLoaded(); const a = from ? at(from) : startOfDay(); const b = Math.min(to ? at(to) + DAY : a + 7 * DAY, a + 120 * DAY); const q = String(query || '').toLowerCase(); return cal.events(a, b).filter((e) => !q || e.title.toLowerCase().includes(q)).slice(0, 80).map(evOut); } },
  check_conflicts: { description: 'Devuelve los eventos que se solapan entre dos fechas (YYYY-MM-DD).', schema: s({ from: { type: 'string' }, to: { type: 'string' } }),
    exec: async ({ from, to }) => { await cal.ensureLoaded(); const a = from ? at(from) : startOfDay(); return cal.conflicts(a, Math.min(to ? at(to) + DAY : a + 14 * DAY, a + 120 * DAY)).map(evOut); } },
  create_event: { description: 'Crea un evento. date YYYY-MM-DD, start_time/end_time HH:MM (omítelas si es de todo el día). calendar: nombre de uno de los calendarios del estudiante (los devuelve list_events en «calendar»); si se omite, el calendario por defecto. target "google" lo guarda en Google Calendar si está conectado; si no, en la app. repeat_weekly true para que se repita cada semana.', schema: { type: 'object', properties: { title: { type: 'string' }, date: { type: 'string' }, start_time: { type: 'string' }, end_time: { type: 'string' }, calendar: { type: 'string' }, location: { type: 'string' }, description: { type: 'string' }, repeat_weekly: { type: 'boolean' }, target: { type: 'string' } }, required: ['title', 'date'] },
    exec: async (i) => {
      const title = String(i.title || '').trim().slice(0, 120); if (!title) throw new Error('falta title');
      const allDay = !i.start_time; const start = at(i.date, i.start_time || null); const end = allDay ? start + DAY : at(i.date, i.end_time || null) > start ? at(i.date, i.end_time) : start + 3600000;
      const name = String(i.calendar || i.category || '').trim().toLowerCase();
      const layer = cal.cats().find((c) => name && c.name.toLowerCase() === name) || cal.cats().find((c) => name && c.name.toLowerCase().includes(name));
      const rrule = i.repeat_weekly ? { freq: 'weekly', interval: 1, byDay: [new Date(start).getDay()] } : null;
      const g = await import('./gcal.js');
      if (i.target === 'google' && g.meta().connected && g.writableCalendars().length) { await g.createEvent({ title, start, end, allDay, description: i.description || '', location: i.location || '', rrule: cal.toGoogleRRule(rrule), calendarId: layer?.gcal && layer.writable ? layer.gcal : undefined }); return { ok: true, saved_in: 'Google Calendar', title, start: allDay ? i.date : iso(start) }; }
      const e = await cal.createLocal({ title, start, end, allDay, cal: layer?.id || '', location: i.location || '', description: i.description || '', rrule });
      bus.emit('toast', { kind: 'ok', text: `Claude creó «${title}»` });
      return { ok: true, saved_in: 'Segundo Ordenador', key: 'l:' + e.id + ':' + start, title, start: allDay ? i.date : iso(start) };
    } },
  move_event: { description: 'Mueve un evento existente (usa la key de list_events) a otra fecha/hora. El estudiante debe confirmarlo.', schema: { type: 'object', properties: { event_key: { type: 'string' }, date: { type: 'string' }, start_time: { type: 'string' }, end_time: { type: 'string' } }, required: ['event_key', 'date'] },
    exec: async (i) => {
      await cal.ensureLoaded();
      const e = cal.events(Date.now() - 400 * DAY, Date.now() + 400 * DAY, { includeHidden: true }).find((x) => x.key === i.event_key);
      if (!e) throw new Error('evento no encontrado'); if (!e.editable.move) throw new Error('este evento no se puede mover');
      const start = at(i.date, e.allDay ? null : (i.start_time || iso(e.start).slice(11)));
      const end = i.end_time && !e.allDay ? at(i.date, i.end_time) : start + (e.end - e.start);
      if (!(await confirmDialog(`Claude quiere mover «${e.title}» de ${iso(e.start)} a ${e.allDay ? i.date : iso(start)}.`, { title: 'Confirmar cambio', ok: 'Mover' }))) return { ok: false, reason: 'el estudiante no lo ha confirmado' };
      await cal.moveEvent(e, start, end); return { ok: true };
    } },
  delete_event: { description: 'Elimina un evento (key de list_events). Siempre pide confirmación al estudiante.', schema: { type: 'object', properties: { event_key: { type: 'string' } }, required: ['event_key'] },
    exec: async ({ event_key }) => {
      await cal.ensureLoaded();
      const e = cal.events(Date.now() - 400 * DAY, Date.now() + 400 * DAY, { includeHidden: true }).find((x) => x.key === event_key);
      if (!e?.editable.del) throw new Error('no se puede eliminar');
      if (e.source !== 'google' && !(await confirmDialog(`Claude quiere eliminar «${e.title}» (${iso(e.start)}).`, { title: 'Confirmar eliminación', danger: true, ok: 'Eliminar' }))) return { ok: false, reason: 'no confirmado' };
      const r = await cal.deleteEvent(e); return { ok: r !== false };
    } },
  list_tasks: { description: 'Tareas del planificador. status: open|done|all.', schema: s({ status: { type: 'string' } }),
    exec: async ({ status = 'open' }) => { await need('tasks'); return store.col('tasks').all().filter((t) => status === 'all' || (status === 'done') === (t.status === 'done')).slice(0, 60).map((t) => ({ id: t.id, title: t.title, due: t.due ? dayKey(t.due) : null, priority: t.priority, status: t.status, kind: t.kind })); } },
  create_task: { description: 'Crea una tarea. due_date YYYY-MM-DD opcional; priority high|med|low; kind task|deliverable.', schema: { type: 'object', properties: { title: { type: 'string' }, due_date: { type: 'string' }, priority: { type: 'string' }, kind: { type: 'string' } }, required: ['title'] },
    exec: async (i) => { await need('tasks'); const t = store.col('tasks').put({ title: String(i.title).slice(0, 140), due: i.due_date ? at(i.due_date) + 12 * 3600000 : null, priority: ['high', 'med', 'low'].includes(i.priority) ? i.priority : 'med', kind: i.kind === 'deliverable' ? 'deliverable' : 'task', status: 'todo', subtasks: [] }); return { ok: true, id: t.id }; } },
  complete_task: { description: 'Marca una tarea como hecha (id de list_tasks).', schema: { type: 'object', properties: { task_id: { type: 'string' } }, required: ['task_id'] },
    exec: async ({ task_id }) => { await need('tasks'); if (!store.col('tasks').get(task_id)) throw new Error('tarea no encontrada'); store.col('tasks').patch(task_id, { status: 'done', doneAt: Date.now() }); return { ok: true }; } },
  list_exams: { description: 'Exámenes guardados con fecha y temario.', exec: async () => { await need('exams'); return store.col('exams').all().filter((x) => x.date >= startOfDay() - 30 * DAY).sort((a, b) => a.date - b.date).map((x) => ({ id: x.id, title: x.title, date: dayKey(x.date), topics: (x.topics || []).map((t) => ({ name: t.name, difficulty: t.difficulty, mastery: Math.round((t.mastery || 0) * 100) })) })); } },
  list_study_sessions: { description: 'Sesiones del plan de estudio entre dos fechas (YYYY-MM-DD).', schema: s({ from: { type: 'string' }, to: { type: 'string' } }),
    exec: async ({ from, to }) => { await need('sessions'); const a = from || dayKey(), b = to || dayKey(Date.now() + 14 * DAY); return store.col('sessions').all().filter((x) => x.date >= a && x.date <= b).sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start)).map((x) => ({ date: x.date, start: x.start, minutes: x.minutes, title: x.title, status: x.status })); } },
  replan_study: { description: 'Recalcula y reorganiza el plan de estudio pendiente según exámenes, dificultad, dominio y disponibilidad (algoritmo local). Pide confirmación.', exec: async () => {
    if (!registry.enabled('planner')) throw new Error('el planificador está desactivado');
    if (!(await confirmDialog('Claude quiere reorganizar tus sesiones de estudio pendientes (las completadas se conservan).', { title: 'Reorganizar plan', ok: 'Reorganizar' }))) return { ok: false, reason: 'no confirmado' };
    await need('tasks', 'exams', 'sessions', 'events'); const { replan } = await import('../modules/planner.js'); await replan(); return { ok: true };
  } },
  search: { description: 'Busca en todo el sistema (notas, documentos, resúmenes, tarjetas, tareas, chats).', schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    exec: async ({ query }) => { const sr = await import('./search.js'); await sr.warm(); return sr.search(String(query), 15).map((r) => ({ app: r.p.module.id, title: r.title, type: r.p.label, id: r.x.id })); } },
  open_app: { description: 'Abre una aplicación del sistema en una ventana. app: calendar|summarizer|library|planner|school|flashcards|exams|retos|errors|notes|projects|finance|chat|focus|settings. item_id opcional.', schema: { type: 'object', properties: { app: { type: 'string' }, item_id: { type: 'string' } }, required: ['app'] },
    exec: async ({ app, item_id }) => { const m = registry.get(app) || registry.byRoute(app); if (!m) throw new Error('app desconocida'); await open(m.id, item_id ? { id: item_id } : null); return { ok: true, opened: m.name }; } },
  list_documents: { description: 'Documentos de la biblioteca (apuntes). query filtra por nombre.', schema: s({ query: { type: 'string' } }),
    exec: async ({ query }) => { await need('docs'); const q = String(query || '').toLowerCase(); return store.col('docs').all().filter((d) => !q || d.name.toLowerCase().includes(q)).slice(0, 40).map((d) => ({ id: d.id, name: d.name, words: d.words, ready: d.status === 'ready' })); } },
  open_summarizer: { description: 'Abre «Chuletas y resúmenes» con esos documentos (ids) para que el estudiante pulse Generar. mode: chuleta (texto plano para copiar a mano; pages = número de caras, cada cara ≈52 líneas × 72 caracteres sin espacios, validado por la app) o resumen (con formato, sin límite de páginas).', schema: { type: 'object', properties: { doc_ids: { type: 'array', items: { type: 'string' } }, mode: { type: 'string', enum: ['chuleta', 'resumen'] }, pages: { type: 'number' } } },
    exec: async ({ doc_ids = [], pages, mode }) => { await need('docs'); const ids = (Array.isArray(doc_ids) ? doc_ids : []).filter((id) => store.col('docs').get(id)); if (!ids.length) throw new Error('no hay documentos válidos; usa list_documents'); const m = mode === 'resumen' ? 'resumen' : 'chuleta'; await open('summarizer', { docIds: ids, mode: m, ...(m === 'chuleta' ? { pages: Math.max(1, Math.min(20, Number(pages) || 2)) } : {}) }); return { ok: true, docs: ids.length, mode: m }; } },
  create_note: { description: 'Guarda una nota Markdown.', schema: { type: 'object', properties: { title: { type: 'string' }, body: { type: 'string' } }, required: ['title', 'body'] },
    exec: async ({ title, body }) => { await need('notes'); const n = store.col('notes').put({ title: String(title).slice(0, 120), body: String(body).slice(0, 60000), tags: ['claude'], folder: '' }); return { ok: true, id: n.id }; } },
  list_projects: { description: 'Proyectos con progreso e hitos.', exec: async () => { await need('projects'); return store.col('projects').all().map((p) => ({ id: p.id, name: p.name, area: p.area, status: p.status, milestones: (p.milestones || []).map((m) => ({ title: m.title, date: m.date, done: m.done })) })); } },
  add_milestone: { description: 'Añade un hito con fecha (YYYY-MM-DD) a un proyecto; aparecerá en el calendario.', schema: { type: 'object', properties: { project_id: { type: 'string' }, title: { type: 'string' }, date: { type: 'string' } }, required: ['project_id', 'title'] },
    exec: async ({ project_id, title, date }) => { await need('projects'); const p = store.col('projects').get(project_id); if (!p) throw new Error('proyecto no encontrado'); if (date && !D.test(date)) throw new Error('date YYYY-MM-DD'); store.col('projects').patch(p.id, { milestones: [...(p.milestones || []), { id: uid('ms'), title: String(title).slice(0, 120), date: date || '', done: false }] }); bus.emit('calendar:change'); return { ok: true }; } },
  finance_summary: { description: 'Resumen financiero real: saldo, dinero libre, gasto e ingresos del mes, pagos previstos.', exec: async () => { await need('money'); await need('recurring'); const { summary } = await import('../modules/finance.js'); const r = summary(); return { balance: r.balance, free: r.free, spent_month: r.spentMonth, income_month: r.incomeMonth, planned: r.planned.map((x) => ({ concept: x.concept, amount: x.amount, date: x.date })) }; } },
  add_movement: { description: 'Registra un gasto o ingreso. type: expense|income; amount positivo; date YYYY-MM-DD opcional.', schema: { type: 'object', properties: { type: { type: 'string' }, amount: { type: 'number' }, concept: { type: 'string' }, category: { type: 'string' }, date: { type: 'string' } }, required: ['type', 'amount', 'concept'] },
    exec: async (i) => { await need('money'); const a = Math.abs(Number(i.amount)); if (!a) throw new Error('importe inválido'); const x = store.col('money').put({ amount: (i.type === 'income' ? 1 : -1) * Math.round(a * 100) / 100, concept: String(i.concept).slice(0, 100), category: String(i.category || 'Otros').slice(0, 30), date: D.test(i.date || '') ? i.date : dayKey(), planned: false }); return { ok: true, id: x.id }; } },
  list_notifications: { description: 'Avisos del sistema (próximos eventos, exámenes, entregas, errores).', schema: s({ unread_only: { type: 'boolean' } }),
    exec: async ({ unread_only }) => { await need('notifs'); return store.col('notifs').all().filter((n) => !unread_only || !n.read).sort((a, b) => b.at - a.at).slice(0, 30).map((n) => ({ title: n.title, body: truncate(n.body || '', 120), when: iso(n.at), read: n.read })); } },
};

// The runtime accepts at most MAX_TOOLS tools per call. «Todo el SO» allows every tool, so for it we
// keep the essentials plus the groups the message talks about, then fill by default priority.
export const MAX_TOOLS = 16;
const GROUPS = [ // [tools, keywords] in default priority order
  [['list_events', 'check_conflicts', 'create_event', 'move_event', 'delete_event'], /calend|agenda|evento|cita|reuni|clase|horari|hora|hoy|mañana|pasado|semana|lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo|mueve|cambia|borra|quedar|plan/i],
  [['list_tasks', 'create_task', 'complete_task'], /tarea|deber|entrega|pendiente|hecho|terminad|apunta|recuérdame|recuerdame|to-?do/i],
  [['list_exams', 'list_study_sessions', 'replan_study', 'list_documents', 'open_summarizer'], /examen|estudi|repas|plan|sesi|apunte|document|pdf|chuleta|resumen|temari|asignatura/i],
  [['list_notifications'], /aviso|notific|alerta|qué tengo|que tengo|pendiente/i],
  [['create_note', 'list_projects', 'add_milestone'], /nota|idea|apunta|guarda|proyecto|hito/i],
  [['finance_summary', 'add_movement'], /dinero|gast|ingres|pag|sueldo|finanz|ahorr|€|euro|saldo|compr/i],
];
export function pickTools(allow, text = '', max = MAX_TOOLS) {
  const all = allow === '*' ? Object.keys(TOOLS) : allow.filter((n) => TOOLS[n]);
  if (all.length <= max) return all;
  const order = ['now', 'search', 'open_app'];
  for (const [names, re] of GROUPS) if (re.test(text)) order.push(...names);
  for (const [names] of GROUPS) order.push(...names);
  order.push(...all);
  return [...new Set(order)].filter((n) => all.includes(n)).slice(0, max);
}
// Build the `tools` array for sample() restricted to a specialist's allow-list (and the per-call cap).
export function toolsFor(allow, onCall, text = '', maxCount) {
  const names = pickTools(allow, text, Math.min(MAX_TOOLS, maxCount > 0 ? maxCount : MAX_TOOLS));
  return names.map((name) => ({
    name, description: TOOLS[name].description, ...(TOOLS[name].schema ? { inputSchema: TOOLS[name].schema } : {}),
    execute: async (input) => { onCall?.(name); return TOOLS[name].exec(input && typeof input === 'object' ? input : {}); },
  }));
}
// Compact context for views where page tools are unavailable (so Claude still doesn't invent).
export async function snapshot() {
  await cal.ensureLoaded();
  const ev = cal.events(startOfDay(), startOfDay() + 7 * DAY).slice(0, 40).map(evOut);
  await need('tasks', 'exams');
  const tasks = registry.enabled('planner') ? store.col('tasks').all().filter((t) => t.status !== 'done').slice(0, 30).map((t) => ({ title: t.title, due: t.due ? dayKey(t.due) : null })) : [];
  return JSON.stringify({ hoy: dayKey(), eventos_7_dias: ev, tareas_pendientes: tasks });
}
