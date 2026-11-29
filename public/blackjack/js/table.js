// The table: betting, the round (driven by the verified engine generator), and
// the HUD. The felt, cards and chips live in the 1600x900 design space; the HUD
// is laid out from the visible window so it stays balanced on any screen.
import { ease, Cancelled, roundRect, panel, button } from "./core.js";
import { Round, Shoe, Wallet, totalText, fmtMoney, chipBreakdown, rackWindow, CHIP_LADDER, CHIP_LADDER_DESC, NO_LIMIT, MAX_AMOUNT } from "./engine.js";
import { Strategy, explain, ACTION_LABEL } from "./strategy.js";
import { Rig } from "./luck.js";

const DEALER_Y = 205, PLAYER_Y = 590, BET_Y = 728, INS = [800, 430], CARD_H = 151, CHIP_D = 60;
const SHOE = [1396, 138], DISCARD = [160, 132];
/** Where things sit. The online dealer's screen swaps these for a mirrored set (online.js). */
export const GEO = { dealerY: DEALER_Y, playerY: PLAYER_Y, betY: BET_Y, shoe: SHOE, discard: DISCARD, s: 1 };
const HAND_X = { 1: [800], 2: [588, 1012], 3: [448, 800, 1152], 4: [334, 645, 955, 1266] };
const ACTION_INFO = {
  hit: ["Hit", "green", "plus", "h"], stand: ["Stand", "red", "stand", "s"], double: ["Double", "amber", "double", "d"],
  split: ["Split", "purple", "split", "p"], surrender: ["Surrender", "slate", "flag", "r"],
};
const ACTIONS = ["hit", "stand", "double", "split", "surrender"];
// Upright on a phone: the middle of the table, zoomed in, with real-pixel bands above (menu and
// numbers) and below (status and the controls). Online blackjack frames its own the same way.
const U_TOP = 96, U_HUD = 228, U_TABLE = 740, U_WIDTH = 700;   // css px, css px, design units, design units
const U_HANDS = { 1: [800], 2: [630, 970], 3: [540, 800, 1060], 4: [515, 705, 895, 1085] };
export const RESULT = {
  blackjack: ["BLACKJACK", "#ffcd50"], win: ["WIN", "#6ed282"], push: ["PUSH", "#c9c2ae"], lose: ["LOSE", "#f06e64"],
  bust: ["BUST", "#f06e64"], surrender: ["SURRENDER", "#aab4c4"], even_money: ["EVEN MONEY", "#6ed282"],
};

export class TableScene {
  constructor(app) {
    this.app = app; this.name = "table"; this.alive = true;
    const st = app.store, sess = app.session;
    this.rules = st.rules();
    this.strategy = new Strategy(this.rules);
    this.wallet = new Wallet(st.bankroll);
    const key = `${this.rules.decks}/${this.rules.penetration}`;
    if (!sess.shoe || sess.shoeKey !== key) { sess.shoe = new Shoe(this.rules.decks, this.rules.penetration); sess.shoeKey = key; sess.rc = 0; sess.discards = 0; sess.freshShoe = true; }
    this.geo = GEO;
    this.shoe = sess.shoe;
    this.shoe.rig = null;
    this.pending = 0; this.betChips = [];
    this.phase = "betting";
    this.round = null; this.gen = null; this.parkedAsk = null; this.askResolve = null;
    this.hands = []; this.dealer = { cards: [] };
    this.sprites = []; this.z = 1;
    this.balShown = this.wallet.balance;
    this.status = ""; this.advice = null; this.coachOpen = false; this.decisions = [0, 0];
    this.activeHand = -1; this.insAmount = 0; this.leftovers = false; this.confetti = [];
  }

  start() {
    const a = this.app, restore = a.session.pendingChips;
    delete a.session.pendingChips;
    if (restore) for (const d of restore) if (this.pending + d <= Math.min(this.wallet.balance, this.rules.max_bet)) { this.pending += d; this.betChips.push(d); }
    this.balShown = this.wallet.balance - this.pending;
    this.setStatus("Tap the chips to place a bet, then press DEAL");
    if (a.store.loadWarning) { a.toast(a.store.loadWarning, "bad", 4); a.store.loadWarning = null; }
    if (this.wallet.balance < this.rules.min_bet) this.run(() => this.brokeFlow());
  }
  onDestroy() { this.alive = false; }

  // ------------------------------------------------------------ async helpers
  async tw(dur, fn, easing = ease.outCubic, clock = "game") { await this.app.tween(dur, fn, easing, clock, this); if (!this.alive) throw new Cancelled(); }
  async wait(sec, clock = "game") { await this.app.wait(sec, clock); if (!this.alive) throw new Cancelled(); }
  async modal(m) { const v = await this.app.openModal(m); if (!this.alive) throw new Cancelled(); return v; }
  run(fn) {
    return fn().catch((e) => {
      if (e instanceof Cancelled) return;
      console.error(e);
      this.recover();
    });
  }
  setStatus(t) { this.status = t; this.app.invalidate(); }
  get cap() { return Math.min(this.wallet.balance, this.rules.max_bet, MAX_AMOUNT); }

  // ------------------------------------------------------------ layout
  /**
   * A phone held sideways: zoom onto the band of the table that matters (the dealer's cards
   * down to the bet circle), so the cards, chips and felt grow along with the buttons instead
   * of sitting small between them. The felt picture moves with it; nothing is re-laid out.
   */
  fit(W, H, cssW, cssH) {
    this.portrait = cssH > cssW * 1.15 && cssW < 700;
    if (this.portrait) {
      this.cropped = false;
      const k = W / cssW, tableCss = Math.max(160, cssH - U_TOP - U_HUD);
      const S = Math.min(W / U_WIDTH, (tableCss * k) / U_TABLE), u = k / S, T = tableCss * u;
      this.u = u; this.T = T;
      this.geo = { dealerY: 205, playerY: T - 70 - 180, betY: T - 70, shoe: [1300, 125], discard: [260, 205], s: 1 };
      return { S, ox: W / 2 - 800 * S, oy: U_TOP * k };
    }
    this.geo = GEO;
    this.cropped = this.app.touch && cssH < 520 && cssW > cssH;
    if (!this.cropped) return null;
    const y0 = 118, y1 = 890, S = Math.min(H / (y1 - y0), W / 1640);
    return { S, ox: W / 2 - 800 * S, oy: H / 2 - ((y0 + y1) / 2) * S };
  }
  k() {
    const [vx0, , vx1] = this.app.view;
    // zoomed in on a phone, the bar keeps the laptop's proportion to the cards (and still clears the bet circle)
    return Math.max(1, Math.min(this.cropped ? 1.35 : this.app.touch ? 1.5 : 1.25, (vx1 - vx0 - 30) / 1076));
  }
  hud() {
    const [vx0, vy0, vx1, vy1] = this.app.view, k = this.k(), barH = 70 * k + 26;
    return { vx0, vy0, vx1, vy1, k, barH, barTop: vy1 - barH, rowY: vy1 - barH / 2 + 3 };
  }
  /** x positions of the betting row, left to right, centred on the window. */
  row(h) {
    const k = h.k, g = 14 * k, total = (128 + 420 + 156 + 120 + 196) * k + 4 * g;
    let x = 800 - total / 2;
    const out = { maxX: x + 64 * k };
    x += 128 * k + g; out.chip0 = x;
    x += 420 * k + g; out.small0 = x;
    x += 156 * k + g - 6 * k; out.rebetX = x + 60 * k;
    x += 120 * k + g; out.dealX = x + 98 * k;
    return out;
  }
  /** Six chips that follow the balance (engine.js rackWindow); a table limit can still hide the big ones. */
  rackDenoms() {
    const win = rackWindow(this.wallet.balance).filter((d) => d <= this.rules.max_bet);
    return win.length >= 3 ? win : CHIP_LADDER.filter((d) => d <= this.rules.max_bet).slice(-6);
  }
  get unlimited() { return this.rules.max_bet >= NO_LIMIT / 2; }
  halfAmount() { return Math.floor(this.cap / 2 / 100) * 100; }
  rackX(i, h) { return this.row(h).chip0 + (i + 0.5) * 70 * h.k; }

  cardXY(cx, y, i, n, multi) { const step = n > 2 && multi ? 30 : 42; return [cx + (i - (n - 1) / 2) * step, y]; }
  handCenters() { return (this.portrait ? U_HANDS : HAND_X)[Math.max(1, Math.min(4, this.hands.length))]; }
  actionStatusNow() { return this.round?.actionStatus(this.activeHand); }
  statusText() { return this.status; }

  // ------------------------------------------------------------ sprites
  newCard(card, x, y, faceUp, extra = {}) {
    const s = { t: "card", card, x, y, flip: faceUp ? 1 : 0, faceUp, scale: 1, rotated: false, alpha: 1, z: this.z++, ...extra };
    this.sprites.push(s);
    return s;
  }
  moveTo(s, x, y, dur, easing = ease.outCubic, clock = "game") {
    const x0 = s.x, y0 = s.y;
    return this.tw(dur, (t) => { s.x = x0 + (x - x0) * t; s.y = y0 + (y - y0) * t; }, easing, clock);
  }
  remove(s) { this.sprites = this.sprites.filter((x) => x !== s); this.app.invalidate(); }

  // ------------------------------------------------------------ betting
  balTarget() { return this.wallet.balance - this.pending; }
  syncBalance() { this.balShown = this.balTarget(); this.app.invalidate(); }

  onChip(denom) {
    if (this.phase !== "betting") return;
    const a = this.app;
    if (this.pending + denom > this.cap) {
      a.sound.play("deny"); a.toast(this.pending + denom > this.rules.max_bet ? "Table maximum reached" : "Not enough chips", "bad", 1.4); return;
    }
    this.beginNewBet();
    this.pending += denom; this.betChips.push(denom);
    a.sound.play("chip", 0.9);
    const h = this.hud(), from = this.portrait && this.rackAt?.[denom];
    const f = { t: "chip", denom, x: from ? from[0] : this.rackX(this.rackDenoms().indexOf(denom), h), y: from ? from[1] : h.rowY, z: 9999 };
    this.sprites.push(f);
    this.run(async () => { await this.moveTo(f, 800, BET_Y - 4, 0.2, ease.outCubic, "ui"); this.remove(f); });
    this.syncBalance();
  }
  onUndo() { if (this.phase !== "betting" || !this.betChips.length) return; this.pending -= this.betChips.pop(); this.app.sound.play("chip", 0.6); this.syncBalance(); }
  onClear() { if (this.phase !== "betting" || !this.pending) return; this.pending = 0; this.betChips = []; this.app.sound.play("chips_stack", 0.7); this.syncBalance(); }
  onX2() {
    if (this.phase !== "betting" || !this.pending) return;
    if (this.pending * 2 > this.cap) { this.app.sound.play("deny"); return; }
    this.betChips.push(this.pending); this.pending *= 2; this.app.sound.play("chips_stack", 0.8); this.syncBalance();
  }
  setBet(amt, big = false) {
    if (amt < this.rules.min_bet) { this.app.sound.play("deny"); return; }
    this.beginNewBet();
    this.pending = amt; this.betChips = [amt];
    this.app.sound.play("chips_stack", big ? 1 : 0.8);
    this.syncBalance();
  }
  dealLabel(direct) { return direct ? "REBET & DEAL" : "DEAL"; }
  rebetAmount() { return Math.floor(Math.min(this.app.store.lastBet, this.cap) / 100) * 100; }
  onRebet() { if (this.phase === "betting") this.setBet(this.rebetAmount()); }
  onMax() {
    if (this.phase !== "betting") return;
    if (this.unlimited) { this.setBet(this.halfAmount()); return; }          // no table limit: half your balance
    if (this.wallet.balance < this.rules.max_bet) { this.app.sound.play("deny"); this.app.toast("Not enough chips for the table maximum - try ALL IN", "bad", 1.6); return; }
    this.setBet(this.rules.max_bet);
  }
  allInAmount() { return Math.floor(this.cap / 100) * 100; }
  onAllIn() {
    if (this.phase !== "betting") return;
    const bal = this.wallet.balance, amt = this.allInAmount();
    if (amt >= this.rules.min_bet && bal > this.rules.max_bet) this.app.toast(`Table maximum caps your all-in at ${fmtMoney(this.rules.max_bet)}`, "info", 1.8);
    this.setBet(amt, true);
  }
  onDeal() {
    if (this.phase !== "betting") return;
    const a = this.app, r = this.rules;
    if (!this.pending && a.store.lastBet) this.onRebet();
    if (this.pending < r.min_bet) { a.sound.play("deny"); a.toast(`Minimum bet is ${fmtMoney(r.min_bet)}`, "bad", 1.6); return; }
    if (this.pending > this.wallet.balance) { a.sound.play("deny"); return; }
    const bet = this.pending;
    this.pending = 0; this.betChips = [];
    a.store.lastBet = bet;
    this.phase = "busy";
    this.run(() => this.playRound(bet));
  }
  beginNewBet() { if (this.leftovers) this.sweep(); }

  // ------------------------------------------------------------ sweep / shuffle
  sweep() {
    if (!this.leftovers) return;
    this.leftovers = false;
    const cards = this.sprites.filter((s) => s.t === "card"), s0 = this.app.session;
    this.sprites = this.sprites.filter((s) => s.t === "card");
    this.hands = []; this.dealer = { cards: [] }; this.insAmount = 0; this.advice = null; this.activeHand = -1;
    this.app.sound.play("card_place", 0.8);
    this.run(async () => {
      await Promise.all(cards.map(async (c, i) => {
        await this.app.wait(0.025 * i, "ui");
        await this.moveTo(c, this.geo.discard[0], this.geo.discard[1], 0.38, ease.inOutCubic);
        c.flip = 0; c.faceUp = false;
        this.remove(c);
      }));
      s0.discards = (s0.discards || 0) + cards.length;
    });
  }
  async maybeShuffle() {
    const a = this.app, s0 = a.session, fresh = s0.freshShoe;
    s0.freshShoe = false;
    if (!(this.shoe.needsShuffle || fresh)) return;
    this.setStatus("Shuffling the shoe...");
    a.sound.play("shuffle");
    await this.wait(0.9, "ui");
    if (this.shoe.needsShuffle) this.shoe.shuffle();
    s0.discards = 0; s0.rc = 0;
    const burn = this.shoe.burn();
    s0.rc += burn.hilo;
    const c = this.newCard(burn, this.geo.shoe[0], this.geo.shoe[1], false);
    await this.moveTo(c, this.geo.discard[0], this.geo.discard[1], 0.35);
    this.remove(c);
    s0.discards = 1;
  }

  // ------------------------------------------------------------ the round
  async playRound(bet) {
    if (this.leftovers) this.sweep();
    await this.wait(0.05, "ui");
    await this.maybeShuffle();
    const wr = this.app.store.settings.win_rate;      // "normal" is a fair shuffle; a number stacks some rounds (luck.js)
    this.shoe.rig = null;
    if (typeof wr === "number") { const rig = new Rig(wr, this.app.store.luck); if (rig.decide()) this.shoe.rig = rig; }
    this.round = new Round(this.rules, this.shoe, this.wallet, bet);
    this.gen = this.round.play();
    this.decisions = [0, 0];
    this.hands = [{ cards: [], bet, badge: null, result: null, showStack: true }];
    this.dealer = { cards: [] };
    this.leftovers = true;
    this.balShown = this.wallet.balance;
    let send;
    for (;;) {
      const r = this.gen.next(send);
      if (r.done) break;
      const e = r.value;
      if (e.isAsk) { this.parkedAsk = e; send = await this.answer(e); this.parkedAsk = null; }
      else { await this.onEvent(e); send = undefined; }
    }
    this.gen = null;
    await this.finishRound();
  }

  async answer(e) {
    const fmt = fmtMoney;
    if (e.kind === "even_money") {
      return this.modal({ title: "Even money?", body: `You have Blackjack and the dealer shows an Ace. Take ${fmt(e.amount)} now, guaranteed, instead of risking a push?`,
        buttons: [{ label: "Take even money", style: "gold", value: true }, { label: "No thanks", style: "dark", value: false }], default: true, cancel: false, keys: { y: true, n: false } });
    }
    if (e.kind === "insurance") {
      return this.modal({ title: "Insurance?", body: `The dealer shows an Ace. Insurance costs ${fmt(e.cost)} (half your bet) and pays 2 to 1 if the dealer has Blackjack.`,
        buttons: [{ label: `Insure  ${fmt(e.cost)}`, style: "gold", value: !!e.canAfford }, { label: "No thanks", style: "dark", value: false }], default: false, cancel: false, keys: { y: !!e.canAfford, n: false } });
    }
    return this.askAction(e);
  }

  async askAction(e) {
    const rnd = this.round, h = rnd.hands[e.hand], hint = this.app.store.settings.hints;
    this.phase = "player"; this.activeHand = e.hand;
    this.advice = this.strategy.advise(rnd, e.hand);
    this.coachOpen = hint === "coach";
    const up = rnd.dealer[0];
    this.setStatus(`Your move: ${totalText(h.cards)} vs dealer ${up.value === 1 ? "A" : up.value}`);
    const act = await new Promise((resolve) => { this.askResolve = resolve; });
    this.askResolve = null;
    if (!this.alive) throw new Cancelled();
    this.decisions[0]++;
    if (act === this.advice.action) this.decisions[1]++;
    else if (hint === "coach") this.app.toast(`Basic strategy says: ${ACTION_LABEL[this.advice.action]}`, "info", 2.2);
    this.phase = "busy"; this.coachOpen = false;
    return act;
  }
  onAction(a) {
    if (this.phase !== "player" || !this.askResolve) return;
    const st = this.round.actionStatus(this.activeHand)[a];
    if (!st || !st[0]) { this.app.sound.play("deny"); if (st) this.app.toast(st[1], "bad", 1.6); return; }
    this.app.sound.play("click", 0.6);
    this.askResolve(a);
  }
  onHint() {
    if (this.phase !== "player" || !this.advice) return;
    this.coachOpen = !this.coachOpen;
    this.app.invalidate();
  }

  // ------------------------------------------------------------ events
  handState(i) { return this.hands[i]; }
  group(e) { return e.to === "dealer" ? this.dealer : this.hands[e.hand]; }

  relayout(isDealer, i, except = null, dur = 0.18) {
    const g = isDealer ? this.dealer : this.hands[i], n = g.cards.length;
    const cx = isDealer ? 800 : this.handCenters()[i], y = isDealer ? this.geo.dealerY : this.geo.playerY;
    g.cards.forEach((s, k) => {
      if (s === except) return;
      const [tx, ty] = this.cardXY(cx, y, k, n, !isDealer && this.hands.length > 2);
      const x0 = s.x, y0 = s.y;
      this.run(() => this.tw(dur, (t) => { s.x = x0 + (tx - x0) * t; s.y = y0 + (ty - y0) * t; }));
    });
  }

  async dealCard(e) {
    const a = this.app, isDealer = e.to === "dealer", g = this.group(e);
    const s = this.newCard(e.card, this.geo.shoe[0], this.geo.shoe[1], false, { scale: 0.8, rotated: !!e.rotated });
    g.cards.push(s);
    this.relayout(isDealer, e.hand, s);
    const n = g.cards.length, cx = isDealer ? 800 : this.handCenters()[e.hand], y = isDealer ? this.geo.dealerY : this.geo.playerY;
    const [tx, ty] = this.cardXY(cx, y, n - 1, n, !isDealer && this.hands.length > 2);
    a.sound.play("card_deal", 0.8, 0.03);
    const x0 = s.x, y0 = s.y;
    await this.tw(0.3, (t) => { s.x = x0 + (tx - x0) * t; s.y = y0 + (ty - y0) * t; s.scale = 0.8 + 0.2 * t; if (e.faceUp) s.flip = Math.max(0, (t - 0.3) / 0.7); });
    s.flip = e.faceUp ? 1 : 0; s.faceUp = e.faceUp;
    if (e.faceUp) a.session.rc = (a.session.rc || 0) + e.card.hilo;
    await this.wait(0.06);
  }

  async revealHole(card) {
    const s = this.dealer.cards[1];
    this.app.sound.play("card_flip", 0.8);
    await this.tw(0.3, (t) => { s.flip = t; });
    s.faceUp = true;
    this.app.session.rc = (this.app.session.rc || 0) + card.hilo;
    await this.wait(0.1);
  }

  banner(text, color, dur = 1.3) {
    const b = { t: "banner", text, color, age: 0, dur, z: 99999 };
    this.sprites.push(b);
    this.run(async () => { await this.tw(dur, (t) => { b.age = t; }, ease.linear, "ui"); this.remove(b); });
  }

  async onEvent(e) {
    const a = this.app, snd = a.sound, rnd = this.round;
    switch (e.kind) {
      case "bet": snd.play("chips_stack", 0.8); this.setStatus(""); this.balShown = this.wallet.balance; break;
      case "shuffle": this.setStatus("The shoe ran out - reshuffling"); a.session.rc = 0; break;
      case "deal": await this.dealCard(e); break;
      case "dealt": await this.wait(0.12); break;
      case "even_money": a.toast("Even money - paid 1 to 1", "good", 1.8); break;
      case "insurance": this.insAmount = e.amount; snd.play("chips_stack", 0.7); break;
      case "peek": this.setStatus("Dealer checks the hole card..."); await this.wait(0.7); break;
      case "insurance_lost": a.toast("Insurance lost", "info", 1.5); this.insAmount = 0; break;
      case "reveal": await this.revealHole(e.card); break;
      case "dealer_blackjack": this.banner("DEALER BLACKJACK", "#f06e64"); await this.wait(0.7); break;
      case "blackjack": this.banner("BLACKJACK!", "#ffcd50"); snd.play("blackjack", 0.9); this.burst(); await this.wait(0.6); break;
      case "turn": this.activeHand = e.hand; break;
      case "hit": break;
      case "stand": if (e.auto && e.reason === "21") { a.toast("21!", "gold", 0.9); } break;
      case "double": {
        const h = this.hands[e.hand];
        h.bet += e.amount; snd.play("chips_stack", 0.8);
        break;
      }
      case "split": {
        const from = this.hands[e.hand], moved = from.cards.pop();
        this.hands.splice(e.newHand, 0, { cards: [moved], bet: e.amount, badge: null, result: null, showStack: true });
        snd.play("chips_stack", 0.8);
        for (let i = 0; i < this.hands.length; i++) this.relayout(false, i, null, 0.3);
        await this.wait(0.3);
        break;
      }
      case "bust": snd.play("bust", 0.8); this.banner("BUST", "#f06e64", 0.9); await this.wait(0.45); break;
      case "surrender": a.toast("Surrendered - half your bet returned", "info", 1.8); break;
      case "dealer_turn": this.activeHand = -1; this.setStatus("Dealer's turn"); await this.wait(0.2); break;
      case "dealer_done": await this.wait(0.25); break;
      case "settle": await this.settle(e); break;
      default: break;
    }
    void rnd;
  }

  async settle(e) {
    const a = this.app, snd = a.sound, rnd = this.round;
    this.activeHand = -1;
    let anyWin = false, anyLose = false, anyPush = false, big = false;
    for (const [i, result, bet, payout] of e.results) {
      const h = this.hands[i];
      if (!h) continue;
      const net = payout - bet, [label, color] = RESULT[result] || ["", "#fff"];
      h.result = { label: net > 0 ? `${label} ${fmtMoney(net, true)}` : net < 0 && result !== "bust" && result !== "lose" ? `${label} ${fmtMoney(net)}` : label, color };
      if (net > 0) { anyWin = true; if (net >= bet * 1.5) big = true; } else if (net < 0) anyLose = true; else anyPush = true;
    }
    if (e.insurance && e.insurancePayout) a.toast(`Insurance paid ${fmtMoney(e.insurancePayout - e.insurance, true)}`, "good", 2);
    if (anyWin && !rnd.hands.every((h) => h.result === "blackjack")) snd.play("win", 0.85);
    else if (!anyWin && anyLose) snd.play("lose", 0.7);
    else if (anyPush && !anyWin) snd.play("push", 0.7);
    if (big || (anyWin && rnd.net >= rnd.initialBet * 2)) this.burst();
    const net = rnd.net;
    this.setStatus(net > 0 ? `You won ${fmtMoney(net)}` : net < 0 ? `You lost ${fmtMoney(-net)}` : "Push - your bet is returned");
    await this.wait(0.9, "ui");
    // chips go to the balance (or to the house)
    const h0 = this.hud();
    snd.play(net > 0 ? "chips_payout" : "chips_stack", 0.8);
    const flights = [];
    for (const [i, result, bet, payout] of e.results) {
      const h = this.hands[i];
      if (!h) continue;
      h.showStack = false;
      const f = { t: "stack", amount: bet, x: this.handCenters()[i], y: this.geo.betY, z: 9000 };
      this.sprites.push(f);
      const toBalance = payout > 0;
      flights.push(this.run(async () => { const [bx, by] = this.portrait ? [this.px().X(this.px().W / 4), this.px().Y(toBalance ? 70 : -40)] : [250, toBalance ? h0.vy0 + 40 : 30];
        await this.moveTo(f, toBalance ? bx : 800, toBalance ? by : (this.portrait ? by : 30), 0.5, ease.inOutCubic, "ui"); this.remove(f); }));
    }
    await Promise.all(flights);
    this.insAmount = 0;
    const from = this.balShown, to = this.wallet.balance;
    await this.tw(0.4, (t) => { this.balShown = from + (to - from) * t; }, ease.outCubic, "ui");
  }

  async finishRound() {
    this.afterRound();
    this.phase = "betting";
    this.setStatus("Place your next bet");
    this.balShown = this.wallet.balance - this.pending;
    if (this.wallet.balance < this.rules.min_bet) await this.brokeFlow();
  }

  afterRound() {
    this.shoe.rig = null;
    const st = this.app.store, rnd = this.round;
    st.bankroll = this.wallet.balance;
    if (rnd && !rnd.recorded && rnd.finished) { rnd.recorded = true; st.recordRound(rnd, this.decisions); }
    st.save();
  }

  /** Finish the unfinished round without animation (leaving mid-hand, a crash, or the tab closing). */
  finishHeadless() {
    const rnd = this.round;
    if (!rnd || rnd.finished || !this.gen) return;
    const decide = (ask) => (ask.kind === "action" ? this.strategy.bestAction(rnd.hands[ask.hand].cards, rnd.dealer[0], ask.legal)[0] : false);
    let send = this.parkedAsk ? decide(this.parkedAsk) : undefined;
    for (let n = 0; n < 10000; n++) {
      const r = this.gen.next(send);
      if (r.done) break;
      send = r.value.isAsk ? decide(r.value) : undefined;
    }
    this.gen = null; this.parkedAsk = null;
  }
  emergencyFinish() { try { this.finishHeadless(); } catch { if (this.round && !this.round.finished) this.wallet.balance = this.round.balanceBefore; } this.afterRound(); }
  recover() { this.emergencyFinish(); this.phase = "betting"; this.askResolve = null; this.app.toast("Something went wrong - your chips are safe", "bad", 3); }

  async brokeFlow() {
    const st = this.app.store, fresh = Math.trunc(st.settings.start_bankroll);
    const v = await this.modal({ title: "Out of chips", body: `You can't cover the minimum bet. Take a fresh ${fmtMoney(fresh)} and keep playing?`,
      buttons: [{ label: "Fresh chips", style: "gold", value: true }, { label: "Main menu", style: "dark", value: false }], default: true, cancel: false });
    if (v) { st.resetBankroll(true); this.wallet.balance = st.bankroll; this.balShown = this.wallet.balance; this.setStatus("Place your bet"); }
    else this.app.goto("menu");
  }

  burst() {
    const [vx0, , vx1] = this.app.view;
    const COLORS = ["#f2c94c", "#eb5757", "#56ccf2", "#6fcf97", "#bb6bd9", "#ffffff", "#f2994a"];
    const n = this.app.touch ? 40 : 80;
    for (let i = 0; i < n; i++) {
      const ang = -Math.PI * (0.05 + Math.random() * 0.9), sp = 250 + Math.random() * 480;
      this.confetti.push({ x: vx0 + (vx1 - vx0) * (0.2 + Math.random() * 0.6), y: 520, vx: Math.cos(ang) * sp * 0.6, vy: Math.sin(ang) * sp, a: Math.random() * 6.28, va: (Math.random() - 0.5) * 18, w: 6 + Math.random() * 7, h: 3 + Math.random() * 3, c: COLORS[i % COLORS.length], life: 2.4 + Math.random() * 1.2, age: 0 });
    }
    this.app.invalidate();
  }
  update(dt) {
    if (!this.confetti.length) return;
    for (const p of this.confetti) { p.age += dt; p.vy = Math.min(p.vy + 480 * dt, 460); p.vx *= 1 - 0.9 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt; }
    this.confetti = this.confetti.filter((p) => p.age < p.life);
    this.app.invalidate();
  }

  // ------------------------------------------------------------ navigation
  inRound() { return this.phase !== "betting"; }
  async onMenu() {
    const a = this.app;
    if (this.inRound()) {
      if (a.store.settings.confirm_leave) {
        const leave = await this.modal({ title: "Leave the table?", body: "Your hand will be finished for you using basic strategy, and your balance saved.", buttons: [{ label: "Stay", style: "dark", value: false }, { label: "Leave", style: "gold", value: true }], default: false, cancel: false });
        if (!leave) return;
      }
      this.emergencyFinish();
    } else a.session.pendingChips = this.betChips.slice();
    a.goto("menu");
  }
  go(name) {
    if (this.phase !== "betting") return;
    this.app.session.pendingChips = this.betChips.slice();
    this.app.goto(name, { back: "table" });
  }

  // ------------------------------------------------------------ input
  onKey(key) {
    if (this.app.modal) return false;
    const k = key.length === 1 ? key.toLowerCase() : key;
    if (key === "Escape") { if (this.coachOpen) { this.coachOpen = false; return true; } this.run(() => this.onMenu()); return true; }
    if (this.phase === "betting") {
      if (/^[1-9]$/.test(k)) {
        const d = this.rackDenoms()[+k - 1];
        if (d) { if (this.pending + d > this.cap) this.app.sound.play("deny"); else this.onChip(d); }
        return true;
      }
      if (k === " " || key === "Enter") { this.onDeal(); return true; }
      if (key === "Backspace" || k === "u") { this.onUndo(); return true; }
      if (k === "c") { this.onClear(); return true; }
      if (k === "r") { this.onRebet(); return true; }
      if (k === "m") { this.onMax(); return true; }
      if (k === "a") { this.onAllIn(); return true; }
      if (k === "x") { this.onX2(); return true; }
    }
    if (this.phase === "player") {
      const map = { h: "hit", s: "stand", d: "double", p: "split", r: "surrender" };
      if (map[k]) { this.onAction(map[k]); return true; }
      if (k === "t") { this.onHint(); return true; }
    }
    return false;
  }
  onAudioChanged() { this.app.invalidate(); }

  // ------------------------------------------------------------ drawing
  feltLines() {
    const r = this.rules;
    return [`BLACKJACK PAYS ${r.bj_num} TO ${r.bj_den}`, r.h17 ? "DEALER MUST HIT SOFT 17" : "DEALER MUST STAND ON ALL 17s", r.insurance ? "INSURANCE PAYS 2 TO 1" : "NO INSURANCE"];
  }

  draw(ctx) {
    const a = this.app, s = a.store.settings;
    // upright, the felt slides so its painted bet circle sits where this layout puts the bet
    if (this.portrait) { ctx.save(); ctx.translate(0, this.geo.betY - BET_Y); }
    a.assets.felt(ctx, a, s.felt, this.feltLines());
    if (this.portrait) ctx.restore();
    if (this.cropped) {   // zoomed in, the painted shoe sits behind the top buttons: shade that strip (under the cards)
      const [vx0, vy0, vx1] = a.view, g = ctx.createLinearGradient(0, vy0, 0, vy0 + 140);
      g.addColorStop(0, "rgba(3,8,5,0.78)"); g.addColorStop(0.55, "rgba(3,8,5,0.45)"); g.addColorStop(1, "rgba(3,8,5,0)");
      ctx.fillStyle = g; ctx.fillRect(vx0 - 10, vy0 - 10, vx1 - vx0 + 20, 150);
    }
    this.drawDiscard(ctx);
    if (!this.hands.length && this.pending) this.drawStack(ctx, this.pending, 800, this.geo.betY, true);
    const centers = this.hands.length ? this.handCenters() : [];
    this.hands.forEach((h, i) => { if (h.showStack !== false && h.bet) this.drawStack(ctx, h.bet, centers[i], this.geo.betY, true); });
    if (this.insAmount) this.drawStack(ctx, this.insAmount, INS[0], this.portrait ? (this.geo.dealerY + this.geo.playerY) / 2 : INS[1], true);
    this.drawBadges(ctx, centers);
    const list = [...this.sprites].sort((p, q) => p.z - q.z);
    for (const sp of list) this.drawSprite(ctx, sp);
    this.drawConfetti(ctx);
    if (this.portrait) { this.drawUprightHud(ctx); this.drawCoach(ctx); return; }
    this.drawCount(ctx);
    this.drawHud(ctx);
    this.drawCoach(ctx);
  }

  drawDiscard(ctx) {
    const n = Math.min(14, Math.floor(((this.app.session.discards || 0) + 5) / 6)), a = this.app, back = a.store.settings.card_back;
    for (let k = 0; k < n; k++) a.assets.card(ctx, "BACK", this.geo.discard[0] + (k % 2) * 0.6, this.geo.discard[1] - k * 1.3, { back, flip: 0, scale: 0.9, rot: -0.12 });
  }

  drawSprite(ctx, sp) {
    const a = this.app, s = a.store.settings;
    if (sp.t === "card") a.assets.card(ctx, sp.card.code, sp.x, sp.y, { flip: sp.flip, scale: sp.scale, rotated: sp.rotated, alpha: sp.alpha, back: s.card_back, fourColor: s.four_color, rot: sp.rot });
    else if (sp.t === "chip") a.assets.chip(ctx, sp.denom, sp.x, sp.y, CHIP_D);
    else if (sp.t === "stack") this.drawStack(ctx, sp.amount, sp.x, sp.y, false);
    else if (sp.t === "banner") {
      const k = sp.age, sc = 0.7 + 0.3 * ease.outBack(Math.min(1, k * 4)), al = Math.min(1, (1 - k) * 4, k * 8);
      ctx.save(); ctx.globalAlpha = Math.max(0, al); ctx.translate(800, 400); ctx.scale(sc, sc);
      a.text(sp.text, 0, 0, { size: 84, weight: "bold", family: "display", color: sp.color, shadow: "rgba(0,0,0,0.9)", shadowOff: 4 });
      ctx.restore();
    }
  }

  drawStack(ctx, amount, x, y, label) {
    if (amount <= 0) return;
    const a = this.app, chips = chipBreakdown(amount, CHIP_LADDER_DESC).slice(0, 18);
    chips.reverse().forEach((d, i) => a.assets.chip(ctx, d, x, y - i * 4.5, CHIP_D));
    if (label) {
      const t = fmtMoney(amount), w = a.measure(t, { size: 15, weight: "bold" }) + 22;
      roundRect(ctx, x + 40, y - 12, w, 24, 12); ctx.fillStyle = "rgba(10,10,12,0.9)"; ctx.fill();
      ctx.strokeStyle = "rgba(233,196,106,0.6)"; ctx.lineWidth = 1; ctx.stroke();
      a.text(t, x + 40 + w / 2, y, { size: 15, weight: "bold", color: "#f6e3a8", shadow: null });
    }
  }

  badgeText(cards) { return cards.length ? totalText(cards) : ""; }
  drawBadge(ctx, text, x, y, color, hot) {
    const a = this.app, w = Math.max(40, a.measure(text, { size: 19, weight: "bold" }) + 24);
    roundRect(ctx, x - w / 2, y - 14, w, 28, 14);
    ctx.fillStyle = hot ? "rgba(70,48,8,0.94)" : "rgba(12,14,16,0.92)"; ctx.fill();
    ctx.strokeStyle = hot ? "rgba(233,196,106,0.95)" : "rgba(255,255,255,0.16)"; ctx.lineWidth = 1.4; ctx.stroke();
    a.text(text, x, y + 1, { size: 19, weight: "bold", color, shadow: null });
  }
  drawBadges(ctx, centers) {
    const a = this.app, show = a.store.settings.show_totals;
    if (show) {
      const dc = this.dealer.cards.filter((s) => s.faceUp || s.peek);                 // `peek`: the online dealer's own hole card
      if (dc.length) {
        const t = totalText(dc.map((s) => s.card)), bust = handTotalOf(dc) > 21;
        this.drawBadge(ctx, this.dealer.cards.length === 2 && !this.dealer.cards[1].faceUp && !this.dealer.cards[1].peek ? String(dc[0].card.value === 1 ? "A" : dc[0].card.value) : bust ? `BUST ${handTotalOf(dc)}` : t, 800, this.geo.dealerY + this.geo.s * (CARD_H / 2 + 24), bust ? "#f06e64" : "#fff", false);
      }
    }
    this.hands.forEach((h, i) => {
      const cx = centers[i], gs = this.geo.s, y = this.geo.playerY - gs * (CARD_H / 2 + 24);
      if (show && h.cards.length) {
        const cs = h.cards.filter((s) => s.faceUp || s.flip > 0.6).map((s) => s.card), tot = handTotalOf(h.cards.map((s) => ({ card: s.card })));
        if (cs.length === h.cards.length) this.drawBadge(ctx, tot > 21 ? `BUST ${tot}` : totalText(cs), cx, y, tot > 21 ? "#f06e64" : tot === 21 ? "#ffd25a" : "#fff", i === this.activeHand && this.phase === "player");
      }
      if (h.result) {
        const w = a.measure(h.result.label, { size: 22, weight: "bold" }) + 34, ry = y - gs * 40;
        roundRect(ctx, cx - w / 2, ry - 17, w, 34, 17); ctx.fillStyle = "rgba(10,12,14,0.94)"; ctx.fill();
        ctx.strokeStyle = h.result.color; ctx.lineWidth = 1.8; ctx.stroke();
        a.text(h.result.label, cx, ry + 1, { size: 22, weight: "bold", color: h.result.color, shadow: null });
      }
      if (this.phase === "player" && i === this.activeHand && this.hands.length > 1) {
        ctx.fillStyle = "#e9c46a"; ctx.beginPath(); ctx.moveTo(cx - 10, y - gs * 34); ctx.lineTo(cx + 10, y - gs * 34); ctx.lineTo(cx, y - gs * 22); ctx.fill();
      }
    });
  }

  drawConfetti(ctx) {
    for (const p of this.confetti) {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.globalAlpha = Math.min(1, (p.life - p.age) * 2);
      ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2 * Math.abs(Math.cos(p.a * 1.3)), p.w, p.h * Math.abs(Math.cos(p.a * 1.3)) + 1); ctx.restore();
    }
  }

  drawCount(ctx) {
    if (!this.app.store.settings.show_count) return;
    const rc = this.app.session.rc || 0, tc = rc / this.shoe.decksRemaining;
    this.app.text(`Running ${rc > 0 ? "+" : ""}${rc}  ·  True ${tc > 0 ? "+" : ""}${tc.toFixed(1)}`, this.geo.shoe[0] + 44, this.geo.shoe[1] + 92, { size: 14, family: "num", color: "#d8cfb8" });
  }

  // ------------------------------------------------------------ HUD
  drawHud(ctx) {
    const a = this.app, h = this.hud(), k = h.k, st = a.store.settings, betting = this.phase === "betting", player = this.phase === "player";
    // bottom bar
    const g = ctx.createLinearGradient(0, h.barTop, 0, h.vy1);
    g.addColorStop(0, "rgba(22,19,16,0.94)"); g.addColorStop(1, "rgba(6,6,7,0.96)");
    ctx.fillStyle = g; ctx.fillRect(h.vx0 - 20, h.barTop, h.vx1 - h.vx0 + 40, h.barH + 20);
    ctx.fillStyle = "rgba(233,196,106,0.6)"; ctx.fillRect(h.vx0 - 20, h.barTop, h.vx1 - h.vx0 + 40, 2);

    // status line: left of the bet circle so it never sits on the chips
    // a phone held sideways: the top buttons and the status line grow toward real-pixel sizes
    const kt = Math.max(k, Math.min(a.touchK, this.cropped ? 1.55 : 1.8)), ks = kt > 1.6 ? kt * 0.85 : Math.min(k, 1.3), top = this.cropped ? h.vy0 : 0;
    const sx = Math.max(h.vx0 + 20 + 0, 430);
    a.text(this.status, sx, h.barTop - 13 * ks, { size: 15.5 * ks, color: "#f3e6c6", maxW: 2 * (800 - 70 - sx) });

    // top bar
    const ty = top + 8 + 21 * kt, canNav = betting;
    // the discard tray is painted on the felt at x ≈ 95; on a narrow phone the Menu button shrinks to its icon to clear it
    const mw = this.cropped && h.vx0 + 16 + 118 * kt > 92 ? 52 * kt : 118 * kt;
    button(a, { id: "menu", x: h.vx0 + 16 + mw / 2, y: ty, w: mw, h: 42 * kt, label: mw > 60 * kt ? "Menu" : undefined, icon: "menu", style: "ghost", size: 15 * kt, iconSize: 18 * kt, fn: () => this.run(() => this.onMenu()) });
    const rx = h.vx1 - 16 - 22 * kt;
    button(a, { id: "sound", x: rx, y: ty, w: 44 * kt, h: 42 * kt, icon: st.muted ? "mute" : "sound", style: "ghost", iconSize: 22 * kt, fn: () => a.toggleMute() });
    button(a, { id: "settings", x: rx - 52 * kt, y: ty, w: 44 * kt, h: 42 * kt, icon: "gear", style: "ghost", iconSize: 22 * kt, enabled: canNav, disabledTip: "Available between hands", fn: () => this.go("settings") });
    button(a, { id: "stats", x: rx - 104 * kt, y: ty, w: 44 * kt, h: 42 * kt, icon: "stats", style: "ghost", iconSize: 20 * kt, enabled: canNav, disabledTip: "Available between hands", fn: () => this.go("stats") });
    // balance and bet, to the right of the discard tray
    const bx = Math.max(h.vx0 + 16 + mw + 30, 235);
    // the rules sit under the chip tray; zoomed in on a phone they go under the balance instead
    const kr = this.cropped ? 1.45 : 1, rx0 = this.cropped ? bx : 800, ry = this.cropped ? top + 14 + 52 * k : 66, al = this.cropped ? "left" : "center";
    a.text(this.rules.short(), rx0, ry + 4 * kr, { size: 11.5 * kr, family: "num", color: "#d9c99e", align: al });
    if (typeof st.win_rate === "number") a.text(`WIN RATE ${Math.round(st.win_rate * 100)}%`, rx0, ry + 4 + 20 * kr, { size: 11.5 * kr, weight: "bold", family: "num", color: "#e9c46a", align: al });
    const bt = bx + Math.max(150 * k, a.measure(fmtMoney(Math.round(this.balShown)), { size: 26 * k, weight: "bold", family: "num" }) + 34);
    a.text("BALANCE", bx, top + 14 + 7 * k, { size: 12 * k, weight: "bold", color: "#c9a85a", align: "left", shadow: null });
    a.text(fmtMoney(Math.round(this.balShown)), bx, top + 14 + 28 * k, { size: 26 * k, weight: "bold", family: "num", color: "#f6ecd2", align: "left" });
    a.text("BET", bt, top + 14 + 7 * k, { size: 12 * k, weight: "bold", color: "#c9a85a", align: "left", shadow: null });
    a.text(fmtMoney(this.hands.length ? this.hands.reduce((t, x) => t + (x.showStack === false ? 0 : x.bet), 0) : this.pending), bt, top + 14 + 28 * k, { size: 26 * k, weight: "bold", family: "num", color: "#f6ecd2", align: "left" });

    if (betting) this.drawBetRow(ctx, h);
    if (player) this.drawActionRow(ctx, h);
  }

  drawBetRow(ctx, h) {
    const a = this.app, k = h.k, y = h.rowY, row = this.row(h), r = this.rules, bal = this.wallet.balance, cap = this.cap;
    const half = this.halfAmount();
    if (this.unlimited) button(a, { id: "max", x: row.maxX, y: y - 20 * k, w: 128 * k, h: 34 * k, label: "HALF", style: "amber", size: 13 * k, keycap: "M", keycapSide: "right", enabled: half >= r.min_bet && this.pending !== half, disabledTip: "Not enough chips", fn: () => this.onMax() });
    else button(a, { id: "max", x: row.maxX, y: y - 20 * k, w: 128 * k, h: 34 * k, label: "MAX BET", style: "amber", size: 13 * k, keycap: "M", keycapSide: "right", enabled: bal >= r.max_bet && this.pending !== r.max_bet, disabledTip: bal < r.max_bet ? "Not enough chips for the table maximum" : "Already at the table maximum", fn: () => this.onMax() });
    const allin = this.allInAmount();
    button(a, { id: "allin", x: row.maxX, y: y + 20 * k, w: 128 * k, h: 34 * k, label: "ALL IN", style: "red", size: 13 * k, keycap: "A", keycapSide: "right", enabled: allin >= r.min_bet && this.pending !== allin, disabledTip: "Not enough chips", fn: () => this.onAllIn() });
    this.rackDenoms().forEach((d, i) => {
      const x = row.chip0 + (i + 0.5) * 70 * k, id = "chip" + d, ok = this.pending + d <= cap, hover = a.isHover(id), pressed = a.isPressed(id);
      ctx.save();
      if (!ok) ctx.globalAlpha = 0.35;
      a.assets.chip(ctx, d, x, y - (hover && ok ? 5 : 0) + (pressed ? 3 : 0), 62 * k);
      ctx.restore();
      if (!a.touch) a.text(String(i + 1), x, y + 38 * k, { size: 11.5, weight: "bold", color: "#d2c294", family: "num", shadow: null });
      a.hit({ id, x, y, w: 64 * k, h: 70 * k, enabled: ok, disabledTip: this.pending + d > r.max_bet ? `Table maximum is ${fmtMoney(r.max_bet)}` : "Not enough chips", fn: () => this.onChip(d) });
    });
    const sm = [["undo", "undo", 20, !!this.betChips.length, () => this.onUndo(), "Bksp", "Nothing to undo"], ["clear", "close", 18, this.pending > 0, () => this.onClear(), "C", "No bet placed"], ["x2", "x2", 24, this.pending > 0 && this.pending * 2 <= cap, () => this.onX2(), "X", "Can't double the bet"]];
    sm.forEach(([id, icon, size, en, fn, cap2, tip], i) => button(a, { id, x: row.small0 + 23 * k + i * 52 * k, y, w: 46 * k, h: 46 * k, icon, iconSize: size * k, style: "dark", enabled: en, disabledTip: tip, keycap: cap2, fn }));
    const rb = this.rebetAmount();
    button(a, { id: "rebet", x: row.rebetX, y, w: 120 * k, h: 46 * k, label: "Rebet", icon: "rebet", style: "dark", size: 15 * k, iconSize: 18 * k, keycap: "R", enabled: rb >= r.min_bet && rb !== this.pending, disabledTip: "No previous bet", fn: () => this.onRebet() });
    const direct = this.pending === 0 && rb >= r.min_bet;
    button(a, { id: "deal", x: row.dealX, y, w: 196 * k, h: 58 * k, label: this.dealLabel(direct), icon: direct ? null : "cards", style: "gold", size: (direct ? 17 : 21) * k, iconSize: 22 * k, keycap: "Space", enabled: direct || this.pending >= r.min_bet, disabledTip: `Minimum bet is ${fmtMoney(r.min_bet)}`, fn: () => this.onDeal() });
  }

  drawActionRow(ctx, h) {
    const a = this.app, k = h.k, y = h.rowY, st = this.round.actionStatus(this.activeHand), hints = a.store.settings.hints;
    ACTIONS.forEach((act, i) => {
      const [label, style, icon, key] = ACTION_INFO[act], [ok, why] = st[act];
      button(a, { id: "act" + act, x: 800 + (i - 2) * 162 * k, y, w: 152 * k, h: 56 * k, label, style, icon, size: 18 * k, iconSize: 22 * k, keycap: key.toUpperCase(), enabled: ok, disabledTip: why, fn: () => this.onAction(act) });
    });
    if (hints !== "off") button(a, { id: "hint", x: h.vx1 - 16 - 75 * k, y, w: 150 * k, h: 50 * k, label: "Hint", icon: "hint", style: "ghost", size: 16 * k, iconSize: 20 * k, keycap: "T", fn: () => this.onHint() });
  }

  drawCoach(ctx) {
    if (!this.coachOpen || !this.advice || this.phase !== "player") return;
    if (this.portrait) return this.drawCoachUpright(ctx);
    const a = this.app, adv = this.advice, rnd = this.round, h = this.hud(), k = Math.min(h.k, 1.3);
    const cards = rnd.hands[this.activeHand].cards.map((c) => c), best = adv.action;
    const line = explain(cards, rnd.dealer[0], adv.ideal, this.strategy);
    const w = 400 * k, x = Math.max(h.vx0 + 20, 20) + w / 2 + 10, size = 15.5 * k;
    const bodyH = a.paragraph(line, 0, -9999, w - 40 * k, { size });
    const ph = 86 * k + bodyH, y = PLAYER_Y - 40 - ph / 2 + 40;
    panel(ctx, x - w / 2, y - ph / 2, w, ph, { r: 16, fill: "rgba(14,16,20,0.95)", border: "rgba(233,196,106,0.7)", shadow: true });
    a.text("BASIC STRATEGY SAYS", x - w / 2 + 20 * k, y - ph / 2 + 22 * k, { size: 11.5 * k, weight: "bold", color: "#c9a85a", align: "left", shadow: null });
    a.text(ACTION_LABEL[adv.ideal].toUpperCase() + (adv.blocked ? `  (can't: ${ACTION_LABEL[best]})` : ""), x - w / 2 + 20 * k, y - ph / 2 + 50 * k, { size: 26 * k, weight: "bold", family: "display", color: "#f2d07a", align: "left", shadow: null });
    a.paragraph(line, x - w / 2 + 20 * k, y - ph / 2 + 74 * k, w - 40 * k, { size, color: "#ece4d2", align: "left" });
  }

  // ------------------------------------------------------------ upright phone layout (shared with online blackjack)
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

  /** Offline, upright: menu and numbers on top; what's happening and the controls underneath. */
  drawUprightHud(ctx) {
    const a = this.app, st = a.store.settings, p = this.px(), betting = this.phase === "betting";
    const tg = ctx.createLinearGradient(0, p.vy0, 0, p.Y(U_TOP));
    tg.addColorStop(0, "#060607"); tg.addColorStop(1, "#0e0c0a");
    ctx.fillStyle = tg; ctx.fillRect(p.vx0 - 10, p.vy0 - 10, p.vx1 - p.vx0 + 20, U_TOP * p.u + 10);
    ctx.fillStyle = "rgba(233,196,106,0.5)"; ctx.fillRect(p.vx0 - 10, p.Y(U_TOP), p.vx1 - p.vx0 + 20, 1.5 * p.u);
    this.pbtn({ id: "menu", x: 32, y: 26, w: 46, h: 40, icon: "menu", style: "ghost", iconSize: 18, fn: () => this.run(() => this.onMenu()) });
    this.pbtn({ id: "sound", x: p.W - 30, y: 26, w: 44, h: 40, icon: st.muted ? "mute" : "sound", style: "ghost", iconSize: 18, fn: () => a.toggleMute() });
    this.pbtn({ id: "settings", x: p.W - 30 - 50, y: 26, w: 44, h: 40, icon: "gear", style: "ghost", iconSize: 18, enabled: betting, disabledTip: "Available between hands", fn: () => this.go("settings") });
    this.pbtn({ id: "stats", x: p.W - 30 - 100, y: 26, w: 44, h: 40, icon: "stats", style: "ghost", iconSize: 17, enabled: betting, disabledTip: "Available between hands", fn: () => this.go("stats") });
    const mid = (64 + p.W - 154) / 2;
    this.ptext(this.rules.short(), mid, typeof st.win_rate === "number" ? 19 : 26, { size: 10, family: "num", color: "#d9c99e", maxW: p.W - 230, shadow: null });
    if (typeof st.win_rate === "number") this.ptext(`WIN RATE ${Math.round(st.win_rate * 100)}%`, mid, 34, { size: 10, weight: "bold", family: "num", color: "#e9c46a", shadow: null });
    const bet = this.hands.length ? this.hands.reduce((t, x) => t + (x.showStack === false ? 0 : x.bet), 0) : this.pending;
    [["BALANCE", fmtMoney(Math.round(this.balShown))], ["BET", fmtMoney(bet)]].forEach(([label, value], i) => {
      const cx = (p.W / 2) * (i + 0.5);
      this.ptext(label, cx, 60, { size: 10, weight: "bold", color: "#c9a85a", shadow: null });
      this.ptext(value, cx, 79, { size: 19, weight: "bold", family: "num", color: "#f6ecd2", maxW: p.W / 2 - 12 });
    });
    const top = U_TOP + this.T / p.u, bt = top + 4;
    const g = ctx.createLinearGradient(0, p.Y(top), 0, p.vy1);
    g.addColorStop(0, "#161310"); g.addColorStop(1, "#060607");
    ctx.fillStyle = g; ctx.fillRect(p.vx0 - 10, p.Y(top), p.vx1 - p.vx0 + 20, p.vy1 - p.Y(top) + 10);
    ctx.fillStyle = "rgba(233,196,106,0.6)"; ctx.fillRect(p.vx0 - 10, p.Y(top), p.vx1 - p.vx0 + 20, 1.5 * p.u);
    this.ptext(this.statusText(), p.W / 2, bt + 18, { size: 13.5, color: "#f3e6c6", maxW: p.W - 24 });
    if (st.show_count) {
      const rc = a.session.rc || 0, tc = rc / this.shoe.decksRemaining;
      this.ptext(`count  ${rc > 0 ? "+" : ""}${rc}  ·  true ${tc > 0 ? "+" : ""}${tc.toFixed(1)}`, p.W / 2, bt + 36, { size: 10.5, family: "num", color: "#8d8470", shadow: null });
    }
    const y0 = bt + 42, w = p.W - 24;
    if (betting) this.drawBetPortrait(ctx, p, y0, w);
    else if (this.phase === "player") this.drawActionsPortrait(p, y0, w);
  }

  drawBetPortrait(ctx, p, y0, w) {
    const a = this.app, r = this.rules, cap = this.cap, half = this.halfAmount(), allin = this.allInAmount();
    // the chips, one row across
    const denoms = this.rackDenoms(), step = w / denoms.length, d = Math.min(48, step - 8);
    this.rackAt = {};
    denoms.forEach((dn, i) => {
      const x = p.X(12 + step * (i + 0.5)), y = p.Y(y0 + 28), id = "chip" + dn, ok = this.pending + dn <= cap, pressed = a.isPressed(id);
      this.rackAt[dn] = [x, y];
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
    const st = this.actionStatusNow();
    if (!st) return;
    const btn = (act, x, y, bw, bh, size) => {
      const [label, style, icon] = ACTION_INFO[act], [ok, why] = st[act];
      this.pbtn({ id: "act" + act, x, y, w: bw, h: bh, label, style, icon, size, iconSize: size + 2, enabled: ok, disabledTip: why, fn: () => this.onAction(act) });
    };
    const hints = this.app.store.settings.hints !== "off", hw = hints ? 78 : 0, big = (w - 8 - (hints ? hw + 8 : 0)) / 2;
    btn("hit", 12 + big / 2, y0 + 30, big, 54, 17);
    btn("stand", 12 + big * 1.5 + 8, y0 + 30, big, 54, 17);
    if (hints) this.pbtn({ id: "hint", x: 12 + w - hw / 2, y: y0 + 30, w: hw, h: 54, label: "Hint", icon: "hint", style: "ghost", size: 13, iconSize: 15, fn: () => this.onHint() });
    const third = (w - 16) / 3;
    ["double", "split", "surrender"].forEach((act, i) => btn(act, 12 + third / 2 + i * (third + 8), y0 + 94, third, 46, 14));
  }

  drawCoachUpright(ctx) {
    const a = this.app, adv = this.advice, rnd = this.round, p = this.px();
    const cards = rnd.hands[this.activeHand].cards.map((c) => c);
    const line = explain(cards, rnd.dealer[0], adv.ideal, this.strategy), w = p.W - 24, size = 13 * p.u;
    const bodyH = a.paragraph(line, 0, -9999, (w - 28) * p.u, { size }) / p.u, h = 64 + bodyH, y = U_TOP + this.T / p.u - h - 8;
    panel(ctx, p.X(12), p.Y(y), w * p.u, h * p.u, { r: 14 * p.u, fill: "rgba(14,16,20,0.96)", border: "rgba(233,196,106,0.7)", shadow: true });
    this.ptext("BASIC STRATEGY SAYS", 26, y + 18, { size: 10.5, weight: "bold", color: "#c9a85a", align: "left", shadow: null });
    this.ptext(ACTION_LABEL[adv.ideal].toUpperCase(), 26, y + 40, { size: 20, weight: "bold", family: "display", color: "#f2d07a", align: "left", shadow: null });
    a.paragraph(line, p.X(26), p.Y(y + 56), (w - 28) * p.u, { size, color: "#ece4d2", align: "left" });
  }
}

function handTotalOf(items) {
  // items are sprites (with .card) or {card}; same maths as the engine
  let hard = 0, ace = false;
  for (const it of items) { const c = it.card; hard += c.value; if (c.rank === "A") ace = true; }
  return ace && hard + 10 <= 21 ? hard + 10 : hard;
}
