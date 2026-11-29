// The phone versions of the settings panel, profile page and their controls.
import { parse, faceOf } from "./avatar.js";
import { identity, saveIdentity } from "./net.js";
import { avatarPicker } from "./picker.js";
import { rulesView } from "./rules.js";

const FELTS = { green: "#1e804a", blue: "#1e609e", red: "#96202c", purple: "#60348c", black: "#3e4248" };
const BACKS = { red: "#a81a22", blue: "#2048a0", black: "#2c2c34", green: "#166e40", purple: "#683096" };
const fmt = (n) => "$" + Math.round(n).toLocaleString("en-US");
const GOLD = "#c9a85a", INK = "#f0e8d4";

const label = (u, str, x, y) => u.text(str, x, y, { size: 11.5, weight: "bold", family: "num", color: GOLD, align: "left", shadow: null });

/** ‹ value › : one tidy control that fits any width. */
export function stepper(u, { id, name, text, x, y, w, prev, next, enabled = true }) {
  label(u, name.toUpperCase(), x, y);
  u.button({ id: id + "-", x: x + 20, y: y + 26, w: 40, h: 36, label: "‹", style: "dark", size: 22, enabled, fn: prev });
  u.text(text, x + w / 2, y + 27, { size: 15, weight: "bold", color: enabled ? "#f6ecd2" : "#a99f88", shadow: null, maxW: w - 100 });
  u.button({ id: id + "+", x: x + w - 20, y: y + 26, w: 40, h: 36, label: "›", style: "dark", size: 22, enabled, fn: next });
}

export function seg(u, { id, name, opts, val, set, x, y, w, enabled = true }) {
  const app = u.app;
  label(u, name.toUpperCase(), x, y);
  const gap = 6, pw = (w - gap * (opts.length - 1)) / opts.length;
  opts.forEach(([v, text], i) => {
    const cx = x + pw / 2 + i * (pw + gap), on = v === val, id_ = `${id}:${i}`;
    u.rrect(x + i * (pw + gap), y + 8, pw, 36, 18);
    const c = app.ctx;
    if (on) { const g = c.createLinearGradient(0, u.Y(y + 8), 0, u.Y(y + 44)); g.addColorStop(0, "#fad670"); g.addColorStop(1, "#cd9428"); c.fillStyle = g; }
    else c.fillStyle = "rgba(30,32,38,0.95)";
    c.globalAlpha = enabled ? 1 : on ? 0.8 : 0.4; c.fill(); c.strokeStyle = on ? "#7a520e" : "rgba(255,255,255,0.16)"; c.lineWidth = 1.3; c.stroke(); c.globalAlpha = 1;
    u.text(text, cx, y + 27, { size: 13, weight: "bold", color: on ? "#281a04" : "#e6dec8", shadow: null, maxW: pw - 6 });
    u.hit({ id: id_, x: cx, y: y + 26, w: pw, h: 40, enabled, fn: () => { set(v); app.sound.play("click", 0.6); app.invalidate(); } });
  });
}

export function swatches(u, { id, name, colors, val, set, x, y, w }) {
  const app = u.app, keys = Object.keys(colors);
  label(u, name.toUpperCase(), x, y);
  const step = Math.min(56, w / keys.length);
  keys.forEach((k, i) => {
    const cx = x + step / 2 + i * step, cy = y + 28, on = k === val, id_ = `${id}:${k}`;
    u.circle(cx, cy, 17); app.ctx.fillStyle = colors[k]; app.ctx.fill();
    app.ctx.strokeStyle = on ? "#fff" : "rgba(0,0,0,0.5)"; app.ctx.lineWidth = (on ? 3.5 : 2) * u.f; app.ctx.stroke();
    u.hit({ id: id_, x: cx, y: cy, w: 44, h: 44, fn: () => { set(k); app.sound.play("click", 0.6); app.invalidate(); } });
  });
}

export function slider(u, { id, name, val, set, x, y, w }) {
  const app = u.app, ctx = app.ctx;
  label(u, name.toUpperCase(), x, y);
  const sy = y + 27, sx0 = x + 14, sw = w - 28;
  u.rrect(sx0, sy - 4, sw, 8, 4); ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fill();
  u.rrect(sx0, sy - 4, Math.max(8, sw * val), 8, 4); ctx.fillStyle = "#e9a233"; ctx.fill();
  u.circle(sx0 + sw * val, sy, 14); ctx.fillStyle = "#fad670"; ctx.fill(); ctx.strokeStyle = "#7a520e"; ctx.lineWidth = 2 * u.f; ctx.stroke();
  const at = (dx) => set(Math.max(0, Math.min(1, (u.px(dx) - sx0) / sw)));
  u.hit({ id, x: sx0 + sw / 2, y: sy, w: sw + 40, h: 46, press: at, drag: at, fn: () => {} });
}

export function displayTab(u, x, y, w, h, host) {
  const app = u.app, st = app.store, s = st.settings, id = identity();
  if (w < 480) return displayColumn(u, x, y, w, host);
  const cw = (w - 20) / 2, rh = 66;
  const c1 = x, c2 = x + cw + 20;
  label(u, "YOUR NAME", c1, y);
  u.button({ id: "d-name", x: c1 + cw / 2, y: y + 28, w: cw, h: 40, label: id.name || "Choose a name", icon: "gear", style: "ghost", size: 14, iconSize: 16, fn: () => host.rename() });
  swatches(u, { id: "d-felt", name: "Table felt", colors: FELTS, val: s.felt, x: c1, y: y + rh, w: cw, set: (k) => { s.felt = k; app.ensureFelt?.(k); st.save(); } });
  swatches(u, { id: "d-back", name: "Card back", colors: BACKS, val: s.card_back, x: c1, y: y + rh * 2, w: cw, set: (k) => { s.card_back = k; st.save(); } });
  seg(u, { id: "d-4c", name: "Four-colour deck", opts: [[false, "Off"], [true, "On"]], val: !!s.four_color, x: c2, y, w: cw, set: (v) => { s.four_color = v; st.save(); } });
  seg(u, { id: "d-snd", name: "Sound", opts: [[false, "On"], [true, "Off"]], val: !!s.muted, x: c2, y: y + rh, w: cw, set: (v) => { s.muted = v; st.save(); } });
  slider(u, { id: "d-vol", name: "Volume", val: s.volume, x: c2, y: y + rh * 2, w: cw, set: (v) => { s.volume = Math.round(v * 20) / 20; st.save(); app.invalidate(); } });
  seg(u, { id: "d-anim", name: "Animation speed", opts: [["relaxed", "Relaxed"], ["normal", "Normal"], ["fast", "Fast"], ["turbo", "Turbo"]], val: s.anim_speed, x: c1, y: y + rh * 3, w, set: (v) => { s.anim_speed = v; st.save(); } });
  void h;
  return rh * 4;
}

const EDGES = [0, 0.6, 0.8, 0.9, 1];

/** A tap-to-type amount: the value in a wide field with a pencil. */
function moneyField(u, { id, name, val, x, y, w, enabled, fn }) {
  label(u, name.toUpperCase(), x, y);
  u.button({ id, x: x + w / 2, y: y + 26, w, h: 38, label: `${fmt(val)}  ✎`, style: "ghost", size: 15, enabled, fn });
}

/** The table's rules. Returns the height used, so the sheet can scroll. */
export function tableTab(u, sc, x, y, w, h, isHost) {
  const s = sc.s, cfg = s.cfg, owner = s.seats[s.host], send = (k) => (v) => sc.net.send({ t: "settings", [k]: v });
  const narrow = w < 420, hh = narrow ? 104 : 54;   // upright: the owner on one line, the buttons under it
  u.panel(x, y, w, hh, { r: 12, fill: "rgba(30,26,12,0.9)", border: "rgba(233,196,106,0.5)", bw: 1.2 });
  if (owner) u.avatar(parse(faceOf(owner)), x + 32, y + 27, 40, "#e9c46a");
  u.text("TABLE OWNER", x + 62, y + 15, { size: 10.5, weight: "bold", family: "num", color: GOLD, align: "left", shadow: null });
  u.text((owner ? owner.name : "No owner") + (isHost ? " (you)" : ""), x + 62, y + 35, { size: 17, weight: "bold", family: "display", color: "#f6e3a8", align: "left", shadow: null, maxW: narrow ? w - 74 : w - 380 });
  if (narrow) {
    const bw = isHost ? (w - 32) / 2 : w - 24, by = y + 76;
    u.button({ id: "p-invite", x: x + 12 + bw / 2, y: by, w: bw, h: 38, label: "Copy invite link", style: "dark", size: 13, fn: () => sc.invite() });
    if (isHost) u.button({ id: "p-close", x: x + w - 12 - bw / 2, y: by, w: bw, h: 38, label: "Close table", style: "red", size: 13, fn: () => sc.closeTable() });
  } else {
    u.button({ id: "p-invite", x: x + w - (isHost ? 258 : 80), y: y + 27, w: isHost ? 120 : 140, h: 38, label: isHost ? "Copy link" : "Copy invite link", style: "dark", size: 13, fn: () => sc.invite() });
    if (isHost) u.button({ id: "p-close", x: x + w - 66, y: y + 27, w: 112, h: 38, label: "Close table", style: "red", size: 13, fn: () => sc.closeTable() });
  }
  // every option is visible as a pill (one tap), and amounts are typed; two columns when sideways
  const cols = narrow ? 1 : 2, cw = (w - (cols - 1) * 20) / cols, rh = 68, y0 = y + hh + 16;
  const cell = (i) => ({ x: x + (i % cols) * (cw + 20), y: y0 + Math.floor(i / cols) * rh, w: cw });
  const edge = Number(cfg.ownerEdge === true ? 0.8 : cfg.ownerEdge) || 0;
  const rows = [
    (c) => moneyField(u, { id: "c-bb", name: "Minimum bet", val: cfg.bb, ...c, enabled: isHost, fn: () => sc.typeCfg("bb") }),
    (c) => moneyField(u, { id: "c-st", name: "Starting cash", val: cfg.stack, ...c, enabled: isHost, fn: () => sc.typeCfg("stack") }),
    (c) => seg(u, { id: "c-ts", name: "Time to decide", opts: [15, 30, 60, 90].map((v) => [v, v + " sec"]), val: cfg.turnSecs, ...c, enabled: isHost, set: send("turnSecs") }),
    (c) => seg(u, { id: "c-rb", name: "Buy back in when out", opts: [[true, "Yes"], [false, "No"]], val: cfg.rebuys, ...c, enabled: isHost, set: send("rebuys") }),
    (c) => seg(u, { id: "c-bs", name: "Bot speed", opts: [["fast", "Fast"], ["normal", "Normal"], ["slow", "Slow"]], val: cfg.botSpeed, ...c, enabled: isHost, set: send("botSpeed") }),
    (c) => seg(u, { id: "c-by", name: "Bot style", opts: [["careful", "Careful"], ["balanced", "Balanced"], ["wild", "Wild"]], val: cfg.botStyle, ...c, enabled: isHost, set: send("botStyle") }),
  ];
  rows.forEach((r, i) => r(cell(i)));
  let end = y0 + Math.ceil(rows.length / cols) * rh;
  // the owner's cheats, in plain sight on the owner's own page
  if (isHost) {
    u.text("CHEATS · ONLY YOU SEE THESE", x, end + 4, { size: 11, weight: "bold", family: "num", color: "#e9a233", align: "left", shadow: null });
    const want = s.force?.want, c2 = [
      (c) => seg(u, { id: "c-oe", name: "House edge", opts: EDGES.map((v) => [v, v ? Math.round(v * 100) + "%" : "Off"]), val: edge, ...c, set: send("ownerEdge") }),
      (c) => seg(u, { id: "c-pk", name: "See their cards", opts: [[false, "Off"], [true, "On"]], val: cfg.ownerPeek === true, ...c, set: send("ownerPeek") }),
    ];
    const y1 = end + 30;
    c2.forEach((r, i) => r({ x: x + (i % cols) * (cw + 20), y: y1 + Math.floor(i / cols) * rh, w: cw }));
    const fy = y1 + Math.ceil(c2.length / cols) * rh, bw = (w - 10) / 2;
    label(u, "THIS ROUND", x, fy);
    u.button({ id: "c-win", x: x + bw / 2, y: fy + 26, w: bw, h: 40, label: want === "win" ? "✓ Win this round" : "Win this round", style: want === "win" ? "gold" : "dark", size: 13.5, fn: () => sc.force("win") });
    u.button({ id: "c-lose", x: x + w - bw / 2, y: fy + 26, w: bw, h: 40, label: want === "lose" ? "✓ Lose this round" : "Lose this round", style: want === "lose" ? "red" : "dark", size: 13.5, fn: () => sc.force("lose") });
    u.text(sc.forceNote(), x, fy + 60, { size: 11.5, color: want ? "#e9c46a" : "#a99f88", align: "left", shadow: null, maxW: w });
    end = fy + 84;
  }
  u.text(isHost ? "Changes apply from the next hand." : `Only ${owner?.name || "the owner"} can change these.`, x, end + 4, { size: 12, color: "#a99f88", align: "left", shadow: null });
  return end + 20 - y;
}

/** Upright: one player per row; their name on top, the owner's buttons underneath. */
function playersColumn(u, sc, x, y, w, h, isHost) {
  const s = sc.s, seated = s.seats.map((p, i) => (p ? { p, i } : null)).filter(Boolean), rh = isHost ? 92 : 58;
  seated.forEach(({ p, i }, n) => {
    const top = y + n * (rh + 6);
    u.panel(x, top, w, rh, { r: 10, fill: "rgba(24,26,30,0.9)", border: i === s.host ? "rgba(233,196,106,0.6)" : "rgba(255,255,255,0.1)", bw: 1.1 });
    u.avatar(parse(faceOf(p)), x + 28, top + 29, 40, i === s.host ? "#e9c46a" : null);
    u.text(p.name, x + 56, top + 20, { size: 15, weight: "bold", color: i === s.you ? "#f6e3a8" : "#f4ecd8", align: "left", shadow: null, maxW: w - 66 });
    const tag = [i === s.host ? "OWNER" : "", p.bot ? "BOT" : "", i === s.you ? "YOU" : "", !p.connected ? "OFFLINE" : "", p.out ? "OUT" : ""].filter(Boolean).join(" · ");
    u.text(`${fmt(p.chips)}${tag ? "  ·  " + tag : ""}`, x + 56, top + 39, { size: 11, weight: "bold", family: "num", color: GOLD, align: "left", shadow: null, maxW: w - 66 });
    if (!isHost) return;
    const by = top + 70;
    u.button({ id: "cash" + i, x: x + 12 + 60, y: by, w: 120, h: 34, label: `Cash ${fmt(p.chips)}`, style: "ghost", size: 12, fn: () => sc.editChips(i) });
    if (i !== s.you) {
      u.button({ id: "rm" + i, x: x + w - 12 - 32, y: by, w: 64, h: 34, label: "Kick", style: "red", size: 12, fn: () => sc.net.send({ t: "kick", seat: i }) });
      if (!p.bot) u.button({ id: "own" + i, x: x + w - 12 - 64 - 8 - 50, y: by, w: 100, h: 34, label: "Make owner", style: "dark", size: 12, fn: () => sc.makeOwner(i, p.name) });
    }
  });
  if (isHost) u.button({ id: "p-addbot", x: x + w / 2, y: y + seated.length * (rh + 6) + 24, w: 160, h: 40, label: "Add a bot", icon: "hint", style: "dark", size: 13, iconSize: 15, enabled: s.seats.some((p) => !p), fn: () => sc.net.send({ t: "bot" }) });
  void h;
  return seated.length * (rh + 6) + (isHost ? 50 : 0);
}

export function playersTab(u, sc, x, y, w, h, isHost) {
  if (w < 420) return playersColumn(u, sc, x, y, w, h, isHost);
  const s = sc.s, app = u.app, cw = (w - 16) / 2, rows = 3;
  const seated = s.seats.map((p, i) => (p ? { p, i } : null)).filter(Boolean), rh = Math.min(58, (h - 50) / rows);
  seated.forEach(({ p, i }, n) => {
    const cx = x + (n % 2) * (cw + 16), cy = y + Math.floor(n / 2) * rh + rh / 2;
    u.panel(cx, cy - rh / 2 + 2, cw, rh - 4, { r: 10, fill: "rgba(24,26,30,0.9)", border: i === s.host ? "rgba(233,196,106,0.6)" : "rgba(255,255,255,0.1)", bw: 1.1 });
    u.avatar(parse(faceOf(p)), cx + 26, cy, 38, i === s.host ? "#e9c46a" : null);
    u.text(p.name, cx + 52, cy - 8, { size: 14, weight: "bold", color: i === s.you ? "#f6e3a8" : "#f4ecd8", align: "left", shadow: null, maxW: cw - (isHost ? (i !== s.you ? 300 : 170) : 80) });
    const tag = [i === s.host ? "OWNER" : "", p.bot ? "BOT" : "", i === s.you ? "YOU" : "", !p.connected ? "OFFLINE" : "", p.out ? "OUT" : ""].filter(Boolean).join(" · ");
    if (isHost) u.button({ id: "cash" + i, x: cx + cw - (i !== s.you ? 196 : 56), y: cy, w: 96, h: 36, label: fmt(p.chips), style: "ghost", size: 12, fn: () => sc.editChips(i) });
    u.text(isHost ? tag : `${fmt(p.chips)}${tag ? "  ·  " + tag : ""}`, cx + 52, cy + 10, { size: 11, weight: "bold", family: "num", color: GOLD, align: "left", shadow: null, maxW: isHost ? cw - 300 : cw - 70 });
    if (isHost && i !== s.you) {
      if (!p.bot) u.button({ id: "own" + i, x: cx + cw - 112, y: cy, w: 78, h: 36, label: "Owner", style: "dark", size: 12, fn: () => sc.makeOwner(i, p.name) });
      u.button({ id: "rm" + i, x: cx + cw - 34, y: cy, w: 56, h: 36, label: "Kick", style: "red", size: 12, fn: () => sc.net.send({ t: "kick", seat: i }) });
    }
  });
  if (isHost) u.button({ id: "p-addbot", x: x + 80, y: y + Math.ceil(seated.length / 2) * rh + 22, w: 150, h: 38, label: "Add a bot", icon: "hint", style: "dark", size: 13, iconSize: 15, enabled: s.seats.some((p) => !p), fn: () => sc.net.send({ t: "bot" }) });
  void app;
  return Math.ceil(seated.length / 2) * rh + (isHost ? 50 : 0);
}

/** The whole settings sheet for a phone: edge to edge, tabs on top. */
export function compactPanel(u, sc, panelObj) {
  const app = u.app, s = sc.s, [vx0, vy0, vx1, vy1] = app.view, isHost = s.you >= 0 && s.you === s.host;
  app.ctx.fillStyle = "rgba(0,0,0,0.7)"; app.ctx.fillRect(vx0 - 10, vy0 - 10, vx1 - vx0 + 20, vy1 - vy0 + 20);
  app.hit({ id: "pbg", x: 800, y: 450, w: 8000, h: 6000, press: () => {}, fn: () => {} });
  const m = 6, w = u.W - m * 2, h = u.H - m * 2;
  u.panel(m, m, w, h, { r: 14, fill: "rgba(14,16,19,0.98)", border: "rgba(233,196,106,0.7)", shadow: true });
  // the page scrolls under the tabs when it's taller than the sheet; tabs are drawn last so they
  // stay on top and catch taps before anything scrolled underneath them
  const narrow = w < 420, closeW = narrow ? 40 : 72, gap = narrow ? 4 : 6;
  const x = m + 16, top = m + 58, cw = w - 32, ch = h - 62;
  const ctx = app.ctx, scroll = panelObj.scroll || 0;
  app.hit({ id: "p-scroll", x: u.X(m + w / 2), y: u.Y(top + ch / 2), w: w * u.f, h: ch * u.f, pad: 0,
    press: (px, py) => { panelObj.lastY = py; }, drag: (px, py) => { if (panelObj.lastY != null) { panelObj.scroll = (panelObj.scroll || 0) - (py - panelObj.lastY) / u.f; panelObj.lastY = py; app.invalidate(); } } });
  ctx.save(); ctx.beginPath(); ctx.rect(u.X(m), u.Y(top), w * u.f, ch * u.f); ctx.clip();
  const y = top + 6 - scroll;
  let used;
  if (panelObj.tab === "table") used = tableTab(u, sc, x, y, cw, ch, isHost);
  else if (panelObj.tab === "players") used = playersTab(u, sc, x, y, cw, ch, isHost);
  else if (panelObj.tab === "avatar") avatarPicker(u, x, y, cw, ch - 6, (v) => sc.net.send({ t: "avatar", v }));
  else if (panelObj.tab === "rules") used = rulesView(u, x, y, cw, ch - 6);
  else used = displayTab(u, x, y, cw, ch, { rename: () => sc.rename() });
  ctx.restore();
  const room = Math.max(0, (used || 0) + 16 - ch);
  panelObj.scroll = Math.max(0, Math.min(room, panelObj.scroll || 0));
  if (room > 0) {   // a thin bar shows there's more below
    const bh = ch * (ch / (ch + room)), by = top + (ch - bh) * (panelObj.scroll / room);
    u.rrect(m + w - 6, by, 3, bh, 1.5); ctx.fillStyle = "rgba(233,196,106,0.5)"; ctx.fill();
  }
  u.rrect(m + 1, m + 1, w - 2, top - m - 1, 13); ctx.fillStyle = "rgba(14,16,19,1)"; ctx.fill();
  const tabs = [["table", "Table"], ["players", "Players"], ["avatar", "Avatar"], ["display", "Display"], ["rules", "Rules"]], tw = Math.min(100, (w - 20 - closeW - 8 - gap * 4) / 5);
  tabs.forEach(([id, name], i) => u.button({ id: "tab-" + id, x: m + 10 + tw / 2 + i * (tw + gap), y: m + 28, w: tw, h: 40, label: name, style: panelObj.tab === id ? "gold" : "dark", size: narrow ? 12 : 13.5, fn: () => { panelObj.tab = id; panelObj.scroll = 0; app.invalidate(); } }));
  u.button({ id: "pclose", x: m + w - 10 - closeW / 2, y: m + 28, w: closeW, h: 40, label: narrow ? undefined : "Close", icon: narrow ? "close" : undefined, iconSize: 16, style: "ghost", size: 13.5, fn: () => panelObj.close() });
}

/** Display options in one column, for a phone held upright. */
function displayColumn(u, x, y, w, host) {
  const app = u.app, st = app.store, s = st.settings, id = identity(), rh = 70;
  label(u, "YOUR NAME", x, y);
  u.button({ id: "d-name", x: x + w / 2, y: y + 28, w, h: 40, label: id.name || "Choose a name", icon: "gear", style: "ghost", size: 14, iconSize: 16, fn: () => host.rename() });
  swatches(u, { id: "d-felt", name: "Table felt", colors: FELTS, val: s.felt, x, y: y + rh, w, set: (k) => { s.felt = k; app.ensureFelt?.(k); st.save(); } });
  swatches(u, { id: "d-back", name: "Card back", colors: BACKS, val: s.card_back, x, y: y + rh * 2, w, set: (k) => { s.card_back = k; st.save(); } });
  seg(u, { id: "d-4c", name: "Four-colour deck", opts: [[false, "Off"], [true, "On"]], val: !!s.four_color, x, y: y + rh * 3, w, set: (v) => { s.four_color = v; st.save(); } });
  seg(u, { id: "d-snd", name: "Sound", opts: [[false, "On"], [true, "Off"]], val: !!s.muted, x, y: y + rh * 4, w, set: (v) => { s.muted = v; st.save(); } });
  slider(u, { id: "d-vol", name: "Volume", val: s.volume, x, y: y + rh * 5, w, set: (v) => { s.volume = Math.round(v * 20) / 20; st.save(); app.invalidate(); } });
  seg(u, { id: "d-anim", name: "Animation speed", opts: [["relaxed", "Relaxed"], ["normal", "Normal"], ["fast", "Fast"], ["turbo", "Turbo"]], val: s.anim_speed, x, y: y + rh * 6, w, set: (v) => { s.anim_speed = v; st.save(); } });
  return rh * 7;
}
