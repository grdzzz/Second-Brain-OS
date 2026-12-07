// Mission Control (3.7.0): every open window at once, tiled with transforms only (no relayout),
// click one to bring it to the front, Esc / F3 / click on the background to leave.
import { registry } from '../core/registry.js';
import { esc } from '../core/util.js';
import { toast } from '../core/ui.js';
import * as wm from './wm.js';

let state = null; // { host, scrim, labels, wins, key }

export const active = () => !!state;
export function toggleMission() { return state ? exit() : enter(); }

function enter() {
  if (wm.getMode() !== 'desktop') return;
  const host = document.getElementById('wins');
  const wins = wm.list().filter((w) => !w.minimized);
  if (!wins.length) { toast('No hay ventanas abiertas', 'info', 1800); return; }
  document.querySelectorAll('.menu').forEach((m) => m.remove());
  const H = host.getBoundingClientRect();
  const n = wins.length, cols = Math.ceil(Math.sqrt(n * (H.width / H.height) / 1.4)) || 1, rows = Math.ceil(n / cols);
  const padX = 48, padTop = 34, padBot = 40, gap = 30;
  const cw = (H.width - padX * 2 - gap * (cols - 1)) / cols, ch = (H.height - padTop - padBot - gap * (rows - 1)) / rows;
  const scrim = Object.assign(document.createElement('div'), { className: 'mc-scrim' });
  host.prepend(scrim);
  const labels = [];
  // stable order: left-to-right by current position, so windows travel the shortest way
  wins.sort((a, b) => a.el.offsetTop - b.el.offsetTop || a.el.offsetLeft - b.el.offsetLeft);
  wins.forEach((w, i) => {
    const r = w.el.getBoundingClientRect();
    const row = Math.floor(i / cols), inRow = Math.min(cols, n - row * cols), col = i % cols;
    const rowOff = ((cols - inRow) * (cw + gap)) / 2;
    const s = Math.min(1, (cw * 0.94) / r.width, ((ch - 26) * 0.94) / r.height);
    const cx = H.left + padX + rowOff + col * (cw + gap) + cw / 2, cy = H.top + padTop + row * (ch + gap) + (ch - 26) / 2;
    const dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
    w.el.style.setProperty('--mct', 'translate(0,0) scale(1)');
    w.el.classList.add('mc');
    void w.el.offsetWidth; // commit the start state so the move animates
    w.el.style.transformOrigin = '50% 50%';
    w.el.style.setProperty('--mct', `translate(${dx}px,${dy}px) scale(${s})`);
    const lb = Object.assign(document.createElement('div'), { className: 'mc-label' });
    lb.textContent = registry.get(w.appId)?.name || w.appId;
    lb.style.left = cx - H.left + 'px'; lb.style.top = cy - H.top + (r.height * s) / 2 + 10 + 'px';
    host.append(lb); labels.push(lb);
    w.el.dataset.mcLabel = labels.length - 1;
  });
  document.documentElement.classList.add('mission');
  const key = (e) => { if (e.key === 'Escape' || e.key === 'F3') { e.preventDefault(); e.stopPropagation(); exit(); } };
  const pick = (e) => {
    const el = e.target.closest('.win.mc');
    e.preventDefault(); e.stopPropagation();
    exit(el?.dataset.app || null);
  };
  const hover = (e) => { const el = e.target.closest('.win.mc'); labels.forEach((l, i) => l.classList.toggle('on', el && +el.dataset.mcLabel === i)); };
  host.addEventListener('pointerdown', pick, true);
  host.addEventListener('pointerover', hover);
  addEventListener('keydown', key, true);
  state = { host, scrim, labels, wins, key, pick, hover };
}

function exit(focusId = null) {
  if (!state) return;
  const { host, scrim, labels, wins, key, pick, hover } = state;
  state = null;
  host.removeEventListener('pointerdown', pick, true);
  host.removeEventListener('pointerover', hover);
  removeEventListener('keydown', key, true);
  document.documentElement.classList.remove('mission');
  labels.forEach((l) => l.remove());
  scrim.classList.add('out');
  for (const w of wins) { w.el.style.setProperty('--mct', 'translate(0,0) scale(1)'); delete w.el.dataset.mcLabel; }
  if (focusId) wm.focus(focusId);
  setTimeout(() => { scrim.remove(); for (const w of wins) { w.el.classList.remove('mc'); w.el.style.transformOrigin = ''; w.el.style.removeProperty('--mct'); } }, 420);
}
void esc;
