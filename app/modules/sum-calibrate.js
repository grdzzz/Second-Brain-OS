// Handwriting profile + calibration dialog.
import { store } from '../core/store.js';
import { modal, toast, on, fieldHtml, readFields, confirmDialog } from '../core/ui.js';
import { pageCapacity, calibrateFromSample, accuracy, DEFAULT_PROFILE, PAPER } from '../core/budget.js';
import { ask, status as aiStatus, errorText } from '../core/ai.js';
import { compressImage } from '../core/docs.js';
import { esc, fmtDate } from '../core/util.js';
import * as xp from '../core/xp.js';

export function ensureProfile() {
  const col = store.col('profiles');
  if (!col.all().length) {
    const p = col.put({ ...DEFAULT_PROFILE });
    store.setMeta('summarizer', { profileId: p.id });
  }
  const id = store.meta('summarizer', {}).profileId;
  return col.get(id) || col.all()[0];
}

const FIELDS = (p) => [
  { id: 'name', label: 'Nombre del perfil', value: p.name },
  { id: 'letterSize', label: 'Tamaño de letra medido', type: 'select', value: p.letterSize, options: [['small', 'Pequeña'], ['medium', 'Mediana'], ['large', 'Grande']], hint: 'Los ajustes del resumen escalan respecto a este tamaño.' },
  { id: 'lineHeightMm', label: 'Alto de línea (mm)', type: 'number', step: 0.1, min: 4, max: 20, value: p.lineHeightMm, hint: 'Distancia entre renglones que usas.' },
  { id: 'charWidthMm', label: 'Ancho medio por carácter (mm)', type: 'number', step: 0.05, min: 1, max: 6, value: p.charWidthMm, hint: 'Incluye espacios. Se calcula al calibrar.' },
  { id: 'headingCost', label: 'Coste de un título (líneas)', type: 'number', step: 0.1, min: 1, max: 4, value: p.headingCost },
  { id: 'formulaCost', label: 'Coste de una fórmula (líneas)', type: 'number', step: 0.1, min: 1, max: 4, value: p.formulaCost },
  { id: 'tableRowCost', label: 'Coste de una fila de tabla (líneas)', type: 'number', step: 0.05, min: 1, max: 3, value: p.tableRowCost },
  { id: 'safety', label: 'Margen de seguridad (%)', type: 'number', step: 1, min: 0, max: 40, value: Math.round((p.safety ?? 0.1) * 100), hint: 'Reserva de espacio para evitar que no quepa.' },
];

function capBox(p) {
  const a4 = pageCapacity(p, { paper: 'A4' });
  const a5 = pageCapacity(p, { paper: 'A5' });
  const row = (n, c) => `<div><span>${n}</span><br><b>${c.lines}</b> líneas × <b>${c.charsPerLine}</b> car. ≈ <b>${Math.round((c.chars * 0.9) / 6.4)}</b> palabras</div>`;
  return `<div class="cap-box">${row('A4 (márgenes 15 mm)', a4)}${row('A5', a5)}<div><span>Precisión según tus correcciones</span><br><b>${accuracy(p) ?? '—'}${accuracy(p) != null ? ' %' : ''}</b></div></div>`;
}

export async function openCalibration() {
  await store.load('profiles');
  let p = { ...DEFAULT_PROFILE, ...ensureProfile() };
  const canPhoto = !!aiStatus().images && aiStatus().ready;
  const body = () => `
    <p class="muted small">Es una <b>estimación calibrable</b>: cuanto mejor la calibres y más correcciones hagas después de copiar a mano, más precisa será. No promete precisión absoluta.</p>
    <div id="cal-cap">${capBox(p)}</div>
    <div class="tabs" id="cal-tabs"><button class="on" data-tab="sample">Calibrar con una página</button><button data-tab="photo">Foto de mi letra</button><button data-tab="manual">Ajuste manual</button><button data-tab="history">Historial</button></div>
    <div data-pane="sample">
      <p class="small muted">Coge una página que ya hayas escrito a mano y cuenta los renglones usados. Indica las palabras aproximadas o, mejor, pega el texto exacto que escribiste.</p>
      <div class="form-grid">
        ${fieldHtml({ id: 'c_paper', label: 'Papel', type: 'select', value: 'A4', options: [['A4', 'A4'], ['A5', 'A5'], ['Letter', 'Carta'], ['custom', 'Personalizado']] })}
        ${fieldHtml({ id: 'c_w', label: 'Ancho personalizado (mm)', type: 'number', value: 210 })}
        ${fieldHtml({ id: 'c_h', label: 'Alto personalizado (mm)', type: 'number', value: 297 })}
        ${fieldHtml({ id: 'c_lines', label: 'Renglones escritos', type: 'number', value: 30, min: 3, max: 80 })}
        ${fieldHtml({ id: 'c_words', label: 'Palabras aproximadas', type: 'number', value: '', placeholder: 'p. ej. 320' })}
        ${fieldHtml({ id: 'c_mt', label: 'Margen superior (mm)', type: 'number', value: 15 })}
        ${fieldHtml({ id: 'c_mb', label: 'Margen inferior (mm)', type: 'number', value: 15 })}
        ${fieldHtml({ id: 'c_ml', label: 'Margen izquierdo (mm)', type: 'number', value: 15 })}
        ${fieldHtml({ id: 'c_mr', label: 'Margen derecho (mm)', type: 'number', value: 12 })}
        ${fieldHtml({ id: 'c_size', label: 'Tamaño de esa letra', type: 'select', value: 'medium', options: [['small', 'Pequeña'], ['medium', 'Mediana'], ['large', 'Grande']] })}
        ${fieldHtml({ id: 'c_text', label: 'Texto exacto de la página (opcional, más preciso)', type: 'textarea', rows: 4 })}
      </div>
      <button class="btn btn-primary" data-cal="compute">Calcular calibración</button> <span class="small muted" id="cal-res"></span>
    </div>
    <div data-pane="photo" hidden>
      ${canPhoto ? `<p class="small muted">Claude analizará la foto para estimar renglones y palabras por renglón. Después podrás revisar los valores antes de aplicarlos. Usa una foto recta de una página completa.</p>
      <input type="file" accept="image/*" id="cal-photo" class="input" style="height:auto;padding:6px">
      <div id="cal-photo-res" class="small" style="margin-top:10px"></div>` : `<p class="muted">El análisis de fotos necesita que Claude pueda recibir imágenes en esta vista. Usa la calibración con una página.</p>`}
    </div>
    <div data-pane="manual" hidden><div class="form-grid" id="cal-manual">${FIELDS(p).map(fieldHtml).join('')}</div></div>
    <div data-pane="history" hidden>${(p.feedback || []).length ? `<div class="rows">${p.feedback.slice().reverse().map((f) => `<div class="row" style="cursor:default"><span class="grow">${fmtDate(f.ts)}</span><span class="small muted">estimado ${f.estimatedLines} · real ${f.actualLines} líneas</span></div>`).join('')}</div>` : '<p class="muted small">Aún no hay correcciones. Después de copiar una página a mano, pulsa “Ya la he copiado” en la vista previa e indica cuántos renglones ocupó.</p>'}
    ${(p.feedback || []).length ? '<button class="btn btn-sm btn-danger" data-cal="clearfb" style="margin-top:8px">Borrar historial</button>' : ''}</div>`;

  const { value } = await modal({
    title: 'Perfil de escritura', wide: true, body: body(),
    actions: [{ label: 'Cancelar', value: null }, { label: 'Guardar perfil', kind: 'primary', value: 'save' }],
    onMount: (w) => {
      const refresh = () => { w.querySelector('#cal-cap').innerHTML = capBox(p); };
      const syncManual = () => {
        const v = readFields(w.querySelector('#cal-manual'), FIELDS(p));
        p = { ...p, ...v, safety: (Number(v.safety) || 0) / 100 };
        refresh();
      };
      const setManual = () => { w.querySelector('#cal-manual').innerHTML = FIELDS(p).map(fieldHtml).join(''); refresh(); };
      on(w, 'input', '#cal-manual input, #cal-manual select', syncManual);
      on(w, 'change', '#cal-manual select', syncManual);
      on(w, 'click', '#cal-tabs [data-tab]', (e, b) => {
        w.querySelectorAll('#cal-tabs button').forEach((x) => x.classList.toggle('on', x === b));
        w.querySelectorAll('[data-pane]').forEach((x) => { x.hidden = x.dataset.pane !== b.dataset.tab; });
      });
      on(w, 'click', '[data-cal=clearfb]', () => { p = { ...p, feedback: [] }; toast('Historial borrado al guardar.'); });
      on(w, 'click', '[data-cal=compute]', () => {
        const g = (id) => w.querySelector('#f-' + id).value;
        const layout = { paper: g('c_paper'), customW: +g('c_w'), customH: +g('c_h'), margins: { top: +g('c_mt'), bottom: +g('c_mb'), left: +g('c_ml'), right: +g('c_mr') } };
        if (!g('c_words') && !g('c_text').trim()) return toast('Indica las palabras aproximadas o pega el texto.', 'error');
        const cal = calibrateFromSample({ layout, linesWritten: +g('c_lines'), words: +g('c_words'), text: g('c_text'), letterSize: g('c_size') });
        p = { ...p, ...cal };
        setManual();
        w.querySelector('#cal-res').textContent = `≈ ${cal.charsPerLine} caracteres por renglón · alto de línea ${cal.lineHeightMm} mm. Revisa y guarda.`;
      });
      on(w, 'change', '#cal-photo', async (e, input) => {
        const f = input.files?.[0];
        if (!f) return;
        const out = w.querySelector('#cal-photo-res');
        out.innerHTML = '<span class="thinking"><span class="spin"></span>Analizando la foto con Claude…</span>';
        try {
          const { blob } = await compressImage(f, 1600, 0.85);
          const r = await ask('Analiza esta foto de una página de apuntes escritos a mano. Cuenta los renglones escritos y estima las palabras por renglón. Responde solo con JSON: {"lines": número de renglones con texto, "words_per_line": media de palabras por renglón, "total_words": total aproximado, "letter_size": "small"|"medium"|"large", "paper_guess": "A4"|"A5"|"otro", "notes": "observaciones breves en castellano"}', { task: 'main', json: true, images: [blob] });
          const lines = Math.round(Number(r.lines) || 0), words = Math.round(Number(r.total_words) || (Number(r.words_per_line) || 0) * lines);
          if (!lines || !words) throw { message: 'No se pudo estimar a partir de la foto.' };
          w.querySelector('#f-c_lines').value = lines;
          w.querySelector('#f-c_words').value = words;
          if (['small', 'medium', 'large'].includes(r.letter_size)) w.querySelector('#f-c_size').value = r.letter_size;
          if (PAPER[r.paper_guess]) w.querySelector('#f-c_paper').value = r.paper_guess;
          out.innerHTML = `<b>${lines}</b> renglones · <b>${words}</b> palabras (≈ ${esc(String(r.words_per_line))}/renglón). ${esc(r.notes || '')}<br><span class="muted">Valores copiados a “Calibrar con una página”: revisa papel y márgenes y pulsa “Calcular”.</span>`;
          w.querySelector('[data-tab=sample]').click();
        } catch (err) { out.textContent = errorText(err); }
      });
    },
  });
  if (value !== 'save') return null;
  const saved = store.col('profiles').put({ ...p, calibrated: p.calibrated || p.charWidthMm !== DEFAULT_PROFILE.charWidthMm });
  store.setMeta('summarizer', { profileId: saved.id });
  if (saved.calibrated) xp.event('calibration');
  toast('Perfil de escritura guardado', 'ok');
  return saved;
}

export async function feedbackDialog(estimatedLines, budget) {
  const { value } = await modal({
    title: 'Corregir la estimación',
    body: `<p class="muted small">Has copiado esta página a mano. ¿Cuántos renglones ocupó realmente? (La estimación era ${estimatedLines} de ${budget}.) Ajustaremos tu perfil poco a poco para mejorar la precisión.</p>
      <div class="form-grid">${fieldHtml({ id: 'act', label: 'Renglones reales ocupados', type: 'number', value: Math.round(estimatedLines), min: 1, max: 120 })}
      ${fieldHtml({ id: 'didfit', label: 'Resultado', type: 'select', value: 'fit', options: [['fit', 'Cupo en la página'], ['over', 'No cupo (indica renglones totales que habría necesitado)']] })}</div>`,
    actions: [{ label: 'Cancelar', value: null }, { label: 'Aplicar corrección', kind: 'primary', value: (w) => Number(w.querySelector('#f-act').value) }],
  });
  return value > 0 ? value : null;
}

export async function deleteProfileConfirm() { return confirmDialog('¿Eliminar este perfil de escritura?', { danger: true, ok: 'Eliminar' }); }
