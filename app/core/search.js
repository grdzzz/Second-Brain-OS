// Global search across modules. Each provider maps one storage kind to results.
// A module can also declare `search: {kind, title, text?, sub?, params}` in its manifest.
import { store } from './store.js';
import { registry } from './registry.js';
import { norm, fmtRel, truncate } from './util.js';
import { stripHl } from './budget.js';

const PROVIDERS = {
  notes: { kind: 'notes', label: 'Notas', icon: 'note', title: (x) => x.title || 'Sin título', text: (x) => x.body, sub: (x) => fmtRel(x.updatedAt), params: (x) => ({ id: x.id }) },
  library: { kind: 'docs', label: 'Documentos', icon: 'file', title: (x) => x.name, text: (x) => (x.tags || []).join(' '), sub: (x) => x.kind.toUpperCase(), params: (x) => ({ id: x.id }) },
  summarizer: { kind: 'summaries', label: 'Chuletas y resúmenes', icon: 'feather', title: (x) => x.title, text: (x) => stripHl(x.versions?.[x.versions.length - 1]?.pages?.join(' ') || ''), sub: (x) => (x.mode === 'resumen' ? 'Resumen · ' : 'Chuleta · ') + fmtRel(x.updatedAt), params: (x) => ({ conv: x.convId }) },
  flashcards: { kind: 'cards', label: 'Flashcards', icon: 'cards', title: (x) => x.front, text: (x) => x.back, sub: () => '', params: (x) => ({ id: x.id }) },
  planner: { kind: 'tasks', label: 'Tareas', icon: 'check2', title: (x) => x.title, text: (x) => x.notes || '', sub: (x) => x.status === 'done' ? 'Hecha' : '', params: (x) => ({ task: x.id }) },
  errors: { kind: 'mistakes', label: 'Errores', icon: 'target', title: (x) => x.question, text: (x) => (x.correct || '') + ' ' + (x.explanation || ''), sub: (x) => x.topic || '', params: (x) => ({ id: x.id }) },
  chat: { kind: 'chats', label: 'Chat con Claude', icon: 'chat', title: (x) => x.title, text: (x) => (x.messages || []).map((m) => m.content).join(' ').slice(0, 4000), sub: (x) => fmtRel(x.updatedAt), params: (x) => ({ id: x.id }) },
  school: { kind: 'homework', label: 'Deberes', icon: 'graduation', title: (x) => x.summary || x.title || '', text: () => '', sub: (x) => (x.status === 'done' ? 'Hecho' : x.date || ''), params: () => ({}) },
  assistants: { kind: 'achats', label: 'Chats', icon: 'bot', title: (x) => x.title, text: (x) => (x.messages || []).map((m) => m.content).join(' ').slice(0, 4000), sub: (x) => fmtRel(x.updatedAt), params: (x) => ({ chat: x.id }) },
};

export function providers() {
  return registry.all().filter((m) => m.enabled).map((m) => (m.search || PROVIDERS[m.id]) && { ...(PROVIDERS[m.id] || {}), ...(m.search || {}), module: m }).filter(Boolean);
}

export async function warm() { await store.load(providers().map((p) => p.kind)); }

export function search(q, limit = 30) {
  const nq = norm(q).trim();
  if (!nq) return [];
  const terms = nq.split(/\s+/);
  const out = [];
  for (const p of providers()) {
    const col = store.col(p.kind);
    if (!col.loaded) continue;
    for (const x of col.all()) {
      const title = norm(p.title(x));
      let score = 0;
      let ok = true;
      for (const t of terms) {
        if (title.includes(t)) score += title.startsWith(t) ? 6 : 4;
        else {
          const body = norm(p.text?.(x) || '');
          if (body.includes(t)) score += 1; else { ok = false; break; }
        }
      }
      if (ok) out.push({ score: score + (x.updatedAt || 0) / 1e14, p, x, title: truncate(p.title(x) || '', 90), sub: p.sub?.(x) || '' });
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
