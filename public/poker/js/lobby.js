// The front door: make a table, join one by its code, or play bots on your own.
import { button, panel } from "/blackjack/js/core.js";
import { identity, saveIdentity } from "./net.js";
import { drawAvatar, parse } from "./avatar.js";
import { displayTab } from "./profile.js";
import { isPhone, ui, designUi } from "./ui.js";
import { displayTab as cDisplay } from "./compact.js";
import { avatarPicker } from "./picker.js";
import { rulesView } from "./rules.js";

// labelled by starting cash, the number people understand; the minimum bet is always 1% of it
const STAKES = [
  ["low", "$2,000"],
  ["mid", "$10,000"],
  ["high", "$100,000"],
];

export class LobbyScene {
  constructor(app) { this.app = app; this.name = "lobby"; this.alive = true; this.t = 0; this.focus = -1; this.busy = false; }
  start() { this.app.keepAlive++; }
  onDestroy() { this.app.keepAlive--; this.alive = false; }
  update(dt) { this.t += dt; }

  async pickStake(title) {
    return this.app.openModal({
      title, width: 940, cancel: null,
      body: "How much cash everyone starts with. The minimum bet is 1% of it. It's play money, so no one can lose a thing.",
      buttons: [...STAKES.map(([v, l]) => ({ label: l, value: v, style: v === "low" ? "gold" : "dark" })), { label: "Cancel", value: null }],
    });
  }
  async create(bots) {
    if (this.busy) return;
    this.app.goFull();
    this.busy = true;
    try {
      const stake = await this.pickStake(bots ? "Practice against bots" : "Create a table");
      if (stake) await this.app.openTable({ create: true, stake, bots });
    } finally { this.busy = false; }
  }
  async join() {
    if (this.busy) return;
    this.app.goFull();
    this.busy = true;
    try {
      const code = await this.app.ask({ label: "Table code, four letters like MOKA. Read it off your friend's screen.", max: 4, upper: true });
      if (code && /^[a-z]{4}$/i.test(code)) await this.app.openTable({ code });
      else if (code) this.app.toast("A table code is four letters", "bad");
    } finally { this.busy = false; }
  }

  items() {
    return [
      { label: "Create a table", style: "gold", icon: "play", fn: () => this.create(0), key: "c" },
      { label: "Join with a code", style: "dark", icon: "cards", fn: () => this.join(), key: "j" },
      { label: "Practice vs bots", style: "dark", icon: "hint", fn: () => this.create(3), key: "p" },
      { label: "How to play", style: "dark", icon: "info", fn: () => this.app.goto("rules"), key: "h" },
      { label: "Quit", style: "dark", icon: "quit", fn: () => this.app.quit(), key: "q" },
    ];
  }

  onKey(key) {
    const items = this.items(), k = key.toLowerCase();
    if (["ArrowDown", "ArrowUp", "Tab"].includes(key)) {
      this.focus = this.focus >= 0 ? (this.focus + (key === "ArrowUp" ? -1 : 1) + items.length) % items.length : 0;
      this.app.sound.play("hover", 0.6);
      return true;
    }
    if (key === "Enter" || key === " ") { (this.focus >= 0 ? items[this.focus] : items[0]).fn(); return true; }
    if (key === "Escape") { this.app.quit(); return true; }
    const hot = items.find((i) => i.key === k);
    if (hot) { hot.fn(); return true; }
    return false;
  }

  drawCompact(ctx) {
    const a = this.app, u = ui(a), items = this.items(), nm = identity().name;
    a.assets.background(ctx, a, "bg");
    const lx = u.W * 0.27, rx = Math.max(u.W * 0.7, u.W - 150);
    u.text("Texas Hold'em", lx, u.H * 0.3, { size: Math.min(40, u.W * 0.055), family: "display", weight: "bold", color: "#f2d07a", shadowOff: 3, maxW: u.W * 0.46 });
    u.text("PLAY WITH FRIENDS · UP TO SIX", lx, u.H * 0.3 + 34, { size: 11, weight: "bold", family: "num", color: "#c9a85a", shadow: null });
    const cy = u.H * 0.58;
    u.avatar(parse(identity().avatar), lx - 108, cy + 18, 46, "rgba(233,196,106,0.9)");
    u.button({ id: "lob-name", x: lx + 28, y: cy + 18, w: 206, h: 40, label: nm ? `Playing as ${nm}` : "Choose your name", style: "ghost", size: 13, fn: () => a.goto("profile") });
    u.button({ id: "lob-bj", x: lx, y: cy + 72, w: 262, h: 42, label: "Play blackjack instead", icon: "cards", style: "felt", size: 13.5, iconSize: 15, fn: () => location.assign("/blackjack") });
    const bh = 46, gap = 10, total = items.length * bh + (items.length - 1) * gap, top = (u.H - total) / 2, bw = Math.min(250, u.W * 0.38);
    items.forEach((it, i) => u.button({ id: "lob" + i, x: rx, y: top + bh / 2 + i * (bh + gap), w: bw, h: bh, label: it.label, icon: it.icon, style: it.style, size: i === 0 ? 17 : 15, iconSize: 18, fn: it.fn }));
  }

  /** A phone held upright: title, you, then the buttons in one column. */
  drawUpright(ctx) {
    const a = this.app, u = ui(a), items = this.items(), nm = identity().name;
    a.assets.background(ctx, a, "bg");
    const bh = u.H < 640 ? 46 : 50, gap = u.H < 640 ? 8 : 10, all = [...items, { label: "Play blackjack instead", style: "felt", icon: "cards", fn: () => location.assign("/blackjack") }];
    const block = all.length * bh + (all.length - 1) * gap, top = u.H - block - 20, bw = Math.min(320, u.W - 40), cx = u.W / 2;
    const head = top - 10;
    u.text("Texas Hold'em", cx, head * 0.2, { size: Math.min(38, u.W * 0.1), family: "display", weight: "bold", color: "#f2d07a", shadowOff: 3, maxW: u.W - 30 });
    u.text("PLAY WITH FRIENDS · UP TO SIX", cx, head * 0.2 + 32, { size: 11, weight: "bold", family: "num", color: "#c9a85a", shadow: null });
    const ch = Math.min(110, head * 0.3), sc = (ch * u.f) / 172, cy = head * 0.56, t = this.t;
    [["AS", -1.5, -0.3], ["AH", -0.5, -0.1], ["KD", 0.5, 0.1], ["KS", 1.5, 0.3]].forEach(([c, k, rot], i) =>
      a.assets.card(a.ctx, c, u.X(cx + k * ch * 0.42), u.Y(cy + Math.abs(k) * ch * 0.06) + Math.sin(t * 1.6 + i * 1.3) * 4 * u.f, { scale: sc, rot }));
    const ry = head * 0.9;
    u.avatar(parse(identity().avatar), cx - bw / 2 + 24, ry, 46, "rgba(233,196,106,0.9)");
    u.button({ id: "lob-name", x: cx + 28, y: ry, w: bw - 56, h: 40, label: nm ? `Playing as ${nm}` : "Choose your name & face", style: "ghost", size: 13, fn: () => a.goto("profile") });
    all.forEach((it, i) => u.button({ id: it.label === "Play blackjack instead" ? "lob-bj" : "lob" + i, x: cx, y: top + bh / 2 + i * (bh + gap), w: bw, h: bh, label: it.label, icon: it.icon, style: it.style, size: i === 0 ? 17 : 15, iconSize: 18, fn: it.fn }));
  }

  draw(ctx) {
    const c = this.app.canvas;
    if (c.clientHeight > c.clientWidth && c.clientWidth < 700) return this.drawUpright(ctx);
    if (isPhone(this.app)) return this.drawCompact(ctx);
    const a = this.app, [vx0, , vx1, vy1] = a.view, k = a.touch ? 1.3 : 1;
    a.assets.background(ctx, a, "bg");
    const lx = 470, bob = (i) => Math.sin(this.t * 1.6 + i * 1.3) * 7;
    a.text("Texas Hold'em", lx, 150, { size: 64, family: "display", weight: "bold", color: "#f2d07a", shadowOff: 4 });
    a.text("PLAY WITH FRIENDS · UP TO SIX AT A TABLE", lx, 206, { size: 14, weight: "bold", family: "num", color: "#c9a85a", shadow: null });
    let y = 262;
    this.items().forEach((it, i) => {
      const h = (i === 0 ? 66 : 54) * k;
      y += h / 2;
      button(a, { id: "lob" + i, x: lx, y, w: 360 * k, h, label: it.label, icon: it.icon, style: it.style, size: (i === 0 ? 24 : 18) * k, iconSize: (i === 0 ? 26 : 20) * k, fn: it.fn });
      if (this.focus === i && !a.touch) { ctx.strokeStyle = "rgba(255,244,200,0.9)"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.roundRect(lx - 180 * k - 5, y - h / 2 - 5, 360 * k + 10, h + 10, h / 2 + 5); ctx.stroke(); }
      y += h / 2 + 16;
    });
    const nm = identity().name;
    drawAvatar(ctx, parse(identity().avatar), lx - 152 * k, y + 22, 46 * k, "rgba(233,196,106,0.9)");
    button(a, { id: "lob-name", x: lx + 32 * k, y: y + 22, w: 296 * k, h: 40 * k, label: nm ? `Playing as ${nm}` : "Choose your name & face", style: "ghost", size: 14 * k, fn: () => a.goto("profile") });
    button(a, { id: "lob-bj", x: lx, y: y + 80 * k, w: 360 * k, h: 44 * k, label: "Play blackjack instead", icon: "cards", style: "felt", size: 15 * k, iconSize: 17 * k, fn: () => location.assign("/blackjack") });

    const rx = 1130;
    a.assets.card(ctx, "AS", rx - 100, 330 + bob(0), { scale: 1.45, rot: -0.3 });
    a.assets.card(ctx, "AH", rx - 34, 318 + bob(1), { scale: 1.45, rot: -0.1 });
    a.assets.card(ctx, "KD", rx + 34, 318 + bob(2), { scale: 1.45, rot: 0.1 });
    a.assets.card(ctx, "KS", rx + 100, 330 + bob(3), { scale: 1.45, rot: 0.3 });
    [[10000, -90], [50000, 0], [2500, 92]].forEach(([d, dx]) => a.assets.chip(ctx, d, rx + dx, 520, 64));
    const pw = 360, ph = 54;
    panel(ctx, rx - pw / 2, 600 - ph / 2, pw, ph, { r: 27, fill: "rgba(12,12,16,0.87)", border: "rgba(233,196,106,0.8)" });
    a.text("Share a code, play together", rx, 601, { size: 19, weight: "bold", color: "#f6e3a8" });
    a.text("Play money only, no real gambling", rx, 646, { size: 13, color: "#c9bda0" });
    if (!a.touch) a.text("F11 fullscreen  ·  M mute", vx1 - 30, vy1 - 22, { size: 11.5, color: "#8d8470", align: "right" });
    void vx0;
  }
}

/** Your name, face and display options, away from any table. */
export class ProfileScene {
  constructor(app) { this.app = app; this.name = "profile"; this.alive = true; this.tab = "avatar"; }
  onDestroy() { this.alive = false; }
  onKey(k) { if (k === "Escape") { this.app.goto("lobby"); return true; } return false; }
  async rename() {
    const id = identity();
    const n = await this.app.ask({ label: "Your name at the table", value: id.name });
    if (n) { id.name = n.replace(/[<>]/g, "").slice(0, 14); saveIdentity(id); this.app.invalidate(); }
  }
  drawCompact(ctx) {
    const a = this.app, u = ui(a), [vx0, vy0, vx1, vy1] = a.view;
    a.assets.background(ctx, a, "bg");
    ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0);
    u.button({ id: "back", x: 56, y: 28, w: 100, h: 40, label: "Back", icon: "back", style: "ghost", size: 14, iconSize: 16, fn: () => a.goto("lobby") });
    const narrow = u.W < 520;
    u.text("Your profile", narrow ? u.W / 2 + 40 : u.W / 2, 28, { size: 22, weight: "bold", family: "display", color: "#f2d07a" });
    // upright phones: the two tabs get their own row under the title
    [["avatar", "Avatar"], ["display", "Display"]].forEach(([id, label], i) => u.button({ id: "pt-" + id, x: narrow ? u.W / 2 - 46 + i * 92 : u.W - 170 + i * 88, y: narrow ? 74 : 28, w: 86, h: 40, label, style: this.tab === id ? "gold" : "dark", size: 13, fn: () => { this.tab = id; a.invalidate(); } }));
    const x = 20, y = narrow ? 108 : 62, w = u.W - 40, h = u.H - y - 8;
    u.panel(8, y - 6, u.W - 16, h + 12, { r: 14, fill: "rgba(14,16,19,0.95)", border: "rgba(233,196,106,0.6)", shadow: true });
    if (this.tab === "avatar") avatarPicker(u, x + 4, y + 6, w - 8, h - 12);
    else cDisplay(u, x + 4, y + 8, w - 8, h - 8, this);
  }
  draw(ctx) {
    if (isPhone(this.app)) return this.drawCompact(ctx);
    const a = this.app, [vx0, vy0, vx1, vy1] = a.view;
    a.assets.background(ctx, a, "bg");
    ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0);
    a.text("Your profile", 800, 56, { size: 40, weight: "bold", family: "display", color: "#f2d07a" });
    button(a, { id: "back", x: vx0 + 80, y: 56, w: 120, h: 40, label: "Back", icon: "back", style: "ghost", size: 15, iconSize: 17, fn: () => a.goto("lobby") });
    panel(ctx, 220, 110, 1160, 720, { r: 22, fill: "rgba(14,16,19,0.95)", border: "rgba(233,196,106,0.6)", shadow: true });
    [["avatar", "Avatar"], ["display", "Display"]].forEach(([id, label], i) => button(a, { id: "pt-" + id, x: 330 + i * 160, y: 156, w: 150, h: 42, label, style: this.tab === id ? "gold" : "dark", size: 16, fn: () => { this.tab = id; a.invalidate(); } }));
    if (this.tab === "avatar") avatarPicker(designUi(a), 260, 216, 1080, 590);
    else displayTab(a, ctx, 260, 210, 1080, this);
  }
}

/** How to play, from the lobby. */
export class RulesScene {
  constructor(app) { this.app = app; this.name = "rules"; this.alive = true; }
  onDestroy() { this.alive = false; }
  onKey(k) { if (k === "Escape") { this.app.goto("lobby"); return true; } return false; }
  draw(ctx) {
    const a = this.app, [vx0, vy0, vx1, vy1] = a.view, phone = isPhone(a);
    a.assets.background(ctx, a, "bg");
    ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0);
    if (phone) {
      const u = ui(a);
      u.button({ id: "back", x: 56, y: 28, w: 100, h: 40, label: "Back", icon: "back", style: "ghost", size: 14, iconSize: 16, fn: () => a.goto("lobby") });
      u.text("How to play", u.W / 2, 28, { size: 22, weight: "bold", family: "display", color: "#f2d07a" });
      u.panel(8, 56, u.W - 16, u.H - 64, { r: 14, fill: "rgba(14,16,19,0.95)", border: "rgba(233,196,106,0.6)", shadow: true });
      rulesView(u, 24, 68, u.W - 48, u.H - 84);
      return;
    }
    a.text("How to play", 800, 56, { size: 40, weight: "bold", family: "display", color: "#f2d07a" });
    button(a, { id: "back", x: vx0 + 80, y: 56, w: 120, h: 40, label: "Back", icon: "back", style: "ghost", size: 15, iconSize: 17, fn: () => a.goto("lobby") });
    panel(ctx, 220, 110, 1160, 740, { r: 22, fill: "rgba(14,16,19,0.95)", border: "rgba(233,196,106,0.6)", shadow: true });
    rulesView(designUi(a), 260, 140, 1080, 690);
  }
}
