/* Famous situations: hands set up card by card and played through the real engine. No screen code.
   line: every action in order. A string or number is played as it stands ('fold', 'call' (or check), a raise size).
   An object is the learner's decision: opts, the right one, and why. The hand goes on with the right one. */
(function (root) {
  'use strict';
  const P = root.Poker, cards = s => s ? s.split(' ').map(x => '23456789TJQKA'.indexOf(x[0]) * 4 + 'cdhs'.indexOf(x[1])) : [];
  const F = 'fold', C = 'call';
  const LIST = [
    { id: 'aces', name: 'Aces that are probably beaten', sum: 'The best start can still lose.', names: ['You', 'Otto', 'Priya'], button: 0, holes: ['As Ac', 'Ah Qh', '9d 4s'], board: 'Jh Th 4c 9h 2d',
      line: [50, C, F, C, 80, C, C, 180, 700, { say: 'You have a pair of aces. Otto is very patient, called you twice, and now raises on the turn.', opts: [F, C, 1870], right: 0, why: 'You need to win 31% of the time to call. A patient player who raises here has a flush, a straight or three of a kind far more often than that. Aces are only one pair. Letting them go is one of the hardest and most useful skills in poker.' }],
      end: 'Otto had the ace and queen of hearts, a flush. You lost 310 instead of all 2,000.' },
    { id: 'bluff', name: 'The big bluff on the last card', sum: 'When your story makes sense.', names: ['You', 'Walt', 'Kofi'], button: 0, holes: ['As 5s', 'Jd 3c', '9h 8h'], board: 'Ks 9s 4d 2c Qh',
      line: [50, F, C, C, 70, C, C, 160, C, C, { say: 'Your flush never came. Ace high will not win if the cards are shown. Kofi is disciplined and only called along the way.', opts: [C, 40, 380], right: 2, why: 'You have bet every round, so a strong hand is easy to believe, and holding the ace of spades makes it less likely that Kofi has a strong draw or a big ace. Betting 380 to win 570 must work 40% of the time. A bet of 40 gives Kofi a cheap call and never works. Against someone who hates folding, check instead.' }],
      end: 'Kofi thought for a while and folded a pair of nines.' },
    { id: 'catch', name: 'Calling a possible bluff', sum: 'You do not need to be sure.', names: ['You', 'Rosa', 'Dex'], button: 1, holes: ['Kh Jd', '7c 2s', 'Th 9h'], board: 'Kd 8h 6h 3c 2d',
      line: [F, 60, C, 70, C, 150, C, 280, { say: 'You called two bets with a pair of kings. Now Dex, who loves to bluff, bets half the pot.', opts: [F, C], right: 1, why: 'You call 280 to win a final pot of 1,120, so you need to win only 25% of the time. The hearts and the straight draws all missed, so Dex has plenty of failed draws to bluff with. You will be wrong often, and calling still gains chips.' }],
      end: 'Dex had ten and nine of hearts, a draw that missed.' },
    { id: 'short', name: 'Down to your last chips', sum: 'Why a short stack moves all in.', names: ['You', 'June', 'Priya', 'Otto'], button: 0, stacks: [160, 2000, 2000, 2000], holes: ['Ad 8d', 'Jc 4h', 'Qs 9d', '7h 2c'], board: 'Kc Ts 5d 5h 3s',
      line: [F, { say: 'You have 160 chips left, only eight big blinds. Everyone before you folded.', opts: [F, C, 160], right: 2, why: 'With so few chips there is no room to call and see what happens. Going all in gives you two ways to win. The blinds may fold, and if someone calls, an ace is often ahead or has a fair chance. Waiting only lets the blinds eat your stack.' }, F, F],
      end: 'Both blinds folded. You picked up 30 chips without a fight, almost a fifth of your stack.' },
    { id: 'set', name: 'The hidden monster', sum: 'Slow down, or build the pot?', names: ['You', 'Walt', 'June'], button: 0, holes: ['7c 7d', 'Kd Jd', 'Tc 4s'], board: 'Kh 7s 2c 9d 3h',
      line: [50, C, F, C, { say: 'You flopped three sevens, and nobody can see it. Walt checks. Walt hates folding a pair.', opts: [C, 80], right: 1, why: 'Hiding a monster feels clever, but it wins small pots. Walt will call with any king, so start building the pot now. Checking also gives a free card to hands that could beat you later.' }, C,
        C, { say: 'Walt called, and the turn changes nothing. Walt checks again.', opts: [C, 40, 210], right: 2, why: 'Walt has something and does not like to fold. A bet of about three quarters of the pot earns far more than a small one, and it leaves a big bet for the river.' }, C],
      end: 'Walt had a pair of kings and called you down.' },
    { id: 'kicker', name: 'Top pair, poor kicker', sum: 'A bet and a raise in front of you.', names: ['You', 'Maya', 'Otto', 'Dex'], button: 2, holes: ['Ac 4d', 'As Qh', '9h 9d', '8c 5c'], board: 'Ah Kd 9c 6s 2h',
      // Dex is in the small blind, you are in the big blind
      line: [60, C, F, C, C, 100, 320, { say: 'You called from the big blind and hit a pair of aces. You checked, Maya bet, and patient Otto raised.', opts: [F, C, 1000], right: 0, why: 'Two players say they are strong, and Otto rarely raises without a very good hand. Any other ace has you beaten because your four is a weak side card. Top pair is good against one small bet, not against a bet and a raise.' }],
      end: 'Maya had ace queen. Otto had three nines. Your pair of aces was third best.' },
    { id: 'draw', name: 'The flush draw and its price', sum: 'Same cards, two different answers.', names: ['You', 'Walt', 'Dex', 'Rosa'], button: 0, holes: ['6h 5h', 'Qs Js', 'Kc 9c', 'Kd Tc'], board: 'Kh 9h 3c 2s Th',
      line: [C, C, C, C, C, 40, C, { say: 'You have four hearts. Dex bets half the pot and Rosa calls.', opts: [F, C], right: 1, why: 'Nine hearts complete your flush, so the next card helps about 19% of the time. You pay 40 to win a final pot of 200, which needs 20%. That is nearly even now, and when the heart comes you can win much more from two players, so call.' }, F,
        240, F, { say: 'No heart on the turn. This time Dex bets more than the whole pot, and Rosa folds.', opts: [F, C], right: 0, why: 'Your chance is still about 20%, but now you pay 240 to win a final pot of 680. That needs 35%. The same draw is a call at one price and a fold at another.' }],
      end: 'The last card would have been a heart. Folding was still right. You judge the choice by the price, not by the card that came.' },
    { id: 'jacks', name: 'Jacks before the flop', sum: 'Raise, raise and raise again.', names: ['You', 'June', 'Rosa', 'Maya', 'Kofi', 'Otto'], button: 0, holes: ['Jc Js', '8d 3s', 'Th 6c', 'Qc Qd', 'Ad Kh', 'Kc Ks'], board: '9s 5c 2d 7h Ah',
      line: [60, 200, 600, { say: 'Maya raised, Kofi raised again, and now patient Otto raises a third time. You have a pair of jacks.', opts: [F, C, 2000], right: 0, why: 'Jacks look great, and on most hands you should play them. But three raises in a row, the last from the most patient player at the table, means queens, kings, aces or ace king. You would be behind or in a coin toss, and other players can still raise again.' }],
      end: 'Otto had kings, Maya had queens and Kofi had ace king. Folding cost you nothing.' },
    { id: 'middle', name: 'The middle pair on the river', sum: 'When a bet gains nothing.', names: ['You', 'Priya', 'June'], button: 0, holes: ['9d 8d', 'Qc Jc', 'Kc 2h'], board: 'Qh 9c 4s 4d Kh',
      line: [50, C, F, C, C, C, C, C, { say: 'Nobody bet the flop or the turn. Priya checks the river to you. You have a pair of nines, with a queen and a king on the table.', opts: [C, 90], right: 0, why: 'Ask who would call. A queen or a king calls and beats you. A worse hand folds. So a bet wins nothing extra and loses more when you are behind. Turn the cards over for free and win when you are ahead.' }],
      end: 'Priya had a pair of queens. A bet would have cost you another 90.' },
    { id: 'value', name: 'Getting paid', sum: 'How big to bet when you know you are ahead.', names: ['You', 'June', 'Rosa'], button: 0, holes: ['Ad Td', 'Js 5h', 'Kc Qc'], board: 'Kd 7d 3s 2d 8c',
      line: [50, F, C, C, 70, C, C, 150, C, C, { say: 'You made the best possible flush. Rosa has called every bet and checks once more. Rosa calls a lot and rarely raises.', opts: [C, 50, 400], right: 2, why: 'Against someone who loves to call, make them pay. A bet of 50 wins 50. A bet of 400 wins 400 almost as often. Checking wins nothing more. Most of the chips you make in poker come from big bets with good hands, not from bluffs.' }],
      end: 'Rosa called with a pair of kings, and you won a big pot.' }
  ];

  // The exact deck that gives these cards. The engine deals from the end and burns one card before each street.
  function deck(s) {
    const n = s.names.length, order = Array.from({ length: n }, (_, k) => (s.button + 1 + k) % n), h = s.holes.map(cards), b = cards(s.board);
    const known = new Set([...h.flat(), ...b]), rest = Array.from({ length: 52 }, (_, i) => i).filter(c => !known.has(c));
    const out = [...order.map(i => h[i][0]), ...order.map(i => h[i][1]), rest.pop(), b[0], b[1], b[2], rest.pop(), b[3], rest.pop(), b[4]];
    return [...rest, ...out.reverse()];
  }
  const toAct = a => typeof a === 'number' ? { type: 'raise', to: a } : { type: a };
  // Plays up to decision number k. Returns the question, or null when there is none left.
  function at(s, k) {
    const n = s.names.length, g = P.newTable(s.names); g.button = (s.button - 1 + n) % n;
    if (s.stacks) g.seats.forEach((x, i) => { x.stack = s.stacks[i]; });
    P.startHand(g, undefined, deck(s));
    for (const a of s.line) {
      while (g.phase === 'next') P.step(g);
      const ask = typeof a === 'object';
      if (ask && k-- === 0) return { kind: 'move', v: P.viewFor(g, 0), g, opts: a.opts.map(toAct), right: a.right, why: a.why, say: a.say };
      P.act(g, toAct(ask ? a.opts[a.right] : a));
    }
    return null;
  }
  const size = s => s.line.filter(a => typeof a === 'object').length;
  root.Spots = { LIST, at, size, cards };
})(globalThis);
