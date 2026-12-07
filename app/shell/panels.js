// Glass panels: AppLauncher, ControlCenter, NotificationCenter, command palette.
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { on, toast } from '../core/ui.js';
import { esc, bus, fmtRel, norm, debounce } from '../core/util.js';
import { prefs, setPrefs, appearance, setAppearance, FX } from '../core/prefs.js';
import { status as aiStatus, errorText } from '../core/ai.js';
import * as gcal from '../core/gcal.js';
import * as notify from '../core/notify.js';
import { timer } from '../core/timer.js';
import { usage, setUsagePrefs, fmtTok, fmtIn, fmtAt } from '../core/usage.js';
import { appColor } from './apps.js';
import { appTile } from './appicons.js';
import { togglePin } from './dock.js';
import * as omni from './omnibox.js';
import * as wm from './wm.js';

let open = null; // {id, el, close}
function panel(id, cls, html, wireFn) {
  if (open?.id === id) { open.close(); return null; }
  open?.close();
  const scrim = Object.assign(document.createElement('div'), { className: 'osp-scrim' });
  const el = Object.assign(document.createElement('div'), { className: `osp glass ${cls}` });
  el.setAttribute('role', 'dialog');
  el.innerHTML = html;
  document.body.append(scrim, el);
  const close = () => { scrim.remove(); el.remove(); removeEventListener('keydown', key, true); if (open?.el === el) open = null; offs.forEach((f) => f()); };
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const offs = [];
  addEventListener('keydown', key, true);
  scrim.addEventListener('mousedown', close);
  open = { id, el, close };
  wireFn?.(el, close, offs);
  el.querySelector('input,button')?.focus();
  return el;
}
export const closePanels = () => open?.close();

// ---------- launcher ----------
export function toggleLauncher() {
  const draw = (el, q = '') => {
    const nq = norm(q);
    const pin = store.meta('dock', { pinned: [] }).pinned || [];
    const apps = registry.all().filter((m) => !nq || norm(m.name + ' ' + m.description).includes(nq));
    el.querySelector('.launch-grid').innerHTML = apps.map((m) => `<button class="d-ico ${m.enabled ? '' : 'off'}" data-app="${m.id}" title="${esc(m.description)}">${appTile(m.id, { color: appColor(m.id), fallback: icon(m.icon, 22), extra: pin.includes(m.id) ? `<span class="badge-n" style="background:var(--accent);color:var(--accent-fg)">${icon('pin', 10)}</span>` : '' })}<span>${esc(m.name)}</span></button>`).join('') || '<div class="wg-sub">Sin resultados.</div>';
  };
  panel('launch', 'launch', `<div class="omni-box glass-card" style="height:44px">${icon('search', 16)}<input id="ln-q" placeholder="Buscar aplicaciones…" autocomplete="off"></div><div class="launch-grid"></div><div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px"><span class="small dim">Clic derecho en una app: activar/desactivar o anclar.</span><button class="btn btn-sm" data-l="modules">${icon('grid', 13)}Gestionar módulos</button></div>`, (el, close, offs) => {
    draw(el);
    const lb = () => document.querySelector('[data-launch]');
    lb()?.classList.add('on'); offs.push(() => lb()?.classList.remove('on'));
    el.querySelector('#ln-q').addEventListener('input', (e) => draw(el, e.target.value));
    el.querySelector('#ln-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') el.querySelector('[data-app]')?.click(); });
    on(el, 'click', '[data-app]', (e, b) => { close(); wm.open(b.dataset.app); });
    on(el, 'click', '[data-l=modules]', () => { close(); wm.open('modules'); });
    on(el, 'contextmenu', '[data-app]', (e, b) => {
      e.preventDefault();
      const m = registry.get(b.dataset.app);
      import('../core/ui.js').then(({ popMenu }) => popMenu(b, [
        { icon: 'right', label: 'Abrir', run: () => { close(); wm.open(m.id); } },
        { icon: 'pin', label: (store.meta('dock', { pinned: [] }).pinned || []).includes(m.id) ? 'Desanclar del dock' : 'Anclar al dock', run: () => { togglePin(m.id); draw(el, el.querySelector('#ln-q').value); } },
        ...(m.core ? [] : [{ icon: m.enabled ? 'eyeoff' : 'eye', label: m.enabled ? 'Desactivar (conserva datos)' : 'Activar', run: () => { registry.setEnabled(m.id, !m.enabled); draw(el, el.querySelector('#ln-q').value); } }]),
      ]));
    });
  });
}

// ---------- control center ----------
export function toggleControl() {
  const html = () => {
    const p = prefs(), a = appearance(), ai = aiStatus(), g = gcal.status(), np = notify.prefs(), tm = timer.get(), us = usage();
    const focusOn = tm.running && document.documentElement.dataset.focus === '1';
    return `<h3>Centro de control</h3><div class="cc-grid">
      <button class="cc-tile glass-card ${p.theme !== 'light' ? 'on' : ''}" data-cc="theme">${icon(p.theme === 'light' ? 'sun' : 'moon')}<b>${p.theme === 'light' ? 'Modo claro' : 'Modo oscuro'}</b><span class="muted small">Toca para cambiar</span></button>
      <button class="cc-tile glass-card ${focusOn ? 'on' : ''}" data-cc="focus">${icon('timer')}<b>Concentración</b><span class="muted small">${focusOn ? 'Pomodoro + silencio' : 'Pomodoro y silencia avisos'}</span></button>
      <button class="cc-tile glass-card ${np.dnd ? 'on' : ''}" data-cc="dnd">${icon('dnd')}<b>No molestar</b><span class="muted small">${np.dnd ? 'Avisos silenciados' : 'Avisos activos'}</span></button>
      <button class="cc-tile glass-card ${a.fx === 'perf' ? 'on' : ''}" data-cc="perf">${icon('zap')}<b>Modo rendimiento</b><span class="muted small">${a.fx === 'perf' ? 'Sin desenfoques' : 'Desactivado'}</span></button>
      <div class="cc-wide glass-card" style="padding:12px;display:flex;flex-direction:column;gap:10px">
        <div class="cc-row"><span style="width:96px">Efectos</span><div class="seg" style="flex:1">${Object.entries(FX).map(([k, v]) => `<button class="${a.fx === k ? 'on' : ''}" data-fx="${k}" title="${v.label}" style="flex:1;justify-content:center">${{ full: 'Completo', balanced: 'Equilibrado', perf: 'Rendimiento' }[k]}</button>`).join('')}</div></div>
        <div class="cc-row"><span style="width:96px">Cristal</span><input type="range" min="0" max="40" value="${a.blur}" data-range="blur" ${a.fx === 'perf' ? 'disabled' : ''} aria-label="Intensidad del cristal"></div>
        <div class="cc-row"><span style="width:96px">Transparencia</span><input type="range" min="0.55" max="0.98" step="0.01" value="${a.winAlpha}" data-range="winAlpha" aria-label="Opacidad de ventanas"></div>
        <div class="cc-row"><span style="width:96px">Animaciones</span><div class="seg" style="flex:1">${[['normal', 'Normales'], ['reduced', 'Reducidas'], ['off', 'Ninguna']].map(([k, l]) => `<button class="${a.motion === k ? 'on' : ''}" data-motion="${k}" style="flex:1;justify-content:center">${l}</button>`).join('')}</div></div>
      </div>
      <div class="cc-wide glass-card" style="padding:12px;display:flex;flex-direction:column;gap:8px">
        <div class="cc-stat"><span class="dot ${ai.available === null ? '' : ai.ready ? 'ok' : 'off'}"></span><b style="color:var(--text)">Claude</b><span style="margin-left:auto">${ai.available === null ? 'comprobando…' : ai.ready ? 'disponible' : esc(ai.disabled ? errorText({ code: ai.disabled }) : 'no disponible en esta vista')}</span></div>
        <div class="cc-stat"><span class="dot ${g.state === 'ok' ? 'ok' : g.state === 'error' || g.state === 'unavailable' ? 'off' : ''}"></span><b style="color:var(--text)">Google Calendar</b><span style="margin-left:auto;text-align:right">${esc(g.label)}${g.lastSync ? ' · ' + fmtRel(g.lastSync) : ''}</span></div>
        <button class="cc-stat cc-usage" data-cc="usage"><span class="dot ${us.limit ? 'off' : us.sess.live ? 'ok' : ''}"></span><b style="color:var(--text)">Uso de Claude</b><span style="margin-left:auto">${us.limit ? 'límite alcanzado' : us.sess.live ? (us.sess.pct != null ? us.sess.pct + ' %' : fmtTok(us.sess.tok) + ' tokens') + ' · ↻ ' + fmtIn(us.sess.reset - Date.now()) : 'sin usar en esta sesión'}</span>${icon('right', 13)}</button>
        <div class="cc-stat"><span class="dot ${store.backend.name === 'cloud' ? 'ok' : ''}"></span><b style="color:var(--text)">Datos</b><span style="margin-left:auto">${store.backend.name === 'cloud' ? 'guardado privado en Claude' : 'solo en este navegador'}</span></div>
      </div>
      <button class="cc-tile glass-card cc-wide" data-cc="settings" style="min-height:0;flex-direction:row;align-items:center">${icon('settings')}<b>Ajustes generales</b></button>
    </div>`;
  };
  panel('cc', 'cc', html(), (el, close, offs) => {
    const redraw = () => { el.innerHTML = html(); };
    on(el, 'click', '[data-cc]', (e, b) => {
      const c = b.dataset.cc;
      if (c === 'theme') setPrefs({ theme: prefs().theme === 'light' ? 'dark' : 'light' });
      if (c === 'dnd') notify.setPrefs({ dnd: !notify.prefs().dnd });
      if (c === 'perf') setAppearance(appearance().fx === 'perf' ? { fx: 'balanced', blur: FX.balanced.blur, motion: 'normal' } : { fx: 'perf', motion: 'reduced' });
      if (c === 'focus') {
        // focus mode itself (DND, hidden widgets, calendar beside) is driven by the timer: shell/focusmode.js
        if (timer.get().running) { timer.stop(true); toast('Modo concentración desactivado'); }
        else if (registry.enabled('focus')) { timer.start({ mode: 'pomodoro', phase: 'work' }); toast('Modo concentración: avisos silenciados', 'ok'); }
      }
      if (c === 'settings') { close(); wm.open('settings'); return; }
      if (c === 'usage') { close(); toggleUsage(); return; }
      redraw();
    });
    on(el, 'click', '[data-fx]', (e, b) => { const k = b.dataset.fx; setAppearance({ fx: k, blur: FX[k].blur, motion: FX[k].motion }); redraw(); });
    on(el, 'click', '[data-motion]', (e, b) => { setAppearance({ motion: b.dataset.motion }); redraw(); });
    // sliders: live CSS variable while dragging, persisted on release
    on(el, 'input', '[data-range]', (e, r) => { const s = document.documentElement.style; if (r.dataset.range === 'blur') s.setProperty('--blur', r.value + 'px'); else s.setProperty('--win-alpha', r.value); });
    on(el, 'change', '[data-range]', (e, r) => setAppearance({ [r.dataset.range]: Number(r.value) }));
    offs.push(bus.on('ai:status', redraw), bus.on('gcal:status', redraw), bus.on('ai:usage', redraw));
  });
}

// ---------- Claude usage (5 h session + week), opened from the bottom-left pill ----------
const DOWS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export function toggleUsage() {
  const card = (title, sub, w, lines) => `<div class="us-card glass-card">
      <div class="us-top"><b>${title}</b><span class="small dim">${sub}</span></div>
      ${w.pct != null ? `<div class="us-pct"><div class="bar ${w.pct >= 90 ? 'danger' : w.pct >= 70 ? 'warn' : ''}"><i style="width:${w.pct}%"></i></div><b>${w.pct} %</b></div>` : ''}
      <div class="us-big">${w.live ? fmtTok(w.tok) : '0'} <small>tokens (estimado)${w.cap ? ' de ' + fmtTok(w.cap) : ''}</small></div>
      <div class="small muted">${lines}</div></div>`;
  const html = () => {
    const u = usage(), now = Date.now();
    const sLines = u.sess.live ? `${u.sess.calls} ${u.sess.calls === 1 ? 'petición' : 'peticiones'} · empezó a las ${esc(new Date(u.sess.start).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }))} · se restablece en <b>${fmtIn(u.sess.reset - now)}</b>` : 'Empieza con tu próxima petición a Claude y dura 5 horas.';
    const wLines = u.week.live || u.week.fixed ? `${u.week.calls} ${u.week.calls === 1 ? 'petición' : 'peticiones'} · se restablece el <b>${esc(fmtAt(u.week.reset))}</b>${u.week.fixed ? '' : ' (7 días desde la primera petición)'}` : 'Empieza con tu próxima petición a Claude.';
    const opt = (v, l, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${l}</option>`;
    return `<div class="us-head"><h3 style="margin:4px 2px;flex:1">Uso de Claude</h3><a class="btn btn-sm btn-ghost" href="https://claude.ai/settings/usage" target="_blank" rel="noopener">${icon('link', 13)}Uso oficial</a></div>
      ${u.limit ? `<div class="banner danger" style="margin:0 0 10px">${icon('alert', 15)}<span>Has llegado a un límite de uso de Claude (${esc(fmtAt(u.limit.at))}). Vuelve a probar en unas <b>${fmtIn(u.limit.until - now)}</b>; si es el límite semanal, el ${esc(u.week.reset ? fmtAt(u.week.reset) : 'día de restablecimiento')}.</span></div>` : ''}
      ${card('Sesión actual', 'ventana de 5 h', u.sess, sLines)}
      ${card('Esta semana', 'límite semanal', u.week, wLines)}
      <details class="us-set"><summary>Ajustar el contador</summary>
        <label class="us-f"><span>Día que se restablece tu límite semanal</span><span style="display:flex;gap:6px"><select class="input" data-us="resetDow">${opt('', 'Automático (7 días)', u.resetDow ?? '')}${DOWS.map((d, i) => opt(i, d, u.resetDow ?? '')).join('')}</select><select class="input us-h" data-us="resetHour" ${u.resetDow == null || u.resetDow === '' ? 'disabled' : ''}>${Array.from({ length: 24 }, (_, h) => opt(h, String(h).padStart(2, '0') + ':00', u.resetHour)).join('')}</select></span></label>
        <label class="us-f"><span>Tope propio por sesión (miles de tokens)</span><input class="input" type="number" min="0" step="10" data-us="sessCap" value="${u.sess.cap ? Math.round(u.sess.cap / 1000) : ''}" placeholder="sin tope"></label>
        <label class="us-f"><span>Tope propio semanal (miles de tokens)</span><input class="input" type="number" min="0" step="50" data-us="weekCap" value="${u.week.cap ? Math.round(u.week.cap / 1000) : ''}" placeholder="sin tope"></label>
        <p class="small dim" style="margin:4px 0 0">Con un tope, las barras muestran el porcentaje sobre él. El día y la hora los ves en claude.ai → Ajustes → Uso.</p>
      </details>
      <p class="small dim" style="margin:10px 2px 0">Claude no deja que las apps lean el porcentaje real de tu plan. Aquí se cuenta lo que gasta esta app (≈ 4 caracteres = 1 token, lo enviado más lo recibido). El chat de claude.ai, Claude Code y otras apps gastan del mismo límite y no salen aquí. Si llegas al límite desde esta app, se marca en rojo.</p>`;
  };
  panel('usage', 'usg', html(), (el, close, offs) => {
    const redraw = () => { const open = el.querySelector('.us-set')?.open; el.innerHTML = html(); if (open) el.querySelector('.us-set').open = true; };
    on(el, 'change', '[data-us]', (e, f) => {
      const k = f.dataset.us;
      if (k === 'resetDow') setUsagePrefs({ resetDow: f.value === '' ? null : Number(f.value) });
      else if (k === 'resetHour') setUsagePrefs({ resetHour: Number(f.value) });
      else setUsagePrefs({ [k]: Math.max(0, Math.round(Number(f.value) || 0)) * 1000 });
    });
    offs.push(bus.on('ai:usage', redraw));
  });
}

// ---------- notification center ----------
export async function openNotif(id) {
  await store.load('notifs');
  const n = store.col('notifs').get(id);
  if (!n) return;
  notify.markRead(id);
  closePanels();
  if (n.link?.app) wm.open(n.link.app, n.link.params || null);
}
export async function toggleNotifications() {
  await store.load('notifs');
  const html = () => {
    const np = notify.prefs();
    const list = store.col('notifs').all().filter((n) => !np.muted[n.cat]).sort((a, b) => b.at - a.at);
    const groups = new Map();
    for (const n of list) groups.set(n.app || 'sistema', [...(groups.get(n.app || 'sistema') || []), n]);
    return `<div style="display:flex;align-items:center;gap:6px;margin-bottom:6px"><h3 style="margin:4px 2px;flex:1">Notificaciones</h3>${list.some((n) => !n.read) ? `<button class="btn btn-sm btn-ghost" data-nc="readall">Marcar leídas</button>` : ''}${list.length ? `<button class="btn btn-sm btn-ghost" data-nc="clear">Borrar todo</button>` : ''}<button class="icon-btn" data-nc="prefs" title="Preferencias">${icon('settings', 15)}</button></div>
      ${np.dnd ? `<div class="banner" style="margin:0 0 10px">${icon('dnd', 15)}<span>No molestar activado: se guardan sin avisar.</span></div>` : ''}
      ${groups.size ? [...groups.entries()].map(([app, ns]) => `<div class="nc-group"><h4><span>${esc(registry.get(app)?.name || 'Sistema')}</span><span class="dim">${ns.length}</span></h4>${ns.slice(0, 20).map((n) => `<div class="notif glass-card ${n.read ? 'read' : ''}" data-n="${n.id}">${n.read ? '' : '<span class="unread-dot"></span>'}<div class="nb"><b>${esc(n.title)}</b>${n.body ? `<small>${esc(n.body)}</small>` : ''}</div><span class="when">${fmtRel(n.at)}</span><button class="icon-btn" data-ndel="${n.id}" title="Eliminar" style="width:24px;height:24px">${icon('x', 13)}</button></div>`).join('')}</div>`).join('') : `<div class="empty" style="padding:26px">${icon('bell', 24)}<h3>Todo al día</h3><p>Aquí verás próximos eventos, exámenes, entregas, recordatorios y errores de sincronización.</p></div>`}`;
  };
  const prefsHtml = () => { const np = notify.prefs(); return `<h3>Preferencias de avisos</h3><label class="check-row"><input type="checkbox" data-np="toasts" ${np.toasts ? 'checked' : ''}> Mostrar avisos emergentes</label><label class="check-row"><input type="checkbox" data-np="dnd" ${np.dnd ? 'checked' : ''}> No molestar</label><div class="lbl" style="margin-top:8px">Categorías (desmarca para silenciar)</div>${Object.entries(notify.NCATS).map(([k, l]) => `<label class="check-row"><input type="checkbox" data-mute="${k}" ${np.muted[k] ? '' : 'checked'}> ${l}</label>`).join('')}<button class="btn btn-sm" data-nc="back" style="margin-top:8px">${icon('left', 13)}Volver</button>`; };
  panel('nc', 'nc', html(), (el, close, offs) => {
    let mode = 'list';
    const redraw = () => { el.innerHTML = mode === 'list' ? html() : prefsHtml(); };
    on(el, 'click', '[data-n]', (e, b) => { if (e.target.closest('[data-ndel]')) return; openNotif(b.dataset.n); });
    on(el, 'click', '[data-ndel]', (e, b) => { notify.remove(b.dataset.ndel); redraw(); });
    on(el, 'click', '[data-nc]', (e, b) => { const a = b.dataset.nc; if (a === 'readall') notify.markAllRead(); if (a === 'clear') notify.clearAll(); if (a === 'prefs') mode = 'prefs'; if (a === 'back') mode = 'list'; redraw(); });
    on(el, 'change', '[data-np]', (e, c) => notify.setPrefs({ [c.dataset.np]: c.checked }));
    on(el, 'change', '[data-mute]', (e, c) => notify.setPrefs({ muted: { ...notify.prefs().muted, [c.dataset.mute]: !c.checked } }));
    offs.push(bus.on('notifs', () => mode === 'list' && redraw()));
  });
}

// ---------- command palette (Ctrl+K) ----------
export function openPalette(initial = '') {
  const el = panel('pal', 'pal', `<div class="pal-in">${icon('search', 18)}<input id="pal-q" placeholder="Busca, abre apps, crea eventos… o pregunta a Claude" autocomplete="off" value="${esc(initial)}"><span class="kbd">Esc</span></div><div class="pal-list" id="pal-list"></div><div class="pal-foot"><span>↑↓ navegar</span><span>↵ abrir</span><span>Esc cerrar</span></div>`, (el, close) => {
    Object.assign(el.style, { left: '50%', top: '12vh', transform: 'translateX(-50%)', width: 'min(640px,calc(100vw - 24px))', padding: '0' });
    const input = el.querySelector('#pal-q'), list = el.querySelector('#pal-list');
    let items = [], sel = 0;
    const draw = () => {
      const r = omni.resolve(input.value);
      items = r.items; sel = Math.min(sel, Math.max(0, items.length - 1));
      list.innerHTML = r.card + items.map((it, i) => `<div class="pal-item ${i === sel ? 'on' : ''}" data-i="${i}">${icon(it.icon, 16)}<span>${esc(it.label)}</span><span class="s">${esc(it.sub || '')}</span></div>`).join('');
      list.querySelector('.pal-item.on')?.scrollIntoView({ block: 'nearest' });
    };
    const d = debounce(draw, 80);
    input.addEventListener('input', () => { sel = 0; d(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); draw(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
      else if (e.key === 'Enter') { const it = items[sel]; if (it) { close(); it.run(); } }
    });
    on(list, 'click', '[data-i]', (e, b) => { const it = items[+b.dataset.i]; close(); it?.run(); });
    draw(); omni.warm().then(() => input.value && draw());
  });
  return el;
}
