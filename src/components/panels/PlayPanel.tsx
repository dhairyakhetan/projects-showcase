"use client";

import { useEffect, useRef } from "react";
import { Reveal } from "@/components/Reveal";
import Eyebrow from "@/components/Eyebrow";
import { games } from "@/lib/content";
import { markLoaded } from "@/lib/image";

type Game = (typeof games.list)[number];

/** A real screenshot of the game, in full colour like the featured projects' own images. */
function Shot({ game, wide }: { game: Game; wide: boolean }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => markLoaded(ref.current), []);

  return (
    <div
      className={`img-frame relative aspect-[16/10] overflow-hidden border-line bg-chip ${
        wide ? "border-b md:border-b-0 md:border-r" : "border-b"
      }`}
    >
      <img
        ref={ref}
        src={game.image}
        alt={game.imageAlt}
        width={1200}
        height={750}
        fetchPriority={wide ? "high" : "auto"}
        decoding="async"
        onLoad={event => markLoaded(event.currentTarget)}
        className="h-full w-full object-cover transition-transform duration-500 ease-[var(--ease)] group-hover:scale-[1.02]"
      />
    </div>
  );
}

/**
 * One game. The whole card is the link. A plain <a>, not next/link: each game
 * is a static page outside the portfolio's app, so it's a full page load anyway.
 */
function GameCard({ game, wide }: { game: Game; wide: boolean }) {
  return (
    <a
      href={game.href}
      data-cursor-label="play"
      className={`panel group lift grid h-full overflow-hidden ${
        wide ? "md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" : "grid-rows-[auto_1fr]"
      }`}
    >
      <Shot game={game} wide={wide} />

      <div className={`flex flex-col gap-3 p-6 ${wide ? "justify-center sm:p-8" : ""}`}>
        <span className="text-[11px] text-dim">{game.kind}</span>

        <h2 className="font-display text-[clamp(2rem,3.6vw,2.75rem)] font-normal leading-none tracking-[-0.01em]">
          {game.title}
        </h2>

        <p className="text-[13px] leading-[1.75] text-ink-soft [text-wrap:pretty]">{game.blurb}</p>

        <p className="text-[11px] text-faint">{game.meta.join(" · ")}</p>

        <span className={wide ? "pt-2" : "mt-auto pt-2"}>
          <span className="btn btn-primary btn-sm">
            play <span aria-hidden className="nudge">→</span>
          </span>
        </span>
      </div>
    </a>
  );
}

export default function PlayPanel() {
  const [first, ...rest] = games.list;

  return (
    <section aria-label="Play" className="flex flex-col gap-10">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-4">
          <Reveal>
            <Eyebrow id="play" />
          </Reveal>
          <Reveal delay={60}>
            <h1 className="page-title">
              Things to <span className="italic">play.</span>
            </h1>
          </Reveal>
        </div>

        <Reveal delay={120}>
          <p className="max-w-sm text-xs leading-[1.75] text-dim">{games.intro}</p>
        </Reveal>
      </div>

      {/* The first game across the top, the rest in pairs beneath it. */}
      <ul className="grid gap-4 md:grid-cols-2">
        <li className="md:col-span-2">
          <Reveal delay={160}>
            <GameCard game={first} wide />
          </Reveal>
        </li>
        {rest.map((game, index) => (
          <li key={game.href}>
            <Reveal delay={220 + index * 60} className="h-full">
              <GameCard game={game} wide={false} />
            </Reveal>
          </li>
        ))}
      </ul>
    </section>
  );
}
