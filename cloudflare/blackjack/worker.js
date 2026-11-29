// Online blackjack tables. One Durable Object per table code holds the game and
// both players' sockets; online.js decides, the clients only ask. Deployed with
// `npx wrangler deploy` from this folder (see CLAUDE.md).
import { DurableObject } from "cloudflare:workers";
import * as G from "./online.js";

const ORIGINS = ["https://dhairyakhetan.vercel.app"];
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const MAX_SOCKETS = 8;                                             // two people, a few tabs and spectators' mistakes

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname !== "/ws") return new Response("blackjack table server\n", { headers: { "content-type": "text/plain" } });
    const origin = req.headers.get("Origin") || "";
    if (!ORIGINS.includes(origin) && !LOCAL.test(origin)) return new Response("forbidden", { status: 403 });
    if (req.headers.get("Upgrade") !== "websocket") return new Response("expected a websocket", { status: 426 });
    const room = (url.searchParams.get("room") || "").toUpperCase();
    if (!/^[A-Z]{4}$/.test(room)) return new Response("bad table code", { status: 400 });
    return env.GAME.get(env.GAME.idFromName(room)).fetch(req);
  },
};

const clean = (s) => String(s ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 14);

export class Game extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.t = null;
    ctx.blockConcurrencyWhile(async () => { this.t = (await ctx.storage.get("t")) ?? null; });
  }

  async fetch(req) {
    const room = new URL(req.url).searchParams.get("room").toUpperCase();
    const pair = new WebSocketPair(), [client, server] = Object.values(pair);
    if (this.open().length >= MAX_SOCKETS) return new Response("table is full", { status: 503 });
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ room, token: null, n: 0, at: 0 });
    return new Response(null, { status: 101, webSocket: client });
  }

  open() { return this.ctx.getWebSockets().filter((w) => w.readyState === 1); }
  send(ws, o) { try { ws.send(JSON.stringify(o)); } catch { /* socket already gone */ } }
  /** Which seats have a live socket right now. */
  online() {
    const out = {};
    for (const w of this.open()) { const r = this.t && G.roleOf(this.t, w.deserializeAttachment()?.token); if (r) out[r] = true; }
    return out;
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 2500) return;
    const att = ws.deserializeAttachment() || {}, now = Date.now();
    if (now - att.at > 3000) { att.at = now; att.n = 0; }                 // 30 messages per 3 seconds is far more than a person can click
    if (++att.n > 30) { ws.serializeAttachment(att); return; }
    ws.serializeAttachment(att);
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== "string") return;
    if (m.t === "ping") return this.send(ws, { t: "pong" });
    if (m.t === "hello") return this.hello(ws, att, m);
    if (!att.token || !this.t) return;

    const t = this.t, role = G.roleOf(t, att.token);
    if (!role) return this.send(ws, { t: "error", msg: "You aren't seated at this table" });
    let err = null, changed = true;
    switch (m.t) {
      case "bet": err = G.placeBet(t, role, m.amt); break;
      case "unbet": err = G.unbet(t, role); break;
      case "deal": err = G.deal(t, role); break;
      case "go": err = G.dealerGo(t, role); break;
      case "ans": err = G.answer(t, role, m.v); break;
      case "rebuy": err = G.rebuy(t, role); break;
      case "rename": { const n = clean(m.name); if (n) t[role].name = n; else changed = false; break; }
      case "leave": G.leave(t, role); for (const w of this.open()) if (w.deserializeAttachment()?.token === att.token) { this.send(w, { t: "left" }); w.close(1000, "left"); } break;
      default: changed = false;
    }
    if (err) { this.send(ws, { t: "error", msg: err }); changed = false; }
    if (changed) await this.commit();
  }

  async hello(ws, att, m) {
    const token = String(m.token || "");
    if (!/^[\w-]{16,64}$/.test(token)) return this.send(ws, { t: "error", fatal: true, msg: "Bad session" });
    att.token = token; ws.serializeAttachment(att);
    if (!this.t) {
      if (!m.create) return this.send(ws, { t: "error", fatal: true, msg: `There's no table called ${att.room}` });
      this.t = G.newTable(att.room, typeof m.stake === "number" ? m.stake : String(m.stake || "low"), m.rules);
    } else if (m.create && !G.roleOf(this.t, token)) return this.send(ws, { t: "error", fatal: true, msg: "That code is taken, try again" });
    const r = G.sit(this.t, String(m.role || ""), token, clean(m.name) || (m.role === "dealer" ? "Dealer" : "Player"), Number.isInteger(m.avatar) ? m.avatar : undefined);
    if (r.err === "taken") {
      this.send(ws, { t: "taken", role: m.role, free: r.free });
      return;
    }
    if (r.err) return this.send(ws, { t: "error", fatal: true, msg: r.err });
    await this.commit();
  }

  async webSocketClose(ws) { try { ws.close(); } catch { /* already closed */ } await this.refresh(); }
  async webSocketError() { await this.refresh(); }
  async refresh() { if (this.t) await this.commit(); }

  async commit() {
    const t = this.t, now = Date.now();
    t.v++;
    const n = G.schedule(t, now);
    await this.ctx.storage.put("t", t);
    await this.ctx.storage.setAlarm(n.at);
    this.broadcast(now);
  }

  broadcast(now) {
    const t = this.t, online = this.online();
    for (const ws of this.open()) {
      const role = G.roleOf(t, ws.deserializeAttachment()?.token);
      if (role) this.send(ws, { t: "state", ...G.view(t, role, online, now) });
    }
  }

  async alarm() {
    const t = this.t;
    if (!t) return;
    const r = G.fire(t, Date.now());
    if (r === "gc") {
      if (this.open().length === 0) { await this.ctx.storage.deleteAll(); this.t = null; return; }
      t.next = null;                                              // someone is still here: start the idle clock again
    } else if (r === false) { await this.ctx.storage.setAlarm(t.next.at); return; }
    await this.commit();
  }
}
