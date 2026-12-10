// App icon artwork (3.6.0): one hand-drawn, multi-layer glyph per app on a two-tone tile,
// plus the animated "Aplicaciones" launcher tile. Pure strings, no DOM and no network.
// Glyphs use a 48-unit grid and a few paint classes styled in glass.css:
//   .w white · .w2 white 60 % · .w3 white 30 % · .k ink (deep tile colour) · .a accent
//   .ks / .ws / .as = ink / white / accent strokes.
import { registry } from '../core/registry.js';
import { esc } from '../core/util.js';
import { iconPaths } from '../core/icons.js';

// [light, deep, accent]: tile gradient + the accent used inside the glyph.
const PAL = {
  calendar: ['#ffa06b', '#f2453d', '#f2453d'],
  dashboard: ['#9aaccb', '#4c5a78', '#7dd3fc'],
  summarizer: ['#6bdcff', '#1a8fe3', '#ffd84d', '#ff8fb8'],
  library: ['#86a8ff', '#4a4ce8', '#ffc94d'],
  planner: ['#c9adff', '#7c4dff', '#3ddc84'],
  school: ['#45e3c2', '#0b9384', '#ffcf3f'],
  grades: ['#ffd45c', '#f08a0c', '#7a3a00'],
  flashcards: ['#ff9fd2', '#e23f94', '#e23f94'],
  exams: ['#ff8193', '#dc2f4d', '#2fd47a'],
  retos: ['#42e8df', '#0a86ad', '#ffb21f'],
  errors: ['#ffad66', '#f0531e', '#ef3b3b'],
  notes: ['#ffe680', '#f2ad00', '#ffd23d'],
  projects: ['#f9cf63', '#c07a0a', '#4fd1c5'],
  finance: ['#62e6a0', '#0f9a55', '#ffd23f'],
  chat: ['#8ea2ff', '#9a6bff', '#5b3bd6'],
  assistants: ['#f5b3ff', '#b62ad1', '#6ff0ff'],
  routine: ['#ffd65c', '#ff7a1a', '#fff3a0'],
  workout: ['#b8f25e', '#1f9e46', '#1f9e46'],
  browser: ['#7fd0ff', '#2563eb', '#2563eb'],
  focus: ['#ff7b6b', '#d4243b', '#3ddc84'],
  modules: ['#b2bccf', '#566079', '#5ee0ff'],
  settings: ['#c3c9d6', '#646d80', '#646d80'],
  avisos: ['#ff8a8a', '#e5334b', '#ffd23f'],
  jarvis: ['#5ee7ff', '#0a3d62', '#36d6ff'],
};

const DAYS = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];

// macOS-style full-bleed artwork (3.8.1): these apps get their own tile surface (--tbg) and an
// edge-to-edge drawing with its own colours, like the system apps (white Calendar with a red
// weekday, a reminders-style list, a lined notepad, a clock face, a metal gear).
const MAC = {
  calendar: 'linear-gradient(180deg,#ffffff 0%,#f4f4f7 62%,#e4e4ea 100%)',
  planner: 'linear-gradient(180deg,#ffffff 0%,#f3f3f6 65%,#e3e3e9 100%)',
  notes: 'linear-gradient(180deg,#ffe46b 0%,#ffcf1f 27%,#e9b400 30%,#fffdf6 30.5%,#f6f2e6 100%)',
  focus: 'linear-gradient(180deg,#3a3a3e 0%,#1c1c1f 55%,#0b0b0d 100%)',
  settings: 'linear-gradient(180deg,#a7a7ad 0%,#7b7b82 55%,#55555c 100%)',
  library: 'linear-gradient(180deg,#ffb340 0%,#ff8a00 58%,#f06a00 100%)',
  finance: 'linear-gradient(180deg,#303035 0%,#18181b 60%,#0b0b0d 100%)',
  browser: 'linear-gradient(180deg,#f2f9ff 0%,#d3ebff 60%,#b4dcff 100%)',
  grades: 'linear-gradient(180deg,#ffffff 0%,#f3f3f6 65%,#e3e3e9 100%)',
  routine: 'linear-gradient(180deg,#24418f 0%,#6a52c2 34%,#ff8a65 64%,#ffb259 70.6%,#3d2f6e 70.9%,#241c48 100%)',
  errors: 'linear-gradient(180deg,#ffffff 0%,#f4f4f7 65%,#e4e4ea 100%)',
  projects: 'linear-gradient(180deg,#ffffff 0%,#f2f3f7 65%,#e2e4ea 100%)',
  chat: 'linear-gradient(180deg,#faf8f3 0%,#f1ece2 58%,#e4dccd 100%)',
  dashboard: 'linear-gradient(180deg,#6b7893 0%,#3c4659 58%,#252c3a 100%)',
  summarizer: 'linear-gradient(180deg,#72d5ff 0%,#1f9bff 55%,#0a68ec 100%)',
  school: 'linear-gradient(180deg,#63f0d2 0%,#15b9a1 55%,#0a8473 100%)',
  flashcards: 'linear-gradient(180deg,#ff9fcb 0%,#f2509a 55%,#d02a76 100%)',
  exams: 'linear-gradient(180deg,#ff8f80 0%,#f2484f 55%,#cc2238 100%)',
  retos: 'linear-gradient(180deg,#64e5f2 0%,#17a8ca 55%,#0a72a2 100%)',
  assistants: 'linear-gradient(180deg,#e990ff 0%,#b44ae8 55%,#7a22c8 100%)',
  workout: 'linear-gradient(180deg,#93f07e 0%,#34c759 55%,#1e9944 100%)',
  modules: 'linear-gradient(180deg,#a2adc3 0%,#68748e 55%,#454f66 100%)',
  avisos: 'linear-gradient(180deg,#ff8d83 0%,#f2404f 55%,#c92337 100%)',
  jarvis: 'radial-gradient(circle at 50% 44%,#15406a 0%,#0a1b33 52%,#040a16 100%)',
};
// Claude's spark: tapered rays of slightly different lengths around a small core
const SPARK = [15.4, 12.6, 14.6, 13.1, 15.8, 12.3, 14.9, 13.2, 15.2, 12.7, 14.3].map((l, i, a) => {
  const t = (i / a.length) * Math.PI * 2 - Math.PI / 2 + 0.14;
  return `M${(24 + 2.4 * Math.cos(t)).toFixed(2)} ${(24 + 2.4 * Math.sin(t)).toFixed(2)}L${(24 + l * Math.cos(t)).toFixed(2)} ${(24 + l * Math.sin(t)).toFixed(2)}`;
}).join('');
// gradient helper: «$» is replaced by a per-icon prefix so every SVG owns its gradients (a
// gradient referenced from a hidden window's SVG would otherwise stop painting elsewhere)
const lg = (id, a, b, x2 = 0, y2 = 1) => `<linearGradient id="$${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const TICKS = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2, r1 = i % 3 ? 15.4 : 14, r2 = 16.6; return `M${(24 + r1 * Math.sin(a)).toFixed(2)} ${(25 - r1 * Math.cos(a)).toFixed(2)}L${(24 + r2 * Math.sin(a)).toFixed(2)} ${(25 - r2 * Math.cos(a)).toFixed(2)}`; }).join('');
const MG = {
  calendar: () => { const d = new Date(); return `<text class="mwd" x="24" y="15.2" font-size="8.2" fill="#ff3b30">${DAYS[d.getDay()]}</text><text class="mnum" x="24" y="40.5" font-size="27" fill="#1d1d1f">${d.getDate()}</text>`; },
  planner: () => [['#0a84ff', 14], ['#ff453a', 24], ['#ff9f0a', 34]].map(([c, y]) => `<circle cx="13.5" cy="${y}" r="4.3" fill="${c}"/><circle cx="13.5" cy="${y}" r="1.7" fill="#fff" opacity=".9"/><rect x="21" y="${y - 1.4}" width="${y === 24 ? 14 : 18}" height="2.8" rx="1.4" fill="#c7c7cc"/>`).join('') + '<path d="M21 19h18.5M21 29h18.5" stroke="#e5e5ea" stroke-width="1"/>',
  notes: () => '<g fill="#c9a000" opacity=".55">' + [10, 16, 22, 28, 34, 40].map((x) => `<circle cx="${x - 1}" cy="9" r="1.1"/>`).join('') + '</g><path d="M8 22.5h32M8 28.5h32M8 34.5h32M8 40.5h22" stroke="#d6d2c4" stroke-width="1.2"/><path d="M8 22.5h24" stroke="#8e8a7e" stroke-width="1.8" stroke-linecap="round"/>',
  focus: () => `<circle cx="24" cy="25" r="18" fill="#fff"/><path d="M24 25V10A15 15 0 0 1 37 32.5z" fill="#ff453a" opacity=".22"/><path d="${TICKS}" stroke="#1d1d1f" stroke-width="1.5" stroke-linecap="round"/><path d="M24 25V13.5" stroke="#1d1d1f" stroke-width="2.4" stroke-linecap="round"/><path d="M24 25l8.6 5" stroke="#ff453a" stroke-width="1.6" stroke-linecap="round"/><circle cx="24" cy="25" r="2" fill="#ff453a"/><rect x="21" y="3.2" width="6" height="3" rx="1.2" fill="#d1d1d6"/>`,
  chat: () => `<defs>${lg('s', '#e3896b', '#c4613f')}</defs><path d="${SPARK}" stroke="url(#$s)" stroke-width="3.7" stroke-linecap="round"/><circle cx="24" cy="24" r="3.6" fill="#cf6d4c"/>`,
  dashboard: () => `<defs>${lg('c', '#ffffff', '#e4e8f0')}</defs><ellipse cx="24" cy="42.5" rx="16" ry="1.6" fill="#000" opacity=".25"/><rect x="7" y="7" width="16" height="16" rx="4.5" fill="url(#$c)"/><circle cx="15" cy="15" r="4.6" fill="none" stroke="#dde2eb" stroke-width="2.6"/><circle cx="15" cy="15" r="4.6" fill="none" stroke="#0a84ff" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="20 40" transform="rotate(-90 15 15)"/><rect x="25" y="7" width="16" height="16" rx="4.5" fill="url(#$c)"/><rect x="28.4" y="15.5" width="2.5" height="4.5" rx="1.1" fill="#34c759" opacity=".55"/><rect x="31.9" y="12.5" width="2.5" height="7.5" rx="1.1" fill="#34c759" opacity=".8"/><rect x="35.4" y="10" width="2.5" height="10" rx="1.1" fill="#34c759"/><rect x="7" y="25" width="34" height="16" rx="4.5" fill="url(#$c)"/><path d="M10.5 37.5 16 33l5 2.2 6-5.4 5 2.4 6-4.4V38.5H10.5z" fill="#ff9f0a" opacity=".16"/><path d="M10.5 37.5 16 33l5 2.2 6-5.4 5 2.4 6-4.4" fill="none" stroke="#ff9f0a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  summarizer: () => `<defs>${lg('p', '#ffffff', '#eaf0f7')}${lg('h', '#ffe866', '#f2ae00')}</defs><ellipse cx="23" cy="42.6" rx="13" ry="1.7" fill="#003a8c" opacity=".28"/><path d="M12 6h15l9 9v24.5a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3z" fill="url(#$p)"/><path d="M27 6v6.4a2.6 2.6 0 0 0 2.6 2.6H36z" fill="#c6d4e6"/><rect x="12.4" y="17.6" width="14.5" height="4.8" rx="1.3" fill="#ffe45c" opacity=".9"/><rect x="12.4" y="29.6" width="10.5" height="4.8" rx="1.3" fill="#ff9ec4" opacity=".85"/><path d="M13.5 20h16.5M13.5 26h18.5M13.5 32h12.5M13.5 38h16" stroke="#7a8ba3" stroke-width="1.6" stroke-linecap="round"/><g transform="rotate(34 37 30)"><rect x="33.6" y="17" width="7.2" height="17.5" rx="2" fill="url(#$h)"/><rect x="33.6" y="17" width="7.2" height="4" rx="2" fill="#fff" opacity=".45"/><path d="M34.4 34.5h5.6l-1.3 4.4h-3z" fill="#d99a00"/><rect x="35.6" y="38.9" width="3.2" height="1.7" rx=".6" fill="#ffe45c"/></g>`,
  school: () => `<defs>${lg('t', '#33476f', '#131d33')}${lg('b', '#24345a', '#0e1626')}</defs><ellipse cx="24" cy="41" rx="13" ry="1.9" fill="#023f37" opacity=".32"/><path d="M13 24v8.2c0 3.6 4.9 6.3 11 6.3s11-2.7 11-6.3V24l-11 5.2z" fill="url(#$b)"/><path d="M24 9 4 18.6l20 9.6 20-9.6z" fill="url(#$t)"/><path d="M4.6 18.4 24 9.3l19.4 9.1" fill="none" stroke="#5a6f9f" stroke-width=".8"/><path d="M24 18.6 37 22.4v9.4" fill="none" stroke="#ffcc33" stroke-width="1.6" stroke-linecap="round"/><path d="M35.5 31.4h3l.7 5.8h-4.4z" fill="#ffcc33"/><circle cx="24" cy="18.6" r="1.9" fill="#ffcc33"/>`,
  flashcards: () => `<defs>${lg('c', '#ffffff', '#f2f2f6')}</defs><ellipse cx="25" cy="41.5" rx="14" ry="1.8" fill="#6e0f3a" opacity=".3"/><rect x="8" y="12" width="28" height="20" rx="2.6" fill="#ffd9ea" transform="rotate(-13 22 22)"/><rect x="9" y="11.5" width="28" height="20" rx="2.6" fill="#fff0f6" transform="rotate(-5 23 21.5)"/><g transform="rotate(6 25 27)"><rect x="9.5" y="15" width="31" height="21.5" rx="2.6" fill="url(#$c)"/><path d="M9.5 20.6h31" stroke="#ff4d6d" stroke-width="1.1"/><path d="M13 25.2h24M13 29.4h24M13 33.6h16" stroke="#a9c8ff" stroke-width="1"/><circle cx="35.5" cy="31.5" r="3.6" fill="#ffd60a"/><path d="m35.5 29.4.6 1.4 1.5.1-1.2 1 .4 1.5-1.3-.8-1.3.8.4-1.5-1.2-1 1.5-.1z" fill="#fff"/></g>`,
  exams: () => `<defs>${lg('p', '#ffffff', '#edf0f5')}${lg('g', '#5fe58c', '#1ea852')}</defs><ellipse cx="23" cy="42.5" rx="13" ry="1.7" fill="#6b0716" opacity=".3"/><rect x="9.5" y="6" width="26" height="35" rx="3.2" fill="url(#$p)"/><rect x="13" y="9.4" width="11" height="2.4" rx="1.2" fill="#c3cad6"/>${[16, 23.5, 31].map((y, i) => `<circle cx="15.3" cy="${y}" r="2.5" fill="${i === 1 ? '#2f6bff' : 'none'}" stroke="${i === 1 ? '#2f6bff' : '#b6bfcc'}" stroke-width="1.4"/><path d="M20.5 ${y}h${i === 2 ? 8 : 11}" stroke="#c3cad6" stroke-width="2" stroke-linecap="round"/>`).join('')}<circle cx="35" cy="35" r="8.6" fill="url(#$g)" stroke="#fff" stroke-width="1.4"/><path d="m31.3 35.2 2.6 2.6 5.2-5.5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`,
  retos: () => `<defs>${lg('w', '#ffffff', '#e2f1f7')}${lg('y', '#ffe766', '#ff9500')}</defs><ellipse cx="24" cy="42" rx="14" ry="1.8" fill="#03405e" opacity=".3"/><path d="M9 15.5a3.5 3.5 0 0 1 3.5-3.5H19a4.8 4.8 0 1 1 9 0h6.5a3.5 3.5 0 0 1 3.5 3.5V21a4.8 4.8 0 1 1 0 9v5.5a3.5 3.5 0 0 1-3.5 3.5h-22A3.5 3.5 0 0 1 9 35.5z" fill="url(#$w)"/><path d="M25.8 15.5 16.5 27.5h6.6L21.4 36l9.4-12.4h-6.6z" fill="url(#$y)" stroke="#e07800" stroke-width=".6" stroke-linejoin="round"/>`,
  assistants: () => `<defs>${lg('h', '#ffffff', '#ece3f8')}${lg('f', '#2c1f52', '#120b28')}${lg('a', '#8af5ff', '#18c3e3')}</defs><ellipse cx="24" cy="42.6" rx="14" ry="1.7" fill="#3d0a66" opacity=".32"/><path d="M24 10v4.5" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><circle cx="24" cy="8.4" r="3" fill="url(#$a)"/><rect x="5" y="22" width="4.5" height="10" rx="2.2" fill="#efe4ff"/><rect x="38.5" y="22" width="4.5" height="10" rx="2.2" fill="#efe4ff"/><rect x="8.5" y="14" width="31" height="26" rx="9" fill="url(#$h)"/><rect x="13" y="19.5" width="22" height="14.5" rx="7.2" fill="url(#$f)"/><circle cx="19.4" cy="26.4" r="2.6" fill="#6ff0ff"/><circle cx="28.6" cy="26.4" r="2.6" fill="#6ff0ff"/><circle cx="18.6" cy="25.6" r=".8" fill="#fff"/><circle cx="27.8" cy="25.6" r=".8" fill="#fff"/><path d="M21.6 30.6q2.4 1.5 4.8 0" fill="none" stroke="#6ff0ff" stroke-width="1.2" stroke-linecap="round"/>`,
  workout: () => `<defs>${lg('m', '#eef0f4', '#9aa3b1')}${lg('d', '#555c6c', '#1f232b')}</defs><ellipse cx="24" cy="42" rx="14" ry="1.8" fill="#0b4a1f" opacity=".3"/><g transform="rotate(-38 24 24)"><rect x="13" y="22" width="22" height="4" rx="2" fill="url(#$m)"/><rect x="8.5" y="13" width="6.5" height="22" rx="2.8" fill="url(#$d)"/><rect x="33" y="13" width="6.5" height="22" rx="2.8" fill="url(#$d)"/><rect x="4" y="17" width="4.5" height="14" rx="2.2" fill="#3a404d"/><rect x="39.5" y="17" width="4.5" height="14" rx="2.2" fill="#3a404d"/><rect x="9.6" y="14.2" width="1.6" height="19.6" rx=".8" fill="#fff" opacity=".18"/><rect x="34.1" y="14.2" width="1.6" height="19.6" rx=".8" fill="#fff" opacity=".18"/></g>`,
  modules: () => `<defs>${lg('1', '#74c8ff', '#0a7ff5')}${lg('2', '#80e79a', '#2ebd55')}${lg('3', '#ffc970', '#ff8800')}</defs><ellipse cx="24" cy="42.4" rx="15" ry="1.6" fill="#1d2333" opacity=".3"/><rect x="8" y="8" width="14.5" height="14.5" rx="4.3" fill="url(#$1)"/><rect x="25.5" y="8" width="14.5" height="14.5" rx="4.3" fill="url(#$2)"/><rect x="8" y="25.5" width="14.5" height="14.5" rx="4.3" fill="url(#$3)"/><rect x="25.5" y="25.5" width="14.5" height="14.5" rx="4.3" fill="#fff" opacity=".93"/><path d="M32.75 29v7.5M29 32.75h7.5" stroke="#5b6680" stroke-width="2.4" stroke-linecap="round"/>`,
  avisos: () => `<defs>${lg('b', '#ffffff', '#ffe4e8')}${lg('y', '#ffe766', '#ffae00')}</defs><ellipse cx="24" cy="43" rx="12" ry="1.6" fill="#5c0712" opacity=".3"/><path d="M24 6.5a3 3 0 0 1 3 3v.8a11 11 0 0 1 8 10.6v7.2l3.4 5a1.6 1.6 0 0 1-1.3 2.5H10.9a1.6 1.6 0 0 1-1.3-2.5l3.4-5v-7.2a11 11 0 0 1 8-10.6v-.8a3 3 0 0 1 3-3z" fill="url(#$b)"/><path d="M19.5 38.5h9a4.5 4.5 0 0 1-9 0z" fill="#ffd0d7"/><circle cx="35.5" cy="11.5" r="5.4" fill="url(#$y)" stroke="#fff" stroke-width="1.2"/>`,
  jarvis: () => `<defs><radialGradient id="$c" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#9ff3ff"/><stop offset="1" stop-color="#1fb6e8" stop-opacity="0"/></radialGradient></defs><circle cx="24" cy="24" r="17.5" fill="none" stroke="#36d6ff" stroke-opacity=".35" stroke-width="1"/><circle cx="24" cy="24" r="15" fill="none" stroke="#36d6ff" stroke-width="2.4" stroke-dasharray="15 4.6" stroke-linecap="round" transform="rotate(-80 24 24)"/><circle cx="24" cy="24" r="10.6" fill="none" stroke="#8ff1ff" stroke-width="1.2" stroke-dasharray="2 2.2"/><circle cx="24" cy="24" r="9" fill="url(#$c)"/><circle cx="24" cy="24" r="3.6" fill="#ffffff"/><path d="M24 4.5v3M24 40.5v3M4.5 24h3M40.5 24h3" stroke="#8ff1ff" stroke-width="1.4" stroke-linecap="round"/>`,
  library: () => '<path d="M7 36.5c7-2.5 13-2 17 .5 4-2.5 10-3 17-.5v2c-7-2.5-13-2-17 .5-4-2.5-10-3-17-.5z" fill="#ffe2c2"/><path d="M7 14c7-2.5 13-2 17 1v22c-4-3-10-3.5-17-1z" fill="#fff"/><path d="M41 14c-7-2.5-13-2-17 1v22c4-3 10-3.5 17-1z" fill="#fffaf4"/><path d="M24 15v22" stroke="#000" stroke-opacity=".16" stroke-width="1"/><g stroke="#ffc58a" stroke-width="1.3" stroke-linecap="round" fill="none"><path d="M10.5 19c3.5-1 7-.9 10.5.6M10.5 23.5c3.5-1 7-.9 10.5.6M10.5 28c3.5-1 7-.9 10.5.6"/><path d="M37.5 19c-3.5-1-7-.9-10.5.6M37.5 23.5c-3.5-1-7-.9-10.5.6M37.5 28c-3.5-1-7-.9-10.5.6"/></g>',
  finance: () => '<rect x="6" y="11" width="31" height="21" rx="4" fill="#30d158"/><rect x="6" y="11" width="31" height="9" rx="4" fill="#5fe08a" opacity=".55"/><rect x="10.5" y="17" width="6.5" height="5" rx="1.3" fill="#ffd60a" opacity=".9"/><path d="M10.5 27.5h9M22 27.5h6" stroke="#fff" stroke-opacity=".8" stroke-width="1.8" stroke-linecap="round"/><circle cx="34" cy="33" r="9.5" fill="#ffd60a"/><circle cx="34" cy="33" r="7.3" fill="none" stroke="#e0a800" stroke-width="1.2"/><text class="mcoin" x="34" y="36.7" font-size="10.5" fill="#9a6400">€</text>',
  browser: () => '<circle cx="23" cy="23" r="16.5" fill="#0a84ff"/><path d="M11.6 11.4A16.5 16.5 0 0 1 34.4 11.4 15 15 0 0 0 11.6 11.4z" fill="#fff" opacity=".18"/><g fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="1.5"><ellipse cx="23" cy="23" rx="7.2" ry="16.5"/><path d="M6.5 23h33M9.5 15c8.5 2.6 18.5 2.6 27 0M9.5 31c8.5-2.6 18.5-2.6 27 0"/></g><path d="M30.5 28.5 42 33l-4.8 1.6L35.6 39.4z" fill="#fff" stroke="#1d1d1f" stroke-width="1.2" stroke-linejoin="round"/>',
  grades: () => '<rect x="9" y="26" width="7.5" height="13" rx="2.2" fill="#ff9f0a"/><rect x="20.25" y="18" width="7.5" height="21" rx="2.2" fill="#34c759"/><rect x="31.5" y="10" width="7.5" height="29" rx="2.2" fill="#0a84ff"/><rect x="7" y="40.2" width="34" height="1.6" rx=".8" fill="#c7c7cc"/>',
  routine: () => '<path d="M15 34a9 9 0 0 1 18 0z" fill="#ffe066"/><g stroke="#ffe066" stroke-width="2.2" stroke-linecap="round"><path d="M24 19.5v-4M13.6 23.8l-2.8-2.8M34.4 23.8l2.8-2.8M8.5 31.5H5M39.5 31.5H43"/></g><path d="M16 37.6h16M19.5 40.8h9M22 43.8h4" stroke="#ffcf70" stroke-opacity=".55" stroke-width="1.6" stroke-linecap="round"/>',
  errors: () => '<circle cx="22" cy="26" r="16.5" fill="#ff3b30"/><circle cx="22" cy="26" r="12.4" fill="#fff"/><circle cx="22" cy="26" r="8.4" fill="#ff3b30"/><circle cx="22" cy="26" r="4.5" fill="#fff"/><circle cx="22" cy="26" r="1.9" fill="#ff3b30"/><path d="M22.8 25.2 38 10" stroke="#1d1d1f" stroke-width="2.2" stroke-linecap="round"/><path d="M36.4 6.6l5.6 1.3-1.3 5.6-3.1-1.1-1.1-3.1z" fill="#0a84ff"/>',
  projects: () => '<rect x="6" y="8" width="10.6" height="32" rx="3" fill="#e5e5ea"/><rect x="18.7" y="8" width="10.6" height="32" rx="3" fill="#e5e5ea"/><rect x="31.4" y="8" width="10.6" height="32" rx="3" fill="#e5e5ea"/><rect x="7.6" y="10" width="7.4" height="7" rx="1.6" fill="#ffd60a"/><rect x="7.6" y="19" width="7.4" height="7" rx="1.6" fill="#ff9f0a"/><rect x="20.3" y="10" width="7.4" height="7" rx="1.6" fill="#34c759"/><rect x="20.3" y="19" width="7.4" height="7" rx="1.6" fill="#30b0c7"/><rect x="20.3" y="28" width="7.4" height="7" rx="1.6" fill="#34c759"/><rect x="33" y="10" width="7.4" height="7" rx="1.6" fill="#0a84ff"/>',
  settings: () => `<g transform="translate(24 24) scale(1.12) translate(-24 -24)"><path d="${GEAR}" fill="#e8e8ed"/><path d="${GEAR}" fill="none" stroke="#ffffff" stroke-width=".6" opacity=".9"/><circle cx="24" cy="24" r="10.4" fill="#8e8e93"/><circle cx="24" cy="24" r="8.6" fill="#d1d1d6"/><circle cx="24" cy="24" r="4" fill="#636366"/><circle cx="24" cy="24" r="1.6" fill="#3a3a3c"/></g>`,
};
function gear() {
  const n = 8, ro = 17, ri = 13, pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, w = Math.PI / n;
    for (const [r, t] of [[ri, a - w * 0.62], [ro, a - w * 0.36], [ro, a + w * 0.36], [ri, a + w * 0.62]]) pts.push(`${(24 + r * Math.cos(t)).toFixed(2)} ${(24 + r * Math.sin(t)).toFixed(2)}`);
  }
  return `M${pts.join('L')}Z`;
}
const GEAR = gear();

const G = {
  calendar: () => { const d = new Date(); return `<rect class="w" x="8" y="9" width="32" height="31" rx="7"/><path class="a" d="M8 16a7 7 0 0 1 7-7h18a7 7 0 0 1 7 7v2.5H8z"/><text class="tw" x="24" y="16.4" font-size="6.4">${DAYS[d.getDay()]}</text><text class="tk" x="24" y="35.6" font-size="17">${d.getDate()}</text>`; },
  dashboard: () => '<rect class="w" x="8" y="8" width="15" height="15" rx="4.5"/><circle class="ks" cx="15.5" cy="15.5" r="4" stroke-width="2.6" stroke-dasharray="17 30" transform="rotate(-90 15.5 15.5)"/><rect class="w2" x="25.5" y="8" width="14.5" height="9" rx="3.5"/><rect class="w" x="25.5" y="19.5" width="14.5" height="20.5" rx="4.5"/><rect class="k" x="29" y="31" width="2.6" height="5" rx="1"/><rect class="k" x="32.6" y="27" width="2.6" height="9" rx="1"/><rect class="k" x="36.2" y="23.5" width="2.6" height="12.5" rx="1"/><rect class="w2" x="8" y="25.5" width="15" height="14.5" rx="4.5"/><path class="ks" stroke-width="2" d="M11.5 31h8M11.5 35h5"/>',
  summarizer: () => '<path class="w" d="M13 6h15.5L38 15.5V39a4 4 0 0 1-4 4H13a4 4 0 0 1-4-4V10a4 4 0 0 1 4-4z"/><path class="k" opacity=".25" d="M28.5 6v6.5a3 3 0 0 0 3 3H38z"/><rect class="a" x="12.5" y="18.5" width="17" height="5" rx="2.5" opacity=".9"/><rect class="a2" x="12.5" y="30.5" width="12" height="5" rx="2.5" opacity=".9"/><path class="ks" stroke-width="2.1" d="M14 21h16M14 27h19M14 33h12M14 38.5h17" opacity=".8"/>',
  library: () => '<rect class="w" x="8" y="12" width="7.5" height="26" rx="2"/><path class="ks" stroke-width="1.8" d="M8.5 17h6.5M8.5 33h6.5" opacity=".55"/><rect class="w2" x="17.5" y="16" width="7" height="22" rx="2"/><rect class="a" x="27" y="9" width="7" height="29" rx="2" transform="rotate(14 34 38)"/><path class="ws" stroke-width="1.6" d="M28.6 14.5h4M28.6 18h4" transform="rotate(14 34 38)" opacity=".9"/><rect class="w" x="6" y="38.5" width="36" height="3.5" rx="1.75"/>',
  planner: () => '<rect class="w" x="10" y="9" width="28" height="33" rx="5.5"/><rect class="k" x="17.5" y="5.5" width="13" height="7" rx="3.5"/><circle class="a" cx="17" cy="20.5" r="3.4"/><circle class="a" cx="17" cy="28" r="3.4"/><circle class="ks" cx="17" cy="35.5" r="2.9" stroke-width="1.8" opacity=".5"/><path class="ws" stroke-width="1.8" d="m15.4 20.6 1.2 1.2 2.1-2.4M15.4 28.1l1.2 1.2 2.1-2.4"/><path class="ks" stroke-width="2.3" d="M23.5 20.5h9.5M23.5 28h7.5M23.5 35.5h9.5" opacity=".75"/>',
  school: () => '<path class="w2" d="M12.5 24v7.5c0 3.4 5.2 6.5 11.5 6.5s11.5-3.1 11.5-6.5V24L24 29.2z"/><path class="w" d="M24 9.5 4.5 18.8 24 28l19.5-9.2z"/><path class="as" stroke-width="2" d="M24 18.8 37.5 22v9"/><rect class="a" x="35.8" y="30" width="3.4" height="7" rx="1.6"/><circle class="k" cx="24" cy="18.8" r="2"/>',
  grades: () => '<rect class="w2" x="8.5" y="27" width="8" height="13" rx="2.5"/><rect class="w2" x="20" y="21" width="8" height="19" rx="2.5"/><rect class="w" x="31.5" y="14" width="8" height="26" rx="2.5"/><path class="ws" stroke-width="2.8" d="M9 21.5 19 14.5l7 3.5L38 7.5"/><path class="w" d="M33.5 5.5h6v6z"/>',
  flashcards: () => '<rect class="w3" x="7" y="11" width="23" height="30" rx="4.5" transform="rotate(-14 18.5 26)"/><rect class="w2" x="12" y="9" width="23" height="30" rx="4.5" transform="rotate(-4 23.5 24)"/><rect class="w" x="17" y="7.5" width="23" height="31" rx="4.5" transform="rotate(9 28.5 23)"/><text class="ta" x="28.5" y="29.5" font-size="17" transform="rotate(9 28.5 23)">?</text>',
  exams: () => '<rect class="w" x="9" y="6.5" width="27" height="35" rx="4.5"/><circle class="ks" cx="15.5" cy="15" r="2.7" stroke-width="1.8" opacity=".55"/><circle class="k" cx="15.5" cy="23" r="2.9"/><circle class="ks" cx="15.5" cy="31" r="2.7" stroke-width="1.8" opacity=".55"/><path class="ks" stroke-width="2.2" d="M21 15h10M21 23h8M21 31h6" opacity=".6"/><circle class="a" cx="35.5" cy="35.5" r="8.5"/><path class="ws" stroke-width="2.8" d="m31.6 35.6 2.6 2.6 5-5.4"/>',
  retos: () => '<path class="w" d="M9 15.5a3.5 3.5 0 0 1 3.5-3.5H19a4.8 4.8 0 1 1 9 0h6.5a3.5 3.5 0 0 1 3.5 3.5V21a4.8 4.8 0 1 1 0 9v5.5a3.5 3.5 0 0 1-3.5 3.5h-22A3.5 3.5 0 0 1 9 35.5z"/><path class="a" d="M25.8 15.5 16.5 27.5h6.6L21.4 36l9.4-12.4h-6.6z"/>',
  errors: () => '<circle class="w" cx="22" cy="26.5" r="15.5"/><circle class="a" cx="22" cy="26.5" r="11"/><circle class="w" cx="22" cy="26.5" r="6.6"/><circle class="a" cx="22" cy="26.5" r="2.6"/><path class="ks" stroke-width="2.8" d="M22.6 25.9 37 11.5"/><path class="k" d="m34.3 8.6 1.6 4.4 4.4 1.6 3.4-3.4-4-1-1-4z"/>',
  notes: () => '<rect class="w" x="9" y="9" width="29" height="32" rx="5.5"/><path class="a" d="M9 14.5A5.5 5.5 0 0 1 14.5 9h18a5.5 5.5 0 0 1 5.5 5.5v3H9z"/><path class="ws" stroke-width="2.4" d="M15 6.5v5M21 6.5v5M27 6.5v5M33 6.5v5"/><path class="ks" stroke-width="2.1" d="M14 24h19M14 30h19M14 36h10" opacity=".45"/><path class="k" d="m30.6 37.4 9.6-9.6a2.3 2.3 0 0 1 3.2 3.2l-9.6 9.6-4.4 1.2z"/>',
  projects: () => '<rect class="w3" x="7" y="8" width="34" height="33" rx="6"/><rect class="w" x="10.5" y="12" width="8" height="10" rx="2.2"/><rect class="w2" x="10.5" y="24" width="8" height="7" rx="2.2"/><rect class="a" x="20" y="12" width="8" height="15" rx="2.2"/><rect class="w" x="29.5" y="12" width="8" height="6.5" rx="2.2"/><rect class="w2" x="29.5" y="20.5" width="8" height="10" rx="2.2"/><rect class="w2" x="29.5" y="32.5" width="8" height="5" rx="2.2"/>',
  finance: () => '<rect class="w2" x="12" y="8" width="21" height="13" rx="2.6" transform="rotate(-12 22.5 14.5)"/><path class="w" d="M7 18a4.5 4.5 0 0 1 4.5-4.5h23A4.5 4.5 0 0 1 39 18v18a4.5 4.5 0 0 1-4.5 4.5h-23A4.5 4.5 0 0 1 7 36z"/><path class="k" d="M29 22.5h12v10H29a5 5 0 0 1 0-10z"/><circle class="w" cx="30" cy="27.5" r="2.1"/><circle class="a" cx="37.5" cy="10.5" r="6.2"/><path class="ks" stroke-width="1.6" d="M39.4 8.4a3 3 0 1 0 0 4.2M34.6 9.9h3.4M34.6 11.4h3.4" opacity=".7"/>',
  chat: () => '<path class="w2" d="M22 6.5h13.5a6.5 6.5 0 0 1 6.5 6.5v7.5a6.5 6.5 0 0 1-6 6.5v4.5L30.6 27H22a6.5 6.5 0 0 1-6.5-6.5V13A6.5 6.5 0 0 1 22 6.5z"/><path class="w" d="M12.5 16.5h16A6.5 6.5 0 0 1 35 23v8a6.5 6.5 0 0 1-6.5 6.5H18.3l-6.1 4.8V37.4A6.5 6.5 0 0 1 6 31v-8a6.5 6.5 0 0 1 6.5-6.5z"/><path class="a" d="M20.5 20.8c.6 3.4 1.6 4.4 5 5-3.4.6-4.4 1.6-5 5-.6-3.4-1.6-4.4-5-5 3.4-.6 4.4-1.6 5-5z"/>',
  assistants: () => '<path class="ws" stroke-width="2.4" d="M24 9.5V15"/><circle class="a" cx="24" cy="8" r="3.2"/><rect class="w2" x="4.5" y="22" width="4.5" height="10" rx="2.25"/><rect class="w2" x="39" y="22" width="4.5" height="10" rx="2.25"/><rect class="w" x="8.5" y="14.5" width="31" height="25" rx="9"/><rect class="k" x="13.5" y="20" width="21" height="13" rx="6.5"/><circle class="a" cx="19.5" cy="26.5" r="2.6"/><circle class="a" cx="28.5" cy="26.5" r="2.6"/>',
  routine: () => '<path class="a" d="M13 31a11 11 0 0 1 22 0z"/><path class="ws" stroke-width="2.8" d="M24 11v4.5M10.6 16.6l3.2 3.2M37.4 16.6l-3.2 3.2M5.5 27.5h4M38.5 27.5h4"/><rect class="w" x="6" y="32.5" width="36" height="3.5" rx="1.75"/><rect class="w2" x="13" y="39" width="22" height="3" rx="1.5"/>',
  workout: () => '<g transform="rotate(-38 24 24)"><rect class="w2" x="14" y="21.8" width="20" height="4.4" rx="2.2"/><rect class="w" x="8.5" y="13" width="6.5" height="22" rx="2.8"/><rect class="w2" x="4" y="17" width="4.5" height="14" rx="2.2"/><rect class="w" x="33" y="13" width="6.5" height="22" rx="2.8"/><rect class="w2" x="39.5" y="17" width="4.5" height="14" rx="2.2"/></g>',
  browser: () => '<circle class="w" cx="23" cy="23" r="16"/><g class="ks" stroke-width="2" opacity=".75"><ellipse cx="23" cy="23" rx="7" ry="16"/><path d="M7 23h32M9.5 15h27M9.5 31h27"/></g><path class="a" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" d="M29 27.5 42 32.8l-5.6 1.9-1.9 5.6z"/>',
  focus: () => '<rect class="w" x="20" y="5" width="8" height="4.5" rx="2"/><path class="ws" stroke-width="3" d="m35.5 12.5 2.6-2.6"/><circle class="w" cx="24" cy="27" r="15.5"/><path class="a" d="M24 27V15.5A11.5 11.5 0 1 1 13.4 31.4z"/><circle class="k" cx="24" cy="27" r="2.4"/>',
  modules: () => '<rect class="w" x="8" y="8" width="14.5" height="14.5" rx="4.2"/><rect class="w" x="8" y="25.5" width="14.5" height="14.5" rx="4.2"/><rect class="w2" x="25.5" y="25.5" width="14.5" height="14.5" rx="4.2"/><path class="ks" stroke-width="2.4" d="M32.75 29v7.5M29 32.75h7.5"/><rect class="a" x="25.5" y="8" width="14.5" height="14.5" rx="4.2" transform="rotate(14 32.75 15.25)"/>',
  settings: () => `<path class="w" d="${GEAR}"/><circle class="k" cx="24" cy="24" r="7.2"/><circle class="w2" cx="24" cy="24" r="3.2"/>`,
  avisos: () => '<path class="w" d="M24 6.5a3 3 0 0 1 3 3v.8a11 11 0 0 1 8 10.6v7.2l3.4 5a1.6 1.6 0 0 1-1.3 2.5H10.9a1.6 1.6 0 0 1-1.3-2.5l3.4-5v-7.2a11 11 0 0 1 8-10.6v-.8a3 3 0 0 1 3-3z"/><path class="w2" d="M19.5 38.5h9a4.5 4.5 0 0 1-9 0z"/><circle class="a" cx="35.5" cy="11.5" r="5"/>',
};
// specialised chats: a speech bubble with the specialist's own symbol inside
const bubble = (name) => `<path class="w" d="M13 8h22a7 7 0 0 1 7 7v13a7 7 0 0 1-7 7H22l-8 6.5V35h-1a7 7 0 0 1-7-7V15a7 7 0 0 1 7-7z"/><g class="ks" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" transform="translate(13.2 10.7) scale(.9)">${iconPaths(name)}</g>`;

let seq = 0;
// small inline Claude mark (desktop heading, menu bar, dynamic island)
export const claudeMark = (size = 14) => `<svg class="claude-mark" viewBox="5 5 38 38" width="${size}" height="${size}" aria-hidden="true"><path d="${SPARK}" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="24" cy="24" r="3.8" fill="currentColor"/></svg>`;
export const hasGlyph = (key) => !!(G[key] || String(key).startsWith('chat:'));
export function glyph(key) {
  if (MG[key]) { const u = 'i' + (++seq) + '_'; return `<svg class="ag af" viewBox="0 0 48 48" aria-hidden="true">${MG[key]().replace(/\$/g, u)}</svg>`; }
  const body = G[key] ? G[key]() : String(key).startsWith('chat:') ? bubble(key.slice(5)) : '';
  return body ? `<svg class="ag" viewBox="0 0 48 48" aria-hidden="true">${body}</svg>` : '';
}

const defaultColor = (key) => (key === 'avisos' ? '#f05d6c' : registry.get(key)?.color);
// style vars for a tile: the tuned palette when the colour is the default one, a derived one otherwise
export function tileStyle(key, color) {
  const p = PAL[key];
  const own = p && (!color || !defaultColor(key) || color.toLowerCase() === defaultColor(key).toLowerCase());
  // macOS-style surfaces keep their look whatever accent the app has (the drawing is the identity)
  if (MAC[key]) return `--c:${p[1]};--c1:${p[0]};--c2:${p[1]};--a:${p[2]};--tbg:${MAC[key]};`;
  return own ? `--c:${p[1]};--c1:${p[0]};--c2:${p[1]};--a:${p[2]};${p[3] ? `--a2:${p[3]};` : ''}` : `--c:${esc(color || '#8ea2ff')};`;
}

// Full tile markup. key = app id, 'chat:<icon>' or 'avisos'; fallback = stroke icon html.
export function appTile(key, { color, fallback = '', cls = '', extra = '', css = '' } = {}) {
  const g = key ? glyph(key) : '';
  return `<div class="app-tile${g ? ' g' : ''}${key === 'chat' ? ' t-chat' : ''}${cls ? ' ' + cls : ''}" style="${g ? tileStyle(key, color) : `--c:${esc(color || '#8ea2ff')};`}${css}">${g || fallback}${extra}</div>`;
}

// Which artwork a desktop item uses (custom icons chosen by the user always win).
export function itemKey(x, specialistIcon) {
  if (x.type === 'app') return x.icon ? null : x.app;
  if (x.type === 'link' && x.app === 'chat' && x.params?.profile) return x.icon && x.icon !== specialistIcon ? null : 'chat:' + (specialistIcon || 'chat');
  if (x.type === 'action' && x.action === 'notifications') return x.icon && x.icon !== 'bell' ? null : 'avisos';
  return null;
}

// "Aplicaciones" launcher: 3×3 of real app colours that breathe at rest and spread on hover.
export function launcherTile(ids) {
  const cols = ids.slice(0, 9).map((id) => PAL[id]?.[1] || registry.get(id)?.color || '#8ea2ff');
  while (cols.length < 9) cols.push('rgba(255,255,255,.55)');
  return `<div class="app-tile lnch"><span class="ln-grid">${cols.map((c, i) => `<i style="--d:${c};--n:${(i % 3) + Math.floor(i / 3)}"></i>`).join('')}</span></div>`;
}
