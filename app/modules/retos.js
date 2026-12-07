// "Retos de repaso": study mini-games generated from one or more PDFs/documents.
// ONE Claude call builds a set of varied rounds (emparejar, ordenar, clasificar,
// completar, intruso); playing, timing and grading are local (retos-engine.js).
// Failed rounds go to the mistakes notebook like the exam simulator.
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { on, toast, modal, confirmDialog, empty, fieldHtml, readFields } from '../core/ui.js';
import { esc, fmtRel, sum } from '../core/util.js';
import { ask, errorText, SAFETY, wrapDocs, status as aiStatus } from '../core/ai.js';
import { subjectChip, subjectPairs } from '../core/subjects.js';
import { addFiles, ACCEPT } from '../core/docs.js';
import { studyLang, langRule, LANG_NAME, LANG_CHOICES } from '../core/studylang.js';
import { addMistake } from '../core/mistakes.js';
import { gatherSources } from './sum-engine.js';
import * as xp from '../core/xp.js';
import { TYPES, TYPE_IDS, normalizeSet, layoutFor, emptyAnswer, isComplete, scoreRound, roundPoints, solutionText, answerText, clozeParts } from './retos-engine.js';

const sets = () => store.col('challenges');
let el, ctx, offs = [], tick = null;
const st = { view: 'list', busy: false, status: '', run: null, result: null };
const DIFF = [['facil', 'Fácil'], ['media', 'Media'], ['dificil', 'Difícil']];
const MODES = [['calma', 'Tranquilo (sin tiempo)'], ['reloj', 'Contrarreloj (60 s por reto, puntos extra por rapidez)']];
const LIMIT = 60;

// ---------- create ----------
async function newDialog(pre = {}) {
  await store.load('docs');
  const docs = store.col('docs').all().filter((d) => !d.deletedAt && d.status !== 'error').sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
  const sel = new Set(pre.docIds || []);
  const { value } = await modal({
    title: 'Nuevo reto de repaso', wide: true,
    body: `<div class="lbl">Tus apuntes</div>
      ${docs.length ? `<div class="rows list-card" style="max-height:190px;overflow:auto;margin-bottom:10px">${docs.map((d) => `<label class="row"><input type="checkbox" name="doc" value="${d.id}" ${sel.has(d.id) ? 'checked' : ''}><span class="grow t">${esc(d.name)}</span>${subjectChip(d.subjectId)}</label>`).join('')}</div>` : ''}
      <label class="rx-upload">${icon('upload', 16)}<span><b>Subir PDF</b> (uno o varios; también Word, fotos o texto)<br><small class="dim" id="rx-files-n">Se guardan en la Biblioteca.</small></span><input type="file" id="rx-files" multiple accept="${ACCEPT}"></label>
      <div class="form-grid" style="margin-top:12px">
        ${fieldHtml({ id: 'count', label: 'Número de retos', type: 'number', value: 8, min: 3, max: 15 })}
        ${fieldHtml({ id: 'difficulty', label: 'Dificultad', type: 'select', value: 'media', options: DIFF })}
        ${fieldHtml({ id: 'mode', label: 'Modo', type: 'select', value: 'calma', options: MODES })}
        ${fieldHtml({ id: 'subjectId', label: 'Asignatura', type: 'select', value: pre.subjectId || '', options: subjectPairs() })}
        ${fieldHtml({ id: 'topics', label: 'Centrarse en (opcional)', value: '', placeholder: 'p. ej. tema 3, protocolos…' })}
        ${fieldHtml({ id: 'language', label: 'Idioma', type: 'select', value: 'auto', options: LANG_CHOICES })}
      </div>
      <div class="lbl">Tipos de reto</div><div class="rx-types">${TYPE_IDS.map((k) => `<label class="check-row" title="${esc(TYPES[k].hint)}"><input type="checkbox" name="rtype" value="${k}" checked> ${icon(TYPES[k].icon, 14)} ${TYPES[k].label}</label>`).join('')}</div>`,
    onMount: (w) => w.querySelector('#rx-files').addEventListener('change', (e) => { const n = e.target.files.length; w.querySelector('#rx-files-n').textContent = n ? `${n} archivo${n > 1 ? 's' : ''} elegido${n > 1 ? 's' : ''}` : 'Se guardan en la Biblioteca.'; }),
    actions: [{ label: 'Cancelar', value: null }, {
      label: 'Generar y jugar', kind: 'primary',
      validate: (w) => { if (!w.querySelector('[name=doc]:checked') && !w.querySelector('#rx-files').files.length) { toast('Elige apuntes o sube un PDF.', 'error'); return false; } if (!w.querySelector('[name=rtype]:checked')) { toast('Elige al menos un tipo de reto.', 'error'); return false; } return true; },
      value: (w) => ({ ...readFields(w, [{ id: 'count', type: 'number' }, { id: 'difficulty' }, { id: 'mode' }, { id: 'subjectId' }, { id: 'topics' }, { id: 'language' }]), docIds: [...w.querySelectorAll('[name=doc]:checked')].map((i) => i.value), files: [...w.querySelector('#rx-files').files], types: [...w.querySelectorAll('[name=rtype]:checked')].map((i) => i.value) }),
    }],
  });
  if (value) generate(value);
}

const setStatus = (t) => { st.status = t; const s = el?.querySelector('#rx-status'); if (s) s.textContent = t; };
async function generate(v) {
  if (!aiStatus().ready) return toast('Claude no está disponible en esta vista para generar el reto.', 'error');
  st.busy = true; st.status = 'Preparando…'; render();
  try {
    const docIds = [...v.docIds];
    if (v.files.length) {
      const res = await addFiles(v.files, { subjectId: v.subjectId || null, onStatus: setStatus });
      res.filter((r) => r.error).forEach((r) => toast(r.error, 'error', 5000));
      for (const r of res) if (r.doc && !docIds.includes(r.doc.id)) docIds.push(r.doc.id);
    }
    if (!docIds.length) throw { code: 'no_docs', message: 'No se pudo leer ningún archivo.' };
    const { sources, warnings } = await gatherSources(docIds, { maxChars: 110000, onStatus: setStatus });
    warnings.forEach((w) => toast(w, 'info', 5000));
    if (!sources.length) throw { code: 'no_docs', message: 'Los apuntes no tienen texto utilizable.' };
    const subjectId = v.subjectId || store.col('docs').get(docIds[0])?.subjectId || '';
    const lang = studyLang(subjectId, v.language || 'auto');
    const n = Math.max(3, Math.min(15, Number(v.count) || 8));
    setStatus(`Claude está creando ${n} retos…`);
    const out = await ask(`Crea un set de ${n} RETOS DE REPASO (minijuegos) basados SOLO en los apuntes. Deben obligar a pensar en relaciones, procesos, clasificaciones y diferencias entre conceptos (no a copiar frases).
${langRule(lang)}
Tipos permitidos: ${v.types.join(', ')}. Repártelos y varíalos; no repitas el mismo tipo seguido. Dificultad: ${v.difficulty}.${v.topics ? ` Céntrate en: ${v.topics}.` : ''} Cubre los temas más importantes de todos los documentos.
Formato de cada reto según su tipo:
- {"type":"match","prompt":"instrucción","pairs":[{"a":"concepto","b":"su pareja (definición, función, ejemplo o dato)"}]} → 4-6 parejas; que las "b" no se delaten por longitud ni forma.
- {"type":"order","prompt":"instrucción","items":["paso 1","paso 2","..."]} → 4-7 elementos EN EL ORDEN CORRECTO (fases, pasos, capas, cronología, de menor a mayor…).
- {"type":"classify","prompt":"instrucción","groups":[{"name":"categoría","items":["elemento"]}]} → 2-3 grupos, 6-9 elementos en total, sin elementos ambiguos.
- {"type":"cloze","prompt":"instrucción","text":"párrafo de 2-4 frases con 3-5 huecos marcados así: [[respuesta]]","distractors":["2-3 palabras plausibles pero incorrectas"]} → cada respuesta 1-3 palabras.
- {"type":"odd","prompt":"instrucción","items":["4-5 elementos"],"odd":índice del intruso (0..n-1),"why":"por qué no encaja"} → que el intruso sea discutible solo si no te sabes el tema.
Cada reto lleva además "topic" (tema breve) y "explanation" (1-2 frases que expliquen la solución y el concepto).
Responde solo con JSON: {"title": título breve del set, "rounds":[...]} (claves y valores de "type" tal cual${LANG_NAME[lang] ? '; todo el texto en ' + LANG_NAME[lang] : ''}).
${SAFETY}

${wrapDocs(sources)}`, { task: 'main', json: true });
    const set = normalizeSet(out, v.types);
    if (set.rounds.length < 2) throw { code: 'invalid_json' };
    const saved = sets().put({ title: set.title || 'Reto de repaso', docIds, subjectId, lang, config: { difficulty: v.difficulty, mode: v.mode, types: v.types, topics: v.topics || '' }, rounds: set.rounds, attempts: [] });
    st.busy = false;
    if (set.rounds.length < n) toast(`Se han generado ${set.rounds.length} retos válidos de ${n}.`, 'info', 4000);
    play(saved.id);
  } catch (e) {
    st.busy = false; render();
    toast(e?.code === 'no_docs' ? e.message : errorText(e), 'error', 6000);
  }
}

// ---------- play ----------
function play(id) {
  const s = sets().get(id);
  if (!s) return;
  const layouts = s.rounds.map((r) => layoutFor(r));
  st.run = { id, i: 0, layouts, answers: s.rounds.map((r, k) => emptyAnswer(r, layouts[k])), checked: s.rounds.map(() => null), sel: null, streak: 0, best: 0, points: 0, startedAt: Date.now(), roundAt: Date.now(), limit: s.config?.mode === 'reloj' ? LIMIT : 0 };
  st.view = 'play'; st.result = null;
  startTick(); render();
}
function startTick() {
  clearInterval(tick); tick = null;
  if (!st.run?.limit) return;
  tick = setInterval(() => {
    const run = st.run;
    if (!run || st.view !== 'play') { clearInterval(tick); tick = null; return; }
    if (run.checked[run.i]) return;
    const left = run.limit - Math.floor((Date.now() - run.roundAt) / 1000);
    const t = el?.querySelector('#rx-timer');
    if (t) { t.textContent = `${Math.max(0, left)} s`; t.classList.toggle('danger', left <= 10); }
    if (left <= 0) { toast('¡Tiempo!', 'info', 1500); check(true); }
  }, 250);
}
function check(timeout = false) {
  const run = st.run, s = sets().get(run.id), r = s.rounds[run.i];
  if (run.checked[run.i] || (!timeout && !isComplete(r, run.answers[run.i], run.layouts[run.i]))) return;
  const res = scoreRound(r, run.answers[run.i], run.layouts[run.i]);
  const left = run.limit ? run.limit - (Date.now() - run.roundAt) / 1000 : 0;
  res.points = roundPoints(res.score, left, run.limit);
  run.checked[run.i] = res;
  run.points += res.points;
  run.streak = res.score === 1 ? run.streak + 1 : 0; run.best = Math.max(run.best, run.streak);
  render();
}
function next() {
  const run = st.run, s = sets().get(run.id);
  if (run.i < s.rounds.length - 1) { run.i++; run.sel = null; run.roundAt = Date.now(); render(); return; }
  finish();
}
async function finish() {
  const run = st.run, s = sets().get(run.id);
  clearInterval(tick); tick = null;
  const results = run.checked.map((c) => c || { score: 0, points: 0, marks: [] });
  const score = Math.round((sum(results.map((x) => x.score)) / results.length) * 100);
  const attempt = { at: Date.now(), score, points: run.points, bestStreak: run.best, durationSec: Math.round((Date.now() - run.startedAt) / 1000), results: results.map((x) => ({ score: x.score, points: x.points })) };
  sets().patch(s.id, { attempts: [...(s.attempts || []), attempt].slice(-20) });
  st.result = { id: s.id, attempt, answers: run.answers, layouts: run.layouts };
  st.view = 'result'; st.run = null;
  xp.event('challenge', 1);
  render();
  if (registry.enabled('errors') && registry.settings('errors').autoSave !== false) {
    let n = 0;
    for (const [k, r] of s.rounds.entries()) {
      if (results[k].score >= 0.75) continue;
      await addMistake({ question: `${r.prompt}`, mine: answerText(r, st.result.answers[k], st.result.layouts[k]), correct: solutionText(r), explanation: r.explanation, subjectId: s.subjectId || '', topic: r.topic, category: 'knowledge', source: 'retos:' + s.id });
      n++;
    }
    if (n) toast(`${n} reto${n > 1 ? 's' : ''} fallado${n > 1 ? 's' : ''} guardado${n > 1 ? 's' : ''} en el cuaderno de errores`, 'info', 3500);
  }
}

// ---------- views ----------
function listView() {
  const list = sets().all().sort((a, b) => (b.attempts?.at(-1)?.at || b.createdAt) - (a.attempts?.at(-1)?.at || a.createdAt));
  const atts = list.flatMap((s) => s.attempts || []);
  return `<div class="page-head"><div><h1>Retos de repaso</h1><div class="sub">Minijuegos creados con Claude desde tus PDF: emparejar, ordenar, clasificar, completar y encontrar el intruso.</div></div><div class="actions"><button class="btn btn-primary" data-a="new" ${st.busy ? 'disabled' : ''}>${icon('plus', 15)}Nuevo reto</button></div></div>
    ${st.busy ? `<div class="banner">${'<span class="spin"></span>'}<span id="rx-status">${esc(st.status)}</span></div>` : ''}
    ${atts.length ? `<div class="stats"><div class="stat"><b>${atts.length}</b><span>partidas</span></div><div class="stat"><b>${Math.round(sum(atts.map((a) => a.score)) / atts.length)} %</b><span>aciertos de media</span></div><div class="stat"><b>${Math.max(...atts.map((a) => a.points || 0))}</b><span>mejor puntuación</span></div><div class="stat"><b>${Math.max(...atts.map((a) => a.bestStreak || 0))}</b><span>mejor racha</span></div></div>` : ''}
    ${list.length ? `<div class="list-card">${list.map((s) => { const last = s.attempts?.at(-1); const best = s.attempts?.length ? Math.max(...s.attempts.map((a) => a.score)) : null; return `<div class="row" data-play="${s.id}" role="button" tabindex="0">${icon('zap', 16)}<div class="grow"><div class="t">${esc(s.title)}</div><div class="s">${s.rounds.length} retos · ${[...new Set(s.rounds.map((r) => TYPES[r.type].label))].join(', ')}${s.config?.mode === 'reloj' ? ' · contrarreloj' : ''} · ${last ? 'jugado ' + fmtRel(last.at) : 'creado ' + fmtRel(s.createdAt)}</div></div>${subjectChip(s.subjectId)}${best != null ? `<span class="chip ${best >= 75 ? 'ok' : best >= 50 ? '' : 'danger'}" title="Mejor resultado">${best} %</span>` : '<span class="chip accent">Nuevo</span>'}<button class="icon-btn" data-del="${s.id}" title="Eliminar" aria-label="Eliminar">${icon('trash', 14)}</button></div>`; }).join('')}</div>`
      : st.busy ? '' : empty('zap', 'Aún no tienes retos', 'Sube uno o varios PDF (o elige apuntes de la Biblioteca), escoge cuántos retos y la dificultad, y Claude prepara una partida de minijuegos para repasar.', `<button class="btn btn-primary" data-a="new">${icon('plus', 14)}Crear el primero</button>`)}`;
}

const cls = (ok) => (ok == null ? '' : ok ? 'right' : 'wrong');
// the match row that receives the next definition: the picked one, else the first without a pair
function activeRow(r, ans, sel) {
  if (sel != null && sel < r.pairs.length) return sel;
  const k = r.pairs.findIndex((_, i) => ans.map[i] == null);
  return k < 0 ? null : k;
}
let justKey = null; // classify button clicked last: only that one plays the selection animation
function roundBody(r, ans, lay, chk, sel) {
  const m = chk?.marks;
  if (r.type === 'match') {
    // one row per concept with a slot; unassigned definitions wait in a pool below (3.5.1)
    const used = new Set(Object.values(ans.map));
    const act = chk ? null : activeRow(r, ans, sel);
    const pool = lay.right.filter((pi) => !used.has(pi));
    const rows = r.pairs.map((p, i) => {
      const pi = ans.map[i], full = pi != null;
      const slot = chk
        ? `<div class="rx-slot full"><div>${full ? esc(r.pairs[pi].b) : '<span class="dim">Sin respuesta</span>'}</div>${m[i] ? '' : `<div class="rx-fix">${icon('check', 12)}${esc(p.b)}</div>`}</div>`
        : `<button class="rx-slot ${full ? 'full' : ''}" data-ms="${i}" title="${full ? 'Quitar y volver a elegir' : 'Elegir la pareja de este concepto'}">${full ? `<span class="rx-st">${esc(r.pairs[pi].b)}</span><span class="rx-x" aria-hidden="true">${icon('x', 12)}</span>` : `<span class="rx-ph">${act === i ? 'Elige abajo su pareja' : 'Sin pareja'}</span>`}</button>`;
      return `<div class="rx-pr ${act === i ? 'act' : ''} ${chk ? cls(m[i]) : full ? 'set' : ''}"><button class="rx-pa" data-ml="${i}" ${chk ? 'disabled' : ''}><b>${i + 1}</b><span>${esc(p.a)}</span></button><span class="rx-link" aria-hidden="true">${icon('right', 14)}</span>${slot}</div>`;
    }).join('');
    const poolHtml = chk ? '' : pool.length
      ? `<div class="rx-pool-h lbl">${act != null ? `Pareja para el <b>${act + 1}</b> · ${esc(r.pairs[act].a)}` : 'Definiciones'}</div><div class="rx-pool">${pool.map((pi) => `<button class="opt rx-def" data-mr="${pi}">${esc(r.pairs[pi].b)}</button>`).join('')}</div>`
      : `<div class="small dim rx-pool-h">${icon('check', 13)} Todas colocadas. Pulsa una para cambiarla o «Comprobar».</div>`;
    return `<div class="rx-pairs">${rows}</div>${poolHtml}`;
  }
  if (r.type === 'order') return `<div class="rx-order">${ans.seq.map((v, k) => `<div class="opt rx-o ${chk ? cls(m[k]) : ''}"><b>${k + 1}</b><span class="grow">${esc(r.items[v])}</span>${chk ? '' : `<button class="icon-btn" data-up="${k}" ${k ? '' : 'disabled'} aria-label="Subir">${icon('up', 14)}</button><button class="icon-btn" data-dn="${k}" ${k < ans.seq.length - 1 ? '' : 'disabled'} aria-label="Bajar">${icon('down', 14)}</button>`}</div>`).join('')}</div>`;
  if (r.type === 'classify') return `<div class="rx-classify">${lay.items.map((it, i) => `<div class="rx-ci ${chk ? cls(m[i]) : ''}"><span class="grow">${esc(it.t)}</span><div class="seg">${r.groups.map((g, gi) => `<button class="${ans.pick[i] === gi ? 'on' : ''} ${justKey === `${i}:${gi}` ? 'just' : ''}" data-cl="${i}:${gi}" ${chk ? 'disabled' : ''}>${esc(g.name)}</button>`).join('')}</div></div>`).join('')}</div>`;
  if (r.type === 'cloze') {
    const used = new Set(Object.values(ans.fill));
    return `<div class="rx-bank">${lay.bank.map((w) => `<span class="chip ${used.has(w) ? 'used' : ''}">${esc(w)}</span>`).join('')}</div><p class="rx-cloze">${clozeParts(r.text).map((p) => (p.blank == null ? esc(p.t) : `<select class="input rx-blank ${chk ? cls(m[p.blank]) : ''}" data-cz="${p.blank}" ${chk ? 'disabled' : ''} aria-label="Hueco ${p.blank + 1}"><option value="">…</option>${lay.bank.map((w) => `<option ${ans.fill[p.blank] === w ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select>`)).join('')}</p>`;
  }
  if (r.type === 'odd') return `<div class="grid2">${lay.items.map((oi) => `<button class="opt ${chk ? (oi === r.odd ? 'right' : oi === ans.pick ? 'wrong' : '') : ans.pick === oi ? 'sel' : ''}" data-odd="${oi}" ${chk ? 'disabled' : ''}>${esc(r.items[oi])}</button>`).join('')}</div>`;
  return '';
}

function playView() {
  const run = st.run, s = sets().get(run.id);
  if (!s) { st.view = 'list'; return listView(); }
  const r = s.rounds[run.i], ans = run.answers[run.i], lay = run.layouts[run.i], chk = run.checked[run.i];
  const T = TYPES[r.type], N = s.rounds.length;
  const complete = isComplete(r, ans, lay);
  const left = run.limit ? Math.max(0, run.limit - Math.floor((Date.now() - run.roundAt) / 1000)) : 0;
  return `<div class="rx-stage"><div class="rx-top"><button class="btn btn-sm btn-ghost" data-a="quit">${icon('left', 14)}Salir</button><div class="bar" style="flex:1"><i style="width:${((run.i + (chk ? 1 : 0)) / N) * 100}%"></i></div><span class="small muted num">${run.i + 1}/${N}</span>${run.streak >= 2 ? `<span class="chip warn" title="Retos seguidos perfectos">${icon('flame', 13)}${run.streak}</span>` : ''}<span class="chip accent num" title="Puntos">${run.points} pts</span>${run.limit && !chk ? `<span class="chip num ${left <= 10 ? 'danger' : ''}" id="rx-timer">${left} s</span>` : ''}</div>
    <div class="q-card rx-card"><div class="q-num">${icon(T.icon, 13)} ${T.label} · ${esc(r.topic)}</div><h4>${esc(r.prompt)}</h4><div class="small dim" style="margin:-4px 0 12px">${T.hint}${r.type === 'match' && !chk ? ' Pulsa una opción de abajo y se coloca en el concepto marcado; pulsa un concepto para elegir otro.' : ''}</div>
      ${roundBody(r, ans, lay, chk, run.sel)}
      ${chk ? `<div class="banner ${chk.score === 1 ? 'ok' : chk.score >= 0.5 ? 'warn' : 'danger'} rx-fb">${icon(chk.score === 1 ? 'check' : 'info', 15)}<span><b>${chk.score === 1 ? '¡Perfecto!' : chk.score >= 0.5 ? 'Casi' : 'A repasar'}</b> · ${Math.round(chk.score * 100)} % · +${chk.points} pts</span></div>
        ${chk.score < 1 ? `<div class="rx-sol"><div class="lbl">Solución</div><pre>${esc(solutionText(r))}</pre></div>` : ''}${r.explanation ? `<div class="prose small rx-exp">${esc(r.explanation)}</div>` : ''}` : ''}
    </div>
    <div class="rx-actions">${chk ? `<button class="btn btn-primary btn-lg" data-a="next">${run.i < N - 1 ? 'Siguiente' : 'Ver resultado'}${icon('right', 15)}</button>` : `<button class="btn btn-primary btn-lg" data-a="check" ${complete ? '' : 'disabled'}>Comprobar</button>`}</div></div>`;
}

function resultView() {
  const R = st.result, s = sets().get(R?.id);
  if (!s) { st.view = 'list'; return listView(); }
  const a = R.attempt;
  const weak = [...new Set(s.rounds.filter((_, k) => a.results[k].score < 0.75).map((r) => r.topic))];
  return `<div class="rx-stage"><div class="page-head"><div><button class="btn btn-sm btn-ghost" data-a="list">${icon('left', 14)}Retos</button><h1 style="margin-top:6px">${esc(s.title)}</h1></div></div>
    <div class="stats"><div class="stat"><b>${a.score} %</b><span>aciertos</span></div><div class="stat"><b>${a.points}</b><span>puntos</span></div><div class="stat"><b>${a.bestStreak}</b><span>mejor racha</span></div><div class="stat"><b>${Math.max(1, Math.round(a.durationSec / 60))} min</b><span>duración</span></div></div>
    ${weak.length ? `<div class="banner warn">${icon('target', 15)}<span>Repasa: ${weak.map(esc).join(', ')}</span></div>` : `<div class="banner ok">${icon('check', 15)}<span>¡Todo bien! Ningún reto por debajo del 75 %.</span></div>`}
    <div class="list-card">${s.rounds.map((r, k) => { const x = a.results[k]; return `<details class="rx-res"><summary class="row"><span class="chip ${x.score === 1 ? 'ok' : x.score >= 0.5 ? '' : 'danger'}" style="width:52px;justify-content:center">${Math.round(x.score * 100)} %</span><div class="grow"><div class="t">${esc(r.prompt)}</div><div class="s">${TYPES[r.type].label} · ${esc(r.topic)}</div></div></summary><div class="rx-res-b"><div class="lbl">Solución</div><pre>${esc(solutionText(r))}</pre>${x.score < 1 ? `<div class="lbl">Tu respuesta</div><pre>${esc(answerText(r, R.answers[k], R.layouts[k]))}</pre>` : ''}${r.explanation ? `<p class="small muted">${esc(r.explanation)}</p>` : ''}</div></details>`; }).join('')}</div>
    <div class="rx-actions"><button class="btn" data-a="list">Volver</button><button class="btn btn-primary btn-lg" data-a="again">${icon('refresh', 15)}Jugar otra vez</button></div></div>`;
}

function render() {
  if (!el) return;
  const scroll = el.querySelector('.page')?.scrollTop;
  el.innerHTML = `<div class="page">${st.view === 'play' && st.run ? playView() : st.view === 'result' ? resultView() : listView()}</div>`;
  if (st.view === 'play' && scroll) el.querySelector('.page').scrollTop = scroll;
  justKey = null;
}

// ---------- interaction ----------
function wire() {
  const cur = () => { const run = st.run; const s = run && sets().get(run.id); return s ? { run, r: s.rounds[run.i], ans: run.answers[run.i], done: !!run.checked[run.i] } : null; };
  on(el, 'click', '[data-ml]', (e, b) => { const c = cur(); if (!c || c.done) return; c.run.sel = +b.dataset.ml; render(); });
  on(el, 'click', '[data-ms]', (e, b) => {
    const c = cur(); if (!c || c.done) return;
    const i = +b.dataset.ms;
    delete c.ans.map[i]; // a filled slot goes back to the pool; an empty one just becomes the target
    c.run.sel = i; render();
  });
  on(el, 'click', '[data-mr]', (e, b) => {
    const c = cur(); if (!c || c.done) return;
    const pi = +b.dataset.mr, i = activeRow(c.r, c.ans, c.run.sel);
    if (i == null) return;
    for (const k of Object.keys(c.ans.map)) if (c.ans.map[k] === pi) delete c.ans.map[k];
    c.ans.map[i] = pi;
    const n = c.r.pairs.length, nxt = [...Array(n).keys()].map((k) => (i + 1 + k) % n).find((k) => c.ans.map[k] == null);
    c.run.sel = nxt ?? null;
    render();
  });
  on(el, 'click', '[data-up],[data-dn]', (e, b) => { const c = cur(); if (!c || c.done) return; const k = +(b.dataset.up ?? b.dataset.dn), j = b.dataset.up != null ? k - 1 : k + 1; const q = c.ans.seq; if (j < 0 || j >= q.length) return; [q[k], q[j]] = [q[j], q[k]]; render(); });
  on(el, 'click', '[data-cl]', (e, b) => { const c = cur(); if (!c || c.done) return; const [i, g] = b.dataset.cl.split(':').map(Number); c.ans.pick[i] = g; justKey = `${i}:${g}`; render(); });
  on(el, 'change', '[data-cz]', (e, s) => { const c = cur(); if (!c || c.done) return; c.ans.fill[+s.dataset.cz] = s.value; render(); });
  on(el, 'click', '[data-odd]', (e, b) => { const c = cur(); if (!c || c.done) return; c.ans.pick = +b.dataset.odd; render(); });
  on(el, 'click', '[data-play]', (e, r) => { if (e.target.closest('[data-del]')) return; play(r.dataset.play); });
  on(el, 'keydown', '[data-play]', (e, r) => { if (e.key === 'Enter') play(r.dataset.play); });
  on(el, 'click', '[data-del]', async (e, b) => { const s = sets().get(b.dataset.del); if (s && (await confirmDialog(`¿Eliminar «${s.title}»? Los apuntes no se borran.`, { ok: 'Eliminar', danger: true }))) { sets().remove(s.id); render(); } });
  on(el, 'click', '[data-a]', async (e, b) => {
    const a = b.dataset.a;
    if (a === 'new') newDialog();
    if (a === 'check') check();
    if (a === 'next') next();
    if (a === 'list') { st.view = 'list'; st.result = null; render(); }
    if (a === 'again' && st.result) play(st.result.id);
    if (a === 'quit' && (await confirmDialog('¿Salir de la partida? No se guardará.', { ok: 'Salir' }))) { clearInterval(tick); tick = null; st.run = null; st.view = 'list'; render(); }
  });
  const key = (e) => {
    if (st.view !== 'play' || !el.isConnected || document.querySelector('.modal-wrap') || e.key !== 'Enter' || /SELECT|TEXTAREA/.test(document.activeElement?.tagName)) return;
    const c = cur(); if (!c) return;
    e.preventDefault();
    if (c.done) next(); else check();
  };
  addEventListener('keydown', key);
  offs.push(() => removeEventListener('keydown', key));
}

export default {
  mount(root, c) { el = root; ctx = c; wire(); if (st.run) startTick(); this.onParams(c.params || {}); },
  onParams(p) {
    if (st.view === 'play' && !st.run) st.view = 'list';
    render();
    if (p.action === 'new') newDialog(p);
    if (p.id && sets().get(p.id)) play(p.id);
  },
  unmount() { offs.forEach((f) => f()); offs = []; clearInterval(tick); tick = null; el = null; },
};
