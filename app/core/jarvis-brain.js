// Jarvis «brain»: a deterministic Spanish intent parser. No AI, no network, no tokens.
// Pure functions only (unit-tested in tests/jarvis.test.mjs); the Jarvis module turns an intent
// into reads/writes through core/calendar.js, the store and the validated core/os-tools.js tools.
import { parseWhen } from './when.js';

export const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[¿?¡!.,;:]+/g, ' ').replace(/\s+/g, ' ').trim();

// Never stored in long-term memory (persona rule): passwords, banking, health.
const SENSITIVE = /\b(contrasena|password|passwd|pin|clave (de|del|para)|codigo de (acceso|seguridad)|tarjeta( de credito| de debito)?|iban|cvv|numero de cuenta|cuenta bancaria|banco|salud|enferm|medicac|medicament|pastilla|diagnost|psicolog|psiquiatr|terapia|alergi|sintoma|hospital|medico)\w*/;
export const isSensitive = (text) => SENSITIVE.test(norm(text));

// Signs of stress or tiredness → Jarvis asks how he is before going on with tasks.
const MOOD = /\b(agobiad|estresad|cansad|reventad|agotad|quemad|harto|harta|no puedo mas|no aguanto|ansios|ansiedad|triste|deprimid|me siento mal|estoy fatal|estoy mal|sin ganas|desmotivad|me rindo|no llego)\w*/;
export const isLowMood = (text) => MOOD.test(norm(text));

// What range of days a question refers to: hoy / mañana / pasado / weekday / date / this or next week.
export function rangeOf(text, now = Date.now()) {
  const t = norm(text);
  const d0 = new Date(now); d0.setHours(0, 0, 0, 0);
  const day = 864e5, start = d0.getTime();
  const dow = (d0.getDay() + 6) % 7; // 0 = Monday
  if (/\b(semana que viene|proxima semana|siguiente semana)\b/.test(t)) { const a = start + (7 - dow) * day; return { from: a, to: a + 7 * day, label: 'la semana que viene' }; }
  if (/\b(esta semana|la semana|semana)\b/.test(t)) return { from: start, to: start + (7 - dow) * day, label: 'esta semana' };
  if (/\b(este finde|fin de semana|finde)\b/.test(t)) { const sat = start + ((5 - dow + 7) % 7) * day; return { from: sat, to: sat + 2 * day, label: 'el fin de semana' }; }
  const w = parseWhen(t, now);
  if (w) { const a = new Date(w.start); a.setHours(0, 0, 0, 0); const k = a.getTime(); return { from: k, to: k + day, label: k === start ? 'hoy' : k === start + day ? 'mañana' : null }; }
  return { from: start, to: start + day, label: 'hoy' };
}

const strip = (text, re) => String(text || '').replace(re, '').replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '').trim();

// Intent table, checked in order: the first match wins.
const RULES = [
  ['mood', (t) => isLowMood(t)],
  ['forget', (t) => /^(olvida|olvidate de|borra de tu memoria|ya no es verdad que)\b/.test(t)],
  ['remember', (t) => /^(recuerda que|recuerda|acuerdate de que|acuerdate|guarda en (tu )?memoria|apunta en (tu )?memoria|que sepas que|para que lo sepas)\b/.test(t)],
  ['memory', (t) => /\b(que (sabes|recuerdas) (de|sobre) mi|que recuerdas|tu memoria|que tienes guardado)\b/.test(t)],
  ['profile', (t) => /\b(quien soy|que sabes de mi vida|mi perfil)\b/.test(t)],
  ['done', (t) => /^(ya )?(he|hemos) (hecho|terminado|acabado|entregado|completado)\b|^(marca|pon) .+ como (hech|terminad|complet)|^ya (esta|tengo) (hecho|terminad|acabad)/.test(t)],
  ['task', (t) => /^(apunta|anade|anota|crea|pon|ponme|recuerdame)( una| un| los| las)? (tarea|tareas|deberes|deure|deures|entrega|trabajo)\b|^tengo (deberes|que entregar|una entrega|un trabajo|tarea)\b/.test(t)],
  ['event', (t) => /^(crea|pon|ponme|anade|apunta|programa|agenda|reserva)( un| una| el| la)? (evento|cita|reunion|quedada|sesion|clase|recordatorio|plan)\b/.test(t)],
  ['note', (t) => /^(apunta|guarda|anota|crea|toma)( una| la)? (nota|idea)\b|^(idea|nota)\s/.test(t)],
  ['pomodoro', (t) => /\b(pomodoro|empieza a estudiar|pon(me)? un temporizador|temporizador|cronometro|a concentrarme|modo concentracion)\b/.test(t)],
  ['open', (t) => /^(abre|abrir|abreme|ve a|vamos a|llevame a|ensename|ensename la app)\s+\S/.test(t)],
  ['search', (t) => /^(busca|buscame|buscar|encuentra|encuentrame|donde (tengo|esta|estan|guarde))\b/.test(t)],
  ['grades', (t) => /\b(calificacion|calificaciones|mi media|que media|como voy|mis notas|que nota|notas de|aprobando|aprobado|suspendid|suspendo|recuperacion|qualificacio)\w*/.test(t)],
  ['exams', (t) => /\b(examen|examenes|control|controles|prova|proves|parcial)\w*/.test(t)],
  ['homework', (t) => /\b(deberes|deure|deures|tarea|tareas|entrega|entregas|pendiente|pendientes|que me queda|trabajos)\b/.test(t)],
  ['projects', (t) => /\b(proyecto|proyectos|hito|hitos)\b/.test(t)],
  ['agenda', (t) => /\b(que tengo|mi dia|agenda|horario|calendario|clases|que hay|planes|ocupado|libre)\b|\b(hoy|manana|pasado manana|semana|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/.test(t)],
  ['time', (t) => /\b(que hora|que dia es|a que dia|fecha de hoy|en que fecha)\b/.test(t)],
  ['thanks', (t) => /^(gracias|thanks|thx|genial|perfecto|vale gracias|ok gracias)\b/.test(t)],
  ['greet', (t) => /^(hola|holi|buenas|hey|ey|ei|buenos dias|buenas tardes|buenas noches|jarvis|que tal)\b/.test(t)],
  ['help', (t) => /\b(ayuda|que puedes hacer|que sabes hacer|como funcionas|comandos)\b/.test(t)],
];

/** Classify a message → { intent, text, norm, ...extracted fields }. */
export function classify(text, now = Date.now()) {
  const raw = String(text || '').trim();
  const t = norm(raw);
  const hit = RULES.find(([, test]) => test(t));
  const intent = hit ? hit[0] : 'unknown';
  const out = { intent, text: raw, norm: t };
  if (intent === 'remember') out.fact = strip(raw, /^\s*(recuerda que|recuerda|acuérdate de que|acuerdate de que|acuérdate|acuerdate|guarda en (tu )?memoria( que)?|apunta en (tu )?memoria( que)?|que sepas que|para que lo sepas,?)\s*/i);
  if (intent === 'forget') out.fact = strip(raw, /^\s*(olvida que|olvida lo de|olvida|olvídate de|olvidate de|borra de tu memoria( que)?|ya no es verdad que)\s*/i);
  if (intent === 'task' || intent === 'event') {
    const w = parseWhen(raw, now);
    out.when = w;
    // keep the noun phrase («tarea de Xarxes», «deberes de IPO», «quedada con Marc»): drop the verb, the
    // article, a generic «evento/cita…» and ONLY the real date/time phrases (when.js's own title
    // cleanup also eats things like «3 de programació», so it is not used here)
    let title = titleOf(raw);
    out.title = title ? title.charAt(0).toUpperCase() + title.slice(1) : '';
  }
  if (intent === 'note') out.body = strip(raw, /^\s*(apunta|guarda|anota|crea|toma)?\s*(una|la)?\s*(nota|idea)\s*(de|que|:)?\s*/i);
  if (intent === 'done') out.what = strip(raw, /^\s*(ya\s+)?(he|hemos)\s+(hecho|terminado|acabado|entregado|completado)\s*(los|las|el|la|lo de|los de|las de)?\s*|^\s*(marca|pon)\s+|\s+como\s+(hech|terminad|complet)\w*\s*$|^\s*ya (está|esta|tengo) (hecho|terminad\w*|acabad\w*)\s*/gi);
  if (intent === 'open') out.target = strip(raw, /^\s*(abre|abrir|ábreme|abreme|ve a|vamos a|llévame a|llevame a|enséñame|ensename)\s+(la app( de)?|el|la|los|las|mi|mis)?\s*/i);
  if (intent === 'search') out.query = strip(raw, /^\s*(busca|búscame|buscame|buscar|encuentra|encuéntrame|encuentrame|dónde|donde)\s+(tengo|está|esta|están|estan|guardé|guarde)?\s*(lo de|los|las|el|la|mis|mi)?\s*/i);
  if (intent === 'pomodoro') { const m = t.match(/\b(\d{1,3})\s*(min|minutos|m)\b/); out.minutes = m ? Math.min(180, Math.max(1, +m[1])) : null; out.label = strip(raw.replace(/.*\b(de|para|sobre)\s+/i, ''), /\b\d+\s*(min|minutos|m)\b/i); if (out.label === raw.trim()) out.label = ''; }
  if (['agenda', 'homework', 'exams'].includes(intent)) out.range = rangeOf(raw, now);
  return out;
}

const MONTHS = 'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre';
export function titleOf(raw) {
  return String(raw || '')
    .replace(/^\s*(apunta|apúntame|apuntame|añade|anade|anota|crea|pon|ponme|recuérdame|recuerdame|programa|agenda|reserva|tengo)\s+/i, '')
    .replace(/^(una|un|los|las|el|la)\s+/i, '')
    .replace(/^(evento|cita|recordatorio|plan)\s*(de|para|:)?\s*/i, '')
    .replace(/^que entregar\s*/i, 'Entrega ')
    .replace(new RegExp(`\\b(el\\s+)?\\d{1,2}\\s+de\\s+(${MONTHS})(\\s+de\\s+\\d{4})?\\b`, 'gi'), '')
    .replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, '')
    .replace(/\b(para\s+)?(pasado mañana|pasado manana|mañana|manana|hoy|esta tarde|esta noche)\b/gi, '')
    .replace(/\b(para\s+)?(el\s+|este\s+|el próximo\s+|el proximo\s+|próximo\s+|proximo\s+)?(lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo)\b/gi, '')
    .replace(/\bde\s+\d{1,2}(:\d{2})?\s*(h\s*)?a\s+\d{1,2}(:\d{2})?\b/gi, '').replace(/\ba\s+las?\s+\d{1,2}(:\d{2})?\b/gi, '').replace(/\b\d{1,2}:\d{2}\b|\b\d{1,2}\s*h\b/g, '')
    .replace(/\b(de la tarde|por la tarde|de la mañana|por la mañana|de la manana|pm|am)\b/gi, '')
    .replace(/\s{2,}/g, ' ').replace(/\s+(para|el|de|a)\s*$/i, '').replace(/^[\s,.:;-]+|[\s,:;-]+$/g, '').trim();
}

/** Word-overlap score between two texts (used to find a task or a memory the user refers to). */
export function overlap(a, b) {
  const stop = new Set(['de', 'la', 'el', 'los', 'las', 'que', 'y', 'a', 'en', 'un', 'una', 'lo', 'mi', 'mis', 'del', 'al', 'para', 'por', 'con']);
  const A = new Set(norm(a).split(' ').filter((w) => w.length > 1 && !stop.has(w)));
  const B = new Set(norm(b).split(' ').filter((w) => w.length > 1 && !stop.has(w)));
  if (!A.size || !B.size) return 0;
  let n = 0; for (const w of A) if (B.has(w) || [...B].some((x) => x.length > 3 && w.length > 3 && (x.startsWith(w) || w.startsWith(x)))) n++;
  return n / Math.min(A.size, B.size);
}
