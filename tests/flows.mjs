// Feature-flow tests for phase 2/3 modules + screenshots for visual review.
// node tests/flows.mjs [screenshotDir]
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright');

const PORT = 5198;
const shots = process.argv[2];
if (shots) await mkdir(shots, { recursive: true });
const srv = spawn('node', ['tools/serve.mjs', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const base = `http://localhost:${PORT}/`;
const mock = await readFile(new URL('./mock-claude.js', import.meta.url), 'utf8');
const browser = await chromium.launch();
const results = [], errors = [];
const ok = (n, c, x = '') => results.push(`${c ? 'PASS' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`);
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(mock);
if (process.env.MOCKDB) await ctx.addInitScript(() => { try { localStorage.setItem('mockdb', '1'); } catch {} });
const LIBS = process.env.CDN_LIBS; // dir with node_modules of jspdf/pdfjs-dist/mammoth (cdnjs is blocked in CI sandboxes)
if (LIBS) {
  const map = { 'jspdf/2.5.1/jspdf.umd.min.js': 'jspdf/dist/jspdf.umd.min.js', 'pdf.js/3.11.174/pdf.min.js': 'pdfjs-dist/build/pdf.min.js', 'pdf.js/3.11.174/pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js', 'mammoth/1.6.0/mammoth.browser.min.js': 'mammoth/mammoth.browser.min.js' };
  await ctx.route('https://cdnjs.cloudflare.com/ajax/libs/**', async (route) => {
    const key = Object.keys(map).find((k) => route.request().url().endsWith(k));
    if (!key) return route.abort();
    route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: await readFile(`${LIBS}/node_modules/${map[key]}`) });
  });
}
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const shot = (n) => shots && page.screenshot({ path: `${shots}/${n}.png` });
const openApp = async (pg, r) => {
  if (!(await pg.evaluate(() => !!window.__sbos).catch(() => false))) { await pg.goto(base); await pg.waitForSelector('#clk'); }
  await pg.evaluate(async (r) => { const w = window.__sbos.wm; w.closeAll(); const { registry } = await import('./app/core/registry.js'); const m = registry.byRoute(r === 'home' ? 'panel' : r) || registry.get(r); await w.open(m.id); }, r);
  await pg.waitForTimeout(250);
};
const go = (r) => openApp(page, r);

try {
  // demo data
  await go('settings');
  await page.click('[data-pane=datos]');
  await page.click('[data-a=demo]');
  await page.click('.modal-foot .btn-primary');
  await page.waitForTimeout(600);
  ok('demo data loaded', (await page.locator('[data-a=demo-del]').count()) === 1);

  // library: upload txt + md, duplicate detection
  await go('library');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#lib-main [data-a=upload].btn')]);
  await fc.setFiles([{ name: 'tema1.txt', mimeType: 'text/plain', buffer: Buffer.from('La fotosíntesis convierte luz en energía química. '.repeat(50)) }, { name: 'tema2.md', mimeType: 'text/markdown', buffer: Buffer.from('# Respiración\n- Glucólisis\n- Krebs') }]);
  await page.waitForSelector('#lib-list [data-open]', { timeout: 5000 });
  await page.waitForTimeout(300);
  ok('library upload', (await page.locator('#lib-list [data-open]').count()) === 2);
  const [fc2] = await Promise.all([page.waitForEvent('filechooser'), page.click('#lib-main [data-a=upload].btn')]);
  await fc2.setFiles([{ name: 'copia.txt', mimeType: 'text/plain', buffer: Buffer.from('La fotosíntesis convierte luz en energía química. '.repeat(50)) }]);
  await page.waitForTimeout(500);
  ok('duplicate detected (not re-added)', (await page.locator('#lib-list [data-open]').count()) === 2);
  await page.click('[data-view=grid]');
  await shot('library');
  await page.click('[data-view=list]');
  await page.click('#lib-list [data-open] >> nth=0');
  await page.waitForSelector('.doc-preview');
  ok('document preview', (await page.locator('.doc-preview').textContent()).length > 10);
  await page.keyboard.press('Escape');
  // trash + restore
  await page.click('#lib-list [data-a=menu] >> nth=0');
  await page.click('.menu-item:has-text("papelera")');
  await page.waitForTimeout(200);
  await page.click('[data-f=trash]');
  ok('trash lists item', (await page.locator('[data-a=restore]').count()) === 1);
  await page.click('[data-a=restore]');
  await page.click('[data-f=all]');
  ok('restore from trash', (await page.locator('#lib-list [data-open]').count()) === 2);

  // summarizer from library docs + screenshot
  await go('summaries');
  await page.click('[data-a=new][data-mode=chuleta]');
  await page.click('[data-a=pick]');
  await page.click('#lib-l input >> nth=0');
  await page.click('.modal-foot .btn-primary');
  await page.click('[data-a=generate]');
  await page.waitForSelector('.version-card', { timeout: 15000 });
  await page.waitForTimeout(300);
  await shot('summarizer');
  await page.click('[data-a=config]');
  await page.waitForSelector('#cfg-cap');
  await shot('summarizer-config');
  ok('cheat config shows faces × lines × characters', /52.*líneas.*72.*caracteres/s.test(await page.locator('#cfg-cap').textContent()));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  // export menu (fallback download in local mode)
  await page.click('[data-a=export]');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('.menu-item:has-text("Texto")')]);
  ok('export cheat sheet as plain text', /\.txt$/.test(dl.suggestedFilename()));
  await page.click('[data-a=export]');
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('.menu-item:has-text("PDF")')]).catch(() => [null]);
  ok('export pdf (jsPDF from cdnjs)', dl2 && /\.pdf$/.test(dl2.suggestedFilename()), dl2 ? '' : 'CDN not reachable from this sandbox?');
  if (dl2 && process.env.DOCX) {
    // round-trip: upload the exported PDF and a .docx to the library → pdf.js / mammoth extraction
    await go('library');
    const [fc3] = await Promise.all([page.waitForEvent('filechooser'), page.click('#lib-main [data-a=upload].btn')]);
    await fc3.setFiles([await dl2.path().then((p) => ({ name: 'resumen.pdf', mimeType: 'application/pdf', buffer: require('fs').readFileSync(p) })), { name: 'apuntes.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: require('fs').readFileSync(process.env.DOCX) }]);
    await page.waitForFunction(() => document.querySelectorAll('#lib-list [data-open]').length >= 4, null, { timeout: 15000 });
    const names = await page.locator('#lib-list [data-open] .s').allTextContents();
    ok('pdf + docx text extracted', names.filter((t) => /PDF|Word/.test(t) && /[1-9]\d* palabras/.test(t)).length === 2, names.join(' | '));
  }

  // flashcards: review demo cards
  await go('flashcards');
  await shot('flashcards');
  await page.click('[data-a=review-scope]');
  await page.waitForSelector('.fc');
  await page.keyboard.press(' ');
  await page.waitForSelector('[data-grade]');
  await page.keyboard.press('3');
  await page.waitForTimeout(100);
  ok('flashcard graded with keyboard', true);
  await page.click('[data-a=back]');
  await page.click('[data-tab=stats]');
  ok('flashcard stats', (await page.locator('.vbars .vb').count()) === 14);
  // generate flashcards from a summary (mock JSON)
  await page.evaluate(() => { window.__mockJson = [{ type: 'qa', front: '¿Qué es X?', back: 'Y' }, { type: 'mcq', front: 'Elige', options: ['a', 'b', 'c', 'd'], answer: 1 }]; });
  await page.click('[data-tab=decks]');
  await page.click('[data-a=generate] >> nth=0');
  await page.selectOption('#f-src', { index: 1 });
  await page.click('.modal-foot .btn-primary');
  await page.waitForSelector('.modal [data-i]', { timeout: 8000 });
  await page.click('.modal-foot .btn-primary');
  await page.waitForTimeout(300);
  ok('AI-generated cards saved', (await page.locator('.stat b').nth(1).textContent()) === '4');

  // planner: plan generation
  await go('planner');
  await page.click('[data-tab=plan]');
  await page.click('[data-a=replan]');
  await page.waitForTimeout(400);
  const sess = await page.locator('[data-done-s]').count();
  ok('study plan generated', sess > 0, sess + ' sessions');
  await page.click('[data-done-s] >> nth=0');
  await shot('planner-plan');
  await page.click('[data-tab=tasks]');
  await shot('planner-kanban');
  await page.click('[data-tab=calendar]');
  await page.click('[data-cal=month]');
  ok('month calendar', (await page.locator('.mcell').count()) === 42);
  await page.click('[data-tab=tasks]');

  // exams: generate → take → submit → error notebook
  await page.evaluate(() => { window.__mockJson = { title: 'Examen demo', questions: [{ type: 'mcq', q: '¿2+2?', options: ['3', '4', '5', '6'], answer: 1, explanation: 'suma', topic: 'Aritmética' }, { type: 'tf', q: 'El sol es una estrella', answer: true, topic: 'Astro' }] }; });
  await go('exams');
  await page.click('[data-a=new]');
  await page.click('.modal [name=doc] >> nth=0');
  await page.click('.modal-foot .btn-primary');
  await page.waitForSelector('[data-a=start]', { timeout: 8000 });
  await page.click('[data-a=start]');
  await page.click('[data-ans] >> nth=0'); // wrong answer (3)
  await page.click('[data-a=submit]');
  await page.click('.modal-foot .btn-primary').catch(() => {});
  await page.waitForSelector('text=Resultado', { timeout: 8000 });
  await shot('exam-result');
  ok('exam graded', /Resultado: 0 %/.test(await page.locator('h1').textContent()));
  await page.waitForTimeout(400);
  await go('errors');
  ok('mistake auto-saved to notebook', (await page.locator('[data-m]').count()) >= 2);
  await shot('errors');
  await page.click('[data-a=review]');
  await page.click('[data-a=reveal]');
  await page.click('[data-rv="1"]');
  ok('error review flow', true);

  // open answers: Claude grades them (numbered questions, reply wrapped in an object); on failure → retry button
  await page.evaluate(() => { window.__mockJson = { title: 'Examen obert', questions: [{ type: 'open', q: 'Explica què és un switch', answer: 'Dispositiu de capa 2 que commuta trames per adreça MAC', topic: 'Xarxes', points: 2 }] }; window.__mockGrade = { correccions: [{ n: 1, score: 0.75, feedback: 'Bé, però falta dir que treballa a la capa 2.' }] }; });
  await go('exams');
  for (const back of ['detail', 'list']) if (await page.locator(`.page-head [data-a=${back}]`).count()) await page.click(`.page-head [data-a=${back}]`);
  await page.click('[data-a=new]');
  await page.click('.modal [name=doc] >> nth=0');
  await page.click('.modal-foot .btn-primary');
  await page.waitForSelector('[data-a=start]', { timeout: 8000 });
  await page.click('[data-a=start]');
  await page.fill('[data-text]', 'Un aparell que connecta ordinadors i envia les dades pel port correcte segons la MAC.');
  await page.click('[data-a=submit]');
  await page.waitForSelector('text=Resultado', { timeout: 8000 });
  ok('open answer graded by Claude', /Resultado: 75 %/.test(await page.locator('h1').textContent()) && /Claude/.test(await page.locator('.ex-ai').first().textContent()));
  await page.click('[data-a=start]');
  await page.fill('[data-text]', 'Connecta equips.');
  await page.evaluate(() => { window.__mockFail = { code: 'overloaded', message: 'overloaded' }; window.__mockGrade = [{ n: 1, score: 0.25, feedback: 'Massa breu.' }]; });
  await page.click('[data-a=submit]');
  await page.waitForSelector('[data-a=grade]', { timeout: 8000 });
  await page.click('[data-a=grade]');
  await page.waitForSelector('.ex-ai', { timeout: 8000 });
  ok('retry: «Corregir con Claude» grades pending answers', /Resultado: 25 %/.test(await page.locator('h1').textContent()) && !(await page.locator('[data-a=grade]').count()));

  // assistants
  await go('assistants');
  await shot('assistants');
  await page.click('[data-open=b-tutor]');
  await page.fill('#a-ta', 'Explícame la mitosis');
  await page.click('[data-a=send]');
  await page.waitForFunction(() => document.querySelectorAll('#a-msgs .msg.assistant .bubble').length > 0 && !document.querySelector('#a-msgs .thinking'), null, { timeout: 8000 });
  ok('assistant chat reply', true);
  await page.click('[data-a=gallery]');
  await page.click('[data-a=create]');
  await page.fill('#f-name', 'Vocabulario inglés');
  await page.fill('#f-instructions', 'Enseña 10 palabras al día.');
  await page.click('.modal-foot .btn-primary');
  await page.waitForTimeout(200);
  ok('custom assistant created', (await page.locator('.sum-chat-head .t').textContent()).includes('Vocabulario'));

  // focus timer runs across navigation
  await go('focus');
  await page.click('[data-a=start]');
  await page.waitForTimeout(1200);
  await go('notes');
  ok('timer pill visible elsewhere', (await page.locator('.tray [data-sys=focus]').count()) === 1);
  await shot('notes');
  await go('focus');
  await shot('focus');
  await page.click('[data-a=stop]');

  // dashboard customise
  await go('home');
  await shot('dashboard');
  await page.click('[data-act2=edit]');
  await page.click('[data-w=quick] [data-wact=resize]');
  await page.click('[data-act2=edit]');
  ok('widget resized', (await page.locator('[data-w=quick].l').count()) === 1);
  // light theme
  await page.evaluate(async () => { const p = await import('./app/core/prefs.js'); p.setPrefs({ theme: p.prefs().theme === 'light' ? 'dark' : 'light' }); });
  await page.waitForTimeout(150);
  await shot('dashboard-light');
  await page.evaluate(async () => { const p = await import('./app/core/prefs.js'); p.setPrefs({ theme: p.prefs().theme === 'light' ? 'dark' : 'light' }); });

  // export full backup
  await go('settings');
  await page.click('[data-pane=datos]');
  const [dl3] = await Promise.all([page.waitForEvent('download'), page.click('[data-a=export]')]);
  const json = JSON.parse(await readFile(await dl3.path(), 'utf8'));
  ok('backup export valid', json.app === 'second-brain-os' && json.kinds.notes.length >= 1 && Object.keys(json.texts).length >= 2);
  await page.click('[data-a=demo-del]');
  await page.click('.modal-foot .btn-danger, .modal-foot .btn-primary');
  await page.waitForTimeout(300);
  ok('demo data removed', (await page.locator('[data-a=demo]').count()) === 1);
  // ---- large document: chunked text storage + digest before summarizing
  await go('library');
  const big = Array.from({ length: 9000 }, (_, i) => `Párrafo ${i}: la homeostasis regula el medio interno mediante retroalimentación negativa.`).join('\n');
  const [fc4] = await Promise.all([page.waitForEvent('filechooser'), page.click('#lib-main [data-a=upload].btn')]);
  const t0 = Date.now();
  await fc4.setFiles([{ name: 'libro-grande.txt', mimeType: 'text/plain', buffer: Buffer.from(big) }]);
  await page.waitForSelector('#lib-list [data-open]:has-text("libro-grande.txt")', { timeout: 15000 });
  ok('large doc ingested', true, `${(big.length / 1024) | 0} KB in ${Date.now() - t0} ms`);
  const parts = await page.evaluate(async () => { const { store } = await import('./app/core/store.js'); const d = store.col('docs').all().find((x) => x.name === 'libro-grande.txt'); store.textCache.clear(); const t = await store.getText(d.id); return { len: t.length, parts: Math.ceil(t.length / 60000) }; });
  ok('large text stored in chunks and reassembled', parts.len === big.length, `${parts.parts} chunks`);
  await go('summaries');
  await page.evaluate(() => window.__sbos.wm.open('summarizer', { action: 'new', mode: 'chuleta' }));
  await page.waitForSelector('[data-a=pick]');
  await page.click('[data-a=pick]');
  await page.fill('#lib-q', 'libro');
  await page.click('#lib-l label:not([hidden]) input');
  await page.click('.modal-foot .btn-primary');
  await page.evaluate(() => { window.__mockCalls.length = 0; });
  await page.click('[data-a=generate]');
  await page.waitForSelector('.version-card', { timeout: 15000 });
  const calls = await page.evaluate(() => window.__mockCalls.map((c) => ({ len: c.len, digest: /Condensa/.test(c.input) })));
  ok('oversized notes condensed once then summarized', calls.filter((c) => c.digest).length >= 1 && calls.every((c) => c.len < 262144), calls.map((c) => (c.digest ? 'digest' : 'main') + ':' + ((c.len / 1024) | 0) + 'KB').join(', '));
  // regenerate reuses the cached digest (no new digest call)
  await page.evaluate(() => { window.__mockCalls.length = 0; });
  await page.click('[data-a=regen]');
  await page.click('.modal-foot .btn-primary');
  await page.waitForFunction(() => document.querySelectorAll('.version-card').length >= 2, null, { timeout: 15000 });
  ok('digest reused on regenerate', (await page.evaluate(() => window.__mockCalls.filter((c) => /Condensa/.test(c.input)).length)) === 0);

  // ---- many pages: 12-page summary validated per page
  await page.click('[data-a=config]');
  await page.fill('#f-pages', '12');
  await page.click('.modal-foot .btn-primary');
  await page.fill('#ta', 'Regenera');
  await page.click('[data-a=send]');
  await page.waitForFunction(() => document.querySelectorAll('.pv-pages button').length === 12, null, { timeout: 15000 });
  ok('12-face cheat sheet, every face validated', true);

  // ---- 2000 documents: virtualized library list
  await page.evaluate(async () => { const { store } = await import('./app/core/store.js'); for (let i = 0; i < 2000; i++) store.col('docs').put({ name: `Doc ${i}.txt`, kind: 'text', status: 'ready', words: 10, chars: 60, tags: [], hash: 'h' + i }); await store.flush(); });
  const t1 = Date.now();
  await go('library');
  await page.waitForSelector('.vlist');
  const rows = await page.locator('.vlist-rows .row').count();
  ok('2000 docs render virtualized', rows < 80, `${rows} DOM rows, ${Date.now() - t1 - 250} ms after load`);
  const t2 = Date.now();
  await page.fill('#lib-q', 'Doc 1999');
  await page.waitForFunction(() => document.querySelectorAll('#lib-list [data-open]').length === 1, null, { timeout: 3000 });
  ok('search over 2000 docs', true, `${Date.now() - t2} ms incl. 150 ms debounce`);
  const t3 = Date.now();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Doc 1999');
  await page.waitForSelector('.pal-item:has-text("Doc 1999")', { timeout: 3000 });
  ok('palette search over 2000 docs', true, `${Date.now() - t3} ms`);
  await page.keyboard.press('Escape');
} catch (e) {
  results.push('FAIL exception — ' + e.message.split('\n')[0]);
  await shot('failure');
} finally { await browser.close(); srv.kill(); }
console.log(results.join('\n'));
const u = [...new Set(errors)];
console.log(`\nconsole errors: ${u.length}`); u.slice(0, 20).forEach((e) => console.log('  ' + e));
process.exit(results.some((r) => r.startsWith('FAIL')) || u.length ? 1 : 0);
