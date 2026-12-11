// End-to-end smoke test: node tests/smoke.mjs  (starts the dev server itself)
// Exercises every module's main view, the summarizer pipeline with a mocked
// Claude, persistence across reload, module disable (data kept), responsive
// layout, and reports console errors and timings.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright');

const PORT = 5199;
const srv = spawn('node', ['tools/serve.mjs', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const base = `http://localhost:${PORT}/`;
const browser = await chromium.launch();
const results = [];
const errors = [];
const openApp = async (pg, r) => {
  if (!(await pg.evaluate(() => !!window.__sbos).catch(() => false))) { await pg.goto(base); await pg.waitForSelector('#clk'); }
  await pg.evaluate(async (r) => { const w = window.__sbos.wm; w.closeAll(); const { registry } = await import('./app/core/registry.js'); const m = registry.byRoute(r === 'home' ? 'panel' : r) || registry.get(r); await w.open(m.id); }, r);
  await pg.waitForTimeout(250);
};
const ok = (name, cond, extra = '') => { results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); };
const mock = await (await import('node:fs/promises')).readFile(new URL('./mock-claude.js', import.meta.url), 'utf8');

async function newPage(viewport = { width: 1400, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  await ctx.addInitScript(mock);
  if (process.env.MOCKDB) await ctx.addInitScript(() => { try { localStorage.setItem('mockdb', '1'); } catch {} });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  return { ctx, page };
}

try {
  const { ctx, page } = await newPage();
  const t = Date.now();
  await page.goto(base);
  await page.waitForSelector('#clk');
  ok('boot to dashboard', true, `${Date.now() - t} ms (incl. server)`);
  const bootMs = await page.evaluate(() => window.__sbos.perf.boot);
  ok('boot perf measured', bootMs > 0 && bootMs < 2000, `app boot ${bootMs} ms`);

  // Command palette
  await page.keyboard.press('Control+k');
  await page.waitForSelector('.pal');
  await page.keyboard.type('notas');
  await page.waitForTimeout(150);
  ok('palette filters commands', (await page.locator('.pal-item').count()) > 0);
  await page.keyboard.press('Escape');

  // Every module mounts without error
  for (const r of ['jarvis', 'school', 'grades', 'entreno', 'rutina', 'navegador', 'chat', 'summaries', 'library', 'planner', 'flashcards', 'exams', 'errors', 'notes', 'assistants', 'focus', 'modules', 'settings', 'home']) {
    const n0 = errors.length;
    const t1 = Date.now();
    await openApp(page, r);
    await page.waitForTimeout(250);
    const failed = await page.locator('.view .empty h3', { hasText: 'No se pudo abrir' }).count();
    ok(`module ${r} mounts`, failed === 0 && errors.length === n0, `${Date.now() - t1} ms${errors.length > n0 ? ' ' + errors.slice(n0).join(' | ') : ''}`);
  }

  // Summarizer flow with pasted text
  await openApp(page, 'summaries');
  await page.waitForTimeout(200);
  await page.click('[data-a=new][data-mode=chuleta]');
  await page.click('[data-a=paste]');
  await page.fill('#pd-in', 'Tema 1. La célula es la unidad básica de la vida. '.repeat(40));
  await page.click('.modal-foot .btn-primary');
  await page.waitForSelector('.att');
  ok('paste creates attachment', (await page.locator('.att').count()) === 1);
  await page.click('[data-a=generate]');
  await page.waitForSelector('.version-card', { timeout: 15000 });
  await page.waitForTimeout(300);
  ok('cheat sheet generated', true);
  const pages = await page.locator('.pv-pages button').count();
  ok('cheat sheet split into requested faces', pages === 2, `${pages} faces`);
  const sheet = await page.evaluate(() => ({ rows: document.querySelectorAll('.cheat-sheet li').length, text: document.querySelector('.cheat-sheet').textContent, occ: document.querySelector('.occ-row').textContent }));
  ok('face shows 52 numbered lines, plain text (no Markdown)', sheet.rows === 52 && !/[#*|]/.test(sheet.text) && /TEMA 1:/.test(sheet.text), JSON.stringify(sheet).slice(0, 160));
  ok('line counter (lines of 52, chars without spaces)', /de 52 líneas/.test(sheet.occ) && /sin espacios/.test(sheet.occ), sheet.occ);
  // chat follow-up
  await page.fill('#ta', 'Haz que todo esto me quepa en tres páginas');
  await page.click('[data-a=send]');
  await page.waitForFunction(() => document.querySelectorAll('.version-card').length >= 2, null, { timeout: 15000 });
  ok('chat follow-up creates version with 3 faces', (await page.locator('.pv-pages button').count()) === 3);
  // question → chat answer, not a new version
  await page.click('[data-a=qa][data-id=questions]');
  await page.waitForFunction(() => document.querySelectorAll('.msg.assistant .bubble.prose').length >= 1, null, { timeout: 15000 });
  ok('quick action answer as chat', (await page.locator('.version-card').count()) === 2);
  // edit page manually
  await page.click('[data-a=edit]');
  await page.fill('#page-edit', '# Editado\n- texto');
  await page.waitForTimeout(600);
  ok('manual edit creates version', (await page.locator('[data-a=version] option').count()) >= 3);
  // cancel
  await page.evaluate(() => { window.__mockFail = { code: 'upstream_error', message: 'x' }; });
  await page.fill('#ta', 'Comprime');
  await page.click('[data-a=send]');
  await page.waitForSelector('[data-a=retry]', { timeout: 10000 });
  ok('error shows retry', true);

  // study summary (resumen): formatted, no page limit
  await page.click('[data-a=toggle-list]').catch(() => {});
  await page.evaluate(() => document.querySelector('[data-a=home]')?.click());
  await page.waitForSelector('[data-a=new][data-mode=resumen]');
  await page.click('[data-a=new][data-mode=resumen]');
  await page.click('[data-a=paste]');
  await page.fill('#pd-in', 'Tema 1. El rack mide 19 pulgadas. '.repeat(40));
  await page.click('.modal-foot .btn-primary');
  await page.waitForSelector('.att');
  await page.click('[data-a=generate]');
  await page.waitForSelector('.rs-doc h2', { timeout: 15000 });
  const rs = await page.evaluate(() => ({ h1: document.querySelector('.rs-doc h1')?.textContent, bands: document.querySelectorAll('.rs-doc h2').length, hl: [...document.querySelectorAll('.rs-doc u.hl')].map((u) => u.className), table: !!document.querySelector('.rs-doc table th'), callout: /Idea para recordarlo/.test(document.querySelector('.rs-doc blockquote')?.textContent || ''), legend: document.querySelectorAll('.rs-legend i').length, faces: document.querySelectorAll('.pv-pages button').length, braces: /\{\{/.test(document.querySelector('.rs-doc').textContent) }));
  ok('resumen rendered in the PDF style (title, bands, table, callout, colour underlines, legend)', /Resumen: M5/.test(rs.h1) && rs.bands === 1 && rs.table && rs.callout && rs.hl.includes('hl hl-dato') && rs.hl.includes('hl hl-ojo') && rs.legend === 6 && rs.faces === 0 && !rs.braces, JSON.stringify(rs));
  await page.fill('#ta', 'Explica mejor el patch panel');
  await page.click('[data-a=send]');
  await page.waitForFunction(() => document.querySelectorAll('.version-card').length === 2, null, { timeout: 15000 });
  ok('resumen chat edit creates a new version', /\(v2\)/.test(await page.locator('.rs-doc h1').textContent()));
  await page.click('[data-a=qa][data-id=questions]');
  await page.waitForFunction(() => document.querySelectorAll('.msg.assistant .bubble.prose').length >= 1, null, { timeout: 15000 });
  ok('resumen question answered in chat (no new version)', (await page.locator('.version-card').count()) === 2);

  // persistence across reload
  await page.waitForTimeout(800);
  await page.reload();
  await page.waitForSelector('#clk'); if (!(await page.locator('.sm-start').count())) await openApp(page, 'summaries');
  await page.waitForSelector('.sm-start', { timeout: 8000 });
  const startFresh = (await page.locator('.version-card').count()) === 0;
  await page.evaluate(() => document.querySelector('.sm-row[data-a=open]').click());
  await page.waitForSelector('.version-card', { timeout: 8000 });
  ok('reopening starts on «Nueva hoja»; summary persists in the list', startFresh && (await page.locator('.version-card').count()) >= 2);

  // notes + module disable keeps data
  await openApp(page, 'notes');
  await page.waitForTimeout(200);
  const newNote = page.locator('[data-a=new]').first();
  if (await newNote.count()) {
    await newNote.click();
    await page.fill('.note-title', 'Nota de prueba');
    await page.waitForTimeout(900);
    await openApp(page, 'modules');
    await page.waitForTimeout(200);
    await page.click('[data-toggle=notes]');
    await openApp(page, 'notes');
    await page.waitForTimeout(200);
    ok('disabled module shows disabled state', (await page.locator('[data-enable]').count()) === 1);
    await page.click('[data-enable]');
    await page.waitForTimeout(300);
    ok('data kept after re-enable', (await page.locator('text=Nota de prueba').count()) >= 1);
  }

  // mobile layout
  const m = await newPage({ width: 390, height: 844 });
  await m.page.goto(base);
  await m.page.waitForSelector('#clk');
  const sw = await m.page.evaluate(() => document.documentElement.scrollWidth);
  ok('mobile: no horizontal scroll', sw <= 390, 'scrollWidth ' + sw);
  for (const r of ['summaries', 'library', 'planner', 'notes', 'flashcards', 'focus', 'entreno', 'navegador']) {
    await openApp(m.page, r);
    await m.page.waitForTimeout(250);
    const w = await m.page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.querySelector('.view').scrollWidth));
    ok(`mobile ${r}: fits width`, w <= 392, 'width ' + w);
  }
  await m.page.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/mobile.png' : '/dev/null' }).catch(() => {});
  await m.ctx.close();
  await ctx.close();
} catch (e) {
  results.push('FAIL exception — ' + e.message);
} finally {
  await browser.close();
  srv.kill();
}
console.log(results.join('\n'));
const unique = [...new Set(errors)];
console.log(`\nconsole errors: ${unique.length}`);
unique.slice(0, 20).forEach((e) => console.log('  ' + e));
process.exit(results.some((r) => r.startsWith('FAIL')) || unique.length ? 1 : 0);
