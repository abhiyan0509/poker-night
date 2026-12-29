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
const finish = p => p.evaluate(() => { // play one hand quickly by calling and checking
  const q = s => document.querySelector(s); (q('[data-a=skip]') || q('[data-a=call]'))?.click(); return !!q('[data-a=next]'); });
const quick = c => c.addInitScript(() => { const t = window.setTimeout; window.setTimeout = (f, ms, ...a) => t(f, ms / 25, ...a); });
const jobs = {
  async sound(b) { // iPhone rule: sound may only start inside a finished tap; here the first engine also never starts
    const c = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(() => { let n = 0; const A = AudioContext; window.AudioContext = class extends A { constructor() { super(); this.id = ++n; super.suspend(); window.engine = this; } get state() { return this.ok ? super.state : 'suspended'; } resume() { if (!['touchend', 'click'].includes(window.event?.type) || this.id === 1) return new Promise(() => {}); this.ok = true; return super.resume(); } }; const st = AudioBufferSourceNode.prototype.start; window.played = 0; AudioBufferSourceNode.prototype.start = function (...a) { window.played++; return st.apply(this, a); }; });
    await p.goto('http://localhost:8123/'); await p.tap('#b-start'); await p.waitForTimeout(1400); assert.equal(await p.evaluate(() => window.played), 0);
    await p.tap('#b-settings'); await p.tap('#b-sound'); await p.waitForFunction(() => window.engine.id === 2 && window.engine.state === 'running' && window.played > 5); assert.deepEqual(errs, []);
  },
  async tournament(b) {
    const c = await b.newContext({ viewport: { width: 390, height: 780 } }), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await quick(c);
    await p.goto('http://localhost:8123/'); await p.click('label:has(#mode-tour)'); await p.click('label:has(#rivals-3)'); await p.click('#b-start');
    for (const end = Date.now() + 70000; ;) {
      assert(Date.now() < end, 'tournament never ends'); const s = await state(p); if (s.tour.played) break;
      if (s.g) assert.equal(s.g.seats.reduce((a, x) => a + x.stack + (s.g.phase === 'done' ? 0 : x.total), 0), 6000);
      await p.evaluate(() => { if (document.querySelector('#d-note[open]')) return; const q = s => document.querySelector(s), t = document.querySelectorAll('[data-to]'); if (q('[data-a=next]')) q('[data-a=next]').click(); else if (q('[data-a=skip]')) q('[data-a=skip]').click(); else if (t.length && Math.random() < 0.2) { t[3].click(); q('[data-a=raise]').click(); } else q('[data-a=call]')?.click(); }); await p.waitForTimeout(25);
    }
    const s = await state(p); assert.equal(s.tour.places.reduce((a, x) => a + x, 0), 1); assert.equal(s.stats.net, 0, 'tournament chips are not cash results'); assert.equal(s.g, null);
    console.log('   ' + await p.innerText('#d-note h2'), 'after', s.stats.hands, 'hands'); await p.click('#d-note .btn >> nth=1'); await p.waitForSelector('#d-start[open]'); assert.deepEqual(errs, []);
  },
  async practice(b) {
    const c = await b.newContext(), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto('http://localhost:8123/'); await p.click('label:has(#rivals-1)'); await p.click('#b-start'); await p.click('#b-practice');
    for (const k of ['move', 'odds', 'winner']) { await p.click(`#d-drill [data-t=${k}]`); for (let i = 0; i < 12; i++) { await p.locator('[data-q]').nth(i % 2).click(); assert((await p.innerText('#verdict')).length > 30); assert(!/undefined|NaN|null/.test(await p.innerText('#d-drill .body')), await p.innerText('#d-drill .body')); await p.click('#q-next'); } }
    const d = (await state(p)).drills; for (const k in d) { assert.equal(d[k].n, 12); assert.equal(d[k].right, d[k].last.reduce((a, x) => a + x, 0)); } assert.deepEqual(errs, []);
  },
  async lessons(b) {
    const c = await b.newContext({ viewport: { width: 390, height: 780 } }), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto('http://localhost:8123/'); await p.click('#b-how');
    await p.click('#l-go'); await p.click('#l-next'); await p.reload(); await p.click('#b-how'); assert.match(await p.innerText('#l-go'), /Continue/); await p.click('#l-go'); assert.match(await p.innerText('#d-lesson .body'), /Your two cards/); await p.click('#d-lesson .x'); assert(await p.$('#d-learn[open]'));
    const n = await p.evaluate(() => { Lessons.LIST.forEach(l => { l.need = 1; }); return Lessons.LIST.length; }); await p.click('#l-go');
    for (;;) { // needing one right answer, first options get through every lesson
      const t = await p.innerText('#d-lesson'); assert(!/undefined|NaN|null/.test(t), t); assert(await p.evaluate(() => document.querySelector('#d-lesson .body').scrollWidth <= document.querySelector('#d-lesson .body').clientWidth), 'too wide: ' + t);
      if (await p.$('#d-lesson [data-q]')) { await p.click('#d-lesson [data-q]'); assert((await p.innerText('#l-why')).length > 25); }
      if (await p.$('.end') && !(await p.$('#l-next'))) break; await p.click('#l-next');
    }
    await p.click('#l-list'); assert.equal(await p.locator('.step-row.ok').count(), n); assert.equal(Object.keys((await state(p)).lessons.done).length, n); await p.click('#d-learn .x'); await p.waitForSelector('#d-start[open]'); assert.deepEqual(errs, []);
  },
  async replay(b) {
    const c = await b.newContext({ viewport: { width: 390, height: 780 } }), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await quick(c); await p.addInitScript(opts({ speed: 'fast', rivals: 3 }));
    await p.goto('http://localhost:8123/'); await p.click('#b-start'); await play(p, 12, random); await p.evaluate(() => document.querySelector('#d-note[open] .btn')?.click()); await p.waitForSelector('[data-a=next], [data-a=call]');
    if (await p.$('[data-a=next]')) { await p.click('[data-a=next]'); await p.evaluate(() => document.querySelector('#d-note[open] .btn')?.click()); await p.waitForSelector('[data-a=next], [data-a=call]'); }
    const was = await state(p); assert(was.past.every(h => h.rec), 'every hand can be replayed');
    for (let i = 0; i < 6; i++) {
      await p.click('#b-stats'); await p.click('#d-stats [data-t=past]'); await p.evaluate(i => { const b = document.querySelectorAll('[data-replay]'); b[(i * 5) % b.length].click(); }, i);
      await p.waitForSelector('.replay #b-exit'); assert.match(await p.innerText('#coach'), /First time you chose/); assert(!(await p.isVisible('#b-settings')));
      if (i === 1) { await p.reload(); await p.waitForSelector('[data-a=call],[data-a=next]'); assert(!(await p.isVisible('#b-exit'))); assert.deepEqual(await state(p), was); continue; }
      if (i === 2) { await p.click('#b-exit'); assert.deepEqual((await state(p)).g, was.g); continue; }
      await p.evaluate(() => document.querySelector('[data-a=call]').click()); for (let k = 0; k < 400 && !await finish(p); k++) await p.waitForTimeout(25);
      assert.match(await p.innerText('#actions'), /First time you .* This time you/); await p.click('[data-a=retry]'); await p.waitForSelector('[data-a=call]'); await p.click('#b-exit');
    }
    assert.deepEqual(await state(p), was, 'replays never touch results or the real table'); await play(p, 13, random); assert.deepEqual(errs, []);
  },
  async daily(b) {
    const c = await b.newContext({ viewport: { width: 390, height: 780 } }), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await quick(c); await p.goto('http://localhost:8123/'); await p.click('#b-start'); await p.waitForSelector('[data-a=call]'); const was = await state(p);
    await p.click('#b-practice'); await p.click('#day-go'); await p.waitForSelector('[data-a=call]'); assert.match(await p.innerText('#coach'), /quiet/); assert.equal(await p.locator('.sug').count(), 0);
    const now = await state(p); assert.deepEqual(now.g, was.g); await p.reload(); await p.waitForSelector('[data-a=call]'); assert.deepEqual((await state(p)).g, was.g); await p.click('#b-practice'); assert.match(await p.innerText('#day-go'), /Continue/); await p.click('#day-go'); await p.waitForSelector('[data-a=call]');
    const cards = await p.evaluate(() => [...document.querySelectorAll('.me .card')].map(x => x.getAttribute('aria-label')).join()); assert.equal(cards, now.daily.g.seats[0].cards.map(x => ['Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King', 'Ace'][x >> 2] + ' of ' + ['clubs', 'diamonds', 'hearts', 'spades'][x & 3]).join());
    for (let k = 0; k < 5; k++) { for (let i = 0; i < 400 && !await finish(p); i++) await p.waitForTimeout(25); assert.match(await p.innerText('#actions'), /of 20 points/); await p.click('[data-a=next]'); }
    await p.waitForSelector('#day-share'); const s = await state(p); assert.equal(s.daily.pts.length, 5); assert.equal(s.daily.streak, 1); assert.equal(s.past.length, 5); assert.equal(s.stats.hands, 0); assert.deepEqual(s.g, was.g); assert(s.skill.n >= 5);
    assert(!/undefined|NaN|null/.test(await p.innerText('#d-drill'))); await p.click('#day-look'); await p.waitForSelector('[data-t=past][aria-selected=true]'); await p.click('#d-stats .x'); await p.click('#b-practice'); assert(await p.$('[data-t=move][aria-selected=true]')); assert.deepEqual(errs, []);
    await p.evaluate(() => { const s = JSON.parse(localStorage['poker-night-v1']); s.opts.level = 'hard'; s.skill = { n: 60, last: Array(60).fill(0.1), line: [900, 1000, 1100, 1200] }; s.me = { hands: 60, played: 40, raised: 5, push: 5, call: 30, faced: 40, gave: 5, river: 0, riverWon: 0 }; window.stop(); localStorage['poker-night-v1'] = JSON.stringify(s); }); await p.reload(); await p.click('#b-stats'); assert.match(await p.innerText('.skill'), /1,\d\d0/); await p.click('[data-t=foes]'); assert.match(await p.innerText('#d-stats'), /rarely fold/);
  },
  async spots(b) {
    const c = await b.newContext({ viewport: { width: 390, height: 780 } }), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto('http://localhost:8123/'); await p.click('#b-start'); await p.click('#b-practice'); await p.click('[data-t=spots]'); await p.click('.step-row');
    for (;;) { const t = await p.innerText('#d-lesson'); assert(!/undefined|NaN|null/.test(t), t); if (await p.$('#d-lesson [data-q]')) await p.click('#d-lesson [data-q]'); else if (!(await p.$('#l-next'))) break; await p.click('#l-next'); }
    await p.click('#l-list'); assert.equal(await p.locator('.step-row.ok').count(), 10); assert.deepEqual(errs, []);
  },
  // Needs the online dealer: cd server && npx wrangler dev --port 8787 --var ALLOW:http://localhost:8123
  // To try the real thing: SITE=https://.../poker-night/ DEALER=https://....workers.dev
  async friends(b) {
    const SITE = process.env.SITE || 'http://localhost:8123/', DEALER = process.env.DEALER || 'http://localhost:8787';
    if (!process.env.DEALER && !(await fetch(DEALER).catch(() => null))) return console.log('   friends skipped, no dealer running');
    const errs = [], open = async (name, w) => { const c = await b.newContext({ viewport: { width: w, height: 780 } }), p = await c.newPage(); p.setDefaultTimeout(15000); p.seen = []; p.on('websocket', x => x.on('framereceived', f => { if (f.payload[0] === '{') p.seen.push(JSON.parse(f.payload)); })); p.on('pageerror', e => errs.push(name + ' ' + e.message)); await p.addInitScript(x => { window.POKER_SERVER = x; }, DEALER); await p.goto(SITE); return p; };
    const [a, d, e] = await Promise.all([open('Asha', 390), open('Ben', 390), open('Cy', 1280)]);
    await a.click('#b-start'); await a.waitForSelector('[data-a=call]'); const own = await state(a); await a.click('#b-friends'); await a.fill('#f-name', 'Asha'); await a.click('#f-new'); const code = await a.innerText('.code'); assert.match(code, /^[A-Z2-9]{5}$/);
    await d.click('#b-pals'); await d.fill('#f-name', '<i>Ben'); await d.fill('#f-code', 'ZZZZZ'); await d.click('#f-join'); await d.waitForFunction(() => /no table/.test(document.querySelector('#f-msg')?.textContent)); await d.fill('#f-code', code.toLowerCase()); await d.click('#f-join'); await d.waitForSelector('.code');
    await e.goto(SITE + '#t=' + code); await e.reload(); await e.fill('#f-name', 'Cy'); await e.click('#f-join'); await a.waitForFunction(() => document.querySelectorAll('.people li').length === 3); if (process.env.SHOT) await a.screenshot({ path: process.env.SHOT + '1.png' }); await a.click('#f-start');
    const hands = p => Math.max(0, ...p.seen.map(m => m.g ? m.g.handNo : 0)); let shot = 0;
    for (const end = Date.now() + 60000; hands(a) < 4;) { assert(Date.now() < end, 'friends table stuck: ' + await a.innerText('#actions')); for (const p of [a, d, e]) { if (process.env.SHOT && p === a && await p.$('[data-a=call]') && ++shot === 2) await p.screenshot({ path: process.env.SHOT + '2.png' }); await p.evaluate(() => { const q = s => document.querySelector(s); if (q('[data-a=raise]') && Math.random() < 0.15) q('[data-a=raise]').click(); else q('[data-a=call]')?.click(); }); } if (hands(a) === 2 && !a.again) { a.again = 1; await d.reload(); await d.click('#b-friends').catch(() => d.click('#b-pals')); assert.equal(await d.inputValue('#f-code'), code); await d.click('#f-join'); await d.waitForSelector('#b-exit'); } await a.waitForTimeout(80); }
    for (const p of [a, d, e]) for (const m of p.seen) if (m.g) m.g.seats.forEach((s, i) => { if (i && s.cards[0] !== null) assert(m.g.phase === 'done' ? m.g.result.shown.includes(i) : m.g.seats.filter(x => !x.folded && !x.allIn).length <= 1); });
    const last = p => p.seen.filter(m => m.g).pop().g; { const at = m => m.g && `${m.g.handNo} ${m.g.log.length} ${m.g.phase} ${m.g.board.length}`, boards = new Map(a.seen.filter(at).map(m => [at(m), m.g.board])); let same = 0; for (const m of e.seen) if (boards.has(at(m))) { assert.deepEqual(m.g.board, boards.get(at(m))); same++; } assert(same > 10, 'the same cards for everyone'); } assert.deepEqual((await state(a)).g, own.g, 'own table untouched');
    await a.click('#b-exit'); await a.evaluate(() => [...document.querySelectorAll('#d-note[open] .btn')].find(x => x.textContent === 'Leave')?.click()); await a.waitForSelector('#b-settings:visible'); assert.deepEqual((await state(a)).g, own.g); assert.deepEqual((await state(a)).stats, own.stats);
for (const end = Date.now() + 40000; last(d).seats.length !== 2;) { assert(Date.now() < end, 'the others play on'); for (const p of [d, e]) await p.evaluate(() => document.querySelector('[data-a=call]')?.click()); await d.waitForTimeout(150); } assert.deepEqual(errs, []);
  },
  // Online save, with the local server running: a second device, playing without internet, and two devices at odds.
  async online(b) {
    const DEALER = 'http://localhost:8787'; if (!(await fetch(DEALER).catch(() => null))) return console.log('   online save skipped, no server running');
    const errs = [], open = async o => { const c = await b.newContext({ viewport: { width: 390, height: 780 } }), p = await c.newPage(); p.c = c; p.on('pageerror', e => errs.push(e.message)); await c.addInitScript(x => { window.POKER_SERVER = x; }, DEALER); await c.addInitScript(opts({ speed: 'fast', rivals: 2, sound: false, ...o })); await p.goto('http://localhost:8123/'); return p; };
    const cloud = p => p.evaluate(() => JSON.parse(localStorage['poker-night-online'])), synced = async (p, n = 0) => { for (const end = Date.now() + 40000; ;) { const c = await cloud(p); if (!c.dirty && c.rev > n) return c; assert(Date.now() < end, 'never saved online ' + JSON.stringify(c)); await p.waitForTimeout(200); } };
    const a = await open(), z = await open({ felt: 'navy' }); await a.click('#b-start'); await play(a, 2, random); await a.evaluate(() => document.querySelector('#d-note[open] .btn')?.click()); let c = await synced(a);
    await a.click('#b-settings'); assert.match(await a.innerText('#on-box'), /Saved online|Saving online/); const code = (await a.innerText('.code')).trim(); assert.equal(code.replace(/-/g, ''), c.code); if (process.env.SHOT) { await a.locator('#on-box').scrollIntoViewIfNeeded(); await a.screenshot({ path: process.env.SHOT + 'o.png' }); } await a.click('#d-settings .x');
    await z.click('#b-code'); await z.fill('#c-code', 'AAAA-AAAA-AAAA-AAAA'); await z.click('#c-go'); await z.waitForFunction(() => /no save/.test(document.querySelector('#c-msg').textContent)); await z.fill('#c-code', code.toLowerCase()); await Promise.all([z.waitForNavigation(), z.click('#c-go')]); await z.waitForSelector('#actions .btn, #actions .msg'); const past = s => s.past.map(h => h.end); assert.deepEqual(past(await state(z)), past(await state(a)));
    // device two plays on; device one is opened later and picks it up by itself
    const n = (await state(a)).stats.hands, had = (await cloud(z)).rev; await play(z, n + 2, random); await z.evaluate(() => document.querySelector('#d-note[open] .btn')?.click()); await synced(z, had); await a.evaluate(() => { const c = JSON.parse(localStorage['poker-night-online']); c.dirty = false; localStorage['poker-night-online'] = JSON.stringify(c); window.stop(); }); await a.reload(); await a.waitForFunction(n => JSON.parse(localStorage['poker-night-v1']).stats.hands >= n, n + 2, { timeout: 15000 }); assert.deepEqual(past(await state(a)).slice(-n - 2), past(await state(z)).slice(-n - 2));
    // both play while one is offline: the player is asked, nothing is dropped silently
    await a.c.setOffline(true); const h = (await state(a)).stats.hands; await play(a, h + 1, random); await a.evaluate(() => document.querySelector('#d-note[open] .btn')?.click()); await a.click('#b-settings'); await a.waitForFunction(() => /offline/.test(document.querySelector('#on-box').textContent), null, { timeout: 30000 }); await a.click('#d-settings .x');
    const r = (await cloud(z)).rev; await play(z, (await state(z)).stats.hands + 1, random); await z.evaluate(() => document.querySelector('#d-note[open] .btn')?.click()); await synced(z, r); await a.c.setOffline(false); await a.waitForSelector('#d-note[open]', { timeout: 40000 }); assert.match(await a.innerText('#d-note'), /Which progress/); const mine = past(await state(a)); await a.click('text=Keep this one'); await synced(a, r + 1); assert.deepEqual(past(await state(a)).slice(-mine.length), mine);
    await a.click('#b-settings'); await a.click('#on-off'); await a.click('text=Delete it'); await a.waitForFunction(() => /only on this device/.test(document.querySelector('#on-box').textContent)); assert.equal((await fetch(DEALER + '/save', { headers: { Origin: 'http://localhost:8123', Authorization: 'Bearer ' + c.code } })).status, 404); assert.deepEqual(errs, []);
  },
  async bots(b) { // one person, computer players in the other seats, and a quick reaction
    const DEALER = process.env.DEALER || 'http://localhost:8787'; if (!process.env.DEALER && !(await fetch(DEALER).catch(() => null))) return console.log('   bots skipped, no server running');
    const c = await b.newContext({ viewport: { width: 390, height: 780 } }), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await c.addInitScript(x => { window.POKER_SERVER = x; }, DEALER); await p.goto(process.env.SITE || 'http://localhost:8123/');
    await p.click('#b-pals'); await p.fill('#f-name', 'Asha'); await p.click('#f-new'); await p.waitForSelector('.code'); assert(await p.$('#f-start[disabled]')); await p.click('label:has(#bots-3)'); await p.waitForSelector('.people li >> nth=3'); await p.click('#f-start:not([disabled])'); await p.waitForSelector('#b-react:visible'); assert.equal(await p.locator('.seat').count(), 4);
    await p.click('#b-react'); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + 'r1.png' }); await p.click('[data-say="0"]'); await p.waitForSelector('.bubble'); if (process.env.SHOT) { await p.waitForTimeout(400); await p.screenshot({ path: process.env.SHOT + 'r2.png' }); } assert(await p.isHidden('#phrases'));
    for (const end = Date.now() + 50000; !(await p.$('[data-a=scores]')); await p.waitForTimeout(150)) { assert(Date.now() < end, 'stuck ' + await p.innerText('#actions')); await p.evaluate(() => document.querySelector('[data-a=call]')?.click()); }
    await p.click('[data-a=scores]'); await p.waitForSelector('#f-bots'); await p.click('#d-friends .x'); await p.click('#b-exit'); await p.evaluate(() => [...document.querySelectorAll('#d-note[open] .btn')].find(x => x.textContent === 'Leave')?.click()); await p.waitForSelector('#d-start[open]'); assert(await p.isHidden('#b-react')); assert.deepEqual(errs, []);
  },
  // Game sounds while the microphone is on: they play as a live stream, loud enough, and go back to normal after the call.
  async mic() {
    const DEALER = process.env.DEALER || 'http://localhost:8787'; if (!process.env.DEALER && !(await fetch(DEALER).catch(() => null))) return console.log('   mic skipped, no server running');
    const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], ...(process.env.SITE && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}) }), errs = [];
    try { for (const phone of [true, false]) {
      const p = await (await b.newContext(phone ? { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } })).newPage(); p.on('pageerror', e => errs.push(e.message));
      await p.addInitScript(x => { // a meter on both ways out
        window.POKER_SERVER = x; window.peak = { page: 0, stream: 0 }; window.engines = []; const A = AudioContext, link = AudioNode.prototype.connect;
        const meter = (ac, node, k) => { const m = ac.createAnalyser(), d = new Float32Array(m.fftSize = 2048); link.call(node, m); setInterval(() => { if (ac.state !== 'running') return; m.getFloatTimeDomainData(d); for (const v of d) window.peak[k] = Math.max(window.peak[k], Math.abs(v)); }, 20); };
        window.AudioContext = class extends A { constructor() { super(); window.engines.push(this); } };
        AudioNode.prototype.connect = function (to, ...a) { if (to instanceof AudioDestinationNode) meter(this.context, this, 'page'); if (to instanceof MediaStreamAudioDestinationNode) meter(this.context, this, 'stream'); return link.call(this, to, ...a); };
      }, DEALER); await p.goto(process.env.SITE || 'http://localhost:8123/');
      const loud = async (k, not) => { await p.evaluate(() => { window.peak.page = window.peak.stream = 0; }); for (const end = Date.now() + 25000; ; await p.waitForTimeout(100)) { const x = await p.evaluate(() => window.peak); if (x[k] > 0.05) { assert(x[not] < 0.001, 'both at once'); return x[k]; } assert(Date.now() < end, 'no game sound in ' + k); await p.evaluate(() => document.querySelector('[data-a=call]')?.click()); } };
      await p.click('#b-pals'); await p.fill('#f-name', 'Asha'); await p.click('#f-new'); await p.click('label:has(#bots-3)'); await p.click('#f-start:not([disabled])'); await p.waitForSelector('#b-voice:visible'); const before = await loud('page', 'stream');
      await p.click('#b-voice'); await p.waitForFunction(() => /Mic on/.test(document.querySelector('#b-voice').textContent)); const during = await loud('stream', 'page'); console.log(`   ${phone ? 'phone' : 'computer'} sound level ${before.toFixed(2)}, in a call ${during.toFixed(2)}`);
      await p.evaluate(() => window.engines.at(-1).suspend()); await p.click('#b-voice'); await loud('stream', 'page'); await p.evaluate(() => navigator.mediaDevices.dispatchEvent(new Event('devicechange'))); await p.waitForTimeout(900); await loud('stream', 'page');
      await p.click('#b-exit'); await p.evaluate(() => [...document.querySelectorAll('#d-note[open] .btn')].find(x => x.textContent === 'Leave')?.click()); await p.click('#b-start'); await loud('page', 'stream'); assert.equal(await p.evaluate(() => window.engines.filter(x => x.state !== 'closed').length), 1);
    } assert.deepEqual(errs, []); } finally { await b.close(); }
  },
  // Voice between three players. RELAY=1 forces every voice through the relay (see server/README.md for a local one).
  async voice() {
    const SITE = process.env.SITE || 'http://localhost:8123/', DEALER = process.env.DEALER || 'http://localhost:8787'; if (!process.env.DEALER && !(await fetch(DEALER).catch(() => null))) return console.log('   voice skipped, no server running');
    const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--disable-features=WebRtcHideLocalIpsWithMdns'], ...(process.env.SITE && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}) }), errs = [];
    try {
      const open = async (name, deny) => {
        const p = await (await b.newContext({ viewport: { width: 390, height: 780 } })).newPage(); p.setDefaultTimeout(20000); p.on('pageerror', e => errs.push(name + ' ' + e.message)); p.on('console', m => { if (/^voice/.test(m.text())) errs.push(name + ' ' + m.text()); });
        await p.addInitScript(([x, relay, deny]) => {
          window.POKER_SERVER = x; window.pcs = []; const R = window.RTCPeerConnection; window.RTCPeerConnection = class extends R { constructor(c) { super({ ...c, ...(relay ? { iceTransportPolicy: 'relay' } : {}) }); window.pcs.push(this); } };
          const W = window.WebSocket; window.WebSocket = class extends W { constructor(...a) { super(...a); window.ws = this; } };
          if (deny) { window.gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); }
          window.heard = async () => { const out = []; for (const pc of window.pcs) if (pc.connectionState === 'connected') { let l = 0, way = '', local = {}; const s = await pc.getStats(); s.forEach(r => { if (r.type === 'inbound-rtp') l = r.totalAudioEnergy || 0; if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') way = r.localCandidateId; local[r.id] = r; }); out.push([l, local[way] && local[way].candidateType]); } return out; };
        }, [DEALER, !!process.env.RELAY, deny]); await p.goto(SITE); return p;
      };
      const hears = async (p, n, what) => { // sound is really arriving from n friends
        for (const end = Date.now() + 30000, was = await p.evaluate(() => window.heard()); ; await p.waitForTimeout(400)) { const now = await p.evaluate(() => window.heard()); if (now.length === n && now.filter(([x], i) => x > (was.length === n ? was[i][0] : 0) + 1e-4).length === n) { if (process.env.RELAY) assert(now.every(x => x[1] === 'relay')); return; } assert(Date.now() < end, `${what}: ${JSON.stringify(now)} ${errs}`); }
      };
      const [a, d, e] = await Promise.all([open('Asha'), open('Ben'), open('Cy', true)]);
      await a.click('#b-pals'); await a.fill('#f-name', 'Asha'); await a.click('#f-new'); const code = await a.innerText('.code'); for (const [p, n] of [[d, 'Ben'], [e, 'Cy']]) { await p.click('#b-pals'); await p.fill('#f-name', n); await p.fill('#f-code', code); await p.click('#f-join'); await p.waitForSelector('.code'); }
      await a.waitForFunction(() => document.querySelectorAll('.people li').length === 3); await a.click('#v-in'); await d.waitForFunction(() => /Asha/.test(document.querySelector('#v-state').textContent)); await d.click('#v-in'); await hears(a, 1, 'a hears d'); await hears(d, 1, 'd hears a'); if (process.env.SHOT) await a.screenshot({ path: process.env.SHOT + 'v1.png' });
      await a.click('#f-start:not([disabled])'); await e.waitForSelector('#b-voice:visible'); assert.equal((await e.innerText('#b-voice')).trim(), 'Join voice (2)'); assert.equal(await e.locator('.seat.voice').count(), 2);
      await e.click('#b-voice'); await e.click('#d-note .btn'); assert.equal((await e.innerText('#b-voice')).trim(), 'Mic off'); await hears(e, 2, 'e only listens'); await e.waitForSelector('.seat.talk'); if (process.env.SHOT) await e.screenshot({ path: process.env.SHOT + 'v2.png' });
      await e.evaluate(() => { navigator.mediaDevices.getUserMedia = window.gum; }); await e.click('#b-voice'); await hears(a, 2, 'e allowed the microphone'); assert.equal((await e.innerText('#b-voice')).trim(), 'Mic on');
      await d.click('#b-voice'); await a.waitForSelector('.seat.hush'); await a.waitForTimeout(1200); assert.equal(await a.locator('.seat.hush.talk').count(), 0); const q = async () => (await a.evaluate(() => window.heard())).map(x => x[0]), x = await q(); await a.waitForTimeout(2500); const y = await q(); assert.equal(y.filter((v, i) => v - x[i] > 1e-4).length, 1, 'muted means silent'); await d.click('#b-voice'); await hears(a, 2, 'd is back on');
      await d.evaluate(() => window.ws.close()); await a.waitForFunction(() => window.pcs.filter(p => p.connectionState !== 'closed').length === 1); await hears(a, 2, 'after a lost connection'); await hears(d, 2, 'after its own lost connection');
      await d.click('#b-exit'); await d.evaluate(() => [...document.querySelectorAll('#d-note[open] .btn')].find(x => x.textContent === 'Leave')?.click()); await d.waitForSelector('#b-settings:visible'); assert(await d.isHidden('#b-voice')); assert(await d.evaluate(() => window.pcs.every(p => p.connectionState === 'closed'))); await a.waitForFunction(() => window.pcs.filter(p => p.connectionState !== 'closed').length === 1); await hears(a, 1, 'the others keep talking');
      assert.deepEqual(errs, []);
    } finally { await b.close(); }
  },
  async notch(b) { // installed on an iPhone: nothing may sit under the clock or the home bar
    const c = await b.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true, deviceScaleFactor: process.env.SHOT ? 2 : 1 }), p = await c.newPage(), errs = [], T = 59, E = 852 - 34; p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(() => { window.POKER_SERVER = 'http://localhost:8787'; });
    const cdp = await c.newCDPSession(p); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: T, bottom: 34, left: 0, right: 0 } }); await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'display-mode', value: 'standalone' }] }); await p.goto('http://localhost:8123/');
    const fits = async (sel, what) => { const r = await p.locator(sel).boundingBox(); assert(r.y >= T + 10 && r.y + r.height <= E + 1 && r.x >= 0 && r.x + r.width <= 393, `${what} ${JSON.stringify(r)}`); };
    await fits('#d-start', 'start'); await p.tap('#b-start'); await p.waitForSelector('[data-a=call]', { timeout: 20000 }); await fits('nav', 'menu'); await fits('#actions .btn >> nth=0', 'buttons'); await p.evaluate(() => { document.querySelector('#b-update').hidden = false; }); await fits('#b-update', 'update'); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + 'a.png' });
    for (const k of ['learn', 'practice', 'stats', 'friends', 'settings']) { await p.tap('#b-' + k); await fits('dialog[open]', k); await fits('dialog[open] .x', k + ' close'); if (process.env.SHOT && k === 'settings') await p.screenshot({ path: process.env.SHOT + 'b.png' }); if (k === 'settings') { await p.locator('#on-off').scrollIntoViewIfNeeded(); assert(await p.evaluate(() => document.querySelector('dialog[open] .body').scrollTop > 100)); } await p.tap('dialog[open] .x'); assert(!(await p.$('dialog[open]'))); }
    await p.tap('#b-learn'); await p.tap('#l-go'); await fits('#d-lesson', 'lesson'); await fits('#d-lesson .x', 'lesson close'); await fits('#l-next', 'next'); assert.deepEqual(errs, []);
  },
  async backup(b) {
    const c = await b.newContext({ acceptDownloads: true }), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await quick(c); await p.goto('http://localhost:8123/'); await p.click('#b-start'); await play(p, 6, random);
    await p.evaluate(() => document.querySelector('#d-note[open] .btn')?.click()); await p.waitForSelector('[data-a=next], [data-a=call]'); await p.click('#b-settings'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#b-save')]), file = await dl.path(), mine = await state(p);
    const c2 = await b.newContext(), q = await c2.newPage(); q.on('pageerror', e => errs.push(e.message)); await q.goto('file://' + path.join(__dirname, '../dist/Poker Night.html')); await q.click('#b-start'); await q.click('#b-settings');
    await q.setInputFiles('#b-load', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') }); await q.waitForFunction(() => /not a Poker Night copy/.test(document.querySelector('#copy-msg').textContent));
    await q.setInputFiles('#b-load', file); await q.click('text=Load the copy'); await q.waitForFunction(n => JSON.parse(localStorage['poker-night-v1']).stats.hands === n, mine.stats.hands);
    await q.waitForSelector('#actions .btn, #actions .msg'); const got = await state(q); assert.deepEqual(got.past, mine.past); assert.deepEqual(got.reads, mine.reads); assert.deepEqual(got.choices, mine.choices); assert.deepEqual(errs, []);
  },
  // Set OLD to a folder with the previous live site: play there, publish the new build over it, and check nothing is lost.
  async upgrade(b) {
    if (!process.env.OLD) return console.log('   upgrade skipped, no OLD folder');
    const fs = require('fs'), http = require('http'); let dir = process.env.OLD;
    const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', webmanifest: 'application/json', png: 'image/png', woff2: 'font/woff2' };
    const srv = http.createServer((q, r) => { const f = path.join(dir, q.url === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[f.split('.').pop()] || 'text/plain' }); r.end(d); }); }).listen(0); const url = `http://localhost:${srv.address().port}/`;
    const c = await b.newContext(), errs = []; let p = await c.newPage(); await p.goto(url); await p.evaluate(() => navigator.serviceWorker.ready); await p.click('#b-start');
    for (let i = 0; i < 200 && (await state(p)).stats.hands < 1; i++) { await finish(p); await p.waitForTimeout(150); } await p.click('[data-a=next]'); await p.waitForSelector('[data-a=call]', { timeout: 20000 });
    const was = await state(p); dir = path.join(__dirname, '../dist/web'); await p.close();
    p = await c.newPage(); await p.goto(url); const v = /poker-night-\w{12}/.exec(fs.readFileSync(path.join(dir, 'sw.js'), 'utf8'))[0]; let ms = 0; while (!(await p.evaluate(async v => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated' && (await caches.keys()).join() === v, v))) { assert((ms += 250) < 20000, 'update never installed'); await p.waitForTimeout(250); } console.log('   update installed after', ms, 'ms'); await p.close(); p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(url); assert(await p.$('#b-practice'), 'new version after opening twice'); await p.waitForSelector('[data-a=call]');
    let now = await state(p); assert.deepEqual(now.g, was.g, 'same hand'); assert.equal(now.stats.net, was.stats.net);
    for (let i = 0; i < 200 && (await state(p)).stats.hands < 2; i++) { await finish(p); await p.waitForTimeout(150); } now = await state(p); assert.equal(now.stats.hands, 2); assert.equal(now.past.length, 2); assert(now.past[0].moves.length); assert.equal(now.past[1].end, was.past[0].end);
    await p.click('#b-stats'); for (const t of ['bad', 'past', 'foes', 'fair']) { await p.click(`#d-stats [data-t=${t}]`); assert(!/undefined|NaN/.test(await p.innerText('#d-stats .body'))); } assert.deepEqual(errs, []); srv.close();
  },
  async offline(b) {
    const c = await b.newContext(), p = await c.newPage(); await p.goto('http://localhost:8123/');
    await p.evaluate(() => navigator.serviceWorker.ready); await p.click('#b-start'); await p.waitForSelector('[data-a=call]', { timeout: 20000 });
    const a = await state(p); await c.setOffline(true); await p.close();
    const q = await c.newPage(), errs = []; q.on('pageerror', e => errs.push(e.message)); q.on('requestfailed', r => errs.push('failed ' + r.url()));
    await q.goto('http://localhost:8123/'); await q.waitForSelector('[data-a=call]');
    const z = await state(q); assert.deepEqual(z.g, a.g, 'same hand after closing and reopening offline');
    assert(await q.evaluate(() => document.fonts.ready.then(() => document.fonts.check('20px Marcellus') && document.fonts.check('20px Figtree'))));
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
    await p.close(); const r = await c.newPage(); await q.close(); await r.goto('http://localhost:8123/manifest.webmanifest'); await r.evaluate(() => { localStorage['poker-night-v1'] = '{"v":1,"g":{"seats":3},"stats":{"hands":7}}'; }); await r.goto('http://localhost:8123/'); await r.waitForSelector('#d-start[open]');
  },
  async broke(b) {
    const c = await b.newContext(), p = await c.newPage(); await p.goto('http://localhost:8123/'); await p.click('#b-start'); await p.waitForSelector('[data-a=call]', { timeout: 20000 });
    await p.evaluate(() => { const s = JSON.parse(localStorage['poker-night-v1']); window.stop(); const g = s.g; g.seats.forEach(x => { x.bet = 0; x.total = 0; }); Object.assign(g, { phase: 'done', turn: -1, result: { pots: [{ amount: 30, winners: [1] }], shown: [], scores: {}, showdown: false, won: g.seats.map((_, i) => i === 1 ? 30 : 0), net: g.seats.map(() => 0) } }); g.seats[0].stack = 0; localStorage['poker-night-v1'] = JSON.stringify(s); });
    await p.reload(); await p.click('[data-a=next]'); await p.click('#d-note .btn'); await p.waitForFunction(() => { const g = JSON.parse(localStorage['poker-night-v1']).g; return g.phase !== 'done' && g.seats[0].start === 2000; });
  }
};
// Tests never talk to the real server: every page starts without one unless a test names its own.
const guard = b => { const make = b.newContext.bind(b); b.newContext = async o => { const c = await make(o); await c.addInitScript(() => { window.POKER_SERVER ??= ''; }); return c; }; return b; };
(async () => { const only = process.argv.slice(2); for (const k in jobs) if (only.length && !only.includes(k)) delete jobs[k]; const b = guard(await chromium.launch(process.env.SITE && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {})); const r = await Promise.allSettled(Object.entries(jobs).map(([, f]) => f(b))); Object.keys(jobs).forEach((k, i) => console.log(r[i].status === 'fulfilled' ? 'ok  ' : 'FAIL', k, r[i].reason?.message || '')); await b.close(); process.exit(r.some(x => x.status !== 'fulfilled') ? 1 : 0); })();
