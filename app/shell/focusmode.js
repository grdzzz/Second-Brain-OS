// Focus mode: while a Pomodoro WORK phase runs, the desktop gets quiet — notifications are
// silenced (Do Not Disturb, restored afterwards), the widget panel is hidden, and when the
// Pomodoro was just started the Concentración window and today's calendar are opened side by
// side (desktop only). Settings: Concentración → "Modo concentración".
import { bus } from '../core/util.js';
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { timer } from '../core/timer.js';
import * as notify from '../core/notify.js';
import * as wm from './wm.js';

const M = () => store.meta('focusMode', { on: false, prevDnd: false });
export const isOn = () => document.documentElement.dataset.focus === '1';

function enter(t) {
  document.documentElement.dataset.focus = '1';
  if (!M().on) { store.setMeta('focusMode', { on: true, prevDnd: !!notify.prefs().dnd }); notify.setPrefs({ dnd: true }); }
  const s = registry.settings('focus');
  // only right after pressing «Empezar» (not when a running timer is restored on reload)
  if (s.focusCalendar !== false && wm.getMode() === 'desktop' && registry.enabled('calendar') && Date.now() - (t.firstStart || 0) < 5000) {
    wm.open('focus').then(() => wm.open('calendar', { view: 'day', date: Date.now() })).then(() => wm.split('focus', 'calendar')).catch(() => {});
  }
  bus.emit('focusmode', true);
}
function exit() {
  delete document.documentElement.dataset.focus;
  const m = M();
  if (m.on) { store.setMeta('focusMode', { on: false }); notify.setPrefs({ dnd: !!m.prevDnd }); }
  bus.emit('focusmode', false);
}
export function initFocusMode() {
  const sync = () => {
    const t = timer.get();
    const want = registry.enabled('focus') && registry.settings('focus').focusMode !== false && t.running && t.mode === 'pomodoro' && t.phase === 'work';
    if (want && !isOn()) enter(t);
    else if (!want && (isOn() || M().on)) exit();
  };
  bus.on('timer', sync);
  sync();
}
