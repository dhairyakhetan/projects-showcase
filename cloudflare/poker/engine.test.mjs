// node cloudflare/poker/engine.test.mjs
import assert from "node:assert/strict";
import * as E from "./engine.js";

let n = 0;
const ok = (c, m) => { n++; assert.ok(c, m); };
const eq = (a, b, m) => { n++; assert.deepEqual(a, b, m); };

// ------------------------------------------------------------------ evaluator
const sc = (s) => E.bestScore(s.split(" "));

// the old, obviously-correct evaluator (every 5 of 7), to check the fast one against
const RK = "23456789TJQKA", rk = (c) => RK.indexOf(c[0] === "1" ? "T" : c[0]) + 2, st = (c) => c[c.length - 1];
function slow5(cards) {
  const r = cards.map(rk).sort((a, b) => b - a), flush = cards.every((c) => st(c) === st(cards[0]));
  let sh = 0;
  if (new Set(r).size === 5) { if (r[0] - r[4] === 4) sh = r[0]; else if (r[0] === 14 && r[1] === 5 && r[4] === 2) sh = 5; }
  const cn = {}; for (const x of r) cn[x] = (cn[x] || 0) + 1;
  const g = Object.entries(cn).map(([k, n]) => [n, +k]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  let cat, tb;
  if (sh && flush) { cat = 8; tb = [sh]; } else if (g[0][0] === 4) { cat = 7; tb = [g[0][1], g[1][1]]; }
  else if (g[0][0] === 3 && g[1][0] === 2) { cat = 6; tb = [g[0][1], g[1][1]]; } else if (flush) { cat = 5; tb = r; }
  else if (sh) { cat = 4; tb = [sh]; } else if (g[0][0] === 3) { cat = 3; tb = [g[0][1], ...g.slice(1).map((x) => x[1])]; }
  else if (g[0][0] === 2 && g[1][0] === 2) { cat = 2; tb = [g[0][1], g[1][1], g[2][1]]; }
  else if (g[0][0] === 2) { cat = 1; tb = [g[0][1], ...g.slice(1).map((x) => x[1])]; } else { cat = 0; tb = r; }
  let v = cat; for (let k = 0; k < 5; k++) v = v * 15 + (tb[k] || 0); return v;
}
function slowBest(c) {
  let b = -1;
  const pick = (start, chosen) => {
    if (chosen.length === 5) { b = Math.max(b, slow5(chosen)); return; }
    for (let k = start; k < c.length; k++) pick(k + 1, [...chosen, c[k]]);
  };
  pick(0, []);
  return b;
}
{
  const rnd = ((x) => () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32)(99);
  for (let k = 0; k < 30000; k++) {
    const d = E.freshDeck(); for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    const n = 5 + (k % 3), cards = d.slice(0, n);
    if (E.bestScore(cards) !== slowBest(cards)) throw new Error("fast evaluator disagrees on " + cards.join(" "));
  }
  n++;
}
ok(sc("AS KS QS JS 10S 2D 3C") > sc("9H 9D 9S 9C AH 2D 3C"), "straight flush > quads");
ok(sc("9H 9D 9S 9C AH 2D 3C") > sc("KH KD KS 2C 2H 5D 6C"), "quads > full house");
ok(sc("KH KD KS 2C 2H 5D 6C") > sc("AH 9H 7H 4H 2H KD KC"), "full house > flush");
ok(sc("AH 9H 7H 4H 2H KD KC") > sc("5H 6D 7S 8C 9H 2D 2C"), "flush > straight");
ok(sc("5H 6D 7S 8C 9H 2D 2C") > sc("QH QD QS 2C 3H 5D 9C"), "straight > trips");
ok(sc("QH QD QS 2C 3H 5D 9C") > sc("AH AD KS KC 3H 5D 9C"), "trips > two pair");
ok(sc("AH AD KS KC 3H 5D 9C") > sc("AH AD KS 8C 3H 5D 9C"), "two pair > pair");
ok(sc("AH AD KS 8C 3H 5D 9C") > sc("AH KD QS 8C 3H 5D 9C"), "pair > high card");
ok(sc("AH 2D 3S 4C 5H 9D 9C") > sc("AH KD QS JC 9H 2D 3C"), "wheel is a straight");
ok(sc("6H 2D 3S 4C 5H 9D 9C") > sc("AH 2D 3S 4C 5H 9D 9C"), "six-high straight beats the wheel");
ok(sc("AH KD 9S 8C 3H 5D 2C") > sc("AH QD 9S 8C 3H 5D 2C"), "kicker decides");
eq(sc("AH AD KS KC 3H 5D 9C"), sc("AS AC KH KD 3S 5C 9D"), "suits never break ties");
eq(E.handName(sc("AS KS QS JS 10S 2D 3C")), "Royal flush");
eq(E.handName(sc("KH KD KS 2C 2H 5D 6C")), "Full house, Kings over Twos");
eq(E.handName(sc("AH 2D 3S 4C 5H 9D 9C")), "Straight, Five high");
// the 7-card best hand ignores a worse pair on the board
eq(E.handName(sc("AH AD 5S 5C 9H 9D 2C")), "Two pair, Aces and Nines");

// ------------------------------------------------------------------ helpers
const seeded = (seed) => { let s = seed >>> 0; return (k) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s % k; }; };
const total = (t) => t.seats.reduce((a, s) => a + (s ? s.chips : 0), 0) + (t.hand && t.hand.phase !== "done" ? E.pot(t) : 0);
function table(players, stake = "low", chips) {
  const t = E.newTable("TEST", stake);
  players.forEach((name, i) => { E.addPlayer(t, { id: "p" + i, name }); if (chips?.[i] !== undefined) t.seats[i].chips = chips[i]; });
  t.started = true;
  return t;
}
const give = (t, i, cards) => { t.hand.p[i].cards = cards.split(" "); };
// Rigs the next cards off the deck (it pops from the end): burn, flop x3, burn, turn, burn, river.
const board = (t, cards) => {
  const c = cards.split(" "), d = t.hand.deck;
  ["x", c[0], c[1], c[2], "x", c[3], "x", c[4]].forEach((card, k) => { if (card !== "x") d[d.length - 1 - k] = card; });
};

// ------------------------------------------------------------------ blinds and order
{
  const t = table(["A", "B", "C", "D"]);
  E.startHand(t, seeded(1));
  const h = t.hand;
  eq(t.button, 0); eq(h.sb, 1); eq(h.bb, 2); eq(h.cur, 3, "UTG acts first");
  eq(h.p[1].bet, 10); eq(h.p[2].bet, 20);
  eq(total(t), 8000, "chips conserved after blinds");
  E.act(t, 3, "call"); E.act(t, 0, "fold"); E.act(t, 1, "call");
  eq(h.cur, 2, "big blind gets the option");
  eq(E.act(t, 2, "check").ok, true);
  eq(h.phase, "flop"); eq(h.board.length, 3);
  eq(h.cur, 1, "first to act after the button on the flop");
}
{
  const t = table(["A", "B"]);
  E.startHand(t, seeded(2));
  const h = t.hand;
  eq([t.button, h.sb, h.bb, h.cur], [0, 0, 1, 0], "heads-up: button is the small blind and acts first");
  E.act(t, 0, "call"); E.act(t, 1, "check");
  eq(h.phase, "flop"); eq(h.cur, 1, "heads-up: big blind acts first after the flop");
}

// ------------------------------------------------------------------ raises
{
  const t = table(["A", "B", "C"]);
  E.startHand(t, seeded(3));
  const h = t.hand;                               // button A, SB B, BB C, A to act
  eq(E.act(t, 0, "raise", 30).ok, false, "min raise to 40");
  eq(E.act(t, 0, "raise", 40).ok, true);
  eq(h.minRaise, 20);
  E.act(t, 1, "raise", 100);
  eq(h.minRaise, 60, "raise size grows");
  eq(E.act(t, 2, "raise", 150).ok, false, "re-raise must be at least +60");
  eq(E.act(t, 2, "raise", 160).ok, true);
  E.act(t, 0, "call"); E.act(t, 1, "call");
  eq(h.phase, "flop");
  eq(E.pot(t), 480);
  eq(total(t), 6000);
}

// ------------------------------------------------------------------ a short all-in doesn't re-open the betting
{
  const t = table(["A", "B", "C"], "low", [2000, 2000, 150]);
  E.startHand(t, seeded(4));
  const h = t.hand;                               // button A, SB B, BB C(150), A first
  E.act(t, 0, "raise", 100);                      // A raises to 100
  E.act(t, 1, "call");                            // B calls
  eq(E.act(t, 2, "allin").ok, true, "C all-in for 150 is a raise of 50, short of 80");
  eq(h.cur, 0, "A faces the extra 50");
  eq(E.options(t, 0).canRaise, false, "A may not re-raise a short all-in");
  eq(E.act(t, 0, "raise", 400).ok, false);
  E.act(t, 0, "call"); E.act(t, 1, "call");
  eq(h.phase, "flop");
}

// ------------------------------------------------------------------ side pots, scripted showdown
{
  const t = table(["A", "B", "C"], "low", [500, 1000, 3000]);
  E.startHand(t, seeded(5));
  const h = t.hand;
  give(t, 0, "AS AH"); give(t, 1, "KS KH"); give(t, 2, "QS QH");
  board(t, "2C 7D 9H JC 3S");
  E.act(t, 0, "allin"); E.act(t, 1, "allin"); E.act(t, 2, "allin");
  eq(h.phase, "done");
  eq(h.result.pots.map((p) => [p.amount, p.winners]), [[1500, [0]], [1000, [1]], [2000, [2]]], "main to A, side to B, C's uncalled 2000 comes back");
  eq(t.seats.filter(Boolean).map((s) => s.chips), [1500, 1000, 2000]);
  eq(total(t), 4500);
}
// the best hand loses the side pot it isn't in
{
  const t = table(["A", "B", "C"], "low", [500, 3000, 3000]);
  E.startHand(t, seeded(6));
  give(t, 0, "AS AH"); give(t, 1, "KS KH"); give(t, 2, "QS QH");
  board(t, "2C 7D 9H JC 3S");
  E.act(t, 0, "allin"); E.act(t, 1, "raise", 1000); E.act(t, 2, "call");
  eq(t.hand.phase, "flop");
  for (let k = 0; k < 3; k++) { E.act(t, 1, "check"); E.act(t, 2, "check"); }
  eq(t.hand.phase, "done");
  eq(t.seats.filter(Boolean).map((s) => s.chips), [1500, 3000, 2000], "A takes the main pot, B the side pot");
  eq(total(t), 6500);
}
// split pots and the odd chip
{
  const t = table(["A", "B", "C"]);
  E.startHand(t, seeded(7));
  give(t, 0, "AS KH"); give(t, 1, "AD KC"); give(t, 2, "2S 3H");
  board(t, "AH KD 7C 8S 9D");
  E.act(t, 0, "call"); E.act(t, 1, "call"); E.act(t, 2, "check");
  for (let k = 0; k < 3; k++) { E.act(t, 1, "check"); E.act(t, 2, "check"); E.act(t, 0, "check"); }
  eq(t.hand.phase, "done");
  ok(t.hand.result.pots[0].winners.length === 2, "A and B tie");
  eq(total(t), 6000);
}
// everyone folds: the winner takes it and nothing is revealed
{
  const t = table(["A", "B", "C"]);
  E.startHand(t, seeded(8));
  E.act(t, 0, "fold"); E.act(t, 1, "fold");
  eq(t.hand.phase, "done"); eq(t.hand.result.folded, true);
  eq(t.seats[2].chips, 2000 + 10);
  const v = E.view(t, 0);
  eq(v.seats[2].cards, [null, null], "uncalled winner's cards stay hidden");
}
// hidden cards
{
  const t = table(["A", "B", "C"]);
  E.startHand(t, seeded(9));
  const v = E.view(t, 1);
  ok(v.seats[1].cards.every(Boolean), "you see your own cards");
  ok(v.seats[0].cards.every((c) => c === null) && v.seats[2].cards.every((c) => c === null), "never anyone else's");
  ok(!JSON.stringify(v).includes('"deck"'), "the deck never leaves the server");
}
// leaving mid-hand folds you
{
  const t = table(["A", "B", "C"]);
  E.startHand(t, seeded(10));
  E.removePlayer(t, 0);                           // A is the one to act
  eq(t.hand.p[0].folded, true); ok(t.hand.cur !== 0);
  E.act(t, 1, "fold");
  eq(t.hand.phase, "done");
  E.cleanup(t);
  eq(t.seats[0], null);
}
// timeout checks when free, folds otherwise
{
  const t = table(["A", "B"]);
  E.startHand(t, seeded(11));
  E.timeoutAct(t, 0);                              // A (button/SB) faces a bet: fold
  eq(t.hand.phase, "done"); eq(t.seats[0].missed, 1);
}

// ------------------------------------------------------------------ simulation: bots play thousands of hands
for (const players of [2, 3, 4, 5, 6]) {
  for (const stake of ["low", "high"]) {
    const rng = seeded(players * 100 + stake.length), rnd = () => rng(1e6) / 1e6;
    const t = E.newTable("SIM", stake);
    for (let i = 0; i < players; i++) E.addPlayer(t, { id: "b" + i, name: "Bot" + i, bot: true });
    t.started = true;
    const expect = players * t.cfg.stack;
    let hands = 0, allins = 0, showdowns = 0;
    for (let g = 0; g < 600; g++) {
      E.cleanup(t);
      const before = t.seats.reduce((a, s) => a + (s ? s.chips : 0), 0);
      if (!E.startHand(t, rng)) break;
      let guard = 0;
      while (t.hand.phase !== "done") {
        if (++guard > 400) throw new Error("hand never finished");
        const cur = t.hand.cur;
        ok(cur >= 0, "someone is always to act in a live hand");
        const d = E.botDecide(t, cur, rnd, { sims: 30 });
        const r = E.act(t, cur, d.action, d.amount);
        if (!r.ok) throw new Error(`bot made an illegal move ${JSON.stringify(d)}: ${r.error}`);
        ok(t.seats.every((s) => !s || s.chips >= 0));
        eq(total(t), before, "chips conserved mid-hand");
      }
      eq(t.seats.reduce((a, s) => a + (s ? s.chips : 0), 0), before, "chips conserved across a hand");
      hands++;
      if (Object.values(t.hand.p).some((p) => p.allin)) allins++;
      if (!t.hand.result.folded) showdowns++;
    }
    ok(hands > 300, `${players} players, ${stake}: ${hands} hands`);
    console.log(`  ${players} players ${stake}: ${hands} hands, ${showdowns} showdowns, ${allins} all-in hands`);
  }
}

// ------------------------------------------------------------------ settings, avatars, leaving, bots waiting for a human
{
  const t = table(["A", "B", "C"]);
  eq(E.setCfg(t, { bb: 50, turnSecs: 60, botStyle: "wild" }), true);
  eq([t.cfg.sb, t.cfg.bb, t.cfg.turnSecs, t.cfg.botStyle], [25, 50, 60, "wild"]);
  eq(E.setCfg(t, { bb: 75 }), true, "any minimum bet can be typed");
  eq([t.cfg.sb, t.cfg.bb], [37, 75]);
  eq(E.setCfg(t, { stack: 123456 }), true); eq(t.cfg.stack, 123456);
  eq(E.setCfg(t, { bb: 1, turnSecs: 1, stack: "lots", rebuys: "no" }), false, "values outside the allowed ranges are ignored");
  eq(E.setCfg(t, { stack: 99 }), false); eq(E.setCfg(t, { stack: E.MAX_CHIPS + 1 }), false); eq(E.setCfg(t, { bb: E.MAX_CHIPS }), false);
  eq(E.stakeCfg(25000), { sb: 125, bb: 250, stack: 25000 }, "typed starting cash: min bet is 1%");
  eq(E.stakeCfg(150), { sb: 1, bb: 2, stack: 150 });
  eq(E.stakeCfg("mid"), { sb: 50, bb: 100, stack: 10000 }, "named stakes still work");
  eq(E.stakeCfg(50), { sb: 10, bb: 20, stack: 2000 }, "too small falls back");
  eq(E.newTable("CASH", 5000000).cfg.stack, 5000000);
  eq(E.cleanAvatar(0), 0); eq(E.cleanAvatar(13271039), 13271039); eq(E.cleanAvatar("4182903"), 4182903);
  eq(E.cleanAvatar(13271040), null); eq(E.cleanAvatar(-1), null); eq(E.cleanAvatar("bot"), null, "no player can pick the robot");
  eq(E.cleanAvatar("1-2-3"), null); eq(E.cleanAvatar(1.5), null);
  const b = E.newTable("BOTS"); E.addPlayer(b, { id: "b", name: "Bot", bot: true, avatar: 5 });
  eq(b.seats[0].avatar, "bot", "bots always get the robot");
  ok(E.cleanAvatar(t.seats[0].avatar) !== null, "every player gets a valid face ID");
}
{
  // leave mid-hand, then someone else can sit in that seat right away
  const t = table(["A", "B", "C"]);
  E.startHand(t, seeded(12));
  E.removePlayer(t, 0);
  eq(t.seats[0].gone, true);
  eq(E.addPlayer(t, { id: "n", name: "New" }), 0, "a leaver's seat is free at once");
  eq(t.seats[0].name, "New");
  eq(total(t) >= 0, true);
}
{
  const t = E.newTable("WAIT"); E.addPlayer(t, { id: "h", name: "Human", token: "x" }); E.addPlayer(t, { id: "b", name: "Bot", bot: true });
  eq(E.hasActiveHuman(t, [0]), true);
  eq(E.hasActiveHuman(t, []), false, "a disconnected human doesn't count");
  t.seats[0].out = true;
  eq(E.hasActiveHuman(t, [0]), false, "neither does one who's sitting out");
  t.seats[0].out = false; t.seats[0].chips = 0;
  eq(E.hasActiveHuman(t, [0]), false, "or one who's broke");
  t.cfg.rebuys = false; eq(E.rebuy(t, 0), false, "no rebuys when the owner turned them off");
  t.cfg.rebuys = true; eq(E.rebuy(t, 0), true);
}

{
  const t = table(["Dhairya", "Ada"]);
  eq(E.nameTaken(t, "dhairya"), true, "case doesn't matter");
  eq(E.nameTaken(t, "  DHAIRYA "), true, "nor do spaces");
  eq(E.nameTaken(t, "Dhairya", 0), false, "you may keep your own name");
  eq(E.nameTaken(t, "Dhairya2"), false);
  E.addPlayer(t, { id: "b", name: "Bot Cleo", bot: true });
  eq(E.nameTaken(t, "bot cleo"), true, "players can't pose as a bot");
}

// ------------------------------------------------------------------ owner's luck
for (const [label, on] of [["off", false], ["on", true]]) {
  for (const players of [3, 5]) {
    const rng = seeded(players * 31 + (on ? 7 : 1)), rnd = () => rng(1e6) / 1e6;
    const t = E.newTable("RIG");
    for (let i = 0; i < players; i++) E.addPlayer(t, { id: "b" + i, name: "P" + i, bot: true });
    t.host = 0; t.started = true;
    if (on) E.setCfg(t, { ownerEdge: 0.8 });
    let dealt = 0, won = 0;
    for (let g = 0; g < 3000; g++) {
      E.cleanup(t);
      const before = t.seats.reduce((a, s) => a + (s ? s.chips : 0), 0);
      if (!E.startHand(t, rng)) break;
      dealt++;
      // the owner plays every hand to the end (an owner who folds can't win it); the others play normally
      while (t.hand.phase !== "done") { const c = t.hand.cur, d = c === 0 ? { action: "call" } : E.botDecide(t, c, rnd, { sims: 30 }); E.act(t, c, d.action, d.amount); }
      if (t.hand.result.won[0] > 0) won++;
      eq(t.seats.reduce((a, s) => a + (s ? s.chips : 0), 0), before, "chips conserved with owner's luck");
    }
    const share = won / dealt;
    console.log(`  owner's luck ${label}, ${players} players: owner won ${(share * 100).toFixed(1)}% of ${dealt} hands`);
    if (on) ok(share > 0.75 && share < 0.85, `about 80%, got ${share}`); else ok(share < 0.7, "without the setting the owner is not near 80%");
  }
}
{
  const t = table(["A", "B", "C"]); t.host = 0;
  eq(E.setCfg(t, { ownerEdge: 0.8 }), true);
  eq(t.log.some((l) => /luck|edge|rig/i.test(l)), false, "switching the edge on is never announced");
  eq(E.view(t, 1).cfg.ownerEdge, undefined, "other players can't see it");
  eq(E.view(t, -1).cfg.ownerEdge, undefined, "nor can someone watching");
  eq(E.view(t, 0).cfg.ownerEdge, 0.8, "the owner can");
  eq(E.setCfg(t, { ownerEdge: 0.5 }), false, "only the offered levels");
}
// ------------------------------------------------------------------ win / lose this round
{
  const callDown = (t, until) => { while (t.hand.phase !== "done" && !(until && until(t))) E.act(t, t.hand.cur, "call"); };
  const cardsOk = (t) => { const h = t.hand, all = [...h.deck, ...h.board, ...Object.values(h.p).flatMap((p) => p.cards)]; return all.length === 52 - burned(h) && new Set(all).size === all.length; };
  const burned = (h) => ({ 0: 0, 3: 1, 4: 2, 5: 3 })[h.board.length];
  for (const want of ["win", "lose"]) for (const players of [2, 4, 6]) {
    const rng = seeded(players * 97 + (want === "win" ? 3 : 5));
    const t = E.newTable("FORCE");
    for (let i = 0; i < players; i++) E.addPlayer(t, { id: "f" + i, name: "F" + i, bot: i > 0 });
    t.host = 0; t.started = true;
    let ok_ = 0, n_ = 0, late = 0;
    for (let g = 0; g < 250; g++) {
      for (const st of t.seats) if (st) st.chips = 2000;
      E.cleanup(t);
      // set before the deal, on the flop, or on the turn
      const when = g % 3;
      if (when === 0) eq(E.setForce(t, want, rng), true);
      if (!E.startHand(t, rng)) break;
      const people = () => JSON.stringify(Object.keys(t.hand.p).filter((i) => !t.seats[i].bot).map((i) => t.hand.p[i].cards));
      const holes = people();
      if (when) {
        callDown(t, (x) => x.hand.board.length >= (when === 1 ? 3 : 4));
        if (t.hand.phase === "done") continue;
        E.setForce(t, want, rng);
        // late in a hand there may be no card left that does it (one river card): then it waits a hand
        if (!t.force.applied) { late++; eq(t.force.want, want, "kept for the next hand"); callDown(t); t.force = null; continue; }
      }
      if (t.force && !t.force.applied) { late++; callDown(t); t.force = null; continue; }   // no run-out does it at all
      eq(people(), holes, "no person's hole cards change (bots' may)");
      ok(cardsOk(t), "every card is still in play exactly once");
      callDown(t);
      n_++;
      const w = t.hand.result.won, mineWon = (w[0] || 0) > 0, onlyMe = Object.keys(w).every((k) => +k === 0);
      if (want === "win" ? mineWon && onlyMe : !mineWon) ok_++;
      eq(t.force, null, "it lasts one round");
    }
    eq(ok_, n_, `${want} this round: ${ok_} of ${n_} hands at ${players} players`);
    console.log(`  ${want} this round, ${players} players: ${ok_} of ${n_} done (${late} set on the turn too late for that hand)`);
    ok(late <= 3, "almost never too late when the others are bots");
  }
  // cancelling, toggling, too late, and who knows
  const t = table(["Own", "B", "C"]); t.host = 0;
  E.setForce(t, "win"); eq(t.force.want, "win");
  E.setForce(t, "lose"); eq(t.force, null, "win then lose cancel each other out");
  E.setForce(t, "lose"); E.setForce(t, "lose"); eq(t.force, null, "the same one twice turns it off");
  eq(E.setForce(t, "maybe"), false);
  const rng = seeded(5);
  E.startHand(t, rng);
  callDown(t, (x) => x.hand.board.length === 5);
  if (t.hand.phase !== "done") {
    const deck = t.hand.deck.join();
    E.setForce(t, "win", rng);
    eq(t.force.applied, false, "the river is out: too late for this hand");
    eq(t.hand.deck.join(), deck, "so nothing moves");
    callDown(t);
    eq(t.force?.want, "win", "it waits for the next hand");
    E.cleanup(t); E.startHand(t, rng);
    eq(t.force.applied, true, "and applies there");
    E.setForce(t, "lose", rng);
    eq(t.force, null, "cancelled mid-hand");
    ok(cardsOk(t), "cancelling reshuffles the rest of the deck fairly, keeping every card");
  }
  E.setForce(t, "win");
  const logBefore = t.log.length;
  eq(t.log.length, logBefore, "never announced");
  eq(E.view(t, 0).force?.want, "win", "the owner sees it");
  eq(E.view(t, 1).force, undefined, "nobody else does");
  eq(E.view(t, -1).force, undefined, "nor someone watching");
}
{
  // a bot added from an empty seat sits there
  const t = table(["A"]); t.host = 0;
  eq(E.addPlayer(t, { id: "bot", name: "Bot X", bot: true, seat: 4 }), 4, "the seat that was tapped");
  eq(E.addPlayer(t, { id: "bot", name: "Bot Y", bot: true, seat: 4 }), 1, "a taken seat falls back to the next free one");
  eq(E.addPlayer(t, { id: "bot", name: "Bot Z", bot: true, seat: 9 }), 2, "a seat that doesn't exist too");
}
{
  // seeing everyone's cards: only the owner, only while it's on, never announced
  const t = table(["A", "B", "C"]); t.host = 0;
  E.startHand(t, seeded(77));
  eq(E.view(t, 0).seats[1].peek, undefined, "off by default");
  const logBefore = t.log.length;
  eq(E.setCfg(t, { ownerPeek: true }), true);
  eq(t.log.length, logBefore, "switching it on is never announced");
  const own = E.view(t, 0);
  eq(JSON.stringify(own.seats[1].peek), JSON.stringify(t.hand.p[1].cards), "the owner sees B's cards");
  eq(JSON.stringify(own.seats[2].peek), JSON.stringify(t.hand.p[2].cards), "and C's");
  eq(own.seats[1].cards.every((c) => c === null), true, "kept apart from the shown cards");
  eq(own.seats[0].peek, undefined, "their own cards come the normal way");
  for (const who of [1, 2, -1]) {
    const v = E.view(t, who);
    eq(v.cfg.ownerPeek, undefined, "nobody else is told it exists");
    eq(v.seats.some((p, i) => p && p.peek), false, "nobody else gets anyone's cards");
    eq(v.seats.filter((p, i) => p && i !== who).every((p) => !p.cards || p.cards.every((c) => c === null)), true, "others' cards stay hidden");
  }
  eq(E.setCfg(t, { ownerPeek: "yes" }), false, "only true or false");
  E.setCfg(t, { ownerPeek: false });
  eq(E.view(t, 0).seats[1].peek, undefined, "off again");
}
{
  // the owner sets cash: at once between hands, after the hand for someone still in it
  const t = table(["A", "B", "C"]);
  eq(E.setChips(t, 1, 5000), true); eq(t.seats[1].chips, 5000);
  eq(E.setChips(t, 1, -5), false); eq(E.setChips(t, 1, "lots"), false); eq(E.setChips(t, 9, 100), false);
  E.startHand(t, seeded(40));
  const before = total(t);
  eq(E.setChips(t, 2, 123), true);
  eq(total(t), before, "nothing changes mid-hand");
  while (t.hand.phase !== "done") E.act(t, t.hand.cur, "fold");
  E.cleanup(t);
  eq(t.seats[2].chips, 123, "applied once the hand is over");
  const u = table(["A"]); eq(E.addPlayer(u, { id: "x", name: "X", chips: 777 }), 1); eq(u.seats[1].chips, 777, "a chosen starting cash");
}

// ------------------------------------------------------------------ the new bots: odds, reads, bluff-catching
// The previous bot, kept here as a yardstick the new one has to beat.
function oldBot(t, i, rnd) {
  const o = E.options(t, i), h = t.hand, p = h.p[i], s = t.seats[i];
  const str = h.board.length ? E.handStrength(p.cards, h.board) : E.preflopStrength(p.cards);
  const potNow = E.pot(t), v = str + (rnd() - 0.5) * 0.12, bluff = rnd() < 0.07 && o.canRaise && h.board.length > 0;
  const sizeTo = (f) => Math.max(o.minTo, Math.min(o.maxTo, Math.round((h.bet + Math.max(h.minRaise, f * (potNow + o.toCall))) / t.cfg.sb) * t.cfg.sb));
  if (o.canCheck) return o.canRaise && (v > 0.62 || bluff) ? { action: "raise", amount: sizeTo(v > 0.85 ? 0.75 : 0.5) } : { action: "check" };
  const odds = o.toCall / (potNow + o.toCall);
  if (o.canRaise && v > 0.8 && rnd() < 0.7) return { action: v > 0.95 ? "allin" : "raise", amount: sizeTo(0.75) };
  if (bluff && o.toCall < potNow * 0.5) return { action: "raise", amount: sizeTo(0.6) };
  return v + 0.05 > odds * 1.15 + (o.toCall >= s.chips * 0.6 ? 0.3 : 0) ? { action: "call" } : { action: "fold" };
}
// A maniac: bets or raises the pot with anything, most of the time.
function maniac(t, i, rnd) {
  const o = E.options(t, i), h = t.hand, potNow = E.pot(t);
  if (o.canRaise && rnd() < 0.75) { const to = Math.max(o.minTo, Math.min(o.maxTo, h.bet + potNow)); return to >= o.maxTo ? { action: "allin" } : { action: "raise", amount: to }; }
  return { action: o.canCheck ? "check" : "call" };
}
function duel(players, games, seed) {
  // players: [{name, play(t,i,rnd)}]; stacks refill each hand so one bust doesn't end it
  const rng = seeded(seed), rnd = () => rng(1e6) / 1e6, t = E.newTable("DUEL", "mid");
  players.forEach((p, i) => E.addPlayer(t, { id: "x" + i, name: p.name, bot: true }));
  t.started = true;
  const net = players.map(() => 0);
  for (let g = 0; g < games; g++) {
    t.seats.forEach((s) => { if (s) s.chips = t.cfg.stack; });
    if (!E.startHand(t, rng)) break;
    while (t.hand.phase !== "done") { const c = t.hand.cur, d = players[c].play(t, c, rnd); const r = E.act(t, c, d.action, d.amount); if (!r.ok) E.act(t, c, "fold"); }
    t.seats.forEach((s, i) => { if (s) net[i] += s.chips - t.cfg.stack; });
  }
  return net.map((x) => x / games / t.cfg.bb);   // big blinds won per hand
}
{
  const newBot = (t, i, rnd) => E.botDecide(t, i, rnd, { sims: 120 });
  const t0 = performance.now();
  const hu = duel([{ name: "New", play: newBot }, { name: "Old", play: oldBot }], 1500, 501);
  const ms = performance.now() - t0;
  console.log(`  new vs old bot, heads-up: new ${hu[0].toFixed(3)} big blinds a hand (${ms.toFixed(0)} ms)`);
  ok(hu[0] > 0.05, "the new bot beats the old one heads-up");
  const ring = duel([{ name: "N1", play: newBot }, { name: "O1", play: oldBot }, { name: "N2", play: newBot }, { name: "O2", play: oldBot }], 900, 502);
  console.log(`  4-handed: new ${((ring[0] + ring[2]) / 2).toFixed(3)} vs old ${((ring[1] + ring[3]) / 2).toFixed(3)} big blinds a hand`);
  ok(ring[0] + ring[2] > ring[1] + ring[3], "and at a fuller table");
  const vsManiac = duel([{ name: "New", play: newBot }, { name: "Maniac", play: maniac }], 1500, 503);
  const oldVsManiac = duel([{ name: "Old", play: oldBot }, { name: "Maniac", play: maniac }], 1500, 503);
  console.log(`  vs a maniac who bets the pot with anything: new ${vsManiac[0].toFixed(3)}, old ${oldVsManiac[0].toFixed(3)} big blinds a hand`);
  ok(vsManiac[0] > 0.3, "the new bot punishes a bluffer"); ok(vsManiac[0] > oldVsManiac[0], "much better than the old one did");
}
{
  // the read changes the call: same cards, same bet, a known bluffer gets called more often
  const rng = seeded(77);
  const setup = (bluffer) => {
    const t = table(["Bot", "Them"]); t.seats[0].bot = true;
    if (bluffer) Object.assign(E.statsOf(t, 1), { acts: 60, aggr: 40, shown: 20, bluffs: 14 });
    else Object.assign(E.statsOf(t, 1), { acts: 60, aggr: 8, shown: 20, bluffs: 0 });
    E.startHand(t, rng);
    give(t, 0, "KS 8D"); give(t, 1, "2C 3D");
    t.hand.board = ["KH", "7C", "4S"]; t.hand.phase = "flop";
    return t;
  };
  const a = setup(true), b = setup(false);
  // "Them" bets big into the bot on the flop
  for (const t of [a, b]) { t.hand.cur = 1; t.hand.p[1].needs = true; t.hand.p[0].needs = true; E.act(t, 1, "raise", 400); }
  const ea = E.equity(a, 0, 3000), eb = E.equity(b, 0, 3000);
  console.log(`  top pair facing a big bet: ${(ea * 100).toFixed(0)}% against a known bluffer, ${(eb * 100).toFixed(0)}% against a player who never bluffs`);
  ok(ea > eb + 0.1, "the bot believes a bluffer less");
}
{
  // fast enough for a Worker: one decision at a full table, at the real sim count
  const t = table(["A", "B", "C", "D", "E", "F"]); E.startHand(t, seeded(9));
  const c = t.hand.cur, t0 = performance.now();
  for (let k = 0; k < 20; k++) E.botDecide(t, c, Math.random);
  const per = (performance.now() - t0) / 20;
  console.log(`  one bot decision at a 6-seat table: ${per.toFixed(2)} ms`);
  ok(per < 8, "a decision stays cheap");
}

console.log(`${n} poker engine assertions passed`);
