// Avatars are drawn, not stored as pictures: nine small numbers pick the parts,
// so there are millions of faces and the server only keeps a short string.
// LIMITS must match AVATAR_LIMITS in cloudflare/poker/engine.js.
export const LIMITS = [3, 6, 10, 8, 6, 6, 4, 8, 8];
export const PART_NAMES = ["Head", "Skin", "Hair", "Hair colour", "Eyes", "Mouth", "Body", "Shirt", "Background"];

const SKIN = ["#f9d9bd", "#f1c27d", "#e0ac69", "#c68642", "#8d5524", "#5c3a21"];
const HAIR = ["#1b1b1b", "#4a2f1b", "#8b5a2b", "#d9a441", "#ece0a0", "#b8372b", "#8a9099", "#3b6ea5"];
const SHIRT = ["#c8f55a", "#e06c5a", "#4f8fd9", "#8e6bd8", "#f2b84b", "#3fb38a", "#e8e6dc", "#2b2f36"];
const BG = ["#1f3b2c", "#2c2f4a", "#4a2c35", "#3b3a26", "#26404a", "#3f2f4f", "#4a3a26", "#33373d"];
const INK = "#241913";

export const parse = (s) => {
  const p = String(s ?? "").split("-").map(Number);
  return LIMITS.map((n, i) => (Number.isInteger(p[i]) && p[i] >= 0 && p[i] < n ? p[i] : 0));
};
export const stringify = (a) => a.join("-");
export const random = () => stringify(LIMITS.map((n) => Math.floor(Math.random() * n)));
export const COMBINATIONS = LIMITS.reduce((a, b) => a * b, 1);

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v + (amt < 0 ? v : 255 - v) * amt))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** Draws avatar `av` (an array or its string) as a circle of diameter s centred on (cx, cy). */
export function drawAvatar(ctx, av, cx, cy, s, ring = null) {
  const [shape, skin, hair, hc, eyes, mouth, body, shirt, bg] = Array.isArray(av) ? av : parse(av);
  const sk = SKIN[skin], skd = shade(sk, -0.16), hcol = HAIR[hc], sh = SHIRT[shirt];
  const hx = cx, hy = cy - 0.07 * s;
  const rx = shape === 1 ? 0.22 * s : 0.25 * s, ry = shape === 1 ? 0.31 * s : 0.27 * s;
  const ell = (x, y, a, b, fill) => { ctx.beginPath(); ctx.ellipse(x, y, a, b, 0, 0, 7); ctx.fillStyle = fill; ctx.fill(); };
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, s / 2, 0, 7); ctx.clip();
  ctx.fillStyle = BG[bg]; ctx.fillRect(cx - s / 2, cy - s / 2, s, s);

  // hair behind the head
  if (hair === 5) ell(hx, hy - 0.03 * s, 0.36 * s, 0.34 * s, hcol);
  if (hair === 3) { ctx.fillStyle = hcol; ctx.beginPath(); ctx.roundRect(hx - rx - 0.07 * s, hy - 0.2 * s, 2 * rx + 0.14 * s, 0.7 * s, 0.14 * s); ctx.fill(); }
  if (hair === 9) { ctx.save(); ctx.translate(hx + rx + 0.03 * s, hy + 0.1 * s); ctx.rotate(0.35); ell(0, 0.07 * s, 0.07 * s, 0.17 * s, hcol); ctx.restore(); }

  // shoulders and shirt
  ell(cx, cy + 0.54 * s, 0.47 * s, 0.3 * s, sh);
  ctx.save(); ctx.beginPath(); ctx.ellipse(cx, cy + 0.54 * s, 0.47 * s, 0.3 * s, 0, 0, 7); ctx.clip();
  if (body === 1) { ctx.strokeStyle = shade(sh, -0.25); ctx.lineWidth = 0.05 * s; ctx.beginPath(); ctx.arc(cx, cy + 0.3 * s, 0.17 * s, 0, 3.14); ctx.stroke(); ctx.fillStyle = shade(sh, -0.3); ctx.fillRect(cx - 0.12 * s, cy + 0.5 * s, 0.015 * s, 0.1 * s); ctx.fillRect(cx + 0.1 * s, cy + 0.5 * s, 0.015 * s, 0.1 * s); }
  if (body === 2) { ctx.fillStyle = "#f4f1e8"; ctx.beginPath(); ctx.moveTo(cx - 0.1 * s, cy + 0.26 * s); ctx.lineTo(cx + 0.1 * s, cy + 0.26 * s); ctx.lineTo(cx, cy + 0.5 * s); ctx.fill(); ctx.fillStyle = "#b8372b"; ctx.beginPath(); ctx.moveTo(cx - 0.03 * s, cy + 0.32 * s); ctx.lineTo(cx + 0.03 * s, cy + 0.32 * s); ctx.lineTo(cx + 0.045 * s, cy + 0.6 * s); ctx.lineTo(cx, cy + 0.65 * s); ctx.lineTo(cx - 0.045 * s, cy + 0.6 * s); ctx.fill(); }
  if (body === 3) { ctx.fillStyle = shade(sh, -0.22); for (let y = cy + 0.34 * s; y < cy + s; y += 0.09 * s) ctx.fillRect(cx - s, y, 2 * s, 0.035 * s); }
  ctx.restore();

  // neck, ears, head
  ctx.fillStyle = skd; ctx.fillRect(cx - 0.07 * s, hy + 0.18 * s, 0.14 * s, 0.17 * s);
  ell(hx - rx, hy + 0.02 * s, 0.035 * s, 0.05 * s, skd); ell(hx + rx, hy + 0.02 * s, 0.035 * s, 0.05 * s, skd);
  ctx.beginPath();
  if (shape === 2) ctx.roundRect(hx - rx, hy - ry, 2 * rx, 2 * ry + 0.02 * s, 0.11 * s); else ctx.ellipse(hx, hy, rx, ry, 0, 0, 7);
  ctx.fillStyle = sk; ctx.fill();

  // hair in front
  ctx.fillStyle = hcol;
  const cap = (alpha = 1, lift = 0.07) => { ctx.save(); ctx.globalAlpha = alpha; ctx.beginPath(); ctx.ellipse(hx, hy - lift * s, rx * 1.05, ry * 0.98 - (0.07 - lift) * s, 0, Math.PI, 0); ctx.fill(); ctx.restore(); };
  if (hair === 1 || hair === 3 || hair === 6 || hair === 9) cap();
  if (hair === 2) cap(0.5, 0.1);
  if (hair === 3) { ctx.fillRect(hx - rx - 0.01 * s, hy - 0.07 * s, 0.07 * s, 0.34 * s); ctx.fillRect(hx + rx - 0.06 * s, hy - 0.07 * s, 0.07 * s, 0.34 * s); }
  if (hair === 4) { ctx.beginPath(); ctx.roundRect(hx - 0.05 * s, hy - ry - 0.11 * s, 0.1 * s, ry + 0.06 * s, 0.05 * s); ctx.fill(); }
  if (hair === 5) cap(1, 0.1);
  if (hair === 6) ell(hx, hy - ry - 0.06 * s, 0.09 * s, 0.09 * s, hcol);
  if (hair === 7) { cap(1, 0.08); ctx.beginPath(); ctx.moveTo(hx - rx * 1.05, hy - 0.06 * s); ctx.quadraticCurveTo(hx - 0.02 * s, hy - ry * 0.95, hx + rx * 0.9, hy - 0.1 * s); ctx.lineTo(hx + rx * 1.05, hy - 0.06 * s); ctx.lineTo(hx + rx, hy - ry * 0.5); ctx.lineTo(hx - rx, hy - ry * 0.5); ctx.fill(); }
  if (hair === 8) { cap(1, 0.09); for (let k = 0; k < 5; k++) { const x = hx - rx + (k + 0.5) * (2 * rx / 5); ctx.beginPath(); ctx.moveTo(x - 0.05 * s, hy - ry * 0.85); ctx.lineTo(x, hy - ry - 0.09 * s); ctx.lineTo(x + 0.05 * s, hy - ry * 0.85); ctx.fill(); } }

  // face
  const ey = hy + 0.0 * s, dx = 0.09 * s;
  ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1, 0.018 * s); ctx.lineCap = "round";
  const dot = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
  const arc = (x, y, r, up) => { ctx.beginPath(); ctx.arc(x, y, r, up ? Math.PI : 0, up ? 0 : Math.PI); ctx.stroke(); };
  if (eyes === 0) { dot(hx - dx, ey, 0.022 * s); dot(hx + dx, ey, 0.022 * s); }
  else if (eyes === 1) { for (const sx of [-1, 1]) { ell(hx + sx * dx, ey, 0.04 * s, 0.045 * s, "#fff"); dot(hx + sx * dx, ey + 0.005 * s, 0.022 * s); } }
  else if (eyes === 2) { for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(hx + sx * dx - 0.035 * s, ey); ctx.lineTo(hx + sx * dx + 0.035 * s, ey); ctx.stroke(); } }
  else if (eyes === 3) { arc(hx - dx, ey + 0.015 * s, 0.035 * s, true); arc(hx + dx, ey + 0.015 * s, 0.035 * s, true); }
  else if (eyes === 4) { for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(hx + sx * dx, ey, 0.055 * s, 0, 7); ctx.stroke(); dot(hx + sx * dx, ey, 0.015 * s); } ctx.beginPath(); ctx.moveTo(hx - dx + 0.055 * s, ey); ctx.lineTo(hx + dx - 0.055 * s, ey); ctx.stroke(); }
  else { dot(hx - dx, ey, 0.022 * s); arc(hx + dx, ey + 0.015 * s, 0.035 * s, true); }
  const my = hy + 0.15 * s;
  if (mouth === 0) arc(hx, my - 0.03 * s, 0.07 * s, false);
  else if (mouth === 1) { ctx.beginPath(); ctx.ellipse(hx, my - 0.01 * s, 0.075 * s, 0.05 * s, 0, 0, Math.PI); ctx.closePath(); ctx.fillStyle = "#fff"; ctx.fill(); ctx.stroke(); }
  else if (mouth === 2) { ctx.beginPath(); ctx.moveTo(hx - 0.05 * s, my); ctx.lineTo(hx + 0.05 * s, my); ctx.stroke(); }
  else if (mouth === 3) { ell(hx, my, 0.03 * s, 0.038 * s, INK); }
  else if (mouth === 4) { ctx.beginPath(); ctx.moveTo(hx - 0.05 * s, my + 0.01 * s); ctx.quadraticCurveTo(hx + 0.02 * s, my + 0.02 * s, hx + 0.07 * s, my - 0.03 * s); ctx.stroke(); }
  else { arc(hx, my - 0.03 * s, 0.07 * s, false); ell(hx + 0.01 * s, my + 0.045 * s, 0.025 * s, 0.03 * s, "#e0707a"); }
  ctx.restore();
  if (ring) { ctx.beginPath(); ctx.arc(cx, cy, s / 2 - 1, 0, 7); ctx.strokeStyle = ring; ctx.lineWidth = Math.max(2, s * 0.045); ctx.stroke(); }
}
