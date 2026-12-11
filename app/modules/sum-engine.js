// Engine for the two study products:
// - "chuleta" (cheat sheet): plain text, maximum information, strict per-face
//   budget (N lines × M characters without spaces), validated locally and
//   auto-corrected with a bounded number of overflow fixes.
// - "resumen" (study summary): rich Markdown in the student's PDF style
//   (section bands, tables, colour-coded underlines), no page limit.
import { store } from '../core/store.js';
import { ask, SAFETY, wrapDocs, status as aiStatus } from '../core/ai.js';
import { measureCheat, splitPages, joinPages, splitResumen, CHEAT_DEFAULT } from '../core/budget.js';
import { docText, ocrDoc } from '../core/docs.js';
import { subjectName } from '../core/subjects.js';
import { studyLang, langRule, l10n, LANG_NAME } from '../core/studylang.js';
import { VISUAL_GUIDE } from '../core/visual.js';

export const MODES = {
  chuleta: { label: 'Chuleta', plural: 'Chuletas', icon: 'feather', color: '#38bdf8' },
  resumen: { label: 'Resumen', plural: 'Resúmenes', icon: 'note', color: '#7c8cff' },
};
export const modeOf = (c) => (c?.mode === 'resumen' ? 'resumen' : 'chuleta');

export const DEFAULT_CONFIG = {
  pages: 2, lines: CHEAT_DEFAULT.lines, cpl: CHEAT_DEFAULT.cpl,
  language: 'auto', abbreviations: 'moderadas', detail: 'normal', style: 'visual',
  subjectId: '', priorities: '', mandatory: '', exclude: '',
  include: { examples: true, tables: true },
};

export const faces = (cfg) => Math.max(1, Math.min(20, Number(cfg.pages) || 1));
export const validateAll = (pages, cfg) => pages.map((p) => measureCheat(p, { lines: cfg.lines, cpl: cfg.cpl }));

const ABBR = {
  no: () => 'casi sin abreviaturas (solo las universales)',
  moderadas: (L) => `abreviaturas comprensibles y habituales del idioma de la chuleta (${L.abbr})`,
  intensas: (L) => `abreviaturas y símbolos de forma intensiva (→, ≈, ↑, ↓, ∴, ≠, ${L.abbrMore})`,
};
/** Language the material is written in: explicit choice > English subject (English) > global default (Catalan). */
export const langOf = (cfg) => studyLang(cfg?.subjectId, cfg?.language || 'auto');
const SUBTITLE_EX = { ca: 'UF1 Introducció a les xarxes locals · NF2', es: 'UF1 Introducción a las redes locales · NF2', en: 'Unit 3 · Past simple and past continuous' };
const tail = (lang) => (LANG_NAME[lang] ? `, todo en ${LANG_NAME[lang]}` : '');
const DETAIL = {
  breve: 'breve: solo lo necesario para entender cada concepto',
  normal: 'normal: explica cada concepto, método y proceso lo justo para entenderlo bien',
  completo: 'completo: explica a fondo, con matices, excepciones y relaciones entre temas',
};

function common(cfg) {
  return `${cfg.subjectId ? `- Asignatura: ${subjectName(cfg.subjectId)}.\n` : ''}${cfg.priorities ? `- Temas prioritarios: ${cfg.priorities}\n` : ''}${cfg.mandatory ? `- Contenido obligatorio (debe aparecer): ${cfg.mandatory}\n` : ''}${cfg.exclude ? `- Excluir: ${cfg.exclude}\n` : ''}- ${langRule(langOf(cfg))}
- No inventes información. Si añades algo que no está en los apuntes, márcalo con [+].`;
}

// ---------- chuleta ----------
function cheatRules(cfg) {
  const N = faces(cfg), L = Number(cfg.lines) || CHEAT_DEFAULT.lines, C = Number(cfg.cpl) || CHEAT_DEFAULT.cpl;
  const lang = langOf(cfg), T = l10n(lang);
  return `Eres un experto en técnicas de estudio. Haces CHULETAS que el estudiante copiará A MANO en papel.
${langRule(lang)}
OBJETIVO: meter el MÁXIMO de información útil de los apuntes en ${N} cara${N > 1 ? 's' : ''}, sin pasarte nunca del espacio.

ESPACIO (estricto, se comprueba línea a línea)
- Cada cara: como máximo ${L} líneas.
- Cada línea: como máximo ${C} caracteres SIN contar los espacios. Si una línea tiene más, ocupa dos (o más).
- Cada salto de línea de tu respuesta es una línea nueva de la chuleta. No dejes líneas en blanco.
- Llena cada cara al 95-100 %: si te sobra espacio, añade más datos de los apuntes.

FORMATO: TEXTO PLANO, SIN NINGÚN FORMATO
- Prohibido: Markdown (#, **, _, \`), tablas, viñetas, guiones al inicio de línea, emojis y HTML.
- Para cambiar de tema, empieza la línea con el nombre del tema en MAYÚSCULAS seguido de ":" y continúa en la misma línea.
- Junta ideas en una misma línea separándolas con " · " o ";". Usa ":" "=" "→" "/" "()" "+" "≈" "↑" "↓".
- Abreviaturas: ${(ABBR[cfg.abbreviations] || ABBR.moderadas)(T)}. Lista las no obvias en NOTAS.

CONTENIDO
- Prioriza lo que cae en examen: definiciones, clasificaciones, datos y cifras, fórmulas, pasos de procesos, diferencias entre conceptos y excepciones.
- Sin relleno, sin frases introductorias y sin explicaciones obvias.
- Si es imposible que quepa todo lo esencial, prioriza lo más importante y explica en NOTAS qué has dejado fuera.
${common(cfg)}

SALIDA, exactamente con estos marcadores (escríbelos tal cual, sin traducirlos) y nada antes de la primera cara:
=== PÁGINA 1 DE ${N} ===
(texto de la cara 1)
${N > 1 ? `…\n=== PÁGINA ${N} DE ${N} ===\n(texto de la cara ${N})\n` : ''}=== NOTAS ===
- avisos breves: omisiones por falta de espacio, información añadida [+], abreviaturas no obvias.

${SAFETY}`;
}

// ---------- resumen ----------
function summaryRules(cfg) {
  const inc = cfg.include || {};
  const lang = langOf(cfg), T = l10n(lang);
  return `Eres un profesor excelente. Escribes RESÚMENES DE ESTUDIO claros y bonitos a partir de los apuntes del estudiante.
${langRule(lang)}
OBJETIVO: que se entiendan TODOS los conceptos, métodos y procesos de los apuntes, con las palabras necesarias: ni relleno ni frases de más, pero sin dejar nada importante sin explicar. No hay límite de páginas.
Nivel de detalle ${DETAIL[cfg.detail] || DETAIL.normal}.

ESTILO (síguelo siempre, es el formato del estudiante)
- Línea 1: "# ${T.summary}: <tema>". Línea 2: subtítulo breve en cursiva con módulo/unidad/asignatura si aparecen en los apuntes, p. ej. "*${SUBTITLE_EX[lang] || SUBTITLE_EX.es}*".
- Cada documento o gran bloque temático es una sección "## Título" (se muestra como una banda de color).
- Dentro de cada sección, apartados "### Título".
- Para conceptos usa viñetas "- **Término:** explicación clara". Añade analogías cotidianas cuando ayuden a entender (p. ej. "como un tren sobre raíles")${inc.examples === false ? ', pero sin ejemplos largos' : ' y ejemplos breves'}.
- Fases, pasos y procedimientos: lista numerada "1. **Paso:** qué se hace".
${inc.tables === false ? '- Evita las tablas salvo que sean imprescindibles.\n' : '- Usa tablas Markdown pequeñas para clasificaciones y comparaciones (cabecera + filas).\n'}- Si los apuntes tienen una errata o algo confuso, acláralo en cursiva entre paréntesis.
- Termina cada sección grande (o el resumen) con un recuadro: "> **${T.remember}:** …" que conecte lo esencial.
- SUBRAYADO POR COLORES (código del estudiante). Marca SOLO palabras clave, 1-3 por párrafo o viñeta, nunca frases enteras:
  (las etiquetas clave/termino/def/ej/dato/ojo se escriben tal cual; el texto marcado va en el idioma del resumen)
  {{clave:texto}} idea clave · {{termino:texto}} término técnico · {{def:texto}} definición · {{ej:texto}} ejemplo · {{dato:texto}} fórmula, dato o cifra · {{ojo:texto}} ¡ojo!, error típico o excepción.
  Puede ir dentro de negrita: **{{dato:19 pulgadas}}**.
${cfg.style === 'clasico' ? '- Sin HTML, sin emojis y sin bloques de código.' : `- ESTILO INFOGRAFÍA (el que más le gusta al estudiante): que se aprenda mirando. En CADA sección combina texto breve con 1-3 bloques visuales que muestren la idea (comparaciones, barras con cifras, pasos, diagramas de red, tarjetas de conceptos, avisos de color, calculadoras para las fórmulas). Prefiere un bloque visual a un párrafo largo. No numeres tú las secciones (la app las numera y les da color). Termina SIEMPRE con una sección «## Test» que solo tenga un v-quiz de 6 a 8 preguntas sobre lo importante (con «why» breve).\n- Sin HTML ni emojis. Los únicos bloques de código permitidos son los v-… descritos abajo.\n\n${VISUAL_GUIDE}`}
${common(cfg)}

SALIDA, exactamente así (marcadores tal cual, sin traducir) y nada antes del marcador:
=== RESUMEN ===
(resumen completo en Markdown)
=== NOTAS ===
- avisos breves (opcional): contradicciones o erratas de los apuntes, información añadida [+].

${SAFETY}`;
}

export const rulesFor = (mode, cfg) => (mode === 'resumen' ? summaryRules(cfg) : cheatRules(cfg));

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
    warnings.push('Los apuntes eran demasiado largos: se ha usado solo una parte. Divídelos en varios.');
  }
  return { sources: items.map((it) => ({ id: it.doc.id, name: it.doc.name + (it.digest ? ' (condensado)' : ''), text: it.text })), warnings };
}

// ---------- merge model output ----------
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

// ---------- overflow correction (chuletas, bounded) ----------
export async function fixOverflow(pages, cfg, { attempts = 1, signal, onStatus, onText } = {}) {
  let cur = [...pages];
  for (let a = 0; a < attempts; a++) {
    const v = validateAll(cur, cfg);
    const over = v.map((x, i) => ({ ...x, i })).filter((x) => x.overflow);
    if (!over.length) break;
    onStatus?.(`Ajustando ${over.length === 1 ? 'la cara ' + (over[0].i + 1) : over.length + ' caras'} al espacio (intento ${a + 1}/${attempts})…`);
    const N = cur.length;
    const free = v.map((x, i) => ({ i, free: x.free })).filter((x) => x.free >= 3 && !over.some((o) => o.i === x.i));
    const prompt = `${cheatRules({ ...cfg, pages: N })}

TAREA: algunas caras de la chuleta se pasan de líneas. Reescríbelas para que quepan sin perder información importante: junta líneas cortas, compacta frases, usa más abreviaturas y símbolos${free.length ? ' o mueve contenido a caras con hueco' : ''}.
${over.map((o) => `- Cara ${o.i + 1}: ocupa ${o.lines} líneas y el máximo es ${o.budget}. Quita al menos ${o.overBy + 1}.`).join('\n')}
${free.map((f) => `- Cara ${f.i + 1} tiene ${f.free} líneas libres.`).join('\n')}
Devuelve SOLO las caras que modifiques, cada una con su marcador "=== PÁGINA n DE ${N} ===", y después "=== NOTAS ===" (puede estar vacío).

CHULETA ACTUAL:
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
  const mode = modeOf(conv);
  if (mode === 'resumen') {
    const res = await ask(`${summaryRules(cfg)}\n\nAPUNTES DEL ESTUDIANTE:\n${wrapDocs(sources)}\n\nEscribe ahora el resumen completo${tail(langOf(cfg))}.`, { task: 'heavy', signal, onText, cache: false });
    const r = splitResumen(res.text);
    if (!r) throw { code: 'format', message: 'La respuesta no contenía un resumen con el formato esperado.', text: res.text };
    return { pages: [r.body], notes: r.notes, truncated: res.truncated };
  }
  const N = faces(cfg);
  const res = await ask(`${cheatRules(cfg)}\n\nAPUNTES DEL ESTUDIANTE:\n${wrapDocs(sources)}\n\nGenera ahora la chuleta en ${N} cara${N > 1 ? 's' : ''}${tail(langOf(cfg))}.`, { task: 'heavy', signal, onText, cache: false });
  const m = mergePages(null, res.text, N);
  if (!m) throw { code: 'format', message: 'La respuesta no contenía caras con el formato esperado.', text: res.text };
  let pages = m.pages;
  if (attempts > 0) pages = await fixOverflow(pages, cfg, { attempts, signal, onStatus });
  return { pages, notes: m.notes, truncated: res.truncated, mismatch: m.expectedMismatch };
}

// ---------- chat turn (follow-up requests) ----------
export function chatInput({ conv, summaryPages, sources, history, message, page }) {
  const cfg = conv.config;
  const mode = modeOf(conv);
  let head;
  if (mode === 'resumen') {
    head = `${summaryRules(cfg)}

MODO CONVERSACIÓN: el estudiante te pide cambios o aclaraciones sobre su resumen.
- Si la petición implica MODIFICAR el resumen, devuelve el resumen COMPLETO actualizado empezando por "=== RESUMEN ===" y después "=== NOTAS ===" con 1-3 líneas de lo que has cambiado.
- Si es una pregunta, explicación, preguntas de estudio u otra respuesta que no modifica el resumen, responde normalmente en Markdown SIN el marcador.
${summaryPages ? `\nRESUMEN ACTUAL:\n${summaryPages[0]}` : '\n(Aún no hay resumen generado.)'}`;
  } else {
    const N = faces(cfg);
    const cur = summaryPages?.length || N;
    const v = summaryPages ? validateAll(summaryPages, cfg) : [];
    head = `${cheatRules(cfg)}
${cur !== N ? `\nIMPORTANTE: la chuleta actual tiene ${cur} caras y el estudiante quiere ahora ${N}. Devuelve TODAS las caras con el nuevo total (=== PÁGINA n DE ${N} ===).\n` : ''}
MODO CONVERSACIÓN: el estudiante te pide cambios o aclaraciones sobre su chuleta.
- Si la petición implica MODIFICAR la chuleta, responde con las caras modificadas usando sus marcadores "=== PÁGINA n DE N ===" (si cambia el número de caras, devuelve TODAS), seguidas de "=== NOTAS ===" con 1-3 líneas de lo que has cambiado.
- Si es una pregunta, explicación u otra respuesta que no modifica la chuleta, responde normalmente SIN marcadores.
${summaryPages ? `
CHULETA ACTUAL (${cur} caras; líneas usadas: ${v.map((x, i) => `cara ${i + 1} ${x.lines}/${x.budget}`).join(', ')}):
${joinPages(summaryPages)}` : '\n(Aún no hay chuleta generada.)'}
${page ? `\nEl estudiante está viendo la cara ${page}.` : ''}`;
  }
  head += sources?.length ? `\n\nAPUNTES ORIGINALES:\n${wrapDocs(sources)}` : '\n\n(Los apuntes originales no se incluyen en este mensaje para ahorrar consumo.)';
  head += `\n\n${langRule(langOf(cfg))} Esto vale también para tus respuestas en esta conversación.`;
  const turns = [{ role: 'user', content: head }, { role: 'assistant', content: 'Entendido. ¿Qué quieres cambiar o preguntar?' }];
  for (const h of history.slice(-6)) {
    if (h.kind === 'summary') turns.push({ role: 'assistant', content: `[Generé la versión ${h.version + 1}.]${h.notes ? ' Notas: ' + h.notes.slice(0, 400) : ''}` });
    else if (h.role === 'assistant' && h.kind === 'chat') turns.push({ role: 'assistant', content: h.content.slice(0, 3000) });
    else if (h.role === 'user') turns.push({ role: 'user', content: h.content.slice(0, 3000) });
  }
  turns.push({ role: 'user', content: message });
  return turns;
}

const COMMON_QA = [
  { id: 'compare', label: 'Comparar con apuntes', prompt: (m) => `Compara ${m === 'resumen' ? 'el resumen' : 'la chuleta'} con los apuntes originales: ¿qué errores, imprecisiones o diferencias hay? Responde con una lista breve, sin modificar nada.`, sources: true },
  { id: 'missing', label: 'Qué falta', prompt: (m) => `Detecta los conceptos importantes de los apuntes que NO aparecen en ${m === 'resumen' ? 'el resumen' : 'la chuleta'}, ordenados por importancia. No modifiques nada.`, sources: true },
  { id: 'questions', label: 'Preguntas de estudio', prompt: (m) => `Genera 10 preguntas de estudio (con respuesta breve) basadas en ${m === 'resumen' ? 'este resumen' : 'esta chuleta'}. No modifiques nada.` },
];
export const QUICK_ACTIONS = {
  chuleta: [
    { id: 'fit', label: 'Que quepa', prompt: 'Haz que todas las caras quepan en su máximo de líneas sin perder información importante: junta líneas, abrevia y compacta.' },
    { id: 'fill', label: 'Meter más información', prompt: 'Revisa los apuntes y añade la información importante que falte hasta llenar cada cara al 95-100 % de sus líneas, sin pasarte.', sources: true },
    { id: 'dedupe', label: 'Quitar repeticiones', prompt: 'Elimina repeticiones entre caras y dentro de cada cara y aprovecha el hueco para meter más datos de los apuntes.', sources: true },
    { id: 'abbr', label: 'Más abreviaturas', prompt: 'Usa más abreviaturas y símbolos para ahorrar espacio manteniendo la legibilidad, y aprovecha el hueco para más información. Lista las abreviaturas no obvias en NOTAS.' },
    { id: 'reorg', label: 'Reordenar por temas', prompt: 'Reorganiza el contenido por temas en un orden lógico de estudio.' },
    { id: 'page', label: 'Rehacer esta cara', prompt: (p) => `Rehaz únicamente la cara ${p}: mejor organizada y llena al máximo sin pasarte. No cambies las demás caras.`, sources: true },
    ...COMMON_QA,
  ],
  resumen: [
    { id: 'clearer', label: 'Más claro', prompt: 'Reescribe las explicaciones para que se entiendan mejor: frases más directas, más analogías cotidianas donde ayuden. Mantén el estilo y todos los conceptos.' },
    { id: 'examples', label: 'Añadir ejemplos', prompt: 'Añade ejemplos breves y analogías donde ayuden a entender los conceptos más abstractos.', sources: true },
    { id: 'complete', label: 'Completar lo que falta', prompt: 'Revisa los apuntes y añade todo concepto, método o proceso importante que falte, explicado con el mismo estilo.', sources: true },
    { id: 'shorter', label: 'Más breve', prompt: 'Haz el resumen más breve: quita lo redundante y acorta explicaciones, sin perder ningún concepto.' },
    { id: 'deeper', label: 'Explicar más a fondo', prompt: 'Explica más a fondo los conceptos difíciles: añade el porqué, matices y relaciones entre temas.', sources: true },
    { id: 'reorg', label: 'Reorganizar', prompt: 'Reorganiza las secciones y apartados en un orden lógico de estudio, manteniendo el estilo.' },
    ...COMMON_QA,
  ],
};
