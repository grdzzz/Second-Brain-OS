// Shared helper: record a mistake in the error notebook (deduplicated by question).
import { store } from './store.js';
import { norm } from './util.js';

export const CATEGORIES = [
  ['knowledge', 'Falta de conocimiento'], ['confusion', 'Confusión entre conceptos'], ['calculation', 'Error de cálculo'],
  ['comprehension', 'Error de comprensión'], ['attention', 'Falta de atención'], ['memory', 'Error de memorización'],
];
export const STATES = [['new', 'Nuevo'], ['learning', 'Repasando'], ['mastered', 'Dominado']];

export async function addMistake(m) {
  await store.load('mistakes');
  const col = store.col('mistakes');
  const key = norm(m.question).replace(/\s+/g, ' ').trim();
  const prev = col.all().find((x) => norm(x.question).replace(/\s+/g, ' ').trim() === key);
  if (prev) return col.patch(prev.id, { count: (prev.count || 1) + 1, mine: m.mine ?? prev.mine, lastAt: Date.now(), state: prev.state === 'mastered' ? 'learning' : prev.state });
  return col.put({ category: 'knowledge', state: 'new', count: 1, lastAt: Date.now(), ...m });
}
