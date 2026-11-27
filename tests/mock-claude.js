// DEV/TEST ONLY — never published. Simulates the artifact runtime's `sample`
// capability so the UI flows can be exercised locally with Playwright.
// db/user/downloads resolve null (the app then uses IndexedDB + <a download>).
(() => {
  const calls = [];
  window.__mockCalls = calls;
  const summary = (n) => Array.from({ length: n }, (_, i) => `=== PÁGINA ${i + 1} DE ${n} ===\n# Tema ${i + 1}\n- **Concepto ${i + 1}**: definición breve y compacta (p.${i + 1})\n- Relación → consecuencia importante\nE = m·c^2\n| Fase | Dato |\n|---|---|\n| G1 | crece |\n[esquema: ciclo | 4 líneas]`).join('\n') + '\n=== NOTAS ===\n- Abreviaturas: → = produce.';
  async function sample(input, opts = {}) {
    const text0 = typeof input === 'string' ? input : input.map((m) => m.content).join('\n');
    calls.push({ input: text0.slice(0, 4000), len: text0.length, opts: { modelTier: opts.modelTier, images: opts.images?.length || 0 } });
    let out;
    if (window.__mockFail) { const f = window.__mockFail; window.__mockFail = null; throw f; }
    if (/Transcribe fielmente/.test(text0)) out = '[p.1]\nApuntes transcritos de prueba.';
    else if (/Condensa estos apuntes/.test(text0)) out = 'Texto condensado.';
    else if (/MODO CONVERSACIÓN/.test(text0)) {
      const last = typeof input === 'string' ? input : input[input.length - 1].content;
      out = /preguntas|compara|omitid/i.test(last) ? '1. ¿Qué es el concepto 1?\n   - Respuesta breve.' : summary(Number((text0.match(/=== PÁGINA 1 DE (\d+)/) || [])[1]) || 2);
    } else if (/superan su presupuesto/.test(text0)) out = '=== PÁGINA 1 DE 2 ===\n# Comprimido\n- ok\n=== NOTAS ===';
    else if (/Genera ahora el resumen en (\d+)/.test(text0)) out = summary(Number(text0.match(/Genera ahora el resumen en (\d+)/)[1]));
    else if (/JSON/.test(text0)) out = JSON.stringify(window.__mockJson || []);
    else out = 'Respuesta de prueba.';
    for (let i = 40; i < out.length; i += 60) {
      if (opts.signal?.aborted) throw { code: 'cancelled', message: 'cancelled', text: out.slice(0, i) };
      await new Promise((r) => setTimeout(r, 8));
      opts.onText?.({ text: out.slice(0, i), delta: out.slice(i - 60 > 0 ? i - 60 : 0, i) });
    }
    opts.onText?.({ text: out, delta: '' });
    return { text: out, truncated: false, modelTierApplied: opts.modelTier || 'default' };
  }
  sample.json = async (input, opts) => { const r = await sample(input, opts); const m = r.text.match(/[[{][\s\S]*[\]}]/); return JSON.parse(m ? m[0] : r.text); };
  sample.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 5, maxInputBytes: 20e6, mediaTypes: ['image/jpeg', 'image/png'] } });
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
    window.__dbStats = { writes: 0, reads: 0, maxInflight: 0, inflight: 0 };
    const docRef = (path) => { check(path, true); return {
      id: path.split('/').pop(), path,
      async get() { window.__dbStats.reads++; const v = data.get(path); return { id: path.split('/').pop(), exists: !!v, data: () => v && JSON.parse(v), metadata: {} }; },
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
        let docs = [...data.entries()].filter(([k]) => k.startsWith(path + '/') && k.split('/').length === depth).map(([k, v]) => ({ id: k.split('/').pop(), exists: true, data: () => JSON.parse(v), metadata: {} }));
        for (const [f, op, v] of filters) docs = docs.filter((d) => (op === '>' ? d.data()[f] > v : op === '==' ? d.data()[f] === v : true));
        docs.sort((a, b) => (order ? (a.data()[order] > b.data()[order] ? 1 : -1) : a.id > b.id ? 1 : -1));
        if (lim) docs = docs.slice(0, lim);
        return { docs, size: docs.length, empty: !docs.length };
      },
      doc: (id) => docRef(path + '/' + (id || Math.random().toString(36).slice(2))),
    }; return q; };
    return { doc: docRef, collection: (p) => colRef(p) };
  }
  const user = { id: async () => 'viewer-123', isOwner: async () => true };
  window.claude = { use: async (name) => (name === 'sample' ? sample : name === 'db' ? getDb() : name === 'user' && getDb() ? user : null) };
})();
