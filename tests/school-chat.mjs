// e2e for "Notas y deberes" (Google Calendar/Sheets via mocked mcp) and "Chat con Claude".
// node tests/school-chat.mjs [screenshotDir]
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright');
const PORT = 5193, shots = process.argv[2];
if (shots) await mkdir(shots, { recursive: true });
const srv = spawn('node', ['tools/serve.mjs', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const base = `http://localhost:${PORT}/`;
const mock = await readFile(new URL('./mock-claude.js', import.meta.url), 'utf8');
const browser = await chromium.launch();
const results = [], errors = [];
const ok = (n, c, x = '') => results.push(`${c ? 'PASS' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`);
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
await ctx.addInitScript(mock);
if (process.env.MOCKDB) await ctx.addInitScript(() => { try { localStorage.setItem('mockdb', '1'); } catch {} });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const shot = (n) => shots && page.screenshot({ path: `${shots}/${n}.png` });
const calls = (tool) => page.evaluate((t) => window.__mcpCalls.filter((c) => c.tool === t).map((c) => c.input), tool);
const openApp = async (pg, r) => {
  if (!(await pg.evaluate(() => !!window.__sbos).catch(() => false))) { await pg.goto(base); await pg.waitForSelector('#clk'); }
  await pg.evaluate(async (r) => { const w = window.__sbos.wm; w.closeAll(); const { registry } = await import('./app/core/registry.js'); const m = registry.byRoute(r === 'home' ? 'panel' : r) || registry.get(r); await w.open(m.id); }, r);
  await pg.waitForTimeout(250);
};
const say = async (text) => { await page.fill('#sc-in', text); await page.press('#sc-in', 'Enter'); };
try {
  await openApp(page, 'school');
  await page.waitForSelector('[data-s=find-sheet]');
  await page.click('[data-s=find-sheet]');
  await page.waitForSelector('text=3 asignaturas');
  ok('sheet found via Drive and tabs read (Resumen excluded)', true);
  await page.click('[data-s=load-cals]');
  await page.waitForTimeout(300);
  const cfg = await page.evaluate(async () => (await import('./app/core/store.js')).store.meta('school'));
  ok('calendars auto-selected by name', cfg.tasksName === 'Tasks' && /SMX/.test(cfg.className), `${cfg.tasksName} / ${cfg.className}`);
  await shot('school-setup');

  // grade
  await say('un 10 en el examen de Programació del RA2');
  await page.waitForSelector('[data-s=go]');
  const prev = await page.locator('#sc-action').textContent();
  ok('grade preview targets first free row of RA2 block', /celda\s*E11/.test(prev), prev.match(/celda\s*\S+/)?.[0]);
  await shot('school-grade-preview');
  await page.click('[data-s=go]');
  await page.waitForSelector('text=Nota guardada');
  const upd = (await calls('update_values'))[0];
  ok('sheet write range + values', upd.range === "'Programació'!E11:F11" && upd.values[0][0] === 'Examen JavaScript' && upd.values[0][1] === 10, JSON.stringify(upd));
  ok('read-back shows recomputed RA grade', /Nota del RA2 ahora: 8,9/.test(await page.locator('#sc-action').textContent()));

  // homework
  await say('tengo deberes de programación para el martes');
  await page.waitForSelector('[data-s=go]');
  ok('homework at class time', (await page.locator('#h-start').inputValue()) === '12:30' && (await page.locator('#h-end').inputValue()) === '13:30');
  await shot('school-homework-preview');
  await page.click('[data-s=go]');
  await page.waitForSelector('text=en amarillo');
  const ce = (await calls('create_event'))[0];
  ok('create_event: Tasks calendar, yellow, Europe/Madrid, local time', ce.calendarId === 'tasks@example.test' && ce.colorId === '5' && ce.timeZone === 'Europe/Madrid' && /T12:30:00$/.test(ce.startTime) && ce.summary === 'Programació - Ejercicios', JSON.stringify(ce));
  ok('pending list shows it', (await page.locator('[data-done]').count()) === 1);
  const task = await page.evaluate(async () => { const { store } = await import('./app/core/store.js'); await store.load('tasks'); return store.col('tasks').all().find((t) => t.source === 'calendar'); });
  ok('planner task created', !!task && task.status === 'todo');

  // duplicate guard
  await say('tengo deberes de programación para el martes');
  await page.waitForSelector('text=Ya existe');
  ok('duplicate not created again', (await page.locator('[data-s=go]').count()) === 0 && (await calls('create_event')).length === 1);
  await page.click('[data-s=cancel]');

  // done → gray + ✅
  await say('ya he hecho los deberes de programación');
  await page.waitForSelector('[data-s=go]');
  await page.click('[data-s=go]');
  await page.waitForSelector('text=en gris con ✅');
  const ue = (await calls('update_event'))[0];
  ok('update_event: graphite + ✅ title', ue.colorId === '8' && ue.summary === '✅ Programació - Ejercicios', JSON.stringify(ue));
  ok('pending list emptied', (await page.locator('[data-done]').count()) === 0);
  const task2 = await page.evaluate(async () => { const { store } = await import('./app/core/store.js'); return store.col('tasks').all().find((t) => t.source === 'calendar'); });
  ok('planner task marked done', task2.status === 'done');

  // checkbox path
  await say('tengo deberes de xarxes para el lunes');
  await page.waitForSelector('[data-s=go]');
  const noClass = await page.locator('#sc-action').textContent();
  ok('subject without class that day asks for time', /No encuentro Xarxes/.test(noClass));
  await page.fill('#h-start', '16:00'); await page.fill('#h-end', '17:00');
  await page.click('[data-s=go]');
  await page.waitForSelector('[data-done]');
  await shot('school-lists');
  await page.check('[data-done]');
  await page.waitForFunction(() => !document.querySelector('[data-done]'), null, { timeout: 5000 });
  ok('checkbox marks done in calendar', (await calls('update_event')).length === 2);

  // "other" message
  await say('hola qué tal');
  await page.waitForSelector('text=No es una nota');
  ok('non-matching message explained, nothing written', (await calls('create_event')).length === 2);

  // homework deleted/moved in Google → its local mirror is marked gone (not shown twice), no data deleted
  const goneRes = await page.evaluate(async () => {
    const { store } = await import('./app/core/store.js');
    const d = new Date(); d.setDate(d.getDate() + 2); const k = d.toISOString().slice(0, 10);
    const h = store.col('homework').put({ eventId: 'deleted-in-google', calendarId: 'tasks@example.test', summary: 'IPO - Borrado en Google', title: 'x', date: k, start: '09:00', status: 'pending' });
    window.__sbos.wm.close('school'); await new Promise((r) => setTimeout(r, 200)); await window.__sbos.wm.open('school'); await new Promise((r) => setTimeout(r, 1200));
    return store.col('homework').get(h.id)?.status;
  });
  ok('homework whose Google event disappeared is marked gone (kept, not shown)', goneRes === 'gone', goneRes);

  // "hecho" with a completed calendar configured: copy with ✅ there, then delete the original
  const mv = await page.evaluate(async () => {
    const { store } = await import('./app/core/store.js');
    const m = await window.claude.use('mcp');
    const d = new Date(); d.setDate(d.getDate() + 3); const k = d.toISOString().slice(0, 10);
    const r = await m.callTool('Google Calendar', 'create_event', { calendarId: 'tasks@example.test', summary: 'Xarxes - Mover a hechas', startTime: `${k}T10:30:00`, endTime: `${k}T11:30:00`, timeZone: 'Europe/Madrid' });
    const ev = r.payload || r; const evId = ev.id || JSON.parse(r.content?.[0]?.text || '{}').id;
    store.setMeta('school', { doneCal: 'done@group.calendar.example.test', doneName: 'Cosas Completadas', doneSet: true });
    const h = store.col('homework').put({ eventId: evId, calendarId: 'tasks@example.test', summary: 'Xarxes - Mover a hechas', title: 'x', date: k, start: '10:30', status: 'pending' });
    window.__mcpCalls.length = 0;
    window.__sbos.wm.close('school'); await new Promise((r2) => setTimeout(r2, 200)); await window.__sbos.wm.open('school'); await new Promise((r2) => setTimeout(r2, 900));
    return { hid: h.id, evId };
  });
  await page.click(`.win[data-app=school] [data-done="${mv.hid}"]`);
  await page.waitForTimeout(900);
  const created = (await calls('create_event')).pop() || {};
  const deleted = (await calls('delete_event')).map((x) => x.eventId);
  const hwAfter = await page.evaluate(async (id) => (await import('./app/core/store.js')).store.col('homework').get(id), mv.hid);
  ok('done → copied with ✅ to «Cosas Completadas» and original deleted', created.calendarId === 'done@group.calendar.example.test' && created.summary === '✅ Xarxes - Mover a hechas' && /T10:30:00$/.test(created.startTime) && deleted.includes(mv.evId) && hwAfter.status === 'done' && hwAfter.calendarId === 'done@group.calendar.example.test' && hwAfter.eventId !== mv.evId, JSON.stringify({ created, deleted, hw: hwAfter && { s: hwAfter.status, c: hwAfter.calendarId } }));

  // chat with model + effort
  await openApp(page, 'chat');
  await page.waitForSelector('#ch-model');
  await page.selectOption('#ch-model', 'claude-opus-5-5');
  await page.selectOption('#ch-effort', 'high');
  await page.fill('#ch-ta', 'Hola Claude');
  await page.press('#ch-ta', 'Enter');
  await page.waitForSelector('.msg.assistant .meta span', { timeout: 8000 });
  const meta = await page.locator('.msg.assistant .meta span').first().textContent();
  ok('reply labelled with model and effort', /Opus 5\.5 · esfuerzo alto/.test(meta), meta);
  let last = await page.evaluate(() => window.__mockCalls.at(-1).opts);
  ok('sample called with model, effort and matching tier', last.model === 'claude-opus-5-5' && last.effort === 'high' && last.modelTier === 'complex', JSON.stringify(last));
  await page.selectOption('#ch-model', 'claude-fable-5-2');
  await page.selectOption('#ch-effort', '');
  await page.fill('#ch-ta', 'Otra pregunta');
  await page.press('#ch-ta', 'Enter');
  await page.waitForFunction(() => document.querySelectorAll('.msg.assistant .meta span').length >= 2, null, { timeout: 8000 });
  const meta2 = await page.locator('.msg.assistant .meta span').nth(1).textContent();
  ok('fallback disclosed when model unavailable', /no estaba disponible/.test(meta2), meta2);
  last = await page.evaluate(() => window.__mockCalls.at(-1).opts);
  ok('no effort sent when automatic', last.effort === undefined);
  const turns = await page.evaluate(() => window.__mockCalls.at(-1).input);
  ok('history sent to Claude', /Hola Claude/.test(turns));
  await page.selectOption('#ch-model', 'tier:quick');
  await page.fill('#ch-ta', 'rápido');
  await page.press('#ch-ta', 'Enter');
  await page.waitForFunction(() => document.querySelectorAll('.msg.assistant .meta span').length >= 3, null, { timeout: 8000 });
  last = await page.evaluate(() => window.__mockCalls.at(-1).opts);
  ok('tier choice sends modelTier only', last.modelTier === 'quick' && !last.model);
  await shot('chat');
  await page.waitForTimeout(700);
  await page.reload();
  await page.waitForSelector('#clk'); if (!(await page.locator('#ch-ta').count())) await openApp(page, 'chat');
  await page.waitForSelector('.ch-hello');
  const fresh = (await page.locator('.msg.assistant').count()) === 0 && (await page.locator('.ch-sugg-b').count()) > 0;
  await page.click('.ch-row');
  await page.waitForSelector('.msg.assistant');
  ok('reopening Chat starts a NEW chat; the old one stays in the list with its messages + model', fresh && (await page.locator('.msg.assistant').count()) === 3 && (await page.locator('#ch-model').inputValue()) === 'tier:quick');

  // no-mcp degraded state
  await page.evaluate(() => localStorage.setItem('nomcp', '1'));
  await page.reload(); await page.waitForSelector('#clk'); await openApp(page, 'school');
  await page.waitForSelector('text=no están disponibles en esta vista');
  ok('no connectors → clear banner', true);
  await page.evaluate(() => localStorage.removeItem('nomcp'));

  // phone widths
  const m = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await m.addInitScript(mock);
  const mp = await m.newPage();
  for (const r of ['school', 'chat']) {
    await openApp(mp, r); await mp.waitForTimeout(150);
    const w = await mp.evaluate(() => Math.max(document.documentElement.scrollWidth, document.querySelector('.view').scrollWidth));
    ok(`mobile ${r}: fits width`, w <= 392, 'width ' + w);
    if (shots) await mp.screenshot({ path: `${shots}/phone-${r}.png` });
  }
  await m.close();
} catch (e) { results.push('FAIL exception — ' + e.message.split('\n')[0]); await shot('failure'); }
finally { await browser.close(); srv.kill(); }
console.log(results.join('\n'));
const u = [...new Set(errors)];
console.log(`\nconsole errors: ${u.length}`); u.slice(0, 20).forEach((e) => console.log('  ' + e));
process.exit(results.some((r) => r.startsWith('FAIL')) || u.length ? 1 : 0);
