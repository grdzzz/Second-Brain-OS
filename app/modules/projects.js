// Projects: business, cybersecurity or personal projects with dated milestones.
// Milestones appear in the calendar (CalendarProvider reads them — no copies).
import { store } from '../core/store.js';
import { icon } from '../core/icons.js';
import { on, toast, modal, confirmDialog, empty, fieldHtml, readFields, scheduler } from '../core/ui.js';
import { esc, uid, fmtDue, parseDayKey, bus } from '../core/util.js';
import * as cal from '../core/calendar.js';

const col = () => store.col('projects');
const AREAS = () => cal.cats().filter((c) => ['empresa', 'ciber', 'personal', 'estudio', 'ingles', 'deporte'].includes(c.id) || c.custom);
let el, ctx, offs = [];
const st = { area: '', sel: null };
const progress = (p) => { const ms = p.milestones || []; return ms.length ? Math.round((ms.filter((m) => m.done).length / ms.length) * 100) : 0; };
const STATUS = [['active', 'Activo'], ['paused', 'En pausa'], ['done', 'Terminado'], ['archived', 'Archivado']];

async function edit(p = {}) {
  const F = [
    { id: 'name', label: 'Nombre', value: p.name || '', required: true },
    { id: 'area', label: 'Área (capa del calendario)', type: 'select', value: p.area || st.area || 'empresa', options: AREAS().map((c) => [c.id, c.name]) },
    { id: 'status', label: 'Estado', type: 'select', value: p.status || 'active', options: STATUS },
    { id: 'goal', label: 'Objetivo / hito principal', value: p.goal || '' },
    { id: 'description', label: 'Descripción', type: 'textarea', rows: 3, value: p.description || '' },
    { id: 'links', label: 'Enlaces (https, uno por línea)', type: 'textarea', rows: 2, value: (p.links || []).join('\n') },
  ];
  const { value } = await modal({
    title: p.id ? 'Editar proyecto' : 'Nuevo proyecto', wide: true, body: `<div class="form-grid">${F.map(fieldHtml).join('')}</div>`,
    actions: [...(p.id ? [{ label: 'Eliminar', kind: 'danger', value: 'delete' }] : []), { label: 'Cancelar', value: null }, { label: 'Guardar', kind: 'primary', value: (w) => readFields(w, F) }],
  });
  if (value === 'delete') { if (await confirmDialog(`Se eliminará «${p.name}» y sus hitos.`, { danger: true, ok: 'Eliminar' })) { col().remove(p.id); st.sel = null; render(); bus.emit('calendar:change'); } return; }
  if (!value) return;
  if (!value.name.trim()) return toast('El proyecto necesita un nombre.', 'error');
  const saved = col().put({ ...p, ...value, name: value.name.trim(), links: value.links.split('\n').map((l) => l.trim()).filter((l) => /^https:\/\//.test(l)), milestones: p.milestones || [] });
  st.sel = saved.id; render(); bus.emit('calendar:change');
}
async function milestone(p, m = {}) {
  const F = [{ id: 'title', label: 'Hito', value: m.title || '', required: true }, { id: 'date', label: 'Fecha (aparece en el calendario)', type: 'date', value: m.date || '' }];
  const { value } = await modal({ title: m.id ? 'Editar hito' : 'Nuevo hito', body: `<div class="form-grid">${F.map(fieldHtml).join('')}</div>`, actions: [...(m.id ? [{ label: 'Eliminar', kind: 'danger', value: 'delete' }] : []), { label: 'Cancelar', value: null }, { label: 'Guardar', kind: 'primary', value: (w) => readFields(w, F) }] });
  if (!value) return;
  const cur = col().get(p.id);
  let ms = cur.milestones || [];
  if (value === 'delete') ms = ms.filter((x) => x.id !== m.id);
  else if (!value.title.trim()) return toast('El hito necesita un título.', 'error');
  else ms = m.id ? ms.map((x) => (x.id === m.id ? { ...x, ...value } : x)) : [...ms, { id: uid('ms'), title: value.title.trim(), date: value.date, done: false }];
  col().patch(p.id, { milestones: ms }); bus.emit('calendar:change'); render();
}

function render() {
  if (!el?.isConnected) return;
  const all = col().all().filter((p) => !st.area || p.area === st.area);
  const sel = col().get(st.sel);
  el.innerHTML = `<div class="page"><div class="page-head"><div><h1>Proyectos</h1><div class="sub">Hitos con fecha aparecen en tu calendario y en el escritorio.</div></div><div class="actions"><button class="btn btn-primary" data-a="new">${icon('plus', 14)}Nuevo proyecto</button></div></div>
    <div class="lib-tools"><div class="seg"><button class="${!st.area ? 'on' : ''}" data-area="">Todos</button>${AREAS().map((c) => `<button class="${st.area === c.id ? 'on' : ''}" data-area="${c.id}"><i class="swatch" style="background:${esc(c.color)}"></i>${esc(c.name)}</button>`).join('')}</div></div>
    ${sel ? detail(sel) : all.length ? `<div class="grid2">${all.sort((a, b) => (a.status === 'archived') - (b.status === 'archived') || b.updatedAt - a.updatedAt).map((p) => { const pc = progress(p); const next = (p.milestones || []).filter((m) => !m.done).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'))[0]; return `<div class="card" data-p="${p.id}" style="cursor:pointer;${p.status === 'archived' ? 'opacity:.55' : ''}"><div class="card-head"><i class="swatch" style="background:${esc(cal.cat(p.area).color)}"></i><h3>${esc(p.name)}</h3><span class="act chip">${esc(STATUS.find((s) => s[0] === (p.status || 'active'))[1])}</span></div>${p.goal ? `<div class="small muted" style="margin-bottom:8px">${esc(p.goal)}</div>` : ''}<div class="bar"><i style="width:${pc}%;background:${esc(cal.cat(p.area).color)}"></i></div><div class="small dim" style="margin-top:6px">${pc} % · ${(p.milestones || []).length} hitos${next ? ` · siguiente: ${esc(next.title)}${next.date ? ' (' + fmtDue(parseDayKey(next.date)) + ')' : ''}` : ''}</div></div>`; }).join('')}</div>` : empty('kanban', 'Sin proyectos', 'Crea un proyecto (empresa, ciberseguridad, personal…) y añádele hitos con fecha.', `<button class="btn btn-primary" data-a="new">${icon('plus', 14)}Nuevo proyecto</button>`)}</div>`;
}
function detail(p) {
  const ms = [...(p.milestones || [])].sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  return `<div><button class="btn btn-sm btn-ghost" data-a="back">${icon('left', 13)}Todos los proyectos</button>
    <div class="card" style="margin-top:10px"><div class="card-head"><i class="swatch" style="background:${esc(cal.cat(p.area).color)}"></i><h3 style="font-size:17px">${esc(p.name)}</h3><span class="act"><button class="btn btn-sm" data-a="edit">${icon('edit', 13)}Editar</button></span></div>
    ${p.goal ? `<p><b>Objetivo:</b> ${esc(p.goal)}</p>` : ''}${p.description ? `<p class="muted" style="white-space:pre-wrap">${esc(p.description)}</p>` : ''}
    ${(p.links || []).length ? `<p class="small">${p.links.map((l) => `<a href="${esc(l)}" target="_blank" rel="noopener noreferrer">${esc(l.replace(/^https:\/\//, '').slice(0, 50))}</a>`).join(' · ')}</p>` : ''}
    <div class="bar" style="margin:10px 0 4px"><i style="width:${progress(p)}%;background:${esc(cal.cat(p.area).color)}"></i></div><div class="small dim">${progress(p)} % completado</div></div>
    <div class="card" style="margin-top:12px"><div class="card-head"><h3>Hitos</h3><span class="act"><button class="btn btn-sm btn-primary" data-a="ms">${icon('plus', 13)}Hito</button></span></div>
    ${ms.length ? ms.map((m) => `<div class="mini-row"><input type="checkbox" data-done="${m.id}" ${m.done ? 'checked' : ''} aria-label="Hecho"><span class="grow" style="${m.done ? 'text-decoration:line-through;opacity:.6' : ''}" data-ms="${m.id}">${esc(m.title)}</span><span class="s">${m.date ? fmtDue(parseDayKey(m.date)) : 'sin fecha'}</span></div>`).join('') : '<p class="small dim">Añade hitos con fecha: aparecerán en el calendario.</p>'}</div></div>`;
}

export default {
  mount(root, c) {
    el = root; ctx = c;
    on(el, 'click', '[data-a]', (e, b) => { const a = b.dataset.a; const p = col().get(st.sel); if (a === 'new') edit(); if (a === 'back') { st.sel = null; render(); } if (a === 'edit') edit(p); if (a === 'ms') milestone(p); });
    on(el, 'click', '[data-area]', (e, b) => { st.area = b.dataset.area; st.sel = null; render(); });
    on(el, 'click', '[data-p]', (e, b) => { st.sel = b.dataset.p; render(); });
    on(el, 'click', '[data-ms]', (e, b) => { const p = col().get(st.sel); milestone(p, p.milestones.find((m) => m.id === b.dataset.ms)); });
    on(el, 'change', '[data-done]', (e, c2) => { const p = col().get(st.sel); col().patch(p.id, { milestones: p.milestones.map((m) => (m.id === c2.dataset.done ? { ...m, done: c2.checked } : m)) }); bus.emit('calendar:change'); render(); });
    const re = scheduler(() => { if (!document.querySelector('.modal-wrap')) render(); });
    offs.push(bus.on('store:change', ({ kind }) => kind === 'projects' && re()));
    this.onParams(c.params || {});
  },
  onParams(p) { if (p.area != null) st.area = p.area; if (p.id && col().get(p.id)) st.sel = p.id; render(); if (p.action === 'new') edit(); },
  unmount() { offs.forEach((f) => f()); offs = []; },
};
