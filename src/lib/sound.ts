/**
 * Every sound on the site, synthesised on the spot with Web Audio — there are
 * no audio files to download.
 *
 * Browsers only let audio start inside a user gesture, so the context is
 * created on the first click and never before: creating it earlier just logs
 * a warning and stays silent. On by default once that happens; the choice to
 * mute is remembered.
 */

const KEY = "sound";
export const SOUND_EVENT = "sound:change";

let ctx: AudioContext | null = null;
let out: GainNode | null = null;

export function soundEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSound(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Blocked storage: it still switches for this visit.
  }
  if (on) context();
  if (out && ctx) out.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.02);
  window.dispatchEvent(new Event(SOUND_EVENT));
}

export function toggleSound() {
  const next = !soundEnabled();
  setSound(next);
  if (next) click();
  return next;
}

/** The context, created or resumed — but only once the page has had a gesture. */
function context(): AudioContext | null {
  if (typeof window === "undefined") return null;

  if (!ctx) {
    const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (activation && !activation.hasBeenActive) return null;

    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;

    ctx = new Ctor();
    out = ctx.createGain();
    out.gain.value = soundEnabled() ? 1 : 0;

    // A gentle limiter so overlapping sounds never clip.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 8;
    out.connect(limiter).connect(ctx.destination);
  }

  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function ready() {
  if (!soundEnabled()) return null;
  const c = context();
  return c && out ? { c, out } : null;
}

/** A tiny dry tick for presses. */
export function click() {
  const a = ready();
  if (!a) return;
  const { c, out } = a;
  const t = c.currentTime;

  const osc = c.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(2100, t);
  osc.frequency.exponentialRampToValueAtTime(900, t + 0.03);

  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.09, t + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);

  osc.connect(gain).connect(out);
  osc.start(t);
  osc.stop(t + 0.06);
}

/** Poking the ferrofluid: a thick, wet thunk. */
export function gloop() {
  const a = ready();
  if (!a) return;
  const { c, out } = a;
  const t = c.currentTime;

  const osc = c.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(260, t);
  osc.frequency.exponentialRampToValueAtTime(70, t + 0.22);

  const low = c.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.value = 600;

  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.6, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);

  osc.connect(low).connect(gain).connect(out);
  osc.start(t);
  osc.stop(t + 0.32);

  bloop(c, out, t + 0.07, 0.1);
}

/** A single drop of liquid: a fast falling sine. */
function bloop(c: AudioContext, out: AudioNode, at: number, level: number) {
  const osc = c.createOscillator();
  osc.type = "sine";
  const start = 500 + Math.random() * 500;
  osc.frequency.setValueAtTime(start, at);
  osc.frequency.exponentialRampToValueAtTime(start * 0.35, at + 0.09);

  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(level, at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);

  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + 0.14);
}
