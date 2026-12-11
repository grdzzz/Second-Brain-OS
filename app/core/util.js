// Small, dependency-free helpers shared by every module.

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const now = () => Date.now();

export function debounce(fn, ms) {
  let t, last = null;
  const d = (...a) => { clearTimeout(t); last = a; t = setTimeout(() => { last = null; fn(...a); }, ms); };
  d.flush = () => { clearTimeout(t); if (last) { const a = last; last = null; fn(...a); } };
  d.cancel = () => { clearTimeout(t); last = null; };
  return d;
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Accent/diacritic-insensitive lowercase, for search.
export const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const DAY = 86400000;
export { DAY };
export const startOfDay = (t = Date.now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const parseDayKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
export const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);

const LOCALE = 'es-ES';
export const fmtDate = (t, o = { day: 'numeric', month: 'short' }) => (t ? new Date(t).toLocaleDateString(LOCALE, o) : '');
export const fmtTime = (t) => (t ? new Date(t).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }) : '');
export const fmtDateTime = (t) => (t ? `${fmtDate(t)} · ${fmtTime(t)}` : '');
export function fmtRel(t) {
  if (!t) return '';
  const diff = Date.now() - t;
  if (diff < 60000) return 'ahora';
  if (diff < 3600000) return `hace ${Math.floor(diff / 60000)} min`;
  if (diff < DAY) return `hace ${Math.floor(diff / 3600000)} h`;
  const d = daysBetween(t, Date.now());
  if (d === 1) return 'ayer';
  if (d < 7) return `hace ${d} días`;
  return fmtDate(t);
}
export function fmtDue(t) {
  const d = daysBetween(Date.now(), t);
  if (d === 0) return 'hoy';
  if (d === 1) return 'mañana';
  if (d === -1) return 'ayer';
  if (d < 0) return `hace ${-d} días`;
  return `en ${d} días`;
}
export const fmtMin = (m) => { m = Math.round(m); return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}` : `${m} min`; };
export const fmtBytes = (b) => (b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(0) + ' KB' : (b / 1048576).toFixed(1) + ' MB');
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export async function sha256(buf) {
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const countWords = (s) => (String(s).match(/[\p{L}\p{N}]+(?:[’'\-.][\p{L}\p{N}]+)*/gu) || []).length;

// Tiny event bus.
export function createBus() {
  const m = new Map();
  return {
    on(ev, fn) { if (!m.has(ev)) m.set(ev, new Set()); m.get(ev).add(fn); return () => m.get(ev).delete(fn); },
    emit(ev, data) { m.get(ev)?.forEach((fn) => { try { fn(data); } catch (e) { console.error(e); } }); },
  };
}
export const bus = createBus();

// Load a UMD script from an allowed CDN once.
const scripts = new Map();
export function loadScript(src) {
  if (!scripts.has(src)) {
    scripts.set(src, new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.async = true; s.crossOrigin = 'anonymous';
      s.onload = res; s.onerror = () => { scripts.delete(src); rej(new Error('No se pudo cargar ' + src)); };
      document.head.append(s);
    }));
  }
  return scripts.get(src);
}

export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const pick = (o, keys) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
export const byKey = (k, dir = 1) => (a, b) => (a[k] > b[k] ? dir : a[k] < b[k] ? -dir : 0);
export const sum = (a) => a.reduce((x, y) => x + y, 0);
export const truncate = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
/** Group items (already sorted newest first) into «Hoy / Ayer / Últimos 7 días / Este mes / Mes Año» buckets. */
export function dateGroups(items, at = (x) => x.updatedAt) {
  const t0 = startOfDay(), out = [];
  const label = (t) => {
    if (t >= t0) return 'Hoy';
    if (t >= t0 - DAY) return 'Ayer';
    if (t >= t0 - 7 * DAY) return 'Últimos 7 días';
    const d = new Date(t), n = new Date();
    if (d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth()) return 'Este mes';
    return cap(d.toLocaleDateString(LOCALE, { month: 'long', ...(d.getFullYear() !== n.getFullYear() ? { year: 'numeric' } : {}) }));
  };
  for (const x of items) { const l = label(at(x) || 0); if (out.at(-1)?.label !== l) out.push({ label: l, items: [] }); out.at(-1).items.push(x); }
  return out;
}
