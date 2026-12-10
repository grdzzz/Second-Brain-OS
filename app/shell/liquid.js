// Liquid Glass pointer glint (3.8.0): a soft specular light that follows the mouse over the
// hovered control (buttons, chips, week days, widget cards…), plus a brighter edge where the
// light meets the rim. ONE fixed overlay element is placed over the hovered control: no per-element
// pseudo layers, no blur, one rAF write per frame. Mouse + desktop only; off in perf / motion off.
const SEL = '.btn:not(:disabled), .chat-chip, .wk-day, .quick-btn, .wg, .tray-b, .icon-btn, .seg button, .tabs button, .omni-box, .cc-tile';
let light, cur = null, raf = 0, px = 0, py = 0, paused = false;
/** Hold the glint while something big animates (e.g. the widgets morph). */
export function pauseGlint(on) { paused = !!on; if (on && cur) cut(); }
const off = () => { const d = document.documentElement.dataset; return d.fx === 'perf' || d.motion === 'off' || d.wm !== 'desktop'; };
function hide() { cur = null; light?.classList.remove('on'); }
// instant hide (no fade): the control under the light was removed, re-rendered or moved
function cut() { if (!light) return; light.classList.add('cut'); hide(); requestAnimationFrame(() => requestAnimationFrame(() => light.classList.remove('cut'))); }
// after a click the hovered control often disappears (closes a panel, re-renders a list, opens a
// window on top): re-check a few times that the light still sits on the control under the pointer
function recheck() {
  if (!cur) return;
  const t = document.elementFromPoint(px, py)?.closest?.(SEL) || null;
  if (!cur.isConnected || t !== cur) { cut(); if (t && !off()) { cur = t; light.style.borderRadius = getComputedStyle(t).borderRadius; light.classList.add('on'); raf ||= requestAnimationFrame(frame); } }
  else raf ||= requestAnimationFrame(frame);
}
function frame() {
  raf = 0;
  if (!cur || !cur.isConnected) return cut();
  const r = cur.getBoundingClientRect(); // follows hover lifts/scales of the control itself
  light.style.width = r.width + 'px'; light.style.height = r.height + 'px';
  light.style.transform = `translate(${r.left}px,${r.top}px)`;
  light.style.setProperty('--lx', (px - r.left).toFixed(1) + 'px');
  light.style.setProperty('--ly', (py - r.top).toFixed(1) + 'px');
}
function onMove(e) {
  if (e.pointerType !== 'mouse' || off() || paused) { if (cur) hide(); return; }
  const t = e.target?.closest?.(SEL) || null;
  if (t !== cur) {
    cur = t;
    if (!t) return hide();
    light.style.borderRadius = getComputedStyle(t).borderRadius;
    light.classList.add('on');
  }
  px = e.clientX; py = e.clientY;
  raf ||= requestAnimationFrame(frame);
}
export function initLiquid() {
  if (light) return;
  light = Object.assign(document.createElement('div'), { className: 'lg-light' });
  light.setAttribute('aria-hidden', 'true');
  document.body.append(light);
  addEventListener('pointermove', onMove, { passive: true });
  addEventListener('scroll', hide, { capture: true, passive: true });
  addEventListener('blur', hide);
  addEventListener('click', () => { for (const ms of [0, 90, 220, 420]) setTimeout(recheck, ms); }, true);
  addEventListener('keydown', () => setTimeout(recheck, 60), true);
  document.documentElement.addEventListener('mouseleave', hide);
}
