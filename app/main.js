// Second Brain OS shell: boot → (backup + migrate) → desktop + windows + dock.
// Apps are lazy modules opened in windows by the WindowManager (core rule: never
// load all apps at start). Hash = focused app (deep links / mobile back button).
import { store } from './core/store.js';
import { registry } from './core/registry.js';
import { prefs, setPrefs, applyTheme } from './core/prefs.js';
import { initAI } from './core/ai.js';
import { esc, bus } from './core/util.js';
import { beep } from './core/timer.js';
import { toast } from './core/ui.js';
import * as wm from './shell/wm.js';
import * as desktop from './shell/desktop.js';
import * as dock from './shell/dock.js';
import * as menubar from './shell/menubar.js';
import { initLiquid } from './shell/liquid.js';
import * as notify from './core/notify.js';
import * as gcal from './core/gcal.js';

const t0 = performance.now();
export const perf = { boot: 0, views: wm.perfViews };
const errors = [];
export const errorLog = () => errors;
addEventListener('error', (e) => { errors.push({ t: Date.now(), msg: String(e.message) }); });
addEventListener('unhandledrejection', (e) => { errors.push({ t: Date.now(), msg: String(e.reason?.message || e.reason?.code || e.reason) }); });

// ---------- migrations (a snapshot of all data is taken automatically BEFORE any runs) ----------
store.addMigration(2, async (s) => {
  const st = s.meta('settings', {});
  if (st.theme === 'system') s.setMeta('settings', { theme: 'dark' }); // dark by default, never automatic
  s.setMeta('osVersion', { from: 1, migratedAt: Date.now() });
});
// 2.1: calendar layers become the Google calendars (old categories removed; no event is
// deleted) and the "Ciberseguridad" / "Empresa" desktop folders are removed. Apps that
// were only inside them (Proyectos) move to the "Personal" folder.
store.addMigration(3, async (s) => {
  s.setMeta('calendar', { cats: null, hidden: {} });
  const d = s.meta('desktop', { items: null });
  if (Array.isArray(d.items)) {
    const gone = d.items.filter((x) => x.type === 'folder' && ['f_ciber', 'f_empresa'].includes(x.id));
    if (gone.length) {
      let items = d.items.filter((x) => !gone.includes(x));
      const present = new Set(items.flatMap((x) => (x.type === 'folder' ? x.items || [] : [x])).filter((x) => x.type === 'app' && !x.params).map((x) => x.app));
      const rescue = [...new Map(gone.flatMap((f) => f.items || []).filter((x) => x.type === 'app' && !present.has(x.app)).map((x) => [x.app, { ...x, name: undefined, params: undefined }])).values()];
      // stored objects can be read-only (cloud db): build new objects, never mutate
      const hasPersonal = items.some((x) => x.id === 'f_personal' && x.type === 'folder');
      items = hasPersonal ? items.map((x) => (x.id === 'f_personal' && x.type === 'folder' ? { ...x, items: [...(x.items || []), ...rescue] } : x)) : [...items, ...rescue];
      s.setMeta('desktop', { items: JSON.parse(JSON.stringify(items)) });
    }
  }
});

// 2.4: create the subjects from the grade book tabs (Hardware, S.O., Xarxes…) so the Pomodoro,
// flashcards, exams… offer them without typing. Existing subjects are never duplicated.
store.addMigration(4, async (s) => { (await import('./core/subjects.js')).seedFromSchool(s); });

// ---------- navigation API used by every module ----------
const appOf = (route) => registry.byRoute(route) || registry.get(route);
export function navigate(route, params = null) { const m = appOf(route); if (m) wm.open(m.id, params); }
export const setTitle = () => {};
export const quickActions = () => desktop.QUICK.filter((q) => !q.app || registry.enabled(q.app)).map((q) => [q.icon, q.label, null, null, q.app]);
// Keys typed while panels.js loads are buffered so they land in the palette, not the focused field.
let palBuf = null;
export function openPalette(initial) {
  if (palBuf !== null) return;
  palBuf = initial || '';
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  const grab = (e) => { if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { palBuf += e.key; e.preventDefault(); } };
  addEventListener('keydown', grab, true);
  return import('./shell/panels.js').then((p) => { removeEventListener('keydown', grab, true); const v = palBuf; palBuf = null; const el = p.openPalette(v); const q = el?.querySelector('#pal-q'); if (q && v) { q.setSelectionRange(v.length, v.length); q.dispatchEvent(new Event('input')); } return el; });
}
const makeCtx = (appId, params, setWinTitle) => ({ params, navigate, setTitle: setWinTitle, settings: () => registry.settings(appId), moduleId: appId });

function syncHash() {
  const f = wm.focusedId();
  const route = f ? registry.get(f)?.route : '';
  const want = route ? '#' + route : '';
  if (location.hash === want) return;
  const url = location.pathname + location.search + want;
  if (wm.getMode() === 'stack' && route) history.pushState({ app: f }, '', url);
  else history.replaceState({ app: f || null }, '', url);
}
function fromHash() {
  const r = location.hash.slice(1);
  if (!r || r === 'home') { if (wm.getMode() === 'stack') wm.home(); return; }
  const m = appOf(r);
  if (m && wm.focusedId() !== m.id) wm.open(m.id);
}

function shell() {
  const app = document.getElementById('app');
  app.innerHTML = `<div id="desk-root" style="position:absolute;inset:0"></div><div id="wins"></div><div id="dock-root"></div><div id="mbar-root"></div>`;
  desktop.render(app.querySelector('#desk-root'));
  wm.initWM(app.querySelector('#wins'), makeCtx);
  dock.mount(app.querySelector('#dock-root'));
  menubar.mount(app.querySelector('#mbar-root'));
  initLiquid();
  if (store.backend.name === 'local') {
    let seen = false; try { seen = sessionStorage.getItem('sb-local') === '1'; sessionStorage.setItem('sb-local', '1'); } catch {}
    if (!seen) toast('Modo local: los datos se guardan solo en este navegador (el almacenamiento privado de Claude no está disponible en esta vista). Haz copias desde Ajustes.', 'info', 7000);
  }
}

function wire() {
  addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const typing = /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName) || e.target?.isContentEditable;
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
    else if (e.key === 'F3' || (mod && !e.altKey && !e.shiftKey && e.key === 'ArrowUp' && !typing)) { if (wm.getMode() === 'desktop') { e.preventDefault(); import('./shell/mission.js').then((m) => m.toggleMission()); } }
    else if (mod && e.key === 'ArrowLeft' && e.altKey) { const f = wm.focusedId(); if (f) { e.preventDefault(); wm.snap(f, 'left'); } }
    else if (mod && e.key === 'ArrowRight' && e.altKey) { const f = wm.focusedId(); if (f) { e.preventDefault(); wm.snap(f, 'right'); } }
    else if (mod && e.key === 'ArrowUp' && e.altKey) { const f = wm.focusedId(); if (f) { e.preventDefault(); wm.toggleMax(f); } }
    else if (mod && e.key === 'ArrowDown' && e.altKey) { const f = wm.focusedId(); if (f) { e.preventDefault(); wm.restore(f); } }
    else if (e.altKey && e.key.toLowerCase() === 'w') { const f = wm.focusedId(); if (f) { e.preventDefault(); wm.close(f); } }
  });
  bus.on('wm:change', syncHash);
  addEventListener('popstate', fromHash);
  addEventListener('hashchange', fromHash);
  bus.on('timer:done', ({ phase }) => { beep(); bus.emit('notify', { key: 'timer:' + Date.now(), cat: 'recordatorios', app: 'focus', title: phase === 'work' ? 'Pomodoro completado' : 'Descanso terminado', body: phase === 'work' ? 'Toca descansar.' : 'Vuelve a concentrarte.' }); });
}

async function systemUpdateNotice() {
  const v = store.meta('osVersion', {});
  if (v.noticed === '2.6.0') return;
  store.setMeta('osVersion', { noticed: '2.6.0' });
  bus.emit('notify', { key: 'sys:2.6.0', cat: 'sistema', app: 'settings', title: 'Nuevo: avisos de exámenes y deberes en el móvil', body: 'Actívalos en Ajustes → En el móvil (llegan con la app Google Calendar). Ahí también tienes cómo poner la app en la pantalla de inicio del iPhone.', link: { app: 'settings', params: { section: 'movil' } } });
}

const SAFE = (() => { try { return localStorage.getItem('sb-safe') === '1'; } catch { return false; } })();
const bootMsg = (t) => { const m = document.getElementById('boot-msg'); if (m) m.textContent = t; };
function bootFail(e, stage) {
  console.error(e);
  const b = document.getElementById('boot');
  if (!b) return;
  b.innerHTML = `<div style="text-align:center;max-width:460px;padding:20px;line-height:1.5">No se pudo ${esc(stage)}.<br><small style="color:#ff9aa5">${esc(e?.message || e?.code || String(e))}</small><br><br><button onclick="location.reload()" class="btn btn-primary">Reintentar</button> <button onclick="try{localStorage.setItem('sb-safe','1')}catch(e){};location.reload()" class="btn">Abrir en modo seguro</button></div>`;
}
async function boot() {
  try {
    bootMsg('Abriendo tus datos…');
    store.onStatus = bootMsg;
    await store.init();
  } catch (e) {
    return bootFail(e, 'abrir el almacenamiento');
  }
  try {
    applyTheme();
    shell();
    wire();
  } catch (e) { return bootFail(e, 'dibujar el escritorio'); }
  try { localStorage.removeItem('sb-safe'); } catch {}
  document.getElementById('boot').remove();
  document.getElementById('app').hidden = false;
  perf.boot = Math.round(performance.now() - t0);
  desktop.startLive();
  // Deep link opens only that app; otherwise restore the last session's windows (desktop only).
  const r = location.hash.slice(1);
  const linked = r && r !== 'home' ? appOf(r) : null;
  (wm.getMode() === 'desktop' && !SAFE ? wm.restoreSession() : Promise.resolve()).catch(() => {}).then(() => { if (linked) wm.open(linked.id); });
  import('./shell/focusmode.js').then((f) => f.initFocusMode()).catch(() => {});
  initAI().catch(() => {});
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1200));
  idle(() => {
    import('./shell/panels.js');
    notify.startNotifier();
    systemUpdateNotice().catch(() => {});
    setTimeout(() => store.weeklyBackup().catch((e) => console.warn('weekly backup', e)), 15000); // local, no AI, ≤ 1 per week
    if (gcal.meta().connected && !SAFE) { gcal.syncNow({ quiet: true }).catch(() => {}); gcal.startAuto(); }
    // warm only the pinned apps' code (not their data)
    (store.meta('dock', { pinned: [] }).pinned || []).slice(0, 6).forEach((id, i) => setTimeout(() => registry.get(id) && registry.load(id).catch(() => {}), 400 + i * 150));
  }, { timeout: 3000 });
  if (SAFE) toast('Modo seguro: no se han reabierto las ventanas ni sincronizado Google en este arranque.', 'info', 8000);
  window.__sbos = { wm, store, perf }; // test/debug hook (no secrets)
}
void prefs; void setPrefs;
boot();
