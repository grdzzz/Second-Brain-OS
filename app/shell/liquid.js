// Liquid Glass pointer glint (3.8.0): a soft specular light that follows the mouse over the
// hovered control (buttons, chips, week days, widget cards…), plus a brighter edge where the
// light meets the rim. ONE fixed overlay element is placed over the hovered control: no per-element
// pseudo layers, no blur, one rAF write per frame. Mouse + desktop only; off in perf / motion off.
const SEL = '.btn:not(:disabled), .chat-chip, .wk-day, .quick-btn, .wg, .tray-b, .icon-btn, .seg button, .tabs button, .omni-box, .cc-tile';
let light, cur = null, raf = 0, px = 0, py = 0;
const off = () => { const d = document.documentElement.dataset; return d.fx === 'perf' || d.motion === 'off' || d.wm !== 'desktop'; };
function hide() { cur = null; light?.classList.remove('on'); }
function frame() {
  raf = 0;
  if (!cur || !cur.isConnected) return hide();
  const r = cur.getBoundingClientRect(); // follows hover lifts/scales of the control itself
  light.style.width = r.width + 'px'; light.style.height = r.height + 'px';
  light.style.transform = `translate(${r.left}px,${r.top}px)`;
  light.style.setProperty('--lx', (px - r.left).toFixed(1) + 'px');
  light.style.setProperty('--ly', (py - r.top).toFixed(1) + 'px');
}
function onMove(e) {
  if (e.pointerType !== 'mouse' || off()) { if (cur) hide(); return; }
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
  document.documentElement.addEventListener('mouseleave', hide);
}
