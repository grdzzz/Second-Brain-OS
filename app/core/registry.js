// Module manager: merges static manifests with the user's module state
// (enabled/hidden/order/settings) stored in meta/modules. Disabling a module
// never deletes its data; only an explicit "uninstall + delete data" does.
import { MANIFESTS } from '../modules/index.js';
import { store } from './store.js';
import { bus } from './util.js';

const state = () => store.meta('modules', { order: [], disabled: {}, hidden: {}, settings: {} });
const loaded = new Map();

export const registry = {
  all() {
    const s = state();
    const order = s.order || [];
    const idx = (m) => { const i = order.indexOf(m.id); return i === -1 ? 1000 + MANIFESTS.indexOf(m) : i; };
    return [...MANIFESTS].sort((a, b) => idx(a) - idx(b)).map((m) => ({ ...m, enabled: m.core || !s.disabled[m.id], hidden: !!s.hidden[m.id] }));
  },
  get(id) { return this.all().find((m) => m.id === id) || null; },
  byRoute(route) { return this.all().find((m) => m.route === route) || null; },
  enabled(id) { const m = this.get(id); return !!m && m.enabled; },
  nav() { return this.all().filter((m) => m.enabled && !m.hidden); },

  setEnabled(id, on) {
    const s = state();
    const m = MANIFESTS.find((x) => x.id === id);
    if (!m || m.core) return;
    if (on) for (const d of m.deps || []) if (s.disabled[d]) { delete s.disabled[d]; }
    if (!on) {
      // keep dependants consistent: disable modules that require this one
      for (const other of MANIFESTS) if ((other.deps || []).includes(id) && !other.core) s.disabled[other.id] = true;
    }
    if (on) delete s.disabled[id]; else s.disabled[id] = true;
    store.setMeta('modules', { disabled: { ...s.disabled } });
    bus.emit('modules:change');
  },
  setHidden(id, hidden) {
    const s = state();
    store.setMeta('modules', { hidden: { ...s.hidden, [id]: hidden } });
    bus.emit('modules:change');
  },
  setOrder(ids) { store.setMeta('modules', { order: ids }); bus.emit('modules:change'); },

  settings(id) {
    const m = MANIFESTS.find((x) => x.id === id);
    const defs = Object.fromEntries((m?.settings || []).map((f) => [f.id, f.default]));
    return { ...defs, ...(state().settings?.[id] || {}) };
  },
  setSettings(id, values) {
    const s = state();
    store.setMeta('modules', { settings: { ...s.settings, [id]: { ...(s.settings?.[id] || {}), ...values } } });
    bus.emit('modules:settings', id);
  },
  resetSettings(id) {
    const s = state();
    const next = { ...s.settings }; delete next[id];
    store.setMeta('modules', { settings: next });
    bus.emit('modules:settings', id);
  },
  async purgeData(id) {
    const m = MANIFESTS.find((x) => x.id === id);
    // never delete a collection that another enabled module also uses (e.g. `events`)
    const shared = new Set(MANIFESTS.filter((x) => x.id !== id && this.enabled(x.id)).flatMap((x) => x.kinds || []));
    for (const k of m?.kinds || []) if (!shared.has(k)) await store.purgeKind(k);
  },

  async load(id) {
    if (loaded.has(id)) return loaded.get(id);
    const m = MANIFESTS.find((x) => x.id === id);
    const p = m.load().then((mod) => mod.default || mod);
    loaded.set(id, p);
    p.catch(() => loaded.delete(id));
    return p;
  },
};

store.registerKinds(MANIFESTS.flatMap((m) => m.kinds || []));
