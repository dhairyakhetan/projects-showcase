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
  sb: [5, 10, 25, 50, 100, 500],
  stack: [1000, 2000, 5000, 10000, 20000, 100000],
  turnSecs: [15, 30, 60, 90],
  botSpeed: ["fast", "normal", "slow"],
  botStyle: ["careful", "balanced", "wild"],
  rebuys: [true, false],
  // the owner's hidden edge: the share of hands they win (0 = a fair game). Only the owner is ever told.
  ownerEdge: [0, 0.6, 0.8, 0.9, 1],
};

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
// comparing two numbers compares two hands.
function score5(cards) {
  const r = cards.map(rankOf).sort((a, b) => b - a);
  const flush = cards.every((c) => suitOf(c) === suitOf(cards[0]));
  let straightHigh = 0;
  if (new Set(r).size === 5) {
    if (r[0] - r[4] === 4) straightHigh = r[0];
    else if (r[0] === 14 && r[1] === 5 && r[4] === 2) straightHigh = 5;
  }
  const counts = {};
  for (const x of r) counts[x] = (counts[x] || 0) + 1;
  const groups = Object.entries(counts).map(([k, n]) => [n, +k]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  let cat, tb;
  if (straightHigh && flush) { cat = 8; tb = [straightHigh]; }
  else if (groups[0][0] === 4) { cat = 7; tb = [groups[0][1], groups[1][1]]; }
  else if (groups[0][0] === 3 && groups[1][0] === 2) { cat = 6; tb = [groups[0][1], groups[1][1]]; }
  else if (flush) { cat = 5; tb = r; }
  else if (straightHigh) { cat = 4; tb = [straightHigh]; }
  else if (groups[0][0] === 3) { cat = 3; tb = [groups[0][1], ...groups.slice(1).map((g) => g[1])]; }
  else if (groups[0][0] === 2 && groups[1][0] === 2) { cat = 2; tb = [groups[0][1], groups[1][1], groups[2][1]]; }
  else if (groups[0][0] === 2) { cat = 1; tb = [groups[0][1], ...groups.slice(1).map((g) => g[1])]; }
  else { cat = 0; tb = r; }
  let s = cat;
  for (let i = 0; i < 5; i++) s = s * 15 + (tb[i] || 0);
  return s;
}

/** Best five of up to seven cards. */
export function bestScore(cards) {
  const n = cards.length;
  if (n < 5) return -1;
  let best = -1;
  for (let a = 0; a < n - 4; a++) for (let b = a + 1; b < n - 3; b++) for (let c = b + 1; c < n - 2; c++)
    for (let d = c + 1; d < n - 1; d++) for (let e = d + 1; e < n; e++) {
      const s = score5([cards[a], cards[b], cards[c], cards[d], cards[e]]);
      if (s > best) best = s;
    }
  return best;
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
export function newTable(code, stake = "low") {
  const cfg = { ...(STAKES[stake] || STAKES.low), turnSecs: 30, botSpeed: "normal", botStyle: "balanced", rebuys: true, ownerEdge: 0 };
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
  for (const [k, list] of Object.entries(SETTING_CHOICES)) {
    if (!(k in patch) || !list.includes(patch[k]) || t.cfg[k] === patch[k]) continue;
    t.cfg[k] = patch[k]; changed = true;
    if (k === "sb") t.cfg.bb = patch[k] * 2;
    if (k === "ownerEdge") t.rig = { hands: 0, wins: 0 };
    else if (changed !== "said") { say(t, "Table settings changed"); changed = "said"; }
  }
  return !!changed;
}

/** A human who is seated, in the game, has chips and is connected. Bots only play while one exists. */
export function hasActiveHuman(t, online) {
  return t.seats.some((s, i) => s && !s.bot && !s.gone && !s.out && s.chips > 0 && online.includes(i));
}

export function addPlayer(t, p) {
  // a seat whose player left mid-hand is free again as soon as they've folded
  const i = t.seats.findIndex((s) => !s || s.gone);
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

export function act(t, i, action, amount) {
  const o = options(t, i);
  if (!o) return { ok: false, error: "Not your turn" };
  const h = t.hand, p = h.p[i], s = t.seats[i], name = s.name;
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
function preflopStrength(c) {
  const [a, b] = c.map(rankOf).sort((x, y) => y - x), suited = suitOf(c[0]) === suitOf(c[1]);
  let s = a === 14 ? 10 : a === 13 ? 8 : a === 12 ? 7 : a === 11 ? 6 : a / 2;
  if (a === b) s = Math.max(5, s * 2);
  if (suited) s += 2;
  const gap = a - b - 1;
  if (a !== b) s -= gap <= 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
  if (gap <= 1 && a < 12 && a !== b) s += 1;
  return Math.max(0, Math.min(1, s / 20));
}

function postflopStrength(cards, board) {
  const sc = bestScore([...cards, ...board]), cat = Math.floor(sc / 15 ** 5);
  let s = [0.12, 0.42, 0.68, 0.78, 0.84, 0.88, 0.94, 0.98, 1][cat];
  if (cat === 1) {
    const pairRank = Math.floor(sc / 15 ** 4) % 15, boardTop = Math.max(...board.map(rankOf));
    s = pairRank >= boardTop ? 0.55 : pairRank > 8 ? 0.42 : 0.3;
  }
  if (board.length < 5 && cat < 4) {
    const all = [...cards, ...board], suits = {};
    for (const c of all) suits[suitOf(c)] = (suits[suitOf(c)] || 0) + 1;
    if (Math.max(...Object.values(suits)) === 4) s = Math.max(s, 0.46);
    const rs = [...new Set(all.map(rankOf))].sort((x, y) => x - y);
    for (let k = 0; k + 3 < rs.length; k++) if (rs[k + 3] - rs[k] === 3) s = Math.max(s, 0.4);
  }
  return s;
}

/** A simple but not silly opponent: hand strength against pot odds, with a little bluffing. */
export function botDecide(t, i, rnd = Math.random) {
  const o = options(t, i), h = t.hand, p = h.p[i], s = t.seats[i];
  if (!o) return null;
  const str = h.board.length ? postflopStrength(p.cards, h.board) : preflopStrength(p.cards);
  const style = t.cfg.botStyle, shift = style === "wild" ? 0.12 : style === "careful" ? -0.08 : 0;
  const potNow = pot(t), jitter = (rnd() - 0.5) * 0.12, v = str + jitter + shift;
  const bluff = rnd() < (style === "wild" ? 0.2 : style === "careful" ? 0.02 : 0.07) && o.canRaise && h.board.length > 0;
  const sizeTo = (frac) => {
    const to = Math.round((h.bet + Math.max(h.minRaise, frac * (potNow + o.toCall))) / t.cfg.sb) * t.cfg.sb;
    return Math.max(o.minTo, Math.min(o.maxTo, to));
  };
  if (o.canCheck) {
    if (o.canRaise && (v > 0.62 || bluff)) return { action: "raise", amount: sizeTo(v > 0.85 ? 0.75 : 0.5) };
    return { action: "check" };
  }
  const odds = o.toCall / (potNow + o.toCall);
  const bigBet = o.toCall >= s.chips * 0.6;
  if (o.canRaise && v > 0.8 && rnd() < 0.7) return { action: v > 0.95 ? "allin" : "raise", amount: sizeTo(0.75) };
  if (bluff && o.toCall < potNow * 0.5) return { action: "raise", amount: sizeTo(0.6) };
  if (v + 0.05 > odds * 1.15 + (bigBet ? 0.3 : 0)) return { action: "call" };
  return { action: "fold" };
}

// ------------------------------------------------------------------ what each player is allowed to see
export function view(t, me, connected = []) {
  const h = t.hand, res = h?.result;
  const out = {
    v: t.v, code: t.code, cfg: me >= 0 && me === t.host ? t.cfg : { ...t.cfg, ownerEdge: undefined }, host: t.host, paused: !!t.paused, you: me, started: t.started, button: t.button, log: t.log.slice(-6),
    seats: t.seats.map((s, i) => {
      if (!s || s.gone) return null;
      const p = h?.p[i], o = { name: s.name, avatar: s.avatar, chips: s.chips, bot: s.bot, out: s.out, connected: s.bot || connected.includes(i) };
      if (p) {
        o.inHand = true; o.bet = p.bet; o.folded = p.folded; o.allin = p.allin; o.last = p.last;
        if (!p.folded) {
          const shown = res?.reveal[i];
          o.cards = i === me ? p.cards : shown ? shown.cards : p.cards.map(() => null);
          if (shown) o.handName = shown.name;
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
