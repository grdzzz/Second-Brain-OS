// Language of the study material Claude writes (chuletas, resúmenes, practice exams).
// The student studies in Catalan: by default everything is written in Catalan, except
// the English subject (detected by name), which stays in English. The app chrome stays
// Spanish; only the generated material (and its printed labels) follows this setting.
import { store } from './store.js';

export const LANG_NAME = { ca: 'catalán', es: 'castellano', en: 'inglés' };
export const STUDY_DEFAULTS = [['ca', 'Catalán'], ['es', 'Castellano'], ['notes', 'El mismo de los apuntes']];
/** Per-item choice (summarizer config): 'auto' follows the global setting + English rule. */
export const LANG_CHOICES = [['auto', 'Según la asignatura (catalán; inglés en Inglés)'], ['ca', 'Catalán'], ['es', 'Castellano'], ['en', 'Inglés'], ['notes', 'El mismo de los apuntes']];

export const ENGLISH_RE = /\b(angl[eè]s|ingl[eé]s|english)\b/i;
export const isEnglishSubject = (id) => !!id && ENGLISH_RE.test(store.col('subjects').get(id)?.name || ''); // (no ui.js import: unit-testable)
export const defaultStudyLang = () => store.meta('studyLang', {}).lang || 'ca';
export const setDefaultStudyLang = (lang) => store.setMeta('studyLang', { lang });

/** Resolve the language for a piece of material: explicit choice > English subject > global default. */
export function studyLang(subjectId, choice = 'auto', def = defaultStudyLang()) {
  if (choice && choice !== 'auto') return choice;
  return isEnglishSubject(subjectId) ? 'en' : def;
}

/** Language for academic records named after a subject (homework, sessions…): English subject → en. */
export function langForSubjectName(name, def = defaultStudyLang()) {
  if (ENGLISH_RE.test(String(name || ''))) return 'en';
  return def === 'notes' ? 'ca' : def;
}
/** Rule for conversational Claude (chats, assistants): academic output follows the study language. */
export function academicRule(def = defaultStudyLang()) {
  const lang = def === 'notes' ? 'ca' : def;
  const name = { ca: 'catalán (català estàndard, amb accents, l·l i apòstrofs correctes)', es: 'castellano', en: 'inglés' }[lang] || 'catalán';
  return `IDIOMA DE LO ACADÉMICO (obligatorio): todo lo académico que escribas va en ${name}: explicaciones de temario, resúmenes, esquemas, apuntes, ejercicios, preguntas, soluciones y correcciones, y también los títulos y descripciones de deberes, tareas, exámenes, sesiones de estudio o eventos académicos que crees o modifiques con las herramientas. Lo de la asignatura de inglés va en inglés. La charla no académica (saludos, organización personal, finanzas) puede ir en castellano. Los términos técnicos que se usan en inglés (router, switch, comandos, código) se dejan tal cual.`;
}

/** Prompt rule. Instructions are written in Spanish, so the target language must be explicit. */
export function langRule(lang) {
  if (lang === 'ca') return 'IDIOMA OBLIGATORIO: escribe TODO en catalán (català estàndard, amb accents, l·l, apòstrofs i guionets correctes), aunque los apuntes o estas instrucciones estén en castellano u otro idioma: títulos, encabezados, etiquetas de tema, explicaciones, ejemplos, analogías, tablas, enunciados, opciones, respuestas, correcciones y notas. No mezcles castellano. Los términos técnicos que se usan en inglés (router, switch, comandos, código) se dejan tal cual.';
  if (lang === 'en') return 'IDIOMA OBLIGATORIO: escribe TODO en inglés (es la asignatura de inglés), aunque estas instrucciones estén en castellano: títulos, encabezados, explicaciones, ejemplos, enunciados, opciones, respuestas, correcciones y notas.';
  if (lang === 'es') return 'IDIOMA OBLIGATORIO: escribe TODO en castellano, aunque los apuntes estén en otro idioma (salvo términos técnicos que se usan así).';
  return 'IDIOMA: escribe en el mismo idioma que los apuntes (no lo traduzcas).';
}

// Labels printed inside the material itself (legend, titles, page footers, exam options).
const L10N = {
  ca: { hl: { clave: 'Idea clau', termino: 'Terme', def: 'Definició', ej: 'Exemple', dato: 'Fórmula / dada', ojo: 'Compte!' }, summary: 'Resum', remember: 'Idea per recordar-ho', page: 'Pàgina', face: 'Cara', notes: 'NOTES', abbr: 'q=que, x=per, tb=també, ppal=principal, def.=definició', abbrMore: 'q, x, tb, ppal, def., ex., núm., màx., mín.', true: 'Cert', false: 'Fals', noAnswer: 'Sense resposta.', exam: 'Examen de pràctica', html: 'ca' },
  es: { hl: { clave: 'Idea clave', termino: 'Término', def: 'Definición', ej: 'Ejemplo', dato: 'Fórmula / dato', ojo: '¡Ojo!' }, summary: 'Resumen', remember: 'Idea para recordarlo', page: 'Página', face: 'Cara', notes: 'NOTAS', abbr: 'q=que, x=por, tb=también, ppal=principal, def.=definición', abbrMore: 'q, x, tb, ppal, def., ej., nº, máx., mín.', true: 'Verdadero', false: 'Falso', noAnswer: 'Sin respuesta.', exam: 'Examen de práctica', html: 'es' },
  en: { hl: { clave: 'Key idea', termino: 'Term', def: 'Definition', ej: 'Example', dato: 'Formula / data', ojo: 'Watch out!' }, summary: 'Summary', remember: 'Key takeaway', page: 'Page', face: 'Side', notes: 'NOTES', abbr: 'w/=with, b/c=because, e.g., i.e., def.=definition', abbrMore: 'w/, w/o, b/c, e.g., i.e., def., no., max., min.', true: 'True', false: 'False', noAnswer: 'No answer.', exam: 'Practice exam', html: 'en' },
};
/** Labels for a resolved language ('notes' falls back to the global default, then Spanish). */
export const l10n = (lang) => L10N[lang] || L10N[defaultStudyLang()] || L10N.es;
