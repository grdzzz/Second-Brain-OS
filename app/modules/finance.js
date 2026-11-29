// Personal finance: income, expenses and scheduled payments. Local and deterministic.
// "Dinero libre" = current balance − scheduled payments due in the next 30 days.
import { store } from '../core/store.js';
import { icon } from '../core/icons.js';
import { on, toast, modal, confirmDialog, empty, fieldHtml, readFields, scheduler } from '../core/ui.js';
import { esc, dayKey, parseDayKey, fmtDue, bus, cap, DAY } from '../core/util.js';

const col = () => store.col('money');
const fmeta = () => store.meta('finance', { initial: 0, currency: 'EUR' });
const CATS = ['Comida', 'Transporte', 'Estudios', 'Suscripciones', 'Ocio', 'Ropa', 'Salud', 'Empresa', 'Ahorro', 'Sueldo', 'Otros'];
let el, ctx, offs = [];
const st = { month: dayKey().slice(0, 7) };

export function summary(now = Date.now()) {
  const m = fmeta();
  const fmt = (n) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: m.currency || 'EUR', maximumFractionDigits: 2 }).format(n || 0);
  const today = dayKey(now), month = today.slice(0, 7), lim = dayKey(now + 30 * DAY);
  const list = col().loaded ? col().all() : [];
  const real = list.filter((x) => !x.planned && x.date <= today);
  const balance = (Number(m.initial) || 0) + real.reduce((a, x) => a + (Number(x.amount) || 0), 0);
  const thisMonth = real.filter((x) => x.date.startsWith(month));
  const spentMonth = -thisMonth.filter((x) => x.amount < 0).reduce((a, x) => a + x.amount, 0);
  const incomeMonth = thisMonth.filter((x) => x.amount > 0).reduce((a, x) => a + x.amount, 0);
  const planned = list.filter((x) => x.planned && x.amount < 0 && x.date <= lim).sort((a, b) => a.date.localeCompare(b.date));
  const free = balance + planned.reduce((a, x) => a + x.amount, 0);
  return { balance, spentMonth, incomeMonth, free, planned, nextPayment: planned.find((x) => x.date >= today) || planned[0] || null, fmt, monthName: cap(new Date(now).toLocaleDateString('es-ES', { month: 'long' })) };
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

function render() {
  if (!el?.isConnected) return;
  const s = summary();
  const list = col().all().filter((x) => x.date.startsWith(st.month)).sort((a, b) => b.date.localeCompare(a.date));
  const byCat = {};
  list.filter((x) => !x.planned && x.amount < 0).forEach((x) => { byCat[x.category] = (byCat[x.category] || 0) - x.amount; });
  const max = Math.max(1, ...Object.values(byCat));
  const [y, m] = st.month.split('-').map(Number);
  el.innerHTML = `<div class="page"><div class="page-head"><div><h1>Finanzas</h1><div class="sub">Tus movimientos reales; nada se inventa ni se conecta a bancos.</div></div><div class="actions"><button class="btn" data-a="settings">${icon('settings', 14)}Saldo inicial</button><button class="btn btn-primary" data-a="new">${icon('plus', 14)}Movimiento</button></div></div>
    <div class="stats"><div class="stat"><b>${s.fmt(s.free)}</b><span>dinero libre (tras pagos previstos 30 días)</span></div><div class="stat"><b>${s.fmt(s.balance)}</b><span>saldo actual</span></div><div class="stat"><b>${s.fmt(s.spentMonth)}</b><span>gastado en ${esc(s.monthName.toLowerCase())}</span></div><div class="stat"><b>${s.fmt(s.incomeMonth)}</b><span>ingresos del mes</span></div></div>
    ${s.planned.length ? `<div class="card" style="margin-bottom:14px"><div class="card-head"><h3>Pagos previstos (30 días)</h3></div>${s.planned.map((x) => `<div class="mini-row"><span class="grow">${esc(x.concept)}</span><span class="s">${fmtDue(parseDayKey(x.date))}</span><b class="num">${s.fmt(x.amount)}</b><button class="btn btn-sm" data-paid="${x.id}">Pagado</button></div>`).join('')}</div>` : ''}
    <div class="lib-tools"><button class="icon-btn" data-m="-1">${icon('left')}</button><b>${cap(new Date(y, m - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }))}</b><button class="icon-btn" data-m="1">${icon('right')}</button></div>
    <div class="grid2"><div class="list-card">${list.length ? list.map((x) => `<div class="row" data-x="${x.id}" style="${x.planned ? 'opacity:.6' : ''}"><div class="grow"><div class="t">${esc(x.concept)}${x.planned ? ' <span class="chip">previsto</span>' : ''}</div><div class="s">${esc(x.category)} · ${esc(x.date)}</div></div><b class="num" style="color:${x.amount < 0 ? 'var(--text)' : 'var(--ok)'}">${s.fmt(x.amount)}</b></div>`).join('') : empty('wallet', 'Sin movimientos este mes')}</div>
    <div class="card"><div class="card-head"><h3>Gasto por categoría</h3></div>${Object.keys(byCat).length ? `<div class="hbars">${Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<div class="hbar"><span>${esc(c)}</span><div class="bar"><i style="width:${(v / max) * 100}%"></i></div><span class="num">${s.fmt(v)}</span></div>`).join('')}</div>` : '<p class="small dim">Sin gastos este mes.</p>'}</div></div></div>`;
}

export default {
  mount(root, c) {
    el = root; ctx = c;
    on(el, 'click', '[data-a]', async (e, b) => {
      if (b.dataset.a === 'new') edit();
      if (b.dataset.a === 'settings') { const { value } = await modal({ title: 'Saldo inicial', body: fieldHtml({ id: 'ini', label: 'Saldo antes del primer movimiento registrado', type: 'number', step: 0.01, value: fmeta().initial }), actions: [{ label: 'Cancelar', value: null }, { label: 'Guardar', kind: 'primary', value: (w) => Number(w.querySelector('#f-ini').value) || 0 }] }); if (value != null) { store.setMeta('finance', { initial: value }); render(); } }
    });
    on(el, 'click', '[data-x]', (e, b) => edit(col().get(b.dataset.x)));
    on(el, 'click', '[data-paid]', (e, b) => { col().patch(b.dataset.paid, { planned: false, date: dayKey() }); toast('Marcado como pagado', 'ok'); });
    on(el, 'click', '[data-m]', (e, b) => { const [y, m] = st.month.split('-').map(Number); const d = new Date(y, m - 1 + Number(b.dataset.m), 1); st.month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; render(); });
    const re = scheduler(() => { if (!document.querySelector('.modal-wrap')) render(); });
    offs.push(bus.on('store:change', ({ kind }) => (kind === 'money' || kind === 'meta') && re()));
    render();
    if (c.params?.action === 'new') edit();
  },
  onParams(p) { if (p.action === 'new') edit(); },
  unmount() { offs.forEach((f) => f()); offs = []; },
};
