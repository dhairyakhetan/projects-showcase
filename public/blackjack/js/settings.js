// Settings: table rules (with presets), gameplay, sound, display and save data.
// Rows are laid out from a list, so the same code gives two columns on a wide
// screen and one scrolling column on a phone.
import { button, panel, roundRect } from "./core.js";
import { Rules, fmtMoney, NO_LIMIT } from "./engine.js";
import { PRESETS } from "./store.js";
import { pageHeader } from "./stats.js";
import { askMoney } from "./money.js";

const FELTS = { green: "#1e804a", blue: "#1e609e", red: "#96202c", purple: "#60348c", black: "#3e4248" };
const BACKS = { red: "#a81a22", blue: "#2048a0", black: "#2c2c34", green: "#166e40", purple: "#683096" };
const TABS = [["rules", "Table Rules", "chip"], ["game", "Gameplay", "play"], ["sound", "Sound", "sound"], ["display", "Display", "eye"], ["data", "Save Data", "info"]];

export class SettingsScene {
  constructor(app, opts) {
    this.app = app; this.name = "settings"; this.alive = true; this.back = opts.back || "menu";
    this.tab = "rules"; this.scroll = 0; this.lastY = null; this.contentH = 0;
  }
  onDestroy() { this.alive = false; }
  onKey(key) { if (key === "Escape") { this.app.goto(this.back); return true; } return false; }
  onWheel(d) { this.scroll = Math.max(0, Math.min(Math.max(0, this.contentH - this.viewH), this.scroll - d * 60)); this.app.invalidate(); }

  // ------------------------------------------------------------ settings helpers
  get s() { return this.app.store.settings; }
  set(key, v) { this.s[key] = v; this.app.store.save(); this.app.invalidate(); }
  setRule(key, v) {
    const rules = this.app.store.rules().copy({ [key]: v });
    this.app.store.setRules(rules, this.matchPreset(rules));
    this.app.store.save();
    this.app.session.shoe = null;               // a new table gets a fresh shoe
    this.app.invalidate();
  }
  matchPreset(rules) {
    for (const [id, [, , d]] of Object.entries(PRESETS)) if (Object.entries(d).every(([k, v]) => rules[k] === v)) return id;
    return "custom";
  }
  applyPreset(id) {
    const rules = this.app.store.rules().copy(PRESETS[id][2]);
    this.app.store.setRules(rules, id);
    this.app.store.save();
    this.app.session.shoe = null;
    this.app.invalidate();
  }

  // ------------------------------------------------------------ rows per tab
  rows() {
    const a = this.app, st = a.store, s = this.s, r = st.rules(), rr = (k, v) => () => this.setRule(k, v);
    const seg = (id, opts, val, set) => ({ seg: { id, opts, val, set } });
    const tog = (id, val, set) => ({ tog: { id, val, set } });
    if (this.tab === "rules") return [
      { label: "Decks in the shoe", sub: "More decks = slightly better for the house", ...seg("decks", [[1, "1"], [2, "2"], [4, "4"], [6, "6"], [8, "8"]], r.decks, (v) => this.setRule("decks", v)) },
      { label: "Soft 17", sub: "Ace + 6: does the dealer hit it?", ...seg("h17", [[false, "Stands"], [true, "Hits"]], r.h17, (v) => this.setRule("h17", v)) },
      { label: "Blackjack pays", sub: "6:5 tables cost you far more than any other rule", ...seg("bj", [["3:2", "3 : 2"], ["6:5", "6 : 5"]], `${r.bj_num}:${r.bj_den}`, (v) => { const [n, d] = v.split(":").map(Number); this.setRule("bj_num", n); this.setRule("bj_den", d); }) },
      { label: "Hole card", sub: "European dealers take no hole card", ...seg("peek", [[true, "US (peek)"], [false, "European"]], r.peek, (v) => this.setRule("peek", v)) },
      { label: "Shuffle when", sub: "Share of the shoe dealt first", ...seg("pen", [[0.5, "50%"], [0.65, "65%"], [0.75, "75%"], [0.85, "85%"]], r.penetration, (v) => this.setRule("penetration", v)) },
      { label: "Double down on", sub: "", ...seg("dbl", [["any", "Any 2"], ["9-11", "9 – 11"], ["10-11", "10 – 11"]], r.double_on, (v) => this.setRule("double_on", v)) },
      { label: "Minimum bet", sub: "The smallest bet the table takes", money: { id: "min", val: r.min_bet, min: 1, max: 10000, set: (v) => this.setRule("min_bet", v) } },
      { label: "Double after split", sub: "Allowed to double a hand created by a split", ...tog("das", r.das, (v) => this.setRule("das", v)) },
      { label: "Maximum bet", sub: "No limit means your whole balance", money: { id: "max", val: r.max_bet, min: Math.max(1, r.min_bet / 100), max: 100000000, noLimit: true, set: (v) => this.setRule("max_bet", v) } },
      { label: "Split up to", sub: "", ...seg("hands", [[2, "2 hands"], [3, "3 hands"], [4, "4 hands"]], r.max_hands, (v) => this.setRule("max_hands", v)) },
      { label: "Insurance offered", sub: "Side bet when the dealer shows an Ace", ...tog("ins", r.insurance, (v) => this.setRule("insurance", v)) },
      { label: "Late surrender", sub: "Give up half your bet", ...tog("sur", r.surrender, (v) => this.setRule("surrender", v)) },
      { label: "10-value cards split", sub: "Allow splitting K + Q, J + 10, ...", ...tog("sbv", r.split_by_value, (v) => this.setRule("split_by_value", v)) },
      { label: "Re-split Aces", sub: "", ...tog("rsa", r.resplit_aces, (v) => this.setRule("resplit_aces", v)) },
      { label: "", sub: "", skip: true }, { label: "Hit split Aces", sub: "", ...tog("hsa", r.hit_split_aces, (v) => this.setRule("hit_split_aces", v)) },
    ].filter((x) => !x.skip);
    if (this.tab === "game") return [
      { label: "Animation speed", sub: "How quickly cards and chips move", ...seg("anim", [["relaxed", "Relaxed"], ["normal", "Normal"], ["fast", "Fast"], ["turbo", "Turbo"]], s.anim_speed, (v) => this.set("anim_speed", v)) },
      { label: "Win rate", sub: "Normal is a fair shuffle. Others stack the cards so you win about that often (surrender still counts as a loss).", ...seg("wr", [["normal", "Normal"], [0.6, "60%"], [0.8, "80%"], [0.9, "90%"], [1, "100%"]], s.win_rate, (v) => { st.luck = { rounds: 0, wins: 0 }; this.set("win_rate", v); }) },
      { label: "Hints", sub: "Basic-strategy help while you play", ...seg("hints", [["off", "Off"], ["button", "Hint button"], ["coach", "Coach"]], s.hints, (v) => this.set("hints", v)) },
      { label: "Walk-in intro", sub: "The animation when you press Play", ...seg("intro", [["always", "Every time"], ["session", "Once per launch"], ["never", "Never"]], s.intro, (v) => this.set("intro", v)) },
      { label: "Fresh bankroll", sub: "Amount you get when you refill or reset", money: { id: "bank", val: s.start_bankroll, min: 100, max: 100000000, set: (v) => this.set("start_bankroll", v) } },
      { label: "Show hand totals", sub: "Badges with the total of each hand", ...tog("tot", s.show_totals, (v) => this.set("show_totals", v)) },
      { label: "Show card count", sub: "Hi-Lo running & true count for practice", ...tog("cnt", s.show_count, (v) => this.set("show_count", v)) },
      { label: "Confirm before leaving", sub: "Ask first if you leave in the middle of a hand", ...tog("conf", s.confirm_leave, (v) => this.set("confirm_leave", v)) },
    ];
    if (this.tab === "sound") return [
      { label: "Volume", sub: "", slider: { id: "vol", val: s.volume, set: (v) => this.set("volume", v) } },
      { label: "Mute everything", sub: "Shortcut: M", ...tog("mute", s.muted, (v) => this.set("muted", v)) },
      { label: "Test sound", sub: "", btn: { label: "Play", icon: "sound", fn: () => a.sound.play("blackjack") } },
      { label: "Sound engine", sub: "Playing with Web Audio.", none: true },
    ];
    if (this.tab === "display") return [
      { label: "Table colour", sub: "", swatches: { id: "felt", map: FELTS, val: s.felt, set: (v) => { a.assets.ready("felt_" + v).then(() => this.set("felt", v)); } } },
      { label: "Card back", sub: "", swatches: { id: "back", map: BACKS, val: s.card_back, set: (v) => this.set("card_back", v) } },
      { label: "4-colour deck", sub: "Diamonds blue, clubs green", ...tog("four", s.four_color, (v) => this.set("four_color", v)) },
      { label: "Fullscreen", sub: "Shortcut: F11", ...tog("full", !!document.fullscreenElement, (v) => a.toggleFullscreen(v)) },
    ];
    return [
      { label: "Reset balance", sub: `Back to ${fmtMoney(s.start_bankroll)}. Stats are kept.`, btn: { label: "Reset", style: "dark", fn: () => this.confirm("Reset balance?", "Your balance goes back to the starting amount.", () => { st.resetBankroll(false); a.sound.play("cash"); a.toast("Balance reset", "good", 1.5); a.session.shoe = null; }) } },
      { label: "Reset statistics", sub: "Clears all stats and the history. Balance is kept.", btn: { label: "Reset", style: "dark", fn: () => this.confirm("Reset statistics?", "All statistics and the balance history will be erased.", () => { st.resetStats(); a.toast("Statistics cleared", "good", 1.5); }) } },
      { label: "Reset everything", sub: "Balance, statistics and all settings back to default.", btn: { label: "Reset", style: "red", fn: () => this.confirm("Reset everything?", "Balance, statistics and settings all go back to how they were on the first launch.", () => { st.resetAll(); st.save(); a.session = {}; a.toast("Everything reset", "good", 1.5); }) } },
    ];
  }
  async confirm(title, body, done) {
    const v = await this.app.openModal({ title, body, buttons: [{ label: "Cancel", style: "dark", value: false }, { label: "Yes, reset", style: "red", value: true }], cancel: false });
    if (v && this.alive) { done(); this.app.invalidate(); }
  }

  // ------------------------------------------------------------ controls
  seg(id, xr, y, opts, val, set, k) {
    const a = this.app, { ctx } = a, h = 36 * k, pad = 15 * k, size = 14 * k;
    const ws = opts.map(([, l]) => a.measure(l, { size, weight: "bold" }) + pad * 2), total = ws.reduce((p, q) => p + q, 0) + 8 * k;
    let x = xr - total;
    roundRect(ctx, x, y - h / 2, total, h, h / 2); ctx.fillStyle = "rgba(8,10,12,0.85)"; ctx.fill();
    ctx.strokeStyle = "rgba(233,196,106,0.35)"; ctx.lineWidth = 1.2; ctx.stroke();
    x += 4 * k;
    opts.forEach(([v, l], i) => {
      const w = ws[i], on = v === val, hid = `${id}-${i}`;
      if (on) { roundRect(ctx, x, y - h / 2 + 3 * k, w, h - 6 * k, (h - 6 * k) / 2); ctx.fillStyle = "#e9c46a"; ctx.fill(); }
      else if (a.isHover(hid)) { roundRect(ctx, x, y - h / 2 + 3 * k, w, h - 6 * k, (h - 6 * k) / 2); ctx.fillStyle = "rgba(233,196,106,0.16)"; ctx.fill(); }
      a.text(l, x + w / 2, y + 1, { size, weight: "bold", color: on ? "#281a04" : "#e6dcc4", shadow: null });
      a.hit({ id: hid, x: x + w / 2, y, w, h: h + 8 * k, fn: () => { a.sound.play("click", 0.5); set(v); } });
      x += w;
    });
  }
  /** An amount you type (money.js): the value with a pencil; it opens the number box with its slider. */
  money(id, xr, y, row, k) {
    const a = this.app, m = row.money, w = 190 * k, unlimited = m.noLimit && m.val >= NO_LIMIT / 2;
    button(a, { id, x: xr - w / 2, y, w, h: 40 * k, label: `${unlimited ? "No limit" : fmtMoney(m.val)}  ✎`, style: "ghost", size: 15 * k, fn: async () => {
      const v = await askMoney(a, { label: row.label + (row.sub ? `. ${row.sub}.` : ""), value: unlimited ? m.max : Math.round(m.val / 100), min: m.min, max: m.max, extra: m.noLimit ? [["No limit", "none"]] : [] });
      if (v === null || !this.alive) return;
      m.set(v === "none" ? NO_LIMIT : v * 100);
      a.sound.play("click", 0.5);
    } });
  }
  toggle(id, xr, y, val, set, k) {
    const a = this.app, { ctx } = a, w = 58 * k, h = 30 * k, x = xr - w;
    roundRect(ctx, x, y - h / 2, w, h, h / 2); ctx.fillStyle = val ? "#2f9e58" : "#3a3f47"; ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.5)"; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.beginPath(); ctx.arc(x + (val ? w - h / 2 : h / 2), y, h / 2 - 3 * k, 0, Math.PI * 2); ctx.fillStyle = "#f6f1e4"; ctx.fill();
    a.hit({ id, x: x + w / 2, y, w, h: h + 14 * k, fn: () => { a.sound.play("click", 0.5); set(!val); } });
  }
  slider(id, xr, y, val, set, k) {
    const a = this.app, { ctx } = a, w = 250 * k, x = xr - w;
    roundRect(ctx, x, y - 5 * k, w, 10 * k, 5 * k); ctx.fillStyle = "rgba(8,10,12,0.85)"; ctx.fill();
    roundRect(ctx, x, y - 5 * k, Math.max(10 * k, w * val), 10 * k, 5 * k); ctx.fillStyle = "#e9c46a"; ctx.fill();
    ctx.beginPath(); ctx.arc(x + w * val, y, 13 * k, 0, Math.PI * 2); ctx.fillStyle = "#f6f1e4"; ctx.fill(); ctx.strokeStyle = "rgba(0,0,0,0.5)"; ctx.stroke();
    a.text(`${Math.round(val * 100)}%`, x - 34 * k, y, { size: 15 * k, weight: "bold", family: "num", color: "#f3e8cc", shadow: null });
    const pick = (px) => set(Math.max(0, Math.min(1, (px - x) / w)));
    a.hit({ id, x: x + w / 2, y, w: w + 30 * k, h: 40 * k, press: (px) => pick(px), drag: (px) => pick(px), fn: () => a.sound.play("click", 0.4) });
  }
  swatches(id, xr, y, map, val, set, k) {
    const a = this.app, { ctx } = a, d = 34 * k, gap = 14 * k, n = Object.keys(map).length;
    let x = xr - n * d - (n - 1) * gap;
    for (const [key, col] of Object.entries(map)) {
      const cx = x + d / 2, on = key === val;
      ctx.beginPath(); ctx.arc(cx, y, d / 2, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
      ctx.lineWidth = on ? 3.5 : 1.5; ctx.strokeStyle = on ? "#f6e3a8" : "rgba(255,255,255,0.25)"; ctx.stroke();
      if (a.isHover(`${id}-${key}`) && !on) { ctx.beginPath(); ctx.arc(cx, y, d / 2 + 4, 0, Math.PI * 2); ctx.strokeStyle = "rgba(233,196,106,0.6)"; ctx.lineWidth = 2; ctx.stroke(); }
      a.hit({ id: `${id}-${key}`, x: cx, y, w: d + 8 * k, h: d + 16 * k, fn: () => { a.sound.play("click", 0.5); set(key); } });
      x += d + gap;
    }
  }

  // ------------------------------------------------------------ drawing
  ctrlSize(row, k) {
    const a = this.app;
    if (row.seg) return [row.seg.opts.reduce((t, [, l]) => t + a.measure(l, { size: 14 * k, weight: "bold" }) + 30 * k, 8 * k), 36 * k];
    if (row.tog) return [58 * k, 30 * k];
    if (row.slider) return [316 * k, 30 * k];
    if (row.swatches) { const n = Object.keys(row.swatches.map).length; return [n * 34 * k + (n - 1) * 14 * k, 34 * k]; }
    if (row.btn) return [160 * k, 42 * k];
    if (row.money) return [190 * k, 40 * k];
    return [0, 0];
  }

  draw(ctx) {
    if (this.upright) return this.drawUpright(ctx);
    const a = this.app, k = a.touchK, [vx0, vy0, vx1, vy1] = a.view;
    // text grows with the controls on a phone; on a laptop or tablet it stays as designed
    const tk = k > 1.6 ? k * 0.92 : Math.min(k, 1.2);
    a.assets.background(ctx, a, "bg");
    ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0);
    pageHeader(a, "Settings", this.back, k);

    // tab column
    const tw = 215 * Math.min(k, 1.6), tx = k > 1.6 ? vx0 + 16 + tw / 2 : Math.max(vx0 + 24 + tw / 2, 150), th = 44 * k, top = 110 + th / 2 + (k > 1.6 ? 6 : 40);
    const tgap = Math.min(12 * k, (vy1 - 30 - top - th / 2 - TABS.length * th) / (TABS.length - 1));
    TABS.forEach(([id, label, icon], i) => {
      button(a, { id: "tab-" + id, x: tx, y: top + i * (th + tgap), w: tw, h: th, label, icon, size: 15 * k, iconSize: 17 * k, style: this.tab === id ? "gold" : "ghost", fn: () => { if (this.tab !== id) { this.tab = id; this.scroll = 0; this.swap = performance.now(); } a.invalidate(); } });
    });

    this.content(ctx, tx + tw / 2 + 24, 110, vx1 - 24, vy1 - 30, k, tk, 30 * Math.min(k, 1.3));
  }

  /** A phone held upright: drawn at real size (one design unit is one CSS px, see fit), tabs across the top. */
  fit(W, H, cssW, cssH) {
    this.upright = cssH > cssW * 1.15 && cssW < 700;
    return this.upright ? { S: W / cssW, ox: 0, oy: 0 } : null;
  }
  drawUpright(ctx) {
    const a = this.app, [, , vx1, vy1] = a.view, W = vx1, k = 1.08;
    const g = ctx.createLinearGradient(0, 0, 0, vy1); g.addColorStop(0, "#0b1a10"); g.addColorStop(1, "#050a07");
    ctx.fillStyle = g; ctx.fillRect(-10, -10, W + 20, vy1 + 20);
    button(a, { id: "back", x: 12 + 44, y: 30, w: 88, h: 40, label: "Back", icon: "back", style: "ghost", size: 14, iconSize: 15, fn: () => a.goto(this.back) });
    a.text("Settings", W / 2 + 24, 31, { size: 26, weight: "bold", family: "display", color: "#f2d07a" });
    const names = { rules: "Rules", game: "Game", sound: "Sound", display: "Display", data: "Data" };
    const gap = 5, tw = (W - 24 - gap * (TABS.length - 1)) / TABS.length;
    TABS.forEach(([id], i) => button(a, { id: "tab-" + id, x: 12 + tw / 2 + i * (tw + gap), y: 82, w: tw, h: 38, label: names[id], size: 12.5, style: this.tab === id ? "gold" : "dark",
      fn: () => { if (this.tab !== id) { this.tab = id; this.scroll = 0; this.swap = performance.now(); } a.invalidate(); } }));
    this.content(ctx, 8, 110, W - 8, vy1 - 8, k, 1.02, 14);
  }

  content(ctx, px0, py0, px1, py1, k, tk, pad) {
    const a = this.app;
    panel(ctx, px0, py0, px1 - px0, py1 - py0, { r: 18, fill: "rgba(10,12,16,0.86)", border: "rgba(233,196,106,0.45)", bw: 1.4 });
    this.viewH = py1 - py0 - 20;
    a.hit({ id: "scrollarea", x: (px0 + px1) / 2, y: (py0 + py1) / 2, w: px1 - px0, h: py1 - py0, pad: 0,
      press: (x, y) => { this.lastY = y; }, drag: (x, y) => { if (this.lastY !== null) { this.scroll = Math.max(0, Math.min(Math.max(0, this.contentH - this.viewH), this.scroll - (y - this.lastY))); this.lastY = y; a.invalidate(); } } });

    ctx.save();
    ctx.beginPath(); ctx.rect(px0, py0 + 4, px1 - px0, py1 - py0 - 8); ctx.clip();
    // a new tab slides up into place
    const t = this.swap === undefined ? 1 : Math.min(1, (performance.now() - this.swap) / 220), e = 1 - (1 - t) ** 3;
    if (t < 1) { ctx.globalAlpha = e; a.invalidate(); }
    const y0 = py0 + 18 - this.scroll + (1 - e) * 24;
    let y = y0;
    const pw = px1 - px0;
    // presets above the rules
    if (this.tab === "rules") {
      a.text("PRESET TABLES", px0 + pad, y + 10 * tk, { size: 12.5 * tk, weight: "bold", color: "#c9a85a", align: "left", family: "num", shadow: null });
      y += 26 * tk;
      const ids = Object.keys(PRESETS), cur = this.s.preset, size = 14.5 * (k > 1.6 ? k * 0.92 : Math.min(k, 1.15)), bh = 42 * k;
      const need = Math.max(...ids.map((id) => a.measure(PRESETS[id][0], { size, weight: "bold" }))) + 36 * k;
      const per = Math.max(1, Math.min(ids.length, Math.floor((pw - 2 * pad + 12) / (need + 12)))), lines = Math.ceil(ids.length / per);
      const bw = (pw - 2 * pad - (per - 1) * 12) / per;
      ids.forEach((id, i) => (y + bh / 2 + Math.floor(i / per) * (bh + 12) - bh / 2 < py0 ? null : button(a, { id: "pre-" + id, x: px0 + pad + bw / 2 + (i % per) * (bw + 12), y: y + bh / 2 + Math.floor(i / per) * (bh + 12), w: bw, h: bh, label: PRESETS[id][0], style: cur === id ? "gold" : "dark", size, fn: () => this.applyPreset(id) })));
      y += lines * (bh + 12) + 4;
      const desc = cur !== "custom" && PRESETS[cur] ? PRESETS[cur][1] : "Custom rules: " + this.app.store.rules().short();
      y += a.paragraph(desc, px0 + pad, y, pw - 2 * pad, { size: 13.5 * (k > 1.6 ? tk : 1), color: "#d9cfb4", align: "left" }) + 20 * tk;
    }
    const rows = this.rows(), cols = !a.touch && this.tab === "rules" && pw > 900 ? 2 : 1, rh = 56 * k;
    const colW = (pw - 2 * pad) / cols, ls = 17 * tk, ss = 12.5 * (k > 1.6 ? k * 0.9 : Math.min(k, 1.15)), gap = 28 * k;
    let rowTop = y, rowH = 0;
    rows.forEach((row, i) => {
      const col = cols === 2 ? i % 2 : 0;
      if (col === 0) { rowTop += rowH; rowH = 0; }
      const xl = px0 + pad + col * colW, w = colW - (cols === 2 && col === 0 ? 40 : 0), xr = xl + w;
      const [cw, ch] = this.ctrlSize(row, k), lw = a.measure(row.label, { size: ls, weight: "bold" });
      // label beside its control when both fit, otherwise the control goes underneath
      const side = lw + gap + cw <= w && (!row.sub || w - cw - gap > 220 * tk);
      const textW = side ? w - cw - gap : w;
      const draw = (yy) => {
        let h = 0;
        if (row.label) { a.text(row.label, xl, yy + ls * 0.6, { size: ls, weight: "bold", color: "#f3e8cc", align: "left", shadow: null }); h += ls * 1.3; }
        if (row.sub) h += a.paragraph(row.sub, xl, yy + h, textW, { size: ss, color: "#a99f88", align: "left" });
        return h;
      };
      const measureText = () => (row.label ? ls * 1.3 : 0) + (row.sub ? this.lines(row.sub, textW, ss) * ss * 1.35 : 0);
      const tH = measureText(), h = side ? Math.max(rh, tH + 22 * k) : tH + ch + 34 * k;
      rowH = Math.max(rowH, h);
      if (rowTop + h < py0 - 20 || rowTop > py1 + 20) return;
      let cy, cx;
      if (side) { draw(rowTop + (h - tH) / 2); cy = rowTop + h / 2; cx = xr; }
      else { draw(rowTop + 12 * k); cy = rowTop + 12 * k + tH + 8 * k + ch / 2; cx = xl + Math.min(cw, w); }
      const kc = side || cw <= w ? k : (k * w) / cw;      // a control wider than the column shrinks to fit
      // a control scrolled under the panel's edge isn't drawn, so it can't catch taps meant for the tabs
      if (cy - ch / 2 < py0 || cy + ch / 2 > py1) { ctx.fillStyle = "rgba(233,196,106,0.08)"; ctx.fillRect(xl, rowTop + h - 1, w, 1); return; }
      if (row.seg) this.seg(`${this.tab}-${row.seg.id}`, cx, cy, row.seg.opts, row.seg.val, row.seg.set, kc);
      else if (row.tog) this.toggle(`${this.tab}-${row.tog.id}`, cx, cy, row.tog.val, row.tog.set, kc);
      else if (row.slider) this.slider(`${this.tab}-${row.slider.id}`, cx, cy, row.slider.val, row.slider.set, kc);
      else if (row.swatches) this.swatches(`${this.tab}-${row.swatches.id}`, cx, cy, row.swatches.map, row.swatches.val, row.swatches.set, kc);
      else if (row.money) this.money(`${this.tab}-${row.money.id}`, cx, cy, row, kc);
      else if (row.btn) button(a, { id: `${this.tab}-${row.label}`, x: cx - cw / 2, y: cy, w: cw, h: ch, label: row.btn.label, icon: row.btn.icon, style: row.btn.style || "dark", size: 15 * k, fn: row.btn.fn });
      // a hairline between rows
      ctx.fillStyle = "rgba(233,196,106,0.08)"; ctx.fillRect(xl, rowTop + h - 1, w, 1);
    });
    this.contentH = rowTop + rowH - y0 + 24;
    ctx.restore();
    // a thin scroll indicator when the content is taller than the panel
    if (this.contentH > this.viewH) {
      this.scroll = Math.min(this.scroll, this.contentH - this.viewH);
      const f = this.viewH / this.contentH, bh = (py1 - py0 - 30) * f, by = py0 + 15 + ((py1 - py0 - 30) - bh) * (this.scroll / (this.contentH - this.viewH));
      roundRect(ctx, px1 - 10, by, 4, bh, 2); ctx.fillStyle = "rgba(233,196,106,0.5)"; ctx.fill();
    } else this.scroll = 0;
  }
  lines(str, width, size) {
    let n = 1, cur = "";
    for (const w of str.split(" ")) {
      const t = cur ? cur + " " + w : w;
      if (cur && this.app.measure(t, { size }) > width) { n++; cur = w; } else cur = t;
    }
    return n;
  }
}
void Rules;
