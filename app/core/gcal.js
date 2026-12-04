// GoogleCalendarAdapter — two-way sync with the viewer's Google Calendar through
// the claude.ai connector (artifact `mcp` capability). Verified contract:
//   list_calendars → {calendars:[{id,summary,timeZone}]}
//   list_events    → {accessRole, events?:[…], nextPageToken?}  (no `events` key when empty)
//   create/update  → the full event object (with id, updated, start/end)
//   delete_event   → {id, status:'cancelled'}
// The connector offers NO push notifications and NO sync tokens, so "real time" =
// fetch on open, on window focus, on demand, and every N minutes while visible.
// Events are cached in the store (instant display), keyed by Google's event id
// (never duplicated). Writes check `updated` first to avoid clobbering changes.
import { store } from './store.js';
import { call, connectorError, getMcp, SERVERS } from './connectors.js';
import { bus, DAY, startOfDay, parseDayKey, sleep } from './util.js';
import { confirmDialog } from './ui.js';
import { calMeta, roleOf } from './calendar.js';

const S = SERVERS.cal;
export const meta = () => store.meta('gcal', { connected: false, calendars: [], defaultCal: '', auto: true, interval: 180000, lastSync: 0, lastError: '', errors: [] });
const setMeta = (p) => { store.setMeta('gcal', p); bus.emit('gcal:status', status()); };
const col = () => store.col('gcal');
const st = { syncing: false, available: null, timer: null, fetched: new Map() };

const hash = (s) => { let h = 5381; for (const c of String(s)) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return h.toString(36); };
export const calKey = (calendarId) => 'k' + hash(calendarId);
const docId = (key, eventId) => `${key}_${String(eventId).replace(/[^A-Za-z0-9_\-.~:@+]/g, '-')}`;
const tz = () => calMeta().tz || 'Europe/Madrid';
const wall = (ms) => new Intl.DateTimeFormat('sv-SE', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(ms)).replace(' ', 'T');
const httpsOnly = (u) => (typeof u === 'string' && /^https:\/\//.test(u) ? u : '');

export function status() {
  const m = meta();
  if (st.available === false) return { state: 'unavailable', label: 'Conectores no disponibles en esta vista' };
  if (!m.connected) return { state: 'off', label: 'Google Calendar no conectado' };
  if (st.syncing) return { state: 'syncing', label: 'Sincronizando…' };
  if (m.lastError) return { state: 'error', label: m.lastError, lastSync: m.lastSync };
  if (!m.lastSync) return { state: 'pending', label: 'Pendiente de sincronizar' };
  return { state: 'ok', label: 'Sincronizado', lastSync: m.lastSync };
}

// (Re)read the calendar list. The connector's list_calendars is NOT stable (it sometimes
// returns only a subset), so a calendar is never dropped just because one listing omits it:
// new calendars are added (visible) at once; a missing one is kept and synced by id, and is
// only removed (with its cache) after 3 consecutive listings without it AND a failed read.
export async function refreshCalendars({ quiet = false } = {}) {
  const p = await call(S, 'list_calendars', {}, { read: true, cache: false });
  const m = meta();
  if (!p || !Array.isArray(p.calendars)) return m.calendars; // unknown shape: keep what we have
  const prev = new Map(m.calendars.map((c) => [c.id, c]));
  const listed = new Set();
  const calendars = p.calendars.map((c) => {
    const id = String(c.id), name = String(c.summary || id), old = prev.get(id);
    listed.add(id);
    return { id, key: calKey(id), name, timeZone: c.timeZone || '', selected: old ? old.selected : true, role: roleOf(name), color: old?.color || '', accessRole: old?.accessRole || '', missing: 0 };
  });
  const removed = [];
  for (const old of m.calendars) {
    if (listed.has(old.id)) continue;
    const missing = (old.missing || 0) + 1;
    if (missing >= 3) {
      const alive = await call(S, 'list_events', { calendarId: old.id, startTime: wall(Date.now()), endTime: wall(Date.now() + DAY), pageSize: 1 }, { read: true, cache: false }).then(() => true, (e) => !/not.?found|404|tool_error/i.test(`${e?.code} ${e?.message}`));
      if (!alive) { removed.push(old); continue; }
    }
    calendars.push({ ...old, missing });
  }
  if (removed.length) { await store.load('gcal'); const keys = new Set(removed.map((c) => c.key)); for (const d of col().all()) if (keys.has(d.calKey)) col().remove(d.id); }
  const ids = new Set(calendars.map((c) => c.id));
  const added = calendars.filter((c) => !prev.has(c.id));
  const defaultCal = m.defaultCal && ids.has(m.defaultCal) ? m.defaultCal : (calendars.find((c) => /^tasks$/i.test(c.name)) || calendars.find((c) => c.role !== 'festivos') || calendars[0])?.id || '';
  setMeta({ calendars, defaultCal, calsAt: Date.now() });
  if (!quiet && prev.size) for (const c of added) bus.emit('notify', { key: 'gcal:new:' + c.id, cat: 'sync', app: 'calendar', title: 'Nuevo calendario de Google', body: `«${c.name}» se ha añadido al calendario.` });
  bus.emit('calendar:change');
  return calendars;
}
export async function connect() {
  setMeta({ connected: true, lastError: '' });
  let calendars;
  try { calendars = await refreshCalendars({ quiet: true }); } catch (e) { setMeta({ connected: meta().calendars.length > 0 }); throw e; }
  await syncNow();
  startAuto();
  return calendars;
}
export async function disconnect({ purge = false } = {}) {
  stopAuto();
  setMeta({ connected: false, lastSync: 0, lastError: '' });
  if (purge) await store.purgeKind('gcal');
}
export function setCalendar(id, patch) {
  setMeta({ calendars: meta().calendars.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  bus.emit('calendar:change');
}

function norm(ev, cal) {
  const allDay = !ev.start?.dateTime && !!ev.start?.date;
  const start = allDay ? parseDayKey(ev.start.date) : Date.parse(ev.start?.dateTime);
  const end = allDay ? parseDayKey(ev.end?.date || ev.start.date) : Date.parse(ev.end?.dateTime || ev.start?.dateTime);
  return {
    id: docId(cal.key, ev.id), calKey: cal.key, calendarId: cal.id, eventId: String(ev.id), summary: String(ev.summary || ''), description: String(ev.description || '').slice(0, 4000),
    location: String(ev.location || ''), htmlLink: httpsOnly(ev.htmlLink), colorId: ev.colorId || '', recurringEventId: ev.recurringEventId || '', updated: ev.updated || '',
    customRem: ev.useDefaultReminders === false || ev.reminders?.useDefault === false, status: ev.status || 'confirmed', attendees: Array.isArray(ev.attendees) ? ev.attendees.filter((a) => !a.self).length : 0, start, end: Math.max(end, start), allDay,
  };
}

// Fetch [from,to) for the selected calendars and reconcile the cache.
export async function syncRange(from, to, { quiet = false } = {}) {
  const m = meta();
  if (!m.connected) return;
  if (!(await getMcp())) { st.available = false; bus.emit('gcal:status', status()); return; }
  st.available = true;
  st.syncing = true; bus.emit('gcal:status', status());
  await store.load('gcal');
  if (Date.now() - (m.calsAt || 0) > 600000) { try { await refreshCalendars(); } catch { /* the event sync below reports connector errors */ } }
  let err = '';
  const cals = meta().calendars.filter((c) => c.selected);
  const known = new Set(meta().calendars.map((c) => c.key));
  for (const d of col().all()) if (!known.has(d.calKey)) col().remove(d.id); // cache of calendars that no longer exist
  const roles = {};
  for (const cal of cals) {
    try {
      const items = [];
      let token = null, complete = true;
      for (let page = 0; page < 8; page++) {
        const p = await call(S, 'list_events', { calendarId: cal.id, startTime: wall(from), endTime: wall(to), pageSize: 250, orderBy: 'startTime', ...(token ? { pageToken: token } : {}) }, { read: true, cache: false });
        if (p?.accessRole) roles[cal.id] = p.accessRole;
        items.push(...(p?.events || []));
        token = p?.nextPageToken;
        if (!token) break;
        if (page === 7) complete = false;
      }
      apply(cal, from, to, items, complete);
    } catch (e) {
      err = connectorError(e, S);
      if (e?.code === 'needs_reauth' || e?.code === 'server_not_connected' || e?.code === 'not_in_manifest') break;
    }
  }
  st.syncing = false;
  const errors = err ? [{ t: Date.now(), msg: err }, ...(m.errors || [])].slice(0, 10) : m.errors;
  setMeta({ calendars: meta().calendars.map((c) => (roles[c.id] ? { ...c, accessRole: roles[c.id] } : c)), lastSync: err ? m.lastSync : Date.now(), lastError: err, errors });
  if (err && !quiet) bus.emit('notify', { key: 'gsync:' + err.slice(0, 40) + ':' + new Date().getHours(), cat: 'sync', app: 'calendar', title: 'Error al sincronizar Google Calendar', body: err });
  bus.emit('calendar:change');
  if (!err) {
    await import('./reconcile.js').then((r) => r.reconcile()).catch((e) => console.warn('reconcile', e));
    if (phone().on) await applyPhoneAlerts().catch((e) => console.warn('phone alerts', e));
  }
}
function apply(cal, from, to, items, complete) {
  const c = col();
  const seen = new Set();
  for (const ev of items) {
    if (!ev?.id || !(ev.start?.dateTime || ev.start?.date)) continue;
    const d = norm(ev, cal);
    seen.add(d.id);
    const old = c.get(d.id);
    if (old && old.updated === d.updated && old.start === d.start && old.end === d.end && old.status === d.status) continue;
    c.put(d);
  }
  if (complete) for (const old of c.all()) if (old.calKey === cal.key && old.start < to && old.end >= from && !seen.has(old.id)) c.remove(old.id); // deleted in Google
}

export const baseRange = () => [startOfDay() - 21 * DAY, startOfDay() + 120 * DAY];
export function syncNow(opts) { const [a, b] = baseRange(); return syncRange(a, b, opts); }
// Calendar views ask for far ranges on demand (throttled per month window).
export function ensureRange(from, to) {
  const [a, b] = baseRange();
  if (!meta().connected || (from >= a && to <= b)) return;
  const k = `${startOfDay(from)}-${startOfDay(to)}`;
  if (Date.now() - (st.fetched.get(k) || 0) < 300000) return;
  st.fetched.set(k, Date.now());
  syncRange(from, to, { quiet: true });
}

// periodic refresh only while visible; catch-up on return
export function startAuto() {
  stopAuto();
  const m = meta();
  if (!m.connected || !m.auto) return;
  const tick = () => { if (document.visibilityState === 'visible' && !st.syncing && Date.now() - meta().lastSync >= meta().interval - 1000) syncNow({ quiet: true }); };
  st.timer = setInterval(tick, Math.max(60000, m.interval));
  st.vis = () => { if (document.visibilityState === 'visible') tick(); };
  document.addEventListener('visibilitychange', st.vis);
  addEventListener('focus', st.vis);
}
export function stopAuto() { clearInterval(st.timer); st.timer = null; if (st.vis) { document.removeEventListener('visibilitychange', st.vis); removeEventListener('focus', st.vis); } }

// ---------- writes ----------
const calById = (id) => meta().calendars.find((c) => c.id === id);
export async function createEvent({ title, start, end, allDay, description, location, rrule, calendarId, reminders }) {
  const cal = calById(calendarId || meta().defaultCal);
  if (!cal) throw { msg: 'Elige un calendario de Google para guardar el evento.' };
  const input = { calendarId: cal.id, summary: title, timeZone: tz() };
  if (allDay) { input.allDay = true; input.startTime = wall(startOfDay(start)).slice(0, 10) + 'T00:00:00'; input.endTime = wall(Math.max(startOfDay(end || start + DAY), startOfDay(start) + DAY)).slice(0, 10) + 'T00:00:00'; }
  else { input.startTime = wall(start); input.endTime = wall(end || start + 3600000); }
  if (description) input.description = description;
  if (location) input.location = location;
  if (rrule) input.recurrenceData = [rrule];
  const rem = reminders?.length ? reminders : phoneMinutesFor(cal, title);
  if (rem?.length) input.overrideReminders = rem.map((minutes) => ({ method: 'popup', minutes }));
  const ev = await call(S, 'create_event', input);
  if (ev?.id && rem?.length && !reminders?.length) markApplied(String(ev.id), rem);
  if (ev?.id) store.col('gcal').put(norm(ev, cal));
  else setTimeout(() => syncNow({ quiet: true }), 500); // unknown shape: reconcile by re-reading
  bus.emit('calendar:change');
  return ev;
}

async function fresh(doc) {
  try { return await call(S, 'get_event', { calendarId: doc.calendarId, eventId: doc.eventId }, { read: true, cache: false }); } catch { return null; }
}
export async function updateEvent(id, changes) {
  const doc = store.col('gcal').get(id);
  if (!doc) return;
  if (doc.attendees > 0 && !(await confirmDialog(`Este evento tiene ${doc.attendees} invitado(s). El cambio se aplicará también para ellos en Google Calendar.`, { title: 'Evento con invitados', ok: 'Aplicar cambio' }))) return;
  const remote = await fresh(doc);
  if (remote?.updated && doc.updated && remote.updated !== doc.updated) {
    const ok = await confirmDialog('Este evento ha cambiado en Google Calendar desde la última sincronización. ¿Sobrescribir con tus cambios?', { title: 'Cambio simultáneo', ok: 'Sobrescribir' });
    if (!ok) { syncNow({ quiet: true }); return; }
  }
  const input = { calendarId: doc.calendarId, eventId: doc.eventId, timeZone: tz() };
  if (changes.title != null) input.summary = changes.title;
  if (changes.description != null) input.description = changes.description;
  if (changes.location != null) input.location = changes.location;
  if (changes.start != null) {
    const allDay = changes.allDay ?? doc.allDay;
    if (allDay) { input.allDay = true; input.startTime = wall(startOfDay(changes.start)).slice(0, 10) + 'T00:00:00'; input.endTime = wall(startOfDay(changes.start) + Math.max(DAY, startOfDay(changes.end || doc.end) - startOfDay(doc.start))).slice(0, 10) + 'T00:00:00'; }
    else { input.startTime = wall(changes.start); input.endTime = wall(changes.end ?? changes.start + (doc.end - doc.start)); }
  }
  const prev = { ...doc };
  if (changes.start != null) store.col('gcal').patch(id, { start: changes.start, end: changes.end ?? changes.start + (doc.end - doc.start) }); // optimistic
  bus.emit('calendar:change');
  try {
    const ev = await call(S, 'update_event', input);
    const cal = meta().calendars.find((c) => c.key === doc.calKey);
    if (ev?.id && cal) store.col('gcal').put(norm(ev, cal));
  } catch (e) {
    store.col('gcal').put(prev);
    throw { msg: connectorError(e, S) };
  } finally { bus.emit('calendar:change'); }
}
export async function deleteEvent(id) {
  const doc = store.col('gcal').get(id);
  if (!doc) return;
  const extra = doc.attendees > 0 ? ` Tiene ${doc.attendees} invitado(s): se les notificará.` : '';
  const rec = doc.recurringEventId ? ' Es una ocurrencia de un evento repetido: solo se borra esta.' : '';
  if (!(await confirmDialog(`Se eliminará «${doc.summary}» de Google Calendar.${extra}${rec}`, { title: 'Eliminar evento', danger: true, ok: 'Eliminar' }))) return false;
  await call(S, 'delete_event', { calendarId: doc.calendarId, eventId: doc.eventId });
  store.col('gcal').remove(id);
  bus.emit('calendar:change');
  return true;
}
// Upload a local event to Google (then the local copy is removed: one source of truth).
export async function uploadLocal(localEvent, calendarId) {
  const { toGoogleRRule } = await import('./calendar.js');
  await createEvent({ title: localEvent.title, start: localEvent.start, end: localEvent.end, allDay: localEvent.allDay, description: localEvent.description, location: localEvent.location, rrule: toGoogleRRule(localEvent.rrule), calendarId });
  store.col('events').remove(localEvent.id);
  bus.emit('calendar:change');
}
export const writableCalendars = () => meta().calendars.filter((c) => c.selected && (!c.accessRole || ['owner', 'writer'].includes(c.accessRole)));
void sleep;

// ---------- phone alerts (iPhone/Android notifications through the Google Calendar app) ----------
// An artifact cannot send push notifications itself (no service worker, no server). What CAN reach
// the phone are Google Calendar reminders: the Google Calendar app notifies natively. With the
// user's explicit OK (Ajustes → Integraciones), exams and homework/reminders in the user's own
// writable calendars get popup reminders. Events with the user's own custom reminders, attendees
// or recurrence are never touched. At most 8 updates per sync (gentle on the connector).
export const phone = () => store.meta('phoneAlerts', { on: false, exam: [2880, 1440, 60], hw: [1440, 60], applied: {} });
const EXAM_RE = /\bexamen|\bcontrol\b|\bprova\b|\bexam\b/i;
export function phoneKind(cal, title) {
  if (!cal || /^[✅✔]/u.test(title || '')) return null;
  const role = cal.role || roleOf(cal.name);
  if (role === 'examenes' || EXAM_RE.test(title || '')) return role === 'festivos' || role === 'completadas' ? null : 'exam';
  if (role === 'entregas') return 'hw';
  return null;
}
function phoneMinutesFor(cal, title) { const p = phone(); if (!p.on) return null; const k = phoneKind(cal, title); return k ? p[k] : null; }
const sig = (mins) => mins.slice().sort((a, b) => b - a).join(',');
export function markApplied(eventId, mins) { store.setMeta('phoneAlerts', { applied: { ...phone().applied, [eventId]: sig(mins) } }); }
// events that would get (or need refreshed) reminders
export function phoneCandidates(horizonDays = 60) {
  const p = phone(); const now = Date.now();
  const cals = new Map(meta().calendars.filter((c) => c.selected && (!c.accessRole || ['owner', 'writer'].includes(c.accessRole))).map((c) => [c.key, c]));
  return store.col('gcal').all().filter((g) => {
    const cal = cals.get(g.calKey); const k = phoneKind(cal, g.summary);
    if (!k || g.start <= now || g.start > now + horizonDays * DAY || g.attendees > 0 || g.recurringEventId || g.status === 'cancelled') return false;
    const mine = p.applied[g.eventId];
    if (mine === sig(p[k])) return false;            // already done with these settings
    if (g.customRem && !mine) return false;          // the user's own reminders: respect them
    return true;
  }).map((g) => ({ doc: g, kind: phoneKind(cals.get(g.calKey), g.summary) }));
}
export async function applyPhoneAlerts({ limit = 8 } = {}) {
  const p = phone(); if (!p.on) return 0;
  let n = 0;
  for (const { doc, kind } of phoneCandidates().slice(0, limit)) {
    const mins = p[kind];
    try {
      const ev = await call(S, 'update_event', { calendarId: doc.calendarId, eventId: doc.eventId, overrideReminders: mins.map((minutes) => ({ method: 'popup', minutes })), notificationLevel: 'NONE' });
      const cal = meta().calendars.find((c) => c.key === doc.calKey);
      if (ev?.id && cal) store.col('gcal').put(norm(ev, cal)); else store.col('gcal').patch(doc.id, { customRem: true });
      markApplied(doc.eventId, mins); n++;
    } catch (e) { console.warn('phone alert', doc.summary, connectorError(e, S)); break; }
  }
  return n;
}
// turn off: give the events we touched back their calendar's default reminders
export async function removePhoneAlerts() {
  const p = phone(); const ids = Object.keys(p.applied || {});
  const docs = store.col('gcal').all().filter((g) => ids.includes(g.eventId) && g.start > Date.now());
  let n = 0;
  for (const d of docs) {
    try { await call(S, 'update_event', { calendarId: d.calendarId, eventId: d.eventId, useDefaultReminders: true, notificationLevel: 'NONE' }); store.col('gcal').patch(d.id, { customRem: false }); n++; } catch (e) { console.warn('phone alert off', connectorError(e, S)); }
  }
  store.setMeta('phoneAlerts', { on: false, applied: {} });
  return n;
}
