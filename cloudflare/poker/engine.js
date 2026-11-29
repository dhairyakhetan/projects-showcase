// Texas Hold'em rules, as plain functions over a JSON-serialisable table, so a
// Durable Object can save it between messages. Nothing here knows about
// sockets or clocks; the worker drives it.

export const SEATS = 6;
const RANKS = "23456789TJQKA";
const RANK_NAME = ["", "", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Jack", "Queen", "King", "Ace"];
const RANK_PLURAL = ["", "", "Twos", "Threes", "Fours", "Fives", "Sixes", "Sevens", "Eights", "Nines", "Tens", "Jacks", "Queens", "Kings", "Aces"];

// A player's face is one number: an index into every combination of nine parts
// (head, skin, hair, hair colour, eyes, mouth, body, shirt, background). The
// limits mirror public/poker/js/avatar.js, which draws it. Bots wear "bot", a
// robot no player ID can ever produce.
export const AVATAR_LIMITS = [3, 6, 10, 8, 6, 6, 4, 8, 8];
export const AVATAR_COUNT = AVATAR_LIMITS.reduce((a, b) => a * b, 1);
export const randomAvatar = (rnd = Math.random) => Math.floor(rnd() * AVATAR_COUNT);
export const cleanAvatar = (v) => {
  const n = typeof v === "number" || (typeof v === "string" && /^\d{1,8}$/.test(v)) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 0 && n < AVATAR_COUNT ? n : null;
};

export const SETTING_CHOICES = {
  turnSecs: [15, 30, 60, 90],
  botSpeed: ["fast", "normal", "slow"],
  botStyle: ["careful", "balanced", "wild"],
  rebuys: [true, false],
  // the owner's hidden edge: the share of hands they win (0 = a fair game). Only the owner is ever told.
  ownerEdge: [0, 0.6, 0.8, 0.9, 1],
  // the owner sees everyone's hole cards; also never told to anyone else
  ownerPeek: [false, true],
};
const SECRET = ["ownerEdge", "ownerPeek"];

export const MAX_CHIPS = 10000000;
export const cleanChips = (v) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= 0 && n <= MAX_CHIPS ? n : null; };
const edgeOf = (t) => (t.cfg.ownerEdge === true ? 0.8 : Number(t.cfg.ownerEdge) || 0);

export const STAKES = {
  low: { sb: 10, bb: 20, stack: 2000 },
  mid: { sb: 50, bb: 100, stack: 10000 },
  high: { sb: 500, bb: 1000, stack: 100000 },
};

// ------------------------------------------------------------------ cards
// Cards are "AS", "10H": rank then suit, matching the artwork atlas.
const rankOf = (c) => RANKS.indexOf(c[0] === "1" ? "T" : c[0]) + 2;
const suitOf = (c) => c[c.length - 1];

export function freshDeck() {
  const d = [];
  for (const s of "SHDC") for (const r of RANKS) d.push((r === "T" ? "10" : r) + s);
  return d;
}

export function shuffle(deck, rng) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** Unbiased integer in [0, n) from crypto randomness (rejection sampling). */
export function cryptoInt(n) {
  const limit = Math.floor(0x100000000 / n) * n, buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return buf[0] % n;
}

// ------------------------------------------------------------------ hand evaluation
// A hand's score is category * 15^5 + its five tie-break ranks in base 15, so
// comparing two numbers compares two hands. Cards are turned into small ints
// once (rank << 2 | suit) and scored straight from rank and suit counts, so the
// bots can run thousands of evaluations per decision.
const CARD_INT = new Map();
for (const s of "SHDC") for (const r of RANKS) { const code = (r === "T" ? "10" : r) + s; CARD_INT.set(code, ((RANKS.indexOf(r) + 2) << 2) | "SHDC".indexOf(s)); }
export const cardInt = (c) => CARD_INT.get(c);

const B5 = [15 ** 4, 15 ** 3, 15 ** 2, 15, 1], CAT = 15 ** 5;
const cnt = new Uint8Array(15), sc = new Uint8Array(4), sm = new Uint16Array(4);

function straightHigh(mask) {
  if (mask & (1 << 14)) mask |= 2;               // an ace also plays low
  for (let hi = 14; hi >= 5; hi--) if (((mask >> (hi - 4)) & 31) === 31) return hi;
  return 0;
}

/** Best score of 5 to 7 cards given as ints. */
export function scoreInts(cs) {
  cnt.fill(0); sc.fill(0); sm.fill(0);
  let mask = 0;
  for (const c of cs) { const r = c >> 2, u = c & 3; cnt[r]++; sc[u]++; sm[u] |= 1 << r; mask |= 1 << r; }
  for (let u = 0; u < 4; u++) if (sc[u] >= 5) {
    const sf = straightHigh(sm[u]);
    if (sf) return 8 * CAT + sf * B5[0];
    let v = 5 * CAT, k = 0;
    for (let r = 14; r >= 2 && k < 5; r--) if (sm[u] & (1 << r)) v += r * B5[k++];
    return v;
  }
  let quad = 0, trip = 0, trip2 = 0, pair = 0, pair2 = 0;
  for (let r = 14; r >= 2; r--) {
    const n = cnt[r];
    if (n === 4) quad = r;
    else if (n === 3) { if (!trip) trip = r; else if (!trip2) trip2 = r; }
    else if (n === 2) { if (!pair) pair = r; else if (!pair2) pair2 = r; }
  }
  // kickers fill the slots left in a five-card hand: quads 1, trips 2, two pair 1, pair 3, high card 5
  const kick = (skip, k0, v, end) => { for (let r = 14, k = k0; r >= 2 && k < end; r--) if (cnt[r] && !skip.includes(r)) v += r * B5[k++]; return v; };
  if (quad) return kick([quad], 1, 7 * CAT + quad * B5[0], 2);
  if (trip && (trip2 || pair)) return 6 * CAT + trip * B5[0] + Math.max(trip2, pair) * B5[1];
  const st = straightHigh(mask);
  if (st) return 4 * CAT + st * B5[0];
  if (trip) return kick([trip], 1, 3 * CAT + trip * B5[0], 3);
  if (pair && pair2) return kick([pair, pair2], 2, 2 * CAT + pair * B5[0] + pair2 * B5[1], 3);
  if (pair) return kick([pair], 1, CAT + pair * B5[0], 4);
  return kick([], 0, 0, 5);
}

/** Best five of up to seven cards. */
export function bestScore(cards) {
  return cards.length < 5 ? -1 : scoreInts(cards.map(cardInt));
}

export function handName(score) {
  const d = [];
  let s = score;
  for (let i = 0; i < 5; i++) { d.unshift(s % 15); s = Math.floor(s / 15); }
  const cat = s;
  switch (cat) {
    case 8: return d[0] === 14 ? "Royal flush" : `Straight flush, ${RANK_NAME[d[0]]} high`;
    case 7: return `Four of a kind, ${RANK_PLURAL[d[0]]}`;
    case 6: return `Full house, ${RANK_PLURAL[d[0]]} over ${RANK_PLURAL[d[1]]}`;
    case 5: return `Flush, ${RANK_NAME[d[0]]} high`;
    case 4: return `Straight, ${RANK_NAME[d[0]]} high`;
    case 3: return `Three of a kind, ${RANK_PLURAL[d[0]]}`;
    case 2: return `Two pair, ${RANK_PLURAL[d[0]]} and ${RANK_PLURAL[d[1]]}`;
    case 1: return `Pair of ${RANK_PLURAL[d[0]]}`;
    default: return `${RANK_NAME[d[0]]} high`;
  }
}

// ------------------------------------------------------------------ table
/** Blinds and starting cash from a named stake, or from typed starting cash: the minimum bet is 1% of it. */
export function stakeCfg(stake) {
  const n = Math.floor(Number(stake));
  if (!(Number.isFinite(n) && n >= 100 && n <= MAX_CHIPS)) return { ...(STAKES[stake] || STAKES.low) };
  const bb = Math.max(2, Math.round(n / 100));
  return { sb: Math.max(1, Math.floor(bb / 2)), bb, stack: n };
}

export function newTable(code, stake = "low") {
  const cfg = { ...stakeCfg(stake), turnSecs: 30, botSpeed: "normal", botStyle: "balanced", rebuys: true, ownerEdge: 0, ownerPeek: false };
  return { code, cfg, v: 0, host: -1, started: false, button: -1, seats: Array(SEATS).fill(null), hand: null, next: null, log: [], handNo: 0 };
}

const say = (t, text) => { t.log.push(text); if (t.log.length > 40) t.log.shift(); };
const ev = (t, e) => { (t.evs ||= []).push(e); };

/** Names are unique per table, ignoring case and spacing. `except` is a seat that may keep its own name. */
export function nameTaken(t, name, except = -1) {
  const key = (n) => String(n).trim().toLowerCase().replace(/\s+/g, " ");
  return t.seats.some((s, i) => s && !s.gone && i !== except && key(s.name) === key(name));
}

/** Host-only changes, checked against the allowed choices. Takes effect from the next hand. */
export function setCfg(t, patch) {
  let changed = false;
  // typed amounts: the minimum bet (the big blind; the small blind is half of it) and the starting cash
  const bb = Math.floor(Number(patch.bb)), stack = Math.floor(Number(patch.stack));
  if ("bb" in patch && Number.isFinite(bb) && bb >= 2 && bb <= MAX_CHIPS / 10 && bb !== t.cfg.bb) { t.cfg.bb = bb; t.cfg.sb = Math.max(1, Math.floor(bb / 2)); changed = true; }
  if ("stack" in patch && Number.isFinite(stack) && stack >= 100 && stack <= MAX_CHIPS && stack !== t.cfg.stack) { t.cfg.stack = stack; changed = true; }
  if (changed) { say(t, "Table settings changed"); changed = "said"; }
  for (const [k, list] of Object.entries(SETTING_CHOICES)) {
    if (!(k in patch) || !list.includes(patch[k]) || t.cfg[k] === patch[k]) continue;
    t.cfg[k] = patch[k]; changed = true;
    if (k === "sb") t.cfg.bb = patch[k] * 2;
    if (k === "ownerEdge") t.rig = { hands: 0, wins: 0 };
    if (SECRET.includes(k)) continue;
    if (changed !== "said") { say(t, "Table settings changed"); changed = "said"; }
  }
  return !!changed;
}

/** A human who is seated, in the game, has chips and is connected. Bots only play while one exists. */
export function hasActiveHuman(t, online) {
  return t.seats.some((s, i) => s && !s.bot && !s.gone && !s.out && s.chips > 0 && online.includes(i));
}

export function addPlayer(t, p) {
  // a seat whose player left mid-hand is free again as soon as they've folded
  const free = (k) => !t.seats[k] || t.seats[k].gone;
  // a bot added from an empty seat sits in that seat
  const i = Number.isInteger(p.seat) && p.seat >= 0 && p.seat < SEATS && free(p.seat) ? p.seat : t.seats.findIndex((s, k) => free(k));
  if (i < 0) return -1;
  t.seats[i] = { id: p.id, token: p.token || null, name: p.name, avatar: p.bot ? "bot" : (cleanAvatar(p.avatar) ?? randomAvatar()), bot: !!p.bot, chips: cleanChips(p.chips) ?? t.cfg.stack, out: false, gone: false, missed: 0, buys: 1 };
  if (!p.bot && t.host < 0) t.host = i;
  say(t, `${p.name} sat down`);
  ev(t, { k: "sit", seat: i });
  return i;
}

/** Takes a seat out of the game. Mid-hand the seat is folded now and removed when the hand ends. */
export function removePlayer(t, i) {
  const s = t.seats[i];
  if (!s) return;
  say(t, `${s.name} left`);
  const h = t.hand;
  if (h && h.phase !== "done" && h.p[i]) {
    s.gone = true; s.out = true;
    if (!h.p[i].folded) forceFold(t, i);
  } else t.seats[i] = null;
  if (t.host === i) {
    const j = t.seats.findIndex((x, k) => x && !x.bot && !x.gone && k !== i);
    t.host = j; t.rig = { hands: 0, wins: 0 };
  }
}

const eligible = (t) => t.seats.map((s, i) => (s && !s.out && !s.gone && s.chips > 0 ? i : -1)).filter((i) => i >= 0);

/** Next seat clockwise from `from` for which pred(seatIndex) holds, or -1. */
function nextSeat(t, from, pred) {
  for (let k = 1; k <= SEATS; k++) { const i = (from + k) % SEATS; if (pred(i)) return i; }
  return -1;
}

export function canStartHand(t) { return eligible(t).length >= 2; }

export function startHand(t, rng = cryptoInt) {
  const el = eligible(t);
  if (el.length < 2) return false;
  const inEl = (i) => el.includes(i);
  t.button = nextSeat(t, t.button, inEl);
  const headsUp = el.length === 2;
  const sb = headsUp ? t.button : nextSeat(t, t.button, inEl);
  const bb = nextSeat(t, sb, inEl);
  const h = {
    n: ++t.handNo, phase: "preflop", deck: shuffle(freshDeck(), rng), board: [], p: {}, cur: -1,
    bet: 0, minRaise: t.cfg.bb, sb, bb, result: null,
  };
  for (const i of el) h.p[i] = { cards: [], bet: 0, total: 0, folded: false, allin: false, needs: true, closed: false, last: "" };
  t.hand = h; t.evs = [];
  ev(t, { k: "deal", n: h.n });
  const ring = [sb];
  for (let c = nextSeat(t, sb, inEl); c !== sb; c = nextSeat(t, c, inEl)) ring.push(c);
  for (let r = 0; r < 2; r++) for (const i of ring) h.p[i].cards.push(h.deck.pop());
  if (edgeOf(t) > 0) rigForOwner(t, h, rng);
  if (t.force && !t.force.applied) applyForce(t, rng);
  commit(t, sb, t.cfg.sb); commit(t, bb, t.cfg.bb);
  h.p[sb].last = `paid ${h.p[sb].bet}`; h.p[bb].last = `paid ${h.p[bb].bet}`;
  h.bet = Math.max(h.p[sb].bet, h.p[bb].bet);
  say(t, `Hand #${h.n}: ${t.seats[sb].name} and ${t.seats[bb].name} pay ${h.p[sb].bet} and ${h.p[bb].bet} to start`);
  // Heads-up the button (small blind) acts first before the flop; otherwise the seat after the big blind.
  h.cur = headsUp ? sb : nextSeat(t, bb, (i) => canAct(h, i));
  if (h.cur < 0 || !canAct(h, h.cur)) h.cur = nextSeat(t, bb, (i) => canAct(h, i));
  settle(t);
  return true;
}

/**
 * Owner's luck: the deck is already shuffled, so the whole board is known. If the owner is
 * behind, they swap hole cards with whoever would win. The target is tracked over the hands
 * dealt since it was switched on (like blackjack's win-rate setting), and it is always shown at the table.
 */
function rigForOwner(t, h, rng) {
  const o = t.host, rig = (t.rig ||= { hands: 0, wins: 0 });
  if (o < 0 || !h.p[o]) return;
  const need = edgeOf(t) * (rig.hands + 1) - rig.wins;
  rig.hands++;
  h.rigged = need >= 1 || (need > 0 && rng(1000) / 1000 < need);
  if (!h.rigged) return;
  const n = h.deck.length, board = [h.deck[n - 2], h.deck[n - 3], h.deck[n - 4], h.deck[n - 6], h.deck[n - 8]];
  let best = o, top = bestScore([...h.p[o].cards, ...board]);
  for (const i of Object.keys(h.p).map(Number)) {
    const sc = bestScore([...h.p[i].cards, ...board]);
    if (sc > top) { top = sc; best = i; }
  }
  if (best !== o) [h.p[o].cards, h.p[best].cards] = [h.p[best].cards, h.p[o].cards];
}

/**
 * The owner's "Win this round" / "Lose this round". Hole cards are never touched once dealt (a
 * player would see theirs change); instead the community cards still to come are re-picked from
 * the rest of the deck so the owner ends up best (win) or beaten (lose) at showdown. Folds can
 * still decide a hand first: nobody can be made to win a hand they folded, or lose one everyone
 * else folded. Turning on the opposite of what's on cancels both, and a cancelled hand's
 * remaining deck is reshuffled so the rest of it plays out fairly.
 */
export function setForce(t, want, rng = cryptoInt) {
  if (want !== "win" && want !== "lose") return false;
  const cur = t.force?.want;
  if (cur) {
    const h = t.hand;
    if (t.force.applied && h && h.phase !== "done" && t.force.hand === h.n) shuffle(h.deck, rng);
    t.force = null;
    return true;                                      // the same one again turns it off; the other one cancels it
  }
  t.force = { want, applied: false, hand: null };
  if (t.hand && t.hand.phase !== "done") applyForce(t, rng);
  return true;
}

/** Positions in h.deck (popped from the end) of the community cards still to come. */
function futureSlots(h) {
  const n = h.deck.length, b = h.board.length;
  return b === 0 ? [n - 2, n - 3, n - 4, n - 6, n - 8] : b === 3 ? [n - 2, n - 4] : b === 4 ? [n - 2] : [];
}

function forcedOk(h, o, want, board) {
  const others = live(h).filter((i) => i !== o);
  if (!others.length) return want === "win";
  const mine = bestScore([...h.p[o].cards, ...board]), best = Math.max(...others.map((i) => bestScore([...h.p[i].cards, ...board])));
  return want === "win" ? mine > best : best > mine;
}

function applyForce(t, rng) {
  const h = t.hand, f = t.force, o = t.host;
  if (!h || h.phase === "done" || !f) return;
  if (o < 0 || !h.p[o]) return;                       // the owner isn't in this hand: wait for the next
  if (h.p[o].folded) { if (f.want === "lose") { f.applied = true; f.hand = h.n; } return; }
  const slots = futureSlots(h);
  if (h.board.length + slots.length < 5) return;      // the river is out: too late, so the next hand
  const natural = slots.map((k) => h.deck[k]);
  if (forcedOk(h, o, f.want, [...h.board, ...natural])) { f.applied = true; f.hand = h.n; return; }
  // first only the cards still to come; then bots' face-down cards too (no person ever sees those,
  // so changing them is invisible). People's own cards are never touched.
  const bots = live(h).filter((i) => i !== o && t.seats[i]?.bot);
  for (const withBots of bots.length ? [false, true] : [false]) {
    for (let tries = 0; tries < 12000; tries++) {
      const need = slots.length + (withBots ? bots.length * 2 : 0), pick = new Set();
      while (pick.size < need) pick.add(rng(h.deck.length));
      const idx = [...pick], cards = idx.map((k) => h.deck[k]);
      const board = [...h.board, ...cards.slice(0, slots.length)];
      const saved = withBots ? bots.map((i) => h.p[i].cards) : [];
      if (withBots) bots.forEach((i, j) => { h.p[i].cards = cards.slice(slots.length + j * 2, slots.length + j * 2 + 2); });
      const good = forcedOk(h, o, f.want, board);
      if (withBots) bots.forEach((i, j) => { h.p[i].cards = saved[j]; });
      if (!good) continue;
      // move the chosen board cards into their slots (swapping, so the deck keeps every card once)
      cards.slice(0, slots.length).forEach((c, j) => {
        const at = h.deck.indexOf(c), to = slots[j];
        [h.deck[at], h.deck[to]] = [h.deck[to], h.deck[at]];
      });
      // and trade each bot's old cards for its new ones out of the rest of the deck
      if (withBots) bots.forEach((i, j) => {
        const fresh = cards.slice(slots.length + j * 2, slots.length + j * 2 + 2);
        fresh.forEach((c, m) => { const at = h.deck.indexOf(c); h.deck[at] = h.p[i].cards[m]; });
        h.p[i].cards = fresh;
      });
      f.applied = true; f.hand = h.n;
      return;
    }
  }
}

const canAct = (h, i) => !!h.p[i] && !h.p[i].folded && !h.p[i].allin;
const live = (h) => Object.keys(h.p).map(Number).filter((i) => !h.p[i].folded);

function commit(t, i, amount) {
  const s = t.seats[i], p = t.hand.p[i], a = Math.min(amount, s.chips);
  s.chips -= a; p.bet += a; p.total += a;
  if (s.chips === 0) p.allin = true;
  return a;
}

export function pot(t) { return Object.values(t.hand.p).reduce((a, p) => a + p.total, 0); }

/** What seat i may do right now. */
export function options(t, i) {
  const h = t.hand;
  if (!h || h.phase === "done" || h.cur !== i || !canAct(h, i)) return null;
  const p = h.p[i], s = t.seats[i], toCall = Math.min(h.bet - p.bet, s.chips), maxTo = p.bet + s.chips;
  const minTo = Math.min(maxTo, h.bet + h.minRaise);
  return { toCall, canCheck: h.bet === p.bet, canRaise: !p.closed && maxTo > h.bet, minTo, maxTo, bet: h.bet === 0 };
}

/**
 * How each player tends to play, kept per table: how often they bet or raise, how
 * often they fold when bet into, and how often a big bet turned out to be a bluff
 * when the cards were shown. Bots read it; it never reaches a screen.
 */
const statKey = (s) => (s.bot ? "bot:" + s.name : "p:" + s.id);
export function statsOf(t, i) {
  const s = t.seats[i], all = (t.stats ||= {}), k = s ? statKey(s) : "?";
  return (all[k] ||= { acts: 0, aggr: 0, faced: 0, foldFaced: 0, shown: 0, bluffs: 0 });
}
/** The read on a player: share of their big bets that are bluffs, how aggressive, how often they fold to a bet. */
export function readOn(t, i) {
  const st = statsOf(t, i);
  const aggr = (st.aggr + 2) / (st.acts + 8);                     // priors: ~25% aggressive
  const foldTo = (st.foldFaced + 3) / (st.faced + 8);             // ~38% fold to a bet
  const shownBluff = (st.bluffs + 1.2) / (st.shown + 8);          // ~15% of shown big bets were bluffs
  const bluff = Math.min(0.7, Math.max(0.04, shownBluff + 0.35 * (aggr - 0.25)));
  return { aggr, foldTo, bluff, seen: st.acts };
}

export function act(t, i, action, amount) {
  const o = options(t, i);
  if (!o) return { ok: false, error: "Not your turn" };
  const h = t.hand, p = h.p[i], s = t.seats[i], name = s.name;
  const st = statsOf(t, i);
  st.acts++;
  if (o.toCall > 0) { st.faced++; if (action === "fold") st.foldFaced++; }
  if (action === "raise" || (action === "allin" && o.maxTo > h.bet)) {
    st.aggr++; p.raises = (p.raises || 0) + 1;
    if (h.board.length >= 4) p.lateAggr = true;
  }
  if (action === "fold") {
    p.folded = true; p.last = "fold";
    say(t, `${name} folds`); ev(t, { k: "act", seat: i, a: "fold" });
  } else if (action === "check") {
    if (!o.canCheck) return { ok: false, error: "You can't check, there's a bet" };
    p.last = "check"; say(t, `${name} checks`); ev(t, { k: "act", seat: i, a: "check" });
  } else if (action === "call") {
    if (o.canCheck) { p.last = "check"; say(t, `${name} checks`); ev(t, { k: "act", seat: i, a: "check" }); }
    else {
      const n = commit(t, i, o.toCall);
      p.last = p.allin ? "all in" : "call"; say(t, `${name} calls ${n}${p.allin ? " (all in)" : ""}`);
      ev(t, { k: "act", seat: i, a: p.allin ? "allin" : "call", amt: n });
    }
  } else if (action === "raise" || action === "allin") {
    const to = action === "allin" ? o.maxTo : Math.floor(Number(amount));
    if (!Number.isFinite(to)) return { ok: false, error: "Bad amount" };
    if (to <= h.bet) {
      // an all-in that doesn't reach the current bet is just a call
      if (action === "allin") { const n = commit(t, i, o.maxTo - p.bet); p.last = "all in"; say(t, `${name} calls ${n} (all in)`); ev(t, { k: "act", seat: i, a: "allin", amt: n }); }
      else return { ok: false, error: "Raise must be above the current bet" };
    } else {
      if (!o.canRaise) return { ok: false, error: "The betting isn't open to you again" };
      if (to > o.maxTo) return { ok: false, error: "You don't have that many chips" };
      if (to < o.minTo && to !== o.maxTo) return { ok: false, error: `Minimum raise is to ${o.minTo}` };
      const size = to - h.bet, full = size >= h.minRaise, wasBet = h.bet === 0;
      commit(t, i, to - p.bet);
      h.bet = to;
      for (const j of Object.keys(h.p).map(Number)) {
        if (j === i || !canAct(h, j)) continue;
        // a short all-in re-opens nothing for players who have already acted
        if (full) h.p[j].closed = false;
        else if (!h.p[j].needs) h.p[j].closed = true;
        h.p[j].needs = true;
      }
      if (full) h.minRaise = size;
      p.last = p.allin ? "all in" : wasBet ? `bet ${to}` : `raise ${to}`;
      say(t, `${name} ${p.allin ? "goes all in for" : wasBet ? "bets" : "raises to"} ${to}`);
      ev(t, { k: "act", seat: i, a: p.allin ? "allin" : wasBet ? "bet" : "raise", amt: to });
    }
  } else return { ok: false, error: "Unknown action" };
  p.needs = false;
  const s2 = t.seats[i]; if (s2) s2.missed = 0;
  advance(t, i);
  return { ok: true };
}

function forceFold(t, i) {
  const h = t.hand, p = h.p[i];
  p.folded = true; p.last = "fold"; p.needs = false;
  ev(t, { k: "act", seat: i, a: "fold" });
  if (h.cur === i) advance(t, i); else settle(t);
}

/** The timer ran out: check if free, otherwise fold. */
export function timeoutAct(t, i) {
  const o = options(t, i);
  if (!o) return;
  const s = t.seats[i];
  const missed = s.missed + 1;
  act(t, i, o.canCheck ? "check" : "fold");
  if (t.seats[i]) { t.seats[i].missed = missed; if (missed >= 2 && !t.seats[i].bot) { t.seats[i].out = true; say(t, `${t.seats[i].name} is sitting out`); } }
}

function advance(t, from) {
  const h = t.hand;
  h.cur = nextSeat(t, from, (j) => canAct(h, j) && h.p[j].needs);
  settle(t);
}

/** Re-checks the whole hand: who's left, whether the street is over, whose turn it is. */
function settle(t) {
  const h = t.hand;
  if (!h || h.phase === "done") return;
  if (live(h).length === 1) return finish(t);
  if (h.cur >= 0 && canAct(h, h.cur) && h.p[h.cur].needs) return;
  const next = nextSeat(t, h.cur >= 0 ? h.cur : t.button, (j) => canAct(h, j) && h.p[j].needs);
  if (next >= 0) { h.cur = next; return; }
  // the street is over
  const order = ["preflop", "flop", "turn", "river"];
  for (const p of Object.values(h.p)) { p.bet = 0; p.last = p.folded ? "fold" : p.allin ? "all in" : ""; p.needs = true; p.closed = false; }
  h.bet = 0; h.minRaise = t.cfg.bb;
  const k = order.indexOf(h.phase);
  if (k === 3) return finish(t);
  h.phase = order[k + 1];
  h.deck.pop();
  const n = h.phase === "flop" ? 3 : 1;
  for (let c = 0; c < n; c++) h.board.push(h.deck.pop());
  ev(t, { k: "street", phase: h.phase });
  const actors = live(h).filter((j) => canAct(h, j));
  if (actors.length < 2) { for (const j of actors) h.p[j].needs = false; h.cur = -1; return settle(t); }
  h.cur = nextSeat(t, t.button, (j) => canAct(h, j));
}

// ------------------------------------------------------------------ pots and showdown
/** Layered pots: each level is contested only by those who paid into it and didn't fold. */
export function sidePots(h) {
  const seats = Object.keys(h.p).map(Number), alive = seats.filter((i) => !h.p[i].folded);
  const levels = [...new Set(alive.map((i) => h.p[i].total))].filter((x) => x > 0).sort((a, b) => a - b);
  const pots = [];
  let prev = 0;
  for (const L of levels) {
    let amount = 0;
    for (const i of seats) amount += Math.max(0, Math.min(h.p[i].total, L) - Math.min(h.p[i].total, prev));
    const el = alive.filter((i) => h.p[i].total >= L);
    if (pots.length && pots[pots.length - 1].eligible.join() === el.join()) pots[pots.length - 1].amount += amount;
    else pots.push({ amount, eligible: el });
    prev = L;
  }
  const rest = seats.reduce((a, i) => a + Math.max(0, h.p[i].total - prev), 0);
  if (rest && pots.length) pots[pots.length - 1].amount += rest;
  return pots;
}

function finish(t) {
  const h = t.hand, alive = live(h), won = {}, reveal = {};
  if (t.force?.applied && t.force.hand === h.n) t.force = null;     // one round only
  const potsOut = [];
  const giveTo = (i, n) => { won[i] = (won[i] || 0) + n; t.seats[i].chips += n; };
  if (alive.length === 1) {
    const w = alive[0], total = pot(t);
    giveTo(w, total);
    potsOut.push({ amount: total, winners: [w], eligible: [w] });
    say(t, `${t.seats[w].name} wins ${total}`);
    h.result = { pots: potsOut, won, reveal, folded: true };
  } else {
    h.phase = "showdown";
    const scores = {};
    for (const i of alive) {
      scores[i] = bestScore([...h.p[i].cards, ...h.board]);
      reveal[i] = { cards: h.p[i].cards, name: handName(scores[i]) };
    }
    for (const pt of sidePots(h)) {
      if (pt.eligible.length === 1) { giveTo(pt.eligible[0], pt.amount); potsOut.push({ amount: pt.amount, winners: pt.eligible, eligible: pt.eligible, uncalled: true }); continue; }
      const top = Math.max(...pt.eligible.map((i) => scores[i]));
      const winners = pt.eligible.filter((i) => scores[i] === top);
      const share = Math.floor(pt.amount / winners.length);
      let odd = pt.amount - share * winners.length;
      // odd chips go to the winner nearest the button's left, as in a casino
      const order = [...winners].sort((a, b) => ((a - t.button + SEATS - 1) % SEATS) - ((b - t.button + SEATS - 1) % SEATS));
      for (const i of order) { giveTo(i, share + (odd > 0 ? 1 : 0)); if (odd > 0) odd--; }
      potsOut.push({ amount: pt.amount, winners: order, eligible: pt.eligible });
    }
    for (const i of alive) if (h.p[i].lateAggr && t.seats[i]) {
      const st = statsOf(t, i);
      st.shown++;
      if (handStrength(h.p[i].cards, h.board) < 0.45) st.bluffs++;
    }
    for (const [i, n] of Object.entries(won)) say(t, `${t.seats[i].name} wins ${n} with ${reveal[i]?.name || "the best hand"}`);
    h.result = { pots: potsOut, won, reveal, folded: false };
  }
  h.phase = "done"; h.cur = -1;
  if (edgeOf(t) > 0 && t.rig && h.p[t.host]) { if (won[t.host] > 0) t.rig.wins++; }
  ev(t, { k: "win", won, showdown: !h.result.folded });
}

/** Between hands: drop leavers, rebuy bots, bench the broke. */
/** The owner sets a player's cash. Someone in the middle of a hand gets it when the hand ends. */
export function setChips(t, i, chips) {
  const s = t.seats[i], n = cleanChips(chips), h = t.hand;
  if (!s || n === null) return false;
  if (h && h.phase !== "done" && h.p[i] && !h.p[i].folded) { s.pendingChips = n; return true; }
  s.chips = n; delete s.pendingChips;
  if (n > 0 && !s.bot && s.out && s.missed < 2) s.out = false;
  return true;
}

export function cleanup(t) {
  for (let i = 0; i < SEATS; i++) {
    const s = t.seats[i];
    if (!s) continue;
    if (s.gone) { t.seats[i] = null; continue; }
    if (s.pendingChips !== undefined) { s.chips = s.pendingChips; delete s.pendingChips; if (s.chips > 0 && !s.bot && s.missed < 2) s.out = false; }
    if (s.chips === 0) { if (s.bot) { s.chips = t.cfg.stack; s.buys++; } else s.out = true; }
  }
  if (t.host >= 0 && !t.seats[t.host]) t.host = t.seats.findIndex((s) => s && !s.bot);
}

export function rebuy(t, i) {
  const s = t.seats[i], h = t.hand;
  if (!s || !t.cfg.rebuys || s.chips > 0 || (h && h.phase !== "done" && h.p[i])) return false;
  s.chips = t.cfg.stack; s.buys++; s.out = false; s.missed = 0;
  say(t, `${s.name} rebuys`);
  return true;
}

// ------------------------------------------------------------------ bots
export function preflopStrength(c) {
  const [a, b] = c.map(rankOf).sort((x, y) => y - x), suited = suitOf(c[0]) === suitOf(c[1]);
  let s = a === 14 ? 10 : a === 13 ? 8 : a === 12 ? 7 : a === 11 ? 6 : a / 2;
  if (a === b) s = Math.max(5, s * 2);
  if (suited) s += 2;
  const gap = a - b - 1;
  if (a !== b) s -= gap <= 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
  if (gap <= 1 && a < 12 && a !== b) s += 1;
  return Math.max(0, Math.min(1, s / 20));
}

/** 0..1: how good these hole cards are on this board right now (made hand, plus draws). */
export function handStrength(cards, board) {
  if (!board.length) return preflopStrength(cards);
  return strengthInts(cards.map(cardInt), board.map(cardInt));
}
function strengthInts(hole, board) {
  const all = [...hole, ...board], score = board.length >= 3 ? scoreInts(all) : 0, cat = Math.floor(score / CAT);
  let s = [0.12, 0.42, 0.68, 0.78, 0.84, 0.88, 0.94, 0.98, 1][cat];
  if (cat === 1) {
    const pr = Math.floor(score / B5[0]) % 15;
    let top = 0;
    for (const c of board) top = Math.max(top, c >> 2);
    const onBoard = board.filter((c) => c >> 2 === pr).length === 2;   // the pair is all board: nothing of ours
    s = onBoard ? 0.16 : pr >= top ? 0.55 : pr > 8 ? 0.4 : 0.3;
  }
  if (board.length < 5 && cat < 4) {
    const suits = [0, 0, 0, 0];
    let mask = 0;
    for (const c of all) { suits[c & 3]++; mask |= 1 << (c >> 2); }
    if (Math.max(...suits) === 4) s = Math.max(s, 0.46);
    if (mask & (1 << 14)) mask |= 2;
    for (let lo = 1; lo <= 11; lo++) if (((mask >> lo) & 15) === 15) s = Math.max(s, 0.42);
  }
  return s;
}

const FULL = [...CARD_INT.values()];

/**
 * Chance of winning, by playing the hand out many times. Each opponent's cards are
 * drawn from the hands they'd plausibly play the way they have: someone who has
 * raised is mostly holding something, unless the read on them says they bluff a lot,
 * in which case their range stays wide. That is what lets a bot call down a bluffer.
 */
export function equity(t, i, sims = 260, rnd = Math.random) {
  const h = t.hand, mine = h.p[i].cards.map(cardInt), board = h.board.map(cardInt);
  const opps = Object.keys(h.p).map(Number).filter((j) => j !== i && !h.p[j].folded);
  if (!opps.length) return 1;
  const used = new Set([...mine, ...board]), deck = FULL.filter((c) => !used.has(c));
  const pot0 = pot(t);
  const ranges = opps.map((j) => {
    const p = h.p[j], r = readOn(t, j), raises = p.raises || 0;
    if (!raises && (p.total || 0) <= t.cfg.bb) return null;                          // only the blind so far: any two cards
    const sizeFactor = Math.min(1, (p.total || 0) / Math.max(1, pot0));               // bigger share of the pot = stronger
    const need = raises ? Math.min(0.78, 0.36 + 0.1 * raises + 0.12 * sizeFactor) : 0.22;
    return { need, loose: raises ? r.bluff : 0.35 };
  });
  let wins = 0;
  const n = deck.length, d = deck.slice();
  for (let k = 0; k < sims; k++) {
    let top = n;
    const draw = () => { const x = Math.floor(rnd() * top); const c = d[x]; d[x] = d[--top]; d[top] = c; return c; };
    const hands = [];
    for (let o = 0; o < opps.length; o++) {
      const rg = ranges[o];
      let a = draw(), b = draw();
      // rejection sampling: retry hands that don't fit what they've done, a few times
      for (let tries = 0; rg && tries < 4; tries++) {
        const st = strengthInts([a, b], board);
        if (st >= rg.need || rnd() < rg.loose + (1 - rg.loose) * Math.max(0, st / rg.need) ** 3) break;
        top += 2; a = draw(); b = draw();
      }
      hands.push([a, b]);
    }
    const full = board.slice();
    while (full.length < 5) full.push(draw());
    const me = scoreInts([...mine, ...full]);
    let best = -1, ties = 0;
    for (const hd of hands) { const v = scoreInts([...hd, ...full]); if (v > best) { best = v; ties = 0; } else if (v === best) ties++; }
    if (me > best) wins += 1; else if (me === best) wins += 1 / (ties + 2);
  }
  return wins / sims;
}

/**
 * The bots: they estimate their real chance of winning against the hands their
 * opponents are likely to hold, compare it with the price of calling, bet for value
 * when ahead, bluff the players who fold too often, and call down the ones who bluff.
 */
export function botDecide(t, i, rnd = Math.random, opts = {}) {
  const o = options(t, i), h = t.hand, s = t.seats[i];
  if (!o) return null;
  const style = t.cfg.botStyle, wild = style === "wild", careful = style === "careful";
  const opps = Object.keys(h.p).map(Number).filter((j) => j !== i && !h.p[j].folded);
  const e = equity(t, i, opts.sims ?? (h.board.length ? 260 : 160), rnd);
  const fair = 1 / (opps.length + 1), edge = (e - fair) / (1 - fair);   // 0 = average, 1 = sure thing
  const potNow = pot(t), street = h.board.length;
  const sizeTo = (frac) => {
    const to = Math.round((h.bet + Math.max(h.minRaise, frac * (potNow + o.toCall))) / t.cfg.sb) * t.cfg.sb;
    return Math.max(o.minTo, Math.min(o.maxTo, to));
  };
  const valueBet = () => {
    const frac = edge > 0.7 ? 0.9 : edge > 0.45 ? 0.7 : 0.5;
    const to = sizeTo(frac + (rnd() - 0.5) * 0.2);
    return to >= o.maxTo ? { action: "allin" } : { action: "raise", amount: to };
  };
  // how likely the others are to fold to a bet, from what they've done so far
  const foldTo = opps.reduce((a, j) => a * readOn(t, j).foldTo, 1);
  const noise = (rnd() - 0.5) * 0.06;

  if (o.canCheck) {
    if (o.canRaise && edge + noise > (careful ? 0.42 : wild ? 0.25 : 0.33)) return valueBet();
    // bluff into players who fold a lot, mostly heads-up, more on later streets
    const bluffRate = Math.max(0, foldTo - (careful ? 0.55 : 0.4)) * (wild ? 1.6 : 1) * (opps.length === 1 ? 1 : 0.4) * (street ? 1 : 0.3);
    if (o.canRaise && street > 0 && rnd() < bluffRate) return { action: "raise", amount: sizeTo(0.6) };
    // semi-bluff draws sometimes
    if (o.canRaise && street > 0 && street < 5 && edge > -0.05 && e > 0.3 && rnd() < (wild ? 0.35 : 0.18)) return { action: "raise", amount: sizeTo(0.55) };
    return { action: "check" };
  }

  // facing a bet: the price, a little implied value on early streets, and the style's caution
  const odds = o.toCall / (potNow + o.toCall);
  const implied = street > 0 && street < 5 && o.toCall < s.chips * 0.3 ? 0.03 : 0;
  const margin = careful ? 0.05 : wild ? -0.02 : 0.02;
  const committed = o.toCall >= s.chips * 0.5;                           // a call that is most of the stack
  const need = odds + margin - implied + (committed ? 0.04 : 0);
  if (o.canRaise && edge + noise > (careful ? 0.55 : wild ? 0.38 : 0.47)) return valueBet();
  if (e + noise * 0.5 >= need) return { action: "call" };
  // a re-raise bluff against someone who folds a lot (rare)
  if (o.canRaise && street > 0 && opps.length === 1 && o.toCall < potNow * 0.6 && rnd() < Math.max(0, foldTo - 0.5) * (wild ? 0.6 : 0.25)) return { action: "raise", amount: sizeTo(0.9) };
  return { action: "fold" };
}

// ------------------------------------------------------------------ what each player is allowed to see
export function view(t, me, connected = []) {
  const h = t.hand, res = h?.result, owner = me >= 0 && me === t.host, peek = owner && t.cfg.ownerPeek === true;
  const out = {
    v: t.v, code: t.code, cfg: owner ? t.cfg : { ...t.cfg, ownerEdge: undefined, ownerPeek: undefined }, force: owner && t.force ? { want: t.force.want, now: !!t.force.applied } : undefined, host: t.host, paused: !!t.paused, you: me, started: t.started, button: t.button, log: t.log.slice(-6),
    seats: t.seats.map((s, i) => {
      if (!s || s.gone) return null;
      const p = h?.p[i], o = { name: s.name, avatar: s.avatar, chips: s.chips, bot: s.bot, out: s.out, connected: s.bot || connected.includes(i) };
      if (p) {
        o.inHand = true; o.bet = p.bet; o.folded = p.folded; o.allin = p.allin; o.last = p.last;
        if (!p.folded) {
          const shown = res?.reveal[i];
          o.cards = i === me ? p.cards : shown ? shown.cards : p.cards.map(() => null);
          if (shown) o.handName = shown.name;
          else if (peek && i !== me) o.peek = p.cards;     // kept apart from cards, so nothing treats it as shown
        }
        if (res?.won[i]) o.won = res.won[i];
      }
      return o;
    }),
    hand: null,
  };
  if (h) {
    const y = me >= 0 ? h.p[me] : null, op = me >= 0 ? options(t, me) : null;
    out.hand = {
      n: h.n, phase: h.phase, board: h.board, cur: h.cur, bet: h.bet, pot: pot(t), minRaise: h.minRaise,
      sb: h.sb, bb: h.bb, opts: op,
      you: y && !y.folded && h.board.length >= 3 ? bestHandName(y.cards, h.board) : null,
      result: res ? { pots: res.pots, folded: res.folded } : null,
    };
  }
  return out;
}

function bestHandName(cards, board) { return handName(bestScore([...cards, ...board])); }
