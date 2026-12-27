/* No-Limit Texas Hold'em rules. No screen code and no computer-player code in here.
   A card is a number 0-51: rank = card >> 2 (0 = two ... 12 = ace), suit = card & 3. */
(function (root) {
  'use strict';

  // ---------- Fair shuffle ----------
  // Uses the device's cryptographic random source. Rejection sampling removes the
  // tiny bias that a plain "random % n" would have.
  const buf = new Uint32Array(1024);
  let at = buf.length;
  function randomInt(n) {
    const limit = Math.floor(4294967296 / n) * n;
    for (;;) {
      if (at === buf.length) { root.crypto.getRandomValues(buf); at = 0; }
      const x = buf[at++];
      if (x < limit) return x % n;
    }
  }
  function shuffledDeck(rnd = randomInt) {
    const d = Array.from({ length: 52 }, (_, i) => i);
    for (let i = 51; i > 0; i--) { const j = rnd(i + 1); [d[i], d[j]] = [d[j], d[i]]; }
    return d;
  }

  // ---------- Hand ranking ----------
  const CATS = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
  const cnt = new Uint8Array(13), sMask = new Uint16Array(4), sCnt = new Uint8Array(4);
  function straightHigh(m) {
    for (let h = 12; h >= 4; h--) if (((m >> (h - 4)) & 31) === 31) return h;
    return (m & 0x100f) === 0x100f ? 3 : -1;
  }
  function topBits(m, n) { // best n ranks of a mask packed 4 bits each
    let v = 0;
    for (let r = 12; r >= 0 && n > 0; r--) if (m & (1 << r)) { v = v * 16 + r; n--; }
    while (n-- > 0) v *= 16;
    return v;
  }
  const U = 1 << 20; // score = category * U + five packed ranks; a higher score wins
  function evaluate(a, b) { // best five of all the cards in a (and b)
    cnt.fill(0); sMask.fill(0); sCnt.fill(0);
    let all = 0;
    const na = a.length, nb = b ? b.length : 0;
    for (let i = 0; i < na + nb; i++) {
      const c = i < na ? a[i] : b[i - na], r = c >> 2, s = c & 3;
      cnt[r]++; sMask[s] |= 1 << r; sCnt[s]++; all |= 1 << r;
    }
    let fl = -1;
    for (let s = 0; s < 4; s++) if (sCnt[s] >= 5) fl = s;
    if (fl >= 0) { const h = straightHigh(sMask[fl]); if (h >= 0) return 8 * U + h * 65536; }
    let q = -1, t = -1, t2 = -1, p = -1, p2 = -1;
    for (let r = 12; r >= 0; r--) {
      const c = cnt[r];
      if (c === 4) { if (q < 0) q = r; }
      else if (c === 3) { if (t < 0) t = r; else if (t2 < 0) t2 = r; }
      else if (c === 2) { if (p < 0) p = r; else if (p2 < 0) p2 = r; }
    }
    if (q >= 0) return 7 * U + q * 65536 + topBits(all & ~(1 << q), 1) * 4096;
    if (t >= 0 && (t2 >= 0 || p >= 0)) return 6 * U + t * 65536 + Math.max(t2, p) * 4096;
    if (fl >= 0) return 5 * U + topBits(sMask[fl], 5);
    const st = straightHigh(all);
    if (st >= 0) return 4 * U + st * 65536;
    if (t >= 0) return 3 * U + t * 65536 + topBits(all & ~(1 << t), 2) * 256;
    if (p2 >= 0) return 2 * U + p * 65536 + p2 * 4096 + topBits(all & ~(1 << p) & ~(1 << p2), 1) * 256;
    if (p >= 0) return U + p * 65536 + topBits(all & ~(1 << p), 3) * 16;
    return topBits(all, 5);
  }
  const ONE = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];
  const many = r => ONE[r] + (r === 4 ? 'es' : 's');
  function describe(score) {
    const c = Math.floor(score / U), a = (score >> 16) & 15, b = (score >> 12) & 15;
    switch (c) {
      case 8: return a === 12 ? 'Royal flush' : `Straight flush, ${ONE[a]} high`;
      case 7: return `Four ${many(a)}`;
      case 6: return `Full house, ${many(a)} over ${many(b)}`;
      case 5: return `Flush, ${ONE[a]} high`;
      case 4: return `Straight, ${ONE[a]} high`;
      case 3: return `Three ${many(a)}`;
      case 2: return `Two pair, ${many(a)} and ${many(b)}`;
      case 1: return `Pair of ${many(a)}`;
      default: return `${ONE[a][0].toUpperCase()}${ONE[a].slice(1)} high`;
    }
  }
  const category = score => Math.floor(score / U);

  // ---------- Table ----------
  function newTable(names, { sb = 10, bb = 20, buyIn = 2000 } = {}, rnd = randomInt) {
    return {
      sb, bb, buyIn, handNo: 0, button: rnd(names.length), phase: 'done', board: [], street: 0,
      seats: names.map(name => ({ name, stack: buyIn, cards: [], bet: 0, total: 0, folded: false, allIn: false, acted: false, actedAt: 0, start: buyIn })),
      log: [], deck: [], turn: -1, curBet: 0, minRaise: bb, lastAgg: -1, result: null
    };
  }
  const n = g => g.seats.length;
  const left = (g, i) => (i + 1) % n(g);
  const live = g => g.seats.filter(s => !s.folded);
  const canAct = s => !s.folded && !s.allIn;
  const potOf = g => g.seats.reduce((a, s) => a + s.total, 0);

  function pay(s, amount) {
    const a = Math.min(amount, s.stack);
    s.stack -= a; s.bet += a; s.total += a;
    if (s.stack === 0) s.allIn = true;
    return a;
  }

  function startHand(g, rnd = randomInt, deck = shuffledDeck(rnd)) { // a known deck replays an earlier hand
    if (g.phase !== 'done') throw new Error('Hand still running');
    if (g.seats.some(s => s.stack <= 0)) throw new Error('Every seat needs chips');
    g.handNo++; g.button = left(g, g.button);
    g.deck = [...deck]; // the whole order is fixed here, before anyone acts
    Object.assign(g, { board: [], street: 0, log: [], result: null, curBet: g.bb, minRaise: g.bb, lastAgg: -1, phase: 'bet' });
    for (const s of g.seats) Object.assign(s, { cards: [], bet: 0, total: 0, folded: false, allIn: false, acted: false, actedAt: 0, start: s.stack });
    // Two players: the button posts the small blind and acts first before the flop.
    const sbSeat = n(g) === 2 ? g.button : left(g, g.button), bbSeat = left(g, sbSeat);
    g.log.push({ t: 'sb', seat: sbSeat, amount: pay(g.seats[sbSeat], g.sb), street: 0 });
    g.log.push({ t: 'bb', seat: bbSeat, amount: pay(g.seats[bbSeat], g.bb), street: 0 });
    for (let r = 0; r < 2; r++) for (let k = 0, i = left(g, g.button); k < n(g); k++, i = left(g, i)) g.seats[i].cards.push(g.deck.pop());
    g.turn = bbSeat;
    findNext(g);
    return g;
  }

  function findNext(g) { // whose turn is it, or is this betting round over?
    if (live(g).length === 1) return closeRound(g);
    const able = g.seats.filter(canAct);
    if (able.length === 0) return closeRound(g);
    if (able.length === 1) {
      const s = able[0], other = Math.max(...live(g).filter(x => x !== s).map(x => x.bet));
      if (s.bet >= other) return closeRound(g);
    }
    let i = g.turn;
    for (let k = 0; k < n(g); k++) {
      i = left(g, i);
      const s = g.seats[i];
      if (canAct(s) && (!s.acted || s.bet < g.curBet)) { g.turn = i; g.phase = 'bet'; return; }
    }
    closeRound(g);
  }

  function closeRound(g) {
    // Chips nobody matched go straight back.
    const order = [...g.seats].sort((a, b) => b.bet - a.bet), extra = order[0].bet - order[1].bet;
    if (extra > 0) {
      const s = order[0];
      s.stack += extra; s.bet -= extra; s.total -= extra; s.allIn = false;
      g.log.push({ t: 'back', seat: g.seats.indexOf(s), amount: extra, street: g.street });
    }
    g.turn = -1; g.phase = 'next';
  }

  function legal(g, i = g.turn) {
    const s = g.seats[i], toCall = Math.min(g.curBet - s.bet, s.stack), maxTo = s.bet + s.stack;
    // An all-in smaller than a full raise does not let players who already acted raise again.
    const open = !s.acted || g.curBet - s.actedAt >= g.minRaise;
    const rivals = g.seats.some((o, j) => j !== i && canAct(o));
    const canRaise = open && rivals && maxTo > g.curBet;
    return { toCall, canCheck: toCall === 0, canRaise, minTo: Math.min(g.curBet + g.minRaise, maxTo), maxTo };
  }

  // action: {type:'fold'} | {type:'call'} (also means check) | {type:'raise', to}
  function act(g, action) {
    if (g.phase !== 'bet') throw new Error('No action expected');
    const i = g.turn, s = g.seats[i], L = legal(g);
    if (action.type === 'fold') {
      s.folded = true; g.log.push({ t: 'fold', seat: i, street: g.street });
    } else if (action.type === 'call') {
      const a = pay(s, L.toCall);
      g.log.push({ t: a ? 'call' : 'check', seat: i, amount: a, allIn: s.allIn, street: g.street });
    } else if (action.type === 'raise') {
      const to = Math.floor(action.to);
      if (!L.canRaise) throw new Error('Raise not allowed');
      if (!(to <= L.maxTo) || (to < L.minTo && to !== L.maxTo)) throw new Error('Illegal raise size');
      const opening = g.curBet === 0, size = to - g.curBet;
      pay(s, to - s.bet);
      if (size >= g.minRaise) {
        g.minRaise = size;
        g.seats.forEach(o => { if (o !== s) o.acted = false; });
      }
      g.curBet = to; g.lastAgg = i;
      g.log.push({ t: opening ? 'bet' : 'raise', seat: i, amount: to, allIn: s.allIn, street: g.street });
    } else throw new Error('Unknown action');
    s.acted = true; s.actedAt = g.curBet;
    findNext(g);
    return g;
  }

  // After a betting round: deal the next street, or finish the hand.
  function step(g) {
    if (g.phase !== 'next') throw new Error('Nothing to deal');
    const alive = live(g);
    if (alive.length === 1 || g.street === 3) return finish(g);
    g.deck.pop(); // burn card, as at a real table
    for (let k = g.street === 0 ? 3 : 1; k > 0; k--) g.board.push(g.deck.pop());
    g.street++; g.curBet = 0; g.minRaise = g.bb; g.lastAgg = -1;
    g.seats.forEach(s => { s.bet = 0; s.acted = false; s.actedAt = 0; });
    g.log.push({ t: 'street', street: g.street, cards: g.board.slice(g.street === 1 ? 0 : -1) });
    g.turn = g.button;
    findNext(g);
    return g;
  }
  // Everyone left is all in (or facing nobody who can bet): cards go face up.
  const isRunout = g => g.phase === 'next' && live(g).length > 1 && g.seats.filter(canAct).length <= 1;

  function pots(g) {
    const levels = [...new Set(live(g).map(s => s.total))].sort((a, b) => a - b), out = [];
    let prev = 0;
    for (const lv of levels) {
      const amount = g.seats.reduce((a, s) => a + Math.max(0, Math.min(s.total, lv) - prev), 0);
      const who = g.seats.map((s, i) => i).filter(i => !g.seats[i].folded && g.seats[i].total >= lv);
      if (amount) out.push({ amount, who });
      prev = lv;
    }
    return out;
  }

  function finish(g) {
    const alive = g.seats.map((s, i) => i).filter(i => !g.seats[i].folded), won = g.seats.map(() => 0);
    const res = { pots: [], shown: [], scores: {}, showdown: alive.length > 1 };
    if (alive.length === 1) {
      won[alive[0]] = potOf(g);
      res.pots.push({ amount: potOf(g), winners: [alive[0]] });
    } else {
      for (const i of alive) res.scores[i] = evaluate(g.seats[i].cards, g.board);
      const fromButton = i => (i - g.button - 1 + n(g)) % n(g);
      const ps = pots(g);
      for (const p of ps) {
        const best = Math.max(...p.who.map(i => res.scores[i]));
        const w = p.who.filter(i => res.scores[i] === best).sort((a, b) => fromButton(a) - fromButton(b));
        const each = Math.floor(p.amount / w.length); let odd = p.amount - each * w.length;
        for (const i of w) won[i] += each + (odd-- > 0 ? 1 : 0); // odd chips go left of the button first
        res.pots.push({ amount: p.amount, winners: w });
      }
      // Last player to bet the river shows first; beaten hands may stay hidden unless someone was all in.
      const first = g.lastAgg >= 0 && !g.seats[g.lastAgg].folded ? g.lastAgg : [...alive].sort((a, b) => fromButton(a) - fromButton(b))[0];
      const order = [...alive].sort((a, b) => ((a - first + n(g)) % n(g)) - ((b - first + n(g)) % n(g)));
      const all = alive.some(i => g.seats[i].allIn);
      let best = -1;
      for (const i of order) if (all || won[i] > 0 || res.scores[i] >= best) { res.shown.push(i); best = Math.max(best, res.scores[i]); }
    }
    won.forEach((w, i) => { g.seats[i].stack += w; });
    res.won = won; res.net = g.seats.map(s => s.stack - s.start);
    res.pots.forEach(p => g.log.push({ t: 'win', seats: p.winners, amount: p.amount, street: g.street }));
    g.seats.forEach(s => { s.bet = 0; });
    g.result = res; g.phase = 'done'; g.turn = -1;
    return g;
  }

  // Everything one player is allowed to know. Computer players and the coach only ever get this.
  function viewFor(g, i) {
    return {
      seat: i, hole: [...g.seats[i].cards], board: [...g.board], street: g.street, button: g.button, bb: g.bb,
      pot: potOf(g), curBet: g.curBet, ...legal(g, i),
      players: g.seats.map(s => ({ stack: s.stack, bet: s.bet, total: s.total, folded: s.folded, allIn: s.allIn, acted: s.acted })),
      log: g.log.map(e => ({ ...e }))
    };
  }

  const TEXT = c => (['10', 'J', 'Q', 'K', 'A'][(c >> 2) - 8] || String((c >> 2) + 2)) + '♣♦♥♠'[c & 3];

  root.Poker = { TEXT, randomInt, shuffledDeck, evaluate, describe, category, CATS, ONE, many, newTable, startHand, act, step, legal, viewFor, potOf, pots, isRunout, live };
})(globalThis);
