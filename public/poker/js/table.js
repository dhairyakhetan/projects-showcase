// The poker table. The server owns the game; this draws what it sends and
// turns clicks into requests. Seats are drawn relative to you, so you always
// sit at the bottom.
import { roundRect, panel, button, ease } from "/blackjack/js/core.js";
import { identity, saveIdentity } from "./net.js";
import { drawAvatar, parse } from "./avatar.js";
import { TablePanel } from "./panel.js";

const CENTER = [800, 400];
const BOARD_Y = 405, BOARD_DX = 110, BOARD_SCALE = 0.78;
const PLATE_W = 206, PLATE_H = 62;
// plate centres by seat relative to you: bottom, lower-left, upper-left, top, upper-right, lower-right
const POS = [[800, 722], [250, 520], [330, 215], [800, 150], [1270, 215], [1350, 520]];
const BET = [[800, 522], [440, 505], [490, 318], [800, 238], [1110, 318], [1160, 505]];
const POT_PILL = [800, 322];
const CHIP_D = 46;
const DENOMS = [5000, 1000, 500, 100, 25, 5, 1];

const fmt = (n) => "$" + Math.round(n).toLocaleString("en-US");
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const now = () => performance.now();

export class TableScene {
  constructor(app, { net, state }) {
    this.app = app; this.name = "table"; this.alive = true; this.net = net;
    this.s = null; this.prev = null; this.recv = 0;
    this.dealAt = {}; this.flipAt = {}; this.boardAt = []; this.fx = []; this.animUntil = 0; this.kept = false;
    this.raise = { to: 0, key: "" };
    this.status = "open"; this.copied = 0; this.winAt = 0; this.myTurnSince = 0;
    this.pendingState = state; this.panel = null;
  }

  start() {
    const net = this.net;
    net.on.state = (s) => this.apply(s);
    net.on.status = (st) => { this.status = st; this.app.invalidate(); };
    net.on.error = (msg, fatal) => { this.app.toast(msg, "bad", 3); if (fatal) this.leave(true); };
    net.on.info = (msg) => this.app.toast(msg, "info", 3);
    net.on.closed = () => { this.app.toast("The owner closed the table", "info", 3.5); this.leave(true); };
    net.on.kicked = () => { this.app.toast("You were removed from the table", "bad", 3.5); this.leave(true); };
    net.on.down = async () => { await this.app.openModal({ title: "Connection lost", body: "The table can't be reached any more. Your seat is held for a while if you come back to the same link.", buttons: [{ label: "Back to the lobby", value: 1, style: "gold" }], default: 1 }); this.leave(true); };
    this.apply(this.pendingState);
  }
  onDestroy() { this.alive = false; if (this.kept) this.app.keepAlive--; this.net.close(); }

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
    id.name = n.replace(/[<>]/g, "").slice(0, 14); saveIdentity(id);
    this.net.send({ t: "rename", name: id.name });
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
  pos(seat) { return POS[this.rel(seat)]; }
  betSpot(seat) { return BET[this.rel(seat)]; }
  sound(n, v = 1, gap = 0) { this.app.sound.play(n, v, gap); }
  bump(ms) { this.animUntil = Math.max(this.animUntil, now() + ms); this.app.invalidate(); }

  apply(s) {
    const prev = this.s, t = now(), a = this.app;
    this.prev = prev; this.s = s; this.recv = t;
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
    else if (e.k === "deal") { this.sound("shuffle", 0.7); for (let k = 0; k < 6; k++) setTimeout(() => this.alive && this.sound("card_deal", 0.6, 0.05), 280 + k * 150); }
    else if (e.k === "act") {
      if (e.a === "fold") this.sound("card_place", 0.7);
      else if (e.a === "check") this.sound("click", 0.7);
      else { this.sound("chip", 0.9); this.chipFx(this.pos(e.seat), this.betSpot(e.seat), 2); }
    } else if (e.k === "street") {
      let any = false;
      prev?.seats.forEach((p, i) => { if (p?.bet > 0) { any = true; this.chipFx(this.betSpot(i), POT_PILL, 3, 0); } });
      if (any) this.sound("chips_stack", 0.8);
      for (let k = 0; k < (e.phase === "flop" ? 3 : 1); k++) setTimeout(() => this.alive && this.sound("card_flip", 0.7), 450 + k * 140);
    } else if (e.k === "win") {
      this.winAt = t; this.bump(3500);
      const winners = Object.keys(e.won).map(Number);
      // chips left on the table (the last street's bets) join the pot first, then the pot goes to the winners
      prev?.seats.forEach((p, i) => { if (p?.bet > 0) this.chipFx(this.betSpot(i), POT_PILL, 2, 0); });
      for (const w of winners) this.chipFx(POT_PILL, this.pos(w), 5, 450);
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
    const url = `${location.origin}/poker?table=${this.s.code}`;
    const done = () => { this.copied = now(); this.app.toast("Invite link copied", "good", 1.6); };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(done, () => this.app.toast(url, "info", 6));
    else this.app.toast(url, "info", 6);
  }
  onKey(k) {
    const s = this.s, o = s.hand?.opts, key = k.toLowerCase();
    if (key === "escape") { if (this.panel) this.panel = null; else this.leave(); return true; }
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

  // ------------------------------------------------------------ drawing
  draw(ctx) {
    const a = this.app, s = this.s, t = now(), k = a.touch ? 1.3 : 1, [vx0, vy0, vx1, vy1] = a.view;
    a.assets.felt(ctx, a, a.store.settings.felt, []);
    this.drawTop(ctx, k, vx0, vx1);
    const h = s.hand;
    if (!s.started) this.drawWaiting(ctx, k);
    else this.drawBoard(ctx, t);
    for (let i = 0; i < 6; i++) this.drawSeat(ctx, i, t, k);
    for (let i = 0; i < 6; i++) this.drawBet(ctx, i);
    this.drawFx(ctx, t);
    if (h?.phase === "done" && h.result) this.drawResult(ctx, t);
    this.drawLog(ctx, vx0, vy1, k);
    this.drawBar(ctx, k, vx0, vx1, vy1);
    if (this.panel) this.panel.draw(ctx);
    if (this.status !== "open") {
      const txt = this.status === "down" ? "Connection lost" : "Reconnecting ...";
      panel(ctx, 800 - 130, 96, 260, 40, { r: 20, fill: "rgba(80,20,16,0.95)", border: "#f06e64" });
      a.text(txt, 800, 117, { size: 16, weight: "bold", color: "#ffd0c8", shadow: null });
    }
    void vy0;
  }

  drawTop(ctx, k, vx0) {
    const a = this.app, s = this.s, x = vx0 + 16;
    button(a, { id: "leave", x: x + 62 * k, y: 40 * k, w: 124 * k, h: 40 * k, label: "Leave", icon: "back", style: "ghost", size: 15 * k, iconSize: 17 * k, fn: () => this.leave() });
    const label = `TABLE ${s.code}`, sub = `blinds ${s.cfg.sb} / ${s.cfg.bb}`;
    const w = a.measure(label, { size: 16 * k, weight: "bold", family: "num" }) + a.measure(sub, { size: 13 * k }) + 56;
    const px = x + 124 * k + 14 + w / 2;
    panel(ctx, px - w / 2, 40 * k - 20 * k, w, 40 * k, { r: 20 * k, fill: "rgba(10,12,14,0.82)", border: "rgba(233,196,106,0.5)", bw: 1.2 });
    const lw = a.measure(label, { size: 16 * k, weight: "bold", family: "num" });
    a.text(label, px - w / 2 + 20, 40 * k, { size: 16 * k, weight: "bold", family: "num", color: "#f6e3a8", align: "left", shadow: null });
    a.text(sub, px - w / 2 + 20 + lw + 14, 40 * k + 1, { size: 13 * k, color: "#bfb494", align: "left", shadow: null });
    const [, , vx1] = a.view;
    button(a, { id: "invite", x: vx1 - 16 - 86 * k, y: 40 * k, w: 172 * k, h: 40 * k, label: "Invite", icon: "plus", style: "ghost", size: 15 * k, iconSize: 17 * k, fn: () => this.invite() });
    button(a, { id: "settings", x: vx1 - 16 - 172 * k - 12 - 80 * k, y: 40 * k, w: 160 * k, h: 40 * k, label: "Settings", icon: "gear", style: "ghost", size: 15 * k, iconSize: 17 * k, fn: () => { this.panel = new TablePanel(this); a.invalidate(); } });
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

  drawBoard(ctx, t) {
    const a = this.app, s = this.s, h = s.hand;
    // outlines for the five community cards
    for (let i = 0; i < 5; i++) {
      const x = 800 + (i - 2) * BOARD_DX;
      roundRect(ctx, x - 49, BOARD_Y - 66, 98, 132, 9);
      ctx.fillStyle = "rgba(0,0,0,0.16)"; ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.09)"; ctx.lineWidth = 1.5; ctx.stroke();
    }
    h?.board.forEach((c, i) => {
      const at = this.boardAt[i] ?? 0, p = clamp((t - at) / 380, 0, 1);
      if (t < at) return;
      const x = 800 + (i - 2) * BOARD_DX, e = ease.outCubic(p);
      const cx = CENTER[0] + (x - CENTER[0]) * e, cy = 330 + (BOARD_Y - 330) * e;
      a.assets.card(ctx, c, cx, cy, { scale: BOARD_SCALE, flip: clamp((t - at - 200) / 280, 0, 1), back: a.store.settings.card_back, fourColor: a.store.settings.four_color });
    });
    if (h && h.phase !== "done") {
      const collected = h.pot - s.seats.reduce((n, p) => n + (p?.bet || 0), 0);
      if (collected > 0) {
        this.drawChips(ctx, collected, POT_PILL[0] - 70, POT_PILL[1] + 8, 4);
        this.pill(ctx, `Pot  ${fmt(collected)}`, POT_PILL[0] + 8, POT_PILL[1], "#f6e3a8", 17);
      }
    }
  }

  pill(ctx, text, x, y, color = "#f6e3a8", size = 15) {
    const a = this.app, w = a.measure(text, { size, weight: "bold" }) + 26;
    roundRect(ctx, x - w / 2, y - size * 0.95, w, size * 1.9, size * 0.95);
    ctx.fillStyle = "rgba(10,10,12,0.9)"; ctx.fill();
    ctx.strokeStyle = "rgba(233,196,106,0.55)"; ctx.lineWidth = 1.1; ctx.stroke();
    a.text(text, x, y + 1, { size, weight: "bold", color, shadow: null });
  }

  drawChips(ctx, amount, x, y, maxH = 6) {
    const a = this.app, out = [];
    let rest = Math.floor(amount);
    for (const d of DENOMS) while (rest >= d && out.length < 40) { out.push(d); rest -= d; }
    // a tall stack is the big chips, so show the top few; split into two columns when it's long
    const shown = out.slice(0, maxH * 2);
    shown.forEach((d, i) => { const col = Math.floor(i / maxH), row = i % maxH; a.assets.chip(ctx, d * 100, x + col * (CHIP_D - 8), y - row * 4.5, CHIP_D); });
  }

  drawBet(ctx, i) {
    const p = this.s.seats[i];
    if (!p || !(p.bet > 0)) return;
    const [x, y] = this.betSpot(i), r = this.rel(i), left = r >= 4;
    this.drawChips(ctx, p.bet, x, y, 5);
    this.pill(ctx, fmt(p.bet), x + (left ? -64 : 64), y, "#f6e3a8", 14);
  }

  drawFx(ctx, t) {
    const a = this.app;
    for (const f of this.fx) {
      if (t < f.t0) continue;
      const p = ease.inOutSine(clamp((t - f.t0) / f.dur, 0, 1));
      const x = f.from[0] + (f.to[0] - f.from[0]) * p, y = f.from[1] + (f.to[1] - f.from[1]) * p - Math.sin(Math.PI * p) * 38;
      a.assets.chip(ctx, f.denom, x, y, CHIP_D);
    }
  }

  drawSeat(ctx, i, t, k) {
    const a = this.app, s = this.s, p = s.seats[i], [x, y] = this.pos(i), r = this.rel(i), h = s.hand;
    if (!p) {
      roundRect(ctx, x - PLATE_W / 2, y - PLATE_H / 2, PLATE_W, PLATE_H, 14);
      ctx.fillStyle = "rgba(0,0,0,0.18)"; ctx.fill();
      ctx.setLineDash([7, 6]); ctx.strokeStyle = "rgba(255,255,255,0.16)"; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]);
      const isHost = s.you >= 0 && s.you === s.host;
      if (s.you < 0) button(a, { id: "sit" + i, x, y, w: 150, h: 40, label: "Sit here", style: "gold", size: 15, fn: () => this.net.send({ t: "sit", name: identity().name }) });
      else if (isHost) button(a, { id: "bot" + i, x, y, w: 130, h: 36, label: "+ Bot", style: "ghost", size: 14, fn: () => this.net.send({ t: "bot" }) });
      else a.text("Empty seat", x, y, { size: 14, color: "rgba(255,255,255,0.28)", shadow: null });
      return;
    }
    const inHand = !!p.inHand && h && h.phase !== "done" || (h?.phase === "done" && p.inHand);
    const folded = !!p.folded, me = i === s.you, turn = h?.phase !== "done" && h?.cur === i;
    const won = p.won > 0 && h?.phase === "done";
    this.drawHole(ctx, i, p, x, y, r, t);
    ctx.save();
    if (folded || p.out) ctx.globalAlpha = 0.5;
    const grad = ctx.createLinearGradient(0, y - PLATE_H / 2, 0, y + PLATE_H / 2);
    grad.addColorStop(0, won ? "#6b5014" : "#20242a"); grad.addColorStop(1, won ? "#3c2c08" : "#0d0f13");
    ctx.shadowColor = turn ? "rgba(255,226,120,0.8)" : "rgba(0,0,0,0.5)"; ctx.shadowBlur = turn ? 26 : 12; ctx.shadowOffsetY = turn ? 0 : 4;
    roundRect(ctx, x - PLATE_W / 2, y - PLATE_H / 2, PLATE_W, PLATE_H, 14);
    ctx.fillStyle = grad; ctx.fill(); ctx.shadowColor = "transparent";
    ctx.strokeStyle = won ? "#ffd25a" : turn ? "#ffe278" : me ? "rgba(233,196,106,0.75)" : "rgba(255,255,255,0.2)"; ctx.lineWidth = won || turn ? 2.6 : 1.6; ctx.stroke();
    ctx.restore();
    const nameCol = me ? "#f6e3a8" : "#f4ecd8", tx = x + 26;
    ctx.save(); if (folded || p.out) ctx.globalAlpha = 0.55;
    drawAvatar(ctx, parse(p.avatar), x - PLATE_W / 2 + 2, y, 58, i === s.host ? "#e9c46a" : won ? "#ffd25a" : "rgba(255,255,255,0.35)");
    ctx.restore();
    if (i === s.host) {
      const cx = x - PLATE_W / 2 + 2, cy = y - 38;   // a little crown for the table owner
      ctx.beginPath(); ctx.moveTo(cx - 10, cy + 7); ctx.lineTo(cx - 12, cy - 5); ctx.lineTo(cx - 5, cy); ctx.lineTo(cx, cy - 8); ctx.lineTo(cx + 5, cy); ctx.lineTo(cx + 12, cy - 5); ctx.lineTo(cx + 10, cy + 7); ctx.closePath();
      ctx.fillStyle = "#f2c94c"; ctx.fill(); ctx.strokeStyle = "#7a520e"; ctx.lineWidth = 1.3; ctx.stroke();
    }
    a.text(p.name + (p.bot ? "  · bot" : ""), tx, y - 12, { size: 16, weight: "bold", color: nameCol, maxW: PLATE_W - 70, shadow: null });
    a.text(p.chips > 0 ? fmt(p.chips) : p.inHand && p.allin ? "ALL IN" : "BUSTED", tx, y + 14, { size: 17, weight: "bold", family: "num", color: p.chips > 0 ? "#f6e3a8" : "#f2a496", shadow: null });
    if (!p.connected) a.text("OFFLINE", x + PLATE_W / 2 - 8, y - PLATE_H / 2 - 9, { size: 11, weight: "bold", color: "#f06e64", align: "right", shadow: null });
    // dealer button
    if (s.button === i && s.started) {
      const dx = PLATE_W / 2 + 20;
      ctx.beginPath(); ctx.arc(x + dx, y - 16, 15, 0, 7); ctx.fillStyle = "#f4efe0"; ctx.fill(); ctx.strokeStyle = "#8c7a40"; ctx.lineWidth = 2; ctx.stroke();
      a.text("D", x + dx, y - 15, { size: 16, weight: "bold", color: "#1c1c1c", shadow: null });
    }
    // what they just did / what they hold
    let tag = "", col = "#e9c46a";
    if (won) { tag = `WINS ${fmt(p.won)}`; col = "#ffd25a"; }
    else if (p.out && p.chips > 0) { tag = "SITTING OUT"; col = "#aab4c4"; }
    else if (folded) { tag = "FOLD"; col = "#aab4c4"; }
    else if (h?.phase !== "done" && p.last) { tag = p.last.toUpperCase(); col = p.allin ? "#ff9c8c" : "#e9c46a"; }
    if (tag) this.pill(ctx, tag, x, y + PLATE_H / 2 + 16, col, 12.5);
    if (h?.phase === "done" && p.handName && !p.folded) {
      if (r === 0) a.text(p.handName, 800 - 160, 622, { size: 15, weight: "bold", color: "#ffe9a8", align: "right", maxW: 240 });
      else a.text(p.handName, x, y + PLATE_H / 2 + 40, { size: 13, color: won ? "#ffe9a8" : "#c9bda0", maxW: 230 });
    }
    // thinking timer
    const tm = s.timer;
    if (tm && tm.seat === i) {
      const left = clamp(tm.ms - (t - this.recv), 0, tm.total), f = left / tm.total;
      roundRect(ctx, x - PLATE_W / 2 + 8, y + PLATE_H / 2 - 7, PLATE_W - 16, 5, 2.5); ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fill();
      roundRect(ctx, x - PLATE_W / 2 + 8, y + PLATE_H / 2 - 7, (PLATE_W - 16) * f, 5, 2.5); ctx.fillStyle = left < 8000 ? "#f06e64" : "#ffe278"; ctx.fill();
    }
    // the host can remove anyone else
    if (s.you >= 0 && s.you === s.host && i !== s.you) {
      button(a, { id: "kick" + i, x: x + PLATE_W / 2 + 20, y: y + 18, w: 26, h: 26, icon: "close", iconSize: 13, style: "dark", fn: () => this.net.send({ t: "kick", seat: i }) });
    }
    void inHand;
  }

  drawHole(ctx, i, p, x, y, r, t) {
    const a = this.app, set = a.store.settings;
    if (!p.cards) return;
    const me = i === this.s.you, d = this.dealAt[i], sc = me ? 0.92 : 0.62;
    const dx = me ? 62 : 24, cy = y - (me ? 108 : 56);
    p.cards.forEach((c, j) => {
      let px = x + (j ? dx : -dx), py = cy, flip = c ? 1 : 0, alpha = 1;
      if (d) {
        const start = d.base + (j * d.n + d.k) * 110, u = (t - start) / 330;
        if (u < 0) return;
        const e = ease.outCubic(clamp(u, 0, 1));
        px = CENTER[0] + (px - CENTER[0]) * e; py = 360 + (py - 360) * e;
        if (me) flip = clamp((t - start - 380) / 280, 0, 1);
        else flip = c ? clamp((t - start - 380) / 280, 0, 1) : 0;
      }
      const fl = this.flipAt[i];
      if (fl !== undefined && !me) { if (t < fl) flip = 0; else flip = clamp((t - fl) / 350, 0, 1); }
      a.assets.card(ctx, c || "BACK", px, py, { scale: sc, rot: (j ? 1 : -1) * (me ? 0.06 : 0.1), flip: c ? flip : 0, alpha, back: set.card_back, fourColor: set.four_color });
    });
  }

  drawResult(ctx, t) {
    const a = this.app, s = this.s, winners = s.seats.map((p, i) => (p && p.won > 0 ? { i, p } : null)).filter(Boolean);
    if (!winners.length) return;
    const lines = winners.slice(0, 2).map(({ p }) => `${p.name} wins ${fmt(p.won)}${p.handName ? ` · ${p.handName}` : ""}`);
    const k = clamp((t - this.winAt) / 300, 0, 1), e = ease.outBack(k);
    ctx.save(); ctx.translate(800, 500); ctx.scale(0.8 + 0.2 * e, 0.8 + 0.2 * e); ctx.globalAlpha = k;
    const mine = winners.some((w) => w.i === s.you);
    lines.forEach((l, n) => this.pill(ctx, l, 0, n * 34, mine ? "#ffe9a8" : "#f4ecd8", 17));
    ctx.restore();
    if (s.dealIn) {
      const left = Math.max(0, Math.ceil((s.dealIn - (t - this.recv)) / 1000));
      if (left > 0) a.text(`Next hand in ${left}`, POT_PILL[0], POT_PILL[1], { size: 14, color: "#c9bda0", shadow: null });
    }
  }

  drawLog(ctx, vx0, vy1, k) {
    const a = this.app, lines = this.s.log.slice(-4);
    if (a.touch) return;
    lines.forEach((l, n) => a.text(l, vx0 + 22, vy1 - 160 - (lines.length - 1 - n) * 20, { size: 13, color: `rgba(233,226,205,${0.45 + 0.15 * n})`, align: "left", shadow: "rgba(0,0,0,0.7)", maxW: 420 }));
    void k;
  }

  // ------------------------------------------------------------ bottom bar
  drawBar(ctx, k, vx0, vx1, vy1) {
    const a = this.app, s = this.s, h = s.hand, me = this.me(), barH = 104 * k, by = vy1 - barH / 2 - 4;
    const g = ctx.createLinearGradient(0, vy1 - barH, 0, vy1);
    g.addColorStop(0, "rgba(6,8,8,0.55)"); g.addColorStop(1, "rgba(4,5,5,0.92)");
    ctx.fillStyle = g; ctx.fillRect(vx0 - 4, vy1 - barH, vx1 - vx0 + 8, barH + 4);
    ctx.fillStyle = "rgba(233,196,106,0.5)"; ctx.fillRect(vx0 - 4, vy1 - barH, vx1 - vx0 + 8, 1.5);
    const o = h?.opts, myTurn = !!o && h.cur === s.you;
    if (me && h?.you && h.phase !== "done" && !me.folded) a.text(`You have  ${h.you}`, 800 - 160, 622, { size: 15, weight: "bold", color: "#ffe9a8", align: "right", maxW: 240, shadow: "rgba(0,0,0,0.85)" });
    if (myTurn) return this.drawActions(ctx, k, o, by, vy1, vx1);
    // not your turn: say what's going on
    let msg = "";
    if (s.you < 0) msg = "You're watching. Take an empty seat to play.";
    else if (!s.started) msg = s.you === s.host ? "Add players or bots, then press Start" : "Waiting for the host to start";
    else if (me?.chips === 0 && !(h && h.phase !== "done" && me.inHand)) msg = "You're out of chips";
    else if (me?.out) msg = s.paused ? "You're sitting out, so the game is paused" : "You're sitting out";
    else if (s.paused) msg = "Game paused, waiting for a player to come back";
    else if (!h || h.phase === "done") msg = h ? "Next hand coming up ..." : "Dealing soon ...";
    else if (!me?.inHand) msg = "You'll be dealt in next hand";
    else if (me.folded) msg = "You folded. Sit tight for the next hand";
    else if (me.allin) msg = "You're all in. Good luck!";
    else if (h.cur >= 0) msg = `${s.seats[h.cur]?.name || "Someone"} is thinking ...`;
    a.text(msg, 800, by, { size: 17 * Math.min(k, 1.15), color: "#e9dfc2", shadow: "rgba(0,0,0,0.85)" });
    if (me && me.chips === 0 && !(h && h.phase !== "done" && me.inHand)) button(a, { id: "rebuy", x: 800 + 330, y: by, w: 250 * k, h: 50 * k, label: `Rebuy ${fmt(s.cfg.stack)}`, style: "gold", size: 17 * k, fn: () => this.net.send({ t: "rebuy" }) });
    else if (me && me.out) button(a, { id: "back-in", x: 800 + 330, y: by, w: 200 * k, h: 50 * k, label: "I'm back", style: "green", size: 17 * k, fn: () => this.net.send({ t: "sitout", v: false }) });
    else if (me && s.started) button(a, { id: "sitout", x: vx1 - 20 - 80 * k, y: by, w: 160 * k, h: 40 * k, label: "Sit out", style: "ghost", size: 14 * k, fn: () => this.net.send({ t: "sitout", v: true }) });
  }

  drawActions(ctx, k, o, by, vy1, vx1) {
    const a = this.app, s = this.s, h = s.hand, me = this.me(), kk = Math.min(k, 1.2);
    const allInCall = o.toCall >= me.chips;
    button(a, { id: "fold", x: 330, y: by, w: 190 * kk, h: 58 * kk, label: "Fold", icon: "stand", style: "red", size: 20 * kk, keycap: "F", fn: () => this.act("fold") });
    const callLabel = o.canCheck ? "Check" : allInCall ? `All in ${fmt(o.toCall)}` : `Call ${fmt(o.toCall)}`;
    button(a, { id: "call", x: 590, y: by, w: 270 * kk, h: 58 * kk, label: callLabel, icon: "check", style: "green", size: 20 * kk, keycap: "C", fn: () => this.act("call") });
    if (!o.canRaise) return;
    const rx = Math.min(1190, vx1 - 210 * kk), to = this.raise.to, isMax = to >= o.maxTo;
    button(a, { id: "raise", x: rx, y: by, w: 330 * kk, h: 58 * kk, label: isMax ? `All in ${fmt(to)}` : `${o.bet ? "Bet" : "Raise to"} ${fmt(to)}`, icon: "double", style: "amber", size: 20 * kk, keycap: "R", fn: () => this.act(isMax ? "allin" : "raise", to) });
    // size controls: quick sizes on top, a slider under them
    const py = by - 112 * kk, sy = by - 66 * kk, sw = 330 * kk, sx0 = rx - sw / 2, sx1 = rx + sw / 2;
    const presets = [["Min", o.minTo], ["½ pot", this.presetTo(0.5)], ["¾ pot", this.presetTo(0.75)], ["Pot", this.presetTo(1)], ["All in", o.maxTo]];
    const pw = (sw - 4 * 6) / 5;
    presets.forEach(([l, v], n) => button(a, { id: "pre" + n, x: sx0 + pw / 2 + n * (pw + 6), y: py, w: pw, h: 32 * kk, label: l, style: "dark", size: 12 * kk, fn: () => this.setRaise(v) }));
    const f = (to - o.minTo) / Math.max(1, o.maxTo - o.minTo);
    roundRect(ctx, sx0, sy - 4, sw, 8, 4); ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fill();
    roundRect(ctx, sx0, sy - 4, sw * f, 8, 4); ctx.fillStyle = "#e9a233"; ctx.fill();
    ctx.beginPath(); ctx.arc(sx0 + sw * f, sy, 13 * kk, 0, 7); ctx.fillStyle = "#fad670"; ctx.fill(); ctx.strokeStyle = "#7a520e"; ctx.lineWidth = 2; ctx.stroke();
    const at = (x) => this.setRaise(o.minTo + clamp((x - sx0) / sw, 0, 1) * (o.maxTo - o.minTo));
    a.hit({ id: "slider", x: rx, y: sy, w: sw + 36, h: 46 * kk, press: at, drag: at, fn: () => {} });
    void h; void vy1;
  }
}
