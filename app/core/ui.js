// UI primitives: toasts, dialogs, menus, delegation, empty states, virtual lists.
import { esc, bus } from './util.js';
import { icon } from './icons.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Event delegation: on(root,'click','[data-act]',(e,el)=>...)
export function on(root, type, sel, fn, opts) {
  const h = (e) => { const el = e.target.closest(sel); if (el && root.contains(el)) fn(e, el); };
  root.addEventListener(type, h, opts);
  return () => root.removeEventListener(type, h, opts);
}

// ---------- toasts ----------
let toastHost;
export function toast(text, kind = 'info', ms = 3200, action) {
  toastHost ||= Object.assign(document.body.appendChild(document.createElement('div')), { className: 'toasts', role: 'status' });
  const el = document.createElement('div');
  el.className = 'toast toast-' + kind;
  el.innerHTML = `${icon(kind === 'error' ? 'alert' : kind === 'ok' ? 'check' : 'info', 15)}<span></span>`;
  el.querySelector('span').textContent = text;
  if (action) {
    const b = document.createElement('button'); b.className = 'btn btn-sm btn-ghost'; b.textContent = action.label;
    b.onclick = () => { action.run(); el.remove(); }; el.append(b);
  }
  while (toastHost.children.length >= 2) toastHost.firstChild.remove(); // iOS-like: at most two capsules
  toastHost.append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 200); }, ms);
}
bus.on('toast', ({ text, kind }) => toast(text, kind));

// ---------- dialogs ----------
export function modal({ title, body = '', actions = [{ label: 'Cerrar', value: null }], wide = false, onMount, dismissable = true }) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `<div class="modal ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Cerrar">${icon('x')}</button></div>
      <div class="modal-body">${body}</div>
      ${actions.length ? `<div class="modal-foot">${actions.map((a, i) => `<button class="btn ${a.kind ? 'btn-' + a.kind : ''}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div>` : ''}
    </div>`;
    const close = (value) => { wrap.remove(); removeEventListener('keydown', key, true); prevFocus?.focus?.(); resolve({ value, el: wrap }); };
    const key = (e) => { if (e.key === 'Escape' && dismissable) { e.stopPropagation(); close(null); } };
    addEventListener('keydown', key, true);
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap && dismissable) close(null); });
    wrap.querySelector('[data-close]').onclick = () => close(null);
    wrap.querySelectorAll('.modal-foot [data-i]').forEach((b) => {
      b.onclick = () => {
        const a = actions[+b.dataset.i];
        if (a.validate && !a.validate(wrap)) return;
        close(typeof a.value === 'function' ? a.value(wrap) : a.value);
      };
    });
    document.body.append(wrap);
    onMount?.(wrap, close);
    (wrap.querySelector('[autofocus]') || wrap.querySelector('input,textarea,select') || wrap.querySelector('.modal-foot .btn-primary'))?.focus();
  });
}

export async function confirmDialog(text, { title = '¿Seguro?', ok = 'Confirmar', danger = false } = {}) {
  const { value } = await modal({ title, body: `<p class="muted">${esc(text)}</p>`, actions: [{ label: 'Cancelar', value: false }, { label: ok, kind: danger ? 'danger' : 'primary', value: true }] });
  return value === true;
}

export async function promptDialog(title, { value = '', label = '', placeholder = '', ok = 'Guardar', multiline = false } = {}) {
  const input = multiline
    ? `<textarea class="input" id="pd-in" rows="6" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`
    : `<input class="input" id="pd-in" value="${esc(value)}" placeholder="${esc(placeholder)}">`;
  const { value: v } = await modal({
    title, body: `${label ? `<label class="lbl" for="pd-in">${esc(label)}</label>` : ''}${input}`,
    actions: [{ label: 'Cancelar', value: null }, { label: ok, kind: 'primary', value: (w) => w.querySelector('#pd-in').value }],
    onMount: (w, close) => { const i = w.querySelector('#pd-in'); if (!multiline) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') close(i.value); }); i.select?.(); },
  });
  return v == null ? null : String(v).trim();
}

// Generic form dialog. fields: [{id,label,type:'text'|'number'|'textarea'|'select'|'date'|'datetime-local'|'checkbox'|'color'|'time',value,options:[[v,l]],placeholder,min,max,step,required,hint}]
export function fieldHtml(f) {
  const id = 'f-' + f.id;
  const v = f.value ?? '';
  let ctl;
  if (f.type === 'textarea') ctl = `<textarea class="input" id="${id}" rows="${f.rows || 4}" placeholder="${esc(f.placeholder || '')}">${esc(v)}</textarea>`;
  else if (f.type === 'select') ctl = `<select class="input" id="${id}">${f.options.map(([ov, ol]) => `<option value="${esc(ov)}" ${String(ov) === String(v) ? 'selected' : ''}>${esc(ol)}</option>`).join('')}</select>`;
  else if (f.type === 'checkbox') return `<label class="check-row"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}> <span>${esc(f.label)}</span></label>${f.hint ? `<div class="hint">${esc(f.hint)}</div>` : ''}`;
  else ctl = `<input class="input" id="${id}" type="${f.type || 'text'}" value="${esc(v)}" placeholder="${esc(f.placeholder || '')}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} ${f.step != null ? `step="${f.step}"` : ''}>`;
  return `<div class="field"><label class="lbl" for="${id}">${esc(f.label)}</label>${ctl}${f.hint ? `<div class="hint">${esc(f.hint)}</div>` : ''}</div>`;
}
export function readFields(root, fields) {
  const out = {};
  for (const f of fields) {
    const el = root.querySelector('#f-' + f.id);
    if (!el) continue;
    out[f.id] = f.type === 'checkbox' ? el.checked : f.type === 'number' ? (el.value === '' ? null : Number(el.value)) : el.value;
  }
  return out;
}
export async function formDialog(title, fields, { ok = 'Guardar', wide = false, intro = '' } = {}) {
  const { value } = await modal({
    title, wide,
    body: `${intro ? `<p class="muted">${esc(intro)}</p>` : ''}<div class="form-grid">${fields.map(fieldHtml).join('')}</div>`,
    actions: [{ label: 'Cancelar', value: null }, {
      label: ok, kind: 'primary', value: (w) => readFields(w, fields),
      validate: (w) => {
        const vals = readFields(w, fields);
        const bad = fields.find((f) => f.required && (vals[f.id] === '' || vals[f.id] == null));
        if (bad) { toast(`Falta: ${bad.label}`, 'error'); w.querySelector('#f-' + bad.id)?.focus(); return false; }
        return true;
      },
    }],
  });
  return value;
}

// ---------- popover menu ----------
export function popMenu(anchor, items, { align = 'right' } = {}) {
  document.querySelectorAll('.menu').forEach((m) => m.remove());
  const m = document.createElement('div');
  m.className = 'menu'; m.setAttribute('role', 'menu');
  m.innerHTML = items.map((it, i) => it === '-' ? '<div class="menu-sep"></div>' : `<button role="menuitem" class="menu-item ${it.danger ? 'danger' : ''}" data-i="${i}">${it.icon ? icon(it.icon, 15) : ''}<span>${esc(it.label)}</span></button>`).join('');
  document.body.append(m);
  const r = anchor.getBoundingClientRect();
  const mw = m.offsetWidth, mh = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - mw - 8, align === 'left' ? r.left : r.right - mw)) + 'px';
  m.style.top = (r.bottom + mh + 8 > innerHeight ? Math.max(8, r.top - mh - 4) : r.bottom + 4) + 'px';
  const close = () => { m.remove(); removeEventListener('mousedown', out, true); removeEventListener('keydown', esck, true); };
  const out = (e) => { if (!m.contains(e.target)) close(); };
  const esck = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  setTimeout(() => { addEventListener('mousedown', out, true); addEventListener('keydown', esck, true); });
  m.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b) return; close(); items[+b.dataset.i].run?.(); });
  m.querySelector('button')?.focus();
}

// ---------- states ----------
export const empty = (ic, title, text = '', actionHtml = '') => `<div class="empty">${icon(ic, 28)}<h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${actionHtml}</div>`;
export const skeleton = (rows = 4) => `<div class="skel-wrap">${Array.from({ length: rows }, (_, i) => `<div class="skel" style="width:${90 - (i % 3) * 18}%"></div>`).join('')}</div>`;
export const chip = (text, cls = '') => `<span class="chip ${cls}">${esc(text)}</span>`;
export const btn = (label, act, { kind = '', ic = '', attrs = '', title = '' } = {}) =>
  `<button class="btn ${kind ? 'btn-' + kind : ''}" data-act="${act}" ${attrs} ${title ? `title="${esc(title)}"` : ''}>${ic ? icon(ic, 15) : ''}${label ? `<span>${esc(label)}</span>` : ''}</button>`;
export const iconBtn = (ic, act, title, attrs = '') => `<button class="icon-btn" data-act="${act}" title="${esc(title)}" aria-label="${esc(title)}" ${attrs}>${icon(ic)}</button>`;

// ---------- virtualized list (fixed row height) ----------
export function virtualList(container, { rowH, render, overscan = 8 }) {
  let items = [];
  container.classList.add('vlist');
  container.innerHTML = '<div class="vlist-pad"></div><div class="vlist-rows"></div>';
  const pad = container.firstChild, rows = container.lastChild;
  let raf = 0;
  const draw = () => {
    raf = 0;
    const top = container.scrollTop, h = container.clientHeight || 600;
    const start = Math.max(0, Math.floor(top / rowH) - overscan);
    const end = Math.min(items.length, Math.ceil((top + h) / rowH) + overscan);
    rows.style.transform = `translateY(${start * rowH}px)`;
    rows.innerHTML = items.slice(start, end).map((it, i) => render(it, start + i)).join('');
  };
  container.addEventListener('scroll', () => { raf ||= requestAnimationFrame(draw); }, { passive: true });
  return { update(list) { items = list; pad.style.height = items.length * rowH + 'px'; draw(); } };
}

// rAF-batched re-render helper for views.
export function scheduler(fn) {
  let q = false;
  return () => { if (q) return; q = true; requestAnimationFrame(() => { q = false; fn(); }); };
}

export function downloadFallback(filename, data, type = 'text/plain') {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

let dl = null;
export async function saveFile(filename, data, type) {
  try {
    dl ||= window.claude?.use ? window.claude.use('downloads') : Promise.resolve(null);
    const d = await dl;
    if (d) { await d.save({ filename, data }); toast('Archivo listo: ' + filename, 'ok'); return true; }
  } catch (e) {
    if (e?.code === 'declined') return false;
    if (!['unavailable', 'not_granted', 'capability_disabled', 'capability_removed'].includes(e?.code)) { toast('No se pudo guardar el archivo: ' + (e?.message || e?.code), 'error'); return false; }
  }
  downloadFallback(filename, data, type);
  return true;
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Copiado', 'ok', 1500); } catch { toast('No se pudo copiar en este entorno', 'error'); }
}

// segmented controls / tabs: the chosen pill pops only right after a click, not on every re-render
document.addEventListener('click', (e) => {
  if (!e.target.closest?.('.seg button,.tabs button')) return;
  const h = document.documentElement; h.classList.add('seg-anim');
  clearTimeout(h.__segT); h.__segT = setTimeout(() => h.classList.remove('seg-anim'), 450);
}, true);
