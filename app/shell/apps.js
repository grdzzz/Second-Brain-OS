// App identity (color/category), badges from real data, default desktop layout
// and the specialized Claude chats. Pure data + small helpers (no DOM).
import { registry } from '../core/registry.js';
import { store } from '../core/store.js';
import { dayKey, startOfDay, DAY } from '../core/util.js';

export const CATEGORIES = {
  estudios: { name: 'Estudios', color: '#5b8cff' },
  herramientas: { name: 'Herramientas', color: '#a78bfa' },
  empresa: { name: 'Empresa y proyectos', color: '#e8b04b' },
  finanzas: { name: 'Finanzas', color: '#34c77b' },
  sistema: { name: 'Sistema', color: '#7c879f' },
  personal: { name: 'Personal', color: '#e879a7' },
};
export const appColor = (id) => registry.get(id)?.color || CATEGORIES[registry.get(id)?.category]?.color || '#8ea2ff';

// Specialized chats: each has its own instructions and the subset of OS tools it may use.
export const SPECIALISTS = [
  { id: 'so', name: 'Todo el SO', icon: 'grid', color: '#8ea2ff', tools: '*', instructions: 'Eres el asistente central del sistema operativo personal del estudiante. Tienes herramientas para consultar y modificar su calendario, tareas, exámenes, sesiones de estudio, documentos, notas, proyectos y finanzas. Consulta siempre los datos con las herramientas antes de responder sobre ellos; nunca inventes eventos, tareas ni datos guardados.' },
  { id: 'calendario', name: 'Calendario', icon: 'calendar', color: '#fb7a45', tools: ['now', 'list_events', 'check_conflicts', 'create_event', 'move_event', 'delete_event', 'list_tasks', 'list_exams', 'list_study_sessions', 'replan_study', 'open_app'], instructions: 'Eres el planificador del estudiante. Organizas su agenda con sus eventos, exámenes, tareas y sesiones de estudio reales (consúltalos con las herramientas). Propón horarios realistas con descansos y avisa de conflictos.' },
  { id: 'estudios', name: 'Estudios', icon: 'graduation', color: '#a78bfa', tools: ['now', 'list_exams', 'list_tasks', 'create_task', 'list_study_sessions', 'replan_study', 'list_documents', 'open_summarizer', 'search', 'open_app', 'create_event'], instructions: 'Eres el tutor de estudio. Ayudas a preparar exámenes y entregas con sus datos reales (exámenes, tareas, documentos). Explica claro y concreto.' },
  { id: 'chuletas', name: 'Chuletas', icon: 'feather', color: '#38bdf8', tools: ['list_documents', 'open_summarizer', 'search', 'open_app'], instructions: 'Ayudas a crear chuletas y resúmenes manuscritos. Para generarlos usa open_summarizer con los documentos adecuados y el número de páginas que pida: el generador especializado valida el espacio de cada página.' },
  { id: 'ciber', name: 'Ciberseguridad', icon: 'shield', color: '#22c3a6', tools: ['now', 'search', 'create_note', 'list_projects', 'add_milestone', 'list_events', 'create_event', 'open_app'], instructions: 'Eres un mentor de ciberseguridad (ética, defensiva, formativa). Explicas conceptos, laboratorios legales y planes de aprendizaje, y puedes guardarlos como notas o hitos de proyecto.' },
  { id: 'empresa', name: 'Empresa', icon: 'briefcase', color: '#e8b04b', tools: ['now', 'list_projects', 'add_milestone', 'list_events', 'create_event', 'finance_summary', 'create_note', 'open_app'], instructions: 'Eres un consultor de negocio para un estudiante que está montando su empresa. Usa sus proyectos, hitos y finanzas reales. Sé práctico y concreto.' },
  { id: 'ideas', name: 'Ideas', icon: 'bulb', color: '#c084fc', tools: ['create_note', 'search', 'open_app'], instructions: 'Eres un compañero de lluvia de ideas. Ayudas a desarrollar, ordenar y priorizar ideas; guarda las buenas como notas si el estudiante lo pide.' },
  { id: 'ingles', name: 'Inglés', icon: 'globe', color: '#34c77b', tools: ['now', 'list_events', 'create_event', 'create_note'], instructions: 'Eres profesor de inglés (nivel B1-B2). Practica conversación, corrige errores con explicación breve y propone ejercicios. Puedes programar sesiones de inglés en el calendario.' },
  { id: 'finanzas', name: 'Finanzas', icon: 'wallet', color: '#34d399', tools: ['now', 'finance_summary', 'add_movement', 'open_app'], instructions: 'Ayudas a llevar las finanzas personales con los movimientos reales registrados. No des consejos de inversión personalizados de alto riesgo; explica con claridad.' },
  { id: 'avisos', name: 'Avisos', icon: 'bell', color: '#f05d6c', tools: ['now', 'list_notifications', 'list_events', 'list_tasks', 'list_exams'], instructions: 'Resumes los avisos, entregas y próximos eventos del estudiante a partir de sus datos reales, ordenados por urgencia.' },
];
export const specialist = (id) => SPECIALISTS.find((s) => s.id === id) || SPECIALISTS[0];

// Default desktop: apps + folders (+ shortcuts to specialized chats / filtered apps).
export function defaultDesktop() {
  const has = (id) => registry.get(id);
  const app = (id, extra = {}) => (has(id) ? { id: 'i_' + id, type: 'app', app: id, ...extra } : null);
  const chat = (sp) => ({ id: 'i_chat_' + sp, type: 'link', app: 'chat', params: { profile: sp }, name: 'Chat ' + specialist(sp).name, icon: specialist(sp).icon, color: specialist(sp).color });
  const folder = (id, name, color, items) => ({ id, type: 'folder', name, color, items: items.filter(Boolean) });
  return [
    app('chat', { name: 'Chats con Claude' }),
    app('calendar'),
    folder('f_estudios', 'Estudios', '#5b8cff', [app('summarizer'), app('library'), app('school'), app('planner'), app('flashcards'), app('exams'), app('errors'), app('notes')]),
    folder('f_finanzas', 'Finanzas', '#34c77b', [app('finance'), chat('finanzas')]),
    folder('f_personal', 'Personal', '#e879a7', [app('focus'), app('projects'), chat('ingles'), chat('ideas'), app('assistants')]),
    folder('f_sistema', 'Sistema', '#7c879f', [app('settings'), app('modules'), app('dashboard', { name: 'Panel clásico' })]),
    { id: 'i_avisos', type: 'action', action: 'notifications', name: 'Avisos', icon: 'bell', color: '#f05d6c' },
  ].filter(Boolean);
}

// Badges from loaded data only (never forces loads; updates when data arrives).
// A badge shows the items NOT YET SEEN: opening the app marks the current ones as seen
// (meta 'badgeSeen'), so a badge can always be cleared and only comes back for new items.
export function badgeItems(id) {
  if (!id || !registry.enabled(id)) return [];
  const col = (k) => (store.col(k).loaded ? store.col(k).all() : []);
  const tomorrow = dayKey(Date.now() + DAY);
  if (id === 'school') return col('homework').filter((h) => h.status === 'pending' && h.date && h.date <= tomorrow).map((h) => `${h.id}@${h.date}`);
  if (id === 'planner') {
    const goneHw = new Set(col('homework').filter((h) => h.status === 'gone' && h.eventId).map((h) => h.eventId));
    return col('tasks').filter((t) => t.status !== 'done' && !t.linkGone && !(t.eventId && goneHw.has(t.eventId)) && t.due && t.due < startOfDay() + 2 * DAY).map((t) => `${t.id}@${dayKey(t.due)}`);
  }
  if (id === 'flashcards') return col('cards').filter((c) => c.srs?.last && (c.srs.due || 0) <= Date.now()).map((c) => `${c.id}@${dayKey(c.srs.due || 0)}`);
  if (id === 'calendar') return col('exams').filter((x) => x.date >= startOfDay() && x.date < startOfDay() + 3 * DAY).map((x) => x.id);
  return [];
}
const seen = () => store.meta('badgeSeen', {});
export function markSeen(id) {
  const items = badgeItems(id);
  const cur = seen()[id] || [];
  if (items.every((x) => cur.includes(x)) && cur.length <= items.length + 50) return false;
  store.setMeta('badgeSeen', { [id]: [...new Set([...cur.filter((x) => items.includes(x)), ...items])] });
  return true;
}
export function badgeFor(item, unread = 0) {
  if (item.type === 'folder') return (item.items || []).reduce((a, x) => a + badgeFor(x, unread), 0);
  if (item.type === 'action' && item.action === 'notifications') return unread;
  const s = new Set(seen()[item.app] || []);
  return badgeItems(item.app).filter((x) => !s.has(x)).length;
}
