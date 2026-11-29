// Boot: loading screen, then the lobby. The canvas framework, artwork and
// sounds are the blackjack game's own; only the rules and the table are new.
import { App } from "/blackjack/js/core.js";
import { Sound } from "/blackjack/js/sound.js";
import { Assets } from "/blackjack/js/assets.js";
import { Store } from "./store.js";
import { Net, identity, saveIdentity, newCode } from "./net.js";
import { LobbyScene, ProfileScene, RulesScene } from "./lobby.js";
import { TableScene } from "./table.js";
import { isPhone, phoneBox } from "./ui.js";
import { landscapeFirst } from "/blackjack/js/landscape.js";

const $ = (id) => document.getElementById(id);
const stage = $("stage"), canvas = $("game");

const store = new Store();
const sound = new Sound(store);
const assets = new Assets(store.settings.felt);
// the walk-in scene and the other felts are blackjack-only; don't download them
assets.order = assets.order.filter(([n]) => !n.startsWith("intro") && (!n.startsWith("felt_") || n === `felt_${store.settings.felt}` || n === "felt_green"));
// clean felts: the blackjack ones have its chip tray, shoe and bet circle painted in
for (const f of assets.order) if (f[0].startsWith("felt_")) f[1] = `/poker/img/${f[0]}.jpg`;
const app = new App(canvas, store, sound, assets);
window.PK = app;

const SCENES = { lobby: LobbyScene, profile: ProfileScene, rules: RulesScene, table: TableScene };
app.goto = (name, opts = {}) => app.setScene(SCENES[name], opts);
// a felt colour you haven't used yet is fetched the first time you pick it
app.ensureFelt = async (k) => {
  const n = `felt_${k}`;
  if (assets.img[n]) return;
  try { assets.img[n] = await createImageBitmap(await (await fetch(`/poker/img/${n}.jpg`)).blob()); app.invalidate(); } catch { /* keeps the old felt */ }
};
/** A phone plays best full screen and sideways; this has to run inside a tap. */
app.goFull = () => {
  if (!app.touch || !isPhone(app) || document.fullscreenElement) return;
  app.toggleFullscreen(true);
  try { screen.orientation?.lock?.("landscape")?.catch(() => {}); } catch { /* not supported */ }
};
app.quit = () => { store.save(); location.href = "/home"; };

// ------------------------------------------------------------------ a text box over the canvas (real input, so phones get a keyboard)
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

/**
 * Connects to a table and opens it once the server has answered.
 * create: make a new table with this stake (retrying a fresh code if one is taken). bots: fill it for a solo game.
 */
app.openTable = async ({ code, create = false, stake = "low", bots = 0 }) => {
  const name = await app.playerName();
  if (!name) return;
  if (!(await landscapeFirst())) return;
  app.toast(create ? "Setting up your table ..." : "Joining ...", "info", 6);
  for (let attempt = 0; attempt < 4; attempt++) {
    const room = create ? newCode() : code.toUpperCase();
    const net = new Net(room, { create, stake, name });
    const r = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ err: "Can't reach the poker server right now" }), 8000);
      net.on.state = (state) => { clearTimeout(timer); resolve({ state }); };
      net.on.error = (msg, fatal) => { if (fatal) { clearTimeout(timer); resolve({ err: msg, taken: /taken/.test(msg) }); } };
    });
    if (r.err) {
      net.close();
      if (r.taken && attempt < 3) continue;
      app.toast(r.err, "bad", 3.5);
      return;
    }
    app.toasts = [];
    history.replaceState(null, "", `/poker?table=${room}`);
    app.goto("table", { net, state: r.state });
    if (bots) { for (let i = 0; i < bots; i++) net.send({ t: "bot" }); net.send({ t: "start" }); }
    return;
  }
};
app.leaveTable = () => { history.replaceState(null, "", "/poker"); app.goto("lobby"); };

// ------------------------------------------------------------------ size
const fit = () => {
  app.resize(Math.max(1, stage.clientWidth), Math.max(1, stage.clientHeight));
  // on a phone the table is drawn small, so modals and toasts are sized from real pixels instead (~16 px text)
  const q = (app.S * stage.clientWidth) / app.W;
  app.uiScale = isPhone(app) ? (16 * phoneBox(app).g) / (17 * q) : undefined;
};
new ResizeObserver(fit).observe(stage);
document.addEventListener("fullscreenchange", fit);
fit();

// ------------------------------------------------------------------ loading
const MIN_SECONDS = 1.6;
let real = 0, opened = false, shown = 0;
const t0 = performance.now();
const open = () => {
  if (opened) return;
  opened = true;
  $("loading").classList.add("done");
  app.goto("lobby");
  const code = new URLSearchParams(location.search).get("table");
  if (/^[a-z]{4}$/i.test(code || "")) app.openTable({ code });
};
const { all } = assets.load((p) => { real = p; });
all.then(() => { real = 1; });
const tick = () => {
  if (opened) return;
  shown = Math.max(shown, Math.min(real, (performance.now() - t0) / 1000 / MIN_SECONDS));
  $("bar").style.width = `${Math.round(shown * 100)}%`;
  $("status").textContent = shown < 0.5 ? "Dealing the cards ..." : shown < 0.95 ? "Shuffling the deck ..." : "Stacking the chips ...";
  if (shown >= 0.5) $("skip").classList.add("show");
  if (shown >= 1) { setTimeout(open, 150); return; }
  requestAnimationFrame(tick);
};
requestAnimationFrame(tick);
$("skip").addEventListener("click", open);
const ticker = setInterval(() => { app.invalidate(); if (assets.order.every(([n]) => assets.img[n] || n === "atlas")) clearInterval(ticker); }, 250);

// ------------------------------------------------------------------ top bar
$("snd").addEventListener("click", () => { sound.unlock(); app.toggleMute(); });
$("fs").addEventListener("click", () => app.toggleFullscreen());
const syncBar = () => {
  const muted = !!store.settings.muted;
  $("sndl").textContent = muted ? "sound off" : "sound on";
  $("sndwave").style.opacity = muted ? 0 : 1;
};
syncBar();
setInterval(syncBar, 300);
addEventListener("pagehide", () => store.save());
