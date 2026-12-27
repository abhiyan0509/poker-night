const test = require('node:test'), assert = require('node:assert');
for (const f of ['hands', 'engine', 'brain', 'review', 'lessons', 'spots']) require(`../src/${f}.js`);
const { Poker: P, Brain: B, Review: R } = globalThis;
const c = s => s ? s.split(' ').map(x => '23456789TJQKA'.indexOf(x[0]) * 4 + 'cdhs'.indexOf(x[1])) : [];
const C = { type: 'call' }, F = { type: 'fold' };

test('cost: clear blunders cost a lot, the coach\'s own pick costs nothing', () => {
  const at = (hole, setup) => { const g = P.newTable(['You', 'a', 'b', 'c']); g.button = 3; P.startHand(g); setup(g); g.seats[0].cards = c(hole); const v = P.viewFor(g, 0), d = B.coach(v); return { v, d, cost: a => R.cost(v, d, a) }; };
  // button 0: a and b post the blinds, c opens the betting
  let q = at('As Ah', g => P.act(g, F)); assert.equal(q.d.action.type, 'raise'); assert.equal(q.cost(q.d.action), 0);
  assert(q.cost(F) > 60, 'folding aces ' + q.cost(F)); assert(q.cost(C) > 0 && q.cost(C) < q.cost(F));
  q = at('7s 2h', g => P.act(g, F)); assert.equal(q.d.action.type, 'fold'); assert(q.cost(C) >= 5 && q.cost(C) < 20, 'calling 72 ' + q.cost(C)); assert(q.cost({ type: 'raise', to: 2000 }) > 500);
  // flop: facing a pot-size bet with nothing
  const flop = (hole, board, bet) => at(hole, g => { P.act(g, C); P.act(g, C); P.act(g, C); P.act(g, C); P.step(g); g.board = c(board); P.act(g, { type: 'raise', to: bet }); P.act(g, F); P.act(g, F); });
  q = flop('7s 2h', 'Kd Qd Jc', 80); assert.equal(q.d.action.type, 'fold'); assert(q.cost(C) > 30, 'calling air ' + q.cost(C)); assert.equal(q.cost(F), 0);
  q = flop('Kh Kc', 'Kd 7d 2c', 80); assert.equal(q.d.action.type, 'raise'); assert(q.cost(F) > 100, 'folding a set ' + q.cost(F));
  assert.deepEqual([5, 20, 100, 300].map(x => R.grade(x, 20)), [0, 1, 2, 3]);
});
test('coach against itself is never charged more than rounding, over real hands', () => {
  let n = 0, charged = 0;
  for (let h = 0; h < 150; h++) { const g = P.newTable(['You', 'a', 'b', 'c', 'd']); P.startHand(g); while (g.phase !== 'done') { if (g.phase === 'next') { P.step(g); continue; } const v = P.viewFor(g, g.turn), d = B.decide(v, { ...B.COACH, trials: 200 }, () => 0.5); for (const a of [F, C, d.action]) { const x = R.cost(v, d, a); assert(Number.isInteger(x) && x >= 0); } n++; charged += R.cost(v, d, d.action); P.act(g, d.action); } }
  assert(n > 500); assert.equal(charged, 0);
});
test('habits are found from choices and ranked by cost', () => {
  const list = [...Array(10).fill([0, 'fold', 'call', 1, 0.5]), ...Array(10).fill([1, 'fold', 'call', 1, 3]), ...Array(20).fill([1, 'raise', 'raise', 0, 0])];
  assert.deepEqual(R.habits(list).map(h => h.id), ['sticky', 'loose']); assert.deepEqual(R.habits([]), []);
});
test('reads reflect how each style really plays', () => {
  const names = ['You', 'Otto', 'Rosa', 'Dex', 'Maya'], g = P.newTable(names), r = names.map(R.newRead);
  for (let h = 0; h < 400; h++) { g.seats.forEach(s => { s.stack = 2000; }); P.startHand(g); while (g.phase !== 'done') g.phase === 'next' ? P.step(g) : P.act(g, B.decide(P.viewFor(g, g.turn), { ...B.styleFor(g.turn ? names[g.turn] : 'Priya', 'medium'), trials: 60 }).action); r.forEach((x, i) => R.watch(x, g, i)); }
  assert(r[1].played < r[2].played && r[1].played < r[3].played, 'Otto plays least'); assert(r[3].push / (r[3].push + r[3].call) > r[2].push / (r[2].push + r[2].call), 'Dex pushes more than Rosa');
  r.forEach(x => { assert(x.raised <= x.played && x.gave <= x.faced && x.riverWon <= x.river); assert(R.advise(x).length > 20); });
});
test('200 tournaments: chips are conserved, blinds rise, everyone gets one place', () => {
  const places = Array(7).fill(0); let longest = 0;
  for (let t = 0; t < 200; t++) {
    const size = 2 + t % 5, g = P.newTable(['You', 'Maya', 'Otto', 'Rosa', 'Dex', 'Walt'].slice(0, size), { buyIn: 1500 }); g.tour = { size }; g.seats.forEach((s, i) => { s.pos = i; });
    let place = 0, lastBB = null, before = 0;
    while (!place) {
      P.startHand(g); longest = Math.max(longest, g.handNo); assert(g.handNo < 400);
      assert.deepEqual([g.sb, g.bb], R.LEVELS[R.levelAt(g.handNo)]);
      const bb = g.seats[g.log.find(e => e.t === 'bb').seat].name; if (g.seats.length > 1 && before !== g.seats.length && g.seats.length === 2) assert.notEqual(bb, lastBB, 'big blind twice in a row'); lastBB = bb; before = g.seats.length;
      while (g.phase !== 'done') { if (g.phase === 'next') { P.step(g); continue; } const L = P.legal(g), r = Math.random(); P.act(g, r < 0.2 && !L.canCheck ? F : r < 0.45 && L.canRaise ? { type: 'raise', to: Math.random() < 0.3 ? L.maxTo : L.minTo } : C); }
      assert.equal(g.seats.reduce((a, s) => a + s.stack, 0), size * 1500); place = R.settle(g); assert(place <= size);
    }
    places[place]++;
  }
  assert(places[1] > 20); assert(longest > 8);
});
test('practice questions are answerable and right', () => {
  for (const w of ['pre', 'post', '']) for (let i = 0; i < 8; i++) { const q = R.moveQuestion(w); if (w) assert.equal(q.v.street > 0, w === 'post'); assert(q.opts.some(o => o.type === q.d.action.type)); assert.equal(q.costs[q.opts.findIndex(o => o.type === q.d.action.type)], 0); assert(Math.max(...q.costs) >= q.v.bb); q.opts.forEach(o => { if (o.type === 'raise') assert(o.to >= q.v.minTo && o.to <= q.v.maxTo); }); }
  for (let i = 0; i < 400; i++) { const q = R.oddsQuestion(); assert.equal(new Set(q.options).size, 4); assert(q.options.includes(q.answer)); if (q.kind === 'price') assert(Math.abs(q.bet / (q.pot + q.bet) * 100 - q.answer) < 0.7); else { const all = [...Array(52).keys()].filter(x => ![...q.hole, ...q.board].includes(x)); assert.equal(all.length, q.left); const n = all.filter(x => { const k = P.category(P.evaluate(q.hole, [...q.board, x])); return [4, 5, 8].includes(k) && k > P.category(P.evaluate([...q.board, x])); }).length; assert.equal(Math.round(n / q.left * 100), q.answer); } }
  for (let i = 0; i < 100; i++) { const q = R.winnerQuestion(); assert.equal(q.answer, Math.sign(P.evaluate(q.a, q.board) - P.evaluate(q.b, q.board)) === 1 ? 0 : q.x === q.y ? 2 : 1); }
});
test('saved data: first-version saves are kept, damaged files are refused or repaired', () => {
  const g = P.newTable(['You', 'Maya', 'Rosa']); P.startHand(g);
  const old = { v: 1, g, mine: [{ street: 0, did: 'call', best: 'fold', same: false, why: 'x', what: 'Fold' }], opts: { rivals: 2, level: 'hard', chips: 4000, coach: 'ask', speed: 'fast', auto: true, sound: false, four: true, felt: 'navy' }, stats: { hands: 12, won: 3, net: -240, best: 300, vpip: 5, showdowns: 2, sdWon: 1, asked: 20, agreed: 11, pairs: 1, suited: 3, off: 8, line: [0, 5, -240], every: 1 }, past: [{ no: 12, net: -40, hole: [1, 2], board: [3, 4, 5], text: ['a'], all: [{ name: 'You', cards: [1, 2], folded: false }], end: 'b' }] };
  const s = R.readBackup(JSON.stringify(old)); assert.deepEqual(s.g, JSON.parse(JSON.stringify(g))); for (const k in old.opts) assert.equal(s.opts[k], old.opts[k]); for (const k in old.stats) assert.deepEqual(s.stats[k], old.stats[k]); assert.equal(s.past.length, 1); assert.equal(s.mine.length, 1); assert.equal(s.opts.mode, 'cash');
  assert.deepEqual(R.readBackup(JSON.stringify({ app: 'poker-night', data: s })), s, 'round trip');
  for (const bad of ['', 'x', '[]', '{}', 'null', '{"v":2}', '{"app":"poker-night"}']) assert.equal(R.readBackup(bad), null);
  for (const k of Object.keys(g)) for (const x of [null, 'x', -1, [], {}]) R.clean({ ...old, g: { ...g, [k]: x } });
  assert.equal(R.clean({ ...old, g: { ...g, seats: [{ ...g.seats[0], name: '<img>' }, g.seats[1]] } }).g, null);
});

test('a finished hand can be rebuilt exactly, at every choice', () => {
  for (let h = 0; h < 200; h++) {
    const g = P.newTable(['You', 'Maya', 'Rosa', 'Dex'].slice(0, 2 + h % 3)); R.begin(g, 'medium'); const seen = [];
    while (g.phase !== 'done') { if (g.phase === 'next') { P.step(g); continue; } if (g.turn === 0) seen.push(JSON.stringify(P.viewFor(g, 0))); const L = P.legal(g), r = Math.random(), a = r < 0.15 && !L.canCheck ? F : r < 0.4 && L.canRaise ? { type: 'raise', to: L.minTo } : C; R.note(g, a); P.act(g, a); }
    seen.forEach((v, k) => assert.equal(JSON.stringify(P.viewFor(R.rebuild(g.rec, k), 0)), v)); const z = R.rebuild(g.rec); assert.deepEqual(z.result, g.result);
    const move = { street: 0, did: 'call', best: 'call' }, past = [{ hole: g.seats[0].cards, board: g.board, moves: seen.map(() => move), rec: g.rec }];
    assert.deepEqual(R.clean({ past }).past[0].rec, g.rec); assert.equal(R.clean({ past: [{ ...past[0], rec: { ...g.rec, deck: [1] } }] }).past[0].rec, undefined); assert.equal(R.clean({ past: [{ ...past[0], moves: [...past[0].moves, move] }] }).past[0].rec, undefined);
  }
});
test('lessons: questions match their lesson and the coach, examples are true', () => {
  const { LIST, cards, FOR } = Lessons, by = id => LIST.find(l => l.id === id); assert.equal(new Set(LIST.map(l => l.id)).size, LIST.length); Object.values(FOR).forEach(id => assert(by(id)));
  for (const l of LIST) { l.pages.forEach(p => (p.rows || []).forEach(([, c, lit]) => { const x = cards(c); assert(x.every(n => n >= 0 && n < 52) && new Set(x).size === x.length); if (lit) cards(lit).forEach(n => assert(x.includes(n))); }));
    for (let i = 0; i < 15; i++) { const qs = l.ask(); assert.equal(qs.length, l.id === 'final' ? 10 : 5); for (const q of qs) { if (q.kind === 'pick') { assert.equal(new Set(q.opts).size, q.opts.length); assert(q.opts[q.right] !== undefined); } if (q.kind === 'move') { assert(q.opts.some(o => o.type === q.d.action.type)); const all = [...q.g.deck, ...q.g.board, ...q.g.seats.flatMap(s => s.cards)]; assert.equal(new Set(all).size, all.length); } } } }
  const pct = s => B.handPct(cards(s)), rows = (id, k) => by(id).pages[k].rows.map(r => pct(r[1]));
  rows('starts', 1).forEach(p => assert(p < 0.17)); rows('starts', 2).forEach(p => assert(p > 0.46)); let [a, b] = rows('seat', 1); assert(a > 0.17 && b < 0.17); rows('seat', 2).forEach(p => assert(p < 0.46 && p > 0.17)); const r = rows('raised', 1); assert(r[0] < 0.06 && r[1] > 0.06 && r[1] < 0.17 && r[2] > 0.17);
});

test('daily challenge: same hands for everyone, streaks count days in a row', () => {
  const seen = new Set();
  for (let d = 1; d < 29; d++) for (let k = 0; k < 5; k++) { const day = `2027-02-${String(d).padStart(2, '0')}`, g = R.dailyHand(day, k); assert.deepEqual(g, R.dailyHand(day, k)); assert(B.handPct(g.seats[0].cards) <= 0.32); assert.equal(new Set(g.rec.deck).size, 52); seen.add(g.rec.deck.join()); assert.deepEqual(R.clean({ daily: { day, pts: [], g: JSON.parse(JSON.stringify(g)), mine: [] } }).daily.g, JSON.parse(JSON.stringify(g))); }
  assert.equal(seen.size, 140); const S = R.clean({}).daily, day = x => { S.day = x; S.pts = []; for (let i = 0; i < 5; i++) assert.equal(R.dailyScore(S, [{ grade: 1, cost: 40 }]), i === 4); };
  day('2027-02-28'); day('2027-03-01'); assert.equal(S.streak, 2); assert.equal(S.best, 80); assert.equal(R.streakNow(S, '2027-03-02'), 2); assert.equal(R.streakNow(S, '2027-03-03'), 0); day('2027-03-05'); assert.equal(S.streak, 1); assert.equal(S.top, 2);
});
test('rating rises when choices cost less, and opponents lean against habits', () => {
  const at = c => { const s = R.newSkill(); for (let i = 0; i < 200; i++) R.rate(s, c); return R.rating(s); }; assert(at(0) > at(0.1) && at(0.1) > at(0.5) && at(0.5) > at(3)); assert.equal(R.rating(R.newSkill()), null);
  const g = P.newTable(['You', 'Maya']); P.startHand(g); const v = P.viewFor(g, 1), st = B.styleFor('Maya', 'medium'), me = { ...R.newRead(), hands: 80, played: 24, raised: 10, push: 20, call: 20, faced: 40 };
  assert(R.adapt(st, { ...me, gave: 32 }, v).bluff > st.bluff); assert(R.adapt(st, { ...me, gave: 6 }, v).bluff < st.bluff); assert.deepEqual(R.adapt(st, R.newRead(), v), st); assert.equal(R.noticed(R.newRead()), null); assert(R.noticed({ ...me, gave: 32 }).length);
});
test('famous situations: legal, right cards, prices in the text are true', () => {
  for (const s of Spots.LIST) { const n = Spots.size(s); assert(n >= 1); assert.equal(Spots.at(s, n), null);
    for (let k = 0; k < n; k++) { const q = Spots.at(s, k), h = s.holes.map(Spots.cards), b = Spots.cards(s.board); assert.deepEqual([...q.v.hole].sort(), [...h[0]].sort()); assert.deepEqual(q.v.board, b.slice(0, q.v.board.length)); q.g.seats.forEach((x, i) => assert.deepEqual([...x.cards].sort(), [...h[i]].sort()));
      q.opts.forEach(a => { if (a.type === 'raise') assert(a.to <= q.v.maxTo && (a.to >= q.v.minTo || a.to === q.v.maxTo), s.id + ' ' + a.to); if (a.type === 'fold') assert(!q.v.canCheck); }); assert(q.opts[q.right] && q.why && q.say);
      const need = /needs?(?: to win(?: only)?)? (\d+)%/.exec(q.why); if (need && q.v.toCall) assert(Math.abs(q.v.toCall / (q.v.pot + q.v.toCall) * 100 - need[1]) < 1, s.id); } }
});
