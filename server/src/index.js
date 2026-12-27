/* Online tables, one Durable Object each, talking to the players over WebSockets. And online saves, one object per player. */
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
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, PUT, DELETE', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' } });
    if (url.pathname === '/save') return save(req, env, url, cors);
    if (url.pathname === '/new' && req.method === 'POST') {
      for (let k = 0; k < 5; k++) { const code = newCode(); if (await env.TABLE.get(env.TABLE.idFromName(code)).open(code)) return Response.json({ code }, { headers: cors }); }
      return new Response('Busy', { status: 503, headers: cors });
    }
    const m = /^\/t\/([A-Z2-9]{5})$/.exec(url.pathname);
    if (m && req.headers.get('Upgrade') === 'websocket') return env.TABLE.get(env.TABLE.idFromName(m[1])).fetch(req);
    return new Response('Not found', { status: 404, headers: cors });
  }
};

// A save belongs to whoever knows its code. The code travels in a header, never in the address, and only its hash is used here.
async function save(req, env, url, cors) {
  const say = (status, body) => body === undefined ? new Response(null, { status, headers: cors }) : Response.json(body, { status, headers: { ...cors, 'Cache-Control': 'no-store' } });
  const code = /^Bearer ([A-Z2-9]{16})$/.exec(req.headers.get('Authorization') || '')?.[1]; if (!code) return say(400);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('poker-night ' + code)))].map(x => x.toString(16).padStart(2, '0')).join(''), box = env.SAVE.get(env.SAVE.idFromName(hash));
  if (req.method === 'GET') { const s = await box.read(); return !s ? say(404) : s.rev === Number(url.searchParams.get('rev')) ? say(204) : say(200, s); }
  if (req.method === 'DELETE') { await box.wipe(); return say(204); }
  if (req.method !== 'PUT' || Number(req.headers.get('Content-Length')) > 1e6) return say(400);
  const text = await req.text(); if (text.length > 1e6) return say(413);
  let m; try { m = JSON.parse(text); } catch { return say(400); }
  if (!m || !Number.isInteger(m.base) || !/^[\w-]{8,64}$/.test(m.dev) || m.data?.v !== 1 || !m.data.stats || !m.data.opts) return say(400);
  const r = await box.write(m.base, m.dev, m.data); return say(r.ok ? 200 : 409, r.ok ? { rev: r.rev } : r.now);
}
export class Save extends DurableObject {
  async read() { return await this.ctx.storage.get('save') || null; }
  async write(base, dev, data) { // refused when another device has saved since this one last looked
    const now = await this.read(); if (now && now.rev !== base && now.dev !== dev) return { ok: false, now };
    const rev = Math.max(now ? now.rev : 0, base) + 1; await this.ctx.storage.put('save', { rev, dev, at: Date.now(), data }); return { ok: true, rev };
  }
  async wipe() { await this.ctx.storage.deleteAll(); }
}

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
    else if (m.t === 'say') { const to = R.say(this.r, a.id, m.k, now); if (to) for (const o of this.ctx.getWebSockets()) { const b = o.deserializeAttachment(), x = b?.id && !b.old && to(b.id); if (x) try { o.send(JSON.stringify(x)); } catch { /* closing */ } } return; }
    else if (m.t === 'bots') { if (!R.setBots(this.r, a.id, m.n, m.level)) return; }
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
