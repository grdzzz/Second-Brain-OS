// Knowledge library: documents, folders, subjects, tags, favourites, trash,
// previews, relations and duplicate detection. Files are processed once.
import { store } from '../core/store.js';
import { registry } from '../core/registry.js';
import { icon } from '../core/icons.js';
import { on, toast, modal, popMenu, confirmDialog, promptDialog, formDialog, empty, virtualList, scheduler, saveFile } from '../core/ui.js';
import { esc, fmtRel, fmtBytes, debounce, norm, bus, uid } from '../core/util.js';
import { addFiles, ocrDoc, ACCEPT, docText } from '../core/docs.js';
import { errorText, status as aiStatus } from '../core/ai.js';
import { subjects, subjectChip, subjectPairs, createSubject, subjectColor } from '../core/subjects.js';

const docs = () => store.col('docs');
const folders = () => store.col('folders');
let el, ctx, offs = [];
const st = { filter: 'all', q: '', view: 'list', sort: 'recent', showAside: false };
try { Object.assign(st, JSON.parse(localStorage.getItem('sb-lib') || '{}'), { q: '', showAside: false }); } catch {}
const persist = () => { try { localStorage.setItem('sb-lib', JSON.stringify({ view: st.view, sort: st.sort, filter: st.filter })); } catch {} };

const KIND_ICON = { pdf: 'file', docx: 'file', image: 'image', text: 'note', paste: 'copy' };
const KIND_LABEL = { pdf: 'PDF', docx: 'Word', image: 'Imagen', text: 'Texto', paste: 'Pegado' };

function dupGroups() {
  const by = new Map();
  for (const d of docs().all()) { const k = d.hash || `${norm(d.name)}|${d.chars}`; by.set(k, [...(by.get(k) || []), d]); }
  return [...by.values()].filter((g) => g.length > 1);
}

function filtered() {
  const f = st.filter;
  let list = f === 'trash' ? docs().trashed() : docs().all();
  if (f === 'fav') list = list.filter((d) => d.fav);
  else if (f === 'loose') list = list.filter((d) => !d.folderId && !d.subjectId);
  else if (f === 'ocr') list = list.filter((d) => d.status === 'needs_ocr');
  else if (f === 'dups') list = dupGroups().flat();
  else if (f.startsWith('folder:')) { const ids = descendants(f.slice(7)); list = list.filter((d) => ids.has(d.folderId)); }
  else if (f.startsWith('subject:')) list = list.filter((d) => d.subjectId === f.slice(8));
  else if (f.startsWith('tag:')) list = list.filter((d) => (d.tags || []).includes(f.slice(4)));
  if (st.q) { const q = norm(st.q); list = list.filter((d) => norm(d.name + ' ' + (d.tags || []).join(' ')).includes(q)); }
  const s = { recent: (a, b) => (b.lastUsedAt || b.updatedAt) - (a.lastUsedAt || a.updatedAt), name: (a, b) => a.name.localeCompare(b.name), size: (a, b) => (b.words || 0) - (a.words || 0), created: (a, b) => b.createdAt - a.createdAt };
  return list.sort(s[st.sort] || s.recent);
}
function descendants(id) {
  const out = new Set([id]);
  let grew = true;
  while (grew) { grew = false; for (const f of folders().all()) if (out.has(f.parentId) && !out.has(f.id)) { out.add(f.id); grew = true; } }
  return out;
}

function treeHtml() {
  const all = docs().all();
  const cnt = (fn) => all.filter(fn).length;
  const item = (key, ic, label, n, extra = '') => `<a class="${st.filter === key ? 'on' : ''}" data-f="${esc(key)}">${ic}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(label)}</span>${extra}<span class="cnt">${n ?? ''}</span></a>`;
  const fol = (parent, depth) => folders().all().filter((f) => (f.parentId || null) === parent).sort((a, b) => a.name.localeCompare(b.name))
    .map((f) => item('folder:' + f.id, `<span style="width:${depth * 12}px;flex:none"></span>${icon('folder', 15)}`, f.name, cnt((d) => descendants(f.id).has(d.folderId))) + fol(f.id, depth + 1)).join('');
  const tags = [...new Set(all.flatMap((d) => d.tags || []))].sort();
  const dups = dupGroups().length;
  return `<div class="aside-head"><h2>Biblioteca</h2><button class="icon-btn mobile-only" data-a="aside" title="Cerrar">${icon('x')}</button></div>
  <nav class="tree">
    ${item('all', icon('layers', 15), 'Todos', all.length)}
    ${item('fav', icon('star', 15), 'Favoritos', cnt((d) => d.fav))}
    ${item('loose', icon('inbox', 15), 'Sin clasificar', cnt((d) => !d.folderId && !d.subjectId))}
    ${cnt((d) => d.status === 'needs_ocr') ? item('ocr', icon('image', 15), 'Por transcribir', cnt((d) => d.status === 'needs_ocr')) : ''}
    ${dups ? item('dups', icon('copy', 15), 'Posibles duplicados', dups) : ''}
    <div class="nav-sec" style="display:flex;align-items:center">Carpetas<button class="icon-btn" style="margin-left:auto;width:22px;height:22px" data-a="new-folder" title="Nueva carpeta">${icon('plus', 13)}</button></div>
    ${fol(null, 0) || '<div class="dim small" style="padding:2px 16px">Sin carpetas</div>'}
    <div class="nav-sec" style="display:flex;align-items:center">Asignaturas<button class="icon-btn" style="margin-left:auto;width:22px;height:22px" data-a="new-subject" title="Nueva asignatura">${icon('plus', 13)}</button></div>
    ${subjects().map((s) => item('subject:' + s.id, `<i class="swatch" style="background:${esc(s.color)}"></i>`, s.name, cnt((d) => d.subjectId === s.id))).join('') || '<div class="dim small" style="padding:2px 16px">Sin asignaturas</div>'}
    ${tags.length ? `<div class="nav-sec">Etiquetas</div>${tags.map((t) => item('tag:' + t, icon('tag', 14), t, cnt((d) => (d.tags || []).includes(t)))).join('')}` : ''}
    <div style="height:8px"></div>
    ${item('trash', icon('trash', 15), 'Papelera', docs().trashed().length)}
  </nav>`;
}

// Finder-style document icon: a sheet with a folded corner and a coloured type band
const KIND_TINT = { pdf: '#ff453a', docx: '#0a84ff', image: '#30b0c7', text: '#8e8e93', paste: '#bf5af2' };
function docIcon(d, size = 56) {
  if (d.thumb) return `<span class="fi-thumb" style="width:${size}px;height:${size}px"><img src="${esc(d.thumb)}" alt=""></span>`;
  const c = KIND_TINT[d.kind] || '#8e8e93', lbl = (KIND_LABEL[d.kind] || 'DOC').slice(0, 5).toUpperCase();
  return `<svg class="fi-doc" viewBox="0 0 48 60" width="${size * 0.8}" height="${size}" aria-hidden="true"><path d="M6 2h26l12 12v42a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="#fbfbfd" stroke="#c7c7cc" stroke-width="1"/><path d="M32 2v10a2 2 0 0 0 2 2h10" fill="#e5e5ea" stroke="#c7c7cc" stroke-width="1"/><path d="M11 22h26M11 27h26M11 32h20" stroke="#d1d1d6" stroke-width="1.6" stroke-linecap="round"/><rect x="4" y="40" width="40" height="11" fill="${c}"/><text x="24" y="48.4" font-size="7.6" font-weight="700" fill="#fff" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,Inter,sans-serif" letter-spacing=".04em">${esc(lbl)}</text></svg>`;
}
function rowHtml(d) {
  return `<div class="row" data-open="${d.id}" style="height:52px">
    <span class="fi-row-ic">${docIcon(d, 30)}</span>
    <div class="grow"><div class="t">${esc(d.name)}</div><div class="s">${KIND_LABEL[d.kind] || ''} · ${d.status === 'needs_ocr' ? 'pendiente de transcribir' : (d.words || 0).toLocaleString('es') + ' palabras'} · ${fmtRel(d.lastUsedAt || d.updatedAt)}</div></div>
    <span class="hide-sm" style="display:flex;gap:4px">${subjectChip(d.subjectId)}${(d.tags || []).slice(0, 2).map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</span>
    ${st.filter === 'trash' ? `<button class="btn btn-sm" data-a="restore" data-id="${d.id}">${icon('restore', 13)}Restaurar</button><button class="btn btn-sm btn-danger" data-a="purge" data-id="${d.id}">Eliminar</button>`
      : `<button class="icon-btn ${d.fav ? 'on' : ''}" data-a="fav" data-id="${d.id}" title="Favorito">${icon('star', 15)}</button><button class="icon-btn" data-a="menu" data-id="${d.id}" title="Más">${icon('more', 15)}</button>`}
  </div>`;
}

function render() {
  el.innerHTML = `<div class="split ${st.showAside ? 'show-aside' : ''}"><aside id="lib-tree">${treeHtml()}</aside><section><div class="page" id="lib-main"></div></section></div>`;
  renderMain();
}

function renderMain() {
  const main = el.querySelector('#lib-main');
  if (!main) return;
  const list = filtered();
  const titles = { all: 'Todos los documentos', fav: 'Favoritos', loose: 'Sin clasificar', trash: 'Papelera', ocr: 'Por transcribir', dups: 'Posibles duplicados' };
  let title = titles[st.filter];
  if (!title) { const [k, id] = st.filter.split(':'); title = k === 'folder' ? folders().get(id)?.name : k === 'subject' ? subjects().find((s) => s.id === id)?.name : '#' + id; }
  main.innerHTML = `<div class="page-head"><div><h1>${esc(title || 'Biblioteca')}</h1><div class="sub">${list.length} documento${list.length === 1 ? '' : 's'}</div></div>
    <div class="actions"><button class="btn mobile-only" data-a="aside">${icon('folder', 15)}Carpetas</button>${st.filter === 'trash' && list.length ? `<button class="btn btn-danger" data-a="empty-trash">Vaciar papelera</button>` : `<button class="btn btn-primary" data-a="upload">${icon('upload', 15)}Subir</button>`}</div></div>
    <div class="lib-tools"><input class="input" id="lib-q" placeholder="Buscar por nombre o etiqueta…" value="${esc(st.q)}">
      <div class="seg"><button class="${st.view === 'list' ? 'on' : ''}" data-view="list" title="Lista">${icon('list', 14)}</button><button class="${st.view === 'grid' ? 'on' : ''}" data-view="grid" title="Cuadrícula">${icon('grid', 14)}</button></div>
      <select class="input" id="lib-sort" style="width:auto">${[['recent', 'Recientes'], ['name', 'Nombre'], ['size', 'Tamaño'], ['created', 'Fecha de subida']].map(([v, l]) => `<option value="${v}" ${st.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    ${st.filter !== 'trash' ? `<div class="dropzone" data-a="upload" id="lib-drop">${icon('upload', 18)}<div style="margin-top:4px">Arrastra archivos aquí · PDF, Word, imágenes, TXT, Markdown</div><div class="small dim" id="lib-status"></div></div>` : ''}
    <div id="lib-list"></div>`;
  const box = main.querySelector('#lib-list');
  if (!list.length) { box.innerHTML = st.filter === 'trash' ? empty('trash', 'La papelera está vacía') : empty('folder', st.q ? 'Sin resultados' : 'Aquí aún no hay documentos', st.q ? 'Prueba con otra búsqueda.' : 'Sube apuntes una vez y reutilízalos en resúmenes, flashcards y exámenes sin volver a procesarlos.'); return; }
  if (st.view === 'grid') {
    box.innerHTML = `<div class="doc-grid fi-grid">${list.slice(0, 400).map((d) => `<div class="doc-card fi" data-open="${d.id}" title="${esc(d.name)}"><div class="fi-ic">${docIcon(d, 64)}</div><div class="fi-name">${d.fav ? '★ ' : ''}${esc(d.name)}</div><div class="fi-meta">${KIND_LABEL[d.kind] || ''} · ${fmtRel(d.lastUsedAt || d.updatedAt)}</div></div>`).join('')}</div>${list.length > 400 ? '<p class="dim small">Mostrando 400. Usa la búsqueda o la vista de lista.</p>' : ''}`;
  } else if (list.length > 120) {
    const vl = virtualList(box, { rowH: 54, render: rowHtml });
    vl.update(list);
  } else box.innerHTML = `<div class="list-card">${list.map(rowHtml).join('')}</div>`;
}

async function upload(files) {
  if (!files?.length) return;
  const status = el.querySelector('#lib-status');
  const [k, id] = st.filter.split(':');
  const res = await addFiles([...files], { folderId: k === 'folder' ? id : null, subjectId: k === 'subject' ? id : null, onStatus: (t) => { if (status) status.textContent = t; } });
  if (status) status.textContent = '';
  const added = res.filter((r) => r.doc && !r.duplicate).length;
  const dup = res.filter((r) => r.duplicate).length;
  res.filter((r) => r.error).forEach((r) => toast(r.error, 'error', 5000));
  if (added) toast(`${added} documento${added > 1 ? 's' : ''} añadido${added > 1 ? 's' : ''}`, 'ok');
  if (dup) toast(`${dup} ya estaba${dup > 1 ? 'n' : ''} en la biblioteca (duplicado detectado).`, 'info', 4000);
}

async function openDoc(id) {
  const d = docs().get(id);
  if (!d) return;
  await store.load(['summaries', 'cards', 'quizzes'].filter((k) => store.kinds.has(k)));
  const rel = [
    ...(registry.enabled('summarizer') ? store.col('summaries').all().filter((s) => (s.docIds || []).includes(id)).map((s) => ({ ic: 'feather', t: (s.mode === 'resumen' ? 'Resumen: ' : 'Chuleta: ') + s.title, go: () => ctx.navigate('summaries', { conv: s.convId }) })) : []),
    ...(registry.enabled('flashcards') ? [store.col('cards').all().filter((c) => c.sourceDocId === id)].filter((a) => a.length).map((a) => ({ ic: 'cards', t: `${a.length} flashcards`, go: () => ctx.navigate('flashcards', { doc: id }) })) : []),
    ...(registry.enabled('exams') ? store.col('quizzes').all().filter((q) => (q.docIds || []).includes(id)).map((q) => ({ ic: 'exam', t: 'Examen: ' + q.title, go: () => ctx.navigate('exams', { id: q.id }) })) : []),
  ];
  const text = d.status === 'needs_ocr' ? '' : await docText(id);
  const blob = await store.getBlob(d.blobKey);
  const imgUrl = blob && d.kind === 'image' ? URL.createObjectURL(blob) : null;
  const canOcr = d.status === 'needs_ocr' || (d.kind === 'image' || d.kind === 'pdf');
  const { value } = await modal({
    title: d.name, wide: true,
    body: `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">${subjectChip(d.subjectId)}<span class="chip">${KIND_LABEL[d.kind] || d.kind}</span>${d.pages > 1 ? `<span class="chip">${d.pages} págs.</span>` : ''}<span class="chip">${(d.words || 0).toLocaleString('es')} palabras</span>${d.size ? `<span class="chip">${fmtBytes(d.size)}</span>` : ''}${d.ocr ? '<span class="chip accent">Transcrito con Claude</span>' : ''}${(d.tags || []).map((t) => `<span class="chip">#${esc(t)}</span>`).join('')}</div>
      ${imgUrl ? `<img src="${imgUrl}" alt="" style="max-height:40vh;border-radius:8px;margin-bottom:10px;display:block">` : ''}
      ${d.status === 'needs_ocr' ? `<div class="banner warn">${icon('image', 15)}<span>Este documento necesita transcripción (imagen o PDF escaneado). Se hace una sola vez con Claude y queda guardada.</span></div>` : `<div class="doc-preview">${esc(text.slice(0, 20000))}${text.length > 20000 ? '\n…' : ''}</div>`}
      ${rel.length ? `<h4 style="margin:14px 0 6px;font-size:13px">Relacionado</h4><div class="rows">${rel.map((r, i) => `<div class="row" data-rel="${i}">${icon(r.ic, 15)}<span class="grow">${esc(r.t)}</span>${icon('right', 14)}</div>`).join('')}</div>` : ''}
      <div id="ocr-out" class="small muted" style="margin-top:8px"></div>`,
    actions: [
      ...(registry.enabled('summarizer') ? [{ label: 'Crear chuleta', kind: d.status !== 'needs_ocr' ? 'primary' : undefined, value: 'cheat' }, { label: 'Crear resumen', value: 'sum' }] : []),
      ...(d.status === 'needs_ocr' ? [{ label: 'Transcribir con Claude', kind: 'primary', value: 'ocr' }] : []),
      ...(registry.enabled('flashcards') && d.status !== 'needs_ocr' ? [{ label: 'Flashcards', value: 'cards' }] : []),
      ...(registry.enabled('exams') && d.status !== 'needs_ocr' ? [{ label: 'Examen', value: 'exam' }] : []),
      ...(registry.enabled('retos') && d.status !== 'needs_ocr' ? [{ label: 'Retos', value: 'retos' }] : []),
      { label: 'Más…', value: 'more' },
    ],
    onMount: (w, close) => on(w, 'click', '[data-rel]', (e, r) => { close(null); rel[+r.dataset.rel].go(); }),
  });
  if (imgUrl) setTimeout(() => URL.revokeObjectURL(imgUrl), 1000);
  if (value === 'sum' || value === 'cheat') ctx.navigate('summaries', { docIds: [id], mode: value === 'sum' ? 'resumen' : 'chuleta' });
  if (value === 'cards') ctx.navigate('flashcards', { action: 'generate', docId: id });
  if (value === 'exam') ctx.navigate('exams', { action: 'new', docIds: [id] });
  if (value === 'retos') ctx.navigate('retos', { action: 'new', docIds: [id] });
  if (value === 'more') docMenu(el.querySelector(`[data-open="${id}"] [data-a=menu]`) || el.querySelector('#lib-main .page-head'), id);
  if (value === 'ocr') {
    if (!aiStatus().ready) return toast('Claude no está disponible en esta vista.', 'error');
    toast('Transcribiendo con Claude…', 'info', 2500);
    try { await ocrDoc(d); toast('Transcripción guardada', 'ok'); } catch (e) { toast(e.message && e.code === 'missing_blob' ? e.message : errorText(e), 'error', 6000); }
  }
}

function docMenu(anchor, id) {
  const d = docs().get(id);
  popMenu(anchor, [
    { icon: 'eye', label: 'Abrir', run: () => openDoc(id) },
    { icon: 'edit', label: 'Renombrar', run: async () => { const n = await promptDialog('Nombre', { value: d.name }); if (n) docs().patch(id, { name: n }); } },
    { icon: 'folder', label: 'Mover / clasificar', run: () => classify(id) },
    { icon: 'download', label: 'Descargar original', run: async () => { const b = await store.getBlob(d.blobKey); if (!b) return toast('El original solo está en el navegador donde se subió.', 'error'); saveFile(d.name.replace(/\.(jpe?g|png|webp|gif)$/i, '.jpg'), b); } },
    { icon: 'file', label: 'Descargar texto extraído', run: async () => saveFile(d.name.replace(/\.[^.]+$/, '') + '.txt', await docText(id) || ' ', 'text/plain') },
    '-',
    { icon: 'trash', label: 'Mover a la papelera', danger: true, run: () => { docs().trash(id); toast('Movido a la papelera', 'info', 4000, { label: 'Deshacer', run: () => docs().restore(id) }); } },
  ]);
}

async function classify(id) {
  const d = docs().get(id);
  const fopts = [['', 'Sin carpeta'], ...folders().all().map((f) => [f.id, f.name])];
  const v = await formDialog('Clasificar documento', [
    { id: 'folderId', label: 'Carpeta', type: 'select', value: d.folderId || '', options: fopts },
    { id: 'subjectId', label: 'Asignatura', type: 'select', value: d.subjectId || '', options: subjectPairs() },
    { id: 'tags', label: 'Etiquetas (separadas por comas)', value: (d.tags || []).join(', ') },
  ]);
  if (v) docs().patch(id, { folderId: v.folderId || null, subjectId: v.subjectId || null, tags: v.tags.split(',').map((t) => t.trim()).filter(Boolean) });
}

async function purge(id) {
  const d = docs().get(id);
  await store.delText(id); await store.delText('dg_' + id).catch(() => {});
  if (d?.blobKey) await store.delBlob(d.blobKey);
  docs().remove(id);
}

function wire() {
  const reMain = scheduler(() => { el.querySelector('#lib-tree').innerHTML = treeHtml(); renderMain(); });
  offs.push(bus.on('store:change', ({ kind }) => { if (kind === 'docs' || kind === 'folders' || kind === 'subjects') reMain(); }));
  on(el, 'input', '#lib-q', debounce((e) => { st.q = e.target.value; const pos = e.target.selectionStart; renderMain(); const i = el.querySelector('#lib-q'); i.focus(); i.selectionStart = i.selectionEnd = pos; }, 150));
  on(el, 'change', '#lib-sort', (e, s) => { st.sort = s.value; persist(); renderMain(); });
  on(el, 'click', '[data-view]', (e, b) => { st.view = b.dataset.view; persist(); renderMain(); });
  on(el, 'click', '[data-f]', (e, a) => { st.filter = a.dataset.f; st.showAside = false; persist(); render(); });
  on(el, 'click', '[data-open]', (e, r) => { if (e.target.closest('button')) return; openDoc(r.dataset.open); });
  on(el, 'click', '[data-a]', async (e, b) => {
    const id = b.dataset.id;
    switch (b.dataset.a) {
      case 'upload': { const i = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: ACCEPT }); i.onchange = () => upload(i.files); i.click(); break; }
      case 'aside': st.showAside = !st.showAside; el.querySelector('.split').classList.toggle('show-aside', st.showAside); break;
      case 'fav': docs().patch(id, { fav: !docs().get(id).fav }); break;
      case 'menu': docMenu(b, id); break;
      case 'restore': docs().restore(id); break;
      case 'purge': if (await confirmDialog('Se eliminará definitivamente el documento, su texto extraído y el archivo original guardado en este navegador.', { danger: true, ok: 'Eliminar' })) purge(id); break;
      case 'empty-trash': if (await confirmDialog(`Se eliminarán definitivamente ${docs().trashed().length} documentos.`, { danger: true, ok: 'Vaciar' })) for (const d of docs().trashed()) await purge(d.id); break;
      case 'new-folder': {
        const [k, cur] = st.filter.split(':');
        const n = await promptDialog(k === 'folder' ? 'Nueva subcarpeta' : 'Nueva carpeta', { placeholder: 'Nombre' });
        if (n) folders().put({ id: uid('fo'), name: n, parentId: k === 'folder' ? cur : null });
        break;
      }
      case 'new-subject': createSubject(); break;
    }
  });
  on(el, 'contextmenu', '[data-f^="folder:"]', async (e, a) => {
    e.preventDefault();
    const id = a.dataset.f.slice(7);
    const f = folders().get(id);
    popMenu(a, [
      { icon: 'edit', label: 'Renombrar carpeta', run: async () => { const n = await promptDialog('Nombre', { value: f.name }); if (n) folders().patch(id, { name: n }); } },
      { icon: 'trash', label: 'Eliminar carpeta', danger: true, run: async () => { if (!(await confirmDialog('Los documentos y subcarpetas pasarán a la carpeta superior. No se borra ningún documento.', { ok: 'Eliminar carpeta' }))) return; for (const d of docs().all().filter((x) => x.folderId === id)) docs().patch(d.id, { folderId: f.parentId || null }); for (const s of folders().all().filter((x) => x.parentId === id)) folders().patch(s.id, { parentId: f.parentId || null }); folders().remove(id); st.filter = 'all'; render(); } },
    ]);
  });
  // drag & drop
  el.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); el.querySelector('#lib-drop')?.classList.add('over'); } });
  el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.querySelector('#lib-drop')?.classList.remove('over'); });
  el.addEventListener('drop', (e) => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); el.querySelector('#lib-drop')?.classList.remove('over'); upload(e.dataTransfer.files); });
}

export default {
  mount(root, c) {
    el = root; ctx = c;
    render(); wire();
    this.onParams(c.params || {});
  },
  onParams(p) {
    if (p.action === 'upload') el.querySelector('[data-a=upload]')?.click();
    if (p.id) openDoc(p.id);
  },
  unmount() { offs.forEach((f) => f()); offs = []; },
};
