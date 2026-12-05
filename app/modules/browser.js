// Navegador — a Safari/Google-like start page + Claude as a browsing agent.
//  · In the Claude DESKTOP app the page drives the app's real built-in browser through the
//    `host:claude_browser` MCP server (preview_start opens a tab and returns its tabId; navigate and
//    get_page_text act on that tab). The person sees and can use that browser pane themselves.
//  · Everywhere else (phone, claude.ai in a browser) host calls are unavailable: searches and links
//    open in a real browser tab, and «Preguntar a Claude» opens a Claude chat with web search.
// Claude only READS pages here (no forms, no sign-ins, no purchases). History/saved in kind 'browse'.
import { store } from '../core/store.js';
import { icon } from '../core/icons.js';
import { on, toast } from '../core/ui.js';
import { esc, bus, fmtRel, uid } from '../core/util.js';
import { getMcp } from '../core/connectors.js';
import { renderMarkdown } from '../core/markdown.js';

const HOST = 'host:claude_browser';
const col = () => store.col('browse');
const FAVS = [
  ['Google', 'https://www.google.com', '#4285f4'], ['YouTube', 'https://www.youtube.com', '#ff3b30'], ['Gmail', 'https://mail.google.com', '#ea4335'],
  ['Classroom', 'https://classroom.google.com', '#1e8e3e'], ['Drive', 'https://drive.google.com', '#f9ab00'], ['Wikipedia', 'https://es.wikipedia.org', '#8e8e93'],
  ['Traductor', 'https://translate.google.com', '#1a73e8'], ['Maps', 'https://maps.google.com', '#34a853'],
];
let el, offs = [];
const st = { mode: 'checking', tab: null, url: '', page: null, busy: false, steps: [], answer: '', sources: [], q: '', ask: true, ctrl: null, history: [], hi: -1 };

const google = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}&hl=es`;
const looksUrl = (s) => /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(s.trim()) && !/\s/.test(s.trim());
const normUrl = (s) => (/^https?:\/\//i.test(s.trim()) ? s.trim() : 'https://' + s.trim());
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const favs = () => store.meta('browserFavs', { list: null }).list || FAVS;

// ---------- host browser (desktop app only) ----------
let mcp = null;
async function detect() {
  mcp = await getMcp();
  if (!mcp) return (st.mode = 'web');
  // outside the desktop app listTools() omits host servers (and calls reject server_not_connected)
  try { const r = await mcp.listTools(HOST); st.mode = (r?.servers || []).some((s) => s.server === HOST) ? 'desktop' : 'web'; } catch { st.mode = 'web'; }
}
const textOf = (res) => { const p = res?.payload; if (typeof p === 'string') return p; if (p && typeof p === 'object') return p.text || p.content || JSON.stringify(p); return (res?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n'); };
async function hcall(tool, input) { return mcp.callTool(HOST, tool, input); }
async function openInBrowser(url) {
  if (st.tab) { try { await hcall('navigate', { url, tabId: st.tab }); return; } catch { st.tab = null; } }
  const r = await hcall('preview_start', { url });
  const p = r?.payload; const t = (p && typeof p === 'object' && (p.tabId ?? p.tab_id ?? p.id)) || (String(textOf(r)).match(/tab[_ ]?id["'\s:=]+["']?([\w-]+)/i) || [])[1];
  st.tab = t ?? null;
}
async function readPage() {
  const r = await hcall('get_page_text', st.tab != null ? { tabId: st.tab } : {});
  return String(textOf(r) || '').trim();
}

// ---------- history ----------
function remember(kind, q, extra = {}) {
  const items = col().all().filter((x) => x.kind === 'hist').sort((a, b) => b.at - a.at);
  const dup = items.find((x) => x.q === q); if (dup) col().remove(dup.id);
  col().put({ id: uid('bh'), kind: 'hist', type: kind, q, at: Date.now(), ...extra });
  for (const old of items.slice(40)) col().remove(old.id);
}

// ---------- actions ----------
async function go(input) {
  const s = String(input || '').trim(); if (!s) return;
  const url = looksUrl(s) ? normUrl(s) : google(s);
  if (st.ask && !looksUrl(s)) return askClaude(s);
  remember(looksUrl(s) ? 'url' : 'search', s);
  if (st.mode !== 'desktop') { window.open(url, '_blank', 'noopener'); return; }
  st.busy = true; st.url = url; st.page = null; st.answer = ''; st.steps = [`Abriendo ${host(url)}…`]; render();
  try {
    await openInBrowser(url);
    st.history = [...st.history.slice(0, st.hi + 1), url]; st.hi = st.history.length - 1;
    await new Promise((r) => setTimeout(r, 900));
    const text = await readPage();
    st.page = { url, title: (text.split('\n').find((l) => l.trim().length > 3) || host(url)).slice(0, 90), text: text.slice(0, 40000) };
  } catch (e) { toast(errText(e), 'error', 6000); }
  st.busy = false; st.steps = []; render();
}
function errText(e) {
  const c = e?.code;
  if (c === 'server_not_connected') return 'El navegador integrado solo funciona abriendo Second Brain en la app de Claude para ordenador.';
  if (c === 'cancelled') return 'Acción cancelada en la app de Claude.';
  if (c === 'not_granted' || c === 'denied') return 'No se dio permiso para usar el navegador de la app de Claude.';
  return e?.message || 'No se pudo usar el navegador.';
}
async function askClaude(q) {
  remember('ask', q);
  if (st.mode !== 'desktop') {
    const prompt = `Busca en internet y respóndeme en español, claro y breve, citando las fuentes con enlace: ${q}`;
    window.open(`https://claude.ai/new?q=${encodeURIComponent(prompt)}`, '_blank', 'noopener');
    toast('Se abre Claude con búsqueda web. Cuando tengas la respuesta, puedes pegarla aquí para guardarla.', 'info', 6000);
    st.pasteFor = q; render(); return;
  }
  const sample = await window.claude?.use?.('sample');
  if (!sample) return toast('Claude no está disponible en esta vista.', 'error');
  st.busy = true; st.q = q; st.answer = ''; st.sources = []; st.page = null; st.steps = ['Pensando qué buscar…']; render();
  const visited = [];
  const step = (t) => { st.steps.push(t); const box = el?.querySelector('#nv-steps'); if (box) box.innerHTML = stepsHtml(); };
  const tools = [
    { name: 'buscar_en_google', description: 'Busca en Google en el navegador real y devuelve el texto de la página de resultados (títulos, enlaces y fragmentos).', inputSchema: { type: 'object', properties: { consulta: { type: 'string' } }, required: ['consulta'] },
      async execute({ consulta }) { step(`🔎 Buscando «${consulta}»`); const u = google(consulta); await openInBrowser(u); await new Promise((r) => setTimeout(r, 900)); st.url = u; return (await readPage()).slice(0, 7000); } },
    { name: 'abrir_pagina', description: 'Abre una URL en el navegador real y devuelve el texto de la página para leerla.', inputSchema: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
      async execute({ url }) { if (!/^https:\/\//i.test(url)) throw new Error('Solo enlaces https'); step(`📄 Leyendo ${host(url)}`); await openInBrowser(url); await new Promise((r) => setTimeout(r, 1100)); st.url = url; visited.push(url); return (await readPage()).slice(0, 9000); } },
  ];
  st.ctrl = new AbortController();
  try {
    const { text } = await sample(`Eres el navegador inteligente de un estudiante de 16 años. Pregunta: «${q}».
Usa las herramientas para buscar en Google y abrir 1–3 páginas fiables. Solo LEES: nunca rellenes formularios, inicies sesión ni compres nada.
Después responde en español, claro y bien organizado en Markdown (titulitos o listas si ayuda, máximo ~250 palabras).
Termina con una línea «Fuentes:» y las URLs que de verdad has abierto, una por línea.`, {
      tools, signal: st.ctrl.signal, modelTier: 'default', cache: false,
      onText: ({ text }) => { st.answer = text; const a = el?.querySelector('#nv-answer'); if (a) a.innerHTML = renderMarkdown(text.replace(/\n?Fuentes:[\s\S]*$/i, '')); },
    });
    const srcs = [...new Set([...(text.match(/https:\/\/[^\s)>\]]+/g) || []), ...visited])].slice(0, 6);
    st.answer = text.replace(/\n?Fuentes:[\s\S]*$/i, '').trim(); st.sources = srcs;
    col().put({ id: uid('br'), kind: 'research', q, answer: st.answer, sources: srcs, at: Date.now() });
  } catch (e) { if (e?.code !== 'cancelled' && e?.name !== 'AbortError') toast(e?.message || 'Claude no pudo completar la búsqueda.', 'error', 6000); }
  st.busy = false; st.steps = []; st.ctrl = null; render();
}
function saveNote(title, body) {
  store.load('notes').then(() => { store.col('notes').put({ title: String(title).slice(0, 120), body, tags: ['navegador'], folder: '' }); toast('Guardado en Notas', 'ok'); });
}

// ---------- view ----------
const stepsHtml = () => st.steps.map((s, i) => `<div class="nv-step ${i === st.steps.length - 1 && st.busy ? 'on' : ''}">${esc(s)}</div>`).join('');
const fav = ([name, url, color]) => `<button class="nv-fav" data-open="${esc(url)}"><span class="nv-fav-ic" style="--c:${esc(color)}">${esc(name[0])}</span><span>${esc(name)}</span></button>`;
function render() {
  if (!el?.isConnected) return;
  const hist = col().all().filter((x) => x.kind === 'hist').sort((a, b) => b.at - a.at).slice(0, 8);
  const saved = col().all().filter((x) => x.kind === 'research').sort((a, b) => b.at - a.at).slice(0, 6);
  const desk = st.mode === 'desktop';
  const showHome = !st.busy && !st.answer && !st.page;
  el.innerHTML = `<div class="nv">
    <div class="nv-bar">
      <div class="nv-nav"><button class="icon-btn" data-a="back" ${st.hi > 0 && desk ? '' : 'disabled'} title="Atrás">${icon('left', 16)}</button><button class="icon-btn" data-a="fwd" ${st.hi < st.history.length - 1 && desk ? '' : 'disabled'} title="Adelante">${icon('right', 16)}</button><button class="icon-btn" data-a="home" title="Inicio">${icon('home', 16)}</button></div>
      <form class="nv-addr" data-f="addr"><span class="nv-lock">${icon(st.url ? 'shield' : 'search', 14)}</span><input name="q" autocomplete="off" placeholder="${st.ask ? 'Pregunta o escribe una web' : 'Busca o escribe una dirección'}" value="${esc(st.url && !st.ask ? st.url : '')}"></form>
      <button class="nv-mode ${st.ask ? 'on' : ''}" data-a="mode" title="Cambiar entre Google y Claude">${icon('wand', 14)}<span>${st.ask ? 'Claude' : 'Google'}</span></button>
    </div>
    <div class="nv-body">
      ${showHome ? `<div class="nv-home">
        <div class="nv-logo"><span>Navegador</span><small>${desk ? 'conectado al navegador de la app de Claude' : 'Google y Claude, a un toque'}</small></div>
        <form class="nv-search" data-f="main"><span class="nv-search-ic">${icon(st.ask ? 'wand' : 'search', 20)}</span><input name="q" autocomplete="off" placeholder="${st.ask ? 'Pregúntale a Claude…' : 'Buscar en Google o escribir una URL'}"><button class="nv-go" title="Buscar">${icon('right', 18)}</button></form>
        <div class="nv-seg seg"><button class="${!st.ask ? 'on' : ''}" data-a="g">${icon('search', 13)} Google</button><button class="${st.ask ? 'on' : ''}" data-a="c">${icon('wand', 13)} Preguntar a Claude</button></div>
        <div class="nv-favs">${favs().map(fav).join('')}</div>
        ${hist.length ? `<div class="nv-sec"><div class="nv-sec-h">Recientes</div><div class="nv-chips">${hist.map((h) => `<button class="nv-chip" data-redo="${esc(h.q)}" data-type="${esc(h.type)}">${icon(h.type === 'ask' ? 'wand' : h.type === 'url' ? 'globe' : 'search', 12)}${esc(h.q.length > 38 ? h.q.slice(0, 37) + '…' : h.q)}</button>`).join('')}</div></div>` : ''}
        ${saved.length ? `<div class="nv-sec"><div class="nv-sec-h">Investigaciones guardadas</div>${saved.map((r) => `<button class="nv-saved glass-card" data-res="${esc(r.id)}"><b>${esc(r.q)}</b><small>${fmtRel(r.at)} · ${r.sources?.length || 0} fuentes</small></button>`).join('')}</div>` : ''}
        ${!desk ? `<p class="nv-note">${icon('info', 13)} En la <b>app de Claude para ordenador</b> este navegador es de verdad: Claude abre las webs, las lee por ti y tú puedes usarlo también. En el móvil, las búsquedas se abren en tu navegador y «Preguntar a Claude» abre un chat de Claude con búsqueda web.</p>` : ''}
        ${st.pasteFor ? `<div class="nv-paste glass-card"><div class="nv-sec-h">Guardar la respuesta de Claude</div><textarea id="nv-paste" placeholder="Pega aquí la respuesta de Claude sobre «${esc(st.pasteFor)}»"></textarea><div style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-primary btn-sm" data-a="savepaste">${icon('note', 13)}Guardar en Notas</button><button class="btn btn-sm btn-ghost" data-a="nopaste">Ahora no</button></div></div>` : ''}
      </div>` : ''}
      ${st.busy || st.answer ? `<div class="nv-result">
        <div class="nv-q"><span class="nv-q-ic">${icon('wand', 16)}</span><h2>${esc(st.q || host(st.url))}</h2></div>
        ${st.busy ? `<div class="nv-steps" id="nv-steps">${stepsHtml()}</div><button class="btn btn-sm" data-a="stop">${icon('stop', 13)}Parar</button>` : ''}
        <article class="nv-answer prose" id="nv-answer">${renderMarkdown(st.answer || '')}</article>
        ${!st.busy && st.sources.length ? `<div class="nv-sources">${st.sources.map((u) => `<a class="nv-src glass-card" href="${esc(u)}" target="_blank" rel="noopener noreferrer"><span class="nv-fav-ic sm" style="--c:#8ea2ff">${esc(host(u)[0] || '?')}</span><span><b>${esc(host(u))}</b><small>${esc(u.length > 60 ? u.slice(0, 59) + '…' : u)}</small></span></a>`).join('')}</div>` : ''}
        ${!st.busy && st.answer ? `<div class="nv-actions"><button class="btn btn-sm btn-primary" data-a="note">${icon('note', 13)}Guardar en Notas</button><button class="btn btn-sm" data-a="home">${icon('search', 13)}Nueva búsqueda</button></div>` : ''}
      </div>` : ''}
      ${st.page && !st.answer ? `<div class="nv-reader">
        <div class="nv-reader-h"><span class="nv-fav-ic sm" style="--c:#8ea2ff">${esc(host(st.page.url)[0] || '?')}</span><div><b>${esc(st.page.title)}</b><small>${esc(host(st.page.url))} · vista de lectura · la página completa está en el navegador de la app</small></div></div>
        <div class="nv-actions"><button class="btn btn-sm btn-primary" data-a="summ">${icon('wand', 13)}Resumir con Claude</button><button class="btn btn-sm" data-a="notepage">${icon('note', 13)}Guardar en Notas</button><a class="btn btn-sm" href="${esc(st.page.url)}" target="_blank" rel="noopener noreferrer">${icon('link', 13)}Abrir fuera</a></div>
        <pre class="nv-text">${esc(st.page.text.slice(0, 12000))}</pre></div>` : ''}
    </div></div>`;
}

export default {
  async mount(root) {
    el = root;
    await store.load('browse').catch(() => {});
    render();
    detect().then(render);
    on(el, 'submit', 'form[data-f]', (e, f) => { e.preventDefault(); const q = f.q.value; f.q.value = ''; go(q); });
    on(el, 'click', '[data-open]', (e, b) => { const prev = st.ask; st.ask = false; go(b.dataset.open); st.ask = prev; });
    on(el, 'click', '[data-redo]', (e, b) => { const prev = st.ask; st.ask = b.dataset.type === 'ask'; go(b.dataset.redo); st.ask = prev; });
    on(el, 'click', '[data-res]', (e, b) => { const r = col().get(b.dataset.res); if (r) { st.q = r.q; st.answer = r.answer; st.sources = r.sources || []; st.page = null; render(); } });
    on(el, 'click', '[data-a]', async (e, b) => {
      const a = b.dataset.a;
      if (a === 'mode') st.ask = !st.ask;
      if (a === 'g') st.ask = false;
      if (a === 'c') st.ask = true;
      if (a === 'home') { st.answer = ''; st.page = null; st.url = ''; st.sources = []; }
      if (a === 'stop') st.ctrl?.abort();
      if (a === 'note') saveNote(st.q, `${st.answer}\n\n**Fuentes**\n${st.sources.map((u) => `- ${u}`).join('\n')}`);
      if (a === 'notepage' && st.page) saveNote(st.page.title, `${st.page.url}\n\n${st.page.text.slice(0, 20000)}`);
      if (a === 'summ' && st.page) return askClaude(`Resume esta página para un estudiante: ${st.page.url}`);
      if (a === 'savepaste') { const t = el.querySelector('#nv-paste')?.value.trim(); if (t) { saveNote(st.pasteFor, t); col().put({ id: uid('br'), kind: 'research', q: st.pasteFor, answer: t, sources: (t.match(/https:\/\/[^\s)>\]]+/g) || []).slice(0, 6), at: Date.now() }); } st.pasteFor = null; }
      if (a === 'nopaste') st.pasteFor = null;
      if ((a === 'back' || a === 'fwd') && st.mode === 'desktop') { st.hi += a === 'back' ? -1 : 1; const u = st.history[st.hi]; if (u) { st.busy = true; render(); try { await openInBrowser(u); await new Promise((r) => setTimeout(r, 800)); const t = await readPage(); st.url = u; st.page = { url: u, title: (t.split('\n').find((l) => l.trim().length > 3) || host(u)).slice(0, 90), text: t.slice(0, 40000) }; } catch (err) { toast(errText(err), 'error'); } st.busy = false; } }
      render();
    });
    offs.push(bus.on('store:change', ({ kind }) => { if (kind === 'browse' && !st.busy) render(); }));
  },
  onParams(p) { if (p.q) go(p.q); },
  unmount() { st.ctrl?.abort(); offs.forEach((f) => f()); offs = []; },
};
