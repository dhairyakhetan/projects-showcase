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

let noise: AudioBuffer | null = null;

/** 60 ms of white noise, made once and reused by every click. */
function noiseBuffer(c: AudioContext) {
  if (noise && noise.sampleRate === c.sampleRate) return noise;
  noise = c.createBuffer(1, Math.ceil(c.sampleRate * 0.06), c.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

/**
 * A soft key press for every press: a short burst of filtered noise, the
 * sound of a switch rather than a beep, with a little low body under it. The
 * pitch drifts a few percent each time so a run of clicks doesn't drone.
 */
export function click() {
  const a = ready();
  if (!a) return;
  const { c, out } = a;
  const t = c.currentTime;
  const drift = 0.94 + Math.random() * 0.12;

  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);

  const band = c.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 1700 * drift;
  band.Q.value = 1.1;

  const tick = c.createGain();
  tick.gain.setValueAtTime(0.0001, t);
  tick.gain.exponentialRampToValueAtTime(0.14, t + 0.001);
  tick.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);

  src.connect(band).connect(tick).connect(out);
  src.start(t);
  src.stop(t + 0.03);

  const body = c.createOscillator();
  body.type = "sine";
  body.frequency.setValueAtTime(220 * drift, t);
  body.frequency.exponentialRampToValueAtTime(120, t + 0.03);

  const thump = c.createGain();
  thump.gain.setValueAtTime(0.0001, t);
  thump.gain.exponentialRampToValueAtTime(0.05, t + 0.002);
  thump.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);

  body.connect(thump).connect(out);
  body.start(t);
  body.stop(t + 0.04);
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
  gain.gain.exponentialRampToValueAtTime(0.32, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);

  osc.connect(low).connect(gain).connect(out);
  osc.start(t);
  osc.stop(t + 0.32);

  bloop(c, out, t + 0.07, 0.06);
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
