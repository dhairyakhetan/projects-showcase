"use client";

import Link from "next/link";
import AllRepos from "@/components/AllRepos";
import FeaturedStack from "@/components/FeaturedStack";
import { Reveal } from "@/components/Reveal";
import Eyebrow from "@/components/Eyebrow";
import { featuredProjects } from "@/lib/featured";

function OpenSlot() {
  return (
    <Link
      href="/contact"
      data-cursor-label="hi"
      className="flex min-h-[200px] flex-col justify-between gap-6 border border-dashed border-line-strong bg-bg/60 p-6 lift"
    >
      <span className="text-[11px] text-dim">open slot</span>
      <span className="font-display text-[1.75rem] leading-[1.05]">
        Got an idea?
        <br />
        <span className="italic text-accent">Let&apos;s build it.</span>
      </span>
      <span className="text-xs text-dim">
        get in touch <span className="nudge inline-block">→</span>
      </span>
    </Link>
  );
}

export default function ProjectsPanel() {
  return (
    <section aria-label="Projects">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-4">
          <Reveal>
            <Eyebrow id="projects" />
          </Reveal>
          <Reveal delay={80}>
            <h1 className="page-title">
              Things I&apos;ve <span className="italic">made.</span>
            </h1>
          </Reveal>
        </div>

        <Reveal delay={140}>
          <p className="max-w-sm text-xs leading-[1.75] text-dim">
            The ones I&apos;d show you first. Everything else I&apos;ve built is public on GitHub, a
            click further down.
          </p>
        </Reveal>
      </div>

      <FeaturedStack projects={featuredProjects} />

      <AllRepos openSlot={<OpenSlot />} />
    </section>
  );
}
