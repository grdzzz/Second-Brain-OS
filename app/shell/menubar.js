// macOS-style menu bar (desktop mode only), the "isla dinámica" with live activities and the
// Apple-Intelligence-style edge glow while Claude works (3.7.0). Everything shown is real state:
// the focused app, open windows, Claude requests in flight, the Pomodoro timer, the next event.
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { on, popMenu, modal } from '../core/ui.js';
import { esc, bus } from '../core/util.js';
import { status as aiStatus } from '../core/ai.js';
import { timer } from '../core/timer.js';
import * as cal from '../core/calendar.js';
import { appearance, applyWallPhase } from '../core/prefs.js';
import { glyph, tileStyle, claudeMark } from './appicons.js';
import { appColor } from './apps.js';
import * as wm from './wm.js';

let root, island, busy = 0, busySince = 0, tick = 0;

const pad = (n) => String(n).padStart(2, '0');
const clock = (d = new Date()) => {
  const a = appearance();
  const day = d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '').replace(',', '');
  const time = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: !!a.hour12 });
  return `${day.charAt(0).toUpperCase() + day.slice(1)}  ${time}`;
};
const miniIco = (id) => (glyph(id) ? `<span class="mb-ico g" style="${tileStyle(id, appColor(id))}">${glyph(id)}</span>` : `<span class="mb-ico">${icon(registry.get(id)?.icon || 'grid', 12)}</span>`);

export function mount(container) {
  root = container;
  root.innerHTML = `<header class="mbar" role="menubar" aria-label="Barra de menús">
    <div class="mb-l">
      <button class="mb-b mb-logo" data-mb="sys" aria-label="Menú del sistema" title="Second Brain OS"><img src="app/logo.webp" alt="" draggable="false"></button>
      <button class="mb-b mb-app" data-mb="app"></button>
      <button class="mb-b" data-mb="go">Ir</button>
      <button class="mb-b" data-mb="win">Ventana</button>
      <button class="mb-b mb-hide-sm" data-mb="help">Ayuda</button>
    </div>
    <div class="island" id="island" role="status" aria-live="polite"></div>
    <div class="mb-r">
      <button class="mb-b mb-ic" data-mb="claude" aria-label="Estado de Claude"></button>
      <button class="mb-b mb-ic" data-mb="search" aria-label="Buscar (Ctrl+K)" title="Buscar · Ctrl+K">${icon('search', 14)}</button>
      <button class="mb-b mb-ic" data-mb="mission" aria-label="Mission Control (F3)" title="Mission Control · F3">${icon('grid', 14)}</button>
      <button class="mb-b mb-ic" data-mb="cc" aria-label="Centro de control" title="Centro de control">${icon('toggle', 15)}</button>
      <button class="mb-b mb-clock num" data-mb="clock" title="Centro de notificaciones"></button>
    </div>
  </header><div class="ai-glow" aria-hidden="true"><i class="t"></i><i class="r"></i><i class="b"></i><i class="l"></i></div>`;
  island = root.querySelector('#island');
  on(root, 'click', '[data-mb]', (e, b) => act(b.dataset.mb, b));
  on(root, 'click', '[data-isl]', (e, b) => { const a = b.dataset.isl; if (a === 'focus' || a === 'calendar') wm.open(a); });
  bus.on('wm:change', renderApp);
  bus.on('modules:change', renderApp);
  bus.on('clock', () => { renderClock(); renderIsland(); applyWallPhase(); });
  bus.on('timer', () => { renderIsland(); pulse(); });
  bus.on('ai:status', renderClaude);
  bus.on('calendar:change', renderIsland);
  bus.on('appearance', renderClock);
  bus.on('ai:busy', (d) => {
    const was = busy;
    busy = Math.max(0, busy + d);
    if (busy && !was) busySince = Date.now();
    document.documentElement.classList.toggle('ai-busy', busy > 0);
    renderIsland(); renderClaude(); pulse();
  });
  renderApp(); renderClock(); renderClaude(); renderIsland();
}

// 1 s ticks only while something live (timer or Claude) is on screen
function pulse() {
  const live = busy > 0 || (timer.get().running && !timer.get().paused);
  if (live && !tick) tick = setInterval(() => { renderIsland(); if (!(busy > 0 || (timer.get().running && !timer.get().paused))) { clearInterval(tick); tick = 0; } }, 1000);
}

function renderApp() {
  const b = root?.querySelector('.mb-app');
  if (!b) return;
  const id = wm.focusedId(), m = id && registry.get(id);
  b.innerHTML = m ? `${miniIco(id)}<b>${esc(m.name)}</b>` : '<b>Escritorio</b>';
}
function renderClock() { const b = root?.querySelector('.mb-clock'); if (b) b.textContent = clock(); }
function renderClaude() {
  const b = root?.querySelector('[data-mb=claude]');
  if (!b) return;
  const s = aiStatus();
  b.innerHTML = `${claudeMark(14)}<span class="dot ${busy ? 'busy' : s.available === null ? '' : s.ready ? 'ok' : 'off'}"></span>`;
  b.title = busy ? 'Claude está trabajando…' : s.available === null ? 'Comprobando Claude…' : s.ready ? 'Claude disponible (tu cuenta)' : 'Claude no disponible en esta vista';
}

// ---------- isla dinámica ----------
function activity() {
  if (busy > 0) {
    const s = Math.floor((Date.now() - busySince) / 1000);
    return { key: 'ai', cls: 'ai', html: `<span class="isl-l"><span class="isl-spark">${claudeMark(14)}</span><b>Claude</b><span class="isl-dim">${s < 3 ? 'pensando…' : 'trabajando · ' + s + ' s'}</span></span><span class="isl-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>` };
  }
  const t = timer.get();
  if (t.running && registry.enabled('focus')) {
    const sw = t.mode === 'stopwatch' || !t.durationMs, el = timer.elapsed(t);
    const left = sw ? el : timer.remaining(t);
    const pct = sw ? (el % 3600000) / 3600000 : Math.min(1, el / t.durationMs);
    const work = (t.phase || 'work') === 'work';
    const C = 2 * Math.PI * 7;
    return { key: 'timer', cls: work ? 'work' : 'rest', act: 'focus', html: `<span class="isl-l"><svg class="isl-ring" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7"/><circle class="v" cx="9" cy="9" r="7" stroke-dasharray="${(pct * C).toFixed(1)} ${C.toFixed(1)}"/></svg><b>${work ? 'Concentración' : 'Descanso'}</b>${t.paused ? '<span class="isl-dim">en pausa</span>' : ''}</span><span class="isl-r num">${pad(Math.floor(left / 60000))}:${pad(Math.floor((left % 60000) / 1000))}</span>` };
  }
  try {
    const ev = cal.nextEvent();
    if (ev) {
      const mins = Math.round((ev.start - Date.now()) / 60000);
      if (mins <= 15 && ev.end > Date.now()) return { key: 'ev', cls: 'ev', act: 'calendar', html: `<span class="isl-l"><span class="isl-dot" style="background:${esc(ev.color || '#ff7a45')}"></span><b>${esc(String(ev.title || 'Evento').slice(0, 34))}</b></span><span class="isl-r">${mins > 0 ? 'en ' + mins + ' min' : 'ahora'}</span>` };
    }
  } catch {}
  return null;
}
function renderIsland() {
  if (!island) return;
  const a = activity();
  island.classList.toggle('on', !!a);
  island.className = `island ${a ? 'on ' + a.cls : ''}`;
  if (!a) { island.innerHTML = ''; island.removeAttribute('data-isl'); return; }
  if (a.act) island.dataset.isl = a.act; else island.removeAttribute('data-isl');
  // keep the same DOM while the activity doesn't change, so its animations keep running
  if (island.dataset.k === a.key && island.firstElementChild) {
    const fresh = document.createElement('div'); fresh.innerHTML = a.html;
    const [l, r] = island.querySelector('.isl-in').children, [fl, fr] = fresh.children;
    if (a.key === 'ai') l.querySelector('.isl-dim').textContent = fl.querySelector('.isl-dim').textContent;
    else { l.replaceWith(fl); r.replaceWith(fr); }
    return;
  }
  island.dataset.k = a.key;
  island.innerHTML = `<div class="isl-in">${a.html}</div>`;
}

// ---------- menus ----------
async function act(id, b) {
  const p = () => import('./panels.js');
  const f = wm.focusedId();
  if (id === 'sys') return popMenu(b, [
    { icon: 'info', label: 'Acerca de Second Brain OS', run: about },
    '-',
    { icon: 'settings', label: 'Ajustes…', run: () => wm.open('settings') },
    { icon: 'grid', label: 'Módulos…', run: () => wm.open('modules') },
    '-',
    { icon: 'grid', label: 'Mission Control  (F3)', run: () => import('./mission.js').then((m) => m.toggleMission()) },
    { icon: 'home', label: 'Mostrar el escritorio', run: () => wm.home() },
    { icon: 'x', label: 'Cerrar todas las ventanas', run: () => wm.closeAll() },
  ], { align: 'left' });
  if (id === 'app') {
    if (!f) return popMenu(b, [{ icon: 'grid', label: 'Todas las aplicaciones…', run: () => p().then((x) => x.toggleLauncher()) }, { icon: 'search', label: 'Buscar…  (Ctrl+K)', run: () => p().then((x) => x.openPalette()) }], { align: 'left' });
    const m = registry.get(f);
    return popMenu(b, [
      { icon: 'info', label: `Acerca de ${m.name}`, run: () => modal({ title: m.name, body: `<div class="about-app">${glyph(f) ? `<div class="app-tile g" style="${tileStyle(f, appColor(f))}--icon:72px">${glyph(f)}</div>` : ''}<p>${esc(m.description || '')}</p><p class="small dim">Versión ${esc(m.version || '1.0.0')} · #${esc(m.route)}</p></div>`, actions: [{ label: 'Cerrar', kind: 'primary', value: null }] }) },
      '-',
      { icon: 'minus', label: 'Minimizar', run: () => wm.minimize(f) },
      { icon: 'resize', label: 'Maximizar / restaurar', run: () => wm.toggleMax(f) },
      { icon: 'left', label: 'Mitad izquierda', run: () => wm.snap(f, 'left') },
      { icon: 'right', label: 'Mitad derecha', run: () => wm.snap(f, 'right') },
      ...(wm.state(f)?.max || wm.state(f)?.snap ? [{ icon: 'resize', label: 'Volver al tamaño anterior', run: () => wm.restore(f) }] : []),
      '-',
      { icon: 'x', label: `Cerrar ${m.name}`, danger: true, run: () => wm.close(f) },
    ], { align: 'left' });
  }
  if (id === 'go') {
    const apps = registry.all().filter((m) => m.enabled).slice(0, 14);
    return popMenu(b, [...apps.map((m) => ({ icon: m.icon, label: m.name, run: () => wm.open(m.id) })), '-', { icon: 'grid', label: 'Todas las aplicaciones…', run: () => p().then((x) => x.toggleLauncher()) }], { align: 'left' });
  }
  if (id === 'win') {
    const ws = wm.list();
    return popMenu(b, [
      { icon: 'grid', label: 'Mission Control  (F3)', run: () => import('./mission.js').then((m) => m.toggleMission()) },
      ...(f ? [{ icon: 'minus', label: 'Minimizar', run: () => wm.minimize(f) }, { icon: 'resize', label: 'Zoom', run: () => wm.toggleMax(f) }] : []),
      ...(ws.length ? ['-', ...ws.map((w) => ({ icon: w.appId === f ? 'check' : w.minimized ? 'minus' : 'dot', label: registry.get(w.appId)?.name + (w.minimized ? ' (minimizada)' : ''), run: () => wm.focus(w.appId) })), '-', { icon: 'home', label: 'Mostrar el escritorio', run: () => wm.home() }] : []),
    ], { align: 'left' });
  }
  if (id === 'help') return popMenu(b, [
    { icon: 'command', label: 'Atajos de teclado', run: shortcuts },
    { icon: 'info', label: 'Acerca de Second Brain OS', run: about },
  ], { align: 'left' });
  if (id === 'search') return p().then((x) => x.openPalette());
  if (id === 'mission') return import('./mission.js').then((m) => m.toggleMission());
  if (id === 'cc') return p().then((x) => x.toggleControl());
  if (id === 'clock') return p().then((x) => x.toggleNotifications());
  if (id === 'claude') return wm.open('chat');
}

export async function about() {
  const { APP_VERSION } = await import('../modules/settings.js');
  const mods = registry.all();
  modal({
    title: 'Acerca de',
    body: `<div class="about"><img src="app/logo.webp" alt="" width="104" height="104"><h2>Second Brain OS</h2><div class="dim">Versión ${esc(APP_VERSION)}</div>
      <dl><dt>Apps</dt><dd>${mods.filter((m) => m.enabled).length} activas de ${mods.length}</dd><dt>IA</dt><dd>Claude, con tu propia cuenta</dd><dt>Datos</dt><dd>Privados, en tu almacenamiento</dd><dt>Pantalla</dt><dd>${innerWidth} × ${innerHeight}</dd></dl>
      <p class="small dim">Hecho para estudiar con calma. Sin anuncios, sin rastreadores.</p></div>`,
    actions: [{ label: 'Cerrar', kind: 'primary', value: null }],
  });
}
function shortcuts() {
  const k = (a, b) => `<div class="kb-row"><span>${esc(b)}</span><span>${a.split('+').map((x) => `<kbd>${esc(x)}</kbd>`).join('')}</span></div>`;
  modal({
    title: 'Atajos de teclado',
    body: `<div class="kb">${k('Ctrl+K', 'Buscar y comandos')}${k('F3', 'Mission Control')}${k('Ctrl+↑', 'Mission Control')}${k('Ctrl+Alt+←', 'Ventana a la izquierda')}${k('Ctrl+Alt+→', 'Ventana a la derecha')}${k('Ctrl+Alt+↑', 'Maximizar / restaurar')}${k('Ctrl+Alt+↓', 'Volver al tamaño anterior')}${k('Alt+W', 'Cerrar la ventana')}${k('Esc', 'Cerrar paneles y menús')}</div>`,
    actions: [{ label: 'Cerrar', kind: 'primary', value: null }],
  });
}
