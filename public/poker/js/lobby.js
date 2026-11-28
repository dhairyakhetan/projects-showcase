// The front door: make a table, join one by its code, or play bots on your own.
import { button, panel } from "/blackjack/js/core.js";
import { identity, saveIdentity } from "./net.js";

const STAKES = [
  ["low", "10 / 20", "2,000 chips each"],
  ["mid", "50 / 100", "10,000 chips each"],
  ["high", "500 / 1,000", "100,000 chips each"],
];

export class LobbyScene {
  constructor(app) { this.app = app; this.name = "lobby"; this.alive = true; this.t = 0; this.focus = -1; this.busy = false; }
  start() { this.app.keepAlive++; }
  onDestroy() { this.app.keepAlive--; this.alive = false; }
  update(dt) { this.t += dt; }

  async pickStake(title) {
    return this.app.openModal({
      title, width: 940, cancel: null,
      body: "Blinds, and the chips everyone starts with. It's play money, so no one can lose a thing.",
      buttons: [...STAKES.map(([v, l]) => ({ label: l, value: v, style: v === "low" ? "gold" : "dark" })), { label: "Cancel", value: null }],
    });
  }
  async create(bots) {
    if (this.busy) return;
    this.busy = true;
    try {
      const stake = await this.pickStake(bots ? "Practice against bots" : "Create a table");
      if (stake) await this.app.openTable({ create: true, stake, bots });
    } finally { this.busy = false; }
  }
  async join() {
    if (this.busy) return;
    this.busy = true;
    try {
      const code = await this.app.ask({ label: "Table code, four letters. Your friend can find it at the top of their screen.", max: 4, upper: true });
      if (code && /^[a-z]{4}$/i.test(code)) await this.app.openTable({ code });
      else if (code) this.app.toast("A table code is four letters", "bad");
    } finally { this.busy = false; }
  }
  async rename() {
    const id = identity();
    const n = await this.app.ask({ label: "Your name at the table", value: id.name });
    if (n) { id.name = n.replace(/[<>]/g, "").slice(0, 14); saveIdentity(id); }
  }

  items() {
    return [
      { label: "Create a table", style: "gold", icon: "play", fn: () => this.create(0), key: "c" },
      { label: "Join with a code", style: "dark", icon: "cards", fn: () => this.join(), key: "j" },
      { label: "Practice vs bots", style: "dark", icon: "hint", fn: () => this.create(3), key: "p" },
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

  draw(ctx) {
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
    button(a, { id: "lob-name", x: lx, y: y + 20, w: 360 * k, h: 40 * k, label: nm ? `Playing as ${nm}` : "Choose your name", style: "ghost", size: 14 * k, fn: () => this.rename() });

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
