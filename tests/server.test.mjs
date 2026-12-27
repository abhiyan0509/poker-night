// The online dealer: random tables with players joining, leaving, dropping out and running out of time.
import test from 'node:test'; import assert from 'node:assert';
import * as R from '../server/src/room.js';
const P = globalThis.Poker, id = k => 'player-number-0000' + k;
test('random online games: chips add up, nothing secret is ever sent, play always moves on', () => {
  let hands = 0, showdowns = 0;
  for (let t = 0; t < 60; t++) {
    let now = 1e6; const r = R.newRoom('ABCDE'); for (let k = 0; k < 2 + t % 5; k++) assert.equal(R.join(r, id(k), k % 2 ? 'Sam' : '<b>Al'), null); assert.equal(new Set(r.players.map(p => p.name)).size, r.players.length); if (t % 3 === 0) { assert(R.setBots(r, id(0), 1 + t % 5, 'medium')); assert(!R.setBots(r, id(1), 2, 'medium')); } assert(R.start(r, now));
    for (let s = 0; s < 400; s++) {
      now += 500; const x = Math.random(), k = Math.floor(Math.random() * 6);
      if (x < 0.02) R.gone(r, id(k), now, Math.random() < 0.3); else if (x < 0.06) { if (!R.join(r, id(k), 'P' + k)) { R.back(r, id(k), now); R.start(r, now); } }
      const g = r.g; if (!g) { for (let j = 0; j < 3; j++) R.join(r, id(j), 'P'); R.start(r, now); continue; }
      for (const p of r.players) {
        const v = R.view(r, p.id, now), text = JSON.stringify(v); assert(!text.includes('player-number') && !text.includes('"deck"')); if (!v.g) continue;
        assert.equal(v.g.seats[0].name, 'You'); const at = g.ids.indexOf(p.id); assert.deepEqual(v.g.seats[0].cards, g.seats[at].cards);
        v.g.seats.forEach((q, i) => { if (i && q.cards[0] !== null) assert(g.phase === 'done' ? g.result.shown.includes((i + at) % g.seats.length) : P.isRunout(g) && !q.folded, 'saw hidden cards'); });
        if (v.g.phase === 'bet') { assert.equal(g.ids[(v.g.turn + at) % g.seats.length], g.ids[g.turn]); if (v.g.turn === 0) assert.deepEqual(P.legal(v.g), P.legal(g)); }
        if (v.g.phase === 'done') { assert.equal(v.g.result.net[0], g.result.net[at]); Object.keys(v.g.result.scores).forEach(i => assert(v.g.result.shown.includes(+i))); }
      }
      assert(r.due > 0);
      if (g.phase === 'bet' && Math.random() < 0.85) {
        const who = g.ids[g.turn], L = P.legal(g), y = Math.random(), a = y < 0.15 && !L.canCheck ? { type: 'fold' } : y < 0.35 && L.canRaise ? { type: 'raise', to: Math.random() < 0.3 ? L.maxTo : L.minTo } : { type: 'call' };
        assert.equal(R.act(r, id(9), a, g.log.length, now), false); assert.equal(R.act(r, who, a, g.log.length - 1, now), false); assert.equal(R.act(r, who, { type: 'raise', to: 'x' }, g.log.length, now), false); assert(R.act(r, who, a, g.log.length, now));
      } else { const was = [g.handNo, g.log.length, g.phase, g.street].join(); now = Math.max(now, r.due); assert(R.tick(r, now)); if (r.g) assert.notEqual([r.g.handNo, r.g.log.length, r.g.phase, r.g.street].join(), was); }
      if (r.g && r.g.phase === 'done' && r.g !== r.seen) { r.seen = r.g; hands++; if (r.g.result.showdown) showdowns++; assert.equal(r.g.result.net.reduce((a, x) => a + x, 0), 0); }
    }
  }
  { const r = R.newRoom('ABCDE'); let now = 1; R.join(r, id(0), 'Maya'); assert(!R.start(r, now)); R.setBots(r, id(0), 5, 'hard'); assert(R.start(r, now)); assert.equal(r.g.seats.length, 6); assert.equal(new Set(r.players.map(p => p.name)).size, 6);
    assert.equal(R.join(r, id(1), 'Ben'), null); const no = r.g.handNo; for (let i = 0; r.g.handNo === no && i < 500; i++) { now = r.due; R.tick(r, now); } assert.equal(r.g.seats.length, 6); assert(r.g.ids.includes(id(1)), 'a friend takes a computer seat');
    const to = R.say(r, id(1), 0, now); assert.equal(to(id(1)).seat, 0); assert.equal((r.g.ids.indexOf(id(0)) + to(id(0)).seat) % 6, r.g.ids.indexOf(id(1))); assert.equal(R.say(r, id(1), 0, now + 100), null); assert.equal(R.say(r, id(0), 99, now), null);
    R.gone(r, id(0), now, false); R.gone(r, id(1), now, false); for (let i = 0; r.on && i < 900; i++) { now = r.due; R.tick(r, now); } assert(!r.on && !r.due, 'computer players do not play on alone'); }
  assert(hands > 300 && showdowns > 100, `${hands} ${showdowns}`);
});
