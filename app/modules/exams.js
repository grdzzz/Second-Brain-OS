// Practice exam simulator: generated from library documents with ONE Claude
// call; multiple-choice / true-false graded locally; open answers graded in ONE
// batched Claude call (or self-graded when Claude is unavailable).
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { on, toast, modal, confirmDialog, empty, fieldHtml, readFields, scheduler } from '../core/ui.js';
import { esc, uid, fmtDateTime, fmtRel, bus, sum, truncate } from '../core/util.js';
import { ask, errorText, SAFETY, wrapDocs, status as aiStatus } from '../core/ai.js';
import { subjectChip, subjectPairs } from '../core/subjects.js';
import { gatherSources } from './sum-engine.js';
import { studyLang, langRule, l10n, LANG_NAME, LANG_CHOICES } from '../core/studylang.js';
import { addMistake } from '../core/mistakes.js';
import * as xp from '../core/xp.js';

const quizzes = () => store.col('quizzes');
// Language of a quiz's content (Catalan by default, English for the English subject; see core/studylang.js)
const quizLang = (q) => q?.lang || studyLang(q?.subjectId);
let el, ctx, offs = [], timerInt = null;
const st = { view: 'list', quizId: null, run: null, attemptIdx: null, busy: false, grading: false };
const QT = { mcq: 'Opción múltiple', tf: 'Verdadero/Falso', short: 'Respuesta corta', open: 'Desarrollo' };

async function newExamDialog(pre = {}) {
  await store.load('docs');
  const docs = store.col('docs').all().filter((d) => d.status === 'ready').sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
  if (!docs.length) return toast('Sube documentos a la biblioteca para generar exámenes.', 'error');
  const sel = new Set(pre.docIds || []);
  const { value } = await modal({
    title: 'Nuevo examen de práctica', wide: true,
    body: `<div class="lbl">Documentos</div><div class="rows list-card" style="max-height:200px;overflow:auto;margin-bottom:12px">${docs.map((d) => `<label class="row"><input type="checkbox" name="doc" value="${d.id}" ${sel.has(d.id) ? 'checked' : ''}><span class="grow t">${esc(d.name)}</span>${subjectChip(d.subjectId)}</label>`).join('')}</div>
    <div class="form-grid">
      ${fieldHtml({ id: 'title', label: 'Título', value: '' , placeholder: 'Se genera solo si lo dejas vacío' })}
      ${fieldHtml({ id: 'count', label: 'Número de preguntas', type: 'number', value: 10, min: 3, max: 40 })}
      ${fieldHtml({ id: 'difficulty', label: 'Dificultad', type: 'select', value: 'media', options: [['facil', 'Fácil'], ['media', 'Media'], ['dificil', 'Difícil'], ['mixta', 'Mixta']] })}
      ${fieldHtml({ id: 'duration', label: 'Duración (min, 0 = sin límite)', type: 'number', value: 20, min: 0, max: 240 })}
      ${fieldHtml({ id: 'subjectId', label: 'Asignatura', type: 'select', value: '', options: subjectPairs() })}
      ${fieldHtml({ id: 'topics', label: 'Temas incluidos (opcional)', value: '' })}
      ${fieldHtml({ id: 'language', label: 'Idioma del examen', type: 'select', value: 'auto', options: LANG_CHOICES })}
      ${fieldHtml({ id: 'criteria', label: 'Criterios de corrección', type: 'textarea', rows: 2, value: 'Valora la precisión de conceptos clave. En desarrollo, la estructura y que no falte nada esencial.' })}
    </div>
    <div class="lbl">Tipos de pregunta</div><div style="display:flex;gap:12px;flex-wrap:wrap">${Object.entries(QT).map(([k, l]) => `<label class="check-row"><input type="checkbox" name="qt" value="${k}" ${k !== 'open' ? 'checked' : ''}> ${l}</label>`).join('')}</div>`,
    actions: [{ label: 'Cancelar', value: null }, { label: 'Generar examen', kind: 'primary', value: (w) => ({ ...readFields(w, [{ id: 'title' }, { id: 'count', type: 'number' }, { id: 'difficulty' }, { id: 'duration', type: 'number' }, { id: 'subjectId' }, { id: 'topics' }, { id: 'language' }, { id: 'criteria' }]), docIds: [...w.querySelectorAll('[name=doc]:checked')].map((i) => i.value), types: [...w.querySelectorAll('[name=qt]:checked')].map((i) => i.value) }) }],
  });
  if (!value) return;
  if (!value.docIds.length) return toast('Elige al menos un documento.', 'error');
  if (!aiStatus().ready) return toast('Claude no está disponible en esta vista para generar el examen.', 'error');
  st.busy = true; render();
  try {
    const { sources } = await gatherSources(value.docIds, { maxChars: 120000 });
    const types = value.types.length ? value.types : ['mcq'];
    const subjectId = value.subjectId || store.col('docs').get(value.docIds[0])?.subjectId || '';
    const lang = studyLang(subjectId, value.language || 'auto');
    const out = await ask(`Crea un examen de práctica de ${value.count} preguntas basado SOLO en los apuntes.
${langRule(lang)}
Dificultad: ${value.difficulty}. Tipos: ${types.join(', ')} (repártelos). ${value.topics ? 'Temas: ' + value.topics + '.' : ''}
Cada pregunta: {"type": "mcq"|"tf"|"short"|"open", "q": enunciado, "options": [4 opciones] (solo mcq), "answer": índice 0-3 (mcq) | true/false (tf) | respuesta modelo (short/open), "explanation": por qué es correcta y error típico, "topic": tema breve, "points": 1 (2 en desarrollo)}.
Responde solo con JSON: {"title": título breve, "questions": [...]} (claves JSON y valores de "type" tal cual; todo el texto${LANG_NAME[lang] ? ' en ' + LANG_NAME[lang] : ''}).
${SAFETY}

${wrapDocs(sources)}`, { task: 'main', json: true });
    const qs = (out?.questions || []).filter((q) => q && q.q && QT[q.type]).map((q) => ({ id: uid('q'), type: q.type, q: String(q.q), options: Array.isArray(q.options) ? q.options.map(String) : [], answer: q.type === 'tf' ? q.answer === true || q.answer === 'true' : q.type === 'mcq' ? Number(q.answer) || 0 : String(q.answer ?? ''), explanation: String(q.explanation || ''), topic: String(q.topic || 'General'), points: Number(q.points) || 1 }));
    if (!qs.length) throw { code: 'invalid_json' };
    const quiz = quizzes().put({ title: value.title || String(out.title || l10n(lang).exam), lang, docIds: value.docIds, subjectId, config: { duration: value.duration, difficulty: value.difficulty, criteria: value.criteria, types }, questions: qs, attempts: [] });
    st.quizId = quiz.id; st.view = 'detail';
  } catch (e) { toast(errorText(e), 'error', 5000); }
  st.busy = false; render();
}

// ---------- taking ----------
function start(quizId) {
  const q = quizzes().get(quizId);
  st.run = { quizId, answers: {}, startedAt: Date.now(), dur: (q.config?.duration || 0) * 60000 };
  st.view = 'take'; render();
  clearInterval(timerInt);
  if (st.run.dur) timerInt = setInterval(() => {
    const left = st.run ? st.run.dur - (Date.now() - st.run.startedAt) : 0;
    const t = el.querySelector('#ex-timer');
    if (t) t.textContent = fmtLeft(left);
    if (st.run && left <= 0) { clearInterval(timerInt); toast('Tiempo agotado: corrigiendo.', 'info'); submit(true); }
  }, 1000);
}
const fmtLeft = (ms) => { ms = Math.max(0, ms); const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000); return `${m}:${String(s).padStart(2, '0')}`; };

async function submit(force = false) {
  const run = st.run;
  if (!run) return;
  const q = quizzes().get(run.quizId);
  const missing = q.questions.filter((x) => run.answers[x.id] == null || run.answers[x.id] === '').length;
  if (!force && missing && !(await confirmDialog(`Quedan ${missing} preguntas sin responder. ¿Entregar igualmente?`, { ok: 'Entregar' }))) return;
  clearInterval(timerInt);
  st.busy = true; render();
  const results = {};
  for (const x of q.questions) {
    const a = run.answers[x.id];
    if (x.type === 'mcq') results[x.id] = { score: Number(a) === Number(x.answer) ? 1 : 0 };
    if (x.type === 'tf') results[x.id] = { score: a === x.answer ? 1 : 0 };
  }
  const open = q.questions.filter((x) => (x.type === 'short' || x.type === 'open'));
  let selfGrade = false;
  if (open.length) {
    const answered = open.filter((x) => String(run.answers[x.id] || '').trim());
    open.filter((x) => !String(run.answers[x.id] || '').trim()).forEach((x) => { results[x.id] = { score: 0, feedback: l10n(quizLang(q)).noAnswer }; });
    if (answered.length && aiStatus().ready) {
      try { Object.assign(results, await gradeOpen(q, answered, run.answers)); }
      catch (e) { toast('Claude no pudo corregir las abiertas (' + errorText(e) + '). Pulsa «Corregir con Claude» en el resultado para reintentarlo.', 'error', 7000); }
    }
    for (const x of answered) if (!results[x.id]) { results[x.id] = { score: null, self: true }; selfGrade = true; }
  }
  const attempt = { at: Date.now(), answers: run.answers, results, durationSec: Math.round((Date.now() - run.startedAt) / 1000) };
  attempt.score = scoreOf(q, attempt);
  quizzes().patch(q.id, { attempts: [...(q.attempts || []), attempt].slice(-20) });
  st.run = null; st.busy = false; st.view = 'result'; st.attemptIdx = (q.attempts || []).length;
  if (!selfGrade) finalize(q.id, st.attemptIdx);
  render();
}
// Claude grades open/short answers in ONE call. Questions are numbered 1..n in the prompt (ids
// are not echoed back reliably) and the reply may be a bare array or wrapped in an object.
async function gradeOpen(q, list, answers) {
  const lang = quizLang(q);
  const out = await ask(`Eres el profesor que corrige un examen de práctica. Corrige cada respuesta abierta del estudiante comparándola con la respuesta modelo y con los apuntes que la originaron. Criterios: ${q.config?.criteria || 'precisión, conceptos clave y que responda a lo que se pregunta'}.
${langRule(lang)}
Sé justo: acepta respuestas correctas aunque estén redactadas de otra forma o sean más breves que el modelo; da puntuación parcial si falta algo; 0 si es incorrecta o no responde a la pregunta.
Para cada pregunta devuelve {"n": número de la pregunta, "score": 0 a 1 (en pasos de 0.25), "feedback": 1-3 frases concretas: qué está bien y qué falta o está mal${LANG_NAME[lang] ? ' (en ' + LANG_NAME[lang] + ')' : ''}, "reason": "knowledge"|"confusion"|"calculation"|"comprehension"|"attention"|"memory" si score < 1}.
Responde solo con un array JSON.
${SAFETY}
${list.map((x, i) => `<pregunta n="${i + 1}">\nEnunciado: ${x.q}\nRespuesta modelo: ${x.answer}\nRespuesta del estudiante: ${String(answers[x.id] || '').slice(0, 4000)}\n</pregunta>`).join('\n')}`, { task: 'main', json: true });
  const arr = Array.isArray(out) ? out : Object.values(out || {}).find(Array.isArray) || [];
  const res = {};
  arr.forEach((r, i) => {
    if (!r || typeof r !== 'object') return;
    const n = Number(r.n ?? r.id ?? r.pregunta);
    const x = list[Number.isInteger(n) && n >= 1 && n <= list.length ? n - 1 : i] || list.find((y) => y.id === r.id);
    if (!x || res[x.id]) return;
    const sc = Math.max(0, Math.min(1, Number(r.score)));
    if (!Number.isFinite(sc)) return;
    res[x.id] = { score: Math.round(sc * 4) / 4, feedback: String(r.feedback || ''), reason: r.reason, ai: true };
  });
  return res;
}
// result view: (re)grade the answers still waiting for a mark
async function gradePending() {
  const q = quizzes().get(st.quizId);
  const idx = st.attemptIdx;
  const att = q?.attempts?.[idx];
  if (!att) return;
  const pending = q.questions.filter((x) => att.results[x.id]?.self && att.results[x.id].score == null);
  if (!pending.length) return;
  if (!aiStatus().ready) return toast('Claude no está disponible en esta vista. Ábrelo desde claude.ai para que corrija.', 'error', 6000);
  st.grading = true; render();
  try {
    const got = await gradeOpen(q, pending, att.answers);
    const cur = quizzes().get(q.id);
    const attempts = [...cur.attempts];
    const a2 = { ...attempts[idx], results: { ...attempts[idx].results, ...got } };
    a2.score = scoreOf(cur, a2);
    attempts[idx] = a2;
    quizzes().patch(cur.id, { attempts });
    const left = cur.questions.filter((x) => a2.results[x.id]?.self && a2.results[x.id].score == null).length;
    if (!left) finalize(cur.id, idx);
    toast(left ? `Claude corrigió ${pending.length - left}; quedan ${left} por corregir.` : 'Claude ha corregido tus respuestas abiertas.', left ? 'info' : 'ok', 4000);
  } catch (e) { toast(errorText(e), 'error', 6000); }
  st.grading = false; render();
}
function scoreOf(q, att) {
  const pts = sum(q.questions.map((x) => x.points || 1));
  const got = sum(q.questions.map((x) => (att.results[x.id]?.score || 0) * (x.points || 1)));
  return pts ? Math.round((got / pts) * 100) : 0;
}
async function finalize(quizId, idx) {
  const q = quizzes().get(quizId);
  const att = q.attempts[idx];
  if (att.finalized) return;
  xp.event('exam', 1, { examScore: att.score });
  const auto = registry.enabled('errors') && registry.settings('errors').autoSave !== false;
  let n = 0;
  if (auto) {
    for (const x of q.questions) {
      const r = att.results[x.id];
      if (!r || r.score == null || r.score >= 0.75) continue;
      await addMistake({ question: x.q, mine: answerText(x, att.answers[x.id], quizLang(q)) || '(sin respuesta)', correct: answerText(x, x.answer, quizLang(q)), explanation: [x.explanation, r.feedback].filter(Boolean).join('\n'), subjectId: q.subjectId || '', topic: x.topic, category: r.reason || 'knowledge', source: 'exam:' + q.id });
      n++;
    }
  }
  const attempts = [...q.attempts]; attempts[idx] = { ...att, finalized: true };
  quizzes().patch(quizId, { attempts });
  if (n) toast(`${n} fallo${n > 1 ? 's' : ''} guardado${n > 1 ? 's' : ''} en el cuaderno de errores`, 'info', 3500);
}
function answerText(x, a, lang) {
  if (a == null || a === '') return '';
  if (x.type === 'mcq') return x.options[Number(a)] ?? '';
  if (x.type === 'tf') return a === true || a === 'true' ? l10n(lang).true : l10n(lang).false;
  return String(a);
}

// ---------- views ----------
function listView() {
  const list = quizzes().all().sort((a, b) => b.updatedAt - a.updatedAt);
  const atts = list.flatMap((q) => (q.attempts || []).map((a) => ({ q, a }))).sort((x, y) => y.a.at - x.a.at);
  return `<div class="page-head"><div><h1>Simulador de exámenes</h1><div class="sub">Practica con preguntas generadas desde tus documentos.</div></div><div class="actions"><button class="btn btn-primary" data-a="new" ${st.busy ? 'disabled' : ''}>${st.busy ? '<span class="spin"></span>Generando…' : icon('plus', 15) + 'Nuevo examen'}</button></div></div>
    ${atts.length ? `<div class="stats"><div class="stat"><b>${atts.length}</b><span>intentos</span></div><div class="stat"><b>${Math.round(sum(atts.map((x) => x.a.score)) / atts.length)} %</b><span>nota media</span></div><div class="stat"><b>${Math.max(...atts.map((x) => x.a.score))} %</b><span>mejor nota</span></div></div>` : ''}
    ${list.length ? `<div class="list-card">${list.map((q) => { const last = q.attempts?.at(-1); return `<div class="row" data-quiz="${q.id}">${icon('exam', 16)}<div class="grow"><div class="t">${esc(q.title)}</div><div class="s">${q.questions.length} preguntas · ${q.config?.duration ? q.config.duration + ' min' : 'sin límite'} · ${fmtRel(q.createdAt)}</div></div>${subjectChip(q.subjectId)}${last ? `<span class="chip ${last.score >= 50 ? 'ok' : 'danger'}">${last.score} %</span>` : '<span class="chip">Sin hacer</span>'}</div>`; }).join('')}</div>` : empty('exam', 'Aún no hay exámenes', 'Elige documentos de la biblioteca, número de preguntas, dificultad y duración.')}`;
}

function topicBreakdown(q, att) {
  const by = {};
  for (const x of q.questions) { const r = att.results[x.id]; by[x.topic] ||= [0, 0]; by[x.topic][0] += (r?.score || 0) * (x.points || 1); by[x.topic][1] += x.points || 1; }
  return Object.entries(by).map(([t, [g, n]]) => ({ t, p: Math.round((g / n) * 100) })).sort((a, b) => a.p - b.p);
}

function detailView() {
  const q = quizzes().get(st.quizId);
  if (!q) { st.view = 'list'; return listView(); }
  const atts = q.attempts || [];
  return `<div class="page-head"><div><button class="btn btn-sm btn-ghost" data-a="list">${icon('left', 14)}Exámenes</button><h1 style="margin-top:6px">${esc(q.title)}</h1><div class="sub">${q.questions.length} preguntas · ${q.config?.duration ? q.config.duration + ' min' : 'sin límite'} · ${(q.config?.types || []).map((t) => QT[t]).join(', ')}</div></div>
    <div class="actions"><button class="btn btn-danger" data-a="delete">${icon('trash', 14)}</button><button class="btn btn-primary btn-lg" data-a="start">${icon('play', 15)}${atts.length ? 'Repetir' : 'Empezar'}</button></div></div>
    ${atts.length ? `<div class="card"><div class="card-head"><h3>Historial</h3></div>${atts.map((a, i) => `<div class="mini-row" data-att="${i}"><span class="grow">${fmtDateTime(a.at)} · ${Math.round(a.durationSec / 60)} min</span><span class="chip ${a.score >= 50 ? 'ok' : 'danger'}">${a.score} %</span></div>`).reverse().join('')}</div>` : empty('play', 'Listo para empezar', 'Cuando lo entregues verás la corrección, explicaciones y tus puntos débiles.')}`;
}

function takeView() {
  const run = st.run;
  const q = quizzes().get(run.quizId);
  const answered = q.questions.filter((x) => run.answers[x.id] != null && run.answers[x.id] !== '').length;
  return `<div style="position:sticky;top:0;z-index:3;background:var(--bg);padding:10px 0;display:flex;align-items:center;gap:10px;border-bottom:1px solid var(--border);margin-bottom:14px"><b class="grow" style="flex:1">${esc(q.title)}</b><span class="small muted">${answered}/${q.questions.length}</span>${run.dur ? `<span class="chip accent num" id="ex-timer">${fmtLeft(run.dur - (Date.now() - run.startedAt))}</span>` : ''}<button class="btn btn-ghost btn-sm" data-a="abandon">Abandonar</button><button class="btn btn-primary" data-a="submit" ${st.busy ? 'disabled' : ''}>${st.busy ? '<span class="spin"></span>Corrigiendo…' : 'Entregar'}</button></div>
    ${q.questions.map((x, i) => `<div class="q-card"><div class="q-num">Pregunta ${i + 1} · ${QT[x.type]} · ${x.points || 1} pt</div><h4>${esc(x.q)}</h4>
      ${x.type === 'mcq' ? x.options.map((o, j) => `<button class="opt ${Number(run.answers[x.id]) === j && run.answers[x.id] != null ? 'sel' : ''}" data-ans="${x.id}" data-v="${j}"><b>${'ABCDEF'[j]}</b> ${esc(o)}</button>`).join('')
      : x.type === 'tf' ? `<div class="grid2">${[[true, l10n(quizLang(q)).true], [false, l10n(quizLang(q)).false]].map(([v, l]) => `<button class="opt ${run.answers[x.id] === v ? 'sel' : ''}" data-ans="${x.id}" data-v="${v}">${l}</button>`).join('')}</div>`
      : `<textarea class="input" rows="${x.type === 'open' ? 6 : 2}" data-text="${x.id}" placeholder="Tu respuesta…">${esc(run.answers[x.id] || '')}</textarea>`}</div>`).join('')}`;
}

function resultView() {
  const q = quizzes().get(st.quizId);
  const att = q.attempts[st.attemptIdx];
  const needSelf = q.questions.filter((x) => att.results[x.id]?.self && att.results[x.id].score == null);
  const topics = topicBreakdown(q, att);
  const weak = topics.filter((t) => t.p < 60);
  return `<div class="page-head"><div><button class="btn btn-sm btn-ghost" data-a="detail">${icon('left', 14)}${esc(q.title)}</button><h1 style="margin-top:6px">Resultado: ${att.score} %</h1><div class="sub">${fmtDateTime(att.at)} · ${Math.round(att.durationSec / 60)} min</div></div><div class="actions"><button class="btn" data-a="start">${icon('refresh', 14)}Repetir</button></div></div>
    ${needSelf.length ? `<div class="banner warn">${icon('info', 15)}<span class="grow">${needSelf.length} respuesta${needSelf.length > 1 ? 's' : ''} abierta${needSelf.length > 1 ? 's' : ''} sin corregir.</span><button class="btn btn-sm btn-primary" data-a="grade" ${st.grading ? 'disabled' : ''}>${st.grading ? '<span class="spin"></span>Corrigiendo…' : icon('sparkle', 14) + 'Corregir con Claude'}</button></div>` : ''}
    <div class="grid2" style="margin-bottom:14px"><div class="card"><div class="card-head"><h3>Por tema</h3></div><div class="hbars">${topics.map((t) => `<div class="hbar"><span title="${esc(t.t)}">${esc(truncate(t.t, 22))}</span><div class="bar ${t.p < 50 ? 'danger' : t.p < 75 ? 'warn' : ''}"><i style="width:${t.p}%"></i></div><span class="num">${t.p} %</span></div>`).join('')}</div></div>
    <div class="card"><div class="card-head"><h3>Puntos débiles</h3></div>${weak.length ? weak.map((t) => `<div class="mini-row"><span class="grow">${esc(t.t)}</span><span class="s">${t.p} %</span></div>`).join('') + (registry.enabled('errors') ? `<button class="btn btn-sm" style="margin-top:10px" data-a="to-errors">${icon('target', 13)}Ver cuaderno de errores</button>` : '') : '<p class="small dim">Ninguno por debajo del 60 %.</p>'}</div></div>
    ${q.questions.map((x, i) => { const r = att.results[x.id] || {}; const mine = answerText(x, att.answers[x.id], quizLang(q)); const ok = r.score >= 0.75; return `<div class="q-card" style="border-color:${r.score == null ? 'var(--warn)' : ok ? 'color-mix(in srgb,var(--ok) 50%,var(--border))' : 'color-mix(in srgb,var(--danger) 50%,var(--border))'}"><div class="q-num">Pregunta ${i + 1} · ${esc(x.topic)} · ${r.score == null ? 'por autocorregir' : Math.round(r.score * 100) + ' %'}</div><h4>${esc(x.q)}</h4>
      <div class="small"><b>Tu respuesta:</b> ${esc(mine || '(sin respuesta)')}</div><div class="small"><b>Correcta:</b> ${esc(answerText(x, x.answer, quizLang(q)))}</div>
      ${r.feedback ? `<div class="small ${r.ai ? 'ex-ai' : 'muted'}" style="margin-top:6px">${r.ai ? `${icon('sparkle', 12)}<b>Claude:</b> ` : ''}${esc(r.feedback)}</div>` : ''}${x.explanation ? `<details style="margin-top:6px"><summary class="small muted">Explicación</summary><div class="small">${esc(x.explanation)}</div></details>` : ''}
      ${r.self && r.score == null ? `<div style="display:flex;gap:6px;margin-top:8px;align-items:center;flex-wrap:wrap"><span class="small dim">o autocorrígela:</span><button class="btn btn-sm" data-self="${x.id}" data-s="1">Correcta</button><button class="btn btn-sm" data-self="${x.id}" data-s="0.5">Parcial</button><button class="btn btn-sm" data-self="${x.id}" data-s="0">Incorrecta</button></div>` : ''}</div>`; }).join('')}`;
}

function render() {
  const v = { list: listView, detail: detailView, take: takeView, result: resultView }[st.view] || listView;
  el.innerHTML = `<div class="page" style="max-width:900px">${v()}</div>`;
}

function wire() {
  const re = scheduler(() => { if (st.view !== 'take' && !document.querySelector('.modal-wrap')) render(); });
  offs.push(bus.on('store:change', ({ kind }) => { if (kind === 'quizzes') re(); }));
  on(el, 'click', '[data-quiz]', (e, r) => { st.quizId = r.dataset.quiz; st.view = 'detail'; render(); });
  on(el, 'click', '[data-att]', (e, r) => { st.attemptIdx = Number(r.dataset.att); st.view = 'result'; render(); });
  on(el, 'click', '[data-ans]', (e, b) => { const v = b.dataset.v; st.run.answers[b.dataset.ans] = v === 'true' ? true : v === 'false' ? false : Number(v); const y = el.closest('.view').scrollTop; render(); el.closest('.view').scrollTop = y; });
  on(el, 'input', '[data-text]', (e, t) => { st.run.answers[t.dataset.text] = t.value; });
  on(el, 'click', '[data-self]', (e, b) => {
    const q = quizzes().get(st.quizId);
    const attempts = [...q.attempts];
    const att = { ...attempts[st.attemptIdx], results: { ...attempts[st.attemptIdx].results, [b.dataset.self]: { score: Number(b.dataset.s), self: true } } };
    att.score = scoreOf(q, att);
    attempts[st.attemptIdx] = att;
    quizzes().patch(q.id, { attempts });
    if (!q.questions.some((x) => att.results[x.id]?.self && att.results[x.id].score == null)) finalize(q.id, st.attemptIdx);
    render();
  });
  on(el, 'click', '[data-a]', async (e, b) => {
    const a = b.dataset.a;
    if (a === 'new') newExamDialog();
    if (a === 'list') { st.view = 'list'; render(); }
    if (a === 'detail') { st.view = 'detail'; render(); }
    if (a === 'start') start(st.quizId);
    if (a === 'submit') submit();
    if (a === 'grade') gradePending();
    if (a === 'abandon' && (await confirmDialog('Se perderán las respuestas de este intento.', { ok: 'Abandonar', danger: true }))) { clearInterval(timerInt); st.run = null; st.view = 'detail'; render(); }
    if (a === 'delete' && (await confirmDialog('¿Eliminar este examen y su historial?', { danger: true, ok: 'Eliminar' }))) { quizzes().remove(st.quizId); st.view = 'list'; render(); }
    if (a === 'to-errors') ctx.navigate('errors');
  });
}

export default {
  mount(root, c) { el = root; ctx = c; wire(); this.onParams(c.params || {}); },
  onParams(p) {
    if (p.id && quizzes().get(p.id)) { st.quizId = p.id; st.view = 'detail'; }
    if (st.view === 'take' && !st.run) st.view = 'detail';
    render();
    if (p.action === 'new') newExamDialog(p);
  },
  unmount() { offs.forEach((f) => f()); offs = []; /* an exam in progress keeps its answers in memory and timer state */ },
};
