// The table's settings panel: the owner's page and the table rules, who's
// sitting where, and your own avatar and display options. Drawn over the table.
import { panel, button, roundRect } from "/blackjack/js/core.js";
import { drawAvatar, parse, faceOf } from "./avatar.js";
import { displayTab, segRow } from "./profile.js";
import { isPhone, ui, designUi } from "./ui.js";
import { avatarPicker } from "./picker.js";
import { rulesView } from "./rules.js";
import { compactPanel } from "./compact.js";

const TABS = [["table", "Table"], ["players", "Players"], ["avatar", "Avatar"], ["display", "Display"], ["rules", "How to play"]];
const fmt = (n) => "$" + Math.round(n).toLocaleString("en-US");
// the server stores the small blind; people see the minimum bet (the big blind)
const EDGES = [[0, "Off"], [0.6, "60%"], [0.8, "80%"], [0.9, "90%"], [1, "100%"]];

export class TablePanel {
  constructor(sc, tab = "table") { this.sc = sc; this.tab = tab; }

  draw(ctx) {
    const sc = this.sc, a = sc.app, s = sc.s, [vx0, vy0, vx1, vy1] = a.view;
    const isHost = s.you >= 0 && s.you === s.host;
    if (isPhone(a)) return compactPanel(ui(a), sc, this);
    ctx.fillStyle = "rgba(0,0,0,0.62)"; ctx.fillRect(vx0 - 10, vy0 - 10, vx1 - vx0 + 20, vy1 - vy0 + 20);
    a.hit({ id: "pbg", x: 800, y: 450, w: 8000, h: 6000, press: () => {}, fn: () => this.close() });
    const px = 220, py = Math.max(vy0 + 20, 80), pw = 1160, ph = Math.min(740, vy1 - py - 20);
    a.hit({ id: "pbody", x: px + pw / 2, y: py + ph / 2, w: pw, h: ph, press: () => {}, fn: () => {} });
    panel(ctx, px, py, pw, ph, { r: 22, fill: "rgba(14,16,19,0.98)", border: "rgba(233,196,106,0.7)", shadow: true });
    TABS.forEach(([id, label], i) => {
      const on = this.tab === id, w = 150, x = px + 40 + i * (w + 10) + w / 2;
      button(a, { id: "tab-" + id, x, y: py + 46, w, h: 42, label, style: on ? "gold" : "dark", size: 16, fn: () => { this.tab = id; a.invalidate(); } });
    });
    button(a, { id: "pclose", x: px + pw - 70, y: py + 46, w: 110, h: 42, label: "Close", icon: "close", style: "ghost", size: 15, iconSize: 15, fn: () => this.close() });
    const x = px + 40, y0 = py + 100, w = pw - 80;
    if (this.tab === "table") this.tableTab(ctx, x, y0, w, isHost);
    else if (this.tab === "players") this.playersTab(ctx, x, y0, w, isHost);
    else if (this.tab === "avatar") avatarPicker(designUi(a), x, y0 + 6, w, ph - 130, (v) => sc.net.send({ t: "avatar", v }));
    else if (this.tab === "rules") rulesView(designUi(a), x, y0 + 4, w, ph - 124);
    else displayTab(a, ctx, x, y0, w, { rename: () => sc.rename() });
  }

  close() { this.sc.closePanel(); }

  tableTab(ctx, x, y, w, isHost) {
    const sc = this.sc, a = sc.app, s = sc.s, owner = s.seats[s.host], cfg = s.cfg;
    panel(ctx, x, y, w, 100, { r: 16, fill: "rgba(30,26,12,0.9)", border: "rgba(233,196,106,0.5)", bw: 1.2 });
    if (owner) drawAvatar(ctx, parse(faceOf(owner)), x + 56, y + 50, 70, "#e9c46a");
    a.text("TABLE OWNER", x + 110, y + 28, { size: 12, weight: "bold", family: "num", color: "#c9a85a", align: "left", shadow: null });
    a.text(owner ? owner.name + (isHost ? "  (you)" : "") : "No owner", x + 110, y + 56, { size: 26, weight: "bold", family: "display", color: "#f6e3a8", align: "left", shadow: null });
    a.text(`Table ${s.code} · started this game`, x + 110, y + 82, { size: 13, color: "#bfb494", align: "left", shadow: null });
    button(a, { id: "p-invite", x: x + w - 270, y: y + 50, w: 190, h: 44, label: "Copy invite link", style: "dark", size: 15, fn: () => sc.invite() });
    if (isHost) button(a, { id: "p-close", x: x + w - 90, y: y + 50, w: 150, h: 44, label: "Close table", style: "red", size: 15, fn: () => sc.closeTable() });
    const row = isHost ? 52 : 58, r0 = y + (isHost ? 140 : 150), send = (k) => (v) => sc.net.send({ t: "settings", [k]: v });
    // amounts are typed (askMoney), not picked from a row of buttons
    const money = (id, key, label, sub, val, yy) => {
      a.text(label, x, yy - 8, { size: 17, weight: "bold", color: "#f0e8d4", align: "left", shadow: null });
      a.text(sub, x, yy + 13, { size: 12.5, color: "#a99f88", align: "left", shadow: null, maxW: w * 0.6 });
      button(a, { id, x: x + w - 110, y: yy, w: 220, h: 40, label: `${fmt(val)}  ✎`, style: "ghost", size: 16, enabled: isHost, disabledTip: "Only the owner can change this", fn: () => sc.typeCfg(key) });
    };
    money("c-bb", "bb", "Minimum bet", "Two players put in half of it, then all of it, to start each hand", cfg.bb, r0);
    money("c-st", "stack", "Starting cash", "What new players get (you can change it when you let them in)", cfg.stack, r0 + row);
    segRow(a, ctx, { id: "c-ts", label: "Time to decide", sub: "Then it checks or folds for them", opts: [15, 30, 60, 90].map((v) => [v, v + " sec"]), val: cfg.turnSecs, x, y: r0 + row * 2, w, set: send("turnSecs"), enabled: isHost });
    segRow(a, ctx, { id: "c-bs", label: "Bot speed", opts: [["fast", "Fast"], ["normal", "Normal"], ["slow", "Slow"]], val: cfg.botSpeed, x, y: r0 + row * 3, w, set: send("botSpeed"), enabled: isHost });
    segRow(a, ctx, { id: "c-by", label: "Bot style", sub: "How often they bet big and bluff", opts: [["careful", "Careful"], ["balanced", "Balanced"], ["wild", "Wild"]], val: cfg.botStyle, x, y: r0 + row * 4, w, set: send("botStyle"), enabled: isHost });
    segRow(a, ctx, { id: "c-rb", label: "Buy back in", sub: "Players who run out can get the starting cash again", opts: [[true, "Yes"], [false, "No"]], val: cfg.rebuys, x, y: r0 + row * 5, w, set: send("rebuys"), enabled: isHost });
    // the owner's cheats: in plain sight on the owner's page, never on anyone else's screen
    if (isHost) {
      a.text("CHEATS  ·  ONLY YOU SEE THESE", x, r0 + row * 6 - 14, { size: 12, weight: "bold", family: "num", color: "#e9a233", align: "left", shadow: null });
      const c0 = r0 + row * 6 + 14;
      segRow(a, ctx, { id: "c-oe", label: "House edge", sub: "You win about this share of the hands you play", opts: EDGES, val: Number(cfg.ownerEdge === true ? 0.8 : cfg.ownerEdge) || 0, x, y: c0, w, set: send("ownerEdge") });
      segRow(a, ctx, { id: "c-pk", label: "See their cards", sub: "Everyone's cards show face up on your screen only", opts: [[false, "Off"], [true, "On"]], val: cfg.ownerPeek === true, x, y: c0 + row, w, set: send("ownerPeek") });
      const want = s.force?.want, fy = c0 + row * 2;
      a.text("This round", x, fy - 8, { size: 17, weight: "bold", color: "#f0e8d4", align: "left", shadow: null });
      a.text(sc.forceNote(), x, fy + 13, { size: 12.5, color: want ? "#e9c46a" : "#a99f88", align: "left", shadow: null, maxW: w * 0.5 });
      button(a, { id: "c-lose", x: x + w - 85, y: fy, w: 170, h: 40, label: want === "lose" ? "✓ Lose this round" : "Lose this round", style: want === "lose" ? "red" : "dark", size: 14, fn: () => sc.force("lose") });
      button(a, { id: "c-win", x: x + w - 270, y: fy, w: 180, h: 40, label: want === "win" ? "✓ Win this round" : "Win this round", style: want === "win" ? "gold" : "dark", size: 14, fn: () => sc.force("win") });
    } else a.text(isHost ? "Changes apply from the next hand." : `Only ${owner?.name || "the owner"} can change these.`, x, r0 + row * 6, { size: 13.5, color: "#a99f88", align: "left", shadow: null });
  }

  playersTab(ctx, x, y, w, isHost) {
    const sc = this.sc, a = sc.app, s = sc.s;
    const seated = s.seats.map((p, i) => (p ? { p, i } : null)).filter(Boolean);
    seated.forEach(({ p, i }, n) => {
      const ry = y + 34 + n * 74;
      panel(ctx, x, ry - 31, w, 64, { r: 14, fill: "rgba(24,26,30,0.9)", border: i === s.host ? "rgba(233,196,106,0.6)" : "rgba(255,255,255,0.1)", bw: 1.2 });
      drawAvatar(ctx, parse(faceOf(p)), x + 42, ry, 48, i === s.host ? "#e9c46a" : null);
      a.text(p.name, x + 82, ry - 9, { size: 18, weight: "bold", color: i === s.you ? "#f6e3a8" : "#f4ecd8", align: "left", shadow: null });
      const tag = [i === s.host ? "OWNER" : "", p.bot ? "BOT" : "", i === s.you ? "YOU" : "", !p.connected ? "OFFLINE" : "", p.out ? "SITTING OUT" : ""].filter(Boolean).join(" · ");
      a.text(tag || "PLAYER", x + 82, ry + 14, { size: 11.5, weight: "bold", family: "num", color: "#c9a85a", align: "left", shadow: null });
      if (isHost) button(a, { id: "cash" + i, x: x + w - 400, y: ry, w: 150, h: 38, label: fmt(p.chips), icon: "chip", style: "ghost", size: 15, iconSize: 16, fn: () => sc.editChips(i) });
      else a.text(fmt(p.chips), x + w - 330, ry, { size: 20, weight: "bold", family: "num", color: "#f6e3a8", align: "right", shadow: null });
      if (isHost && i !== s.you) {
        if (!p.bot) button(a, { id: "own" + i, x: x + w - 230, y: ry, w: 140, h: 38, label: "Make owner", style: "dark", size: 13.5, fn: () => sc.makeOwner(i, p.name) });
        button(a, { id: "rm" + i, x: x + w - 70, y: ry, w: 120, h: 38, label: "Remove", style: "red", size: 13.5, fn: () => sc.net.send({ t: "kick", seat: i }) });
      }
    });
    const free = s.seats.filter((p) => !p).length;
    if (isHost) button(a, { id: "p-addbot", x: x + 110, y: y + 34 + seated.length * 74 + 30, w: 210, h: 44, label: "Add a bot", icon: "hint", style: "dark", size: 15, enabled: free > 0, fn: () => sc.net.send({ t: "bot" }) });
    void roundRect;
  }
}
