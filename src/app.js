/* The screen: draws the table, takes the player's moves, runs the hand, saves after every step. */
(function () {
  'use strict';
  const { Poker: P, Brain: B, Art: A } = window;
  const $ = s => document.querySelector(s);
  const KEY = 'poker-night-v1', ME = 0;
  const fmt = x => Math.abs(x).toLocaleString('en-US'), sign = x => (x > 0 ? '+' : x < 0 ? '−' : '') + fmt(x);
  const pc = x => { const v = Math.round(x * 100); return v === 0 && x > 0 ? 'under 1%' : v === 100 && x < 1 ? 'over 99%' : v + '%'; };
  const cap = s => s[0].toUpperCase() + s.slice(1);

  // ---------- Saved state ----------
  const freshStats = () => ({ hands: 0, won: 0, net: 0, best: 0, vpip: 0, showdowns: 0, sdWon: 0, asked: 0, agreed: 0, pairs: 0, suited: 0, off: 0, line: [0], every: 1 });
  const defaults = () => ({ v: 1, g: null, mine: [], opts: { rivals: 4, level: 'easy', chips: 2000, coach: 'on', speed: 'normal', auto: false, sound: true, four: false, felt: 'green' }, stats: freshStats(), past: [] });
  let S = defaults();
  const okTable = g => g && Array.isArray(g.seats) && g.seats.length >= 2 && g.seats.length <= 6 && Array.isArray(g.log) && Array.isArray(g.deck) &&
    ['bet', 'next', 'done'].includes(g.phase) && g.seats.every(s => Number.isInteger(s.stack) && s.stack >= 0 && Array.isArray(s.cards)) &&
    g.seats.slice(1).every(s => B.PEOPLE.some(p => p.name === s.name)) && (g.phase !== 'bet' || g.seats[g.turn]) && (g.handNo > 0);
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY));
      if (!d || d.v !== 1) return;
      const f = defaults();
      S = { ...f, ...d, opts: { ...f.opts, ...d.opts }, stats: { ...f.stats, ...d.stats } };
      if (!okTable(S.g)) S.g = null;
    } catch { /* unreadable or blocked storage: start fresh */ }
  }
  let saveOK = true, paused = false;
  function save() { if (paused) return; try { localStorage.setItem(KEY, JSON.stringify(S)); saveOK = true; } catch { saveOK = false; } }

  // ---------- Sound (made on the device, no files) ----------
  let ac = null;
  function tone(f, t0, len, vol, type = 'sine') { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + t0; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len); }
  function hiss(t0, len, vol, freq) { const n = Math.floor(ac.sampleRate * len), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8; g.gain.value = vol; s.connect(f).connect(g).connect(ac.destination); s.start(ac.currentTime + t0); }
  function sound(k) {
    if (!S.opts.sound || !ac || ac.state !== 'running' || document.hidden) return;
    if (k === 'card') hiss(0, 0.07, 0.35, 3200);
    if (k === 'deal') for (let i = 0; i < 4; i++) hiss(i * 0.09, 0.06, 0.25, 3000 + i * 150);
    if (k === 'chip') { for (let i = 0; i < 3; i++) { tone(2600 + i * 340, i * 0.045, 0.06, 0.05, 'triangle'); hiss(i * 0.045, 0.03, 0.12, 5200); } }
    if (k === 'check') { hiss(0, 0.05, 0.6, 240); hiss(0.11, 0.05, 0.5, 220); }
    if (k === 'fold') hiss(0, 0.12, 0.16, 1500);
    if (k === 'turn') tone(740, 0, 0.16, 0.05);
    if (k === 'win') [523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.5, 0.07, 'triangle'));
  }
  addEventListener('pointerdown', () => { if (!S.opts.sound) return; try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume(); } catch { /* no sound here */ } });

  // ---------- Hand flow ----------
  let timer = 0, fast = false, advice = null, raiseTo = 0, reveal = false, checked = false;
  const speeds = { slow: 1.7, normal: 1, fast: 0.45 };
  const wait = (ms, fn) => { clearTimeout(timer); timer = setTimeout(fn, fast ? 60 : ms * speeds[S.opts.speed]); };

  function newTable() {
    const names = B.PEOPLE.map(p => p.name);
    for (let i = names.length - 1; i > 0; i--) { const j = P.randomInt(i + 1); [names[i], names[j]] = [names[j], names[i]]; }
    S.g = P.newTable(['You', ...names.slice(0, S.opts.rivals)], { buyIn: S.opts.chips });
    deal();
  }
  function deal() {
    clearTimeout(timer);
    S.g.seats.forEach((s, i) => { if (s.stack === 0) s.stack = S.g.buyIn; });
    P.startHand(S.g);
    S.mine = []; fast = false; reveal = false; advice = null;
    sound('deal'); save(); draw(true); go();
  }
  function go() {
    clearTimeout(timer);
    const g = S.g;
    if (paused || !g) return;
    if (g.phase === 'bet' && g.turn === ME) {
      sound('turn'); draw(); return;
    }
    if (g.phase === 'bet') {
      wait(650 + Math.random() * 600, () => {
        const i = g.turn, d = B.decide(P.viewFor(g, i), B.styleFor(g.seats[i].name, S.opts.level));
        move(d.action);
      });
    } else if (g.phase === 'next') wait(P.isRunout(g) && g.street < 3 ? 1300 : 750, () => {
      gather(); P.step(g); sound(g.phase === 'done' ? (g.result.won[ME] ? 'win' : 'chip') : 'card');
      if (g.phase === 'done') record();
      save(); draw(); go();
    });
    else if (S.opts.auto && !document.querySelector('dialog[open]')) wait(4200, () => { if (S.opts.auto && S.g === g && g.phase === 'done' && !document.querySelector('dialog[open]')) next(); });
  }
  function move(action) {
    const g = S.g, i = g.turn;
    P.act(g, action);
    const e = g.log.filter(x => x.seat === i && x.t !== 'back').pop();
    sound(e.t === 'fold' ? 'fold' : e.t === 'check' ? 'check' : 'chip');
    $('#say').textContent = line(e);
    save(); draw(); go();
  }
  function myMove(action) {
    const g = S.g; if (paused || g.phase !== 'bet' || g.turn !== ME) return;
    const did = action.type, best = advice.action.type;
    if (S.opts.coach !== 'off') S.mine.push({ street: g.street, did, best, same: did === best, why: explain(advice, P.viewFor(g, ME)), what: suggest(advice.action, P.viewFor(g, ME)) });
    advice = null; move(action);
  }
  function next() {
    if (S.g.phase !== 'done') return;
    if (S.g.seats[ME].stack === 0) return broke();
    deal();
  }
  function record() {
    const g = S.g, r = g.result, s = S.stats, me = g.seats[ME], net = r.net[ME], h = me.cards;
    s.hands++; s.net += net; if (r.won[ME]) s.won++; if (net > 0) s.best = Math.max(s.best, net);
    if (g.log.some(e => e.seat === ME && e.street === 0 && (e.t === 'call' || e.t === 'raise'))) s.vpip++;
    if (r.showdown && !me.folded) { s.showdowns++; if (r.won[ME]) s.sdWon++; }
    s.asked += S.mine.length; s.agreed += S.mine.filter(x => x.same).length;
    if (h[0] >> 2 === h[1] >> 2) s.pairs++; else if ((h[0] & 3) === (h[1] & 3)) s.suited++; else s.off++;
    if (s.hands % s.every === 0) s.line.push(s.net);
    if (s.line.length > 400) { s.line = s.line.filter((_, i) => i % 2 === 0); s.every *= 2; }
    S.past.unshift({ no: s.hands, net, hole: h, board: g.board, text: g.log.map(line), all: g.seats.map(x => ({ name: x.name, cards: x.cards, folded: x.folded })), end: resultText(g) });
    S.past.length = Math.min(S.past.length, 40);
  }

  // ---------- Words ----------
  const who = i => S.g.seats[i].name, you = i => i === ME;
  const v2 = (i, a, b) => `${who(i)} ${you(i) ? a : b}`;
  const cardText = c => A.RANKS[c >> 2] + '♣♦♥♠'[c & 3];
  function line(e) {
    const all = e.allIn ? ' and ' + (you(e.seat) ? 'are' : 'is') + ' all in' : '';
    switch (e.t) {
      case 'sb': return v2(e.seat, 'post', 'posts') + ` the small blind, ${e.amount}`;
      case 'bb': return v2(e.seat, 'post', 'posts') + ` the big blind, ${e.amount}`;
      case 'fold': return v2(e.seat, 'fold', 'folds');
      case 'check': return v2(e.seat, 'check', 'checks');
      case 'call': return v2(e.seat, 'call', 'calls') + ` ${fmt(e.amount)}` + all;
      case 'bet': return v2(e.seat, 'bet', 'bets') + ` ${fmt(e.amount)}` + all;
      case 'raise': return v2(e.seat, 'raise', 'raises') + ` to ${fmt(e.amount)}` + all;
      case 'back': return `${fmt(e.amount)} unmatched goes back to ${you(e.seat) ? 'you' : who(e.seat)}`;
      case 'street': return ['', 'Flop', 'Turn', 'River'][e.street] + ': ' + e.cards.map(cardText).join(' ');
      case 'win': return e.seats.map(who).join(' and ') + (e.seats.length > 1 ? ' split ' : you(e.seats[0]) ? ' win ' : ' wins ') + fmt(e.amount);
    }
    return '';
  }
  const lower = s => s[0].toLowerCase() + s.slice(1);
  const withHand = sc => { const t = lower(P.describe(sc)); return /^(pair|flush|straight|full|royal)/.test(t) ? 'a ' + t : t; };
  function resultText(g) {
    const r = g.result, main = r.pots[r.pots.length - 1], ws = [...new Set(r.pots.flatMap(p => p.winners))];
    if (!r.showdown) return `${v2(main.winners[0], 'win', 'wins')} ${fmt(r.won[main.winners[0]])}. Everyone else folded.`;
    if (ws.length === 1) return `${v2(ws[0], 'win', 'wins')} ${fmt(r.won[ws[0]])} with ${withHand(r.scores[ws[0]])}.`;
    if (r.pots.length === 1) return `${ws.map(who).join(' and ')} split ${fmt(main.amount)} with ${withHand(r.scores[ws[0]])}.`;
    return ws.map(i => `${v2(i, 'win', 'wins')} ${fmt(r.won[i])} with ${withHand(r.scores[i])}`).join('. ') + '.';
  }
  function handName(h, b) {
    if (b.length) return P.describe(P.evaluate(h, b));
    const [x, y] = [h[0] >> 2, h[1] >> 2].sort((p, q) => q - p);
    return x === y ? `Pair of ${P.many(x)}` : cap(`${P.ONE[x]} ${P.ONE[y]}`) + ((h[0] & 3) === (h[1] & 3) ? ', same suit' : ', different suits');
  }
  const betWord = v => v.curBet === 0 ? 'Bet' : 'Raise to';
  function suggest(a, v) {
    if (a.type === 'fold') return 'Fold';
    if (a.type === 'call') return v.canCheck ? 'Check' : v.toCall >= v.players[ME].stack ? `Call all in, ${fmt(v.toCall)}` : `Call ${fmt(v.toCall)}`;
    return a.to === v.maxTo ? `Go all in, ${fmt(a.to)}` : `${betWord(v)} ${fmt(a.to)}`;
  }
  function explain(d, v) {
    const best = d.pct <= 0.5 ? `the best ${Math.max(1, Math.round(d.pct * 100))}%` : `the weaker ${Math.round((1 - d.pct) * 100) + 1}%`, t = d.action.type, can = Math.round((d.need || 0) * 100);
    if (v.street === 0 && d.why !== 'odds') {
      const base = `This is in ${best} of starting hands.`;
      if (d.why === 'free') return base + ' It costs nothing to see the flop, so never fold here.';
      if (d.why === 'cheap') return base + ' Calling is very cheap next to the pot, so a look at the flop is fine.';
      if (d.raises === 0) {
        if (t === 'fold') return `${base} From this seat, about the top ${can}% is worth playing. Later seats can play more because they act last.`;
        if (t === 'raise') return `${base} That is strong enough here. Raising beats just calling because everyone may fold, and weaker hands pay to stay.`;
        return base + ' Checking keeps you in for free.';
      }
      const many = d.raises > 1 ? 'There has been a raise and a re-raise, which usually means very strong cards.' : 'Someone raised, so they probably hold good cards.';
      if (t === 'fold') return `${base} ${many} You would want about the top ${Math.max(1, can)}% to continue at this price.`;
      if (t === 'raise') return `${base} It is ahead of most hands that raise, so make the pot bigger now.`;
      return `${base} ${many} Yours is good enough to call at this price and see the flop.`;
    }
    const e = pc(d.eq), need = pc(d.price);
    if (v.canCheck) {
      if (t === 'raise') return `You win about ${e} of the time from here. Bet so weaker hands ${v.street < 3 ? 'pay to see more cards' : 'can call and pay you'}.`;
      if (d.why === 'trap') return `You win about ${e} of the time. Betting is also fine, but checking may tempt someone to bluff.`;
      return d.draw && v.street < 3 ? `About ${e} to win for now, with cards that could complete a strong hand. Checking lets you see the next one free.` : `About ${e} to win. Better hands would call a bet and worse ones would fold, so check for free.`;
    }
    if (t === 'fold') return `Calling needs to win at least ${need} of the time to break even. You win about ${e}, so it loses chips in the long run.`;
    if (t === 'raise') return `You win about ${e} of the time, well above the ${need} a call needs. Raise while weaker hands may still pay.`;
    return d.eq > d.price ? `You win about ${e} of the time and only need ${need} to break even, so calling gains chips in the long run.` : `It is close: ${e} against the ${need} you need. Your draw can win extra chips later if it hits, so a call is fine.`;
  }

  // ---------- Drawing the table ----------
  const SPOTS = {
    wide: { 2: [[50, 13.500]], 3: [[24, 15], [76, 15]], 4: [[9, 46], [50, 13.500], [91, 46]], 5: [[9, 54], [28, 13], [72, 13], [91, 54]], 6: [[9, 57], [22, 16], [50, 13.500], [78, 16], [91, 57]] },
    tall: { 2: [[50, 12]], 3: [[17, 22], [83, 22]], 4: [[14, 26], [50, 12], [86, 26]], 5: [[14, 66], [20, 18], [80, 18], [86, 66]], 6: [[14, 66], [14, 27], [50, 12], [86, 27], [86, 66]] }
  };
  let tall = false, last = {};
  function size() {
    const r = $('#table').getBoundingClientRect(); tall = r.height > r.width * 0.95;
    $('#table').classList.toggle('portrait', tall);
    $('#table').style.setProperty('--cw', (tall ? Math.min(r.width * 0.135, r.height * 0.11) : Math.min(r.width * 0.078, r.height * 0.13)).toFixed(1) + 'px');
  }
  const spot = i => i === ME ? [50, 99] : SPOTS[tall ? 'tall' : 'wide'][S.g.seats.length][i - 1];
  function betSpot(i) {
    if (i === ME) return [50, 61];
    const [x, y] = spot(i), side = !tall && (x < 15 || x > 85);
    if (tall) return y > 50 ? [x < 50 ? 29 : 71, 60] : x === 50 ? [50, 26] : [x < 50 ? 33 : 67, y + 4];
    return side ? [x < 50 ? 20.5 : 79.5, y + 1] : x === 50 ? [61.500, 21] : [x + (x < 50 ? 9 : -9), y + 14];
  }
  function dealerSpot(i) {
    if (i === ME) { const t = $('#table'); return [50 + parseFloat(t.style.getPropertyValue('--cw')) * 1.75 / t.clientWidth * 100, tall ? 84 : 86]; }
    const [x, y] = spot(i);
    if (tall) return x === 50 ? [67, 12] : [x < 50 ? x + 17 : x - 17, y - (y > 50 ? 0 : 6)];
    return x === 50 ? [41, 15] : x < 15 || x > 85 ? [x < 50 ? 16 : 84, y - 11] : [x < 50 ? x + 8 : x - 8, y - 1];
  }
  const place = (el, [x, y]) => { el.style.left = x + '%'; el.style.top = y + '%'; };
  const put = (el, html) => { if (el._h !== html) { el.innerHTML = html; el._h = html; return true; } return false; };
  const calm = () => fast || matchMedia('(prefers-reduced-motion:reduce)').matches || document.hidden;

  function fiveBest(h, b) { // which cards make the best hand, for highlighting
    const all = [...h, ...b], score = P.evaluate(all); if (all.length < 5) return new Set();
    let out = null;
    const pick = (from, set) => { if (out) return; if (set.length === 5) { if (P.evaluate(set) === score) out = set; return; } for (let i = from; i < all.length; i++) pick(i + 1, [...set, all[i]]); };
    pick(0, []); return new Set(out);
  }
  function latest(g, i) {
    const s = g.seats[i];
    if (g.phase === 'done') return g.result.net[i] > 0 && g.result.won[i] ? `+${fmt(g.result.net[i])}` : g.result.won[i] ? `Gets ${fmt(g.result.won[i])}` : s.folded ? 'Folded' : s.stack === 0 ? 'Out of chips' : '';
    if (s.folded) return 'Folded'; if (s.allIn) return 'All in';
    const e = g.log.filter(x => x.seat === i && x.street === g.street && x.t !== 'back').pop();
    if (!e || (g.phase === 'bet' && g.turn === i)) return '';
    return { sb: 'Small blind', bb: 'Big blind', check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise' }[e.t] || '';
  }

  function think() { // prepare the coach's view once, when it becomes the player's turn
    const g = S.g; if (advice || g.phase !== 'bet' || g.turn !== ME) return;
    const L = P.legal(g); advice = B.coach(P.viewFor(g, ME)); checked = false;
    raiseTo = L.canRaise ? (advice.action.type === 'raise' && S.opts.coach === 'on' ? advice.action.to : L.minTo) : 0;
  }
  function draw(dealt) {
    const g = S.g; if (!g) return;
    think();
    document.documentElement.dataset.felt = S.opts.felt; document.body.classList.toggle('four', S.opts.four);
    const done = g.phase === 'done', r = g.result, open = done ? (reveal ? g.seats.map((_, i) => i) : r.shown) : P.isRunout(g) ? g.seats.map((_, i) => i).filter(i => !g.seats[i].folded) : [];
    $('#hand-no').textContent = `Hand ${S.stats.hands + (done ? 0 : 1)}. Blinds ${g.sb} and ${g.bb}`;
    let hits = null;
    if (done && r.showdown) { hits = new Set(); r.pots.flatMap(p => p.winners).forEach(i => fiveBest(g.seats[i].cards, g.board).forEach(c => hits.add(c))); }
    const mark = c => hits ? (hits.has(c) ? 'hit' : 'dim') : '';

    // seats
    const box = $('#seats');
    if (box.children.length !== g.seats.length) box.innerHTML = g.seats.map(() => '<div class="seat"></div>').join('');
    g.seats.forEach((s, i) => {
      const el = box.children[i], me = i === ME, up = open.includes(i), did = latest(g, i);
      el.className = `seat${me ? ' me' : ''}${g.phase === 'bet' && g.turn === i ? ' turn' : ''}${s.folded ? ' out' : ''}${done && r.won[i] ? ' win' : ''}`;
      place(el, spot(i));
      const plate = p => `<div class="plate">${p}<b>${s.name}</b><span>${s.allIn && !done ? 'All in' : fmt(s.stack)}</span></div>`;
      const pill = did && !(did === 'All in' && !done) && !(up && !me) ? `<span class="did">${did}</span>` : '';
      if (me) put(el, `<div class="mine">${s.cards.map(c => A.card(c, done && !s.folded ? mark(c) : '')).join('')}</div>${pill}${plate('')}`);
      else put(el, `${s.cards.length && (!s.folded || (done && reveal)) ? `<div class="hole${up ? ' up' : ''}">${s.cards.map(c => A.card(up ? c : null, up && !s.folded ? mark(c) : '')).join('')}</div>` : ''}<button type="button" class="face" data-p="${i}" aria-label="About ${s.name}">${A.person(s.name)}</button>${plate(pill)}`);
      if (dealt && !calm()) el.querySelectorAll('.card').forEach((c, k) => {
        const a = c.getBoundingClientRect(), t = $('#felt').getBoundingClientRect();
        c.animate([{ transform: `translate(${t.left + t.width / 2 - a.left}px,${t.top + t.height / 2 - a.top}px) rotate(120deg)`, opacity: 0 }, { opacity: 1, offset: 0.2 }, {}], { duration: 380, delay: 70 * ((i - g.button - 1 + g.seats.length) % g.seats.length) + k * 70 * g.seats.length, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' });
      });
    });
    place($('#dealer'), dealerSpot(g.button));

    // shared cards
    const before = last.no === g.handNo ? last.board || 0 : 0;
    put($('#board'), [0, 1, 2, 3, 4].map(k => g.board[k] == null ? '<span class="slot"></span>' : A.card(g.board[k], mark(g.board[k]))).join(''));
    if (g.board.length > before && !calm()) [...$('#board').children].slice(before, g.board.length).forEach((c, k) => c.animate([{ transform: 'translateY(-40%) rotateY(90deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, delay: k * 110, easing: 'ease-out', fill: 'backwards' }));
    last = { no: g.handNo, board: g.board.length };

    const inFront = g.seats.reduce((a, s) => a + s.bet, 0), middle = P.potOf(g) - (g.phase === 'done' ? 0 : inFront);
    put($('#pot'), done ? '' : middle > 0 ? `${A.chips(middle)}<span>Pot ${fmt(P.potOf(g))}</span>` : `<span>Pot ${fmt(P.potOf(g))}</span>`);
    put($('#bets'), g.seats.map((s, i) => { const amt = done ? r.won[i] : s.bet; if (!amt) return ''; const [x, y] = betSpot(i); return `<div class="bet" data-i="${i}" style="left:${x}%;top:${y}%">${A.chips(amt)}<span>${fmt(amt)}</span></div>`; }).join(''));
    if (done && !calm()) document.querySelectorAll('.bet').forEach(el => fly(el, $('#board'), true));
    drawCoach(); drawActions();
  }
  function fly(el, from) {
    const a = el.getBoundingClientRect(), b = from.getBoundingClientRect();
    el.animate([{ transform: `translate(-50%,-50%) translate(${b.left + b.width / 2 - a.left - a.width / 2}px,${b.top + b.height / 2 - a.top - a.height / 2}px)`, opacity: 0.4 }, { transform: 'translate(-50%,-50%)', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.2,.8,.3,1)' });
  }
  function gather() { // slide bets into the pot
    if (calm()) return;
    const t = $('#pot').getBoundingClientRect(), host = $('#table'), h = host.getBoundingClientRect();
    document.querySelectorAll('.bet .chips').forEach(c => {
      const a = c.getBoundingClientRect(), k = c.cloneNode(true); k.classList.add('fly');
      k.style.left = a.left - h.left + 'px'; k.style.top = a.top - h.top + 'px'; host.append(k);
      k.animate([{}, { transform: `translate(${t.left + t.width / 2 - a.left}px,${t.top - a.top}px)`, opacity: 0.2 }], { duration: 380, easing: 'ease-in' }).finished.finally(() => k.remove());
    });
  }

  // ---------- Coach ----------
  let more = false;
  function drawCoach() {
    const g = S.g, el = $('#coach'), me = g.seats[ME], mode = S.opts.coach, done = g.phase === 'done', mine = g.phase === 'bet' && g.turn === ME;
    el.classList.toggle('open', more);
    const name = handName(me.cards, g.board), head = (t, x = '') => `<div class="headline"><h2>${t}</h2>${x}</div>`;
    let h;
    if (done) {
      h = head(me.folded ? 'You folded' : name);
      if (mode !== 'off' && S.mine.length) {
        const off = S.mine.filter(m => !m.same);
        h += `<p>${off.length ? `You and the coach agreed on ${S.mine.length - off.length} of ${S.mine.length} choices.` : 'You made the same choices as the coach.'}</p>`;
        h += off.map(m => `<div class="long"><b>${['Before the flop', 'Flop', 'Turn', 'River'][m.street]}: coach says ${lower(m.what)}</b><p class="muted">${m.why}</p></div>`).join('');
        if (off.length) h += `<button class="link" id="mini" type="button" data-a="more">${more ? 'Hide' : 'See what differed'}</button>`;
        h += '<p class="long muted">A good choice can still lose a hand. Judge the choice, not the result.</p>';
      }
    } else if (!mine) {
      h = head(me.folded ? 'You folded this hand' : name) + `<p class="sub">${me.folded ? 'Watch how the others play it.' : g.board.length ? 'Your best hand so far.' : 'Your two cards.'}</p>`;
    } else if (mode === 'off') h = head(name) + '<p class="sub">The coach is off. Turn it on in Settings.</p>';
    else if (mode === 'ask' && !checked) h = head(name, '<button class="btn slim" type="button" data-a="ask">Ask the coach</button>');
    else {
      const v = P.viewFor(g, ME), d = advice, chance = d.eq, outs = B.outs(v), left = 52 - 2 - g.board.length;
      h = head(name) + `<p class="tip">Coach: ${lower(suggest(d.action, v))}</p>`;
      if (d.pct && d.why !== 'odds') { // before the flop: how good are these two cards, and how good must they be here?
        const beat = 1 - d.pct, bar = 1 - d.need;
        h += `<div><div class="meter"><i style="width:${beat * 100}%"></i>${v.canCheck ? '' : `<u style="left:${bar * 100}%"></u>`}</div><div class="key"><span>Beats <b>${pc(beat)}</b> of hands</span>${v.canCheck ? '<span>Free to check</span>' : `<span><b>${pc(bar)}</b> needed here</span>`}</div></div>`;
      } else h += `<div><div class="meter"><i style="width:${chance * 100}%"></i>${v.toCall ? `<u style="left:${d.price * 100}%"></u>` : ''}</div><div class="key"><span><b>${pc(chance)}</b> chance to win</span>${v.toCall ? `<span><b>${pc(d.price)}</b> needed to call</span>` : '<span>Free to check</span>'}</div></div>`;
      h += `<p class="long">${explain(d, v)}</p>`;
      if (outs.length) h += `<div class="long"><b>What the next card could bring</b><ul class="outs">${outs.map(o => `<li><span>${P.CATS[o.cat]}</span><span>${o.cards.length} card${o.cards.length > 1 ? 's' : ''}, ${pc(o.cards.length / left)}</span></li>`).join('')}</ul></div>`;
      h += `<button class="link" id="mini" type="button" data-a="more">${more ? 'Less' : 'Why?'}</button>`;
      h += v.street === 0 && d.why !== 'odds' ? '<p class="foot">The bar compares your two cards with all 169 kinds of starting hand. Past the white line, they are worth playing from this seat.</p>' : '<p class="foot">The chance to win is an estimate. It uses your cards, the table and how others have bet. The coach cannot see hidden cards.</p>';
    }
    put(el, h);
  }

  // ---------- Your move ----------
  const toSlider = (x, L) => L.maxTo === L.minTo ? 1000 : Math.round(1000 * Math.log(x / L.minTo) / Math.log(L.maxTo / L.minTo));
  function fromSlider(p, L) { if (p >= 1000) return L.maxTo; const x = L.minTo * Math.pow(L.maxTo / L.minTo, p / 1000), st = x < 200 ? 5 : x < 1000 ? 10 : 50; return Math.max(L.minTo, Math.min(L.maxTo, Math.round(x / st) * st)); }
  const raiseLabel = (g, L) => raiseTo >= L.maxTo ? `All in ${fmt(L.maxTo)}` : `${g.curBet ? 'Raise to' : 'Bet'} ${fmt(raiseTo)}`;
  function presets(g, L) {
    const pot = P.potOf(g) + L.toCall, f = x => Math.max(L.minTo, Math.min(L.maxTo, Math.round((g.curBet + pot * x) / 5) * 5));
    return [['Smallest', L.minTo], ['Half pot', f(0.5)], ['Pot', f(1)], ['All in', L.maxTo]];
  }
  function drawActions() {
    const g = S.g, el = $('#actions'), done = g.phase === 'done', me = g.seats[ME];
    if (done) {
      const low = me.stack > 0 && me.stack < g.buyIn / 2;
      put(el, `<p class="msg">${resultText(g)}</p><div class="row">${reveal ? '' : '<button class="btn slim" type="button" data-a="reveal">Show all cards</button>'}${low ? `<button class="btn slim" type="button" data-a="top">Refill to ${fmt(g.buyIn)}</button>` : ''}<button class="btn cream" type="button" data-a="next">${me.stack ? 'Next hand' : 'Get more chips'}</button></div>`);
      return;
    }
    if (g.phase !== 'bet' || g.turn !== ME) {
      const e = g.log[g.log.length - 1], t = g.phase === 'bet' ? `${who(g.turn)} is deciding` : e.t === 'street' ? line(e) : P.isRunout(g) ? 'All in. Dealing the rest of the cards' : 'Dealing';
      put(el, `<p class="msg">${t}</p>${me.folded ? '<div class="row"><button class="btn slim" type="button" data-a="skip">Skip to the end</button></div>' : ''}`);
      return;
    }
    const L = P.legal(g), show = S.opts.coach === 'on' || (S.opts.coach === 'ask' && checked), sug = t => show && advice.action.type === t ? ' sug' : '';
    const call = L.canCheck ? 'Check' : L.toCall === me.stack ? `Call all in ${fmt(L.toCall)}` : `Call ${fmt(L.toCall)}`;
    put(el, (L.canRaise ? `<div class="row">${presets(g, L).map(([n, x]) => `<button class="pre" type="button" data-to="${x}">${n}</button>`).join('')}<button class="pre step" type="button" data-step="-1" aria-label="Lower amount">−</button><input class="step" id="amount" type="range" min="0" max="1000" value="${toSlider(raiseTo, L)}" aria-label="Bet size" aria-valuetext="${fmt(raiseTo)}"><button class="pre step" type="button" data-step="1" aria-label="Higher amount">+</button></div><div class="row only-phone"><input id="amount2" type="range" min="0" max="1000" value="${toSlider(raiseTo, L)}" aria-label="Bet size" aria-valuetext="${fmt(raiseTo)}"></div>` : '') +
      `<div class="row"><button class="btn${sug('fold')}" type="button" data-a="fold">Fold</button><button class="btn cream${sug('call')}" type="button" data-a="call">${call}</button>${L.canRaise ? `<button class="btn red${sug('raise')}" type="button" data-a="raise" id="b-raise">${raiseLabel(g, L)}</button>` : ''}</div>`);
  }
  function setRaise(x) {
    const g = S.g; if (g.phase !== 'bet' || g.turn !== ME) return; const L = P.legal(g); if (!L.canRaise) return;
    raiseTo = Math.max(L.minTo, Math.min(L.maxTo, Math.round(x)));
    $('#b-raise').textContent = raiseLabel(g, L);
    for (const s of ['#amount', '#amount2']) { const i = $(s); if (document.activeElement !== i) i.value = toSlider(raiseTo, L); i.setAttribute('aria-valuetext', fmt(raiseTo)); }
    $('#actions')._h = null;
  }
  $('#actions').addEventListener('input', e => { if (e.target.type === 'range') setRaise(fromSlider(+e.target.value, P.legal(S.g))); });
  $('#app').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || paused) return;
    if (b.dataset.to) return setRaise(+b.dataset.to);
    if (b.dataset.step) return setRaise(raiseTo + b.dataset.step * S.g.bb);
    if (b.dataset.p) return about(+b.dataset.p);
    act(b.dataset.a);
  });
  function act(a) {
    const g = S.g; if (!g || paused) return; const mine = g.phase === 'bet' && g.turn === ME;
    if (a === 'fold' && mine) {
      if (P.legal(g).canCheck) return note('Check instead?', 'Checking is free, so there is no reason to fold here.', [['Check', () => myMove({ type: 'call' })], ['Fold anyway', () => myMove({ type: 'fold' })]]);
      myMove({ type: 'fold' });
    }
    if (a === 'call' && mine) myMove({ type: 'call' });
    if (a === 'raise' && mine && P.legal(g).canRaise) myMove({ type: 'raise', to: raiseTo });
    if (a === 'next' && g.phase === 'done') next();
    if (a === 'skip' && g.seats[ME].folded && g.phase !== 'done') { fast = true; go(); }
    if (a === 'reveal' && g.phase === 'done') { clearTimeout(timer); reveal = true; draw(); }
    if (a === 'top' && g.phase === 'done') { g.seats[ME].stack = Math.max(g.seats[ME].stack, g.buyIn); save(); draw(); }
    if (a === 'ask' && mine) { checked = true; draw(); }
    if (a === 'more') { more = !more; drawCoach(); size(); draw(); }
  }
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || document.querySelector('dialog[open]') || !S.g) return;
    const k = e.key.toLowerCase();
    if (k === 'f') act('fold'); else if (k === 'c') act('call'); else if (k === 'r') act('raise'); else if (k === 'n') act('next');
    else if ('1234'.includes(k)) $('#actions').querySelectorAll('[data-to]')[k - 1]?.click();
  });

  // ---------- Windows ----------
  const show = d => { if (!d.open) d.showModal(); d.querySelector('.body')?.scrollTo(0, 0); };
  document.querySelectorAll('dialog').forEach(d => {
    d.addEventListener('click', e => { if (e.target.closest('.x') || (e.target === d && d.id !== 'd-start' && d.id !== 'd-note')) d.close(); });
    d.addEventListener('close', () => { if (S.g && S.g.phase === 'done') go(); });
  });
  $('#d-start').addEventListener('cancel', e => { if (!S.g) e.preventDefault(); });
  $('#d-note').addEventListener('cancel', e => { if (paused) e.preventDefault(); });
  const top = t => `<div class="top"><h2>${t}</h2><button class="x" type="button">Close</button></div>`;
  function note(title, text, buttons) {
    const d = $('#d-note');
    d.innerHTML = `<div class="note"><h2></h2><p></p><div class="row">${buttons.map((b, i) => `<button class="btn ${i ? '' : 'cream'}" type="button"></button>`).join('')}</div></div>`;
    d.querySelector('h2').textContent = title; d.querySelector('p').textContent = text;
    d.querySelectorAll('.btn').forEach((b, i) => { b.textContent = buttons[i][0]; b.onclick = () => { d.close(); buttons[i][1]?.(); }; });
    show(d);
  }
  const broke = () => note('Out of chips', `It happens to everyone. Take another ${fmt(S.g.buyIn)} and keep playing. They are free, and your results still count the chips you lost.`, [[`Take ${fmt(S.g.buyIn)}`, deal]]);
  function about(i) {
    const s = S.g.seats[i], p = B.PEOPLE.find(x => x.name === s.name);
    note(s.name, `${p.about} ${s.name} plays by the same rules as you and never sees your cards.`, [['Close', null]]);
  }

  const seg = (id, label, list, now) => `<fieldset><legend>${label}</legend><div class="seg">${list.map(([v, t]) => `<label><input type="radio" name="${id}" id="${id}-${v}" value="${v}"${String(v) === String(now) ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>`;
  const LEVEL = ['level', 'How good are they?', [['easy', 'Easygoing'], ['medium', 'Solid'], ['hard', 'Tough']]], RIVALS = ['rivals', 'Opponents', [1, 2, 3, 4, 5].map(x => [x, x])];
  const COACH = ['coach', 'Coach', [['on', 'Always on'], ['ask', 'When I ask'], ['off', 'Off']]];
  function change(e) {
    const { name, value } = e.target; if (!(name in S.opts)) return;
    const was = S.opts[name];
    S.opts[name] = typeof was === 'number' ? +value : typeof was === 'boolean' ? value === 'true' : value;
    save(); if (S.g) draw();
  }
  function start() {
    const d = $('#d-start'), c = r => A.card(48 + r);
    d.innerHTML = `<div class="start"><div class="poster"><div class="fan">${A.card(11 * 4 + 3)}${A.card(10 * 4 + 2)}${A.card(9 * 4)}${A.card(12 * 4 + 1)}</div></div><div class="body"><h2 id="t-start">Poker Night</h2><p>Texas Hold'em against computer players, with a coach beside you. The chips are free.</p>${seg(...RIVALS, S.opts.rivals)}${seg(...LEVEL, S.opts.level)}${seg(...COACH, S.opts.coach)}<div class="row"><button class="btn red" type="button" id="b-start">Deal me in</button><button class="btn slim" type="button" id="b-how">How to play</button></div></div></div>`;
    d.onchange = change; $('#b-start').onclick = () => { d.close(); navigator.storage?.persist?.().catch(() => {}); newTable(); }; $('#b-how').onclick = () => learn('play');
    show(d); $('#b-start').focus();
  }
  function settings() {
    const d = $('#d-settings'), o = S.opts;
    d.innerHTML = top('Settings') + `<div class="body">${seg(...COACH, o.coach)}${seg(...LEVEL, o.level)}${seg('speed', 'Speed', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']], o.speed)}${seg('auto', 'Next hand', [[false, 'Wait for me'], [true, 'Deal by itself']], o.auto)}${seg('sound', 'Sound', [[true, 'On'], [false, 'Off']], o.sound)}${seg('four', 'Suit colours', [[false, 'Two colours'], [true, 'Four colours']], o.four)}${seg('felt', 'Table', [['green', 'Green'], ['claret', 'Claret'], ['navy', 'Navy']], o.felt)}<h3>New table</h3>${seg(...RIVALS, o.rivals)}${seg('chips', 'Starting chips', [[1000, '1,000'], [2000, '2,000'], [4000, '4,000']], o.chips)}<p class="muted">You get new opponents and fresh chips. Your results are kept. A hand in progress is cancelled.</p><div class="row" style="margin-top:12px"><button class="btn red" type="button" id="b-new">Start new table</button></div><p class="muted" style="margin-top:18px">${saveOK ? 'Your game saves by itself on this device.' : 'This browser is blocking saved data, so your game will be lost when you close it.'}</p></div>`;
    d.onchange = change; $('#b-new').onclick = () => { d.close(); newTable(); };
    show(d);
  }

  function tabs(d, title, list, now, pick) {
    d.innerHTML = top(title) + `<div class="tabs" role="tablist">${list.map(([k, t]) => `<button type="button" role="tab" aria-selected="${k === now}" data-t="${k}">${t}</button>`).join('')}</div><div class="body" role="tabpanel"></div>`;
    d.querySelectorAll('[data-t]').forEach(b => { b.onclick = () => { pick(b.dataset.t); d.querySelector('[aria-selected=true]').focus(); }; });
    d.querySelector('[aria-selected=true]').scrollIntoView({ inline: 'nearest', block: 'nearest' });
    return d.querySelector('.body');
  }
  const cards = s => `<span class="cards">${s.split(' ').map(x => A.card('23456789TJQKA'.indexOf(x[0]) * 4 + 'cdhs'.indexOf(x[1]))).join('')}</span>`;
  const RANKING = [['Straight flush', 'Five in a row, all one suit. Ace high is a royal flush.', '9h 8h 7h 6h 5h', '1 in 3,217'], ['Four of a kind', 'All four of one number or face.', 'Qs Qh Qd Qc 4s', '1 in 595'], ['Full house', 'Three of one and two of another.', 'Ks Kh Kd 7c 7h', '1 in 39'], ['Flush', 'Five of one suit, any order.', 'As Js 8s 6s 2s', '1 in 33'], ['Straight', 'Five in a row, mixed suits.', 'Tc 9d 8s 7h 6c', '1 in 22'], ['Three of a kind', 'Three of one number or face.', '8s 8h 8d Kc 3h', '1 in 21'], ['Two pair', 'Two pairs. The higher pair counts first.', 'Js Jd 5h 5c As', '1 in 4'], ['Pair', 'Two alike. The most common hand.', 'Ah Ad 9c 6s 3d', '4 in 9'], ['High card', 'Nothing matches, so the highest card counts.', 'As Qd 9h 6c 3s', '1 in 6']];
  const WORDS = [['Blinds', 'Forced bets from the two players left of the dealer button, so there is always something to win.'], ['Button', 'The dealer disc. It moves one seat every hand. The player on it acts last after the flop, which is a big advantage.'], ['Check', 'Stay in without betting, when nobody has bet yet.'], ['Call', 'Match the current bet.'], ['Raise', 'Make the current bet bigger. It must go up by at least as much as the last raise did.'], ['Fold', 'Give up your cards and any chips you already put in.'], ['Flop, turn, river', 'The shared cards: first three together, then one, then one more.'], ['Pot odds', 'The price of a call compared with the pot. Calling 50 to win 150 costs a quarter of the final 200, so you need to win 25% of the time.'], ['Outs', 'Cards still unseen that would improve your hand.'], ['Draw', 'A hand that is one card short, such as four of one suit.'], ['Kicker', 'The side card that breaks a tie. A pair of aces with a king beats a pair of aces with a nine.'], ['All in', 'Betting everything you have. You can only win from each player as much as you put in.'], ['Side pot', 'Extra chips that a player who is all in cannot win, because they could not match them.'], ['Bluff', 'A bet with a weak hand, hoping everyone folds.'], ['Showdown', 'Everyone left turns over their cards and the best hand wins.'], ['Unmatched chips', 'If nobody can match all of a bet, the extra part goes back to the bettor.']];
  function learn(t = 'play') {
    const el = tabs($('#d-learn'), 'Learn', [['play', 'How to play'], ['ranks', 'Hand rankings'], ['starts', 'Starting hands'], ['words', 'Poker words']], t, learn);
    if (t === 'play') el.innerHTML = `<h3>The goal</h3><p>Win the pot, the chips in the middle. You win it by having the best hand at the end, or by betting so that everyone else folds.</p><h3>Your cards</h3><p>You get two cards only you can see. Up to five shared cards are dealt face up. Your hand is the best five out of those seven.</p><h3>A hand, step by step</h3><p>There are up to four rounds of betting: after your two cards, after three shared cards (the flop), after a fourth (the turn) and after a fifth (the river).</p><p>On your turn you can fold, check if nobody has bet, call to match a bet, or raise. A round ends when everyone left has put in the same amount.</p><h3>Playing well as a beginner</h3><p>Fold most hands before the flop. Play more of them when you act late, because you have seen what others did.</p><p>When you do play, raise rather than call. When you face a bet, compare your chance to win with the price of the call.</p><p>The coach draws this as a gold bar and a white line. Before the flop the bar is how good your two cards are, and the line is how good they need to be from your seat. After the flop the bar is your chance to win, and the line is what a call needs. If the bar passes the line, playing on gains chips over time.</p><p>Good choices lose often. Over hundreds of hands they come out ahead.</p><h3>On a keyboard</h3><p>F folds, C checks or calls, R raises, 1 to 4 pick a bet size and N deals the next hand.</p>`;
    if (t === 'ranks') el.innerHTML = `<p class="muted">Best at the top. The odds are for your best hand out of all seven cards.</p><ul class="ranks">${RANKING.map(r => `<li><span><b>${r[0]}</b>${r[1]} <small>About ${r[3]}.</small></span>${cards(r[2])}</li>`).join('')}</ul>`;
    if (t === 'starts') {
      const R = 'AKQJT98765432', me = S.g && S.g.seats[ME].cards, now = me && me.length ? B.key(...me) : '';
      let h = ''; for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) { const k = i === j ? R[i] + R[i] : i < j ? R[i] + R[j] + 's' : R[j] + R[i] + 'o', p = B.pct[k]; h += `<span class="${p <= 0.08 ? 'g1' : p <= 0.2 ? 'g2' : p <= 0.42 ? 'g3' : ''}${k === now ? ' now' : ''}">${k.slice(0, 2)}</span>`; }
      el.innerHTML = `<p>Above the diagonal both cards share a suit. Below it they do not. T means ten.${now ? ' Your cards have the white outline.' : ''}</p><div class="grid13">${h}</div><div class="legend"><span><i style="background:#d8412f"></i>Raise from any seat</span><span><i style="background:#e59b3c"></i>Raise from most seats</span><span><i style="background:#f1dcae"></i>Raise only near the button</span><span><i style="background:#40282b"></i>Usually fold</span></div><p class="muted" style="margin-top:12px">This is for when nobody has raised yet. After a raise, play fewer hands. The order comes from simulated win rates at this game's own table.</p>`;
    }
    if (t === 'words') el.innerHTML = `<dl>${WORDS.map(w => `<dt>${w[0]}</dt><dd>${w[1]}</dd>`).join('')}</dl>`;
    show($('#d-learn'));
  }

  // ---------- Results and fairness ----------
  function results(t = 'sum') {
    const s = S.stats, el = tabs($('#d-stats'), 'Results', [['sum', 'Summary'], ['past', 'Past hands'], ['fair', 'Fair play']], t, results), rate = (a, b) => b ? pc(a / b) : 'None yet';
    if (t === 'sum') {
      el.innerHTML = `<div class="figs"><div><b class="${s.net < 0 ? 'down-n' : s.net > 0 ? 'up-n' : ''}">${sign(s.net)}</b><span>Chips won or lost</span></div><div><b>${fmt(s.hands)}</b><span>Hands finished</span></div><div><b>${rate(s.won, s.hands)}</b><span>Hands won</span></div><div><b>${rate(s.vpip, s.hands)}</b><span>Hands you chose to play. Good players: 20 to 30% at a full table</span></div><div><b>${rate(s.sdWon, s.showdowns)}</b><span>Showdowns won</span></div><div><b>${rate(s.agreed, s.asked)}</b><span>Choices that matched the coach</span></div></div>${s.line.length > 2 ? `<svg class="plot" id="plot" role="img" aria-label="Chips won or lost over time, now ${sign(s.net)}"></svg><p class="muted">Chips won or lost, from your first hand to now. Swings are normal.</p>` : '<p class="muted" style="margin-top:20px">Play a few hands and a chart of your chips appears here.</p>'}`;
      show($('#d-stats')); const svg = $('#plot');
      if (svg) { const w = svg.clientWidth, h = 150, hi = Math.max(0, ...s.line), lo = Math.min(0, ...s.line), y = v => 8 + (hi - v) / (hi - lo || 1) * (h - 16), pt = s.line.map((v, i) => `${(i / (s.line.length - 1) * w).toFixed(1)},${y(v).toFixed(1)}`); svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.innerHTML = `<path d="M0 ${y(0)}H${w}" stroke="#7a5b5d" stroke-dasharray="4 5"/><polyline points="${pt.join(' ')}" fill="none" stroke="#dcb165" stroke-width="2.500" stroke-linejoin="round"/>`; }
    }
    if (t === 'past') {
      el.innerHTML = S.past.length ? `<p class="muted">${S.past.length === 1 ? 'Your last hand' : `Your last ${S.past.length} hands`}. Open one to see every card and move.</p>` + S.past.map(h => `<details><summary><span class="cards">${h.hole.map(c => A.card(c)).join('')}<span class="gap"></span>${h.board.map(c => A.card(c)).join('')}</span><b class="${h.net > 0 ? 'up-n' : h.net < 0 ? 'down-n' : ''}">${sign(h.net)}</b></summary><p>${h.end}</p><p class="muted">Everyone's cards: ${h.all.map(x => `${x.name} ${x.cards.map(cardText).join(' ')}${x.folded ? ' (folded)' : ''}`).join(', ')}</p><ol>${h.text.map(x => `<li>${x}</li>`).join('')}</ol></details>`).join('') : '<p>No finished hands yet.</p>';
    }
    if (t === 'fair') {
      const n = s.hands, row = (a, x, e) => `<tr><td>${a}</td><td>${n ? (x / n * 100).toFixed(1) + '%' : 'None yet'}</td><td>${e}%</td></tr>`;
      el.innerHTML = `<h3>How the cards are dealt</h3><p>Every hand uses a full 52-card deck, shuffled with your device's secure random numbers. The order is fixed before anyone acts and never changes with your bets, your chips or your results.</p><p>Computer players decide from their own cards, the shared cards and the betting. They are never given yours. After any hand, press Show all cards to look at what everyone held.</p><h3>Your cards so far</h3><table><thead><tr><th>Two cards</th><th>You got</th><th>Real odds</th></tr></thead><tbody>${row('A pair', s.pairs, '5.9')}${row('Same suit', s.suited, '23.5')}${row('Neither', s.off, '70.6')}</tbody></table><p class="muted" style="margin-top:8px">These numbers jump around at first and settle over hundreds of hands.</p><h3>Test the deck yourself</h3><p>This deals 200,000 hands with the same shuffle and compares them with the known odds.</p><button class="btn cream" type="button" id="b-test" style="margin-top:12px">Deal 200,000 hands</button><div id="test"></div>`;
      $('#b-test').onclick = fairTest;
    }
    show($('#d-stats'));
  }
  async function fairTest() {
    const b = $('#b-test'), out = $('#test'), N = 200000, got = Array(9).fill(0), seat = [0, 0, 0, 0]; b.disabled = true;
    for (let i = 0; i < N;) {
      for (let k = 0; k < 4000; k++, i++) {
        const d = P.shuffledDeck(), bd = d.slice(8, 13), sc = [0, 2, 4, 6].map(j => P.evaluate([d[j], d[j + 1]], bd)), m = Math.max(...sc), w = sc.filter(x => x === m).length;
        got[P.category(sc[0])]++; sc.forEach((x, j) => { if (x === m) seat[j] += 1 / w; });
      }
      b.textContent = `Dealt ${fmt(i)}`; await new Promise(r => setTimeout(r));
      if (!b.isConnected) return;
    }
    const real = [17.4119, 43.8225, 23.4955, 4.8299, 4.6194, 3.0255, 2.5961, 0.1681, 0.0311];
    b.disabled = false; b.textContent = 'Deal another 200,000';
    out.innerHTML = `<table><thead><tr><th>Best hand of seven cards</th><th>Dealt</th><th>Real odds</th></tr></thead><tbody>${real.map((r, i) => `<tr><td>${P.CATS[i]}</td><td>${(got[i] / N * 100).toFixed(2)}%</td><td>${r.toFixed(2)}%</td></tr>`).reverse().join('')}</tbody></table><table><thead><tr><th>Four players, nobody folds</th><th>Won</th><th>Fair share</th></tr></thead><tbody>${seat.map((x, i) => `<tr><td>Seat ${i + 1}</td><td>${(x / N * 100).toFixed(1)}%</td><td>25.0%</td></tr>`).join('')}</tbody></table>`;
  }
  $('#b-learn').onclick = () => learn(); $('#b-stats').onclick = () => results(); $('#b-settings').onclick = settings;

  // ---------- Start ----------
  new ResizeObserver(() => { size(); if (S.g) draw(); }).observe($('#table'));
  addEventListener('storage', e => { // the same game was opened in another tab
    if (e.key !== KEY || paused) return;
    paused = true; clearTimeout(timer); document.querySelectorAll('dialog[open]').forEach(d => d.close());
    note('Open in another tab', 'The game is running in another tab. Play there, or continue here instead.', [['Continue here', () => location.reload()]]);
  });
  load(); size();
  if (S.g) { draw(); go(); } else start();
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
