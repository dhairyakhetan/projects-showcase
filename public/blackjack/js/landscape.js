// Before a table opens on a phone held upright: ask for landscape, try to turn the
// screen for them (Android allows it once full screen), and carry on by itself the
// moment the phone is sideways. Shared by blackjack and poker.
const upright = () => innerHeight > innerWidth && innerWidth < 700;
const coarse = () => matchMedia("(pointer: coarse)").matches;

/** Resolves "landscape" once sideways (or at once if it already is), "upright" if allowed and chosen, or null on cancel. */
export function landscapeFirst({ allowUpright = false, note } = {}) {
  return new Promise((resolve) => {
    if (!coarse() || !upright()) return resolve("landscape");
    try {
      const lock = () => screen.orientation?.lock?.("landscape")?.catch(() => {});
      if (!document.fullscreenElement) document.getElementById("app")?.requestFullscreen?.()?.then(lock, () => {});
      else lock();
    } catch { /* not supported: they turn it themselves */ }
    const $ = (id) => document.getElementById(id);
    $("turnu").hidden = !allowUpright;
    $("turnp").textContent = note || "The table is made for landscape. It carries on by itself once you turn.";
    document.body.classList.add("turn-ask");
    let settled = false;
    const done = (v) => {
      if (settled) return;
      settled = true;
      document.body.classList.remove("turn-ask");
      removeEventListener("resize", check);
      removeEventListener("orientationchange", check);
      clearInterval(poll);
      $("turnx").onclick = $("turnu").onclick = null;
      resolve(v);
    };
    const check = () => { if (!upright()) setTimeout(() => done("landscape"), 250); };
    // some phones turn without a resize event reaching the page in time, so look every half second too
    addEventListener("resize", check);
    addEventListener("orientationchange", check);
    const poll = setInterval(check, 500);
    $("turnx").onclick = () => done(null);
    $("turnu").onclick = () => done("upright");
  });
}

export const isUpright = () => coarse() && upright();
