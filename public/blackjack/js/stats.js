// Statistics: twelve tiles and a balance-history chart.
import { button, panel, roundRect } from "./core.js";
import { fmtMoney } from "./engine.js";

export function pageHeader(app, title, back, k) {
  const [vx0, , vx1] = app.view;
  app.text(title, (vx0 + vx1) / 2 + (vx1 - vx0 < 700 ? 24 : 0), vx1 - vx0 < 700 ? 30 : 56, { size: 36 * (k > 1.6 ? k * 0.75 : Math.min(k, 1.2)), weight: "bold", family: "display", color: "#f2d07a" });
  button(app, { id: "back", x: vx0 + 20 + 55 * k, y: vx1 - vx0 < 700 ? 30 : 56, w: 110 * k, h: 38 * k, label: "Back", icon: "back", style: "ghost", size: 15 * k, iconSize: 17 * k, fn: () => app.goto(back) });
}

export class StatsScene {
  constructor(app, opts) { this.app = app; this.name = "stats"; this.alive = true; this.back = opts.back || "menu"; this.scroll = 0; this.contentH = 0; this.viewH = 1; }
  onWheel(d) { this.scrollBy(-d * 60); }
  /** A phone held upright: drawn at real size, one design unit per CSS px. */
  fit(W, H, cssW, cssH) {
    this.upright = cssH > cssW * 1.15 && cssW < 700;
    return this.upright ? { S: W / cssW, ox: 0, oy: 0 } : null;
  }
  scrollBy(d) { this.scroll = Math.max(0, Math.min(Math.max(0, this.contentH - this.viewH), this.scroll + d)); this.app.invalidate(); }
  onKey(key) { if (key === "Escape" || key === "Backspace") { this.app.goto(this.back); return true; } return false; }
  onDestroy() { this.alive = false; }

  draw(ctx) {
    const a = this.app, st = a.store, s = st.stats, up = !!this.upright, k = up ? 0.8 : a.touchK;
    // a phone gets bigger tiles across the whole width, and the page scrolls
    const u = up ? 1 : k > 1.6 ? k * 0.8 : 1, phone = up || u > 1;
    const [vx0, vy0, vx1, vy1] = a.view, mid = (vx0 + vx1) / 2;
    if (up) { const g = ctx.createLinearGradient(0, 0, 0, vy1); g.addColorStop(0, "#0b1a10"); g.addColorStop(1, "#050a07"); ctx.fillStyle = g; ctx.fillRect(-10, -10, vx1 + 20, vy1 + 20); }
    else { a.assets.background(ctx, a, "bg"); ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0); }
    pageHeader(a, "Statistics", this.back, up ? 0.8 : k);
    const hands = s.hands, win = hands ? (100 * s.wins) / hands : 0;
    const acc = s.decisions ? (100 * s.correct) / s.decisions : null;
    const tiles = [
      ["Balance", fmtMoney(st.bankroll), `peak ${fmtMoney(Math.max(s.peak_balance, st.bankroll))}`],
      ["Net result", fmtMoney(s.net, true), `on ${fmtMoney(s.wagered)} wagered`],
      ["Hands played", hands.toLocaleString(), `${s.rounds.toLocaleString()} rounds`],
      ["Win rate", hands ? `${win.toFixed(1)}%` : "-", `${s.wins} won · ${s.losses} lost · ${s.pushes} pushed`],
      ["Blackjacks", String(s.blackjacks), `dealer had ${s.dealer_blackjacks}`],
      ["Biggest win", fmtMoney(s.biggest_win, true), "in one round"],
      ["Biggest loss", fmtMoney(s.biggest_loss), "in one round"],
      ["Best streak", `${s.best_streak} wins`, `worst: ${Math.abs(s.worst_streak)} losses`],
      ["Strategy accuracy", acc === null ? "-" : `${acc.toFixed(0)}%`, `${s.correct} of ${s.decisions} decisions`],
      ["Doubles", String(s.doubles), `${s.doubles_won} won`],
      ["Splits", String(s.splits), `${s.busts} busts · ${s.surrenders} surrenders`],
      ["Refills", String(s.refills), "times you ran out of chips"],
    ];
    const gap = up ? 10 : 16 * u, avail = vx1 - vx0 - (up ? 24 : 48 * u);
    const cols = phone ? Math.max(2, Math.min(4, Math.floor((avail + gap) / (300 * u + gap)))) : 4;
    const tw = phone ? (avail - (cols - 1) * gap) / cols : 330, th = 104 * u, x0 = mid - (cols * tw + (cols - 1) * gap) / 2;
    const top = up ? 60 : 110 + (phone ? 14 : 10), bottom = vy1 - 8;
    this.viewH = bottom - top;
    if (phone) a.hit({ id: "scrollarea", x: mid, y: (top + bottom) / 2, w: vx1 - vx0, h: bottom - top, pad: 0,
      press: (x, y) => { this.lastY = y; }, drag: (x, y) => { if (this.lastY != null) { this.scrollBy(this.lastY - y); this.lastY = y; } } });
    ctx.save();
    if (phone) { ctx.beginPath(); ctx.rect(vx0, top - 4, vx1 - vx0, bottom - top + 4); ctx.clip(); }
    let y0 = top - this.scroll;
    tiles.forEach(([label, value, sub], i) => {
      const r = Math.floor(i / cols), c = i % cols, x = x0 + c * (tw + gap), y = y0 + r * (th + 14 * u);
      panel(ctx, x, y, tw, th, { r: 14, fill: "rgba(10,12,16,0.82)", border: "rgba(233,196,106,0.35)", bw: 1.2 });
      a.text(label.toUpperCase(), x + 20 * u, y + 24 * u, { size: 12.5 * u, weight: "bold", family: "num", color: "#c9a85a", align: "left", shadow: null, maxW: tw - 40 * u });
      const col = label === "Net result" && s.net ? (s.net > 0 ? "#8ff0a8" : "#ff9c8c") : "#f6ecd2";
      a.text(value, x + 20 * u, y + 57 * u, { size: 28 * u, weight: "bold", family: "num", color: col, align: "left", shadow: null, maxW: tw - 40 * u });
      a.text(sub, x + 20 * u, y + 86 * u, { size: 13 * u, color: "#a99f88", align: "left", shadow: null, maxW: tw - 40 * u });
    });
    y0 += Math.ceil(tiles.length / cols) * (th + 14 * u) + 4 * u;
    // balance history
    let hist = st.history.slice(-300);
    if (!hist.length || hist[hist.length - 1] !== st.bankroll) hist.push(st.bankroll);
    const cx0 = phone ? x0 : 106, cw = phone ? cols * tw + (cols - 1) * gap : 1388, ch = 246 * Math.min(u, 1.5), cy = phone ? y0 + 12 + ch / 2 : 614;
    panel(ctx, cx0, cy - ch / 2 - 12, cw, ch + 24, { r: 16, fill: "rgba(10,12,16,0.82)", border: "rgba(233,196,106,0.35)", bw: 1.2 });
    a.text(hist.length > 2 ? `BALANCE OVER YOUR LAST ${hist.length - 1} ROUNDS` : "BALANCE HISTORY", cx0 + 22 * u, cy - ch / 2 + 8 * u, { size: 12.5 * u, weight: "bold", family: "num", color: "#c9a85a", align: "left", shadow: null });
    if (hist.length >= 2) this.chart(ctx, hist, cx0 + 40 * u + (phone ? 60 : 0), cy - ch / 2 + 30 * u, cw - 80 * u - (phone ? 60 : 0), ch - 56 * u, st.settings.start_bankroll, u);
    else a.text("Play a few hands and your balance history will appear here.", cx0 + cw / 2, cy + 8, { size: 17 * u, color: "#bdb39b", shadow: null, maxW: cw - 40 });
    y0 = cy + ch / 2 + 12;
    const wr = st.settings.win_rate, lk = st.luck;
    const since = `Playing since ${s.started || ""}`;
    const bw = 210 * Math.min(k, 1.15) * (phone ? 1.6 : 1), bh = 44 * Math.min(k, 1.15) * (phone ? 1.6 : 1), fy = phone ? y0 + 20 + bh / 2 : 866;
    a.text(typeof wr === "number" ? `${since}  ·  win rate set to ${Math.round(wr * 100)}% (${lk.wins} of ${lk.rounds} rounds won since)` : since, cx0 + 4, fy, { size: 14 * u, color: "#bdb39b", align: "left", maxW: cw - bw - 40 });
    button(a, { id: "resetstats", x: phone ? cx0 + cw - bw / 2 : 1400, y: fy, w: bw, h: bh, label: "Reset statistics", icon: "trash", style: "dark", size: 14.5 * (phone ? u * 0.95 : 1), iconSize: 16 * (phone ? u * 0.95 : 1), fn: () => this.reset() });
    this.contentH = fy + bh / 2 + 16 - (top - this.scroll);
    ctx.restore();
    if (phone && this.contentH > this.viewH) {
      this.scroll = Math.min(this.scroll, this.contentH - this.viewH);
      const f = this.viewH / this.contentH, sh = this.viewH * f, sy = top + (this.viewH - sh) * (this.scroll / (this.contentH - this.viewH));
      roundRect(ctx, vx1 - 12, sy, 5, sh, 2.5); ctx.fillStyle = "rgba(233,196,106,0.5)"; ctx.fill();
    }
  }

  chart(ctx, hist, x, y, w, h, base, u = 1) {
    const a = this.app, lo = Math.min(...hist, base), hi = Math.max(...hist, base), span = Math.max(1, hi - lo);
    const px = (i) => x + (i / (hist.length - 1)) * w, py = (v) => y + h - ((v - lo) / span) * h;
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.1)"; ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const yy = y + (h * i) / 4; ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke(); a.text(fmtMoney(Math.round((hi - (span * i) / 4) / 100) * 100), x - 8, yy, { size: 11 * u, color: "#8d8470", align: "right", shadow: null }); }
    ctx.setLineDash([5, 5]); ctx.strokeStyle = "rgba(233,196,106,0.5)"; ctx.beginPath(); ctx.moveTo(x, py(base)); ctx.lineTo(x + w, py(base)); ctx.stroke(); ctx.setLineDash([]);
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, "rgba(110,210,130,0.28)"); g.addColorStop(1, "rgba(110,210,130,0)");
    ctx.beginPath(); ctx.moveTo(px(0), y + h); hist.forEach((v, i) => ctx.lineTo(px(i), py(v))); ctx.lineTo(px(hist.length - 1), y + h); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    ctx.beginPath(); hist.forEach((v, i) => (i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v))));
    ctx.strokeStyle = "#8ff0a8"; ctx.lineWidth = 2.6 * Math.min(u, 1.6); ctx.lineJoin = "round"; ctx.stroke();
    ctx.restore();
  }

  async reset() {
    const a = this.app;
    const v = await a.openModal({ title: "Reset statistics?", body: "All statistics and the balance history will be erased. Your balance stays the same.", buttons: [{ label: "Cancel", style: "dark", value: false }, { label: "Reset", style: "red", value: true }], cancel: false });
    if (v && this.alive) { a.store.resetStats(); a.invalidate(); }
  }
}
