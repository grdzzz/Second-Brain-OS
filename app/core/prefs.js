// Global preferences (stored in meta/settings) + theme application.
import { store } from './store.js';
import { bus } from './util.js';

export const DEFAULT_SETTINGS = {
  name: '', theme: 'dark', accent: '#3fb68b', sidebarCollapsed: false,
  aiQuality: 'balanced', // fast | balanced | max
  weekStart: 1, demoData: false,
};
export const ACCENTS = ['#3fb68b', '#4c8dff', '#8b7cf6', '#e5559a', '#f26b3a', '#e6b422', '#14b8c4', '#a1a4ab'];

export const prefs = () => store.meta('settings', DEFAULT_SETTINGS);
export function setPrefs(p) { store.setMeta('settings', p); applyTheme(); bus.emit('prefs', prefs()); }

export function applyTheme() {
  const p = prefs();
  const root = document.documentElement;
  const sys = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  const viewer = root.dataset.theme; // theme the Claude viewer asks for, if any
  root.dataset.sbTheme = p.theme === 'system' ? (viewer === 'light' || viewer === 'dark' ? viewer : sys) : p.theme;
  root.style.setProperty('--accent', p.accent || DEFAULT_SETTINGS.accent);
  try { localStorage.setItem('sb-theme', p.theme); localStorage.setItem('sb-accent', p.accent); } catch {}
}
