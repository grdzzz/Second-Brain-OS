// Subjects (asignaturas): shared across all modules.
import { store } from './store.js';
import { esc } from './util.js';
import { formDialog } from './ui.js';

const COLORS = ['#3fb68b', '#4c8dff', '#8b7cf6', '#e5559a', '#f26b3a', '#e6b422', '#14b8c4', '#94a3b8'];
const col = () => store.col('subjects');
export const subjects = () => col().all().sort((a, b) => a.name.localeCompare(b.name));
export const subject = (id) => col().get(id);
export const subjectName = (id) => subject(id)?.name || '';
export const subjectColor = (id) => subject(id)?.color || 'var(--text3)';
export const subjectChip = (id) => (id && subject(id) ? `<span class="chip"><i class="swatch" style="background:${esc(subjectColor(id))}"></i>${esc(subjectName(id))}</span>` : '');
export const subjectOptions = (sel, none = 'Sin asignatura') => [['', none], ...subjects().map((s) => [s.id, s.name])].map(([v, l]) => `<option value="${esc(v)}" ${v === (sel || '') ? 'selected' : ''}>${esc(l)}</option>`).join('');
export const subjectPairs = (none = 'Sin asignatura') => [['', none], ...subjects().map((s) => [s.id, s.name])];

export async function createSubject() {
  const v = await formDialog('Nueva asignatura', [
    { id: 'name', label: 'Nombre', required: true, placeholder: 'p. ej. Biología' },
    { id: 'color', label: 'Color', type: 'color', value: COLORS[subjects().length % COLORS.length] },
  ], { ok: 'Crear' });
  if (!v) return null;
  return col().put({ name: v.name.trim(), color: v.color });
}
