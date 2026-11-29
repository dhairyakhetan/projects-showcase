// node cloudflare/poker/engine.test.mjs
import assert from "node:assert/strict";
import * as E from "./engine.js";

let n = 0;
const ok = (c, m) => { n++; assert.ok(c, m); };
const eq = (a, b, m) => { n++; assert.deepEqual(a, b, m); };

// ------------------------------------------------------------------ evaluator
const sc = (s) => E.bestScore(s.split(" "));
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
        const d = E.botDecide(t, cur, rnd);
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
  eq(E.setCfg(t, { sb: 25, turnSecs: 60, botStyle: "wild" }), true);
  eq([t.cfg.sb, t.cfg.bb, t.cfg.turnSecs, t.cfg.botStyle], [25, 50, 60, "wild"]);
  eq(E.setCfg(t, { sb: 7, turnSecs: 1, stack: "lots", rebuys: "no" }), false, "values outside the allowed lists are ignored");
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
      while (t.hand.phase !== "done") { const c = t.hand.cur, d = c === 0 ? { action: "call" } : E.botDecide(t, c, rnd); E.act(t, c, d.action, d.amount); }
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

console.log(`${n} poker engine assertions passed`);
