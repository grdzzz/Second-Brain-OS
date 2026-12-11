import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderBlock, renderRich, renderVisualDoc, visualToMarkdown, evalExpr, hasVisual, VISUAL_KINDS } from '../app/core/visual.js';

test('visual: every block kind renders, broken JSON renders nothing', () => {
  const samples = {
    cards: { items: [{ title: 'Guiat', text: 'coure, fibra', art: 'cable', points: ['polsos elèctrics'] }] },
    compare: { a: { title: 'Monomode', points: ['làser'] }, b: { title: 'Multimode', points: ['LED'] } },
    bars: { items: [{ label: 'Cat. 5', value: 1000, text: '1 Gbps' }, { label: 'Cat. 8', value: 40000, text: '40 Gbps' }], log: true },
    steps: { items: [{ title: 'Escolta', text: 'el canal' }] }, flow: { items: [{ title: 'A' }, { title: 'B' }] },
    layers: { items: [{ title: 'Capa 1', text: 'física' }] }, timeline: { items: [{ when: '1969', title: 'ARPANET' }] },
    nodes: { items: [{ kind: 'all', label: 'Broadcast', caption: 'A tothom' }, { kind: 'star', label: 'Estrella' }] },
    note: { kind: 'warn', text: '**Compte!** 1000' }, numbered: { items: ['edificis diferents'] }, anatomy: { parts: [{ text: '100', meaning: 'Mbps' }] },
    formula: { vars: [{ id: 'a', value: 5.1 }], expr: 'a^2' }, quiz: { items: [{ q: '¿?', options: ['x', 'y'], answer: 1, why: 'porque' }] }, table: { head: ['A'], rows: [['1']] },
  };
  for (const k of VISUAL_KINDS) assert.ok(renderBlock(k, JSON.stringify(samples[k])).length > 20, k);
  assert.equal(renderBlock('cards', '{"items":[{"title":'), '');
  assert.equal(renderBlock('nope', '{}'), '');
});

test('visual: data is escaped (no HTML or attribute injection)', () => {
  const h = renderBlock('cards', JSON.stringify({ items: [{ title: '<img src=x onerror=alert(1)>', text: '<script>alert(1)</script>', art: '"><script>' }] }));
  assert.ok(!/<img|<script/i.test(h));
  const f = renderBlock('formula', JSON.stringify({ expr: '" onmouseover="alert(1)', vars: [{ id: 'a"><b', value: 1 }] }));
  assert.ok(!/onmouseover="alert/.test(f) && !/a"><b/.test(f));
});

test('visual: documents, streaming, markdown fallback and the calculator', () => {
  const md = '# Resum: Xarxes\n*M5 · UF1*\n## 1 · Senyals\nText amb {{clave:bits}}.\n```v-note\n{"kind":"info","text":"capa 1"}\n```\n## 2 · Cables\n| A | B |\n|---|---|\n| 1 | 2 |\n```v-quiz\n{"items":[{"q":"?","options":["a","b"],"answer":0}]}\n```';
  const html = renderVisualDoc(md);
  assert.match(html, /<h1>Resum: Xarxes<\/h1>/);
  assert.equal((html.match(/<h2>/g) || []).length, 2);
  assert.match(html, /vx-pills/); assert.match(html, /u class="hl hl-clave"/); assert.match(html, /<table>/); assert.match(html, /id="vx-quiz"/);
  assert.ok(!/```v-/.test(renderRich('hola\n```v-cards\n{"items":[{"ti')), 'unfinished block hidden while streaming');
  assert.ok(hasVisual(md));
  const plain = visualToMarkdown(md);
  assert.ok(!/```v-/.test(plain) && /capa 1/.test(plain) && /\*\*a\*\*/.test(plain));
  assert.equal(evalExpr('(d^2*2*n + c^2) * 1.4 * 1.3', { d: 5.1, n: 1, c: 10.1 }).toFixed(2), '280.33');
  assert.ok(Number.isNaN(evalExpr('alert(1)', {})));
  assert.ok(Number.isNaN(evalExpr('a; b', { a: 1, b: 2 })));
  assert.equal(evalExpr('sqrt(16)+pi*0', {}), 4);
});
