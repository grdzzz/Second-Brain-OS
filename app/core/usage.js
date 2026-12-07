// Claude usage meter (what THIS app spends of the viewer's Claude plan).
// The artifact runtime does not expose the plan's real percentages, so this counts
// the app's own calls in the same windows Claude uses: a 5-hour session that starts
// with the first message after the previous one ended, and a weekly window (fixed
// reset day/hour if the user copies it from claude.ai → Ajustes → Uso, else 7 days
// from the first call). Tokens are an estimate (≈ 4 characters per token, sent +
// received). A real `rate_limited` + `usage_limit` error is recorded as "limit hit".
// Optional personal caps (tokens) turn the counters into percentage bars.
import { store } from './store.js';
import { bus, DAY } from './util.js';

export const SESSION_MS = 5 * 3600e3;
export const WEEK_MS = 7 * DAY;
const KEY = 'aiUsage';
const raw = () => store.meta(KEY, {});

export const estTokens = (inBytes, outChars) => Math.max(1, Math.round((inBytes + outChars) / 4));

/** Most recent reset instant (<= t) for a fixed weekly reset, or null when not configured. */
export function weekAnchor(u, t = Date.now()) {
  if (u.resetDow == null || u.resetDow === '') return null;
  const d = new Date(t);
  d.setHours(Number(u.resetHour) || 0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() - Number(u.resetDow) + 7) % 7));
  if (d.getTime() > t) d.setDate(d.getDate() - 7);
  return d.getTime();
}

/** Pure: next state after one successful call of `tok` tokens at time t. */
export function addCall(u, tok, t = Date.now()) {
  const n = { ...u };
  if (!(n.sessStart && t < n.sessStart + SESSION_MS)) Object.assign(n, { sessStart: t, sessCalls: 0, sessTok: 0 });
  const a = weekAnchor(n, t);
  const weekLive = a != null ? n.weekStart >= a : n.weekStart && t < n.weekStart + WEEK_MS;
  if (!weekLive) Object.assign(n, { weekStart: t, weekCalls: 0, weekTok: 0 });
  n.sessCalls = (n.sessCalls || 0) + 1; n.sessTok = (n.sessTok || 0) + tok;
  n.weekCalls = (n.weekCalls || 0) + 1; n.weekTok = (n.weekTok || 0) + tok;
  return n;
}

/** Pure: what the meter shows at time t. */
export function view(u, t = Date.now()) {
  const sessLive = !!u.sessStart && t < u.sessStart + SESSION_MS;
  const a = weekAnchor(u, t);
  const weekLive = a != null ? u.weekStart >= a : !!u.weekStart && t < u.weekStart + WEEK_MS;
  const weekReset = a != null ? a + WEEK_MS : weekLive ? u.weekStart + WEEK_MS : null;
  const pct = (tok, cap) => (cap > 0 ? Math.min(100, Math.round((tok / cap) * 100)) : null);
  const sess = { live: sessLive, start: sessLive ? u.sessStart : null, reset: sessLive ? u.sessStart + SESSION_MS : null, calls: sessLive ? u.sessCalls || 0 : 0, tok: sessLive ? u.sessTok || 0 : 0, cap: u.sessCap || 0 };
  const week = { live: weekLive, start: weekLive ? u.weekStart : null, reset: weekReset, calls: weekLive ? u.weekCalls || 0 : 0, tok: weekLive ? u.weekTok || 0 : 0, cap: u.weekCap || 0, fixed: a != null };
  sess.pct = pct(sess.tok, sess.cap); week.pct = pct(week.tok, week.cap);
  // a limit hit inside the live session lasts until that session resets; otherwise ~5 h
  let limit = null;
  if (u.limitAt) {
    const until = sessLive && u.limitAt >= u.sessStart ? sess.reset : u.limitAt + SESSION_MS;
    if (t < until) limit = { at: u.limitAt, until };
  }
  return { sess, week, limit, resetDow: u.resetDow ?? null, resetHour: u.resetHour ?? 0 };
}

export const usage = () => view(raw());

export function record(inBytes, outChars) {
  store.setMeta(KEY, addCall(raw(), estTokens(inBytes, outChars)));
  bus.emit('ai:usage');
}
export function limitHit() { store.setMeta(KEY, { limitAt: Date.now() }); bus.emit('ai:usage'); }
export function setUsagePrefs(p) { store.setMeta(KEY, p); bus.emit('ai:usage'); }

// ---------- formatting (shared by the dock pill, the panel and the control center) ----------
export const fmtTok = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.', ',') + ' M' : n >= 1000 ? Math.round(n / 1000) + ' k' : String(n));
export function fmtIn(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return h >= 24 ? `${Math.round(h / 24)} d` : `${h} h${r ? ' ' + r + ' min' : ''}`;
}
export const fmtAt = (t) => new Date(t).toLocaleString('es-ES', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
