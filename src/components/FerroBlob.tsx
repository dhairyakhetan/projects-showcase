"use client";

import { useEffect, useRef, useState } from "react";

/** After the page's own entrance (.panel-enter, 360 ms) and once the browser is idle. */
function afterSettle(run: () => void) {
  let idleId = 0;
  const timer = setTimeout(() => {
    if ("requestIdleCallback" in window) idleId = window.requestIdleCallback(run, { timeout: 1000 });
    else run();
  }, 400);
  return () => {
    clearTimeout(timer);
    if (idleId) window.cancelIdleCallback(idleId);
  };
}

/**
 * Hosts the ferrofluid drop (lib/ferro.ts). Home appears first; the drop is
 * built afterwards in the background, then fades in slowly. It's built once
 * per visit and kept, so coming back to Home just moves it back in. A plain
 * shaded sphere stands in if WebGL isn't there.
 */
export default function FerroBlob({ className = "" }: { className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "fallback">("loading");

  useEffect(() => {
    let detach: (() => void) | undefined;
    let cancelled = false;

    const cancelWait = afterSettle(() => {
      import("@/lib/ferro")
        .then(({ getDrop }) => getDrop())
        .then(drop => {
          if (cancelled || !hostRef.current) return;
          detach = drop.attach(hostRef.current);
          // A frame later, so the fade starts from transparent.
          requestAnimationFrame(() => !cancelled && setState("ready"));
        })
        .catch(() => !cancelled && setState("fallback"));
    });

    return () => {
      cancelled = true;
      cancelWait();
      detach?.();
    };
  }, []);

  return (
    <div className={`relative aspect-square w-full ${className}`}>
      {state === "fallback" ? (
        <div
          aria-hidden
          className="absolute inset-[22%] rounded-full bg-[radial-gradient(circle_at_35%_30%,#3a3d36,#050605_55%)]"
        />
      ) : (
        <div ref={hostRef} data-ready={state === "ready" || undefined} className="ferro-drop relative h-full w-full" />
      )}
    </div>
  );
}
