// Discreet, optional gamification. No penalties, no pressure: XP only accrues.
// Everything is gated by the Focus module being enabled and its
// "gamification" setting being on. Modules call xp.event(name, amount?).
import { store } from './store.js';
import { registry } from './registry.js';
import { dayKey, bus } from './util.js';

export const ACHIEVEMENTS = [
  { id: 'first-summary', name: 'Primer resumen', desc: 'Genera tu primer resumen manuscrito', test: (c) => c.summaries >= 1 },
  { id: 'calibrated', name: 'A medida', desc: 'Calibra tu escritura', test: (c) => c.calibrations >= 1 },
  { id: 'reviews-100', name: 'Constancia', desc: '100 repasos de flashcards', test: (c) => c.reviews >= 100 },
  { id: 'reviews-1000', name: 'Memoria de elefante', desc: '1000 repasos de flashcards', test: (c) => c.reviews >= 1000 },
  { id: 'focus-10h', name: 'Concentración', desc: '10 horas de foco registradas', test: (c) => c.focusMin >= 600 },
  { id: 'focus-50h', name: 'Modo profundo', desc: '50 horas de foco registradas', test: (c) => c.focusMin >= 3000 },
  { id: 'exam-1', name: 'Primer simulacro', desc: 'Completa un examen de práctica', test: (c) => c.exams >= 1 },
  { id: 'exam-90', name: 'Sobresaliente', desc: 'Saca un 90 % o más en un simulacro', test: (c) => c.examTop >= 90 },
  { id: 'errors-10', name: 'Aprender del error', desc: 'Marca 10 errores como dominados', test: (c) => c.errorsMastered >= 10 },
  { id: 'notes-25', name: 'Segundo cerebro', desc: 'Escribe 25 notas', test: (c) => c.notes >= 25 },
  { id: 'tasks-50', name: 'Al día', desc: 'Completa 50 tareas', test: (c) => c.tasks >= 50 },
];
const POINTS = { review: 2, focusMin: 1, summary: 20, exam: 25, note: 3, task: 5, errorMastered: 8, calibration: 10 };
const COUNTER = { review: 'reviews', focusMin: 'focusMin', summary: 'summaries', exam: 'exams', note: 'notes', task: 'tasks', errorMastered: 'errorsMastered', calibration: 'calibrations' };

export function enabled() {
  return registry.enabled('focus') && registry.settings('focus').gamification !== false;
}
export const state = () => store.meta('xp', { total: 0, byDay: {}, counters: {}, achievements: {} });
export const level = (total) => Math.floor(Math.sqrt(total / 60)) + 1;
export const levelRange = (lv) => [60 * (lv - 1) ** 2, 60 * lv ** 2];

export function event(name, amount = 1, extra = {}) {
  const s = state();
  const counters = { ...s.counters };
  if (COUNTER[name]) counters[COUNTER[name]] = (counters[COUNTER[name]] || 0) + amount;
  if (extra.examScore != null) counters.examTop = Math.max(counters.examTop || 0, extra.examScore);
  const k = dayKey();
  const activity = { ...(s.activity || {}) };
  activity[k] = (activity[k] || 0) + 1;
  const patch = { counters, activity };
  if (enabled()) {
    const pts = (POINTS[name] || 0) * amount;
    const before = level(s.total);
    patch.total = s.total + pts;
    patch.byDay = { ...s.byDay, [k]: (s.byDay[k] || 0) + pts };
    const ach = { ...s.achievements };
    for (const a of ACHIEVEMENTS) if (!ach[a.id] && a.test(counters)) { ach[a.id] = Date.now(); bus.emit('toast', { kind: 'ok', text: `Logro: ${a.name}` }); }
    patch.achievements = ach;
    if (level(patch.total) > before) bus.emit('toast', { kind: 'ok', text: `Nivel ${level(patch.total)}` });
  }
  store.setMeta('xp', patch);
}

// Consecutive active days ending today or yesterday (shown only if enabled by the user).
export function streak() {
  const act = state().activity || {};
  let n = 0;
  const d = new Date();
  if (!act[dayKey(d.getTime())]) d.setDate(d.getDate() - 1);
  while (act[dayKey(d.getTime())]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
