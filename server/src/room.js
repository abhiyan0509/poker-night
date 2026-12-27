/* One table: who sits there, the hand being played, and what each player may see. No network code. */
import './engine.js';
const P = globalThis.Poker;
export const TIMES = { turn: 40000, gone: 12000, street: 1000, runout: 1600, next: 7000, forget: 24 * 3600e3 };
const CHIPS = 2000, MAX = 6;
export const cleanName = x => String(x ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12) || 'Player';

export const newRoom = code => ({ code, players: [], g: null, on: false, due: 0, host: null, last: null, hands: 0 });
const find = (r, id) => r.players.find(p => p.id === id);
const ready = r => r.players.filter(p => p.here && !p.left && !p.away);

export function join(r, id, name) {
  let p = find(r, id);
  if (!p) {
    if (r.players.filter(x => !x.left).length >= MAX) return 'full';
    name = cleanName(name); for (let k = 2; r.players.some(x => x.name.toLowerCase() === name.toLowerCase()); k++) name = `${cleanName(name).slice(0, 10).replace(/ \d$/, '')} ${k}`;
    p = { id, name, stack: CHIPS, buys: 1, missed: 0 }; r.players.push(p);
  }
  p.here = true; p.left = false; p.away = false; p.missed = 0;
  if (!r.host || !find(r, r.host)?.here) r.host = id;
  return null;
}
export function gone(r, id, now, left) {
  const p = find(r, id); if (!p) return;
  p.here = false; if (left) p.left = true;
  if (r.host === id) r.host = (r.players.find(x => x.here) || {}).id || r.host;
  const g = r.g; if (g && g.phase === 'bet' && g.ids[g.turn] === id) r.due = Math.min(r.due, now + (left ? 0 : TIMES.gone));
  if (!g || g.phase === 'done') tidy(r);
}
export function back(r, id, now) { const g = r.g; if (g && g.phase === 'bet' && g.ids[g.turn] === id) r.due = now + TIMES.turn; }
const tidy = r => { r.players = r.players.filter(p => !p.left); };

export function start(r, now) {
  if (r.on || ready(r).length < 2) return false;
  r.on = true; deal(r, now); return true;
}
function deal(r, now) {
  tidy(r); const who = ready(r);
  if (who.length < 2) { r.on = false; r.g = null; r.due = 0; return; }
  who.forEach(p => { if (p.stack <= 0) { p.stack = CHIPS; p.buys++; } });
  const g = P.newTable(who.map(p => p.name), { buyIn: CHIPS }), at = who.findIndex(p => p.id === r.last);
  if (at >= 0) g.button = at; // the engine moves it one seat on
  g.handNo = r.hands++; g.ids = who.map(p => p.id); g.seats.forEach((s, i) => { s.stack = who[i].stack; });
  P.startHand(g); r.last = g.ids[g.button]; r.g = g; wait(r, now);
}
function wait(r, now) { // when does something happen by itself?
  const g = r.g;
  if (g.phase === 'bet') { const p = find(r, g.ids[g.turn]); r.due = now + (!p || p.left ? 600 : p.here ? TIMES.turn : TIMES.gone); }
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
    const p = find(r, g.ids[g.turn]); if (p && ++p.missed >= 2) p.away = true; // sits out from the next hand until they come back
    P.act(g, { type: P.legal(g).canCheck ? 'call' : 'fold' }); wait(r, now);
  } else if (g.phase === 'next') { P.step(g); wait(r, now); }
  else deal(r, now);
  return true;
}
export function sitIn(r, id) { const p = find(r, id); if (p) { p.away = false; p.missed = 0; } }

// What one player may know, turned so that they are always seat 0.
export function view(r, id, now) {
  const me = find(r, id), g = r.g, at = g ? g.ids.indexOf(id) : -1;
  const out = { t: 'state', code: r.code, host: r.host === id, on: r.on, away: !!me?.away, left: r.due ? Math.max(0, r.due - now) : 0, total: TIMES.turn, players: r.players.filter(p => !p.left).map(p => ({ name: p.name, me: p.id === id, here: p.here, away: !!p.away, host: p.id === r.host, net: (g && g.phase !== 'done' && g.ids.includes(p.id) ? g.seats[g.ids.indexOf(p.id)].start : p.stack) - p.buys * CHIPS })), g: null };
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
