// Entreno — the user's home routines (PUSH and PIERNA), mobile-first.
// Routines are fixed data written by the user (below). Per set the user ticks it and writes kg ×
// reps; that is saved in kind 'workouts' (doc `cur_<routine>` = session in progress, finished
// sessions = history used for "última vez" and the progression hint). Rest timer is timestamp
// based (meta 'workoutRest') so it survives minimising/reloading. No AI, no network (only the
// YouTube link the user taps).
import { store } from '../core/store.js';
import { icon } from '../core/icons.js';
import { on, toast, confirmDialog } from '../core/ui.js';
import { esc, uid, fmtRel, fmtDate, DAY, debounce } from '../core/util.js';
import { beep } from '../core/timer.js';

// ---------- routines (user's text, kept as written) ----------
const ROUTINES = {
  push: {
    name: 'PUSH', time: '50-60 min',
    warmup: ['3 min andando o escaleras suave', '10 círculos de brazos por sentido', '2x10 flexiones en pared', 'Círculos de muñecas y hombros', 'Series ligeras antes de los dos press'],
    volume: [['Pecho', '10 series'], ['Hombro', '6 series'], ['Tríceps', '3 directas (más trabajo indirecto)']],
    ex: [
      { es: 'Press en suelo agarre neutro', en: 'Neutral-grip floor press', sets: 4, reps: '8-12', rir: '2-3', rest: 120, weight: '10-12 kg/mano', main: 'Pecho medio', sec: 'Tríceps, hombro anterior', tech: 'Codos a 45°, muñecas rectas, bajar en 2-3 s', errors: 'Rebotar codos, abrirlos a 90°', alt: 'Subir las mancuernas de una en una desde los muslos' },
      { es: 'Flexiones pies elevados', en: 'Decline push-up', sets: 3, reps: '6-12', rir: '2', rest: 90, weight: 'Peso corporal', bw: true, main: 'Pecho alto', sec: 'Hombro, tríceps, abdomen', tech: 'Cuerpo recto, bajar controlado', errors: 'Hundir lumbar, apoyo inestable', alt: 'Pies en suelo; puños sobre toalla si molestan las muñecas' },
      { es: 'Press de hombros sentado', en: 'Seated dumbbell shoulder press', sets: 3, reps: '8-12', rir: '2-3', rest: 120, weight: '7-9 kg/mano', main: 'Hombro anterior', sec: 'Hombro lateral, tríceps', tech: 'Silla firme, palmas enfrentadas', errors: 'Arquear espalda, impulsarse', alt: 'Sin respaldo, apretar abdomen' },
      { es: 'Aperturas en suelo', en: 'Dumbbell floor fly', sets: 3, reps: '10-15', rir: '2', rest: 75, weight: '5-7 kg/mano', main: 'Pecho', sec: 'Hombro anterior', tech: 'Codos algo doblados, arco lento', errors: 'Golpear suelo, estirar codos', alt: 'No necesita banco' },
      { es: 'Elevaciones laterales', en: 'Dumbbell lateral raise', sets: 3, reps: '12-20', rir: '2', rest: 60, weight: '3-5 kg/mano', main: 'Hombro lateral', sec: 'Trapecio', tech: 'Subir hasta la altura del hombro', errors: 'Balanceo, encoger hombros', alt: 'No necesita banco' },
      { es: 'Extensión de tríceps sobre la cabeza', en: 'Seated overhead triceps extension', sets: 3, reps: '10-15', rir: '2', rest: 75, weight: '7-10 kg, una mancuerna a dos manos, discos bien cerrados', main: 'Tríceps', sec: 'Abdomen', tech: 'Bajar por detrás sin dolor', errors: 'Abrir codos, arquear espalda', alt: 'Tumbado en suelo, agarre neutro' },
    ],
  },
  legs: {
    name: 'PIERNA', time: '45-55 min',
    warmup: ['3 min andando', '10 balanceos de pierna por lado', 'Círculos de tobillo y rodilla', '8 subidas al escalón por pierna sin peso', '1 serie ligera antes de cada ejercicio'],
    volume: [['Cuádriceps', '6 series'], ['Isquios', '4 series'], ['Aductores', '3 series'], ['Gemelos', '4 series']],
    ex: [
      { es: 'Subida al escalón', en: 'Dumbbell step-up', sets: 3, reps: '8-12', per: 'por pierna', rir: '2-3', rest: 90, weight: '6-10 kg/mano, escalón 20-30 cm', main: 'Cuádriceps', sec: 'Glúteo, gemelo', tech: 'Pie entero, tronco recto', errors: 'Impulsarse con el pie de abajo, rodilla hacia dentro', alt: 'Primer escalón con barandilla' },
      { es: 'Extensión de rodilla sentado', en: 'Seated dumbbell leg extension', sets: 3, reps: '12-20', rir: '2', rest: 75, weight: '4-8 kg entre los pies', main: 'Cuádriceps', sec: 'Flexores de cadera', tech: 'Pausa 1 s, bajar en 3 s', errors: 'Tirones, soltar la mancuerna', alt: 'Mochila colgada de los tobillos' },
      { es: 'Curl femoral tumbado', en: 'Lying dumbbell leg curl', sets: 4, reps: '10-15', rir: '2', rest: 90, weight: '5-9 kg entre los pies', main: 'Isquios', sec: 'Gemelos', tech: 'Doblar hasta casi 90°', errors: 'Levantar cadera, soltar la mancuerna', alt: 'Pedir ayuda para colocarla' },
      { es: 'Aducción tumbado de lado', en: 'Side-lying hip adduction', sets: 3, reps: '12-20', per: 'por pierna', rir: '2', rest: 60, weight: '2-5 kg sobre el muslo de abajo', main: 'Aductores', sec: 'Abdomen lateral', tech: 'Subir la pierna de abajo estirada', errors: 'Rodar atrás, peso en la rodilla', alt: 'No necesita banco' },
      { es: 'Elevación de talón a una pierna', en: 'Single-leg calf raise', sets: 4, reps: '12-20', per: 'por pierna', rir: '2', rest: 60, weight: 'Una mancuerna, mano en la pared', main: 'Gemelos', sec: 'Sóleo', tech: 'Recorrido completo, pausa arriba', errors: 'Rebotar', alt: 'En el suelo' },
    ],
  },
};
const PROGRESSION = ['Primero sumar reps; al completar el máximo del rango con buena técnica, subir el peso mínimo.', 'Si no hay más peso, bajar en 3 s.'];
const RECOVERY = ['No repetir la misma rutina sin 48 h.', 'Dormir 8-10 h.', 'Nunca al fallo ni máximos.'];
const SAFETY = 'Si hay dolor punzante, articular o de muñeca: parar; si sigue, avisar a un adulto y a un médico o fisio.';
const EQUIP = 'Mancuernas regulables de 1,8 a 18 kg, sin banco. Rutinas para 2 días sueltos.';

const col = () => store.col('workouts');
const topOf = (reps) => Number(String(reps).split('-').pop()) || 0;
const videoUrl = (en) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`${en} form`).replace(/%20/g, '+')}`;
const fmtS = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const restTxt = (s) => (s % 60 ? `${s} s` : `${s / 60} min`);

let el, offs = [], tick = null;
const st = { tab: null, open: {} };

// ---------- data ----------
const blank = (r) => ({ id: 'cur_' + r, routine: r, current: true, startedAt: 0, warm: {}, sets: Object.fromEntries(ROUTINES[r].ex.map((e, i) => [i, Array.from({ length: e.sets }, () => ({ done: false, kg: '', reps: '' }))])) });
function cur(r) {
  const c = col().get('cur_' + r);
  if (!c) return blank(r);
  const b = blank(r); // keep the shape if the routine changed
  for (const i of Object.keys(b.sets)) b.sets[i] = b.sets[i].map((s, j) => ({ ...s, ...(c.sets?.[i]?.[j] || {}) }));
  return { ...b, ...c, sets: b.sets, warm: { ...(c.warm || {}) } };
}
const save = (c) => col().put({ ...c, id: 'cur_' + c.routine, current: true, startedAt: c.startedAt || Date.now() });
const history = (r) => col().all().filter((x) => !x.current && x.routine === r).sort((a, b) => b.finishedAt - a.finishedAt);
const last = (r) => history(r)[0] || null;
// progression: in the last session every set of the exercise reached the top of the range
function progressHint(r, i) {
  const l = last(r); const e = ROUTINES[r].ex[i];
  const sets = l?.sets?.[i] || [];
  if (!l || sets.length < e.sets) return '';
  const top = topOf(e.reps);
  if (sets.every((s) => s.done && Number(s.reps) >= top)) return e.bw ? 'La última vez llegaste al máximo en todas las series: baja en 3 s o usa una variante más difícil.' : `La última vez hiciste ${top} reps en todas las series: sube el peso mínimo (o baja en 3 s si no hay más peso).`;
  return '';
}

// ---------- rest timer ----------
const R = () => store.meta('workoutRest', { endsAt: 0, total: 0, label: '' });
function startRest(seconds, label) { store.setMeta('workoutRest', { endsAt: Date.now() + seconds * 1000, total: seconds, label, notified: false }); runTick(); paintRest(); }
function stopRest() { store.setMeta('workoutRest', { endsAt: 0, total: 0, label: '' }); paintRest(); }
function runTick() {
  clearInterval(tick); tick = null;
  if (R().endsAt) tick = setInterval(() => {
    const r = R();
    if (r.endsAt && Date.now() >= r.endsAt && !r.notified) { store.setMeta('workoutRest', { notified: true }); beep(); try { navigator.vibrate?.([200, 100, 200]); } catch {} toast(`Descanso terminado · ${r.label}`, 'ok', 4000); }
    paintRest();
    if (!r.endsAt || Date.now() - r.endsAt > 15000) { clearInterval(tick); tick = null; if (r.endsAt) stopRest(); }
  }, 250);
}
function paintRest() {
  const box = el?.querySelector('#wk-rest');
  if (!box) return;
  const r = R();
  if (!r.endsAt) { box.hidden = true; return; }
  const left = Math.max(0, Math.ceil((r.endsAt - Date.now()) / 1000));
  box.hidden = false;
  box.classList.toggle('done', left === 0);
  box.innerHTML = `<div class="wk-rest-bar" style="width:${r.total ? ((r.total - left) / r.total) * 100 : 100}%"></div><span>${icon('timer', 16)}<b class="num">${left ? fmtS(left) : '¡A por la siguiente serie!'}</b><small>${esc(r.label)}</small></span><span class="wk-rest-act"><button class="btn btn-sm" data-rest-add="30">+30 s</button><button class="btn btn-sm" data-rest-stop>${left ? 'Saltar' : 'Cerrar'}</button></span>`;
}

// ---------- views ----------
function exCard(r, c, e, i) {
  const l = last(r); const prev = l?.sets?.[i] || [];
  const doneN = c.sets[i].filter((s) => s.done).length;
  const hint = progressHint(r, i);
  const open = !!st.open[r + i];
  return `<section class="card wk-ex ${doneN === e.sets ? 'wk-done' : ''}" data-ex="${i}">
    <div class="wk-ex-head"><div class="wk-n">${i + 1}</div><div class="grow"><h3>${esc(e.es)}</h3><div class="wk-en">${esc(e.en)}</div></div><span class="chip ${doneN === e.sets ? 'ok' : ''}">${doneN}/${e.sets}</span></div>
    <div class="wk-meta"><span><b>${e.sets}×${esc(e.reps)}</b>${e.per ? ' ' + esc(e.per) : ''}</span><span>RIR <b>${esc(e.rir)}</b></span><span>${icon('timer', 13)} <b>${restTxt(e.rest)}</b></span><span>${icon('flame', 13)} ${esc(e.weight)}</span></div>
    ${hint ? `<div class="wk-hint">${icon('up', 13)} ${esc(hint)}</div>` : ''}
    <div class="wk-sets">${c.sets[i].map((s, j) => `<div class="wk-set ${s.done ? 'on' : ''}">
      <button class="wk-check" data-set="${i}:${j}" aria-pressed="${s.done}" aria-label="Serie ${j + 1} hecha">${s.done ? icon('check', 18) : j + 1}</button>
      ${e.bw ? '<span class="wk-bw">peso corporal</span>' : `<label class="wk-in"><input type="number" inputmode="decimal" step="0.1" min="0" max="40" data-f="kg" data-k="${i}:${j}" value="${esc(s.kg)}" placeholder="${esc(prev[j]?.kg || '')}"><span>kg</span></label>`}
      <label class="wk-in"><input type="number" inputmode="numeric" step="1" min="0" max="99" data-f="reps" data-k="${i}:${j}" value="${esc(s.reps)}" placeholder="${esc(prev[j]?.reps || e.reps.split('-')[0])}"><span>reps</span></label>
      <span class="wk-prev">${prev[j] && (prev[j].kg || prev[j].reps) ? `antes ${prev[j].kg ? esc(prev[j].kg) + '×' : ''}${esc(prev[j].reps || '—')}` : ''}</span>
    </div>`).join('')}</div>
    <div class="wk-ex-foot"><button class="btn btn-sm" data-rest="${i}">${icon('timer', 13)}Descanso ${restTxt(e.rest)}</button><button class="btn btn-sm btn-ghost" data-more="${r + i}" aria-expanded="${open}">${icon(open ? 'up' : 'down', 13)}${open ? 'Menos' : 'Técnica y más'}</button></div>
    ${open ? `<div class="wk-more">
      <div><span class="lbl">Músculo principal</span>${esc(e.main)}</div><div><span class="lbl">Secundarios</span>${esc(e.sec)}</div>
      <div><span class="lbl">Técnica</span>${esc(e.tech)}</div><div><span class="lbl">Errores a evitar</span>${esc(e.errors)}</div>
      <div><span class="lbl">Alternativa</span>${esc(e.alt)}</div>
      <a class="btn btn-sm" href="${esc(videoUrl(e.en))}" target="_blank" rel="noopener noreferrer">${icon('play', 13)}Ver vídeos de técnica</a>
    </div>` : ''}
  </section>`;
}

function render() {
  if (!el?.isConnected) return;
  const r = st.tab, R0 = ROUTINES[r], c = cur(r), l = last(r);
  const total = R0.ex.reduce((a, e) => a + e.sets, 0), done = Object.values(c.sets).flat().filter((s) => s.done).length;
  const recent = l && Date.now() - l.finishedAt < 48 * 3600000;
  el.innerHTML = `<div class="page wk">
    <div class="wk-tabs seg" role="tablist">${Object.entries(ROUTINES).map(([k, v]) => `<button role="tab" class="${k === r ? 'on' : ''}" aria-selected="${k === r}" data-tab="${k}">${v.name}</button>`).join('')}</div>
    <div class="wk-top"><div><h1>${R0.name}</h1><div class="sub">${R0.time} · ${R0.ex.length} ejercicios · ${total} series${l ? ` · última vez ${fmtRel(l.finishedAt)}` : ''}</div></div>
      <div class="wk-prog"><b class="num">${done}/${total}</b><div class="bar"><i style="width:${(done / total) * 100}%"></i></div></div></div>
    ${recent ? `<div class="wk-warn">${icon('alert', 15)} Hiciste ${R0.name} ${fmtRel(l.finishedAt)}. Deja al menos 48 h antes de repetir la misma rutina.</div>` : ''}
    <section class="card wk-warm"><div class="card-head"><h3>${icon('flame', 15)} Calentamiento</h3><span class="act small dim">${Object.values(c.warm).filter(Boolean).length}/${R0.warmup.length}</span></div>
      ${R0.warmup.map((w, i) => `<label class="check-row wk-warm-row"><input type="checkbox" data-warm="${i}" ${c.warm[i] ? 'checked' : ''}> ${esc(w)}</label>`).join('')}</section>
    ${R0.ex.map((e, i) => exCard(r, c, e, i)).join('')}
    <div class="wk-actions"><button class="btn btn-primary btn-lg" data-a="finish" ${done ? '' : 'disabled'}>${icon('check', 15)}Terminar sesión</button><button class="btn btn-lg" data-a="reset">${icon('refresh', 15)}Reiniciar sesión</button></div>
    <section class="card"><div class="card-head"><h3>Resumen</h3></div><div class="wk-table-wrap"><table class="wk-table"><thead><tr><th>Ejercicio</th><th>Series×reps</th><th>RIR</th><th>Desc.</th><th>Peso inicial</th></tr></thead><tbody>${R0.ex.map((e) => `<tr><td>${esc(e.es)}</td><td>${e.sets}×${esc(e.reps)}${e.per ? ' ' + esc(e.per) : ''}</td><td>${esc(e.rir)}</td><td>${restTxt(e.rest)}</td><td>${esc(e.weight)}</td></tr>`).join('')}</tbody></table></div></section>
    <div class="grid2"><section class="card"><div class="card-head"><h3>Volumen semanal</h3></div>${R0.volume.map(([m, v]) => `<div class="mini-row"><span class="grow">${esc(m)}</span><b>${esc(v)}</b></div>`).join('')}</section>
    <section class="card"><div class="card-head"><h3>Progresión</h3></div>${PROGRESSION.map((p) => `<p class="small" style="margin:4px 0">${esc(p)}</p>`).join('')}</section></div>
    <section class="card"><div class="card-head"><h3>Recuperación y seguridad</h3></div>${RECOVERY.map((p) => `<p class="small" style="margin:4px 0">· ${esc(p)}</p>`).join('')}<div class="wk-warn" style="margin-top:8px">${icon('alert', 15)} ${esc(SAFETY)}</div><p class="small dim" style="margin:8px 0 0">${esc(EQUIP)}</p></section>
    ${history(r).length ? `<section class="card"><div class="card-head"><h3>Historial ${R0.name}</h3></div>${history(r).slice(0, 8).map((h) => `<div class="mini-row"><span class="grow">${esc(fmtDate(h.finishedAt, { weekday: 'short', day: 'numeric', month: 'short' }))}</span><span class="s">${Object.values(h.sets || {}).flat().filter((s) => s.done).length} series</span><b class="num">${Math.round(Object.values(h.sets || {}).flat().filter((s) => s.done).reduce((a, s) => a + (Number(s.kg) || 0) * (Number(s.reps) || 0), 0))} kg·rep</b></div>`).join('')}</section>` : ''}
    <div id="wk-rest" class="wk-rest glass" hidden></div>
  </div>`;
  paintRest();
}

// ---------- actions ----------
const saveSoon = debounce((c) => save(c), 400);
let pending = null; // latest in-memory session while typing (so a re-render never loses keystrokes)
const working = () => pending || cur(st.tab);

function wire() {
  on(el, 'click', '[data-tab]', (e, b) => { flush(); st.tab = b.dataset.tab; try { localStorage.setItem('sb-wk-tab', st.tab); } catch {} render(); el.scrollTop = 0; });
  on(el, 'click', '[data-set]', (e, b) => {
    const [i, j] = b.dataset.set.split(':').map(Number);
    const c = working(); const s = c.sets[i][j];
    s.done = !s.done;
    const ex = ROUTINES[st.tab].ex[i];
    if (s.done && !s.reps) s.reps = String(ex.reps.split('-')[0]);
    pending = null; save(c); render();
    if (s.done) startRest(ex.rest, `${ex.es} · serie ${j + 1}/${ex.sets}`);
  });
  on(el, 'input', '[data-f]', (e, inp) => {
    const [i, j] = inp.dataset.k.split(':').map(Number);
    const c = working(); c.sets[i][j][inp.dataset.f] = inp.value.slice(0, 6);
    pending = c; saveSoon(c);
  });
  on(el, 'change', '[data-warm]', (e, inp) => { const c = working(); c.warm[inp.dataset.warm] = inp.checked; pending = null; save(c); render(); });
  on(el, 'click', '[data-more]', (e, b) => { flush(); st.open[b.dataset.more] = !st.open[b.dataset.more]; render(); });
  on(el, 'click', '[data-rest]', (e, b) => { const ex = ROUTINES[st.tab].ex[Number(b.dataset.rest)]; startRest(ex.rest, ex.es); });
  on(el, 'click', '[data-rest-add]', () => { const r = R(); store.setMeta('workoutRest', { endsAt: Math.max(Date.now(), r.endsAt) + 30000, total: r.total + 30, notified: false }); runTick(); paintRest(); });
  on(el, 'click', '[data-rest-stop]', () => stopRest());
  on(el, 'click', '[data-a]', async (e, b) => {
    flush();
    const r = st.tab, c = cur(r);
    if (b.dataset.a === 'reset') {
      if (!(await confirmDialog(`Se borran las casillas, kg y reps de la sesión de ${ROUTINES[r].name} en curso. El historial no se toca.`, { title: 'Reiniciar sesión', ok: 'Reiniciar', danger: true }))) return;
      col().put(blank(r)); stopRest(); render(); toast('Sesión reiniciada', 'ok');
    }
    if (b.dataset.a === 'finish') {
      const done = Object.values(c.sets).flat().filter((s) => s.done).length;
      const total = ROUTINES[r].ex.reduce((a, x) => a + x.sets, 0);
      if (done < total && !(await confirmDialog(`Has marcado ${done} de ${total} series. ¿Terminar igualmente?`, { title: 'Terminar sesión', ok: 'Terminar' }))) return;
      col().put({ id: uid('wk'), routine: r, startedAt: c.startedAt || Date.now(), finishedAt: Date.now(), sets: c.sets, warm: c.warm });
      col().put(blank(r)); stopRest(); render();
      toast(`${ROUTINES[r].name} guardado. Descansa 48 h antes de repetirlo.`, 'ok', 5000);
    }
  });
}
function flush() { if (pending) { save(pending); pending = null; } }

export default {
  mount(root, c) {
    el = root;
    let saved = null; try { saved = localStorage.getItem('sb-wk-tab'); } catch {}
    st.tab = c.params?.tab && ROUTINES[c.params.tab] ? c.params.tab : ROUTINES[saved] ? saved : 'push';
    wire(); render(); runTick();
  },
  onParams(p) { if (p.tab && ROUTINES[p.tab]) { flush(); st.tab = p.tab; render(); } },
  onVisibility(v) { if (v) { paintRest(); runTick(); } },
  unmount() { flush(); clearInterval(tick); tick = null; offs.forEach((f) => f()); offs = []; },
};
export { ROUTINES, videoUrl };
