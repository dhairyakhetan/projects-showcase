import type { Metadata } from "next";
import Link from "next/link";
import Chrome from "@/components/Chrome";
import { identity } from "@/lib/content";
import { fontVariables } from "@/lib/fonts";
import { PREPAINT } from "@/lib/prepaint";
import { THEME_COLOR } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: `Not found — ${identity.name}`,
  icons: { icon: "/favicon.svg", apple: "/apple-touch-icon.png" },
};

/**
 * Any URL that matches nothing, under either root layout. It has no layout of
 * its own to inherit, so it repeats the portfolio's <html>: fonts, pre-paint
 * scripts and the same chrome, so a typo still lands somewhere that looks
 * like the site and has the tabs to get out.
 */
export default function GlobalNotFound() {
  return (
    <html lang="en" data-theme="dark" className={fontVariables} suppressHydrationWarning>
      <head>
        <meta name="theme-color" content={THEME_COLOR.dark} />
        <script dangerouslySetInnerHTML={{ __html: PREPAINT }} />
      </head>
      <body>
        <Chrome>
          <section
            aria-label="Page not found"
            className="panel-enter flex min-h-[calc(100svh-var(--header-h)-var(--status-h)-7rem)] flex-col justify-center gap-6"
          >
            <p className="text-xs text-dim">
              <span className="text-accent">404</span> /{" "}
              page not found
            </p>

            <h1 className="page-title">
              Nothing <span className="italic text-accent">here.</span>
            </h1>

            <p className="body-copy max-w-[48ch] !text-dim">
              That page doesn&apos;t exist — probably a typo, or a link that moved. Everything
              that does exist is one of the tabs above.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <Link href="/home" data-cursor-label="home" className="btn btn-primary">
                go home <span aria-hidden className="nudge">→</span>
              </Link>
              <Link href="/projects" data-cursor-label="go" className="btn btn-ghost">
                see projects
              </Link>
            </div>
          </section>
        </Chrome>
      </body>
    </html>
  );
}
