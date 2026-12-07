// UniversalSearch: one box for local search, commands and Claude.
// Local intents are resolved deterministically (no AI): open apps/chats/folders/
// projects, search, "¿qué tengo hoy/mañana?", "crea un evento mañana a las 17:00",
// next exams, calendar conflicts. Anything else → "Preguntar a Claude".
import { registry } from '../core/registry.js';
import { store } from '../core/store.js';
import { norm, esc, fmtTime, fmtDue, DAY, startOfDay, cap } from '../core/util.js';
import * as search from '../core/search.js';
import * as cal from '../core/calendar.js';
import { parseWhen } from '../core/when.js';
import { SPECIALISTS } from './apps.js';
import * as wm from './wm.js';

const OPEN_RE = /^(abre|abrir|ábreme|abreme|ir a|ve a|muestra|muéstrame|muestrame|enséñame|enseñame|lanza|inicia)\s+(?:el\s+|la\s+|los\s+|las\s+|mi\s+|mis\s+|un\s+|una\s+)?(.+)$/i;
const CREATE_RE = /^(crea|crear|añade|añadir|anade|pon|apunta|programa|agenda|agendar|nuevo|nueva)\b/i;
const AGENDA_RE = /\b(qu[eé]\s+tengo|qu[eé]\s+hay|mi\s+agenda|agenda\s+de)\b/i;

function targets(text) {
  const q = norm(text).replace(/^chat\s+(de|con)\s+/, '').trim();
  const out = [];
  for (const m of registry.all().filter((x) => x.enabled)) if (norm(m.name).includes(q) || q.includes(norm(m.name)) || m.route === q || m.id === q) out.push({ icon: m.icon, label: `Abrir ${m.name}`, sub: 'Aplicación', run: () => wm.open(m.id) });
  for (const s of SPECIALISTS) if (norm(s.name).includes(q) || q.includes(norm(s.name))) out.push({ icon: s.icon, label: `Abrir chat de ${s.name}`, sub: 'Chat con Claude', run: () => wm.open('chat', { profile: s.id, action: 'new' }) });
  for (const f of (store.meta('desktop', { items: [] }).items || []).filter((x) => x.type === 'folder')) if (norm(f.name).includes(q)) out.push({ icon: 'folder', label: `Abrir carpeta ${f.name}`, sub: 'Escritorio', run: () => import('./desktop.js').then((d) => d.openFolder(f.id)) });
  if (store.kinds.has('projects') && store.col('projects').loaded) for (const p of store.col('projects').all()) if (norm(p.name).includes(q) || q.includes(norm(p.name))) out.push({ icon: 'kanban', label: `Abrir proyecto ${p.name}`, sub: 'Proyectos', run: () => wm.open('projects', { id: p.id }) });
  if (/proyecto.*empresa|empresa/.test(q) && registry.enabled('projects')) out.push({ icon: 'briefcase', label: 'Abrir proyectos de empresa', sub: 'Proyectos', run: () => wm.open('projects', { area: 'empresa' }) });
  return out;
}

function agendaCard(text) {
  const w = parseWhen(text) || { start: startOfDay(), end: startOfDay() + DAY };
  let from = startOfDay(w.start), to = from + DAY;
  if (/semana/i.test(text)) { from = startOfDay(); to = from + 7 * DAY; }
  const evs = cal.events(from, to);
  const tasks = registry.enabled('planner') && store.col('tasks').loaded ? store.col('tasks').all().filter((t) => t.status !== 'done' && t.due && t.due < to && t.due >= from - (from === startOfDay() ? 365 * DAY : 0)) : [];
  const label = /semana/i.test(text) ? 'Esta semana' : cap(new Date(from).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }));
  const lines = [...evs.map((e) => `<div class="mini-row"><i class="swatch" style="background:${esc(e.color)}"></i><span class="grow">${esc(e.title)}</span><span class="s">${e.allDay ? (/semana/i.test(text) ? fmtDue(e.start) : 'todo el día') : (/semana/i.test(text) ? fmtDue(e.start) + ' ' : '') + fmtTime(e.start)}</span></div>`), ...tasks.filter((t) => !evs.some((e) => e.key === 't:' + t.id)).map((t) => `<div class="mini-row">${'☐'}<span class="grow">${esc(t.title)}</span><span class="s">${fmtDue(t.due)}</span></div>`)];
  return { html: `<div class="glass-card omni-card"><div class="wg-t"><span>${esc(label)}</span><span>${lines.length}</span></div>${lines.join('') || '<div class="wg-sub">No tienes nada apuntado.</div>'}</div>`, from };
}

export function resolve(q) {
  const text = q.trim();
  const items = [];
  let card = '';
  if (!text) return { items: defaults(), card };
  const o = text.match(OPEN_RE);
  if (o) items.push(...targets(o[2]));
  if (AGENDA_RE.test(text) || /^(hoy|mañana|manana)\??$/i.test(text)) {
    const c = agendaCard(text);
    card = c.html;
    items.push({ icon: 'calendar', label: 'Ver en el calendario', sub: 'Calendario', run: () => wm.open('calendar', { date: c.from, view: /semana/i.test(text) ? 'week' : 'day' }) });
  }
  if (CREATE_RE.test(text)) {
    const w = parseWhen(text);
    if (w) {
      const when = w.allDay ? new Date(w.start).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' }) : `${new Date(w.start).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })} ${fmtTime(w.start)}–${fmtTime(w.end)}`;
      items.unshift({ icon: 'plus', label: `Crear «${w.title || 'Evento'}» · ${when}`, sub: 'Calendario (revisa antes de guardar)', run: () => wm.open('calendar', { create: { title: w.title || 'Evento', start: w.start, end: w.end, allDay: w.allDay }, date: w.start }) });
    }
  }
  if (/pr[oó]ximos?\s+ex[aá]menes|mis\s+ex[aá]menes/i.test(text) && registry.enabled('planner')) {
    const list = store.col('exams').loaded ? store.col('exams').all().filter((x) => x.date >= startOfDay()).sort((a, b) => a.date - b.date) : [];
    card = `<div class="glass-card omni-card"><div class="wg-t"><span>Próximos exámenes</span><span>${list.length}</span></div>${list.map((x) => `<div class="mini-row"><span class="grow">${esc(x.title)}</span><span class="s">${fmtDue(x.date)}</span></div>`).join('') || '<div class="wg-sub">No hay exámenes próximos.</div>'}</div>`;
    items.push({ icon: 'exam', label: 'Abrir planificador de exámenes', sub: 'Planificador', run: () => wm.open('planner', { view: 'plan' }) });
  }
  if (/conflicto/i.test(text)) {
    const list = cal.conflicts(startOfDay(), startOfDay() + 14 * DAY);
    card = `<div class="glass-card omni-card"><div class="wg-t"><span>Conflictos (14 días)</span><span>${list.length}</span></div>${list.map((e) => `<div class="mini-row"><span class="grow">${esc(e.title)}</span><span class="s">${fmtDue(e.start)} ${fmtTime(e.start)}</span></div>`).join('') || '<div class="wg-sub">Sin solapamientos.</div>'}</div>`;
  }
  const sq = text.replace(/^(busca|buscar|búscame|buscame|encuentra)\s+(mis\s+|los\s+|las\s+|el\s+|la\s+)?/i, '').replace(/^(apuntes|notas|documentos)\s+(de|sobre)\s+/i, '');
  for (const r of search.search(sq, 12)) items.push({ icon: r.p.icon, label: r.title, sub: r.p.label + (r.sub ? ' · ' + r.sub : ''), run: () => wm.open(r.p.module.id, r.p.params(r.x)) });
  if (!o) items.push(...targets(text).slice(0, 4));
  items.push({ icon: 'chat', label: `Preguntar a Claude: «${text.slice(0, 60)}»`, sub: 'Chat · Todo el SO', claude: true, run: () => wm.open('chat', { profile: 'so', action: 'new', text }) });
  const seen = new Set();
  return { items: items.filter((i) => !seen.has(i.label) && seen.add(i.label)).slice(0, 14), card };
}

function defaults() {
  return [
    { icon: 'calendar', label: 'Abrir el calendario', sub: 'Calendario', run: () => wm.open('calendar') },
    { icon: 'chat', label: 'Nuevo chat con Claude', sub: 'Chats', run: () => wm.open('chat', { action: 'new' }) },
    { icon: 'feather', label: 'Nueva chuleta', sub: 'Chuletas y resúmenes', run: () => wm.open('summarizer', { action: 'new', mode: 'chuleta' }) },
    { icon: 'note', label: 'Nuevo resumen', sub: 'Chuletas y resúmenes', run: () => wm.open('summarizer', { action: 'new', mode: 'resumen' }) },
    { icon: 'graduation', label: 'Apuntar nota o deberes', sub: 'Notas y deberes', run: () => wm.open('school') },
  ].filter((x) => !x.sub || true);
}
export const warm = () => search.warm().catch(() => {});
