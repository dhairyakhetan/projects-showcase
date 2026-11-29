// Online blackjack for two: one person is the dealer, the other the player. The
// server (cloudflare/blackjack/) runs the round with the game's own engine and
// sends each person only what they may see; this scene just draws it and sends
// the clicks. It is the table scene with a different brain: events come from the
// socket instead of the engine, and the HUD depends on which side you are.
//
// The dealer's screen is the same table seen from the other side: the felt is
// turned round, the dealer sits at the bottom with their hole card visible to
// them alone, and the player's hand and bet are across the table.
import { ease, Cancelled, roundRect, panel, button } from "./core.js";
import { TableScene, GEO, RESULT } from "./table.js";
import { Card, Rules, fmtMoney, totalText } from "./engine.js";
import { Strategy, ACTION_LABEL, explain } from "./strategy.js";
import { rememberTable } from "./net.js";
import { shareLink } from "./share.js";

const DEALER_GEO = { dealerY: 695, playerY: 310, betY: 172, shoe: [204, 762], discard: [1440, 768], s: -1 };
// Upright on a phone: the middle of the table, zoomed in, with real-pixel bands above and below it.
const P_TOP = 112, P_HUD = 238, P_TABLE = 740, P_WIDTH = 700;   // css px, css px, design units, design units
const P_HANDS = { 1: [800], 2: [630, 970], 3: [540, 800, 1060], 4: [515, 705, 895, 1085] };
const HIDDEN = { code: "BACK", rank: "?", suit: "?", value: 0, hilo: 0, isAce: false, isTen: false };
const ACTIONS = ["hit", "stand", "double", "split", "surrender"];
const ACTION_INFO = {
  hit: ["Hit", "green", "plus", "h"], stand: ["Stand", "red", "stand", "s"], double: ["Double", "amber", "double", "d"],
  split: ["Split", "purple", "split", "p"], surrender: ["Surrender", "slate", "flag", "r"],
};

export class OnlineScene extends TableScene {
  constructor(app, { net, state }) {
    super(app);
    this.name = "online";
    this.net = net; this.role = state.role; this.s = null; this.initial = state;
    this.rules = new Rules(state.rules); this.strategy = new Strategy(this.rules);
    this.geo = this.role === "dealer" ? DEALER_GEO : GEO;
    this.wallet = { balance: 0 };
    this.phase = "waiting"; this.n = -1; this.seen = 0; this.queue = []; this.fast = false;
    this.pumping = false; this.asking = false; this.askKey = null; this.askInfo = null;
    this.timer = null; this.holdUntil = 0; this.link = "open"; this.dealerView = this.role === "dealer";
  }

  start() {
    const a = this.app, net = this.net;
    a.keepAlive++;
    net.on.state = (s) => this.apply(s);
    net.on.error = (msg, fatal) => { a.toast(msg, "bad", 3); if (fatal) this.leave(); };
    net.on.status = (st) => { this.link = st; a.invalidate(); };
    net.on.left = () => this.leave();
    net.on.down = async () => {
      await a.openModal({ title: "Connection lost", body: "The table can't be reached any more. Your seat is held for a while if you come back with the same link.", buttons: [{ label: "Back to the menu", value: 1, style: "gold" }], default: 1 });
      this.leave();
    };
    this.apply(this.initial);
  }
  onDestroy() {
    this.alive = false; this.app.keepAlive--; this.net.close();
    this.app.uiScale = undefined;
    document.body.classList.remove("bj-portrait");
  }

  /**
   * Phones held upright get their own framing: the design space is zoomed onto the middle of
   * the table (P_WIDTH units across, or less if the screen is short), with a band of real pixels
   * above for who's playing and one below for the controls. Landscape keeps the normal table.
   */
  fit(W, H, cssW, cssH) {
    const portrait = cssH > cssW * 1.15 && cssW < 700;
    this.portrait = portrait;
    document.body.classList.toggle("bj-portrait", portrait);
    if (!portrait) { this.geo = this.dealerView ? DEALER_GEO : GEO; this.app.uiScale = undefined; return null; }
    const k = W / cssW;                                                    // canvas px per css px
    const tableCss = Math.max(160, cssH - P_TOP - P_HUD);
    const S = Math.min(W / P_WIDTH, (tableCss * k) / P_TABLE);
    const u = k / S;                                                       // design units per css px
    const T = tableCss * u;                                                 // the table band, in design units
    this.u = u; this.T = T;
    this.app.uiScale = (16 * u) / 17;                                       // modals and toasts at ~16 px
    const lift = 80;
    this.geo = this.dealerView
      ? { dealerY: T - 110, playerY: 330, betY: 160, shoe: [1300, T - 110], discard: [260, 330], s: -1 }
      : { dealerY: 205, playerY: T - 70 - 180, betY: T - 70, shoe: [1300, 205 - lift], discard: [260, 205], s: 1 };
    return { S, ox: W / 2 - 800 * S, oy: P_TOP * k };
  }

  // The table scene writes its wallet back to your single-player balance when a round ends or the tab
  // closes. Online chips belong to the online table, so none of that may happen here.
  afterRound() {}
  emergencyFinish() {}
  finishHeadless() {}
  brokeFlow() { return Promise.resolve(); }
  recover() { this.app.toast("Something went wrong - the table is still safe on the server", "bad", 3); }
  leave() { rememberTable(null); this.net.close(); history.replaceState(null, "", "/blackjack"); this.app.goto("menu"); }

  // ------------------------------------------------------------ async helpers: a rejoining player sees the table as it is, instantly
  async tw(dur, fn, easing = ease.outCubic, clock = "game") { if (this.fast) { fn(easing(1)); return; } return super.tw(dur, fn, easing, clock); }
  async wait(sec, clock = "game") { if (this.fast) return; return super.wait(sec, clock); }
  idle() { return !this.pumping && !this.queue.length; }

  // ------------------------------------------------------------ the server's word
  apply(s) {
    if (this.s && s.v < this.s.v) return;
    const prev = this.s, first = !prev;
    this.s = s; this.role = s.role;
    this.wallet.balance = s.player ? s.player.chips : 0;
    this.timer = s.timer ? { who: s.timer.who, at: performance.now() + s.timer.ms } : null;
    const r = s.round;
    if (!r || !r.ask) { this.askInfo = null; this.coachOpen = false; }      // the question is gone (answered, or it timed out)
    if (r) {
      if (r.n !== this.n) {
        this.n = r.n; this.seen = 0; this.queue.length = 0;
        this.sprites = []; this.hands = []; this.dealer = { cards: [] }; this.insAmount = 0; this.leftovers = false; this.advice = null; this.coachOpen = false; this.askKey = null;
        if (r.shuffled && !first) this.queue.push({ kind: "_shuffle" });
      }
      for (const e of r.events.slice(this.seen)) this.queue.push(e);
      this.seen = r.events.length;
      if (first) this.fast = true;
    }
    this.notify(prev, s);
    this.mapPhase();
    this.pump();
    this.app.invalidate();
  }

  notify(prev, s) {
    const a = this.app, other = this.role === "dealer" ? "player" : "dealer";
    if (!prev) return;
    if (s[other] && !prev[other]) a.toast(`${s[other].name} joined the table`, "good", 2.2);
    if (!s[other] && prev[other]) a.toast(`${prev[other].name} left the table`, "info", 2.5);
    if (s[other] && prev[other] && s[other].online !== prev[other].online) a.toast(s[other].online ? `${s[other].name} is back` : `${s[other].name} lost connection`, s[other].online ? "good" : "bad", 2.2);
    if (this.role === "player" && s.phase === "ready" && prev.phase !== "ready" && this.leftovers) this.sweep();
    if (this.role === "dealer" && s.phase === "ready" && prev.phase !== "ready" && this.leftovers) this.sweep();
  }

  mapPhase() {
    const s = this.s, p = s.phase, r = s.round;
    if (this.role === "dealer") { this.phase = p; return; }
    if (p === "play") this.phase = this.askInfo && this.idle() ? "player" : "busy";
    else if (p === "betting") this.phase = this.idle() ? "betting" : "busy";
    else this.phase = p;                                   // waiting, ready
    void r;
  }

  async pump() {
    if (this.pumping) return;
    this.pumping = true;
    const snd = this.app.sound, play = snd.play;
    if (this.fast) snd.play = () => {};                     // a rejoining player gets no fanfare
    try { while (this.queue.length) await this.onEvent(this.queue.shift()); } catch (err) { if (!(err instanceof Cancelled)) console.error(err); }
    snd.play = play;
    this.fast = false; this.pumping = false;
    this.mapPhase(); this.maybeAsk(); this.app.invalidate();
  }

  async onEvent(e) {
    const a = this.app, snd = a.sound;
    if (e.card !== undefined) e = { ...e, card: e.card ? Card.parse(e.card) : HIDDEN };
    switch (e.kind) {
      case "_shuffle": this.setStatus("Shuffling the shoe..."); snd.play("shuffle"); a.session.discards = 0; await this.wait(0.9, "ui"); return;
      case "bet":
        this.hands = [{ cards: [], bet: e.amount, badge: null, result: null, showStack: true }]; this.dealer = { cards: [] };
        this.leftovers = true; this.pending = 0; this.betChips = []; this.balShown = e.bal; this.insAmount = 0;
        snd.play("chips_stack", 0.8); this.setStatus(""); return;
      case "deal":
        await this.dealCard(e);
        if (this.dealerView && e.to === "dealer" && !e.faceUp) this.dealer.cards.at(-1).peek = true;
        return;
      case "peek": this.setStatus(this.dealerView ? "You check your hole card ..." : "The dealer checks the hole card ..."); await this.wait(0.7); return;
      case "settle": return this.settleOnline(e);
      default: return super.onEvent(e);
    }
  }

  async revealHole(card) {
    const s = this.dealer.cards[1];
    if (s) { s.card = card; s.peek = false; }
    return super.revealHole(card);
  }

  async settleOnline(e) {
    const a = this.app, snd = a.sound, dealer = this.dealerView, round = this.s.round;
    this.activeHand = -1;
    let anyWin = false, anyLose = false, big = false;
    for (const [i, result, bet, payout] of e.results) {
      const h = this.hands[i];
      if (!h) continue;
      const net = payout - bet, [label, color] = RESULT[result] || ["", "#fff"];
      h.result = { label: net > 0 ? `${label} ${fmtMoney(net, true)}` : net < 0 && result !== "bust" && result !== "lose" ? `${label} ${fmtMoney(net)}` : label, color };
      if (net > 0) { anyWin = true; if (net >= bet * 1.5) big = true; } else if (net < 0) anyLose = true;
    }
    const net = e.net, name = this.s.player?.name || "The player";
    if (!dealer) {
      if (anyWin) snd.play("win", 0.85); else if (anyLose) snd.play("lose", 0.7); else snd.play("push", 0.7);
      if (big) this.burst();
    } else snd.play(net > 0 ? "lose" : net < 0 ? "win" : "push", 0.7);
    this.setStatus(dealer ? (net > 0 ? `${name} wins ${fmtMoney(net)}` : net < 0 ? `You win ${fmtMoney(-net)}` : "Push") : net > 0 ? `You won ${fmtMoney(net)}` : net < 0 ? `You lost ${fmtMoney(-net)}` : "Push - your bet is returned");
    this.holdUntil = performance.now() + 4500;
    await this.wait(0.9, "ui");
    const h0 = this.hud(), flights = [];
    snd.play(net > 0 ? "chips_payout" : "chips_stack", 0.8);
    for (const [i, , bet, payout] of e.results) {
      const h = this.hands[i];
      if (!h) continue;
      h.showStack = false;
      const f = { t: "stack", amount: bet, x: this.handCenters()[i], y: this.geo.betY, z: 9000 };
      this.sprites.push(f);
      const toPlayer = payout > 0, tx = toPlayer ? 250 : 800, ty = dealer ? (toPlayer ? h0.vy0 + 40 : 880) : (toPlayer ? h0.vy0 + 40 : 30);
      flights.push(this.run(async () => { await this.moveTo(f, tx, ty, 0.5, ease.inOutCubic, "ui"); this.remove(f); }));
    }
    await Promise.all(flights);
    const from = this.balShown, to = e.bal;
    await this.tw(0.4, (t) => { this.balShown = from + (to - from) * t; }, ease.outCubic, "ui");
    void round;
  }

  // ------------------------------------------------------------ the player's decisions
  async maybeAsk() {
    const s = this.s, ask = s?.round?.ask;
    if (this.role !== "player" || !ask || !this.idle() || this.asking || !this.alive) return;
    const key = `${s.round.n}|${ask.kind}|${s.round.events.length}`;
    if (this.askKey === key) return;
    this.askKey = key;
    if (ask.kind === "action") {
      this.askInfo = ask;
      const hand = this.hands[ask.hand], up = this.dealer.cards[0]?.card;
      if (hand && up) {
        const [action, evs] = this.strategy.bestAction(hand.cards.map((c) => c.card), up, new Set(ask.legal));
        this.advice = { action, ideal: action, blocked: false, evs };
        this.coachOpen = this.app.store.settings.hints === "coach";
        this.activeHand = ask.hand;
        this.setStatus(`Your move: ${totalText(hand.cards.map((c) => c.card))} vs dealer ${up.value === 1 ? "A" : up.value}`);
      }
      this.mapPhase(); this.app.invalidate();
      return;
    }
    this.asking = true;
    try {
      const v = await super.answer({ kind: ask.kind, cost: ask.cost, canAfford: ask.canAfford, amount: ask.amount });
      this.net.send({ t: "ans", v: !!v });
    } catch (err) { if (!(err instanceof Cancelled)) throw err; }
    this.asking = false;
  }

  onAction(a) {
    if (this.phase !== "player" || !this.askInfo) return;
    const st = this.askInfo.st[a];
    if (!st || !st[0]) { this.app.sound.play("deny"); if (st) this.app.toast(st[1], "bad", 1.6); return; }
    this.app.sound.play("click", 0.6);
    this.net.send({ t: "ans", v: a });
    this.askInfo = null; this.coachOpen = false; this.phase = "busy";
    this.app.invalidate();
  }

  // ------------------------------------------------------------ betting (the player; the table's own chip rack and buttons)
  dealLabel(direct) { return direct ? "REBET" : "PLACE BET"; }
  onDeal() {
    if (this.role !== "player" || this.phase !== "betting") return;
    const a = this.app;
    if (!this.pending && a.store.lastBet) this.onRebet();
    if (this.pending < this.rules.min_bet) { a.sound.play("deny"); a.toast(`Minimum bet is ${fmtMoney(this.rules.min_bet)}`, "bad", 1.6); return; }
    a.store.lastBet = this.pending; a.store.save();
    this.net.send({ t: "bet", amt: this.pending });
  }
  changeBet() { if (this.phase === "ready") { this.net.send({ t: "unbet" }); this.phase = "betting"; this.app.invalidate(); } }

  // ------------------------------------------------------------ the dealer's steps
  dealerPrimary() {
    const s = this.s;
    if (!s) return;
    if (s.phase === "ready") this.net.send({ t: "deal" });
    else if (s.round && !s.round.over && s.round.gate && this.idle()) { this.app.sound.play("click", 0.6); this.net.send({ t: "go" }); }
  }

  copyInvite() {
    shareLink(this.app, { url: `${location.origin}/blackjack?table=${this.s.room}`, code: this.s.room, game: "Blackjack" });
  }

  async onMenu() {
    if (this.s?.phase === "play") {
      const v = await this.modal({ title: "Leave the table?", body: this.role === "player" ? "Your hand will be played out for you (standing), and your chips stay with this table." : "The hand will finish on its own, and the player waits for a new dealer.", buttons: [{ label: "Stay", style: "dark", value: false }, { label: "Leave", style: "gold", value: true }], default: false, cancel: false });
      if (!v) return;
    }
    this.net.send({ t: "leave" });
    setTimeout(() => this.leave(), 150);
  }
  go() {}
  onKey(key) {
    if (this.app.modal) return false;
    if (key === "Escape") { if (this.coachOpen) { this.coachOpen = false; return true; } this.run(() => this.onMenu()); return true; }
    if (this.dealerView) { if (key === " " || key === "Enter") { this.dealerPrimary(); return true; } return false; }
    if (this.phase === "ready" && key.toLowerCase() === "c") { this.changeBet(); return true; }
    return super.onKey(key);
  }

  // ------------------------------------------------------------ geometry
  handCenters() {
    if (this.portrait) return P_HANDS[Math.max(1, Math.min(4, this.hands.length))];
    const base = super.handCenters();
    return this.dealerView ? base.map((x) => 1600 - x) : base;
  }

  // ------------------------------------------------------------ drawing
  draw(ctx) {
    const a = this.app, st = a.store.settings, s = this.s;
    ctx.save();
    if (this.dealerView) { ctx.translate(1600, 900); ctx.rotate(Math.PI); }       // the felt, seen from the other side of the table
    a.assets.felt(ctx, a, st.felt, this.dealerView ? [] : this.feltLines());
    ctx.restore();
    this.drawDiscard(ctx);
    const centers = this.hands.length ? this.handCenters() : [];
    if (!this.hands.length) {
      const bet = this.dealerView ? s?.bet : this.pending;
      if (bet) this.drawStack(ctx, bet, 800, this.geo.betY, true);
    }
    this.hands.forEach((h, i) => { if (h.showStack !== false && h.bet) this.drawStack(ctx, h.bet, centers[i], this.geo.betY, true); });
    if (this.insAmount) this.drawStack(ctx, this.insAmount, 800, this.portrait ? (this.geo.dealerY + this.geo.playerY) / 2 : this.dealerView ? 470 : 430, true);
    this.drawBadges(ctx, centers);
    for (const sp of [...this.sprites].sort((p, q) => p.z - q.z)) this.drawSprite(ctx, sp);
    this.drawConfetti(ctx);
    if (this.portrait) {
      this.drawPortraitHud(ctx);
      this.drawCoach(ctx);
      if (s && s.phase === "waiting" && !this.hands.length) this.drawWaitingPortrait(ctx);
      return;
    }
    this.drawHud(ctx);
    this.drawCoach(ctx);
    if (s && s.phase === "waiting" && !this.hands.length) this.drawWaiting(ctx);
  }

  // ------------------------------------------------------------ upright phone layout
  /** px → design units, measured from the top-left of what's on screen. */
  px() {
    const [vx0, vy0, vx1, vy1] = this.app.view, u = this.u;
    return { u, vx0, vy0, vx1, vy1, W: (vx1 - vx0) / u, H: (vy1 - vy0) / u, X: (x) => vx0 + x * u, Y: (y) => vy0 + y * u };
  }
  pbtn(o) {
    const p = this.px();
    button(this.app, { ...o, x: p.X(o.x), y: p.Y(o.y), w: o.w * p.u, h: o.h * p.u, size: (o.size || 15) * p.u, iconSize: o.iconSize && o.iconSize * p.u });
  }
  ptext(str, x, y, o = {}) { const p = this.px(); this.app.text(str, p.X(x), p.Y(y), { ...o, size: (o.size || 14) * p.u, maxW: o.maxW && o.maxW * p.u }); }

  drawPortraitHud(ctx) {
    const a = this.app, s = this.s, st = a.store.settings, p = this.px();
    if (!s) return;
    // top band: leave / invite / sound, who's playing, and the numbers
    const tg = ctx.createLinearGradient(0, p.vy0, 0, p.Y(P_TOP));
    tg.addColorStop(0, "#060607"); tg.addColorStop(1, "#0e0c0a");
    ctx.fillStyle = tg; ctx.fillRect(p.vx0 - 10, p.vy0 - 10, p.vx1 - p.vx0 + 20, P_TOP * p.u + 10);
    ctx.fillStyle = "rgba(233,196,106,0.5)"; ctx.fillRect(p.vx0 - 10, p.Y(P_TOP), p.vx1 - p.vx0 + 20, 1.5 * p.u);
    this.pbtn({ id: "leave", x: 50, y: 22, w: 84, h: 36, label: "Leave", icon: "back", style: "ghost", size: 13.5, iconSize: 15, fn: () => this.run(() => this.onMenu()) });
    this.pbtn({ id: "sound", x: p.W - 30, y: 22, w: 44, h: 36, icon: st.muted ? "mute" : "sound", style: "ghost", iconSize: 18, fn: () => a.toggleMute() });
    if (s.free.length) this.pbtn({ id: "invite", x: p.W - 30 - 34 - 52, y: 22, w: 96, h: 36, label: "Invite", icon: "plus", style: "ghost", size: 13.5, iconSize: 15, fn: () => this.copyInvite() });
    // the matchup plates are drawn in design units: scale them to fit the width
    const L = this.drawPlate(ctx, 0, 0, "dealer", s.dealer, this.role === "dealer"), R = this.drawPlate(ctx, 0, 0, "player", s.player, this.role === "player");
    const m = Math.min(0.92 * p.u, ((p.W - 20) * p.u) / (L.w + R.w + 26)), my = p.Y(60);
    ctx.save(); ctx.translate(800, my); ctx.scale(m, m); ctx.translate(-800, -my); this.drawMatchup(ctx, my); ctx.restore();
    const bal = this.dealerView ? (s.player?.chips ?? 0) : this.balShown;
    const betNow = this.hands.length ? this.hands.reduce((t, x) => t + (x.showStack === false ? 0 : x.bet), 0) : (this.dealerView ? s.bet : this.pending);
    const cols = [[this.dealerView ? "PLAYER'S CHIPS" : "BALANCE", fmtMoney(Math.round(bal)), "#f6ecd2"], ["BET", fmtMoney(betNow || 0), "#f6ecd2"]];
    if (this.dealerView) cols.push(["HOUSE", (s.houseNet >= 0 ? "+" : "\u2212") + fmtMoney(Math.abs(s.houseNet)), s.houseNet >= 0 ? "#6ed282" : "#f06e64"]);
    cols.forEach(([label, value, color], i) => {
      const cx = (p.W / cols.length) * (i + 0.5);
      this.ptext(label, cx, 84, { size: 10, weight: "bold", color: "#c9a85a", shadow: null });
      this.ptext(value, cx, 100, { size: 16, weight: "bold", family: "num", color, maxW: p.W / cols.length - 8 });
    });

    // bottom band: what's happening, then the controls
    const top = P_TOP + this.T / p.u, bt = top + 4;
    const g = ctx.createLinearGradient(0, p.Y(top), 0, p.vy1);
    g.addColorStop(0, "#161310"); g.addColorStop(1, "#060607");
    ctx.fillStyle = g; ctx.fillRect(p.vx0 - 10, p.Y(top), p.vx1 - p.vx0 + 20, p.vy1 - p.Y(top) + 10);
    ctx.fillStyle = "rgba(233,196,106,0.6)"; ctx.fillRect(p.vx0 - 10, p.Y(top), p.vx1 - p.vx0 + 20, 1.5 * p.u);
    this.ptext(this.statusText(), p.W / 2, bt + 18, { size: 13.5, color: "#f3e6c6", maxW: p.W - 24 });
    const t = this.timer;
    if (t) {
      const secs = Math.max(0, Math.ceil((t.at - performance.now()) / 1000)), mine = t.who === this.role;
      this.ptext(`${mine ? "your turn" : "waiting"} · 0:${String(secs).padStart(2, "0")}`, p.W / 2, bt + 36, { size: 11, weight: "bold", family: "num", color: mine ? (secs <= 8 ? "#f06e64" : "#e9c46a") : "#8d8470", shadow: null });
    }
    const y0 = bt + 50, w = p.W - 24;
    if (this.dealerView) return this.drawDealerPortrait(p, y0, w);
    if (this.phase === "betting") this.drawBetPortrait(ctx, p, y0, w);
    else if (this.phase === "ready") this.pbtn({ id: "change", x: p.W / 2, y: y0 + 60, w, h: 50, label: "Change bet", icon: "undo", style: "dark", size: 16, iconSize: 18, fn: () => this.changeBet() });
    else if (this.phase === "player") this.drawActionsPortrait(p, y0, w);
  }

  drawBetPortrait(ctx, p, y0, w) {
    const a = this.app, r = this.rules, cap = this.cap, half = this.halfAmount(), allin = this.allInAmount();
    // the chips, one row across
    const denoms = this.rackDenoms(), step = w / denoms.length, d = Math.min(48, step - 8);
    denoms.forEach((dn, i) => {
      const x = p.X(12 + step * (i + 0.5)), y = p.Y(y0 + 28), id = "chip" + dn, ok = this.pending + dn <= cap, pressed = a.isPressed(id);
      ctx.save(); if (!ok) ctx.globalAlpha = 0.35;
      a.assets.chip(ctx, dn, x, y + (pressed ? 3 * p.u : 0), d * p.u);
      ctx.restore();
      a.hit({ id, x, y, w: step * p.u, h: 56 * p.u, enabled: ok, disabledTip: this.pending + dn > r.max_bet ? `Table maximum is ${fmtMoney(r.max_bet)}` : "Not enough chips", fn: () => this.onChip(dn) });
    });
    // half or max / all in / undo / clear / double / rebet
    const rb = this.rebetAmount(), items = [
      this.unlimited
        ? { id: "max", label: "HALF", style: "amber", wt: 1.5, en: half >= r.min_bet && this.pending !== half, fn: () => this.onMax(), tip: "Not enough chips" }
        : { id: "max", label: "MAX", style: "amber", wt: 1.5, en: this.wallet.balance >= r.max_bet && this.pending !== r.max_bet, fn: () => this.onMax(), tip: "Not enough chips for the table maximum" },
      { id: "allin", label: "ALL IN", style: "red", wt: 1.6, en: allin >= r.min_bet && this.pending !== allin, fn: () => this.onAllIn(), tip: "Not enough chips" },
      { id: "undo", icon: "undo", wt: 1, en: !!this.betChips.length, fn: () => this.onUndo(), tip: "Nothing to undo" },
      { id: "clear", icon: "close", wt: 1, en: this.pending > 0, fn: () => this.onClear(), tip: "No bet placed" },
      { id: "x2", icon: "x2", wt: 1, en: this.pending > 0 && this.pending * 2 <= cap, fn: () => this.onX2(), tip: "Can't double the bet" },
      { id: "rebet", label: "Rebet", wt: 1.7, en: rb >= r.min_bet && rb !== this.pending, fn: () => this.onRebet(), tip: "No previous bet" },
    ];
    const gap = 6, unit = (w - gap * (items.length - 1)) / items.reduce((t, it) => t + it.wt, 0);
    let x = 12;
    for (const it of items) {
      const bw = unit * it.wt;
      this.pbtn({ id: it.id, x: x + bw / 2, y: y0 + 80, w: bw, h: 40, label: it.label, icon: it.icon, iconSize: 17, style: it.style || "dark", size: 12.5, enabled: it.en, disabledTip: it.tip, fn: it.fn });
      x += bw + gap;
    }
    const direct = this.pending === 0 && rb >= r.min_bet;
    this.pbtn({ id: "deal", x: p.W / 2, y: y0 + 134, w, h: 50, label: this.dealLabel(direct), icon: direct ? null : "cards", style: "gold", size: 17, iconSize: 19, enabled: direct || this.pending >= r.min_bet, disabledTip: `Minimum bet is ${fmtMoney(r.min_bet)}`, fn: () => this.onDeal() });
  }

  drawActionsPortrait(p, y0, w) {
    const st = this.askInfo?.st;
    if (!st) return;
    const btn = (act, x, y, bw, bh, size) => {
      const [label, style, icon] = ACTION_INFO[act], [ok, why] = st[act];
      this.pbtn({ id: "act" + act, x, y, w: bw, h: bh, label, style, icon, size, iconSize: size + 2, enabled: ok, disabledTip: why, fn: () => this.onAction(act) });
    };
    const hints = this.app.store.settings.hints !== "off", hw = hints ? 78 : 0, big = (w - 8 - (hints ? hw + 8 : 0)) / 2;
    btn("hit", 12 + big / 2, y0 + 28, big, 50, 17);
    btn("stand", 12 + big * 1.5 + 8, y0 + 28, big, 50, 17);
    if (hints) this.pbtn({ id: "hint", x: 12 + w - hw / 2, y: y0 + 28, w: hw, h: 50, label: "Hint", icon: "hint", style: "ghost", size: 13, iconSize: 15, fn: () => this.onHint() });
    const third = (w - 16) / 3;
    ["double", "split", "surrender"].forEach((act, i) => btn(act, 12 + third / 2 + i * (third + 8), y0 + 88, third, 44, 14));
  }

  drawDealerPortrait(p, y0, w) {
    const s = this.s, r = s.round;
    const go = (label, icon) => this.pbtn({ id: "dgo", x: p.W / 2, y: y0 + 64, w, h: 58, label, icon, style: "gold", size: 18, iconSize: 20, fn: () => this.dealerPrimary() });
    if (s.phase === "ready") return go(`DEAL  ${fmtMoney(s.bet)}`, "cards");
    if (r && !r.over && r.gate && this.idle()) return go(r.gate === "reveal" ? "TURN OVER HOLE CARD" : "DRAW A CARD", r.gate === "reveal" ? "eye" : "plus");
    this.ptext("House rules: draw on 16 or less,", p.W / 2, y0 + 48, { size: 12.5, color: "#a99f88", shadow: null });
    this.ptext(`${this.rules.h17 ? "hit" : "stand on"} soft 17, stand on 17 or more`, p.W / 2, y0 + 68, { size: 12.5, color: "#a99f88", shadow: null });
  }

  /** The empty table, upright: the code and the invite link. */
  drawWaitingPortrait(ctx) {
    const s = this.s, p = this.px(), need = s.free[0] || "player", w = p.W - 32, h = 230, x = 16, y = P_TOP + (this.T / p.u - h) / 2;
    panel(ctx, p.X(x), p.Y(y), w * p.u, h * p.u, { r: 18 * p.u, fill: "rgba(12,14,17,0.95)", border: "rgba(233,196,106,0.7)", shadow: true });
    this.ptext(`Waiting for the ${need} to join`, p.W / 2, y + 32, { size: 18, weight: "bold", family: "display", color: "#f2d07a", maxW: w - 20 });
    this.ptext(s.room.split("").join(" "), p.W / 2, y + 88, { size: 46, weight: "bold", family: "num", color: "#f6ecd2" });
    this.ptext(`Tell them to open Play online, pick the ${need}`, p.W / 2, y + 132, { size: 12.5, color: "#bfb494", shadow: null, maxW: w - 20 });
    this.ptext("seat and enter this code.", p.W / 2, y + 150, { size: 12.5, color: "#bfb494", shadow: null, maxW: w - 20 });
    this.pbtn({ id: "w-copy", x: p.W / 2, y: y + 192, w: Math.min(240, w - 30), h: 44, label: "Copy invite link", icon: "plus", style: "gold", size: 15, iconSize: 17, fn: () => this.copyInvite() });
  }

  drawSprite(ctx, sp) {
    if (sp.t === "card" && sp.peek && sp.flip < 0.5) {                           // the dealer's own hole card: face up for them alone
      const a = this.app, st = a.store.settings;
      a.assets.card(ctx, sp.card.code, sp.x, sp.y, { flip: 1, scale: sp.scale, alpha: 0.82, back: st.card_back, fourColor: st.four_color });
      roundRect(ctx, sp.x - 46, sp.y + 50, 92, 20, 10); ctx.fillStyle = "rgba(10,12,14,0.85)"; ctx.fill();
      a.text("only you see this", sp.x, sp.y + 60, { size: 10.5, weight: "bold", color: "#e9c46a", shadow: null });
      return;
    }
    super.drawSprite(ctx, sp);
  }

  drawPlate(ctx, x, y, role, p, you) {
    const a = this.app, label = role === "dealer" ? "DEALER" : "PLAYER", name = p ? p.name : "waiting...";
    const w1 = a.measure(label, { size: 10.5, weight: "bold", family: "num" }) + 22, w2 = a.measure(name, { size: 15, weight: "bold" }) + 26;
    const extra = role === "player" && p ? a.measure(fmtMoney(p.chips), { size: 14, weight: "bold", family: "num" }) + 22 : 0;
    return { w: w1 + w2 + extra + (you ? 46 : 0), w1, w2, extra, label, name };
  }

  /** "DEALER Dee  vs  PLAYER Pat $100,000": both people at once, with a tag on you. */
  drawMatchup(ctx, y) {
    const a = this.app, s = this.s;
    const L = this.drawPlate(ctx, 0, 0, "dealer", s.dealer, this.role === "dealer"), R = this.drawPlate(ctx, 0, 0, "player", s.player, this.role === "player");
    const gap = 26, total = L.w + R.w + gap;
    let x = 800 - total / 2;
    for (const [role, P, plate] of [["dealer", s.dealer, L], ["player", s.player, R]]) {
      const you = this.role === role, col = role === "dealer" ? "#e9c46a" : "#6ed282";
      roundRect(ctx, x, y - 16, plate.w, 32, 16); ctx.fillStyle = "rgba(10,12,14,0.9)"; ctx.fill();
      ctx.strokeStyle = you ? col : "rgba(255,255,255,0.18)"; ctx.lineWidth = you ? 2 : 1.2; ctx.stroke();
      let cx = x + 12;
      if (P) { ctx.beginPath(); ctx.arc(cx, y, 4, 0, Math.PI * 2); ctx.fillStyle = P.online ? "#6ed282" : "#f06e64"; ctx.fill(); }
      cx += 8;
      a.text(plate.label, cx, y + 1, { size: 10.5, weight: "bold", family: "num", color: col, align: "left", shadow: null });
      cx += plate.w1 - 12;
      a.text(plate.name, cx, y + 1, { size: 15, weight: "bold", color: P ? "#f6ecd2" : "#8d8470", align: "left", shadow: null });
      cx += plate.w2 - 12;
      if (role === "player" && P) a.text(fmtMoney(Math.round(this.dealerView ? P.chips : (this.balShown ?? P.chips))), cx, y + 1, { size: 14, weight: "bold", family: "num", color: "#f3e8cc", align: "left", shadow: null });
      if (you) { roundRect(ctx, x + plate.w - 40, y - 10, 34, 20, 10); ctx.fillStyle = col; ctx.fill(); a.text("YOU", x + plate.w - 23, y + 1, { size: 10.5, weight: "bold", color: "#1b1405", shadow: null }); }
      x += plate.w + gap;
    }
    a.text("vs", 800 - total / 2 + L.w + gap / 2, y + 1, { size: 11, color: "#8d8470", shadow: null });
  }

  statusText() {
    const s = this.s, name = (r) => s[r]?.name || (r === "dealer" ? "the dealer" : "the player");
    if (performance.now() < this.holdUntil || !this.idle()) return this.status;
    if (this.link !== "open") return this.link === "reconnecting" ? "Reconnecting ..." : "Connecting ...";
    const r = s.round;
    if (s.phase === "waiting") return s.free.length ? `Waiting for the ${s.free[0]} to join` : "";
    if (this.dealerView) {
      if (s.phase === "betting") return `Waiting for ${name("player")} to bet`;
      if (s.phase === "ready") return `${name("player")} bet ${fmtMoney(s.bet)}. Deal when you're ready`;
      if (r && !r.over) return r.gate === "reveal" ? "Turn over your hole card" : r.gate === "draw" ? "You must draw a card" : `${name("player")} is deciding ...`;
      return "";
    }
    if (s.phase === "betting") return "Place your bet, then press PLACE BET";
    if (s.phase === "ready") return `Bet placed. Waiting for ${name("dealer")} to deal`;
    if (r && !r.over && r.wait === "dealer") return `${name("dealer")} is playing the hand ...`;
    return this.status;
  }

  drawTimer(ctx, x, y) {
    const t = this.timer;
    if (!t) return;
    const secs = Math.max(0, Math.ceil((t.at - performance.now()) / 1000)), mine = t.who === this.role;
    this.app.text(`${mine ? "your turn" : "waiting"} · 0:${String(secs).padStart(2, "0")}`, x, y, { size: 12, weight: "bold", family: "num", color: mine ? (secs <= 8 ? "#f06e64" : "#e9c46a") : "#8d8470", shadow: null });
  }

  drawHud(ctx) {
    const a = this.app, h = this.hud(), k = h.k, s = this.s, st = a.store.settings;
    if (!s) return;
    const g = ctx.createLinearGradient(0, h.barTop, 0, h.vy1);
    g.addColorStop(0, "rgba(22,19,16,0.94)"); g.addColorStop(1, "rgba(6,6,7,0.96)");
    ctx.fillStyle = g; ctx.fillRect(h.vx0 - 20, h.barTop, h.vx1 - h.vx0 + 40, h.barH + 20);
    ctx.fillStyle = "rgba(233,196,106,0.6)"; ctx.fillRect(h.vx0 - 20, h.barTop, h.vx1 - h.vx0 + 40, 2);

    const kt = Math.max(k, Math.min(a.touchK, 2.1)), ty = 8 + 21 * kt, rx = h.vx1 - 16 - 22 * kt;
    button(a, { id: "leave", x: h.vx0 + 16 + 59 * kt, y: ty, w: 118 * kt, h: 42 * kt, label: "Leave", icon: "back", style: "ghost", size: 15 * kt, iconSize: 18 * kt, fn: () => this.run(() => this.onMenu()) });
    button(a, { id: "sound", x: rx, y: ty, w: 44 * kt, h: 42 * kt, icon: st.muted ? "mute" : "sound", style: "ghost", iconSize: 22 * kt, fn: () => a.toggleMute() });
    if (s.free.length) button(a, { id: "invite", x: rx - 52 * kt - 76 * kt, y: ty, w: 152 * kt, h: 42 * kt, label: "Invite", icon: "plus", style: "ghost", size: 15 * kt, iconSize: 18 * kt, fn: () => this.copyInvite() });
    if (!this.dealerView) a.text(this.rules.short(), 800, 70, { size: 11.5, family: "num", color: "#d9c99e" });
    const ms = Math.min(Math.max(k, 1), 1.5), my = 106 + (ms - 1) * 16;
    ctx.save(); ctx.translate(800, my); ctx.scale(ms, ms); ctx.translate(-800, -my);
    this.drawMatchup(ctx, my);
    ctx.restore();

    // readouts, to the right of the leave button
    const bx = Math.max(h.vx0 + 16 + 118 * kt + 30, 235);
    const bal = this.dealerView ? (s.player?.chips ?? 0) : this.balShown;
    const betNow = this.hands.length ? this.hands.reduce((t, x) => t + (x.showStack === false ? 0 : x.bet), 0) : (this.dealerView ? s.bet : this.pending);
    const bt = bx + Math.max(150 * k, a.measure(fmtMoney(Math.round(bal)), { size: 26 * k, weight: "bold", family: "num" }) + 34);
    a.text(this.dealerView ? "PLAYER'S CHIPS" : "BALANCE", bx, 14 + 7 * k, { size: 12 * k, weight: "bold", color: "#c9a85a", align: "left", shadow: null });
    a.text(fmtMoney(Math.round(bal)), bx, 14 + 28 * k, { size: 26 * k, weight: "bold", family: "num", color: "#f6ecd2", align: "left" });
    a.text("BET", bt, 14 + 7 * k, { size: 12 * k, weight: "bold", color: "#c9a85a", align: "left", shadow: null });
    a.text(fmtMoney(betNow || 0), bt, 14 + 28 * k, { size: 26 * k, weight: "bold", family: "num", color: "#f6ecd2", align: "left" });
    if (this.dealerView) {                                       // the dealer is the house: how it is doing against this player
      const ht = bt + Math.max(120 * k, a.measure(fmtMoney(betNow || 0), { size: 26 * k, weight: "bold", family: "num" }) + 34), up = s.houseNet >= 0;
      a.text("HOUSE", ht, 14 + 7 * k, { size: 12 * k, weight: "bold", color: "#c9a85a", align: "left", shadow: null });
      a.text((up ? "+" : "\u2212") + fmtMoney(Math.abs(s.houseNet)), ht, 14 + 28 * k, { size: 26 * k, weight: "bold", family: "num", color: up ? "#6ed282" : "#f06e64", align: "left" });
    }

    const sx = Math.max(h.vx0 + 20, 430), sy = h.barTop - 19 * Math.min(k, 1.3);
    a.text(this.statusText(), sx, sy, { size: 15.5 * Math.min(k, 1.3), color: "#f3e6c6" });
    this.drawTimer(ctx, sx, sy - 22 * Math.min(k, 1.3));

    if (this.dealerView) return this.drawDealerRow(ctx, h);
    if (this.phase === "betting") this.drawBetRow(ctx, h);
    else if (this.phase === "ready") {
      button(a, { id: "change", x: 800, y: h.rowY, w: 300 * k, h: 54 * k, label: "Change bet", icon: "undo", style: "dark", size: 18 * k, iconSize: 20 * k, keycap: "C", fn: () => this.changeBet() });
    } else if (this.phase === "player") this.drawActionRow(ctx, h);
  }

  drawDealerRow(ctx, h) {
    const a = this.app, k = h.k, s = this.s, r = s.round, y = h.rowY;
    const go = (label, icon) => button(a, { id: "dgo", x: 800, y, w: 420 * k, h: 62 * k, label, icon, style: "gold", size: 22 * k, iconSize: 24 * k, keycap: "Space", fn: () => this.dealerPrimary() });
    if (s.phase === "ready") go(`DEAL  ${fmtMoney(s.bet)}`, "cards");
    else if (r && !r.over && r.gate && this.idle()) go(r.gate === "reveal" ? "TURN OVER HOLE CARD" : "DRAW A CARD", r.gate === "reveal" ? "eye" : "plus");
    else {
      const rule = `House rules: draw on 16 or less, ${this.rules.h17 ? "hit" : "stand on"} soft 17, stand on 17 or more`;
      a.text(rule, 800, y, { size: 14 * Math.min(k, 1.2), color: "#a99f88", shadow: null });
    }
  }

  drawActionRow(ctx, h) {
    const a = this.app, k = h.k, y = h.rowY, st = this.askInfo?.st, hints = a.store.settings.hints;
    if (!st) return;
    ACTIONS.forEach((act, i) => {
      const [label, style, icon, key] = ACTION_INFO[act], [ok, why] = st[act];
      button(a, { id: "act" + act, x: 800 + (i - 2) * 162 * k, y, w: 152 * k, h: 56 * k, label, style, icon, size: 18 * k, iconSize: 22 * k, keycap: key.toUpperCase(), enabled: ok, disabledTip: why, fn: () => this.onAction(act) });
    });
    if (hints !== "off") button(a, { id: "hint", x: h.vx1 - 16 - 75 * k, y, w: 150 * k, h: 50 * k, label: "Hint", icon: "hint", style: "ghost", size: 16 * k, iconSize: 20 * k, keycap: "T", fn: () => this.onHint() });
  }

  drawCoach(ctx) {
    if (!this.coachOpen || !this.advice || this.phase !== "player" || !this.askInfo) return;
    if (this.portrait) return this.drawCoachPortrait(ctx);
    const a = this.app, adv = this.advice, h = this.hud(), k = Math.min(h.k, 1.3);
    const hand = this.hands[this.askInfo.hand], up = this.dealer.cards[0]?.card;
    if (!hand || !up) return;
    const line = explain(hand.cards.map((c) => c.card), up, adv.ideal, this.strategy);
    const w = 400 * k, x = Math.max(h.vx0 + 20, 20) + w / 2 + 10, size = 15.5 * k, bodyH = a.paragraph(line, 0, -9999, w - 40 * k, { size });
    const ph = 86 * k + bodyH, y = this.geo.playerY - ph / 2;
    panel(ctx, x - w / 2, y - ph / 2, w, ph, { r: 16, fill: "rgba(14,16,20,0.95)", border: "rgba(233,196,106,0.7)", shadow: true });
    a.text("BASIC STRATEGY SAYS", x - w / 2 + 20 * k, y - ph / 2 + 22 * k, { size: 11.5 * k, weight: "bold", color: "#c9a85a", align: "left", shadow: null });
    a.text(ACTION_LABEL[adv.ideal].toUpperCase(), x - w / 2 + 20 * k, y - ph / 2 + 50 * k, { size: 26 * k, weight: "bold", family: "display", color: "#f2d07a", align: "left", shadow: null });
    a.paragraph(line, x - w / 2 + 20 * k, y - ph / 2 + 74 * k, w - 40 * k, { size, color: "#ece4d2", align: "left" });
  }

  drawCoachPortrait(ctx) {
    const a = this.app, adv = this.advice, p = this.px(), hand = this.hands[this.askInfo.hand], up = this.dealer.cards[0]?.card;
    if (!hand || !up) return;
    const line = explain(hand.cards.map((c) => c.card), up, adv.ideal, this.strategy), w = p.W - 24, size = 13 * p.u;
    const bodyH = a.paragraph(line, 0, -9999, (w - 28) * p.u, { size }) / p.u, h = 64 + bodyH, y = P_TOP + this.T / p.u - h - 8;
    panel(ctx, p.X(12), p.Y(y), w * p.u, h * p.u, { r: 14 * p.u, fill: "rgba(14,16,20,0.96)", border: "rgba(233,196,106,0.7)", shadow: true });
    this.ptext("BASIC STRATEGY SAYS", 26, y + 18, { size: 10.5, weight: "bold", color: "#c9a85a", align: "left", shadow: null });
    this.ptext(ACTION_LABEL[adv.ideal].toUpperCase(), 26, y + 40, { size: 20, weight: "bold", family: "display", color: "#f2d07a", align: "left", shadow: null });
    a.paragraph(line, p.X(26), p.Y(y + 56), (w - 28) * p.u, { size, color: "#ece4d2", align: "left" });
  }

  /** The table is empty: how to get the other person in. */
  drawWaiting(ctx) {
    const a = this.app, s = this.s, k = Math.min(Math.max(a.touch ? 1.15 : 1, a.touchK * 0.8), 1.7), w = 640 * k, hh = 250 * k, y = 430;
    panel(ctx, 800 - w / 2, y - hh / 2, w, hh, { r: 20, fill: "rgba(12,14,17,0.93)", border: "rgba(233,196,106,0.7)", shadow: true });
    const need = s.free[0] || "player";
    a.text(`Waiting for the ${need} to join`, 800, y - hh / 2 + 36 * k, { size: 22 * k, weight: "bold", family: "display", color: "#f2d07a" });
    a.text(s.room.split("").join("  "), 800, y - 6 * k, { size: 70 * k, weight: "bold", family: "num", color: "#f6ecd2", shadowOff: 4 });
    a.text("Tell them to open Play online, pick the " + need + " seat and enter this code.", 800, y + 52 * k, { size: 14 * k, color: "#bfb494", shadow: null });
    button(a, { id: "w-copy", x: 800, y: y + 98 * k, w: 230 * k, h: 46 * k, label: "Copy invite link", icon: "plus", style: "gold", size: 16 * k, iconSize: 18 * k, fn: () => this.copyInvite() });
  }
}
void Card;
