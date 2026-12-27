/* Online tables: one Durable Object per table, talking to the players over WebSockets. */
import { DurableObject } from 'cloudflare:workers';
import * as R from './room.js';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no letters or numbers that look alike
const newCode = () => [...crypto.getRandomValues(new Uint32Array(5))].map(x => LETTERS[x % LETTERS.length]).join('');
const allowed = (req, env) => (env.ALLOW || '').split(' ').includes(req.headers.get('Origin') || '');

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get('Origin') || '';
    if (url.pathname === '/') return new Response('Poker Night tables are running.');
    if (!allowed(req, env)) return new Response('Not allowed', { status: 403 });
    const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
    if (url.pathname === '/new' && req.method === 'POST') {
      for (let k = 0; k < 5; k++) { const code = newCode(); if (await env.TABLE.get(env.TABLE.idFromName(code)).open(code)) return Response.json({ code }, { headers: cors }); }
      return new Response('Busy', { status: 503, headers: cors });
    }
    const m = /^\/t\/([A-Z2-9]{5})$/.exec(url.pathname);
    if (m && req.headers.get('Upgrade') === 'websocket') return env.TABLE.get(env.TABLE.idFromName(m[1])).fetch(req);
    return new Response('Not found', { status: 404, headers: cors });
  }
};

export class Table extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.r = await ctx.storage.get('room') || null; });
  }
  async open(code) { if (this.r) return false; this.r = R.newRoom(code); await this.save(); return true; }
  async save() {
    await this.ctx.storage.put('room', this.r);
    await this.ctx.storage.setAlarm(this.r.due || Date.now() + R.TIMES.forget); // an unused table is forgotten after a day
  }
  tell() { const now = Date.now(); for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a?.id && !a.old) try { ws.send(JSON.stringify(R.view(this.r, a.id, now))); } catch { /* closing */ } } }
  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    if (!this.r) { server.send('{"t":"none"}'); server.close(4004, 'No such table'); }
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, text) {
    if (!this.r || typeof text !== 'string' || text.length > 500) return;
    let m; try { m = JSON.parse(text); } catch { return; }
    const now = Date.now(), a = ws.deserializeAttachment() || {};
    if (m.t === 'join') {
      if (typeof m.id !== 'string' || !/^[\w-]{16,64}$/.test(m.id) || a.id) return;
      const no = R.join(this.r, m.id, m.name); if (no) { ws.send('{"t":"full"}'); return ws.close(4003, 'Full'); }
      for (const o of this.ctx.getWebSockets()) { const b = o.deserializeAttachment(); if (o !== ws && b?.id === m.id && !b.old) { o.serializeAttachment({ ...b, old: true }); o.close(4001, 'Opened elsewhere'); } }
      ws.serializeAttachment({ id: m.id }); R.back(this.r, m.id, now);
    } else if (!a.id || a.old) return;
    else if (m.t === 'act') { if (!R.act(this.r, a.id, m.a, m.seen, now)) return ws.send(JSON.stringify(R.view(this.r, a.id, now))); }
    else if (m.t === 'start') { if (this.r.host !== a.id || !R.start(this.r, now)) return; }
    else if (m.t === 'in') R.sitIn(this.r, a.id);
    else if (m.t === 'leave') { R.gone(this.r, a.id, now, true); ws.serializeAttachment({ ...a, old: true }); ws.close(1000, 'Bye'); }
    else return;
    await this.save(); this.tell();
  }
  async webSocketClose(ws) { await this.drop(ws); }
  async webSocketError(ws) { await this.drop(ws); }
  async drop(ws) {
    const a = ws.deserializeAttachment(); if (!this.r || !a?.id || a.old) return;
    ws.serializeAttachment({ ...a, old: true }); R.gone(this.r, a.id, Date.now(), false); await this.save(); this.tell();
  }
  async alarm() {
    if (!this.r) return;
    if (!this.r.due) { if (this.ctx.getWebSockets().length) return this.save(); this.r = null; return this.ctx.storage.deleteAll(); }
    if (R.tick(this.r, Date.now())) this.tell();
    await this.save();
  }
}
