// Settings: profile, appearance, AI, subjects, data (export/import/demo), performance.
import { store, SCHEMA_VERSION } from '../core/store.js';
import { registry } from '../core/registry.js';
import { prefs, setPrefs, ACCENTS, accentText, appearance, setAppearance, resetAppearance, FX, WALLPAPERS } from '../core/prefs.js';
import * as gcal from '../core/gcal.js';
import { calMeta, setCalMeta, cats } from '../core/calendar.js';
import { fmtRel } from '../core/util.js';
import { status as aiStatus } from '../core/ai.js';
import { icon } from '../core/icons.js';
import { on, toast, modal, confirmDialog, saveFile, formDialog, copyText } from '../core/ui.js';
import { bus, esc, fmtBytes, uid, DAY, startOfDay, debounce, fmtDateTime } from '../core/util.js';
import { subjects, createSubject } from '../core/subjects.js';
import { perf, errorLog } from '../main.js';
import { STUDY_DEFAULTS, defaultStudyLang, setDefaultStudyLang } from '../core/studylang.js';

let el, ctx, offPrefs = null;
const offs2 = [];
export const APP_VERSION = '3.12.0';


// System-Settings-style layout (3.9.0): a sidebar with search + coloured icons, one pane at a time.
const PANES = [
  { id: 'perfil', label: 'Perfil', icon: 'user', c: '#8e8e93', desc: 'Tu nombre y cómo te saluda el escritorio.', keys: 'nombre saludo usuario' },
  { id: 'personalizacion', label: 'Apariencia', icon: 'sun', c: '#0a84ff', desc: 'Tema, fondo de pantalla, color de acento, efectos de cristal y animaciones.', keys: 'tema oscuro claro fondo wallpaper acento color efectos cristal desenfoque blur opacidad animaciones rendimiento' },
  { id: 'escritorio', label: 'Escritorio y dock', icon: 'grid', c: '#5e5ce6', desc: 'Iconos, dock, widgets, reloj y qué se ve en el escritorio.', keys: 'iconos dock widgets reloj hora fecha segundos barra de menús isla semana accesos restablecer' },
  { id: 'ia', label: 'Claude e IA', icon: 'sparkle', c: '#d97757', desc: 'Estado de Claude, calidad del modelo e idioma de todo lo académico.', keys: 'claude ia modelo calidad idioma catalán inglés académico' },
  { id: 'integraciones', label: 'Google Calendar', icon: 'calendar', c: '#34c759', desc: 'Conexión, calendarios que se sincronizan, zona horaria y frecuencia.', keys: 'google calendar sincronizar calendarios zona horaria conector' },
  { id: 'movil', label: 'Móvil y avisos', icon: 'bell', c: '#ff9f0a', desc: 'Acceso directo en el iPhone y avisos de exámenes y deberes.', keys: 'iphone móvil atajo pantalla de inicio avisos notificaciones recordatorios' },
  { id: 'asignaturas', label: 'Asignaturas', icon: 'graduation', c: '#bf5af2', desc: 'Tus asignaturas y sus colores.', keys: 'asignaturas materias colores' },
  { id: 'datos', label: 'Datos y copias', icon: 'download', c: '#30b0c7', desc: 'Copias de seguridad, exportar e importar, datos de demostración.', keys: 'datos copias seguridad exportar importar backup demo restaurar' },
  { id: 'rendimiento', label: 'Rendimiento', icon: 'zap', c: '#ff453a', desc: 'Tiempos de carga y errores de esta sesión.', keys: 'rendimiento velocidad errores carga' },
  { id: 'acerca', label: 'Acerca de', icon: 'info', c: '#636366', desc: 'Versión y lo que hace esta app.', keys: 'versión acerca información' },
];
let pane = (() => { try { return localStorage.getItem('sb.settings.pane') || 'personalizacion'; } catch { return 'personalizacion'; } })();
let query = '';
const paneIco = (x, size = 30) => `<span class="st-ico" style="--c:${x.c};--s:${size}px">${icon(x.icon, Math.round(size * 0.55))}</span>`;
const matches = (x) => { const q = query.trim().toLowerCase(); return !q || (x.label + ' ' + x.desc + ' ' + x.keys).toLowerCase().includes(q); };
function sideList() {
  const list = PANES.filter(matches);
  return list.length ? list.map((x) => `<button class="st-nav ${x.id === pane ? 'on' : ''}" data-pane="${x.id}" aria-current="${x.id === pane}">${paneIco(x, 26)}<span>${x.label}</span></button>`).join('') : '<p class="small dim" style="padding:8px 10px">Nada coincide con tu búsqueda.</p>';
}
function paneBody(id) {
  const p = prefs();
  const ai = aiStatus();
  const stats = store.meta('aiStats', { calls: 0, inBytes: 0, outChars: 0, ms: 0 });
  if (id === 'perfil') return `<div class="st-group"><div class="field"><label class="lbl" for="s-name">Tu nombre (para el saludo)</label><input class="input" id="s-name" value="${esc(p.name)}" style="max-width:320px"></div></div>`;
  if (id === 'personalizacion') return `<div class="st-group">${personalization(p)}</div>`;
  if (id === 'escritorio') return `<div class="st-group">${deskPane()}</div>`;
  if (id === 'integraciones') return `<div class="st-group">${integrations()}</div>`;
  if (id === 'movil') return `<div class="st-group">${mobile()}</div>`;
  if (id === 'ia') return `<div class="st-group"><p class="small muted">Las funciones de IA usan tu cuenta de Claude a través del entorno de Artifacts (sin claves ni pagos extra). Solo se llama a Claude cuando pulsas una acción; nunca al navegar.</p>
    <div class="cap-box"><div>Estado<br><b>${ai.available === null ? 'comprobando…' : ai.ready ? 'Disponible' : ai.disabled ? 'Sin permiso' : 'No disponible en esta vista'}</b></div><div>Imágenes<br><b>${ai.images ? 'Sí (hasta ' + ai.images.maxCount + ' por petición)' : 'No'}</b></div><div>Peticiones realizadas<br><b>${stats.calls}</b></div><div>Texto enviado<br><b>${fmtBytes(stats.inBytes)}</b></div><div>Tiempo medio<br><b>${stats.calls ? (stats.ms / stats.calls / 1000).toFixed(1) + ' s' : '—'}</b></div></div></div>
    <div class="st-group"><div class="field"><div class="lbl">Calidad del modelo</div><div class="seg">${[['fast', 'Rápida'], ['balanced', 'Equilibrada'], ['max', 'Máxima (resúmenes)']].map(([v, l]) => `<button class="${p.aiQuality === v ? 'on' : ''}" data-q="${v}">${l}</button>`).join('')}</div><div class="hint">Las tareas pequeñas siempre usan el modelo rápido. «Máxima» usa el modelo más capaz para generar resúmenes (más lento).</div></div>
    <div class="field"><div class="lbl">Idioma de todo lo académico</div><div class="seg">${STUDY_DEFAULTS.map(([v, l]) => `<button class="${defaultStudyLang() === v ? 'on' : ''}" data-slang="${v}">${l}</button>`).join('')}</div><div class="hint">Todo lo académico que escribe Claude va en este idioma: chuletas, resúmenes, exámenes, retos, flashcards, los deberes y notas que apunta en tu calendario y hoja, las sesiones de estudio y las explicaciones de los chats. Lo de la asignatura de Inglés siempre va en inglés.</div></div></div>`;
  if (id === 'asignaturas') return `<div class="st-group"><div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">${subjects().map((s) => `<button class="chip" data-subj="${s.id}"><i class="swatch" style="background:${esc(s.color)}"></i>${esc(s.name)}</button>`).join('') || '<span class="small dim">Aún no hay asignaturas.</span>'}</div><button class="btn btn-sm" data-a="new-subject">${icon('plus', 13)}Nueva asignatura</button><p class="small dim" style="margin-top:8px">Toca una asignatura para cambiar su nombre o color.</p></div>`;
  if (id === 'datos') {
    const counts = [...store.kinds].filter((k) => k !== 'texts').map((k) => [k, store.col(k).loaded ? store.col(k).map.size : null]);
    const hasDemo = [...store.cols.values()].some((c) => c.all().some((x) => x.demo));
    return `<div class="st-group"><p class="small muted" style="margin-top:0">${store.backend.name === 'cloud' ? 'Tus datos se guardan en el almacenamiento privado de este artifact, visible solo para ti, y se sincronizan entre dispositivos. Los archivos originales (PDF, fotos) se guardan solo en el navegador donde los subiste; el texto extraído sí se sincroniza.' : 'Modo local: tus datos se guardan solo en este navegador (IndexedDB). Exporta copias con regularidad.'}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-primary" data-a="export">${icon('download', 14)}Exportar copia (.json)</button><button class="btn" data-a="import">${icon('upload', 14)}Importar copia</button>
      ${hasDemo ? `<button class="btn btn-danger" data-a="demo-del">Eliminar datos de demostración</button>` : `<button class="btn btn-ghost" data-a="demo">Cargar datos de demostración</button>`}</div></div>
      <div class="st-group">${backupsHtml()}</div>
      <div class="st-group"><details><summary class="small muted">Registros por colección</summary><div class="small" style="columns:2;margin-top:8px">${counts.map(([k, n]) => `<div>${esc(k)}: <b>${n ?? 'sin cargar'}</b></div>`).join('')}</div></details></div>`;
  }
  if (id === 'rendimiento') return `<div class="st-group"><div class="cap-box"><div>Arranque de la app<br><b>${perf.boot || '—'} ms</b></div>${Object.entries(perf.views).map(([k, v]) => `<div>${esc(registry.get(k)?.name || k)}<br><b>${v} ms</b></div>`).join('')}</div><p class="small dim">Medido en este dispositivo y sesión (incluye la carga diferida del módulo la primera vez).</p>
    ${errorLog().length ? `<details><summary class="small" style="color:var(--warn)">${errorLog().length} errores registrados en esta sesión</summary><div class="small dim" style="margin-top:6px">${errorLog().slice(-10).map((e) => `<div>${fmtDateTime(e.t)} · ${esc(e.msg)}</div>`).join('')}</div></details>` : '<p class="small dim">Sin errores en esta sesión.</p>'}</div>`;
  return `<div class="st-group st-about"><img class="st-logo" src="app/logo.webp" alt="" width="72" height="72"><div><b style="font-size:17px">Second Brain OS</b><div class="small muted">Versión ${APP_VERSION} · esquema de datos v${SCHEMA_VERSION}</div><p class="small" style="margin:8px 0 0">Tu sistema de estudio dentro de Claude: chuletas, resúmenes, exámenes, calendario y más. Todo lo que guardas se queda en este artifact.</p></div></div>`;
}
async function render() {
  if (!PANES.some((x) => x.id === pane)) pane = 'personalizacion';
  const x = PANES.find((y) => y.id === pane);
  el.innerHTML = `<div class="st-wrap"><aside class="st-side"><div class="st-search">${icon('search', 14)}<input id="st-q" placeholder="Buscar ajustes" value="${esc(query)}" aria-label="Buscar ajustes" autocomplete="off"></div><nav class="st-list" aria-label="Secciones de Ajustes">${sideList()}</nav></aside>
    <main class="st-main"><div class="st-pane" id="sec-${x.id}"><header class="st-head">${paneIco(x, 44)}<div><h1>${x.label}</h1><div class="sub">${x.desc}</div></div></header>${paneBody(x.id)}</div></main></div>`;
}
function goPane(id) {
  if (id === 'google') id = 'integraciones';
  if (!PANES.some((x) => x.id === id)) return;
  pane = id; try { localStorage.setItem('sb.settings.pane', id); } catch {}
  render(); if (id === 'integraciones') readPerm();
  el.querySelector('.st-main')?.scrollTo?.(0, 0);
}

// ---------- Personalización ----------
const seg = (key, val, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="${String(val) === String(v) ? 'on' : ''}" data-ap="${key}" data-v="${v}">${l}</button>`).join('')}</div>`;
const row = (label, ctl, hint = '') => `<div class="field"><div class="lbl">${label}</div>${ctl}${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
function personalization(p) {
  const a = appearance();
  return `${row('Tema', seg('theme', p.theme === 'light' ? 'light' : 'dark', [['dark', 'Oscuro (predeterminado)'], ['light', 'Claro']]), 'El modo oscuro es siempre el predeterminado y nunca cambia solo.')}
    ${row('Fondo de escritorio', `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px">${WALLPAPERS.map(([k, l]) => `<button class="wp-${k}" data-ap="wallpaper" data-v="${k}" style="height:64px;border-radius:12px;border:2px solid ${a.wallpaper === k ? 'var(--accent)' : 'transparent'};color:#fff;font-size:12px;font-weight:600;display:flex;align-items:flex-end;padding:6px;cursor:pointer">${l}</button>`).join('')}</div>`)}
    ${row('Color de acento', `<div class="accents">${ACCENTS.map(([c, n]) => `<button class="accent-opt ${p.accent === c ? 'on' : ''}" data-accent="${c}" title="${n}" aria-label="${n}" aria-pressed="${p.accent === c}"><i style="background:${c};color:${accentText(c)}">${p.accent === c ? icon('check', 13) : ''}</i><span>${n}</span></button>`).join('')}<label class="accent-opt ${ACCENTS.some(([c]) => c === p.accent) ? '' : 'on'}" title="Elige cualquier color"><i style="background:${esc(p.accent)};color:${accentText(p.accent)};position:relative;overflow:hidden">${ACCENTS.some(([c]) => c === p.accent) ? icon('plus', 13) : icon('check', 13)}<input type="color" id="s-accent" value="${esc(p.accent)}" aria-label="Color personalizado" style="position:absolute;inset:0;opacity:0;cursor:pointer"></i><span>Otro</span></label></div>`)}
    ${row('Efectos visuales', seg('fx', a.fx, Object.entries(FX).map(([k, v]) => [k, v.label])), 'Equilibrado es el predeterminado. Rendimiento extremo quita todos los desenfoques.')}
    <div class="form-grid">
      ${row('Nivel de desenfoque', `<input type="range" min="0" max="40" value="${a.blur}" data-range="blur" ${a.fx === 'perf' ? 'disabled' : ''}>`)}
      ${row('Opacidad de ventanas', `<input type="range" min="0.55" max="0.98" step="0.01" value="${a.winAlpha}" data-range="winAlpha">`)}
    </div>
    ${row('Animaciones', seg('motion', a.motion, [['normal', 'Normales'], ['reduced', 'Reducidas'], ['off', 'Ninguna']]), 'También se respeta la preferencia de movimiento reducido del sistema.')}`;
}
function deskPane() {
  const a = appearance();
  return `<div class="form-grid">
      ${row('Tamaño de iconos', seg('iconSize', a.iconSize, [['s', 'Pequeño'], ['m', 'Mediano'], ['l', 'Grande']]))}
      ${row('Separación de iconos', seg('iconGap', a.iconGap, [['s', 'Compacta'], ['m', 'Normal'], ['l', 'Amplia']]))}
      ${row('Tamaño del dock', seg('dockSize', a.dockSize, [['s', 'Pequeño'], ['m', 'Mediano'], ['l', 'Grande']]))}
      ${row('Widgets', seg('widgetsSide', a.widgetsSide, [['right', 'A la derecha'], ['left', 'A la izquierda']]))}
      ${row('Hora', seg('hour12', a.hour12 ? 1 : 0, [[0, '24 h'], [1, '12 h']]))}
      ${row('Fecha', seg('dateStyle', a.dateStyle, [['long', 'Larga'], ['short', 'Corta']]))}
    </div>
    <label class="check-row"><input type="checkbox" data-apc="showSeconds" ${a.showSeconds ? 'checked' : ''}> Mostrar segundos en el reloj</label>
    <label class="check-row"><input type="checkbox" data-apc="dockAutohide" ${a.dockAutohide ? 'checked' : ''}> Ocultar el dock automáticamente</label>
    <label class="check-row"><input type="checkbox" data-apc="widgetsCollapsed" ${a.widgetsCollapsed ? 'checked' : ''}> Panel de widgets plegado</label>
    <div class="lbl" style="margin-top:8px">Elementos visibles en el escritorio</div>
    <div style="display:flex;gap:14px;flex-wrap:wrap">${[['clock', 'Reloj'], ['search', 'Barra universal'], ['chats', 'Chats con Claude'], ['week', 'Semana'], ['quick', 'Accesos rápidos'], ['icons', 'Iconos'], ['menubar', 'Barra de menús e isla']].map(([k, l]) => `<label class="check-row"><input type="checkbox" data-show="${k}" ${a.show[k] ? 'checked' : ''}> ${l}</label>`).join('')}</div>
    <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn" data-a="reset-look">${icon('restore', 14)}Restablecer apariencia</button><button class="btn btn-ghost" data-a="reset-desk">${icon('grid', 14)}Restablecer distribución del escritorio</button></div>
    <p class="small dim" style="margin-top:6px">Restablecer no borra ningún dato: solo colores, efectos, tamaños y posiciones.</p>`;
}

// ---------- Integraciones · Google Calendar ----------
let permState = '…';
// ---------- phone: home-screen shortcut + alerts through Google Calendar ----------
const ARTIFACT_URL = 'https://claude.ai/artifact/VaKWpbFTzkMfSsPKURhw1F';
const EXAM_OPTS = [['2880,1440,60', '2 días, 1 día y 1 hora antes'], ['1440,60', '1 día y 1 hora antes'], ['1440,120', '1 día y 2 horas antes'], ['1440', '1 día antes']];
const HW_OPTS = [['1440,60', '1 día y 1 hora antes'], ['1440', '1 día antes'], ['720,60', '12 horas y 1 hora antes'], ['60', '1 hora antes']];
const csv = (a) => (a || []).slice().sort((x, y) => y - x).join(',');
function mobile() {
  const g = gcal.meta(), p = gcal.phone();
  const pend = g.connected ? gcal.phoneCandidates() : [];
  const applied = Object.keys(p.applied || {}).length;
  const sel = (id, opts, val) => `<select class="input" data-ph="${id}">${opts.map(([v, l]) => `<option value="${v}" ${v === csv(val) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  return `<div class="lbl">Acceso directo en el iPhone (recomendado: se abre en la app de Claude)</div>
    <ol class="small" style="margin:4px 0 8px;padding-left:18px;line-height:1.7">
      <li>Abre la app <b>Atajos</b> → <b>+</b> → «Añadir acción» → busca <b>Abrir URL</b> y pega el enlace de la app (botón de abajo).</li>
      <li>Ponle de nombre «Second Brain», toca el icono del atajo para elegir color y glifo → <b>Compartir</b> → <b>Añadir a pantalla de inicio</b>.</li>
      <li>Al tocarlo se abre <b>directamente este artifact dentro de la app de Claude</b> (no el chat): los enlaces <code>claude.ai/artifact/…</code> son enlaces universales de la app de Claude. Necesitas la app de Claude instalada y con tu sesión iniciada.</li>
    </ol>
    <div class="lbl">Alternativa con Safari</div>
    <p class="small muted" style="margin:2px 0 8px">Abre el enlace en Safari → <b>Compartir</b> → <b>Añadir a pantalla de inicio</b> y <b>desactiva «Abrir como app web»</b>: así se abre en una pestaña de Safari con tu sesión, directamente en el artifact. Si lo dejas activado, la «app web» tiene una sesión aparte, te pedirá iniciar sesión y después puede llevarte a claude.ai normal en vez de al artifact.</p>
    <button class="btn btn-sm" data-m="copy">${icon('copy', 13)}Copiar enlace de la app</button>
    <div class="lbl" style="margin-top:16px">Avisos al móvil</div>
    <p class="small muted" style="margin:2px 0 8px">Una app dentro de Claude no puede mandar notificaciones push por sí sola. Hay dos formas reales: <b>1)</b> una <b>tarea programada de Claude</b> que cada mañana lee tu calendario y te avisa en la <b>app de Claude</b> (se gestiona en claude.ai → Tareas programadas, no aquí); <b>2)</b> los <b>recordatorios de Google Calendar</b>, que puedes activar aquí abajo: activando esto, la app pone avisos a tus exámenes (calendario «examenes» o títulos con «Examen/Control») y a tus deberes y entregas (calendarios tipo «deberes»/«Tasks»). Necesitas la app <b>Google Calendar</b> en el iPhone con las notificaciones permitidas.</p>
    ${!g.connected ? `<p class="small" style="color:var(--warn)">Conecta antes Google Calendar. <button class="btn btn-sm" data-pane="integraciones">Ir a Google Calendar</button></p>` : `
    <div class="form-grid">${row('Exámenes', sel('exam', EXAM_OPTS, p.exam))}${row('Deberes y recordatorios', sel('hw', HW_OPTS, p.hw))}</div>
    <label class="check-row"><input type="checkbox" data-ph-on ${p.on ? 'checked' : ''}> Activar avisos al móvil</label>
    <p class="small dim" style="margin:4px 0 0">${p.on ? `Activo · ${applied} evento(s) con aviso${pend.length ? ` · ${pend.length} pendiente(s), se ponen en la próxima sincronización` : ''}.` : `${pend.length} evento(s) de los próximos 60 días recibirían aviso.`} No se tocan los eventos con avisos que hayas puesto tú, con invitados ni los que se repiten. Al crear un evento en Google desde el Calendario, el campo «Recordatorio» también te avisa en el móvil.</p>`}`;
}

function integrations() {
  const g = gcal.meta(), s = gcal.status();
  const tz = calMeta().tz;
  if (!g.connected) return `<p class="small muted">Conecta tu Google Calendar con el conector oficial de claude.ai (tu propia cuenta, sin claves). Los eventos se guardan en caché para verse al instante y se actualizan al abrir el calendario, al volver a la app, al pulsar «Sincronizar» y cada pocos minutos mientras la app está abierta. <b>El conector no ofrece avisos push ni sincronización en segundo plano</b>: con la app cerrada no se sincroniza.</p>
    <div class="cap-box"><div>Estado<br><b>${esc(s.label)}</b></div><div>Permiso del conector<br><b id="perm-st">${esc(permState)}</b></div></div>
    <button class="btn btn-primary" data-g="connect">${icon('cloud', 14)}Conectar Google Calendar</button> <span class="small dim">claude.ai te pedirá permiso la primera vez.</span>
    ${g.errors?.length ? `<details style="margin-top:10px"><summary class="small" style="color:var(--warn)">Errores recientes</summary>${g.errors.map((e) => `<div class="small dim">${fmtDateTime(e.t)} · ${esc(e.msg)}</div>`).join('')}</details>` : ''}`;
  return `<div class="cap-box"><div>Estado<br><b style="color:${s.state === 'error' ? 'var(--danger)' : s.state === 'ok' ? 'var(--ok)' : 'inherit'}">${esc(s.label)}</b></div><div>Última sincronización<br><b>${g.lastSync ? fmtRel(g.lastSync) : 'nunca'}</b></div><div>Permiso del conector<br><b id="perm-st">${esc(permState)}</b></div><div>Eventos en caché<br><b>${store.col('gcal').loaded ? store.col('gcal').all().length : '…'}</b></div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"><button class="btn btn-primary" data-g="sync">${icon('refresh', 14)}Sincronizar ahora</button>${s.state === 'error' ? `<button class="btn" data-g="retry">${icon('refresh', 14)}Reintentar conexión</button>` : ''}<button class="btn" data-g="reload">${icon('calendar', 14)}Actualizar lista de calendarios</button><button class="btn btn-danger" data-g="disconnect">Desconectar</button></div>
    <div class="lbl">Calendarios (los marcados se sincronizan y son las capas del Calendario). Los calendarios nuevos de tu Google se añaden solos.</div>
    <div class="list-card" style="margin-bottom:12px">${g.calendars.map((c) => `<div class="row" style="cursor:default"><input type="checkbox" data-gsel="${esc(c.id)}" ${c.selected ? 'checked' : ''} aria-label="Sincronizar ${esc(c.name)}"><div class="grow"><div class="t">${esc(c.name)}</div><div class="s">${c.accessRole ? ({ owner: 'Propietario · lectura y escritura', writer: 'Lectura y escritura', reader: 'Solo lectura', freeBusyReader: 'Solo disponibilidad' }[c.accessRole] || esc(c.accessRole)) : 'Permisos: se comprueban al sincronizar'}${c.id === g.defaultCal ? ' · calendario por defecto' : ''}</div></div><input type="color" class="input" data-gcolor="${esc(c.id)}" value="${esc(cats().find((k) => k.gcal === c.id)?.color || c.color || '#8ea2ff')}" style="width:40px;height:28px;padding:2px" title="Color en el calendario" ${c.selected ? '' : 'disabled'}></div>`).join('')}</div>
    <div class="form-grid">
      ${row('Calendario por defecto para eventos nuevos', `<select class="input" data-gdef>${gcal.writableCalendars().map((c) => `<option value="${esc(c.id)}" ${c.id === g.defaultCal ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`)}
      ${row('Frecuencia mientras la app está abierta', `<select class="input" data-gint>${[[60000, 'Cada minuto'], [180000, 'Cada 3 min'], [300000, 'Cada 5 min'], [900000, 'Cada 15 min']].map(([v, l]) => `<option value="${v}" ${v === g.interval ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}
      ${row('Zona horaria', `<input class="input" data-tz value="${esc(tz)}" list="tz-list"><datalist id="tz-list">${['Europe/Madrid', 'Atlantic/Canary', 'Europe/London', 'Europe/Paris', 'America/New_York', 'America/Mexico_City', 'America/Bogota', 'America/Argentina/Buenos_Aires', 'UTC'].map((z) => `<option value="${z}">`).join('')}</datalist>`, 'Se usa al crear y modificar eventos en Google; el cambio de horario verano/invierno es automático.')}
    </div>
    <label class="check-row"><input type="checkbox" data-gauto ${g.auto ? 'checked' : ''}> Sincronización automática</label>
    <p class="small dim">Sin duplicados: cada evento se identifica por su ID de Google. Antes de modificar se comprueba si cambió en Google; mover o borrar eventos con invitados pide confirmación.</p>
    ${g.errors?.length ? `<details><summary class="small" style="color:var(--warn)">Errores de sincronización (${g.errors.length})</summary>${g.errors.map((e) => `<div class="small dim">${fmtDateTime(e.t)} · ${esc(e.msg)}</div>`).join('')}</details>` : ''}`;
}
async function readPerm() {
  try { const pm = await window.claude?.use?.('permissions'); const v = pm ? await pm.state('mcp:Google Calendar') : null; permState = { granted: 'concedido', prompt: 'se pedirá al usarlo', denied: 'denegado', unavailable: 'no disponible en esta vista' }[v] || (v ? String(v) : 'no disponible en esta vista'); } catch { permState = 'no disponible en esta vista'; }
  const e = el?.querySelector('#perm-st'); if (e) e.textContent = permState;
}

// ---------- internal backups ----------
function backupsHtml() {
  const list = store.meta('backups', { list: [] }).list || [];
  const w = store.lastWeekly();
  return `<div class="banner" style="display:block"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b class="grow">Copias internas automáticas</b><button class="btn btn-sm" data-bk-now>${icon('download', 13)}Hacer copia ahora</button></div><div class="small muted" style="margin:4px 0 6px">Una copia semanal (se guardan las 4 últimas) y otra antes de cada actualización del formato de datos. Incluyen todos tus datos menos el texto extraído de PDFs/Word, que se vuelve a sacar del archivo. ${w ? 'Última semanal: ' + fmtDateTime(w.at) + '.' : 'La primera semanal se hará en unos segundos con la app abierta.'}</div>${list.slice().reverse().map((b) => `<div class="mini-row"><span class="grow">${esc(b.label)} · ${fmtDateTime(b.at)} · ${fmtBytes(b.size)}</span><button class="btn btn-sm" data-bk-dl="${esc(b.id)}">Descargar</button><button class="btn btn-sm btn-ghost" data-bk-rs="${esc(b.id)}">Restaurar</button></div>`).join('')}</div>`;
}

async function doExport() {
  toast('Preparando copia…', 'info', 1500);
  const data = await store.exportAll();
  const name = `second-brain-${new Date().toISOString().slice(0, 10)}.json`;
  saveFile(name, JSON.stringify(data), 'application/json');
  store.setMeta('backup', { last: Date.now() });
}
function doImport() {
  const i = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
  i.onchange = async () => {
    const f = i.files?.[0];
    if (!f) return;
    if (f.size > 100 * 1048576) return toast('Archivo demasiado grande.', 'error');
    let data;
    try { data = JSON.parse(await f.text()); store.validateBackup(data); } catch (e) { return toast(e.message || 'Archivo no válido', 'error', 5000); }
    const n = Object.values(data.kinds).reduce((a, x) => a + (Array.isArray(x) ? x.length : 0), 0);
    const { value } = await modal({ title: 'Importar copia', body: `<p class="muted">Copia del ${esc(data.exportedAt?.slice(0, 10) || '?')} con ${n} registros.</p><p class="small muted"><b>Combinar</b> añade y actualiza sin borrar lo que ya tienes. <b>Reemplazar</b> borra los datos actuales de las colecciones incluidas.</p>`, actions: [{ label: 'Cancelar', value: null }, { label: 'Reemplazar', kind: 'danger', value: 'replace' }, { label: 'Combinar', kind: 'primary', value: 'merge' }] });
    if (!value) return;
    if (value === 'replace' && !(await confirmDialog('Se borrarán los datos actuales de esas colecciones. ¿Continuar?', { danger: true, ok: 'Reemplazar' }))) return;
    try { const k = await store.importAll(data, value); toast(`Importados ${k} registros`, 'ok'); setTimeout(() => location.reload(), 700); } catch (e) { toast(e.message || 'Error al importar', 'error', 6000); }
  };
  i.click();
}

// Clearly-labelled sample data; every record has demo:true and can be removed.
async function loadDemo() {
  if (!(await confirmDialog('Se añadirán unos pocos datos de ejemplo marcados como “demo” para que veas la app funcionando. Podrás eliminarlos con un clic.', { ok: 'Cargar demo' }))) return;
  const kinds = ['tasks', 'exams', 'notes', 'cards', 'mistakes', 'events'].filter((k) => store.kinds.has(k));
  await store.load(kinds);
  const sub = store.col('subjects').put({ id: uid('sj'), name: 'Biología (demo)', color: '#3fb68b', demo: true });
  const t0 = startOfDay();
  if (store.kinds.has('tasks')) {
    store.col('tasks').put({ title: 'Entregar práctica de laboratorio (demo)', status: 'todo', priority: 'high', due: t0 + 2 * DAY + 12 * 3600000, estimate: 90, subjectId: sub.id, subtasks: [{ id: uid('st'), title: 'Redactar resultados', done: false }], demo: true });
    store.col('tasks').put({ title: 'Leer tema 4 (demo)', status: 'doing', priority: 'med', due: t0 + DAY + 12 * 3600000, estimate: 45, subjectId: sub.id, subtasks: [], demo: true });
  }
  if (store.kinds.has('exams')) store.col('exams').put({ title: 'Parcial de Biología (demo)', date: t0 + 9 * DAY + 12 * 3600000, subjectId: sub.id, topics: [{ id: uid('tp'), name: 'La célula', difficulty: 3, mastery: 0.3 }, { id: uid('tp'), name: 'Genética mendeliana', difficulty: 5, mastery: 0 }], demo: true });
  if (store.kinds.has('notes')) store.col('notes').put({ title: 'Mitosis (demo)', body: '## Fases\n- [x] Profase\n- [ ] Metafase\n- [ ] Anafase\n- [ ] Telofase\n\nRelacionado: [[Meiosis (demo)]]', tags: ['demo'], folder: 'Biología', demo: true });
  if (store.kinds.has('cards')) for (const [f, b] of [['¿Qué orgánulo produce ATP?', 'La mitocondria'], ['La {{membrana plasmática}} regula el paso de sustancias.', '']]) store.col('cards').put({ type: b ? 'qa' : 'cloze', front: f, back: b, subjectId: sub.id, topic: 'La célula', demo: true, srs: { due: 0, interval: 0, ease: 2.5, reps: 0, lapses: 0, last: 0 } });
  if (store.kinds.has('mistakes')) store.col('mistakes').put({ question: '¿En qué fase se separan las cromátidas hermanas? (demo)', mine: 'Metafase', correct: 'Anafase', explanation: 'En metafase se alinean; en anafase se separan.', category: 'confusion', subjectId: sub.id, topic: 'Mitosis', count: 2, state: 'new', lastAt: Date.now(), demo: true });
  setPrefs({ demoData: true });
  toast('Datos de demostración cargados', 'ok');
  render();
}
async function deleteDemo() {
  if (!(await confirmDialog('Se eliminarán todos los registros marcados como demo.', { danger: true, ok: 'Eliminar demo' }))) return;
  await store.load([...store.kinds].filter((k) => k !== 'texts'));
  let n = 0;
  for (const c of store.cols.values()) for (const x of [...c.map.values()]) if (x.demo) { c.remove(x.id); n++; }
  setPrefs({ demoData: false });
  toast(`${n} registros de demostración eliminados`, 'ok');
  render();
}

function wire() {
  on(el, 'click', '[data-pane]', (e, b) => goPane(b.dataset.pane));
  on(el, 'input', '#st-q', (e, i) => { query = i.value; el.querySelector('.st-list').innerHTML = sideList(); });
  on(el, 'keydown', '#st-q', (e, i) => { if (e.key === 'Enter') { const first = PANES.find(matches); if (first) { query = ''; goPane(first.id); } } });
  on(el, 'click', '[data-ap]', (e, b) => {
    const k = b.dataset.ap, v = b.dataset.v;
    if (k === 'theme') setPrefs({ theme: v });
    else if (k === 'fx') setAppearance({ fx: v, blur: FX[v].blur, motion: FX[v].motion });
    else setAppearance({ [k]: k === 'hour12' ? v === '1' : v });
    render();
  });
  on(el, 'input', '[data-range]', (e, r) => { const s = document.documentElement.style; if (r.dataset.range === 'blur') s.setProperty('--blur', r.value + 'px'); else s.setProperty('--win-alpha', r.value); });
  on(el, 'change', '[data-range]', (e, r) => setAppearance({ [r.dataset.range]: Number(r.value) }));
  on(el, 'change', '[data-apc]', (e, c) => setAppearance({ [c.dataset.apc]: c.checked }));
  on(el, 'change', '[data-show]', (e, c) => setAppearance({ show: { ...appearance().show, [c.dataset.show]: c.checked } }));
  on(el, 'click', '[data-g]', async (e, b) => {
    const a = b.dataset.g;
    b.disabled = true;
    try {
      if (a === 'reload') { const before = gcal.meta().calendars.length; const list = await gcal.refreshCalendars(); await gcal.syncNow(); toast(list.length > before ? `${list.length - before} calendario(s) nuevo(s) añadido(s)` : `Lista actualizada: ${list.length} calendarios`, 'ok'); }
      else if (a === 'connect' || a === 'retry') { await gcal.connect(); toast('Google Calendar conectado y sincronizado', 'ok'); }
      if (a === 'sync') await gcal.syncNow();
      if (a === 'disconnect') { const { value } = await modal({ title: 'Desconectar Google Calendar', body: '<p class="muted">Se deja de sincronizar en esta app. Tu Google Calendar no cambia. Para revocar el acceso del conector, hazlo en claude.ai → Ajustes → Conectores.</p>', actions: [{ label: 'Cancelar', value: null }, { label: 'Desconectar y borrar la caché', kind: 'danger', value: 'purge' }, { label: 'Desconectar', kind: 'primary', value: 'keep' }] }); if (value) { await gcal.disconnect({ purge: value === 'purge' }); toast('Google Calendar desconectado'); } }
    } catch (err) { toast(err?.msg || (await import('../core/connectors.js')).connectorError(err, 'Google Calendar'), 'error', 7000); }
    render();
  });
  on(el, 'change', '[data-gsel]', (e, c) => { gcal.setCalendar(c.dataset.gsel, { selected: c.checked }); if (c.checked) gcal.syncNow({ quiet: true }); });
  on(el, 'change', '[data-gcolor]', (e, s) => gcal.setCalendar(s.dataset.gcolor, { color: s.value }));
  on(el, 'change', '[data-gdef]', (e, s) => store.setMeta('gcal', { defaultCal: s.value }));
  on(el, 'click', '[data-m=copy]', async () => { await copyText(ARTIFACT_URL); toast('Enlace copiado: pégalo en Safari en el iPhone', 'ok'); });
  on(el, 'change', '[data-ph]', async (e, s) => {
    store.setMeta('phoneAlerts', { [s.dataset.ph]: s.value.split(',').map(Number) });
    if (gcal.phone().on) { const n = await gcal.applyPhoneAlerts({ limit: 20 }).catch(() => 0); toast(n ? `Avisos actualizados en ${n} evento(s)` : 'Guardado', 'ok'); }
    render();
  });
  on(el, 'change', '[data-ph-on]', async (e, c) => {
    if (c.checked) {
      const n = gcal.phoneCandidates().length;
      if (!(await confirmDialog(`Se añadirán recordatorios de Google Calendar a ${n} examen(es) y deberes de tus calendarios (próximos 60 días) y a los nuevos que vayan apareciendo. Te llegarán como notificación al iPhone a través de la app Google Calendar. ¿Activar?`, { title: 'Avisos al móvil', ok: 'Activar' }))) { c.checked = false; return; }
      store.setMeta('phoneAlerts', { on: true });
      c.disabled = true;
      try { const done = await gcal.applyPhoneAlerts({ limit: 30 }); toast(`Avisos puestos en ${done} evento(s)`, 'ok'); } catch (err) { toast(err?.msg || 'No se pudieron poner los avisos', 'error'); }
    } else {
      const k = Object.keys(gcal.phone().applied || {}).length;
      if (k && await confirmDialog(`¿Quitar también los avisos que puse en ${k} evento(s)? (vuelven a los avisos por defecto de su calendario)`, { title: 'Desactivar avisos', ok: 'Quitar avisos' })) { const n = await gcal.removePhoneAlerts(); toast(`Avisos quitados de ${n} evento(s)`, 'ok'); }
      else store.setMeta('phoneAlerts', { on: false });
    }
    render();
  });
  on(el, 'change', '[data-gint]', (e, s) => { store.setMeta('gcal', { interval: Number(s.value) }); gcal.startAuto(); });
  on(el, 'change', '[data-gauto]', (e, c) => { store.setMeta('gcal', { auto: c.checked }); c.checked ? gcal.startAuto() : gcal.stopAuto(); });
  on(el, 'change', '[data-tz]', (e, i) => { try { new Intl.DateTimeFormat('es', { timeZone: i.value }); setCalMeta({ tz: i.value }); toast('Zona horaria guardada', 'ok'); } catch { toast('Zona horaria no válida (ej. Europe/Madrid)', 'error'); i.value = calMeta().tz; } });
  on(el, 'click', '[data-bk-now]', async (e, b) => { b.disabled = true; try { await store.weeklyBackup({ force: true }); toast('Copia guardada', 'ok'); render(); } catch (err) { toast('No se pudo guardar la copia: ' + (err?.message || err), 'error'); b.disabled = false; } });
  on(el, 'click', '[data-bk-dl]', async (e, b) => { const d = await store.readSnapshot(b.dataset.bkDl); if (d) saveFile(`copia-interna-${b.dataset.bkDl}.json`, JSON.stringify(d), 'application/json'); });
  on(el, 'click', '[data-bk-rs]', async (e, b) => { if (!(await confirmDialog('Se combinarán los datos de esta copia con los actuales (no se borra nada que no esté en la copia).', { ok: 'Restaurar' }))) return; const d = await store.readSnapshot(b.dataset.bkRs); if (d) { const n = await store.importAll(d, 'merge'); toast(`Restaurados ${n} registros`, 'ok'); setTimeout(() => location.reload(), 700); } });
  offs2.push(bus.on('gcal:status', () => el?.isConnected && !el.querySelector('input:focus,select:focus') && render()));
  const saveName = debounce((v) => setPrefs({ name: v }), 500);
  on(el, 'input', '#s-name', (e, i) => saveName(i.value.trim()));
  on(el, 'click', '[data-theme-set]', (e, b) => { setPrefs({ theme: b.dataset.themeSet }); render(); });
  on(el, 'click', '[data-accent]', (e, b) => { setPrefs({ accent: b.dataset.accent }); render(); });
  on(el, 'change', '#s-accent', (e, i) => { setPrefs({ accent: i.value }); render(); });
  on(el, 'click', '[data-q]', (e, b) => { setPrefs({ aiQuality: b.dataset.q }); render(); });
  on(el, 'click', '[data-slang]', (e, b) => { setDefaultStudyLang(b.dataset.slang); render(); });
  on(el, 'click', '[data-subj]', async (e, b) => {
    const s = store.col('subjects').get(b.dataset.subj);
    const { value } = await modal({ title: 'Asignatura', body: `<div class="form-grid"><div class="field"><label class="lbl" for="sj-n">Nombre</label><input class="input" id="sj-n" value="${esc(s.name)}"></div><div class="field"><label class="lbl" for="sj-c">Color</label><input class="input" type="color" id="sj-c" value="${esc(s.color)}"></div></div>`, actions: [{ label: 'Eliminar', kind: 'danger', value: 'delete' }, { label: 'Cancelar', value: null }, { label: 'Guardar', kind: 'primary', value: (w) => ({ name: w.querySelector('#sj-n').value.trim(), color: w.querySelector('#sj-c').value }) }] });
    if (value === 'delete') { if (await confirmDialog('Se eliminará la asignatura. Los elementos que la usan quedarán sin asignatura.', { danger: true, ok: 'Eliminar' })) store.col('subjects').remove(s.id); }
    else if (value?.name) store.col('subjects').patch(s.id, value);
    render();
  });
  on(el, 'click', '[data-a]', async (e, b) => {
    const a = b.dataset.a;
    if (a === 'export') doExport();
    if (a === 'import') doImport();
    if (a === 'demo') loadDemo();
    if (a === 'demo-del') deleteDemo();
    if (a === 'new-subject') { await createSubject(); render(); }
  });
}

export default {
  async mount(root, c) { el = root; ctx = c; await store.load('gcal').catch(() => {}); wire(); render(); readPerm(); if (c.params?.section) goPane(c.params.section); offPrefs = bus.on('prefs', () => el.isConnected && !el.contains(document.activeElement?.closest?.('#s-name') || null) && render()); if (c.params?.action === 'export') doExport(); },
  onParams(p) { if (p.action === 'export') doExport(); if (p.section) goPane(p.section); },
  unmount() { offPrefs?.(); offPrefs = null; offs2.forEach((f) => f()); offs2.length = 0; },
};
