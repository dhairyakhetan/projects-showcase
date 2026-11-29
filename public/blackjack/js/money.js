// A box for typing an amount of money, used by both games instead of rows of amount buttons.
// The number gets its commas while you type (10000000 → 10,000,000), and a slider underneath
// runs from the smallest allowed amount up to the largest. The slider is on a log scale, so
// both $500 and $5,000,000 are easy to land on.

const CSS = `
#money { position: absolute; inset: 0; z-index: 8; display: grid; grid-template-columns: minmax(0, 1fr); place-items: center; padding: 16px; background: rgba(0,0,0,.62); animation: money-fade .18s ease-out; }
#money[hidden] { display: none; }
#money form { box-sizing: border-box; width: min(440px, calc(100vw - 32px)); display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; padding: 22px; background: #0f110d; border: 1px solid var(--line); border-top: 2px solid var(--accent); box-shadow: 0 24px 60px rgba(0,0,0,.6); animation: money-pop .2s cubic-bezier(.2,.9,.3,1.2); }
#money label { font-size: 12px; color: var(--dim); line-height: 1.5; }
#money .field { display: flex; align-items: center; gap: 6px; background: #0b0c0a; border: 1px solid var(--line); padding: 0 14px; }
#money .field:focus-within { border-color: var(--accent); }
#money .field span { font: 500 24px var(--mono); color: var(--dim); }
#money input[type=text] { flex: 1; min-width: 0; width: 100%; font: 500 26px var(--mono); letter-spacing: .02em; color: var(--fg); background: transparent; border: 0; padding: 12px 0; outline: none; }
#money input[type=range] { width: 100%; margin: 4px 0 0; accent-color: var(--accent); height: 28px; }
#money .ends { display: flex; justify-content: space-between; font-size: 11px; color: var(--dim); margin-top: -8px; }
#money .note { min-height: 1.3em; font-size: 11px; color: #f2a496; }
#money .quick { display: flex; flex-wrap: wrap; gap: 8px; }
#money .row { display: flex; gap: 10px; justify-content: flex-end; }
#money button { font: 12px var(--mono); color: var(--fg); background: transparent; border: 1px solid var(--line); padding: 11px 18px; cursor: pointer; transition: background .15s, color .15s, border-color .15s; }
#money button.go { border-color: var(--accent); color: var(--accent); }
#money button:hover, #money button:focus-visible { background: var(--accent); color: var(--bg); border-color: var(--accent); outline: none; }
@keyframes money-fade { from { opacity: 0; } }
@keyframes money-pop { from { opacity: 0; transform: translateY(10px) scale(.97); } }
@media (prefers-reduced-motion: reduce) { #money, #money form { animation: none; } }
`;

const fmt = (n) => n.toLocaleString("en-US");
const digits = (s) => String(s).replace(/\D/g, "").replace(/^0+(?=\d)/, "");

let box = null;
function build() {
  if (box) return box;
  const style = document.createElement("style"); style.textContent = CSS; document.head.appendChild(style);
  box = document.createElement("div"); box.id = "money"; box.hidden = true;
  box.innerHTML = `<form autocomplete="off" novalidate>
    <label for="money-in"></label>
    <div class="field"><span>$</span><input id="money-in" type="text" size="1" inputmode="numeric" enterkeyhint="done" spellcheck="false"></div>
    <input type="range" min="0" max="1000" step="1" aria-label="Amount">
    <div class="ends"><span></span><span></span></div>
    <div class="quick"></div>
    <div class="note" role="status"></div>
    <div class="row"><button type="button" class="x">cancel</button><button type="submit" class="go">ok</button></div>
  </form>`;
  (document.getElementById("app") || document.body).appendChild(box);
  return box;
}

/** Round to a friendly amount: two significant figures, so the slider lands on 25,000, not 24,871. */
function friendly(n) {
  if (n < 100) return Math.round(n);
  const p = 10 ** (Math.floor(Math.log10(n)) - 1);
  return Math.round(n / p) * p;
}

/**
 * Ask for an amount in whole dollars. Resolves to the number, or null if cancelled.
 * extra: buttons beside the slider ([label, value]) for values a number can't say, like "No limit".
 */
export const MOST = 10000000;   // $10,000,000: the most of anything in either game

export function askMoney(app, { label, value, min = 1, max = MOST, extra = [] }) {
  max = Math.min(max, MOST);
  const el = build(), form = el.querySelector("form"), input = el.querySelector("#money-in"), range = el.querySelector("input[type=range]");
  const note = el.querySelector(".note"), quick = el.querySelector(".quick"), [lo, hi] = el.querySelectorAll(".ends span");
  el.querySelector("label").textContent = label;
  lo.textContent = "$" + fmt(min); hi.textContent = "max $" + fmt(max);
  const toPos = (v) => Math.round((1000 * Math.log(Math.max(min, Math.min(max, v)) / min)) / Math.log(max / min));
  const fromPos = (p) => Math.max(min, Math.min(max, friendly(min * Math.exp((p / 1000) * Math.log(max / min)))));
  const show = (n, keepCaret) => {
    const before = input.value, caretFromEnd = before.length - (input.selectionEnd ?? before.length);
    input.value = n === null ? "" : fmt(n);
    if (keepCaret) { const at = Math.max(0, input.value.length - caretFromEnd); input.setSelectionRange(at, at); }
    note.textContent = n === null ? "" : n < min ? `At least $${fmt(min)}` : "";
  };
  // typing past the most stops at it, and says so
  input.oninput = () => {
    const d = digits(input.value).slice(0, 12);
    let n = d ? Number(d) : null, capped = false;
    if (n !== null && n > max) { n = max; capped = true; }
    show(n, !capped);
    if (capped) {
      input.setSelectionRange(input.value.length, input.value.length);
      note.textContent = max === MOST ? "$10,000,000 is the max amount" : `$${fmt(max)} is the most here`;
    }
    if (n !== null) range.value = toPos(n);
  };
  range.oninput = () => { show(fromPos(Number(range.value)), false); };
  quick.innerHTML = "";
  const v0 = typeof value === "number" && Number.isFinite(value) ? value : min;
  show(Math.round(v0), false); range.value = toPos(v0);
  el.hidden = false;
  setTimeout(() => { input.focus(); input.select(); }, 30);
  return new Promise((resolve) => {
    const done = (v) => { el.hidden = true; form.onsubmit = null; el.onkeydown = null; app.canvas?.focus(); resolve(v); };
    for (const [l, v] of extra) {
      const b = document.createElement("button"); b.type = "button"; b.textContent = l; b.onclick = () => done(v); quick.appendChild(b);
    }
    form.onsubmit = (e) => {
      e.preventDefault();
      const d = digits(input.value), n = d ? Number(d) : NaN;
      if (!(n >= min && n <= max)) { note.textContent = `Pick an amount from $${fmt(min)} to $${fmt(max)}`; input.focus(); return; }
      done(n);
    };
    el.querySelector(".x").onclick = () => done(null);
    el.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Escape") done(null); };
    // the tap that opened the box ends with a click landing on it a moment later; only a tap that
    // also started on the dark backdrop closes it
    let downOnBg = false;
    el.onpointerdown = (e) => { downOnBg = e.target === el; };
    el.onclick = (e) => { if (e.target === el && downOnBg) done(null); };
  });
}
