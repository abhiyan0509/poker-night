const test = require('node:test'), assert = require('node:assert');
require('../src/engine.js'); require('../src/hands.js'); require('../src/brain.js');
const P = globalThis.Poker, B = globalThis.Brain;
const c = s => s.split(' ').map(x => '23456789TJQKA'.indexOf(x[0]) * 4 + 'cdhs'.indexOf(x[1]));

test('all 2,598,960 five-card hands match the known counts', () => {
  const got = Array(9).fill(0), h = [0, 0, 0, 0, 0];
  for (h[0] = 0; h[0] < 48; h[0]++) for (h[1] = h[0] + 1; h[1] < 49; h[1]++) for (h[2] = h[1] + 1; h[2] < 50; h[2]++)
    for (h[3] = h[2] + 1; h[3] < 51; h[3]++) for (h[4] = h[3] + 1; h[4] < 52; h[4]++) got[P.category(P.evaluate(h))]++;
  assert.deepEqual(got, [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
});
test('best five of seven equals the best of all 21 five-card choices', () => {
  for (let t = 0; t < 20000; t++) {
    const d = P.shuffledDeck().slice(0, 7); let best = 0;
    for (let i = 0; i < 7; i++) for (let j = i + 1; j < 7; j++) best = Math.max(best, P.evaluate(d.filter((_, k) => k !== i && k !== j)));
    assert.equal(P.evaluate(d.slice(0, 2), d.slice(2)), best);
  }
});
test('kickers, wheel and names', () => {
  const s = x => P.evaluate(c(x));
  assert(s('As Kd 9c 9h 2d') > s('Qs Kd 9c 9h 2d'));
  assert(s('6s 5d 4c 3h 2d') > s('As 5d 4c 3h 2d'));
  assert.equal(P.describe(s('As 5d 4c 3h 2d')), 'Straight, five high');
  assert.equal(P.describe(s('As Ks Qs Js Ts')), 'Royal flush');
  assert.equal(P.describe(s('6s 6d 6c Kh Kd')), 'Full house, sixes over kings');
});
test('shuffle: every card is equally likely in every position', () => {
  const N = 104000, m = Array.from({ length: 52 }, () => new Uint32Array(52));
  for (let t = 0; t < N; t++) P.shuffledDeck().forEach((x, i) => m[i][x]++);
  let chi = 0; for (const r of m) for (const x of r) chi += (x - 2000) ** 2 / 2000;
  const df = 51 * 51; assert(Math.abs(chi - df) < 6 * Math.sqrt(2 * df), `chi² ${chi} vs ${df}`);
});

// Table with given stacks and known cards: hole per seat, then the board.
function rig(stacks, button, holes, board) {
  const g = P.newTable(stacks.map((_, i) => 'p' + i)); g.button = (button + stacks.length - 1) % stacks.length;
  g.seats.forEach((s, i) => { s.stack = stacks[i]; });
  P.startHand(g);
  if (holes) {
    g.seats.forEach((s, i) => { s.cards = c(holes[i]); });
    const b = c(board), used = new Set([...holes.flatMap(c), ...b]), rest = [...Array(52).keys()].filter(x => !used.has(x));
    g.deck = [rest[5], b[0], b[1], b[2], rest[6], b[3], rest[7], b[4]].reverse();
  }
  return g;
}
const F = { type: 'fold' }, C = { type: 'call' }, R = to => ({ type: 'raise', to });
const run = g => { while (g.phase === 'next') P.step(g); return g; };

test('blinds and order of play', () => {
  let g = rig([2000, 2000, 2000, 2000], 0);
  assert.deepEqual(g.seats.map(s => s.bet), [0, 10, 20, 0]); assert.equal(g.turn, 3);
  P.act(g, C); P.act(g, C); P.act(g, C); assert.equal(g.turn, 2, 'big blind gets the option');
  P.act(g, C); assert.equal(g.phase, 'next'); P.step(g); assert.equal(g.turn, 1); assert.equal(g.board.length, 3);
  g = rig([2000, 2000], 0);
  assert.deepEqual(g.seats.map(s => s.bet), [10, 20]); assert.equal(g.turn, 0);
  P.act(g, C); P.act(g, C); P.step(g); assert.equal(g.turn, 1, 'heads-up: big blind first after the flop');
});
test('minimum raise is the size of the last full raise', () => {
  const g = rig([2000, 2000, 2000], 0);
  assert.equal(P.legal(g).minTo, 40);
  P.act(g, R(100)); assert.equal(P.legal(g).minTo, 180);
  assert.throws(() => P.act(g, R(150)));
  assert.throws(() => P.act(g, R(5000)));
  assert.throws(() => P.act(g, R(NaN)));
});
test('a short all-in does not reopen raising; two that add up to a full raise do', () => {
  let g = rig([2000, 2000, 130], 0); // button raises, SB calls, BB all in for 130
  P.act(g, R(100)); P.act(g, C); P.act(g, R(130));
  assert.equal(g.turn, 0); assert.equal(P.legal(g).canRaise, false); assert.equal(P.legal(g).toCall, 30);
  g = rig([2000, 150, 200], 2); // blinds 0,1; button 2
  P.act(g, C); P.act(g, C); P.act(g, C); P.step(g); // everyone in for 20; stacks 1980, 130, 180
  P.act(g, R(100)); P.act(g, R(130)); P.act(g, R(180));
  assert.equal(g.turn, 0);
  assert.equal(P.legal(g).canRaise, false, 'nobody left to bet against');
  g = rig([2000, 150, 200, 2000], 3);
  P.act(g, C); P.act(g, C); P.act(g, C); P.act(g, C); P.step(g);
  P.act(g, R(100)); P.act(g, R(130)); P.act(g, R(180)); P.act(g, C);
  assert.equal(g.turn, 0); assert.equal(P.legal(g).canRaise, false, '80 more is less than a full raise of 100');
  g = rig([2000, 170, 230, 2000], 3);
  P.act(g, C); P.act(g, C); P.act(g, C); P.act(g, C); P.step(g);
  P.act(g, R(100)); P.act(g, R(150)); P.act(g, R(210)); P.act(g, C);
  assert.equal(P.legal(g).canRaise, true, '110 more is at least a full raise');
});
test('main pot, side pot and returned chips', () => {
  const g = rig([100, 300, 1000], 0, ['As Ad', 'Ks Kd', 'Qs Qd'], '2c 7h 9d Jc 3h');
  P.act(g, R(100)); P.act(g, R(300)); assert.equal(P.legal(g).canRaise, false); P.act(g, C); run(g);
  assert.deepEqual(g.seats.map(s => s.stack), [300, 400, 700]);
  assert.deepEqual(g.result.pots.map(p => p.amount), [300, 400]);
  assert.equal(g.result.shown.length, 3);
});
test('split pot gives the odd chip to the first seat left of the button', () => {
  const g = rig([2000, 2000, 2000], 0, ['2s 3d', 'As Kd', 'Ad Kc'], 'Qc Jh Td 4c 4h');
  P.act(g, R(65)); P.act(g, C); P.act(g, C); P.step(g);
  P.act(g, C); P.act(g, C); P.act(g, F); while (g.phase !== 'done') g.phase === 'next' ? P.step(g) : P.act(g, C);
  assert.deepEqual(g.seats.map(s => s.stack), [1935, 2033, 2032]);
});
test('big blind already covering a short all-in does not have to act', () => {
  const g = rig([5, 2000], 0); assert.equal(g.phase, 'next'); assert.equal(P.potOf(g), 10); assert(P.isRunout(g)); run(g);
  assert.equal(g.seats[0].stack + g.seats[1].stack, 2005);
});
test('everyone folds: big blind wins without showing', () => {
  const g = rig([2000, 2000, 2000], 0); P.act(g, F); P.act(g, F); run(g);
  assert.deepEqual(g.seats.map(s => s.stack), [2000, 1990, 2010]); assert.equal(g.result.showdown, false); assert.deepEqual(g.result.shown, []);
});

test('60,000 random hands: chips are conserved and only legal states occur', () => {
  let g = null, total = 0;
  for (let h = 0; h < 60000; h++) {
    if (h % 200 === 0) { g = P.newTable(Array.from({ length: 2 + (h / 200) % 5 }, (_, i) => 'p' + i)); g.seats.forEach(s => { s.stack = 1 + Math.floor(Math.random() * 3000); }); }
    g.seats.forEach(s => { if (s.stack === 0) s.stack = 1 + Math.floor(Math.random() * 2000); });
    total = g.seats.reduce((a, s) => a + s.stack, 0);
    P.startHand(g); let k = 0;
    while (g.phase !== 'done') {
      assert(++k < 400, 'hand never ends');
      if (g.phase === 'next') { P.step(g); continue; }
      const L = P.legal(g), r = Math.random();
      assert(L.toCall >= 0 && g.seats[g.turn].stack > 0);
      P.act(g, r < 0.15 && !L.canCheck ? F : r < 0.4 && L.canRaise ? R(Math.random() < 0.3 ? L.maxTo : L.minTo + Math.floor(Math.random() * (L.maxTo - L.minTo + 1) * 0.3)) : C);
      assert.equal(g.seats.reduce((a, s) => a + s.stack + s.total, 0), total);
    }
    assert.equal(g.seats.reduce((a, s) => a + s.stack, 0), total);
    assert.equal(g.result.net.reduce((a, x) => a + x, 0), 0);
    if (g.result.showdown) assert.equal(g.board.length, 5);
  }
});

const seeded = s => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
test('computer players see no hidden cards: swapping them never changes a decision', () => {
  let checked = 0;
  for (let h = 0; h < 250; h++) {
    const g = P.newTable(['a', 'b', 'c', 'd']); P.startHand(g);
    while (g.phase !== 'done') {
      if (g.phase === 'next') { P.step(g); continue; }
      const st = B.styleFor('Dex', 'medium'), i = g.turn, v = P.viewFor(g, i);
      assert.equal(JSON.stringify(v).includes('deck'), false);
      const other = structuredClone(g), hidden = [...other.deck, ...other.seats.flatMap((s, j) => j === i ? [] : s.cards)].sort(() => Math.random() - 0.5);
      other.seats.forEach((s, j) => { if (j !== i) s.cards = [hidden.pop(), hidden.pop()]; }); other.deck = hidden;
      const a = B.decide(v, st, seeded(h), seeded(h + 1)), b = B.decide(P.viewFor(other, i), st, seeded(h), seeded(h + 1));
      assert.deepEqual(a, b); checked++;
      P.act(g, a.action);
    }
  }
  assert(checked > 1000);
});
test('win chance agrees with known values', () => {
  const v = (hole, board, k) => ({ seat: 0, hole: c(hole), board: board ? c(board) : [], log: [], players: Array.from({ length: k + 1 }, () => ({ folded: false })) });
  const near = (x, y) => assert(Math.abs(x - y) < 0.015, `${x} vs ${y}`);
  near(B.equity(v('As Ah', '', 1), 40000, Math.random), 0.852);
  near(B.equity(v('7s 2h', '', 1), 40000, Math.random), 0.346);
  near(B.equity(v('As Ks', '', 1), 40000, Math.random), 0.670);
  near(B.equity(v('As Ah', '', 5), 40000, Math.random), 0.492);
});
