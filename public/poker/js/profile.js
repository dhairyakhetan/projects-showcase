// Controls shared by the table's settings panel and the lobby's profile page:
// segmented choices, swatches, a slider, the avatar maker and the display options.
import { roundRect, button } from "/blackjack/js/core.js";
import { LIMITS, PART_NAMES, COMBINATIONS, parse, toId, random, drawAvatar } from "./avatar.js";
import { identity, saveIdentity } from "./net.js";

const FELTS = { green: "#1e804a", blue: "#1e609e", red: "#96202c", purple: "#60348c", black: "#3e4248" };
const BACKS = { red: "#a81a22", blue: "#2048a0", black: "#2c2c34", green: "#166e40", purple: "#683096" };

/** A label with a row of choices on its right. opts: [[value, text], ...] */
export function segRow(app, ctx, { id, label, sub, opts, val, set, x, y, w, enabled = true }) {
  app.text(label, x, y - (sub ? 8 : 0), { size: 17, weight: "bold", color: "#f0e8d4", align: "left", shadow: null });
  if (sub) app.text(sub, x, y + 13, { size: 12.5, color: "#a99f88", align: "left", shadow: null, maxW: w * 0.42 });
  let right = x + w;
  for (let i = opts.length - 1; i >= 0; i--) {
    const [v, text] = opts[i], pw = app.measure(text, { size: 14, weight: "bold" }) + 28, on = v === val, id_ = `${id}:${i}`;
    const hover = enabled && app.isHover(id_);
    ctx.save();
    if (!enabled) ctx.globalAlpha = on ? 0.8 : 0.4;
    roundRect(ctx, right - pw, y - 18, pw, 36, 18);
    if (on) { const g = ctx.createLinearGradient(0, y - 18, 0, y + 18); g.addColorStop(0, "#fad670"); g.addColorStop(1, "#cd9428"); ctx.fillStyle = g; }
    else ctx.fillStyle = hover ? "rgba(70,74,84,0.95)" : "rgba(24,26,30,0.9)";
    ctx.fill();
    ctx.strokeStyle = on ? "#7a520e" : "rgba(255,255,255,0.14)"; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.restore();
    app.text(text, right - pw / 2, y + 1, { size: 14, weight: "bold", color: on ? "#281a04" : "#e6dec8", shadow: null });
    app.hit({ id: id_, x: right - pw / 2, y, w: pw, h: 36, enabled, fn: () => { set(v); app.sound.play("click", 0.6); app.invalidate(); } });
    right -= pw + 8;
  }
}

export function swatchRow(app, ctx, { id, label, colors, val, set, x, y, w }) {
  app.text(label, x, y, { size: 17, weight: "bold", color: "#f0e8d4", align: "left", shadow: null });
  const keys = Object.keys(colors);
  keys.forEach((k, i) => {
    const cx = x + w - 22 - (keys.length - 1 - i) * 50, on = k === val, id_ = `${id}:${k}`;
    ctx.beginPath(); ctx.arc(cx, y, 18, 0, 7); ctx.fillStyle = colors[k]; ctx.fill();
    ctx.strokeStyle = on ? "#fff" : app.isHover(id_) ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.5)"; ctx.lineWidth = on ? 3.5 : 2; ctx.stroke();
    app.hit({ id: id_, x: cx, y, w: 40, h: 40, fn: () => { set(k); app.sound.play("click", 0.6); app.invalidate(); } });
  });
}

export function sliderRow(app, ctx, { id, label, val, set, x, y, w }) {
  app.text(label, x, y, { size: 17, weight: "bold", color: "#f0e8d4", align: "left", shadow: null });
  const sw = Math.min(300, w * 0.5), sx0 = x + w - sw - 14;
  roundRect(ctx, sx0, y - 4, sw, 8, 4); ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fill();
  roundRect(ctx, sx0, y - 4, sw * val, 8, 4); ctx.fillStyle = "#e9a233"; ctx.fill();
  ctx.beginPath(); ctx.arc(sx0 + sw * val, y, 13, 0, 7); ctx.fillStyle = "#fad670"; ctx.fill(); ctx.strokeStyle = "#7a520e"; ctx.lineWidth = 2; ctx.stroke();
  const at = (px) => set(Math.max(0, Math.min(1, (px - sx0) / sw)));
  app.hit({ id, x: sx0 + sw / 2, y, w: sw + 40, h: 44, press: at, drag: at, fn: () => {} });
}

/** The avatar maker. onChange(avatarString) fires after every tweak. */
export function avatarTab(app, ctx, x, y, w, onChange) {
  const id = identity(), av = parse(id.avatar);
  const setId = (n) => { id.avatar = n; saveIdentity(id); onChange?.(id.avatar); app.invalidate(); };
  const apply = (a) => { id.avatar = toId(a); saveIdentity(id); onChange?.(id.avatar); app.invalidate(); };
  drawAvatar(ctx, av, x + 170, y + 140, 220, "rgba(233,196,106,0.9)");
  button(app, { id: "av-shuffle", x: x + 170, y: y + 290, w: 200, h: 46, label: "Surprise me", icon: "undo", style: "gold", size: 16, fn: () => { app.sound.play("pop", 0.6); setId(random()); } });
  app.text(`Face #${id.avatar.toLocaleString("en-US")}`, x + 170, y + 336, { size: 17, weight: "bold", family: "num", color: "#f6e3a8", shadow: null });
  app.text(`of ${COMBINATIONS.toLocaleString("en-US")} faces`, x + 170, y + 358, { size: 12.5, color: "#a99f88", shadow: null });
  button(app, { id: "av-id", x: x + 170, y: y + 402, w: 200, h: 40, label: "Enter an ID", style: "ghost", size: 14, fn: async () => {
    const v = await app.ask({ label: `Type a face ID, 0 to ${(COMBINATIONS - 1).toLocaleString("en-US")}. Friends can share theirs.`, value: String(id.avatar), max: 10 });
    const n = Number(String(v ?? "").replace(/[,\s#]/g, ""));
    if (v === null) return;
    if (Number.isInteger(n) && n >= 0 && n < COMBINATIONS) setId(n); else app.toast("That ID doesn't match a face", "bad");
  } });
  const colX = [x + 360, x + 730], colW = 330;
  PART_NAMES.forEach((name, i) => {
    const cx = colX[i % 2], cy = y + 40 + Math.floor(i / 2) * 78;
    app.text(name, cx, cy - 20, { size: 13, weight: "bold", family: "num", color: "#c9a85a", align: "left", shadow: null });
    const step = (d) => { const a = [...av]; a[i] = (a[i] + d + LIMITS[i]) % LIMITS[i]; apply(a); app.sound.play("click", 0.5); };
    button(app, { id: `av-p${i}`, x: cx + 20, y: cy + 10, w: 40, h: 36, label: "‹", style: "dark", size: 22, fn: () => step(-1) });
    app.text(`${av[i] + 1} / ${LIMITS[i]}`, cx + colW / 2 - 10, cy + 11, { size: 16, weight: "bold", family: "num", color: "#f6ecd2", shadow: null });
    button(app, { id: `av-n${i}`, x: cx + colW - 40, y: cy + 10, w: 40, h: 36, label: "›", style: "dark", size: 22, fn: () => step(1) });
  });
}

/** Name, felt, cards and sound. host.rename() asks for a new name. */
export function displayTab(app, ctx, x, y, w, host) {
  const st = app.store, s = st.settings, id = identity();
  let r = y + 30;
  const row = 62;
  app.text("Your name", x, r, { size: 17, weight: "bold", color: "#f0e8d4", align: "left", shadow: null });
  button(app, { id: "d-name", x: x + w - 120, y: r, w: 240, h: 40, label: id.name || "Choose a name", icon: "gear", style: "ghost", size: 15, fn: () => host.rename() });
  r += row;
  swatchRow(app, ctx, { id: "d-felt", label: "Table felt", colors: FELTS, val: s.felt, x, y: r, w, set: (k) => { s.felt = k; app.ensureFelt?.(k); st.save(); } });
  r += row;
  swatchRow(app, ctx, { id: "d-back", label: "Card back", colors: BACKS, val: s.card_back, x, y: r, w, set: (k) => { s.card_back = k; st.save(); } });
  r += row;
  segRow(app, ctx, { id: "d-4c", label: "Four-colour deck", sub: "Clubs green, diamonds blue", opts: [[false, "Off"], [true, "On"]], val: !!s.four_color, x, y: r, w, set: (v) => { s.four_color = v; st.save(); } });
  r += row;
  segRow(app, ctx, { id: "d-snd", label: "Sound", opts: [[false, "On"], [true, "Off"]], val: !!s.muted, x, y: r, w, set: (v) => { s.muted = v; st.save(); } });
  r += row;
  sliderRow(app, ctx, { id: "d-vol", label: "Volume", val: s.volume, x, y: r, w, set: (v) => { s.volume = Math.round(v * 20) / 20; st.save(); app.invalidate(); } });
  r += row;
  segRow(app, ctx, { id: "d-anim", label: "Animation speed", opts: [["relaxed", "Relaxed"], ["normal", "Normal"], ["fast", "Fast"], ["turbo", "Turbo"]], val: s.anim_speed, x, y: r, w, set: (v) => { s.anim_speed = v; st.save(); } });
}
