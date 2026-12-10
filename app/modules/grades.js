// Calificaciones — read-only view of the student's real grade book (Google Sheets, the one
// configured in Notas y deberes). Nothing is written to the sheet and no AI is used.
// Layout (verified on the real sheet):
//   Resumen: row 3 C = minimum to pass; header row "Asignatura | RA1..RA9 | Nota final | Estado".
//   <Subject tab>: row 4 RA headers every 4 columns (A, E, I…); row 5 "Nota del RA" value at +1;
//   row 6 RA weight (%) at +1; rows 9–48 activities: name | grade (0-10) | weight (%).
// Derived locally: per RA and per subject, the average needed in what is still ungraded to reach
// the pass mark (weighted, same rule as the sheet: averages of what already has a grade).
import { store } from '../core/store.js';
import { icon } from '../core/icons.js';
import { on, toast, empty } from '../core/ui.js';
import { esc, bus, fmtRel } from '../core/util.js';
import { call, SERVERS, connectorError, getMcp } from '../core/connectors.js';
import { subjects } from '../core/subjects.js';

const cfg = () => store.meta('school', { sheetId: '', sheetName: '', tabs: [] });
export const cache = () => store.meta('gradesCache', { at: 0, min: 5, avg: null, subjects: [] });
const q = (tab) => `'${String(tab).replace(/'/g, "''")}'`;
const num = (v) => { const s = String(v ?? '').trim().replace(/\s/g, '').replace(',', '.').replace('%', ''); if (!s || s === '–' || s === '-') return null; const n = Number(s); return Number.isFinite(n) ? n : null; };
const f1 = (n) => (n == null ? '—' : n.toLocaleString('es-ES', { minimumFractionDigits: n % 1 ? 1 : 0, maximumFractionDigits: 2 }));
const key = (n) => String(n || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
let el, ctx, offs = [];
const st = { loading: false, err: '', open: null };

// average needed on the remaining weight W_r so that (S + x·W_r) / (W_g + W_r) ≥ min
export function needed(items, min) {
  const g = items.filter((i) => i.grade != null && i.weight > 0), r = items.filter((i) => i.grade == null && i.weight > 0);
  const S = g.reduce((a, i) => a + i.grade * i.weight, 0), Wg = g.reduce((a, i) => a + i.weight, 0), Wr = r.reduce((a, i) => a + i.weight, 0);
  if (!Wr) return { done: true, value: Wg ? S / Wg : null };
  return { done: false, value: (min * (Wg + Wr) - S) / Wr, remaining: r.map((i) => i.name), weightLeft: Wr / (Wg + Wr) };
}
export function parseTab(rows) {
  const out = [];
  const head = rows[0] || [];
  for (let c = 0; c < head.length; c++) {
    if (!/^RA\s*\d+/i.test(String(head[c] || '').trim())) continue;
    const acts = [];
    for (let r = 5; r < rows.length; r++) {
      const name = String(rows[r]?.[c] || '').trim(), grade = num(rows[r]?.[c + 1]), weight = num(rows[r]?.[c + 2]);
      if (!name || (grade == null && !weight)) continue;
      // template rows "Actividad 1…10" without a grade are unused placeholders, not pending work
      if (grade == null && /^actividad\s*\d+$/i.test(name)) continue;
      acts.push({ name, grade, weight: weight || 0 });
    }
    out.push({ name: String(head[c]).trim(), grade: num(rows[1]?.[c + 1]), weight: num(rows[2]?.[c + 1]) || 0, acts });
  }
  return out;
}

// Resumen tab → subjects. Header rows («Asignatura | … | Estado», possibly repeated) and rows
// that are not one of the sheet's subject tabs are skipped: reading them as a tab made Sheets
// fail with «Unable to parse range: 'Asignatura'!A4:AJ48».
export function parseSummary(rows, tabs = []) {
  const min = num(rows[2]?.[2]) ?? 5;
  const h = rows.findIndex((r) => /asignatura/i.test(String(r?.[0] || '')));
  const tabKeys = new Set((tabs || []).map(key));
  const list = [];
  let avg = null;
  for (let i = h + 1; h >= 0 && i < rows.length; i++) {
    const r = rows[i] || [];
    if (!r[0]) continue;
    if (/media general/i.test(r[0])) { avg = num(r[10]); continue; }
    if (/^(asignatura|assignatura|subject|materia|mòdul|modulo|módulo)s?$/i.test(String(r[0]).trim()) || /^estado$/i.test(String(r[11] || '').trim())) continue;
    if (tabKeys.size && !tabKeys.has(key(r[0]))) continue;
    list.push({ name: String(r[0]).trim(), final: num(r[10]), status: String(r[11] || ''), ras: [] });
  }
  return { min, avg, list };
}
export async function refresh() {
  const c = cfg();
  if (!c.sheetId) throw { msg: 'Primero conecta tu hoja de notas en «Notas y deberes» → Configurar.' };
  const S = SERVERS.sheets;
  const res = await call(S, 'get_values', { spreadsheetId: c.sheetId, range: 'Resumen!A1:L40' }, { read: true, cache: false });
  const rows = res?.values || [];
  const { min, avg, list } = parseSummary(rows, c.tabs);
  for (const s of list) { // one read per subject tab (sequential: gentle on the connector)
    try { const t = await call(S, 'get_values', { spreadsheetId: c.sheetId, range: `${q(s.name)}!A4:AJ48` }, { read: true, cache: false }); s.ras = parseTab(t?.values || []); }
    catch (e) { s.err = connectorError(e, S); }
  }
  store.setMeta('gradesCache', { at: Date.now(), min, avg, subjects: list });
  bus.emit('grades:change');
  return list;
}

function verdict(n, min) {
  if (n.done) return n.value != null && n.value >= min ? `<span style="color:var(--ok)">Aprobada con todo evaluado</span>` : n.value != null ? `<span style="color:var(--danger)">Todo evaluado: por debajo de ${f1(min)}</span>` : '';
  if (n.value <= 0) return `<span style="color:var(--ok)">Aprobada pase lo que pase</span> <span class="dim">(queda un ${Math.round(n.weightLeft * 100)} %)</span>`;
  if (n.value > 10) return `<span style="color:var(--danger)">Con lo que queda no llega al ${f1(min)}</span>`;
  return `Para el ${f1(min)} te basta un <b>${f1(Math.ceil(n.value * 10) / 10)}</b> de media en lo que queda <span class="dim">(${Math.round(n.weightLeft * 100)} % de la nota)</span>`;
}
const color = (name) => subjects().find((s) => key(s.name) === key(name))?.color || 'var(--accent)';

function render() {
  if (!el?.isConnected) return;
  const c = cfg(), g = cache();
  const head = `<div class="page-head"><div><h1>Calificaciones</h1><div class="sub">${c.sheetId ? `De tu hoja «${esc(c.sheetName || 'Notas')}» · solo lectura${g.at ? ' · actualizado ' + fmtRel(g.at) : ''}` : 'Lee tu hoja de notas de Google Sheets.'}</div></div>
    <div class="actions">${c.sheetId ? `<a class="btn" href="https://docs.google.com/spreadsheets/d/${encodeURIComponent(c.sheetId)}/edit" target="_blank" rel="noopener noreferrer">${icon('link', 14)}Abrir hoja</a>` : ''}<button class="btn btn-primary" data-a="refresh" ${st.loading || !c.sheetId ? 'disabled' : ''}>${st.loading ? '<span class="spin"></span>' : icon('refresh', 14)}Actualizar</button></div></div>`;
  if (!c.sheetId) { el.innerHTML = `<div class="page">${head}${empty('chart', 'Sin hoja de notas', 'Configura tu hoja en «Notas y deberes» y vuelve aquí.')}<div style="text-align:center"><button class="btn" data-a="school">Ir a Notas y deberes</button></div></div>`; return; }
  const list = (g.subjects || []).filter((x) => !/^(asignatura|assignatura|subject)s?$/i.test(String(x.name).trim())); // old caches (pre-3.9) may hold the header row
  const graded = list.filter((s) => s.final != null);
  const passed = graded.filter((s) => s.final >= g.min).length;
  el.innerHTML = `<div class="page">${head}
    ${st.err ? `<div class="card" style="border-color:var(--danger);margin-bottom:12px">${icon('alert', 15)} ${esc(st.err)}</div>` : ''}
    ${list.length ? `<div class="stats"><div class="stat"><b>${f1(g.avg)}</b><span>media general</span></div><div class="stat"><b>${passed}/${graded.length}</b><span>asignaturas aprobando</span></div><div class="stat"><b>${f1(g.min)}</b><span>nota para aprobar</span></div><div class="stat"><b>${list.length - graded.length}</b><span>sin notas aún</span></div></div>
    <div class="grid2">${list.map((s) => { const n = needed(s.ras.map((r) => ({ name: r.name, grade: r.grade, weight: r.weight })), g.min); const open = st.open === s.name; return `<div class="card" style="cursor:pointer" data-sub="${esc(s.name)}"><div class="card-head"><i class="swatch" style="background:${esc(color(s.name))}"></i><h3 style="font-size:16px">${esc(s.name)}</h3><span class="act"><b class="num" style="font-size:20px;color:${s.final == null ? 'var(--text3)' : s.final >= g.min ? 'var(--ok)' : 'var(--danger)'}">${f1(s.final)}</b></span></div>
      ${s.err ? `<div class="small" style="color:var(--danger)">${esc(s.err)}</div>` : ''}
      ${s.ras.length ? `<div class="hbars">${s.ras.map((r) => `<div class="hbar"><span>${esc(r.name)} <span class="dim">${f1(r.weight)}%</span></span><div class="bar"><i style="width:${(r.grade ?? 0) * 10}%;background:${r.grade == null ? 'transparent' : r.grade >= g.min ? 'var(--ok)' : 'var(--danger)'}"></i></div><span class="num">${f1(r.grade)}</span></div>`).join('')}</div>` : `<div class="small dim">${esc(s.status || 'Sin datos')}</div>`}
      ${s.ras.length ? `<div class="small" style="margin-top:8px">${verdict(n, g.min)}</div>` : ''}
      ${open ? s.ras.map((r) => { const rn = needed(r.acts, g.min); return `<div style="margin-top:10px"><div class="small" style="font-weight:600">${esc(r.name)} · ${f1(r.grade)} <span class="dim">· ${rn.done ? (r.acts.length ? 'sin actividades pendientes apuntadas' : 'sin actividades') : rn.value <= 0 ? 'aprobado pase lo que pase' : rn.value > 10 ? 'no llega al ' + f1(g.min) : 'te basta un ' + f1(Math.ceil(rn.value * 10) / 10) + ' en lo que queda'}</span></div>${r.acts.map((a) => `<div class="mini-row"><span class="grow" style="${a.grade == null ? 'opacity:.6' : ''}">${esc(a.name)}</span><span class="s">${f1(a.weight)}%</span><b class="num">${f1(a.grade)}</b></div>`).join('')}</div>`; }).join('') : `<div class="small dim" style="margin-top:6px">${s.ras.length ? 'Toca para ver las actividades' : ''}</div>`}
    </div>`; }).join('')}</div>` : st.loading ? '<div class="thinking"><span class="spin"></span>Leyendo tu hoja de notas…</div>' : empty('chart', 'Aún no se ha leído la hoja', 'Pulsa «Actualizar».')}</div>`;
}

async function load() {
  if (st.loading) return;
  st.loading = true; st.err = ''; render();
  try {
    if (!(await getMcp())) throw { msg: 'Los conectores de Google no están disponibles en esta vista. Abre la app dentro de Claude.' };
    await refresh();
  } catch (e) { st.err = e?.msg || connectorError(e, SERVERS.sheets); }
  st.loading = false; render();
}

export default {
  mount(root, c) {
    el = root; ctx = c;
    on(el, 'click', '[data-a]', (e, b) => { if (b.dataset.a === 'refresh') load(); if (b.dataset.a === 'school') ctx.navigate('school'); });
    on(el, 'click', '[data-sub]', (e, b) => { if (e.target.closest('a,button')) return; st.open = st.open === b.dataset.sub ? null : b.dataset.sub; render(); });
    offs.push(bus.on('store:change', ({ kind }) => { if (kind === 'subjects') render(); }));
    render();
    // reading your own sheet (no AI, no writes): on first open or when the copy is older than 6 h
    if (cfg().sheetId && Date.now() - cache().at > 6 * 3600000) load();
  },
  onParams(p) { if (p.refresh) load(); },
  unmount() { offs.forEach((f) => f()); offs = []; },
};
void toast;
