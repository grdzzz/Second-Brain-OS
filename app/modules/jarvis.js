// Jarvis — a LOCAL personal assistant. It never calls Claude (no tokens): every answer comes
// from deterministic code over the student's real data (calendar, tasks, homework, exams, grade
// book cache, notes, projects) and every change goes through the same validated paths the Claude
// tools use. Intent parsing lives in core/jarvis-brain.js (pure, unit-tested).
// Persona (from the student's brief): close, direct, honest; answer first, then what is needed;
// never invents data; asks how he is if he sounds overwhelmed; long-term memory without
// passwords, banking or health; asks before deleting; Spanish chat, academic titles as written.
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { on, toast, confirmDialog, formDialog } from '../core/ui.js';
import { esc, bus, uid, dayKey, startOfDay, DAY, fmtRel } from '../core/util.js';
import { renderMarkdown } from '../core/markdown.js';
import { prefs } from '../core/prefs.js';
import * as cal from '../core/calendar.js';
import { TOOLS } from '../core/os-tools.js';
import { classify, isSensitive, overlap, norm } from '../core/jarvis-brain.js';

const mem = () => store.col('jmemory');
const chat = () => store.meta('jarvisChat', { msgs: [] });
const profile = () => store.meta('jarvisProfile', { age: '', studies: '', school: '', interests: '' });
const name = () => (prefs().name || '').trim().split(/\s+/)[0] || '';
const hhmm = (t) => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }); // same clock the dates are parsed in
const dayName = (t) => new Date(t).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const short = (t) => new Date(t).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const daysTo = (t) => Math.round((startOfDay(t) - startOfDay()) / DAY);
const whenWord = (t) => { const d = daysTo(t); return d === 0 ? 'hoy' : d === 1 ? 'mañana' : d === 2 ? 'pasado mañana' : d < 7 ? `el ${new Date(t).toLocaleDateString('es-ES', { weekday: 'long' })}` : short(t); };
const ymd = (t) => dayKey(t);
const EXAM_RE = /\bexamen|\bcontrol\b|\bprova\b|\bparcial\b/i;

let el, ctx, offs = [];
const st = { busy: false, panel: '' };

// ---------- data (read-only helpers over the real stores) ----------
async function eventsIn(from, to) { await cal.ensureLoaded(); return cal.events(from, to).filter((e) => !e.done && e.type !== 'hecho'); }
async function openTasks() { await store.load(['tasks']); return store.col('tasks').all().filter((t) => t.status !== 'done'); }
async function pendingHomework() { if (!store.kinds.has('homework')) return []; await store.load(['homework']); return store.col('homework').all().filter((h) => h.status !== 'done' && (!h.date || h.date >= dayKey())); }
async function upcomingExams(days = 60) {
  const out = [];
  if (store.kinds.has('exams')) { await store.load(['exams']); for (const x of store.col('exams').all()) if (x.date >= startOfDay() && x.date < Date.now() + days * DAY) out.push({ title: x.title, at: x.date, topics: (x.topics || []).map((t) => t.name) }); }
  for (const e of await eventsIn(startOfDay(), Date.now() + days * DAY)) if (e.source !== 'exam' && (e.type === 'examen' || EXAM_RE.test(e.title))) out.push({ title: e.title.replace(/^examen:\s*/i, ''), at: e.start });
  const seen = new Set();
  return out.sort((a, b) => a.at - b.at).filter((x) => { const k = norm(x.title) + dayKey(x.at); if (seen.has(k)) return false; seen.add(k); return true; });
}

// ---------- answers ----------
function greeting() { const h = new Date().getHours(); return h < 6 ? 'Buenas noches' : h < 14 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches'; }
async function brief() {
  const today = await eventsIn(startOfDay(), startOfDay() + DAY);
  const timed = today.filter((e) => !e.allDay);
  const next = timed.find((e) => e.end > Date.now());
  const tasks = (await openTasks()).filter((t) => t.due && t.due < startOfDay() + 3 * DAY);
  const hw = (await pendingHomework()).filter((h) => h.date && h.date < dayKey(Date.now() + 3 * DAY));
  const ex = (await upcomingExams(14))[0];
  const g = store.meta('gradesCache', { avg: null });
  const bits = [];
  bits.push(timed.length ? `Hoy tienes **${timed.length}** cosa${timed.length > 1 ? 's' : ''} en el calendario${next ? `; la siguiente, **${esc(next.title)}** a las ${hhmm(next.start)}` : ', ya has pasado todas'}.` : 'Hoy no tienes nada con hora en el calendario.');
  const due = tasks.length + hw.length;
  if (due) bits.push(`**${due}** entrega${due > 1 ? 's' : ''} en los próximos 3 días.`);
  if (ex) bits.push(`Próximo examen: **${esc(ex.title)}**, ${whenWord(ex.at)}${daysTo(ex.at) > 1 ? ` (en ${daysTo(ex.at)} días)` : ''}.`);
  if (g.avg != null) bits.push(`Media actual: **${String(g.avg).replace('.', ',')}**.`);
  return `${greeting()}${name() ? ', ' + esc(name()) : ''}. ${bits.join(' ')}`;
}

async function agenda(range) {
  const list = await eventsIn(range.from, range.to);
  if (!list.length) return `No tienes nada en el calendario ${range.label || 'ese día'}.`;
  const byDay = new Map();
  for (const e of list) { const k = dayKey(e.start); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(e); }
  const one = byDay.size === 1;
  let md = one ? `**${cap(range.label || dayName(range.from))}** · ${list.length} cosa${list.length > 1 ? 's' : ''}:\n` : `**${cap(range.label || 'Esos días')}:**\n`;
  for (const [k, evs] of byDay) {
    if (!one) md += `\n**${cap(dayName(evs[0].start))}**\n`;
    for (const e of evs) md += `- ${e.allDay ? 'Todo el día' : `${hhmm(e.start)}–${hhmm(e.end)}`} · ${esc(e.title)}${e.type === 'examen' || EXAM_RE.test(e.title) ? ' 📝' : ''}\n`;
  }
  return md;
}
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

async function homework() {
  const t = (await openTasks()).sort((a, b) => (a.due || 9e15) - (b.due || 9e15));
  const h = (await pendingHomework()).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!t.length && !h.length) return 'No tienes deberes ni tareas pendientes. 🎉';
  let md = '';
  if (h.length) md += `**Deberes** (de tu calendario):\n${h.slice(0, 12).map((x) => `- ${esc(x.summary || x.title)}${x.date ? ` · ${whenWord(new Date(x.date + 'T12:00').getTime())}` : ''}`).join('\n')}\n`;
  if (t.length) md += `${md ? '\n' : ''}**Tareas** del planificador:\n${t.slice(0, 12).map((x) => `- ${esc(x.title)}${x.due ? ` · ${whenWord(x.due)}` : ''}${x.priority === 'high' ? ' ❗' : ''}`).join('\n')}`;
  const late = t.filter((x) => x.due && x.due < startOfDay()).length;
  if (late) md += `\n\nOjo: **${late}** ya ${late > 1 ? 'van' : 'va'} con retraso.`;
  return md;
}

async function exams() {
  const list = await upcomingExams(90);
  if (!list.length) return 'No veo exámenes en los próximos 3 meses (ni en el Planificador ni en tu calendario).';
  return `**Próximos exámenes:**\n${list.slice(0, 10).map((x) => `- **${esc(x.title)}** · ${whenWord(x.at)}${daysTo(x.at) > 1 ? ` (en ${daysTo(x.at)} días)` : ''}${x.topics?.length ? ` — ${esc(x.topics.slice(0, 4).join(', '))}` : ''}`).join('\n')}`;
}

function grades(text) {
  const g = store.meta('gradesCache', { at: 0, min: 5, avg: null, subjects: [] });
  const subs = (g.subjects || []).filter((s) => !/^(asignatura|assignatura|subject)s?$/i.test(s.name));
  if (!g.at || !subs.length) return { md: 'Aún no tengo tus notas: abre **Calificaciones** y pulsa «Actualizar» para que las lea de tu hoja.', actions: [{ label: 'Abrir Calificaciones', run: () => ctx.navigate('grades') }] };
  const one = subs.find((s) => overlap(text, s.name) >= 1 || norm(text).includes(norm(s.name)));
  const fmt = (n) => (n == null ? '—' : String(Math.round(n * 100) / 100).replace('.', ','));
  if (one) return `**${esc(one.name)}**: ${fmt(one.final)}${one.status ? ` · ${esc(one.status)}` : ''}.${(one.ras || []).length ? `\n${one.ras.map((r) => `- ${esc(r.name)}: ${fmt(r.grade)}`).join('\n')}` : ''}`;
  const graded = subs.filter((s) => s.final != null);
  const low = graded.filter((s) => s.final < (g.min || 5));
  return `Media general: **${fmt(g.avg)}** (${graded.length - low.length}/${graded.length} aprobando).\n${graded.sort((a, b) => b.final - a.final).map((s) => `- ${esc(s.name)}: ${fmt(s.final)}${s.final < (g.min || 5) ? ' ⚠️' : ''}`).join('\n')}${low.length ? `\n\nTe conviene darle a **${esc(low.map((s) => s.name).join(', '))}**.` : ''}\n\n_Datos de tu hoja, leídos ${fmtRel(g.at)}._`;
}

async function projects() {
  if (!store.kinds.has('projects')) return 'No tienes la app de Proyectos activada.';
  await store.load(['projects']);
  const list = store.col('projects').all().filter((p) => p.status !== 'done');
  if (!list.length) return 'No tienes proyectos activos.';
  return `**Proyectos activos:**\n${list.slice(0, 8).map((p) => { const ms = (p.milestones || []).filter((m) => !m.done).sort((a, b) => String(a.date).localeCompare(String(b.date))); return `- **${esc(p.name)}**${ms[0] ? ` · siguiente hito: ${esc(ms[0].title)}${ms[0].date ? ` (${short(new Date(ms[0].date + 'T12:00'))})` : ''}` : ''}`; }).join('\n')}`;
}

async function search(q) {
  if (!q) return '¿Qué busco?';
  const res = await TOOLS.search.exec({ query: q });
  if (!res.length) return `No encuentro nada sobre «${esc(q)}» en tus notas, documentos ni tareas.`;
  return { md: `Encontré **${res.length}** resultado${res.length > 1 ? 's' : ''} para «${esc(q)}»:`, actions: res.slice(0, 6).map((r) => ({ label: `${r.title} · ${r.type}`, run: () => ctx.navigate(registry.get(r.app)?.route || r.app, { id: r.id }) })) };
}

// ---------- actions (validated writes) ----------
async function addTask(c) {
  if (!c.title) return 'Dime qué hay que hacer, por ejemplo: «apunta una tarea de Xarxes para el viernes».';
  const due = c.when ? ymd(c.when.start) : null;
  await TOOLS.create_task.exec({ title: c.title, due_date: due || undefined, kind: /entrega|trabajo/i.test(c.text) ? 'deliverable' : 'task' });
  return `Apuntado: **${esc(c.title)}**${due ? ` para ${whenWord(c.when.start)}` : ' (sin fecha)'}. Está en el Planificador.`;
}
async function addEvent(c) {
  if (!c.when) return 'Me falta el día. Prueba con «crea un evento quedada el sábado a las 17:00».';
  const title = c.title || 'Evento';
  await cal.createLocal({ title, start: c.when.start, end: c.when.end, allDay: c.when.allDay, cal: '', location: '', description: '', rrule: null });
  return `Hecho: **${esc(title)}** ${whenWord(c.when.start)}${c.when.allDay ? '' : ` a las ${hhmm(c.when.start)}`}. Lo tienes en el Calendario.`;
}
async function addNote(c) {
  const body = c.body || c.text;
  if (!body.trim()) return '¿Qué quieres que apunte?';
  await store.load(['notes']);
  store.col('notes').put({ title: body.slice(0, 60), body, tags: ['jarvis'], folder: '' });
  return 'Guardado en **Notas** con la etiqueta #jarvis.';
}
async function markDone(c) {
  const open = await openTasks();
  const scored = open.map((t) => ({ t, s: overlap(c.what || c.text, t.title) })).filter((x) => x.s >= 0.5).sort((a, b) => b.s - a.s);
  const hw = (await pendingHomework()).filter((h) => overlap(c.what || c.text, h.summary || h.title) >= 0.5);
  if (!scored.length && hw.length) return { md: `Eso está en tu Google Calendar (**${esc(hw[0].summary || hw[0].title)}**). Para marcarlo como hecho y ponerlo en gris con ✅, ábrelo en **Notas y deberes**.`, actions: [{ label: 'Abrir Notas y deberes', run: () => ctx.navigate('school') }] };
  if (!scored.length) return `No encuentro ninguna tarea pendiente que se parezca a «${esc(c.what || c.text)}».`;
  if (scored.length > 1 && scored[0].s === scored[1].s) return { md: '¿Cuál de estas has terminado?', actions: scored.slice(0, 4).map(({ t }) => ({ label: t.title, run: async () => { await TOOLS.complete_task.exec({ task_id: t.id }); say(`Marcada como hecha: **${esc(t.title)}**. ✅`); } })) };
  await TOOLS.complete_task.exec({ task_id: scored[0].t.id });
  return `Marcada como hecha: **${esc(scored[0].t.title)}**. ✅ Bien.`;
}

// ---------- memory ----------
async function remember(c) {
  const fact = (c.fact || '').trim();
  if (!fact) return '¿Qué quieres que recuerde?';
  if (isSensitive(fact)) return 'Eso no lo guardo: contraseñas, datos bancarios o de salud se quedan fuera de mi memoria. Si es importante, guárdalo en un sitio seguro.';
  await store.load(['jmemory']);
  const dup = mem().all().find((m) => overlap(m.text, fact) >= 0.8);
  if (dup) { mem().patch(dup.id, { text: fact, at: Date.now() }); return `Actualizado en mi memoria: «${esc(fact)}».`; }
  mem().put({ id: uid('jm'), text: fact.slice(0, 300), at: Date.now() });
  return `Lo recordaré: «${esc(fact)}».`;
}
async function forget(c) {
  await store.load(['jmemory']);
  const hits = mem().all().map((m) => ({ m, s: overlap(c.fact || c.text, m.text) })).filter((x) => x.s >= 0.5).sort((a, b) => b.s - a.s);
  if (!hits.length) return 'No tengo nada guardado que se parezca a eso.';
  const m = hits[0].m;
  if (!(await confirmDialog(`¿Olvido esto?\n«${m.text}»`, { ok: 'Olvidar', danger: true }))) return 'Vale, lo dejo como está.';
  mem().remove(m.id);
  return `Olvidado: «${esc(m.text)}».`;
}
async function memoryList() {
  await store.load(['jmemory']);
  const list = mem().all().sort((a, b) => b.at - a.at);
  const p = profile();
  const prof = [p.age && `${p.age} años`, p.studies, p.school, p.interests && `intereses: ${p.interests}`].filter(Boolean).join(' · ');
  if (!list.length && !prof) return 'Aún no tengo nada guardado sobre ti. Dime «recuerda que…» y lo apunto.';
  return `${prof ? `**Perfil:** ${esc(prof)}\n\n` : ''}${list.length ? `**Lo que recuerdo:**\n${list.slice(0, 20).map((m) => `- ${esc(m.text)}`).join('\n')}` : ''}`;
}

// ---------- the dispatcher ----------
const APP_ALIASES = { calendario: 'calendar', agenda: 'calendar', chuletas: 'summarizer', resumenes: 'summarizer', biblioteca: 'library', apuntes: 'library', planificador: 'planner', tareas: 'planner', deberes: 'school', calificaciones: 'grades', notas: 'notes', flashcards: 'flashcards', tarjetas: 'flashcards', simulador: 'exams', examenes: 'exams', retos: 'retos', errores: 'errors', proyectos: 'projects', finanzas: 'finance', dinero: 'finance', chat: 'chat', claude: 'chat', asistentes: 'assistants', rutina: 'routine', navegador: 'browser', concentracion: 'focus', pomodoro: 'focus', modulos: 'modules', ajustes: 'settings' };
async function answer(text) {
  const c = classify(text);
  switch (c.intent) {
    case 'mood': return { md: `Para un momento${name() ? ', ' + esc(name()) : ''}. ¿Cómo estás de verdad? No pasa nada por ir más lento un día.\n\nSi quieres, podemos quedarnos solo con lo urgente o hacer una pausa de 5 minutos.`, actions: [{ label: 'Solo lo urgente', run: async () => say(await homework()) }, { label: 'Pausa de 5 min', run: () => { ctx.navigate('focus', { action: 'start', minutes: 5, label: 'Descanso' }); say('Pausa de 5 minutos en marcha. Levántate, bebe agua y respira. 🌿'); } }, { label: 'Estoy bien, sigamos', run: () => say('Perfecto. ¿Qué hacemos?') }] };
    case 'greet': return await brief();
    case 'thanks': return 'A ti. 👊';
    case 'help': return 'Puedo, sin gastar tokens:\n- **Tu día**: «qué tengo hoy / mañana / esta semana»\n- **Deberes y tareas**: «qué me queda», «apunta una tarea de Xarxes para el viernes», «he hecho lo de S.O.»\n- **Exámenes** y **notas**: «próximos exámenes», «cómo voy de notas», «mi nota de Programació»\n- **Calendario**: «crea un evento quedada el sábado a las 17:00»\n- **Notas e ideas**: «apunta una idea: …», «busca subnetting»\n- **Memoria**: «recuerda que…», «qué recuerdas de mí», «olvida que…»\n- **Apps**: «abre el calendario», «pon un pomodoro de 25 min de Xarxes»';
    case 'time': return `Son las **${hhmm(Date.now())}** del ${dayName(Date.now())}.`;
    case 'agenda': return await agenda(c.range);
    case 'homework': return await homework();
    case 'exams': return await exams();
    case 'grades': return grades(text);
    case 'projects': return await projects();
    case 'task': return await addTask(c);
    case 'event': return await addEvent(c);
    case 'note': return await addNote(c);
    case 'done': return await markDone(c);
    case 'remember': return await remember(c);
    case 'forget': return await forget(c);
    case 'memory': case 'profile': return await memoryList();
    case 'search': return await search(c.query);
    case 'pomodoro': { const min = c.minutes || registry.settings('focus')?.work || 25; ctx.navigate('focus', { action: 'start', minutes: min, label: c.label || '' }); return `Pomodoro de **${min} min** en marcha${c.label ? ` para ${esc(c.label)}` : ''}. A tope. ⏱️`; }
    case 'open': {
      const t = norm(c.target);
      const id = APP_ALIASES[t] || Object.entries(APP_ALIASES).find(([k]) => t.includes(k))?.[1] || registry.all().find((m) => m.enabled && norm(m.name).includes(t))?.id;
      const m = id && registry.get(id);
      if (!m || !m.enabled) return `No encuentro la app «${esc(c.target)}».`;
      ctx.navigate(m.route); return `Abriendo **${esc(m.name)}**.`;
    }
    default: return { md: 'Eso no lo puedo responder con tus datos ni sin gastar tokens. Prueba con «ayuda» para ver lo que sé hacer, o pásaselo a Claude.', actions: [{ label: 'Preguntar a Claude (usa tokens)', run: () => ctx.navigate('chat', { profile: 'so', text }) }] };
  }
}

// ---------- conversation ----------
const actionsById = new Map();
function pushMsg(m) { const msgs = [...chat().msgs, { id: uid('jm'), at: Date.now(), ...m }].slice(-60); store.setMeta('jarvisChat', { msgs }); }
function say(res) {
  const r = typeof res === 'string' ? { md: res } : res;
  const id = uid('ja');
  if (r.actions?.length) actionsById.set(id, r.actions);
  pushMsg({ role: 'jarvis', md: r.md, aid: r.actions?.length ? id : null, labels: (r.actions || []).map((a) => a.label) });
  speak(r.md);
  renderMsgs();
}
async function ask(text) {
  const t = String(text || '').trim(); if (!t || st.busy) return;
  pushMsg({ role: 'me', text: t }); st.busy = true; renderMsgs();
  try { say(await answer(t)); } catch (e) { console.error(e); say(`No he podido hacerlo: ${esc(e.message || String(e))}`); }
  st.busy = false; renderMsgs();
}

// local text-to-speech (the browser's own voices: no network, optional)
const voiceOn = () => { try { return localStorage.getItem('sb.jarvis.voice') === '1'; } catch { return false; } };
function speak(md) {
  if (!voiceOn() || !('speechSynthesis' in window)) return;
  try {
    const u = new SpeechSynthesisUtterance(String(md).replace(/[*_#>`[\]()]/g, '').replace(/\p{Extended_Pictographic}/gu, '').slice(0, 600));
    u.lang = 'es-ES'; u.rate = 1.05;
    const v = speechSynthesis.getVoices().find((x) => /^es(-|_)ES/i.test(x.lang) && x.localService) || speechSynthesis.getVoices().find((x) => /^es/i.test(x.lang));
    if (v) u.voice = v;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch {}
}

// ---------- view ----------
const CHIPS = [['Mi día', 'qué tengo hoy'], ['Mañana', 'qué tengo mañana'], ['Semana', 'qué tengo esta semana'], ['Deberes', 'qué me queda pendiente'], ['Exámenes', 'próximos exámenes'], ['Notas', 'cómo voy de notas'], ['Qué recuerdas', 'qué recuerdas de mí'], ['Ayuda', 'qué puedes hacer']];
function msgHtml(m) {
  if (m.role === 'me') return `<div class="jv-msg me"><div class="jv-b">${esc(m.text)}</div></div>`;
  const acts = m.aid && actionsById.has(m.aid) ? `<div class="jv-acts">${m.labels.map((l, i) => `<button class="btn btn-sm" data-act="${m.aid}" data-i="${i}">${esc(l)}</button>`).join('')}</div>` : '';
  return `<div class="jv-msg ai"><span class="jv-orb sm" aria-hidden="true"></span><div><div class="jv-b prose">${renderMarkdown(m.md)}</div>${acts}</div></div>`;
}
function renderMsgs() {
  const box = el?.querySelector('#jv-msgs'); if (!box) return;
  const msgs = chat().msgs;
  box.innerHTML = msgs.map(msgHtml).join('') + (st.busy ? '<div class="jv-msg ai"><span class="jv-orb sm think" aria-hidden="true"></span><div class="jv-b dim">…</div></div>' : '');
  box.scrollTop = box.scrollHeight;
}
function panelHtml() {
  if (st.panel !== 'me') return '';
  const p = profile();
  const list = mem().all().sort((a, b) => b.at - a.at);
  return `<aside class="jv-panel"><div class="jv-ph"><b>Lo que Jarvis sabe de ti</b><button class="icon-btn" data-a="panel" title="Cerrar">${icon('x', 14)}</button></div>
    <div class="small muted">Tu nombre viene de Ajustes → Perfil${name() ? ` (<b>${esc(name())}</b>)` : ''}. Esto se guarda solo en tu artifact.</div>
    <button class="btn btn-sm" data-a="profile" style="margin:10px 0">${icon('edit', 13)}Editar perfil</button>
    <div class="small">${[p.age && `<div><b>Edad:</b> ${esc(p.age)}</div>`, p.studies && `<div><b>Estudios:</b> ${esc(p.studies)}</div>`, p.school && `<div><b>Centro:</b> ${esc(p.school)}</div>`, p.interests && `<div><b>Intereses:</b> ${esc(p.interests)}</div>`].filter(Boolean).join('') || '<span class="dim">Perfil vacío.</span>'}</div>
    <div class="lbl" style="margin-top:14px">Memoria (${list.length})</div>
    <div class="jv-mem">${list.map((m) => `<div class="mini-row"><span class="grow">${esc(m.text)}</span><button class="icon-btn" data-forget="${m.id}" title="Olvidar">${icon('trash', 13)}</button></div>`).join('') || '<div class="small dim">Vacía. Dile «recuerda que…».</div>'}</div>
    <p class="small dim" style="margin-top:10px">Nunca guardo contraseñas, datos bancarios ni de salud.</p></aside>`;
}
function render() {
  el.innerHTML = `<div class="jv ${st.panel ? 'with-panel' : ''}"><section class="jv-main">
    <header class="jv-head"><span class="jv-orb" aria-hidden="true"></span><div class="grow"><h1>Jarvis</h1><div class="sub">Tu IA local · <b>no gasta tokens de Claude</b></div></div>
      <button class="icon-btn ${voiceOn() ? 'on' : ''}" data-a="voice" title="${voiceOn() ? 'Voz activada' : 'Leer respuestas en voz alta'}">${icon(voiceOn() ? 'bell' : 'dnd', 16)}</button>
      <button class="icon-btn" data-a="panel" title="Perfil y memoria">${icon('user', 16)}</button>
      <button class="icon-btn" data-a="clear" title="Borrar conversación">${icon('trash', 16)}</button></header>
    <div class="jv-msgs" id="jv-msgs" aria-live="polite"></div>
    <div class="jv-chips">${CHIPS.map(([l, q]) => `<button class="chip" data-q="${esc(q)}">${l}</button>`).join('')}</div>
    <form class="jv-in" id="jv-form"><input class="input" id="jv-q" placeholder="Pregúntale a Jarvis… (qué tengo hoy, apunta una tarea, recuerda que…)" autocomplete="off"><button class="btn btn-primary" type="submit">${icon('send', 14)}</button></form>
  </section>${panelHtml()}</div>`;
  renderMsgs();
}

function wire() {
  on(el, 'submit', '#jv-form', (e) => { e.preventDefault(); const i = el.querySelector('#jv-q'); const v = i.value; i.value = ''; ask(v); });
  on(el, 'click', '[data-q]', (e, b) => ask(b.dataset.q));
  on(el, 'click', '[data-act]', async (e, b) => { const a = actionsById.get(b.dataset.act)?.[+b.dataset.i]; if (a) await a.run(); });
  on(el, 'click', '[data-forget]', async (e, b) => { const m = mem().get(b.dataset.forget); if (m && (await confirmDialog(`¿Olvido esto?\n«${m.text}»`, { ok: 'Olvidar', danger: true }))) { mem().remove(m.id); render(); } });
  on(el, 'click', '[data-a]', async (e, b) => {
    const a = b.dataset.a;
    if (a === 'panel') { st.panel = st.panel ? '' : 'me'; await store.load(['jmemory']); render(); }
    if (a === 'clear' && (await confirmDialog('¿Borrar la conversación con Jarvis? La memoria se queda.', { ok: 'Borrar', danger: true }))) { store.setMeta('jarvisChat', { msgs: [] }); render(); }
    if (a === 'voice') { try { localStorage.setItem('sb.jarvis.voice', voiceOn() ? '0' : '1'); } catch {} if (!voiceOn()) try { speechSynthesis.cancel(); } catch {} render(); }
    if (a === 'profile') {
      const p = profile();
      const v = await formDialog('Perfil para Jarvis', [{ id: 'age', label: 'Edad', value: p.age }, { id: 'studies', label: 'Estudios', value: p.studies, placeholder: 'p. ej. 1.º de SMR' }, { id: 'school', label: 'Centro', value: p.school }, { id: 'interests', label: 'Intereses y proyectos', value: p.interests, placeholder: 'IA, ciberseguridad, redes…' }]);
      if (v) { for (const k of Object.keys(v)) if (isSensitive(v[k])) { toast('Eso no lo guardo (datos sensibles).', 'error'); return; } store.setMeta('jarvisProfile', v); render(); }
    }
  });
}

export default {
  async mount(root, c) {
    el = root; ctx = c;
    await store.load(['jmemory']).catch(() => {});
    wire(); render();
    if (!chat().msgs.length || Date.now() - (chat().msgs.at(-1)?.at || 0) > 3 * 3600000) say(await brief());
    el.querySelector('#jv-q')?.focus();
    if (c.params?.text) ask(c.params.text);
  },
  onParams(p) { if (p?.text) ask(p.text); },
  unmount() { offs.forEach((f) => f()); offs = []; try { speechSynthesis.cancel(); } catch {} },
};
