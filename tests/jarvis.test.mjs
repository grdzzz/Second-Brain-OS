import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, isSensitive, isLowMood, rangeOf, overlap } from '../app/core/jarvis-brain.js';

const NOW = new Date(2026, 11, 10, 9, 0).getTime(); // Thursday 10 Dec 2026, 09:00

test('jarvis: intents for the everyday questions', () => {
  const cases = {
    '¿Qué tengo hoy?': 'agenda', 'qué tengo mañana': 'agenda', 'mi día': 'agenda', 'qué hay esta semana': 'agenda',
    'qué deberes tengo': 'homework', '¿qué me queda pendiente?': 'homework', 'próximos exámenes': 'exams', '¿cuándo es el examen de xarxes?': 'exams',
    '¿cómo voy de notas?': 'grades', 'mi media': 'grades', 'apunta una tarea de xarxes para el viernes': 'task', 'tengo deberes de IPO para mañana': 'task',
    'crea un evento quedada con Marc el sábado a las 17:00': 'event', 'apunta una idea: app de flashcards por voz': 'note', 'he hecho los deberes de xarxes': 'done',
    'recuerda que me gusta estudiar por la noche': 'remember', 'olvida que estudio por la noche': 'forget', '¿qué recuerdas de mí?': 'memory',
    'abre el calendario': 'open', 'busca subnetting': 'search', 'pon un pomodoro de 25 min de programació': 'pomodoro', 'hola jarvis': 'greet', 'gracias': 'thanks',
    'estoy agobiadísimo con todo': 'mood', 'qué puedes hacer': 'help', 'qué hora es': 'time',
  };
  for (const [q, want] of Object.entries(cases)) assert.equal(classify(q, NOW).intent, want, q);
});

test('jarvis: extracts titles, dates, facts and minutes', () => {
  const t = classify('apunta una tarea de xarxes para el viernes', NOW);
  assert.equal(new Date(t.when.start).getDay(), 5);
  assert.match(t.title, /xarxes/i);
  const e = classify('crea un evento quedada con Marc el sábado a las 17:00', NOW);
  assert.equal(new Date(e.when.start).getHours(), 17);
  assert.match(e.title, /quedada con Marc/i);
  assert.equal(classify('recuerda que me gusta estudiar por la noche', NOW).fact, 'me gusta estudiar por la noche');
  assert.equal(classify('pon un pomodoro de 40 minutos', NOW).minutes, 40);
  assert.match(classify('he hecho los deberes de xarxes', NOW).what, /deberes de xarxes/);
});

test('jarvis: ranges, privacy guard, mood and fuzzy matching', () => {
  assert.equal(rangeOf('qué tengo mañana', NOW).label, 'mañana');
  const w = rangeOf('esta semana', NOW); assert.equal(new Date(w.to - 1).getDay(), 0); // ends on Sunday
  const nw = rangeOf('la semana que viene', NOW); assert.equal(new Date(nw.from).getDay(), 1);
  assert.ok(isSensitive('mi contraseña del wifi es 1234'));
  assert.ok(isSensitive('tomo medicación para la alergia'));
  assert.ok(!isSensitive('me gusta la ciberseguridad'));
  assert.ok(isLowMood('estoy reventado')); assert.ok(!isLowMood('qué tengo hoy'));
  assert.ok(overlap('deberes de xarxes', 'Xarxes - Exercicis de subnetting') > 0);
  assert.equal(overlap('', 'algo'), 0);
});
