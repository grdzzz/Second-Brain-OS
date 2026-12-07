// Module center: enable/disable, hide, reorder, configure, reset, uninstall
// (data deletion only on explicit double confirmation), plus a feature-request
// inbox. Requests are plain text: they never execute code or change the app;
// "Copiar para Claude Code" produces a prompt for the authorised workflow.
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { appTile } from '../shell/appicons.js';
import { on, toast, modal, confirmDialog, fieldHtml, readFields, copyText, empty, formDialog } from '../core/ui.js';
import { esc, fmtRel, bus } from '../core/util.js';
import { MANIFESTS } from './index.js';

const reqs = () => store.col('requests');
let el, ctx, offs = [];
const st = { tab: 'modules' };

async function counts() {
  const kinds = [...new Set(MANIFESTS.flatMap((m) => m.kinds || []))];
  await store.load(kinds).catch(() => {});
  return Object.fromEntries(MANIFESTS.map((m) => [m.id, (m.kinds || []).reduce((a, k) => a + store.col(k).map.size, 0)]));
}

async function modulesView() {
  const cnt = await counts();
  const list = registry.all();
  return `<p class="muted small" style="margin-bottom:14px">Desactivar un módulo lo oculta y deja de cargarlo, pero <b>conserva todos sus datos</b>. Reordena con las flechas o arrastrando.</p>
    <div id="mod-list">${list.map((m, i) => `<div class="mod-row ${m.enabled ? '' : 'off'}" draggable="true" data-mod="${m.id}">
      <span class="dim" style="cursor:grab">${icon('drag', 16)}</span>
      ${appTile(m.id, { color: m.color, fallback: icon(m.icon, 17), cls: 'mod-tile' })}
      <div class="grow" style="flex:1;min-width:0"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>${esc(m.name)}</b><span class="chip">v${esc(m.version)}</span>${m.core ? '<span class="chip">Núcleo</span>' : ''}${(m.deps || []).map((d) => `<span class="chip">requiere ${esc(MANIFESTS.find((x) => x.id === d)?.name || d)}</span>`).join('')}</div>
        <div class="small muted">${esc(m.description)}</div><div class="small dim">#${esc(m.route)} · ${cnt[m.id] || 0} registros${(m.kinds || []).length ? ' en ' + m.kinds.join(', ') : ''}</div></div>
      <div style="display:flex;gap:2px;align-items:center;flex-wrap:wrap;justify-content:flex-end">
        <button class="icon-btn" data-mv="${i}" data-d="-1" title="Subir" ${i === 0 ? 'disabled' : ''}>${icon('up', 15)}</button><button class="icon-btn" data-mv="${i}" data-d="1" title="Bajar" ${i === list.length - 1 ? 'disabled' : ''}>${icon('down', 15)}</button>
        <button class="icon-btn" data-hide="${m.id}" title="${m.hidden ? 'Mostrar en la barra lateral' : 'Ocultar de la barra lateral'}">${icon(m.hidden ? 'eyeoff' : 'eye', 15)}</button>
        ${m.settings?.length ? `<button class="icon-btn" data-cfg="${m.id}" title="Configurar">${icon('settings', 15)}</button>` : ''}
        ${m.core ? '' : `<button class="icon-btn" data-uninst="${m.id}" title="Desinstalar…">${icon('trash', 15)}</button>`}
        <label class="switch" title="${m.core ? 'Módulo del núcleo' : m.enabled ? 'Desactivar' : 'Activar'}"><input type="checkbox" data-toggle="${m.id}" ${m.enabled ? 'checked' : ''} ${m.core ? 'disabled' : ''}><span></span></label>
      </div></div>`).join('')}</div>`;
}

function requestsView() {
  const list = reqs().all().sort((a, b) => ({ idea: 0, planned: 1, done: 2 }[a.status] - { idea: 0, planned: 1, done: 2 }[b.status]) || b.updatedAt - a.updatedAt);
  return `<div class="lib-tools"><button class="btn btn-primary" data-a="new-req">${icon('plus', 14)}Nueva solicitud</button><span class="small muted">Guarda ideas de mejora. Para implementarlas, cópialas y pídeselas a Claude Code en este repositorio.</span></div>
    ${list.length ? `<div class="list-card">${list.map((r) => `<div class="row" data-req="${r.id}"><span class="chip ${r.priority === 'high' ? 'danger' : r.priority === 'med' ? 'warn' : ''}">${{ high: 'Alta', med: 'Media', low: 'Baja' }[r.priority] || 'Media'}</span><div class="grow"><div class="t">${esc(r.title)}</div><div class="s">${esc((r.description || '').slice(0, 120))}</div></div><span class="chip ${r.status === 'done' ? 'ok' : ''}">${{ idea: 'Idea', planned: 'Planificada', done: 'Hecha' }[r.status] || 'Idea'}</span><button class="btn btn-sm" data-copy-req="${r.id}">${icon('copy', 13)}Copiar para Claude Code</button></div>`).join('')}</div>`
      : empty('bulb', 'Sin solicitudes', 'Ej.: “Añade un gestor de certificados y cursos” o “Crea un widget de racha de lectura”.')}`;
}

async function render() {
  el.innerHTML = `<div class="page" style="max-width:980px"><div class="page-head"><div><h1>Módulos</h1><div class="sub">Cada función es un módulo independiente y ampliable.</div></div></div>
    <div class="tabs"><button class="${st.tab === 'modules' ? 'on' : ''}" data-tab="modules">Módulos instalados</button><button class="${st.tab === 'requests' ? 'on' : ''}" data-tab="requests">Solicitudes de funcionalidades</button></div>
    <div id="mod-body">${st.tab === 'modules' ? '<div class="skel-wrap"><div class="skel"></div><div class="skel"></div></div>' : requestsView()}</div></div>`;
  if (st.tab === 'modules') { const html = await modulesView(); const b = el.querySelector('#mod-body'); if (b) b.innerHTML = html; }
}

async function configure(id) {
  const m = registry.get(id);
  const vals = registry.settings(id);
  const F = m.settings.map((f) => ({ ...f, value: vals[f.id] }));
  const { value } = await modal({
    title: 'Configurar ' + m.name, body: `<div class="form-grid">${F.map(fieldHtml).join('')}</div>`,
    actions: [{ label: 'Restablecer', value: 'reset' }, { label: 'Cancelar', value: null }, { label: 'Guardar', kind: 'primary', value: (w) => readFields(w, F) }],
  });
  if (value === 'reset') { if (await confirmDialog('Se restaurará la configuración por defecto de este módulo (sus datos no se tocan).', { ok: 'Restablecer' })) { registry.resetSettings(id); toast('Configuración restablecida', 'ok'); } return; }
  if (value) { registry.setSettings(id, value); toast('Configuración guardada', 'ok'); }
}

async function uninstall(id) {
  const m = registry.get(id);
  const { value } = await modal({
    title: 'Desinstalar ' + m.name,
    body: `<p class="muted">Elige qué hacer:</p><ul class="small muted"><li><b>Desactivar</b>: se oculta y deja de cargarse. Los datos se conservan y puedes reactivarlo cuando quieras.</li><li><b>Desactivar y borrar datos</b>: elimina definitivamente ${(m.kinds || []).length ? 'las colecciones ' + m.kinds.join(', ') : 'su configuración'}. Haz antes una copia desde Ajustes → Datos.</li></ul>`,
    actions: [{ label: 'Cancelar', value: null }, { label: 'Desactivar y borrar datos', kind: 'danger', value: 'purge' }, { label: 'Solo desactivar', kind: 'primary', value: 'disable' }],
  });
  if (!value) return;
  if (value === 'purge') {
    if (!(await confirmDialog(`Esta acción no se puede deshacer. ¿Borrar todos los datos de ${m.name}?`, { danger: true, ok: 'Borrar definitivamente' }))) return;
    registry.setEnabled(id, false);
    await registry.purgeData(id);
    registry.resetSettings(id);
    toast(`${m.name} desactivado y sus datos eliminados`, 'ok');
  } else { registry.setEnabled(id, false); toast(`${m.name} desactivado. Sus datos se conservan.`, 'ok'); }
  render();
}

async function editReq(r = {}) {
  const v = await formDialog(r.id ? 'Editar solicitud' : 'Nueva solicitud', [
    { id: 'title', label: 'Título', value: r.title || '', required: true, placeholder: 'p. ej. Gestor de certificados y cursos' },
    { id: 'description', label: 'Descripción (qué debería hacer, para qué)', type: 'textarea', rows: 5, value: r.description || '' },
    { id: 'priority', label: 'Prioridad', type: 'select', value: r.priority || 'med', options: [['high', 'Alta'], ['med', 'Media'], ['low', 'Baja']] },
    { id: 'status', label: 'Estado', type: 'select', value: r.status || 'idea', options: [['idea', 'Idea'], ['planned', 'Planificada'], ['done', 'Hecha']] },
  ], { wide: true });
  if (v) reqs().put({ ...r, ...v });
  render();
}

function wire() {
  offs.push(bus.on('modules:change', () => el.isConnected && st.tab === 'modules' && render()));
  on(el, 'click', '[data-tab]', (e, b) => { st.tab = b.dataset.tab; render(); });
  on(el, 'change', '[data-toggle]', (e, c) => { registry.setEnabled(c.dataset.toggle, c.checked); toast(c.checked ? 'Módulo activado' : 'Módulo desactivado (datos conservados)', 'ok', 2000); });
  on(el, 'click', '[data-hide]', (e, b) => { const m = registry.get(b.dataset.hide); registry.setHidden(m.id, !m.hidden); });
  on(el, 'click', '[data-cfg]', (e, b) => configure(b.dataset.cfg));
  on(el, 'click', '[data-uninst]', (e, b) => uninstall(b.dataset.uninst));
  on(el, 'click', '[data-mv]', (e, b) => {
    const ids = registry.all().map((m) => m.id);
    const i = Number(b.dataset.mv), j = i + Number(b.dataset.d);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    registry.setOrder(ids);
  });
  let drag = null;
  on(el, 'dragstart', '[data-mod]', (e, r) => { drag = r.dataset.mod; });
  on(el, 'dragover', '[data-mod]', (e) => { if (drag) e.preventDefault(); });
  on(el, 'drop', '[data-mod]', (e, r) => {
    e.preventDefault();
    if (!drag || drag === r.dataset.mod) return;
    const ids = registry.all().map((m) => m.id).filter((x) => x !== drag);
    ids.splice(ids.indexOf(r.dataset.mod), 0, drag);
    drag = null; registry.setOrder(ids);
  });
  on(el, 'click', '[data-a=new-req]', () => editReq());
  on(el, 'click', '[data-req]', (e, r) => { if (!e.target.closest('[data-copy-req]')) editReq(reqs().get(r.dataset.req)); });
  on(el, 'click', '[data-copy-req]', (e, b) => {
    const r = reqs().get(b.dataset.copyReq);
    copyText(`En el proyecto Second Brain OS (lee CLAUDE.md y MODULES.md primero), implementa esta mejora sin romper los módulos existentes:\n\n## ${r.title}\n${r.description || ''}\n\nPrioridad: ${{ high: 'alta', med: 'media', low: 'baja' }[r.priority]}. Sigue la arquitectura modular (manifiesto en app/modules/index.js), añade pruebas y actualiza CHANGELOG.md y la documentación.`);
  });
}

export default {
  mount(root, c) { el = root; ctx = c; wire(); render(); if (c.params?.configure) configure(c.params.configure); },
  onParams(p) { if (p.configure) configure(p.configure); },
  unmount() { offs.forEach((f) => f()); offs = []; },
};
