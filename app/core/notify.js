// NotificationCenter service. Notifications are generated LOCALLY from real data
// (no AI): upcoming events, exams, deliveries, overdue tasks, summaries, sync
// errors and system updates. Deduplicated by key; muted categories and
// Do Not Disturb respected. Stored in the `notifs` collection (pruned).
import { store } from './store.js';
import { registry } from './registry.js';
import { bus, DAY, startOfDay, dayKey, debounce, fmtTime, fmtDue, parseDayKey, uid } from './util.js';
import { toast } from './ui.js';

export const NCATS = { eventos: 'Próximos eventos', examenes: 'Exámenes', entregas: 'Entregas', recordatorios: 'Recordatorios', tareas: 'Tareas pendientes', rutina: 'Rutina diaria', resumenes: 'Resúmenes generados', sync: 'Errores de sincronización', sistema: 'Sistema' };
const col = () => store.col('notifs');
export const prefs = () => store.meta('notifPrefs', { muted: {}, dnd: false, toasts: true });
export const setPrefs = (p) => { store.setMeta('notifPrefs', p); bus.emit('notifs'); };
export const unread = () => (col().loaded ? col().all().filter((n) => !n.read && !prefs().muted[n.cat]).length : 0);

export function notify({ key, cat = 'sistema', app = '', title, body = '', link = null, at = Date.now() }) {
  if (!col().loaded || !title) return null;
  const k = String(key || uid('n')).slice(0, 180);
  if (col().all().some((n) => n.key === k) || col().trashed?.().some((n) => n.key === k)) return null;
  const n = col().put({ key: k, cat, app, title: String(title).slice(0, 140), body: String(body).slice(0, 400), link, at, read: false });
  const p = prefs();
  if (!p.dnd && p.toasts && !p.muted[cat]) toast(title + (body ? ' · ' + body : ''), cat === 'sync' ? 'error' : 'info', 4500);
  bus.emit('notifs');
  return n;
}
export function markRead(id, read = true) { col().patch(id, { read }); bus.emit('notifs'); }
export function markAllRead() { for (const n of col().all()) if (!n.read) col().patch(n.id, { read: true }); bus.emit('notifs'); }
export function remove(id) { col().trash(id); bus.emit('notifs'); } // soft delete keeps the key → no re-notify
export function clearAll() { for (const n of col().all()) col().trash(n.id); bus.emit('notifs'); }

// Deterministic scan over real data.
export async function scan() {
  await store.load(['notifs', 'exams', 'tasks', 'homework', 'events', 'gcal', 'sessions'].filter((k) => store.kinds.has(k))).catch(() => {});
  const now = Date.now();
  const { events } = await import('./calendar.js');
  for (const e of events(now - 60000, now + 25 * 3600000)) {
    const lead = Math.min(1440, Number(e.reminders?.[0] ?? 30)); // per-event reminder (minutes), default 30
    if (e.allDay || e.start < now || e.start - now > lead * 60000) continue;
    notify({ key: `ev:${e.key}:${e.start}`, cat: e.type === 'examen' ? 'examenes' : 'eventos', app: 'calendar', title: `${fmtTime(e.start)} · ${e.title}`, body: (e.start - now) > 3600000 ? `Empieza ${fmtDue(e.start)} a las ${fmtTime(e.start)}` : `Empieza en ${Math.max(1, Math.round((e.start - now) / 60000))} min`, link: { app: 'calendar', params: { date: e.start } } });
  }
  if (registry.enabled('planner')) {
    for (const x of store.col('exams').all()) {
      const d = Math.round((startOfDay(x.date) - startOfDay()) / DAY);
      if ([7, 3, 1, 0].includes(d)) notify({ key: `exam:${x.id}:${d}`, cat: 'examenes', app: 'planner', title: d === 0 ? `Hoy: examen de ${x.title}` : `Examen de ${x.title} ${fmtDue(x.date)}`, body: x.topics?.length ? `${x.topics.length} temas` : '', link: { app: 'planner', params: { view: 'plan' } } });
    }
    const hwIds = new Set(store.col('homework').all().map((h) => h.eventId).filter(Boolean)); // mirrored tasks: homework notifies once
    for (const t of store.col('tasks').all()) {
      if (t.status === 'done' || !t.due || t.linkGone || (t.eventId && hwIds.has(t.eventId))) continue;
      const d = Math.round((startOfDay(t.due) - startOfDay()) / DAY);
      if (d < 0) notify({ key: `overdue:${t.id}:${dayKey()}`, cat: 'tareas', app: 'planner', title: `Tarea vencida: ${t.title}`, body: `Vencía ${fmtDue(t.due)}`, link: { app: 'planner', params: { task: t.id } } });
      else if (d <= 1 && (t.kind === 'deliverable' || t.kind === 'project')) notify({ key: `due:${t.id}:${d}`, cat: 'entregas', app: 'planner', title: `Entrega ${d === 0 ? 'hoy' : 'mañana'}: ${t.title}`, link: { app: 'planner', params: { task: t.id } } });
      else if (d <= 1) notify({ key: `rem:${t.id}:${d}`, cat: 'recordatorios', app: 'planner', title: `${d === 0 ? 'Hoy' : 'Mañana'}: ${t.title}`, link: { app: 'planner', params: { task: t.id } } });
    }
  }
  if (registry.enabled('school')) for (const h of store.col('homework').all()) {
    if (h.status !== 'pending' || !h.date) continue;
    const d = Math.round((parseDayKey(h.date) - startOfDay()) / DAY);
    if (d === 0 || d === 1) notify({ key: `hw:${h.id}:${d}`, cat: 'entregas', app: 'school', title: `${d === 0 ? 'Para hoy' : 'Para mañana'}: ${h.summary}`, link: { app: 'school' } });
  }
  // daily routine: reminders at varied times inside each habit's window, only while unticked
  if (registry.enabled('routine') && store.kinds.has('habits')) {
    await store.load(['habits', 'habitlog']).catch(() => {});
    const R = await import('./routine.js');
    for (const r of R.dueReminders(now)) notify({ key: r.key, cat: 'rutina', app: 'routine', title: r.title, body: r.body, link: { app: 'routine' } });
  }
  // prune: keep 30 days / 200 items
  const all = col().map ? [...col().map.values()] : [];
  const old = all.filter((n) => n.at < now - 30 * DAY).concat(all.sort((a, b) => b.at - a.at).slice(200));
  for (const n of old) col().remove(n.id);
  bus.emit('notifs');
}

let timer = null;
export function startNotifier() {
  const run = debounce(() => scan().catch(() => {}), 1500);
  run();
  clearInterval(timer);
  timer = setInterval(() => { if (document.visibilityState === 'visible') run(); }, 5 * 60000);
  bus.on('calendar:change', run);
  bus.on('store:change', ({ kind }) => { if (['tasks', 'exams', 'homework', 'sessions', 'events', 'gcal'].includes(kind)) run(); });
  bus.on('notify', (n) => { store.load('notifs').then(() => notify(n)); });
}
