// Plays computer players against each other: are styles sane, are seats fair, are levels ordered?
require('../src/engine.js'); require('../src/hands.js'); require('../src/brain.js');
const P = globalThis.Poker, B = globalThis.Brain, H = +process.argv[2] || 3000;
function play(players, styles, hands) {
  const g = P.newTable(players), net = players.map(() => 0), st = players.map(() => ({ v: 0, r: 0 })); let sd = 0, act = 0, ms = 0, worst = 0;
  for (let h = 0; h < hands; h++) {
    g.seats.forEach(s => { s.stack = 2000; }); P.startHand(g);
    while (g.phase !== 'done') {
      if (g.phase === 'next') { P.step(g); continue; }
      const i = g.turn, t = performance.now(), d = B.decide(P.viewFor(g, i), styles[i]); const e = performance.now() - t; ms += e; act++; worst = Math.max(worst, e);
      P.act(g, d.action);
    }
    const vp = new Set(), pr = new Set(); g.log.forEach(e => { if (e.street === 0 && (e.t === 'call' || e.t === 'raise')) vp.add(e.seat); if (e.street === 0 && e.t === 'raise') pr.add(e.seat); });
    vp.forEach(i => st[i].v++); pr.forEach(i => st[i].r++); sd += g.result.showdown; g.result.net.forEach((x, i) => { net[i] += x; });
  }
  console.log(players.map((p, i) => `${p}: ${(net[i] / 20 / hands * 100).toFixed(1)} bb/100, plays ${(st[i].v / hands * 100).toFixed(0)}%, raises ${(st[i].r / hands * 100).toFixed(0)}%`).join('\n'), `\nshowdowns ${(sd / hands * 100).toFixed(0)}%  avg think ${(ms / act).toFixed(1)}ms worst ${worst.toFixed(0)}ms\n`);
}
for (const l of ['easy', 'medium', 'hard']) { console.log(l); const p = ['Maya', 'Otto', 'Rosa', 'Dex', 'Priya', 'Walt']; play(p, p.map(x => B.styleFor(x, l)), H); }
console.log('levels, same person'); { const p = ['easy', 'medium', 'hard', 'easy', 'medium', 'hard']; play(p, p.map(x => B.styleFor('Priya', x)), H * 20); }
console.log('coach against five medium'); { const p = ['Maya', 'Coach', 'Rosa', 'Dex', 'June', 'Walt']; play(p, p.map(x => x === 'Coach' ? B.COACH : B.styleFor(x, 'medium')), H); }
