// Focus & gamification: Pomodoro / stopwatch (service in core/timer.js so it
// keeps running across views), session log, goals, weekly stats, levels and
// achievements. Gamification is optional, rewards only, never penalises rest.
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { on, toast, formDialog, empty, promptDialog } from '../core/ui.js';
import { esc, fmtMin, fmtTime, fmtDate, startOfDay, dayKey, DAY, bus, uid, sum } from '../core/util.js';
import { timer } from '../core/timer.js';
import { subjectPairs, subjectChip, subjects, subjectName } from '../core/subjects.js';
import { mastery } from '../core/srs.js';
import * as xp from '../core/xp.js';

const log = () => store.col('focus');
let el, ctx, offs = [];
const st = { mode: 'pomodoro', phase: 'work', label: '', subjectId: '' };

// clock-style dial: 60 ticks, every fifth one longer (Reloj de macOS)
const TICKS = Array.from({ length: 60 }, (_, i) => { const a = (i / 60) * Math.PI * 2, r1 = i % 5 ? 39.5 : 37, r2 = 41.5; return `<line x1="${(50 + r1 * Math.cos(a)).toFixed(2)}" y1="${(50 + r1 * Math.sin(a)).toFixed(2)}" x2="${(50 + r2 * Math.cos(a)).toFixed(2)}" y2="${(50 + r2 * Math.sin(a)).toFixed(2)}" class="${i % 5 ? '' : 'h'}"/>`; }).join('');
function ring() {
  const t = timer.get();
  const s = registry.settings('focus');
  const running = t.running;
  const mode = running ? t.mode : st.mode;
  const phase = running ? t.phase : st.phase;
  const total = mode === 'stopwatch' ? 0 : (running ? t.durationMs : (phase === 'work' ? s.work : phase === 'short' ? s.short : s.long) * 60000);
  const ms = mode === 'stopwatch' ? timer.elapsed(t) : running ? timer.remaining(t) : total;
  const p = mode === 'stopwatch' ? (running ? (ms % 3600000) / 3600000 : 0) : total ? 1 - ms / total : 0;
  const m = Math.floor(ms / 60000), sec = Math.floor((ms % 60000) / 1000);
  const C = 2 * Math.PI * 46;
  return `<div class="ring dial"><svg viewBox="0 0 100 100"><circle class="dial-face" cx="50" cy="50" r="43.5"/><g class="dial-ticks">${TICKS}</g><circle cx="50" cy="50" r="46" fill="none" stroke="var(--fill-3)" stroke-width="5"/><circle cx="50" cy="50" r="46" fill="none" stroke="${phase === 'work' || mode === 'stopwatch' ? 'var(--accent)' : 'var(--ok)'}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - p)}" style="transition:stroke-dashoffset .9s linear"/></svg>
    <div class="tval"><div><b id="f-time">${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}</b><span>${mode === 'stopwatch' ? 'Cronómetro' : phase === 'work' ? 'Concentración' : phase === 'short' ? 'Descanso corto' : 'Descanso largo'}${running && t.paused ? ' · en pausa' : ''}</span></div></div></div>`;
}

function timerCard() {
  const t = timer.get();
  const running = t.running;
  return `<div class="card" style="display:flex;flex-direction:column;align-items:center;gap:12px">
    ${running ? '' : `<div class="seg"><button class="${st.mode === 'pomodoro' && st.phase === 'work' ? 'on' : ''}" data-ph="work">Pomodoro</button><button class="${st.mode === 'pomodoro' && st.phase === 'short' ? 'on' : ''}" data-ph="short">Descanso</button><button class="${st.mode === 'pomodoro' && st.phase === 'long' ? 'on' : ''}" data-ph="long">Largo</button><button class="${st.mode === 'stopwatch' ? 'on' : ''}" data-ph="stopwatch">Cronómetro</button></div>`}
    <div id="f-ring" style="width:100%">${ring()}</div>
    ${running ? `<div class="small muted">${esc(t.label || '')} ${t.subjectId ? subjectChip(t.subjectId) : ''}</div>` : `<div style="display:flex;gap:8px;width:100%;max-width:420px"><input class="input" id="f-label" placeholder="¿En qué vas a trabajar?" value="${esc(st.label)}"><select class="input" id="f-subj" style="max-width:160px">${subjectPairs('Asignatura').map(([v, l]) => `<option value="${esc(v)}" ${st.subjectId === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`}
    ${running ? '' : subjects().length ? `<div class="subj-chips" style="display:flex;flex-wrap:wrap;gap:6px;justify-content:center;max-width:520px">${subjects().map((x) => `<button class="chip ${st.subjectId === x.id ? 'accent' : ''}" data-subj="${x.id}" style="cursor:pointer;padding:5px 10px"><i class="swatch" style="background:${esc(x.color)}"></i>${esc(x.name)}</button>`).join('')}</div>` : `<button class="btn btn-sm" data-a="seed">${icon('graduation', 13)}Crear mis asignaturas desde mi hoja de notas</button>`}
    <div style="display:flex;gap:8px">${running ? `${t.paused ? `<button class="btn btn-primary btn-lg" data-a="resume">${icon('play', 15)}Reanudar</button>` : `<button class="btn btn-lg" data-a="pause">${icon('pause', 15)}Pausa</button>`}<button class="btn btn-lg" data-a="stop">${icon('stop', 15)}Terminar</button>` : `<button class="btn btn-primary btn-lg" data-a="start">${icon('play', 15)}Empezar</button>`}</div>
    ${!running && t.cycle ? `<div class="small dim">Pomodoros completados en esta tanda: ${t.cycle}</div>` : ''}
  </div>`;
}

function weekStats() {
  const mon = startOfDay() - ((new Date().getDay() + 6) % 7) * DAY;
  const days = Array.from({ length: 7 }, (_, i) => mon + i * DAY);
  const entries = log().all();
  const per = days.map((d) => sum(entries.filter((f) => startOfDay(f.at) === d).map((f) => f.minutes)));
  const max = Math.max(30, ...per);
  const week = sum(per);
  const goal = registry.settings('focus').weeklyGoal || 0;
  const bySub = subjects().map((s) => ({ s, m: sum(entries.filter((f) => f.subjectId === s.id && f.at >= mon).map((f) => f.minutes)) })).filter((x) => x.m);
  return `<div class="card"><div class="card-head"><h3>Esta semana</h3><span class="act small muted">${fmtMin(week)}${goal ? ' de ' + fmtMin(goal) : ''}</span></div>
    ${goal ? `<div class="bar" style="margin-bottom:12px"><i style="width:${Math.min(100, (week / goal) * 100)}%"></i></div>` : ''}
    <div class="vbars">${days.map((d, i) => `<div class="vb ${d === startOfDay() ? 'today' : ''}" title="${fmtMin(per[i])}"><i style="height:${(per[i] / max) * 100}%"></i><span>${'LMXJVSD'[i]}</span></div>`).join('')}</div>
    ${bySub.length ? `<div class="hbars" style="margin-top:12px">${bySub.map((x) => `<div class="hbar"><span>${esc(x.s.name)}</span><div class="bar"><i style="width:${(x.m / Math.max(...bySub.map((y) => y.m))) * 100}%;background:${esc(x.s.color)}"></i></div><span class="num">${fmtMin(x.m)}</span></div>`).join('')}</div>` : ''}</div>`;
}

function goalsCard() {
  const goals = store.meta('focusGoals', { list: [] }).list;
  return `<div class="card"><div class="card-head"><h3>Objetivos personales</h3><span class="act"><button class="icon-btn" data-a="add-goal" title="Añadir objetivo">${icon('plus', 15)}</button></span></div>
    ${goals.length ? goals.map((g) => `<div class="mini-row"><input type="checkbox" data-goal="${g.id}" ${g.done ? 'checked' : ''}><span class="grow" style="${g.done ? 'text-decoration:line-through;opacity:.6' : ''}">${esc(g.text)}</span><button class="icon-btn" style="width:24px;height:24px" data-del-goal="${g.id}">${icon('x', 13)}</button></div>`).join('') : '<p class="small dim">Ej.: “Terminar el tema 4 antes del viernes”.</p>'}</div>`;
}

function masteryCard() {
  const rows = subjects().map((s) => {
    const cs = registry.enabled('flashcards') && store.col('cards').loaded ? store.col('cards').all().filter((c) => c.subjectId === s.id) : [];
    const qs = registry.enabled('exams') && store.col('quizzes').loaded ? store.col('quizzes').all().filter((q) => q.subjectId === s.id).flatMap((q) => (q.attempts || []).map((a) => a.score)) : [];
    const parts = [];
    if (cs.length) parts.push(sum(cs.map(mastery)) / cs.length);
    if (qs.length) parts.push(sum(qs.slice(-3)) / Math.min(3, qs.length) / 100);
    return parts.length ? { s, v: sum(parts) / parts.length, n: cs.length, e: qs.length } : null;
  }).filter(Boolean);
  if (!rows.length) return '';
  return `<div class="card"><div class="card-head"><h3>Dominio por asignatura</h3></div><div class="hbars">${rows.map((r) => `<div class="hbar"><span>${esc(r.s.name)}</span><div class="bar"><i style="width:${r.v * 100}%"></i></div><span class="num">${Math.round(r.v * 100)} %</span></div>`).join('')}</div><p class="small dim" style="margin-top:8px">Combina el dominio de tus flashcards y tus últimas notas en el simulador.</p></div>`;
}

function gameCard() {
  if (!xp.enabled()) return `<div class="card"><div class="card-head"><h3>Gamificación desactivada</h3></div><p class="small muted">Puedes activar niveles y logros en la configuración del módulo.</p><button class="btn btn-sm" data-a="settings">Configurar</button></div>`;
  const s = xp.state();
  const lv = xp.level(s.total);
  const [a, b] = xp.levelRange(lv);
  const streakOn = registry.settings('focus').streaks;
  return `<div class="card"><div class="card-head"><h3>Nivel ${lv}</h3><span class="act small muted">${s.total} XP${streakOn ? ` · racha ${xp.streak()} días` : ''}</span></div>
    <div class="bar" style="margin-bottom:6px"><i style="width:${((s.total - a) / (b - a)) * 100}%"></i></div><div class="small dim" style="margin-bottom:12px">${b - s.total} XP para el nivel ${lv + 1}. Sin penalizaciones: descansar nunca resta.</div>
    <div class="ach">${xp.ACHIEVEMENTS.map((x) => `<div class="a ${s.achievements[x.id] ? '' : 'locked'}" title="${esc(x.desc)}">${icon(s.achievements[x.id] ? 'trophy' : 'star', 16)}<div><b>${esc(x.name)}</b><div class="dim">${esc(x.desc)}</div></div></div>`).join('')}</div></div>`;
}

function render() {
  const today = log().all().filter((f) => f.at >= startOfDay()).sort((a, b) => b.at - a.at);
  el.innerHTML = `<div class="page"><div class="page-head"><div><h1>Concentración</h1><div class="sub">El temporizador sigue funcionando aunque cambies de módulo.</div></div><div class="actions"><button class="btn btn-ghost" data-a="add-log">${icon('plus', 14)}Registrar sesión</button><button class="btn btn-ghost" data-a="settings">${icon('settings', 14)}Ajustes</button></div></div>
    <div class="focus-hero">${timerCard()}<div style="display:flex;flex-direction:column;gap:14px">${weekStats()}${goalsCard()}</div></div>
    <div class="grid2" style="margin-top:14px"><div class="card"><div class="card-head"><h3>Hoy</h3><span class="act small muted">${fmtMin(sum(today.map((f) => f.minutes)))}</span></div>${today.length ? today.map((f) => `<div class="mini-row"><span class="s num">${fmtTime(f.at)}</span><span class="grow">${esc(f.label || (f.subjectId ? subjectName(f.subjectId) : 'Sesión'))}</span><span class="s">${fmtMin(f.minutes)}</span></div>`).join('') : '<p class="small dim">Aún no hay sesiones hoy.</p>'}</div>${gameCard()}</div>
    <div style="margin-top:14px">${masteryCard()}</div></div>`;
}

function tickUpdate() {
  const r = el.querySelector('#f-ring');
  if (r) r.innerHTML = ring();
}

// preselect the subject of the next exam (≤ 10 days) — one tap less before a Pomodoro
async function nextExamSubject() {
  const cal = await import('../core/calendar.js'); await cal.ensureLoaded();
  const k = (n) => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const ex = cal.events(startOfDay(), startOfDay() + 10 * DAY, { includeHidden: true }).find((e) => e.type === 'examen' && !/^[✅✔]/u.test(e.title));
  return ex ? subjects().find((x) => k(ex.title).includes(k(x.name)))?.id || '' : '';
}

function wire() {
  offs.push(bus.on('timer:tick', tickUpdate), bus.on('timer', () => el.isConnected && render()), bus.on('timer:done', ({ phase, cycle }) => {
    if (!el.isConnected) return;
    st.mode = 'pomodoro';
    st.phase = phase === 'work' ? (cycle % 4 === 0 ? 'long' : 'short') : 'work';
    render();
  }));
  on(el, 'click', '[data-ph]', (e, b) => { const p = b.dataset.ph; if (p === 'stopwatch') st.mode = 'stopwatch'; else { st.mode = 'pomodoro'; st.phase = p; } render(); });
  on(el, 'input', '#f-label', (e, i) => { st.label = i.value; });
  on(el, 'change', '#f-subj', (e, s) => { st.subjectId = s.value; });
  on(el, 'click', '[data-subj]', (e, b) => { st.subjectId = st.subjectId === b.dataset.subj ? '' : b.dataset.subj; render(); });
  on(el, 'change', '[data-goal]', (e, c) => { const g = store.meta('focusGoals', { list: [] }).list; store.setMeta('focusGoals', { list: g.map((x) => (x.id === c.dataset.goal ? { ...x, done: c.checked } : x)) }); render(); });
  on(el, 'click', '[data-del-goal]', (e, b) => { const g = store.meta('focusGoals', { list: [] }).list; store.setMeta('focusGoals', { list: g.filter((x) => x.id !== b.dataset.delGoal) }); render(); });
  on(el, 'click', '[data-a]', async (e, b) => {
    const a = b.dataset.a;
    if (a === 'seed') { const { seedFromSchool } = await import('../core/subjects.js'); const n = seedFromSchool(); toast(n ? `${n} asignaturas creadas` : 'Configura antes tu hoja de notas en «Notas y deberes».', n ? 'ok' : 'info'); render(); return; }
    if (a === 'start') timer.start({ mode: st.mode, phase: st.phase, label: st.label, subjectId: st.subjectId || null });
    if (a === 'pause') timer.pause();
    if (a === 'resume') timer.resume();
    if (a === 'stop') { timer.stop(true); toast('Sesión registrada', 'ok', 1800); }
    if (a === 'settings') ctx.navigate('modules', { configure: 'focus' });
    if (a === 'add-goal') { const t = await promptDialog('Nuevo objetivo', { placeholder: 'p. ej. Repasar 3 temas esta semana' }); if (t) { const g = store.meta('focusGoals', { list: [] }).list; store.setMeta('focusGoals', { list: [...g, { id: uid('g'), text: t, done: false }] }); render(); } }
    if (a === 'add-log') {
      const v = await formDialog('Registrar sesión manual', [{ id: 'minutes', label: 'Minutos', type: 'number', value: 30, min: 1, max: 600 }, { id: 'label', label: 'Descripción', value: '' }, { id: 'subjectId', label: 'Asignatura', type: 'select', value: '', options: subjectPairs() }, { id: 'date', label: 'Fecha', type: 'date', value: dayKey() }]);
      if (v && v.minutes > 0) { const at = new Date(v.date + 'T18:00').getTime() || Date.now(); log().put({ at, minutes: v.minutes, label: v.label, subjectId: v.subjectId || null, mode: 'manual' }); xp.event('focusMin', v.minutes); render(); }
    }
  });
}

export default {
  async mount(root, c) {
    el = root; ctx = c;
    await store.load(['cards', 'quizzes'].filter((k) => store.kinds.has(k) && registry.enabled(k === 'cards' ? 'flashcards' : 'exams'))).catch(() => {});
    if (!st.subjectId && !st.pre) { st.pre = true; st.subjectId = await nextExamSubject().catch(() => '') || ''; }
    wire(); this.onParams(c.params || {});
  },
  onParams(p) {
    if (p.action === 'start' && !timer.get().running) {
      if (p.minutes) timer.start({ mode: 'pomodoro', phase: 'work', minutes: p.minutes, label: p.label || '', subjectId: p.subjectId || null });
      else timer.start({ mode: 'pomodoro', phase: 'work', label: st.label });
    }
    render();
  },
  unmount() { offs.forEach((f) => f()); offs = []; },
};
