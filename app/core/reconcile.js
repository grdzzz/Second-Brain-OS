// Keeps the LOCAL mirrors (Notas y deberes homework records, Planner tasks created from them)
// in step with Google Calendar using only the synced cache — no extra connector calls.
// Runs after every Google sync. Only status changes, nothing is deleted:
//  · Google event marked done (✅ title or graphite colour) or the same item (same day + title)
//    found in a "completed" calendar or with ✅      → homework 'done', mirrored task 'done'
//  · event no longer in its (synced, selected) calendar inside the synced window → homework 'gone'
//    and its mirrored task gets linkGone (hidden from badges/notifications/calendar)
import { store } from './store.js';
import { bus, dayKey, DAY, startOfDay } from './util.js';
import { normTitle, roleOf } from './calendar.js';

const isDone = (g) => /^[✅✔]/u.test(g.summary || '') || g.colorId === '8';

export async function reconcile() {
  const kinds = ['gcal', 'homework', 'tasks'].filter((k) => store.kinds.has(k));
  if (!kinds.includes('gcal')) return 0;
  await store.load(kinds).catch(() => {});
  const m = store.meta('gcal', { calendars: [], lastSync: 0 });
  if (!m.connected || !m.lastSync) return 0;
  const cals = new Map((m.calendars || []).map((c) => [c.key, c]));
  const selectedIds = new Set((m.calendars || []).filter((c) => c.selected).map((c) => c.id));
  const all = store.col('gcal').all();
  const byEvent = new Map(all.map((g) => [g.eventId, g]));
  const doneKeys = new Set(all.filter((g) => isDone(g) || (cals.get(g.calKey) && (cals.get(g.calKey).role || roleOf(cals.get(g.calKey).name)) === 'completadas')).map((g) => dayKey(g.start) + '|' + normTitle(g.summary)));
  // window that the last sync covered completely (see gcal.baseRange)
  const from = dayKey(startOfDay(m.lastSync) - 20 * DAY), to = dayKey(startOfDay(m.lastSync) + 119 * DAY);
  let n = 0;
  const hw = store.kinds.has('homework') && store.col('homework').loaded ? store.col('homework') : null;
  const tasks = store.kinds.has('tasks') && store.col('tasks').loaded ? store.col('tasks') : null;
  if (hw) for (const h of hw.all()) {
    if (h.status !== 'pending') continue;
    const g = h.eventId ? byEvent.get(h.eventId) : null;
    if ((g && isDone(g)) || (h.date && doneKeys.has(h.date + '|' + normTitle(h.summary || h.title)))) { hw.patch(h.id, { status: 'done', doneAt: Date.now(), doneBy: 'google' }); n++; continue; }
    if (!g && h.eventId && h.calendarId && selectedIds.has(h.calendarId) && h.date && h.date >= from && h.date <= to) { hw.patch(h.id, { status: 'gone', goneAt: Date.now() }); n++; }
  }
  if (tasks) {
    const hwBy = new Map((hw ? hw.all() : []).filter((h) => h.eventId).map((h) => [h.eventId, h]));
    for (const t of tasks.all()) {
      if (t.status === 'done' || !t.eventId) continue;
      const h = hwBy.get(t.eventId), g = byEvent.get(t.eventId);
      if (h?.status === 'done' || (g && isDone(g)) || (t.due && doneKeys.has(dayKey(t.due) + '|' + normTitle(t.title)))) { tasks.patch(t.id, { status: 'done', doneAt: Date.now() }); n++; }
      else if (h?.status === 'gone' && !t.linkGone) { tasks.patch(t.id, { linkGone: true }); n++; }
    }
  }
  if (n) bus.emit('calendar:change');
  return n;
}
