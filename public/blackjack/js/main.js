// Boot: the loading screen, then the app. Everything is plain JavaScript; the
// game's rules live in engine.js and are shared by every screen.
import { App } from "./core.js";
import { Store } from "./store.js";
import { Sound } from "./sound.js";
import { Assets } from "./assets.js";
import { MenuScene } from "./menu.js";
import { IntroScene } from "./intro.js";
import { TableScene } from "./table.js";
import { StatsScene } from "./stats.js";
import { SettingsScene } from "./settings.js";
import { OnlineScene } from "./online.js";
import { Net, identity, saveIdentity, newCode, rememberTable } from "./net.js";
import { askMoney } from "./money.js";

const $ = (id) => document.getElementById(id);
const stage = $("stage"), canvas = $("game");

const store = new Store();
const sound = new Sound(store);
const assets = new Assets(store.settings.felt);
const app = new App(canvas, store, sound, assets);
window.BJ = app;                                    // handy in the console and for tests

const SCENES = { menu: MenuScene, intro: IntroScene, table: TableScene, stats: StatsScene, settings: SettingsScene, online: OnlineScene };
app.goto = (name, opts = {}) => app.setScene(SCENES[name], opts);
app.quit = () => { store.save(); location.href = "/home"; };

/** Play: the walk-in (depending on settings), then the table. Waits for any artwork still on its way. */
app.startPlay = async () => {
  // the walk-in is a wide scene, so a phone held upright goes straight to its upright table
  const upright = stage.clientHeight > stage.clientWidth && stage.clientWidth < 700;
  const s = store.settings, skip = upright || s.intro === "never" || (s.intro === "session" && app.session.introSeen);
  const need = [`felt_${s.felt}`, "felt_green", ...(skip ? [] : ["intro", "intro_bg"])];
  if (need.some((n) => !assets.img[n])) app.toast("Setting up the table ...", "info", 2);
  await Promise.all(need.map((n) => assets.ready(n)));
  app.goto(skip ? "table" : "intro");
};

// ------------------------------------------------------------------ a text box over the canvas (a real input, so phones get a keyboard)
app.ask = ({ label, value = "", max = 14, upper = false }) => new Promise((resolve) => {
  const box = $("ask"), input = $("aski"), form = $("askf");
  $("askl").textContent = label; input.maxLength = max; input.value = value;
  input.style.textTransform = upper ? "uppercase" : "none";
  input.style.fontSize = String(value).length > 16 ? "14px" : "";   // a whole link fits
  box.hidden = false; app.locked = true;
  setTimeout(() => { input.focus(); input.select(); }, 30);
  const done = (v) => { box.hidden = true; form.onsubmit = null; $("askx").onclick = null; box.onkeydown = null; canvas.focus(); resolve(v); };
  form.onsubmit = (e) => { e.preventDefault(); done(input.value.trim() || null); };
  $("askx").onclick = () => done(null);
  box.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Escape") done(null); };
});

app.playerName = async () => {
  const id = identity();
  if (id.name) return id.name;
  const n = await app.ask({ label: "What should the table call you?", value: "" });
  if (!n) return null;
  id.name = n.replace(/[<>]/g, "").slice(0, 14); saveIdentity(id);
  return id.name;
};

// ------------------------------------------------------------------ play online: pick a side, then make a table or join one
const waitFor = (net) => new Promise((resolve) => {
  const timer = setTimeout(() => resolve({ err: "Can't reach the online server right now" }), 8000);
  net.on.state = (state) => { clearTimeout(timer); resolve({ state }); };
  net.on.taken = (taken) => { clearTimeout(timer); resolve({ taken }); };
  net.on.error = (msg, fatal) => { if (fatal) { clearTimeout(timer); resolve({ err: msg, collide: /taken/.test(msg) }); } };
});

const lastStake = () => { try { return Number(localStorage.getItem("bj-online-stake")) || 0; } catch { return 0; } };

app.playOnline = async ({ code } = {}) => {
  const mine = identity().last;
  let role = code && mine && mine.room === code ? mine.role : null;                 // reloaded, or the same invite again: straight back to your seat
  let create = false, stake = "mid";
  // first: a new table or a friend's; then which side of it you're on
  if (!code) {
    const how = await app.openModal({ title: "Play online", width: 700, cancel: null,
      body: "Two people, one table, no bots. Start a new table, or join the one your friend made?",
      buttons: [{ label: "Create a table", value: "create", style: "gold" }, { label: "Join with a code", value: "join", style: "dark" }, { label: "Back", value: null, style: "dark" }] });
    if (!how) return;
    if (how === "join") {
      const c = await app.ask({ label: "Table code, four letters like MOKA. Read it off your friend's screen.", max: 4, upper: true });
      if (!c) return;
      if (!/^[a-z]{4}$/i.test(c)) { app.toast("A table code is four letters", "bad"); return; }
      code = c.toUpperCase();
    } else create = true;
  }
  // only whoever makes the table picks a side; someone joining takes the seat that's left
  if (!role && create) role = await app.openModal({ title: "Your table: which side are you?", width: 700, cancel: null,
    body: "The dealer runs the table and plays the house. The player bets and plays the hand.",
    buttons: [{ label: "Dealer", value: "dealer", style: "gold" }, { label: "Player", value: "player", style: "gold" }, { label: "Back", value: null, style: "dark" }] });
  if (!role && create) return;
  if (!role) role = "any";
  if (create) {
    const dollars = await askMoney(app, { label: "Starting chips for the player. The dealer is the house, so only the player has chips to lose.", value: lastStake() || 100000, min: 100, max: 100000000 });
    if (!dollars) return;
    stake = dollars; try { localStorage.setItem("bj-online-stake", String(dollars)); } catch { /* private mode */ }
  }
  const name = await app.playerName();
  if (!name) return;
  app.toast(create ? "Setting up your table ..." : "Joining ...", "info", 6);
  for (let attempt = 0; attempt < 4; attempt++) {
    const room = create ? newCode() : code.toUpperCase();
    const net = new Net(room, { create, role, stake, name, rules: store.rules().toDict() });
    let r = await waitFor(net);
    if (r.taken) {                                            // that seat has someone in it: take the other one
      const free = r.taken.free[0];
      if (!free) { net.close(); app.toast("That table already has a dealer and a player", "bad", 3.5); return; }
      role = free;
      const next = waitFor(net);
      net.rehello({ role });
      r = await next;
    }
    if (r.err) {
      net.close();
      if (r.collide && create && attempt < 3) continue;
      app.toast(r.err, "bad", 3.5);
      return;
    }
    app.toasts = [];
    if (!create) app.toast(`You're the ${r.state.role} at this table`, "info", 2.5);
    rememberTable(room, r.state.role);
    history.replaceState(null, "", `/blackjack?table=${room}`);
    app.goto("online", { net, state: r.state });
    return;
  }
};

// ------------------------------------------------------------------ size
const fit = () => {
  app.resize(Math.max(1, stage.clientWidth), Math.max(1, stage.clientHeight));
  // popups and toasts at ~16 px on a narrow screen (online blackjack sets its own when upright)
  if (!app.scene?.portrait) app.uiScale = stage.clientWidth < 700 && stage.clientHeight > stage.clientWidth ? 16 / (17 * ((app.S * stage.clientWidth) / app.W)) : undefined;
};
new ResizeObserver(fit).observe(stage);
document.addEventListener("fullscreenchange", fit);
fit();

// ------------------------------------------------------------------ loading
// The bar follows the real downloads but never runs ahead of a steady ~2.2 s
// pace, so it reads as a loading screen rather than a flash. At the halfway
// mark "Skip loading?" appears: the menu opens at once and the rest of the
// artwork keeps arriving behind it.
const MIN_SECONDS = 2.2;
let real = 0, opened = false, shown = 0;
const t0 = performance.now();
const open = () => {
  if (opened) return;
  opened = true;
  $("loading").classList.add("done");
  app.goto("menu");
  const invite = new URLSearchParams(location.search).get("table");        // an invite link: /blackjack?table=MOKA
  if (/^[a-z]{4}$/i.test(invite || "")) app.playOnline({ code: invite.toUpperCase() });
};
const { all } = assets.load((p) => { real = p; });
all.then(() => { real = 1; registerWorker(); });
const tick = () => {
  if (opened) return;
  shown = Math.max(shown, Math.min(real, (performance.now() - t0) / 1000 / MIN_SECONDS));
  $("bar").style.width = `${Math.round(shown * 100)}%`;
  $("status").textContent = shown < 0.5 ? "Dealing the cards ..." : shown < 0.95 ? "Shuffling the deck ..." : "Pouring the chips ...";
  if (shown >= 0.5) $("skip").classList.add("show");
  if (shown >= 1) { setTimeout(open, 150); return; }
  requestAnimationFrame(tick);
};
requestAnimationFrame(tick);
$("skip").addEventListener("click", open);
// until every image has arrived, keep repainting so late artwork shows up by itself
const ticker = setInterval(() => { app.invalidate(); if (Object.keys(assets.img).length >= 12) clearInterval(ticker); }, 250);

function registerWorker() {
  if (!("serviceWorker" in navigator)) return;
  // a newer version taking over a page that was already running from the old one: reload once onto it
  const hadOne = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadOne || reloaded) return;
    reloaded = true;
    if (!(app.scene?.name === "online" || app.scene?.name === "table")) location.reload();    // never in the middle of a hand
  });
  navigator.serviceWorker.register("/blackjack-sw.js", { scope: "/blackjack" }).catch(() => {});
}

// ------------------------------------------------------------------ top bar controls
$("snd").addEventListener("click", () => { sound.unlock(); app.toggleMute(); });
$("fs").addEventListener("click", () => app.toggleFullscreen());
const syncBar = () => {
  const muted = !!store.settings.muted;
  $("sndl").textContent = muted ? "sound off" : "sound on";
  $("sndwave").style.opacity = muted ? 0 : 1;
};
syncBar();
setInterval(syncBar, 300);

// ------------------------------------------------------------------ leaving
const leave = () => { try { app.scene?.emergencyFinish?.(); } catch { /* leaving anyway */ } store.save(); };
addEventListener("pagehide", leave);
document.addEventListener("visibilitychange", () => { if (document.hidden) store.save(); });
