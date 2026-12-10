// Global preferences + appearance (ThemeProvider).
// Appearance is applied as attributes/CSS variables on <html>; every component
// reads design tokens, so changing a token restyles the whole OS.
// Dark is ALWAYS the default and never switches automatically.
import { store } from './store.js';
import { bus } from './util.js';

export const DEFAULT_SETTINGS = {
  name: '', theme: 'dark', accent: '#8ea2ff', sidebarCollapsed: false,
  aiQuality: 'balanced', // fast | balanced | max
  weekStart: 1, demoData: false,
};
export const ACCENTS = [
  ['#8ea2ff', 'Eléctrico'], ['#a78bfa', 'Violeta'], ['#5b8cff', 'Azul'], ['#38bdf8', 'Cielo'],
  ['#22c3a6', 'Turquesa'], ['#34c77b', 'Verde'], ['#e8b04b', 'Ámbar'], ['#fb7a45', 'Naranja'],
  ['#f05d6c', 'Rojo'], ['#e879a7', 'Rosa'], ['#c084fc', 'Lila'], ['#94a3b8', 'Grafito'],
];
// Visual-effects profiles: same identity, different cost.
export const FX = {
  full: { label: 'Liquid Glass completo', blur: 22, sat: 2.0, motion: 'normal' },
  balanced: { label: 'Equilibrado', blur: 14, sat: 1.7, motion: 'normal' },
  perf: { label: 'Rendimiento extremo', blur: 0, sat: 1, motion: 'reduced' },
};
export const WALLPAPERS = [
  ['dinamico', 'Dinámico'], ['aurora', 'Aurora'], ['nebula', 'Nebulosa'], ['abyss', 'Abismo'], ['dusk', 'Crepúsculo'], ['ocean', 'Océano'], ['graphite', 'Grafito'],
  ['lavanda', 'Lavanda'], ['amatista', 'Amatista'], ['galaxia', 'Galaxia'], ['synthwave', 'Synthwave'], ['iris', 'Iris'], ['sakura', 'Sakura'],
  ['boreal', 'Boreal'], ['medianoche', 'Medianoche'], ['ascuas', 'Ascuas'], ['bosque', 'Bosque'],
];
export const DEFAULT_APPEARANCE = {
  fx: 'balanced', blur: 14, winAlpha: 0.86, motion: 'normal', wallpaper: 'aurora',
  iconSize: 'm', iconGap: 'm', dockSize: 'm', dockAutohide: false,
  widgetsSide: 'right', widgetsCollapsed: false,
  hour12: false, showSeconds: false, dateStyle: 'long',
  show: { clock: true, search: true, chats: true, week: true, quick: true, icons: true, menubar: true },
};

// Dark text on light accents, white on dark ones (WCAG relative luminance).
export function accentText(hex) {
  const m = String(hex).match(/^#?([0-9a-f]{6})$/i);
  if (!m) return '#fff';
  const [r, g, b] = [0, 2, 4].map((i) => { const c = parseInt(m[1].slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? '#0b0e17' : '#fff';
}

export const prefs = () => store.meta('settings', DEFAULT_SETTINGS);
export function setPrefs(p) { store.setMeta('settings', p); applyTheme(); bus.emit('prefs', prefs()); }
export const appearance = () => { const a = store.meta('appearance', DEFAULT_APPEARANCE); return { ...DEFAULT_APPEARANCE, ...a, show: { ...DEFAULT_APPEARANCE.show, ...(a.show || {}) } }; };
export function setAppearance(p) { store.setMeta('appearance', p); applyTheme(); bus.emit('appearance', appearance()); }
export function resetAppearance() {
  store.setMeta('appearance', { ...DEFAULT_APPEARANCE });
  setPrefs({ theme: 'dark', accent: DEFAULT_SETTINGS.accent });
  bus.emit('appearance', appearance());
}

// "Dinámico" wallpaper: amanecer · día · atardecer · noche from the local hour (3.7.0)
export const wallPhase = (h = new Date().getHours()) => (h >= 6 && h < 10 ? 'dawn' : h >= 10 && h < 17 ? 'day' : h >= 17 && h < 21 ? 'dusk' : 'night');
export function applyWallPhase() { const r = document.documentElement; const p = wallPhase(); if (r.dataset.wallPhase !== p) r.dataset.wallPhase = p; }
export function applyTheme() {
  const p = prefs();
  const a = appearance();
  const root = document.documentElement;
  const theme = p.theme === 'light' ? 'light' : 'dark'; // 'system' (old value) is treated as dark: no automatic switching
  root.dataset.sbTheme = theme;
  root.dataset.fx = FX[a.fx] ? a.fx : 'balanced';
  root.dataset.motion = a.motion;
  root.dataset.wall = a.wallpaper;
  applyWallPhase();
  root.dataset.mbar = a.show?.menubar === false ? '0' : '1';
  const s = root.style;
  const accent = p.accent || DEFAULT_SETTINGS.accent;
  s.setProperty('--accent', accent);
  s.setProperty('--accent-fg', accentText(accent));
  s.setProperty('--blur', (a.fx === 'perf' ? 0 : a.blur) + 'px');
  s.setProperty('--sat', String(FX[a.fx]?.sat ?? 1.4));
  s.setProperty('--win-alpha', String(a.winAlpha));
  s.setProperty('--icon', { s: '52px', m: '62px', l: '74px' }[a.iconSize] || '62px');
  s.setProperty('--icon-gap', { s: '6px', m: '14px', l: '22px' }[a.iconGap] || '14px');
  s.setProperty('--dock-icon', { s: '38px', m: '46px', l: '56px' }[a.dockSize] || '46px');
  try { localStorage.setItem('sb-theme', theme); localStorage.setItem('sb-accent', accent); localStorage.setItem('sb-fx', root.dataset.fx); localStorage.setItem('sb-wall', a.wallpaper); } catch {}
}
