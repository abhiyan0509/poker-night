// Plays the built game in a real browser: offline, reload mid-hand, many hands, single file.
// Needs: node tools/build.js, a server on :8123 for dist/web, and Playwright.
const { chromium } = require(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright'), assert = require('assert'), path = require('path');
const state = p => p.evaluate(() => JSON.parse(localStorage['poker-night-v1']));
const opts = o => `localStorage['poker-night-v1'] ||= JSON.stringify({v:1,opts:${JSON.stringify(o)}})`;
async function play(p, hands, pick) {
  const end = Date.now() + 70000;
  while ((await state(p)).stats.hands < hands) {
    assert(Date.now() < end, 'stuck: ' + await p.innerText('#actions'));
    await p.evaluate(pick); await p.waitForTimeout(25);
  }
}
const random = () => { if (document.querySelector('dialog[open]')) return document.querySelector('dialog[open] .btn').click(); const q = s => document.querySelector(s), r = Math.random(), t = document.querySelectorAll('[data-to]'); if (q('[data-a=next]')) return q('[data-a=next]').click(); if (q('[data-a=skip]')) return q('[data-a=skip]').click(); if (r < 0.25 && t.length) { t[Math.floor(Math.random() * 4)].click(); return q('[data-a=raise]').click(); } if (r < 0.4 && q('[data-a=fold]')) return q('[data-a=fold]').click(); q('[data-a=call]')?.click(); };
const jobs = {
  async offline(b) {
    const c = await b.newContext(), p = await c.newPage(); await p.goto('http://localhost:8123/');
    await p.evaluate(() => navigator.serviceWorker.ready); await p.click('#b-start'); await p.waitForSelector('[data-a=call]', { timeout: 20000 });
    const a = await state(p); await c.setOffline(true); await p.close();
    const q = await c.newPage(), errs = []; q.on('pageerror', e => errs.push(e.message)); q.on('requestfailed', r => errs.push('failed ' + r.url()));
    await q.goto('http://localhost:8123/'); await q.waitForSelector('[data-a=call]');
    const z = await state(q); assert.deepEqual(z.g, a.g, 'same hand after closing and reopening offline');
    assert(await q.evaluate(() => document.fonts.ready.then(() => document.fonts.check('20px Abril') && document.fonts.check('20px Figtree'))));
    await play(q, 2, random); assert.deepEqual(errs, []);
  },
  async long(b) {
    const c = await b.newContext({ viewport: { width: 390, height: 780 } }), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(opts({ speed: 'fast', rivals: 5, chips: 1000, sound: false })); await p.addInitScript(() => { const t = window.setTimeout; window.setTimeout = (f, ms, ...a) => t(f, ms / 25, ...a); });
    await p.goto('http://localhost:8123/'); await p.click('#b-start'); await play(p, 60, random);
    const s = await state(p); assert.equal(s.stats.pairs + s.stats.suited + s.stats.off, s.stats.hands); assert.equal(s.past.length, 40); assert.deepEqual(errs, []);
    console.log('   net', s.stats.net, 'agreed', s.stats.agreed, '/', s.stats.asked);
  },
  async file(b) {
    const c = await b.newContext(), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto('file://' + path.join(__dirname, '../dist/Poker Night.html'));
    await p.click('#b-start'); await p.waitForSelector('[data-a=call]', { timeout: 20000 }); const a = await state(p); await p.reload(); await p.waitForSelector('[data-a=call]'); assert.deepEqual((await state(p)).g, a.g); assert.deepEqual(errs, []);
  },
  async tabsAndBadSave(b) {
    const c = await b.newContext(), p = await c.newPage(); await p.goto('http://localhost:8123/'); await p.click('#b-start'); await p.waitForSelector('[data-a=call]', { timeout: 20000 });
    const q = await c.newPage(); await q.goto('http://localhost:8123/'); await q.waitForSelector('[data-a=call]'); await q.click('[data-a=call]'); await p.waitForSelector('#d-note[open]'); assert.match(await p.innerText('#d-note'), /another tab/);
    await p.close(); await q.evaluate(() => { localStorage['poker-night-v1'] = '{"v":1,"g":{"seats":3},"stats":{"hands":7}}'; }); const r = await c.newPage(); await q.close(); await r.goto('http://localhost:8123/'); await r.waitForSelector('#d-start[open]');
  },
  async broke(b) {
    const c = await b.newContext(), p = await c.newPage(); await p.goto('http://localhost:8123/'); await p.click('#b-start'); await p.waitForSelector('[data-a=call]', { timeout: 20000 });
    await p.evaluate(() => { const s = JSON.parse(localStorage['poker-night-v1']); window.stop(); const g = s.g; g.seats.forEach(x => { x.bet = 0; x.total = 0; }); Object.assign(g, { phase: 'done', turn: -1, result: { pots: [{ amount: 30, winners: [1] }], shown: [], scores: {}, showdown: false, won: g.seats.map((_, i) => i === 1 ? 30 : 0), net: g.seats.map(() => 0) } }); g.seats[0].stack = 0; localStorage['poker-night-v1'] = JSON.stringify(s); });
    await p.reload(); await p.click('[data-a=next]'); await p.click('#d-note .btn'); await p.waitForFunction(() => { const g = JSON.parse(localStorage['poker-night-v1']).g; return g.phase !== 'done' && g.seats[0].start === 2000; });
  }
};
(async () => { const b = await chromium.launch(); const r = await Promise.allSettled(Object.entries(jobs).map(([, f]) => f(b))); Object.keys(jobs).forEach((k, i) => console.log(r[i].status === 'fulfilled' ? 'ok  ' : 'FAIL', k, r[i].reason?.message || '')); await b.close(); process.exit(r.some(x => x.status !== 'fulfilled') ? 1 : 0); })();
