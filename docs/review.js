/* Judging the player's choices, spotting habits, reading opponents, practice questions,
   tournament rules and checking saved data. No screen code. */
(function (root) {
  'use strict';
  const { Poker: P, Brain: B } = root;

  // ---------- What did a choice cost? ----------
  // Estimated chips an action is worth from here on, compared with folding (0).
  function worth(v, d, a) {
    const c = v.toCall, pot = v.pot, me = v.players[v.seat], foes = v.players.filter((o, i) => i !== v.seat && !o.folded);
    const draws = d.draw && v.street < 3 && me.stack > c * 4 ? 0.05 : 0; // as in the coach: a hit draw wins more later
    if (a.type === 'fold') return 0;
    if (a.type === 'call') return c ? (d.eq + draws) * (pot + c) - c : d.eq * pot;
    const top = Math.max(...foes.map(o => o.bet + o.stack)), r = Math.max(c, Math.min(a.to, top) - me.bet), extra = r - c;
    const folds = 0.8 * extra / (pot + r); // how often one player gives up against this size
    const called = Math.max(0, d.eq - folds / (1 - folds) * 0.5 * (1 - d.eq)); // those who stay hold better cards
    const all = Math.pow(folds, foes.length);
    return all * pot + (1 - all) * (called * (pot + r + extra) - r);
  }
  // Before the flop the yardstick is the starting-hand range for the seat.
  function preflopCost(v, d, a) {
    const best = d.action, over = Math.max(0, (d.need - d.pct) / d.need), good = v.pot * (0.4 * over + 4 * Math.pow(over, 20));
    if (a.type === 'fold') return v.canCheck ? v.pot * 0.2 : good;
    if (a.type === 'call') {
      if (best.type === 'raise') return good * 0.35;
      return best.type === 'fold' ? v.toCall * Math.max(0, d.pct - d.need) / (1 - d.need) : 0;
    }
    const usual = best.type === 'raise' ? best.to : Math.max(v.minTo, v.curBet * 3), need = d.need * Math.min(1, Math.pow(usual / a.to, 0.6));
    if (best.type === 'raise' && a.to <= usual * 2) return 0;
    return a.to * 0.5 * Math.max(0, d.pct - need) / (1 - need);
  }
  function cost(v, d, a) {
    const x = d.eq == null ? preflopCost(v, d, a) : worth(v, d, d.action) - worth(v, d, a);
    return Math.max(0, Math.round(x));
  }
  // 0 fine, 1 small mistake, 2 mistake, 3 big mistake
  const grade = (chips, bb) => chips < bb * 0.5 ? 0 : chips < bb * 3 ? 1 : chips < bb * 10 ? 2 : 3;

  // ---------- Habits ----------
  // One entry per choice: [after the flop?, coach's pick, your pick, facing a bet?, cost in big blinds]
  const HABITS = [
    { id: 'loose', name: 'Playing too many starting hands', tip: 'Fold more before the flop, above all when many players act after you.', drill: 'pre', could: e => !e[0] && e[1] === 'fold', did: e => e[2] !== 'fold' },
    { id: 'tight', name: 'Folding good starting hands', tip: 'These cards are strong enough to play from that seat. Check the Starting hands chart in Learn.', drill: 'pre', could: e => !e[0] && e[1] !== 'fold' && e[3], did: e => e[2] === 'fold' },
    { id: 'limp', name: 'Calling when a raise is better', tip: 'With a good starting hand, raise. You often win at once, and weaker hands pay more.', drill: 'pre', could: e => !e[0] && e[1] === 'raise', did: e => e[2] === 'call' },
    { id: 'sticky', name: 'Calling too often after the flop', tip: 'Compare your chance to win with the price. If the gold bar is short of the white line, fold.', drill: 'post', could: e => e[0] && e[1] === 'fold', did: e => e[2] !== 'fold' },
    { id: 'scared', name: 'Folding too often after the flop', tip: 'You do not need to be the favourite to call. You only need to win more often than the price asks.', drill: 'post', could: e => e[0] && e[1] !== 'fold' && e[3], did: e => e[2] === 'fold' },
    { id: 'missed', name: 'Missing bets with strong hands', tip: 'When you are probably ahead, bet. Checking gives everyone the next card for free.', drill: 'post', could: e => e[0] && e[1] === 'raise', did: e => e[2] === 'call' },
    { id: 'pushy', name: 'Betting without enough behind it', tip: 'Bet mostly with hands that worse hands will call, or with a draw that can still improve.', drill: 'post', could: e => e[0] && e[1] === 'call', did: e => e[2] === 'raise' }
  ];
  function habits(list) {
    return HABITS.map(h => {
      const could = list.filter(h.could), did = could.filter(h.did);
      return { ...h, n: could.length, k: did.length, bb: did.reduce((a, e) => a + e[4], 0) };
    }).filter(h => h.n >= 5 && h.k >= 2 && h.k / h.n >= 0.2 && h.bb >= 1).sort((a, b) => b.bb - a.bb);
  }

  // ---------- Reading opponents (public actions only) ----------
  const newRead = () => ({ hands: 0, played: 0, raised: 0, push: 0, call: 0, faced: 0, gave: 0, river: 0, riverWon: 0 });
  function watch(r, g, i) {
    r.hands++;
    const pre = g.log.filter(e => e.seat === i && e.street === 0);
    if (pre.some(e => e.t === 'call' || e.t === 'raise')) r.played++;
    if (pre.some(e => e.t === 'raise')) r.raised++;
    let bet = 0, street = 0;
    for (const e of g.log) {
      if (e.street !== street) { street = e.street; bet = 0; }
      if (e.seat === i && street > 0 && ['bet', 'raise', 'call', 'fold'].includes(e.t)) {
        if (bet) { r.faced++; if (e.t === 'fold') r.gave++; }
        if (e.t === 'call') r.call++; else if (e.t !== 'fold') r.push++;
      }
      if (e.t === 'bet' || e.t === 'raise') bet = 1;
    }
    if (g.result.showdown && g.street === 3 && g.lastAgg === i && g.result.shown.includes(i)) { r.river++; if (g.result.won[i]) r.riverWon++; }
  }
  function advise(r) {
    if (r.hands < 15) return `Keep watching. After ${15 - r.hands} more hand${r.hands === 14 ? '' : 's'} there is enough to go on.`;
    const p = r.played / r.hands, up = r.played ? r.raised / r.played : 0, push = r.push + r.call > 5 ? r.push / (r.push + r.call) : 0.5;
    const first = p > 0.36 ? 'Plays many hands, so often holds weak cards.' : p < 0.2 ? 'Waits for good cards, so respect their bets.' : 'Picks hands sensibly.';
    const second = push > 0.62 ? 'Bets far more than they call, so some of those bets are bluffs. Call more often with a decent pair.' : push < 0.4 ? 'Mostly calls. Do not bluff them, but bet your good hands.' : up < 0.35 ? 'Rarely raises before the flop, so a raise means real strength.' : 'Mixes bets and calls, so go by the price.';
    const third = r.faced >= 8 && r.gave / r.faced > 0.55 ? ' Folds to most bets after the flop, so a bluff often works.' : '';
    return `${first} ${second}${third}`;
  }

  // ---------- Opponents that adapt ----------
  // They watch the same public actions you can watch, and lean against your habits. The effect grows over about 60 hands.
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sureness = r => clamp((r.hands - 10) / 50, 0, 1);
  const habitOf = r => ({ gives: r.faced >= 8 ? r.gave / r.faced : 0.45, plays: r.hands ? r.played / r.hands : 0.28, pushes: r.push + r.call >= 8 ? r.push / (r.push + r.call) : 0.5 });
  function adapt(st, r, v) {
    const w = sureness(r); if (!w || v.players[0].folded) return st;
    const h = habitOf(r), alone = v.players.filter((o, i) => i !== v.seat && !o.folded).length === 1;
    v.known = { seat: 0, wide: Math.pow(clamp(h.plays / 0.28, 0.6, 1.6), w) };
    return { ...st, bluff: alone ? clamp(st.bluff + w * clamp((h.gives - 0.45) * 2.5, -0.5, 1), 0, 1.5) : st.bluff, aggr: Math.min(1, st.aggr + w * clamp((0.35 - h.gives) * 0.8, 0, 0.2)), sticky: st.sticky + w * clamp((h.pushes - 0.5) * 0.2, -0.05, 0.07) };
  }
  function learn(r, g) { watch(r, g, 0); if (r.hands >= 120) for (const k in r) r[k] = Math.round(r[k] / 2); } // recent hands count most
  function noticed(r) {
    if (r.hands < 20) return null;
    const h = habitOf(r), out = [];
    if (h.gives > 0.55) out.push('You often fold to a bet after the flop, so they bluff you more. Call more when the price is right.');
    if (h.gives < 0.33) out.push('You rarely fold after the flop, so they bluff less and bet their good hands more. Fold more when the price is wrong.');
    if (h.plays > 0.4) out.push('You play many hands, so they give your bets less respect.');
    if (h.plays < 0.17) out.push('You play few hands, so they are careful when you bet. That makes your bluffs work better.');
    if (h.pushes > 0.68) out.push('You bet and raise a lot, so they call you more often.');
    if (h.pushes < 0.35) out.push('You mostly call, so when you do bet they believe you.');
    return out;
  }

  // ---------- Skill rating ----------
  // From the average cost of choices made without the coach's help. 1000 is how the Easygoing players choose.
  const newSkill = () => ({ n: 0, last: [], line: [] });
  function rating(s) { // the first 40 choices are blended with an average start, so it does not jump about
    if (s.n < 30) return null;
    const per100 = (s.last.reduce((a, x) => a + x, 0) + 40 * 0.3) / (s.last.length + 40) * 100;
    return Math.round(2000 / (1 + per100 / 16) / 10) * 10;
  }
  function rate(s, bb) { s.n++; s.last.push(Math.round(Math.min(5, bb) * 10) / 10); if (s.last.length > 300) s.last.shift(); if (s.n >= 30 && s.n % 10 === 0) { s.line.push(rating(s)); if (s.line.length > 200) s.line.shift(); } }
  const RANKS = [[0, 'Beginner'], [600, 'Learner'], [900, 'Improving'], [1100, 'Solid'], [1300, 'Strong'], [1500, 'Expert']];
  const rankOf = x => RANKS.filter(r => x >= r[0]).pop()[1];

  // ---------- Daily challenge ----------
  // The date decides everything: seats, cards and how the computer players lean. Everyone gets the same five hands.
  const DAY_HANDS = 5;
  function dice(text) { // a repeatable random source from a piece of text
    let h = 1779033703; for (const c of text) { h = Math.imul(h ^ c.charCodeAt(0), 3432918353); h = h << 13 | h >>> 19; }
    return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dayBefore = k => { const [y, m, d] = k.split('-').map(Number); return dayKey(new Date(y, m - 1, d - 1, 12)); };
  function dailyHand(day, k) {
    const r = dice(`${day}|${k}`), int = n => Math.floor(r() * n), names = B.PEOPLE.map(p => p.name);
    for (let i = names.length - 1; i > 0; i--) { const j = int(i + 1); [names[i], names[j]] = [names[j], names[i]]; }
    const g = P.newTable(['You', ...names.slice(0, 2 + int(4))], {}, int), n = g.seats.length, at = (n - 1 - (g.button + 1) % n) % n; // your place in the deal, after the button moves
    let deck; do deck = P.shuffledDeck(int); while (B.handPct([deck[51 - at], deck[51 - at - n]]) > 0.32); // only hands worth thinking about
    return begin(g, 'medium', deck);
  }
  const dailyPoints = moves => Math.max(0, 20 - Math.round(moves.reduce((a, m) => a + (m.grade ? m.cost : 0), 0) / 20 * 2)); // two points for each big blind lost to mistakes
  const newDaily = () => ({ day: '', pts: [], g: null, mine: [], last: '', streak: 0, top: 0, days: 0, best: 0 });
  const streakNow = (d, today) => d.last === today || d.last === dayBefore(today) ? d.streak : 0;
  function dailyScore(d, moves) { // after each hand; true when the day is finished
    d.pts.push(dailyPoints(moves)); if (d.pts.length < DAY_HANDS) return false;
    d.streak = d.last === dayBefore(d.day) ? d.streak + 1 : 1; d.last = d.day; d.top = Math.max(d.top, d.streak); d.days++; d.best = Math.max(d.best, d.pts.reduce((a, x) => a + x, 0)); return true;
  }

  // ---------- Tournament ----------
  const LEVELS = [[10, 20], [15, 30], [25, 50], [50, 100], [75, 150], [100, 200], [150, 300], [200, 400], [300, 600], [400, 800], [600, 1200], [1000, 2000], [2000, 4000]];
  const HANDS = 8;
  const levelAt = hand => Math.min(LEVELS.length - 1, Math.floor((hand - 1) / HANDS));
  // Between hands: raise the blinds, take out players with no chips, keep the button and blinds moving fairly.
  // Returns the player's finishing place if the tournament is over for them, otherwise 0.
  function settle(g) {
    const n = g.seats.length, bbSeat = g.log.find(e => e.t === 'bb').seat;
    const alive = g.seats.map((s, i) => i).filter(i => g.seats[i].stack > 0);
    if (g.seats[0].stack === 0) // several out in one hand: the one who started it with more chips places higher
      return alive.length + 1 + g.seats.filter((s, i) => i && s.stack === 0 && s.start > g.seats[0].start).length;
    if (alive.length === 1) return 1;
    let next = (g.button + 1) % n; while (g.seats[next].stack === 0) next = (next + 1) % n;
    if (alive.length === 2 && n > 2 && g.seats[bbSeat].stack > 0) next = bbSeat; // nobody pays the big blind twice in a row
    const who = g.seats[next], prev = alive.length;
    g.seats = g.seats.filter(s => s.stack > 0);
    g.button = (g.seats.indexOf(who) - 1 + prev) % prev;
    [g.sb, g.bb] = LEVELS[levelAt(g.handNo + 1)];
    return 0;
  }

  // ---------- Practice ----------
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const mix = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // Plays real hands with computer players until the learner's seat has a decision worth asking about.
  function moveQuestion(where) {
    const styles = ['Maya', 'Rosa', 'Dex', 'Priya', 'Walt', 'June'];
    let spare = null;
    const wantPost = where === 'post' || (where !== 'pre' && Math.random() < 0.6), want = pick(['fold', 'call', 'raise']);
    for (let t = 0; t < 400; t++) {
      const names = mix(styles).slice(0, pick([2, 3, 4, 5])), g = P.newTable(['You', ...names]);
      P.startHand(g);
      while (g.phase !== 'done') {
        if (g.phase === 'next') { P.step(g); continue; }
        const v = P.viewFor(g, g.turn);
        if (g.turn !== 0) { P.act(g, B.decide(v, { ...B.styleFor(g.seats[g.turn].name, 'medium'), trials: 120 }).action); continue; }
        const quick = B.decide(v, { ...B.COACH, trials: 200 }, () => 0.5);
        if (wantPost === v.street > 0 && (quick.action.type === want || Math.random() < 0.08)) {
          const d = B.coach(v), opts = [v.canCheck ? null : { type: 'fold' }, { type: 'call' }, v.canRaise ? (d.action.type === 'raise' ? d.action : { type: 'raise', to: Math.max(v.minTo, Math.min(v.maxTo, Math.round((v.curBet * (v.street ? 1 : 2) + (v.pot + v.toCall) * 0.6) / 5) * 5)) }) : null].filter(Boolean);
          const costs = opts.map(a => a.type === d.action.type ? 0 : cost(v, d, a)), q = { kind: 'move', v, d, opts, costs, g };
          if (Math.max(...costs) >= v.bb && opts.length > 1) { if (d.action.type === want || t > 200) return q; spare = q; }
        }
        P.act(g, quick.action);
      }
    }
    return spare || moveQuestion('');
  }
  function oddsQuestion() {
    if (Math.random() < 0.5) {
      const pot = pick([40, 60, 80, 120, 160, 200, 240, 300]), [f, ans] = pick([[1 / 4, 17], [1 / 2, 25], [3 / 4, 30], [1, 33], [2, 40]]), bet = pot * f, all = [10, 17, 25, 33, 40, 50];
      const options = mix([ans, ...mix(all.filter(x => Math.abs(x - ans) >= 5)).slice(0, 3)]).sort((a, b) => a - b);
      return { kind: 'price', pot: pot + bet, bet, answer: ans, options };
    }
    for (;;) {
      const d = P.shuffledDeck(), hole = d.slice(0, 2), board = d.slice(2, pick([5, 6]));
      if (P.category(P.evaluate(hole, board)) > 1) continue;
      const big = B.outs({ hole, board }).filter(o => o.cat === 4 || o.cat === 5 || o.cat === 8), cards = big.flatMap(o => o.cards), n = cards.length;
      if (n < 4) continue;
      const left = 50 - board.length, pc = x => Math.round(x / left * 100), ans = pc(n);
      const options = mix([ans, ...mix([4, 8, 12, 15, 20, 25].map(pc).filter(x => Math.abs(x - ans) >= 5)).slice(0, 3)]).sort((a, b) => a - b);
      return { kind: 'outs', hole, board, cards, left, cats: big.map(o => o.cat), answer: ans, options };
    }
  }
  function winnerQuestion() {
    const close = Math.random() < 0.6;
    for (;;) {
      const d = P.shuffledDeck(), a = d.slice(0, 2), b = d.slice(2, 4), board = d.slice(4, 9), x = P.evaluate(a, board), y = P.evaluate(b, board);
      if (close !== (P.category(x) === P.category(y)) || (x === y && Math.random() < 0.7) || Math.max(x, y) < 1 << 20) continue;
      return { kind: 'winner', a, b, board, x, y, answer: x > y ? 0 : y > x ? 1 : 2 };
    }
  }

  // ---------- Replaying a hand ----------
  // A record holds how the hand started and every action, so the engine can rebuild any moment of it.
  function begin(g, level, deck = P.shuffledDeck()) {
    const rec = { names: g.seats.map(s => s.name), stacks: g.seats.map(s => s.stack), button: g.button, sb: g.sb, bb: g.bb, level, deck, acts: [] };
    P.startHand(g, undefined, deck); g.rec = rec; return g;
  }
  const note = (g, a) => { if (g.rec) g.rec.acts.push(a.type === 'raise' ? Math.floor(a.to) : a.type); };
  // Plays the record up to the player's choice number k (from 0), or as far as it goes.
  function rebuild(rec, k = Infinity) {
    const g = P.newTable(rec.names, { sb: rec.sb, bb: rec.bb }); g.button = rec.button; g.seats.forEach((s, i) => { s.stack = rec.stacks[i]; });
    P.startHand(g, undefined, rec.deck);
    for (let i = 0; g.phase !== 'done';) {
      if (g.phase === 'next') { P.step(g); continue; }
      if ((g.turn === 0 && k-- === 0) || i === rec.acts.length) break;
      const a = rec.acts[i++]; P.act(g, typeof a === 'number' ? { type: 'raise', to: a } : { type: a });
    }
    return g;
  }

  // ---------- Saved data ----------
  // Rebuilds saved data from known fields only, so an old, damaged or edited file cannot break the game.
  const num = (x, d = 0) => Number.isFinite(x) ? x : d, int = (x, d = 0) => Math.round(num(x, d)), txt = x => typeof x === 'string' ? x.slice(0, 600) : '';
  const card = c => Number.isInteger(c) && c >= 0 && c < 52, cards = a => Array.isArray(a) ? a.filter(card).slice(0, 7) : [], list = (a, n) => Array.isArray(a) ? a.slice(0, n) : [];
  const known = n => B.PEOPLE.some(p => p.name === n), TYPES = ['fold', 'call', 'raise'];
  const move = m => m && TYPES.includes(m.did) && TYPES.includes(m.best) ? { street: Math.max(0, Math.min(3, int(m.street))), did: m.did, best: m.best, same: !!m.same, why: txt(m.why), what: txt(m.what), mine: txt(m.mine), cost: Math.max(0, int(m.cost)), grade: Math.max(0, Math.min(3, int(m.grade))) } : null;
  function record(r, moves) { // a damaged record only loses the replay, never the hand
    try {
      const n = r.names.length, whole = x => Number.isInteger(x) && x > 0;
      if (n < 2 || n > 6 || !r.names.every((x, i) => i ? known(x) : x === 'You') || r.stacks.length !== n || !r.stacks.every(whole) || !whole(r.sb) || !whole(r.bb) || !(r.button >= 0 && r.button < n) || !B.LEVELS[r.level]) return null;
      if (r.deck.length !== 52 || !r.deck.every(card) || new Set(r.deck).size !== 52 || r.acts.length > 400 || !r.acts.every(a => whole(a) || a === 'call' || a === 'fold')) return null;
      const x = { names: [...r.names], stacks: [...r.stacks], button: r.button, sb: r.sb, bb: r.bb, level: r.level, deck: [...r.deck], acts: [...r.acts] }, g = rebuild(x);
      return moves == null || (g.phase === 'done' && g.log.filter(e => e.seat === 0 && ['fold', 'check', 'call', 'bet', 'raise'].includes(e.t)).length === moves) ? x : null;
    } catch { return null; }
  }
  function table(g) {
    try {
      if (!g || !['bet', 'next', 'done'].includes(g.phase) || !(g.handNo > 0) || !Array.isArray(g.seats) || g.seats.length < 2 || g.seats.length > 6 || !Array.isArray(g.log)) return null;
      const seen = [...g.deck, ...g.board, ...g.seats.flatMap(s => s.cards)];
      if (!seen.every(card) || new Set(seen).size !== seen.length || g.board.length > 5) return null;
      if (!g.seats.every((s, i) => (i ? known(s.name) : s.name === 'You') && s.cards.length === 2 && ['stack', 'bet', 'total', 'start', 'actedAt'].every(k => Number.isInteger(s[k]) && s[k] >= 0))) return null;
      if (![g.sb, g.bb, g.buyIn, g.button, g.street, g.curBet, g.minRaise].every(x => Number.isInteger(x) && x >= 0) || g.button >= g.seats.length) return null;
      if (g.phase === 'bet' && !g.seats[g.turn]) return null;
      if (!g.log.every(e => e && typeof e.t === 'string' && (e.amount === undefined || Number.isInteger(e.amount)) && (e.seat === undefined || g.seats[e.seat]) && (e.seats === undefined || (e.seats.length && e.seats.every(i => g.seats[i]))) && (e.cards === undefined || e.cards.every(card)))) return null;
      if (g.phase === 'done') { const r = g.result, ok = a => Array.isArray(a) && a.length === g.seats.length && a.every(Number.isInteger); if (!r || !ok(r.won) || !ok(r.net) || !Array.isArray(r.shown) || !r.pots.length || !r.pots.every(p => Number.isInteger(p.amount) && p.winners.length && p.winners.every(i => g.seats[i]))) return null; if (r.showdown && !r.pots.every(p => p.winners.every(i => Number.isInteger(r.scores[i])))) return null; }
      if (g.tour && !(Number.isInteger(g.tour.size) && g.tour.size >= g.seats.length && g.tour.size <= 6 && g.seats.every((s, i) => !i || (s.pos > 0 && s.pos < g.tour.size)))) return null;
      if (g.rec) { const r = record(g.rec); if (r) g.rec = r; else delete g.rec; }
      return g;
    } catch { return null; }
  }
  const freshStats = () => ({ hands: 0, won: 0, net: 0, best: 0, vpip: 0, showdowns: 0, sdWon: 0, asked: 0, agreed: 0, pairs: 0, suited: 0, off: 0, lost: 0, judged: 0, line: [0], every: 1 });
  const freshDrills = () => ({ move: { n: 0, right: 0, run: 0, top: 0, last: [] }, odds: { n: 0, right: 0, run: 0, top: 0, last: [] }, winner: { n: 0, right: 0, run: 0, top: 0, last: [] } });
  const OPTS = { rivals: [4, 1, 2, 3, 5], level: ['easy', 'medium', 'hard'], chips: [2000, 1000, 4000], coach: ['on', 'ask', 'off'], speed: ['normal', 'slow', 'fast'], auto: [false, true], sound: [true, false], four: [false, true], adapt: [true, false], felt: ['green', 'claret', 'navy'], mode: ['cash', 'tour'] };
  function clean(d) {
    d = d && typeof d === 'object' ? d : {};
    const o = d.opts || {}, s = d.stats || {}, S = { v: 1, opts: {}, stats: freshStats(), g: table(d.g) };
    for (const k in OPTS) S.opts[k] = OPTS[k].includes(o[k]) ? o[k] : OPTS[k][0];
    for (const k in S.stats) if (k !== 'line') S.stats[k] = int(s[k], S.stats[k]);
    S.stats.every = Math.max(1, S.stats.every);
    S.stats.line = list(s.line, 400).map(x => int(x)); if (!S.stats.line.length) S.stats.line = [0];
    S.mine = S.g ? list(d.mine, 60).map(move).filter(Boolean) : [];
    S.past = list(d.past, 40).filter(h => h && cards(h.hole).length === 2).map(h => { const moves = list(h.moves, 60).map(move).filter(Boolean), rec = record(h.rec, moves.length); return { net: int(h.net), tour: !!h.tour, ...(h.daily ? { daily: true } : {}), hole: cards(h.hole), board: cards(h.board).slice(0, 5), end: txt(h.end), text: list(h.text, 200).map(txt), all: list(h.all, 6).map(x => ({ name: txt(x && x.name), cards: cards(x && x.cards), folded: !!(x && x.folded) })), moves, ...(rec ? { rec } : {}) }; });
    S.choices = list(d.choices, 400).filter(e => Array.isArray(e) && TYPES.includes(e[1]) && TYPES.includes(e[2])).map(e => [e[0] ? 1 : 0, e[1], e[2], e[3] ? 1 : 0, Math.max(0, num(e[4]))]);
    S.reads = {}; for (const k in d.reads || {}) { const [n, l] = k.split('|'); if (known(n) && B.LEVELS[l] && d.reads[k]) { const r = newRead(); for (const f in r) r[f] = Math.max(0, int(d.reads[k][f])); S.reads[k] = r; } }
    S.drills = freshDrills(); for (const k in S.drills) { const x = (d.drills || {})[k] || {}, y = S.drills[k]; ['n', 'right', 'run', 'top'].forEach(f => { y[f] = Math.max(0, int(x[f])); }); y.last = list(x.last, 20).map(z => z ? 1 : 0); }
    const L = d.lessons || {}; S.lessons = { done: {}, at: Array.isArray(L.at) && typeof L.at[0] === 'string' ? [L.at[0].slice(0, 12), Math.max(0, int(L.at[1]))] : null };
    for (const k of Object.keys(L.done || {}).slice(0, 40)) if (/^[a-z]{2,12}$/.test(k)) S.lessons.done[k] = Math.max(0, int(L.done[k]));
    S.me = newRead(); for (const f in S.me) S.me[f] = Math.max(0, int((d.me || {})[f]));
    const K = d.skill || {}; S.skill = { n: Math.max(0, int(K.n)), last: list(K.last, 300).map(x => clamp(num(x), 0, 5)), line: list(K.line, 200).map(x => clamp(int(x), 0, 2000)) };
    const D = d.daily || {}, day = x => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x) ? x : ''; S.daily = newDaily();
    Object.assign(S.daily, { day: day(D.day), last: day(D.last), pts: list(D.pts, DAY_HANDS).map(x => clamp(int(x), 0, 20)), g: table(D.g) }); for (const f of ['streak', 'top', 'days', 'best']) S.daily[f] = Math.max(0, int(D[f]));
    S.daily.mine = S.daily.g ? list(D.mine, 60).map(move).filter(Boolean) : [];
    const t = d.tour || {}; S.tour = { played: Math.max(0, int(t.played)), places: [0, 0, 0, 0, 0, 0].map((_, i) => Math.max(0, int(list(t.places, 6)[i]))) };
    return S;
  }
  // A saved file or an old save: returns clean data, or null when it is not from this game.
  function readBackup(text) { try { const d = JSON.parse(text), x = d && d.app === 'poker-night' ? d.data : d; return x && x.v === 1 && x.stats && x.opts ? clean(x) : null; } catch { return null; } }

  root.Review = { adapt, learn, noticed, rate, rating, rankOf, newSkill, DAY_HANDS, dayKey, dayBefore, dice, dailyHand, dailyScore, streakNow, begin, note, rebuild, cost, grade, worth, HABITS, habits, newRead, watch, advise, LEVELS, HANDS, levelAt, settle, moveQuestion, oddsQuestion, winnerQuestion, clean, readBackup };
})(globalThis);
