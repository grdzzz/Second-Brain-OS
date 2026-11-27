// Summarizer engine: builds prompts, gathers sources (reusing extracted text and
// cached digests), calls Claude, splits/validates pages with the handwriting
// estimator and runs a bounded number of automatic overflow corrections.
import { store } from '../core/store.js';
import { ask, SAFETY, wrapDocs, status as aiStatus } from '../core/ai.js';
import { pageCapacity, validatePage, splitPages, joinPages, DEFAULT_PROFILE, DEFAULT_LAYOUT } from '../core/budget.js';
import { docText, ocrDoc } from '../core/docs.js';
import { subjectName } from '../core/subjects.js';

export const DEFAULT_CONFIG = {
  pages: 2, sided: 'faces', paper: 'A4', customW: 210, customH: 297,
  margins: { ...DEFAULT_LAYOUT.margins }, columns: 1, spacing: 1, letterSize: 'medium',
  language: 'auto', compression: 'media', depth: 'media', abbreviations: 'moderadas',
  subjectId: '', priorities: '', mandatory: '', exclude: '',
  include: { examples: true, formulas: true, tables: true, diagrams: true },
  profileId: '', reserved: [],
};

export const physicalPages = (cfg) => Math.max(1, Math.min(40, (Number(cfg.pages) || 1) * (cfg.sided === 'sheets' ? 2 : 1)));

export function activeProfile(cfg) {
  const all = store.col('profiles').all();
  const id = cfg?.profileId || store.meta('summarizer', {}).profileId;
  return { ...DEFAULT_PROFILE, ...(all.find((p) => p.id === id) || all[0] || {}) };
}
export const layoutOf = (cfg) => ({ paper: cfg.paper, customW: cfg.customW, customH: cfg.customH, margins: cfg.margins, columns: cfg.columns, spacing: cfg.spacing, letterSize: cfg.letterSize });
export const capacityOf = (cfg) => pageCapacity(activeProfile(cfg), layoutOf(cfg));
export const budgets = (cfg) => {
  const cap = capacityOf(cfg);
  return Array.from({ length: physicalPages(cfg) }, (_, i) => Math.max(4, cap.lines - (Number(cfg.reserved?.[i]) || 0)));
};
export function validateAll(pages, cfg) {
  const cap = capacityOf(cfg);
  const prof = activeProfile(cfg);
  return pages.map((p, i) => validatePage(p, cap, prof, Number(cfg.reserved?.[i]) || 0));
}

const LVL = {
  compression: { baja: 'baja: conserva bastante detalle', media: 'media: solo lo importante, frases compactas', alta: 'alta: estilo telegráfico, solo lo esencial', maxima: 'máxima: palabras clave, símbolos y abreviaturas al máximo' },
  depth: { esencial: 'esencial: conceptos clave y definiciones mínimas', media: 'media: conceptos, relaciones y mecanismos principales', detallada: 'detallada: incluye matices, excepciones y relaciones secundarias si caben' },
  abbreviations: { no: 'no uses abreviaturas salvo las universales', moderadas: 'usa abreviaturas comprensibles y habituales', intensas: 'usa abreviaturas y símbolos de forma intensiva (→, ≈, ↑, ↓, ∴, x=por, q=que, tb=también, ppal=principal, def.)' },
};
const LANG = { auto: 'el mismo idioma que los apuntes', es: 'castellano', ca: 'catalán', en: 'inglés' };

function rules(cfg) {
  const cap = capacityOf(cfg);
  const prof = activeProfile(cfg);
  const b = budgets(cfg);
  const N = b.length;
  const inc = cfg.include || {};
  const yn = (v) => (v ? 'sí' : 'no');
  const per = b.map((l, i) => `- Página ${i + 1}: ≤ ${l} líneas ≈ ${Math.round(l * cap.charsPerLine * 0.9)} caracteres ≈ ${Math.round((l * cap.charsPerLine * 0.9) / 6.4)} palabras`).join('\n');
  return `Eres un experto en técnicas de estudio. Conviertes apuntes en hojas de resumen que el estudiante COPIARÁ A MANO. Prioridad absoluta: cada página debe caber en UNA cara física de papel según su presupuesto.

CONTENIDO
- Analiza todos los documentos. Conserva conceptos fundamentales, definiciones necesarias, fórmulas, fechas, procesos y relaciones importantes.
- Elimina redundancias, relleno y contenido irrelevante. Agrupa en bloques coherentes.
- No inventes información. Si añades algo que no está en los apuntes, márcalo con [+].
- Si los apuntes se contradicen, indícalo en NOTAS. Cita la página de origen de forma breve (p.N) cuando ayude.
- Compresión ${LVL.compression[cfg.compression] || cfg.compression}. Profundidad ${LVL.depth[cfg.depth] || cfg.depth}. Abreviaturas: ${LVL.abbreviations[cfg.abbreviations] || cfg.abbreviations}.
- Incluir ejemplos: ${yn(inc.examples)} · fórmulas: ${yn(inc.formulas)} · tablas: ${yn(inc.tables)} · esquemas para dibujar: ${yn(inc.diagrams)}.
${cfg.subjectId ? `- Asignatura: ${subjectName(cfg.subjectId)}.\n` : ''}${cfg.priorities ? `- Temas prioritarios: ${cfg.priorities}\n` : ''}${cfg.mandatory ? `- Contenido obligatorio (debe aparecer): ${cfg.mandatory}\n` : ''}${cfg.exclude ? `- Excluir: ${cfg.exclude}\n` : ''}- Idioma del resumen: ${LANG[cfg.language] || cfg.language}.

FORMATO (Markdown ligero, fácil de copiar a mano)
- "#"/"##" para títulos, "-" para viñetas (sub-viñetas con 2 espacios), **negrita** para términos clave, fórmulas en su propia línea, tablas Markdown pequeñas solo si ahorran espacio.
- Para un esquema que el estudiante deba dibujar reserva espacio con una línea exacta: [esquema: descripción | N líneas]
- Sin bloques de código, sin HTML, sin emojis.

PRESUPUESTO DE ESPACIO (estimación calibrada con la letra del usuario; ${cap.cols} columna${cap.cols > 1 ? 's' : ''} por página)
- Una línea manuscrita admite ~${cap.charsPerLine} caracteres; las palabras no se parten. Título = ${prof.headingCost} líneas, fórmula = ${prof.formulaCost}, fila de tabla = ${prof.tableRowCost}, cambio de bloque ≈ ${prof.blockGap}.
${per}
- Llena cada página al 85-95 % sin pasarte: es mejor quedarse corto. Distribuye por temas, no cortes un bloque a mitad si puedes evitarlo.
- Si es imposible conservar todo lo esencial en ${N} página${N > 1 ? 's' : ''}, prioriza lo más importante y explica en NOTAS qué has omitido y cuántas páginas recomendarías.

SALIDA, exactamente con estos marcadores y nada antes de la primera página:
=== PÁGINA 1 DE ${N} ===
(contenido)
${N > 1 ? `…\n=== PÁGINA ${N} DE ${N} ===\n(contenido)\n` : ''}=== NOTAS ===
- avisos breves: contradicciones, omisiones por espacio, información añadida [+], abreviaturas no obvias.

${SAFETY}`;
}

// ---------- sources ----------
async function digest(doc, text, opts) {
  const key = 'dg_' + doc.id;
  const cached = await store.getText(key).catch(() => null);
  if (cached && doc.digestOf === doc.chars) return cached;
  opts.onStatus?.(`Condensando ${doc.name} (una sola vez, se reutilizará)…`);
  const chunks = [];
  for (let i = 0; i < text.length; i += 120000) chunks.push(text.slice(i, i + 120000));
  let out = '';
  for (const [i, ch] of chunks.entries()) {
    const { text: t } = await ask(`Condensa estos apuntes${chunks.length > 1 ? ` (parte ${i + 1} de ${chunks.length})` : ''} a aproximadamente un 30 % de su longitud para usarlos después como fuente de un resumen. Conserva TODAS las definiciones, fórmulas, fechas, datos, procesos, listas y relaciones, y las referencias de página [p.N]. Elimina repeticiones y relleno. No añadas información. Responde solo con el texto condensado en Markdown.\n${SAFETY}\n\n${wrapDocs([{ id: doc.id, name: doc.name, text: ch }])}`, { task: 'main', signal: opts.signal });
    out += (out ? '\n\n' : '') + t.trim();
  }
  await store.setText(key, out);
  store.col('docs').patch(doc.id, { digestOf: doc.chars, digestChars: out.length });
  return out;
}

export async function gatherSources(docIds, opts = {}) {
  await store.load('docs');
  const maxChars = opts.maxChars || 150000;
  const docs = docIds.map((id) => store.col('docs').get(id)).filter((d) => d && !d.deletedAt);
  const warnings = [];
  // OCR pending images / scanned PDFs once
  for (const d of docs.filter((x) => x.status === 'needs_ocr')) {
    if (!aiStatus().images) { warnings.push(`${d.name}: no se puede transcribir aquí (imágenes no disponibles en esta vista); se omite.`); continue; }
    opts.onStatus?.(`Transcribiendo ${d.name} con Claude (se guarda para reutilizarla)…`);
    await ocrDoc(d, { signal: opts.signal });
  }
  const items = [];
  for (const d of docs) {
    const fresh = store.col('docs').get(d.id);
    if (fresh.status === 'needs_ocr') continue;
    items.push({ doc: fresh, text: await docText(d.id) });
  }
  let total = items.reduce((a, x) => a + x.text.length, 0);
  if (total > maxChars) {
    for (const it of [...items].sort((a, b) => b.text.length - a.text.length)) {
      if (total <= maxChars) break;
      if (it.text.length < 8000) continue;
      const dg = await digest(it.doc, it.text, opts);
      total -= it.text.length - dg.length;
      it.text = dg; it.digest = true;
    }
  }
  if (total > maxChars) {
    const ratio = maxChars / total;
    for (const it of items) it.text = it.text.slice(0, Math.floor(it.text.length * ratio));
    warnings.push('Los apuntes eran demasiado largos: se ha usado solo una parte. Divide el resumen en varios.');
  }
  return { sources: items.map((it) => ({ id: it.doc.id, name: it.doc.name + (it.digest ? ' (condensado)' : ''), text: it.text })), warnings };
}

// ---------- merge model output into pages ----------
export function mergePages(prevPages, text, expected) {
  const r = splitPages(text);
  if (!r.items.length) return null;
  const total = r.items[0].of || r.items.length;
  let pages;
  if (prevPages?.length && total === prevPages.length && r.items.length < total) {
    pages = [...prevPages];
    for (const it of r.items) if (it.n >= 1 && it.n <= total) pages[it.n - 1] = it.content;
  } else {
    pages = r.items.sort((a, b) => a.n - b.n).map((x) => x.content);
  }
  return { pages, notes: r.notes, preamble: r.preamble, changed: r.items.map((x) => x.n), expectedMismatch: expected && pages.length !== expected };
}

// ---------- overflow correction (bounded) ----------
export async function fixOverflow(pages, cfg, { attempts = 1, signal, onStatus, onText } = {}) {
  let cur = [...pages];
  for (let a = 0; a < attempts; a++) {
    const v = validateAll(cur, cfg);
    const over = v.map((x, i) => ({ ...x, i })).filter((x) => x.overflow);
    if (!over.length) break;
    onStatus?.(`Ajustando ${over.length === 1 ? 'la página ' + (over[0].i + 1) : over.length + ' páginas'} al espacio disponible (intento ${a + 1}/${attempts})…`);
    const N = cur.length;
    const free = v.map((x, i) => ({ i, free: Math.floor(x.budget - x.lines) })).filter((x) => x.free >= 3 && !over.some((o) => o.i === x.i));
    const prompt = `${rules(cfg)}

TAREA: algunas páginas del resumen superan su presupuesto. Reescríbelas para que quepan conservando los conceptos esenciales: compacta frases, usa abreviaturas, elimina detalles secundarios${free.length ? ' o muévelos a páginas con hueco' : ''}.
${over.map((o) => `- Página ${o.i + 1}: usa ≈ ${o.lines} líneas y el máximo es ${o.budget}. Reduce al menos un ${Math.ceil((1 - (o.budget * 0.93) / o.lines) * 100)} %.`).join('\n')}
${free.length ? free.map((f) => `- Página ${f.i + 1} tiene ≈ ${f.free} líneas libres.`).join('\n') : ''}
Devuelve SOLO las páginas que modifiques, cada una con su marcador "=== PÁGINA n DE ${N} ===", y después "=== NOTAS ===" (puede estar vacío).

RESUMEN ACTUAL:
${joinPages(cur)}`;
    const { text } = await ask(prompt, { task: 'main', signal, cache: false, onText });
    const m = mergePages(cur, text, N);
    if (!m) break;
    cur = m.pages;
  }
  return cur;
}

// ---------- full generation ----------
export async function generate({ conv, sources, signal, onStatus, onText, attempts }) {
  const cfg = conv.config;
  const N = physicalPages(cfg);
  const prompt = `${rules(cfg)}

APUNTES DEL ESTUDIANTE:
${wrapDocs(sources)}

Genera ahora el resumen en ${N} página${N > 1 ? 's' : ''}.`;
  const res = await ask(prompt, { task: 'heavy', signal, onText, cache: false });
  let m = mergePages(null, res.text, N);
  if (!m) throw { code: 'format', message: 'La respuesta no contenía páginas con el formato esperado.', text: res.text };
  let pages = m.pages;
  if (attempts > 0) pages = await fixOverflow(pages, cfg, { attempts, signal, onStatus });
  return { pages, notes: m.notes, truncated: res.truncated, mismatch: m.expectedMismatch };
}

// ---------- chat turn (follow-up requests) ----------
export function chatInput({ conv, summaryPages, sources, history, message, page }) {
  const cfg = conv.config;
  const N = physicalPages(cfg);
  const cur = summaryPages?.length || N;
  const v = summaryPages ? validateAll(summaryPages, cfg) : [];
  const head = `${rules(cfg)}
${cur !== N ? `\nIMPORTANTE: el resumen actual tiene ${cur} páginas y el estudiante quiere ahora ${N}. Devuelve TODAS las páginas con el nuevo total (=== PÁGINA n DE ${N} ===).\n` : ''}
MODO CONVERSACIÓN: el estudiante te pide cambios o aclaraciones sobre su resumen.
- Si la petición implica MODIFICAR el resumen, responde con las páginas modificadas usando sus marcadores "=== PÁGINA n DE N ===" (si cambia el número de páginas, devuelve TODAS las páginas con el nuevo N), seguidas de "=== NOTAS ===" con un resumen de 1-3 líneas de lo que has cambiado.
- Si es una pregunta, explicación, preguntas de estudio u otra respuesta que no modifica el resumen, responde normalmente en Markdown SIN marcadores de página.
${summaryPages ? `
RESUMEN ACTUAL (${cur} páginas; ocupación estimada por página: ${v.map((x, i) => `p${i + 1} ${Math.round(x.ratio * 100)} %`).join(', ')}):
${joinPages(summaryPages)}` : '\n(Aún no hay resumen generado.)'}
${page ? `\nEl estudiante está viendo la página ${page}.` : ''}
${sources?.length ? `\nAPUNTES ORIGINALES:\n${wrapDocs(sources)}` : '\n(Los apuntes originales no se incluyen en este mensaje para ahorrar consumo.)'}`;
  const turns = [{ role: 'user', content: head }, { role: 'assistant', content: 'Entendido. ¿Qué quieres cambiar o preguntar?' }];
  for (const h of history.slice(-6)) {
    if (h.kind === 'summary') turns.push({ role: 'assistant', content: `[Generé la versión ${h.version + 1} del resumen.]${h.notes ? ' Notas: ' + h.notes.slice(0, 400) : ''}` });
    else if (h.role === 'assistant' && h.kind === 'chat') turns.push({ role: 'assistant', content: h.content.slice(0, 3000) });
    else if (h.role === 'user') turns.push({ role: 'user', content: h.content.slice(0, 3000) });
  }
  turns.push({ role: 'user', content: message });
  // merge consecutive same-role turns is fine per platform; ensure it ends with user
  return turns;
}

export const QUICK_ACTIONS = [
  { id: 'compress', label: 'Comprimir más', prompt: 'Comprime todo el resumen aproximadamente un 20 % más, manteniendo los conceptos esenciales.' },
  { id: 'add', label: 'Añadir lo importante', prompt: 'Revisa los apuntes originales y añade la información importante que falte, aprovechando el espacio libre sin superar el presupuesto de ninguna página.', sources: true },
  { id: 'simplify', label: 'Simplificar', prompt: 'Simplifica las explicaciones para que sean más claras y directas, sin perder conceptos.' },
  { id: 'examples', label: 'Añadir ejemplos', prompt: 'Añade ejemplos breves y útiles donde aporten comprensión, sin superar el presupuesto de cada página.', sources: true },
  { id: 'outline', label: 'Convertir en esquema', prompt: 'Convierte el resumen en un esquema jerárquico más visual (viñetas anidadas, flechas, palabras clave).' },
  { id: 'dedupe', label: 'Eliminar redundancias', prompt: 'Elimina redundancias y repeticiones entre páginas y dentro de cada página.' },
  { id: 'abbr', label: 'Mejorar abreviaturas', prompt: 'Mejora el uso de abreviaturas y símbolos para ahorrar espacio manteniendo la legibilidad. Lista las abreviaturas no obvias en NOTAS.' },
  { id: 'reorg', label: 'Reorganizar', prompt: 'Reorganiza el contenido en bloques más coherentes y en un orden lógico de estudio.' },
  { id: 'page', label: 'Regenerar esta página', prompt: (p) => `Regenera únicamente la página ${p}: mejor organizada y aprovechando bien su espacio. No cambies las demás páginas.`, sources: true },
  { id: 'compare', label: 'Comparar con apuntes', prompt: 'Compara el resumen con los apuntes originales: ¿qué errores, imprecisiones o diferencias hay? Responde con una lista breve, sin modificar el resumen.', sources: true },
  { id: 'missing', label: 'Conceptos omitidos', prompt: 'Detecta los conceptos importantes de los apuntes que NO aparecen en el resumen, ordenados por importancia. No modifiques el resumen.', sources: true },
  { id: 'questions', label: 'Preguntas de estudio', prompt: 'Genera 10 preguntas de estudio (con respuesta breve) basadas en este resumen. No modifiques el resumen.' },
];
