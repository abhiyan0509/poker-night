/* How computer players and the coach think. They receive only Poker.viewFor():
   their own two cards, the shared cards, and what everyone did in the open. */
(function (root) {
  'use strict';
  const P = root.Poker;

  // ---------- Starting hands ----------
  // root.HAND_ORDER lists the 169 starting hands from best to worst (tools/make-hand-order.js).
  const R = '23456789TJQKA';
  const key = (a, b) => { const h = Math.max(a >> 2, b >> 2), l = Math.min(a >> 2, b >> 2); return R[h] + R[l] + (h === l ? '' : (a & 3) === (b & 3) ? 's' : 'o'); };
  const pct = {};
  { let sum = 0; for (const k of root.HAND_ORDER || []) { sum += k.length === 2 ? 6 : k[2] === 's' ? 4 : 12; pct[k] = sum / 1326; } }
  const pctTable = new Float32Array(52 * 52);
  for (let a = 0; a < 52; a++) for (let b = 0; b < 52; b++) if (a !== b) pctTable[a * 52 + b] = pct[key(a, b)] || 1;
  const handPct = h => pctTable[h[0] * 52 + h[1]]; // 0.05 means "in the best 5% of hands"

  // ---------- Reading opponents from their public actions ----------
  function readRange(v, i) {
    let hi = 1, lo = 0, raises = 0, agg = 0, stick = 0;
    for (const e of v.log) {
      if (e.street === 0) {
        if (e.t === 'raise') {
          raises++;
          if (e.seat === i) { hi = Math.min(hi, raises === 1 ? 0.32 : raises === 2 ? 0.1 : 0.05); lo = 0; }
        } else if (e.t === 'call' && e.seat === i) { hi = Math.min(hi, raises === 0 ? 0.65 : raises === 1 ? 0.42 : 0.14); lo = raises ? 0.03 : 0.08; }
      } else if (e.seat === i) {
        if (e.t === 'bet' || e.t === 'raise') agg += e.t === 'raise' ? 1.6 : 1;
        else if (e.t === 'call') stick++;
      }
    }
    if (v.known && v.known.seat === i && hi < 1) hi = Math.min(1, hi * v.known.wide); // what this opponent has learned about you
    return { hi, lo, agg, stick };
  }
  function hasDraw(h, board) {
    if (board.length >= 5) return false;
    for (let s = 0; s < 4; s++) { let c = 0; for (const x of board) c += (x & 3) === s; const m = ((h[0] & 3) === s) + ((h[1] & 3) === s); if (m && c + m === 4) return true; }
    let m = 0; for (const x of board) m |= 1 << (x >> 2);
    const full = m | (1 << (h[0] >> 2)) | (1 << (h[1] >> 2));
    for (let s = 0; s <= 8; s++) { const w = (full >> s) & 31; if ((w === 15 || w === 30) && ((m >> s) & 31) !== w) return true; }
    return false;
  }

  // Chance of winning, by dealing the unknown cards many times.
  function equity(v, trials, rand) {
    const rivals = v.players.map((p, i) => i).filter(i => i !== v.seat && !v.players[i].folded).map(i => readRange(v, i));
    const known = new Set([...v.hole, ...v.board]), deck = [];
    for (let c = 0; c < 52; c++) if (!known.has(c)) deck.push(c);
    const boardCat = v.board.length >= 3 ? P.category(P.evaluate(v.board)) : 0;
    const boardTop = Math.max(-1, ...v.board.map(c => c >> 2));
    let win = 0;
    const draw = from => { const j = from + Math.floor(rand() * (deck.length - from)); const c = deck[j]; deck[j] = deck[from]; deck[from] = c; return c; };
    const board = [], opp = [0, 0];
    for (let t = 0; t < trials; t++) {
      let used = 0; const hands = [];
      for (const r of rivals) {
        for (let tries = 0; ; tries++) {
          opp[0] = draw(used); opp[1] = draw(used + 1);
          if (tries >= 14) break;
          const p = handPct(opp);
          if (p > r.hi && rand() > 0.06) continue;
          if (p < r.lo && rand() > 0.35) continue;
          if (v.board.length >= 3 && (r.agg || r.stick)) {
            const sc = P.evaluate(opp, v.board), cat = P.category(sc);
            const good = cat > boardCat + 1 || (cat > boardCat && Math.max(opp[0] >> 2, opp[1] >> 2) >= boardTop) || (opp[0] >> 2 === opp[1] >> 2 && opp[0] >> 2 > boardTop);
            const some = cat > boardCat || hasDraw(opp, v.board);
            const keep = good ? 1 : some ? Math.pow(0.62, r.agg) : Math.pow(0.3, r.agg) * Math.pow(0.35, r.stick);
            if (rand() > keep) continue;
          }
          break;
        }
        hands.push([opp[0], opp[1]]); used += 2;
      }
      board.length = 0; board.push(...v.board);
      while (board.length < 5) board.push(draw(used++));
      const mine = P.evaluate(v.hole, board);
      let ties = 1, lost = false;
      for (const h of hands) { const s = P.evaluate(h, board); if (s > mine) { lost = true; break; } if (s === mine) ties++; }
      if (!lost) win += 1 / ties;
    }
    return win / trials;
  }

  // ---------- Deciding ----------
  // Style: loose 1 = solid range, aggr 0-1, sticky = calls when slightly behind, bluff 0-1, noise = misjudgement.
  const PEOPLE = [
    { name: 'Maya', loose: 0.85, aggr: 0.7, sticky: -0.02, bluff: 0.3, about: 'Picks good hands and bets them firmly.' },
    { name: 'Otto', loose: 0.6, aggr: 0.4, sticky: -0.03, bluff: 0.08, about: 'Very patient. When Otto raises, believe it.' },
    { name: 'Rosa', loose: 1.5, aggr: 0.3, sticky: 0.06, bluff: 0.1, about: 'Curious. Calls a lot and rarely raises.' },
    { name: 'Dex', loose: 1.45, aggr: 0.85, sticky: 0.01, bluff: 0.6, about: 'Plays many hands and loves to bluff.' },
    { name: 'Priya', loose: 1, aggr: 0.6, sticky: 0, bluff: 0.3, about: 'Balanced and hard to read.' },
    { name: 'Walt', loose: 1.2, aggr: 0.45, sticky: 0.04, bluff: 0.15, about: 'Relaxed. Hates folding a pair.' },
    { name: 'June', loose: 1.1, aggr: 0.75, sticky: 0, bluff: 0.4, about: 'Puts pressure on small bets and checks.' },
    { name: 'Kofi', loose: 0.75, aggr: 0.6, sticky: -0.01, bluff: 0.2, about: 'Disciplined. Folds early, strikes late.' }
  ];
  const LEVELS = {
    easy: { noise: 0.13, loose: 1.45, aggr: 0.6, sticky: 0.07, trials: 250 },
    medium: { noise: 0.05, loose: 1.1, aggr: 0.9, sticky: 0.015, trials: 600 },
    hard: { noise: 0.015, loose: 1, aggr: 1.1, sticky: 0, trials: 1500 }
  };
  const COACH = { loose: 1, aggr: 0.6, sticky: 0, bluff: 0, noise: 0, trials: 2500 };
  function styleFor(name, level) {
    const p = PEOPLE.find(x => x.name === name), l = LEVELS[level] || LEVELS.medium;
    return { loose: p.loose * l.loose, aggr: Math.min(1, p.aggr * l.aggr), sticky: p.sticky + l.sticky, bluff: p.bluff, noise: l.noise, trials: l.trials };
  }

  function sizeTo(v, to) { // a legal, tidy raise size
    to = Math.round(to / 5) * 5;
    to = Math.max(v.minTo, Math.min(v.maxTo, to));
    if (to > v.maxTo * 0.8 && v.maxTo > 0) to = v.maxTo;
    return { type: 'raise', to };
  }

  // dice: random source for choices. Returns the action plus the numbers behind it.
  function decide(v, style, dice = Math.random, rand = Math.random) {
    const info = v.street === 0 ? preflop(v, style, dice, rand) : postflop(v, style, dice, rand);
    if (info.action.type === 'raise' && !v.canRaise) info.action = { type: 'call' };
    if (info.action.type === 'fold' && v.canCheck) info.action = { type: 'call' };
    return info;
  }

  const openWidth = after => after <= 1 ? 0.42 : after === 2 ? 0.46 : after === 3 ? 0.28 : after === 4 ? 0.21 : 0.17;

  function preflop(v, st, dice, rand) {
    const N = v.players.length, p = handPct(v.hole), me = v.players[v.seat], bb = v.bb;
    const raises = v.log.filter(e => e.street === 0 && e.t === 'raise').length;
    const limps = v.log.filter(e => e.street === 0 && e.t === 'call').length;
    const after = v.players.filter((o, i) => i !== v.seat && !o.folded && !o.allIn && !o.acted).length;
    const q = Math.max(0.001, p * (1 + (dice() - 0.5) * 4 * st.noise));
    const price = v.toCall / (v.pot + v.toCall);
    const isBB = v.log.some(e => e.t === 'bb' && e.seat === v.seat);
    const out = { pct: p, price, raises, call: { type: 'call' } };
    const res = (action, need, why) => ({ ...out, action, need, why });
    const eff = me.stack + me.bet;

    if (raises === 0) {
      const width = N === 2 ? 0.75 : openWidth(after);
      const need = Math.min(0.95, (isBB ? 0.2 : width * (limps ? 0.7 : 1)) * st.loose);
      if (q <= need) {
        if (dice() < Math.min(0.85, Math.max(0, 0.62 - st.aggr) * 2.2)) return res(out.call, need, 'open'); // passive players just call
        if (eff <= 10 * bb && p < need * 0.8) return res({ type: 'raise', to: v.maxTo }, need, 'short');
        return res(sizeTo(v, bb * (2.5 + limps) + (dice() < 0.4 ? bb * 0.5 : 0)), need, 'open');
      }
      if (v.canCheck) return res(out.call, need, 'free');
      if (st.loose > 1.2 && q < Math.min(0.75, need * 1.6) && dice() < 0.65) return res(out.call, need, 'open');
      if (limps >= 2 && price < 0.2 && q < 0.55) return res(out.call, 0.55, 'cheap');
      return res({ type: 'fold' }, need, 'open');
    }

    // Someone raised. Big decisions for a large share of the stack use the full odds.
    if (v.toCall > eff * 0.3) {
      const eq = equity(v, Math.max(300, st.trials >> 1), rand) + (dice() - 0.5) * st.noise;
      const go = eq > price + 0.02 - st.sticky;
      const action = !go ? { type: 'fold' } : eq > 0.6 && v.canRaise ? { type: 'raise', to: v.maxTo } : out.call;
      return { ...res(action, price, 'odds'), eq };
    }
    const size = Math.max(1, v.curBet / (raises === 1 ? 3 * bb : raises === 2 ? 10 * bb : 25 * bb));
    const reraise = (raises === 1 ? 0.05 : raises === 2 ? 0.022 : 0.012) * (0.6 + st.aggr) / Math.sqrt(size) * (N === 2 ? 1.8 : 1);
    let need = (raises === 1 ? (isBB ? 0.36 : 0.17) : raises === 2 ? 0.075 : 0.03) * st.loose / size * (N === 2 ? 1.6 : 1);
    if (price < 0.18) need *= 1.6;
    need = Math.min(0.9, Math.max(need, reraise));
    if (q <= reraise) return res(sizeTo(v, v.curBet * 3 + (v.pot - v.curBet - me.bet) * 0.5), need, 'reraise');
    if (raises === 1 && q > need && q < need * 1.5 && dice() < st.bluff * st.aggr * 0.18) return res(sizeTo(v, v.curBet * 3), need, 'bluff');
    return res(q <= need ? out.call : { type: 'fold' }, need, 'raised');
  }

  function postflop(v, st, dice, rand) {
    const me = v.players[v.seat], foes = v.players.filter((o, i) => i !== v.seat && !o.folded).length;
    const eq = equity(v, st.trials, rand), seen = Math.max(0, Math.min(1, eq + (dice() - 0.5) * 2 * st.noise));
    const price = v.toCall / (v.pot + v.toCall), draw = hasDraw(v.hole, v.board), river = v.street === 3;
    const led = v.log.filter(e => e.street === 0 && e.t === 'raise').pop();
    const mineLast = led && led.seat === v.seat;
    const out = { eq, price, draw, foes };
    const fair = 1 / (foes + 1);
    const betTo = f => sizeTo(v, v.curBet + Math.max(v.bb, f * (v.pot + v.toCall)));

    if (v.canCheck) {
      const value = foes === 1 ? 0.6 : foes === 2 ? 0.5 : 0.42;
      if (seen > value) {
        if (seen > 0.9 && !river && dice() < 0.25 * (1 - st.aggr * 0.5)) return { ...out, action: { type: 'call' }, why: 'trap' };
        if (dice() < 0.45 + st.aggr * 0.55 || seen > value + 0.18) return { ...out, action: betTo(seen > 0.8 ? 0.75 : dice() < 0.5 ? 0.5 : 0.66), why: 'value' };
      } else {
        const cbet = mineLast && v.street === 1 && foes <= 2 ? 0.45 : 0;
        const tryIt = Math.max(cbet, draw ? 0.5 : river ? 0.3 : 0.16) * st.bluff * 1.4 * (foes === 1 ? 1 : 0.4);
        if (dice() < tryIt) return { ...out, action: betTo(river ? 0.7 : 0.45), why: 'bluff' };
      }
      return { ...out, action: { type: 'call' }, why: 'check' };
    }
    const bigRaise = v.log.filter(e => e.street === v.street && (e.t === 'raise' || e.t === 'bet')).length;
    const raiseAt = Math.max(0.7, fair + 0.25) + (bigRaise - 1) * 0.1;
    if (seen > raiseAt && dice() < 0.35 + st.aggr * 0.65) return { ...out, action: betTo(0.75), why: 'value' };
    if (draw && !river && bigRaise === 1 && dice() < st.bluff * st.aggr * 0.25) return { ...out, action: betTo(0.75), why: 'bluff' };
    const deep = !river && draw && me.stack > v.toCall * 4 ? 0.05 : 0; // a hit draw can win more later
    if (seen + deep + st.sticky > price + 0.02) return { ...out, action: { type: 'call' }, why: 'odds' };
    if (river && bigRaise === 1 && dice() < st.bluff * st.aggr * 0.06) return { ...out, action: betTo(0.9), why: 'bluff' };
    return { ...out, action: { type: 'fold' }, why: 'odds' };
  }

  // Next-card helpers for the learner: which unseen cards improve the hand to something real.
  function outs(v) {
    if (v.board.length < 3 || v.board.length > 4) return [];
    const now = P.category(P.evaluate(v.hole, v.board)), known = new Set([...v.hole, ...v.board]), by = {};
    for (let c = 0; c < 52; c++) if (!known.has(c)) {
      const b = [...v.board, c], cat = P.category(P.evaluate(v.hole, b));
      if (cat > now && cat > P.category(P.evaluate(b))) (by[cat] ||= []).push(c);
    }
    return Object.entries(by).map(([cat, cards]) => ({ cat: +cat, cards })).sort((a, b) => b.cat - a.cat);
  }

  root.Brain = { decide, equity, handPct, key, pct, outs, hasDraw, styleFor, PEOPLE, LEVELS, COACH, openWidth,
    coach: v => decide(v, COACH, () => 0.5) };
})(globalThis);
