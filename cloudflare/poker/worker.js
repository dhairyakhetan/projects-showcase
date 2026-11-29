// Poker tables. One Durable Object per table code holds the game and every
// player's socket; the engine decides, the clients only ask. Deployed with
// `npx wrangler deploy` from this folder (see CLAUDE.md).
import { DurableObject } from "cloudflare:workers";
import * as E from "./engine.js";

const ORIGINS = ["https://dhairyakhetan.vercel.app"];
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const MAX_SOCKETS = 24;
const OFFLINE_TURN_MS = 8000;
const IDLE_GC_MS = 30 * 60 * 1000;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname !== "/ws") return new Response("poker table server\n", { headers: { "content-type": "text/plain" } });
    const origin = req.headers.get("Origin") || "";
    if (!ORIGINS.includes(origin) && !LOCAL.test(origin)) return new Response("forbidden", { status: 403 });
    if (req.headers.get("Upgrade") !== "websocket") return new Response("expected a websocket", { status: 426 });
    const room = (url.searchParams.get("room") || "").toUpperCase();
    if (!/^[A-Z]{4}$/.test(room)) return new Response("bad table code", { status: 400 });
    return env.TABLE.get(env.TABLE.idFromName(room)).fetch(req);
  },
};

const clean = (s) => String(s ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 14);

export class Table extends DurableObject {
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
  seatOf(token) { return token && this.t ? this.t.seats.findIndex((s) => s && !s.gone && s.token === token) : -1; }
  online() { return this.open().map((w) => this.seatOf(w.deserializeAttachment()?.token)).filter((i) => i >= 0); }
  send(ws, o) { try { ws.send(JSON.stringify(o)); } catch { /* socket already gone */ } }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 1500) return;
    const att = ws.deserializeAttachment() || {}, now = Date.now();
    // 30 messages per 3 seconds is far more than a person can click
    if (now - att.at > 3000) { att.at = now; att.n = 0; }
    if (++att.n > 30) { ws.serializeAttachment(att); return; }
    ws.serializeAttachment(att);
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== "string") return;
    if (m.t === "ping") return this.send(ws, { t: "pong" });

    if (m.t === "hello") return this.hello(ws, att, m);
    if (!att.token || !this.t) return;
    const t = this.t, seat = this.seatOf(att.token), isHost = seat >= 0 && seat === t.host;
    t.evs = [];
    let changed = true;
    switch (m.t) {
      case "sit": {
        if (seat >= 0) { changed = false; break; }
        const r = this.request(att.token, m.name, m.avatar);
        if (r.taken) this.send(ws, { t: "nametaken", name: r.taken });
        if (r.full) this.send(ws, { t: "error", msg: "The table is full" });
        changed = r.changed;
        break;
      }
      case "cancel": {
        const before = (t.requests || []).length;
        t.requests = (t.requests || []).filter((r) => r.token !== att.token);
        changed = t.requests.length !== before;
        break;
      }
      case "admit": {
        const r = isHost && (t.requests || []).find((x) => x.rid === m.rid);
        if (!r) { changed = false; break; }
        t.requests = t.requests.filter((x) => x !== r);
        if (E.nameTaken(t, r.name)) { this.sendTo(r.token, { t: "nametaken", name: r.name }); break; }
        if (E.addPlayer(t, { id: r.token.slice(0, 6), token: r.token, name: r.name, avatar: r.avatar, chips: m.chips }) < 0) this.send(ws, { t: "error", msg: "The table is full" });
        break;
      }
      case "deny": {
        const r = isHost && (t.requests || []).find((x) => x.rid === m.rid);
        if (!r) { changed = false; break; }
        t.requests = t.requests.filter((x) => x !== r);
        this.sendTo(r.token, { t: "denied", by: t.seats[seat]?.name || "The owner" });
        break;
      }
      case "chips": changed = isHost && E.setChips(t, Number(m.seat), m.chips); break;
      case "act": {
        if (seat < 0) { changed = false; break; }
        const r = E.act(t, seat, String(m.a), m.amt);
        if (!r.ok) { this.send(ws, { t: "error", msg: r.error }); changed = false; }
        break;
      }
      case "leave": if (seat >= 0) E.removePlayer(t, seat); else changed = false; break;
      case "rebuy": changed = seat >= 0 && E.rebuy(t, seat); break;
      case "sitout": {
        const s = t.seats[seat];
        if (!s) { changed = false; break; }
        if (m.v) s.out = true; else if (s.chips > 0) { s.out = false; s.missed = 0; } else changed = false;
        break;
      }
      case "settings": changed = isHost && E.setCfg(t, m); break;
      case "force": changed = isHost && E.setForce(t, m.want); break;
      case "avatar": {
        const av = E.cleanAvatar(m.v);
        if (av !== null && t.seats[seat] && !t.seats[seat].bot) t.seats[seat].avatar = av; else changed = false;
        break;
      }
      case "rename": {
        const s = t.seats[seat], n = clean(m.name);
        if (!s || !n || n === s.name) { changed = false; break; }
        if (E.nameTaken(t, n, seat)) { this.send(ws, { t: "nametaken", name: n }); changed = false; break; }
        s.name = n;
        break;
      }
      case "owner": {
        const k = Number(m.seat);
        if (isHost && t.seats[k] && !t.seats[k].bot && !t.seats[k].gone && k !== seat) t.host = k; else changed = false;
        break;
      }
      case "close": {
        if (!isHost) { changed = false; break; }
        for (const w of this.open()) { this.send(w, { t: "closed" }); w.close(1000, "closed"); }
        await this.ctx.storage.deleteAll(); await this.ctx.storage.deleteAlarm(); this.t = null;
        return;
      }
      case "start": if (isHost && !t.started && E.canStartHand(t)) t.started = true; else changed = false; break;
      case "bot": {
        if (!isHost) { changed = false; break; }
        const names = ["Ada", "Blaise", "Cleo", "Dara", "Egon", "Faye", "Gus", "Hana"];
        const taken = new Set(t.seats.filter(Boolean).map((s) => s.name));
        const name = names.find((n) => !taken.has("Bot " + n)) || "Bot";
        if (E.addPlayer(t, { id: "bot", name: "Bot " + name, bot: true, seat: Number.isInteger(m.seat) ? m.seat : undefined }) < 0) { this.send(ws, { t: "error", msg: "The table is full" }); changed = false; }
        break;
      }
      case "kick": {
        const k = Number(m.seat);
        if (!isHost || !t.seats[k] || k === seat) { changed = false; break; }
        const gone = t.seats[k].token;
        E.removePlayer(t, k);
        for (const w of this.open()) if (w.deserializeAttachment()?.token === gone && gone) this.send(w, { t: "kicked" });
        break;
      }
      default: changed = false;
    }
    if (changed) await this.commit();
  }

  sendTo(token, o) { for (const w of this.open()) if (w.deserializeAttachment()?.token === token) this.send(w, o); }

  /**
   * Someone wants a seat. The owner lets them in (choosing their starting cash) or not;
   * with no owner to ask, they sit straight down.
   */
  request(token, name, avatar) {
    const t = this.t, nm = clean(name) || "Player", key = (n) => String(n).trim().toLowerCase().replace(/\s+/g, " ");
    t.requests ||= [];
    if (E.nameTaken(t, nm) || t.requests.some((r) => r.token !== token && key(r.name) === key(nm))) return { taken: nm, changed: false };
    if (!t.seats.some((s) => !s || s.gone)) return { full: true, changed: false };
    if (t.host < 0) return { changed: E.addPlayer(t, { id: token.slice(0, 6), token, name: nm, avatar }) >= 0 };
    t.requests = t.requests.filter((r) => r.token !== token).slice(-7);
    const rid = [...crypto.getRandomValues(new Uint8Array(5))].map((b) => b.toString(16).padStart(2, "0")).join("");
    t.requests.push({ rid, token, name: nm, avatar: E.cleanAvatar(avatar), at: Date.now() });
    (t.evs ||= []).push({ k: "request" });
    return { changed: true };
  }

  async hello(ws, att, m) {
    const token = String(m.token || "");
    if (!/^[\w-]{16,64}$/.test(token)) return this.send(ws, { t: "error", fatal: true, msg: "Bad session" });
    att.token = token; ws.serializeAttachment(att);
    if (!this.t) {
      if (!m.create) return this.send(ws, { t: "error", fatal: true, msg: `There's no table called ${att.room}` });
      this.t = E.newTable(att.room, typeof m.stake === "number" ? m.stake : String(m.stake || "low"));
    } else if (m.create && this.seatOf(token) < 0) return this.send(ws, { t: "error", fatal: true, msg: "That code is taken, try again" });
    this.t.evs = [];
    let taken = null;
    if (this.seatOf(token) < 0 && m.join !== false) {
      // whoever creates the table sits down at once; everyone after that asks the owner
      const r = m.create ? { changed: E.addPlayer(this.t, { id: token.slice(0, 6), token, name: clean(m.name) || "Player", avatar: m.avatar }) >= 0 } : this.request(token, m.name, m.avatar);
      taken = r.taken || null;
      if (r.full) this.send(ws, { t: "info", msg: "The table is full, you're watching" });
    }
    await this.commit();
    // sent after the state so the client already has its table open to ask on
    if (taken) this.send(ws, { t: "nametaken", name: taken });
  }

  async webSocketClose(ws) {
    try { ws.close(); } catch { /* already closed */ }
    // a request goes away with the last tab that made it
    if (this.t?.requests?.length) {
      const live = new Set(this.open().map((w) => w.deserializeAttachment()?.token));
      this.t.requests = this.t.requests.filter((r) => live.has(r.token));
    }
    await this.refresh();
  }
  async webSocketError(ws) { await this.refresh(); }
  async refresh() { if (this.t) { this.t.evs = []; await this.commit(); } }

  async commit() {
    const t = this.t;
    t.v++;
    // nobody left to ask: let anyone waiting straight in
    if (t.host < 0 && t.requests?.length) for (const r of t.requests.splice(0)) if (!E.nameTaken(t, r.name)) E.addPlayer(t, { id: r.token.slice(0, 6), token: r.token, name: r.name, avatar: r.avatar });
    this.schedule();
    await this.ctx.storage.put("t", t);
    if (t.next) await this.ctx.storage.setAlarm(t.next.at); else await this.ctx.storage.deleteAlarm();
    this.broadcast();
    t.evs = [];
  }

  broadcast() {
    const t = this.t, online = this.online(), now = Date.now();
    for (const ws of this.open()) {
      const att = ws.deserializeAttachment();
      if (!att?.token) continue;
      const seat = this.seatOf(att.token), reqs = t.requests || [];
      const extra = { pending: reqs.some((r) => r.token === att.token), requests: seat >= 0 && seat === t.host ? reqs.map(({ rid, name, avatar }) => ({ rid, name, avatar })) : [] };
      this.send(ws, { t: "state", ...E.view(t, seat, online), ...extra, evs: t.evs || [], timer: t.next?.kind === "turn" ? { seat: t.next.cur, ms: Math.max(0, t.next.at - now), total: t.cfg.turnSecs * 1000 } : null, dealIn: t.next?.kind === "deal" ? Math.max(0, t.next.at - now) : 0 });
    }
  }

  /** Decides what happens next and when; one alarm drives bots, turn timers and the next deal. */
  schedule() {
    const t = this.t, h = t.hand, now = Date.now(), online = this.online();
    let next = null;
    if (h && h.phase !== "done") {
      const cur = h.cur, seat = t.seats[cur], key = `${h.n}|${h.phase}|${cur}|${E.pot(t)}`;
      const [lo, span] = { fast: [250, 450], normal: [700, 1100], slow: [1600, 1600] }[t.cfg.botSpeed] || [700, 1100];
      if (seat?.bot) next = { kind: "bot", key, cur, at: now + lo + Math.random() * span };
      else {
        const same = t.next?.key === key;
        next = { kind: "turn", key, cur, at: same ? t.next.at : now + t.cfg.turnSecs * 1000 };
        if (!online.includes(cur)) next.at = Math.min(next.at, now + OFFLINE_TURN_MS);
      }
    } else if (t.started && E.hasActiveHuman(t, online) && E.canStartHand(t)) {
      const key = `deal|${t.handNo}`;
      next = { kind: "deal", key, at: t.next?.key === key ? t.next.at : now + (!h ? 2000 : h.result?.folded ? 4000 : 7000) };
    } else if (!online.length || t.started) next = { kind: "gc", key: "gc", at: t.next?.key === "gc" ? t.next.at : now + IDLE_GC_MS };
    t.next = next;
    // bots never play on alone: with no active human the table waits, and says so
    t.paused = !!(t.started && (!h || h.phase === "done") && !E.hasActiveHuman(t, online));
  }

  async alarm() {
    const t = this.t;
    if (!t?.next) return;
    const n = t.next;
    if (Date.now() < n.at - 25) { await this.ctx.storage.setAlarm(n.at); return; }
    t.evs = [];
    if (n.kind === "gc") {
      if (this.open().length === 0) { await this.ctx.storage.deleteAll(); this.t = null; return; }
      t.next = null;                     // someone is still here: start the idle clock again
      return this.commit();
    }
    if (n.kind === "bot") {
      const d = E.botDecide(t, n.cur);
      if (d) E.act(t, n.cur, d.action, d.amount);
    } else if (n.kind === "turn") E.timeoutAct(t, n.cur);
    else if (n.kind === "deal") { E.cleanup(t); E.startHand(t); }
    await this.commit();
  }
}
