// Rutina — daily habits checklist (mobile first). Logic in core/routine.js; reminders come from
// the notifier (in the app) and, on the phone, from a Claude scheduled task that reads the same data.
import { store } from '../core/store.js';
import { icon } from '../core/icons.js';
import { on, toast, modal, confirmDialog } from '../core/ui.js';
import { esc, bus, dayKey, fmtTime, cap } from '../core/util.js';
import * as R from '../core/routine.js';

let el, offs = [];
const st = { manage: false };
const WD = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

function ring(done, total) {
  const p = total ? done / total : 0, C = 2 * Math.PI * 42;
  return `<div class="rt-ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="9"/><circle cx="50" cy="50" r="42" fill="none" stroke="${p >= 1 ? 'var(--ok)' : 'var(--accent)'}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - p)}" style="transition:stroke-dashoffset .5s var(--ease)"/></svg><b><span>${done}<small>/${total}</small></span></b></div>`;
}
function row({ h, s, done }, date) {
  const t = R.doneMap(date)[`${h.id}:${s.id}`];
  const late = h.target && t ? (new Date(t).getHours() * 60 + new Date(t).getMinutes()) - R.mins(h.target) : null;
  return `<button class="rt-item ${done ? 'done' : ''}" data-chk="${esc(h.id)}:${esc(s.id)}" style="--c:${esc(h.color || '#a78bfa')}" aria-pressed="${done}">
    <span class="rt-emoji">${esc(h.emoji || '✨')}</span>
    <span class="rt-txt"><b>${esc(h.name)}</b><small>${(h.slots || []).length > 1 ? esc(s.label) + ' · ' : ''}${done ? `hecho a las ${fmtTime(t)}${late != null ? (late <= 15 ? ' · ¡a tu hora! ✨' : late <= 90 ? ` · ${late} min tarde` : ' · más tarde de lo previsto') : ''}` : h.target ? `objetivo ${esc(h.target)}` : `${esc(s.from)}–${esc(s.to)}`}</small></span>
    <span class="rt-check">${done ? icon('check', 20) : ''}</span></button>`;
}
function render() {
  if (!el?.isConnected) return;
  const date = dayKey(), slots = R.slotsFor(date), { done, total } = R.progress(date);
  const next = slots.find((x) => !x.done);
  const msg = !total ? 'No tienes hábitos para hoy.' : done === total ? '¡Todo hecho hoy! 🎉' : done === 0 ? '¡Vamos a por el día!' : `Te ${total - done === 1 ? 'queda 1' : `quedan ${total - done}`}. ¡Sigue así!`;
  const groups = R.PERIODS.map(([id, name, a, b]) => [name, slots.filter((x) => x.from >= a && x.from < b)]).filter(([, l]) => l.length);
  el.innerHTML = `<div class="page rt">
    <section class="rt-hero card">
      ${ring(done, total)}
      <div class="rt-hero-txt"><div class="rt-date">${esc(cap(new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })))}</div><h1>${esc(msg)}</h1>${next ? `<div class="small dim">Siguiente: ${esc(next.h.emoji || '')} ${esc(next.h.name)}${(next.h.slots || []).length > 1 ? ' · ' + esc(next.s.label.toLowerCase()) : ''}</div>` : ''}</div>
    </section>
    ${groups.map(([name, l]) => `<div class="rt-group"><div class="rt-gh">${esc(name)}</div>${l.map((x) => row(x, date)).join('')}</div>`).join('') || `<div class="card small dim">Añade tu primer hábito con el botón de abajo.</div>`}
    <div class="rt-actions"><button class="btn btn-primary btn-lg" data-a="add">${icon('plus', 16)}Añadir hábito</button><button class="btn btn-lg" data-a="manage">${icon(st.manage ? 'check' : 'edit', 15)}${st.manage ? 'Listo' : 'Editar hábitos'}</button></div>
    ${st.manage ? `<section class="card rt-manage"><div class="card-head"><h3>Tus hábitos</h3><span class="act small dim">toca para editar</span></div>${R.habits().map((h) => `<button class="rt-mrow" data-edit="${esc(h.id)}"><span class="rt-emoji sm" style="--c:${esc(h.color)}">${esc(h.emoji)}</span><span class="grow"><b>${esc(h.name)}</b><small>${(h.slots || []).map((s) => `${esc(s.label)} ${esc(s.from)}–${esc(s.to)}`).join(' · ')}</small></span><span class="rt-streak">${R.streak(h) ? `🔥 ${R.streak(h)}` : ''}</span></button>`).join('')}</section>` : ''}
    <section class="card rt-week"><div class="card-head"><h3>Últimos 7 días</h3></div>${R.habits().map((h) => `<div class="rt-wrow"><span class="rt-wname">${esc(h.emoji)} ${esc(h.name)}</span><span class="rt-dots">${Array.from({ length: 7 }, (_, i) => { const d = dayKey(Date.now() - (6 - i) * 86400000); const on_ = R.activeOn(h, d); const n = (h.slots || []).filter((s) => R.isDone(h, s, d)).length, t = (h.slots || []).length; return `<i title="${d}" class="${!on_ ? 'off' : n === t ? 'full' : n ? 'half' : ''}" style="--c:${esc(h.color)}">${WD[new Date(d).getDay()]}</i>`; }).join('')}</span>${R.streak(h) ? `<span class="rt-streak">🔥 ${R.streak(h)}</span>` : '<span class="rt-streak"></span>'}</div>`).join('')}</section>
    <section class="card rt-info"><div class="card-head"><h3>${icon('bell', 15)} Recordatorios</h3></div><p class="small" style="margin:0">Te aviso varias veces y a horas distintas cada día dentro de la franja de cada hábito, <b>solo si aún no lo has marcado</b>. En la app salen como avisos; en el móvil te llegan desde la app de Claude.</p></section>
  </div>`;
}

async function editHabit(h = null) {
  const base = h || { name: '', emoji: '✨', color: '#a78bfa', days: [0, 1, 2, 3, 4, 5, 6], slots: [{ id: 's1', label: 'Una vez', from: '09:00', to: '21:00' }] };
  const slotRow = (s, i) => `<div class="rt-slot" data-i="${i}"><input class="input" data-k="label" value="${esc(s.label)}" placeholder="Momento (p. ej. Mañana)"><input class="input" type="time" data-k="from" value="${esc(s.from)}"><span class="dim">–</span><input class="input" type="time" data-k="to" value="${esc(s.to)}"><button class="icon-btn" data-rm="${i}" title="Quitar">${icon('x', 14)}</button></div>`;
  const { value } = await modal({
    title: h ? 'Editar hábito' : 'Nuevo hábito',
    body: `<div class="form-grid">
      <div class="field"><div class="lbl">Nombre</div><input class="input" id="rh-name" value="${esc(base.name)}" placeholder="p. ej. Beber agua, Leer 10 min, Estirar"></div>
      <div class="field" style="max-width:120px"><div class="lbl">Emoji</div><input class="input" id="rh-emoji" value="${esc(base.emoji)}" maxlength="4" style="font-size:20px;text-align:center"></div>
      <div class="field" style="max-width:120px"><div class="lbl">Color</div><input class="input" type="color" id="rh-color" value="${esc(base.color)}" style="height:40px;padding:2px"></div>
      <div class="field" style="max-width:160px"><div class="lbl">Hora objetivo (opcional)</div><input class="input" type="time" id="rh-target" value="${esc(base.target || '')}"></div></div>
      <div class="lbl" style="margin-top:6px">Días</div><div class="rt-days">${WD.map((d, i) => `<label><input type="checkbox" value="${i}" ${base.days?.includes(i) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div>
      <div class="lbl" style="margin-top:10px">Veces al día (cada una con su franja para los recordatorios)</div><div id="rh-slots">${base.slots.map(slotRow).join('')}</div>
      <button class="btn btn-sm" id="rh-add" style="margin-top:6px">${icon('plus', 13)}Añadir otra vez al día</button>`,
    actions: [...(h ? [{ label: 'Eliminar', kind: 'danger', value: 'delete' }] : []), { label: 'Cancelar', value: null }, { label: 'Guardar', kind: 'primary', value: (w) => ({
      name: w.querySelector('#rh-name').value.trim(), emoji: w.querySelector('#rh-emoji').value.trim() || '✨', color: w.querySelector('#rh-color').value, target: w.querySelector('#rh-target').value,
      days: [...w.querySelectorAll('.rt-days input:checked')].map((i) => Number(i.value)),
      slots: [...w.querySelectorAll('.rt-slot')].map((r, i) => ({ id: (base.slots[i]?.id) || 's' + (i + 1) + Math.random().toString(36).slice(2, 5), label: r.querySelector('[data-k=label]').value.trim() || `Vez ${i + 1}`, from: r.querySelector('[data-k=from]').value || '09:00', to: r.querySelector('[data-k=to]').value || '21:00' })),
    }) }],
    onMount: (w) => {
      const box = w.querySelector('#rh-slots');
      w.querySelector('#rh-add').addEventListener('click', (e) => { e.preventDefault(); const i = box.children.length; box.insertAdjacentHTML('beforeend', slotRow({ label: '', from: '18:00', to: '21:00' }, i)); });
      box.addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b && box.children.length > 1) b.closest('.rt-slot').remove(); });
    },
  });
  if (value === 'delete') { if (await confirmDialog(`¿Eliminar «${h.name}»? Tu historial de días anteriores se conserva.`, { danger: true, ok: 'Eliminar' })) { store.col('habits').patch(h.id, { archived: true }); bus.emit('routine:change'); } return; }
  if (!value) return;
  if (!value.name) return toast('Ponle un nombre al hábito.', 'error');
  if (!value.days.length) return toast('Elige al menos un día.', 'error');
  if (value.slots.some((s) => R.mins(s.to) <= R.mins(s.from))) return toast('En cada franja, la hora final tiene que ser después de la inicial.', 'error');
  if (h) store.col('habits').patch(h.id, value); else R.newHabit(value);
  bus.emit('routine:change');
  toast(h ? 'Hábito guardado' : `«${value.name}» añadido a tu rutina`, 'ok');
}

export default {
  async mount(root) {
    el = root;
    await R.ensure();
    on(el, 'click', '[data-chk]', (e, b) => {
      const [hid, sid] = b.dataset.chk.split(':');
      const h = R.habits().find((x) => x.id === hid); const s = h?.slots.find((x) => x.id === sid);
      if (!h || !s) return;
      const now = R.toggle(h, s);
      if (now) { try { navigator.vibrate?.(18); } catch {} const p = R.progress(); if (p.done === p.total) toast('¡Rutina de hoy completada! 🎉', 'ok', 3500); }
    });
    on(el, 'click', '[data-a]', (e, b) => { if (b.dataset.a === 'add') editHabit(); if (b.dataset.a === 'manage') { st.manage = !st.manage; render(); } });
    on(el, 'click', '[data-edit]', (e, b) => editHabit(R.habits().find((h) => h.id === b.dataset.edit)));
    offs.push(bus.on('routine:change', render), bus.on('clock', () => { if (new Date().getMinutes() === 0) render(); }));
    render();
  },
  onParams(p) { if (p.action === 'new') editHabit(); },
  unmount() { offs.forEach((f) => f()); offs = []; },
};
