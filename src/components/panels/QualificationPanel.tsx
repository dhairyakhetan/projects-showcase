"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Reveal } from "@/components/Reveal";
import Eyebrow from "@/components/Eyebrow";
import { qualification } from "@/lib/content";

const { entries, track } = qualification;

function entryIndex(title: string) {
  return Math.max(0, entries.findIndex(entry => entry.title === title));
}

/**
 * Class 10 on the left, JEE on the right, and a marker for today between them.
 * Today is only known in the browser, so the server draws the line empty and
 * the filled part grows in once the page has the date (no hydration mismatch).
 */
function Track({ current, onPick }: { current: number; onPick: (index: number) => void }) {
  const [now, setNow] = useState<{ at: number; label: string } | null>(null);

  useEffect(() => {
    const from = Date.parse(track.from);
    const to = Date.parse(track.to);
    const today = new Date();
    const at = Math.min(1, Math.max(0, (today.getTime() - from) / (to - from)));
    const label = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric" }).format(today);
    setNow({ at, label });
  }, []);

  const place = (at: string) => (at === "from" ? 0 : at === "to" ? 1 : (now?.at ?? 0.5));

  return (
    <div className="panel px-5 pb-5 pt-4 sm:px-8 sm:pb-6 sm:pt-5">
      <div className="relative h-12">
        {/* The line: muted ahead of today, accent behind it. */}
        {/* 29px: the middle of the stop squares below their 16px labels. */}
        <span aria-hidden className="absolute inset-x-0 top-[29px] border-t border-dashed border-line-strong" />
        <span
          aria-hidden
          className="absolute left-0 top-[28px] h-0.5 w-full origin-left bg-accent transition-transform duration-500 ease-[var(--ease)]"
          style={{ transform: `scaleX(${now?.at ?? 0})` }}
        />

        {track.stops.map(stop => {
          const at = place(stop.at);
          const index = entryIndex(stop.entry);
          const on = index === current;
          const isNow = stop.at === "now";
          const align = stop.at === "from" ? "items-start" : stop.at === "to" ? "items-end" : "items-center";
          const shift = stop.at === "from" ? "0%" : stop.at === "to" ? "-100%" : "-50%";

          if (isNow && !now) return null;

          return (
            <span
              key={stop.at}
              className={`absolute top-0 flex flex-col gap-2 ${align}`}
              style={{ left: `${at * 100}%`, transform: `translateX(${shift})` }}
            >
              <span className={`text-[11px] leading-4 tabular-nums ${isNow ? "text-accent" : "text-dim"}`}>
                {isNow ? `now · ${now!.label}` : stop.label}
              </span>
              <span
                aria-hidden
                className={`h-2.5 w-2.5 border ${
                  stop.at === "to"
                    ? "border-line-strong bg-bg"
                    : "border-accent bg-accent"
                } ${on ? "outline outline-1 outline-offset-2 outline-accent" : ""}`}
              />
            </span>
          );
        })}
      </div>

      <div className="relative mt-2 h-5">
        {track.stops.map(stop => {
          const at = place(stop.at);
          const index = entryIndex(stop.entry);
          const on = index === current;
          const shift = stop.at === "from" ? "0%" : stop.at === "to" ? "-100%" : "-50%";
          if (stop.at === "now" && !now) return null;

          return (
            <button
              key={stop.at}
              type="button"
              onClick={() => onPick(index)}
              aria-label={`Open ${stop.entry}`}
              data-cursor-label="open"
              className={`absolute top-0 whitespace-nowrap text-xs transition-colors ${
                on ? "text-ink" : "text-dim hover:text-ink"
              }`}
              style={{ left: `${at * 100}%`, transform: `translateX(${shift})` }}
            >
              <span className="hidden sm:inline">{stop.entry}</span>
              <span className="sm:hidden">{stop.short}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The road at the top, then every entry as a tab beside the one that's open.
 * Tabs, semantically, so arrow keys move through the list.
 */
export default function QualificationPanel() {
  const [current, setCurrent] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const detail = useRef<HTMLDivElement>(null);
  const entry = entries[current];

  // On a phone the open entry sits above the list; bring it into view when
  // it's scrolled away, so a tap always shows its result.
  function pick(index: number) {
    setCurrent(index);
    const box = detail.current?.getBoundingClientRect();
    const header = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
    if (box && box.top < header) {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollBy({ top: box.top - header - 16, behavior: still ? "auto" : "smooth" });
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    const jump = event.key === "Home" ? 0 : event.key === "End" ? entries.length - 1 : null;
    if (step === undefined && jump === null) return;

    event.preventDefault();
    const next = jump ?? (current + step! + entries.length) % entries.length;
    setCurrent(next);
    tabs.current[next]?.focus();
  }

  return (
    <section aria-label="Qualification" className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <Reveal>
          <Eyebrow id="qualification" />
        </Reveal>
        <Reveal delay={60}>
          <h1 className="page-title">
            Where I&apos;m <span className="italic">at.</span>
          </h1>
        </Reveal>
      </div>

      <Reveal delay={120}>
        <Track current={current} onPick={pick} />
      </Reveal>

      <Reveal delay={180}>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:gap-6 xl:grid-cols-[400px_minmax(0,1fr)]">
          {/* Re-keyed so each entry arrives rather than swapping in place. */}
          <div
            ref={detail}
            key={current}
            id="qual-detail"
            role="tabpanel"
            aria-labelledby={`qual-tab-${current}`}
            className="panel panel-enter flex flex-col gap-5 p-6 sm:p-8 lg:order-2"
          >
            <span className="text-xs tabular-nums text-dim">{entry.year}</span>

            <h2 className="font-display text-[clamp(2rem,4.4vw,2.75rem)] font-normal leading-none tracking-[-0.01em]">
              {entry.title}
            </h2>

            <p className="body-copy max-w-[60ch]">{entry.detail}</p>

            <dl className="mt-auto grid grid-cols-[96px_minmax(0,1fr)] border-t border-line-soft text-xs sm:grid-cols-[120px_minmax(0,1fr)]">
              <dt className="border-b border-line-soft py-3 text-dim">status</dt>
              <dd className="flex items-center gap-2 border-b border-line-soft py-3 text-ink">
                <span aria-hidden className="h-1.5 w-1.5 bg-accent" />
                {entry.status}
              </dd>
              <dt className="py-3 text-dim">focus</dt>
              <dd className="py-3 text-ink">{entry.tags.join(" · ")}</dd>
            </dl>
          </div>

          <div
            role="tablist"
            aria-orientation="vertical"
            aria-label="Entries"
            onKeyDown={onKeyDown}
            className="panel flex flex-col lg:order-1"
          >
            {entries.map((item, index) => {
              const on = index === current;

              return (
                <button
                  key={item.title}
                  ref={node => {
                    tabs.current[index] = node;
                  }}
                  type="button"
                  role="tab"
                  id={`qual-tab-${index}`}
                  aria-selected={on}
                  aria-controls="qual-detail"
                  tabIndex={on ? 0 : -1}
                  onClick={() => pick(index)}
                  data-cursor-label="open"
                  className={`flex items-center justify-between gap-4 border-b border-l-2 border-b-line-soft px-5 py-4 text-left transition-colors last:border-b-0 ${
                    on ? "border-l-accent bg-panel-hi" : "border-l-transparent hover:bg-panel-hi"
                  }`}
                >
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="text-[11px] tabular-nums text-dim">{item.year}</span>
                    <span className={`truncate text-sm ${on ? "text-ink" : "text-ink-soft"}`}>{item.title}</span>
                  </span>
                  <span className={`shrink-0 text-[11px] ${on ? "text-accent" : "text-faint"}`}>{item.status}</span>
                </button>
              );
            })}
          </div>
        </div>
      </Reveal>
    </section>
  );
}
