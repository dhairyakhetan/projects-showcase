// Online blackjack for two people: a dealer and a player. Everything here is a
// plain function over a JSON table, so the Durable Object (worker.js) only has to
// store it, set alarms and broadcast.
//
// The rules are the game's own engine (public/blackjack/js/engine.js), not a
// copy: a round is a generator, and the server keeps only the shoe order it
// started from plus the player's answers. Replaying those rebuilds the round
// exactly, so nothing is lost if the object is evicted between messages.
//
// The dealer is a person, so the dealer's own steps (turning over the hole card,
// drawing) are held back until they click: the server knows the whole round but
// only releases events up to the next one the dealer has to take.
import { Card, Rules, Shoe, Round, Wallet, NO_LIMIT } from "../../public/blackjack/js/engine.js";

export const STAKES = { low: 1000000, mid: 10000000, high: 100000000 };   // the player's chips, in cents: $10K / $100K / $1M
export const DEALER_MS = 30000, PLAYER_MS = 60000, GC_MS = 30 * 60 * 1000;
const ROLES = ["dealer", "player"];

function mulberry32(a) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const randInt = (n) => { const b = new Uint32Array(1), lim = Math.floor(0x100000000 / n) * n; do { crypto.getRandomValues(b); } while (b[0] >= lim); return b[0] % n; };

/** A typed amount in dollars (100 to 10,000,000), or one of the old named stakes. Returns cents. */
export function startChips(stake) {
  const n = Math.floor(Number(stake));
  if (Number.isFinite(n) && n >= 100 && n <= 10000000) return n * 100;     // $10,000,000 is the most of anything
  return STAKES[stake] ?? STAKES.low;
}

export function newTable(room, stake, rules) {
  const r = new Rules({ ...(rules || {}), max_bet: NO_LIMIT });        // online, only your balance limits a bet
  return { room, v: 0, rules: r.toDict(), start: startChips(stake), dealer: null, player: null, shoe: null, hand: null,
    bet: 0, handNo: 0, houseNet: 0, rebuys: 0, last: null, next: null, evs: [] };
}

export const phaseOf = (t) => (t.hand && !t.hand.over ? "play" : !t.dealer || !t.player ? "waiting" : t.bet > 0 ? "ready" : "betting");
export const roleOf = (t, token) => (token ? ROLES.find((r) => t[r] && t[r].token === token) ?? null : null);

/** Sits `token` in `role`. A seat held by someone else is refused; your own seat is handed back. */
export function sit(t, role, token, name, avatar) {
  const mine = roleOf(t, token);
  if (mine) { t[mine].gone = false; return { ok: true, role: mine }; }
  // joining someone's table: there's only ever one seat left, so take it (the player's if both are free)
  if (role === "any") role = ROLES.find((r) => r === "player" && !t[r]) ?? ROLES.find((r) => !t[r]) ?? "player";
  if (!ROLES.includes(role)) return { err: "Pick the dealer or the player" };
  if (t[role]) return { err: "taken", free: ROLES.filter((r) => !t[r]) };
  t[role] = role === "player" ? { token, name, chips: t.start, gone: false } : { token, name, gone: false };
  if (avatar !== undefined) t[role].avatar = avatar;
  return { ok: true, role };
}

// ------------------------------------------------------------------ the shoe
const codes = (cards) => cards.map((c) => c.code);
const snapOf = (shoe) => ({ cards: codes(shoe.cards), dealt: shoe.dealt, cutAt: shoe.cutAt });
function shoeFrom(snap, rules, rand) {
  const s = new Shoe(rules.decks, rules.penetration, rand || (() => 0));
  s.cards = snap.cards.map(Card.parse); s.dealt = snap.dealt; s.cutAt = snap.cutAt; s.shuffles = 0;
  return s;
}

// ------------------------------------------------------------------ replaying a round
const ser = (e) => {
  const o = { ...e };
  delete o.isAsk;
  if (o.card) o.card = o.card.code;
  return o;
};

/** Rebuilds the round from the stored shoe order and answers. */
function replay(t) {
  const h = t.hand, rules = new Rules(t.rules), rng = mulberry32(h.seed);
  const shoe = shoeFrom(h.snap, rules, (n) => Math.floor(rng() * n));
  const wallet = new Wallet(h.startChips), rnd = new Round(rules, shoe, wallet, h.bet), gen = rnd.play();
  const events = [];
  let pending = null, ai = 0, send;
  for (let guard = 0; guard < 500; guard++) {
    const r = gen.next(send);
    if (r.done) break;
    const e = r.value;
    if (e.isAsk) {
      if (ai < h.answers.length) { send = h.answers[ai++]; continue; }
      pending = e; break;
    }
    send = undefined;
    const o = ser(e);
    o.bal = wallet.balance;                                    // the player's chips as of this event
    events.push(o);
  }
  return { events, pending, rnd, shoe, wallet, done: rnd.finished };
}

function describe(R) {
  const p = R.pending;
  if (!p) return null;
  if (p.kind === "action") {
    const st = R.rnd.actionStatus(p.hand);
    return { kind: "action", hand: p.hand, st, legal: Object.keys(st).filter((a) => st[a][0]) };
  }
  if (p.kind === "insurance") return { kind: "insurance", cost: p.cost, canAfford: !!p.canAfford };
  return { kind: p.kind, amount: p.amount };
}

/** Is this the dealer's own step? Turning a card over, or drawing in the dealer's turn. */
function gated(events, i) {
  const e = events[i];
  if (e.kind === "reveal") return "reveal";
  if (e.kind === "deal" && e.to === "dealer") {
    const turn = events.findIndex((x) => x.kind === "dealer_turn");
    if (turn >= 0 && i > turn) return "draw";
  }
  return null;
}

/** Recomputes the round and releases every event up to the next dealer step or player decision. */
export function advance(t) {
  const h = t.hand;
  if (!h || h.over) return;
  for (let guard = 0; guard < 80; guard++) {
    const R = replay(t);
    while (h.released < R.events.length) {
      const g = gated(R.events, h.released);
      if (g && !h.auto && h.released >= h.go) break;
      h.released++;
    }
    h.total = R.events.length;
    h.ev = R.events.slice(0, h.released);
    h.chips = h.released ? R.events[h.released - 1].bal : h.startChips;
    h.gate = h.released < R.events.length ? gated(R.events, h.released) : null;
    h.ask = h.released === R.events.length && R.pending ? describe(R) : null;
    if (h.ask && h.autoPlayer) { h.answers.push(h.ask.kind === "action" ? "stand" : false); continue; }   // the player left: play it out
    if (h.released === R.events.length && !R.pending && R.done) {
      h.over = true; h.ask = null; h.gate = null;
      t.player.chips = R.wallet.balance;
      t.houseNet += h.startChips - R.wallet.balance;
      t.shoe = snapOf(R.shoe);
      const settle = R.events[R.events.length - 1];
      t.last = { n: h.n, bet: h.bet, net: R.rnd.net, results: settle.results };
    }
    break;
  }
}

// ------------------------------------------------------------------ what people can do
/** The player stakes a bet (and can change it until the dealer deals). */
export function placeBet(t, role, amt) {
  if (role !== "player") return "Only the player bets";
  if (phaseOf(t) !== "betting" && phaseOf(t) !== "ready") return "You can't bet right now";
  amt = Math.trunc(Number(amt));
  const rules = new Rules(t.rules);
  if (!Number.isFinite(amt) || amt < rules.min_bet) return `The minimum bet is $${rules.min_bet / 100}`;
  if (amt > t.player.chips) return "You don't have that many chips";
  if (amt > 1e9) return "The most you can bet is $10,000,000";
  t.bet = amt;
  return null;
}
export function unbet(t, role) { if (role !== "player" || phaseOf(t) !== "ready") return "Nothing to take back"; t.bet = 0; return null; }

export function deal(t, role) {
  if (role !== "dealer") return "Only the dealer deals";
  if (phaseOf(t) !== "ready") return "Waiting for the player's bet";
  const rules = new Rules(t.rules);
  let shuffled = false, shoe;
  if (!t.shoe) { shoe = new Shoe(rules.decks, rules.penetration); shoe.burn(); shuffled = true; }
  else {
    shoe = shoeFrom(t.shoe, rules, randInt);
    if (shoe.needsShuffle) { shoe.shuffle(); shoe.burn(); shuffled = true; }
  }
  t.hand = { n: ++t.handNo, bet: t.bet, startChips: t.player.chips, seed: randInt(4294967296), snap: snapOf(shoe), answers: [],
    released: 0, go: 0, shuffled, over: false, auto: false, autoPlayer: false, ev: [], total: 0, gate: null, ask: null, chips: t.player.chips };
  t.bet = 0;
  advance(t);
  return null;
}

/** The dealer takes their next step (turn the card over / draw). */
export function dealerGo(t, role) {
  const h = t.hand;
  if (role !== "dealer" || !h || h.over || !h.gate) return "Nothing for the dealer to do";
  h.go = h.released + 1;
  advance(t);
  return null;
}

/** The player's answer to the question in front of them. */
export function answer(t, role, v) {
  const h = t.hand;
  if (role !== "player" || !h || h.over || !h.ask) return "It isn't your move";
  if (h.ask.kind === "action") { if (typeof v !== "string" || !h.ask.legal.includes(v)) return "You can't do that"; }
  else if (typeof v !== "boolean") return "Yes or no?";
  else if (h.ask.kind === "insurance" && v && !h.ask.canAfford) return "You can't afford insurance";
  h.answers.push(v);
  advance(t);
  return null;
}

export function rebuy(t, role) {
  const rules = new Rules(t.rules);
  if (role !== "player" || phaseOf(t) === "play" || t.player.chips >= rules.min_bet) return "You still have chips";
  t.houseNet -= t.start - t.player.chips;               // the house pays the new stack, so the books stay even
  t.player.chips = t.start; t.rebuys++; t.bet = 0;
  return null;
}

/** Leaving mid-round: the round is played out on its own (dealer steps taken, player stands), then the seat is empty. */
export function leave(t, role) {
  const h = t.hand;
  if (h && !h.over) {
    h.auto = true;
    if (role === "player") h.autoPlayer = true;
    advance(t);
  }
  if (role === "player") { t.bet = 0; }
  t[role] = null;
  if (!t.dealer && !t.player) t.next = null;
}

// ------------------------------------------------------------------ timers
/** The one thing the table is waiting on, and when to stop waiting. Deadlines survive a reconnect. */
export function schedule(t, now) {
  const h = t.hand, phase = phaseOf(t);
  let key = null, kind = null, at = null;
  if (phase === "play" && h.ask) { key = `a|${h.n}|${h.answers.length}`; kind = "player"; at = PLAYER_MS; }
  else if (phase === "play" && h.gate) { key = `g|${h.n}|${h.released}`; kind = "dealer"; at = DEALER_MS; }
  else if (phase === "ready") { key = `d|${t.handNo}|${t.bet}`; kind = "deal"; at = DEALER_MS; }
  else { key = "gc"; kind = "gc"; at = GC_MS; }
  t.next = { kind, key, at: t.next && t.next.key === key ? t.next.at : now + at };
  return t.next;
}

/** The alarm went off. Returns false if nothing was due. */
export function fire(t, now) {
  const n = t.next;
  if (!n || now < n.at - 25) return false;
  if (n.kind === "player") answer(t, "player", t.hand.ask.kind === "action" ? "stand" : false);
  else if (n.kind === "dealer") dealerGo(t, "dealer");
  else if (n.kind === "deal") deal(t, "dealer");
  else if (n.kind === "gc") return "gc";
  return true;
}

// ------------------------------------------------------------------ what each person is shown
/** The dealer sees everything. The player never gets the hole card's identity (or whether it's a blackjack) before it is turned over. */
function forPlayer(e) {
  if (e.kind === "deal" && e.to === "dealer" && e.faceUp === false) return { ...e, card: null };
  if (e.kind === "peek") { const o = { ...e }; delete o.dealerBlackjack; return o; }
  return e;
}

export function view(t, role, online, now) {
  const rules = new Rules(t.rules), h = t.hand, phase = phaseOf(t);
  const out = {
    room: t.room, v: t.v, role, phase, rules: t.rules, start: t.start, min: rules.min_bet, handNo: t.handNo, houseNet: t.houseNet,
    free: ROLES.filter((r) => !t[r]),
    dealer: t.dealer ? { name: t.dealer.name, online: !!online.dealer, avatar: t.dealer.avatar } : null,
    player: t.player ? { name: t.player.name, online: !!online.player, avatar: t.player.avatar, chips: h && !h.over ? h.chips : t.player.chips } : null,
    bet: t.bet, last: t.last, round: null, timer: null,
  };
  if (h) {
    out.round = {
      n: h.n, shuffled: h.shuffled, over: h.over, bet: h.bet,
      events: role === "player" ? h.ev.map(forPlayer) : h.ev,
      wait: h.over ? null : h.ask ? "player" : h.gate ? "dealer" : null,
      gate: role === "dealer" ? h.gate : undefined,
      ask: role === "player" ? h.ask : null,
    };
  }
  const n = t.next;
  if (n && (n.kind === "player" || n.kind === "dealer" || n.kind === "deal")) out.timer = { who: n.kind === "player" ? "player" : "dealer", ms: Math.max(0, n.at - now) };
  return out;
}
