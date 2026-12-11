// e2e for the Liquid Glass OS shell: node tests/os.mjs [screenshotDir]
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright');
const PORT = 5189, shots = process.argv[2];
if (shots) await mkdir(shots, { recursive: true });
const srv = spawn('node', ['tools/serve.mjs', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const base = `http://localhost:${PORT}/`;
const mock = await readFile(new URL('./mock-claude.js', import.meta.url), 'utf8');
const browser = await chromium.launch();
const results = [], errors = [];
const ok = (n, c, x = '') => results.push(`${c ? 'PASS' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`);
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
await ctx.addInitScript(mock);
if (process.env.MOCKDB) await ctx.addInitScript(() => { try { localStorage.setItem('mockdb', '1'); } catch {} });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const shot = (n) => shots && page.screenshot({ path: `${shots}/${n}.png` });
const ev = (fn, a) => page.evaluate(fn, a);
const confirm = async () => { await page.waitForSelector('.modal-foot .btn-primary, .modal-foot .btn-danger', { timeout: 4000 }); await page.click('.modal-foot .btn-primary, .modal-foot .btn-danger'); };

try {
  // ---- 1. migration from a v1 store: snapshot BEFORE migrating, data preserved, dark forced
  await page.goto(base);
  await page.waitForSelector('#clk');
  await ev(async () => { const { store } = await import('./app/core/store.js'); store.setMeta('schema', { version: 1 }); store.setMeta('settings', { theme: 'system', name: 'Quim' }); await store.load('notes'); store.col('notes').put({ title: 'Nota antigua v1', body: 'conservar' }); const { defaultDesktop } = await import('./app/shell/apps.js'); const items = defaultDesktop(); items.splice(3, 0, { id: 'f_ciber', type: 'folder', name: 'Ciberseguridad', items: [{ id: 'i_chat_ciber', type: 'link', app: 'chat', params: { profile: 'ciber' } }] }, { id: 'f_empresa', type: 'folder', name: 'Empresa', items: [{ id: 'i_projects', type: 'app', app: 'projects' }] }); items.forEach((f) => { if (f.items) f.items = f.items.filter((x) => x.app !== 'projects' || f.id === 'f_empresa'); }); store.setMeta('desktop', { items, known: [] }); store.setMeta('calendar', { cats: [{ id: 'empresa', name: 'Empresa', color: '#fff' }], hidden: { personal: true } }); await store.flush(); });
  await page.reload();
  await page.waitForSelector('#clk');
  await page.waitForTimeout(600);
  const mig = await ev(async () => { const { store } = await import('./app/core/store.js'); await store.load('notes'); const b = store.meta('backups', { list: [] }).list; const snap = b.length ? await store.readSnapshot(b[0].id) : null; return { schema: store.meta('schema').version, backups: b.length, snapHasNote: !!snap?.kinds?.notes?.some((n) => n.title === 'Nota antigua v1'), note: store.col('notes').all().some((n) => n.title === 'Nota antigua v1'), theme: document.documentElement.dataset.sbTheme, folders: store.meta('desktop').items.filter((x) => x.type === 'folder').map((x) => x.id), projectsInPersonal: store.meta('desktop').items.find((x) => x.id === 'f_personal').items.some((x) => x.app === 'projects'), oldCats: !!store.meta('calendar').cats, hidden: Object.keys(store.meta('calendar').hidden || {}).length }; });
  ok('migration v1→v4 with automatic snapshot first', mig.schema === 4 && mig.backups >= 1 && mig.snapHasNote && mig.note, JSON.stringify(mig));
  ok('dark mode forced (old "system" theme)', mig.theme === 'dark');
  ok('Ciberseguridad/Empresa folders removed, Proyectos kept in Personal', !mig.folders.includes('f_ciber') && !mig.folders.includes('f_empresa') && mig.projectsInPersonal, JSON.stringify(mig.folders));
  ok('old calendar categories deleted', !mig.oldCats && mig.hidden === 0);
  const boot = await ev(() => window.__sbos.perf.boot);
  ok('desktop boot time', boot < 2000, boot + ' ms');
  const clock = await page.locator('#clk').textContent();
  ok('real clock', /\d{1,2}:\d{2}/.test(clock), clock);
  // widgets panel: fold → a visible button brings it back; the clock stays centred on screen
  const cx = () => ev(() => { const r = document.querySelector('#clk').getBoundingClientRect(); return Math.round(r.left + r.width / 2 - innerWidth / 2); });
  const c0 = await cx();
  // while the pill ⇄ panel morph runs nothing else may move or light up, and nothing re-renders
  const probe = () => ev(() => ({ others: document.getAnimations().filter((x) => { const t = x.effect?.target; return t && !t.closest?.('#d-widgets') && x.effect.getTiming().iterations !== Infinity && x.playState === 'running'; }).length, lit: !!document.querySelector('.lg-light.on'), tips: document.querySelectorAll('.tip').length }));
  await ev(() => { document.querySelector('#desk').dataset.keep = '1'; document.querySelector('.chat-chips').dataset.keep = '1'; });
  const wr0 = await page.locator('#d-widgets').boundingBox();
  await page.click('[data-wgact=collapse]'); await page.waitForTimeout(150);
  const pm1 = await probe();
  await page.waitForTimeout(750);
  const c1 = await cx(); const btnVis = await page.locator('.wg-expand').isVisible();
  await page.click('.wg-expand'); await page.waitForTimeout(200);
  const pm2 = await probe();
  await page.waitForTimeout(700);
  const wr1 = await page.locator('#d-widgets').boundingBox();
  const kept = await ev(() => document.querySelector('#desk')?.dataset.keep === '1' && document.querySelector('.chat-chips')?.dataset.keep === '1' && !document.querySelector('.wg-ghost, .desk-widgets.morphing') && !document.documentElement.classList.contains('wg-morphing'));
  ok('widgets morph: nothing else animates, no glint/tooltips, no re-render, exact final rect', !pm1.others && !pm2.others && !pm1.lit && !pm2.lit && !pm1.tips && !pm2.tips && kept && ['x', 'y', 'width', 'height'].every((k) => Math.abs(wr0[k] - wr1[k]) < 1), JSON.stringify({ pm1, pm2, kept, wr0, wr1 }));
  ok('widgets fold/unfold and clock stays centred', btnVis && (await page.locator('.wg-list .wg').count()) > 3 && Math.abs(c0) <= 1 && Math.abs(c1) <= 1, JSON.stringify({ c0, c1, btnVis }));
  // wheel paging in the widgets panel: the pointer glint must follow the card now under the pointer
  if ((await page.locator('.wg-pages button').count()) > 1) {
    const cb = await page.locator('.wg-list .wg:visible').nth(1).boundingBox();
    await page.mouse.move(cb.x + 40, cb.y + 20); await page.waitForTimeout(80);
    await page.mouse.wheel(0, 200); await page.waitForTimeout(800);
    const gl = await ev(() => { const l = document.querySelector('.lg-light'); if (!l.classList.contains('on')) return { ok: true, off: true }; const r = l.getBoundingClientRect(); const t = document.elementFromPoint(r.x + 30, r.y + 15)?.closest('.wg'); const tr = t?.getBoundingClientRect(); return { ok: !!tr && Math.abs(tr.y - r.y) < 2 && Math.abs(tr.height - r.height) < 2, r: [r.y, r.height], tr: tr && [tr.y, tr.height] }; });
    ok('glint never stays on a card that was paged away', gl.ok, JSON.stringify(gl));
    await page.mouse.wheel(0, -200); await page.waitForTimeout(600); await page.mouse.move(5, 500);
  }
  ok('greeting uses name', /Quim/.test(await page.locator('#clk-date').textContent()));
  await shot('os-desktop');

  // ---- 2. desktop icons, folders, rename persistence
  await page.click('.d-ico:has-text("Estudios")');
  await page.waitForSelector('.osp-folder #fold-grid .d-ico');
  ok('folder opens with apps', (await page.locator('#fold-grid .d-ico').count()) >= 6);
  await page.keyboard.press('Escape');
  await page.click('.d-ico:has-text("Finanzas")', { button: 'right' });
  await page.click('.menu-item:has-text("Cambiar nombre")');
  await page.fill('#pd-in', 'Dinero');
  await page.click('.modal-foot .btn-primary');
  await page.waitForTimeout(600);
  await page.reload(); await page.waitForSelector('#clk');
  ok('desktop rename persists', (await page.locator('.d-ico:has-text("Dinero")').count()) === 1);

  // ---- 3. windows: open two apps, minimize, maximize, snap, drag
  await ev(() => window.__sbos.wm.closeAll());
  await page.click('.dock [data-app=calendar]');
  await page.waitForSelector('.win[data-app=calendar] .cal');
  await page.click('.dock [data-app=chat]');
  await page.waitForSelector('.win[data-app=chat] #ch-ta');
  ok('two windows open simultaneously', (await page.locator('.win').count()) === 2);
  ok('active window highlighted', (await page.locator('.win.active[data-app=chat]').count()) === 1);
  await page.waitForTimeout(650); // let the open (zoom) animation finish before measuring
  const before = await page.locator('.win[data-app=chat]').boundingBox();
  await page.mouse.move(before.x + 200, before.y + 20); await page.mouse.down(); await page.mouse.move(before.x + 320, before.y + 90, { steps: 6 }); await page.mouse.up();
  const after = await page.locator('.win[data-app=chat]').boundingBox();
  ok('drag moves window', Math.abs(after.x - before.x - 120) < 4 && Math.abs(after.y - before.y - 70) < 4, `${Math.round(after.x - before.x)},${Math.round(after.y - before.y)}`);
  await page.click('.win[data-app=chat] [data-w=min]');
  await page.waitForTimeout(500);
  ok('minimize hides window and keeps it in dock', (await page.locator('.win[data-app=chat].hidden-app').count()) === 1 && (await page.locator('.dock [data-app=chat].open').count()) === 1);
  await page.click('.dock [data-app=chat]');
  await page.waitForTimeout(500);
  ok('dock restores minimized window', (await page.locator('.win[data-app=chat]:not(.hidden-app)').count()) === 1);
  await ev(() => window.__sbos.wm.split('chat', 'calendar'));
  await page.waitForTimeout(500);
  const L = await page.locator('.win[data-app=chat]').boundingBox(), R = await page.locator('.win[data-app=calendar]').boundingBox();
  ok('split view side by side', Math.abs(L.width - R.width) < 3 && R.x >= L.x + L.width - 3, `${Math.round(L.x)}/${Math.round(L.width)} | ${Math.round(R.x)}/${Math.round(R.width)}`);
  await shot('os-split');
  await page.dblclick('.win[data-app=calendar] .win-title');
  ok('double-click maximizes', (await page.locator('.win[data-app=calendar].max').count()) === 1);
  await page.dblclick('.win[data-app=calendar] .win-title');
  await page.waitForTimeout(500);
  await page.reload(); await page.waitForSelector('#clk');
  await page.waitForSelector('.win[data-app=calendar]', { timeout: 6000 });
  ok('open windows restored after reload', (await page.locator('.win').count()) === 2);

  // ---- 4. universal search: local intents (no Claude)
  await ev(() => window.__sbos.wm.closeAll());
  const callsBefore = await ev(() => window.__mockCalls.length);
  await page.fill('#omni-q', 'abre el calendario');
  await page.waitForTimeout(250);
  ok('omnibox: open app intent', /Abrir Calendario/.test(await page.locator('.omni-res .pal-item').first().textContent()));
  await page.fill('#omni-q', 'crea un evento mañana a las 17:00 dentista');
  await page.waitForTimeout(150);
  ok('omnibox: create-event intent parsed locally', /dentista/.test(await page.locator('.omni-res .pal-item').first().textContent()));
  await page.keyboard.press('Enter');
  await page.waitForSelector('.modal #f-title');
  ok('event editor prefilled', (await page.inputValue('#f-title')) === 'dentista' && (await page.inputValue('#f-st')) === '17:00');
  await page.click('.modal-foot .btn-primary');
  await page.waitForTimeout(400);
  await page.fill('#omni-q', '¿qué tengo mañana?');
  await page.waitForTimeout(200);
  ok('omnibox: agenda answer from real data', /dentista/.test(await page.locator('.omni-res').textContent()));
  ok('no Claude call for local intents', (await ev(() => window.__mockCalls.length)) === callsBefore);
  await page.keyboard.press('Escape');

  // ---- 5. calendar app: views, local event drag-move, conflicts, layers
  await ev(() => window.__sbos.wm.open('calendar'));
  await page.waitForSelector('.win[data-app=calendar] .tg');
  for (const v of ['day', 'month', 'year', 'agenda', 'upcoming', 'week']) { await page.click(`.win[data-app=calendar] [data-view=${v}]`); await page.waitForTimeout(80); }
  ok('all 6 calendar views render', (await page.locator('.win[data-app=calendar] .tg').count()) === 1);
  await page.click('.win[data-app=calendar] [data-c=next]').catch(() => {});
  await page.click('.win[data-app=calendar] [data-c=today]');
  const tomorrow = await ev(() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 1); return d.getTime(); });
  const colSel = `.tg-col[data-col="${tomorrow}"]`;
  if (await page.locator(colSel).count()) {
    const blk = page.locator(`${colSel} .blk:has-text("dentista")`);
    await blk.scrollIntoViewIfNeeded(); await page.waitForTimeout(100); // the grid auto-scrolls to "now"
    const bb = await blk.boundingBox();
    await page.mouse.move(bb.x + 20, bb.y + 8); await page.mouse.down(); await page.mouse.move(bb.x + 20, bb.y + 8 + 48, { steps: 8 }); await page.mouse.up();
    await page.waitForTimeout(300);
    const moved = await ev(async () => { const { store } = await import('./app/core/store.js'); const e = store.col('events').all().find((x) => x.title === 'dentista'); return new Date(e.start).getHours() + ':' + new Date(e.start).getMinutes(); });
    ok('drag event 1h later in week view', moved === '18:0', moved);
  } else ok('drag event (tomorrow in next week view)', true, 'skipped: tomorrow is in next week');
  await ev(async () => { const cal = await import('./app/core/calendar.js'); const t = new Date(); t.setDate(t.getDate() + 1); const den = (await import('./app/core/store.js')).store.col('events').all().find((x) => x.title === 'dentista'); t.setTime(den.start + 30 * 60000); await cal.createLocal({ title: 'Choque', start: t.getTime(), end: t.getTime() + 3600000, cat: 'personal' }); });
  await page.waitForTimeout(300);
  const conf = await ev(async () => { const cal = await import('./app/core/calendar.js'); return cal.conflicts(Date.now(), Date.now() + 3 * 864e5).map((e) => e.title); });
  ok('conflict detection', conf.includes('dentista') && conf.includes('Choque'), conf.join(','));
  ok('without Google: single local layer', (await page.locator('.win[data-app=calendar] [data-layer]').count()) === 1);
  await page.click('.win[data-app=calendar] [data-layer=local]');
  await page.waitForTimeout(200);
  ok('layer toggle hides its events', !(await page.locator('.win[data-app=calendar] .blk:has-text("Choque")').count()));
  await page.click('.win[data-app=calendar] [data-layer=local]');
  await shot('os-calendar');

  // ---- 6. Google Calendar two-way sync (mocked connector, real contract shapes)
  await page.click('.win[data-app=calendar] [data-c=connect]');
  await page.waitForSelector('[data-g=connect]');
  await page.click('[data-g=connect]');
  await page.waitForSelector('[data-gsel]', { timeout: 8000 });
  await page.waitForFunction(() => window.__sbos.store.meta('gcal').lastSync > 0, null, { timeout: 8000 });
  const g1 = await ev(async () => { const { store } = await import('./app/core/store.js'); const m = store.meta('gcal'); return { cals: m.calendars.length, cache: store.col('gcal').all().length, roles: m.calendars.map((c) => c.accessRole).join(','), last: !!m.lastSync }; });
  ok('connect + first sync (classes + holidays cached)', g1.cals === 3 && g1.cache > 10 && g1.last && /reader/.test(g1.roles), JSON.stringify(g1));
  const layers = await ev(async () => (await import('./app/core/calendar.js')).cats().map((c) => c.name));
  ok('calendar layers = the Google calendars only', layers.join('|') === 'Tasks|SMX1 - Horario|Festivos en España', layers.join('|'));
  const placed = await ev(async () => { const cal = await import('./app/core/calendar.js'); const L = Object.fromEntries(cal.cats().map((c) => [c.id, c.name])); const e = cal.events(Date.now() - 864e5, Date.now() + 5 * 864e5, { includeHidden: true }); return { dentista: L[e.find((x) => x.title === 'dentista')?.cat], clase: L[e.find((x) => /Hardware/.test(x.title))?.cat] }; });
  ok('local items shown inside a Google calendar layer', placed.dentista === 'Tasks' && placed.clase === 'SMX1 - Horario', JSON.stringify(placed));
  await ev(() => localStorage.setItem('__mockcals', JSON.stringify([{ id: 'basket@group.calendar.example.test', summary: 'Bàsquet', timeZone: 'Europe/Madrid' }])));
  await page.click('[data-g=reload]');
  await page.waitForFunction(() => window.__sbos.store.meta('gcal').calendars.length === 4, null, { timeout: 5000 });
  ok('new Google calendar detected and added as layer', await ev(async () => (await import('./app/core/calendar.js')).cats().some((c) => c.name === 'Bàsquet')));
  // real-world case: homework/exams moved from Tasks to new "deberes"/"examenes" calendars in Google,
  // while the app still has homework mirrors + planner tasks pointing to the old (deleted) events
  const dup = await ev(async () => {
    const d = new Date(); d.setDate(d.getDate() + 4); const k = d.toISOString().slice(0, 10);
    localStorage.setItem('__mockcals', JSON.stringify([{ id: 'basket@group.calendar.example.test', summary: 'Bàsquet', timeZone: 'Europe/Madrid' },
      { id: 'deberes@group.calendar.example.test', summary: 'deberes', timeZone: 'Europe/Madrid', events: [{ id: 'nd1', summary: 'Xarxes - Actividad Materials', start: { dateTime: k + 'T10:30:00+01:00' }, end: { dateTime: k + 'T11:30:00+01:00' }, updated: '2026-11-01T00:00:00Z' }] },
      { id: 'examenes@group.calendar.example.test', summary: 'examenes', timeZone: 'Europe/Madrid', events: [{ id: 'ne1', summary: 'S.O. - Examen VirtualBox', start: { dateTime: k + 'T08:00:00+01:00' }, end: { dateTime: k + 'T09:00:00+01:00' }, updated: '2026-11-01T00:00:00Z' }] }]));
    const { store } = await import('./app/core/store.js'); await store.load(['homework', 'tasks']);
    const due = new Date(k + 'T12:00:00').getTime();
    for (const [t, id] of [['Xarxes - Actividad Materials', 'oldA'], ['S.O. - Examen VirtualBox', 'oldB']]) { store.col('homework').put({ eventId: id, calendarId: 'tasks@example.test', summary: t, title: t, date: k, start: '11:30', status: 'pending' }); store.col('tasks').put({ title: t, status: 'todo', due, eventId: id, source: 'calendar' }); }
    const g = await import('./app/core/gcal.js'); await g.refreshCalendars(); await g.syncNow();
    const cal = await import('./app/core/calendar.js'); const day = new Date(k + 'T00:00:00').getTime();
    const evs = cal.events(day, day + 864e5, { includeHidden: true });
    return { a: evs.filter((e) => /Actividad Materials/.test(e.title)).map((e) => e.source), b: evs.filter((e) => /VirtualBox/.test(e.title)).map((e) => e.source + ':' + e.type) };
  });
  ok('moved homework shows ONCE (Google wins over local mirror + task)', dup.a.join() === 'google' && dup.b.join() === 'google:examen', JSON.stringify(dup));
  // the connector sometimes lists only a subset of calendars: nothing must disappear
  await ev(() => localStorage.setItem('__mockcalsFlaky', '1'));
  const flaky = await ev(async () => { const g = await import('./app/core/gcal.js'); await g.refreshCalendars(); await g.refreshCalendars(); await g.syncNow(); const cal = await import('./app/core/calendar.js'); return { n: g.meta().calendars.length, layers: cal.cats().length, cached: (await import('./app/core/store.js')).store.col('gcal').all().some((x) => x.eventId === 'ne1') }; });
  await ev(() => localStorage.removeItem('__mockcalsFlaky'));
  ok('flaky calendar list does not drop calendars or their events', flaky.n === 6 && flaky.layers === 6 && flaky.cached, JSON.stringify(flaky));
  // local mirrors follow Google after a sync: deleted/moved → gone (+ mirrored task hidden), ✅ in Google → done
  const rc = await ev(async () => {
    const { store } = await import('./app/core/store.js'); const g = await import('./app/core/gcal.js');
    const k = JSON.parse(localStorage.getItem('__mockcals')).find((c) => c.summary === 'deberes').events[0].start.dateTime.slice(0, 10);
    store.col('homework').put({ id: 'hwnd1', eventId: 'nd1', calendarId: 'deberes@group.calendar.example.test', summary: 'Xarxes - Actividad Materials', date: k, status: 'pending' });
    store.col('tasks').put({ id: 'tnd1', title: 'Xarxes - Actividad Materials', status: 'todo', due: new Date(k + 'T12:00:00').getTime(), eventId: 'nd1' });
    const cals = JSON.parse(localStorage.getItem('__mockcals')); cals.find((c) => c.summary === 'deberes').events[0].summary = '✅ Xarxes - Actividad Materials'; cals.find((c) => c.summary === 'deberes').events[0].updated = new Date().toISOString(); localStorage.setItem('__mockcals', JSON.stringify(cals));
    await g.syncNow(); await new Promise((r) => setTimeout(r, 300));
    const hw = store.col('homework').all(), ts = store.col('tasks').all();
    return { doneHw: hw.find((h) => h.id === 'hwnd1')?.status, doneTask: ts.find((t) => t.id === 'tnd1')?.status, goneHw: hw.filter((h) => ['oldA', 'oldB'].includes(h.eventId)).map((h) => h.status).join(), linkGone: ts.filter((t) => ['oldA', 'oldB'].includes(t.eventId)).every((t) => t.linkGone) };
  });
  ok('mirrors reconciled with Google: ✅ → done, deleted/moved → gone', rc.doneHw === 'done' && rc.doneTask === 'done' && rc.goneHw === 'gone,gone' && rc.linkGone, JSON.stringify(rc));
  // phone alerts = Google Calendar popup reminders on exams and homework (explicit opt-in)
  const ph = await ev(async () => {
    const { store } = await import('./app/core/store.js'); const g = await import('./app/core/gcal.js');
    const cand = g.phoneCandidates().map((c) => c.doc.summary + ':' + c.kind).sort();
    window.__gupd = [];
    store.setMeta('phoneAlerts', { on: true });
    const n1 = await g.applyPhoneAlerts({ limit: 30 }); const n2 = await g.applyPhoneAlerts({ limit: 30 });
    const writes = window.__gupd.filter((w) => w.overrideReminders).map((w) => w.eventId + ':' + w.overrideReminders.map((r) => r.method + r.minutes).join('/'));
    const off = await g.removePhoneAlerts();
    return { cand, n1, n2, writes, off, on: g.phone().on };
  });
  ok('phone alerts: exam 2d/1d/1h + homework 1d/1h, once, removable', ph.cand.includes('S.O. - Examen VirtualBox:exam') && ph.n1 === ph.cand.length && ph.n2 === 0 && ph.writes.includes('ne1:popup2880/popup1440/popup60') && ph.off === ph.n1 && !ph.on, JSON.stringify(ph));
  await shot('os-integrations');
  // app → Google
  const created = await ev(async () => { const g = await import('./app/core/gcal.js'); const t = new Date(); t.setDate(t.getDate() + 3); t.setHours(10, 0, 0, 0); window.__createdAt = t.getTime(); await g.createEvent({ title: 'Prueba sync', start: t.getTime(), end: t.getTime() + 3600000, calendarId: 'tasks@example.test' }); const { store } = await import('./app/core/store.js'); return store.col('gcal').all().filter((x) => x.summary === 'Prueba sync').length; });
  ok('app → Google create (cached once)', created === 1);
  await ev(async () => { const g = await import('./app/core/gcal.js'); await g.syncNow(); });
  const dups = await ev(async () => { const { store } = await import('./app/core/store.js'); return store.col('gcal').all().filter((x) => x.summary === 'Prueba sync').length; });
  ok('no duplicates after re-sync', dups === 1);
  // Google → app (remote edit + remote delete detection)
  await ev(() => window.__gRemote((evs) => { const e = evs.find((x) => x.summary === 'Prueba sync'); e.summary = 'Prueba sync (editado en Google)'; e.updated = new Date(Date.now() + 5000).toISOString(); }));
  await ev(async () => { const g = await import('./app/core/gcal.js'); await g.syncNow(); });
  const remote = await ev(async () => { const { store } = await import('./app/core/store.js'); return store.col('gcal').all().filter((x) => /Prueba sync/.test(x.summary)).map((x) => x.summary); });
  ok('Google → app change reflected', remote.length === 1 && /editado/.test(remote[0]), remote.join('|'));
  // move from the app with simultaneous-change check
  const gid = await ev(async () => { const { store } = await import('./app/core/store.js'); return store.col('gcal').all().find((x) => /Prueba sync/.test(x.summary)).id; });
  await ev(() => window.__gRemote((evs) => { const e = evs.find((x) => /Prueba sync/.test(x.summary)); e.updated = new Date(Date.now() + 9000).toISOString(); }));
  const mv = ev(async (id) => { const g = await import('./app/core/gcal.js'); const { store } = await import('./app/core/store.js'); const d = store.col('gcal').get(id); await g.updateEvent(id, { start: d.start + 3600000, end: d.end + 3600000 }); return true; }, gid);
  await page.waitForSelector('.modal:has-text("Cambio simultáneo")', { timeout: 5000 });
  ok('simultaneous change detected before overwriting', true);
  await confirm(); await mv;
  const movedG = await ev(async () => { const evs = JSON.parse(localStorage.getItem('__mockmcp')).events; const e = evs.find((x) => /Prueba sync/.test(x.summary)); const { store } = await import('./app/core/store.js'); return { remote: Date.parse(e.start.dateTime), local: store.col('gcal').all().find((x) => /Prueba sync/.test(x.summary)).start, created: window.__createdAt }; });
  ok('app → Google move applied (+1 h, Europe/Madrid wall time)', movedG.remote === movedG.local && movedG.remote - movedG.created === 3600000, JSON.stringify(movedG));
  const del = ev(async (id) => { const g = await import('./app/core/gcal.js'); return g.deleteEvent(id); }, gid);
  await confirm(); await del;
  await ev(async () => { const g = await import('./app/core/gcal.js'); await g.syncNow(); });
  const gone = await ev(async () => { const { store } = await import('./app/core/store.js'); return store.col('gcal').all().filter((x) => /Prueba sync/.test(x.summary)).length + JSON.parse(localStorage.getItem('__mockmcp')).events.filter((x) => /Prueba sync/.test(x.summary)).length; });
  ok('delete removes it on both sides', gone === 0);
  ok('read-only calendar events not draggable', await ev(async () => { const cal = await import('./app/core/calendar.js'); const h = cal.events(Date.now() - 60 * 864e5, Date.now() + 60 * 864e5, { includeHidden: true }).find((e) => e.title === 'Inmaculada Concepción'); return !!h && !h.editable.move && h.type === 'festivo'; }));

  // ---- 7. integration across modules (single source of truth)
  await ev(async () => { const { store } = await import('./app/core/store.js'); await store.load(['exams', 'tasks', 'projects']); const d = Date.now() + 5 * 864e5; store.col('exams').put({ title: 'Ofimàtica', date: d, topics: [] }); store.col('tasks').put({ title: 'Entrega Redes', kind: 'deliverable', due: Date.now() + 864e5, status: 'todo' }); store.col('projects').put({ name: 'Empresa web', area: 'empresa', milestones: [{ id: 'm1', title: 'Primera venta', date: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), done: false }] }); });
  await page.waitForTimeout(700);
  const integ = await ev(async () => { const cal = await import('./app/core/calendar.js'); const e = cal.events(Date.now() - 864e5, Date.now() + 10 * 864e5, { includeHidden: true }); return ['Examen: Ofimàtica', 'Entrega Redes', 'Empresa web: Primera venta'].map((t) => e.some((x) => x.title === t)); });
  ok('exam, deliverable and milestone appear in calendar', integ.every(Boolean), integ.join(','));
  ok('exam countdown widget updated live', /Ofimàtica/.test(await page.locator('[data-wg=exam]').textContent()));
  ok('deliveries widget shows deliverable', /Entrega Redes/.test(await page.locator('[data-wg=due]').textContent()));
  ok('week strip shows exam', /Examen|Entrega/.test(await page.locator('#d-week').textContent()) && /Ofimàtica|Entrega Redes/.test(await page.locator('#d-week').innerHTML()));

  // ---- 7b. finance: recurring salary / payments (local, deterministic, idempotent)
  const rec = await ev(async () => {
    const { store } = await import('./app/core/store.js'); const f = await import('./app/modules/finance.js'); await store.load(['money', 'recurring']);
    const d = new Date(); d.setMonth(d.getMonth() - 2); d.setDate(1); const start = d.toISOString().slice(0, 10);
    store.col('recurring').put({ id: 'rsal', amount: 1000, concept: 'Sueldo test', category: 'Sueldo', freq: 'monthly', start, mode: 'auto' });
    const n1 = f.applyRecurring(), n2 = f.applyRecurring();
    const m31 = f.occurrences({ start: '2027-01-31', freq: 'monthly' }, '2027-01-01', '2027-04-30').join(',');
    const s = f.summary();
    store.col('recurring').remove('rsal'); store.col('money').all().filter((x) => x.recurringId === 'rsal').forEach((x) => store.col('money').remove(x.id));
    return { n1, n2, m31, inc: !!s.nextIncome };
  });
  ok('recurring salary: back-fill once, idempotent, month-end clamp, next income', rec.n1 === 3 && rec.n2 === 0 && rec.m31 === '2027-01-31,2027-02-28,2027-03-31,2027-04-30' && rec.inc, JSON.stringify(rec));

  // ---- 7c. subjects from the grade book, grade maths (real sheet layout), weekly backup
  const sb = await ev(async () => { const { store } = await import('./app/core/store.js'); const su = await import('./app/core/subjects.js'); store.setMeta('school', { tabs: ['Hardware', 'S.O.', 'Xarxes', 'Programació', 'Inglés'] }); const n1 = su.seedFromSchool(), n2 = su.seedFromSchool(); return { n1, n2, names: su.subjects().map((x) => x.name).join('|') }; });
  ok('subjects created from the grade book once (no duplicates)', sb.n1 === 5 && sb.n2 === 0 && /Programació/.test(sb.names), JSON.stringify(sb));
  const gm = await ev(async () => {
    const g = await import('./app/modules/grades.js');
    // rows A4:… of the real "Programació" tab
    const rows = [['RA1', '', '', '', 'RA2', '', '', '', 'RA3'], ['Nota del RA', '9,00', '', '', 'Nota del RA', '8,37', '', '', 'Nota del RA'], ['Peso de este RA', '20,0%', '', '', 'Peso de este RA', '20,0%', '', '', 'Peso de este RA', '60,0%'], ['✔'], ['Actividad', 'Nota (0-10)', 'Peso (%)', '', 'Actividad', 'Nota (0-10)', 'Peso (%)', '', 'Actividad', 'Nota (0-10)', 'Peso (%)'],
      ['Lliurament Pt1.1', '9,5', '20,%', '', 'Lliurament Pt2.1', '8,0', '13,3%', '', 'Actividad 1', '', '10,%'], ['Examen HTML', '9,5', '30,%', '', 'Lliurament Pt2.2', '2,0', '13,3%', '', 'Actividad 2', '', '10,%']];
    const ras = g.parseTab(rows);
    const n = g.needed(ras.map((r) => ({ name: r.name, grade: r.grade, weight: r.weight })), 5);
    return { ras: ras.map((r) => `${r.name}:${r.grade}:${r.weight}:${r.acts.length}`).join(','), need: Math.round(n.value * 100) / 100, safe: g.needed([{ grade: 9, weight: 50 }, { grade: null, weight: 50 }], 5).value };
  });
  const ps = await ev(async () => { const g = await import('./app/modules/grades.js'); const rows = [['Notas SMR'], [], ['Nota mínima', '', '5'], ['Asignatura', 'RA1', '', '', '', '', '', '', '', '', 'Nota final', 'Estado'], ['Hardware', '9,1', '', '', '', '', '', '', '', '', '9,05', 'Aprobada'], ['Asignatura', '', '', '', '', '', '', '', '', '', '', 'Estado'], ['Xarxes', '', '', '', '', '', '', '', '', '', '', ''], ['Media general', '', '', '', '', '', '', '', '', '', '8,6']]; const r = g.parseSummary(rows, ['Hardware', 'Xarxes', 'Programació']); return r.list.map((x) => x.name).join('|') + ':' + r.avg + ':' + r.min; });
  ok('grade summary skips repeated header rows (no «Asignatura» subject)', ps === 'Hardware|Xarxes:8.6:5', ps);
  ok('grade book parsed + "needed to pass" maths', gm.ras === 'RA1:9:20:2,RA2:8.37:20:2,RA3:null:60:0' && gm.need === 2.54 && gm.safe === 1, JSON.stringify(gm));
  const wb = await ev(async () => { const { store } = await import('./app/core/store.js'); const a = await store.weeklyBackup(); const b = await store.weeklyBackup(); return { a: !!a, b, last: store.lastWeekly()?.label || '' }; });
  ok('weekly backup: one per week, kept apart from pre-update copies', wb.a && wb.b === null && /^semanal-/.test(wb.last), JSON.stringify(wb));

  // ---- 8. notifications
  await ev(async () => (await import('./app/core/notify.js')).scan());
  await page.waitForTimeout(300);
  await page.click('.tray [data-sys=notifs]');
  await page.waitForSelector('.nc');
  const nc = await page.locator('.nc').textContent();
  ok('notification center with real items', /Entrega mañana: Entrega Redes/.test(nc), nc.slice(0, 160));
  await page.click('[data-nc=readall]');
  ok('mark all read clears badge', (await page.locator('.tray [data-sys=notifs] .badge-n').count()) === 0);
  await page.keyboard.press('Escape');

  // ---- 8a. Entreno: sets saved, rest timer, finish → history + progression hint, reset
  await ev(() => window.__sbos.wm.closeAll());
  await ev(() => window.__sbos.wm.open('workout', { tab: 'push' }));
  await page.waitForSelector('.win[data-app=workout] .wk-ex');
  const wk1 = { push: await page.locator('.win[data-app=workout] .wk-ex').count() };
  await page.fill('.win[data-app=workout] [data-k="4:0"][data-f=kg]', '4');
  await page.fill('.win[data-app=workout] [data-k="4:0"][data-f=reps]', '20');
  await page.click('.win[data-app=workout] [data-set="4:0"]');
  wk1.rest = /Elevaciones laterales/.test(await page.locator('.win[data-app=workout] #wk-rest').textContent());
  wk1.video = await ev(async () => (await import('./app/modules/workout.js')).videoUrl('Dumbbell lateral raise'));
  for (const j of [1, 2]) { await page.fill(`.win[data-app=workout] [data-k="4:${j}"][data-f=reps]`, '20'); await page.click(`.win[data-app=workout] [data-set="4:${j}"]`); }
  await page.click('.win[data-app=workout] [data-rest-stop]');
  await page.click('.win[data-app=workout] [data-a=finish]'); await confirm();
  await page.waitForTimeout(300);
  wk1.saved = await ev(async () => { const { store } = await import('./app/core/store.js'); const h = store.col('workouts').all().filter((x) => !x.current && x.routine === 'push'); return h.length === 1 && h[0].sets[4][0].kg === '4' && h[0].sets[4][0].reps === '20'; });
  wk1.hint = await page.locator('.win[data-app=workout] .wk-ex[data-ex="4"] .wk-hint').count();
  wk1.warn48 = await page.locator('.win[data-app=workout] .wk-warn').first().textContent();
  await page.click('.win[data-app=workout] [data-tab=legs]');
  wk1.legs = await page.locator('.win[data-app=workout] .wk-ex').count();
  ok('Entreno: sets saved, rest timer, history, progression, 48 h warning', wk1.push === 6 && wk1.legs === 5 && wk1.rest && wk1.saved && wk1.hint === 1 && /48 h/.test(wk1.warn48) && wk1.video === 'https://www.youtube.com/results?search_query=Dumbbell+lateral+raise+form', JSON.stringify(wk1));
  await ev(() => window.__sbos.wm.closeAll());

  // ---- 8c. desktop badges clear when the app is opened, come back only for new items
  await ev(() => window.__sbos.wm.closeAll());
  const bd = await ev(async () => {
    const { store } = await import('./app/core/store.js'); const { badgeFor } = await import('./app/shell/apps.js');
    const today = new Date(); const k = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    store.col('homework').put({ id: 'hwb1', summary: 'IPO - Badge', date: k, status: 'pending' });
    const before = badgeFor({ type: 'app', app: 'school' });
    await window.__sbos.wm.open('school'); await new Promise((r) => setTimeout(r, 400));
    const after = badgeFor({ type: 'app', app: 'school' });
    store.col('homework').put({ id: 'hwb2', summary: 'IPO - Nuevo', date: k, status: 'pending' });
    const fresh = badgeFor({ type: 'app', app: 'school' });
    store.col('homework').patch('hwb1', { status: 'done' }); store.col('homework').patch('hwb2', { status: 'done' });
    return { before, after, fresh };
  });
  ok('badge clears on opening the app and returns only for new items', bd.before >= 1 && bd.after === 0 && bd.fresh === 1, JSON.stringify(bd));
  await ev(() => window.__sbos.wm.closeAll());

  // ---- 8d. Rutina: defaults, tick, progress, random reminders only while unticked, widget tick
  await ev(() => window.__sbos.wm.closeAll());
  await ev(() => window.__sbos.wm.open('routine'));
  await page.waitForSelector('.win[data-app=routine] .rt-item');
  const rt1 = { items: await page.locator('.win[data-app=routine] .rt-item').count() };
  await page.click('.win[data-app=routine] [data-chk="h_face:m"]');
  rt1.done = await page.locator('.win[data-app=routine] .rt-item.done').count();
  rt1.rem = await ev(async () => {
    const R = await import('./app/core/routine.js'); const d = new Date(); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const h = R.habits().find((x) => x.id === 'h_teeth'), s = h.slots[1];
    const t = R.reminderTimes(k, h, s); const t2 = R.reminderTimes(k, h, s);
    const tomorrow = R.reminderTimes(`${d.getFullYear()}-12-31`, h, s);
    const late = t[0] + 60000; const pending = R.dueReminders(late).filter((r) => r.key.includes('h_teeth:n')).length;
    R.toggle(h, s); const after = R.dueReminders(late).filter((r) => r.key.includes('h_teeth:n')).length; R.toggle(h, s);
    const F = R.mins(s.from) * 60000, T = R.mins(s.to) * 60000, base = new Date(k + 'T00:00:00').getTime();
    return { n: t.length, stable: t.join() === t2.join(), varies: t.join() !== tomorrow.join(), inside: t.every((x) => x > base + F && x < base + T), pending, after };
  });
  await ev(() => window.__sbos.wm.closeAll()); await page.waitForTimeout(400);
  const wgBtn = page.locator('[data-wg=routine] [data-rtchk]').first();
  rt1.widget = await wgBtn.count();
  if (rt1.widget) { await wgBtn.click(); await page.waitForTimeout(400); rt1.afterWidget = await ev(async () => (await import('./app/core/routine.js')).progress().done); }
  ok('Rutina: checklist, reminders vary daily and stop once ticked, widget tick', rt1.items === 5 && rt1.done === 1 && rt1.rem.stable && rt1.rem.varies && rt1.rem.inside && rt1.rem.pending === 1 && rt1.rem.after === 0 && rt1.afterWidget === 2, JSON.stringify(rt1));

  // ---- 8b. focus mode: Pomodoro → DND + widgets hidden + today's calendar beside; session logged
  await ev(() => window.__sbos.wm.closeAll());
  const fm = await ev(async () => {
    const { timer } = await import('./app/core/timer.js'); const notify = await import('./app/core/notify.js'); const { store } = await import('./app/core/store.js');
    const su = await import('./app/core/subjects.js'); const prog = su.subjects().find((x) => x.name === 'Programació');
    notify.setPrefs({ dnd: false });
    timer.start({ mode: 'pomodoro', phase: 'work', label: 'Ejercicios', subjectId: prog.id });
    await new Promise((r) => setTimeout(r, 1500));
    const during = { focus: document.documentElement.dataset.focus, dnd: notify.prefs().dnd, widgets: getComputedStyle(document.querySelector('.desk-widgets')).display, cal: window.__sbos.wm.isOpen('calendar'), focusWin: window.__sbos.wm.isOpen('focus') };
    store.setMeta('timer', { elapsedBefore: 25 * 60000 }); // pretend 25 minutes went by
    timer.stop(true);
    await new Promise((r) => setTimeout(r, 600));
    await store.load('sessions');
    const sess = store.col('sessions').all().find((x) => x.source === 'focus');
    return { during, after: { focus: document.documentElement.dataset.focus || '', dnd: notify.prefs().dnd }, sess: sess ? `${sess.title}|${sess.minutes}|${sess.status}` : '' };
  });
  ok('focus mode on Pomodoro: DND, widgets hidden, calendar beside', fm.during.focus === '1' && fm.during.dnd && fm.during.widgets === 'none' && fm.during.cal && fm.during.focusWin, JSON.stringify(fm.during));
  ok('focus mode off after: DND restored, Pomodoro logged as study session', !fm.after.focus && fm.after.dnd === false && /^🍅 Programació · Ejercicios\|25\|done$/.test(fm.sess), JSON.stringify(fm));
  await ev(() => window.__sbos.wm.closeAll());

  // ---- 8e. Navegador: phone/web fallback (Google tab, Claude chat with web search) and desktop host browser
  await ev(() => window.__sbos.wm.closeAll());
  await ev(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; window.__sbos.wm.open('browser'); });
  await page.waitForSelector('.win[data-app=browser] .nv-search');
  await page.waitForTimeout(300);
  const nv = { webNote: await page.locator('.win[data-app=browser] .nv-note').count() };
  await page.click('.win[data-app=browser] .nv-seg [data-a=g]');
  await page.fill('.win[data-app=browser] .nv-search input', 'horario biblioteca');
  await page.press('.win[data-app=browser] .nv-search input', 'Enter');
  await page.click('.win[data-app=browser] .nv-seg [data-a=c]');
  await page.fill('.win[data-app=browser] .nv-search input', 'qué es la fotosíntesis');
  await page.press('.win[data-app=browser] .nv-search input', 'Enter');
  await page.waitForSelector('.win[data-app=browser] #nv-paste');
  await page.fill('.win[data-app=browser] #nv-paste', 'La fotosíntesis convierte luz en energía. https://es.wikipedia.org/wiki/Fotos%C3%ADntesis');
  await page.click('.win[data-app=browser] [data-a=savepaste]');
  await page.waitForTimeout(400);
  Object.assign(nv, await ev(async () => { const { store } = await import('./app/core/store.js'); await store.load('notes'); return { opened: window.__opened, saved: store.col('browse').all().filter((x) => x.kind === 'research').length, note: store.col('notes').all().some((n) => (n.tags || []).includes('navegador')), hist: store.col('browse').all().filter((x) => x.kind === 'hist').length }; }));
  nv.chips = await page.locator('.win[data-app=browser] .nv-chip').count();
  ok('Navegador (móvil/web): Google in a tab, Claude chat with web search, answer saved to notes', nv.webNote === 1 && nv.opened.length === 2 && nv.opened[0].startsWith('https://www.google.com/search?q=horario') && nv.opened[1].startsWith('https://claude.ai/new?q=') && decodeURIComponent(nv.opened[1]).includes('fotosíntesis') && nv.saved === 1 && nv.note && nv.hist === 2 && nv.chips === 2, JSON.stringify(nv));
  await ev(() => { localStorage.setItem('__hostbrowser', '1'); window.__sbos.wm.closeAll(); });
  await page.reload(); await page.waitForSelector('#clk');
  await ev(() => { window.__mcpCalls = []; window.__sbos.wm.closeAll(); window.__sbos.wm.open('browser'); });
  await page.waitForSelector('.win[data-app=browser] .nv-search');
  await page.waitForFunction(() => !document.querySelector('.win[data-app=browser] .nv-note'));
  const nd = { label: await page.locator('.win[data-app=browser] .nv-logo small').innerText() };
  await page.click('.win[data-app=browser] .nv-seg [data-a=c]');
  await page.fill('.win[data-app=browser] .nv-search input', 'qué es la fotosíntesis');
  await page.press('.win[data-app=browser] .nv-search input', 'Enter');
  await page.waitForSelector('.win[data-app=browser] .nv-src', { timeout: 15000 });
  nd.answer = await page.locator('.win[data-app=browser] #nv-answer').innerText();
  nd.sources = await page.locator('.win[data-app=browser] .nv-src').count();
  nd.calls = await ev(() => window.__mcpCalls.filter((c) => c.server === 'host:claude_browser').map((c) => c.tool + (c.input?.tabId ? '@' + c.input.tabId : '')));
  await page.click('.win[data-app=browser] [data-a=home]');
  await page.click('.win[data-app=browser] .nv-seg [data-a=g]');
  await page.fill('.win[data-app=browser] .nv-search input', 'es.wikipedia.org/wiki/Luz');
  await page.press('.win[data-app=browser] .nv-search input', 'Enter');
  await page.waitForSelector('.win[data-app=browser] .nv-reader .nv-text');
  nd.reader = await page.locator('.win[data-app=browser] .nv-text').innerText();
  await shot('os-browser');
  ok('Navegador (app de Claude): drives the built-in browser, answer with sources, reader view', /navegador de la app/.test(nd.label) && /Fotosíntesis/.test(nd.answer) && !/Fuentes:/.test(nd.answer) && nd.sources === 1 && nd.calls[0] === 'preview_start' && nd.calls.includes('navigate@tab-1') && nd.calls.includes('get_page_text@tab-1') && nd.reader.includes('https://es.wikipedia.org/wiki/Luz'), JSON.stringify(nd));
  await ev(() => { localStorage.removeItem('__hostbrowser'); window.__sbos.wm.closeAll(); });
  await page.reload(); await page.waitForSelector('#clk');

  // ---- 8f. Simulador: picking an answer is visibly selected (3.0 card rule used to hide .opt.sel)
  const qid = await ev(() => window.__sbos.store.col('quizzes').put({ title: 'T', docIds: [], subjectId: '', config: { duration: 0, types: ['mcq', 'tf'] }, questions: [{ id: 'q1', type: 'mcq', q: '2+2', options: ['3', '4', '5', '6'], answer: 1, explanation: '', topic: 'M', points: 1 }, { id: 'q2', type: 'tf', q: 'Sí', options: [], answer: true, explanation: '', topic: 'M', points: 1 }], attempts: [] }).id);
  await page.evaluate((id) => window.__sbos.wm.open('exams', { id }), qid);
  await page.click('.win[data-app=exams] [data-a=start]');
  await page.click('[data-ans=q1][data-v="1"]'); await page.click('[data-ans=q2][data-v="false"]');
  const exs = await ev(() => { const o = [...document.querySelectorAll('.win[data-app=exams] .opt')]; const bc = (e) => getComputedStyle(e).borderColor; return { sel: o.filter((x) => x.classList.contains('sel')).length, differs: bc(o[1]) !== bc(o[0]) && bc(o[5]) !== bc(o[4]), count: document.querySelector('.win[data-app=exams] .small.muted')?.textContent, tf: o.slice(4).map((x) => x.textContent.trim()).join('/') }; });
  ok('Simulador: chosen answers are selected and highlighted', exs.sel === 2 && exs.differs && exs.count === '2/2' && exs.tf === 'Cert/Fals', JSON.stringify(exs));
  await ev(() => { window.__sbos.wm.closeAll(); });

  // ---- 8f2. Study material language: Catalan by default, English subject in English
  const lg = await ev(async () => {
    const { rulesFor, DEFAULT_CONFIG, chatInput } = await import('./app/modules/sum-engine.js');
    const en = window.__sbos.store.col('subjects').put({ name: 'Anglès', color: '#4c8dff' }).id;
    const res = rulesFor('resumen', { ...DEFAULT_CONFIG }), cheat = rulesFor('chuleta', { ...DEFAULT_CONFIG });
    const eng = rulesFor('resumen', { ...DEFAULT_CONFIG, subjectId: en }), forced = rulesFor('chuleta', { ...DEFAULT_CONFIG, language: 'es' });
    const chat = chatInput({ conv: { mode: 'resumen', config: { ...DEFAULT_CONFIG } }, summaryPages: null, sources: [], history: [], message: 'hola' })[0].content;
    window.__sbos.store.col('subjects').remove?.(en);
    return { res: /TODO en catalán/.test(res) && /# Resum: <tema>/.test(res) && /Idea per recordar-ho/.test(res), cheat: /TODO en catalán/.test(cheat) && /tb=també/.test(cheat), eng: /TODO en inglés/.test(eng) && /# Summary/.test(eng), forced: /TODO en castellano/.test(forced), chat: /TODO en catalán/.test(chat), tf: document.querySelector('.win[data-app=exams]') ? 'open' : 'closed' };
  });
  ok('Idioma del material: catalán por defecto, Inglés en inglés, elección manual', lg.res && lg.cheat && lg.eng && lg.forced && lg.chat, JSON.stringify(lg));

  // ---- 8f3. Flashcards organized by subject and topic (review a subject, one topic or several)
  const fcIds = await ev(() => {
    const S = window.__sbos.store;
    const a = S.col('subjects').put({ name: 'Xarxes FC', color: '#4c8dff' }).id, b = S.col('subjects').put({ name: 'Sistemes FC', color: '#e5559a' }).id;
    const mk = (subjectId, topic, n) => Array.from({ length: n }, (_, i) => S.col('cards').put({ type: 'qa', front: `${topic} ${i}`, back: 'r', subjectId, topic, options: [] }));
    mk(a, 'UF1 Cablejat', 3); mk(a, 'UF2 IP', 2); mk(b, 'Particions', 4);
    return { a, b };
  });
  await ev(() => window.__sbos.wm.open('flashcards'));
  await page.waitForSelector('.win[data-app=flashcards] .fc-scope');
  const W = '.win[data-app=flashcards] ';
  await page.click(W + `[data-scope="${fcIds.a}"]`);
  const fc1 = await ev((W) => ({ decks: [...document.querySelectorAll(W + '.fc-deck h3')].map((h) => h.textContent), subj: document.querySelectorAll(W + '.fc-subj').length, btn: document.querySelector(W + '[data-a=review-scope]').textContent }), W);
  await page.click(W + `.fc-deck[data-deck="${fcIds.a}|UF2 IP"] h3`);
  const fc2 = await ev((W) => ({ n: document.querySelector(W + '.fc-stage .num')?.textContent, label: document.querySelector(W + '.fc-scope-chip')?.textContent }), W);
  await page.click(W + '[data-a=back]');
  await page.click(W + '[data-scope=""]');
  await page.check(W + `[data-dpick="${fcIds.a}|UF1 Cablejat"]`); await page.check(W + `[data-dpick="${fcIds.b}|Particions"]`);
  const fc3 = await ev((W) => document.querySelector(W + '.fc-picked')?.textContent, W);
  await shot('os-flashcards');
  await page.click(W + '[data-a=review-picked]');
  const fc4 = await ev((W) => document.querySelector(W + '.fc-stage .num')?.textContent, W);
  await page.click(W + '[data-a=back]'); await page.click(W + '[data-a=clear-picked]');
  await page.click(W + `[data-rsubj="${fcIds.b}"]`);
  const fc5 = await ev((W) => document.querySelector(W + '.fc-stage .num')?.textContent, W);
  await page.click(W + '[data-a=back]');
  ok('Flashcards: decks grouped by subject; review one subject, one topic or chosen topics', fc1.subj === 1 && fc1.decks.join() === 'UF1 Cablejat,UF2 IP' && /\(5\)/.test(fc1.btn) && fc2.n === '1/2' && /UF2 IP/.test(fc2.label) && /2 temas elegidos/.test(fc3) && fc4 === '1/7' && fc5 === '1/4', JSON.stringify({ fc1, fc2, fc3, fc4, fc5 }));
  await page.click(W + '[data-tab=list]');
  await page.selectOption(W + '[data-lf=subjectId]', fcIds.b);
  const fc7 = await ev((W) => ({ count: [...document.querySelectorAll(W + '.lib-tools .small.muted')].map((x) => x.textContent).join(), rows: document.querySelectorAll(W + '#fc-list [data-card]').length }), W);
  ok('Flashcards: card list filters by subject and topic', fc7.count === '4 tarjetas' && fc7.rows === 4, JSON.stringify(fc7));
  await ev((ids) => { const S = window.__sbos.store; S.col('cards').all().filter((c) => c.subjectId === ids.a || c.subjectId === ids.b).forEach((c) => S.col('cards').remove(c.id)); S.col('subjects').remove(ids.a); S.col('subjects').remove(ids.b); window.__sbos.wm.closeAll(); }, fcIds);

  // ---- 8f4. Retos de repaso: upload a file, ONE Claude call, play every mini-game locally
  const RSET = { title: 'Xarxes locals', rounds: [
    { type: 'match', prompt: 'Relaciona cada dispositiu amb la seva funció', topic: 'Dispositius', explanation: 'e', pairs: [{ a: 'Router', b: 'Uneix xarxes' }, { a: 'Switch', b: 'Commuta trames' }, { a: 'Hub', b: 'Repeteix el senyal' }] },
    { type: 'order', prompt: 'Ordena les capes OSI de baix a dalt', topic: 'OSI', explanation: 'e', items: ['Física', 'Enllaç', 'Xarxa', 'Transport'] },
    { type: 'classify', prompt: 'Classifica cada protocol', topic: 'Protocols', explanation: 'e', groups: [{ name: 'Transport', items: ['TCP', 'UDP'] }, { name: 'Aplicació', items: ['HTTP', 'DNS'] }] },
    { type: 'cloze', prompt: 'Completa el text', topic: 'Cablejat', explanation: 'e', text: 'El cable [[UTP]] té [[8]] fils.', distractors: ['coaxial'] },
    { type: 'odd', prompt: 'Quin no encaixa?', topic: 'Topologies', explanation: 'e', items: ['Estrella', 'Anell', 'Router', 'Bus'], odd: 2, why: 'No és una topologia' },
  ] };
  await ev((set) => { window.__mockJson = set; window.__sbos.wm.closeAll(); window.__sbos.wm.open('retos'); }, RSET);
  const RW = '.win[data-app=retos] ';
  await page.waitForSelector(RW + '[data-a=new]');
  await page.click(RW + '[data-a=new]');
  await page.waitForSelector('#rx-files');
  await page.setInputFiles('#rx-files', { name: 'xarxes-tema1.txt', mimeType: 'text/plain', buffer: Buffer.from('Apunts de xarxes locals: router, switch, hub, capes OSI, TCP, UDP, HTTP, DNS, cable UTP de 8 fils, topologies estrella, anell i bus.') });
  await page.click('.modal-foot .btn-primary');
  await page.waitForSelector(RW + '.rx-card', { timeout: 15000 });
  const solved = await ev(async ({ set, RW }) => {
    const q = (s) => document.querySelector(RW + s), qa = (s) => [...document.querySelectorAll(RW + s)];
    const log = [];
    for (let k = 0; k < set.rounds.length; k++) {
      const label = q('.q-num').textContent;
      const r = set.rounds.find((x) => q('h4').textContent === x.prompt);
      let extra = null;
      if (r.type === 'match') {
        const pool0 = qa('[data-mr]').length;
        qa('[data-mr]')[0].click(); // lands on row 1 (active by default), row 2 becomes active
        const placed = qa('.rx-slot.full').length === 1 && qa('[data-mr]').length === pool0 - 1 && q('.rx-pr.act [data-ml]')?.dataset.ml === '1';
        q('[data-ms="0"]').click(); // filled slot → back to the pool, row 1 active again
        const back = qa('[data-mr]').length === pool0 && !qa('.rx-slot.full').length && q('.rx-pr.act [data-ml]')?.dataset.ml === '0';
        r.pairs.forEach((p, i) => { q(`[data-ml="${i}"]`).click(); qa('[data-mr]').find((b) => b.textContent.includes(p.b)).click(); });
        extra = { placed, back, poolEmpty: !qa('[data-mr]').length && qa('.rx-slot.full').length === r.pairs.length };
      }
      if (r.type === 'order') for (let t = 0; t < r.items.length; t++) { for (let g = 0; g < 10; g++) { const rows = qa('.rx-o'); const j = rows.findIndex((x) => x.textContent.includes(r.items[t])); if (j <= t) break; rows[j].querySelector('[data-up]').click(); } }
      if (r.type === 'classify') qa('.rx-ci').forEach((_, i) => { const row = qa('.rx-ci')[i]; const g = r.groups.find((gr) => gr.items.some((it) => row.textContent.startsWith(it))); [...row.querySelectorAll('[data-cl]')].find((b) => b.textContent === g.name).click(); });
      if (r.type === 'classify') extra = { justN: qa('.rx-classify .just').length, onN: qa('.rx-classify button.on').length };
      if (r.type === 'cloze') ['UTP', '8'].forEach((w, i) => { const s = q(`[data-cz="${i}"]`); s.value = w; s.dispatchEvent(new Event('change', { bubbles: true })); });
      if (r.type === 'odd') qa('[data-odd]').find((b) => b.textContent === 'Anell').click(); // deliberately wrong
      const ready = !q('[data-a=check]').disabled;
      q('[data-a=check]').click();
      log.push({ type: r.type, label, ready, fb: q('.rx-fb')?.textContent.trim(), extra });
      q('[data-a=next]').click();
      await new Promise((res) => setTimeout(res, 30));
    }
    return log;
  }, { set: RSET, RW });
  await page.waitForSelector(RW + '.rx-res');
  await page.waitForTimeout(300);
  const rres = await ev(async (RW) => { const { store } = await import('./app/core/store.js'); await store.load('mistakes'); return { stats: document.querySelector(RW + '.stats').textContent, rows: document.querySelectorAll(RW + '.rx-res').length, weak: document.querySelector(RW + '.banner')?.textContent, saved: store.col('challenges').all().find((x) => x.title === 'Xarxes locals')?.attempts?.length, mistakes: store.col('mistakes').all().filter((m) => String(m.source).startsWith('retos:')).length, doc: store.col('docs').all().some((d) => d.name === 'xarxes-tema1.txt'), lastPrompt: window.__mockCalls.at(-1)?.input?.slice?.(0, 0) }; }, RW);
  ok('Retos: upload PDF → one Claude call → 5 mini-games played and graded locally', solved.length === 5 && solved.every((x) => x.ready) && Object.values(solved.find((x) => x.type === 'match').extra).every(Boolean) && solved.find((x) => x.type === 'classify').extra.justN === 1 && solved.find((x) => x.type === 'classify').extra.onN > 1 && solved.filter((x) => /Perfecto/.test(x.fb)).length === 4 && /A repasar/.test(solved.find((x) => x.type === 'odd').fb) && rres.rows === 5 && /80 %/.test(rres.stats) && /Topologies/.test(rres.weak) && rres.saved === 1 && rres.mistakes === 1 && rres.doc, JSON.stringify({ solved, rres }));
  await shot('os-retos-result');
  await page.click(RW + '[data-a=again]');
  await page.waitForSelector(RW + '.rx-card');
  await shot('os-retos-play');
  await ev(() => { window.__mockJson = null; window.__sbos.wm.closeAll(); });

  // ---- 8g. Claude usage pill (bottom-left): counts this app's calls, panel, caps, limit hit
  const us0 = await ev(async () => { const { ask } = await import('./app/core/ai.js'); const { usage } = await import('./app/core/usage.js'); const before = usage().sess.tok; await ask('hola uso', { task: 'light' }); const u = usage(); const r = document.querySelector('.usage').getBoundingClientRect(); return { before, after: u.sess.tok, live: u.sess.live, text: document.querySelector('.usage').textContent, left: Math.round(r.left), bottomGap: Math.round(innerHeight - r.bottom) }; });
  ok('Uso de Claude: pill bottom-left counts the 5 h session and the week', us0.live && us0.after > us0.before && /5 h/.test(us0.text) && /Sem\./.test(us0.text) && /↻/.test(us0.text) && us0.left <= 16 && us0.bottomGap <= 16, JSON.stringify(us0));
  await page.click('.usage');
  await page.waitForSelector('.usg');
  await page.click('.usg .us-set summary');
  await page.selectOption('.usg [data-us=resetDow]', '4');
  await page.fill('.usg [data-us=sessCap]', '1000'); await page.press('.usg [data-us=sessCap]', 'Tab');
  const us1 = await ev(() => ({ panel: document.querySelector('.usg').textContent, pill: document.querySelector('.usage .us-bar') !== null }));
  ok('Uso de Claude: panel explains the windows; weekly day and personal cap give a % bar', /Sesión actual/.test(us1.panel) && /se restablece el jue/.test(us1.panel) && /\d+ %/.test(us1.panel) && /no deja que las apps lean/.test(us1.panel) && us1.pill, us1.panel.slice(0, 300));
  await shot('os-usage');
  await page.keyboard.press('Escape');
  const us2 = await ev(async () => { const { ask } = await import('./app/core/ai.js'); window.__mockFail = { code: 'rate_limited', reason: 'usage_limit', message: 'limit' }; try { await ask('x', { task: 'light' }); } catch {} return { lim: document.querySelector('.usage').classList.contains('lim'), text: document.querySelector('.usage').textContent }; });
  ok('Uso de Claude: a real usage-limit error turns the pill red', us2.lim && /Límite/.test(us2.text), JSON.stringify(us2));
  await ev(async () => (await import('./app/core/usage.js')).setUsagePrefs({ limitAt: 0, sessCap: 0, resetDow: null }));

  // ---- 9. control center: theme, effects profile, transparency
  await page.click('.tray [data-sys=cc]');
  await page.waitForSelector('.cc');
  await page.click('[data-fx=perf]');
  ok('performance profile removes blur', (await ev(() => document.documentElement.dataset.fx)) === 'perf' && (await ev(() => getComputedStyle(document.querySelector('.dock')).backdropFilter)) === 'none');
  await page.click('[data-fx=balanced]');
  await page.click('[data-cc=theme]');
  ok('light theme toggle', (await ev(() => document.documentElement.dataset.sbTheme)) === 'light');
  await shot('os-light');
  await page.click('[data-cc=theme]');
  await page.click('[data-cc=dnd]');
  ok('do not disturb toggles', await ev(async () => (await import('./app/core/notify.js')).prefs().dnd));
  await page.click('[data-cc=dnd]');
  await shot('os-cc');
  await page.keyboard.press('Escape');

  // ---- 10. Claude chat with OS tools (mock calls create_event through the page tool)
  await ev(() => window.__sbos.wm.closeAll());
  await page.click('.chat-chip[data-chat=calendario]');
  await page.waitForSelector('.win[data-app=chat] #ch-ta');
  await page.fill('.win[data-app=chat] #ch-ta', 'Añade una sesión de inglés el martes');
  await page.press('.win[data-app=chat] #ch-ta', 'Enter');
  await page.waitForSelector('.win[data-app=chat] .msg.assistant .bubble', { timeout: 8000 });
  const created2 = await ev(async () => { const { store } = await import('./app/core/store.js'); return store.col('events').all().some((e) => e.title === 'Sesión de inglés') || store.col('gcal').all().some((e) => e.summary === 'Sesión de inglés'); });
  ok('Claude tool call created a real event', created2);
  ok('chat profile is the specialist', (await page.inputValue('.win[data-app=chat] #ch-profile')) === 'calendario');

  // ---- 10b. Jarvis: local answers from real data, validated writes, memory guard, ZERO Claude calls
  {
    const c0 = await ev(() => window.__mockCalls.length);
    await ev(() => window.__sbos.wm.open('jarvis')); await page.waitForSelector('#jv-q');
    const jask = async (q) => { await page.fill('#jv-q', q); await page.press('#jv-q', 'Enter'); await page.waitForTimeout(400); return page.evaluate(() => [...document.querySelectorAll('.jv-msg.ai .jv-b')].at(-1)?.innerText || ''); };
    const r1 = await jask('apunta una tarea de Xarxes para el viernes');
    const made = await ev(async () => { const { store } = await import('./app/core/store.js'); return store.col('tasks').all().some((t) => t.title === 'Tarea de Xarxes' && t.due); });
    const r2 = await jask('qué me queda pendiente');
    const r3 = await jask('recuerda que mi contraseña es 1234');
    const r4 = await jask('recuerda que me gusta estudiar por la noche');
    const memOk = await ev(async () => { const { store } = await import('./app/core/store.js'); await store.load(['jmemory']); const a = store.col('jmemory').all(); return a.some((m) => /estudiar por la noche/.test(m.text)) && !a.some((m) => /1234/.test(m.text)); });
    const r5 = await jask('estoy agobiado');
    const calls = (await ev(() => window.__mockCalls.length)) - c0;
    ok('Jarvis: task created + listed, sensitive memory refused, mood check-in, zero Claude calls', made && /Tarea de Xarxes/.test(r1) && /Tarea de Xarxes/.test(r2) && /no lo guardo/.test(r3) && /recordaré/.test(r4) && memOk && /cómo estás/i.test(r5) && calls === 0, JSON.stringify({ made, memOk, calls }));
    await ev(() => window.__sbos.wm.close('jarvis', true));
  }

  // ---- 11. launcher + module toggle keeps data
  await page.click('.dock [data-launch]');
  await page.waitForSelector('.launch .d-ico');
  ok('launcher lists apps', (await page.locator('.launch .d-ico').count()) >= 15);
  await page.keyboard.press('Escape');

  // ---- 11b. menu bar, rings widget, Mission Control
  ok('menu bar visible', await page.locator('.mbar').isVisible());
  ok('menu bar shows focused app', (await page.locator('.mb-app').innerText()).trim().length > 0);
  ok('rings widget renders', (await page.locator('svg.rings').count()) >= 1);
  await page.click('.mbar [data-mb=go]').catch(() => {});
  ok('Ir menu opens', (await page.locator('.menu[role=menu] .menu-item').count()) >= 5);
  await page.keyboard.press('Escape');
  await page.keyboard.press('F3'); await page.waitForTimeout(500);
  ok('Mission Control opens', await ev(() => document.documentElement.classList.contains('mission') && document.querySelectorAll('.mc-label').length >= 1));
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  ok('Mission Control closes', await ev(() => !document.documentElement.classList.contains('mission') && !document.querySelector('.win.mc')));
  await shot('os-final');
} catch (e) { results.push('FAIL exception — ' + e.message.split('\n')[0]); await shot('os-failure'); }

// ---- 12. phone: home screen + full-screen apps
try {
  const m = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await m.addInitScript(mock);
  const p = await m.newPage();
  p.on('pageerror', (e) => errors.push('pageerror(mobile): ' + e.message));
  await p.goto(base); await p.waitForSelector('#clk');
  ok('phone: no horizontal scroll', (await p.evaluate(() => document.documentElement.scrollWidth)) <= 390);
  await p.click('.dock [data-app=calendar]');
  await p.waitForSelector('.win[data-app=calendar].max');
  const box = await p.locator('.win[data-app=calendar]').boundingBox();
  ok('phone: app opens full screen', box.width >= 388, Math.round(box.width) + 'px');
  if (shots) await p.screenshot({ path: `${shots}/os-phone-cal.png` });
  await p.goBack(); await p.waitForTimeout(300);
  ok('phone: back button returns home', (await p.locator('.win:not(.hidden-app)').count()) === 0);
  if (shots) await p.screenshot({ path: `${shots}/os-phone-home.png`, fullPage: false });
  await m.close();
} catch (e) { results.push('FAIL mobile — ' + e.message.split('\n')[0]); }
await browser.close(); srv.kill();
console.log(results.join('\n'));
const u = [...new Set(errors)];
console.log(`\nconsole errors: ${u.length}`); u.slice(0, 20).forEach((e) => console.log('  ' + e));
process.exit(results.some((r) => r.startsWith('FAIL')) || u.length ? 1 : 0);
