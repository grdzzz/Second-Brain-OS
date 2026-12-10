// WindowManager: every app (module) opens in a GlassWindow.
// Desktop mode (≥1024px): free windows — move, resize, snap to halves/maximize,
// split view, z-order/focus, geometry remembered per app.
// Stack mode (<1024px): apps are full screen, one at a time (tablet/phone).
// Minimized windows are display:none (no paint) and modules get a visibility event.
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { bus, debounce, esc } from '../core/util.js';
import { skeleton, empty, popMenu } from '../core/ui.js';
import { appColor, tileCls } from './apps.js';
import { glyph, tileStyle } from './appicons.js';

const wins = new Map(); // appId -> {appId, el, body, mod, minimized, max, snap, z}
let host, zTop = 20, mode = 'desktop', ctxFactory;
export const perfViews = {};
const geo = () => store.meta('windows', { rects: {}, open: [], focused: null });
const saveGeo = debounce(() => {
  const rects = { ...geo().rects };
  for (const w of wins.values()) if (!w.max && !w.snap && mode === 'desktop') rects[w.appId] = rectOf(w.el);
  store.setMeta('windows', { rects, open: [...wins.keys()], focused: focusedId() });
}, 400);
const rectOf = (el) => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });

// where the last click happened: new windows zoom out of it (3.7.0)
let lastPt = null;
const motionOff = () => document.documentElement.dataset.motion === 'off' || document.documentElement.dataset.fx === 'perf';
// vector from the window centre to its dock icon, for the genie minimise / restore
function toDock(w) {
  const ic = document.querySelector(`.dock-it[data-app="${w.appId}"]`) || document.querySelector('[data-launch]');
  if (!ic) return false;
  const a = w.el.getBoundingClientRect(), b = ic.getBoundingClientRect();
  w.el.style.setProperty('--gx', `${b.left + b.width / 2 - (a.left + a.width / 2)}px`);
  w.el.style.setProperty('--gy', `${b.top + b.height / 2 - (a.top + a.height / 2)}px`);
  w.el.style.setProperty('--gs', `${Math.max(0.04, b.width / a.width)}`);
  return true;
}
// Smooth geometry changes (3.7.3): FLIP with the individual `translate`/`scale` properties, so it
// composes with (and is not cancelled by) `.win.max{transform:none!important}`.
function morph(w, change) {
  const el = w.el;
  if (mode !== 'desktop' || motionOff() || w.minimized || !el.isConnected) { change(); return; }
  const a = el.getBoundingClientRect();
  change();
  const b = el.getBoundingClientRect();
  if (!b.width || !b.height || (Math.abs(a.left - b.left) < 1 && Math.abs(a.top - b.top) < 1 && Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1)) return;
  el.classList.remove('morph');
  el.style.transformOrigin = '0 0';
  el.style.translate = `${a.left - b.left}px ${a.top - b.top}px`;
  el.style.scale = `${a.width / b.width} ${a.height / b.height}`;
  void el.offsetWidth;
  el.classList.add('morph');
  el.style.translate = '0px 0px'; el.style.scale = '1 1';   // explicit identity: `none` does not interpolate everywhere
  clearTimeout(w.mt);
  w.mt = setTimeout(() => { el.classList.remove('morph'); el.style.translate = el.style.scale = el.style.transformOrigin = ''; }, 420);
}
// tiling layouts: [x, y, w, h] as fractions of the desktop area
export const LAYOUTS = { left: [0, 0, .5, 1], right: [.5, 0, .5, 1], tl: [0, 0, .5, .5], tr: [.5, 0, .5, .5], bl: [0, .5, .5, .5], br: [.5, .5, .5, .5] };
const layoutRect = (side, inset = 0) => { const { W, H } = area(); const [x, y, w, h] = side === 'max' ? [0, 0, 1, 1] : LAYOUTS[side]; return { x: x * W + inset, y: y * H + inset, w: w * W - inset * 2, h: h * H - inset * 2 }; };
export function initWM(container, makeCtx) {
  host = container; ctxFactory = makeCtx;
  addEventListener('pointerdown', (e) => { lastPt = { x: e.clientX, y: e.clientY, t: Date.now() }; }, true);
  const mq = matchMedia('(max-width:1023px)');
  const setMode = () => { mode = mq.matches ? 'stack' : 'desktop'; document.documentElement.dataset.wm = mode; for (const w of wins.values()) applyMode(w); bus.emit('wm:change'); };
  mq.addEventListener('change', setMode); setMode();
  addEventListener('resize', debounce(() => { for (const w of wins.values()) { if (w.snap && mode === 'desktop') place(w.el, layoutRect(w.snap)); else clampIntoView(w); } }, 150));
}
export const getMode = () => mode;
export const list = () => [...wins.values()];
export const isOpen = (id) => wins.has(id);
export function focusedId() {
  let best = null;
  for (const w of wins.values()) if (!w.minimized && (!best || w.z > best.z)) best = w;
  return best?.appId || null;
}

function area() { return { W: host.clientWidth, H: host.clientHeight }; }
function defaultRect(appId) {
  const { W, H } = area();
  const n = wins.size;
  const w = Math.min(W - 40, appId === 'calendar' ? 1080 : appId === 'summarizer' ? 1180 : 960);
  const h = Math.min(H - 30, 700);
  return { x: Math.max(10, (W - w) / 2 + (n % 5) * 28 - 56), y: Math.max(10, (H - h) / 2 + (n % 5) * 22 - 30), w, h };
}
function place(el, r) { Object.assign(el.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', transform: '' }); }
function clampIntoView(w) {
  if (mode !== 'desktop' || w.max || w.snap) return;
  const { W, H } = area();
  const r = rectOf(w.el);
  const nr = { w: Math.min(r.w, W), h: Math.min(r.h, H), x: Math.min(Math.max(0, r.x), Math.max(0, W - 120)), y: Math.min(Math.max(0, r.y), Math.max(0, H - 44)) };
  place(w.el, nr);
}
function applyMode(w) {
  w.el.classList.toggle('max', mode === 'stack' || w.max);
  if (mode === 'stack') { const f = focusedId(); w.el.classList.toggle('hidden-app', w.minimized || (f && f !== w.appId)); }
  else w.el.classList.toggle('hidden-app', w.minimized);
}

export function focus(appId) {
  const w = wins.get(appId);
  if (!w) return;
  w.z = ++zTop; w.el.style.zIndex = w.z;
  if (w.minimized) {
    w.minimized = false; notifyVis(w, true);
    if (mode === 'desktop' && !motionOff()) { applyMode(w); if (toDock(w)) { w.el.classList.add('restoring'); setTimeout(() => { w.el.classList.remove('restoring'); w.el.classList.add('calm'); }, 420); } }
  }
  for (const o of wins.values()) { o.el.classList.toggle('active', o === w); applyMode(o); }
  bus.emit('wm:change'); bus.emit('app:seen', appId); saveGeo();
}
function notifyVis(w, visible) { try { w.mod?.onVisibility?.(visible); } catch {} bus.emit('wm:visibility', { appId: w.appId, visible }); }

export async function open(appId, params = null) {
  const m = registry.get(appId);
  if (!m) return;
  let w = wins.get(appId);
  if (w) {
    focus(appId);
    if (params && w.mod?.onParams) w.mod.onParams(params);
    return w;
  }
  const el = document.createElement('section');
  el.className = 'win glass';
  el.dataset.app = appId;
  el.style.setProperty('--c', appColor(appId));
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', m.name);
  // macOS-style traffic lights on the left (close · minimise · zoom), icon + title centred
  el.innerHTML = `<header class="win-bar"><div class="win-ctl"><button data-w="close" class="cls" title="Cerrar" aria-label="Cerrar">${icon('x', 9)}</button><button data-w="min" class="mn" title="Minimizar" aria-label="Minimizar">${icon('minus', 9)}</button><button data-w="max" class="mx" title="Maximizar / restaurar" aria-label="Maximizar">${icon('resize', 8)}</button></div>
    <div class="win-name">${glyph(appId) ? `<span class="win-ico g${tileCls(appId)}" style="${tileStyle(appId, appColor(appId))}">${glyph(appId)}</span>` : `<span class="win-ico${tileCls(appId)}">${icon(m.icon, 13)}</span>`}<span class="win-title">${esc(m.name)}</span></div><div class="win-ctl-pad" aria-hidden="true"></div></header>
    <div class="win-body view" tabindex="-1"></div>${['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((d) => `<div class="rz rz-${d}" data-rz="${d}"></div>`).join('')}`;
  host.append(el);
  const body = el.querySelector('.win-body');
  w = { appId, el, body, mod: null, minimized: false, max: false, snap: null, z: ++zTop };
  wins.set(appId, w);
  const saved = geo().rects[appId];
  const r = saved ? { ...saved } : defaultRect(appId);
  place(el, r);
  if (saved?.max) w.max = true;
  if (lastPt && Date.now() - lastPt.t < 900 && mode === 'desktop' && !motionOff()) {
    const hb = host.getBoundingClientRect();
    el.style.transformOrigin = `${lastPt.x - hb.left - r.x}px ${lastPt.y - hb.top - r.y}px`;
    el.classList.add('zoomin');
    setTimeout(() => { el.classList.remove('zoomin'); el.classList.add('calm'); el.style.transformOrigin = ''; }, 520);
  }
  bus.emit('wm:launch', appId);
  wire(w);
  focus(appId);
  clampIntoView(w);
  if (!m.enabled) {
    body.innerHTML = `<div class="page">${empty(m.icon, `${m.name} está desactivado`, 'Sus datos se conservan. Puedes activarlo de nuevo.', `<button class="btn btn-primary" data-enable="${m.id}">Activar módulo</button>`)}</div>`;
    body.querySelector('[data-enable]').onclick = () => { registry.setEnabled(m.id, true); close(appId, true); open(appId, params); };
    return w;
  }
  const t = performance.now();
  const sk = setTimeout(() => { if (!w.mod) body.innerHTML = `<div class="page">${skeleton(6)}</div>`; }, 90);
  try {
    const [mod] = await Promise.all([registry.load(appId), store.load(m.kinds || [])]);
    clearTimeout(sk);
    if (!wins.has(appId)) return null; // closed while loading
    const mountEl = document.createElement('div');
    mountEl.className = 'view-inner'; mountEl.style.height = '100%';
    body.replaceChildren(mountEl);
    w.mod = mod;
    await mod.mount(mountEl, ctxFactory(appId, params || {}, (title) => { el.querySelector('.win-title').textContent = title || m.name; }));
    perfViews[appId] = Math.round(performance.now() - t);
  } catch (e) {
    clearTimeout(sk);
    console.error(e);
    body.innerHTML = `<div class="page">${empty('alert', 'No se pudo abrir esta aplicación', String(e.message || e.code || e), '<button class="btn" data-retry>Reintentar</button>')}</div>`;
    body.querySelector('[data-retry]').onclick = () => { close(appId, true); open(appId, params); };
  }
  saveGeo();
  return w;
}

export function close(appId, instant = false) {
  const w = wins.get(appId);
  if (!w) return;
  wins.delete(appId);
  if (popEl) closeTilePop();
  try { w.mod?.unmount?.(); } catch (e) { console.error(e); }
  const done = () => w.el.remove();
  if (instant || document.documentElement.dataset.motion === 'off') done();
  else { w.el.classList.add('closing'); setTimeout(done, 190); }
  const f = focusedId(); if (f) focus(f);
  bus.emit('wm:change'); saveGeo();
}
export function closeAll() { for (const id of [...wins.keys()]) close(id, true); }
export function minimize(appId) {
  const w = wins.get(appId);
  if (!w || w.minimized) return;
  const genie = mode === 'desktop' && !motionOff() && toDock(w);
  w.el.classList.add(genie ? 'genie' : 'minimizing');
  setTimeout(() => { w.el.classList.remove('genie'); w.el.classList.remove('minimizing'); w.minimized = true; applyMode(w); notifyVis(w, false); const f = focusedId(); if (f) focus(f); bus.emit('wm:change'); }, document.documentElement.dataset.motion === 'off' ? 0 : genie ? 380 : 180);
}
export function toggle(appId) {
  const w = wins.get(appId);
  if (!w) return open(appId);
  if (w.minimized || focusedId() !== appId) focus(appId); else minimize(appId);
}
export function toggleMax(appId) {
  const w = wins.get(appId);
  if (!w || mode === 'stack') return;
  morph(w, () => {
    if (w.snap) { w.snap = null; w.max = true; }
    else { w.max = !w.max; const rects = { ...geo().rects, [appId]: { ...(geo().rects[appId] || rectOf(w.el)), max: w.max } }; store.setMeta('windows', { rects }); }
    applyMode(w);
  });
  bus.emit('wm:change');
}
// side: max | left | right | tl | tr | bl | br
export function snap(appId, side) {
  const w = wins.get(appId);
  if (!w || mode === 'stack') return;
  if (side === 'max') { if (!w.max) toggleMax(appId); return; }
  if (!LAYOUTS[side]) return;
  morph(w, () => {
    if (!w.snap && !w.max) w.preSnap = rectOf(w.el);
    w.max = false; w.snap = side;
    place(w.el, layoutRect(side));
    applyMode(w); focus(appId);
  });
}
// back to the free-floating size it had before maximising/tiling
export function restore(appId) {
  const w = wins.get(appId);
  if (!w || mode === 'stack' || (!w.max && !w.snap)) return;
  morph(w, () => {
    if (w.snap) { place(w.el, w.preSnap || geo().rects[appId] || defaultRect(appId)); w.snap = null; w.preSnap = null; }
    if (w.max) { w.max = false; store.setMeta('windows', { rects: { ...geo().rects, [appId]: { ...(geo().rects[appId] || rectOf(w.el)), max: false } } }); }
    applyMode(w); clampIntoView(w);
  });
  bus.emit('wm:change'); saveGeo();
}
export const state = (appId) => { const w = wins.get(appId); return w ? { max: w.max, snap: w.snap } : null; };
export function split(a, b) { if (!wins.has(b)) open(b).then(() => { snap(a, 'left'); snap(b, 'right'); }); else { snap(a, 'left'); snap(b, 'right'); } }
export function home() { for (const w of wins.values()) if (!w.minimized) { w.minimized = true; applyMode(w); notifyVis(w, false); } bus.emit('wm:change'); }

// ---------- pointer interactions ----------
// In-app view transitions (3.10.1): animate the content ONLY right after a real tab/view switch
// (a click on a tab-like control), never on ordinary re-renders. The part below the tab bar (or
// the calendar body) fades and slides in; the header and the tabs themselves stay still.
const TAB_SEL = '.tabs button, [data-tab], [data-view], [data-tv]';
function wireViewTransitions(w) {
  const body = w.el.querySelector('.win-body'); if (!body) return;
  let at = 0;
  body.addEventListener('click', (e) => { const t = e.target.closest(TAB_SEL); if (t && !t.classList.contains('on') && !motionOff()) at = performance.now(); }, true);
  new MutationObserver(() => {
    if (!at || performance.now() - at > 700) return;
    at = 0;
    const tabs = body.querySelector('.tabs');
    const targets = [];
    if (tabs) for (let n = tabs.nextElementSibling; n && targets.length < 6; n = n.nextElementSibling) targets.push(n);
    else { const cb = body.querySelector('.cal-body'); if (cb) targets.push(cb); }
    targets.forEach((t, i) => t.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 280, delay: i * 30, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'backwards' }));
  }).observe(body, { childList: true, subtree: true });
}
function wire(w) {
  const { el } = w;
  wireViewTransitions(w);
  el.addEventListener('pointerdown', () => { if (focusedId() !== w.appId) focus(w.appId); }, true);
  el.querySelector('.win-ctl').addEventListener('click', (e) => {
    const b = e.target.closest('[data-w]'); if (!b) return;
    if (b.dataset.w === 'close') close(w.appId);
    if (b.dataset.w === 'min') mode === 'stack' ? home() : minimize(w.appId);
    if (b.dataset.w === 'max') toggleMax(w.appId);
  });
  const mx = el.querySelector('[data-w=max]');
  let tipT = 0;
  mx.addEventListener('pointerenter', (e) => { if (mode === 'desktop' && e.pointerType === 'mouse') { clearTimeout(tipT); tipT = setTimeout(() => tilePop(w, mx), 520); } });
  mx.addEventListener('pointerleave', () => clearTimeout(tipT));
  mx.addEventListener('pointerdown', () => clearTimeout(tipT));
  const bar = el.querySelector('.win-bar');
  bar.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) toggleMax(w.appId); });
  bar.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const others = [...wins.keys()].filter((k) => k !== w.appId);
    popMenu(bar, [
      { icon: 'columns', label: 'Ajustar a la izquierda', run: () => snap(w.appId, 'left') },
      { icon: 'columns', label: 'Ajustar a la derecha', run: () => snap(w.appId, 'right') },
      ...others.map((o) => ({ icon: 'sidebar', label: `Vista dividida con ${registry.get(o)?.name}`, run: () => split(w.appId, o) })),
      '-', { icon: 'minus', label: 'Minimizar', run: () => minimize(w.appId) }, { icon: 'x', label: 'Cerrar', run: () => close(w.appId) },
    ]);
  });
  // drag to move (transform while dragging, commit on release), snap to edges
  bar.addEventListener('pointerdown', (e) => {
    if (mode === 'stack' || e.button !== 0 || e.target.closest('button')) return;
    const start = { x: e.clientX, y: e.clientY };
    let r = rectOf(el), moved = false, ghost = null, target = null;
    const hostR = host.getBoundingClientRect();
    bar.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved) {
        moved = true; el.classList.add('dragging');
        if (w.max || w.snap) { // un-maximize under the cursor
          const pr = w.preSnap || geo().rects[w.appId] || defaultRect(w.appId);
          w.max = false; w.snap = null; w.preSnap = null; applyMode(w);
          const ratio = (start.x - hostR.left - r.x) / Math.max(1, r.w);
          r = { ...pr, x: start.x - hostR.left - pr.w * ratio, y: 0 };
          place(el, r);
        }
      }
      el.style.transform = `translate3d(${dx}px,${dy}px,0)`;
      const px = ev.clientX - hostR.left, py = ev.clientY - hostR.top;
      const { W, H } = area();
      // edges tile to halves, corners to quarters, the top edge fills the screen
      const E = 10, C = Math.min(90, H / 5), atL = px < E, atR = px > W - E, atT = py < 8;
      target = atL ? (py < C ? 'tl' : py > H - C ? 'bl' : 'left') : atR ? (py < C ? 'tr' : py > H - C ? 'br' : 'right') : atT ? (px < C ? 'tl' : px > W - C ? 'tr' : 'max') : null;
      if (target && !ghost) { // the preview grows out of the window itself
        ghost = document.createElement('div'); ghost.className = 'snap-ghost';
        const cur = { x: r.x + dx, y: r.y + dy, w: r.w, h: r.h };
        Object.assign(ghost.style, { left: cur.x + 'px', top: cur.y + 'px', width: cur.w + 'px', height: cur.h + 'px', opacity: '0' });
        host.append(ghost); void ghost.offsetWidth; ghost.style.opacity = '';
      }
      if (!target && ghost) { const g = ghost; g.classList.add('out'); setTimeout(() => g.remove(), 180); ghost = null; }
      if (ghost) { const g = layoutRect(target, 6); Object.assign(ghost.style, { left: g.x + 'px', top: g.y + 'px', width: g.w + 'px', height: g.h + 'px' }); }
    };
    const up = (ev) => {
      bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up);
      el.classList.remove('dragging');
      if (ghost) { const g = ghost; g.classList.add('out'); setTimeout(() => g.remove(), 180); ghost = null; }
      if (!moved) return;
      const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
      const { H } = area();
      place(el, { ...r, x: r.x + dx, y: Math.min(Math.max(0, r.y + dy), H - 44) });
      if (target) snap(w.appId, target);
      saveGeo();
    };
    bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
  });
  // resize from 8 handles (rAF-throttled)
  el.querySelectorAll('[data-rz]').forEach((h) => h.addEventListener('pointerdown', (e) => {
    if (mode === 'stack') return;
    e.preventDefault(); e.stopPropagation();
    const d = h.dataset.rz; const s = { x: e.clientX, y: e.clientY }; const r0 = rectOf(el);
    let raf = 0, last = e;
    h.setPointerCapture(e.pointerId);
    el.classList.add('resizing');
    const apply = () => {
      raf = 0;
      const dx = last.clientX - s.x, dy = last.clientY - s.y;
      const r = { ...r0 };
      if (d.includes('e')) r.w = Math.max(320, r0.w + dx);
      if (d.includes('s')) r.h = Math.max(220, r0.h + dy);
      if (d.includes('w')) { r.w = Math.max(320, r0.w - dx); r.x = r0.x + (r0.w - r.w); }
      if (d.includes('n')) { r.h = Math.max(220, r0.h - dy); r.y = Math.max(0, r0.y + (r0.h - r.h)); }
      place(el, r);
    };
    const mv = (ev) => { last = ev; raf ||= requestAnimationFrame(apply); };
    const up = () => { h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); el.classList.remove('resizing'); w.snap = null; saveGeo(); bus.emit('wm:resize', w.appId); };
    h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up);
  }));
}

let popEl = null;
function closeTilePop() { if (!popEl) return; const p = popEl; popEl = null; p.classList.add('out'); setTimeout(() => p.remove(), 140); }
function tilePop(w, anchor) {
  closeTilePop();
  if (!wins.has(w.appId) || w.minimized) return;
  const opt = (side, label) => `<button class="tp-o" data-side="${side}" aria-label="${label}" title="${label}"><i class="tp-m tp-${side}"></i></button>`;
  const p = document.createElement('div');
  p.className = 'tile-pop'; p.setAttribute('role', 'menu');
  p.innerHTML = `<div class="tp-h">Mover y redimensionar</div>
    <div class="tp-row">${opt('left', 'Mitad izquierda')}${opt('right', 'Mitad derecha')}${opt('max', 'Llenar la pantalla')}</div>
    <div class="tp-row">${opt('tl', 'Arriba a la izquierda')}${opt('tr', 'Arriba a la derecha')}${opt('bl', 'Abajo a la izquierda')}${opt('br', 'Abajo a la derecha')}</div>
    ${w.max || w.snap ? '<button class="tp-back" data-side="restore">Volver al tamaño anterior</button>' : ''}`;
  document.body.append(p);
  const r = anchor.getBoundingClientRect();
  p.style.left = Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, r.left - 10)) + 'px';
  p.style.top = r.bottom + 10 + 'px';
  popEl = p;
  let leaveT = 0;
  const stay = () => clearTimeout(leaveT), go = () => { clearTimeout(leaveT); leaveT = setTimeout(() => { if (popEl === p) closeTilePop(); }, 260); };
  p.addEventListener('pointerenter', stay); p.addEventListener('pointerleave', go);
  anchor.addEventListener('pointerenter', stay); anchor.addEventListener('pointerleave', go);
  p.addEventListener('click', (e) => {
    const b = e.target.closest('[data-side]'); if (!b) return;
    closeTilePop();
    const side = b.dataset.side;
    if (side === 'restore') restore(w.appId); else snap(w.appId, side);
  });
  const off = (e) => { if (popEl !== p) { removeEventListener('pointerdown', off, true); removeEventListener('keydown', off, true); return; } if (e.type === 'keydown' ? e.key === 'Escape' : !p.contains(e.target)) closeTilePop(); };
  addEventListener('pointerdown', off, true); addEventListener('keydown', off, true);
}

export function restoreSession(limit = 4) {
  const g = geo();
  const ids = (g.open || []).filter((id) => registry.get(id)?.enabled).slice(-limit);
  return ids.reduce((p, id) => p.then(() => open(id)), Promise.resolve()).then(() => { if (g.focused && wins.has(g.focused)) focus(g.focused); });
}
