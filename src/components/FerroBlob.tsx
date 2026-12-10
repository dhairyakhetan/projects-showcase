"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Hosts the ferrofluid drop (lib/ferro.ts). three.js is fetched after the page
 * is up; the drop fades in on its first frame, and a plain shaded sphere
 * stands in if WebGL isn't there.
 */
export default function FerroBlob({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "fallback">("loading");

  useEffect(() => {
    let stop: (() => void) | undefined;
    let cancelled = false;

    import("@/lib/ferro")
      .then(({ mountFerro }) => {
        if (cancelled || !canvasRef.current) return;
        stop = mountFerro(canvasRef.current, () => setState("ready"));
      })
      .catch(() => !cancelled && setState("fallback"));

    return () => {
      cancelled = true;
      stop?.();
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
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="A drop of black ferrofluid whose spikes follow the pointer"
          data-ready={state === "ready" || undefined}
          className="ferro-drop relative h-full w-full"
        />
      )}
    </div>
  );
}
