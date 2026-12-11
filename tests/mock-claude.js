// DEV/TEST ONLY — never published. Simulates the artifact runtime's `sample`
// capability so the UI flows can be exercised locally with Playwright.
// db/user/downloads resolve null (the app then uses IndexedDB + <a download>).
(() => {
  const calls = [];
  window.__mockCalls = calls;
  const summary = (n) => Array.from({ length: n }, (_, i) => `=== PÁGINA ${i + 1} DE ${n} ===\nTEMA ${i + 1}: concepto ${i + 1} = definición breve y compacta (p.${i + 1}) · relación → consecuencia importante\nDATOS: rack 19 pulgadas · 42U ≈ 1,8 m · 1U = 4,445 cm · cable UTP máx. 100 m (90 + 10)\nFASES: 1 cableado · 2 equipos de red · 3 software · 4 documentación\nE = m·c^2`).join('\n') + '\n=== NOTAS ===\n- Abreviaturas: → = produce.';
  const resumen = (tag = '') => `=== RESUMEN ===\n# Resumen: M5 Redes locales${tag}\n*UF1 Introducción a las redes locales · NF2*\n## PDF 1: Elementos de la instalación\n**Proyecto de instalación.** Instalar una red es seguir un orden.\n### Elementos físicos\n- **Rack (armario):** estantería metálica de **{{dato:19 pulgadas}}** de ancho; la altura se cuenta en {{termino:unidades U}}.\n- **Patch panel:** como la regleta de la pared, pero para la red. {{ojo:No confundir con el switch.}}\n### Subsistemas\n| Subsistema | Equivalente |\n|---|---|\n| Campus | Conecta edificios |\n| Vertical | La cañería principal |\n| Horizontal | Los ramales de cada planta |\n### Fases de un proyecto\n1. **Cableado:** poner el rack y tirar cables.\n2. **Equipos de red:** instalar y configurar.\n> **Idea para recordarlo:** el cableado estructurado es el plano que organiza los {{clave:carriles}} de la red.\n=== NOTAS ===\n- Errata en los apuntes corregida.`;
  async function sample(input, opts = {}) {
    const text0 = typeof input === 'string' ? input : input.map((m) => m.content).join('\n');
    calls.push({ input: text0.slice(0, 4000), len: text0.length, opts: { modelTier: opts.modelTier, model: opts.model, effort: opts.effort, images: opts.images?.length || 0 } });
    let out;
    if (window.__mockFail) { const f = window.__mockFail; window.__mockFail = null; throw f; }
    if ((opts.tools?.length || 0) > 16) throw Object.assign(new Error(`at most 16 tools per call (got ${opts.tools.length})`), { code: 'invalid_request' }); // real runtime limit
    if (opts.tools?.length && typeof input === 'string' && opts.tools.some((x) => x.name === 'buscar_en_google')) {
      const t = (n) => opts.tools.find((x) => x.name === n);
      const serp = await t('buscar_en_google').execute({ consulta: 'fotosíntesis' }, { signal: opts.signal });
      const page = await t('abrir_pagina').execute({ url: 'https://es.wikipedia.org/wiki/Fotos%C3%ADntesis' }, { signal: opts.signal });
      const txt = `## Fotosíntesis\n- Las plantas convierten luz en energía (${serp.length > 0 && page.length > 0 ? 'leído' : 'vacío'}).\n\nFuentes:\nhttps://es.wikipedia.org/wiki/Fotos%C3%ADntesis`;
      opts.onText?.({ text: txt, delta: txt }); return { text: txt, truncated: false, modelTierApplied: 'default' };
    }
    if (opts.tools?.length && Array.isArray(input)) {
      const last = input[input.length - 1].content;
      const t = (n) => opts.tools.find((x) => x.name === n);
      if (/crea|añade/i.test(last) && t('create_event')) { const r = await t('create_event').execute({ title: 'Sesión de inglés', date: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10), start_time: '17:00', end_time: '18:00', calendar: 'Tasks' }, { signal: opts.signal }); const txt = 'He creado la sesión: ' + JSON.stringify(r); opts.onText?.({ text: txt, delta: txt }); return { text: txt, truncated: false, modelTierApplied: 'default' }; }
      if (/pendiente|tengo/i.test(last) && t('list_events')) { const r = await t('list_events').execute({}, { signal: opts.signal }); const txt = 'Tienes ' + r.length + ' eventos.'; opts.onText?.({ text: txt, delta: txt }); return { text: txt, truncated: false, modelTierApplied: 'default' }; }
    }
    if (/Transcribe fielmente/.test(text0)) out = '[p.1]\nApuntes transcritos de prueba.';
    else if (/Condensa estos apuntes/.test(text0)) out = 'Texto condensado.';
    else if (/MODO CONVERSACIÓN/.test(text0)) {
      const last = typeof input === 'string' ? input : input[input.length - 1].content;
      out = /preguntas|compara|omitid|qué falta/i.test(last) ? '1. ¿Qué es el concepto 1?\n   - Respuesta breve.' : /RESÚMENES DE ESTUDIO/.test(text0) ? resumen(' (v2)') : summary(Number((text0.match(/=== PÁGINA 1 DE (\d+)/) || [])[1]) || 2);
    } else if (/se pasan de líneas/.test(text0)) out = '=== PÁGINA 1 DE 2 ===\nCOMPRIMIDO: ok\n=== NOTAS ===';
    else if (/Genera ahora la chuleta en (\d+)/.test(text0)) out = summary(Number(text0.match(/Genera ahora la chuleta en (\d+)/)[1]));
    else if (/Escribe ahora el resumen completo/.test(text0)) out = window.__mockVisual ? '=== RESUMEN ===\n' + window.__mockVisual : resumen();
    else if (/Clasifica su mensaje/.test(text0)) out = JSON.stringify(mockClassify(text0));
    else if (/corrige un examen de práctica/.test(text0) && window.__mockGrade) out = JSON.stringify(window.__mockGrade);
    else if (/JSON/.test(text0)) out = JSON.stringify(window.__mockJson || []);
    else out = 'Respuesta de prueba.';
    for (let i = 40; i < out.length; i += 60) {
      if (opts.signal?.aborted) throw { code: 'cancelled', message: 'cancelled', text: out.slice(0, i) };
      await new Promise((r) => setTimeout(r, 8));
      opts.onText?.({ text: out.slice(0, i), delta: out.slice(i - 60 > 0 ? i - 60 : 0, i) });
    }
    opts.onText?.({ text: out, delta: '' });
    const res = { text: out, truncated: false, modelTierApplied: opts.modelTier || 'default' };
    if (opts.model && !/fable/.test(opts.model)) res.modelApplied = opts.model; // fable simulates "not available on this plan"
    return res;
  }
  sample.json = async (input, opts) => { const r = await sample(input, opts); const m = r.text.match(/[[{][\s\S]*[\]}]/); return JSON.parse(m ? m[0] : r.text); };
  sample.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 5, maxInputBytes: 20e6, mediaTypes: ['image/jpeg', 'image/png'] }, ...(localStorage.getItem('notools') === '1' ? {} : { tools: { maxCount: 16 } }) });
  // Optional in-memory `db` + `user` (enable with localStorage 'mockdb'='1'), enforcing the
  // documented path grammar, 256 KiB bodies and the 1-1000 limit, persisted in localStorage.
  let mockDb;
  const getDb = () => { if (mockDb === undefined) { try { mockDb = localStorage.getItem('mockdb') === '1' ? makeDb() : null; } catch { mockDb = null; } } return mockDb; };
  function makeDb() {
    const KEY = '__mockdb';
    const data = new Map(Object.entries(JSON.parse(localStorage.getItem(KEY) || '{}')));
    const save = () => localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(data)));
    const check = (path, even) => {
      const segs = path.split('/');
      if (segs.some((x) => !/^[A-Za-z0-9_\-.~:@+]+$/.test(x) || x === '.' || x === '..')) throw new TypeError('bad segment ' + path);
      if ((segs.length % 2 === 0) !== even) throw new TypeError('parity ' + path);
    };
    // like the real runtime, data() returns deeply frozen objects
    const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); } return o; };
    window.__dbStats = { writes: 0, reads: 0, maxInflight: 0, inflight: 0 };
    const docRef = (path) => { check(path, true); return {
      id: path.split('/').pop(), path,
      async get() { window.__dbStats.reads++; const v = data.get(path); return { id: path.split('/').pop(), exists: !!v, data: () => v && deepFreeze(JSON.parse(v)), metadata: {} }; },
      async set(v) { const st = window.__dbStats; st.writes++; st.inflight++; st.maxInflight = Math.max(st.maxInflight, st.inflight); await new Promise((r) => setTimeout(r, 2)); st.inflight--; const j = JSON.stringify(v); if (j.length > 262144) throw { code: 'invalid_argument', message: 'too big' }; data.set(path, j); save(); },
      async delete() { data.delete(path); save(); },
      collection: (c) => colRef(path + '/' + c),
    }; };
    const colRef = (path, filters = [], order = null, lim = null) => { check(path, false); const q = {
      path,
      where: (f, op, v) => colRef(path, [...filters, [f, op, v]], order, lim),
      orderBy: (f) => colRef(path, filters, f, lim),
      limit: (n) => { if (n < 1 || n > 1000) throw { code: 'invalid_argument' }; return colRef(path, filters, order, n); },
      async get() {
        window.__dbStats.reads++;
        const depth = path.split('/').length + 1;
        let docs = [...data.entries()].filter(([k]) => k.startsWith(path + '/') && k.split('/').length === depth).map(([k, v]) => ({ id: k.split('/').pop(), exists: true, data: () => deepFreeze(JSON.parse(v)), metadata: {} }));
        for (const [f, op, v] of filters) docs = docs.filter((d) => (op === '>' ? d.data()[f] > v : op === '==' ? d.data()[f] === v : true));
        docs.sort((a, b) => (order ? (a.data()[order] > b.data()[order] ? 1 : -1) : a.id > b.id ? 1 : -1));
        if (lim) docs = docs.slice(0, lim);
        return { docs, size: docs.length, empty: !docs.length };
      },
      doc: (id) => docRef(path + '/' + (id || Math.random().toString(36).slice(2))),
    }; return q; };
    return { doc: docRef, collection: (p) => colRef(p) };
  }
  // ---- classification mock for "Notas y deberes"
  function mockClassify(prompt) {
    const msg = (prompt.match(/«([^»]*)»\s*$/) || [])[1] || '';
    const ra = (msg.match(/RA\s*(\d+)/i) || [])[1];
    const grade = (msg.match(/\bun\s+(\d+(?:[.,]\d+)?)/i) || [])[1];
    const subject = /program/i.test(msg) ? 'Programació' : /xarxes|redes/i.test(msg) ? 'Xarxes' : /s\.?o\b/i.test(msg) ? 'S.O.' : null;
    const next = (wd) => { const d = new Date(); do d.setDate(d.getDate() + 1); while (d.getDay() !== wd); return d.toISOString().slice(0, 10); };
    if (/hecho|acabado|entregado/i.test(msg)) return { type: 'done', subject, title: null };
    if (/deberes|tarea|entrega/i.test(msg)) return { type: 'homework', subject, date: /martes/i.test(msg) ? next(2) : /lunes/i.test(msg) ? next(1) : null, title: 'Ejercicios' };
    if (grade) return { type: 'grade', subject, ra: ra ? Number(ra) : null, activity: 'Examen JavaScript', grade: Number(grade.replace(',', '.')) };
    return { type: 'other', reply: 'No es una nota ni unos deberes.' };
  }
  // ---- mcp mock: same payload SHAPES as the real Google connectors (fictional data)
  const TASKS = 'tasks@example.test', SMX = 'smx@group.calendar.example.test', SHEET = 'sheet1234567890abcdefghij';
  const mem = JSON.parse(localStorage.getItem('__mockmcp') || '{"events":[],"cells":{}}');
  const saveMem = () => localStorage.setItem('__mockmcp', JSON.stringify(mem));
  window.__mcpCalls = [];
  const grid = () => {
    const rows = Array.from({ length: 48 }, () => Array(14).fill(''));
    rows[3][0] = 'RA1'; rows[3][4] = 'RA2'; rows[3][8] = 'RA3';
    rows[4][4] = 'Nota del RA'; rows[4][5] = '7,5';
    [['Pt2.1', '8,0', '20,%'], ['Pt2.2', '7,0', '20,%'], ['Actividad 3', '', '10,%'], ['Actividad 4', '', '10,%']].forEach((r, i) => { rows[8 + i][4] = r[0]; rows[8 + i][5] = r[1]; rows[8 + i][6] = r[2]; });
    for (const [k, v] of Object.entries(mem.cells)) { const [r, c] = k.split(':').map(Number); rows[r][c] = v; }
    return rows;
  };
  const colIdx = (L) => L.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  const parseRange = (rg) => { const m = rg.match(/!([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/); return { c1: colIdx(m[1]), r1: +m[2] - 1, c2: colIdx(m[3] || m[1]), r2: +(m[4] || m[2]) - 1 }; };
  const classEvents = (start) => {
    const d = new Date(start.slice(0, 10) + 'T12:00:00');
    if (d.getDay() === 0 || d.getDay() === 6) return [];
    const k = start.slice(0, 10);
    return [{ id: 'c1_' + k, summary: 'M1 - Hardware A20 Prof', start: { dateTime: k + 'T08:00:00+01:00' }, end: { dateTime: k + 'T10:00:00+01:00' } },
      { id: 'c2_' + k, summary: 'OPT - Programació INF0 Prof', start: { dateTime: k + 'T12:30:00+01:00' }, end: { dateTime: k + 'T13:30:00+01:00' } }];
  };
  const tools = {
    'Google Calendar': {
      list_calendars: () => (localStorage.getItem('__mockcalsFlaky') ? { calendars: [{ id: TASKS, summary: 'Tasks', timeZone: 'Europe/Madrid' }] } : { calendars: [{ id: TASKS, summary: 'Tasks', timeZone: 'Europe/Madrid' }, { id: SMX, summary: 'SMX1 - Horario', timeZone: 'Europe/Madrid' }, { id: 'holidays@group.v.calendar.example.test', summary: 'Festivos en España', timeZone: 'Europe/Madrid' }, ...JSON.parse(localStorage.getItem('__mockcals') || '[]').map(({ events, ...c }) => c)] }),
      list_events: (i) => {
        { const xc = JSON.parse(localStorage.getItem('__mockcals') || '[]').find((c) => c.id === i.calendarId); if (xc) { const ev = (xc.events || []).filter((e) => (!i.startTime || (e.start.dateTime || e.start.date) >= i.startTime.slice(0, 10)) && (!i.endTime || (e.start.dateTime || e.start.date) < i.endTime)); return { accessRole: 'owner', ...(ev.length ? { events: ev } : {}) }; } }
        if (i.calendarId === SMX) { const ev = []; for (let d = new Date(i.startTime.slice(0, 10) + 'T12:00:00'); d.toISOString().slice(0, 10) < (i.endTime || i.startTime).slice(0, 10); d.setDate(d.getDate() + 1)) ev.push(...classEvents(d.toISOString().slice(0, 10))); return { accessRole: 'owner', summary: 'SMX1 - Horario', ...(ev.length ? { events: ev } : {}) }; }
        if (i.calendarId === 'holidays@group.v.calendar.example.test') return { accessRole: 'reader', summary: 'Festivos', events: [{ id: 'hol1', summary: 'Inmaculada Concepción', start: { date: '2026-12-08' }, end: { date: '2026-12-09' }, updated: '2026-01-01T00:00:00Z' }] };
        const ev = mem.events.filter((e) => e.status !== 'cancelled' && (!i.startTime || e.start.dateTime.slice(0, 19) >= i.startTime.slice(0, 19)) && (!i.endTime || e.start.dateTime.slice(0, 19) < i.endTime.slice(0, 19)) && (!i.fullText || e.summary.toLowerCase().includes(i.fullText.toLowerCase())));
        return { accessRole: 'owner', summary: 'Tasks', ...(ev.length ? { events: ev } : {}) };
      },
      get_event: (i) => { const e = mem.events.find((x) => x.id === i.eventId); if (!e) throw { code: 'tool_error', message: 'not found' }; return e; },
      delete_event: (i) => { const e = mem.events.find((x) => x.id === i.eventId); if (!e) throw { code: 'tool_error', message: 'not found' }; mem.events = mem.events.filter((x) => x.id !== i.eventId); saveMem(); return { id: i.eventId, status: 'cancelled' }; },
      create_event: (i) => { const e = { ...(i.overrideReminders ? { useDefaultReminders: false, reminders: { useDefault: false, overrides: i.overrideReminders } } : { useDefaultReminders: true }), id: 'ev' + Math.random().toString(36).slice(2, 8), summary: i.summary, colorId: i.colorId, description: i.description, start: i.allDay ? { date: i.startTime.slice(0, 10) } : { dateTime: i.startTime + '+01:00' }, end: i.allDay ? { date: i.endTime.slice(0, 10) } : { dateTime: i.endTime + '+01:00' }, updated: new Date().toISOString(), status: 'confirmed' }; mem.events.push(e); saveMem(); window.__gwrites = (window.__gwrites || 0) + 1; return e; },
      update_event: (i) => {
        const xcals = JSON.parse(localStorage.getItem('__mockcals') || '[]'); const xc = xcals.find((c) => c.id === i.calendarId);
        if (xc) { const e = (xc.events || []).find((x) => x.id === i.eventId); if (!e) throw { code: 'tool_error', message: 'not found' }; if (i.summary) e.summary = i.summary; if (i.overrideReminders) { e.useDefaultReminders = false; e.reminders = { useDefault: false, overrides: i.overrideReminders }; } if (i.useDefaultReminders) { e.useDefaultReminders = true; delete e.reminders; } e.updated = new Date(Date.now() + 1000).toISOString(); localStorage.setItem('__mockcals', JSON.stringify(xcals)); (window.__gupd = window.__gupd || []).push(i); return e; }
        const e = mem.events.find((x) => x.id === i.eventId); if (!e) throw { code: 'tool_error', message: 'not found' }; Object.assign(e, i.summary ? { summary: i.summary } : {}, i.colorId ? { colorId: i.colorId } : {}, i.description != null ? { description: i.description } : {}); if (i.startTime) e.start = i.allDay ? { date: i.startTime.slice(0, 10) } : { dateTime: i.startTime + '+01:00' }; if (i.endTime) e.end = i.allDay ? { date: i.endTime.slice(0, 10) } : { dateTime: i.endTime + '+01:00' }; e.updated = new Date(Date.now() + 1000).toISOString(); if (i.overrideReminders) { e.useDefaultReminders = false; e.reminders = { useDefault: false, overrides: i.overrideReminders }; } if (i.useDefaultReminders) { e.useDefaultReminders = true; delete e.reminders; } (window.__gupd = window.__gupd || []).push(i); saveMem(); return e; },
    },
    'Google Sheets': {
      get_spreadsheet: () => ({ content: { properties: { title: 'Notas_Test' }, sheets: ['Resumen', 'Programació', 'S.O.', 'Xarxes'].map((t) => ({ properties: { title: t } })) } }),
      get_values: (i) => { const g = grid(); const r = parseRange(i.range); return { range: i.range, values: g.slice(r.r1, r.r2 + 1).map((row) => row.slice(r.c1, r.c2 + 1)) }; },
      update_values: (i) => { const r = parseRange(i.range); i.values.forEach((row, dr) => row.forEach((v, dc) => { mem.cells[(r.r1 + dr) + ':' + (r.c1 + dc)] = String(v); })); if (r.c1 === 4) { mem.cells['4:5'] = '8,9'; } saveMem(); return { updatedCells: i.values.flat().length }; },
    },
    'Google Drive': { search_files: () => ({ files: [{ id: SHEET, title: 'Notas_Test' }] }) },
  };
  // simulated Claude desktop app built-in browser (only when the test opts in)
  if (localStorage.getItem('__hostbrowser') === '1') {
    let cur = '';
    tools['host:claude_browser'] = {
      preview_start: (i) => { cur = i.url; return { tabId: 'tab-1', url: i.url }; },
      navigate: (i) => { if (i.tabId !== 'tab-1') throw { code: 'tool_error', message: 'no tab' }; cur = i.url; return { ok: true }; },
      get_page_text: () => ({ text: `Página de prueba\nContenido de ${cur}\nMás texto de la página.` }),
    };
  }
  window.__gRemote = (fn) => { fn(mem.events); saveMem(); };
  const mcp = {
    async callTool(server, tool, input) {
      window.__mcpCalls.push({ server, tool, input });
      await new Promise((r) => setTimeout(r, 15));
      const fn = tools[server]?.[tool];
      if (!fn) throw { code: 'not_in_manifest', server, message: 'not in manifest' };
      const payload = fn(input || {});
      return { content: [{ type: 'text', text: JSON.stringify(payload) }], payload };
    },
    async listTools() { return { servers: Object.entries(tools).map(([server, t]) => ({ server, authStatus: 'connected', tools: Object.keys(t).map((name) => ({ name, description: '' })) })) }; },
    async invalidate() {},
  };
  const user = { id: async () => 'viewer-123', isOwner: async () => true };
  window.claude = { use: async (name) => (name === 'sample' ? sample : name === 'mcp' ? (localStorage.getItem('nomcp') === '1' ? null : mcp) : name === 'db' ? getDb() : name === 'user' && getDb() ? user : null) };
})();
