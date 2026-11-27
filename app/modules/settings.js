// Settings: profile, appearance, AI, subjects, data (export/import/demo), performance.
import { store, SCHEMA_VERSION } from '../core/store.js';
import { registry } from '../core/registry.js';
import { prefs, setPrefs, ACCENTS, accentText } from '../core/prefs.js';
import { status as aiStatus } from '../core/ai.js';
import { icon } from '../core/icons.js';
import { on, toast, modal, confirmDialog, saveFile, formDialog } from '../core/ui.js';
import { bus, esc, fmtBytes, uid, DAY, startOfDay, debounce, fmtDateTime } from '../core/util.js';
import { subjects, createSubject } from '../core/subjects.js';
import { perf, errorLog } from '../main.js';

let el, ctx, offPrefs = null;
export const APP_VERSION = '1.1.1';

function section(title, body, sub = '') { return `<div class="card" style="margin-bottom:14px"><div class="card-head"><h3>${title}</h3>${sub ? `<span class="act small muted">${sub}</span>` : ''}</div>${body}</div>`; }

async function render() {
  const p = prefs();
  const ai = aiStatus();
  const stats = store.meta('aiStats', { calls: 0, inBytes: 0, outChars: 0, ms: 0 });
  const counts = [...store.kinds].filter((k) => k !== 'texts').map((k) => [k, store.col(k).loaded ? store.col(k).map.size : null]);
  const hasDemo = [...store.cols.values()].some((c) => c.all().some((x) => x.demo));
  el.innerHTML = `<div class="page" style="max-width:860px"><div class="page-head"><div><h1>Ajustes</h1><div class="sub">Second Brain OS v${APP_VERSION} · esquema de datos v${SCHEMA_VERSION}</div></div></div>
  ${section('Perfil', `<div class="field"><label class="lbl" for="s-name">Tu nombre (para el saludo)</label><input class="input" id="s-name" value="${esc(p.name)}" style="max-width:320px"></div>`)}
  ${section('Apariencia', `<div class="field"><div class="lbl">Tema</div><div class="seg">${[['dark', 'Oscuro', 'moon'], ['light', 'Claro', 'sun'], ['system', 'Sistema', 'settings']].map(([v, l, ic]) => `<button class="${p.theme === v ? 'on' : ''}" data-theme-set="${v}">${icon(ic, 14)}${l}</button>`).join('')}</div></div>
    <div class="field"><div class="lbl">Color de acento</div><div class="accents">${ACCENTS.map(([c, n]) => `<button class="accent-opt ${p.accent === c ? 'on' : ''}" data-accent="${c}" title="${n}" aria-label="${n}" aria-pressed="${p.accent === c}"><i style="background:${c};color:${accentText(c)}">${p.accent === c ? icon('check', 13) : ''}</i><span>${n}</span></button>`).join('')}
      <label class="accent-opt ${ACCENTS.some(([c]) => c === p.accent) ? '' : 'on'}" title="Elige cualquier color"><i style="background:${esc(p.accent)};color:${accentText(p.accent)};position:relative;overflow:hidden">${ACCENTS.some(([c]) => c === p.accent) ? icon('plus', 13) : icon('check', 13)}<input type="color" id="s-accent" value="${esc(p.accent)}" aria-label="Color personalizado" style="position:absolute;inset:0;opacity:0;cursor:pointer"></i><span>Otro</span></label></div></div>
    <label class="check-row"><input type="checkbox" id="s-collapsed" ${p.sidebarCollapsed ? 'checked' : ''}> Barra lateral plegada por defecto</label>`)}
  ${section('Inteligencia artificial', `<p class="small muted">Las funciones de IA usan tu cuenta de Claude a través del entorno de Artifacts (sin claves ni pagos extra). Solo se llama a Claude cuando pulsas una acción; nunca al navegar.</p>
    <div class="cap-box"><div>Estado<br><b>${ai.available === null ? 'comprobando…' : ai.ready ? 'Disponible' : ai.disabled ? 'Sin permiso' : 'No disponible en esta vista'}</b></div><div>Imágenes<br><b>${ai.images ? 'Sí (hasta ' + ai.images.maxCount + ' por petición)' : 'No'}</b></div><div>Peticiones realizadas<br><b>${stats.calls}</b></div><div>Texto enviado<br><b>${fmtBytes(stats.inBytes)}</b></div><div>Tiempo medio<br><b>${stats.calls ? (stats.ms / stats.calls / 1000).toFixed(1) + ' s' : '—'}</b></div></div>
    <div class="field"><div class="lbl">Calidad del modelo</div><div class="seg">${[['fast', 'Rápida'], ['balanced', 'Equilibrada'], ['max', 'Máxima (resúmenes)']].map(([v, l]) => `<button class="${p.aiQuality === v ? 'on' : ''}" data-q="${v}">${l}</button>`).join('')}</div><div class="hint">Las tareas pequeñas siempre usan el modelo rápido. “Máxima” usa el modelo más capaz para generar resúmenes (más lento).</div></div>`)}
  ${section('Asignaturas', `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">${subjects().map((s) => `<button class="chip" data-subj="${s.id}"><i class="swatch" style="background:${esc(s.color)}"></i>${esc(s.name)}</button>`).join('') || '<span class="small dim">Aún no hay asignaturas.</span>'}</div><button class="btn btn-sm" data-a="new-subject">${icon('plus', 13)}Nueva asignatura</button>`)}
  ${section('Datos y copias de seguridad', `<p class="small muted">${store.backend.name === 'cloud' ? 'Tus datos se guardan en el almacenamiento privado de este artifact, visible solo para ti, y se sincronizan entre dispositivos. Los archivos originales (PDF, fotos) se guardan solo en el navegador donde los subiste; el texto extraído sí se sincroniza.' : 'Modo local: tus datos se guardan solo en este navegador (IndexedDB). Exporta copias con regularidad.'}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"><button class="btn btn-primary" data-a="export">${icon('download', 14)}Exportar copia (.json)</button><button class="btn" data-a="import">${icon('upload', 14)}Importar copia</button>
    ${hasDemo ? `<button class="btn btn-danger" data-a="demo-del">Eliminar datos de demostración</button>` : `<button class="btn btn-ghost" data-a="demo">Cargar datos de demostración</button>`}</div>
    <details><summary class="small muted">Registros por colección</summary><div class="small" style="columns:2;margin-top:8px">${counts.map(([k, n]) => `<div>${esc(k)}: <b>${n ?? 'sin cargar'}</b></div>`).join('')}</div></details>`)}
  ${section('Rendimiento', `<div class="cap-box"><div>Arranque de la app<br><b>${perf.boot || '—'} ms</b></div>${Object.entries(perf.views).map(([k, v]) => `<div>${esc(registry.get(k)?.name || k)}<br><b>${v} ms</b></div>`).join('')}</div><p class="small dim">Medido en este dispositivo y sesión (incluye la carga diferida del módulo la primera vez).</p>
    ${errorLog().length ? `<details><summary class="small" style="color:var(--warn)">${errorLog().length} errores registrados en esta sesión</summary><div class="small dim" style="margin-top:6px">${errorLog().slice(-10).map((e) => `<div>${fmtDateTime(e.t)} · ${esc(e.msg)}</div>`).join('')}</div></details>` : '<p class="small dim">Sin errores en esta sesión.</p>'}`)}
  </div>`;
}

async function doExport() {
  toast('Preparando copia…', 'info', 1500);
  const data = await store.exportAll();
  const name = `second-brain-${new Date().toISOString().slice(0, 10)}.json`;
  saveFile(name, JSON.stringify(data), 'application/json');
  store.setMeta('backup', { last: Date.now() });
}
function doImport() {
  const i = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
  i.onchange = async () => {
    const f = i.files?.[0];
    if (!f) return;
    if (f.size > 100 * 1048576) return toast('Archivo demasiado grande.', 'error');
    let data;
    try { data = JSON.parse(await f.text()); store.validateBackup(data); } catch (e) { return toast(e.message || 'Archivo no válido', 'error', 5000); }
    const n = Object.values(data.kinds).reduce((a, x) => a + (Array.isArray(x) ? x.length : 0), 0);
    const { value } = await modal({ title: 'Importar copia', body: `<p class="muted">Copia del ${esc(data.exportedAt?.slice(0, 10) || '?')} con ${n} registros.</p><p class="small muted"><b>Combinar</b> añade y actualiza sin borrar lo que ya tienes. <b>Reemplazar</b> borra los datos actuales de las colecciones incluidas.</p>`, actions: [{ label: 'Cancelar', value: null }, { label: 'Reemplazar', kind: 'danger', value: 'replace' }, { label: 'Combinar', kind: 'primary', value: 'merge' }] });
    if (!value) return;
    if (value === 'replace' && !(await confirmDialog('Se borrarán los datos actuales de esas colecciones. ¿Continuar?', { danger: true, ok: 'Reemplazar' }))) return;
    try { const k = await store.importAll(data, value); toast(`Importados ${k} registros`, 'ok'); setTimeout(() => location.reload(), 700); } catch (e) { toast(e.message || 'Error al importar', 'error', 6000); }
  };
  i.click();
}

// Clearly-labelled sample data; every record has demo:true and can be removed.
async function loadDemo() {
  if (!(await confirmDialog('Se añadirán unos pocos datos de ejemplo marcados como “demo” para que veas la app funcionando. Podrás eliminarlos con un clic.', { ok: 'Cargar demo' }))) return;
  const kinds = ['tasks', 'exams', 'notes', 'cards', 'mistakes', 'events'].filter((k) => store.kinds.has(k));
  await store.load(kinds);
  const sub = store.col('subjects').put({ id: uid('sj'), name: 'Biología (demo)', color: '#3fb68b', demo: true });
  const t0 = startOfDay();
  if (store.kinds.has('tasks')) {
    store.col('tasks').put({ title: 'Entregar práctica de laboratorio (demo)', status: 'todo', priority: 'high', due: t0 + 2 * DAY + 12 * 3600000, estimate: 90, subjectId: sub.id, subtasks: [{ id: uid('st'), title: 'Redactar resultados', done: false }], demo: true });
    store.col('tasks').put({ title: 'Leer tema 4 (demo)', status: 'doing', priority: 'med', due: t0 + DAY + 12 * 3600000, estimate: 45, subjectId: sub.id, subtasks: [], demo: true });
  }
  if (store.kinds.has('exams')) store.col('exams').put({ title: 'Parcial de Biología (demo)', date: t0 + 9 * DAY + 12 * 3600000, subjectId: sub.id, topics: [{ id: uid('tp'), name: 'La célula', difficulty: 3, mastery: 0.3 }, { id: uid('tp'), name: 'Genética mendeliana', difficulty: 5, mastery: 0 }], demo: true });
  if (store.kinds.has('notes')) store.col('notes').put({ title: 'Mitosis (demo)', body: '## Fases\n- [x] Profase\n- [ ] Metafase\n- [ ] Anafase\n- [ ] Telofase\n\nRelacionado: [[Meiosis (demo)]]', tags: ['demo'], folder: 'Biología', demo: true });
  if (store.kinds.has('cards')) for (const [f, b] of [['¿Qué orgánulo produce ATP?', 'La mitocondria'], ['La {{membrana plasmática}} regula el paso de sustancias.', '']]) store.col('cards').put({ type: b ? 'qa' : 'cloze', front: f, back: b, subjectId: sub.id, topic: 'La célula', demo: true, srs: { due: 0, interval: 0, ease: 2.5, reps: 0, lapses: 0, last: 0 } });
  if (store.kinds.has('mistakes')) store.col('mistakes').put({ question: '¿En qué fase se separan las cromátidas hermanas? (demo)', mine: 'Metafase', correct: 'Anafase', explanation: 'En metafase se alinean; en anafase se separan.', category: 'confusion', subjectId: sub.id, topic: 'Mitosis', count: 2, state: 'new', lastAt: Date.now(), demo: true });
  setPrefs({ demoData: true });
  toast('Datos de demostración cargados', 'ok');
  render();
}
async function deleteDemo() {
  if (!(await confirmDialog('Se eliminarán todos los registros marcados como demo.', { danger: true, ok: 'Eliminar demo' }))) return;
  await store.load([...store.kinds].filter((k) => k !== 'texts'));
  let n = 0;
  for (const c of store.cols.values()) for (const x of [...c.map.values()]) if (x.demo) { c.remove(x.id); n++; }
  setPrefs({ demoData: false });
  toast(`${n} registros de demostración eliminados`, 'ok');
  render();
}

function wire() {
  const saveName = debounce((v) => setPrefs({ name: v }), 500);
  on(el, 'input', '#s-name', (e, i) => saveName(i.value.trim()));
  on(el, 'click', '[data-theme-set]', (e, b) => { setPrefs({ theme: b.dataset.themeSet }); render(); });
  on(el, 'click', '[data-accent]', (e, b) => { setPrefs({ accent: b.dataset.accent }); render(); });
  on(el, 'change', '#s-accent', (e, i) => { setPrefs({ accent: i.value }); render(); });
  on(el, 'change', '#s-collapsed', (e, c) => { setPrefs({ sidebarCollapsed: c.checked }); document.getElementById('app').classList.toggle('collapsed', c.checked); });
  on(el, 'click', '[data-q]', (e, b) => { setPrefs({ aiQuality: b.dataset.q }); render(); });
  on(el, 'click', '[data-subj]', async (e, b) => {
    const s = store.col('subjects').get(b.dataset.subj);
    const { value } = await modal({ title: 'Asignatura', body: `<div class="form-grid"><div class="field"><label class="lbl" for="sj-n">Nombre</label><input class="input" id="sj-n" value="${esc(s.name)}"></div><div class="field"><label class="lbl" for="sj-c">Color</label><input class="input" type="color" id="sj-c" value="${esc(s.color)}"></div></div>`, actions: [{ label: 'Eliminar', kind: 'danger', value: 'delete' }, { label: 'Cancelar', value: null }, { label: 'Guardar', kind: 'primary', value: (w) => ({ name: w.querySelector('#sj-n').value.trim(), color: w.querySelector('#sj-c').value }) }] });
    if (value === 'delete') { if (await confirmDialog('Se eliminará la asignatura. Los elementos que la usan quedarán sin asignatura.', { danger: true, ok: 'Eliminar' })) store.col('subjects').remove(s.id); }
    else if (value?.name) store.col('subjects').patch(s.id, value);
    render();
  });
  on(el, 'click', '[data-a]', async (e, b) => {
    const a = b.dataset.a;
    if (a === 'export') doExport();
    if (a === 'import') doImport();
    if (a === 'demo') loadDemo();
    if (a === 'demo-del') deleteDemo();
    if (a === 'new-subject') { await createSubject(); render(); }
  });
}

export default {
  mount(root, c) { el = root; ctx = c; wire(); render(); offPrefs = bus.on('prefs', () => el.isConnected && !el.contains(document.activeElement?.closest?.('#s-name') || null) && render()); if (c.params?.action === 'export') doExport(); },
  onParams(p) { if (p.action === 'export') doExport(); },
  unmount() { offPrefs?.(); offPrefs = null; },
};
