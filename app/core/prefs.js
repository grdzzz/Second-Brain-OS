// Global preferences (stored in meta/settings) + theme application.
import { store } from './store.js';
import { bus } from './util.js';

export const DEFAULT_SETTINGS = {
  name: '', theme: 'dark', accent: '#3fb68b', sidebarCollapsed: false,
  aiQuality: 'balanced', // fast | balanced | max
  weekStart: 1, demoData: false,
};
export const ACCENTS = [
  ['#3fb68b', 'Esmeralda'], ['#22a35a', 'Verde'], ['#14b8c4', 'Turquesa'], ['#4c8dff', 'Azul'],
  ['#5b5bd6', 'Índigo'], ['#8b7cf6', 'Violeta'], ['#c45ad6', 'Magenta'], ['#e5559a', 'Rosa'],
  ['#e5484d', 'Rojo'], ['#f26b3a', 'Naranja'], ['#e6b422', 'Ámbar'], ['#8d939c', 'Grafito'],
];
// Dark text on light accents (amber, turquoise…), white on dark ones (WCAG relative luminance).
export function accentText(hex) {
  const m = String(hex).match(/^#?([0-9a-f]{6})$/i);
  if (!m) return '#fff';
  const [r, g, b] = [0, 2, 4].map((i) => { const c = parseInt(m[1].slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? '#111316' : '#fff';
}

export const prefs = () => store.meta('settings', DEFAULT_SETTINGS);
export function setPrefs(p) { store.setMeta('settings', p); applyTheme(); bus.emit('prefs', prefs()); }

export function applyTheme() {
  const p = prefs();
  const root = document.documentElement;
  const sys = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  const viewer = root.dataset.theme; // theme the Claude viewer asks for, if any
  root.dataset.sbTheme = p.theme === 'system' ? (viewer === 'light' || viewer === 'dark' ? viewer : sys) : p.theme;
  root.style.setProperty('--accent', p.accent || DEFAULT_SETTINGS.accent);
  root.style.setProperty('--accent-fg', accentText(p.accent || DEFAULT_SETTINGS.accent));
  try { localStorage.setItem('sb-theme', p.theme); localStorage.setItem('sb-accent', p.accent); } catch {}
}
