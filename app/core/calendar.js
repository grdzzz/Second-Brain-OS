// CalendarProvider — the single, coherent source of calendar data for the whole OS.
// Nothing is copied between modules: events are DERIVED at read time from
//   events (local events + weekly classes) · gcal (cached Google events) · exams ·
//   tasks with a due date · study sessions · homework · project milestones.
// Edits are routed back to the record's owner (local store, Google, exam, task…).
import { store } from './store.js';
import { registry } from './registry.js';
import { bus, DAY, startOfDay, dayKey, parseDayKey, uid } from './util.js';

// Layers ARE the viewer's Google Calendar calendars (selected in Ajustes → Integraciones).
// Without Google there is a single "Este dispositivo" layer. Local items (exams, tasks,
// homework, sessions, milestones, local events) are shown inside the calendar layer that
// matches their role (e.g. homework → the "Tasks"-like calendar, classes → the class calendar).
// The semantic `type` of an event (examen, entrega, clase, festivo…) is separate from its layer.
const PALETTE = ['#8ea2ff', '#f59e0b', '#34c77b', '#f05d6c', '#38bdf8', '#a78bfa', '#e879a7', '#fb7a45', '#22c3a6', '#eab308'];
export const LOCAL_LAYER = { id: 'local', name: 'Este dispositivo', color: '#94a3b8', role: 'personal' };
export function roleOf(name) {
  if (/smx|clase|classe|horari|school|institut|insti\b/i.test(name)) return 'clases';
  if (/festiu|festiv|holiday|vacances/i.test(name)) return 'festivos';
  if (/complet|hechas?\b|fetes?\b|done/i.test(name)) return 'completadas';
  if (/exam|exàm|prova|control/i.test(name)) return 'examenes';
  if (/^tasks$|tarea|tasca|deberes|deures|entreg/i.test(name)) return 'entregas';
  return 'personal';
}
// Same item coming from several sources (Google + homework mirror + planner task…) is shown once.
export const normTitle = (t) => String(t || '').replace(/^[\s✅✔☑️✓]+/u, '').replace(/^examen:\s*/i, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const RANK = { google: 0, local: 1, homework: 2, exam: 3, task: 4, session: 5, milestone: 6 };
export function dedupe(list) {
  const best = new Map();
  for (const e of list) { const k = dayKey(e.start) + '|' + normTitle(e.title); const b = best.get(k); if (!b || RANK[e.source] < RANK[b.source]) best.set(k, e); }
  const seenG = new Map();
  return list.filter((e) => {
    const k = dayKey(e.start) + '|' + normTitle(e.title);
    if (e.source !== 'google') return RANK[best.get(k).source] >= RANK[e.source]; // a better source has it
    // exact copy of a Google event in another calendar (same title, start, end): keep one (prefer the ✅ one)
    const gk = k + '|' + e.start + '|' + e.end;
    const prev = seenG.get(gk);
    if (!prev) { seenG.set(gk, e); return true; }
    if (/^[✅✔]/u.test(e.title) && !/^[✅✔]/u.test(prev.title)) { prev._drop = true; seenG.set(gk, e); return true; }
    return false;
  }).filter((e) => !e._drop);
}
export const calMeta = () => { const m = store.meta('calendar', { hidden: {}, view: 'week', tz: 'Europe/Madrid' }); return { ...m, hidden: m.hidden || {}, cats: cats() }; };
export const setCalMeta = (p) => store.setMeta('calendar', p);
export function cats() {
  const g = store.meta('gcal', { connected: false, calendars: [] });
  const list = g.connected ? (g.calendars || []).filter((c) => c.selected).map((c, i) => {
    const role = c.role || roleOf(c.name);
    return { id: c.key, name: c.name, color: c.color || (role === 'festivos' ? '#64748b' : PALETTE[i % PALETTE.length]), gcal: c.id, role, writable: !c.accessRole || ['owner', 'writer'].includes(c.accessRole), isDefault: c.id === g.defaultCal };
  }) : [];
  return list.length ? list : [LOCAL_LAYER];
}
export const cat = (id) => cats().find((c) => c.id === id) || { id, name: id, color: '#8ea2ff' };
export const isHidden = (id) => !!store.meta('calendar', { hidden: {} }).hidden?.[id];
// Layer resolution for local items.
export function layerFor(role, preferred, list = cats()) {
  if (preferred && list.some((l) => l.id === preferred)) return preferred;
  return (role && list.find((l) => l.role === role)?.id) || list.find((l) => l.isDefault)?.id || list.find((l) => l.writable && l.role !== 'festivos')?.id || list[0].id;
}
export const KINDS = ['events', 'gcal', 'exams', 'tasks', 'sessions', 'homework', 'projects'];

export function ensureLoaded() { return store.load(KINDS.filter((k) => store.kinds.has(k))).catch(() => {}); }

// ---------- recurrence (local events) ----------
// rule: {freq:'daily'|'weekly'|'monthly'|'yearly', interval?, byDay?:[0..6], until?:ms, count?}
export function expand(ev, from, to) {
  const dur = Math.max(0, (ev.end || ev.start) - ev.start);
  const r = ev.rrule;
  if (!r) return ev.start < to && (ev.end || ev.start) >= from ? [ev.start] : [];
  const out = [];
  const iv = Math.max(1, r.interval || 1);
  const until = r.until || Infinity;
  const ex = new Set(ev.exdates || []);
  let n = 0;
  const base = new Date(ev.start);
  const push = (t) => { n++; if (t + dur >= from && t < to && t <= until && !ex.has(dayKey(t))) out.push(t); };
  if (r.freq === 'weekly') {
    const days = (r.byDay?.length ? r.byDay : [base.getDay()]).slice().sort();
    const wk0 = startOfDay(ev.start) - ((base.getDay() + 6) % 7) * DAY;
    for (let w = 0; w < 600; w++) {
      const wk = wk0 + w * 7 * DAY * iv;
      if (wk > to || wk > until) break;
      for (const d of days) {
        const day = wk + ((d + 6) % 7) * DAY;
        const dt = new Date(day); dt.setHours(base.getHours(), base.getMinutes(), 0, 0);
        const t = dt.getTime();
        if (t < ev.start) continue;
        if (r.count && n >= r.count) return out;
        push(t);
      }
    }
    return out;
  }
  for (let i = 0; i < 2000; i++) {
    const d = new Date(base);
    if (r.freq === 'daily') d.setDate(base.getDate() + i * iv);
    else if (r.freq === 'monthly') d.setMonth(base.getMonth() + i * iv);
    else d.setFullYear(base.getFullYear() + i * iv);
    const t = d.getTime();
    if (t > to || t > until || (r.count && n >= r.count)) break;
    push(t);
  }
  return out;
}
export const rruleText = (r) => (!r ? '' : { daily: 'Cada día', weekly: 'Cada semana', monthly: 'Cada mes', yearly: 'Cada año' }[r.freq] + (r.interval > 1 ? ` (cada ${r.interval})` : ''));
export function toGoogleRRule(r) {
  if (!r) return null;
  const D = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  let s = `RRULE:FREQ=${r.freq.toUpperCase()}`;
  if (r.interval > 1) s += `;INTERVAL=${r.interval}`;
  if (r.freq === 'weekly' && r.byDay?.length) s += `;BYDAY=${r.byDay.map((d) => D[d]).join(',')}`;
  if (r.count) s += `;COUNT=${r.count}`;
  else if (r.until) s += `;UNTIL=${new Date(r.until).toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  return s;
}

// ---------- normalization ----------
let LAY = null; // layers resolved once per events() call
const mk = (o) => ({ allDay: false, type: 'evento', editable: { move: false, resize: false, del: false }, ...o, color: o.color || (LAY?.get(o.cat) || cat(o.cat)).color });
const TYPE_OF_ROLE = { clases: 'clase', entregas: 'entrega', festivos: 'festivo', examenes: 'examen', completadas: 'hecho' };
const atTime = (k, hhmm) => { const [h, m] = String(hhmm || '00:00').split(':').map(Number); const d = new Date(parseDayKey(k)); d.setHours(h || 0, m || 0, 0, 0); return d.getTime(); };
const col = (k) => (store.kinds.has(k) && store.col(k).loaded ? store.col(k).all() : []);

export function events(from, to, { includeHidden = false } = {}) {
  const out = [];
  const layers = cats();
  LAY = new Map(layers.map((l) => [l.id, l]));
  const L = (role, pref) => layerFor(role, pref, layers);
  const gMeta = store.meta('gcal', { calendars: [] });
  const gCals = new Map((gMeta.calendars || []).map((c) => [c.key, c]));
  const googleIds = new Set();
  // Google cache (selected calendars only)
  for (const g of col('gcal')) {
    const c = gCals.get(g.calKey);
    if (!c || !c.selected || g.status === 'cancelled') continue;
    googleIds.add(g.eventId);
    if (g.end < from || g.start >= to) continue;
    const writable = ['owner', 'writer'].includes(c.accessRole);
    out.push(mk({ key: 'g:' + g.id, source: 'google', title: g.summary || '(sin título)', start: g.start, end: g.end, allDay: !!g.allDay, cat: c.key, type: /^[✅✔]/u.test(g.summary || '') ? 'hecho' : /\bexamen|\bexam\b|prova\b/i.test(g.summary || '') ? 'examen' : TYPE_OF_ROLE[c.role || roleOf(c.name)] || 'evento', location: g.location, description: g.description, link: g.htmlLink, ref: { id: g.id }, calName: c.name, recurring: !!g.recurringEventId, attendees: g.attendees || 0, editable: { move: writable, resize: writable && !g.allDay, del: writable } }));
  }
  // local events + weekly classes
  for (const e of col('events')) {
    if (e.kind === 'class') {
      const wd = Number(e.weekday);
      for (let d = startOfDay(from); d < to; d += DAY) {
        if (new Date(d).getDay() !== wd) continue;
        const k = dayKey(d);
        out.push(mk({ key: `c:${e.id}:${k}`, source: 'local', title: e.title, start: atTime(k, e.startT), end: atTime(k, e.endT), cat: L('clases', e.cal), type: 'clase', location: e.location, ref: { id: e.id, cls: true }, recurring: true, editable: { move: false, resize: false, del: true } }));
      }
      continue;
    }
    if (!e.start) continue;
    for (const t of expand(e, from, to)) {
      out.push(mk({ key: `l:${e.id}:${t}`, source: 'local', title: e.title, start: t, end: t + Math.max(0, (e.end || e.start + 3600000) - e.start), allDay: !!e.allDay, cat: L(null, e.cal), location: e.location, description: e.description, link: e.link, priority: e.priority, reminders: e.reminders, files: e.files, ref: { id: e.id, occ: t }, recurring: !!e.rrule, rrule: e.rrule, editable: { move: true, resize: !e.allDay, del: true } }));
    }
  }
  // planner tasks mirrored from homework whose Google event was deleted/moved are not shown again
  const goneHw = new Set(col('homework').filter((h) => h.status === 'gone' && h.eventId).map((h) => h.eventId));
  if (registry.enabled('planner')) {
    for (const x of col('exams')) if (x.date >= from - DAY && x.date < to) out.push(mk({ key: 'x:' + x.id, source: 'exam', title: 'Examen: ' + x.title, start: startOfDay(x.date), end: startOfDay(x.date) + DAY, allDay: true, cat: L('examenes'), type: 'examen', ref: { id: x.id }, editable: { move: true, resize: false, del: false } }));
    for (const t of col('tasks')) {
      if (!t.due || t.status === 'done' || t.linkGone || (t.eventId && (googleIds.has(t.eventId) || goneHw.has(t.eventId)))) continue;
      if (t.due < from - DAY || t.due >= to) continue;
      out.push(mk({ key: 't:' + t.id, source: 'task', title: t.title, start: startOfDay(t.due), end: startOfDay(t.due) + DAY, allDay: true, cat: L('entregas'), type: t.kind === 'deliverable' || t.kind === 'project' ? 'entrega' : 'recordatorio', priority: t.priority, ref: { id: t.id }, editable: { move: true, resize: false, del: false } }));
    }
    for (const s of col('sessions')) {
      if (s.status === 'skipped' || s.status === 'missed') continue;
      const st = atTime(s.date, s.start);
      if (st < from - DAY || st >= to) continue;
      out.push(mk({ key: 's:' + s.id, source: 'session', title: s.title, start: st, end: st + (s.minutes || 45) * 60000, cat: L(null), type: 'estudio', done: s.status === 'done', ref: { id: s.id }, editable: { move: true, resize: true, del: false } }));
    }
  }
  if (registry.enabled('school')) for (const h of col('homework')) {
    if (h.status !== 'pending' || !h.date || (h.eventId && googleIds.has(h.eventId))) continue;
    const st = h.start ? atTime(h.date, h.start) : parseDayKey(h.date);
    if (st < from - DAY || st >= to) continue;
    out.push(mk({ key: 'h:' + h.id, source: 'homework', title: h.summary || h.title, start: st, end: h.start && h.end ? atTime(h.date, h.end) : st + DAY, allDay: !h.start, cat: L(/\bexamen|\bcontrol\b|\bprova\b/i.test(h.summary || h.title || '') ? 'examenes' : 'entregas'), type: /\bexamen|\bcontrol\b|\bprova\b/i.test(h.summary || h.title || '') ? 'examen' : 'entrega', ref: { id: h.id } }));
  }
  if (registry.enabled('projects')) for (const p of col('projects')) {
    if (p.status === 'archived') continue;
    for (const m of p.milestones || []) {
      if (!m.date || m.done) continue;
      const st = parseDayKey(m.date);
      if (st < from - DAY || st >= to) continue;
      out.push(mk({ key: `m:${p.id}:${m.id}`, source: 'milestone', title: `${p.name}: ${m.title}`, start: st, end: st + DAY, allDay: true, cat: L(null, p.cal), type: 'hito', ref: { id: p.id, mid: m.id }, editable: { move: true, resize: false, del: false } }));
    }
  }
  const now = Date.now();
  const list = dedupe(out).filter((e) => includeHidden || !isHidden(e.cat)).map((e) => ({ ...e, state: e.end <= now ? 'past' : e.start <= now ? 'now' : 'next' }));
  list.sort((a, b) => a.start - b.start || (b.allDay ? 1 : 0) - (a.allDay ? 1 : 0));
  markConflicts(list);
  return list;
}

// Overlapping timed events (excluding reminders/holidays) are flagged as conflicts.
export function markConflicts(list) {
  const timed = list.filter((e) => !e.allDay && !['recordatorio', 'festivo'].includes(e.type) && e.end > e.start);
  for (let i = 0; i < timed.length; i++) for (let j = i + 1; j < timed.length && timed[j].start < timed[i].end; j++) {
    if (timed[j].start < timed[i].end && timed[j].end > timed[i].start) { timed[i].conflict = true; timed[j].conflict = true; }
  }
  return list;
}
export const conflicts = (from, to) => events(from, to).filter((e) => e.conflict);
export const dayEvents = (t) => events(startOfDay(t), startOfDay(t) + DAY);
export function nextEvent(after = Date.now()) { return events(after - 6 * 3600000, after + 30 * DAY).find((e) => !e.allDay && e.end > after) || null; }

// ---------- writes, routed to each record's owner ----------
const pendingGoogle = () => import('./gcal.js');
export async function createLocal(data) {
  const e = store.col('events').put({ id: uid('ev'), kind: 'event', title: data.title || 'Evento', start: data.start, end: data.end ?? data.start + 3600000, allDay: !!data.allDay, cal: data.cal || '', location: data.location || '', description: data.description || '', link: data.link || '', priority: data.priority || '', reminders: data.reminders || [], rrule: data.rrule || null, files: data.files || [] });
  bus.emit('calendar:change');
  return e;
}
export async function moveEvent(ev, start, end) {
  const dur = ev.end - ev.start;
  end = end ?? start + dur;
  if (ev.source === 'google') return (await pendingGoogle()).updateEvent(ev.ref.id, { start, end, allDay: ev.allDay });
  if (ev.source === 'local') {
    const e = store.col('events').get(ev.ref.id);
    if (!e) return;
    if (e.rrule) { // move the whole series by the same offset
      const shift = start - ev.ref.occ;
      store.col('events').patch(e.id, { start: e.start + shift, end: (e.end || e.start) + shift + (end - start - dur) });
    } else store.col('events').patch(e.id, { start, end });
  }
  if (ev.source === 'exam') store.col('exams').patch(ev.ref.id, { date: startOfDay(start) + 12 * 3600000 });
  if (ev.source === 'task') store.col('tasks').patch(ev.ref.id, { due: startOfDay(start) + 12 * 3600000 });
  if (ev.source === 'session') { const d = new Date(start); store.col('sessions').patch(ev.ref.id, { date: dayKey(start), start: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, minutes: Math.max(15, Math.round((end - start) / 60000)) }); }
  if (ev.source === 'milestone') { const p = store.col('projects').get(ev.ref.id); if (p) store.col('projects').patch(p.id, { milestones: p.milestones.map((m) => (m.id === ev.ref.mid ? { ...m, date: dayKey(start) } : m)) }); }
  bus.emit('calendar:change');
}
export async function deleteEvent(ev, { series = true } = {}) {
  if (ev.source === 'google') return (await pendingGoogle()).deleteEvent(ev.ref.id);
  if (ev.source === 'local') {
    const e = store.col('events').get(ev.ref.id);
    if (!e) return;
    if (e.rrule && !series && ev.ref.occ) store.col('events').patch(e.id, { exdates: [...(e.exdates || []), dayKey(ev.ref.occ)] });
    else store.col('events').remove(e.id);
  }
  bus.emit('calendar:change');
}
export function updateLocal(id, patch) { store.col('events').patch(id, patch); bus.emit('calendar:change'); }
