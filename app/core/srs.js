// Lightweight spaced repetition (SM-2 variant). Pure, local, no AI calls.
import { DAY, startOfDay } from './util.js';

export const GRADES = [
  { g: 0, label: 'Otra vez', key: '1' },
  { g: 1, label: 'Difícil', key: '2' },
  { g: 2, label: 'Bien', key: '3' },
  { g: 3, label: 'Fácil', key: '4' },
];

export const newSrs = () => ({ due: 0, interval: 0, ease: 2.5, reps: 0, lapses: 0, last: 0 });

export function schedule(srs, grade, t = Date.now()) {
  const s = { ...newSrs(), ...srs };
  let interval;
  if (grade === 0) {
    s.lapses += s.reps > 0 ? 1 : 0;
    s.reps = 0;
    s.ease = Math.max(1.3, s.ease - 0.2);
    return { ...s, interval: 0, last: t, due: t + 10 * 60000 };
  }
  if (grade === 1) { interval = s.reps === 0 ? 1 : Math.max(1, Math.round(s.interval * 1.2)); s.ease = Math.max(1.3, s.ease - 0.15); }
  else if (grade === 2) interval = s.reps === 0 ? 1 : s.reps === 1 ? 3 : Math.round(Math.max(1, s.interval) * s.ease);
  else { interval = s.reps === 0 ? 3 : Math.round(Math.max(1, s.interval) * s.ease * 1.3); s.ease += 0.15; }
  interval = Math.min(interval, 365);
  s.reps += 1;
  return { ...s, interval, last: t, due: startOfDay(t) + interval * DAY + 4 * 3600000 };
}

export const previewInterval = (srs, grade) => {
  const n = schedule(srs, grade);
  return n.interval === 0 ? '10 min' : n.interval === 1 ? '1 día' : n.interval < 31 ? n.interval + ' días' : Math.round(n.interval / 30) + ' meses';
};

export const isDue = (card, t = Date.now()) => !card.srs || (card.srs.due || 0) <= t;
export const mastery = (card) => (!card.srs || !card.srs.reps ? 0 : Math.min(1, (card.srs.interval || 0) / 21));
export const isWeak = (card) => (card.srs?.lapses || 0) >= 2 || ((card.srs?.reps || 0) > 0 && (card.srs?.ease || 2.5) < 1.8);
