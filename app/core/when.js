// Deterministic Spanish date/time parser for the universal search bar.
// "mañana a las 17:00", "el martes de 10 a 11:30", "3 de diciembre", "pasado mañana a las 9"
// Returns {start, end, allDay, title} or null. Pure: unit-tested in tests/core.test.mjs.
const DOW = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 };
const MON = { enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5, julio: 6, agosto: 7, septiembre: 8, setiembre: 8, octubre: 9, noviembre: 10, diciembre: 11 };
const strip = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export function parseWhen(text, now = Date.now()) {
  const raw = String(text || '');
  const t = strip(raw).replace(/\b(de|por) la manana\b/g, ' ');
  const base = new Date(now); base.setHours(0, 0, 0, 0);
  let day = null;
  let m;
  if (/\bpasado manana\b/.test(t)) day = new Date(base.getTime() + 2 * 864e5);
  else if (/\bmanana\b/.test(t)) day = new Date(base.getTime() + 864e5);
  else if (/\bhoy\b|\besta tarde\b|\besta noche\b/.test(t)) day = new Date(base);
  else if ((m = t.match(/\b(?:el\s+)?(\d{1,2})\s+de\s+([a-z]+)(?:\s+de\s+(\d{4}))?/)) && MON[m[2]] != null) {
    day = new Date(m[3] ? +m[3] : base.getFullYear(), MON[m[2]], +m[1]);
    if (!m[3] && day < base) day.setFullYear(day.getFullYear() + 1);
  } else if ((m = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) {
    const y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : base.getFullYear();
    day = new Date(y, +m[2] - 1, +m[1]);
    if (!m[3] && day < base) day.setFullYear(day.getFullYear() + 1);
  } else if ((m = t.match(/\b(?:el\s+|este\s+|proximo\s+|el proximo\s+)?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/))) {
    const want = DOW[m[1]];
    let diff = (want - base.getDay() + 7) % 7;
    if (diff === 0 && !/\bhoy\b/.test(t)) diff = 7;
    day = new Date(base.getTime() + diff * 864e5);
  } else if ((m = t.match(/\bel\s+(\d{1,2})\b(?!\s*(?:h|:|de\s+[a-z]))/))) {
    day = new Date(base.getFullYear(), base.getMonth(), +m[1]);
    if (day < base) day.setMonth(day.getMonth() + 1);
  }
  // times: "de 10 a 11:30", "a las 17:00", "a las 9", "17h", "17:30"
  let sh = null, sm = 0, eh = null, em = 0;
  if ((m = t.match(/\bde\s+(\d{1,2})(?::(\d{2}))?\s*(?:h\s*)?a\s+(\d{1,2})(?::(\d{2}))?\b/))) { sh = +m[1]; sm = +(m[2] || 0); eh = +m[3]; em = +(m[4] || 0); }
  else if ((m = t.match(/\ba\s+las?\s+(\d{1,2})(?::(\d{2}))?\b/)) || (m = t.match(/\b(\d{1,2}):(\d{2})\b/)) || (m = t.match(/\b(\d{1,2})\s*h\b/))) { sh = +m[1]; sm = +(m[2] || 0); }
  if (sh != null && /\b(de la tarde|por la tarde|pm)\b/.test(t) && sh < 12) { sh += 12; if (eh != null && eh < 12) eh += 12; }
  if (sh != null && (sh > 23 || sm > 59)) sh = null;
  if (!day && sh == null) return null;
  if (!day) { day = new Date(base); const probe = new Date(base); probe.setHours(sh, sm); if (probe.getTime() < now) day = new Date(base.getTime() + 864e5); }
  const start = new Date(day);
  const allDay = sh == null;
  if (!allDay) start.setHours(sh, sm, 0, 0);
  let end;
  if (allDay) end = new Date(start.getTime() + 864e5);
  else if (eh != null) { end = new Date(day); end.setHours(eh, em, 0, 0); if (end <= start) end = new Date(start.getTime() + 3600000); }
  else end = new Date(start.getTime() + 3600000);
  // title = text without the command words and the date/time phrases
  const title = raw
    .replace(/^\s*(crea|crear|añade|añadir|anade|anadir|pon|poner|apunta|apuntar|programa|programar|agenda|agendar|nuevo|nueva)\s+(un|una|el|la)?\s*(evento|recordatorio|cita|reunion|reunión|sesion|sesión|tarea)?\s*(de|para|:)?\s*/i, '')
    .replace(/\b(pasado mañana|pasado manana|mañana|manana|hoy|esta tarde|esta noche)\b/gi, '')
    .replace(/\b(el\s+|este\s+|próximo\s+|proximo\s+)?(lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo)\b/gi, '')
    .replace(/\b(el\s+)?\d{1,2}\s+de\s+[a-záéíóú]+(\s+de\s+\d{4})?/gi, '').replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, '')
    .replace(/\bde\s+\d{1,2}(:\d{2})?\s*(h\s*)?a\s+\d{1,2}(:\d{2})?\b/gi, '').replace(/\ba\s+las?\s+\d{1,2}(:\d{2})?\b/gi, '').replace(/\b\d{1,2}:\d{2}\b|\b\d{1,2}\s*h\b/g, '')
    .replace(/\b(de la tarde|por la tarde|pm)\b/gi, '').replace(/\s{2,}/g, ' ').replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '').trim();
  return { start: start.getTime(), end: end.getTime(), allDay, title };
}
