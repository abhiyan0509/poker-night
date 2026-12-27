/* One table: who sits there, the hand being played, and what each player may see. No network code. */
import './hands.js';
import './engine.js';
import './brain.js';
const { Poker: P, Brain: B } = globalThis;
export const TIMES = { turn: 40000, gone: 12000, street: 1000, runout: 1600, next: 7000, forget: 24 * 3600e3 };
const CHIPS = 2000, MAX = 6;
export const cleanName = x => String(x ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12) || 'Player';

export const newRoom = code => ({ code, players: [], g: null, on: false, due: 0, host: null, last: null, hands: 0, bots: 0, level: 'medium' });
const find = (r, id) => r.players.find(p => p.id === id);
const ready = r => r.players.filter(p => p.here && !p.left && !p.away), people = r => r.players.filter(p => !p.bot && !p.left);
// Computer players fill empty seats and give them up when a person needs one. Only between hands.
function seatBots(r) {
  const want = Math.min(r.bots, MAX - people(r).length), have = r.players.filter(p => p.bot);
  have.slice(want).forEach(b => r.players.splice(r.players.indexOf(b), 1));
  for (let k = have.length; k < want; k++) {
    const free = B.PEOPLE.map(p => p.name).filter(n => !r.players.some(p => p.name.toLowerCase() === n.toLowerCase())), name = free[P.randomInt(free.length)];
    r.players.push({ id: 'bot:' + name, name, bot: true, here: true, stack: CHIPS, buys: 1, missed: 0 });
  }
}
export function setBots(r, id, n, level) {
  if (r.host !== id || !Number.isInteger(n) || n < 0 || n > MAX - 1 || !B.LEVELS[level]) return false;
  r.bots = n; r.level = level; if (!r.on) seatBots(r); return true;
}

export function join(r, id, name) {
  let p = find(r, id);
  if (!p) {
    if (people(r).length >= MAX) return 'full';
    name = cleanName(name); for (let k = 2; r.players.some(x => x.name.toLowerCase() === name.toLowerCase()); k++) name = `${cleanName(name).slice(0, 10).replace(/ \d$/, '')} ${k}`;
    p = { id, name, stack: CHIPS, buys: 1, missed: 0 }; r.players.push(p);
  }
  p.here = true; p.left = false; p.away = false; p.missed = 0;
  if (!r.host || !find(r, r.host)?.here) r.host = id;
  if (!r.on) seatBots(r);
  return null;
}
export function gone(r, id, now, left) {
  const p = find(r, id); if (!p) return;
  p.here = false; if (left) p.left = true;
  if (r.host === id) r.host = (r.players.find(x => x.here && !x.bot) || {}).id || r.host;
  const g = r.g; if (g && g.phase === 'bet' && g.ids[g.turn] === id) r.due = Math.min(r.due, now + (left ? 0 : TIMES.gone));
  if (!g || g.phase === 'done') tidy(r);
}
export function back(r, id, now) { const g = r.g; if (g && g.phase === 'bet' && g.ids[g.turn] === id) r.due = now + TIMES.turn; }
const tidy = r => { r.players = r.players.filter(p => !p.left); };

export function start(r, now) {
  if (r.on || ready(r).length < 2 || !ready(r).some(p => !p.bot)) return false;
  r.on = true; deal(r, now); return true;
}
function deal(r, now) {
  tidy(r); seatBots(r); const who = ready(r);
  if (who.length < 2 || !who.some(p => !p.bot)) { r.on = false; r.g = null; r.due = 0; return; }
  who.forEach(p => { if (p.stack <= 0) { p.stack = CHIPS; p.buys++; } });
  const g = P.newTable(who.map(p => p.name), { buyIn: CHIPS }), at = who.findIndex(p => p.id === r.last);
  if (at >= 0) g.button = at; // the engine moves it one seat on
  g.handNo = r.hands++; g.ids = who.map(p => p.id); g.seats.forEach((s, i) => { s.stack = who[i].stack; });
  P.startHand(g); r.last = g.ids[g.button]; r.g = g; wait(r, now);
}
function wait(r, now) { // when does something happen by itself?
  const g = r.g;
  if (g.phase === 'bet') { const p = find(r, g.ids[g.turn]); r.due = now + (p?.bot ? 800 + P.randomInt(900) : !p || p.left ? 600 : p.here ? TIMES.turn : TIMES.gone); }
  else if (g.phase === 'next') r.due = now + (P.isRunout(g) && g.street < 3 ? TIMES.runout : TIMES.street);
  else { g.seats.forEach((s, i) => { const p = find(r, g.ids[i]); if (p) p.stack = s.stack; }); r.due = now + TIMES.next; }
}
// A player's move. seen is the length of the log they were looking at, so a late tap cannot hit the wrong turn.
export function act(r, id, a, seen, now) {
  const g = r.g; if (!g || g.phase !== 'bet' || g.ids[g.turn] !== id || seen !== g.log.length || !a || !['fold', 'call', 'raise'].includes(a.type)) return false;
  try { P.act(g, a.type === 'raise' ? { type: 'raise', to: Number(a.to) } : { type: a.type }); } catch { return false; }
  sitIn(r, id); wait(r, now); return true;
}
export function tick(r, now) { // time is up for whatever was due
  if (!r.due || now < r.due) return false;
  const g = r.g; if (!g) { r.due = 0; return false; }
  if (g.phase === 'bet') {
    const p = find(r, g.ids[g.turn]);
    if (p?.bot) { try { P.act(g, B.decide(P.viewFor(g, g.turn), { ...B.styleFor(p.name, r.level), trials: 400 }).action); } catch { P.act(g, { type: P.legal(g).canCheck ? 'call' : 'fold' }); } wait(r, now); return true; }
    if (p && ++p.missed >= 2) p.away = true; // sits out from the next hand until they come back
    P.act(g, { type: P.legal(g).canCheck ? 'call' : 'fold' }); wait(r, now);
  } else if (g.phase === 'next') { P.step(g); wait(r, now); }
  else deal(r, now);
  return true;
}
// A quick reaction: who said it, as seen from each player's own seat. Null when it is too soon or they have no seat.
export const PHRASES = 8;
export function say(r, id, k, now) {
  const p = find(r, id), at = r.g ? r.g.ids.indexOf(id) : -1; if (!p || at < 0 || !Number.isInteger(k) || k < 0 || k >= PHRASES || now - (p.said || 0) < 1500) return null;
  p.said = now; const n = r.g.ids.length; return to => { const me = r.g.ids.indexOf(to); return me < 0 ? null : { t: 'say', seat: (at - me + n) % n, k }; };
}
export function sitIn(r, id) { const p = find(r, id); if (p) { p.away = false; p.missed = 0; } }

// What one player may know, turned so that they are always seat 0.
export function view(r, id, now) {
  const me = find(r, id), g = r.g, at = g ? g.ids.indexOf(id) : -1;
  const out = { t: 'state', code: r.code, host: r.host === id, bots: r.bots, level: r.level, on: r.on, away: !!me?.away, left: r.due ? Math.max(0, r.due - now) : 0, total: TIMES.turn, players: r.players.filter(p => !p.left).map(p => ({ name: p.name, me: p.id === id, here: p.here, bot: !!p.bot, away: !!p.away, host: p.id === r.host, net: (g && g.phase !== 'done' && g.ids.includes(p.id) ? g.seats[g.ids.indexOf(p.id)].start : p.stack) - p.buys * CHIPS })), g: null };
  if (at < 0) return out;
  const n = g.seats.length, to = i => (i - at + n) % n, turned = a => a.map((_, i) => a[(i + at) % n]), done = g.phase === 'done', res = g.result;
  const open = i => i === at || (done ? res.shown.includes(i) : P.isRunout(g) && !g.seats[i].folded);
  const { ids, deck, seats, log, ...rest } = g;
  out.g = { ...rest, button: to(g.button), turn: g.turn < 0 ? -1 : to(g.turn), lastAgg: g.lastAgg < 0 ? -1 : to(g.lastAgg),
    seats: turned(seats.map((s, i) => ({ ...s, name: i === at ? 'You' : s.name, cards: s.cards.map(c => open(i) ? c : null) }))),
    log: log.map(e => ({ ...e, ...(e.seat === undefined ? {} : { seat: to(e.seat) }), ...(e.seats ? { seats: e.seats.map(to) } : {}) })),
    result: res && { ...res, won: turned(res.won), net: turned(res.net), shown: res.shown.map(to), pots: res.pots.map(p => ({ ...p, winners: p.winners.map(to) })), scores: Object.fromEntries(Object.entries(res.scores).filter(([i]) => res.shown.includes(+i)).map(([i, x]) => [to(+i), x])) } };
  return out;
}
