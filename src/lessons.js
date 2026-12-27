/* The guided lessons: short pages, then questions. Answers are worked out by the rules engine
   and the coach wherever cards or numbers are involved. No screen code. */
(function (root) {
  'use strict';
  const { Poker: P, Brain: B, Review: V } = root;
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const mix = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const cards = s => s.split(' ').map(x => '23456789TJQKA'.indexOf(x[0]) * 4 + 'cdhs'.indexOf(x[1]));
  const lower = s => s[0].toLowerCase() + s.slice(1), pc = x => Math.round(x * 100);
  // A question with written answers. The first option given is the right one; the order is mixed.
  const q = (ask, opts, why, rows = []) => { const o = mix(opts); return { kind: 'pick', ask, opts: o, right: o.indexOf(opts[0]), why, rows }; };
  const numbers = (ask, right, others, why, rows, unit = '') => { const o = [right, ...mix([...new Set(others)].filter(x => x !== right && x > 0)).slice(0, 3)].sort((a, b) => a - b); return { kind: 'pick', ask, opts: o.map(x => x + unit), right: o.indexOf(right), why, rows: rows || [] }; };

  // ---------- Question makers ----------
  function nameHand() {
    const want = pick([1, 2, 3, 4, 4, 5, 5, 6, 6, 7]);
    for (;;) {
      const d = P.shuffledDeck(), hole = d.slice(0, 2), board = d.slice(2, 7), sc = P.evaluate(hole, board);
      if (P.category(sc) !== want || P.category(P.evaluate(board)) === want) continue;
      const near = [0, 1, 2, 3, 4, 5, 6, 7].filter(c => c !== want).sort((a, b) => Math.abs(a - want) - Math.abs(b - want)).slice(0, 4);
      return q('What is your best hand?', [want, ...mix(near).slice(0, 3)].map(c => P.CATS[c]), `Your best five make ${/^(Pair|Flush|Straight|Full)/.test(P.describe(sc)) ? 'a ' : ''}${lower(P.describe(sc))}.`, [['Your cards', hole], ['Shared cards', board]]);
    }
  }
  function higher() {
    const [a, b] = mix([1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 2).sort((x, y) => y - x);
    return q('Which hand wins?', [P.CATS[a], P.CATS[b]], `${P.CATS[a]} ranks above ${lower(P.CATS[b])}. Rarer hands rank higher.`);
  }
  function callCost() {
    const to = pick([50, 60, 80, 100, 120]), n = to - 20;
    return numbers(`You posted the big blind of 20. A player raises to ${to}. How much more do you put in to call?`, n, [to, to + 20, to - 10, to * 2], `Your 20 already counts, so you add ${n} to reach ${to}.`);
  }
  function minRaise() {
    const a = pick([20, 40, 60, 100]), k = pick([2, 3]), b = a * k, to = b + (b - a);
    return numbers(`After the flop someone bets ${a}, and the next player raises to ${b}. What is the smallest amount you can raise to?`, to, [b + 10, b + a / 2, b * 2, b * 3, b + a * 3].map(Math.round), `The last raise added ${b - a}. Yours must add at least the same, so ${b} plus ${b - a} is ${to}.`);
  }
  function give(g, hole) { // deal these two cards to the learner by swapping them with wherever they are
    hole.forEach((c, k) => { const mine = g.seats[0].cards; if (mine[k] === c) return; for (const pile of [mine, g.deck, ...g.seats.slice(1).map(s => s.cards)]) { const i = pile.indexOf(c); if (i >= 0) { pile[i] = mine[k]; mine[k] = c; return; } } });
  }
  const NAMES = ['Maya', 'Otto', 'Priya', 'Walt', 'June'];
  function holeIn(lo, hi) { for (;;) { const h = P.shuffledDeck().slice(0, 2), p = B.handPct(h); if (p > lo && p <= hi) return h; } }
  function asMove(g) {
    const v = P.viewFor(g, 0), d = B.coach(v), raise = d.action.type === 'raise' ? d.action : { type: 'raise', to: Math.max(v.minTo, Math.min(v.maxTo, Math.round((v.curBet * (v.street ? 1 : 2) + (v.pot + v.toCall) * 0.6) / 5) * 5)) };
    const opts = [v.canCheck ? null : { type: 'fold' }, { type: 'call' }, v.canRaise ? raise : null].filter(Boolean);
    return { kind: 'move', v, d, opts, costs: opts.map(a => a.type === d.action.type ? 0 : V.cost(v, d, a)), g };
  }
  // Six players. seat = places before the dealer button; everyone earlier folds, or the first one raises.
  function before(seat, lo, hi, raised) {
    const g = P.newTable(['You', ...NAMES]); g.button = (seat + 5) % 6; P.startHand(g); give(g, holeIn(lo, hi));
    for (let first = true; g.turn !== 0; first = false) P.act(g, raised && first ? { type: 'raise', to: 60 } : { type: 'fold' });
    return { ...asMove(g), strict: true };
  }
  // Three players see a cheap flop and the learner acts last. bet: the first opponent bets.
  function after(bet, want) {
    for (let t = 0; ; t++) {
      const g = P.newTable(['You', ...mix(NAMES).slice(0, 2)]); g.button = 2; P.startHand(g);
      while (g.phase === 'bet') P.act(g, { type: 'call' });
      P.step(g);
      const cat = P.category(P.evaluate(g.seats[0].cards, g.board)), base = P.category(P.evaluate(g.board)), strong = cat > base && (cat > 1 || Math.max(...g.seats[0].cards.map(c => c >> 2)) >= Math.max(...g.board.map(c => c >> 2)));
      if (strong !== (want === 'raise') || (!strong && cat > base && t < 40)) continue;
      if (bet) { P.act(g, { type: 'raise', to: 45 }); P.act(g, { type: 'fold' }); } else { P.act(g, { type: 'call' }); P.act(g, { type: 'call' }); }
      const m = asMove(g), best = m.d.action.type;
      if (best !== want && !(bet && want === 'raise' && best === 'call') && t < 60) continue;
      if (Math.max(...m.costs) >= 20 || t > 90) return m;
    }
  }
  function outsHand(turn) { for (;;) { const x = V.oddsQuestion(); if (x.kind === 'outs' && (!turn || x.board.length === 4)) return x; } }
  const made = x => x.cats.map(c => 'a ' + lower(P.CATS[c])).reverse().join(' or ');
  function countOuts() {
    const x = outsHand(), n = x.cards.length;
    return numbers(`How many unseen cards would give you ${made(x)}?`, n, [n - 4, n + 4, n - 1, n + 2, n + 7], `These ${n} cards do it: ${x.cards.map(c => P.TEXT(c)).join(' ')}.`, [['Your cards', x.hole], ['Shared cards', x.board]]);
  }
  const price = () => { for (;;) { const x = V.oddsQuestion(); if (x.kind === 'price') return x; } };
  function chanceOrPrice(want) {
    for (;;) {
      const x = outsHand(true), n = x.cards.length, chance = n / 46, pot = pick([80, 120, 160, 200, 240]), bet = Math.round(pot * pick([0.1, 0.125, 0.25, 0.5, 0.75, 1]) / 5) * 5, need = bet / (pot + bet + bet);
      if (Math.abs(chance - need) < 0.04 || (chance > need) !== want) continue;
      return { kind: 'pick', ask: `The pot was ${pot} and your only opponent bets ${bet}. Say you win only if the last card gives you ${made(x)}. Do you call?`, opts: [`Fold`, `Call ${bet}`], right: want ? 1 : 0, rows: [['Your cards', x.hole], ['Shared cards', x.board]],
        why: `${n} of the 46 unseen cards win for you, about ${pc(chance)}%. You pay ${bet} towards a final pot of ${pot + bet * 2}, so you need about ${pc(need)}%. ${want ? 'Your chance is better than the price, so call.' : 'The price is too high, so fold.'}` };
    }
  }
  function bluffPrice() {
    const pot = pick([40, 60, 80, 100, 120, 200]), [f, a] = pick([[0.5, 33], [1, 50], [2, 67], [0.25, 20]]), bet = pot * f;
    return numbers(`The pot is ${pot} and you bluff ${bet} with a hand that cannot win. How often must everyone fold for you to break even?`, a, [20, 33, 50, 67, 80], `You risk ${bet} to win ${pot}. ${bet} out of ${pot + bet} is about ${a}%, so everyone must fold at least that often.`, [], '%');
  }

  // ---------- The lessons ----------
  // pages: t title, p paragraphs, rows [label, cards, cards that light up]. ask: makes the questions.
  const some = (list, n) => mix(list).slice(0, n).map(f => f());
  const LIST = [
    { id: 'goal', part: 'The basics', name: 'How you win a pot', sum: 'Your cards, the shared cards and the two ways to win.', pages: [
      { t: 'Two ways to win', p: ['Every hand of poker is a contest for the pot, the chips in the middle.', 'You win it by having the best hand at the end, or by betting so that everyone else gives up.'] },
      { t: 'Your two cards', p: ['You get two cards that only you can see. The other players get two each.'], rows: [['Your cards', 'Ah Kh']] },
      { t: 'The shared cards', p: ['Up to five cards are dealt face up in the middle. Everyone can use them. Three come first, called the flop. Then one more, the turn, and a last one, the river.'], rows: [['Flop', '9h 4s 2h'], ['Turn', 'Kd'], ['River', '7h']] },
      { t: 'Your best five', p: ['Your hand is the best five cards out of those seven. Here the five hearts make a flush, so the pair of kings does not matter.'], rows: [['Your cards', 'Ah Kh', 'Ah Kh'], ['Shared cards', '9h 4s 2h Kd 7h', '9h 2h 7h']] }],
      ask: () => some([
        () => q('How many cards make up your final hand?', ['Five', 'Two', 'Three', 'Seven'], 'You pick the best five from your two cards and the five shared ones.'),
        () => q('How many cards does the flop have?', ['Three', 'One', 'Two', 'Five'], 'The flop is three cards at once. The turn and the river are one card each.'),
        () => q('Who can use the shared cards?', ['Everyone still in', 'Only the dealer', 'Only the player who bet last'], 'Shared cards belong to everyone, which is why hands are often close.'),
        () => q('You bet and every other player folds. What happens?', ['You win the pot at once', 'You must show your cards first', 'The rest of the cards are dealt'], 'When only one player is left, the hand is over. You do not even have to show.'),
        () => q('What comes after the flop?', ['The turn', 'The river', 'The showdown'], 'The order is flop, turn, river.'),
        () => q('Can your best hand be all five shared cards?', ['Yes', 'No, you must use one of yours', 'No, you must use both of yours'], 'You use whichever five cards are best. If the shared cards alone are best, everyone still in has the same hand.')], 5) },
    { id: 'ranks', part: 'The basics', name: 'The hands in order', sum: 'From a pair up to a straight flush.', pages: [
      { t: 'Matching cards', p: ['Most hands are won with cards of the same rank. More matches beat fewer.'], rows: [['Pair', 'Qs Qd'], ['Two pair', 'Qs Qd 7h 7c'], ['Three of a kind', 'Qs Qd Qh'], ['Four of a kind', 'Qs Qd Qh Qc']] },
      { t: 'All five cards', p: ['Three hands need all five cards. A straight is five in a row, a flush is five of one suit, and a full house is three of one rank with two of another.'], rows: [['Straight', '6c 7d 8s 9h Tc'], ['Flush', '2s 6s 8s Js As'], ['Full house', 'Kh Ks Kd 7c 7h']] },
      { t: 'The full order', p: ['From best to worst: straight flush, four of a kind, full house, flush, straight, three of a kind, two pair, pair, high card.', 'The rule behind it is simple. The harder a hand is to get, the higher it ranks. The one people mix up is that a flush beats a straight.'] }],
      ask: () => mix([nameHand(), nameHand(), nameHand(), higher(), higher()]) },
    { id: 'close', part: 'The basics', name: 'Close calls and ties', sum: 'What decides it when two players have the same hand.', pages: [
      { t: 'The higher pair wins', p: ['If two players both have a pair, the higher pair wins. The same goes for every other kind of hand.'] },
      { t: 'The kicker', p: ['If the pairs are equal, the next highest card decides. It is called the kicker. Here both have a pair of aces, but the king beats the nine.'], rows: [['Ana', 'Ac Kd', 'Ac Kd'], ['Ben', 'Ad 9c', 'Ad'], ['Shared cards', 'As 8h 6d 4c 2s', 'As']] },
      { t: 'Splitting the pot', p: ['Only five cards count. If the best five are equal, the pot is split, whatever the other cards are. Suits never break a tie.', 'Here both play the straight on the table.'], rows: [['Ana', 'Ac 2d'], ['Ben', 'Kc Kd'], ['Shared cards', '5h 6s 7d 8c 9h', '5h 6s 7d 8c 9h']] }],
      ask: () => Array.from({ length: 5 }, () => V.winnerQuestion()) },
    { id: 'turn', part: 'The basics', name: 'What you can do on your turn', sum: 'Check, call, raise and fold, and what each one costs.', pages: [
      { t: 'The blinds', p: ['Before the cards are dealt, two players must bet. The small blind puts in 10 and the big blind puts in 20. This gives everyone something to play for.', 'The dealer button moves one seat each hand, so everyone takes their turn at paying.'] },
      { t: 'If nobody has bet', p: ['You can check, which means staying in for free, or you can bet.', 'Never fold when you can check. It costs nothing to stay.'] },
      { t: 'If somebody has bet', p: ['You can fold and give up the hand, call to match the bet, or raise to make it bigger.', 'A raise must add at least as much as the last bet or raise did.'] },
      { t: 'When a round ends', p: ['A betting round ends once everyone still in has put in the same amount. Then the next shared card is dealt.', 'If you run out of chips you are all in. You stay in the hand, but you can only win as much from each player as you put in.'] }],
      ask: () => [callCost(), minRaise(), ...some([
        () => q('Nobody has bet and your cards are poor. What is best?', ['Check', 'Fold'], 'Checking is free and you might improve. Folding gives up for nothing.'),
        () => q('What does it mean to call?', ['Match the current bet', 'Make the bet bigger', 'Ask to see the cards'], 'Calling keeps you in at the current price.'),
        () => q('Which player pays the big blind?', ['The second player left of the button', 'The player on the button', 'Whoever won the last hand'], 'The small blind sits just left of the button, and the big blind is next.'),
        () => q('You are all in for 200, and two others keep betting. What can you win?', ['Up to 200 from each player', 'Every chip that is bet', 'Nothing, you are out'], 'You can only win from each player as much as you put in. The rest goes to a side pot between the others.')], 3)] },
    { id: 'starts', part: 'Before the flop', name: 'Good starting hands', sum: 'Why folding most hands is the first step to winning.', pages: [
      { t: 'Fold most of the time', p: ['Good players at a full table play only about one hand in four. Weak cards win small pots and lose big ones.', 'This one habit saves beginners more chips than any other.'] },
      { t: 'Hands to raise', p: ['Big pairs, and two high cards together, are strong from any seat. Best of all is a pair of aces.'], rows: [['Big pairs', 'Ah As'], ['High cards', 'Ad Kc'], ['High and same suit', 'Qh Kh']] },
      { t: 'Hands that look better than they are', p: ['One high card with a low one is a trap. If you hit the high card, someone with a better kicker often beats you.', 'Two cards of the same suit help a little, not a lot. You make a flush by the river only about 6 times in 100.'], rows: [['Fold these', 'Ks 2d'], ['And these', 'Jc 3c']] },
      { t: 'Raise when you play', p: ['When you are first in with a good hand, raise. Around two and a half times the big blind is normal.', 'Everyone may fold and give you the blinds, and players with weaker hands pay more to stay.'] }],
      ask: () => mix([before(2, 0, 0.1), before(2, 0, 0.12), before(2, 0.42, 1), before(2, 0.35, 0.8), before(3, pick([0, 0.4]) || 0.4, 1)]) },
    { id: 'seat', part: 'Before the flop', name: 'Why your seat matters', sum: 'Play more hands when you act late.', pages: [
      { t: 'Acting last is an advantage', p: ['After the flop the player on the dealer button acts last. They see what everyone else does before they choose.', 'That is worth chips on every hand, so good players play more hands there.'] },
      { t: 'Early seats', p: ['If you act first before the flop, five players can still wake up with a strong hand. Play only about the best 17% of hands.'], rows: [['Fold early', 'Jd Tc'], ['Raise early', 'Ac Qc']] },
      { t: 'Late seats', p: ['On the button, if everyone has folded, only the blinds are left to beat. You can raise with about 45% of hands.'], rows: [['Raise on the button', 'Jd Tc'], ['This too', '9s 8s']] }],
      ask: () => mix([before(3, 0.23, 0.38), before(0, 0.2, 0.38), before(0, 0.2, 0.38), before(3, 0, 0.12), q('Who acts last after the flop?', ['The player on the button', 'The big blind', 'The player with the most chips'], 'The button acts last on the flop, the turn and the river.')]) },
    { id: 'raised', part: 'Before the flop', name: 'When someone has raised', sum: 'Tighten up, and know when to raise back.', pages: [
      { t: 'A raise is information', p: ['A player who raises usually has a good hand. Hands that were fine to open with are often not good enough to call with.'] },
      { t: 'Three groups', p: ['With the very best hands, raise again. About the top 6% is right.', 'With good hands, call and see the flop. With everything else, fold, even if you would have raised it yourself.'], rows: [['Raise again', 'Kh Kd'], ['Call', 'As Td'], ['Fold', 'Jd Tc']] },
      { t: 'From the big blind', p: ['In the big blind you have already paid part of the price, so you can call a little more often. You still act early after the flop, so do not call with everything.'] }],
      ask: () => mix([before(0, 0, 0.04, true), before(0, 0.08, 0.14, true), before(0, 0.24, 0.4, true), before(1, 0.24, 0.42, true), before(1, 0.4, 1, true)]) },
    { id: 'outs', part: 'After the flop', name: 'Counting your outs', sum: 'How many cards can save you, and how often they come.', pages: [
      { t: 'What an out is', p: ['An out is an unseen card that would give you a strong hand. Here you have four hearts. There are 13 hearts in the deck, so 9 are left.'], rows: [['Your cards', 'Ah 8h', 'Ah 8h'], ['Shared cards', 'Kh 5h 2c', 'Kh 5h']] },
      { t: 'Straight draws', p: ['With four in a row, open at both ends, 8 cards complete it: four at each end. With a gap in the middle, only 4 do.'], rows: [['8 outs', '6c 7d 8s 9h'], ['4 outs', '6c 7d 9s Th']] },
      { t: 'From outs to a chance', p: ['Double your outs to get the chance of hitting on the next card, in percent. Nine outs is about 18%. The true figure is 19%, which is close enough at the table.'] }],
      ask: () => mix([countOuts(), countOuts(), countOuts(), outsHand(), outsHand()]) },
    { id: 'price', part: 'After the flop', name: 'The price of a call', sum: 'Pot odds, the most useful sum in poker.', pages: [
      { t: 'What you pay and what you can win', p: ['Say the pot is 100 and your opponent bets 50. You must pay 50, and the final pot will be 200.', 'You are buying a quarter of that pot, so you need to win at least 25% of the time.'] },
      { t: 'The sum', p: ['Divide your call by the final pot, with your call included. 50 out of 200 is 25%.', 'You do not need to be the favourite. You only need to win more often than the price asks.'] },
      { t: 'Worth remembering', p: ['Against a bet of half the pot you need 25%. Against a bet of the whole pot you need 33%. Against a quarter of the pot you need about 17%.'] }],
      ask: () => Array.from({ length: 5 }, price) },
    { id: 'chance', part: 'After the flop', name: 'Chance against price', sum: 'Put the last two lessons together.', pages: [
      { t: 'Compare two numbers', p: ['Count your outs and double them. That is your chance on the next card. Then work out the price of the call.', 'If your chance is higher than the price, call. If it is lower, fold.'] },
      { t: 'An example', p: ['Nine cards give you a flush, so your chance is about 19%. The pot was 100 and your opponent bets 100. You need 33%, so fold.', 'If they had bet only 20, you would need 14%. Then you call.'], rows: [['Your cards', 'Qs Js', 'Qs Js'], ['Shared cards', '9s 4s 2d Kh', '9s 4s']] },
      { t: 'This is the coach\'s bar', p: ['At the table the coach shows the same thing. The gold bar is your chance to win, and the white line is the price. If the bar passes the line, playing on gains chips over time.'] }],
      ask: () => mix([true, true, false, false, Math.random() < 0.5]).map(chanceOrPrice) },
    { id: 'value', part: 'After the flop', name: 'Betting your good hands', sum: 'Make weaker hands pay to stay.', pages: [
      { t: 'Bet when you are probably ahead', p: ['If worse hands will call, a bet earns you chips. Checking gives everyone the next card for free, and it may beat you.'], rows: [['Your cards', 'As Kd', 'As'], ['Shared cards', 'Ah 9d 4c', 'Ah']] },
      { t: 'How much', p: ['Between half the pot and three quarters is a good size. Tiny bets give draws a cheap price. Huge bets scare away the hands you beat.'] },
      { t: 'Check the middle hands', p: ['With a hand like a small pair, a bet often makes worse hands fold and better ones call. That is the worst of both. Check, and try to see the next card cheaply.'] }],
      ask: () => mix([after(false, 'raise'), after(false, 'raise'), after(false, 'raise'), after(false, 'call'), after(false, 'call')]) },
    { id: 'bluff', part: 'After the flop', name: 'Bluffing, and who to bluff', sum: 'When a bet with nothing makes sense.', pages: [
      { t: 'What a bluff needs', p: ['A bluff wins only if everyone folds. So bluff one opponent, not three, and choose someone who can fold.', 'Tap a player at the table to see how often they fold.'] },
      { t: 'The price of a bluff', p: ['Bet half the pot, and it must work one time in three. Bet the whole pot, and it must work half the time.'] },
      { t: 'The best cards to bluff with', p: ['Bluff with a draw. If they fold you win now, and if they call you may still hit.'], rows: [['Your cards', 'Td 9d'], ['Shared cards', '8d 7c 2d']] },
      { t: 'When not to', p: ['Do not bluff players who call a lot. Bet your good hands against them instead. And do not bluff just because you have lost a few pots.'] }],
      ask: () => [bluffPrice(), bluffPrice(), ...some([
        () => q('Who is the best player to bluff?', ['One who often folds after the flop', 'One who hates folding a pair', 'One who calls almost everything'], 'A bluff works only when they fold.'),
        () => q('You have nothing. When is a bluff most likely to work?', ['Against one opponent', 'Against three opponents', 'Against four opponents'], 'Every extra player is one more who may have something.'),
        () => q('Which hand is best for a bluff on the flop?', ['Four cards to a flush', 'A small pair', 'Nothing at all'], 'The draw can still win if you are called. A small pair is better checked.'),
        () => q('A player who calls almost everything is still in. You have a strong hand. What now?', ['Bet it', 'Check and hide it', 'Bluff later instead'], 'They will pay you. Betting good hands is how you beat players who call too much.')], 3)] },
    { id: 'final', part: 'After the flop', name: 'Final test', sum: 'Ten questions from every lesson. Get eight right.', pages: [
      { t: 'Everything together', p: ['Ten mixed questions. Take your time, there is no clock.', 'Judge each choice by the cards and the price, not by how you think it will turn out.'] }],
      ask: () => mix([V.winnerQuestion(), nameHand(), minRaise(), before(3, 0.23, 0.38), before(0, 0.2, 0.38), before(0, 0.24, 0.4, true), price(), chanceOrPrice(Math.random() < 0.5), after(false, 'raise'), after(true, 'fold')]) }
  ];
  LIST.forEach(l => { l.need = l.id === 'final' ? 8 : 4; });
  // Which lesson helps with which habit (Review.HABITS).
  const FOR = { loose: 'starts', tight: 'seat', limp: 'starts', sticky: 'chance', scared: 'price', missed: 'value', pushy: 'bluff' };
  root.Lessons = { LIST, FOR, cards };
})(globalThis);
