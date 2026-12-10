// Dock (pinned + open apps, launcher) and system tray (real statuses only).
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { on, popMenu } from '../core/ui.js';
import { esc, bus, fmtRel } from '../core/util.js';
import { status as aiStatus } from '../core/ai.js';
import { timer } from '../core/timer.js';
import { usage, fmtTok, fmtIn, fmtAt } from '../core/usage.js';
import * as gcal from '../core/gcal.js';
import * as notify from '../core/notify.js';
import { appearance } from '../core/prefs.js';
import { appColor } from './apps.js';
import { appTile, launcherTile } from './appicons.js';
import { clockText } from './desktop.js';
import * as wm from './wm.js';

const DEFAULT_PINNED = ['chat', 'calendar', 'routine', 'summarizer', 'library', 'school', 'notes', 'planner'];
const meta = () => store.meta('dock', { pinned: DEFAULT_PINNED });
const pinned = () => (meta().pinned || DEFAULT_PINNED).filter((id) => registry.get(id)?.enabled);
export function togglePin(id) { const p = meta().pinned || DEFAULT_PINNED; store.setMeta('dock', { pinned: p.includes(id) ? p.filter((x) => x !== id) : [...p, id] }); render(); }

let root, tipEl, tipAnchor = null;
const bounce = new Map(); // appId -> launch time: the icon hops while its window opens (3.7.0)
const hop = (id) => { const t = bounce.get(id); if (!t) return ''; const ms = Date.now() - t; if (ms > 1000) { bounce.delete(id); return ''; } return ` bounce" style="--hop:-${ms}ms`; };
const item = (id) => {
  const m = registry.get(id);
  const w = wm.list().find((x) => x.appId === id);
  const active = wm.focusedId() === id;
  return `<button class="dock-it ${w ? 'open' : ''} ${active ? 'active' : ''} ${w?.minimized ? 'min' : ''}${hop(id)}" data-app="${id}" draggable="true" aria-label="${esc(m.name)}${w?.minimized ? ' (minimizada)' : ''}">${appTile(id, { color: appColor(id), fallback: icon(m.icon, 20) })}</button>`;
};
export function render() {
  if (!root) return;
  const pin = pinned();
  const openOnly = wm.list().map((w) => w.appId).filter((id) => !pin.includes(id) && registry.get(id));
  const a = appearance();
  root.querySelector('.dock-wrap').classList.toggle('autohide', !!a.dockAutohide);
  root.querySelector('.dock').innerHTML = `<button class="dock-it ln-it ${document.querySelector('.osp.launch') ? 'on' : ''}" data-launch aria-label="Todas las aplicaciones">${launcherTile(registry.all().filter((m) => m.enabled).map((m) => m.id))}</button><span class="dock-sep"></span>${pin.map(item).join('')}${openOnly.length ? '<span class="dock-sep"></span>' + openOnly.map(item).join('') : ''}`;
  mag.relayout();
  renderTray();
}
// Claude usage pill (bottom-left, always visible on desktop/tablet): this app's own use
// in the 5 h session and the week — see core/usage.js for what is (and isn't) measurable.
const usageRow = (lbl, w, when, limit) => {
  const v = limit ? '<span></span><b class="us-lim">Límite</b>' : w.pct != null
    ? `<span class="us-bar ${w.pct >= 90 ? 'danger' : w.pct >= 70 ? 'warn' : ''}"><i style="width:${w.pct}%"></i></span><b>${w.pct}%</b>`
    : `<span></span><b>${w.live ? fmtTok(w.tok) + ' tok' : '—'}</b>`;
  return `<span class="us-row"><span class="us-l">${lbl}</span>${v}<small>${when}</small></span>`;
};
export function renderUsage() {
  const el = root?.querySelector('.usage');
  if (!el) return;
  const u = usage(), now = Date.now();
  const sWhen = u.limit ? '↻ ' + fmtIn(u.limit.until - now) : u.sess.live ? '↻ ' + fmtIn(u.sess.reset - now) : 'sin usar';
  const wWhen = u.week.reset ? '↻ ' + fmtAt(u.week.reset) : 'sin usar';
  const html = usageRow('5 h', u.sess, sWhen, u.limit) + usageRow('Sem.', u.week, wWhen, null);
  if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; }
  el.classList.toggle('lim', !!u.limit);
  el.dataset.tip = u.limit ? 'Has llegado a un límite de uso de Claude' : `Uso de Claude desde la app · sesión ${u.sess.live ? fmtTok(u.sess.tok) + ' tokens (estimado)' : 'sin empezar'}`;
}

export function renderTray() {
  const t = root?.querySelector('.tray');
  if (!t) return;
  const ai = aiStatus();
  const g = gcal.status();
  const tm = timer.get();
  const unread = notify.unread();
  const tmMs = tm.running ? (tm.mode === 'stopwatch' ? timer.elapsed(tm) : timer.remaining(tm)) : 0;
  const now = new Date();
  const gIcon = g.state === 'syncing' ? `<span class="sync-spin" style="display:inline-grid">${icon('refresh', 15)}</span>` : icon(g.state === 'ok' || g.state === 'pending' ? 'cloud' : 'cloudoff', 16);
  t.innerHTML = `
    ${tm.running && registry.enabled('focus') ? `<button class="tray-b" data-sys="focus" data-tip="Concentración">${icon(tm.paused ? 'pause' : 'timer', 15)}<b class="num">${String(Math.floor(tmMs / 60000)).padStart(2, '0')}:${String(Math.floor((tmMs % 60000) / 1000)).padStart(2, '0')}</b></button>` : ''}
    <button class="tray-b tray-hide-sm" data-sys="claude" data-tip="${ai.available === null ? 'Comprobando Claude…' : ai.ready ? 'Claude disponible (tu cuenta)' : 'Claude no disponible en esta vista'}"><span class="dot ${ai.available === null ? '' : ai.ready ? 'ok' : 'off'}"></span>Claude</button>
    <button class="tray-b tray-hide-sm" data-sys="gcal" data-tip="${esc(g.label + (g.lastSync ? ' · ' + fmtRel(g.lastSync) : ''))}" style="color:${g.state === 'ok' ? 'var(--ok)' : g.state === 'error' ? 'var(--danger)' : 'var(--text3)'}">${gIcon}</button>
    <button class="tray-b" data-sys="notifs" data-tip="Notificaciones" aria-label="Notificaciones">${icon('bell', 16)}${unread ? `<span class="badge-n">${unread > 99 ? '99+' : unread}</span>` : ''}</button>
    <button class="tray-b" data-sys="cc" data-tip="Centro de control" aria-label="Centro de control">${icon('sliders', 16)}</button>
    <button class="tray-b tray-clock" data-sys="clock" data-tip="Abrir calendario"><b>${esc(clockText(now))}</b><small>${now.toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: 'numeric' })}</small></button>`;
  if (tipAnchor && !tipAnchor.isConnected) hideTip(); // the hovered tray button was re-rendered
}

function showTip(el) {
  hideTip();
  const text = el.dataset.tip; if (!text) return;
  tipEl = Object.assign(document.createElement('div'), { className: 'tip glass', textContent: text });
  tipAnchor = el;
  document.body.append(tipEl);
  const r = el.getBoundingClientRect();
  tipEl.style.left = Math.max(6, Math.min(innerWidth - tipEl.offsetWidth - 6, r.left + r.width / 2 - tipEl.offsetWidth / 2)) + 'px';
  tipEl.style.top = r.top - tipEl.offsetHeight - 10 + 'px';
}
const hideTip = () => { tipEl?.remove(); tipEl = null; tipAnchor = null; };


// macOS-style magnification (3.7.1). Every frame, each tile's scale is a smooth cosine of its
// distance to the (eased) pointer, measured on the tiles' RESTING positions — so growing never
// moves what is measured and there is no hover feedback loop. Neighbours slide apart (translateX)
// and the dock widens by the same amount (padding grows symmetrically, so resting centres stay put).
// transform/padding only, one rAF loop that stops itself; mouse only; off with motion off.
const mag = (() => {
  const MAX = 1.62, REACH = 2.7;                     // peak scale (= --dk-max in os.css); influence radius in tile widths
  let dock, items = [], basePad = 0, w = 0, dirty = true, raf = 0, last = 0;
  let px = 0, ex = 0, amt = 0, goal = 0, inside = false, padSet = false;
  let lbl, lblText = '', lblW = 0, lblH = 0, bottom = 0, quiet = false;
  const reduced = () => document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  function measure() {
    // resting centres: dock left + offsetLeft. The dock is centred and its padding grows by the same
    // amount on both sides, so that sum (a tile's untransformed position) is the same at any zoom
    const base = dock.getBoundingClientRect().left + dock.clientLeft;
    items = [...dock.children].map((el) => ({ el, tile: el.classList.contains('dock-it'), c: base + el.offsetLeft + el.offsetWidth / 2 }));
    const t = items.find((i) => i.tile); w = t ? t.el.offsetWidth : 46;
    bottom = t ? t.el.getBoundingClientRect().bottom : 0;
    dirty = false;
  }
  function apply() {
    if (dirty) measure();
    let total = 0;
    for (const it of items) {
      let s = 1;
      if (it.tile && amt > 0.001) {
        const d = Math.abs(ex - it.c) / (w * REACH);
        if (d < 1) s = 1 + (MAX - 1) * amt * (Math.cos(Math.PI * d) + 1) / 2;
      }
      it.s = s; total += (s - 1) * w;
    }
    let run = -total / 2, hov = null;
    for (const it of items) {
      const grow = (it.s - 1) * w, tx = run + grow / 2;
      it.el.style.setProperty('--tx', tx.toFixed(2) + 'px');
      if (it.tile) {
        it.el.style.setProperty('--ms', it.s.toFixed(4));
        if (Math.abs(px - (it.c + tx)) <= (w * it.s) / 2 + 4) hov = { it, x: it.c + tx };
      }
      run += grow;
    }
    label(goal === 1 && !quiet && amt > 0.15 ? hov : null);
    if (total > 0.05) { dock.style.paddingLeft = dock.style.paddingRight = (basePad + total / 2).toFixed(2) + 'px'; padSet = true; }
    else if (padSet) { dock.style.paddingLeft = dock.style.paddingRight = ''; padSet = false; }
  }
  // the app's name floats above the tile under the pointer and moves with it (no flicker between
  // tiles: the text swaps while the label stays visible)
  function label(h) {
    if (!h) { lbl.classList.remove('on'); return; }
    const text = h.it.el.getAttribute('aria-label') || '';
    if (text !== lblText) { lbl.textContent = lblText = text; lblW = lbl.offsetWidth; lblH = lbl.offsetHeight; }
    const x = Math.round(Math.max(6, Math.min(innerWidth - lblW - 6, h.x - lblW / 2)));
    const y = Math.round(bottom - w * h.it.s - 12 - lblH);
    lbl.style.transform = `translate3d(${x}px,${y}px,0)`;
    lbl.classList.add('on');
  }
  function frame(t) {
    const dt = Math.min(48, t - (last || t)); last = t;
    const k = 1 - Math.exp(-dt / 70), kx = 1 - Math.exp(-dt / 38);   // easing time constants (ms)
    amt += (goal - amt) * k; ex += (px - ex) * kx;
    if (goal === 0 && amt < 0.004) { amt = 0; apply(); reset(); return; }
    apply();
    raf = requestAnimationFrame(frame);
  }
  const run = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
  function reset() {
    raf = 0; dock.classList.remove('mag'); lbl.classList.remove('on'); quiet = false;
    for (const it of items) { it.el.style.removeProperty('--tx'); it.el.style.removeProperty('--ms'); }
    dock.style.paddingLeft = dock.style.paddingRight = ''; padSet = false;
  }
  function onMove(e) {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    if (dirty) measure();
    const r = dock.getBoundingClientRect();
    // zone: the dock plus the space the magnified tiles grow into (above it)
    const over = e.clientY <= r.bottom + 4 && e.clientY >= r.top - (MAX - 1) * w - 6 && e.clientX >= r.left - 4 && e.clientX <= r.right + 4;
    if (over) { px = e.clientX; goal = 1; }
    else leave();
  }
  function leave() {
    if (!inside) return;
    inside = false; goal = 0; removeEventListener('pointermove', onMove); run();
  }
  return {
    init(el) {
      dock = el;
      lbl = Object.assign(document.createElement('div'), { className: 'dock-label', role: 'presentation' });
      lbl.setAttribute('aria-hidden', 'true');
      document.body.append(lbl);
      dock.addEventListener('pointerenter', (e) => {
        if (e.pointerType !== 'mouse' || reduced()) return;
        if (!raf) { basePad = parseFloat(getComputedStyle(dock).paddingLeft) || 0; dirty = true; }
        if (!inside) { inside = true; addEventListener('pointermove', onMove, { passive: true }); }
        dock.classList.add('mag');
        if (amt < 0.05) { ex = e.clientX; quiet = false; }  // fresh entry: start under the pointer, don't slide in
        px = e.clientX; goal = 1; run();
      });
      addEventListener('blur', leave);
      document.documentElement.addEventListener('mouseleave', leave);
      addEventListener('resize', () => { dirty = true; });
    },
    quiet() { quiet = true; lbl?.classList.remove('on'); },   // a context menu is open: no label over it
    relayout() { if (!dock) return; dirty = true; if (raf || amt > 0) apply(); },   // tiles were re-rendered
    stop() { if (!dock) return; inside = false; goal = 0; amt = 0; removeEventListener('pointermove', onMove); cancelAnimationFrame(raf); if (items.length) reset(); raf = 0; },
  };
})();

export function mount(container) {
  // one-time: pin the Rutina app for people who already had a dock (easy daily access)
  const m0 = meta();
  if (m0.pinned && !m0.routinePinned && !m0.pinned.includes('routine')) { const p = [...m0.pinned]; p.splice(Math.min(2, p.length), 0, 'routine'); store.setMeta('dock', { pinned: p, routinePinned: true }); }
  root = container;
  root.innerHTML = `<div class="dock-hot"></div><div class="dock-wrap"><nav class="dock glass" aria-label="Dock"></nav></div><div class="tray glass" role="toolbar" aria-label="Sistema"></div><button class="usage glass" data-usage aria-label="Uso de Claude"></button>`;
  render(); renderUsage();
  const dock = root.querySelector('.dock');
  mag.init(dock);
  bus.on('wm:launch', (id) => {
    if (document.documentElement.dataset.fx === 'perf') return;
    bounce.set(id, Date.now());
    const b = dock.querySelector(`.dock-it[data-app="${id}"]`);
    if (b) { b.classList.remove('bounce'); void b.offsetWidth; b.classList.add('bounce'); b.style.setProperty('--hop', '0ms'); }
  });
  on(root, 'click', '[data-usage]', () => { hideTip(); import('./panels.js').then((p) => p.toggleUsage()); });
  on(root, 'click', '[data-launch]', () => import('./panels.js').then((p) => p.toggleLauncher()));
  on(dock, 'click', '[data-app]', (e, b) => { hideTip(); wm.toggle(b.dataset.app); });
  on(dock, 'contextmenu', '[data-app]', (e, b) => {
    e.preventDefault(); hideTip(); mag.quiet();
    const id = b.dataset.app; const w = wm.list().find((x) => x.appId === id);
    popMenu(b, [
      { icon: 'right', label: w ? 'Mostrar' : 'Abrir', run: () => wm.open(id) },
      ...(w ? [{ icon: 'minus', label: 'Minimizar', run: () => wm.minimize(id) }, { icon: 'x', label: 'Cerrar', run: () => wm.close(id) }] : []),
      { icon: 'pin', label: pinned().includes(id) ? 'Desanclar del dock' : 'Anclar al dock', run: () => togglePin(id) },
    ]);
  });
  on(root, 'mouseover', '[data-tip]', (e, b) => showTip(b));
  on(root, 'mouseout', '[data-tip]', hideTip);
  on(root.querySelector('.tray'), 'click', '[data-sys]', (e, b) => {
    hideTip();
    const s = b.dataset.sys;
    if (s === 'notifs') import('./panels.js').then((p) => p.toggleNotifications());
    if (s === 'cc') import('./panels.js').then((p) => p.toggleControl());
    if (s === 'clock') wm.open('calendar', { date: Date.now() });
    if (s === 'gcal') wm.open('settings', { section: 'integraciones' });
    if (s === 'claude') import('./panels.js').then((p) => p.toggleControl());
    if (s === 'focus') wm.open('focus');
  });
  // drag to reorder pinned apps
  let dragId = null;
  on(dock, 'dragstart', '[data-app]', (e, b) => { dragId = b.dataset.app; hideTip(); mag.stop(); });
  on(dock, 'dragover', '[data-app]', (e, b) => { if (dragId && pinned().includes(b.dataset.app)) { e.preventDefault(); b.classList.add('drop'); } });
  on(dock, 'dragleave', '[data-app]', (e, b) => b.classList.remove('drop'));
  on(dock, 'drop', '[data-app]', (e, b) => {
    e.preventDefault(); b.classList.remove('drop');
    const to = b.dataset.app; if (!dragId || dragId === to) return;
    const p = [...(meta().pinned || DEFAULT_PINNED)].filter((x) => x !== dragId);
    p.splice(p.indexOf(to), 0, dragId); store.setMeta('dock', { pinned: p }); dragId = null; render();
  });
  // auto-hide: reveal when the pointer reaches the bottom edge
  const wrap = root.querySelector('.dock-wrap');
  let hideT;
  root.querySelector('.dock-hot').addEventListener('mouseenter', () => { clearTimeout(hideT); wrap.classList.add('peek'); });
  dock.addEventListener('mouseenter', () => { clearTimeout(hideT); wrap.classList.add('peek'); });
  dock.addEventListener('mouseleave', () => { hideT = setTimeout(() => wrap.classList.remove('peek'), 600); });
  // live updates
  bus.on('wm:change', render);
  bus.on('modules:change', render);
  bus.on('appearance', render);
  for (const ev of ['ai:status', 'gcal:status', 'notifs', 'clock', 'timer']) bus.on(ev, renderTray);
  for (const ev of ['ai:usage', 'clock']) bus.on(ev, renderUsage);
  bus.on('store:change', (c) => { if (c?.kind === 'meta' && c.id === 'aiUsage') renderUsage(); }); // other devices
  let ti = null;
  const runTimer = () => { clearInterval(ti); ti = null; if (timer.get().running) ti = setInterval(() => { timer.tick(); renderTray(); bus.emit('timer:tick'); }, 1000); };
  bus.on('timer', runTimer); runTimer();
}
