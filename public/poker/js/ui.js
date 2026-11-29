// Phone-sized layout helpers. On a small screen everything is laid out in real
// CSS pixels (so a 44 px button really is 44 px) and converted to the canvas's
// design units here, instead of being scaled down with the 1600x900 table.
import { button, panel } from "/blackjack/js/core.js";
import { drawAvatar } from "./avatar.js";

/** A phone held upright: the poker table has its own tall layout for this (no more "turn your phone"). */
export const isUpright = (app) => { const c = app.canvas; return c.clientHeight > c.clientWidth && c.clientWidth < 700; };
export const isPhone = (app) => app.canvas.clientHeight < 520 || app.canvas.clientWidth < 720;

/**
 * The phone layouts were drawn for a window at least MIN_H px tall. Safari on an iPhone held
 * sideways, with its address and tab bars showing, leaves about 260 px, and the seats, board and
 * cards piled on top of each other. On a shorter window everything is laid out for a taller one
 * and shrinks evenly (g), so the table keeps its shape.
 */
const MIN_H = 340;
export function phoneBox(app) {
  const W = app.canvas.clientWidth || 1, H = app.canvas.clientHeight || 1, g = Math.min(1, H / MIN_H);
  return { W: W / g, H: H / g, g };
}

/** Real-pixel layout over the visible window (phones). */
export function ui(app) {
  const [vx0, vy0, vx1] = app.view, { W, H } = phoneBox(app);
  return makeUi(app, vx0, vy0, (vx1 - vx0) / W, W, H);
}

/** The same helpers in the 1600x900 design space, so one drawing routine serves desktop and phone. */
export function designUi(app) { return makeUi(app, 0, 0, 1, 1600, 900); }

function makeUi(app, vx0, vy0, f, W, H) {
  const X = (x) => vx0 + x * f, Y = (y) => vy0 + y * f;
  const u = {
    app, f, W, H, X, Y, ctx: app.ctx,
    px: (dx) => (dx - vx0) / f, py: (dy) => (dy - vy0) / f,
    text(str, x, y, o = {}) { app.text(str, X(x), Y(y), { ...o, size: (o.size || 14) * f, maxW: o.maxW && o.maxW * f, shadowOff: o.shadowOff && o.shadowOff * f }); },
    measure(str, o = {}) { return app.measure(str, { ...o, size: (o.size || 14) * f }) / f; },
    button(o) { button(app, { ...o, x: X(o.x), y: Y(o.y), w: o.w * f, h: o.h * f, size: (o.size || 15) * f, iconSize: o.iconSize && o.iconSize * f }); },
    panel(x, y, w, h, o = {}) { panel(app.ctx, X(x), Y(y), w * f, h * f, { ...o, r: (o.r ?? 12) * f, bw: o.bw && o.bw * f }); },
    hit(o) { app.hit({ ...o, x: X(o.x), y: Y(o.y), w: o.w * f, h: o.h * f }); },
    avatar(av, x, y, size, ring) { drawAvatar(app.ctx, av, X(x), Y(y), size * f, ring); },
    rrect(x, y, w, h, r) { app.ctx.beginPath(); app.ctx.roundRect(X(x), Y(y), w * f, h * f, r * f); },
    circle(x, y, r) { app.ctx.beginPath(); app.ctx.arc(X(x), Y(y), r * f, 0, 7); },
  };
  return u;
}
