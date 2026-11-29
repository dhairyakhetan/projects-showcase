// The avatar maker: a big preview, one row of part names, and every choice for
// that part drawn as a little face, so you pick by looking rather than by number.
// Works in any units (see ui.js): desktop passes design units, phones real pixels.
import { LIMITS, COMBINATIONS, parse, toId, random } from "./avatar.js";
import { identity, saveIdentity } from "./net.js";

const PARTS = [["Hair", 2], ["Hair colour", 3], ["Skin", 1], ["Head", 0], ["Eyes", 4], ["Mouth", 5], ["Top", 6], ["Top colour", 7], ["Background", 8]];
let cat = 2;   // the part being chosen, kept while the page stays open

export function avatarPicker(u, x, y, w, h, onChange) {
  const app = u.app, ctx = app.ctx, id = identity(), av = parse(id.avatar);
  const setId = (n) => { id.avatar = n; saveIdentity(id); onChange?.(n); app.invalidate(); };
  const compact = h < 400;
  if (w < 520) return narrowPicker(u, x, y, w, h, av, id, setId);

  // preview column
  const lw = Math.min(w * 0.3, compact ? 190 : 270), cx = x + lw / 2;
  const size = Math.min(lw - 24, h - (compact ? 128 : 160));
  u.avatar(av, cx, y + size / 2 + 4, size, "rgba(233,196,106,0.95)");
  let by = y + size + (compact ? 22 : 30);
  u.text(`Face #${id.avatar.toLocaleString("en-US")}`, cx, by, { size: compact ? 13 : 16, weight: "bold", family: "num", color: "#f6e3a8", shadow: null });
  by += compact ? 30 : 40;
  const bw = Math.min(lw - 16, 200), bh = compact ? 38 : 44;
  u.button({ id: "av-shuffle", x: cx, y: by, w: bw, h: bh, label: "Surprise me", icon: "undo", style: "gold", size: compact ? 14 : 16, iconSize: compact ? 15 : 18, fn: () => { app.sound.play("pop", 0.6); setId(random()); } });
  u.button({ id: "av-id", x: cx, y: by + bh + 8, w: bw, h: bh - 4, label: "Use a face ID", style: "ghost", size: compact ? 12.5 : 14, fn: async () => {
    const v = await app.ask({ label: `Type a face ID (0 to ${(COMBINATIONS - 1).toLocaleString("en-US")}). Friends can share theirs.`, value: String(id.avatar), max: 10 });
    if (v === null) return;
    const n = Number(String(v).replace(/[,\s#]/g, ""));
    if (Number.isInteger(n) && n >= 0 && n < COMBINATIONS) setId(n); else app.toast("That ID doesn't match a face", "bad");
  } });

  partsAndOptions(u, av, setId, x + lw + (compact ? 14 : 28), y, x + w - (x + lw + (compact ? 14 : 28)), h, compact);
}

/** An upright phone: the face and its buttons on top, then the parts, then every option across the full width. */
function narrowPicker(u, x, y, w, h, av, id, setId) {
  const app = u.app, size = 92;
  u.avatar(av, x + size / 2 + 4, y + size / 2 + 4, size, "rgba(233,196,106,0.95)");
  const bx = x + size + 20, bw = w - size - 20;
  u.text(`Face #${id.avatar.toLocaleString("en-US")}`, bx, y + 14, { size: 13, weight: "bold", family: "num", color: "#f6e3a8", align: "left", shadow: null });
  u.button({ id: "av-shuffle", x: bx + bw / 2, y: y + 46, w: bw, h: 38, label: "Surprise me", icon: "undo", style: "gold", size: 14, iconSize: 15, fn: () => { app.sound.play("pop", 0.6); setId(random()); } });
  u.button({ id: "av-id", x: bx + bw / 2, y: y + 88, w: bw, h: 36, label: "Use a face ID", style: "ghost", size: 12.5, fn: () => askId(app, id, setId) });
  partsAndOptions(u, av, setId, x, y + size + 30, w, h - size - 30, true);
}

async function askId(app, id, setId) {
  const v = await app.ask({ label: `Type a face ID (0 to ${(COMBINATIONS - 1).toLocaleString("en-US")}). Friends can share theirs.`, value: String(id.avatar), max: 10 });
  if (v === null) return;
  const n = Number(String(v).replace(/[,\s#]/g, ""));
  if (Number.isInteger(n) && n >= 0 && n < COMBINATIONS) setId(n); else app.toast("That ID doesn't match a face", "bad");
}

function partsAndOptions(u, av, setId, gx, y, gw, h, compact) {
  const app = u.app, ctx = app.ctx;
  // part names, wrapping onto a second line if they need to
  const chipH = compact ? 32 : 38, fs = compact ? 12.5 : 14;
  let rx = gx, ry = y + chipH / 2;
  PARTS.forEach(([name, part]) => {
    const cw = u.measure(name, { size: fs, weight: "bold" }) + (compact ? 22 : 30);
    if (rx + cw > gx + gw + 1) { rx = gx; ry += chipH + 8; }
    u.button({ id: "cat" + part, x: rx + cw / 2, y: ry, w: cw, h: chipH, label: name, style: cat === part ? "gold" : "dark", size: fs, fn: () => { cat = part; app.invalidate(); } });
    rx += cw + 8;
  });

  // every option for that part, as faces
  const n = LIMITS[cat], top = ry + chipH / 2 + (compact ? 12 : 20), gh = y + h - top;
  const cols = n <= 4 ? n : n <= 6 ? 3 : n === 8 ? 4 : 5, rows = Math.ceil(n / cols), gap = compact ? 8 : 12;
  const tile = Math.min((gw - gap * (cols - 1)) / cols, (gh - gap * (rows - 1)) / rows, compact ? 96 : 130);
  const ox = gx + (gw - (cols * tile + (cols - 1) * gap)) / 2;
  for (let k = 0; k < n; k++) {
    const tx = ox + (k % cols) * (tile + gap) + tile / 2, ty = top + Math.floor(k / cols) * (tile + gap) + tile / 2;
    const on = av[cat] === k, idk = `opt${cat}-${k}`, hover = app.isHover(idk);
    u.rrect(tx - tile / 2, ty - tile / 2, tile, tile, tile * 0.16);
    ctx.fillStyle = on ? "rgba(233,196,106,0.2)" : hover ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.03)"; ctx.fill();
    ctx.strokeStyle = on ? "#e9c46a" : "rgba(255,255,255,0.12)"; ctx.lineWidth = (on ? 3 : 1.2) * u.f; ctx.stroke();
    const v = [...av]; v[cat] = k;
    u.avatar(v, tx, ty, tile * 0.78);
    u.hit({ id: idk, x: tx, y: ty, w: tile, h: tile, fn: () => { app.sound.play("click", 0.5); setId(toId(v)); } });
  }
}
