// The poker table. The server owns the game; this draws what it sends and
// turns clicks into requests. Seats are drawn relative to you, so you always
// sit at the bottom.
import { roundRect, panel, button, ease } from "/blackjack/js/core.js";
import { identity, saveIdentity } from "./net.js";
import { shareLink } from "/blackjack/js/share.js";
import { drawAvatar, parse, faceOf } from "./avatar.js";
import { TablePanel } from "./panel.js";
import { isPhone, isUpright, ui, designUi, phoneBox } from "./ui.js";
import { askMoney } from "/blackjack/js/money.js";

const PLATE_W = 206, PLATE_H = 62;   // a seat's plate in its own units; phones scale the whole seat down
// plate centres by seat relative to you: bottom, lower-left, upper-left, top, upper-right, lower-right
const DESKTOP = {
  center: [800, 400], dealY: 360, pot: [800, 322], chipD: 46, betDx: 64, minPx: 0,
  pos: [[800, 722], [250, 520], [330, 215], [800, 150], [1270, 215], [1350, 520]],
  bet: [[800, 522], [440, 505], [490, 318], [800, 238], [1110, 318], [1160, 505]],
  board: { y: 405, dx: 110, scale: 0.78 },
  opp: { dx: 24, dy: 56, sc: 0.62 }, me: { dx: 62, dy: 108, sc: 0.92 },
  result: [800, 500], resultPill: 17, betPill: 14, potPill: 17, lineStep: 34,
  you: [640, 622, 15],
};
const DENOMS = [10000000, 5000000, 1000000, 500000, 100000, 50000, 10000, 5000, 1000, 500, 100, 25, 5, 1];

const fmt = (n) => "$" + Math.round(n).toLocaleString("en-US");
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const now = () => performance.now();
const shade = (hex, k) => {   // lighten (k > 0) or darken (k < 0) a #rrggbb colour
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

export class TableScene {
  constructor(app, { net, state }) {
    this.app = app; this.name = "table"; this.alive = true; this.net = net;
    this.s = null; this.prev = null; this.recv = 0;
    this.dealAt = {}; this.flipAt = {}; this.boardAt = []; this.fx = []; this.animUntil = 0; this.kept = false;
    this.raise = { to: 0, key: "" };
    this.status = "open"; this.copied = 0; this.winAt = 0; this.myTurnSince = 0;
    this.pendingState = state; this.panel = null; this.sizing = false; this.L = null;
  }

  start() {
    const net = this.net;
    document.body.classList.add("in-game");
    net.on.state = (s) => this.apply(s);
    net.on.status = (st) => { this.status = st; this.app.invalidate(); };
    net.on.error = (msg, fatal) => { this.app.toast(msg, "bad", 3); if (fatal) this.leave(true); };
    net.on.info = (msg) => this.app.toast(msg, "info", 3);
    net.on.nametaken = (n) => this.chooseName(n);
    if (net.nameTaken) { const n = net.nameTaken; net.nameTaken = null; setTimeout(() => this.chooseName(n), 0); }
    net.on.closed = () => { this.app.toast("The owner closed the table", "info", 3.5); this.leave(true); };
    net.on.denied = (by) => { this.app.toast(`${by} didn't let you in this time`, "bad", 3.5); this.leave(true); };
    net.on.kicked = () => { this.app.toast("You were removed from the table", "bad", 3.5); this.leave(true); };
    net.on.down = async () => { await this.app.openModal({ title: "Connection lost", body: "The table can't be reached any more. Your seat is held for a while if you come back to the same link.", buttons: [{ label: "Back to the lobby", value: 1, style: "gold" }], default: 1 }); this.leave(true); };
    this.apply(this.pendingState);
  }
  onDestroy() { this.alive = false; if (this.kept) this.app.keepAlive--; this.net.close(); document.body.classList.remove("in-game"); }

  leave(now_ = false) {
    if (now_) return this.app.leaveTable();
    const s = this.s, me = s?.you >= 0 ? s.seats[s.you] : null;
    const live = me && s.hand && s.hand.phase !== "done" && me.inHand && !me.folded;
    const go = () => { this.net.send({ t: "leave" }); this.app.leaveTable(); };
    if (!live) return go();
    this.app.openModal({ title: "Leave the table?", body: "You'll fold this hand and give up your seat.", buttons: [{ label: "Stay", value: 0 }, { label: "Leave", value: 1, style: "red" }], cancel: 0, default: 0 }).then((v) => { if (v) go(); });
  }

  async rename() {
    const id = identity();
    const n = await this.app.ask({ label: "Your name at the table", value: id.name });
    if (!n) return;
    this.wantName = n.replace(/[<>]/g, "").slice(0, 14);   // saved once the table accepts it
    this.net.send({ t: "rename", name: this.wantName });
    void id;
  }
  /** Someone at the table already has this name: ask for another until it's free, or leave. */
  async chooseName(taken) {
    if (this.naming) return;
    this.naming = true;
    try {
      const id = identity(), seated = this.s.you >= 0;
      const n = await this.app.ask({ label: `Someone at this table is already called "${taken}". Pick another name:`, value: "" });
      if (!this.alive) return;
      if (!n) { if (!seated) this.leave(true); return; }
      this.wantName = n.replace(/[<>]/g, "").slice(0, 14);
      this.net.send(seated ? { t: "rename", name: this.wantName } : { t: "sit", name: this.wantName, avatar: id.avatar });
    } finally { this.naming = false; }
  }
  /** Win / Lose this round: the same one again turns it off, the other one cancels both. */
  force(want) {
    const cur = this.s.force?.want;
    this.net.send({ t: "force", want });
    this.sound("click", 0.6);
    this.app.toast(cur ? (cur === want ? "Turned off" : "Cancelled: this round plays out fairly") : want === "win" ? "You'll win this round" : "You'll lose this round", "info", 1.8);
  }
  /** What the owner's Settings say about it. */
  forceNote() {
    const f = this.s.force;
    if (!f) return "Even mid-hand. Pressing the other one cancels both.";
    return `${f.want === "win" ? "Win" : "Lose"} is on ${f.now ? "for this hand" : "for the next hand (too late for this one)"}`;
  }
  async editChips(i) {
    const p = this.s.seats[i];
    if (!p) return;
    const n = await askMoney(this.app, { label: `How much cash should ${p.name} have?`, value: p.chips, min: 0, max: 10000000 });
    if (n === null || !this.alive) return;
    this.net.send({ t: "chips", seat: i, chips: n });
    if (this.s.hand && this.s.hand.phase !== "done" && p.inHand && !p.folded) this.app.toast(`${p.name} gets ${fmt(n)} when this hand ends`, "info", 2.5);
  }
  reqCash(r) { return (this.cash ||= {})[r.rid] ?? this.s.cfg.stack; }
  async typeCash(r) {
    const n = await askMoney(this.app, { label: `Starting cash for ${r.name}`, value: this.reqCash(r), min: 1, max: 10000000 });
    if (n !== null) { (this.cash ||= {})[r.rid] = n; this.app.invalidate(); }
  }
  /** Owner's settings: the minimum bet or the starting cash, typed. */
  async typeCfg(key) {
    const c = this.s.cfg, bb = key === "bb";
    const n = await askMoney(this.app, bb
      ? { label: "Minimum bet. The two players before the dealer put in half of it, then all of it, to start each hand.", value: c.bb, min: 2, max: 1000000 }
      : { label: "Starting cash for new players (you can still change it when you let someone in).", value: c.stack, min: 100, max: 10000000 });
    if (n !== null && this.alive) this.net.send({ t: "settings", [key]: n });
  }

  async closeTable() {
    const v = await this.app.openModal({ title: "Close this table?", body: "Everyone is sent back to the lobby and the table is deleted.", buttons: [{ label: "Keep it", value: 0 }, { label: "Close it", value: 1, style: "red" }], cancel: 0, default: 0 });
    if (v) this.net.send({ t: "close" });
  }
  async makeOwner(seat, name) {
    const v = await this.app.openModal({ title: "Hand over the table?", body: `${name} becomes the owner and can change settings and remove players. You can't undo this.`, buttons: [{ label: "Cancel", value: 0 }, { label: "Make owner", value: 1, style: "gold" }], cancel: 0, default: 0 });
    if (v) this.net.send({ t: "owner", seat });
  }

  // ------------------------------------------------------------ state in
  rel(seat) { const y = this.s.you; return y >= 0 ? (seat - y + 6) % 6 : seat; }
  pos(seat) { return (this.L ||= this.layout()).pos[this.rel(seat)]; }
  betSpot(seat) { return (this.L ||= this.layout()).bet[this.rel(seat)]; }
  sound(n, v = 1, gap = 0) { this.app.sound.play(n, v, gap); }
  bump(ms) { this.animUntil = Math.max(this.animUntil, now() + ms); this.app.invalidate(); }

  apply(s) {
    const prev = this.s, t = now(), a = this.app;
    this.prev = prev; this.s = s; this.recv = t;
    this.L ||= this.layout();
    if (this.wantName && s.you >= 0 && s.seats[s.you]?.name === this.wantName) { const id = identity(); id.name = this.wantName; saveIdentity(id); this.wantName = null; }
    const h = s.hand, ph = prev?.hand;
    const sameHand = h && ph && ph.n === h.n;
    if (h && !sameHand) {
      // a new hand: the cards come off the deck seat by seat, starting left of the button
      this.dealAt = {}; this.flipAt = {}; this.boardAt = []; this.fx = [];
      const order = [];
      for (let k = 1; k <= 6; k++) { const i = (s.button + k) % 6; if (s.seats[i]?.inHand) order.push(i); }
      order.forEach((i, k) => { this.dealAt[i] = { base: t + 250, k, n: order.length }; });
      this.bump(250 + order.length * 220 + 900);
    }
    const pb = sameHand ? ph.board.length : 0;
    for (let i = pb; i < (h?.board.length || 0); i++) { this.boardAt[i] = t + 350 + (i - pb) * 140; this.bump(900); }
    if (h && sameHand) {
      s.seats.forEach((p, i) => {
        const before = prev.seats[i];
        if (p?.cards && before?.cards && p.cards.every(Boolean) && before.cards.some((c) => !c) && i !== s.you) { this.flipAt[i] = t + 200; this.bump(900); }
      });
    }
    const myTurn = !!(h?.opts && h.cur === s.you);
    if (!myTurn) this.sizing = false;
    if (myTurn && !(ph?.opts && ph.cur === prev.you && sameHand && ph.phase === h.phase && ph.bet === h.bet)) { this.sound("notify", 0.7); this.myTurnSince = t; }
    for (const e of s.evs || []) this.event(e, prev, s);
    if (h?.opts) {
      const o = h.opts, key = `${h.n}|${h.phase}|${h.bet}|${o.minTo}|${o.maxTo}`;
      if (this.raise.key !== key) this.raise = { key, to: o.minTo };
    }
    a.invalidate();
  }

  event(e, prev, s) {
    const t = now();
    if (e.k === "sit") this.sound("chair", 0.8);
    else if (e.k === "request") { if (s.you >= 0 && s.you === s.host) { this.sound("notify", 0.9); this.app.toast("Someone wants to join", "gold", 2); } }
    else if (e.k === "deal") { this.sound("shuffle", 0.7); for (let k = 0; k < 6; k++) setTimeout(() => this.alive && this.sound("card_deal", 0.6, 0.05), 280 + k * 150); }
    else if (e.k === "act") {
      if (e.a === "fold") this.sound("card_place", 0.7);
      else if (e.a === "check") this.sound("click", 0.7);
      else { this.sound("chip", 0.9); this.chipFx(this.pos(e.seat), this.betSpot(e.seat), 2); }
    } else if (e.k === "street") {
      let any = false;
      prev?.seats.forEach((p, i) => { if (p?.bet > 0) { any = true; this.chipFx(this.betSpot(i), this.L.pot, 3, 0); } });
      if (any) this.sound("chips_stack", 0.8);
      for (let k = 0; k < (e.phase === "flop" ? 3 : 1); k++) setTimeout(() => this.alive && this.sound("card_flip", 0.7), 450 + k * 140);
    } else if (e.k === "win") {
      this.winAt = t; this.bump(3500);
      const winners = Object.keys(e.won).map(Number);
      // chips left on the table (the last street's bets) join the pot first, then the pot goes to the winners
      prev?.seats.forEach((p, i) => { if (p?.bet > 0) this.chipFx(this.betSpot(i), this.L.pot, 2, 0); });
      for (const w of winners) this.chipFx(this.L.pot, this.pos(w), 5, 450);
      this.sound(winners.includes(s.you) ? "win" : "chips_payout", 0.9);
      if (winners.includes(s.you)) setTimeout(() => this.alive && this.sound("chips_payout", 0.8), 500);
    }
  }

  chipFx(from, to, n, delay = 0) {
    const t = now();
    for (let k = 0; k < n; k++) this.fx.push({ t0: t + delay + k * 60, dur: 420, from, to, denom: [500, 2500, 10000][k % 3] * 1 });
    this.bump(delay + n * 60 + 500);
  }

  update() {
    const a = this.app, t = now();
    this.fx = this.fx.filter((f) => t < f.t0 + f.dur);
    const need = t < this.animUntil || this.fx.length > 0 || !!this.s?.timer || this.status !== "open" || t - this.copied < 1500;
    if (need !== this.kept) { a.keepAlive += need ? 1 : -1; this.kept = need; }
  }

  // ------------------------------------------------------------ input
  me() { const s = this.s; return s.you >= 0 ? s.seats[s.you] : null; }
  act(a, amt) { this.net.send({ t: "act", a, amt }); }
  setRaise(to) {
    const o = this.s.hand?.opts; if (!o) return;
    const step = this.s.cfg.sb;
    let v = Math.round(to / step) * step;
    if (to >= o.maxTo - step / 2) v = o.maxTo;
    this.raise.to = clamp(v, o.minTo, o.maxTo);
    this.app.invalidate();
  }
  presetTo(frac) {
    const h = this.s.hand, o = h.opts, potNow = h.pot;
    return h.bet + frac * (potNow + o.toCall);
  }
  invite() {
    shareLink(this.app, { url: `${location.origin}/poker?table=${this.s.code}`, code: this.s.code, game: "Poker" });
    this.copied = now();
  }

  onKey(k) {
    const s = this.s, o = s.hand?.opts, key = k.toLowerCase();
    if (key === "escape") { if (this.panel) this.closePanel(); else if (this.sizing) this.sizing = false; else this.leave(); return true; }
    if (this.panel) return false;
    if (!o || s.hand.cur !== s.you) return false;
    if (key === "f") { this.act("fold"); return true; }
    if (key === "c" || key === " " || key === "enter" && !o.canRaise) { this.act("call"); return true; }
    if (key === "r" || key === "enter") { if (o.canRaise) this.act(this.raise.to >= o.maxTo ? "allin" : "raise", this.raise.to); return true; }
    if (key === "a" && o.canRaise) { this.act("allin"); return true; }
    if (key === "arrowup" || key === "arrowright") { this.setRaise(this.raise.to + s.cfg.bb); return true; }
    if (key === "arrowdown" || key === "arrowleft") { this.setRaise(this.raise.to - s.cfg.bb); return true; }
    return false;
  }

  // ------------------------------------------------------------ layout
  /** Where everything goes. Desktop uses the fixed 1600x900 table; a phone lays the same table out in real pixels. */
  layout() {
    const a = this.app, [vx0, vy0, vx1] = a.view, { W, H } = phoneBox(a), f = (vx1 - vx0) / W;
    if (!isPhone(a)) return { phone: false, f, z: 1, ...DESKTOP };
    if (isUpright(a)) return this.layoutUpright(W, H, f, vx0, vy0);
    const P = (x, y) => [vx0 + x * f, vy0 + y * f], TOP = 44, BAR = 62, top = TOP, bot = H - BAR, rh = bot - top;
    const plateW = Math.min(158, W * 0.22), z = (plateW * f) / PLATE_W, local = plateW / PLATE_W;   // css px per local unit
    const sx = Math.max(plateW / 2 + 30, W * 0.13), tx = Math.max(plateW / 2 + 30, W * 0.2);
    const cx = W / 2, by = top + rh * 0.47, cardW = Math.min(42, W * 0.055), dx = cardW * 1.12;
    // a short window (an iPhone in Safari, bars showing): your cards go beside your plate, not up into the board
    const short = H < 380, meY = short ? bot - 46 : bot - 28;
    const pos = [[cx, meY], [sx, top + rh * 0.68], [tx, top + rh * 0.26], [cx, top + 50], [W - tx, top + rh * 0.26], [W - sx, top + rh * 0.68]].map(([x, y]) => P(x, y));
    const bet = [[cx + 84, short ? meY - 34 : bot - 62], [sx + 78, top + rh * 0.62], [tx + 76, top + rh * 0.36], [cx + 100, top + 64], [W - tx - 76, top + rh * 0.36], [W - sx - 78, top + rh * 0.62]].map(([x, y]) => P(x, y));
    const oppPx = Math.min(34, W * 0.045), mePx = Math.min(56, W * 0.075), card = 129 * local;
    return {
      phone: true, f, z, minPx: 11, W, H, TOP, BAR, plateW, center: P(cx, by), dealY: vy0 + by * f, pot: P(cx, by - 40), chipD: 22 * f, betDx: 38 * f,
      pos, bet, board: { y: vy0 + by * f, dx: dx * f, scale: (cardW * f) / 129 },
      opp: { dx: (oppPx * 0.34) / local, dy: (24 + oppPx * 0.667 - 8) / local, sc: oppPx / card }, me: short
        ? { dx: (mePx * 0.52) / local, dy: 2 / local, cx: -(plateW / 2 + 24 + mePx * 1.02) / local, sc: mePx / card }
        : { dx: (mePx * 0.52) / local, dy: (24 + mePx * 0.667 - 7) / local, sc: mePx / card },
      result: P(cx, by - 40), resultPill: 13 * f, betPill: 11 * f, potPill: 12.5 * f, lineStep: 0,
      you: short ? [vx0 + (cx - plateW / 2 - 30 - mePx * 2.04) * f, vy0 + meY * f, 12 * f] : [vx0 + (cx - mePx * 0.52 - mePx * 0.55) * f, vy0 + (bot - 28 - 50) * f, 12 * f],
    };
  }

  /**
   * A phone held upright: a tall table. Seats run down both sides (two left, two right), one at
   * the top and you at the bottom with your cards above your plate; the board sits in the middle
   * and the buttons under your thumb. Everything is in real CSS px, like the sideways phone layout.
   */
  layoutUpright(W, H, f, vx0, vy0) {
    const P = (x, y) => [vx0 + x * f, vy0 + y * f], TOP = 52, BAR = 72, top = TOP, bot = H - BAR, tag = 26;
    // on a short upright screen everything shrinks together (down to 72%) until the rows have room between them
    const need = (k) => 6 + 2 * (34 * 1.333 * 0.7 + PLATE_H * 0.767 * k) + 3 * tag + 24 + 52 * 1.333 * k + 70 * 1.333 * k + 4 * 10 + 30;
    let sk = 1;
    while (sk > 0.72 && need(sk) > bot - top) sk -= 0.02;
    const plateW = Math.min(158, W * 0.38) * sk, z = (plateW * f) / PLATE_W, local = plateW / PLATE_W, plateH = PLATE_H * local;
    const xl = 28 + plateW / 2, xr = W - 8 - plateW / 2, cx = W / 2;
    const oppPx = Math.min(34, W * 0.085) * sk, oppH = oppPx * 1.333, mePx = Math.min(70, W * 0.17) * sk, meH = mePx * 1.333, card = 129 * local;
    const cardW = Math.min(52, (W - 40) / 5.6) * sk, cardH = cardW * 1.333, dx = cardW * 1.1;
    // stacked from the top and the bottom; the rows in between share what is left evenly
    const topY = top + 6 + oppH * 0.7 + plateH / 2;
    const meY = bot - plateH / 2 - 8, meCardsTop = meY - plateH / 2 - meH + 16;
    const y0 = topY + plateH / 2 + tag, y1 = meCardsTop - 20;
    const row = oppH * 0.7 + plateH + tag, boardH = 24 + cardH;
    const gap = Math.max(2, (y1 - y0 - 2 * row - boardH) / 4);
    const upY = y0 + gap + oppH * 0.7 + plateH / 2;
    const by = upY + plateH / 2 + tag + gap + 24 + cardH / 2;
    const loY = by + cardH / 2 + gap + oppH * 0.7 + plateH / 2;
    const pos = [[cx, meY], [xl, loY], [xl, upY], [cx, topY], [xr, upY], [xr, loY]].map(([x, y]) => P(x, y));
    // side seats: the action tag under the outer half of the plate, the bet under the inner half
    const bY = (y) => y + plateH / 2 + 13;
    const bet = [[cx + mePx * 1.1 + 22, meY - plateH / 2 - meH / 2 + 8], [xl + plateW * 0.2, bY(loY)], [xl + plateW * 0.2, bY(upY)],
      [cx + plateW / 2 + 22, topY], [xr - plateW * 0.2, bY(upY)], [xr - plateW * 0.2, bY(loY)]].map(([x, y]) => P(x, y));
    return {
      phone: true, upright: true, f, z, minPx: 11, W, H, TOP, BAR, plateW, felt: { x0: 14, x1: W - 14, y0: top + 4, y1: bot - 2 },
      center: P(cx, by), dealY: vy0 + by * f, pot: P(cx, by - cardH / 2 - 14), chipD: 20 * f, betDx: 28 * f,
      pos, bet, board: { y: vy0 + by * f, dx: dx * f, scale: (cardW * f) / 129 },
      tagDx: [0, -0.24, -0.24, 0, 0.24, 0.24].map((k) => k * PLATE_W),
      opp: { dx: (oppPx * 0.36) / local, dy: (plateH / 2 + oppH * 0.5 - oppH * 0.3) / local, cx: -PLATE_W * 0.18, sc: oppPx / card },
      me: { dx: (mePx * 0.54) / local, dy: (plateH / 2 + meH / 2 - 16) / local, sc: mePx / card },
      result: P(cx, by - cardH / 2 - 14), resultPill: 12.5 * f, betPill: 11 * f, potPill: 12 * f, lineStep: 0,
      you: [vx0 + cx * f, vy0 + (meCardsTop - 10) * f, 12 * f], youAlign: "center",
    };
  }

  /** The upright table: a tall felt with a padded rail, in the colour picked in Display. */
  drawFeltUpright(ctx, L) {
    const a = this.app, [vx0, vy0, vx1, vy1] = a.view, f = L.f, F = L.felt;
    const col = { green: "#1d7a46", blue: "#1d5c98", red: "#8e1f2b", purple: "#5c3288", black: "#3a3e44" }[a.store.settings.felt] || "#1d7a46";
    ctx.fillStyle = "#0b0d0c"; ctx.fillRect(vx0 - 10, vy0 - 10, vx1 - vx0 + 20, vy1 - vy0 + 20);
    const x0 = vx0 + F.x0 * f, x1 = vx0 + F.x1 * f, y0 = vy0 + F.y0 * f, y1 = vy0 + F.y1 * f, r = (x1 - x0) / 2;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = 24 * f;
    roundRect(ctx, x0, y0, x1 - x0, y1 - y0, r); ctx.fillStyle = "#2a1c12"; ctx.fill();
    ctx.restore();
    const rail = ctx.createLinearGradient(x0, 0, x1, 0);
    rail.addColorStop(0, "#3b2718"); rail.addColorStop(0.5, "#5a3d26"); rail.addColorStop(1, "#3b2718");
    roundRect(ctx, x0, y0, x1 - x0, y1 - y0, r); ctx.fillStyle = rail; ctx.fill();
    const m = 12 * f, g = ctx.createRadialGradient((x0 + x1) / 2, (y0 + y1) / 2, 0, (x0 + x1) / 2, (y0 + y1) / 2, (y1 - y0) * 0.6);
    g.addColorStop(0, shade(col, 0.12)); g.addColorStop(1, shade(col, -0.3));
    roundRect(ctx, x0 + m, y0 + m, x1 - x0 - 2 * m, y1 - y0 - 2 * m, r - m); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = "rgba(233,196,106,0.35)"; ctx.lineWidth = 1.2 * f; ctx.setLineDash([5 * f, 5 * f]);
    roundRect(ctx, x0 + m * 1.7, y0 + m * 1.7, x1 - x0 - 3.4 * m, y1 - y0 - 3.4 * m, r - m * 1.7); ctx.stroke(); ctx.setLineDash([]);
  }

  // ------------------------------------------------------------ drawing
  draw(ctx) {
    const a = this.app, s = this.s, t = now(), k = a.touch ? 1.3 : 1, [vx0, vy0, vx1, vy1] = a.view;
    const L = (this.L = this.layout());
    if (L.upright) this.drawFeltUpright(ctx, L); else a.assets.felt(ctx, a, a.store.settings.felt, []);
    if (L.upright) this.drawTopUpright(L); else if (L.phone) this.drawTopPhone(L); else this.drawTop(ctx, k, vx0, vx1);
    const h = s.hand;
    if (!s.started) { if (L.phone) this.drawWaitingPhone(ctx, L); else this.drawWaiting(ctx, k); }
    else this.drawBoard(ctx, t);
    for (let i = 0; i < 6; i++) this.drawSeat(ctx, i, t, k);
    for (let i = 0; i < 6; i++) this.drawBet(ctx, i);
    this.drawFx(ctx, t);
    if (h?.phase === "done" && h.result) this.drawResult(ctx, t);
    if (!L.phone) this.drawLog(ctx, vx0, vy1, k);
    if (L.phone) this.drawBarPhone(ctx, L); else this.drawBar(ctx, k, vx0, vx1, vy1);
    if (!this.panel && s.you >= 0 && s.you === s.host && s.requests?.length) this.drawRequest(L.phone ? ui(a) : designUi(a), L.phone);
    if (s.pending) this.drawWaitingForOwner(L.phone ? ui(a) : designUi(a), L.phone);
    this.drawPanels(ctx);
    if (this.status !== "open") {
      const txt = this.status === "down" ? "Connection lost" : "Reconnecting ...";
      const x = (vx0 + vx1) / 2, y = vy0 + (L.phone ? 70 : 96 - vy0) * (L.phone ? L.f : 1), w = (L.phone ? 190 * L.f : 260), hh = L.phone ? 32 * L.f : 40;
      panel(ctx, x - w / 2, y - hh / 2, w, hh, { r: hh / 2, fill: "rgba(80,20,16,0.95)", border: "#f06e64" });
      a.text(txt, x, y + 1, { size: L.phone ? 13 * L.f : 16, weight: "bold", color: "#ffd0c8", shadow: null });
    }
  }

  /** The owner's card when someone asks to join: who they are, and the cash they'll start with. */
  drawRequest(u, phone) {
    const s = this.s, r = s.requests[0], cash = this.reqCash(r), ctx = this.app.ctx;
    const tall = phone && u.W < 430;   // upright: Let in / Not now get their own row
    const cw = phone ? Math.min(430, u.W - 24) : 560, ch = phone ? (tall ? 218 : 164) : 236, cx = phone ? u.W / 2 : 800, top = phone ? (tall ? 60 : 48) : 100, left = cx - cw / 2;
    u.panel(left, top, cw, ch, { r: 16, fill: "rgba(12,14,18,0.97)", border: "#e9c46a", shadow: true });
    u.hit({ id: "req-body", x: cx, y: top + ch / 2, w: cw, h: ch, press: () => {}, fn: () => {} });
    const av = phone ? 54 : 80, ax = left + (phone ? 40 : 60), ay = top + (phone ? 38 : 58);
    u.avatar(parse(faceOf(r)), ax, ay, av, "#e9c46a");
    const tx = ax + av / 2 + (phone ? 14 : 22);
    u.text(r.name, tx, ay - (phone ? 10 : 14), { size: phone ? 18 : 26, weight: "bold", family: "display", color: "#f6e3a8", align: "left", shadow: null, maxW: left + cw - tx - 12 });
    u.text("wants to join your table", tx, ay + (phone ? 12 : 16), { size: phone ? 12.5 : 15, color: "#d6ccb2", align: "left", shadow: null });
    // starting cash, which the owner picks
    const sy = top + (phone ? 122 : 178), bh = phone ? 40 : 46;
    u.text("STARTING CASH  ·  TAP TO CHANGE", left + 16, sy - (phone ? 30 : 38), { size: phone ? 10.5 : 12, weight: "bold", family: "num", color: "#c9a85a", align: "left", shadow: null });
    const cashW = tall ? cw - 32 : phone ? cw - 32 - 2 * (phone ? 92 : 120) - 16 : 230;
    u.button({ id: "rq-cash", x: left + 16 + cashW / 2, y: sy, w: cashW, h: bh, label: `${fmt(cash)}  ✎`, style: "ghost", size: phone ? 15 : 18, fn: () => this.typeCash(r) });
    const bw = tall ? (cw - 40) / 2 : phone ? 92 : 120, by = tall ? sy + 54 : sy;
    u.button({ id: "rq-yes", x: left + cw - 16 - bw / 2, y: by, w: bw, h: bh, label: "Let in", style: "green", size: phone ? 14 : 16, fn: () => { this.net.send({ t: "admit", rid: r.rid, chips: cash }); this.sound("pop", 0.6); } });
    u.button({ id: "rq-no", x: left + cw - 16 - bw * 1.5 - 8, y: by, w: bw, h: bh, label: "Not now", style: "dark", size: phone ? 13 : 15, fn: () => this.net.send({ t: "deny", rid: r.rid }) });
    if (s.requests.length > 1) u.text(`+${s.requests.length - 1} more waiting`, left + cw - 16, top + (phone ? 18 : 24), { size: phone ? 11 : 13, color: "#a99f88", shadow: null, align: "right" });
    void ctx;
  }

  /** What someone sees while the owner decides whether to let them in. */
  drawWaitingForOwner(u, phone) {
    const a = this.app, s = this.s, owner = s.seats[s.host], [vx0, vy0, vx1, vy1] = a.view;
    a.ctx.fillStyle = "rgba(0,0,0,0.6)"; a.ctx.fillRect(vx0 - 10, vy0 - 10, vx1 - vx0 + 20, vy1 - vy0 + 20);
    a.hit({ id: "wait-bg", x: 800, y: 450, w: 8000, h: 6000, press: () => {}, fn: () => {} });
    const cw = phone ? Math.min(400, u.W - 24) : 560, ch = phone ? 220 : 320, cx = phone ? u.W / 2 : 800, top = phone ? (u.H - ch) / 2 : 290 - ch / 2 + 120;
    u.panel(cx - cw / 2, top, cw, ch, { r: 18, fill: "rgba(12,14,18,0.97)", border: "rgba(233,196,106,0.7)", shadow: true });
    const av = phone ? 70 : 110, t = performance.now() / 1000;
    if (owner) u.avatar(parse(faceOf(owner)), cx, top + (phone ? 50 : 80), av, "#e9c46a");
    const name = owner?.name || "the owner";
    u.text(`Asking ${name} to let you in${".".repeat(1 + (Math.floor(t * 2) % 3))}`, cx, top + (phone ? 108 : 166), { size: phone ? 16 : 22, weight: "bold", color: "#f6e3a8", shadow: null, maxW: cw - 30 });
    u.text(owner && !owner.connected ? `${name} is offline right now. You'll get in once they're back.` : "They choose how much cash you start with.", cx, top + (phone ? 134 : 202), { size: phone ? 12 : 15, color: "#bfb494", shadow: null, maxW: cw - 30 });
    u.button({ id: "wait-cancel", x: cx, y: top + ch - (phone ? 36 : 52), w: phone ? 140 : 180, h: phone ? 42 : 48, label: "Cancel", style: "dark", size: phone ? 14 : 16, fn: () => { this.net.send({ t: "cancel" }); this.leave(true); } });
    this.bump(600);
  }

  drawTop(ctx, k, vx0) {
    const a = this.app, s = this.s, x = vx0 + 16;
    button(a, { id: "leave", x: x + 62 * k, y: 40 * k, w: 124 * k, h: 40 * k, label: "Leave", icon: "back", style: "ghost", size: 15 * k, iconSize: 17 * k, fn: () => this.leave() });
    const label = `TABLE ${s.code}`, sub = `min bet ${fmt(s.cfg.bb)}`;
    const w = a.measure(label, { size: 16 * k, weight: "bold", family: "num" }) + a.measure(sub, { size: 13 * k }) + 56;
    const px = x + 124 * k + 14 + w / 2;
    panel(ctx, px - w / 2, 40 * k - 20 * k, w, 40 * k, { r: 20 * k, fill: "rgba(10,12,14,0.82)", border: "rgba(233,196,106,0.5)", bw: 1.2 });
    const lw = a.measure(label, { size: 16 * k, weight: "bold", family: "num" });
    a.text(label, px - w / 2 + 20, 40 * k, { size: 16 * k, weight: "bold", family: "num", color: "#f6e3a8", align: "left", shadow: null });
    a.text(sub, px - w / 2 + 20 + lw + 14, 40 * k + 1, { size: 13 * k, color: "#bfb494", align: "left", shadow: null });
    const [, , vx1] = a.view;
    button(a, { id: "invite", x: vx1 - 16 - 86 * k, y: 40 * k, w: 172 * k, h: 40 * k, label: "Invite", icon: "plus", style: "ghost", size: 15 * k, iconSize: 17 * k, fn: () => this.invite() });
    button(a, { id: "settings", x: vx1 - 16 - 172 * k - 12 - 80 * k, y: 40 * k, w: 160 * k, h: 40 * k, label: "Settings", icon: "gear", style: "ghost", size: 15 * k, iconSize: 17 * k, fn: () => this.openPanel() });
    button(a, { id: "rules", x: vx1 - 16 - 172 * k - 12 - 160 * k - 12 - 22 * k, y: 40 * k, w: 44 * k, h: 40 * k, icon: "info", style: "ghost", iconSize: 18 * k, fn: () => this.openPanel("rules") });
  }

  openPanel(tab = "table") { this.panel = new TablePanel(this, tab); this.panel.t0 = performance.now(); this.panelOut = null; this.app.invalidate(); }
  closePanel() { if (this.panel) this.panelOut = { p: this.panel, t0: performance.now() }; this.panel = null; this.app.invalidate(); }
  /** The settings panel grows in and fades; a closed one sinks away for a moment and takes no taps. */
  drawPanels(ctx) {
    const a = this.app, now = performance.now();
    const show = (p, e, ghost) => {
      const [vx0, vy0, vx1, vy1] = a.view, cx = (vx0 + vx1) / 2, cy = (vy0 + vy1) / 2, g = 0.96 + 0.04 * e;
      ctx.save(); ctx.globalAlpha = e;
      ctx.translate(cx, cy + (1 - e) * 16); ctx.scale(g, g); ctx.translate(-cx, -cy);
      if (ghost) a._ghost = true;
      try { p.draw(ctx); } catch (err) { console.error(err); } finally { a._ghost = false; ctx.restore(); }
      if (e < 1) a.invalidate();
    };
    if (this.panelOut) {
      const t = (now - this.panelOut.t0) / 170;
      if (t >= 1) this.panelOut = null; else show(this.panelOut.p, 1 - t * t, true);
    }
    if (this.panel) { const t = Math.min(1, (now - (this.panel.t0 ?? 0)) / 210); show(this.panel, 1 - (1 - t) ** 3, false); }
  }

  drawTopPhone(L) {
    const a = this.app, u = ui(a), s = this.s, ctx = a.ctx, mono = a.store.settings.muted;
    u.button({ id: "leave", x: 48, y: 24, w: 84, h: 38, label: "Leave", icon: "back", style: "ghost", size: 13.5, iconSize: 15, fn: () => this.leave() });
    const label = `${s.code}  ·  min bet ${fmt(s.cfg.bb)}`, w = u.measure(label, { size: 13, weight: "bold", family: "num" }) + 26;
    u.panel(98, 10, w, 28, { r: 14, fill: "rgba(10,12,14,0.82)", border: "rgba(233,196,106,0.5)", bw: 1.1 });
    u.text(label, 98 + w / 2, 25, { size: 13, weight: "bold", family: "num", color: "#f6e3a8", shadow: null });
    const icons = [["fs", "fullscreen", () => a.toggleFullscreen()], ["snd", mono ? "mute" : "sound", () => a.toggleMute()], ["rules", "info", () => this.openPanel("rules")], ["settings", "gear", () => this.openPanel()], ["invite", "plus", () => this.invite()]];
    icons.forEach(([id, icon, fn], i) => u.button({ id, x: u.W - 28 - (icons.length - 1 - i) * 48, y: 24, w: 42, h: 38, icon, style: "ghost", iconSize: 18, fn }));
    void ctx; void L;
  }

  drawTopUpright() {
    const a = this.app, u = ui(a), s = this.s, mono = a.store.settings.muted;
    u.button({ id: "leave", x: 32, y: 27, w: 44, h: 40, icon: "back", style: "ghost", iconSize: 17, fn: () => this.leave() });
    const w = Math.max(u.measure(s.code, { size: 15, weight: "bold", family: "num" }), u.measure(`min bet ${fmt(s.cfg.bb)}`, { size: 10.5, weight: "bold" })) + 26;
    u.panel(62, 8, w, 38, { r: 12, fill: "rgba(10,12,14,0.86)", border: "rgba(233,196,106,0.5)", bw: 1.1 });
    u.text(s.code, 62 + w / 2, 21, { size: 15, weight: "bold", family: "num", color: "#f6e3a8", shadow: null });
    u.text(`min bet ${fmt(s.cfg.bb)}`, 62 + w / 2, 36, { size: 10.5, weight: "bold", color: "#bfb494", shadow: null });
    const icons = [["snd", mono ? "mute" : "sound", () => a.toggleMute()], ["rules", "info", () => this.openPanel("rules")], ["settings", "gear", () => this.openPanel()], ["invite", "plus", () => this.invite()]];
    if (document.fullscreenEnabled && u.W - 62 - w - 8 > 5 * 46) icons.unshift(["fs", "fullscreen", () => a.toggleFullscreen()]);
    icons.forEach(([id, icon, fn], i) => u.button({ id, x: u.W - 30 - (icons.length - 1 - i) * 46, y: 27, w: 42, h: 40, icon, style: "ghost", iconSize: 18, fn }));
  }

  drawWaiting(ctx, k) {
    const a = this.app, s = this.s, me = s.you, isHost = me >= 0 && me === s.host, seated = s.seats.filter(Boolean).length;
    const w = 600, h = 262, x = 800 - w / 2, y = 400 - h / 2;
    panel(ctx, x, y, w, h, { r: 22, fill: "rgba(8,12,10,0.88)", border: "rgba(233,196,106,0.65)", shadow: true });
    a.text("WAITING FOR PLAYERS", 800, y + 34, { size: 14, weight: "bold", family: "num", color: "#c9a85a", shadow: null });
    a.text(s.code.split("").join(" "), 800, y + 92, { size: 62, weight: "bold", family: "num", color: "#f6ecd2", shadow: "rgba(0,0,0,0.8)" });
    a.text(`${seated} of 6 seats taken · share the code or the invite link`, 800, y + 138, { size: 14, color: "#bfb494", shadow: null });
    const by = y + h - 52, bk = Math.min(k, 1.15);
    button(a, { id: "w-invite", x: isHost ? 800 - 200 : 800, y: by, w: 170 * bk, h: 46 * bk, label: "Copy link", icon: "plus", style: "dark", size: 16 * bk, fn: () => this.invite() });
    if (isHost) {
      button(a, { id: "w-bot", x: 800, y: by, w: 170 * bk, h: 46 * bk, label: "Add a bot", icon: "hint", style: "dark", size: 16 * bk, enabled: seated < 6, fn: () => this.net.send({ t: "bot" }) });
      button(a, { id: "w-start", x: 800 + 200, y: by, w: 170 * bk, h: 46 * bk, label: "Start", icon: "play", style: "gold", size: 18 * bk, enabled: seated >= 2, disabledTip: "You need at least two players", fn: () => this.net.send({ t: "start" }) });
    } else if (me >= 0) a.text(`${s.seats[s.host]?.name || "The host"} starts the game`, 800, y + h - 100, { size: 15, color: "#e9c46a", shadow: null });
  }

  drawWaitingPhone() {
    const a = this.app, u = ui(a), s = this.s, me = s.you, isHost = me >= 0 && me === s.host, seated = s.seats.filter(Boolean).length;
    const w = Math.min(372, u.W - 24), h = 150, x = (u.W - w) / 2, y = 44 + (u.H - 106 - h) / 2;
    u.panel(x, y, w, h, { r: 16, fill: "rgba(8,12,10,0.9)", border: "rgba(233,196,106,0.65)", shadow: true });
    u.text("WAITING FOR PLAYERS", u.W / 2, y + 20, { size: 11, weight: "bold", family: "num", color: "#c9a85a", shadow: null });
    u.text(s.code.split("").join(" "), u.W / 2, y + 58, { size: 38, weight: "bold", family: "num", color: "#f6ecd2", shadow: "rgba(0,0,0,0.8)" });
    u.text(isHost || me < 0 ? `${seated} of 6 seats taken` : `${s.seats[s.host]?.name || "The host"} starts the game`, u.W / 2, y + 88, { size: 12.5, color: "#bfb494", shadow: null });
    const by = y + h - 30, bw = isHost ? (w - 40) / 3 : 150;
    u.button({ id: "w-invite", x: isHost ? x + 12 + bw / 2 : u.W / 2, y: by, w: bw, h: 42, label: "Copy link", style: "dark", size: 13, fn: () => this.invite() });
    if (isHost) {
      u.button({ id: "w-bot", x: x + 12 + bw * 1.5 + 8, y: by, w: bw, h: 42, label: "Add bot", style: "dark", size: 13, enabled: seated < 6, fn: () => this.net.send({ t: "bot" }) });
      u.button({ id: "w-start", x: x + 12 + bw * 2.5 + 16, y: by, w: bw, h: 42, label: "Start", style: "gold", size: 15, enabled: seated >= 2, disabledTip: "You need at least two players", fn: () => this.net.send({ t: "start" }) });
    }
  }

  drawBoard(ctx, t) {
    const a = this.app, s = this.s, h = s.hand, L = this.L, B = L.board, cw = 129 * B.scale, ch = 172 * B.scale;
    for (let i = 0; i < 5; i++) {
      const x = L.center[0] + (i - 2) * B.dx;
      roundRect(ctx, x - cw / 2 + 2, B.y - ch / 2 + 2, cw - 4, ch - 4, 9 * B.scale / 0.78);
      ctx.fillStyle = "rgba(0,0,0,0.16)"; ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.09)"; ctx.lineWidth = 1.5 * (L.phone ? L.f : 1); ctx.stroke();
    }
    h?.board.forEach((c, i) => {
      const at = this.boardAt[i] ?? 0, p = clamp((t - at) / 380, 0, 1);
      if (t < at) return;
      const x = L.center[0] + (i - 2) * B.dx, e = ease.outCubic(p);
      const cx = L.center[0] + (x - L.center[0]) * e, cy = L.dealY + (B.y - L.dealY) * e;
      a.assets.card(ctx, c, cx, cy, { scale: B.scale, flip: clamp((t - at - 200) / 280, 0, 1), back: a.store.settings.card_back, fourColor: a.store.settings.four_color });
    });
    if (h && h.phase !== "done") {
      const collected = h.pot - s.seats.reduce((n, p) => n + (p?.bet || 0), 0);
      if (collected > 0) {
        if (!L.phone) this.drawChips(ctx, collected, L.pot[0] - 70, L.pot[1] + 8, 4);
        this.pill(ctx, `Pot  ${fmt(collected)}`, L.pot[0] + (L.phone ? 0 : 8), L.pot[1], "#f6e3a8", L.potPill);
      }
    }
  }

  pill(ctx, text, x, y, color = "#f6e3a8", size = 15) {
    const a = this.app, pad = size * 1.5, w = a.measure(text, { size, weight: "bold" }) + pad;
    roundRect(ctx, x - w / 2, y - size * 0.95, w, size * 1.9, size * 0.95);
    ctx.fillStyle = "rgba(10,10,12,0.9)"; ctx.fill();
    ctx.strokeStyle = "rgba(233,196,106,0.55)"; ctx.lineWidth = Math.max(1, size * 0.075); ctx.stroke();
    a.text(text, x, y + size * 0.06, { size, weight: "bold", color, shadow: null });
  }

  drawChips(ctx, amount, x, y, maxH = 6, d = this.L.chipD) {
    const a = this.app, out = [];
    let rest = Math.floor(amount);
    for (const v of DENOMS) while (rest >= v && out.length < 40) { out.push(v); rest -= v; }
    const shown = out.slice(0, maxH * 2), u = d / 46;
    shown.forEach((v, i) => { const col = Math.floor(i / maxH), row = i % maxH; a.assets.chip(ctx, v * 100, x + col * (d - 8 * u), y - row * 4.5 * u, d); });
  }

  drawBet(ctx, i) {
    const p = this.s.seats[i], L = this.L;
    if (!p || !(p.bet > 0)) return;
    const [x, y] = this.betSpot(i), r = this.rel(i), left = r >= 4;
    this.drawChips(ctx, p.bet, x, y, L.phone ? 3 : 5);
    this.pill(ctx, fmt(p.bet), x + (left ? -L.betDx : L.betDx), y, "#f6e3a8", L.betPill);
  }

  drawFx(ctx, t) {
    const a = this.app, d = this.L.chipD;
    for (const f of this.fx) {
      if (t < f.t0) continue;
      const p = ease.inOutSine(clamp((t - f.t0) / f.dur, 0, 1));
      const x = f.from[0] + (f.to[0] - f.from[0]) * p, y = f.from[1] + (f.to[1] - f.from[1]) * p - Math.sin(Math.PI * p) * 38 * (d / 46);
      a.assets.chip(ctx, f.denom, x, y, d);
    }
  }

  drawEmptySeat(ctx, i, X, Y) {
    const a = this.app, s = this.s, L = this.L, z = L.z, isHost = s.you >= 0 && s.you === s.host, f = L.f;
    ctx.save(); ctx.translate(X, Y); ctx.scale(z, z);
    roundRect(ctx, -PLATE_W / 2, -PLATE_H / 2, PLATE_W, PLATE_H, 14);
    ctx.fillStyle = "rgba(0,0,0,0.18)"; ctx.fill();
    ctx.setLineDash([7, 6]); ctx.strokeStyle = "rgba(255,255,255,0.16)"; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
    const bw = L.phone ? 118 * f : 150, bh = L.phone ? 40 * f : 40, size = L.phone ? 14 * f : 15;
    if (s.you < 0 && !s.pending) button(a, { id: "sit" + i, x: X, y: Y, w: bw, h: bh, label: "Sit here", style: "gold", size, fn: () => this.net.send({ t: "sit", name: identity().name, avatar: identity().avatar }) });
    else if (isHost) button(a, { id: "bot" + i, x: X, y: Y, w: L.phone ? 96 * f : 130, h: L.phone ? 36 * f : 36, label: "+ Bot", style: "ghost", size: L.phone ? 13 * f : 14, fn: () => this.net.send({ t: "bot", seat: i }) });
    else a.text("Empty seat", X, Y, { size: 14 * z, color: "rgba(255,255,255,0.28)", shadow: null });
  }

  drawSeat(ctx, i, t) {
    const a = this.app, s = this.s, p = s.seats[i], [X, Y] = this.pos(i), r = this.rel(i), h = s.hand, L = this.L, z = L.z;
    if (!p) return this.drawEmptySeat(ctx, i, X, Y);
    const folded = !!p.folded, me = i === s.you, turn = h?.phase !== "done" && h?.cur === i;
    const won = p.won > 0 && h?.phase === "done";
    const fs = (n) => Math.max(n, (L.minPx * L.f) / z);          // never smaller than minPx on screen
    const x = 0, y = 0;
    ctx.save(); ctx.translate(X, Y); ctx.scale(z, z);
    this.drawHole(ctx, i, p, X, Y, t);
    ctx.save();
    if (folded || p.out) ctx.globalAlpha = 0.5;
    const grad = ctx.createLinearGradient(0, y - PLATE_H / 2, 0, y + PLATE_H / 2);
    grad.addColorStop(0, won ? "#6b5014" : "#20242a"); grad.addColorStop(1, won ? "#3c2c08" : "#0d0f13");
    ctx.shadowColor = turn ? "rgba(255,226,120,0.8)" : "rgba(0,0,0,0.5)"; ctx.shadowBlur = (turn ? 26 : 12) * z; ctx.shadowOffsetY = turn ? 0 : 4 * z;
    roundRect(ctx, x - PLATE_W / 2, y - PLATE_H / 2, PLATE_W, PLATE_H, 14);
    ctx.fillStyle = grad; ctx.fill(); ctx.shadowColor = "transparent";
    ctx.strokeStyle = won ? "#ffd25a" : turn ? "#ffe278" : me ? "rgba(233,196,106,0.75)" : "rgba(255,255,255,0.2)"; ctx.lineWidth = won || turn ? 2.6 : 1.6; ctx.stroke();
    ctx.restore();
    const nameCol = me ? "#f6e3a8" : "#f4ecd8", tx = x + 26;
    ctx.save(); if (folded || p.out) ctx.globalAlpha = 0.55;
    drawAvatar(ctx, parse(faceOf(p)), x - PLATE_W / 2 + 2, y, 58, i === s.host ? "#e9c46a" : won ? "#ffd25a" : "rgba(255,255,255,0.35)");
    ctx.restore();
    if (i === s.host) {
      const cx = x - PLATE_W / 2 + 2, cy = y - 38;
      ctx.beginPath(); ctx.moveTo(cx - 10, cy + 7); ctx.lineTo(cx - 12, cy - 5); ctx.lineTo(cx - 5, cy); ctx.lineTo(cx, cy - 8); ctx.lineTo(cx + 5, cy); ctx.lineTo(cx + 12, cy - 5); ctx.lineTo(cx + 10, cy + 7); ctx.closePath();
      ctx.fillStyle = "#f2c94c"; ctx.fill(); ctx.strokeStyle = "#7a520e"; ctx.lineWidth = 1.3; ctx.stroke();
    }
    a.text(p.name + (p.bot ? "  · bot" : ""), tx, y - 12, { size: 16, weight: "bold", color: nameCol, maxW: PLATE_W - 70, shadow: null });
    a.text(p.chips > 0 ? fmt(p.chips) : p.inHand && p.allin ? "ALL IN" : "BUSTED", tx, y + 14, { size: 17, weight: "bold", family: "num", color: p.chips > 0 ? "#f6e3a8" : "#f2a496", shadow: null });
    if (!p.connected) a.text("OFFLINE", x + PLATE_W / 2 - 8, y - PLATE_H / 2 - 9, { size: fs(11), weight: "bold", color: "#f06e64", align: "right", shadow: null });
    if (s.button === i && s.started) {
      const dx = L.upright ? PLATE_W / 2 - 4 : PLATE_W / 2 + 20, dy = L.upright ? -PLATE_H / 2 - 2 : -16;
      ctx.beginPath(); ctx.arc(x + dx, y + dy, 15, 0, 7); ctx.fillStyle = "#f4efe0"; ctx.fill(); ctx.strokeStyle = "#8c7a40"; ctx.lineWidth = 2; ctx.stroke();
      a.text("D", x + dx, y + dy + 1, { size: 16, weight: "bold", color: "#1c1c1c", shadow: null });
    }
    let tag = "", col = "#e9c46a";
    if (won) { tag = `WINS ${fmt(p.won)}`; col = "#ffd25a"; }
    else if (p.out && p.chips > 0) { tag = "SITTING OUT"; col = "#aab4c4"; }
    else if (folded) { tag = "FOLD"; col = "#aab4c4"; }
    else if (h?.phase !== "done" && p.last) { tag = p.last.toUpperCase(); col = p.allin ? "#ff9c8c" : "#e9c46a"; }
    if (L.upright && h?.phase === "done" && p.handName && !p.folded && !won && r !== 0) { tag = p.handName; col = "#c9bda0"; }
    if (tag) this.pill(ctx, tag, x + (L.tagDx?.[r] || 0), y + PLATE_H / 2 + 16, col, fs(12.5));
    if (!L.upright && h?.phase === "done" && p.handName && !p.folded && r !== 0) a.text(p.handName, x, y + PLATE_H / 2 + 40, { size: fs(13), color: won ? "#ffe9a8" : "#c9bda0", maxW: 230 });
    const tm = s.timer;
    if (tm && tm.seat === i) {
      const left = clamp(tm.ms - (t - this.recv), 0, tm.total), fr = left / tm.total;
      roundRect(ctx, x - PLATE_W / 2 + 8, y + PLATE_H / 2 - 7, PLATE_W - 16, 5, 2.5); ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fill();
      roundRect(ctx, x - PLATE_W / 2 + 8, y + PLATE_H / 2 - 7, (PLATE_W - 16) * fr, 5, 2.5); ctx.fillStyle = left < 8000 ? "#f06e64" : "#ffe278"; ctx.fill();
    }
    ctx.restore();
    // your own hand name sits beside your cards
    if (r === 0 && h?.phase === "done" && p.handName && !p.folded) a.text(p.handName, L.you[0], L.you[1], { size: L.you[2], weight: "bold", color: "#ffe9a8", align: L.youAlign || "right", maxW: L.phone ? 130 * L.f : 240, shadow: "rgba(0,0,0,0.85)" });
    // the owner can remove anyone else (phones do it from the Players tab)
    if (!L.phone && s.you >= 0 && s.you === s.host && i !== s.you) {
      button(a, { id: "kick" + i, x: X + PLATE_W / 2 + 20, y: Y + 18, w: 26, h: 26, icon: "close", iconSize: 13, style: "dark", fn: () => this.net.send({ t: "kick", seat: i }) });
    }
  }

  /** Hole cards, in the seat's own scaled units: (X, Y) is where the seat sits on screen. */
  drawHole(ctx, i, p, X, Y, t) {
    const a = this.app, set = a.store.settings, L = this.L, z = L.z;
    if (!p.cards) return;
    const me = i === this.s.you, d = this.dealAt[i], g = me ? L.me : L.opp;
    const ox = (L.center[0] - X) / z, oy = (L.dealY - Y) / z;     // the deal starts at the middle of the table
    p.cards.forEach((c0, j) => {
      // cheats on: the owner's screen gets the others' cards apart from the shown ones; drawn face up but a little see-through
      const peeked = !c0 && !me && p.peek?.[j], c = c0 || peeked || null;
      let px = (g.cx || 0) + (j ? g.dx : -g.dx), py = -g.dy, flip = c ? 1 : 0;
      if (d) {
        const start = d.base + (j * d.n + d.k) * 110, u = (t - start) / 330;
        if (u < 0) return;
        const e = ease.outCubic(clamp(u, 0, 1));
        px = ox + (px - ox) * e; py = oy + (py - oy) * e;
        flip = c ? clamp((t - start - 380) / 280, 0, 1) : 0;
      }
      const fl = this.flipAt[i];
      if (fl !== undefined && !me && !p.peek) flip = t < fl ? 0 : clamp((t - fl) / 350, 0, 1);
      a.assets.card(ctx, c || "BACK", px, py, { scale: g.sc, rot: (j ? 1 : -1) * (me ? 0.06 : 0.1), flip: c ? flip : 0, back: set.card_back, fourColor: set.four_color, alpha: peeked ? 0.8 : 1 });
    });
  }

  drawResult(ctx, t) {
    const a = this.app, s = this.s, L = this.L, winners = s.seats.map((p, i) => (p && p.won > 0 ? { i, p } : null)).filter(Boolean);
    if (!winners.length) return;
    const k = clamp((t - this.winAt) / 300, 0, 1), e = ease.outBack(k), mine = winners.some((w) => w.i === s.you);
    let lines;
    if (L.phone) {
      const names = winners.map((w) => w.p.name).join(" & "), hand = winners[0].p.handName;
      lines = [`${names} ${winners.length > 1 ? "win" : "wins"} ${fmt(winners.reduce((n, w) => n + w.p.won, 0))}${hand ? ` · ${hand}` : ""}`];
    } else lines = winners.slice(0, 2).map(({ p }) => `${p.name} wins ${fmt(p.won)}${p.handName ? ` · ${p.handName}` : ""}`);
    ctx.save(); ctx.translate(L.result[0], L.result[1]); ctx.scale(0.8 + 0.2 * e, 0.8 + 0.2 * e); ctx.globalAlpha = k;
    lines.forEach((l, n) => this.pill(ctx, l, 0, n * (L.lineStep || 0), mine ? "#ffe9a8" : "#f4ecd8", L.resultPill));
    ctx.restore();
    if (s.dealIn && !L.phone) {
      const left = Math.max(0, Math.ceil((s.dealIn - (t - this.recv)) / 1000));
      if (left > 0) a.text(`Next hand in ${left}`, L.pot[0], L.pot[1], { size: 14, color: "#c9bda0", shadow: null });
    }
  }

  drawLog(ctx, vx0, vy1) {
    const a = this.app, lines = this.s.log.slice(-4);
    if (a.touch) return;
    lines.forEach((l, n) => a.text(l, vx0 + 22, vy1 - 160 - (lines.length - 1 - n) * 20, { size: 13, color: `rgba(233,226,205,${0.45 + 0.15 * n})`, align: "left", shadow: "rgba(0,0,0,0.7)", maxW: 420 }));
  }

  // ------------------------------------------------------------ bottom bar
  barMessage() {
    const s = this.s, h = s.hand, me = this.me();
    let msg = "";
    if (s.pending) msg = `Waiting for ${s.seats[s.host]?.name || "the owner"} to let you in`;
    else if (s.you < 0) msg = "You're watching. Take an empty seat to play.";
    else if (!s.started) msg = s.you === s.host ? "Add players or bots, then press Start" : "Waiting for the host to start";
    else if (me?.chips === 0 && !(h && h.phase !== "done" && me.inHand)) msg = "You're out of chips";
    else if (me?.out) msg = s.paused ? "You're sitting out, so the game is paused" : "You're sitting out";
    else if (s.paused) msg = "Game paused, waiting for a player to come back";
    else if (!h || h.phase === "done") {
      const left = s.dealIn ? Math.max(0, Math.ceil((s.dealIn - (now() - this.recv)) / 1000)) : 0;
      msg = h ? (left ? `Next hand in ${left}` : "Next hand coming up ...") : "Dealing soon ...";
    } else if (!me?.inHand) msg = "You'll be dealt in next hand";
    else if (me.folded) msg = "You folded. Sit tight for the next hand";
    else if (me.allin) msg = "You're all in. Good luck!";
    else if (h.cur >= 0) msg = `${s.seats[h.cur]?.name || "Someone"} is thinking ...`;
    return msg;
  }

  drawBar(ctx, k, vx0, vx1, vy1) {
    const a = this.app, s = this.s, h = s.hand, me = this.me(), barH = 104 * k, by = vy1 - barH / 2 - 4;
    const g = ctx.createLinearGradient(0, vy1 - barH, 0, vy1);
    g.addColorStop(0, "rgba(6,8,8,0.55)"); g.addColorStop(1, "rgba(4,5,5,0.92)");
    ctx.fillStyle = g; ctx.fillRect(vx0 - 4, vy1 - barH, vx1 - vx0 + 8, barH + 4);
    ctx.fillStyle = "rgba(233,196,106,0.5)"; ctx.fillRect(vx0 - 4, vy1 - barH, vx1 - vx0 + 8, 1.5);
    const o = h?.opts, myTurn = !!o && h.cur === s.you;
    if (me && h?.you && h.phase !== "done" && !me.folded) a.text(`You have  ${h.you}`, this.L.you[0], this.L.you[1], { size: 15, weight: "bold", color: "#ffe9a8", align: "right", maxW: 240, shadow: "rgba(0,0,0,0.85)" });
    if (myTurn) return this.drawActions(ctx, k, o, by, vy1, vx1);
    a.text(this.barMessage(), 800, by, { size: 17 * Math.min(k, 1.15), color: "#e9dfc2", shadow: "rgba(0,0,0,0.85)" });
    if (me && me.chips === 0 && !(h && h.phase !== "done" && me.inHand)) button(a, { id: "rebuy", x: 800 + 330, y: by, w: 250 * k, h: 50 * k, label: `Rebuy ${fmt(s.cfg.stack)}`, style: "gold", size: 17 * k, fn: () => this.net.send({ t: "rebuy" }) });
    else if (me && me.out) button(a, { id: "back-in", x: 800 + 330, y: by, w: 200 * k, h: 50 * k, label: "I'm back", style: "green", size: 17 * k, fn: () => this.net.send({ t: "sitout", v: false }) });
    else if (me && s.started) button(a, { id: "sitout", x: vx1 - 20 - 80 * k, y: by, w: 160 * k, h: 40 * k, label: "Sit out", style: "ghost", size: 14 * k, fn: () => this.net.send({ t: "sitout", v: true }) });
  }

  drawActions(ctx, k, o, by, vy1, vx1) {
    const a = this.app, me = this.me(), kk = Math.min(k, 1.2);
    const allInCall = o.toCall >= me.chips;
    button(a, { id: "fold", x: 330, y: by, w: 190 * kk, h: 58 * kk, label: "Fold", icon: "stand", style: "red", size: 20 * kk, keycap: "F", fn: () => this.act("fold") });
    const callLabel = o.canCheck ? "Check" : allInCall ? `All in ${fmt(o.toCall)}` : `Call ${fmt(o.toCall)}`;
    button(a, { id: "call", x: 590, y: by, w: 270 * kk, h: 58 * kk, label: callLabel, icon: "check", style: "green", size: 20 * kk, keycap: "C", fn: () => this.act("call") });
    if (!o.canRaise) return;
    const rx = Math.min(1190, vx1 - 210 * kk), to = this.raise.to, isMax = to >= o.maxTo;
    button(a, { id: "raise", x: rx, y: by, w: 330 * kk, h: 58 * kk, label: isMax ? `All in ${fmt(to)}` : `${o.bet ? "Bet" : "Raise to"} ${fmt(to)}`, icon: "double", style: "amber", size: 20 * kk, keycap: "R", fn: () => this.act(isMax ? "allin" : "raise", to) });
    const py = by - 112 * kk, sy = by - 66 * kk, sw = 330 * kk, sx0 = rx - sw / 2;
    const presets = [["Min", o.minTo], ["½ pot", this.presetTo(0.5)], ["¾ pot", this.presetTo(0.75)], ["Pot", this.presetTo(1)], ["All in", o.maxTo]];
    const pw = (sw - 4 * 6) / 5;
    presets.forEach(([l, v], n) => button(a, { id: "pre" + n, x: sx0 + pw / 2 + n * (pw + 6), y: py, w: pw, h: 32 * kk, label: l, style: "dark", size: 12 * kk, fn: () => this.setRaise(v) }));
    const f = (to - o.minTo) / Math.max(1, o.maxTo - o.minTo);
    roundRect(ctx, sx0, sy - 4, sw, 8, 4); ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fill();
    roundRect(ctx, sx0, sy - 4, sw * f, 8, 4); ctx.fillStyle = "#e9a233"; ctx.fill();
    ctx.beginPath(); ctx.arc(sx0 + sw * f, sy, 13 * kk, 0, 7); ctx.fillStyle = "#fad670"; ctx.fill(); ctx.strokeStyle = "#7a520e"; ctx.lineWidth = 2; ctx.stroke();
    const at = (x) => this.setRaise(o.minTo + clamp((x - sx0) / sw, 0, 1) * (o.maxTo - o.minTo));
    a.hit({ id: "slider", x: rx, y: sy, w: sw + 36, h: 46 * kk, press: at, drag: at, fn: () => {} });
    void vy1;
  }

  /** Phone controls: big thumb-sized buttons along the bottom; Raise opens a sizing sheet. */
  drawBarPhone(ctx, L) {
    const a = this.app, u = ui(a), s = this.s, h = s.hand, me = this.me(), o = h?.opts, myTurn = !!o && h.cur === s.you;
    const [vx0, , vx1, vy1] = a.view, f = L.f, barH = L.BAR * f;
    const g = ctx.createLinearGradient(0, vy1 - barH, 0, vy1);
    g.addColorStop(0, "rgba(6,8,8,0.7)"); g.addColorStop(1, "rgba(4,5,5,0.95)");
    ctx.fillStyle = g; ctx.fillRect(vx0 - 4, vy1 - barH, vx1 - vx0 + 8, barH + 4);
    ctx.fillStyle = "rgba(233,196,106,0.5)"; ctx.fillRect(vx0 - 4, vy1 - barH, vx1 - vx0 + 8, 1.5 * f);
    const cy = u.H - L.BAR / 2;
    if (me && h?.you && h.phase !== "done" && !me.folded) u.text(`You have ${h.you}`, (u.px(L.you[0])), u.py(L.you[1]), { size: 12, weight: "bold", color: "#ffe9a8", align: L.youAlign || "right", maxW: L.upright ? u.W - 40 : 130, shadow: "rgba(0,0,0,0.85)" });
    if (myTurn) {
      if (this.sizing && o.canRaise) return L.upright ? this.drawSizingUpright(u, o) : this.drawSizingPhone(u, o);
      const gap = 8, avail = u.W - 24 - gap * (o.canRaise ? 2 : 1), fw = avail * 0.24, rw = o.canRaise ? avail * 0.36 : 0, cw = avail - fw - rw;
      const allInCall = o.toCall >= me.chips;
      const bh = L.upright ? 52 : 46;
      u.button({ id: "fold", x: 12 + fw / 2, y: cy, w: fw, h: bh, label: "Fold", style: "red", size: 16, fn: () => this.act("fold") });
      u.button({ id: "call", x: 12 + fw + gap + cw / 2, y: cy, w: cw, h: bh, label: o.canCheck ? "Check" : allInCall ? `All in ${fmt(o.toCall)}` : `Call ${fmt(o.toCall)}`, style: "green", size: 16, fn: () => this.act("call") });
      if (o.canRaise) u.button({ id: "raise", x: u.W - 12 - rw / 2, y: cy, w: rw, h: bh, label: o.bet ? "Bet…" : "Raise…", style: "amber", size: 16, fn: () => { this.sizing = true; this.setRaise(o.minTo); } });
      return;
    }
    u.text(this.barMessage(), u.W / 2, cy, { size: 14, color: "#e9dfc2", shadow: "rgba(0,0,0,0.85)", maxW: u.W - 190 });
    if (me && me.chips === 0 && !(h && h.phase !== "done" && me.inHand)) u.button({ id: "rebuy", x: u.W - 92, y: cy, w: 160, h: 44, label: `Rebuy ${fmt(s.cfg.stack)}`, style: "gold", size: 14, fn: () => this.net.send({ t: "rebuy" }) });
    else if (me && me.out) u.button({ id: "back-in", x: u.W - 78, y: cy, w: 132, h: 44, label: "I'm back", style: "green", size: 15, fn: () => this.net.send({ t: "sitout", v: false }) });
    else if (me && s.started) u.button({ id: "sitout", x: u.W - 60, y: cy, w: 96, h: 40, label: "Sit out", style: "ghost", size: 13, fn: () => this.net.send({ t: "sitout", v: true }) });
  }

  /** Upright: presets, then a full-width slider with − and +, then cancel and confirm. */
  drawSizingUpright(u, o) {
    const a = this.app, ctx = a.ctx, [vx0, , vx1, vy1] = a.view, f = u.f, sheetH = 172, to = this.raise.to, isMax = to >= o.maxTo;
    const y0 = u.H - sheetH;
    ctx.fillStyle = "rgba(4,5,5,0.97)"; ctx.fillRect(vx0 - 4, vy1 - sheetH * f, vx1 - vx0 + 8, sheetH * f + 4);
    ctx.fillStyle = "rgba(233,196,106,0.6)"; ctx.fillRect(vx0 - 4, vy1 - sheetH * f, vx1 - vx0 + 8, 1.5 * f);
    const presets = [["Min", o.minTo], ["½ pot", this.presetTo(0.5)], ["¾ pot", this.presetTo(0.75)], ["Pot", this.presetTo(1)], ["All in", o.maxTo]];
    const gap = 6, pw = (u.W - 24 - gap * 4) / 5;
    presets.forEach(([l, v], n) => u.button({ id: "pre" + n, x: 12 + pw / 2 + n * (pw + gap), y: y0 + 26, w: pw, h: 38, label: l, style: "dark", size: 13, fn: () => this.setRaise(v) }));
    const ry = y0 + 78, step = this.s.cfg.bb;
    u.button({ id: "size-", x: 34, y: ry, w: 44, h: 44, label: "−", style: "dark", size: 24, fn: () => this.setRaise(this.raise.to - step) });
    u.button({ id: "size+", x: u.W - 34, y: ry, w: 44, h: 44, label: "+", style: "dark", size: 24, fn: () => this.setRaise(this.raise.to + step) });
    const sx0 = 74, sw = u.W - 148, fr = (to - o.minTo) / Math.max(1, o.maxTo - o.minTo);
    u.rrect(sx0, ry - 4, sw, 8, 4); ctx.fillStyle = "rgba(255,255,255,0.14)"; ctx.fill();
    u.rrect(sx0, ry - 4, Math.max(6, sw * fr), 8, 4); ctx.fillStyle = "#e9a233"; ctx.fill();
    u.circle(sx0 + sw * fr, ry, 15); ctx.fillStyle = "#fad670"; ctx.fill(); ctx.strokeStyle = "#7a520e"; ctx.lineWidth = 2 * f; ctx.stroke();
    const at = (dx) => this.setRaise(o.minTo + clamp((u.px(dx) - sx0) / sw, 0, 1) * (o.maxTo - o.minTo));
    u.hit({ id: "slider", x: sx0 + sw / 2, y: ry, w: sw + 30, h: 50, press: at, drag: at, fn: () => {} });
    const cy = y0 + 136, xw = 96;
    u.button({ id: "size-x", x: 12 + xw / 2, y: cy, w: xw, h: 48, label: "Cancel", style: "dark", size: 15, fn: () => { this.sizing = false; a.invalidate(); } });
    u.button({ id: "raise", x: (12 + xw + 8 + u.W - 12) / 2, y: cy, w: u.W - 24 - xw - 8, h: 48, label: isMax ? `All in ${fmt(to)}` : `${o.bet ? "Bet" : "Raise to"} ${fmt(to)}`, style: "amber", size: 17, fn: () => { this.sizing = false; this.act(isMax ? "allin" : "raise", to); } });
  }

  drawSizingPhone(u, o) {
    const a = this.app, ctx = a.ctx, [vx0, , vx1, vy1] = a.view, f = u.f, sheetH = 100, to = this.raise.to, isMax = to >= o.maxTo;
    const y0 = u.H - sheetH;
    ctx.fillStyle = "rgba(4,5,5,0.97)"; ctx.fillRect(vx0 - 4, vy1 - sheetH * f, vx1 - vx0 + 8, sheetH * f + 4);
    ctx.fillStyle = "rgba(233,196,106,0.6)"; ctx.fillRect(vx0 - 4, vy1 - sheetH * f, vx1 - vx0 + 8, 1.5 * f);
    const presets = [["Min", o.minTo], ["½ pot", this.presetTo(0.5)], ["¾ pot", this.presetTo(0.75)], ["Pot", this.presetTo(1)], ["All in", o.maxTo]];
    const gap = 6, pw = (u.W - 24 - gap * 4) / 5;
    presets.forEach(([l, v], n) => u.button({ id: "pre" + n, x: 12 + pw / 2 + n * (pw + gap), y: y0 + 24, w: pw, h: 38, label: l, style: "dark", size: 13, fn: () => this.setRaise(v) }));
    const ry = y0 + 72, step = this.s.cfg.bb;
    u.button({ id: "size-x", x: 34, y: ry, w: 48, h: 44, icon: "close", iconSize: 18, style: "dark", fn: () => { this.sizing = false; a.invalidate(); } });
    u.button({ id: "size-", x: 92, y: ry, w: 44, h: 44, label: "−", style: "dark", size: 24, fn: () => this.setRaise(this.raise.to - step) });
    const cw = 150, sx0 = 118 + 30, sx1 = u.W - 12 - cw - 8 - 52, sw = sx1 - sx0;
    u.button({ id: "size+", x: sx1 + 26, y: ry, w: 44, h: 44, label: "+", style: "dark", size: 24, fn: () => this.setRaise(this.raise.to + step) });
    const fr = (to - o.minTo) / Math.max(1, o.maxTo - o.minTo);
    u.rrect(sx0, ry - 4, sw, 8, 4); ctx.fillStyle = "rgba(255,255,255,0.14)"; ctx.fill();
    u.rrect(sx0, ry - 4, Math.max(6, sw * fr), 8, 4); ctx.fillStyle = "#e9a233"; ctx.fill();
    u.circle(sx0 + sw * fr, ry, 14); ctx.fillStyle = "#fad670"; ctx.fill(); ctx.strokeStyle = "#7a520e"; ctx.lineWidth = 2 * f; ctx.stroke();
    const at = (dx) => this.setRaise(o.minTo + clamp((u.px(dx) - sx0) / sw, 0, 1) * (o.maxTo - o.minTo));
    u.hit({ id: "slider", x: sx0 + sw / 2, y: ry, w: sw + 40, h: 48, press: at, drag: at, fn: () => {} });
    u.button({ id: "raise", x: u.W - 12 - cw / 2, y: ry, w: cw, h: 46, label: isMax ? `All in ${fmt(to)}` : `${o.bet ? "Bet" : "Raise to"} ${fmt(to)}`, style: "amber", size: 15, maxW: cw, fn: () => { this.sizing = false; this.act(isMax ? "allin" : "raise", to); } });
  }
}
