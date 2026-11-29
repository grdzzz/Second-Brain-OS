// Personal finance: income, expenses, scheduled payments and RECURRING rules (salary,
// rent, subscriptions…). Local and deterministic, no bank connections.
// "Dinero libre" = current balance − scheduled payments due in the next 30 days.
// Recurring rules (kind 'recurring') generate occurrences by date. Past occurrences are written
// as movements with a deterministic id (rc_<rule>_<date>, so never twice) when Finanzas opens:
//   mode 'auto'    → real movement on its date (e.g. salary, direct debit)
//   mode 'confirm' → planned movement you confirm with «Pagado»/«Cobrado»
// Until written (and for the next 30 days) they are counted virtually, so the balance and the
// desktop widget are right without writing from a render.
import { store } from '../core/store.js';
import { icon } from '../core/icons.js';
import { on, toast, modal, confirmDialog, empty, fieldHtml, readFields, scheduler } from '../core/ui.js';
import { esc, dayKey, parseDayKey, fmtDue, bus, cap, DAY } from '../core/util.js';

const col = () => store.col('money');
const rcol = () => store.col('recurring');
export const FREQS = [['monthly', 'Cada mes'], ['weekly', 'Cada semana'], ['biweekly', 'Cada 2 semanas'], ['quarterly', 'Cada 3 meses'], ['yearly', 'Cada año']];
const freqName = (f) => (FREQS.find((x) => x[0] === f) || FREQS[0])[1];
// occurrence dates (YYYY-MM-DD) of a rule within [from, to] (inclusive, day keys)
export function occurrences(r, from, to) {
  const out = [];
  if (!r?.start || r.paused) return out;
  const end = r.until && r.until < to ? r.until : to;
  const s = parseDayKey(r.start), d0 = new Date(s), dom = d0.getDate();
  for (let i = 0; i < 600; i++) {
    let t;
    if (r.freq === 'weekly' || r.freq === 'biweekly') t = s + i * (r.freq === 'weekly' ? 7 : 14) * DAY;
    else {
      const step = r.freq === 'yearly' ? 12 : r.freq === 'quarterly' ? 3 : 1;
      const y = d0.getFullYear(), m = d0.getMonth() + i * step;
      const last = new Date(y, m + 1, 0).getDate();          // day 31 → last day of short months
      t = new Date(y, m, Math.min(dom, last), 12).getTime();
    }
    const k = dayKey(t);
    if (k > end) break;
    if (k >= from) out.push(k);
  }
  return out;
}
const occId = (r, k) => `rc_${r.id}_${k.replace(/-/g, '')}`;
const occDoc = (r, k) => ({ id: occId(r, k), amount: r.amount, concept: r.concept, category: r.category, date: k, planned: r.mode === 'confirm', recurringId: r.id });
// occurrences that are due (≤ today) but not written yet
function dueUnwritten(r, today = dayKey()) {
  const from = r.applied && r.applied >= r.start ? dayKey(parseDayKey(r.applied) + DAY) : r.start;
  return occurrences(r, from, today).filter((k) => !col().get(occId(r, k)));
}
// Write due occurrences (on explicit app open, never from render). Idempotent.
export function applyRecurring() {
  if (!rcol().loaded || !col().loaded) return 0;
  const today = dayKey(); let n = 0;
  for (const r of rcol().all()) {
    const due = dueUnwritten(r, today);
    for (const k of due) { col().put(occDoc(r, k)); n++; }
    if (due.length || r.applied !== today) rcol().patch(r.id, { applied: today });
  }
  return n;
}
export function nextOccurrence(r, today = dayKey()) { return occurrences(r, today, dayKey(parseDayKey(today) + 400 * DAY))[0] || null; }
const fmeta = () => store.meta('finance', { initial: 0, currency: 'EUR' });
const CATS = ['Comida', 'Transporte', 'Estudios', 'Suscripciones', 'Ocio', 'Ropa', 'Salud', 'Empresa', 'Ahorro', 'Sueldo', 'Otros'];
let el, ctx, offs = [];
const st = { month: dayKey().slice(0, 7) };

export function summary(now = Date.now()) {
  const m = fmeta();
  const fmt = (n) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: m.currency || 'EUR', maximumFractionDigits: 2 }).format(n || 0);
  const today = dayKey(now), month = today.slice(0, 7), lim = dayKey(now + 30 * DAY);
  const written = col().loaded ? col().all() : [];
  const rules = rcol().loaded ? rcol().all() : [];
  // virtual: due-but-unwritten occurrences + the next 30 days of every rule
  const virtual = [];
  for (const r of rules) {
    for (const k of col().loaded ? dueUnwritten(r, today) : []) virtual.push({ ...occDoc(r, k), virtual: true });
    for (const k of occurrences(r, dayKey(now + DAY), lim)) if (!col().get?.(occId(r, k))) virtual.push({ ...occDoc(r, k), planned: true, virtual: true });
  }
  const list = [...written, ...virtual];
  const real = list.filter((x) => !x.planned && x.date <= today);
  const balance = (Number(m.initial) || 0) + real.reduce((a, x) => a + (Number(x.amount) || 0), 0);
  const thisMonth = real.filter((x) => x.date.startsWith(month));
  const spentMonth = -thisMonth.filter((x) => x.amount < 0).reduce((a, x) => a + x.amount, 0);
  const incomeMonth = thisMonth.filter((x) => x.amount > 0).reduce((a, x) => a + x.amount, 0);
  const planned = list.filter((x) => x.planned && x.amount < 0 && x.date <= lim).sort((a, b) => a.date.localeCompare(b.date));
  const plannedIn = list.filter((x) => x.planned && x.amount > 0 && x.date <= lim).sort((a, b) => a.date.localeCompare(b.date));
  const free = balance + planned.reduce((a, x) => a + x.amount, 0);
  const monthly = rules.filter((r) => !r.paused && (!r.until || r.until >= today)).reduce((a, r) => a + r.amount * ({ weekly: 52 / 12, biweekly: 26 / 12, quarterly: 1 / 3, yearly: 1 / 12 }[r.freq] || 1), 0);
  return { balance, spentMonth, incomeMonth, free, planned, plannedIn, monthly, rules, nextIncome: plannedIn[0] || null, nextPayment: planned.find((x) => x.date >= today) || planned[0] || null, fmt, monthName: cap(new Date(now).toLocaleDateString('es-ES', { month: 'long' })) };
}

async function edit(x = {}) {
  const F = [
    { id: 'kind', label: 'Tipo', type: 'select', value: x.amount > 0 ? 'in' : 'out', options: [['out', 'Gasto'], ['in', 'Ingreso']] },
    { id: 'amount', label: 'Importe', type: 'number', step: 0.01, min: 0, value: x.amount ? Math.abs(x.amount) : '' },
    { id: 'concept', label: 'Concepto', value: x.concept || '', required: true },
    { id: 'category', label: 'Categoría', type: 'select', value: x.category || 'Otros', options: CATS.map((c) => [c, c]) },
    { id: 'date', label: 'Fecha', type: 'date', value: x.date || dayKey() },
    { id: 'planned', label: 'Es un pago o ingreso previsto (aún no ha ocurrido)', type: 'checkbox', value: !!x.planned },
  ];
  const { value } = await modal({ title: x.id ? 'Editar movimiento' : 'Nuevo movimiento', body: `<div class="form-grid">${F.map(fieldHtml).join('')}</div>`, actions: [...(x.id ? [{ label: 'Eliminar', kind: 'danger', value: 'delete' }] : []), { label: 'Cancelar', value: null }, { label: 'Guardar', kind: 'primary', value: (w) => readFields(w, F) }] });
  if (value === 'delete') { if (await confirmDialog('¿Eliminar este movimiento?', { danger: true, ok: 'Eliminar' })) col().remove(x.id); return; }
  if (!value) return;
  if (!(value.amount > 0) || !value.concept.trim()) return toast('Indica importe y concepto.', 'error');
  col().put({ ...x, amount: (value.kind === 'in' ? 1 : -1) * Math.round(value.amount * 100) / 100, concept: value.concept.trim(), category: value.category, date: value.date || dayKey(), planned: value.planned });
}

async function editRule(r = {}) {
  const F = [
    { id: 'kind', label: 'Tipo', type: 'select', value: r.amount > 0 || (!r.id && r.kind === 'in') ? 'in' : 'out', options: [['in', 'Sueldo / ingreso recurrente'], ['out', 'Pago recurrente (alquiler, suscripción…)']] },
    { id: 'amount', label: 'Importe', type: 'number', step: 0.01, min: 0, value: r.amount ? Math.abs(r.amount) : '' },
    { id: 'concept', label: 'Concepto', value: r.concept || '', required: true, placeholder: 'Sueldo, Netflix, alquiler…' },
    { id: 'category', label: 'Categoría', type: 'select', value: r.category || (r.kind === 'in' ? 'Sueldo' : 'Suscripciones'), options: CATS.map((c) => [c, c]) },
    { id: 'freq', label: 'Frecuencia', type: 'select', value: r.freq || 'monthly', options: FREQS },
    { id: 'start', label: 'Primera vez (fecha)', type: 'date', value: r.start || dayKey() },
    { id: 'until', label: 'Hasta (opcional)', type: 'date', value: r.until || '' },
    { id: 'mode', label: 'Cuando llegue la fecha', type: 'select', value: r.mode || 'auto', options: [['auto', 'Apuntarlo solo (cargo o ingreso automático)'], ['confirm', 'Dejarlo como previsto y lo confirmo yo']] },
  ];
  const { value } = await modal({
    title: r.id ? 'Editar recurrente' : 'Nuevo sueldo o pago recurrente',
    body: `<div class="form-grid">${F.map(fieldHtml).join('')}</div><p class="small dim">Se calcula en tu dispositivo. Los mensuales del día 29–31 caen el último día en los meses más cortos. Cambiar el importe no modifica los movimientos ya apuntados.</p>`,
    actions: [...(r.id ? [{ label: 'Eliminar', kind: 'danger', value: 'delete' }, { label: r.paused ? 'Reanudar' : 'Pausar', value: 'pause' }] : []), { label: 'Cancelar', value: null }, { label: 'Guardar', kind: 'primary', value: (w) => readFields(w, F) }],
  });
  if (value === 'pause') { rcol().patch(r.id, { paused: !r.paused, applied: dayKey() }); toast(r.paused ? 'Reanudado' : 'Pausado: no generará más movimientos', 'ok'); return; }
  if (value === 'delete') {
    if (!(await confirmDialog(`¿Eliminar «${r.concept}»? Los movimientos ya apuntados se conservan; se quitan los previstos sin confirmar.`, { danger: true, ok: 'Eliminar' }))) return;
    for (const x of col().all().filter((x) => x.recurringId === r.id && x.planned)) col().remove(x.id);
    rcol().remove(r.id); return;
  }
  if (!value) return;
  if (!(value.amount > 0) || !value.concept.trim() || !value.start) return toast('Indica importe, concepto y fecha.', 'error');
  if (value.until && value.until < value.start) return toast('La fecha final es anterior a la primera.', 'error');
  const rule = { ...r, amount: (value.kind === 'in' ? 1 : -1) * Math.round(value.amount * 100) / 100, concept: value.concept.trim(), category: value.category, freq: value.freq, start: value.start, until: value.until || '', mode: value.mode };
  // past dates on a NEW rule: ask whether to back-fill them
  if (!r.id && value.start < dayKey()) {
    const past = occurrences(rule, value.start, dayKey()).length;
    if (past) { const { value: bf } = await modal({ title: 'Fechas pasadas', body: `<p>La primera fecha ya pasó: hay ${past} ${past === 1 ? 'vez' : 'veces'} hasta hoy.</p>`, actions: [{ label: 'Solo desde hoy', value: 'no' }, { label: `Apuntar las ${past}`, kind: 'primary', value: 'yes' }] }); if (bf !== 'yes') rule.applied = dayKey(Date.now() - DAY); }
  }
  rcol().put(rule);
  applyRecurring();
  toast(r.id ? 'Recurrente actualizado' : `${rule.amount > 0 ? 'Ingreso' : 'Pago'} recurrente creado · ${freqName(rule.freq).toLowerCase()}`, 'ok');
}

function rulesCard(s) {
  const rules = s.rules.slice().sort((a, b) => (a.paused - b.paused) || (b.amount - a.amount));
  return `<div class="card" style="margin-bottom:14px"><div class="card-head"><h3 style="display:flex;align-items:center;gap:6px">${icon('refresh', 15)}Sueldos y pagos recurrentes</h3><span class="act">${rules.length ? `<span class="small dim">≈ ${s.fmt(s.monthly)}/mes neto</span>` : ''}<button class="btn btn-sm" data-a="rule">${icon('plus', 13)}Añadir</button></span></div>
    ${rules.length ? rules.map((r) => { const n = nextOccurrence(r); return `<div class="mini-row" data-rule="${r.id}" style="cursor:pointer;${r.paused ? 'opacity:.5' : ''}"><span class="grow"><b>${esc(r.concept)}</b> <span class="small dim">· ${esc(freqName(r.freq).toLowerCase())}${r.mode === 'confirm' ? ' · lo confirmo yo' : ' · automático'}${r.paused ? ' · en pausa' : ''}</span></span><span class="s">${n && !r.paused ? 'próximo ' + fmtDue(parseDayKey(n)) : r.until && r.until < dayKey() ? 'terminado' : '—'}</span><b class="num" style="color:${r.amount > 0 ? 'var(--ok)' : 'var(--text)'}">${s.fmt(r.amount)}</b></div>`; }).join('') : '<p class="small dim" style="margin:0">Añade tu sueldo, el alquiler o las suscripciones una vez y se apuntan solos cada mes (o cada semana, o cada año).</p>'}</div>`;
}

function render() {
  if (!el?.isConnected) return;
  const s = summary();
  const [mFrom, mTo] = [st.month + '-01', st.month + '-31'];
  const virtualMonth = s.rules.flatMap((r) => occurrences(r, mFrom > dayKey() ? mFrom : dayKey(parseDayKey(dayKey()) + DAY), mTo).filter((k) => !col().get(occId(r, k))).map((k) => ({ ...occDoc(r, k), planned: true, virtual: true })));
  const list = [...col().all().filter((x) => x.date.startsWith(st.month)), ...virtualMonth].sort((a, b) => b.date.localeCompare(a.date));
  const byCat = {};
  list.filter((x) => !x.planned && x.amount < 0).forEach((x) => { byCat[x.category] = (byCat[x.category] || 0) - x.amount; });
  const max = Math.max(1, ...Object.values(byCat));
  const [y, m] = st.month.split('-').map(Number);
  el.innerHTML = `<div class="page"><div class="page-head"><div><h1>Finanzas</h1><div class="sub">Tus movimientos reales; nada se inventa ni se conecta a bancos.</div></div><div class="actions"><button class="btn" data-a="settings">${icon('settings', 14)}Saldo inicial</button><button class="btn" data-a="rule">${icon('refresh', 14)}Recurrente</button><button class="btn btn-primary" data-a="new">${icon('plus', 14)}Movimiento</button></div></div>
    <div class="stats"><div class="stat"><b>${s.fmt(s.free)}</b><span>dinero libre (tras pagos previstos 30 días)</span></div><div class="stat"><b>${s.fmt(s.balance)}</b><span>saldo actual</span></div><div class="stat"><b>${s.fmt(s.spentMonth)}</b><span>gastado en ${esc(s.monthName.toLowerCase())}</span></div><div class="stat"><b>${s.fmt(s.incomeMonth)}</b><span>ingresos del mes</span></div></div>
    ${rulesCard(s)}
    ${s.planned.length || s.plannedIn.length ? `<div class="card" style="margin-bottom:14px"><div class="card-head"><h3>Previsto en los próximos 30 días</h3></div>${[...s.planned, ...s.plannedIn].sort((a, b) => a.date.localeCompare(b.date)).map((x) => `<div class="mini-row"><span class="grow">${esc(x.concept)}${x.recurringId ? ` <span class="chip">${icon('refresh', 11)}recurrente</span>` : ''}</span><span class="s">${fmtDue(parseDayKey(x.date))}</span><b class="num" style="color:${x.amount > 0 ? 'var(--ok)' : 'var(--text)'}">${s.fmt(x.amount)}</b>${x.virtual ? '' : `<button class="btn btn-sm" data-paid="${x.id}">${x.amount > 0 ? 'Cobrado' : 'Pagado'}</button>`}</div>`).join('')}</div>` : ''}
    <div class="lib-tools"><button class="icon-btn" data-m="-1">${icon('left')}</button><b>${cap(new Date(y, m - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }))}</b><button class="icon-btn" data-m="1">${icon('right')}</button></div>
    <div class="grid2"><div class="list-card">${list.length ? list.map((x) => `<div class="row" ${x.virtual ? `data-rule="${x.recurringId}"` : `data-x="${x.id}"`} style="${x.planned ? 'opacity:.6' : ''}"><div class="grow"><div class="t">${esc(x.concept)}${x.planned ? ' <span class="chip">previsto</span>' : ''}${x.recurringId ? ` <span class="chip">${icon('refresh', 11)}recurrente</span>` : ''}</div><div class="s">${esc(x.category)} · ${esc(x.date)}</div></div><b class="num" style="color:${x.amount < 0 ? 'var(--text)' : 'var(--ok)'}">${s.fmt(x.amount)}</b></div>`).join('') : empty('wallet', 'Sin movimientos este mes')}</div>
    <div class="card"><div class="card-head"><h3>Gasto por categoría</h3></div>${Object.keys(byCat).length ? `<div class="hbars">${Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<div class="hbar"><span>${esc(c)}</span><div class="bar"><i style="width:${(v / max) * 100}%"></i></div><span class="num">${s.fmt(v)}</span></div>`).join('')}</div>` : '<p class="small dim">Sin gastos este mes.</p>'}</div></div></div>`;
}

export default {
  mount(root, c) {
    el = root; ctx = c;
    on(el, 'click', '[data-a]', async (e, b) => {
      if (b.dataset.a === 'new') edit();
      if (b.dataset.a === 'rule') editRule();
      if (b.dataset.a === 'settings') { const { value } = await modal({ title: 'Saldo inicial', body: fieldHtml({ id: 'ini', label: 'Saldo antes del primer movimiento registrado', type: 'number', step: 0.01, value: fmeta().initial }), actions: [{ label: 'Cancelar', value: null }, { label: 'Guardar', kind: 'primary', value: (w) => Number(w.querySelector('#f-ini').value) || 0 }] }); if (value != null) { store.setMeta('finance', { initial: value }); render(); } }
    });
    on(el, 'click', '[data-x]', (e, b) => edit(col().get(b.dataset.x)));
    on(el, 'click', '[data-rule]', (e, b) => { const r = rcol().get(b.dataset.rule); if (r) editRule(r); });
    on(el, 'click', '[data-paid]', (e, b) => { col().patch(b.dataset.paid, { planned: false, date: dayKey() }); toast('Marcado como pagado', 'ok'); });
    on(el, 'click', '[data-m]', (e, b) => { const [y, m] = st.month.split('-').map(Number); const d = new Date(y, m - 1 + Number(b.dataset.m), 1); st.month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; render(); });
    const re = scheduler(() => { if (!document.querySelector('.modal-wrap')) render(); });
    offs.push(bus.on('store:change', ({ kind }) => (kind === 'money' || kind === 'recurring' || kind === 'meta') && re()));
    const n = applyRecurring(); // explicit open of Finanzas: write due recurring movements (idempotent)
    if (n) toast(`${n} movimiento(s) recurrente(s) apuntado(s)`, 'ok');
    render();
    if (c.params?.action === 'new') edit();
    if (c.params?.action === 'recurring') editRule();
  },
  onParams(p) { if (p.action === 'new') edit(); if (p.action === 'recurring') editRule(); },
  unmount() { offs.forEach((f) => f()); offs = []; },
};
