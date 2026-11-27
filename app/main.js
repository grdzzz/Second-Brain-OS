// App shell: boot, sidebar, router (lazy modules), command palette, shortcuts.
import { store } from './core/store.js';
import { registry } from './core/registry.js';
import { prefs, setPrefs, applyTheme, ACCENTS } from './core/prefs.js';
import { initAI, status as aiStatus } from './core/ai.js';
import { icon } from './core/icons.js';
import { toast, on, $, skeleton, empty } from './core/ui.js';
import { esc, bus, debounce, norm } from './core/util.js';
import { timer, beep } from './core/timer.js';
import * as search from './core/search.js';

const t0 = performance.now();
export const perf = { boot: 0, views: {} };
const app = document.getElementById('app');
let current = null; // {id, mod, el}
let pendingParams = null;
const errors = [];
export const errorLog = () => errors;

addEventListener('error', (e) => { errors.push({ t: Date.now(), msg: String(e.message) }); });
addEventListener('unhandledrejection', (e) => { errors.push({ t: Date.now(), msg: String(e.reason?.message || e.reason?.code || e.reason) }); });

export function navigate(route, params = null) {
  pendingParams = params;
  if (location.hash.slice(1) === route) show(route);
  else location.hash = route;
  app.classList.remove('nav-open');
}
export const setTitle = (t) => { const el = $('#top-title'); if (el) el.textContent = t; };

// ---------- shell ----------
const bannerHidden = () => { try { return sessionStorage.getItem('sb-banner') === '1'; } catch { return false; } };
function renderShell() {
  const p = prefs();
  app.classList.toggle('collapsed', !!p.sidebarCollapsed);
  app.innerHTML = `
  <div class="scrim" data-act="close-nav"></div>
  <aside class="side" aria-label="Navegación">
    <div class="brand"><div class="brand-mark">${icon('layers', 14)}</div><span>Second Brain</span></div>
    <button class="side-search" data-act="palette" title="Buscar y comandos (Ctrl+K)">${icon('search', 15)}<span>Buscar…</span><span class="kbd">Ctrl K</span></button>
    <nav class="nav" id="nav"></nav>
    <div class="side-foot">
      <button class="icon-btn" data-act="theme" title="Cambiar tema">${icon(document.documentElement.dataset.sbTheme === 'light' ? 'moon' : 'sun')}</button>
      <button class="icon-btn" data-act="nav-modules" title="Módulos">${icon('grid')}</button>
      <button class="icon-btn" data-act="nav-settings" title="Ajustes">${icon('settings')}</button>
      <button class="icon-btn hide-sm" data-act="collapse" title="Plegar barra lateral (Ctrl+B)" style="margin-left:auto">${icon('sidebar')}</button>
    </div>
  </aside>
  <div class="main">
    <header class="top">
      <button class="icon-btn mobile-only" data-act="open-nav" aria-label="Menú">${icon('menu')}</button>
      <div class="top-title" id="top-title"></div>
      <div class="top-right">
        <span id="timer-slot"></span>
        <span class="save-state" id="save-state" title="Estado de guardado"></span>
        <span class="save-state" id="ai-state"></span>
        <button class="icon-btn" data-act="palette" title="Buscar (Ctrl+K)">${icon('search')}</button>
        <button class="btn btn-sm btn-primary" data-act="quick" title="Acciones rápidas">${icon('plus', 14)}<span class="hide-sm">Nuevo</span></button>
      </div>
    </header>
    ${store.backend.name === 'local' && !bannerHidden() ? `<div class="banner warn" id="local-banner" style="margin:8px 12px 0">${icon('info', 15)}<span style="flex:1">Modo local: los datos se guardan solo en este navegador (el almacenamiento privado de Claude no está disponible en esta vista). Haz copias desde Ajustes.</span><button class="icon-btn" data-act="hide-banner" aria-label="Ocultar aviso">${icon('x', 14)}</button></div>` : ''}
    <main class="view" id="view" tabindex="-1"></main>
  </div>`;
  renderNav();
  renderStatus();
}

function renderNav() {
  const groups = { main: '', study: 'Estudio', tools: 'Herramientas', system: 'Sistema' };
  const items = registry.nav().filter((m) => m.group !== 'system');
  let html = '', last = null;
  for (const m of items) {
    if (m.group !== last && groups[m.group]) html += `<div class="nav-sec">${groups[m.group]}</div>`;
    last = m.group;
    html += `<a href="#${m.route}" data-route="${m.route}" title="${esc(m.name)}">${icon(m.icon)}<span>${esc(m.name)}</span><span class="badge" data-badge="${m.id}"></span></a>`;
  }
  $('#nav').innerHTML = html;
  markNav();
}
function markNav() {
  const r = location.hash.slice(1) || 'home';
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('on', a.dataset.route === r));
}

let saving = 0;
function renderStatus() {
  const s = $('#save-state');
  if (s) s.innerHTML = saving ? `<span class="dot busy"></span><span class="hide-sm">Guardando…</span>` : `<span class="dot ok"></span><span class="hide-sm">${store.backend.name === 'cloud' ? 'Guardado' : 'Guardado local'}</span>`;
  const a = $('#ai-state');
  const st = aiStatus();
  if (a) a.innerHTML = st.available === null ? '' : `<span class="dot ${st.ready ? 'ok' : 'off'}"></span><span class="hide-sm">${st.ready ? 'Claude' : 'IA no disponible'}</span>`;
  if (a) a.title = st.ready ? 'Claude disponible (usa tu cuenta)' : 'Claude no está disponible en esta vista; las funciones locales siguen activas';
}
bus.on('store:status', ({ saving: n }) => { saving = n; renderStatus(); });
bus.on('ai:status', renderStatus);
bus.on('modules:change', () => { renderNav(); });

// ---------- timer pill ----------
let tickInt = null;
function renderTimer() {
  const slot = $('#timer-slot');
  if (!slot) return;
  const t = timer.get();
  if (!t.running || !registry.enabled('focus')) { slot.innerHTML = ''; clearInterval(tickInt); tickInt = null; return; }
  const ms = t.mode === 'stopwatch' ? timer.elapsed(t) : timer.remaining(t);
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
  slot.innerHTML = `<button class="timer-pill" data-act="nav-focus" title="Concentración">${icon(t.paused ? 'pause' : 'timer', 13)}${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}</button>`;
  if (!tickInt) tickInt = setInterval(() => { timer.tick(); renderTimer(); bus.emit('timer:tick'); }, 1000);
}
bus.on('timer', renderTimer);
bus.on('timer:done', ({ phase }) => { beep(); toast(phase === 'work' ? 'Pomodoro completado. Toca descansar.' : 'Descanso terminado.', 'ok', 6000); });

// ---------- router ----------
async function show(route) {
  route = route || 'home';
  const m = registry.byRoute(route) || registry.get('dashboard');
  const view = $('#view');
  markNav();
  setTitle(m.name);
  const params = pendingParams; pendingParams = null;
  if (current?.id === m.id && current.mod.onParams && params) { current.mod.onParams(params); return; }
  try { current?.mod.unmount?.(); } catch (e) { console.error(e); }
  current = null;
  if (!m.enabled) {
    view.innerHTML = `<div class="page">${empty(m.icon, `${m.name} está desactivado`, 'Sus datos se conservan. Puedes activarlo de nuevo desde el gestor de módulos.', `<button class="btn btn-primary" data-act="enable-mod" data-id="${m.id}">Activar módulo</button>`)}</div>`;
    return;
  }
  const t = performance.now();
  const sk = setTimeout(() => { view.innerHTML = `<div class="page view-loading">${skeleton(6)}</div>`; }, 90);
  try {
    const [mod] = await Promise.all([registry.load(m.id), store.load(m.kinds || [])]);
    clearTimeout(sk);
    if ((location.hash.slice(1) || 'home') !== route && registry.byRoute(location.hash.slice(1))) return; // navigated away meanwhile
    const el = document.createElement('div');
    el.className = 'view-inner';
    el.style.height = '100%';
    view.replaceChildren(el);
    view.scrollTop = 0;
    current = { id: m.id, mod, el };
    await mod.mount(el, { params: params || {}, navigate, setTitle, settings: () => registry.settings(m.id), moduleId: m.id });
    perf.views[m.id] = Math.round(performance.now() - t);
  } catch (e) {
    clearTimeout(sk);
    console.error(e);
    view.innerHTML = `<div class="page">${empty('alert', 'No se pudo abrir este módulo', String(e.message || e.code || e), '<button class="btn" data-act="reload-view">Reintentar</button>')}</div>`;
  }
}
addEventListener('hashchange', () => show(location.hash.slice(1)));

// ---------- quick actions ----------
const QUICK = [
  ['feather', 'Nuevo resumen', 'summaries', { action: 'new' }, 'summarizer'],
  ['note', 'Nueva nota', 'notes', { action: 'new' }, 'notes'],
  ['graduation', 'Apuntar nota o deberes', 'school', {}, 'school'],
  ['chat', 'Chat con Claude', 'chat', { action: 'new' }, 'chat'],
  ['check2', 'Nueva tarea', 'planner', { action: 'newTask' }, 'planner'],
  ['exam', 'Nuevo examen (fecha)', 'planner', { action: 'newExam' }, 'planner'],
  ['upload', 'Subir documentos', 'library', { action: 'upload' }, 'library'],
  ['cards', 'Nueva flashcard', 'flashcards', { action: 'newCard' }, 'flashcards'],
  ['timer', 'Iniciar Pomodoro', 'focus', { action: 'start' }, 'focus'],
];
export const quickActions = () => QUICK.filter((q) => registry.enabled(q[4]));

// ---------- command palette ----------
function openPalette(initial = '') {
  if ($('.pal-wrap')) return;
  const wrap = document.createElement('div');
  wrap.className = 'pal-wrap';
  wrap.innerHTML = `<div class="pal" role="dialog" aria-label="Paleta de comandos"><div class="pal-in">${icon('search', 18)}<input id="pal-q" placeholder="Busca notas, documentos, resúmenes… o escribe un comando" autocomplete="off" value="${esc(initial)}"><span class="kbd">Esc</span></div><div class="pal-list" id="pal-list"></div><div class="pal-foot"><span>↑↓ navegar</span><span>↵ abrir</span><span>Esc cerrar</span></div></div>`;
  document.body.append(wrap);
  const input = wrap.querySelector('#pal-q');
  const list = wrap.querySelector('#pal-list');
  let items = [], sel = 0;
  const commands = () => {
    const c = [];
    for (const m of registry.all().filter((x) => x.enabled)) {
      c.push({ icon: m.icon, label: `Ir a ${m.name}`, sub: 'Navegar', run: () => navigate(m.route) });
      for (const cmd of m.commands || []) c.push({ icon: cmd.icon || m.icon, label: cmd.label, sub: m.name, run: () => navigate(m.route, cmd.params) });
    }
    c.push({ icon: 'sun', label: 'Cambiar tema claro/oscuro', sub: 'Apariencia', run: toggleTheme });
    for (const [hex, name] of ACCENTS) c.push({ icon: 'sun', label: `Color de acento: ${name}`, sub: 'Apariencia', run: () => setPrefs({ accent: hex }) });
    c.push({ icon: 'sidebar', label: 'Plegar/desplegar barra lateral', sub: 'Ctrl+B', run: toggleSidebar });
    c.push({ icon: 'download', label: 'Exportar copia de seguridad', sub: 'Ajustes', run: () => navigate('settings', { action: 'export' }) });
    c.push({ icon: 'command', label: 'Atajos de teclado', sub: '?', run: showShortcuts });
    return c;
  };
  const close = () => { wrap.remove(); };
  const draw = () => {
    const q = input.value.trim();
    const nq = norm(q);
    const terms = nq.split(/\s+/).filter(Boolean);
    const cmds = commands().filter((c) => terms.every((t) => norm(c.label).includes(t))).slice(0, q ? 6 : 12);
    const res = q ? search.search(q, 24) : [];
    items = [...cmds.map((c) => ({ ...c, sec: 'Comandos' })), ...res.map((r) => ({ icon: r.p.icon, label: r.title, sub: r.p.label + (r.sub ? ' · ' + r.sub : ''), sec: 'Resultados', run: () => navigate(r.p.module.route, r.p.params(r.x)) }))];
    sel = Math.min(sel, Math.max(0, items.length - 1));
    let html = '', last = '';
    items.forEach((it, i) => {
      if (it.sec !== last) { html += `<div class="pal-sec">${it.sec}</div>`; last = it.sec; }
      html += `<div class="pal-item ${i === sel ? 'on' : ''}" data-i="${i}">${icon(it.icon, 16)}<span>${esc(it.label)}</span><span class="s">${esc(it.sub || '')}</span></div>`;
    });
    list.innerHTML = html || `<div class="empty" style="padding:24px">${icon('search', 22)}<p>Sin resultados para “${esc(q)}”.</p></div>`;
    list.querySelector('.pal-item.on')?.scrollIntoView({ block: 'nearest' });
  };
  const dDraw = debounce(draw, 90);
  input.addEventListener('input', () => { sel = 0; dDraw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
    else if (e.key === 'Enter') { const it = items[sel]; if (it) { close(); it.run(); } }
    else if (e.key === 'Escape') { e.stopPropagation(); close(); }
  });
  wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
  list.addEventListener('click', (e) => { const el = e.target.closest('[data-i]'); if (el) { close(); items[+el.dataset.i].run(); } });
  input.focus();
  draw();
  search.warm().then(() => { if (document.body.contains(wrap) && input.value.trim()) draw(); }).catch(() => {});
}
export { openPalette };

function showShortcuts() {
  import('./core/ui.js').then(({ modal }) => modal({
    title: 'Atajos de teclado',
    body: `<div class="rows">${[
      ['Ctrl/⌘ K', 'Buscar y comandos'], ['Ctrl/⌘ B', 'Plegar barra lateral'], ['Alt 1…9', 'Ir al módulo N'],
      ['Ctrl/⌘ Enter', 'Enviar mensaje / generar'], ['Esc', 'Cerrar diálogo · cancelar'], ['?', 'Esta ayuda'],
      ['1 2 3 4 · espacio', 'Flashcards: calificar · mostrar respuesta'],
    ].map(([k, d]) => `<div class="row" style="cursor:default"><span class="grow">${d}</span><span class="kbd">${k}</span></div>`).join('')}</div>`,
  }));
}

function toggleTheme() {
  const cur = document.documentElement.dataset.sbTheme;
  setPrefs({ theme: cur === 'light' ? 'dark' : 'light' });
  const b = document.querySelector('[data-act=theme]');
  if (b) b.innerHTML = icon(cur === 'light' ? 'sun' : 'moon');
}
function toggleSidebar() {
  const c = !prefs().sidebarCollapsed;
  setPrefs({ sidebarCollapsed: c });
  app.classList.toggle('collapsed', c);
}

// ---------- global events ----------
function wire() {
  on(document, 'click', '[data-act]', async (e, el) => {
    const a = el.dataset.act;
    const map = {
      palette: () => openPalette(), theme: toggleTheme, collapse: toggleSidebar,
      'open-nav': () => app.classList.add('nav-open'), 'close-nav': () => app.classList.remove('nav-open'),
      'nav-modules': () => navigate('modules'), 'nav-settings': () => navigate('settings'), 'nav-focus': () => navigate('focus'),
      'enable-mod': () => { registry.setEnabled(el.dataset.id, true); show(location.hash.slice(1)); },
      'reload-view': () => show(location.hash.slice(1)),
      'hide-banner': () => { try { sessionStorage.setItem('sb-banner', '1'); } catch {} $('#local-banner')?.remove(); },
      quick: async () => { const { popMenu } = await import('./core/ui.js'); popMenu(el, quickActions().map(([ic, label, route, params]) => ({ icon: ic, label, run: () => navigate(route, params) }))); },
    };
    if (map[a]) { e.preventDefault(); map[a](); }
  });
  on(document, 'click', '#nav a', () => app.classList.remove('nav-open'));
  addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
    else if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); toggleSidebar(); }
    else if (e.altKey && /^[1-9]$/.test(e.key)) { const m = registry.nav()[+e.key - 1]; if (m) { e.preventDefault(); navigate(m.route); } }
    else if (!typing && e.key === '?' && !document.querySelector('.modal-wrap')) { showShortcuts(); }
  });
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', applyTheme);
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}

// ---------- boot ----------
async function boot() {
  try {
    await store.init();
  } catch (e) {
    console.error(e);
    document.getElementById('boot').innerHTML = `<div style="text-align:center;max-width:420px;padding:20px">No se pudo abrir el almacenamiento.<br><small>${esc(e.message || e.code || e)}</small><br><br><button onclick="location.reload()" class="btn">Reintentar</button></div>`;
    return;
  }
  applyTheme();
  renderShell();
  wire();
  document.getElementById('boot').remove();
  app.hidden = false;
  await show(location.hash.slice(1) || 'home');
  perf.boot = Math.round(performance.now() - t0);
  perf.nav = Math.round(performance.timing ? performance.now() : 0);
  renderTimer();
  initAI().catch(() => {});
  // warm the module cache when the browser is idle so first visits skip the network
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
  idle(() => registry.nav().forEach((m, i) => setTimeout(() => registry.load(m.id).catch(() => {}), i * 120)), { timeout: 4000 });
}
boot();
