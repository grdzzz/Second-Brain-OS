// Persistence layer.
//
// Two interchangeable backends behind one tiny interface (list/put/del):
//   - CloudBackend: the artifact `db` capability, inside the viewer's PRIVATE
//     subtree `data/users/<uid>/<kind>/items/<id>` (nobody else can read it).
//   - LocalBackend: IndexedDB in this browser (fallback when db is unavailable,
//     e.g. running the files locally or db not granted).
// On top: in-memory collections loaded lazily per kind, debounced + serialized
// writes, a chunked text store for large extracted documents, schema
// versioning with migrations, and JSON export/import.

import { uid, now, bus, sleep } from './util.js';

export const SCHEMA_VERSION = 4;
const PAGE = 500;
const TEXT_CHUNK = 60000; // chars per text chunk (<= ~180 KB even with multibyte chars)
const MAX_DOC_BYTES = 250000;
const MAX_INFLIGHT = 6;

// ---------- Local backend (IndexedDB) ----------
class LocalBackend {
  name = 'local';
  async init() {
    this.db = await new Promise((res, rej) => {
      const r = indexedDB.open('second-brain-os', 1);
      r.onupgradeneeded = () => {
        const os = r.result.createObjectStore('docs', { keyPath: 'k' });
        os.createIndex('kind', 'kind');
        r.result.createObjectStore('blobs');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  tx(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, mode);
      const out = fn(t.objectStore(store));
      t.oncomplete = () => res(out?.result ?? out);
      t.onerror = () => rej(t.error);
    });
  }
  async list(kind) {
    const rows = await this.tx('docs', 'readonly', (s) => s.index('kind').getAll(kind));
    return rows.map((r) => r.v);
  }
  async get(kind, id) {
    const r = await this.tx('docs', 'readonly', (s) => s.get(kind + '/' + id));
    return r?.v ?? null;
  }
  put(kind, id, v) { return this.tx('docs', 'readwrite', (s) => s.put({ k: kind + '/' + id, kind, v })); }
  del(kind, id) { return this.tx('docs', 'readwrite', (s) => s.delete(kind + '/' + id)); }
}

// ---------- Cloud backend (artifact db, private per-user subtree) ----------
// The cloud db hands out read-only (frozen) objects; the app mutates its in-memory copies,
// so every read is turned into a plain, writable object once, at load time.
const own = (v) => (v && typeof v === 'object' ? structuredClone(v) : v);
class CloudBackend {
  name = 'cloud';
  constructor(db, userId) { this.db = db; this.base = 'data/users/' + userId; }
  col(kind) { return this.db.doc(this.base + '/' + kind).collection('items'); }
  async init() {}
  async list(kind) {
    const out = [];
    let last = null;
    for (;;) {
      let q = this.col(kind).orderBy('id');
      if (last) q = q.where('id', '>', last);
      const snap = await q.limit(PAGE).get();
      snap.docs.forEach((d) => out.push(own(d.data())));
      if (snap.size < PAGE) break;
      last = snap.docs[snap.size - 1].data().id;
    }
    return out;
  }
  async get(kind, id) {
    const s = await this.col(kind).doc(id).get();
    return s.exists ? own(s.data()) : null;
  }
  put(kind, id, v) { return this.col(kind).doc(id).set(v); }
  del(kind, id) { return this.col(kind).doc(id).delete(); }
}

// ---------- Collections ----------
class Collection {
  constructor(store, kind) {
    this.store = store; this.kind = kind; this.map = new Map();
    this.loaded = false; this.loading = null; this.subs = new Set();
  }
  all() { return [...this.map.values()].filter((x) => !x.deletedAt); }
  trashed() { return [...this.map.values()].filter((x) => x.deletedAt); }
  get(id) { return this.map.get(id) || null; }
  put(obj) {
    const t = now();
    const v = { ...obj, id: obj.id || uid(), createdAt: obj.createdAt || t, updatedAt: t };
    this.map.set(v.id, v);
    this.store._queue(this.kind, v.id, v);
    this._emit(v.id);
    return v;
  }
  patch(id, part) {
    const cur = this.map.get(id);
    if (!cur) return null;
    return this.put({ ...cur, ...part });
  }
  trash(id) { return this.patch(id, { deletedAt: now() }); }
  restore(id) { const c = this.get(id); if (!c) return; const { deletedAt, ...rest } = c; return this.put(rest); }
  remove(id) {
    if (!this.map.delete(id)) return;
    this.store._queue(this.kind, id, null);
    this._emit(id);
  }
  on(fn) { this.subs.add(fn); return () => this.subs.delete(fn); }
  _emit(id) { this.subs.forEach((f) => { try { f(id); } catch (e) { console.error(e); } }); bus.emit('store:change', { kind: this.kind, id }); }
  _loadRows(rows) { rows.forEach((r) => r && r.id && this.map.set(r.id, r)); this.loaded = true; }
}

// ---------- Store ----------
class Store {
  constructor() {
    this.cols = new Map();
    this.pending = new Map(); // key -> {kind,id,value}
    this.inflight = new Map(); // key -> promise
    this.kinds = new Set(['meta', 'subjects']);
    this.migrations = [];
    this.flushT = null;
    this.saving = 0;
    this.lastError = null;
  }

  async init() {
    let backend = null;
    const claude = window.claude;
    if (claude?.use) {
      try {
        const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
        const id = db && user ? await user.id() : null;
        if (db && id) { backend = new CloudBackend(db, id); await backend.init(); }
      } catch (e) { console.warn('db no disponible', e); }
    }
    if (!backend) { backend = new LocalBackend(); await backend.init(); }
    this.backend = backend;
    // Blob cache (originals of uploaded files) always lives in this browser.
    if (backend.name === 'local') this.blobBackend = backend;
    else { try { this.blobBackend = new LocalBackend(); await this.blobBackend.init(); } catch { this.blobBackend = null; } }
    await this.load('meta', 'subjects');
    await this._migrate();
    addEventListener('pagehide', () => this.flush());
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && this.flush());
  }

  registerKinds(list) { list.forEach((k) => this.kinds.add(k)); }
  col(kind) {
    if (!this.cols.has(kind)) this.cols.set(kind, new Collection(this, kind));
    return this.cols.get(kind);
  }
  async load(...kinds) {
    await Promise.all(kinds.flat().map((k) => {
      const c = this.col(k);
      if (c.loaded) return null;
      c.loading ||= this._retry(() => this.backend.list(k)).then((rows) => c._loadRows(rows)).catch((e) => { c.loading = null; throw e; });
      return c.loading;
    }));
  }

  // Singleton documents (settings, layout...) inside the `meta` kind.
  meta(id, defaults = {}) { return { ...defaults, ...(this.col('meta').get(id) || {}) }; }
  setMeta(id, value) { return this.col('meta').put({ ...(this.col('meta').get(id) || {}), ...value, id }); }

  // ---------- writes ----------
  _queue(kind, id, value) {
    if (value) {
      const size = JSON.stringify(value).length;
      if (size > MAX_DOC_BYTES) {
        bus.emit('toast', { kind: 'error', text: `No se pudo guardar: el elemento ocupa ${(size / 1024) | 0} KB (máx. 250 KB).` });
        return;
      }
    }
    this.pending.set(kind + '/' + id, { kind, id, value });
    clearTimeout(this.flushT);
    this.flushT = setTimeout(() => this.flush(), 450);
    this._status();
  }
  flush() {
    clearTimeout(this.flushT);
    const items = [...this.pending.values()];
    this.pending.clear();
    return Promise.all(items.map((it) => this._write(it)));
  }
  _write({ kind, id, value }) {
    const key = kind + '/' + id;
    const prev = this.inflight.get(key) || Promise.resolve();
    this.saving++; this._status();
    const p = prev.then(() => this._slot(() => this._retry(() => (value ? this.backend.put(kind, id, value) : this.backend.del(kind, id)))))
      .catch((e) => {
        this.lastError = e;
        const msg = e?.code === 'quota_exceeded' ? 'Almacenamiento lleno: libera espacio (papelera, exportar y borrar).' : 'Error al guardar. Tus cambios siguen en esta pestaña.';
        bus.emit('toast', { kind: 'error', text: msg });
        console.error('store write', key, e);
      })
      .finally(() => { this.saving--; if (this.inflight.get(key) === p) this.inflight.delete(key); this._status(); });
    this.inflight.set(key, p);
    return p;
  }
  // at most MAX_INFLIGHT backend writes at once (the db has a concurrent-write budget)
  _active = 0; _waiters = [];
  async _slot(fn) {
    if (this._active >= MAX_INFLIGHT) await new Promise((r) => this._waiters.push(r));
    this._active++;
    try { return await fn(); } finally { this._active--; this._waiters.shift()?.(); }
  }
  async _retry(fn) {
    try { return await fn(); } catch (e) {
      if (e?.code === 'unavailable' || e?.code === 'resource_exhausted') { await sleep(400 + Math.random() * 800); return fn(); }
      throw e;
    }
  }
  _status() { bus.emit('store:status', { saving: this.saving + this.pending.size }); }

  // ---------- chunked large text (extracted document text) ----------
  textCache = new Map();
  async getText(id) {
    if (this.textCache.has(id)) return this.textCache.get(id);
    const head = await this._retry(() => this.backend.get('texts', id + '_0'));
    if (!head) return null;
    let text = head.text;
    for (let i = 1; i < (head.parts || 1); i++) {
      const p = await this._retry(() => this.backend.get('texts', id + '_' + i));
      text += p?.text || '';
    }
    this.textCache.set(id, text);
    return text;
  }
  async setText(id, text) {
    const old = await this._retry(() => this.backend.get('texts', id + '_0')).catch(() => null);
    const parts = Math.max(1, Math.ceil(text.length / TEXT_CHUNK));
    this.textCache.set(id, text);
    // write the head chunk (which carries the part count) LAST so a concurrent
    // reader never sees a head pointing to chunks that are not written yet
    for (const i of [...Array(parts).keys()].slice(1).concat(0)) {
      await this._write({ kind: 'texts', id: id + '_' + i, value: { id: id + '_' + i, owner: id, part: i, parts, text: text.slice(i * TEXT_CHUNK, (i + 1) * TEXT_CHUNK) } });
    }
    for (let i = parts; i < (old?.parts || 0); i++) await this._write({ kind: 'texts', id: id + '_' + i, value: null });
  }
  async delText(id) {
    const old = await this.backend.get('texts', id + '_0').catch(() => null);
    this.textCache.delete(id);
    for (let i = 0; i < (old?.parts || 1); i++) await this._write({ kind: 'texts', id: id + '_' + i, value: null });
  }

  // ---------- local-only blob cache for original files ----------
  async putBlob(key, blob) {
    if (!this.blobBackend) return false;
    try { await this.blobBackend.tx('blobs', 'readwrite', (s) => s.put(blob, key)); return true; } catch { return false; }
  }
  async getBlob(key) {
    if (!this.blobBackend) return null;
    try { return (await this.blobBackend.tx('blobs', 'readonly', (s) => s.get(key))) || null; } catch { return null; }
  }
  async delBlob(key) { try { await this.blobBackend?.tx('blobs', 'readwrite', (s) => s.delete(key)); } catch {} }

  // ---------- schema + migrations ----------
  addMigration(to, run) { this.migrations.push({ to, run }); this.migrations.sort((a, b) => a.to - b.to); }
  async _migrate() {
    const cur = this.meta('schema', { version: 0 }).version;
    if (cur === 0) { this.setMeta('schema', { version: SCHEMA_VERSION }); return; }
    if (cur < SCHEMA_VERSION) { // safety copy BEFORE migrating
      this.onStatus?.('Guardando una copia de seguridad antes de actualizar…');
      await this.snapshot('pre-v' + SCHEMA_VERSION).catch((e) => console.warn('snapshot failed', e));
      this.onStatus?.('Actualizando…');
    }
    for (const m of this.migrations) {
      if (m.to > cur && m.to <= SCHEMA_VERSION) {
        await m.run(this);
        this.setMeta('schema', { version: m.to });
      }
    }
  }

  // ---------- export / import ----------
  async exportAll({ texts = true } = {}) {
    const kinds = [...this.kinds].filter((k) => k !== 'texts');
    await this.load(kinds);
    const data = { app: 'second-brain-os', schema: this.col('meta').get('schema')?.version || SCHEMA_VERSION, exportedAt: new Date().toISOString(), kinds: {}, texts: {} };
    for (const k of kinds) data.kinds[k] = [...this.col(k).map.values()];
    const docs = this.col('docs');
    if (texts) for (const d of docs.map.values()) {
      const t = await this.getText(d.id).catch(() => null);
      if (t) data.texts[d.id] = t;
    }
    return data;
  }
  // Internal backup stored in the user's own private store (chunked text). Kept: last 3.
  async snapshot(label) {
    const data = await this.exportAll({ texts: false });
    const id = 'bk_' + label.replace(/[^A-Za-z0-9_-]/g, '') + '_' + Date.now().toString(36);
    const json = JSON.stringify(data);
    await this.setText(id, json);
    const all = [...(this.meta('backups', { list: [] }).list || []), { id, label, at: Date.now(), size: json.length, schema: data.schema }];
    // retention: last 4 weekly copies + last 3 pre-update copies (separately, so one never evicts the other)
    const weekly = all.filter((b) => /^semanal/.test(b.label)), other = all.filter((b) => !/^semanal/.test(b.label));
    const keep = [...weekly.slice(-4), ...other.slice(-3)];
    for (const old of all.filter((b) => !keep.includes(b))) await this.delText(old.id).catch(() => {});
    this.setMeta('backups', { list: keep.sort((a, b) => a.at - b.at) });
    await this.flush();
    return id;
  }
  // weekly automatic copy (called at idle after boot): at most one every 7 days
  lastWeekly() { return (this.meta('backups', { list: [] }).list || []).filter((b) => /^semanal/.test(b.label)).pop() || null; }
  async weeklyBackup({ force = false } = {}) {
    const last = this.lastWeekly();
    if (!force && last && Date.now() - last.at < 7 * 86400000) return null;
    const d = new Date();
    return this.snapshot(`semanal-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`);
  }
  async readSnapshot(id) { const t = await this.getText(id); return t ? JSON.parse(t) : null; }
  validateBackup(data) {
    if (!data || data.app !== 'second-brain-os' || typeof data.kinds !== 'object') throw new Error('El archivo no es una copia de seguridad de Second Brain OS.');
    if (data.schema > SCHEMA_VERSION) throw new Error('La copia es de una versión más nueva de la app.');
    return true;
  }
  async importAll(data, mode = 'merge') {
    this.validateBackup(data);
    const kinds = Object.keys(data.kinds);
    await this.load(kinds.filter((k) => k !== 'texts'));
    let n = 0;
    for (const k of kinds) {
      if (!/^[a-zA-Z0-9_-]+$/.test(k) || k === 'texts') continue;
      this.registerKinds([k]);
      const c = this.col(k);
      if (mode === 'replace') for (const id of [...c.map.keys()]) if (!(k === 'meta' && id === 'schema')) c.remove(id);
      for (const row of data.kinds[k] || []) {
        if (!row || typeof row !== 'object' || typeof row.id !== 'string') continue;
        if (k === 'meta' && row.id === 'schema') continue;
        c.map.set(row.id, row); this._queue(k, row.id, row); n++;
      }
      c._emit(null);
    }
    for (const [id, t] of Object.entries(data.texts || {})) if (typeof t === 'string') await this.setText(id, t);
    await this.flush();
    if (data.schema < SCHEMA_VERSION) {
      this.setMeta('schema', { version: data.schema });
      await this._migrate();
    }
    return n;
  }
  async purgeKind(kind) {
    await this.load(kind);
    const c = this.col(kind);
    for (const id of [...c.map.keys()]) c.remove(id);
    await this.flush();
  }
}

export const store = new Store();
