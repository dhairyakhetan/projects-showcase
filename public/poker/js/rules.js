// How to play, in plain words, with the hands drawn as real cards.
const STEPS = [
  "Everyone gets 2 cards that only they can see.",
  "5 shared cards are turned face up in the middle: first 3, then 1, then 1 more.",
  "Your hand is the best 5 cards you can make from your 2 plus the 5 shared ones.",
  "When it's your turn you can Fold (give up this hand), Check (carry on without betting, if nobody has bet), Call (match the bet) or Raise (bet more).",
  "To get each hand going, two players take turns putting in a small starting bet. 'Min bet' is the smallest bet you can make.",
  "You win all the chips in the middle if everyone else folds, or if you have the best hand when the cards are shown.",
];

const HANDS = [
  ["Royal flush", "AS KS QS JS 10S", "A K Q J 10, all one suit"],
  ["Straight flush", "9H 8H 7H 6H 5H", "5 in a row, all one suit"],
  ["Four of a kind", "QC QD QH QS 7C", "4 cards the same"],
  ["Full house", "KH KD KC 4S 4H", "3 the same + 2 the same"],
  ["Flush", "AD JD 8D 5D 2D", "5 cards of one suit"],
  ["Straight", "10C 9D 8S 7H 6C", "5 in a row"],
  ["Three of a kind", "7S 7H 7D KC 2H", "3 cards the same"],
  ["Two pair", "JH JC 4D 4S AC", "2 pairs"],
  ["Pair", "9S 9D AH 6C 3S", "2 cards the same"],
  ["High card", "AH JD 8C 5S 2H", "none of the above: highest card wins"],
];

let page = "basics";

function wrap(u, text, width, size) {
  const words = text.split(" "), lines = [];
  let cur = "";
  for (const w of words) { const t = cur ? cur + " " + w : w; if (cur && u.measure(t, { size }) > width) { lines.push(cur); cur = w; } else cur = t; }
  lines.push(cur);
  return lines;
}

export function rulesView(u, x, y, w, h) {
  const app = u.app, compact = h < 400, s = app.store.settings;
  const tabW = compact ? 120 : 150, tabH = compact ? 34 : 40;
  [["basics", "The basics"], ["hands", "Best hands"]].forEach(([id, label], i) =>
    u.button({ id: "rp-" + id, x: x + tabW / 2 + i * (tabW + 8), y: y + tabH / 2, w: tabW, h: tabH, label, style: page === id ? "gold" : "dark", size: compact ? 13 : 15, fn: () => { page = id; app.invalidate(); } }));
  const top = y + tabH + (compact ? 14 : 24), avail = y + h - top;
  if (page === "basics") {
    const size = compact ? 13.5 : 18, lh = size * 1.35, colW = compact ? w : Math.min(w, 980);
    let cy = top;
    STEPS.forEach((step, i) => {
      u.circle(x + size * 0.8, cy + size * 0.55, size * 0.8); app.ctx.fillStyle = "#e9c46a"; app.ctx.fill();
      u.text(String(i + 1), x + size * 0.8, cy + size * 0.6, { size: size * 0.85, weight: "bold", color: "#1c1406", shadow: null });
      const lines = wrap(u, step, colW - size * 2.6, size);
      lines.forEach((l, k) => u.text(l, x + size * 2.2, cy + size * 0.6 + k * lh, { size, color: "#f0e8d4", align: "left", shadow: null }));
      cy += lines.length * lh + (compact ? 8 : 14);
    });
    return cy - y;
  }
  // best hands, best first, in two columns (one on a phone held upright, which scrolls)
  const one = w < 420, rowsPer = one ? 10 : 5, colW = one ? w : (w - 20) / 2, rh = one ? 62 : Math.min(avail / rowsPer, compact ? 60 : 96);
  const cardH = rh * 0.78, cardW = cardH * 0.75, scale = (cardW * u.f) / 129;
  HANDS.forEach(([name, cards, note], i) => {
    const col = Math.floor(i / rowsPer), row = i % rowsPer, rx = x + col * (colW + 20), ry = top + row * rh + rh / 2;
    u.text(`${i + 1}. ${name}`, rx, ry - (compact ? 8 : 12), { size: compact ? 13 : 17, weight: "bold", color: "#f6e3a8", align: "left", shadow: null, maxW: colW * 0.42 });
    u.text(note, rx, ry + (compact ? 9 : 13), { size: compact ? 10.5 : 13, color: "#bfb494", align: "left", shadow: null, maxW: colW * 0.42 });
    cards.split(" ").forEach((c, k) => app.assets.card(app.ctx, c, u.X(rx + colW * 0.44 + cardW / 2 + k * (cardW + 3)), u.Y(ry), { scale, fourColor: s.four_color }));
  });
  return top - y + rowsPer * rh;
}
