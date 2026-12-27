// Ranks the 169 starting hands by simulated win rate, blending one and three random opponents.
require('../src/engine.js');
const fs = require('fs'), path = require('path'), P = globalThis.Poker, R = '23456789TJQKA', rows = [];
const T = +process.argv[2] || 60000;
for (let h = 12; h >= 0; h--) for (let l = h; l >= 0; l--) for (const s of h === l ? [''] : ['s', 'o']) {
  const hole = [h * 4, l * 4 + (s === 's' ? 0 : 1)], deck = [];
  for (let c = 0; c < 52; c++) if (!hole.includes(c)) deck.push(c);
  let one = 0, three = 0;
  for (let t = 0; t < T; t++) {
    for (let i = 0; i < 11; i++) { const j = i + Math.floor(Math.random() * (50 - i)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    const b = deck.slice(0, 5), me = P.evaluate(hole, b), o = [5, 7, 9].map(i => P.evaluate([deck[i], deck[i + 1]], b));
    one += me > o[0] ? 1 : me === o[0] ? 0.5 : 0;
    const m = Math.max(...o); three += me > m ? 1 : me === m ? 1 / (1 + o.filter(x => x === m).length) : 0;
  }
  rows.push([R[h] + R[l] + s, one / T + 1.5 * three / T]);
}
rows.sort((a, b) => b[1] - a[1]);
fs.writeFileSync(path.join(__dirname, '../src/hands.js'), `/* Made by tools/make-hand-order.js: starting hands, best first. */\nglobalThis.HAND_ORDER = '${rows.map(r => r[0]).join(' ')}'.split(' ');\n`);
