// Plays thousands of online rounds with random decisions and checks the things that matter:
// chips are conserved, the player is never told the hole card early, and a table that is
// thrown away and rebuilt from storage between every action (as a Durable Object can be) plays on identically.
import { newTable, sit, placeBet, unbet, deal, dealerGo, answer, rebuy, leave, schedule, fire, view, phaseOf, roleOf, advance, DEALER_MS, PLAYER_MS } from "./online.js";
import { PRESETS } from "../../public/blackjack/js/store.js";

let checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { console.error("FAIL:", msg); process.exit(1); } };
const stored = (t) => JSON.parse(JSON.stringify(t));                 // what a Durable Object would hand back after being evicted
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const online = { dealer: true, player: true };

function setup(rules, stake = "mid") {
  let t = newTable("TEST", stake, rules);
  ok(sit(t, "dealer", "D".repeat(16), "Dee").ok, "dealer sits");
  ok(sit(t, "player", "P".repeat(16), "Pat").ok, "player sits");
  return t;
}

function checkViews(t, now) {
  const d = view(t, "dealer", online, now), p = view(t, "player", online, now);
  ok(!JSON.stringify(d).includes("DDDDDDDD") && !JSON.stringify(p).includes("PPPPPPPP"), "tokens never leave the server");
  if (!t.hand) return;
  ok(d.round.events.length === p.round.events.length, "both see the same number of events");
  d.round.events.forEach((e, i) => {
    const pe = p.round.events[i];
    if (e.kind === "deal" && e.to === "dealer" && e.faceUp === false) ok(pe.card === null && e.card, "the player gets no hole card, the dealer does");
    else if (e.kind === "peek") ok(!("dealerBlackjack" in pe), "the player isn't told about a dealer blackjack before the reveal");
    else ok(JSON.stringify(e) === JSON.stringify(pe), "everything else is shown the same to both");
  });
  ok(p.round.ask === null || d.round.ask === null, "the dealer never gets the player's question");
  ok(d.round.wait === p.round.wait, "both agree what the table is waiting for");
}

function playRound(t, strategy = "random") {
  t = stored(t);
  const bet = Math.max(1000, Math.min(t.player.chips, 100 * Math.floor(Math.random() * 40 + 10)));
  ok(placeBet(t, "player", bet) === null, "bet accepted");
  t = stored(t);
  ok(deal(t, "dealer") === null, "dealt");
  let steps = 0, asked = false, gateSeen = new Set();
  for (;;) {
    t = stored(t);
    checkViews(t, 1000);
    const h = t.hand;
    if (h.over) break;
    ok(++steps < 200, "round ends");
    if (h.ask) {
      asked = true;
      const a = h.ask;
      // wrong answers are refused and change nothing
      const before = JSON.stringify(t);
      ok(answer(t, "player", a.kind === "action" ? "nonsense" : "maybe") !== null, "a bad answer is refused");
      ok(answer(t, "dealer", false) !== null, "the dealer can't answer for the player");
      ok(JSON.stringify(t) === before, "a refused answer changes nothing");
      const v = a.kind === "action" ? pick(a.legal.filter((x) => strategy === "stand" ? x === "stand" : true)) : Math.random() < 0.5 && (a.kind !== "insurance" || a.canAfford);
      ok(answer(t, "player", v) === null, "answer accepted");
    } else if (h.gate) {
      gateSeen.add(h.gate);
      ok(dealerGo(t, "player") !== null, "the player can't take the dealer's step");
      const rel = h.released;
      ok(dealerGo(t, "dealer") === null, "dealer step accepted");
      ok(t.hand.released > rel, "the dealer's step released something");
    } else ok(false, "stuck: nothing to answer and nothing to take");
  }
  return { t, gateSeen };
}

function session(label, rules, rounds) {
  let t = setup(rules), gates = new Set(), rebuys = 0;
  for (let i = 0; i < rounds; i++) {
    if (t.player.chips < t.rules.min_bet) { ok(rebuy(t, "player") === null, "rebuy"); rebuys++; ok(t.player.chips === t.start, "fresh chips"); }
    const r = playRound(t, i % 3 === 0 ? "stand" : "random");
    t = r.t; r.gateSeen.forEach((g) => gates.add(g));
    ok(t.houseNet === t.start - t.player.chips, `chips are conserved (house ${t.houseNet}, player ${t.player.chips})`);
    ok(t.player.chips >= 0, "no negative chips");
    ok(t.last.n === t.handNo, "result recorded");
  }
  console.log(`${label.padEnd(10)} ${rounds} rounds: dealer steps seen [${[...gates].join(", ")}], rebuys ${rebuys}, player ${t.player.chips / 100}`);
  return t;
}

// ---- seats
{
  const t = newTable("SEAT", "low", {});
  ok(phaseOf(t) === "waiting", "empty table waits");
  ok(sit(t, "dealer", "a".repeat(16), "A").ok, "first dealer");
  ok(sit(t, "dealer", "b".repeat(16), "B").err === "taken", "a second dealer is refused");
  ok(sit(t, "dealer", "b".repeat(16), "B").free[0] === "player", "and told which seat is free");
  ok(sit(t, "dealer", "a".repeat(16), "A").ok, "your own seat is handed back");
  ok(sit(t, "player", "a".repeat(16), "A").role === "dealer", "one person can't take both seats");
  ok(sit(t, "player", "b".repeat(16), "B").ok, "player sits");
  ok(phaseOf(t) === "betting", "two people: betting");
  {
    const j = newTable("JOIN", 25000, {});
    ok(j.start === 2500000, "typed starting chips, in cents");
    ok(newTable("J2", 50, {}).start === 1000000 && newTable("J3", "high", {}).start === 100000000, "too small falls back; named stakes still work");
    ok(sit(j, "dealer", "c".repeat(16), "C").ok, "the maker takes the dealer");
    ok(sit(j, "any", "d".repeat(16), "D").ok && j.player?.name === "D", "joining takes the free seat (player)");
    const k = newTable("JOIN2", "low", {});
    sit(k, "player", "e".repeat(16), "E");
    ok(sit(k, "any", "f".repeat(16), "F").ok && k.dealer?.name === "F", "joining takes the free seat (dealer)");
    ok(sit(k, "any", "g".repeat(16), "G").err === "taken", "a full table still says so");
  }
  ok(placeBet(t, "dealer", 1000) !== null, "only the player bets");
  ok(placeBet(t, "player", 500) !== null, "below the minimum");
  ok(placeBet(t, "player", t.player.chips + 100) !== null, "more than you have");
  ok(placeBet(t, "player", t.player.chips) === null, "the whole balance is a valid bet");
  ok(phaseOf(t) === "ready", "bet placed");
  ok(unbet(t, "player") === null && phaseOf(t) === "betting", "bet taken back");
  ok(deal(t, "dealer") !== null, "can't deal without a bet");
  ok(t.rules.max_bet >= 1e12, "online has no table limit, only the balance");
}

// ---- rounds, under several rule sets
const rules = (k) => PRESETS[k][2];
session("classic", rules("classic"), 1500);
session("european", rules("european"), 1500);
session("double", rules("downtown"), 1000);
session("single 6:5", rules("single"), 1500);     // one deck: also exercises a reshuffle in the middle of a round

// ---- timers
{
  let t = setup(rules("classic"));
  placeBet(t, "player", 5000);
  let n = schedule(t, 0);
  ok(n.kind === "deal" && n.at === DEALER_MS, "the dealer has 30 s to deal");
  ok(fire(t, 1000) === false, "nothing due yet");
  ok(fire(t, DEALER_MS) === true && t.hand && t.hand.n === 1, "an idle dealer is dealt for");
  let guard = 0, now = DEALER_MS;
  while (!t.hand.over && guard++ < 200) {
    const n2 = schedule(t, now);
    ok(["player", "dealer"].includes(n2.kind), "someone is being waited on");
    now = n2.at;
    ok(fire(t, now) === true, "timeout acts");
  }
  ok(t.hand.over, "a table nobody touches still finishes the hand (player stands, dealer plays on)");
  void PLAYER_MS;
}

// ---- leaving
for (const who of ["dealer", "player"]) {
  let t = setup(rules("classic"));
  placeBet(t, "player", 5000); deal(t, "dealer");
  t = stored(t);
  if (who === "player") {
    leave(t, "player");
    ok(t.hand.over && t.player === null, "a player who leaves has the hand played out");
  } else {
    leave(t, "dealer");
    ok(t.dealer === null, "dealer seat is empty");
    let g = 0;
    while (!t.hand.over && g++ < 20) { const a = t.hand.ask; if (!a) break; answer(t, "player", a.kind === "action" ? "stand" : false); }
    ok(t.hand.over, "the player can finish the hand without a dealer (the house plays itself)");
    ok(phaseOf(t) === "waiting", "then the table waits for a dealer");
  }
}

console.log(`all ${checks} checks passed`);
