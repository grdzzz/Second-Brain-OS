// Focus timer service (Pomodoro / stopwatch). Lives in the shell so it keeps
// running while you navigate; state is timestamp-based so it survives reloads.
import { store } from './store.js';
import { registry } from './registry.js';
import { bus, uid, dayKey } from './util.js';
import * as xp from './xp.js';

const T = () => store.meta('timer', { running: false });

export const timer = {
  get: T,
  start({ mode = 'pomodoro', phase = 'work', minutes, label = '', subjectId = null } = {}) {
    const s = registry.settings('focus');
    const mins = minutes ?? (phase === 'work' ? s.work : phase === 'short' ? s.short : s.long);
    store.setMeta('timer', { running: true, paused: false, mode, phase, label, subjectId, startedAt: Date.now(), firstStart: Date.now(), durationMs: mode === 'stopwatch' ? 0 : mins * 60000, elapsedBefore: 0, cycle: T().cycle || 0 });
    bus.emit('timer');
  },
  elapsed(t = T()) { return (t.elapsedBefore || 0) + (t.running && !t.paused ? Date.now() - t.startedAt : 0); },
  remaining(t = T()) { return Math.max(0, t.durationMs - this.elapsed(t)); },
  pause() { const t = T(); if (!t.running || t.paused) return; store.setMeta('timer', { paused: true, elapsedBefore: this.elapsed(t) }); bus.emit('timer'); },
  resume() { const t = T(); if (!t.paused) return; store.setMeta('timer', { paused: false, startedAt: Date.now() }); bus.emit('timer'); },
  stop(log = true) {
    const t = T();
    if (!t.running) return;
    const ms = this.elapsed(t);
    if (log && t.phase === 'work' && ms >= 60000) this.log(t, ms);
    store.setMeta('timer', { running: false, paused: false });
    bus.emit('timer');
  },
  log(t, ms) {
    const minutes = Math.round(ms / 60000);
    store.col('focus').put({ id: uid('f'), at: Date.now(), minutes, mode: t.mode, label: t.label || '', subjectId: t.subjectId || null });
    // the session also appears in the calendar (Planificador → sesión de estudio hecha)
    if (registry.enabled('planner') && registry.settings('focus').logSessions !== false && store.kinds.has('sessions')) {
      const st = new Date(t.firstStart || t.startedAt || Date.now() - minutes * 60000);
      const subj = t.subjectId ? store.col('subjects').get(t.subjectId)?.name : '';
      store.load('sessions').then(() => store.col('sessions').put({ id: uid('sf'), date: dayKey(st.getTime()), start: `${String(st.getHours()).padStart(2, '0')}:${String(st.getMinutes()).padStart(2, '0')}`, minutes, title: `🍅 ${subj || t.label || "Sessió d'estudi"}${subj && t.label ? ' · ' + t.label : ''}`, subjectId: t.subjectId || null, kind: 'focus', status: 'done', source: 'focus' })).catch(() => {});
    }
    xp.event('focusMin', minutes);
  },
  tick() {
    const t = T();
    if (!t.running || t.paused || t.mode === 'stopwatch') return;
    if (this.remaining(t) <= 0) {
      if (t.phase === 'work') this.log(t, t.durationMs);
      const cycle = t.phase === 'work' ? (t.cycle || 0) + 1 : t.cycle || 0;
      store.setMeta('timer', { running: false, paused: false, cycle, lastPhase: t.phase });
      bus.emit('timer');
      bus.emit('timer:done', { phase: t.phase, cycle });
    }
  },
};

export function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = 880; g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
    o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.65);
  } catch {}
}
