// Settings the shared canvas code reads (sound, felt, card back). Starts from
// the blackjack game's choices so the two feel like one place.
const KEY = "poker-save", BJ = "bj-save";
const DEFAULTS = { anim_speed: "normal", volume: 0.8, muted: false, felt: "green", card_back: "black", four_color: false, fullscreen: false };
const ANIM_MULT = { relaxed: 0.8, normal: 0.5, fast: 0.32, turbo: 0.15 };

export class Store {
  constructor() {
    this.settings = { ...DEFAULTS };
    for (const key of [BJ, KEY]) {
      try {
        const s = JSON.parse(localStorage.getItem(key))?.settings;
        if (s) for (const k of Object.keys(DEFAULTS)) if (k in s) this.settings[k] = s[k];
      } catch { /* none, or damaged */ }
    }
    const v = Number(this.settings.volume);
    this.settings.volume = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.8;
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify({ settings: this.settings })); } catch { /* blocked */ } }
  animMult() { return ANIM_MULT[this.settings.anim_speed] ?? 0.5; }
}
