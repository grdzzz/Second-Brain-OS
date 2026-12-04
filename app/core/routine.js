// Daily routine (habits) — pure logic shared by the Rutina app, its widget and the notifier.
// Data: kind 'habits' (one doc per habit: name, emoji, colour, slots with time windows, days)
//       kind 'habitlog' (one doc per day, id = YYYY-MM-DD: { done: { "<habitId>:<slotId>": ms } })
// Reminders: inside each slot's window, at 1–3 pseudo-random moments that change every day
// (seeded by date + habit + slot, so every device computes the same times) — and ONLY while the
// slot is still unticked. No AI, no network.
import { store } from './store.js';
import { dayKey, parseDayKey, bus } from './util.js';

export const DEFAULT_HABITS = [
  { id: 'h_wake', name: 'Levantarse a tu hora', emoji: '⏰', color: '#f59e0b', target: '07:00', order: 0, days: [0, 1, 2, 3, 4, 5, 6],
    slots: [{ id: 'm', label: 'Al despertar', from: '06:30', to: '10:00' }] },
  { id: 'h_face', name: 'Lavarse la cara', emoji: '🧼', color: '#38bdf8', order: 1, days: [0, 1, 2, 3, 4, 5, 6],
    slots: [{ id: 'm', label: 'Mañana', from: '07:00', to: '11:00' }, { id: 'n', label: 'Noche', from: '21:00', to: '23:30' }] },
  { id: 'h_teeth', name: 'Lavarse los dientes', emoji: '🪥', color: '#34c77b', order: 2, days: [0, 1, 2, 3, 4, 5, 6],
    slots: [{ id: 'a', label: 'Después de comer', from: '14:30', to: '17:30' }, { id: 'n', label: 'Antes de dormir', from: '21:00', to: '23:30' }] },
];
export const PERIODS = [['manana', 'Mañana', 0, 12 * 60], ['tarde', 'Tarde', 12 * 60, 20 * 60], ['noche', 'Noche', 20 * 60, 24 * 60]];

const hcol = () => store.col('habits');
const lcol = () => store.col('habitlog');
export const mins = (hhmm) => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
export const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
const at = (date, m) => parseDayKey(date) + m * 60000;

export async function ensure() {
  await store.load(['habits', 'habitlog']).catch(() => {});
  if (!store.meta('routine', { seeded: false }).seeded && !hcol().all().length) {
    for (const h of DEFAULT_HABITS) hcol().put({ ...h });
    store.setMeta('routine', { seeded: true });
  }
}
export const habits = () => (hcol().loaded ? hcol().all().filter((h) => !h.archived).sort((a, b) => (a.order ?? 99) - (b.order ?? 99)) : []);
export const activeOn = (h, date) => !h.days?.length || h.days.includes(new Date(parseDayKey(date)).getDay());
export const doneMap = (date = dayKey()) => (lcol().loaded ? lcol().get(date)?.done || {} : {});
export const isDone = (h, s, date = dayKey()) => !!doneMap(date)[`${h.id}:${s.id}`];
export function toggle(h, s, date = dayKey()) {
  const cur = lcol().get(date) || { id: date, date, done: {} };
  const k = `${h.id}:${s.id}`; const done = { ...(cur.done || {}) };
  if (done[k]) delete done[k]; else done[k] = Date.now();
  lcol().put({ ...cur, id: date, date, done });
  bus.emit('routine:change');
  return !!done[k];
}
// today's slots, sorted by time
export function slotsFor(date = dayKey()) {
  return habits().filter((h) => activeOn(h, date)).flatMap((h) => (h.slots || []).map((s) => ({ h, s, from: mins(s.from), to: mins(s.to), done: isDone(h, s, date) }))).sort((a, b) => a.from - b.from || (a.h.order ?? 0) - (b.h.order ?? 0));
}
export function progress(date = dayKey()) { const l = slotsFor(date); return { done: l.filter((x) => x.done).length, total: l.length }; }
// consecutive days (ending today or yesterday) on which every slot of the habit was ticked
export function streak(h) {
  let n = 0;
  for (let i = 0; i < 400; i++) {
    const d = dayKey(Date.now() - i * 86400000);
    if (!activeOn(h, d)) continue;
    const all = (h.slots || []).every((s) => isDone(h, s, d));
    if (all) n++; else if (i > 0) break;
  }
  return n;
}
// seeded PRNG (mulberry32) so reminder times differ each day but are stable for that day
function rng(seed) { let h = 1779033703; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 3432918353), h = (h << 13) | (h >>> 19); return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; }
export function reminderTimes(date, h, s) {
  const F = mins(s.from), T = mins(s.to), W = T - F;
  if (W <= 0) return [];
  const r = rng(`${date}|${h.id}|${s.id}`);
  const out = [F + W * (0.12 + r() * 0.33)];
  if (W >= 90) out.push(Math.min(T - 10, out[0] + W * (0.22 + r() * 0.2)));
  if (W >= 180) out.push(Math.min(T - 5, out[1] + W * (0.15 + r() * 0.15)));
  return out.map((m) => at(date, Math.round(m)));
}
// reminders due now for unticked slots → [{key, title, body}]
export function dueReminders(now = Date.now()) {
  const date = dayKey(now), out = [];
  for (const { h, s, to, done } of slotsFor(date)) {
    if (done || now > at(date, to)) continue;
    reminderTimes(date, h, s).forEach((t, i) => {
      if (now >= t && now - t < 3 * 3600000) out.push({ key: `rut:${date}:${h.id}:${s.id}:${i}`, title: `${h.emoji || '✅'} ${h.name}${(h.slots || []).length > 1 ? ` (${s.label.toLowerCase()})` : ''}`, body: i === 0 ? 'Aún no lo has marcado hoy.' : '¡Recuerda marcarlo cuando lo hagas!' });
    });
  }
  return out;
}
export function newHabit(data) {
  const order = Math.max(-1, ...habits().map((h) => h.order ?? 0)) + 1;
  return hcol().put({ id: 'h_' + Math.random().toString(36).slice(2, 9), emoji: '✨', color: '#a78bfa', days: [0, 1, 2, 3, 4, 5, 6], order, ...data });
}
export { hhmm as fmtMins };
