/* The screen: draws the table, takes the player's moves, runs the hand, saves after every step. */
(function () {
  'use strict';
  const { Poker: P, Brain: B, Art: A, Review: V, Lessons: T, Spots: H } = window;
  const $ = s => document.querySelector(s);
  const KEY = 'poker-night-v1', ME = 0;
  const fmt = x => Math.abs(x).toLocaleString('en-US'), sign = x => (x > 0 ? '+' : x < 0 ? '−' : '') + fmt(x);
  const pc = x => { const v = Math.round(x * 100); return v === 0 && x > 0 ? 'under 1%' : v === 100 && x < 1 ? 'over 99%' : v + '%'; };
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const nth = n => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');
  const cap = s => s[0].toUpperCase() + s.slice(1);

  // ---------- Saved state ----------
  // Review.clean fills in anything an older save does not have and drops anything damaged.
  let S = V.clean({});
  function load() { try { S = V.clean(JSON.parse(localStorage.getItem(KEY))); } catch { /* unreadable or blocked storage: start fresh */ } }
  const today = () => V.dayKey(), daily = () => replay && replay.day, playing = () => daily() && S.g && S.g.phase !== 'done';
  const saved = () => replay ? { ...S, g: replay.live.g, mine: replay.live.mine, daily: daily() ? { ...S.daily, g: playing() ? S.g : null, mine: playing() ? S.mine : [] } : S.daily } : S;
  let saveOK = true, paused = false;
  // While a finished hand is replayed, S.g is that replay and the real table waits in replay.live, which is what gets saved.
  let replay = null, net = null; // net: the connection while at an online table
  let changed = () => {}; // tells the online save that there is something new
  function save() { if (paused) return; changed(); try { localStorage.setItem(KEY, JSON.stringify(saved())); saveOK = true; } catch { saveOK = false; } }

  // ---------- Sound (made on the device, no files) ----------
  // Phones only let sound start from a finished tap (touchend or click), and can stop it again
  // after a call or a switch to another app, so every tap checks that it is still running.
  // An open microphone moves a phone or computer into call mode, where ordinary page sound can go quiet or silent while voices
  // stay clear. So during a call a new engine is made, a little louder, and it plays the way the voices do: as a live stream.
  let ac = null, out = null, asked = 0, queued = null, stream = null, clock0 = -1;
  function stopEngine() { if (ac) { ac.onstatechange = null; ac.close().catch(() => {}); } if (stream) { stream.pause(); stream.srcObject = null; } ac = stream = null; clock0 = -1; }
  function wake(renew) {
    if (!S.opts.sound) return;
    try {
      // iPhones sometimes leave a sound engine stuck: if it ignored an earlier tap, start a new one.
      // One that says it runs while its clock stands still is stuck too.
      if (ac && (renew === true || ac.state === 'closed' || (ac.state !== 'running' && asked && Date.now() - asked > 1200) || (ac.state === 'running' && ac.currentTime === clock0))) stopEngine();
      if (!ac) {
        ac = new (window.AudioContext || window.webkitAudioContext)(); asked = 0;
        const limit = ac.createDynamicsCompressor(); limit.threshold.value = -14; limit.ratio.value = 6; limit.attack.value = 0.004; limit.release.value = 0.2;
        out = ac.createGain(); out.gain.value = 1.5; out.connect(limit);
        if (voice && voice.track && ac.createMediaStreamDestination) {
          const mine = ac, to = ac.createMediaStreamDestination(), el = stream = document.createElement('audio'); out.gain.value = 2.6; limit.connect(to); el.setAttribute('playsinline', ''); el.srcObject = to.stream;
          el.play().catch(() => { if (ac === mine && stream === el) { stream = null; limit.disconnect(); limit.connect(mine.destination); } });
        } else limit.connect(ac.destination);
        ac.onstatechange = flush; loadClips();
      }
      if (ac.state !== 'running') { asked ||= Date.now(); ac.resume().then(flush, () => {}); } else { asked = 0; const mine = ac, t = ac.currentTime; setTimeout(() => { if (ac === mine && ac.state === 'running') clock0 = ac.currentTime === t ? t : -1; }, 400); }
      if (stream && stream.paused) stream.play().catch(() => {});
    } catch { /* no sound here */ }
  }
  function flush() { // play what was asked for while the engine was starting
    if (!ac || ac.state !== 'running' || !clips.tap) return;
    asked = 0; const q = queued; queued = null; if (q && Date.now() - q.at < 1500) sound(q.k, q.n);
  }
  for (const t of ['touchend', 'click', 'keydown']) addEventListener(t, () => wake(), { capture: true, passive: true });
  // Recorded cards and clay chips (sounds.js), kept soft: every play varies a little so it never sounds mechanical.
  const clips = {};
  function loadClips() {
    for (const k in window.SOUNDS) { const b = Uint8Array.from(atob(window.SOUNDS[k]), c => c.charCodeAt(0)); ac.decodeAudioData(b.buffer, x => { clips[k] = x; if (Object.keys(clips).length === Object.keys(window.SOUNDS).length) flush(); }, () => {}); }
  }
  function clip(k, at = 0, vol = 1) {
    if (!clips[k]) return;
    const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = clips[k]; s.playbackRate.value = 0.95 + Math.random() * 0.1; g.gain.value = vol * (0.85 + Math.random() * 0.3);
    s.connect(g).connect(out); s.start(ac.currentTime + at);
  }
  const any = (...a) => a[Math.floor(Math.random() * a.length)], slide = () => any('slide1', 'slide2', 'slide3');
  function sound(k, n = 1) {
    if (!S.opts.sound || !ac || document.hidden) return;
    if (ac.state !== 'running' || !clips.tap) { queued = { k, n, at: Date.now() }; return; }
    if (k === 'deal') for (let i = 0; i < 4; i++) clip(slide(), i * 0.17, 0.8);
    if (k === 'card') for (let i = 0; i < n; i++) clip(slide(), i * 0.16);
    if (k === 'chip') { clip(any('chip1', 'chip3'), 0, 0.9); clip('chip2', 0.09, 0.7); }
    if (k === 'check') { clip('tap', 0, 0.8); clip('tap', 0.17, 0.6); }
    if (k === 'fold') clip('fold', 0, 0.8);
    if (k === 'win') clip('win');
  }

  // ---------- Hand flow ----------
  let timer = 0, fast = false, advice = null, raiseTo = 0, reveal = false, checked = false;
  const speeds = { slow: 1.7, normal: 1, fast: 0.45 };
  const wait = (ms, fn) => { clearTimeout(timer); timer = setTimeout(fn, fast ? 60 : ms * speeds[S.opts.speed]); };

  function newTable() {
    const names = B.PEOPLE.map(p => p.name);
    for (let i = names.length - 1; i > 0; i--) { const j = P.randomInt(i + 1); [names[i], names[j]] = [names[j], names[i]]; }
    const tour = S.opts.mode === 'tour';
    S.g = P.newTable(['You', ...names.slice(0, S.opts.rivals)], { buyIn: tour ? 1500 : S.opts.chips });
    if (tour) { S.g.tour = { size: S.g.seats.length }; S.g.seats.forEach((s, i) => { s.pos = i; }); }
    deal();
  }
  function deal() {
    clearTimeout(timer);
    if (!S.g.tour) S.g.seats.forEach(s => { if (s.stack === 0) s.stack = S.g.buyIn; });
    V.begin(S.g, S.opts.level);
    S.mine = []; fast = false; reveal = false; advice = null;
    sound('deal'); save(); draw(true); go();
  }
  function go() {
    clearTimeout(timer);
    const g = S.g;
    if (paused || !g || net) return; // online, the server moves the hand along
    if (g.phase === 'bet' && g.turn === ME) {
      draw(); return;
    }
    if (g.phase === 'bet') {
      wait(650 + Math.random() * 600, () => {
        const i = g.turn, v = P.viewFor(g, i), level = daily() ? 'medium' : replay ? replay.h.rec.level : S.opts.level; let st = B.styleFor(g.seats[i].name, level);
        if (!replay && S.opts.adapt && level !== 'easy') st = V.adapt(st, S.me, v);
        const luck = daily() ? V.dice(`${S.daily.day}|${S.daily.pts.length}|${g.rec.acts.length}`) : undefined, d = B.decide(v, st, luck, luck);
        move(d.action);
      });
    } else if (g.phase === 'next') wait(P.isRunout(g) && g.street < 3 ? 1300 : 750, () => {
      gather(); const seen = g.board.length; P.step(g); sound(g.phase === 'done' ? (g.result.won[ME] ? 'win' : 'chip') : 'card', g.board.length - seen);
      if (g.phase === 'done') { if (daily()) dailyDone(); else if (!replay) record(); }
      save(); draw(); go();
    });
    else if (S.opts.auto && !replay && !document.querySelector('dialog[open]')) wait(4200, () => { if (S.opts.auto && S.g === g && g.phase === 'done' && !document.querySelector('dialog[open]')) next(); });
  }
  function move(action) {
    const g = S.g, i = g.turn;
    V.note(g, action); P.act(g, action);
    const e = g.log.filter(x => x.seat === i && x.t !== 'back').pop();
    sound(e.t === 'fold' ? 'fold' : e.t === 'check' ? 'check' : 'chip');
    $('#say').textContent = line(e);
    save(); draw(); go();
  }
  function myMove(action) {
    const g = S.g; if (paused || g.phase !== 'bet' || g.turn !== ME) return;
    if (net) { if (net.sent) return; net.sent = true; sendNet({ t: 'act', a: action, seen: g.log.length }); return draw(); }
    const did = action.type, best = advice.action.type;
    const v = P.viewFor(g, ME), cost = V.cost(v, advice, action), grade = did === best && cost < g.bb * 3 ? 0 : V.grade(cost, g.bb);
    S.mine.push({ street: g.street, did, best, same: did === best, why: explain(advice, v), what: suggest(advice.action, v), mine: suggest(action, v), cost, grade });
    if ((!replay && coach() !== 'on' && !checked) || daily()) V.rate(S.skill, grade ? cost / g.bb : 0); // only choices made without help count
    if (!replay || daily()) S.choices.push([g.street ? 1 : 0, best, did, v.toCall ? 1 : 0, grade ? Math.round(cost / g.bb * 10) / 10 : 0]);
    if (S.choices.length > 400) S.choices.shift();
    advice = null; move(action);
  }
  function next() {
    if (S.g.phase !== 'done') return;
    if (daily()) return S.daily.pts.length < V.DAY_HANDS ? dailyHand() : (leave(), drill('daily'));
    if (replay) return leave();
    if (S.g.tour) {
      const size = S.g.seats.length, place = V.settle(S.g);
      if (place) return finished(place);
      deal();
      if (S.g.seats.length < size) $('#say').textContent = `${S.g.seats.length} players left. Blinds ${S.g.sb} and ${S.g.bb}`;
      return;
    }
    if (S.g.seats[ME].stack === 0) return broke();
    deal();
  }
  function record() {
    const g = S.g, r = g.result, s = S.stats, me = g.seats[ME], net = r.net[ME], h = me.cards;
    s.hands++; if (r.won[ME]) s.won++;
    if (!g.tour) { s.net += net; if (net > 0) s.best = Math.max(s.best, net); }
    if (g.log.some(e => e.seat === ME && e.street === 0 && (e.t === 'call' || e.t === 'raise'))) s.vpip++;
    if (r.showdown && !me.folded) { s.showdowns++; if (r.won[ME]) s.sdWon++; }
    s.asked += S.mine.length; s.agreed += S.mine.filter(x => x.same).length;
    if (h[0] >> 2 === h[1] >> 2) s.pairs++; else if ((h[0] & 3) === (h[1] & 3)) s.suited++; else s.off++;
    s.judged += S.mine.length; s.lost += S.mine.reduce((a, m) => a + (m.grade ? m.cost : 0), 0);
    if (!g.tour && s.hands % s.every === 0) s.line.push(s.net);
    g.seats.forEach((x, i) => { if (i !== ME) V.watch(S.reads[`${x.name}|${S.opts.level}`] ||= V.newRead(), g, i); });
    if (s.line.length > 400) { s.line = s.line.filter((_, i) => i % 2 === 0); s.every *= 2; }
    V.learn(S.me, g); keep(net);
  }
  function keep(net) { // in Past hands
    const g = S.g, h = g.seats[ME].cards;
    S.past.unshift({ net, tour: !!g.tour, ...(daily() ? { daily: true } : {}), moves: S.mine, ...(g.rec ? { rec: g.rec } : {}), hole: h, board: g.board, text: g.log.map(e => line(e)), all: g.seats.map(x => ({ name: x.name, cards: x.cards, folded: x.folded })), end: resultText(g) });
    S.past.length = Math.min(S.past.length, 40);
  }

  // ---------- Replaying a finished hand ----------
  function startReplay(h, k) {
    clearTimeout(timer); document.querySelectorAll('dialog[open]').forEach(d => d.close()); clearTimeout(timer);
    replay = { h, k, live: replay ? replay.live : { g: S.g, mine: S.mine } };
    S.g = V.rebuild(h.rec, k); S.mine = []; advice = null; fast = false; reveal = false; more = false; last = {};
    draw(); go(); $('#say').textContent = `Replay. ${WHEN[S.g.street]}. First time you chose ${lower(h.moves[k].mine || h.moves[k].did)}`;
  }
  function leave() {
    if (!replay) return; clearTimeout(timer); if (net) return leaveTable();
    if (daily()) Object.assign(S.daily, saved().daily);
    S.g = replay.live.g; S.mine = replay.live.mine; replay = null; advice = null; fast = false; reveal = false; last = {};
    save(); if (S.g) { last = { no: S.g.handNo, board: S.g.board.length }; draw(); go(); } else { draw(); start(); }
  }

  // ---------- Daily challenge ----------
  const coach = () => daily() || net ? 'off' : S.opts.coach; // the coach stays quiet during the challenge
  function startDaily() {
    clearTimeout(timer);
    if (S.daily.day !== today()) Object.assign(S.daily, { day: today(), pts: [], g: null, mine: [] });
    if (S.daily.pts.length >= V.DAY_HANDS) return drill('daily');
    const live = { g: S.g, mine: S.mine }, g = S.daily.g, mine = S.daily.mine; replay = { day: true, live };
    if (g) { S.g = g; S.mine = mine; } else dailyHand();
    advice = null; fast = false; reveal = false; more = false; last = {};
    document.querySelectorAll('dialog[open]').forEach(d => d.close()); if (g) draw(); go();
  }
  function dailyHand() {
    clearTimeout(timer); S.g = V.dailyHand(S.daily.day, S.daily.pts.length); S.mine = []; advice = null; fast = false; reveal = false; last = {};
    sound('deal'); save(); draw(true); go();
  }
  function dailyDone() { V.dailyScore(S.daily, S.mine); keep(S.g.result.net[ME]); }

  // ---------- Words ----------
  let table = null; // the table the words are about: the live one, or a practice hand
  const who = i => (table || S.g).seats[i].name, you = i => i === ME;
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
  const sum = a => a.reduce((x, y) => x + y, 0), lower = s => s[0].toLowerCase() + s.slice(1);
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
    if (a.type === 'call') return v.canCheck ? 'Check' : v.toCall >= v.players[v.seat].stack ? `Call all in, ${fmt(v.toCall)}` : `Call ${fmt(v.toCall)}`;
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
    const e = pc(d.eq), ab = /^(under|over)/.test(e) ? '' : 'about ', need = pc(d.price);
    if (v.canCheck) {
      if (t === 'raise') return `You win ${ab}${e} of the time from here. Bet so weaker hands ${v.street < 3 ? 'pay to see more cards' : 'can call and pay you'}.`;
      if (d.why === 'trap') return `You win ${ab}${e} of the time. Betting is also fine, but checking may tempt someone to bluff.`;
      return d.draw && v.street < 3 ? `${cap(ab + e)} to win for now, with cards that could complete a strong hand. Checking lets you see the next one free.` : `${cap(ab + e)} to win. Better hands would call a bet and worse ones would fold, so check for free.`;
    }
    if (t === 'fold') return `Calling needs to win at least ${need} of the time to break even. You win ${ab}${e}, so it loses chips in the long run.`;
    if (t === 'raise') return `You win ${ab}${e} of the time, well above the ${need} a call needs. Raise while weaker hands may still pay.`;
    return d.eq > d.price ? `You win ${ab}${e} of the time and only need ${need} to break even, so calling gains chips in the long run.` : `It is close: ${e} against the ${need} you need. Your draw can win extra chips later if it hits, so a call is fine.`;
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
  const spot = i => i === ME ? [50, 99] : SPOTS[tall ? 'tall' : 'wide'][S.g.tour ? S.g.tour.size : S.g.seats.length][(S.g.tour ? S.g.seats[i].pos : i) - 1];
  function betSpot(i) {
    if (i === ME) return [50, 61];
    const [x, y] = spot(i), side = !tall && (x < 15 || x > 85);
    if (tall) return y > 50 ? [x < 50 ? 29 : 71, 60] : x === 50 ? [50, 26] : [x < 50 ? 34 : 65, y + 4];
    return side ? [x < 50 ? ($('#table').clientWidth < 560 ? 26 : 20.5) : ($('#table').clientWidth < 560 ? 74 : 79.5), y + 1] : x === 50 ? [61.500, 21] : [x + (x < 50 ? 9 : -9), y + 14];
  }
  function dealerSpot(i) {
    if (i === ME) { const t = $('#table'); return [50 + parseFloat(t.style.getPropertyValue('--cw')) * 1.75 / t.clientWidth * 100, tall ? 84 : 86]; }
    const [x, y] = spot(i);
    if (tall) return x === 50 ? [67, 12] : [x < 50 ? x + 17 : x - 17, y - (y > 50 ? 0 : 6)];
    return x === 50 ? [41, 15] : x < 15 || x > 85 ? $('#table').clientWidth < 560 ? [x < 50 ? 23 : 77, y - 9] : [x < 50 ? 16 : 84, y - 11] : [x < 50 ? x + 8 : x - 8, y - 1];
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
    const L = P.legal(g); if (net) { advice = { action: {} }; raiseTo = L.canRaise ? L.minTo : 0; return; }
    advice = B.coach(P.viewFor(g, ME)); checked = false;
    raiseTo = L.canRaise ? (advice.action.type === 'raise' && coach() === 'on' ? advice.action.to : L.minTo) : 0;
  }
  function draw(dealt) {
    document.body.classList.toggle('replay', !!replay); $('#b-react').hidden = !net || !S.g; drawVoice(); if (!net) $('#phrases').hidden = true; $('#b-exit').hidden = !replay; $('#b-exit').textContent = net ? 'Leave table' : daily() ? 'Leave challenge' : 'Leave replay'; $('#b-practice').classList.toggle('dot', S.daily.last !== today());
    const g = S.g; if (!g) return;
    think();
    document.documentElement.dataset.felt = S.opts.felt; document.body.classList.toggle('four', S.opts.four);
    const done = g.phase === 'done', r = g.result, open = done ? (reveal ? g.seats.map((_, i) => i) : r.shown) : P.isRunout(g) ? g.seats.map((_, i) => i).filter(i => !g.seats[i].folded) : [];
    const toRise = g.tour ? V.HANDS - (g.handNo - 1) % V.HANDS : 0;
    $('#hand-no').textContent = net ? `Table ${net.code}` : daily() ? `Daily challenge, hand ${Math.min(V.DAY_HANDS, S.daily.pts.length + (done ? 0 : 1))} of ${V.DAY_HANDS}` : replay ? 'Replaying a past hand' : g.tour ? `Tournament. ${g.seats.length} of ${g.tour.size} left. Blinds ${g.sb} and ${g.bb}, going up ${toRise === 1 ? 'after this hand' : `in ${toRise} hands`}` : `Hand ${S.stats.hands + (done ? 0 : 1)}. Blinds ${g.sb} and ${g.bb}`;
    put($('#mark'), net ? 'Friends' : daily() ? 'Daily challenge' : replay ? 'Replay' : g.tour ? `Blinds ${fmt(g.sb)} / ${fmt(g.bb)}<small>${g.seats.length} of ${g.tour.size} left</small>` : 'Poker Night');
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
        c.animate([{ transform: `translate(${t.left + t.width / 2 - a.left}px,${t.top + t.height / 2 - a.top}px) rotate(40deg)`, opacity: 0 }, { opacity: 1, offset: 0.2 }, {}], { duration: 520, delay: 80 * ((i - g.button - 1 + g.seats.length) % g.seats.length) + k * 80 * g.seats.length, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' });
      });
    });
    place($('#dealer'), dealerSpot(g.button));

    // shared cards
    const before = last.no === g.handNo ? last.board || 0 : 0;
    put($('#board'), [0, 1, 2, 3, 4].map(k => g.board[k] == null ? '<span class="slot"></span>' : A.card(g.board[k], mark(g.board[k]))).join(''));
    if (g.board.length > before && !calm()) [...$('#board').children].slice(before, g.board.length).forEach((c, k) => c.animate([{ transform: 'translateY(-40%) rotateY(90deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 460, delay: k * 160, easing: 'cubic-bezier(.22,.7,.2,1)', fill: 'backwards' }));
    last = { no: g.handNo, board: g.board.length };

    const inFront = g.seats.reduce((a, s) => a + s.bet, 0), middle = P.potOf(g) - (g.phase === 'done' ? 0 : inFront);
    put($('#pot'), done ? '' : middle > 0 ? `${A.chips(middle)}<span>Pot ${fmt(P.potOf(g))}</span>` : `<span>Pot ${fmt(P.potOf(g))}</span>`);
    put($('#bets'), g.seats.map((s, i) => { const amt = done ? r.won[i] : s.bet; if (!amt) return ''; const [x, y] = betSpot(i); return `<div class="bet" data-i="${i}" style="left:${x}%;top:${y}%">${A.chips(amt)}<span>${fmt(amt)}</span></div>`; }).join(''));
    if (done && !calm()) document.querySelectorAll('.bet').forEach(el => fly(el, $('#board'), true));
    drawCoach(); drawActions(); markSeats();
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
  const WHEN = ['Before the flop', 'On the flop', 'On the turn', 'On the river'];
  let more = false;
  function drawCoach() {
    const g = S.g, el = $('#coach'), me = g.seats[ME], mode = coach(), done = g.phase === 'done', mine = g.phase === 'bet' && g.turn === ME;
    el.classList.toggle('open', more);
    const name = handName(me.cards, g.board), head = (t, x = '') => `<div class="headline"><h2>${t}</h2>${x}</div>`;
    const old = replay && replay.h && !S.mine.length && replay.h.moves[replay.k], first = old ? `<p>First time you chose <b>${lower(esc(old.mine || old.did))}</b>.${old.grade ? ' Try something better.' : ''}</p>` : '';
    let h;
    if (done) {
      h = head(me.folded ? 'You folded' : name);
      if (S.mine.length) {
        const bad = S.mine.filter(m => m.grade).sort((a, b) => b.cost - a.cost), w = bad[0];
        if (mode !== 'off' || daily()) {
          h += w ? `<p><b>${bad.length === 1 ? '1 mistake' : bad.length + ' mistakes'}, about ${fmt(bad.reduce((a, m) => a + m.cost, 0))} chips.</b> ${bad.length > 1 ? 'The costliest: ' + WHEN[w.street].toLowerCase() : WHEN[w.street]} you chose ${lower(w.mine)}. Better: ${lower(w.what)}.</p><p class="long muted">${w.why}</p>` : '<p>No mistakes in this hand.</p>';
          h += '<p class="long muted">A good choice can still lose a hand. Judge the choice, not the result.</p>';
        }
        const rec = !replay && S.past[0] && S.past[0].rec;
        if (!replay) h += `<div class="links"><button class="link" type="button" data-a="review">Review this hand</button>${w && rec ? '<button class="link" type="button" data-a="again">Replay that choice</button>' : ''}</div>`;
      }
    } else if (!mine) {
      h = head(me.folded ? 'You folded this hand' : name) + `<p class="sub">${me.folded ? 'Watch how the others play it.' : g.board.length ? 'Your best hand so far.' : 'Your two cards.'}</p>`;
    } else if (mode === 'off') h = head(name) + first + `<p class="${net ? 'sub' : 'muted'}">${net ? 'No coach at a friends table.' : daily() ? 'The coach is quiet during the challenge. It speaks after the hand.' : 'The coach is off. Turn it on in Settings.'}</p>`;
    else if (mode === 'ask' && !checked) h = head(name, '<button class="btn slim" type="button" data-a="ask">Ask the coach</button>') + first;
    else {
      const v = P.viewFor(g, ME), d = advice, chance = d.eq, outs = B.outs(v), left = 52 - 2 - g.board.length;
      h = head(name) + first + `<p class="tip">Coach: ${lower(suggest(d.action, v))}</p>`;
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
    if (net && (net.down || net.sent || (net.away && (done || g.turn !== ME)))) {
      put(el, `<p class="msg">${net.down ? 'Connection lost. Trying again' : net.sent ? 'Sending' : 'You are sitting out'}</p>${net.away && !net.down && !net.sent ? '<div class="row"><button class="btn cream" type="button" data-a="in">I\'m back</button></div>' : ''}`);
      return;
    }
    if (net && done) {
      put(el, `<p class="msg">${resultText(g)}</p><p class="cmp"><small>The next hand starts in a moment.</small></p><div class="row"><button class="btn slim" type="button" data-a="scores">Scores and invite</button></div>`);
      return;
    }
    if (done && daily()) {
      const p = S.daily.pts, all = p.length >= V.DAY_HANDS;
      put(el, `<p class="msg">${resultText(g)}</p><p class="cmp"><b>${p[p.length - 1]} of 20 points</b> for your choices${all ? `, ${sum(p)} of 100 in all` : ''}.</p><div class="row">${reveal ? '' : '<button class="btn slim" type="button" data-a="reveal">Show all cards</button>'}<button class="btn cream" type="button" data-a="next">${all ? 'See your day' : 'Next hand'}</button></div>`);
      return;
    }
    if (done && replay) {
      const was = replay.h.net, now = g.result.net[ME], res = x => x > 0 ? `won ${fmt(x)}` : x < 0 ? `lost ${fmt(x)}` : 'broke even';
      put(el, `<p class="msg">${resultText(g)}</p><p class="cmp">First time you ${res(was)}. This time you ${res(now)}.<small>One result can be luck. The coach judges the choice itself.</small></p><div class="row"><button class="btn slim" type="button" data-a="retry">Try again</button>${reveal ? '' : '<button class="btn slim" type="button" data-a="reveal">Show all cards</button>'}<button class="btn cream" type="button" data-a="next">Back to game</button></div>`);
      return;
    }
    if (done) {
      const low = !g.tour && me.stack > 0 && me.stack < g.buyIn / 2, over = g.tour && (me.stack === 0 || g.seats.every((s, i) => i === ME || s.stack === 0));
      put(el, `<p class="msg">${resultText(g)}</p><div class="row">${reveal ? '' : '<button class="btn slim" type="button" data-a="reveal">Show all cards</button>'}${low ? `<button class="btn slim" type="button" data-a="top">Refill to ${fmt(g.buyIn)}</button>` : ''}<button class="btn cream" type="button" data-a="next">${over ? 'See your result' : me.stack ? 'Next hand' : 'Get more chips'}</button></div>`);
      return;
    }
    if (g.phase !== 'bet' || g.turn !== ME) {
      const e = g.log[g.log.length - 1], t = g.phase === 'bet' ? `${who(g.turn)} is deciding` : e.t === 'street' ? line(e) : P.isRunout(g) ? 'All in. Dealing the rest of the cards' : 'Dealing';
      put(el, `<p class="msg">${t}</p>${me.folded && !net ? '<div class="row"><button class="btn slim" type="button" data-a="skip">Skip to the end</button></div>' : ''}`);
      return;
    }
    const L = P.legal(g), show = coach() === 'on' || (coach() === 'ask' && checked), sug = t => show && advice.action.type === t ? ' sug' : '';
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
    if (a === 'skip' && !fast && g.seats[ME].folded && g.phase !== 'done') { fast = true; go(); }
    if (a === 'reveal' && g.phase === 'done' && !net) { clearTimeout(timer); reveal = true; draw(); }
    if (a === 'top' && g.phase === 'done' && !g.tour && !replay) { g.seats[ME].stack = Math.max(g.seats[ME].stack, g.buyIn); save(); draw(); }
    if (a === 'ask' && mine) { checked = true; draw(); }
    if (a === 'review' && g.phase === 'done') results('past', 0);
    if (a === 'retry' && replay) startReplay(replay.h, replay.k);
    if (a === 'again' && !replay && g.phase === 'done' && S.past[0]?.rec) startReplay(S.past[0], S.mine.reduce((b, m, i) => m.grade && (b < 0 || m.cost > S.mine[b].cost) ? i : b, -1));
    if (a === 'in' && net) sendNet({ t: 'in' });
    if (a === 'scores' && net) lobby();
    if (a === 'more') { more = !more; draw(); }
  }
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || document.querySelector('dialog[open]') || !S.g) return;
    const k = e.key.toLowerCase();
    if (k === 'f') act('fold'); else if (k === 'c') act('call'); else if (k === 'r') act('raise'); else if (k === 'n') act('next');
    else if ('1234'.includes(k)) $('#actions').querySelectorAll('[data-to]')[k - 1]?.click();
  });

  // ---------- Windows ----------
  const show = d => { if (!d.open) { d.showModal(); if (matchMedia('(pointer:coarse)').matches) { d.tabIndex = -1; d.focus(); } } // no focus ring on Close after a tap
    d.querySelector('.body')?.scrollTo(0, 0); };
  document.querySelectorAll('dialog').forEach(d => {
    d.addEventListener('click', e => { if (e.target.closest('.x') || (e.target === d && !['d-start', 'd-note', 'd-lesson'].includes(d.id))) d.close(); });
    d.addEventListener('close', () => { if (!d.open) d.innerHTML = ''; if (paused) return; if (S.g && S.g.phase === 'done') go(); if (d.id === 'd-friends' && net && !S.g && !d.open) return leaveTable(); if (!S.g && !net && !document.querySelector('dialog[open]')) start(); });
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
  function finished(place) {
    const g = S.g, size = g.tour.size, t = S.tour;
    t.played++; t.places[place - 1]++; S.g = null; S.mine = []; save(); clearTimeout(timer);
    note(place === 1 ? 'You won the tournament' : `You finished ${nth(place)} of ${size}`, place === 1 ? `You beat ${size - 1} opponent${size > 2 ? 's' : ''} and took every chip.` : place <= size / 2 ? 'You outlasted at least half the table.' : 'Early exits are part of tournaments. Your mistakes from this one are in Results.', [['Play another', newTable], ['Back to the start', start]]);
  }
  const share = (a, b) => b ? pc(a / b) : 'No data';
  function readTable(r) {
    return `<table class="read"><tbody><tr><td>Hands watched</td><td>${fmt(r.hands)}</td></tr><tr><td>Plays the hand</td><td>${share(r.played, r.hands)}</td></tr><tr><td>Raises before the flop</td><td>${share(r.raised, r.hands)}</td></tr><tr><td>Bets or raises, rather than calls, after the flop</td><td>${share(r.push, r.push + r.call)}</td></tr><tr><td>Folds when facing a bet after the flop</td><td>${share(r.gave, r.faced)}</td></tr><tr><td>Bet the river, showed, and had the best hand</td><td>${r.river ? `${r.riverWon} of ${r.river}` : 'No data'}</td></tr></tbody></table>`;
  }
  function about(i) {
    if (net) return lobby();
    const s = S.g.seats[i], p = B.PEOPLE.find(x => x.name === s.name), r = S.reads[`${s.name}|${S.opts.level}`] || V.newRead();
    note(s.name, p.about, [['Close', null]]);
    $('#d-note p').insertAdjacentHTML('afterend', `<div><b>What you have seen</b>${r.hands ? readTable(r) : ''}<p style="margin-top:10px">${V.advise(r)}</p></div>`);
  }

  const seg = (id, label, list, now) => `<fieldset><legend>${label}</legend><div class="seg">${list.map(([v, t]) => `<label><input type="radio" name="${id}" id="${id}-${v}" value="${v}"${String(v) === String(now) ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>`;
  const MODE = ['mode', 'Game', [['cash', 'Cash game'], ['tour', 'Tournament']]];
  const LEVEL = ['level', 'How good are they?', [['easy', 'Easygoing'], ['medium', 'Solid'], ['hard', 'Tough']]], RIVALS = ['rivals', 'Opponents', [1, 2, 3, 4, 5].map(x => [x, x])];
  const COACH = ['coach', 'Coach', [['on', 'Always on'], ['ask', 'When I ask'], ['off', 'Off']]];
  function change(e) {
    const { name, value } = e.target; if (!(name in S.opts)) return;
    const was = S.opts[name];
    S.opts[name] = typeof was === 'number' ? +value : typeof was === 'boolean' ? value === 'true' : value;
    save(); if (S.g) draw();
    if (name === 'sound' && S.opts.sound) { wake(); sound('deal'); }
  }
  function start() {
    const d = $('#d-start'), c = r => A.card(48 + r);
    d.innerHTML = `<div class="start"><div class="poster"><div class="fan">${A.card(11 * 4 + 3)}${A.card(10 * 4 + 2)}${A.card(9 * 4)}${A.card(12 * 4 + 1)}</div></div><div class="body"><h2 id="t-start">Poker Night</h2><p>Texas Hold'em against computer players, with a coach beside you. The chips are free.</p>${seg(...MODE, S.opts.mode)}${seg(...RIVALS, S.opts.rivals)}${seg(...LEVEL, S.opts.level)}${seg(...COACH, S.opts.coach)}<div class="row"><button class="btn red" type="button" id="b-start">Deal me in</button><button class="btn slim" type="button" id="b-how">Lessons</button><button class="btn slim" type="button" id="b-day">Daily</button>${canNet ? '<button class="btn slim" type="button" id="b-pals">Friends</button>' : ''}</div>${canNet && !played(S) ? '<button class="link" type="button" id="b-code">I have a save code</button>' : ''}</div></div>`;
    d.onchange = change; $('#b-start').onclick = () => { d.close(); navigator.storage?.persist?.().catch(() => {}); newTable(); }; $('#b-how').onclick = () => learn(); $('#b-day').onclick = () => drill('daily'); if (canNet) $('#b-pals').onclick = () => friends(); if ($('#b-code')) $('#b-code').onclick = useCode;
    if (S.stats.hands || S.tour.played) { const l = document.createElement('p'); l.className = 'muted'; l.style.cssText = 'margin:14px 0 0'; l.textContent = 'A tournament starts everyone with 1,500 chips. Blinds go up every 8 hands, and the last player left wins.'; d.querySelector('.body').append(l); }
    show(d); $('#b-start').focus();
  }
  function settings() {
    const d = $('#d-settings'), o = S.opts;
    d.innerHTML = top('Settings') + `<div class="body">${seg(...COACH, o.coach)}${seg(...LEVEL, o.level)}${seg('speed', 'Speed', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']], o.speed)}${seg('auto', 'Next hand', [[false, 'Wait for me'], [true, 'Deal by itself']], o.auto)}${seg('sound', 'Sound', [[true, 'On'], [false, 'Off']], o.sound)}<p class="test"><button class="btn slim" type="button" id="b-sound">Play a test sound</button><span id="sound-msg" class="muted" role="status"></span></p>${seg('adapt', 'Opponents learn your habits', [[true, 'Yes'], [false, 'No']], o.adapt)}<p class="muted" style="margin:-8px 0 16px">Solid and Tough opponents notice how you play and adjust, without ever seeing your cards. Easygoing ones never do.</p>${seg('four', 'Suit colours', [[false, 'Two colours'], [true, 'Four colours']], o.four)}${seg('felt', 'Table', [['green', 'Green'], ['claret', 'Claret'], ['navy', 'Navy']], o.felt)}<h3>New table</h3>${seg(...MODE, o.mode)}${seg(...RIVALS, o.rivals)}${seg('chips', 'Starting chips in a cash game', [[1000, '1,000'], [2000, '2,000'], [4000, '4,000']], o.chips)}<p class="muted">You get new opponents and fresh chips. Your results are kept. In a tournament everyone starts with 1,500, blinds go up every 8 hands and the last player left wins. A hand or tournament in progress is cancelled.</p><div class="row" style="margin-top:12px"><button class="btn red" type="button" id="b-new">Start new table</button></div><h3>Your progress</h3>${canNet ? '<div id="on-box"></div>' : ''}<div${canNet ? ' hidden' : ''}><p class="muted">${saveOK ? 'Your game saves by itself on this device.' : 'This browser is blocking saved data, so your game will be lost when you close it.'} To move it to another phone or browser, save a copy here and load it there.</p><div class="row" style="margin-top:12px;justify-content:start"><button class="btn slim" type="button" id="b-save">Save a copy</button><label class="btn slim file">Load a copy<input type="file" id="b-load" accept=".json,application/json"></label></div><p id="copy-msg" class="muted" role="status" style="margin-top:10px"></p></div></div>`;
    if (canNet) onlineBox();
    $('#b-sound').onclick = () => {
      const say = t => { const m = $('#sound-msg'); if (m) m.textContent = t; };
      if (!S.opts.sound) return say('Sound is off. Turn it on first.');
      say(''); ['deal', 'check', 'chip', 'win'].forEach((k, i) => setTimeout(() => sound(k), [0, 1000, 1700, 2500][i]));
      setTimeout(() => say(ac && ac.state === 'running' ? 'Playing now. If you hear nothing, check the volume while it plays, and Bluetooth.' : 'Your phone has not allowed sound yet. Tap the button once more.'), 900);
    };
    $('#b-save').onclick = saveCopy; $('#b-load').onchange = loadCopy;
    d.onchange = change; $('#b-new').onclick = () => { d.close(); newTable(); };
    show(d);
  }

  async function saveCopy() {
    const day = new Date(), name = `poker-night-${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}.json`;
    const file = new File([JSON.stringify({ app: 'poker-night', saved: day.toISOString(), data: saved() })], name, { type: 'application/json' }), msg = t => { const m = $('#copy-msg'); if (m) m.textContent = t; };
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) { // phones: the share sheet, so it can go to Files, mail or another device
      try { await navigator.share({ files: [file] }); return msg('Copy shared. Choose Load a copy on the other device to use it.'); } catch (e) { if (e.name === 'AbortError') return msg('No copy was saved.'); }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    msg(`Saved as ${name} in your downloads.`);
  }
  async function loadCopy(e) {
    const f = e.target.files[0]; if (!f) return; e.target.value = '';
    const d = f.size < 5e6 ? V.readBackup(await f.text()) : null;
    if (!d) { $('#copy-msg').textContent = 'That file is not a Poker Night copy, so nothing was changed.'; return; }
    note('Replace your progress?', `The copy has ${fmt(d.stats.hands)} finished hands and ${d.stats.net < 0 ? 'a loss' : 'a gain'} of ${fmt(d.stats.net)} chips. This device has ${fmt(S.stats.hands)} hands. Loading the copy replaces what is on this device.`, [['Keep what I have', null], ['Load the copy', () => { clearTimeout(timer); S = d; save(); paused = true; location.reload(); }]]);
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
  function learn(t = 'path') {
    const el = tabs($('#d-learn'), 'Learn', [['path', 'Lessons'], ['play', 'How to play'], ['ranks', 'Hand rankings'], ['starts', 'Starting hands'], ['words', 'Poker words']], t, learn);
    if (t === 'path') path(el);
    if (t === 'play') el.innerHTML = `<h3>The goal</h3><p>Win the pot, the chips in the middle. You win it by having the best hand at the end, or by betting so that everyone else folds.</p><h3>Your cards</h3><p>You get two cards only you can see. Up to five shared cards are dealt face up. Your hand is the best five out of those seven.</p><h3>A hand, step by step</h3><p>There are up to four rounds of betting: after your two cards, after three shared cards (the flop), after a fourth (the turn) and after a fifth (the river).</p><p>On your turn you can fold, check if nobody has bet, call to match a bet, or raise. A round ends when everyone left has put in the same amount.</p><h3>Playing well as a beginner</h3><p>Fold most hands before the flop. Play more of them when you act late, because you have seen what others did.</p><p>When you do play, raise rather than call. When you face a bet, compare your chance to win with the price of the call.</p><p>The coach draws this as a gold bar and a white line. Before the flop the bar is how good your two cards are, and the line is how good they need to be from your seat. After the flop the bar is your chance to win, and the line is what a call needs. If the bar passes the line, playing on gains chips over time.</p><p>Good choices lose often. Over hundreds of hands they come out ahead.</p><h3>On a keyboard</h3><p>F folds, C checks or calls, R raises, 1 to 4 pick a bet size and N deals the next hand.</p>`;
    if (t === 'ranks') el.innerHTML = `<p class="muted">Best at the top. The odds are for your best hand out of all seven cards.</p><ul class="ranks">${RANKING.map(r => `<li><span><b>${r[0]}</b>${r[1]} <small>About ${r[3]}.</small></span>${cards(r[2])}</li>`).join('')}</ul>`;
    if (t === 'starts') {
      const R = 'AKQJT98765432', me = S.g && S.g.seats[ME].cards, now = me && me.length ? B.key(...me) : '';
      let h = ''; for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) { const k = i === j ? R[i] + R[i] : i < j ? R[i] + R[j] + 's' : R[j] + R[i] + 'o', p = B.pct[k]; h += `<span class="${p <= 0.08 ? 'g1' : p <= 0.2 ? 'g2' : p <= 0.42 ? 'g3' : ''}${k === now ? ' now' : ''}">${k.slice(0, 2)}</span>`; }
      el.innerHTML = `<p>Above the diagonal both cards share a suit. Below it they do not. T means ten.${now ? ' Your cards have the white outline.' : ''}</p><div class="grid13">${h}</div><div class="legend"><span><i style="background:#e6d5b3"></i>Raise from any seat</span><span><i style="background:#9c8557"></i>Raise from most seats</span><span><i style="background:#4d4a35"></i>Raise only near the button</span><span><i style="background:#1d2723"></i>Usually fold</span></div><p class="muted" style="margin-top:12px">This is for when nobody has raised yet. After a raise, play fewer hands. The order comes from simulated win rates at this game's own table.</p>`;
    }
    if (t === 'words') el.innerHTML = `<dl>${WORDS.map(w => `<dt>${w[0]}</dt><dd>${w[1]}</dd>`).join('')}</dl>`;
    show($('#d-learn'));
  }

  // ---------- Results and fairness ----------
  function results(t = 'sum', open = -1) {
    const s = S.stats, el = tabs($('#d-stats'), 'Results', [['sum', 'Summary'], ['bad', 'Mistakes'], ['past', 'Past hands'], ['foes', 'Opponents'], ['fair', 'Fair play']], t, x => results(x)), rate = (a, b) => b ? pc(a / b) : 'None yet';
    if (t === 'sum') {
      el.innerHTML = skillBox() + `<div class="figs"><div><b class="${s.net < 0 ? 'down-n' : s.net > 0 ? 'up-n' : ''}">${sign(s.net)}</b><span>Chips won or lost in cash games</span></div><div><b>${fmt(s.hands)}</b><span>Hands finished</span></div><div><b>${rate(s.won, s.hands)}</b><span>Hands won</span></div><div><b>${rate(s.vpip, s.hands)}</b><span>Hands you chose to play. Good players: 20 to 30% at a full table</span></div><div><b>${rate(s.sdWon, s.showdowns)}</b><span>Showdowns won</span></div><div><b>${rate(s.agreed, s.asked)}</b><span>Choices that matched the coach</span></div>${S.tour.played ? `<div><b>${S.tour.places[0]} of ${S.tour.played}</b><span>Tournaments won. Finishes: ${S.tour.places.map((x, i) => x ? `${nth(i + 1)} ${x === 1 ? 'once' : x + ' times'}` : '').filter(Boolean).join(', ')}</span></div>` : ''}</div>${s.line.length > 2 ? `<svg class="plot" id="plot" role="img" aria-label="Chips won or lost over time, now ${sign(s.net)}"></svg><p class="muted">Chips won or lost, from your first hand to now. Swings are normal.</p>` : '<p class="muted" style="margin-top:20px">Play a few hands and a chart of your chips appears here.</p>'}`;
      show($('#d-stats')); chart($('#plot'), s.line, 0); chart($('#skill-plot'), S.skill.line, null);
    }
    if ($('#go-day')) $('#go-day').onclick = () => { $('#d-stats').close(); drill('daily'); };
    if (t === 'past') {
      el.innerHTML = S.past.length ? `<p class="muted">${S.past.length === 1 ? 'Your last hand' : `Your last ${S.past.length} hands`}. Open one to review your choices and see every card and move.</p>` + S.past.map((h, i) => `<details${i === open ? ' open' : ''}><summary><span class="cards">${h.hole.map(c => A.card(c)).join('')}<span class="gap"></span>${h.board.map(c => A.card(c)).join('')}</span><b class="${h.net > 0 ? 'up-n' : h.net < 0 ? 'down-n' : ''}">${sign(h.net)}</b></summary><p>${esc(h.end)}</p>${h.moves.length ? `<h3>Your choices</h3><ul class="moves">${h.moves.map((m, k) => moveRow(m, null, h.rec && [i, k])).join('')}</ul>` : ''}<h3>The hand</h3><p class="muted">Everyone's cards: ${h.all.map(x => `${esc(x.name)} ${x.cards.map(cardText).join(' ')}${x.folded ? ' (folded)' : ''}`).join(', ')}</p><ol>${h.text.map(x => `<li>${esc(x)}</li>`).join('')}</ol></details>`).join('') : '<p>No finished hands yet.</p>';
    }
    if (t === 'bad') {
      const hs = V.habits(S.choices), worst = S.past.flatMap((h, i) => h.moves.map((m, k) => ({ m, h, i, k })).filter(x => x.m.grade)).sort((a, b) => b.m.cost - a.m.cost).slice(0, 5), n = S.choices.length;
      const per = a => a.length ? a.reduce((x, e) => x + e[4], 0) / a.length * 100 : 0, late = per(S.choices.slice(-50)), early = per(S.choices.slice(0, -50));
      el.innerHTML = `<h3>Work on this</h3>` + (n < 20 ? `<p>Make ${20 - n} more choices at the table and your habits show up here.</p>` : hs.length ? hs.slice(0, 3).map((h, i) => `<div class="habit"><b>${h.name}</b><p>${h.k} of ${h.n} times, costing about ${fmt(h.bb.toFixed(0) * 1)} big blind${h.bb.toFixed(0) === '1' ? '' : 's'}. ${h.tip}</p>${`<button class="btn slim${i ? '' : ' cream'}" type="button" data-drill="${h.drill}">Practise this</button>`} <button class="btn slim" type="button" data-lesson="${T.FOR[h.id]}">Take the lesson</button></div>`).join('') : '<p>No bad habit stands out in your recent choices. Try tougher opponents in Settings.</p>') +
        (n >= 100 ? `<p style="margin-top:16px">Your last 50 choices cost ${late.toFixed(0)} big blinds per 100. Before that it was ${early.toFixed(0)}. ${late < early * 0.9 ? 'You are improving.' : late > early * 1.1 ? 'That is a step back, so slow down and check the price.' : 'That is about the same.'}</p>` : '') +
        `<h3>Costliest recent mistakes</h3>` + (worst.length ? `<ul class="moves">${worst.map(w => moveRow(w.m, w.h, w.h.rec && [w.i, w.k])).join('')}</ul>` : '<p>None yet.</p>') + '<p class="muted" style="margin-top:14px">Costs are estimates of what a choice loses on average, compared with the coach\'s pick. They do not depend on who won. A big blind is the larger forced bet, 20 chips in a cash game.</p>';
      el.querySelectorAll('[data-drill]').forEach(b => { b.onclick = () => { $('#d-stats').close(); drill('move', b.dataset.drill); }; });
      el.querySelectorAll('[data-lesson]').forEach(b => { b.onclick = () => { $('#d-stats').close(); lesson(b.dataset.lesson); }; });
    }
    if (t === 'foes') {
      const rs = Object.entries(S.reads).filter(([k]) => k.endsWith('|' + S.opts.level)).map(([k, r]) => [k.split('|')[0], r]).sort((a, b) => b[1].hands - a[1].hands);
      el.innerHTML = `<p class="muted">What you have seen at the ${LEVEL[2].find(x => x[0] === S.opts.level)[1].toLowerCase()} level. You can also tap a player at the table.</p>` + noticedBox() + (rs.length ? rs.map(([k, r]) => `<details><summary><span class="mug">${A.person(k)}</span><span><strong>${k}</strong><br><small class="muted">Plays ${share(r.played, r.hands)}, raises ${share(r.raised, r.hands)}, ${fmt(r.hands)} hand${r.hands === 1 ? '' : 's'}</small></span></summary><p>${V.advise(r)}</p>${readTable(r)}</details>`).join('') : '<p>Play a hand first.</p>');
    }
    if (t === 'fair') {
      const n = s.hands, row = (a, x, e) => `<tr><td>${a}</td><td>${n ? (x / n * 100).toFixed(1) + '%' : 'None yet'}</td><td>${e}%</td></tr>`;
      el.innerHTML = `<h3>How the cards are dealt</h3><p>Every hand uses a full 52-card deck, shuffled with your device's secure random numbers. The order is fixed before anyone acts and never changes with your bets, your chips or your results.</p><p>Computer players decide from their own cards, the shared cards and the betting. They are never given yours. After any hand, press Show all cards to look at what everyone held.</p><h3>Your cards so far</h3><table><thead><tr><th>Two cards</th><th>You got</th><th>Real odds</th></tr></thead><tbody>${row('A pair', s.pairs, '5.9')}${row('Same suit', s.suited, '23.5')}${row('Neither', s.off, '70.6')}</tbody></table><p class="muted" style="margin-top:8px">These numbers jump around at first and settle over hundreds of hands.</p><h3>Test the deck yourself</h3><p>This deals 200,000 hands with the same shuffle and compares them with the known odds.</p><button class="btn cream" type="button" id="b-test" style="margin-top:12px">Deal 200,000 hands</button><div id="test"></div>`;
      $('#b-test').onclick = fairTest;
    }
    el.querySelectorAll('[data-replay]').forEach(b => { b.onclick = () => { const [i, k] = b.dataset.replay.split(',').map(Number); startReplay(S.past[i], k); }; });
    show($('#d-stats'));
  }
  function chart(svg, line, zero) {
    if (!svg) return;
    const w = svg.clientWidth, h = svg.clientHeight, all = zero === null ? line : [...line, zero], pad = zero === null ? 60 : 0, hi = Math.max(...all) + pad, lo = Math.min(...all) - pad, y = v => 8 + (hi - v) / (hi - lo || 1) * (h - 16);
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.innerHTML = `${zero === null ? '' : `<path d="M0 ${y(zero)}H${w}" stroke="#56625b" stroke-dasharray="4 5"/>`}<polyline points="${line.map((v, i) => `${(i / (line.length - 1) * w).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="#d0b98f" stroke-width="2.500" stroke-linejoin="round"/>`;
  }
  function skillBox() {
    const k = S.skill, x = V.rating(k), how = 'It counts only choices you make without the coach: the daily challenge, and table play with the coach off or not asked.';
    if (!x) return `<div class="skill"><h3>Skill rating</h3><p>${30 - k.n} more choices without the coach and your rating appears here. The daily challenge is the quickest way.</p><button class="btn slim cream" type="button" id="go-day">Daily challenge</button></div>`;
    return `<div class="skill"><h3>Skill rating</h3><div class="big-n"><b>${fmt(x)}</b><span>${V.rankOf(x)}</span></div>${k.line.length > 2 ? `<svg class="plot low" id="skill-plot" role="img" aria-label="Your rating over time, now ${x}"></svg>` : ''}<p class="muted">Based on what your choices cost, never on luck. By the same measure, Easygoing opponents score about 1,000 and Tough ones about 1,300. ${how}</p></div>`;
  }
  function noticedBox() {
    if (!S.opts.adapt) return '';
    if (S.opts.level === 'easy') return '<p class="muted">Easygoing opponents never adjust to you. Solid and Tough ones do, and this page then shows what they have noticed.</p>';
    const n = V.noticed(S.me); return `<div class="habit"><b>What they have noticed about you</b>${!n ? `<p>Nothing yet. They need to watch about ${20 - S.me.hands} more hand${S.me.hands === 19 ? '' : 's'}.</p>` : n.length ? n.map(x => `<p>${x}</p>`).join('') : '<p>No habit they can use. That is a good sign.</p>'}</div>`;
  }
  const GRADES = ['Good', 'Small mistake', 'Mistake', 'Big mistake'];
  const moveRow = (m, h, at) => `<li class="q${m.grade}">${h && h.hole ? `<span class="cards">${h.hole.map(c => A.card(c)).join('')}<span class="gap"></span>${h.board.slice(0, [0, 3, 4, 5][m.street]).map(c => A.card(c)).join('')}</span>` : ''}<span class="tag">${m.same || m.grade ? GRADES[m.grade] : m.mine ? 'Close call' : 'Differed'}${m.grade ? `, about ${fmt(m.cost)} chips` : ''}</span><b>${WHEN[m.street]}: ${m.mine ? 'you chose ' + lower(esc(m.mine)) : m.same ? 'same as the coach' : 'you differed'}</b>${m.same ? '' : `<p>${m.grade ? 'Better' : 'The coach would'}${m.grade ? ':' : ''} ${lower(esc(m.what))}.</p>`}<p class="muted">${esc(m.why)}</p>${at ? `<button class="link" type="button" data-replay="${at}">Replay from here</button>` : ''}</li>`;

  // ---------- Practice ----------
  let quiz = null;
  // Any question, for Practice and the lessons: its words and answers, then the verdict on a pick.
  function pose(q) {
    const row = a => `<div class="deal">${a.map(c => A.card(c)).join('')}</div>`, pair = (t, a) => `<div><b>${t}</b>${row(a)}</div>`;
    let ask, opts;
    if (q.kind === 'move') {
      const { v, g } = q, left = v.players.filter((p, i) => i && !p.folded).length, now = [], early = [];
      table = g; v.log.forEach(e => { if (e.t !== 'street' && e.t !== 'back') (e.street === v.street ? now : early).push(line(e)); }); table = null;
      const seat = (g.button === 0 ? 'on the button, so you act last after the flop' : v.log[0].seat === 0 ? 'in the small blind' : v.log[1].seat === 0 ? 'in the big blind' : `${['', 'one seat', 'two seats', 'three seats', 'four seats', 'five seats'][(g.button + g.seats.length) % g.seats.length]} before the button`);
      ask = `<div class="spot">${pair('Your cards', v.hole)}${v.board.length ? pair('Shared cards', v.board) : ''}</div><p>${g.seats.length} players, blinds 10 and 20. You are ${seat}. ${left} opponent${left > 1 ? 's' : ''} still in.</p>${early.length ? `<p class="muted">Before: ${early.filter(x => !/ (posts?|folds) ?/.test(x)).join('. ') || 'no raises'}.</p>` : ''}<p>${now.length ? now.filter(x => v.street || !/ folds$/.test(x)).join('. ') + '.' : 'Nobody has bet yet.'}</p><p class="msg">The pot is ${fmt(v.pot)}. ${v.toCall ? `It costs ${fmt(v.toCall)} to call.` : 'Checking is free.'}</p>`;
      opts = q.opts.map(a => suggest(a, v));
    } else if (q.kind === 'price') { ask = `<p class="msg">Your opponent bets ${fmt(q.bet)}. The pot is now ${fmt(q.pot)}.</p><p>How often must you win for a call of ${fmt(q.bet)} to break even?</p>`; opts = q.options.map(x => x + '%'); }
    else if (q.kind === 'outs') { const names = q.cats.map(c => P.CATS[c].toLowerCase()).reverse(); ask = `<div class="spot">${pair('Your cards', q.hole)}${pair('Shared cards', q.board)}</div><p class="msg">What is the chance that the next card gives you a ${names.join(' or a ')}?</p>`; opts = q.options.map(x => x + '%'); }
    else if (q.kind === 'pick') { ask = `${q.rows.length ? `<div class="spot">${q.rows.map(r => pair(...r)).join('')}</div>` : ''}<p class="msg">${q.ask}</p>`; opts = q.opts; }
    else { ask = `<div class="spot">${pair('Ana', q.a)}${pair('Ben', q.b)}${pair('Shared cards', q.board)}</div><p class="msg">Who has the better hand?</p>`; opts = ['Ana', 'Ben', 'They split it']; }
    return { ask, opts };
  }
  function judge(q, i) {
    let right, best, why;
    if (q.right != null) { best = q.right; right = i === best; why = q.why; }
    else if (q.kind === 'move') {
      const bb = q.v.bb; best = q.opts.findIndex(o => o.type === q.d.action.type); right = i === best || (!q.strict && q.costs[i] < bb * 0.5);
      why = `${i === best ? '' : right ? `Also fine. The coach would ${lower(suggest(q.d.action, q.v))}. ` : `Better: ${lower(suggest(q.d.action, q.v))}. Your pick costs about ${fmt(q.costs[i])} chips on average. `}${explain(q.d, q.v)}`;
    } else if (q.kind === 'price') { best = q.options.indexOf(q.answer); right = i === best; why = `After you call, the pot is ${fmt(q.pot + q.bet)}. You paid ${fmt(q.bet)} of it, and ${fmt(q.bet)} out of ${fmt(q.pot + q.bet)} is about ${q.answer}%.`; }
    else if (q.kind === 'outs') { best = q.options.indexOf(q.answer); right = i === best; const n = q.cards.length; why = `${n} of the ${q.left} unseen cards do it: ${q.cards.map(cardText).join(' ')}. That is about ${q.answer}%. For a quick guess, double the number of cards: ${n * 2}%.`; }
    else { best = q.answer; right = i === best; const x = P.describe(q.x), y = P.describe(q.y); why = q.answer === 2 ? `Both play the same best five: ${lower(x)}.` : x === y ? `Both have ${withHand(q.x)}, so the side cards decide. ${best ? 'Ben' : 'Ana'}'s are higher.` : `Ana has ${withHand(q.x)}. Ben has ${withHand(q.y)}.`; }
    return { right, best, why };
  }
  const colour = (d, i, best, right) => d.querySelectorAll('[data-q]').forEach((b, k) => { b.disabled = k !== best && k !== i; b.classList.toggle('yes', k === best || (right && k === i)); b.classList.toggle('no', !right && k === i); });
  const KINDS = [['daily', 'Daily'], ['spots', 'Situations'], ['move', 'Your move'], ['odds', 'Odds'], ['winner', 'Who wins?']];
  function drill(kind = S.daily.last === today() ? 'move' : 'daily', where = '') {
    const d = $('#d-drill'), el = tabs(d, 'Practice', KINDS, kind, k => drill(k));
    if (kind === 'daily') { dailyPage(el); return show(d); }
    if (kind === 'spots') { spotList(el); return show(d); }
    const q = kind === 'move' ? V.moveQuestion(where) : kind === 'odds' ? V.oddsQuestion() : V.winnerQuestion();
    quiz = { kind, where, q, done: false };
    const { ask, opts } = pose(q);
    const s = S.drills[kind];
    el.innerHTML = `<div class="score" id="score">${scoreText(s)}</div>${where && kind === 'move' ? `<p class="muted">Only ${where === 'pre' ? 'choices before the flop' : 'choices after the flop'}. <button class="link" type="button" id="q-all">Mix them all</button></p>` : ''}${ask}<div class="row answers">${opts.map((o, i) => `<button class="btn" type="button" data-q="${i}">${o}</button>`).join('')}</div><div id="verdict" role="status"></div>`;
    el.querySelectorAll('[data-q]').forEach(b => { b.onclick = () => answer(+b.dataset.q); });
    if ($('#q-all')) $('#q-all').onclick = () => drill('move');
    show(d);
  }
  function dailyPage(el) {
    const D = S.daily, now = D.day === today() ? D.pts : [], done = now.length >= V.DAY_HANDS, run = V.streakNow(D, today()), going = D.day === today() && (now.length || D.g);
    el.innerHTML = `<div class="end day"><b>${done ? sum(now) : run || '5'}</b><h3>${done ? 'out of 100 today' : run ? `day${run > 1 ? 's' : ''} in a row` : 'hands, new every day'}</h3><p>${done ? (sum(now) >= 90 ? 'Sharp. Hardly a chip given away.' : sum(now) >= 70 ? 'Good work. A few chips slipped away.' : 'A tough day. Review the hands to see where the chips went.') : 'Everyone who plays today gets the same five hands. You score up to 20 points a hand for good choices. Winning or losing the pot does not matter.'}</p></div>
      <ol class="pips">${Array.from({ length: V.DAY_HANDS }, (_, i) => `<li class="${now[i] != null ? 'ok' : ''}"><b>${now[i] ?? i + 1}</b><span>${now[i] != null ? 'points' : 'to play'}</span></li>`).join('')}</ol>
      ${done ? `<div class="row"><button class="btn cream" type="button" id="day-look">Review the hands</button><button class="btn" type="button" id="day-share">Share your score</button></div><p class="muted" id="day-msg" role="status">New hands arrive at midnight.</p>` : `<div class="row"><button class="btn red" type="button" id="day-go">${going ? 'Continue' : 'Play today\'s hands'}</button></div>`}
      <div class="figs">${[[run, 'Days in a row'], [D.top, 'Longest streak'], [D.best || 'None yet', 'Best score'], [D.days, 'Challenges finished']].map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('')}</div>
      <p class="muted" style="margin-top:18px">The cards come from today's date. Hands with very weak starting cards are left out, so you always have something to decide. The chips do not count in your results.</p>`;
    if ($('#day-go')) $('#day-go').onclick = startDaily;
    if (done) { $('#day-look').onclick = () => { $('#d-drill').close(); results('past'); };
      $('#day-share').onclick = async () => {
        const text = `Poker Night, ${D.day}: ${sum(now)} of 100 (${now.join(', ')}). ${run > 1 ? run + ' days in a row. ' : ''}Same five hands for everyone today.`, url = /^https/.test(location.protocol) ? location.origin + location.pathname : '';
        try { if (navigator.share) await navigator.share(url ? { text, url } : { text }); else { await navigator.clipboard.writeText(`${text} ${url}`); $('#day-msg').textContent = 'Copied. Paste it anywhere.'; } } catch { /* closed without sharing */ }
      }; }
  }
  // ---------- Famous situations ----------
  const spotDone = s => S.lessons.done['s' + s.id] != null;
  const stepRow = (id, ok, now, n, name, text) => `<button class="step-row${ok ? ' ok' : now ? ' now' : ''}" type="button" data-l="${id}"><i aria-hidden="true">${ok ? '✓' : n}</i><span><b>${name}</b><small>${text}</small></span><em>${ok ? 'Done' : ''}</em></button>`;
  function spotList(el) {
    const n = H.LIST.filter(spotDone).length;
    el.innerHTML = `<p>${n ? `${n} of ${H.LIST.length} played.` : 'Ten hands every poker player meets sooner or later.'} Decide first, then see why and how it ended.</p>` + H.LIST.map((s, i) => stepRow(s.id, spotDone(s), false, i + 1, s.name, s.sum)).join('');
    el.querySelectorAll('[data-l]').forEach(b => { b.onclick = () => spotAt(H.LIST.find(s => s.id === b.dataset.l), 0, 0); });
  }
  function spotAt(s, k, good) {
    const q = H.at(s, k), n = H.size(s), i = H.LIST.indexOf(s); s.kick = `Situation ${i + 1}`;
    if (!q) {
      S.lessons.done['s' + s.id] = Math.max(good, S.lessons.done['s' + s.id] || 0); save(); sound('chip'); const next = H.LIST.find((x, j) => j > i && !spotDone(x)) || H.LIST.find(x => !spotDone(x));
      const b = H.cards(s.board), g = H.at(s, n - 1).g, still = g.seats.map((p, j) => j).filter(j => j && !g.seats[j].folded);
      frame(s, 1, `<h3>How it ended</h3><p>${s.end}</p><div class="spot">${[0, ...still].map(j => `<div><b>${j ? s.names[j] : 'Your cards'}</b><div class="deal">${H.cards(s.holes[j]).map(c => A.card(c)).join('')}</div></div>`).join('')}<div><b>Shared cards</b><div class="deal">${b.map(c => A.card(c)).join('')}</div></div></div><p style="margin-top:16px">${good === n ? 'You chose well.' : 'Not the best choice this time. Come back to it later.'}</p>`, `<button class="btn" type="button" id="l-list">All situations</button>${next ? '<button class="btn cream" type="button" id="l-next">Next situation</button>' : ''}`);
      $('#l-list').onclick = () => { $('#d-lesson').close(); drill('spots'); }; if ($('#l-next')) $('#l-next').onclick = () => spotAt(next, 0, 0); return;
    }
    asking(s, k / n, q, `<p>${q.say}</p>`, right => spotAt(s, k + 1, good + (right ? 1 : 0)));
  }

  const scoreText = s => s.n ? `<span><b>${s.last.reduce((a, b) => a + b, 0)} of ${s.last.length}</b> right lately</span><span><b>${s.run}</b> in a row</span><span><b>${s.top}</b> best run</span>` : '<span>Answer to start your score.</span>';
  function answer(i) {
    if (!quiz || quiz.done) return; quiz.done = true;
    const { kind, q, where } = quiz, s = S.drills[kind], { right, best, why } = judge(q, i);
    s.n++; s.last.push(right ? 1 : 0); if (s.last.length > 20) s.last.shift();
    if (right) { s.right++; s.run++; s.top = Math.max(s.top, s.run); } else s.run = 0;
    save(); sound(right ? 'chip' : 'fold');
    const d = $('#d-drill'); $('#score').innerHTML = scoreText(s);
    colour(d, i, best, right);
    $('#verdict').innerHTML = `<p class="tip">${right ? 'Right' : 'Not quite'}</p><p>${why}</p><div class="row" style="justify-content:start;margin-top:14px"><button class="btn cream" type="button" id="q-next" style="max-width:260px">Next question</button></div>`;
    $('#q-next').onclick = () => { drill(kind, where); d.querySelector('[data-q]').focus(); }; $('#q-next').focus(); $('#q-next').scrollIntoView({ block: 'nearest' });
  }

  // ---------- Lessons ----------
  const passed = l => (S.lessons.done[l.id] || 0) >= l.need;
  function path(el) {
    const all = T.LIST, done = all.filter(passed).length, at = S.lessons.at && all.find(l => l.id === S.lessons.at[0] && !passed(l)), now = at || all.find(l => !passed(l)); let part = '';
    el.innerHTML = `<p>${done === all.length ? 'You have finished every lesson. Open any of them for new questions.' : done ? `${done} of ${all.length} finished.` : 'Thirteen short lessons, from your first hand to bluffing. Each ends with a few questions.'}</p><div class="meter" aria-hidden="true"><i style="width:${done / all.length * 100}%"></i></div>${now ? `<button class="btn red" type="button" data-l="${now.id}" id="l-go">${at ? 'Continue' : 'Start'}: ${now.name}</button>` : ''}` +
      all.map((l, i) => { const head = l.part === part ? '' : `<h3>${part = l.part}</h3>`; return head + stepRow(l.id, passed(l), l === now, i + 1, l.name, l.sum); }).join('');
    el.querySelectorAll('[data-l]').forEach(b => { b.onclick = () => lesson(b.dataset.l, at && at.id === b.dataset.l ? S.lessons.at[1] : 0); });
  }
  const shut = () => { const d = $('#d-lesson'); d.close(); if ($('#d-learn').open) learn(); if ($('#d-drill').open) drill('spots'); };
  function frame(l, share, html, buttons) {
    const d = $('#d-lesson');
    d.innerHTML = top(`<small>${l.kick || `Lesson ${T.LIST.indexOf(l) + 1}`}</small>${l.name}`) + `<div class="bar" aria-hidden="true"><i style="width:${share * 100}%"></i></div><div class="body">${html}</div><div class="foot-row">${buttons}</div>`;
    d.querySelector('.x').onclick = e => { e.stopPropagation(); shut(); };
    show(d); return d;
  }
  function lesson(id, page = 0) {
    const l = T.LIST.find(x => x.id === id), n = l.pages.length; if (page >= n) return check(l);
    const pg = l.pages[page]; S.lessons.at = [id, page]; save();
    const row = ([t, c, lit]) => { const on = lit ? T.cards(lit) : null; return `<div><b>${t}</b><div class="deal">${T.cards(c).map(x => A.card(x, on ? (on.includes(x) ? 'hit' : 'dim') : '')).join('')}</div></div>`; };
    const d = frame(l, page / (n + l.need), `<h3>${pg.t}</h3>${pg.p.map(x => `<p>${x}</p>`).join('')}${pg.rows ? `<div class="spot">${pg.rows.map(row).join('')}</div>` : ''}`, `<button class="btn" type="button" id="l-back"${page ? '' : ' disabled'}>Back</button><button class="btn cream" type="button" id="l-next">${page === n - 1 ? 'Start the questions' : 'Next'}</button>`);
    $('#l-back').onclick = () => lesson(id, page - 1); $('#l-next').onclick = () => lesson(id, page + 1); $('#l-next').focus({ focusVisible: false }); return d;
  }
  function check(l) { S.lessons.at = [l.id, l.pages.length]; save(); ask(l, l.ask(), 0, 0); }
  function ask(l, qs, k, good) {
    if (k === qs.length) return verdict(l, qs.length, good);
    const n = l.pages.length;
    asking(l, (n + k) / (n + qs.length), qs[k], `<p class="muted">Question ${k + 1} of ${qs.length}</p>`, right => ask(l, qs, k + 1, good + (right ? 1 : 0)));
  }
  function asking(l, share, q, lead, then) { // one question in the lesson window
    const { ask: text, opts } = pose(q); let open = true;
    const d = frame(l, share, `${lead}${text}<div class="row answers">${opts.map((o, i) => `<button class="btn" type="button" data-q="${i}">${o}</button>`).join('')}</div><div id="l-why" role="status"></div>`, '<button class="btn cream" type="button" id="l-next" disabled>Next</button>');
    d.querySelectorAll('[data-q]').forEach((b, i) => { b.onclick = () => {
      if (!open) return; open = false; const { right, best, why } = judge(q, i); sound(right ? 'chip' : 'fold');
      colour(d, i, best, right); $('#l-why').innerHTML = `<p class="tip">${right ? 'Right' : 'Not quite'}</p><p>${why}</p>`;
      const next = $('#l-next'); next.disabled = false; next.onclick = () => then(right); next.focus({ focusVisible: false }); $('#l-why').scrollIntoView({ block: 'nearest' });
    }; });
  }
  function verdict(l, n, good) {
    const ok = good >= l.need, next = T.LIST.find((x, i) => i > T.LIST.indexOf(l) && !passed(x)) || T.LIST.find(x => x !== l && !passed(x));
    if (ok) { S.lessons.done[l.id] = Math.max(good, S.lessons.done[l.id] || 0); S.lessons.at = null; } else S.lessons.at = [l.id, 0];
    save(); if (ok) sound('win');
    const all = T.LIST.every(passed);
    frame(l, 1, `<div class="end"><b>${good} of ${n}</b><h3>${ok ? (all ? 'You have finished every lesson' : 'Lesson finished') : 'Almost there'}</h3><p>${ok ? (all ? 'Now play. The coach at the table will help you use it all.' : next ? `Next: ${next.name}. ${next.sum}` : '') : `You need ${l.need} right to finish this lesson. The questions change each time.`}</p></div>`,
      ok ? `<button class="btn" type="button" id="l-list">All lessons</button>${next ? '<button class="btn cream" type="button" id="l-next">Next lesson</button>' : ''}` : '<button class="btn" type="button" id="l-list">Read it again</button><button class="btn cream" type="button" id="l-next">New questions</button>');
    $('#l-list').onclick = () => { if (!ok) return lesson(l.id); $('#d-lesson').close(); learn(); };
    if ($('#l-next')) $('#l-next').onclick = () => ok ? lesson(next.id) : check(l);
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
  // ---------- Online tables with friends ----------
  // The server deals and sends each player only what they may see, with their own seat first, so the usual table can draw it.
  const NET = String(window.POKER_SERVER || '').replace(/\/$/, ''), canNet = NET && /^https?:$/.test(location.protocol), NKEY = 'poker-night-friends';
  let friend = {}; try { friend = JSON.parse(localStorage.getItem(NKEY)) || {}; } catch { /* no saved name */ }
  if (!/^[\w-]{16,64}$/.test(friend.id || '')) friend.id = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join(''); // a random number that only lets this device back into its seat
  const keepFriend = () => { try { localStorage.setItem(NKEY, JSON.stringify(friend)); } catch { /* not saved */ } };
  const safe = x => String(x).replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 14) || 'Player';
  const invite = () => `${location.origin}${location.pathname}#t=${net.code}`;
  function friends(msg = '', code = '') {
    const d = $('#d-friends'), old = friend.code && Date.now() - (friend.at || 0) < 6 * 3600e3 ? friend.code : '';
    d.innerHTML = top('Play with friends') + `<div class="body"><p>Two to six people, each on their own phone or computer. It needs internet. There is nothing to sign up for, and the chips are free.</p><label class="field">Your name<input id="f-name" maxlength="12" autocomplete="nickname" value="${esc(friend.name || '')}"></label><label class="field">Table code<input id="f-code" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="From your friend" value="${esc(code || old)}"></label><div class="row"><button class="btn${code || old ? ' red' : ''}" type="button" id="f-join">Join</button><button class="btn${code || old ? '' : ' red'}" type="button" id="f-new">Create a table</button></div><p id="f-msg" class="tip" role="status">${msg}</p><p class="muted">The cards are shuffled and kept by an online dealer. No phone at the table ever receives another player's hidden cards.</p></div>`;
    const say = t => { const m = $('#f-msg'); if (m) m.textContent = t; }, name = () => { friend.name = safe($('#f-name').value.trim()); keepFriend(); if ($('#f-name').value.trim()) return true; say('Type your name first.'); $('#f-name').focus(); return false; };
    $('#f-join').onclick = () => { const c = $('#f-code').value.trim().toUpperCase(); if (!name()) return; if (!/^[A-Z2-9]{5}$/.test(c)) return say('A table code has five letters or numbers.'); say('Joining'); joinTable(c); };
    $('#f-new').onclick = async () => { if (!name()) return; say('Creating a table'); try { const a = await fetch(`${NET}/new`, { method: 'POST' }); if (!a.ok) throw 0; joinTable((await a.json()).code); } catch { say(navigator.onLine === false ? 'You are offline. Friends tables need internet.' : 'The online dealer did not answer. Try again in a minute.'); } };
    show(d);
  }
  function joinTable(code) {
    if (net) return;
    clearTimeout(timer); net = { code, tries: 0, down: false, players: [] }; replay = { net: true, live: { g: S.g, mine: S.mine } }; S.g = null; S.mine = [];
    connect();
  }
  function connect() {
    const me = net, ws = me.ws = new WebSocket(`${NET.replace(/^http/, 'ws')}/t/${me.code}`); let beat = 0, heard = Date.now();
    ws.onopen = () => { ws.send(JSON.stringify({ t: 'join', id: friend.id, name: friend.name })); beat = setInterval(() => { if (Date.now() - heard > 26000) return ws.close(); if (ws.readyState === 1) ws.send('ping'); }, 10000); };
    ws.onmessage = e => { heard = Date.now(); if (net !== me || me.ws !== ws || e.data === 'pong') return; const m = JSON.parse(e.data); if (m.t === 'state') { me.tries = 0; me.down = false; arrive(m); } else if (m.t === 'say') bubble(m.seat, m.k); else if (m.t === 'voice') gotVoice(m); else if (m.t === 'rtc') gotNote(m); else if (m.t === 'ice') { if (voice) { voice.ice = m.servers; voice.relay = m.relay; } } else if (m.t === 'none') endTable('There is no table with that code. It may have closed.'); else if (m.t === 'full') endTable('That table is full.'); };
    ws.onclose = e => {
      clearInterval(beat); if (net !== me || me.ws !== ws) return;
      if (e.code === 4001) return endTable('This table was opened on another screen.');
      if (!me.joined && me.tries >= 2) return endTable('The online dealer did not answer. Try again in a minute.');
      me.down = true; me.sent = false; if (S.g) draw(); me.retry = setTimeout(() => { if (net === me) connect(); }, Math.min(8000, 600 * 2 ** me.tries++));
    };
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && net && net.down) { clearTimeout(net.retry); net.tries = Math.min(net.tries, 1); connect(); } });
  const sendNet = m => { if (net && net.ws.readyState === 1) net.ws.send(JSON.stringify(m)); };
  function arrive(m) {
    const was = S.g, g = m.g, d = $('#d-friends'); Object.assign(net, { players: m.players.map(p => ({ ...p, name: safe(p.name) })), host: m.host, on: m.on, bots: m.bots, level: m.level, away: m.away, sent: false, joined: true }); enterVoice();
    friend.code = net.code; friend.at = Date.now(); keepFriend();
    if (!g) { S.g = null; advice = null; drawClock(0, 1); return lobby(); }
    g.seats.forEach(s => { s.name = safe(s.name); });
    const fresh = !was || was.handNo !== g.handNo, news = fresh ? [] : g.log.slice(was.log.length), mine = g.phase === 'bet' && g.turn === ME;
    if (fresh || !mine || g.log.length !== was.log.length) advice = null;
    if (!fresh && g.board.length > was.board.length) gather();
    S.g = g; if (!was) { last = {}; document.querySelectorAll('dialog[open]').forEach(x => x.close()); } else if (d.open) lobby();
    if (fresh) sound('deal'); else if (g.phase === 'done' && was.phase !== 'done') sound(g.result.won[ME] ? 'win' : 'chip'); else if (g.board.length > was.board.length) sound('card', g.board.length - was.board.length); else if (news.length) { const e = news.filter(x => x.t !== 'back').pop(); if (e) sound(e.t === 'fold' ? 'fold' : e.t === 'check' ? 'check' : 'chip'); }
    if (news.length) $('#say').textContent = news.map(line).filter(Boolean).join('. ');
    draw(fresh); drawClock(g.phase === 'bet' ? m.left : 0, m.total);
  }
  let clock = null;
  function drawClock(left, total) { // a thin line that runs out with the time to act
    const el = $('#clock'); if (clock) clock.cancel(); el.hidden = !left; if (left) clock = el.animate([{ transform: `scaleX(${Math.min(1, left / total)})` }, { transform: 'scaleX(0)' }], { duration: left, fill: 'forwards' });
  }
  function lobby() {
    const d = $('#d-friends'), scroll = d.open && d.querySelector('.code') ? d.querySelector('.body').scrollTop : 0, n = net.players.filter(p => p.here && !p.away).length, pals = net.players.filter(p => !p.bot).length;
    d.innerHTML = top(S.g ? 'Your table' : 'Waiting for players') + `<div class="body"><p class="muted">Table code</p><p class="code">${net.code}</p><div class="row"><button class="btn${n < 2 ? ' red' : ''}" type="button" id="f-share">Invite friends</button>${!S.g && net.host && !net.on ? `<button class="btn${n < 2 ? '' : ' red'}" type="button" id="f-start"${n < 2 ? ' disabled' : ''}>Start</button>` : ''}${net.away ? '<button class="btn cream" type="button" id="f-in">I\'m back</button>' : ''}</div><p id="f-msg" role="status" class="muted" style="margin-top:10px">${net.away ? 'You are sitting out because time ran out twice.' : S.g ? 'Friends who join now play from the next hand.' : net.on ? 'A hand is being played. You join the next one.' : net.host ? n < 2 ? 'You need at least one more player. A computer player counts.' : 'Start when everyone is here.' : 'The host starts the game.'}</p><h3>Players</h3><ul class="people">${net.players.map(p => `<li><span class="mug">${A.person(p.name)}</span><span><b>${esc(p.name)}${p.me ? ' (you)' : ''}</b><small>${[p.host ? 'Host' : '', !p.here ? 'Not connected' : p.away ? 'Sitting out' : '', p.bot ? 'Computer' : '', p.bot ? '' : (x => x ? x.mic ? 'In voice' : 'In voice, mic off' : '')(inCall().find(x => x.name === p.name))].filter(Boolean).join('. ')}</small></span><em class="${p.net > 0 ? 'up-n' : p.net < 0 ? 'down-n' : ''}">${p.net ? sign(p.net) : ''}</em></li>`).join('')}</ul>${voiceBox()}${net.host ? `<h3>Computer players</h3><div id="f-bots">${seg('bots', 'Fill empty seats with', Array.from({ length: 7 - pals }, (_, i) => [i, i || 'None']), Math.min(net.bots, 6 - pals))}${seg(...LEVEL.map((x, i) => i ? x : 'botlevel'), net.level)}</div><p class="muted">${S.g ? 'Changes start with the next hand. ' : ''}A computer player gives up the seat when a friend joins a full table.</p>` : ''}<p class="muted">Everyone starts with 2,000 chips. If you run out, you get 2,000 more, and your score remembers it.</p></div>`;
    $('#f-share').onclick = async () => { const url = invite(), text = `Join my Poker Night table. Code ${net.code}`; try { if (navigator.share) await navigator.share({ text, url }); else { await navigator.clipboard.writeText(url); $('#f-msg').textContent = 'Link copied. Send it to your friends.'; } } catch { /* closed without sharing */ } };
    if ($('#f-bots')) $('#f-bots').onchange = () => sendNet({ t: 'bots', n: +d.querySelector('[name=bots]:checked').value, level: d.querySelector('[name=botlevel]:checked').value });
    if ($('#v-in')) $('#v-in').onclick = () => { joinVoice(); lobby(); };
    if ($('#v-mic')) $('#v-mic').onclick = async () => { await toggleMic(); if (net && d.open) lobby(); };
    if ($('#v-out')) $('#v-out').onclick = () => { stopVoice(); lobby(); };
    if ($('#f-in')) $('#f-in').onclick = () => sendNet({ t: 'in' });
    if ($('#f-start')) $('#f-start').onclick = () => sendNet({ t: 'start' });
    if (!d.open) show(d); else d.querySelector('.body').scrollTop = scroll;
  }
  function endTable(msg) { // back to the player's own game
    const me = net; if (!me) return; stopVoice(); net = null; clearTimeout(me.retry); try { me.ws.close(); } catch { /* already closed */ } drawClock(0, 1);
    if (msg) { friend.code = ''; keepFriend(); }
    const g = replay.live.g; if ($('#d-friends').open) { S.g = g; $('#d-friends').close(); }
    leave(); if (msg) { document.querySelectorAll('dialog[open]').forEach(d => d.close()); setTimeout(() => friends(msg), 50); }
  }
  function leaveTable() {
    const out = () => { sendNet({ t: 'leave' }); friend.code = ''; keepFriend(); endTable(); };
    if (S.g && S.g.phase !== 'done' && !S.g.seats[ME].folded) return note('Leave the table?', 'You fold this hand and the others play on.', [['Stay', null], ['Leave', out]]);
    out();
  }
  // Quick reactions: a fixed list, so nobody can write anything unkind.
  const PHRASES = ['👏 Nice hand', '😮 Wow', '😂 Ha ha', '😅 Unlucky', '🤔 Hmm', '🍀 Good luck', '🙏 Thanks', '🤝 Good game'];
  const tray = open => { $('#phrases').hidden = !open; $('#b-react').setAttribute('aria-expanded', open); };
  $('#phrases').innerHTML = PHRASES.map((t, i) => `<button type="button" data-say="${i}">${t}</button>`).join('');
  $('#b-react').onclick = () => tray($('#phrases').hidden);
  $('#phrases').onclick = e => { const b = e.target.closest('[data-say]'); if (b) { sendNet({ t: 'say', k: +b.dataset.say }); tray(false); } };
  function bubble(seat, k) {
    const g = S.g; if (!g || !g.seats[seat] || !PHRASES[k]) return;
    document.querySelector(`.bubble[data-i="${seat}"]`)?.remove(); const el = document.createElement('span'), [x, y] = spot(seat); el.className = 'bubble'; el.dataset.i = seat; el.textContent = PHRASES[k];
    place(el, [Math.max(18, Math.min(82, x)), seat === ME ? 70 : y + (y > 40 ? -13 : 15)]); $('#table').append(el); $('#say').textContent = `${who(seat)}: ${PHRASES[k]}`; setTimeout(() => el.remove(), 3200);
  }

  // ---------- Voice at a friends table ----------
  // Sound goes from phone to phone, or through Cloudflare's relay when a network blocks that. The online dealer only introduces the phones.
  const canTalk = !!(window.RTCPeerConnection && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  const MIC = off => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3${off ? 'M4 4l16 16' : ''}"/></svg>`;
  let voice = null; // the call: {mic, track, me, ice, relay, peers, ready, ws}
  const inCall = () => (net && net.voice) || [];
  async function openMic(me) { // true when there is a working microphone
    if (me.opening) return me.opening;
    return me.opening = (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }), track = s.getAudioTracks()[0];
        if (voice !== me) { track.stop(); return false; }
        if (me.track) { me.track.onended = null; me.track.stop(); }
        me.track = track; track.enabled = me.mic; track.onended = () => { if (voice === me && !document.hidden) openMic(me).then(drawVoice); };
        for (const q of me.peers.values()) if (q.sender) q.sender.replaceTrack(track).catch(() => {});
        wake(true); return true;
      } catch (e) { me.why = e && e.name; return false; } finally { me.opening = null; }
    })();
  }
  const noMic = me => note('Your microphone is off', me.why === 'NotAllowedError' ? 'You can hear your friends, but they cannot hear you. Allow the microphone for this game in your browser or phone settings, then tap Mic off to try again. On an iPhone, closing the game fully and opening it again also makes it ask again.' : 'You can hear your friends, but no working microphone was found. If another app or a phone call is using it, close that and tap Mic off to try again.', [['OK', null]]);
  async function joinVoice() {
    if (!net || voice || !canTalk) return;
    const me = voice = { mic: true, track: null, peers: new Map(), me: null };
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch { /* older phones decide by themselves */ }
    drawVoice(); awake(); const ok = await openMic(me); if (voice !== me) return;
    if (!ok) { me.mic = false; noMic(me); }
    me.ready = true; me.watch = setInterval(listen, 200); me.renew = setInterval(() => { me.ws = null; enterVoice(true); }, 4.5 * 3600e3); enterVoice(); drawVoice();
  }
  function enterVoice(again) { // also after the connection to the dealer was lost and found
    if (!voice || !voice.ready || !net || !net.joined || net.ws.readyState !== 1 || voice.ws === net.ws) return;
    if (again) sendNet({ t: 'voice', on: false }); voice.ws = net.ws; sendNet({ t: 'voice', on: true, mic: voice.mic });
  }
  function stopVoice() {
    const me = voice; if (!me) return; voice = null; sendNet({ t: 'voice', on: false }); clearInterval(me.watch); clearInterval(me.renew);
    [...me.peers.values()].forEach(q => hang(q, me)); if (me.track) { me.track.onended = null; me.track.stop(); } if (me.lock) me.lock.release().catch(() => {});
    try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch { /* nothing to reset */ } if (me.track) wake(true); drawVoice();
  }
  async function awake() { const me = voice; try { const l = await navigator.wakeLock.request('screen'); if (voice === me && me) me.lock = l; else l.release(); } catch { /* the screen may go dark */ } } // a dark screen would end the call
  async function toggleMic() {
    const me = voice; if (!me || !me.ready) return;
    if (me.tap) return hearAll();
    if (!me.mic && (!me.track || me.track.readyState === 'ended') && !(await openMic(me))) { if (voice === me) noMic(me); return; }
    if (voice !== me) return; me.mic = !me.mic; if (me.track) me.track.enabled = me.mic; sendNet({ t: 'voice', on: true, mic: me.mic }); drawVoice();
  }
  function hearAll() { if (voice) { voice.tap = false; for (const q of voice.peers.values()) hear(q); drawVoice(); } }
  const hear = q => { if (q.el.srcObject) q.el.play().catch(e => { if (voice && e.name === 'NotAllowedError') { voice.tap = true; drawVoice(); } }); };
  function gotVoice(m) {
    net.voice = m.list.map(x => ({ ...x, name: safe(x.name) }));
    if (voice && m.me && voice.ws === net.ws) {
      if (voice.me !== m.me) { [...voice.peers.values()].forEach(q => hang(q)); voice.me = m.me; }
      for (const q of [...voice.peers.values()]) if (!m.list.some(x => x.v === q.v)) hang(q);
      for (const x of m.list) if (x.v !== voice.me && !voice.peers.has(x.v)) meet(x.v);
    }
    drawVoice(); if ($('#d-friends').open && $('#d-friends .code')) lobby();
  }
  function hang(q, me = voice) { clearTimeout(q.fix); q.gone = true; me.peers.delete(q.v); q.pc.onconnectionstatechange = q.pc.onicecandidate = q.pc.ontrack = null; q.pc.close(); q.el.srcObject = null; }
  function meet(v) { // of each pair, the one whose name sorts first makes the offers, so they never cross
    const me = voice, pc = new RTCPeerConnection({ iceServers: me.ice || [] }), q = { v, pc, first: me.me < v, wait: [], n: 0, tries: 0, last: 0, el: document.createElement('audio'), chain: Promise.resolve() }; me.peers.set(v, q);
    q.el.autoplay = true; q.el.setAttribute('playsinline', '');
    pc.ontrack = e => { q.el.srcObject = new MediaStream([e.track]); hear(q); };
    pc.onicecandidate = e => { if (e.candidate) sendNet({ t: 'rtc', to: v, d: { ice: e.candidate } }); };
    pc.onconnectionstatechange = () => { const s = pc.connectionState; clearTimeout(q.fix); if (s === 'connected') q.tries = 0; else if (s === 'failed') heal(q, 300); else if (s === 'disconnected') heal(q, 4000); drawVoice(); if ($('#d-friends').open && $('#d-friends .code')) lobby(); };
    if (q.first) { q.sender = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender; if (me.track) q.sender.replaceTrack(me.track).catch(() => {}); offer(q); }
  }
  function heal(q, ms) { // phones change networks: look for a new way, less and less often
    clearTimeout(q.fix); q.fix = setTimeout(() => { if (q.gone || q.pc.connectionState === 'connected') return; q.tries++; if (q.first) offer(q, true); else sendNet({ t: 'rtc', to: q.v, d: { again: 1 } }); heal(q, Math.min(60000, 8000 * 1.6 ** q.tries)); }, ms);
  }
  const offer = (q, iceRestart = false) => step(q, async () => { const n = ++q.n; await q.pc.setLocalDescription(await q.pc.createOffer({ iceRestart })); sendNet({ t: 'rtc', to: q.v, d: { sdp: q.pc.localDescription.sdp, type: 'offer', n } }); });
  const step = (q, f) => { q.chain = q.chain.then(() => q.gone ? 0 : f()).catch(e => { if (!q.gone) console.warn('voice', e.message); }); };
  function gotNote(m) {
    const q = voice && voice.peers.get(m.from), d = m.d; if (!q) return;
    step(q, async () => {
      const pc = q.pc;
      if (d.again) { if (q.first && pc.connectionState !== 'connected') offer(q, true); return; }
      if (d.ice) { if (pc.remoteDescription) await pc.addIceCandidate(d.ice); else q.wait.push(d.ice); return; }
      if (d.type === 'offer' && !q.first) {
        await pc.setRemoteDescription({ type: 'offer', sdp: d.sdp });
        if (!q.sender) { const t = pc.getTransceivers()[0]; t.direction = 'sendrecv'; q.sender = t.sender; if (voice && voice.track) await q.sender.replaceTrack(voice.track); }
        await pc.setLocalDescription(await pc.createAnswer()); sendNet({ t: 'rtc', to: q.v, d: { sdp: pc.localDescription.sdp, type: 'answer', n: d.n } });
      } else if (d.type === 'answer' && q.first && d.n === q.n && pc.signalingState === 'have-local-offer') await pc.setRemoteDescription({ type: 'answer', sdp: d.sdp });
      for (const c of q.wait.splice(0)) await pc.addIceCandidate(c).catch(() => {});
    });
  }
  function listen() { // who is talking right now
    if (!voice) return; const now = performance.now();
    for (const q of voice.peers.values()) { const r = q.pc.getReceivers()[0], s = r && r.getSynchronizationSources ? r.getSynchronizationSources()[0] : null; if (s && s.audioLevel > 0.015) q.last = now; }
    markSeats();
  }
  function markSeats() {
    const g = S.g; if (!g) return; const now = performance.now(), els = document.querySelectorAll('#seats .seat');
    g.seats.forEach((s, i) => { const el = els[i], x = net && i !== ME && inCall().find(c => c.name === s.name), q = x && voice && voice.peers.get(x.v); if (!el) return; el.classList.toggle('voice', !!x); el.classList.toggle('hush', !!x && !x.mic); el.classList.toggle('talk', !!(q && x.mic && q.last && now - q.last < 500)); });
  }
  function drawVoice() {
    const b = $('#b-voice'), n = inCall().length; b.hidden = !net || !S.g || !canTalk; markSeats(); if (b.hidden) return;
    const t = !voice ? n ? `Join voice (${n})` : 'Voice' : !voice.ready ? 'Joining' : voice.tap ? 'Tap to hear' : voice.mic ? 'Mic on' : 'Mic off', h = MIC(voice && voice.ready && !voice.mic) + `<span>${t}</span>`;
    if (b.innerHTML !== h) b.innerHTML = h; b.classList.toggle('on', !!(voice && voice.ready && voice.mic));
  }
  function voiceBox() { // the part in the table window
    if (!canTalk) return ''; const l = inCall(), far = voice ? l.filter(x => { const q = voice.peers.get(x.v); return q && q.pc.connectionState !== 'connected'; }) : [];
    return `<h3>Voice</h3><p id="v-state" role="status">${!voice ? l.length ? `In the call: ${esc(l.map(x => x.name).join(', '))}.` : 'Talk with everyone at the table while you play.' : !voice.ready ? 'Waiting for your microphone.' : far.length ? `Connecting to ${esc(far.map(x => x.name).join(', '))}.` : l.length < 2 ? 'You are in the call. Friends can join it from here.' : 'You are in the call.'}</p><div class="row">${voice ? `<button class="btn cream" type="button" id="v-mic">${voice.tap ? 'Tap to hear' : voice.mic ? 'Turn mic off' : 'Turn mic on'}</button><button class="btn" type="button" id="v-out">Leave voice</button>` : '<button class="btn cream" type="button" id="v-in">Join voice</button>'}</div>${voice && voice.ice ? `<p class="muted">${voice.relay ? 'The relay is ready for phones that cannot connect directly.' : 'The relay is not set up yet, so some phones may not connect.'} Voices are encrypted and never recorded.</p>` : ''}`;
  }
  let plug = 0; // headphones in or out during a call
  if (canTalk && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => { clearTimeout(plug); plug = setTimeout(() => { if (voice && voice.track) wake(true); }, 600); });
  $('#b-voice').onclick = () => voice ? toggleMic() : joinVoice();
  document.addEventListener('visibilitychange', () => { // phones stop the microphone when the game is not on screen
    const me = voice; if (!me || document.hidden) return; awake(); hearAll(); wake();
    setTimeout(() => { if (voice === me && me.track && (me.track.muted || me.track.readyState === 'ended')) openMic(me).then(drawVoice); }, 700);
  });

  // ---------- Online save ----------
  // The online copy is the main one. The device keeps a working copy, so the game also runs without internet,
  // and sends changes as soon as it can. A private code, made here, opens the same progress on any device.
  const OKEY = 'poker-night-online', ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let cloud = {}; try { cloud = JSON.parse(localStorage.getItem(OKEY)) || {}; } catch { /* not there yet */ }
  const random = n => { let t = ''; while (t.length < n) for (const x of crypto.getRandomValues(new Uint8Array(32))) if (x < 248 && t.length < n) t += ABC[x % 31]; return t; };
  const keepCloud = () => { try { localStorage.setItem(OKEY, JSON.stringify(cloud)); } catch { /* not saved */ } };
  const spaced = c => c.match(/.{4}/g).join('-'), played = d => d.stats.hands || d.past.length || Object.keys(d.lessons.done).length || d.daily.days || d.tour.played;
  let edits = 0, busy = false, looked = false, sent = 0, later = 0, trouble = '';
  const call = (method, code, body, q = '') => fetch(`${NET}/save${q}`, { method, headers: { Authorization: 'Bearer ' + code, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body, cache: 'no-store', signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined });
  const soon = ms => { clearTimeout(later); later = setTimeout(sync, ms); };
  function online() { // begins with what is already on this device
    if (!/^[A-Z2-9]{16}$/.test(cloud.code || '')) cloud = { code: random(16), dev: random(16), rev: 0, dirty: !!(S.g || played(S)), at: 0 };
    keepCloud();
    changed = () => { if (cloud.off) return; edits++; if (!cloud.dirty) { cloud.dirty = true; keepCloud(); } if (!later) soon(Math.max(4000, sent + 20000 - Date.now())); };
  }
  async function sync() {
    clearTimeout(later); later = 0; if (busy || paused || cloud.off || !canNet) return;
    if (navigator.onLine === false) { trouble = 'offline'; return onlineBox(); }
    busy = true; const at = edits, wasDirty = cloud.dirty; let retry = 0;
    try {
      if (!looked && !wasDirty) { // just opened, nothing waiting: is there something newer from another device?
        const a = await call('GET', cloud.code, null, `?rev=${cloud.rev}`);
        if (a.status === 200) { const m = await a.json(); if (!take(m)) retry = 5000; else looked = true; }
        else if (a.status === 204) looked = true; else if (a.status === 404) { looked = true; if (played(S)) cloud.dirty = true; } else throw 0;
      } else if (wasDirty) {
        const a = await call('PUT', cloud.code, JSON.stringify({ base: cloud.rev, dev: cloud.dev, data: saved() })); sent = Date.now();
        if (a.status === 200) { cloud.rev = (await a.json()).rev; cloud.dirty = edits !== at; cloud.at = Date.now(); looked = true; }
        else if (a.status === 409) { if (!choose(await a.json())) retry = 5000; } else throw 0;
      }
      trouble = '';
    } catch { trouble = navigator.onLine === false ? 'offline' : 'server'; retry = 60000; }
    busy = false; keepCloud(); onlineBox(); if (paused) return;
    if (retry) soon(retry); else if (cloud.dirty && !later) soon(Math.max(1000, sent + 20000 - Date.now()));
  }
  function take(m) { // put the online progress on this device; false when now is not the moment
    if (net || replay || document.querySelector('dialog[open]:not(#d-start)')) return false;
    const d = V.readBackup(JSON.stringify(m.data)); if (!d) return true;
    clearTimeout(timer); S = d; Object.assign(cloud, { rev: m.rev, dirty: false, at: m.at }); keepCloud(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* not saved */ }
    advice = null; fast = false; reveal = false; last = {}; if (S.g) { if ($('#d-start').open) $('#d-start').close(); draw(); go(); } else start(); return true;
  }
  function choose(m) { // both this device and another one have moved on
    if (net || replay || document.querySelector('dialog[open]')) return false;
    const d = V.readBackup(JSON.stringify(m.data)), hands = x => `${fmt(x.stats.hands)} hand${x.stats.hands === 1 ? '' : 's'}`; if (!d) { cloud.rev = m.rev; return true; }
    note('Which progress do you want?', `You played on two devices before they could connect. The other device has ${hands(d)}. This one has ${hands(S)}. The one you do not pick is replaced.`, [['Use the other device\'s', () => { cloud.dirty = false; if (!take(m)) { looked = false; soon(3000); } }], ['Keep this one', () => { cloud.rev = m.rev; cloud.dirty = true; keepCloud(); soon(0); }]]); return true;
  }
  function onlineBox() { // in Settings
    const el = $('#on-box'); if (!el) return;
    const when = cloud.at ? new Date(cloud.at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
    if (cloud.off) { put(el, '<p>Online save is off. Your progress is only on this device.</p><div class="row left"><button class="btn slim cream" type="button" id="on-start">Turn it on</button></div>'); $('#on-start').onclick = () => { cloud = {}; online(); cloud.dirty = true; soon(0); onlineBox(); }; return; }
    const state = !cloud.dirty && cloud.at ? `Saved online, ${when}.` : trouble === 'offline' ? 'You are offline. Your progress goes online when you connect.' : trouble ? 'The online save did not answer. It tries again by itself.' : 'Saving online.';
    if (!put(el, `<p class="tip" role="status">${state}</p><p class="muted">Your progress is kept online. This device holds only a working copy, so you can play without internet. Only game progress is sent, never your name.</p><p class="muted" style="margin-top:14px">Your save code</p><p class="code small">${spaced(cloud.code)}</p><p class="muted">Keep it in your notes. It opens your progress on another phone or computer, or after you delete the app. Anyone with the code can open it too, so keep it private.</p><div class="row left"><button class="btn slim cream" type="button" id="on-copy">Copy the code</button><button class="btn slim" type="button" id="on-other">Use another code</button></div><p id="on-msg" class="muted" role="status"></p><button class="link" type="button" id="on-off">Delete the online save</button>`)) return;
    $('#on-copy').onclick = async () => { try { await navigator.clipboard.writeText(spaced(cloud.code)); $('#on-msg').textContent = 'Copied. Paste it into your notes.'; } catch { $('#on-msg').textContent = 'Copying is blocked here. Press and hold the code to copy it.'; } };
    $('#on-other').onclick = useCode;
    $('#on-off').onclick = () => note('Delete the online save?', 'The online copy is removed for good and saving online stops. Progress on this device stays.', [['Keep it', null], ['Delete it', async () => { try { const a = await call('DELETE', cloud.code); if (!a.ok) throw 0; clearTimeout(later); later = 0; cloud = { off: true }; keepCloud(); } catch { const m = $('#on-msg'); if (m) m.textContent = 'That did not work. Check your internet and try again.'; } onlineBox(); }]]);
  }
  function useCode() {
    const d = $('#d-online'); d.innerHTML = top('Use your save code') + `<div class="body"><p>Type the code from your other device to continue here with the same progress.</p><label class="field">Save code<input id="c-code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24" placeholder="XXXX-XXXX-XXXX-XXXX"></label><p id="c-msg" class="tip" role="status"></p><div class="row"><button class="btn red" type="button" id="c-go">Load my progress</button></div></div>`;
    const say = t => { const m = $('#c-msg'); if (m) m.textContent = t; };
    $('#c-go').onclick = async () => {
      const code = $('#c-code').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!/^[A-Z2-9]{16}$/.test(code)) return say('A save code has 16 letters and numbers.');
      say('Looking'); let m, f; try { const a = await call('GET', code); if (a.status === 404) return say('There is no save with that code.'); if (!a.ok) throw 0; m = await a.json(); f = V.readBackup(JSON.stringify(m.data)); if (!f) throw 0; } catch { return say(navigator.onLine === false ? 'You are offline. Connect first.' : 'The online save did not answer. Try again in a minute.'); }
      const use = () => { clearTimeout(timer); clearTimeout(later); S = f; paused = true; cloud = { code, dev: cloud.dev || random(16), rev: m.rev, dirty: false, at: m.at }; keepCloud(); try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* not saved */ } location.reload(); };
      if (!played(S)) return use();
      say(''); note('Replace the progress here?', `The code opens ${fmt(f.stats.hands)} finished hands. This device has ${fmt(S.stats.hands)}.${cloud.off ? ' Progress on this device will be lost.' : ` You can come back to it with the code ${spaced(cloud.code)}.`}`, [['Cancel', null], ['Load it', use]]);
    };
    show(d);
  }

  if (canNet) { $('#b-friends').hidden = false; $('#b-friends').onclick = () => friends(); }

  $('#b-exit').onclick = leave; $('#b-learn').onclick = () => learn(); $('#b-stats').onclick = () => results(); $('#b-settings').onclick = settings; $('#b-practice').onclick = () => drill();

  // ---------- Start ----------
  new ResizeObserver(() => { size(); if (S.g) draw(); }).observe($('#table'));
  addEventListener('storage', e => { // the same game was opened in another tab
    if (e.key !== KEY || paused) return;
    paused = true; clearTimeout(timer); document.querySelectorAll('dialog[open]').forEach(d => d.close());
    note('Open in another tab', 'The game is running in another tab. Play there, or continue here instead.', [['Continue here', () => location.reload()]]);
  });
  load(); size();
  if (canNet) {
    online();
    addEventListener('online', () => soon(500)); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (cloud.dirty) sync(); } else { looked = false; soon(300); } });
    soon(300);
  }
  if (S.g) { draw(); go(); } else start();
  const link = /^#t=([A-Za-z2-9]{5})$/.exec(location.hash); // an invitation link
  if (link) { history.replaceState(null, '', location.pathname + location.search); if (canNet) friends('', link[1].toUpperCase()); }
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    const had = navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { const b = $('#b-update'); b.hidden = false; b.onclick = () => location.reload(); } });
  }
})();
