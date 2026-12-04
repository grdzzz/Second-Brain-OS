// Calendar app — Day · Week · Month · Year · Agenda · Upcoming.
// Reads ONLY through CalendarProvider (core/calendar.js); Google events come from
// the local cache (instant) and are refreshed by core/gcal.js. Edits go back to
// the owner of each record (local, Google, exam, task, session, milestone).
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { on, toast, modal, fieldHtml, readFields, confirmDialog, promptDialog } from '../core/ui.js';
import { esc, bus, DAY, startOfDay, dayKey, parseDayKey, fmtTime, fmtRel, fmtDue, cap, debounce, norm } from '../core/util.js';
import * as cal from '../core/calendar.js';
import * as gcal from '../core/gcal.js';
import { docText } from '../core/docs.js';

let el, ctx, offs = [], nowTimer = null, visible = true;
const VIEWS = [['day', 'Día'], ['week', 'Semana'], ['month', 'Mes'], ['year', 'Año'], ['agenda', 'Agenda'], ['upcoming', 'Próximos']];
const st = { view: null, anchor: startOfDay(), q: '' };
const HH = 48; // px per hour
const WD = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const mondayOf = (t) => startOfDay(t) - ((new Date(t).getDay() + 6) % 7) * DAY;
const hhmm = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const SRC = { google: 'Google Calendar', local: 'Segundo Ordenador', exam: 'Examen (Planificador)', task: 'Tarea (Planificador)', session: 'Sesión de estudio', homework: 'Deberes', milestone: 'Hito de proyecto' };

function range() {
  const a = st.anchor;
  if (st.view === 'day') return [startOfDay(a), startOfDay(a) + DAY];
  if (st.view === 'week') return [mondayOf(a), mondayOf(a) + 7 * DAY];
  if (st.view === 'month') { const d = new Date(a); const f = new Date(d.getFullYear(), d.getMonth(), 1).getTime(); const s = mondayOf(f); return [s, s + 42 * DAY]; }
  if (st.view === 'year') { const y = new Date(a).getFullYear(); return [new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime()]; }
  return [startOfDay(a), startOfDay(a) + 60 * DAY];
}
function title() {
  const d = new Date(st.anchor);
  if (st.view === 'day') return cap(d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
  if (st.view === 'week') { const [a, b] = range(); const x = new Date(a), y = new Date(b - DAY); return x.getMonth() === y.getMonth() ? `${x.getDate()}–${y.getDate()} ${y.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })}` : `${x.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} – ${y.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}`; }
  if (st.view === 'year') return String(d.getFullYear());
  if (st.view === 'month') return cap(d.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }));
  return st.view === 'agenda' ? 'Agenda' : 'Próximos eventos';
}

// ---------- shell ----------
function syncLine() {
  const g = gcal.status();
  if (g.state === 'off') return `<span class="cal-status">${icon('cloudoff', 13)}Google Calendar no conectado · <a href="#" data-c="connect">Conectar</a></span>`;
  if (g.state === 'unavailable') return `<span class="cal-status">${icon('cloudoff', 13)}${esc(g.label)}</span>`;
  return `<span class="cal-status" style="${g.state === 'error' ? 'color:var(--danger)' : ''}">${g.state === 'syncing' ? '<span class="spin" style="width:11px;height:11px"></span>' : icon(g.state === 'error' ? 'alert' : 'cloud', 13)}${esc(g.label)}${g.lastSync ? ' · ' + fmtRel(g.lastSync) : ''}</span><button class="icon-btn" data-c="sync" title="Sincronizar ahora">${icon('refresh', 15)}</button>`;
}
const layerSig = () => cal.cats().map((c) => c.id + c.name + c.color).join('|') + JSON.stringify(cal.calMeta().hidden);
function render() {
  if (!el?.isConnected) return;
  const m = cal.calMeta();
  st.layers = layerSig();
  el.innerHTML = `<div class="cal">
    <div class="cal-top"><h2>${esc(title())}</h2>
      <div class="seg">${VIEWS.map(([k, l]) => `<button class="${st.view === k ? 'on' : ''}" data-view="${k}">${l}</button>`).join('')}</div>
      <button class="icon-btn" data-c="prev" title="Anterior">${icon('left')}</button><button class="btn btn-sm" data-c="today">Hoy</button><button class="icon-btn" data-c="next" title="Siguiente">${icon('right')}</button>
      <input class="input" id="cal-q" placeholder="Buscar eventos…" value="${esc(st.q)}" style="width:170px;height:30px">
      <span id="cal-sync" style="display:flex;align-items:center;gap:4px">${syncLine()}</span>
      <button class="btn btn-sm btn-primary" data-c="new">${icon('plus', 14)}Nuevo</button></div>
    <div class="cal-layers">${m.cats.map((c) => `<button class="layer ${m.hidden[c.id] ? 'off' : ''}" data-layer="${c.id}" style="--c:${esc(c.color)}" title="Mostrar/ocultar · clic derecho: color"><i></i>${esc(c.name)}</button>`).join('')}<button class="layer" data-c="calset" title="Elegir calendarios de Google">${icon('settings', 13)}</button></div>
    <div class="cal-body" id="cal-body"></div></div>`;
  renderBody();
}
function renderBody() {
  const body = el?.querySelector('#cal-body');
  if (!body) return;
  const [a, b] = range();
  gcal.ensureRange(a, b);
  if (st.q.trim()) return (body.innerHTML = searchView());
  const v = st.view;
  const keep = body.scrollTop; // re-renders (sync, edits) must not jump back to 00:00
  body.innerHTML = v === 'month' ? monthView(a, b) : v === 'year' ? yearView() : v === 'agenda' ? agendaView(a, b) : v === 'upcoming' ? upcomingView() : gridView(v === 'day' ? 1 : 7, a);
  if (st.scrolled && keep) body.scrollTop = keep;
  if (v === 'day' || v === 'week') {
    const box = body.querySelector('.tg');
    if (box && !st.scrolled) {
      // open at the earliest of: first timed event of the range, or one hour before now (never before 06:00)
      const [a2, b2] = range();
      const first = cal.events(a2, b2).filter((e) => !e.allDay).reduce((m, e) => Math.min(m, new Date(e.start).getHours()), 24);
      const hour = Math.max(6, Math.min(first, new Date().getHours() - 1, 17));
      let tries = 0;
      const go = () => { // the window may still be opening (no size yet): retry for a few frames
        const col0 = body.querySelector('.tg-col');
        if (!col0 || !body.isConnected) return;
        if (body.scrollHeight <= body.clientHeight + 4) { if (++tries < 40) requestAnimationFrame(go); return; }
        body.scrollTop += col0.getBoundingClientRect().top + hour * HH - body.getBoundingClientRect().top - 40;
        st.scrolled = true;
      };
      requestAnimationFrame(go);
    }
    placeNowLine();
  }
}

const chip = (e) => `<div class="chipev ${e.allDay ? 'ad' : 'tm'} ${e.state === 'past' ? 'past' : ''} ${e.state === 'now' ? 'now' : ''} ${e.conflict ? 'conflict' : ''}" style="--c:${esc(e.color)}" data-ev="${esc(e.key)}" ${e.editable.move ? 'draggable="true"' : ''} title="${esc((e.allDay ? '' : fmtTime(e.start) + ' ') + e.title)}">${e.allDay ? '' : `<span class="ct num">${fmtTime(e.start)}</span>`}<span class="cn">${esc(e.title)}</span></div>`;

// month
function monthView(a, b) {
  const evs = cal.events(a, b);
  const month = new Date(st.anchor).getMonth();
  let html = `<div class="m-grid">${WD.map((d) => `<div class="m-h">${d}</div>`).join('')}`;
  for (let i = 0; i < 42; i++) {
    const d = a + i * DAY + 3 * 3600000; const ds = startOfDay(d);
    const day = evs.filter((e) => e.start < ds + DAY && e.end > ds);
    const ex = day.some((e) => e.type === 'examen'), due = day.some((e) => e.type === 'entrega');
    html += `<div class="m-c ${new Date(ds).getMonth() !== month ? 'out' : ''} ${ds === startOfDay() ? 'today' : ''} ${ex ? 'has-exam' : ''} ${due ? 'has-due' : ''}" data-day="${ds}"><span class="m-n" data-dayn="${ds}" title="Ver el día">${new Date(ds).getDate()}</span>${day.slice(0, 3).map(chip).join('')}${day.length > 3 ? `<span class="m-more" data-dayn="${ds}">+${day.length - 3} más</span>` : ''}</div>`;
  }
  return html + '</div>';
}

// week / day time grid with overlap layout
function layout(list) {
  const sorted = [...list].sort((x, y) => x.start - y.start || y.end - x.end);
  const cols = []; let cluster = [], end = 0;
  const flush = () => { const n = Math.max(...cluster.map((c) => c._col)) + 1; cluster.forEach((c) => { c._n = n; }); cluster = []; };
  for (const e of sorted) {
    if (cluster.length && e.start >= end) { flush(); cols.length = 0; }
    let c = cols.findIndex((t) => t <= e.start);
    if (c < 0) { c = cols.length; cols.push(0); }
    cols[c] = e.end; e._col = c; cluster.push(e); end = Math.max(end, e.end);
  }
  if (cluster.length) flush();
  return sorted;
}
function gridView(n, a) {
  const evs = cal.events(a, a + n * DAY);
  const days = Array.from({ length: n }, (_, i) => a + i * DAY);
  const allDay = (d) => evs.filter((e) => (e.allDay || e.end - e.start >= DAY) && e.start < d + DAY && e.end > d);
  let html = `<div class="tg" style="--days:${n};--hh:${HH}px"><div class="tg-hc" style="cursor:default"></div>${days.map((d) => `<div class="tg-hc ${d === startOfDay() ? 'today' : ''}" data-dayn="${d}">${WD[(new Date(d).getDay() + 6) % 7]}<b>${new Date(d).getDate()}</b></div>`).join('')}
    <div class="tg-gut" style="transform:none;padding-top:6px">todo<br>el día</div><div class="tg-allday">${days.map((d) => `<div data-allday="${d}">${allDay(d).map(chip).join('')}</div>`).join('')}</div>
    <div>${Array.from({ length: 24 }, (_, h) => `<div class="tg-gut" style="height:${HH}px">${h ? String(h).padStart(2, '0') + ':00' : ''}</div>`).join('')}</div>`;
  for (const d of days) {
    const timed = layout(evs.filter((e) => !e.allDay && e.end - e.start < DAY && e.start < d + DAY && e.end > d));
    html += `<div class="tg-col ${d === startOfDay() ? 'today' : ''}" data-col="${d}" style="height:${24 * HH}px">${timed.map((e) => {
      const s = Math.max(e.start, d), en = Math.min(e.end, d + DAY);
      const top = ((s - d) / 3600000) * HH, h = Math.max(18, ((en - s) / 3600000) * HH - 2);
      const w = 100 / e._n;
      return `<div class="blk ${e.state} ${e.conflict ? 'conflict' : ''} ${e.editable.move ? '' : 'ro'}" data-ev="${esc(e.key)}" style="--c:${esc(e.color)};top:${top}px;height:${h}px;left:calc(${e._col * w}% + 2px);right:auto;width:calc(${w}% - 4px)" title="${esc(e.title)}"><b>${esc(e.title)}</b>${h > 30 ? `<small>${fmtTime(e.start)}–${fmtTime(e.end)}${e.location ? ' · ' + esc(e.location) : ''}</small>` : ''}${e.editable.resize ? '<span class="rzh" data-rz="1"></span>' : ''}</div>`;
    }).join('')}</div>`;
  }
  return html + '</div>';
}
function placeNowLine() {
  el?.querySelectorAll('.now-line').forEach((x) => x.remove());
  const col = el?.querySelector(`.tg-col[data-col="${startOfDay()}"]`);
  if (!col) return;
  const line = Object.assign(document.createElement('div'), { className: 'now-line' });
  line.style.top = ((Date.now() - startOfDay()) / 3600000) * HH + 'px';
  col.append(line);
}

function yearView() {
  const y = new Date(st.anchor).getFullYear();
  const evs = cal.events(new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime());
  const count = new Map(); const exam = new Set();
  for (const e of evs) { const k = dayKey(e.start); count.set(k, (count.get(k) || 0) + 1); if (e.type === 'examen' || e.type === 'entrega') exam.add(k); }
  return `<div class="y-grid">${Array.from({ length: 12 }, (_, m) => {
    const f = new Date(y, m, 1); const pad = (f.getDay() + 6) % 7; const n = new Date(y, m + 1, 0).getDate();
    return `<div class="y-m"><h4 data-month="${f.getTime()}">${cap(f.toLocaleDateString('es-ES', { month: 'long' }))}</h4><div class="y-d">${WD.map((d) => `<span style="color:var(--text3);cursor:default">${d[0]}</span>`).join('')}${'<span></span>'.repeat(pad)}${Array.from({ length: n }, (_, i) => { const t = new Date(y, m, i + 1).getTime(); const k = dayKey(t); const c = count.get(k) || 0; return `<span data-dayn="${t}" class="${t === startOfDay() ? 'today' : c >= 3 ? 'l2' : c ? 'l1' : ''} ${exam.has(k) ? 'ex' : ''}" title="${c} evento(s)">${i + 1}</span>`; }).join('')}</div></div>`;
  }).join('')}</div>`;
}
const agRow = (e) => `<div class="ag-ev" data-ev="${esc(e.key)}" style="--c:${esc(e.color)};${e.state === 'past' ? 'opacity:.55' : ''}"><i></i><span class="tm">${e.allDay ? 'Todo el día' : `${fmtTime(e.start)} – ${fmtTime(e.end)}`}</span><span class="tt">${esc(e.title)}${e.conflict ? ' <span class="chip danger">conflicto</span>' : ''}${e.state === 'now' ? ' <span class="chip accent">ahora</span>' : ''}</span><span class="small dim">${esc(cal.cat(e.cat).name)}</span></div>`;
function agendaView(a, b) {
  const evs = cal.events(a, b);
  const byDay = new Map();
  for (const e of evs) { const k = dayKey(Math.max(e.start, a)); byDay.set(k, [...(byDay.get(k) || []), e]); }
  if (!byDay.size) return `<div class="empty">${icon('calendar', 26)}<h3>Nada en los próximos 60 días</h3><p>Crea un evento o conecta Google Calendar.</p></div>`;
  return [...byDay.entries()].map(([k, list]) => { const t = parseDayKey(k); return `<div class="ag-day ${t === startOfDay() ? 'today' : ''}"><h4 data-dayn="${t}" style="cursor:pointer">${cap(new Date(t).toLocaleDateString('es-ES', { weekday: 'short' }))}<b>${new Date(t).getDate()}</b>${new Date(t).toLocaleDateString('es-ES', { month: 'short' })}</h4><div>${list.map(agRow).join('')}</div></div>`; }).join('');
}
function upcomingView() {
  const now = Date.now();
  const evs = cal.events(now, now + 90 * DAY).filter((e) => e.end > now).slice(0, 60);
  const groups = [['Ahora y hoy', (e) => e.start < startOfDay() + DAY], ['Mañana', (e) => e.start < startOfDay() + 2 * DAY], ['Esta semana', (e) => e.start < mondayOf(now) + 7 * DAY], ['Más adelante', () => true]];
  const used = new Set();
  const html = groups.map(([label, test]) => { const list = evs.filter((e) => !used.has(e.key) && test(e)); list.forEach((e) => used.add(e.key)); return list.length ? `<h4 style="font-size:12px;color:var(--text3);text-transform:uppercase;letter-spacing:.08em;margin:16px 0 6px">${label}</h4>${list.map((e) => agRow(e).replace('<span class="small dim">', `<span class="small dim">${e.start > now ? fmtDue(e.start) + ' · ' : ''}`)).join('')}` : ''; }).join('');
  return html || `<div class="empty">${icon('calendar', 26)}<h3>Sin eventos próximos</h3></div>`;
}
function searchView() {
  const q = norm(st.q);
  const evs = cal.events(Date.now() - 365 * DAY, Date.now() + 365 * DAY, { includeHidden: true }).filter((e) => norm(`${e.title} ${e.location || ''} ${e.description || ''}`).includes(q));
  return `<div class="small muted" style="margin:6px 0 10px">${evs.length} resultado(s) para “${esc(st.q)}” (±1 año, todas las capas)</div>${evs.slice(0, 200).map((e) => agRow(e).replace('<span class="tm">', `<span class="tm">${new Date(e.start).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: '2-digit' })} `)).join('')}`;
}

// ---------- event lookup / popover ----------
function findEv(key) { const [a, b] = range(); return cal.events(a - 400 * DAY, b + 400 * DAY, { includeHidden: true }).find((e) => e.key === key); }
async function popover(key, anchor) {
  const e = findEv(key);
  if (!e) return;
  const files = (e.files || []).map((id) => store.col('docs').get(id)).filter(Boolean);
  const r = anchor?.getBoundingClientRect?.() || { left: innerWidth / 2, top: 120, right: innerWidth / 2, bottom: 140 };
  document.querySelector('.evp-wrap')?.remove();
  const wrap = Object.assign(document.createElement('div'), { className: 'osp-scrim evp-wrap' });
  const when = e.allDay ? `${cap(new Date(e.start).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }))}${e.end - e.start > DAY ? ' → ' + new Date(e.end - 1).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }) : ''} · todo el día` : `${cap(new Date(e.start).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }))} · ${fmtTime(e.start)}–${fmtTime(e.end)}`;
  wrap.innerHTML = `<div class="osp glass evp" role="dialog" style="--c:${esc(e.color)}"><div class="bar-c"></div><h3>${esc(e.title)}</h3>
    <div class="meta"><div>${icon('clock', 14)}<span>${esc(when)}${e.state === 'now' ? ' · <b style="color:var(--ok)">en curso</b>' : e.state === 'past' ? ' · finalizado' : ' · ' + fmtDue(e.start)}</span></div>
    <div>${icon('calendar', 14)}<span>${esc(cal.cat(e.cat).name)}${e.source === 'google' ? ' · Google Calendar' : ' · ' + esc(SRC[e.source])}</span></div>
    ${e.recurring ? `<div>${icon('refresh', 14)}<span>${esc(cal.rruleText(e.rrule) || 'Evento repetido')}</span></div>` : ''}
    ${e.location ? `<div>${icon('home', 14)}<span>${esc(e.location)}</span></div>` : ''}
    ${e.priority ? `<div>${icon('flame', 14)}<span>Prioridad ${esc({ high: 'alta', med: 'media', low: 'baja' }[e.priority] || e.priority)}</span></div>` : ''}
    ${e.attendees ? `<div>${icon('user', 14)}<span>${e.attendees} invitado(s)</span></div>` : ''}
    ${e.conflict ? `<div style="color:var(--danger)">${icon('alert', 14)}<span>Se solapa con otro evento</span></div>` : ''}
    ${e.description ? `<div style="white-space:pre-wrap;color:var(--text);max-height:160px;overflow:auto">${esc(e.description.replace(/<[^>]+>/g, ' '))}</div>` : ''}
    ${e.link && /^https:\/\//.test(e.link) && e.source !== 'google' ? `<div>${icon('link', 14)}<a href="${esc(e.link)}" target="_blank" rel="noopener noreferrer">${esc(e.link.slice(0, 60))}</a></div>` : ''}
    ${files.length ? `<div>${icon('file', 14)}<span>${files.map((d) => `<a href="#" data-doc="${d.id}">${esc(d.name)}</a>`).join(', ')}</span></div>` : ''}</div>
    <div class="acts">
      ${e.source === 'local' && !e.ref.cls ? `<button class="btn btn-sm" data-p="edit">${icon('edit', 13)}Editar</button>` : ''}
      ${e.source === 'google' && e.editable.move ? `<button class="btn btn-sm" data-p="edit">${icon('edit', 13)}Editar</button>` : ''}
      ${e.source === 'google' && e.link ? `<a class="btn btn-sm" href="${esc(e.link)}" target="_blank" rel="noopener noreferrer">${icon('link', 13)}Abrir en Google</a>` : ''}
      ${e.source === 'local' && !e.ref.cls && gcal.meta().connected ? `<button class="btn btn-sm btn-ghost" data-p="upload">${icon('cloud', 13)}Subir a Google</button>` : ''}
      ${['exam', 'task', 'session', 'homework', 'milestone'].includes(e.source) || e.ref.cls ? `<button class="btn btn-sm" data-p="origin">${icon('right', 13)}Abrir origen</button>` : ''}
      ${e.editable.del ? `<button class="btn btn-sm btn-danger" data-p="del">${icon('trash', 13)}Eliminar</button>` : ''}
    </div></div>`;
  document.body.append(wrap);
  const p = wrap.querySelector('.evp');
  const left = Math.min(innerWidth - p.offsetWidth - 10, Math.max(10, r.right + 8 + p.offsetWidth > innerWidth ? r.left - p.offsetWidth - 8 : r.right + 8));
  p.style.left = left + 'px'; p.style.top = Math.max(10, Math.min(innerHeight - p.offsetHeight - 80, r.top - 10)) + 'px';
  const close = () => { wrap.remove(); removeEventListener('keydown', k, true); };
  const k = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } };
  addEventListener('keydown', k, true);
  wrap.addEventListener('mousedown', (ev) => { if (ev.target === wrap) close(); });
  on(wrap, 'click', '[data-doc]', (ev, b) => { ev.preventDefault(); close(); ctx.navigate('library', { id: b.dataset.doc }); });
  on(wrap, 'click', '[data-p]', async (ev, b) => {
    const a = b.dataset.p; close();
    try {
      if (a === 'edit') editor(e);
      if (a === 'del') {
        if (e.source === 'local') {
          const local = store.col('events').get(e.ref.id);
          if (local?.rrule) { const { value } = await modal({ title: 'Eliminar evento repetido', body: '<p class="muted">¿Qué quieres eliminar?</p>', actions: [{ label: 'Cancelar', value: null }, { label: 'Solo esta', value: 'one' }, { label: 'Toda la serie', kind: 'danger', value: 'all' }] }); if (value) await cal.deleteEvent(e, { series: value === 'all' }); }
          else if (e.ref.cls) { if (await confirmDialog('Se eliminará esta clase del horario semanal (todas las semanas).', { danger: true, ok: 'Eliminar' })) store.col('events').remove(e.ref.id); }
          else if (await confirmDialog(`¿Eliminar «${e.title}»?`, { danger: true, ok: 'Eliminar' })) await cal.deleteEvent(e);
        } else await cal.deleteEvent(e);
      }
      if (a === 'upload') { const cals = gcal.writableCalendars(); if (!cals.length) return toast('No hay calendarios de Google con permiso de escritura.', 'error'); const { value } = await modal({ title: 'Subir a Google Calendar', body: fieldHtml({ id: 'gc', label: 'Calendario', type: 'select', value: gcal.meta().defaultCal, options: cals.map((c) => [c.id, c.name]) }) + '<p class="small dim">El evento pasará a vivir en Google (sin duplicados en la app).</p>', actions: [{ label: 'Cancelar', value: null }, { label: 'Subir', kind: 'primary', value: (w) => w.querySelector('#f-gc').value }] }); if (value) { await gcal.uploadLocal(store.col('events').get(e.ref.id), value); toast('Evento subido a Google Calendar', 'ok'); } }
      if (a === 'origin') { const map = { exam: ['planner', { view: 'plan' }], task: ['planner', { task: e.ref.id }], session: ['planner', { view: 'plan' }], homework: ['school', {}], milestone: ['projects', { id: e.ref.id }], local: ['planner', { view: 'schedule' }] }; const [app, params] = map[e.source] || []; if (app) ctx.navigate(app, params); }
    } catch (err) { toast(err?.msg || err?.message || 'No se pudo completar la acción.', 'error', 6000); }
  });
}

// ---------- editor (create / edit) ----------
const dtv = (t) => dayKey(t);
async function editor(e = null, draft = {}) {
  const isG = e?.source === 'google';
  const local = e?.source === 'local' ? store.col('events').get(e.ref.id) : null;
  const src = local || (isG ? { title: e.title, start: e.start, end: e.end, allDay: e.allDay, location: e.location, description: e.description } : null) || {};
  const start = draft.start ?? src.start ?? (Math.ceil(Date.now() / 3600000) * 3600000);
  const end = draft.end ?? src.end ?? start + 3600000;
  const allDay = draft.allDay ?? src.allDay ?? false;
  const r = src.rrule || null;
  const g = gcal.meta();
  const writable = gcal.writableCalendars();
  await store.load('docs').catch(() => {});
  const docs = registry.enabled('library') ? store.col('docs').all().slice(0, 200) : [];
  const F = [
    { id: 'title', label: 'Título', value: draft.title ?? src.title ?? '' },
    ...(isG ? [] : [{ id: 'calsel', label: 'Calendario', type: 'select', value: local ? cal.layerFor(null, local.cal) : cal.layerFor(null, draft.cal), options: cal.cats().map((c) => [c.id, c.name + (c.gcal && !c.writable ? ' (solo lectura en Google: se guarda aquí)' : '')]) }]),
    { id: 'sd', label: 'Inicio', type: 'date', value: dtv(start) }, { id: 'st', label: 'Hora inicio', type: 'time', value: hhmm(start) },
    { id: 'ed', label: 'Fin', type: 'date', value: dtv(allDay ? end - 1 : end) }, { id: 'et', label: 'Hora fin', type: 'time', value: hhmm(end) },
  ];
  const repeatOpts = [['', 'No se repite'], ['daily', 'Cada día'], ['weekly', 'Cada semana'], ['monthly', 'Cada mes'], ['yearly', 'Cada año']];
  const { value } = await modal({
    title: e ? 'Editar evento' : 'Nuevo evento', wide: true,
    body: `<div class="form-grid">${F.map(fieldHtml).join('')}</div>
      <label class="check-row"><input type="checkbox" id="f-allday" ${allDay ? 'checked' : ''}> Todo el día</label>
      <div class="form-grid">
        ${isG ? '' : fieldHtml({ id: 'rep', label: 'Repetición', type: 'select', value: r?.freq || '', options: repeatOpts })}
        ${isG ? '' : fieldHtml({ id: 'until', label: 'Repetir hasta (opcional)', type: 'date', value: r?.until ? dtv(r.until) : '' })}
        ${fieldHtml({ id: 'loc', label: 'Ubicación', value: src.location || '' })}
        ${isG ? '' : fieldHtml({ id: 'link', label: 'Enlace (https)', value: src.link || '' })}
        ${isG ? '' : fieldHtml({ id: 'rem', label: 'Recordatorio', type: 'select', value: String(src.reminders?.[0] ?? ''), options: [['', 'Sin aviso'], ['10', '10 min antes'], ['30', '30 min antes'], ['60', '1 hora antes'], ['1440', '1 día antes']] })}
        ${isG ? '' : fieldHtml({ id: 'pri', label: 'Prioridad', type: 'select', value: src.priority || '', options: [['', '—'], ['low', 'Baja'], ['med', 'Media'], ['high', 'Alta']] })}
        ${!e && g.connected && writable.length ? `<label class="check-row" style="align-self:end"><input type="checkbox" id="f-localonly" ${draft.localOnly ? 'checked' : ''}> Solo en este dispositivo (no subir a Google)</label>` : ''}
        ${fieldHtml({ id: 'desc', label: 'Descripción', type: 'textarea', rows: 3, value: (src.description || '').replace(/<[^>]+>/g, ' ') })}
      </div>
      ${!isG && docs.length ? `<details><summary class="small muted">Archivos relacionados (${(src.files || []).length})</summary><div class="rows" style="max-height:160px;overflow:auto">${docs.map((d) => `<label class="row"><input type="checkbox" name="file" value="${d.id}" ${(src.files || []).includes(d.id) ? 'checked' : ''}><span class="grow t">${esc(d.name)}</span></label>`).join('')}</div></details>` : ''}
      <div id="ed-conf" class="small" style="color:var(--danger);margin-top:8px"></div>
      ${isG ? `<p class="small dim">Se guarda en Google Calendar (${esc(e.calName || '')}). ${e.recurring ? 'Es una ocurrencia de un evento repetido: el cambio afecta solo a esta.' : ''}</p>` : ''}`,
    actions: [{ label: 'Cancelar', value: null }, { label: e ? 'Guardar' : 'Crear', kind: 'primary', value: (w) => ({ ...readFields(w, [...F, { id: 'rep' }, { id: 'until' }, { id: 'loc' }, { id: 'link' }, { id: 'rem' }, { id: 'pri' }, { id: 'desc' }]), allDay: w.querySelector('#f-allday').checked, localOnly: !!w.querySelector('#f-localonly')?.checked, files: [...w.querySelectorAll('[name=file]:checked')].map((i) => i.value) }) }],
    onMount: (w) => {
      const conf = () => {
        const v = readFields(w, F); const ad = w.querySelector('#f-allday').checked;
        w.querySelectorAll('#f-st,#f-et').forEach((i) => { i.disabled = ad; });
        if (ad || !v.sd) { w.querySelector('#ed-conf').textContent = ''; return; }
        const s = new Date(`${v.sd}T${v.st || '00:00'}`).getTime(), en = new Date(`${v.ed || v.sd}T${v.et || '00:00'}`).getTime();
        const clash = cal.events(startOfDay(s), startOfDay(s) + DAY).filter((x) => !x.allDay && x.key !== e?.key && x.start < en && x.end > s);
        w.querySelector('#ed-conf').textContent = clash.length ? `⚠ Coincide con: ${clash.map((x) => x.title + ' (' + fmtTime(x.start) + ')').join(', ')}` : '';
      };
      w.addEventListener('input', conf); w.addEventListener('change', conf); conf();
    },
  });
  if (!value) return;
  if (!value.title.trim()) return toast('El evento necesita un título.', 'error');
  const s = value.allDay ? parseDayKey(value.sd) : new Date(`${value.sd}T${value.st || '09:00'}`).getTime();
  let en = value.allDay ? parseDayKey(value.ed || value.sd) + DAY : new Date(`${value.ed || value.sd}T${value.et || '10:00'}`).getTime();
  if (!(en > s)) en = s + (value.allDay ? DAY : 3600000);
  const rrule = value.rep ? { freq: value.rep, interval: 1, ...(value.rep === 'weekly' ? { byDay: [new Date(s).getDay()] } : {}), ...(value.until ? { until: parseDayKey(value.until) + DAY - 1 } : {}) } : null;
  const link = /^https:\/\//.test(value.link || '') ? value.link : '';
  const layer = cal.cats().find((c) => c.id === value.calsel);
  try {
    if (isG) { await gcal.updateEvent(e.ref.id, { title: value.title.trim(), start: s, end: en, allDay: value.allDay, location: value.loc, description: value.desc }); toast('Evento actualizado en Google Calendar', 'ok'); }
    else if (local) cal.updateLocal(local.id, { title: value.title.trim(), start: s, end: en, allDay: value.allDay, cal: value.calsel, location: value.loc, description: value.desc, link, reminders: value.rem ? [Number(value.rem)] : [], priority: value.pri, rrule, files: value.files });
    else if (layer?.gcal && layer.writable && g.connected && !value.localOnly) { await gcal.createEvent({ title: value.title.trim(), start: s, end: en, allDay: value.allDay, description: value.desc, location: value.loc, rrule: cal.toGoogleRRule(rrule), calendarId: layer.gcal, reminders: value.rem ? [Number(value.rem)] : null }); toast(`Evento creado en Google Calendar · ${layer.name}`, 'ok'); }
    else { await cal.createLocal({ title: value.title.trim(), start: s, end: en, allDay: value.allDay, cal: layer?.id || '', location: value.loc, description: value.desc, link, reminders: value.rem ? [Number(value.rem)] : [], priority: value.pri, rrule, files: value.files }); toast('Evento creado', 'ok'); }
  } catch (err) { toast(err?.msg || err?.message || 'No se pudo guardar el evento.', 'error', 7000); }
}

// ---------- layers (= Google calendars) ----------
async function colorDialog(c) {
  const v = await (await import('../core/ui.js')).formDialog(`Color de «${c.name}»`, [{ id: 'color', label: 'Color en Segundo Ordenador', type: 'color', value: c.color }], { ok: 'Guardar' });
  if (!v || !c.gcal) return;
  gcal.setCalendar(c.gcal, { color: v.color });
  render();
}

// ---------- pointer interactions on the time grid ----------
const SNAP = 15 * 60000;
const snapT = (t) => Math.round(t / SNAP) * SNAP;
function yToTime(col, clientY) { const r = col.getBoundingClientRect(); return Number(col.dataset.col) + ((clientY - r.top) / HH) * 3600000; }
function wireGrid() {
  el.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    const blk = ev.target.closest('.blk');
    const col = ev.target.closest('.tg-col');
    if (!col) return;
    if (blk) { // move or resize existing
      const e = findEv(blk.dataset.ev);
      const resize = !!ev.target.closest('[data-rz]');
      if (!e || (!resize && !e.editable.move) || (resize && !e.editable.resize)) return;
      ev.preventDefault();
      const y0 = ev.clientY, x0 = ev.clientX; let moved = false, ghostStart = e.start, ghostEnd = e.end;
      blk.setPointerCapture(ev.pointerId);
      const mv = (m) => {
        if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
        moved = true;
        const dt = ((m.clientY - y0) / HH) * 3600000;
        if (resize) { ghostEnd = Math.max(e.start + SNAP, snapT(e.end + dt)); blk.style.height = Math.max(18, ((ghostEnd - e.start) / 3600000) * HH - 2) + 'px'; return; }
        const over = document.elementsFromPoint(m.clientX, m.clientY).find((x) => x.classList?.contains('tg-col'));
        const dayShift = over ? Number(over.dataset.col) - Number(col.dataset.col) : 0;
        ghostStart = snapT(e.start + dt) + dayShift; ghostEnd = ghostStart + (e.end - e.start);
        blk.style.transform = `translate(${over ? over.getBoundingClientRect().left - col.getBoundingClientRect().left : 0}px, ${((snapT(e.start + dt) - e.start) / 3600000) * HH}px)`;
        blk.style.zIndex = 6; blk.style.opacity = '.85';
      };
      const up = async () => {
        blk.removeEventListener('pointermove', mv); blk.removeEventListener('pointerup', up);
        if (!moved) return popover(e.key, blk);
        try { await cal.moveEvent(e, resize ? e.start : ghostStart, ghostEnd); } catch (err) { toast(err?.msg || 'No se pudo mover el evento.', 'error', 6000); renderBody(); }
      };
      blk.addEventListener('pointermove', mv); blk.addEventListener('pointerup', up);
      return;
    }
    // drag on empty space → create with that range
    ev.preventDefault();
    const t0 = snapT(yToTime(col, ev.clientY) - SNAP / 2);
    let t1 = t0 + 3600000;
    const sel = Object.assign(document.createElement('div'), { className: 'sel-range' });
    const draw = () => { const a = Math.min(t0, t1), b = Math.max(t0, t1); sel.style.top = ((a - Number(col.dataset.col)) / 3600000) * HH + 'px'; sel.style.height = ((b - a) / 3600000) * HH + 'px'; };
    col.append(sel); draw();
    col.setPointerCapture(ev.pointerId);
    let dragged = false;
    const mv = (m) => { const t = snapT(yToTime(col, m.clientY)); if (Math.abs(t - t0) >= SNAP) { dragged = true; t1 = t === t0 ? t0 + SNAP : t; draw(); } };
    const up = () => { col.removeEventListener('pointermove', mv); col.removeEventListener('pointerup', up); sel.remove(); const a = Math.min(t0, t1), b = Math.max(t0, t1); editor(null, { start: a, end: dragged ? b : a + 3600000 }); };
    col.addEventListener('pointermove', mv); col.addEventListener('pointerup', up);
  });
}

function wire() {
  on(el, 'click', '[data-view]', (e, b) => { st.view = b.dataset.view; st.scrolled = false; cal.setCalMeta({ view: st.view }); render(); });
  on(el, 'click', '[data-c]', async (e, b) => {
    const c = b.dataset.c; e.preventDefault();
    const step = { day: DAY, week: 7 * DAY }[st.view];
    if (c === 'today') { st.anchor = startOfDay(); st.scrolled = false; }
    if (c === 'prev' || c === 'next') {
      const s = c === 'next' ? 1 : -1;
      if (step) st.anchor += s * step;
      else { const d = new Date(st.anchor); if (st.view === 'year') d.setFullYear(d.getFullYear() + s); else if (st.view === 'month') { d.setDate(1); d.setMonth(d.getMonth() + s); } else d.setDate(d.getDate() + s * 30); st.anchor = d.getTime(); }
    }
    if (c === 'new') return editor();
    if (c === 'calset') return ctx.navigate('settings', { section: 'integraciones' });
    if (c === 'sync') { gcal.syncNow().catch(() => {}); return; }
    if (c === 'connect') return ctx.navigate('settings', { section: 'integraciones' });
    render();
  });
  on(el, 'click', '[data-layer]', (e, b) => { const m = cal.calMeta(); cal.setCalMeta({ hidden: { ...m.hidden, [b.dataset.layer]: !m.hidden[b.dataset.layer] } }); render(); bus.emit('calendar:change'); });
  on(el, 'contextmenu', '[data-layer]', async (e, b) => {
    e.preventDefault();
    const c = cal.cat(b.dataset.layer);
    (await import('../core/ui.js')).popMenu(b, [
      ...(c.gcal ? [{ icon: 'edit', label: 'Cambiar color', run: () => colorDialog(c) }] : []),
      { icon: 'eye', label: 'Mostrar solo este calendario', run: () => { cal.setCalMeta({ hidden: Object.fromEntries(cal.cats().map((x) => [x.id, x.id !== c.id])) }); render(); bus.emit('calendar:change'); } },
      { icon: 'eye', label: 'Mostrar todos', run: () => { cal.setCalMeta({ hidden: {} }); render(); bus.emit('calendar:change'); } },
      { icon: 'settings', label: 'Elegir calendarios de Google', run: () => ctx.navigate('settings', { section: 'integraciones' }) },
    ]);
  });
  on(el, 'input', '#cal-q', debounce((e) => { st.q = e.target.value; renderBody(); }, 150));
  on(el, 'click', '[data-dayn]', (e, b) => { e.stopPropagation(); st.anchor = Number(b.dataset.dayn); st.view = 'day'; st.scrolled = false; render(); });
  on(el, 'click', '[data-month]', (e, b) => { st.anchor = Number(b.dataset.month); st.view = 'month'; render(); });
  on(el, 'click', '.chipev,.ag-ev', (e, b) => { e.stopPropagation(); popover(b.dataset.ev, b); });
  on(el, 'click', '.m-c', (e, c) => { if (e.target.closest('.chipev,[data-dayn]')) return; const d = Number(c.dataset.day); editor(null, { start: d + 9 * 3600000, end: d + 10 * 3600000 }); });
  on(el, 'click', '[data-allday]', (e, c) => { if (e.target.closest('.chipev')) return; const d = Number(c.dataset.allday); editor(null, { start: d, end: d + DAY, allDay: true }); });
  // month: drag chips between days
  let dragKey = null;
  on(el, 'dragstart', '.chipev', (e, c) => { dragKey = c.dataset.ev; e.dataTransfer.effectAllowed = 'move'; });
  on(el, 'dragover', '.m-c', (e, c) => { if (dragKey) { e.preventDefault(); c.classList.add('drop'); } });
  on(el, 'dragleave', '.m-c', (e, c) => c.classList.remove('drop'));
  on(el, 'drop', '.m-c', async (e, c) => {
    e.preventDefault(); c.classList.remove('drop');
    const ev = findEv(dragKey); dragKey = null;
    if (!ev) return;
    const shift = Number(c.dataset.day) - startOfDay(ev.start);
    if (!shift) return;
    try { await cal.moveEvent(ev, ev.start + shift, ev.end + shift); } catch (err) { toast(err?.msg || 'No se pudo mover.', 'error'); }
  });
  wireGrid();
  const re = debounce(() => { if (el?.isConnected && visible) (layerSig() !== st.layers ? render() : renderBody()); }, 120);
  offs.push(bus.on('calendar:change', re));
  offs.push(bus.on('store:change', ({ kind }) => { if (cal.KINDS.includes(kind) || kind === 'meta') re(); }));
  offs.push(bus.on('gcal:status', () => { const s = el?.querySelector('#cal-sync'); if (s) s.innerHTML = syncLine(); }));
  clearInterval(nowTimer);
  nowTimer = setInterval(() => { if (visible && el?.isConnected) { placeNowLine(); if (st.view === 'upcoming' || st.view === 'day') re(); } }, 60000);
}

export default {
  async mount(root, c) {
    el = root; ctx = c;
    st.view ||= cal.calMeta().view || 'week';
    if (innerWidth < 640 && st.view === 'week') st.view = 'agenda';
    await cal.ensureLoaded();
    await store.load('docs').catch(() => {});
    render(); wire();
    if (gcal.meta().connected) { if (Date.now() - gcal.meta().lastSync > 60000) gcal.syncNow({ quiet: true }).catch(() => {}); }
    this.onParams(c.params || {});
  },
  onParams(p) {
    if (p.date) { st.anchor = startOfDay(p.date); st.scrolled = false; }
    if (p.view && VIEWS.some(([k]) => k === p.view)) st.view = p.view;
    if (p.date || p.view) render();
    if (p.create) editor(null, p.create);
    if (p.action === 'new') editor();
  },
  onVisibility(v) { visible = v; if (v) renderBody(); },
  unmount() { offs.forEach((f) => f()); offs = []; clearInterval(nowTimer); document.querySelector('.evp-wrap')?.remove(); },
};
void promptDialog; void docText; void gcal;
