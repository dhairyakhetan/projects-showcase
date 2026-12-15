"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Reveal } from "@/components/Reveal";
import Eyebrow from "@/components/Eyebrow";
import { about, identity } from "@/lib/content";
import { confirmFailure, markLoaded } from "@/lib/image";

type Mode = "jee" | "code";

/**
 * The photo. Muted at rest like every image on the site; colour comes back on
 * hover.
 *
 * A missing file means initials, not a broken-image icon (see
 * confirmFailure for why that's checked carefully).
 */
function Portrait() {
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);

  useEffect(() => {
    markLoaded(ref.current);
    confirmFailure(ref.current, () => setFailed(true));
  }, []);

  return (
    /* 360px at most: the file is 577 wide, so any bigger turns soft on a sharp screen. */
    <figure className="group w-full max-w-[280px] lg:max-w-[360px]">
      <div className="img-frame aspect-[577/636] w-full overflow-hidden border border-line bg-chip">
        {failed ? (
          <div className="flex h-full w-full items-center justify-center font-display text-7xl text-faint">
            {identity.name
              .split(" ")
              .map(part => part[0])
              .join("")}
          </div>
        ) : (
          /* Plain <img>: one local file, and next/image would swallow the
             missing-file fallback. */
          <img
            ref={ref}
            src={about.portrait}
            alt={about.portraitAlt}
            fetchPriority="high"
            onLoad={event => markLoaded(event.currentTarget)}
            onError={() => setFailed(true)}
            className="thumb h-full w-full object-cover"
          />
        )}
      </div>
    </figure>
  );
}

/** The facts, in a band under the photo and the words. */
function Facts() {
  const { facts } = about;

  const rows: [string, ReactNode][] = [
    ["lives in", facts.based],
    ["school", `Class ${facts.grade}`],
    ["preparing for", facts.preparingFor],
    ["knows", facts.writes.join(", ")],
    ["learning", facts.learning.join(", ")],
    ["status", facts.status],
  ];

  return (
    <div className="panel">
      <div className="panel-bar">
        <span>in short</span>
      </div>

      {/* Hairlines come from the gap showing the panel's line colour through. */}
      <dl className="grid grid-cols-2 gap-px bg-line-soft md:grid-cols-3 xl:grid-cols-6">
        {rows.map(([term, value]) => (
          <div key={term} className="flex flex-col gap-1 bg-panel px-5 py-4">
            <dt className="text-[11px] text-dim">{term}</dt>
            <dd className="text-[13px] text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default function AboutPanel() {
  // School first, like the heading says.
  const [mode, setMode] = useState<Mode>("jee");

  return (
    <section aria-label="About" className="flex flex-col gap-12">
      <div className="grid items-center gap-8 lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-16">
        <Reveal>
          <Portrait />
        </Reveal>

        <div className="flex flex-col gap-6">
          <Reveal delay={60}>
            <Eyebrow id="about" />
          </Reveal>

          <Reveal delay={120}>
            <h1 className="page-title">
              {about.heading[0]}
              <br />
              {about.heading[1]} <span className="italic text-accent">{about.heading[2]}</span>
            </h1>
          </Reveal>

          <Reveal delay={180}>
            <div role="group" aria-label="Mode" className="flex w-max border border-line">
              {(["jee", "code"] as const).map(value => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setMode(value)}
                  aria-pressed={mode === value}
                  data-cursor-label="switch"
                  className={`h-9 px-4 text-xs font-medium transition-[color,background-color,transform] duration-150 active:scale-[0.98] ${
                    mode === value ? "bg-accent text-on-accent" : "text-dim hover:text-ink"
                  }`}
                >
                  {value === "jee" ? "JEE mode" : "code mode"}
                </button>
              ))}
            </div>
          </Reveal>

          <Reveal delay={240}>
            {/* Re-keyed so switching modes replays the page-in. */}
            <p key={mode} className="panel-enter body-copy max-w-[58ch]">
              {about.modes[mode]}
            </p>
          </Reveal>
        </div>
      </div>

      <Reveal delay={300}>
        <Facts />
      </Reveal>
    </section>
  );
}
