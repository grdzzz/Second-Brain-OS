// Notas y deberes: tell it what you'd tell Claude in a chat —
//   "un 10 en el examen de Programació del RA2"      → writes the grade in your Google Sheets grade book
//   "tengo deberes de Xarxes para el martes"          → Google Calendar event at that class's time (yellow)
//   "ya he hecho los deberes de programación"         → event turns gray (Graphite) with ✅ in the title
// Claude (quick tier, one small call) only classifies the sentence; everything
// else is deterministic: reads to locate the target, a preview, then the write.
// Calendar / sheet IDs are discovered at runtime and stored in the user's private settings.
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { on, toast, empty, confirmDialog, popMenu } from '../core/ui.js';
import { esc, norm, uid, dayKey, parseDayKey, startOfDay, DAY, fmtRel, cap, bus } from '../core/util.js';
import { ask, errorText, status as aiStatus } from '../core/ai.js';
import { call, connectorError, connectorStatus, SERVERS } from '../core/connectors.js';
import * as xp from '../core/xp.js';
import { langForSubjectName } from '../core/studylang.js';

const TZ = 'Europe/Madrid';
const COLOR_TODO = '5'; // banana (yellow)
const COLOR_DONE = '8'; // graphite (gray)
const hw = () => store.col('homework');
const grades = () => store.col('grades');
const cfg = () => store.meta('school', { sheetId: '', sheetName: '', tasksCal: '', tasksName: '', examCal: '', examName: '', doneCal: '', doneName: '', classCal: '', className: '', tabs: [], confirm: true });
// Exams/controls go to the exams calendar when one is configured; everything else to the homework one.
// homework is written down in the study language (Catalan; English for the English subject)
const hwWord = (subject) => (langForSubjectName(subject) === 'en' ? 'Homework' : langForSubjectName(subject) === 'es' ? 'Deberes' : 'Deures');
const isExam = (t) => /\bexamen|\bcontrol\b|\bprova\b|\bexam\b/i.test(String(t || ''));
const calFor = (summary) => { const c = cfg(); return isExam(summary) && c.examCal ? { id: c.examCal, name: c.examName || 'exámenes' } : { id: c.tasksCal, name: c.tasksName || 'Tasks' }; };
const watchedCals = () => { const c = cfg(); return [...new Set([c.tasksCal, c.examCal].filter(Boolean))]; };
// Pick the dedicated "deberes" / "exámenes" calendars once if they exist and the user still uses the generic one.
function autoPick(list) {
  const c = cfg(); const patch = {};
  const done = list.find((x) => /complet|hechas?\b|fetes?\b|done/i.test(x.name));
  if (done && !c.doneSet) { setCfg({ doneCal: done.id, doneName: done.name, doneSet: true }); toast(`Al marcar algo como hecho se moverá a «${done.name}». Puedes cambiarlo en Configurar.`, 'info', 7000); }
  const deb = list.find((x) => /^(deberes|deures|homework)$/i.test(x.name)); const exa = list.find((x) => /^(ex[aà]menes|exàmens|examens|exams?)$/i.test(x.name));
  if (!c.autoPicked) {
    if (deb && (!c.tasksCal || /^tasks$/i.test(c.tasksName))) Object.assign(patch, { tasksCal: deb.id, tasksName: deb.name });
    if (exa && !c.examCal) Object.assign(patch, { examCal: exa.id, examName: exa.name });
    if (Object.keys(patch).length) { patch.autoPicked = true; setCfg(patch); toast(`Notas y deberes usa ahora ${[patch.tasksName && `«${patch.tasksName}» para los deberes`, patch.examName && `«${patch.examName}» para los exámenes`].filter(Boolean).join(' y ')}. Puedes cambiarlo en Configurar.`, 'info', 8000); }
  }
}
const setCfg = (p) => store.setMeta('school', p);

// Generic subject aliases (Spanish/Catalan/English) → matched against sheet tabs and class titles.
const ALIASES = {
  programacio: ['programacio', 'programacion', 'programming', 'javascript', 'js', 'java', 'python', 'html', 'css'],
  so: ['s.o.', 'so', 'sistemas operativos', 'sistemes operatius', 'sistemes'],
  xarxes: ['xarxes', 'redes', 'xarxa', 'networks'],
  ipo: ['ipo', 'interfaces'],
  hardware: ['hardware', 'montaje', 'muntatge'],
  digi: ['digi', 'digitalitzacio', 'digitalizacion'],
  soste: ['soste', 'sostenibilitat', 'sostenibilidad'],
  ingles: ['ingles', 'angles', 'english', 'anglès'],
  ofimatica: ['ofimatica', 'office'],
};
const keyOf = (s) => norm(s).replace(/[^a-z0-9]/g, '');
function aliasesFor(subject) {
  const k = keyOf(subject);
  const hit = Object.entries(ALIASES).find(([key, list]) => key === k || list.some((a) => keyOf(a) === k));
  return [...new Set([norm(subject), ...(hit ? hit[1] : [])])];
}
// does a class title like "OPT - Programació INF0 Antúnez" belong to subject?
function titleMatches(title, subject) {
  const tokens = norm(title).replace(/[^a-z0-9.]+/g, ' ').split(' ').filter(Boolean);
  return aliasesFor(subject).some((a) => {
    const ak = a.replace(/\./g, '');
    if (a.includes(' ')) return norm(title).includes(a);
    return tokens.some((t) => { const tk = t.replace(/\./g, ''); return tk === ak || (ak.length >= 4 && tk.startsWith(ak)); });
  });
}
const subjects = () => (cfg().tabs?.length ? cfg().tabs : ['Programació', 'S.O.', 'Xarxes', 'IPO', 'Hardware', 'Digi', 'Soste', 'Inglés', 'Ofimàtica']);
const colL = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - m) / 26); } return s; };
const q = (tab) => `'${String(tab).replace(/'/g, "''")}'`;
const safeCell = (s) => String(s || '').trim().replace(/^[=+\-@]+/, '').slice(0, 120);
const isoLocal = (dt) => String(dt || '').slice(0, 19); // "2026-11-30T12:30:00+01:00" → "2026-11-30T12:30:00"
const hhmm = (iso) => String(iso).slice(11, 16);
const fmtDay = (k) => cap(new Date(parseDayKey(k)).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }));
// '' / null / undefined → null (NOT 0: an empty weight must never overwrite the sheet's weight with 0 %)
const num = (v) => { const s = String(v ?? '').trim().replace(',', '.').replace('%', ''); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; };

let el, ctx, offs = [];
const st = { busy: false, action: null, log: [], status: null, calendars: null, sheets: null, setupOpen: false, syncing: false, syncErr: '' };

// ---------- setup ----------
async function loadCalendars() {
  st.busy = true; render();
  try {
    const p = await call(SERVERS.cal, 'list_calendars', {}, { read: true });
    st.calendars = (p?.calendars || []).map((c) => ({ id: String(c.id), name: String(c.summary || c.id) }));
    const c = cfg();
    const patch = {};
    if (!c.tasksCal) { const t = st.calendars.find((x) => /^tasks$|tareas|deberes/i.test(x.name)); if (t) Object.assign(patch, { tasksCal: t.id, tasksName: t.name }); }
    if (!c.classCal) { const t = st.calendars.find((x) => /smx|horari|horario|clases|classes/i.test(x.name)); if (t) Object.assign(patch, { classCal: t.id, className: t.name }); }
    if (Object.keys(patch).length) setCfg(patch);
    autoPick(st.calendars);
  } catch (e) { toast(connectorError(e, SERVERS.cal), 'error', 7000); }
  st.busy = false; render();
}
async function findSheets(name = 'Notas') {
  st.busy = true; render();
  try {
    const p = await call(SERVERS.drive, 'search_files', { query: `title contains '${name.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.spreadsheet'`, excludeContentSnippets: true, pageSize: 10 }, { read: true });
    st.sheets = (p?.files || []).map((f) => ({ id: String(f.id), name: String(f.title || f.id) }));
    if (!st.sheets.length) toast('No he encontrado hojas con ese nombre. Pega el enlace de la hoja.', 'info', 5000);
    if (st.sheets.length === 1 && !cfg().sheetId) await useSheet(st.sheets[0].id, st.sheets[0].name);
  } catch (e) { toast(connectorError(e, SERVERS.drive), 'error', 7000); }
  st.busy = false; render();
}
async function useSheet(id, name = '') {
  try {
    const p = await call(SERVERS.sheets, 'get_spreadsheet', { spreadsheetId: id, fields: ['properties.title', 'sheets.properties.title'] }, { read: true });
    const root = p?.content || p || {};
    const tabs = (root.sheets || []).map((s) => String(s.properties?.title || '')).filter((t) => t && !/^(resumen|resum|summary)$/i.test(t));
    setCfg({ sheetId: id, sheetName: name || root.properties?.title || 'Hoja de notas', tabs });
    toast(`Hoja conectada: ${tabs.length} asignaturas`, 'ok');
  } catch (e) { toast(connectorError(e, SERVERS.sheets), 'error', 7000); }
  render();
}

// ---------- 1) classify with Claude (one quick JSON call) ----------
async function classify(text) {
  const today = new Date();
  const subs = subjects();
  const prompt = `Eres el asistente académico de un estudiante. Clasifica su mensaje y extrae los datos.
Hoy es ${today.toLocaleDateString('es-ES', { weekday: 'long' })} ${dayKey()} (zona ${TZ}).
Asignaturas válidas (devuelve EXACTAMENTE uno de estos nombres): ${subs.map((s) => `"${s}" (${aliasesFor(s).join(', ')})`).join('; ')}.
Tipos: "grade" = comunica una nota que ha sacado; "homework" = tiene deberes, una tarea, una entrega, un trabajo o un examen pendiente; "done" = dice que ya ha hecho o entregado algo; "other" = otra cosa.
Responde solo con JSON: {"type": "grade"|"homework"|"done"|"other", "subject": nombre exacto o null, "ra": número del RA o null, "activity": nombre corto de la actividad para la hoja de notas, en catalán (p. ej. "Examen JavaScript", "Pràctica de xarxes") o null, "grade": nota numérica 0-10 o null, "weight": peso en % si lo dice o null, "date": "YYYY-MM-DD" de entrega o del examen (resuelve "el martes", "mañana", "el 3"... a la próxima fecha desde hoy) o null, "title": qué hay que hacer, breve, sin la asignatura y SIEMPRE en catalán (p. ej. "Exercicis de bucles", "Treball de xarxes", "Examen" si es un examen); si la asignatura es Inglés, en inglés (p. ej. "Reading exercises") o null, "reply": solo si type es "other", una respuesta breve en castellano}.
Mensaje del estudiante: «${text.replace(/[«»]/g, '"').slice(0, 600)}»`;
  const r = await ask(prompt, { task: 'light', json: true, cache: false });
  if (!r || typeof r !== 'object') throw { code: 'invalid_json' };
  const subject = subs.find((s) => s === r.subject) || subs.find((s) => keyOf(s) === keyOf(r.subject || '')) || subs.find((s) => r.subject && titleMatches(String(r.subject), s)) || null;
  return {
    type: ['grade', 'homework', 'done', 'other'].includes(r.type) ? r.type : 'other', subject,
    ra: Number.isFinite(Number(r.ra)) && Number(r.ra) > 0 ? Math.round(Number(r.ra)) : null,
    activity: r.activity ? String(r.activity).slice(0, 80) : '', grade: num(r.grade), weight: num(r.weight),
    date: /^\d{4}-\d{2}-\d{2}$/.test(r.date || '') ? r.date : null, title: r.title ? String(r.title).slice(0, 100) : '', reply: String(r.reply || ''), text,
  };
}

// ---------- 2) prepare: safe reads that locate the exact target ----------
async function prepareGrade(a) {
  const c = cfg();
  if (!c.sheetId) throw { msg: 'Conecta primero tu hoja de notas (Configurar).' };
  if (!a.subject) throw { msg: '¿De qué asignatura es la nota?' };
  if (!a.ra) throw { msg: '¿De qué RA es la nota? (p. ej. «del RA2»)' };
  if (a.grade == null || a.grade < 0 || a.grade > 10) throw { msg: 'No he entendido la nota (0-10).' };
  const head = await call(SERVERS.sheets, 'get_values', { spreadsheetId: c.sheetId, range: `${q(a.subject)}!A4:AZ4` }, { read: true, cache: false });
  const row4 = head?.values?.[0] || [];
  const col = row4.findIndex((v) => new RegExp(`^\\s*RA\\s*0?${a.ra}\\b`, 'i').test(String(v)));
  if (col < 0) throw { msg: `No encuentro el bloque RA${a.ra} en la pestaña «${a.subject}».` };
  const range = `${q(a.subject)}!${colL(col)}9:${colL(col + 2)}48`;
  const block = (await call(SERVERS.sheets, 'get_values', { spreadsheetId: c.sheetId, range }, { read: true, cache: false }))?.values || [];
  const rows = Array.from({ length: 40 }, (_, i) => ({ r: 9 + i, name: String(block[i]?.[0] ?? '').trim(), grade: String(block[i]?.[1] ?? '').trim(), weight: String(block[i]?.[2] ?? '').trim() }));
  const activity = a.activity || 'Examen';
  let target = rows.find((x) => x.name && norm(x.name) === norm(activity));
  const overwrite = !!(target && target.grade);
  if (!target) target = rows.find((x) => (!x.name || /^actividad\s*\d+$/i.test(x.name)) && !x.grade);
  if (!target) throw { msg: `El RA${a.ra} de «${a.subject}» no tiene filas libres (9-48). Inserta filas en la tabla.` };
  return { ...a, activity, col, row: target.r, cell: `${colL(col)}${target.r}`, overwrite, prev: target, existingWeight: target.weight };
}

async function classesOn(date, subject) {
  const c = cfg();
  if (!c.classCal) return [];
  const next = dayKey(parseDayKey(date) + DAY + 3600000);
  const p = await call(SERVERS.cal, 'list_events', { calendarId: c.classCal, startTime: `${date}T00:00:00`, endTime: `${next}T00:00:00`, pageSize: 30, orderBy: 'startTime' }, { read: true });
  return (p?.events || []).filter((e) => e.start?.dateTime && titleMatches(e.summary || '', subject)).map((e) => ({ title: String(e.summary), start: isoLocal(e.start.dateTime), end: isoLocal(e.end?.dateTime || e.start.dateTime) }));
}
async function prepareHomework(a) {
  const c = cfg();
  if (!c.tasksCal) throw { msg: 'Elige primero el calendario donde apuntar los deberes (Configurar).' };
  if (!a.subject) throw { msg: '¿De qué asignatura son los deberes?' };
  if (!a.date) throw { msg: '¿Para qué día son?' };
  if (a.date < dayKey()) throw { msg: `La fecha (${fmtDay(a.date)}) ya ha pasado. ¿Qué día es?` };
  const classes = await classesOn(a.date, a.subject);
  const summary = `${a.subject} - ${a.title || hwWord(a.subject)}`;
  const next = dayKey(parseDayKey(a.date) + DAY + 3600000);
  const target = calFor(summary);
  const existing = (await call(SERVERS.cal, 'list_events', { calendarId: target.id, startTime: `${a.date}T00:00:00`, endTime: `${next}T00:00:00`, pageSize: 50 }, { read: true, cache: false }))?.events || [];
  const dup = existing.find((e) => norm(String(e.summary || '').replace(/^✅\s*/, '')) === norm(summary));
  return { ...a, summary, classes, pick: classes.length ? 0 : -1, start: classes[0] ? hhmm(classes[0].start) : '', end: classes[0] ? hhmm(classes[0].end) : '', dup: dup ? String(dup.summary) : '' };
}
async function prepareDone(a) {
  const c = cfg();
  if (!c.tasksCal) throw { msg: 'Elige primero el calendario de deberes (Configurar).' };
  const from = dayKey(Date.now() - 30 * DAY), to = dayKey(Date.now() + 60 * DAY);
  const evs = [];
  for (const calendarId of watchedCals()) {
    const p = await call(SERVERS.cal, 'list_events', { calendarId, startTime: `${from}T00:00:00`, endTime: `${to}T00:00:00`, pageSize: 100, orderBy: 'startTime', ...(a.subject ? {} : { fullText: a.title || a.text }) }, { read: true, cache: false });
    evs.push(...(p?.events || []).filter((e) => !/^✅/.test(e.summary || '') && (!a.subject || titleMatches(e.summary || '', a.subject)))
      .map((e) => ({ id: String(e.id), calendarId, summary: String(e.summary || ''), date: String(e.start?.dateTime || e.start?.date || '').slice(0, 10), start: e.start?.dateTime ? hhmm(isoLocal(e.start.dateTime)) : '' })));
  }
  if (!evs.length) throw { msg: a.subject ? `No encuentro deberes pendientes de ${a.subject} en «${c.tasksName || 'Tasks'}». ¿Para qué día eran?` : 'No encuentro esos deberes pendientes en tu calendario.' };
  // closest first: earliest date from today, then past ones
  const t = dayKey();
  evs.sort((x, y) => {
    const fx = x.date >= t, fy = y.date >= t;
    if (fx !== fy) return fx ? -1 : 1;
    return fx ? x.date.localeCompare(y.date) : y.date.localeCompare(x.date);
  });
  return { ...a, candidates: evs, pick: 0 };
}

// ---------- 3) execute (writes) ----------
async function runGrade(a) {
  const c = cfg();
  const weight = num(a.weight ?? a.existingWeight);
  const values = [[safeCell(a.activity), a.grade]];
  if (a.weight != null) values[0].push(a.weight / 100);
  await call(SERVERS.sheets, 'update_values', { spreadsheetId: c.sheetId, range: `${q(a.subject)}!${a.cell}:${colL(a.col + values[0].length - 1)}${a.row}`, values });
  // read back: confirms the write and shows the recomputed RA grade (row 5, next column)
  const back = await call(SERVERS.sheets, 'get_values', { spreadsheetId: c.sheetId, range: `${q(a.subject)}!${colL(a.col)}5:${colL(a.col + 1)}5` }, { read: true, cache: false }).catch(() => null);
  const raGrade = back?.values?.[0]?.[1] ?? '';
  grades().put({ subject: a.subject, ra: a.ra, activity: a.activity, grade: a.grade, weight: a.weight ?? weight, cell: `${a.subject}!${a.cell}`, raGrade: String(raGrade) });
  return `Nota guardada en ${a.subject} › RA${a.ra} (${a.cell}): ${a.activity} = ${String(a.grade).replace('.', ',')}${raGrade ? `. Nota del RA${a.ra} ahora: ${raGrade}` : ''}.${weight == null && a.weight == null ? ' Esa fila no tiene peso: ponle uno en la hoja para que cuente en la media.' : ''}`;
}
async function runHomework(a) {
  const c = cfg();
  if (!a.start || !a.end) throw { msg: 'Indica la hora de inicio y fin.' };
  const target = calFor(a.summary);
  const input = { calendarId: target.id, summary: a.summary, startTime: `${a.date}T${a.start}:00`, endTime: `${a.date}T${a.end}:00`, timeZone: TZ, colorId: COLOR_TODO };
  const g = await import('../core/gcal.js');
  const ph = g.phone(); const rem = ph.on ? (isExam(a.summary) ? ph.exam : ph.hw) : null; // phone alert (Google Calendar app)
  if (rem?.length) input.overrideReminders = rem.map((minutes) => ({ method: 'popup', minutes }));
  const p = await call(SERVERS.cal, 'create_event', input);
  const eventId = String(p?.id || p?.event?.id || p?.eventId || '');
  if (eventId && rem?.length) g.markApplied(eventId, rem);
  let taskId = null;
  if (registry.enabled('planner')) {
    await store.load('tasks');
    taskId = store.col('tasks').put({ title: a.summary, status: 'todo', priority: 'med', due: parseDayKey(a.date) + 12 * 3600000, subtasks: [], source: 'calendar', eventId }).id;
  }
  hw().put({ eventId, calendarId: target.id, subject: a.subject, title: a.title, summary: a.summary, date: a.date, start: a.start, end: a.end, status: 'pending', taskId });
  void c;
  return `Apuntado en ${target.name} el ${fmtDay(a.date).toLowerCase()} de ${a.start} a ${a.end}, en amarillo.`;
}
// "Done" = move the event to the completed calendar (copy with ✅ there, then delete the original),
// so hiding that calendar hides finished things. Safe order: create first, delete second; if the
// delete fails the copy is removed again and we fall back to graying the original with ✅.
// Events with guests or recurring ones are never moved (only grayed).
async function moveToDone(calId, id, clean) {
  const c = cfg();
  if (!c.doneCal || c.doneCal === calId) return null;
  const ev = await call(SERVERS.cal, 'get_event', { calendarId: calId, eventId: id }, { read: true, cache: false });
  if (!ev || ev.recurringEventId || (Array.isArray(ev.attendees) && ev.attendees.some((a) => !a.self))) return null;
  const allDay = !ev.start?.dateTime && !!ev.start?.date;
  const input = { calendarId: c.doneCal, summary: `✅ ${clean}`, colorId: COLOR_DONE, timeZone: ev.start?.timeZone || TZ,
    startTime: allDay ? `${ev.start.date}T00:00:00` : isoLocal(ev.start.dateTime), endTime: allDay ? `${ev.end?.date || ev.start.date}T00:00:00` : isoLocal(ev.end?.dateTime || ev.start.dateTime) };
  if (allDay) input.allDay = true;
  if (ev.description) input.description = String(ev.description);
  if (ev.location) input.location = String(ev.location);
  const copy = await call(SERVERS.cal, 'create_event', input);
  const newId = String(copy?.id || '');
  if (!newId) return null;
  try { await call(SERVERS.cal, 'delete_event', { calendarId: calId, eventId: id }); }
  catch (e) { await call(SERVERS.cal, 'delete_event', { calendarId: c.doneCal, eventId: newId }).catch(() => {}); return null; }
  // local cache: the original disappears at once; the copy arrives with the next sync
  await store.load('gcal').catch(() => {});
  for (const d of store.col('gcal').all().filter((g) => g.eventId === id)) store.col('gcal').remove(d.id);
  import('../core/gcal.js').then((g) => g.syncNow({ quiet: true })).catch(() => {});
  bus.emit('calendar:change');
  return { id: newId, calendarId: c.doneCal, name: c.doneName || 'Cosas Completadas' };
}
async function markDone({ id, summary, calendarId }) {
  const c = cfg();
  const clean = String(summary).replace(/^✅\s*/, '');
  const local = hw().all().find((h) => h.eventId === id);
  const calId = calendarId || local?.calendarId || c.tasksCal;
  const moved = await moveToDone(calId, id, clean);
  if (!moved) await call(SERVERS.cal, 'update_event', { calendarId: calId, eventId: id, colorId: COLOR_DONE, summary: `✅ ${clean}` });
  if (local) {
    hw().patch(local.id, { status: 'done', doneAt: Date.now(), summary: clean, ...(moved ? { eventId: moved.id, calendarId: moved.calendarId, movedFrom: calId } : {}) });
    if (local.taskId && registry.enabled('planner')) { await store.load('tasks'); if (store.col('tasks').get(local.taskId)) store.col('tasks').patch(local.taskId, { status: 'done', doneAt: Date.now() }); }
  } else hw().put({ eventId: id, calendarId: calId, summary: clean, title: clean, date: '', status: 'done', doneAt: Date.now() });
  xp.event('task');
  return moved ? `Hecho: «${clean}» movido a «${moved.name}» ✅.` : `Hecho: «${clean}» ahora está en gris con ✅.`;
}

// ---------- orchestration ----------
function logLine(text, kind = 'ok') { st.log.unshift({ t: Date.now(), text, kind }); st.log = st.log.slice(0, 20); }

async function handle(text) {
  if (!text.trim()) return;
  if (!aiStatus().ready) { st.action = { type: 'manual', text }; render(); return; }
  st.busy = true; st.action = { type: 'thinking', text }; render();
  try {
    const a = await classify(text);
    await prepare(a);
  } catch (e) {
    st.action = { type: 'error', text, msg: e?.msg || (e?.server ? connectorError(e) : errorText(e)) };
  }
  st.busy = false; render();
}
async function prepare(a) {
  st.busy = true; render();
  try {
    if (a.type === 'other') { st.action = { type: 'other', text: a.text, msg: a.reply || 'No es ni una nota ni unos deberes. Prueba: «un 8 en el examen de Xarxes del RA1».' }; return; }
    const prepared = a.type === 'grade' ? await prepareGrade(a) : a.type === 'homework' ? await prepareHomework(a) : await prepareDone(a);
    st.action = { ...prepared, stage: 'preview' };
    if (!cfg().confirm && a.type !== 'done' && !prepared.overwrite && !prepared.dup && (a.type !== 'homework' || prepared.start)) await execute();
  } catch (e) {
    st.action = { ...a, stage: 'needs', msg: e?.msg || (e?.server ? connectorError(e) : errorText(e)) };
  } finally { st.busy = false; render(); }
}
async function execute() {
  const a = st.action;
  st.busy = true; render();
  try {
    const msg = a.type === 'grade' ? await runGrade(a) : a.type === 'homework' ? await runHomework(a) : await markDone(a.candidates[a.pick]);
    logLine(msg); st.action = { type: 'result', msg }; toast(msg, 'ok', 4000);
  } catch (e) {
    st.action = { ...a, stage: 'preview', msg: e?.msg || connectorError(e) };
  }
  st.busy = false; render();
}

// pending homework: local records + calendar (source of truth), read on demand.
// Records are mirrors of Google events: if an event was deleted or moved to another calendar
// in Google, its record is marked 'gone' (not deleted) so it no longer shows up twice.
let picked = false;
async function sync() {
  const c = cfg();
  if (!c.tasksCal) return;
  st.syncing = true; st.syncErr = ''; renderLists();
  try {
    if (!picked) { picked = true; const l = await call(SERVERS.cal, 'list_calendars', {}, { read: true }).catch(() => null); if (l?.calendars) autoPick(l.calendars.map((x) => ({ id: String(x.id), name: String(x.summary || x.id) }))); }
    const cc = cfg();
    const fromT = Date.now() - 14 * DAY, toT = Date.now() + 45 * DAY;
    const from = dayKey(fromT), to = dayKey(toT);
    const watched = [...new Set([cc.tasksCal, cc.examCal].filter(Boolean))];
    const pendingCals = hw().all().filter((h) => h.status === 'pending' && h.calendarId).map((h) => h.calendarId);
    const byId = new Map(hw().all().map((h) => [h.eventId, h]));
    for (const calendarId of [...new Set([...watched, ...pendingCals])]) {
      let evs = [], token = null, complete = true;
      try {
        for (let page = 0; page < 4; page++) {
          const p = await call(SERVERS.cal, 'list_events', { calendarId, startTime: `${from}T00:00:00`, endTime: `${to}T00:00:00`, pageSize: 250, orderBy: 'startTime', ...(token ? { pageToken: token } : {}) }, { read: true, cache: false });
          evs.push(...(p?.events || [])); token = p?.nextPageToken; if (!token) break; if (page === 3) complete = false;
        }
      } catch (e) { if (watched.includes(calendarId)) throw e; continue; }
      const seen = new Set();
      for (const e of evs) {
        const summary = String(e.summary || '');
        const done = /^✅/.test(summary) || e.colorId === COLOR_DONE;
        const date = String(e.start?.dateTime || e.start?.date || '').slice(0, 10);
        seen.add(String(e.id));
        const h = byId.get(String(e.id));
        if (h) { if (done && h.status !== 'done') hw().patch(h.id, { status: 'done', doneAt: Date.now() }); else if (h.date !== date || h.status === 'gone') hw().patch(h.id, { date, ...(h.status === 'gone' && !done ? { status: 'pending' } : {}) }); }
        else if (watched.includes(calendarId) && !done && date >= dayKey()) hw().put({ eventId: String(e.id), calendarId, summary, title: summary, subject: subjects().find((s) => titleMatches(summary, s)) || '', date, start: e.start?.dateTime ? hhmm(isoLocal(e.start.dateTime)) : '', status: 'pending', source: 'calendar' });
      }
      if (complete) for (const h of hw().all()) {
        if (h.status !== 'pending' || h.calendarId !== calendarId || !h.eventId || seen.has(h.eventId) || !h.date || h.date < from || h.date >= to) continue;
        hw().patch(h.id, { status: 'gone', goneAt: Date.now() }); // deleted or moved in Google
      }
    }
    st.lastSync = Date.now();
  } catch (e) { st.syncErr = connectorError(e, SERVERS.cal); }
  st.syncing = false; renderLists();
}

// ---------- views ----------
const chipStatus = (name) => {
  const s = st.status?.[name];
  return `<span class="chip ${s === 'ok' ? 'ok' : s ? 'warn' : ''}" title="${s === 'ok' ? 'Conectado' : s === 'needs_reauth' ? 'Reconecta en Ajustes → Conectores' : s === 'missing' ? 'Añádelo en claude.ai → Ajustes → Conectores' : 'Estado desconocido'}">${icon(s === 'ok' ? 'check' : 'alert', 11)}${esc(name)}</span>`;
};

function setupHtml() {
  const c = cfg();
  return `<div class="card" style="margin-bottom:14px"><div class="card-head sc-head"><h3>Conexión con Google</h3><span class="act">${chipStatus(SERVERS.cal)}${chipStatus(SERVERS.sheets)}${chipStatus(SERVERS.drive)}</span></div>
    <p class="small muted">Usa tus conectores de claude.ai con tu propia cuenta. La primera vez claude.ai te pedirá permiso para cada uno.</p>
    <div class="form-grid sc-steps">
      <div class="field sc-step"><div class="lbl">1. Hoja de notas</div>${c.sheetId ? `<div class="small"><b>${esc(c.sheetName)}</b> · ${c.tabs.length} asignaturas <a href="https://docs.google.com/spreadsheets/d/${encodeURIComponent(c.sheetId)}/edit" target="_blank" rel="noopener">abrir</a></div>` : ''}
        <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap"><button class="btn btn-sm" data-s="find-sheet" ${st.busy ? 'disabled' : ''}>${icon('search', 13)}Buscar «Notas»</button><input class="input" id="sc-url" placeholder="…o pega el enlace de la hoja" style="flex:1;min-width:160px;height:28px"><button class="btn btn-sm" data-s="use-url">Usar</button></div>
        ${st.sheets?.length ? `<div class="rows" style="margin-top:6px">${st.sheets.map((s) => `<div class="row" data-sheet="${esc(s.id)}" data-name="${esc(s.name)}">${icon('file', 14)}<span class="grow t">${esc(s.name)}</span>${s.id === c.sheetId ? icon('check', 14) : ''}</div>`).join('')}</div>` : ''}</div>
      <div class="field sc-step"><div class="lbl">2. Calendario de deberes</div>${calSelect('tasksCal', c.tasksCal, c.tasksName)}</div>
      <div class="field sc-step"><div class="lbl">2b. Calendario de exámenes (opcional)</div>${calSelect('examCal', c.examCal, c.examName)}<div class="hint">Los exámenes y controles se apuntan aquí; si no eliges ninguno, van al de deberes.</div></div>
      <div class="field sc-step"><div class="lbl">2c. Calendario de cosas hechas (opcional)</div>${calSelect('doneCal', c.doneCal, c.doneName)}<div class="hint">Al marcar algo como hecho, se crea con ✅ en este calendario y se borra del original (así, ocultándolo, dejas de ver lo terminado). Sin elegir: solo se pone en gris con ✅.</div></div>
      <div class="field sc-step"><div class="lbl">3. Calendario con tu horario de clases</div>${calSelect('classCal', c.classCal, c.className)}<div class="hint">Los deberes se ponen a la hora de esa asignatura.</div></div>
    </div>
    <label class="check-row"><input type="checkbox" id="sc-confirm" ${c.confirm ? 'checked' : ''}> Enseñarme una vista previa antes de guardar</label>
  </div>`;
}
function calSelect(key, val, name) {
  if (!st.calendars) return `<div class="small">${val ? `<b>${esc(name || val)}</b> ` : ''}<button class="btn btn-sm" data-s="load-cals" ${st.busy ? 'disabled' : ''}>${icon('calendar', 13)}${val ? 'Cambiar' : 'Elegir calendario'}</button></div>`;
  return `<select class="input" data-cal="${key}"><option value="">— Elegir —</option>${st.calendars.map((c) => `<option value="${esc(c.id)}" ${c.id === val ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`;
}

function actionHtml() {
  const a = st.action;
  if (!a) return '';
  if (a.type === 'thinking') return `<div class="card"><div class="thinking"><span class="spin"></span>Entendiendo «${esc(a.text)}»…</div></div>`;
  if (a.type === 'result') return `<div class="card" style="border-color:color-mix(in srgb,var(--ok) 45%,var(--border))"><div style="display:flex;gap:8px;align-items:center">${icon('check', 16)}<span>${esc(a.msg)}</span></div></div>`;
  if (a.type === 'error' || a.type === 'other') return `<div class="card"><div style="display:flex;gap:8px;align-items:flex-start">${icon(a.type === 'error' ? 'alert' : 'info', 16)}<span>${esc(a.msg)}</span></div></div>`;
  if (a.type === 'manual') return `<div class="card"><p class="small muted" style="margin:0 0 8px">Claude no está disponible en esta vista para entender la frase. Elige qué quieres hacer:</p><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn btn-sm" data-s="manual" data-t="grade">Apuntar nota</button><button class="btn btn-sm" data-s="manual" data-t="homework">Apuntar deberes</button><button class="btn btn-sm" data-s="manual" data-t="done">Marcar hecho</button></div></div>`;
  const busy = st.busy ? 'disabled' : '';
  const subjOpts = `<option value="">—</option>${subjects().map((s) => `<option ${s === a.subject ? 'selected' : ''}>${esc(s)}</option>`).join('')}`;
  const warn = a.msg ? `<div class="banner warn" style="margin:10px 0 0">${icon('alert', 15)}<span>${esc(a.msg)}</span></div>` : '';
  if (a.type === 'grade') {
    return `<div class="card"><div class="card-head">${icon('chart', 15)}<h3>Nota → ${esc(cfg().sheetName || 'Google Sheets')}</h3></div>
      <div class="form-grid">
        <div class="field"><label class="lbl" for="g-sub">Asignatura (pestaña)</label><select class="input" id="g-sub" data-re="1">${subjOpts}</select></div>
        <div class="field"><label class="lbl" for="g-ra">RA</label><input class="input" id="g-ra" type="number" min="1" max="20" value="${a.ra ?? ''}" data-re="1"></div>
        <div class="field"><label class="lbl" for="g-act">Actividad</label><input class="input" id="g-act" value="${esc(a.activity || '')}" data-re="1"></div>
        <div class="field"><label class="lbl" for="g-grade">Nota (0-10)</label><input class="input" id="g-grade" type="number" step="0.01" min="0" max="10" value="${a.grade ?? ''}"></div>
        <div class="field"><label class="lbl" for="g-w">Peso % (opcional)</label><input class="input" id="g-w" type="number" step="0.1" min="0" max="100" value="${a.weight ?? ''}" placeholder="${esc(a.existingWeight || 'sin cambiar')}"></div>
      </div>
      ${a.stage === 'preview' ? `<p class="small muted" style="margin:0">Se escribirá en <b>${esc(a.subject)} › RA${a.ra}</b>, celda <b>${esc(a.cell)}</b>${a.prev?.name && !a.overwrite ? ` (fila “${esc(a.prev.name)}”)` : ''}.${a.overwrite ? ` <b style="color:var(--warn)">Ya hay una nota (${esc(a.prev.grade)}) para «${esc(a.prev.name)}»: se sustituirá.</b>` : ''}</p>` : ''}
      ${warn}
      <div style="display:flex;gap:8px;margin-top:12px;justify-content:flex-end"><button class="btn btn-ghost" data-s="cancel">Cancelar</button>${a.stage === 'preview' ? `<button class="btn btn-primary" data-s="go" ${busy}>${st.busy ? '<span class="spin"></span>' : icon('check', 14)}${a.overwrite ? 'Sustituir nota' : 'Guardar nota'}</button>` : `<button class="btn btn-primary" data-s="recheck" ${busy}>Comprobar</button>`}</div></div>`;
  }
  if (a.type === 'homework') {
    return `<div class="card"><div class="card-head">${icon('calendar', 15)}<h3>Deberes → ${esc(cfg().tasksName || 'Google Calendar')}</h3></div>
      <div class="form-grid">
        <div class="field"><label class="lbl" for="h-sub">Asignatura</label><select class="input" id="h-sub" data-re="1">${subjOpts}</select></div>
        <div class="field"><label class="lbl" for="h-date">Día</label><input class="input" id="h-date" type="date" value="${esc(a.date || '')}" data-re="1"></div>
        <div class="field"><label class="lbl" for="h-title">Qué hay que hacer</label><input class="input" id="h-title" value="${esc(a.title || '')}"></div>
      </div>
      ${a.stage === 'preview' ? `${a.classes.length > 1 ? `<div class="lbl">Esa asignatura aparece ${a.classes.length} veces ese día: ¿a qué clase?</div>${a.classes.map((k, i) => `<label class="check-row"><input type="radio" name="h-cls" value="${i}" ${i === a.pick ? 'checked' : ''}> ${hhmm(k.start)}–${hhmm(k.end)} · ${esc(k.title)}</label>`).join('')}` : a.classes.length ? `<p class="small muted" style="margin:0 0 8px">A la hora de la clase: <b>${hhmm(a.classes[0].start)}–${hhmm(a.classes[0].end)}</b> · ${esc(a.classes[0].title)}</p>` : `<p class="small" style="color:var(--warn);margin:0 0 8px">No encuentro ${esc(a.subject)} en tu horario ese día. ¿A qué hora lo apunto?</p>`}
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label class="small muted" for="h-start">De</label><input class="input" id="h-start" type="time" value="${esc(a.start)}" style="width:auto"><label class="small muted" for="h-end">a</label><input class="input" id="h-end" type="time" value="${esc(a.end)}" style="width:auto"><span class="small dim">Título: «${esc(a.summary)}» · amarillo</span></div>
        ${a.dup ? `<div class="banner warn" style="margin:10px 0 0">${icon('alert', 15)}<span>Ya existe «${esc(a.dup)}» ese día en el calendario. No lo vuelvo a crear; cambia el texto si es otra tarea.</span></div>` : ''}` : ''}
      ${warn}
      <div style="display:flex;gap:8px;margin-top:12px;justify-content:flex-end"><button class="btn btn-ghost" data-s="cancel">Cancelar</button>${a.stage === 'preview' && !a.dup ? `<button class="btn btn-primary" data-s="go" ${busy}>${st.busy ? '<span class="spin"></span>' : icon('calendar', 14)}Apuntar en el calendario</button>` : `<button class="btn btn-primary" data-s="recheck" ${busy}>Comprobar</button>`}</div></div>`;
  }
  if (a.type === 'done') {
    return `<div class="card"><div class="card-head">${icon('check2', 15)}<h3>Marcar como hecho</h3></div>
      ${a.stage === 'preview' ? `${a.candidates.length > 1 ? '<div class="lbl">¿Cuál has terminado?</div>' : ''}${a.candidates.map((k, i) => `<label class="check-row"><input type="radio" name="d-pick" value="${i}" ${i === a.pick ? 'checked' : ''}> <span>${esc(k.summary)} <span class="dim">· ${k.date ? fmtDay(k.date) : ''}${k.start ? ' ' + k.start : ''}</span></span></label>`).join('')}<p class="small dim" style="margin:6px 0 0">Se pondrá en gris y con ✅ al principio del título.</p>` : `<div class="form-grid"><div class="field"><label class="lbl" for="d-sub">Asignatura</label><select class="input" id="d-sub">${subjOpts}</select></div></div>`}
      ${warn}
      <div style="display:flex;gap:8px;margin-top:12px;justify-content:flex-end"><button class="btn btn-ghost" data-s="cancel">Cancelar</button>${a.stage === 'preview' ? `<button class="btn btn-primary" data-s="go" ${busy}>${st.busy ? '<span class="spin"></span>' : icon('check', 14)}Marcar como hecho</button>` : `<button class="btn btn-primary" data-s="recheck" ${busy}>Buscar</button>`}</div></div>`;
  }
  return '';
}

function listsHtml() {
  const t = dayKey();
  const pend = hw().all().filter((h) => h.status === 'pending').sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const done = hw().all().filter((h) => h.status === 'done').sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 6);
  const gs = grades().all().sort((a, b) => b.createdAt - a.createdAt).slice(0, 8);
  return `<div class="grid2" style="margin-top:14px">
    <div class="card"><div class="card-head"><h3>Deberes pendientes</h3><span class="act">${st.syncing ? '<span class="spin"></span>' : cfg().tasksCal ? `<button class="icon-btn" data-s="sync" title="Actualizar desde Google Calendar">${icon('refresh', 15)}</button>` : ''}</span></div>
      ${st.syncErr ? `<p class="small" style="color:var(--warn)">${esc(st.syncErr)}</p>` : ''}
      ${pend.length ? pend.map((h) => `<div class="mini-row"><input type="checkbox" data-done="${h.id}" aria-label="Hecho" ${st.busy ? 'disabled' : ''}><span class="grow">${esc(h.summary)}</span><span class="s ${h.date && h.date < t ? 'prio-high' : ''}">${h.date ? (h.date === t ? 'hoy' : fmtDay(h.date)) : ''}${h.start ? ' ' + h.start : ''}</span></div>`).join('') : '<p class="small dim">Nada pendiente.</p>'}
      ${done.length ? `<details style="margin-top:8px"><summary class="small muted">Hechos recientemente</summary>${done.map((h) => `<div class="mini-row" style="opacity:.6"><span>✅</span><span class="grow">${esc(h.summary)}</span><span class="s">${fmtRel(h.doneAt)}</span></div>`).join('')}</details>` : ''}</div>
    <div class="card"><div class="card-head"><h3>Notas apuntadas</h3>${cfg().sheetId ? `<span class="act"><a class="btn btn-sm btn-ghost" href="https://docs.google.com/spreadsheets/d/${encodeURIComponent(cfg().sheetId)}/edit" target="_blank" rel="noopener">${icon('link', 13)}Abrir hoja</a></span>` : ''}</div>
      ${gs.length ? gs.map((g) => `<div class="mini-row"><span class="grow">${esc(g.subject)} · RA${g.ra} · ${esc(g.activity)}</span><b class="num">${String(g.grade).replace('.', ',')}</b><span class="s">${fmtRel(g.createdAt)}</span></div>`).join('') : '<p class="small dim">Las notas que apuntes desde aquí aparecerán también en esta lista.</p>'}</div>
  </div>
  ${st.log.length ? `<div class="card" style="margin-top:14px"><div class="card-head"><h3>Actividad de esta sesión</h3></div>${st.log.map((l) => `<div class="mini-row"><span class="grow">${esc(l.text)}</span><span class="s">${fmtRel(l.t)}</span></div>`).join('')}</div>` : ''}`;
}

function render() {
  if (!el?.isConnected) return;
  const c = cfg();
  const ready = c.sheetId && c.tasksCal && c.classCal;
  const focusId = document.activeElement?.id;
  el.innerHTML = `<div class="page" style="max-width:980px">
    <div class="page-head"><div><h1>Notas y deberes</h1><div class="sub">Díselo como en el chat: se apunta en tu Google Sheets y Google Calendar.</div></div><div class="actions"><button class="btn btn-ghost" data-s="setup">${icon('settings', 14)}${st.setupOpen || !ready ? 'Ocultar configuración' : 'Configurar'}</button></div></div>
    ${st.mcp === false ? `<div class="banner warn">${icon('alert', 15)}<span>Los conectores de Google no están disponibles en esta vista. Abre la app dentro de claude.ai con Google Calendar y Google Sheets conectados (Ajustes → Conectores).</span></div>` : ''}
    ${st.setupOpen || !ready ? setupHtml() : ''}
    <div class="composer-box" style="margin-bottom:10px"><textarea id="sc-in" rows="2" placeholder="«un 10 en el examen de Programació del RA2» · «tengo deberes de Xarxes para el martes» · «ya he hecho lo de S.O.»" ${st.busy ? 'disabled' : ''}></textarea>
      <div class="composer-row"><div class="qchips" style="padding:0;flex:1">${['un 10 en el examen de Programació del RA2', 'tengo deberes de programación para el martes', 'ya he hecho los deberes de programación'].map((x) => `<button class="chip" data-ex="${esc(x)}">${esc(x)}</button>`).join('')}</div><button class="btn btn-sm btn-primary" data-s="send" ${st.busy ? 'disabled' : ''}>${icon('send', 13)}Apuntar</button></div></div>
    <div id="sc-action">${actionHtml()}</div>
    <div id="sc-lists">${listsHtml()}</div>
  </div>`;
  if (focusId) el.querySelector('#' + focusId)?.focus();
}
function renderLists() { const b = el?.querySelector('#sc-lists'); if (b) b.innerHTML = listsHtml(); }

function readPreview() {
  const a = st.action;
  const v = (id) => el.querySelector('#' + id)?.value;
  if (a.type === 'grade') return { ...a, subject: v('g-sub') || null, ra: num(v('g-ra')), activity: (v('g-act') || '').trim(), grade: num(v('g-grade')), weight: v('g-w') === '' ? null : num(v('g-w')) };
  if (a.type === 'homework') {
    const pick = Number(el.querySelector('[name=h-cls]:checked')?.value ?? a.pick);
    const title = (v('h-title') || '').trim();
    return { ...a, subject: v('h-sub') || null, date: v('h-date') || null, title, summary: `${v('h-sub') || a.subject} - ${title || hwWord(v('h-sub') || a.subject)}`, pick, start: v('h-start') ?? a.start, end: v('h-end') ?? a.end };
  }
  if (a.type === 'done') return a.stage === 'preview' ? { ...a, pick: Number(el.querySelector('[name=d-pick]:checked')?.value ?? 0) } : { ...a, subject: v('d-sub') || null };
  return a;
}

function wire() {
  on(el, 'keydown', '#sc-in', (e, t) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const x = t.value; t.value = ''; handle(x); } });
  on(el, 'click', '[data-ex]', (e, b) => { const i = el.querySelector('#sc-in'); i.value = b.dataset.ex; i.focus(); });
  on(el, 'change', '[name=h-cls]', (e, r) => { const a = st.action; const k = a.classes[+r.value]; el.querySelector('#h-start').value = hhmm(k.start); el.querySelector('#h-end').value = hhmm(k.end); });
  on(el, 'change', '[data-re]', () => { const a = readPreview(); if (a.stage === 'preview') { st.action = { ...a, stage: 'needs', msg: '' }; render(); } });
  on(el, 'change', '[data-cal]', (e, s) => { const c = st.calendars.find((x) => x.id === s.value); setCfg({ [s.dataset.cal]: s.value, [{ tasksCal: 'tasksName', examCal: 'examName', doneCal: 'doneName', classCal: 'className' }[s.dataset.cal]]: c?.name || '', autoPicked: true, ...(s.dataset.cal === 'doneCal' ? { doneSet: true } : {}) }); if (s.dataset.cal !== 'classCal') sync(); });
  on(el, 'change', '#sc-confirm', (e, c) => setCfg({ confirm: c.checked }));
  on(el, 'click', '[data-sheet]', (e, r) => useSheet(r.dataset.sheet, r.dataset.name));
  on(el, 'change', '[data-done]', async (e, c) => {
    const h = hw().get(c.dataset.done);
    if (!h?.eventId) { hw().patch(h.id, { status: 'done', doneAt: Date.now() }); return renderLists(); }
    st.busy = true;
    try { const msg = await markDone({ id: h.eventId, summary: h.summary }); logLine(msg); toast(msg, 'ok', 3500); } catch (err) { c.checked = false; toast(connectorError(err), 'error', 7000); }
    st.busy = false; renderLists();
  });
  on(el, 'click', '[data-s]', async (e, b) => {
    const s = b.dataset.s;
    if (s === 'send') { const i = el.querySelector('#sc-in'); const x = i.value; i.value = ''; handle(x); }
    if (s === 'setup') { st.setupOpen = !st.setupOpen; render(); }
    if (s === 'load-cals') loadCalendars();
    if (s === 'find-sheet') findSheets('Notas');
    if (s === 'use-url') { const m = (el.querySelector('#sc-url').value || '').match(/\/d\/([a-zA-Z0-9_-]{20,})/) || (el.querySelector('#sc-url').value || '').match(/^([a-zA-Z0-9_-]{20,})$/); if (!m) return toast('Pega el enlace completo de la hoja de Google Sheets.', 'error'); useSheet(m[1]); }
    if (s === 'cancel') { st.action = null; render(); }
    if (s === 'recheck') prepare(readPreview());
    if (s === 'go') { st.action = readPreview(); execute(); }
    if (s === 'sync') sync();
    if (s === 'manual') { const t = b.dataset.t; const base = { type: t, subject: null, ra: null, activity: '', grade: null, weight: null, date: null, title: '', text: st.action?.text || '' }; st.action = { ...base, stage: 'needs', msg: '' }; render(); }
  });
}

export default {
  async mount(root, c) {
    el = root; ctx = c;
    wire(); render();
    const mcpOk = await (await import('../core/connectors.js')).getMcp();
    st.mcp = !!mcpOk;
    st.status = await connectorStatus();
    if (el.isConnected) render();
    if (cfg().tasksCal && mcpOk) sync(); // reading your own calendar (no AI); consent was given during setup
    offs.push(bus.on('store:change', ({ kind }) => { if ((kind === 'homework' || kind === 'grades') && el.isConnected) renderLists(); }));
  },
  onParams(p) { render(); if (p.text) handle(p.text); },
  unmount() { offs.forEach((f) => f()); offs = []; },
};
