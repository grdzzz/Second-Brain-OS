// Desktop: icons + folders (left), operations center (clock, universal search,
// specialized chats, week strip, quick actions) and widget column (right).
// Layout, folders, names, colors, hidden items and widgets persist in meta.
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon, ICON_NAMES } from '../core/icons.js';
import { on, popMenu, promptDialog, toast, confirmDialog, modal, fieldHtml, readFields } from '../core/ui.js';
import { esc, bus, uid, startOfDay, DAY, dayKey, fmtTime, debounce, cap } from '../core/util.js';
import { prefs, appearance, setAppearance } from '../core/prefs.js';
import * as cal from '../core/calendar.js';
import * as notify from '../core/notify.js';
import { SPECIALISTS, defaultDesktop, appColor, badgeFor, markSeen, tileCls } from './apps.js';
import { appTile, glyph, tileStyle, itemKey, claudeMark } from './appicons.js';
import { pauseGlint } from './liquid.js';
import { OS_WIDGETS, DEFAULT_OS_WIDGETS, usableWidget } from '../widgets.js';
import * as omni from './omnibox.js';
import * as wm from './wm.js';

let root, showHidden = false, editWidgets = false;
const D = () => store.meta('desktop', { items: null, known: [], quick: null, hiddenChats: [] });
const setD = (p) => { store.setMeta('desktop', p); };
export const QUICK = [
  { id: 'event', icon: 'calendar', label: 'Nuevo evento', run: () => wm.open('calendar', { create: { start: nextHour(), end: nextHour() + 3600000 } }) },
  { id: 'summary', icon: 'feather', label: 'Nueva chuleta', run: () => wm.open('summarizer', { action: 'new', mode: 'chuleta' }), app: 'summarizer' },
  { id: 'note', icon: 'note', label: 'Nueva nota', run: () => wm.open('notes', { action: 'new' }), app: 'notes' },
  { id: 'task', icon: 'check2', label: 'Nueva tarea', run: () => wm.open('planner', { action: 'newTask' }), app: 'planner' },
  { id: 'school', icon: 'graduation', label: 'Nota o deberes', run: () => wm.open('school'), app: 'school' },
  { id: 'upload', icon: 'upload', label: 'Subir apuntes', run: () => wm.open('library', { action: 'upload' }), app: 'library' },
  { id: 'pomodoro', icon: 'timer', label: 'Pomodoro', run: () => wm.open('focus', { action: 'start' }), app: 'focus' },
  { id: 'cards', icon: 'cards', label: 'Repasar', run: () => wm.open('flashcards', { action: 'review' }), app: 'flashcards' },
  { id: 'money', icon: 'wallet', label: 'Apuntar gasto', run: () => wm.open('finance', { action: 'new' }), app: 'finance' },
];
const nextHour = () => { const d = new Date(); d.setMinutes(0, 0, 0); return d.getTime() + 3600000; };

// ---------- model ----------
function items() {
  const d = D();
  let list = d.items ? structuredClone(d.items) : defaultDesktop();
  // append apps added in future versions (never forces a layout on the user)
  const referenced = new Set();
  const walk = (arr) => arr.forEach((x) => { if (x.app) referenced.add(x.app); if (x.items) walk(x.items); });
  walk(list);
  const known = new Set(d.known || []);
  const fresh = registry.all().filter((m) => m.enabled && !referenced.has(m.id) && !known.has(m.id) && !['dashboard'].includes(m.id));
  if (fresh.length && d.items) { list = [...list, ...fresh.map((m) => ({ id: 'i_' + m.id, type: 'app', app: m.id }))]; }
  if (!d.items || fresh.length) setD({ items: list, known: [...new Set([...known, ...registry.all().map((m) => m.id)])] });
  return list;
}
const save = (list) => setD({ items: list });
function find(list, id) {
  for (const x of list) { if (x.id === id) return { item: x, parent: null }; if (x.items) { const c = x.items.find((y) => y.id === id); if (c) return { item: c, parent: x }; } }
  return null;
}
const nameOf = (x) => x.name || registry.get(x.app)?.name || 'Elemento';
const iconOf = (x) => x.icon || registry.get(x.app)?.icon || 'file';
const colorOf = (x) => x.color || (x.app ? appColor(x.app) : '#8ea2ff');
const keyOf = (x) => itemKey(x, x.params?.profile ? SPECIALISTS.find((s) => s.id === x.params.profile)?.icon : null);
const mini = (it) => { const k = keyOf(it), c = colorOf(it); return k ? `<b class="g${it.type === 'app' ? tileCls(it.app) : ''}" style="${tileStyle(k, c)}--ic:${esc(c)}">${glyph(k)}</b>` : `<b class="${it.type === 'app' ? tileCls(it.app) : ''}" style="--ic:${esc(c)}">${icon(iconOf(it), 10)}</b>`; };

export function openItem(x) {
  if (x.type === 'folder') return openFolder(x.id);
  if (x.type === 'action' && x.action === 'notifications') return import('./panels.js').then((p) => p.toggleNotifications());
  if (x.type === 'url' && /^https:\/\//.test(x.url)) { const a = Object.assign(document.createElement('a'), { href: x.url, target: '_blank', rel: 'noopener noreferrer' }); a.click(); return; }
  if (x.app) wm.open(x.app, x.params ? { ...x.params, ...(x.params.profile ? { action: 'new' } : {}) } : null);
}

// ---------- rendering ----------
function tile(x, unread) {
  const b = badgeFor(x, unread);
  const badge = b ? `<span class="badge-n">${b > 99 ? '99+' : b}</span>` : '';
  if (x.type === 'folder') {
    const n = (x.items || []).length;
    return `<button class="d-ico ${x.hidden ? 'is-hidden' : ''}" data-item="${esc(x.id)}" draggable="true" title="${esc(x.name)} (${n})" style="${x.hidden ? 'opacity:.45' : ''}"><div class="folder-tile" style="--c:${esc(x.color || '#8ea2ff')}"><i>${(x.items || []).slice(0, 4).map(mini).join('')}${'<b class="e"></b>'.repeat(Math.max(0, 4 - n))}</i>${badge}</div><span>${esc(x.name)}</span></button>`;
  }
  return `<button class="d-ico" data-item="${esc(x.id)}" draggable="true" title="${esc(nameOf(x))}" style="${x.hidden ? 'opacity:.45' : ''}">${appTile(keyOf(x), { color: colorOf(x), fallback: icon(iconOf(x), 22), cls: x.type === 'app' ? tileCls(x.app).trim() : '', extra: badge })}<span>${esc(nameOf(x))}</span></button>`;
}
function renderIcons() {
  const box = root.querySelector('#d-icons');
  if (!box) return;
  const a = appearance();
  box.hidden = !a.show.icons;
  const unread = notify.unread();
  box.innerHTML = items().filter((x) => showHidden || !x.hidden).filter((x) => x.type !== 'app' || registry.get(x.app)?.enabled !== false || showHidden).map((x) => tile(x, unread)).join('');
}

const greet = () => { const h = new Date().getHours(); return h < 6 ? 'buenas noches' : h < 13 ? 'buenos días' : h < 21 ? 'buenas tardes' : 'buenas noches'; };
export function clockText(t = new Date()) {
  const a = appearance();
  const opts = { hour: '2-digit', minute: '2-digit', hour12: !!a.hour12 };
  if (a.showSeconds) opts.second = '2-digit';
  return t.toLocaleTimeString('es-ES', opts);
}
export function dateText(t = new Date(), style = appearance().dateStyle) {
  return cap(t.toLocaleDateString('es-ES', style === 'short' ? { weekday: 'short', day: 'numeric', month: 'short' } : { weekday: 'long', day: 'numeric', month: 'long' }));
}
function renderClock() {
  const c = root.querySelector('#clk'); const d = root.querySelector('#clk-date');
  if (!c) return;
  const now = new Date();
  c.textContent = clockText(now);
  const name = prefs().name;
  d.innerHTML = `<b>${esc(dateText(now))}</b> · ${greet()}${name ? ', ' + esc(name) : ''}`;
  const ms = root.querySelector('#mob-time'); if (ms) ms.textContent = now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: !!appearance().hour12 });
}

function renderWeek() {
  const box = root.querySelector('#d-week');
  if (!box) return;
  box.hidden = !appearance().show.week;
  const t0 = startOfDay();
  const evs = cal.events(t0, t0 + 7 * DAY);
  box.innerHTML = Array.from({ length: 7 }, (_, i) => {
    const d = t0 + i * DAY;
    const day = evs.filter((e) => e.start < d + DAY && e.end > d);
    // only what matters gets a label (exam > delivery); everything else is just a coloured dot
    const pri = day.find((e) => e.type === 'examen' && !/^[✅✔]/u.test(e.title)) || day.find((e) => e.type === 'entrega' && !/^[✅✔]/u.test(e.title));
    const colors = [...new Set(day.map((e) => e.color))].slice(0, 4);
    const dt = new Date(d);
    return `<button class="wk-day ${i === 0 ? 'today' : ''} ${pri?.type === 'examen' ? 'is-exam' : pri ? 'is-due' : ''}" data-day="${d}" title="${esc(day.map((e) => e.title).join('\n'))}"><span class="wd">${i === 0 ? 'Hoy' : dt.toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', '')}</span><span class="dn">${dt.getDate()}</span><span class="dots">${colors.map((c) => `<i style="background:${esc(c)}"></i>`).join('')}</span>${pri ? `<span class="ev1">${pri.type === 'examen' ? 'Examen' : 'Entrega'}</span>` : ''}</button>`;
  }).join('');
}
function renderQuick() {
  const box = root.querySelector('#d-quick');
  if (!box) return;
  box.hidden = !appearance().show.quick;
  const ids = D().quick || ['event', 'summary', 'note', 'task', 'school', 'pomodoro'];
  box.innerHTML = ids.map((id) => QUICK.find((q) => q.id === id)).filter((q) => q && (!q.app || registry.enabled(q.app))).map((q) => `<button class="quick-btn" data-quick="${q.id}" style="--c:${appColor(q.app || 'calendar')}"><i class="qb-ic">${icon(q.icon, 13)}</i>${esc(q.label)}</button>`).join('') + `<button class="quick-btn" data-quick-edit title="Personalizar accesos rápidos">${icon('settings', 14)}</button>`;
}
function renderChats() {
  const box = root.querySelector('#d-chats');
  if (!box) return;
  const show = appearance().show.chats && registry.enabled('chat');
  box.hidden = !show;
  if (!show) return;
  const hidden = new Set(D().hiddenChats || []);
  box.querySelector('.chat-chips').innerHTML = SPECIALISTS.filter((s) => !hidden.has(s.id)).map((s) => `<button class="chat-chip" data-chat="${s.id}" style="--c:${s.color}"><i class="cc-ic">${icon(s.icon, 13)}</i><span>${esc(s.name)}</span></button>`).join('');
}

// widgets: each rendered and refreshed independently
// icon + tint per widget (shown in the widget's title row, iOS-style)
const WG_LOOK = { rings: ['target', '#ff2d6f'], next: ['clock', '#5ac8fa'], exam: ['graduation', '#f05d6c'], grades: ['chart', '#34c77b'], routine: ['sun', '#f59e0b'], today: ['calendar', '#fb7a45'], urgent: ['alert', '#f05d6c'], due: ['upload', '#e8b04b'], projects: ['briefcase', '#a78bfa'], notifs: ['bell', '#f472b6'], finance: ['wallet', '#34d399'], quicknote: ['note', '#facc15'], recent: ['history', '#8ea2ff'], focus: ['timer', '#f05d6c'] };
function decorateWidget(id, el) {
  const t = el.querySelector('.wg-t > span:first-child');
  const [ic, c] = WG_LOOK[id] || ['grid', '#8ea2ff'];
  el.closest('.wg')?.style.setProperty('--wc', c);
  if (t && !t.querySelector('.wg-ic')) t.insertAdjacentHTML('afterbegin', `<i class="wg-ic">${icon(ic, 11)}</i>`);
}
// phone carousel: dots under the widget row follow the scroll position
function wireWidgetDots(box) {
  const list = box.querySelector('.wg-list'); const dots = box.querySelector('.wg-dots');
  if (!list || !dots) return;
  const n = list.querySelectorAll('.wg').length;
  dots.innerHTML = n > 1 ? Array.from({ length: n }, (_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('') : '';
  if (list.__dotsWired) return; list.__dotsWired = true;
  let raf = 0;
  list.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
    const cards = list.querySelectorAll('.wg'); if (!cards.length) return;
    const w = cards[0].getBoundingClientRect().width + 10; const i = Math.min(cards.length - 1, Math.round(list.scrollLeft / w));
    box.querySelectorAll('.wg-dots i').forEach((d, k) => d.classList.toggle('on', k === i));
  }); }, { passive: true });
}
// ---- fit the desktop to the screen on PC (3.9.1): no page scroll ----
// Widgets: grouped into pages that fit the panel height (Apple «Smart Stack»): wheel or dots flip
// pages with a vertical slide. Centre column: if it is taller than the screen, its blocks are
// zoomed down together (never below 60 %) instead of scrolling.
let wgPage = 0, pagT = 0, fitT = 0;
const wide = () => innerWidth >= 1024;
function schedulePaginate() { cancelAnimationFrame(pagT); pagT = requestAnimationFrame(() => { if (!running) paginateWidgets(); }); }
function paginateWidgets(dir = 0, force = false) {
  if (running && !force) return;
  const box = root?.querySelector('#d-widgets');
  if (!box || box.classList.contains('collapsed')) return;
  const list = box.querySelector('.wg-list'); if (!list) return;
  const cards = [...list.querySelectorAll('.wg')];
  let pager = box.querySelector('.wg-pages');
  cards.forEach((c) => { c.style.display = ''; });
  list.classList.remove('paged');
  if (!wide() || editWidgets || list.scrollHeight <= list.clientHeight + 1) { pager?.remove(); return; }
  if (!pager) { pager = document.createElement('div'); pager.className = 'wg-pages'; list.after(pager); }
  list.classList.add('paged');
  const avail = list.clientHeight, gap = parseFloat(getComputedStyle(list).rowGap) || 10;
  const pages = []; let curP = [], h = 0;
  for (const c of cards) { const ch = c.offsetHeight; if (curP.length && h + gap + ch > avail) { pages.push(curP); curP = []; h = 0; } h += (curP.length ? gap : 0) + ch; curP.push(c); }
  if (curP.length) pages.push(curP);
  wgPage = Math.max(0, Math.min(pages.length - 1, wgPage));
  cards.forEach((c) => { c.style.display = pages[wgPage].includes(c) ? '' : 'none'; });
  pager.innerHTML = pages.length > 1 ? pages.map((_, i) => `<button class="${i === wgPage ? 'on' : ''}" data-wgp="${i}" aria-label="Página ${i + 1} de ${pages.length}"></button>`).join('') : '';
  if (dir && !stillMotion()) pages[wgPage].forEach((c, i) => c.animate([{ opacity: 0, transform: `translateY(${dir * 22}px) scale(.98)` }, { opacity: 1, transform: 'none' }], { duration: 380, delay: i * 35, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'backwards' }));
  if (!list.__pg) {
    list.__pg = true; let lock = 0;
    list.addEventListener('wheel', (e) => {
      if (!list.classList.contains('paged') || Math.abs(e.deltaY) < 4) return;
      e.preventDefault();
      if (Date.now() < lock) return; lock = Date.now() + 520;
      const n = box.querySelectorAll('.wg-pages button').length; const d = e.deltaY > 0 ? 1 : -1;
      if (wgPage + d < 0 || wgPage + d >= n) return;
      wgPage += d; paginateWidgets(d);
    }, { passive: false });
  }
}
function fitCenter() {
  const c = root?.querySelector('.desk-center'); if (!c) return;
  const kids = [...c.children];
  kids.forEach((k) => { k.style.zoom = ''; });
  if (!wide()) return;
  const cs = getComputedStyle(c), pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  for (let i = 0, z = 1; i < 3; i++) {
    const need = c.scrollHeight - pad, have = c.clientHeight - pad;
    if (need <= have + 1) break;
    z = Math.max(0.6, z * (have / need));
    kids.forEach((k) => { k.style.zoom = z.toFixed(3); });
    if (z <= 0.6) break;
  }
}
const scheduleFit = () => { clearTimeout(fitT); fitT = setTimeout(() => { if (running) return scheduleFit(); fitCenter(); schedulePaginate(); }, 60); };
const W = () => store.meta('osWidgets', { order: DEFAULT_OS_WIDGETS, hidden: {}, collapsed: false });
async function renderWidget(id) {
  const el = root.querySelector(`[data-wg="${id}"] .wg-c`);
  const w = OS_WIDGETS.find((x) => x.id === id);
  if (!el || !w) return;
  try { await store.load(w.deps.filter((d) => store.kinds.has(d))); el.innerHTML = await w.render(); decorateWidget(id, el); w.wire?.(el); schedulePaginate(); } catch (e) { console.warn('widget', id, e); el.innerHTML = '<div class="wg-sub">No disponible ahora mismo.</div>'; }
}
// Pill ⇄ panel morph (3.10.0). Folding/unfolding NEVER re-renders the desktop: only the panel's
// content and the #desk classes change. The panel itself then animates its REAL geometry
// (left/top/width/height, so its shadow travels with it) from the old rectangle to the new one,
// while its new content is laid out at the final size and revealed from the anchored corner, and
// a snapshot of the old content fades out on top. One timeline, one curve (Apple's «fluid»), and
// a click during the morph reverses it from where it is. While it runs nothing else may react:
// pointer glint paused, tooltips hidden, hovers off, pagination/fit observers on hold.
const EASE_FLUID = 'cubic-bezier(.32,.72,0,1)';
const stillMotion = () => document.documentElement.dataset.motion === 'off' || document.documentElement.dataset.fx === 'perf' || matchMedia('(prefers-reduced-motion: reduce)').matches;
let running = null; // { anims, toCollapsed, finish }
export const widgetsMorphing = () => !!running;
function snapshot(box) {
  const g = document.createElement('div'); g.className = 'wg-ghost'; g.setAttribute('aria-hidden', 'true');
  const r = box.getBoundingClientRect(), cs = getComputedStyle(box);
  Object.assign(g.style, { width: r.width + 'px', height: r.height + 'px', padding: cs.padding, gap: cs.rowGap });
  for (const c of box.children) if (!c.classList.contains('wg-ghost')) g.append(c.cloneNode(true));
  g.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
  return g;
}
function setCollapsedPref(v) { store.setMeta('appearance', { widgetsCollapsed: v }); } // silent: no 'appearance' event → no re-render
function morphWidgets(toCollapsed) {
  const box = root?.querySelector('#d-widgets'); const desk = root?.querySelector('#desk');
  if (!box || !desk) return;
  if (running) { // interrupted: play the running morph backwards from where it is
    running.toCollapsed = !running.toCollapsed; setCollapsedPref(running.toCollapsed);
    running.anims.forEach((a) => a.reverse());
    return;
  }
  const html = document.documentElement;
  if (stillMotion() || !wide()) { setCollapsedPref(toCollapsed); renderWidgets(); fitCenter(); schedulePaginate(); return; }
  const A = box.getBoundingClientRect(); const rA = getComputedStyle(box).borderTopLeftRadius;
  const ghost = snapshot(box);
  setCollapsedPref(toCollapsed);
  html.classList.add('wg-morphing'); pauseGlint(true); document.querySelectorAll('.tip').forEach((t) => t.remove());
  renderWidgets(true);
  if (!toCollapsed) paginateWidgets(0, true);
  fitCenter();
  const B = box.getBoundingClientRect(); const rB = getComputedStyle(box).borderTopLeftRadius;
  const D = desk.getBoundingClientRect();
  const lead = [...box.children]; // the NEW content, laid out at its final size
  box.style.setProperty('--mw', B.width + 'px'); box.style.setProperty('--mh', B.height + 'px');
  lead.forEach((c) => { c.style.width = c.offsetWidth + 'px'; c.style.height = c.offsetHeight + 'px'; });
  box.classList.add('morphing'); box.append(ghost);
  const geo = (r, rad) => ({ left: r.left - D.left + 'px', top: r.top - D.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: rad });
  const open = !toCollapsed, dur = open ? 560 : 420;
  const anims = [box.animate([geo(A, rA), geo(B, rB)], { duration: dur, easing: EASE_FLUID, fill: 'both' })];
  anims.push(ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur * (open ? 0.35 : 0.55), easing: 'ease-out', fill: 'both' }));
  lead.forEach((c, i) => anims.push(c.animate([{ opacity: 0, transform: `translateY(${open ? -6 : 0}px) scale(${open ? 0.98 : 0.96})` }, { opacity: 1, transform: 'none' }], { duration: dur * (open ? 0.7 : 0.5), delay: open ? 90 + i * 30 : dur * 0.45, easing: EASE_FLUID, fill: 'both' })));
  running = { anims, toCollapsed };
  anims[0].onfinish = () => {
    const end = running; running = null;
    anims.forEach((a) => a.cancel());
    ghost.remove(); lead.forEach((c) => { c.style.width = ''; c.style.height = ''; });
    box.classList.remove('morphing'); box.style.removeProperty('--mw'); box.style.removeProperty('--mh');
    // reversed half-way? then the DOM still shows the other state: settle it without animating
    if (box.classList.contains('collapsed') !== end.toCollapsed) renderWidgets(true);
    html.classList.remove('wg-morphing'); pauseGlint(false);
    fitCenter(); if (!end.toCollapsed) paginateWidgets();
  };
}
function openFromPill() { wgPage = 0; morphWidgets(false); }
function renderWidgets(quiet = false) {
  const box = root.querySelector('#d-widgets');
  if (!box) return;
  const s = W();
  const a = appearance();
  const collapsed = !!(a.widgetsCollapsed ?? s.collapsed);
  box.classList.toggle('collapsed', collapsed);
  const desk = root.querySelector('#desk');
  desk.classList.toggle('wl', a.widgetsSide === 'left');
  desk.classList.toggle('wcol', collapsed);
  desk.classList.toggle('noicons', !a.show.icons);
  if (collapsed) { // folded: one clear button to bring the panel back (nothing else to hit)
    // folded: a glass pill with a live mini-grid (ring colours) that fans out on hover
    const n = (s.order?.length ? s.order : DEFAULT_OS_WIDGETS).map((id) => OS_WIDGETS.find((w) => w.id === id)).filter((w) => w && usableWidget(w) && !s.hidden[w.id]).length;
    box.classList.remove('quiet');
    box.querySelector('.wg-head').innerHTML = `<button class="wg-expand" data-wgact="collapse" title="Mostrar widgets" aria-expanded="false"><span class="wgx-t">Widgets<small>${n} activo${n === 1 ? '' : 's'}</small></span><span class="wgx-ch">${icon(a.widgetsSide === 'left' ? 'right' : 'left', 14)}</span></button>`;
    box.querySelector('.wg-list').innerHTML = '';
    box.querySelector('.wg-pages')?.remove();
    return;
  }
  const fresh = OS_WIDGETS.map((w) => w.id).filter((id) => !(s.order || []).includes(id) && DEFAULT_OS_WIDGETS.includes(id));
  const order = [...new Set([...fresh.filter((id) => id === 'rings' || id === 'routine'), ...(s.order || []), ...fresh])]; // new Anillos / Rutina go first
  const list = order.map((id) => OS_WIDGETS.find((w) => w.id === id)).filter((w) => w && usableWidget(w) && (editWidgets || !s.hidden[w.id]));
  box.querySelector('.wg-head').innerHTML = `<span>Widgets</span>${editWidgets ? `<button class="icon-btn" data-wgact="add" title="Añadir widget">${icon('plus', 15)}</button>` : ''}<button class="icon-btn" data-wgact="edit" title="${editWidgets ? 'Listo' : 'Personalizar widgets'}">${icon(editWidgets ? 'check' : 'sliders', 15)}</button><button class="icon-btn" data-wgact="collapse" title="Plegar panel" aria-expanded="true">${icon(a.widgetsSide === 'left' ? 'left' : 'right', 15)}</button>`;
  box.querySelector('.wg-list').innerHTML = list.map((w) => `<section class="wg glass-card" data-wg="${w.id}" style="--i:${list.indexOf(w)};${s.hidden[w.id] ? 'opacity:.45' : ''}">${editWidgets ? `<div class="wg-edit" style="justify-content:flex-end;margin:-4px -4px 4px"><button class="icon-btn" data-wgmv="-1" title="Subir">${icon('up', 14)}</button><button class="icon-btn" data-wgmv="1" title="Bajar">${icon('down', 14)}</button><button class="icon-btn" data-wghide title="${s.hidden[w.id] ? 'Mostrar' : 'Ocultar'}">${icon(s.hidden[w.id] ? 'eye' : 'eyeoff', 14)}</button></div>` : ''}<div class="wg-c"><div class="skel"></div></div></section>`).join('') || '<div class="wg-sub" style="padding:6px">Sin widgets. Pulsa ⚙ para añadir.</div>';
  box.classList.toggle('quiet', quiet); // morph-driven render: no CSS entry animation on the cards
  if (!box.querySelector('.wg-dots')) box.querySelector('.wg-list').insertAdjacentHTML('afterend', '<div class="wg-dots" aria-hidden="true"></div>');
  wireWidgetDots(box);
  for (const w of list) renderWidget(w.id);
  schedulePaginate();
}

export function render(container) {
  root = container;
  const a = appearance();
  root.innerHTML = `<div class="os-wall"></div>
  <div class="desk" id="desk">
    <div class="mob-status"><span id="mob-time"></span><span style="display:flex;gap:2px"><button class="tray-b" data-sys="notifs" aria-label="Notificaciones">${icon('bell', 17)}<span id="mob-bell"></span></button><button class="tray-b" data-sys="cc" aria-label="Centro de control">${icon('sliders', 17)}</button></span></div>
    <nav class="desk-icons" id="d-icons" aria-label="Aplicaciones y carpetas"></nav>
    <div class="desk-center">
      <div class="clock" id="clk" ${a.show.clock ? '' : 'hidden'}></div><div class="clock-date" id="clk-date" ${a.show.clock ? '' : 'hidden'}></div>
      <div class="omni" ${a.show.search ? '' : 'hidden'}><div class="omni-box glass">${icon('search', 18)}<input id="omni-q" placeholder="Buscar o preguntar a Claude" autocomplete="off" aria-label="Buscar o preguntar a Claude"><button class="omni-go" data-omni-go aria-label="Ir">${icon('right', 18)}</button></div><div class="omni-res glass" id="omni-res" hidden></div></div>
      <div class="desk-block glass" id="d-chats"><h4><span class="cm-h">${claudeMark(15)}Chats con Claude</span><span>uno por tema · cada uno con sus herramientas</span></h4><div class="chat-chips"></div></div>
      <div class="week-strip" id="d-week"></div>
      <div class="quick-row" id="d-quick"></div>
    </div>
    <aside class="desk-widgets glass" id="d-widgets" aria-label="Widgets"><div class="wg-head"></div><div class="wg-list"></div></aside>
  </div>`;
  renderIcons(); renderClock(); renderChats(); renderWeek(); renderQuick(); renderWidgets();
  wire();
}

// ---------- folder popover ----------
export function openFolder(id) {
  const list = items();
  const f = list.find((x) => x.id === id);
  if (!f) return;
  document.querySelector('.osp-folder')?.remove();
  const scrim = Object.assign(document.createElement('div'), { className: 'osp-scrim osp-folder' });
  scrim.innerHTML = `<div class="osp glass" style="left:50%;top:18%;transform:translateX(-50%);width:min(520px,calc(100vw - 24px))" role="dialog" aria-label="${esc(f.name)}"><input class="input" id="fold-name" value="${esc(f.name)}" style="font-weight:600;font-size:16px;background:transparent;border-color:transparent;text-align:center"><div class="launch-grid" id="fold-grid">${(f.items || []).map((x) => tile(x, notify.unread())).join('') || '<div class="wg-sub" style="grid-column:1/-1;text-align:center;padding:16px">Carpeta vacía: arrastra aplicaciones aquí.</div>'}</div></div>`;
  document.body.append(scrim);
  const close = () => { scrim.remove(); removeEventListener('keydown', esc_, true); };
  const esc_ = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  addEventListener('keydown', esc_, true);
  scrim.addEventListener('mousedown', (e) => { if (e.target === scrim) close(); });
  scrim.querySelector('#fold-name').addEventListener('change', (e) => { const l = items(); const ff = l.find((x) => x.id === id); ff.name = e.target.value.trim() || ff.name; save(l); renderIcons(); });
  on(scrim, 'click', '[data-item]', (e, b) => { const hit = find(items(), b.dataset.item); if (hit) { close(); openItem(hit.item); } });
  on(scrim, 'contextmenu', '[data-item]', (e, b) => { e.preventDefault(); itemMenu(b, b.dataset.item, () => { close(); openFolder(id); }); });
  on(scrim, 'dragstart', '[data-item]', (e, b) => { e.dataTransfer.setData('text/plain', b.dataset.item); drag.id = b.dataset.item; setTimeout(close, 0); });
}

// ---------- context menus ----------
function itemMenu(anchor, id, after = () => {}) {
  const list = items();
  const hit = find(list, id);
  if (!hit) return;
  const { item, parent } = hit;
  const pinned = store.meta('dock', { pinned: [] }).pinned || [];
  const mut = (fn) => { const l = items(); const h = find(l, id); fn(h, l); save(l); renderIcons(); after(); };
  popMenu(anchor, [
    { icon: 'right', label: 'Abrir', run: () => openItem(item) },
    { icon: 'edit', label: 'Cambiar nombre', run: async () => { const n = await promptDialog('Nombre', { value: nameOf(item) }); if (n) mut((h) => { h.item.name = n; }); } },
    { icon: 'sun', label: 'Cambiar color', run: () => colorDialog(item.color || colorOf(item), (c) => mut((h) => { h.item.color = c; })) },
    ...(item.type !== 'folder' ? [{ icon: 'image', label: 'Cambiar icono', run: () => iconDialog(iconOf(item), (ic) => mut((h) => { h.item.icon = ic; })) }] : []),
    ...(item.app && item.type === 'app' ? [{ icon: 'pin', label: pinned.includes(item.app) ? 'Desanclar del dock' : 'Anclar al dock', run: () => import('./dock.js').then((d) => d.togglePin(item.app)) }] : []),
    { icon: item.hidden ? 'eye' : 'eyeoff', label: item.hidden ? 'Mostrar' : 'Ocultar', run: () => mut((h) => { h.item.hidden = !h.item.hidden; }) },
    ...(parent ? [{ icon: 'up', label: 'Sacar de la carpeta', run: () => mut((h, l) => { h.parent.items = h.parent.items.filter((x) => x.id !== id); l.push(h.item); }) }] : []),
    '-',
    ...(item.type === 'folder' ? [{ icon: 'trash', label: 'Eliminar carpeta (conserva su contenido)', danger: true, run: async () => { if (await confirmDialog('Las aplicaciones de la carpeta volverán al escritorio.', { ok: 'Eliminar carpeta' })) mut((h, l) => { const i = l.indexOf(h.item); l.splice(i, 1, ...(h.item.items || [])); }); } }] : []),
    ...(item.type === 'link' || item.type === 'url' ? [{ icon: 'trash', label: 'Eliminar acceso directo', danger: true, run: () => mut((h, l) => { if (h.parent) h.parent.items = h.parent.items.filter((x) => x.id !== id); else l.splice(l.indexOf(h.item), 1); }) }] : []),
  ]);
}
function bgMenu(anchor) {
  popMenu(anchor, [
    { icon: 'folder', label: 'Nueva carpeta', run: async () => { const n = await promptDialog('Nombre de la carpeta', { placeholder: 'p. ej. Proyectos' }); if (n) { const l = items(); l.push({ id: uid('f_'), type: 'folder', name: n, color: '#8ea2ff', items: [] }); save(l); renderIcons(); } } },
    { icon: 'link', label: 'Nuevo acceso directo', run: newShortcut },
    { icon: showHidden ? 'eyeoff' : 'eye', label: showHidden ? 'Ocultar elementos ocultos' : 'Mostrar elementos ocultos', run: () => { showHidden = !showHidden; renderIcons(); } },
    '-',
    { icon: 'sliders', label: 'Personalizar escritorio', run: () => wm.open('settings', { section: 'escritorio' }) },
    { icon: 'restore', label: 'Restablecer distribución', run: async () => { if (await confirmDialog('Se recolocan iconos y carpetas como al principio. No se borra ningún dato.', { ok: 'Restablecer' })) { setD({ items: null }); renderIcons(); } } },
  ]);
}
async function newShortcut() {
  const opts = [...registry.all().filter((m) => m.enabled).map((m) => ['app:' + m.id, m.name]), ...SPECIALISTS.map((s) => ['chat:' + s.id, 'Chat · ' + s.name]), ['url:', 'Enlace web (https)']];
  const v = await (await import('../core/ui.js')).formDialog('Nuevo acceso directo', [
    { id: 'target', label: 'Abre', type: 'select', value: opts[0][0], options: opts },
    { id: 'name', label: 'Nombre (opcional)', value: '' },
    { id: 'url', label: 'Enlace (solo si es web)', value: '', placeholder: 'https://…' },
  ]);
  if (!v) return;
  const [kind, id] = v.target.split(':');
  const l = items();
  if (kind === 'app') l.push({ id: uid('i_'), type: 'link', app: id, name: v.name || undefined });
  else if (kind === 'chat') { const s = SPECIALISTS.find((x) => x.id === id); l.push({ id: uid('i_'), type: 'link', app: 'chat', params: { profile: id }, name: v.name || 'Chat ' + s.name, icon: s.icon, color: s.color }); }
  else { if (!/^https:\/\//.test(v.url)) return toast('El enlace debe empezar por https://', 'error'); l.push({ id: uid('i_'), type: 'url', url: v.url, name: v.name || v.url.replace(/^https:\/\//, '').slice(0, 24), icon: 'link', color: '#64748b' }); }
  save(l); renderIcons();
}
async function colorDialog(cur, done) {
  const PAL = ['#8ea2ff', '#a78bfa', '#5b8cff', '#38bdf8', '#22c3a6', '#34c77b', '#e8b04b', '#fb7a45', '#f05d6c', '#e879a7', '#7c879f', '#e5484d'];
  const { value } = await modal({ title: 'Color', body: `<div class="accents">${PAL.map((c) => `<button class="accent-opt ${c === cur ? 'on' : ''}" data-c="${c}"><i style="background:${c}"></i></button>`).join('')}</div>`, actions: [], onMount: (w, close) => on(w, 'click', '[data-c]', (e, b) => close(b.dataset.c)) });
  if (value) done(value);
}
async function iconDialog(cur, done) {
  const { value } = await modal({ title: 'Icono', wide: true, body: `<div class="launch-grid" style="grid-template-columns:repeat(auto-fill,minmax(44px,1fr))">${ICON_NAMES.map((n) => `<button class="icon-btn ${n === cur ? 'on' : ''}" data-ic="${n}" title="${n}" style="width:40px;height:40px">${icon(n, 20)}</button>`).join('')}</div>`, actions: [], onMount: (w, close) => on(w, 'click', '[data-ic]', (e, b) => close(b.dataset.ic)) });
  if (value) done(value);
}

// ---------- events ----------
const drag = { id: null };
function wire() {
  const icons = root.querySelector('#d-icons');
  on(icons, 'click', '[data-item]', (e, b) => { const hit = find(items(), b.dataset.item); if (hit) openItem(hit.item); });
  on(icons, 'contextmenu', '[data-item]', (e, b) => { e.preventDefault(); e.stopPropagation(); itemMenu(b, b.dataset.item); });
  root.querySelector('#desk').addEventListener('contextmenu', (e) => { if (e.target.closest('[data-item],input,textarea,.desk-widgets,.omni,.desk-block')) return; e.preventDefault(); const a = Object.assign(document.createElement('span'), { style: `position:fixed;left:${e.clientX}px;top:${e.clientY}px` }); document.body.append(a); bgMenu(a); setTimeout(() => a.remove(), 50); });
  // long-press = context menu on touch
  let lp; icons.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-item]'); if (!b || e.pointerType === 'mouse') return; lp = setTimeout(() => itemMenu(b, b.dataset.item), 550); });
  icons.addEventListener('pointerup', () => clearTimeout(lp)); icons.addEventListener('pointercancel', () => clearTimeout(lp)); icons.addEventListener('pointermove', () => clearTimeout(lp));
  // drag & drop: reorder, drop into folder, drop out of folder
  on(icons, 'dragstart', '[data-item]', (e, b) => { drag.id = b.dataset.item; b.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', drag.id); });
  on(icons, 'dragend', '[data-item]', (e, b) => b.classList.remove('dragging'));
  on(icons, 'dragover', '[data-item]', (e, b) => { if (!drag.id || b.dataset.item === drag.id) return; e.preventDefault(); b.classList.add('drop'); });
  on(icons, 'dragleave', '[data-item]', (e, b) => b.classList.remove('drop'));
  icons.addEventListener('dragover', (e) => { if (drag.id) e.preventDefault(); });
  icons.addEventListener('drop', (e) => {
    e.preventDefault();
    const id = drag.id || e.dataTransfer.getData('text/plain'); drag.id = null;
    icons.querySelectorAll('.drop').forEach((x) => x.classList.remove('drop'));
    const l = items();
    const hit = find(l, id);
    if (!hit) return;
    const targetEl = e.target.closest('[data-item]');
    const target = targetEl ? l.find((x) => x.id === targetEl.dataset.item) : null;
    if (target?.id === id) return;
    if (hit.parent) hit.parent.items = hit.parent.items.filter((x) => x.id !== id); else l.splice(l.indexOf(hit.item), 1);
    if (target?.type === 'folder' && hit.item.type !== 'folder') target.items = [...(target.items || []), hit.item];
    else if (target) l.splice(l.indexOf(target), 0, hit.item);
    else l.push(hit.item);
    save(l); renderIcons();
  });
  // center
  const q = root.querySelector('#omni-q'); const res = root.querySelector('#omni-res');
  let items_ = [], sel = 0;
  const draw = () => {
    const r = omni.resolve(q.value);
    items_ = r.items;
    sel = Math.min(sel, items_.length - 1);
    if (!q.value.trim() && document.activeElement !== q) { res.hidden = true; return; }
    res.innerHTML = r.card + items_.map((it, i) => `<div class="pal-item ${i === sel ? 'on' : ''}" data-oi="${i}">${icon(it.icon, 16)}<span>${esc(it.label)}</span><span class="s">${esc(it.sub || '')}</span></div>`).join('');
    res.hidden = false;
  };
  const dDraw = debounce(draw, 80);
  q.addEventListener('focus', () => { omni.warm().then(() => q.value && draw()); draw(); });
  q.addEventListener('input', () => { sel = 0; dDraw(); });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(items_.length - 1, sel + 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
    else if (e.key === 'Enter') { const it = items_[sel]; if (it) { res.hidden = true; it.run(); q.value = ''; q.blur(); } }
    else if (e.key === 'Escape') { res.hidden = true; q.blur(); }
  });
  q.addEventListener('blur', () => setTimeout(() => { if (!res.matches(':hover')) res.hidden = true; }, 150));
  on(res, 'mousedown', '[data-oi]', (e, b) => { e.preventDefault(); const it = items_[+b.dataset.oi]; res.hidden = true; it?.run(); q.value = ''; });
  root.querySelector('[data-omni-go]').addEventListener('click', () => { const v = q.value.trim(); if (!v) return q.focus(); const r = omni.resolve(v); (r.items.find((x) => !x.claude) && r.card ? null : r.items[0])?.run(); if (r.card) draw(); else q.value = ''; });
  on(root, 'click', '[data-chat]', (e, b) => wm.open('chat', { profile: b.dataset.chat, action: 'new' }));
  on(root, 'click', '[data-day]', (e, b) => wm.open('calendar', { date: +b.dataset.day, view: 'day' }));
  on(root, 'click', '[data-quick]', (e, b) => QUICK.find((x) => x.id === b.dataset.quick)?.run());
  on(root, 'click', '[data-quick-edit]', async () => {
    const cur = new Set(D().quick || ['event', 'summary', 'note', 'task', 'school', 'pomodoro']);
    const { value } = await modal({ title: 'Accesos rápidos', body: QUICK.filter((x) => !x.app || registry.enabled(x.app)).map((x) => `<label class="check-row"><input type="checkbox" value="${x.id}" ${cur.has(x.id) ? 'checked' : ''}> ${icon(x.icon, 14)} ${esc(x.label)}</label>`).join(''), actions: [{ label: 'Cancelar', value: null }, { label: 'Guardar', kind: 'primary', value: (w) => [...w.querySelectorAll('input:checked')].map((i) => i.value) }] });
    if (value) { setD({ quick: value }); renderQuick(); }
  });
  // widgets
  const wbox = root.querySelector('#d-widgets');
  on(wbox, 'click', '[data-wgp]', (e, b) => { const i = Number(b.dataset.wgp); if (i === wgPage) return; const d = i > wgPage ? 1 : -1; wgPage = i; paginateWidgets(d); });
  // keep the centre column fitted whenever its content or the screen changes
  const center = root.querySelector('.desk-center');
  if (center) { new MutationObserver(scheduleFit).observe(center, { childList: true, subtree: true }); scheduleFit(); }
  wbox.addEventListener('click', (e) => { if ((wbox.classList.contains('collapsed') || running) && !e.target.closest('[data-wgact]')) { if (running) morphWidgets(!running.toCollapsed); else openFromPill(); } });
  on(wbox, 'click', '[data-wgact]', (e, b) => {
    const a = b.dataset.wgact;
    if (a === 'edit') { editWidgets = !editWidgets; renderWidgets(); }
    if (a === 'collapse') { // the pill grows into the panel / the panel shrinks into the pill
      if (running) morphWidgets(!running.toCollapsed);
      else if (wbox.classList.contains('collapsed')) openFromPill();
      else morphWidgets(true);
    }
    if (a === 'add') { const s = W(); const hidden = OS_WIDGETS.filter((w) => usableWidget(w) && (s.hidden[w.id] || !(s.order || []).includes(w.id))); if (!hidden.length) return toast('Todos los widgets ya están visibles.'); popMenu(b, hidden.map((w) => ({ label: w.title, run: () => { const order = [...new Set([...(s.order || []), w.id])]; store.setMeta('osWidgets', { order, hidden: { ...s.hidden, [w.id]: false } }); renderWidgets(); } }))); }
  });
  on(wbox, 'click', '[data-wgmv]', (e, b) => { const id = b.closest('[data-wg]').dataset.wg; const s = W(); const order = [...(s.order || DEFAULT_OS_WIDGETS)]; const i = order.indexOf(id); const j = i + Number(b.dataset.wgmv); if (i < 0 || j < 0 || j >= order.length) return; [order[i], order[j]] = [order[j], order[i]]; store.setMeta('osWidgets', { order }); renderWidgets(); });
  on(wbox, 'click', '[data-wghide]', (e, b) => { const id = b.closest('[data-wg]').dataset.wg; const s = W(); store.setMeta('osWidgets', { hidden: { ...s.hidden, [id]: !s.hidden[id] } }); renderWidgets(); });
  on(root, 'click', '[data-open]', (e, b) => {
    if (e.target.closest('textarea,[data-wgact],[data-wgmv],[data-wghide]')) return;
    const d = b.dataset; const p = {};
    if (d.date) { p.date = +d.date; p.view = 'day'; }
    if (d.id) p.id = d.id; if (d.conv) p.conv = d.conv; if (d.task) p.task = d.task; if (d.view) p.view = d.view;
    wm.open(d.open, Object.keys(p).length ? p : null);
  });
  on(root, 'click', '[data-notif]', (e, b) => import('./panels.js').then((p) => p.openNotif(b.dataset.notif)));
  on(root, 'click', '[data-sys]', (e, b) => import('./panels.js').then((p) => (b.dataset.sys === 'cc' ? p.toggleControl() : p.toggleNotifications())));
}

// ---------- live updates (each part independently) ----------
let started = false;
export function startLive() {
  if (started) return; started = true;
  addEventListener('resize', scheduleFit);
  const tick = () => { renderClock(); bus.emit('clock'); };
  const schedule = () => { const a = appearance(); const ms = a.showSeconds ? 1000 - (Date.now() % 1000) : 60000 - (Date.now() % 60000); setTimeout(() => { tick(); schedule(); }, ms + 15); };
  schedule();
  const wgDeps = new Map();
  for (const w of OS_WIDGETS) for (const d of w.deps) wgDeps.set(d, [...(wgDeps.get(d) || []), w.id]);
  const pendingW = new Set(); let raf = 0;
  const queue = (dep) => { (wgDeps.get(dep) || []).forEach((id) => pendingW.add(id)); raf ||= requestAnimationFrame(() => { raf = 0; for (const id of pendingW) renderWidget(id); pendingW.clear(); }); };
  const reIcons = debounce(() => root?.isConnected && renderIcons(), 200);
  const reWeek = debounce(() => root?.isConnected && renderWeek(), 250);
  bus.on('store:change', ({ kind }) => { if (!root?.isConnected) return; queue(kind); if (['homework', 'tasks', 'cards', 'exams', 'notifs'].includes(kind)) reIcons(); if (cal.KINDS.includes(kind)) reWeek(); });
  bus.on('calendar:change', () => { queue('calendar:change'); reWeek(); });
  bus.on('xp:change', () => queue('xp:change'));
  bus.on('app:seen', (id) => { if (markSeen(id)) reIcons(); }); // opening/focusing an app clears its badge
  bus.on('notifs', () => { queue('notifs:bus'); reIcons(); const b = root?.querySelector('#mob-bell'); if (b) b.textContent = notify.unread() || ''; });
  bus.on('modules:change', () => { if (!root?.isConnected) return; renderIcons(); renderChats(); renderQuick(); renderWidgets(); });
  // visual tokens (blur, transparency, wallpaper…) are pure CSS variables: only re-render on structural changes
  const struct = () => { const a = appearance(); return JSON.stringify([a.show, a.widgetsSide, a.hour12, a.showSeconds, a.dateStyle, a.iconSize]); };
  let lastStruct = struct();
  bus.on('appearance', () => {
    if (!root?.isConnected) return;
    const s = struct(); if (s !== lastStruct) { lastStruct = s; render(root); return; }
    // folded/unfolded from elsewhere (Ajustes, control center): morph, never a full re-render
    const box = root.querySelector('#d-widgets'); const want = !!appearance().widgetsCollapsed;
    if (box && !running && box.classList.contains('collapsed') !== want) morphWidgets(want);
  });
  bus.on('prefs', () => renderClock());
  // day rollover: refresh week strip and widgets at midnight
  bus.on('clock', () => { if (new Date().getHours() === 0 && new Date().getMinutes() === 0) { renderWeek(); renderWidgets(); } });
}
void dayKey; void fmtTime; void readFields; void fieldHtml;
